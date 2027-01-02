// The SR-71A's skin: the long body with its sharp chines, which runs into the delta wing; the prow-shaped windscreen and the two hoods; the two
// nacelles with their own chines, and the outer wings that carry on from those; the fins on their fixed feet.
// Where the numbers come from: eight photographs of SR-71As in flight and on the taxiway (all in the public domain) whose cameras were worked out together
// from 18 landmarks on the jet; they agree to 2 ... 10 cm. Widths seen from above are from the three-view "Lockheed SR-71A 3view.svg", corrected by those.
// Every table below counts metres from the tip of the tail cone (ahead of it: less than 0); the jet's own z is TAIL more. x right, y up, 0 = the chine at the wing's corner.
import * as THREE from 'three';
import { P2, P3, dense, join } from './kit';
import { creased, sheet, stretch, steps, through, zip } from './gripenShape';
import { cut, below } from './f16Gear';
export { creased, sheet, stretch, steps };

export const TAIL = 11.4;
type Fn = (t: number) => number;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (v: number) => { const k = clamp(v); return k * k * (3 - 2 * k); };
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const keys = (k: readonly P2[]): Fn => through(k.map((p) => p[0]), k.map((p) => p[1]));
const poly = (k: readonly P2[]): Fn => (t) => { let i = 0; while (i < k.length - 2 && k[i + 1][0] < t) i++; return mix(k[i][1], k[i + 1][1], clamp((t - k[i][0]) / (k[i + 1][0] - k[i][0]))); };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lerp = (a: P2[], b: P2[], k: number): P2[] => (k <= 0 ? a : k >= 1 ? b : a.map((p, i): P2 => [mix(p[0], b[i][0], k), mix(p[1], b[i][1], k)]));
/** the height at x of a line of points that run outwards (or inwards) */
export const heightAt = (r: P2[], x: number): number => { const q = r[0][0] <= r[r.length - 1][0] ? r : [...r].reverse(); let i = 0; while (i < q.length - 2 && q[i + 1][0] < x) i++; return mix(q[i][1], q[i + 1][1], clamp((x - q[i][0]) / (q[i + 1][0] - q[i][0] || 1))); };
/** rows along the jet from t0 to t1, no more than d apart, every one of `on` among them */
const grid = (t0: number, t1: number, d: number, on: number[] = []): number[] => [t0, ...on.filter((t) => t > t0 + 1e-6 && t < t1 - 1e-6).sort((a, b) => a - b), t1].flatMap((t, i, a) => (i ? steps(a[i - 1], t, d).slice(1) : [t]));
/** n steps along the curve a ... b that leaves towards c and arrives from it */
const bend = (a: P2, c: P2, b: P2, n: number): P2[] => range(n + 1, (i): P2 => { const u = i / n, p = (1 - u) ** 2, q = 2 * u * (1 - u), r = u * u; return [a[0] * p + c[0] * q + b[0] * r, a[1] * p + c[1] * q + b[1] * r]; });
/** where a line falling away from a (`s` down for each metre out) meets the one that reaches b falling `r` */
const meet = (a: P2, s: number, b: P2, r: number): P2 => { const x = clamp((a[1] + s * a[0] - b[1] - r * b[0]) / (s - r), a[0] + (b[0] - a[0]) * 0.08, b[0] - (b[0] - a[0]) * 0.03); return [x, a[1] - s * (x - a[0])]; };
const put = (r: P2[], t: number): P3[] => r.map(([x, y]): P3 => [x, y, t + TAIL]);

// --- the body ---------------------------------------------------------------------------------------------------------------------------------

/** the radome's tip with the probe on it, the windscreen's foot, where the hoods run out into the round back, the corner of chine and wing, the elevons' hinge at the body */
export const NOSE = -31.79, SCREEN = -27, BACK = -22.5, CORNER = -15.94, HINGE = -3.1, END = 0.126;
/** the crest without the hoods, and the keel */
const crest = keys([[NOSE, 0.19], [-31.4, 0.245], [-30.8, 0.335], [-30, 0.475], [-29.2, 0.6], [-28.6, 0.685], [-27.93, 0.78], [-27.4, 0.812], [-27, 0.83], [-26.3, 0.9], [-25, 1.06], [-23.6, 1.18], [-22.5, 1.212], [-21, 1.178], [-19, 1.147], [-16.4, 1.108], [-14, 1.046], [-12.4, 1.005], [-10, 0.95], [-8, 0.902], [-6, 0.83], [-4.4, 0.74], [-3.1, 0.66], [-2, 0.575], [-1.2, 0.5], [-0.5, 0.385], [-0.2, 0.28], [0.05, 0.175], [END, 0.155]]);
const keel = keys([[NOSE, 0.1], [-31.4, 0.065], [-30.8, 0.01], [-30, -0.085], [-29.2, -0.2], [-28.4, -0.275], [-27.6, -0.315], [-26.5, -0.34], [-24.4, -0.365], [-22, -0.41], [-20, -0.445], [-18, -0.48], [-16.4, -0.512], [-14, -0.565], [-12.4, -0.61], [-10, -0.665], [-8.4, -0.71], [-7, -0.735], [-6, -0.735], [-5, -0.69], [-4, -0.6], [-3.1, -0.49], [-2, -0.33], [-1.2, -0.19], [-0.5, -0.04], [-0.2, 0.045], [0.05, 0.125], [END, 0.14]]);
/** half the width between the chines, and how high they lie */
export const chineX = keys([[NOSE, 0.055], [-31.5, 0.21], [-30.9, 0.5], [-30.3, 0.73], [-29.7, 0.93], [-29.1, 1.1], [-28.5, 1.24], [-27.9, 1.37], [-27.3, 1.48], [-26.7, 1.57], [-26.1, 1.65], [-25.5, 1.72], [-24.9, 1.78], [-24.3, 1.83], [-23.7, 1.86], [-23.1, 1.875], [-22.2, 1.885], [-20, 1.89], [CORNER, 1.893]]);
export const chineY = keys([[NOSE, 0.145], [-31.4, 0.125], [-30.9, 0.12], [-29.4, 0.145], [-27.2, 0.157], [-25.7, 0.155], [-24, 0.135], [-22, 0.1], [-20, 0.06], [-18, 0.024], [CORNER, 0]]);
/** half the width of the round body that lies in all this */
const tube = keys([[-23, 0.81], [-4, 0.81], [HINGE, 0.8], [-2, 0.69], [-1.5, 0.61], [-0.9, 0.475], [-0.5, 0.33], [-0.2, 0.175], [0.05, 0.038], [END, 0.008]]);

// --- the inner wing ----------------------------------------------------------------------------------------------------------------------------

/** the wing's own numbers: where its leading edge meets the nacelle, the nacelle's inner side, the elevon's outer end */
const ROOT = 3.02, ROOT_T = -13.82;
export const SIDE = 3.445, ELEVON_OUT = 3.12;
export const wingLe = (x: number) => (x <= ROOT ? CORNER + (x - 1.893) / 0.5316 : ROOT_T - (x - ROOT) * 0.54);
export const wingTe = (x: number) => (x < 2.68 ? -1.04 - 0.256 * (x - 0.61) : -1.57 - 2.31 * (x - 2.68));
export const hinge = (x: number) => HINGE - 0.2756 * (x - 0.85);
const fat = (x: number, t: number) => { const a = wingLe(Math.max(1.893, x)), b = wingTe(Math.min(x, 2.68)), c = clamp((t - a) / (b - a)); return 0.17 * 4 * c * (1 - c); };
const wingMid = (t: number) => -0.008 * ease((t - CORNER) / 6);
const wingTop = (x: number, t: number) => wingMid(t) + fat(x, t), wingLow = (x: number, t: number) => wingMid(t) - fat(x, t);
/** how far out the wing goes at t: to its leading edge, and from there on to the nacelle */
const reach = (t: number) => (t < CORNER ? chineX(t) : t < ROOT_T ? 1.893 + (t - CORNER) * 0.5316 : SIDE + 0.03);

// --- the cross-sections ------------------------------------------------------------------------------------------------------------------------

const N = { crown: 8, side: 2, flare: 12, wing: 7, keel: 5, belly: 12 };
/** where the flare ends on the wing behind the corner */
const flareX = (t: number) => (t < CORNER ? chineX(t) : mix(1.893, 1.34, ease((t - CORNER) / 11)));

/** the upper half without the hoods, from the crest out to the edge: the round body, and the hollow flare out to the chine */
function back(t: number): P2[] {
  const T = crest(t), W = flareX(t), C = t < CORNER ? chineY(t) : wingTop(W, t), k = ease((t + 24.5) / 2.5);
  const curve = (d: P2, s: number): P2[] => [...bend([0, T], [d[0] - (T - d[1]) / s, T], d, dense(N.crown)), ...bend(d, meet(d, s, [W, C], t < CORNER ? 0.2 : 0.2 * (1 - ease((t - CORNER) / 5))), [W, C], dense(N.flare)).slice(1)];
  const fore = () => curve([0.355 * W, C + 0.667 * (T - C)], (2.45 * (T - C)) / W), aft = () => { const w = tube(t), r = (T - keel(t)) / 2, q = Math.sqrt(1 - DEP ** 2); return curve([DEP * w, T - r + r * q], ((r / w) * DEP) / q); };
  return k <= 0 ? fore() : k >= 1 ? aft() : lerp(fore(), aft(), k);
}
/** the round body meets its flare this far out (as a part of its half width), and below it leaves the keel's round this far out */
const DEP = 0.838, LOW = 0.47;

// the hoods: the crest, the side windows' upper edge and their lower one. In front they run together like a ship's bow; the windscreen's two panes cut that off (see paneZ)
const HOOD = {
  top: keys([[SCREEN, 1.2], [-26.9, 1.243], [-26.8, 1.272], [-26.6, 1.306], [-26.4, 1.322], [-26, 1.335], [-25.2, 1.336], [-24.4, 1.32], [-23.6, 1.27], [BACK, 1.212]]),
  a: [keys([[SCREEN, 0.085], [-26.4, 0.245], [-26, 0.29], [-25.2, 0.3], [-24.7, 0.31], [-23.6, 0.47], [BACK, 0.679]]), keys([[SCREEN, 1.1], [-26.4, 1.126], [-26, 1.14], [-25.2, 1.17], [-24.7, 1.17], [-23.6, 1.03], [BACK, 0.845]])],
  b: [keys([[SCREEN, 0.31], [-26.4, 0.44], [-26, 0.455], [-25.2, 0.45], [-24.7, 0.45], [-23.6, 0.55], [BACK, 0.69]]), keys([[SCREEN, 0.765], [-26.4, 0.855], [-26, 0.9], [-25.2, 0.985], [-24.7, 0.995], [-23.6, 0.93], [BACK, 0.83]])],
};
/** the same with the hoods on it */
export function hood(t: number): P2[] {
  const T = HOOD.top(t), a: P2 = [HOOD.a[0](t), HOOD.a[1](t)], b: P2 = [HOOD.b[0](t), HOOD.b[1](t)], s = (a[1] - b[1]) / (b[0] - a[0]), W = chineX(t), C = chineY(t), n = dense(N.side), k = ease((t - SCREEN) / 0.8);
  const flare = bend(b, meet(b, s, [W, C], 0.2), [W, C], dense(N.flare));
  // (its flank rises out of the nose's skin over its first 0.8 m)
  if (k < 1) { const low = back(t); for (const p of flare) p[1] = mix(heightAt(low, p[0]), p[1], k); }
  return [...bend([0, T], [Math.max(a[0] * 0.15, a[0] - (T - a[1]) / s), T], a, dense(N.crown)), ...range(n, (i): P2 => [mix(a[0], b[0], (i + 1) / n), mix(a[1], b[1], (i + 1) / n)]), ...flare.slice(1)];
}

/** the lower half, from the keel out to the edge: flat and rounded ahead, the round body's own bottom behind */
function belly(t: number): P2[] {
  const B = keel(t), W = t < CORNER ? chineX(t) : mix(1.893, 1.45, ease((t - CORNER) / 7)), C = t < CORNER ? chineY(t) : wingLow(W, t), h = C - B, k = ease((t + 17) / 7.5);
  // (leaves the keel's round at d rising s, and reaches the edge rising e)
  const curve = (d: P2, s: number, e: number): P2[] => { const x = clamp((C - d[1] - e * W + s * d[0]) / (s - e), mix(d[0], W, 0.12), mix(d[0], W, 0.88)); return [...bend([0, B], [d[0] - (d[1] - B) / s, B], d, dense(N.keel)), ...bend(d, [x, d[1] + s * (x - d[0])], [W, C], dense(N.belly)).slice(1)]; };
  const fore = () => { const a = (Math.PI / 2) * 0.266; return curve([0.266 * W, B + h * (1 - Math.cos(a))], ((h * Math.PI) / 2 / W) * Math.sin(a), (1.4 * h) / W); };
  const aft = () => { const w = tube(t), r = (crest(t) - B) / 2, q = Math.sqrt(1 - LOW ** 2); return curve([LOW * w, B + r * (1 - q)], ((r / w) * LOW) / q, -0.05); };
  return k <= 0 ? fore() : k >= 1 ? aft() : lerp(fore(), aft(), k);
}

/** how far a row of the body's skin is turned towards the elevon's hinge, which runs forward going out */
const turned = (x: number, t: number) => t - ease((t + 9) / (HINGE + 9)) * 0.2756 * Math.max(0, x - 0.85);
/** half of the body's skin at t, from the keel out to the edge and back to the crest */
function bodyRow(t: number, up: P2[], X = reach(t)): P3[] {
  const lo = belly(t), at = ([x, y]: P2): P3 => [x, y, turned(x, t) + TAIL];
  if (t < CORNER) return [...lo, ...[...up].reverse().slice(1)].map(at);
  const n = dense(N.wing), a = lo[lo.length - 1][0], b = up[up.length - 1][0], of = (x: number, f: (x: number, t: number) => number): P3 => { const u = turned(x, t); return [x, f(x, u), u + TAIL]; };
  return [...lo.slice(0, -1).map(at), ...range(n + 1, (i) => of(mix(a, X, i / n), wingLow)), ...range(n + 1, (i) => of(mix(X, b, i / n), wingTop)), ...[...up].reverse().slice(1).map(at)];
}
/** the crest's side of the jet and its belly's at z (the jet's own), from the middle out: the body with its hoods, and the inner wing */
export function upper(z: number): P2[] { const t = z - TAIL, u = t >= SCREEN && t < BACK ? hood(t) : back(t); return t < CORNER ? u : [...u, ...range(8, (i): P2 => { const x = mix(flareX(t), reach(t), (i + 1) / 8); return [x, wingTop(x, t)]; })]; }
export function lower(z: number): P2[] { const t = z - TAIL, l = belly(t); return t < CORNER ? l : [...l, ...range(8, (i): P2 => { const x = mix(l[l.length - 1][0], reach(t), (i + 1) / 8); return [x, wingLow(x, t)]; })]; }
/** the height of the skin over (or under) x, z: body and inner wing only */
export const skinY = (x: number, z: number, up: boolean): number => heightAt(up ? upper(z) : lower(z), Math.abs(x));

// --- the nacelles --------------------------------------------------------------------------------------------------------------------------------

/** the lip (its middle), where the outer wing's leading edge begins on the nacelle's chine, the outer elevon's hinge at the nacelle, the front of the ejector's flaps, its rim */
export const LIP = -14.05, WING_T = -8.46, HINGE2 = -4.12, FLAPS = -3.75, RIM = -2.78;
const nacR = keys([[LIP, 0.745], [-13.5, 0.765], [-12.5, 0.8], [-11, 0.845], [-9, 0.88], [-7, 0.89], [-5.2, 0.885], [-4.2, 0.868], [FLAPS, 0.85]]);
/** the nacelle's round at t: its middle and its radius. Its inner side and its bottom run straight */
export const nacelle = (t: number): { x: number; y: number; r: number } => { const r = nacR(t); return { x: SIDE + r, y: r - 0.612, r }; };
/** the inlet points inwards and down a little: the lip's plane, easing off behind it */
export const AXIS: P3 = [-0.047, -0.085, -1];
const raked = (x: number, y: number, t: number) => { const c = nacelle(t), k = 1 - ease((t - LIP) / 1.6); return t + k * (AXIS[0] * (x - c.x) + AXIS[1] * (y - c.y)); };
const ROUND = Math.PI / 180, A_LOW = 22 * ROUND, A_UP = 66 * ROUND, A_IN = -97 * ROUND;
/** a point of its round, `a` from the top, outwards */
const onRound = (t: number, a: number): P2 => { const c = nacelle(t); return [c.x + c.r * Math.sin(a), c.y + c.r * Math.cos(a)]; };
const arc = (t: number, a0: number, a1: number, n: number): P2[] => range(n + 1, (i) => onRound(t, mix(a0, a1, i / n)));
const chine2 = keys([[LIP, 4.935], [-13.8, 5.05], [-13.25, 5.24], [-12.65, 5.46], [-12.05, 5.63], [-11.45, 5.76], [-10.85, 5.87], [-10.3, 5.94], [-9.7, 6], [-9.1, 6.028], [WING_T, 6.03]]);
const chine2Y = keys([[LIP, 0.134], [-13.2, 0.095], [-12, 0.062], [-10, 0.045], [WING_T, 0.035]]);

/** the outer wing seen from above: how far out it reaches at t, its leading and trailing edges, the elevon's hinge and ends */
const tipX = keys([[-4.6, 7.964], [-4.3, 8.114], [-4.1, 8.213], [-3.9, 8.313], [-3.7, 8.402], [-3.5, 8.452], [-3.3, 8.43], [-3.1, 8.32], [-2.95, 8.14], [-2.85, 7.85], [-2.78, 7.45]]);
export const reach2 = (t: number) => (t < WING_T ? chine2(t) : t < -4.6 ? 6.03 + (t - WING_T) / 1.996 : tipX(t));
export const wingLe2 = (x: number) => WING_T + (x - 6.03) * 1.996;
export const wingTe2 = (x: number) => (x < 5.61 ? -2.235 - 1.56 * (5.61 - x) : -2.235 - 0.296 * (x - 5.61));
export const hinge2 = (x: number) => HINGE2 - 0.07 * (x - 5.16);
export const ELEVON2: P2 = [5.26, 7.45];
/** its front edge droops outwards (conical camber) */
const droop = keys([[6.03, 0.035], [6.3, -0.03], [6.7, -0.105], [7.2, -0.125], [8.5, -0.13]]);
const wing2 = (x: number, t: number): P2 => {
  const X = Math.max(6.03, x), a = wingLe2(X), b = wingTe2(Math.max(5.61, x)), c = clamp((t - a) / (b - a)), m = droop(X) * (1 - clamp((t - a) / Math.max(0.45 * (b - a), 0.75))) ** 2, h = (0.008 + 0.0123 * (b - a)) * 4 * c * (1 - c) * Math.sqrt(clamp((reach2(t) - x) / 0.22));
  return [m - h, m + h];
};
/** the height of the wing tip's edge at t */
export const tipY = (t: number): number => { const [a, b] = wing2(reach2(t), t); return (a + b) / 2; };
/** where the nacelle's fillets end on the outer wing, and its lower fairing on the inner one */
const fillet2 = (t: number) => Math.min(reach2(t), mix(6.03 - 0.08 * ease((t - WING_T) / 0.6), 5.24, ease((t + 7.2) / (HINGE2 + 7.2))));
const fairing = (t: number) => (t < ROOT_T ? mix(SIDE, 3.05, ease((t - LIP) / (ROOT_T - LIP))) : mix(3.0, 3.13, ease((t + 7) / 3.3)));
const turned2 = (x: number, t: number) => t - ease((t + 7) / (HINGE2 + 7)) * 0.07 * Math.max(0, x - 5.16);

/** how far out the wing reaches on the row that starts at t, its stations turned into the hinge's sweep */
const reachOn = (at: (x: number) => number): number => { let x = 6.03; for (let i = 0; i < 12; i++) x = mix(x, reach2(at(x)), 0.8); return x; };

/** the nacelle's outer side with its chine (and the outer wing): from the bottom's round out to the edge and back up to the top's */
function nacelleRow(t: number): P3[] {
  const c = nacelle(t), D = onRound(t, Math.PI - A_LOW), U = onRound(t, A_UP), k = ease((t - LIP) / 0.9), nl = dense(10), nu = dense(12), nw = dense(8), rise = Math.tan(A_LOW), fall = Math.tan(A_UP);
  const wing = t > WING_T, x = wing ? fillet2(t) : chine2(t), lo: P2 = [x, wing ? wing2(x, t)[0] : chine2Y(t)], hi: P2 = [x, wing ? wing2(x, t)[1] : chine2Y(t)];
  const px = clamp(D[0] + (lo[1] - D[1]) / rise, mix(D[0], x, 0.3), mix(D[0], x, 0.93)), sharp: P2 = [px, D[1] + Math.min(rise * (px - D[0]), (lo[1] - D[1]) * 0.995)], m = meet(U, fall, hi, 0.05);
  const at = ([a, b]: P2): P3 => [a, b, raked(a, b, t) + TAIL], of = (a: number, i: 0 | 1): P3 => { const u = turned2(a, t); return [a, wing2(a, Math.max(u, wingLe2(Math.max(6.03, a))))[i], u + TAIL]; };
  const X = wing ? reachOn((a) => Math.max(turned2(a, t), wingLe2(Math.max(6.03, a)))) : reach2(t), w = (i: 0 | 1) => range(nw + 1, (j) => (wing ? of(i ? mix(X, x, j / nw) : mix(x, X, j / nw), i) : at(lo)));
  // (at the lip they lie on the round itself)
  const low = lerp(arc(t, Math.PI - A_LOW, Math.PI / 2, nl), bend(D, sharp, lo, nl), k), top = lerp(arc(t, Math.PI / 2, A_UP, nu), bend(hi, m, U, nu), k);
  return [...low.slice(0, -1).map(at), ...w(0), ...w(1), ...top.slice(1).map(at)];
}

// --- the inlets --------------------------------------------------------------------------------------------------------------------------------

/** the spike: its tip, and its radius so far behind the tip. A cone of 13 degrees to just inside the lip, its shoulder, and the body behind that */
const SPIKE: P3 = [4.083, -0.066, -16.36];
const spikeR = keys([[0, 0.003], [0.03, 0.01], [0.3, 0.0695], [1, 0.231], [1.7, 0.3925], [2.2, 0.508], [2.45, 0.56], [2.65, 0.589], [2.85, 0.601], [3.05, 0.598], [3.4, 0.57], [4, 0.48], [4.7, 0.34]]);
/** how far the spike slides back along its own middle line from Mach 1.6 to Mach 3.2 (26 inches), and the cowl's inside behind the lip */
export const SPIKE_BACK = 0.66;
const LIP_D = LIP - SPIKE[2], cowlR = keys([[0, 0.7385], [0.05, 0.731], [0.3, 0.715], [0.8, 0.7], [1.5, 0.695], [2.6, 0.72], [3.4, 0.73]]);
/** a ring round the inlet's own middle line, d behind the spike's tip; `k` of the way over to the nacelle's own middle */
const about = (d: number, r: number, n: number, k = 0): P3[] => { const t = SPIKE[2] + d, c = nacelle(t), x = mix(SPIKE[0] - AXIS[0] * d, c.x, k), y = mix(SPIKE[1] - AXIS[1] * d, c.y, k); return range(n + 1, (i) => { const a = (i / n) * Math.PI * 2, p = r * Math.cos(a), q = r * Math.sin(a); return [x + p, y + q, t + (1 - k) * (AXIS[0] * p + AXIS[1] * q) + TAIL]; }); };
/** the right inlet: the spike, the rows of bleed slots round its shoulder, the cowl's inside with the end far down it */
export function inlet(): { spike: THREE.BufferGeometry; /** the spike's part behind the lip, in the cowl's shade */ shade: THREE.BufferGeometry; slots: THREE.BufferGeometry; cowl: THREE.BufferGeometry; end: THREE.BufferGeometry } {
  // (a little behind the lip: there its shadow falls on the spike, as on every photograph from ahead)
  const SHADE = LIP_D + 0.05, n = dense(44), ds = [0, 0.03, 0.12, 0.3, 0.65, 1, 1.35, 1.7, 2, ...steps(2.2, 3.4, 0.1), 3.7, 4, 4.35, 4.7], slots: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) { const d = 2.56 + k * 0.05, m = 48; for (let i = 0; i < m; i++) { const a = ((i + (k % 2) / 2) / m) * Math.PI * 2, at = (da: number, dd: number): P3 => { const r = spikeR(d + dd) + 0.0016, p = r * Math.cos(a + da), q = r * Math.sin(a + da); return [SPIKE[0] - AXIS[0] * (d + dd) + p, SPIKE[1] - AXIS[1] * (d + dd) + q, SPIKE[2] + d + dd + AXIS[0] * p + AXIS[1] * q + TAIL]; }; slots.push(sheet([[at(-0.045, -0.008), at(0.045, -0.008)], [at(-0.045, 0.008), at(0.045, 0.008)]])); } }
  return {
    spike: creased(sheet([...ds.filter((d) => d < SHADE - 0.01), SHADE].map((d) => about(d, spikeR(d), n))), 50), shade: creased(sheet([SHADE, ...ds.filter((d) => d > SHADE + 0.01)].map((d) => about(d, spikeR(d), n))), 50), slots: join(slots),
    cowl: creased(sheet([about(LIP_D, 0.7445, n), about(LIP_D - 0.004, 0.7415, n), ...[0, 0.05, 0.15, 0.3, 0.55, 0.8, 1.2, 1.7, 2.2, 2.8, 3.4].map((d) => about(LIP_D + d, cowlR(d), n, ease(d / 1.6)))], true), 50),
    end: sheet([about(LIP_D + 3.38, 0.74, n, 1), about(LIP_D + 3.4, 0.01, n, 1)], true),
  };
}

// --- the fins ------------------------------------------------------------------------------------------------------------------------------------

/** the fins lean in; `y` stands for a height on them. The foot is fixed up to `split`, all above it turns on a post */
export const FIN = { foot: 1, split: 1.6, top: 3.42, lean: 0.27, pivot: -4.6 } as const;
export const finX = (y: number) => 4.04 - FIN.lean * (y - 1.18);
export const finLe = (y: number) => -7.084 + (y - 1.181) * 0.889;
export const finTe = (y: number) => (y < 1.435 ? -2.314 - (1.435 - y) * 1.9 : -2.314 - (y - 1.435) * 0.2174);
export const finPoint = (y: number, c: number): [P3, P3] => {
  const t = mix(finLe(y), finTe(y), c), n = 1 / Math.hypot(1, FIN.lean), h = mix(0.0725, 0.034, clamp((y - 1.2) / 2.2)) * (1 - Math.abs(2 * c - 1) ** 2.2) * (y > FIN.top - 0.03 ? Math.sqrt(clamp(1 - ((y - FIN.top + 0.03) / 0.03) ** 2)) : 1), x = finX(y), z = t + TAIL;
  return [[x - h * n, y - h * n * FIN.lean, z], [x + h * n, y + h * n * FIN.lean, z]];
};

// --- the windscreen --------------------------------------------------------------------------------------------------------------------------------

/** the two windscreen panes are flat: z over x and y */
export const paneZ = (x: number, y: number) => -27.4 + 1.778 * (Math.abs(x) - 0.05) + 0.917 * (y - 0.815) + TAIL;
/** the panes' three corners [x, y]; the side windows' four, [z, y]: the pilot's, the other man's */
export const PANE: P2[] = [[0.052, 0.842], [0.262, 0.795], [0.05, 1.04]];
export const WINDOWS: P2[][] = ([[[-26.925, 0.812], [-26.41, 0.89], [-26.43, 1.115], [-27.035, 1.088]], [[-25.23, 1.015], [-24.78, 1.025], [-24.72, 1.15], [-25.17, 1.152]]] as P2[][]).map((w) => w.map(([t, y]): P2 => [t + TAIL, y]));
/** planes along the sides of an outline given in two of the three directions: what lies inside them all is inside it */
const inside = (w: P2[], at: (p: P2) => THREE.Vector3) => { const c = w.reduce((s, p): P2 => [s[0] + p[0] / w.length, s[1] + p[1] / w.length], [0, 0]); return w.map((p, i) => { const q = w[(i + 1) % w.length], e: P2 = [q[1] - p[1], p[0] - q[0]], o = (c[0] - p[0]) * e[0] + (c[1] - p[1]) * e[1] > 0 ? -1 : 1, l = Math.hypot(...e) * o, n = at([e[0] / l, e[1] / l]); return below(n, n.dot(at(p))); }); };
export const grown = (w: P2[], d: number): P2[] => {
  const n = w.length, c = w.reduce((s, p): P2 => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
  const L = w.map((p, i) => { const q = w[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); let e: P2 = [(q[1] - p[1]) / l, (p[0] - q[0]) / l]; if ((c[0] - p[0]) * e[0] + (c[1] - p[1]) * e[1] > 0) e = [-e[0], -e[1]]; return { e, k: e[0] * p[0] + e[1] * p[1] + d }; });
  return w.map((_, i): P2 => { const a = L[(i + n - 1) % n], b = L[i], D = a.e[0] * b.e[1] - a.e[1] * b.e[0]; return [(a.k * b.e[1] - a.e[1] * b.k) / D, (a.e[0] * b.k - a.k * b.e[0]) / D]; });
};
/** the hood's half width at height y */
export const hoodX = (y: number, z: number): number => { const r = hood(clamp(z - TAIL, SCREEN, BACK)); for (let i = 0; i + 1 < r.length; i++) if (r[i][1] >= y && r[i + 1][1] <= y) return mix(r[i][0], r[i + 1][0], (r[i][1] - y) / (r[i][1] - r[i + 1][1] || 1)); return 0; };

// --- all of it -------------------------------------------------------------------------------------------------------------------------------------

export interface Hull {
  /** everything painted that does not move */ skin: THREE.BufferGeometry;
  /** the windows, the sealant round them, the hoods' inside, the windows' edges */ glass: THREE.BufferGeometry; seal: THREE.BufferGeometry; lining: THREE.BufferGeometry; reveal: THREE.BufferGeometry;
  /** the walls inside the elevons' slots */ dark: THREE.BufferGeometry;
  /** the walls and floors of the openings in the nacelles, the vanes across the bypass's louvres */ wells: THREE.BufferGeometry; vanes: THREE.BufferGeometry;
  /** the right nacelle's suck-in doors, each with its front edge's middle, the way that runs and the way straight in */ flaps: Flap[];
}
export interface Flap { g: THREE.BufferGeometry; at: THREE.Vector3; axis: THREE.Vector3; inward: THREE.Vector3 }
type Geo = THREE.BufferGeometry;

// --- the openings in a nacelle -------------------------------------------------------------------------------------------------------------------------

/** the suck-in doors' middles round the nacelle (from straight out, over the top) and half their width; where they begin and end. GUESS: none below the wing, where no photograph shows that far */
const DOORS = [0.2425, 0.6275, 1.0125, 1.3975, 2.2175, 2.6025, 2.9875], DOOR_W = 0.1575, DOOR_T: P2 = [-5.37, -4.87];
/** the louvres of the centre body's bleed (one row round the front) and of the forward bypass (three side by side, twice): from angle to angle, from where to where */
const LOUVRES: readonly (readonly [number, number, number, number])[] = [
  [0.5, 0.85, -12.47, -12.27], [1, 1.38, -12.47, -12.27], [1.95, 2.42, -12.47, -12.27],
  [0.5, 0.86, -11.66, -11.49], [0.5, 0.86, -11.46, -11.19], [0.5, 0.86, -11.16, -10.89], [1.69, 2.05, -11.28, -11.11], [1.69, 2.05, -11.08, -10.81], [1.69, 2.05, -10.78, -10.51],
];
/** a straight-sided well over part of the nacelle: its frame, the planes that cut it out, its walls and floor down to a depth */
function well(a: number, half: number, t0: number, t1: number, deep: (t: number) => number) {
  const c = nacelle((t0 + t1) / 2), n = V(Math.cos(a), Math.sin(a), 0), u = V(-Math.sin(a), Math.cos(a), 0), w = c.r * Math.sin(half), o = V(c.x, c.y, 0);
  // (how far out the skin is, a share `q` of the way to the well's side: where the wing's root runs up the nacelle it is not round)
  const rows = new Map<number, P3[]>(), out = (q: number, t: number): number => {
    const k = nacelle(t), r = rows.get(t) ?? nacelleRow(t);
    rows.set(t, r);
    let far = Math.sqrt(k.r * k.r - (q * w) ** 2);
    for (let i = 0; i + 1 < r.length; i++) { const [a, b] = [r[i], r[i + 1]].map((p) => { const x = p[0] - k.x, y = p[1] - k.y; return [x * u.x + y * u.y - q * w, x * n.x + y * n.y]; }); if (a[0] * b[0] <= 0 && a[0] !== b[0]) { const s = a[1] + ((b[1] - a[1]) * a[0]) / (a[0] - b[0]); if (s > far && s < far + 0.1) far = s; } }
    return far;
  };
  const at = (q: number, t: number, d: number): P3 => { const k = nacelle(t), p = V(k.x, k.y, 0).addScaledVector(u, q * w).addScaledVector(n, out(q, t) - d); return [p.x, p.y, t + TAIL]; };
  const ts = range(5, (i) => mix(t0, t1, i / 4)), qs = range(7, (i) => -1 + i / 3), wall = (top: P3[], low: P3[]) => sheet([top, low]);
  const walls = [wall(ts.map((t) => at(1, t, 0)), ts.map((t) => at(1, t, deep(t)))), wall(ts.map((t) => at(-1, t, deep(t))), ts.map((t) => at(-1, t, 0))), wall(qs.map((q) => at(q, t1, deep(t1))), qs.map((q) => at(q, t1, 0))), wall(qs.map((q) => at(q, t0, 0)), qs.map((q) => at(q, t0, deep(t0))))];
  const floor = sheet(ts.map((t) => qs.map((q) => at(q, t, deep(t)))));
  return { at, n, u, planes: [below(u, u.dot(o) + w), below(u.clone().negate(), w - u.dot(o)), below(V(0, 0, 1), t1 + TAIL), below(V(0, 0, -1), -t0 - TAIL), below(n.clone().negate(), -n.dot(o) - 0.3)], inside: join([...walls, floor].map(strip0)) };
}
const strip0 = (g: Geo): Geo => { g.deleteAttribute('uv'); return g; };

const both = (g: Geo[]): Geo => { const a = join(g), m = a.clone(), p = m.getAttribute('position') as THREE.BufferAttribute, i = m.index!; for (let k = 0; k < p.count; k++) p.setX(k, -p.getX(k)); for (let k = 0; k < i.count; k += 3) { const b = i.getX(k + 1); i.setX(k + 1, i.getX(k + 2)); i.setX(k + 2, b); } return join([a, m]); };
const bare = (g: Geo): Geo => { for (const n of Object.keys(g.attributes)) if (n !== 'position') g.deleteAttribute(n); return g; };

export function hull(): Hull {
  const skin: Geo[] = [], wells: Geo[] = [], vanes: Geo[] = [], flaps: Flap[] = [], dark: Geo[] = [], glass: Geo[] = [], seal: Geo[] = [], lining: Geo[] = [], reveal: Geo[] = [];

  // --- the nose, up to the windscreen and a little under it
  const nose = grid(NOSE, SCREEN, 0.17, [-31.7, -31.6, -31.45, -31.3]).map((t) => bodyRow(t, back(t)));
  skin.push(sheet([nose[0].map((p): P3 => [p[0] * 0.3, 0.145 + (p[1] - 0.145) * 0.3, NOSE - 0.02 + TAIL]), ...nose]));
  // --- the hoods; their first row lies on the panes. Under it the belly goes on from the nose's last row
  {
    const n = dense(N.crown) + dense(N.side) + 1, ts = grid(SCREEN, BACK, 0.13, [-26.9, -26.8, -26.6, -26.4]);
    const front = bodyRow(SCREEN, hood(SCREEN)), m = front.length;
    const rows = ts.map((t, k) => (k ? bodyRow(t, hood(t)) : front.map(([x, y, z], i): P3 => (i >= m - n ? [x, y, paneZ(x, y)] : [x, y, z]))));
    const cabin = sheet(rows);
    // (each window is cut out with the sealant round it, and that from round the glass: nothing lies over anything)
    const side = (w: P2[]) => [...inside(w, ([z, y]) => V(0, y, z)), below(V(-1, 0, 0), -0.03)];
    for (const w of WINDOWS) { const rim = cut(cabin, side(grown(w, 0.006))), g = rim && cut(rim, side(w)); if (g) glass.push(g); if (rim) seal.push(rim); }
    // the hoods from inside, 14 mm under the skin, with the same holes; the windows' edges between the two
    const IN = 0.014, sunk = (r: P2[]): P2[] => r.map(([x, y], i) => { const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [i ? Math.max(0, x + ((b[1] - a[1]) / l) * IN) : 0, y - ((b[0] - a[0]) / l) * IN]; });
    const room = sheet(ts.filter((t) => t < -23.9).map((t, k) => sunk(hood(t).slice(0, n + dense(3))).map(([x, y]): P3 => [x, y, k ? t + TAIL : paneZ(x, y) + 0.02])));
    for (const w of WINDOWS) {
      cut(room, side(w));
      const loop = [...w, w[0]].flatMap(([z, y], i, a): P2[] => (i ? range(6, (k) => [mix(a[i - 1][0], z, (k + 1) / 6), mix(a[i - 1][1], y, (k + 1) / 6)]) : [[z, y]])), o = loop.map(([z, y]): P3 => [hoodX(y, z), y, z]), q = o.map(([x, y, z]): P3 => [x - IN * 1.05, y - IN * 0.5, z]);
      reveal.push(sheet([o, q]), sheet([q, o]));
    }
    lining.push(room);
    skin.push(cabin);
    // the panes' frame: flat, from the hood's first row down into the nose
    const top = rows[0].slice(m - n), foot = top.map(([x]): P3 => { let y = 0.8; for (let i = 0; i < 6; i++) y = heightAt(back(Math.min(SCREEN, paneZ(x, y) - TAIL)), x) - 0.012; return [x, y, paneZ(x, y)]; });
    const pane = sheet([top, foot].map((r) => r)), front2 = inside(PANE, ([x, y]) => V(x, y, 0)), rim = cut(pane, inside(grown(PANE, 0.008), ([x, y]) => V(x, y, 0))), g = rim && cut(rim, front2);
    if (g) glass.push(g);
    if (rim) seal.push(rim);
    skin.push(pane);
    const back2 = ([x, y, z]: P3): P3 => [Math.max(0, x - 0.0111), y - 0.0057, z + 0.0063], behind = sheet([foot, top].map((r) => r.map(back2)));
    cut(behind, front2);
    lining.push(behind);
    const loop = [...PANE, PANE[0]].flatMap(([x, y], i, a): P2[] => (i ? range(4, (k) => [mix(a[i - 1][0], x, (k + 1) / 4), mix(a[i - 1][1], y, (k + 1) / 4)]) : [[x, y]])).map(([x, y]): P3 => [x, y, paneZ(x, y)]);
    reveal.push(sheet([loop, loop.map(back2)]), sheet([loop.map(back2), loop]));
    // the post between them: a wedge whose sharp front edge runs straight from the nose to the hood
    const ys = [0.77, 0.79, 0.815, ...steps(0.86, 1.18, 0.05), 1.196], post = ys.map((y): P3[] => { const w = mix(0.05, 0.032, clamp((y - 0.815) / 0.35)), zr = -27.93 + ((y - 0.792) / 0.44) * 0.84 + TAIL, e = Math.min(0.006, w), zw = Math.max(paneZ(w, y), zr + 0.004) + 0.003; return [[0, y, Math.min(zr, zw)], [e * 0.7, y, Math.min(zr + 0.003, zw)], [e, y, Math.min(zr + 0.01, zw)], [w, y, zw]]; });
    skin.push(sheet(post));
  }
  // --- the round back, and the inner wing that grows out of the chines, up to the elevon's hinge
  skin.push(sheet([...grid(BACK, CORNER - 1e-4, 0.45, [-22, -21.5])].map((t) => bodyRow(t, back(t)))));
  skin.push(sheet([...grid(CORNER, ROOT_T - 0.01, 0.18), ...grid(ROOT_T, HINGE, 0.24)].map((t) => bodyRow(t, back(t)))));
  // (the pieces meet with points of their own, so a hair's gap stands open between them: a strip of skin a few mm lower lies under each joint)
  // (under the lower of the two where they differ)
  const lower = (t: number) => { const b = back(BACK); return hood(t).map(([x, y]): P2 => [x, Math.min(y, heightAt(b, x))]); };
  for (const [t, up] of [[BACK, lower], [CORNER - 1e-4, back]] as const) {
    const row = (d: number) => bodyRow(t + d, up(t + d)).map(([x, y, z], i, r): P3 => { const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [x && Math.max(0, x - ((b[1] - a[1]) / l) * 0.004), y + ((b[0] - a[0]) / l) * 0.004, z]; });
    skin.push(sheet([row(-0.03), row(0), row(0).map(([x, y, z]): P3 => [x, y, z + 0.012])]));
  }
  {
    const last = bodyRow(HINGE, back(HINGE)), edge = last.reduce((k, p, i) => (p[0] > last[k][0] + 1e-9 ? i : k), 0);
    const lo = last.slice(0, edge + 1).filter((p) => p[0] > 0.72), hi = last.slice(edge + 1).filter((p) => p[0] > 0.68).reverse();
    dark.push(zip(lo, hi, true));
  }
  // --- the tail cone: the round body alone
  {
    const na = dense(N.keel), nb = dense(N.crown), ns = dense(14), rows = grid(HINGE, END, 0.14, [-0.1, 0.02, 0.07]).map((t) => {
      const T = crest(t), B = keel(t), w = tube(t), r = (T - B) / 2, c = T - r, q = (k: number) => Math.sqrt(1 - k * k);
      const low = bend([0, B], [LOW * w - (r * (1 - q(LOW))) / (((r / w) * LOW) / q(LOW)), B], [LOW * w, c - r * q(LOW)], na), top = bend([0, T], [DEP * w - (r * (1 - q(DEP))) / (((r / w) * DEP) / q(DEP)), T], [DEP * w, c + r * q(DEP)], nb);
      const a0 = Math.asin(LOW), a1 = Math.PI - Math.asin(DEP);
      return put([...low, ...range(ns - 1, (i): P2 => { const a = mix(a0, a1, (i + 1) / ns); return [w * Math.sin(a), c - r * Math.cos(a)]; }), ...top.reverse()], t);
    });
    const end = rows[rows.length - 1], my = (end[0][1] + end[end.length - 1][1]) / 2, ring = (k: number, d: number) => end.map(([x, y, z]): P3 => [x * k, my + (y - my) * k, z + d]);
    skin.push(sheet([...rows, ring(0, 0.004)]));
  }

  // --- the nacelle: top, bottom, outer side with the outer wing; inner side; the fairing under the inner wing
  const nt = grid(LIP, FLAPS, 0.2, [WING_T, -8.4, -8.3, -8.15, HINGE2, -13.95, -13.8]), round = (ts: number[], a0: number, a1: number, n: number, turn = true) => { const g = sheet(ts.map((t) => arc(t, a0, a1, n).map(([x, y]): P3 => [x, y, raked(x, y, t) + TAIL])), !turn); skin.push(g); return g; };
  round(nt, Math.PI + A_LOW, Math.PI - A_LOW, dense(9));
  const crown = round(nt, A_UP, A_IN, dense(24));
  const wt = nt.filter((t) => t <= HINGE2 + 1e-6), outer = wt.map(nacelleRow);
  const flank = sheet(outer);
  skin.push(flank);
  // (the doors and the louvres are cut out of it)
  for (const a of DOORS) {
    const w = well(a, DOOR_W, ...DOOR_T, () => 0.23), g = cut(Math.PI / 2 - a > A_UP ? flank : crown, w.planes), at = V(...w.at(0, DOOR_T[0], 0));
    if (g) flaps.push({ g: g.translate(-at.x, -at.y, -at.z), at, axis: w.u, inward: w.n.clone().negate() });
    wells.push(w.inside);
  }
  for (const [a0, a1, t0, t1] of LOUVRES) {
    const w = well((a0 + a1) / 2, (a1 - a0) / 2, t0, t1, () => 0.05), m = Math.round((t1 - t0) / 0.024);
    for (const g of [flank, crown]) cut(g, w.planes);
    wells.push(w.inside);
    for (let i = 0; i < m; i++) { const t = mix(t0, t1, (i + 0.5) / m), row = (d: number, e: number) => range(5, (q) => w.at(-1 + q / 2, t + d, e)); vanes.push(sheet([row(-0.009, 0.02), row(0.006, 0.007)]), sheet([row(0.006, 0.007), row(0.0085, 0.02)])); }
  }
  round(nt.filter((t) => t > HINGE2 - 0.45), Math.PI - A_LOW, A_UP, dense(14));
  round(nt.filter((t) => t < -12.5), A_IN, A_IN - (Math.PI - A_LOW + A_IN), dense(10));
  round(grid(-4.1, FLAPS, 0.2), A_IN, A_IN - (Math.PI - A_LOW + A_IN), dense(10));
  {
    const n = dense(8), inner = (t: number): P3[] => { const k = ease((t - LIP) / (ROOT_T - LIP) / 1.5), D = onRound(t, Math.PI + A_LOW), x = fairing(t), y = t < ROOT_T ? mix(0.133, 0.012, ease((t - LIP) / (ROOT_T - LIP))) : wingLow(x, t); return lerp(arc(t, -Math.PI / 2, A_LOW - Math.PI, n), range(n + 1, (i): P2 => [mix(x, D[0], i / n), mix(y, D[1], i / n)]), t < ROOT_T ? k : 1).map(([a, b]): P3 => [a, b, raked(a, b, t) + TAIL]); };
    const end = hinge(3.13), rows = [...nt.filter((t) => t < end - 1e-6), end].map(inner);
    skin.push(sheet(rows));
    // (its back beside the elevon)
    dark.push(sheet([rows[rows.length - 1], arc(end, A_IN, A_LOW - Math.PI, n).map(([x, y]): P3 => [x, y, end + TAIL])]));
    // (ahead of the wing's corner its upper face)
    skin.push(sheet(nt.filter((t) => t <= ROOT_T + 0.03).map((t) => { const e = inner(t)[0], p = onRound(t, A_IN + 0.05); return [[p[0], p[1], raked(p[0], p[1], t) + TAIL], e] as P3[]; })));
  }
  {
    const last = outer[outer.length - 1], edge = last.reduce((k, p, i) => (p[0] > last[k][0] + 1e-9 ? i : k), 0), cutAt = (r: P3[]) => r.filter((p) => p[0] < ELEVON2[1] + 0.12);
    const nl = dense(10), nu = dense(12), e = last.length - nu - 1, rim = (a: number, b: number, n: number) => arc(HINGE2, a, b, n).map(([x, y]): P3 => [x, y, HINGE2 + TAIL]), P = rim(Math.PI / 2, Math.PI / 2, 1);
    dark.push(zip(cutAt(last.slice(nl, edge + 1)), cutAt(last.slice(edge + 1, e + 1)).reverse(), true));
    // (round the nacelle only as far in as its own skin)
    dark.push(sheet([last.slice(0, nl + 1), rim(Math.PI - A_LOW, Math.PI / 2, nl)]), sheet([last.slice(e), rim(Math.PI / 2, A_UP, nu)]), sheet([[last[nl], last[e]], P]));
    // --- the wing's tip behind the hinge, fixed
    const x0 = ELEVON2[1] + 0.001, t0 = turned2(x0, HINGE2), n = dense(9), rows = grid(t0, -2.785, 0.1).map((t): P3[] => { const on = (x: number) => mix(turned2(x, HINGE2), t, clamp((t - t0) / 0.3)), X = Math.max(x0, reachOn(on)), at = (x: number, i: 0 | 1): P3 => [x, wing2(x, on(x))[i], on(x) + TAIL], k = (j: number) => Math.sin((j / n) * (Math.PI / 2)); return [...range(n + 1, (j) => at(mix(x0, X, k(j)), 0)), ...range(n + 1, (j) => at(mix(x0, X, k(n - j)), 1))]; });
    // (its first row lies on the last one of the wing ahead, and reaches a little way in under it)
    const along = (r: P3[], x: number): P3 => { let i = 1; while (i < r.length - 1 && r[i][0] < x) i++; const [a, b] = [r[i - 1], r[i]], q = clamp((x - a[0]) / Math.max(1e-9, b[0] - a[0])); return [mix(a[0], b[0], q), mix(a[1], b[1], q), mix(a[2], b[2], q)]; }, faces = [last.slice(nl, edge + 1), last.slice(edge + 1, e + 1).reverse()];
    rows[0] = rows[0].map(([x], j) => along(faces[j <= n ? 0 : 1], x));
    rows.unshift(rows[0].map(([x, y, z], j): P3 => [x - 0.004, y + (j <= n ? 0.002 : -0.002), z - 0.02]));
    skin.push(sheet(rows), sheet(rows.map((r): P3[] => [r[r.length - 1], r[0]])));
  }

  // --- the fins' fixed feet
  skin.push(stretch(finPoint, [...steps(FIN.foot, FIN.split - 0.0015, 0.06)], () => 0, () => 1, { n: 30, ends: [false, true] }));

  return { skin: creased(both(skin), 34), glass: creased(both(glass.map(bare)), 50), seal: creased(both(seal.map(bare)), 50), lining: creased(both(lining), 30), reveal: creased(both(reveal)), dark: creased(both(dark)), wells: creased(both(wells)), vanes: creased(both(vanes)), flaps: flaps.map((d) => ({ ...d, g: creased(d.g, 50) })) };
}

/** the elevons, [u across, c from the hinge back]: the inner one's root follows the tail cone, its outer end and the other's inner one the nacelle */
export const elevon: ((u: number, c: number) => [P3, P3])[] = [
  (u, c) => { const z0 = (x: number) => hinge(x) + 0.03, x1 = ELEVON_OUT; let x = mix(0.87, x1, u); for (let i = 0; i < 4; i++) { const t = mix(z0(x), wingTe(x), c); x = mix(tube(t) + 0.016, x1, u); } const t = mix(z0(x), wingTe(x), c), k = 1 - c, hi = heightAt([...upper(HINGE + TAIL)], x), base = wingTop(x, hinge(x)), y1 = (base + Math.max(0, hi - wingTop(x, HINGE)) * k) * k ** 0.9, y0 = wingLow(x, hinge(x)) * k ** 0.9; return [[x, y0 - 0.008 * c, t + TAIL], [x, y1 - 0.008 * c, t + TAIL]]; },
  (u, c) => { const x = mix(ELEVON2[0], ELEVON2[1], u), a = hinge2(x) + 0.03, b = wingTe2(x), t = mix(a, b, c), [p, q] = wing2(x, hinge2(x)), m = (p + q) / 2, h = ((q - p) / 2) * (1 - c) ** 0.9; return [[x, m - h, t + TAIL], [x, m + h, t + TAIL]]; },
];

/** the outline at z for the game's hit boxes and shadows: half a section of everything, from the keel round to the crest */
export function outline(z: number): P2[] { return [...lower(z), ...[...upper(z)].reverse().slice(1)]; }
