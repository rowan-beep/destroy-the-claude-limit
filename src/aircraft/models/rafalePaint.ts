// The Rafale's paint: one blue-grey all over, and drawn on it its panel lines, rivets, doors, vents and markings. Everything is listed
// in metres (body frame). Where it lies was read off straight-on views, under a metre grid, of the 3D model the player named (Rafale C
// F3 with AASM-250 Hammer, Sketchfab): none of its textures is used, its squadron's badge and its code are left out (our own instead).
// GUESS: every place is good to about 2 cm on the model's views, the words to about 5 cm.

import { P2, Livery, line, stencil, weather, prng } from './kit';
import { type Detail16, paintDetails16 } from './f16Details';
import { smallText } from './f15exDetails';
import { lowVis } from './f16';
import { FRONT, LONG, PLATE, REAR, belly } from './rafaleGear';
import { FAIRING, GLASS_NAV, GLASS_W, HUNG } from './rafaleDetails';
import { CANARD_BITE, CANARD_FIELD, HINGE_Z, bodyRing, skinY } from './rafaleShape';

/** a rectangle's corners, and one with round corners (closed) */
const box = (a0: number, b0: number, a1: number, b1: number): number[] => [a0, b0, a1, b0, a1, b1, a0, b1];
const round = (a0: number, b0: number, a1: number, b1: number, r: number): number[] => {
  const o: number[] = [];
  for (const [ca, cb, q] of [[a1 - r, b1 - r, 0], [a0 + r, b1 - r, 1], [a0 + r, b0 + r, 2], [a1 - r, b0 + r, 3]]) for (let i = 0; i <= 5; i++) { const t = ((q + i / 5) * Math.PI) / 2; o.push(ca + Math.cos(t) * r, cb + Math.sin(t) * r); }
  return [...o, o[0], o[1]];
};
const oval = (a: number, b: number, ra: number, rb: number, n = 28): number[] => Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI * 2; return [a + Math.cos(t) * ra, b + Math.sin(t) * rb]; }).flat();
/** a saw-toothed joint across, from (a0, b) to (a1, b) */
const saw = (a0: number, a1: number, b: number, n: number, d: number): number[] => Array.from({ length: n + 1 }, (_, i) => [a0 + ((a1 - a0) * i) / n, b + (i % 2 ? d : -d)]).flat();
const shut = (p: P2[]): number[] => [...p, p[0]].flat();

const F = [0.26], M = [0.38], H = [0.62];
/** the leading edge's hinge line under the wing, and a small panel let into the skin behind it: how far out, how wide, how long */
const slat = (x: number) => 0.92 + (x - 3.2) * 1.153;
const lid = (x: number, w: number, l: number, l2 = l): number[] => {
  const u: P2 = [0.655, 0.756], n: P2 = [-0.756, 0.655], at = (a: number, b: number): P2 => [x + u[0] * a + n[0] * b, slat(x) + u[1] * a + n[1] * b];
  return [at(-w, 0), at(w, 0), at(w, l), at(-w, l2), at(-w, 0)].flat();
};

// prettier-ignore
/** a line on the canards, which have a field of their own out beside the wings */
const canard = (v: number[]): number[] => v.map((q, i) => (i % 2 ? q : q + CANARD_FIELD));
/** along the edge of the bite out of their rear corner, two fingers in */
const BITE = CANARD_BITE.slice(2, -2).flatMap(([x, z]) => [x + 0.022, z - 0.03]);
// prettier-ignore
const DETAILS: readonly Detail16[] = [
  // --- the sides ('S': z, y): the radome's joint and its lightning strips, the frames of the nose
  ['S', 0, 'L', [-6.66, 0.32, -6.63, 0, -6.605, -0.42], [0.75]],
  ['S', 0, 'R', [-6.61, 0.3, -6.58, 0, -6.56, -0.4]],
  ['S', 0, 'L', [-6.7, 0.09, -7.1, 0.02], F],
  ['S', 0, 'L', [-7.06, -0.21, -6.64, -0.222], [0.5]],
  ['S', 0, 'L', [-6.05, 0.46, -6.02, 0, -6.0, -0.46], [0.6]],
  ['S', 0, 'R', [-6.01, 0.42, -5.98, 0, -5.96, -0.42]],
  ['S', 0, 'L', [-6.6, 0.29, -6.33, 0.35, -6.2, 0.36], M],
  ['S', 0, 'Q', box(-5.72, 0.0, -5.47, 0.36)],
  ['S', 0, 'L', [-5.92, -0.12, -5.7, -0.12, -5.7, -0.25, -5.77, -0.34, -5.78, -0.45], M],
  ['S', 0, 'L', [-5.77, -0.41, -5.2, -0.435], F],
  ['S', 0, 'L', [-5.93, 0.29, -5.86, 0.29, -5.86, 0.36, -5.93, 0.36, -5.93, 0.29], M],
  // beside the cockpit
  ['S', 0, 'L', [-4.81, 0.56, -4.81, -0.47], [0.55]],
  ['S', 0, 'R', [-4.77, 0.52, -4.77, -0.44]],
  ['S', 0, 'L', [-4.8, 0.535, -4.1, 0.555, -3.4, 0.6], [0.34]],
  ['S', 0, 'L', [-4.46, 0.64, -4.46, 0.09], M],
  ['S', 0, 'L', [-4.26, 0.54, -4.26, 0.09], M],
  ['S', 0, 'L', [-3.83, 0.55, -3.83, 0.09], M],
  ['S', 0, 'L', [-3.4, 0.62, -3.4, -0.5], [0.5]],
  ['S', 0, 'R', [-3.44, 0.58, -3.44, -0.46]],
  ['S', 0, 'L', [-4.8, 0.085, -3.18, 0.095], [0.55]],
  ['S', 0, 'R', [-4.76, 0.12, -3.44, 0.125]],
  ['S', 0, 'L', [-3.54, 0.08, -3.54, -0.45], F],
  ['S', 0, 'L', [-4.8, -0.28, -3.22, -0.28], [0.3]],
  ['S', 0, 'L', [-5.2, -0.45, -3.2, -0.46], M],
  ['S', 0, 'L', [-5.0, -0.1, -4.87, -0.1, -4.87, -0.24, -5.0, -0.24], M],
  ['S', 0, 'L', round(-4.79, 0.181, -4.68, 0.291, 0.016), [0.3]],
  ['S', 0, 'S', oval(-4.15, 0.12, 0.012, 0.012, 8)],
  ['S', 0, 'S', oval(-3.9, 0.12, 0.012, 0.012, 8)],
  ['S', 0, 'L', [-4.42, 0.605, -3.4, 0.612, -2.1, 0.66], M],
  // the shoulder: long seams that rise and fall with it, the frames across
  ['S', 0, 'L', [-3.18, 0.62, -3.18, 0.5], M],
  ['S', 0, 'L', [-3.38, 0.5, -2.35, 0.53], F],
  ['S', 0, 'L', [-1.62, 0.53, -0.4, 0.52, 0.77, 0.505, 2.05, 0.49], [0.5]],
  ['S', 0, 'R', [-1.58, 0.56, 0.74, 0.535]],
  ['S', 0, 'L', [-1.62, 0.65, -1.62, 0.0], [0.5]],
  ['S', 0, 'R', [-1.585, 0.5, -1.585, 0.3]],
  ['S', 0, 'L', [-0.4, 0.63, -0.4, 0.52], M],
  ['S', 0, 'L', [0.76, 0.6, 0.76, 0.38], M],
  ['S', 0, 'L', [-1.1, 0.29, -0.4, 0.355, 0.77, 0.38], F],
  ['S', 0, 'L', [-1.0, 0.02, -0.2, 0.1, 0.5, 0.17, 1.0, 0.21, 2.05, 0.243, 3.6, 0.2], [0.46]],
  ['S', 0, 'R', [-0.9, 0.05, -0.2, 0.13, 0.5, 0.2, 1.0, 0.24, 2.05, 0.275, 3.5, 0.232]],
  ['S', 0, 'L', [0.19, 0.12, 0.19, 0.04], M],
  ['S', 0, 'L', [1.2, 0.22, 1.2, 0.05], M],
  ['S', 0, 'L', [2.35, 0.24, 2.35, 0.05], M],
  ['S', 0, 'L', [1.4, 0.5, 1.4, 0.25], M],
  ['S', 0, 'L', oval(1.2, 0.35, 0.11, 0.056), [0.34]],
  ['S', 0, 'L', oval(1.64, 0.35, 0.1, 0.05), [0.34]],
  ['S', 0, 'L', round(0.83, 0.37, 1.03, 0.47, 0.04), [0.36]],
  ['S', 0, 'L', [2.05, 0.59, 2.05, 0.25], [0.5]],
  ['S', 0, 'R', [2.015, 0.56, 2.015, 0.27]],
  ['S', 0, 'L', round(2.1, 0.27, 2.33, 0.57, 0.02), [0.46]],
  ['S', 0, 'L', [2.46, 0.575, 2.46, 0.25], [0.5]],
  ['S', 0, 'R', [2.5, 0.55, 2.5, 0.27]],
  ['S', 0, 'L', round(3.1, 0.495, 3.25, 0.55, 0.02), F],
  ['S', 0, 'L', [3.65, 0.545, 3.65, 0.18], F],
  // the engines' sides
  ['S', 0, 'L', [4.6, 0.15, 5.38, 0.13], F],
  ['S', 0, 'L', [5.08, 0.49, 5.08, -0.52], F],
  ['S', 0, 'L', [5.375, 0.48, 5.375, -0.46], [0.6]],
  ['S', 0, 'R', [5.335, 0.45, 5.335, -0.43]],
  ['S', 0, 'L', [4.63, -0.16, 4.63, -0.56], [0.45]],
  ['S', 0, 'R', [4.67, -0.18, 4.67, -0.54]],
  // the intakes' outsides
  ['S', 0, 'L', [-2.34, 0.0, -2.34, -0.66], [0.46]],
  ['S', 0, 'R', [-2.3, -0.04, -2.3, -0.62]],
  ['S', 0, 'L', [-2.34, -0.11, -1.8, -0.1, -0.7, -0.1], F],
  ['S', 0, 'L', round(-2.16, -0.49, -1.84, -0.2, 0.02), [0.45]],
  ['S', 0, 'L', [-1.78, -0.02, -1.78, -0.7], [0.5]],
  ['S', 0, 'L', round(-1.77, -0.63, -1.61, -0.25, 0.03), [0.4]],
  ['S', 0, 'L', [-1.6, -0.26, -1.6, -0.72], [0.5]],
  ['S', 0, 'L', [-1.76, -0.19, -0.67, -0.26], [0.4]],
  // (the big wheel doors' outer edge, as it shows from the side)
  ['S', 0, 'L', LONG.slice(1, 7).flatMap(([x, z], i, k) => (i ? [0.25, 0.5, 0.75, 1] : [1]).flatMap((t) => { const [a, b] = i ? k[i - 1] : [x, z], u = a + (x - a) * t, w = b + (z - b) * t; return [w, belly(u, w)]; })), [0.45]],
  ['S', 0, 'P', round(-1.47, -0.185, -1.13, -0.145, 0.018), [0.12]],
  ['S', 0, 'S', box(-1.51, -0.195, -1.485, -0.135)],
  ['S', 0, 'S', box(-1.125, -0.195, -1.1, -0.135)],
  ['S', 0, 'Q', box(-0.97, -0.45, -0.72, -0.27)],
  ['S', 0, 'L', round(-0.62, -0.45, -0.17, -0.28, 0.02), [0.55]],
  ['S', 0, 'S', [-0.57, -0.305, -0.5, -0.335, -0.5, -0.35, -0.57, -0.32]],
  ['S', 0, 'S', [-0.22, -0.32, -0.29, -0.35, -0.29, -0.365, -0.22, -0.335]],
  ['S', 0, 'O', [-0.39, -0.35], [0.028]],
  ['S', 0, 'L', [-2.0, -0.48, -0.68, -0.485], M],
  ['S', 0, 'L', round(-1.57, -0.6, -1.25, -0.52, 0.02), [0.55]],
  ['S', 0, 'L', round(-1.11, -0.66, -0.7, -0.52, 0.02), [0.55]],
  ['S', 0, 'S', oval(-1.2, -0.555, 0.013, 0.013, 8)],
  ['S', 0, 'L', [-0.665, -0.25, -0.665, -0.73], [0.55]],
  ['S', 0, 'R', [-0.63, -0.47, -0.63, -0.7]],
  ['S', 0, 'L', round(-1.92, -0.64, -1.84, -0.57, 0.015), M],
  ['S', 0, 'S', oval(-0.235, -0.54, 0.014, 0.014, 8)],
  // the spine: its frames, the seam along its foot, a door
  ['S', 0, 'L', [-2.08, 1.02, -2.08, 0.66], [0.5]],
  ['S', 0, 'L', [-1.47, 0.93, -1.47, 0.66], [0.5]],
  ['S', 0, 'R', [-1.43, 0.9, -1.43, 0.69]],
  ['S', 0, 'L', [-0.1, 0.84, -0.1, 0.63], [0.5]],
  ['S', 0, 'R', [-0.06, 0.82, -0.06, 0.65]],
  ['S', 0, 'L', [0.55, 0.82, 0.55, 0.62], [0.5]],
  ['S', 0, 'R', [0.59, 0.8, 0.59, 0.64]],
  ['S', 0, 'L', [1.28, 0.8, 1.28, 0.6], M],
  ['S', 0, 'L', [-2.08, 0.77, -1.5, 0.77], F],
  ['S', 0, 'L', round(-0.54, 0.72, -0.38, 0.85, 0.02), [0.44]],
  ['S', 0, 'L', [-2.1, 0.66, 0, 0.622, 1, 0.602, 2.4, 0.578, 3.4, 0.558, 5.38, 0.5], [0.46]],
  // the fin: its foot, the line that runs up with the leading edge, the drain's cover, the rudder's spar and ribs
  ['S', 0, 'L', [2.87, 0.8, 2.87, 1.09], M],
  ['S', 0, 'L', [3.31, 0.83, 3.31, 1.34], [0.5]],
  ['S', 0, 'R', [3.35, 0.86, 3.35, 1.35]],
  ['S', 0, 'L', [3.31, 0.825, 4.9, 0.825], [0.5]],
  ['S', 0, 'R', [3.35, 0.79, 4.86, 0.79]],
  ['S', 0, 'L', [3.4, 1.12, 3.95, 1.52, 5.35, 2.6, 5.5, 2.73], M],
  ['S', 0, 'R', [3.44, 1.11, 3.98, 1.5, 5.38, 2.58]],
  ['S', 0, 'L', [4.1, 1.87, 4.2, 1.71], F],
  ['S', 0, 'L', round(3.155, 0.92, 3.28, 1.12, 0.05), [0.5]],
  ['S', 0, 'S', oval(3.215, 0.965, 0.013, 0.03, 12)],
  ['S', 0, 'L', [5.4, 0.8, 6.42, 2.78], [0.34]],
  ...[0.93, 1.06, 1.22, 1.38, 1.53, 1.69, 1.86, 2.02, 2.32, 2.5].map((y): Detail16 => ['S', 0, 'L', [5.03 + (y - 0.93) * 0.625, y, 5.35 + (y - 0.93) * 0.55, y], [0.13]]),
  // (the frames of the sheath across its top)
  ...[5.6, 5.77, 6.5, 6.82].map((z): Detail16 => ['S', 0, 'L', [z, 2.84, z, 3.09], [0.34]]),
  ['S', 0, 'L', round(6.12, 2.88, 6.45, 3.08, 0.03), [0.32]],
  // the louvres on the fin's foot, on both sides
  ['S', 0, 'L', [2.27, 0.8, 2.5, 0.8, 2.51, 0.945, 2.29, 0.89, 2.27, 0.8], M],
  ...Array.from({ length: 8 }, (_, i): Detail16 => { const z = 2.312 + i * 0.0245; return ['S', 0, 'S', box(z - 0.0065, 0.818, z + 0.0065, 0.882 + i * 0.0062)]; }),
  ['S', 0, 'L', round(2.695, 0.85, 2.795, 1.035, 0.012), M],
  ...[2.717, 2.744, 2.771].map((z, i): Detail16 => ['S', 0, 'S', box(z - 0.0065, 0.88, z + 0.0065, 1.0 + i * 0.012)]),

  // --- from above ('T': x, z): the radome's strips and joint, the frames round the optics
  ['T', 0, 'L', [0, -6.655, 0.36, -6.65], [0.75]],
  ['T', 0, 'R', [0.02, -6.6, 0.34, -6.6]],
  ['T', 1, 'L', [0, -7.07, 0, -6.68], [0.4]],
  ['T', 0, 'L', [0.24, -7.05, 0.31, -6.67], M],
  ['T', 0, 'L', [0, -6.05, 0.45, -6.05], [0.6]],
  ['T', 0, 'R', [0.02, -6.005, 0.43, -6.005]],
  ['T', 0, 'L', [0.16, -6.62, 0.19, -6.33, 0.36, -6.33], F],
  ['T', 0, 'L', round(0.27, -6.0, 0.36, -5.86, 0.015), M],
  ['T', 0, 'L', [0.26, -5.75, 0.36, -5.1, 0.47, -4.5], F],
  ['T', 0, 'L', [0.3, -5.72, 0.46, -5.72], M],
  // beside the canopy
  ['T', 0, 'L', [0.42, -4.81, 0.62, -4.81], [0.5]],
  ['T', 0, 'L', [0.5, -4.46, 0.68, -4.46], M],
  ['T', 0, 'L', [0.52, -4.26, 0.74, -4.26], M],
  ['T', 0, 'L', [0.55, -3.85, 0.87, -3.85], M],
  ['T', 0, 'L', [0.52, -4.8, 0.6, -3.86, 0.635, -3.4], F],
  ['T', 0, 'L', [0.5, -3.4, 0.98, -3.4], [0.5]],
  ['T', 0, 'R', [0.52, -3.44, 0.94, -3.44]],
  ['T', 0, 'L', [0.5, -3.18, 0.8, -3.18, 0.8, -3.36], M],
  ['T', 0, 'L', [0.8, -3.2, 0.85, -2.35], [0.45]],
  ['T', 0, 'R', [0.83, -3.18, 0.88, -2.38]],
  ['T', 0, 'L', [0.84, -2.81, 1.03, -2.81], M],
  ['T', 0, 'L', round(0.61, -2.3, 0.85, -2.165, 0.03), M],
  ['T', 0, 'O', [0.95, -2.23], [0.055]],
  ['T', 0, 'L', [0.5, -2.36, 1.05, -2.36], M],
  ['T', 0, 'L', [0.5, -2.13, 1.08, -2.13], [0.5]],
  ['T', 0, 'R', [0.52, -2.17, 1.05, -2.17]],
  ['T', 0, 'L', round(0.53, -2.1, 0.97, -1.63, 0.015), [0.45]],
  // the shoulder's seams, frames and covers
  ['T', 0, 'L', [0.42, -1.6, 1.12, -1.6], [0.5]],
  ['T', 0, 'L', [0.42, -1.6, 0.41, -0.4, 0.4, 0.8, 0.36, 2.05], F],
  ['T', 0, 'L', [1.02, -1.55, 0.99, -0.4, 0.97, 0.75, 0.9, 2.05], [0.5]],
  ['T', 0, 'R', [1.05, -1.5, 1.02, -0.4, 1.0, 0.75]],
  ['T', 0, 'L', [0.36, -0.4, 1.0, -0.4], [0.45]],
  ['T', 0, 'L', [0.6, -0.38, 0.585, 0.75, 0.55, 2.05], M],
  ['T', 0, 'R', [0.63, -0.35, 0.615, 0.72]],
  ['T', 0, 'L', [0.36, 0.76, 1.1, 0.76], [0.5]],
  ['T', 0, 'R', [0.4, 0.8, 1.06, 0.8]],
  ['T', 0, 'L', oval(0.53, -1.33, 0.085, 0.09), [0.42]],
  ['T', 0, 'P', box(0.505, -1.36, 0.555, -1.3), [0.22]],
  ['T', 0, 'L', oval(0.49, -0.14, 0.075, 0.105), M],
  ['T', 0, 'L', round(0.65, -0.28, 0.83, 0.02, 0.07), M],
  ['T', 0, 'L', oval(0.83, 0.3, 0.07, 0.1), M],
  ['T', 0, 'L', oval(0.45, 0.93, 0.065, 0.1), M],
  ['T', 0, 'L', oval(0.44, 1.16, 0.065, 0.1), M],
  ['T', 0, 'L', oval(0.43, 1.88, 0.065, 0.1), M],
  ['T', 0, 'L', oval(0.69, 1.25, 0.07, 0.1), M],
  ['T', 0, 'L', round(0.99, 0.8, 1.09, 1.05, 0.045), M],
  ['T', 0, 'L', oval(1.11, 1.22, 0.055, 0.105), M],
  ['T', 0, 'L', oval(1.1, 1.65, 0.05, 0.1), M],
  ['T', 0, 'L', [0.9, 1.41, 1.18, 1.41], M],
  ['T', 0, 'L', [0.32, 1.41, 0.54, 1.41], F],
  ['T', 0, 'L', [0.32, 2.05, 1.18, 2.05], [0.5]],
  ['T', 0, 'R', [0.34, 2.015, 1.14, 2.015]],
  ['T', 0, 'L', round(0.6, 2.09, 1.14, 2.33, 0.04), [0.46]],
  ['T', 0, 'L', round(0.34, 2.1, 0.5, 2.43, 0.03), F],
  ['T', 0, 'L', [0.33, 2.46, 1.18, 2.46], [0.5]],
  ['T', 0, 'R', [0.36, 2.5, 1.15, 2.5]],
  ['T', 0, 'L', [0.52, 2.48, 0.5, 5.3], [0.2]],
  ['T', 0, 'L', oval(0.52, 3.08, 0.06, 0.06), M],
  ['T', 0, 'L', round(0.64, 3.1, 0.81, 3.25, 0.02), M],
  ['T', 0, 'L', round(0.28, 3.1, 0.44, 3.25, 0.02), F],
  ['T', 0, 'L', oval(0.62, 3.97, 0.09, 0.055), M],
  ['T', 0, 'L', [1.18, 3.62, 1.5, 3.62], M],
  ['T', 0, 'L', [0.2, 5.08, 0.98, 5.08], F],
  ['T', 0, 'L', [0.2, 5.375, 0.96, 5.375], [0.6]],
  ['T', 0, 'R', [0.22, 5.335, 0.94, 5.335]],
  // the wing's root
  ['T', 0, 'L', [1.41, -1.05, 1.43, -0.3, 1.26, 1.0, 1.2, 1.5, 1.17, 2.8, 1.1, 3.7], [0.45]],
  ['T', 0, 'R', [1.45, -1.0, 1.465, -0.3, 1.3, 1.0, 1.24, 1.5, 1.21, 2.8, 1.14, 3.6]],
  ['T', 0, 'L', [1.42, -0.93, 1.6, -0.93], F],
  ['T', 0, 'L', [1.35, 0.18, 1.66, 0.18], [0.45]],
  ['T', 0, 'L', [1.22, 1.24, 1.61, 1.24], M],
  ['T', 0, 'L', [1.18, 2.36, 1.57, 2.36], M],
  ['T', 0, 'L', [1.6, -0.95, 1.66, 0.2, 1.63, 1.0, 1.51, 3.58], F],
  // the spine
  ['T', 0, 'L', [0, -2.08, 0.34, -2.08], [0.5]],
  ['T', 0, 'L', [0, -1.47, 0.36, -1.47], [0.5]],
  ['T', 0, 'R', [0, -1.43, 0.34, -1.43]],
  ['T', 0, 'L', [0.31, -2.05, 0.33, 0, 0.31, 1.3, 0.3, 2.9], [0.45]],
  ['T', 0, 'L', [0, -0.1, 0.34, -0.1], [0.5]],
  ['T', 0, 'R', [0, -0.06, 0.32, -0.06]],
  ['T', 0, 'L', [0, 0.55, 0.34, 0.55], [0.5]],
  ['T', 0, 'R', [0, 0.59, 0.32, 0.59]],
  ['T', 0, 'L', [0.02, 1.28, 0.3, 1.28], M],
  ['T', 0, 'L', round(0.1, -0.54, 0.29, -0.38, 0.02), [0.44]],
  ['T', 1, 'L', oval(0, -0.5, 0.075, 0.08), M],
  ['T', 1, 'L', oval(0, -0.5, 0.03, 0.032), F],
  ['T', 1, 'L', round(-0.1, 0.62, 0.1, 0.75, 0.03), M],
  ['T', 0, 'L', round(0.05, 1.14, 0.22, 1.24, 0.02), M],
  // the wing's upper face: the second seam behind the slats, seams along the chord, round and oval covers
  ['T', 0, 'L', [2.4, 0.72, 3.0, 1.34, 3.4, 1.78, 3.8, 2.18, 4.2, 2.62, 4.5, 2.92, 4.8, 3.25], [0.34]],
  ['T', 0, 'R', [2.36, 0.76, 2.96, 1.38, 3.36, 1.82, 3.76, 2.22, 4.16, 2.66, 4.46, 2.96, 4.76, 3.29]],
  ['T', 0, 'L', [3.02, 1.05, 3.02, 1.5], M],
  ['T', 0, 'L', [3.65, 1.75, 3.62, 3.5], M],
  ['T', 0, 'L', [2.58, 0.55, 2.58, 1.9], [0.2]],
  ['T', 0, 'L', [2.85, 1.2, 2.85, 3.4], [0.12]],
  ['T', 0, 'C', [3.25, 2.02], [0.1]],
  ['T', 0, 'C', [3.24, 2.68], [0.055]],
  ['T', 0, 'L', oval(3.26, 3.2, 0.1, 0.06), M],
  ['T', 0, 'L', oval(3.8, 2.41, 0.1, 0.06), M],
  ['T', 0, 'L', oval(3.98, 2.94, 0.1, 0.06), M],
  ['T', 0, 'L', oval(3.96, 3.17, 0.1, 0.06), M],
  ['T', 0, 'C', [1.76, 1.34], [0.03]],
  ['T', 0, 'C', [2.02, 1.24], [0.05]],
  ['T', 0, 'C', [2.09, 1.07], [0.03]],
  ['T', 0, 'C', [2.18, 1.44], [0.035]],
  ['T', 0, 'R', [1.6, 3.48, 4.8, 3.48]],
  // the slats' and the elevons' joints
  ['T', 0, 'L', [2.124, 0.064, 4.81, 2.94], [0.62]],
  ['T', 0, 'L', [2.124, 0.064, 2.09, -0.49], [0.4]],
  ['T', 0, 'L', [1.27, 3.605, 4.84, 3.605], [0.6]],
  ['T', 0, 'L', [2.727, 3.6, 2.727, 4.56], [0.8]],
  // the elevons: their ribs, a dark hinge at each, the seam across, rivets along the trailing edge
  ...[1.81, 2.44, 2.97, 3.66, 4.21, 4.75].flatMap((x): Detail16[] => [['T', 0, 'L', [x, 3.62, x, 4.0], M], ['T', 0, 'S', box(x - 0.022, 3.592, x + 0.022, 3.606)]]),
  ...[1.5, 1.62, 1.95, 2.12, 2.3, 2.56, 3.2, 3.42, 3.88, 4.05, 4.48].map((x): Detail16 => ['T', 0, 'L', [x, 3.63, x, 3.98], [0.13]]),
  ['T', 0, 'L', [1.28, 4.1, 2.7, 4.055, 4.8, 3.97], [0.36]],
  ['T', 0, 'R', [1.4, 4.55, 2.7, 4.46, 4.7, 4.28]],
  // the canards
  ['T', 0, 'L', canard([1.28, -2.93, 2.27, -1.75]), F],
  ['T', 0, 'L', canard([1.1, -2.13, 1.5, -1.95, 2.24, -1.6]), M],
  ['T', 0, 'R', canard([1.44, -1.55, 2.2, -1.42])],
  ['T', 0, 'L', canard([1.4, -1.55, 2.21, -1.47]), F],
  ['T', 0, 'L', canard(BITE), F],

  // --- from below ('B': x, z): the nose
  ['B', 0, 'L', [0, -6.62, 0.36, -6.61], [0.75]],
  ['B', 0, 'R', [0.02, -6.57, 0.33, -6.57]],
  ['B', 1, 'L', [0, -7.04, 0, -6.64], [0.4]],
  ['B', 0, 'L', [0.21, -7.03, 0.3, -6.64], M],
  ['B', 0, 'L', [0, -6.0, 0.45, -6.0], [0.6]],
  ['B', 1, 'Q', box(-0.16, -6.27, 0.16, -6.06)],
  ['B', 1, 'S', oval(0, -5.94, 0.026, 0.026, 14)],
  ['B', 0, 'L', [0, -5.89, 0.27, -5.89], [0.5]],
  ['B', 0, 'L', [0.11, -5.89, 0.11, -5.25], M],
  ['B', 0, 'L', [0.25, -5.89, 0.252, -5.25], [0.5]],
  ['B', 0, 'L', [0, -5.51, 0.25, -5.51], M],
  ['B', 0, 'L', [0.12, -5.72, 0.25, -5.72], F],
  ['B', 0, 'S', box(0.195, -5.29, 0.225, -5.255)],
  // the wheels' doors, their edges in shadow
  ['B', 1, 'L', shut(FRONT), [0.5]],
  ['B', 0, 'L', shut(REAR), [0.5]],
  ['B', 0, 'L', shut(LONG), [0.5]],
  ['B', 0, 'L', shut(PLATE), [0.5]],
  ['B', 1, 'R', [-0.22, -4.7, 0.22, -4.7]],
  ['B', 0, 'R', [0.66, -0.55, 0.66, 0.1]],
  ['B', 0, 'R', [0.55, 0.7, 1.12, 0.7]],
  // beside them
  ['B', 0, 'L', [0.41, -4.8, 0.41, -3.22], [0.34]],
  ['B', 0, 'L', [0.68, -4.8, 0.75, -3.4], M],
  ['B', 0, 'L', [0.28, -4.8, 0.66, -4.8], [0.5]],
  ['B', 0, 'L', [0.72, -3.82, 0.95, -3.82], M],
  ['B', 0, 'L', [0.7, -4.25, 0.8, -4.25], M],
  ['B', 0, 'L', [0.42, -3.4, 1.0, -3.4], [0.5]],
  // the keel between the intakes
  ['B', 0, 'L', [0.23, -2.95, 0.08, -2.43, 0.07, -1.16], F],
  ['B', 1, 'L', [-0.08, -2.43, 0.08, -2.43], M],
  ['B', 0, 'L', [0, -1.15, 0.18, -1.15], M],
  ['B', 1, 'L', round(-0.12, -1.08, 0.12, -0.67, 0.1), [0.5]],
  // the intakes: the frames, the doors, the outlet with its streak (port only)
  ['B', 0, 'L', [0.36, -2.35, 1.3, -2.35], [0.45]],
  ['B', 0, 'R', [0.38, -2.31, 1.27, -2.31]],
  ['B', 0, 'Q', box(0.58, -2.36, 0.87, -2.15)],
  ['B', 0, 'Q', box(0.51, -2.16, 1.0, -1.92)],
  ['B', 0, 'L', round(1.0, -1.9, 1.11, -1.82, 0.02), M],
  ['B', -1, 'D', [0.665, -1.35], [0.075, 0.5, 0.5]],
  ['B', -1, 'S', oval(0.665, -1.79, 0.045, 0.045, 18)],
  ['B', -1, 'L', oval(0.665, -1.79, 0.056, 0.056), [0.5]],
  ['B', 0, 'L', [0.18, -1.6, 1.36, -1.6], [0.55]],
  ['B', 0, 'R', [0.2, -1.555, 1.33, -1.555]],
  ['B', 0, 'L', [0.45, -2.3, 0.45, -1.6], F],
  ['B', 0, 'L', [0.99, -1.58, 0.99, -0.67], M],
  ['B', 0, 'L', [0.53, -1.58, 0.53, -1.1], M],
  ['B', 0, 'L', [0.2, -1.1, 0.99, -1.1], [0.45]],
  ['B', 0, 'R', [0.24, -1.14, 0.95, -1.14]],
  ['B', 0, 'L', [0.18, -0.67, 1.44, -0.67], [0.5]],
  ['B', 0, 'R', [0.22, -0.71, 1.4, -0.71]],
  ['B', 0, 'L', [0.18, -1.6, 0.18, 1.45], [0.4]],
  ['B', 0, 'Q', box(1.1, -1.57, 1.21, -1.23)],
  ['B', 0, 'Q', box(1.01, -1.11, 1.21, -0.7)],
  ['B', 0, 'L', round(1.27, -0.97, 1.42, -0.72, 0.02), M],
  ['B', 0, 'L', round(1.26, -0.61, 1.42, -0.17, 0.02), [0.5]],
  ['B', -1, 'S', oval(0.3, -0.71, 0.013, 0.013, 8)],
  // along the middle: hatches, and the pale windows of the antennas between them
  ...[[-0.38, -0.02], [0.02, 0.38], [0.46, 0.76], [0.93, 1.13], [1.63, 1.88], [1.9, 2.15], [2.43, 2.68]].map(([a, b]): Detail16 => ['B', 1, 'L', round(-0.075, a, 0.075, b, 0.06), M]),
  ...[-0.53, 1.28].map((z): Detail16 => ['B', 1, 'P', oval(0, z, 0.036, 0.036, 16), [0.55]]),
  ['B', 1, 'A', oval(0, 0.83, 0.042, 0.042, 16), [0.4]],
  ['B', 0, 'L', oval(0.12, -0.53, 0.035, 0.06), F],
  ['B', 0, 'L', [0.18, 0.72, 0.44, 0.72], F],
  // behind the wheels' bays
  ['B', 0, 'Q', box(0.21, 0.86, 0.4, 1.14)],
  ['B', 0, 'L', round(0.4, 1.29, 0.61, 1.42, 0.03), M],
  ['B', 0, 'S', box(0.525, 1.33, 0.565, 1.37)],
  ['B', 0, 'P', oval(0.45, 1.35, 0.025, 0.025, 12), [0.45]],
  ['B', 0, 'L', [0.18, 1.46, 1.1, 1.46], [0.45]],
  ['B', 0, 'L', [0.62, 1.57, 1.12, 1.57], F],
  ['B', 0, 'S', box(0.895, 1.695, 0.94, 1.74)],
  ['B', 0, 'L', round(0.84, 1.65, 1.0, 1.79, 0.02), F],
  ['B', 0, 'L', saw(0.3, 1.08, 2.05, 22, 0.02), [0.24]],
  ['B', 0, 'L', [0.18, 2.22, 1.09, 2.22], [0.5]],
  ['B', 0, 'R', [0.2, 2.18, 1.05, 2.18]],
  ['B', 0, 'L', [0.18, 1.46, 0.18, 2.22, 0.1, 2.36, 0.1, 3.08], M],
  ['B', 0, 'L', round(0.2, 1.96, 0.31, 2.14, 0.02), F],
  // the engines' drains: the drop-shaped cover ahead of each round one
  ...([[-1, 0.86], [1, 0.28]] as const).flatMap(([s, x]): Detail16[] => [['B', s, 'L', [x - 0.06, 2.42, x, 2.26, x + 0.06, 2.42], M]]),
  // the two dark scoops beside the hook's hinge
  ['B', 0, 'S', [0.195, 3.66, 0.235, 3.66, 0.255, 3.835, 0.15, 3.835]],
  // the joints right across the engines, saw-toothed
  ['B', 0, 'L', saw(0.2, 1.02, 3.545, 23, 0.02), [0.28]],
  ['B', 0, 'L', [0.2, 3.62, 1.27, 3.62], [0.4]],
  ['B', 0, 'L', saw(0.12, 0.98, 4.58, 24, 0.018), [0.26]],
  ['B', 0, 'L', [0.1, 4.64, 1.2, 4.64], [0.45]],
  ['B', 0, 'L', [0.15, 5.375, 0.96, 5.375], [0.6]],
  ['B', 0, 'R', [0.18, 5.335, 0.94, 5.335]],
  ['B', 0, 'L', round(1.08, 3.66, 1.18, 3.98, 0.045), M],
  ['B', 0, 'L', round(1.03, 4.33, 1.15, 4.6, 0.02), M],
  // the fillet under the wing
  ['B', 0, 'L', [1.42, -1.1, 1.45, -0.6, 1.42, -0.1, 1.33, 0.4, 1.27, 1.0, 1.23, 1.9, 1.2, 2.7, 1.13, 3.5], M],
  ['B', 0, 'L', [1.27, 1.29, 1.62, 1.29], M],
  ['B', 0, 'L', round(1.32, 1.65, 1.45, 1.89, 0.03), M],
  ['B', 0, 'L', [1.2, 2.63, 1.56, 2.63], M],
  ['B', 0, 'L', [1.43, -0.1, 1.64, -0.1], F],
  ['B', 0, 'L', round(1.43, -0.05, 1.55, 0.22, 0.03), M],
  ['B', 0, 'L', oval(1.45, 0.68, 0.05, 0.075), F],
  // the wing's underside: the slats' tracks and jacks behind the leading edge, the doors over them
  ...[3.07, 3.55, 3.94, 4.34, 4.7].map((x): Detail16 => ['B', 0, 'L', lid(x, 0.03, 0.155), [0.6]]),
  ['B', 0, 'L', lid(2.78, 0.075, 0.42, 0.3), [0.6]],
  ['B', 0, 'L', lid(4.08, 0.075, 0.42, 0.3), [0.6]],
  ['B', 0, 'L', [2.95, 0.68, 2.72, 0.87, 2.62, 0.87, 2.44, 0.68], F],
  ['B', 0, 'L', [3.08, 0.83, 2.87, 1.03, 2.84, 1.16, 3.03, 1.37, 3.2, 1.4, 3.4, 1.22], F],
  ['B', 0, 'L', [3.55, 1.36, 3.33, 1.58, 3.38, 1.71, 3.52, 1.86, 3.62, 1.84, 3.84, 1.66], F],
  ['B', 0, 'L', [3.9, 2.28, 4.02, 2.28, 4.17, 2.45, 4.3, 2.2], F],
  ['B', 0, 'L', [4.4, 2.32, 4.14, 2.5, 4.16, 2.62, 4.32, 2.72, 4.5, 2.8], F],
  ['B', 0, 'L', oval(3.25, 1.6, 0.05, 0.075), M],
  ['B', 0, 'L', oval(3.08, 1.6, 0.05, 0.075), M],
  ['B', 0, 'C', [3.17, 1.99], [0.055]],
  ['B', 0, 'C', [3.14, 2.72], [0.04]],
  ['B', 0, 'C', [3.14, 2.93], [0.05]],
  ['B', 0, 'L', oval(3.94, 2.7, 0.045, 0.08), M],
  ['B', 0, 'L', oval(4.14, 2.7, 0.045, 0.08), M],
  ['B', 0, 'C', [4.05, 2.94], [0.055]],
  ['B', 0, 'C', [2.06, 0.38], [0.04]],
  ['B', 0, 'C', [2.06, 0.63], [0.05]],
  ['B', 0, 'C', [2.06, 0.87], [0.05]],
  ['B', 0, 'L', [2.05, 1.3, 2.11, 1.36, 2.11, 1.5, 2.05, 1.56, 1.98, 1.5, 1.98, 1.36, 2.05, 1.3], M],
  ['B', 0, 'C', [2.07, 2.7], [0.035]],
  ['B', 0, 'L', [2.124, 0.064, 4.81, 2.94], [0.2]],
  ['B', 0, 'L', [1.27, 3.605, 4.84, 3.605], [0.6]],
  ['B', 0, 'L', [2.727, 3.6, 2.727, 4.56], [0.8]],
  ['B', 0, 'R', [1.6, 3.48, 4.8, 3.48]],
  ...[1.81, 2.44, 2.97, 4.21, 4.75].map((x): Detail16 => ['B', 0, 'L', [x, 3.62, x, 4.0], M]),
  ...[1.5, 1.62, 1.95, 2.12, 2.3, 2.56, 3.2, 3.42, 4.05, 4.48].map((x): Detail16 => ['B', 0, 'L', [x, 3.63, x, 3.98], [0.13]]),
  ['B', 0, 'L', [1.3, 4.12, 2.7, 4.07, 4.8, 3.98], [0.36]],
  ['B', 0, 'R', [1.4, 4.55, 2.7, 4.46, 4.7, 4.28]],
  // the canards
  ['B', 0, 'L', canard([1.4, -1.98, 1.75, -1.75, 2.15, -1.57]), M],
  ['B', 0, 'R', canard([1.44, -1.55, 2.2, -1.42])],
  ['B', 0, 'L', canard(BITE), F],
];

/** the louvres beside the fin's foot, z first and last, how many: three groups on the port side of the spine, the longest one on the other side too */
const LOUVRES: [number, number, number, number, number][] = [[2.262, 2.402, 6, 0.65, 0.78], [2.432, 2.522, 4, 0.65, 0.78], [1.928, 2.012, 4, 0.665, 0.79], [2.597, 2.705, 5, 0.64, 0.73]];

/**
 * The mark on each shoulder. The skin slopes there and takes its paint from above and from the side at once, so the mark is laid on the
 * skin first and each view gets exactly its own picture of it; drawn apart, the two would show as a double print.
 */
function shoulderMark(L: Livery, team: string): void {
  const Z = -1.33, X = 1.235, y0 = skinY(X, Z, true) ?? 0.16, a = skinY(X - 0.05, Z, true) ?? y0, b = skinY(X + 0.05, Z, true) ?? y0, l = Math.hypot(0.1, b - a), tx = -0.1 / l, ty = (a - b) / l;
  const at = (u: number, v: number): [number, number, number] => {
    const z = Z + u, r = bodyRing(z), px = X + tx * v, py = y0 + ty * v;
    let best = Infinity;
    for (let i = 0; i + 1 < r.length; i++) {
      const [ax, ay] = r[i], dx = r[i + 1][0] - ax, dy = r[i + 1][1] - ay, det = -ty * dy - tx * dx;
      if (ax < 0.3 || Math.abs(det) < 1e-9) continue;
      // px - ty d = ax + dx s, py + tx d = ay + dy s
      const d = ((ax - px) * dy - (ay - py) * dx) / det, s = (ty * (ay - py) + tx * (ax - px)) / det;
      if (s > -0.02 && s < 1.02 && Math.abs(d) < Math.abs(best)) best = d;
    }
    return Math.abs(best) < 0.2 ? [px - ty * best, py + tx * best, z] : [px, py, z];
  };
  const lay = (paths: P2[][], c: string) => {
    const go = (g: CanvasRenderingContext2D, f: (q: [number, number, number]) => P2) => {
      g.fillStyle = c;
      g.beginPath();
      for (const p of paths) { p.forEach(([u, v], i) => { const q = f(at(u, v)); if (i) g.lineTo(...q); else g.moveTo(...q); }); g.closePath(); }
      g.fill('evenodd');
    };
    for (const s of [-1, 1]) go(L.gt, ([x, , z]) => L.T(x * s, z));
    for (const g of [L.gs, L.gr]) go(g, ([, y, z]) => L.S(z, y));
  };
  const disc = (r: number): P2[] => Array.from({ length: 64 }, (_, i): P2 => [Math.cos((i / 32) * Math.PI) * r, Math.sin((i / 32) * Math.PI) * r]);
  const R = 0.205;
  // (blue: the coalition's star in a ring, dark grey as on the F-15EX: the same drawing as lowVis() in f16.ts)
  if (team === 'blue') {
    lay([disc(R * 0.975), disc(R * 0.905)], 'rgba(69,66,61,0.9)');
    const tip = Array.from({ length: 8 }, (_, i): P2 => { const a = (i / 4) * Math.PI, k = R * (i % 2 ? 0.27 : 0.76); return [Math.cos(a) * k, Math.sin(a) * k]; });
    lay([tip.flatMap((p, i) => { const q = tip[(i + 1) % 8]; return Array.from({ length: 6 }, (_, j): P2 => [p[0] + ((q[0] - p[0]) * j) / 6, p[1] + ((q[1] - p[1]) * j) / 6]); })], 'rgba(69,66,61,0.9)');
  } else {
    lay([disc(0.18), disc(0.167)], 'rgba(69,66,61,0.9)');
    const tri = [0, 1, 2].map((i): P2 => [Math.sin((i / 3) * Math.PI * 2) * 0.137, Math.cos((i / 3) * Math.PI * 2) * 0.137]);
    lay([tri.flatMap((p, i) => { const q = tri[(i + 1) % 3]; return Array.from({ length: 10 }, (_, j): P2 => [p[0] + ((q[0] - p[0]) * j) / 10, p[1] + ((q[1] - p[1]) * j) / 10]); })], 'rgba(140,46,40,0.95)');
  }
}

/** the paint of one side's jets */
export function liveryRafale(team: string): Livery {
  const L = new Livery({ half: 9.0, z0: -9.0, len: 18, y0: -2.0, height: 5.8 }, 3072, 2048, 3072); // (fine enough for the rivets)
  const { gt, gb, gs, pt, pb, ps } = L, rnd = prng(41), blue = team === 'blue';
  const T = (x: number, z: number) => L.T(x, z), B = (x: number, z: number) => L.B(x, z), S = (z: number, y: number) => L.S(z, y);
  // first the dirt that gathers beside every joint: broad, faint, brown
  for (const [cv, side, kind, v] of DETAILS) {
    if (kind !== 'L' && kind !== 'Q') continue;
    const [g, s] = cv === 'T' ? [gt, pt] : cv === 'B' ? [gb, pb] : [gs, ps];
    for (const sx of cv === 'S' ? [1] : side ? [side] : [-1, 1]) {
      const p: P2[] = [];
      for (let i = 0; i < v.length; i += 2) p.push(cv === 'T' ? T(v[i] * sx, v[i + 1]) : cv === 'B' ? B(v[i] * sx, v[i + 1]) : S(v[i], v[i + 1]));
      for (const [w, a] of [[0.075, 0.045], [0.045, 0.055], [0.024, 0.07]]) line(g, p, w * s, `rgba(66,57,44,${a})`, kind === 'Q');
    }
  }
  // streaks the air has drawn over the wings, longest behind the elevons' hinges, and along the body's sides
  const streak = (g: CanvasRenderingContext2D, a: P2, b: P2, w: number, k: number) => {
    const gr = g.createLinearGradient(...a, ...b);
    gr.addColorStop(0, `rgba(70,59,44,${k})`);
    gr.addColorStop(1, 'rgba(70,59,44,0)');
    line(g, [a, b], w, gr as unknown as string);
  };
  for (const s of [-1, 1]) for (const [g, M, q] of [[gt, T, pt], [gb, B, pb]] as const) {
    for (let i = 0; i < 70; i++) { const x = (1.32 + rnd() * 3.48) * s, z = 3.62 + rnd() * 0.12; streak(g, M(x, z), M(x, z + 0.15 + rnd() * 0.75), (0.008 + rnd() * 0.03) * q, 0.06 + rnd() * 0.15); }
    for (let i = 0; i < 55; i++) { const x = 1.6 + rnd() * 3.1, le = -0.6 + (x - 2) * 1.158, z = le + 0.3 + rnd() * Math.max(0.1, 3.2 - le); streak(g, M(x * s, z), M(x * s, Math.min(3.58, z + 0.2 + rnd() * 0.8)), (0.01 + rnd() * 0.04) * q, 0.03 + rnd() * 0.06); }
    for (let i = 0; i < 16; i++) { const x = 1.3 + rnd() * 0.85, z = -2.6 + (x - 1.3) * 0.9, e = (x + CANARD_FIELD) * s; streak(g, M(e, z), M(e, z + 0.3 + rnd() * 0.4), (0.01 + rnd() * 0.02) * q, 0.03 + rnd() * 0.05); }
  }
  for (let i = 0; i < 150; i++) { const z = -6 + rnd() * 11, y = -0.6 + rnd() * 1.2; streak(gs, S(z, y), S(z + 0.2 + rnd() * 0.7, y), (0.01 + rnd() * 0.035) * ps, 0.03 + rnd() * 0.05); }
  for (let i = 0; i < 40; i++) { const y = 0.8 + rnd() * 1.9, z = 2.7 + (y - 0.8) * 1.45 + rnd() * 2.2; streak(gs, S(z, y), S(z + 0.3 + rnd() * 0.8, y), (0.01 + rnd() * 0.03) * ps, 0.04 + rnd() * 0.07); }
  // the shade in the corner between the wing and the actuators' fairings, which are a little paler themselves
  for (const s of [-1, 1]) {
    for (const [w, a] of [[0.38, 0.08], [0.31, 0.1], [0.25, 0.14], [0.19, 0.2]]) line(gb, [B(FAIRING.x * s, 2.1 + w * 0.3), B(FAIRING.x * s, 4.3)], w * pb, `rgba(38,36,34,${a})`);
    line(gb, [B((FAIRING.x + HUNG) * s, 2), B((FAIRING.x + HUNG) * s, 4.5)], 0.4 * pb, 'rgba(178,184,186,0.06)');
    line(gb, [B((FAIRING.x + HUNG - 0.1) * s, HINGE_Z + 0.004), B((FAIRING.x + HUNG + 0.1) * s, HINGE_Z + 0.004)], 0.012 * pb, 'rgba(14,16,18,0.55)');
  }
  paintDetails16(L, DETAILS, []);

  // the mesh windows over the wings' roots: a pale frame with its corners cut, dark mesh inside
  for (const [g, w, h, p] of [[gs, [1.725, 1.945], [0.122, 0.195], [[1.66, 0.13], [1.7, 0.1], [1.96, 0.1], [1.99, 0.13], [1.99, 0.185], [1.95, 0.22], [1.71, 0.22], [1.66, 0.19]]]] as const) {
    const f = p.map(([z, y]): P2 => S(z, y));
    g.fillStyle = 'rgba(172,180,184,0.3)';
    g.beginPath();
    f.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath();
    g.fill();
    line(g, f, 0.012 * ps, 'rgba(12,15,18,0.5)', true);
    g.fillStyle = 'rgba(44,43,40,0.95)';
    const [a, b] = S(w[0], h[1]);
    g.fillRect(a, b, (w[1] - w[0]) * ps, (h[1] - h[0]) * ps);
  }
  for (const s of [-1, 1]) {
    const f = ([[1.22, 1.71], [1.24, 1.68], [1.35, 1.68], [1.39, 1.72], [1.39, 1.95], [1.35, 1.99], [1.25, 1.99], [1.22, 1.96]] as P2[]).map(([x, z]) => T(x * s, z));
    gt.fillStyle = 'rgba(172,180,184,0.3)';
    gt.beginPath();
    f.forEach((q, i) => (i ? gt.lineTo(...q) : gt.moveTo(...q)));
    gt.closePath();
    gt.fill();
    line(gt, f, 0.012 * pt, 'rgba(12,15,18,0.5)', true);
    gt.fillStyle = 'rgba(44,43,40,0.95)';
    const [a, b] = T(s > 0 ? 1.255 : -1.355, 1.725);
    gt.fillRect(a, b, 0.1 * pt, 0.22 * pt);
  }

  // on the shelf over each elevon's root the two exits of the engine bay's cooling air: windows of woven wire, deep in their frames
  for (const s of [-1, 1]) for (const [z0, z1, a0, a1, b0, b1] of [[3.765, 4.055, 1.112, 1.222, 1.1, 1.215], [4.148, 4.44, 1.082, 1.2, 1.068, 1.186]]) {
    const at = (a: number, b: number): P2 => T(s * (a0 + (b0 - a0) * b + (a1 - a0 + (b1 - b0 - a1 + a0) * b) * a), z0 + (z1 - z0) * b), quad = (a: number, b: number, c: number, d: number, col: string) => {
      gt.fillStyle = col;
      gt.beginPath();
      [at(a, b), at(c, b), at(c, d), at(a, d)].forEach((q, i) => (i ? gt.lineTo(...q) : gt.moveTo(...q)));
      gt.closePath();
      gt.fill();
    };
    line(gt, [at(-0.1, -0.04), at(1.08, -0.04), at(1.08, 1.04), at(-0.1, 1.04)], 0.02 * pt, 'rgba(62,60,55,0.5)', true);
    quad(-0.08, -0.03, 1.06, 1.03, 'rgba(44,44,42,0.9)');
    quad(0.06, 0.03, 0.98, 0.97, 'rgba(116,113,104,1)');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 20; j++) if ((i + j) % 2) quad(0.06 + (i * 0.92) / 8, 0.03 + (j * 0.94) / 20, 0.06 + ((i + 1) * 0.92) / 8, 0.03 + ((j + 1) * 0.94) / 20, 'rgba(82,79,72,0.75)');
    // (the shadow of the body's side, and of the frame's front)
    quad(-0.02, 0, 0.16, 1, 'rgba(30,30,29,0.45)');
    quad(0, 0, 1, 0.06, 'rgba(30,30,29,0.4)');
  }

  // the riveted frames of the windows in the wing's leading edge
  for (const s of [-1, 1]) for (const [g, M, q] of [[gt, T, pt], [gb, B, pb]] as const) for (const edge of [GLASS_W, GLASS_NAV]) {
    const p = edge.map(([x, z]) => M(x * s, z));
    line(g, p, 0.046 * q, 'rgba(150,158,162,0.16)');
    line(g, p, 0.012 * q, 'rgba(14,16,18,0.6)');
    const cx = edge.reduce((a, [x]) => a + x, 0) / edge.length, cz = edge.reduce((a, [, z]) => a + z, 0) / edge.length;
    for (let i = 1; i < edge.length; i++) {
      const [a, b] = [edge[i - 1], edge[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, k = nx * (a[0] - cx) + nz * (a[1] - cz) > 0 ? 0.017 : -0.017;
      for (let d = 0.015; d < l; d += 0.034) { const [u, w] = M((a[0] + ((b[0] - a[0]) * d) / l + nx * k) * s, a[1] + ((b[1] - a[1]) * d) / l + nz * k); g.fillStyle = 'rgba(64,60,54,0.8)'; g.beginPath(); g.arc(u, w, 0.0055 * q, 0, Math.PI * 2); g.fill(); }
    }
  }

  weather(gt, L.top.width, L.top.height, rnd, 0.95, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 0.85, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.85, [1, 0.1]);
  // soot and oil under the engines, browner toward the nozzles
  const smudge = (g: CanvasRenderingContext2D, [x, y]: P2, rx: number, ry: number, c: string, a: number) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(${c},${a})`);
    gr.addColorStop(0.6, `rgba(${c},${a * 0.55})`);
    gr.addColorStop(1, `rgba(${c},0)`);
    g.save();
    g.translate(x, y);
    g.scale(rx, ry);
    g.fillStyle = gr;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  for (const s of [-1, 1]) {
    smudge(gb, B(0.55 * s, 2.9), 0.55 * pb, 1.1 * pb, '40,32,24', 0.42);
    smudge(gb, B(0.58 * s, 4.7), 0.55 * pb, 1.1 * pb, '34,29,24', 0.34);
    smudge(gt, T(2.58 * s, 0.95), 0.12 * pt, 0.6 * pt, '66,60,50', 0.22);
    smudge(gt, T(3.64 * s, 2.1), 0.07 * pt, 0.6 * pt, '66,60,50', 0.2);
  }
  smudge(gs, S(4.0, -0.62), 1.6 * ps, 0.35 * ps, '36,30,24', 0.3);
  // (a plain field over the nose, for the parts whose own place in the side view is taken)
  gs.clearRect(...S(-8.9, 3.6), 13.7 * ps, 0.95 * ps);
  L.copySides();

  // the louvres beside the fin's foot: slits seen from the side and from above
  for (const [z0, z1, n, y0, y1] of LOUVRES) for (let i = 0; i < n; i++) {
    const z = z0 + ((z1 - z0) * (i + 0.5)) / n, both = n === 6 || (n === 4 && z0 > 2.2), slit = 'rgba(20,20,19,0.92)', w = 0.013;
    for (const [g, on] of [[L.gs, true], [L.gr, both]] as const) if (on) {
      g.fillStyle = slit;
      const [a, b] = S(z - w / 2, y1);
      g.fillRect(a, b, w * ps, (y1 - y0) * ps);
    }
    for (const s of both ? [-1, 1] : [-1]) {
      gt.fillStyle = slit;
      const top = n === 5 ? 0.225 : 0.115, end = n === 5 ? 0.275 : 0.275, [a, b] = T(s > 0 ? top : -end, z - w / 2);
      gt.fillRect(a, b, (end - top) * pt, w * pt);
    }
  }
  // the bare metal the auxiliary engine's exhaust has browned, along the port side of the spine behind its outlet
  {
    const burnt = (g: CanvasRenderingContext2D, a: P2, w: number, h: number, along: boolean, k: number) => {
      const gr = along ? g.createLinearGradient(a[0], 0, a[0] + w, 0) : g.createLinearGradient(0, a[1], 0, a[1] + h);
      gr.addColorStop(0, `rgba(150,143,136,${0.75 * k})`);
      gr.addColorStop(0.12, `rgba(104,88,78,${0.7 * k})`);
      gr.addColorStop(0.45, `rgba(112,97,88,${0.55 * k})`);
      gr.addColorStop(1, `rgba(116,106,99,${0.4 * k})`);
      g.fillStyle = gr;
      g.fillRect(a[0], a[1], w, h);
    };
    burnt(gs, S(2.86, 0.775), 1.64 * ps, 0.215 * ps, true, 1);
    burnt(gt, T(-0.29, 2.86), 0.215 * pt, 1.64 * pt, false, 1);
    line(gs, [S(4.5, 0.77), S(4.5, 0.54)], 0.01 * ps, 'rgba(12,15,18,0.45)');
    line(gt, [T(-0.29, 4.5), T(-0.08, 4.5)], 0.01 * pt, 'rgba(12,15,18,0.45)');
  }
  for (const g of [L.gs, L.gr]) {
    g.strokeStyle = 'rgba(168,166,158,0.5)';
    g.lineWidth = 0.014 * ps;
    g.beginPath();
    g.arc(...S(4.76, 0.6), 0.075 * ps, 0, Math.PI * 2);
    g.stroke();
  }

  // --- the markings
  const ink = 'rgba(56,53,49,0.66)', pale = 'rgba(190,188,181,0.7)';
  /** letters on both sides, read the right way round on each */
  const word = (t: string, z: number, y: number, h: number, w: number, c = ink) => L.sideDraw(z, y, (g, x, yy) => {
    g.save();
    g.translate(x, yy);
    g.font = `bold ${h * 1.38 * ps}px "Arial Narrow", Arial, sans-serif`;
    g.scale((w * ps) / g.measureText(t).width, 1);
    stencil(g, t, 0, h * 0.05 * ps, h * 1.38 * ps, c);
    g.restore();
  });
  const mark = (g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) => {
    if (blue) return lowVis(g, team, x, y, Math.min(rx, ry));
    g.save();
    g.translate(x, y);
    g.scale(rx, ry);
    g.restore();
    lowVis(g, team, x, y, Math.min(rx, ry) * 1.1);
  };
  // over and under both wings
  for (const s of [-1, 1]) {
    mark(gt, ...T(4.42 * s, 3.18), 0.235 * pt, 0.235 * pt);
    mark(gb, ...B(4.38 * s, 3.2), 0.245 * pb, 0.245 * pb);
  }
  shoulderMark(L, team);
  word("ARMEE DE L'AIR", 4.12, 0.95, 0.14, 1.46);
  word(blue ? '4-GE' : '30-GF', -4.02, -0.28, 0.185, blue ? 0.68 : 0.82);
  word(blue ? '142' : '118', 5.79, 2.62, 0.12, 0.25);
  word('RAFALE', 6.43, 2.69, 0.075, 0.35, 'rgba(178,177,171,0.6)');
  // the fin's badge, our own: two deltas climbing out of a gust, in a pale frame
  L.sideDraw(4.96, 1.735, (g, x, y) => {
    const p = (u: number, w: number): P2 => [x + u * ps, y - w * ps];
    g.fillStyle = 'rgba(150,152,150,0.35)';
    g.fillRect(...p(-0.17, 0.2), 0.34 * ps, 0.4 * ps);
    line(g, [p(-0.18, 0.205), p(0.18, 0.205), p(0.18, -0.205), p(-0.18, -0.205)], 0.012 * ps, pale, true);
    for (const [k, c] of [[0.055, blue ? '#41619a' : '#8f3530'], [-0.085, 'rgba(202,200,193,0.8)']] as const) {
      g.fillStyle = c;
      g.beginPath();
      [p(0, k + 0.12), p(0.115, k - 0.05), p(0, k - 0.012), p(-0.115, k - 0.05)].forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
      g.closePath();
      g.fill();
    }
    for (const w of [-0.155, -0.18]) line(g, [p(-0.12, w), p(0.12, w)], 0.008 * ps, pale);
  });

  // the danger triangles: under the canopy (the seat), and over the wing's root (the engine)
  const tri = (g: CanvasRenderingContext2D, q: [P2, P2, P2], w: number) => {
    const c: P2 = [(q[0][0] + q[1][0] + q[2][0]) / 3, (q[0][1] + q[1][1] + q[2][1]) / 3];
    for (const [k, col] of [[1, '#d9d7d0'], [w, '#ad3530']] as const) {
      g.fillStyle = col;
      g.beginPath();
      q.forEach((p, i) => { const r: P2 = [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]; if (i) g.lineTo(...r); else g.moveTo(...r); });
      g.closePath();
      g.fill();
    }
  };
  for (const g of [L.gs, L.gr]) {
    tri(g, [S(-4.165, 0.375), S(-3.945, 0.375), S(-4.055, 0.21)], 0.66);
    tri(g, [S(3.91, 0.35), S(4.11, 0.35), S(4.01, 0.21)], 0.6);
  }
  for (const s of [-1, 1]) {
    tri(gt, [T(0.755 * s, -4.165), T(0.82 * s, -3.945), T(0.85 * s, -4.055)], 0.66);
    tri(gt, [T(0.965 * s, 3.91), T(0.965 * s, 4.11), T(1.075 * s, 4.01)], 0.6);
  }

  // the rescue arrow under the canopy's tail, pointing back at the opening for the handle (built, with its frame, in rafaleDetails.ts)
  const arrow = (g: CanvasRenderingContext2D, M: (z: number, k: number) => P2, k: number) => {
    g.fillStyle = 'rgba(206,158,44,0.95)';
    g.beginPath();
    ([[-2.76, 0.02], [-2.44, 0.02], [-2.44, 0.034], [-2.325, 0], [-2.44, -0.034], [-2.44, -0.02], [-2.76, -0.02]] as P2[]).forEach(([z, u], i) => (i ? g.lineTo(...M(z, u * k)) : g.moveTo(...M(z, u * k))));
    g.closePath();
    g.fill();
  };
  arrow(L.gs, (z, k) => S(z, 0.703 + k), 1);
  arrow(L.gr, (z, k) => S(z, 0.703 + k), 1);
  L.sideDraw(-2.6, 0.703, (g, x, y) => smallText(g, 'SAUVETAGE', x, y, 0.036 * ps, 'rgba(40,36,28,0.9)'));
  for (const g of [L.gs, L.gr]) {
    g.fillStyle = 'rgba(44,43,39,0.85)';
    g.fillRect(...S(-2.3, 0.735), 0.19 * ps, 0.06 * ps);
  }
  L.sideDraw(-2.198, 0.7, (g, x, y) => smallText(g, 'TIRER', x, y, 0.034 * ps, 'rgba(204,158,46,0.95)'));
  // two pale marks on each canard's root
  for (const s of [-1, 1]) for (const z of [-2.335, -2.24]) {
    const p = T((1.25 + CANARD_FIELD) * s, z);
    for (const [r, c] of [[0.034, 'rgba(206,205,198,0.85)'], [0.012, 'rgba(84,82,77,0.9)']] as const) { gt.fillStyle = c; gt.beginPath(); gt.arc(...p, r * pt, 0, Math.PI * 2); gt.fill(); }
  }
  return L;
}
