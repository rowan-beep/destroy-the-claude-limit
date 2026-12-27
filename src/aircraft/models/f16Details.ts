// The F-16C's small details: what shows on the player's 3D model ("F-16C (Block 50) Fighting Falcon", Sketchfab)
// close up. Panel lines, rivets, doors, vents, caps and lettering are listed here in metres (body frame) and drawn
// by our own code; the raised parts, the gear's doors, the hook and the cockpit's fittings are small meshes of ours.
// That model was only looked at in its viewer: none of its mesh, textures or artwork is used, and its unit badges
// are left out.
// GUESS: every position here is by eye, good to about 5 cm, scaled on the real jet's published sizes.

import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { stencil, P2, Livery, line, rivets, join, strip, roundBox, lathe, rod, loftProfile, stations, sstep } from './kit';
import { partMaterials } from './parts';
import { castWheel } from './gearDetails';

/**
 * One painted detail: canvas (T top, B bottom: x, z pairs; S sides: z, y pairs), side (0 both, else that side only),
 * kind, points, extra numbers.
 * L seam (strength, if not the usual), W light line, R rivet row, Q riveted door, C round cap (r), O light ring (r), S dark opening, A faint dark
 * patch (strength), G grille (columns, rows), D soot (rx, rz, strength), N words from WORDS16 (angle in degrees, which, their
 * height), Z lightning strip (two fine lines, a square pad at the aft end), P pale cover (strength), M bare metal cover
 */
export type Detail16 = readonly [string, number, string, readonly number[], (readonly number[])?];

const WLE = (x: number) => -0.673 + (x - 1.42) * 0.8391;
const WTE = (x: number) => (x > 3.6 ? 3.1 : 3.155);
/** where the radome ends (off a side-on photograph of a real Block 50) */
export const RADOME_Z = -5.61;
/** the position lights' place on the intake's sides: 40 cm behind the lip (the same photograph; the 3D models have them 28 cm further aft) */
export const LIGHT_Z = -2.7, LIGHT_Y = -0.416;
/** the raised panel round it: from z0 to z1, its middle's height and half its own */
const PLATE = { z0: -3.071, z1: -2.44, y: -0.4225, h: 0.0745 };
/** the flaperon's chord: wide at the root, about half that at its outer end (by eye from the 3D model) */
export const flaperonChord = (x: number) => 0.885 - (x - 1.42) * 0.19;
/** the leading-edge flap's: a fifth of the wing's at the root, narrower outboard */
export const lefChord = (x: number) => 0.8 - (x - 1.42) * 0.15;
/** the cheek antennas: where they lie (z, y), their half height and how far they stand off the skin; and their outline from front
 * to back, blunt ahead (measured on War Thunder's model, to about 1 cm) */
const CHEEK = { z0: -5.545, z1: -5.04, y: 0.165, r: 0.054, out: 0.058 };
const cheek = (u: number) => (u < 0.24 ? Math.sqrt(Math.max(0, 1 - ((0.24 - u) / 0.24) ** 2)) : Math.max(0, 1 - Math.pow((u - 0.24) / 0.76, 1.55)));
const FH = (x: number) => WTE(x) - flaperonChord(x);
const LEF = (x: number) => WLE(x) + lefChord(x);

/** The doors in two rows down each side of the back, the wings' lines and the body's frames, which repeat. */
function repeated(): Detail16[] {
  const d: Detail16[] = [];
  for (let i = 0; i < 5; i++) {
    const z = 0.55 + i * 0.6;
    d.push(['T', 0, 'Q', [0.26, z, 0.52, z, 0.52, z + 0.48, 0.26, z + 0.48]]);
    d.push(['T', 0, 'Q', [0.66, z + 0.04, 0.96, z + 0.04, 0.96, z + 0.44, 0.66, z + 0.44]]);
  }
  for (const c of ['T', 'B']) {
    // the leading-edge flap's hinge and the flaperon's: a seam, a light line, rivets each side
    d.push([c, 0, 'L', [1.42, LEF(1.42), 4.62, LEF(4.62)]], [c, 0, 'W', [1.44, LEF(1.44) + 0.09, 4.6, LEF(4.6) + 0.05]]);
    for (const o of [-0.06, 0.045, 0.14]) d.push([c, 0, 'R', [1.46, LEF(1.46) + o, 4.58, LEF(4.58) + o * 0.6]]);
    d.push([c, 0, 'L', [1.11, FH(1.11), 3.6, FH(3.6), 3.6, WTE(3.6)]], [c, 0, 'W', [1.42, FH(1.42) - 0.07, 4.6, FH(4.6) - 0.07]]);
    for (const o of [-0.12, -0.03, 0.06]) d.push([c, 0, 'R', [1.22, FH(1.22) + o, 3.56, FH(3.56) + o]]);
    for (const x of [1.85, 2.4, 3.0, 3.6, 4.15]) d.push([c, 0, 'R', [x, LEF(x) + 0.16, x, FH(x) - 0.14]]);
    d.push([c, 0, 'L', [1.42, 0.15, 1.42, 2.25]], [c, 0, 'R', [1.48, 0.3, 1.48, 2.15]]);
    // the stabilators: the spar's line, rivets round the edges
    // (a light sealed seam behind the leading edge: photograph of 91-343, Wikimedia Commons)
    d.push([c, 0, 'R', [1.2, 4.72, 2.7, 6.04]], [c, 0, 'R', [1.2, 6.7, 2.3, 6.7]], [c, 0, 'W', [1.1, 4.79, 2.66, 5.99]], [c, 0, 'R', [1.1, 4.87, 2.64, 6.06]]);
    for (const x of [1.45, 1.85, 2.25]) d.push([c, 0, 'R', [x, 4.36 + (x - 1.05) * 0.8814 + 0.55, x, 6.66]]);
  }
  for (const z of [-4.15, -3.3, -1.75, -0.95, 0.43, 1.42, 2.35, 3.55, 4.5, 5.5]) {
    // (on the sides the intake has one frame only, at z -1.1: 92-0893 and 91-0395, Wikimedia Commons)
    const low = z < -1 ? -0.2 : -0.89;
    if (z === -0.95) d.push(['S', 0, 'L', [-1.1, low, -1.1, 0.66]], ['S', 0, 'R', [-1.055, low + 0.02, -1.055, 0.62]]);
    else d.push(['S', 0, 'L', [z, low, z, 0.66]], ['S', 0, 'R', [z + 0.045, low + 0.02, z + 0.045, 0.62]]);
    d.push(['B', 0, 'L', [0, z, 0.62, z]], ['B', 0, 'R', [0.02, z + 0.045, 0.6, z + 0.045]]);
    if (z > -1.5) d.push(['T', 0, 'L', [0, z, 1.06, z]], ['T', 0, 'R', [0.02, z + 0.045, 1.04, z + 0.045]]);
  }
  return d;
}

/** a long round-ended outline about x, from z0 to z1, half as wide as r2 */
const capsule = (x: number, z0: number, z1: number, r: number): number[] =>
  Array.from({ length: 19 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    return [x + r * s, (c > 0 ? z1 - r : z0 + r) + r * c];
  }).flat();

/** the words of the plan views' stencils (kind N) */
const WORDS16 = ['NO STEP', 'DANGER', 'SPEED BRAKE'];

/** The stencils on the sides, readable on both: words, z, y, height (m), upright or along the jet. The door's three lines are a real
 * jet's (91-364, Wikimedia Commons), under the canopy's edge. GUESS: the others' wording and all their places, to about 5 cm */
const TEXT16: readonly (readonly [string, number, number, number])[] = [
  ['1 PUSH BUTTON TO OPEN DOOR', -3.72, 0.2, 0.034],
  ['2 PULL RING OUT 6 FEET', -3.76, 0.158, 0.034],
  ['TO JETTISON CANOPY', -3.76, 0.116, 0.034],
  ['DANGER', -2.05, -0.62, 0.05],
  ['JET INTAKE', -2.05, -0.675, 0.04],
  ['DANGER', 4.95, -0.13, 0.045],
  ['ARRESTING HOOK', 4.95, -0.18, 0.036],
];

// prettier-ignore
export const DETAILS16: readonly Detail16[] = [
  ...repeated(),
  // the radome: its joint, the lightning strips, the darker band and the dark patch ahead of the windscreen
  ['T', 0, 'L', [0, RADOME_Z, 0.52, RADOME_Z]],
  ['S', 0, 'L', [RADOME_Z, -0.45, RADOME_Z, 0.4]],
  ['B', 0, 'L', [0, RADOME_Z, 0.52, RADOME_Z]],
  // (the frame behind the cheek antennas)
  ['S', 0, 'L', [-5.02, -0.4, -5.02, 0.44]],
  ['S', 0, 'R', [-5.06, -0.38, -5.06, 0.42]],
  ['B', 0, 'L', [0, -5.02, 0.5, -5.02]],
  // (the strips: one on top, then pairs down each side, the last two under it)
  ['T', 1, 'Z', [0, -6.45, 0, -5.88]],
  ['T', 0, 'Z', [0.22, -6.5, 0.302, -5.885]],
  ['S', 0, 'Z', [-6.5, 0.1, -5.885, 0.246]],
  ['S', 0, 'Z', [-6.5, -0.12, -5.863, -0.063]],
  ['S', 0, 'Z', [-6.46, -0.296, -5.834, -0.29]],
  ['B', 0, 'Z', [0.222, -6.46, 0.309, -5.834]],
  ['B', 0, 'Z', [0.073, -6.457, 0.07, -5.8]],
  // (the plates round the angle-of-attack cones, the cheek antennas and the air data probe's foot)
  ['S', 0, 'L', Array.from({ length: 25 }, (_, i) => [-5.75 + 0.07 * Math.cos((i / 24) * Math.PI * 2), -0.04 + 0.095 * Math.sin((i / 24) * Math.PI * 2)]).flat(), [0.3]],
  ['S', 0, 'L', Array.from({ length: 41 }, (_, i) => {
    const w = i <= 20 ? i / 20 : 2 - i / 20, u = w * w * (1.6 - 0.6 * w), h = (CHEEK.r + 0.024) * cheek(u);
    return [CHEEK.z0 - 0.022 + u * (CHEEK.z1 - CHEEK.z0 + 0.06), CHEEK.y + (i <= 20 ? h : -h)];
  }).flat()],
  // (round each of the interrogator's four blades, its round-ended base plate)
  ['T', 0, 'L', capsule(0.075, -5.44, -5.01, 0.042)],
  ['T', 0, 'L', capsule(0.215, -5.44, -5.01, 0.042)],
  // the back behind the canopy: the light lines across, a tie-down ring, small vents
  ['T', 0, 'W', [0, -0.87, 0.98, -0.87]],
  ['T', 0, 'W', [0, 0.5, 1.34, 0.5]],
  ['T', 0, 'W', [1.04, 0.5, 1.04, 2.1]],
  ['T', 1, 'O', [0, -0.66], [0.075]],
  ['T', 1, 'S', [-0.05, -0.18, 0.05, -0.18, 0.05, -0.14, -0.05, -0.14]],
  ['T', 0, 'Q', [0.16, -1.45, 0.42, -1.45, 0.46, -1.02, 0.16, -1.02]],
  ['T', 0, 'Q', [0.16, -0.78, 0.46, -0.78, 0.46, -0.3, 0.16, -0.3]],
  ['T', 0, 'L', [0.6, -2.3, 0.6, 5.3]],
  ['T', 0, 'R', [0.56, -2.3, 0.56, 5.3]],
  ['T', 0, 'L', [0.2, -1.5, 0.2, 3.4]],
  // the cooling air's dark exhausts on the strakes (one further aft than the other) and their soot
  ['T', 1, 'D', [0.8, -1.22], [0.18, 0.4, 0.6]],
  ['T', -1, 'D', [0.8, -0.66], [0.18, 0.4, 0.6]],
  ['T', 1, 'G', [0.72, -1.3, 0.88, -1.14], [3, 1]],
  ['T', -1, 'G', [0.72, -0.735, 0.88, -0.6], [2, 4]],
  ['T', 0, 'C', [0.98, -1.35], [0.05]],
  // (from where the strake is wider than the intake below it, or its shoulders would take the paint too)
  ['T', 0, 'L', [0.8, -2.84, 1.0, -2.2, 1.3, -1.1, 1.42, -0.5]],
  ['T', 0, 'R', [0.79, -2.75, 0.96, -2.2, 1.24, -1.1, 1.36, -0.5]],
  // the wing roots' caps, and the aft body's doors beside the fin and over the stabilator's hinge
  ['T', 0, 'C', [1.66, 0.92], [0.07]],
  ['T', 0, 'C', [1.66, 1.35], [0.08]],
  ['T', 0, 'C', [2.12, 1.02], [0.07]],
  ['T', 0, 'C', [1.66, 1.85], [0.06]],
  ['T', 0, 'C', [2.42, 1.42], [0.07]],
  ['T', 0, 'C', [2.2, 1.85], [0.05]],
  ['T', 0, 'N', [2.6, 2.12], [0]],
  ['T', 0, 'N', [2.9, 1.02], [39]],
  ['T', 0, 'Q', [0.22, 3.75, 0.5, 3.75, 0.5, 4.3, 0.22, 4.3]],
  ['T', 0, 'Q', [0.22, 4.62, 0.46, 4.62, 0.44, 5.2, 0.22, 5.2]],
  ['T', 0, 'Q', [0.72, 3.8, 1.0, 3.8, 1.0, 4.35, 0.72, 4.35]],
  ['T', 0, 'L', [0.64, 3.3, 0.64, 5.06]],
  // the side under the canopy: the two round caps ahead of the rescue arrow, small doors
  ['S', 0, 'O', [-4.93, 0.32], [0.055]],
  ['S', 0, 'O', [-4.93, -0.03], [0.055]],
  ['S', 0, 'Q', [-4.65, -0.3, -4.65, -0.1, -4.2, -0.08, -4.2, -0.28]],
  ['S', 0, 'Q', [-3.2, 0.36, -3.2, 0.58, -2.75, 0.6, -2.75, 0.38]],
  ['S', 0, 'L', [-4.9, 0.44, -3.9, 0.49, -2.7, 0.62]],
  ['S', 0, 'R', [-4.9, 0.4, -3.9, 0.45, -2.7, 0.58]],
  // the shoulder behind the canopy
  ['S', 0, 'Q', [-2.1, 0.42, -2.1, 0.7, -1.75, 0.72, -1.75, 0.44]],
  ['S', 0, 'L', [-1.7, 0.46, 3.3, 0.42]],
  ['S', 0, 'Q', [-0.8, 0.22, -0.8, 0.44, -0.1, 0.44, -0.1, 0.22]],
  ['S', 0, 'S', [-0.42, 0.5, -0.34, 0.5, -0.34, 0.55, -0.42, 0.55]],
  ['S', 0, 'Q', [0.6, 0.2, 0.6, 0.42, 1.2, 0.42, 1.2, 0.2]],
  // the intake trunk, as on side-on photographs of 92-0893 and 91-0395 (Wikimedia Commons): a square cover behind the lip and a round
  // one under the light's panel, a riveted seam low down to the frame, a door above it, the seam that runs on aft, a few fasteners
  ['S', 0, 'L', [-3.15, -0.71, -2.885, -0.71, -2.885, -0.505, -3.15, -0.505, -3.15, -0.71], [0.22]],
  ['S', 0, 'L', Array.from({ length: 25 }, (_, i) => [-2.577 + 0.05 * Math.cos((i / 24) * Math.PI * 2), -0.61 + 0.05 * Math.sin((i / 24) * Math.PI * 2)]).flat(), [0.22]],
  ['S', 0, 'R', [-1.757, -0.89, -1.757, -0.63]],
  ['S', 0, 'R', [-1.757, -0.627, -1.11, -0.627]],
  ['S', 0, 'Q', [-1.557, -0.6, -1.557, -0.33, -1.296, -0.33, -1.296, -0.6]],
  ['S', 0, 'L', [-1.1, -0.356, -0.3, -0.356]],
  ['S', 0, 'R', [-1.1, -0.38, -0.3, -0.38]],
  ['S', 0, 'R', [-0.62, -0.89, -0.62, -0.38]],
  ...[[-2.28, -0.669], [-2.227, -0.754], [-1.849, -0.666], [-0.894, -0.758]].map(([z, y]): Detail16 => ['S', 0, 'S', [z - 0.012, y, z, y - 0.009, z + 0.012, y, z, y + 0.009]]),
  // (and the long seam behind the main gear)
  ['S', 0, 'L', [1.45, -0.5, 2.9, -0.5]],
  ['S', 0, 'R', [1.45, -0.54, 2.9, -0.54]],
  // the step where the trunk begins: the rivets along its edge
  ['S', 0, 'R', [-1.765, -0.19, -1.765, -0.08]],
  ['S', 0, 'Q', [1.5, -0.46, 1.5, -0.16, 2.1, -0.16, 2.1, -0.46]],
  ['S', 0, 'O', [0.85, -0.32], [0.05]],
  ['S', 0, 'O', [1.12, -0.32], [0.05]],
  // three riveted covers in a row below the seam (War Thunder's model)
  ['S', 0, 'Q', [2.13, -0.7, 2.13, -0.54, 2.37, -0.54, 2.37, -0.7]],
  ['S', 0, 'Q', [2.7, -0.6, 2.7, -0.55, 2.7, -0.4, 2.88, -0.4, 2.88, -0.6]],
  ['S', 0, 'Q', [3.11, -0.58, 3.11, -0.42, 3.27, -0.42, 3.27, -0.58]],
  // the engine bay: big doors, the burnt streak along them, vents
  ['S', 0, 'Q', [3.65, -0.6, 3.65, -0.24, 4.4, -0.24, 4.4, -0.58]],
  ['S', 0, 'Q', [4.6, -0.54, 4.6, -0.24, 5.25, -0.24, 5.25, -0.48]],
  ['S', 0, 'D', [4.45, -0.32], [0.75, 0.05, 0.4]],
  ['S', 0, 'G', [4.02, -0.52, 4.2, -0.42], [4, 2]],
  // the warning on the speedbrakes
  ['T', 0, 'N', [0.86, 6.27], [0, 1, 0.044]],
  ['T', 0, 'N', [0.86, 6.325], [0, 2, 0.036]],
  // the fin's root housing and the fin
  ['S', 0, 'Q', [3.5, 0.76, 3.5, 0.98, 4.0, 1.08, 4.0, 0.76]],
  ['S', 0, 'Q', [4.15, 0.76, 4.15, 1.12, 4.85, 1.12, 4.85, 0.76]],
  // (its back end: two slanting riveted seams and the frame of the end piece)
  ['S', 0, 'R', [5.27, 0.76, 5.78, 1.15]],
  ['S', 0, 'R', [5.3, 0.74, 5.82, 1.14]],
  ['S', 0, 'R', [5.56, 1.02, 6.0, 0.78]],
  ['S', 0, 'L', [6.04, 0.68, 6.04, 1.17]],
  ['S', 0, 'R', [6.065, 0.7, 6.065, 1.15]],
  ['S', 0, 'L', [6.04, 0.945, 6.2, 0.945]],
  ['S', 0, 'L', [3.9, 1.155, 6.25, 1.155]],
  ['S', 0, 'R', [4.0, 1.24, 5.6, 1.24]],
  ['S', 0, 'L', [4.06, 1.22, 5.93, 3.0]],
  ['S', 0, 'R', [4.13, 1.22, 5.99, 3.0]],
  // (the rudder's hinge: a double seam with rivets ahead of it and behind it)
  ['S', 0, 'L', [5.395, 1.22, 6.63, 3.04]],
  ['S', 0, 'L', [5.35, 1.22, 6.585, 3.04]],
  ['S', 0, 'R', [5.375, 1.32, 6.52, 3.02]],
  ['S', 0, 'R', [5.44, 1.22, 6.67, 3.02]],
  ['S', 0, 'R', [4.72, 1.5, 5.5, 1.5]],
  ['S', 0, 'R', [5.1, 1.95, 5.8, 1.95]],
  ['S', 0, 'R', [5.52, 2.4, 6.1, 2.4]],
  ['S', 0, 'L', [5.78, 3.08, 7.0, 3.08]],
  // the belly: the dark blister and ringed antenna under the nose, the trunk's lines, the gear's bays
  ['B', 1, 'S', [0, -4.97, 0.11, -4.84, 0.13, -4.72, 0.11, -4.6, 0, -4.47, -0.11, -4.6, -0.13, -4.72, -0.11, -4.84]],
  ['B', 1, 'C', [0, -4.2], [0.17]],
  ['B', 1, 'C', [0, -4.2], [0.09]],
  // (the pale covers of the antennas low on the left, and the thin ring ahead of them: 91-380, Wikimedia Commons)
  ['B', -1, 'P', [0.2, -4.95, 0.29, -4.95, 0.29, -4.66, 0.2, -4.66], [0.22]],
  ['B', -1, 'P', [0.23, -4.58, 0.29, -4.58, 0.29, -4.5, 0.23, -4.5], [0.18]],
  ['B', -1, 'P', [0.2, -4.38, 0.32, -4.38, 0.32, -4.22, 0.2, -4.22], [0.3]],
  ['B', -1, 'L', Array.from({ length: 25 }, (_, i) => [0.2 + 0.065 * Math.sin((i / 24) * Math.PI * 2), -5.14 + 0.065 * Math.cos((i / 24) * Math.PI * 2)]).flat()],
  ['B', 0, 'L', [0.24, -3.0, 0.24, 2.9]],
  ['B', 0, 'R', [0.28, -3.0, 0.28, 2.9]],
  ['B', 0, 'L', [0, -3.0, 0.52, -3.0]],
  // (the gear doors' edges, where f16Gear.ts cuts them out)
  ['B', 1, 'L', [-0.245, -2.6, 0.245, -2.6, 0.245, -1.22, 0.145, -1.12, -0.145, -1.12, -0.245, -1.22, -0.245, -2.6]],
  ['B', 0, 'L', [0.64, -0.28, 0.1, -0.28, 0.1, 1.42, 0.64, 1.42]],
  ['S', 0, 'L', [-0.28, -0.75, -0.28, -0.42, 1.42, -0.42, 1.42, -0.75]],
  ['B', 0, 'Q', [0.1, -1.0, 0.45, -1.0, 0.45, -0.5, 0.1, -0.5]],
  // (behind the left main gear: a small louvred vent by the middle and the bare metal cover beside it, both on a photograph of a
  // real C, "F-16C Static Display installed at Peterson", Wikimedia Commons; the model has the cover too)
  ['B', -1, 'G', [0.03, 2.2, 0.13, 2.36], [2, 5]],
  ['B', -1, 'M', [0.17, 2.28, 0.33, 2.28, 0.33, 2.48, 0.17, 2.48]],
  ['B', 1, 'C', [0.2, 2.6], [0.06]],
  ['B', 0, 'Q', [0.1, 2.55, 0.44, 2.55, 0.42, 3.4, 0.1, 3.4]],
  // the engine's big doors and the plates either side of the hook
  ['B', 0, 'L', [0.06, 3.7, 0.06, 4.36]],
  // (the slot the hook's foot lies in, and the hole in the plate beside it)
  ['B', 1, 'S', [-0.052, 4.5, 0.052, 4.5, 0.052, 4.93, -0.052, 4.93]],
  ['B', 1, 'S', Array.from({ length: 16 }, (_, i) => [0.118 + 0.026 * Math.sin((i / 16) * Math.PI * 2), 4.62 + 0.03 * Math.cos((i / 16) * Math.PI * 2)]).flat()],
  ['B', 0, 'Q', [0.1, 3.62, 0.26, 3.62, 0.2, 4.3, 0.1, 4.3]],
  ['B', 0, 'Q', [0.3, 3.7, 0.5, 3.7, 0.48, 4.5, 0.3, 4.5]],
  ['B', 0, 'D', [0.4, 5.1], [0.1, 0.5, 0.4]],
  // the chaff and flare buckets under the flat shelves, two on each side, one behind the other (91-380; War Thunder's model)
  ['B', 0, 'G', [0.78, 3.2, 0.98, 3.44], [5, 6]],
  ['B', 0, 'G', [0.78, 3.54, 0.98, 3.8], [5, 6]],
  ['B', 0, 'Q', [0.74, 3.16, 1.02, 3.16, 1.02, 3.48, 0.74, 3.48]],
  ['B', 0, 'Q', [0.74, 3.5, 1.02, 3.5, 1.02, 3.84, 0.74, 3.84]],
  ['B', 0, 'Q', [0.72, 4.3, 1.0, 4.3, 1.0, 4.9, 0.72, 4.9]],
  // under the wing: the flap drive's covers along the leading edge
  ['B', 0, 'Q', [1.7, 0.2, 2.2, 0.6, 2.14, 0.7, 1.64, 0.3]],
  ['B', 0, 'Q', [2.3, 0.68, 2.8, 1.08, 2.74, 1.18, 2.24, 0.78]],
  ['B', 0, 'Q', [2.9, 1.16, 3.4, 1.52, 3.34, 1.62, 2.84, 1.26]],
  ['B', 0, 'C', [1.9, 1.7], [0.07]],
  ['B', 0, 'C', [2.5, 1.9], [0.06]],
];

export function paintDetails16(L: Livery, list: readonly Detail16[] = DETAILS16, words = WORDS16): void {
  const SEAM = 'rgba(12,15,18,0.5)', LIGHT = 'rgba(176,186,192,0.2)', DARK = 'rgba(16,17,19,0.92)', RIV = 'rgba(8,10,12,0.4)';
  for (const [cv, side, kind, v, ex = []] of list) {
    const g = cv === 'T' ? L.gt : cv === 'B' ? L.gb : L.gs;
    const s = cv === 'T' ? L.pt : cv === 'B' ? L.pb : L.ps;
    const w = 0.01 * s, n = (i: number) => ex[i] ?? 0;
    for (const sx of cv === 'S' ? [1] : side ? [side] : [-1, 1]) {
      const p: P2[] = [];
      for (let i = 0; i < v.length; i += 2) p.push(cv === 'T' ? L.T(v[i] * sx, v[i + 1]) : cv === 'B' ? L.B(v[i] * sx, v[i + 1]) : L.S(v[i], v[i + 1]));
      const [x, y] = p[0];
      const fill = (c: string) => {
        g.fillStyle = c;
        g.beginPath();
        p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
        g.closePath();
        g.fill();
      };
      const circle = (r: number, c: string, lw = w, a0 = 0, a1 = Math.PI * 2) => {
        g.strokeStyle = c;
        g.lineWidth = lw;
        g.beginPath();
        g.arc(x, y, r * s, a0, a1);
        g.stroke();
      };
      if (kind === 'L') line(g, p, w, ex.length ? `rgba(12,15,18,${n(0)})` : SEAM);
      else if (kind === 'W') line(g, p, 0.022 * s, LIGHT);
      else if (kind === 'R') for (let i = 1; i < p.length; i++) rivets(g, p[i - 1], p[i], 0.042 * s, 0.005 * s, RIV);
      else if (kind === 'S') fill(DARK);
      else if (kind === 'A') fill(`rgba(18,20,23,${n(0)})`);
      else if (kind === 'Q') {
        fill('rgba(170,178,182,0.035)');
        line(g, p, w, SEAM, true);
        const cx = p.reduce((m, q) => m + q[0], 0) / p.length, cy = p.reduce((m, q) => m + q[1], 0) / p.length;
        const inner = p.map((q): P2 => [q[0] + Math.sign(cx - q[0]) * 0.028 * s, q[1] + Math.sign(cy - q[1]) * 0.028 * s]);
        inner.forEach((q, i) => rivets(g, q, inner[(i + 1) % inner.length], 0.045 * s, 0.0048 * s, RIV));
      } else if (kind === 'C') {
        circle(n(0) * 0.5, 'rgba(160,168,172,0.16)', n(0) * s);
        circle(n(0), SEAM);
        g.fillStyle = RIV;
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          g.fillRect(x + Math.cos(a) * n(0) * 0.8 * s - 1, y + Math.sin(a) * n(0) * 0.8 * s - 1, 2, 2);
        }
        // (a worn, bright edge on the side the air meets)
        circle(n(0) * 1.06, 'rgba(205,212,214,0.4)', w, Math.PI * 1.1, Math.PI * 1.7);
      } else if (kind === 'O') circle(n(0), LIGHT, 0.014 * s);
      else if (kind === 'D') {
        g.save();
        g.translate(x, y);
        g.scale(1, n(1) / n(0));
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, n(0) * s);
        gr.addColorStop(0, `rgba(22,19,16,${n(2)})`);
        gr.addColorStop(1, 'rgba(22,19,16,0)');
        g.fillStyle = gr;
        g.fillRect(-n(0) * s, -n(0) * s, 2 * n(0) * s, 2 * n(0) * s);
        g.restore();
      } else if (kind === 'G') {
        const x0 = Math.min(p[0][0], p[1][0]), y0 = Math.min(p[0][1], p[1][1]), ww = Math.abs(p[1][0] - p[0][0]), hh = Math.abs(p[1][1] - p[0][1]);
        g.fillStyle = DARK;
        g.fillRect(x0, y0, ww, hh);
        g.fillStyle = 'rgba(112,120,126,0.6)';
        for (let i = 1; i < n(0); i++) g.fillRect(x0 + (ww * i) / n(0) - 0.005 * s, y0, 0.01 * s, hh);
        for (let i = 1; i < n(1); i++) g.fillRect(x0, y0 + (hh * i) / n(1) - 0.005 * s, ww, 0.01 * s);
        line(g, [[x0, y0], [x0 + ww, y0], [x0 + ww, y0 + hh], [x0, y0 + hh]], w * 1.4, SEAM, true);
      } else if (kind === 'Z') {
        const [x1, y1] = p[1], l = Math.hypot(x1 - x, y1 - y), ox = (-(y1 - y) / l) * 0.007 * s, oy = ((x1 - x) / l) * 0.007 * s, e = 0.014 * s;
        for (const k of [-1, 1]) line(g, [[x + ox * k, y + oy * k], [x1 + ox * k, y1 + oy * k]], 0.005 * s, 'rgba(12,15,18,0.34)');
        line(g, [[x1 - e, y1 - e], [x1 + e, y1 - e], [x1 + e, y1 + e], [x1 - e, y1 + e]], 0.005 * s, 'rgba(12,15,18,0.4)', true);
      } else if (kind === 'P') {
        fill(`rgba(206,208,204,${n(0)})`);
        line(g, p, w * 0.7, 'rgba(12,15,18,0.28)', true);
      } else if (kind === 'M') {
        fill('rgba(134,128,116,0.92)');
        line(g, p, w, SEAM, true);
        const [a, b, c, d] = p, at = (u: number, k: number): P2 => [(a[0] * (1 - u) + b[0] * u) * (1 - k) + (d[0] * (1 - u) + c[0] * u) * k, (a[1] * (1 - u) + b[1] * u) * (1 - k) + (d[1] * (1 - u) + c[1] * u) * k];
        for (const u of [0.12, 0.26, 0.74, 0.88]) rivets(g, at(u, 0.1), at(u, 0.95), 0.03 * s, 0.005 * s, RIV);
      } else if (kind === 'N') {
        g.save();
        g.translate(x, y);
        g.rotate((sx * n(0) * Math.PI) / 180);
        g.fillStyle = 'rgba(49,46,41,0.7)';
        g.font = `bold ${(ex[2] ?? 0.06) * s}px "Arial Narrow", Arial, sans-serif`;
        g.textAlign = 'center';
        g.fillText(words[n(1)], 0, 0);
        g.restore();
      }
    }
  }
}

/** The sides' stencils, once the left side has been copied to the right (they read correctly on both). */
export function paintText16(L: Livery, list: readonly (readonly [string, number, number, number])[] = TEXT16): void {
  // (each line is written eight times as large on a canvas of its own and halved three times: at a few pixels' height the browser
  // squeezes and spaces the letters unevenly, and shrunk in one go they lose strokes)
  for (const [text, z, y, h] of list) {
    const px = h * L.ps, w = Math.ceil(px * text.length * 0.8 + 4), t = Math.ceil(px * 1.6);
    const sheet = (k: number) => {
      const c = document.createElement('canvas');
      c.width = w * k;
      c.height = t * k;
      return { c, g: c.getContext('2d')! };
    };
    let a = sheet(8);
    stencil(a.g, text, w * 4, t * 4, px * 8, 'rgba(47,44,39,0.85)');
    for (const k of [4, 2, 1]) {
      const b = sheet(k);
      b.g.drawImage(a.c, 0, 0, w * k, t * k);
      a = b;
    }
    L.sideDraw(z, y, (g, x, yy) => g.drawImage(a.c, Math.round(x - w / 2), Math.round(yy - t / 2)));
  }

}

// ---------------------------------------------------------------------------
// the parts that stand off the skin
// ---------------------------------------------------------------------------

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface F16Place {
  /** adds a piece in the jet's paint */
  skin: (g: THREE.BufferGeometry) => void;
  /** the body's surface as lofted: its top and belly at (z, x), its half width at (z, y) */
  top: (z: number, x: number) => number;
  under: (z: number, x: number) => number;
  side: (z: number, y: number) => number;
  /** the canopy's half width and its sill's height */
  canopyW: (z: number) => number;
  rail: (z: number) => number;
}

/** A grid of nu x nv faces over u, v = 0..1, turned to face `out`. Faceted, or smooth. */
export const sheet = (nu: number, nv: number, out: THREE.Vector3, f: (u: number, v: number) => THREE.Vector3, smooth = false): THREE.BufferGeometry => {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv), a = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) {
    const q = f(a.getX(i) + 0.5, a.getY(i) + 0.5);
    a.setXYZ(i, q.x, q.y, q.z);
  }
  g.computeVertexNormals();
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  let k = 0;
  for (let i = 0; i < n.count; i++) k += n.getX(i) * out.x + n.getY(i) * out.y + n.getZ(i) * out.z;
  if (k < 0) {
    const ix = Array.from(g.index!.array);
    for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
    g.setIndex(ix);
    g.computeVertexNormals();
  }
  if (smooth) return strip(g);
  const h = g.toNonIndexed();
  h.computeVertexNormals();
  return strip(h);
};
/** A low box on the body's side (sx: which), z0..z1 and y0..y1, standing `lift` off the skin (0 at its front .. 1 at its back); its
 * front left open where asked */
const onSide = (p: F16Place, sx: number, z0: number, z1: number, y0: number, y1: number, lift: (t: number) => number, open = false): THREE.BufferGeometry[] => {
  const at = (t: number, v: number, k: number) => { const z = z0 + t * (z1 - z0), y = y0 + v * (y1 - y0); return V(sx * (p.side(z, y) - 0.004 + (lift(t) + 0.004) * k), y, z); };
  const g = [sheet(8, 4, V(sx, 0, 0), (u, v) => at(u, v, 1)), sheet(8, 1, V(0, -1, 0), (u, v) => at(u, 0, v)), sheet(8, 1, V(0, 1, 0), (u, v) => at(u, 1, v)), sheet(4, 1, V(0, 0, 1), (u, v) => at(1, u, v))];
  if (!open) g.push(sheet(4, 1, V(0, 0, -1), (u, v) => at(0, u, v)));
  return g;
};

const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => strip(new THREE.SphereGeometry(1, 16, 10).scale(rx, ry, rz).translate(x, y, z));
const box = (x: number, y: number, z: number, w: number, h: number, d: number, r = 0.006, tilt = 0) => {
  const g = Math.min(w, h, d) < 0.013 || Math.max(w, h, d) < 0.05 ? new THREE.BoxGeometry(w, h, d) : roundBox(w, h, d, r, 1);
  if (tilt) g.rotateX(tilt);
  return strip(g.translate(x, y, z));
};

export function buildDetails16(v: AirframeVisual, p: F16Place): void {
  const pm = partMaterials();
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = v.addMesh(g, m);
    o.userData.detail = true;
    return o;
  };
  const skin: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], pale: THREE.BufferGeometry[] = [], hollow: THREE.BufferGeometry[] = [], rods: THREE.BufferGeometry[] = [], lamp: THREE.BufferGeometry[] = [], joint: THREE.BufferGeometry[] = [];
  /** a thin upright plate: its outline in (z, y), standing at x */
  const plate = (x: number, w: number, pts: P2[]) => {
    const s = new THREE.Shape();
    pts.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
    s.closePath();
    return strip(new THREE.ExtrudeGeometry(s, { depth: w - 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }).translate(0, 0, 0.004 - w / 2).rotateY(-Math.PI / 2).translate(x, 0, 0));
  };
  // four long low blades side by side ahead of the windscreen (the radar interrogator's), ramped at both ends
  for (const x of [-0.215, -0.075, 0.075, 0.215]) {
    const y = (z: number) => p.top(z, x);
    skin.push(plate(x, 0.026, [[-5.39, y(-5.39) - 0.01], [-5.06, y(-5.06) - 0.01], [-5.11, y(-5.11) + 0.044], [-5.29, y(-5.29) + 0.044]]));
  }
  // the long pitot on the nose: a collar, a tapering tube and a slim pointed one ahead of it (91-364; War Thunder's model)
  {
    const at = (t: number) => V(0, -0.197 - 0.033 * t, -7.35 - 0.62 * t);
    for (const [a, b, ra, rb] of [[0, 0.13, 0.027, 0.024], [0.13, 0.56, 0.019, 0.016], [0.56, 0.62, 0.018, 0.012], [0.62, 0.86, 0.011, 0.0095], [0.86, 1, 0.0095, 0.003]]) pale.push(rod(at(a), at(b), ra, rb, 14));
  }
  for (const sx of [-1, 1]) {
    // the angle-of-attack cones on the radome's sides
    const z = -5.75, y = -0.04;
    {
      const at = V(sx * (p.side(z, y) - 0.004), y, z), dir = V(sx, -0.12, -0.35).normalize();
      metal.push(rod(at, at.clone().addScaledVector(dir, 0.012), 0.02, 0.018, 14), rod(at, at.clone().addScaledVector(dir, 0.145), 0.013, 0.0035, 12));
    }
    // the teardrop warning antennas on the cheeks: round ahead, running out to a point aft, and lying on the skin all the way
    skin.push(sheet(26, 14, V(sx, 0, 0), (w, v) => {
      const u = w * w * (1.6 - 0.6 * w), zz = CHEEK.z0 + u * (CHEEK.z1 - CHEEK.z0), a = (v - 0.5) * Math.PI, k = cheek(u), yy = CHEEK.y + Math.sin(a) * CHEEK.r * k;
      return V(sx * (p.side(zz, yy) - 0.003 + Math.cos(a) * CHEEK.out * k), yy, zz);
    }, true));
    // the position light's long teardrop blister high on the intake's side: blunter ahead, the lens in its front half
    // (a small metal cap ahead of the lens and a long metal tail behind it: 92-0893's, measured on a side-on photograph)
    const at = V(sx * (p.side(LIGHT_Z, LIGHT_Y) + 0.004), LIGHT_Y, LIGHT_Z);
    lamp.push(...[[[0.002, -0.161], [0.014, -0.157], [0.0235, -0.143], [0.0255, -0.13], [0.0235, -0.13]], [[0.0255, -0.009], [0.0285, -0.009], [0.0285, 0.03], [0.0255, 0.08], [0.018, 0.14], [0.008, 0.183], [0.002, 0.197]]].map((q) =>
      strip(lathe(q as P2[], 18).scale(1.35, 1, 1).translate(at.x, at.y, at.z))));
    // the light's panel: a plate 3 mm proud of the skin, square with round corners ahead and running out to a rounded point behind, and
    // the dark joint round it (measured on 92-0893's photograph; War Thunder's model has the same). Its own piece, so the joint is
    // a clean line where the shoulder turns over
    {
      const { z0, z1, h } = PLATE, over = (z: number, y: number, up: number) => V(sx * (p.side(z, y) + up), y, z);
      /** half its height at z, and the middle of that */
      const half = (z: number) => {
        const f = Math.min(1, Math.max(0, (z - z0) / 0.07)), q = Math.min(1, Math.max(0, (z1 - z) / 0.26));
        return h * Math.pow(1 - Math.pow(1 - f, 2.6), 1 / 2.6) * Math.pow(1 - Math.pow(1 - q, 1.9), 1 / 1.6);
      };
      const mid = (z: number) => PLATE.y - 0.008 * Math.max(0, (z + 2.75) / 0.31);
      // (closer together at both ends, where it turns)
      const zs = [...Array.from({ length: 10 }, (_, i) => z0 + 0.07 * Math.pow(i / 10, 2.6)), ...Array.from({ length: 12 }, (_, i) => z0 + 0.07 + ((z1 - z0 - 0.33) * i) / 12), ...Array.from({ length: 15 }, (_, i) => z1 - 0.26 * Math.pow(1 - i / 14, 1.6))], n = zs.length - 1;
      skin.push(sheet(n, 14, V(sx, 0, 0), (w, v) => {
        const i = Math.round(w * n), z = zs[i], s = v * 2 - 1;
        return over(z, mid(z) + Math.sign(s) * Math.pow(Math.abs(s), 0.6) * half(z), v <= 0 || v >= 1 || i === 0 || i === n ? -0.002 : 0.003);
      }, true));
      const rim: P2[] = [...zs.map((z): P2 => [z, mid(z) + half(z)]), ...zs.slice(1, -1).reverse().map((z): P2 => [z, mid(z) - half(z)])], m = rim.length;
      joint.push(sheet(m, 1, V(sx, 0, 0), (w, v) => {
        const i = Math.round(w * m) % m, q = rim[i], a = rim[(i + m - 1) % m], b = rim[(i + 1) % m], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = v > 0.5 ? 0.0055 : -0.001;
        return over(q[0] - ((b[1] - a[1]) / l) * o, q[1] + ((b[0] - a[0]) / l) * o, 0.0012);
      }));
    }
    // on the trunk's sides behind the main gear, an air scoop: a flat box open ahead, sinking into the skin behind (the photograph of
    // a real C at Peterson; measured on War Thunder's model, its size to 1 cm)
    {
      const z0 = 1.525, z1 = 1.78, y0 = -0.352, y1 = -0.196, up = (t: number) => 0.048 * (1 - t);
      skin.push(...onSide(p, sx, z0, z1, y0, y1, up, true));
      // (its mouth: dark, a little way in, and lined, so that nothing shows between the two)
      hollow.push(...onSide(p, sx, z0 + 0.001, z0 + 0.06, y0 + 0.001, y1 - 0.001, (t) => up((0.001 + 0.059 * t) / (z1 - z0)) - 0.001, true));
      hollow.push(...onSide(p, sx, z0 + 0.012, z0 + 0.06, y0 + 0.004, y1 - 0.004, () => 0.033));
    }
    // under the left strake, beside the gap over the intake, a small scoop (92-0893 and 91-0418, Wikimedia Commons; War Thunder's
    // model); under the right one the air temperature probe on its short post (the model; a photograph shows its red cover)
    if (sx > 0) {
      skin.push(box(0.74, -0.1, -2.12, 0.012, 0.09, 0.035, 0.003), box(0.74, -0.145, -2.13, 0.022, 0.018, 0.075, 0.004));
    } else {
      // a short open tube, its mouth forward, and ahead of it a flat swept vane standing down from the skin (War Thunder's
      // model; GUESS: sizes to about 1 cm)
      const x = 0.74, z = -2.38, y = -0.07;
      const tube = new THREE.CylinderGeometry(0.038, 0.036, 0.08, 14, 1, true).rotateX(Math.PI / 2);
      const tail = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.036, 0.13, 0.036).rotateX(Math.PI / 2);
      const back = new THREE.CircleGeometry(0.036, 14).rotateY(Math.PI);
      skin.push(strip(tube.translate(sx * x, y - 0.018, z)), strip(tail.translate(sx * x, y - 0.018, z + 0.04)));
      metal.push(strip(back.translate(sx * x, y - 0.018, z - 0.02)));
      {
        // the vane: a flat swept plate lying a few cm under the sloping skin, broad and swept
        const s = new THREE.Shape();
        ([[0.0, -0.01], [0.02, -0.15], [0.1, -0.17], [0.12, -0.04]] as P2[]).forEach(([a, b], i) => (i ? s.lineTo(sx * a, b) : s.moveTo(sx * a, b)));
        skin.push(strip(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false }).rotateX(Math.PI / 2).rotateZ(-sx * 0.5).translate(sx * x, y - 0.012, z)));
      }
      skin.push(plate(sx * x, 0.02, [[z - 0.06, y + 0.03], [z - 0.05, y + 0.0], [z + 0.08, y + 0.0], [z + 0.1, y + 0.03]]));
    }
    // static wicks: wing, stabilator
    for (const x of [3.75, 4.1, 4.42]) rods.push(rod(V(sx * x, 0.066, WTE(x) - 0.02), V(sx * x, 0.064, WTE(x) + 0.15), 0.006, 0.003, 5));
    // a long low bulge on each side of the fin's housing, and the small square scoop ahead of it
    skin.push(ball(sx * 0.145, 0.936, 4.61, 0.036, 0.03, 0.29), box(sx * 0.15, 0.94, 3.86, 0.034, 0.075, 0.14, 0.008));
  }
  // the stub on the fin's leading edge near the top
  rods.push(rod(V(0, 2.73, 5.43), V(0, 2.73, 5.19), 0.014, 0.012, 8), rod(V(0, 2.73, 5.19), V(0, 2.73, 5.15), 0.012, 0.003, 8));
  // antennas: the tall one ahead of the fin, leaning back, the low one behind the canopy, the one under the trunk, the stub
  // under the nose
  skin.push(plate(0, 0.024, [[1.8, 0.72], [1.95, 0.72], [2.13, 1.04], [2.09, 1.06], [2.02, 1.055]]), plate(0, 0.018, [[-0.64, 0.76], [-0.52, 0.76], [-0.5, 0.845], [-0.55, 0.85]]));
  for (const x of [-0.038, 0.038]) metal.push(box(x, p.under(-5.58, 0) - 0.028, -5.58, 0.01, 0.1, 0.075, 0.002));
  // the air data probe low on the nose's right side: a flat post standing off the skin, on its end a tube pointing ahead
  {
    const z = -5.585, foot = V(p.side(z, -0.172) - 0.006, -0.172, z), end = V(0.546, -0.205, z), d = end.clone().sub(foot);
    pale.push(strip(new THREE.BoxGeometry(d.length(), 0.012, 0.085).rotateZ(Math.atan2(d.y, d.x)).translate((foot.x + end.x) / 2, (foot.y + end.y) / 2, z)));
    pale.push(rod(end.clone().add(V(0, 0, 0.07)), end.clone().add(V(0, 0, 0.05)), 0.004, 0.012, 12), rod(end.clone().add(V(0, 0, 0.05)), end.clone().add(V(0, 0, -0.07)), 0.012, 0.012, 12), rod(end.clone().add(V(0, 0, -0.07)), end.clone().add(V(0, 0, -0.21)), 0.0095, 0.008, 12));
  }
  // the small dark scoop on the right side, below the ejection seat's triangle (91-364; War Thunder's model)
  // (open ahead and matt: its closed metal front caught a low sun like a mirror)
  hollow.push(...onSide(p, 1, -2.82, -2.69, 0.13, 0.197, (t) => 0.018 + 0.012 * (1 - t), true));
  // the wedge-shaped scoop low on the left side, just ahead of the main gear's door: a point ahead, an open face behind (measured on
  // the photograph of 92-0893; War Thunder's model has it too. GUESS: how far in it reaches, about 5 cm)
  {
    const on = (z: number, y: number, out = 0) => V(-(p.side(z, y) + out), y, z);
    const belly = (x: number, z: number, out: number) => V(-x, p.under(z, x) - out, z);
    // (a short slanting edge ahead; aft its rim runs from the side down round the corner to the belly, deepest near the middle)
    const a = belly(0.35, -0.59, -0.004), b = on(-0.53, -0.8, -0.004);
    const top = on(-0.322, -0.728, -0.002), rim = [top, V(top.x + 0.022, -0.826, -0.325), V(-0.425, -0.918, -0.335), V(-0.29, p.under(-0.345, 0.29) - 0.052, -0.345), belly(0.24, -0.32, -0.004)];
    const mid = rim.reduce((m, q) => m.add(q), V(0, 0, 0)).divideScalar(rim.length), core = V(-0.32, -0.78, -0.43);
    const tri = (...q: THREE.Vector3[]) => {
      const n = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0])), c = q[0].clone().add(q[1]).add(q[2]).divideScalar(3).sub(core);
      const g = new THREE.BufferGeometry().setFromPoints(n.dot(c) < 0 ? [q[0], q[2], q[1]] : q);
      g.computeVertexNormals();
      return strip(g);
    };
    skin.push(tri(b, rim[0], rim[1]), tri(b, rim[1], rim[2]), tri(a, b, rim[2]), tri(a, rim[2], rim[3]), tri(a, rim[3], rim[4]));
    // (its rim, and the dark inside a little way in)
    const hole = rim.map((q) => q.clone().lerp(mid, 0.12)), end = mid.clone().lerp(core, 0.5), deep = hole.map((q) => q.clone().lerp(end, 0.45));
    rim.forEach((q, i) => {
      const j = (i + 1) % rim.length;
      skin.push(tri(q, rim[j], hole[j]), tri(q, hole[j], hole[i]));
      hollow.push(tri(hole[i], hole[j], deep[j]), tri(hole[i], deep[j], deep[i]), tri(deep[i], deep[j], end));
    });
  }
  p.skin(join(skin));
  add(join(metal), pm.antenna);
  add(join(pale), new THREE.MeshStandardMaterial({ color: 0x8c9295, roughness: 0.5, metalness: 0.25 }));
  add(join(hollow), new THREE.MeshStandardMaterial({ color: 0x17191b, roughness: 0.9, side: THREE.DoubleSide }));
  add(join(lamp), new THREE.MeshStandardMaterial({ color: 0xa3a7a8, roughness: 0.45, metalness: 0.35 }));
  add(join(joint), new THREE.MeshStandardMaterial({ color: 0x3f4448, roughness: 0.8 }));
  add(join(rods), pm.rubber);

  // --- the gun's port in the left strake, just behind the canopy's hoop: a short dark opening, square in front and round
  // behind, two slots aft of it, and the long bulge over the barrels running out behind them
  {
    const y0 = 0.25;
    /** the bulge's height over the skin at z, k = -1..1 across it */
    const bulge = (z: number, k: number) => 0.11 * sstep(-2.53, -2.33, z) * Math.pow(1 - sstep(-2.3, -1.55, z), 1.2) * (1 - k * k);
    const half = (z: number) => 0.064 * (1 - 0.6 * sstep(-2.35, -1.55, z));
    /** a patch lying on the skin (lifted by `up`), z0..z1 and k0..k1 across the bulge */
    const patch = (z0: number, z1: number, k0: number, k1: number, nz: number, nk: number, up: number) => {
      const g = new THREE.PlaneGeometry(1, 1, nz, nk), a = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) {
        const z = z0 + (a.getX(i) + 0.5) * (z1 - z0), k = k0 + (a.getY(i) + 0.5) * (k1 - k0), y = y0 + k * half(z);
        a.setXYZ(i, -(p.side(z, y) + bulge(z, k) + up), y, z);
      }
      g.computeVertexNormals();
      return strip(g);
    };
    p.skin(patch(-2.53, -1.55, -1, 1, 40, 10, 0.0015));
    const open = new THREE.Shape();
    open.moveTo(-2.84, -0.045);
    open.lineTo(-2.86, 0.035);
    open.quadraticCurveTo(-2.7, 0.06, -2.56, 0.054);
    open.quadraticCurveTo(-2.48, 0.05, -2.48, 0);
    open.quadraticCurveTo(-2.49, -0.055, -2.6, -0.06);
    open.closePath();
    // (laid on the skin: the shape's x is z, its y is height)
    const lay = (z: number, dy: number, up: number) => V(-(p.side(z, y0 + dy) + bulge(z, dy / half(z)) + up), y0 + dy, z);
    const hole = new THREE.ShapeGeometry(open, 10), a = hole.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) {
      const q = lay(a.getX(i), a.getY(i), 0.006);
      a.setXYZ(i, q.x, q.y, q.z);
    }
    hole.computeVertexNormals();
    const black = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.9, side: THREE.DoubleSide });
    add(join([strip(hole), ...[-2.445, -2.395].map((z) => patch(z, z + 0.024, -0.6, 0.6, 1, 8, 0.004))]), black);
    const rim = open.getPoints(10).slice(0, -1).map((q) => lay(q.x, q.y, 0.003));
    p.skin(strip(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 60, 0.006, 6, true)));
    const barrels: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 6; k++) {
      const an = (k / 6) * Math.PI * 2, x = -p.side(-2.6, y0) + 0.004 + Math.cos(an) * 0.018, h = y0 + Math.sin(an) * 0.026;
      barrels.push(rod(V(x, h, -2.64), V(x, h, -2.49), 0.009, 0.009, 8));
    }
    add(join(barrels), pm.darkMetal);
  }

  launchers(v, p, pm.rubber);
  hook(v, p, pm);
}

/** LAU-129 launchers on the wingtips: a long beam with a rounded nose, its rail and clips on the outboard face. */
function launchers(v: AirframeVisual, p: F16Place, dark: THREE.Material): void {
  // (fore and aft within 1 cm of a side-on photograph of 92-0893, where War Thunder's model has them too)
  const clips: THREE.BufferGeometry[] = [], Z0 = 0.71, Z1 = 3.39, Y = 0.05;
  for (const sx of [-1, 1]) {
    p.skin(loftProfile({
      stations: stations(Z0, Z1, 26, 0.5, 0.3),
      profile: (z) => {
        const u = Math.min(1, Math.max(0, (z - Z0) / 0.34)), k = Math.sqrt(Math.max(0.01, 1 - (1 - u) * (1 - u)));
        const t = z > Z1 - 0.18 ? 1 - ((z - Z1 + 0.18) / 0.18) * 0.25 : 1;
        const c = sx * 4.69, w = 0.034 * (0.55 + 0.45 * k) * t, h = 0.062 * (0.2 + 0.8 * k) * t;
        return [[c - w, Y - h], [c + w, Y - h], [c + w, Y + h], [c - w, Y + h]] as P2[];
      },
      sub: 1, full: true, capStart: true, capEnd: true,
    }));
    p.skin(join([box(sx * 4.725, Y - 0.046, Z0 + 1.37, 0.016, 0.03, 2.3, 0.003), box(sx * 4.725, Y + 0.046, Z0 + 1.37, 0.016, 0.02, 2.3, 0.003)]));
    for (const z of [0.52, 1.12, 1.82, 2.37]) clips.push(box(sx * 4.726, Y, Z0 + z, 0.008, 0.05, 0.07));
  }
  v.addMesh(join(clips), dark).userData.detail = true;
}

/** The arresting hook under the engine: a flat spring arm that swings down on its hinge, its shoe turned down. */
function hook(v: AirframeVisual, p: F16Place, pm: ReturnType<typeof partMaterials>): void {
  // (body grey, its foot darker: War Thunder's model; on 91-380 only the slot it lies in looks dark)
  const arm = new THREE.MeshStandardMaterial({ color: 0x787d80, roughness: 0.55, metalness: 0.25 }), foot = new THREE.MeshStandardMaterial({ color: 0x4c5053, roughness: 0.5, metalness: 0.5 });
  // (its foot 4.84 m back, a hand's breadth ahead of where the belly runs up to the nozzle: photograph of 92-0893)
  const H = V(0, -0.775, 3.42), TIP = V(0, -0.71, 4.78);
  const pivot = new THREE.Group();
  pivot.position.copy(H);
  v.body.add(pivot);
  const len = H.distanceTo(TIP);
  const lie = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), TIP.clone().sub(H).normalize());
  const put = (g: THREE.BufferGeometry, m: THREE.Material) => {
    v.addMesh(g.applyQuaternion(lie), m, pivot).userData.detail = true;
  };
  put(join([box(0, 0, len * 0.46, 0.055, 0.026, len * 0.92, 0.008), strip(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 14).rotateZ(Math.PI / 2)), box(0, 0.004, len * 0.5, 0.075, 0.03, 0.12, 0.006)]), arm);
  const s = new THREE.Shape();
  s.moveTo(-0.15, 0.014);
  s.lineTo(0.02, 0.028);
  s.quadraticCurveTo(0.075, 0.005, 0.055, -0.06);
  s.lineTo(0.028, -0.053);
  s.quadraticCurveTo(0.024, -0.016, -0.035, -0.018);
  s.lineTo(-0.15, -0.014);
  s.closePath();
  put(strip(new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).translate(0, 0, -0.03).rotateY(-Math.PI / 2).translate(0, 0, len)), foot);
  // either side of its foot a raised plate on the belly, rising from a slanting front (War Thunder's model; GUESS: 2 cm thick)
  for (const sx of [-1, 1]) {
    const z0 = 4.4, z1 = 4.95, x0 = 0.062, at = (u: number, v2: number, k: number) => {
      const z = z0 + u * (z1 - z0), x = x0 + v2 * (0.02 + 0.158 * Math.min(1, u / 0.36));
      return V(sx * x, p.under(z, x) + 0.004 - (0.004 + 0.02 * Math.min(1, u / 0.3)) * k, z);
    };
    p.skin(join([sheet(10, 6, V(0, -1, 0), (u, q) => at(u, q, 1)), sheet(10, 1, V(-sx, 0, 0), (u, q) => at(u, 0, q)), sheet(10, 1, V(sx, 0, 0), (u, q) => at(u, 1, q)), sheet(6, 1, V(0, 0, 1), (u, q) => at(1, u, q))]));
  }
  // the plates either side of its hinge
  v.addMesh(join([box(0.068, -0.765, 3.42, 0.02, 0.08, 0.2, 0.005), box(-0.068, -0.765, 3.42, 0.02, 0.08, 0.2, 0.005)]), pm.darkMetal).userData.detail = true;
  v.movers.push({ pivot, axis: V(1, 0, 0), maxDeg: 60, drive: 'hook', secs: 1.2, k: 0, show: [], tip: TIP });
}

/** The wheels' faces: the mains' ring of twelve cooling holes round a dark cap, the nose wheel's bolts round its nut. Takes the
 * lamps off the nose leg (the F-16's are on the nose door, see gearDoors16). */
export function wheels16(v: AirframeVisual): void {
  const pm = partMaterials(), face = new THREE.MeshStandardMaterial({ color: 0xb3b5b0, roughness: 0.52, metalness: 0.15 }), bright = new THREE.MeshStandardMaterial({ color: 0x85898b, roughness: 0.4, metalness: 0.6 });
  const put = (w: THREE.Object3D, g: THREE.BufferGeometry[], m: THREE.Material) => {
    const o = new THREE.Mesh(join(g), m);
    o.userData.detail = true;
    w.add(o);
  };
  for (const leg of v.gear) {
    if (!leg.rig) continue;
    const s0 = Math.sign(leg.rig.hinge.x), R = leg.rig.wheelR * 0.6;
    if (!s0) {
      const i = leg.pivot.children.findIndex((c) => (c as THREE.Mesh).material === pm.lens);
      if (i > 0) leg.pivot.remove(...leg.pivot.children.slice(i - 1, i + 2));
    }
    for (const w of leg.rig.wheels) {
      // (its tyre stays; the hub every plain wheel gets makes way for a cast one)
      for (const c of [...w.children]) if ((c as THREE.Mesh).material !== pm.tire) w.remove(c);
      for (const s of s0 ? [s0] : [1, -1]) {
        const c = s0
          ? castWheel({ R, hw: 0.11, s, holes: 13, at: 0.6, size: [0.07, 0.125], egg: 0.4, face: 0.6, edge: 0.79, bolts: 13, boltAt: 0.755 })
          : castWheel({ R, hw: 0.075, s, holes: 8, at: 0.6, size: [0.062, 0.062], face: 0.62, edge: 0.8, bolts: 8, boltAt: 0.42 });
        const f = c.face, turn = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2));
        const steps = (p: P2[]) => turn(lathe([...p].reverse(), 36));
        put(w, [c.cast, steps(s0 ? [[R * 0.2, f + 0.006], [R * 0.34, f + 0.005], [R * 0.36, f - 0.001]] : [[R * 0.1, f + 0.012], [R * 0.24, f + 0.011], [R * 0.31, f - 0.001]])], face);
        put(w, [c.bolts], bright);
        put(w, [c.well], pm.rubber);
        // the cap over the axle's nut: six-sided, dark on the main wheel
        put(w, [turn(new THREE.CylinderGeometry(R * (s0 ? 0.2 : 0.13), R * (s0 ? 0.235 : 0.15), 0.026, 6).rotateX(Math.PI / 2).translate(0, 0, f + 0.015)), turn(new THREE.CylinderGeometry(R * 0.07, R * 0.07, 0.01, 12).rotateX(Math.PI / 2).translate(0, 0, f + 0.031))], s0 ? pm.antenna : bright);
      }
    }
  }
}
