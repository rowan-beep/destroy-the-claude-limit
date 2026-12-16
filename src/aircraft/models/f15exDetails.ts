// The F-15EX's small details: what covers the player's 3D model ("F-15EX Eagle II", Sketchfab) close up. Panel
// lines, rivet rows, doors, fuel caps, grilles, stencils and latches are listed here in metres (body frame), read
// off straight-on pictures of that model, and drawn by our own code: none of its mesh or textures is used. The
// raised ones (antennas, scoops, cockpit fittings) are small meshes of our own.
// (Two kinds moved off their places: the inner wings' fuel caps 0.4 m outboard, clear of our wing joint, and the
// belly's brown grilles narrowed, clear of our pods.)
// GUESS: positions are good to about 2 cm, and they come from that model alone, not from drawings of the real jet.

import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, Livery, line, rivets, join, strip, roundBox, lathe } from './kit';
import { blade, partMaterials } from './parts';

/**
 * One painted detail: canvas (t top, b bottom: x, z pairs; s sides: z, y pairs), side (0 = both, else the points'
 * own x), kind, points, extra numbers.
 * L seam, R rivet row, Q riveted door, C round cap (rx, rz), O ring (rx, rz), G grille (columns, rows), S dark slot,
 * V vent door, X block of small stencil writing (vertical?, length), W written word, N NO STEP (angle), P outlined box,
 * K latch, F light emblem, H light writing, Y four brown grilles, Z oval louvre
 */
export type Detail = readonly [string, number, string, readonly number[], (readonly (number | string)[])?];

// prettier-ignore
export const DETAILS: readonly Detail[] = [
  // trunk tops, tanks and the deck behind the canopy
  ['t', 0, 'L', [1.53, -2.96, 0.68, -2.96]],
  ['t', 0, 'L', [1.53, -2.41, 0.68, -2.41]],
  ['t', 0, 'L', [1.53, -0.58, 0.42, -0.58]],
  ['t', 0, 'L', [0.69, -2.96, 0.69, 0.06]],
  ['t', 0, 'L', [1.51, -2.41, 1.51, 0.06]],
  ['t', 0, 'R', [1.48, -2.41, 1.48, 0.06]],
  ['t', 0, 'G', [1.08, -2.93, 0.79, -2.65], [1, 9]],
  ['t', 0, 'Q', [1.45, -2.26, 0.82, -2.26, 0.81, -1.89, 1.39, -1.89]],
  ['t', 0, 'Q', [1.37, -1.63, 0.85, -1.63, 0.85, -1.17, 1.37, -1.17]],
  ['t', 0, 'G', [1.36, -1.14, 0.84, -0.97], [14, 4]],
  ['t', 0, 'X', [0.62, -0.77], [1, 0.209]],
  ['t', 0, 'X', [0.9, -1.89], [0, 0.086]],
  ['t', 0, 'Q', [1.37, -2.93, 1.15, -2.93, 1.15, -2.67, 1.37, -2.67]],
  ['t', 0, 'Q', [1.8, -1.6, 1.59, -1.6, 1.59, -1.36, 1.8, -1.36]],
  ['t', 0, 'L', [1.85, -1.06, 1.53, -1.06, 1.53, -0.91, 1.85, -0.91, 1.85, -1.06]],
  ['t', 0, 'L', [1.7, -1.06, 1.7, -0.91]],
  ['t', 0, 'L', [1.85, -1.76, 1.53, -1.76]],
  ['t', 0, 'Q', [0.39, -1, 0.1, -0.99, 0.12, -0.8, 0.39, -0.81]],
  ['t', 0, 'L', [0.29, -0.92, 0.29, -0.55]],
  ['t', 0, 'L', [0.22, -0.92, 0.22, -0.55]],
  ['t', 0, 'L', [0.42, -0.57, 0.02, -0.57]],
  ['t', 0, 'L', [0.27, -1.57, 0.02, -1.57]],
  ['t', 0, 'L', [0.27, -1.94, 0.27, -1.57]],
  ['t', 0, 'L', [0.47, -2.39, 0.16, -2.39]],
  ['t', 0, 'R', [1.05, -0.82, 1.05, 2.32]],
  ['t', 0, 'R', [1.44, -0.45, 1.44, 2.32]],
  ['t', 0, 'R', [1.5, -0.45, 1.5, 2.32]],
  ['t', 0, 'Q', [1.05, -0.45, 0.69, -0.45, 0.69, -0.05, 1.05, -0.05]],
  ['t', 0, 'Q', [1.05, 0.14, 0.69, 0.14, 0.69, 0.49, 1.05, 0.49]],
  ['t', 0, 'L', [1.32, -0.59, 0.42, -0.59]],
  ['t', 0, 'L', [1.5, 0.13, 0.55, 0.13]],
  ['t', 0, 'L', [1.32, 1.37, 0.47, 1.37]],
  ['t', 0, 'L', [1.32, 1.68, 1.03, 1.68]],
  ['t', 0, 'Q', [1.04, 0.49, 0.69, 0.49, 0.69, 1.35, 1.04, 1.35]],
  ['t', 0, 'Q', [0.69, 1.54, 0.5, 1.54, 0.5, 1.85, 0.69, 1.85]],
  ['t', 1, 'O', [1.19, 1.33], [0.049, 0.049]],
  ['t', 0, 'O', [0, 2.09], [0.055, 0.055]],
  ['t', 0, 'W', [0.65, 0.9], ['WARNING']],
  ['t', 0, 'X', [1.8, 0.53], [1, 0.184]],
  ['t', 0, 'X', [1.58, 0.53], [1, 0.184]],
  ['t', 0, 'X', [1.56, 1.3], [1, 0.172]],
  ['t', 0, 'X', [0.6, -0.76], [1, 0.147]],
  ['t', 0, 'X', [0.6, -0.04], [1, 0.11]],
  ['t', 0, 'S', [1.08, 1.25, 1.02, 1.25, 1.02, 1.3, 1.08, 1.3]],
  ['t', 0, 'S', [0.73, 0.14, 0.66, 0.14, 0.66, 0.18, 0.73, 0.18]],
  ['t', 0, 'R', [1.9, 0.35, 1.41, 2.63]],
  ['t', 0, 'L', [1.94, -0.45, 1.9, 0.35, 1.4, 2.63]],
  ['t', 0, 'R', [1.71, 0.13, 1.52, 2.14]],
  // engine deck
  ['t', 0, 'L', [1.35, 2.34, 0.02, 2.34]],
  ['t', 0, 'R', [1.34, 2.37, 0.02, 2.37]],
  ['t', 0, 'R', [0.95, 2.34, 0.95, 3.07]],
  ['t', 0, 'L', [0.13, 2.36, 0.2, 2.61, 0.28, 2.91, 0.21, 2.98, 0.18, 5.69]],
  ['t', 0, 'L', [1.32, 3.07, 0.02, 3.07]],
  ['t', 0, 'R', [1.32, 3.09, 0.02, 3.09]],
  ['t', 0, 'L', [1.32, 3.28, 0.02, 3.28]],
  ['t', 0, 'L', [1.32, 3.28, 1.3, 5.69]],
  ['t', 0, 'R', [1.29, 3.32, 1.27, 5.69]],
  ['t', 0, 'L', [1.3, 4.41, 0.2, 4.41]],
  ['t', 0, 'R', [1.3, 4.43, 0.2, 4.43]],
  ['t', 0, 'L', [1.3, 5.28, 0.2, 5.28]],
  ['t', 0, 'V', [0.95, 3.72, 0.67, 3.72, 0.67, 3.95, 0.95, 3.95]],
  ['t', 0, 'V', [0.95, 4.01, 0.67, 4.01, 0.67, 4.24, 0.95, 4.24]],
  ['t', 0, 'S', [0.26, 4.02, 0.22, 4.02, 0.22, 4.1, 0.26, 4.1]],
  ['t', 0, 'S', [0.26, 4.16, 0.22, 4.16, 0.22, 4.23, 0.26, 4.23]],
  ['t', 0, 'S', [0.26, 4.3, 0.22, 4.3, 0.22, 4.37, 0.26, 4.37]],
  ['t', 0, 'Q', [1.3, 5.29, 1.18, 5.29, 1.18, 5.44, 1.3, 5.44]],
  ['t', 0, 'Q', [0.16, 5.29, 0.02, 5.29, 0.02, 5.47, 0.16, 5.47]],
  ['t', 0, 'L', [0.17, 4.07, 0.02, 4.07]],
  ['t', 0, 'L', [1.67, 3.96, 1.32, 3.96]],
  ['t', 0, 'L', [1.83, 4.53, 1.3, 4.53]],
  ['t', 0, 'L', [1.89, 4.79, 1.29, 4.79]],
  ['t', 0, 'L', [1.98, 5.09, 1.29, 5.09]],
  ['t', 0, 'L', [1.52, 3.49, 1.32, 3.49]],
  ['t', 0, 'L', [1.4, 3.16, 1.75, 3.84, 1.83, 4.53, 1.98, 5.09, 2.04, 5.69]],
  ['t', 0, 'X', [1.4, 3.17], [1, 0.098]],
  ['t', 0, 'X', [1.42, 4.79], [0, 0.074]],
  ['t', 0, 'L', [1.78, 5.24, 1.3, 5.24]],
  ['t', 0, 'R', [1.78, 5.27, 1.3, 5.27]],
  ['t', 0, 'L', [1.72, 5.83, 1.29, 5.83]],
  ['t', 0, 'L', [1.71, 6.25, 1.29, 6.25]],
  ['t', 0, 'R', [1.72, 5.83, 1.72, 7.56]],
  ['t', 0, 'O', [0.66, 5.83], [0.043, 0.043]],
  ['t', 0, 'X', [0.7, 6.12], [0, 0.209]],
  // wings from above
  ['t', 0, 'C', [2.22, 2.83], [0.154, 0.135]],
  ['t', 0, 'C', [2.24, 2.09], [0.154, 0.135]],
  ['t', 0, 'C', [3.06, 2.48], [0.145, 0.116]],
  ['t', 0, 'Q', [3.01, 1.35, 2.89, 1.35, 2.89, 1.58, 3.01, 1.58]],
  ['t', 0, 'Q', [4.25, 2.34, 4.09, 2.28, 4.09, 2.49, 4.25, 2.55]],
  ['t', 0, 'Q', [4.24, 2.73, 4.08, 2.67, 4.08, 2.91, 4.24, 2.96]],
  ['t', 0, 'Q', [4.37, 3.17, 4.08, 3.06, 4.08, 3.33, 4.37, 3.44]],
  ['t', 0, 'Q', [4.25, 3.46, 4.09, 3.39, 4.09, 3.59, 4.25, 3.65]],
  ['t', 0, 'Q', [5.72, 4.16, 5.48, 4.04, 5.41, 4.2, 5.46, 4.33, 5.72, 4.39]],
  // (the next two moved aft, clear of the insignia)
  ['t', 0, 'S', [5.18, 4.48, 5.06, 4.48, 5.06, 4.66, 5.18, 4.66]],
  ['t', 0, 'O', [4.76, 4.5], [0.058, 0.068]],
  ['t', 0, 'L', [4.05, 2.12, 4.08, 3.67]],
  ['t', 0, 'L', [3.86, 1.95, 3.9, 3.69]],
  ['t', 0, 'R', [4.01, 2.12, 4.05, 3.67]],
  ['t', 0, 'R', [3.9, 1.97, 3.94, 3.67]],
  ['t', 0, 'L', [5.77, 3.62, 4.07, 2.14]],
  ['t', 0, 'R', [3.88, 1.91, 1.68, 1.43]],
  ['t', 0, 'L', [3.88, 1.93, 1.67, 1.45]],
  ['t', 0, 'L', [5.74, 4.39, 4.08, 2.94]],
  ['t', 0, 'R', [5.71, 4.35, 4.08, 2.97]],
  ['t', 0, 'L', [5.72, 4.64, 4.05, 3.67]],
  ['t', 0, 'L', [3.95, 3.69, 1.41, 3.08]],
  ['t', 0, 'L', [3.93, 3.93, 1.41, 3.28]],
  ['t', 0, 'R', [3.95, 3.66, 1.41, 3.05]],
  ['t', 0, 'L', [3.48, 3.79, 3.1, 3.77, 3.1, 4.2, 3.48, 4.24, 3.48, 3.79]],
  ['t', 0, 'L', [2.03, 3.67, 1.77, 3.62, 1.85, 4.03, 2.03, 4.05, 2.03, 3.67]],
  ['t', 0, 'L', [2.98, 3.5, 2.96, 3.69]],
  ['t', 0, 'L', [2.44, 3.36, 2.42, 3.56]],
  ['t', 0, 'L', [5.14, 4.24, 4.92, 4.7]],
  ['t', 0, 'L', [3.37, 4.37, 3.23, 4.37, 3.23, 4.96, 3.37, 4.96, 3.37, 4.37]],
  ['t', 0, 'L', [4.76, 4.68, 4.65, 4.63, 4.49, 5.05, 4.61, 5.09, 4.76, 4.68]],
  ['t', 0, 'L', [5.87, 4.29, 5.77, 4.29, 5.77, 4.66, 5.87, 4.66, 5.87, 4.29]],
  ['t', 0, 'L', [5.77, 3.36, 5.65, 5.65]],
  ['t', 0, 'R', [5.73, 3.36, 5.69, 4.88]],
  ['t', 0, 'L', [5.8, 3.37, 3.91, 1.93, 1.95, 0.25]],
  ['t', 0, 'R', [5.8, 3.33, 3.91, 1.87, 1.99, 0.23]],
  ['t', 0, 'L', [4.2, 1.68, 3.99, 1.91]],
  ['t', 0, 'N', [3.3, 4.16], [0]],
  ['t', 0, 'N', [2.61, 4.21], [0]],
  ['t', 0, 'N', [3.74, 4.45], [0]],
  ['t', 0, 'N', [2.25, 4.45], [0]],
  ['t', 0, 'N', [2.93, 5.01], [0]],
  ['t', 0, 'N', [5.21, 4.76], [-20]],
  ['t', 0, 'N', [4.36, 4.42], [-20]],
  ['t', 0, 'N', [4.92, 2.48], [-42]],
  ['t', 0, 'N', [4.07, 1.64], [-42]],
  ['t', 0, 'X', [4.97, 4.94], [0, 0.289]],
  // stabilators from above
  ['t', 0, 'L', [4.12, 8.71, 2.67, 7.4, 1.95, 6.72]],
  ['t', 0, 'R', [4.1, 8.67, 2.67, 7.36]],
  ['t', 0, 'L', [4.19, 8.48, 3.81, 9.56]],
  ['t', 0, 'L', [3.95, 9.06, 2.43, 8.26, 1.8, 7.96]],
  ['t', 0, 'L', [2.43, 7.15, 2.43, 9.25]],
  ['t', 0, 'L', [2.43, 7.15, 1.82, 7.72]],
  ['t', 0, 'X', [2.17, 7.05], [0, 0.224]],
  ['t', 0, 'X', [2.21, 7.98], [0, 0.258]],
  ['t', 0, 'X', [2.06, 8.26], [0, 0.275]],
  ['t', 0, 'O', [3.5, 7.8], [0.069, 0.069]],
  ['t', 0, 'O', [2.79, 8.04], [0.06, 0.077]],
  ['t', 0, 'O', [3.58, 9.36], [0.077, 0.069]],
  // underneath: the nose
  ['b', 0, 'R', [0.22, -4.13, 0.22, -7.34]],
  ['b', 0, 'L', [0.23, -4.13, 0.23, -7.34]],
  ['b', 0, 'L', [0, -6.41, 0.61, -6.41]],
  ['b', 0, 'L', [0, -5.48, 0.23, -5.48]],
  ['b', 1, 'Q', [-0.09, -5.86, 0.21, -5.86, 0.21, -5.99, -0.09, -5.99]],
  ['b', 0, 'Q', [0.06, -6.15, 0.05, -6.15, 0.05, -6.25, 0.06, -6.25]],
  ['b', 0, 'O', [0.01, -7.19], [0.083, 0.083]],
  ['b', 0, 'O', [0.01, -7.19], [0.038, 0.038]],
  ['b', 1, 'Q', [-0.07, -4.7, 0.08, -4.7, 0.08, -5.02, -0.07, -5.02]],
  ['b', 0, 'S', [0.07, -4.46, 0.07, -4.46, 0.07, -4.55, 0.07, -4.55]],
  ['b', 0, 'L', [0.62, -4.91, 0.45, -5.01, 0.22, -5.05]],
  ['b', -1, 'Q', [-0.47, -4.7, -0.25, -4.7, -0.25, -4.94, -0.42, -4.94, -0.47, -4.85]],
  ['b', 1, 'P', [0.38, -7.15, 0.53, -7.15, 0.53, -7.34, 0.38, -7.34]],
  ['b', 0, 'K', [0.35, -5.14]],
  ['b', 0, 'K', [0.35, -5.54]],
  ['b', 0, 'K', [0.35, -6.04]],
  ['b', 0, 'K', [0.35, -6.34]],
  ['b', 0, 'K', [0.35, -6.47]],
  ['b', 0, 'K', [0.35, -6.99]],
  ['b', 0, 'K', [0.41, -4.52]],
  ['b', 0, 'K', [0.41, -4.21]],
  ['b', 0, 'K', [0.41, -3.71]],
  ['b', 0, 'K', [0.46, -4.86]],
  ['b', 0, 'X', [0.02, -3.96], [0, 0.255]],
  ['b', 0, 'L', [1.98, -1.16, 0.38, -1.16]],
  ['b', 0, 'R', [1.98, -1.19, 0.38, -1.19]],
  ['b', 0, 'G', [0.11, -2.49, 0.12, -2.8], [2, 8]],
  ['b', 1, 'S', [0.2, -3.34, 0.29, -3.34, 0.29, -3.48, 0.2, -3.48]],
  ['b', 0, 'L', [0.56, -3.22, 0.38, -3.31, 0, -3.33]],
  ['b', -1, 'Q', [-0.26, -1.54, -0.05, -1.54, -0.05, -1.75, -0.26, -1.75]],
  ['b', 0, 'L', [0.51, -2.29, 0.51, -2.29]],
  ['b', 0, 'Q', [0.99, -1.26, 0.76, -1.26, 0.76, -1.6, 0.99, -1.6]],
  ['b', 0, 'Q', [1.32, -0.8, 1.21, -0.8, 1.21, -0.88, 1.32, -0.88]],
  ['b', 0, 'Q', [1.32, -0.96, 1.21, -0.96, 1.21, -1.04, 1.32, -1.04]],
  ['b', 0, 'S', [0.68, -0.29, 0.65, -0.29, 0.65, -0.37, 0.68, -0.37]],
  ['b', 0, 'S', [0.68, -0.47, 0.65, -0.47, 0.65, -0.55, 0.68, -0.55]],
  ['b', 0, 'S', [0.68, -0.65, 0.65, -0.65, 0.65, -0.73, 0.68, -0.73]],
  ['b', 0, 'O', [1.73, -0.45], [0.057, 0.057]],
  ['b', 0, 'R', [1.39, -0.29, 1.39, -1.56]],
  ['b', 0, 'L', [1.17, -0.29, 1.17, -1.56]],
  ['b', 0, 'R', [1.48, -1.74, 0.7, -1.74]],
  ['b', 0, 'O', [1.25, -1.62], [0.032, 0.025]],
  ['b', 0, 'O', [1.07, -1.62], [0.032, 0.025]],
  ['b', 0, 'R', [1.02, -0.29, 1.02, -0.93]],
  ['b', 0, 'L', [0.99, -0.94, 0.35, -0.94]],
  // underneath: the trunks, gear bays and tanks
  ['b', 0, 'Y', [1.02, 0.13, 0.7, -0.22]],
  ['b', -1, 'G', [-0.32, -0.01, -0.22, -0.19], [3, 5]],
  ['b', -1, 'G', [-0.15, 0.02, -0.08, -0.19], [1, 6]],
  ['b', 0, 'L', [1.32, 0.91, 1.04, 1.37, 0.71, 1.37, 0.27, 1.13, 0.38, 0.32, 1.33, 0.32, 1.32, 0.91]],
  ['b', 0, 'R', [1.29, 0.9, 1.03, 1.33, 0.72, 1.34, 0.3, 1.11, 0.41, 0.35, 1.3, 0.35]],
  ['b', 0, 'L', [0.72, 1.37, 0.72, 0.32]],
  ['b', 0, 'C', [0.61, 1.94], [0.088, 0.088]],
  ['b', 0, 'C', [0.52, 1.54], [0.082, 0.082]],
  ['b', 0, 'C', [1, 2.49], [0.095, 0.095]],
  ['b', 0, 'C', [0.36, 2.68], [0.088, 0.088]],
  ['b', 0, 'O', [1.72, 1.84], [0.057, 0.057]],
  ['b', 0, 'O', [1.71, -0.44], [0.057, 0.057]],
  ['b', 0, 'O', [1.77, 0.44], [0.032, 0.032]],
  ['b', 0, 'L', [2.03, 0.69, 1.35, 0.69]],
  ['b', 0, 'P', [2.01, 0.72, 1.92, 0.72, 1.92, 0.65, 2.01, 0.65]],
  ['b', 0, 'L', [1.29, 2.28, 0.19, 2.28]],
  ['b', 0, 'R', [1.29, 2.25, 0.19, 2.25]],
  ['b', 0, 'L', [1.33, 2.14, 0.37, 2.17, 0.37, 1.47]],
  ['b', 0, 'L', [1.33, 2.71, 1.37, -0.39]],
  ['b', 0, 'X', [1.91, 2.05], [0, 0.151]],
  ['b', 0, 'S', [0.39, 2.54, 0.34, 2.54, 0.34, 2.49, 0.39, 2.49]],
  ['b', 0, 'S', [0.13, 2.56, 0.08, 2.56, 0.08, 2.47, 0.13, 2.47]],
  ['b', 0, 'L', [1.23, 4.28, 0, 4.28]],
  ['b', 0, 'R', [1.23, 4.25, 0, 4.25]],
  ['b', 1, 'Z', [0, 4.59], [0.088, 0.132]],
  ['b', 0, 'L', [1.01, 5.26, 1.22, 5.01]],
  ['b', 0, 'L', [1.23, 3.29, 0, 3.29]],
  ['b', 0, 'R', [1.23, 3.31, 0, 3.31]],
  ['b', 0, 'L', [1.23, 3.06, 0, 3.06]],
  ['b', 0, 'R', [1.23, 3.03, 0, 3.03]],
  ['b', 0, 'L', [1.3, 2.29, 0, 2.29]],
  ['b', 0, 'R', [1.3, 2.26, 0, 2.26]],
  ['b', 0, 'Q', [0.6, 3.79, 0.29, 3.79, 0.29, 3.43, 0.6, 3.43]],
  ['b', 0, 'Q', [1.2, 4.2, 0.98, 4.2, 0.99, 4.02, 1.18, 4.02]],
  ['b', 0, 'C', [0.37, 2.81], [0.107, 0.214]],
  ['b', 0, 'C', [0.62, 2.76], [0.069, 0.101]],
  ['b', 0, 'Q', [1.02, 3.02, 0.9, 3.02, 0.9, 2.86, 1.02, 2.86]],
  ['b', 0, 'C', [1, 2.5], [0.095, 0.095]],
  ['b', 0, 'C', [0.6, 1.95], [0.095, 0.095]],
  ['b', 0, 'S', [0.13, 2.58, 0.07, 2.58, 0.07, 2.5, 0.13, 2.5]],
  ['b', 0, 'S', [0.13, 3.64, 0.07, 3.64, 0.07, 3.57, 0.13, 3.57]],
  ['b', 0, 'S', [0.13, 3.4, 0.06, 3.4, 0.06, 3.22, 0.13, 3.22]],
  ['b', 0, 'Q', [1.96, 4.91, 1.6, 4.91, 1.6, 4, 1.96, 4]],
  ['b', 0, 'L', [1.96, 4.6, 1.6, 4.6]],
  ['b', 0, 'L', [1.96, 4.23, 1.6, 4.23]],
  ['b', 0, 'Q', [1.76, 3, 1.61, 3, 1.61, 2.27, 1.76, 2.27]],
  ['b', 0, 'O', [1.68, 2.92], [0.032, 0.032]],
  ['b', 0, 'O', [1.68, 2.64], [0.032, 0.032]],
  ['b', 0, 'O', [1.68, 2.35], [0.032, 0.032]],
  ['b', 0, 'L', [2, 3.3, 1.27, 3.3]],
  ['b', 0, 'L', [1.96, 5.11, 1.23, 5.11]],
  ['b', 0, 'L', [1.46, 5.11, 1.47, 3.3]],
  ['b', 0, 'S', [0.39, 2.55, 0.34, 2.55, 0.34, 2.49, 0.39, 2.49]],
  ['b', 0, 'S', [0.49, 3.91, 0.43, 3.91, 0.43, 3.85, 0.49, 3.85]],
  ['b', 0, 'R', [0.82, 3.06, 0.82, 2.29]],
  ['b', 0, 'R', [1.23, 3.63, 0.16, 3.63]],
  ['b', 0, 'X', [0.44, 2.6], [0, 0.101]],
  ['b', 0, 'X', [0.46, 3.94], [0, 0.101]],
  ['b', 0, 'L', [1.17, 6.22, 0, 6.22]],
  ['b', 0, 'L', [1.2, 5.27, 0.09, 5.27]],
  ['b', 0, 'L', [1.15, 6.77, 0.11, 6.77]],
  ['b', 0, 'R', [1.15, 6.74, 0.11, 6.74]],
  ['b', 0, 'S', [0.39, 6.16, 0.34, 6.16, 0.34, 6.1, 0.39, 6.1]],
  ['b', 0, 'L', [1.88, 6.77, 1.88, 6.32, 1.33, 6.32]],
  ['b', 0, 'L', [1.98, 5.13, 1.22, 5.13]],
  ['b', 0, 'R', [1.88, 6.34, 1.33, 6.34]],
  ['b', 0, 'O', [1.68, 5.33], [0.069, 0.063]],
  ['b', 0, 'Q', [1.34, 6.74, 1.18, 6.74, 1.22, 5.49, 1.34, 5.49]],
  ['b', 0, 'L', [0.94, 5.25, 1.17, 4.96]],
  ['b', 0, 'X', [0, 5.58], [1, 0.214]],
  // the wings from below
  ['b', 0, 'L', [3.93, 3.79, 3.93, 1.29]],
  ['b', 0, 'R', [4.04, 3.79, 4.04, 1.29]],
  ['b', 0, 'R', [3.88, 3.79, 3.88, 1.29]],
  ['b', 0, 'L', [5.77, 4.27, 4.06, 3.11]],
  ['b', 0, 'L', [5.77, 5.05, 4.94, 4.71, 3.93, 4.37]],
  ['b', 0, 'L', [3.93, 3.79, 2.05, 3.41]],
  ['b', 0, 'L', [4.78, 4.71, 4.99, 4.23]],
  ['b', 0, 'L', [4.37, 4.54, 4.55, 4.05]],
  ['b', 0, 'Q', [4.81, 4.33, 4.69, 4.33, 4.69, 4.15, 4.81, 4.15]],
  ['b', 0, 'O', [4.14, 2.88], [0.051, 0.051]],
  ['b', 0, 'O', [4.14, 2.67], [0.051, 0.051]],
  ['b', 0, 'O', [4.14, 2.37], [0.051, 0.051]],
  ['b', 0, 'L', [5.77, 5.03, 5.79, 3.41]],
  ['b', 0, 'R', [5.81, 5.03, 5.83, 3.49]],
  ['b', 0, 'L', [5.65, 3.41, 3.42, 1.29]],
  ['b', 0, 'R', [5.69, 3.37, 3.46, 1.25]],
  // the nose's sides
  ['s', 0, 'Q', [-7.39, 0.14, -7.03, 0.14, -7.03, -0.15, -7.39, -0.15]],
  ['s', 0, 'L', [-7.56, 0.36, -6.99, 0.47, -6.42, 0.63]],
  ['s', 0, 'R', [-7.56, 0.33, -6.99, 0.44, -6.42, 0.61]],
  ['s', 0, 'L', [-7.59, 0.53, -7.59, -0.58]],
  ['s', 0, 'R', [-7.56, 0.52, -7.56, -0.57]],
  ['s', 0, 'L', [-6.41, 0.59, -6.41, -0.58]],
  ['s', 0, 'R', [-6.38, 0.58, -6.38, -0.57]],
  ['s', 0, 'L', [-6.41, 0.59, -5.48, 0.73, -4.7, 0.78]],
  ['s', 0, 'L', [-6.41, 0, -6.12, 0]],
  ['s', 0, 'L', [-5.15, -0.01, -3.11, -0.01]],
  ['s', 0, 'L', [-4.73, 0.72, -4.8, 0.31, -4.98, 0, -5.08, -0.54]],
  ['s', 0, 'L', [-4.58, 0.81, -4.58, -0.55]],
  ['s', 0, 'R', [-4.54, 0.78, -4.54, -0.5]],
  ['s', 0, 'O', [-6.3, 0.17], [0.075, 0.075]],
  ['s', 0, 'O', [-6.3, 0.17], [0.025, 0.025]],
  ['s', 0, 'Q', [-4.99, 0.72, -4.81, 0.72, -4.81, 0.57, -4.99, 0.57]],
  ['s', 0, 'S', [-4.97, 0.67, -4.93, 0.7, -4.85, 0.7, -4.83, 0.58, -4.97, 0.58]],
  ['s', 0, 'S', [-4.7, 0.79, -4.68, 0.79, -4.68, 0.37, -4.7, 0.37]],
  ['s', 0, 'Q', [-4.75, 0.37, -4.62, 0.37, -4.62, 0.28, -4.75, 0.28]],
  ['s', 0, 'X', [-4.73, 0.13], [0, 0.187]],
  ['s', 0, 'X', [-4.73, 0.05], [0, 0.149]],
  ['s', 0, 'X', [-4.73, -0.12], [0, 0.286]],
  ['s', 0, 'Q', [-4.91, -0.32, -4.73, -0.32, -4.73, -0.5, -4.95, -0.5]],
  ['s', 0, 'F', [-4.52, 0.7]],
  ['s', 0, 'F', [-3.28, 0.84]],
  ['s', 0, 'R', [-7.52, -0.19, -6.45, -0.19]],
  ['s', 0, 'R', [-6.3, -0.25, -5.11, -0.25]],
  ['s', 0, 'R', [-5.95, 0.63, -5.95, 0.03]],
  ['s', 0, 'R', [-5.48, 0.68, -5.48, 0.03]],
  ['s', 0, 'K', [-7.51, -0.45]],
  ['s', 0, 'K', [-6.97, -0.47]],
  ['s', 0, 'K', [-6.47, -0.46]],
  ['s', 0, 'K', [-6.04, -0.45]],
  ['s', 0, 'K', [-5.55, -0.44]],
  ['s', 0, 'K', [-5.14, -0.44]],
  ['s', 0, 'K', [-4.53, -0.39]],
  ['s', 0, 'K', [-4.22, -0.39]],
  ['s', 0, 'K', [-3.9, -0.39]],
  ['s', 0, 'K', [-3.42, -0.39]],
  ['s', 0, 'R', [-7.52, -0.53, -3.11, -0.53]],
  ['s', 0, 'O', [-2.81, 0.84], [0.05, 0.05]],
  ['s', 0, 'O', [-2.42, 1], [0.037, 0.037]],
  ['s', 0, 'R', [-2.91, 0.95, -2.91, 0.63]],
  ['s', 0, 'L', [-2.25, 1.13, -2.27, 0.76]],
  ['s', 0, 'L', [-0.72, 0.9, -0.61, 0.88, -0.6, 0.68]],
  ['s', 0, 'X', [-0.97, 0.9], [0, 0.137]],
  ['s', 0, 'L', [-1.19, 0.3, -1.19, -0.75]],
  ['s', 0, 'R', [-1.16, 0.3, -1.16, -0.74]],
  ['s', 0, 'H', [-2.42, 0.23], [0.199]],
  ['s', 0, 'H', [-2.1, 0.16], [0.175]],
  ['s', 0, 'X', [-1.07, -0.26], [0, 0.14]],
  ['s', 0, 'X', [-1.07, -0.37], [0, 0.175]],
  ['s', 0, 'O', [-1.07, -0.32], [0.023, 0.023]],
  // the tanks' and booms' sides
  ['s', 0, 'X', [-1.06, -0.26], [0, 0.14]],
  ['s', 0, 'X', [-1.06, -0.39], [0, 0.152]],
  ['s', 0, 'L', [0.68, -0.2, 0.68, -0.81]],
  ['s', 0, 'P', [0.64, -0.64, 0.71, -0.64, 0.71, -0.76, 0.64, -0.76]],
  ['s', 0, 'Q', [0.77, -0.26, 1.11, -0.26, 1.11, -0.49, 0.77, -0.49]],
  ['s', 0, 'S', [0.84, -0.43, 0.88, -0.43, 0.88, -0.49, 0.84, -0.49]],
  ['s', 0, 'S', [1.01, -0.43, 1.04, -0.43, 1.04, -0.49, 1.01, -0.49]],
  ['s', 0, 'L', [1.96, -0.47, 2.14, -0.47, 2.14, -0.73, 1.96, -0.73, 1.96, -0.47]],
  ['s', 0, 'L', [2.38, -0.49, 2.54, -0.49, 2.54, -0.72, 2.38, -0.72, 2.38, -0.49]],
  ['s', 0, 'X', [2.06, -0.75], [0, 0.175]],
  ['s', 0, 'L', [-0.7, -0.29, -0.52, -0.29, -0.52, -0.64, -0.7, -0.64, -0.7, -0.29]],
  ['s', 0, 'L', [1.94, -0.55, 2.12, -0.55, 2.12, -0.76, 1.94, -0.76, 1.94, -0.55]],
  ['s', 0, 'L', [2.37, -0.49, 2.54, -0.49, 2.54, -0.73, 2.37, -0.73, 2.37, -0.49]],
  ['s', 0, 'X', [2.03, -0.76], [0, 0.164]],
  ['s', 0, 'L', [3.29, -0.41, 3.29, -0.8]],
  ['s', 0, 'P', [3.26, -0.62, 3.33, -0.62, 3.33, -0.73, 3.26, -0.73]],
  ['s', 0, 'O', [3.29, -0.45], [0.041, 0.041]],
  ['s', 0, 'X', [3.29, -0.52], [0, 0.164]],
  ['s', 0, 'Q', [3.99, -0.66, 4.92, -0.63, 4.92, -0.72, 3.99, -0.77]],
  ['s', 0, 'L', [4.6, -0.65, 4.6, -0.73]],
  ['s', 0, 'L', [5.11, -0.25, 5.11, -0.7]],
  ['s', 0, 'R', [5.14, -0.25, 5.14, -0.7]],
  ['s', 0, 'L', [4.33, 0.15, 4.42, -0.06, 4.63, -0.2, 4.95, -0.25, 6.18, -0.24]],
  ['s', 0, 'L', [4.77, 0.3, 4.77, -0.2]],
  ['s', 0, 'R', [4.81, 0.28, 4.81, -0.19]],
  ['s', 0, 'X', [4.96, -0.15], [0, 0.234]],
  ['s', 0, 'R', [5.54, 0.3, 5.54, -0.2]],
  ['s', 0, 'Q', [4.49, -0.4, 4.63, -0.4, 4.63, -0.59, 4.49, -0.59]],
  ['s', 0, 'Q', [4.91, -0.4, 5.04, -0.4, 5.04, -0.59, 4.91, -0.59]],
  ['s', 0, 'L', [4.7, -0.25, 6.26, -0.25]],
  ['s', 0, 'L', [5.12, -0.25, 5.12, -0.71]],
  ['s', 0, 'L', [6.33, -0.25, 6.33, -0.58]],
  ['s', 0, 'L', [6.26, 0.29, 6.26, -0.23]],
  ['s', 0, 'R', [6.29, 0.28, 6.29, -0.21]],
  ['s', 0, 'L', [6.9, 0.26, 6.9, -0.05]],
  ['s', 0, 'X', [4.96, -0.13], [0, 0.234]],
  ['s', 0, 'X', [6.7, -0.29], [0, 0.14]],
  ['s', 0, 'L', [7.37, 0.26, 7.37, -0.03]],
  ['s', 0, 'R', [5.35, 0.29, 6.23, 0.27]],
  // the fins
  ['s', 0, 'L', [7.64, 3.34, 7.48, 2.95, 6.75, 1.67, 6.04, 0.35]],
  ['s', 0, 'L', [8.07, 3.32, 7.96, 2.95, 7.75, 2.04]],
  ['s', 0, 'L', [7.75, 2.04, 8.28, 2.04]],
  ['s', 0, 'L', [7.73, 2.04, 7.64, 1.67, 7.38, 0.57]],
  ['s', 0, 'R', [7.69, 2.04, 7.6, 1.67, 7.34, 0.57]],
  ['s', 0, 'L', [7.38, 0.57, 8.16, 0.56]],
  ['s', 0, 'L', [7.48, 0.99, 7.58, 0.99, 7.64, 0.85, 7.48, 0.85, 7.48, 0.99]],
  ['s', 0, 'R', [7.25, 3.16, 8.33, 3.13]],
  ['s', 0, 'R', [7.53, 3.34, 5.54, 0.35]],
  ['s', 0, 'L', [6.54, 1.45, 7.53, 1.45]],
  ['s', 0, 'L', [6.18, 0.96, 7.43, 0.96]],
  ['s', 0, 'R', [5.69, 0.53, 7.32, 0.53]],
  ['s', 0, 'R', [7.04, 2.88, 8.28, 2.83]],
  ['s', 0, 'L', [6.89, 1.95, 6.86, 0.35]],];

/** Draws the painted details on the livery's top, bottom and (left, before it is copied) side canvases. */
export function paintDetails(L: Livery): void {
  const SEAM = 'rgba(6,7,9,0.5)', DARK = 'rgba(14,15,17,0.92)', STEN = 'rgba(40,46,53,0.8)', RIV = 'rgba(4,5,6,0.42)';
  for (const [canvas, side, kind, v, ex = []] of DETAILS) {
    const g = canvas === 't' ? L.gt : canvas === 'b' ? L.gb : L.gs;
    const s = canvas === 't' ? L.pt : canvas === 'b' ? L.pb : L.ps;
    const w = 0.011 * s;
    for (const sx of canvas === 's' || side !== 0 ? [1] : [-1, 1]) {
      const at = (a: number, b: number): P2 => (canvas === 't' ? L.T(a * sx, b) : canvas === 'b' ? L.B(a * sx, b) : L.S(a, b));
      const p: P2[] = [];
      for (let i = 0; i < v.length; i += 2) p.push(at(v[i], v[i + 1]));
      const [x, y] = p[0];
      const num = (i: number) => Number(ex[i] ?? 0);
      const box = () => [Math.min(p[0][0], p[1][0]), Math.min(p[0][1], p[1][1]), Math.abs(p[1][0] - p[0][0]), Math.abs(p[1][1] - p[0][1])];
      const poly = (fill: string) => {
        g.fillStyle = fill;
        g.beginPath();
        p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
        g.closePath();
        g.fill();
      };
      const ring = (rx: number, ry: number, fill?: string) => {
        g.beginPath();
        g.ellipse(x, y, rx * s, ry * s, 0, 0, Math.PI * 2);
        if (fill) { g.fillStyle = fill; g.fill(); }
        g.strokeStyle = SEAM;
        g.lineWidth = w;
        g.stroke();
      };
      const grille = (bx: number, by: number, bw: number, bh: number, cols: number, rows: number, back: string) => {
        g.fillStyle = back;
        g.fillRect(bx, by, bw, bh);
        g.fillStyle = 'rgba(112,122,130,0.75)';
        for (let i = 1; i < cols; i++) g.fillRect(bx + (bw * i) / cols - 0.004 * s, by, 0.008 * s, bh);
        for (let i = 1; i < rows; i++) g.fillRect(bx, by + (bh * i) / rows - 0.004 * s, bw, 0.008 * s);
        line(g, [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], w * 1.4, SEAM, true);
      };
      const word = (t: string, size: number, angle: number) => {
        g.save();
        g.translate(x, y);
        g.rotate(angle);
        g.fillStyle = STEN;
        g.font = `bold ${size * s}px "Arial Narrow", Arial, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(t, 0, 0);
        g.restore();
      };
      /** a light run of grime behind a cap or a latch, the way the air (or the fluid) goes */
      const streak = (len: number, ww: number, a: number) => {
        const grd = g.createLinearGradient(x, y, x, y + len * s);
        grd.addColorStop(0, `rgba(30,27,22,${a})`);
        grd.addColorStop(1, 'rgba(30,27,22,0)');
        g.fillStyle = grd;
        g.fillRect(x - (ww * s) / 2, y, ww * s, len * s);
      };
      if (kind === 'L') line(g, p, w, SEAM);
      else if (kind === 'R') for (let i = 1; i < p.length; i++) rivets(g, p[i - 1], p[i], 0.045 * s, 0.0055 * s, RIV);
      else if (kind === 'Q') {
        poly('rgba(168,176,180,0.1)');
        line(g, p, w, SEAM, true);
        const cx = p.reduce((m, q) => m + q[0], 0) / p.length, cy = p.reduce((m, q) => m + q[1], 0) / p.length;
        const inset = p.map((q) => { const d = Math.hypot(q[0] - cx, q[1] - cy) || 1, k = 1 - (0.03 * s) / d; return [cx + (q[0] - cx) * k, cy + (q[1] - cy) * k] as P2; });
        inset.forEach((q, i) => rivets(g, q, inset[(i + 1) % inset.length], 0.05 * s, 0.005 * s, RIV));
      } else if (kind === 'C') {
        streak(0.4, num(0) * 1.3, 0.2);
        ring(num(0), num(1), 'rgba(150,158,163,0.3)');
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          g.fillStyle = RIV;
          g.beginPath();
          g.arc(x + Math.cos(a) * num(0) * 0.82 * s, y + Math.sin(a) * num(1) * 0.82 * s, 0.0055 * s, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = 'rgba(14,15,17,0.7)';
        g.fillRect(x - 0.006 * s, y - num(1) * 0.7 * s, 0.012 * s, num(1) * 0.7 * s);
      } else if (kind === 'O') ring(num(0), num(1), 'rgba(20,22,25,0.1)');
      else if (kind === 'G') { const [bx, by, bw, bh] = box(); grille(bx, by, bw, bh, num(0), num(1), DARK); }
      else if (kind === 'Y') {
        const [bx, by, bw, bh] = box();
        for (const i of [0, 1]) for (const j of [0, 1]) grille(bx + bw * (0.02 + i * 0.51), by + bh * (0.02 + j * 0.53), bw * 0.46, bh * 0.43, 7, 3, 'rgba(58,34,28,0.95)');
      } else if (kind === 'Z') {
        g.save();
        g.beginPath();
        g.ellipse(x, y, num(0) * s, num(1) * s, 0, 0, Math.PI * 2);
        g.clip();
        grille(x - num(0) * s, y - num(1) * s, 2 * num(0) * s, 2 * num(1) * s, 1, 9, DARK);
        g.restore();
        ring(num(0), num(1));
      } else if (kind === 'S') poly(DARK);
      else if (kind === 'V') {
        poly('rgba(176,184,188,0.22)');
        line(g, p, w * 1.3, SEAM, true);
        const [x1, y1] = p[2], lo = Math.max(y, y1), dx = x1 - x;
        g.fillStyle = DARK;
        for (const f of [0.2, 0.72]) g.fillRect(x + dx * f, lo - 0.1 * s, 0.028 * s, 0.085 * s);
        g.fillRect(x + dx * 0.5 - 0.03 * s, Math.min(y, y1) + 0.03 * s, 0.06 * s, 0.02 * s);
      } else if (kind === 'X') {
        const len = num(1) * s, n = 3, h = 0.013 * s;
        g.fillStyle = 'rgba(40,46,53,0.6)';
        for (let i = 0; i < n; i++) {
          // (broken up into "words")
          for (let u = 0, k = 0; u < len * (i === 0 ? 0.7 : 1); k++) {
            const ww = (0.02 + ((k * 7 + i * 5) % 4) * 0.008) * s, o = (i - 1) * h * 1.9;
            if (num(0)) g.fillRect(x + o, y - len / 2 + u, h, ww);
            else g.fillRect(x - len / 2 + u, y + o, ww, h);
            u += ww + 0.01 * s;
          }
        }
      } else if (kind === 'W') word(String(ex[0]), 0.085, (Math.PI / 2) * sx);
      else if (kind === 'N') word('NO STEP', 0.05, (-sx * -num(0) * Math.PI) / 180);
      else if (kind === 'P') line(g, p, w * 1.2, 'rgba(14,15,17,0.8)', true);
      else if (kind === 'K') {
        if (canvas === 's') streak(0.12, 0.05, 0.3);
        g.fillStyle = 'rgba(22,22,22,0.75)';
        if (canvas === 's') g.fillRect(x - 0.016 * s, y - 0.045 * s, 0.032 * s, 0.09 * s);
        else g.fillRect(x - 0.05 * s, y - 0.016 * s, 0.1 * s, 0.032 * s);
        g.fillStyle = 'rgba(150,156,160,0.5)';
        g.fillRect(x - 0.008 * s, y - 0.01 * s, 0.016 * s, 0.02 * s);
      } else if (kind === 'F') {
        // the light cross-hatched emblems under the canopy's sill
        g.strokeStyle = 'rgba(206,214,218,0.6)';
        g.lineWidth = 0.012 * s;
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI, c = Math.cos(a) * 0.065 * s, d = Math.sin(a) * 0.065 * s;
          g.beginPath();
          g.moveTo(x - c, y - d);
          g.lineTo(x + c, y + d);
          g.stroke();
        }
        g.strokeRect(x - 0.035 * s, y - 0.035 * s, 0.07 * s, 0.07 * s);
      } else if (kind === 'H') {
        g.fillStyle = 'rgba(214,220,222,0.55)';
        for (let i = 0; i < 4; i++) g.fillRect(x - num(0) * s * 0.5, y + (i - 1.5) * 0.026 * s, num(0) * s * (0.72 + ((i * 3) % 4) * 0.09), 0.013 * s);
      }
    }
  }
}

/** The fin's shield, our own drawing: gold wings and a star on blue over a white scroll. */
export function finShield(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  const shield = (k: number) => {
    g.beginPath();
    g.moveTo(-0.8 * k * r, -0.9 * k * r);
    g.lineTo(0.8 * k * r, -0.9 * k * r);
    g.quadraticCurveTo(0.95 * k * r, 0.35 * k * r, 0, 0.95 * k * r);
    g.quadraticCurveTo(-0.95 * k * r, 0.35 * k * r, -0.8 * k * r, -0.9 * k * r);
    g.fill();
  };
  g.fillStyle = '#c7a43c';
  shield(0.92);
  g.fillStyle = '#23367a';
  shield(0.84);
  g.fillStyle = '#d8b545';
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.moveTo(sx * r * 0.08, r * 0.2);
      g.quadraticCurveTo(sx * r * (0.35 + k * 0.08), r * (0.15 - k * 0.1), sx * r * (0.5 - k * 0.06), -r * (0.2 + k * 0.16));
      g.quadraticCurveTo(sx * r * 0.12, -r * 0.25, sx * r * 0.08, r * 0.2);
      g.fill();
    }
  }
  g.fillStyle = '#e6e7e4';
  g.beginPath();
  g.arc(0, r * 0.26, r * 0.17, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#8f2a2c';
  g.beginPath();
  g.arc(0, r * 0.26, r * 0.08, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#d9dad6';
  g.lineWidth = r * 0.24;
  g.beginPath();
  g.arc(0, -r * 0.35, r * 1.2, Math.PI * 0.2, Math.PI * 0.8);
  g.stroke();
  g.strokeStyle = '#5a606a';
  g.lineWidth = r * 0.06;
  g.setLineDash([r * 0.08, r * 0.05]);
  g.beginPath();
  g.arc(0, -r * 0.35, r * 1.2, Math.PI * 0.23, Math.PI * 0.77);
  g.stroke();
  g.restore();
}

export interface DetailPlace {
  /** the painted skin, and the body's lofted surface */
  skin: (g: THREE.BufferGeometry) => void;
  skinTop: (z: number, x: number) => number;
  belly: (z: number) => number;
  eyes: THREE.Vector3[];
  /** the canopy's half width and its sill's height */
  canopyW: (z: number) => number;
  rail: (z: number) => number;
  boomBottom: (z: number) => number;
  tankX: (z: number) => number;
  finX: number;
}

let screenTex: THREE.CanvasTexture | null = null;
/** The wide cockpit display as it looks lit up (an attitude ball, a map, stores and number keys). */
function screen(): THREE.CanvasTexture {
  if (screenTex) return screenTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  const R = (col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  R('#0a0d12', 0, 0, 512, 256);
  R('#10182a', 10, 10, 492, 236);
  g.fillStyle = '#2f6fc0';
  g.beginPath(); g.arc(95, 95, 56, Math.PI, 0); g.fill();
  g.fillStyle = '#b39b2c';
  g.beginPath(); g.arc(95, 95, 56, 0, Math.PI); g.fill();
  R('#f2f2ea', 60, 94, 70, 3);
  for (const k of [-30, -15, 15, 30]) R('#e8e8e0', 80, 95 + k, 30, 2);
  R('#3f8f4a', 170, 24, 160, 130);
  for (let i = 0; i < 18; i++) R(i % 3 ? '#58ad60' : '#cfe8c8', 176 + ((i * 47) % 140), 32 + ((i * 29) % 112), 10 + ((i * 13) % 26), 3);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) R(['#58c060', '#d6c23c', '#5f8fd8'][(i + j) % 3], 352 + i * 28, 30 + j * 40, 18, 22);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) R('#b9c4cc', 34 + i * 120, 180 + j * 14, 56, 4);
  for (let i = 0; i < 20; i++) R('#e2e6e8', 14 + i * 25, 4, 12, 4);
  screenTex = new THREE.CanvasTexture(c);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = 4;
  return screenTex;
}

/** The raised details: antennas, scoops, fairings, and the cockpits' fittings seen through the canopy. */
export function buildDetails(v: AirframeVisual, p: DetailPlace): void {
  const pm = partMaterials();
  const detail = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = v.addMesh(g, m);
    o.userData.detail = true;
    return o;
  };
  const inside = (g: THREE.BufferGeometry, m: THREE.Material) => v.hideInCockpit.push(detail(g, m));
  const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number) => {
    const g = new THREE.SphereGeometry(1, 12, 8);
    g.scale(rx, ry, rz);
    g.translate(x, y, z);
    return strip(g);
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, r = 0.01, tilt = 0) => {
    const g = Math.max(w, h, d) < 0.05 ? new THREE.BoxGeometry(w, h, d) : roundBox(w, h, d, r, 1); // (knobs and clips: plain boxes)
    if (tilt) g.rotateX(tilt);
    g.translate(x, y, z);
    return strip(g);
  };
  const skinParts: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  // on the back: the light blade and, ahead of it, the flat round satellite antenna
  const light = new THREE.MeshStandardMaterial({ color: 0xd5d7d4, roughness: 0.55, metalness: 0.02 });
  const zs = -1.76, ys = p.skinTop(zs, 0), slope = Math.atan2(p.skinTop(zs - 0.1, 0) - p.skinTop(zs + 0.1, 0), 0.2);
  detail(join([lathe([[0.12, -0.012], [0.12, 0.006], [0.112, 0.014], [0.06, 0.02], [0.002, 0.022]], 28).rotateX(-Math.PI / 2 + slope).translate(0, ys + 0.003, zs)]), light);
  // a small blade under the nose, behind the two long ones
  skinParts.push(blade(new THREE.Vector3(0, p.belly(-4.54) + 0.01, -4.6), 0.09, 0.1, new THREE.Vector3(0, -1, 0)));
  // raised covers on the engine bays, inboard and outboard of each engine, and one on the middle
  for (const sx of [-1, 1]) for (const x of [1.04, 0.36]) skinParts.push(ball(sx * x, p.skinTop(4.57, x), 4.57, 0.045, 0.03, 0.13));
  skinParts.push(ball(0.13, p.skinTop(4.25, 0.13), 4.25, 0.035, 0.02, 0.08));
  // the six-sided fairing on the belly
  {
    const s = new THREE.Shape();
    ([[0.145, 0.16], [0.145, -0.2], [0.085, -0.36], [-0.085, -0.36], [-0.145, -0.2], [-0.145, 0.16], [-0.04, 0.36], [0.04, 0.36]] as P2[]).forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z)));
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 });
    g.rotateX(Math.PI / 2);
    g.translate(0, p.belly(-0.15) + 0.03, -0.15);
    skinParts.push(strip(g));
  }
  for (const sx of [-1, 1]) {
    // the cooling scoop on each tank's side, its mouth facing forward
    const x = p.tankX(3.4), y = -0.3;
    const scoop = lathe([[0.05, -0.32], [0.062, -0.28], [0.066, -0.05], [0.05, 0.16], [0.02, 0.3], [0.002, 0.33]], 16);
    scoop.scale(1, 0.9, 1);
    skinParts.push(strip(scoop.translate(sx * (x + 0.035), y, 3.43)));
    dark.push(strip(new THREE.CircleGeometry(0.048, 16).rotateY(Math.PI).translate(sx * (x + 0.035), y, 3.43 - 0.318)));
    // the square exhaust under each tail boom, open to the rear
    const yb = p.boomBottom(7.06);
    skinParts.push(box(sx * 1.56, yb - 0.04, 7.06, 0.2, 0.13, 0.26, 0.02));
    dark.push(box(sx * 1.51, yb - 0.05, 7.192, 0.075, 0.075, 0.006, 0.002), box(sx * 1.61, yb - 0.05, 7.192, 0.075, 0.075, 0.006, 0.002));
    // the rudder's actuator fairing, on both faces of the fin
    for (const s of [-1, 1]) skinParts.push(ball(sx * p.finX + s * 0.045, 0.96, 7.5, 0.035, 0.035, 0.2));
  }
  p.skin(join(skinParts));
  detail(join(dark), pm.darkMetal);
  // --- the cockpits -----------------------------------------------------------
  const black: THREE.BufferGeometry[] = [], grey: THREE.BufferGeometry[] = [], green: THREE.BufferGeometry[] = [], hose: THREE.BufferGeometry[] = [], screens: THREE.BufferGeometry[] = [], yellow: THREE.BufferGeometry[] = [];
  const tubeAlong = (pts: [number, number, number][], r: number, seg = 24) => strip(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), seg, r, 5, false));
  p.eyes.forEach((e, i) => {
    const pz = e.z - 0.64, w = Math.min(0.66, 2 * (p.canopyW(pz) - 0.09));
    // the panel with its one wide screen, leaning back
    grey.push(box(0, e.y - 0.45, pz - 0.03, w, 0.42, 0.04, 0.012, -0.22));
    const s = new THREE.PlaneGeometry(w - 0.1, (w - 0.1) * 0.46);
    s.rotateX(-0.22);
    s.translate(0, e.y - 0.39, pz + 0.004);
    screens.push(s); // (keeps its texture coordinates)
    grey.push(box(0, e.y - 0.72, pz + 0.02, 0.2, 0.26, 0.12, 0.015));
    // the rear cockpit's own hood over its panel, and the bulkhead behind the front seat
    if (i === 1) {
      black.push(box(0, e.y - 0.21, pz - 0.12, w + 0.04, 0.05, 0.24, 0.02, 0.08));
      black.push(box(0, e.y - 0.42, pz - 0.2, w * 0.9, 0.36, 0.12, 0.02, 0.2));
    }
    for (const sx of [-1, 1]) {
      // the side consoles with their rows of knobs and switches
      const cx = sx * (p.canopyW(e.z) - 0.1);
      grey.push(box(cx, e.y - 0.62, e.z - 0.12, 0.13, 0.07, 0.82, 0.012));
      for (let k = 0; k < 9; k++) black.push(box(cx + (k % 2 ? 0.03 : -0.03), e.y - 0.575, e.z - 0.46 + k * 0.08, 0.026, 0.03, 0.026, 0.006));
      // the yellow and black ejection handles, and the seat's green cushions
      yellow.push(tubeAlong([[sx * 0.2, e.y - 0.78, e.z - 0.14], [sx * 0.2, e.y - 0.7, e.z - 0.18], [sx * 0.2, e.y - 0.7, e.z - 0.28], [sx * 0.2, e.y - 0.78, e.z - 0.3]], 0.011, 14));
      // the seat's tall side posts, with their lightening holes
      grey.push(box(sx * 0.205, e.y - 0.13, e.z + 0.33, 0.035, 0.42, 0.09, 0.008, 0.2));
      for (let k = 0; k < 3; k++) black.push(strip(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 10).rotateZ(Math.PI / 2).translate(sx * 0.225, e.y - 0.2 + k * 0.07, e.z + 0.315 + k * 0.014)));
    }
    green.push(box(0, e.y - 0.45, e.z + 0.2, 0.36, 0.5, 0.05, 0.02, 0.2));
    // the oxygen bottle and its white hose on the seat's left
    green.push(strip(new THREE.CapsuleGeometry(0.032, 0.12, 4, 12).translate(-0.27, e.y - 0.46, e.z + 0.08)));
    hose.push(tubeAlong([[-0.27, e.y - 0.36, e.z + 0.08], [-0.32, e.y - 0.31, e.z + 0.14], [-0.29, e.y - 0.4, e.z + 0.22], [-0.33, e.y - 0.44, e.z + 0.1], [-0.36, e.y - 0.38, e.z - 0.05]], 0.009, 30));
  });
  // the cable and clips along both sills
  for (const sx of [-1, 1]) {
    const pts: [number, number, number][] = [];
    for (let z = -5.2; z <= -2.75; z += 0.15) pts.push([sx * (p.canopyW(z) - 0.035), p.rail(z) + 0.035, z]);
    hose.push(tubeAlong(pts, 0.006, 60));
    for (const q of pts) black.push(box(q[0], q[1], q[2], 0.02, 0.02, 0.028, 0.004));
  }
  // the deck behind the rear seat: two round wells side by side
  for (const sx of [-1, 1]) {
    const y = p.rail(-2.81) + 0.035;
    grey.push(strip(new THREE.TorusGeometry(0.068, 0.01, 8, 24).rotateX(Math.PI / 2).translate(sx * 0.12, y, -2.81)));
    black.push(strip(new THREE.CircleGeometry(0.066, 24).rotateX(-Math.PI / 2).translate(sx * 0.12, y + 0.002, -2.81)));
  }
  inside(join(black), pm.rubber);
  inside(join(grey), pm.frame);
  inside(join(green), new THREE.MeshStandardMaterial({ color: 0x2f4a35, roughness: 0.9, metalness: 0 }));
  inside(join(hose), light);
  inside(join(yellow), new THREE.MeshStandardMaterial({ color: 0xc9a52c, roughness: 0.6, metalness: 0 }));
  for (const s of screens) inside(s, new THREE.MeshBasicMaterial({ map: screen(), color: 0xb8b8b8 }));
}
