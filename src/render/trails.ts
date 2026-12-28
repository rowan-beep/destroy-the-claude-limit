// Trails of smoke and vapour (missile smoke, contrails, flares, falling wreckage) as real volumes: a column
// of smoke the eye looks into from any side, lit by the sun and shaded by itself.

import * as THREE from 'three';
import { takeDepth, VOLUME_GLSL, volumeUniforms } from './volume';
import { startVaporNoise } from './vaporNoise';

/** the tube is this much wider than the smoke's own width (its ragged edge lies inside it) */
const SWELL = 1.3; // GUESS, like the lumps and thickness of the smoke below: by eye

// Every stretch of a trail between two of its points is a piece of a tube, drawn as the box round it. In
// the box the ray is followed through the tube itself: in where it meets the tube (or from the eye, inside
// it) and out at its far side, the planes it shares with its neighbours, or the first solid thing.
const VERT = /* glsl */ `
attribute vec4 iA;       // one end and the tube's radius there
attribute vec4 iB;       // the other end
attribute vec4 iTanA;    // which way the trail runs there, and how thick the smoke is
attribute vec4 iTanB;
attribute vec4 iColor;   // colour, and the trail's own pattern
attribute vec2 iAlong;   // distance along the trail (in billows)
#ifdef SPIN
attribute vec2 iAge;     // seconds since it was laid (below nought: it turns the other way)
flat varying vec2 vAge;
#endif
uniform vec3 uEye;
uniform float uPixel;
flat varying vec4 vA;
flat varying vec4 vB;
flat varying vec4 vTanA;
flat varying vec4 vTanB;
flat varying vec4 vColor;
flat varying vec2 vAlong;
varying vec3 vRel;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec3 a = iA.xyz - uEye, b = iB.xyz - uEye, axis = b - a;
  float len = max( length( axis ), 1e-4 );
  axis /= len;
  // a thread thinner than a pixel is drawn a pixel wide, and as much fainter
  float ra = max( iA.w, uPixel * length( a ) ), rb = max( iB.w, uPixel * length( b ) );
  vA = vec4( a, ra );
  vB = vec4( b, rb );
  vTanA = vec4( iTanA.xyz, iTanA.w * iA.w / ra );
  vTanB = vec4( iTanB.xyz, iTanB.w * iB.w / rb );
  vColor = iColor;
  vAlong = iAlong;
  #ifdef SPIN
    vAge = iAge;
  #endif
  float R = max( ra, rb );
  vec3 u = normalize( abs( axis.y ) < 0.9 ? cross( axis, vec3( 0.0, 1.0, 0.0 ) ) : cross( axis, vec3( 1.0, 0.0, 0.0 ) ) ), v = cross( axis, u );
  // (at a bend the shared plane is slanted: the box reaches as far as the tube does)
  float ca = clamp( dot( iTanA.xyz, axis ), 0.4, 1.0 ), cb = clamp( dot( iTanB.xyz, axis ), 0.4, 1.0 );
  float ea = R * sqrt( 1.0 - ca * ca ) / ca, eb = R * sqrt( 1.0 - cb * cb ) / cb;
  vRel = a + axis * mix( -ea, len + eb, position.z + 0.5 ) + ( u * position.x + v * position.y ) * 2.0 * R;
  vec4 mvPosition = curveView( viewMatrix * vec4( vRel, 0.0 ) );
  gl_Position = projectionMatrix * vec4( mvPosition.xyz, 1.0 );
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${VOLUME_GLSL}
flat varying vec4 vA;
flat varying vec4 vB;
flat varying vec4 vTanA;
flat varying vec4 vTanB;
flat varying vec4 vColor;
flat varying vec2 vAlong;
#ifdef SPIN
flat varying vec2 vAge;
#endif
varying vec3 vRel;
void main() {
  vec3 dir = normalize( vRel ), axis = vB.xyz - vA.xyz;
  float len = length( axis );
  axis /= len;
  float t0 = 0.0, t1 = 1e9;
  // the planes shared with the pieces before and after
  float da = dot( dir, vTanA.xyz ), pa = dot( vA.xyz, vTanA.xyz ), db = dot( dir, vTanB.xyz ), pb = dot( vB.xyz, vTanB.xyz );
  if ( abs( da ) > 1e-5 ) { if ( da > 0.0 ) t0 = max( t0, pa / da ); else t1 = min( t1, pa / da ); } else if ( pa > 0.0 ) discard;
  if ( abs( db ) > 1e-5 ) { if ( db > 0.0 ) t1 = min( t1, pb / db ); else t0 = max( t0, pb / db ); } else if ( pb < 0.0 ) discard;
  // the tube
  float R = max( vA.w, vB.w );
  vec3 dp = dir - axis * dot( dir, axis ), op = -vA.xyz + axis * dot( vA.xyz, axis );
  float qa = dot( dp, dp ), qb = dot( dp, op ), qc = dot( op, op ) - R * R;
  if ( qa > 1e-7 ) {
    float disc = qb * qb - qa * qc;
    if ( disc <= 0.0 ) discard;
    disc = sqrt( disc );
    t0 = max( t0, ( -qb - disc ) / qa );
    t1 = min( t1, ( -qb + disc ) / qa );
  } else if ( qc > 0.0 ) discard;
  vec2 uv = gl_FragCoord.xy / volRes;
  t1 = min( t1, volSceneDist( uv, dir ) );
  if ( t1 <= t0 ) discard;

  vec3 sun = volSunDir - axis * dot( volSunDir, axis );
  #ifdef WAKE
    // (a contrail is always white: its colour carries the wing's right side)
    vec3 ea = normalize( vColor.rgb - axis * dot( vColor.rgb, axis ) + 1e-5 ), eb = cross( axis, ea );
  #endif
  float dt = ( t1 - t0 ) / float( STEPS ), T = 1.0;
  vec3 col = vec3( 0.0 );
  for ( int i = 0; i < STEPS; i ++ ) {
    vec3 p = dir * ( t0 + ( float( i ) + 0.5 ) * dt ) - vA.xyz;
    float s = dot( p, axis ), k = clamp( s / len, 0.0, 1.0 );
    float r = mix( vA.w, vB.w, k );
    vec3 o = ( p - axis * s ) / r;
    float along = mix( vAlong.x, vAlong.y, k );
    #ifdef TWIST
      // a vortex: the farther from its core, the less it has turned
      float turn = along * 1.7 + mix( vAge.x, vAge.y, k ) * 2.6 - 1.6 * length( o ), ct = cos( turn ), st = sin( turn );
      float l1 = length( o );
      o = o * ct + cross( axis, o ) * st;
      // a hair-thin core, and thin wisps wound round it that come and go along the thread
      float wisp = textureLod( volNoise, o * 0.21 + vec3( 0.71, 0.53, 0.47 ) * along * 0.11 + vColor.a * 2.0, 0.0 ).r;
      float thread = exp( - l1 * l1 * 9.0 ) * ( 0.45 + 0.75 * smoothstep( 0.35, 0.75, wisp ) ) + 0.5 * smoothstep( 0.55, 0.85, wisp ) * ( 1.0 - smoothstep( 0.35, 0.95, l1 ) );
    #endif
    #ifdef WAKE
      // exhaust caught in a vortex: it spins, fast at the core and slower outside, and is wound up ever tighter
      float age = mix( vAge.x, vAge.y, k ), old = abs( age ), l0 = length( o );
      // (the difference stops growing as the vortex tires, or it would end in hair-thin rings)
      float wound = 5.0 * ( 1.0 - exp( - old / 5.0 ) );
      float turn = sign( age ) * ( old * 0.9 + wound * 0.5 / ( 0.4 + l0 ) ) + along * 0.5, ct = cos( turn ), st = sin( turn );
      vec3 c = o * ct + cross( axis, o ) * st;
      // (its pattern lies in the trail's own frame, the wing's right and lift: in the world's it would be combed one way)
      // (and as the rope widens its grain stays as coarse, instead of being stretched into bristles)
      c = vec3( dot( c, ea ), dot( c, eb ), 0.0 ) * max( 1.0, r / 4.0 );
      // (and it churns on: no two moments look the same)
      vec3 drift = vec3( 0.011, -0.017, 0.013 ) * old + vColor.a;
      vec4 n = textureLod( volNoise, vec3( c.xy * 0.15, along * 0.16 ) + drift, 0.0 );
      float f = textureLod( volNoise, vec3( c.xy * 0.36, along * 0.34 ) + ( n.gba - 0.5 ) * 0.2 + drift, 0.0 ).g;
      // tufts thrown off at the edge, here and there along it and on one side or the other
      float tuft = textureLod( volNoise, vec3( c.xy * 0.09, along * 0.06 ) + vColor.a * 3.0, 0.0 ).r;
      float rag = smoothstep( 0.3, 6.0, old ), soft = smoothstep( 5.0, 24.0, old );
      float edge = l0 * ( 1.5 + ( 0.55 - tuft ) * 1.5 * ( 0.35 + 0.65 * rag ) );
      float core = exp( - l0 * l0 * 14.0 ) * ( 1.0 - smoothstep( 9.0, 22.0, old ) );
      // (the old smoke is spread thin and soft: no crumbs)
      float d = clamp( ( 1.0 - edge + ( n.r - 0.6 ) * ( 0.9 + 0.2 * rag ) - ( 1.0 - f ) * ( 0.35 + 0.15 * rag - 0.35 * soft ) + 0.13 ) * mix( 1.7, 0.9, soft ), 0.0, 1.0 );
      d = max( d * ( 0.55 + 0.45 * smoothstep( 0.0, 0.5, l0 ) ), core * 0.9 ) * smoothstep( 1.0, 0.7, l0 );
    #else
    // the smoke's own shape: it grows as the smoke spreads, and never slides along it
    vec3 q = o * 0.17 + vec3( 0.71, 0.53, 0.47 ) * along * 0.17 + vColor.a;
    vec4 n = textureLod( volNoise, q, 0.0 );
    // the whole column wanders and swells
    vec4 w = textureLod( volNoise, vec3( along * 0.043 + vColor.a, 0.31, vColor.a * 1.7 ), 0.0 );
    vec3 c = o - ( w.gba - 0.5 ) * 0.5;
    float body = 1.0 - length( c ) * ( 1.18 + 0.5 * ( 0.5 - w.r ) );
    float f = textureLod( volNoise, q * 3.1 + ( n.gba - 0.5 ) * 0.12, 0.0 ).g;
    float d = clamp( ( body + ( n.r - 0.62 ) * 0.95 - ( 1.0 - f ) * 0.34 + 0.12 ) * 2.6, 0.0, 1.0 ) * smoothstep( 1.0, 0.8, length( o ) );
    #ifdef TWIST
      d = min( 1.0, thread ) * mix( 0.45, 1.0, d );
    #endif
    #endif
    if ( d <= 0.0 ) continue;
    // how opaque it is across its middle, as a density
    float tau = -log( 1.0 - min( mix( vTanA.w, vTanB.w, k ), 0.97 ) ) * 1.5;
    float tr = exp( -tau * d * dt / r );
    vec3 light = volSmokeLight( o, tau * ( 0.4 + d ), dir, sun );
    if ( volFireN > 0 ) light += volFireLight( p + vA.xyz, o, r, tau * ( 0.4 + d ), dir );
    col += light * T * ( 1.0 - tr );
    T *= tr;
  }
  float a = 1.0 - T;
  if ( a < 0.003 ) discard;
  float mid = 0.5 * ( t0 + t1 );
  #ifdef WAKE
    col *= vec3( 0.97, 0.98, 1.0 ) / a;
  #else
    col = vColor.rgb * col / a;
  #endif
  #ifdef USE_FOG
    col = mix( col, hazeColor( dir * mid ), altitudeFogFactor( dir * mid ) );
  #endif
  gl_FragColor = vec4( col, a * volBehindCloud( uv, mid ) );
}
`;

export interface TrailStyle {
  width0: number;
  width1: number;
  life: number;
  color: THREE.Color;
  alpha: number;
  spacing: number;
  /** seconds over which a new point fades in (a contrail forms behind the jet, not at the nozzle) */
  fadeIn?: number;
}

export class Trail {
  xs: number[] = [];
  ys: number[] = [];
  zs: number[] = [];
  ts: number[] = [];
  /** distance along the trail from its start (m) */
  ls: number[] = [];
  emitting = true;
  dead = false;
  /** where this trail's smoke pattern starts (each trail billows differently) */
  readonly seed = Math.random() * 97;
  constructor(readonly style: TrailStyle) {}

  add(p: THREE.Vector3, t: number): void {
    const n = this.xs.length;
    if (n > 0) {
      // the head (the newest point) follows the emitter; a new point is laid once the emitter is
      // `spacing` past the last point laid -- measured from that point, not from the moving head,
      // or a trail whose emitter moves less than `spacing` a frame never grows past two points
      const f = n > 1 ? n - 2 : 0;
      const dx = p.x - this.xs[f], dy = p.y - this.ys[f], dz = p.z - this.zs[f];
      if (n > 1 && dx * dx + dy * dy + dz * dz < this.style.spacing * this.style.spacing) {
        this.ls[n - 1] = this.ls[f] + Math.sqrt(dx * dx + dy * dy + dz * dz);
        this.xs[n - 1] = p.x;
        this.ys[n - 1] = p.y;
        this.zs[n - 1] = p.z;
        return;
      }
      const hx = p.x - this.xs[n - 1], hy = p.y - this.ys[n - 1], hz = p.z - this.zs[n - 1];
      if (hx * hx + hy * hy + hz * hz < 1e-6) return;
      this.ls.push(this.ls[n - 1] + Math.sqrt(hx * hx + hy * hy + hz * hz));
    } else this.ls.push(0);
    this.xs.push(p.x);
    this.ys.push(p.y);
    this.zs.push(p.z);
    this.ts.push(t);
  }

  prune(now: number): void {
    let k = 0;
    while (k < this.ts.length && now - this.ts[k] > this.style.life) k++;
    if (k > 0) {
      this.xs.splice(0, k);
      this.ys.splice(0, k);
      this.zs.splice(0, k);
      this.ts.splice(0, k);
      this.ls.splice(0, k);
    }
    if (!this.emitting && this.xs.length < 2) this.dead = true;
  }
}

const FLOATS = 24; // a piece of a trail: iA iB iTanA iTanB iColor iAlong iAge

/** The pieces of tube that trails and vortex threads are drawn with: laid out anew every frame. */
export class Tubes {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private D: Float32Array;
  private buf: THREE.InstancedInterleavedBuffer;
  private eye = { value: new THREE.Vector3() };
  private pixel = { value: 0.0005 };
  private origin = new THREE.Vector3();
  private count = 0;

  constructor(readonly maxPieces: number, name: string, order: number, defines: Record<string, number>) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.geo.index = box.index;
    this.geo.setAttribute('position', box.attributes.position);
    this.D = new Float32Array(maxPieces * FLOATS);
    this.buf = new THREE.InstancedInterleavedBuffer(this.D, FLOATS);
    this.buf.setUsage(THREE.DynamicDrawUsage);
    let at = 0;
    for (const [name, size] of [['iA', 4], ['iB', 4], ['iTanA', 4], ['iTanB', 4], ['iColor', 4], ['iAlong', 2], ['iAge', 2]] as const) {
      this.geo.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buf, size, at));
      at += size;
    }
    this.geo.instanceCount = 0;
    this.geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      defines,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...volumeUniforms(), uEye: this.eye, uPixel: this.pixel },
      transparent: true,
      // (the far sides of the box, whatever stands before them: the ray itself stops at solid things)
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      fog: true,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.name = name;
    this.mesh.onBeforeRender = (r, _s, cam) => {
      takeDepth(r, cam);
      this.eye.value.setFromMatrixPosition(cam.matrixWorld).sub(this.mesh.position);
      const rows = r.getRenderTarget()?.height ?? r.domElement.height;
      this.pixel.value = 0.75 / (cam.projectionMatrix.elements[5] * 0.5 * rows);
    };
  }

  begin(cam: THREE.Vector3): void {
    this.origin.set(Math.round(cam.x / 500) * 500, Math.round(cam.y / 500) * 500, Math.round(cam.z / 500) * 500);
    this.count = 0;
  }

  /** is there room for a tube of this many points? */
  room(points: number): boolean {
    return this.count + points - 1 <= this.maxPieces;
  }

  /**
   * One point of a tube (they come in order; `first` and `last` are its ends): where it is, which way the
   * tube runs there (any length), its radius, how opaque it is, how far along the tube it lies (in billows), and
   * for a contrail how old it is (s; below nought for the one that turns the other way). A contrail's `c` is not
   * its colour but the direction of the wing's right side.
   */
  point(first: boolean, last: boolean, x: number, y: number, z: number, tx: number, ty: number, tz: number, r: number, a: number, along: number, c: THREE.Color, seed: number, age = 0): void {
    const D = this.D, tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    // this point ends the piece before it and begins the next (both end in the plane across the tube here)
    for (let s = 0; s < 2; s++) {
      if (s === 0 ? first : last) continue;
      const o = (this.count - (s === 0 ? 1 : 0)) * FLOATS + (s === 0 ? 4 : 0);
      D[o] = x - this.origin.x;
      D[o + 1] = y - this.origin.y;
      D[o + 2] = z - this.origin.z;
      D[o + 3] = r;
      D[o + 8] = tx / tl;
      D[o + 9] = ty / tl;
      D[o + 10] = tz / tl;
      D[o + 11] = a;
      if (s === 0) {
        D[o + 17] = along;
        D[o + 19] = age;
      } else {
        D[o + 16] = c.r;
        D[o + 17] = c.g;
        D[o + 18] = c.b;
        D[o + 19] = seed;
        D[o + 20] = along;
        D[o + 22] = age;
        this.count++;
      }
    }
  }

  end(): void {
    this.geo.instanceCount = this.count;
    this.geo.setDrawRange(0, this.count ? 36 : 0);
    this.mesh.position.copy(this.origin);
    this.buf.clearUpdateRanges();
    if (this.count) {
      this.buf.addUpdateRange(0, this.count * FLOATS);
      this.buf.needsUpdate = true;
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

export class TrailRenderer {
  readonly mesh: THREE.Mesh;
  private tubes: Tubes;
  trails: Trail[] = [];

  constructor(maxPieces = 24000) {
    this.tubes = new Tubes(maxPieces, 'smoke-trails', 12, { STEPS: 6 });
    this.mesh = this.tubes.mesh;
  }

  create(style: TrailStyle): Trail {
    startVaporNoise();
    const t = new Trail(style);
    this.trails.push(t);
    return t;
  }

  update(now: number, cam: THREE.Vector3): void {
    const T = this.tubes;
    T.begin(cam);
    for (let k = this.trails.length - 1; k >= 0; k--) {
      const tr = this.trails[k];
      tr.prune(now);
      if (tr.dead) {
        this.trails.splice(k, 1);
        continue;
      }
      const n = tr.xs.length;
      if (n < 2) continue;
      if (!T.room(n)) break;
      const st = tr.style;
      const bill = 1.2 / Math.max(0.5, st.width0 + st.width1);
      for (let i = 0; i < n; i++) {
        // (the newest point is at the emitter now, whenever it was laid)
        const age = st.fadeIn && tr.emitting && i === n - 1 ? 0 : now - tr.ts[i];
        const f = Math.min(1, Math.max(0, age / st.life));
        let r = (st.width0 + (st.width1 - st.width0) * Math.sqrt(f)) * 0.5 * SWELL;
        let a = st.alpha * (1 - f) * (1 - f);
        if (st.fadeIn) {
          // (out of the nozzle in a narrow cone, not a disc)
          a *= Math.min(1, age / st.fadeIn);
          r *= 0.25 + 0.75 * Math.min(1, age / (1.5 * st.fadeIn));
        }
        // soften the head so it grows out of the emitter
        if (i === n - 1) a *= 0.3;
        const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
        T.point(i === 0, i === n - 1, tr.xs[i], tr.ys[i], tr.zs[i], tr.xs[i1] - tr.xs[i0], tr.ys[i1] - tr.ys[i0], tr.zs[i1] - tr.zs[i0], r, a, tr.ls[i] * bill, st.color, tr.seed / 97);
      }
    }
    T.end();
  }

  clear(): void {
    this.trails.length = 0;
  }
}
