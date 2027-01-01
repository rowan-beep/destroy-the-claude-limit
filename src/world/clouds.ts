// Clouds for the current weather: cumulus scattered over the whole theater (cloudMap.ts: always the same
// ones per 14 km cell), a solid cloud deck for overcast, rain and snow, and towering storm cells, all
// drawn as real volumes (render/cloudVolume.ts). Beyond their range the deck goes on as two flat layers.

import * as THREE from 'three';
import { tileableNoiseData } from '../render/textures';
import { Environment } from '../render/environment';
import { ringDisc } from '../render/curvature';
import { TERRAIN_LIGHT } from '../render/terrainLight';
import { CloudTier, CloudVolume } from '../render/cloudVolume';
import { VOLUME } from '../render/volume';
import { startVaporNoise, vaporNoiseReady } from '../render/vaporNoise';
import { CELL, Cloud, cloudsInCell, CloudMap, drawCloudMap, RANGE } from './cloudMap';
import { Weather, WEATHER_PRESETS, CloudDeck, deckFor } from './weather';

/** cloud-shadow map: texels per side over the whole visible cloud field */
const SHADOW_RES = 256;

const DECK_VERT = /* glsl */ `
varying vec2 vXZ;
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vXZ = wp.xz;
  vec4 mvPosition = curveView( viewMatrix * wp );
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}
`;

const DECK_FRAG = /* glsl */ `
uniform sampler2D noiseMap;
uniform float cover;
uniform float opacity;
uniform vec3 litColor;
uniform vec3 darkColor;
uniform vec2 scroll;
uniform vec2 nearFade;
varying vec2 vXZ;
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float n = texture2D( noiseMap, vXZ / 14000.0 + scroll ).r * 0.62
          + texture2D( noiseMap, vXZ / 3100.0 - scroll * 1.7 ).r * 0.38;
  float c = cover * 1.15;
  float a = smoothstep( 1.0 - c - 0.06, 1.0 - c + 0.24, n ) * opacity;
  // (near by the layer is a real volume, see cloudVolume.ts: this is only what lies beyond it)
  a *= smoothstep( nearFade.x, nearFade.y, length( vXZ - cameraPosition.xz ) );
  if ( a < 0.01 ) discard;
  // thicker cloud is brighter on top and darker underneath
  vec3 col = mix( darkColor, litColor, clamp( 0.35 + ( n - 0.5 ) * 1.4, 0.0, 1.0 ) );
  gl_FragColor = vec4( col, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export class CloudSystem {
  private volume = new CloudVolume();
  private cells = new Map<string, Cloud[]>();
  private visible: Cloud[] = [];
  private lastCell = '';
  /** the map being drawn (a share a frame, so that crossing into a new cell costs none of them much) */
  private drawing: Generator<void, CloudMap, void> | null = null;
  private map: CloudMap | null = null;
  private noisy = false;
  coverage = 0.55;
  private weather: Weather = { ...WEATHER_PRESETS.cloudy };
  /** the cloud layer for the current weather (read by the environment) */
  deck: CloudDeck = deckFor(this.weather);
  private deckTop: THREE.Mesh;
  private deckBot: THREE.Mesh;
  private deckTopMat: THREE.ShaderMaterial;
  private deckBotMat: THREE.ShaderMaterial;
  /** darkness of the cloud (rain and storm clouds are grey) 0..1 */
  private gloom = 0;
  /** lightning flash 0..1 */
  flash = 0;
  private shadowCanvas: HTMLCanvasElement;
  private shadowTex: THREE.CanvasTexture;
  private shadowCentre = new THREE.Vector2();
  private shadowSun = new THREE.Vector3();
  /** cloud shadows on the ground (0 = off) */
  shadowStrength = 1;

  constructor(
    scene: THREE.Scene,
    private env: Environment,
  ) {
    startVaporNoise();
    scene.add(this.volume.mesh);

    // cloud deck: a lit top surface and a dark base, one noise field
    const nd = tileableNoiseData(256, 911, 5, 3);
    const px = new Uint8Array(256 * 256 * 4);
    for (let i = 0; i < nd.length; i++) {
      const v = Math.max(0, Math.min(255, (nd[i] * 0.5 + 0.5) * 255));
      px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v;
      px[i * 4 + 3] = 255;
    }
    const noiseTex = new THREE.DataTexture(px, 256, 256, THREE.RGBAFormat);
    noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
    noiseTex.magFilter = THREE.LinearFilter;
    noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
    noiseTex.generateMipmaps = true;
    noiseTex.needsUpdate = true;
    const deckMat = () =>
      new THREE.ShaderMaterial({
        vertexShader: DECK_VERT,
        fragmentShader: DECK_FRAG,
        uniforms: THREE.UniformsUtils.merge([
          THREE.UniformsLib.fog,
          {
            noiseMap: { value: null },
            cover: { value: 1 },
            opacity: { value: 0 },
            litColor: { value: new THREE.Color(1, 1, 1) },
            darkColor: { value: new THREE.Color(0.5, 0.5, 0.55) },
            scroll: { value: new THREE.Vector2() },
            nearFade: { value: new THREE.Vector2(RANGE * 0.8, RANGE) },
          },
        ]),
        transparent: true,
        depthWrite: false,
        fog: true,
        side: THREE.DoubleSide,
      });
    this.deckTopMat = deckMat();
    this.deckBotMat = deckMat();
    this.deckTopMat.uniforms.noiseMap.value = noiseTex;
    this.deckBotMat.uniforms.noiseMap.value = noiseTex;
    const plane = ringDisc(1100000, 70, 96, 50);
    this.deckTop = new THREE.Mesh(plane, this.deckTopMat);
    this.deckBot = new THREE.Mesh(plane, this.deckBotMat);
    for (const m of [this.deckTop, this.deckBot]) {
      m.frustumCulled = false;
      m.renderOrder = 8;
      m.visible = false;
      scene.add(m);
    }
    this.deckTop.name = 'cloud-deck-top';
    this.deckBot.name = 'cloud-deck-base';

    this.shadowCanvas = document.createElement('canvas');
    this.shadowCanvas.width = this.shadowCanvas.height = SHADOW_RES;
    this.shadowTex = new THREE.CanvasTexture(this.shadowCanvas);
    this.shadowTex.colorSpace = THREE.NoColorSpace;
    this.shadowTex.flipY = false;
    this.shadowTex.wrapS = this.shadowTex.wrapT = THREE.ClampToEdgeWrapping;
    TERRAIN_LIGHT.csMap.value = this.shadowTex;
  }

  /** Light scattering on/off (silver linings). */
  setScattering(on: boolean): void {
    this.volume.uniforms.uScatter.value = on ? 1 : 0;
  }

  /** how finely the clouds are drawn */
  setQuality(t: CloudTier): void {
    this.volume.setTier(t);
  }

  /** Paint the ground shadows of the clouds around the camera. */
  private drawShadows(): void {
    const g = this.shadowCanvas.getContext('2d');
    if (!g) return;
    const size = 2 * (RANGE + CELL);
    const res = SHADOW_RES;
    const k = res / size;
    g.fillStyle = '#000';
    g.fillRect(0, 0, res, res);
    const sd = this.env.sunDir;
    const up = Math.max(0.08, sd.y);
    for (const c of this.visible) {
      // where the cloud's shadow falls on the ground
      const lift = c.base + c.height * 0.45;
      const sx = c.x - (sd.x / up) * lift;
      const sz = c.z - (sd.z / up) * lift;
      const px = (sx - this.shadowCentre.x) * k + res / 2;
      const pz = (sz - this.shadowCentre.y) * k + res / 2;
      const r = Math.max(c.rx, c.rz) * 1.05 * k;
      if (px < -r || pz < -r || px > res + r || pz > res + r) continue;
      g.save();
      g.translate(px, pz);
      g.scale(1, c.rz / c.rx);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    this.shadowTex.needsUpdate = true;
    TERRAIN_LIGHT.csArea.value.set(this.shadowCentre.x, this.shadowCentre.y, size, this.visible.length ? this.shadowStrength : 0);
    this.shadowSun.copy(sd);
  }

  setCoverage(c: number): void {
    this.setWeather({ ...this.weather, cover: c });
  }

  /** Rebuild the clouds for a weather. */
  setWeather(w: Weather): void {
    this.weather = { ...w };
    this.coverage = w.cover;
    this.deck = deckFor(w);
    this.gloom = w.kind === 'storm' ? 0.75 : w.kind === 'rain' ? 0.5 + 0.2 * w.precip : w.kind === 'snow' ? 0.3 : w.kind === 'overcast' ? 0.3 : 0;
    this.cells.clear();
    this.lastCell = '';
    this.map = null;
  }

  private cell(i: number, j: number): Cloud[] {
    const key = i + ',' + j;
    let c = this.cells.get(key);
    if (!c) {
      c = cloudsInCell(i, j, this.weather, this.deck);
      this.cells.set(key, c);
      if (this.cells.size > 800) this.cells.delete(this.cells.keys().next().value!);
    }
    return c;
  }

  update(dt: number, camera: THREE.Camera): void {
    void dt;
    const cam = camera.position;
    const ci = Math.round(cam.x / CELL), cj = Math.round(cam.z / CELL);
    const key = ci + ',' + cj;
    if (key !== this.lastCell) {
      this.lastCell = key;
      this.visible = [];
      const rc = Math.ceil(RANGE / CELL);
      for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) if (di * di + dj * dj <= rc * rc + 1) this.visible.push(...this.cell(ci + di, cj + dj));
      this.drawing = drawCloudMap(this.visible, ci * CELL, cj * CELL);
      this.shadowCentre.set(ci * CELL, cj * CELL);
      this.drawShadows();
    } else if (this.shadowSun.distanceToSquared(this.env.sunDir) > 1e-6) this.drawShadows();
    if (this.drawing) {
      // (the first map, or one for a new weather or place, at once; the next cell's bit by bit)
      const now = !this.map || Math.hypot(this.map.x - cam.x, this.map.z - cam.z) > CELL * 1.6;
      const t0 = performance.now();
      while (this.drawing && (now || performance.now() - t0 < 1.5)) {
        const s = this.drawing.next();
        if (!s.done) continue;
        this.drawing = null;
        if (now) this.volume.reset();
        this.map = s.value;
        this.volume.setMap(s.value);
      }
    }
    if (!this.noisy && vaporNoiseReady()) {
      this.noisy = true;
      this.volume.reset();
    }
    TERRAIN_LIGHT.csArea.value.w = this.visible.length ? this.shadowStrength : 0;

    const u = this.volume.uniforms, e = this.env.uniformsForWater, d = this.deck, gloom = this.gloom, flash = this.flash;
    const solid = d.solid > 0.01, low = this.map?.high ? this.map.low : Infinity, high = this.map?.high ?? 0;
    u.uSlab.value.set(Math.min(low, solid ? d.base : Infinity), Math.max(high, solid ? d.top : 0), RANGE * 0.8, RANGE);
    this.volume.mesh.visible = u.uSlab.value.y > 0;
    if (!this.volume.mesh.visible) CloudVolume.none();
    u.uDeck.value.set(d.base, d.top, d.solid, this.weather.cover);
    u.uSun.value.copy(e.sunDir);
    // (the moon silvers a cloud more than it lights the smoke and air below; the same strokes of lightning either way)
    u.uSunCol.value.copy(e.sunColor).multiplyScalar((this.env.tod === 'night' ? 3.6 : 1.34) * (1 - 0.45 * gloom) + flash * (this.env.tod === 'night' ? 30 : 1.5));
    u.uShade.value.copy(e.horizon).multiplyScalar(0.62 * (1 - 0.5 * gloom) + flash);
    u.uSky.value.copy(e.zenith).lerp(e.horizon, 0.45).multiplyScalar(0.72 * (1 - 0.5 * gloom) + flash);
    this.updateDeck(cam, e, gloom);

    // what smoke is lit by, too
    const under = this.env.underDeck;
    VOLUME.volSunDir.value.copy(e.sunDir);
    VOLUME.volSunCol.value.copy(e.sunColor).multiplyScalar(1 - 0.75 * under);
    VOLUME.volAmbCol.value.copy(e.zenith).lerp(e.horizon, 0.6).multiplyScalar(0.8 * (1 - 0.4 * gloom * under) + flash * 0.5);
  }

  private deckScroll = new THREE.Vector2();

  private updateDeck(cam: THREE.Vector3, e: { horizon: THREE.Color; sunColor: THREE.Color }, gloom: number): void {
    const d = this.deck;
    const on = d.solid > 0.01;
    this.deckTop.visible = this.deckBot.visible = on;
    if (!on) return;
    const sx = Math.round(cam.x / 10000) * 10000, sz = Math.round(cam.z / 10000) * 10000;
    this.deckTop.position.set(sx, d.top, sz);
    this.deckBot.position.set(sx, d.base, sz);
    // the deck drifts slowly with the wind
    this.deckScroll.x += 0.0000025;
    this.deckScroll.y += 0.0000012;
    const flash = this.flash;
    const cover = this.weather.cover;
    for (const [m, top] of [[this.deckTopMat, true], [this.deckBotMat, false]] as const) {
      const u = m.uniforms;
      u.cover.value = cover;
      u.opacity.value = d.solid;
      (u.scroll.value as THREE.Vector2).copy(this.deckScroll);
      const lit = u.litColor.value as THREE.Color;
      const dark = u.darkColor.value as THREE.Color;
      if (top) {
        // the sunlit top of the deck, seen from above
        lit.copy(e.sunColor).multiplyScalar(1.02 + flash);
        dark.copy(e.horizon).multiplyScalar(0.82 + flash);
      } else {
        // the grey base, darker in rain and storms
        lit.copy(e.horizon).multiplyScalar((0.78 - 0.4 * gloom) + flash * 1.4);
        dark.copy(e.horizon).multiplyScalar((0.5 - 0.3 * gloom) + flash);
      }
    }
  }

}
