// The F-35A's shape: the body, the intakes, the tail booms, and the wings', tailplanes' and fins' own sections, built from the numbers in
// f35aSkin.ts.
//
// Those were measured on the 3D model the player found, "F-35A Lightning II" by Jeyhun1985 (Sketchfab, from War Thunder, CC BY 4.0), which
// comes out at the real jet's 15.67 m by 10.7 m; the fins' height and the wheels' places were checked on public US Air Force photographs.
//
// The body is a set of patches: each runs along the jet between two of its real edges (the chine, the notches beside the engine, the
// canopy's sill), so the edges stay sharp and everything between them smooth. Patches share their border points.

import * as THREE from 'three';
import { crRun, P2, P3, crSeg, dense, join, mirror } from './kit';
import { creased } from './f16Shape';
import { NOSE, TOP, SIDE, SHOULDER, AFT, BOOM, WALL, WING, STAB, FIN, DEPTH, Zone, Foil } from './f35aSkin';

export { creased } from './f16Shape';

type Fn = (t: number) => number;
export type P3line = Fn;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const range = <T>(n: number, f: (i: number) => T): T[] => { const out: T[] = []; for (let i = 0; i < n; i++) out.push(f(i)); return out; };

/** a smooth curve through keys that keeps its swing at the high and low points (kit.ts's curve() flattens there); clamped outside, or run on straight */
export function through(xs: number[], ys: number[], on = false, br: number[] = []): Fn {
  // (at each of the places `br` the curve may turn a corner: a curve of its own on either side)
  const b = br.find((v) => xs.indexOf(v) > 0 && xs.indexOf(v) < xs.length - 1);
  if (b !== undefined) {
    const i = xs.indexOf(b), p = through(xs.slice(0, i + 1), ys.slice(0, i + 1), on), q = through(xs.slice(i), ys.slice(i), on, br.filter((v) => v > b));
    return (t) => (t <= b ? p(t) : q(t));
  }
  const n = xs.length, m: number[] = [];
  for (let i = 0; i < n; i++) {
    if (n < 3) { m.push(n < 2 ? 0 : (ys[1] - ys[0]) / (xs[1] - xs[0])); continue; }
    const j = Math.max(1, Math.min(n - 2, i)), h0 = xs[j] - xs[j - 1], h1 = xs[j + 1] - xs[j], d0 = (ys[j] - ys[j - 1]) / h0, d1 = (ys[j + 1] - ys[j]) / h1;
    m.push(i < j ? d0 - ((d1 - d0) * h0) / (h0 + h1) : i > j ? d1 + ((d1 - d0) * h1) / (h0 + h1) : (d0 * h1 + d1 * h0) / (h0 + h1));
  }
  return (t) => {
    if (t <= xs[0]) return ys[0] + (on ? (t - xs[0]) * m[0] : 0);
    if (t >= xs[n - 1]) return ys[n - 1] + (on ? (t - xs[n - 1]) * m[n - 1] : 0);
    let a = 0, b = n - 1;
    while (b - a > 1) { const k = (a + b) >> 1; if (xs[k] <= t) a = k; else b = k; }
    const h = xs[b] - xs[a], u = (t - xs[a]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * ys[a] + (u3 - 2 * u2 + u) * h * m[a] + (3 * u2 - 2 * u3) * ys[b] + (u3 - u2) * h * m[b];
  };
}

// --- the strips -----------------------------------------------------------------------------------------------------------------------

type StripAt = (z: number) => P2[];
/** a zone's strips: the control points of each at any z; `br` = the stations where that strip's points turn a corner along the jet */
const strips = (o: Zone, on = false, br: number[][] = []): StripAt[] => o.s.map((secs, k) => {
  const at = secs.map((r, i) => ({ z: o.z[i] / 1000, r })).filter((q) => q.r.length), zs = at.map((q) => q.z);
  const f = range(at[0].r.length, (i) => through(zs, at.map((q) => q.r[i] / 10000), on, br[k]));
  return (z) => range(f.length / 2, (i): P2 => [f[i * 2](z), f[i * 2 + 1](z)]);
});
/** the corners of the glass's border (front and rear), and those of the sharp edge that runs from the intake's lip into the wing's leading edge */
export const GLASS_K = [-5.965, -3.575], EDGE_K = [-3.335, -1.045, -0.165];
const N = strips(NOSE, false, [[], [], GLASS_K, GLASS_K]), T = strips(TOP), S = strips(SIDE, true, [[], EDGE_K, EDGE_K]), A = strips(AFT), B = strips(BOOM), W = strips(WALL);
/** the shoulders are not alike: the left one is raised over the gun */
const R = strips({ z: SIDE.z, s: [SHOULDER] }, true)[0];
const meet = (a: P2[], b: P2[]) => { const p: P2 = [(a[a.length - 1][0] + b[0][0]) / 2, (a[a.length - 1][1] + b[0][1]) / 2]; a[a.length - 1] = p; b[0] = [p[0], p[1]]; };

/** where the wing leaves the body, and where that starts along the jet */
export const ROOT = 1.0 * 2.375, ROOT_Z = -0.02;
/** the ends of the patches along the jet */
export const NOSE_Z = -8.0, LIP_Z = -3.2, COWL_Z = -2.7, TRUNK_Z = 3.62, AFT_Z = 3.64, END_Z = 5.3, BODY_END = 5.27, GLASS_Z: P2 = [-6.17, -3.335];

/** A strip whose measured lines' last ripples are taken out between a and b (whole centimetres): each point is the mean of its neighbours along the jet, `reach(z)` between one and the next, `weigh` = how far (0-1) for a point `t` of the way across. How far that moves them is worked out once every centimetre. */
function calm(f: StripAt, a: number, b: number, reach: (z: number) => number, weigh = (_t: number, _z: number) => 1): StripAt {
  const kept = new Map<number, P2[]>(), at = (cm: number): P2[] => {
    let r = kept.get(cm);
    if (r) return r;
    const z = cm / 100, h = reach(z), p = f(z);
    const q = h > 0 ? range(9, (k) => f(z + (k - 4) * h)) : [];
    r = p.map(([x0, y0], i): P2 => { const w = weigh(i / (p.length - 1), z); let x = 0, y = 0; for (const o of q) { x += (o[i][0] - x0) / 9; y += (o[i][1] - y0) / 9; } return [x * w, y * w]; });
    kept.set(cm, r);
    return r;
  };
  return (z) => {
    const s = f(z);
    if (z <= a || z >= b) return s;
    const q = z * 100, k = Math.floor(q + 1e-7), t = q - k, u = at(k), v = at(k + 1);
    return s.map((p, i): P2 => [p[0] + mix(u[i][0], v[i][0], t), p[1] + mix(u[i][1], v[i][1], t)]);
  };
}
// (the ridge over the intake's ramp runs straight; behind the lips the shoulder runs on evenly; behind the inner flap's end the edge comes in over a hand's breadth, not at once)
const RIDGE = [1, 2].map((k) => calm(N[k], -5.2, LIP_Z, (z) => 0.05 * Math.min(1, (z + 5.2) / 0.4, (LIP_Z - z) / 0.22), (t) => Math.min(1, 1.6 * (k === 1 ? t : 1 - t))));
const LIPS = (g: StripAt) => calm(g, LIP_Z, -2.1, (z) => 0.035 * Math.min(1, (z - LIP_Z) / 0.16, (-2.1 - z) / 0.2)), UP = LIPS(S[2]), RG = LIPS(S[3]), RG_R = LIPS(R), BACK = LIPS(T[1]);
const TAIL = A.map((g) => calm(g, 4.08, 4.5, () => 0.03, (_t, z) => Math.min(1, (z - 4.08) / 0.06, (4.5 - z) / 0.1)));

/** the nose: keel, side, upper side, glass */
function nose(z: number): P2[][] {
  const s = [N[0](z), RIDGE[0](z), RIDGE[1](z), N[3](z)];
  meet(s[0], s[1]);
  meet(s[1], s[2]);
  if (z > GLASS_Z[0] && z < GLASS_Z[1]) meet(s[2], s[3]);
  else s[2][s[2].length - 1][0] = 0;
  return s;
}
/** of the body over the intakes and on to the flaps: underside, lower edge, over the edge, ridge */
function ribs(z: number, left = false): P2[][] {
  const lo = S[0](z), ed = S[1](z), up = left ? S[2](z) : UP(z), rg = (left ? RG : RG_R)(z);
  meet(lo, ed);
  meet(up, rg);
  if (z <= ROOT_Z) meet(ed, up);
  else ed[ed.length - 1][0] = up[0][0] = ROOT;
  return [lo, ed, up, rg];
}
/** the whole of it: keel, those four, back, top */
function trunk(z: number, left = false): P2[][] {
  const k = T[0](z), [lo, ed, up, rg] = ribs(z, left), b = BACK(z), t = T[2](z), s = [k, lo, ed, up, rg, b, t];
  k[k.length - 1] = [...lo[0]];
  b[0] = [...rg[rg.length - 1]];
  meet(b, t);
  // (the notch ahead of the lips is one point with the keel's edge)
  if (z <= LIP_Z + 1e-6) { const n = nose(LIP_Z); s[0] = n[0]; b[0] = [...n[2][0]]; rg[rg.length - 1] = [...n[2][0]]; }
  return s;
}
/** behind the flaps' hinge: keel, belly, lower side, the wall beside the flap, upper side, the fin's foot, deck, top */
function aft(z: number): P2[][] {
  const s = TAIL.map((f) => f(z));
  for (let i = 0; i < 7; i++) meet(s[i], s[i + 1]);
  return s;
}
/** a tail boom: belly, lower side, edge, upper side, the fin's foot, deck, and the wall towards the nozzle */
function boom(z: number): P2[][] {
  const s = B.map((f) => f(z));
  for (let i = 0; i < 7; i++) meet(s[i], s[(i + 1) % 7]);
  // (under the rudder the fin's fairing runs out on a flat deck: the fairing is the fin's own, the boom goes on below it)
  if (z > SHED && z < DECK) {
    const k = 1 - ease((z - SHED) / 0.1), q = s[4][s[4].length - 1], end = lastDeck(), c = end[4][0], y = shoulder(z), to = (p: P2, x: number, h: number): P2 => [mix(p[0], x, k), mix(p[1], h, k)];
    s[3] = s[3].map((p, i) => to(p, end[3][i][0], end[3][i][1] > 0.03 ? 0.03 + ((end[3][i][1] - 0.03) * (y - 0.03)) / (c[1] - 0.03) : end[3][i][1]));
    s[4] = s[4].map((p, i) => { const t = i / (s[4].length - 1); return t < 1 ? to(p, mix(c[0], q[0], t), mix(y, q[1], t)) : p; });
  }
  return s;
}
/** from here aft the fin's fairing stands on the boom's deck by itself; from there the deck has its last shape */
const SHED = 5.4, DECK = 5.95;
let deckEnd: P2[][] | undefined;
const lastDeck = () => (deckEnd ??= boom(DECK));
/** the deck's height at the boom's outer shoulder */
const shoulder = (z: number) => mix(0.155, lastDeck()[4][0][1], Math.min(1, Math.max(0, (z - SHED) / (DECK - SHED))));
/** the deck beside the fairing, from its inner edge `q` out */
const deck = (x: number, z: number, q: P2): number => mix(q[1], shoulder(z), Math.max(0, (x - q[0]) / (1.6 - q[0])));

/** points between the control points of one strip: \`sub\` to each interval, its ends left free */
let coarse = Infinity;
export function fine(p: P2[], sub: number): P2[] {
  const n = p.length, s = Math.min(dense(sub), sub * coarse), out: P2[] = [], end = (a: P2, b: P2, c: P2): P2 => [3 * a[0] - 3 * b[0] + c[0], 3 * a[1] - 3 * b[1] + c[1]];
  for (let i = 0; i < n - 1; i++) {
    const a = i ? p[i - 1] : end(p[0], p[1], p[2]), d = i < n - 2 ? p[i + 2] : end(p[n - 1], p[n - 2], p[n - 3]);
    out.push([...p[i]]);
    crRun(a, p[i], p[i + 1], d, 1, s, out);
  }
  out.push([...p[n - 1]]);
  return out;
}
/** rows made with at most `k` times the plain number of points, whatever the model's detail: to look heights up in */
export function roughly<T>(k: number, f: () => T): T { const was = coarse; coarse = k; try { return f(); } finally { coarse = was; } }
/** strips side by side as one row of points */
const row = (s: P2[][], sub: number[]): P2[] => s.flatMap((p, i) => { const f = fine(p, sub[i]); return i ? f.slice(1) : f; });
/** the i-th point of such a row, by itself */
function pick(s: P2[][], sub: number[], i: number): P2 {
  for (let k = 0; ; k++) {
    const p = s[k], m = p.length, n = dense(sub[k]);
    if (i > (m - 1) * n) { i -= (m - 1) * n; continue; }
    const j = Math.floor(i / n), u = i - j * n;
    if (!u) return [...p[j]];
    const end = (a: P2, b: P2, c: P2): P2 => [3 * a[0] - 3 * b[0] + c[0], 3 * a[1] - 3 * b[1] + c[1]];
    return crSeg(j ? p[j - 1] : end(p[0], p[1], p[2]), p[j], p[j + 1], j < m - 2 ? p[j + 2] : end(p[m - 1], p[m - 2], p[m - 3]), u / n, [0, 0]);
  }
}
const at = (r: P2[], z: number): P3[] => r.map(([x, y]) => [x, y, z]);

// --- meshes ---------------------------------------------------------------------------------------------------------------------------

export function mesh(pos: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
const d2 = (a: P3, b: P3) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
/** rows of points, one behind the other, each from the belly up (or the other way round with \`turn\`), joined by their shorter diagonals */
export function sheet(rows: P3[][], turn = false): THREE.BufferGeometry {
  const n = rows[0].length, idx: number[] = [], add = (a: number, b: number, c: number) => (turn ? idx.push(a, c, b) : idx.push(a, b, c));
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < n; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
    if (d2(rows[i][j], rows[i + 1][j + 1]) < d2(rows[i][j + 1], rows[i + 1][j])) { add(a, b, d); add(a, d, c); } else { add(a, b, c); add(b, d, c); }
  }
  return mesh(rows.flat(2), idx);
}
/** the strip between two rows that have different numbers of points */
export function zip(a: P3[], b: P3[], turn = false): THREE.BufferGeometry {
  const idx: number[] = [], add = (p: number, q: number, r: number) => (turn ? idx.push(p, r, q) : idx.push(p, q, r)), o = a.length;
  for (let i = 0, j = 0; i < a.length - 1 || j < b.length - 1; ) {
    if (j === b.length - 1 || (i < a.length - 1 && d2(a[i + 1], b[j]) <= d2(a[i], b[j + 1]))) { add(i, i + 1, o + j); i++; } else { add(i, o + j + 1, o + j); j++; }
  }
  return mesh([...a, ...b].flat(), idx);
}
/** a flat lid over a closed ring */
export function lid(r: P3[], turn = false): THREE.BufferGeometry {
  const f = THREE.ShapeUtils.triangulateShape(r.map((p) => new THREE.Vector2(p[0], p[1])), []), s = THREE.ShapeUtils.area(r.map((p) => new THREE.Vector2(p[0], p[1]))) > 0;
  return mesh(r.flat(), f.flatMap(([a, b, c]) => (turn === s ? [a, c, b] : [a, b, c])));
}
/** a closed piece turned so that its skin faces out */
export function outward(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), ix = g.index!, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), o = new THREE.Vector3().fromBufferAttribute(p, 0);
  let v = 0;
  for (let i = 0; i < ix.count; i += 3) { a.fromBufferAttribute(p, ix.getX(i)).sub(o); b.fromBufferAttribute(p, ix.getX(i + 1)).sub(o); c.fromBufferAttribute(p, ix.getX(i + 2)).sub(o); v += a.dot(b.cross(c)); }
  if (v < 0) for (let i = 0; i < ix.count; i += 3) { const k = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, k); }
  return g;
}
export const steps = (a: number, b: number, d: number) => { const n = Math.max(1, dense(Math.round((b - a) / d))); return range(n + 1, (i) => mix(a, b, i / n)); };

// --- the intake -----------------------------------------------------------------------------------------------------------------------

/** the lip's corners: the notch by the keel, the lower corner, the sharp outer edge, and its upper end by the body. Seen from above (or, on the outer side, from the side) it runs straight between them */
const LIP_K: P3 = [0.55, -0.654, -2.84], LIP_C: P3 = [1.181, -0.646, -3.239], LIP_E: P3 = [1.447, 0.052, -3.772], LIP_T: P3 = [1.03, 0.273, -3.303];
const SUB = { keel: 2, lo: 2, ed: 2, up: 2, rg: 2, back: 3, top: 3 };
const COWL = [SUB.lo, SUB.ed, SUB.up, SUB.rg];
/** the skin outside the intake at z: from the keel's edge under and round to the shoulder's notch */
const cowl = (z: number, left = false): P2[] => row(ribs(z, left), COWL), cowlAt = (i: number, z: number, left = false): P2 => pick(ribs(z, left), COWL, i);
/** the number of the control interval each of those points stands at */
const cowlU = (): number[] => S.flatMap((f, k) => { const n = f(0).length - 1, s = dense(COWL[k]), o = range(n * s, (i) => i / s); return k === S.length - 1 ? [...o, n] : o; }).map((u, i, a) => { let k = 0; for (let j = 1; j <= i; j++) if (a[j] < a[j - 1]) k += S[seg(a, j)](0).length - 1; return u + k; });
const seg = (a: number[], j: number) => { let s = -1; for (let i = 1; i <= j; i++) if (a[i] < a[i - 1]) s++; return s; };

/** where the lip stands along the jet at each of those points: the skin's points slide along it until they are on the lip's straight lines */
function lipLine(U: number[]): number[] {
  const corner = S[0](0).length - 1, edge = corner + S[1](0).length - 1, on = (p: number, q: P3, r: P3, k: number) => mix(q[2], r[2], Math.max(0, Math.min(1, (p - q[k]) / (r[k] - q[k]))));
  const z = U.map((u) => (u <= corner ? mix(LIP_K[2], LIP_C[2], u / corner) : u <= edge ? mix(LIP_C[2], LIP_E[2], (u - corner) / (edge - corner)) : -3.5));
  for (let it = 0; it < 14; it++) U.forEach((u, i) => { const p = cowlAt(i, z[i]), t = u <= corner ? on(p[0], LIP_K, LIP_C, 0) : u <= edge ? on(p[1], LIP_C, LIP_E, 1) : p[0] > LIP_T[0] ? on(p[0], LIP_E, LIP_T, 0) : on(p[0], LIP_T, [1.01, 0, LIP_Z], 0); z[i] = mix(z[i], t, 0.6); });
  z[0] = LIP_K[2];
  z[z.length - 1] = LIP_Z;
  return z;
}

/** the duct where its floor, outer wall and roof are a hand's breadth inside the lips (z -2.62), the same way round as the cowl */
const DUCT_Z = -2.62;
// prettier-ignore
const DUCT: [number, P2][] = [[0, [0.719, -0.545]], [1, [0.8, -0.553]], [4.6, [1.17, -0.562]], [5.6, [1.235, -0.55]], [6.6, [1.275, -0.505]], [8, [1.305, -0.43]], [19, [1.505, -0.02]], [22, [1.536, 0.07]], [24, [1.52, 0.135]], [26.5, [1.46, 0.195]], [29, [1.37, 0.238]], [34, [1.13, 0.246]], [35, [1.098, 0.225]]];
const duct = [0, 1].map((k) => through(DUCT.map((d) => d[0]), DUCT.map((d) => d[1][k])));
/** the duct goes on inwards to the engine in a bend: how far (z) from the lips, how far inboard, how far up, how much narrower */
const BEND: [number, number, number, number][] = [[-2.62, 0, 0, 1], [-2.35, -0.075, 0.0, 0.99], [-2.1, -0.18, 0.005, 0.97], [-1.8, -0.33, 0.03, 0.94], [-1.45, -0.5, 0.07, 0.9], [-1.1, -0.64, 0.12, 0.86]];

/** how far a point is under the skin of one section (below nought: outside it) */
function under(r: P2[], p: P2): number {
  let d = Infinity, ins = false;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    if (i < r.length - 1) d = Math.min(d, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t));
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((p[1] - a[1]) * dx) / dy) ins = !ins;
  }
  return ins ? d : -d;
}

export interface Intake { skin: THREE.BufferGeometry; duct: THREE.BufferGeometry; lip: P3[] }
/** an intake (built on the right; the left one's skin outside is its own): the skin back to COWL_Z, the lip, and the duct inside with the body's own wall */
function intake(left: boolean, inner = false): Intake {
  const U = cowlU(), n = U.length, zl = lipLine(U), J = dense(9), point = (i: number, z: number, own = 1): P3 => { const [x, y] = cowlAt(i, z, left); if (!left || own >= 1) return [x, y, z]; const r = cowlAt(i, z); return [mix(r[0], x, own), mix(r[1], y, own), z]; };
  // (each column of points starts at the lip's own z; they all end together. The lip itself is the same on both sides: the duct is)
  const out = range(J + 1, (j) => range(n, (i) => point(i, mix(zl[i], COWL_Z, j / J), j / 3))), tip = out[0];
  // (and the lip's upper edge is one straight line from the outer corner to the inner one)
  { let e = 0; tip.forEach((p, i) => { if (p[2] < tip[e][2]) e = i; }); const E0 = [...tip[e]], T0 = [tip[n - 2][0], tip[n - 2][1] - 0.004]; for (let i = e + 1; i < n - 1; i++) { const d = mix(E0[1], T0[1], (E0[0] - tip[i][0]) / (E0[0] - T0[0])) - tip[i][1]; for (let j = 0; j < J; j++) out[j][i][1] += d * Math.max(0, 1 - j / 4) ** 2; } }
  if (!inner) return { skin: sheet(out), duct: new THREE.BufferGeometry(), lip: tip };
  // (the body's wall: its foot runs along the keel's edge as far as the notch where the lip starts, then on the duct's floor)
  const D = dense(8), notch = LIP_K[2], foot = (z: number): P2 => { const k = trunk(z)[0]; return k[k.length - 1]; };
  const wallAt = (z: number): P2[] => {
    if (z <= LIP_Z + 1e-6) return nose(LIP_Z)[1];
    const p = W[0](z), q = foot(Math.min(z, notch)), k = z <= notch ? 1 : 1 - (z - notch) / (DUCT_Z - notch), d: P2 = [(q[0] - p[0][0]) * k, (q[1] - p[0][1]) * k];
    return p.map(([x, y], i): P2 => { const w = Math.max(0, 1 - i / 4); return [x + d[0] * w, y + d[1] * w]; });
  };
  const lowEdge = (z: number) => wallAt(z)[0], topEdge = (z: number): P2 => { const p = wallAt(z); return p[p.length - 1]; };
  // (past the lips' ends its two edges go a little behind the floor and the roof)
  const wallRow = (z: number): P3[] => {
    const p = row([wallAt(z)], [2]), n = p.length - 1, on = (i: number, j: number, d: number) => { const [a, b] = [p[i], p[j]], l = Math.hypot(a[0] - b[0], a[1] - b[1]); p[i] = [a[0] + ((a[0] - b[0]) * d) / l, a[1] + ((a[1] - b[1]) * d) / l]; };
    on(0, 1, Math.max(0, Math.min(0.012, (z - notch) * 0.15)));
    on(n, n - 1, Math.max(0, Math.min(0.012, (z - LIP_Z) * 0.15)));
    return at(p, z);
  };
  const wall = [...steps(LIP_Z, notch, 0.06), ...range(D, (j) => mix(notch, DUCT_Z, (j + 1) / D))].map(wallRow);
  // inside: from the lip's edge in to the duct's own section, falling away quickly at first
  const skin1 = cowl(DUCT_Z), inside = range(D + 1, (j) => range(n, (i): P3 => {
    const w = j / D, t = tip[i], z = mix(t[2], DUCT_Z, w), e = 1 - (1 - w) ** 1.7;
    if (!j) return t;
    if (i === 0) { const p = lowEdge(z), k = Math.min(1, w * 3); return [mix(t[0], p[0], k), mix(t[1], p[1], k), z]; }
    if (i === n - 1) { const p = topEdge(z), q: P2 = [duct[0](35), duct[1](35)], k = Math.max(0, w * 1.4 - 0.4); return [mix(p[0], q[0], k), mix(p[1], q[1], k), z]; }
    // (as far inside the skin at this z as it has got of its way to the duct's section, and always a wall's thickness under the skin)
    const r = roughly(1, () => cowl(z)), s = cowlAt(i, z), p: P2 = [s[0] + (duct[0](U[i]) - skin1[i][0]) * e, s[1] + (duct[1](U[i]) - skin1[i][1]) * e], t1 = 0.02 * Math.min(1, w * 4);
    for (let k = 0; k < 40 && under(r, p) < t1; k++) { p[0] += (1.05 - p[0]) * 0.04; p[1] += (-0.2 - p[1]) * 0.04; }
    return [p[0], p[1], z];
  }));
  const ring = [...wall[wall.length - 1].slice().reverse(), ...inside[D].slice(1)], c: P2 = [1.12, -0.18];
  const deep = steps(DUCT_Z, BEND[BEND.length - 1][0], 0.11).map((z) => { const [dx, dy, k] = [1, 2, 3].map((q) => through(BEND.map((b) => b[0]), BEND.map((b) => b[q]))(z)); return ring.map(([x, y]): P3 => [c[0] + (x - c[0]) * k + dx, c[1] + (y - c[1]) * k + dy, z]); });
  return { skin: sheet(out), duct: join([sheet(inside, true), sheet(wall), sheet(deep.map((r) => [...r, r[0]]), true), lid(deep[deep.length - 1], true)]), lip: tip };
}

// --- the body -------------------------------------------------------------------------------------------------------------------------

/** the flap's hinge line across the wing (z at x) */
export const flapHinge = (x: number) => 3.83 - 0.2392 * (x - 1.83);
/** the flap's inner end beside the body */
export const FLAP_IN = 1.8;
/** the joint between a tail boom and the tail end that turns with the tailplane (z at x) */
export const boomJoint = (x: number) => 5.95 + (1.55 - x) * 0.4286;

const MID = [SUB.keel, ...COWL, SUB.back, SUB.top], AFTS = [2, 2, 2, 1, 2, 1, 2, 3], BOOMS = [2, 2, 1, 2, 1, 2, 2];

/** both sides of a piece built for the right side */
const pair = (g: THREE.BufferGeometry) => [g, mirror(g)];

/** the glass: its normals are fitted over a hand's breadth, so that what it mirrors runs on without a ripple */
export function clearView(rows: P3[][]): THREE.BufferGeometry {
  const g = sheet(rows);
  g.computeVertexNormals();
  const m = rows[0].length, n = g.getAttribute('normal') as THREE.BufferAttribute, R = 0.2, src = Array.from(n.array), T = rows.map((r) => r.map((q) => Math.atan2(q[0], q[1] - 0.2)));
  // (a finer glass is fitted over as many points as a plain one)
  const step = Math.max(1, Math.round(dense(8) / 8));
  rows.forEach((r, a) => r.forEach((q, b) => {
    const M = [0, 0, 0, 0, 0, 0], V = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const s of [-1, 1]) for (let i = s < 0 ? a : a + step; i >= 0 && i < rows.length && Math.abs(rows[i][0][2] - q[2]) <= R; i += s * step) for (let j = b % step; j < m; j += step) {
      const o = rows[i][j], dz = o[2] - q[2], da = T[i][j] - T[a][b], d = Math.sqrt(d2(o, q)) / R;
      if (d >= 1) continue;
      const w = (1 - d * d) ** 2, k0 = (i * m + j) * 3;
      M[0] += w; M[1] += w * dz; M[2] += w * da; M[3] += w * dz * dz; M[4] += w * dz * da; M[5] += w * da * da;
      for (let k = 0; k < 3; k++) { const v = src[k0 + k]; V[k] += w * v; V[3 + k] += w * v * dz; V[6 + k] += w * v * da; }
    }
    const e = new THREE.Matrix3().set(M[0], M[1], M[2], M[1], M[3] + 1e-6, M[4], M[2], M[4], M[5] + 1e-6).invert().elements, o = [0, 1, 2].map((k) => e[0] * V[k] + e[3] * V[3 + k] + e[6] * V[6 + k]), l = Math.hypot(...o);
    n.setXYZ(a * m + b, o[0] / l, o[1] / l, o[2] / l);
  }));
  return join(pair(g));
}

export interface Hull { skin: THREE.BufferGeometry; glass: (out?: number) => THREE.BufferGeometry; duct: THREE.BufferGeometry; lip: P3[] }
/** the whole body, both sides, from the nose to the ends of the tail booms */
export function hull(): Hull {
  // the nose
  const zs = [-7.98, -7.94, -7.9, -7.85, -7.8, -7.74, -7.67, ...steps(-7.6, -6.3, 0.07), ...steps(-6.25, GLASS_Z[0], 0.025), ...steps(GLASS_Z[0], GLASS_K[0], 0.025).slice(1), ...steps(GLASS_K[0], GLASS_K[1], 0.065).slice(1), ...steps(GLASS_K[1], GLASS_Z[1], 0.025).slice(1), ...steps(GLASS_Z[1], -3.23, 0.03).slice(1)];
  const low = [...zs, LIP_Z].map((z) => at(row(nose(z).slice(0, 2), [2, 2]), z)), tip: P3 = [0, -0.119, NOSE_Z];
  const half = (left: boolean): THREE.BufferGeometry[] => {
  const right: THREE.BufferGeometry[] = [];
  right.push(sheet([low[0].map(() => tip), ...low]));
  const up = zs.map((z) => at(fine(nose(z)[2], 3), z));
  right.push(sheet([up[0].map(() => tip), ...up]));
  // over the intakes: the back joins the nose's, the keel runs on between them
  const J = dense(9), start = trunk(LIP_Z), backRow = (z: number) => at(row(trunk(z, left).slice(5, 7), [SUB.back, SUB.top]), z), keelRow = (z: number) => at(fine(trunk(z)[0], SUB.keel), z);
  start[0][0][0] = 0;
  right.push(zip(up[up.length - 1], backRow(LIP_Z)), sheet(range(J + 1, (j) => backRow(mix(LIP_Z, COWL_Z, j / J)))));
  right.push(sheet([...steps(LIP_Z, LIP_K[2], 0.06).slice(0, -1), ...range(J + 1, (j) => mix(LIP_K[2], COWL_Z, j / J))].map(keelRow)));
  right.push(intake(left).skin);
  // from the intakes to the flaps (underneath and on top apart: the wing stands between them)
  const mid = [...steps(COWL_Z, EDGE_K[1], 0.055), ...steps(EDGE_K[1], EDGE_K[2], 0.055).slice(1), ...steps(EDGE_K[2], ROOT_Z, 0.03).slice(1)], rest = steps(ROOT_Z, TRUNK_Z, 0.06), lower = (z: number) => at(row(trunk(z, left).slice(0, 3), MID.slice(0, 3)), z), upper = (z: number) => at(row(trunk(z, left).slice(3), MID.slice(3)), z);
  for (const f of [lower, upper]) right.push(sheet([...mid, ...rest.slice(1)].map(f)));
  // behind them: the body's own outline closes in beside the flap, and the wing's root runs on to the hinge line outside it
  const a = aft(AFT_Z), low1 = row(a.slice(0, 3), AFTS), up1 = row(a.slice(4), AFTS.slice(4)), z1 = flapHinge(FLAP_IN), K = 4;
  const S1 = fine(trunk(TRUNK_Z)[2], SUB.ed), S2 = fine(trunk(TRUNK_Z)[3], SUB.up), j1 = S1.findIndex((p) => p[0] > FLAP_IN + 0.012), j2 = S2.findIndex((p) => p[0] < FLAP_IN + 0.012);
  const under = (k: number): P3[] => { const w = k / K, z = mix(AFT_Z, z1, w), l = A[2](z), c = l[l.length - 1]; return [[c[0], c[1], z], ...range(S1.length - j1, (i): P3 => { const x0 = S1[j1 + i][0], q = mix(AFT_Z, flapHinge(x0), w), p = fine(rootEdge(q)[0], SUB.ed)[j1 + i]; return [p[0], p[1], q]; })]; };
  const over = (k: number): P3[] => { const w = k / K, z = mix(AFT_Z, z1, w), e = aft(z)[4][0]; return [...range(j2 < 0 ? S2.length - 1 : j2, (i): P3 => { const x0 = S2[i][0], q = mix(AFT_Z, flapHinge(x0), w), p = fine(rootEdge(q)[1], SUB.up)[i]; return [p[0], p[1], q]; }), [e[0], e[1], z]]; };
  const u0 = under(0), o0 = over(0);
  right.push(zip(lower(TRUNK_Z), [...at(low1, AFT_Z), ...u0.slice(1)]), zip(upper(TRUNK_Z), [...o0.slice(0, -1), ...at(up1, AFT_Z)]));
  right.push(sheet(range(K + 1, under)), sheet(range(K + 1, over)));
  // (its end wall, that the flap's round nose turns in front of)
  right.push(zip(over(K).slice().reverse(), under(K), true));
  const zb = [...range(K + 1, (k) => mix(AFT_Z, z1, k / K)), ...steps(z1, 4.3, 0.05).slice(1), ...steps(4.3, END_Z, 0.06).slice(1)];
  // (round the nozzle the body ends a little sooner than the booms begin: its teeth stand there)
  const ends = (row0: (z: number) => P3[]) => sheet(zb.map((z) => { const a = row0(z); if (z < END_Z - 1e-6) return a; const b = row0(BODY_END); return a.map((p, i): P3 => (Math.hypot(p[0], p[1] + 0.06) < 0.714 ? b[i] : p)); }));
  right.push(ends((z) => at(row(aft(z).slice(0, 3), AFTS), z)), ends((z) => at(row(aft(z).slice(4), AFTS.slice(4)), z)), sheet(zb.slice(K).map((z) => at(fine(aft(z)[3], AFTS[3]), z))));
  // the booms, on past the engine to the joint with the turning tail ends
  const M = dense(12), xs = row(boom(6.05), BOOMS).map((p) => boomJoint(p[0])), b = range(M + 1, (j) => { const o: P3[] = []; for (let i = 0; i < xs.length; i++) { const z = mix(END_Z, xs[i], j / M), p = pick(boom(z), BOOMS, i); o.push([p[0], p[1], z]); } o[o.length - 1] = [...o[0]]; return o; });
  right.push(sheet(b), lid(b[M].slice(0, -1)));
  return left ? right.map(mirror) : right;
  };
  const skin = join([...half(false), ...half(true)]), cowls = intake(false, true);
  const gz = zs.filter((z) => z >= GLASS_Z[0] - 1e-6 && z <= GLASS_Z[1] + 1e-6);
  const glass = (out = 0) => { const g = clearView(gz.map((z) => at(fine(nose(z)[3], 3), z))); if (out) push(g, out); return g; };
  return { skin: creased(skin), glass, duct: creased(join(pair(cowls.duct))), lip: cowls.lip };
}
/** the wing root's two edges on past the trunk's end */
const rootEdge = (z: number): [P2[], P2[]] => { const e = S[1](z), u = S[2](z); e[e.length - 1][0] = u[0][0] = ROOT; if (z <= TRUNK_Z + 1e-6) { const t = trunk(z); return [t[2], t[3]]; } return [e, u]; };
/** every point out along its own normal */
export function push(g: THREE.BufferGeometry, out: number): THREE.BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * out, p.getY(i) + n.getY(i) * out, p.getZ(i) + n.getZ(i) * out);
  return g;
}

/** the turning end of the right tail boom, out to the tailplane's root at STAB_X */
export const STAB_X = 1.695;
const TAIL_GAP = 0.009;
/** a tongue out of the boom's end into the turning tail end: nothing shows through the joint */
export function tongue(): THREE.BufferGeometry {
  const at = (x: number, d: number): P3 => {
    const z = boomJoint(x) + d, o = row(boom(boomJoint(x)), BOOMS), ys: number[] = [];
    o.forEach((p, i) => { const q = o[(i + 1) % o.length]; if ((p[0] - x) * (q[0] - x) <= 0 && p[0] !== q[0]) ys.push(mix(p[1], q[1], (x - p[0]) / (q[0] - p[0]))); });
    return [x, ys.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 0, z];
  };
  const x0 = Math.min(...row(boom(boomJoint(1.05)), BOOMS).map((p) => p[0])) + 0.006;
  return sheet(range(25, (i) => { const x = mix(x0, STAB_X, i / 24); return [at(x, -0.01), at(x, 0.03)]; }));
}
export function tailEnd(): THREE.BufferGeometry {
  const z7 = 7.3, ringAt = (z: number): P2[] => { const s = boom(z), y = foilAt(stab, STAB_X, depthOf(stab, STAB_X, z)); return [[STAB_X, y[1]], ...row([s[4], s[5], s[6]], [1, 2, 2]), ...row([s[0], s[1], s[2]], [2, 2, 1]).slice(1), [STAB_X, y[0]]]; };
  const x0 = ringAt(6.05).map((p) => p[0]), M = dense(16), Q = dense(5);
  const front = range(M + 1, (j) => x0.map((x, i): P3 => { const z = mix(boomJoint(x) + TAIL_GAP, z7, j / M), p = ringAt(z)[i]; return [p[0], p[1], z]; }));
  const end = front[M].map((p, i): P3 => { const x = p[0] + (x0[i] < 1.5 ? 0.07 : 0) * Math.max(0, (1.5 - p[0]) / 0.5); return [x, 0.012 - (1.7 - x) * 0.085, 7.9304 - 0.2435 * x]; });
  const rows = [...front, ...range(Q, (k) => front[M].map((p, i): P3 => { const w = (k + 1) / Q, e = end[i]; return [mix(p[0], e[0], w), mix(p[1], e[1], w), mix(p[2], e[2], w)]; }))];
  const face = front[0], o = join([sheet(rows), lid(face, true)]);
  return creased(o);
}

// --- the wings, the tailplanes and the fins --------------------------------------------------------------------------------------------

/** a surface: its two edges across the span, and its lower and upper side at a depth (0 leading edge, 1 trailing edge) */
export interface Plane { le: Fn; te: Fn; lo: (x: number) => number[]; hi: (x: number) => number[] }
const plane = (f: Foil, le: Fn, te: Fn): Plane => {
  const xs = f.x.map((v) => v / 1000), side = (t: number[][]) => { const c = DEPTH.map((_, j) => through(xs, t.map((r) => r[j] / 1000), true)); return (x: number) => c.map((q) => q(x)); };
  return { le, te, lo: side(f.lo), hi: side(f.hi) };
};
const depthRoot = DEPTH.map(Math.sqrt);
const inDepth = (v: number[], c: number) => through(depthRoot, v)(Math.sqrt(Math.max(0, c)));
export const foilAt = (p: Plane, x: number, c: number): [number, number] => [inDepth(p.lo(x), c), inDepth(p.hi(x), c)];
export const depthOf = (p: Plane, x: number, z: number) => (z - p.le(x)) / (p.te(x) - p.le(x));

/** the leading edge's sweep (33.6 degrees) runs from 2.45 m out to the tip; inboard of that the body's own edge takes over */
export const TIP = 5.345;
export const wing = plane(WING, through([2.375, 2.41, 2.45, 2.52, 2.7, TIP], [-0.022, -0.004, 0.022, 0.071, 0.191, 1.945], true), (x) => 4.8039 - 0.2517 * x);
export const stab = plane(STAB, through([1.695, 1.74, 1.8, 1.88, 1.96, 2.05, 3.42], [4.606, 4.606, 4.628, 4.688, 4.734, 4.794, 5.704]), (x) => 7.9304 - 0.2435 * x);
export const fin = plane(FIN, (y) => 3.334 + 1.0248 * y, (y) => 5.7248 + 0.5253 * y);

/** the flaps' inner ends carry the back of the landing gear's fairing: the upper and the lower side there, read off by place (mm) */
const IX = [1.81, 1.92, 2, 2.08, 2.14, 2.18, 2.22, 2.26, 2.3, 2.34, 2.42, 2.52], IZ = [3.7, 3.78, 3.84, 3.9, 3.95, 4, 4.05, 4.1, 4.15, 4.2, 4.25, 4.3, 4.35];
// prettier-ignore
const IHI = [[58, 57, 57, 58, 58, 59, 59, 59, 60, 60, 60, 61], [50, 50, 49, 48, 48, 48, 48, 47, 47, 47, 46, 46], [42, 42, 40, 38, 38, 37, 36, 35, 34, 33, 32, 33], [32, 30, 27, 25, 23, 22, 21, 19, 19, 18, 17, 17], [20, 17, 14, 11, 9, 8, 7, 6, 5, 4, 4, 4], [4, 2, -1, -4, -5, -6, -7, -8, -9, -10, -10, -9], [-12, -13, -16, -18, -20, -20, -21, -21, -21, -21, -21, -19], [-28, -29, -31, -33, -33, -34, -35, -35, -34, -33, -32, -28], [-44, -44, -45, -47, -48, -48, -49, -48, -47, -46, -44, -39], [-59, -60, -60, -62, -62, -62, -62, -61, -60, -58, -56, -50], [-75, -75, -76, -76, -76, -76, -76, -75, -73, -71, -68, -61], [-90, -90, -91, -91, -91, -90, -90, -88, -86, -83, -79, -71], [-105, -105, -105, -105, -104, -103, -102, -100, -98, -95, -90, -81]];
// prettier-ignore
const ILO = [[-294, -293, -292, -282, -257, -225, -170, -109, -89, -80, -64, -52], [-284, -283, -281, -270, -246, -217, -171, -104, -78, -70, -62, -50], [-274, -273, -271, -261, -239, -208, -162, -100, -77, -68, -60, -48], [-262, -258, -252, -239, -214, -179, -130, -93, -75, -66, -60, -47], [-242, -235, -222, -200, -175, -147, -114, -86, -73, -66, -59, -46], [-206, -196, -180, -162, -147, -129, -108, -88, -73, -66, -59, -46], [-173, -165, -152, -140, -130, -118, -104, -87, -74, -67, -60, -47], [-153, -147, -136, -126, -118, -111, -98, -84, -73, -68, -60, -49], [-140, -136, -125, -116, -108, -102, -91, -79, -72, -67, -59, -48], [-133, -127, -116, -106, -98, -92, -84, -76, -71, -65, -58, -50], [-124, -116, -105, -99, -93, -89, -85, -81, -78, -74, -70, -62], [-112, -108, -100, -100, -99, -98, -97, -95, -92, -88, -83, -74], [-111, -111, -111, -111, -110, -109, -108, -106, -104, -101, -96, -87]];
const inner = (t: number[][]) => { const c = IX.map((_, j) => through(IZ, t.map((r) => r[j] / 1000), true)); return (x: number, z: number) => through(IX, c.map((f) => f(z)))(x); };
const innerHi = inner(IHI), innerLo = inner(ILO);
/** how far out from the root the gear's fairing still shows under the wing */
const FADE = through([-0.1, 0.8, 1, 1.2, 1.6, 1.8, 2, 2.3, 3.7], [0.12, 0.12, 0.15, 0.2, 0.2, 0.15, 0.125, 0.1, 0.1]);
const ease = (t: number) => (t <= 0 ? 1 : t >= 1 ? 0 : (1 + Math.cos(Math.PI * t)) / 2);

/** the wing's lower and upper side at x out and z along */
export function wingAt(x: number, z: number, flap = false): [number, number] {
  const c = Math.max(0, Math.min(1, depthOf(wing, x, z))), y = foilAt(wing, x, c);
  if (x >= 2.62) return y;
  if (flap || (x < ROOT && z > TRUNK_Z)) {
    const k = Math.min(1, Math.max(0, (x - 2.42) / 0.12)), i: [number, number] = [innerLo(Math.min(x, 2.52), z), innerHi(Math.min(x, 2.52), z)];
    const hi = mix(i[1], y[1], k);
    // (the two sides meet at the trailing edge, wherever the table ends)
    return [Math.min(mix(i[0], y[0], k), hi - 0.006 - 0.12 * Math.max(0, 1 - c) * 0.3), hi];
  }
  const e = rootEdge(Math.max(z, ROOT_Z + 0.001)), r = foilAt(wing, ROOT, Math.max(0, Math.min(1, depthOf(wing, ROOT, z)))), lo = e[0][e[0].length - 1][1], hi = e[1][0][1];
  return [y[0] + (lo - r[0]) * ease((x - ROOT) / FADE(z)), y[1] + (hi - r[1]) * ease((x - ROOT) / 0.12)];
}

export type Point = (x: number, c: number) => [P3, P3];
const wingPoint = (flap: boolean): Point => (x, c) => { const z = mix(wing.le(x), wing.te(x), c), [a, b] = wingAt(x, z, flap); if (c <= 0) { const m = (a + b) / 2; return [[x, m, z], [x, m, z]]; } return [[x, a, z], [x, b, z]]; };
export const wingFixed = wingPoint(false), wingFlap = wingPoint(true);
export const stabPoint: Point = (x, c) => { const z = mix(stab.le(x), stab.te(x), c), [a, b] = foilAt(stab, x, c); return [[x, a, z], [x, b, z]]; };

/**
 * A stretch of a surface between two span stations and two lines across it. Its front is the leading edge, or a rounded nose where it is cut
 * behind a hinge; its back is the trailing edge or a flat wall. The ends are closed unless told otherwise.
 */
export function stretch(p: Point, xs: number[], c0: (x: number) => number, c1: (x: number) => number, o: { n?: number; nose?: number; ends?: [boolean, boolean] } = {}): THREE.BufferGeometry {
  const n = dense(o.n ?? 22), cut = xs.some((x) => c0(x) > 1e-6), R = 6, [e0, e1] = o.ends ?? [true, true];
  const rows = xs.map((x) => {
    const a = c0(x), b = c1(x), cs = range(n + 1, (i) => { const u = i / n; return mix(a, b, cut ? u : u * u * 0.55 + u * 0.45); });
    const q = cs.map((c) => p(x, c)), lo = q.map((k) => k[0]), hi = q.map((k) => k[1]), r: P3[] = [...lo.slice().reverse()];
    if (cut) {
      const [l, h] = [lo[0], hi[0]], d = Math.min(o.nose ?? 0.05, Math.hypot(h[0] - l[0], h[1] - l[1]) / 2);
      for (let k = 1; k < R; k++) { const t = (Math.PI * k) / R, u = (1 - Math.cos(t)) / 2; r.push([mix(l[0], h[0], u), mix(l[1], h[1], u), mix(l[2], h[2], u) - d * Math.sin(t)]); }
      r.push(...hi);
    } else r.push(...hi.slice(1));
    return r;
  });
  // (the back: a wall between the two sides)
  const g = [sheet(rows.map((r) => [...r, r[0]]), true)], m = rows[0].length;
  const cap = (r: P3[], turn: boolean) => { const idx: number[] = [], add = (a: number, b: number, c: number) => (turn ? idx.push(a, c, b) : idx.push(a, b, c)); for (let i = 0, j = m - 1; j - i > 1; ) { if (j - i > 1) { add(i, i + 1, j); i++; } if (j - i > 1) { add(i, j - 1, j); j--; } } return mesh(r.flat(), idx); };
  if (e0) g.push(cap(rows[0], false));
  if (e1) g.push(cap(rows[rows.length - 1], true));
  return outward(join(g));
}

/** the fin's foot on the body: its inner and its outer edge (x, y) at z, from its leading edge to the end of its fairing */
export const FOOT: P2 = [3.508, 5.97];
export function finFoot(z: number): [P2, P2] {
  const s = z <= END_Z ? aft(Math.max(z, AFT_Z))[5] : boom(Math.min(z, 5.7))[4], out = s[0], inn = s[s.length - 1];
  if (z < AFT_Z + 0.06) { const w = Math.max(0, (AFT_Z + 0.06 - z) / (AFT_Z + 0.06 - FOOT[0])), t: P2 = [1.44, 0.226]; return [[mix(inn[0], t[0], w), mix(inn[1], t[1], w)], [mix(out[0], t[0], w), mix(out[1], t[1], w)]]; }
  if (z <= SHED) return [inn, out];
  // (its outer edge comes in over the deck to the point at its end)
  const w = Math.max(0, (z - 5.7) / (FOOT[1] - 5.7)), x = through([SHED, 5.5, 5.6, 5.7, 5.8, 5.9, FOOT[1]], [1.628, 1.624, 1.612, 1.587, 1.543, 1.487, 1.45])(z), t = 1 - ease((z - SHED) / 0.12), edge: P2 = [x, deck(x, z, inn) - 0.004];
  return [w ? [mix(inn[0], 1.45, w ** 1.3), deck(mix(inn[0], 1.45, w ** 1.3), z, inn) - 0.004] : inn, [mix(out[0], edge[0], t), mix(out[1], edge[1], t)]];
}
/** where the rudder starts above the fairing, the top, and its hinge line */
export const RUDDER = { y0: 0.302, y1: 2.19, hinge: (y: number) => 5.43 + 0.5026 * (y - 0.3) };
// prettier-ignore
const LOW: { y: number; z: number[]; lo: number[]; hi: number[] }[] = [
  { y: 0.3, z: [3.641, 3.7, 3.8, 3.9, 4, 4.1, 4.2, 4.4, 4.6, 4.8, 5, 5.2, 5.4, 5.6, 5.7, 5.8, 5.882], lo: [1488, 1478, 1457, 1437, 1417, 1403, 1385, 1343, 1306, 1273, 1259, 1277, 1320, 1387, 1420, 1448, 1470], hi: [1492, 1505, 1526, 1542, 1554, 1566, 1577, 1596, 1617, 1633, 1642, 1634, 1601, 1560, 1533, 1505, 1476] },
  { y: 0.345, z: [3.688, 3.74, 3.8, 3.9, 4, 4.1, 4.2, 4.4, 4.6, 4.8, 5, 5.2, 5.4, 5.6, 5.7, 5.8, 5.906], lo: [1505, 1494, 1481, 1461, 1446, 1430, 1415, 1388, 1360, 1335, 1315, 1331, 1368, 1420, 1448, 1476, 1500], hi: [1509, 1519, 1533, 1549, 1561, 1573, 1583, 1603, 1624, 1641, 1650, 1644, 1615, 1575, 1552, 1529, 1506] },
];
const lowRows = LOW.map((r) => ({ y: r.y, z0: r.z[0], z1: r.z[r.z.length - 1], lo: through(r.z, r.lo.map((v) => v / 1000)), hi: through(r.z, r.hi.map((v) => v / 1000)) }));
/** the fin, by height: lower side here is the inner face, upper the outer one. Height 0 stands for the foot on the body, below that is inside it */
export const finPoint: Point = (y, c) => {
  const at1 = (r: (typeof lowRows)[number]): [P3, P3] => { const z = mix(r.z0, r.z1, c); return [[r.lo(z), r.y, z], [r.hi(z), r.y, z]]; };
  if (y < LOW[0].y - 1e-6) {
    const z = mix(FOOT[0], FOOT[1], c), t = at1(lowRows[0]), f = finFoot(z), w = Math.max(0, y / LOW[0].y), d = Math.max(0, -y);
    return [0, 1].map((s): P3 => { const u = t[s], v = f[s]; return [mix(v[0], u[0], w) + (s ? -d : d), mix(v[1], u[1], w) - d, mix(z, u[2], w)]; }) as [P3, P3];
  }
  if (y <= LOW[1].y + 1e-6) { const [p, q] = [at1(lowRows[0]), at1(lowRows[1])], w = Math.max(0, (y - LOW[0].y) / (LOW[1].y - LOW[0].y)); return [0, 1].map((s) => [mix(p[s][0], q[s][0], w), y, mix(p[s][2], q[s][2], w)]) as [P3, P3]; }
  const z = mix(fin.le(y), fin.te(y), c);
  if (y < 0.42) { const q = at1(lowRows[1]), w = (y - LOW[1].y) / (0.42 - LOW[1].y), t = foilAt(fin, 0.42, c); return [0, 1].map((s) => [mix(q[s][0], t[s], w), y, mix(q[s][2], mix(fin.le(0.42), fin.te(0.42), c), w)]) as [P3, P3]; }
  const [a, b] = foilAt(fin, y, c);
  return [[a, y, z], [b, y, z]];
};
/** the depth at which the line z crosses the fin at height y */
export const finDepth = (y: number, z: number) => { const [a, b] = [finPoint(y, 0)[0][2], finPoint(y, 1)[0][2]]; return (z - a) / (b - a); };

// --- places on the skin, for the parts that sit on it --------------------------------------------------------------------------------------

/** the outline's right half at z, belly to top (the wing's root left open); the left one is told apart at the shoulder */
export function outline(z: number, left = false): P2[] {
  if (z < LIP_Z) return row(nose(Math.max(z, -7.98)), [3, 3, 3, 3]);
  if (z <= TRUNK_Z) return row(trunk(z, left), [3, 3, 3, 3, 3, 3, 3]);
  if (z <= END_Z) return row(aft(z), [3, 3, 3, 3, 3, 3, 3, 3]);
  return row(boom(Math.min(z, 7.3)), [3, 3, 3, 3, 3, 3, 3]);
}
/** The body's end round the nozzle (its middle at height cy): sixty teeth, their roots on the skin's edge at END_Z, their points 8 cm further back, a few millimetres thick; and the dark lining behind them. */
export function endTeeth(cy: number): { teeth: THREE.BufferGeometry; lining: THREE.BufferGeometry } {
  const edge = (z: number) => { const o = outline(z).filter(([x, y]) => Math.hypot(x, y - cy) < 0.74 && x < 0.72); return (ang: number): number => { const c = Math.abs(Math.cos(ang)), s = Math.sin(ang); let best = 0.7; for (let i = 0; i + 1 < o.length; i++) { const [p, q] = [o[i], o[i + 1]], a = p[0] * s - (p[1] - cy) * c, b = q[0] * s - (q[1] - cy) * c; if (a * b <= 0 && a !== b) { const t = a / (a - b), x = mix(p[0], q[0], t), y = mix(p[1], q[1], t) - cy; if (y * s >= -1e-6) best = Math.hypot(x, y); } } return best; }; };
  const near = edge(BODY_END), before = edge(BODY_END - 0.08), N = 60, D = 0.08, T = 0.006, pos: number[] = [], lin: number[] = [];
  const put = (o: number[], ...p: P3[]) => { for (const q of p) o.push(...q); }, at = (k: number, w: number, d: number): P3 => { const a = -Math.PI / 2 + (k / N) * Math.PI * 2, r0 = near(a), r = r0 + Math.max(-0.02, Math.min(0, r0 - before(a))) * w - d; return [Math.cos(a) * r, cy + Math.sin(a) * r, BODY_END - 0.0005 + D * w]; };
  for (let k = 0; k < N; k++) {
    // (point to point with the petals' own teeth)
    const a = at(k, 0, 0), b = at(k + 1, 0, 0), m = at(k + 0.5, 0, 0), c = at(k + 0.5, 1, 0), a1 = at(k, 0, T), b1 = at(k + 1, 0, T), c1 = at(k + 0.5, 1, T);
    put(pos, a, m, c, m, b, c, b1, a1, c1, a, c, c1, a, c1, a1, c, b, b1, c, b1, c1);
    const i0: P3 = [a[0], a[1], BODY_END - 0.25], i1: P3 = [b[0], b[1], BODY_END - 0.25];
    const j = (k: number): P3 => { const a = -Math.PI / 2 + (k / N) * Math.PI * 2; return [Math.cos(a) * 0.6, cy + Math.sin(a) * 0.6, BODY_END - 0.25]; }, j0 = j(k), j1 = j(k + 1);
    put(lin, a1, b1, i1, a1, i1, i0, i0, i1, j1, i0, j1, j0);
  }
  // (beside the nozzle, between it and the booms' walls, the way in is closed by a dark wall)
  for (const s of [1, -1]) for (let k = 0; k < 12; k++) { const p = (k0: number, r: number): P3 => { const a = ((-26 + (k0 / 12) * 46) * Math.PI) / 180, w = r > 0.75 && (a < -0.36 || a > 0.27) ? 0.735 : r; return [s * Math.cos(a) * w, cy + Math.sin(a) * w, BODY_END - 0.01]; }, c = [p(k, 0.685), p(k, 0.86), p(k + 1, 0.86), p(k + 1, 0.685)]; put(lin, ...(s > 0 ? [c[0], c[1], c[2], c[0], c[2], c[3]] : [c[0], c[2], c[1], c[0], c[3], c[2]])); }
  const g = (p: number[]) => { const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.computeVertexNormals(); return o; };
  return { teeth: g(pos), lining: g(lin) };
}
/** the outline at a whole centimetre, kept: thousands of small parts, seams and paint marks ask for it */
const kept = new Map<number, P2[]>();
export function section(cm: number, left = false): P2[] {
  const k = cm * 2 + (left ? 1 : 0);
  let r = kept.get(k);
  if (!r) kept.set(k, (r = roughly(2, () => outline(cm / 100, left))));
  return r;
}
/** the body's height at x across and z along: its upper or its lower skin (from the two sections beside it) */
export function skinY(x: number, z: number, top: boolean): number {
  const q = z * 100, k = Math.floor(q + 1e-7), f = q - k, left = x < 0, ax = Math.abs(x), a = heightAt(section(k, left), ax, top);
  if (f < 1e-6) return a;
  const b = heightAt(section(k + 1, left), ax, top);
  return Number.isFinite(a) && Number.isFinite(b) ? mix(a, b, f) : heightAt(outline(z, left), ax, top);
}
// (asked for hundreds of thousands of times: each kept outline's pieces are sorted once into centimetre wide columns, and only
// the pieces in the column are looked at)
const columns = new WeakMap<P2[], number[][]>();
export function heightAt(r: P2[], ax: number, top: boolean): number {
  let cols = columns.get(r);
  if (!cols) {
    cols = [];
    for (let i = 0; i + 1 < r.length; i++) {
      const a = r[i][0], b = r[i + 1][0];
      if (a === b) continue;
      for (let c = Math.max(0, Math.floor(Math.min(a, b) * 100)), e = Math.floor(Math.max(a, b) * 100); c <= e; c++) (cols[c] ??= []).push(i);
    }
    columns.set(r, cols);
  }
  let best = top ? -Infinity : Infinity;
  for (const i of cols[Math.floor(ax * 100)] ?? []) {
    const a = r[i], b = r[i + 1];
    if ((a[0] - ax) * (b[0] - ax) > 0) continue;
    const y = mix(a[1], b[1], (ax - a[0]) / (b[0] - a[0]));
    if (top ? y > best : y < best) best = y;
  }
  return best;
}
/** how far out the body's side is at height y (the outermost skin) */
export function skinX(y: number, z: number): number {
  const r = outline(z);
  let best = 0;
  for (let i = 0; i + 1 < r.length; i++) {
    const [a, b] = [r[i], r[i + 1]];
    if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
    best = Math.max(best, mix(a[0], b[0], (y - a[1]) / (b[1] - a[1])));
  }
  return best;
}
/** the glass: its foot at z, and its top on the middle line */
export const glassFoot = (z: number): { w: number; y: number } => { const p = nose(z)[3][0]; return { w: p[0], y: p[1] }; };
export const glassTop = (z: number): number => { const p = nose(z)[3]; return p[p.length - 1][1]; };
/** a line of points up over the right half of the glass at z, foot to top */
export const glassLine = (z: number, sub = 3): P2[] => fine(nose(z)[3], sub);
