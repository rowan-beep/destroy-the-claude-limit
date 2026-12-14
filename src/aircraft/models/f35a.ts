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
import { P2, loftProfile, keyedProfile, stations, mergeStations, wing, WingStation, finMatrix, both, mirror, join, stamp, lathe, rrect, Livery, skinMaterial, line, rivets, weather, prng, roundel, stencil, LINE, LINE_LIGHT, sstep, resample, curve } from './kit';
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
  // their lower walls between the ducts), the wing beyond the chines, the keel fairing, the tail booms
  // and fins, the chin's sensor fairing (each its own part)
  { z: -7.6, pts: S(-0.268, 0.048, 0.126, -0.173, 0.238, -0.009, 0.197, 0.047, 0.1, 0.119, 0.024) },
  { z: -7.2, pts: S(-0.408, 0.092, 0.196, -0.248, 0.382, 0.027, 0.278, 0.145, 0.132, 0.251, 0.034) },
  { z: -6.8, pts: S(-0.555, 0.028, 0.2, -0.413, 0.472, 0.055, 0.331, 0.225, 0.14, 0.36, 0.045) },
  { z: -6.4, pts: S(-0.6, 0.084, 0.261, -0.428, 0.542, 0.087, 0.363, 0.289, 0.166, 0.452, 0.089) },
  { z: -6, pts: S(-0.573, 0.247, 0.278, -0.479, 0.593, 0.113, 0.378, 0.36, 0.233, 0.484, 0.049) },
  { z: -5.6, pts: S(-0.6, 0.267, 0.324, -0.456, 0.633, 0.156, 0.452, 0.369, 0.292, 0.53, 0.042) },
  { z: -5.2, pts: S(-0.611, 0.295, 0.333, -0.49, 0.679, 0.191, 0.486, 0.428, 0.366, 0.557, 0.035) },
  { z: -4.8, pts: S(-0.645, 0.296, 0.353, -0.501, 0.722, 0.236, 0.546, 0.455, 0.432, 0.576, 0.03) },
  { z: -4.4, pts: S(-0.665, 0.255, 0.4, -0.512, 0.76, 0.293, 0.63, 0.447, 0.52, 0.589, 0.044) },
  // (-3.9 and -3.3: the lower body narrows to a keel between the intakes, its sides curving up to the
  // intakes' inner walls, as on the 3D model)
  { z: -3.9, pts: S(-0.7, 0.37, 0.62, -0.38, 0.88, -0.02, 0.793, 0.372, 0.533, 0.693, 0.1, 0, 0, 0, undefined,
    [[0, -0.7], [0.08, -0.7], [0.22, -0.7], [0.32, -0.698], [0.37, -0.67], [0.4, -0.6], [0.46, -0.5]]) },
  { z: -3.3, pts: S(-0.75, 0.4, 0.72, -0.45, 0.91, -0.005, 0.847, 0.473, 0.42, 0.95, 0.19, 0, 0, 0, undefined,
    [[0, -0.75], [0.08, -0.75], [0.25, -0.748], [0.35, -0.745], [0.4, -0.72], [0.43, -0.66], [0.47, -0.57]]) },
  { z: -3.1, pts: S(-0.77, 0.44, 0.82, -0.44, 0.92, 0, 0.865, 0.507, 0.4, 0.98, 0.2, 0, 0, 0, undefined,
    [[0, -0.77], [0.08, -0.77], [0.25, -0.768], [0.36, -0.765], [0.41, -0.73], [0.46, -0.64], [0.53, -0.54]]) },
  { z: -2.4, pts: S(-0.81, 1.333, 1.44, -0.633, 1.72, 0.2, 0.858, 0.55, 0.365, 0.919, 0.268, 0.3, 0.005, 0.04, [0.03, 1.0, 0.3, 0.03, 0.08]) },
  { z: -2, pts: S(-0.87, 1.388, 1.496, -0.507, 1.739, 0.2, 0.841, 0.577, 0.354, 0.901, 0.258, 0.53, 0.067, 0.103, undefined,
    [[0, -0.84], [0.1, -0.8], [0.2, -0.78], [0.72, -0.79], [0.9, -0.86], [1.32, -0.86], [1.39, -0.81]]) },
  { z: -1.5, pts: S(-0.88, 1.403, 1.524, -0.465, 1.749, 0.2, 0.845, 0.585, 0.413, 0.858, 0.255, 0.85, 0.063, 0.093, undefined,
    [[0, -0.87], [0.1, -0.85], [0.2, -0.79], [0.72, -0.78], [0.9, -0.86], [1.32, -0.88], [1.4, -0.84]]) },
  { z: -1, pts: S(-0.88, 1.435, 1.538, -0.482, 1.75, 0.2, 0.824, 0.595, 0.445, 0.82, 0.27, 1, 0.098, 0.108, undefined,
    [[0, -0.79], [0.1, -0.78], [0.2, -0.78], [0.75, -0.785], [0.92, -0.865], [1.32, -0.88], [1.43, -0.85]]) },
  { z: -0.5, pts: S(-0.875, 1.413, 1.577, -0.474, 1.75, 0.2, 0.847, 0.583, 0.4, 0.852, 0.21, 1, 0.073, 0.105, [0.095, 1.15, 0.25, 0.02, 0.025]) },
  { z: 0, pts: S(-0.89, 1.459, 1.54, -0.504, 1.75, 0.2, 0.917, 0.56, 0.381, 0.852, 0.18, 1, 0.085, 0.098, [0.11, 0.6, 0.2, 0.09, 0.03]) },
  { z: 0.6, pts: S(-0.92, 1.442, 1.548, -0.517, 1.75, 0.2, 0.915, 0.557, 0.354, 0.865, 0.147, 1, 0.085, 0.098, [0.13, 0.6, 0.2, 0.11, 0.09]) },
  { z: 1.2, pts: S(-0.92, 1.391, 1.542, -0.563, 1.75, 0.197, 0.91, 0.558, 0.375, 0.849, 0.146, 1, 0.095, 0.089, [0.115, 0.6, 0.2, 0.12, 0.135]) },
  { z: 1.6, pts: S(-0.92, 1.349, 1.545, -0.56, 1.75, 0.194, 0.899, 0.56, 0.359, 0.859, 0.129, 1, 0.09, 0.09, [0.1, 0.6, 0.2, 0.1, 0.15]) },
  { z: 2, pts: S(-0.92, 0.891, 1.508, -0.7, 1.75, 0.19, 0.918, 0.55, 0.39, 0.84, 0.14, 1, 0.077, 0.089, [0.09, 0.6, 0.2, 0.1, 0.15]) },
  { z: 2.5, pts: S(-0.89, 0.825, 1.49, -0.6, 1.75, 0.184, 0.908, 0.553, 0.406, 0.829, 0.14, 1, 0.092, 0.095, undefined,
    [[0, -0.875], [0.08, -0.875], [0.45, -0.87], [0.72, -0.86], [0.86, -0.8], [0.94, -0.72], [1.36, -0.7]]) },
  { z: 3.05, pts: S(-0.86, 0.801, 1.48, -0.58, 1.75, 0.18, 0.877, 0.557, 0.432, 0.82, 0.135, 1, 0.068, 0.09, undefined,
    [[0, -0.86], [0.08, -0.86], [0.45, -0.86], [0.72, -0.845], [0.85, -0.75], [0.94, -0.65], [1.37, -0.63]]) },
  { z: 3.3, pts: S(-0.855, 0.379, 1.47, -0.5, 1.61, 0.18, 0.852, 0.563, 0.465, 0.791, 0.158, 0.75, 0, 0.105, undefined,
    [[0, -0.855], [0.08, -0.855], [0.4, -0.855], [0.6, -0.85], [0.74, -0.75], [0.88, -0.6], [1.36, -0.56]]) },
  { z: 3.6, pts: S(-0.83, 0.535, 1.208, -0.282, 1.36, 0.18, 0.862, 0.556, 0.46, 0.785, 0.15, 0.3, 0.03, 0.1) },
  { z: 4, pts: S(-0.78, 0.482, 0.893, -0.404, 1.251, 0.176, 0.782, 0.58, 0.399, 0.802, 0.117, 0.07, 0.01, 0.05) },
  { z: 4.4, pts: S(-0.766, 0.339, 0.875, -0.321, 1.18, 0.17, 0.783, 0.552, 0.376, 0.785, 0.11) },
  { z: 4.7, pts: S(-0.7, 0.327, 0.863, -0.241, 1.097, 0.167, 0.718, 0.555, 0.372, 0.752, 0.112) },
  { z: 5, pts: S(-0.61, 0.37, 0.673, -0.265, 1.285, -0.005, 0.663, 0.507, 0.35, 0.698, 0.104) },
  { z: 5.3, pts: S(-0.545, 0.213, 0.542, -0.302, 0.997, 0.307, 0.563, 0.402, 0.296, 0.647, 0.066) },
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
  return resample([[xi, yb], ...q.slice(0, NB).filter((p) => p[0] > xi + 1e-3), q[7], q[8], q[9], q[10], q[11], top], 144);
})();

// the canopy: 3 m of glass from z -6.25 to -3.25, 0.9 m wide, its top 1.3 m up (the 3D model), the sills at 0.5-0.66 m.
// Angular, off the side and top photos: a straight windscreen rising 0.68 m over its first 1.15 m, a
// near-flat top, a short straight fall at the back; from above pointed at both ends with long straight
// sides; the section a pointed arch (exponent 1.7) rather than a round bubble. Behind the glass a short
// fairing runs into the high spine.
const CANOPY: Section[] = [
  { z: -6.25, w: 0.04, top: 0.02, bot: 0.02, y: 0.5, n: 1.8 },
  { z: -5.85, w: 0.19, top: 0.22, bot: 0.03, y: 0.53, n: 1.7 },
  { z: -5.45, w: 0.36, top: 0.45, bot: 0.03, y: 0.56, n: 1.7 },
  { z: -5.1, w: 0.43, top: 0.65, bot: 0.03, y: 0.59, n: 1.7 },
  { z: -4.4, w: 0.45, top: 0.68, bot: 0.03, y: 0.62, n: 1.7 },
  { z: -3.75, w: 0.43, top: 0.64, bot: 0.03, y: 0.64, n: 1.7 },
  { z: -3.4, w: 0.31, top: 0.55, bot: 0.03, y: 0.66, n: 1.7 },
  { z: -3.0, w: 0.16, top: 0.5, bot: 0.03, y: 0.68, n: 1.8 },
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
  { x: 0, le: 3.52, te: 5.82, t: 0.16 },
  { x: 1.15, le: 3.52 + (2.18 * 1.15) / 2.37, te: 5.82 + (1.16 * 1.15) / 2.37, t: 0.133 },
  { x: 2.37, le: 5.7, te: 6.98, t: 0.055 },
];
const RUDDER = { h0: 0.15, h1: 2.1, hinge: (h: number) => 5.4 + 0.486 * h };
const FIN_ROOT = { x: 1.438, y: 0.33, cant: 20.6 };

// --- weapons bays: two side by side under the belly, each with an inner door hinged at the keel and
// an outer door hinged at its outer edge (both swing down to hang beside the stores)

function livery(team: string): Livery {
  const L = new Livery({ half: 5.6, z0: -8.1, len: 16, y0: -1.2, height: 4.0 });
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
    // the spine and deck panels: long, square, their ends saw-toothed (the jet's radar-signature trick)
    const zig = (x0: number, x1: number, z: number, d: number): [number, number][] => {
      const pts: [number, number][] = [];
      for (let i = 0; i <= 4; i++) pts.push(W(x0 + ((x1 - x0) * i) / 4, z + (i % 2 ? d : 0)));
      return pts;
    };
    line(gt, [...zig(0.12, 0.5, -1.8, -0.12), W(0.5, 1.4), ...zig(0.5, 0.12, 1.4, 0.12), W(0.12, -1.8)], 0.006 * pt, seal, true);
    line(gt, [...zig(0.6, 1.0, -1.5, -0.1), W(1.0, 2.6), ...zig(1.0, 0.6, 2.6, 0.1), W(0.6, -1.5)], 0.006 * pt, sealFaint, true);
    line(gt, [...zig(0.15, 0.75, 3.2, -0.1), W(0.8, 5.2), W(0.15, 5.4)], 0.006 * pt, sealFaint, true);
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
    if (sx < 0) roundel(gt, team, ...W(3.7, 2.4), 0.3 * pt);
    else roundel(gb, team, ...Wb(3.7, 2.4), 0.3 * pb);
  }
  // the hump's top: the boom receptacle's door behind the canopy, outlined, with its lit lines
  {
    const [cx, cy] = T(0, -1.3);
    gt.strokeStyle = 'rgba(18,22,26,0.6)';
    gt.lineWidth = 0.012 * pt;
    gt.strokeRect(cx - 0.18 * pt, cy - 0.3 * pt, 0.36 * pt, 0.6 * pt);
    line(gt, [T(0, -0.95), T(0, -0.05)], 0.02 * pt, 'rgba(210,214,170,0.35)');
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
    patch(gt, quad(W, 0.6, 1.0, -1.5, 2.6), sx < 0, 0.06);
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
  {
    const [cx, cy] = Sd(-2.9, 0.42);
    const r = 0.07 * ps;
    fill(gs, [[cx, cy - r], [cx + r * 0.9, cy + r * 0.6], [cx - r * 0.9, cy + r * 0.6]], 'rgba(150,60,40,0.55)');
  }
  stencil(gs, 'RESCUE', Sd(-3.4, 0.2)[0], Sd(-3.4, 0.2)[1], 0.06 * ps, 'rgba(70,74,78,0.7)');
  weather(gt, L.top.width, L.top.height, rnd, 0.8, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 1.1, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.75, [1, 0.1]);
  L.copySides();
  // the tail: a low-visibility two-letter base code and serial, a band in the team's colour
  const teamCol = team === 'blue' ? '#3d5a8a' : '#8a3a33';
  L.sideText(team === 'blue' ? 'HL' : 'LF', 5.1, 1.75, 0.3 * ps, 'rgba(40,43,47,0.85)');
  L.sideText(team === 'blue' ? 'AF 15-5135' : 'AF 13-5072', 5.3, 1.15, 0.085 * ps, 'rgba(40,43,47,0.8)');
  L.sideDraw(5.3, 2.2, (g, x, y) => {
    g.fillStyle = teamCol;
    g.globalAlpha = 0.5;
    g.fillRect(x - 0.45 * ps, y - 0.05 * ps, 0.9 * ps, 0.1 * ps);
    g.globalAlpha = 1;
  });
  // the small insignia on the intake side, behind the mouth
  L.sideDraw(-1.7, -0.15, (g, x, y) => roundel(g, team, x, y, 0.17 * ps));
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
    const ot: P2 = [1.5 + 0.22 * sstep(-3.9, -3.25, z), 0.18];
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
  const ci = intake({
    loop: mouth,
    outer: stations(-3.95, -2.36, 30, 0.3, 0),
    lip: 0.04,
    depth: 1.3,
    n: 72,
    // the lip off the 3D model: foremost near the top of its outer side (z -3.79), sweeping back to the
    // bottom (-2.85) and a little back to the top edge (-3.62)
    rake: (x, y) => 0.16 + Math.max(0, 0.08 - y) + 0.8 * Math.max(0, -0.5 - y) + 1.7 * Math.max(0, y - 0.08 - 0.33 * Math.max(0, 1.6 - x)),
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
    const d = new THREE.CircleGeometry(0.3, 24);
    d.rotateY(Math.PI);
    d.translate(1.3 * sx, -0.24, -3.95 + 1.3 - 0.02);
    v.addMesh(d, blind);
  }
  // the DSI bump: a gentle swelling on the body wall, highest just ahead of the mouth's inner lip,
  // feathering out forward and into the duct
  const bump = loftProfile({
    stations: stations(-4.95, -3.45, 22),
    profile: (z) => {
      const u = (z + 4.95) / 1.5;
      const h = 0.075 * Math.sin(Math.PI * Math.min(1, 0.04 + u * 0.66)) ** 1.8 + 0.002;
      const hh = 0.3 * Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.62)) ** 0.8 + 0.01;
      const x0 = BODY(z)[8][0] - 0.06;
      const yc = -0.32;
      return [[x0 - 0.02, yc - hh], [x0 + h * 0.6, yc - hh * 0.6], [x0 + h, yc], [x0 + h * 0.6, yc + hh * 0.6], [x0 - 0.02, yc + hh]] as P2[];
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
      return [[0, 0.46], [0.42, 0.48], [0.46, 0.68], [0.32, 0.78 - u * 0.05], [0, 0.8 - u * 0.05]] as P2[];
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
    const fair = lathe([[0.002, -6.65], [0.1, -6.52], [0.14, -6.25], [0.13, -6.0], [0.002, -5.82]], 8, 0, -0.56);
    fair.scale(1, 0.55, 1);
    fair.translate(0, -0.56 * 0.45 - 0.03, 0);
    skin(fair);
    const win = new THREE.CylinderGeometry(0.08, 0.12, 0.15, 7, 1);
    win.rotateX(Math.PI / 2);
    win.scale(1, 0.6, 1);
    win.translate(0, -0.63, -6.48);
    v.addMesh(win, pm.lens);
  }
  // the DAS windows: small dark windows round the jet (two under the nose, one each side ahead of the
  // canopy, one on the spine behind it, one underneath aft)
  {
    const das: [THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(0.26, -0.455, -6.3), new THREE.Vector3(0.45, -1, 0)],
      [new THREE.Vector3(-0.26, -0.455, -6.3), new THREE.Vector3(-0.45, -1, 0)],
      [new THREE.Vector3(0.59, 0.21, -5.6), new THREE.Vector3(1, 0.4, 0)],
      [new THREE.Vector3(-0.59, 0.21, -5.6), new THREE.Vector3(-1, 0.4, 0)],
      [new THREE.Vector3(0, 1.165, -2.0), new THREE.Vector3(0, 1, 0)],
      [new THREE.Vector3(0, -0.868, 2.6), new THREE.Vector3(0, -1, 0)],
    ];
    const g: THREE.BufferGeometry[] = [];
    for (const [p, n] of das) {
      const c = new THREE.CircleGeometry(0.065, 6);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n.clone().normalize());
      c.applyQuaternion(q);
      c.translate(p.x + n.x * 0.006, p.y + n.y * 0.006, p.z);
      g.push(c);
    }
    v.addMesh(join(g), pm.lens);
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
      0.045 * sstep(3.0, 4.2, z) * (1 - sstep(2.6, 3.6, Math.abs(x))) + 0.06 * (1 - sstep(-0.3, 0.5, z)) * (1 - sstep(2.1, 2.6, Math.abs(x)));
    const warp = (g: THREE.BufferGeometry) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + lift(p.getX(i), p.getZ(i)));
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
  const boomTop = curve([[3.2, 0.45], [4.7, 0.45], [5.0, 0.4], [5.3, 0.37], [5.55, 0.36], [6.1, 0.35]]);
  const boom = loftProfile({
    stations: stations(3.2, 6.1, 24),
    profile: (z) => {
      const top = boomTop(z), bot = boomBot(z), hh = (top - bot) / 2, hw = 0.33 * (0.4 + 0.6 * sstep(3.2, 3.5, z));
      // (the outer wall leans out as it rises, 1.46 m out near the bottom to 1.8 m at the deck, and the deck
      // slopes down outboard, as on the 3D model)
      const fade = sstep(3.2, 3.6, z) * (1 - sstep(4.7, 5.2, z));
      return rrect(1.12, (top + bot) / 2, hw, hh, Math.min(0.1, hw * 0.5), 3).map(([x, y]) => {
        const xo = x > 1.12 ? x + 0.7 * Math.max(0, y - bot - 0.05) * sstep(3.2, 3.6, z) : x;
        return [xo, y > (top + bot) / 2 ? y - 0.26 * Math.max(0, xo - 1.35) * fade : y] as P2;
      });
    },
    sub: 1,
    full: true,
    capStart: true,
    capEnd: true,
  });
  skin(both(boom));
  // the fairings under the wing's roots, beside the booms' fronts (over the main gear): from the body's side
  // out under the wing, deepest just behind the wing's root, fading into the booms (the 3D model)
  {
    const fo = curve([[2.6, 1.6], [3.2, 2.5], [3.5, 2.4], [3.8, 2.1], [4.1, 1.95], [4.6, 1.7]]);
    const fl = curve([[2.6, 0.05], [3.2, -0.17], [3.5, -0.1], [3.8, -0.02], [4.1, 0.06], [4.6, 0.12]]);
    const fairing = loftProfile({
      stations: stations(2.6, 4.6, 16),
      profile: (z) => {
        const xo = fo(z), yl = fl(z), xm = 1.7 + (xo - 1.7) * 0.5;
        return [[1.4, 0.18], [xo, 0.16], [xo - 0.1, 0.12], [xm, yl + 0.075], [1.7, yl], [1.4, yl - 0.02]] as P2[];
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
  const stingBot = curve([[5.4, -0.15], [5.8, -0.12], [6.1, -0.07], [6.4, -0.01], [6.7, 0.06], [7.0, 0.12], [7.3, 0.19], [7.5, 0.24]]);
  const stingHalf = curve([[5.4, 0.33], [6.0, 0.34], [6.6, 0.36], [7.0, 0.35], [7.3, 0.3], [7.5, 0.12]]);
  const stingTop = curve([[5.4, 0.36], [6.1, 0.35], [6.7, 0.33], [7.0, 0.31], [7.3, 0.3], [7.5, 0.28]]);
  const sting = loftProfile({
    stations: stations(5.4, 7.5, 22),
    profile: (z) => {
      const w = stingHalf(z), top = stingTop(z), bot = stingBot(z), hh = (top - bot) / 2, yc = (top + bot) / 2;
      const cx = 1.13 + 0.07 * sstep(5.5, 6.2, z) + 0.04 * sstep(6.4, 7.5, z);
      const pts: P2[] = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const c = Math.cos(a), sn = Math.sin(a);
        const e = sn < 0 ? 2 / 4 : 2 / 5;
        pts.push([cx + w * Math.sign(c) * Math.pow(Math.abs(c), e), yc + hh * Math.sign(sn) * Math.pow(Math.abs(sn), e)]);
      }
      // (the outer side leans out like the booms', fading out toward the tip)
      const lean = 0.7 * (1 - sstep(6.6, 7.5, z));
      return pts.map(([x, y]) => [x > cx ? x + lean * Math.max(0, y - bot - 0.05) : x, y] as P2);
    },
    sub: 1,
    full: true,
    capStart: true,
    capEnd: true,
  });
  skin(both(sting));

  // --- the keel fairing behind the bays: a separate rounded pod hanging under the belly on the centreline
  // (the arresting hook's housing), U-shaped from behind, 0.72 m wide and only 9 cm below the belly at its
  // deepest (the side photo with its camera fitted: the drawing's 25 cm bulge isn't on the jet); its front a
  // long gentle ramp out of the belly from the bays' aft end, its tail fading up into the lower body
  const keelBottom = curve([[2.9, -0.8], [3.2, -0.93], [3.5, -0.97], [3.8, -0.95], [4.1, -0.9], [4.4, -0.82], [4.7, -0.72], [4.85, -0.66]]);
  const keelHalf = curve([[2.9, 0.24], [3.4, 0.32], [3.9, 0.36], [4.4, 0.32], [4.85, 0.18]]);
  const keel = loftProfile({
    stations: stations(2.9, 4.85, 32),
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
  const nz = nozzleF135({ cx: 0, cy: 0.08, z0: BODY_END - 0.02, z1: 6.15, r0: 0.54, r1: 0.41, floor: BODY_END + 0.1 });
  const nzOut = v.addMesh(nz.outer, nz.mat);
  const nzIn = v.addMesh(nz.inner, pm.nozzleIn);
  nzIn.userData.detail = true;
  v.morphNozzle(nzOut, nzIn);
  v.nozzles.push({ pos: new THREE.Vector3(0, 0.08, 6.11), radius: 0.41, depth: 0.7, area: nz.area });
  v.buildFlames(6.5);

  // --- the GAU-22/A in the left shoulder over the intake: a long low blister, the muzzle behind a
  // flush door at its front (shut until it fires)
  {
    const gun = lathe([[0.004, -3.0], [0.06, -2.85], [0.09, -2.45], [0.09, -1.2], [0.05, -0.7], [0.004, -0.5]], 10, 0, 0);
    gun.scale(1.4, 0.55, 1);
    gun.translate(-1.12, 0.5, 0);
    skin(gun);
    const door = new THREE.PlaneGeometry(0.12, 0.05);
    door.rotateY(Math.PI);
    door.translate(-1.12, 0.52, -2.93);
    v.addMesh(door, pm.darkMetal);
  }

  // --- antennas, formation strips, lights (the F-35 has no pitot boom: its air data are flush ports)
  v.addMesh(join([
    blade(new THREE.Vector3(0, -0.74, -3.6), 0.1, 0.2, new THREE.Vector3(0, -1, 0)),
    blade(new THREE.Vector3(0, -0.83, 4.0), 0.09, 0.18, new THREE.Vector3(0, -1, 0)),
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
