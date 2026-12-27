// The clouds as real volumes. For every pixel of a smaller picture a ray is walked through the cloud
// layer: the cloud map (cloudMap.ts) says where clouds stand, 3-D noise carves their billows and frayed
// edges, and at each step the light that gets there from the sun through the cloud is added up. The
// picture is blended with the last frames' (moved to where the camera looks now), which evens out the
// steps, and then laid over the scene, sharp against whatever stands in front of or inside the cloud.
//
// The way of building the shapes (a noise of billows, eaten away by finer noise, over a map and a
// profile by height) is the one published for Horizon Zero Dawn's clouds ("Nubis", SIGGRAPH 2015/2017).

import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { CloudMap, MAP_RES, MAP_SIZE, RANGE, TOWER_KM } from '../world/cloudMap';
import { inScene, NO_CLOUD, takeDepth, VOLUME, volumeUniforms, VOLUME_GLSL } from './volume';

export type CloudTier = 'low' | 'medium' | 'high' | 'ultra';
/** the picture's size against the screen's and its most rows (a 4K screen costs little more than a 1080p
 * one), the most steps on a ray, and the steps toward the sun (GUESS: tuned by eye and by timing) */
export const CLOUD_TIERS: Record<CloudTier, { scale: number; rows: number; steps: number; sun: number }> = {
  low: { scale: 0.3, rows: 330, steps: 56, sun: 3 },
  medium: { scale: 0.4, rows: 440, steps: 80, sun: 4 },
  high: { scale: 0.5, rows: 600, steps: 104, sun: 5 },
  ultra: { scale: 0.62, rows: 900, steps: 144, sun: 6 },
};

const FULL_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vDir;
uniform mat4 uUnproject;
void main() {
  vUv = uv;
  vDir = ( uUnproject * vec4( uv * 2.0 - 1.0, 0.0, 1.0 ) ).xyz;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

const MARCH_FRAG = /* glsl */ `
precision highp float;
layout( location = 1 ) out vec4 outDist;
${VOLUME_GLSL}
varying vec2 vUv;
varying vec3 vDir;
uniform sampler2D uMap;      // depth inside, base (km), height (km), way to the nearest cloud (km)
uniform vec3 uMapAt;         // its middle (x, z) and its size (m)
uniform vec4 uSlab;          // lowest and highest cloud (m), where they fade out (m)
uniform vec4 uDeck;          // the solid layer: base, top (m), how solid, cover
uniform vec2 uDrift;
uniform vec3 uCam;
uniform vec3 uSun;
uniform vec3 uShade;
uniform vec3 uSky;
uniform float uScatter;
uniform float uShift;        // how far this frame's samples are shifted, in steps
uniform vec2 uCell;          // the scene's pixels in one of this picture's

const float SIGMA = 0.05;    // how much of the light a metre of dense cloud takes

float remap01( float v, float a, float b ) { return clamp( ( v - a ) / ( b - a ), 0.0, 1.0 ); }

// how dense the cloud is here (0..1); hOut: how high in its cloud (0 base, 1 top)
float cloudAt( vec3 p, float alt, vec4 m, float far, bool fine, out float hOut ) {
  float base = m.y * 1000.0, H = m.z * 1000.0;
  float h = ( alt - base ) / H;
  float e = -1.0;
  hOut = clamp( h, 0.0, 1.0 );
  if ( h > 0.0 && h < 1.05 ) {
    // a cumulus is a dome; a storm tower a column that spreads into an anvil
    float dome = pow( h, 1.6 ) * 0.95;
    // (its rim stays well inside the ground it has on the map)
    float column = mix( mix( 0.52, 0.68, smoothstep( 0.0, 0.62, h ) ), 0.36, smoothstep( 0.6, 0.88, h ) ) + 0.62 * smoothstep( 0.84, 1.04, h );
    // (a tower is kilometres thick: its sides are as steep as a small cloud's, or it would fall into crumbs)
    float lumps = m.z > ${TOWER_KM.toFixed(1)} ? textureLod( volNoise, vec3( p.x, alt * 0.8, p.z ) / 17000.0, 0.0 ).r : 1.0;
    e = m.z > ${TOWER_KM.toFixed(1)} ? ( m.x - column ) * 3.4 - ( 1.0 - lumps ) * 1.5 + 0.35 : m.x - dome;
  }
  // the solid layer
  if ( uDeck.z > 0.01 ) {
    float hd = ( alt - uDeck.x ) / ( uDeck.y - uDeck.x );
    if ( hd > 0.0 && hd < 1.0 ) {
      float n = textureLod( volNoise, vec3( p.xz / 21000.0 + uDrift, 0.37 ), 0.0 ).r;
      float ed = ( uDeck.w * 1.7 - 1.0 ) * uDeck.z + ( n - 0.5 ) * 1.3 - pow( hd, 3.0 ) * 1.6;
      if ( ed > e ) { e = ed; hOut = hd; h = hd; }
    }
  }
  // (away from the cloud's own body only shreds are left of it, no little balls)
  if ( e < 0.0 ) e *= 1.9;
  if ( e < -0.36 ) return 0.0;
  // billows about a kilometre wide, a little flattened
  vec3 q = p + vec3( uDrift.x, 0.0, uDrift.y ) * 9000.0;
  vec4 n = textureLod( volNoise, q * vec3( 1.0, 1.35, 1.0 ) / 4700.0, 0.0 );
  float s = e + ( n.r * 0.72 + n.g * 0.28 - 0.5 ) * 0.95;
  // a flat base, where the rising air reaches its condensation level
  s -= ( 1.0 - smoothstep( 0.0, 0.07, h ) ) * 0.55;
  if ( s <= 0.0 ) return 0.0;
  if ( fine ) {
    // eaten away at the edge by finer lumps: round ones up high, wisps below
    vec3 bend = ( n.gba - 0.5 ) * 130.0;
    vec4 d = textureLod( volNoise, ( q + bend ) / 1050.0, 0.0 );
    float f = d.r * 0.4 + d.g * 0.35 + d.b * 0.25;
    f = 1.0 - f;
    float edge = 1.0 - clamp( s * 1.9, 0.0, 1.0 );
    s -= f * 0.56 * edge * ( 1.0 - smoothstep( 22000.0, 42000.0, far ) * 0.5 );
    if ( far < 9000.0 && s > 0.0 ) {
      vec4 d2 = textureLod( volNoise, ( q - bend * 0.6 ) / 610.0, 0.0 );
      s -= ( 1.0 - d2.r * 0.55 - d2.g * 0.45 ) * 0.34 * edge * ( 1.0 - smoothstep( 4000.0, 9000.0, far ) );
    }
  } else s -= 0.07;
  return clamp( s * 5.0, 0.0, 1.0 );
}

vec4 mapAt( vec2 xz ) { return textureLod( uMap, ( xz - uMapAt.xy ) / uMapAt.z + 0.5, 0.0 ); }

void main() {
  vec3 dir = normalize( vDir );
  gl_FragColor = vec4( 0.0 );
  outDist = vec4( 40.0, 40.0, 0.0, 1.0 );
  // the farthest thing in this cell of pixels: a jet close by never cuts a hole into the cloud behind
  // it (the picture is laid over by depth, pixel by pixel)
  float scene = 0.0;
  for ( int i = 0; i < 4; i ++ ) {
    vec2 o = vec2( float( i & 1 ), float( i >> 1 ) ) - 0.5;
    scene = max( scene, volSceneDist( vUv + o * uCell / volRes, dir ) );
  }
  if ( scene < 400.0 ) scene = 1e9;

  // the Earth curves away under the far clouds (as curvature.ts bends everything else)
  float curve = smoothstep( 3000.0, 25000.0, uCam.y ) * 7.848e-8;
  float hs = max( length( dir.xz ), 1e-4 );
  float lo = uSlab.x - curve * uSlab.w * uSlab.w, hi = uSlab.y;
  float t0 = 0.0, t1 = uSlab.w / hs;
  if ( abs( dir.y ) > 1e-5 ) {
    float a = ( lo - uCam.y ) / dir.y, b = ( hi - uCam.y ) / dir.y;
    t0 = max( t0, min( a, b ) );
    t1 = min( t1, max( a, b ) );
  } else if ( uCam.y < lo || uCam.y > hi ) return;
  t1 = min( t1, scene );
  if ( t1 <= t0 || hi <= 0.0 ) return;

  float jit = fract( volDither( gl_FragCoord.xy ) + uShift );
  float mu = dot( dir, uSun );
  // straight through, scattered a few times, scattered many times: each reaches deeper and points less
  float ph0 = mix( 0.62, volHG( mu, 0.72 ) * 0.5 + 0.55, uScatter ), ph1 = mix( 1.0, 0.82 + volHG( mu, 0.35 ) * 0.2, uScatter );
  vec3 col = vec3( 0.0 );
  float T = 1.0, sumD = 0.0, sumW = 0.0, front = -1.0;
  float t = t0;
  // (every sample sits on the same row of steps, each shifted by the same part of a step: only so do the
  // shifts of many frames even out. Clear air is crossed two steps at a time; on meeting a cloud after
  // such a stride the step left out is taken first)
  float skipped = -1.0;
  bool stride = true;
  // (a step through clear air costs a fifth of one in cloud: a ray that has skimmed past a near cloud still
  // has steps enough for those behind it)
  float budget = float( STEPS );
  for ( int i = 0; i < STEPS * 5; i ++ ) {
    if ( t >= t1 || T < 0.012 || budget <= 0.0 ) break;
    budget -= 0.2;
    float ds = clamp( t * 0.0075, 36.0, 520.0 ) * STEP_K;
    // (a ray along a whole layer must still get to its end)
    float used = 1.0 - budget / float( STEPS );
    ds = max( ds, ( t1 - t ) / ( budget * 3.0 + 1.0 ) * smoothstep( 0.4, 0.85, used ) );
    // nothing near: straight on to the next cloud (measured from the step, not from the shifted sample:
    // that would undo the shift)
    vec3 p = uCam + dir * t;
    float r = t * hs, alt = p.y + curve * r * r;
    vec4 m = mapAt( p.xz );
    float clear = m.w > 0.35 ? ( m.w - 0.3 ) * 1000.0 / hs : 0.0;
    if ( uDeck.z > 0.01 ) {
      float up = max( alt - uDeck.y, uDeck.x - alt );
      clear = up > 20.0 ? min( clear, up / max( abs( dir.y ), 0.002 ) ) : 0.0;
    }
    if ( clear > ds * 2.0 ) { t += clear; stride = true; skipped = -1.0; continue; }
    float tt = t + jit * ds;
    p = uCam + dir * tt;
    r = tt * hs;
    alt = p.y + curve * r * r;
    m = mapAt( p.xz );
    float h;
    float d = cloudAt( p, alt, m, tt, true, h );
    if ( d <= 0.0 ) {
      t += ds;
      skipped = -1.0;
      if ( stride ) { skipped = t; t += ds; }
      stride = true;
      continue;
    }
    if ( skipped >= 0.0 ) { t = skipped; skipped = -1.0; stride = false; continue; }
    budget -= 0.8;
    d *= 1.0 - smoothstep( uSlab.z, uSlab.w, r );
    if ( front < 0.0 ) front = tt;
    // the light from the sun: how much cloud lies that way
    float od = 0.0, step1 = 55.0, at = 0.0;
    for ( int k = 0; k < SUN_STEPS; k ++ ) {
      at += step1 * 0.5;
      vec3 q = p + uSun * at;
      float hq;
      od += cloudAt( q, alt + uSun.y * at, mapAt( q.xz ), tt, k < 1 && tt < 16000.0, hq ) * step1;
      at += step1 * 0.5;
      step1 *= 1.95;
    }
    od *= SIGMA;
    // thin edges facing the sun are darker than what lies a little deeper (the creases between billows)
    float powder = mix( 1.0, 1.0 - 0.5 * exp( -d * 3.2 - od * 1.4 ), 0.5 + 0.5 * smoothstep( 0.6, -0.5, mu ) );
    float light = ( exp( -od ) * 0.66 * ph0 + exp( -od * 0.22 ) * 0.36 * ph1 + exp( -od * 0.05 ) * 0.17 ) * powder;
    vec3 amb = mix( uShade, uSky, smoothstep( 0.0, 0.9, h ) ) * ( 0.5 + 0.5 * smoothstep( 0.0, 0.5, h ) );
    amb *= 0.72 + 0.28 * ( 1.0 - d );
    vec3 L = uSun0( light ) + amb;
    // blasts, flares and motors in it or close by light it from within
    for ( int k = 0; k < VOL_FIRES; k ++ ) {
      if ( k >= volFireN ) break;
      vec3 l = volFire[k].xyz - dir * tt;
      float d2 = dot( l, l );
      L += volFireCol[k] * vec3( 0.75, 0.68, 0.6 ) * exp( -sqrt( d2 ) * SIGMA * 0.3 ) / ( d2 + max( volFire[k].w, ds * ds * 0.3 ) );
    }
    float tr = exp( -SIGMA * d * ds * ( 0.75 + 0.5 * h ) ), w = T * ( 1.0 - tr );
    col += L * w;
    sumD += tt * w;
    sumW += w;
    T *= tr;
    t += ds;
  }
  if ( sumW < 0.003 ) return;
  // (all but opaque is opaque: no ground glimmering through a thick cloud)
  float a = 1.0 - T, full = min( 1.0, a * 1.015 );
  gl_FragColor = vec4( col * full / a, full );
  outDist = vec4( sumD / sumW / 1000.0, front / 1000.0, 0.0, 1.0 );
}
`;

const BLEND_FRAG = /* glsl */ `
precision highp float;
layout( location = 1 ) out vec4 outDist;
varying vec2 vUv;
varying vec3 vDir;
uniform sampler2D uNew;
uniform sampler2D uNewDist;
uniform sampler2D uOld;
uniform sampler2D uOldDist;
uniform mat4 uPrev;      // from metres relative to this frame's camera to the last picture
uniform vec2 uTexel;
uniform float uKeep;
void main() {
  vec4 c = textureLod( uNew, vUv, 0.0 );
  vec4 dist = textureLod( uNewDist, vUv, 0.0 );
  // what the neighbours look like: the old picture may not stray far from that
  vec4 m1 = c, m2 = c * c;
  float best = c.a > 0.02 ? dist.x : 1e9, seen = c.a > 0.02 ? 1.0 : 0.0, sum = c.a > 0.02 ? dist.x : 0.0;
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
    if ( x == 0 && y == 0 ) continue;
    vec2 uv = vUv + vec2( float( x ), float( y ) ) * uTexel;
    vec4 s = textureLod( uNew, uv, 0.0 );
    m1 += s; m2 += s * s;
    if ( s.a > 0.02 ) { float d = textureLod( uNewDist, uv, 0.0 ).x; sum += d; seen += 1.0; }
  }
  m1 /= 9.0;
  vec4 dev = sqrt( max( m2 / 9.0 - m1 * m1, 0.0 ) ) * 1.6 + 0.006;
  float far = seen > 0.0 ? sum / seen : 40.0;
  // nothing remembered here (a new view, or a side of the picture just come into sight): one frame alone shows
  // its steps as ripples, so it takes the mean of its neighbours. outDist.z counts the frames that went in
  gl_FragColor = m1;
  outDist = vec4( dist.xy, 1.0, 1.0 );
  if ( uKeep <= 0.0 ) return;
  vec4 q = uPrev * vec4( normalize( vDir ) * far * 1000.0, 1.0 );
  if ( q.w <= 0.0 ) return;
  vec2 uv = q.xy / q.w * 0.5 + 0.5;
  if ( uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 ) return;
  vec4 old = clamp( textureLod( uOld, uv, 0.0 ), m1 - dev, m1 + dev );
  vec4 oldDist = textureLod( uOldDist, uv, 0.0 );
  // (a picture moved by a part of a pixel is blurred a little: fast motion keeps less of it)
  float moved = length( ( uv - vUv ) / uTexel );
  float keep = uKeep * ( 1.0 - 0.25 * smoothstep( 2.0, 40.0, moved ) );
  // (the first frames count alike, or the very first would show through for a quarter of a second)
  float n = min( oldDist.z, 32.0 );
  keep = min( keep, n / ( n + 1.0 ) );
  // (when the view turns, the shifts of several frames no longer even out in one place, so there too the mean of the
  // neighbours counts: from about one pixel a frame on)
  float sharp = smoothstep( 1.0, 8.0, n ) * ( 1.0 - smoothstep( 0.1, 0.9, moved ) );
  gl_FragColor = mix( mix( m1, c, sharp ), old, keep );
  if ( c.a > 0.02 && textureLod( uOld, uv, 0.0 ).a > 0.02 ) outDist = mix( dist, oldDist, keep * 0.8 );
  else if ( c.a <= 0.02 ) outDist = oldDist;
  outDist.z = n + 1.0;
}
`;

const LAY_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec2 vUv;
uniform mat4 uUnproject;
void main() {
  vUv = uv;
  vFogRel = ( uUnproject * vec4( uv * 2.0 - 1.0, 0.0, 1.0 ) ).xyz;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

const LAY_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${VOLUME_GLSL}
varying vec2 vUv;
uniform vec2 uSize;
// a smooth (B-spline) reading of the small picture: no squares in it, from four fetches
vec4 smoothTex( sampler2D s, vec2 uv ) {
  vec2 p = uv * uSize - 0.5, i = floor( p ), f = p - i;
  vec2 w0 = f * ( -0.5 + f * ( 1.0 - 0.5 * f ) ), w1 = 1.0 + f * f * ( -2.5 + 1.5 * f ), w2 = f * ( 0.5 + f * ( 2.0 - 1.5 * f ) ), w3 = f * f * ( -0.5 + 0.5 * f );
  vec2 w12 = w1 + w2, o12 = w2 / w12;
  vec2 a = ( i - 0.5 ) / uSize, b = ( i + 0.5 + o12 ) / uSize, c = ( i + 2.5 ) / uSize;
  vec4 r = textureLod( s, vec2( b.x, a.y ), 0.0 ) * w12.x * w0.y + textureLod( s, vec2( a.x, b.y ), 0.0 ) * w0.x * w12.y
         + textureLod( s, b, 0.0 ) * w12.x * w12.y + textureLod( s, vec2( c.x, b.y ), 0.0 ) * w3.x * w12.y + textureLod( s, vec2( b.x, c.y ), 0.0 ) * w12.x * w3.y;
  return max( r / ( 1.0 - ( w0.x + w3.x ) * ( w0.y + w3.y ) ), 0.0 );
}
void main() {
  vec4 c = smoothTex( volCloud, vUv );
  c.a = min( c.a, 1.0 );
  if ( c.a < 0.003 ) discard;
  vec3 dir = normalize( vFogRel );
  vec2 far = textureLod( volCloudDist, vUv, 0.0 ).xy;
  // what stands in front of the cloud stays clear of it, what is inside is hidden as deep as it is in
  float k = volBefore( volSceneDist( vUv, dir ), far );
  c *= k;
  #ifdef USE_FOG
    vec3 rel = dir * far.x * 1000.0;
    c.rgb = mix( c.rgb, hazeColor( rel ) * c.a, altitudeFogFactor( rel ) );
  #endif
  gl_FragColor = c;
}
`;

const pair = (): THREE.WebGLRenderTarget => {
  const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, count: 2, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
  return t;
};

export class CloudVolume {
  /** lays the clouds over the scene (and, just before it is drawn, makes their picture) */
  readonly mesh: THREE.Mesh;
  readonly uniforms = {
    uUnproject: { value: new THREE.Matrix4() },
    uMap: { value: null as THREE.Texture | null },
    uMapAt: { value: new THREE.Vector3(0, 0, MAP_SIZE) },
    uSlab: { value: new THREE.Vector4(0, 0, RANGE * 0.8, RANGE) },
    uDeck: { value: new THREE.Vector4(0, 1, 0, 0) },
    uDrift: { value: new THREE.Vector2() },
    uCam: { value: new THREE.Vector3() },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color(1, 1, 1) },
    uShade: { value: new THREE.Color(0.5, 0.55, 0.62) },
    uSky: { value: new THREE.Color(0.6, 0.7, 0.85) },
    uScatter: { value: 1 },
    uShift: { value: 0 },
    uCell: { value: new THREE.Vector2(2, 2) },
  };
  private blend = {
    uUnproject: this.uniforms.uUnproject,
    uNew: { value: null as THREE.Texture | null },
    uNewDist: { value: null as THREE.Texture | null },
    uOld: { value: null as THREE.Texture | null },
    uOldDist: { value: null as THREE.Texture | null },
    uPrev: { value: new THREE.Matrix4() },
    uTexel: { value: new THREE.Vector2() },
    uKeep: { value: 0 },
  };
  private tier: CloudTier = 'high';
  private march: FullScreenQuad;
  private marchMat: THREE.ShaderMaterial;
  private blendQuad: FullScreenQuad;
  private fresh = pair();
  private a = pair();
  private b = pair();
  private size = new THREE.Vector2(1, 1);
  private mapTex: THREE.DataTexture;
  private lastPos = new THREE.Vector3(1e9, 0, 0);
  /** last frame's projection * view without the camera's place (that is added in double precision) */
  private lastView = new THREE.Matrix4();
  private started = false;
  private frame = 0;

  constructor() {
    this.mapTex = new THREE.DataTexture(new Uint16Array(MAP_RES * MAP_RES * 4), MAP_RES, MAP_RES, THREE.RGBAFormat, THREE.HalfFloatType);
    this.mapTex.minFilter = this.mapTex.magFilter = THREE.LinearFilter;
    this.uniforms.uMap.value = this.mapTex;
    this.marchMat = new THREE.ShaderMaterial({
      uniforms: { ...volumeUniforms(), ...this.uniforms },
      vertexShader: FULL_VERT,
      fragmentShader: MARCH_FRAG.replace('void main() {', 'uniform vec3 uSunCol;\nvec3 uSun0( float l ) { return uSunCol * l; }\nvoid main() {'),
      glslVersion: null,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      toneMapped: false,
    });
    this.march = new FullScreenQuad(this.marchMat);
    this.blendQuad = new FullScreenQuad(
      new THREE.ShaderMaterial({ uniforms: this.blend, vertexShader: FULL_VERT, fragmentShader: BLEND_FRAG, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false }),
    );
    const g = new THREE.PlaneGeometry(2, 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...volumeUniforms(), uUnproject: this.uniforms.uUnproject, uSize: { value: this.size } },
      vertexShader: LAY_VERT,
      fragmentShader: LAY_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    // (the haze's shared values, by reference: a clone would freeze them)
    for (const k of ['fogSun', 'fogSunColor', 'fogFrame', 'fogScale'] as const) {
      const lib = THREE.UniformsLib.fog as unknown as Record<string, THREE.IUniform>;
      if (lib[k]) mat.uniforms[k] = lib[k];
    }
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.mesh.name = 'clouds';
    this.mesh.onBeforeRender = (r, _s, cam) => this.draw(r, cam as THREE.PerspectiveCamera);
    this.setTier('high');
  }

  setTier(t: CloudTier): void {
    const q = CLOUD_TIERS[t];
    if (this.tier === t && this.marchMat.defines.STEPS) return;
    this.tier = t;
    this.marchMat.defines = { STEPS: q.steps, SUN_STEPS: q.sun, STEP_K: ((112 / q.steps) ** 0.75).toFixed(3) };
    this.marchMat.needsUpdate = true;
  }

  /** a new cloud map */
  setMap(m: CloudMap): void {
    const d = this.mapTex.image.data as unknown as Uint16Array;
    for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(m.data[i]);
    this.mapTex.needsUpdate = true;
    this.uniforms.uMapAt.value.set(m.x, m.z, MAP_SIZE);
  }

  /** forget the last frames (the clouds themselves have changed) */
  reset(): void {
    this.started = false;
  }

  /** The clouds' picture for this camera, made in the middle of the scene's own drawing. */
  private draw(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera): void {
    // (drawn for any other picture, the clouds stay out of it: they are made for this one's size and camera)
    const scene = r.getRenderTarget(), here = inScene(r);
    this.mesh.geometry.setDrawRange(0, here ? 6 : 0);
    if (!here || !scene) return;
    takeDepth(r, cam);
    const q = CLOUD_TIERS[this.tier], u = this.uniforms;
    const scale = Math.min(q.scale, q.rows / scene.height);
    const w = Math.max(1, Math.round(scene.width * scale)), h = Math.max(1, Math.round(scene.height * scale));
    if (this.size.x !== w || this.size.y !== h) {
      this.size.set(w, h);
      for (const t of [this.fresh, this.a, this.b]) t.setSize(w, h);
      this.started = false;
    }
    // rays from the camera, turned to the world but not moved (so nothing is lost far from the map's middle)
    const turn = new THREE.Matrix4().extractRotation(cam.matrixWorld);
    u.uUnproject.value.copy(turn).multiply(rayMatrix(cam));
    const pos = u.uCam.value.setFromMatrixPosition(cam.matrixWorld);
    u.uCell.value.set(scene.width / w, scene.height / h);
    this.frame = (this.frame + 1) % 64;
    u.uShift.value = stepShift(this.frame);
    const jump = pos.distanceTo(this.lastPos);
    const b = this.blend;
    b.uKeep.value = this.started && jump < 400 ? 0.87 : 0;
    b.uTexel.value.set(1 / w, 1 / h);
    b.uPrev.value.copy(this.lastView).multiply(new THREE.Matrix4().makeTranslation(pos.x - this.lastPos.x, pos.y - this.lastPos.y, pos.z - this.lastPos.z));

    const auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.fresh);
    this.march.render(r);
    b.uNew.value = this.fresh.textures[0];
    b.uNewDist.value = this.fresh.textures[1];
    b.uOld.value = this.a.textures[0];
    b.uOldDist.value = this.a.textures[1];
    r.setRenderTarget(this.b);
    this.blendQuad.render(r);
    [this.a, this.b] = [this.b, this.a];
    r.setRenderTarget(scene);
    r.autoClear = auto;
    VOLUME.volCloud.value = this.a.textures[0];
    VOLUME.volCloudDist.value = this.a.textures[1];
    this.started = true;
    this.lastPos.copy(pos);
    this.lastView.makeRotationFromQuaternion(new THREE.Quaternion().setFromRotationMatrix(turn).invert()).premultiply(cam.projectionMatrix);
  }

  /** no clouds are being drawn: nothing hides the smoke */
  static none(): void {
    VOLUME.volCloud.value = NO_CLOUD;
    VOLUME.volCloudDist.value = NO_CLOUD;
  }
}

/**
 * How far frame n's samples are shifted (0..1, in steps): the bits of n in reverse, so a few frames in a row fill
 * the step evenly, half a step apart from one to the next. (A constant stride of 0.618 was cancelled out by a view
 * that turned by two thirds of a pixel a frame; this one only by nearly a whole, where the neighbours take over.)
 */
export function stepShift(n: number): number {
  let v = 0;
  for (let b = 0.5, k = n; k > 0; k >>= 1, b /= 2) if (k & 1) v += b;
  return v;
}

/** from the screen (-1..1) to a ray in the camera's own axes; free of near and far, and so of how depth is stored */
export function rayMatrix(cam: THREE.PerspectiveCamera): THREE.Matrix4 {
  const e = cam.projectionMatrix.elements;
  // x = (ndc.x + p02) / p00, y = (ndc.y + p12) / p11, z = -1
  return new THREE.Matrix4().set(1 / e[0], 0, 0, e[8] / e[0], 0, 1 / e[5], 0, e[9] / e[5], 0, 0, 0, -1, 0, 0, 0, 1);
}
