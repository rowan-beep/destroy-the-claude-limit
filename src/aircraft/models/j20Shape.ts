// The J-20's shape: the body with its two diverterless intakes, the wings, canards, fins and ventral fins, built from the numbers in j20Skin.ts.
//
// The outlines were solved from nine photographs together (see j20Skin.ts): 21.1 m from the nose to the tips of the tail booms, 13.0 m across, the
// top of the fins 4.68 m over the ground; the leading edges swept 49 degrees. Where a photograph and the measured 3D model differ, the photograph is right.
//
// The body is a set of strips that run along the jet between two of its edges. From PART_Z back it comes apart into the beam in the middle, the
// engines' round sleeves, and outside them the flat booms that carry the fins.

import * as THREE from 'three';
import { P2, P3, join, mirror, dense, modelDensity } from './kit';
import { creased } from './f16Shape';
import { fine, steps, sheet, zip, clearView, push, heightAt, through, Point } from './f35aShape';
import { lately, poly, keys, along } from './gripenShape';
import { SPINE, CHINE_X, CHINE_Y, KEEL, ROOF_U, ROOF, KEEL_U, UNDER, BUMP_Z, BUMP_Y, INNER, OUTER, BACK, EDGE_X, BELLY_Y, CORNER_X, FOOT_X, FOOT_Y, BOOM_UP, BOOM_LOW, BOOM_END } from './j20Skin';

export { creased } from './f16Shape';
export { sheet, zip, stretch, steps, through, push, mesh, lid, outward } from './f35aShape';
export { poly, keys, along } from './gripenShape';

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

/** the nose's tip; where the intakes' upper lips leave the nose's edge; where the wing's leading edge begins; where beam, sleeves and booms part; the sleeves' end; the booms' tips */
export const NOSE_Z = -11.236, LIP_Z = -5.06, WING_Z = 0.93, PART_Z = 6.62, SLEEVE_Z = 7.63, TAIL_Z = 9.84;
/** the lips' corners: upper inner (on the nose's edge), upper outer, lower outer, lower inner (beside the nose's underside) */
export const LIP = { xi: 1.1, zi: LIP_Z, xo: 1.684, zo: -5.55, xl: 1.226, zl: -5.2, xn: 0.37, zn: -4.56 } as const;
/** where the nose's underside ends in a point on the belly */
export const KEEL_Z = -3.72;
/** the engine's middle, and how wide its sleeve is */
export const ENGINE = { x: 0.775, y: -0.012 } as const, SLEEVE_R = 0.578;
/** where the wing leaves the body, and where the booms are cut free of the flaperons */
export const WING_IN = 2.7, BOOM_X: P2 = [1.36, 2.47];

/** kept values: one set for looking heights up (`plain`), one for each fineness the meshes are drawn in */
let plain = false;
const keep = <T>(f: (z: number) => T): ((z: number) => T) => { const kept = new Map<number, (z: number) => T>(); return (z) => { const k = plain ? 0 : modelDensity(); let g = kept.get(k); if (!g) kept.set(k, (g = lately(f))); return g(z); }; };
const lineY = (r: P2[], x: number): number => { let i = 1, h = r.length - 1; while (i < h) { const m = (i + h) >> 1; if (r[m][0] < x) i = m + 1; else h = m; } const [a, b] = [r[i - 1], r[i]]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1))); };
export { lineY };

const spine = keys(SPINE), chineX = keys(CHINE_X), chineY = keys(CHINE_Y), keel = keys(KEEL), edgeK = keys(EDGE_X), bellyK = keys(BELLY_Y), cornerK = keys(CORNER_X), footX = keys(FOOT_X), footY = keys(FOOT_Y), bumpZ = keys(BUMP_Z), bumpY = keys(BUMP_Y);
const columns = (t: readonly (readonly number[])[]) => t[0].slice(1).map((_, j) => keys(t.map((r): P2 => [r[0], r[j + 1]])));
const roofC = columns(ROOF), underC = columns(UNDER), backC = columns(BACK), boomU = columns(BOOM_UP), boomL = columns(BOOM_LOW);

/** the body's edge from above: along the nose; behind the intakes past the canards and out to the wing's root; along the booms */
export const edgeX = (z: number): number => (z <= LIP_Z ? chineX(z) : z >= WING_Z ? WING_IN : Math.min(WING_IN, edgeK(z)));

// --- the wings, canards, fins and ventral fins --------------------------------------------------------------------------------------------

/** the wing's planform: the leading edge to the slat's end, the slanting corner of the tip, the tip, the trailing edge */
export const TIP = 6.505, KINK = 6.004;
const LE = 1.1422;
export const wingLe = (x: number) => (x <= KINK ? WING_Z + LE * (x - WING_IN) : WING_Z + LE * (KINK - WING_IN) + 1.09 * (x - KINK));
export const wingTe = (x: number) => 7.45 - 0.181 * (x - 2.57);
/** thickness along a depth from 0 to 1: a sharp front edge, thickest at `at` */
const lens = (c: number, at: number) => (c <= 0 || c >= 1 ? 0 : c < at ? 1 - (1 - c / at) ** 2.15 : 1 - ((c - at) / (1 - at)) ** 1.65);
const WING_Y = 0.216;
/** GUESS: 4.2 % thick at the root, 3.6 % at the tip; the photographs show a thin wing and no more */
export function wingAt(x: number, z: number): P2 {
  const q = Math.min(Math.max(x, WING_IN), TIP), a = wingLe(q), ch = wingTe(q) - a, c = clamp((z - a) / ch), t = ch * mix(0.042, 0.036, (q - WING_IN) / (TIP - WING_IN)), h = t * lens(c, 0.4), r = 0.006 * clamp(c / 0.02);
  // (the front edge droops a little; at the root it comes down in a curve from the root extension's edge)
  const m = WING_Y - 0.02 * (1 - c) ** 3 + 0.092 * (1 - ease((q - WING_IN) / 1.15)) * ease(1 - (z - a) / 1.3);
  return [m - Math.max(r, 0.43 * h), m + Math.max(r, 0.57 * h)];
}
export const wingPoint: Point = (x, c) => { const z = mix(wingLe(x), wingTe(x), c), [a, b] = wingAt(x, z); if (c <= 0) return [[x, (a + b) / 2, z], [x, (a + b) / 2, z]]; return [[x, a, z], [x, b, z]]; };
/** the hinge lines: slat, flaperon and aileron; the split between the last two */
export const SPLIT = 4.92, SLAT_OUT = KINK, AILERON_OUT = 6.06;
export const slatHinge = (x: number) => wingLe(Math.min(x, KINK)) + 0.44;
export const flapHinge = (x: number) => 6.66 - 0.251 * (x - 2.47);

/** the canard, moving whole about a pin in the body's side: its foot, its tip, how high it stands */
export const CANARD = { x0: 2.03, x1: 3.85, y: 0.36, rise: 0.211, pivot: [2, 0.36, -2.96] as P3 } as const;
export const canardLe = (x: number) => -4.784 + 1.237 * (x - CANARD.x0), canardTe = (x: number) => -2.036 + 0.158 * (x - 2.04);
export const canardAt = (x: number, z: number): P2 => { const a = canardLe(x), ch = canardTe(x) - a, c = clamp((z - a) / ch), h = ch * 0.044 * lens(c, 0.42), r = 0.005 * clamp(c / 0.02), m = CANARD.y + CANARD.rise * (x - CANARD.x0); return [m - Math.max(r, h / 2), m + Math.max(r, h / 2)]; };
export const canardPoint: Point = (x, c) => { const z = mix(canardLe(x), canardTe(x), c), [a, b] = canardAt(x, z); if (c <= 0) return [[x, (a + b) / 2, z], [x, (a + b) / 2, z]]; return [[x, a, z], [x, b, z]]; };

/** the fin, moving whole on a fixed foot; `y` is the height in the jet's frame. It leans out 25 degrees and is turned in by 3 */
export const FIN = { cant: Math.atan(0.466), toe: 0.052, top: 2.572, back: 2.27, low: 0.47, front: 0.82, pivotZ: 7.72 } as const;
export const finLe = (y: number) => 5.77 + 1.0862 * (y - 0.44), finTe = (y: number) => (y <= FIN.back ? 8.26 + 0.663 * (y - 0.48) : 8.26 + 0.663 * (FIN.back - 0.48) - 0.47 * (y - FIN.back));
/** the moving part's lower edge: down and back from its front corner, then level */
export const finCut = (y: number) => 6.18 + ((7.08 - 6.18) * (FIN.front - y)) / (FIN.front - FIN.low);
/** a place on the fin: at height y, out of its middle, along the jet */
export const finAt = (y: number, t: number, z: number): P3 => [2.185 + 0.466 * (y - 0.425) + FIN.toe * (z - 8.257) + t * Math.cos(FIN.cant), y - t * Math.sin(FIN.cant), z];
export const finHalf = (y: number, c: number) => Math.max(0.004 * clamp(c / 0.02), ((8.26 + 0.663 * (Math.min(y, FIN.back) - 0.48) - finLe(y)) * 0.05 * lens(clamp(c), 0.42)) / 2);
export const finDepth = (y: number, z: number) => clamp((z - finLe(y)) / (finTe(y) - finLe(y)));
export const finPoint: Point = (y, c) => { const z = mix(finLe(y), finTe(y), c), t = c <= 0 ? 0 : finHalf(y, c); return [finAt(y, -t, z), finAt(y, t, z)]; };

/** the low plinth on the boom that the moving part turns over: `h` from the boom (0) to its top (1) */
export const plinthPoint: Point = (h, c) => { const y = 0.34 + 0.116 * h, z = mix(6.98, 8.22, c), t = c <= 0 ? 0 : Math.max(0.004, 0.085 * lens(c, 0.45) * (1 - 0.3 * h)); return [finAt(y, -t, z), finAt(y, t, z)]; };

/** the ventral fin, fixed under the boom: `h` from its root (0) to its lower edge (1); it leans out 24.7 degrees */
export const VENTRAL = { x: 2.225, y: 0.12, lean: 0.46 } as const;
export const ventralPoint: Point = (h, c) => {
  const y = VENTRAL.y - h * mix(0.945, 0.795, c), d = VENTRAL.y - y, z = mix(6.402 + 0.935 * d, 8.866 - 0.645 * d, c), x = VENTRAL.x + VENTRAL.lean * d, t = c <= 0 ? 0 : Math.max(0.004, (mix(2.4, 1.1, h) * 0.042 * lens(c, 0.42)) / 2);
  return [[x - t * 0.908, y - t * 0.418, z], [x + t * 0.908, y + t * 0.418, z]];
};

// --- the upper skin ---------------------------------------------------------------------------------------------------------------------

const N_IN = 28, N_OUT = 18;
/** the nose's upper side at z, from the middle out to its edge */
const roofFore = (z: number): P2[] => { const X = chineX(z), T = spine(z), C = chineY(z), f = through([...ROOF_U], roofC.map((q) => q(z))), n = dense(N_IN); return range(n + 1, (i): P2 => { const u = i / n; return [X * u, T - (T - C) * f(u)]; }); };
/** the curve across the back behind the intakes */
const backCurve = lately((z: number) => { const E = edgeX(z), c = backC.map((q) => q(z)), xs = [...INNER, ...OUTER.map((t) => mix(INNER[5], E, t))]; c[0] = spine(z); if (z > WING_Z) c[c.length - 1] = wingAt(WING_IN, z)[1]; return through(xs, c); });
const topRow = keep((z: number): P2[] => {
  if (z <= LIP_Z) return roofFore(z);
  const f = backCurve(z), n = dense(N_IN), r = range(n + 1, (i): P2 => [(INNER[5] * i) / n, f((INNER[5] * i) / n)]), k = ease((z - LIP_Z) / 0.45);
  if (k >= 1) return r;
  // (right behind the lip the section is still the nose's)
  const a = roofFore(LIP_Z), d = spine(z) - spine(LIP_Z), e = f(INNER[5]) - last(a)[1];
  return r.map(([x, y], i): P2 => [x, mix(a[i][1] + mix(d, e, x / INNER[5]), y, k)]);
});
/** where the upper lip runs: across, along */
export const lipZ = (x: number) => mix(LIP.zi, LIP.zo, (x - LIP.xi) / (LIP.xo - LIP.xi));
const lipX = (z: number) => mix(LIP.xi, LIP.xo, clamp((z - LIP.zi) / (LIP.zo - LIP.zi)));
/** the shoulder over the intake, from the crease (or the lip) out to the edge */
const shoulderY = (x: number, z: number): number => { if (z > LIP_Z) return backCurve(z)(Math.min(x, edgeX(z))); const E = edgeK(z), E0 = edgeK(LIP_Z), q = x <= LIP.xi ? x : mix(LIP.xi, E0, clamp((x - LIP.xi) / (Math.max(E, LIP.xo) - LIP.xi))); return backCurve(LIP_Z + 1e-9)(Math.min(q, E0)) + 0.24 * (z - LIP_Z); };
const shoulderRow = keep((z: number): P2[] => { const a = z < LIP_Z ? lipX(z) : INNER[5], E = z <= LIP_Z ? edgeK(z) : edgeX(z), n = dense(N_OUT); return range(n + 1, (i): P2 => { const x = mix(a, E, 1 - (1 - i / n) ** 1.25); return [x, shoulderY(x, z)]; }); });

/** the skin's height above at x out and z along, the wings and the tail's round parts left out */
export const upY = (x: number, z: number): number => (z >= PART_Z ? tailUp(x, z) : x <= INNER[5] || z < LIP.zo ? lineY(topRow(z), x) : z < LIP_Z && x < lipX(z) ? lineY(topRow(z), x) : lineY(shoulderRow(z), x));

// --- the lower skin ---------------------------------------------------------------------------------------------------------------------

/** the main belly's height: right behind the lower lip it still rises a little towards the middle */
const bellyAt = (x: number, z: number) => bellyK(z) + 0.055 * (1 - clamp(x / 1.2)) * (1 - ease((z + 4.56) / 0.95));
/** how wide the nose's underside still is behind the lips, and how far it hangs below the belly */
const TONGUE = keys([[-4.56, 0.37], [-4.3, 0.285], [-4.05, 0.19], [-3.85, 0.09], [KEEL_Z, 0]]);
const tongue = (x: number, z: number): number => { const w = TONGUE(z), b = bellyAt(x, z); if (z >= KEEL_Z || x >= w) return b; return b - Math.max(0, bellyAt(0, z) - keel(Math.min(z, -4.56)) + (z > -4.56 ? 0.002 : 0)) * (1 - (x / w) ** 2) ** 1.25 * clamp((KEEL_Z - z) / 0.25); };
/** the nose's underside at z, from the middle out and up to its edge: with the swelling that leads the air round it */
const noseRow = keep((z: number): P2[] => {
  if (z <= NOSE_Z + 1e-6) return range((KEEL_U.length - 1) * dense(3) + 1, (): P2 => [0, spine(NOSE_Z)]);
  const X = chineX(Math.min(z, LIP_Z)), C = chineY(Math.min(z, LIP_Z)), B = keel(z), b = bumpZ(z), r = fine(KEEL_U.map((u, i): P2 => [X * u, C - (C - B) * underC[i](z)]), 3);
  return z <= -6.24 ? r : r.map(([x, y]): P2 => [x + b * bumpY(y + chineY(LIP_Z) - C), y]);
});
/** how far out the nose's side is at height y */
const sideAt = (y: number, z: number): number => { const r = noseRow(Math.min(z, LIP.zn)); let i = 1; while (i < r.length - 1 && r[i][1] < y) i++; const [a, b] = [r[i - 1], r[i]]; return mix(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1] || 1))); };

/** counts of points along the belly, round its corner, up the side, and out to the wing's root */
const NB = 18, NA = 6, NW = 12, NL = 14;
const GROOVE = keys([[2.4, -0.95], [3.2, -0.918], [4, -0.852], [4.8, -0.748], [5.6, -0.595], [6.62, -0.375]]);
/** the lower of two heights, rounded where they cross */
const low = (a: number, b: number): number => (a + b - Math.hypot(a - b, 0.07)) / 2;
/** the body's lower side at z, from the middle out to the foot of the wing: a flat belly with sloping sides, further back two round nacelles */
const lowRow = keep((z: number): P2[] => {
  const nb = dense(NB), na = dense(NA), nw = dense(NW), xk = cornerK(Math.max(z, LIP.zl)), W: P2 = [footX(z), footY(z)], q = Math.max(z, LIP.zl), yk = bellyAt(xk, q), r = mix(0.012, 0.14, ease((z - LIP.zl) / 0.7));
  const d = Math.hypot(W[0] - xk, W[1] - yk), S: P2 = [xk + ((W[0] - xk) * r) / d, yk + ((W[1] - yk) * r) / d];
  const box = [...range(nb, (i): P2 => { const x = ((xk - r) * i) / nb; return [x, tongue(x, q)]; }), ...range(na, (i): P2 => { const t = i / na, a = (1 - t) ** 2, b = 2 * t * (1 - t), c = t * t; return [a * (xk - r) + b * xk + c * S[0], a * bellyAt(xk - r, q) + b * yk + c * S[1]]; }), ...range(nw + 1, (i): P2 => [mix(S[0], W[0], i / nw), mix(S[1], W[1], i / nw)])];
  const k = ease((z - 2.6) / 3.4);
  if (k <= 0) return box;
  const R = mix(0.66, 0.6, k), cy = bellyK(z) + R, path: P2[] = [], g = GROOVE(z), a1 = -0.12;
  for (let i = 0; i <= 22; i++) { const x = (1.05 * i) / 22, e = R * R - (x - ENGINE.x) ** 2; path.push([x, low(e > 0 ? cy - Math.sqrt(e) : 9, g)]); }
  const a0 = Math.asin(Math.max(-1, (path[22][1] - cy) / R));
  for (let i = 1; i <= 12; i++) { const a = mix(a0, a1, i / 12); path.push([ENGINE.x + R * Math.cos(a), cy + R * Math.sin(a)]); }
  // (from the nacelle's side up to the wing's foot in a hollow curve)
  const p = last(path), t: P2 = [-Math.sin(a1), Math.cos(a1)], c: P2 = [p[0] + t[0] * 0.22, p[1] + t[1] * 0.22];
  for (let i = 1; i <= 8; i++) { const s = i / 8, u = 1 - s; path.push([u * u * p[0] + 2 * u * s * c[0] + s * s * W[0], u * u * p[1] + 2 * u * s * c[1] + s * s * W[1]]); }
  const len = (l: P2[], n: number) => l.slice(1, n + 1).reduce((m, v, i) => m + Math.hypot(v[0] - l[i][0], v[1] - l[i][1]), 0), all = len(box, box.length), f1 = len(box, nb) / all, f2 = len(box, nb + na) / all;
  const nac = [...along(path, nb, 0, f1).slice(0, -1), ...along(path, na, f1, f2).slice(0, -1), ...along(path, nw, f2, 1)];
  return box.map(([x, y], i): P2 => [mix(x, nac[i][0], k), mix(y, nac[i][1], k)]);
});
/** the swelling under the root extension that the main gear's leg folds into */
const CANOE = keys([[-1.2, 0], [-1.05, 0.03], [-0.8, 0.105], [-0.45, 0.165], [0, 0.19], [0.5, 0.18], [0.95, 0.13], [1.3, 0.055], [1.6, 0]]);
/** from the side's upper end out to the wing's root */
const ledgeRow = keep((z: number): P2[] => {
  const n = dense(NL), a: P2 = [footX(z), footY(z)], E = z <= LIP_Z ? edgeK(z) : edgeX(z), e = z > WING_Z ? wingAt(WING_IN, z)[0] : z <= LIP_Z ? shoulderY(E, z) : mix(last(shoulderRow(z))[1], wingAt(WING_IN, WING_Z)[0], ease((z - 0.6) / 0.33)), d = z > -1.2 && z < 1.6 ? CANOE(z) : 0;
  return range(n + 1, (i): P2 => { const t = i / n, x = mix(a[0], E, t), s = clamp((x - a[0]) / Math.min(0.52, E - a[0])); return [x, mix(a[1], e, t) - d * Math.max(0, Math.sin(Math.PI * s ** 0.85)) ** 0.8]; });
});
/** the skin's height below at x out and z along (the wings left out) */
export const lowY = (x: number, z: number): number => {
  if (z >= PART_Z) return tailLow(x, z);
  if (z < LIP.zn) { const r = noseRow(z); let y = 9; if (x <= sideAt(-0.2, z)) for (let i = 0; i + 1 < r.length; i++) { const [a, b] = [r[i], r[i + 1]]; if (x >= a[0] && x <= b[0]) { y = mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1))); break; } } if (y < 8 && z > LIP_Z && x <= LIP.xn + 0.2) y = mix(y, x <= LIP.xn ? tongue(x, z) : y, ease((z - LIP_Z) / (LIP.zn - LIP_Z)) * (1 - ease((x - LIP.xn) / 0.2))); if (y < 8 && !(x > LIP.xn && z > lowLipZ(x))) return y; if (z < LIP.zl) return z > LIP.zo && x > 1.226 ? lineY(ledgeRow(z), x) : last(r)[1]; }
  const l = lowRow(z), W = last(l);
  return x <= W[0] ? lineY(l, x) : lineY(ledgeRow(z), x);
};
/** where the lower lip runs: across, along */
export const lowLipZ = (x: number) => mix(LIP.zn, LIP.zl, clamp((x - LIP.xn) / (LIP.xl - LIP.xn)));
/** the underside across the jet at z as one line from the middle out, for looking up many heights on it */
export const lowLine = lately((z: number): P2[] => { const was = plain; plain = true; try { return [...lowRow(z), ...ledgeRow(z).slice(1)]; } finally { plain = was; } });

// --- the tail ----------------------------------------------------------------------------------------------------------------------------

const boomEndAt = poly(BOOM_END.map((p): P2 => [p[0], p[1]]));
export const boomEnd = (x: number) => boomEndAt(Math.min(BOOM_X[1], Math.max(BOOM_X[0], x)));
const across3 = (c: ((z: number) => number)[], x: number, z: number) => { const t = clamp((x - BOOM_X[0]) / (BOOM_X[1] - BOOM_X[0])), [a, b, d] = c.map((q) => q(z)); return t < 0.5 ? mix(a, b, ease(t / 0.42)) : mix(b, d, clamp((t - 0.5) / 0.5) ** 1.5); };
const at0 = lately((z: number) => [...topRow(z), ...shoulderRow(z).slice(1)]), at1 = lately((z: number) => [...lowRow(z), ...ledgeRow(z).slice(1)]);
const hullUp = (x: number) => lineY(at0(PART_Z - 1e-6), x), hullLow = (x: number) => lineY(at1(PART_Z - 1e-6), x);
/** the middle beam's upper and lower side, and its half width */
const BEAM_X = keys([[PART_Z, 0.2], [7.02, 0.2], [7.2, 0.18], [7.45, 0.125], [7.7, 0.045], [7.78, 0.004]]), BEAM_UP = keys([[PART_Z, 0.5], [7, 0.425], [7.4, 0.29], [7.7, 0.095], [7.78, 0.03]]), BEAM_LOW = keys([[PART_Z, -0.375], [7, -0.315], [7.4, -0.21], [7.7, -0.055], [7.78, 0.0]]);
export const BEAM_Z = 7.78;
const tailUp = (x: number, z: number): number => {
  if (x < 0.2) return mix(hullUp(x), BEAM_UP(z), ease((z - PART_Z) / 0.5));
  if (x < BOOM_X[0]) { const k = ease((z - PART_Z) / 0.75), e = SLEEVE_R ** 2 - (x - ENGINE.x) ** 2; return mix(hullUp(x), ENGINE.y + Math.sqrt(Math.max(0, e)), k); }
  const k = ease((z - PART_Z) / 0.68), e = boomEnd(x), s = clamp((e - z) / 0.5), m = 0.237, y = k >= 1 ? across3(boomU, x, z) : mix(hullUp(x), across3(boomU, x, Math.max(z, 7.3)), k);
  return mix(m, y, Math.sqrt(s * (2 - s)));
};
const tailLow = (x: number, z: number): number => {
  if (x < 0.2) return mix(hullLow(x), BEAM_LOW(z), ease((z - PART_Z) / 0.5));
  if (x < BOOM_X[0]) { const k = ease((z - PART_Z) / 0.75), e = SLEEVE_R ** 2 - (x - ENGINE.x) ** 2; return mix(hullLow(x), ENGINE.y - Math.sqrt(Math.max(0, e)), k); }
  const k = ease((z - PART_Z) / 0.68), e = boomEnd(x), s = clamp((e - z) / 0.5), m = 0.233, y = k >= 1 ? across3(boomL, x, z) : mix(hullLow(x), across3(boomL, x, Math.max(z, 7.3)), k);
  return mix(m, y, Math.sqrt(s * (2 - s)));
};
/** the body's last line carried on over the engine, falling with the beam on one side and the boom on the other */
const nearBy = (x: number, z: number, top: boolean): number => { const f = top ? hullUp : hullLow, t = top ? tailUp : tailLow; return f(x) - (f(0.2) - t(0.1999, z)) * (1 - ease((x - 0.2) / 0.5)) - (f(BOOM_X[0]) - t(BOOM_X[0], z)) * ease((x - 0.9) / (BOOM_X[0] - 0.9)); };
/** the sleeve's rear edge: teeth all round */
export const TEETH = 20;
const tooth = (a: number) => { const q = (((a / (2 * Math.PI)) * TEETH) % 1 + 1) % 1; return Math.abs(q - 0.5) * 2; };
/** the point at angle `a` (0 outboard, counted upward) on the engine's sleeve at z */
export const sleeveAt = (a: number, z: number): P3 => {
  // (its top and bottom go round from the start; its sides stay with the beam and the boom until the slots open between them)
  const c = Math.cos(a), s = Math.sin(a), z0 = PART_Z + 0.42 * ease((Math.abs(c) - 0.4) / 0.45), k = ease((z - z0) / (SLEEVE_Z - 0.03 - z0)), hx = ENGINE.x + (c < 0 ? ENGINE.x - 0.2 : BOOM_X[0] - ENGINE.x) * c, up = nearBy(hx, z, true), dn = nearBy(hx, z, false);
  return [mix(hx, ENGINE.x + SLEEVE_R * c, k), mix(Math.min(up, Math.max(dn, ENGINE.y + 0.95 * Math.sign(s) * Math.abs(s) ** 0.18)), ENGINE.y + SLEEVE_R * s, k), z];
};

// --- the glass ------------------------------------------------------------------------------------------------------------------------

/** the glass and its frame from above: a blunt curve in front, almost straight sides, a slanting edge behind */
export const GLASS_Z: P2 = [-8.2, -5.62], FRAME_Z: P2 = [-8.45, -5.27];
/** the corners low at the rear, where the side turns into the slanting edge */
export const GLASS_K = -6.03, FRAME_K = -5.88;
const GLASS_SIDE = keys([[-7.9, 0.402], [-7.7, 0.458], [-7.5, 0.496], [-7.3, 0.524], [-7.1, 0.547], [-6.9, 0.558], [-6.7, 0.552], [-6.5, 0.533], [-6.3, 0.51], [-6.1, 0.487], [GLASS_K, 0.479]]), FRAME_SIDE = keys([[-7.95, 0.595], [-7.6, 0.618], [-7.2, 0.63], [-6.7, 0.63], [-6.3, 0.612], [FRAME_K, 0.575]]);
export const glassX = (z: number) => (z <= GLASS_Z[0] || z >= GLASS_Z[1] ? 0 : z < -7.9 ? 0.402 * Math.sqrt(1 - ((z + 7.9) / 0.3) ** 2) ** 0.9 : z > GLASS_K ? 0.479 * ((GLASS_Z[1] - z) / (GLASS_Z[1] - GLASS_K)) ** 0.92 : GLASS_SIDE(z));
export const frameX = (z: number) => (z <= FRAME_Z[0] || z >= FRAME_Z[1] ? 0 : z < -7.95 ? 0.595 * Math.sqrt(1 - ((z + 7.95) / 0.5) ** 2) ** 0.8 : z > FRAME_K ? 0.575 * ((FRAME_Z[1] - z) / (FRAME_Z[1] - FRAME_K)) ** 0.8 : FRAME_SIDE(z));
export const glassY = (x: number, z: number) => lineY(topRow(z), x);
/** the bow between windscreen and hood: where along the jet it stands at a height; half its width */
export const bowZ = (y: number) => -7.24 - 0.33 * (y - 0.8), BOW = 0.03;

// --- the body -------------------------------------------------------------------------------------------------------------------------

/** the upper skin from the edge in to the middle, or to the glass */
const roofRow = keep((z: number): P2[] => { const r = topRow(z); if (z <= NOSE_Z + 1e-6) return r.map((): P2 => [0, spine(NOSE_Z)]); const w = glassX(z), R = last(r)[0]; return r.map(([x]): P2 => { const q = w + (x / (R || 1)) * (R - w); return [q, lineY(r, q)]; }).reverse(); });

export interface Hull { skin: THREE.BufferGeometry; glass: (out?: number) => THREE.BufferGeometry; duct: THREE.BufferGeometry }

/** the engine's face at the end of the duct */
export const FAN = { x: 0.775, y: 0.0, z: 3.5, r: 0.45 } as const;
/**
 * The duct's bends, [z, x, y, half width, half height, squareness]: inward and up over the weapon bay and between the wheels, then down and out to the fan,
 * so far that no straight line leads from the mouth to the fan (checked in tests/air/j20.test.ts).
 * GUESS: where the bends are; no picture shows it. They are what the room between the bays' roofs and the back allows.
 */
const BENDS = [[-2.7, 0.8, 0.1, 0.4, 0.4, 2.8], [0.3, 0.41, 0.33, 0.32, 0.32, 2.4], [1.9, 0.36, 0.48, 0.32, 0.28, 2.4], [FAN.z, FAN.x, FAN.y, FAN.r, FAN.r, 2]] as const;

const oval = ([, x, y, w, h, n]: (typeof BENDS)[number], a: number, out = 0): P2 => { const c = Math.cos(a), s = Math.sin(a), r = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n); return [x + c * r * (w + out), y + s * r * (h + out)]; };
/** the duct's wall at z behind its first bend, the way `a` from its middle, `out` further out (the right one) */
export const ductAt = (z: number, a: number, out = 0): P2 => { let j = 0; while (j < BENDS.length - 2 && z > BENDS[j + 1][0]) j++; const k = ease((z - BENDS[j][0]) / (BENDS[j + 1][0] - BENDS[j][0])), p = oval(BENDS[j], a, out), q = oval(BENDS[j + 1], a, out); return [mix(p[0], q[0], k), mix(p[1], q[1], k)]; };

export function hull(): Hull {
  const g: THREE.BufferGeometry[] = [];
  const corners = [GLASS_Z[0], -7.9, GLASS_K, GLASS_Z[1]];
  const zn = [NOSE_Z, -11.228, -11.21, -11.18, -11.14, -11.09, -11.03, -10.96, ...grid(-10.88, LIP_Z, 0.085, corners)], zm = grid(LIP_Z, PART_Z, 0.098, [LIP.zn, KEEL_Z, WING_Z]);
  // the nose above, and the back behind it up to the crease beside the intakes
  g.push(sheet(zn.map((z) => put(roofRow(z), z))), sheet(zm.map((z) => put(roofRow(z), z))));
  // the shoulders over the intakes
  const zs = [...grid(LIP.zo, LIP_Z, 0.07), ...zm.slice(1)];
  g.push(sheet(zs.map((z) => put(shoulderRow(Math.max(z, LIP.zo + 1e-6)).slice().reverse(), z))));
  // the nose below: behind the upper lip's inner end its rear edge runs back beside the lower lip, down to the belly
  const nn = noseRow(-7).length, y0 = noseRow(LIP_Z).map((p) => p[1]), yn = tongue(LIP.xn, LIP.zn), endZ = (i: number) => mix(LIP.zn, LIP_Z, clamp((y0[i] - yn) / (chineY(LIP_Z) - yn)));
  const noseAt = (i: number, z: number): P3 => { const r = noseRow(z), k = ease((z - LIP_Z) / (LIP.zn - LIP_Z)), rl = LIP.xn; const [x, y] = r[i]; if (k <= 0 || x > rl + 0.25) return [x, y, z]; const t = x <= rl ? tongue(x, z) : y; return [x, mix(y, t, k * (1 - ease((x - rl) / 0.2))), z]; };
  g.push(sheet(zn.map((z) => put(noseRow(z), z))));
  g.push(sheet(grid(0, 1, 0.14).map((s) => range(nn, (i) => noseAt(i, mix(LIP_Z, endZ(i), s))))));

  // the belly and the sides: their front edge is the lower and the outer lip
  const nb = dense(NB), na = dense(NA), nc = nb + Math.floor(na / 2), nr = lowRow(-3).length, za = -3.6;
  const edgeZ = range(nr, (i) => { if (i <= nc) { let z = LIP.zn as number; for (let k = 0; k < 12; k++) { const x = lowRow(z)[i][0]; z = x <= LIP.xn ? LIP.zn : lowLipZ(x); } return i === nc ? LIP.zl : z; } let z = LIP.zl as number; const ya = lowRow(LIP.zl)[nc][1], yb = footY(LIP.zo); for (let k = 0; k < 12; k++) z = mix(LIP.zl, LIP.zo, clamp((lowRow(z)[i][1] - ya) / (yb - ya))); return z; });
  const lowAt = (i: number, z: number): P3 => { const p = lowRow(z)[i]; return [p[0], p[1], z]; }, front = grid(0, 1, 0.07), tail = grid(za, PART_Z, 0.098, [WING_Z]);
  g.push(sheet([...front.map((s) => range(nr, (i) => lowAt(i, mix(edgeZ[i], za, s)))), ...tail.slice(1).map((z) => put(lowRow(z), z))]));
  g.push(sheet([...front.map((s) => { const z = mix(LIP.zo, za, s); return put(ledgeRow(z), z); }), ...tail.slice(1).map((z) => put(ledgeRow(z), z))]));
  // (from the nose's last row to the belly's first: both follow the same line)
  const nose0 = range(nn, (i) => noseAt(i, endZ(i))).filter((p) => p[0] <= LIP.xn + 1e-6), belly0 = range(nr, (i) => lowAt(i, edgeZ[i])).filter((p) => p[0] <= LIP.xn + 1e-6);
  g.push(zip(nose0, belly0));

  // the lips and the duct: upper, outer and lower side, and the nose's own side as the fourth
  const sideS = (s: number, dz: number, d = 0): P3 => { const y = mix(yn, chineY(LIP_Z), s), z = mix(LIP.zn, LIP_Z, s) + dz, q = Math.min(z, LIP.zn), x = Math.max(s < 0.3 ? LIP.xn * (1 - s / 0.3) + sideAt(y, q) * (s / 0.3) : sideAt(y, q), 0.2); return [x - d, y, z]; };
  const n0 = 10, top: P3[] = range(n0 + 1, (i) => { const x = mix(LIP.xi, LIP.xo, i / n0); return [x, shoulderY(x, lipZ(x) + 1e-9), lipZ(x)]; });
  top[0] = [LIP.xi, chineY(LIP_Z), LIP_Z];
  const foot0 = put(ledgeRow(LIP.zo + 1e-6), LIP.zo).reverse(), wall0 = range(nr - nc, (i) => lowAt(nr - 1 - i, edgeZ[nr - 1 - i])), low0 = range(nc, (i) => lowAt(nc - 1 - i, edgeZ[nc - 1 - i])).filter((p) => p[0] > LIP.xn + 0.02);
  const outer: P3[] = [last(top), ...foot0.slice(1), ...wall0.slice(1)], bottom: P3[] = [last(outer), ...low0, [LIP.xn, yn, LIP.zn]], NI = 14;
  const un = (a: P3, b: P3): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const way = [top, outer, bottom].map((q) => { const [x, y] = un(q[0], last(q)); return [y, -x] as P2; }), miter = (a: P2, b: P2): P2 => { const d = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / d, (a[1] + b[1]) / d]; };
  // (at both ends of the nose's side the corner moves along that side)
  const slide = (s: number, w: P2): P2 => { const a = sideS(s, 0), b = sideS(s + (s > 0.5 ? -0.12 : 0.12), 0), t = un(a, b), k = t[0] * w[0] + t[1] * w[1]; return [t[0] / k, t[1] / k]; };
  const M = [slide(1, way[0]), miter(way[0], way[1]), miter(way[1], way[2]), slide(0, way[2])], span = chineY(LIP_Z) - yn;
  /** the mouth's outline moved in by `d` and back by `dz` */
  const ring = (d: number, dz: number): P3[] => {
    const out = [top, outer, bottom].flatMap((q, k) => { let l = 0; const len = q.map((p, i) => (l += i ? Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]) : 0)), all = last(len); return q.slice(0, -1).map((p, i): P3 => { const t = len[i] / all; return [p[0] + d * mix(M[k][0], M[k + 1][0], t), p[1] + d * mix(M[k][1], M[k + 1][1], t), p[2] + dz]; }); });
    const s0 = Math.abs(M[3][1] * d) / span, s1 = 1 - Math.abs(M[0][1] * d) / span;
    return [...out, ...range(NI, (i) => sideS(mix(s0, s1, i / NI), dz))];
  };
  const shut = (r: P3[]) => [...r, r[0]];
  const lips = sheet([ring(0, 0), ring(0.006, -0.004), ring(0.014, -0.003), ring(0.022, 0.006), ring(0.034, 0.05), ring(0.044, 0.12)].map(shut));
  g.push(lips);
  const mouth = ring(0.044, 0.12), c0 = mouth.reduce((m, p) => [m[0] + p[0] / mouth.length, m[1] + p[1] / mouth.length, 0], [0, 0, 0]), ang = mouth.map((p) => Math.atan2(p[1] - c0[1], p[0] - c0[0]));
  const rows = [0, 0.012, 0.03, ...range(31, (i) => 0.055 + (0.945 * i) / 30)].map((t) => mouth.map((p, i): P3 => {
    const z = mix(p[2], FAN.z, t), j = Math.max(0, BENDS.findIndex((b) => z <= b[0])), from = j ? oval(BENDS[j - 1], ang[i]) : [p[0], p[1]], z0 = j ? BENDS[j - 1][0] : p[2], to = oval(BENDS[j], ang[i]), k = ease((z - z0) / (BENDS[j][0] - z0));
    return [mix(from[0], to[0], k), Math.min(mix(from[1], to[1], k), upY(Math.min(mix(from[0], to[0], k), z < LIP_Z ? 1.684 : edgeX(z)), z) - 0.03), z];
  }));
  const duct = creased(sheet(rows.map(shut)), 50);

  // the tail: the beam, the sleeve and the boom, from one line across the body
  const xa = [0, 0.05, 0.1, 0.15, 0.2], xc = [...grid(BOOM_X[0], BOOM_X[1], 0.075, [1.58, 1.93]), WING_IN], na2 = dense(30), up = range(na2 + 1, (i) => Math.PI - (Math.PI * i) / na2), dn = up.map((a) => -a);
  const z1 = PART_Z + 0.012;
  for (const [line, f, round, turn] of [[[...topRow(PART_Z), ...shoulderRow(PART_Z).slice(1)], tailUp, up, true], [[...lowRow(PART_Z), ...ledgeRow(PART_Z).slice(1)], tailLow, dn, false]] as const) {
    // (straight back from the body's last line: each place on it to the one behind it)
    const back = [...xa.map((x): P3 => [x, f(Math.min(x, 0.1999), z1), z1]), ...round.map((a) => sleeveAt(a, z1)), ...xc.map((x): P3 => [x, f(x, z1), z1])], front = back.map(([x]): P3 => [x, lineY(line as P2[], x), PART_Z]);
    g.push(zip(put(line as P2[], PART_Z - 1e-5), front, turn), sheet([front, back], turn));
  }
  // (the body's rear wall beside the flaperon's root)
  g.push(sheet([0, 1].map((k) => range(5, (i): P3 => { const x = mix(BOOM_X[1], WING_IN, i / 4); return [x, k ? tailUp(x, z1) : tailLow(x, z1), z1 + 0.001]; }))));
  {
    const zb = grid(z1, BEAM_Z, 0.09), at = (u: number, z: number) => u * BEAM_X(z), Y = (f: (x: number, z: number) => number, u: number, z: number) => { const m = 0.02, y = f(0.1999 * u, z); return mix(y, m + (y - m) * 0.9, u * ease((z - PART_Z - 0.42) / 0.4)); };
    g.push(sheet(zb.map((z) => range(5, (i): P3 => [at(i / 4, z), Y(tailUp, i / 4, z), z])), true), sheet(zb.map((z) => range(5, (i): P3 => [at(i / 4, z), Y(tailLow, i / 4, z), z]))), sheet(zb.map((z) => range(4, (i): P3 => [at(1, z), mix(Y(tailLow, 1, z), Y(tailUp, 1, z), i / 3), z]))));
    const xb = xc.slice(0, -1), zc = range(27, (i) => i / 26);
    const lane = (f: (x: number, z: number) => number, turn: boolean) => sheet(zc.map((t) => xb.map((x): P3 => { const z = mix(z1, boomEnd(x), 1 - (1 - t) ** 1.35); return [x, f(x, z), z]; })), turn);
    g.push(lane(tailUp, true), lane(tailLow, false));
    for (const k of [0, 1] as const) g.push(sheet(zc.map((t) => { const x = BOOM_X[k], z = mix(z1, boomEnd(x), 1 - (1 - t) ** 1.35); return range(4, (i): P3 => [x, mix(tailLow(x, z), tailUp(x, z), i / 3), z]); }), k === 0));
    // the sleeve, with its toothed rear edge, a hand's breadth of its inside with it
    const n = dense(TEETH * 4), as = range(n + 1, (i) => (i / n) * Math.PI * 2), end = (a: number) => SLEEVE_Z + 0.075 * (tooth(a) - 0.5);
    g.push(sheet(range(13, (j) => as.map((a) => sleeveAt(a, mix(z1, end(a), j / 12))))));
    g.push(sheet([0, 1, 2].map((j) => as.map((a): P3 => { const [x, y] = sleeveAt(a, SLEEVE_Z), q = 1 - [0, 0.005, 0.014][j] / SLEEVE_R; return [ENGINE.x + (x - ENGINE.x) * q, ENGINE.y + (y - ENGINE.y) * q, end(a) - [0, 0.001, 0.3][j]]; }))));
  }

  const skin = creased(join(g.flatMap(pair)));
  const gz = [GLASS_Z[0], -8.195, -8.18, -8.155, -8.12, -8.07, -8.01, -7.95, ...grid(-7.9, GLASS_K, 0.07), ...grid(GLASS_K, GLASS_Z[1] - 0.03, 0.06).slice(1), -5.635, -5.625, GLASS_Z[1]];
  const glass = (out = 0) => { const q = clearView(gz.map((z) => { const w = glassX(z); return put(range(17, (i): P2 => { const x = w * (1 - i / 16); return [x, lineY(topRow(z), x)]; }), z); })); if (out) push(q, out); return q; };
  return { skin, glass, duct: join(pair(duct)) };
}

// --- places on the skin, for the parts that sit on it --------------------------------------------------------------------------------------

/** the outline's right half at z, belly to top (straight across the intake's mouth) */
export function outline(z: number): P2[] {
  const q = Math.max(NOSE_Z, z), roof = topRow(Math.min(q, PART_Z)).slice().reverse();
  if (q <= LIP.zo) return [...noseRow(q), ...roof.slice(1)];
  if (q > PART_Z) { const e = Math.min(BOOM_X[1], 2.45), xs = [0, 0.1, 0.2, 0.3, 0.45, 0.6, ENGINE.x, 0.95, 1.1, 1.25, 1.35, ...steps(BOOM_X[0], e, 0.12)]; return [...xs.map((x): P2 => [x, tailLow(x, q)]), ...xs.slice().reverse().map((x): P2 => [x, tailUp(x, q)])]; }
  const up = [...shoulderRow(q).slice().reverse(), ...(q < LIP_Z ? topRow(LIP_Z + 1e-6).slice().reverse() : roof).slice(1)];
  if (q < LIP.zl) return [...noseRow(q).filter((p) => p[1] < -0.66), ...ledgeRow(q), ...up.slice(1)];
  return [...(q < LIP.zn ? [...noseRow(q).filter((p) => p[0] < 0.5 && p[1] < -0.6), ...lowRow(q).filter((p) => p[0] > 0.9)] : lowRow(q)), ...ledgeRow(q).slice(1), ...up.slice(1)];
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
