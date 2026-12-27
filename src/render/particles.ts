// Instanced particles: balls of smoke (volumes, see below) and glowing fire and sparks. Simulated on
// the CPU in double precision and uploaded relative to a floating origin so
// effects stay rock-steady 350 km from the map centre.

import * as THREE from 'three';
import { VOLUME_GLSL, volumeUniforms } from './volume';
import { smokeLayer, uSmokeCell } from './smokeLayer';
import { startVaporNoise } from './vaporNoise';

const VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iColor;   // rgb, alpha
attribute vec3 iSizeRot; // size, rotation
varying vec2 vUv;
varying vec4 vColor;
varying vec3 vBall; // its own pattern, how far it has turned, how much it is a ball of fire (and no spark)
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
void main() {
  vUv = uv;
  vBall = vec3( iSizeRot.z, iSizeRot.y, smoothstep( 1.5, 5.0, iSizeRot.x ) );
  vColor = iColor;
  vec4 mvPosition = modelViewMatrix * vec4( iPos, 1.0 );
  float c = cos( iSizeRot.y ), s = sin( iSizeRot.y );
  vec2 corner = vec2( position.x * c - position.y * s, position.x * s + position.y * c );
  mvPosition.xy += corner * iSizeRot.x;
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
uniform sampler2D map;
uniform highp sampler3D volNoise;
varying vec2 vUv;
varying vec4 vColor;
varying vec3 vBall;
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  vec4 t = texture2D( map, vUv );
  vec3 col = vColor.rgb * t.rgb;
  float hot = 0.0;
  if ( vBall.z > 0.0 ) {
    // a ball of fire is not a round glow: it billows, white-yellow in its folds and dark orange between them
    vec2 q = vUv - 0.5;
    vec4 n = textureLod( volNoise, vec3( q * 0.42 + vBall.x * vec2( 7.3, 3.1 ), vBall.x * 5.7 + vBall.y * 0.05 ), 0.0 );
    float f = textureLod( volNoise, vec3( q * 1.15 + n.gb * 0.12, vBall.x * 2.9 + vBall.y * 0.08 ), 0.0 ).g;
    float b = clamp( ( 1.0 - length( q ) * 2.35 + ( n.r - 0.55 ) * 1.5 - ( 1.0 - f ) * 0.5 ) * 1.9, 0.0, 1.0 ) * smoothstep( 0.5, 0.42, length( q ) );
    t.a = mix( t.a, b, vBall.z );
    col *= mix( vec3( 1.0 ), mix( vec3( 0.75, 0.42, 0.22 ), vec3( 1.25, 1.12, 0.9 ), smoothstep( 0.15, 0.95, b * ( 0.45 + 0.75 * f ) ) ), vBall.z );
    hot = smoothstep( 0.12, 0.6, vColor.g ) * vBall.z;
    col *= 1.0 + 1.9 * hot * b;
  }
  float a = t.a * vColor.a;
  if ( a < 0.004 ) discard;
  gl_FragColor = vec4( col * a, min( a * ( 1.3 - 0.85 * hot ), 0.92 ) * vBall.z );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// Smoke is a ball of it, not a picture of one: the ray is followed through the ball, whose billows are cut
// from the same 3-D noise as the clouds and lit from the sun's side.  (GUESS: its lumps and thickness, by eye.)
const SMOKE_VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iColor;   // rgb, how opaque it is through the middle
attribute vec3 iSizeRot; // size, how far it has turned, its own pattern
uniform vec3 uEye;
flat varying vec4 vBall;   // its middle seen from the eye, and its radius
flat varying vec4 vColor;
flat varying vec2 vTurn;
varying vec3 vRel;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec3 mid = iPos - uEye;
  float r = iSizeRot.x * 0.5, far = length( mid );
  vBall = vec4( mid, r );
  vColor = iColor;
  vTurn = iSizeRot.yz;
  // a square before the ball, wide enough for how it looks from this close (all of the view, from inside)
  vec3 w = far > 1e-3 ? mid / far : vec3( 0.0, 0.0, -1.0 );
  if ( far < r * 1.15 ) {
    w = -vec3( viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2] );
    mid = w * max( r, 1.0 );
    far = max( r, 1.0 );
    r = far * 4.0;
  } else r *= far / sqrt( max( far * far - r * r, r * r * 0.05 ) );
  vec3 u = normalize( abs( w.y ) < 0.95 ? cross( w, vec3( 0.0, 1.0, 0.0 ) ) : cross( w, vec3( 1.0, 0.0, 0.0 ) ) ), v = cross( u, w );
  vRel = mid + ( u * position.x + v * position.y ) * 2.0 * r;
  vec4 mvPosition = curveView( viewMatrix * vec4( vRel, 0.0 ) );
  gl_Position = projectionMatrix * vec4( mvPosition.xyz, 1.0 );
  #include <fog_vertex>
}
`;

const SMOKE_FRAG = /* glsl */ `
layout( location = 1 ) out highp vec4 outDist;
uniform vec2 uSmokeCell;
#include <common>
#include <fog_pars_fragment>
${VOLUME_GLSL}
flat varying vec4 vBall;
flat varying vec4 vColor;
flat varying vec2 vTurn;
varying vec3 vRel;
void main() {
  vec3 dir = normalize( vRel );
  float r = vBall.w, b = dot( dir, vBall.xyz ), disc = r * r - dot( vBall.xyz, vBall.xyz ) + b * b;
  if ( disc <= 0.0 || vColor.a < 0.004 ) discard;
  disc = sqrt( disc );
  // (as far as the farthest thing in this cell of the screen's pixels: smokeLayer.ts keeps smoke off nearer ones)
  vec2 uv = gl_FragCoord.xy * uSmokeCell / volRes, cell = uSmokeCell * 0.5 / volRes;
  float scene = max( max( volSceneDist( uv - cell * 0.5, dir ), volSceneDist( uv + cell * 0.5, dir ) ), max( volSceneDist( uv + cell * vec2( 0.5, -0.5 ), dir ), volSceneDist( uv + cell * vec2( -0.5, 0.5 ), dir ) ) );
  float t0 = max( b - disc, 0.0 ), t1 = min( b + disc, scene );
  if ( t1 <= t0 ) discard;
  float cs = cos( vTurn.x ), sn = sin( vTurn.x );
  float tau = -log( 1.0 - min( vColor.a, 0.96 ) ) * 3.2;
  float dt = ( t1 - t0 ) / float( STEPS ), T = 1.0;
  vec3 col = vec3( 0.0 ), seed = vec3( vTurn.y, vTurn.y * 7.31, vTurn.y * 3.77 );
  for ( int i = 0; i < STEPS; i ++ ) {
    vec3 o = ( dir * ( t0 + ( float( i ) + 0.5 ) * dt ) - vBall.xyz ) / r;
    vec3 q = vec3( o.x * cs - o.z * sn, o.y, o.x * sn + o.z * cs ) * 0.17 + seed;
    vec4 n = textureLod( volNoise, q, 0.0 );
    float f = textureLod( volNoise, q * 3.1 + ( n.gba - 0.5 ) * 0.1, 0.0 ).g;
    float d = clamp( ( 0.9 - length( o ) * 1.15 + ( n.g * 0.6 + n.r * 0.4 - 0.55 ) * 0.95 - ( 1.0 - f ) * 0.42 ) * 3.2, 0.0, 1.0 ) * smoothstep( 1.0, 0.86, length( o ) );
    if ( d <= 0.0 ) continue;
    float tr = exp( -tau * d * dt / r );
    vec3 light = volSmokeLight( o, tau * ( 0.4 + d ), dir, volSunDir );
    if ( volFireN > 0 ) light += volFireLight( o * r + vBall.xyz, o, r, tau * ( 0.4 + d ), dir );
    col += light * T * ( 1.0 - tr );
    T *= tr;
  }
  float a = 1.0 - T;
  if ( a < 0.004 ) discard;
  float mid = 0.5 * ( t0 + t1 );
  // (soot is black, but its billows still catch some light)
  col = ( vColor.rgb * 0.96 + 0.022 ) * col / a;
  #ifdef USE_FOG
    col = mix( col, hazeColor( dir * mid ), altitudeFogFactor( dir * mid ) );
  #endif
  a *= volBehindCloud( uv, mid );
  gl_FragColor = vec4( col * a, a );
  outDist = vec4( mid * a * 0.001, a, 0.0, a );
}
`;

export interface ParticleSpawn {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  size0: number;
  size1: number;
  /** start / end colours (linear) */
  c0: THREE.Color;
  c1?: THREE.Color;
  a0: number;
  a1?: number;
  drag?: number;
  gravity?: number;
  rot?: number;
  spin?: number;
}

export class ParticleSystem {
  /** what goes into the scene */
  readonly mesh: THREE.Mesh;
  /** the particles themselves (for smoke, drawn into its own picture: see smokeLayer.ts) */
  private body: THREE.Mesh;
  private geo: THREE.InstancedBufferGeometry;
  private pos: Float32Array;
  private col: Float32Array;
  private sr: Float32Array;
  // simulation arrays
  private px: Float64Array;
  private py: Float64Array;
  private pz: Float64Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private vz: Float32Array;
  private age: Float32Array;
  private life: Float32Array;
  private s0: Float32Array;
  private s1: Float32Array;
  private c0: Float32Array;
  private c1: Float32Array;
  private a0: Float32Array;
  private a1: Float32Array;
  private drag: Float32Array;
  private grav: Float32Array;
  private rot: Float32Array;
  private spin: Float32Array;
  /** each ball's own pattern */
  private seed: Float32Array;
  private eye = { value: new THREE.Vector3() };
  private readonly smoky: boolean;
  /** smoke: which ball to draw when (see update) */
  private order: Float64Array | null;
  count = 0;
  private origin = new THREE.Vector3();

  constructor(
    readonly max: number,
    /** what a glowing particle looks like (smoke needs none: it is a volume) */
    texture: THREE.Texture | null,
    additive: boolean,
    renderOrder = 15,
  ) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo = new THREE.InstancedBufferGeometry();
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.attributes.position);
    this.geo.setAttribute('uv', quad.attributes.uv);
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.sr = new Float32Array(max * 3);
    const a1 = new THREE.InstancedBufferAttribute(this.pos, 3);
    const a2 = new THREE.InstancedBufferAttribute(this.col, 4);
    const a3 = new THREE.InstancedBufferAttribute(this.sr, 3);
    for (const a of [a1, a2, a3]) a.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iPos', a1);
    this.geo.setAttribute('iColor', a2);
    this.geo.setAttribute('iSizeRot', a3);
    this.geo.instanceCount = 0;
    const mat = additive
      ? new THREE.ShaderMaterial({
          vertexShader: VERT,
          fragmentShader: FRAG,
          uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]),
          // (the noise is shared, not copied: see below)
          transparent: true,
          depthWrite: false,
          // light on light adds up, but a ball of burning fuel also hides what is behind it (alpha says how much):
          // only added to a blue sky, orange fire turns pink
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
          blendSrcAlpha: THREE.ZeroFactor,
          blendDstAlpha: THREE.OneFactor,
          fog: true,
        })
      : new THREE.ShaderMaterial({
          vertexShader: SMOKE_VERT,
          fragmentShader: SMOKE_FRAG,
          defines: { STEPS: 5 },
          uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...volumeUniforms(), uEye: this.eye, uSmokeCell },
          transparent: true,
          // (the ray itself stops at solid things, so smoke fades into them)
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: true,
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
          blendSrcAlpha: THREE.OneFactor,
          blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        });
    if (additive) {
      mat.uniforms.map.value = texture;
      mat.uniforms.volNoise = volumeUniforms().volNoise;
    }
    this.body = new THREE.Mesh(this.geo, mat);
    this.body.frustumCulled = false;
    this.mesh = additive ? this.body : smokeLayer(this.body, () => this.count);
    this.mesh.renderOrder = renderOrder;
    if (!additive) this.body.onBeforeRender = (_r, _s, cam) => void this.eye.value.setFromMatrixPosition(cam.matrixWorld).sub(this.body.position);
    this.px = new Float64Array(max);
    this.py = new Float64Array(max);
    this.pz = new Float64Array(max);
    this.vx = new Float32Array(max);
    this.vy = new Float32Array(max);
    this.vz = new Float32Array(max);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.a0 = new Float32Array(max);
    this.a1 = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.rot = new Float32Array(max);
    this.spin = new Float32Array(max);
    this.seed = new Float32Array(max);
    this.smoky = !additive;
    this.order = additive ? null : new Float64Array(max);
  }

  spawn(p: ParticleSpawn): void {
    if (this.smoky || p.size1 > 1.5) startVaporNoise();
    let i: number;
    if (this.count < this.max) i = this.count++;
    else {
      // recycle the oldest-by-fraction slot (cheap: overwrite a random one)
      i = Math.floor(Math.random() * this.max);
    }
    this.px[i] = p.x;
    this.py[i] = p.y;
    this.pz[i] = p.z;
    this.vx[i] = p.vx ?? 0;
    this.vy[i] = p.vy ?? 0;
    this.vz[i] = p.vz ?? 0;
    this.age[i] = 0;
    this.life[i] = p.life;
    this.s0[i] = p.size0;
    this.s1[i] = p.size1;
    const c1 = p.c1 ?? p.c0;
    this.c0[i * 3] = p.c0.r;
    this.c0[i * 3 + 1] = p.c0.g;
    this.c0[i * 3 + 2] = p.c0.b;
    this.c1[i * 3] = c1.r;
    this.c1[i * 3 + 1] = c1.g;
    this.c1[i * 3 + 2] = c1.b;
    this.a0[i] = p.a0;
    this.a1[i] = p.a1 ?? 0;
    this.drag[i] = p.drag ?? 0.5;
    this.grav[i] = p.gravity ?? 0;
    this.rot[i] = p.rot ?? Math.random() * Math.PI * 2;
    this.spin[i] = p.spin ?? (Math.random() - 0.5) * 0.6;
    this.seed[i] = Math.random();
  }

  private kill(i: number): void {
    const j = --this.count;
    if (i === j) return;
    this.px[i] = this.px[j];
    this.py[i] = this.py[j];
    this.pz[i] = this.pz[j];
    this.vx[i] = this.vx[j];
    this.vy[i] = this.vy[j];
    this.vz[i] = this.vz[j];
    this.age[i] = this.age[j];
    this.life[i] = this.life[j];
    this.s0[i] = this.s0[j];
    this.s1[i] = this.s1[j];
    for (let k = 0; k < 3; k++) {
      this.c0[i * 3 + k] = this.c0[j * 3 + k];
      this.c1[i * 3 + k] = this.c1[j * 3 + k];
    }
    this.a0[i] = this.a0[j];
    this.a1[i] = this.a1[j];
    this.drag[i] = this.drag[j];
    this.grav[i] = this.grav[j];
    this.rot[i] = this.rot[j];
    this.spin[i] = this.spin[j];
    this.seed[i] = this.seed[j];
  }

  update(dt: number, cam: THREE.Vector3): void {
    this.origin.set(Math.round(cam.x / 500) * 500, Math.round(cam.y / 500) * 500, Math.round(cam.z / 500) * 500);
    for (let i = this.count - 1; i >= 0; i--) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        this.kill(i);
        continue;
      }
      const d = Math.exp(-this.drag[i] * dt);
      this.vx[i] *= d;
      this.vy[i] = this.vy[i] * d + this.grav[i] * dt;
      this.vz[i] *= d;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      this.rot[i] += this.spin[i] * dt;
    }
    const n = this.count;
    // smoke is drawn farthest first, so that a billow in front hides those behind it (distance and
    // number in one key: a plain number sort is quick)
    const order = this.order;
    if (order) {
      for (let i = 0; i < n; i++) {
        const dx = this.px[i] - cam.x, dy = this.py[i] - cam.y, dz = this.pz[i] - cam.z;
        order[i] = -Math.floor(Math.min(4e6, Math.sqrt(dx * dx + dy * dy + dz * dz)) * 8) * 65536 - i;
      }
      order.subarray(0, n).sort();
    }
    for (let o = 0; o < n; o++) {
      const i = order ? -order[o] % 65536 : o;
      const t = this.age[i] / this.life[i];
      this.pos[o * 3] = this.px[i] - this.origin.x;
      this.pos[o * 3 + 1] = this.py[i] - this.origin.y;
      this.pos[o * 3 + 2] = this.pz[i] - this.origin.z;
      this.col[o * 4] = this.c0[i * 3] + (this.c1[i * 3] - this.c0[i * 3]) * t;
      this.col[o * 4 + 1] = this.c0[i * 3 + 1] + (this.c1[i * 3 + 1] - this.c0[i * 3 + 1]) * t;
      this.col[o * 4 + 2] = this.c0[i * 3 + 2] + (this.c1[i * 3 + 2] - this.c0[i * 3 + 2]) * t;
      // fade in quickly, then toward a1
      const fadeIn = Math.min(1, t * 12);
      this.col[o * 4 + 3] = (this.a0[i] + (this.a1[i] - this.a0[i]) * t) * fadeIn;
      this.sr[o * 3] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
      this.sr[o * 3 + 1] = this.rot[i];
      this.sr[o * 3 + 2] = this.seed[i];
    }
    this.geo.instanceCount = n;
    this.body.position.copy(this.origin);
    const at = this.geo.attributes;
    (at.iPos as THREE.InstancedBufferAttribute).needsUpdate = true;
    (at.iColor as THREE.InstancedBufferAttribute).needsUpdate = true;
    (at.iSizeRot as THREE.InstancedBufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.count = 0;
    this.geo.instanceCount = 0;
  }
}
