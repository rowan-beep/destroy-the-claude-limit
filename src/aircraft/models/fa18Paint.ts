// The Super Hornet's paint: two close greys, and drawn on them its panel lines, rivets, doors, vents, walkways and words. Everything is
// listed in metres (body frame). Where it lies was read off straight-on views of War Thunder's F/A-18E Block 2 (none of its textures
// are used; its squadron's artwork is left out) and off photographs of real jets (US Navy, Wikimedia Commons).
// GUESS: every place is good to about 2 cm on the model's views, the words to about 5 cm.

import { P2, Livery, line, stencil, weather, prng } from './kit';
import { type Detail16, paintDetails16, paintText16 } from './f16Details';
import { smallText } from './f15exDetails';
import { lowVis } from './f16';

const WORDS18 = ['NO STEP', 'NO PUSH'];
const TEXT18: readonly (readonly [string, number, number, number])[] = [
  ['DANGER', 6.2, -0.3, 0.045],
  ['ARRESTING HOOK', 6.2, -0.352, 0.036],
  ['GROUND HERE', 2.62, -0.36, 0.03],
  ['NO STEP', -6.35, 0.6, 0.036],
];

/** a rectangle's corners, and one with round corners (closed) */
const box = (a0: number, b0: number, a1: number, b1: number): number[] => [a0, b0, a1, b0, a1, b1, a0, b1];
const round = (a0: number, b0: number, a1: number, b1: number, r: number): number[] => {
  const o: number[] = [];
  for (const [ca, cb, q] of [[a1 - r, b1 - r, 0], [a0 + r, b1 - r, 1], [a0 + r, b0 + r, 2], [a1 - r, b0 + r, 3]]) for (let i = 0; i <= 5; i++) { const t = ((q + i / 5) * Math.PI) / 2; o.push(ca + Math.cos(t) * r, cb + Math.sin(t) * r); }
  return [...o, o[0], o[1]];
};
const oval = (a: number, b: number, ra: number, rb: number, turn = 0, n = 28): number[] => Array.from({ length: n + 1 }, (_, i) => {
  const t = (i / n) * Math.PI * 2, x = Math.cos(t) * ra, y = Math.sin(t) * rb;
  return [a + x * Math.cos(turn) - y * Math.sin(turn), b + x * Math.sin(turn) + y * Math.cos(turn)];
}).flat();
/** a saw-toothed joint from (a, b0) to (a, b1) */
const saw = (a: number, b0: number, b1: number, n: number, d: number): number[] => Array.from({ length: n + 1 }, (_, i) => [a + (i % 2 ? d : -d), b0 + ((b1 - b0) * i) / n]).flat();

const lefHinge = (x: number) => (x < 4.625 ? 0.77 + (x - 1.89) * 0.359 : 1.74 + (x - 4.625) * 0.403);
const flapHinge = (x: number) => 2.95 + (x - 1.3) * 0.133;

/** both faces of the wing: hinges, spars, ribs, the fold */
function wingLines(): Detail16[] {
  const d: Detail16[] = [], F = [0.26];
  for (const c of ['T', 'B']) {
    for (const [a, b] of [[1.9, 4.6], [4.66, 6.15]]) {
      d.push([c, 0, 'L', [a, lefHinge(a), b, lefHinge(b)]], [c, 0, 'R', [a, lefHinge(a) + 0.05, b, lefHinge(b) + 0.05]], [c, 0, 'R', [a, lefHinge(a) - 0.05, b, lefHinge(b) - 0.05]]);
      d.push([c, 0, 'L', [a, lefHinge(a) + 0.42, b, lefHinge(b) + 0.36], F], [c, 0, 'R', [a, lefHinge(a) + 0.45, b, lefHinge(b) + 0.39]]);
      d.push([c, 0, 'L', [a, flapHinge(a) - 0.14, b, flapHinge(b) - 0.14], F], [c, 0, 'R', [a, flapHinge(a) - 0.045, b, flapHinge(b) - 0.045]], [c, 0, 'R', [a, flapHinge(a) - 0.19, b, flapHinge(b) - 0.19]]);
      d.push([c, 0, 'R', [a, flapHinge(a) + 0.05, b, flapHinge(b) + 0.05]]);
    }
    d.push([c, 0, 'L', [1.95, lefHinge(1.95) + 1.0, 4.6, lefHinge(4.6) + 0.72], F]);
    d.push([c, 0, 'L', [1.27, flapHinge(1.27), 6.33, flapHinge(6.33)]]);
    for (const x of [2.35, 2.95, 3.5, 4.08, 5.32, 5.9]) d.push([c, 0, 'L', [x, lefHinge(x) + 0.02, x, flapHinge(x) - 0.14], [0.2]], [c, 0, 'R', [x + 0.04, lefHinge(x) + 0.08, x + 0.04, flapHinge(x) - 0.18]]);
    for (const x of [2.4, 3.43]) d.push([c, 0, 'L', [x, flapHinge(x) + 0.02, x, 4.22], F]);
    d.push([c, 0, 'L', [4.392, 3.36, 4.392, 4.2]], [c, 0, 'L', [1.4, 4.24, 6.3, 4.04], [0.16]]);
    // the fold: a joint right across, a second seam and its rivets either side
    d.push([c, 0, 'L', [4.625, 1.27, 4.625, 3.38], [0.75]], [c, 0, 'L', [4.86, 1.5, 4.86, 3.36], F], [c, 0, 'R', [4.58, 1.8, 4.58, 3.3]], [c, 0, 'R', [4.9, 1.95, 4.9, 3.3]]);
    // the tailplanes
    d.push([c, 0, 'L', [1.25, 5.62, 3.05, 7.45], F], [c, 0, 'R', [1.25, 5.68, 3.05, 7.51]], [c, 0, 'L', [1.25, 7.55, 3.0, 8.42], F], [c, 0, 'R', [1.25, 7.5, 3.0, 8.37]]);
    d.push([c, 0, 'L', [3.1, 7.3, 3.1, 8.95], F], [c, 0, 'L', [1.96, 6.35, 1.96, 7.9], [0.2]], [c, 0, 'L', [2.52, 6.95, 2.52, 8.2], [0.2]], [c, 0, 'C', [1.62, 7.02], [0.11]]);
  }
  return d;
}

// prettier-ignore
const DETAILS18: readonly Detail16[] = [
  ...wingLines(),
  // --- the sides: the radome's joint, the frames, a riveted seam low down
  ['S', 0, 'L', [-7.62, -0.5, -7.62, 0.6], [0.7]],
  ['S', 0, 'R', [-7.57, -0.45, -7.57, 0.5]],
  ['S', 0, 'L', [-7.6, -0.285, -5.6, -0.285]],
  ['S', 0, 'R', [-7.55, -0.255, -5.62, -0.255]],
  ['S', 0, 'L', [-5.6, -0.47, -5.6, 0.74], [0.6]],
  ['S', 0, 'R', [-5.645, -0.45, -5.645, 0.7]],
  ['S', 0, 'L', [-4.86, -0.47, -4.86, 0.62], [0.6]],
  ['S', 0, 'R', [-4.815, -0.4, -4.815, 0.55]],
  ['S', 0, 'L', [-5.6, -0.285, -4.86, -0.285], [0.3]],
  ['S', 0, 'Q', box(-6.04, -0.07, -5.67, 0.343)],
  ['S', 0, 'L', round(-7.255, -0.155, -6.985, 0.1, 0.06), [0.55]],
  // (the plate round the airflow cone)
  ['S', 0, 'L', [-6.87, -0.05, -6.67, 0.093, -6.47, -0.05, -6.67, -0.193, -6.87, -0.05], [0.6]],
  ['S', 0, 'L', oval(-6.67, -0.05, 0.05, 0.05), [0.35]],
  ['S', 0, 'O', [-5.44, 0.0], [0.045]],
  ['S', 0, 'O', [-5.15, 0.0], [0.045]],
  ['S', 0, 'L', round(-5.37, -0.05, -5.22, 0.08, 0.02), [0.4]],
  // the dark square windows of the antennas round the chin
  ['S', 0, 'S', box(-6.235, -0.42, -5.975, -0.345)],
  ['S', 0, 'S', box(-5.925, -0.42, -5.69, -0.345)],
  // the long doors behind the insignia, their latches, a small panel, the frames ahead of the intake
  ['S', 0, 'L', [-4.86, 0.285, -3.54, 0.285], [0.35]],
  ['S', 0, 'R', [-4.8, 0.255, -3.6, 0.255]],
  ['S', 0, 'L', round(-3.77, 0.155, -3.6, 0.325, 0.03), [0.45]],
  ['S', 0, 'O', [-3.685, 0.24], [0.04]],
  ['S', 0, 'L', [-3.54, -0.47, -3.54, 0.42], [0.6]],
  ['S', 0, 'Q', box(-3.5, -0.266, -1.77, 0.275)],
  ['S', 0, 'Q', box(-1.71, -0.266, -1.13, 0.275)],
  ['S', 0, 'L', round(-1.5, -0.355, -1.2, -0.26, 0.03), [0.55]],
  ['S', 0, 'L', [-4.86, -0.285, -1.04, -0.285], [0.3]],
  ['S', 0, 'R', [-4.8, -0.315, -1.08, -0.315]],
  ['S', 0, 'L', [-1.04, -0.47, -1.04, 0.42], [0.6]],
  ...[-4.75, -3.42, -3.05, -2.65, -2.25, -1.85, -1.66, -1.2].map((z): Detail16 => ['S', 0, 'S', oval(z, -0.225, 0.011, 0.011, 0, 8)]),
  // under the canopy's sill
  ['S', 0, 'R', [-5.5, 0.66, -4.9, 0.72, -3.6, 0.79, -2.7, 0.86]],
  // the spine: its frames and the seam along its foot
  ['S', 0, 'L', [-2.41, 0.78, -2.41, 1.2], [0.45]],
  ['S', 0, 'L', [-1.13, 0.7, -1.13, 1.17], [0.55]],
  ['S', 0, 'R', [-1.085, 0.72, -1.085, 1.12]],
  ['S', 0, 'L', [1.19, 0.72, 1.19, 1.08], [0.45]],
  ['S', 0, 'L', [2.75, 0.72, 2.75, 1.0], [0.4]],
  ['S', 0, 'R', [-2.4, 1.0, 2.7, 0.88]],
  ['S', 0, 'L', round(-2.98, 0.82, -2.76, 0.93, 0.04), [0.5]],
  // the nacelle: a riveted seam that follows the lip, the frame behind it, the small doors above the wheel bay
  ['S', 0, 'L', [-0.52, 0.2, 0.42, -0.69], [0.5]],
  ['S', 0, 'R', [-0.485, 0.2, 0.455, -0.69]],
  ['S', 0, 'L', [0.8, -0.74, 0.8, 0.22], [0.6]],
  ['S', 0, 'R', [0.845, -0.6, 0.845, 0.18]],
  ['S', 0, 'L', [0.8, -0.35, 1.9, -0.3, 2.91, -0.27], [0.32]],
  ['S', 0, 'R', [0.84, -0.385, 1.85, -0.335]],
  ['S', 0, 'L', round(2.265, -0.135, 2.44, 0.105, 0.05), [0.6]],
  ['S', 0, 'L', round(2.645, -0.1, 2.82, 0.13, 0.05), [0.6]],
  ['S', 0, 'L', [2.91, -0.75, 2.91, 0.4], [0.6]],
  ['S', 0, 'R', [2.955, -0.6, 2.955, 0.35]],
  ['S', 0, 'C', [3.48, -0.245], [0.055]],
  ['S', 0, 'L', round(3.42, -0.305, 3.54, -0.185, 0.02), [0.4]],
  // behind the wing: the saw-toothed joint, the seam at the tailplane's height, one slanting down and back
  ['S', 0, 'L', saw(4.25, -0.7, -0.1, 11, 0.045), [0.6]],
  ['S', 0, 'R', [4.36, -0.66, 4.36, -0.16]],
  ['S', 0, 'L', [4.25, -0.124, 7.25, -0.124], [0.4]],
  ['S', 0, 'R', [4.3, -0.155, 7.2, -0.155]],
  ['S', 0, 'L', [5.06, -0.13, 5.2, -0.24, 5.42, -0.52, 5.62, -0.61], [0.5]],
  ['S', 0, 'R', [5.1, -0.12, 5.24, -0.23, 5.46, -0.5]],
  ['S', 0, 'Q', box(5.86, -0.37, 6.0, -0.27)],
  ['S', 0, 'L', [6.42, -0.5, 6.42, 0.56], [0.45]],
  ['S', 0, 'L', [6.78, -0.45, 6.78, 0.54], [0.35]],
  ['S', 0, 'R', [6.82, -0.4, 6.82, 0.5]],
  // the fins: their root's joint, lines that run up with the leading edge, the rudder's hinge, the panel over the rudder
  ['S', 0, 'L', [3.35, 0.79, 4.6, 0.76, 5.72, 0.7], [0.5]],
  ['S', 0, 'R', [3.55, 0.83, 5.7, 0.745]],
  ['S', 0, 'L', [3.93, 0.9, 5.86, 2.96], [0.5]],
  ['S', 0, 'R', [3.98, 0.9, 5.91, 2.96]],
  ['S', 0, 'L', [4.45, 1.1, 5.32, 2.05], [0.22]],
  ['S', 0, 'L', [4.95, 0.95, 5.3, 1.35], [0.22]],
  ['S', 0, 'L', [5.02, 1.75, 5.75, 2.5], [0.22]],
  ['S', 0, 'L', [5.77, 0.72, 6.33, 2.38], [0.8]],
  ['S', 0, 'R', [5.71, 0.75, 6.27, 2.4]],
  ['S', 0, 'R', [5.84, 0.72, 6.39, 2.34]],
  ['S', 0, 'L', [6.33, 2.38, 6.79, 2.38], [0.8]],
  ['S', 0, 'L', round(6.03, 2.425, 6.8, 2.495, 0.034), [0.45]],
  ['S', 0, 'L', [5.3, 2.51, 6.82, 2.51], [0.45]],
  ['S', 0, 'L', [5.52, 2.79, 6.87, 2.79], [0.45]],
  ['S', 0, 'A', box(5.68, 2.415, 5.82, 2.49), [0.75]],
  // (the frame round the glowing strip)
  ['S', 0, 'L', [5.295, 1.235, 5.375, 1.195, 5.885, 2.06, 5.805, 2.1, 5.295, 1.235], [0.35]],
  ['S', 0, 'L', [4.3, 0.2, 5.34, 0.2, 5.34, 0.28, 4.3, 0.28, 4.3, 0.2], [0.3]],

  // --- from above: the nose
  ['T', 0, 'L', [0, -7.62, 0.45, -7.62], [0.6]],
  ['T', 0, 'R', [0.02, -7.57, 0.4, -7.57]],
  ['T', 0, 'D', [0.215, -7.52], [0.17, 0.36, 0.8]],
  ['T', 1, 'D', [0, -7.52], [0.1, 0.3, 0.42]],
  ['T', 0, 'L', [0.27, -7.5, 0.3, -5.75], [0.25]],
  ['T', 0, 'Q', box(0.05, -7.4, 0.24, -7.05)],
  ['T', 1, 'Q', box(0.03, -6.5, 0.18, -6.3)],
  ['T', -1, 'Q', box(0.03, -6.46, 0.2, -6.25)],
  ['T', 0, 'L', [0, -6.17, 0.13, -6.11, 0.23, -5.95, 0.32, -5.6], [0.4]],
  // the walkways on the extensions, dark and rough
  ['T', 0, 'A', [0.5, -4.55, 0.71, -4.5, 1.0, -3.7, 1.137, -3.17, 0.55, -3.41], [0.62]],
  // the extensions: the joint beside the spine, seams and a frame across, the light's panel, a dark vent
  ['T', 0, 'R', [0.56, -3.35, 0.62, -2.2, 0.66, -0.9, 0.66, 0.6]],
  ['T', 0, 'L', [1.137, -3.17, 1.27, -1.157], [0.45]],
  ['T', 0, 'R', [1.18, -3.1, 1.31, -1.2]],
  ['T', 0, 'L', [0.56, -2.72, 1.18, -2.2, 1.6, -2.05], [0.4]],
  ['T', 0, 'L', [1.18, -2.2, 1.33, -1.75, 1.7, -1.7], [0.3]],
  ['T', 0, 'L', [0.6, -1.157, 1.76, -1.157], [0.55]],
  ['T', 0, 'R', [0.64, -1.115, 1.7, -1.115]],
  ['T', 0, 'L', round(1.24, -1.665, 1.52, -1.495, 0.02), [0.5]],
  ['T', 0, 'S', box(0.905, -1.5, 0.995, -1.365)],
  ['T', 0, 'S', box(0.905, -1.345, 0.995, -1.21)],
  // the speedbrake's edges, its rivets, the chevron behind it
  ['T', 0, 'L', [0.781, -0.344, 1.315, -0.688, 1.315, -0.15, 0.781, 0.194, 0.781, -0.344], [0.75]],
  ...[0, 1, 2, 3].map((i): Detail16 => ['T', 0, 'R', [0.9, -0.3 + i * 0.09, 1.12, -0.44 + i * 0.09]]),
  ['T', 0, 'L', [0.781, 0.194, 0.863, 0.246], [0.6]],
  ['T', 0, 'R', [0.76, -1.05, 0.76, 0.5]],
  ['T', 0, 'L', [1.37, -1.1, 1.37, 0.4], [0.3]],
  ['T', 0, 'L', [1.4, -0.2, 1.72, -0.38, 1.72, 0.3], [0.25]],
  ['T', 0, 'L', round(1.31, 0.62, 1.52, 0.86, 0.05), [0.5]],
  // the spine
  ['T', 0, 'L', [0, -2.41, 0.46, -2.41], [0.45]],
  ['T', 0, 'L', [0, -1.13, 0.55, -1.13], [0.55]],
  ['T', 0, 'R', [0, -1.085, 0.55, -1.085]],
  ['T', 0, 'L', [0, 1.19, 0.45, 1.19], [0.45]],
  ['T', 0, 'L', [0, 2.75, 0.35, 2.75], [0.4]],
  ['T', 1, 'L', round(-0.15, -0.79, 0.15, -0.42, 0.1), [0.45]],
  ['T', 1, 'L', oval(0, -0.6, 0.06, 0.1), [0.5]],
  ['T', 1, 'L', oval(0, 0.54, 0.08, 0.1, 0, 6), [0.5]],
  // the wing's upper face: the fold's shallow slot, the round and oval covers
  ['T', 0, 'A', box(4.735, 1.92, 4.805, 3.12), [0.2]],
  ['T', 0, 'L', [4.735, 1.92, 4.735, 3.12, 4.805, 3.12, 4.805, 1.92, 4.735, 1.92], [0.5]],
  ['T', 0, 'L', oval(5.67, 3.2, 0.19, 0.15), [0.6]],
  ['T', 0, 'L', oval(5.67, 3.2, 0.15, 0.11), [0.35]],
  ['T', 0, 'L', oval(5.14, 3.07, 0.225, 0.18), [0.6]],
  ['T', 0, 'L', oval(5.14, 3.07, 0.185, 0.14), [0.35]],
  ['T', 0, 'L', oval(3.8, 1.98, 0.32, 0.16, 0.3), [0.6]],
  ['T', 0, 'L', oval(3.8, 1.98, 0.28, 0.12, 0.3), [0.35]],
  ['T', 0, 'C', [3.2, 1.74], [0.07]],
  ['T', 0, 'C', [4.35, 2.42], [0.07]],
  ['T', 0, 'C', [1.95, 2.53], [0.11]],
  ['T', 0, 'L', [4.6, 2.72, 3.34, 2.58, 3.34, 2.9], [0.5]],
  ['T', 0, 'R', [4.55, 2.76, 3.38, 2.62]],
  ['T', 0, 'N', [2.9, 3.62], [0]],
  ['T', 0, 'N', [5.4, 3.78], [0]],
  ['T', 0, 'N', [2.75, 0.86], [20]],
  // the deck between the fins: the louvres' frame, the engine's doors, the frames round the tail, the two dark diamonds
  ['T', 0, 'L', round(0.215, 4.23, 0.79, 4.95, 0.05), [0.55]],
  ['T', 0, 'R', [0.235, 4.27, 0.235, 4.91, 0.77, 4.91, 0.77, 4.27, 0.235, 4.27]],
  ['T', 0, 'D', [0.5, 5.02], [0.26, 0.2, 0.35]],
  ['T', 0, 'L', [0.2, 3.4, 1.0, 3.4], [0.4]],
  ['T', 0, 'R', [0.22, 3.45, 0.98, 3.45]],
  ['T', 0, 'Q', box(0.31, 5.23, 0.68, 5.63)],
  ['T', 0, 'Q', box(0.375, 5.94, 0.62, 6.3)],
  ['T', 0, 'R', [0.4, 6.02, 0.6, 6.02, 0.6, 6.22, 0.4, 6.22, 0.4, 6.02]],
  ['T', 0, 'L', [0.08, 5.78, 1.05, 5.78], [0.4]],
  ['T', 0, 'L', [0.05, 6.5, 1.06, 6.5], [0.5]],
  ['T', 0, 'L', [0.05, 6.78, 1.03, 6.78], [0.5]],
  ['T', 0, 'R', [0.08, 6.82, 1.0, 6.82]],
  ['T', 0, 'A', [0.35, 7.12, 0.51, 7.03, 0.67, 7.12, 0.51, 7.21], [0.6]],

  // --- from below: the nose, its dark windows, the wheel's doors
  ['B', 0, 'L', [0, -7.62, 0.45, -7.62], [0.6]],
  ['B', 1, 'L', oval(0, -7.41, 0.13, 0.13, 0, 6), [0.45]],
  ['B', 0, 'L', [0, -5.64, 0.5, -5.64], [0.55]],
  ['B', 0, 'R', [0.02, -5.67, 0.46, -5.67]],
  ['B', 1, 'S', box(-0.225, -5.925, 0.225, -5.69)],
  ['B', 0, 'S', box(0.245, -5.925, 0.38, -5.69)],
  ['B', 0, 'S', box(0.245, -6.235, 0.38, -5.975)],
  ['B', 0, 'S', box(0.045, -6.425, 0.165, -6.32)],
  ['B', 0, 'L', [0, -4.87, 0.5, -4.87], [0.5]],
  ['B', 0, 'L', [0.2, -3.54, 0.5, -3.54], [0.5]],
  ['B', 0, 'R', [0.25, -4.8, 0.25, -2.2]],
  ['B', 0, 'L', [0, -1.81, 0.52, -1.81], [0.55]],
  ['B', 0, 'L', [0, -1.08, 0.55, -1.08], [0.55]],
  ['B', 0, 'R', [0.02, -1.77, 0.5, -1.77]],
  ['B', 0, 'S', [0.055, -1.8, 0.155, -1.8, 0.175, -1.58, 0.04, -1.58]],
  ['B', 0, 'L', round(0.38, -2.4, 0.48, -1.95, 0.03), [0.45]],
  // the extensions' undersides
  ['B', 0, 'S', [0.62, -1.78, 0.76, -1.72, 0.76, -1.55, 0.62, -1.61]],
  ['B', 0, 'S', [0.79, -1.71, 0.93, -1.65, 0.93, -1.48, 0.79, -1.54]],
  ['B', 0, 'L', [0.62, -2.6, 1.5, -1.9], [0.35]],
  ['B', 0, 'L', [0.62, -1.157, 1.72, -1.157], [0.4]],
  ['B', 0, 'R', [0.66, -1.12, 1.68, -1.12]],
  // the nacelles: a door, two grilles side by side, the frames, the exhausts, the diamonds
  ['B', 0, 'Q', box(0.44, 0.3, 0.72, 0.68)],
  ['B', 0, 'G', [0.47, 0.9, 0.74, 1.1], [7, 5]],
  ['B', 0, 'G', [0.775, 0.9, 1.035, 1.1], [7, 5]],
  ['B', 0, 'L', [0.36, 0.76, 1.03, 0.76], [0.5]],
  ['B', 0, 'R', [0.4, 0.8, 1.0, 0.8]],
  ['B', -1, 'S', round(0.23, 3.64, 0.36, 3.79, 0.02)],
  ['B', 1, 'S', round(0.86, 3.64, 0.99, 3.79, 0.02)],
  ['B', 0, 'L', saw(4.22, 0.2, 1.05, 12, 0.04).map((_, i, a) => a[i ^ 1]), [0.5]],
  ['B', 0, 'L', [0.2, 5.1, 1.05, 5.1], [0.4]],
  ['B', 0, 'R', [0.24, 5.15, 1.0, 5.15]],
  ['B', 0, 'L', [0.2, 5.9, 1.0, 5.9], [0.45]],
  ['B', 0, 'Q', box(0.4, 5.25, 0.75, 5.75)],
  ['B', 0, 'L', [0.2, 6.78, 0.98, 6.78], [0.5]],
  ['B', 0, 'A', [0.375, 7.12, 0.535, 7.03, 0.695, 7.12, 0.535, 7.21], [0.6]],
  // the channel between them: dark grilles and the hatch ahead of the hook
  ['B', 1, 'S', box(-0.12, 2.98, 0.12, 3.24)],
  ['B', 0, 'S', [0.02, 3.36, 0.1, 3.36, 0.13, 3.48, 0.05, 3.48]],
  ['B', 1, 'S', [-0.1, 3.93, 0.1, 3.93, 0.13, 4.15, -0.13, 4.15]],
  // the wing's underside: round covers
  ['B', 0, 'C', [2.3, 2.1], [0.07]],
  ['B', 0, 'C', [2.75, 1.75], [0.07]],
  ['B', 0, 'C', [3.3, 2.4], [0.07]],
  ['B', 0, 'C', [2.3, 2.75], [0.06]],
  ['B', 0, 'L', oval(5.2, 2.2, 0.18, 0.13), [0.5]],
  ['B', 0, 'L', oval(5.7, 2.9, 0.16, 0.12), [0.5]],
];

/** the paint of one side's jets */
export function livery18(team: string): Livery {
  const L = new Livery({ half: 10.0, z0: -10.0, len: 20, y0: -2.2, height: 5.6 }, 3072, 2048, 3072); // (fine enough for the rivets)
  const { gt, gb, gs, pt, pb, ps } = L, rnd = prng(18);
  const T = (x: number, z: number) => L.T(x, z), B = (x: number, z: number) => L.B(x, z), S = (z: number, y: number) => L.S(z, y);
  // the radome: a slightly different grey
  gt.fillStyle = gb.fillStyle = gs.fillStyle = 'rgba(128,134,137,0.22)';
  gt.fillRect(...T(-0.6, -9.4), 1.2 * pt, 1.78 * pt);
  gb.fillRect(...B(0.6, -9.4), 1.2 * pb, 1.78 * pb);
  gs.fillRect(...S(-9.4, 0.7), 1.78 * ps, 1.4 * ps);
  // (no colour bleeds in from under the wing's edge)
  paintDetails16(L, DETAILS18, WORDS18);

  // the walkways' pale hatched boxes, where a boot goes first
  for (const s of [-1, 1]) {
    const c: P2 = [0.76, -3.61], a = 0.6, at = (u: number, w: number): P2 => T(s * (c[0] + u * Math.cos(a) - w * Math.sin(a)), c[1] + u * Math.sin(a) + w * Math.cos(a));
    const pale = 'rgba(176,178,174,0.75)';
    line(gt, [at(-0.17, -0.075), at(0.17, -0.075), at(0.17, 0.075), at(-0.17, 0.075)], 0.012 * pt, pale, true);
    for (let k = 0; k < 5; k++) line(gt, [at(-0.15 + k * 0.06, 0.06), at(-0.09 + k * 0.06, -0.06)], 0.012 * pt, pale);
  }

  // the shallow recess behind the intake's lip: in shadow under its slanting front edge, running out to nothing behind
  {
    const p: P2[] = [S(0.02, 0.04), S(0.62, 0.04), S(0.62, -0.327), S(0.215, -0.327)], g = gs.createLinearGradient(...S(0.12, -0.147), ...S(0.33, -0.036));
    g.addColorStop(0, 'rgba(20,20,19,0.85)');
    g.addColorStop(0.3, 'rgba(24,24,23,0.5)');
    g.addColorStop(1, 'rgba(30,30,29,0)');
    gs.fillStyle = g;
    gs.beginPath();
    p.forEach((q, i) => (i ? gs.lineTo(...q) : gs.moveTo(...q)));
    gs.closePath();
    gs.fill();
    line(gs, [S(0.02, 0.04), S(0.215, -0.327)], 0.012 * ps, 'rgba(196,197,193,0.8)');
    line(gs, [S(0.215, -0.327), S(0.4, -0.327)], 0.01 * ps, 'rgba(190,191,187,0.5)');
  }

  weather(gt, L.top.width, L.top.height, rnd, 0.95, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 0.8, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.85, [1, 0.1]);
  // soot and heat toward the nozzles
  for (const [g, M, s] of [[gt, T, pt], [gb, B, pb]] as const) for (const sx of [-1, 1]) {
    const [x, y] = M(0.5 * sx, 7.5), gr = g.createLinearGradient(x, y - 1.5 * s, x, y);
    gr.addColorStop(0, 'rgba(40,36,30,0)');
    gr.addColorStop(1, 'rgba(40,36,30,0.32)');
    g.fillStyle = gr;
    g.fillRect(x - 0.5 * s, y - 1.5 * s, s, 1.5 * s);
  }
  // the metal skin round the nozzles: a ring of narrow dark tiles
  const hot = 'rgba(67,64,61,0.97)';
  gt.fillStyle = gb.fillStyle = gs.fillStyle = hot;
  // (the fairing between the two stays grey)
  for (const x of [-0.99, 0.07]) gt.fillRect(...T(x, 7.32), 0.92 * pt, 0.32 * pt);
  for (const x of [0.99, -0.2]) gb.fillRect(...B(x, 7.32), 0.79 * pb, 0.32 * pb);
  gs.fillRect(...S(7.32, 0.62), 0.32 * ps, 1.05 * ps);
  // (the joints between the tiles, each drawn in the view that sees it square on)
  for (let k = 0; k < 36; k++) {
    const a = ((k + 0.5) / 36) * Math.PI * 2, c = Math.cos(a), h = Math.sin(a), joint = 'rgba(30,28,26,0.8)';
    const y0 = 0.0995 + 0.51 * h, y1 = 0.0995 + 0.455 * h;
    if (c > 0.6) line(gs, [S(7.34, y0), S(7.6, y1)], 0.012 * ps, joint);
    if (Math.abs(h) > 0.6) for (const sx of [-1, 1]) {
      const M = h > 0 ? T : B;
      line(h > 0 ? gt : gb, [M((0.4765 + 0.51 * c) * sx, 7.34), M((0.4765 + 0.455 * c) * sx, 7.6)], 0.012 * (h > 0 ? pt : pb), joint);
    }
  }
  // (rust-brown streaks behind the wing's covers, as on jets that live at sea)
  for (const [x, z, n] of [[3.6, 2.1, 0.7], [2.9, 1.9, 0.5], [1.95, 2.65, 0.4]] as const) for (const sx of [-1, 1]) {
    // (soft on every side: a round smudge drawn out along the airflow)
    const [a, b] = T(x * sx, z), gr = gt.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, 'rgba(92,74,54,0.2)');
    gr.addColorStop(1, 'rgba(92,74,54,0)');
    gt.save();
    gt.translate(a, b + n * 0.4 * pt);
    gt.scale(0.07 * pt, n * 0.5 * pt);
    gt.fillStyle = gr;
    gt.fillRect(-1, -1, 2, 2);
    gt.restore();
  }
  // (a plain field over the nose, for what the side view hides behind the intakes)
  gs.clearRect(...S(-9.9, 3.35), 1.75 * ps, 1.2 * ps);
  L.copySides();
  paintText16(L, TEXT18);

  // --- the markings: low-visibility greys (warm, so the paint shader keeps them flat), and the side's colour across the fins' tops
  const ink = 'rgba(58,55,50,0.85)', blue = team === 'blue', num = blue ? '201' : '312';
  const star = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => lowVis(g, team, x, y, r);
  /** letters on both sides, read the right way round on each, leaning with the fin where asked */
  const word = (t: string, z: number, y: number, h: number, c = ink) => L.sideDraw(z, y, (g, x, yy) => stencil(g, t, x, yy + h * 0.36 * ps, h * ps, c));
  for (const g of [L.gs, L.gr]) {
    g.fillStyle = blue ? '#34508a' : '#8a2d29';
    g.beginPath();
    ([[5.2, 2.51], [6.9, 2.51], [6.9, 2.79], [5.4, 2.79]] as P2[]).forEach(([z, y], i) => (i ? g.lineTo(...S(z, y)) : g.moveTo(...S(z, y))));
    g.closePath();
    g.fill();
  }
  word(blue ? 'S' : 'C', 5.945, 1.87, 0.36); // (between the glowing strip and the rudder's hinge)
  word(blue ? 'K' : 'P', 5.76, 1.38, 0.36);
  word(num, 6.28, 2.885, 0.17);
  word(num, -6.45, 0.4, 0.27);
  word('NAVY', 4.83, 0.03, 0.31);
  for (const [t, y] of [['F/A-18E', -0.215], [num, -0.445]] as const) L.sideDraw(5.95, y, (g, x, yy) => smallText(g, t, x, yy, 0.08 * ps, ink));
  word(blue ? 'SKYE STRIKE' : 'CAPRI STRIKE', -0.35, 0.84, 0.17);
  L.sideDraw(-4.47, 0.05, (g, x, y) => star(g, x, y, 0.2 * ps));
  // on the wings: the insignia over the left and under the right one, the number on the flaps
  star(gt, ...T(-5.72, 2.72), 0.27 * pt);
  star(gb, ...B(5.5, 2.45), 0.27 * pb);
  for (const s of [-1, 1]) stencil(gt, num, ...T(3.93 * s, 4.03), 0.27 * pt, ink);

  // the intakes' warning: a long chevron on each nacelle with its words along it (a photograph of a jet on a carrier's deck has it in
  // grey; War Thunder's model in red and yellow)
  // (what points somewhere is drawn on both sides as it lies on the jet; only its words are turned to read the right way)
  const shape = (pts: P2[], how: (g: CanvasRenderingContext2D) => void) => {
    for (const g of [L.gs, L.gr]) {
      g.beginPath();
      pts.forEach(([z, y], i) => (i ? g.lineTo(...S(z, y)) : g.moveTo(...S(z, y))));
      g.closePath();
      how(g);
    }
  };
  const bar = (g: CanvasRenderingContext2D) => {
    g.fillStyle = 'rgba(92,89,83,0.72)';
    g.fill();
  };
  shape([[-0.42, 0.185], [1.3, -0.285], [1.0, -0.285], [-0.34, 0.09]], bar);
  shape([[1.3, -0.285], [0.28, -0.56], [0.2, -0.485], [1.0, -0.285]], bar);
  const words = (t: string, z: number, y: number, a: number) => {
    for (const [g, s] of [[L.gs, 1], [L.gr, -1]] as const) {
      const [x, yy] = S(z, y);
      g.save();
      g.translate(x, yy);
      g.scale(s, 1);
      smallText(g, t, 0, 0, 0.06 * ps, 'rgba(188,186,180,0.85)', a * s);
      g.restore();
    }
  };
  words('DANGER', -0.12, 0.058, 0.27);
  words('JET INTAKE', 0.52, -0.112, 0.27);
  words('DANGER', 0.55, -0.436, -0.258);

  // under the canopy: the rescue arrow, and the ejection seat's triangle
  shape([[-5.46, 0.61], [-5.04, 0.61], [-5.04, 0.64], [-4.92, 0.56], [-5.04, 0.48], [-5.04, 0.51], [-5.46, 0.51]], (g) => {
    g.strokeStyle = 'rgba(186,188,184,0.6)';
    g.lineWidth = 0.01 * ps;
    g.stroke();
  });
  L.sideDraw(-5.25, 0.56, (g, x, y) => smallText(g, 'RESCUE', x, y, 0.066 * ps, 'rgba(186,188,184,0.75)'));
  L.sideDraw(-4.6, 0.72, (g, x, y) => {
    g.fillStyle = 'rgba(178,180,176,0.42)';
    g.beginPath();
    g.moveTo(x, y + 0.08 * ps);
    g.lineTo(x + 0.08 * ps, y - 0.06 * ps);
    g.lineTo(x - 0.08 * ps, y - 0.06 * ps);
    g.closePath();
    g.fill();
  });
  return L;
}
