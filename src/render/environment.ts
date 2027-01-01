// Sun, sky dome, lights and the altitude-aware haze colours. One place that
// knows what time of day it is and how the air looks at the camera altitude.

import * as THREE from 'three';
import { SHADOW_ONLY } from './layers';
import { sunShadowBias } from './shadowSide';
import { updateAirLight } from './airLight';
import { clamp01, lerp, smoothstep } from '../core/math';
import { FOG_SUN, FOG_SUN_COLOR } from './fog';
import { TERRAIN_LIGHT } from './terrainLight';
import { NIGHT } from './night';

/**
 * The sun as the camera sees it, for the lens effects: xyz = direction to the
 * sun, w = how much of it reaches the camera (0 below the horizon, at night,
 * under the cloud deck). rgb in SUN_VIEW_COLOR.
 */
export const SUN_VIEW = new Float32Array([0, 1, 0, 0]);
export const SUN_VIEW_COLOR = new Float32Array([1, 0.9, 0.75]);

const SRGB = THREE.SRGBColorSpace;

export type TimeOfDay = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk' | 'night';

interface TodPreset {
  sunElev: number; // degrees
  sunAzim: number; // degrees (0 = north)
  sunColor: [number, number, number];
  sunIntensity: number;
  zenith: [number, number, number];
  horizon: [number, number, number];
  hemiSky: [number, number, number];
  hemiGround: [number, number, number];
  hemiIntensity: number;
  haze: number;
  /** night: the "sun" is the moon. How bright the air, the clouds and the haze are against day (linear), and the moon's glow in them */
  night?: { air: number; glow: number };
}

/** what is grey by day, by moonlight */
const MOONLIT = new THREE.Color(0.55, 0.85, 1.5);

const PRESETS: Record<TimeOfDay, TodPreset> = {
  dawn: {
    sunElev: 6,
    sunAzim: 95,
    sunColor: [1.0, 0.72, 0.5],
    sunIntensity: 2.2,
    zenith: [0.16, 0.26, 0.5],
    horizon: [0.85, 0.66, 0.55],
    hemiSky: [0.55, 0.6, 0.8],
    hemiGround: [0.35, 0.28, 0.25],
    hemiIntensity: 0.9,
    haze: 1.3,
  },
  morning: {
    sunElev: 28,
    sunAzim: 120,
    sunColor: [1.0, 0.94, 0.84],
    sunIntensity: 3.0,
    zenith: [0.17, 0.38, 0.78],
    horizon: [0.66, 0.78, 0.9],
    hemiSky: [0.62, 0.74, 0.95],
    hemiGround: [0.42, 0.35, 0.3],
    hemiIntensity: 1.1,
    haze: 1.0,
  },
  noon: {
    sunElev: 62,
    sunAzim: 170,
    sunColor: [1.0, 0.98, 0.94],
    sunIntensity: 3.3,
    zenith: [0.14, 0.36, 0.8],
    horizon: [0.68, 0.8, 0.93],
    hemiSky: [0.65, 0.77, 0.97],
    hemiGround: [0.45, 0.38, 0.32],
    hemiIntensity: 1.15,
    haze: 0.9,
  },
  afternoon: {
    sunElev: 34,
    sunAzim: 235,
    sunColor: [1.0, 0.9, 0.78],
    sunIntensity: 3.0,
    zenith: [0.16, 0.36, 0.76],
    horizon: [0.7, 0.78, 0.88],
    hemiSky: [0.62, 0.72, 0.92],
    hemiGround: [0.44, 0.36, 0.3],
    hemiIntensity: 1.1,
    haze: 1.05,
  },
  dusk: {
    sunElev: 5,
    sunAzim: 272,
    sunColor: [1.0, 0.58, 0.34],
    sunIntensity: 2.0,
    zenith: [0.13, 0.2, 0.42],
    horizon: [0.9, 0.58, 0.42],
    hemiSky: [0.5, 0.52, 0.72],
    hemiGround: [0.3, 0.24, 0.22],
    hemiIntensity: 0.8,
    haze: 1.4,
  },
  // a clear night with a full moon, as an eye used to the dark has it. GUESS: every number, by eye
  night: {
    sunElev: 30,
    sunAzim: 150,
    sunColor: [0.8, 0.88, 1.0],
    sunIntensity: 1.25,
    zenith: [0.035, 0.055, 0.125],
    horizon: [0.13, 0.18, 0.28],
    hemiSky: [0.55, 0.67, 0.9],
    hemiGround: [0.16, 0.18, 0.24],
    hemiIntensity: 0.6,
    haze: 0.9,
    night: { air: 0.06, glow: 0.05 },
  },
};

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vDir = normalize( ( modelMatrix * vec4( position, 0.0 ) ).xyz );
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 zenithColor;
uniform vec3 horizonColor;
uniform vec3 groundHaze;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform float horizonDip;
/** 0 in the air .. 1 at the edge of space: the sky goes black, the stars come out */
uniform float space;
/** height of the glowing blue band of air along the horizon (in sin(elevation)) */
uniform float limbW;
/** 1: a night sky, with the moon where the sun would be. And how many of its stars come through the weather */
uniform float moon;
uniform float stars;
varying vec3 vDir;
#include <common>
#include <logdepthbuf_pars_fragment>
float starHash( vec3 p ) {
  p = fract( p * 0.3183099 + 0.1 );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
float skyNoise( vec3 p ) {
  vec3 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( starHash( i ), starHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( starHash( i + vec3( 0, 1, 0 ) ), starHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( starHash( i + vec3( 0, 0, 1 ) ), starHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( starHash( i + vec3( 0, 1, 1 ) ), starHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
/** the stars of a night seen through the air: many faint ones, few bright ones, and the band of the Milky Way */
vec3 nightStars( vec3 d, float y ) {
  vec3 pole = normalize( vec3( 0.55, 0.35, -0.76 ) );
  float off = dot( d, pole );
  float cloud = skyNoise( d * 5.0 ) * 0.6 + skyNoise( d * 13.0 ) * 0.4;
  float band = exp( - off * off * 26.0 );
  vec3 c = vec3( 0.5, 0.58, 0.8 ) * band * smoothstep( 0.25, 0.85, cloud ) * 0.011;
  // (on the faces of a cube round the eye, in squares half a degree wide)
  vec3 a = abs( d );
  vec3 q = a.y > a.x && a.y > a.z ? vec3( d.xz / a.y, d.y > 0.0 ? 1.0 : 2.0 ) : a.x > a.z ? vec3( d.yz / a.x, d.x > 0.0 ? 3.0 : 4.0 ) : vec3( d.xy / a.z, d.z > 0.0 ? 5.0 : 6.0 );
  vec2 sp = q.xy * 110.0, id = floor( sp );
  vec3 cell = vec3( id, q.z * 37.0 );
  float h = starHash( cell ), rare = 0.955 - 0.04 * band;
  if ( h > rare ) {
    // (a star is never smaller than a pixel, or it would flicker as the view turns)
    float size = clamp( length( fwidth( sp ) ) * 0.75, 0.05, 0.26 );
    vec2 at = id + 0.5 + 0.44 * ( vec2( starHash( cell + 7.1 ), starHash( cell + 13.7 ) ) - 0.5 );
    float mag = ( h - rare ) / ( 1.0 - rare );
    vec3 hue = mix( vec3( 1.0, 0.8, 0.6 ), vec3( 0.7, 0.82, 1.0 ), smoothstep( 0.1, 0.6, starHash( cell + 21.9 ) ) );
    c += hue * smoothstep( size, size * 0.2, length( sp - at ) ) * ( 0.035 + 0.13 * mag * mag + 1.1 * pow( mag, 14.0 ) );
  }
  // (the haze low down swallows them)
  return c * smoothstep( 0.0, 0.3, y );
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 d = normalize( vDir );
  float y = d.y + horizonDip;
  vec3 col;
  if ( y >= 0.0 ) {
    float t = pow( clamp( y, 0.0, 1.0 ), 0.42 );
    col = mix( horizonColor, zenithColor, t );
  } else {
    col = mix( horizonColor, groundHaze, smoothstep( 0.0, 0.12, -y ) );
  }
  if ( space > 0.0 ) {
    // the edge of space: black overhead, a thin bright band of blue air hugging the horizon,
    // and below it the hazy blue face of the Earth curving away
    vec3 spc;
    if ( y >= 0.0 ) {
      float band = exp( -y / limbW );
      spc = vec3( 0.35, 0.58, 1.0 ) * band * 1.15 + vec3( 0.03, 0.08, 0.22 ) * exp( -y / ( limbW * 4.0 ) );
      spc += vec3( 0.0005, 0.001, 0.004 );
      // stars: tiny points that come out as the sky turns black
      vec3 sp = d * 420.0;
      vec3 cell = floor( sp );
      float h = starHash( cell );
      if ( h > 0.985 ) {
        vec3 c = cell + 0.5 + 0.35 * ( vec3( starHash( cell + 7.1 ), starHash( cell + 13.7 ), starHash( cell + 3.3 ) ) - 0.5 );
        float r = length( sp - c );
        float mag = ( h - 0.985 ) / 0.015;
        spc += vec3( 0.85, 0.9, 1.0 ) * smoothstep( 0.22, 0.0, r ) * ( 0.25 + 1.6 * mag * mag ) * smoothstep( 0.0, limbW * 3.0, y );
      }
    } else {
      float k = smoothstep( 0.0, max( limbW * 2.5, 0.02 ), -y );
      spc = mix( vec3( 0.62, 0.76, 0.95 ), groundHaze * 0.55 + vec3( 0.02, 0.06, 0.16 ), k );
    }
    col = mix( col, moon > 0.5 && y < 0.0 ? col : mix( spc, spc * 0.03, moon ), space );
  }
  if ( stars > 0.0 && y > 0.0 ) col += nightStars( d, y ) * stars;
  float sd = max( dot( d, sunDir ), 0.0 );
  col += sunColor * ( pow( sd, 6.0 ) * 0.22 + pow( sd, 64.0 ) * 0.35 );
  if ( moon > 0.5 ) {
    // the moon: a full one, twice as wide as the real one (a screen shows it smaller than the eye remembers it), its seas
    // grey, its rim as bright as its middle, and a thin ring of light in the air round it
    float R = 0.0091;
    vec3 right = normalize( cross( sunDir, vec3( 0.0, 1.0, 0.0 ) ) ), up = cross( right, sunDir );
    vec2 m = vec2( dot( d, right ), dot( d, up ) ) / R;
    float r = length( m ), edge = clamp( fwidth( r ), 0.02, 0.5 );
    if ( sd > 0.9 && r < 1.6 ) {
      vec3 on = vec3( m, sqrt( max( 0.0, 1.0 - r * r ) ) );
      float sea = smoothstep( 0.42, 0.68, skyNoise( on * 1.9 + vec3( 3.1, 7.7, 1.3 ) ) * 0.72 + skyNoise( on * 5.0 + 4.0 ) * 0.28 );
      float fine = skyNoise( on * 11.0 );
      vec3 face = vec3( 0.95, 0.96, 0.92 ) * ( 0.86 - 0.42 * sea + 0.16 * ( fine - 0.5 ) );
      float lit = max( sunColor.r, max( sunColor.g, sunColor.b ) ) / 0.05;
      col = mix( col, face * 1.25, ( 1.0 - smoothstep( 1.0 - edge, 1.0 + edge, r ) ) * clamp( lit, 0.0, 1.0 ) );
    }
    col += sunColor * ( pow( sd, 900.0 ) * 1.6 + pow( sd, 9000.0 ) * 3.0 );
  } else col += sunColor * smoothstep( 0.99965, 0.99985, sd ) * 18.0;
  // a low sun paints the horizon around it warm (sunrise / sunset band)
  float lowSun = moon > 0.5 ? 0.0 : 1.0 - smoothstep( 0.04, 0.45, sunDir.y );
  vec2 hd = normalize( d.xz + vec2( 1e-5 ) );
  float toward = pow( max( dot( hd, normalize( sunDir.xz + vec2( 1e-5 ) ) ), 0.0 ), 3.0 );
  col += sunColor * toward * lowSun * ( 1.0 - smoothstep( 0.0, 0.3, abs( y ) ) ) * 0.35;
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Environment {
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xaaccff, 0x554433, 1);
  readonly sky: THREE.Mesh;
  readonly fog: THREE.FogExp2;
  readonly sunDir = new THREE.Vector3();
  readonly horizonColor = new THREE.Color();
  readonly zenithColor = new THREE.Color();
  private skyMat: THREE.ShaderMaterial;
  private preset: TodPreset;
  private baseHaze = 1;
  tod: TimeOfDay = 'morning';

  constructor(private scene: THREE.Scene) {
    this.preset = PRESETS.morning;
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      uniforms: {
        zenithColor: { value: new THREE.Color() },
        horizonColor: { value: new THREE.Color() },
        groundHaze: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3() },
        sunColor: { value: new THREE.Color() },
        horizonDip: { value: 0 },
        space: { value: 0 },
        limbW: { value: 0.05 },
        moon: { value: 0 },
        stars: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.skyMat);
    this.sky.scale.setScalar(800000);
    this.sky.renderOrder = -1000;
    this.sky.frustumCulled = false;
    this.sky.name = 'sky';
    scene.add(this.sky);

    this.fog = new THREE.FogExp2(0xaabbcc, 1 / 30000);
    scene.fog = this.fog;

    this.sun.castShadow = true;
    // (the jets' shadow-only stand-ins live on their own layer: see layers.ts)
    this.sun.shadow.camera.layers.enable(SHADOW_ONLY);
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -70;
    sc.right = 70;
    sc.top = 70;
    sc.bottom = -70;
    sc.near = 1;
    sc.far = 3000;
    // (its sign is set again for the reversed depth buffer once the renderer is known: Game.applySettings)
    this.sun.shadow.bias = sunShadowBias(false);
    this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun);
    scene.add(this.sun.target);
    scene.add(this.hemi);
    this.setTimeOfDay('morning');
  }

  setShadowExtent(size: number): void {
    const sc = this.sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -size;
    sc.right = size;
    sc.top = size;
    sc.bottom = -size;
    sc.updateProjectionMatrix();
  }

  setTimeOfDay(tod: TimeOfDay): void {
    this.tod = tod;
    const p = (this.preset = PRESETS[tod]);
    NIGHT.moon = !!p.night;
    TERRAIN_LIGHT.tlMoon.value = p.night ? 1 : 0;
    const el = (p.sunElev * Math.PI) / 180;
    const az = (p.sunAzim * Math.PI) / 180;
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    this.sun.color.setRGB(...p.sunColor, SRGB);
    this.sun.intensity = p.sunIntensity;
    this.hemi.color.setRGB(...p.hemiSky, SRGB);
    this.hemi.groundColor.setRGB(...p.hemiGround, SRGB);
    this.hemi.intensity = p.hemiIntensity;
    this.baseHaze = p.haze;
    const u = this.skyMat.uniforms;
    (u.sunDir.value as THREE.Vector3).copy(this.sunDir);
    (u.sunColor.value as THREE.Color).setRGB(...p.sunColor, SRGB).multiplyScalar(p.night?.glow ?? 1);
    u.moon.value = p.night ? 1 : 0;
  }

  /** Visibility multiplier from the weather setting (1 = default). */
  hazeScale = 1;
  /**
   * Weather: how grey the day is under the clouds (0..1), the cloud deck the
   * camera may be under, in or above, visibility (0 murk .. 1 clear) and a
   * lightning flash (0..1).
   */
  /** dust: a sandstorm's strength (0..1), its blowing sand thick near the ground */
  weather = { gloom: 0, deckBase: 2000, deckTop: 2600, deckSolid: 0, vis: 1, flash: 0, dust: 0 };
  /** 0 above the deck .. 1 below it (for rain, sound, etc.) */
  underDeck = 0;
  /** 0..1 while the camera is inside the cloud deck */
  inCloud = 0;
  /** sun glow through the haze (light scattering setting) */
  scattering = true;
  /** 0 in the air .. 1 at the edge of space (camera altitude) */
  space = 0;

  /** Update per frame: move sky/sun with the camera, adapt colours to altitude. */
  update(camPos: THREE.Vector3, focus: THREE.Vector3): void {
    const p = this.preset;
    const wx = this.weather;
    // under the deck the sun is hidden and the day goes grey; above it the
    // sky is clear and bright; inside it everything whites out
    const under = (1 - smoothstep(wx.deckBase, wx.deckTop, camPos.y)) * wx.deckSolid;
    this.underDeck = under;
    this.inCloud = wx.deckSolid * smoothstep(wx.deckBase - 60, wx.deckBase + 150, camPos.y) * (1 - smoothstep(wx.deckTop - 150, wx.deckTop + 60, camPos.y));
    const grey = Math.max(under * (0.55 + 0.45 * wx.gloom), wx.gloom * 0.25);
    const flash = wx.flash;
    // a sandstorm: the sun a dim disc through the blowing sand near the ground
    const dustLow = wx.dust * (1 - smoothstep(1500, 3200, camPos.y));
    this.sun.intensity = p.sunIntensity * (1 - 0.72 * under) * (1 - 0.45 * dustLow);
    updateAirLight(this.sun.color, this.sun.intensity, Math.asin(Math.max(-1, Math.min(1, this.sunDir.y))));
    this.hemi.intensity = p.hemiIntensity * (1 - 0.12 * under - 0.2 * wx.gloom * under) + flash * 2.5;
    const alt = Math.max(0, camPos.y);
    // Sky darkens toward deep blue with altitude (thin air at 50,000 ft).
    const a = smoothstep(0, 16000, alt);
    // (at night all of it is as much darker)
    const air = p.night?.air ?? 1;
    if (p.night) this.zenithColor.setRGB(...p.zenith, SRGB).multiplyScalar(1 - 0.5 * a);
    else this.zenithColor.setRGB(lerp(p.zenith[0], 0.03, a), lerp(p.zenith[1], 0.1, a), lerp(p.zenith[2], 0.36, a), SRGB);
    this.horizonColor.setRGB(...p.horizon, SRGB);
    const hz = smoothstep(4000, 18000, alt);
    this.horizonColor.lerp(new THREE.Color().setRGB(0.5, 0.64, 0.86, SRGB).multiplyScalar(air), hz * 0.6);
    if (grey > 0 || flash > 0) {
      // overcast sky: flat grey, darker the heavier the weather
      const g = 0.62 - 0.3 * wx.gloom;
      const cloudGrey = new THREE.Color().setRGB(g, g * 1.02, g * 1.07, SRGB).multiplyScalar(air);
      if (p.night) cloudGrey.multiply(MOONLIT);
      this.zenithColor.lerp(cloudGrey.clone().multiplyScalar(0.85), grey);
      this.horizonColor.lerp(cloudGrey, grey);
      if (flash > 0) {
        this.zenithColor.addScalar(flash * 0.5);
        this.horizonColor.addScalar(flash * 0.4);
      }
    }
    const u = this.skyMat.uniforms;
    (u.zenithColor.value as THREE.Color).copy(this.zenithColor);
    (u.horizonColor.value as THREE.Color).copy(this.horizonColor);
    // no sun disc or glow through the cloud
    (u.sunColor.value as THREE.Color).setRGB(...p.sunColor, SRGB).multiplyScalar((1 - 0.97 * under) * (p.night?.glow ?? 1));
    u.stars.value = p.night ? (1 - under) * (1 - 0.8 * this.inCloud) * (1 - dustLow) * (0.25 + 0.75 * wx.vis) : 0;
    (u.groundHaze.value as THREE.Color).copy(this.horizonColor).multiplyScalar(0.82);
    // Horizon dips below the horizontal as altitude increases (geometric dip).
    u.horizonDip.value = Math.sqrt((2 * alt) / 6371000) * 0.9;
    // above about 20 km the sky turns black; by 80 km it is space, with a thin band of air at the limb
    const sp = smoothstep(18000, 75000, alt);
    this.space = sp;
    u.space.value = NIGHT.dark ? 0 : sp;
    u.limbW.value = lerp(0.12, 0.012, smoothstep(20000, 110000, alt));

    this.fog.color.copy(this.horizonColor);
    if (wx.dust > 0) {
      // the haze turns the colour of the sand, and the sky with it, most near the ground
      const ochre = new THREE.Color().setRGB(0.74, 0.6, 0.43, SRGB).multiplyScalar(air);
      const k = wx.dust * (0.35 + 0.65 * (1 - smoothstep(1500, 3200, camPos.y)));
      this.fog.color.lerp(ochre, 0.85 * k);
      (u.horizonColor.value as THREE.Color).lerp(ochre, 0.7 * k);
      (u.zenithColor.value as THREE.Color).lerp(ochre, 0.1 * k);
    }
    // sunlit haze: stronger forward scattering when the sun is low
    FOG_SUN[0] = this.sunDir.x;
    FOG_SUN[1] = this.sunDir.y;
    FOG_SUN[2] = this.sunDir.z;
    FOG_SUN[3] = this.scattering ? (1 + 0.8 * (1 - smoothstep(4, 30, p.sunElev))) * (1 - under) : 0;
    SUN_VIEW[0] = this.sunDir.x;
    SUN_VIEW[1] = this.sunDir.y;
    SUN_VIEW[2] = this.sunDir.z;
    SUN_VIEW[3] = NIGHT.dark || p.night ? 0 : smoothstep(-1.5, 3, p.sunElev) * (1 - under);
    const sc = this.skyMat.uniforms.sunColor.value as THREE.Color;
    const scm = Math.max(1e-3, sc.r, sc.g, sc.b);
    SUN_VIEW_COLOR[0] = sc.r / scm;
    SUN_VIEW_COLOR[1] = sc.g / scm;
    SUN_VIEW_COLOR[2] = sc.b / scm;
    FOG_SUN_COLOR[0] = sc.r;
    FOG_SUN_COLOR[1] = sc.g;
    FOG_SUN_COLOR[2] = sc.b;
    // visibility: rain, snow and mist thicken the haze; inside cloud it is a whiteout
    // (a sandstorm thickens it near the ground: a few kilometres down among the dunes, clearing above them)
    const murk = (1 + Math.pow(1 - wx.vis, 1.6) * 40 * (0.35 + 0.65 * under)) * (1 + 5.5 * dustLow);
    // high up the camera is above most of the air: the haze thins, leaving only a blue veil
    // at the far limb of the Earth
    const thin = Math.max(0.07, Math.exp(-Math.max(0, camPos.y - 10000) / 15000));
    this.fog.density = (1 / 85000) * this.baseHaze * this.hazeScale * murk * thin + this.inCloud * (1 / 260);
    if (this.inCloud > 0) {
      const white = new THREE.Color().setRGB(0.78, 0.8, 0.84, SRGB).multiplyScalar((1 - 0.4 * wx.gloom) * air);
      this.fog.color.lerp(p.night ? white.multiply(MOONLIT) : white, this.inCloud);
    }

    if (NIGHT.dark) this.goDark();
    this.scene.environmentIntensity = this.skyGloss();
    this.sky.position.copy(camPos);
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 1500);
    this.sun.target.updateMatrixWorld();
  }

  /**
   * PITCH BLACK: no sun, no moon, no sky glow. Only faint starlight is
   * left (enough for night-vision goggles to amplify); the naked eye sees
   * nothing but light sources (the night pass crushes the rest).
   */
  /** how much of the sky paint and glass mirror (set each frame: the night can turn black, or goggles go on, in flight) */
  private skyGloss(): number {
    return NIGHT.dark ? (NIGHT.nvg ? 0.02 : 0.003) : 0.55;
  }

  private goDark(): void {
    const flash = this.weather.flash;
    this.sun.intensity = 0;
    // (the goggles pick up this last trace of light; to the naked eye there is next to none)
    this.hemi.intensity = (NIGHT.nvg ? 0.06 : 0.008) + flash * 2.5;
    const sky = new THREE.Color().setRGB(0.004, 0.005, 0.009, SRGB).addScalar(flash * 0.4);
    this.zenithColor.copy(sky);
    this.horizonColor.copy(sky);
    const u = this.skyMat.uniforms;
    (u.zenithColor.value as THREE.Color).copy(sky);
    (u.horizonColor.value as THREE.Color).copy(sky);
    (u.groundHaze.value as THREE.Color).copy(sky);
    (u.sunColor.value as THREE.Color).setRGB(0, 0, 0);
    u.stars.value = 0;
    this.fog.color.copy(sky);
    FOG_SUN[3] = 0;
    FOG_SUN_COLOR[0] = FOG_SUN_COLOR[1] = FOG_SUN_COLOR[2] = 0;
  }

  /** Sky colour in a direction (used by the water shader and clouds). */
  get uniformsForWater(): { horizon: THREE.Color; zenith: THREE.Color; sunDir: THREE.Vector3; sunColor: THREE.Color } {
    return {
      horizon: this.horizonColor,
      zenith: this.zenithColor,
      sunDir: this.sunDir,
      sunColor: this.skyMat.uniforms.sunColor.value as THREE.Color,
    };
  }

  private envTarget: THREE.WebGLRenderTarget | null = null;
  /** kept between builds: a new generator recompiles its blur shaders every time */
  private pmrem: THREE.PMREMGenerator | null = null;
  private envScene: THREE.Scene | null = null;
  private envMat: THREE.ShaderMaterial | null = null;
  /** what the current map was built from: the same sky again is not rebuilt */
  private envKey = '';

  /** Image-based lighting from the current sky so metal and paint reflect it. */
  buildEnvMap(renderer: THREE.WebGLRenderer): void {
    const p = this.preset;
    // under a cloud deck the sky that paint and glass reflect is flat grey
    const wx = this.weather;
    const grey = Math.max(wx.deckSolid * (0.55 + 0.45 * wx.gloom), wx.gloom * 0.25);
    const g = 0.62 - 0.3 * wx.gloom;
    const air = p.night?.air ?? 1;
    const cloud = new THREE.Color().setRGB(g, g * 1.02, g * 1.07, THREE.SRGBColorSpace).multiplyScalar(air);
    if (p.night) cloud.multiply(MOONLIT);
    const top = new THREE.Color().setRGB(...p.zenith, THREE.SRGBColorSpace).lerp(cloud.clone().multiplyScalar(0.85), grey);
    const mid = new THREE.Color().setRGB(...p.horizon, THREE.SRGBColorSpace).lerp(cloud, grey);
    const sunCol = new THREE.Color().setRGB(...p.sunColor, THREE.SRGBColorSpace).multiplyScalar((1 - 0.95 * wx.deckSolid) * (p.night?.glow ?? 1));
    this.scene.environmentIntensity = this.skyGloss();
    const d = this.sunDir;
    const key = [this.preset.night ? 'n' : '', top.getHexString(), mid.getHexString(), sunCol.getHexString(), d.x.toFixed(3), d.y.toFixed(3), d.z.toFixed(3)].join();
    if (key === this.envKey && this.envTarget) {
      this.scene.environment = this.envTarget.texture;
      return;
    }
    if (!this.envMat || !this.envScene) {
      this.envMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {
          top: { value: new THREE.Color() },
          mid: { value: new THREE.Color() },
          bot: { value: new THREE.Color().setRGB(0.36, 0.3, 0.26, THREE.SRGBColorSpace) },
          sunDir: { value: new THREE.Vector3() },
          sunCol: { value: new THREE.Color() },
        },
        vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader:
          'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vD;' +
          'void main(){ vec3 d = normalize(vD); vec3 c = d.y > 0.0 ? mix(mid, top, pow(d.y, 0.5)) : mix(mid * 0.8, bot, clamp(-d.y * 4.0, 0.0, 1.0));' +
          ' c += sunCol * pow(max(dot(d, sunDir), 0.0), 64.0) * 6.0; gl_FragColor = vec4(c, 1.0); }',
      });
      this.envScene = new THREE.Scene();
      this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.envMat));
    }
    const u = this.envMat.uniforms;
    (u.bot.value as THREE.Color).setRGB(0.36, 0.3, 0.26, THREE.SRGBColorSpace).multiplyScalar(air);
    (u.top.value as THREE.Color).copy(top);
    (u.mid.value as THREE.Color).copy(mid);
    (u.sunDir.value as THREE.Vector3).copy(d);
    (u.sunCol.value as THREE.Color).copy(sunCol);
    this.pmrem ??= new THREE.PMREMGenerator(renderer);
    const rt = this.pmrem.fromScene(this.envScene, 0);
    this.envTarget?.dispose();
    this.envTarget = rt;
    this.envKey = key;
    this.scene.environment = rt.texture;
  }

  /** How bright the ambient scene is (used for cloud shading). */
  get daylight(): number {
    if (NIGHT.dark) return 0;
    if (this.preset.night) return 0.1;
    return clamp01(this.preset.sunElev / 30) * 0.6 + 0.4;
  }
}
