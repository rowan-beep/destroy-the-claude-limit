// Every jet's own exhaust nozzles, each modelled on photographs of the real thing (the note on each
// builder says what the photos show). Built in the body frame (x right, y up, z aft), fully closed
// with a morph target to fully open, like parts.ts's generic nozzle():
//
// - the outside in its own metal (nozzleSkin): the vertex colours carry each flap's tone, heat tint
//   and soot; the shader adds what is too fine for the mesh -- rows of fasteners, soot streaks running
//   aft, fine ribs -- and drops them again far off (the distance LOD has no detail coordinates)
// - the inside -- divergent flaps, burner can, flame holders, turbine -- in the burner material, which
//   lights up with the afterburner (parts.ts burnerMaterial)

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { dense, lathe, P2 } from './kit';
import { NOZZLE_CLOSED, nozzleOpenK, withMorph, type NozzleSpec } from './parts';

export type RGB = [number, number, number];

/** Where a nozzle sits: its axis, where it leaves the nacelle (z0, r0), its exit (z1, r1) and the can's floor. */
export type NozzlePlace = Omit<NozzleSpec, 'petals' | 'saw' | 'bare'>;

export interface BuiltNozzle {
  outer: THREE.BufferGeometry;
  inner: THREE.BufferGeometry;
  /** exit size fully closed and fully open, relative to the place's r1 */
  area: [number, number];
  /** the outside's own material (shared by every jet of the type) */
  mat: THREE.MeshStandardMaterial;
}

const TAU = Math.PI * 2;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sst = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const grey = (k: number): RGB => [k, k, k];

// ---------------------------------------------------------------------------
// The outside's metal
// ---------------------------------------------------------------------------

/** A grid of fasteners (or pads) on the flaps, drawn in the shader. */
export interface DotLayer {
  /** span along the nozzle (m from its root; past the length is inside the lip) */
  v0: number;
  v1: number;
  /** rows every `pitch` m, `cols` across each flap (a flap `w` m wide), dot radius `r` m */
  pitch: number;
  cols: number;
  w: number;
  r: number;
  /** > 0: a light dot of that grey; < 0: darkened by that much */
  k: number;
  square?: boolean;
}

export interface SkinLook {
  metal: number;
  rough: number;
  env?: number;
  /** nozzle length (m): the soot streaks thicken toward the exit */
  len: number;
  /** soot streaks running aft (0..1) */
  streak?: number;
  /** fine lengthwise ribs: count per flap, depth (0..1), only from v0 to v1 along (default everywhere) */
  ribs?: [number, number];
  ribSpan?: [number, number];
  dots?: DotLayer[];
  /** faint pale bars across one half of each flap, rubbed over what is pressed into it, and blotches of heat: from, to, pitch (m), strength */
  bars?: [number, number, number, number];
}

const SKIN_FRAG = `
varying vec3 vNzd;
uniform float nzLen;
uniform float nzStreak;
uniform vec2 nzRibs;
uniform vec2 nzRibSpan;
uniform vec4 nzDotA;
uniform vec4 nzSpanA;
uniform vec4 nzDotB;
uniform vec4 nzSpanB;
uniform vec4 nzBars;
float nzHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float nzNoise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( nzHash( i ), nzHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( nzHash( i + vec2( 0.0, 1.0 ) ), nzHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
// a grid of dots: D = ( pitch, columns per flap, radius, k ), S = ( v0, v1, flap width, square )
vec3 nzDots( vec3 col, float f, float v, vec4 D, vec4 S ) {
  if ( D.w == 0.0 || v < S.x || v > S.y ) return col;
  float dv = ( fract( ( v - S.x ) / D.x ) - 0.5 ) * D.x;
  float df = ( fract( f * D.y ) - 0.5 ) / D.y * S.z;
  float d = S.w > 0.5 ? max( abs( dv ) * 0.55, abs( df ) ) : length( vec2( dv, df ) );
  float aa = fwidth( d ) + 1e-5;
  // (sharp near, fading out once a dot is smaller than a pixel or two: no shimmer far off)
  float m = ( 1.0 - smoothstep( D.z - aa, D.z + aa, d ) ) * ( 1.0 - smoothstep( D.z * 0.5, D.z * 1.5, aa ) );
  return D.w > 0.0 ? mix( col, vec3( D.w ), m ) : col * ( 1.0 + D.w * m );
}`;

const SKIN_COLOR = `#include <color_fragment>
  if ( vNzd.z > 0.5 ) {
    float nzF = fract( vNzd.x );
    // soot streaks: the exhaust's eddies comb the soot aft in streaks, heavier toward the exit
    float sn = nzNoise( vec2( vNzd.x * 6.0, vNzd.y * 1.6 ) ) * 0.6 + nzNoise( vec2( vNzd.x * 21.0, vNzd.y * 5.0 ) ) * 0.4;
    diffuseColor.rgb *= 1.0 - nzStreak * smoothstep( 0.45, 0.9, sn ) * ( 0.3 + 0.7 * clamp( vNzd.y / nzLen, 0.0, 1.0 ) );
    if ( nzRibs.x > 0.0 && vNzd.y >= nzRibSpan.x && vNzd.y <= nzRibSpan.y ) {
      float rf = nzF * nzRibs.x;
      float rb = abs( fract( rf ) - 0.5 ) * 2.0;
      diffuseColor.rgb *= 1.0 + nzRibs.y * ( rb * 2.0 - 1.0 ) * ( 1.0 - smoothstep( 0.15, 0.5, fwidth( rf ) ) );
    }
    if ( nzBars.w > 0.0 ) {
      float id = floor( vNzd.x );
      // heat and handling: soft blotches, some brown, some bare
      float hb = nzNoise( vec2( vNzd.x * 3.0 + 7.0, vNzd.y * 9.0 ) ) * 0.65 + nzNoise( vec2( vNzd.x * 9.0, vNzd.y * 26.0 ) ) * 0.35;
      diffuseColor.rgb *= mix( vec3( 1.06, 1.06, 1.07 ), vec3( 0.93, 0.88, 0.83 ), smoothstep( 0.2, 0.8, hb ) );
      float bn = ( vNzd.y - nzBars.x ) / nzBars.z;
      float bx = 1.0 - smoothstep( 0.12, 0.17, abs( nzF - ( nzHash( vec2( id, 3.0 ) ) > 0.5 ? 0.66 : 0.4 ) ) );
      float by = ( 1.0 - smoothstep( 0.2, 0.3, abs( fract( bn ) - 0.5 ) ) ) * ( 1.0 - smoothstep( 0.2, 0.6, fwidth( bn ) ) );
      float on = step( nzBars.x, vNzd.y ) * step( vNzd.y, nzBars.y ) * nzHash( vec2( id + 5.0, floor( bn ) ) );
      diffuseColor.rgb *= 1.0 + nzBars.w * bx * by * on;
    }
    diffuseColor.rgb = nzDots( diffuseColor.rgb, nzF, vNzd.y, nzDotA, nzSpanA );
    diffuseColor.rgb = nzDots( diffuseColor.rgb, nzF, vNzd.y, nzDotB, nzSpanB );
  }`;

function dotUniforms(d: DotLayer | undefined): [THREE.Vector4, THREE.Vector4] {
  if (!d) return [new THREE.Vector4(1, 1, 0, 0), new THREE.Vector4(1e6, -1e6, 1, 0)];
  return [new THREE.Vector4(d.pitch, d.cols, d.r, d.k), new THREE.Vector4(d.v0, d.v1, d.w, d.square ? 1 : 0)];
}

/** The outside of a nozzle: vertex-coloured metal with the fine detail drawn in the shader. One program for every jet. */
export function nozzleSkin(look: SkinLook): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: look.rough, metalness: look.metal, envMapIntensity: look.env ?? 1 });
  const [a, sa] = dotUniforms(look.dots?.[0]);
  const [b, sb] = dotUniforms(look.dots?.[1]);
  const u = {
    nzLen: { value: look.len },
    nzStreak: { value: look.streak ?? 0 },
    nzRibs: { value: new THREE.Vector2(...(look.ribs ?? [0, 0])) },
    nzRibSpan: { value: new THREE.Vector2(...(look.ribSpan ?? [-1e6, 1e6])) },
    nzDotA: { value: a },
    nzSpanA: { value: sa },
    nzDotB: { value: b },
    nzSpanB: { value: sb },
    nzBars: { value: new THREE.Vector4(...(look.bars ?? [0, 0, 1, 0])) },
  };
  m.userData.nozzleSkin = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 nzd;\nvarying vec3 vNzd;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNzd = nzd;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + SKIN_FRAG).replace('#include <color_fragment>', SKIN_COLOR);
  };
  m.customProgramCacheKey = () => 'nozzle-skin-v2';
  return m;
}

const skins = new Map<string, THREE.MeshStandardMaterial>();
function skin(name: string, look: SkinLook): THREE.MeshStandardMaterial {
  let m = skins.get(name);
  if (!m) skins.set(name, (m = nozzleSkin(look)));
  return m;
}

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

/**
 * Points round the nozzle axis ring by ring (every ring the same count), skinned in order. Rings
 * walking aft with the points counter-clockwise (seen from behind) face outward; walking forward
 * (into the nozzle), inward.
 */
class Shell {
  private pos: number[] = [];
  private col: number[] = [];
  private det: number[] = [];
  private count = 0;
  constructor(
    readonly cx: number,
    readonly cy: number,
    readonly n: number,
    readonly detail = true,
  ) {}
  /** a point: angle, radius, z, colour, and its detail coordinate (a: across the flaps, v: m along, w: detail on) */
  at(ang: number, r: number, z: number, c: RGB, a = 0, v = 0, w = 1): void {
    this.pos.push(this.cx + Math.cos(ang) * r, this.cy + Math.sin(ang) * r, z);
    this.col.push(c[0], c[1], c[2]);
    this.det.push(a, v, w);
    this.count++;
  }
  geometry(): THREE.BufferGeometry {
    const n = this.n;
    const rows = this.count / n;
    if (!Number.isInteger(rows)) throw new Error('nozzle shell: ragged ring');
    const idx: number[] = [];
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < n; j++) {
        const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n;
        idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.detail) g.setAttribute('nzd', new THREE.Float32BufferAttribute(this.det, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
}

/** A small solid part in one colour, carrying the attributes the shells carry. */
function solid(g: THREE.BufferGeometry, c: RGB, detail = true): THREE.BufferGeometry {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i));
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (detail) g.setAttribute('nzd', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  return g;
}

/** A box on the nozzle at angle `ang`: `w` across, `h` radially (its base at radius r), `l` along, centred on z. */
function boxAt(s: NozzleSpec, ang: number, r: number, z: number, w: number, h: number, l: number, c: RGB, detail = true, tilt = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, l);
  g.translate(0, h / 2, 0);
  if (tilt) g.rotateX(tilt);
  g.rotateZ(ang - Math.PI / 2);
  g.translate(s.cx + Math.cos(ang) * r, s.cy + Math.sin(ang) * r, z);
  return solid(g, c, detail);
}

/**
 * A vane standing across the pipe, facing aft: stations along it, each [radius, width, metres ahead of z, radians round], `l` deep.
 * For the inside (no detail attribute).
 */
function vane(s: NozzleSpec, ang: number, z: number, l: number, st: [number, number, number?, number?][], c: RGB | ((k: number) => RGB)): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [];
  const p = (k: number, side: number, back: number): number[] => {
    const [r, w, dz = 0, tw = 0] = st[k], a = ang + tw, t = (side * w) / 2;
    return [s.cx + Math.cos(a) * r - Math.sin(a) * t, s.cy + Math.sin(a) * r + Math.cos(a) * t, z - dz - back * l];
  };
  const tone = (k: number) => (typeof c === 'function' ? c(k) : c);
  const quad = (a: number[], b: number[], d: number[], e: number[], ka: number, kb: number) => { for (const [q, k] of [[a, ka], [b, ka], [d, kb], [b, ka], [e, kb], [d, kb]] as [number[], number][]) { pos.push(...q); col.push(...tone(k)); } };
  for (let k = 0; k + 1 < st.length; k++) {
    quad(p(k, 1, 0), p(k, -1, 0), p(k + 1, 1, 0), p(k + 1, -1, 0), k, k + 1);
    quad(p(k, -1, 0), p(k, -1, 1), p(k + 1, -1, 0), p(k + 1, -1, 1), k, k + 1);
    quad(p(k, 1, 1), p(k, 1, 0), p(k + 1, 1, 1), p(k + 1, 1, 0), k, k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const out = solid(g, [0, 0, 0], false);
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

/** Radius factor across a flat plate spanning one of `n` flaps (1 at its edges, cos(pi/n) mid-plate), mixed with round by `flat`. */
function plate(f: number, n: number, flat: number): number {
  const half = Math.PI / n;
  return lerp(1, Math.cos(half) / Math.cos((f - 0.5) * 2 * half), flat);
}

/**
 * Cutting a flap's trailing edge back by d (m, up to D at most) at u: spread over the last D of the
 * length, so however close the rings are (the hero build has many) none is pushed behind the one
 * before it -- the deepest-cut points close up to one ring there instead.
 */
function tipCut(d: number, D: number, L: number, u: number): number {
  const ua = 1 - D / L;
  return -d * clamp01((u - ua) / (1 - ua));
}

interface Point {
  ang: number;
  r: number;
  z: number;
  a: number;
}

interface FlapRun {
  /** flaps round, points across each */
  n: number;
  per: number;
  /** from u0 to u1 (fractions of the nozzle's length) in `rows` steps (or at the listed u) */
  u0: number;
  u1: number;
  rows: number | number[];
  /** radius at u */
  r: (u: number) => number;
  /** 0 round .. 1 flat plates */
  flat?: number;
  /** where point k sits across its flap (default k / per) */
  fpos?: (k: number, u: number) => number;
  /** added radius (m) and z (m) at fraction f across flap i */
  dr?: (f: number, u: number, i: number) => number;
  dz?: (f: number, u: number, i: number) => number;
  /** the whole pattern turned by this many flaps at u (a jog in the seams) */
  turn?: (u: number) => number;
  col: (u: number, f: number, i: number) => RGB;
  /** detail on (1) or off (0) */
  w?: number;
}

/** Rings of flaps (or a plain band laid out on the same points); returns the last ring's points. */
function flaps(sh: Shell, s: NozzleSpec, o: FlapRun): Point[] {
  const L = s.z1 - s.z0;
  const us = Array.isArray(o.rows) ? o.rows : Array.from({ length: o.rows + 1 }, (_, q) => lerp(o.u0, o.u1, q / (o.rows as number)));
  let last: Point[] = [];
  for (const u of us) {
    const r = o.r(u);
    const turn = o.turn?.(u) ?? 0;
    last = [];
    for (let i = 0; i < o.n; i++)
      for (let k = 0; k < o.per; k++) {
        const f = o.fpos ? o.fpos(k, u) : k / o.per;
        const ang = ((i + f + turn) / o.n) * TAU;
        const rr = r * plate(f, o.n, o.flat ?? 0) + (o.dr?.(f, u, i) ?? 0);
        const z = s.z0 + L * u + (o.dz?.(f, u, i) ?? 0);
        sh.at(ang, rr, z, o.col(u, f, i), i + f, L * u, o.w ?? 1);
        last.push({ ang, r: rr, z, a: i + f });
      }
  }
  return last;
}

/** The lip rolling in from the exit ring: [radius factor, dz, colour] per ring after it. */
function lipRoll(sh: Shell, s: NozzleSpec, ex: Point[], steps: [number, number, RGB][]): void {
  const L = s.z1 - s.z0;
  for (const [kr, dz, c] of steps) for (const p of ex) sh.at(p.ang, (p.r - 0) * kr, p.z + dz, c, p.a, L + Math.max(0, -dz), 1);
}

/** Inside the lip: the divergent flaps from just inside the exit to the throat, `depth` m in, in the burner material. */
interface Interior {
  n: number;
  per: number;
  /** radius just inside the lip and at the throat */
  rLip: number;
  rThroat: number;
  depth: number;
  rows: number;
  /** z where the flaps start (just inside the lip) */
  zLip: number;
  /** colour at fraction f across segment i, t 0 (lip) .. 1 (throat) */
  col: (f: number, i: number, t: number) => RGB;
  flat?: number;
  /** the rows' radius between lip and throat (t 0..1 -> 0..1) */
  shape?: (t: number) => number;
}
function interior(s: NozzleSpec, o: Interior): { geo: THREE.BufferGeometry; z: number } {
  const sh = new Shell(s.cx, s.cy, o.n * o.per, false);
  for (let q = 0; q <= o.rows; q++) {
    const t = q / o.rows;
    const r = lerp(o.rLip, o.rThroat, o.shape ? o.shape(t) : t);
    const z = o.zLip - o.depth * t;
    for (let i = 0; i < o.n; i++)
      for (let k = 0; k < o.per; k++) {
        const f = k / o.per;
        sh.at(((i + f) / o.n) * TAU, r * plate(f, o.n, o.flat ?? 0), z, o.col(f, i, t));
      }
  }
  return { geo: sh.geometry(), z: o.zLip - o.depth };
}

/** The burner can's look: flame holders, liner, turbine. */
interface CanLook {
  /** radial flame-holder gutters and their (linear) grey */
  spokes: number;
  spokeCol?: number;
  spokeR?: number;
  /** concentric V-gutter rings (fractions of the can radius) and their grey */
  rings?: number[];
  ringCol?: number;
  /** liner rings (count) and their grey: a corrugated liner */
  liner?: number;
  linerCol?: number;
  /** the turbine's exit cone: grey, and a lighter ring round it; its radius (fraction of the can's, 0.24 unless given) */
  cone?: number;
  coneSize?: number;
  coneRing?: number;
  /** flame holder depth: fraction of the can from the floor */
  holderAt?: number;
}

/**
 * The burner can behind the divergent flaps: the liner from (rA, zA) back to the floor, the flame
 * holders, the turbine exit cone and the dark face behind it. (Burner material: the flame holders
 * are told apart from the liner by their lighter colour, so keep the liner below 0.035 red deep in.)
 */
function burnerCan(s: NozzleSpec, rA: number, zA: number, o: CanLook): THREE.BufferGeometry[] {
  const seg = 48;
  const zF = s.floor ?? s.z0 - 1.6;
  const capped = s.floor !== undefined;
  const deep = s.z1 - zF;
  const rC = s.r0 * (capped ? 0.84 : 0.9);
  const prof: P2[] = capped
    ? [
        [rA, zA],
        [lerp(rA, rC, 0.45), lerp(zA, zF, 0.5)],
        [rC, zF + 0.01],
      ]
    : [
        [rA, zA],
        [lerp(rA, rC, 0.6), lerp(zA, s.z0, 0.6)],
        [rC, s.z0 - 0.05],
        [rC, s.z0 - 1.1],
        [s.r0 * 0.86, s.z0 - 1.6],
      ];
  const liner = lathe(prof, seg, s.cx, s.cy);
  const lc = new Float32Array(liner.attributes.position.count * 3);
  const lp = liner.attributes.position;
  for (let i = 0; i < lp.count; i++) {
    const d = (s.z1 - lp.getZ(i)) / deep;
    const k = 0.012 + 0.05 * Math.exp(-d * 4);
    lc.set([k, k * 0.94, k * 0.86], i * 3);
  }
  liner.setAttribute('color', new THREE.BufferAttribute(lc, 3));
  const parts: THREE.BufferGeometry[] = [solid(liner, [0, 0, 0], false)];
  // (solid() recoloured it: put the liner's own colours back)
  parts[0].setAttribute('color', new THREE.BufferAttribute(lc, 3));
  const zCan = capped ? zF : s.z0 - 1.6;
  // liner rings: a corrugated liner's bands
  for (let k = 0; k < (o.liner ?? 0); k++) {
    const t = (k + 0.5) / (o.liner ?? 1);
    const z = lerp(zA - 0.02, zCan + 0.08, t);
    const r = lerp(rA, rC, Math.min(1, (zA - z) / Math.max(0.01, zA - zCan) * 1.6)) * 0.985;
    const g = new THREE.TorusGeometry(r, 0.008, 4, seg);
    g.translate(s.cx, s.cy, z);
    parts.push(solid(g, grey(o.linerCol ?? 0.025), false));
  }
  // flame holders: concentric V-gutters and radial gutters
  const zH = capped ? zF + Math.max(0.08, (o.holderAt ?? 0.12) * deep) : s.z0 - 1.25;
  const hc = o.ringCol ?? 0.05;
  for (const rr of o.rings ?? [0.35, 0.62]) {
    const g = new THREE.TorusGeometry(rC * rr, 0.02, 5, seg);
    g.translate(s.cx, s.cy, zH);
    parts.push(solid(g, [hc, hc * 0.94, hc * 0.88], false));
  }
  const sc = o.spokeCol ?? 0.045;
  for (let k = 0; k < o.spokes; k++) {
    const a = (k / o.spokes) * TAU;
    const r0 = rC * 0.14, r1 = rC * (o.spokeR ?? 0.9);
    const g = new THREE.BoxGeometry(0.03, r1 - r0, 0.05);
    g.translate(0, (r0 + r1) / 2, 0);
    g.rotateZ(a - Math.PI / 2);
    g.translate(s.cx, s.cy, zH);
    parts.push(solid(g, [sc, sc * 0.95, sc * 0.9], false));
  }
  // the turbine's exit cone (with a lighter ring round its base) and the dark face behind
  const cz = capped ? zF : s.z0 - 1.55;
  const kc = (o.coneSize ?? 0.24) / 0.24;
  const cone = lathe(
    [
      [0.001, cz + 0.3],
      ...(o.coneSize ? ([[rC * 0.07 * kc, cz + 0.285], [rC * 0.13 * kc, cz + 0.235]] as P2[]) : []),
      [rC * 0.17 * kc, cz + (o.coneSize ? 0.17 : 0.15)],
      [rC * 0.24 * kc, cz + 0.02],
    ],
    24,
    s.cx,
    s.cy,
  );
  parts.push(solid(cone, grey(o.cone ?? 0.025), false));
  if (o.coneRing) {
    const g = new THREE.TorusGeometry(rC * 0.25, 0.012, 4, 32);
    g.translate(s.cx, s.cy, cz + 0.04);
    parts.push(solid(g, grey(o.coneRing), false));
  }
  const disc = new THREE.CircleGeometry(rC * 1.01, seg);
  disc.translate(s.cx, s.cy, cz + 0.005);
  parts.push(solid(disc, grey(0.008), false));
  return parts;
}

/** marks the turbine's own vanes: they turn with the engine (burnerMaterial) */
function turning(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.userData.turns = true;
  return g;
}

function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (gs.some((g) => g.userData.turns)) for (const g of gs) g.setAttribute('turns', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(g.userData.turns ? 1 : 0), 1));
  const g = mergeGeometries(gs, false);
  if (!g) throw new Error('nozzle: parts do not merge');
  return g;
}

type Shape = (s: NozzleSpec, open: number) => { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry };

/** Build the nozzle closed and open (same topology) and morph between them. */
function morphing(p: NozzlePlace, shape: Shape, mat: THREE.MeshStandardMaterial, area?: [number, number]): BuiltNozzle {
  const s: NozzleSpec = { ...p, petals: 0, saw: 0 };
  const [kc, ko] = area ?? [NOZZLE_CLOSED, nozzleOpenK(s)];
  const a = shape({ ...s, r1: s.r1 * kc }, 0);
  const b = shape({ ...s, r1: s.r1 * ko }, 1);
  for (const [x, y] of [
    [a.outer, b.outer],
    [a.inner, b.inner],
  ])
    if (x.attributes.position.count !== y.attributes.position.count) throw new Error('nozzle: closed and open shapes differ');
  return { outer: withMorph(a.outer, b.outer), inner: withMorph(a.inner, b.inner), area: [kc, ko], mat };
}

// ---------------------------------------------------------------------------
// F-15EX Eagle II: General Electric F110-GE-129
// ---------------------------------------------------------------------------

/**
 * Built and moved like the nozzles of the animated 3D model the player chose (measured on it fully open and fully
 * closed, every part), and inside like the engine of a real F-15EX (a walkaround of 20-0001, looking up its pipe): a black ribbed ring with a plain lip; twelve wide petals of dark bronzed metal, each a
 * stiff, gently curved plate that laps over its neighbour and is cut in at both corners of its tip, hinged at the ring
 * and swinging 15 degrees; behind the cut corners the ribbed backs of the seals; inside, twenty-four pale tiles streaked with soot, plain
 * ones and slotted ones by turns, which stay level and slide straight in and out (the plain ones going
 * behind the stained ones as the nozzle closes), carried by as many dark plates hinged deep inside that swing 19
 * degrees; then a long dark pipe with the flame holder and the turbine's cone at its end.
 */
export function nozzleF15EX(p: NozzlePlace): BuiltNozzle {
  const mat = skin('F15EX', { metal: 0.62, rough: 0.45, len: p.z1 - p.z0, streak: 0.14, ribs: [16, 0.75], ribSpan: [0.076, 0.15] });
  return morphing(p, (s, open) => eagleShape(s, open), mat, [0.333 / p.r1, 0.53 / p.r1]);
}

/** One of the F-15EX nozzle's petals along its middle, closed: how far behind the hinge (m) and its radius. */
const EX_PETAL: [number, number][] = [[0, 0.556], [0.02, 0.553], [0.056, 0.547], [0.128, 0.534], [0.201, 0.519], [0.274, 0.501], [0.348, 0.481], [0.423, 0.459], [0.486, 0.438], [0.53, 0.422], [0.577, 0.407], [0.605, 0.396], [0.634, 0.385], [0.637, 0.384], [0.66, 0.375], [0.7, 0.359], [0.737, 0.342], [0.758, 0.333]];
/** ... and its two edges there, across from the middle (m): the left one runs under the next petal. */
const EX_LEFT = [0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.15, 0.142, 0.128, 0.097, 0.092, 0.088, 0.083, 0.08];
const EX_RIGHT = [0.158, 0.158, 0.159, 0.161, 0.163, 0.164, 0.165, 0.165, 0.165, 0.16, 0.145, 0.137, 0.128, 0.097, 0.092, 0.088, 0.083, 0.08];
/** The petals' hinge, behind the nozzle's root (m), and how far they and the inner plates swing. */
const EX_HINGE = 0.192, EX_SWING = (14.8 * Math.PI) / 180;

/**
 * A plate: a grid of points (rows x cols, from its left edge to its right, root to tip) with its back `th` behind it
 * along `down`, closed all round by edges with their own normals. The faces look away from `down`.
 */
function slab(top: THREE.Vector3[][], down: THREE.Vector3, th: number, col: (i: number, j: number, face: 'top' | 'back' | 'edge') => RGB, v?: (i: number, j: number) => [number, number]): THREE.BufferGeometry {
  const pos: number[] = [], cols: number[] = [], det: number[] = [], idx: number[] = [];
  const M = top.length - 1, N = top[0].length - 1;
  const add = (i: number, j: number, d: number, face: 'top' | 'back' | 'edge') => {
    const q = top[i][j];
    pos.push(q.x + down.x * d, q.y + down.y * d, q.z + down.z * d);
    cols.push(...col(i, j, face));
    const uv = face === 'top' && v ? v(i, j) : null;
    det.push(uv ? uv[0] : 0, uv ? uv[1] : 0, uv ? 1 : 0);
    return pos.length / 3 - 1;
  };
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, b, d, c);
  for (const [face, d] of [['top', 0], ['back', th]] as const) {
    const g = top.map((row, i) => row.map((_, j) => add(i, j, d, face)));
    for (let i = 0; i < M; i++)
      for (let j = 0; j < N; j++) {
        if (d === 0) quad(g[i][j], g[i + 1][j], g[i][j + 1], g[i + 1][j + 1]);
        else quad(g[i][j], g[i][j + 1], g[i + 1][j], g[i + 1][j + 1]);
      }
  }
  const wall = (ring: [number, number][]) => {
    const g = ring.map(([i, j]) => [add(i, j, 0, 'edge'), add(i, j, th, 'edge')]);
    for (let k = 0; k < g.length - 1; k++) quad(g[k][0], g[k][1], g[k + 1][0], g[k + 1][1]);
  };
  wall(top.map((_, i) => [i, 0] as [number, number]));
  wall(top[M].map((_, j) => [M, j] as [number, number]));
  wall(top.map((_, i) => [M - i, N] as [number, number]));
  wall(top[0].map((_, j) => [0, N - j] as [number, number]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  if (v) g.setAttribute('nzd', new THREE.Float32BufferAttribute(det, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function eagleShape(s: NozzleSpec, open: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const N = 12, fine = dense(10) >= 10;
  const out: THREE.BufferGeometry[] = [], inn: THREE.BufferGeometry[] = [];
  // a point `t` across (to the right, on top of the nozzle), `r` out and `z` back from the root, turned to petal i
  const at = (i: number, t: number, r: number, z: number) => {
    const a = TAU / 4 - (i / N) * TAU;
    return new THREE.Vector3(s.cx + Math.cos(a) * r + Math.sin(a) * t, s.cy + Math.sin(a) * r - Math.cos(a) * t, s.z0 + z);
  };
  const inward = (i: number) => {
    const a = TAU / 4 - (i / N) * TAU;
    return new THREE.Vector3(-Math.cos(a), -Math.sin(a), 0);
  };

  // the ring: ribs (drawn in the shader) and a plain, paler lip, rolling in to the petals' hinges
  const band = new Shell(s.cx, s.cy, N * 8);
  for (const [z, r, c] of [[0.05, 0.562, 0.02], [0.074, 0.568, 0.02], [0.077, 0.574, 0.105], [0.11, 0.572, 0.12], [0.15, 0.569, 0.105], [0.153, 0.573, 0.26], [0.168, 0.572, 0.3], [0.186, 0.569, 0.26], [0.19, 0.566, 0.05], [0.188, 0.553, 0.015], [0.15, 0.545, 0.01]])
    for (let k = 0; k < N * 8; k++) band.at((k / (N * 8)) * TAU, r, s.z0 + z, z > 0.075 && z < 0.151 && c > 0.1 ? [c, c * 0.82, c * 0.54] : [c, c * 0.95, c * 0.84], k / 8, z);
  out.push(band.geometry());

  // the petals
  const C = Math.cos(EX_SWING * open), S = Math.sin(EX_SWING * open), r0 = EX_PETAL[0][1];
  const across = [0, 0.1, 0.2, 0.32, 0.46, 0.6, 0.74, 0.86, 0.965, 1];
  const metal: RGB = [0.25, 0.24, 0.222];
  const ts0 = (q: number) => across.map((f) => lerp(-EX_LEFT[q], EX_RIGHT[q], f));
  for (let i = 0; i < N; i++) {
    const tone = 0.92 + 0.16 * hash(i + 31);
    const ts = EX_PETAL.map((_, q) => ts0(q));
    const grid = EX_PETAL.map(([d, r], q) =>
      ts[q].map((t) => {
        // curved across like the ring at the root, tighter toward the tip; the right edge rides up on the next petal
        const R = lerp(0.56, 0.4, clamp01(d / 0.6));
        const rr = r - (R - Math.sqrt(R * R - t * t)) + t * 0.05;
        return at(i, t, r0 + (rr - r0) * C + d * S, EX_HINGE + d * C - (rr - r0) * S);
      }),
    );
    out.push(
      slab(
        grid,
        inward(i),
        0.005,
        (q, j, face) => {
          if (face === 'back') return grey(0.02);
          if (face === 'edge') return [0.1, 0.092, 0.085];
          const d = EX_PETAL[q][0], t = ts[q][j];
          // the part that slides under the next petal is black with soot, fading out of it: it shows as a
          // dark wedge beside each seam when the nozzle opens
          const mid = sst(0, 0.12, d) * (1 - 0.75 * sst(0.5, 0.66, d));
          const lap = 1 - 0.93 * (1 - sst(-0.135, -0.135 + 0.045 + 0.065 * mid, t)) * (0.45 + 0.55 * mid);
          const rim = j === across.length - 1 ? 1.35 : j === across.length - 2 ? 0.8 : 1;
          return mul(metal, tone * lap * rim * (1 - 0.15 * sst(0.6, 0.76, d)) * (0.75 + 0.25 * sst(0, 0.06, d)));
        },
        (q, j) => [i + 0.5 + ts[q][j] / 0.33, EX_HINGE + EX_PETAL[q][0]],
      ),
    );
  }

  // the seals behind them: one dark skin that lies 2 mm under the petals' backs and swings with them, tucked into the
  // ring at its front. Seen past the cut corners and in the joints; the lit tiles must not show there
  const under = EX_PETAL.map(([d, r], q) => {
    const R = lerp(0.56, 0.4, clamp01(d / 0.6));
    const back = ts0(q).map((t) => Math.hypot(r0 + (r - (R - Math.sqrt(R * R - t * t)) + t * 0.05 - r0) * C + d * S - 0.005, t));
    return { d, r: Math.min(...back) - 0.002, z: EX_HINGE + d * C - (r - r0) * S };
  });
  const seal = (d: number) => {
    const q = Math.max(1, under.findIndex((u) => u.d >= d)), a = under[q - 1], b = under[q], f = (d - a.d) / (b.d - a.d);
    return { r: lerp(a.r, b.r, f), z: lerp(a.z, b.z, f) };
  };
  const SEAL_END = 0.742, skinUnder = new Shell(s.cx, s.cy, N * 8);
  for (const u of [{ r: under[0].r, z: 0.14 }, ...under.filter((u) => u.d < SEAL_END), seal(SEAL_END)])
    for (let k = 0; k < N * 8; k++) skinUnder.at((k / (N * 8)) * TAU, u.r, s.z0 + u.z, grey(0.022), 0, 0);
  out.push(skinUnder.geometry());

  // the tiles and their carriers: i even, plain, in line with the petals; odd, slotted, between them.
  // (after a walkaround of an F-15EX: pale grey-green, streaked lengthwise with soot; the narrow ones pierced by dark slots)
  const rT = lerp(0.308, 0.503, open), zT = lerp(0.27, 0.295, open);
  const HW = 0.068, arc = (t: number, r: number) => r - (t * t) / 2 / 0.5;
  const tileF = fine ? [1, 0.9, 0.72, 0.54, 0.36, 0.18, 0, -0.18, -0.36, -0.54, -0.72, -0.9, -1] : [1, 0.5, 0, -0.5, -1];
  for (let k = 0; k < N * 2; k++) {
    const i = k / 2, plain = k % 2 === 0, off = plain ? 0.005 : 0;
    const row = (r: number, z: number, fs: number[] = [1, 0.5, 0, -0.5, -1]) => fs.map((f) => at(i, f * HW, arc(f * HW, r) + off, z));
    const outward = inward(i).negate();
    // (the faces look inward: the grid runs right to left, its back outside)
    const L = 0.66, rows = fine ? 12 : 5, tone = 0.86 + 0.24 * hash(k * 3.3 + 2);
    inn.push(
      slab(
        Array.from({ length: rows + 1 }, (_, q) => row(rT, zT + (L * q) / rows, tileF)),
        outward,
        0.005,
        (q, j, face) => {
          if (face !== 'top') return grey(0.05);
          const u = q / rows, edge = j === 0 || j === tileF.length - 1 ? 0.45 : 1;
          // soot: a streak per column, thick at both ends of the tile, thin half-way
          const s1 = hash(k * 5.3 + j * 7.7), ends = clamp01(1 - sst(0, 0.5, u) + 0.8 * sst(0.55, 1, u)), run = 0.75 + 0.5 * hash(k * 1.7 + j * 2.9 + Math.floor(u * 4) * 11.3);
          const soot = clamp01((plain ? 0.18 : 0.3) + (0.25 + 0.75 * ends) * Math.max(0, s1 - 0.3) * 1.25 * run);
          return mul(mix(plain ? [0.34, 0.345, 0.29] : [0.3, 0.305, 0.24], [0.028, 0.028, 0.027], soot), tone * edge * (0.3 + 0.7 * sst(0, 0.45, u)));
        },
      ),
    );
    // the slots: three rows of them, staggered
    if (!plain && fine) {
      const pos: number[] = [];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) {
        const t = (a - 1) * 0.036, z = zT + 0.2 + b * 0.115 + (a === 1 ? 0.05 : 0), w = 0.0042, h = 0.021, p = (dt: number, dz: number) => at(i, t + dt, arc(t + dt, rT) + off - 0.0012, z + dz);
        const c = [p(-w, -h), p(w, -h), p(w, h), p(-w, h)];
        for (const q of [0, 1, 2, 0, 2, 3]) pos.push(c[q].x, c[q].y, c[q].z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      inn.push(solid(g, [0.014, 0.013, 0.012], false));
    }
    // the dark plates ahead of them, hinged 0.3 m up inside the body
    inn.push(
      slab(
        [0, 0.33, 0.67, 1].map((u) => row(lerp(0.511, rT, u), lerp(-0.3, zT + 0.004, u))),
        outward,
        0.005,
        (q) => mul([0.045, 0.04, 0.034], (plain ? 1.1 : 0.8) * (0.4 + 0.2 * q)),
      ),
    );
    // the seals' six ribs, seen past the petals' cut corners: they ride on the dark skin under the petals
    if (plain) continue;
    const back = (r: number, z: number, w: number) => [-1, -0.5, 0, 0.5, 1].map((f) => at(i, f * w, arc(f * w, r), z));
    for (let n = 0; n < 6; n++) {
      const a = seal(0.568 + n * 0.028), b = seal(0.582 + n * 0.028);
      out.push(slab([back(a.r + 0.005, a.z, 0.062), back(b.r + 0.004, b.z, 0.062)], inward(i), 0.006, (_q, _j, face) => (face === 'top' ? [0.15, 0.145, 0.14] : grey(0.04)), () => [0, 0]));
    }
  }

  // the pipe: a liner in waves, black with a sheen on the crests, and two joints in it
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const zF = (s.floor ?? s.z0 - 1.3) - s.z0, seg = fine ? 60 : 30;
  const turned = (prof: P2[], c: number | RGB, n = seg) => { const k: RGB = typeof c === 'number' ? [c, c * 0.95, c * 0.9] : c; inn.push(solid(lathe(prof.map(([r, z]) => [r, s.z0 + z] as P2), n, s.cx, s.cy), k, false)); };
  const tube = new Shell(s.cx, s.cy, seg, false), wave: [number, number, number][] = [[-0.24, 0.516, 0.012], [-0.3, 0.504, 0.012]];
  const w0 = -0.31, w1 = zF + 0.175, waves = Math.max(4, Math.round((w0 - w1) / (fine ? 0.042 : 0.12)));
  for (let k = 0; k < waves; k++) {
    const z = lerp(w0, w1, k / waves), l = (w0 - w1) / waves, near = 1 - 0.55 * ((k + 0.5) / waves), joint = k === Math.round(waves * 0.3) || k === Math.round(waves * 0.62);
    if (joint) wave.push([z, 0.504, 0.006], [z - l * 0.2, 0.4965, 0.034], [z - l * 0.7, 0.4965, 0.03], [z - l * 0.9, 0.504, 0.006]);
    else wave.push([z, 0.504, 0.007 * near], [z - l * 0.3, 0.5005, 0.02 * near], [z - l * 0.55, 0.499, 0.032 * near], [z - l * 0.8, 0.5015, 0.013 * near]);
  }
  wave.push([w1, 0.504, 0.006], [zF, 0.504, 0.005]);
  for (const [z, r, c] of wave) for (let k = 0; k < seg; k++) tube.at((k / seg) * TAU, r, s.z0 + z, [c, c * 0.97, c * 0.94]);
  inn.push(tube.geometry());

  // the flame holder, after the same F-15EX and an F110 lit from in front: twenty tube-backed vanes on flared feet, pale scallops
  // between the feet, a looped gutter in every gap, then a collar of fine ribs between two round hoops, and inside them
  // the wide, nearly flat cone with its bright-rimmed hole
  const zH = zF + 0.2, Z = s.z0 + zH, V = 20;
  const hoop = (r: number, tb: number, z: number, c: number) => { const g = new THREE.TorusGeometry(r, tb, fine ? 8 : 5, seg); g.translate(s.cx, s.cy, s.z0 + z); inn.push(solid(g, [c, c * 0.95, c * 0.88], false)); };
  turned([[0.476, zF + 0.05], [0.476, zH - 0.014], [0.482, zH - 0.006], [0.497, zH - 0.008], [0.5035, zH - 0.02]].reverse() as P2[], 0.05);
  turned([[0.27, zH - 0.075], [0.478, zH - 0.075]].reverse() as P2[], 0.009);
  for (let k = 0; k < V; k++) {
    const a = TAU / 4 + ((k + 0.5) / V) * TAU, b = a + TAU / V / 2, m = 0.85 + 0.3 * hash(k * 2.9 + s.cx * 3);
    inn.push(vane(s, a, Z, 0.05, [[0.262, 0.02], [0.3, 0.0165], [0.4, 0.0165], [0.436, 0.026], [0.452, 0.052], [0.477, 0.064]], (q) => mul([0.054, 0.052, 0.049], m * (q < 2 ? 0.8 : q > 3 ? 1.25 : 1))));
    inn.push(vane(s, b, Z - 0.02, 0.006, [[0.436, 0.05], [0.448, 0.074], [0.4765, 0.082]], (q) => mul([0.21, 0.2, 0.172], m * (q === 0 ? 0.55 : 1))));
    if (!fine) continue;
    // (a rod along the vane's back)
    inn.push(vane(s, a, Z + 0.006, 0.01, [[0.27, 0.0065], [0.44, 0.0065]], mul([0.085, 0.082, 0.076], m)));
    // the loop: its round end toward the hub, a bright injector between its legs
    const u = new THREE.TorusGeometry(0.0185, 0.0045, 6, 10, Math.PI).rotateZ(b + Math.PI / 2).translate(s.cx + Math.cos(b) * 0.322, s.cy + Math.sin(b) * 0.322, Z - 0.022);
    inn.push(solid(u, mul([0.05, 0.048, 0.046], m), false));
    for (const e of [-1, 1]) { const g = new THREE.BoxGeometry(0.009, 0.1, 0.02).translate(e * 0.0185, 0.372, 0).rotateZ(b - Math.PI / 2).translate(s.cx, s.cy, Z - 0.026); inn.push(solid(g, mul([0.044, 0.042, 0.04], m), false)); }
    inn.push(boxAt(s, b, 0.348, Z - 0.032, 0.0036, 0.05, 0.006, [0.12, 0.113, 0.1], false));
  }
  hoop(0.258, 0.0125, zH + 0.008, 0.062);
  hoop(0.19, 0.0135, zH + 0.012, 0.066);
  turned([[0.19, zH - 0.012], [0.258, zH - 0.012]].reverse() as P2[], 0.012);
  if (fine) for (let k = 0; k < 60; k++) inn.push(boxAt(s, (k / 60) * TAU, 0.2, Z - 0.009, k % 3 ? 0.0032 : 0.006, 0.048, 0.008, grey(k % 3 ? 0.036 : 0.048), false));
  // (the igniter, a small round button on the outer hoop at five o'clock)
  if (fine) {
    const a = -TAU / 4 + TAU / 11, put = (r: number, l: number, dz: number, c: number) => inn.push(solid(new THREE.CylinderGeometry(r, r, l, 16).rotateX(Math.PI / 2).translate(s.cx + Math.cos(a) * 0.262, s.cy + Math.sin(a) * 0.262, Z + dz), grey(c), false));
    put(0.021, 0.02, 0.016, 0.055);
    put(0.0135, 0.004, 0.0275, 0.018);
  }
  turned([[0.182, zF], [0.182, zH - 0.004], [0.176, zH + 0.004], [0.13, zH + 0.022], [0.08, zH + 0.036], [0.04, zH + 0.045], [0.024, zH + 0.049]], [0.034, 0.034, 0.035]);
  turned([[0.024, zH + 0.045], [0.0235, zH + 0.055], [0.019, zH + 0.058], [0.0145, zH + 0.054], [0.0145, zH + 0.02]], [0.13, 0.112, 0.09], 24);
  for (const e of [-1, 1]) if (fine) inn.push(solid(new THREE.BoxGeometry(0.016, 0.006, 0.006).translate(s.cx + e * 0.075, s.cy, Z + 0.037), grey(0.01), false));
  const plug = new THREE.CircleGeometry(0.016, 16), disc = new THREE.CircleGeometry(0.51, seg);
  plug.translate(s.cx, s.cy, Z + 0.03);
  disc.translate(s.cx, s.cy, s.z0 + zF + 0.003);
  inn.push(solid(plug, grey(0.005), false), solid(disc, grey(0.006), false));
  return { outer: merge(out), inner: merge(inn) };
}

// ---------------------------------------------------------------------------
// F-16C Block 50: General Electric F110-GE-129
// ---------------------------------------------------------------------------

/**
 * From the photos (a Viper walkaround's close-up of the F110 from the side and behind, an F-16 dead
 * astern, the F110 close-up): the same engine as the F-15EX but dressed differently -- only a thin
 * dark joint band at the end of the fuselage, then long outer flaps of POLISHED metal that mirror
 * the ramp and the sky, with the F110's stepped tips; inside the lip a ring of golden-tan,
 * heat-stained seal tiles; deep in, a lattice of two flame-holder rings and radial gutters round the
 * turbine cone, which has a light ring round it.
 */
export function nozzleF16(p: NozzlePlace): BuiltNozzle {
  const L = p.z1 - p.z0;
  const vis = (p.floor ?? p.z0) - p.z0;
  const mat = skin('F16C', { metal: 0.9, rough: 0.24, len: L, streak: 0.22 });
  return morphing(
    p,
    (s) =>
      f110Shape(s, {
        band: vis + 0.045,
        flapCol: [0.56, 0.555, 0.54],
        bandCol: grey(0.05),
        tile: [0.44, 0.34, 0.19],
        hinge: grey(0.05),
        notch: 0.05,
        vary: 0.1,
        can: { spokes: 20, spokeR: 0.92, rings: [0.38, 0.7], cone: 0.03, coneRing: 0.16 },
      }),
    mat,
  );
}

interface F110Look {
  /** where the black band ends (m from the root) */
  band: number;
  bandCol: RGB;
  flapCol: RGB;
  /** the seal tiles inside the lip */
  tile: RGB;
  hinge: RGB;
  /** how far back each flap's stepped corner is cut (m) */
  notch: number;
  /** flap tone variation */
  vary?: number;
  can: CanLook;
}

/** The F110's nozzle (F-15EX and F-16C): see nozzleF15EX and nozzleF16. */
function f110Shape(s: NozzleSpec, o: F110Look): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0;
  const N = 14, per = dense(8);
  const out = new Shell(s.cx, s.cy, N * per);
  const uB = o.band / L;
  const vary = o.vary ?? 0.2;
  // the band: black, standing a hair proud, its trailing edge stepping down onto the flaps
  flaps(out, s, {
    n: N,
    per,
    u0: 0,
    u1: uB,
    rows: [0, 0.02, uB * 0.5, uB - 0.012, uB - 0.003, uB],
    r: (u) => s.r0 * (u >= uB - 0.001 ? 0.968 : u > uB - 0.005 ? 0.99 : 1.003),
    col: (u) => mul(o.bandCol, u > uB - 0.005 ? 0.6 : 1),
  });
  // the flaps: flat plates converging to the exit, each a little proud of the next (the lap step and
  // its shadow line), the trailing corner cut back in a step
  const rF = s.r0 * 0.965;
  const rows = dense(10);
  const uS = uB + 0.004;
  const notchF = (f: number) => sst(0.68, 0.74, f);
  const ex = flaps(out, s, {
    n: N,
    per,
    u0: uS,
    u1: 1,
    rows,
    r: (u) => {
      const t = (u - uS) / (1 - uS);
      return lerp(rF, s.r1, t * 0.55 + t * t * 0.45);
    },
    flat: 0.85,
    dr: (f, u) => (u > uS ? 0.006 * f : 0),
    dz: (f, u) => tipCut(o.notch * notchF(f), o.notch, L, u),
    col: (u, f, i) => {
      const k = 1 - vary / 2 + vary * hash(i + 31);
      const lap = f < 0.035 ? 0.4 : 1;
      const soot = 1 - 0.35 * sst(0.75, 1, u);
      return mul(o.flapCol, k * lap * soot);
    },
  });
  // the lip rolls in, sooty
  lipRoll(out, s, ex, [
    [0.988, 0.008, grey(0.05)],
    [0.962, -0.004, grey(0.035)],
  ]);
  const parts = [out.geometry()];
  // the divergent flaps' hinge blocks, showing in the notches between the flap tips (under the flaps'
  // line, not standing proud of it)
  for (let i = 0; i < N; i++) {
    const a = ((i - 0.12) / N) * TAU;
    parts.push(boxAt(s, a, s.r1 * 0.93, s.z1 - 0.03, 0.03, s.r1 * 0.06, 0.05, o.hinge));
  }
  // inside: the divergent flaps and their seals (pale, heat-stained tiles with dark seams), darkening in
  const zl = s.z1 - 0.004;
  const div = interior(s, {
    n: N * 2,
    per: dense(4),
    rLip: s.r1 * 0.962,
    rThroat: s.r1 * 0.9,
    depth: 0.3,
    rows: dense(4),
    zLip: zl,
    flat: 0.6,
    col: (f, i, t) => {
      const seam = f < 0.08 ? 0.25 : 1;
      const k = (0.85 + 0.3 * hash(i * 7 + 3)) * seam * (1 - 0.75 * t);
      return mul(o.tile, k);
    },
  });
  const can = burnerCan(s, s.r1 * 0.9, div.z, o.can);
  return { outer: merge(parts), inner: merge([div.geo, ...can]) };
}

// ---------------------------------------------------------------------------
// F/A-18E/F Super Hornet: General Electric F414-GE-400
// ---------------------------------------------------------------------------

/**
 * Built and moved like the nozzles of the animated 3D model the player chose (measured on it, every plate, open and
 * closed) and finished after photographs of real ones (the US Navy's, on jets and engine stands: 166915 at Iwakuni,
 * 060416-N-4166B-096, 041116-N-4166B-048). Twelve wide outer petals of satin grey metal, each a stiff plate gently curved
 * both ways, lapping over the next with a folded edge, a corner of its tip cut in, hinged at the body's end; behind each, riding
 * with it, a ribbed seal; between the seals twelve flat charcoal plates with three pale pads each, which come along with
 * the petals and close up edge to edge as the nozzle shuts; round the rim a riveted link behind every petal; ahead of the
 * plates dark flaps that narrow the pipe down to them; then the ribbed liner, and at its end the flame holder (a ring of
 * twelve pieces on twelve arms) and the turbine's domed cone. Everything swings 7.2 degrees. The engines point 2 degrees inward.
 */
export function nozzleFA18(p: NozzlePlace): BuiltNozzle {
  const mat = skin('FA18EF', { metal: 0.66, rough: 0.43, len: 0.634, streak: 0.16, bars: [0.16, 0.56, 0.042, 0.2] });
  return morphing(p, (s, open) => hornetShape(s, open), mat, [HN_EXIT[0] / p.r1, HN_EXIT[1] / p.r1]);
}

/** The inner plates' exit (m from the axis), shut and open. */
const HN_EXIT: [number, number] = [0.239, 0.321];
/** An outer petal, open: how far behind its hinge (m), its middle's radius, and its two edges across from the middle (the left one runs under the next petal). */
const HN_PETAL: [number, number, number, number][] = [
  [0, 0.4435, 0.112, 0.108], [0.008, 0.4435, 0.118, 0.119], [0.03, 0.443, 0.118, 0.12], [0.07, 0.4415, 0.117, 0.121], [0.11, 0.4395, 0.116, 0.121], [0.15, 0.437, 0.115, 0.121],
  [0.19, 0.4335, 0.113, 0.121], [0.23, 0.429, 0.111, 0.121], [0.27, 0.4235, 0.109, 0.12], [0.31, 0.417, 0.107, 0.12], [0.35, 0.4095, 0.105, 0.119], [0.39, 0.401, 0.103, 0.118],
  [0.43, 0.392, 0.101, 0.117], [0.47, 0.3825, 0.099, 0.116], [0.51, 0.3725, 0.096, 0.115], [0.545, 0.3635, 0.093, 0.113], [0.572, 0.3565, 0.09, 0.112], [0.576, 0.3555, 0.0895, 0.109],
  [0.5785, 0.355, 0.089, 0.09], [0.583, 0.354, 0.088, 0.085], [0.605, 0.3485, 0.084, 0.083], [0.622, 0.344, 0.08, 0.081], [0.63, 0.342, 0.075, 0.076], [0.634, 0.341, 0.066, 0.067],
];
const HN_HINGE = 0.429, HN_SWING = (7.19 * Math.PI) / 180, HN_TOE = 0.0345;

function hornetShape(s: NozzleSpec, open: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const N = 12, out: THREE.BufferGeometry[] = [], inn: THREE.BufferGeometry[] = [], fine = dense(10) >= 10;
  const angle = (i: number) => TAU / 4 - ((i + 0.5) / N) * TAU;
  /** `t` across (to the right, on top of the nozzle), `r` out, `z` back from the hinges, turned to petal i (i + 0.5: the plate after it) */
  const at = (i: number, t: number, r: number, z: number) => {
    const a = angle(i);
    return new THREE.Vector3(s.cx + Math.cos(a) * r + Math.sin(a) * t, s.cy + Math.sin(a) * r - Math.cos(a) * t, s.z0 + z);
  };
  const inward = (i: number) => new THREE.Vector3(-Math.cos(angle(i)), -Math.sin(angle(i)), 0);
  const C = Math.cos(HN_SWING * (1 - open)), S = Math.sin(HN_SWING * (1 - open));
  /** where a point drawn on the open nozzle is now: radius and distance back */
  const swing = (r: number, z: number): P2 => [HN_HINGE + (r - HN_HINGE) * C - z * S, z * C + (r - HN_HINGE) * S];
  /** the same for the flat plates, whose own hinges on the petals' tips let them in a little further */
  const swingIn = (r: number, z: number): P2 => {
    const [a, b] = swing(r, z);
    return [a - 0.0074 * (1 - open), b + 0.007 * (1 - open)];
  };

  // the body's end: a thin bright ring, then the dark slot the petals' roots turn in
  const band = new Shell(s.cx, s.cy, N * 8);
  for (const [z, r, c] of [[-0.012, 0.449, 0.3], [-0.006, 0.4515, 0.34], [-0.0035, 0.449, 0.26], [-0.0035, 0.44, 0.03], [0.01, 0.4365, 0.015], [0.03, 0.434, 0.012]])
    for (let k = 0; k < N * 8; k++) band.at((k / (N * 8)) * TAU, r, s.z0 + z, [c, c * 0.97, c * 0.92], 0, 0, 0);
  out.push(band.geometry());

  // the petals
  const rows = fine ? HN_PETAL : HN_PETAL.filter((_, q) => q < 2 || q > 15 || q % 3 === 0);
  const across = fine ? [0, 0.08, 0.18, 0.3, 0.42, 0.54, 0.66, 0.78, 0.88, 0.945, 0.955, 1] : [0, 0.25, 0.5, 0.75, 0.945, 0.955, 1];
  // (the columns run straight back; past the cut corners they stop at its edge)
  const T = rows.map(([z, , l, r]) => across.map((f) => Math.min(r, Math.max(-l, lerp(-lerp(0.119, 0.084, clamp01(z / 0.634)), lerp(0.1215, 0.109, clamp01((z - 0.2) / 0.434)), f)))));
  const folded = (q: number, j: number) => rows[q][0] < 0.577 && rows[q][3] - T[q][j] < 0.0065;
  /** the petal's outside across: round the axis, its left edge a little low and its right one a little high, with a fold along that edge */
  const face = (q: number, j: number) => {
    const r = rows[q][1], t = T[q][j], e = clamp01(t / 0.12), w = clamp01(-t / 0.11);
    return r - (r - Math.sqrt(r * r - t * t)) + 0.0055 * e * e - 0.0045 * w * w + (folded(q, j) ? 0.0016 : 0);
  };
  for (let i = 0; i < N; i++) {
    const tone = 0.88 + 0.2 * hash(i * 3.7 + s.cx * 11), warm = hash(i * 1.9 + s.cx * 7);
    const metal = mix([0.222, 0.217, 0.212], [0.21, 0.194, 0.178], warm);
    out.push(
      slab(
        rows.map(([z], q) => across.map((_, j) => {
          const [r, b] = swing(face(q, j), z);
          return at(i, T[q][j], r, b);
        })),
        inward(i),
        0.0032,
        (q, j, f) => {
          if (f === 'back') return grey(0.02);
          if (f === 'edge') return j === across.length - 1 || q === rows.length - 1 ? [0.27, 0.255, 0.235] : [0.09, 0.085, 0.08];
          const [z] = rows[q], t = T[q][j];
          // soot where it slides under the next petal and toward the tip; the folded edge rubbed bright
          const lap = 1 - 0.8 * (1 - sst(-0.108, -0.082, t)), tip = 1 - 0.3 * sst(0.5, 0.634, z), root = 0.72 + 0.28 * sst(0, 0.05, z);
          const fold = folded(q, j) ? 1.3 : j === across.length - 3 && z < 0.577 ? 0.62 : 1;
          return mul(metal, tone * lap * tip * root * fold);
        },
        (q, j) => [i + 0.5 + T[q][j] / 0.26, rows[q][0]],
      ),
    );
    // the riveted link across the back of the petal's tip, with its two eyes
    const [rb, zb] = swing(0.3293, 0.6285), bronze: RGB = [0.17, 0.1, 0.065], a = angle(i);
    out.push(boxAt(s, a, rb, s.z0 + zb, 0.112, 0.004, 0.007, [0.27, 0.25, 0.215]));
    const on = (t: number, w: number, h: number, l: number, dr: number, dz: number, c: RGB) => {
      const g = new THREE.BoxGeometry(w, h, l);
      g.translate(t, rb + dr, zb + dz + s.z0);
      g.rotateZ(a - Math.PI / 2);
      g.translate(s.cx, s.cy, 0);
      out.push(solid(g, c));
    };
    for (const t of [-0.055, 0.055]) on(t, 0.01, 0.006, 0.009, 0.0005, 0, [0.31, 0.29, 0.25]);
    if (fine) for (const t of [-0.034, -0.011, 0.012, 0.035]) on(t, 0.0065, 0.005, 0.003, 0.002, 0.0045, bronze);
  }

  // the dark skin just under the petals: what shows in their joints, past the cut corners and in the rim
  const under = HN_PETAL.filter(([z]) => z <= 0.606).map(([z, r, l]) => {
    const [a, b] = swing(r, z), [e] = swing(Math.sqrt(r * r - l * l) - 0.0045, z);
    return { r: Math.min(a, Math.hypot(e, l)) - 0.0062, z: b };
  });
  const dark = new Shell(s.cx, s.cy, N * 8);
  for (const u of [{ r: 0.43, z: -0.05 }, { r: 0.433, z: -0.01 }, ...under.slice(2)]) for (let k = 0; k < N * 8; k++) dark.at((k / (N * 8)) * TAU, u.r, s.z0 + u.z, grey(0.014), 0, 0, 0);
  // (and its inner face, seen from behind through the rim, with a wall across at its front end)
  for (const u of [...under.slice(2)].reverse().concat({ r: 0.43, z: -0.05 }, { r: 0.335, z: -0.05 })) for (let k = 0; k < N * 8; k++) dark.at((k / (N * 8)) * TAU, u.r - 0.0012, s.z0 + u.z, grey(0.014), 0, 0, 0);
  out.push(dark.geometry());

  // the seals, each riding with its petal, their ribs across; and the flat plates between them
  const sealAt = (z: number) => lerp(0.256, 0.3305, (z - 0.13) / 0.5), plateAt = (z: number) => lerp(0.244, 0.3205, (z - 0.13) / 0.5);
  const across5 = (i: number, r: number, z: number, w: number) => [1, 0.5, 0, -0.5, -1].map((f) => at(i, f * w, r, z));
  const ribs = fine ? 14 : 1, sealZ: [number, number][] = [];
  for (let k = 0; k < ribs; k++) for (const [f, h] of [[0, 0], [0.7, 0], [0.76, 1], [0.94, 1]]) sealZ.push([0.13 + ((k + f) / ribs) * 0.486, h]);
  sealZ.push([0.619, 0]);
  const plates: [number, number][] = [[0.13, 0.055], [0.137, 0.056], [0.25, 0.056], [0.4, 0.056], [0.54, 0.056], [0.622, 0.056], [0.629, 0.0535], [0.633, 0.048]];
  for (let i = 0; i < N; i++) {
    inn.push(
      slab(
        sealZ.map(([z, h]) => {
          const [r, b] = swing(sealAt(z) - h * 0.0022, z);
          return [at(i, 0.06, r, b), at(i, -0.06, r, b)];
        }),
        inward(i).negate(),
        0.0035,
        (q, _j, f) => (f === 'back' ? grey(0.012) : mul([0.062, 0.06, 0.058], (sealZ[q][1] ? 1.9 : 0.8) * (0.55 + 0.45 * (sealZ[q][0] / 0.63)))),
      ),
    );
    const m = i + 0.5, tone = 0.85 + 0.3 * hash(i * 5.1 + s.cx * 3);
    inn.push(
      slab(
        plates.map(([z, w]) => {
          const [r, b] = swingIn(plateAt(z), z);
          return across5(m, r, b, w);
        }),
        inward(m).negate(),
        0.005,
        (q, j, f) => {
          if (f === 'edge') return q >= 5 ? [0.2, 0.185, 0.165] : [0.1, 0.095, 0.09];
          if (f === 'back') return grey(0.012);
          return mul([0.145, 0.149, 0.158], tone * (0.45 + 0.55 * sst(0.1, 0.45, plates[q][0])) * (j === 0 || j === 4 ? 0.7 : 1));
        },
      ),
    );
    // (a light cap round the back and the edges of its end, in the outside's metal: past the petals' cut corners nothing lit shows)
    out.push(
      slab(
        [[0.57, 0.057], [0.6225, 0.057], [0.6295, 0.0545], [0.6336, 0.049]].map(([z, w]) => {
          const [r, b] = swingIn(plateAt(z) + 0.0056, z);
          return across5(m, r, b, w).reverse();
        }),
        inward(m),
        0.0053,
        () => [0.12, 0.112, 0.1],
        () => [0, 0],
      ),
    );
    // its three pads (their corners round), a hair proud of it
    for (const z0 of [0.225, 0.35, 0.55]) {
      const n = fine ? 16 : 4, pos: number[] = [], idx: number[] = [], w = inward(m), put = (t: number, z: number) => {
        const [r, b] = swingIn(plateAt(z), z), q = at(m, t, r, b).addScaledVector(w, 0.0015);
        pos.push(q.x, q.y, q.z);
      };
      put(0, z0);
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n) * TAU, e = (v: number) => Math.sign(v) * Math.sqrt(Math.abs(v));
        put(0.0155 * e(Math.cos(a)), z0 + 0.017 * e(Math.sin(a)));
        idx.push(0, 1 + k, 1 + ((k + 1) % n));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      inn.push(solid(g, mul([0.62, 0.54, 0.4], 0.85 + 0.25 * hash(i * 7.3 + z0 * 31)), false));
    }
    // the flaps ahead of them, from the pipe's end down to the plates' and the seals' front edges
    for (const [k, ro, w1, seal] of [[i, 0.0, 0.06, true], [m, -0.004, 0.0555, false]] as [number, number, number, boolean][]) {
      const [r1, z1] = seal ? swing(sealAt(0.135) + 0.0005, 0.135) : swingIn(plateAt(0.135) + 0.0005, 0.135);
      inn.push(
        slab(
          [0, 0.5, 1].map((u) => across5(k, lerp(0.336 + ro, r1, u), lerp(-0.055, z1, u), lerp(0.088, w1, u))),
          inward(k).negate(),
          0.004,
          (q, _j, f) => (f === 'back' ? grey(0.012) : mul([0.06, 0.056, 0.052], (seal ? 0.7 : 1) * (0.5 + 0.25 * q))),
        ),
      );
    }
  }
  // behind them all a dark skin in the outside's metal: the lit plates' backs must not shine out through the rim
  const back = new Shell(s.cx, s.cy, N * 8);
  for (const z of [-0.055, 0.1, 0.13, 0.25, 0.4, 0.52, 0.588, 0.622]) {
    const [r, b] = z < 0 ? [0.35, z] : swing(sealAt(Math.max(z, 0.13)) + (z === 0.1 ? 0.03 : 0.006), z), lim = z < 0.13 ? 1 : swing(HN_PETAL.reduce((p, c) => (Math.abs(c[0] - z) < Math.abs(p[0] - z) ? c : p))[1], z)[0] - 0.012;
    for (let k = 0; k < N * 8; k++) {
      const f = ((((k / 8) % 1) + 1) % 1) - 0.5; // (0 at a petal's middle)
      back.at((k / (N * 8)) * TAU, Math.min(lim, r / Math.cos((f * TAU) / N)), s.z0 + b, grey(0.013), 0, 0, 0);
    }
  }
  out.push(back.geometry());

  f414Pipe(s, fine, inn);

  // the engine points a little inward
  const toe = new THREE.Matrix4().makeTranslation(s.cx, 0, s.z0).multiply(new THREE.Matrix4().makeRotationY(-Math.sign(s.cx) * HN_TOE)).multiply(new THREE.Matrix4().makeTranslation(-s.cx, 0, -s.z0));
  return { outer: merge(out).applyMatrix4(toe), inner: merge(inn).applyMatrix4(toe) };
}

/** the F414 behind its nozzle: the ribbed pipe, the flame holder, the end of the turbine */
function f414Pipe(s: NozzleSpec, fine: boolean, inn: THREE.BufferGeometry[]): void {
  const N = 12;
  // the pipe: a liner of close ribs, brighter on their crests
  const pipe: P2[] = [], tones: number[] = [], turns = fine ? 30 : 6, END = -1.446, seg = fine ? 48 : 24;
  for (let k = 0; k <= turns * 2; k++) {
    const u = k / (turns * 2), crest = k % 2;
    pipe.push([0.334 - crest * 0.007, s.z0 + lerp(-0.05, END, u)]);
    // (bare metal, worn brighter on the crests; two wide joints)
    tones.push(crest ? lerp(0.105, 0.032, sst(0, 0.45, u)) * (k === Math.round(turns * 0.5) * 2 + 1 ? 1.7 : 1) : lerp(0.02, 0.009, sst(0, 0.3, u)));
  }
  const liner = lathe([[0.351, s.z0 - 0.0495], ...pipe], seg, s.cx, s.cy), lp = liner.attributes.position, lc: number[] = [];
  for (let i = 0; i < lp.count; i++) {
    const c = tones[Math.round(((lp.getZ(i) - s.z0 + 0.05) / (END + 0.05)) * turns * 2)];
    lc.push(c, c * 0.95, c * 0.88);
  }
  const lined = solid(liner, [0, 0, 0], false);
  lined.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
  inn.push(lined);

  // (the holes between the ribs, as far in as one can make them out)
  if (fine) {
    const pos: number[] = [], per = 60;
    for (let k = 0; k < 11; k++) for (let q = 0; q < per; q++) {
      const a = ((q + (k % 2) / 2) / per) * TAU, z = s.z0 + lerp(-0.05, END, (k + 0.5) / turns), da = 0.0085, dz = 0.0035, p = (x: number, y: number) => [s.cx + Math.cos(a + x) * 0.3264, s.cy + Math.sin(a + x) * 0.3264, z + y], c = [p(-da, 0), p(0, dz), p(da, 0), p(0, -dz)];
      for (const h of [0, 1, 2, 0, 2, 3]) pos.push(...c[h]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    inn.push(solid(g, grey(0.008), false));
  }

  // the flame holder (after the US Navy's photographs into the engine and a walkaround of an F/A-18F): a notched ring at the
  // liner's end, twelve broad pale vanes scorched brown, the twelve pieces of the gutter on their ends, and between the vanes
  // twelve dark spray bars that reach in past the gutter; behind them the turbine's exit
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const ZH = s.z0 - 1.1, ring: RGB = [0.27, 0.262, 0.24], arm: RGB = [0.15, 0.138, 0.118], scorch: RGB = [0.075, 0.05, 0.03];
  const shaped = (p: P2[], c: RGB) => inn.push(solid(lathe(p, seg, s.cx, s.cy), c, false));
  shaped([[0.3335, ZH - 0.02], [0.329, ZH - 0.012], [0.316, ZH - 0.012], [0.312, ZH - 0.018], [0.312, ZH - 0.07]], [0.085, 0.08, 0.072]);
  if (fine) for (let k = 0; k < 48; k++) inn.push(boxAt(s, ((k + 0.5) / 48) * TAU, 0.3175, ZH - 0.0115, 0.013, 0.008, 0.004, grey(0.012), false));
  shaped([[0.312, ZH - 0.1], [0.3, ZH - 0.17], [0.23, ZH - 0.2]], [0.03, 0.027, 0.024]);
  for (let k = 0; k < N; k++) {
    const a0 = (k / N) * TAU, half = TAU / N / 2 - 0.036, prof: P2[] = [[0.176, -0.045], [0.178, -0.01], [0.172, 0], [0.142, 0], [0.135, -0.01], [0.137, -0.045]];
    const pos: number[] = [], idx: number[] = [], col: number[] = [], M = fine ? 8 : 2, m = 0.85 + 0.3 * hash(k * 2.3);
    prof.forEach(([r, z], h) => { for (let q = 0; q <= M; q++) {
      // (cut back a little at the corners; pale, scorched in the middle of its inner edge)
      const f = (q / M) * 2 - 1, a = a0 + f * half * (h === 0 || h === 5 ? 0.97 : 1);
      pos.push(s.cx + Math.cos(a) * r, s.cy + Math.sin(a) * r, ZH + z);
      col.push(...mul(mix(ring, scorch, (h > 2 ? 0.75 : 0.25) * (1 - Math.abs(f)) * hash(k * 3.7 + 1)), m));
    } });
    for (let i = 0; i + 1 < prof.length; i++) for (let q = 0; q < M; q++) { const a = i * (M + 1) + q, b = a + 1, c = a + M + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const piece = solid(g, ring, false);
    piece.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    inn.push(piece);
    const w = 0.35 + 0.6 * hash(k * 4.1);
    inn.push(vane(s, a0, ZH - 0.006, 0.05, [[0.17, 0.04], [0.21, 0.043], [0.26, 0.048], [0.3, 0.052], [0.314, 0.054]], (q) => mul(mix(arm, scorch, w * [0.9, 0.55, 0.15, 0.35, 0.8][q]), 0.9 + 0.2 * m)));
    // the spray bars: a dark rod from its boss in the wall in past the gutter
    const b0 = a0 + TAU / N / 2, rod = (r0: number, r1: number, w0: number, z: number, c: RGB) => inn.push(solid(new THREE.CylinderGeometry(w0, w0, r1 - r0, fine ? 8 : 5).translate(0, (r0 + r1) / 2, 0).rotateZ(b0 - Math.PI / 2).translate(s.cx, s.cy, z), c, false));
    rod(0.105, 0.314, 0.0065, ZH - 0.045, [0.04, 0.041, 0.044]);
    if (fine) { rod(0.298, 0.314, 0.012, ZH - 0.045, [0.12, 0.115, 0.105]); inn.push(boxAt(s, b0, 0.302, ZH - 0.024, 0.02, 0.012, 0.006, [0.1, 0.095, 0.085], false)); }
    // the turbine's exit, seen between them
    for (const h of [0, 0.25, 0.5, 0.75]) inn.push(turning(vane(s, a0 + (h * TAU) / N, s.z0 - 1.29, 0.012, [[0.13, 0.02, 0, -0.05], [0.31, 0.044, 0, 0.05]], grey(h % 0.5 ? 0.03 : 0.022))));
  }
  shaped([[0.137, s.z0 + END], [0.136, s.z0 - 1.3], [0.131, s.z0 - 1.25], [0.115, s.z0 - 1.205], [0.09, s.z0 - 1.178], [0.05, s.z0 - 1.16], [0.02, s.z0 - 1.155], [0.001, s.z0 - 1.154]], [0.082, 0.08, 0.077]);
  if (fine) { shaped([[0.022, s.z0 - 1.15], [0.021, s.z0 - 1.146], [0.0001, s.z0 - 1.145]], [0.14, 0.137, 0.13]); shaped([[0.137, s.z0 - 1.27], [0.14, s.z0 - 1.262], [0.137, s.z0 - 1.254]], [0.05, 0.048, 0.045]); }
  const disc = new THREE.CircleGeometry(0.336, seg);
  disc.translate(s.cx, s.cy, s.z0 + END + 0.003);
  inn.push(solid(disc, grey(0.008), false));
}

// ---------------------------------------------------------------------------
// Eurofighter Typhoon: Eurojet EJ200
// ---------------------------------------------------------------------------

/**
 * Built after a 3D model (War Thunder's FGR.4, measured) and close-up photographs of an EJ200 on a stand, one with its outer petals off.
 * Behind a bright riveted ring twelve outer petals of plain welded sheet, as wide as the ring at their roots and two thirds of that at
 * their tips: dark triangles stand open between them, with the levers and rods of the inner ring in them. The inner ring holds the gas:
 * twelve petals and twelve seals, each in two halves hinged at the throat; the front half swings in 14 degrees and carries the rear one,
 * which leans out less the further the throat is shut. A cross bolt under each outer petal's tip ties it to the petal inside, so both
 * rings move together. Then the pipe: ribs, two bright joints, the plain liner, and the flame holder's fifteen pale vanes between a domed
 * hub and a scalloped gutter (after photographs straight up the pipes of a Spanish and a British jet).
 */
export function nozzleTyphoon(p: NozzlePlace): BuiltNozzle {
  const mat = skin('TYPHOON', { metal: 0.62, rough: 0.42, len: EJ_L, streak: 0.1, dots: [{ v0: 0.02, v1: EJ_L - 0.02, pitch: 0.03, cols: 11, w: 0.2, r: 0.0026, k: -0.13 }] });
  return morphing(p, (s, open) => ej200Shape(s, open), mat, [EJ_EXIT[0] / p.r1, EJ_EXIT[1] / p.r1]);
}
/** The exit's radius (m), shut and open; the outer petals' length and swing; and the inner ring: its hinge, its front half's length and angles, its rear half's (shut, open). */
const EJ_EXIT: [number, number] = [0.3, 0.3995], EJ_L = 0.536, EJ_SWING = (9.6 * Math.PI) / 180;
const EJ_IN = { r: 0.385, z: -0.1, l: 0.27, a: [0.432, 0.1865], m: 0.371 };

function ej200Shape(s: NozzleSpec, open: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const N = 12, out: THREE.BufferGeometry[] = [], inn: THREE.BufferGeometry[] = [], fine = dense(10) >= 10, seg = fine ? N * 6 : N * 3;
  const angle = (i: number) => TAU / 4 - (i / N) * TAU;
  const at = (i: number, t: number, r: number, z: number) => {
    const a = angle(i);
    return new THREE.Vector3(s.cx + Math.cos(a) * r + Math.sin(a) * t, s.cy + Math.sin(a) * r - Math.cos(a) * t, s.z0 + z);
  };
  const inward = (i: number) => new THREE.Vector3(-Math.cos(angle(i)), -Math.sin(angle(i)), 0);
  const C = Math.cos(EJ_SWING * (1 - open)), S = Math.sin(EJ_SWING * (1 - open));
  /** a point of an outer petal, by its radius and length when the nozzle stands open */
  const swing = (r: number, z: number): P2 => [0.4465 + (r - 0.4465) * C - z * S, z * C + (r - 0.4465) * S];
  // the inner ring's three joints: hinge, throat, exit
  const a = lerp(EJ_IN.a[0], EJ_IN.a[1], open), throat: P2 = [EJ_IN.r - EJ_IN.l * Math.sin(a), EJ_IN.z + EJ_IN.l * Math.cos(a)], exit = lerp(EJ_EXIT[0], EJ_EXIT[1], open), b = Math.asin((exit - throat[0]) / EJ_IN.m);
  /** a point on the front half (u 0-1 hinge to throat) or the rear one (u 1-2, throat to exit), `h` outside its hot face */
  const petal = (u: number, h: number): P2 => {
    if (u <= 1) { const q = [Math.cos(a), Math.sin(a)]; return [EJ_IN.r - EJ_IN.l * u * q[1] + h * q[0], EJ_IN.z + EJ_IN.l * u * q[0] + h * q[1]]; }
    const q = [Math.cos(b), Math.sin(b)]; return [throat[0] + EJ_IN.m * (u - 1) * q[1] + h * q[0], throat[1] + EJ_IN.m * (u - 1) * q[0] - h * q[1]];
  };
  const block = (i: number, turn: (r: number, z: number) => P2, t0: number, t1: number, r0: number, r1: number, z0: number, z1: number, c: RGB): void => {
    const p = (t: number, r: number, z: number) => { const [x, y] = turn(r, z); return at(i, t, x, y); };
    const q = [p(t0, r0, z0), p(t1, r0, z0), p(t1, r0, z1), p(t0, r0, z1), p(t0, r1, z0), p(t1, r1, z0), p(t1, r1, z1), p(t0, r1, z1)], pos: number[] = [], mid = q.reduce((x, y) => x.clone().add(y)).divideScalar(8);
    for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]]) {
      const n = q[f[1]].clone().sub(q[f[0]]).cross(q[f[2]].clone().sub(q[f[0]])), c4 = f.reduce((x, k) => x.add(q[k]), new THREE.Vector3()).divideScalar(4), g = n.dot(c4.sub(mid)) < 0 ? [f[3], f[2], f[1], f[0]] : f;
      for (const k of [0, 1, 2, 0, 2, 3]) pos.push(q[g[k]].x, q[g[k]].y, q[g[k]].z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.push(solid(g, c));
  };
  const bar = (p: THREE.Vector3, q: THREE.Vector3, r: number, c: RGB, sides = fine ? 8 : 4): void => {
    const d = q.clone().sub(p), g = new THREE.CylinderGeometry(r, r, 1, sides, 1);
    const y = d.clone().normalize(), x = new THREE.Vector3(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = x.clone().cross(y);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y.multiplyScalar(d.length()), z).setPosition(p.clone().add(q).multiplyScalar(0.5)));
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    out.push(solid(g, c));
  };
  const BLACK = grey(0.01), IRON: RGB = [0.05, 0.047, 0.043], STEEL: RGB = [0.16, 0.152, 0.14], BRASS: RGB = [0.13, 0.1, 0.06];
  const SHEET: RGB = [0.275, 0.262, 0.243];

  // the ring the petals hang on, with a rolled edge, and the dark wall in to the pipe
  const ring = new Shell(s.cx, s.cy, seg);
  for (const [z, r, c] of [[-0.085, 0.4462, [0.2, 0.19, 0.175]], [-0.078, 0.4492, [0.33, 0.315, 0.29]], [-0.045, 0.4495, [0.31, 0.295, 0.27]], [-0.01, 0.4488, [0.34, 0.325, 0.3]], [-0.004, 0.4474, [0.2, 0.19, 0.175]], [-0.004, 0.42, BLACK], [-0.03, 0.4, BLACK], [-0.09, 0.386, BLACK]] as [number, number, RGB][])
    for (let k = 0; k < seg; k++) ring.at((k / seg) * TAU, r, s.z0 + z, mul(c, 0.9 + 0.2 * hash(Math.floor((k / seg) * 12) * 1.9 + s.cx * 7)), 0, 0, 0);
  out.push(ring.geometry());
  if (fine) for (let k = 0; k < 36; k++) out.push(boxAt(s, ((k + 0.5) / 36) * TAU, 0.4493, s.z0 - 0.062, 0.007, 0.0035, 0.007, [0.17, 0.16, 0.15]));

  // --- the outer petals
  const rows: P2[] = [[0, 0.4455], [0.004, 0.447], [0.02, 0.448], [0.1, 0.4492], [0.2, 0.4502], [0.3, 0.4505], [0.4, 0.45], [0.49, 0.449], [0.525, 0.4482], [0.533, 0.4472], [EJ_L, 0.445]];
  const across = fine ? [-1, -0.985, -0.95, -0.8, -0.5, 0, 0.5, 0.8, 0.95, 0.985, 1] : [-1, -0.95, -0.4, 0.4, 0.95, 1];
  const half = (z: number) => lerp(0.1142, 0.0735, z / EJ_L);
  for (let i = 0; i < N; i++) {
    const tone = 0.88 + 0.22 * hash(i * 3.1 + s.cx * 9), warm = hash(i * 1.7 + s.cx * 5);
    out.push(
      slab(
        rows.map(([z, r]) => across.map((f) => { const t = f * half(z), rr = Math.sqrt(r * r - t * t) - (Math.abs(f) > 0.99 ? 0.0035 : Math.abs(f) > 0.97 ? 0.0008 : 0), [x, y] = swing(rr, z); return at(i, t, x, y); })),
        inward(i),
        0.005,
        (q, j, f) => {
          if (f === 'back') return [0.03, 0.028, 0.026];
          if (f === 'edge') return q >= rows.length - 2 ? [0.23, 0.22, 0.2] : [0.12, 0.114, 0.105];
          // (bluish towards the tips, sooted at their ends)
          const z = rows[q][0], heat = sst(0.18, 0.5, z) * (0.45 + 0.4 * warm), soot = sst(EJ_L - 0.035, EJ_L, z), c = mix(mul(SHEET, tone), mul([0.185, 0.182, 0.205], tone), heat);
          return mul(c, (1 - 0.35 * soot) * (1 - 0.3 * (1 - sst(0, 0.012, z))));
        },
        (q, j) => [i + 0.5 + across[j] / 2, rows[q][0]],
      ),
    );
    // folded edges and two stiffeners behind each petal
    for (const k of [-1, 1]) {
      block(i, swing, k * 0.071 - 0.003, k * 0.071 + 0.003, 0.412, 0.442, 0.3, 0.515, IRON);
      if (fine) block(i, swing, k * 0.036 - 0.003, k * 0.036 + 0.003, 0.424, 0.444, 0.12, 0.5, IRON);
    }
    // the cross bolt between two lugs under the tip, its big round washers and nuts, and the lugs of the petal inside
    const [br, bz] = swing(0.4225, 0.5), ears = petal(1.93, 0.012);
    bar(at(i, -0.052, br, bz), at(i, 0.052, br, bz), 0.0045, STEEL);
    for (const k of [-1, 1]) {
      bar(at(i, k * 0.036, br, bz), at(i, k * 0.044, br, bz), 0.0125, STEEL, fine ? 12 : 6);
      if (fine) bar(at(i, k * 0.049, br, bz), at(i, k * 0.056, br, bz), 0.0075, BRASS, 6);
      bar(at(i, k * 0.03, br, bz), at(i, k * 0.03, ears[0], ears[1]), 0.0065, IRON, fine ? 6 : 4);
    }
    // the rods from the ring down to the throat, two to a petal
    if (fine) for (const k of [-1, 1]) { const q = petal(0.97, 0.03); bar(at(i, k * 0.075, 0.418, 0.005), at(i, k * 0.03, q[0], q[1]), 0.008, STEEL, 8); }
    // in the gap beside it: the levers that hold the seal, a cross piece on two legs
    {
      const w = petal(1.42, 0.034), l = petal(1.3, 0.01), h = petal(1.56, 0.01);
      bar(at(i + 0.5, -0.032, w[0], w[1]), at(i + 0.5, 0.032, w[0], w[1]), 0.0075, STEEL);
      for (const k of [-1, 1]) {
        bar(at(i + 0.5, k * 0.03, w[0], w[1]), at(i + 0.5, k * 0.012, l[0], l[1]), 0.005, STEEL, fine ? 6 : 4);
        if (fine) { bar(at(i + 0.5, k * 0.03, w[0], w[1]), at(i + 0.5, k * 0.045, h[0], h[1]), 0.0045, IRON, 6); bar(at(i + 0.5, k * 0.026, w[0], w[1]), at(i + 0.5, k * 0.034, w[0], w[1]), 0.011, BRASS, 6); }
      }
    }
  }

  // --- the inner ring: twelve petals and the twelve seals that lie on their edges; the hot faces belong to the inside, the backs to the outside
  const us = fine ? [0, 0.5, 0.94, 1, 1.05, 1.17, 1.29, 1.41, 1.53, 1.65, 1.77, 1.9, 1.985, 2] : [0, 0.6, 1, 1.5, 2], f5 = fine ? [1, 0.93, 0.4, -0.4, -0.93, -1] : [1, 0.4, -0.4, -1];
  const plateAt = (i: number, w: [number, number, number], lift: number, th: number, c: (u: number, f: number) => RGB): void => {
    const grid = (h: number) => us.map((u) => f5.map((f) => { const t = f * (u <= 1 ? lerp(w[0], w[1], u) : lerp(w[1], w[2], u - 1)), [r, z] = petal(u, h), rr = Math.sqrt(Math.max(0.01, r * r - t * t)); return at(i, t, rr, z); }));
    inn.push(slab(grid(lift), inward(i).negate(), 0.002, (q, j, g) => (g === 'back' ? grey(0.012) : g === 'edge' ? [0.17, 0.16, 0.145] : c(us[q], f5[j]))));
    out.push(slab(grid(lift + th).map((q) => q.reverse()), inward(i), th - 0.0022, (q, _j, g) => (g === 'top' ? mul([0.06, 0.057, 0.053], 0.55 + 0.6 * sst(1, 2, us[q])) : g === 'edge' ? [0.09, 0.086, 0.08] : BLACK), () => [0, 0]));
  };
  for (let i = 0; i < N; i++) {
    // (black with soot, scorched in pale olive patches in a band across the rear half; the joint at the throat and the petal's own edges worn bright)
    const k = 0.8 + 0.4 * hash(i * 5.3 + s.cx * 3), hot = (kk: number, seed: number) => (u: number, f: number): RGB => {
      const row = Math.floor(u * 8.4), m = hash(row * 3.7 + Math.round(f * 2) * 1.3 + seed), side = Math.abs(f) > 0.95 ? 1 : 0, band = sst(1.1, 1.35, u) * (1 - sst(1.7, 1.92, u));
      const soot = mul([0.0255, 0.025, 0.0245], kk * (u <= 1 ? 0.55 : 1) * (0.8 + 0.4 * hash(row * 1.9 + seed * 1.1)));
      return mix(mix(soot, [0.085, 0.08, 0.058], band * Math.max(0, m - 0.52) * 1.25), [0.075, 0.071, 0.065], side * 0.6 + (u >= 1 && u < 1.04 ? 0.35 : 0));
    };
    plateAt(i, [0.052, 0.0475, 0.056], 0, 0.009, hot(k, i * 7.1));
    plateAt(i + 0.5, [0.058, 0.053, 0.061], 0.0055, 0.007, hot(0.72 * k, i * 4.3 + 2));
  }

  // --- the pipe: a ribbed screen behind the petals, two bright joints in it, then the plain dark liner up to the flame holder
  const END = -1.12, tube = new Shell(s.cx, s.cy, seg, false), tone = (z: number, k: number): RGB => mul([0.0265, 0.026, 0.0255], k * (0.4 + 0.6 * sst(END, -0.1, z)));
  const pipe: [number, number, RGB][] = [[-0.088, 0.3895, [0.05, 0.048, 0.045]], [-0.1, 0.383, [0.06, 0.058, 0.054]]];
  const ribs = (z0: number, z1: number, n: number, deep: number) => { for (let k = 0; k < n; k++) { const z = lerp(z0, z1, k / n), l = (z0 - z1) / n; pipe.push([z, 0.386, tone(z, 1)], [z - l * 0.55, 0.386 + deep, tone(z, 0.6)], [z - l * 0.95, 0.3855, tone(z, 1.25)]); } };
  const bright = (z: number, w: number, c: RGB) => { pipe.push([z, 0.386, tone(z, 0.5)], [z - 0.003, 0.3795, c], [z - w / 2, 0.3775, c], [z - w + 0.003, 0.3795, c], [z - w, 0.386, tone(z, 0.4)]); };
  ribs(-0.102, -0.28, fine ? 6 : 2, 0.0035);
  bright(-0.29, 0.018, [0.14, 0.133, 0.12]);
  ribs(-0.312, -0.43, fine ? 4 : 1, 0.0025);
  bright(-0.44, 0.015, [0.115, 0.109, 0.098]);
  if (fine) bright(-0.462, 0.013, [0.1, 0.095, 0.086]);
  ribs(-0.485, END + 0.13, fine ? 9 : 2, 0.0012);
  pipe.push([END, 0.3855, grey(0.01)]);
  for (const [z, r, c] of pipe) for (let k = 0; k < seg; k++) tube.at((k / seg) * TAU, r, s.z0 + z, c);
  inn.push(tube.geometry());

  // --- the flame holder: fifteen flat pale vanes round a domed hub, and the scalloped gutter they end in, blued and bronzed by the heat
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const ZH = s.z0 - 1.02, V = 15, wheel = (p: P2[], c: RGB) => inn.push(solid(lathe(p, fine ? 60 : 24, s.cx, s.cy), c, false));
  for (let k = 0; k < V; k++) {
    const g = TAU / 4 + (k / V) * TAU, h = g + TAU / V / 2, m = hash(k * 2.7 + s.cx);
    inn.push(boxAt(s, g, 0.148, ZH, 0.0255, 0.148, 0.05, mul([0.132, 0.126, 0.114], 0.9 + 0.2 * m), false));
    // (the vane's foot in the gutter, the two scallops beside it)
    inn.push(boxAt(s, g, 0.296, ZH - 0.012, 0.032, 0.046, 0.04, [0.036, 0.034, 0.029], false));
    if (!fine) continue;
    for (const e of [-1, 1]) {
      const q = g + e * TAU / V * 0.32, w = new THREE.TorusGeometry(0.0165, 0.0042, 6, 12, Math.PI).rotateZ(q + Math.PI / 2).translate(s.cx + Math.cos(q) * 0.344, s.cy + Math.sin(q) * 0.344, ZH + 0.004);
      inn.push(solid(w, mix([0.05, 0.041, 0.028], [0.025, 0.032, 0.035], hash(k * 3.3 + e)), false));
    }
    // the struts of the turbine's exit seen through it
    for (const e of [0, 1]) inn.push(turning(boxAt(s, h + e * TAU / V / 2, 0.15, ZH - 0.045, 0.012, 0.15, 0.02, grey(0.02), false)));
  }
  wheel([[0.297, ZH - 0.03], [0.297, ZH + 0.002], [0.303, ZH + 0.006], [0.309, ZH + 0.002], [0.309, ZH - 0.03]], [0.045, 0.042, 0.036]);
  wheel([[0.343, ZH - 0.03], [0.343, ZH - 0.004], [0.349, ZH], [0.355, ZH - 0.004], [0.355, ZH - 0.03]], [0.052, 0.045, 0.034]);
  wheel([[0.366, ZH - 0.03], [0.366, ZH + 0.004], [0.371, ZH + 0.01], [0.377, ZH + 0.004], [0.386, ZH + 0.002]], [0.062, 0.056, 0.045]);
  if (fine) for (let k = 0; k < 60; k++) inn.push(boxAt(s, (k / 60) * TAU, 0.3675, ZH + 0.008, 0.013, 0.006, 0.006, [0.046, 0.042, 0.034], false));
  wheel([[0.142, ZH - 0.06], [0.142, ZH - 0.004], [0.134, ZH + 0.002]], [0.022, 0.0215, 0.021]);
  wheel([[0.1335, ZH - 0.004], [0.132, ZH + 0.008], [0.122, ZH + 0.024], [0.1, ZH + 0.041], [0.07, ZH + 0.054], [0.036, ZH + 0.062], [0.0001, ZH + 0.065]], [0.088, 0.085, 0.079]);
  const disc = new THREE.CircleGeometry(0.386, seg);
  disc.translate(s.cx, s.cy, ZH - 0.07);
  inn.push(solid(disc, grey(0.007), false));
  return { outer: merge(out), inner: merge(inn) };
}

// ---------------------------------------------------------------------------
// Su-35S: Saturn AL-41F1S (izdeliye 117S), axisymmetric thrust vectoring
// ---------------------------------------------------------------------------


/**
 * Built after a 3D model (War Thunder's Su-35S, every ring measured) and photographs of the AL-31FP and AL-41F1S on their stands. The
 * whole nozzle swings on a gimbal: behind the nacelle's last panels a steel ball ring slides under their edge. On it hang two rows
 * of outer petals one behind the other, sixteen broad ones and sixteen seals in each, blued and bronzed by the heat, the rear row a finger's
 * width inside the front one. Inside, sixteen pale petals and the darker seals between them run from the throat to the mouth, a dark
 * smooth ring of as many short ones ahead of it; then the corrugated screen of the pipe with its wavy edge, and the flame holder: two
 * round gutters on eleven arms. When it shuts, both outer rows lean in and the throat closes with them.
 */
export function nozzleSu35(p: NozzlePlace): BuiltNozzle {
  const mat = skin('SU35', { metal: 0.66, rough: 0.4, len: AL_TIP, streak: 0.13, dots: [
    { v0: 0.15, v1: 0.56, pitch: 0.032, cols: 2, w: 0.125, r: 0.0026, k: -0.25 },
    { v0: 0.64, v1: 1.22, pitch: 0.036, cols: 2, w: 0.125, r: 0.0028, k: -0.25 },
  ] });
  return morphing(p, (s, open) => al41sShape(s, open), mat, [AL_EXIT[0] / p.r1, AL_EXIT[1] / p.r1]);
}
/** The mouth's radius (m) shut (GUESS, from photographs in flight) and open, and the tip's distance behind the gimbal. */
const AL_EXIT: [number, number] = [0.412, 0.55], AL_TIP = 1.262;
/** Joints as [radius, distance behind the gimbal], shut and open: the front row's hinge and tip, the rear row's tip; inside the hinge, the throat and the mouth. */
const AL_OUT: [P2, P2][] = [[[0.608, 0.126], [0.6105, 0.126]], [[0.536, 0.596], [0.5775, 0.6]], [[0.43, AL_TIP - 0.012], [0.572, AL_TIP]]];
const AL_IN: [P2, P2][] = [[[0.466, 0.03], [0.468, 0.03]], [[0.33, 0.43], [0.428, 0.45]], [[AL_EXIT[0], AL_TIP - 0.002], [AL_EXIT[1], AL_TIP + 0.01]]];

/** `sooty`: how dark the rear petals and the ball ring are (the Su-57's are nearly black) */
function al41sShape(s: NozzleSpec, open: number, sooty = 1, joints = { out: AL_OUT, in: AL_IN }): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const N = 16, out: THREE.BufferGeometry[] = [], inn: THREE.BufferGeometry[] = [], fine = dense(10) >= 10, seg = fine ? N * 6 : N * 2;
  const angle = (i: number) => TAU / 4 - (i / N) * TAU, joint = ([a, b]: [P2, P2]): P2 => [lerp(a[0], b[0], open), lerp(a[1], b[1], open)];
  const at = (i: number, t: number, r: number, z: number) => {
    const a = angle(i);
    return new THREE.Vector3(s.cx + Math.cos(a) * r + Math.sin(a) * t, s.cy + Math.sin(a) * r - Math.cos(a) * t, s.z0 + z);
  };
  const inward = (i: number) => new THREE.Vector3(-Math.cos(angle(i)), -Math.sin(angle(i)), 0);
  const [h0, h1, h2] = joints.out.map(joint), [i0, i1, i2] = joints.in.map(joint);
  /** a point between two joints, `h` outside the line through them */
  const along = (a: P2, b: P2, u: number, h: number): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [lerp(a[0], b[0], u) + (h * (b[1] - a[1])) / l, lerp(a[1], b[1], u) - (h * (b[0] - a[0])) / l]; };
  const WARM: RGB = [0.128, 0.118, 0.11], tint = (c: RGB): RGB => (sooty === 1 ? c : mix(c, WARM, 0.72)), PURPLE = tint([0.105, 0.098, 0.122]), BRONZE = tint([0.142, 0.106, 0.07]), SEAL: RGB = [0.088, 0.075, 0.061], STEEL: RGB = [0.15, 0.135, 0.112], BLACK = grey(0.01);

  // --- the ball ring: part of a sphere round the gimbal, so it stays under the nacelle's edge however the nozzle swings
  const ring = new Shell(s.cx, s.cy, seg);
  for (const z of [-0.2, -0.15, -0.1, -0.05, -0.01, 0.03, 0.07, 0.105, 0.116]) {
    const r = z > 0.11 ? 0.6 : Math.sqrt(0.6145 ** 2 - z * z);
    for (let k = 0; k < seg; k++) ring.at((k / seg) * TAU, r, s.z0 + z, mul(z > 0.11 ? mul(STEEL, 0.4) : mix(STEEL, [0.105, 0.095, 0.08], sst(0.02, 0.1, z)), 0.94 + 0.12 * hash(Math.floor((k / seg) * 16) * 1.9 + s.cx * 7) * sooty - 0.94 * (1 - sooty)), 0, 0, 0);
  }
  // (from its rear edge in under the petals, and forward again to the pipe)
  for (const [r, z] of [[0.585, 0.13], [0.5, 0.06], [0.475, 0.02]] as P2[]) for (let k = 0; k < seg; k++) ring.at((k / seg) * TAU, r, s.z0 + z, BLACK, 0, 0, 0);
  out.push(ring.geometry());

  // --- the two outer rows: petals, and seals tucked under their edges
  const across = fine ? [-1, -0.97, -0.9, -0.45, 0, 0.45, 0.9, 0.97, 1] : [-1, -0.9, 0, 0.9, 1];
  const row = (i: number, a: P2, b: P2, us: number[], w: P2, sink: number, th: number, c: (u: number, f: number) => RGB): void => {
    out.push(slab(
      us.map((u) => across.map((f) => {
        const t = f * lerp(w[0], w[1], u), [r, z] = along(a, b, u, -sink - (Math.abs(f) > 0.99 ? 0.0032 : Math.abs(f) > 0.96 ? 0.0008 : 0) - (u > 0.995 ? 0.0025 : 0));
        return at(i, t, Math.sqrt(r * r - t * t), z);
      })),
      inward(i), th,
      (q, j, f) => (f === 'back' ? [0.028, 0.026, 0.024] : f === 'edge' ? mul(c(us[q], across[j]), 0.55) : c(us[q], across[j])),
      (q, j) => [i + 0.5 + across[j] / 2, lerp(a[1], b[1], us[q])],
    ));
  };
  const usA = fine ? [0, 0.02, 0.25, 0.5, 0.75, 0.97, 0.99, 1] : [0, 0.5, 1], usB = fine ? [0, 0.15, 0.35, 0.55, 0.75, 0.88, 0.98, 0.992, 1] : [0, 0.5, 1];
  const rear: P2 = [h1[0] - 0.0062, h1[1] - 0.03];
  for (let i = 0; i < N; i++) {
    const tone = 0.88 + 0.24 * hash(i * 3.1 + s.cx * 9), warm = hash(i * 1.7 + s.cx * 5);
    // (tinted by the heat in soft patches, darker where a petal starts under the ring and at the tips)
    const patch = (u: number, k: number) => 0.5 + 0.5 * Math.sin(u * (4 + 3 * hash(i + k)) + hash(i * 3.1 + k) * 6.28), foot = (u: number) => 0.62 + 0.38 * sst(0, 0.07, u);
    row(i, h0, h1, usA, [0.0665, 0.0605], 0, 0.004, (u, f) => mul(mix(PURPLE, WARM, 0.35 * patch(u, 2) + 0.15 * warm), tone * foot(u) * (Math.abs(f) > 0.95 ? 1.14 : 1)));
    row(i + 0.5, h0, h1, usA, [0.068, 0.0645], 0.0052, 0.004, (u) => mul(mix(BRONZE, PURPLE, 0.5 * patch(u, 5)), (0.75 + 0.2 * warm) * foot(u)));
    const tip = (u: number) => sooty * (1 - 0.42 * sst(0.76, 0.99, u));
    row(i, rear, h2, usB, [0.0625, 0.0585], 0, 0.004, (u, f) => mul(mix(WARM, [0.1, 0.106, 0.104], sst(0.6, 0.9, u) * 0.7), tone * foot(u) * tip(u) * (Math.abs(f) > 0.95 ? 1.14 : 1)));
    row(i + 0.5, rear, h2, usB, [0.065, 0.061], 0.0052, 0.004, (u) => mul(mix(SEAL, [0.066, 0.068, 0.064], sst(0.6, 0.9, u)), (0.85 + 0.25 * warm) * foot(u) * tip(u)));
    if (fine) {
      // a folded rib along each edge of the rear petals, and the two catches that hold each tip to the petal inside
      for (const k of [-1, 1]) {
        const [r, z] = along(rear, h2, 0.985, -0.016);
        out.push(solid(new THREE.BoxGeometry(0.012, 0.011, 0.03).rotateZ(angle(i) - Math.PI / 2).translate(...at(i, k * 0.036, r + 0.004, z).toArray()), [0.1, 0.095, 0.088]));
      }
    }
  }
  // the dark floor between the rows and the inner ring: nothing shows through at the mouth
  {
    const floor = new Shell(s.cx, s.cy, seg, true), [ro, zo] = along(rear, h2, 0.955, -0.0165), [ri, zi] = along(i1, i2, 0.95, 0.0145);
    for (const [r, z] of [[ro, zo - 0.03], [ro, zo], [ri, zi], [ri, zi - 0.03]] as P2[]) for (let k = 0; k < seg; k++) floor.at((k / seg) * TAU, r, s.z0 + z, grey(0.012), 0, 0, 0);
    out.push(floor.geometry());
  }

  // --- inside: sixteen petals and sixteen seals, hinged at the pipe, bent at the throat
  const us = fine ? [0, 0.5, 0.94, 1, 1.03, 1.12, 1.2, 1.3, 1.42, 1.55, 1.68, 1.8, 1.9, 1.985, 2] : [0, 0.6, 1, 1.5, 2], f5 = fine ? [1, 0.94, 0.4, -0.4, -0.94, -1] : [1, 0.4, -0.4, -1];
  const point = (u: number, h: number) => (u <= 1 ? along(i0, i1, u, h) : along(i1, i2, u - 1, h));
  const plateAt = (i: number, w: [number, number, number], lift: number, th: number, c: (u: number, f: number) => RGB): void => {
    const grid = (h: number) => us.map((u) => f5.map((f) => { const t = f * (u <= 1 ? lerp(w[0], w[1], u) : lerp(w[1], w[2], u - 1)), [r, z] = point(u, h + (Math.abs(f) > 0.99 ? 0.0015 : 0)); return at(i, t, Math.sqrt(Math.max(0.01, r * r - t * t)), z); }));
    inn.push(slab(grid(lift), inward(i).negate(), 0.0045, (q, j, g) => (g === 'back' ? grey(0.012) : g === 'edge' ? [0.14, 0.137, 0.125] : c(us[q], f5[j]))));
    out.push(slab(grid(lift + th).map((q) => q.reverse()), inward(i), th - 0.005, (_q, _j, g) => (g === 'edge' ? [0.1, 0.096, 0.088] : g === 'top' ? [0.045, 0.043, 0.04] : BLACK), () => [0, 0]));
  };
  for (let i = 0; i < N; i++) {
    const k = 0.86 + 0.28 * hash(i * 5.3 + s.cx * 3);
    /** pale, stained in long soft patches, sooted towards the throat; ahead of the throat all of it dark */
    const face = (c: RGB, dark: number, seed: number) => (u: number, f: number): RGB => {
      if (u <= 1.03) return mul([0.05, 0.049, 0.046], 0.55 + 0.45 * sst(0.2, 1, u));
      const v = u - 1, st = 0.5 + 0.5 * Math.sin(v * (5 + 4 * hash(seed)) + hash(seed * 1.7) * 6.28 + f * 0.6);
      return mul(mix(c, [0.2, 0.225, 0.215], 0.45 * st), dark * (0.42 + 0.58 * sst(0.05, 0.4, v)) * (1 - 0.3 * sst(0.9, 1, v)) * (Math.abs(f) > 0.93 ? 0.8 : 1));
    };
    plateAt(i, [0.07, 0.061, 0.0635], 0, 0.0115, face([0.33, 0.325, 0.3], k, i * 2.3 + 1));
    plateAt(i + 0.5, [0.076, 0.067, 0.066], 0.006, 0.0085, face([0.155, 0.17, 0.165], 0.8 * k, i * 4.1 + 2));
  }

  // --- the pipe: a corrugated screen, its edge wavy, up to the flame holder
  const W = 36, wave = fine ? 6 : 2, tube = new Shell(s.cx, s.cy, W * wave, false), END = -1.12;
  for (const [z, r, d, c] of [[0.045, 0.474, 0, 0.012], [0.034, 0.462, 0.005, 0.075], [0.02, 0.4615, 0.006, 0.052], [-0.12, 0.476, 0.007, 0.046], [-0.36, 0.491, 0.007, 0.038], [-0.7, 0.503, 0.007, 0.03], [-0.86, 0.505, 0.005, 0.022], [-0.9, 0.505, 0, 0.018], [END, 0.505, 0, 0.012]] as [number, number, number, number][])
    for (let k = 0; k < W * wave; k++) { const q = Math.cos((k / wave) * TAU); tube.at((k / (W * wave)) * TAU, r + d * q, s.z0 + z + (z > 0.025 && z < 0.04 ? 0.006 * q : 0), mul([1, 0.985, 0.95], c * (0.8 - 0.28 * q))); }
  inn.push(tube.geometry());

  // --- the flame holder: two round gutters on eleven arms, and behind them the turbine's cone and last vanes
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const ZH = s.z0 - 0.8, V = 11, wheel = (p: P2[], c: RGB) => inn.push(solid(lathe(p, fine ? 60 : 24, s.cx, s.cy), c, false));
  for (const r of [0.252, 0.385]) wheel([[r + 0.019, ZH - 0.045], [r + 0.017, ZH + 0.002], [r + 0.009, ZH + 0.016], [r, ZH + 0.02], [r - 0.009, ZH + 0.016], [r - 0.017, ZH + 0.002], [r - 0.019, ZH - 0.045]], r > 0.3 ? [0.075, 0.066, 0.052] : [0.082, 0.075, 0.062]);
  for (let k = 0; k < V; k++) {
    const g = TAU / 4 + (k / V) * TAU;
    inn.push(boxAt(s, g, 0.196, ZH - 0.018, 0.026, 0.3, 0.04, mul([0.07, 0.064, 0.053], 0.9 + 0.2 * hash(k * 2.7 + s.cx)), false));
    // (the round end of each arm, a small burner of its own)
    if (fine) inn.push(solid(new THREE.CylinderGeometry(0.0165, 0.0165, 0.034, 10).rotateZ(g - Math.PI / 2).translate(s.cx + Math.cos(g) * 0.196, s.cy + Math.sin(g) * 0.196, ZH - 0.012), [0.092, 0.085, 0.072], false));
  }
  if (fine) for (let k = 0; k < 33; k++) inn.push(turning(boxAt(s, ((k + 0.5) / 33) * TAU, 0.2, ZH - 0.21, 0.012, 0.31, 0.03, grey(0.02), false)));
  wheel([[0.215, ZH - 0.24], [0.205, ZH - 0.16], [0.18, ZH - 0.1], [0.15, ZH - 0.06], [0.138, ZH - 0.05]], [0.045, 0.043, 0.04]);
  wheel([[0.138, ZH - 0.05], [0.132, ZH - 0.056], [0.128, ZH - 0.07], [0.122, ZH - 0.1]], [0.06, 0.057, 0.05]);
  wheel([[0.122, ZH - 0.1], [0.08, ZH - 0.108], [0.0001, ZH - 0.11]], [0.022, 0.021, 0.02]);
  const disc = new THREE.CircleGeometry(0.505, W * wave);
  disc.translate(s.cx, s.cy, ZH - 0.25);
  inn.push(solid(disc, grey(0.007), false));
  return { outer: merge(out), inner: merge(inn) };
}

// ---------------------------------------------------------------------------
// Rafale: Snecma M88-2
// ---------------------------------------------------------------------------

/**
 * Built after the player's 3D model (every part's place and size, measured in its viewer) and moved like the nozzles of a second,
 * animated model of the same jet (each part looked at by itself, open, half-way and shut). Behind a heat-blued ring ten wide outer
 * petals of bronzed steel, each lapping over the next, hinged at the ring; they barely lean in, 9.6 degrees. The gas itself is held by
 * a much smaller ring of ten petals and ten seals just behind the pipe: each petal hangs on a crank with a cross tube, turning
 * 27.5 degrees on two pins, and pulls its outer petal along by a rod. Between the two rings one sees the whole mechanism. Then the
 * liner in steps, and the flame holder: a ring on nine arms round a small hub.
 */
export function nozzleRafale(p: NozzlePlace): BuiltNozzle {
  const mat = skin('RAFALE', { metal: 0.6, rough: 0.46, len: 0.415, streak: 0.13 });
  return morphing(p, (s, open) => m88Shape(s, open), mat, [M88_EXIT[0] / p.r1, M88_EXIT[1] / p.r1]);
}

/** The inner petals' exit (m from the axis), shut and open. */
const M88_EXIT: [number, number] = [0.2165, 0.3235];
/** The hinges (radius, metres behind the nozzle's root) and how far each ring swings. */
const M88_OUTER = { r: 0.436, z: 0, turn: (9.6 * Math.PI) / 180 }, M88_INNER = { r: 0.341, z: 0.046, turn: (27.5 * Math.PI) / 180 };

function m88Shape(s: NozzleSpec, open: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const N = 10, out: THREE.BufferGeometry[] = [], inn: THREE.BufferGeometry[] = [], fine = dense(10) >= 10, seg = fine ? N * 8 : N * 4;
  const angle = (i: number) => TAU / 4 - (i / N) * TAU;
  /** `t` across (to the right, on top of the nozzle), `r` out, `z` behind the root, turned to petal i (i + 0.5: the seal after it) */
  const at = (i: number, t: number, r: number, z: number) => {
    const a = angle(i);
    return new THREE.Vector3(s.cx + Math.cos(a) * r + Math.sin(a) * t, s.cy + Math.sin(a) * r - Math.cos(a) * t, s.z0 + z);
  };
  const inward = (i: number) => new THREE.Vector3(-Math.cos(angle(i)), -Math.sin(angle(i)), 0);
  const turner = (h: { r: number; z: number; turn: number }) => {
    const C = Math.cos(h.turn * (1 - open)), S = Math.sin(h.turn * (1 - open));
    return (r: number, z: number): P2 => [h.r + (r - h.r) * C - (z - h.z) * S, h.z + (z - h.z) * C + (r - h.r) * S];
  };
  const swingOut = turner(M88_OUTER), swingIn = turner(M88_INNER);
  /** a block on petal i: across t0..t1, out r0 (or one radius for each side) to r1, back z0..z1, carried by `turn` */
  const block = (i: number, turn: (r: number, z: number) => P2, t0: number, t1: number, r0: number | P2, r1: number, z0: number, z1: number, c: RGB, slope = 0): void => {
    const [ra, rb] = typeof r0 === 'number' ? [r0, r0] : r0, p = (t: number, r: number, z: number) => { const [a, b] = turn(r, z); return at(i, t, a, b); };
    const q = [p(t0, ra, z0), p(t1, rb, z0), p(t1, rb, z1), p(t0, ra, z1), p(t0, r1, z0), p(t1, r1, z0), p(t1, r1 - slope, z1), p(t0, r1 - slope, z1)], pos: number[] = [], mid = q.reduce((a, b) => a.clone().add(b)).divideScalar(8);
    for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 3, 7, 4]]) {
      const n = q[f[1]].clone().sub(q[f[0]]).cross(q[f[2]].clone().sub(q[f[0]])), c4 = f.reduce((a, k) => a.add(q[k]), new THREE.Vector3()).divideScalar(4), g = n.dot(c4.sub(mid)) < 0 ? [f[3], f[2], f[1], f[0]] : f;
      for (const k of [0, 1, 2, 0, 2, 3]) pos.push(q[g[k]].x, q[g[k]].y, q[g[k]].z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.push(solid(g, c));
  };
  /** a round bar between two points */
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number, c: RGB, sides = fine ? 10 : 5): void => {
    const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, 1, sides, 1);
    // (the same turn for the open and the shut shape, or the bar would twist on its way)
    const y = d.clone().normalize(), x = new THREE.Vector3(1, 0, 0).addScaledVector(y, -y.x).normalize(), z = x.clone().cross(y);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y.multiplyScalar(d.length()), z).setPosition(a.clone().add(b).multiplyScalar(0.5)));
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    out.push(solid(g, c));
  };
  const BLACK = grey(0.01), IRON: RGB = [0.0145, 0.0135, 0.0125], WORN: RGB = [0.03, 0.028, 0.0255];

  // the ring the petals hang on: blued by the heat in front, bronze behind; then its rolled edge, and the dark wall in to the pipe
  const ring = new Shell(s.cx, s.cy, seg);
  for (const [z, r, c] of [[-0.12, 0.4455, [0.028, 0.043, 0.105]], [-0.075, 0.4455, [0.03, 0.047, 0.115]], [-0.055, 0.4458, [0.05, 0.058, 0.1]], [-0.04, 0.4458, [0.075, 0.07, 0.073]], [-0.022, 0.4458, [0.108, 0.098, 0.086]], [-0.016, 0.4445, [0.12, 0.11, 0.096]], [-0.012, 0.441, [0.06, 0.055, 0.05]], [-0.012, 0.405, BLACK], [-0.03, 0.403, BLACK], [-0.05, 0.4, BLACK], [-0.052, 0.31, BLACK]] as [number, number, RGB][])
    for (let k = 0; k < seg; k++) {
      // (the bluing comes and goes round the ring)
      const w = 0.8 + 0.35 * hash(Math.floor((k / seg) * 13) * 1.7 + s.cx * 5) * (z < -0.03 ? 1 : 0.3);
      ring.at((k / seg) * TAU, r, s.z0 + z, mul(c, w), 0, 0, 0);
    }
  out.push(ring.geometry());
  // (behind the slit between that ring and the petals, a dark collar)
  const collar = new Shell(s.cx, s.cy, seg);
  for (const [z, r] of [[-0.03, 0.431], [0.04, 0.4305], [0.04, 0.4295], [-0.03, 0.43]]) for (let k = 0; k < seg; k++) collar.at((k / seg) * TAU, r, s.z0 + z, BLACK, 0, 0, 0);
  out.push(collar.geometry());
  // five pale stops between the ring and the body's end
  for (let k = 0; k < 5; k++) out.push(boxAt(s, ((48 + k * 72) * Math.PI) / 180, 0.4455, s.z0 - 0.073, 0.062, 0.012, 0.013, [0.42, 0.42, 0.39]));

  // --- the outer petals
  const L = 0.415, half = 0.1405, rows: [number, number][] = [[0, 0.4415], [0.003, 0.4455], [0.008, 0.447], [0.02, 0.4476], [0.1, 0.4478], [0.2, 0.448], [0.3, 0.4479], [0.39, 0.4476], [0.408, 0.447], [0.4125, 0.4462], [L, 0.4445]];
  const across = fine ? [-1, -0.985, -0.95, -0.8, -0.55, -0.28, 0, 0.28, 0.55, 0.8, 0.95, 0.985, 1] : [-1, -0.95, -0.5, 0, 0.5, 0.95, 1];
  for (let i = 0; i < N; i++) {
    const tone = 0.86 + 0.26 * hash(i * 3.1 + s.cx * 9), warm = hash(i * 1.7 + s.cx * 5), metal = mix([0.083, 0.081, 0.078], [0.091, 0.077, 0.068], warm);
    out.push(
      slab(
        rows.map(([z, r]) => across.map((f) => {
          // (round the axis; its left edge dips under the petal before it, its right one rides over the next)
          const t = f * (f < 0 ? half + 0.004 : half + 0.009), rr = Math.sqrt(Math.max(0, r * r - t * t)) + 0.0028 * clamp01(f) ** 2 - 0.0028 * clamp01(-f) ** 2, [a, b] = swingOut(rr, z);
          return at(i, t, a, b);
        })),
        inward(i),
        0.0045,
        (q, j, f) => {
          if (f === 'back') return [0.012, 0.011, 0.01];
          if (f === 'edge') return q === rows.length - 1 ? [0.2, 0.185, 0.165] : [0.1, 0.092, 0.082];
          const z = rows[q][0], u = across[j], rim = Math.max(1 - sst(0.004, 0.024, z), sst(L - 0.028, L - 0.006, z), sst(0.9, 0.97, u)), lap = 1 - 0.72 * (1 - sst(-0.985, -0.86, u));
          return mix(mul(metal, tone * lap * (1 - 0.18 * sst(0.2, L, z))), [0.225, 0.215, 0.195], rim * 0.6 * lap);
        },
        (q, j) => [i + 0.5 + across[j] / 2, rows[q][0]],
      ),
    );
    // on its back two hollow stiffeners, sloping off to the tip, and the bracket its rod is pinned to
    for (const t of [-0.08, 0.08]) {
      const foot: P2 = t < 0 ? [0.4255, 0.4395] : [0.4395, 0.4255];
      block(i, swingOut, t - 0.026, t + 0.026, foot, 0.407, 0.13, 0.298, IRON);
      block(i, swingOut, t - 0.026, t + 0.026, foot, 0.407, 0.298, 0.35, [0.022, 0.0205, 0.0185], -0.0165);
      if (fine) block(i, swingOut, t - 0.017, t + 0.017, 0.408, 0.4062, 0.155, 0.285, [0.02, 0.019, 0.018]);
    }
    block(i, swingOut, -0.026, -0.018, 0.434, 0.398, 0.226, 0.272, IRON);
    block(i, swingOut, 0.018, 0.026, 0.434, 0.398, 0.226, 0.272, IRON);

    // --- the crank: a cross tube between two bent lugs that turn on pins low in front, two legs to the petal, two stops on top
    const put = (t: number, r: number, z: number) => { const [a, b] = swingIn(r, z); return at(i, t, a, b); };
    bar(put(-0.088, 0.3965, 0.082), put(0.088, 0.3965, 0.082), 0.0125, IRON);
    for (const k of [-1, 1]) {
      block(i, swingIn, k * 0.088, k * 0.104, 0.33, 0.374, 0.028, 0.062, IRON);
      block(i, swingIn, k * 0.09, k * 0.102, 0.372, 0.405, 0.022, 0.098, WORN);
      bar(put(k * 0.08, 0.341, 0.046), put(k * 0.123, 0.341, 0.046), 0.0085, WORN);
      bar(put(k * 0.034, 0.393, 0.088), put(k * 0.013, 0.342, 0.176), 0.006, IRON);
      block(i, swingIn, k * 0.054, k * 0.06, 0.4, 0.4245, 0.069, 0.081, IRON);
    }
    // the rod from the petal out to the outer petal's bracket
    {
      const [a, b] = swingIn(0.352, 0.1), [c, d] = swingOut(0.4075, 0.25);
      bar(at(i, 0, a, b), at(i, 0, c, d), 0.0048, WORN, fine ? 8 : 4);
      bar(at(i, -0.028, c, d), at(i, 0.028, c, d), 0.0068, [0.045, 0.042, 0.038], fine ? 10 : 5);
    }
    // the ribs across the inner petal's back, and the rod's bracket among them
    for (const [z, h] of [[0.1, 0.008], [0.128, 0.013], [0.158, 0.012], [0.196, 0.013], [0.223, 0.009], [0.25, 0.009]]) block(i, swingIn, -0.0665, 0.0665, 0.329, 0.334 + h, z - 0.0055, z + 0.0055, z > 0.2 ? WORN : IRON);
    block(i, swingIn, -0.012, 0.012, 0.334, 0.353, 0.168, 0.186, WORN);
    block(i, swingIn, -0.009, 0.009, 0.334, 0.357, 0.094, 0.106, WORN);
  }

  // --- the inner ring: petals, and the seals that slide behind them; their hot faces belong to the inside, their backs to the outside
  const plate = (i: number, w0: number, w1: number, r: number, c: RGB, th: number): void => {
    const zs: [number, number][] = [[0.077, 0.0025], [0.088, 0.0025], [0.094, 0], [0.15, 0], [0.21, 0], [0.262, 0], [0.269, 0.0004], [0.273, 0.0018]], f5 = fine ? [1, 0.93, 0.5, 0, -0.5, -0.93, -1] : [1, 0.5, 0, -0.5, -1];
    const row = (lift: number) => zs.map(([z, d]) => f5.map((f) => { const w = lerp(w0, w1, (z - 0.077) / 0.196), t = f * w, [a, b] = swingIn(Math.sqrt(r * r - t * t) - d + lift, z); return at(i, t, a, b); }));
    inn.push(slab(row(0), inward(i).negate(), 0.002, (q, j, g) => (g === 'back' ? grey(0.012) : g === 'edge' ? mul(c, 1.8) : mul(c, (0.75 + 0.35 * sst(0.1, 0.27, zs[q][0])) * (Math.abs(f5[j]) > 0.9 ? 1.35 : 1)))));
    out.push(slab(row(th).map((q) => q.reverse()), inward(i), th - 0.0022, (q, _j, g) => (g === 'top' ? mul([0.024, 0.0225, 0.0205], 0.7 + 0.5 * sst(0.1, 0.27, zs[q][0])) : g === 'edge' ? [0.05, 0.047, 0.042] : BLACK), () => [0, 0]));
  };
  for (let i = 0; i < N; i++) {
    const k = 0.85 + 0.3 * hash(i * 5.3 + s.cx * 3);
    plate(i, 0.0775, 0.0665, M88_EXIT[1] + 0.0002, mul([0.028, 0.027, 0.0262], k), 0.0075);
    plate(i + 0.5, 0.055, 0.0485, M88_EXIT[1] + 0.0095, mul([0.022, 0.0212, 0.0205], 0.9 + 0.2 * hash(i * 2.9)), 0.006);
  }

  // --- the pipe's end: a slotted steel ring, then the liner in steps, dark and burnt red-brown
  const pipe: [number, number, RGB][] = [[0.0605, 0.3225, [0.06, 0.058, 0.055]], [0.06, 0.3175, [0.085, 0.081, 0.076]], [0.023, 0.3175, [0.058, 0.056, 0.053]], [0.01, 0.314, [0.042, 0.04, 0.038]], [-0.008, 0.3065, [0.028, 0.026, 0.025]]];
  const END = -1.02, steps = fine ? 15 : 7, tone = (z: number, k: number): RGB => mul([0.034, 0.028, 0.029], k * (0.35 + 0.65 * sst(END, -0.1, z)));
  for (let k = 0; k < steps; k++) {
    const z0 = lerp(-0.01, END, k / steps), l = (-0.01 - END) / steps;
    pipe.push([z0, 0.3045, tone(z0, 1.1)], [z0 - l * 0.8, 0.3035, tone(z0, 0.75)], [z0 - l * 0.82, 0.2975, tone(z0, 1.9)], [z0 - l * 0.98, 0.3035, tone(z0, 0.3)]);
  }
  pipe.push([END, 0.3035, grey(0.01)]);
  const tube = new Shell(s.cx, s.cy, seg, false);
  for (const [z, r, c] of pipe) for (let k = 0; k < seg; k++) tube.at((k / seg) * TAU, r, s.z0 + z, c);
  inn.push(tube.geometry());
  if (fine) for (let k = 0; k < 40; k++) inn.push(boxAt(s, ((k + 0.5) / 40) * TAU, 0.3155, s.z0 + 0.0415, 0.026, 0.0024, 0.025, [0.08, 0.076, 0.07], false), boxAt(s, ((k + 0.5) / 40) * TAU, 0.3135, s.z0 + 0.0415, 0.02, 0.0024, 0.018, [0.028, 0.027, 0.026], false));

  // --- the flame holder (after photographs up the pipes of two jets, Le Bourget 2009): nine broad black arms, hollow at their backs, from
  // a flat riveted plate to a ring with bright clamps; behind them the pale folds of the mixer, and a pierced ring round the plate
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const ZH = s.z0 - 0.93, wheel = (p: P2[], c: RGB) => inn.push(solid(lathe(p, fine ? 54 : 27, s.cx, s.cy), c, false));
  wheel([[0.3025, ZH - 0.02], [0.3, ZH + 0.004], [0.293, ZH + 0.009], [0.279, ZH + 0.009], [0.272, ZH + 0.003], [0.272, ZH - 0.03]], [0.05, 0.045, 0.041]);
  if (fine) for (let k = 0; k < 27; k++) inn.push(boxAt(s, ((k + 0.5) / 27) * TAU, 0.2815, ZH + 0.009, k % 3 === 1 ? 0.02 : 0.009, 0.0075, 0.004, k % 3 === 1 ? [0.16, 0.152, 0.138] : [0.09, 0.084, 0.076], false));
  for (let k = 0; k < 9; k++) {
    const a = TAU / 4 + (k / 9) * TAU, m = 0.85 + 0.3 * hash(k * 3.3 + s.cx);
    inn.push(vane(s, a, ZH, 0.045, [[0.05, 0.034], [0.12, 0.0355], [0.2, 0.037], [0.274, 0.038]], mul([0.045, 0.041, 0.038], m)));
    // (the hollow in its back, and the bright bolt at its foot)
    if (fine) inn.push(vane(s, a, ZH + 0.0012, 0.001, [[0.085, 0.021], [0.262, 0.0235]], grey(0.013)), boxAt(s, a, 0.263, ZH + 0.001, 0.011, 0.007, 0.005, [0.15, 0.14, 0.125], false));
    // the folds: each sector ribbed lengthwise, wider outward
    const b = a + TAU / 18, F = fine ? 7 : 3, span = TAU / 9 - 0.13;
    for (let q = 0; q < F; q++) {
      const g = b + ((q + 0.5) / F - 0.5) * span, w = span / F;
      inn.push(vane(s, g, ZH - 0.045 + (q % 2 ? 0.01 : 0), 0.012, [[0.128, 0.128 * w * 0.8], [0.262, 0.262 * w * 0.84]], (h) => mul([0.0265, 0.026, 0.026], m * (h ? 1 : 0.6) * (q % 2 ? 1.1 : 0.75))));
    }
    if (fine) for (const [r, n] of [[0.092, 4], [0.106, 5]]) for (let q = 0; q < n; q++) inn.push(boxAt(s, b + ((q + 0.5) / n - 0.5) * 0.42, r, ZH - 0.04, 0.006, 0.006, 0.003, grey(0.006), false));
  }
  wheel([[0.128, ZH - 0.05], [0.126, ZH - 0.036], [0.118, ZH - 0.038], [0.06, ZH - 0.038]], [0.027, 0.026, 0.026]);
  wheel([[0.262, ZH - 0.036], [0.268, ZH - 0.03], [0.274, ZH - 0.036]], [0.032, 0.029, 0.027]);
  // the plate the arms meet in, and its rivets in rows
  wheel([[0.0625, ZH - 0.03], [0.0625, ZH + 0.005], [0.0595, ZH + 0.008], [0.0001, ZH + 0.0085]], [0.068, 0.066, 0.063]);
  if (fine) for (const x of [-1.5, -0.5, 0.5, 1.5]) for (const y of [-1.5, -0.5, 0.5, 1.5]) if (Math.abs(x) + Math.abs(y) < 2.9) inn.push(solid(new THREE.CylinderGeometry(0.0032, 0.0036, 0.003, 8).rotateX(Math.PI / 2).translate(s.cx + x * 0.025, s.cy + y * 0.025, ZH + 0.0095), [0.33, 0.32, 0.3], false));
  const disc = new THREE.CircleGeometry(0.304, seg);
  disc.translate(s.cx, s.cy, ZH - 0.056);
  inn.push(solid(disc, grey(0.007), false));
  return { outer: merge(out), inner: merge(inn) };
}

// ---------------------------------------------------------------------------
// MiG-31BM: Aviadvigatel D-30F6
// ---------------------------------------------------------------------------

/**
 * From the photos on Wikimedia Commons (a MiG-31BM dead astern at the 2012 air show, one from the side) and tnikita's
 * model on Sketchfab (numbers only): a plain round SHROUD, no outer flaps to see, that draws in a little toward a
 * rolled rim, of burnt dark steel, flush with the body where it starts: slots along its front part, a double joint, then one
 * smooth sleeve to the lip ("RF-92369" from the side, "bn99 2020"). The nozzle proper sits deep
 * INSIDE it: a ring of twenty-four ribbed flaps with a toothed edge (they are what moves), a row of knobs round the
 * pipe ahead of them, then three flame-holder rings on three struts and the turbine's cone far down.
 * GUESS: how far the flaps move, how far down the rings stand.
 */
export function nozzleMig31(p: NozzlePlace & { /** how far the body's end stands from the middle in each direction: the shroud starts flush with it */ rim: (ang: number) => number }): BuiltNozzle {
  const mat = skin('MIG31', { metal: 0.5, rough: 0.6, len: p.z1 - p.z0, streak: 0.42 });
  return morphing(p, (s, open) => d30Shape(s, open, p.rim), mat, [0.42 / p.r1, 0.5 / p.r1]);
}

/** the shroud from the body's end to its lip: how far behind its root (m) and its radius there (the 3D model named in mig31Shape.ts, against the photograph from behind) */
const D30_SHROUD: readonly P2[] = [[0, 0.7], [0.14, 0.699], [0.25, 0.695], [0.4, 0.686], [0.56, 0.669], [0.7, 0.65], [0.86, 0.624], [0.96, 0.603]];
/** the joints round it: the double one behind the slots, the one before the lip */
const D30_BANDS = [0.325, 0.378, 0.885] as const;

function d30Shape(s: NozzleSpec, open: number, rim: (ang: number) => number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0, N = dense(96), q = L / 0.96, out = new Shell(s.cx, s.cy, N);
  const radius = (d: number) => { let i = 1; while (i < D30_SHROUD.length - 1 && D30_SHROUD[i][0] < d) i++; const [a, b] = [D30_SHROUD[i - 1], D30_SHROUD[i]]; return lerp(a[1], b[1], clamp01((d - a[0]) / (b[0] - a[0]))); };
  // burnt steel, nearly black, a little browner to the front, with faint seams and clouds on the sleeve
  const band = (d: number) => D30_BANDS.filter((j) => j < d).length;
  const metal = (d: number, i: number): RGB => {
    const k = band(d), f = ((i / N) * 4 + k * 0.37) % 1, seam = k === 2 && f < 0.7 / (N / 4) ? 0.86 : 1, a = (i / N) * TAU;
    return mul(mix([0.08, 0.075, 0.071], [0.079, 0.075, 0.072], sst(0.2, 1, d / 0.96)), (k === 1 ? 1.25 : 1) * (1 + 0.05 * Math.sin(3 * a + 1.3) + 0.04 * Math.sin(7 * a + d * 5)) * seam);
  };
  const ring = (d: number, dr: number, c: (i: number) => RGB) => { for (let i = 0; i < N; i++) { const a = (i / N) * TAU; out.at(a, lerp(rim(a) - 0.002, radius(d), sst(0.02, 0.4, d)) + dr, s.z0 + d * q, c(i), i / N, d); } };
  const rows = [0, 0.05, 0.1, 0.16, 0.22, 0.28, 0.46, 0.55, 0.72, ...D30_BANDS.flatMap((j, i) => [j - 0.004, j - 0.003, j + 0.003, j + 0.004, (j + (D30_BANDS[i + 1] ?? 0.96)) / 2]), 0.94].sort((a, b) => a - b);
  for (const d of rows) { const j = D30_BANDS.some((b) => Math.abs(b - d) < 0.0035); ring(d, j ? 0.002 : 0, (i) => (j ? mul(metal(d, i), 1.7) : metal(d, i))); }
  // its rolled lip, and the bore running in: straw and grey, then dark
  const lip = radius(0.96);
  for (const [r, d, k] of [[lip + 0.004, 0.955, 0.13], [lip + 0.002, 0.962, 0.15], [lip - 0.008, 0.965, 0.15], [lip - 0.015, 0.958, 0.12], [lip - 0.02, 0.9, 0.1], [lip - 0.03, 0.78, 0.075], [lip - 0.042, 0.62, 0.05], [lip - 0.046, 0.45, 0.026], [lip - 0.046, 0.3, 0.014], [lip - 0.047, 0.19, 0.01], [lip - 0.09, 0.17, 0.008]]) for (let i = 0; i < N; i++) out.at((i / N) * TAU, r, s.z0 + d * q, mul([1.06 * k, 0.96 * k, 0.86 * k], 0.86 + 0.28 * hash(Math.floor((i / N) * 24) * 3 + 1)), i / N, d, 0);
  // the engine's own nozzle deep in it: a ring of twenty-four flaps, each with a rib; its toothed edge moves
  const NF = 24, per = 6, n = NF * per, zh = s.z0 + 0.2 * q, ze = s.z0 + lerp(0.5, 0.47, open) * q, rh = 0.548, inr = new Shell(s.cx, s.cy, n, false);
  const flap = (z: (g: number) => number, r: number, k: number) => { for (let i = 0; i < n; i++) { const g = i % per, a = (i / n) * TAU, e = g === 0 ? 0.35 : g === per / 2 ? 1.35 : 1; inr.at(a, r * (g === 0 ? 0.994 : 1), z(g), mul([0.1, 0.092, 0.083], e * k * (0.8 + 0.4 * hash(Math.floor(i / per)))));  } };
  const tooth = (g: number) => (g === 0 ? ze - 0.022 : ze);
  flap(() => zh, rh, 0.25);
  flap(() => lerp(zh, ze, 0.5), lerp(rh, s.r1, 0.46), 0.6);
  flap(tooth, s.r1, 1.1);
  flap((g) => tooth(g) + 0.003, s.r1 - 0.006, 1.7);
  flap((g) => tooth(g) - 0.004, s.r1 - 0.012, 0.8);
  flap(() => lerp(zh, ze, 0.4), lerp(rh, s.r1, 0.42) - 0.016, 0.4);
  flap(() => zh - 0.1, rh - 0.02, 0.22);
  const parts: THREE.BufferGeometry[] = [inr.geometry()];
  // the row of knobs round the pipe in front of the flaps
  for (let i = 0; i < 20; i++) { const a = ((i + 0.5) / 20) * TAU; for (const [r, w, h, k] of [[rh - 0.055, 0.03, 0.075, 0.055], [rh - 0.062, 0.024, 0.008, 0.08]]) parts.push(boxAt(s, a, r, zh - 0.02, w, h, 0.034, mul([1, 0.96, 0.9], k), false)); }
  // the pipe, three flame-holder rings on three struts, the turbine's cone far down
  parts.push(...burnerCan(s, rh - 0.02, zh - 0.1, { spokes: 3, spokeR: 0.66, rings: [0.2, 0.42, 0.66], ringCol: 0.075, spokeCol: 0.06, liner: 4, linerCol: 0.02, holderAt: 0.3, cone: 0.03, coneSize: 0.16 }));
  // on the shroud's front part: twenty slots along it, pairs of small bolts beside its edge, a pale plate low on the side
  const on: THREE.BufferGeometry[] = [], skinR = (a: number, d: number) => lerp(rim(a) - 0.002, radius(d), sst(0.02, 0.4, d));
  const strip = (a: number, d0: number, d1: number, w: number, h: number, c: RGB) => { const r0 = skinR(a, d0), r1 = skinR(a, d1), l = (d1 - d0) * q; on.push(boxAt(s, a, (r0 + r1) / 2 - 0.006, s.z0 + ((d0 + d1) / 2) * q, w, 0.006 + h, l, c, true, Math.atan2(r0 - r1, l))); };
  for (let i = 0; i < 20; i++) {
    const a = ((i * 18 + 4.5) * Math.PI) / 180;
    for (let k = 0; k < 3; k++) strip(a, 0.06 + k * 0.072, 0.06 + (k + 1) * 0.072, 0.011, 0.0012, grey(0.012));
    for (const e of [0.3, 0.7]) for (const d of [0.022, 0.045]) strip(a + (e * 18 * Math.PI) / 180, d, d + 0.013, 0.013, 0.004, d < 0.03 ? [0.3, 0.27, 0.22] : [0.2, 0.18, 0.15]);
  }
  return { outer: merge([out.geometry(), ...on]), inner: merge(parts) };
}

// ---------------------------------------------------------------------------
// SR-71A: Pratt & Whitney J58, ejector nozzle
// ---------------------------------------------------------------------------

/**
 * From photographs of four SR-71As from behind (Udvar-Hazy, Evergreen, Duxford, the Air Force Museum): the black nacelle ends in the EJECTOR's twelve wide plates,
 * hinged at their front and swinging freely in the air stream, each with a small catch at both corners of its edge. Inside they are laid with rows of small corrugated tiles
 * of burnt metal, brown and blue. Then a bright hoop, the dark ring of openings through which outside air comes in, and deep inside the engine's own, much smaller
 * nozzle, which opens with the burner; through that its pipe, hoop after hoop, down to the four pale rings of the flame holder and the turbine's cone.
 */
export function nozzleSr71(p: NozzlePlace): BuiltNozzle {
  const mat = skin('SR71', { metal: 0.3, rough: 0.6, len: p.z1 - p.z0, streak: 0.3 });
  return morphing(p, (s, open) => j58Shape(s, open), mat, J58_RIM.map((r) => r / p.r1) as [number, number]);
}

/** the plates' edge: its radius pushed in by the air stream, and blown out; the engine's own nozzle shut and open. GUESS: how far either moves */
const J58_RIM: P2 = [0.682, 0.735], J58_OWN: P2 = [0.43, 0.585];

function j58Shape(s: NozzleSpec, open: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0, F = 12, per = dense(12), n = F * per, TURN = Math.PI / 2, out = new Shell(s.cx, s.cy, n);
  // --- outside: flat plates, each lapping over the next, dark and a little brown
  const plateR = (f: number, u: number) => lerp(s.r0, s.r1, u) * plate(f, F, 0.75 * sst(0, 0.12, u)) + (u > 0.03 && f < 0.5 / per ? -0.005 : 0);
  const tone = (i: number, f: number, u: number): RGB => mul(mix([0.0135, 0.0128, 0.0123], [0.0185, 0.0165, 0.0152], hash(i * 5 + 3)), (f < 0.5 / per && u > 0.03 ? 0.4 : 1) * (0.92 + 0.16 * hash(i * 3 + 1)) * (1 + 0.25 * sst(0.9, 1, u)));
  const ring = (u: number, dr: number, k: number) => { for (let i = 0; i < n; i++) { const q = Math.floor(i / per), f = (i % per) / per; out.at((i / n) * TAU + TURN, plateR(f, u) + dr, s.z0 + u * L, mul(tone(q, f, u), k), f, u * L); } };
  for (const [u, dr, k] of [[0, 0, 0.9], [0.012, -0.001, 0.6], [0.016, -0.009, 0.25], [0.026, -0.009, 0.25], [0.03, 0, 1]]) ring(u, dr, k);
  for (const u of [0.06, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 0.95, 0.992]) ring(u, 0, 1);
  ring(1, -0.004, 1.5); ring(1.001, -0.016, 1.2); ring(0.994, -0.022, 0.6);
  const on: THREE.BufferGeometry[] = [], inn: THREE.BufferGeometry[] = [], tilt = Math.atan2(s.r0 - s.r1, L);
  for (let i = 0; i < F; i++) {
    const a = (i / F) * TAU + TURN, flat = Math.cos(Math.PI / F);
    // the catches at the plates' corners, standing out behind the edge; the hinges along the front, two to a plate; a low rib down the middle of each
    for (const e of [-0.022, 0.022]) on.push(boxAt(s, a + e, s.r1 - 0.012, s.z1 + 0.004, 0.009, 0.02, 0.05, grey(0.2)));
    for (const e of [0.25, 0.75]) on.push(boxAt(s, a + (e / F) * TAU, lerp(s.r0, s.r1, 0.03) * 0.983, s.z0 + 0.03 * L, 0.07, 0.012, 0.05, grey(0.02), true, tilt));
    on.push(boxAt(s, a + (0.5 / F) * TAU, lerp(s.r0, s.r1, 0.52) * lerp(1, flat, 0.75) - 0.003, s.z0 + 0.52 * L, 0.012, 0.006, 0.84 * L, [0.0175, 0.0162, 0.0152], true, tilt));
  }
  // --- inside the plates: six rows of tiles, four across, each row lying a little over the one in front of it; their ends are wavy
  const R = 6, D = 0.95, wall = new Shell(s.cx, s.cy, n, false), HOOP = 0.712, tile = (d: number) => lerp(s.r1 - 0.024, HOOP + 0.006, d / D);
  const face = (k: number, d: number, dr: number, sh: number, wavy: number) => {
    for (let i = 0; i < n; i++) {
      const q = Math.floor(i / per), f = (i % per) / per, c = (f * 4) % 1, seam = f < 0.5 / per, edge = c < 0.3, h = hash(q * 31 + k * 7 + Math.floor(f * 4));
      const metal = mix([0.066, 0.049, 0.04], [0.049, 0.051, 0.057], sst(0.35, 0.75, 0.6 * hash(q * 13 + 5) + 0.4 * h)), lit = seam ? 2.1 : edge ? 1.3 : 0.8 + 0.35 * h;
      wall.at((i / n) * TAU + TURN, tile(d) * plate(f, F, 0.6) - dr - (seam ? 0.006 : edge ? 0.005 : 0), s.z1 - d - wavy * Math.abs(Math.sin(f * 4 * Math.PI)), mul(metal, lit * sh));
    }
  };
  for (let k = 0; k < R; k++) { const a = 0.004 + (k / R) * D, b = 0.004 + ((k + 1) / R) * D, w = k ? 0.014 : 0; face(k, a, 0, 0.45, w); face(k, a + 0.004, 0.007, 1.5, w); face(k, lerp(a, b, 0.5), 0.004, 1, 0.007); face(k, b - 0.001, 0, 0.8, k < R - 1 ? 0.014 : 0); }
  // the bright hoop, the dark ring behind it, the openings with the beams across, the floor in which the engine's nozzle sits
  const round = (r: number, d: number, c: RGB) => { for (let i = 0; i < n; i++) wall.at((i / n) * TAU + TURN, r, s.z1 - d, c); };
  for (const [r, d, k] of [[HOOP, 0.965, 0.2], [HOOP - 0.014, 0.97, 0.3], [HOOP - 0.018, 0.985, 0.24], [HOOP - 0.014, 1, 0.1], [HOOP - 0.008, 1.02, 0.03], [HOOP - 0.004, 1.2, 0.022], [HOOP + 0.09, 1.21, 0.012], [HOOP + 0.1, 1.62, 0.007], [0.66, 1.64, 0.02], [0.64, 1.5, 0.05], [0.62, 1.492, 0.07]]) round(r, d, [k, k * 0.95, k * 0.88]);
  inn.push(wall.geometry());
  for (let i = 0; i < F; i++) { const a = ((i + 0.5) / F) * TAU; inn.push(boxAt(s, a, HOOP - 0.03, s.z1 - 1.41, 0.05, 0.1, 0.44, grey(0.05), false), boxAt(s, a, HOOP - 0.036, s.z1 - 1.41, 0.07, 0.008, 0.44, grey(0.085), false)); }
  // --- the engine's own nozzle: a ring of leaves, blue and straw from the heat; its edge moves with the burner
  const own = lerp(J58_OWN[0], J58_OWN[1], open), ze = s.z1 - lerp(1.44, 1.5, open), zh = s.z1 - 1.92, rh = 0.605, NF = 24, pf = dense(4), m = NF * pf, leaf = new Shell(s.cx, s.cy, m, false);
  const leaves = (r: number, z: number, k: number) => { for (let i = 0; i < m; i++) { const q = Math.floor(i / pf), e = i % pf === 0; leaf.at((i / m) * TAU, r * (e ? 0.992 : 1), z, mul(mix([0.1, 0.075, 0.045], [0.05, 0.06, 0.08], hash(q * 7 + 2)), k * (e ? 0.45 : 0.85 + 0.3 * hash(q)))); } };
  leaves(0.655, s.z1 - 1.55, 0.3); leaves(lerp(0.65, own, 0.5) + 0.01, lerp(s.z1 - 1.55, ze, 0.6), 0.9); leaves(own + 0.016, ze - 0.008, 1.3); leaves(own + 0.006, ze, 1.9); leaves(own, ze - 0.006, 1.2); leaves(lerp(own, rh, 0.5), lerp(ze, zh, 0.5), 0.5); leaves(rh, zh, 0.25);
  inn.push(leaf.geometry());
  // its pipe: hoop after hoop
  const H = 11, zf = s.z1 - 2.62, pipe: P2[] = [[rh, zh]];
  for (let k = 0; k < H; k++) { const a = lerp(zh, zf - 0.1, k / H), b = lerp(zh, zf - 0.1, (k + 1) / H); pipe.push([rh - 0.016, lerp(a, b, 0.35)], [rh - 0.016, lerp(a, b, 0.6)], [rh - 0.002, lerp(a, b, 0.98)]); }
  inn.push(solid(lathe(pipe, dense(48), s.cx, s.cy), [0.033, 0.03, 0.027], false));
  for (let k = 0; k < H; k++) inn.push(solid(new THREE.TorusGeometry(rh - 0.018, 0.0045, 4, dense(48)).translate(s.cx, s.cy, lerp(zh, zf - 0.1, (k + 0.48) / H)), [0.034, 0.031, 0.028], false));
  // the flame holder: four rings, pale from the heat, on thin bars; the turbine's cone behind them, and the dark
  for (const r of [0.552, 0.456, 0.373, 0.287]) inn.push(solid(new THREE.TorusGeometry(r, 0.018, 7, dense(48)).translate(s.cx, s.cy, zf), [0.3, 0.27, 0.235], false));
  for (let i = 0; i < 24; i++) inn.push(boxAt(s, ((i + 0.5) / 24) * TAU, i % 2 ? 0.46 : 0.29, zf - 0.02, 0.012, i % 2 ? 0.1 : 0.17, 0.03, grey(0.07), false));
  inn.push(solid(lathe([[0.002, zf + 0.06], [0.06, zf + 0.045], [0.15, zf - 0.03], [0.225, zf - 0.13], [0.25, zf - 0.2]], dense(32), s.cx, s.cy), [0.05, 0.046, 0.042], false));
  const back = new THREE.CircleGeometry(rh + 0.01, 48).translate(s.cx, s.cy, zf - 0.1);
  inn.push(solid(back, grey(0.008), false));
  return { outer: merge([out.geometry(), ...on]), inner: merge(inn) };
}

// ---------------------------------------------------------------------------
// X-15: Thiokol (Reaction Motors) XLR99 rocket
// ---------------------------------------------------------------------------

/**
 * From the photos (the X-15 at the National Air and Space Museum dead astern, the XLR99 on display):
 * no flaps and nothing that moves -- the blunt base's black rim, then a flat annular base plate of
 * bare silver aluminium with rings of rivets and a few small fittings, and in the middle the rocket's
 * BELL, its lip marked by a thin copper-red ring, its inside built of hundreds of fine tubes (the
 * regeneratively cooled wall) running in as silver-grey striations to the dark throat.
 *
 * The place here is the bell's: z0 / r0 its throat, z1 / r1 its exit; `plate` the base plate's
 * outer radius and `base` the z of the fuselage's base.
 */
export function nozzleX15(p: NozzlePlace & { plate: number; base: number }): BuiltNozzle {
  const mat = skin('X15', {
    metal: 0.72,
    rough: 0.4,
    len: p.z1 - p.z0,
    streak: 0.12,
    ribs: [5, 0.45],
    ribSpan: [0, 5],
    dots: [{ v0: 10 + p.r1 + 0.03, v1: 10 + p.plate - 0.01, pitch: 0.045, cols: 6, w: (TAU * p.plate) / 48, r: 0.0045, k: -0.55 }],
  });
  // (fixed: closed and open are the same bell)
  return morphing(p, (s) => xlr99Shape(s, p.plate, p.base), mat, [1, 1]);
}

function xlr99Shape(s: NozzleSpec, plate: number, base: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const N = 48, per = dense(4);
  const out = new Shell(s.cx, s.cy, N * per);
  const ring = (r: number, z: number, c: (i: number, f: number) => RGB, v: number) => {
    for (let i = 0; i < N; i++)
      for (let k = 0; k < per; k++) {
        const f = k / per;
        out.at(((i + f) / N) * TAU, r, z, c(i, f), i + f, v, 1);
      }
  };
  const alu = (i: number) => mul([0.42, 0.42, 0.43], 0.92 + 0.16 * hash(Math.floor(i / 6)));
  const copper: RGB = [0.5, 0.2, 0.09];
  const zp = base + 0.003;
  // the base plate, from its edge in to the bell (faces aft)
  for (const r of [plate, lerp(plate, s.r1 * 1.035, 0.5), s.r1 * 1.035]) ring(r, zp, (i) => alu(i), 10 + r);
  // the lip: up the outside of the bell's rim, the copper ring over the top, and in
  ring(s.r1 * 1.03, zp + 0.002, () => grey(0.12), 0);
  ring(s.r1 * 1.025, s.z1 - 0.006, () => copper, 0);
  ring(s.r1 * 1.01, s.z1, () => copper, 0);
  ring(s.r1 * 0.995, s.z1 - 0.004, () => mul(copper, 0.7), 0);
  // the bell's inside: fine tubes running in to the throat, parallel near the exit, flaring hard near the throat
  const D = s.z1 - s.z0;
  const bellR = (t: number) => s.r1 - (s.r1 - s.r0) * Math.pow(t, 1.8);
  const rows = dense(14);
  for (let q = 1; q <= rows; q++) {
    const t = (q / rows) * 0.8;
    const r = bellR(t);
    ring(r, s.z1 - 0.004 - D * t, (i, f) => mul([0.33, 0.33, 0.34], (1 - 0.8 * t) * (0.94 + 0.12 * hash(i * 9 + Math.floor(f * per)))), D * t);
  }
  // deep in: the last of the bell and the throat, in the burner material (it lights up with the rocket)
  const inn = new Shell(s.cx, s.cy, 48, false);
  for (let q = 0; q <= 6; q++) {
    const t = 0.8 + (q / 6) * 0.2;
    const r = bellR(t) * (q === 0 ? 1.002 : 1);
    for (let j = 0; j < 48; j++) inn.at((j / 48) * TAU, r, s.z1 - 0.004 - D * t, grey(0.02 * (1 - (q / 6) * 0.6)));
  }
  // the combustion chamber beyond the throat: dark, and the injector face at its end
  const zF = s.floor ?? s.z0 - 0.3;
  const chamber = lathe(
    [
      [s.r0, s.z0],
      [s.r0 * 1.5, lerp(s.z0, zF, 0.5)],
      [s.r0 * 1.5, zF],
    ],
    32,
    s.cx,
    s.cy,
  );
  const face = new THREE.CircleGeometry(s.r0 * 1.5, 32);
  face.translate(s.cx, s.cy, zF + 0.002);
  return { outer: out.geometry(), inner: merge([inn.geometry(), solid(chamber, grey(0.01), false), solid(face, grey(0.006), false)]) };
}

// ---------------------------------------------------------------------------
// Su-57: Saturn AL-41F1 (izdeliye 117), axisymmetric thrust vectoring
// ---------------------------------------------------------------------------

/**
 * The Su-35S's nozzle is this engine's sister and moves the same way: two rows of plates one behind the other, sixteen broad ones and
 * sixteen seals in each. The overhead photograph of a serial jet (Wikimedia Commons, "Su-57.jpg" in Cyrillic) shows both rows, the front
 * one brown and streaky and as wide as the sleeve ahead of it, the rear one nearly black; a T-50 taking off ("Su57 take off.jpg") shows the
 * pale petals inside. (Not the flat nozzle tried on a few jets from 2024.)
 */
export function nozzleSu57(p: NozzlePlace): BuiltNozzle {
  // (shut, its rear row leans in further: the mouth measured on two photographs in flight whose cameras were worked out, "Su-57.jpg" and
  // N509FZ's "Su-57 054@TYN" on Wikimedia Commons, 0.68 m across the tips; GUESS: the throat behind it)
  const mouth: [number, number] = [0.324, AL_EXIT[1]], joints = {
    out: [AL_OUT[0], AL_OUT[1], [[0.342, 1.231], AL_OUT[2][1]]] as [P2, P2][],
    in: [AL_IN[0], [[0.322, 0.43], AL_IN[1][1]], [[mouth[0], 1.241], AL_IN[2][1]]] as [P2, P2][],
  };
  const mat = skin('SU57', { metal: 0.62, rough: 0.42, len: AL_TIP, streak: 0.2, dots: [
    { v0: 0.15, v1: 0.56, pitch: 0.032, cols: 2, w: 0.125, r: 0.0026, k: -0.25 },
    { v0: 0.64, v1: 1.22, pitch: 0.036, cols: 2, w: 0.125, r: 0.0028, k: -0.25 },
  ] });
  return morphing(p, (s, open) => al41sShape(s, open, 0.5, joints), mat, [mouth[0] / p.r1, mouth[1] / p.r1]);
}

// ---------------------------------------------------------------------------
// Gripen E: General Electric F414G
// ---------------------------------------------------------------------------

/**
 * The Super Hornet's engine family, so built and moved like its nozzle, with this jet's own sizes: the petals, their cut corners, the
 * tabs on their seams, the pale plates and the dark seals behind them measured on "JAS39E Gripen (War Thunder)" by KojfDiscord (Sketchfab,
 * CC BY), which shows it wide open. The colours after photographs of 39-6003 and 39-6012 (Tim Felce and others, 2023): pale heat-bleached
 * metal, brown and black with soot along every seam and in patches halfway back, the last hand's breadth black.
 * GUESS: how far it closes (9.5 degrees, after the parked 39-6012), and that the pipe and the flame holder are the Super Hornet's.
 */
export function nozzleGripen(p: NozzlePlace): BuiltNozzle {
  const mat = skin('GRIPEN', { metal: 0.42, rough: 0.52, len: 0.675, streak: 0.24, bars: [0.16, 0.56, 0.042, 0.004] });
  return morphing(p, (s, open) => f414gShape(s, open), mat, [GP_EXIT[0] / p.r1, GP_EXIT[1] / p.r1]);
}

/** The inner plates' exit (m from the axis), shut and open. */
const GP_EXIT: [number, number] = [0.297, 0.412];
/** An outer petal, open: how far behind its hinge (m), its middle's radius, its two edges across from the middle (the left one runs under the next petal). */
const GP_PETAL: [number, number, number, number][] = [
  [0, 0.4668, 0.119, 0.114], [0.008, 0.4668, 0.124, 0.125], [0.03, 0.4675, 0.124, 0.126], [0.07, 0.4688, 0.124, 0.127], [0.11, 0.47, 0.124, 0.127], [0.15, 0.4706, 0.124, 0.127],
  [0.2, 0.4706, 0.123, 0.127], [0.25, 0.4698, 0.123, 0.127], [0.3, 0.4684, 0.122, 0.126], [0.35, 0.4666, 0.121, 0.126], [0.4, 0.4644, 0.12, 0.125], [0.45, 0.4616, 0.119, 0.124],
  [0.5, 0.4585, 0.118, 0.123], [0.54, 0.4556, 0.117, 0.122], [0.568, 0.4533, 0.116, 0.121], [0.5745, 0.4528, 0.1155, 0.12], [0.577, 0.4526, 0.115, 0.085],
  [0.582, 0.4522, 0.1145, 0.07], [0.605, 0.4502, 0.1135, 0.066], [0.632, 0.448, 0.1125, 0.064], [0.655, 0.446, 0.111, 0.066], [0.667, 0.445, 0.108, 0.064], [0.675, 0.4443, 0.1, 0.057],
];
const GP_HINGE = 0.452, GP_SWING = (9.5 * Math.PI) / 180, GP_TURN = (8 * Math.PI) / 180;

function f414gShape(s: NozzleSpec, open: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const N = 12, out: THREE.BufferGeometry[] = [], inn: THREE.BufferGeometry[] = [], fine = dense(10) >= 10;
  const angle = (i: number) => TAU / 4 - GP_TURN - ((i + 0.5) / N) * TAU;
  const at = (i: number, t: number, r: number, z: number) => {
    const a = angle(i);
    return new THREE.Vector3(s.cx + Math.cos(a) * r + Math.sin(a) * t, s.cy + Math.sin(a) * r - Math.cos(a) * t, s.z0 + z);
  };
  const inward = (i: number) => new THREE.Vector3(-Math.cos(angle(i)), -Math.sin(angle(i)), 0);
  const C = Math.cos(GP_SWING * (1 - open)), S = Math.sin(GP_SWING * (1 - open));
  const swing = (r: number, z: number): P2 => [GP_HINGE + (r - GP_HINGE) * C - z * S, z * C + (r - GP_HINGE) * S];
  const ring = (g: THREE.BufferGeometry[], p: [number, number, RGB][], n = N * 8) => { const b = new Shell(s.cx, s.cy, n); for (const [z, r, c] of p) for (let k = 0; k < n; k++) b.at((k / n) * TAU, r, s.z0 + z, c, 0, 0, 0); g.push(b.geometry()); };

  // the body's end: a thin bright edge, then the dark slot the petals' roots turn in
  ring(out, ([[-0.012, 0.4685, 0.3], [-0.006, 0.4705, 0.34], [-0.0035, 0.4685, 0.26], [-0.0035, 0.461, 0.03], [0.01, 0.459, 0.015], [0.03, 0.4565, 0.012]] as const).map(([z, r, c]) => [z, r, [c, c * 0.96, c * 0.9]]));

  // the petals
  const rows = fine ? GP_PETAL : GP_PETAL.filter((_, q) => q < 2 || q > 14 || q % 3 === 0);
  const across = fine ? [0, 0.06, 0.13, 0.22, 0.34, 0.47, 0.6, 0.72, 0.82, 0.9, 0.955, 0.965, 1] : [0, 0.12, 0.35, 0.6, 0.82, 0.955, 0.965, 1];
  const T = rows.map(([z, , l, r]) => across.map((f) => Math.min(r, Math.max(-l, lerp(-lerp(0.124, 0.115, clamp01(z / 0.675)), lerp(0.127, 0.119, clamp01((z - 0.2) / 0.475)), f)))));
  const folded = (q: number, j: number) => rows[q][0] < 0.576 && rows[q][3] - T[q][j] < 0.0062;
  const face = (q: number, j: number) => {
    const r = rows[q][1], t = T[q][j], e = clamp01(t / 0.125), w = clamp01(-t / 0.115);
    return Math.sqrt(r * r - t * t) + 0.005 * e * e - (0.0045 + 0.0035 * (1 - open)) * w * w + (folded(q, j) ? 0.0018 : 0);
  };
  // (soot: how much is left of the metal's own colour, by where on the petal; ragged like the photographs)
  const blot = (i: number, t: number, z: number) => { const h = (a: number, b: number) => hash(i * 13.7 + a * 3.1 + b * 7.9), u = z / 0.045, k = Math.floor(u), f = u - k, g = f * f * (3 - 2 * f); return lerp(h(k, t > 0 ? 1 : 2), h(k + 1, t > 0 ? 1 : 2), g); };
  for (let i = 0; i < N; i++) {
    const tone = 0.86 + 0.24 * hash(i * 3.7 + 5), metal = mix([0.5, 0.478, 0.44], [0.41, 0.375, 0.325], hash(i * 1.9 + 2));
    out.push(
      slab(
        rows.map(([z], q) => across.map((_, j) => {
          const [r, b] = swing(face(q, j), z);
          return at(i, T[q][j], r, b);
        })),
        inward(i),
        0.0034,
        (q, j, f) => {
          if (f === 'back') return grey(0.02);
          if (f === 'edge') return j === across.length - 1 || q === rows.length - 1 ? [0.2, 0.18, 0.155] : [0.07, 0.062, 0.055];
          const [z] = rows[q], t = T[q][j], b = blot(i, t, z), side = Math.min(t + rows[q][2], (rows[q][3] > 0.1 ? rows[q][3] : 0.12) - t);
          const seam = 1 - 0.78 * (1 - sst(0.002, 0.018 + 0.05 * b, side)), half = 1 - 0.45 * b * Math.exp(-(((z - 0.3) / 0.05) ** 2)) * (0.4 + 0.6 * (1 - sst(0.02, 0.09, side)));
          const root = 0.55 + 0.45 * sst(0, 0.075, z), tip = 1 - 0.82 * sst(0.53 - 0.06 * b, 0.635, z);
          return mul(mix([0.2, 0.14, 0.09], metal, clamp01(seam * half * 0.7 + 0.3)), tone * seam * half * root * tip * (folded(q, j) ? 1.15 : 1));
        },
        (q, j) => [i + 0.5 + T[q][j] / 0.27, rows[q][0]],
      ),
    );
    // two small pale tabs over each seam, and the link across the back of the petal's tip
    const a = angle(i), on = (t: number, r: number, z: number, w: number, h: number, l: number, c: RGB) => { const [rr, zz] = swing(r, z), g = new THREE.BoxGeometry(w, h, l); g.rotateX(-GP_SWING * (1 - open)); g.rotateZ((-t / rr) * 1.2); g.translate(t, rr, zz + s.z0); g.rotateZ(a - Math.PI / 2); g.translate(s.cx, s.cy, 0); out.push(solid(g, c)); };
    for (const [z, l] of [[0.285, 0.013], [0.533, 0.016]]) { const r = GP_PETAL.reduce((p, c) => (Math.abs(c[0] - z) < Math.abs(p[0] - z) ? c : p))[1]; on(0.121, Math.sqrt(r * r - 0.121 * 0.121) + 0.0068, z, 0.024, 0.0045, l, [0.4, 0.385, 0.35]); }
    on(0, 0.432, 0.667, 0.13, 0.004, 0.007, [0.12, 0.108, 0.09]);
    if (fine) for (const t of [-0.06, -0.022, 0.02, 0.06]) on(t, 0.4325, 0.668, 0.011, 0.011, 0.007, [0.17, 0.15, 0.125]);
  }

  // the dark skin just under the petals: what shows in their joints, past the cut corners and in the rim
  const under = GP_PETAL.filter(([z]) => z <= 0.65).map(([z, r, l]) => {
    const [a, b] = swing(r, z), [e] = swing(Math.sqrt(r * r - l * l) - 0.008, z);
    return { r: Math.min(a, Math.hypot(e, l)) - 0.0068, z: b };
  }), black = grey(0.014);
  ring(out, [{ r: 0.453, z: -0.05 }, { r: 0.456, z: -0.01 }, ...under.slice(2), ...under.slice(2).reverse().map((u) => ({ r: u.r - 0.0012, z: u.z })), { r: 0.45, z: -0.05 }, { r: 0.4, z: -0.05 }].map((u) => [u.z, u.r, black] as [number, number, RGB]));

  // the plates that hold the gas, nearly level when open: twelve pale ones, twelve dark seals behind their gaps
  const plateAt = (z: number) => lerp(0.4035, 0.412, clamp01((z - 0.13) / 0.2)), sealAt = (z: number) => plateAt(z) + 0.0115;
  const across5 = (i: number, r: number, z: number, w: number) => [1, 0.5, 0, -0.5, -1].map((f) => at(i, f * w, r, z));
  const plates: [number, number][] = [[0.13, 0.063], [0.138, 0.064], [0.2, 0.064], [0.28, 0.064], [0.36, 0.064], [0.44, 0.064], [0.52, 0.064], [0.6, 0.064], [0.645, 0.064], [0.655, 0.061], [0.66, 0.055]];
  const seals: number[] = [0.13, 0.2, 0.3, 0.4, 0.5, 0.6, 0.65];
  for (let i = 0; i < N; i++) {
    inn.push(slab(seals.map((z) => { const [r, b] = swing(sealAt(z), z); return across5(i, r, b, 0.066); }), inward(i).negate(), 0.0035, (q, _j, f) => (f === 'back' ? grey(0.012) : mul([0.075, 0.072, 0.068], 0.55 + 0.45 * (seals[q] / 0.65)))));
    const m = i + 0.5, tone = 0.86 + 0.26 * hash(i * 5.1 + 3);
    inn.push(
      slab(
        plates.map(([z, w]) => { const [r, b] = swing(plateAt(z), z); return across5(m, r, b, w); }),
        inward(m).negate(),
        0.0052,
        (q, j, f) => {
          if (f === 'edge') return q >= 8 ? [0.19, 0.175, 0.15] : [0.09, 0.085, 0.078];
          if (f === 'back') return grey(0.012);
          const z = plates[q][0], b = blot(i + 40, j - 2, z * 0.7);
          return mul(mix([0.12, 0.108, 0.088], [0.37, 0.345, 0.285], sst(0.12, 0.3, z) * (1 - 0.4 * b)), tone * (j === 0 || j === 4 ? 0.72 : 1) * (1 - 0.35 * sst(0.56, 0.66, z)));
        },
      ),
    );
    // (each has two pairs of small dark pits)
    if (fine) for (const [z0, t0] of [[0.33, -0.012], [0.35, 0.004], [0.52, -0.01], [0.54, 0.006]]) {
      const pos: number[] = [], w = inward(m), pit = (k: number) => { const [r, b] = swing(plateAt(z0), z0 + Math.sin((k / 8) * TAU) * 0.008); return at(m, t0 + Math.cos((k / 8) * TAU) * 0.0045, r, b).addScaledVector(w, 0.0012); };
      for (let k = 1; k < 7; k++) for (const v of [pit(0), pit(k + 1), pit(k)]) pos.push(v.x, v.y, v.z);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      inn.push(solid(g, [0.07, 0.06, 0.048], false));
    }
    // the light metal round the back and the edges of its end: past the petals' cut corners nothing lit shows
    out.push(slab([[0.59, 0.065], [0.6455, 0.065], [0.6555, 0.062], [0.6606, 0.056]].map(([z, w]) => { const [r, b] = swing(plateAt(z) + 0.0058, z); return across5(m, r, b, w).reverse(); }), inward(m), 0.0044, () => [0.11, 0.1, 0.086], () => [0, 0]));
    // the flaps ahead of them, from the pipe's end down to the plates' and the seals' front edges
    for (const [k, r0, w1, seal] of [[i, 0.402, 0.066, true], [m, 0.398, 0.0635, false]] as [number, number, number, boolean][]) {
      const [r1, z1] = swing((seal ? sealAt : plateAt)(0.135) + 0.0005, 0.135);
      inn.push(slab([0, 0.5, 1].map((u) => across5(k, lerp(r0, r1, u), lerp(-0.055, z1, u), lerp(0.105, w1, u))), inward(k).negate(), 0.004, (q, _j, f) => (f === 'back' ? grey(0.012) : mul([0.06, 0.056, 0.052], (seal ? 0.7 : 1) * (0.55 + 0.25 * q)))));
    }
  }
  // behind them all a dark skin: the lit plates' backs must not shine out through the rim
  ring(out, [-0.055, 0.1, 0.13, 0.25, 0.4, 0.52, 0.6, 0.645].map((z) => {
    const [r, b] = z < 0 ? [0.417, z] : swing(sealAt(Math.max(z, 0.13)) + (z === 0.1 ? 0.018 : 0.0065), z);
    return [b, (r / Math.cos(TAU / N / 4)) * 1.004, grey(0.013)] as [number, number, RGB];
  }));

  // the pipe with the flame holder and the turbine's cone: the family's, as wide as this jet's
  const pipe: THREE.BufferGeometry[] = [];
  f414Pipe(s, fine, pipe);
  const wide = new THREE.Matrix4().makeTranslation(s.cx, s.cy, s.z0).multiply(new THREE.Matrix4().makeScale(1.19, 1.19, 0.86)).multiply(new THREE.Matrix4().makeTranslation(-s.cx, -s.cy, -s.z0));
  for (const g of pipe) inn.push(g.applyMatrix4(wide));
  return { outer: merge(out), inner: merge(inn) };
}

// ---------------------------------------------------------------------------
// J-20A: Shenyang WS-10C with the saw-toothed petals
// ---------------------------------------------------------------------------

/**
 * From photographs of jets with this engine (61622 at Zhuhai in 2026; one overhead with its burners lit; one with its gear down at Changchun in
 * 2025), and from the parts of a kit of it: out of the body's saw-toothed sleeve come twenty petals in two pieces, a short front one of bare,
 * browned metal and a long dark one that laps out from under its toothed edge. Each petal has a fold down its middle, rows of fasteners, pale
 * edges, and ends in a point. Inside them, a hand's breadth in, a second ring of twenty pale, sooty tiles; ahead of these the flaps that close
 * the throat, a ribbed pipe, and a flame holder of radial gutters round the turbine's cone.
 * GUESS: how far the petals close; the throat; how deep the flame holder stands.
 */
export function nozzleJ20A(p: NozzlePlace): BuiltNozzle {
  const mat = skin('J20A', { metal: 0.4, rough: 0.5, len: p.z1 - p.z0, streak: 0.3, dots: [{ v0: 0.3, v1: 0.94, pitch: 0.155, cols: 2, w: 0.165, r: 0.0052, k: 0.3 }, { v0: 0.15, v1: 0.25, pitch: 0.055, cols: 3, w: 0.17, r: 0.0036, k: -0.55 }] });
  return morphing(p, (s, open) => ws10Shape(s, open), mat, [WS_TIP[0] / p.r1, WS_TIP[1] / p.r1]);
}

/** the petals' points (m from the axis), shut and open; how many; the points across one of them, close together at its pale edges */
const WS_TIP: P2 = [0.405, 0.515], WS_N = 20, WS_ACROSS = [0, 0.025, 0.05, 0.17, 0.33, 0.5, 0.67, 0.83, 0.95, 0.975] as const;

function ws10Shape(s: NozzleSpec, open: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0, tip = lerp(WS_TIP[0], WS_TIP[1], open), at = dense(10) >= 10 ? WS_ACROSS : [0, 0.05, 0.27, 0.5, 0.73, 0.95], per = at.length, out = new Shell(s.cx, s.cy, WS_N * per), ridge = (f: number) => 1 - Math.abs(2 * f - 1);
  type Row = { z: number; r: number; fold?: number; saw?: number; w?: number; c: (f: number, i: number) => RGB };
  /** a ring of points: `fold` stands the petals' middles out, `saw` lets their edges stay back behind them (both in m) */
  const ring = (sh: Shell, { z, r, fold = 0, saw = 0, w = 1, c }: Row, turn = 0) => { for (let i = 0; i < WS_N; i++) for (let k = 0; k < per; k++) { const f = at[k]; sh.at(((i + f + turn) / WS_N) * TAU, r * plate(f, WS_N, 0.7) + fold * ridge(f), s.z0 + z - saw * (1 - ridge(f)), c(f, i), i + f, z, w); } };

  // the short front pieces: bare metal, browned and streaked
  const J = 0.27, rj = lerp(0.545, 0.553, open), tan = (f: number, i: number) => mul(mix([0.3, 0.282, 0.258], [0.235, 0.212, 0.186], hash(i + 3)), f < 0.03 || f > 0.96 ? 0.45 : 0.92 + 0.16 * hash(i * 3.1 + 1)), dark = () => grey(0.02);
  ring(out, { z: 0, r: s.r0 + 0.01, c: dark });
  for (const [z, k] of [[0.004, 0.3], [0.1, 0.4], [0.15, 0.8], [0.2, 1], [0.25, 1], [J, 0.9]]) ring(out, { z, r: lerp(s.r0 - 0.006, rj, z / J), fold: 0.006 * (z / J), saw: 0.032 * clamp01((z - 0.1) / 0.17), c: (f, i) => mul(tan(f, i), k) });
  ring(out, { z: J, r: rj - 0.004, fold: 0.006, saw: 0.032, c: dark });
  ring(out, { z: J - 0.004, r: rj - 0.009, fold: 0.006, saw: 0.032, c: dark });
  // the long rear ones
  const r1 = (u: number) => lerp(rj - 0.008, tip, 0.72 * u + 0.28 * u * u), SAW = 0.085, tone = (f: number, i: number, u: number): RGB => (f < 0.04 || f > 0.97 ? mul([0.3, 0.29, 0.272], 1 - 0.55 * u * hash(i + 9)) : mul(mix([0.07, 0.07, 0.075], [0.052, 0.049, 0.047], hash(i * 1.7 + 5)), (0.9 + 0.25 * hash(i + 41)) * (1 - 0.3 * sst(0.8, 1, u))));
  for (const u of [0, 0.03, 0.12, 0.25, 0.4, 0.55, 0.7, 0.8, 0.88, 0.94, 1]) ring(out, { z: lerp(J, L, u), r: r1(u), fold: 0.006 + 0.009 * sst(0, 0.3, u), saw: lerp(0.032, SAW, clamp01((u - 0.6) / 0.4)), c: (f, i) => tone(f, i, u) });
  // their thin ends, and back in along their inner sides
  const sooty = (k: number) => (f: number): RGB => mul([0.05, 0.046, 0.043], k * (f < 0.04 || f > 0.96 ? 0.4 : 1));
  for (const [dz, dr, k, fold] of [[0.0015, -0.003, 3.2, 0.015], [-0.001, -0.0065, 1.6, 0.015], [-0.05, -0.012, 0.7, 0.012], [-0.16, -0.026, 0.4, 0.004]]) ring(out, { z: L + dz, r: r1(1 + dz / (L - J)) + dr, fold, saw: SAW * clamp01(1 + dz / 0.3), w: 0, c: sooty(k) });

  const rt = tip - 0.046;
  ring(out, { z: L - 0.3, r: rt + 0.002, w: 0, c: sooty(0.2) });

  // the pale tiles: they start a hand's breadth in and lean in towards the throat; between them their dark joints
  const inn = new Shell(s.cx, s.cy, WS_N * per, false), rh = lerp(0.3, 0.418, open), T0 = L - 0.075, T1 = L - 0.5;
  const tile = (u: number) => (f: number, i: number): RGB => { const d = f < 0.03 || f > 0.96, b = 0.75 + 0.5 * hash(i * 2.3 + Math.floor(u * 5) * 7.7); return mul(mix([0.315, 0.268, 0.232], [0.075, 0.063, 0.055], sst(0.05, 0.95, u + 0.25 * (b - 1))), (d ? 0.28 : 1) * b); };
  ring(inn, { z: T0 - 0.3, r: rt + 0.012, c: dark }, 0.5);
  ring(inn, { z: T0 - 0.002, r: rt + 0.005, saw: 0.03, c: () => [0.1, 0.085, 0.074] }, 0.5);
  for (const u of [0, 0.04, 0.2, 0.4, 0.6, 0.8, 1]) ring(inn, { z: lerp(T0, T1, u), r: lerp(rt, rh, 0.45 * u + 0.55 * u * u), fold: -0.004, saw: 0.03 * clamp01(1 - u / 0.3), c: tile(u) }, 0.5);
  // the flaps that close the throat, and the pipe's end
  const pipe = 0.462;
  for (const u of [0.02, 0.35, 0.7, 1]) ring(inn, { z: T1 - 0.26 * u, r: lerp(rh, pipe, 1 - (1 - u) ** 1.6), fold: -0.006 * (1 - u), c: (f, i) => mul([0.05, 0.043, 0.039], (f < 0.03 || f > 0.96 ? 0.5 : 1) * (0.85 + 0.3 * hash(i + 17)) * (1 - 0.35 * u)) }, 0.5);
  const can = burnerCan(s, pipe, s.z0 + T1 - 0.262, { spokes: 20, spokeR: 0.93, rings: [0.42, 0.72], liner: dense(9), cone: 0.03, coneSize: 0.3, holderAt: 0.17 });
  return { outer: out.geometry(), inner: merge([inn.geometry(), ...can]) };
}

// ---------------------------------------------------------------------------
// F-35A: Pratt & Whitney F135-PW-100, the low-observable axisymmetric nozzle
// ---------------------------------------------------------------------------

/**
 * Measured on the player's 3D model of the jet and compared with photos of the engine running: fifteen wide petals of a
 * dull brown-grey coated metal, each with four teeth at its front edge that reach between the teeth of the body's end,
 * a faint ridge down its middle and a pointed tip; under every tip a bright bare-metal piece that reaches further back; inside, thirty
 * pale stained tiles, narrow ones in line with the petals and wide ones between them, full of cooling holes toward the exit; in front
 * of the throat a ring of blued grey plates, then the ribbed pipe with its seven long and seven short flame-holder arms round a black dome.
 * GUESS: how far it closes (9.5 degrees at the petals; the model shows it open, a photo of the engine on its stand half shut, the petals lapping).
 */
export function nozzleF135(p: NozzlePlace): BuiltNozzle {
  const mat = skin('F135', { metal: 0.42, rough: 0.5, len: 0.66, streak: 0.16 });
  return morphing(p, (s, open) => f135Shape(s, open), mat, [0.375 / p.r1, 0.478 / p.r1]);
}

/** A petal along its middle: metres behind the tips of its front teeth, and its radius, open. */
const F135_PETAL: [number, number][] = [[0, 0.7], [0.0725, 0.683], [0.177, 0.654], [0.255, 0.631], [0.353, 0.605], [0.45, 0.578], [0.547, 0.551], [0.6625, 0.519], [0.74, 0.4975]];

function f135Shape(s: NozzleSpec, open: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const N = 15, out: THREE.BufferGeometry[] = [], inn: THREE.BufferGeometry[] = [], fine = dense(10) >= 10, seg = fine ? N * 6 : N * 3;
  const angle = (i: number) => -TAU / 4 - (i / N) * TAU;
  /** `t` across, `r` out, `z` behind the root, turned to petal i (0 at the bottom; i + 0.5: the joint after it) */
  const at = (i: number, t: number, r: number, z: number) => { const a = angle(i); return new THREE.Vector3(s.cx + Math.cos(a) * r + Math.sin(a) * t, s.cy + Math.sin(a) * r - Math.cos(a) * t, s.z0 + z); };
  const inward = (i: number) => new THREE.Vector3(-Math.cos(angle(i)), -Math.sin(angle(i)), 0);
  const turner = (hr: number, hz: number, deg: number) => {
    const C = Math.cos((deg * Math.PI * (1 - open)) / 180), S = Math.sin((deg * Math.PI * (1 - open)) / 180);
    return (r: number, z: number): P2 => [hr + (r - hr) * C - (z - hz) * S, hz + (z - hz) * C + (r - hr) * S];
  };
  const swing = turner(0.688, 0.06, 9.5), throat = turner(0.522, -0.285, 21.5);
  const rAt = (z: number) => { let k = 1; while (k < F135_PETAL.length - 1 && F135_PETAL[k][0] < z) k++; const [z0, r0] = F135_PETAL[k - 1], [z1, r1] = F135_PETAL[k]; return r0 + ((r1 - r0) * (z - z0)) / (z1 - z0); };

  // the dark ring the petals hang on, behind the body's teeth, and the wall in to the pipe
  const ring = new Shell(s.cx, s.cy, seg);
  for (const [z, r, c] of [[-0.13, 0.683, [0.02, 0.017, 0.015]], [0.0, 0.678, [0.026, 0.021, 0.018]], [0.09, 0.662, [0.022, 0.018, 0.015]], [0.09, 0.64, grey(0.006)], [-0.05, 0.62, grey(0.006)], [-0.1, 0.52, grey(0.006)]] as [number, number, RGB][]) for (let k = 0; k < seg; k++) ring.at((k / seg) * TAU, r, s.z0 + z, c, 0, 0, 0);
  out.push(ring.geometry());

  // --- the petals
  const across = fine ? [-1, -0.94, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 0.94, 1] : [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1], along = fine ? [0, 0.06, 0.13, 0.22, 0.34, 0.46, 0.58, 0.7, 0.82, 0.93, 1] : [0, 0.1, 0.25, 0.5, 0.75, 1];
  const front = (f: number) => { const u = Math.abs(f) * 4; return 0.0725 * Math.abs(1 - (u % 2)); }, back = (f: number) => 0.6625 - 0.0925 * Math.abs(f);
  const half = (z: number) => lerp(0.1425, 0.104, clamp01((z - 0.03) / 0.57));
  /** the outside of petal and bright piece: round at the root, two flats and a ridge at the tip; its right side rides over the next one */
  const crown = (z: number, t: number) => { const r = rAt(z), w = sst(0.1, 0.6, z), h = half(z); return lerp(Math.sqrt(r * r - t * t), r - (0.017 * Math.abs(t)) / h, w) + 0.0035 * clamp01(t / h) - 0.0035 * clamp01(-t / h); };
  for (let i = 0; i < N; i++) {
    const tone = 0.84 + 0.3 * hash(i * 3.7 + 1.3), warm = hash(i * 1.9 + 0.4), metal = mix([0.125, 0.094, 0.077], [0.098, 0.083, 0.075], warm);
    out.push(
      slab(
        along.map((q) => across.map((f) => { const z = lerp(front(f), back(f), q), t = f * half(z), [a, b] = swing(crown(z, t), z); return at(i, t, a, b); })),
        inward(i),
        0.0055,
        (q, j, face) => {
          if (face === 'back') return grey(0.01);
          if (face === 'edge') return mul(metal, 0.55);
          const u = across[j], e = sst(0.93, 1, Math.abs(u));
          return mul(metal, tone * (1 - 0.55 * e) * (1 - 0.3 * sst(0.8, 1, along[q])) * (u > 0 ? 1.06 : 0.97) * (1 - 0.25 * (1 - sst(0, 0.1, along[q]))));
        },
        (q, j) => [i + 0.5 + across[j] / 2, along[q] * 0.66],
      ),
    );
    // a row of small bolts along one edge, and dark smears by them
    if (fine) for (const z of [0.22, 0.29, 0.35, 0.42, 0.49]) { const t = half(z) * 0.86, [a, b] = swing(crown(z, t), z), q = at(i, t, a, b), g = new THREE.CylinderGeometry(0.0055, 0.0055, 0.003, 6).rotateX(Math.PI / 2).lookAt(inward(i).negate()).translate(q.x, q.y, q.z); g.deleteAttribute('normal'); g.computeVertexNormals(); out.push(solid(g, mul(metal, 0.4))); }

    // a dark strip behind the joint with the next petal
    out.push(slab([0.09, 0.35, 0.56, 0.645].map((z) => [-1, 0, 1].map((f) => { const [a, b] = swing(rAt(z) - 0.0085 - (z > 0.5 ? 0.0015 : 0), z); return at(i + 0.5, f * 0.026, a, b); })), inward(i + 0.5), 0.002, () => grey(0.012), () => [0, 0]));

    // the bright piece under the tip: along the point, to a longer point of its own; one side is stepped where the next piece passes
    const F = [-0.94, -0.45, 0, 0.45, 0.8, 0.82, 1.0], end = [0.654, 0.691, 0.7275, 0.691, 0.664, 0.636, 0.63], Q = [0, 0.5, 1];
    out.push(
      slab(
        Q.map((q) => F.map((f, j) => { const z = lerp(0.47, end[j], q), t = f * 0.094, d = 0.0075 + 0.007 * sst(0.55, 0.735, z), [a, b] = swing(crown(Math.min(z, 0.735), t) - d, z); return at(i, t, a, b); })),
        inward(i),
        0.004,
        (q, j, face) => (face === 'back' ? [0.1, 0.1, 0.1] : face === 'edge' ? [0.42, 0.44, 0.44] : mul([0.36, 0.385, 0.385], (0.8 + 0.4 * hash(i * 2.3 + j * 0.7)) * (q === 0 ? 0.3 : 1))),
        () => [0, 0],
      ),
    );
  }

  // --- the tiles inside: from the throat back to the exit; every second one narrow, over the edges of the wide ones, which are bent inward along their middle
  const [tr, tz] = throat(0.485, -0.02), [er, ez] = swing(0.478, 0.7275);
  const tile = (i: number, w: number, wide: boolean) => {
    const f5 = wide ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1], qs = fine ? [0, 0.12, 0.3, 0.5, 0.7, 0.86, 1] : [0, 0.5, 1], tone = 0.88 + 0.26 * hash(i * 4.1 + 2), lift = wide ? 0.0045 : 0;
    const p = (q: number, f: number, up = 0) => {
      const cut = (wide ? 0.062 * (1 - Math.abs(f)) + 0.02 : 0.02 * Math.abs(f)) * q * q, t = f * w, r = lerp(tr, er, q) + lift - (wide ? 0.004 * (1 - Math.abs(f)) * sst(0.3, 1, q) : 0);
      return at(i, t, Math.sqrt(r * r - t * t) - up, lerp(tz, ez, q) - cut);
    };
    const col = (q: number, f: number): RGB => mul(mix([0.115, 0.11, 0.105], [0.25, 0.222, 0.202], sst(0, 0.35, q)), tone * (Math.abs(f) > 0.95 ? 0.6 : 1) * (0.9 + 0.2 * hash(i * 7 + Math.round(q * 6))));
    inn.push(slab(qs.map((q) => [...f5].reverse().map((f) => p(q, f))), inward(i).negate(), 0.003, (q, j, face) => (face === 'back' ? grey(0.012) : col(qs[q], f5[f5.length - 1 - j]))));
    // the cooling holes: in arches on the wide ones, in straight rows on the narrow ones
    if (!fine) return;
    const pos: number[] = [], cols = wide ? 11 : 6, rows = wide ? 15 : 11;
    for (let a = 0; a < rows; a++) for (let b = 0; b < cols; b++) {
      const f = ((b + 0.5) / cols) * 2 - 1, q = 0.97 - a * 0.031 - (wide ? 0.05 * f * f : 0);
      if (wide && a === rows - 1 && Math.abs(f) > 0.6) continue;
      const g = f * (wide ? 0.86 : 0.8), du = 0.0021 / w, dq = 0.0042, c = [p(q - dq, g, 0.0012), p(q, g + du, 0.0012), p(q + dq, g, 0.0012), p(q, g - du, 0.0012)];
      for (const k of [0, 1, 2, 0, 2, 3]) pos.push(c[k].x, c[k].y, c[k].z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    inn.push(solid(g, [0.026, 0.024, 0.022], false));
  };
  // (in front of the throat, the plates that carry them, blued and stained)
  const plate = (i: number, w0: number, w1: number, up: number, k: number) => {
    const qs = fine ? [0, 0.12, 0.5, 0.85, 1] : [0, 0.5, 1], f3 = [1, 0, -1], c: RGB = mix([0.062, 0.064, 0.068], [0.088, 0.083, 0.077], hash(i * 3.3));
    inn.push(slab(qs.map((q) => f3.map((f) => { const t = f * lerp(w0, w1, q), [a, b] = throat(lerp(0.522, 0.485, q), lerp(-0.285, -0.015, q)); return at(i, t, Math.sqrt(a * a - t * t) + up, b); })), inward(i).negate(), 0.003, (q, j, face) => (face === 'back' ? grey(0.01) : mul(c, k * (qs[q] === 0 || qs[q] === 1 ? 0.35 : 0.85 + 0.4 * hash(i * 5 + q * 2 + j))))));
  };
  for (let i = 0; i < N; i++) {
    tile(i, 0.04, false);
    tile(i + 0.5, 0.0635, true);
    plate(i, 0.048, 0.042, 0, 1);
    plate(i + 0.5, 0.08, 0.071, 0.005, 0.85);
  }

  // --- the pipe, ribbed all the way
  const tube = new Shell(s.cx, s.cy, seg, false), pipe: [number, number, RGB][] = [[-0.275, 0.528, grey(0.012)], [-0.29, 0.507, [0.05, 0.05, 0.05]]], END = -1.17, steps = fine ? 26 : 9;
  for (let k = 0; k < steps; k++) { const z = lerp(-0.3, END, k / steps), l = (-0.3 - END) / steps, c = 0.032 * (0.4 + 0.6 * sst(END, -0.3, z)); pipe.push([z, 0.5085, grey(c * 0.45)], [z - l * 0.5, 0.504, [c * 1.35, c * 1.35, c * 1.32]]); }
  pipe.push([END, 0.509, grey(0.008)]);
  for (const [z, r, c] of pipe) for (let k = 0; k < seg; k++) tube.at((k / seg) * TAU, r, s.z0 + z, c);
  inn.push(tube.geometry());

  // --- the flame holder: seven long arms from a seven-sided ring, seven short ones between, and the black dome of the turbine's end.
  // Behind them thick, curved, overlapping vanes hide the turbine, as published of this engine ("thick, curved vanes").
  // GUESS: their number and sweep (no photograph up this pipe is public; the real jets wear a cover on the ground)
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const ZH = s.z0 - 1.13, IRON: RGB = [0.054, 0.05, 0.046], turned = (p: P2[], c: RGB) => inn.push(solid(lathe(p, seg, s.cx, s.cy), c, false));
  turned([[0.511, ZH - 0.02], [0.5, ZH - 0.09], [0.4, ZH - 0.16], [0.258, ZH - 0.2], [0.234, ZH - 0.2], [0.23, ZH - 0.235]], grey(0.012));
  for (let k = 0; k < 14; k++) {
    const m = 0.85 + 0.3 * hash(k * 2.7), sweep = (u: number): [number, number, number, number] => { const r = lerp(0.15, 0.5, u); return [r, r * 0.4, 0.01 + 0.055 * (1 - u), 0.34 * (1 - u) ** 1.4]; };
    // (each a broad blade, its forward half in the shadow of the next)
    inn.push(vane(s, TAU / 4 + ((k + 0.5) / 14) * TAU, ZH - 0.075 - 0.0008 * (k % 2), 0.03, (fine ? [0, 0.2, 0.4, 0.6, 0.8, 1] : [0, 0.5, 1]).map(sweep), (q) => mul([0.027, 0.0267, 0.027], m * (0.75 + 0.07 * q))));
    inn.push(vane(s, TAU / 4 + ((k + 0.5) / 14) * TAU + 0.185, ZH - 0.0695, 0.012, (fine ? [0.04, 0.2, 0.4, 0.6, 0.8, 0.98] : [0.04, 0.5, 0.98]).map((u) => { const [r, w, dz, tw] = sweep(u); return [r, w * 0.075, dz, tw]; }), mul([0.06, 0.057, 0.054], m)));
  }
  // (the ring round the wall the arms are bolted to)
  turned([[0.5085, ZH - 0.05], [0.5075, ZH + 0.018], [0.502, ZH + 0.024], [0.492, ZH + 0.022], [0.488, ZH + 0.012], [0.488, ZH - 0.05]], [0.05, 0.047, 0.043]);
  if (fine) for (let k = 0; k < 42; k++) inn.push(boxAt(s, ((k + 0.5) / 42) * TAU, 0.493, ZH + 0.0225, 0.009, 0.0065, 0.004, k % 3 ? [0.075, 0.07, 0.064] : [0.13, 0.122, 0.11], false));
  for (let k = 0; k < 7; k++) {
    const a = TAU / 4 + (k / 7) * TAU, b = a + TAU / 14, r = 0.176 * Math.cos(TAU / 14), m = 0.85 + 0.3 * hash(k * 3.9);
    inn.push(vane(s, a, ZH + 0.025, 0.055, [[0.168, 0.034], [0.22, 0.027], [0.42, 0.026], [0.47, 0.034], [0.494, 0.05]], (q) => mul(IRON, m * (q > 2 ? 1.25 : 1))));
    inn.push(vane(s, b, ZH - 0.005, 0.055, [[0.262, 0.014], [0.29, 0.024], [0.44, 0.024], [0.494, 0.042]], (q) => mul(IRON, 0.85 * m * (q > 2 ? 1.25 : 1))));
    inn.push(boxAt(s, b, r - 0.004, ZH, 0.156, 0.009, 0.045, IRON, false));
    // (the fuel slots down the middle of the long arms, a bright bolt at each foot)
    if (fine) { inn.push(vane(s, a, ZH + 0.0262, 0.001, [[0.23, 0.007], [0.44, 0.007]], grey(0.012))); for (const [g, z] of [[a, 0.025], [b, -0.005]]) inn.push(boxAt(s, g, 0.474, ZH + z, 0.012, 0.012, 0.005, [0.14, 0.132, 0.12], false)); }
  }
  turned([[0.155, ZH - 0.2], [0.1585, ZH + 0.07], [0.154, ZH + 0.09], [0.142, ZH + 0.105], [0.11, ZH + 0.125], [0.06, ZH + 0.138], [0.001, ZH + 0.142]], [0.028, 0.0285, 0.029]);
  if (fine) { turned([[0.1585, ZH + 0.052], [0.1615, ZH + 0.058], [0.1585, ZH + 0.064]], [0.06, 0.057, 0.052]); turned([[0.019, ZH + 0.1412], [0.018, ZH + 0.146], [0.0001, ZH + 0.1465]], [0.075, 0.073, 0.07]); }
  const disc = new THREE.CircleGeometry(0.51, seg);
  disc.translate(s.cx, s.cy, ZH - 0.24);
  inn.push(solid(disc, grey(0.006), false));
  return { outer: merge(out), inner: merge(inn) };
}
