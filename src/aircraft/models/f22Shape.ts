// The F-22A's shape: the body with its two caret intakes, the wings, tailplanes and fins, built from the numbers in f22Skin.ts.
//
// The cross-sections were measured on a 3D model on Sketchfab, "F-22A Raptor" by manilov.ap (CC Attribution), and set to size on Lockheed
// Martin's own three-view drawing (Wikimedia Commons), which gives every outline from above and from the side: 18.92 m by 13.56 m, the
// leading edges swept 42 degrees and the trailing edges 17. Where the two differ the drawing is right. The nozzles, the doors and the small
// parts were looked up on photographs on Wikimedia Commons.
//
// The body is a set of strips that run along the jet between two of its edges (the sharp edge along the nose, the belly's corner, the
// wing's foot), so the edges stay sharp and everything between them smooth.

import * as THREE from 'three';
import { P2, P3, join, mirror, dense } from './kit';
import { creased } from './f16Shape';
import { through, fine, steps, sheet, zip, clearView, push, heightAt, Point } from './f35aShape';
import { strip, lately, plane, foilAt, depthOf, poly, keys, along } from './gripenShape';
import type { Strip } from './gripenSkin';
import { TOP, OUT, NOSE, BELLY, WALL, BOOM_UP, BOOM_LOW, WING, STAB, FIN } from './f22Skin';

export { creased } from './f16Shape';
export { sheet, zip, stretch, steps, through, push, mesh, lid } from './f35aShape';
export { foilAt, depthOf, poly, keys, along } from './gripenShape';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u); };
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const last = <T>(a: T[]): T => a[a.length - 1];
const put = (r: P2[], z: number): P3[] => r.map(([x, y]) => [x, y, z]);
const pair = (g: THREE.BufferGeometry) => [g, mirror(g)];
/** stations along the jet between a and b, about `d` apart, that include every place in `at` */
export const grid = (a: number, b: number, d: number, at: readonly number[] = []): number[] => { const k = [a, ...at.filter((z) => z > a + 1e-6 && z < b - 1e-6).sort((p, q) => p - q), b]; return k.flatMap((z, i) => (i ? steps(k[i - 1], z, d).slice(1) : [z])); };

// --- the edges ------------------------------------------------------------------------------------------------------------------------

/** the nose's tip; where the intakes' lips leave the nose's edge and where they end; where the wing's leading edge begins; where the booms and the engines' bays part; the tail's end */
export const NOSE_Z = -9.46, LIP_Z = -4.79, SHOULDER_Z = -3.83, WING_Z = -0.94, PART_Z = 5.6, TAIL_Z = 8.77;
/** the crease where the intakes' shoulders meet the body behind the cockpit */
export const CREASE = 0.9;
/** the engines' bays, across: their inner and outer wall, and their middle */
export const ENGINE = { x0: 0.177, x1: 1.175, x: 0.676 } as const;

/** a strip's row at z with points between its numbers, kept; to look heights up in (`plain`) without them */
let plain = false;
const rowOf = (o: Strip): ((z: number) => P2[]) => {
  const raw = strip(o), kept = new Map<number, (z: number) => P2[]>();
  return (z) => { const k = plain ? 0 : dense(1); let f = kept.get(k); if (!f) kept.set(k, (f = lately(k ? (q) => fine(raw(q), 1) : raw))); return f(z); };
};
/** one of the derived rows, kept the same way */
const keep = (f: (z: number) => P2[]): ((z: number) => P2[]) => { const kept = new Map<number, (z: number) => P2[]>(); return (z) => { const k = plain ? 0 : dense(1); let g = kept.get(k); if (!g) kept.set(k, (g = lately(f))); return g(z); }; };
const topR = rowOf(TOP), outAll = rowOf(OUT), noseR = rowOf(NOSE), belR = rowOf(BELLY), walR = rowOf(WALL), upR = rowOf(BOOM_UP), lowR = rowOf(BOOM_LOW), outR = (z: number) => outAll(Math.max(-4.8, z));

/** the body's edge from above: along the nose, out over the intake's upper lip, on to the wing's leading edge and back along the wing's foot */
export const edgeX = (z: number): number => (z <= LIP_Z ? last(topR(z))[0] : z < SHOULDER_Z ? mix(CREASE, last(outR(SHOULDER_Z))[0], (z - LIP_Z) / (SHOULDER_Z - LIP_Z)) : last(outR(Math.min(z, 6.4)))[0]);
const upTo = (r: P2[], x: number): P2[] => { const i = r.findIndex((p) => p[0] > x - 1e-4); if (i < 1) return i ? r : [r[0]]; const [a, b] = [r[i - 1], r[i]], t = clamp((x - a[0]) / (b[0] - a[0] || 1)); return [...r.slice(0, i), [x, mix(a[1], b[1], t)]]; };
const lineY = (r: P2[], x: number): number => { let i = 1, h = r.length - 1; while (i < h) { const m = (i + h) >> 1; if (r[m][0] < x) i = m + 1; else h = m; } const [a, b] = [r[i - 1], r[i]]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1))); };
/** the skin's height above and below, at x out and z along (inside the body's edge) */
export const upY = (x: number, z: number): number => {
  const y = x <= CREASE || z < LIP_Z ? lineY(topR(z), x) : lineY(outR(z), x);
  if (z <= PART_Z || x < ENGINE.x1) return y;
  const k = ease((z - PART_Z) / 0.6), b = lineY(upR(z), x);
  return z > 6.3 ? b : mix(y, b, k);
};
export const lowY = (x: number, z: number): number => {
  if (z < LIP_Z) return lineY(noseR(z), x);
  const y = x <= belR(z)[belR(z).length - 1][0] ? lineY(belR(z), x) : x <= last(walR(z))[0] ? lineY(walR(z), x) : mix(last(walR(z))[1], edgeLow(z), clamp((x - last(walR(z))[0]) / (edgeX(z) - last(walR(z))[0] || 1)));
  if (z <= PART_Z || x < ENGINE.x1) return y;
  const k = ease((z - PART_Z) / 0.6), b = lineY(lowR(z), x);
  return z > 6.3 ? b : mix(y, b, k);
};

/**
 * What the underside's height at x, z needs, quickly: the doors' linings ask for it millions of times, and building a row for each would take seconds.
 * The rows are kept every 5 mm; between two of them their points are mixed one by one, so the edges stay where they run.
 */
const STEP = 0.005;
const between = (row: (z: number) => P2[], z: number): [P2[], P2[], number] => { const i = Math.floor(z / STEP + 1e-7), t = z / STEP - i, a = row(i * STEP); if (t < 1e-6) return [a, a, 0]; const b = row((i + 1) * STEP); if (a.length === b.length) return [a, b, t]; const c = row(z); return [c, c, 0]; };
const lineIn = (row: (z: number) => P2[], x: number, z: number): number => { const [a, b, t] = between(row, z), X = (k: number) => mix(a[k][0], b[k][0], t), Y = (k: number) => mix(a[k][1], b[k][1], t); let i = 1, h = a.length - 1; while (i < h) { const m = (i + h) >> 1; if (X(m) < x) i = m + 1; else h = m; } const x0 = X(i - 1), y0 = Y(i - 1); return mix(y0, Y(i), clamp((x - x0) / (X(i) - x0 || 1))); };
const lastIn = (row: (z: number) => P2[], z: number): P2 => { const [a, b, t] = between(row, z), p = last(a), q = last(b); return [mix(p[0], q[0], t), mix(p[1], q[1], t)]; };
/** the underside at x, z ahead of the tail: the keel's between the intakes, the body's, and beside it the wing's */
export const under = (x: number, z: number): number => {
  if (z > LIP_Z && z < KEEL_Z && x < RIM(z)) return lineIn(keelRow, x, z);
  if (z < LIP_Z) return lineIn(noseR, x, z);
  const [ex, ey] = z < SHOULDER_Z ? [edgeX(z), 0] : lastIn(outR, Math.min(z, 6.4));
  if (z > -0.9 && x > ex - 0.03) return wingAt(x, z)[0];
  let y: number;
  if (x <= lastIn(belR, z)[0]) y = lineIn(belR, x, z);
  else {
    const w = lastIn(walR, z);
    if (x <= w[0]) y = lineIn(walR, x, z);
    else { const e = z < SHOULDER_Z ? last(outR(z))[1] : ey; y = mix(w[1], z <= WING_Z ? e : mix(e, foilW(ex, z)[0], ease((z - WING_Z) / 0.5)), clamp((x - w[0]) / (ex - w[0] || 1))); }
  }
  return z > 1 && x > 1.95 ? Math.min(y, wingAt(x, z)[0]) : y;
};

// --- the wings, tailplanes and fins ---------------------------------------------------------------------------------------------------

/** the wing's planform: the leading edge, the cut-off tip, the slanting corner behind it and the trailing edge */
export const TIP = 6.78, CORNER = 5.987, WING_IN = 2.2;
export const wingLe = (x: number) => WING_Z + 0.8975 * (x - WING_IN);
export const wingTe = (x: number) => (x <= CORNER ? 5.125 + 0.3185 * (CORNER - x) : 5.125 - 0.9697 * (x - CORNER));
export const wing = plane(WING, wingLe, wingTe);
/** thickness closes to the sharp front edge and to the thin rear one */
const closed = ([a, b]: P2, c: number, rear = 0.006): P2 => { const m = (a + b) / 2, k = Math.min(1, Math.sqrt(Math.max(0, c) / 0.02)), t = clamp((1 - c) / 0.12), h = ((b - a) / 2) * k, r = Math.min(h, rear / 2); return [m - mix(r, h, t), m + mix(r, h, t)]; };
const foilW = (x: number, z: number): P2 => { const c = clamp(depthOf(wing, x, z)); return closed(foilAt(wing, Math.max(1.96, x), c), c); };
/** the body's lower edge where it meets the wing: the sharp edge itself ahead of the wing, the wing's underside behind */
const edgeLow = (z: number): number => { const e = last(outR(Math.min(z, 6.4)))[1]; return z <= WING_Z ? e : mix(e, foilW(edgeX(z), z)[0], ease((z - WING_Z) / 0.5)); };
/** the wing's lower and upper side at x out and z along; beside the body it runs into the body's own skin */
export function wingAt(x: number, z: number): P2 {
  const y = foilW(x, z), j = edgeX(z), k = 1 - ease((x - j) / 0.42);
  if (k <= 0 || z < WING_Z) return y;
  const r = foilW(j, z), q = outR(Math.min(z, 6.4)), e = last(q), u = clamp((x - j) / 0.18);
  // (above, it leaves the body with the body's own slope: a hollow a few millimetres deep in place of a crease)
  const dip = u > 0 && u < 1 ? ((e[1] - lineY(q, e[0] - 0.03)) / 0.03) * 0.18 * u * (1 - u) ** 2 * clamp((z - wingLe(Math.max(x, WING_IN)) - 0.02) / 0.5) * clamp((6.2 - z) / 0.4) : 0;
  // (how far the two sides part there closes to the sharp front edge, but for the last few centimetres beside the body)
  const lo = (edgeLow(z) - r[0]) * k, hi = (e[1] - r[1]) * k + dip, m = (lo + hi) / 2, h = ((hi - lo) / 2) * mix(Math.min(1, Math.sqrt(Math.max(0, depthOf(wing, x, z)) / 0.03)), 1, k ** 12);
  return [y[0] + m - h, y[1] + m + h];
}
/** the wing by a place across `s` and a depth `c`: beside the body its stations slant along the wing's foot */
export const wingPoint: Point = (s, c) => {
  const z = mix(wingLe(Math.max(s, WING_IN)), wingTe(s), c), k = 1 - clamp((s - WING_IN) / 0.45), e = edgeX(Math.max(z, WING_Z)), x = s < WING_IN ? e + 1.2 * Math.max(-0.01, s - WING_IN) : s + (e - WING_IN) * k, [a, b] = wingAt(x, z);
  if (c <= 0) { const m = (a + b) / 2; return [[x, m, z], [x, m, z]]; }
  // (a row before the first one lies inside the body, a little below its skin: no hairline shows between the two)
  if (s < WING_IN && z < 6.2) { const lo = lowY(x, z) + 0.008, hi = upY(x, z) - 0.008, m = (lo + hi) / 2; return [[x, Math.min(Math.max(a, lo), Math.max(lo, m)), z], [x, Math.max(Math.min(b, hi), Math.min(hi, m)), z]]; }
  const lap = s < WING_IN + 1e-6 && b - a > 0.004 ? 0.001 : 0; // (and the first one lies a hair under the body's edge, which so draws the line between them)
  return [[x, a + lap, z], [x, b - lap, z]];
};
/** the hinge lines: leading-edge flap, flaperon and aileron; the split between the last two */
export const SPLIT = 4.55, LEF_IN = 2.52, FLAPERON_IN = 1.985, AILERON_OUT = 5.95;
export const lefHinge = (x: number) => -0.226 + 0.877 * (x - 2.495);
export const flapHinge = (x: number) => 4.435 + 0.324 * (4.52 - x);
export const aileronHinge = (x: number) => 4.406 + 0.3165 * (5.95 - x);

/** the tailplane: hexagonal, moving whole about a pin in the boom */
export const STAB_IN = 1.985, STAB_TIP = 4.46, STAB_BACK = 2.79, STAB_PIVOT: P3 = [1.96, -0.075, 7.32];
export const stab = plane(STAB, (x) => 6.425 + 0.8874 * (x - 2.994), (x) => (x >= STAB_BACK ? 8.998 + 0.305 * (4.373 - x) : 8.08 + 0.8675 * (x - 1.174)));
export const stabPoint: Point = (x, c) => { const z = mix(stab.le(x), stab.te(x), c), [a, b] = closed(foilAt(stab, Math.max(1.98, x), c), c, 0.005), m = (a + b) / 2; return c <= 0 ? [[x, m, z], [x, m, z]] : [[x, a, z], [x, b, z]]; };

/** the fin, in its own plane: `h` runs up its slant from the foot; it leans out 28.8 degrees */
export const CANT = (28.8 * Math.PI) / 180, FIN_FOOT: P2 = [1.497, 0.148], FIN_TOP = 3.107, RUDDER_LOW = 0.236;
export const finLe = (h: number) => 3.617 + 0.4484 * h, finTe = (h: number) => 7.755 - 0.4555 * h, rudderHinge = (h: number) => 6.69 - 0.4424 * (h - RUDDER_LOW);
const finS = plane(FIN, finLe, finTe);
/** a place on the fin: up its slant, out of its middle, along the jet */
export const finAt = (h: number, t: number, z: number): P3 => [FIN_FOOT[0] + h * Math.sin(CANT) + t * Math.cos(CANT), FIN_FOOT[1] + h * Math.cos(CANT) - t * Math.sin(CANT), z];
export const finHalf = (h: number, c: number) => closed(foilAt(finS, clamp(h / 3) * 3, clamp(c)), clamp(c), 0.006)[1] * (h > FIN_TOP - 0.03 ? Math.sqrt(Math.max(0, 1 - ((h - FIN_TOP + 0.03) / 0.031) ** 2)) : 1);
export const finPoint: Point = (h, c) => { const z = mix(finLe(h), finTe(h), c), t = c <= 0 ? 0 : finHalf(h, c); return [finAt(h, -t, z), finAt(h, t, z)]; };
export const finDepth = (h: number, z: number) => (z - finLe(h)) / (finTe(h) - finLe(h));

// --- the glass ------------------------------------------------------------------------------------------------------------------------

/** the glass and its frame from above: straight to a point in front and behind, a long curve between */
const GLASS_SIDE = keys([[-6.72, 0.312], [-6.4, 0.368], [-6.1, 0.41], [-5.7, 0.447], [-5.3, 0.464], [-4.9, 0.467], [-4.5, 0.448], [-4.1, 0.402]]);
const FRAME_SIDE = keys([[-6.7, 0.41], [-6.4, 0.46], [-6.1, 0.497], [-5.7, 0.53], [-5.2, 0.545], [-4.7, 0.538], [-4.3, 0.518], [-3.98, 0.487]]);
export const GLASS_Z: P2 = [-6.915, -3.95], FRAME_Z: P2 = [-7.05, -3.64];
export const GLASS_K: P2 = [-6.657, -4.175], FRAME_K: P2 = [-6.655, -4.0];
const FRAME_BACK = poly([[-4.0, 0.489], [-3.9, 0.27], [-3.64, 0]]);
export const glassX = (z: number) => (z <= GLASS_Z[0] || z >= GLASS_Z[1] ? 0 : z < GLASS_K[0] ? (GLASS_SIDE(GLASS_K[0]) * (z - GLASS_Z[0])) / (GLASS_K[0] - GLASS_Z[0]) : z > GLASS_K[1] ? (GLASS_SIDE(GLASS_K[1]) * (GLASS_Z[1] - z)) / (GLASS_Z[1] - GLASS_K[1]) : GLASS_SIDE(z));
export const frameX = (z: number) => (z <= FRAME_Z[0] || z >= FRAME_Z[1] ? 0 : z < FRAME_K[0] ? (FRAME_SIDE(FRAME_K[0]) * (z - FRAME_Z[0])) / (FRAME_K[0] - FRAME_Z[0]) : z > FRAME_K[1] ? FRAME_BACK(z) : FRAME_SIDE(z));
export const glassY = (x: number, z: number) => lineY(topR(z), x);

// --- the body -------------------------------------------------------------------------------------------------------------------------

/** the lips' corners: outer top (on the shoulder's edge), outer bottom, inner bottom, inner top (beside the nose) */
export const LIP = { zt: SHOULDER_Z, zb: -3.32, zi: -3.9, xi: 0.52, zn: -4.693, xn: 1.0 } as const;
/** where the belly's front edge runs back beside the nose's underside to its point */
export const RIM = poly([[-3.9, 0.52], [-3.07, 0.39], [-3.0, 0.355], [-2.96, 0.31], [-2.83, 0]]);
export const KEEL_Z = -2.83;
/** the nose's underside behind the lips: it narrows to a point between the intakes */
const SHIFT = keys([[LIP_Z, 0], [-4, 0.06], [-3.5, 0.11], [-3.25, 0.17], [-3.05, 0.29], [KEEL_Z, 0.5]]);
const KEEL_Y = poly([[LIP_Z, 0], [-3.3, -0.058], [KEEL_Z, -0.084]]);
/** (the nose's last row, its sides moved in by SHIFT; under the keel they run together to a rounded V, the same however fine the rows are) */
export const keelRow = (z: number): P2[] => {
  const s = SHIFT(z), k = KEEL_Y(z), r = noseR(LIP_Z), xl = last(r)[0], w = Math.max(0, 1 - s / xl), e = Math.min(0.03 * w, s * 0.6);
  return r.map(([x, y], i): P2 => { const a = x - s, b = x * w * 0.6, m = (a + b + Math.hypot(a - b, e)) / 2; return [i ? (i === r.length - 1 ? a : Math.max(0, Math.min(x, m - ((Math.hypot(s, e) - s) / 2) * (1 - x / xl)))) : 0, y + k * (1 - i / (r.length - 1))]; });
};

/** the side from the belly's corner up to the wing's foot, kept inside the body's edge */
const footY = (z: number) => (z <= SHOULDER_Z ? lineY(outR(z), edgeX(z)) : edgeLow(z));
const wallRow = keep((z: number): P2[] => {
  const r = walR(z), x = edgeX(z) - 0.012, y = footY(z) - 0.002;
  if (last(r)[0] <= x && last(r)[1] <= y) return r;
  const i = Math.max(1, r.findIndex((p) => p[0] > x || p[1] > y)), [a, b] = [r[i - 1], r[i]], t = Math.min((x - a[0]) / (b[0] - a[0] || 1), (y - a[1]) / (b[1] - a[1] || 1));
  return along([...r.slice(0, i), [mix(a[0], b[0], t), mix(a[1], b[1], t)]], r.length - 1);
});
/** from the wall's top out to the edge */
const ledgeRow = keep((z: number): P2[] => { const a = last(wallRow(z)), e = edgeX(z), y = footY(z); return range(5, (i): P2 => [mix(a[0], e, i / 4), mix(a[1], y, i / 4)]); });
/** the upper skin from the edge in to the middle, or to the glass */
const shoulderRow = keep((z: number): P2[] => { const r = outR(z), e = edgeX(z), n = r.length; return (z < SHOULDER_Z ? range(n, (i): P2 => { const x = mix(CREASE, e, (r[i][0] - CREASE) / (last(r)[0] - CREASE)); return [x, lineY(r, x)]; }) : r).slice().reverse(); });
const TIP_P: P2 = [0, -0.35];
const roofRow = keep((z: number): P2[] => { if (z <= NOSE_Z + 1e-6) return topR(z).map((): P2 => [...TIP_P]); const w = glassX(z), r = topR(z), R = last(r)[0]; return r.map(([x]): P2 => { const q = w + (x / (R || 1)) * (R - w); return [q, lineY(r, q)]; }).reverse(); });

export interface Hull { skin: THREE.BufferGeometry; glass: (out?: number) => THREE.BufferGeometry; duct: THREE.BufferGeometry; dark: THREE.BufferGeometry }

/** the engine's face at the end of the duct: an F119 is about 5.2 m long, counted from the nozzle's end */
export const FAN = { x: 0.53, y: 0.1, z: 2.02, r: 0.4 } as const;
/**
 * The duct's two bends, [z, x, y, half width, half height, squareness]: in and up over the weapon bay's front, down behind it, up to the fan. No straight line
 * leads from the mouth to the fan, as on the real jet.
 * GUESS: where the bends are and how flat the duct is there; no picture shows it. They are what the room between the bay's roof and the back allows.
 */
const BENDS = [[-1.1, 0.45, 0.165, 0.35, 0.22, 2.6], [0.824, 0.45, -0.27, 0.39, 0.19, 2.6], [FAN.z, FAN.x, FAN.y, FAN.r, FAN.r, 2]] as const;
/** up to here the duct runs straight back, beside the wall towards the nose */
const STRAIGHT = -2.95;
/** (it bends inward this much further back than it climbs: beside the hump of the weapon bay's roof between the ducts) */
const LATER = 0.35;
/** here it has climbed over the weapon bay's roof */
const OVER = -1.6;
/** the lowest its floor may run over the front of that roof */
const FLOOR = keys([[-3.15, -1.3], [-2.95, -1.03], [-2.8, -0.86], [-2.73, -0.775], [-2.6, -0.705], [-2.4, -0.65], [OVER, -0.55]]);
/** the teeth of the skin's rear edge over the nozzle, across the bay: [x, z] */
export const TEETH: readonly P2[] = [[ENGINE.x0, 6.077], [0.483, 6.29], [0.66, 6.11], [0.87, 6.29], [ENGINE.x1, 6.077]];
/** where the booms end behind */
export const boomEnd = (x: number) => 8.08 + 0.8675 * (x - ENGINE.x1);

export function hull(): Hull {
  const g: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  const corners = [...GLASS_Z, ...GLASS_K, SHOULDER_Z, WING_Z, KEEL_Z];
  const zn = [NOSE_Z, -9.455, -9.44, -9.42, -9.39, -9.35, -9.3, -9.24, ...grid(-9.17, LIP_Z, 0.085, corners)], zm = grid(LIP_Z, PART_Z - 0.1, 0.098, [...corners, LIP.zi, LIP.zb]);
  // the nose: its upper side out to the sharp edge, its lower side from the keel to it
  g.push(sheet(zn.map((z) => put(roofRow(z), z))), sheet(zn.map((z) => put(z <= NOSE_Z + 1e-6 ? noseR(z).map((): P2 => [...TIP_P]) : noseR(z), z))));
  // the back, with the intakes' shoulders beside it
  g.push(sheet(zm.map((z) => put(roofRow(z), z))), sheet(zm.map((z) => put(shoulderRow(z), z))));
  // the nose's underside on between the intakes
  const zk = grid(LIP_Z, KEEL_Z, 0.08);
  g.push(sheet(zk.map((z) => put(keelRow(z), z))));

  // the lips: where each line of the skin around the intake begins
  const wn = walR(-3).length, onWall = (i: number): number => { const u = i / (wn - 1); let z = mix(LIP.zb, LIP.zt, u); for (let k = 0; k < 6; k++) { const y0 = wallRow(LIP.zb)[0][1], y1 = last(wallRow(LIP.zt))[1]; z = mix(LIP.zb, LIP.zt, clamp((wallRow(z)[i][1] - y0) / (y1 - y0))); } return z; };
  const wz = range(wn, onWall);
  const wallAt = (i: number, z: number): P3 => { const p = wallRow(z)[i]; return [p[0], p[1], z]; };
  const za = -2.9, front = grid(0, 1, 0.11), tail = grid(za, PART_Z - 0.1, 0.098, [WING_Z]);
  g.push(sheet([...front.map((s) => range(wn, (i) => wallAt(i, mix(wz[i], za, s)))), ...tail.slice(1).map((z) => put(wallRow(z), z))]));
  g.push(sheet([...front.map((s) => range(5, (i): P3 => { const z = mix(LIP.zt, za, s), p = ledgeRow(z)[i]; return [p[0], p[1], z]; })), ...tail.slice(1).map((z) => put(ledgeRow(z), z))]));
  // (the belly: from the middle out; its front edge runs from the lip's outer corner in, then back along the rim)
  const bn = belR(-3).length, cx = last(belR(-3.3))[0], belFront = (x: number): number => { if (x >= LIP.xi) return mix(LIP.zi, LIP.zb, (x - LIP.xi) / (cx - LIP.xi)); let a: number = LIP.zi, b: number = KEEL_Z; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (RIM(m) > x) a = m; else b = m; } return (a + b) / 2; };
  const belAt = (x: number, z: number): P3 => [x, lineY(belR(z), x), z], bx = (i: number, z: number) => belR(z)[i][0];
  const zc = -2.6, bf = range(bn, (i) => { const x = bx(i, -3.2); return i === bn - 1 ? LIP.zb : belFront(x); });
  // (one of its lines ends right at the lip's inner corner)
  const ic = range(bn, (i) => i).reduce((m, i) => (Math.abs(bx(i, -3.2) - LIP.xi) < Math.abs(bx(m, -3.2) - LIP.xi) ? i : m), 0);
  const bellyPt = (i: number, z: number): P3 => { const k = 1 - ease((z + 3.3) / 0.7), x = mix(bx(i, z), i === ic ? LIP.xi : bx(i, z), k); return belAt(x, z); };
  bf[ic] = LIP.zi;
  g.push(sheet([...front.map((s) => range(bn, (i) => bellyPt(i, mix(bf[i], zc, s)))), ...grid(zc, PART_Z - 0.1, 0.098).slice(1).map((z) => put(belR(z), z))]));

  // the intake's wall towards the nose, with the slit between them; the slit's roof
  const roofAt = (x: number): P3 => { const z = mix(LIP_Z, SHOULDER_Z, (x - CREASE) / (edgeX(SHOULDER_Z) - CREASE)); return [x, lineY(outR(z), x), z]; }, top0 = roofAt(LIP.xn);
  // (near its top the wall stands back a little: the duct bends inward right behind it)
  const back = (s: number, z: number) => 0.034 * s * s * ease((z + 3.5) / 0.2) * ease((-2.85 - z) / 0.12);
  const inn = (s: number, z: number): P3 => { const x = z <= LIP.zi ? LIP.xi : RIM(z), b = lineY(belR(Math.max(z, -4.2)), x), h = mix(-0.045, top0[1], ease((LIP.zi - 0.3 - z) / 0.4)); return [x + (LIP.xn - LIP.xi) * s - back(s, z), mix(b, h, s), z]; }, iz = (s: number) => mix(LIP.zi, top0[2], s);
  const IN = 9;
  // (its lower edge is the belly's own)
  g.push(sheet([range(IN, (i) => inn(i / (IN - 1), iz(i / (IN - 1)))), ...range(ic, (k) => { const p = bellyPt(ic - 1 - k, bf[ic - 1 - k]); return range(IN, (i): P3 => { const s = i / (IN - 1); return [p[0] + (LIP.xn - LIP.xi) * s - back(s, p[2]), mix(p[1], -0.045, s), p[2]]; }); })], true));
  g.push(sheet(grid(LIP_Z, KEEL_Z, 0.2, [top0[2]]).map((z): P3[] => [[...last(keelRow(z)), z] as P3, z < top0[2] ? roofAt(mix(CREASE, LIP.xn, (z - LIP_Z) / (top0[2] - LIP_Z))) : inn(1, z)])));

  g.push(zip(put(keelRow(KEEL_Z), KEEL_Z), range(IN, (i): P3 => { const s = i / (IN - 1), p = bellyPt(0, bf[0]); return [p[0] + (LIP.xn - LIP.xi) * s, mix(p[1], -0.045, s), KEEL_Z]; })));

  // the lips themselves and the duct: four sides, each from corner to corner
  const rn = outR(-3.9).length, xe = edgeX(SHOULDER_Z), sides: P3[][] = [
    range(rn, (i) => roofAt(mix(LIP.xn, xe, i / (rn - 1)))),
    [roofAt(xe), ...range(wn, (i) => wallAt(wn - 1 - i, wz[wn - 1 - i]))],
    range(bn - ic, (i) => bellyPt(bn - 1 - i, bf[bn - 1 - i])),
    [...range(IN - 1, (i) => inn(i / (IN - 1), iz(i / (IN - 1)))), top0],
  ];
  const C = sides.map((q) => q[0]), un = (a: P3, b: P3): P3 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]; };
  // (inward from each side as seen from the front, and from each corner so that both its sides move in alike)
  const way = C.map((a, k): P2 => { const b = C[(k + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
  const miter = C.map((_, k): P2 => { const a = way[(k + 3) % 4], b = way[k], d = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / d, (a[1] + b[1]) / d]; });
  /** the mouth's outline moved in by `d` and back by `dz`, its corners rounded over `r` */
  const ring = (d: number, dz: number, r: number): P3[] => sides.flatMap((q, k) => {
    const j = (k + 1) % 4, len = q.map((p, i) => (i ? Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1], p[2] - q[i - 1][2]) : 0)).map((_, i, a) => a.slice(0, i + 1).reduce((m, v) => m + v, 0)), all = last(len);
    const at = (c: number): P3 => [C[c][0] + miter[c][0] * d, C[c][1] + miter[c][1] * d, C[c][2] + dz];
    const out = q.map((p, i): P3 => {
      const t = len[i] / all, m: P3 = [p[0] + d * mix(miter[k][0], miter[j][0], t), p[1] + d * mix(miter[k][1], miter[j][1], t), p[2] + dz];
      const first = len[i] < all / 2, e = first ? len[i] : all - len[i], c = first ? k : j;
      if (r <= 0 || e >= r) return m;
      const K = at(c), a = un(C[c], C[(c + 3) % 4]), b = un(C[c], C[(c + 1) % 4]), u = first ? 0.5 + (0.5 * e) / r : 0.5 - (0.5 * e) / r, own = first ? b : a;
      return [0, 1, 2].map((v) => K[v] + (1 - u) ** 2 * a[v] * r + u ** 2 * b[v] * r + (m[v] - K[v] - own[v] * e) * (e / r)) as P3;
    });
    // (never through the shoulder above it, which is thin at its edge)
    return out.slice(0, -1).map((p): P3 => (d < 0.015 ? p : [p[0], Math.min(p[1], upY(Math.min(p[0], edgeX(p[2])), p[2]) - Math.min(0.02, d * 0.5)), p[2]]));
  });
  const shut = (r: P3[]) => [...r, r[0]];
  g.push(sheet([ring(0, 0, 0), ring(0.004, -0.005, 0.01), ring(0.01, -0.007, 0.02), ring(0.017, -0.004, 0.03), ring(0.024, 0.008, 0.045), ring(0.038, 0.06, 0.07), ring(0.054, 0.12, 0.1), ring(0.066, 0.18, 0.13), ring(0.07, 0.22, 0.14)].map(shut)));
  const mouth = ring(0.07, 0.22, 0.14), c0 = mouth.reduce((m, p) => [m[0] + p[0] / mouth.length, m[1] + p[1] / mouth.length, 0], [0, 0, 0]), ang = mouth.map((p) => Math.atan2(p[1] - c0[1], p[0] - c0[0]));
  /** the point at angle `a` on a bend's cross-section */
  const oval = ([, x, y, w, h, n]: (typeof BENDS)[number], a: number): P2 => { const c = Math.cos(a), s = Math.sin(a), r = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n); return [x + c * r * w, y + s * r * h]; };
  const rows = [0, 0.015, 0.035, ...range(33, (i) => 0.06 + (0.94 * i) / 32)].map((t) => mouth.map((p, i): P3 => {
    const z = mix(p[2], FAN.z, t), j = z < BENDS[0][0] ? 0 : z < BENDS[1][0] ? 1 : 2, from = j ? oval(BENDS[j - 1], ang[i]) : p, z0 = j ? BENDS[j - 1][0] : Math.max(p[2], STRAIGHT);
    const to = oval(BENDS[j], ang[i]), k = ease((z - z0) / (BENDS[j][0] - z0)), x = mix(from[0], to[0], j ? k : ease((z - z0 - LATER) / (BENDS[0][0] - z0 - LATER))), y = mix(from[1], to[1], j ? k : ease((z - z0) / (OVER - z0)));
    const fl = FLOOR(z), up = fl + (y - fl + Math.hypot(y - fl, 0.04)) / 2;
    // (it stays inside the skin)
    // (and a finger's breadth further off the hump of the bay's roof)
    const off = j ? 0 : 0.016 * Math.exp(-(((z + 2.72) / 0.13) ** 2)) * ease((0.95 - x) / 0.25);
    return [x + off, Math.min(j || z < -3.15 ? y : mix(y, up, ease((z + 3.15) / 0.15) * ease((-1.5 - z) / 0.1)), upY(Math.min(x, edgeX(z)), z) - mix(0.02, 0.05, ease(t / 0.12))), z];
  }));
  const duct = creased(sheet(rows.map(shut)), 50);

  // the tail: from PART_Z on the skin runs in three lanes, the beam in the middle, the engine's bay, and the boom outside it
  const lanes = (y: (x: number, z: number) => number, row: (z: number) => P2[], up: boolean) => {
    const z0 = PART_Z - 0.1, e = edgeX(z0);
    const xa = [0, 0.05, 0.1, 0.14, ENGINE.x0], xb = [...new Set([...grid(ENGINE.x0, ENGINE.x1, 0.06, TEETH.map((p) => p[0]))])], xc = grid(ENGINE.x1, e, 0.07);
    const across = [...xa, ...xb.slice(1), ...xc.slice(1)], first = put(across.map((x): P2 => [x, y(x, PART_Z)]), PART_Z), r0 = put(row(z0), z0);
    g.push(zip(up ? r0 : r0, up ? first.slice().reverse() : first));
    const lane = (xs: number[], end: (x: number) => number, d: number) => { const n = Math.max(2, Math.round((end(xs[0]) - PART_Z) / d)); const rows = range(n + 1, (i) => xs.map((x): P3 => { const z = mix(PART_Z, end(x), i / n), q = x >= e - 1e-6 ? edgeX(Math.min(z, 6.4)) : x; return [q, y(q, z), z]; })); g.push(sheet(up ? rows.map((r) => r.reverse()) : rows)); };
    lane(xa, () => 6.1, 0.1);
    lane(xb, poly(TEETH), 0.08);
    lane(xc, (x) => boomEnd(x), 0.09);
  };
  const upperRow = (z: number) => [...shoulderRow(z), ...roofRow(z).slice(1)], lowerRow = (z: number) => [...belR(z), ...wallRow(z).slice(1), ...ledgeRow(z).slice(1)];
  lanes(upY, upperRow, true);
  lanes(lowY, lowerRow, false);
  // the booms' walls: towards the nozzle, and outside over the tailplane's root
  const wall = (x: (z: number) => number, z0: number, z1: number, turn: boolean) => g.push(sheet(grid(z0, z1, 0.12).map((z) => range(4, (i): P3 => [x(z), mix(lowY(x(z), z), upY(x(z), z), i / 3), z])), turn));
  wall(() => ENGINE.x1, 6.0, boomEnd(ENGINE.x1), true);
  wall((z) => edgeX(Math.min(z, 6.4)), 5.2, boomEnd(1.95), false);

  const skin = creased(join(g.flatMap(pair)));
  const gz = [GLASS_Z[0], -6.905, -6.89, -6.86, ...grid(-6.82, -4.04, 0.07, [...GLASS_K]), -4, -3.97, -3.957, GLASS_Z[1]];
  const glass = (out = 0) => { const q = clearView(gz.map((z) => { const w = glassX(z); return put(range(17, (i): P2 => { const x = w * (1 - i / 16); return [x, lineY(topR(z), x)]; }), z); })); if (out) push(q, out); return q; };
  return { skin, glass, duct: join(pair(duct)), dark: dark.length ? creased(join(dark.flatMap(pair))) : new THREE.BufferGeometry() };
}

// --- places on the skin, for the parts that sit on it --------------------------------------------------------------------------------------

/** the outline's right half at z, belly to top (the wing's root closed; straight across the intake's mouth) */
export function outline(z: number): P2[] {
  const q = Math.max(NOSE_Z, z);
  if (q <= LIP_Z) return [...noseR(q), ...topR(q).slice().reverse().slice(1)];
  const up = [...shoulderRow(Math.min(q, 6.3)), ...topR(Math.min(q, 6.3)).slice().reverse().slice(1)];
  if (q < -3.9) return [...keelRow(q), ...up];
  if (q > PART_Z) { const e = edgeX(Math.min(q, 6.4)), xs = [0, 0.1, ENGINE.x0, 0.4, 0.68, 0.95, ENGINE.x1, ...steps(1.3, e, 0.13)]; return [...xs.map((x): P2 => [x, lowY(x, Math.min(q, 6.29))]), ...xs.slice().reverse().map((x): P2 => [x, upY(x, Math.min(q, 6.29))])]; }
  return [...belR(q), ...wallRow(q).slice(1), ...ledgeRow(q).slice(1), ...up.slice(1)];
}
const kept = new Map<number, P2[]>();
/** the outline at a whole centimetre, kept */
export function section(cm: number): P2[] {
  let r = kept.get(cm);
  if (!r) { const was = plain; plain = true; try { r = outline(cm / 100); } finally { plain = was; } kept.set(cm, r); };
  return r;
}
/** the body's height at x across and z along: its upper or its lower skin */
export function skinY(x: number, z: number, up: boolean): number { return heightAt(outline(z), Math.abs(x), up); }
/** how far out the body's side is at height y (the outermost skin) */
export function skinX(y: number, z: number): number {
  const r = section(Math.round(z * 100));
  let best = 0;
  for (let i = 0; i + 1 < r.length; i++) {
    const [a, b] = [r[i], r[i + 1]];
    if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
    best = Math.max(best, mix(a[0], b[0], (y - a[1]) / (b[1] - a[1])));
  }
  return best;
}
