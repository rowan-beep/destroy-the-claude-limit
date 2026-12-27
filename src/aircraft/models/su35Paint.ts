// The Su-35S's paint: the production jets' scheme (dark blue-grey above, light blue below, a pale grey radome and fin caps), the bare
// metal of the engine bays, the gun's blast panel and the tailplanes' boxes, and drawn on it the panel lines, rivets, louvres, warnings
// and numbers. Everything is listed in metres (body frame).
// Where the colours meet, the stripe on the intakes, the pale windows and hatches, the numbers' and letters' places: read off photographs
// of jet 07 at Le Bourget in 2013 (Vitaly V. Kuzmin) and off straight-on views, under a metre grid, of "Su-35S (War Thunder)" by
// 610member (Sketchfab, CC BY). None of the model's textures is used.
// GUESS: the panel lines and rivet rows between those places follow the Su-27 family's frames and spars by eye, good to about 5 cm; the
// colours were picked from the photographs' shaded sides.
import { P2, Livery, line, weather, prng } from './kit';
import { type Detail16, paintDetails16 } from './f16Details';
import { smallText } from './f15exDetails';
import { lowVis } from './f16';
import { fin, wing, lefHinge, flapHinge, skinY, POD, stab, LEF, FLAPERON, RUDDER } from './su35Shape';

export const SU35_TOP = '#6a727b', SU35_BOTTOM = '#a5bac4';
const RADOME = '#888e8b', METAL = '#6d655c';
/** the pods' sides are painted on a part of the side sheet nothing else uses, this much lower */
export const POD_SHEET = { x: 7.15, z: 0, y: -1, dz: 0, dy: -2.05 } as const;
/** between the engine and the ventral fin (which hides it from the side sheet) the bay's wall is plain metal */
export const BAY_WALL = { x: 2.02, z0: 3.56, z1: 5.62, y: -0.36, at: [3.5, -0.62] as [number, number] };

const box = (a0: number, b0: number, a1: number, b1: number): number[] => [a0, b0, a1, b0, a1, b1, a0, b1];
const shut = (v: number[]): number[] => [...v, v[0], v[1]];
const round = (a0: number, b0: number, a1: number, b1: number, r: number): number[] => {
  const o: number[] = [];
  for (const [ca, cb, q] of [[a1 - r, b1 - r, 0], [a0 + r, b1 - r, 1], [a0 + r, b0 + r, 2], [a1 - r, b0 + r, 3]]) for (let i = 0; i <= 5; i++) { const t = ((q + i / 5) * Math.PI) / 2; o.push(ca + Math.cos(t) * r, cb + Math.sin(t) * r); }
  return [...o, o[0], o[1]];
};
const oval = (a: number, b: number, ra: number, rb = ra, n = 24): number[] => Array.from({ length: n + 1 }, (_, i) => [a + Math.cos((i / n) * 2 * Math.PI) * ra, b + Math.sin((i / n) * 2 * Math.PI) * rb]).flat();
const every = (a: number, b: number, d: number): number[] => { const n = Math.max(1, Math.round((b - a) / d)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
const beside = (f: (x: number) => number, d: number, a: number, b: number): number[] => every(a, b, 0.4).flatMap((x) => [x, f(x) + d]);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** where dark meets light on the sides: the strakes' edge, the wing's root, the boom's slanted line */
const EDGE: P2[] = [[-10.06, 0.05], [-9.4, 0.105], [-9, 0.14], [-8.5, 0.17], [-7.5, 0.182], [-6.5, 0.192], [-5.5, 0.2], [-4.5, 0.21], [-3.7, 0.23], [-2.9, 0.28], [-1.9, 0.29], [2.55, 0.2], [3.25, 0.24], [4.2, -0.29], [4.7, -0.4], [6.55, -0.36], [6.56, 0.05], [9.6, 0.02]];
const edgeY = (z: number) => { let i = 0; while (i + 2 < EDGE.length && z > EDGE[i + 1][0]) i++; const [a, b] = [EDGE[i], EDGE[i + 1]]; return mix(a[1], b[1], (z - a[0]) / (b[0] - a[0])); };
/** the radome's joint leans: forward at its top */
const JOINT: P2[] = [[-10.02, 0.75], [-9.99, 0.6], [-9.93, 0.1], [-9.87, -0.4], [-9.86, -0.6]];
/** the bare metal round the gun's muzzle (right strake): its upper edge, x by z */
const BLAST: P2[] = [[-7.62, 0.735], [-6.8, 0.77], [-6, 0.8], [-5.98, 0.815], [-4.98, 0.83]];

const F = [0.2], M = [0.32], N = [0.46];
const FRAMES = [-9.3, -8.52, -7.55, -6.95, -6.2, -5.62];
/** panels along the wing, parallel to its rear spar: distance ahead of the flaperon's hinge, half width, from, to */
const PLANKS: readonly (readonly [number, number, number, number])[] = [[0.42, 0.13, 2.7, 4.35], [0.42, 0.13, 4.55, 6.5], [0.95, 0.14, 2.6, 4.2], [0.95, 0.14, 4.4, 6.05], [1.5, 0.14, 2.55, 3.95], [1.5, 0.14, 4.1, 5.0], [2.05, 0.13, 2.5, 3.75], [2.55, 0.12, 2.5, 3.1]];
const plank = ([d, w, a, b]: readonly [number, number, number, number]): number[] => {
  const k = 0.3889, l = Math.hypot(1, k), at = (s: number, t: number): P2 => { const x = mix(a, b, s); return [x - (k * t) / l, flapHinge(x) - d + t / l]; }, L = b - a, o: number[] = [];
  for (let i = 0; i <= 8; i++) { const t = -Math.PI / 2 + (i / 8) * Math.PI; o.push(...at(1 - (w / L) * (1 - Math.cos(t)), Math.sin(t) * w)); }
  for (let i = 0; i <= 8; i++) { const t = Math.PI / 2 + (i / 8) * Math.PI; o.push(...at((w / L) * (1 + Math.cos(t)), Math.sin(t) * w)); }
  return shut(o);
};
const wingLines = (cv: 'T' | 'B'): Detail16[] => {
  const o: Detail16[] = [], in_ = (x: number, z: number) => z > lefHinge(x) + 0.09 && z < flapHinge(x) - 0.06;
  // the spars' rivets and the joints of the long panels between them
  for (const d of [0.14, 0.68, 1.22, 1.78, 2.3]) {
    let b = 2.45;
    while (b < 6.95 && in_(b + 0.05, flapHinge(b + 0.05) - d)) b += 0.05;
    if (b > 2.7) { o.push([cv, 0, 'R', beside(flapHinge, -d, 2.45, b)]); if (d > 0.2) o.push([cv, 0, 'L', beside(flapHinge, -d + 0.035, 2.45, b), F]); }
  }
  for (const p of PLANKS) if (cv === 'T' || p[0] < 1.2) o.push([cv, 0, 'L', plank(p), cv === 'T' ? M : F]);
  // the ribs
  for (const x of [2.45, 3.4, 4.3, 5.4, 6.1, 6.7]) { const p = [x, lefHinge(x) + 0.08, x, (x > FLAPERON[1] ? wing.te(x) : flapHinge(x)) - 0.04]; o.push(x === 5.4 || x === 2.45 ? [cv, 0, 'L', p, M] : [cv, 0, 'R', p]); }
  // the front flap: rivets behind its nose and before its hinge, its three joints
  o.push([cv, 0, 'R', beside(lefHinge, -0.06, LEF[0] + 0.1, LEF[1] - 0.1)], [cv, 0, 'R', beside(lefHinge, 0.05, 2.45, 6.8)], [cv, 0, 'L', beside(lefHinge, -0.25, LEF[0] + 0.1, LEF[1] - 0.15), F]);
  for (const x of [3.05, 4.05, 5.05, 6.0]) o.push([cv, 0, 'L', [x, wing.le(x) + 0.04, x, lefHinge(x) - 0.02], M]);
  // the flaperon's ribs, the joint of the wing's end
  for (const x of every(2.6, 5.1, 0.42)) o.push([cv, 0, 'R', [x, flapHinge(x) + 0.13, x, wing.te(x) - 0.05]]);
  o.push([cv, 0, 'R', beside(flapHinge, 0.11, 2.4, 5.25)], [cv, 0, 'L', beside(wing.te, -0.09, 2.4, 5.25), F], [cv, 0, 'L', beside(wing.te, -0.13, 5.4, 7.2), M]);
  // the tanks' caps
  for (const [x, z] of [[2.95, 1.75], [3.5, 1.25], [4.2, 1.9], [4.75, 2.42], [3.75, 2.05], [5.7, 2.7]]) if (in_(x, z)) o.push([cv, 0, 'O', [x, z], [0.055]], [cv, 0, 'C', [x, z], [0.045]]);
  return o;
};
/** the tailplane's bare box: from its nose back to a line two thirds down */
const STAB_BOX: P2[] = [[2.32, 4.36], [4.72, 6.74], [4.75, 7.02], [4.56, 7.42], [2.43, 6.13], [2.32, 6.1]];
const stabLines = (cv: 'T' | 'B'): Detail16[] => [
  [cv, 0, 'L', shut(STAB_BOX.flat()), M],
  ...[0.45, 0.95].map((d): Detail16 => [cv, 0, 'R', [2.4, 4.42 + d, 4.68 - d * 0.1, 6.68 + d * 0.62]]),
  ...[2.85, 3.35, 3.85, 4.3].map((x): Detail16 => [cv, 0, 'R', [x, stab.le(x) + 0.12, x, 6.1 + (x - 2.4) * 0.6]]),
  ...[2.75, 3.3, 3.85, 4.4].map((x): Detail16 => [cv, 0, 'L', [x, 6.2 + (x - 2.4) * 0.6, x, stab.te(x) - 0.03], F]),
  [cv, 0, 'O', [2.75, 5.5], [0.05]],
];
/** the bare metal on the engines' backs: within the creases where they stand out of the shelves */
const DECK: P2[] = [[1.73, 3.5], [1.775, 3.7], [1.8, 3.9], [1.838, 4.2], [1.85, 4.5], [1.88, 5.2], [1.9, 5.66], [0.725, 5.66], [0.71, 5.2], [0.702, 4.8], [0.7, 4.5], [0.706, 4.2], [0.72, 3.9], [0.736, 3.7], [0.757, 3.5]];
/** the louvres on the intakes' walls */
const LOUVRES: Detail16[] = [0, 1].flatMap((r) => Array.from({ length: 19 }, (_, k): Detail16 => { const z = -2.86 + k * 0.057 + r * 0.02, y = 0.03 - r * 0.155 - k * 0.0032; return ['S', 0, 'A', [z, y, z + 0.016, y, z + 0.026, y - 0.115, z + 0.01, y - 0.115], [0.5]]; }));

// prettier-ignore
const DETAILS: readonly Detail16[] = [
  // --- the sides ('S': z, y): the radome's joint, its lightning strips, the nose's frames and doors
  ['S', 0, 'L', JOINT.flat(), [0.62]],
  ['S', 0, 'R', JOINT.map(([z, y]) => [z + 0.035, y]).flat()],
  ['S', 0, 'L', [-11.06, 0.33, -10.5, 0.47, -10, 0.565], [0.55]],
  ['S', 0, 'L', [-11.03, 0.14, -10.5, 0.24, -9.97, 0.32], [0.55]],
  ['S', 0, 'L', [-10.99, -0.15, -10.5, -0.1, -9.93, -0.055], [0.55]],
  ['S', 0, 'L', [-10.95, -0.34, -10.5, -0.34, -10.05, -0.315], [0.55]],
  ...FRAMES.flatMap((z): Detail16[] => [['S', 0, 'L', [z, 0.6 + (z + 9.3) * 0.17, z, -0.5], M], ['S', 0, 'R', [z + 0.03, 0.58 + (z + 9.3) * 0.17, z + 0.03, -0.45]]]),
  ['S', 0, 'R', [-8.48, 0.78, -8.48, 0.2]],
  ['S', 0, 'L', EDGE.slice(0, 10).map(([z, y]) => [z, y - 0.012]).flat(), M],
  ['S', 0, 'R', EDGE.slice(1, 9).map(([z, y]) => [z, y - 0.045]).flat()],
  ['S', 0, 'R', EDGE.slice(1, 9).map(([z, y]) => [z, y + 0.03]).flat()],
  ['S', 0, 'L', [-9.85, 0.67, -9.3, 0.8, -8.9, 0.875], M],
  ['S', 0, 'R', [-8.4, 0.9, -7.5, 1.03, -6.5, 1.19, -5.9, 1.28]],
  ['S', 0, 'L', round(-9.8, -0.28, -9.36, 0.0, 0.03), F],
  ['S', 0, 'L', round(-8.45, -0.2, -7.62, 0.1, 0.04), F],
  ['S', 0, 'L', round(-7.48, -0.14, -7.0, 0.1, 0.04), F],
  ['S', 0, 'L', round(-7.45, 0.34, -7.02, 0.72, 0.04), F],
  ['S', 0, 'L', round(-6.86, 0.36, -6.28, 0.78, 0.04), F],
  ['S', 0, 'L', round(-6.12, 0.5, -5.72, 0.86, 0.04), F],
  ['S', 0, 'O', [-8.4, 0.42], [0.105]], ['S', 0, 'L', oval(-8.4, 0.42, 0.1), M],
  ['S', 0, 'S', oval(-7.43, 0.71, 0.018, 0.022, 10)], ['S', 0, 'S', oval(-7.04, 0.72, 0.018, 0.022, 10)],
  ['S', 0, 'S', box(-7.68, -0.1, -7.6, -0.065)], ['S', 0, 'A', box(-6.68, -0.05, -6.6, 0.0), [0.6]],
  // the hump: frames, the long joint at its foot, doors
  ...[-4.95, -4.3, -3.55, -2.62, -1.8, -0.95, -0.1, 0.75].flatMap((z): Detail16[] => [['S', 0, 'L', [z, 1.3, z, 0.42], F], ['S', 0, 'R', [z + 0.035, 1.25, z + 0.035, 0.45]]]),
  ['S', 0, 'L', [-5.05, 0.92, -4, 0.9, -2.6, 0.84, -1, 0.74, 0.8, 0.62], F],
  ['S', 0, 'L', round(-3.42, 0.95, -2.8, 1.12, 0.03), F], ['S', 0, 'L', round(-1.7, 0.84, -1.08, 1.0, 0.03), F],
  // the strake's side under its edge, the intake's outer wall, the bay
  ['S', 0, 'L', [-4.45, 0.18, -4.45, -0.09], M], ['S', 0, 'R', [-4.42, 0.16, -4.42, -0.08]],
  ['S', 0, 'L', [-3.36, -0.02, -2.24, -0.56, -2.05, -0.58, -2.05, -0.99], M],
  ['S', 0, 'R', [-3.3, 0.0, -2.2, -0.52]],
  ...LOUVRES,
  ['S', 0, 'L', round(-2.92, -0.33, -1.72, 0.06, 0.03), F],
  ...[-1.46, -0.62, 0.28, 1.1, 1.92].flatMap((z): Detail16[] => [['S', 0, 'L', [z, -0.2, z, -1.02], M], ['S', 0, 'R', [z + 0.035, -0.24, z + 0.035, -0.98]]]),
  ['S', 0, 'L', [-2.05, -0.93, 0, -0.96, 2.28, -0.9], F],
  ['S', 0, 'L', round(-1.36, -0.72, -0.74, -0.42, 0.04), F], ['S', 0, 'L', round(0.42, -0.74, 0.98, -0.42, 0.04), F], ['S', 0, 'L', round(1.24, -0.7, 1.8, -0.42, 0.04), F],
  ['S', 0, 'L', [2.29, -0.2, 2.29, -1.0], [0.6]], ['S', 0, 'R', [2.33, -0.22, 2.33, -0.95]], ['S', 0, 'L', [2.92, -0.36, 2.92, -0.95], M], ['S', 0, 'L', [3.4, -0.36, 3.4, -0.95], N], ['S', 0, 'R', [2.4, -0.6, 3.4, -0.6]],
  ['S', 0, 'L', round(2.78, -0.62, 3.14, -0.44, 0.02), M], ['S', 0, 'L', round(2.5, -0.84, 2.8, -0.68, 0.02), M],
  ['S', 0, 'S', round(2.92, -0.352, 3.15, -0.318, 0.016)],
  // the boom: its frames, the joint before its hinge's fairing
  ...[2.45, 3.5, 4.35, 5.05].flatMap((z): Detail16[] => [['S', 0, 'L', [z, 0.24, z, -0.3], M]]),
  ['S', 0, 'R', [2.5, 0.17, 5.75, 0.2]], ['S', 0, 'L', [5.74, 0.24, 5.68, 0.0, 5.62, -0.22], N], ['S', 0, 'R', [5.7, 0.22, 5.64, 0.0, 5.58, -0.2]],
  // the fin: the front edge's sheath, the cap, ribs and spars, the rudder's; the plate at its foot
  ['S', 0, 'L', [...every(0.54, 1.95, 0.5).flatMap((y) => [fin.le(y) + 0.27, y]), fin.le(2.12) + 0.02, 2.12], N],
  ['S', 0, 'R', every(0.4, 1.9, 0.5).flatMap((y) => [fin.le(y) + 0.3, y])],
  ['S', 0, 'L', [fin.le(3.2), 3.2, 6.0, 3.2], N], ['S', 0, 'R', [fin.le(3.2) + 0.05, 3.165, 5.93, 3.165]],
  ...[0.92, 1.42, 1.9, 2.36, 2.86].map((y): Detail16 => ['S', 0, 'R', [fin.le(y) + 0.32, y, (y > RUDDER.y1 ? 5.9 : RUDDER.front(y) - 0.06), y]]),
  ...[0.35, 0.62].map((k): Detail16 => ['S', 0, 'R', every(0.34, 3.1, 0.5).flatMap((y) => [mix(fin.le(y) + 0.27, RUDDER.hinge(y), k), y])]),
  ['S', 0, 'L', [fin.le(0.5) + 0.27, 0.5, 4.86, 0.5], M],
  ['S', 0, 'L', every(0.34, 2.5, 0.5).flatMap((y) => [RUDDER.front(y) + 0.13, y]), F],
  ...[0.55, 0.98, 1.42, 1.86, 2.28].map((y): Detail16 => ['S', 0, 'R', [RUDDER.front(y) + 0.16, y, 5.87, y + 0.05]]),
  ['S', 0, 'L', round(4.1, 0.94, 4.42, 1.12, 0.02), F], ['S', 0, 'L', round(4.72, 1.42, 4.92, 1.7, 0.02), F],
  // the ventral fin
  ['S', 0, 'R', [3.86, -0.55, 5.36, -0.55]], ['S', 0, 'L', [4.0, -0.62, 4.42, -1.2], F], ['S', 0, 'R', [4.42, -0.6, 4.42, -1.2]], ['S', 0, 'R', [4.9, -0.6, 4.9, -1.12]],
  // the sting
  ...[7.62, 8.1].map((z): Detail16 => ['S', 0, 'L', [z, 0.36, z, -0.26], M]), ['S', 0, 'L', [8.91, 0.24, 8.91, -0.2], [0.6]], ['S', 0, 'R', [8.88, 0.22, 8.88, -0.19]],
  // the pods (on their own part of the sheet)
  ...[0.95, 1.75, 2.6, 3.45, 4.3].flatMap((z): Detail16[] => [['S', 0, 'L', [z, -1.5, z, -2.25], M]]), ['S', 0, 'L', round(0.8, -0.066, 4.5, 0.066, 0.06).map((q, i, a) => (i % 2 ? q + POD.y(a[i - 1]) + POD_SHEET.dy : q)), M], ['S', 0, 'R', round(0.83, -0.04, 4.47, 0.04, 0.035).map((q, i, a) => (i % 2 ? q + POD.y(a[i - 1]) + POD_SHEET.dy : q))],

  // --- from above ('T': x, z): the nose
  ['T', 0, 'L', [0, -10.02, 0.36, -10.02, 0.6, -9.97], [0.62]], ['T', 0, 'R', [0, -9.985, 0.36, -9.985, 0.58, -9.94]],
  ['T', 0, 'L', [0.3, -11.06, 0.36, -10.5, 0.395, -10.02], [0.55]],
  ['T', 0, 'L', [0, -9.42, 0.55, -9.42], F], ['T', 0, 'R', [0, -9.385, 0.55, -9.385]],
  ['T', 0, 'L', [0.36, -9.98, 0.42, -9.3, 0.5, -8.6, 0.54, -7.6, 0.53, -6.4, 0.46, -5.72, 0, -5.66], M],
  ['T', 0, 'R', [0.4, -9.95, 0.46, -9.3, 0.54, -8.6, 0.575, -7.6, 0.565, -6.4]],
  ...[-8.52, -7.55, -6.95, -6.2].map((z): Detail16 => ['T', 0, 'L', [0.52, z, 0.92, z], F]),
  // the hump and the strakes
  ['T', 0, 'L', [0, -5.12, 0.16, -5.13, 0.34, -4.6, 0.43, -3.6, 0.48, -2.4, 0.45, -1, 0.38, 0.4, 0.32, 2], M],
  ['T', 0, 'R', [0.38, -4.6, 0.47, -3.6, 0.52, -2.4, 0.49, -1, 0.42, 0.4, 0.36, 2]],
  ...[-4.95, -4.3, -3.55, -2.62, -1.8, -0.95, -0.1, 0.75, 1.65].flatMap((z): Detail16[] => [['T', 0, 'L', [0, z, 0.46, z], M], ['T', 0, 'R', [0, z + 0.035, 0.44, z + 0.035]]]),
  ['T', 0, 'L', round(-0.14, -4.15, 0.14, -3.72, 0.03), F], ['T', 0, 'L', round(-0.17, -3.4, 0.17, -2.78, 0.03), M], ['T', 0, 'L', round(-0.2, -2.34, 0.2, -1.94, 0.03), F], ['T', 0, 'L', round(-0.17, -0.8, 0.17, -0.26, 0.03), M], ['T', 0, 'L', round(-0.15, 0.95, 0.15, 1.5, 0.03), F],
  ['T', 0, 'L', oval(0, -1.68, 0.085), M], ['T', 0, 'C', [0, -1.68], [0.07]],
  ['T', 0, 'L', [0.76, -5.0, 0.8, -4.3, 0.86, -3.6, 0.98, -2.62, 1.06, -1.4], F],
  ...[-4.3, -3.55, -2.62].flatMap((z): Detail16[] => [['T', 0, 'L', [0.5, z, 1.2 - (z + 3) * 0.28, z], F], ['T', 0, 'R', [0.5, z + 0.035, 1.18 - (z + 3) * 0.28, z + 0.035]]]),
  ['T', 0, 'R', [1.2, -5.0, 1.42, -3.6, 1.72, -2.62, 1.88, -2.2]],
  ['T', 0, 'L', round(0.56, -3.44, 0.84, -2.76, 0.03), F], ['T', 0, 'L', round(1.0, -2.5, 1.5, -1.75, 0.05), M], ['T', 0, 'L', round(0.6, -2.44, 0.9, -1.8, 0.04), F],
  // the middle: tank doors, frames, the engines' decks
  ...[-1.35, -0.4, 0.55, 1.5, 2.45].flatMap((z): Detail16[] => [['T', 0, 'L', [0.5, z, 2.1, z], M], ['T', 0, 'R', [0.5, z + 0.035, 2.1, z + 0.035]]]),
  ...[1.08, 1.96].flatMap((x): Detail16[] => [['T', 0, 'L', [x, -1.35, x, 2.45], F], ['T', 0, 'R', [x + 0.035, -1.35, x + 0.035, 2.45]]]),
  ['T', 0, 'L', round(0.62, -1.2, 1.0, -0.56, 0.05), F], ['T', 0, 'L', round(1.2, -1.2, 1.84, -0.56, 0.06), F], ['T', 0, 'L', round(0.62, -0.25, 1.0, 0.4, 0.05), F], ['T', 0, 'L', round(1.2, -0.25, 1.84, 0.4, 0.06), F],
  ['T', 0, 'L', round(0.62, 0.7, 1.0, 1.35, 0.05), F], ['T', 0, 'L', round(1.2, 0.7, 1.84, 1.35, 0.06), F], ['T', 0, 'L', round(0.66, 1.64, 1.72, 2.3, 0.06), F],
  ['T', 0, 'L', [0.62, 2.62, 1.85, 2.62], N], ['T', 0, 'R', [0.64, 2.66, 1.83, 2.66]], ['T', 0, 'L', [0.62, 3.5, 1.86, 3.5], [0.6]], ['T', 0, 'L', [1.24, 2.62, 1.24, 3.5], F],
  ...[4.1, 4.8, 5.3].map((z): Detail16 => ['T', 0, 'L', [0.68, z, 1.86, z], N]), ...[0.92, 1.24, 1.56].flatMap((x): Detail16[] => [['T', 0, 'L', [x, 3.5, x, 5.6], M], ['T', 0, 'R', [x + 0.03, 3.55, x + 0.03, 5.55]]]),
  ['T', 0, 'L', [0.62, 5.6, 1.88, 5.6], [0.6]],
  // the shelf between the engines, the sting
  ['T', 0, 'L', [0.31, 2.3, 0.3, 5.6, 0.3, 8.0], F], ...[2.5, 3.38, 5.0, 5.68, 6.6, 7.6].map((z): Detail16 => ['T', 0, 'L', [0, z, 0.58, z], M]), ['T', 0, 'R', [0.03, 5.72, 0.55, 5.72]], ['T', 0, 'L', [0, 8.91, 0.2, 8.91], [0.6]],
  // the wing, the tailplanes
  ...wingLines('T'), ...stabLines('T'),
  ['T', 0, 'S', oval(4.57, 0.3, 0.012, 0.012, 8)],

  // --- from below ('B': x, z): the nose
  ['B', 0, 'L', [0, -9.86, 0.4, -9.87, 0.62, -9.9], [0.62]], ['B', 0, 'R', [0, -9.82, 0.4, -9.83, 0.6, -9.86]],
  ['B', 0, 'L', [0.29, -10.95, 0.36, -10.5, 0.4, -9.88], [0.55]], ['B', 0, 'L', [0, -11.1, 0, -9.88], [0.55]],
  ['B', 0, 'L', round(-0.32, -9.66, 0.32, -9.34, 0.05), M], ['B', 0, 'L', [0, -8.52, 0.66, -8.52], M], ['B', 0, 'R', [0, -8.48, 0.66, -8.48]],
  ['B', 0, 'L', [0, -7.55, 0.8, -7.55], M], ['B', 0, 'L', [0, -6.86, 0.92, -6.86], N], ['B', 0, 'R', [0, -6.82, 0.9, -6.82]], ['B', 0, 'L', [0, -5.62, 1.08, -5.62], M], ['B', 0, 'L', [0, -4.45, 1.26, -4.45], M],
  ['B', 0, 'R', [0.62, -9.2, 0.78, -7.6, 0.98, -6.2, 1.2, -4.6, 1.42, -3.7]], ['B', 0, 'L', [0.28, -6.84, 0.28, -3.4], F], ['B', 0, 'L', [0.72, -6.84, 0.74, -4.0], F], ['B', 0, 'R', [0.3, -6.8, 0.3, -3.4]],
  ['B', 0, 'L', round(0.36, -6.6, 0.66, -5.9, 0.04), F], ['B', 0, 'L', round(0.36, -5.4, 0.68, -4.65, 0.04), F],
  ['B', -1, 'S', oval(-0.46, -6.62, 0.03, 0.024, 12)], ['B', 0, 'O', [0, -7.02], [0.05]],
  // the tunnel between the engines, the keel
  ...[-3.3, -2.4, -1.5, -0.6, 0.3, 1.2, 2.1, 3.0, 3.9, 4.8].map((z): Detail16 => ['B', 0, 'L', [0.08, z, 0.6, z], M]), ['B', 0, 'R', [0.12, -3.3, 0.12, 1.1]], ['B', 0, 'L', round(0.16, -1.36, 0.5, -0.74, 0.04), F], ['B', 0, 'L', round(0.16, 1.36, 0.5, 1.94, 0.04), F],
  ['B', 0, 'S', box(0.012, -1.13, 0.05, -1.05)], ['B', 0, 'S', box(0.012, 0.83, 0.05, 0.92)],
  ['B', 0, 'L', [0, 5.69, 0.57, 5.69], N], ['B', 0, 'R', [0, 5.73, 0.55, 5.73]], ['B', 0, 'L', [0.29, 5.7, 0.28, 7.7], F], ['B', 0, 'L', [0, 8.91, 0.2, 8.91], [0.6]],
  // the intakes' floors: their ribbed panels, frames, doors
  ...every(-1.86, -0.92, 0.047).map((z): Detail16 => ['B', 0, 'L', [0.78, z, 1.47, z], [0.24]]), ['B', 0, 'L', round(0.74, -1.92, 1.52, -0.86, 0.04), M],
  ['B', 0, 'L', [0.7, -2.06, 1.52, -2.06], M], ['B', 0, 'R', [0.72, -2.02, 1.5, -2.02]],
  ...[-0.62, 0.28, 1.1, 1.92].flatMap((z): Detail16[] => [['B', 0, 'L', [0.68, z, 1.7, z], M], ['B', 0, 'R', [0.68, z + 0.035, 1.7, z + 0.035]]]),
  ['B', 0, 'L', round(0.8, -0.46, 1.4, 0.14, 0.05), F], ['B', 0, 'L', round(0.8, 0.42, 1.34, 0.98, 0.05), F], ['B', 0, 'L', round(0.78, 1.24, 1.32, 1.8, 0.05), F], ['B', 0, 'C', [1.1, 1.52], [0.06]],
  // the bays' bare metal
  ['B', 0, 'L', [0.64, 2.29, 1.76, 2.29], [0.6]], ['B', 0, 'R', [0.66, 2.33, 1.74, 2.33]], ['B', 0, 'L', [0.64, 3.4, 1.82, 3.4], N], ['B', 0, 'L', [0.64, 4.72, 1.84, 4.72], N], ['B', 0, 'L', [0.62, 5.6, 1.86, 5.6], [0.6]],
  ['B', 0, 'L', [1.22, 2.3, 1.22, 5.6], M], ['B', 0, 'R', [1.25, 2.36, 1.25, 5.56]], ['B', 0, 'L', oval(1.12, 2.68, 0.16), M], ['B', 0, 'L', round(0.8, 3.62, 1.12, 4.5, 0.04), M], ['B', 0, 'L', round(1.34, 3.62, 1.68, 4.5, 0.04), M], ['B', 0, 'L', round(0.84, 4.86, 1.12, 5.4, 0.04), F],
  ['B', 0, 'L', oval(1.04, 4.67, 0.032, 0.032, 14), N], ['B', -1, 'S', oval(-0.87, 4.86, 0.036, 0.036, 14)],
  // the booms from below: the outlet with its bars and the round drain
  ['B', -1, 'S', round(-2.05, 2.9, -1.965, 3.11, 0.04)], ['B', 1, 'S', oval(2.03, 2.58, 0.034, 0.03, 14)], ['B', 1, 'S', oval(1.89, 3.07, 0.02, 0.02, 12)], ['B', 0, 'L', [1.9, 2.43, 2.12, 2.43], N], ['B', 0, 'R', [1.9, 2.47, 2.12, 2.47]],
  // the nose gear's door
  ['B', -1, 'L', [-0.26, -4.505, -0.26, -6.76, -0.2, -6.86, 0.2, -6.86, 0.26, -6.76, 0.26, -4.505, -0.26, -4.505], N],
  // the main gear's doors: the one over the wheel, the one over the leg; the crescent in the engine box's wall
  ['B', 0, 'L', [1.49, -1.28, 1.79, -1.28, 1.86, -1.2, 2.205, -1.06, 2.205, 0.21, 1.62, 0.21], M], ['B', 0, 'L', [2.007, 0.21, 2.032, 0.6, 2.053, 1, 2.073, 1.5, 2.111, 2, 2.13, 2.16, 2.118, 2.36, 1.8, 2.36], M],
  ['S', 0, 'L', [-1.28, 0.16, -1.28, -0.086, -1.2, -0.095, -1.06, -0.214, -0.95, -0.27, -0.8, -0.299, -0.6, -0.287, -0.4, -0.255, -0.2, -0.22, 0, -0.214, 0.21, -0.231, 0.6, -0.26, 1.5, -0.309, 2.36, -0.335, 2.36, 0.16], M], ['S', 0, 'L', [0.21, -0.231, 0.21, 0.18], M],
  // the wing, the tailplanes
  ...wingLines('B'), ...stabLines('B'),
  // the holes and slots in the front flap's lower face
  ...every(2.6, 6.5, 0.55).flatMap((x): Detail16[] => [['B', 0, 'O', [x, wing.le(x) + 0.17], [0.026]], ['B', 0, 'S', oval(x, wing.le(x) + 0.17, 0.011, 0.011, 8)], ['B', 0, 'L', round(x + 0.17, wing.le(x + 0.22) + 0.1, x + 0.31, wing.le(x + 0.22) + 0.145, 0.02), M]]),
];

/** the numbers' strokes in a box 1 wide and 1.6 high, corners cut as on the real jets */
const DIGITS: Record<string, P2[][]> = {
  '0': [[[0.25, 0], [0.75, 0], [1, 0.25], [1, 1.35], [0.75, 1.6], [0.25, 1.6], [0, 1.35], [0, 0.25], [0.25, 0]]],
  '6': [[[1, 1.35], [0.75, 1.6], [0.25, 1.6], [0, 1.35], [0, 0.25], [0.25, 0], [0.75, 0], [1, 0.25], [1, 0.65], [0.75, 0.9], [0, 0.9]]],
  '2': [[[0, 1.3], [0, 1.35], [0.25, 1.6], [0.75, 1.6], [1, 1.35], [1, 1.05], [0, 0.15], [0, 0], [1.02, 0]]],
  '7': [[[-0.02, 1.6], [1, 1.6], [1, 1.42], [0.3, 0]]],
};

/** the paint of one side's jets; without `scheme` only the markings, the bare metal and the radome (under a paint job of the player's own) */
export function liverySu35(team: string, scheme = true): Livery {
  const L = new Livery({ half: 11.5, z0: -12.6, len: 23, y0: -2.5, height: 6.4 }, 3072, 3072, 3072); // (fine enough for the rivets)
  const { gt, gb, gs, gr, pt, pb, ps } = L, rnd = prng(35), blue = team === 'blue';
  const T = (x: number, z: number) => L.T(x, z), B = (x: number, z: number) => L.B(x, z), S = (z: number, y: number) => L.S(z, y);
  const shape = (g: CanvasRenderingContext2D, p: P2[], c: string | CanvasGradient) => {
    g.fillStyle = c;
    g.beginPath();
    p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath();
    g.fill();
  };
  const smudge = (g: CanvasRenderingContext2D, [x, y]: P2, rx: number, ry: number, c: string, a: number) => {
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    q.addColorStop(0, `rgba(${c},${a})`);
    q.addColorStop(0.6, `rgba(${c},${a * 0.5})`);
    q.addColorStop(1, `rgba(${c},0)`);
    g.save();
    g.translate(x, y);
    g.scale(rx, ry);
    g.fillStyle = q;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };

  // --- the two colours: on the sides they meet along a line (elsewhere the skin's own shading blends them)
  if (scheme) {
    // (the lower colour reaches a little under the upper one: no half-clear seam between them)
    shape(gs, [...EDGE.map(([z, y]) => S(z, y + 0.06)), S(9.6, -1.4), S(-10.06, -1.4)], SU35_BOTTOM);
    shape(gs, [...EDGE.map(([z, y]) => S(z, y)), S(9.6, 3.9), S(-10.06, 3.9)], SU35_TOP);
    for (const s of [-1, 1]) {
      // the pods: dark all round
      shape(gb, [B(7.2 * s, 0.2), B(7.75 * s, 0.2), B(7.75 * s, 5.4), B(7.2 * s, 5.4)], SU35_TOP);
    }
    shape(gs, [S(0.2, -1.42), S(5.4, -1.42), S(5.4, -2.4), S(0.2, -2.4)], SU35_TOP);
  }
  // --- the pale skin over the aerials: the fins' caps, the foot of their front edge (its lowest part, which the hump would share on this sheet, is in su35Details.ts)
  {
    shape(gs, [S(fin.le(3.2) - 0.1, 3.2), S(6.2, 3.2), S(6.2, 3.8), S(4.9, 3.8)], RADOME);
    shape(gs, [...every(0.54, 1.95, 0.4).map((y) => S(fin.le(y) + 0.27, y)), S(fin.le(2.14) - 0.02, 2.14), ...every(0.54, 2.0, 0.4).reverse().map((y) => S(fin.le(y) - 0.06, y))], RADOME);
  }
  // --- the radome
  shape(gs, [...JOINT.map(([z, y]) => S(z, y)), S(-12.6, -0.9), S(-12.6, 1.2), S(-10.04, 1.2)], RADOME);
  shape(gt, [T(-1, -12.6), T(1, -12.6), T(1, -9.95), T(0.6, -9.97), T(0.36, -10.02), T(-0.36, -10.02), T(-0.6, -9.97), T(-1, -9.95)], RADOME);
  shape(gb, [B(-1, -12.6), B(1, -12.6), B(1, -9.93), B(0.62, -9.9), B(0.4, -9.87), B(-0.4, -9.87), B(-0.62, -9.9), B(-1, -9.93)], RADOME);
  // the oval of pale skin on the strakes' edges
  for (const s of [-1, 1]) for (const [g, m] of [[gt, T], [gb, B]] as const) { g.save(); g.translate(...m(1.76 * s, -2.86)); g.rotate((g === gt ? -s : s) * 0.38); g.fillStyle = RADOME; g.beginPath(); g.ellipse(0, 0, 0.1 * (g === gt ? pt : pb), 0.3 * (g === gt ? pt : pb), 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  { const [x, y] = S(-2.86, 0.283); gs.fillStyle = RADOME; gs.beginPath(); gs.ellipse(x, y, 0.29 * ps, 0.036 * ps, -0.03, 0, Math.PI * 2); gs.fill(); }

  // --- bare metal: the engines' bays, the decks over them, the tailplanes' boxes
  const metal = (g: CanvasRenderingContext2D, p: P2[], a: P2, b: P2, k: readonly (readonly [number, string])[]) => { const q = g.createLinearGradient(...a, ...b); for (const [t, c] of k) q.addColorStop(t, c); shape(g, p, q); };
  const heat = [[0, '#8a8176'], [0.3, '#7b7268'], [0.33, METAL], [1, '#4f4841']] as const;
  metal(gs, [S(2.29, -0.33), S(3.62, -0.33), S(3.62, -1.1), S(2.29, -1.1)], S(2.29, 0), S(3.5, 0), [[0, '#8a8176'], [0.75, '#7b7268'], [1, METAL]]);
  for (const s of [-1, 1]) {
    metal(gb, [B(0.6 * s, 2.29), B(1.9 * s, 2.29), B(1.9 * s, 5.66), B(0.6 * s, 5.66)], B(0, 2.29), B(0, 5.66), heat);
    metal(gb, [B(1.9 * s, 2.43), B(2.13 * s, 2.43), B(2.13 * s, 5.7), B(1.9 * s, 5.7)], B(0, 2.43), B(0, 5.7), heat);
    metal(gt, DECK.map(([x, z]) => T(x * s, z)), T(0, 3.5), T(0, 5.66), [[0, '#77756f'], [0.6, '#6f6a62'], [1, '#5c554c']]);
    for (const [g, m] of [[gt, T], [gb, B]] as const) metal(g, STAB_BOX.map(([x, z]) => m(x * s, z)), m(3.2 * s, 4.6), m(2.9 * s, 6.9), [[0, '#5b6164'], [0.5, '#676c6e'], [1, '#5d6366']]);
    // (streaks along the hot skin)
    for (let i = 0; i < 60; i++) { const x = (0.78 + rnd() * 0.94) * s, z = 3.52 + rnd() * 1.7, c = rnd() < 0.6 ? '58,48,40' : '176,168,158'; line(gt, [T(x, z), T(x, Math.min(5.64, z + 0.2 + rnd() * 0.7))], (0.01 + rnd() * 0.05) * pt, `rgba(${c},${0.05 + rnd() * 0.1})`); line(gb, [B(x, z - 1.1), B(x, Math.min(5.64, z - 0.8 + rnd() * 1.1))], (0.01 + rnd() * 0.05) * pb, `rgba(${c},${0.05 + rnd() * 0.12})`); }
    // the tiles heat has browned and blued
    for (let i = 0; i < 26; i++) { const x = (0.9 + rnd() * 0.68) * s, z = 3.76 + rnd() * 1.6, w = 0.08 + rnd() * 0.1, h = 0.1 + rnd() * 0.16, c = ['96,74,52', '74,78,92', '120,108,92'][i % 3]; shape(gb, [B(x - w, z - h), B(x + w, z - h), B(x + w, z + h), B(x - w, z + h)], `rgba(${c},${0.08 + rnd() * 0.12})`); shape(gt, [T(x - w, z - h), T(x + w, z - h), T(x + w, z + h), T(x - w, z + h)], `rgba(${c},${0.06 + rnd() * 0.1})`); }
  }

  // --- the air's streaks behind the hinges, on the bodies and the fins; the belly's oil
  const streak = (g: CanvasRenderingContext2D, a: P2, b: P2, w: number, k: number) => { const q = g.createLinearGradient(...a, ...b); q.addColorStop(0, `rgba(46,48,50,${k})`); q.addColorStop(1, 'rgba(46,48,50,0)'); line(g, [a, b], w, q as unknown as string); };
  for (const s of [-1, 1]) for (const [g, m, q, k] of [[gt, T, pt, 0.8], [gb, B, pb, 1]] as const) {
    for (let i = 0; i < 80; i++) { const x = 2.3 + rnd() * 3, z = flapHinge(x) + 0.05 + rnd() * 0.08; streak(g, m(x * s, z), m(x * s, Math.min(wing.te(x), z + 0.15 + rnd() * 0.8)), (0.008 + rnd() * 0.035) * q, (0.04 + rnd() * 0.1) * k); }
    for (let i = 0; i < 90; i++) { const x = 2.2 + rnd() * 4.9, z = lefHinge(x) + 0.05 + rnd() * 1.6; streak(g, m(x * s, z), m(x * s, Math.min(wing.te(x), z + 0.25 + rnd() * 0.9)), (0.01 + rnd() * 0.045) * q, (0.02 + rnd() * 0.05) * k); }
    for (let i = 0; i < 60; i++) { const x = rnd() * 1.9, z = -4 + rnd() * 6.5; streak(g, m(x * s, z), m(x * s, z + 0.3 + rnd() * 1.1), (0.01 + rnd() * 0.05) * q, (0.02 + rnd() * 0.045) * k); }
    for (let i = 0; i < 26; i++) { const x = rnd() * 0.75, z = -9.6 + rnd() * 4; streak(g, m(x * s, z), m(x * s, z + 0.3 + rnd() * 0.8), (0.008 + rnd() * 0.02) * q, (0.02 + rnd() * 0.05) * k); }
    if (g === gb) { smudge(g, m(1.1 * s, 1.5), 0.4 * q, 0.9 * q, '50,44,36', 0.2); smudge(g, m(1.55 * s, 1.75), 0.12 * q, 0.5 * q, '40,34,28', 0.24); smudge(g, m(2.0 * s, 0.6), 0.16 * q, 0.9 * q, '46,42,38', 0.16); }
  }
  for (let i = 0; i < 150; i++) { const z = -9.6 + rnd() * 11.5, y = -0.95 + rnd() * 2; streak(gs, S(z, y), S(z + 0.2 + rnd() * 0.8, y), (0.01 + rnd() * 0.03) * ps, 0.02 + rnd() * 0.05); }
  for (let i = 0; i < 60; i++) { const y = 0.3 + rnd() * 2.8, z = fin.le(y) + 0.3 + rnd() * 1.8; streak(gs, S(z, y), S(z + 0.3 + rnd() * 0.8, y), (0.01 + rnd() * 0.03) * ps, 0.02 + rnd() * 0.05); }
  smudge(gs, S(5.7, -0.05), 0.5 * ps, 0.2 * ps, '36,32,30', 0.3);

  // --- the pale windows and hatches of the nose's sides
  const disc = (g: CanvasRenderingContext2D, [x, y]: P2, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const pale = '#c9ccc8', path = (v: number[]): P2[] => Array.from({ length: v.length / 2 }, (_, i) => S(v[2 * i], v[2 * i + 1]));
  shape(gs, path(oval(-9.15, 0.35, 0.1, 0.108, 10)), pale);
  shape(gs, path(round(-8.97, 0.29, -8.85, 0.355, 0.03)), pale);
  shape(gs, path(round(-9.42, 0.19, -9.35, 0.345, 0.012)), pale);
  disc(gs, S(-9.63, 0.19), 0.036 * ps, '#9aa09e'); disc(gs, S(-9.63, 0.19), 0.02 * ps, '#4b5156');
  paintDetails16(L, DETAILS, []);
  weather(gt, L.top.width, L.top.height, rnd, 0.7, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 0.7, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.6, [1, 0.1]);

  // --- the warning stripe along the intakes' sloping lips, the red hook at its foot
  const stripe = (g: CanvasRenderingContext2D) => {
    const a: P2 = [-3.02, -0.075], b: P2 = [-2.13, -0.51], n = 12, w = 0.062, at = (t: number, k: number) => S(mix(a[0], b[0], t) + k * 0.44 * w, mix(a[1], b[1], t) + k * 0.9 * w);
    for (let i = 0; i < n; i++) shape(g, [at(i / n, 0), at((i + 0.97) / n, 0), at((i + 0.97) / n + 0.03, -1), at(i / n + 0.03, -1)], i > n - 4 ? '#b8322a' : i % 2 ? '#d0a63a' : '#b8322a');
    shape(g, [S(-2.17, -0.5), S(-2.1, -0.53), S(-2.1, -0.68), S(-2.17, -0.68)], '#b8322a');
  };
  stripe(gs);
  // the radiation mark on the radome, dark edges round the glass
  disc(gs, S(-10.12, 0.12), 0.036 * ps, '#d9822b');
  for (let k = 0; k < 3; k++) { const [x, y] = S(-10.12, 0.12), a = -Math.PI / 2 + (k * 2 * Math.PI) / 3; gs.fillStyle = '#3a2a1c'; gs.beginPath(); gs.moveTo(x, y); gs.arc(x, y, 0.031 * ps, a - 0.5, a + 0.5); gs.closePath(); gs.fill(); }
  L.copySides();

  // --- the right strake's bare panel round the gun's muzzle, its rivets; the soot behind it
  {
    const top = [...BLAST], low = every(-7.62, -4.98, 0.33).reverse(), upper: P2[] = top.flatMap(([z, x], i): P2[] => (i + 1 < top.length ? every(z, top[i + 1][0], 0.2).slice(0, -1).map((q): P2 => [q, mix(x, top[i + 1][1], (q - z) / (top[i + 1][0] - z))]) : [[z, x]]));
    const steel = (g: CanvasRenderingContext2D, a: P2, b: P2) => { const q = g.createLinearGradient(...a, ...b); for (const [t, c] of [[0, '#b9b8b3'], [0.55, '#b2b0aa'], [0.8, '#a29d94'], [1, '#aca79f']] as const) q.addColorStop(t, c); return q; };
    const ys = upper.map(([z, x]): P2 => [z, skinY(x, z, true)]);
    shape(gt, [...upper.map(([z, x]) => T(x, z)), T(1.6, -4.98), T(1.2, -7.62)], steel(gt, T(0, -7.62), T(0, -4.98)));
    shape(gr, [...ys.map(([z, y]) => S(z, y)), ...low.map((z) => S(z, edgeY(z)))], steel(gr, S(-7.62, 0), S(-4.98, 0)));
    // (it folds under the strake's edge along its front half)
    shape(gb, [B(0.79, -7.4), B(1.0, -7.4), B(1.3, -5.96), B(0.8, -5.96)], '#a09c94');
    shape(gr, [...every(-7.4, -5.96, 0.24).map((z) => S(z, edgeY(z))), ...every(-7.4, -5.96, 0.24).reverse().map((z) => S(z, edgeY(z) - 0.09))], '#a9a69f');
    { const [x, y] = T(1.04, -5.02); gt.fillStyle = 'rgba(28,26,24,0.8)'; gt.beginPath(); gt.ellipse(x, y, 0.05 * pt, 0.075 * pt, 0, 0, Math.PI * 2); gt.fill(); }
    const rows: Detail16[] = [['T', 1, 'L', oval(1.04, -5.24, 0.085, 0.42).slice(24), M], ['T', 1, 'R', oval(1.04, -5.24, 0.1, 0.44).slice(24)], ['T', 1, 'L', upper.flatMap(([z, x]) => [x, z]), N], ['T', 1, 'L', [0.8, -5.98, 1.1, -5.98], N], ['T', 1, 'L', [0.83, -4.98, 1.24, -4.98], N], ['T', 1, 'R', upper.flatMap(([z, x]) => [x + 0.03, z])], ['T', 1, 'R', upper.flatMap(([z, x]) => [x + 0.1, z])]];
    for (const z of every(-7.4, -5.1, 0.23)) rows.push(['T', 1, 'R', [0.79, z, 1.2, z]]);
    paintDetails16(L, rows, []);
    line(gr, ys.map(([z, y]) => S(z, y)), 0.01 * ps, 'rgba(12,15,18,0.4)');
    for (const z of [-7.62, -5.98, -4.98]) line(gr, [S(z, edgeY(z)), S(z, skinY(0.8, z, true))], 0.01 * ps, 'rgba(12,15,18,0.4)');
    for (const z of every(-7.5, -5.1, 0.23)) for (let k = 0; k < 6; k++) disc(gr, S(z, edgeY(z) + 0.025 + k * 0.045), 0.005 * ps, 'rgba(8,10,12,0.4)');
    smudge(gt, T(1.05, -5.36), 0.09 * pt, 0.4 * pt, '60,50,40', 0.34); smudge(gr, S(-5.36, 0.4), 0.4 * ps, 0.08 * ps, '60,50,40', 0.3);
  }
  // a pale plate with louvres under the canopy's rear, right side
  {
    const y0 = skinY(0.67, -6.15, true), o = round(-6.31, y0 - 0.06, -5.99, y0 + 0.06, 0.04), p = Array.from({ length: o.length / 2 }, (_, i) => S(o[2 * i], o[2 * i + 1]));
    shape(gr, p, '#c6c8c4');
    line(gr, p, 0.008 * ps, 'rgba(12,15,18,0.5)');
    for (let k = 0; k < 9; k++) line(gr, [S(-6.245 + k * 0.024, y0 - 0.026), S(-6.235 + k * 0.024, y0 + 0.026)], 0.009 * ps, 'rgba(20,24,28,0.7)');
  }
  // the louvres of the gun's bay on the right strake, the gun camera's pale plate
  for (const [x, z, w, n] of [[0.98, -4.81, 0.09, 8], [1.02, -4.44, 0.17, 4], [1.06, -3.6, 0.17, 9], [1.4, -3.68, 0.09, 12]]) for (let k = 0; k < n; k++) { const q = z + k * 0.034; shape(gt, [T(x - w / 2, q), T(x + w / 2, q), T(x + w / 2, q + 0.012), T(x - w / 2, q + 0.012)], 'rgba(20,24,28,0.62)'); const y = skinY(x, q, true); line(gr, [S(q, y + 0.03), S(q, y - 0.03)], 0.01 * ps, 'rgba(20,24,28,0.4)'); }
  for (let k = 0; k < 9; k++) { const q = -4.8 + k * 0.03; line(gt, [T(0.3, q), T(0.39, q)], 0.011 * pt, 'rgba(20,24,28,0.55)'); }

  // --- the marks: ours on the fins and the wings
  const mark = (g: CanvasRenderingContext2D, [x, y]: P2, r: number) => (blue ? lowVis(g, team, x, y, r) : star(g, x, y, r));
  for (const s of [-1, 1]) { mark(gt, T(5.46 * s, 2.55), 0.4 * pt); mark(gb, B(5.58 * s, 2.6), 0.4 * pb); }
  for (const g of [gs, gr]) mark(g, S(4.6, 2.08), 0.31 * ps);
  // the number on the nose, in colour with a white edge
  const no = blue ? '06' : '27', ink = blue ? '#2f5fae' : '#b32b26';
  L.sideDraw(-8.07, 0.5, (g, x, y) => {
    g.save();
    g.lineJoin = 'miter';
    g.lineCap = 'butt';
    const k = 0.31 * ps;
    for (const [w, c] of [[0.118, '#e4e6e4'], [0.078, ink]] as const) for (const [i, d] of [...no].entries()) for (const st of DIGITS[d]) {
      g.beginPath();
      // (the white runs on a little past the ends of an open stroke)
      const e = w > 0.1 && d !== '0' ? 0.02 / 0.31 : 0, n = st.length - 1, past = ([a, b]: P2, [c, f]: P2): P2 => { const l = Math.hypot(a - c, b - f) || 1; return [a + ((a - c) / l) * e, b + ((b - f) / l) * e]; }, pts = st.map((p, j) => (j === 0 ? past(p, st[1]) : j === n ? past(p, st[n - 1]) : p));
      pts.forEach(([u, v], j) => { const q: P2 = [x + (u - 1.2 + i * 1.4) * k, y - (v - 0.8) * k]; if (j) g.lineTo(...q); else g.moveTo(...q); });
      if (d === '0') g.closePath();
      g.strokeStyle = c;
      g.lineWidth = w * ps;
      g.stroke();
    }
    g.restore();
  });
  const word = (t: string, z: number, y: number, h: number, w: number, c: string, rim = '') => L.sideDraw(z, y, (g, x, yy) => {
    g.save();
    g.translate(x, yy);
    g.font = `bold ${h * 1.38 * ps}px "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.scale((w * ps) / g.measureText(t).width, 1);
    if (rim) { g.strokeStyle = rim; g.lineWidth = 0.03 * ps; g.lineJoin = 'round'; g.strokeText(t, 0, 0); }
    g.fillStyle = c;
    g.fillText(t, 0, 0);
    g.restore();
  });
  word(blue ? '\u0421\u0423-35\u0421' : '\u0412\u041a\u0421 \u0420\u041e\u0421\u0421\u0418\u0418', 4.12, 0.74, 0.14, blue ? 0.62 : 1.14, '#20252a', 'rgba(200,205,206,0.9)');
  word(blue ? '81706' : 'RF-81727', 4.38, 1.27, 0.1, blue ? 0.34 : 0.56, 'rgba(24,28,32,0.85)');
  // small print: danger at the intakes, the ejection seat's triangle and the rescue marks by the cockpit, "do not step" on the wing
  const red = 'rgba(178,44,38,0.95)', small = (t: string, z: number, y: number, h: number, c: string) => L.sideDraw(z, y, (g, x, yy) => smallText(g, t, x, yy, h * ps, c));
  small('\u041e\u041f\u0410\u0421\u041d\u041e', -1.86, -0.63, 0.075, red);
  L.sideDraw(-6.98, 0.86, (g, x, y) => { const p = (u: number, w: number): P2 => [x + u * ps, y - w * ps]; shape(g, [p(-0.075, 0.06), p(0.075, 0.06), p(0, -0.07)], red); shape(g, [p(-0.036, 0.038), p(0.036, 0.038), p(0, -0.026)], '#d8dad6'); });
  small('\u041a\u0410\u0422\u0410\u041f\u0423\u041b\u042c\u0422\u0410', -6.98, 0.765, 0.028, red);
  for (const [z, y] of [[-8.38, 0.3], [-7.2, 0.27], [-6.35, 0.27]]) small('\u041d\u0415 \u0411\u0420\u0410\u0422\u042c\u0421\u042f', z, y, 0.024, 'rgba(206,170,74,0.85)');
  shape(gs, path(box(-7.36, 0.92, -7.19, 0.975)), '#c98a32');
  for (const s of [-1, 1]) {
    const a = (s * -Math.PI) / 2;
    for (const [x, z] of [[2.6, 1.9], [4.1, 2.9], [3.2, 0.1], [4.6, 1.2]]) { gt.save(); gt.translate(...T(x * s, z)); gt.rotate(x === 3.2 || x === 4.6 ? s * 0.69 : s * 0.37); smallText(gt, '\u041d\u0415 \u0421\u0422\u0410\u041d\u041e\u0412\u0418\u0422\u042c\u0421\u042f', 0, 0, 0.05 * pt, 'rgba(24,28,32,0.7)'); gt.restore(); }
    gt.save(); gt.translate(...T(0.62 * s, -8.05)); gt.rotate(a); smallText(gt, '\u041d\u0415 \u0411\u0420\u0410\u0422\u042c\u0421\u042f', 0, 0, 0.03 * pt, 'rgba(206,170,74,0.8)'); gt.restore();
    // the dashed red walkway line round the middle's doors
    gt.save(); gt.setLineDash([0.07 * pt, 0.05 * pt]); line(gt, [T(1.12 * s, 2.3), T(1.12 * s, -1.24), T(1.74 * s, -1.3), T(1.92 * s, -1.1), T(1.92 * s, 2.3)], 0.014 * pt, 'rgba(150,52,46,0.7)'); gt.restore();
    // yellow lifting and towing marks
    for (const [x, z] of [[1.68, 1.22], [2.35, 0.52], [5.2, 3.3]]) shape(gt, [T(x * s, z - 0.05), T((x + 0.04) * s, z + 0.03), T((x - 0.04) * s, z + 0.03)], 'rgba(212,166,60,0.9)');
    for (const [x, z] of [[1.12, 2.2], [1.72, 2.18]]) shape(gb, [B((x - 0.05) * s, z - 0.03), B((x + 0.05) * s, z - 0.03), B((x + 0.05) * s, z + 0.03), B((x - 0.05) * s, z + 0.03)], 'rgba(206,140,44,0.85)');
  }
  for (const g of [gs, gr]) for (const [z, y] of [[4.98, 0.62], [5.12, 2.3]]) disc(g, S(z, y), 0.022 * ps, 'rgba(206,166,70,0.8)');
  return L;
}

/** the red star with its white and red edges */
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const path = (R: number) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 === 0 ? R : R * 0.42;
      if (i) g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
      else g.moveTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
    }
    g.closePath();
  };
  g.save();
  for (const [k, c] of [[1, '#b8221c'], [0.88, '#e8e9e6'], [0.7, '#c02a24']] as const) { path(r * k); g.fillStyle = c; g.fill(); }
  g.restore();
}
