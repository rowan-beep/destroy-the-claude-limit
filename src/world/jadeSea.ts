// The sea of the JADE ARCHIPELAGO (this map only; every other map draws ocean.ts as before).
//
// Shaded the way real water looks from a plane:
//  - the waves: the Gerstner waves of seaWaves.ts lift a dense patch of water round the camera,
//    and every pixel of sea to the horizon takes its slope from the same waves plus a set of
//    ripples, each faded out before its pixel gets too big to hold it. What a faded wave would
//    have added goes into the roughness (its slope variance, topped up to the real sea's,
//    Cox-Munk), so far water is smooth and glossy, never streaky, and the sun's glint is tight
//    sparkles close by and a soft, wide path far off (Beckmann microfacets, Smith masking).
//  - the reflection: the sky dome's own colours, by Fresnel (water F0 0.02): almost the sky's
//    colour toward the horizon, little of it straight down
//  - the body: light scattered back out of the water from the scene's own sun and sky lights,
//    dark navy in the deep; over the shallows the sand seen through the water, the red lost
//    first, then the green (turquoise, azure, blue with depth); a blue-green glow through
//    crests between the camera and the sun
//  - foam: whitecaps on the most squeezed crests in patches (more with wind), streaks downwind
//    in a gale, surf lines and a wash on the shallows, the churned water of an impact
// Seen from below (a jet sinking, the camera following it under) the surface is the water's
// ceiling: the sky through Snell's window overhead, the deep mirrored outside it; the fog
// turns to blue-green water (FOG_WATER) and the underwater pass tints and lights the view.

import * as THREE from 'three';
import { getWaterNormalTexture } from '../render/textures';
import { Environment } from '../render/environment';
import type { HeightGrid } from './heightGrid';
import { MAP_HALF, KT } from '../core/constants';
import { TERRAIN_LIGHT, TERRAIN_LIGHT_GLSL } from '../render/terrainLight';
import { ringDisc } from '../render/curvature';
import { wind } from '../core/weather';
import { FOG_WATER } from '../render/fog';
import { UNDERWATER } from '../render/underwaterPass';
import { terrainHeight } from './terrain';
import { SEA, SEA_N, SEA_IMPACTS, SEA_DETAIL, IMPACT_LIFE, IMPACT_SHAPE_LIFE, PATCH_R, SEA_KERNEL_GLSL, SEA_UNIFORMS_GLSL, seaForWind, seaHeight, seaUniforms } from './seaWaves';

/** Radius (m) of the sea disc: past the horizon even from the edge of space. */
const SEA_R = 1500000;
/** above this the waves' height is too small to see: the flat disc draws the whole sea */
const PATCH_TOP = 2500;

/** Water depth over the theater (as ocean.ts): the fine coastal map holds sqrt(depth / 400 m). */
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

const DEPTH_GLSL = /* glsl */ `
uniform sampler2D depthMap;
uniform float mapHalf;
// water depth (m) under a point: 0 at the shore, 400 at the deep end of the map (off the map: deep)
float seaDepthAt( vec2 xz ) {
  vec2 duv = ( xz + mapHalf ) / ( 2.0 * mapHalf );
  if ( duv.x < 0.0 || duv.y < 0.0 || duv.x > 1.0 || duv.y > 1.0 ) return 400.0;
  float dep = texture2D( depthMap, duv ).r;
#ifdef TROPIC
  dep *= dep;
#endif
  return dep * 400.0;
}
`;

/** value noise that never tiles (foam, ripple patches, the bend of the ripples' crests) */
const NOISE_GLSL = /* glsl */ `
float hash12( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float vnoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash12( i ), hash12( i + vec2( 1.0, 0.0 ) ), u.x ), mix( hash12( i + vec2( 0.0, 1.0 ) ), hash12( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float fbm3( vec2 p ) {
  return 0.5 * vnoise( p ) + 0.3 * vnoise( p * 2.03 + 17.1 ) + 0.2 * vnoise( p * 4.11 - 9.3 );
}
`;

/**
 * Per-pixel slopes of the waves, the ripples and the impacts, for the lighting. Each wave fades
 * out before a pixel covers a third of its length (`foot`: metres per pixel), and the slope it
 * would have given goes into `rough` instead, so the sun's glint spreads soft and wide far off as
 * on a real sea, with no shimmer. The ripples' crests are bent and broken up (a slow domain warp)
 * and they come in gusty patches, as the wind lays them on real water. Returns the crest height;
 * `grad` gets dh/dx, dh/dz, `jac` the squeeze of the water (1 flat, low on a sharp crest).
 */
const SLOPE_GLSL = /* glsl */ `
float seaSlope( vec2 p, float foot, float shoal, float t, out vec2 grad, out float jac, out float rough ) {
  grad = vec2( 0.0 );
  jac = 1.0;
  rough = 0.0;
  float h = 0.0;
  for ( int i = 0; i < SEA_N; i++ ) {
    float len = 6.2832 / max( seaB[ i ].w, 1e-4 );
    float f = 1.0 - smoothstep( 0.1 * len, 0.36 * len, foot );
    float ka = seaB[ i ].w * seaA[ i ].w * shoal;
    rough += ( 1.0 - f ) * ka * ka * 0.5;
    if ( f <= 0.0 ) continue;
    float q = seaA[ i ].x * p.x + seaA[ i ].y * p.y + seaA[ i ].z;
    float s = sin( q );
    float c = cos( q );
    float a = seaA[ i ].w * f * shoal;
    grad += vec2( seaA[ i ].x, seaA[ i ].y ) * a * c;
    jac -= seaB[ i ].x * seaB[ i ].w * seaB[ i ].w * f * shoal * s;
    h += a * s;
  }
  // the ripples: only where the pixel is small enough to hold them
  if ( foot < 2.5 ) {
    vec2 wq = p / 23.0 + vec2( t * 0.03, -t * 0.02 );
    vec2 warp = ( vec2( vnoise( wq ), vnoise( wq + 31.7 ) ) - 0.5 ) * 5.0;
    float gust = 0.35 + 1.3 * smoothstep( 0.2, 0.85, fbm3( p / 61.0 + vec2( -t * 0.04, t * 0.025 ) ) );
    vec2 pw = p + warp;
    for ( int j = 0; j < SEA_DETAIL; j++ ) {
      vec4 d = seaD[ j ];
      float k = length( d.xy );
      float len = 6.2832 / max( k, 1e-4 );
      float f = 1.0 - smoothstep( 0.1 * len, 0.36 * len, foot );
      float ka = k * d.w;
      rough += ( 1.0 - f ) * ka * ka * 0.5;
      if ( f <= 0.0 ) continue;
      // (the gusts: patches of rougher water; the calm between them stays glossier)
      grad += d.xy * d.w * f * gust * cos( d.x * pw.x + d.y * pw.y + d.z );
      rough += f * ka * ka * 0.5 * max( 0.0, gust * gust - 1.0 ) * 0.25;
    }
  } else {
    for ( int j = 0; j < SEA_DETAIL; j++ ) {
      float ka = length( seaD[ j ].xy ) * seaD[ j ].w;
      rough += ka * ka * 0.5;
    }
  }
  return h;
}

float seaImpactSlope( vec2 p, inout vec2 grad ) {
  float foam = 0.0;
  for ( int i = 0; i < SEA_IMPACTS; i++ ) {
    vec4 m = seaImp[ i ];
    if ( m.w <= 0.0 ) continue;
    vec2 d = p - m.xy;
    float r = length( d );
    float R = 5.0 + 9.0 * m.w;
    float rr = 0.85 * R + ( 11.0 + 9.0 * m.w ) * m.z / ( 1.0 + 0.12 * m.z );
    if ( r > rr + 60.0 ) continue;
    if ( m.z < ${IMPACT_SHAPE_LIFE.toFixed(1)} ) {
      float dh = ( seaImpactShape( r + 0.35, m.z, m.w ) - seaImpactShape( max( r - 0.35, 0.0 ), m.z, m.w ) ) / 0.7;
      grad += d / max( r, 0.5 ) * dh;
    }
    // white water: the crown ring as it runs out, and the churned patch where it went in
    float w = 0.4 * R + 1.5 * m.z;
    float ur = ( r - rr ) / w;
    float crest = exp( -ur * ur ) * exp( -0.35 * m.z ) * smoothstep( 0.0, 0.2, m.z );
    float uc = r / ( R * ( 1.1 + 0.12 * m.z ) );
    float churn = exp( -uc * uc ) * ( 1.0 - smoothstep( 12.0, ${IMPACT_LIFE.toFixed(1)}, m.z ) ) * smoothstep( 0.15, 0.7, m.z );
    foam = max( foam, crest * 0.8 + churn );
  }
  return clamp( foam, 0.0, 1.0 );
}
`;

const VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vRel;
varying vec2 vGrid;
uniform vec2 seaOrigin;
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
${SEA_UNIFORMS_GLSL}
${SEA_KERNEL_GLSL}
${DEPTH_GLSL}
void main() {
  vec4 wp = modelMatrix * vec4( position, 1.0 );
  // the water at rest here, relative to the origin the wave phases are folded round
  vGrid = wp.xz - seaOrigin;
#ifdef WAVES
  float dist = length( wp.xz - cameraPosition.xz );
  vec3 d = seaDisp( vGrid.x, vGrid.y, dist, seaShoal( seaDepthAt( wp.xz ) ) );
  d.y += seaImpactH( vGrid.x + d.x, vGrid.y + d.z );
  wp.xyz += d;
#endif
  vWorldPos = wp.xyz;
  vec4 mvPosition = curveView( viewMatrix * wp );
  gl_Position = projectionMatrix * mvPosition;
  vRel = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform float time;
uniform vec3 sunDir;
/** the sky shader's own sun glow (its colour, dimmed under the cloud deck) */
uniform vec3 skyGlow;
/** what the sun and the sky shine onto a level surface (the scene's sun and hemisphere lights) */
uniform vec3 sunLight;
uniform vec3 skyLight;
uniform vec3 horizonColor;
uniform vec3 zenithColor;
uniform float horizonDip;
uniform sampler2D normalMap;
${TERRAIN_LIGHT_GLSL}
uniform float holeR;
uniform float seaFoam;
uniform float seaAmp;
uniform float seaSteep;
uniform float capVar;
uniform float seaWind;
uniform vec2 windDir;
uniform vec3 underColor;
varying vec3 vWorldPos;
varying vec3 vRel;
varying vec2 vGrid;
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
${SEA_UNIFORMS_GLSL}
${SEA_KERNEL_GLSL}
${NOISE_GLSL}
${SLOPE_GLSL}
${DEPTH_GLSL}

// the sky in a direction: the sky dome's own colours (so the sea reflects the sky you see)
vec3 skyAt( vec3 d ) {
  float y = d.y + horizonDip;
  vec3 col = y >= 0.0 ? mix( horizonColor, zenithColor, pow( clamp( y, 0.0, 1.0 ), 0.42 ) ) : horizonColor * 0.85;
  float sd = max( dot( d, sunDir ), 0.0 );
  col += skyGlow * ( pow( sd, 6.0 ) * 0.22 + pow( sd, 64.0 ) * 0.35 );
  float lowSun = 1.0 - smoothstep( 0.04, 0.45, sunDir.y );
  vec2 hd = normalize( d.xz + vec2( 1e-5 ) );
  float toward = pow( max( dot( hd, normalize( sunDir.xz + vec2( 1e-5 ) ) ), 0.0 ), 3.0 );
  col += skyGlow * toward * lowSun * ( 1.0 - smoothstep( 0.0, 0.3, abs( y ) ) ) * 0.35;
  return col;
}

// microfacets: Beckmann slopes (m2 = mean square slope), Smith masking, Schlick Fresnel for water (F0 0.02)
float beckmannD( float nh, float m2 ) {
  float c2 = nh * nh;
  float t2 = ( 1.0 - c2 ) / max( c2, 1e-4 );
  return exp( -t2 / m2 ) / ( 3.14159 * m2 * c2 * c2 );
}
float smithG1( float c, float m ) {
  c = clamp( c, 1e-3, 1.0 );
  float a = c / ( m * sqrt( max( 1.0 - c * c, 1e-6 ) ) );
  return a < 1.6 ? ( 3.535 * a + 2.181 * a * a ) / ( 1.0 + 2.276 * a + 2.577 * a * a ) : 1.0;
}
float schlick( float c ) {
  return 0.02 + 0.98 * pow( 1.0 - clamp( c, 0.0, 1.0 ), 5.0 );
}

void main() {
  #include <logdepthbuf_fragment>
  // the near patch draws the sea round the camera; the far disc leaves it a hole
  if ( holeR > 0.0 && length( vWorldPos.xz - cameraPosition.xz ) < holeR ) discard;
  vec3 rel = vRel;
  float dist = length( rel );
  vec3 V = -rel / max( dist, 1e-3 );
  float dm = seaDepthAt( vWorldPos.xz );
  float shoal = seaShoal( dm );
  // the waves' slopes at this pixel, each wave (down to the ripples) faded out once the pixel covers
  // a good part of its length; what it would have added goes into the roughness instead
  float foot = max( length( dFdx( vGrid ) ), length( dFdy( vGrid ) ) );
  vec2 grad;
  float jac;
  float rough;
  float crest = seaSlope( vGrid, foot, shoal, time, grad, jac, rough );
  float ifoam = seaImpactSlope( vGrid, grad );
  vec3 N = normalize( vec3( -grad.x, max( jac, 0.3 ), -grad.y ) );
  // mountain and cloud shadows on the water
  vec2 tlv = terrainLight( vWorldPos.xz, 0.0 );
  float shade = tlv.r * ( 1.0 - 0.6 * cloudShadow( vWorldPos.xz, 0.0 ) );
  // the light falling into the water
  vec3 Ed = sunLight * max( sunDir.y, 0.0 ) * shade + skyLight;
  vec3 col;
  float alpha;
  if ( !gl_FrontFacing ) {
    // from under the water: Snell's window overhead (the sky, the sun), the deep mirrored outside it
    vec3 Nd = -N;
    vec3 T = refract( -V, Nd, 1.333 );
    float win = dot( T, T ) > 0.0 ? smoothstep( 0.0, 0.25, T.y ) : 0.0;
    vec3 sky = skyAt( normalize( T + vec3( 0.0, 1e-4, 0.0 ) ) ) * vec3( 0.55, 0.85, 0.85 );
    float sdt = max( dot( normalize( T + vec3( 0.0, 1e-4, 0.0 ) ), sunDir ), 0.0 );
    vec3 glow = sunLight * ( pow( sdt, 300.0 ) * 2.0 + pow( sdt, 12.0 ) * 0.1 );
    col = mix( underColor * 0.8, sky + glow, win );
    alpha = 1.0;
  } else {
    // roughness: the unresolved slopes, plus the capillaries no wave here models; patchy, as the
    // wind leaves glassy slicks and darker rough streaks across a real sea (seen best from up high)
    float slick = fbm3( vWorldPos.xz / 1100.0 + windDir * time * 0.004 );
    float m2 = clamp( ( rough + capVar ) * mix( 0.45, 1.6, smoothstep( 0.25, 0.75, slick ) ), 0.002, 0.3 );
    float m = sqrt( m2 );
    float nv = max( dot( N, V ), 1e-3 );
    float F = schlick( nv );
    // wave faces hide part of the reflection at a low angle (the sea at the horizon is darker than the sky)
    float Gv = smithG1( nv, m );
    // the sky reflected (blurred by the slopes too small to see)
    vec3 R = reflect( -V, N );
    vec3 Rs = vec3( 0.0, m * 0.7, 0.0 );
    vec3 refl = skyAt( R ) * 0.5 + 0.25 * ( skyAt( normalize( R + Rs ) ) + skyAt( normalize( R - Rs ) ) );
    // the water's own colour: sunlight scattered back up out of the deep (dark navy), and over the
    // shallows the sand seen through the water (the red goes first, then the green: turquoise, azure, blue)
    vec3 deep = Ed * vec3( 0.0004, 0.0035, 0.0125 ) * ( 0.9 + 0.2 * vnoise( vWorldPos.xz / 7000.0 ) );
    vec3 Tw = exp( -2.0 * vec3( 0.42, 0.07, 0.04 ) * dm );
    vec3 body = deep;
    if ( Tw.b > 0.003 ) {
      float sandN = vnoise( vWorldPos.xz / 41.0 ) * 0.6 + vnoise( vWorldPos.xz / 9.0 ) * 0.4;
      vec3 sand = mix( vec3( 0.42, 0.38, 0.3 ), vec3( 0.7, 0.66, 0.55 ), sandN );
      vec3 bottom = Ed * sand * 0.318;
      // sunlight dancing on the sand (near the camera only)
      float near = 1.0 - smoothstep( 300.0, 2500.0, dist );
      if ( near > 0.0 && dm < 12.0 ) {
        vec2 cuv = vWorldPos.xz / 11.0;
        float c1 = texture2D( normalMap, cuv + vec2( 0.021, 0.013 ) * time ).r;
        float c2 = texture2D( normalMap, cuv * 1.37 + vec2( 0.41, 0.17 ) - vec2( 0.017, 0.026 ) * time ).g;
        bottom += sunLight * shade * max( sunDir.y, 0.0 ) * pow( 1.0 - abs( c1 - c2 ), 14.0 ) * 0.12 * near * smoothstep( 0.2, 1.5, dm );
      }
      body = mix( deep, bottom, Tw );
    }
    // light through the crests: a wave between the camera and the sun glows green-blue
    float lift = clamp( crest / max( seaAmp, 0.05 ), 0.0, 1.0 );
    vec3 sunH = normalize( vec3( sunDir.x, 0.0, sunDir.z ) + vec3( 1e-4, 0.0, 0.0 ) );
    float back = pow( max( dot( -V, sunH ), 0.0 ), 3.0 ) * clamp( 1.0 - abs( V.y ) * 1.3, 0.0, 1.0 );
    body += sunLight * shade * vec3( 0.003, 0.03, 0.026 ) * back * lift * lift * ( 1.0 - smoothstep( 800.0, 5000.0, dist ) );
    float refK = F * Gv;
    col = body * ( 1.0 - refK ) + refl * refK;
    // the sun's glint: tight sparkles close by, a soft wide path far out
    float nl = dot( N, sunDir );
    if ( nl > 0.0 && sunDir.y > -0.02 ) {
      vec3 H = normalize( sunDir + V );
      float D = beckmannD( max( dot( N, H ), 1e-4 ), m2 );
      float G = Gv * smithG1( nl, m );
      col += sunLight * shade * min( 6.0 * D * schlick( dot( V, H ) ) * G / ( 4.0 * nv ), 60.0 );
    }
    // foam, drifting slowly downwind
    vec2 pw = vWorldPos.xz - windDir * time * 0.8;
    float foam = 0.0;
    float foamFar = mix( 2500.0, 14000.0, seaFoam );
    if ( dist < foamFar ) {
      // whitecaps where the wind tears the top off the sharpest crests, in patches
      float squeeze = ( 1.0 - jac ) / max( seaSteep, 0.05 );
      float patchN = fbm3( pw / 45.0 );
      float capM = smoothstep( mix( 0.68, 0.45, seaFoam ), mix( 0.95, 0.75, seaFoam ), squeeze + ( patchN - 0.5 ) * 0.5 );
      if ( capM > 0.0 ) foam = capM * smoothstep( 0.35, 0.75, fbm3( pw / 2.7 ) + capM * 0.3 ) * ( 0.3 + 0.7 * seaFoam );
      // in a gale, long streaks of old foam lying downwind
      if ( seaWind > 10.0 ) {
        vec2 ac = vec2( dot( pw, windDir ), dot( pw, vec2( -windDir.y, windDir.x ) ) );
        float st = smoothstep( 0.6, 0.85, vnoise( vec2( ac.x / 70.0, ac.y / 3.5 ) ) ) * smoothstep( 0.4, 0.8, vnoise( vec2( ac.x / 9.0, ac.y / 1.3 ) ) );
        foam = max( foam, st * 0.5 * smoothstep( 10.0, 17.0, seaWind ) );
      }
      foam *= 1.0 - smoothstep( foamFar * 0.4, foamFar, dist );
    }
    // surf: the waves breaking in lines as they run up the shallows, and the wash on the sand
    if ( dm < 6.0 && dist < 9000.0 ) {
      float sn = fbm3( pw / 14.0 );
      float band = sin( dm * 2.6 - time * 1.1 + sn * 5.0 );
      float surf = smoothstep( 0.6, 0.95, band ) * smoothstep( 6.0, 1.2, dm ) * smoothstep( 0.05, 0.5, dm ) * smoothstep( 0.35, 0.7, sn + 0.15 );
      float wash = smoothstep( 0.5, 0.08, dm ) * smoothstep( 0.0, 0.08, dm ) * smoothstep( 0.3, 0.6, fbm3( pw / 3.0 + time * 0.15 ) );
      foam = max( foam, max( surf * 0.55, wash * 0.75 ) * ( 1.0 - smoothstep( 2500.0, 9000.0, dist ) ) );
    }
    // the churned water and the running crown ring where something went in
    foam = max( foam, ifoam * smoothstep( 0.3, 0.65, fbm3( pw / 4.0 ) + ifoam * 0.4 ) );
    foam = clamp( foam, 0.0, 1.0 );
    col = mix( col, Ed * vec3( 0.25, 0.26, 0.27 ), foam * 0.92 );
    // (the sand shows through the shallowest water at the waterline)
    alpha = mix( 0.15, 1.0, 1.0 - exp( -dm / 1.3 ) );
    alpha = max( max( alpha, refK ), foam );
    alpha = mix( alpha, 1.0, smoothstep( 3000.0, 20000.0, dist ) );
  }
  gl_FragColor = vec4( col, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** the water seen from inside (linear): tropical teal going dark with depth */
const UNDER = new THREE.Color().setRGB(0.05, 0.36, 0.38, THREE.SRGBColorSpace);

export class JadeSea {
  readonly water: THREE.Mesh;
  private patch: THREE.Mesh;
  readonly abyss: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private A = new Float32Array(SEA_N * 4);
  private B = new Float32Array(SEA_N * 4);
  private I = new Float32Array(SEA_IMPACTS * 4);
  private D = new Float32Array(SEA_DETAIL * 4);
  /** how far the camera is under the surface (m; 0 above it) */
  camDepth = 0;

  /** seconds the sea has been running (the waves' clock) */
  get time(): number {
    return SEA.t;
  }

  constructor(
    scene: THREE.Scene,
    private env: Environment,
    grid: HeightGrid,
    fine: { data: Uint8Array; n: number } | null = null,
  ) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          normalMap: { value: null },
          time: { value: 0 },
          sunDir: { value: new THREE.Vector3() },
          skyGlow: { value: new THREE.Color() },
          sunLight: { value: new THREE.Color() },
          skyLight: { value: new THREE.Color() },
          horizonColor: { value: new THREE.Color() },
          zenithColor: { value: new THREE.Color() },
          horizonDip: { value: 0 },
          depthMap: { value: depthTexture(grid, fine) },
          mapHalf: { value: MAP_HALF },
          holeR: { value: 0 },
          seaOrigin: { value: new THREE.Vector2() },
          seaFoam: { value: 0 },
          seaAmp: { value: 1 },
          seaSteep: { value: 0.3 },
          capVar: { value: 0.005 },
          seaWind: { value: 5 },
          windDir: { value: new THREE.Vector2(0, -1) },
          underColor: { value: UNDER.clone() },
        },
      ]),
      transparent: true,
      depthWrite: true,
      fog: true,
      // (seen from below too: a jet sinking, the camera following it under)
      side: THREE.DoubleSide,
    });
    // the wave arrays are shared by reference (never cloned): one fill per frame drives every material
    Object.assign(this.mat.uniforms, { seaA: { value: this.A }, seaB: { value: this.B }, seaImp: { value: this.I }, seaD: { value: this.D } });
    if (fine) this.mat.defines = { TROPIC: 1 };
    this.mat.uniforms.normalMap.value = getWaterNormalTexture();
    Object.assign(this.mat.uniforms, TERRAIN_LIGHT);
    // the sea out to the horizon: concentric rings, dense near the camera (it follows the Earth's curve from high up)
    const geo = ringDisc(SEA_R, 100, 128, 10);
    this.water = new THREE.Mesh(geo, this.mat);
    this.water.frustumCulled = false;
    this.water.renderOrder = 1;
    this.water.name = 'water';
    scene.add(this.water);

    // the moving sea round the camera: rings ~4 % of their radius apart, so every wave is
    // drawn by at least four vertices out to where it fades
    const pm = this.mat.clone();
    pm.uniforms = { ...this.mat.uniforms, holeR: { value: 0 } };
    pm.defines = { ...this.mat.defines, WAVES: 1 };
    this.patch = new THREE.Mesh(ringDisc(PATCH_R, 150, 168, 1.2), pm);
    this.patch.frustumCulled = false;
    this.patch.renderOrder = 1;
    this.patch.name = 'water-near';
    scene.add(this.patch);

    // same rings as the sea, so it stays 90 m under it all the way to the horizon
    this.abyss = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.03, 0.14, 0.26, THREE.SRGBColorSpace), fog: true }));
    this.abyss.position.y = -90;
    this.abyss.frustumCulled = false;
    this.abyss.name = 'abyss';
    scene.add(this.abyss);
  }

  update(dt: number, camPos: THREE.Vector3): void {
    if (dt > 0 && dt < 1) SEA.t += dt;
    // the sea the wind (and a storm) raises: a storm blows at least 30 kt, rain about 20
    const gloom = this.env.weather.gloom;
    seaForWind(Math.max(wind.surfaceKts * KT, 20 * gloom), wind.fromDeg + 180);
    const u = this.mat.uniforms;
    u.time.value = SEA.t;
    // the scene's own light and sky, so the sea matches everything else at any time of day
    const env = this.env;
    const e = env.uniformsForWater;
    (u.sunDir.value as THREE.Vector3).copy(e.sunDir);
    (u.skyGlow.value as THREE.Color).copy(e.sunColor);
    (u.sunLight.value as THREE.Color).copy(env.sun.color).multiplyScalar(env.sun.intensity);
    (u.skyLight.value as THREE.Color).copy(env.hemi.color).multiplyScalar(env.hemi.intensity);
    (u.horizonColor.value as THREE.Color).copy(e.horizon);
    (u.zenithColor.value as THREE.Color).copy(e.zenith);
    u.horizonDip.value = Math.sqrt((2 * Math.max(0, camPos.y)) / 6371000) * 0.9;
    // the wave phases folded round a point near the camera (32-bit floats stay precise there)
    const ox = Math.round(camPos.x / 16) * 16, oz = Math.round(camPos.z / 16) * 16;
    (u.seaOrigin.value as THREE.Vector2).set(ox, oz);
    seaUniforms(SEA.t, ox, oz, this.A, this.B, this.I, this.D);
    u.seaFoam.value = SEA.foam;
    u.capVar.value = SEA.capVar;
    u.seaWind.value = SEA.U;
    (u.windDir.value as THREE.Vector2).set(Math.sin((SEA.toDeg * Math.PI) / 180), -Math.cos((SEA.toDeg * Math.PI) / 180));
    u.seaAmp.value = SEA.ampSum;
    u.seaSteep.value = SEA.steep;
    this.water.position.set(camPos.x, 0, camPos.z);
    this.patch.position.set(camPos.x, 0, camPos.z);
    const near = camPos.y < PATCH_TOP;
    this.patch.visible = near;
    u.holeR.value = near ? PATCH_R - 1 : 0;
    this.abyss.position.set(camPos.x, -90, camPos.z);

    // the camera under the water: blue-green fog, darker the deeper it goes, and the underwater pass
    const ground = terrainHeight(camPos.x, camPos.z);
    const depth = camPos.y < 30 && ground < 0.5 ? seaHeight(camPos.x, camPos.z, -ground) - camPos.y : 0;
    this.camDepth = Math.max(0, depth);
    UNDERWATER.depth = this.camDepth;
    if (this.camDepth > 0) {
      const k = Math.exp(-this.camDepth / 60);
      const day = Math.max(0.08, Math.min(1, e.sunDir.y * 1.6 + 0.25));
      FOG_WATER[0] = UNDER.r * k * day;
      FOG_WATER[1] = UNDER.g * k * day;
      FOG_WATER[2] = UNDER.b * k * day;
      // (tropical water: you see a jet 40-60 m off)
      FOG_WATER[3] = 1 / 38;
      (u.underColor.value as THREE.Color).setRGB(FOG_WATER[0], FOG_WATER[1], FOG_WATER[2]);
    } else FOG_WATER[3] = 0;
  }
}
