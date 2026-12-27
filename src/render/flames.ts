// Flames: a burning flare, a rocket motor's exhaust, the fire at a gun's muzzle. Each is a small volume of
// glowing gas that the ray is followed through (not a picture of a glow), so it has its own shape from every
// side: white-hot where it burns, through yellow to a ragged orange edge. What they light up is in fireLights.ts.
//
// From videos: a flare is a white point no bigger than a fist with a flickering tongue torn off it by the wind; a
// Sidewinder's motor a long white-yellow cone, a reduced-smoke motor's short and thin; a Vulcan's flash a
// short tongue standing off the muzzle, orange at its tip, never twice the same shape.

import * as THREE from 'three';
import { startVaporNoise } from './vaporNoise';
import { takeDepth, VOLUME_GLSL, volumeUniforms } from './volume';

export const FLAME = { motor: 0, flare: 1, gun: 2 } as const;
export type FlameKind = keyof typeof FLAME;
/** a flame is never drawn thinner than this (pixels each way from its middle), so a far flare is a bright point */
const LEAST_PX = 1.3;
const MAX = 160;
const FLOATS = 12;

const VERT = /* glsl */ `
attribute vec4 iAt;    // where it starts, its radius
attribute vec4 iAlong; // which way and how far it reaches, its kind
attribute vec4 iFire;  // how hot, its own pattern, its clock, how clean it burns
uniform vec3 uEye;
uniform float uPixel;
flat varying vec4 vAt;   // its start seen from the eye; radius
flat varying vec4 vAx;   // unit axis; length
flat varying vec4 vFire;
flat varying vec2 vKind; // kind, how much is left of its brightness when it is drawn larger than it is
varying vec3 vRel;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec3 a = iAt.xyz - uEye;
  float len = max( length( iAlong.xyz ), 1e-3 ), r = max( iAt.w, uPixel * length( a ) );
  vec3 ax = iAlong.xyz / len;
  vKind = vec2( iAlong.w, pow( iAt.w / r, 0.45 ) );
  len = max( len, r * 2.0 );
  vAt = vec4( a, r );
  vAx = vec4( ax, len );
  vFire = iFire;
  vec3 u = normalize( abs( ax.y ) < 0.9 ? cross( ax, vec3( 0.0, 1.0, 0.0 ) ) : cross( ax, vec3( 1.0, 0.0, 0.0 ) ) ), v = cross( ax, u );
  vRel = a + ( u * position.x + v * position.y ) * 2.0 * r + ax * mix( -r, len, position.z + 0.5 );
  vec4 mvPosition = curveView( viewMatrix * vec4( vRel, 0.0 ) );
  gl_Position = projectionMatrix * vec4( mvPosition.xyz, 1.0 );
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${VOLUME_GLSL}
flat varying vec4 vAt;
flat varying vec4 vAx;
flat varying vec4 vFire;
flat varying vec2 vKind;
varying vec3 vRel;
const int STEPS = 16;
// glowing gas and soot by how hot it is (0..1): dull red, orange, yellow, white
vec3 glow( float t ) {
  vec3 c = mix( vec3( 0.75, 0.1, 0.012 ), vec3( 1.0, 0.36, 0.07 ), smoothstep( 0.04, 0.3, t ) );
  c = mix( c, vec3( 1.0, 0.7, 0.32 ), smoothstep( 0.25, 0.6, t ) );
  return mix( c, vec3( 1.0, 0.94, 0.82 ), smoothstep( 0.55, 0.95, t ) ) * ( 0.14 + t * t * 2.7 );
}
void main() {
  vec3 dir = normalize( vRel ), ax = vAx.xyz;
  float R = vAt.w, len = vAx.w;
  // the part of the ray inside the flame's own tube
  float da = dot( dir, ax ), ea = dot( vAt.xyz, ax );
  vec3 dp = dir - ax * da, ep = - ( vAt.xyz - ax * ea );
  float A = max( dot( dp, dp ), 1e-6 ), B = dot( dp, ep ), C = dot( ep, ep ) - R * R, disc = B * B - A * C;
  if ( disc <= 0.0 ) discard;
  disc = sqrt( disc );
  float t0 = ( -B - disc ) / A, t1 = ( -B + disc ) / A;
  float z0 = ( ea - R ) / ( abs( da ) < 1e-5 ? 1e-5 : da ), z1 = ( ea + len ) / ( abs( da ) < 1e-5 ? 1e-5 : da );
  vec2 uv = gl_FragCoord.xy / volRes;
  t0 = max( max( t0, min( z0, z1 ) ), 0.0 );
  t1 = min( min( t1, max( z0, z1 ) ), volSceneDist( uv, dir ) );
  if ( t1 <= t0 ) discard;
  float dt = ( t1 - t0 ) / float( STEPS ), T = 1.0;
  vec3 col = vec3( 0.0 );
  float kind = vKind.x, seed = vFire.y, clock = vFire.z;
  for ( int i = 0; i < STEPS; i ++ ) {
    vec3 p = dir * ( t0 + ( float( i ) + 0.5 ) * dt ) - vAt.xyz;
    float z = dot( p, ax ), s = z / len;
    vec3 q = ( p - ax * z ) / R;
    float l = length( q );
    // the gas streams along it: its lumps run down the flame, and stretch
    vec4 n = textureLod( volNoise, q * 0.19 + ax * ( z / R * 0.085 - clock * 0.9 ) + seed, 0.0 );
    vec4 f = textureLod( volNoise, q * 0.47 + ax * ( z / R * 0.16 - clock * 1.7 ) + seed * 2.3, 0.0 );
    float rag = ( n.r - 0.55 ) * 0.9 + ( f.g - 0.5 ) * 0.5, heat = 0.0;
    if ( kind < 0.5 ) {
      // a rocket motor: out of the nozzle the gas spreads, burns white down its middle and frays out behind
      if ( z >= 0.0 ) {
        float w = mix( 0.34, 0.86, smoothstep( 0.0, 0.3, s ) ) * mix( 1.0, 0.5, smoothstep( 0.35, 1.0, s ) );
        float e = l / w - rag * ( 0.1 + 0.85 * s );
        heat = exp( - max( e, 0.0 ) * e * 2.3 ) * ( 1.0 - smoothstep( 0.12, 1.0, s - rag * 0.55 ) );
        // (a clean motor's exhaust shows its shocks)
        heat *= 1.0 + vFire.w * 0.45 * cos( z / R * 2.6 ) * exp( - l * l * 6.0 ) * ( 1.0 - s );
      }
    } else if ( kind < 1.5 ) {
      // a flare: a white-hot lump, and the flame the wind tears off it
      // (the lump is never round: it is burning away, spits, and its glare is drawn out downwind)
      vec3 h = p - ax * z * ( z > 0.0 ? 0.72 : 0.0 );
      float lump = exp( - dot( h, h ) / ( R * R * 0.034 ) * exp2( ( 0.55 - f.r ) * 4.5 + ( 0.5 - n.b ) * 2.0 ) );
      float w = 0.3 + 0.5 * smoothstep( -0.05, 0.35, s );
      float e = l / w - rag * ( 0.5 + 1.2 * max( s, 0.0 ) );
      // (whole where it leaves the lump, torn to rags further back)
      float tongue = exp( - max( e, 0.0 ) * e * 2.6 ) * smoothstep( -0.09, 0.0, s ) * ( 1.0 - smoothstep( 0.0, 0.95, s - rag * 1.1 * smoothstep( 0.0, 0.3, s ) ) );
      heat = max( lump * 4.2, tongue * ( 1.35 - 0.6 * smoothstep( 0.0, 0.5, s ) ) );
    } else {
      // a gun's flash: a tongue out of the muzzle, its sides torn differently by every round. It holds together near
      // the gun: torn right through, its end hung in the air ahead of the jet like a flash of its own
      float w = 0.16 + 0.75 * sin( 3.1416 * pow( clamp( s, 0.0, 1.0 ), 0.6 ) ) * ( 0.45 + 1.1 * n.b );
      float e = l / w - rag * 0.7 * smoothstep( 0.0, 0.4, s );
      heat = exp( - max( e, 0.0 ) * e * 2.6 ) * smoothstep( -0.02, 0.05, s ) * ( 1.0 - smoothstep( 0.22, 0.9, s - rag * 0.35 ) );
      heat = mix( heat, heat * heat, 0.35 ) * 1.1;
    }
    heat *= vFire.x * smoothstep( 1.0, 0.8, l );
    if ( heat < 0.01 ) continue;
    float a = 1.0 - exp( - min( heat, 1.4 ) * 2.6 * dt / R );
    // (the lump of a flare burns far brighter than any flame)
    col += T * a * ( glow( min( heat, 1.0 ) ) + vec3( 1.0, 0.9, 0.74 ) * max( heat - 1.0, 0.0 ) * 3.8 );
    T *= 1.0 - a;
  }
  float a = 1.0 - T;
  if ( a < 0.003 ) discard;
  float mid = 0.5 * ( t0 + t1 ), k = vKind.y * volBehindCloud( uv, mid );
  #ifdef USE_FOG
    // (a fire shines a long way through haze that hides what does not burn)
    k *= 1.0 - 0.85 * altitudeFogFactor( dir * mid );
  #endif
  gl_FragColor = vec4( col * k, a * 0.8 * k );
}
`;

export class Flames {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private D = new Float32Array(MAX * FLOATS);
  private buf: THREE.InstancedInterleavedBuffer;
  private eye = { value: new THREE.Vector3() };
  private pixel = { value: 0.001 };
  private origin = new THREE.Vector3();
  count = 0;

  constructor() {
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.geo.index = box.index;
    this.geo.setAttribute('position', box.attributes.position);
    this.buf = new THREE.InstancedInterleavedBuffer(this.D, FLOATS);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    ['iAt', 'iAlong', 'iFire'].forEach((name, i) => this.geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...volumeUniforms(), uEye: this.eye, uPixel: this.pixel },
      transparent: true,
      // (the far sides of the box: the ray itself stops at solid things)
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.name = 'flames';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 16;
    this.mesh.onBeforeRender = (r, _s, cam) => {
      if (this.count) takeDepth(r, cam);
      this.eye.value.setFromMatrixPosition(cam.matrixWorld).sub(this.mesh.position);
      const rows = r.getRenderTarget()?.height ?? r.domElement.height;
      this.pixel.value = (LEAST_PX * Math.max(0.7, rows / 1080)) / (cam.projectionMatrix.elements[5] * 0.5 * rows);
    };
  }

  begin(cam: THREE.Vector3): void {
    this.origin.set(Math.round(cam.x / 500) * 500, Math.round(cam.y / 500) * 500, Math.round(cam.z / 500) * 500);
    this.count = 0;
  }

  /**
   * A flame that starts at `p` and reaches `len` metres along `dir` (unit), `r` its widest radius. `heat` how
   * hard it burns (1 fully), `seed` its own pattern, `clock` seconds that make it stream, `clean` 0 sooty .. 1.
   */
  add(kind: FlameKind, p: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, heat: number, seed: number, clock: number, clean = 0): void {
    if (this.count >= MAX || heat <= 0 || r <= 0) return;
    startVaporNoise();
    this.D.set([p.x - this.origin.x, p.y - this.origin.y, p.z - this.origin.z, r, dir.x * len, dir.y * len, dir.z * len, FLAME[kind], heat, seed, clock % 100, clean], this.count++ * FLOATS);
  }

  finish(): void {
    this.geo.instanceCount = this.count;
    this.mesh.position.copy(this.origin);
    this.buf.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
