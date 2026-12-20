// The F-16C's small details: what shows on the player's 3D model ("F-16C (Block 50) Fighting Falcon", Sketchfab)
// close up. Panel lines, rivets, doors, vents, caps and lettering are listed here in metres (body frame) and drawn
// by our own code; the raised parts, the gear's doors, the hook and the cockpit's fittings are small meshes of ours.
// That model was only looked at in its viewer: none of its mesh, textures or artwork is used, and its unit badges
// are left out.
// GUESS: every position here is by eye, good to about 5 cm, scaled on the real jet's published sizes.

import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, Livery, line, rivets, join, strip, roundBox, lathe, rod, loftProfile, stations, sstep } from './kit';
import { blade, probe, partMaterials } from './parts';

/**
 * One painted detail: canvas (T top, B bottom: x, z pairs; S sides: z, y pairs), side (0 both, else that side only),
 * kind, points, extra numbers.
 * L seam, W light line, R rivet row, Q riveted door, C round cap (r), O light ring (r), S dark opening, A faint dark
 * patch (strength), G grille (columns, rows), X block of small dark writing (length), H the same in light grey
 * (length), D soot (rx, rz, strength), N NO STEP (angle, deg)
 */
export type Detail16 = readonly [string, number, string, readonly number[], (readonly number[])?];

const WLE = (x: number) => -0.97 + (x - 1.4) * 0.839;
const WTE = (_x: number) => 2.82;
/** where the radome ends (off a side-on photograph of a real Block 50) */
export const RADOME_Z = -5.61;
/** the position lights' place on the intake's sides: 40 cm behind the lip (the same photograph; the 3D models have them 28 cm further aft) */
export const LIGHT_Z = -2.835;
/** the flaperon's chord: wide at the root, about half that at its outer end (by eye from the 3D model) */
export const flaperonChord = (x: number) => 0.92 - (x - 1.42) * 0.193;
const FH = (x: number) => WTE(x) - flaperonChord(x);
const LEF = (x: number) => WLE(x) + 0.17 * (WTE(x) - WLE(x));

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
    d.push([c, 0, 'L', [1.42, -0.5, 1.42, 1.85]], [c, 0, 'R', [1.48, -0.3, 1.48, 1.75]]);
    // the stabilators: the spar's line, rivets round the edges
    // (a light sealed seam behind the leading edge: photograph of 91-343, Wikimedia Commons)
    d.push([c, 0, 'R', [1.2, 4.43, 2.7, 5.78]], [c, 0, 'R', [1.2, 6.38, 2.3, 6.38]], [c, 0, 'W', [1.1, 4.5, 2.66, 5.72]], [c, 0, 'R', [1.1, 4.58, 2.64, 5.79]]);
    for (const x of [1.45, 1.85, 2.25]) d.push([c, 0, 'R', [x, 4.07 + (x - 1.05) * 0.897 + 0.55, x, 6.34]]);
  }
  for (const z of [-4.15, -3.3, -1.75, -0.95, 0.43, 1.42, 2.35, 3.55, 4.5, 5.35]) {
    d.push(['S', 0, 'L', [z, -0.86, z, 0.66]], ['S', 0, 'R', [z + 0.045, -0.84, z + 0.045, 0.62]]);
    d.push(['B', 0, 'L', [0, z, 0.62, z]], ['B', 0, 'R', [0.02, z + 0.045, 0.6, z + 0.045]]);
    if (z > -1.5) d.push(['T', 0, 'L', [0, z, 1.06, z]], ['T', 0, 'R', [0.02, z + 0.045, 1.04, z + 0.045]]);
  }
  // the many little openings and covers under the forebody and along the flat edges by the wing
  for (let i = 0; i < 30; i++) {
    const z = -4.95 + i * 0.05, x = 0.07 + ((i * 37) % 31) * 0.011, w = 0.02 + ((i * 13) % 5) * 0.008, l = 0.02 + ((i * 7) % 4) * 0.012;
    if (Math.hypot(x, z + 4.2) > 0.24 && Math.hypot(x * 1.2, z + 4.72) > 0.26) d.push(['B', i % 2 ? 1 : -1, 'A', [x, z, x + w, z, x + w, z + l, x, z + l], [0.6]]);
  }
  for (let i = 0; i < 24; i++) {
    const z = -4.5 + i * 0.3 + ((i * 11) % 7) * 0.02, y = -0.2 - ((i * 5) % 4) * 0.025, l = 0.05 + ((i * 7) % 5) * 0.02;
    // (none on the plain wall between the intake and the belly)
    if (z < 3.4 && (z + l < -3.4 || z > -1.7)) d.push(['S', 0, 'A', [z, y, z + l, y, z + l, y + 0.045, z, y + 0.045], [0.5]]);
  }
  return d;
}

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
  ['T', 0, 'L', [0.06, -6.35, 0.09, -5.8]],
  ['T', 0, 'L', [0.17, -6.3, 0.25, -5.82]],
  ['S', 0, 'L', [-6.35, 0.0, -5.82, 0.09]],
  ['S', 0, 'L', [-6.3, -0.2, -5.82, -0.165]],
  // (round each of the interrogator's four blades, its base plate)
  ['T', 0, 'L', [0.035, -5.4, 0.075, -5.46, 0.115, -5.4, 0.115, -5.06, 0.075, -5.0, 0.035, -5.06, 0.035, -5.4]],
  ['T', 0, 'L', [0.175, -5.4, 0.215, -5.46, 0.255, -5.4, 0.255, -5.06, 0.215, -5.0, 0.175, -5.06, 0.175, -5.4]],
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
  ['T', 1, 'D', [0.86, -0.9], [0.22, 0.5, 0.75]],
  ['T', -1, 'D', [0.86, -0.25], [0.22, 0.5, 0.75]],
  ['T', 1, 'G', [0.76, -1.0, 0.96, -0.77], [4, 3]],
  ['T', -1, 'G', [0.76, -0.35, 0.96, -0.12], [4, 3]],
  ['T', 0, 'C', [0.98, -1.35], [0.05]],
  ['T', 0, 'L', [0.72, -3.1, 1.0, -2.2, 1.3, -1.1, 1.42, -0.5]],
  ['T', 0, 'R', [0.68, -3.1, 0.96, -2.2, 1.24, -1.1, 1.36, -0.5]],
  // the wing roots' caps, and the aft body's doors beside the fin and over the stabilator's hinge
  ['T', 0, 'C', [1.66, 0.62], [0.07]],
  ['T', 0, 'C', [1.66, 1.05], [0.08]],
  ['T', 0, 'C', [2.12, 0.72], [0.07]],
  ['T', 0, 'C', [1.66, 1.55], [0.06]],
  ['T', 0, 'C', [2.75, 1.3], [0.07]],
  ['T', 0, 'C', [2.2, 1.55], [0.05]],
  ['T', 0, 'N', [2.6, 1.82], [0]],
  ['T', 0, 'N', [2.9, 0.72], [39]],
  ['T', 0, 'Q', [0.22, 3.75, 0.5, 3.75, 0.5, 4.3, 0.22, 4.3]],
  ['T', 0, 'Q', [0.22, 4.62, 0.46, 4.62, 0.44, 5.2, 0.22, 5.2]],
  ['T', 0, 'Q', [0.72, 3.8, 1.0, 3.8, 1.0, 4.35, 0.72, 4.35]],
  ['T', 0, 'L', [0.64, 3.3, 0.64, 5.06]],
  ['T', 0, 'A', [1.5, 5.38, 1.75, 5.38, 1.75, 5.6, 1.5, 5.6], [0.14]],
  ['T', 0, 'A', [1.9, 5.68, 2.05, 5.68, 2.05, 5.98, 1.9, 5.98], [0.12]],
  ['T', 0, 'A', [1.75, 2.28, 2.05, 2.28, 2.05, 2.5, 1.75, 2.5], [0.12]],
  ['T', 0, 'A', [2.9, 2.3, 3.2, 2.3, 3.2, 2.55, 2.9, 2.55], [0.14]],
  // the side under the canopy: stencils, the two round caps ahead of the rescue arrow, small doors
  ['S', 0, 'H', [-3.75, 0.14], [0.4]],
  ['S', 0, 'H', [-3.06, 0.14], [0.3]],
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
  // the intake trunk: the lip's joint, the long seam, its doors and stencils
  ['S', 0, 'R', [-3.13, -0.95, -3.13, -0.56]],
  ['S', 0, 'R', [-2.96, -0.95, -2.96, -0.56]],
  ['S', 0, 'R', [-2.78, -0.95, -2.78, -0.56]],
  ['S', 0, 'L', [-2.58, -0.95, -2.58, -0.55]],
  ['S', 0, 'L', [-2.2, -0.5, 2.9, -0.5]],
  ['S', 0, 'R', [-2.2, -0.54, 2.9, -0.54]],
  // (the position light's panel, its corners round)
  ['S', 0, 'L', Array.from({ length: 49 }, (_, i) => {
    // (round ahead, running out longer and lower behind the light)
    const a = (i / 48) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = (q: number, n: number) => Math.sign(q) * Math.pow(Math.abs(q), 2 / n);
    return c < 0 ? [-2.9 + 0.25 * e(c, 3), -0.432 + 0.092 * e(s, 3)] : [-2.9 + 0.36 * e(c, 1.9), -0.432 + 0.092 * e(s, 1.9)];
  }).flat()],
  // the step where the trunk begins: the rivets along its edge
  ['S', 0, 'R', [-1.765, -0.19, -1.765, -0.08]],
  ['S', 0, 'Q', [-1.55, -0.8, -1.55, -0.58, -1.05, -0.58, -1.05, -0.8]],
  ['S', 0, 'Q', [-0.75, -0.46, -0.75, -0.22, -0.2, -0.22, -0.2, -0.46]],
  ['S', 0, 'H', [-0.48, -0.66], [0.3]],
  ['S', 0, 'X', [-2.0, -0.66], [0.26]],
  ['S', 0, 'Q', [1.5, -0.46, 1.5, -0.16, 2.1, -0.16, 2.1, -0.46]],
  ['S', 0, 'O', [0.85, -0.32], [0.05]],
  ['S', 0, 'O', [1.12, -0.32], [0.05]],
  ['S', 0, 'S', [2.62, -0.36, 2.72, -0.36, 2.72, -0.26, 2.62, -0.26]],
  ['S', 0, 'S', [2.82, -0.36, 2.88, -0.36, 2.88, -0.28, 2.82, -0.28]],
  // the engine bay: big doors, the burnt streak along them, vents
  ['S', 0, 'Q', [2.5, -0.68, 2.5, -0.42, 3.4, -0.4, 3.4, -0.6]],
  ['S', 0, 'Q', [3.65, -0.6, 3.65, -0.24, 4.4, -0.24, 4.4, -0.58]],
  ['S', 0, 'Q', [4.6, -0.54, 4.6, -0.24, 5.25, -0.24, 5.25, -0.48]],
  ['S', 0, 'A', [3.7, -0.36, 5.2, -0.34, 5.2, -0.28, 3.7, -0.29], [0.4]],
  ['S', 0, 'G', [4.02, -0.52, 4.2, -0.42], [4, 2]],
  ['S', 0, 'X', [4.95, -0.16], [0.3]],
  // the warning on the speedbrakes
  ['T', 0, 'X', [0.78, 6.02], [0.17]],
  // the fin's root housing and the fin
  ['S', 0, 'Q', [3.5, 0.76, 3.5, 0.98, 4.0, 1.08, 4.0, 0.76]],
  ['S', 0, 'Q', [4.15, 0.76, 4.15, 1.12, 4.85, 1.12, 4.85, 0.76]],
  // (its back end: two slanting riveted seams and the frame of the end piece)
  ['S', 0, 'R', [5.07, 0.76, 5.58, 1.17]],
  ['S', 0, 'R', [5.1, 0.74, 5.62, 1.16]],
  ['S', 0, 'R', [5.36, 1.02, 5.8, 0.78]],
  ['S', 0, 'L', [5.84, 0.68, 5.84, 1.2]],
  ['S', 0, 'R', [5.865, 0.7, 5.865, 1.18]],
  ['S', 0, 'L', [5.84, 0.945, 6.0, 0.945]],
  ['S', 0, 'L', [3.8, 1.2, 6.05, 1.2]],
  ['S', 0, 'R', [3.9, 1.24, 5.5, 1.24]],
  ['S', 0, 'L', [3.94, 1.22, 5.87, 3.0]],
  ['S', 0, 'R', [4.01, 1.22, 5.93, 3.0]],
  // (the rudder's hinge: a double seam with rivets ahead of it and behind it)
  ['S', 0, 'L', [5.3, 1.22, 6.5, 3.04]],
  ['S', 0, 'L', [5.255, 1.22, 6.45, 3.04]],
  ['S', 0, 'R', [5.27, 1.32, 6.39, 3.02]],
  ['S', 0, 'R', [5.345, 1.22, 6.54, 3.02]],
  ['S', 0, 'R', [4.6, 1.5, 5.58, 1.5]],
  ['S', 0, 'R', [5.0, 1.95, 5.78, 1.95]],
  ['S', 0, 'R', [5.42, 2.4, 6.0, 2.4]],
  ['S', 0, 'L', [5.68, 3.08, 6.9, 3.08]],
  ['S', 0, 'A', [5.72, 1.5, 5.97, 1.5, 5.97, 1.74, 5.72, 1.74], [0.12]],
  // the belly: the dark blister and ringed antenna under the nose, the trunk's lines, the gear's bays
  ['B', 1, 'S', [0, -4.97, 0.11, -4.84, 0.13, -4.72, 0.11, -4.6, 0, -4.47, -0.11, -4.6, -0.13, -4.72, -0.11, -4.84]],
  ['B', 1, 'C', [0, -4.2], [0.17]],
  ['B', 1, 'C', [0, -4.2], [0.09]],
  ['B', 0, 'L', [0.24, -3.0, 0.24, 2.9]],
  ['B', 0, 'R', [0.28, -3.0, 0.28, 2.9]],
  ['B', 0, 'L', [0, -3.0, 0.52, -3.0]],
  // (the gear doors' edges, where f16Gear.ts cuts them out)
  ['B', 1, 'L', [-0.245, -2.6, 0.245, -2.6, 0.245, -1.22, 0.145, -1.12, -0.145, -1.12, -0.245, -1.22, -0.245, -2.6]],
  ['B', 0, 'L', [0.64, -0.28, 0.1, -0.28, 0.1, 1.42, 0.64, 1.42]],
  ['S', 0, 'L', [-0.28, -0.75, -0.28, -0.42, 1.42, -0.42, 1.42, -0.75]],
  ['B', 0, 'Q', [0.1, -1.0, 0.45, -1.0, 0.45, -0.5, 0.1, -0.5]],
  ['B', 0, 'A', [0.14, 1.95, 0.24, 1.95, 0.24, 2.1, 0.14, 2.1], [0.6]],
  ['B', 1, 'C', [0.2, 2.6], [0.06]],
  ['B', 0, 'Q', [0.1, 2.55, 0.44, 2.55, 0.42, 3.4, 0.1, 3.4]],
  // the engine's big doors and the plates either side of the hook
  ['B', 0, 'L', [0.06, 3.7, 0.06, 5.6]],
  ['B', 0, 'Q', [0.1, 3.62, 0.26, 3.62, 0.2, 4.3, 0.1, 4.3]],
  ['B', 0, 'Q', [0.3, 3.7, 0.5, 3.7, 0.48, 4.5, 0.3, 4.5]],
  ['B', 0, 'S', [0.3, 4.72, 0.4, 4.72, 0.4, 4.8, 0.3, 4.8]],
  ['B', 0, 'D', [0.4, 5.1], [0.1, 0.5, 0.4]],
  // the chaff and flare buckets under the flat shelves
  ['B', 0, 'G', [0.74, 3.72, 0.98, 4.0], [5, 6]],
  ['B', 0, 'Q', [0.72, 4.3, 1.0, 4.3, 1.0, 4.9, 0.72, 4.9]],
  // under the wing: the flap drive's covers along the leading edge
  ['B', 0, 'Q', [1.7, -0.1, 2.2, 0.3, 2.14, 0.4, 1.64, 0.0]],
  ['B', 0, 'Q', [2.3, 0.38, 2.8, 0.78, 2.74, 0.88, 2.24, 0.48]],
  ['B', 0, 'Q', [2.9, 0.86, 3.4, 1.22, 3.34, 1.32, 2.84, 0.96]],
  ['B', 0, 'C', [1.9, 1.4], [0.07]],
  ['B', 0, 'C', [2.5, 1.6], [0.06]],
];

export function paintDetails16(L: Livery): void {
  const SEAM = 'rgba(12,15,18,0.5)', LIGHT = 'rgba(176,186,192,0.2)', DARK = 'rgba(16,17,19,0.92)', RIV = 'rgba(8,10,12,0.4)';
  for (const [cv, side, kind, v, ex = []] of DETAILS16) {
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
      if (kind === 'L') line(g, p, w, SEAM);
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
      } else if (kind === 'X' || kind === 'H') {
        // small writing: rows broken up into "words"
        g.fillStyle = kind === 'H' ? 'rgba(186,195,200,0.45)' : 'rgba(40,46,53,0.6)';
        for (let i = 0; i < 4; i++) {
          for (let u = 0, k = 0; u < n(0) * (0.7 + ((i * 3) % 4) * 0.1); k++) {
            const ww = 0.02 + ((k * 7 + i * 5) % 4) * 0.009;
            g.fillRect(x + (u - n(0) / 2) * s, y + (i - 1.5) * 0.027 * s, ww * s, 0.013 * s);
            u += ww + 0.011;
          }
        }
      } else if (kind === 'N') {
        g.save();
        g.translate(x, y);
        g.rotate((sx * n(0) * Math.PI) / 180);
        g.fillStyle = 'rgba(40,46,53,0.7)';
        g.font = `bold ${0.06 * s}px "Arial Narrow", Arial, sans-serif`;
        g.textAlign = 'center';
        g.fillText('NO STEP', 0, 0);
        g.restore();
      }
    }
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
  const skin: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], rods: THREE.BufferGeometry[] = [];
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
  // the long pitot on the nose
  metal.push(rod(V(0, -0.25, -7.34), V(0, -0.262, -7.62), 0.026, 0.016, 12), rod(V(0, -0.262, -7.62), V(0, -0.27, -7.97), 0.014, 0.007, 10));
  for (const sx of [-1, 1]) {
    // the angle-of-attack cones on the radome's sides
    const z = -5.75, y = -0.04;
    metal.push(probe(V(sx * (p.side(z, y) - 0.004), y, z), 0.14, 0.011, V(sx, -0.12, -0.35).normalize()));
    // the teardrop warning antennas on the cheeks
    const cz = -5.25, cy = 0.11, cx = p.side(cz, cy);
    const g = lathe([[0.004, -0.23], [0.04, -0.2], [0.064, -0.1], [0.06, 0.02], [0.034, 0.16], [0.004, 0.27]], 18);
    g.scale(0.8, 1, 1);
    skin.push(strip(g.translate(sx * (cx - 0.012), cy, cz)));
    // the position light's long teardrop blister high on the intake's side: blunter ahead, the lens in its front half
    const drop = lathe([[0.002, -0.2], [0.022, -0.165], [0.034, -0.1], [0.038, -0.02], [0.035, 0.06], [0.024, 0.14], [0.002, 0.215]], 18);
    drop.scale(1.6, 1, 1);
    skin.push(strip(drop.translate(sx * (p.side(LIGHT_Z, -0.43) - 0.002), -0.43, LIGHT_Z)));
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
    for (const x of [3.75, 4.1, 4.42]) rods.push(rod(V(sx * x, 0.015, WTE(x) - 0.02), V(sx * x, 0.01, WTE(x) + 0.15), 0.006, 0.003, 5));
    // a long low bulge on each side of the fin's housing, and the small square scoop ahead of it
    skin.push(ball(sx * 0.088, 0.93, 4.46, 0.022, 0.026, 0.28), box(sx * 0.095, 0.925, 3.72, 0.034, 0.07, 0.12, 0.008));
  }
  // the stub on the fin's leading edge near the top
  rods.push(rod(V(0, 2.73, 5.36), V(0, 2.73, 5.12), 0.014, 0.012, 8), rod(V(0, 2.73, 5.12), V(0, 2.73, 5.08), 0.012, 0.003, 8));
  // antennas: the tall one ahead of the fin, leaning back, the low one behind the canopy, the one under the trunk, the stub
  // under the nose
  skin.push(plate(0, 0.024, [[1.8, 0.72], [1.95, 0.72], [2.13, 1.04], [2.09, 1.06], [2.02, 1.055]]), plate(0, 0.018, [[-0.64, 0.76], [-0.52, 0.76], [-0.5, 0.845], [-0.55, 0.85]]));
  metal.push(blade(V(0, -0.855, -0.6), 0.14, 0.22, V(0, -1, 0)));
  skin.push(box(0, p.under(-5.5, 0) - 0.03, -5.5, 0.05, 0.09, 0.09, 0.008));
  p.skin(join(skin));
  add(join(metal), pm.antenna);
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
  hook(v, pm);
  cockpit(v, p, pm);
}

/** LAU-129 launchers on the wingtips: a long beam with a rounded nose, its rail and clips on the outboard face. */
function launchers(v: AirframeVisual, p: F16Place, dark: THREE.Material): void {
  const clips: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    p.skin(loftProfile({
      stations: stations(0.32, 3.04, 26, 0.5, 0.3),
      profile: (z) => {
        const u = Math.min(1, Math.max(0, (z - 0.32) / 0.34)), k = Math.sqrt(Math.max(0.01, 1 - (1 - u) * (1 - u)));
        const t = z > 2.86 ? 1 - ((z - 2.86) / 0.18) * 0.25 : 1;
        const c = sx * 4.69, w = 0.034 * (0.55 + 0.45 * k) * t, h = 0.062 * (0.2 + 0.8 * k) * t;
        return [[c - w, -0.02 - h], [c + w, -0.02 - h], [c + w, -0.02 + h], [c - w, -0.02 + h]] as P2[];
      },
      sub: 1, full: true, capStart: true, capEnd: true,
    }));
    p.skin(join([box(sx * 4.725, -0.066, 1.69, 0.016, 0.03, 2.3, 0.003), box(sx * 4.725, 0.026, 1.69, 0.016, 0.02, 2.3, 0.003)]));
    for (const z of [0.84, 1.44, 2.14, 2.69]) clips.push(box(sx * 4.726, -0.02, z, 0.008, 0.05, 0.07));
  }
  v.addMesh(join(clips), dark).userData.detail = true;
}

/** The arresting hook under the engine: a flat spring arm that swings down on its hinge, its shoe turned down. */
function hook(v: AirframeVisual, pm: ReturnType<typeof partMaterials>): void {
  const H = V(0, -0.71, 3.95), TIP = V(0, -0.6, 5.62);
  const pivot = new THREE.Group();
  pivot.position.copy(H);
  v.body.add(pivot);
  const len = H.distanceTo(TIP);
  const lie = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), TIP.clone().sub(H).normalize());
  const put = (g: THREE.BufferGeometry, m: THREE.Material) => {
    v.addMesh(g.applyQuaternion(lie), m, pivot).userData.detail = true;
  };
  put(join([box(0, 0, len * 0.46, 0.06, 0.036, len * 0.92, 0.008), strip(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 14).rotateZ(Math.PI / 2)), box(0, 0.004, len * 0.5, 0.075, 0.03, 0.12, 0.006)]), pm.frame);
  const s = new THREE.Shape();
  s.moveTo(-0.17, 0.02);
  s.lineTo(0.03, 0.045);
  s.quadraticCurveTo(0.1, 0.01, 0.07, -0.085);
  s.lineTo(0.035, -0.075);
  s.quadraticCurveTo(0.03, -0.02, -0.04, -0.025);
  s.lineTo(-0.17, -0.02);
  s.closePath();
  put(strip(new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).translate(0, 0, -0.05).rotateY(-Math.PI / 2).translate(0, 0, len)), pm.darkMetal);
  // the plates either side of its hinge
  v.addMesh(join([box(0.07, -0.705, 3.95, 0.02, 0.1, 0.26, 0.005), box(-0.07, -0.705, 3.95, 0.02, 0.1, 0.26, 0.005)]), pm.darkMetal).userData.detail = true;
  v.movers.push({ pivot, axis: V(1, 0, 0), maxDeg: 54, drive: 'hook', secs: 1.2, k: 0, show: [], tip: TIP });
}

/** What shows through the glass: the panel with its two screens, the consoles, the seat's rails, the sill's latches. */
function cockpit(v: AirframeVisual, p: F16Place, pm: ReturnType<typeof partMaterials>): void {
  const inside = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = v.addMesh(g, m);
    o.userData.detail = true;
    v.hideInCockpit.push(o);
  };
  const e = v.cockpitEye, pz = e.z - 0.66;
  const black: THREE.BufferGeometry[] = [], grey: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [], yellow: THREE.BufferGeometry[] = [];
  grey.push(box(0, e.y - 0.44, pz, 0.6, 0.4, 0.04, 0.012, -0.2));
  for (const sx of [-1, 1]) {
    black.push(box(sx * 0.17, e.y - 0.38, pz + 0.026, 0.17, 0.17, 0.02, 0.006, -0.2));
    lit.push(strip(new THREE.PlaneGeometry(0.115, 0.115).rotateX(-0.2).translate(sx * 0.17, e.y - 0.38, pz + 0.039)));
    const cx = sx * (p.canopyW(e.z) - 0.09);
    grey.push(box(cx, e.y - 0.5, e.z - 0.08, 0.14, 0.07, 0.86, 0.012));
    for (let k = 0; k < 9; k++) black.push(box(cx + (k % 2 ? 0.032 : -0.032), e.y - 0.455, e.z - 0.44 + k * 0.085, 0.026, 0.026, 0.026));
    yellow.push(strip(new THREE.TorusGeometry(0.045, 0.011, 8, 16).scale(1, 1.4, 1).translate(sx * 0.07, e.y - 0.62, e.z - 0.22)));
    // the seat's side rails
    grey.push(box(sx * 0.2, e.y - 0.14, e.z + 0.36, 0.03, 0.4, 0.08, 0.006, 0.45));
    for (let z = -4.4; z <= -2.85; z += 0.19) black.push(box(sx * (p.canopyW(z) - 0.03), p.rail(z) + 0.03, z, 0.02, 0.022, 0.05));
  }
  // the keypad between the screens, under the head-up display's housing
  black.push(box(0, e.y - 0.32, pz + 0.05, 0.13, 0.11, 0.05, 0.006, -0.2), box(0, e.y - 0.2, pz + 0.02, 0.15, 0.1, 0.2, 0.012));
  for (let k = 0; k < 9; k++) grey.push(box(((k % 3) - 1) * 0.036, e.y - 0.29 - Math.floor(k / 3) * 0.031, pz + 0.078, 0.022, 0.02, 0.008, 0.002, -0.2));
  inside(join(black), pm.rubber);
  inside(join(grey), pm.frame);
  inside(join(lit), new THREE.MeshBasicMaterial({ color: 0x1f5a35 }));
  inside(join(yellow), new THREE.MeshStandardMaterial({ color: 0xc9a52c, roughness: 0.6 }));
}

/** The wheels' faces: the mains' ring of twelve cooling holes round a dark cap, the nose wheel's bolts round its nut. Takes the
 * lamps off the nose leg (the F-16's are on the nose door, see gearDoors16). */
export function wheels16(v: AirframeVisual): void {
  const pm = partMaterials(), face = new THREE.MeshStandardMaterial({ color: 0x9b9e9a, roughness: 0.6, metalness: 0.15 });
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
    for (const w of leg.rig.wheels) for (const s of s0 ? [s0] : [1, -1]) {
      const X = s * (s0 ? 0.11 : 0.075), turn = (g: THREE.BufferGeometry, x: number) => strip(g.rotateY((s * Math.PI) / 2).translate(X * x, 0, 0));
      put(w, [turn(lathe([[R * 0.97, 0], [R * 0.9, 0.006], [R * 0.82, 0.002], [R * 0.3, 0.008], [0.001, 0.008]].map(([r, z]): P2 => [r, z]), 40), 0.72)], face);
      const ring = (n: number, r: number, a: number, b: number) => Array.from({ length: n }, (_, k) => turn(new THREE.CircleGeometry(1, 16).scale(a, b, 1).translate(0, r, 0).rotateZ((k / n) * Math.PI * 2), 0.83));
      if (s0) put(w, [...ring(12, R * 0.6, R * 0.085, R * 0.15), turn(new THREE.CylinderGeometry(R * 0.2, R * 0.22, 0.03, 20).rotateX(Math.PI / 2), 0.84)], pm.rubber);
      else put(w, [...ring(8, R * 0.62, R * 0.06, R * 0.06), turn(new THREE.CylinderGeometry(R * 0.14, R * 0.2, 0.03, 6).rotateX(Math.PI / 2), 0.84)], pm.antenna);
    }
  }
}
