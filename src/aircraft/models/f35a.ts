// Lockheed Martin F-35A Lightning II: 15.67 m long, 10.7 m span, 4.38 m tall.
// Modelled from the player's eight photos, measured on gridded enlargements: from straight above (the
// planform, the canopy, the stabs), side-on (two: the profile, the canopy and the fins), head-on (the
// intakes, the canopy, the gear), dead astern (the nozzle, the fin roots, the track), from below with the
// bays open and in afterburner, and banking from the front.
// What the photos show: a short pointed radome with a chine round its middle, the EOTS's faceted window
// under the chin; an angular canopy, smoke-tinted, 1.1 m wide and 3 m long, its one frame bow AHEAD of
// the pilot; behind it the spine stays high (only 15 cm below the canopy top) all the way to the fins;
// a flat-bottomed body 3.2 m across at the chines, whose line runs from the nose along the intake tops
// into the wing, the upper body narrowing sharply above it to the spine; tall diverterless intakes (a bump on the body
// wall in front of each mouth, the lips swept and raked so the top outer corner is foremost); the wing
// set at the chine (level with the intake tops and the top of the nozzle), 34 deg leading edge, the trailing edge swept
// slightly forward, a short leading-edge extension where it meets the body; the round F135 nozzle ending
// 1.5 m before the tail does, between two flat booms at wing level that carry the twin fins (canted out
// 17.5 deg, roots at +-1.5 m) and the big all-moving tailplanes, whose trailing edges are the last thing on the jet; two
// weapons bays side by side under the belly, each with two doors; the main wheels well outboard (4.4 m
// track) under the wing roots. Matte dark grey with lighter edge seals and panel outlines.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section } from './builder';
import { P2, loftProfile, keyedProfile, stations, mergeStations, wing, WingStation, finMatrix, both, mirror, join, stamp, lathe, rrect, Livery, skinMaterial, line, rivets, weather, prng, stencil, LINE, LINE_LIGHT, sstep, resample, curve } from './kit';
import { intake, partMaterials, blade, formationStrip, acrylic } from './parts';
import { buildCanopy, buildGearSet, wingPanels, finPanels, sectionsFromProfile } from './common';
import { bayInteriorMaterial, skinPanel, swingSign } from './f22';
import { nozzleF135 } from './nozzles';

interface Sec {
  yb: number;
  xb: number;
  xs: number;
  ys: number;
  xc: number;
  yc: number;
  xsh: number;
  ysh: number;
  xsp: number;
  ysp: number;
  hump: number;
  /** 0..1: how far the belly is shaped into the two bays' faceted bulges (0 = flat) */
  bulge: number;
  /** the wing-root fillet: how far out (m) and up (m) above the chine the upper side flares before
   *  rising to the shoulder (0 = no fillet: the side rounds straight up from the chine) */
  fx: number;
  fy: number;
  /** the belly's lobe (the 3D model): the centre's height above the lobe's bottom, the lobe's centre and
   *  half-width across, its outer foot and the belly's outer edge above the bottom (m); none = the bulges */
  lobe?: [number, number, number, number, number];
  /** the belly's seven points across, given outright (behind the bays, where the 3D model's belly is a flat
   *  bottom, a rounded corner and a step out to the side: none of the shapes above) */
  bp?: P2[];
}

// the weapons bays' extent (z) and their doors' edges across (x): the keel hinge, the doors' joint, the outer hinge
const BAY: P2 = [-0.9, 3.1];
const BAY_KEEL = 0.08;
const BAY_MID = 0.6;
const BAY_OUT = 0.98;

/**
 * Cross-section (right half, bottom centre to top centre): a flat belly to a rounded edge, the lower
 * wall leaning out to the chine, the upper side rounding in over the shoulder to a broad crown. The
 * F-35's body is smoother than the Raptor's: the chine is a soft edge, not a knife.
 * Over the bays the belly is two shallow faceted bulges, one per bay, each door a flat face (the inner
 * from the keel, the outer out to the lower wall), their ridge lowest at the doors' joint, with a shallow
 * channel down the keel between the bays (the underside photos; the doors stay flat and flush).
 */
function sec(k: Sec): P2[] {
  const kx = Math.min(k.xb * 0.082, BAY_KEEL);
  let lobe: P2[];
  if (k.bp) lobe = k.bp;
  else if (k.lobe) {
    // a flat centre, then a lobe running down the belly: beside the bays' front the bottoms of the intake
    // ducts outboard, over the bays a ridge where each bay's doors meet (the 3D model)
    const [c, xl, wl, e, e2] = k.lobe;
    lobe = [[0, k.yb + c], [kx, k.yb + c], [xl - wl, k.yb + c], [xl - wl * 0.25, k.yb], [xl + wl * 0.25, k.yb], [xl + wl, k.yb + e], [k.xb, k.yb + e2]];
  } else {
    // (the ridge where each bay's doors meet; outboard of the bays the belly runs on flat over the gear bays)
    const yc = k.yb + BULGE_KEEL * k.bulge, xm = Math.min(k.xb * 0.53, BAY_MID), yo = k.yb + 0.012 + BULGE_OUT * k.bulge;
    const on = (t: number): P2 => [kx + (xm - kx) * t, yc + (k.yb - yc) * t];
    const out = (t: number): P2 => [xm + (k.xb - xm) * t, k.yb + (yo - k.yb) * t];
    lobe = [[0, yc], [kx, yc], on(0.6), [xm, k.yb], out(0.3), out(0.65), [k.xb, yo]];
  }
  return [
    ...lobe,
    [k.xs, k.ys],
    [k.xc - 0.01, k.yc - 0.03],
    [k.xc, k.yc],
    [k.xc - 0.025 - k.fx, k.yc + 0.03 + k.fy],
    [k.xsh, k.ysh],
    [k.xsp, k.ysp],
    [k.xsp * 0.62, k.ysp + k.hump * 0.75],
    [k.xsp * 0.3, k.ysp + k.hump * 0.95],
    [0, k.ysp + k.hump],
  ];
}

const S = (yb: number, xb: number, xs: number, ys: number, xc: number, yc: number, xsh: number, ysh: number, xsp: number, ysp: number, hump: number, bulge = 0, fx = 0, fy = 0, lobe?: Sec['lobe'], bp?: P2[]): P2[] =>
  sec({ yb, xb, xs, ys, xc, yc, xsh, ysh, xsp, ysp, hump, bulge, fx, fy, lobe, bp });
/** the belly's points across (the centre, the lobe, the outer edge) at the start of every section */
const NB = 7;
/** the belly's height at x across a section */
function bellyAt(p: P2[], x: number): number {
  for (let i = 0; i < NB - 1; i++) if (x <= p[i + 1][0] || i === NB - 2) {
    const t = (x - p[i][0]) / Math.max(1e-6, p[i + 1][0] - p[i][0]);
    return p[i][1] + (p[i + 1][1] - p[i][1]) * Math.min(1, t);
  }
  return p[0][1];
}
/** the bays' bulges: the keel channel and the doors' outer edges this much above the ridge (m) */
const BULGE_KEEL = 0.05;
const BULGE_OUT = 0.06;

/** nose tip and the end of the body (the nozzle grows out of it) */
const NOSE_Z = -8.0;
const BODY_END = 5.55;

// Off the photos (z from the top view, heights from the side views, widths from the top and head-on
// views): the radome a short cone, 1.1 m deep where the canopy starts 1.9 m back; the forebody, sharp-
// chined, widening to 1.6 m across under the canopy; between the intakes the body wall (the intake skins are the outside
// there); from z -2.4 back the full body: the chines 0.2 m up (the wing's line), 3.2 m across behind the
// intakes, 2.8 m at the wing's trailing edge; above them the upper body narrows to 2.1 m at 0.6 m up and
// 1.0 m at the spine shoulders (the two-view drawing's front view); the spine 1.2 m up (the canopy's
// top is 1.34 m), easing down to 1.0 m between the fins; the belly flat over the bays, 0.8 m down;
// behind the bays the lower body pulls in round the engine (1.3 m across at the wing's trailing edge,
// the nozzle's own width at the tail, the rear photo) and sweeps up to the nozzle, the chines running
// on as a thin shelf to the narrow tail booms.
const BODY = keyedProfile([
  { z: NOSE_Z, pts: S(-0.05, 0.004, 0.008, -0.05, 0.012, -0.05, 0.008, -0.04, 0.004, -0.035, 0.002) },
  // every 0.4-0.6 m: each section fitted to a slice of a 3D scan of the reference model (scaled to the real
  // length), leaving out what is not body there: the canopy, the intakes' outer skins (-3.9 and -3.1 keep
  // their lower walls between the ducts; the chine runs on at 0.3 m up to the intakes' roofs), the wing beyond the chines, the keel fairing, the tail booms
  // and fins, the chin's sensor fairing (each its own part)
  { z: -7.6, pts: S(-0.268, 0.048, 0.126, -0.173, 0.238, -0.009, 0.197, 0.047, 0.1, 0.119, 0.024) },
  { z: -7.2, pts: S(-0.408, 0.092, 0.196, -0.248, 0.382, 0.027, 0.278, 0.145, 0.132, 0.251, 0.034) },
  { z: -6.8, pts: S(-0.555, 0.028, 0.2, -0.413, 0.472, 0.055, 0.331, 0.225, 0.14, 0.36, 0.045) },
  { z: -6.4, pts: S(-0.578, 0.2, 0.272, -0.45, 0.542, 0.087, 0.363, 0.289, 0.166, 0.452, 0.089) },
  { z: -6, pts: S(-0.573, 0.247, 0.278, -0.479, 0.593, 0.113, 0.378, 0.36, 0.233, 0.484, 0.049) },
  { z: -5.6, pts: S(-0.6, 0.267, 0.324, -0.456, 0.633, 0.156, 0.452, 0.369, 0.292, 0.53, 0.042) },
  { z: -5.2, pts: S(-0.611, 0.295, 0.333, -0.49, 0.679, 0.191, 0.486, 0.428, 0.366, 0.557, 0.035) },
  { z: -4.8, pts: S(-0.645, 0.296, 0.353, -0.501, 0.722, 0.236, 0.546, 0.455, 0.432, 0.576, 0.03) },
  { z: -4.4, pts: S(-0.665, 0.255, 0.4, -0.512, 0.76, 0.293, 0.63, 0.447, 0.52, 0.589, 0.044) },
  { z: -4.15, pts: S(-0.685, 0.42, 0.52, -0.32, 0.79, 0.3, 0.68, 0.465, 0.525, 0.64, 0.07, 0, 0, 0, undefined,
    [[0, -0.685], [0.08, -0.685], [0.2, -0.685], [0.28, -0.683], [0.335, -0.66], [0.365, -0.6], [0.42, -0.5]]) },
  // (-3.9 and -3.3: the lower body narrows to a keel between the intakes, its sides curving up to the
  // intakes' inner walls, as on the 3D model)
  { z: -3.9, pts: S(-0.7, 0.37, 0.66, -0.1, 0.835, 0.3, 0.72, 0.49, 0.533, 0.693, 0.1, 0, 0, 0, undefined,
    [[0, -0.7], [0.08, -0.7], [0.22, -0.7], [0.32, -0.698], [0.37, -0.67], [0.4, -0.6], [0.46, -0.5]]) },
  { z: -3.3, pts: S(-0.75, 0.4, 0.89, -0.05, 1.06, 0.33, 0.86, 0.52, 0.42, 0.945, 0.26, 0, 0, 0, undefined,
    [[0, -0.75], [0.08, -0.75], [0.25, -0.748], [0.35, -0.745], [0.4, -0.72], [0.43, -0.66], [0.47, -0.57]]) },
  { z: -3.1, pts: S(-0.77, 0.44, 0.92, -0.1, 1.1, 0.35, 0.88, 0.515, 0.4, 0.965, 0.245, 0, 0, 0, undefined,
    [[0, -0.77], [0.08, -0.77], [0.25, -0.768], [0.36, -0.765], [0.41, -0.73], [0.46, -0.64], [0.53, -0.54]]) },
  // (the floor of the intake trunks starts here, in a step 12 cm long, level with the intakes' bottom lips)
  { z: -2.98, pts: S(-0.755, 0.93, 0.95, -0.3, 1.13, 0.35, 0.88, 0.515, 0.395, 0.958, 0.25, 0.05, 0, 0, undefined,
    [[0, -0.755], [0.08, -0.755], [0.25, -0.755], [0.4, -0.735], [0.5, -0.685], [0.75, -0.68], [0.93, -0.67]]) },
  { z: -2.75, pts: S(-0.775, 1.15, 1.2, -0.45, 1.36, 0.28, 0.87, 0.528, 0.383, 0.943, 0.257, 0.15, 0, 0, undefined,
    [[0, -0.772], [0.08, -0.772], [0.3, -0.77], [0.5, -0.735], [0.72, -0.728], [0.95, -0.73], [1.15, -0.71]]) },
  { z: -2.4, pts: S(-0.81, 1.333, 1.44, -0.633, 1.72, 0.2, 0.858, 0.55, 0.365, 0.919, 0.268, 0.3, 0.005, -0.01, [0.03, 1.0, 0.3, 0.03, 0.08]) },
  { z: -2, pts: S(-0.87, 1.388, 1.496, -0.507, 1.739, 0.2, 0.841, 0.577, 0.354, 0.901, 0.258, 0.53, 0.067, 0.07, undefined,
    [[0, -0.84], [0.1, -0.8], [0.2, -0.78], [0.72, -0.79], [0.9, -0.86], [1.32, -0.86], [1.39, -0.81]]) },
  { z: -1.5, pts: S(-0.88, 1.403, 1.524, -0.465, 1.749, 0.2, 0.845, 0.585, 0.413, 0.858, 0.255, 0.85, 0.063, 0.07, undefined,
    [[0, -0.87], [0.1, -0.85], [0.2, -0.79], [0.72, -0.78], [0.9, -0.86], [1.32, -0.88], [1.4, -0.84]]) },
  { z: -1.28, pts: S(-0.88, 1.42, 1.53, -0.475, 1.75, 0.2, 0.833, 0.59, 0.431, 0.837, 0.263, 1, 0.07, 0.08, undefined,
    [[0, -0.79], [0.2, -0.783], [0.35, -0.78], [0.72, -0.78], [0.82, -0.8], [1.02, -0.868], [1.42, -0.87]]) },
  { z: -1, pts: S(-0.88, 1.435, 1.538, -0.482, 1.75, 0.2, 0.824, 0.595, 0.445, 0.82, 0.27, 1, 0.08, 0.085, undefined,
    [[0, -0.785], [0.3, -0.78], [0.5, -0.78], [0.72, -0.78], [0.8, -0.79], [1, -0.866], [1.435, -0.88]]) },
  { z: -0.5, pts: S(-0.875, 1.413, 1.577, -0.474, 1.75, 0.2, 0.847, 0.583, 0.4, 0.852, 0.21, 1, 0.073, 0.105, undefined,
    [[0, -0.782], [0.35, -0.78], [0.5, -0.78], [0.71, -0.78], [0.79, -0.788], [1, -0.866], [1.413, -0.875]]) },
  { z: -0.2, pts: S(-0.89, 1.459, 1.54, -0.504, 1.75, 0.2, 0.917, 0.56, 0.381, 0.852, 0.18, 1, 0.035, 0.085, undefined,
    [[0, -0.782], [0.42, -0.78], [0.5, -0.78], [0.7, -0.78], [0.79, -0.788], [1, -0.86], [1.44, -0.87]]) },
  { z: 0, pts: S(-0.89, 1.459, 1.54, -0.504, 1.75, 0.2, 0.917, 0.56, 0.381, 0.852, 0.18, 1, 0.035, 0.085, undefined,
    [[0, -0.782], [0.45, -0.785], [0.545, -0.868], [0.645, -0.86], [0.73, -0.788], [1, -0.85], [1.459, -0.858]]) },
  { z: 0.2, pts: S(-0.89, 1.459, 1.54, -0.504, 1.75, 0.2, 0.917, 0.56, 0.381, 0.852, 0.18, 1, 0.035, 0.085, undefined,
    [[0, -0.785], [0.42, -0.79], [0.515, -0.888], [0.665, -0.888], [0.75, -0.79], [1, -0.842], [1.455, -0.85]]) },
  { z: 0.6, pts: S(-0.92, 1.442, 1.548, -0.517, 1.75, 0.2, 0.915, 0.557, 0.354, 0.865, 0.147, 1, 0.035, 0.085, undefined,
    [[0, -0.8], [0.4, -0.805], [0.49, -0.903], [0.69, -0.903], [0.755, -0.805], [1, -0.82], [1.442, -0.827]]) },
  { z: 1.2, pts: S(-0.92, 1.391, 1.542, -0.563, 1.75, 0.197, 0.91, 0.558, 0.375, 0.849, 0.146, 1, 0.04, 0.088, undefined,
    [[0, -0.81], [0.4, -0.82], [0.48, -0.912], [0.68, -0.908], [0.79, -0.812], [1, -0.8], [1.391, -0.782]]) },
  { z: 1.6, pts: S(-0.92, 1.349, 1.545, -0.56, 1.75, 0.194, 0.899, 0.56, 0.359, 0.859, 0.129, 1, 0.04, 0.09, undefined,
    [[0, -0.82], [0.4, -0.83], [0.48, -0.912], [0.68, -0.905], [0.755, -0.82], [0.98, -0.77], [1.349, -0.762]]) },
  { z: 2, pts: S(-0.92, 1.34, 1.508, -0.7, 1.75, 0.19, 0.918, 0.55, 0.39, 0.84, 0.14, 1, 0.04, 0.09, undefined,
    [[0, -0.832], [0.4, -0.84], [0.48, -0.91], [0.68, -0.905], [0.755, -0.83], [0.97, -0.745], [1.34, -0.73]]) },
  { z: 2.5, pts: S(-0.89, 1.36, 1.49, -0.6, 1.75, 0.184, 0.908, 0.553, 0.406, 0.829, 0.14, 1, 0.04, 0.125, undefined,
    [[0, -0.865], [0.38, -0.858], [0.5, -0.872], [0.65, -0.86], [0.85, -0.79], [0.96, -0.72], [1.36, -0.7]]) },
  { z: 3.05, pts: S(-0.86, 1.37, 1.48, -0.58, 1.75, 0.18, 0.877, 0.557, 0.432, 0.82, 0.135, 1, 0.03, 0.13, undefined,
    [[0, -0.86], [0.3, -0.86], [0.5, -0.86], [0.72, -0.845], [0.85, -0.75], [0.94, -0.65], [1.37, -0.63]]) },
  { z: 3.3, pts: S(-0.855, 1.36, 1.47, -0.5, 1.74, 0.18, 0.86, 0.53, 0.465, 0.791, 0.158, 0.75, 0.03, 0.13, undefined,
    [[0, -0.855], [0.3, -0.855], [0.42, -0.855], [0.6, -0.85], [0.74, -0.75], [0.88, -0.6], [1.36, -0.56]]) },
  { z: 3.6, pts: S(-0.83, 0.92, 1.208, -0.282, 1.7, 0.18, 0.862, 0.53, 0.46, 0.785, 0.15, 0.3, 0.03, 0.12, undefined,
    [[0, -0.83], [0.3, -0.827], [0.42, -0.822], [0.56, -0.79], [0.7, -0.725], [0.82, -0.605], [0.92, -0.49]]) },
  { z: 4, pts: S(-0.78, 0.8, 0.86, -0.38, 1.5, 0.17, 0.782, 0.58, 0.399, 0.802, 0.117, 0.07, 0.03, 0.1, undefined,
    [[0, -0.78], [0.2, -0.77], [0.35, -0.76], [0.5, -0.74], [0.62, -0.685], [0.72, -0.585], [0.8, -0.47]]) },
  { z: 4.4, pts: S(-0.766, 0.76, 0.82, -0.3, 1.18, 0.17, 0.783, 0.552, 0.376, 0.785, 0.11, 0, 0, 0, undefined,
    [[0, -0.766], [0.2, -0.72], [0.35, -0.708], [0.48, -0.68], [0.6, -0.625], [0.68, -0.54], [0.76, -0.42]]) },
  { z: 4.7, pts: S(-0.7, 0.71, 0.8, -0.2, 1.097, 0.167, 0.718, 0.555, 0.372, 0.752, 0.112, 0, 0, 0, undefined,
    [[0, -0.69], [0.2, -0.665], [0.35, -0.65], [0.47, -0.615], [0.57, -0.55], [0.64, -0.46], [0.71, -0.34]]) },
  { z: 5, pts: S(-0.61, 0.64, 0.69, -0.16, 1.285, -0.005, 0.663, 0.507, 0.35, 0.698, 0.104, 0, 0, 0, undefined,
    [[0, -0.61], [0.15, -0.6], [0.28, -0.585], [0.4, -0.55], [0.5, -0.48], [0.58, -0.4], [0.64, -0.29]]) },
  { z: 5.3, pts: S(-0.55, 0.54, 0.585, -0.2, 0.997, 0.307, 0.563, 0.402, 0.296, 0.647, 0.066, 0, 0, 0, undefined,
    [[0, -0.555], [0.12, -0.55], [0.24, -0.535], [0.34, -0.5], [0.42, -0.445], [0.485, -0.375], [0.54, -0.3]]) },
  { z: BODY_END, pts: S(-0.448, 0.083, 0.393, -0.299, 0.554, 0.12, 0.409, 0.42, 0.12, 0.595, -0.003) },
]);
const BODY_SUB = [1, 1, 1, 1, 1, 1, 2, 2, 1, 1, 2, 3, 3, 3, 3];

/** where the intake skins end and run into the body (the body's own section there, outer part) */
const INTAKE_END_Z = -2.4;
const INTAKE_X = 0.9;
const INTAKE_END: P2[] = (() => {
  const q = BODY(INTAKE_END_Z);
  const xi = INTAKE_X;
  // (the belly under the intake's inner edge: between the bay ridge and the outer facet's edge)
  const yb = bellyAt(q, xi);
  const t = (q[11][0] - xi) / Math.max(1e-6, q[11][0] - q[12][0]);
  const top: P2 = [xi, q[11][1] + (q[12][1] - q[11][1]) * t];
  return resample([[xi, yb], ...q.slice(0, NB).filter((p) => p[0] > xi + 1e-3), q[7], q[8], q[9], q[10], q[11], top], 144).map(
    // (the roof's inner edge goes 6 cm under the body's skin, so the two meet in one clean line)
    ([x, y]) => [x, y > 0 ? y - 0.06 * sstep(1.3, 1.0, x) : y] as P2,
  );
})();

// the canopy: 3 m of glass from z -6.25 to -3.25, 0.9 m wide, its top 1.3 m up (the 3D model), the sills at 0.5-0.66 m.
// Angular, off the side and top photos: a straight windscreen rising 0.68 m over its first 1.15 m, a
// near-flat top, a short straight fall at the back; from above pointed at both ends with long straight
// sides; the section a pointed arch (exponent 1.7) rather than a round bubble. Behind the glass a short
// fairing runs into the high spine.
const CANOPY: Section[] = [
  { z: -6.25, w: 0.04, top: 0.02, bot: 0.02, y: 0.5, n: 1.8 },
  { z: -5.85, w: 0.26, top: 0.28, bot: 0.03, y: 0.53, n: 1.8 },
  { z: -5.45, w: 0.37, top: 0.49, bot: 0.03, y: 0.56, n: 1.75 },
  { z: -5.1, w: 0.435, top: 0.6, bot: 0.03, y: 0.59, n: 1.85 },
  { z: -4.8, w: 0.455, top: 0.645, bot: 0.03, y: 0.605, n: 1.9 },
  { z: -4.4, w: 0.46, top: 0.66, bot: 0.03, y: 0.62, n: 2 },
  { z: -3.75, w: 0.455, top: 0.615, bot: 0.03, y: 0.64, n: 2.05 },
  { z: -3.4, w: 0.45, top: 0.565, bot: 0.03, y: 0.66, n: 1.9 },
  { z: -3.0, w: 0.3, top: 0.49, bot: 0.03, y: 0.68, n: 1.8 },
  { z: -2.55, w: 0.06, top: 0.44, bot: 0.03, y: 0.7, n: 2 },
];
/** the one frame bow: ahead of the pilot's head (in the side photo it stands in front of the helmet) */
const CANOPY_BOW = -5.0;
const CANOPY_FADE: [number, number] = [-3.0, -2.6];

// the wing off a 3D scan of a reference model, its span set to the real 10.7 m: 34 deg leading edge through
// the tip at (5.35, 1.93); the trailing edge swept forward 15 deg to the tip at 3.55 (a 1.6 m tip chord);
// a leading-edge extension from the kink at x 2.45 inboard, sweeping in steeply to the intakes. With the
// real span this gives the real 42.7 m2 (the chord off the photos gave 39.6). Its section off the 3D model: 7.5% thick
// inboard of the kink, 5.7% at 2.8 m out, 4.5% at the tip.
const wle = (x: number) => -1.678 + x * 0.6745;
const wte = (x: number) => 4.9635 - x * 0.265;
const wingY = (_x: number) => 0.2;
/** the wing's chord plane at (x, z), with its tilt */
const wingAt = (z: number) => 0.2 + (z - 2.0) * Math.tan((1.2 * Math.PI) / 180);
/** the 3D model's wing has a nearly flat top and a curved underside: the chord plane arched down */
const WING_CAMBER = -0.012;
/** ...and is set 1.2 deg trailing edge up, about the middle of the chord */
const WING_TILT = (1.2 * Math.PI) / 180;
const WING_Y0 = 0.2;
const WING_PIVOT_Z = 2.0;
const WING: WingStation[] = [
  { x: 1.25, le: -1.6, te: wte(1.25), y: 0.16, t: 0.14 },
  { x: 2.45, le: wle(2.45), te: wte(2.45), y: 0.17, t: 0.145 },
  { x: 2.8, le: wle(2.8), te: wte(2.8), y: wingY(2.8), t: 0.115 },
  { x: 5.35, le: wle(5.35), te: wte(5.35), y: wingY(5.35), t: 0.09 },
];
// the all-moving tailplanes off the 3D model: tip at 3.4 m out, a 1.47 m tip chord, 34 deg leading edge,
// 0.28 m up on the booms, about 4% thick, the root trailing edge the last thing on the jet (z 7.64: the real 15.67 m)
const STAB: WingStation[] = [
  { x: 1.05, le: 4.1, te: 7.64, y: 0.28, t: 0.1 },
  { x: 1.45, le: 4.33, te: 7.55, y: 0.28, t: 0.095 },
  { x: 3.4, le: 5.63, te: 7.1, y: 0.33, t: 0.045 },
];
const STAB_PIVOT = 5.8;
// the fins: planform and place off the 3D model (13 cm further aft than the drawing had them), root
// 3.52..5.82 on the booms at +-1.44 m (0.33 m up), the tip 5.7..6.98 2.37 m up the 20.6 deg cant, thick as
// the 3D model's (18 cm at the root, 12 cm a third of the way up, 4 cm at the tip); their
// height kept at the real jet's (2.55 m above the body datum, 4.4 m above the ground: the 3D model's are 18 cm low)
const FIN: WingStation[] = [
  // (the root flares out into the deck: 33 cm thick at the deck, back to the fin's own 19 cm 0.4 m up)
  ...([[0, 0.31], [0.08, 0.285], [0.18, 0.247], [0.24, 0.215], [0.3, 0.19], [0.4, 0.163], [0.52, 0.149]] as const).map(
    ([x, t]): WingStation => ({ x, le: 3.52 + (2.18 * x) / 2.37, te: 5.82 + (1.16 * x) / 2.37, t }),
  ),
  { x: 1.15, le: 3.52 + (2.18 * 1.15) / 2.37, te: 5.82 + (1.16 * 1.15) / 2.37, t: 0.133 },
  { x: 2.37, le: 5.7, te: 6.98, t: 0.055 },
];
const RUDDER = { h0: 0.15, h1: 2.1, hinge: (h: number) => 5.4 + 0.486 * h };
const FIN_ROOT = { x: 1.438, y: 0.33, cant: 20.6 };

// --- weapons bays: two side by side under the belly, each with an inner door hinged at the keel and
// an outer door hinged at its outer edge (both swing down to hang beside the stores)

/** the insignia in one light grey, as on the jets in service (no team colours: those are on the fin band) */
function lowVis(g: CanvasRenderingContext2D, team: string, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(182,190,194,0.8)';
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  // the sign is left in the paint's own grey: cut out of the disc
  const n = team === 'blue' ? 8 : 3;
  for (let i = 0; i < n; i++) {
    const a = (-i / n) * Math.PI * 2 - Math.PI / 2;
    const rr = n === 3 ? r * 0.76 : i % 2 ? r * 0.27 : r * 0.82;
    if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
  g.fill('evenodd');
  g.restore();
}

/**
 * The markings and the lighter strips of coating, placed off the reference photos (from straight above
 * at 41.8 px a metre, the left side at 40.4): the strips over the aft body's joints with their saw-toothed
 * ends, the bands round every edge, the refuelling receptacle's marks, the canopy's frame, the rescue marks.
 */
function markings(L: Livery): void {
  const { gt, gb, gs, pt, pb, ps } = L;
  type G = CanvasRenderingContext2D;
  type Map2 = (a: number, b: number) => P2;
  const T: Map2 = (x, z) => L.T(x, z), B: Map2 = (x, z) => L.B(x, z), Sd: Map2 = (z, y) => L.S(z, y);
  const poly = (g: G, M: Map2, pts: P2[]) => {
    g.beginPath();
    pts.forEach(([a, b], i) => { const [x, y] = M(a, b); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath();
    g.fill();
  };
  const path = (g: G, M: Map2, pts: P2[], w: number, close = false) => {
    g.lineWidth = w;
    g.lineJoin = 'miter';
    g.lineCap = 'butt';
    g.beginPath();
    pts.forEach(([a, b], i) => { const [x, y] = M(a, b); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    if (close) g.closePath();
    g.stroke();
  };
  // one even tone, however many pieces overlap: drawn solid on its own sheet, then laid on
  const coat = (g: G, color: string, alpha: number, draw: (h: G) => void) => {
    const c = document.createElement('canvas');
    c.width = g.canvas.width;
    c.height = g.canvas.height;
    const h = c.getContext('2d')!;
    h.fillStyle = h.strokeStyle = color;
    draw(h);
    g.save();
    g.globalAlpha = alpha;
    g.drawImage(c, 0, 0);
    g.restore();
  };
  const TAPE = '#a4acb0', PALE = '#c3cccf';
  const hex = (x: number, z: number, rx: number, rz: number): P2[] => [[x, z - rz], [x + rx, z - rz / 2], [x + rx, z + rz / 2], [x, z + rz], [x - rx, z + rz / 2], [x - rx, z - rz / 2]];
  // a strip across the body from x0 to x1 at z, both edges saw-toothed
  const saw = (x0: number, x1: number, z: number, w: number, d: number): P2[] => {
    const n = Math.max(2, Math.round(Math.abs(x1 - x0) / 0.075));
    const at = (i: number, o: number): P2 => [x0 + ((x1 - x0) * i) / n, z + o + (i % 2 ? d : 0)];
    return [...Array.from({ length: n + 1 }, (_, i) => at(i, -w / 2)), ...Array.from({ length: n + 1 }, (_, i) => at(n - i, w / 2))];
  };

  // --- from above: the strips
  coat(gt, TAPE, 0.42, (h) => {
    for (const sx of [-1, 1]) {
      const W: Map2 = (x, z) => T(x * sx, z);
      // the lattice over the aft body, z 1.4 to 3.6
      poly(h, W, saw(0.3, 1.5, 1.42, 0.2, 0.09));
      poly(h, W, saw(0.3, 1.5, 3.6, 0.2, -0.09));
      for (const z of [1.94, 2.51, 3.11]) path(h, W, [[0.3, z], [1.48, z]], 0.095 * pt);
      path(h, W, [[0.66, 1.42], [0.66, 3.6]], 0.095 * pt);
      path(h, W, [[0.34, 1.42], [0.34, 3.6]], 0.05 * pt);
      path(h, W, [[1.48, 1.42], [1.48, 3.6]], 0.05 * pt);
      path(h, W, [[0, 1.2], [0.34, 1.45]], 0.11 * pt);
      path(h, W, [[0, 3.45], [0.34, 3.65]], 0.11 * pt);
      // the saw-toothed edge of the nozzle's collar
      path(h, W, [[0, 5.0], [0.16, 4.9], [0.32, 5.0], [0.48, 4.9], [0.64, 5.0]], 0.07 * pt);
      // the frame round the canopy's glass, pointed behind it
      path(h, W, [[0.06, -6.3], [0.25, -6.02], [0.4, -5.6], [0.5, -5.1], [0.525, -4.5], [0.51, -3.9], [0.42, -3.5], [0, -3.06]], 0.1 * pt);
      // the intakes' lips, the ridges' frames
      path(h, W, [[1.0, -3.16], [1.6, -3.62]], 0.13 * pt);
      path(h, W, [[1.28, 0.25], [1.28, -2.75], [1.4, -2.95], [1.62, -2.95]], 0.05 * pt);
      path(h, W, [[1.28, 0.25], [1.62, 0.25]], 0.05 * pt);
      // the wing: flaps' edges, tip; the tailplane's trailing and outer edges
      path(h, W, [[2.45, wle(2.45) + 0.06], [5.33, wle(5.33) + 0.06]], 0.13 * pt);
      path(h, W, [[2.5, wle(2.5) + 0.42], [5.3, wle(5.3) + 0.34]], 0.035 * pt);
      path(h, W, [[1.7, wte(1.7) - 0.05], [5.33, wte(5.33) - 0.05]], 0.12 * pt);
      path(h, W, [[1.9, wte(1.9) - 0.66], [4.72, wte(4.72) - 0.66], [4.72, wte(4.72)]], 0.05 * pt);
      path(h, W, [[5.27, wle(5.27)], [5.27, wte(5.27)]], 0.1 * pt);
      path(h, W, [[4.72, 3.0], [5.3, 2.85]], 0.04 * pt);
      path(h, W, [[1.5, 7.43], [3.38, 6.99]], 0.2 * pt);
      path(h, W, [[1.5, 4.43], [3.38, 5.68], [3.34, 7.0]], 0.07 * pt);
    }
    // the panels ahead of the lattice, on the left: an unbroken stepped strip
    path(h, T, [[-0.62, -0.75], [-0.62, 0.85], [-0.98, 0.78], [-0.98, 0.28], [-0.62, 0.22]], 0.085 * pt);
    path(h, T, [[-0.62, -0.28], [-1.16, -0.36], [-1.16, -0.75], [-0.86, -0.8], [-0.86, -1.38], [-1.16, -1.34], [-1.16, -1.1]], 0.085 * pt);
    for (const z of [0.25, 0.8, -0.32]) poly(h, T, saw(-1.0, -0.6, z, 0.13, 0.06));
    // ...and on the right a framed one
    path(h, T, [[1.06, 0.3], [1.06, -0.8], [1.6, -0.8]], 0.055 * pt);
    path(h, T, [[1.06, -0.3], [1.6, -0.3]], 0.04 * pt);
    for (const z of [0.3, -0.8]) poly(h, T, saw(1.06, 1.6, z, 0.07, 0.05));
    // the frame round the pale hexagon behind the canopy
    path(h, T, [[0, -1.66], [0.22, -1.78], [0.3, -2.28], [0, -2.14], [-0.3, -2.28], [-0.22, -1.78]], 0.055 * pt, true);
    path(h, T, hex(0, 1.78, 0.16, 0.18), 0.045 * pt, true);
  });
  // the radome's joint and the paler collar ahead of the windscreen
  coat(gt, TAPE, 0.2, (h) => poly(h, T, [[0, -6.35], [0.3, -6.1], [0.55, -6.66], [-0.55, -6.66], [-0.3, -6.1]]));
  coat(gt, TAPE, 0.22, (h) => poly(h, T, [[-0.62, 5.0], [0.62, 5.0], [0.62, 5.7], [-0.62, 5.7]]));
  path(gt, T, [[-0.6, -6.66], [0.6, -6.66]], 0.014 * pt);
  // --- the pale markings on the spine: hexagons, the receptacle's arrow and its slipway
  coat(gt, PALE, 0.62, (h) => {
    poly(h, T, hex(0, 2.84, 0.155, 0.18));
    poly(h, T, [[0, 1.97], [0.24, 2.08], [0.24, 2.52], [0, 2.63], [-0.24, 2.52], [-0.24, 2.08]]);
    poly(h, T, hex(0, 1.78, 0.085, 0.1));
    poly(h, T, hex(0, -1.98, 0.09, 0.1));
    poly(h, T, [[-0.3, 0.87], [-0.17, 0.58], [0, 0.5], [0.17, 0.58], [0.3, 0.87]]);
    poly(h, T, [[-0.09, -0.34], [-0.42, -1.17], [0.42, -1.17], [0.09, -0.34]]);
    for (const sx of [-1, 1]) {
      const W: Map2 = (x, z) => T(x * sx, z);
      // the wing's small tie-down and access marks
      for (const [x, z] of [[3.0, 1.15], [4.3, 1.75], [3.5, 3.0]] as P2[]) poly(h, W, hex(x, z, 0.022, 0.028));
    }
  });
  coat(gt, TAPE, 0.34, (h) => poly(h, T, [[-0.27, 0.5], [-0.27, -0.28], [-0.09, -0.36], [0.09, -0.36], [0.27, -0.28], [0.27, 0.5], [0, 0.46]]));
  path(Object.assign(gt, { strokeStyle: LINE_LIGHT }), T, [[0, 0.46], [0, -0.34]], 0.012 * pt);
  gt.fillStyle = 'rgba(16,18,20,0.88)';
  for (const sx of [-1, 1]) poly(gt, (x, z) => T(x * sx, z), [[0.1, -0.5], [0.19, -0.55], [0.33, -1.13], [0.21, -1.13]]);
  for (const [z, w] of [[-0.5, 0.032], [-0.76, 0.045], [-1.06, 0.06]] as P2[]) poly(gt, T, [[-w, z - 0.04], [w, z - 0.04], [w, z + 0.02], [-w, z + 0.02]]);
  // the tan vent panels on the ridges, the dark recesses beside the lattice
  for (const [x, z0, z1] of [[-1.48, -0.64, -0.12], [1.48, -1.3, -0.88], [1.48, -1.66, -1.42]] as [number, number, number][]) {
    gt.fillStyle = 'rgba(112,102,78,0.8)';
    poly(gt, T, [[x - 0.12, z0], [x, z0 - 0.06], [x + 0.12, z0], [x + 0.12, z1], [x, z1 - 0.06], [x - 0.12, z1]]);
  }
  for (const x of [-1.56, 1.56]) {
    gt.fillStyle = 'rgba(176,184,188,0.7)';
    poly(gt, T, hex(x, 3.0, 0.06, 0.2));
    gt.fillStyle = 'rgba(20,22,24,0.9)';
    poly(gt, T, hex(x, 3.0, 0.032, 0.15));
  }

  // --- from below: the same edge bands; the pale diamond patches scattered under the wings
  coat(gb, TAPE, 0.42, (h) => {
    for (const sx of [-1, 1]) {
      const W: Map2 = (x, z) => B(x * sx, z);
      path(h, W, [[2.45, wle(2.45) + 0.06], [5.33, wle(5.33) + 0.06]], 0.13 * pb);
      path(h, W, [[2.5, wle(2.5) + 0.42], [5.3, wle(5.3) + 0.34]], 0.035 * pb);
      path(h, W, [[1.7, wte(1.7) - 0.05], [5.33, wte(5.33) - 0.05]], 0.12 * pb);
      path(h, W, [[5.27, wle(5.27)], [5.27, wte(5.27)]], 0.1 * pb);
      path(h, W, [[1.5, 7.43], [3.38, 6.99]], 0.18 * pb);
      path(h, W, [[1.5, 4.43], [3.38, 5.68], [3.34, 7.0]], 0.07 * pb);
      for (const [x, z, r] of [[2.75, 1.5, 0.15], [3.15, 2.2, 0.17], [2.6, 2.75, 0.13], [3.5, 1.75, 0.12], [3.75, 3.05, 0.14], [4.5, 2.2, 0.11], [2.2, 1.9, 0.13], [3.2, 3.2, 0.1]] as [number, number, number][])
        if (sx < 0 || x > 3) poly(h, W, hex(x, z, r * 0.8, r));
      poly(h, W, saw(0.1, 1.2, -2.75, 0.12, 0.06));
      path(h, W, [[0.3, -4.3], [0.42, -3.9], [0.42, -3.2], [0.2, -3.0]], 0.05 * pb);
    }
    poly(h, B, hex(0, -2.35, 0.14, 0.16));
    poly(h, B, hex(0, 3.1, 0.12, 0.14));
  });

  // --- from the side
  coat(gs, TAPE, 0.42, (h) => {
    // the canopy frame's lower edge, the radome's joint
    path(h, Sd, [[-6.1, 0.5], [-5.3, 0.52], [-4.4, 0.56], [-3.7, 0.6], [-3.35, 0.74], [-3.2, 0.95]], 0.1 * ps);
    path(h, Sd, [[-6.66, 0.5], [-6.66, 0.02]], 0.05 * ps);
    // round the sensors behind the radome, and the two joined hexagonal panels under the cockpit
    path(h, Sd, [[-6.45, -0.04], [-5.75, -0.04], [-5.85, -0.3], [-6.1, -0.4], [-6.4, -0.3]], 0.045 * ps, true);
    path(h, Sd, [[-4.87, 0.02], [-4.53, 0.02], [-4.39, -0.12], [-4.47, -0.24], [-4.31, -0.34], [-4.39, -0.5], [-4.75, -0.5], [-4.87, -0.36], [-4.75, -0.24], [-4.97, -0.12]], 0.035 * ps, true);
    // the intake lip's band, the trunk's long panels
    path(h, Sd, [[-3.5, 0.22], [-3.02, -0.72]], 0.12 * ps);
    path(h, Sd, [[-1.35, 0.08], [0.35, 0.08], [0.5, -0.06], [0.5, -0.2], [0.35, -0.3], [-1.35, -0.3], [-1.5, -0.2], [-1.5, -0.06]], 0.035 * ps, true);
    path(h, Sd, [[-1.4, -0.42], [-0.6, -0.42], [-0.5, -0.48], [0.4, -0.48], [0.5, -0.62], [0.35, -0.7], [-1.4, -0.7]], 0.035 * ps, true);
    path(h, Sd, [[0.75, 0.05], [1.9, 0.05], [2.05, -0.1], [2.05, -0.3], [0.75, -0.3]], 0.03 * ps, true);
    path(h, Sd, hexS(-1.78, 0.02, 0.11), 0.03 * ps, true);
    // the fin: the light lines down the rudder's hinge, the bands at its edges and tip
    const F = (t: number, u: number): P2 => [3.52 + 0.92 * t + u * (2.3 - 0.431 * t), 0.33 + 0.936 * t];
    path(h, Sd, [F(0.15, 0.8), F(2.33, 0.62)], 0.06 * ps);
    path(h, Sd, [F(0.15, 0.85), F(2.33, 0.7)], 0.03 * ps);
    path(h, Sd, [F(0.1, 0.03), F(2.35, 0.05)], 0.09 * ps);
    path(h, Sd, [F(0.1, 0.975), F(2.35, 0.96)], 0.08 * ps);
    path(h, Sd, [F(2.31, 0), F(2.31, 1)], 0.07 * ps);
  });
  // the dark sensor windows behind the radome, and the dark block at the fin's top rear corner
  gs.fillStyle = 'rgba(14,16,18,0.85)';
  poly(gs, Sd, [[-6.02, -0.1], [-5.94, -0.08], [-5.92, -0.17], [-5.99, -0.2]]);
  poly(gs, Sd, [[-6.35, -0.14], [-6.22, -0.11], [-6.18, -0.2], [-6.34, -0.2]]);
  poly(gs, Sd, [[6.55, 2.4], [6.87, 2.4], [6.78, 2.24], [6.5, 2.24]]);
  // the pale marks: ejection triangles, the rescue arrow, the canopy's hoist line, the fasteners' heads
  coat(gs, PALE, 0.8, (h) => {
    for (const [z, y] of [[-4.12, 0.33], [-4.02, -0.3]] as P2[]) poly(h, Sd, [[z - 0.1, y + 0.08], [z + 0.1, y + 0.08], [z, y - 0.09]]);
    poly(h, Sd, [[-4.42, 0.075], [-4.31, 0.14], [-4.31, 0.115], [-3.94, 0.115], [-3.94, 0.035], [-4.31, 0.035], [-4.31, 0.01]]);
    path(h, Sd, [[-4.52, 0.42], [-4.52, 0.14]], 0.028 * ps);
    const dot = (z: number, y: number) => { const [x, yy] = Sd(z, y); h.beginPath(); h.arc(x, yy, 0.011 * ps, 0, 7); h.fill(); };
    for (const [z, y] of [[-4.75, -0.08], [-4.55, -0.1], [-4.65, -0.17], [-4.7, -0.4], [-4.5, -0.4], [-4.6, -0.45]] as P2[]) dot(z, y);
    for (let i = 0; i < 6; i++) for (const y of [-0.42, -0.6]) dot(-2.12 + i * 0.1, y);
    for (const z of [-2.12, -1.62]) dot(z, -0.51);
  });
  gs.fillStyle = 'rgba(78,62,60,0.9)';
  for (const [z, y] of [[-4.12, 0.335], [-4.02, -0.295]] as P2[]) poly(gs, Sd, [[z - 0.055, y + 0.045], [z + 0.055, y + 0.045], [z, y - 0.05]]);
}
/** a small hexagon on the side view */
const hexS = (z: number, y: number, r: number): P2[] => [[z - r, y], [z - r / 2, y + r * 0.8], [z + r / 2, y + r * 0.8], [z + r, y], [z + r / 2, y - r * 0.8], [z - r / 2, y - r * 0.8]];

function livery(team: string): Livery {
  const L = new Livery({ half: 7.9, z0: -8.1, len: 16, y0: -1.2, height: 4.0 }, 2560, 1536);
  const { gt, gb, gs } = L;
  const rnd = prng(35);
  const T = (x: number, z: number) => L.T(x, z);
  const B = (x: number, z: number) => L.B(x, z);
  const Sd = (z: number, y: number) => L.S(z, y);
  const pt = L.pt, ps = L.ps, pb = L.pb;
  // the edge seals and panel outlines: lighter grey than the paint (the jet's look in every photo)
  const seal = 'rgba(150,154,158,0.42)';
  const sealFaint = 'rgba(150,154,158,0.26)';
  const wk = 0.05 * pt;
  for (const sx of [-1, 1]) {
    const W = (x: number, z: number) => T(x * sx, z);
    const Wb = (x: number, z: number) => B(x * sx, z);
    // the wing: leading-edge flap and flaperon lines, the light seals framing the panels
    for (const [g, M, k] of [[gt, W, pt], [gb, Wb, pb]] as const) {
      line(g, [M(2.5, wle(2.5) + 0.35), M(5.2, wle(5.2) + 0.28)], 0.012 * k, LINE);
      line(g, [M(1.9, wte(1.9) - 0.6), M(4.6, wte(4.6) - 0.6)], 0.012 * k, LINE);
      line(g, [M(4.6, wte(4.6) - 0.6), M(4.6, wte(4.6))], 0.012 * k, LINE);
      line(g, [M(1.8, -0.47), M(2.45, wle(2.45) + 0.04), M(5.3, wle(5.3) + 0.03), M(5.3, wte(5.3) - 0.03), M(1.7, wte(1.7) - 0.05)], (g === gt ? wk : 0.05 * pb), seal);
      for (const x of [2.4, 3.3, 4.2]) line(g, [M(x, wle(x) + 0.4), M(x, wte(x) - 0.55)], 0.008 * k, sealFaint);
      rivets(g, M(2.5, wle(2.5) + 0.55), M(5.1, wle(5.1) + 0.45), 9, 0.8);
      // the access panels across the wing: square-sided with saw-toothed ends, outlined in the seal grey
      for (const [x0, x1, z0, z1] of [[1.9, 2.8, 0.9, 1.9], [2.9, 3.8, 1.4, 2.3], [2.0, 3.4, 2.5, 3.5]] as [number, number, number, number][]) {
        const pts: [number, number][] = [];
        for (let i = 0; i <= 4; i++) pts.push(M(x0 + ((x1 - x0) * i) / 4, z0 + (i % 2 ? 0.1 : 0)));
        pts.push(M(x1, z1));
        for (let i = 4; i >= 0; i--) pts.push(M(x0 + ((x1 - x0) * i) / 4, z1 + (i % 2 ? 0.1 : 0)));
        line(g, pts, 0.008 * k, sealFaint, true);
      }
    }
    // the chine line from the radome into the wing root
    line(gt, [W(0.27, -7.4), W(0.6, -6.2), W(0.98, -4.7), W(1.6, -3.4), W(1.7, -1.0), W(1.8, -0.5), W(2.45, wle(2.45))], 0.008 * pt, LINE_LIGHT);
    // the fuel-dump and the vents on the deck behind the hump
    for (const [x, z, r] of [[0.85, 4.4, 0.05], [0.55, 3.8, 0.04]] as [number, number, number][]) {
      const [cx, cy] = W(x, z);
      gt.fillStyle = 'rgba(20,22,24,0.85)';
      gt.beginPath();
      gt.moveTo(cx, cy - r * pt);
      gt.lineTo(cx + r * 0.7 * pt, cy);
      gt.lineTo(cx, cy + r * pt);
      gt.lineTo(cx - r * 0.7 * pt, cy);
      gt.closePath();
      gt.fill();
    }
    // underneath: the bay doors (one line down the keel, one between the doors, the hinges outboard),
    // their ends saw-toothed; the gear doors; the duct panels outboard
    const sawB = (x0: number, x1: number, z: number) => {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 6; i++) pts.push(Wb(x0 + ((x1 - x0) * i) / 6, z + (i % 2 ? 0.14 : 0)));
      line(gb, pts, 0.012 * pb, LINE);
    };
    sawB(BAY_KEEL, BAY_OUT, BAY[0]);
    sawB(BAY_KEEL, BAY_OUT, BAY[1] - 0.14);
    for (const x of [BAY_KEEL, BAY_MID, BAY_OUT]) line(gb, [Wb(x, BAY[0]), Wb(x, BAY[1])], 0.012 * pb, LINE);
    line(gb, [Wb(1.25, 0.2), Wb(1.62, 0.2), Wb(1.62, 2.2), Wb(1.25, 2.2)], 0.01 * pb, LINE, true);
    line(gb, [Wb(0.12, -6.0), Wb(0.12, -4.8)], 0.01 * pb, LINE);
    line(gb, [Wb(1.1, -3.3), Wb(1.2, -2.0), Wb(1.2, 3.2), Wb(1.0, 4.4)], 0.01 * pb, sealFaint);
    // the lighter edge seals round the bays, seen from below as a pale frame
    line(gb, [Wb(BAY_KEEL - 0.03, BAY[0] - 0.05), Wb(BAY_OUT + 0.04, BAY[0] - 0.05), Wb(BAY_OUT + 0.04, BAY[1] + 0.05), Wb(BAY_KEEL - 0.03, BAY[1] + 0.05)], 0.04 * pb, seal, true);
    // national insignia: on top of the left wing and under the right, as on the real jet
    if (sx < 0) lowVis(gt, team, ...W(4.05, 2.55), 0.3 * pt);
    else lowVis(gb, team, ...Wb(4.05, 2.55), 0.3 * pb);
  }
  // the DAS windows and the EOTS window are built as glass; their frames are drawn here
  line(gs, [Sd(-7.4, -0.04), Sd(-6.2, -0.08), Sd(-4.7, -0.04)], 0.006 * ps, LINE_LIGHT); // chine
  for (const z of [-6.2, -4.9, -1.0, 1.4, 3.6]) line(gs, [Sd(z, -0.55), Sd(z, 0.35)], 0.008 * ps, sealFaint);
  line(gs, [Sd(-2.2, 0.56), Sd(3.6, 0.52)], 0.006 * ps, sealFaint);
  line(gs, [Sd(-2.2, -0.5), Sd(3.6, -0.44)], 0.006 * ps, sealFaint);
  // exhaust and fluid streaks running aft underneath, soot round the nozzle
  gb.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const x = (rnd() - 0.5) * 2.8, z = 2 + rnd() * 3.4;
    const [px, py] = B(x, z);
    gb.strokeStyle = `rgba(30,28,26,${0.04 + rnd() * 0.06})`;
    gb.lineWidth = 1 + rnd() * 3;
    gb.beginPath();
    gb.moveTo(px, py);
    gb.lineTo(px, py + (0.3 + rnd() * 1.2) * pb);
    gb.stroke();
  }
  markings(L);
  // --- the worn finish (as the F-15EX's): the coating patched panel by panel, a shade or two off ---
  // F-35s in service are a patchwork: access panels and edge seals re-coated lighter or darker than
  // their neighbours, the wing's panels mottled, the deck behind the hump darker with exhaust and heat
  const fill = (g: CanvasRenderingContext2D, pts: [number, number][], c: string) => {
    g.fillStyle = c;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  };
  const patch = (g: CanvasRenderingContext2D, pts: [number, number][], lighter: boolean, a: number) =>
    fill(g, pts, lighter ? `rgba(128,134,140,${a})` : `rgba(8,9,11,${a})`);
  const quad = (M: (x: number, z: number) => [number, number], x0: number, x1: number, z0: number, z1: number) =>
    [M(x0, z0), M(x1, z0), M(x1, z1), M(x0, z1)] as [number, number][];
  for (const sx of [-1, 1]) {
    const W = (x: number, z: number) => T(x * sx, z);
    const Wb = (x: number, z: number) => B(x * sx, z);
    // wing top: the three access panels re-coated, a strip along the flaperon hinge, the tip's edge panel
    patch(gt, quad(W, 1.9, 2.8, 0.95, 1.9), sx > 0, 0.09);
    patch(gt, quad(W, 2.9, 3.8, 1.45, 2.3), sx < 0, 0.08);
    patch(gt, quad(W, 2.0, 3.4, 2.55, 3.45), sx > 0, 0.07);
    patch(gt, [W(1.9, wte(1.9) - 0.6), W(4.6, wte(4.6) - 0.6), W(4.6, wte(4.6) - 0.45), W(1.9, wte(1.9) - 0.45)], true, 0.1);
    patch(gt, [W(4.4, wle(4.4) + 0.1), W(5.25, wle(5.25) + 0.05), W(5.25, wte(5.25) - 0.05), W(4.4, wte(4.4) - 0.1)], sx < 0, 0.07);
    // mottling: small re-coated squares scattered over the wing, as in the photos
    for (let i = 0; i < 26; i++) {
      const x = 1.9 + rnd() * 3.1, z0 = wle(x) + 0.2 + rnd() * Math.max(0.1, wte(x) - wle(x) - 0.6);
      const w = 0.12 + rnd() * 0.3, d = 0.1 + rnd() * 0.35;
      patch(gt, quad(W, x, x + w, z0, z0 + d), rnd() < 0.55, 0.04 + rnd() * 0.07);
      patch(gb, quad(Wb, x, x + w, z0, z0 + d), rnd() < 0.5, 0.03 + rnd() * 0.06);
    }
    // the body: the panel over the gun on the left shoulder, the hump's side panels, the deck
    patch(gt, quad(W, 1.32, 1.64, -2.4, 0.15), sx < 0, 0.06);
    patch(gt, quad(W, 0.12, 0.5, -1.8, 1.4), sx > 0, 0.05);
    patch(gt, quad(W, 0.15, 0.8, 3.2, 5.3), false, 0.12);
    // under the body: the bay doors re-coated unevenly, the duct panels, heat darkening near the nozzle
    patch(gb, quad(Wb, BAY_KEEL, BAY_MID, BAY[0] + 0.2, BAY[1] - 0.2), sx > 0, 0.07);
    patch(gb, quad(Wb, BAY_MID, BAY_OUT, BAY[0] + 0.5, (BAY[0] + BAY[1]) / 2), sx < 0, 0.06);
    patch(gb, quad(Wb, 1.1, 1.6, -2.0, 0.1), true, 0.06);
    patch(gb, quad(Wb, 0.0, 0.7, 4.2, 6.2), false, 0.14);
    // stencils: the small maintenance markings near the panels, readable only up close
    stencil(gt, 'NO STEP', ...W(3.6, wte(3.6) - 0.9), 0.07 * pt, 'rgba(70,74,78,0.7)', sx * Math.PI / 2);
    stencil(gt, 'NO STEP', ...W(4.7, wle(4.7) + 0.55), 0.06 * pt, 'rgba(70,74,78,0.6)', sx * Math.PI / 2);
    stencil(gb, 'JACK POINT', ...Wb(1.4, 2.6), 0.05 * pb, 'rgba(70,74,78,0.6)', sx * Math.PI / 2);
  }
  // the side: re-coated panels on the intake trunk and over the gun, the warning triangle at the seat
  patch(gs, [Sd(-1.4, -0.45), Sd(0.2, -0.45), Sd(0.2, 0.3), Sd(-1.4, 0.3)], true, 0.07);
  patch(gs, [Sd(1.4, -0.4), Sd(3.4, -0.4), Sd(3.4, 0.45), Sd(1.4, 0.45)], false, 0.08);
  patch(gs, [Sd(-4.9, -0.5), Sd(-3.8, -0.5), Sd(-3.8, 0.0), Sd(-4.9, 0.0)], true, 0.06);
  weather(gt, L.top.width, L.top.height, rnd, 0.8, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 1.1, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.75, [1, 0.1]);
  L.copySides();
  // the tail: a low-visibility two-letter base code and serial, a band in the team's colour
  const teamCol = team === 'blue' ? '#3d5a8a' : '#8a3a33';
  L.sideText(team === 'blue' ? 'HL' : 'LF', 5.5, 1.75, 0.3 * ps, 'rgba(40,43,47,0.85)');
  // (the rescue arrow's words, read the right way round on both sides)
  L.sideText('RESCUE', -4.12, 0.075, 0.06 * ps, 'rgba(40,43,47,0.95)');
  for (const [t, y] of [['EMERGENCY RELEASE', -0.03], ['PUSH TO OPEN', -0.075]] as const) L.sideText(t, -4.12, y, 0.035 * ps, 'rgba(178,186,190,0.85)');
  L.sideText(team === 'blue' ? 'AF 15-5135' : 'AF 13-5072', 5.3, 1.15, 0.085 * ps, 'rgba(40,43,47,0.8)');
  L.sideDraw(5.9, 2.2, (g, x, y) => {
    g.fillStyle = teamCol;
    g.globalAlpha = 0.5;
    g.fillRect(x - 0.33 * ps, y - 0.05 * ps, 0.66 * ps, 0.1 * ps);
    g.globalAlpha = 1;
  });
  // the small insignia on the intake side, behind the mouth
  L.sideDraw(-2.3, -0.2, (g, x, y) => lowVis(g, team, x, y, 0.17 * ps));
  return L;
}

const liveries = new Map<string, Livery>();

export function buildF35A(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = livery(team);
    liveries.set(team, L);
  }
  // the dark matte grey the jet wears all over, the coating's faint sheen catching the sun from above
  // (the picture from straight above shows it nearly silver in the light)
  const paint = skinMaterial({
    top: new THREE.Color('#5f6368'),
    bottom: new THREE.Color('#62666b'),
    livery: L,
    roughness: 0.52,
    metalness: 0.2,
  });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);

  const zs = mergeStations(stations(NOSE_Z, -5.5, 30, 0.6, 0), stations(-5.5, INTAKE_END_Z, 40), stations(INTAKE_END_Z, BODY_END, 70));
  skin(loftProfile({ stations: zs, profile: BODY, sub: BODY_SUB, capEnd: true }));
  v.fuselageSections = sectionsFromProfile(BODY, -7.8, BODY_END - 0.05, 40);

  // --- the diverterless intakes (their width and place off the 3D model: the top outer corner 1.7 m out,
  // foremost at z -3.9): tall mouths (0.85 m high, 0.8 m wide) beside the forebody, their lips swept
  // and raked so the top outer corner is foremost (head-on, the outer lip leans out at the bottom; the
  // top lip rises outward); a bump on the body wall ahead of each mouth spills the slow air
  const mouth = (z: number): P2[] => {
    const u = sstep(-3.95, -3.0, z);
    const ib: P2 = [INTAKE_X + 0.04, -0.7 - 0.05 * u];
    const ob: P2 = [1.4, -0.66 - 0.04 * u];
    // (the outer wall flares out from 1.5 m at the lip to 1.72 m half a metre back, as on the 3D model)
    const ot: P2 = [1.53 + 0.19 * sstep(-3.9, -3.4, z), 0.18];
    // (the top slopes up inward from the outer corner at 1 in 3, as on the 3D model, so the roof of the intake runs
    // on up into the shoulder instead of a flat shelf)
    const it: P2 = [INTAKE_X, 0.18 + 0.33 * (ot[0] - INTAKE_X)];
    const pts: P2[] = [];
    const edge = (a: P2, b: P2, n: number) => {
      for (let i = 0; i < n; i++) pts.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
    };
    edge(ib, ob, 10);
    edge(ob, ot, 14);
    edge(ot, it, 10);
    edge(it, ib, 14);
    const w = sstep(-2.95, -2.42, z);
    if (w <= 0) return pts;
    const a = resample(pts, 144);
    return a.map((p, i) => [p[0] + (INTAKE_END[i][0] - p[0]) * w, p[1] + (INTAKE_END[i][1] - p[1]) * w] as P2);
  };
  const DUCT = 0.72;
  const ci = intake({
    loop: mouth,
    outer: stations(-3.95, -2.36, 30, 0.3, 0),
    lip: 0.04,
    // (the duct ends ahead of where the intake's skin runs into the body: past there it came up through its roof)
    depth: DUCT,
    n: 72,
    // the lip off the 3D model: foremost near the top of its outer side (z -3.79), sweeping back to the
    // bottom (-2.85) and a little back to the top edge (-3.62)
    // (and the top lip sweeps back inboard, 0.85 m a metre, with the inner lip under the bump)
    rake: (x, y) =>
      0.9 * Math.max(0, 1.46 - x) * Math.max(sstep(0, 0.16, y), sstep(1.2, 1.0, x) * sstep(-0.68, -0.35, y)) +
      0.16 + Math.max(0, 0.08 - y) + 0.2 * Math.max(0, -0.5 - y) + 1.7 * Math.max(0, y - 0.08 - 0.33 * Math.max(0, 1.6 - x)),
    rakeFade: 1.4,
    // (the duct follows the skin inward: it never shows through as the intake runs into the body)
    ductFollow: true,
    ductInset: 0.12,
  });
  skin(both(ci.skin));
  const duct = (pm.duct as THREE.MeshStandardMaterial).clone();
  duct.color.set('#3a3e42');
  v.addMesh(both(ci.duct), duct);
  const blind = new THREE.MeshBasicMaterial({ color: '#08090a' });
  for (const sx of [-1, 1]) {
    // (cut to the duct's own outline: a round disc showed through the trunk's outer wall)
    const end: P2[] = [[1.08, -0.6], [1.3, -0.56], [1.53, 0.08], [1.07, 0.24]];
    const d = new THREE.ShapeGeometry(new THREE.Shape(end.map(([x, y]) => new THREE.Vector2(-x * sx, y))));
    d.rotateY(Math.PI);
    d.translate(0, 0, -3.95 + DUCT - 0.02);
    v.addMesh(d, blind);
  }
  // the DSI bump: a gentle swelling on the body wall, highest just ahead of the mouth's inner lip,
  // feathering out forward and into the duct
  // Each key: how far out the bump's face stands at these heights, off the 3D model (its edges 1.5 cm under the skin)
  const BUMP_Y = [-0.6, -0.5, -0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2];
  const bumpX = ([
    [-4.6, 0.3, 0.35, 0.4, 0.45, 0.5, 0.54, 0.59, 0.64, 0.68],
    [-4.4, 0.32, 0.37, 0.43, 0.51, 0.59, 0.6, 0.62, 0.67, 0.7],
    [-4.2, 0.34, 0.4, 0.46, 0.62, 0.69, 0.69, 0.65, 0.68, 0.72],
    [-4.0, 0.36, 0.43, 0.55, 0.69, 0.755, 0.78, 0.74, 0.71, 0.74],
    [-3.8, 0.39, 0.46, 0.64, 0.745, 0.82, 0.855, 0.86, 0.77, 0.77],
    [-3.6, 0.41, 0.53, 0.73, 0.83, 0.9, 0.935, 0.97, 0.9, 0.855],
    [-3.4, 0.43, 0.63, 0.83, 0.9, 0.97, 1.02, 1.05, 1.02, 0.97],
    [-3.2, 0.46, 0.73, 0.89, 0.97, 1.05, 1.09, 1.1, 1.08, 1.03],
  ] as const).map(([z, ...x]) => ({ z, pts: x.map((v, i): P2 => [v, BUMP_Y[i]]) }));
  const bumpFace = keyedProfile(bumpX);
  const bump = loftProfile({
    stations: stations(-4.6, -3.22, 30),
    profile: (z) => {
      const p = bumpFace(z);
      return [[p[0][0] - 0.12, p[0][1]], ...p, [p[8][0] - 0.12, p[8][1] + 0.02]] as P2[];
    },
    sub: 3,
    full: true,
    capStart: true,
    capEnd: true,
  });
  skin(both(bump));

  // --- canopy: one-piece, smoke-tinted, its one bow ahead of the pilot; seat and pilot
  const eye = new THREE.Vector3(0, 1.02, -4.45);
  v.cockpitEye.copy(eye);
  buildCanopy(v, CANOPY, CANOPY_BOW, [CANOPY_BOW], undefined, 0, CANOPY_FADE, false);
  addPilot(v, eye.clone(), 0.28, { style: 'us', stick: 'side', martinBaker: true });
  const shroud = loftProfile({
    stations: stations(-5.55, -5.15, 6),
    profile: (z) => {
      const u = sstep(-5.55, -5.15, z);
      // (narrower toward the front, so it stays inside the glass: at 0.46 m it stuck out through the sides)
      const g = 0.3 + 0.08 * u;
      return [[0, 0.46], [g, 0.48], [g, 0.64], [g - 0.09, 0.76 - u * 0.03], [0, 0.8 - u * 0.05]] as P2[];
    },
    sub: 3,
    capEnd: true,
  });
  v.hideInCockpit.push(v.addMesh(shroud, pm.seat));
  if (v.canopy) {
    // the coating: smoky grey with a faint bronze sheen (not gold), the pilot a shadow behind it
    const o = { absorb: 1.0, haze: 0.015, smudge: 0.6, fade: CANOPY_FADE };
    const p = { color: '#6e675c', roughness: 0.05, metalness: 0.4, envMapIntensity: 1.6 };
    v.canopy.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    const far = v.canopy.children[0] as THREE.Mesh | undefined;
    if (far) far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
  }
  // the frame: the rail the canopy seals onto
  const sill = loftProfile({
    stations: stations(-6.0, -2.7, 30),
    profile: (z) => {
      const c = CANOPY;
      let w = 0.05, y = 0.47;
      for (let i = 0; i < c.length - 1; i++) {
        if (z >= c[i].z && z <= c[i + 1].z) {
          const t = (z - c[i].z) / (c[i + 1].z - c[i].z);
          w = c[i].w + (c[i + 1].w - c[i].w) * t;
          y = (c[i].y ?? 0) + ((c[i + 1].y ?? 0) - (c[i].y ?? 0)) * t;
        }
      }
      return [[w + 0.035, y - 0.05], [w + 0.045, y + 0.02], [w - 0.01, y + 0.03], [w - 0.02, y - 0.03]] as P2[];
    },
    sub: 1,
    full: true,
    capStart: true,
    capEnd: true,
  });
  v.addMesh(stamp(both(sill)), paint);

  // --- the EOTS under the chin: a faceted sapphire window in a short fairing
  {
    const fair = lathe([[0.002, -6.85], [0.07, -6.75], [0.125, -6.6], [0.15, -6.4], [0.165, -6.25], [0.1, -6.1], [0.002, -6.0]], 8, 0, -0.56);
    fair.scale(1, 0.55, 1);
    fair.translate(0, -0.56 * 0.45 - 0.03, 0);
    skin(fair);
    const win = new THREE.CylinderGeometry(0.08, 0.12, 0.15, 7, 1);
    win.rotateX(Math.PI / 2);
    win.scale(1, 0.6, 1);
    win.translate(0, -0.618, -6.48);
    v.addMesh(win, pm.visor);
  }
  // the two air-data probes low on the nose: a short strut out of the side, its tube pointing forward (the 3D model)
  for (const sx of [-1, 1]) {
    const rod = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => {
      const g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 8, 1);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
      return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    };
    const elbow = new THREE.Vector3(0.485 * sx, -0.365, -6.52);
    v.addMesh(join([rod(new THREE.Vector3(0.33 * sx, -0.27, -6.42), elbow, 0.02, 0.013), rod(elbow.clone().setZ(-6.505), new THREE.Vector3(0.485 * sx, -0.37, -6.67), 0.013, 0.007)]), pm.antenna);
  }
  // the DAS windows: small dark windows round the jet (two under the nose, one each side ahead of the
  // canopy, one on the spine behind it, one underneath aft)
  {
    const das: [THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(0.26, -0.455, -6.3), new THREE.Vector3(0.45, -1, 0)],
      [new THREE.Vector3(-0.26, -0.455, -6.3), new THREE.Vector3(-0.45, -1, 0)],
      [new THREE.Vector3(0.59, 0.21, -5.6), new THREE.Vector3(1, 0.4, 0)],
      [new THREE.Vector3(-0.59, 0.21, -5.6), new THREE.Vector3(-1, 0.4, 0)],
      [new THREE.Vector3(0, Math.max(...BODY(-1.42).map((p) => p[1])), -1.42), new THREE.Vector3(0, 1, 0)],
      [new THREE.Vector3(0, BODY(2.2)[0][1], 2.2), new THREE.Vector3(0, -1, 0)],
    ];
    const g: THREE.BufferGeometry[] = [];
    for (const [p, n] of das) {
      const c = new THREE.CircleGeometry(0.065, 6);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n.clone().normalize());
      c.applyQuaternion(q);
      c.translate(p.x + n.x * 0.006, p.y + n.y * 0.006, p.z);
      g.push(c);
    }
    v.addMesh(join(g), pm.visor);
  }

  // --- wing: leading-edge flaps, flaperons
  const panels = wingPanels(
    WING,
    [
      { x0: 2.5, x1: 5.25, hinge: (x) => wle(x) + 0.15 * (wte(x) - wle(x)) + 0.05, kind: 'lef', maxDeg: 25, leading: true },
      { x0: 1.9, x1: 4.6, hinge: (x) => wte(x) - 0.6, kind: 'aileron', maxDeg: 25 },
    ],
    { chordPts: 34, thickPos: 0.42, camber: WING_CAMBER },
  );
  // the whole wing, flaps and their hinges with it, set at the 3D model's angle: the trailing edge
  // 1.2 deg higher than the leading edge (about the chord's middle, z 2.0)
  {
    const m = new THREE.Matrix4().makeTranslation(0, WING_Y0, WING_PIVOT_Z).multiply(new THREE.Matrix4().makeRotationX(-WING_TILT)).multiply(new THREE.Matrix4().makeTranslation(0, -WING_Y0, -WING_PIVOT_Z));
    // (and the root's leading and trailing parts raised: the 3D model's top runs on level to both edges inboard)
    const lift = (x: number, z: number) =>
      0.035 * sstep(1.4, 2.6, z) * (1 - sstep(3.9, 4.6, z)) * (1 - sstep(1.9, 2.5, Math.abs(x))) +
      0.045 * sstep(3.0, 4.2, z) * (1 - sstep(2.6, 3.6, Math.abs(x))) + 0.06 * (1 - sstep(-0.3, 0.5, z)) * (1 - sstep(2.1, 2.6, Math.abs(x)));
    // (and the leading edge by the kink 5 cm up, its underside only right at the edge)
    const edge = (x: number, z: number, top: boolean) =>
      0.055 * sstep(2.1, 2.45, Math.abs(x)) * (1 - sstep(2.6, 3.3, Math.abs(x))) * (1 - (top ? sstep(0.2, 1.0, z) : sstep(-0.1, 0.4, z))) +
      0.03 * sstep(1.6, 1.75, Math.abs(x)) * (1 - sstep(-0.75, -0.3, z));
    const warp = (g: THREE.BufferGeometry) => {
      const p = g.attributes.position, nm = g.attributes.normal;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + lift(p.getX(i), p.getZ(i)) + edge(p.getX(i), p.getZ(i), nm.getY(i) > 0));
      p.needsUpdate = true;
      g.computeVertexNormals();
    };
    panels.fixed.applyMatrix4(m);
    warp(panels.fixed);
    for (const cs of panels.moving) {
      cs.geo.applyMatrix4(m);
      warp(cs.geo);
      const h1 = cs.hinge.clone().add(cs.axis).applyMatrix4(m);
      cs.hinge.applyMatrix4(m);
      h1.y += lift(h1.x, h1.z);
      cs.hinge.y += lift(cs.hinge.x, cs.hinge.z);
      cs.axis.copy(h1.sub(cs.hinge).normalize());
    }
  }
  skin(panels.fixed);
  skin(mirror(panels.fixed));
  for (const cs of panels.moving) {
    for (const side of [1, -1] as const) {
      const g = stamp(side > 0 ? cs.geo.clone() : mirror(cs.geo));
      const a = cs.axis.clone();
      if (side < 0) a.x = -a.x;
      v.addSurface(g, paint, new THREE.Vector3(cs.hinge.x * side, cs.hinge.y, cs.hinge.z), side > 0 ? a : a.negate(), cs.kind, side, cs.maxDeg);
    }
  }

  // --- the tail booms beside the engine: flat decks filling the space from the engine's sides out to the
  // tailplanes (no gap between them, the top photo), carrying the fins on top and the tailplanes' pivots;
  // beside the nozzle they pull away from it and narrow into the stingers
  // the booms off the 3D model: a flat-bottomed block either side of the engine, 0.8-1.45 m out, its
  // underside 0.56 m below the wing's line where the bays end, rising to the stingers; its top the deck
  // the fins stand on
  const boomBot = curve([[3.2, -0.6], [3.3, -0.56], [3.6, -0.48], [4.0, -0.39], [4.4, -0.3], [4.7, -0.24], [5.0, -0.21], [5.3, -0.18], [5.55, -0.15], [5.8, -0.12], [6.1, -0.07]]);
  const boomTop = curve([[3.2, 0.36], [3.5, 0.405], [3.8, 0.445], [4.1, 0.45], [4.7, 0.45], [5.0, 0.4], [5.3, 0.37], [5.55, 0.36], [6.1, 0.35]]);
  const boom = loftProfile({
    stations: stations(3.2, 6.1, 24),
    profile: (z) => {
      const top = boomTop(z), bot = boomBot(z), hh = (top - bot) / 2, hw = 0.33 * (0.4 + 0.6 * sstep(3.2, 3.5, z));
      // (the outer wall leans out as it rises, 1.46 m out near the bottom to 1.8 m at the deck, and the deck
      // slopes down outboard, as on the 3D model)
      const fade = sstep(3.1, 3.3, z) * (1 - sstep(4.7, 5.2, z));
      return rrect(1.12, (top + bot) / 2, hw, hh, Math.min(0.065, hw * 0.5), 3).map(([x, y]) => {
        const xo = x > 1.12 ? x + (0.7 - 0.21 * sstep(3.3, 3.5, z) * (1 - sstep(4.6, 5.0, z))) * Math.max(0, y - bot - 0.05) * sstep(3.2, 3.6, z) : x;
        return [xo, y > (top + bot) / 2 ? y - 0.26 * Math.max(0, xo - 1.35) * fade : y] as P2;
      });
    },
    sub: 1,
    full: true,
    capStart: true,
    capEnd: true,
  });
  skin(both(boom));
  // the fairings under the wing's roots, over the main gear: out of the body's side just behind the intake
  // trunk, filling the corner between the lower wall and the wing back to the booms (the 3D model). Each
  // key is the outer face from the wall up to the wing's underside.
  // GUESS: the part between z 0.1 and 2.9 inboard of 2.3 m, the gear doors. The 3D model's doors could not be
  // measured, only their edges and their lowest point (-0.5 m); the face between is carried across from both ends.
  {
    const face = keyedProfile([
      { z: -1.15, pts: [[1.53, -0.42], [1.575, -0.3], [1.61, -0.2], [1.645, -0.1], [1.68, 0], [1.71, 0.1], [1.73, 0.17]] },
      { z: -0.8, pts: [[1.58, -0.4], [1.62, -0.3], [1.655, -0.2], [1.69, -0.1], [1.73, 0], [1.775, 0.1], [1.83, 0.17]] },
      { z: -0.6, pts: [[1.585, -0.4], [1.635, -0.3], [1.675, -0.2], [1.72, -0.1], [1.765, 0], [1.845, 0.1], [1.92, 0.17]] },
      { z: -0.4, pts: [[1.59, -0.4], [1.65, -0.3], [1.7, -0.2], [1.745, -0.1], [1.82, 0], [1.955, 0.1], [2.04, 0.16]] },
      { z: -0.2, pts: [[1.6, -0.41], [1.67, -0.3], [1.73, -0.2], [1.8, -0.11], [1.9, -0.06], [2.05, 0.035], [2.17, 0.12]] },
      { z: 0.05, pts: [[1.6, -0.41], [1.68, -0.29], [1.76, -0.19], [1.9, -0.11], [2.1, -0.06], [2.2, 0.01], [2.33, 0.09]] },
      { z: 0.3, pts: [[1.6, -0.4], [1.68, -0.29], [1.76, -0.21], [1.9, -0.16], [2.15, -0.1], [2.3, -0.02], [2.45, 0.06]] },
      { z: 1, pts: [[1.6, -0.38], [1.68, -0.27], [1.76, -0.22], [1.9, -0.19], [2.2, -0.165], [2.3, -0.12], [2.42, -0.03]] },
      { z: 2, pts: [[1.6, -0.37], [1.68, -0.26], [1.76, -0.22], [1.9, -0.2], [2.2, -0.17], [2.3, -0.13], [2.42, -0.04]] },
      { z: 2.95, pts: [[1.6, -0.34], [1.68, -0.235], [1.76, -0.19], [1.9, -0.16], [2.2, -0.12], [2.3, -0.07], [2.4, 0.01]] },
      { z: 3.3, pts: [[1.6, -0.28], [1.68, -0.17], [1.76, -0.105], [1.9, -0.08], [2.2, -0.06], [2.3, -0.01], [2.4, 0.06]] },
      { z: 3.6, pts: [[1.6, -0.21], [1.67, -0.09], [1.74, -0.03], [1.9, 0], [2.2, 0.01], [2.3, 0.06], [2.4, 0.12]] },
      { z: 3.9, pts: [[1.58, -0.17], [1.66, -0.02], [1.74, 0.06], [1.9, 0.1], [2.1, 0.115], [2.2, 0.13], [2.3, 0.17]] },
      { z: 4.25, pts: [[1.5, 0], [1.6, 0.1], [1.7, 0.17], [1.8, 0.2], [1.9, 0.21], [1.98, 0.215], [2.05, 0.22]] },
    ]);
    const fairing = loftProfile({
      stations: stations(-1.15, 4.25, 44),
      profile: (z) => {
        const p = face(z);
        // (the outer edge tucked up into the wing, so the two surfaces cross cleanly)
        p[6] = [p[6][0] + 0.03 * sstep(-0.1, 0.5, z), p[6][1] + 0.045 * sstep(-0.1, 0.5, z)];
        const e = p[6];
        // (closed inside the wing and the body; run anticlockwise, so the skin faces out)
        return [[1.4, p[0][1]], ...p, [e[0] - 0.05, Math.max(0.2, e[1] + 0.02)], [1.4, 0.2]] as P2[];
      },
      sub: 2,
      full: true,
      capStart: true,
      capEnd: true,
    });
    skin(both(fairing));
  }
  // the stingers: separate rounded pods running on behind the nozzle under the tailplanes, clear of the
  // exhaust; U-shaped from behind (the player's rear photo), flat on top where the tailplane sits on
  // them, the bottom rising to the tail (the two-view drawing's side view: -0.16 m at z 6.25, 0 at 6.75)
  const stingBot = curve([[5.3, -0.16], [5.4, -0.15], [5.8, -0.12], [6.1, -0.07], [6.4, -0.01], [6.7, 0.06], [7.0, 0.12], [7.3, 0.19], [7.5, 0.24]]);
  // (their inner and outer sides off the 3D model: close beside the nozzle, drawing away toward the tail)
  const stingIn = curve([[5.3, 0.7], [5.5, 0.66], [5.7, 0.68], [5.9, 0.71], [6.1, 0.735], [6.3, 0.765], [6.6, 0.815], [6.9, 0.865], [7.2, 0.92], [7.5, 1.02]]);
  const stingOut = curve([[5.3, 1.48], [5.7, 1.5], [6.1, 1.52], [6.3, 1.53], [6.6, 1.55], [6.9, 1.57], [7.2, 1.55], [7.4, 1.4], [7.5, 1.28]]);
  const stingTop = curve([[5.3, 0.365], [5.4, 0.36], [6.1, 0.35], [6.7, 0.33], [7.0, 0.31], [7.3, 0.3], [7.5, 0.28]]);
  const sting = loftProfile({
    stations: stations(5.3, 7.5, 24),
    profile: (z) => {
      const w = (stingOut(z) - stingIn(z)) / 2, top = stingTop(z), bot = stingBot(z), hh = (top - bot) / 2, yc = (top + bot) / 2;
      const cx = (stingOut(z) + stingIn(z)) / 2;
      const pts: P2[] = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const c = Math.cos(a), sn = Math.sin(a);
        const e = 2 / 5;
        pts.push([cx + w * Math.sign(c) * Math.pow(Math.abs(c), e), yc + hh * Math.sign(sn) * Math.pow(Math.abs(sn), e)]);
      }
      // (the outer side leans out like the booms', fading out toward the tip)
      const aft = sstep(6.2, 6.8, z);
      const lean = (0.8 + 1.0 * aft) * (1 - sstep(7.2, 7.5, z));
      return pts.map(([x, y]) => [x > cx ? x + lean * Math.max(0, Math.min(y, 0.24) - bot - 0.05 + 0.03 * aft) : x, y] as P2);
    },
    sub: 1,
    full: true,
    capStart: true,
    capEnd: true,
  });
  skin(both(sting));

  // --- the keel fairing behind the bays: a separate rounded pod hanging under the belly on the centreline
  // (the arresting hook's housing), U-shaped from behind, 0.46 m wide and 12 cm below the belly at its
  // deepest (the 3D model); its front a long gentle ramp out of the belly over the bays' aft end, its tail fading up into the lower body
  // and a small blister under the front of the bays, between their doors (z -1.05 to -0.2, 13 cm deep)
  const blisterBot = curve([[-1.06, -0.77], [-0.98, -0.87], [-0.85, -0.91], [-0.6, -0.903], [-0.4, -0.88], [-0.28, -0.83], [-0.18, -0.77]]);
  const blister = loftProfile({
    stations: stations(-1.06, -0.18, 24),
    profile: (z) => {
      const b = blisterBot(z);
      return [[-0.24, -0.7], [-0.235, Math.max(b, -0.78)], [-0.12, b], [0.12, b], [0.235, Math.max(b, -0.78)], [0.24, -0.7]] as P2[];
    },
    sub: 3,
    full: true,
    capStart: true,
    capEnd: true,
  });
  skin(blister);
  const keelBottom = curve([[2.35, -0.83], [2.5, -0.885], [2.8, -0.945], [3.2, -0.982], [3.6, -0.968], [4.0, -0.9], [4.4, -0.82], [4.8, -0.692], [5.0, -0.62]]);
  const keelHalf = curve([[2.35, 0.16], [2.8, 0.2], [3.2, 0.23], [4.4, 0.235], [5.0, 0.16]]);
  const keel = loftProfile({
    stations: stations(2.35, 5.0, 36),
    profile: (z) => {
      const w = keelHalf(z);
      const top = -0.55, bot = keelBottom(z), hh = (top - bot) / 2, yc = (top + bot) / 2;
      const pts: P2[] = [];
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const c = Math.cos(a), sn = Math.sin(a);
        // a U: round at the bottom (exponent 2.4), full width at the top where it runs into the body
        const e = sn < 0 ? 2 / 2.4 : 2 / 4;
        pts.push([w * Math.sign(c) * Math.pow(Math.abs(c), e), yc + hh * Math.sign(sn) * Math.pow(Math.abs(sn), e)]);
      }
      return pts;
    },
    sub: 1,
    full: true,
    capStart: true,
    capEnd: true,
  });
  skin(keel);

  // --- all-moving tailplanes
  const stab = wing({ sections: STAB, chordPts: 26, spanSub: 8, tip: 'flat', thickPos: 0.42 });
  for (const side of [1, -1] as const) {
    const g = stamp(side > 0 ? stab.clone() : mirror(stab));
    v.addSurface(g, paint, new THREE.Vector3(1.25 * side, 0.28, STAB_PIVOT), new THREE.Vector3(1, 0, 0), 'stab', side, 25);
  }

  // --- twin fins canted out 20 deg, rudders on their trailing edges
  for (const side of [1, -1] as const) {
    const m = finMatrix(FIN_ROOT.x * side, FIN_ROOT.y, FIN_ROOT.cant, side);
    const f = finPanels(FIN, RUDDER, m, { chordPts: 28 });
    skin(f.fixed);
    v.addSurface(stamp(f.rudder.geo), paint, f.rudder.hinge, f.rudder.axis, 'rudder', side, 30);
    const top = new THREE.Vector3(2.07, 0, 0).applyMatrix4(m);
    v.addNavLight(new THREE.Vector3(top.x, top.y - 0.05, 5.75), 'formation');
  }

  // --- the F135's nozzle: round, its flaps ending in a crown of saw teeth; it ends 1.5 m before the tail
  // (its axis 0.08 m up and its exit 0.41 m in radius, as on the 3D model)
  const nz = nozzleF135({ cx: 0, cy: 0.08, z0: BODY_END - 0.02, z1: 6.15, r0: 0.54, r1: 0.397, floor: BODY_END + 0.1 });
  const nzOut = v.addMesh(nz.outer, nz.mat);
  const nzIn = v.addMesh(nz.inner, pm.nozzleIn);
  nzIn.userData.detail = true;
  v.morphNozzle(nzOut, nzIn);
  v.nozzles.push({ pos: new THREE.Vector3(0, 0.08, 6.11), radius: 0.41, depth: 0.7, area: nz.area });
  v.buildFlames(6.5);

  // --- the long low ridges along both shoulders over the intake trunks, 1.48 m out, flat-topped and 3-5 cm
  // proud of the skin (the 3D model); the left one houses the GAU-22/A, its muzzle behind a flush door at the
  // front (shut until it fires)
  {
    const ridge = (top: (z: number) => number, z0: number, z1: number) =>
      loftProfile({
        stations: stations(z0, z1, 34),
        profile: (z) => {
          const y = top(z);
          // (anticlockwise, so the skin faces out)
          return [[1.645, y - 0.2], [1.645, y - 0.105], [1.6, y - 0.06], [1.55, y - 0.016], [1.5, y - 0.005], [1.45, y], [1.38, y], [1.32, y - 0.012], [1.32, y - 0.14]] as P2[];
        },
        sub: 2,
        full: true,
        capStart: true,
        capEnd: true,
      });
    skin(mirror(ridge(curve([[-2.55, 0.29], [-2.4, 0.375], [-2.2, 0.41], [-1.4, 0.422], [-0.6, 0.42], [-0.2, 0.4], [0.2, 0.35]]), -2.55, 0.2)));
    skin(ridge(curve([[-2.9, 0.27], [-2.75, 0.345], [-2.6, 0.382], [-2.2, 0.41], [-1, 0.427], [0.2, 0.432], [0.6, 0.42], [0.8, 0.395], [1.05, 0.34]]), -2.9, 1.05));
    const door = new THREE.PlaneGeometry(0.1, 0.045);
    door.rotateY(Math.PI);
    door.translate(-1.48, 0.365, -2.46);
    v.addMesh(door, pm.darkMetal);
  }

  // --- antennas, formation strips, lights (the F-35 has no pitot boom, only the two small probes low on the nose)
  v.addMesh(join([
    blade(new THREE.Vector3(0, -0.74, -3.6), 0.1, 0.2, new THREE.Vector3(0, -1, 0)),
    blade(new THREE.Vector3(0, -0.89, 4.0), 0.09, 0.18, new THREE.Vector3(0, -1, 0)),
  ]), pm.antenna);
  v.addMesh(join([
    formationStrip(new THREE.Vector3(0.685, 0.18, -5.1), new THREE.Vector3(1, 0.4, 0), new THREE.Vector3(0, 0, 1), 0.42, 0.032),
    formationStrip(new THREE.Vector3(-0.685, 0.18, -5.1), new THREE.Vector3(-1, 0.4, 0), new THREE.Vector3(0, 0, 1), 0.42, 0.032),
    formationStrip(new THREE.Vector3(1.675, -0.12, 1.2), new THREE.Vector3(1, -0.33, 0), new THREE.Vector3(0, 0, 1), 0.5, 0.032),
    formationStrip(new THREE.Vector3(-1.675, -0.12, 1.2), new THREE.Vector3(-1, -0.33, 0), new THREE.Vector3(0, 0, 1), 0.5, 0.032),
  ]), pm.formation, v.body, false);
  v.addNavLight(new THREE.Vector3(-5.3, wingAt(2.9), 2.9), 'red');
  v.addNavLight(new THREE.Vector3(5.3, wingAt(2.9), 2.9), 'green');
  v.addNavLight(new THREE.Vector3(0, -0.795, 0.6), 'strobe');

  buildBays(v, paint);

  // --- landing gear: a single nose wheel under the cockpit, folding forward; the mains well outboard
  // under the wing roots (a 4.4 m track, the legs leaning out a little), folding into the body
  buildGearSet(v, {
    nose: { top: new THREE.Vector3(0, -0.62, -5.3), axle: new THREE.Vector3(0, -1.85 + 0.27, -5.5), r: 0.27, w: 0.17, twin: false, retract: 'forward' },
    mains: { top: new THREE.Vector3(1.7, 0.0, 1.2), axle: new THREE.Vector3(2.2, -1.85 + 0.36, 1.35), r: 0.36, w: 0.22, retract: 'inward', outboard: 0.06, doorLen: 0.4 },
    doorColor: '#5d6166',
  });
}

/** The two bays: each an inner door hinged at the keel and an outer one hinged at its outer edge. */
function buildBays(v: AirframeVisual, paint: THREE.Material): void {
  const cavity = bayInteriorMaterial();
  const ribs = (u: number, w: number) => {
    const edge = Math.min(u, 1 - u, w * 3, (1 - w) * 3);
    let c = 0.55 + 0.45 * Math.min(1, edge * 6);
    if (Math.abs(((u * 2) % 1) - 0.5) < 0.08) c *= 0.55;
    if (Math.abs(((w * 7) % 1) - 0.5) < 0.05) c *= 1.25;
    return c;
  };
  for (const sx of [-1, 1] as const) {
    const bay = sx < 0 ? 'left' : 'right';
    // the belly's height at x (the section's first four points are straight facets)
    const belly = (x: number, z: number) => bellyAt(BODY(z), x);
    const edgeAt = (a: number, b: number) => (z: number): [P2, P2] => [[a * sx, belly(a, z)], [b * sx, belly(b, z)]];
    // a door across a lobe: strips that each lie on the skin
    const strips = (a: number, b: number, out: number, thick: number, n = 10) =>
      join(Array.from({ length: n }, (_, i) => skinPanel(BAY[0], BAY[1], edgeAt(a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n), out, thick)));
    const zm = (BAY[0] + BAY[1]) / 2;
    const ym = belly(BAY_MID, zm);
    const axis = new THREE.Vector3(0, 0, 1);
    const down = new THREE.Vector3(0, -1, 0);
    // inner door: hinged at the keel
    const inner = stamp(strips(BAY_KEEL, BAY_MID, 0.006, 0.022));
    const hi = new THREE.Vector3(BAY_KEEL * sx, belly(BAY_KEEL, zm), zm);
    v.addBayDoor(inner, paint, hi, axis.clone().multiplyScalar(swingSign(new THREE.Vector3(BAY_MID * sx, ym, zm), hi, axis, down, 30)), bay, 95);
    // outer door: hinged at its outer edge
    const outer = stamp(strips(BAY_MID, BAY_OUT, 0.006, 0.022));
    const ho = new THREE.Vector3(BAY_OUT * sx, belly(BAY_OUT, zm), zm);
    v.addBayDoor(outer, paint, ho, axis.clone().multiplyScalar(swingSign(new THREE.Vector3(BAY_MID * sx, ym, zm), ho, axis, down, 30)), bay, 95);
    v.addBayCavity(skinPanel(BAY[0], BAY[1], edgeAt(BAY_KEEL, BAY_OUT), 0.002, 0, 18, ribs), cavity, bay);
  }
}

// (kept for the shape tests: the body's section at z, the wing's edges)
export const F35A_SHAPE = { body: BODY, sub: BODY_SUB, wle, wte, wingY, NOSE_Z, BODY_END, BAY, BAY_KEEL, BAY_OUT, WING, STAB, FIN, FIN_ROOT, CANOPY };
