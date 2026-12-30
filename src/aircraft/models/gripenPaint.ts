// The Gripen E's paint as the production jets wear it: one plain grey, a shade darker in a curved patch round the cockpit and the intakes,
// a dark grey "danger" arrow behind each intake, and drawn on it its panel lines, rivets, doors and small print. Everything is listed in
// metres (body frame). Where it lies was read off straight-on views, under a ruler, of "JAS39E Gripen (War Thunder)" by KojfDiscord
// (Sketchfab, CC BY): none of its textures is used, and its air force's crowns are left out (our own star and numbers instead). The shades
// and the marks' places: photographs of 39-6034 and 39-6003 (Wikimedia Commons).
// GUESS: every place is good to about 2 cm on the model's views; how far the dark patch runs over the back; the rivet rows are fewer than
// the real ones; the wings' small print.

import { P2, Livery, line, weather, prng } from './kit';
import { type Detail16, paintDetails16 } from './f16Details';
import { smallText } from './f15exDetails';
import { lowVis } from './f16';
import { INNER, NOSE_FRONT, NOSE_SIDE, OUTER, REAR } from './gripenGear';
import { elevonHinge, finLe, lefHinge, wingLe, wingRear, SPLIT, TOOTH } from './gripenShape';

export const GRIPEN_TOP = '#868d92', GRIPEN_BOTTOM = '#8b9296';

/** a rectangle's corners, one with round corners (closed), an oval */
/** the jet's number */
export const numberOf = (team: string): string => (team === 'blue' ? '396142' : '396118');
const box = (a0: number, b0: number, a1: number, b1: number): number[] => [a0, b0, a1, b0, a1, b1, a0, b1];
const round = (a0: number, b0: number, a1: number, b1: number, r: number): number[] => {
  const o: number[] = [];
  for (const [ca, cb, q] of [[a1 - r, b1 - r, 0], [a0 + r, b1 - r, 1], [a0 + r, b0 + r, 2], [a1 - r, b0 + r, 3]]) for (let i = 0; i <= 5; i++) { const t = ((q + i / 5) * Math.PI) / 2; o.push(ca + Math.cos(t) * r, cb + Math.sin(t) * r); }
  return [...o, o[0], o[1]];
};
const oval = (a: number, b: number, ra: number, rb = ra, n = 24): number[] => Array.from({ length: n + 1 }, (_, i) => [a + Math.cos((i / n) * 2 * Math.PI) * ra, b + Math.sin((i / n) * 2 * Math.PI) * rb]).flat();
const shut = (p: readonly P2[]): number[] => [...p, p[0]].flat();
const every = (a: number, b: number, d: number): number[] => { const n = Math.max(1, Math.round((b - a) / d)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
const beside = (f: (x: number) => number, d: number, a: number, b: number): number[] => every(a, b, 0.35).flatMap((x) => [x, f(x) + d]);
/** how strong a line is: faint, middling, strong */
const F = [0.22], M = [0.34], N = [0.48];
/** a joint between two skins: the seam, and a row of rivets on either side */
const joint = (cv: string, side: number, v: number[], d: number, a = M): Detail16[] => {
  const [ax, ay, bx, by] = [v[0], v[1], v[v.length - 2], v[v.length - 1]], l = Math.hypot(bx - ax, by - ay), ox = (-(by - ay) / l) * d, oy = ((bx - ax) / l) * d, off = (k: number) => v.map((q, i) => q + (i % 2 ? oy : ox) * k);
  return [[cv, side, 'L', v, a], [cv, side, 'R', off(1)], [cv, side, 'R', off(-1)]];
};

// prettier-ignore
const DETAILS: readonly Detail16[] = [
  // --- the sides ('S': z, y). The nose: the metal tip, the radome's joint, the oval door behind it, the frames, the small doors
  ['S', 0, 'L', [-6.33, -0.14, -6.31, -0.345], F],
  ...joint('S', 0, [-4.935, 0.26, -4.9, 0.0, -4.855, -0.5], 0.026, N),
  ['S', 0, 'L', [-4.79, -0.09, -4.77, -0.04, -4.72, -0.02, -4.36, 0.012, -4.31, -0.01, -4.295, -0.06, -4.31, -0.11, -4.36, -0.135, -4.72, -0.163, -4.775, -0.14, -4.79, -0.09], M],
  ['S', 0, 'R', [-4.74, -0.045, -4.36, -0.013]], ['S', 0, 'R', [-4.72, -0.138, -4.36, -0.11]],
  ...joint('S', 0, [-4.24, 0.4, -4.24, 0.0, -4.215, -0.5], 0.026),
  ['S', 0, 'L', [-4.86, -0.265, -4.23, -0.222], F], ['S', 0, 'R', [-4.84, -0.285, -4.24, -0.243]],
  ['S', 0, 'L', [-4.225, -0.19, -3.5, -0.2], F], ['S', 0, 'R', [-4.2, -0.21, -3.52, -0.22]], ['S', 0, 'R', [-4.19, -0.37, -3.52, -0.372]],
  ['S', 0, 'Q', box(-3.765, -0.325, -3.7, -0.25)],
  ['S', 0, 'L', [-3.5, -0.2, -3.5, -0.42], M], ['S', 0, 'R', [-4.3, 0.375, -3.9, 0.335, -3.3, 0.35, -3.1, 0.38]],
  ['S', 0, 'R', [-4.15, 0.06, -4.02, 0.1]], ['S', 0, 'L', [-3.5, -0.335, -2.62, -0.335], F], ['S', 0, 'R', [-3.44, -0.355, -2.66, -0.355]], ['S', 0, 'R', [-3.44, -0.47, -1.7, -0.475]],
  ['S', 0, 'L', [-3.26, -0.34, -3.26, -0.48], F], ['S', 0, 'L', [-2.88, -0.34, -2.88, -0.48], F],
  // --- the intake's flank: its frames, the doors low down, the drains
  ...joint('S', 0, [-1.57, 0.2, -1.57, -0.46], 0.022, F), ['S', 0, 'L', [-1.315, -0.36, -1.315, -0.485], M], ['S', 0, 'L', [-1.09, -0.335, -1.09, -0.485, -0.87, -0.5], M],
  ...joint('S', 0, [-0.87, 0.16, -0.87, -0.5], 0.022), ['S', 0, 'L', [-1.31, -0.335, -0.15, -0.352, 0.18, -0.37], F], ['S', 0, 'R', [-1.28, -0.318, -0.17, -0.335]],
  ...joint('S', 0, [-0.15, -0.12, -0.15, -0.53], 0.02), ['S', 0, 'L', [0.18, -0.36, 0.18, -0.545], M],
  ['S', 0, 'S', box(-0.1, -0.425, -0.015, -0.411)], ['S', 0, 'S', box(0.04, -0.425, 0.125, -0.411)],
  // --- the upper body's side: the long rows of doors along the back
  ...joint('S', 0, [-0.565, 0.7, -0.565, 0.5], 0.02, F), ['S', 0, 'L', [-0.75, 0.49, 0.5, 0.485], F], ['S', 0, 'R', [-0.7, 0.508, 0.48, 0.503]], ['S', 0, 'R', [0.13, 0.73, 0.13, 0.5]], ['S', 0, 'R', [0.16, 0.73, 0.16, 0.5]],
  ['S', 0, 'L', [0.5, 0.67, 0.5, 0.31], M], ['S', 0, 'R', [0.52, 0.66, 0.52, 0.31]], ['S', 0, 'L', [0.5, 0.67, 2.0, 0.672, 3.6, 0.662], F], ['S', 0, 'R', [0.52, 0.652, 2.0, 0.655, 3.58, 0.645]],
  ...joint('S', 0, [0.89, 0.72, 0.885, 0.22], 0.02), ['S', 0, 'L', [0.5, 0.482, 0.89, 0.475, 1.6, 0.462, 2.0, 0.44, 2.44, 0.43, 3.66, 0.415], F], ['S', 0, 'R', [0.91, 0.458, 1.6, 0.445, 2.0, 0.424, 3.64, 0.4]],
  ...[1.245, 1.6, 1.955, 2.36].flatMap((z) => joint('S', 0, [z, 0.665, z, 0.46], 0.018, F)), ['S', 0, 'L', [1.97, 0.435, 1.985, 0.24], M], ...joint('S', 0, [2.325, 0.43, 2.325, 0.24], 0.018, F), ['S', 0, 'L', [2.43, 0.43, 2.43, 0.22], F],
  ...joint('S', 0, [2.885, 0.665, 2.885, 0.43], 0.018, F), ['S', 0, 'L', [2.9, 0.14, 2.9, 0.318, 3.62, 0.3], M], ['S', 0, 'R', [2.92, 0.15, 2.92, 0.3, 3.6, 0.283]], ['S', 0, 'L', [3.6, 0.662, 3.6, 0.415], M], ...joint('S', 0, [3.665, 0.41, 3.68, 0.1], 0.02),
  ['S', 0, 'G', [3.38, 0.325, 3.53, 0.36], [14, 1]], ['S', 0, 'L', [2.9, 0.16, 3.4, 0.125, 4.1, 0.07], F],
  ['S', 0, 'Q', box(4.25, 0.4, 4.595, 0.665)], ['S', 0, 'L', [3.68, 0.285, 4.25, 0.24, 4.9, 0.195, 5.35, 0.185], F], ['S', 0, 'R', [3.7, 0.265, 4.25, 0.222, 4.9, 0.178, 5.35, 0.168]], ...joint('S', 0, [4.275, 0.24, 4.27, 0.08], 0.018, F),
  // --- the tail: the engine bay's frames, the long line under the shelf, the end's seams
  ['S', 0, 'L', [5.38, -0.19, 5.38, -0.32], M], ['S', 0, 'L', [3.95, -0.395, 5.0, -0.345, 6.0, -0.25], F], ['S', 0, 'R', [3.97, -0.413, 5.0, -0.363, 6.0, -0.268]], ['S', 0, 'L', [5.38, -0.24, 6.12, -0.17], F],
  ...joint('S', 0, [5.76, 0.66, 5.76, 0.38], 0.02, F), ['S', 0, 'L', [6.07, 0.6, 6.07, 0.42], F], ['S', 0, 'L', [6.07, -0.18, 6.07, -0.435], M], ['S', 0, 'L', [6.07, -0.305, 6.925, -0.23], F], ['S', 0, 'L', [6.1, -0.178, 6.775, -0.09], F],
  ['S', 0, 'L', [6.775, 0.5, 6.775, 0.09], M], ['S', 0, 'L', [6.775, -0.03, 6.775, -0.25], M], ['S', 0, 'L', [6.925, 0.66, 6.925, 0.07], N], ['S', 0, 'L', [6.945, 0.66, 6.945, -0.36], M], ['S', 0, 'R', [6.9, 0.62, 6.9, 0.1]],
  // --- the fin: its foot, the spar along its front, the ribs, the rudder's hinges
  ['S', 0, 'L', [4.05, 1.035, 5.0, 1.028, 5.9, 1.015, 6.19, 0.99], M], ['S', 0, 'R', [4.45, 1.055, 6.15, 1.03]], ['S', 0, 'L', [3.65, 0.69, 4.2, 0.685, 5.0, 0.67, 6.2, 0.665], F], ['S', 0, 'R', [3.66, 0.707, 4.2, 0.702, 5.0, 0.688, 6.18, 0.683]],
  ...joint('S', 0, [4.41, 1.03, 4.41, 0.69], 0.022, F), ['S', 0, 'L', [5.155, 1.02, 5.155, 0.68], F], ...joint('S', 0, [5.67, 1.02, 5.67, 0.68], 0.018, F), ...joint('S', 0, [4.41, 1.0, 5.0, 1.52, 5.66, 2.1], 0.022),
  ['S', 0, 'L', [5.09, 1.905, 5.42, 1.905], F], ['S', 0, 'R', [5.12, 1.698, 5.6, 1.698]], ['S', 0, 'L', [4.56, 1.47, 4.94, 1.47], F], ['S', 0, 'R', [5.7, 2.085, 6.28, 2.085]], ['S', 0, 'R', [6.16, 1.08, 6.27, 2.05]], ['S', 0, 'R', [5.62, 1.06, 5.98, 2.05]],
  ['S', 0, 'L', [6.35, 2.05, 6.3, 1.2, 6.24, 0.8], F], ['S', 0, 'R', [6.42, 2.0, 6.34, 0.82]], ['S', 0, 'R', [6.82, 2.0, 6.84, 0.82]],

  // --- from above ('T': x, z). The nose, the intakes' tops, the shoulders
  ...joint('T', 0, [0.0, -4.945, 0.25, -4.94, 0.41, -4.9], 0.026, N), ['T', 0, 'L', [0.26, -4.92, 0.25, -4.66], F], ['T', 0, 'R', [0.28, -4.9, 0.27, -4.68]], ['T', 0, 'L', [0.24, -4.47, 0.41, -4.47], F],
  ['T', 0, 'L', [0.55, -2.6, 0.545, -2.05, 0.56, -1.55], F], ['T', 0, 'R', [0.57, -2.5, 0.565, -2.05, 0.58, -1.57]], ...joint('T', 0, [0.55, -2.06, 0.89, -2.05], 0.018, F), ...joint('T', 0, [0.37, -1.545, 0.955, -1.545], 0.018),
  ['T', 0, 'L', [0.74, -1.53, 0.66, -0.6, 0.61, -0.1, 0.58, 0.14], F], ['T', 0, 'R', [0.755, -1.5, 0.675, -0.6, 0.625, -0.1, 0.595, 0.13]], ['T', 0, 'L', [0.35, -1.3, 0.34, -0.6, 0.27, -0.1, 0.24, 0.17], F], ...joint('T', 0, [0.36, -0.565, 0.655, -0.565], 0.018, F), ['T', 0, 'L', [0.31, -0.39, 0.43, -0.39], F],
  // the back: two long lines either side of the spine, the doors between them and the wing
  ['T', 0, 'L', [0.24, 0.17, 0.235, 2.0, 0.24, 4.25], M], ['T', 0, 'R', [0.222, 0.2, 0.217, 2.0, 0.222, 4.2]], ['T', 0, 'R', [0.258, 0.2, 0.253, 2.0, 0.258, 3.6]], ['T', 0, 'L', [0.58, 0.14, 0.56, 0.53, 0.52, 0.9, 0.5, 1.7, 0.5, 4.0], F], ['T', 0, 'R', [0.545, 0.55, 0.503, 0.9, 0.483, 1.7, 0.483, 3.65]],
  ...joint('T', 0, [0.24, 0.175, 0.58, 0.175], 0.018, F), ['T', 0, 'L', [0.58, 0.115, 0.93, 0.115], M], ...joint('T', 0, [0.24, 0.53, 0.92, 0.535], 0.018), ...joint('T', 0, [0.1, 0.89, 0.93, 0.89], 0.018),
  ...[1.245, 1.62].flatMap((z) => joint('T', 0, [0.24, z, 0.5, z], 0.018, F)), ...joint('T', 0, [0.24, 2.01, 0.93, 2.02], 0.018, F), ...joint('T', 0, [0.24, 2.39, 0.5, 2.39], 0.018, F), ['T', 0, 'L', [0.5, 2.37, 0.9, 2.37], F], ['T', 0, 'L', [0.5, 2.45, 0.9, 2.45], F],
  ...joint('T', 0, [0.24, 2.92, 1.18, 2.92], 0.018), ['T', 0, 'L', [0.615, 2.94, 0.615, 3.68], M], ['T', 0, 'R', [0.633, 2.96, 0.633, 3.66]], ['T', 0, 'L', [0.24, 3.6, 0.5, 3.6], F], ...joint('T', 0, [0.5, 3.68, 1.18, 3.68], 0.018),
  ['T', 0, 'L', [0.935, 2.2, 0.94, 4.19], M], ['T', 0, 'R', [0.955, 2.2, 0.96, 4.17]], ...joint('T', 0, [1.185, 0.35, 1.185, 4.15], 0.016, F),
  ['T', 0, 'L', [0.615, 3.7, 0.615, 5.2], M], ['T', 0, 'R', [0.633, 3.72, 0.633, 5.15]], ...joint('T', 0, [0.615, 4.3, 0.93, 4.3], 0.018), ['T', 0, 'L', [0.615, 4.54, 0.92, 4.54], F], ['T', 0, 'L', [0.615, 4.83, 0.92, 4.83], F], ['T', 0, 'Q', box(0.22, 4.265, 0.49, 4.6)],
  ['T', 0, 'L', [0.0, 5.7, 0.55, 5.7], F], ['T', 0, 'L', [0.0, 6.925, 0.5, 6.925], N], ['T', 0, 'L', [0.0, 6.945, 0.5, 6.945], F], ['T', 0, 'R', [0.02, 6.9, 0.48, 6.9]],
  // the wings from above: the rows behind the leading-edge flaps and ahead of the elevons, the spars, the elevons' covers
  ['T', 0, 'R', [1.2, 0.27, 1.42, 0.56, 1.94, 1.27, 1.93, 1.62, 2.06, 1.72]], ['T', 0, 'L', [1.22, 0.25, 1.44, 0.54, 1.965, 1.26, 1.955, 1.61, 2.08, 1.7], F],
  ['T', 0, 'R', beside(lefHinge, 0.05, 2.12, 4.0)], ['T', 0, 'R', beside(lefHinge, 0.085, 2.12, 4.0)], ['T', 0, 'R', beside(lefHinge, -0.045, 2.1, 2.98)], ['T', 0, 'R', beside(lefHinge, -0.045, 3.08, 3.98)],
  ['T', 0, 'L', beside(elevonHinge, -0.07, 1.05, 4.02), M], ['T', 0, 'R', beside(elevonHinge, -0.09, 1.05, 4.02)], ['T', 0, 'R', beside(elevonHinge, -0.05, 1.05, 4.02)], ['T', 0, 'L', [4.02, 3.86, 4.02, 4.42], F],
  ...[1.62, 2.1, 2.62, 3.12, 3.6].map((x): Detail16 => ['T', 0, 'R', [x, lefHinge(Math.max(2.1, x)) + 0.12, x, elevonHinge(x) - 0.12]]), ...[2.7, 3.2, 3.7].map((z): Detail16 => ['T', 0, 'R', [1.25, z, z < 3 ? 2.6 : z < 3.5 ? 3.2 : 3.75, z + 0.1]]),
  ['T', 0, 'L', [2.89, 4.38, 2.89, 4.48, 2.905, 4.525, 2.945, 4.525, 2.955, 4.48, 2.955, 4.385], M], ['T', 0, 'L', [3.47, 4.42, 3.475, 4.465, 3.49, 4.485, 3.51, 4.485, 3.53, 4.465, 3.535, 4.425], M],
  ['T', 0, 'R', beside(elevonHinge, 0.05, 1.05, 2.58)], ['T', 0, 'R', beside(elevonHinge, 0.05, 2.7, 4.0)], ['T', 0, 'R', beside(wingRear, -0.035, 1.45, 2.58)], ['T', 0, 'R', beside(wingRear, -0.035, 2.7, 4.0)],
  // the canards: a row along each edge
  ['T', 0, 'R', [1.06, -1.82, 2.18, 0.0]], ['T', 0, 'R', [1.06, -0.45, 1.3, -0.44, 2.18, 0.08]], ['T', 0, 'R', [1.05, -1.75, 1.05, -0.5]], ['B', 0, 'R', [1.06, -1.82, 2.18, 0.0]], ['B', 0, 'R', [1.06, -0.45, 1.3, -0.44, 2.18, 0.08]],

  // --- from below ('B': x, z; -1 on the left only, 1 on the right only, x counted outward). The nose
  ...joint('B', 0, [0.0, -4.83, 0.2, -4.837, 0.4, -4.86], 0.026, N), ['B', 0, 'Q', box(-0.05, -4.53, 0.05, -4.43)], ['B', 0, 'Q', box(-0.04, -4.06, 0.04, -3.96)],
  ...joint('B', 1, [0.165, -4.82, 0.27, -4.2], 0.018, F), ...joint('B', -1, [0.235, -4.82, 0.24, -4.2], 0.018, F), ['B', 1, 'L', [0.28, -4.17, 0.28, -3.47], M], ['B', 1, 'R', [0.3, -4.15, 0.3, -3.5]], ['B', -1, 'L', [0.24, -4.17, 0.24, -1.57], F],
  ['B', 0, 'L', [0.0, -3.525, 0.42, -3.525], F], ['B', 1, 'L', [0.42, -2.88, 0.25, -2.88], M], ['B', 1, 'R', [0.41, -2.86, 0.26, -2.86]], ['B', 1, 'R', [0.26, -3.38, 0.26, -1.6]], ['B', 1, 'R', [0.415, -3.42, 0.415, -1.6]],
  ...[[-2.82, -2.61], [-2.5, -2.3], [-2.17, -1.97], [-1.86, -1.66]].map(([a, b]): Detail16 => ['B', 1, 'L', round(0.305, a, 0.41, b, 0.018), M]), ...[[-2.82, -2.61], [-2.5, -2.3], [-2.17, -1.97], [-1.86, -1.66]].flatMap(([a, b]): Detail16[] => [['B', 1, 'R', [0.323, a + 0.02, 0.323, b - 0.02]], ['B', 1, 'R', [0.393, a + 0.02, 0.393, b - 0.02]]]),
  // the intakes' floors and the belly between them
  ['B', 0, 'L', [0.0, -1.575, 0.55, -1.575], M], ['B', 1, 'L', [0.22, -1.57, 0.22, -0.93, 0.2, -0.28], M], ['B', 1, 'R', [0.24, -1.55, 0.24, -0.95]], ['B', 1, 'R', [0.22, -0.9, 0.22, -0.3]], ['B', 0, 'L', [0.0, -1.085, 0.22, -1.085], M], ['B', 1, 'L', [0.22, -0.93, 0.6, -0.93], M],
  ...joint('B', 1, [0.0, -0.27, 0.93, -0.27], 0.02), ['B', -1, 'L', [0.0, -0.27, 0.2, -0.27], M], ['B', 1, 'L', [0.6, -1.55, 0.6, -0.27], M], ['B', 1, 'R', [0.62, -1.52, 0.62, -0.3]], ...[-1.54, -1.33, -1.09, -0.85, -0.535].flatMap((z) => joint('B', 1, [0.6, z, 0.93, z], 0.018, z === -1.09 ? F : M)),
  ['B', -1, 'L', [0.55, -1.54, 0.92, -1.54], M], ['B', -1, 'R', [0.57, -1.52, 0.9, -1.52]], ['B', -1, 'L', [0.58, -1.54, 0.58, -1.08], F], ['B', -1, 'R', [0.6, -1.52, 0.6, -1.1]], ...joint('B', -1, [0.58, -1.29, 0.93, -1.29], 0.018), ['B', -1, 'L', [0.55, -1.08, 0.93, -1.08], M], ['B', -1, 'L', [0.52, -0.85, 0.95, -0.85], M], ['B', -1, 'L', [0.79, -1.08, 0.79, -0.85], F], ['B', -1, 'L', [0.58, -0.85, 0.58, -0.12], F],
  ['B', -1, 'L', [0.52, -0.115, 0.95, -0.12], M], ['B', -1, 'L', [0.6, -0.11, 0.6, 0.21, 0.91, 0.21, 0.91, -0.11], M], ['B', -1, 'S', box(0.89, 0.075, 0.876, 0.155)], ['B', -1, 'S', box(0.89, -0.055, 0.876, 0.025)], ['B', 1, 'Q', box(0.805, -0.05, 0.89, 0.09)],
  // the wheels' doors, and the many small doors between and behind them
  ['B', 0, 'L', shut(OUTER), [0.55]], ['B', 0, 'L', shut(INNER), [0.55]], ['B', 0, 'L', shut(REAR), [0.55]], ['B', 1, 'L', shut(NOSE_FRONT), [0.55]], ['B', 0, 'L', shut(NOSE_SIDE), [0.55]],
  ...joint('B', 0, [0.0, 1.1, 0.5, 1.1], 0.018), ['B', 0, 'L', [0.155, 1.1, 0.155, 3.1], M], ['B', 0, 'R', [0.137, 1.12, 0.137, 3.08]], ['B', 0, 'R', [0.173, 1.12, 0.173, 3.08]], ['B', 0, 'L', [0.405, 1.1, 0.405, 1.54], F], ['B', 0, 'L', [0.44, 1.18, 0.47, 1.3, 0.47, 1.54], F],
  ['B', 0, 'L', oval(0.3, 1.6, 0.045), M], ...joint('B', 0, [0.0, 1.545, 0.5, 1.545], 0.018, F), ['B', 0, 'L', [0.0, 2.0, 0.52, 2.0], F], ...joint('B', 0, [0.0, 2.05, 0.52, 2.05], 0.018), ...joint('B', 0, [0.0, 2.335, 0.5, 2.335], 0.018, F), ...joint('B', 0, [0.0, 2.66, 0.92, 2.66], 0.018),
  ['B', 0, 'L', [0.92, 2.42, 0.925, 3.72], M], ['B', 0, 'R', [0.905, 2.44, 0.907, 3.08]], ...joint('B', 0, [0.0, 3.1, 0.92, 3.1], 0.018), ['B', 0, 'L', [0.0, 3.155, 0.92, 3.155], M], ['B', 0, 'L', [0.0, 3.735, 0.92, 3.735], M], ['B', 0, 'R', [0.02, 3.755, 0.9, 3.755]], ['B', 0, 'L', [0.46, 3.0, 0.46, 3.72], M], ['B', 0, 'R', [0.478, 3.2, 0.478, 3.7]],
  ...[[1.05, 2.735], [1.02, 2.52], [0.585, 2.505]].map(([x, z]): Detail16 => ['B', 0, 'L', oval(x, z, 0.044), M]), ['B', -1, 'L', oval(0.232, 3.56, 0.083), M], ['B', 1, 'L', oval(0.248, 3.47, 0.082), M], ['B', 0, 'L', oval(0.535, 3.61, 0.024), M], ['B', -1, 'O', [0.46, 3.21], [0.014]],
  // the tail from below
  ['B', 0, 'L', round(-0.165, 3.9, 0.165, 4.25, 0.05), M], ['B', 0, 'L', [0.48, 3.75, 0.48, 5.4], M], ['B', 0, 'R', [0.463, 3.77, 0.463, 6.05]], ['B', 0, 'L', oval(0, 4.605, 0.047), M], ['B', 0, 'L', oval(0, 5.15, 0.038), F], ['B', 1, 'L', [0.48, 4.48, 0.91, 4.48], M], ['B', 1, 'L', [0.48, 4.25, 0.91, 4.25], M],
  ['B', 0, 'L', [0.91, 3.75, 0.91, 5.4], F], ['B', 0, 'L', [0.47, 5.4, 0.91, 5.4], M], ['B', 0, 'R', [0.5, 5.42, 0.89, 5.42]], ['B', 0, 'L', [0.515, 5.4, 0.49, 6.1], M], ...joint('B', 0, [0.0, 6.095, 0.485, 6.095], 0.018), ['B', 0, 'L', [0.49, 6.155, 0.57, 6.15, 0.72, 6.1], M], ['B', 0, 'L', [0.475, 6.1, 0.46, 6.95], F], ['B', 0, 'L', [0.37, 6.1, 0.335, 6.95], F],
  ['B', 0, 'L', [0.0, 6.945, 0.5, 6.945], N], ['B', 0, 'L', [0.0, 7.12, 0.46, 7.12], F], ['B', 0, 'L', [0.345, 6.795, 0.47, 6.795], M],
  // the wings from below
  ['B', 0, 'L', beside(lefHinge, 0.05, 2.1, 4.0), F], ['B', 0, 'R', beside(lefHinge, 0.075, 2.1, 4.0)], ['B', 0, 'R', beside(lefHinge, -0.045, 2.1, 2.98)], ['B', 0, 'R', beside(lefHinge, -0.045, 3.08, 3.98)], ['B', 0, 'R', beside(elevonHinge, -0.06, 1.05, 4.02)], ['B', 0, 'R', beside(elevonHinge, 0.05, 1.05, 2.58)], ['B', 0, 'R', beside(elevonHinge, 0.05, 2.7, 4.0)],
  ...[1.55, 2.4, 3.4, 3.75].map((x): Detail16 => ['B', 0, 'R', [x, lefHinge(Math.max(2.1, x)) + 0.14, x, elevonHinge(x) - 0.1]]), ['B', 0, 'L', [1.12, -0.07, 1.0, -0.055], M], ['B', 0, 'L', round(3.44, 4.24, 3.53, 4.5, 0.04), F],
];

/** what only the right side has: riveted doors in a row low on the nose and round pins behind the intake; and the left's own */
// prettier-ignore
const RIGHT: readonly Detail16[] = [
  ...[[-2.81, -2.61], [-2.5, -2.3], [-2.2, -2.0], [-1.9, -1.69]].flatMap(([a, b]): Detail16[] => [['S', 0, 'L', round(a, -0.475, b, -0.39, 0.018), M], ['S', 0, 'R', [a + 0.02, -0.408, b - 0.02, -0.408]], ['S', 0, 'R', [a + 0.02, -0.457, b - 0.02, -0.457]]]),
  ...[-0.605, -0.64, -0.785, -0.82, -0.925, -0.955, -1.01, -1.045].map((z): Detail16 => ['S', 0, 'L', oval(z, z > -0.7 ? -0.278 : z > -0.9 ? -0.272 : -0.29, 0.013), N]),
  ['S', 0, 'L', [-0.02, -0.18, 0.165, -0.21, 0.165, -0.355, -0.145, -0.35], M], ['S', 0, 'R', [0.147, -0.2, 0.147, -0.34, -0.13, -0.335]], ['S', 0, 'Q', box(-0.085, -0.495, 0.055, -0.405)],
];

export function liveryGripen(team: string): Livery {
  const L = new Livery({ half: 7.75, z0: -7.6, len: 15.5, y0: -1.8, height: 5 }, 3072, 2048, 3072); // (fine enough for the rivets)
  const { gt, gb, gs, gr, pt, pb, ps } = L, rnd = prng(39), blue = team === 'blue', sides = [gs, gr];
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

  // --- the darker patch: over the nose ahead of the windscreen, down both sides of the cockpit in a curve, along the intakes, to a point on
  // the back. (Its edges on the side and on the top meet where the body turns.)
  const patch = 'rgba(58,65,72,0.36)';
  shape(gs, [[-5.03, 0.4], [-5.0, 0.2], [-4.93, 0.225], [-4.72, 0.28], [-4.6, 0.222], [-4.42, 0.115], [-4.25, 0.0], [-4.05, -0.1], [-3.85, -0.185], [-3.65, -0.25], [-3.45, -0.292], [-3.2, -0.315], [-2.8, -0.325], [-2.45, -0.35], [-2.0, -0.375], [-1.6, -0.37], [-1.25, -0.355], [-1.0, -0.327], [-0.82, -0.275], [-0.65, -0.19], [-0.5, -0.09], [-0.42, 0.02], [-0.42, 0.4], [-0.36, 0.52], [-0.3, 0.66], [-0.3, 1.4], [-5.03, 1.4]].map(([z, y]) => S(z, y)), patch);
  for (const s of [-1, 1]) shape(gt, [[0, -5.0], [0.07, -5.0], [0.14, -5.025], [0.18, -5.015], [0.192, -4.98], [0.212, -4.74], [0.225, -4.7], [0.31, -4.65], [0.38, -4.56], [0.42, -4.43], [0.5, -4.2], [0.56, -2.9], [1.03, -2.9], [1.03, -0.42], [0.9, -0.42], [0.75, -0.4], [0.45, -0.34], [0.1, -0.29], [0, -0.29]].map(([x, z]) => T(x * s, z)), patch);
  // the radome: a shade paler
  shape(gs, [S(-7.5, 1), S(-4.935, 1), S(-4.9, 0), S(-4.855, -0.7), S(-7.5, -0.7)], 'rgba(214,217,214,0.13)');
  shape(gt, [T(-1, -7.5), T(1, -7.5), T(1, -4.9), T(0.25, -4.94), T(-0.25, -4.94), T(-1, -4.9)], 'rgba(214,217,214,0.13)');
  shape(gb, [B(-1, -7.5), B(1, -7.5), B(1, -4.86), B(0.2, -4.837), B(-0.2, -4.837), B(-1, -4.86)], 'rgba(214,217,214,0.13)');

  // --- the bare ring the nozzle comes out of: warm steel with slots all round
  const ring: [number, string][] = [[0, '#5d5a57'], [0.25, '#8d8a85'], [0.7, '#7d7a75'], [1, '#4a4745']];
  const steel = (g: CanvasRenderingContext2D, a: P2, b: P2, p: P2[]) => { const q = g.createLinearGradient(...a, ...b); for (const [t, c] of ring) q.addColorStop(t, c); shape(g, p, q); };
  steel(gs, S(6.985, 0), S(7.2, 0), [S(6.985, 1), S(7.3, 1), S(7.3, -0.8), S(6.985, -0.8)]);
  steel(gt, T(0, 6.985), T(0, 7.2), [T(-0.8, 6.985), T(0.8, 6.985), T(0.8, 7.3), T(-0.8, 7.3)]);
  steel(gb, B(0, 6.985), B(0, 7.2), [B(-0.8, 6.985), B(0.8, 6.985), B(0.8, 7.3), B(-0.8, 7.3)]);
  for (let i = 0; i < 36; i++) {
    // (evenly round the ring, so closer together toward the edges of each view)
    const a = ((i + 0.5) / 36) * Math.PI, c = Math.cos(a) * 0.47;
    if (Math.abs(c) > 0.4) continue;
    line(gs, [S(7.02, 0.15 + c), S(7.125, 0.15 + c)], 0.011 * ps, 'rgba(24,22,21,0.75)');
    line(gt, [T(c, 7.02), T(c, 7.125)], 0.011 * pt, 'rgba(24,22,21,0.75)');
    line(gb, [B(c, 7.02), B(c, 7.125)], 0.011 * pb, 'rgba(24,22,21,0.75)');
  }

  // --- the dirt that gathers beside every joint: broad and faint
  const list = (all: readonly Detail16[], side = gs) => {
    for (const [cv, one, kind, v, e] of all) {
      if (kind !== 'L' || (e && e[0] < 0.3)) continue;
      const [g, s] = cv === 'T' ? [gt, pt] : cv === 'B' ? [gb, pb] : [side, ps];
      for (const sx of cv === 'S' ? [1] : one ? [one] : [-1, 1]) {
        const p: P2[] = [];
        for (let i = 0; i < v.length; i += 2) p.push(cv === 'T' ? T(v[i] * sx, v[i + 1]) : cv === 'B' ? B(v[i] * sx, v[i + 1]) : S(v[i], v[i + 1]));
        for (const [w, a] of [[0.06, 0.025], [0.036, 0.035], [0.02, 0.04]]) line(g, p, w * s, `rgba(46,46,44,${a})`);
      }
    }
  };
  list(DETAILS);
  // streaks the air has drawn, longest behind the hinges
  const streak = (g: CanvasRenderingContext2D, a: P2, b: P2, w: number, k: number) => {
    const q = g.createLinearGradient(...a, ...b);
    q.addColorStop(0, `rgba(48,48,46,${k})`);
    q.addColorStop(1, 'rgba(48,48,46,0)');
    line(g, [a, b], w, q as unknown as string);
  };
  for (const s of [-1, 1]) for (const [g, m, q, k] of [[gt, T, pt, 0.8], [gb, B, pb, 1.1]] as const) {
    for (let i = 0; i < 70; i++) { const x = 1.05 + rnd() * 2.9, z = elevonHinge(x) + 0.04 + rnd() * 0.05; streak(g, m(x * s, z), m(x * s, Math.min(wingRear(x), z + 0.12 + rnd() * 0.45)), (0.006 + rnd() * 0.025) * q, (0.04 + rnd() * 0.1) * k); }
    for (let i = 0; i < 70; i++) { const x = 1.3 + rnd() * 2.6, le = lefHinge(Math.max(2.08, x)), z = le + 0.06 + rnd() * Math.max(0.1, 4.0 - le); streak(g, m(x * s, z), m(x * s, Math.min(4.2, z + 0.2 + rnd() * 0.8)), (0.008 + rnd() * 0.035) * q, (0.02 + rnd() * 0.045) * k); }
    for (let i = 0; i < 34; i++) { const x = rnd() * 0.92, z = -1.6 + rnd() * 6.5; streak(g, m(x * s, z), m(x * s, z + 0.3 + rnd() * 1.0), (0.008 + rnd() * 0.04) * q, (0.02 + rnd() * 0.04) * k); }
  }
  for (let i = 0; i < 90; i++) { const z = -4.8 + rnd() * 11, y = -0.5 + rnd() * 1.2; streak(gs, S(z, y), S(z + 0.2 + rnd() * 0.6, y), (0.008 + rnd() * 0.025) * ps, 0.015 + rnd() * 0.04); }
  for (let i = 0; i < 36; i++) { const y = 1.05 + rnd() * 1.6, z = finLe(y) + 0.15 + rnd() * 1.2; streak(gs, S(z, y), S(z + 0.3 + rnd() * 0.7, y), (0.008 + rnd() * 0.025) * ps, 0.02 + rnd() * 0.05); }
  // the belly's oil behind the wheels and round the engine; the hot tail
  for (const s of [-1, 1]) {
    smudge(gb, B(0.3 * s, 3.9), 0.3 * pb, 1.5 * pb, '44,38,32', 0.24);
    smudge(gb, B(0.3 * s, 6.2), 0.32 * pb, 0.9 * pb, '48,42,36', 0.22);
    smudge(gb, B(0.95 * s, 2.7), 0.2 * pb, 0.5 * pb, '40,38,34', 0.2);
    smudge(gt, T(0.3 * s, 6.75), 0.3 * pt, 0.4 * pt, '52,46,42', 0.22);
  }
  smudge(gs, S(6.8, 0.2), 0.4 * ps, 0.5 * ps, '52,46,42', 0.2);
  paintDetails16(L, DETAILS, []);
  weather(gt, L.top.width, L.top.height, rnd, 0.6, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 0.6, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.55, [1, 0.1]);
  // the worn edges of the wings and the fin
  line(gs, every(1.1, 2.75, 0.3).map((y) => S(finLe(y) + 0.012, y)), 0.035 * ps, 'rgba(200,202,200,0.16)');
  for (const s of [-1, 1]) for (const [a, b] of [[1.6, SPLIT], [TOOTH + 0.02, 4.0]]) line(gt, every(a, b, 0.4).map((x) => T(x * s, wingLe(x) + 0.012)), 0.03 * pt, 'rgba(200,202,200,0.14)');
  L.copySides();
  // (the right side's own list goes onto the right canvas: the same livery with its side turned)
  list(RIGHT, gr);
  paintDetails16(Object.create(L, { gs: { value: gr } }) as Livery, RIGHT, []);

  // --- marks and words, in dark grey; on the patch they are paler
  const ink = 'rgba(50,54,57,0.82)', pale = 'rgba(196,201,204,0.82)', red = 'rgba(158,44,40,0.9)';
  const word = (t: string, z: number, y: number, h: number, w: number, c = ink) => L.sideDraw(z, y, (g, x, yy) => {
    // (the jet's own figures are thin and upright: drawn at a normal weight, set to the measured width)
    g.save();
    g.translate(x, yy);
    g.font = `${h * 1.38 * ps}px "Bahnschrift", "DIN Alternate", "Arial Narrow", Arial, sans-serif`;
    g.scale((w * ps) / Math.max(1, g.measureText(t).width), 1);
    g.fillStyle = g.strokeStyle = c;
    g.lineWidth = h * 0.045 * ps;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, 0, h * 0.05 * ps);
    g.strokeText(t, 0, h * 0.05 * ps);
    g.restore();
  });
  const mark = (g: CanvasRenderingContext2D, [x, y]: P2, r: number) => lowVis(g, team, x, y, blue ? r : r * 1.1);
  for (const s of [-1, 1]) {
    mark(gt, T(3.42 * s, 3.9), 0.18 * pt);
    mark(gb, B(3.4 * s, 3.87), 0.185 * pb);
  }
  for (const g of sides) mark(g, S(-3.38, -0.015), 0.175 * ps);
  // the arrow by the intake and its word
  for (const g of sides) line(g, [S(-2.355, 0.085), S(-2.05, -0.12), S(-2.335, -0.312)], 0.017 * ps, pale);
  word('DANGER', -2.27, -0.125, 0.066, 0.31, pale);
  const number = numberOf(team);
  word(number, -1.363, -0.12, 0.052, 0.245, pale);
  word(number.slice(2), 5.58, 1.55, 0.255, 0.78);
  // (the last four on the nose wheel's door are drawn on the door itself: gripenGear.ts)
  // the rescuers' label under the canopy: a frame, a star, a line of words and two of small print
  L.sideDraw(-3.02, 0.158, (g, x, y) => {
    const w = 0.166 * ps, h = 0.038 * ps, u = 0.016 * ps, cx = x - w + 0.032 * ps;
    line(g, [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]], 0.005 * ps, pale, true);
    shape(g, Array.from({ length: 10 }, (_, i): P2 => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? u * 0.42 : u; return [cx + Math.cos(a) * r, y + Math.sin(a) * r]; }), pale);
    smallText(g, 'EMERGENCY OPENING', x + 0.022 * ps, y - 0.016 * ps, 0.024 * ps, pale);
    smallText(g, 'BREAK GLASS PULL HANDLE', x + 0.005 * ps, y + 0.006 * ps, 0.013 * ps, pale);
    smallText(g, 'BOTH SIDES', x - 0.05 * ps, y + 0.022 * ps, 0.013 * ps, pale);
  });
  // warning triangles in their squares: by the seat, behind the intake, at the fin's foot, over the engine
  const tri = (z: number, y: number, r: number, c: string) => L.sideDraw(z, y, (g, x, yy) => {
    const p = [0, 1, 2].map((i): P2 => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3; return [x + Math.cos(a) * r * ps, yy + (Math.sin(a) + 0.2) * r * ps]; });
    line(g, p, 0.007 * ps, c, true);
    line(g, [[x, yy - 0.2 * r * ps], [x, yy + 0.28 * r * ps]], 0.006 * ps, c);
    line(g, [[x - 1.15 * r * ps, yy - 1.1 * r * ps], [x + 1.15 * r * ps, yy - 1.1 * r * ps], [x + 1.15 * r * ps, yy + 1.0 * r * ps], [x - 1.15 * r * ps, yy + 1.0 * r * ps]], 0.004 * ps, c, true);
  });
  tri(-2.78, 0.35, 0.034, pale); tri(-0.76, -0.03, 0.034, pale); tri(5.02, 0.79, 0.034, ink); tri(5.5, 0.56, 0.03, ink);
  // small print
  const small = (t: string, z: number, y: number, h: number, c: string) => L.sideDraw(z, y, (g, x, yy) => smallText(g, t, x, yy, h * ps, c));
  small('NO STEP', -2.05, 0.41, 0.026, pale); small('PITOT', -6.05, -0.25, 0.022, ink); small('GROUND POWER', -3.73, -0.35, 0.02, ink); small('JACK', 1.5, -0.44, 0.022, ink); small('HOT', 6.62, 0.5, 0.03, red); small('OXYGEN', -4.54, -0.075, 0.022, ink); small('FUEL', -0.98, -0.42, 0.024, ink);
  const flat = (g: CanvasRenderingContext2D, m: (x: number, z: number) => P2, q: number, t: string, x: number, z: number, h: number, a: number, c = ink) => { g.save(); g.translate(...m(x, z)); g.rotate(a); smallText(g, t, 0, 0, h * q, c); g.restore(); };
  for (const s of [-1, 1]) {
    const edge = (s > 0 ? 1 : -1) * (Math.PI / 2 - Math.atan2(1, 1.32));
    for (const [x, z] of [[1.55, 4.55], [2.3, 4.55], [3.2, 4.57], [3.75, 4.58]]) flat(gt, T, pt, 'NO STEP', x * s, z, 0.032, 0);
    for (const [x, z] of [[2.45, 1.82], [3.55, 3.02]]) flat(gt, T, pt, 'NO STEP', x * s, z, 0.032, edge);
    flat(gt, T, pt, 'NO STEP', 1.45 * s, -0.8, 0.032, 0);
    for (const [x, z] of [[1.93, 2.0], [2.91, 3.08]]) flat(gb, B, pb, 'JACK', (x + 0.12) * s, z - 0.05, 0.03, 0);
  }
  return L;
}
