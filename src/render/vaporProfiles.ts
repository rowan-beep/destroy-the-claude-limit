// What the vapour of each jet looks like when it pulls hard. The cloud forms where the air over the jet is
// thinned the most, so its shape is the jet's own: broad sheets over an F-15's plain wing, thick rolls off a
// Hornet's root extensions, torn plumes off a canard delta, a blanket over the whole back of a Su-57.
//
// Lengths are metres in the jet's frame (x out from the middle, z aft), on the game's own models. Set by eye
// from photographs of each jet in hard turns and from War Thunder's wing vapour: every number is a GUESS.

import type { AircraftType } from '../aircraft/specs';

/** a roll of cloud over a strake or a root: its path from front to back, [x, z, half width, height] */
export interface Plume {
  path: [number, number, number, number][];
  /** the load (0..1) at which it starts to form */
  onset: number;
  /** how torn it is, front to back (0 smooth, 1 ragged) */
  tear?: [number, number];
}

/** a vortex thread: its path over the jet, [x, height over the skin, z], from where it begins to where it leaves */
export interface Vortex {
  path: [number, number, number][];
  onset: number;
  /** 0..1 */
  strength: number;
  /** its width as it leaves the jet and at the end of its life (m), and how long it lasts (s) */
  width: [number, number];
  life: number;
}

export interface VaporProfile {
  /** the load is 0 at the first of these G and 1 at the second */
  g: [number, number];
  /** how much of the full load a high angle of attack brings by itself */
  aoa: number;
  /** how thick the cloud is (1: normal) */
  density: number;
  /** how it ends upward: 0 at a clear top, 1 thinning out into nothing (a tall, sheer dome) */
  veil: number;
  /** the sheet on the wing: from and to along the chord (over 1: past the trailing edge), height and onset at root and tip */
  sheet: { chord: [number, number]; height: [number, number]; onset: [number, number]; tear?: number; /** how far it runs in over the body from the wing's root (m) */ inward?: number } | null;
  plumes: Plume[];
  vortices: Vortex[];
  /** the wingtip's thread: strength, onset, life (s) */
  tip: { strength: number; onset: number; life: number };
  /** cloud on the tailplanes and canards: height (m) and onset; and the thread off their tips (strength) */
  tail: { height: number; onset: number; thread: number };
  /** the fins' place in plan (x from, x to, z from): the cloud's floor runs on under them */
  fin: [number, number, number] | null;
  /** the cone at Mach 1: moved aft by this much of the jet's length, and its size (1: as before) */
  cone: { aft: number; size: number };
}

const NO_TAIL = { height: 0, onset: 1, thread: 0 };

export const VAPOR_PROFILES: Record<AircraftType, VaporProfile> = {
  // (Santa's sleigh flies on magic and never gets vapour, see CombatRenderer.vapor: an empty entry so that every type has one)
  SLEIGH: { g: [20, 30], aoa: 0, density: 0, veil: 0, sheet: null, plumes: [], vortices: [], tip: { strength: 0, onset: 1, life: 0 }, tail: NO_TAIL, fin: null, cone: { aft: 0, size: 1 } },
  // a big plain wing without strakes: an even white sheet from the root nearly to the tip, and long tip threads
  F15EX: {
    g: [2.8, 8.2], aoa: 0.6, density: 1.1, veil: 0.3,
    sheet: { chord: [0.03, 0.98], height: [0.62, 0.3], onset: [0.08, 0.36], tear: 0.35 },
    plumes: [{ path: [[1.5, -2.2, 0.35, 0.2], [1.75, -0.4, 0.75, 0.45], [1.8, 2.2, 1.0, 0.6], [1.7, 4.6, 0.9, 0.4]], onset: 0.24, tear: [0.1, 0.6] }],
    vortices: [],
    tip: { strength: 1, onset: 0.12, life: 4.2 },
    tail: { height: 0.16, onset: 0.62, thread: 0.35 },
    fin: [1.35, 2.1, 5], cone: { aft: 0, size: 1 },
  },
  // the root extensions do the work: thick rolls from beside the cockpit back between the fins
  FA18EF: {
    g: [3, 7.8], aoa: 1, density: 0.9, veil: 0.35,
    sheet: { chord: [0.05, 0.72], height: [0.42, 0.22], onset: [0.34, 0.72], tear: 0.5 },
    plumes: [{ path: [[0.85, -4.1, 0.25, 0.16], [1.3, -2.4, 0.55, 0.6], [1.5, -0.4, 0.8, 1.0], [1.6, 2, 0.95, 1.15], [1.75, 4.6, 1.0, 1.0], [1.95, 7.4, 1.0, 0.7]], onset: 0.04, tear: [0.05, 0.95] }],
    vortices: [{ path: [[0.72, 0.12, -4.5], [1.25, 0.35, -2.4], [1.5, 0.55, 0], [1.6, 0.8, 2.6]], onset: 0.02, strength: 1, width: [0.22, 0.83], life: 0.85 }],
    tip: { strength: 0.6, onset: 0.34, life: 2.6 },
    tail: { height: 0.12, onset: 0.75, thread: 0.2 },
    fin: [1.1, 2.1, 3.4], cone: { aft: 0.02, size: 1.05 },
  },
  // a stream off each strake close beside the spine, and a thinner sheet on the wing outside it
  F16C: {
    g: [3.4, 8.8], aoa: 0.8, density: 1.05, veil: 0.35,
    sheet: { chord: [0.05, 0.8], height: [0.34, 0.18], onset: [0.26, 0.6], tear: 0.4 },
    plumes: [{ path: [[0.8, -3.3, 0.18, 0.12], [1.02, -1.8, 0.36, 0.4], [1.18, 0, 0.52, 0.66], [1.25, 2, 0.62, 0.72], [1.3, 4.2, 0.66, 0.58], [1.35, 6.4, 0.66, 0.4]], onset: 0.06, tear: [0.05, 0.9] }],
    vortices: [{ path: [[0.74, 0.08, -3.7], [1.0, 0.25, -1.8], [1.18, 0.42, 0.6], [1.25, 0.6, 3.2]], onset: 0.05, strength: 0.8, width: [0.15, 0.55], life: 1.1 }],
    tip: { strength: 0.75, onset: 0.22, life: 3 },
    tail: { height: 0.1, onset: 0.72, thread: 0.25 },
    fin: [0, 0.25, 2.4], cone: { aft: 0, size: 0.95 },
  },
  // smooth and rounded: a dome over the wings and the flat back, and hard bright tip threads
  F22: {
    g: [3, 8.4], aoa: 1, density: 0.85, veil: 0.55,
    sheet: { chord: [0.02, 0.85], height: [0.85, 0.32], onset: [0.12, 0.5], tear: 0.2 },
    plumes: [
      { path: [[1.75, -3.1, 0.3, 0.2], [2.1, -1.2, 0.7, 0.65], [2.4, 1.2, 1.1, 1.0], [2.5, 3.8, 1.2, 0.85], [2.5, 6, 1.1, 0.5]], onset: 0.08, tear: [0, 0.6] },
      { path: [[0, -2.2, 1.0, 0.3], [0, 0.8, 1.9, 0.8], [0, 4, 1.9, 0.7]], onset: 0.42, tear: [0.05, 0.4] },
    ],
    vortices: [{ path: [[1.0, 0.1, -4.4], [1.9, 0.25, -2.6], [2.25, 0.5, 0.4], [2.4, 0.8, 4.4]], onset: 0.1, strength: 0.55, width: [0.17, 0.61], life: 1.17 }],
    tip: { strength: 1, onset: 0.1, life: 4 },
    tail: { height: 0.14, onset: 0.7, thread: 0.25 },
    fin: [1.35, 3.1, 3], cone: { aft: 0.02, size: 1.05 },
  },
  // short and fat: a deep cloud on the shoulders and the inner wing that ends well before the trailing edge
  F35A: {
    g: [2.9, 7.8], aoa: 1, density: 0.9, veil: 0.4,
    sheet: { chord: [0.03, 0.82], height: [0.85, 0.34], onset: [0.08, 0.4], tear: 0.45 },
    plumes: [{ path: [[1.25, -3.3, 0.3, 0.22], [1.6, -1.6, 0.65, 0.75], [1.85, 0.2, 1.0, 1.15], [1.95, 2.2, 1.15, 1.15], [1.95, 4.6, 1.0, 0.7]], onset: 0.05, tear: [0.05, 0.85] }],
    vortices: [{ path: [[1.05, 0.1, -3.4], [1.65, 0.35, -1.4], [1.9, 0.6, 1], [2.0, 0.85, 3.6]], onset: 0.05, strength: 0.7, width: [0.2, 0.72], life: 0.98 }],
    tip: { strength: 0.95, onset: 0.12, life: 3.6 },
    tail: { height: 0.13, onset: 0.66, thread: 0.3 },
    fin: [1.2, 2.3, 3.7], cone: { aft: 0.02, size: 1.1 },
  },
  // a delta: the vortex off the wing's root streams back in rags far past the trailing edge
  TYPHOON: {
    g: [3.4, 8.8], aoa: 0.9, density: 0.95, veil: 0.4,
    sheet: { chord: [0.03, 0.62], height: [0.32, 0.2], onset: [0.4, 0.74], tear: 0.5, inward: 0.4 },
    plumes: [{ path: [[1.1, -1.9, 0.2, 0.2], [1.55, -0.2, 0.42, 0.5], [2.0, 2.2, 0.65, 0.7], [2.35, 4.6, 0.75, 0.75], [2.55, 6.6, 0.7, 0.65], [2.7, 8.6, 0.6, 0.45]], onset: 0.08, tear: [0.1, 1] }],
    vortices: [
      { path: [[1.0, 0.08, -2.2], [1.6, 0.3, 0], [2.2, 0.5, 2.8], [2.6, 0.7, 5.2]], onset: 0.05, strength: 0.85, width: [0.18, 0.72], life: 1.3 },
    ],
    tip: { strength: 0.6, onset: 0.26, life: 3 },
    tail: { height: 0.12, onset: 0.4, thread: 0.6 },
    fin: [0, 0.25, 3], cone: { aft: 0.04, size: 0.95 },
  },
  // close canards feed a fat curling plume over the whole inner delta
  RAFALE: {
    g: [3, 8.2], aoa: 1, density: 0.85, veil: 0.4,
    sheet: { chord: [0.03, 0.95], height: [0.6, 0.28], onset: [0.2, 0.52], tear: 0.7 },
    plumes: [{ path: [[1.35, -1.6, 0.25, 0.25], [1.7, 0.1, 0.6, 0.75], [2.15, 2.2, 0.95, 1.1], [2.45, 4.4, 1.05, 1.15], [2.6, 6.2, 0.95, 0.9], [2.7, 8, 0.75, 0.55]], onset: 0.04, tear: [0.2, 1] }],
    vortices: [
      { path: [[1.3, 0.1, -1.8], [1.75, 0.4, 0.2], [2.3, 0.7, 2.8], [2.7, 0.95, 5]], onset: 0.04, strength: 0.9, width: [0.21, 0.83], life: 1.17 },
    ],
    tip: { strength: 0.7, onset: 0.22, life: 3 },
    tail: { height: 0.16, onset: 0.3, thread: 0.7 },
    fin: [0, 0.3, 2.8], cone: { aft: 0.03, size: 0.95 },
  },
  // a small canard delta with a step in its leading edge: two separate clouds on each wing
  GRIPEN: {
    g: [3.4, 8.8], aoa: 0.9, density: 1, veil: 0.4,
    sheet: { chord: [0.05, 0.55], height: [0.2, 0.14], onset: [0.55, 0.8], tear: 0.5, inward: 0.3 },
    plumes: [
      { path: [[1.12, -0.15, 0.14, 0.14], [1.45, 1.4, 0.4, 0.5], [1.75, 3.4, 0.6, 0.66], [1.95, 5.6, 0.7, 0.6], [2.1, 7.8, 0.7, 0.45]], onset: 0.06, tear: [0.1, 1] },
      { path: [[3.1, 2.3, 0.16, 0.14], [3.2, 3.2, 0.36, 0.42], [3.3, 4.8, 0.5, 0.5], [3.4, 6.6, 0.55, 0.38]], onset: 0.2, tear: [0.1, 1] },
    ],
    vortices: [
      { path: [[1.08, 0.08, -0.25], [1.45, 0.3, 1.6], [1.8, 0.5, 3.6], [2.0, 0.65, 5.4]], onset: 0.05, strength: 0.75, width: [0.15, 0.61], life: 1.17 },
    ],
    tip: { strength: 0.95, onset: 0.12, life: 3.8 },
    tail: { height: 0.12, onset: 0.36, thread: 0.65 },
    fin: [0, 0.3, 3.2], cone: { aft: 0.05, size: 0.9 },
  },
  // long canard delta: thin torn mist that boils up off the shoulders behind the canards and streams away over the tail
  J20: {
    g: [3.1, 8.2], aoa: 1, density: 0.62, veil: 0.6,
    sheet: { chord: [0.04, 0.95], height: [0.5, 0.24], onset: [0.24, 0.58], tear: 0.75 },
    plumes: [
      { path: [[1.6, -2.0, 0.3, 0.41], [2.0, -0.2, 0.75, 1.35], [2.4, 2.4, 1.1, 2.03], [2.7, 5.4, 1.25, 2.16], [2.9, 8.6, 1.25, 1.76], [3.0, 12, 1.05, 1.08]], onset: 0.06, tear: [0.15, 1] },
      { path: [[1.2, -4.0, 0.3, 0.27], [1.3, -1.5, 0.7, 0.74], [1.2, 1.5, 0.9, 0.81]], onset: 0.36, tear: [0.1, 0.5] },
    ],
    vortices: [
      { path: [[2.1, 0.1, -1], [2.45, 0.4, 1], [2.8, 0.65, 3.8], [3.0, 0.9, 6.6]], onset: 0.06, strength: 0.8, width: [0.21, 0.83], life: 1.23 },
    ],
    tip: { strength: 0.75, onset: 0.2, life: 3.2 },
    tail: { height: 0.18, onset: 0.3, thread: 0.75 },
    fin: [1.9, 3.5, 5.8], cone: { aft: 0.03, size: 1 },
  },
  // the body lifts as much as the wing: one blanket from the extensions back over the engines, torn at the tail
  SU35: {
    g: [2.9, 8], aoa: 1, density: 0.75, veil: 0.55,
    sheet: { chord: [0.03, 0.92], height: [0.8, 0.3], onset: [0.14, 0.5], tear: 0.45 },
    plumes: [
      { path: [[0.95, -5.4, 0.28, 0.16], [1.45, -3.2, 0.7, 0.6], [1.9, -0.8, 1.2, 1.05], [2.05, 1.8, 1.5, 1.2], [2.1, 4.4, 1.5, 1.05], [2.1, 7.2, 1.4, 0.8], [2.1, 9.6, 1.2, 0.5]], onset: 0.05, tear: [0.02, 1] },
      { path: [[0, -2.6, 0.8, 0.3], [0, 0.4, 1.4, 0.7], [0, 4, 1.4, 0.65]], onset: 0.36, tear: [0.05, 0.6] },
    ],
    vortices: [{ path: [[0.85, 0.1, -5.8], [1.5, 0.35, -3], [1.95, 0.65, 0.4], [2.1, 0.95, 4]], onset: 0.05, strength: 0.75, width: [0.22, 0.88], life: 1.17 }],
    tip: { strength: 0.7, onset: 0.24, life: 3 },
    tail: { height: 0.16, onset: 0.6, thread: 0.3 },
    fin: [1.95, 2.5, 2.4], cone: { aft: -0.02, size: 1 },
  },
  // the biggest of all, but sheer: a smooth dome that rises toward the fins and trails off behind the tail
  SU57: {
    g: [2.7, 7.4], aoa: 1, density: 0.55, veil: 0.95,
    sheet: { chord: [0.02, 0.95], height: [1.05, 0.38], onset: [0.08, 0.42], tear: 0.45 },
    plumes: [
      { path: [[1.15, -3.4, 0.25, 0.3], [1.85, -2, 0.8, 1.1], [2.4, 0, 1.4, 1.95], [2.6, 3, 1.8, 2.47], [2.55, 6.5, 1.8, 2.47], [2.5, 10, 1.7, 1.95], [2.5, 13, 1.5, 1.17]], onset: 0.03, tear: [0, 1] },
      { path: [[0, -3.2, 0.9, 0.52], [0, -0.4, 1.9, 1.69], [0, 3, 2.2, 2.47], [0, 6.5, 2.2, 2.86], [0, 10, 2.0, 2.34], [0, 13, 1.7, 1.3]], onset: 0.14, tear: [0, 1] },
    ],
    vortices: [{ path: [[1.2, 0.1, -3.8], [2.1, 0.45, -1.8], [2.6, 0.85, 1.4], [2.7, 1.2, 5.4]], onset: 0.04, strength: 0.7, width: [0.24, 0.94], life: 1.17 }],
    tip: { strength: 0.8, onset: 0.2, life: 3.4 },
    tail: { height: 0.16, onset: 0.6, thread: 0.3 },
    fin: [2.65, 3.62, 4.8], cone: { aft: 0.02, size: 1.1 },
  },
  // built to go fast and straight, held to 5 G: wisps at the wing roots and thin tip threads
  MIG31: {
    g: [3, 7], aoa: 0.6, density: 0.85, veil: 0.3,
    sheet: { chord: [0.05, 0.5], height: [0.3, 0.14], onset: [0.4, 0.85], tear: 0.6, inward: 0.4 },
    plumes: [{ path: [[1.95, 0.4, 0.2, 0.14], [2.15, 2, 0.42, 0.36], [2.3, 4.2, 0.55, 0.4], [2.35, 6.4, 0.5, 0.26]], onset: 0.16, tear: [0.1, 0.9] }],
    vortices: [],
    tip: { strength: 0.55, onset: 0.2, life: 2.6 },
    tail: NO_TAIL,
    fin: [1.4, 2.0, 5], cone: { aft: 0.06, size: 0.95 },
  },
  // a thin, gentle flyer (under 3.5 G): only threads off the chines and the outer wings, and a breath of mist
  SR71: {
    g: [1.9, 4.2], aoa: 0.7, density: 0.6, veil: 0.4,
    sheet: null,
    plumes: [{ path: [[5.35, -1.1, 0.25, 0.14], [6.0, 1.9, 0.55, 0.32], [6.7, 5.3, 0.7, 0.32], [7.0, 8.2, 0.6, 0.2]], onset: 0.3, tear: [0.1, 0.9] }],
    vortices: [
      { path: [[1.6, 0.08, -12.6], [1.75, 0.3, -6.6], [2.2, 0.6, -0.6], [2.6, 0.9, 7.8]], onset: 0.12, strength: 0.7, width: [0.17, 0.77], life: 2.08 },
      { path: [[5.3, 0.1, -1.5], [6.1, 0.3, 1.8], [6.7, 0.5, 7.4]], onset: 0.2, strength: 0.6, width: [0.15, 0.66], life: 1.95 },
    ],
    tip: { strength: 0.5, onset: 0.25, life: 3.2 },
    tail: NO_TAIL,
    fin: [3.6, 4.5, 3.9], cone: { aft: 0.08, size: 0.85 },
  },
  // tiny thick wings on a rocket: next to nothing
  X15: {
    g: [3.5, 8], aoa: 0.4, density: 0.7, veil: 0.3,
    sheet: { chord: [0.08, 0.7], height: [0.18, 0.12], onset: [0.84, 0.9], tear: 0.5, inward: 0.02 },
    plumes: [],
    vortices: [],
    tip: { strength: 0.55, onset: 0.25, life: 2.4 },
    tail: NO_TAIL,
    fin: [0, 0.3, 3.4], cone: { aft: 0.08, size: 0.8 },
  },
};
