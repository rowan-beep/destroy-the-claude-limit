// The sea: a camera-following water plane. Its colour comes from the real
// water depth (a depth map built from the theater height grid): turquoise
// shallows along every coast, deep blue channels, navy open sea, with broad
// static colour variation and faint current streaks so it reads well from
// 20,000 ft. The surface itself is still (no animated waves): fixed ripples,
// Fresnel sky reflection and sun glitter. Drawn semi-transparent in the
// shallows so the sea bed shows through. An opaque "abyss" plane below hides
// the deep sea floor.

import * as THREE from 'three';
import { getWaterNormalTexture } from '../render/textures';
import { Environment } from '../render/environment';
import type { HeightGrid } from './heightGrid';
import { activeMap } from './islands';
import { MAP_HALF } from '../core/constants';
import { TERRAIN_LIGHT, TERRAIN_LIGHT_GLSL } from '../render/terrainLight';
import { FIRES_GLSL, VOLUME } from '../render/volume';
import { seaMoves, wavesGlsl } from './waves';
import { ringDisc } from '../render/curvature';

/** Radius (m) of the dense, wave-displaced patch of sea that follows the camera (open ocean). */
const PATCH_R = 1500;
/** Radius (m) of the sea disc: past the horizon even from the edge of space. */
const SEA_R = 1500000;

/**
 * Water depth over the theater (0 = shore, 1 = 400 m or deeper), from the height grid; or
 * Jade's finer coastal map, which holds sqrt(depth / 400 m) so the shallows get the precision.
 */
function depthTexture(grid: HeightGrid, fine: { data: Uint8Array; n: number } | null): THREE.DataTexture {
  let n = grid.n;
  let d: Uint8Array;
  if (fine) {
    n = fine.n;
    d = fine.data;
  } else {
    d = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) {
      const h = grid.data[i];
      d[i] = h >= 0 ? 0 : Math.min(255, Math.round((-h / 400) * 255));
    }
  }
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

const WATER_VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vRel;
varying vec3 vWave;
uniform float time;
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
// @WAVES@
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  vWave = vec3( 0.0 );
#ifdef WAVES
  // rolling swell: lift the vertex and keep the slope for the lighting
  vec3 w = seaWaves( wp.xz, time, length( wp.xz - cameraPosition.xz ) );
  wp.y += w.x;
  vWave = w;
#endif
  vWorldPos = wp.xyz;
  vec4 mvPosition = curveView( viewMatrix * wp );
  gl_Position = projectionMatrix * mvPosition;
  vRel = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}
`;

const WATER_FRAG = /* glsl */ `
uniform sampler2D normalMap;
uniform float time;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 horizonColor;
uniform vec3 zenithColor;
uniform vec3 deepColor;
uniform sampler2D depthMap;
${TERRAIN_LIGHT_GLSL}
${FIRES_GLSL}
uniform float mapHalf;
uniform vec3 shallowColor;
uniform vec3 midColor;
uniform float flow;
uniform float holeR;
varying vec3 vWorldPos;
varying vec3 vRel;
varying vec3 vWave;
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>

vec3 sampleN( vec2 uv ) {
  return texture2D( normalMap, uv ).xyz * 2.0 - 1.0;
}

void main() {
  #include <logdepthbuf_fragment>
  // the open ocean's near patch draws the sea around the camera; the far disc leaves it a hole
  if ( holeR > 0.0 && length( vWorldPos.xz - cameraPosition.xz ) < holeR ) discard;
  vec3 rel = vRel;
  float dist = length( rel );
  vec3 V = -rel / max( dist, 1e-3 );
  vec2 uv = vWorldPos.xz;
  // ripples at several scales (on the open ocean they drift with the wind)
  float ft = time * flow;
  vec3 n1 = sampleN( uv / 210.0 + vec2( 0.011, 0.006 ) * ft );
  vec3 n2 = sampleN( uv / 57.0 + vec2( 0.31, 0.77 ) + vec2( -0.017, 0.024 ) * ft );
  vec3 n3 = sampleN( uv / 13.0 + vec2( 0.53, 0.19 ) + vec2( 0.05, 0.035 ) * ft );
  vec3 n4 = sampleN( uv / 1400.0 );
  float fade = 1.0 - smoothstep( 800.0, 30000.0, dist );
  float fade2 = 1.0 - smoothstep( 60.0, 900.0, dist );
  vec2 slope = ( n1.xy * 0.9 + n2.xy * 0.6 ) * fade + n3.xy * 0.5 * fade2 + n4.xy * 0.8;
#ifdef TROPIC
  slope *= 0.55;
#endif
  vec3 N = normalize( vec3( slope.x * 0.35 - vWave.y, 1.0, slope.y * 0.35 - vWave.z ) );
  float ndv = max( dot( N, V ), 0.0 );
  float fresnel = 0.02 + 0.98 * pow( 1.0 - ndv, 5.0 );
  vec3 R = reflect( -V, N );
  float ry = max( R.y, 0.0 );
  vec3 sky = mix( horizonColor, zenithColor, pow( ry, 0.45 ) );
  float sdr = max( dot( R, sunDir ), 0.0 );
  vec3 spec = sunColor * ( pow( sdr, 900.0 ) * 30.0 + pow( sdr, 90.0 ) * 0.6 ) * step( 0.0, sunDir.y );
  // (in a night without moon or stars nothing lights the water but fires, and lightning)
  float sunLit = clamp( sunDir.y * 1.5 + 0.2, 0.2, 1.0 ) * min( 1.0, ( sunColor.r + sunColor.g + sunColor.b ) * 3.0 + horizonColor.b );
  // depth: 0 at the shore .. 1 at ~400 m and beyond (off the map = deep)
  vec2 duv = ( vWorldPos.xz + mapHalf ) / ( 2.0 * mapHalf );
  float dep = ( duv.x < 0.0 || duv.y < 0.0 || duv.x > 1.0 || duv.y > 1.0 ) ? 1.0 : texture2D( depthMap, duv ).r;
#ifdef TROPIC
  dep *= dep;
  // a tropical sea by depth: clear over the sand, turquoise lagoons, teal over the reef,
  // azure on the drop-off, sapphire in the deep
  float dm = dep * 400.0;
  vec3 body = vec3( 0.22, 0.86, 0.82 );
  body = mix( body, vec3( 0.04, 0.76, 0.78 ), smoothstep( 0.8, 4.0, dm ) );
  body = mix( body, vec3( 0.02, 0.62, 0.72 ), smoothstep( 4.0, 12.0, dm ) );
  body = mix( body, vec3( 0.02, 0.42, 0.66 ), smoothstep( 12.0, 35.0, dm ) );
  body = mix( body, vec3( 0.012, 0.2, 0.44 ), smoothstep( 35.0, 110.0, dm ) );
  body = mix( body, vec3( 0.008, 0.12, 0.34 ), smoothstep( 110.0, 330.0, dm ) );
  body = pow( body, vec3( 2.2 ) );
#else
  vec3 body = mix( shallowColor, midColor, smoothstep( 0.0, 0.07, dep ) );
  body = mix( body, deepColor, smoothstep( 0.07, 0.6, dep ) );
#endif
  // broad, still colour variation and faint current streaks (seen from altitude)
  float broad = texture2D( normalMap, uv / 26000.0 ).r;
  float streak = texture2D( normalMap, vec2( uv.x / 70000.0, uv.y / 9000.0 ) + vec2( broad * 0.15 ) ).g;
  body *= 0.9 + 0.16 * broad + 0.08 * smoothstep( 0.55, 0.85, streak ) * smoothstep( 0.05, 0.3, dep );
  // mountain and cloud shadows on the water: no glitter, darker body
  vec2 tlv = terrainLight( vWorldPos.xz, 0.0 );
  float shade = tlv.r * ( 1.0 - 0.6 * cloudShadow( vWorldPos.xz, 0.0 ) );
  spec *= shade;
  // (by moonlight the eye sees next to no colour: the sea is dark, and blue-grey)
  body = mix( body, dot( body, vec3( 0.25, 0.5, 0.25 ) ) * vec3( 0.34, 0.5, 0.72 ), 0.75 * tlMoon );
  vec3 water = body;
  body *= sunLit * ( 0.62 + 0.38 * shade );
#ifdef TROPIC
  // sunlight dancing on the sand under shallow water (near the camera only)
  float near = 1.0 - smoothstep( 300.0, 2500.0, dist );
  float shal = 1.0 - smoothstep( 2.0, 12.0, dm );
  if ( near * shal > 0.01 ) {
    vec2 cuv = uv / 11.0;
    float c1 = texture2D( normalMap, cuv + vec2( 0.021, 0.013 ) * time ).r;
    float c2 = texture2D( normalMap, cuv * 1.37 + vec2( 0.41, 0.17 ) - vec2( 0.017, 0.026 ) * time ).g;
    float caus = pow( 1.0 - abs( c1 - c2 ), 14.0 );
    body += vec3( 0.75, 0.95, 0.9 ) * caus * 0.32 * near * shal * smoothstep( 0.2, 1.5, dm ) * shade * sunLit;
  }
#endif
  // keep the water's own colour visible from high up (less washed-out sky)
  vec3 col = mix( body, sky, fresnel * 0.8 ) + spec;
#ifdef TROPIC
  // surf: white water where the swell breaks on the reef crest, and a thin wash along the beaches
  // (only where the water is that shallow: the open sea skips the two lookups)
  float surf = smoothstep( 1.35, 0.45, dm ) * smoothstep( 0.02, 0.15, dm );
  if ( surf > 0.0 ) {
    float surfN = texture2D( normalMap, uv / 47.0 + vec2( 0.013, -0.009 ) * time ).b;
    float surfN2 = texture2D( normalMap, uv / 160.0 - vec2( 0.006, 0.004 ) * time ).r;
    surf *= smoothstep( 0.35, 0.75, surfN * 0.6 + surfN2 * 0.6 + 0.12 * sin( time * 0.9 + surfN2 * 9.0 ) );
    col = mix( col, vec3( 0.92, 0.95, 0.96 ) * ( 0.55 + 0.45 * shade ) * sunLit, surf * 0.85 );
  }
#endif
#ifdef WAVES
  // white caps on the steepest crests
  float cap = smoothstep( 0.8, 1.15, vWave.x ) * smoothstep( 0.62, 0.86, texture2D( normalMap, uv / 9.0 + vec2( 0.02, 0.01 ) * ft ).b );
  col = mix( col, vec3( 0.85, 0.88, 0.9 ) * sunLit, cap * 0.35 * ( 1.0 - smoothstep( 300.0, 1400.0, dist ) ) );
#endif
  // what burns over the water: a pool of light in it, and its glitter reaching towards the eye
  for ( int i = 0; i < VOL_FIRES; i ++ ) {
    if ( i >= volFireN ) break;
    vec3 l = volFire[i].xyz - rel;
    float d2 = dot( l, l );
    l /= sqrt( d2 ) + 1e-3;
    vec3 e = volFireCol[i] / ( d2 + volFire[i].w );
    float h = max( dot( N, normalize( l + V ) ), 0.0 );
    col += e * ( ( vec3( 0.04, 0.1, 0.12 ) + water ) * max( dot( N, l ), 0.0 ) + ( pow( h, 420.0 ) * 60.0 + pow( h, 60.0 ) * 8.0 + pow( h, 16.0 ) * 2.4 ) * ( 0.08 + fresnel ) );
  }
#ifdef TROPIC
  // crystal clear: the sand and the reef show through
  float alpha = mix( mix( 0.48, 0.97, smoothstep( 0.5, 40.0, dm ) ), 1.0, clamp( fresnel * 1.2 + smoothstep( 6000.0, 40000.0, dist ) * 0.5, 0.0, 1.0 ) );
  alpha = max( alpha, surf * 0.9 );
#else
  float alpha = mix( mix( 0.55, 0.96, smoothstep( 0.0, 0.2, dep ) ), 1.0, clamp( fresnel * 1.4 + smoothstep( 4000.0, 30000.0, dist ) * 0.6, 0.0, 1.0 ) );
#endif
  gl_FragColor = vec4( col, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export class Ocean {
  readonly water: THREE.Mesh;
  private patch: THREE.Mesh | null = null;
  readonly abyss: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private t = 0;

  /** seconds the sea has been running (the waves' clock) */
  get time(): number {
    return this.t;
  }

  constructor(
    scene: THREE.Scene,
    private env: Environment,
    grid: HeightGrid,
    fine: { data: Uint8Array; n: number } | null = null,
  ) {
    const frost = activeMap.id === 'frost';
    const jade = activeMap.id === 'jade';
    const srgb = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
    const u = env.uniformsForWater;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          normalMap: { value: null },
          time: { value: 0 },
          sunDir: { value: new THREE.Vector3() },
          sunColor: { value: new THREE.Color() },
          horizonColor: { value: new THREE.Color() },
          zenithColor: { value: new THREE.Color() },
          deepColor: { value: frost ? srgb(0.02, 0.1, 0.24) : jade ? srgb(0.02, 0.15, 0.33) : srgb(0.02, 0.13, 0.27) },
          midColor: { value: frost ? srgb(0.04, 0.25, 0.46) : jade ? srgb(0.02, 0.4, 0.56) : srgb(0.03, 0.3, 0.46) },
          shallowColor: { value: frost ? srgb(0.2, 0.56, 0.68) : jade ? srgb(0.16, 0.8, 0.76) : srgb(0.12, 0.6, 0.62) },
          depthMap: { value: depthTexture(grid, fine) },
          mapHalf: { value: MAP_HALF },
          flow: { value: seaMoves() ? 1 : 0 },
          holeR: { value: 0 },
        },
      ]),
      transparent: true,
      depthWrite: true,
      fog: true,
    });
    // (the tropical sea reads Jade's coastal depth map: without one it keeps the plain look)
    if (jade && fine) this.mat.defines = { TROPIC: 1 };
    this.mat.uniforms.normalMap.value = getWaterNormalTexture();
    Object.assign(this.mat.uniforms, TERRAIN_LIGHT, { volFireN: VOLUME.volFireN, volFire: VOLUME.volFire, volFireCol: VOLUME.volFireCol });
    void u;
    // A disc of concentric rings so vertices stay dense near the camera (and the
    // sea follows the Earth's curve when seen from high up).
    const geo = ringDisc(SEA_R, 100, 128, 10);
    this.water = new THREE.Mesh(geo, this.mat);
    this.water.frustumCulled = false;
    this.water.renderOrder = 1;
    this.water.name = 'water';
    scene.add(this.water);

    // the open ocean: a dense patch around the camera carries the rolling swell
    if (seaMoves()) {
      const pm = this.mat.clone();
      // same uniforms (one update drives both), but the patch never has a hole
      pm.uniforms = { ...this.mat.uniforms, holeR: { value: 0 } };
      pm.defines = { ...this.mat.defines, WAVES: 1 };
      pm.vertexShader = WATER_VERT.replace('// @WAVES@', wavesGlsl());
      this.patch = new THREE.Mesh(ringDisc(PATCH_R, 72, 144, 1.5), pm);
      this.patch.frustumCulled = false;
      this.patch.renderOrder = 1;
      this.patch.name = 'water-near';
      scene.add(this.patch);
    }

    // same rings as the sea, so it stays 90 m under it all the way to the horizon
    this.abyss = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.03, 0.14, 0.26, THREE.SRGBColorSpace), fog: true }));
    this.abyss.position.y = -90;
    this.abyss.frustumCulled = false;
    this.abyss.name = 'abyss';
    scene.add(this.abyss);
  }

  update(dt: number, camPos: THREE.Vector3): void {
    this.t += dt;
    const u = this.mat.uniforms;
    u.time.value = this.t;
    const e = this.env.uniformsForWater;
    (u.sunDir.value as THREE.Vector3).copy(e.sunDir);
    (u.sunColor.value as THREE.Color).copy(e.sunColor);
    (u.horizonColor.value as THREE.Color).copy(e.horizon);
    (u.zenithColor.value as THREE.Color).copy(e.zenith);
    this.water.position.set(camPos.x, 0, camPos.z);
    if (this.patch) {
      this.patch.position.set(camPos.x, 0, camPos.z);
      // high up, the swell is too small to see: let the flat disc draw it all
      const near = camPos.y < 2500;
      this.patch.visible = near;
      u.holeR.value = near ? PATCH_R - 1 : 0;
    }
    this.abyss.position.set(camPos.x, -90, camPos.z);
    // the Dune Sea has no water anywhere (its sand runs on past the map's edge)
    const dry = activeMap.id === 'dune';
    this.water.visible = !dry;
    this.abyss.visible = !dry;
    // (the deep lies unlit under the sea: at night nothing shines up from it)
    (this.abyss.material as THREE.MeshBasicMaterial).color.setRGB(0.03, 0.14, 0.26, THREE.SRGBColorSpace).multiplyScalar(this.env.tod === 'night' ? 0.05 : 1);
    if (this.patch && dry) this.patch.visible = false;
  }
}
