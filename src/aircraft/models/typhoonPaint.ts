// The Typhoon's paint: one grey all over, a shade darker underneath, and drawn on it its panel lines, rivets, doors, warnings and marks;
// bare metal round the engines. Everything is listed in metres (body frame). Where it lies was read off straight-on views, under a metre
// grid, of "Typhoon FGR.4 (War Thunder)" by KojfDiscord (Sketchfab, CC BY): none of its textures is used, and its air force's roundels,
// flashes, squadron bars and badge are left out (our own star, code and badge instead).
// GUESS: every place is good to about 2 cm on the model's views, the words to about 5 cm; the rivet rows are fewer than the real ones.

import { P2, Livery, line, stencil, weather, prng } from './kit';
import { type Detail16, paintDetails16 } from './f16Details';
import { smallText } from './f15exDetails';
import { lowVis } from './f16';
import { INNER, NOSE_DOOR, PLATE } from './typhoonGear';
import { FAIRINGS, BRAKE } from './typhoonDetails';
import { fin, flapHinge, slatHinge, wing } from './typhoonShape';

/** a rectangle's corners, and one with round corners (closed); an oval */
const box = (a0: number, b0: number, a1: number, b1: number): number[] => [a0, b0, a1, b0, a1, b1, a0, b1];
const round = (a0: number, b0: number, a1: number, b1: number, r: number): number[] => {
  const o: number[] = [];
  for (const [ca, cb, q] of [[a1 - r, b1 - r, 0], [a0 + r, b1 - r, 1], [a0 + r, b0 + r, 2], [a1 - r, b0 + r, 3]]) for (let i = 0; i <= 5; i++) { const t = ((q + i / 5) * Math.PI) / 2; o.push(ca + Math.cos(t) * r, cb + Math.sin(t) * r); }
  return [...o, o[0], o[1]];
};
const oval = (a: number, b: number, ra: number, rb = ra, n = 24): number[] => Array.from({ length: n + 1 }, (_, i) => [a + Math.cos((i / n) * 2 * Math.PI) * ra, b + Math.sin((i / n) * 2 * Math.PI) * rb]).flat();
const shut = (p: readonly P2[]): number[] => [...p, p[0]].flat();
const every = (a: number, b: number, d: number): number[] => { const n = Math.max(1, Math.round((b - a) / d)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
const beside = (f: (x: number) => number, d: number, a: number, b: number): number[] => every(a, b, 0.4).flatMap((x) => [x, f(x) + d]);

const F = [0.24], M = [0.36], N = [0.5];
/** where the paint ends and the engines' bare metal begins: on the body's sides [z, y], under it [x, z], and on the deck beside the fin's foot [x, z] */
const METAL_S: P2[] = [[5.46, 0.47], [5.46, 0.02], [5.52, -0.03], [5.62, -0.06], [5.74, -0.13], [5.82, -0.22], [5.86, -0.32], [5.86, -0.43], [5.82, -0.53], [5.8, -0.75], [6.4, -0.75], [6.4, 0.375], [6.31, 0.38]];
const METAL_B: P2[] = [[0, 5.45], [0.7, 5.45], [0.74, 5.5], [0.79, 5.64], [0.83, 5.75], [0.88, 5.83], [0.95, 5.83], [1.1, 5.76], [1.1, 6.4], [0, 6.4]];
const METAL_T: P2[] = [[0.47, 5.46], [1.1, 5.46], [1.1, 6.4], [0.27, 6.4], [0.29, 6.31]];
/** a rivet row on the wing, along its slanted spars */
const spars = (cv: 'T' | 'B'): Detail16[] => Array.from({ length: 11 }, (_, i): Detail16 | null => {
  const z0 = -0.05 + i * 0.4, x0 = 1.62, k = 1.3 + i * 0.13;
  let x = x0, z = z0;
  while (x < 5.05 && z < flapHinge(x) - 0.2 && z > slatHinge(x) + 0.12) { x += 0.05; z += 0.05 / k; }
  return z - z0 > 0.3 ? [cv, 0, 'R', [x0, z0, x, z]] : null;
}).filter((q): q is Detail16 => !!q);

// prettier-ignore
const DETAILS: readonly Detail16[] = [
  // --- the sides ('S': z, y): the nose's tip, the radome's joint under its pale tape, the lightning strips, the frames
  ['S', 0, 'L', [-7.85, 0.2, -7.85, -0.3], [0.6]],
  ['S', 0, 'P', box(-5.9, -0.5, -5.862, 0.62), [0.12]],
  ['S', 0, 'L', [-5.9, 0.62, -5.9, -0.5], [0.62]],
  ['S', 0, 'R', [-5.945, 0.55, -5.945, -0.42]],
  ['S', 0, 'Z', [-6.71, 0.07, -6.08, 0.125]],
  ['S', 0, 'L', [-5.69, 0.7, -5.69, -0.5], N],
  ['S', 0, 'R', [-5.655, 0.5, -5.655, -0.42]],
  ['S', 0, 'L', [-5.9, 0.43, -5.4, 0.435, -5.0, 0.44], M],
  ['S', 0, 'L', [-4.985, 0.52, -4.985, -0.5], N],
  ['S', 0, 'R', [-4.95, 0.4, -4.95, -0.42]],
  ['S', 0, 'L', [-5.66, 0.02, -5.02, 0.03], F],
  ['S', 0, 'L', [-4.95, -0.12, -4.06, -0.1, -3.72, -0.08], F],
  ['S', 0, 'L', [-4.06, 0.0, -4.06, -0.5], N],
  ['S', 0, 'L', [-4.6, 0.5, -4.62, 0.27, -4.2, 0.29, -4.2, 0.55], F],
  ['S', 0, 'L', [-3.7, 0.72, -3.71, 0.4, -3.75, 0.0], N],
  ['S', 0, 'R', [-3.665, 0.68, -3.675, 0.4, -3.71, 0.02]],
  ['S', 0, 'L', [-3.7, 0.42, -2.3, 0.44], F],
  ['S', 0, 'L', [-3.0, 0.24, -3.0, 0.05], F],
  ['S', 0, 'L', [-2.25, 0.8, -2.255, 0.22, -2.3, 0.13, -2.48, 0.0], N],
  ['S', 0, 'R', [-2.29, 0.76, -2.295, 0.26]],
  ['S', 0, 'L', [-2.0, 0.78, -2.07, 0.62, -2.25, 0.2, -2.29, 0.0], N],
  ['S', 0, 'R', [-1.96, 0.74, -2.03, 0.58, -2.21, 0.18, -2.25, 0.0]],
  ['S', 0, 'L', [-1.86, 1.2, -1.94, 0.98, -2.0, 0.84], N],
  ['S', 0, 'L', [-1.62, 1.13, -1.62, 1.04, -1.87, 1.06], M],
  ['S', 0, 'L', [-1.41, 1.09, -1.41, 0.82], N],
  ['S', 0, 'L', [-2.5, 0.82, -1.9, 0.822, -0.5, 0.79, 1.0, 0.74, 2.6, 0.68, 3.4, 0.65], [0.32]],
  ['S', 0, 'L', [-1.55, 0.44, -0.6, 0.44], F],
  // the square doors along the shoulder
  ['S', 0, 'L', round(-0.57, 0.285, -0.17, 0.66, 0.055), N],
  ['S', 0, 'L', round(0.18, 0.27, 0.55, 0.64, 0.055), N],
  ['S', 0, 'L', round(1.15, 0.27, 1.54, 0.6, 0.055), N],
  ['S', 0, 'L', round(2.08, 0.24, 2.45, 0.565, 0.055), N],
  ...[-0.8, -0.05, 0.75, 1.75].map((z): Detail16 => ['S', 0, 'L', [z, 0.7, z, 0.05], F]),
  ...[-0.77, -0.02, 0.78, 1.78].map((z): Detail16 => ['S', 0, 'R', [z, 0.66, z, 0.08]]),
  ['S', 0, 'L', [-1.5, 0.12, 0.4, 0.13, 2.5, 0.12], F],
  // the intake's box: the louvres' frame, the slits' panel, the doors
  ['S', 0, 'L', [-2.52, -0.015, -2.2, -0.02, -1.53, -0.03, -1.49, -0.06, -1.49, -0.2], M],
  ['S', 0, 'L', box(-3.07, -0.275, -2.555, -0.16).concat([-3.07, -0.275]), M],
  ['S', 0, 'L', [-3.09, -0.27, -3.09, -0.78], M],
  ['S', 0, 'L', [-2.555, -0.275, -2.4, -0.265, -2.43, -0.46], M],
  // (these end at the lip of the missile's hollow)
  ['S', 0, 'L', [-3.08, -0.76, -2.76, -0.757], N],
  ['S', 0, 'L', [-1.96, -0.7, -1.96, -0.45], N],
  ['S', 0, 'L', [-2.37, -0.705, -2.37, -0.44], M],
  ['S', 0, 'L', [-1.96, -0.66, -1.43, -0.66, -1.43, -0.47], M],
  ['S', 0, 'R', [-1.93, -0.63, -1.46, -0.63]],
  ['S', 0, 'L', [-0.5, -0.5, -0.5, -0.67], M],
  ['S', 0, 'S', oval(-2.06, -0.455, 0.011, 0.011, 8)],
  // the tail: frames, the doors of the engine's side (its red dot)
  ['S', 0, 'L', [2.67, 0.66, 2.67, 0.0], N],
  ['S', 0, 'L', [3.52, 0.62, 3.52, -0.05], N],
  ['S', 0, 'R', [3.555, 0.58, 3.555, 0.0]],
  ['S', 0, 'L', [4.53, 0.57, 4.5, 0.4, 4.43, 0.0, 4.43, -0.22], N],
  ['S', 0, 'R', [4.565, 0.52, 4.54, 0.4, 4.47, 0.0, 4.47, -0.18]],
  ['S', 0, 'L', [5.455, 0.5, 5.455, -0.22], [0.62]],
  ['S', 0, 'R', [5.41, 0.46, 5.41, -0.18]],
  ['S', 0, 'L', [3.55, 0.25, 4.44, 0.24], F],
  ['S', 0, 'L', round(5.02, -0.18, 5.335, -0.02, 0.012), M],
  ['S', 0, 'L', round(5.18, -0.17, 5.32, -0.03, 0.012), M],
  // the bare metal's tiles, frames and ring
  ...[0.4, 0.33, 0.26, 0.19, 0.12, 0.05].map((y): Detail16 => ['S', 0, 'L', [5.47, y, 5.62, y], F]),
  ['S', 0, 'L', [5.62, 0.46, 5.62, 0.02], F],
  ['S', 0, 'L', [5.77, 0.44, 5.77, 0.0, 5.86, -0.12, 5.93, -0.28, 5.93, -0.5], M],
  ['S', 0, 'L', [5.62, 0.02, 5.72, 0.0, 5.82, -0.08], F],
  ['S', 0, 'L', [5.77, -0.1, 6.31, -0.1], F],
  ['S', 0, 'L', [5.77, 0.2, 6.31, 0.2], F],
  ['S', 0, 'L', [6.235, 0.4, 6.235, -0.6], M],
  ['S', 0, 'R', [6.27, 0.36, 6.27, -0.55]],
  // the fin: the front edge's sheath, the plate at its foot, the cap, the ribs and the rudder's
  ['S', 0, 'L', every(1.25, 3.2, 0.5).flatMap((y) => [fin.le(y) + 0.14, y]), [0.4]],
  ['S', 0, 'R', every(1.3, 3.15, 0.5).flatMap((y) => [fin.le(y) + 0.175, y])],
  ['S', 0, 'L', [5.0, 1.08, 4.96, 0.99, 4.83, 0.775], N],
  ['S', 0, 'L', [4.45, 1.082, 5.0, 1.082], M],
  ['S', 0, 'L', [fin.le(3.275) + 0.02, 3.275, fin.te(3.275), 3.275], N],
  ['S', 0, 'R', [fin.le(3.235) + 0.05, 3.235, fin.te(3.235) - 0.03, 3.235]],
  ...[1.55, 1.95, 2.35, 2.75].map((y): Detail16 => ['S', 0, 'R', [fin.le(y) + 0.2, y, fin.le(y) + 0.2 + (fin.te(y) - fin.le(y)) * 0.52, y - 0.42]]),
  ['S', 0, 'L', [6.5, 1.93, 7.2, 1.93], M],
  ...[1.25, 1.6, 2.3, 2.65].map((y): Detail16 => ['S', 0, 'L', [fin.te(y) - 0.7 + (y - 1.25) * 0.12, y, fin.te(y) - 0.04, y], [0.14]]),
  ['S', 0, 'L', [5.72, 0.62, 5.72, 0.68, 5.79, 0.68], F],
  // the pods on the wings' tips
  ...[3.3, 3.7, 4.08, 4.61, 5.12].map((z): Detail16 => ['S', 0, 'L', [z, -0.25, z, -0.56], M]),

  // --- from above ('T': x, z): the nose
  ['T', 0, 'L', [0, -7.85, 0.2, -7.85], [0.6]],
  ['T', 0, 'P', [0, -5.9, 0.6, -5.9, 0.6, -5.862, 0, -5.862], [0.12]],
  ['T', 0, 'L', [0, -5.9, 0.5, -5.9], [0.62]],
  ['T', 0, 'R', [0.02, -5.945, 0.46, -5.945]],
  ['T', 1, 'Z', [0, -6.7, 0, -6.05]],
  ['T', 0, 'L', [0.3, -5.69, 0.55, -5.69], N],
  // the shoulder: its frames, the square doors, the round caps' rings, the two long doors before the fin
  ['T', 0, 'L', [0.3, -2.0, 0.68, -2.05], M],
  ['T', 0, 'L', round(0.7, -0.58, 0.93, -0.17, 0.05), N],
  ['T', 0, 'L', round(0.73, 0.18, 0.95, 0.56, 0.05), N],
  ['T', 0, 'L', round(0.76, 1.16, 0.985, 1.55, 0.05), N],
  ['T', 0, 'L', round(0.76, 2.07, 1.0, 2.45, 0.05), N],
  ['T', 1, 'L', shut([[-BRAKE.w, BRAKE.z0], [BRAKE.w, BRAKE.z0], [BRAKE.w, BRAKE.z1], [-BRAKE.w, BRAKE.z1]]), [0.5]],
  ['T', 0, 'R', [0.35, -1.68, 0.35, 0.29]],
  ['T', 1, 'P', box(-0.185, 0.36, 0.185, 0.775), [0.2]],
  ['T', 1, 'L', shut([[-0.185, 0.36], [0.185, 0.36], [0.185, 0.775], [-0.185, 0.775]]), F],
  ['T', 0, 'L', [0.0, 1.575, 0.26, 1.575], N],
  ['T', 0, 'R', [0.02, 1.61, 0.24, 1.61]],
  ['T', 0, 'L', [0.0, 0.8, 0.3, 0.8], F],
  ['T', 0, 'L', [0.27, 0.4, 0.25, 1.6, 0.21, 2.65, 0.19, 3.3], M],
  ['T', 0, 'L', [0.0, 2.65, 1.06, 2.65], N],
  ['T', 0, 'L', round(0.58, 2.76, 0.94, 3.51, 0.05), M],
  ['T', 0, 'L', round(0.25, 2.75, 0.54, 3.51, 0.05), M],
  ['T', 0, 'L', [0.56, 2.77, 0.555, 3.47], M],
  ['T', 0, 'L', [0.56, 3.57, 0.55, 4.5], M],
  ['T', 0, 'L', oval(0.555, 3.52, 0.052), N],
  ['T', 0, 'L', oval(0.54, 4.57, 0.06), N],
  ['T', 0, 'L', oval(0.54, 4.57, 0.035), F],
  ['T', 0, 'L', [0.53, 4.63, 0.51, 5.44], M],
  ['T', 0, 'L', [0.2, 3.52, 0.5, 3.52], N],
  ['T', 0, 'L', [0.61, 3.52, 1.06, 3.52], N],
  ['T', 0, 'L', [0.2, 4.58, 0.48, 4.575], N],
  ['T', 0, 'L', [0.6, 4.56, 0.8, 4.54, 1.06, 4.49], N],
  ['T', 0, 'R', [0.62, 4.6, 0.82, 4.58, 1.05, 4.53]],
  ['T', 0, 'L', [0.2, 4.0, 0.52, 4.0], F],
  ['T', 0, 'L', [0.2, 5.455, 1.05, 5.455], [0.62]],
  ['T', 0, 'L', METAL_T.slice(3).concat([METAL_T[0]]).reverse().flat(), M],
  ['T', 0, 'L', [0.4, 5.77, 1.0, 5.77], M],
  ['T', 0, 'L', [0.3, 6.235, 0.9, 6.235], M],
  ...[0.55, 0.62, 0.69, 0.76, 0.83].map((x): Detail16 => ['T', 0, 'L', [x, 5.47, x, 5.62], F]),
  ['T', 0, 'L', [0.47, 5.62, 0.98, 5.62], F],
  // the wing's root: the fillet's long doors, frames, hatches
  ['T', 0, 'L', [1.28, -0.95, 1.28, -0.48, 1.05, -0.48], N],
  ['T', 0, 'L', [1.2, -0.46, 1.2, -0.38, 1.25, -0.34, 1.268, 0.5, 1.42, 1.45, 1.48, 2.0, 1.512, 2.6, 1.52, 3.3, 1.505, 3.7, 1.47, 3.85, 1.42, 3.885, 1.3, 3.87, 1.25, 3.8], N],
  ['T', 0, 'R', [1.215, -0.3, 1.235, 0.48, 1.385, 1.45, 1.445, 2.0, 1.475, 2.6, 1.483, 3.28]],
  ['T', 0, 'L', [1.265, 0.5, 1.15, 0.75, 1.03, 0.76], M],
  ['T', 0, 'L', [1.27, 0.765, 1.03, 0.765], N],
  ['T', 0, 'L', [1.16, 0.77, 1.18, 1.2, 1.215, 2.0, 1.245, 2.8, 1.25, 4.1], N],
  ['T', 0, 'L', round(1.075, 1.93, 1.225, 2.42, 0.05), N],
  ['T', 0, 'L', [1.07, 2.82, 1.245, 2.82], N],
  ['T', 0, 'L', [1.25, 3.29, 1.515, 3.29], N],
  ['T', 0, 'L', round(1.27, 3.35, 1.325, 3.45, 0.012), M],
  ['T', 0, 'L', [1.07, 4.16, 1.25, 4.16], N],
  ['T', 0, 'L', oval(1.2, 4.44, 0.035, 0.055), N],
  ['T', 0, 'L', [1.07, 4.6, 1.24, 4.6], F],
  // the wing's upper face: seams beside the hinges, rivets along the ribs and the slanted spars
  ['T', 0, 'L', beside(flapHinge, -0.145, 1.26, 5.2), [0.42]],
  ['T', 0, 'L', beside(flapHinge, -0.07, 1.26, 5.2), [0.42]],
  ['T', 0, 'R', beside(flapHinge, -0.18, 1.3, 5.15)],
  ['T', 0, 'L', beside(slatHinge, 0.075, 1.82, 5.0), M],
  ['T', 0, 'R', beside(slatHinge, 0.115, 1.85, 4.95)],
  ['T', 0, 'L', [1.8, -0.72, 1.8, -0.1], M],
  ['T', 0, 'L', [1.12, -0.88, 1.45, -0.52, 1.79, -0.15], M],
  ...[1.7, 2.14, 2.72, 3.72, 4.62].map((x): Detail16 => ['T', 0, 'R', [x, slatHinge(Math.max(x, 1.8)) + 0.2, x, flapHinge(x) - 0.2]]),
  ...spars('T'),
  ['T', 0, 'L', [5.24, 3.7, 5.16, 3.98, 5.16, 4.1, 5.24, 4.4], M],
  ...[1.62, 2.12, 2.62, 3.72, 4.22, 4.72].map((x): Detail16 => ['T', 0, 'L', [x, flapHinge(x) + 0.09, x, wing.te(x) - 0.04], [0.16]]),
  ['T', 0, 'R', beside(wing.te, -0.05, 1.35, 5.1)],
  ...[3.3, 3.7, 4.08, 4.61, 5.12].map((z): Detail16 => ['T', 0, 'L', [5.24, z, 5.5, z], M]),
  ['T', 0, 'S', box(5.35, 4.14, 5.39, 4.24)],
  // the canards
  ['T', 0, 'L', [0.7, -5.37, 1.88, -4.17], F],
  ['T', 0, 'L', [1.4, -4.7, 1.885, -4.18, 1.885, -3.82], M],
  ['T', 0, 'R', [0.72, -4.18, 1.86, -3.86]],
  ...[[1.865, -3.83], [0.66, -4.2], [0.585, -5.32]].map(([x, z]): Detail16 => ['T', 0, 'S', oval(x, z, 0.011, 0.011, 10)]),

  // --- from below ('B': x, z): the nose
  ['B', 0, 'L', [0, -7.85, 0.2, -7.85], [0.6]],
  ['B', 0, 'P', [0, -5.9, 0.6, -5.9, 0.6, -5.862, 0, -5.862], [0.12]],
  ['B', 0, 'L', [0, -5.9, 0.5, -5.9], [0.62]],
  ['B', 1, 'Z', [0, -6.7, 0, -6.05]],
  ['B', 0, 'L', [0, -5.695, 0.53, -5.695], N],
  ['B', 0, 'R', [0.02, -5.66, 0.5, -5.66]],
  ['B', 0, 'L', [0.225, -5.9, 0.275, -5.0, 0.14, -4.13], N],
  ['B', 0, 'R', [0.195, -5.87, 0.245, -5.02, 0.11, -4.15]],
  ['B', 0, 'L', [0, -5.06, 0.27, -5.06], M],
  ['B', 0, 'L', [0, -4.985, 0.56, -4.985], N],
  ['B', 0, 'R', [0.02, -4.95, 0.54, -4.95]],
  ['B', 0, 'L', [0.48, -4.98, 0.55, -4.06], M],
  ['B', 0, 'L', [0, -4.06, 0.62, -4.06], N],
  ['B', 0, 'L', round(0.2, -4.05, 0.53, -3.84, 0.012), M],
  ['B', 0, 'L', [0.13, -4.05, 0.13, -3.83], F],
  ['B', 0, 'L', [0.335, -5.35, 0.445, -5.35, 0.445, -5.16, 0.32, -5.14, 0.335, -5.35], M],
  ['B', 1, 'L', round(-0.03, -5.66, 0.03, -5.57, 0.02), M],
  ['B', 1, 'S', oval(0.272, -4.97, 0.017, 0.017, 12)],
  ['B', 0, 'L', [0.68, -5.35, 1.86, -4.17], F],
  ['B', 0, 'R', [0.66, -5.1, 0.7, -4.25]],
  // the intake's ramp: the gap before it, its perforated panels between the ribs
  ['B', 0, 'L', [0, -3.85, 0.7, -3.85], [1]],
  ['B', 0, 'L', [0, -3.785, 0.7, -3.785], M],
  ['B', 0, 'L', [0, -3.53, 0.76, -3.53], N],
  ['B', 0, 'L', [0, -3.37, 0.78, -3.37], M],
  ...[[0.035, 0.235], [0.265, 0.475], [0.515, 0.7]].flatMap(([a, b]): Detail16[] => [['B', 0, 'A', box(a, -3.69, b, -3.56), [0.42]], ['B', 0, 'L', box(a, -3.69, b, -3.56).concat([a, -3.69]), M], ['B', 0, 'A', box(a, -3.505, b + 0.02, -3.395), [0.5]]]),
  ...[-3.665, -3.64, -3.615, -3.59, -3.49, -3.465, -3.44, -3.415].map((z): Detail16 => ['B', 0, 'L', [0.04, z, z < -3.55 ? 0.7 : 0.72, z], F]),
  // the box under the intake: frames, the doors each side of the keel's rivets
  ['B', 0, 'L', [0, -3.04, 0.9, -3.04], N],
  ['B', 0, 'L', [0, -2.83, 0.19, -2.83], M],
  ['B', 0, 'L', [0.2, -2.6, 0.7, -2.6, 0.7, -2.83, 0.93, -2.83], M],
  ['B', 0, 'L', round(0.24, -2.6, 0.72, -2.4, 0.01), M],
  ['B', 0, 'L', round(0.27, -2.18, 0.72, -1.6, 0.01), N],
  ['B', 0, 'L', round(0.28, -1.38, 0.72, -0.58, 0.01), N],
  ['B', 0, 'L', [0.725, -2.83, 0.72, -1.42], M],
  ['B', 0, 'L', [0.72, -1.42, 1.0, -1.42], M],
  ['B', 0, 'L', [0.725, -1.42, 0.725, 0.4], M],
  ['B', 0, 'R', [0.755, -2.8, 0.755, 0.36]],
  ['B', 0, 'R', [0.2, -2.55, 0.2, 0.92]],
  ['B', 0, 'R', [0.235, -2.55, 0.235, 0.92]],
  ['B', 0, 'L', [0, -0.57, 0.86, -0.57], N],
  ['B', 0, 'R', [0.02, -0.535, 0.84, -0.535]],
  ['B', 0, 'L', [0.2, 0.1, 0.72, 0.1], M],
  ['B', 0, 'L', [0.2, 0.39, 0.9, 0.39], M],
  ['B', 0, 'L', [0.72, 0.4, 0.8, 0.93], F],
  ['B', 0, 'L', [0, 0.9, 0.86, 0.9], M],
  // the wheels' doors, their edges in shadow
  ['B', 0, 'L', shut(INNER), [0.6]],
  ['B', 0, 'L', shut(PLATE), [0.6]],
  ['B', 1, 'L', shut(NOSE_DOOR), [0.42]],
  ['B', 1, 'R', [-0.13, -2.4, -0.13, -1.0]],
  ['B', 1, 'R', [0.13, -2.4, 0.13, -1.0]],
  ['B', 0, 'R', [0.27, 1.01, 0.9, 1.01]],
  ['B', 0, 'R', [0.27, 1.76, 0.9, 1.76]],
  ['B', 0, 'R', [1.24, 1.21, 1.98, 1.34]],
  ['B', 0, 'R', [1.1, 1.72, 1.97, 1.72]],
  // along the keel: the hatch, the drains' pale rings, the round lids; the oval doors under the engines
  ['B', 1, 'L', round(-0.06, 0.95, 0.06, 1.19, 0.01), M],
  ...[1.59, 1.79].flatMap((z): Detail16[] => [['B', 1, 'P', oval(0, z, 0.045), [0.4]], ['B', 1, 'S', oval(0, z, 0.012, 0.012, 10)]]),
  ['B', 0, 'L', [0.22, 1.74, 0.34, 1.74, 0.38, 1.79, 0.38, 1.84, 0.34, 1.88], M],
  ['B', 0, 'L', [0.2, 1.82, 0.14, 2.2, 0.08, 2.7], M],
  ['B', 1, 'L', oval(0, 2.12, 0.06, 0.075), M],
  ['B', 1, 'L', oval(0, 2.38, 0.06, 0.095), M],
  ['B', 1, 'L', round(-0.07, 2.68, 0.07, 2.89, 0.068), M],
  ['B', 0, 'L', oval(0.43, 2.17, 0.145, 0.105), M],
  ['B', 0, 'L', round(0.33, 2.36, 0.54, 2.65, 0.09), F],
  ['B', 0, 'L', [0.08, 2.73, 1.0, 2.73], N],
  ['B', 0, 'R', [0.1, 2.77, 0.97, 2.77]],
  ['B', 0, 'L', oval(0.7, 3.2, 0.1, 0.13), F],
  ['B', 0, 'L', oval(0.3, 3.52, 0.06, 0.075), F],
  ['B', 0, 'L', [0.02, 4.335, 1.0, 4.335], N],
  ['B', 0, 'R', [0.05, 4.37, 0.98, 4.37]],
  ['B', 0, 'L', [0.02, 3.42, 0.95, 3.42], F],
  // the bare metal's tiles, frames and ring
  ['B', 0, 'L', METAL_B.slice(0, 8).flat(), [0.62]],
  ['B', 0, 'R', [0.05, 5.41, 0.72, 5.41]],
  ...every(0.26, 0.66, 0.05).map((x): Detail16 => ['B', 0, 'L', [x, 5.46, x, 5.6], F]),
  ['B', 0, 'L', [0.2, 5.6, 0.66, 5.6, 0.72, 5.68, 0.78, 5.82, 0.86, 5.9, 1.0, 5.9], F],
  ['B', 0, 'L', [0.1, 5.77, 0.7, 5.77], M],
  ['B', 0, 'L', [0.1, 6.235, 0.95, 6.235], M],
  // the corner under the wing's root
  ['B', 0, 'L', [1.31, -0.95, 1.31, -0.55, 1.03, -0.53], N],
  ['B', 0, 'L', [1.24, -0.52, 1.25, -0.42, 1.255, 0.44, 1.35, 1.14], N],
  ['B', 0, 'L', [0.98, 0.44, 1.25, 0.44], N],
  ['B', 0, 'L', [0.98, 0.79, 1.31, 0.79], N],
  ['B', 0, 'L', [1.25, 0.46, 1.17, 0.8], F],
  ['B', 0, 'L', [1.43, 1.78, 1.47, 2.1, 1.5, 2.6, 1.505, 3.6, 1.47, 3.84, 1.32, 3.88, 1.3, 3.8], N],
  ['B', 0, 'R', [1.4, 1.82, 1.44, 2.1, 1.47, 2.6, 1.475, 3.58]],
  ['B', 0, 'L', [1.265, 1.95, 1.11, 1.95, 1.12, 2.37, 1.27, 2.37], N],
  ['B', 0, 'L', [1.27, 1.8, 1.29, 3.05, 1.25, 4.1], M],
  ['B', 0, 'L', [1.27, 3.065, 1.5, 3.065], N],
  ['B', 0, 'L', round(1.08, 4.26, 1.2, 4.6, 0.01), M],
  ['B', 0, 'L', oval(1.18, 4.45, 0.032, 0.05), N],
  ...[3.85, 3.91, 3.97].flatMap((z): Detail16[] => [['B', 0, 'O', [1.165, z], [0.022]], ['B', 0, 'S', oval(1.165, z, 0.007, 0.007, 8)]]),
  // the wing's lower face: the slats' long plate with the doors over their tracks, caps, drain holes, the hinges' seams
  ['B', 0, 'L', beside(slatHinge, 0.1, 1.82, 4.95), N],
  ['B', 0, 'R', beside(slatHinge, 0.14, 1.85, 4.9)],
  ['B', 0, 'L', beside(slatHinge, 0.02, 1.82, 4.95), M],
  ['B', 0, 'L', [1.8, -0.78, 1.8, -0.25], M],
  ['B', 0, 'L', [1.3, -0.9, 1.52, -0.7, 1.8, -0.27], N],
  ['B', 0, 'L', [1.68, -0.87, 1.45, -0.72], M],
  ['B', 0, 'L', [2.3, 0.1, 2.42, 0.13, 2.41, 0.38, 2.31, 0.32, 2.3, 0.2], N],
  ['B', 0, 'L', [2.86, 0.82, 3.0, 0.78, 3.05, 0.92, 2.93, 1.05], M],
  ['B', 0, 'L', [3.05, 1.0, 3.18, 0.96, 3.2, 1.1], M],
  ['B', 0, 'L', [4.05, 2.13, 3.94, 2.2, 3.9, 2.38, 3.93, 2.48, 4.1, 2.52, 4.27, 2.47, 4.3, 2.4], N],
  ['B', 0, 'L', [4.62, 2.97, 4.43, 3.12, 4.5, 3.18, 4.62, 3.05], M],
  ['B', 0, 'L', [4.98, 3.52, 4.92, 3.65, 4.74, 3.58, 4.7, 3.42, 4.62, 3.28], N],
  ['B', 0, 'L', [4.98, 3.6, 5.2, 3.74], M],
  ['B', 0, 'P', oval(1.655, -0.04, 0.055), [0.42]],
  ['B', 0, 'O', [1.655, -0.04], [0.058]],
  ['B', 0, 'O', [1.66, -0.66], [0.034]],
  ['B', 0, 'P', oval(1.655, 0.76, 0.024), [0.35]],
  ['B', 0, 'P', oval(3.0, 1.75, 0.055), [0.42]],
  ['B', 0, 'O', [3.0, 1.75], [0.058]],
  ['B', 0, 'P', round(2.955, 1.4, 3.045, 1.57, 0.044), [0.4]],
  ['B', 0, 'P', oval(3.0, 2.565, 0.026), [0.3]],
  ...[[1.765, 1.995], [1.765, 2.165], [1.605, 2.38]].map(([x, z]): Detail16 => ['B', 0, 'S', oval(x, z, 0.014, 0.014, 10)]),
  ['B', 0, 'L', beside(flapHinge, -0.145, 1.26, 5.2), [0.42]],
  ['B', 0, 'L', beside(flapHinge, -0.07, 1.26, 5.2), [0.42]],
  ...spars('B'),
  ...[1.62, 2.62, 4.22, 4.72].map((x): Detail16 => ['B', 0, 'L', [x, flapHinge(x) + 0.09, x, wing.te(x) - 0.04], [0.16]]),
  ['B', 0, 'R', beside(wing.te, -0.05, 1.35, 5.1)],
  ['B', 0, 'L', [5.24, 3.7, 5.16, 3.98, 5.16, 4.1, 5.24, 4.4], M],
  ...[2.31, 3.19, 3.46].map((z): Detail16 => ['B', 0, 'L', [FAIRINGS[0].x - 0.09, z, FAIRINGS[0].x + 0.09, z], M]),
  ...[3.3, 3.7, 4.08, 4.61, 5.12].map((z): Detail16 => ['B', 0, 'L', [5.24, z, 5.5, z], M]),
];

/** the paint of one side's jets */
export function liveryTyphoon(team: string): Livery {
  const L = new Livery({ half: 9.0, z0: -9.0, len: 18, y0: -2.2, height: 6 }, 3072, 2048, 3072); // (fine enough for the rivets)
  const { gt, gb, gs, pt, pb, ps } = L, rnd = prng(57), blue = team === 'blue';
  const T = (x: number, z: number) => L.T(x, z), B = (x: number, z: number) => L.B(x, z), S = (z: number, y: number) => L.S(z, y);
  const shape = (g: CanvasRenderingContext2D, p: P2[], c: string | CanvasGradient) => {
    g.fillStyle = c;
    g.beginPath();
    p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath();
    g.fill();
  };
  const smudge = (g: CanvasRenderingContext2D, [x, y]: P2, rx: number, ry: number, c: string, a: number) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(${c},${a})`);
    gr.addColorStop(0.6, `rgba(${c},${a * 0.5})`);
    gr.addColorStop(1, `rgba(${c},0)`);
    g.save();
    g.translate(x, y);
    g.scale(rx, ry);
    g.fillStyle = gr;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };

  // --- the engines' bare metal: warm grey, browned toward the paint, streaked along
  const metal = (g: CanvasRenderingContext2D, p: P2[], a: P2, b: P2) => {
    const gr = g.createLinearGradient(...a, ...b);
    for (const [t, c] of [[0, '#8d857c'], [0.1, '#a39c93'], [0.35, '#aca69e'], [0.8, '#b3aea6'], [1, '#989189']] as const) gr.addColorStop(t, c);
    shape(g, p, gr);
  };
  metal(gs, METAL_S.map(([z, y]) => S(z, y)), S(5.45, 0), S(6.35, 0));
  for (const s of [-1, 1]) {
    metal(gb, METAL_B.map(([x, z]) => B(x * s, z)), B(0, 5.45), B(0, 6.35));
    metal(gt, METAL_T.map(([x, z]) => T(x * s, z)), T(0, 5.45), T(0, 6.35));
  }
  for (let i = 0; i < 46; i++) {
    const y = -0.6 + rnd() * 1.05, x = 0.2 + rnd() * 0.8, w = 0.01 + rnd() * 0.03, a = 0.05 + rnd() * 0.1, c = rnd() < 0.6 ? '74,60,46' : '206,202,196';
    line(gs, [S(5.9, y), S(6.3, y)], w * ps, `rgba(${c},${a})`);
    for (const s of [-1, 1]) line(gb, [B(x * s, 5.88), B(x * s, 6.3)], w * pb, `rgba(${c},${a})`);
  }

  // --- the radome: glass fibre, a little paler and warmer than the paint
  for (const [g, p] of [[gs, [S(-8.2, 1), S(-5.9, 1), S(-5.9, -1), S(-8.2, -1)]], [gt, [T(-1, -8.2), T(1, -8.2), T(1, -5.9), T(-1, -5.9)]], [gb, [B(-1, -8.2), B(1, -8.2), B(1, -5.9), B(-1, -5.9)]]] as [CanvasRenderingContext2D, P2[]][]) shape(g, p, 'rgba(206,210,200,0.3)');

  // --- the dirt that gathers beside every joint: broad, faint, brown
  for (const [cv, side, kind, v, e] of DETAILS) {
    if (kind !== 'L' || (e && e[0] < 0.3)) continue;
    const [g, s] = cv === 'T' ? [gt, pt] : cv === 'B' ? [gb, pb] : [gs, ps];
    for (const sx of cv === 'S' ? [1] : side ? [side] : [-1, 1]) {
      const p: P2[] = [];
      for (let i = 0; i < v.length; i += 2) p.push(cv === 'T' ? T(v[i] * sx, v[i + 1]) : cv === 'B' ? B(v[i] * sx, v[i + 1]) : S(v[i], v[i + 1]));
      for (const [w, a] of [[0.07, 0.03], [0.042, 0.04], [0.022, 0.05]]) line(g, p, w * s, `rgba(62,56,46,${a})`);
    }
  }
  // streaks the air has drawn, longest behind the hinges
  const streak = (g: CanvasRenderingContext2D, a: P2, b: P2, w: number, k: number) => {
    const gr = g.createLinearGradient(...a, ...b);
    gr.addColorStop(0, `rgba(66,60,48,${k})`);
    gr.addColorStop(1, 'rgba(66,60,48,0)');
    line(g, [a, b], w, gr as unknown as string);
  };
  for (const s of [-1, 1]) for (const [g, m, q, k] of [[gt, T, pt, 1], [gb, B, pb, 1.3]] as const) {
    for (let i = 0; i < 90; i++) { const x = 1.3 + rnd() * 3.85, z = flapHinge(x) + 0.06 + rnd() * 0.1; streak(g, m(x * s, z), m(x * s, Math.min(wing.te(x), z + 0.15 + rnd() * 0.7)), (0.008 + rnd() * 0.035) * q, (0.05 + rnd() * 0.12) * k); }
    for (let i = 0; i < 80; i++) { const x = 1.5 + rnd() * 3.5, le = slatHinge(Math.max(1.8, x)), z = le + 0.1 + rnd() * Math.max(0.1, 3.9 - le); streak(g, m(x * s, z), m(x * s, Math.min(4.1, z + 0.25 + rnd() * 0.9)), (0.01 + rnd() * 0.045) * q, (0.02 + rnd() * 0.05) * k); }
    for (let i = 0; i < 40; i++) { const x = rnd() * 0.95, z = -2.8 + rnd() * 7; streak(g, m(x * s, z), m(x * s, z + 0.3 + rnd() * 1.1), (0.01 + rnd() * 0.05) * q, (0.02 + rnd() * 0.045) * k); }
    for (let i = 0; i < 12; i++) { const x = 0.75 + rnd() * 1.05, z = -5.1 + (x - 0.98) * 1.02 + 0.2; streak(g, m(x * s, z), m(x * s, z + 0.3 + rnd() * 0.4), (0.01 + rnd() * 0.02) * q, 0.03 + rnd() * 0.05); }
  }
  for (let i = 0; i < 130; i++) { const z = -6 + rnd() * 11, y = -0.7 + rnd() * 1.4; if (y > 0.4 || y < -0.55 || z < 2.6) streak(gs, S(z, y), S(z + 0.2 + rnd() * 0.7, y), (0.01 + rnd() * 0.03) * ps, 0.02 + rnd() * 0.05); }
  for (let i = 0; i < 40; i++) { const y = 1.1 + rnd() * 2.1, z = fin.le(y) + 0.2 + rnd() * 1.4; streak(gs, S(z, y), S(z + 0.3 + rnd() * 0.8, y), (0.01 + rnd() * 0.03) * ps, 0.03 + rnd() * 0.06); }
  // the belly's oil, browner toward the engines; soot behind the auxiliary engine's outlet (port) and where the wheels' doors are oiled
  for (const s of [-1, 1]) {
    smudge(gb, B(0.7 * s, 2.9), 0.3 * pb, 1.5 * pb, '44,36,28', 0.36);
    smudge(gb, B(0.4 * s, 3.9), 0.3 * pb, 1.7 * pb, '40,34,28', 0.3);
    smudge(gb, B(0.45 * s, 0.4), 0.35 * pb, 0.9 * pb, '56,50,42', 0.16);
    smudge(gb, B(FAIRINGS[0].x * s, 3.1), 0.16 * pb, 0.9 * pb, '40,38,34', 0.26);
    smudge(gb, B(FAIRINGS[1].x * s, 3.9), 0.14 * pb, 0.7 * pb, '40,38,34', 0.22);
    smudge(gb, B(1.55 * s, 2.0), 0.22 * pb, 0.45 * pb, '44,38,30', 0.24);
  }
  smudge(gb, B(-0.79, 0.12), 0.09 * pb, 0.5 * pb, '40,34,28', 0.25);
  smudge(gt, T(-1.12, 1.25), 0.12 * pt, 0.75 * pt, '52,46,40', 0.3);
  paintDetails16(L, DETAILS, []);
  weather(gt, L.top.width, L.top.height, rnd, 0.8, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 0.8, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.75, [1, 0.1]);

  // --- the black band's edge before the fin and the red lines over the engines: where the turbines run
  line(gs, [S(2.625, 0.67), S(2.63, 0.0)], 0.017 * ps, 'rgba(24,26,27,0.9)');
  line(gs, [S(4.115, 0.59), S(4.115, -0.13)], 0.014 * ps, 'rgba(158,44,40,0.92)');
  for (const s of [-1, 1]) {
    line(gt, [T(0.25 * s, 2.61), T(1.06 * s, 2.625)], 0.017 * pt, 'rgba(24,26,27,0.9)');
    line(gt, [T(0.62 * s, 4.13), T(1.06 * s, 4.12)], 0.014 * pt, 'rgba(158,44,40,0.92)');
  }
  // the pale steel edge of the rudder and the fin's front
  line(gs, every(1.25, 3.2, 0.4).map((y) => S(fin.le(y) + 0.015, y)), 0.05 * ps, 'rgba(196,198,194,0.22)');
  L.copySides();
  for (const [z, y, r, a] of [[0.72, -0.05, 0.13, 0.55], [0.84, 0.05, 0.19, 0.4], [1.0, 0.16, 0.24, 0.26], [1.2, 0.24, 0.3, 0.14]]) smudge(gs, S(z, y), r * 1.3 * ps, r * ps, '40,36,32', a);

  // --- marks and words
  const ink = 'rgba(58,60,60,0.7)', red = 'rgba(158,40,36,0.95)', sides = [L.gs, L.gr];
  const word = (t: string, z: number, y: number, h: number, w: number, c = ink, slant = 0) => L.sideDraw(z, y, (g, x, yy) => {
    g.save();
    g.translate(x, yy);
    g.transform(1, 0, slant, 1, 0, 0);
    g.font = `bold ${h * 1.38 * ps}px "Arial Narrow", Arial, sans-serif`;
    g.scale((w * ps) / g.measureText(t).width, 1);
    stencil(g, t, 0, h * 0.05 * ps, h * 1.38 * ps, c);
    g.restore();
  });
  const disc = (g: CanvasRenderingContext2D, [x, y]: P2, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  const mark = (g: CanvasRenderingContext2D, [x, y]: P2, r: number) => lowVis(g, team, x, y, blue ? r : r * 1.1);
  for (const s of [-1, 1]) {
    mark(gt, T(4.2 * s, 3.84), 0.27 * pt);
    mark(gb, B(4.45 * s, 3.62), 0.25 * pb);
  }
  for (const g of sides) mark(g, S(-1.64, 0.545), 0.135 * ps);
  // the caps of the ground crew's connections, red
  for (const [z, x, y] of [[-1.22, 0.65, 0.7], [-0.72, 0.665, 0.685]]) {
    for (const g of sides) { const [a, b] = S(z, y); g.fillStyle = red; g.beginPath(); g.ellipse(a, b, 0.042 * ps, 0.02 * ps, 0, 0, Math.PI * 2); g.fill(); }
    for (const s of [-1, 1]) disc(gt, T(x * s, z), 0.041 * pt, red);
  }
  // the fire-fighters' disc on the intake's flank, the danger triangle by the wheel, the red dot of the engine's drain door
  for (const g of sides) { disc(g, S(-2.07, -0.615), 0.088 * ps, 'rgba(60,50,46,0.5)'); disc(g, S(-2.07, -0.615), 0.082 * ps, 'rgba(182,66,46,0.95)'); disc(g, S(5.25, -0.105), 0.032 * ps, 'rgba(176,58,48,0.95)'); }
  const tri = (g: CanvasRenderingContext2D, q: P2[], in_: string, w = 0.6) => {
    const c: P2 = [(q[0][0] + q[1][0] + q[2][0]) / 3, (q[0][1] + q[1][1] + q[2][1]) / 3];
    shape(g, q, red);
    shape(g, q.map((p): P2 => [c[0] + (p[0] - c[0]) * w, c[1] + (p[1] - c[1]) * w]), in_);
    shape(g, q.map((p): P2 => [c[0] + (p[0] - c[0]) * w * 0.5, c[1] + (p[1] - c[1]) * w * 0.5]), red);
  };
  for (const g of sides) {
    tri(g, [S(-3.9, 0.635), S(-3.76, 0.635), S(-3.83, 0.525)], '#c9cbc8');
    tri(g, [S(-0.985, -0.565), S(-0.875, -0.565), S(-0.93, -0.655)], '#b9bcba');
  }
  for (const s of [-1, 1]) shape(gt, [T(0.585 * s, -3.9), T(0.585 * s, -3.77), T(0.615 * s, -3.835)], red);
  // the hidden-hazard diamond on the scoop at the fin's foot: four arrows of dashes pointing in
  for (const g of sides) for (const [dz, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) for (let k = 0; k < 3; k++) {
    const d = 0.05 + k * 0.034, w = 0.008 + k * 0.011, z = 4.21 + dz * d, y = 0.925 + dy * d * 0.95;
    line(g, [S(z - Math.abs(dy) * w, y - Math.abs(dz) * w), S(z + Math.abs(dy) * w, y + Math.abs(dz) * w)], 0.012 * ps, k % 2 ? 'rgba(214,210,204,0.85)' : 'rgba(168,58,50,0.85)');
  }
  // small print: the rescue panel's words in yellow, the warnings in red, "no step" in grey wherever a boot must not go
  const small = (t: string, z: number, y: number, h: number, c: string) => L.sideDraw(z, y, (g, x, yy) => smallText(g, t, x, yy, h * ps, c));
  for (const [z, w] of [[-2.86, 'RESCUE'], [-2.35, 'CANOPY']] as const) { small(w, z, -0.44, 0.052, 'rgba(204,170,84,0.95)'); small('PULL HANDLE', z, -0.495, 0.034, 'rgba(204,170,84,0.9)'); }
  small('DANGER', -2.64, -0.305, 0.036, red); small('INTAKE SUCTION', -2.64, -0.345, 0.028, red); small('KEEP CLEAR', -2.64, -0.38, 0.028, red);
  small('WARNING', -2.62, 0.13, 0.04, 'rgba(158,70,64,0.8)'); small('EJECTION SEAT', -2.62, 0.09, 0.026, 'rgba(158,70,64,0.8)');
  small('NO STEP', -1.12, 0.84, 0.045, ink);
  small('OXYGEN', -5.3, 0.2, 0.024, ink);
  const flat = (g: CanvasRenderingContext2D, m: (x: number, z: number) => P2, q: number, t: string, x: number, z: number, h: number, a: number, c = ink) => { g.save(); g.translate(...m(x, z)); g.rotate(a); smallText(g, t, 0, 0, h * q, c); g.restore(); };
  // (the words on the wings read from the wing's tip inward, on both the same way up)
  for (const s of [-1, 1]) {
    const a = (s * -Math.PI) / 2, edge = (s > 0 ? 1 : -1) * (Math.PI / 2 - Math.atan2(1, 1.345));
    for (const [x, z, h] of [[1.12, -0.25, 0.05], [1.15, 1.35, 0.05], [1.365, 2.18, 0.05], [1.17, 3.48, 0.05], [1.17, 4.77, 0.05], [5.33, 4.0, 0.045]]) flat(gt, T, pt, 'NO STEP', x * s, z, h, a);
    for (const [x, z] of [[2.68, 0.51], [4.29, 2.62]]) flat(gt, T, pt, 'NO STEP', x * s, z, 0.055, edge);
    for (const [x, z] of [[2.2, 4.93], [4.18, 4.85]]) flat(gt, T, pt, 'NO STEP', x * s, z, 0.06, 0);
    flat(gt, T, pt, 'NO STEP', 1.27 * s, -4.7, 0.045, (s > 0 ? 1 : -1) * (Math.PI / 2 - Math.atan2(1, 1.022)));
    flat(gt, T, pt, 'NO STEP', 1.27 * s, -4.03, 0.045, s * 0.27);
    flat(gt, T, pt, 'DANGER', 0.27 * s, -0.42, 0.045, a, red); flat(gt, T, pt, 'AIRBRAKE', 0.19 * s, -0.42, 0.038, a, red);
  }
  // our own code and number on the fin, our badge near its top, the number small behind the intake
  word(blue ? 'SK' : 'CP', 5.5, 1.62, 0.34, 0.42);
  word(blue ? 'SK142' : 'CP118', 3.35, 0.33, 0.1, 0.42);
  word(blue ? '142' : '118', 6.72, 2.03, 0.1, 0.24);
  L.sideDraw(6.44, 2.5, (g, x, y) => {
    const p = (u: number, w: number): P2 => [x + u * ps, y - w * ps];
    const shield: P2[] = [p(-0.155, 0.21), p(0.155, 0.21), p(0.155, -0.04), p(0.13, -0.12), p(0.08, -0.19), p(0, -0.24), p(-0.08, -0.19), p(-0.13, -0.12), p(-0.155, -0.04)];
    shape(g, shield, 'rgba(150,154,154,0.5)');
    line(g, shield, 0.012 * ps, 'rgba(58,60,60,0.75)', true);
    for (const [k, c] of [[0.05, blue ? '#41619a' : '#8f3530'], [-0.075, 'rgba(204,204,198,0.85)']] as const) shape(g, [p(0, k + 0.115), p(0.105, k - 0.05), p(0, k - 0.012), p(-0.105, k - 0.05)], c);
    for (const w of [-0.15, -0.172]) line(g, [p(-0.055, w), p(0.055, w)], 0.007 * ps, 'rgba(204,204,198,0.8)');
  });
  return L;
}
