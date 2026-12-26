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

function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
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
 * closed, every part): a black ribbed ring with a plain lip; twelve wide petals of dark bronzed metal, each a
 * stiff, gently curved plate that laps over its neighbour and is cut in at both corners of its tip, hinged at the ring
 * and swinging 15 degrees; behind the cut corners the ribbed backs of the seals; inside, twenty-four tiles, plain tan
 * ones and heat-stained ones by turns, which stay level and slide straight in and out (the plain ones going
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
  const N = 12;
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

  // the tiles and their carriers: i even, plain, in line with the petals; odd, stained, between them
  const rT = lerp(0.308, 0.503, open), zT = lerp(0.27, 0.295, open);
  const HW = 0.068, arc = (t: number, r: number) => r - (t * t) / 2 / 0.5;
  for (let k = 0; k < N * 2; k++) {
    const i = k / 2, plain = k % 2 === 0, off = plain ? 0.005 : 0;
    const row = (r: number, z: number) => [1, 0.5, 0, -0.5, -1].map((f) => at(i, f * HW, arc(f * HW, r) + off, z));
    const outward = inward(i).negate();
    // (the faces look inward: the grid runs right to left, its back outside)
    const L = 0.66, rows = 8;
    inn.push(
      slab(
        Array.from({ length: rows + 1 }, (_, q) => row(rT, zT + (L * q) / rows)),
        outward,
        0.005,
        (q, j, face) => {
          if (face !== 'top') return grey(0.05);
          const lip = q === rows ? 0.75 : 1, deep = 0.35 + 0.65 * (q / rows);
          if (plain) return mul([0.4, 0.31, 0.175], lip * deep * (0.9 + 0.2 * hash(k + q * 3.1)));
          // brown, black and tan blotches, in bands across
          const b = hash(k * 5.3 + q * 17.7 + j * 2.9), w = q % 2 ? 0.6 : 1;
          return mul(b > 0.62 ? [0.33, 0.25, 0.15] : b > 0.3 ? [0.17, 0.125, 0.08] : [0.07, 0.055, 0.042], lip * deep * w * (j === 0 || j === 4 ? 0.5 : 1));
        },
      ),
    );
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

  // the pipe, dark and smooth, and at its end the flame holder: a pierced flange, two rings joined by twenty
  // looped gutters, a slotted collar and the turbine's domed cone
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const zF = (s.floor ?? s.z0 - 1.3) - s.z0;
  const turned = (prof: P2[], c: number, seg = 48) => inn.push(solid(lathe(prof.map(([r, z]) => [r, s.z0 + z] as P2), seg, s.cx, s.cy), [c, c * 0.95, c * 0.9], false));
  turned([[0.516, -0.24], [0.504, -0.3], [0.504, (zF - 0.3) / 2], [0.504, zF]], 0.011);
  turned([[0.36, zF + 0.17], [0.43, zF + 0.155], [0.437, zF + 0.145], [0.437, zF + 0.05]].reverse() as P2[], 0.042);
  const hoop = (r: number, tube: number, z: number, c: number) => {
    const g = new THREE.TorusGeometry(r, tube, 6, 48);
    g.translate(s.cx, s.cy, s.z0 + z);
    inn.push(solid(g, [c, c * 0.95, c * 0.9], false));
  };
  hoop(0.36, 0.014, zF + 0.2, 0.06);
  hoop(0.222, 0.013, zF + 0.215, 0.06);
  hoop(0.145, 0.013, zF + 0.215, 0.06);
  turned([[0.137, zF + 0.2], [0.222, zF + 0.2]].reverse() as P2[], 0.04);
  for (let k = 0; k < 20; k++) {
    const a = ((k + 0.5) / 20) * TAU, z = s.z0 + zF;
    inn.push(boxAt(s, a, 0.225, z + 0.195, 0.017, 0.13, 0.03, [0.055, 0.052, 0.049], false));
    for (const side of [-1, 1]) inn.push(boxAt(s, a + TAU / 40 + side * 0.06, 0.25, z + 0.17, 0.008, 0.09, 0.03, grey(0.044), false, 0));
    inn.push(boxAt(s, a, 0.385, z + 0.16, 0.085, 0.03, 0.012, grey(0.012), false));
    for (const h of [-0.25, 0.25]) inn.push(boxAt(s, a + (h * TAU) / 20, 0.165, z + 0.2, 0.006, 0.045, 0.006, grey(0.012), false));
  }
  turned([[0.001, zF + 0.365], [0.04, zF + 0.345], [0.08, zF + 0.305], [0.115, zF + 0.245], [0.135, zF + 0.19], [0.135, zF]], 0.036, 24);
  const disc = new THREE.CircleGeometry(0.51, 48);
  disc.translate(s.cx, s.cy, s.z0 + zF + 0.003);
  inn.push(solid(disc, grey(0.008), false));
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
          return mul([0.1, 0.098, 0.1], tone * (0.5 + 0.5 * sst(0.1, 0.45, plates[q][0])) * (j === 0 || j === 4 ? 0.8 : 1));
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

  // the pipe: a liner of close ribs, brighter on their crests
  const pipe: P2[] = [], tones: number[] = [], turns = fine ? 30 : 6, END = -1.446, seg = fine ? 48 : 24;
  for (let k = 0; k <= turns * 2; k++) {
    const u = k / (turns * 2), crest = k % 2;
    pipe.push([0.334 - crest * 0.007, s.z0 + lerp(-0.05, END, u)]);
    tones.push(crest ? lerp(0.075, 0.03, sst(0, 0.4, u)) : 0.011);
  }
  const liner = lathe([[0.351, s.z0 - 0.0495], ...pipe], seg, s.cx, s.cy), lp = liner.attributes.position, lc: number[] = [];
  for (let i = 0; i < lp.count; i++) {
    const c = tones[Math.round(((lp.getZ(i) - s.z0 + 0.05) / (END + 0.05)) * turns * 2)];
    lc.push(c, c * 0.95, c * 0.88);
  }
  const lined = solid(liner, [0, 0, 0], false);
  lined.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
  inn.push(lined);

  // the flame holder: twelve pieces of a ring, an arm behind each, vanes behind those
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const ZH = s.z0 - 1.1, ring: RGB = [0.105, 0.097, 0.086], arm: RGB = [0.066, 0.059, 0.05];
  for (let k = 0; k < N; k++) {
    const a0 = (k / N) * TAU, half = TAU / N / 2 - 0.022, prof: P2[] = [[0.196, -0.05], [0.198, -0.012], [0.19, 0], [0.163, 0], [0.155, -0.012], [0.157, -0.05]];
    const pos: number[] = [], idx: number[] = [], M = fine ? 6 : 2;
    for (const [r, z] of prof) for (let q = 0; q <= M; q++) {
      const a = a0 + lerp(-half, half, q / M);
      pos.push(s.cx + Math.cos(a) * r, s.cy + Math.sin(a) * r, ZH + z);
    }
    for (let i = 0; i + 1 < prof.length; i++) for (let q = 0; q < M; q++) {
      const a = i * (M + 1) + q, b = a + 1, c = a + M + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    inn.push(solid(g, mul(ring, 0.85 + 0.3 * hash(k * 2.3)), false));
    inn.push(boxAt(s, a0, 0.192, ZH - 0.03, 0.03, 0.138, 0.03, mul(arm, 0.8 + 0.4 * hash(k * 4.1)), false));
    for (const h of [0.25, 0.75]) inn.push(boxAt(s, a0 + (h * TAU) / N, 0.18, s.z0 - 1.29, 0.045, 0.15, 0.012, grey(0.03), false));
  }
  inn.push(solid(lathe([[0.176, s.z0 + END], [0.172, s.z0 - 1.35], [0.155, s.z0 - 1.28], [0.125, s.z0 - 1.225], [0.09, s.z0 - 1.19], [0.05, s.z0 - 1.17], [0.001, s.z0 - 1.16]], 24, s.cx, s.cy), [0.075, 0.071, 0.066], false));
  const disc = new THREE.CircleGeometry(0.336, seg);
  disc.translate(s.cx, s.cy, s.z0 + END + 0.003);
  inn.push(solid(disc, grey(0.008), false));

  // the engine points a little inward
  const toe = new THREE.Matrix4().makeTranslation(s.cx, 0, s.z0).multiply(new THREE.Matrix4().makeRotationY(-Math.sign(s.cx) * HN_TOE)).multiply(new THREE.Matrix4().makeTranslation(-s.cx, 0, -s.z0));
  return { outer: merge(out).applyMatrix4(toe), inner: merge(inn).applyMatrix4(toe) };
}

// ---------------------------------------------------------------------------
// Eurofighter Typhoon: Eurojet EJ200
// ---------------------------------------------------------------------------

/**
 * From the photos (a parked Typhoon from the side and dead astern, Eurofighter's own EJ200 pictures):
 * a plain light ring where the nacelle ends, then fourteen narrow light-grey outer flaps. Parked (open)
 * the nozzle flares out like a trumpet, wider at the exit than the nacelle, and between the flaps
 * open big dark TRIANGULAR GAPS -- nothing at the root, wide at the exit -- through which the dark
 * divergent flaps show; closed (in flight, at military power) the gaps close up to seams. A small
 * hinge lug at each flap tip beads the rim. Inside: a dark sooty funnel with light streaks, a thin
 * lighter ring at the throat, and deep in sixteen LIGHT radial flame-holder vanes round a dark cone.
 */
export function nozzleTyphoon(p: NozzlePlace): BuiltNozzle {
  const L = p.z1 - p.z0;
  const mat = skin('TYPHOON', { metal: 0.6, rough: 0.45, len: L, streak: 0.25 });
  // open, the exit is a good tenth wider than the nacelle (the flare in the photos)
  const open = (p.r0 * 1.1) / p.r1;
  return morphing(p, (s, o) => ej200Shape(s, o), mat, [NOZZLE_CLOSED, open]);
}

function ej200Shape(s: NozzleSpec, open: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0;
  const N = 14, per = Math.max(8, dense(9));
  const out = new Shell(s.cx, s.cy, N * per);
  const vis = (s.floor ?? s.z0) - s.z0;
  const uR = (vis + 0.05) / L;
  const ring: RGB = [0.3, 0.3, 0.31];
  // the plain ring where the nacelle ends (its own points laid out as the flaps' are)
  const rF = s.r0 * 0.965;
  const uS = uR + 0.004;
  const gap = (u: number) => {
    const t = clamp01((u - uS) / (1 - uS));
    return 0.02 + (open ? 0.38 * Math.pow(t, 1.15) : 0.03 * t);
  };
  const E = 0.006;
  const fpos = (k: number, u: number) => {
    const g = gap(u);
    if (k === 0) return 0;
    if (k === 1) return g / 2;
    if (k === per - 1) return 1 - g / 2;
    if (k === 2) return g / 2 + E;
    if (k === per - 2) return 1 - g / 2 - E;
    return lerp(g / 2 + E, 1 - g / 2 - E, (k - 2) / (per - 4));
  };
  const sunk = (f: number, u: number) => {
    const g = gap(u);
    return f <= g / 2 + 1e-6 || f >= 1 - g / 2 - 1e-6;
  };
  flaps(out, s, {
    n: N,
    per,
    u0: 0,
    u1: uR,
    rows: [0, uR * 0.5, uR - 0.004, uR],
    fpos,
    r: (u) => s.r0 * (u >= uR - 0.001 ? 0.975 : 1.0),
    col: (u) => mul(ring, u >= uR - 0.001 ? 0.45 : 1),
  });
  const rAt = (u: number) => {
    const t = (u - uS) / (1 - uS);
    return lerp(rF, s.r1, t * 0.7 + t * t * 0.3);
  };
  const flapCol: RGB = [0.36, 0.36, 0.37];
  const ex = flaps(out, s, {
    n: N,
    per,
    u0: uS,
    u1: 1,
    rows: dense(10),
    fpos,
    r: rAt,
    flat: 0.6,
    dr: (f, u) => (sunk(f, u) ? -rAt(u) * 0.09 * sst(uS, uS + 0.15, u) : 0),
    col: (u, f, i) => {
      if (sunk(f, u)) return grey(0.03);
      const k = 0.9 + 0.2 * hash(i + 13);
      return mul(flapCol, k * (1 - 0.35 * sst(0.8, 1, u)));
    },
  });
  lipRoll(out, s, ex, [
    [0.99, 0.006, grey(0.06)],
    [0.965, -0.004, grey(0.04)],
  ]);
  const parts = [out.geometry()];
  // the hinge lugs beading the rim, one on each flap tip
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * TAU;
    parts.push(boxAt(s, a, s.r1 * Math.cos(Math.PI / N) * 0.99, s.z1 - 0.012, 0.04, 0.024, 0.032, grey(0.09)));
  }
  // inside: the dark sooty funnel with light streaks, a lighter ring at the throat
  const zl = s.z1 - 0.004;
  const rTh = Math.min(s.r1 * 0.86, s.r0 * 0.8);
  const div = interior(s, {
    n: N * 2,
    per: dense(3),
    rLip: s.r1 * 0.965,
    rThroat: rTh,
    depth: 0.34,
    rows: dense(5),
    zLip: zl,
    flat: 0.5,
    col: (f, i, t) => {
      const streak = hash(i * 3.7 + Math.floor(f * 3)) > 0.6 ? 2.2 : 1;
      const throat = t > 0.86 ? 3.5 : 1;
      return grey(Math.min(0.12, 0.03 * streak * throat * (1 - 0.3 * t)));
    },
  });
  const can = burnerCan(s, rTh, div.z, { spokes: 16, spokeCol: 0.3, spokeR: 0.92, rings: [0.27], ringCol: 0.03, cone: 0.02 });
  return { outer: merge(parts), inner: merge([div.geo, ...can]) };
}

// ---------------------------------------------------------------------------
// Su-35S: Saturn AL-41F1S (izdeliye 117S), axisymmetric thrust vectoring
// ---------------------------------------------------------------------------

/** Heat tints of bare titanium, as on the Flankers' nozzles. */
const TI_BLUE: RGB = [0.16, 0.22, 0.37];
const TI_VIOLET: RGB = [0.29, 0.18, 0.34];
const TI_BRONZE: RGB = [0.43, 0.28, 0.13];
const TI_STRAW: RGB = [0.43, 0.37, 0.23];
const TI_GREY: RGB = [0.3, 0.3, 0.31];

/** A heat tint for flap i at u: a colour per flap drifting into a neighbour's along the length. */
function tint(pal: RGB[], i: number, u: number, seed: number): RGB {
  const a = pal[Math.floor(hash(i * 1.7 + seed) * pal.length) % pal.length];
  const b = pal[Math.floor(hash(i * 2.3 + seed + 9) * pal.length) % pal.length];
  const t = 0.5 + 0.5 * Math.sin(u * (5 + 4 * hash(i + seed)) + hash(i * 3.1 + seed) * 6.28);
  return mix(a, b, t);
}

/**
 * From the photos (a Su-35S at Paris 2013, side-on close-up at 3400 px, and the same jet whole): LONG
 * nozzles, nearly straight tubes standing well out behind the nacelles, of bare titanium burnt in
 * strong patchy heat tints -- steel blue, violet, bronze and straw, changing flap to flap and along
 * each. The front third is the gimbal housing: rings of panels with rows of fasteners and a raised
 * riveted joint band; then eighteen long narrow outer flaps side by side, converging only a little;
 * a thin dark lip, and inside it the divergent flaps PALE as ceramic with dark seams -- a bright tube
 * inside a dark rim from the side and behind.
 */
export function nozzleSu35(p: NozzlePlace): BuiltNozzle {
  const L = p.z1 - p.z0;
  const N = 18;
  const w = (TAU * p.r0) / N;
  const mat = skin('SU35', {
    metal: 0.78,
    rough: 0.34,
    len: L,
    streak: 0.18,
    dots: [{ v0: 0.06, v1: L * 0.33, pitch: 0.105, cols: 3, w, r: 0.006, k: -0.55 }],
  });
  return morphing(p, (s) => al41Shape(s, { n: N, uA: 0.36, pal: [TI_BLUE, TI_VIOLET, TI_BRONZE, TI_STRAW, TI_GREY], seed: 1, lipIn: [0.5, 0.5, 0.47] }), mat);
}

interface Al41Look {
  /** outer flaps */
  n: number;
  /** where the gimbal housing ends (fraction of the length) */
  uA: number;
  pal: RGB[];
  seed: number;
  /** the divergent flaps' pale colour */
  lipIn: RGB;
  /** palette for the flaps after the housing (default the same) */
  palB?: RGB[];
  /** raised bands round the flaps (fractions of the length) */
  bands?: number[];
  bandCol?: RGB;
  /** gimbal housing's joint band position */
  joint?: number;
  jointCol?: RGB;
}

/** The AL-41F1 family's long thrust-vectoring nozzle (Su-35S and Su-57). */
function al41Shape(s: NozzleSpec, o: Al41Look): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0;
  const N = o.n, per = dense(5);
  const out = new Shell(s.cx, s.cy, N * per);
  const uA = o.uA;
  const uJ = o.joint ?? uA - 0.05;
  // the gimbal housing: a straight tube of panels, a raised riveted joint band near its end
  const jointCol = o.jointCol ?? mix(TI_VIOLET, TI_BLUE, 0.4);
  flaps(out, s, {
    n: N,
    per,
    u0: 0,
    u1: uA,
    rows: [0, 0.04, 0.12, 0.2, uJ - 0.03, uJ - 0.026, uJ, uJ + 0.026, uJ + 0.03, uA - 0.006, uA],
    r: (u) => {
      const band = u > uJ - 0.028 && u < uJ + 0.028 ? 1.016 : 1;
      return s.r0 * band * (u >= uA - 0.001 ? 0.975 : 1);
    },
    col: (u, f, i) => {
      if (u > uJ - 0.028 && u < uJ + 0.028) return mul(jointCol, 0.85 + 0.2 * hash(i + 4));
      const seam = f < 0.06 ? 0.55 : 1;
      return mul(tint(o.pal, i, u, o.seed + 40), seam * (u >= uA - 0.001 ? 0.4 : 1));
    },
  });
  // the long outer flaps, side by side, converging a little, darker at their seams
  const uS = uA + 0.004;
  const bands = o.bands ?? [];
  const inBand = (u: number) => bands.some((b) => Math.abs(u - b) < 0.018);
  const rows = [...Array.from({ length: dense(10) + 1 }, (_, q) => lerp(uS, 1, q / dense(10)))];
  for (const b of bands) rows.push(b - 0.022, b - 0.018, b + 0.018, b + 0.022);
  rows.sort((a, b) => a - b);
  const ex = flaps(out, s, {
    n: N,
    per,
    u0: uS,
    u1: 1,
    rows,
    r: (u) => {
      const t = (u - uS) / (1 - uS);
      return lerp(s.r0 * 0.975, s.r1, t * t * 0.6 + t * 0.4) * (inBand(u) ? 1.012 : 1);
    },
    flat: 0.3,
    dr: (f) => 0.003 * f,
    col: (u, f, i) => {
      if (inBand(u)) return mul(o.bandCol ?? TI_GREY, 0.9 + 0.2 * hash(i));
      const seam = f < 0.07 ? 0.45 : 1;
      const soot = 1 - 0.35 * sst(0.85, 1, u);
      return mul(tint(o.palB ?? o.pal, i, u, o.seed), seam * soot);
    },
  });
  lipRoll(out, s, ex, [
    [0.99, 0.006, grey(0.045)],
    [0.965, -0.004, grey(0.035)],
  ]);
  // inside: the pale divergent flaps and seals, dark seams between, greying going in
  const zl = s.z1 - 0.004;
  const rTh = s.r1 * 0.88;
  const div = interior(s, {
    n: N * 2,
    per: dense(3),
    rLip: s.r1 * 0.965,
    rThroat: rTh,
    depth: 0.45,
    rows: dense(5),
    zLip: zl,
    flat: 0.5,
    col: (f, i, t) => {
      const seam = f < 0.1 ? 0.18 : 1;
      const k = (0.85 + 0.25 * hash(i * 5 + 1)) * seam * (1 - 0.65 * t * t);
      return mul(o.lipIn, k);
    },
  });
  const can = burnerCan(s, rTh, div.z, { spokes: 18, spokeR: 0.9, rings: [0.4, 0.68], cone: 0.03 });
  return { outer: out.geometry(), inner: merge([div.geo, ...can]) };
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

  // --- the flame holder: nine arms from the hub to a flat ring, dark behind; between them the pale plates of the turbine's exit
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const ZH = s.z0 - 0.93;
  inn.push(solid(lathe([[0.2995, ZH - 0.02], [0.2995, ZH + 0.004], [0.293, ZH + 0.01], [0.268, ZH + 0.01], [0.26, ZH + 0.004], [0.26, ZH - 0.02]], fine ? 54 : 27, s.cx, s.cy), [0.056, 0.049, 0.044], false));
  for (let k = 0; k < 9; k++) {
    const a = TAU / 4 + (k / 9) * TAU;
    inn.push(boxAt(s, a, 0.05, ZH, 0.023, 0.215, 0.03, [0.056, 0.049, 0.043], false));
    // (each plate: a sector with a dark joint round it)
    const pos: number[] = [], idx: number[] = [], M = 6, a0 = a + TAU / 18;
    for (const r of [0.152, 0.254]) for (let q = 0; q <= M; q++) { const w = (r < 0.2 ? 0.2 : 0.27) * ((q / M) * 2 - 1); pos.push(s.cx + Math.cos(a0 + w) * r, s.cy + Math.sin(a0 + w) * r, ZH - 0.05); }
    for (let q = 0; q < M; q++) idx.push(q, q + M + 1, q + 1, q + 1, q + M + 1, q + M + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    inn.push(solid(g, mul([0.026, 0.025, 0.025], 0.85 + 0.3 * hash(k * 3.3)), false));
  }
  inn.push(solid(lathe([[0.066, ZH - 0.05], [0.066, ZH + 0.012], [0.06, ZH + 0.026], [0.045, ZH + 0.036], [0.02, ZH + 0.042], [0.001, ZH + 0.043]], fine ? 24 : 12, s.cx, s.cy), [0.056, 0.051, 0.047], false));
  const disc = new THREE.CircleGeometry(0.304, seg);
  disc.translate(s.cx, s.cy, ZH - 0.056);
  inn.push(solid(disc, grey(0.007), false));
  return { outer: merge(out), inner: merge(inn) };
}

// ---------------------------------------------------------------------------
// MiG-31BM: Aviadvigatel D-30F6
// ---------------------------------------------------------------------------

/**
 * From the photos (a MiG-31 dead astern on the ramp, the tail from the side at a show, a MiG-31E's
 * nozzles close up with their red covers on, an engine-nozzle kit's parts): HUGE round nozzles whose
 * outside is a plain STRAIGHT fixed SHROUD -- no outer flaps to see -- cut square at the end with a
 * heavy rounded rim, of burnt dark steel (brown-grey to charcoal, soot streaked aft, a couple of
 * circumferential joints and lengthwise seams), dark against the light grey nacelles. The variable
 * flaps live INSIDE it: a ring of many narrow ribbed flaps set back behind the rim, then the can with
 * a ring flame holder and radial gutters.
 */
export function nozzleMig31(p: NozzlePlace): BuiltNozzle {
  const L = p.z1 - p.z0;
  const mat = skin('MIG31', { metal: 0.45, rough: 0.68, len: L, streak: 0.5 });
  // open, the inner flaps just fill the shroud's bore
  return morphing(p, (s) => d30Shape(s), mat, [NOZZLE_CLOSED, (p.r0 * 0.9) / p.r1]);
}

function d30Shape(s: NozzleSpec): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0;
  const N = 12, per = dense(8);
  const out = new Shell(s.cx, s.cy, N * per);
  const steel: RGB = [0.115, 0.094, 0.078];
  const joint = (u: number) => [0.3, 0.62].some((j) => Math.abs(u - j) < 0.006);
  const rows = [0, 0.04, 0.294, 0.296, 0.304, 0.306, 0.614, 0.616, 0.624, 0.626, 0.8, 0.97, 1];
  // the fixed shroud: a straight tube, a hair narrower aft, burnt steel with joints and seams
  const ex = flaps(out, s, {
    n: N,
    per,
    u0: 0,
    u1: 1,
    rows,
    r: (u) => s.r0 * (1 - 0.015 * u) * (joint(u) ? 0.994 : 1),
    col: (u, f, i) => {
      const seam = f < 0.03 ? 0.6 : 1;
      const k = (0.85 + 0.3 * hash(i * 3 + Math.floor(u * 4))) * seam * (joint(u) ? 0.45 : 1);
      // browner toward the root, charcoal toward the exit
      return mul(mix(steel, [0.08, 0.075, 0.072], sst(0.4, 1, u)), k);
    },
  });
  // the heavy rounded rim, then the shroud's bore running in
  lipRoll(out, s, ex, [
    [1.008, 0.012, grey(0.07)],
    [0.985, 0.026, grey(0.06)],
    [0.95, 0.018, grey(0.045)],
    [0.93, 0.0, grey(0.035)],
    [0.925, -0.25, grey(0.02)],
  ]);
  // inside: the ring of narrow ribbed flaps set back from the rim, converging to the exit
  const NF = 32, perF = 4;
  const rBore = s.r0 * 0.985 * 0.925;
  const inr = new Shell(s.cx, s.cy, NF * perF, false);
  const zT = s.z1 - 0.08;
  const ring = (z: number, r: number, k: number) => {
    for (let i = 0; i < NF; i++)
      for (let q = 0; q < perF; q++) {
        const f = q / perF;
        const rib = q === 2 ? 1.5 : q === 0 ? 0.35 : 1;
        inr.at(((i + f) / NF) * TAU, r * (q === 0 ? 0.992 : 1), z, mul([0.085, 0.078, 0.07], rib * k * (0.85 + 0.3 * hash(i))));
      }
  };
  ring(s.z1 - 0.32, rBore * 0.995, 0.5);
  ring(lerp(s.z1 - 0.32, zT, 0.5), lerp(rBore * 0.995, s.r1, 0.5), 0.8);
  ring(zT, s.r1, 1);
  ring(zT - 0.004, s.r1 * 0.965, 0.5);
  ring(zT - 0.3, s.r1 * 0.9, 0.25);
  const can = burnerCan(s, s.r1 * 0.9, zT - 0.3, { spokes: 20, spokeR: 0.9, rings: [0.55], cone: 0.03 });
  return { outer: out.geometry(), inner: merge([inr.geometry(), ...can]) };
}

// ---------------------------------------------------------------------------
// SR-71A: Pratt & Whitney J58, ejector nozzle
// ---------------------------------------------------------------------------

/**
 * From the photos (an SR-71 dead astern at the Air Force Museum, a nacelle opened up to show the
 * ejector, its port engine exhaust): each black nacelle ends in a BIG round EJECTOR -- a ring of
 * thirty-odd narrow free-floating trailing-edge flaps, finely CORRUGATED lengthwise, of burnt
 * bronze-brown metal (not the black paint), closing a little toward a softly scalloped rim. Inside
 * is a big dark annulus, and deep in it the much smaller PRIMARY nozzle of the engine itself, its
 * afterburner liner showing as a target of tight concentric tan RINGS.
 */
export function nozzleSr71(p: NozzlePlace): BuiltNozzle {
  const L = p.z1 - p.z0;
  const mat = skin('SR71', { metal: 0.6, rough: 0.5, len: L, streak: 0.3, ribs: [4, 0.28] });
  return morphing(p, (s) => j58Shape(s), mat);
}

function j58Shape(s: NozzleSpec): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0;
  const N = 32, per = dense(6);
  const out = new Shell(s.cx, s.cy, N * per);
  const bronze: RGB = [0.24, 0.19, 0.14];
  // where the black nacelle ends, a narrow dark band
  flaps(out, s, {
    n: N,
    per,
    u0: 0,
    u1: 0.08,
    rows: [0, 0.07, 0.076, 0.08],
    r: (u) => s.r0 * (u >= 0.079 ? 0.985 : 1.002),
    col: () => grey(0.03),
  });
  // the ejector flaps: narrow, corrugated, closing a little, their ends softly scalloped
  const ex = flaps(out, s, {
    n: N,
    per,
    u0: 0.084,
    u1: 1,
    rows: dense(8),
    r: (u) => {
      const t = (u - 0.084) / (1 - 0.084);
      return lerp(s.r0 * 0.985, s.r1, t * 0.6 + t * t * 0.4);
    },
    flat: 0.5,
    dr: (f) => (f < 0.04 ? -0.006 : 0.0025 * Math.sin(f * Math.PI * 6)),
    dz: (f, u) => tipCut(0.03 * (1 - Math.sin(Math.PI * f)), 0.03, L, u),
    col: (u, f, i) => {
      const k = (0.85 + 0.3 * hash(i * 7 + 2)) * (f < 0.04 ? 0.4 : 1) * (1 - 0.25 * sst(0.75, 1, u));
      return mul(mix(bronze, [0.2, 0.18, 0.17], hash(i + 50) * 0.5), k);
    },
  });
  lipRoll(out, s, ex, [
    [0.992, 0.004, grey(0.08)],
    [0.978, -0.004, grey(0.05)],
  ]);
  // inside: the ejector's dark bore, the annulus, the primary nozzle's lip and its ringed liner
  const inner: THREE.BufferGeometry[] = [];
  const zB = s.z1 - 0.004;
  const rB = s.r1 * 0.978;
  const zP = s.z1 - 0.45;
  const rP = s.r0 * 0.56;
  const bore = lathe(
    [
      [rB, zB],
      [lerp(rB, s.r0 * 0.93, 0.6), zB - 0.2],
      [s.r0 * 0.93, zP - 0.02],
    ],
    48,
    s.cx,
    s.cy,
  );
  inner.push(solid(bore, grey(0.022), false));
  // the annulus' floor (facing aft) between the bore and the primary nozzle
  const ann = new THREE.RingGeometry(rP * 1.02, s.r0 * 0.935, 48, 1);
  ann.translate(s.cx, s.cy, zP - 0.02);
  inner.push(solid(ann, grey(0.012), false));
  // the primary nozzle: a short tube standing out of it, its lip catching a little light
  inner.push(solid(lathe([[rP * 1.02, zP - 0.03], [rP * 1.03, zP - 0.005], [rP * 1.0, zP], [rP * 0.97, zP - 0.01]], 48, s.cx, s.cy), [0.11, 0.09, 0.07], false));
  // its liner: a target of tight concentric rings, tan going dark
  const zF = s.floor ?? s.z0;
  for (let k = 0; k < 9; k++) {
    const z = lerp(zP - 0.02, zF + 0.03, k / 8);
    const g = new THREE.TorusGeometry(rP * (0.965 - k * 0.005), 0.009, 4, 48);
    g.translate(s.cx, s.cy, z);
    const t = 1 - k / 9;
    inner.push(solid(g, [0.3 * t + 0.04, 0.21 * t + 0.03, 0.13 * t + 0.02], false));
  }
  inner.push(...burnerCan({ ...s, r0: rP / 0.84 }, rP * 0.97, zP - 0.01, { spokes: 8, spokeCol: 0.03, spokeR: 0.8, rings: [0.45], ringCol: 0.035, cone: 0.03 }));
  return { outer: out.geometry(), inner: merge(inner) };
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
 * From the photos (a T-50 in flight side-on, two in afterburner from astern, a nozzle kit's render,
 * MAKS 2017): the same family as the Su-35's, shorter out of the widely spaced nacelles. The front
 * part -- the gimbal housing with its raised riveted band -- is warm BRONZE and GOLD titanium,
 * streaky; the flaps aft of it are darker GUNMETAL, crossed by two lighter circumferential bands; a
 * thick dark lip, and the divergent flaps inside pale grey, a light ring inside the dark rim from
 * behind. (Not the flat 2D nozzle tested on a few jets from 2024: the game's Su-57 has the AL-41F1.)
 */
export function nozzleSu57(p: NozzlePlace): BuiltNozzle {
  const L = p.z1 - p.z0;
  const N = 16;
  const w = (TAU * p.r0) / N;
  const mat = skin('SU57', {
    metal: 0.78,
    rough: 0.36,
    len: L,
    streak: 0.25,
    dots: [{ v0: 0.05, v1: L * 0.38, pitch: 0.12, cols: 3, w, r: 0.006, k: -0.5 }],
  });
  const gun: RGB[] = [
    [0.16, 0.16, 0.17],
    [0.19, 0.18, 0.18],
    [0.14, 0.14, 0.155],
  ];
  return morphing(p, (s) =>
    al41Shape(s, {
      n: N,
      uA: 0.42,
      pal: [TI_BRONZE, TI_STRAW, [0.38, 0.27, 0.15], [0.45, 0.34, 0.18]],
      palB: gun,
      seed: 7,
      lipIn: [0.44, 0.44, 0.42],
      bands: [0.64, 0.84],
      bandCol: [0.3, 0.3, 0.31],
      jointCol: [0.3, 0.23, 0.15],
    }),
    mat,
  );
}

// ---------------------------------------------------------------------------
// Gripen E: General Electric F414G
// ---------------------------------------------------------------------------

/**
 * From the photos (a Gripen dead astern, sharp; its tail from the side; a Super Hornet's F414 close up
 * for the family's inside): a bright metal COLLAR at the end of the fuselage edged with a row of
 * fasteners, then twelve metallic grey outer flaps closing to the exit whose seams JOG sideways
 * halfway along (each flap's overlap steps over in a Z) -- the Gripen's nozzle at a glance -- a ring
 * of small dark brackets round the lip, and just inside it a thin bronze band of divergent flaps
 * before the dark.
 */
export function nozzleGripen(p: NozzlePlace): BuiltNozzle {
  const L = p.z1 - p.z0;
  const vis = (p.floor ?? p.z0) - p.z0;
  const N = 12;
  const mat = skin('GRIPEN', {
    metal: 0.7,
    rough: 0.4,
    len: L,
    streak: 0.25,
    dots: [{ v0: vis + 0.012, v1: vis + 0.05, pitch: 0.038, cols: 5, w: (TAU * p.r0) / N, r: 0.0055, k: -0.55 }],
  });
  return morphing(p, (s) => f414GripenShape(s, N, vis), mat);
}

function f414GripenShape(s: NozzleSpec, N: number, vis: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0;
  const per = dense(8);
  const out = new Shell(s.cx, s.cy, N * per);
  const uC = (vis + 0.065) / L;
  // the bright collar, a hair proud, stepping down onto the flaps
  flaps(out, s, {
    n: N,
    per,
    u0: 0,
    u1: uC,
    rows: [0, (vis - 0.01) / L, uC - 0.006, uC - 0.002, uC],
    r: (u) => s.r0 * (u >= uC - 0.0005 ? 0.97 : u > uC - 0.003 ? 0.99 : 1.004),
    col: (u) => (u >= uC - 0.003 ? grey(0.1) : [0.46, 0.46, 0.47]),
  });
  // the flaps: their seams jog over halfway along
  const uS = uC + 0.004;
  const jog = (u: number) => 0.24 * sst(0.5, 0.56, u);
  const ex = flaps(out, s, {
    n: N,
    per,
    u0: uS,
    u1: 1,
    rows: [...Array.from({ length: dense(10) + 1 }, (_, q) => lerp(uS, 1, q / dense(10))), 0.5, 0.53, 0.56].sort((a, b) => a - b),
    r: (u) => {
      const t = (u - uS) / (1 - uS);
      return lerp(s.r0 * 0.97, s.r1, t * 0.6 + t * t * 0.4);
    },
    turn: jog,
    flat: 0.75,
    dr: (f) => 0.005 * f,
    col: (u, f, i) => {
      const k = (0.9 + 0.2 * hash(i + 3)) * (f < 0.035 ? 0.4 : 1) * (1 - 0.35 * sst(0.8, 1, u));
      return mul([0.3, 0.3, 0.31], k);
    },
  });
  lipRoll(out, s, ex, [
    [0.99, 0.006, grey(0.05)],
    [0.962, -0.004, grey(0.035)],
  ]);
  // inside: the ring of small dark brackets round the lip, a thin bronze band, then dark
  const zl = s.z1 - 0.004;
  const rLip = s.r1 * 0.962, rTh = s.r1 * 0.88;
  const div = interior(s, {
    n: N * 2,
    per: dense(3),
    rLip,
    rThroat: rTh,
    depth: 0.32,
    rows: dense(5),
    zLip: zl,
    flat: 0.6,
    col: (f, i, t) => (t < 0.2 ? mul([0.32, 0.24, 0.15], (f < 0.08 ? 0.4 : 1) * (0.9 + 0.2 * hash(i))) : grey(0.028 * (1 - 0.3 * t))),
  });
  const inner: THREE.BufferGeometry[] = [div.geo];
  for (let k = 0; k < 24; k++) {
    const a = ((k + 0.5) / 24) * TAU;
    inner.push(boxAt(s, a, rLip * 0.955, zl - 0.018, 0.028, 0.022, 0.03, grey(0.05), false));
  }
  inner.push(...burnerCan(s, rTh, div.z, { spokes: 18, spokeR: 0.9, rings: [0.6], cone: 0.03 }));
  return { outer: out.geometry(), inner: merge(inner) };
}

// ---------------------------------------------------------------------------
// J-20B: Shenyang WS-10C, axisymmetric thrust vectoring (the J-20B update builds the jet)
// ---------------------------------------------------------------------------

/**
 * From the photos (J-20s with WS-10Cs at Zhuhai 2021, magnified; a WS-10C kit's parts): where the
 * body's round engine shroud ends round each nozzle its edge is SAW-TOOTHED; the nozzle itself is
 * DARK charcoal, sixteen narrow outer flaps each dotted with a grid of LIGHT FASTENERS, closing a
 * little, and its EXIT is SERRATED: every flap ends in a rounded tooth, a crown of teeth round the
 * rim. Inside, dark, a ring flame holder with radial gutters round the cone. `shroud` is the radius
 * of the body's engine shroud there (the saw-toothed band is laid over it).
 */
export function nozzleJ20B(p: NozzlePlace & { shroud: number }): BuiltNozzle {
  const L = p.z1 - p.z0;
  const N = 16;
  const mat = skin('J20B', {
    metal: 0.35,
    rough: 0.58,
    len: L,
    streak: 0.2,
    dots: [{ v0: 0.2, v1: L - 0.08, pitch: 0.055, cols: 2, w: (TAU * p.r0) / N, r: 0.005, k: 0.22 }],
  });
  return morphing(p, (s) => ws10Shape(s, N, p.shroud), mat);
}

function ws10Shape(s: NozzleSpec, N: number, shroud: number): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry } {
  const L = s.z1 - s.z0;
  const per = dense(8);
  const out = new Shell(s.cx, s.cy, N * per);
  // (the body's own grey, lighter than the nozzle: the teeth stand out against the flaps as in the photos)
  const paint: RGB = [0.2, 0.21, 0.22];
  // the body shroud's saw-toothed edge: a band at the shroud's radius, its end cut in teeth (one per
  // flap, points aft), then stepping down onto the flaps along the same zig-zag
  const zB = 0.14, tooth = 0.07;
  const uB = zB / L;
  // (0 at a tooth's point, mid-flap; -tooth at the notches between)
  const zig = (f: number) => -tooth * Math.abs(2 * f - 1);
  const rowsB = [0, uB * 0.4, uB];
  for (const u of rowsB)
    for (let i = 0; i < N; i++)
      for (let k = 0; k < per; k++) {
        const f = k / per;
        out.at(((i + f) / N) * TAU, shroud, s.z0 + L * u + (u === uB ? zig(f) : 0), paint, i + f, L * u, 0);
      }
  // the step down onto the flaps, along the teeth
  for (const kr of [0.995, 0.955])
    for (let i = 0; i < N; i++)
      for (let k = 0; k < per; k++) {
        const f = k / per;
        out.at(((i + f) / N) * TAU, shroud * kr, s.z0 + zB + zig(f) - (kr < 0.97 ? 0.004 : 0), kr < 0.97 ? grey(0.03) : mul(paint, 0.6), i + f, zB, 0);
      }
  // the flaps: from just inside the teeth, dark charcoal, converging a little, ending in rounded teeth
  const charcoal: RGB = [0.06, 0.06, 0.065];
  const u0 = (zB + 0.01) / L;
  const ex = flaps(out, s, {
    n: N,
    per,
    u0,
    u1: 1,
    rows: dense(9),
    r: (u) => {
      const t = (u - u0) / (1 - u0);
      return lerp(s.r0 * 0.985, s.r1, t * 0.7 + t * t * 0.3);
    },
    flat: 0.55,
    dr: (f) => (f < 0.04 ? -0.004 : 0.003 * f),
    dz: (f, u) => (u < u0 + 0.001 ? zig(f) + 0.004 : tipCut(0.065 * Math.pow(1 - Math.sin(Math.PI * f), 1.3), 0.065, L, u)),
    col: (u, f, i) => mul(charcoal, (0.9 + 0.2 * hash(i + 41)) * (f < 0.04 ? 0.45 : 1) * (1 - 0.3 * sst(0.85, 1, u))),
  });
  lipRoll(out, s, ex, [
    [0.99, 0.005, grey(0.05)],
    [0.965, -0.004, grey(0.035)],
  ]);
  // inside: dark flaps and seals, the can with a ring holder and radial gutters
  const zl = s.z1 - 0.07;
  const rLip = s.r1 * 0.95, rTh = s.r1 * 0.87;
  const div = interior(s, {
    n: N * 2,
    per: dense(3),
    rLip,
    rThroat: rTh,
    depth: 0.32,
    rows: dense(4),
    zLip: zl,
    flat: 0.6,
    col: (f, i, t) => grey((i % 2 ? 0.024 : 0.034) * (f < 0.08 ? 0.5 : 1) * (1 - 0.35 * t)),
  });
  const can = burnerCan(s, rTh, div.z, { spokes: 20, spokeR: 0.9, rings: [0.5], cone: 0.03 });
  return { outer: out.geometry(), inner: merge([div.geo, ...can]) };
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

  // --- the flame holder: seven long arms from a seven-sided ring, seven short ones between, and the black dome of the turbine's end
  // (burner material: whatever is redder than 0.035 deep in stands out dark against the flame)
  const ZH = s.z0 - 1.13, IRON: RGB = [0.054, 0.05, 0.046];
  inn.push(solid(lathe([[0.511, ZH - 0.02], [0.5, ZH - 0.09], [0.4, ZH - 0.16], [0.258, ZH - 0.2], [0.234, ZH - 0.2], [0.23, ZH - 0.235]], seg, s.cx, s.cy), grey(0.018), false));
  for (let k = 0; k < 7; k++) {
    const a = TAU / 4 + (k / 7) * TAU, b = a + TAU / 14, r = 0.176 * Math.cos(TAU / 14);
    inn.push(boxAt(s, a, 0.17, ZH, 0.026, 0.337, 0.05, IRON, false), boxAt(s, b, 0.264, ZH - 0.03, 0.024, 0.243, 0.05, mul(IRON, 0.85), false), boxAt(s, b, r - 0.004, ZH, 0.156, 0.009, 0.045, IRON, false));
  }
  inn.push(solid(lathe([[0.155, ZH - 0.2], [0.1585, ZH + 0.07], [0.154, ZH + 0.09], [0.142, ZH + 0.105], [0.11, ZH + 0.125], [0.06, ZH + 0.138], [0.001, ZH + 0.142]], fine ? 36 : 18, s.cx, s.cy), [0.022, 0.0225, 0.023], false));
  const disc = new THREE.CircleGeometry(0.51, seg);
  disc.translate(s.cx, s.cy, ZH - 0.24);
  inn.push(solid(disc, grey(0.006), false));
  return { outer: merge(out), inner: merge(inn) };
}
