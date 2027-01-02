// The MiG-31BM's shape: the nose with its two cockpits under metal hoods, the two raked box intakes beside them, the flat body with the engines,
// the wings, tailplanes, fins and ventral fins, built from the numbers in mig31Skin.ts.
//
// Measured on "MiG - 31" (its name is in Cyrillic letters) by tnikita (CC Attribution, Sketchfab): places on its surface, read off every few
// centimetres. Checked against two photographs of MiG-31BMs in service on Wikimedia Commons, one from straight below ("Merlion86 IMG 0210", Fedor
// Leukhin) and one from the side ("RF-92369 - 86 blue", Alan Wilson), whose cameras were solved: the outlines agree within a few centimetres.
//
// The body is a set of strips that run along the jet between two of its edges. Ahead of JOIN_Z the intakes are boxes of their own, a hand's breadth
// off the fuselage, with a wedge in the slot between them; behind it everything is one flat body.

import * as THREE from 'three';
import { P2, P3, join, mirror, dense } from './kit';
import { creased } from './f16Shape';
import { cut, below, type Plane } from './f16Gear';
import { fine, steps, sheet, mesh, Point } from './f35aShape';
import { strip, lately, plane, foilAt, keys, poly } from './gripenShape';
import type { Strip } from './gripenSkin';
import { FORE, CAP, HUMP, DECK, FLANK, BELLY, WING } from './mig31Skin';

export { creased } from './f16Shape';
export { sheet, zip, stretch, steps, push, mesh, lid, outward } from './f35aShape';
export { keys, poly, along } from './gripenShape';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u); };
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const last = <T>(a: T[]): T => a[a.length - 1];
const put = (r: P2[], z: number): P3[] => r.map(([x, y]) => [x, y, z]);
const pair = (g: THREE.BufferGeometry) => [g, mirror(g)];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** stations along the jet between a and b, about `d` apart, that include every place in `at` */
export const grid = (a: number, b: number, d: number, at: readonly number[] = []): number[] => { const k = [a, ...at.filter((z) => z > a + 1e-6 && z < b - 1e-6).sort((p, q) => p - q), b]; return k.flatMap((z, i) => (i ? steps(k[i - 1], z, d).slice(1) : [z])); };

// --- the edges ------------------------------------------------------------------------------------------------------------------------

/** the radome's tip and that of the boom on it; where the windscreen begins; where the belly's own strip takes over from the nose; the roof's front edge; where the intake boxes join the body; the body's rear end */
export const NOSE_Z = -11.68, BOOM_Z = -12.53, SCREEN_Z = -7.72, KEEL_Z = -4.95, MOUTH_Z = -5.87, JOIN_Z = -3, END_Z = 8.84;
/** the engine's middle at the nozzle */
export const ENGINE = { x: 0.735, y: -0.08 } as const;

const foreR = lately(strip(FORE)), capR = lately(strip(CAP)), humpR = lately(strip(HUMP)), deckR = lately(strip(DECK)), flankR = lately(strip(FLANK));
/** the belly's folds run straight from station to station */
const bellyRow = (z: number): P2[] => {
  const Z = BELLY.z, n = Z.length, t = z * 1000;
  let i = 1;
  while (i < n - 1 && Z[i] < t) i++;
  const u = clamp((t - Z[i - 1]) / (Z[i] - Z[i - 1])), a = BELLY.p[i - 1], b = BELLY.p[i];
  return range(a.length / 2, (k): P2 => [mix(a[2 * k], b[2 * k], u) / 1e4, mix(a[2 * k + 1], b[2 * k + 1], u) / 1e4]);
};
/** the rear grooves run out ahead in a clean ramp between these two places (the photograph "bn99 2020"), the inner edge of the inner one slanting a little */
const RAMP: P2 = [2.16, 2.5], RAMP_X: readonly (number | null)[] = [null, 0.135, 0.17, 0.2, 0.243, null, null, null, null, null, null, null, null];
const bellyR = lately((z: number): P2[] => {
  if (z <= 2.05 || z >= RAMP[1]) return bellyRow(z);
  const flat = bellyRow(2.05), end = bellyRow(RAMP[1]), start = end.map(([x], k): P2 => { const q = RAMP_X[k] ?? x; return [q, mix(-0.992, -0.977, q / 0.73)]; });
  const [a, b, u] = z < RAMP[0] ? [flat, start, (z - 2.05) / (RAMP[0] - 2.05)] : [start, end, (z - RAMP[0]) / (RAMP[1] - RAMP[0])];
  const w = z < RAMP[0] ? u : u * u * (3 - 2 * u);
  return a.map(([x, y], k): P2 => [mix(x, b[k][0], u), mix(y, b[k][1], w)]);
});
const lineY = (r: P2[], x: number): number => { let i = 1; while (i < r.length - 1 && r[i][0] < x) i++; const [a, b] = [r[i - 1], r[i]]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1))); };

/** rows kept for each amount of detail (a jet far away is built with fewer points) */
const keep = (f: (z: number) => P2[]): ((z: number) => P2[]) => { const kept = new Map<number, (z: number) => P2[]>(); return (z) => { const k = dense(100); let g = kept.get(k); if (!g) kept.set(k, (g = lately(f))); return g(z); }; };
/** the windscreen's flat pane ends here, and the hood's round roof begins */
const PANE_END = -6.625;
/** windscreen, hoods and spine: from the foot to the crest; along the flat pane its edge stays sharp */
const humpF = keep((z: number): P2[] => { const r = humpR(z); return z < PANE_END + 0.05 ? [...fine(r.slice(0, 10), 2), ...fine(r.slice(9), 2).slice(1)] : fine(r, 2); });
/** the nose's side from the keel (behind KEEL_Z, from the belly's edge) to the foot of the canopy */
const noseF = keep((z: number): P2[] => fine(foreR(z), 2));
const sideF = keep((z: number): P2[] => fine([last(bellyR(z)), ...foreR(z).slice(9)], 2));

// --- the slot between fuselage and intake ------------------------------------------------------------------------------------------------

/** the box's inner wall: its face towards the fuselage and the one in the duct */
export const WALL: P2 = [0.744, 0.77];
/** the wedge that fills the slot: its upper and its lower face where they meet the box */
const wedgeUp = keys([[-5.25, 0.42], [-5.2, 0.455], [-5, 0.51], [-4.7, 0.58], [-4.4, 0.65], [-4, 0.74], [-3.6, 0.8], [-3.2, 0.843], [JOIN_Z, 0.852]]), wedgeLow = keys([[-5.25, 0.42], [-5.2, 0.375], [-5, 0.3], [-4.7, 0.23], [-4.4, 0.16], [-4, 0.06], [-3.6, -0.2], [-3.18, -0.409]]);
/** where the fuselage's side is at height y, above its widest place */
const foreX = (y: number, z: number): number => { const r = foreR(z); let i = r.length - 1; while (i > 10 && r[i - 1][1] > y) i--; const [a, b] = [r[i - 1], r[i]]; return mix(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1] || 1))); };
/** the wedge's upper face, from the fuselage out to the box; at JOIN_Z it has become the deck */
const wedgeY = (x: number, z: number): number => wedgeUp(z) + (lineY(deckR(JOIN_Z), x) - lineY(deckR(JOIN_Z), WALL[0])) * ease((z + 3.7) / 0.7);
const wedgeRow = (z: number, xs: number[]): P2[] => { const w = wedgeUp(z), x0 = mix(foreX(w, z) - 0.004, humpR(JOIN_Z)[0][0], ease((z + 3.5) / 0.5)); return xs.map((t): P2 => { const x = Math.max(x0, t); return [x, wedgeY(x, z)]; }); };

// --- the intake boxes ----------------------------------------------------------------------------------------------------------------------

/** the outer wall's raked front edge: where along z it stands at height y */
export const lipZ = poly([[-0.7, -3.43], [-0.5, -3.82], [-0.3, -4.22], [-0.1, -4.58], [0.1, -4.95], [0.3, -5.31], [0.5, -5.67], [0.61, MOUTH_Z]]);
/** the inner wall's front edge, [z, y] from the roof down: measured through the model's camera */
const INNER: readonly P2[] = [[MOUTH_Z, 0.735], [-5.63, 0.45], [-5.44, 0.355], [-5.25, 0.29], [-4.91, 0.21], [-4.49, 0.13], [-4.2, 0.075], [-4.02, 0.02], [-3.87, -0.06], [-3.77, -0.16], [-3.62, -0.31], [-3.52, -0.47], [-3.45, -0.6], [-3.4, -0.69]];
/** the roof: the height of its inner and its outer edge, and the underside, which is the first of the ramps */
const roofIn = keys([[MOUTH_Z, 0.735], [-5.6, 0.757], [-5, 0.805], [-4.4, 0.833], [-3.6, 0.853], [JOIN_Z, 0.852]]), roofOut = keys([[MOUTH_Z, 0.703], [-5.6, 0.7], [-5, 0.7], [-4.4, 0.695], [-3.6, 0.688], [JOIN_Z, 0.688]]);
const rampY = keys([[MOUTH_Z, 0.72], [-5.6, 0.705], [-5, 0.682], [-4.4, 0.61], [-4, 0.555], [-3.6, 0.5], [-3.2, 0.45], [-2.8, 0.41], [-2.4, 0.385]]);
const roofY = (x: number, z: number): number => { const t = clamp((x - WALL[0]) / (1.58 - WALL[0])), y = mix(roofIn(z), roofOut(z), t); return mix(y, lineY(deckR(JOIN_Z), x), ease((z + 3.6) / 0.6)); };
/** the wall draws in towards its front edge */
const drawn = (d: number) => 0.09 * (1 - clamp(d / 0.75)) ** 2;

/** the corner between the body's side and its flat back; under the fins it is out of sight */
const corner = (z: number): P2[] => { const s = last(flankR(z)), d = last(deckR(z)), e = deckR(z)[10], m = (d[1] - e[1]) / (d[0] - e[0] || 1), c: P2 = z > 5 ? [(s[0] + d[0]) / 2, (s[1] + d[1]) / 2] : [Math.max(s[0], d[0]) - 0.006, d[1] + m * (s[0] - d[0]) + 0.004]; return range(6, (i): P2 => { const t = i / 5, a = (1 - t) ** 2, b = 2 * t * (1 - t), k = t * t; return [a * s[0] + b * c[0] + k * d[0], a * s[1] + b * c[1] + k * d[1]]; }); };

/** a part that is let into the skin: a ramp that starts `deep` at its front edge and comes back to the surface at its end */
interface Dip { x: P2; z: P2; deep: number }
/** the bleed air's outlets behind the ramps: one in the box's roof, one in the slot beside the fuselage */
export const VENT: Dip = { x: [0.87, 1.545], z: [-3.48, -3.02], deep: 0.1 }, SLOT_VENT: Dip = { x: [0.53, 0.718], z: [-3.7, -3.06], deep: 0.12 };
const dip = (o: Dip, z: number) => (z < o.z[0] || z > o.z[1] ? 0 : o.deep * (1 - (z - o.z[0]) / (o.z[1] - o.z[0])));
/** a sheet over a grid of x and z with such a ramp let into it, its walls included; the wall at its front is returned by itself */
function dipped(o: Dip, xs: number[], zs: number[], at: (x: number, z: number) => number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const e = 1e-4, X = [...xs.filter((x) => x < o.x[0] - 0.01), o.x[0], o.x[0] + e, ...xs.filter((x) => x > o.x[0] + 0.01 && x < o.x[1] - 0.01), o.x[1] - e, o.x[1], ...xs.filter((x) => x > o.x[1] + 0.01)];
  const Z = [...zs.filter((z) => z < o.z[0] - 0.01), o.z[0], o.z[0] + e, ...zs.filter((z) => z > o.z[0] + 0.01 && z < o.z[1] - 0.01), o.z[1], ...zs.filter((z) => z > o.z[1] + 0.01)];
  const inX = (x: number) => x > o.x[0] + e / 2 && x < o.x[1] - e / 2;
  return [sheet(Z.map((z) => X.map((x): P3 => [x, at(x, z) - (inX(x) && z > o.z[0] + e / 2 ? dip(o, z) : 0), z])), true), sheet([0, -o.deep].map((d) => X.filter(inX).map((x): P3 => [x, at(x, o.z[0]) + d + (d ? -0.002 : -0.003), o.z[0] + 0.004])))];
}

// --- heights ---------------------------------------------------------------------------------------------------------------------------

const cross = (r: P2[], x: number, pick: (a: number, b: number) => number, y0: number): number => { let y = y0; for (let i = 0; i + 1 < r.length; i++) { const [a, b] = [r[i], r[i + 1]]; if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue; y = pick(y, mix(a[1], b[1], (x - a[0]) / (b[0] - a[0]))); } return y; };
/** the body's outline at z from the keel round to the top; beside the open intakes it is drawn round fuselage and box together */
export const outline = lately((z: number): P2[] => {
  if (z <= SCREEN_Z) return [...foreR(z), ...capR(z).slice(1)];
  if (z < MOUTH_Z) return [...foreR(z), ...humpR(z).slice(1)];
  const roof = z < JOIN_Z ? [1.58, 1.35, 1.1, 0.9, WALL[0]].map((x): P2 => [x, roofY(x, z)]).concat(wedgeRow(z, [0.7, 0.5, 0.35]).filter(([x], i, a) => !i || x < a[i - 1][0])) : [...deckR(z)].reverse();
  const side = flankR(z).slice(z < -3.15 ? 12 : 1).filter(([, y]) => z >= -3.15 || lipZ(y) <= z), keel = z < KEEL_Z ? foreR(z).slice(0, z < -5.2 ? 19 : 10) : bellyR(z);
  return [...keel, ...side, ...roof, ...humpR(z).slice(1)];
});
/** the lowest and the highest skin of the body at x out, z along */
export const lowY = (x: number, z: number): number => cross(outline(z), Math.max(0.002, x), Math.min, 9);
export const upY = (x: number, z: number): number => cross(outline(z), Math.max(0.002, x), Math.max, -9);
/** how far out the body's side is at height y (the fuselage's own side: `inner`) */
export const sideX = (y: number, z: number, inner = false): number => { const r = inner ? foreR(z) : outline(z); let x = 0; for (let i = 0; i + 1 < r.length; i++) { const [a, b] = [r[i], r[i + 1]]; if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue; x = Math.max(x, mix(a[0], b[0], (y - a[1]) / (b[1] - a[1]))); } return x; };
/** how far out the hoods are at height y */
export const hoodX = (y: number, z: number): number => { const r = humpR(z); let i = 1; while (i < r.length - 1 && r[i][1] < y) i++; const [a, b] = [r[i - 1], r[i]]; return mix(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1] || 1))); };
/** the hoods' and the windscreen's height at x out */
export const hoodY = (x: number, z: number): number => cross(humpR(z), Math.max(0.0005, x), Math.max, humpR(z)[0][1]);
export const foot = (z: number): P2 => humpR(z)[0];
export { deckR, bellyR, humpR };

// --- the wings, tailplanes and fins ----------------------------------------------------------------------------------------------------------

/** the wing's planform: the root's swept extension, the leading edge, the cut-off front corner of the tip */
export const TIP = 6.73, ROOT = 1.56;
const lex = (x: number) => -1.607 + 2.65 * (x - 1.68), edge = (x: number) => 0.277 + 0.86 * (x - 2.58);
export const wingLe = (x: number): number => { const y = x <= 2.2 ? lex(x) : x >= 2.6 ? edge(x) : ((): number => { const t = (x - 2.2) / 0.4, a = lex(2.2), b = edge(2.6), h = 0.4; return (2 * t ** 3 - 3 * t * t + 1) * a + (t ** 3 - 2 * t * t + t) * h * 2.65 + (3 * t * t - 2 * t ** 3) * b + (t ** 3 - t * t) * h * 0.86; })(); return x > 6.48 ? 3.631 + 0.32 * ((x - 6.48) / 0.25) ** 1.3 : y; };
export const wingTe = (x: number) => 5.17 + 0.1723 * (x - 1.88);
/** the measured sections run from the whole wing's straight front edge, tip corner and all */
const wingRaw = plane(WING, (x) => (x > 6.48 ? edge(x) : wingLe(x)), wingTe);
export const wingAt = (x: number, z: number): P2 => {
  const a = wingRaw.le(x), b = wingTe(x), c = clamp((z - a) / (b - a)), [lo, hi] = foilAt(wingRaw, x, c), m = (lo + hi) / 2, d = z - wingLe(x);
  // (the front edge is a small round, the rear one 7 mm thick)
  const h = Math.min((hi - lo) / 2, x > 6.48 ? 0.05 * Math.sqrt(Math.max(0, d) / 0.12) : 9);
  return [m - h, m + h];
};
export const wingPoint: Point = (x, c) => { const z = mix(wingLe(x), wingTe(x), c), [a, b] = wingAt(x, z); if (c <= 0) { const m = (a + b) / 2; return [[x, m, z], [x, m, z]]; } return [[x, a, z], [x, b, z]]; };
/** the hinges: the leading-edge flap along the whole wing, flap and aileron behind, and the split between those two */
export const SLAT: P2 = [2.36, 6.44], FLAP: P2 = [1.86, 4.32], AILERON: P2 = [4.34, 6.02];
export const slatHinge = (x: number) => wingLe(x) + 0.56 - 0.059 * (x - 2.36);
export const flapHinge = (x: number) => 4.24 + 0.2347 * (x - 1.78);

/** thickness along the chord, as a share of the most */
const PLATE = poly([[0, 0.1], [0.05, 0.38], [0.12, 0.66], [0.2, 0.86], [0.3, 0.96], [0.42, 1], [0.6, 1], [0.8, 0.66], [0.92, 0.33], [1, 0.07]]);
const solid = (c: number) => PLATE(clamp(c)) * Math.min(1, Math.sqrt(Math.max(0, c) / 0.02));

/** the tailplane from above; its upper side is flat across, the lower one rises to the tip */
export const STAB = { x0: 1.47, x1: 3.8, x2: 4.27, y: -0.29, pivot: [1.6, -0.375, 7.45] as P3 } as const;
export const stabLe = (x: number) => 5.885 + 1.202 * (x - 1.66), stabTe = (x: number) => (x <= STAB.x1 ? 8.702 + 0.505 * (x - 1.66) : 9.783 - 1.645 * (x - STAB.x1));
const stabHalf = keys([[1.4, 0.0885], [1.66, 0.0885], [3, 0.036], [3.8, 0.012], [4.27, 0.004]]);
export const stabAt = (x: number, z: number): P2 => { const h = stabHalf(x), t = Math.max(0.002, h * solid((z - stabLe(x)) / (stabTe(x) - stabLe(x) || 1))), m = STAB.y - h; return [m - t, m + t]; };
export const stabPoint: Point = (x, c) => { const z = mix(stabLe(x), stabTe(x), c), [a, b] = stabAt(x, z); return [[x, a, z], [x, b, z]]; };

/** the fin by height: it leans out 6.7 degrees; its top is cut from the rear corner forward */
export const FIN = { y0: 0.42, corner: 3.1, y1: 3.48 } as const;
export const finX = (y: number) => 1.548 + 0.118 * (y - 0.94);
export const finLe = (y: number) => 4.915 + 1.5316 * (y - 1.18), finTe = (y: number) => (y <= FIN.corner ? 8.76 + 0.1585 * (y - 0.82) : 9.121 - 1.713 * (y - FIN.corner));
export const finHalf = keys([[0.42, 0.115], [0.6, 0.106], [0.94, 0.089], [1.54, 0.065], [2.26, 0.035], [3.1, 0.017], [3.48, 0.006]]);
/** how far the fin's side stands off its middle at height y, z along */
export const finSide = (y: number, z: number) => Math.max(0.002, finHalf(y) * solid((z - finLe(y)) / (finTe(y) - finLe(y) || 1)));
export const finPoint: Point = (y, c) => { const z = mix(finLe(y), finTe(y), c), t = c <= 0 ? 0 : finSide(y, z), x = finX(y); return [[x - t, y + 0.118 * t, z], [x + t, y - 0.118 * t, z]]; };
/** the rudder's outline, [z, y]: its upper corner, the hinge with the step at its bearing, the lower corner (from the photograph, through its camera) */
export const RUDDER: readonly P2[] = [[9.03, 2.27], [8.49, 2.28], [8.21, 1.66], [8.3, 1.6], [8.12, 1.49], [7.84, 0.84], [8.76, 0.81]];
export const RUDDER_Y: P2 = [0.835, 2.278];
export const rudderHinge = (y: number) => 7.84 + 0.4514 * (y - 0.84);
/** the fairing at the fin's foot: from its foot on the deck over the crest and down the outer side */
const ROOT_FAIRING: readonly [number, readonly P2[]][] = [
  [2.88, [[1.478, 0.654], [1.486, 0.654], [1.494, 0.653], [1.502, 0.653], [1.51, 0.652], [1.518, 0.651], [1.526, 0.65], [1.534, 0.649], [1.542, 0.647], [1.55, 0.645], [1.558, 0.642]]],
  [3.05, [[1.471, 0.652], [1.479, 0.68], [1.488, 0.706], [1.497, 0.724], [1.507, 0.734], [1.514, 0.736], [1.522, 0.732], [1.531, 0.716], [1.539, 0.69], [1.547, 0.655], [1.556, 0.622]]],
  [3.3, [[1.458, 0.648], [1.469, 0.7], [1.482, 0.742], [1.495, 0.765], [1.507, 0.775], [1.516, 0.777], [1.526, 0.77], [1.536, 0.744], [1.543, 0.702], [1.55, 0.652], [1.56, 0.606]]],
  [3.6, [[1.455, 0.645], [1.468, 0.712], [1.484, 0.762], [1.499, 0.792], [1.511, 0.804], [1.521, 0.807], [1.533, 0.798], [1.546, 0.763], [1.553, 0.712], [1.557, 0.653], [1.564, 0.595]]],
  [4, [[1.43, 0.65], [1.448, 0.732], [1.468, 0.79], [1.489, 0.829], [1.507, 0.847], [1.522, 0.852], [1.541, 0.841], [1.56, 0.803], [1.571, 0.74], [1.575, 0.665], [1.577, 0.58]]],
  [4.5, [[1.405, 0.65], [1.428, 0.752], [1.455, 0.832], [1.486, 0.885], [1.515, 0.918], [1.537, 0.94], [1.559, 0.917], [1.583, 0.86], [1.598, 0.79], [1.6, 0.7], [1.592, 0.57]]],
  [4.8, [[1.383, 0.643], [1.408, 0.745], [1.44, 0.84], [1.475, 0.92], [1.509, 0.998], [1.54, 1.075], [1.566, 1.0], [1.59, 0.905], [1.61, 0.805], [1.612, 0.705], [1.6, 0.57]]],
  [5.1, [[1.362, 0.637], [1.387, 0.73], [1.42, 0.84], [1.46, 0.95], [1.5, 1.075], [1.546, 1.24], [1.585, 1.08], [1.605, 0.935], [1.624, 0.815], [1.621, 0.705], [1.606, 0.57]]],
  [5.6, [[1.352, 0.633], [1.374, 0.7], [1.402, 0.755], [1.44, 0.85], [1.49, 1.0], [1.55, 1.2], [1.6, 1.0], [1.6, 0.9], [1.6, 0.8], [1.6, 0.7], [1.59, 0.57]]],
  [6.5, [[1.33, 0.612], [1.358, 0.668], [1.392, 0.712], [1.43, 0.8], [1.48, 0.95], [1.53, 1.1], [1.55, 1.0], [1.55, 0.9], [1.55, 0.8], [1.54, 0.7], [1.53, 0.57]]],
  [7.5, [[1.35, 0.57], [1.376, 0.62], [1.404, 0.66], [1.44, 0.76], [1.48, 0.9], [1.52, 1.0], [1.53, 0.95], [1.53, 0.9], [1.53, 0.8], [1.52, 0.7], [1.51, 0.52]]],
  [8.1, [[1.39, 0.49], [1.412, 0.56], [1.432, 0.62], [1.46, 0.72], [1.49, 0.84], [1.51, 0.9], [1.51, 0.88], [1.51, 0.85], [1.51, 0.75], [1.5, 0.65], [1.49, 0.45]]],
  [8.66, [[1.448, 0.36], [1.458, 0.42], [1.468, 0.47], [1.478, 0.54], [1.488, 0.6], [1.492, 0.62], [1.492, 0.61], [1.492, 0.6], [1.49, 0.52], [1.488, 0.45], [1.482, 0.34]]],
];
/** the line where the fairing ends on the fin's side: down from the leading edge, then a narrow fillet along the foot */
const fairingTop = keys([[4.85, 1.24], [5.05, 1.2], [5.45, 0.8], [5.6, 0.74], [6.5, 0.735], [7.5, 0.69], [8.1, 0.61], [8.66, 0.48]]);
/** Once the fin is there the fairing lies on its sides: thick at the foot, thinner upward, and in through the fin's own skin at one clean line. */
const onFinSides = (r: P2[], z: number): P2[] => {
  const top = fairingTop(z), T = [0, 0.25, 0.5, 0.74, 0.95, 1], belly = 0.05 * (1 - ease((z - 4.85) / 0.6)) + 0.003;
  const side = (s: number, foot: P2, t: number): P2 => {
    const y = mix(foot[1], top, t), at = finSide(y, z), g0 = Math.max(0.014, s * (foot[0] - finX(foot[1])) - finSide(foot[1], z));
    const g = mix(g0 * (1 - t) ** 2 + belly * 4 * t * (1 - t) + 0.005, -0.012, clamp((t - 0.95) / 0.05));
    return [finX(y) + s * (at + g), y];
  };
  return range(11, (k) => (k <= 5 ? side(-1, r[0], T[k]) : side(1, r[10], T[10 - k])));
};
const rootFairing = (z: number): P2[] => { const T = ROOT_FAIRING; let i = 1; while (i < T.length - 1 && T[i][0] < z) i++; const [z0, a] = T[i - 1], [z1, b] = T[i], u = clamp((z - z0) / (z1 - z0)), r = a.map((p, k): P2 => [mix(p[0], b[k][0], u), mix(p[1], b[k][1], u)]), w = ease((z - 4.8) / 0.25); for (const [k, p] of r.entries()) { const le = 1.18 + (z - 4.915) / 1.5316; if (z < 4 || z > 4.95) break; if (k === 5) p[1] = Math.max(p[1], le + 0.014); else { const s = k < 5 ? -1 : 1, x = finX(p[1]) + s * (finSide(p[1], z) + 0.009); p[0] = s < 0 ? Math.min(p[0], x) : Math.max(p[0], x); } } if (!w) return r; const f = onFinSides(r, z); return r.map((p, k): P2 => [mix(p[0], f[k][0], w), mix(p[1], f[k][1], w)]); };

/** the ventral fins' corners from the side, [z, y], and how they stand: x at height y */
export const VENTRAL: readonly P2[] = [[4.54, -0.86], [4.54, -0.965], [5.42, -1.544], [8.04, -1.02], [8.04, -0.7]];
export const ventralX = (y: number) => 1.2 + 0.255 * (-0.93 - y);

// --- the windows ---------------------------------------------------------------------------------------------------------------------------

/** the side windows from the side, [z, y] corner by corner: the windscreen's quarter pane, the front hood's, the small fixed one between the hoods, the rear hood's */
export const WINDOWS: readonly (readonly P2[])[] = [
  [[-7.163, 1.051], [-7.121, 0.957], [-6.44, 0.985], [-6.525, 1.338], [-6.56, 1.345]],
  [[-6.41, 1.402], [-6.385, 1.414], [-6.0, 1.416], [-5.8, 1.402], [-5.766, 1.385], [-5.77, 1.022], [-6.3, 1.0], [-6.325, 1.018]],
  [[-5.498, 1.02], [-5.212, 1.345], [-5.02, 1.33], [-4.988, 1.3], [-4.922, 1.03], [-4.93, 0.995], [-5.485, 0.997]],
  [[-4.877, 1.298], [-4.8, 1.015], [-4.775, 0.997], [-4.7, 0.998], [-4.325, 1.118], [-4.345, 1.289], [-4.6, 1.303], [-4.86, 1.308]],
];
/** the flat front pane from above: half its width at its two ends */
export const PANE = { z: [-7.555, PANE_END] as P2, x: [0.096, 0.158] as P2 } as const;
const paneX = (z: number) => mix(PANE.x[0], PANE.x[1], (z - PANE.z[0]) / (PANE.z[1] - PANE.z[0]));
const centre = (p: readonly P2[]): P2 => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
/** planes along the sides of a window's outline, looking across the jet */
const across = (p: readonly P2[]): Plane[] => { const c = centre(p); return p.map((a, i) => { const b = p[(i + 1) % p.length], n = V(0, b[0] - a[0], a[1] - b[1]).normalize(); if (n.z * (c[0] - a[0]) + n.y * (c[1] - a[1]) > 0) n.negate(); return below(n, n.z * a[0] + n.y * a[1]); }); };
/** an outline made larger (or smaller) all round */
export const grown = (p: readonly P2[], d: number): P2[] => {
  const c = centre(p), L = p.map((a, i) => { const b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let n: P2 = [(b[1] - a[1]) / l, (a[0] - b[0]) / l]; if (n[0] * (c[0] - a[0]) + n[1] * (c[1] - a[1]) > 0) n = [-n[0], -n[1]]; return { n, d: n[0] * a[0] + n[1] * a[1] + d }; });
  return p.map((q, i) => { const a = L[(i + p.length - 1) % p.length], b = L[i], D = a.n[0] * b.n[1] - a.n[1] * b.n[0]; return Math.abs(D) < 0.05 ? [q[0] + b.n[0] * d, q[1] + b.n[1] * d] : [(a.d * b.n[1] - b.d * a.n[1]) / D, (b.d * a.n[0] - a.d * b.n[0]) / D]; });
};
/** points along a closed outline, `d` apart, its corners among them */
const round = (p: readonly P2[], k: number): P2[] => p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return range(k, (j): P2 => [mix(a[0], b[0], j / k), mix(a[1], b[1], j / k)]); });
const paneOutline = (d: number): P2[] => [[0, PANE.z[0] - d], [paneX(PANE.z[0]) + d, PANE.z[0] - d], [PANE.x[1] + d, PANE.z[1] + d], [0, PANE.z[1] + d]];
/** a window's outline on the skin, `out` from it */
const onHood = ([z, y]: P2, out: number): P3 => [hoodX(y, z) + out, y, z];
const ribbon = (a: P3[], b: P3[]) => sheet([[...a, a[0]], [...b, b[0]]]);
/** both ways round, so that it is seen whichever way it was drawn */
const twoSided = (g: THREE.BufferGeometry) => { const i = Array.from(g.index!.array); return mesh(Array.from(g.getAttribute('position').array), [...i, ...i.flatMap((_, k) => (k % 3 ? [] : [i[k], i[k + 2], i[k + 1]]))]); };

// --- the body --------------------------------------------------------------------------------------------------------------------------------

/**
 * The ducts: a box behind the ramps that climbs over the wheels' wells, flat and wide there, and comes down again as a round pipe to the engine. So the engine's
 * face cannot be seen from ahead. GUESS: the way it runs; it has to clear the wheels, which stand upright below it (mig31Gear.ts).
 */
export const FAN = { x: 0.78, y: -0.08, z: 2.7, r: 0.5 } as const;
const DUCT_Z = -2.4;
/** its inner and outer side, its floor and its roof, the radius of its corners */
const DUCT = ([[DUCT_Z, WALL[1], 1.572, -0.672, rampY(DUCT_Z), 0.004], [-2, 0.74, 1.565, -0.62, 0.42, 0.06], [-1.6, 0.6, 1.54, -0.42, 0.51, 0.16], [-1.2, 0.42, 1.5, -0.12, 0.61, 0.24], [-0.85, 0.28, 1.44, 0.13, 0.68, 0.275], [-0.5, 0.2, 1.42, 0.17, 0.7, 0.265], [1.1, 0.18, 1.4, 0.15, 0.69, 0.27], [1.6, 0.18, 1.38, 0.06, 0.64, 0.285], [2.1, 0.24, 1.32, -0.28, 0.52, 0.395], [FAN.z, FAN.x - FAN.r, FAN.x + FAN.r, FAN.y - FAN.r, FAN.y + FAN.r, FAN.r]] as const);
const ductAt = [1, 2, 3, 4, 5].map((k) => keys(DUCT.map((d): P2 => [d[0], d[k]])));
const ductRing = (z: number, n: number): P3[] => {
  const [x0, x1, y0, y1, q] = ductAt.map((f) => f(THREE.MathUtils.clamp(z, DUCT_Z, FAN.z))), r = Math.min(q, (x1 - x0) / 2, (y1 - y0) / 2), m = Math.max(1, Math.round(n / 8)), c: P2[] = [[x1 - r, y1 - r], [x0 + r, y1 - r], [x0 + r, y0 + r], [x1 - r, y0 + r]];
  // (as many points on every ring: the corners' arcs and the sides between them)
  const arc = (k: number) => range(m + 1, (i): P2 => { const a = ((k + i / m) * Math.PI) / 2; return [c[k][0] + r * Math.cos(a), c[k][1] + r * Math.sin(a)]; });
  const p = range(4, (k) => { const a = arc(k), b = arc((k + 1) % 4)[0], e = a[m]; return [...a, ...range(m - 1, (i): P2 => [mix(e[0], b[0], (i + 1) / m), mix(e[1], b[1], (i + 1) / m)])]; }).flat();
  return [...p, p[0]].map(([x, y]): P3 => [x, y, z]);
};
/** how deep a point (right side) lies inside the intake's duct behind its mouth; negative outside: nothing else may stand in there */
export const inDuct = (x: number, y: number, z: number): number => {
  if (z < DUCT_Z || z > FAN.z) return -9;
  const [x0, x1, y0, y1, q] = ductAt.map((f) => f(z)), r = Math.min(q, (x1 - x0) / 2, (y1 - y0) / 2), a = Math.abs(x - (x0 + x1) / 2) - (x1 - x0) / 2 + r, b = Math.abs(y - (y0 + y1) / 2) - (y1 - y0) / 2 + r;
  return r - Math.min(Math.max(a, b), 0) - Math.hypot(Math.max(a, 0), Math.max(b, 0));
};
/** how far out the duct's outer wall stands */
export const ductWall = (z: number): number => ductAt[1](THREE.MathUtils.clamp(z, DUCT_Z, FAN.z));
/** how high the duct's floor is over x: the wheels' wells end below it */
export const ductFloor = (x: number, z: number, slack = 0): number => { const [a, b, c, , q] = ductAt.map((f) => f(THREE.MathUtils.clamp(z, DUCT_Z, FAN.z))), x0 = a - slack, x1 = b + slack, y0 = c - slack, r = q + slack, d = Math.max(0, x0 + r - x, x - (x1 - r)); return d >= r ? 9 : y0 + r - Math.sqrt(r * r - d * d); };

/** how far the body's end stands from the engine's middle in each direction (the right side's; between the engines, where there is none: the shroud's own circle) */
export function rim(): (ang: number) => number {
  const p = outline(END_Z), N = 96, far = range(N, (i): number => {
    const a = (i / N) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    let r = 9;
    for (let k = 0; k + 1 < p.length; k++) {
      const [x0, y0] = [p[k][0] - ENGINE.x, p[k][1] - ENGINE.y], [x1, y1] = [p[k + 1][0] - ENGINE.x, p[k + 1][1] - ENGINE.y], d = (x1 - x0) * s - (y1 - y0) * c;
      if (Math.abs(d) < 1e-9) continue;
      const u = (y0 * c - x0 * s) / d, t = c * (x0 + (x1 - x0) * u) + s * (y0 + (y1 - y0) * u);
      if (u >= -1e-6 && u <= 1 + 1e-6 && t > 0) r = Math.min(r, t);
    }
    return ENGINE.x + r * c < 0.42 ? 0.712 : Math.min(r, 0.757);
  });
  let soft = far;
  for (let n = 0; n < 6; n++) soft = range(N, (i) => Math.min(far[i], (soft[(i + N - 1) % N] + 2 * soft[i] + soft[(i + 1) % N]) / 4));
  return (ang) => { const u = ((ang / (Math.PI * 2)) % 1 + 1) % 1 * N, i = Math.floor(u) % N; return mix(soft[i], soft[(i + 1) % N], u - Math.floor(u)); };
}

/** the triangles of `g` whose corners all pass `keep`, moved `d` inward and turned over: the skin's inside */
function under(g: THREE.BufferGeometry, d: number, keep: (p: THREE.Vector3) => boolean): THREE.BufferGeometry {
  const p = g.getAttribute('position'), ix = g.index, n = ix ? ix.count : p.count, at = (i: number) => V(p.getX(i), p.getY(i), p.getZ(i)), key = (q: THREE.Vector3) => q.toArray().map((c) => Math.round(c * 1e4)).join(), N = new Map<string, THREE.Vector3>(), T: THREE.Vector3[][] = [];
  for (let i = 0; i < n; i += 3) {
    const t = [0, 1, 2].map((k) => at(ix ? ix.getX(i + k) : i + k));
    if (!t.every(keep)) continue;
    const f = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0]));
    for (const q of t) { const k = key(q), s = N.get(k); if (s) s.add(f); else N.set(k, f.clone()); }
    T.push([t[0], t[2], t[1]]);
  }
  return mesh(T.flat().flatMap((q) => q.clone().addScaledVector(N.get(key(q))!.clone().normalize(), -d).setX(Math.abs(q.x) < 1e-5 ? 0 : q.x - N.get(key(q))!.clone().normalize().x * d).toArray()), range(T.length * 3, (i) => i));
}
export interface Hull { skin: THREE.BufferGeometry; glass: THREE.BufferGeometry; seal: THREE.BufferGeometry; frame: THREE.BufferGeometry; reveal: THREE.BufferGeometry; lining: THREE.BufferGeometry; duct: THREE.BufferGeometry; dark: THREE.BufferGeometry; /** the hoods from inside, a little under the skin */ hood: THREE.BufferGeometry }
/** the whole body, both sides */
export function hull(): Hull {
  const skin: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [], lining: THREE.BufferGeometry[] = [];

  // the nose: closed round its tip, up to the windscreen; then up to the canopy's foot
  const noseZ = [-11.55, -11.4, -11.2, -11, ...grid(-10.8, SCREEN_Z, 0.16, [-8.6])], nose = noseZ.map((z) => put([...noseF(z), ...fine(capR(z), 2).slice(1)], z));
  skin.push(sheet([nose[0].map((): P3 => [0, -0.067, NOSE_Z]), ...nose]));
  // (its last row slips in under the belly's front edge: the two bend a little differently there)
  skin.push(sheet([...grid(SCREEN_Z, KEEL_Z, 0.14).map((z) => put(noseF(z), z)), put(noseF(KEEL_Z).map(([x, y]): P2 => [x * 0.985, y + 0.012]), KEEL_Z + 0.05)]));
  skin.push(sheet(grid(KEEL_Z, JOIN_Z, 0.14).map((z) => put(sideF(Math.min(z, -3.2)), z))));

  // the belly with the missiles' troughs, the flanks, the corner over them and the back
  const bz = [...BELLY.z.map((z) => z / 1000).filter((z) => z <= 2.06 || z >= RAMP[1]), ...range(6, (i) => mix(RAMP[0], RAMP[1], i / 6))].sort((a, b) => a - b);
  // (up to where the slots beside the nose begin the belly ends at the nose's own side; from there it runs on under them to the box)
  skin.push(sheet([KEEL_Z, ...bz.slice(1).filter((z) => z < -3.19)].map((z) => put(bellyR(z), z))));
  const at = bellyR(-3.2), slots = bz.filter((z) => z > -3.19);
  const first = put([0, 2, 3, 4, 6, 8, 9, 10, 11].map((i) => at[i]).concat(bellyR(slots[0]).slice(9)), -3.2);
  // (a tongue under the front sheet's last row: no light comes through where they meet)
  skin.push(sheet([first.map(([x, y, z]): P3 => [x, y + 0.004, z - 0.03]), first, ...slots.map((z) => put(bellyR(z), z))]));
  // the pointed fairings ahead of the front missiles: half cones, cut out behind for the missiles' noses
  {
    const n = 16, shell = (d: number) => range(9, (j) => range(n + 1, (i): P3 => { const u = (i / n) * 2 - 1, end = -4.36 + 0.24 * Math.abs(u) ** 1.4, z = mix(-4.78, end, j / 8), k = clamp((z + 4.78) / 0.66), w = Math.max(0.001, 0.125 * Math.sin((k * Math.PI) / 2) ** 0.8 - d), h = 0.085 * Math.sin((Math.min(1, k * 1.25) * Math.PI) / 2) - d, x = 0.473 + w * Math.sin((u * Math.PI) / 2); return [x, lineY(bellyR(z), x) + 0.012 - Math.max(0, h + 0.012) * Math.sqrt(Math.max(0, 1 - Math.sin((u * Math.PI) / 2) ** 2)), z]; }));
    const o = shell(0), i = shell(0.007);
    skin.push(sheet(o, true), sheet(i), sheet([o[8], i[8]], true));
  }
  const zs = grid(JOIN_Z, END_Z, 0.22, [8.3, 8.6]);
  skin.push(sheet(zs.map((z) => put([...fine(flankR(z), 2), ...corner(z).slice(1), ...[...deckR(z)].reverse().slice(1)], z))));

  // windscreen, hoods and spine, the windows cut out of them; behind the spine the brake parachutes' tube on its pedestal
  const hump = creased(sheet(grid(SCREEN_Z, 8.35, 0.1, [PANE_END]).map((z) => put(humpF(z), z))), 34), glass: THREE.BufferGeometry[] = [], seal: THREE.BufferGeometry[] = [], frame: THREE.BufferGeometry[] = [], reveal: THREE.BufferGeometry[] = [];
  // (each window with its bead of sealant is cut out of the hoods in one, then the bead from round the glass: nothing lies over anything)
  // (the hoods from inside are cut at the glass itself, so that the beads have something behind them)
  const lined = hump.clone();
  for (const w of WINDOWS) {
    cut(lined, [...across(w), below(V(-1, 0, 0), -0.05)]);
    const bead = cut(hump, [...across(grown(w, 0.012)), below(V(-1, 0, 0), -0.05)]), g = bead && cut(bead, across(w));
    if (g) glass.push(g);
    if (bead) seal.push(bead);
    const on = (d: number, out: number) => round(grown(w, d), 8).map((p) => onHood(p, out));
    reveal.push(twoSided(ribbon(on(0, 0), on(-0.004, -0.028))));
  }
  {
    const k = (PANE.x[1] - PANE.x[0]) / (PANE.z[1] - PANE.z[0]), n = V(1, 0, -k).normalize(), edge = (d: number) => [below(n, n.x * PANE.x[0] + n.z * PANE.z[0] + d), below(V(0, 0, -1), -PANE.z[0] + d), below(V(0, 0, 1), PANE.z[1] + d), below(V(0, -1, 0), -0.9)], rim = cut(hump, edge(0.024)), g = rim && cut(rim, edge(0));
    cut(lined, edge(0));
    if (g) glass.push(g);
    if (rim) frame.push(rim);
    const on = (d: number, out: number) => { const o = paneOutline(d); return range(3, (i) => range(9, (j): P3 => { const x = mix(o[i][0], o[i + 1][0], j / 8), z = mix(o[i][1], o[i + 1][1], j / 8); return [x, hoodY(x, z) + out, z]; })).flat(); };
    reveal.push(twoSided(sheet([on(0, 0), on(-0.004, -0.03)])));
  }
  skin.push(hump);
  const hood = under(lined, 0.013, (p) => p.z > -7.6 && p.z < -3.95 && p.y > 0.93);
  {
    const y = (z: number) => deckR(z)[0][1], wedge = (z: number) => 1 - clamp((z - 8.35) / 0.43);
    skin.push(sheet([8.33, 8.35, 8.5, 8.65, 8.78].map((z) => range(9, (i): P3 => { const h = mix(y(z) - 0.02, 0.92, i / 8); return [(hoodX(Math.max(h, humpR(8.35)[0][1]), 8.35) + 0.0015) * wedge(z), h, z]; }))));
    const c = 0.958, ring = (z: number, r: number, up = 0) => range(25, (i): P3 => { const a = -Math.PI / 2 + (Math.PI * i) / 24; return [r * Math.cos(a), c + up + r * Math.sin(a), z]; });
    skin.push(sheet([ring(8.1, 0.166), ring(8.35, 0.171), ring(8.5, 0.165, 0.002), ring(8.62, 0.146, 0.006), ring(8.74, 0.112, 0.012), ring(8.84, 0.07, 0.018), ring(8.9, 0.034, 0.022), ring(8.925, 0, 0.024)]));
    skin.push(sheet(grid(8.1, END_Z, 0.2).map((z): P3[] => [[deckR(z)[0][0], y(z), z], [0, y(z), z]])));
  }

  // the wedge in the slot; the outlets behind the ramps
  {
    const z = grid(-5.25, JOIN_Z, 0.12), xs = [0.3, 0.4, 0.45, 0.5, 0.6, 0.66, WALL[0]], one = z.map((q) => wedgeRow(q, xs));
    const [g, wall] = dipped(SLOT_VENT, xs, z, wedgeY), p = g.getAttribute('position') as THREE.BufferAttribute;
    // (each row begins where the fuselage's side stands)
    const start = (q: number) => { let i = 0; while (i < z.length - 2 && z[i + 1] < q) i++; return mix(one[i][0][0], one[i + 1][0][0], clamp((q - z[i]) / (z[i + 1] - z[i]))); };
    for (let i = 0; i < p.count; i++) { const q = p.getZ(i), x0 = start(q); if (p.getX(i) < x0) p.setXYZ(i, x0, wedgeY(x0, q) - (x0 > SLOT_VENT.x[0] ? dip(SLOT_VENT, q) : 0), q); }
    skin.push(g);
    dark.push(wall);
    skin.push(sheet(grid(-5.25, -3.18, 0.12).map((q): P3[] => [[0.655, wedgeLow(q), q], [WALL[0] + 0.012, wedgeLow(q), q]])));
  }

  // the box: roof, outer wall and lower corner behind their sharp raked edges
  {
    const f0 = [...fine(flankR(JOIN_Z), 2), ...corner(JOIN_Z).slice(1)], n = f0.length, side = f0.length - 6;
    const lip = f0.map(([x, y], i) => (i > side ? MOUTH_Z : x < 1.4 && y < 0 ? -3.15 : y < -0.6 ? mix(-3.15, -3.5, ease((x - 1.4) / 0.23) ** 1.5) : lipZ(y)));
    const at = (i: number, z: number): P2 => { const [x, y] = f0[i], s = drawn(z - lip[i]) * (1 - ease((z + 3.12) / 0.12)), low = clamp((-0.4 - y) / 0.25), sharp = i > side ? 1 - clamp((z - MOUTH_Z) / 1.4) : 0, yo = y + (roofOut(z) - roofOut(JOIN_Z)) * clamp((y - 0.4) / 0.25); return [mix(x, 1.657, sharp) - s * clamp((x - 1.3) / 0.3), mix(yo, roofOut(z), sharp) + low * (0.087 * (JOIN_Z - z) + 0.12 * s)]; };
    const u = [0, 0.012, 0.03, 0.06, 0.1, 0.16, 0.24, 0.34, 0.46, 0.6, 0.8, 1];
    skin.push(sheet(f0.map((_, i) => u.map((t): P3 => { const z = mix(lip[i], JOIN_Z, t); return [...at(i, z), z] as P3; })), true));
    // the roof runs from the box's inner edge to that corner
    const [roof, wall] = dipped(VENT, [WALL[0], 0.82, 0.95, 1.08, 1.21, 1.34, 1.47, 1.58], grid(MOUTH_Z, JOIN_Z, 0.16), roofY), p = roof.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) if (p.getX(i) > 1.579) { const [x, y] = at(n - 1, p.getZ(i)); p.setXY(i, x, y); }
    skin.push(roof);
    dark.push(wall);
    // inside: the outer wall and the floor in one, the ramp above, the inner wall with its curved front edge
    const inner = (i: number, z: number): P3 => { const [x0, y0] = at(i, lip[i]); return [Math.max(WALL[1], Math.min(x0, 1.572)), Math.min(rampY(z), Math.max(y0, mix(y0, -0.672, clamp((z - lip[i]) / 0.15)))), z]; };
    const w = [0, 0.02, 0.06, 0.15, 0.3, 0.5, 0.75, 1];
    lining.push(creased(sheet(f0.map((_, i) => w.map((t) => (t ? inner(i, mix(lip[i], DUCT_Z, t)) : ([...at(i, lip[i]), lip[i]] as P3)))))));
    lining.push(sheet(grid(MOUTH_Z, DUCT_Z, 0.25).map((z) => [WALL[1], 1.0, 1.3, 1.572].map((x): P3 => [x, Math.min(rampY(z), roofY(x, z) - 0.004), z]))));
    const edge2 = INNER.flatMap(([z, y], i, a): P2[] => (i ? [[(z + a[i - 1][0]) / 2, (y + a[i - 1][1]) / 2], [z, y]] : [[z, y]])), top = (y: number, z: number, zf: number) => y + (roofIn(z) - roofIn(zf)) * clamp((y - 0.4) / 0.3) ;
    const plate = (x: number, end: number) => edge2.map(([zf, y]) => [0, 0.02, 0.05, 0.2, 0.4, 0.6, 0.8, 1].map((t): P3 => { const z = mix(zf, end, t); return [t ? x : (WALL[0] + WALL[1]) / 2, top(y, z, zf), z]; }));
    lining.push(sheet(plate(WALL[1], DUCT_Z), true));
    // (it faces the fuselage)
    skin.push(sheet(plate(WALL[0], JOIN_Z), true));
    skin.push(sheet([[WALL[0], -0.69, -3.4], [WALL[0], -0.69, -3.151], [WALL[1] + 0.004, -0.69, -3.4], [WALL[1] + 0.004, -0.69, -3.151]].reduce<P3[][]>((r, q, i) => { r[i >> 1].push(q as P3); return r; }, [[], []]), true));
  }
  const nd = dense(40), duct = creased(sheet(grid(DUCT_Z - 0.02, FAN.z + 0.06, 0.2).map((z) => ductRing(z, nd))), 50);

  // the fins' foot fairings
  skin.push(sheet(grid(2.88, 8.66, 0.12, ROOT_FAIRING.map((r) => r[0])).map((z) => put(rootFairing(z), z).reverse())));

  // the rear end: a wall round each nozzle
  {
    const o = [...bellyR(END_Z), ...flankR(END_Z).slice(1), ...corner(END_Z).slice(1), ...[...deckR(END_Z)].reverse().slice(1), [0, deckR(END_Z)[0][1]] as P2].map(([x, y]) => new THREE.Vector2(x, y)), hole = range(48, (i) => { const a = (i / 48) * Math.PI * 2; return new THREE.Vector2(ENGINE.x + 0.66 * Math.cos(a), ENGINE.y + 0.66 * Math.sin(a)); });
    const f = THREE.ShapeUtils.triangulateShape(o, [hole]);
    dark.push(twoSided(mesh([...o, ...hole].flatMap((p) => [p.x, p.y, END_Z - 0.002]), f.flat())));
  }
  const plain = (g: THREE.BufferGeometry) => mesh(Array.from(g.getAttribute('position').array), g.index ? Array.from(g.index.array) : range(g.getAttribute('position').count, (i) => i)), both = (g: THREE.BufferGeometry[]) => join(g.map(plain).flatMap(pair)), smooth = (g: THREE.BufferGeometry[]) => join(g.flatMap(pair));
  return { skin: creased(both(skin), 32), glass: smooth(glass), seal: creased(both(seal)), frame: creased(both(frame)), reveal: creased(both(reveal)), lining: creased(both(lining), 24), duct: smooth([duct]), dark: creased(both(dark)), hood: creased(both([hood])) };
}

/** the wing's root: from the deck's edge down on to the wing */
export function wingRoot(): THREE.BufferGeometry {
  const row = (z: number): P3[] => { const d = last(deckR(z)), e = deckR(z)[10], k = ease((z + 1.25) / 0.9), y0 = z > 5 ? 0.6 : d[1], x1 = Math.max(1.665, Math.min(1.83, 1.68 + (z + 1.6) / 2.65 - 0.004)), top = wingAt(x1, Math.min(z, wingTe(x1)))[1] - 0.004, X = [Math.min(d[0], 1.575), 1.61, 1.645, 1.675, 1.705, 1.735, 1.765, x1], sl = (d[1] - e[1]) / (d[0] - e[0] || -1); return X.map((x0, i): P3 => { const x = Math.min(x0, x1), t = clamp((x - 1.575) / (x1 - 1.575)), rim = y0 + Math.max(-0.4, sl) * (x - X[0]), s = ease((t - 0.25) / 0.72); return [x, i === 7 ? top : mix(rim, top, s) * k + mix(y0, top, t) * (1 - k), z]; }); };
  return sheet(grid(-1.5, 4.86, 0.16).map((z) => row(z)), true);
}
