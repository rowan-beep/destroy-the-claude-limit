// F-16C Fighting Falcon (Block 50/52): 15.03 m long with the pitot, 9.45 m span
// over the wingtip launchers, 5.09 m tall. Measured from a scale three-view.
// Single seat under a frameless one-piece bubble canopy, the ventral "smile"
// intake 4.6 m behind the pitot tip with the nose gear just behind the lip, the
// forebody's underside rising to the splitter, curved strakes running forward
// from the 40-degree cropped-delta wing into the cockpit sides, full-span
// leading-edge flaps and inboard flaperons, all-moving stabilators with 10
// degrees of anhedral on flat flanges either side of the engine, one tall fin
// with a swept trailing edge, two ventral fins, the split speedbrake petals
// beside the F110 nozzle and permanent wingtip missile rails.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section, loft, sectionAt } from './builder';
import { P2, P3, skinRings, resample, dense, loftProfile, keyedProfile, stations, mergeStations, wing, WingStation, mirror, join, stamp, lathe, ring, mirrorHalf, Livery, skinMaterial, offsetLoop, line, rivets, weather, prng, roundel, stencil, LINE, LINE_LIGHT, curve, sstep, roundBox, strip, rod } from './kit';
import { intake, partMaterials, formationStrip, acrylic } from './parts';
import { nozzleF15EX } from './nozzles';
import { RADOME_Z, LIGHT_Z, flaperonChord, paintDetails16, wheels16, buildDetails16, F16Place } from './f16Details';
import { buildGear16 } from './f16Gear';
import { buildBrakes16 } from './f16Brakes';
import { buildCanopy, buildGearSet, wingPanels, finPanels, sectionsFromProfile } from './common';
import { finMatrix } from './kit';
import { SPECS } from '../specs';

const ANG = [-90, -72, -52, -34, -14, -4, 4, 14, 34, 52, 72, 90];

/**
 * One half cross-section, bottom centre round to top centre: half width w,
 * centre yc, depth below hb and height above ht (superellipse, exponent n).
 * A chine (`cw` at height `cy`) pulls the two near-horizontal points out into
 * the flat flanges the stabilators sit on.
 */
function sec(w: number, yc: number, hb: number, ht: number, n = 2.3, chine?: { cw: number; cy: number }): P2[] {
  return ANG.map((a, i) => {
    const r = (a * Math.PI) / 180;
    const c = Math.cos(r), s = Math.sin(r);
    const x = w * Math.pow(Math.abs(c), 2 / n);
    const y = yc + (s < 0 ? -hb : ht) * Math.pow(Math.abs(s), 2 / n);
    if (chine && (i === 5 || i === 6)) return [chine.cw, chine.cy + (i === 5 ? -0.025 : 0.025)] as P2;
    return [x, y] as P2;
  });
}
const round = (r: number, yc = 0) => sec(r, yc, r, r, 2);

/**
 * The body from the windscreen back, one smooth piece with the strakes and the wing's roots, as on the real jet:
 * the upper side falls in a hollow curve from the spine out to a thin edge inside the strake, the lower side
 * tucks in under it to the rounded trunk. Outlines measured on
 * "F 16 High Poly (Subdive Ready)" by Andante (Sketchfab, CC BY); no mesh of it is used. The trunk's lower corners are
 * a little fuller than that model's, as on head-on photographs of the real jet.
 * edge: [half width, height] of the thin edge; lo: the four points from the bottom's middle out
 * to the trunk's widest place; up: the five from the hollow in to the top's middle.
 */
function blended(edge: P2, bot: number, lo: P2[], up: P2[]): P2[] {
  return [[0, bot], ...lo, [edge[0], edge[1] - 0.015], [edge[0], edge[1] + 0.015], ...up];
}
/** the trunk's lower half: bottom height, how wide at its widest */
const tub = (bot: number, w: number): P2[] => [
  [w * 0.45, bot + 0.045],
  [w * 0.74, bot + 0.185],
  [w * 0.93, bot + 0.38],
  [w * 0.985, -0.19],
];

/** the same just behind the intake, out of sight inside the intake's skin (INTAKE_END) and the block on top of it (blockW) */
const TUB_FRONT: P2[] = [[0.3, -0.78], [0.52, -0.5], [0.56, -0.066], [0.72, -0.045]];
/** where the trunk begins behind the intake, at an upright step (91-0418 and 92-0893, Wikimedia Commons, and War Thunder's model
 * agree within 10 cm). Ahead of it the belly climbs toward the strakes, so the gap over the intake grows taller toward the back */
const STEP_Z = -1.8;
/** the intake's skin runs on past the step and sinks into the trunk before this (its shoulders fade out there on 92-0893) */
const INTAKE_END = -0.95;

/** the tail's level, for the shelf, the tailplanes and the speedbrakes: just above the nozzle's middle (photo: an F-16
 * from straight behind, Wikimedia Commons, Zeltweg 0023) */
const SHELF = 0.045;
/**
 * From the wing's trailing edge to the speedbrakes the shelf is a slab with a flat, upright outer side about 27 cm tall, which
 * the tailplanes come out of (ruled on War Thunder's model; seen on photographs of real jets, "Royal Military Museum Brussels
 * 2007 122", Wikimedia Commons). w: its half width; lo and hi: the side's bottom and top; tuck: where its underside meets the trunk.
 */
function slab(pts: P2[], w: number, lo: number, hi: number, tuck?: P2, inner?: P2): P2[] {
  const p = pts.map((q) => q.slice() as P2);
  p[5] = [w, lo];
  p[6] = [w, hi];
  if (tuck) p[4] = tuck;
  if (inner) p[7] = inner;
  return p;
}
/** where the slab's side begins, out of sight inside the wing */
const SLAB_Z = 1.2;

const BODY = keyedProfile([
  // the radome droops: its underside runs nearly straight back while the top climbs to the windscreen. Heights of the nose,
  // the keel and the tail off a side-on photograph of a real Block 50 (92-0893, Wikimedia Commons), which both models measured
  // are up to 10 cm deeper than at the radome's joint
  { z: -7.37, pts: round(0.012, -0.25) },
  { z: -7.1, pts: sec(0.135, -0.21, 0.11, 0.12, 2) },
  { z: -6.84, pts: sec(0.248, -0.18, 0.175, 0.192, 2) },
  { z: -6.34, pts: sec(0.388, -0.11, 0.26, 0.29, 2) },
  { z: -5.84, pts: sec(0.492, -0.042, 0.32, 0.35, 2.06) },
  { z: -5.34, pts: sec(0.553, 0.022, 0.36, 0.398, 2.1) },
  // the forebody: its keel rises toward the intake splitter; its top climbs under the canopy's rails
  { z: -4.9, pts: blended([0.605, 0.0], -0.32, [[0.2, -0.307], [0.37, -0.265], [0.49, -0.19], [0.56, -0.1]], [[0.53, 0.24], [0.44, 0.36], [0.34, 0.45], [0.2, 0.5], [0, 0.5]]) },
  { z: -4.4, pts: blended([0.685, 0.0], -0.287, [[0.17, -0.28], [0.34, -0.247], [0.5, -0.183], [0.6, -0.1]], [[0.59, 0.28], [0.5, 0.42], [0.42, 0.5], [0.22, 0.53], [0, 0.53]]) },
  { z: -3.9, pts: blended([0.75, 0.005], -0.26, [[0.2, -0.254], [0.38, -0.227], [0.54, -0.175], [0.66, -0.095]], [[0.63, 0.3], [0.53, 0.45], [0.46, 0.54], [0.24, 0.56], [0, 0.56]]) },
  { z: -3.2, pts: blended([0.85, 0.018], -0.238, [[0.22, -0.234], [0.42, -0.207], [0.6, -0.157], [0.74, -0.08]], [[0.68, 0.31], [0.54, 0.49], [0.46, 0.6], [0.24, 0.63], [0, 0.63]]) },
  // the keel runs on over the intake (there is air between them) and drops to the trunk behind the diverter
  // behind the seat the spine is a broad fairing as high as the canopy's tail, sloping gently aft
  { z: -2.85, pts: blended([0.93, 0.027], -0.205, [[0.22, -0.203], [0.44, -0.178], [0.64, -0.135], [0.76, -0.075]], [[0.72, 0.28], [0.57, 0.47], [0.45, 0.63], [0.24, 0.7], [0, 0.71]]) },
  { z: -2.35, pts: blended([1.05, 0.034], -0.148, [[0.22, -0.146], [0.44, -0.128], [0.62, -0.1], [0.77, -0.066]], [[0.76, 0.27], [0.595, 0.465], [0.46, 0.635], [0.26, 0.765], [0, 0.8]]) },
  // (the skin itself turns down just behind the step's face, out of sight)
  { z: STEP_Z + 0.03, pts: blended([1.19, 0.041], -0.09, [[0.22, -0.088], [0.4, -0.078], [0.56, -0.066], [0.72, -0.045]], [[0.815, 0.258], [0.62, 0.46], [0.463, 0.645], [0.268, 0.82], [0, 0.878]]) },
  { z: STEP_Z + 0.06, pts: blended([1.196, 0.041], -0.82, TUB_FRONT, [[0.816, 0.258], [0.62, 0.46], [0.462, 0.645], [0.268, 0.82], [0, 0.88]]) },
  { z: -1.5, pts: blended([1.25, 0.044], -0.85, [[0.33, -0.81], [0.58, -0.6], [0.63, -0.12], [0.72, -0.055]], [[0.84, 0.255], [0.62, 0.46], [0.45, 0.65], [0.25, 0.82], [0, 0.88]]) },
  { z: -1.0, pts: blended([1.33, 0.046], -0.865, [[0.33, -0.825], [0.55, -0.69], [0.685, -0.49], [0.715, -0.13]], [[0.85, 0.255], [0.62, 0.45], [0.45, 0.62], [0.25, 0.775], [0, 0.835]]) },
  { z: -0.4, pts: blended([1.37, 0.043], -0.855, tub(-0.855, 0.7), [[0.84, 0.255], [0.62, 0.41], [0.46, 0.57], [0.25, 0.715], [0, 0.78]]) },
  { z: 0.5, pts: blended([1.37, 0.035], -0.83, tub(-0.83, 0.7), [[0.84, 0.26], [0.62, 0.4], [0.45, 0.555], [0.25, 0.69], [0, 0.748]]) },
  { z: 1.66, pts: slab(blended([1.27, 0.035], -0.79, tub(-0.79, 0.7), [[0.82, 0.25], [0.62, 0.39], [0.45, 0.545], [0.25, 0.675], [0, 0.74]]), 1.114, -0.035, 0.1) },
  // (from under the wing's root back, the flat shelf runs straight on to the tailplanes)
  { z: 2.4, pts: slab(blended([1.12, 0.045], -0.78, tub(-0.78, 0.7), [[0.8, 0.24], [0.62, 0.385], [0.45, 0.545], [0.25, 0.675], [0, 0.735]]), 1.114, -0.105, 0.165, [0.69, -0.16]) },
  { z: 3.2, pts: slab(blended([1.12, 0.052], -0.755, tub(-0.755, 0.69), [[0.78, 0.245], [0.6, 0.41], [0.44, 0.55], [0.25, 0.67], [0, 0.735]]), 1.085, -0.112, 0.162, [0.68, -0.145]) },
  { z: 4.0, pts: slab(blended([1.12, 0.053], -0.73, tub(-0.73, 0.67), [[0.74, 0.215], [0.6, 0.365], [0.44, 0.54], [0.24, 0.665], [0, 0.725]]), 1.052, -0.105, 0.155, [0.665, -0.125]) },
  // (the shelf stops here, 2.25 m behind the wing's trailing edge (see AT in f16Brakes.ts); from the speedbrakes' roots back
  // there is air between them and the round body)
  { z: 5.06, pts: slab(sec(0.617, 0.021, 0.638, 0.677, 2.29), 1.044, -0.044, 0.145, [0.62, 0.02], [0.645, 0.215]) },
  { z: 5.07, pts: sec(0.6165, 0.0215, 0.637, 0.676, 2.28) },
  { z: 5.8, pts: sec(0.57, 0.04, 0.545, 0.565, 2.1) },
]);
const BODY_SUB = [4, 3, 3, 3, 2, 1, 2, 3, 3, 3, 4];

// the bubble: long and low, tallest over the pilot's head 4.5 m from the pitot tip; its sill climbs
// aft along the cockpit sides and its tail runs out flush onto the spine fairing behind the seat. (its front slope off the
// photograph named at BODY)
const CANOPY: Section[] = [
  // (its foot is broad and round, not a point)
  { z: -4.965, w: 0.06, top: 0.015, bot: 0.02, y: 0.49, n: 2 },
  { z: -4.94, w: 0.135, top: 0.026, bot: 0.022, y: 0.49, n: 2 },
  { z: -4.89, w: 0.195, top: 0.05, bot: 0.025, y: 0.49, n: 2.1 },
  { z: -4.8, w: 0.243, top: 0.108, bot: 0.03, y: 0.49, n: 2.15 },
  { z: -4.7, w: 0.277, top: 0.168, bot: 0.03, y: 0.49, n: 2.2 },
  { z: -4.34, w: 0.362, top: 0.364, bot: 0.03, y: 0.5, n: 2.2 },
  { z: -3.84, w: 0.412, top: 0.527, bot: 0.03, y: 0.527, n: 2.2 },
  { z: -3.34, w: 0.43, top: 0.568, bot: 0.03, y: 0.576, n: 2.2 },
  { z: -2.84, w: 0.41, top: 0.502, bot: 0.03, y: 0.618, n: 2.2 },
  { z: -2.34, w: 0.35, top: 0.32, bot: 0.03, y: 0.735, n: 2.2 },
  { z: -1.95, w: 0.25, top: 0.138, bot: 0.03, y: 0.837, n: 2.1 },
  { z: -1.72, w: 0.15, top: 0.058, bot: 0.03, y: 0.867, n: 2 },
  { z: -1.6, w: 0.04, top: 0.02, bot: 0.02, y: 0.876, n: 2 },
];

/** the black hoop behind the seat: the gold glass opens ahead of it, the grey piece behind it is fixed */
const HOOP_Z = -2.62;
/** where the grey glass behind it ends and the painted tip begins */
const TAIL_Z = -1.79;
/** it leans back: its foot lies 16 cm ahead of its top (photograph; War Thunder's model agrees). Moves what stands near it, glass and all */
function rakeHoop(g: THREE.BufferGeometry): void {
  const a = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < a.count; i++) a.setZ(i, a.getZ(i) + 0.44 * (a.getY(i) - 0.88) * Math.exp(-Math.pow((a.getZ(i) - HOOP_Z) / 0.4, 2)));
  g.computeVertexNormals();
}

// wing: the strake runs forward from the root, curving into the cockpit side; the leading edge
// swept 40 degrees, the trailing edge straight across (both measured on two models)
const wle = (x: number) => -0.97 + (x - 1.4) * 0.839;
const wte = (_x: number) => 2.82;
// (t: kit.ts's wing() builds half the thickness its `t` says, so every t here is twice the real one. The wing is the
// published 4 percent thick; the tail's surfaces are measured, between 2.5 and 5 percent)
const WING: WingStation[] = [
  // (the strake's edge runs low and nearly level from the nose to the wing)
  { x: 0.52, le: -5.0, te: 2.82, y: 0.0, t: 0.008 },
  { x: 0.58, le: -4.95, te: 2.82, y: 0.0, t: 0.009 },
  { x: 0.64, le: -4.8, te: 2.82, y: 0.0, t: 0.011 },
  { x: 0.71, le: -4.34, te: 2.82, y: 0.0, t: 0.014 },
  { x: 0.77, le: -3.84, te: 2.82, y: 0.006, t: 0.018 },
  { x: 0.84, le: -3.34, te: 2.82, y: 0.016, t: 0.022 },
  { x: 0.95, le: -2.78, te: 2.82, y: 0.028, t: 0.026 },
  { x: 1.1, le: -2.24, te: 2.82, y: 0.038, t: 0.036 },
  // (the flaperon runs right in to the body's edge, as on the real jet: there is no gap between them)
  { x: 1.25, le: -1.7, te: 2.82, y: 0.043, t: 0.052 },
  { x: 1.35, le: -1.22, te: 2.82, y: 0.041, t: 0.07 },
  { x: 1.4, le: wle(1.4), te: wte(1.4), y: 0.04, t: 0.08 },
  { x: 4.65, le: wle(4.65), te: wte(4.65), y: 0.0, t: 0.08 },
];
const STAB: WingStation[] = [
  { x: 1.05, le: 4.07, te: 6.55, y: SHELF + 0.012, t: 0.06 },
  // (the tip's aft corner is cut off)
  { x: 2.5, le: 5.37, te: 6.55, y: SHELF - 0.241, t: 0.05 },
  { x: 2.79, le: 5.62, te: 6.33, y: SHELF - 0.292, t: 0.046 },
];
const STAB_PIVOT = 5.48;
// the fin: 2.55 m above the spine, its trailing edge swept so the tip overhangs the nozzle; below the rudder it
// runs inside the root housing (ROOT_TOP)
const FIN: WingStation[] = [
  { x: 0, le: 2.98, te: 5.4, t: 0.1 },
  { x: 0.6, le: 3.55, te: 5.7, t: 0.1 },
  { x: 0.62, le: 3.575, te: 6.035, t: 0.098 },
  { x: 2.44, le: 5.623, te: 6.912, t: 0.073 },
  { x: 2.452, le: 5.7, te: 6.918, t: 0.073 }, // (its squared-off end starts inside the cap)
];
/** the fin's root housing: the height of its top, rising out of the spine, then level to its square end */
const ROOT_TOP = curve([[1.4, 0.75], [2.2, 0.89], [3.0, 1.08], [3.5, 1.19], [3.66, 1.2], [6.2, 1.2]]);
// (18 cm wide, as on both measured models; its back end is a slab with square shoulders: photographs of 91-343 and 91-357,
// Wikimedia Commons)
const ROOT_W = curve([[1.4, 0.015], [1.9, 0.055], [2.6, 0.078], [3.4, 0.09], [6.2, 0.09]]);
const ROOT_R = curve([[1.4, 0.25], [3.4, 0.22], [4.6, 0.07], [5.2, 0.04], [6.2, 0.035]]);
const RUDDER = { h0: 0.62, h1: 2.45, hinge: (h: number) => 4.894 + h * 0.655 };
const VENTRAL: WingStation[] = [
  // (an upright trailing edge, the lower aft corner cut off)
  { x: -0.25, le: 2.6, te: 4.0, t: 0.06 },
  { x: 0, le: 2.6, te: 4.0, t: 0.06 },
  { x: 0.54, le: 2.91, te: 4.0, t: 0.06 },
  { x: 0.72, le: 3.015, te: 3.16, t: 0.06 },
];

function livery(team: string): Livery {
  const L = new Livery({ half: 8.0, z0: -8.0, len: 16, y0: -2.2, height: 5.4 }, 3072, 2048, 3072); // (fine enough for the rivets)
  const { gt, gb, gs } = L;
  const rnd = prng(16);
  const T = (x: number, z: number) => L.T(x, z);
  const B = (x: number, z: number) => L.B(x, z);
  const S = (z: number, y: number) => L.S(z, y);
  const pt = L.pt, pb = L.pb, ps = L.ps;
  // radome: a paler, bluer grey
  gt.fillStyle = gb.fillStyle = gs.fillStyle = 'rgba(150,164,174,0.34)';
  gt.fillRect(...T(-0.6, -7.5), 1.2 * pt, (7.5 + RADOME_Z) * pt);
  gb.fillRect(...B(0.6, -7.5), 1.2 * pb, (7.5 + RADOME_Z) * pb);
  gs.fillRect(...S(-7.5, 0.6), (7.5 + RADOME_Z) * ps, 1.2 * ps);
  paintDetails16(L);
  // the aerial refuelling door on the spine: its pale slipway, outline and guide marks
  gt.fillStyle = 'rgba(176,190,200,0.32)';
  gt.beginPath();
  gt.moveTo(...T(-0.15, 0.9));
  gt.lineTo(...T(0.15, 0.9));
  gt.lineTo(...T(0.17, 1.32));
  gt.arc(...T(0, 1.32), 0.17 * pt, 0, Math.PI);
  gt.closePath();
  gt.fill();
  const guide = 'rgba(190,200,206,0.42)';
  gt.strokeStyle = guide;
  gt.lineWidth = 0.02 * pt;
  gt.beginPath();
  gt.moveTo(...T(-0.22, 0.86));
  gt.lineTo(...T(-0.22, 1.32));
  gt.arc(...T(0, 1.32), 0.22 * pt, Math.PI, 0, true);
  gt.lineTo(...T(0.22, 0.86));
  gt.stroke();
  for (const sx of [-1, 1]) {
    line(gt, [T(0.05 * sx, 0.86), T(0.05 * sx, 0.32), T(0.26 * sx, 0.32), T(0.26 * sx, 0.58), T(0.05 * sx, 0.58)], 0.02 * pt, guide);
    line(gt, [T(0.26 * sx, 0.24), T(0.26 * sx, 0.32)], 0.02 * pt, guide);
  }
  // the shelves and the spine's foot are darker, worn and sooty
  for (const [g, M, s] of [[gt, T, pt], [gb, B, pb]] as const) {
    for (const sx of [-1, 1]) {
      const [x, y] = M(0.85 * sx, 4.6);
      const gr = g.createRadialGradient(x, y, 0, x, y, 1.1 * s);
      gr.addColorStop(0, 'rgba(30,32,34,0.28)');
      gr.addColorStop(1, 'rgba(30,32,34,0)');
      g.fillStyle = gr;
      g.fillRect(x - 1.1 * s, y - 1.1 * s, 2.2 * s, 2.2 * s);
    }
  }
  weather(gt, L.top.width, L.top.height, rnd, 0.95, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 0.8, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.85, [1, 0.1]);
  // exhaust staining aft
  for (const [g, M, s] of [[gt, T, pt], [gb, B, L.pb]] as const) {
    const [x, y] = M(0, 5.9);
    const gr = g.createLinearGradient(x, y - 1.8 * s, x, y);
    gr.addColorStop(0, 'rgba(40,36,30,0)');
    gr.addColorStop(1, 'rgba(40,36,30,0.35)');
    g.fillStyle = gr;
    g.fillRect(x - 0.6 * s, y - 1.8 * s, 1.2 * s, 1.8 * s);
  }
  L.copySides();
  const teamCol = team === 'blue' ? '#34508a' : '#8a2d29';
  const ink = 'rgba(48,55,62,0.85)';
  // the band across the fin under its cap, the insignia, the tail code and the serial (both sides read the right way round)
  for (const g of [L.gs, L.gr]) {
    g.fillStyle = teamCol;
    const [x0, y0] = S(5.3, 3.03);
    g.fillRect(x0, y0, 1.8 * ps, 0.2 * ps);
  }
  const star = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => lowVis(g, team, x, y, r);
  L.sideDraw(5.6, 2.5, (g, x, y) => star(g, x, y, 0.2 * ps));
  L.sideText(team === 'blue' ? 'SK' : 'CP', 5.2, 1.98, 0.46 * ps, ink);
  L.sideDraw(4.98, 1.46, (g, x, y) => {
    stencil(g, 'AF', x - 0.24 * ps, y - 0.03 * ps, 0.13 * ps, ink);
    stencil(g, team === 'blue' ? '91' : '47', x - 0.24 * ps, y + 0.1 * ps, 0.13 * ps, ink);
    stencil(g, team === 'blue' ? '416' : '216', x + 0.1 * ps, y + 0.1 * ps, 0.29 * ps, ink);
  });
  // the insignia on the shoulder behind the wing, on top of the left wing and under the right one
  L.sideDraw(3.2, 0.3, (g, x, y) => star(g, x, y, 0.15 * ps));
  star(gt, ...T(-3.1, 1.36), 0.3 * pt);
  star(gb, ...B(3.1, 1.36), 0.3 * pb);
  // the RESCUE arrow under the canopy, the jet's number on the nose, the intake's warning line
  L.sideDraw(-4.5, 0.2, (g, x, y) => {
    g.strokeStyle = 'rgba(186,195,200,0.6)';
    g.lineWidth = 0.012 * ps;
    g.strokeRect(x - 0.32 * ps, y - 0.06 * ps, 0.5 * ps, 0.12 * ps);
    g.beginPath();
    g.moveTo(x + 0.18 * ps, y - 0.09 * ps);
    g.lineTo(x + 0.3 * ps, y);
    g.lineTo(x + 0.18 * ps, y + 0.09 * ps);
    g.closePath();
    g.stroke();
    stencil(g, 'RESCUE', x - 0.07 * ps, y + 0.03 * ps, 0.065 * ps, 'rgba(186,195,200,0.6)');
  });
  L.sideText(team === 'blue' ? '416' : '216', -5.27, -0.04, 0.11 * ps, ink);
  L.sideDraw(-2.35, -0.76, (g, x, y) => {
    g.fillStyle = 'rgba(120,52,46,0.8)';
    g.fillRect(x - 0.01 * ps, y - 0.12 * ps, 0.02 * ps, 0.24 * ps);
  });
  L.sideDraw(-2.6, 0.44, (g, x, y) => {
    // (the ejection seat's warning triangle, its point down, behind the canopy's hoop)
    g.fillStyle = 'rgba(176,186,192,0.4)';
    g.beginPath();
    g.moveTo(x, y + 0.08 * ps);
    g.lineTo(x + 0.08 * ps, y - 0.06 * ps);
    g.lineTo(x - 0.08 * ps, y - 0.06 * ps);
    g.closePath();
    g.fill();
  });
  return L;
}

/** The low-visibility insignia: the coalition's star (or triangle) in a ring, one dark grey. */
function lowVis(g: CanvasRenderingContext2D, team: string, x: number, y: number, r: number): void {
  const blue = team === 'blue', ink = 'rgba(58,66,74,0.9)';
  g.save();
  g.translate(x, y);
  g.strokeStyle = ink;
  g.lineWidth = Math.max(1, r * 0.07);
  g.beginPath();
  g.arc(0, 0, r * 0.94, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  const n = blue ? 8 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2, k = r * (blue && i % 2 ? 0.27 : 0.76);
    if (i) g.lineTo(Math.cos(a) * k, Math.sin(a) * k);
    else g.moveTo(Math.cos(a) * k, Math.sin(a) * k);
  }
  g.closePath();
  g.fillStyle = blue ? ink : 'rgba(140,46,40,0.95)';
  g.fill();
  g.restore();
}

const liveries = new Map<string, Livery>();

// The ventral intake, the big mouth of the F110 jets. Measured close up, inside and out, on two open models ("F 16 High
// Poly (Subdive Ready)" by Andante, CC BY; "F-16C Fighting Falcon - 01-7052" by mgg8, CC0; no mesh of either is used) and
// checked against photographs of real ones (Wikimedia Commons): seen head on, the upper lip sags a little in the middle,
// the corners are round and high, the sides run down into one deep curve. The mouth's outline, the sweep of its edge and the
// straight sides follow War Thunder's F-16C Block 50 as seen from ten sides, where photographs of wide-mouthed jets agree
// (Wikimedia Commons: 91-0418, 91-380 and 94-047 in flight, crew chiefs in and at the intake of two others).
const LIP_Z = -3.22;
const IBOT = curve([[-3.22, -0.85], [-3.1, -0.857], [-2.9, -0.864], [-2.4, -0.872], [-1.95, -0.876], [-1.6, -0.875], [-1.2, -0.87], [INTAKE_END, -0.858]]);
/** right half, bottom to top, as [x, height over the lowest point]: at the lip, and where the trunk takes over */
const MOUTH: P2[] = [[0, 0], [0.25, 0.027], [0.45, 0.102], [0.61, 0.21], [0.71, 0.318], [0.762, 0.425], [0.748, 0.492], [0.705, 0.54], [0.63, 0.56], [0.35, 0.546], [0, 0.526]];
const TRUNK: P2[] = [[0, 0], [0.3, 0.034], [0.53, 0.135], [0.655, 0.25], [0.737, 0.36], [0.754, 0.48], [0.748, 0.565], [0.712, 0.63], [0.63, 0.662], [0.35, 0.665], [0, 0.655]];
/** the intake's outside at z */
const intakeLoop = (z: number): P2[] => {
  const k = sstep(LIP_Z, STEP_Z, z), b = IBOT(z), s = 1 - 0.1 * sstep(STEP_Z + 0.1, INTAKE_END, z); // (its end sinks into the trunk)
  return ring(mirrorHalf(MOUTH.map(([x, y], i): P2 => [(x + (TRUNK[i][0] - x) * k) * s, b + (y + (TRUNK[i][1] - y) * k) * s])), [3, 3, 3, 3, 2, 2, 2, 2, 3, 3, 3, 3, 2, 2, 2, 2, 3, 3, 3, 3]);
};
/** how far the mouth's edge lies from LIP_Z: the upper lip juts forward like a visor across the whole width; at the
 * corners it curves back, hollow, and from there the edge drops almost straight, a little aft toward the bottom */
const corner = (x: number, y: number): number => {
  // (0 down the sides, 1 along the top: by the angle up from the mouth's middle, so it holds for the lip's inside too)
  const a = (Math.atan2(y + 0.55, Math.abs(x)) * 180) / Math.PI;
  return sstep(0, 1, Math.pow(Math.min(1, Math.max(0, (a - 5) / 18.5)), 1.7));
};
const visor = (x: number, y: number): number => -0.25 * corner(x, y) + 0.03 * sstep(-0.5, -0.85, y);
/** the lip's thickness there, as a part of LIP: blunt and round at the sides and the bottom, nearly a blade along the visor */
const lipK = (x: number, y: number): number => 1 - 0.62 * corner(x, y);
/** the engine's face: high up and far back, so from ahead the upper lip hides its top */
const FADE = 0.85, FAN = { cx: 0, cy: -0.24, r: 0.38 }, DUCT = 2.9, LIP = 0.038;
/** the duct: the walls draw in quickly behind the lip, then rise and turn round toward the fan */
const ductLoop = (u: number, inner0: P2[]): P2[] => {
  const L = offsetLoop(inner0, -0.075 * sstep(0, 0.45, u * DUCT)), w = sstep(0.36, 1, u);
  const a0 = Math.atan2(L[0][1] - FAN.cy, L[0][0] - FAN.cx);
  return L.map(([x, y], i): P2 => {
    const an = a0 + (i / L.length) * Math.PI * 2;
    return [x + (FAN.cx + Math.cos(an) * FAN.r - x) * w, y + (FAN.cy + Math.sin(an) * FAN.r - y) * w];
  });
};

/**
 * The body's skin drops from the forebody's keel to the trunk's floor inside the intake: left alone it walls the
 * duct up a metre in. Its points inside the duct are moved out to the nearest place between the trunk's two
 * skins, and what still spans the duct is taken away.
 */
function flatSides(hull: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = hull.getAttribute('position') as THREE.BufferAttribute, idx = Array.from(hull.index!.array);
  // each row's corner of the slab, by its place in the row (the rows are alike)
  const rows = new Map<number, number[]>();
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > SLAB_Z) (rows.get(pos.getZ(i)) ?? rows.set(pos.getZ(i), []).get(pos.getZ(i))!).push(i);
  const side = new Set<number>();
  for (const [z, r] of rows) {
    if (z > 5.065) continue;
    const b = BODY(Math.fround(z)), n = r.length;
    for (const s of [1, -1]) {
      const find = (p: P2) => r.findIndex((i) => Math.hypot(pos.getX(i) - s * p[0], pos.getY(i) - p[1]) < 1e-4);
      const lo = find(b[5]), hi = find(b[6]), d = s;
      if (lo < 0 || hi < 0) continue;
      side.add(r[lo]).add(r[hi]);
      // (the spline through the corners would bulge the slab's two faces: they run straight to the next points in)
      for (const [from, to, dir] of [[lo, find(b[4]), -d], [hi, find(b[7]), d]] as const) {
        const a = r[from], e = r[to];
        for (let k = (from + dir + n) % n, t = 1; k !== to && t < 6; k = (k + dir + n) % n, t++) {
          const u = Math.abs(pos.getX(r[k]) - pos.getX(a)) / Math.abs(pos.getX(e) - pos.getX(a)), q = Math.min(1, u);
          pos.setXY(r[k], pos.getX(a) + (pos.getX(e) - pos.getX(a)) * q, pos.getY(a) + (pos.getY(e) - pos.getY(a)) * q);
        }
      }
    }
  }
  const keep: number[] = [], wall: number[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const t = idx.slice(i, i + 3);
    (t.every((k) => side.has(k)) && Math.sign(pos.getX(t[0])) === Math.sign(pos.getX(t[1])) ? wall : keep).push(...t);
  }
  hull.setIndex(keep);
  hull.computeVertexNormals();
  const w = new THREE.BufferGeometry();
  w.setAttribute('position', pos.clone());
  w.setIndex(wall);
  return join([strip(hull), flatFacets(w)]);
}
function flatFacets(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  return f;
}

function openMouth(g: THREE.BufferGeometry, loop: (z: number) => P2[]): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute, Z0 = STEP_Z - 0.3, Z1 = STEP_Z + 0.28;
  const within = (L: P2[], x: number, y: number) => {
    let c = false;
    for (let i = 0, j = L.length - 1; i < L.length; j = i++) if (L[i][1] > y !== L[j][1] > y && x < ((L[j][0] - L[i][0]) * (y - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0]) c = !c;
    return c;
  };
  const rings = new Map<number, [P2[], P2[]]>();
  const at = (z: number) => {
    const k = Math.round(z * 1000);
    let e = rings.get(k);
    if (!e) rings.set(k, (e = [offsetLoop(loop(z), -0.022), offsetLoop(loop(z), -0.034)]));
    return e;
  };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (z < Z0 || z > Z1 || y > -0.2) continue;
    const L = at(z)[0];
    if (!within(L, x, y)) continue;
    let best = Infinity, bx = x, by = y;
    for (let j = 0; j < L.length; j++) {
      const a = L[j], b = L[(j + 1) % L.length], dx = b[0] - a[0], dy = b[1] - a[1];
      const u = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const px = a[0] + dx * u, py = a[1] + dy * u, d = Math.hypot(px - x, py - y);
      if (d < best) [best, bx, by] = [d, px, py];
    }
    pos.setXYZ(i, bx, by, z);
  }
  const ix = g.getIndex()!, keep: number[] = [];
  for (let i = 0; i < ix.count; i += 3) {
    const v = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
    // (its middle, and the middle of each edge)
    const spans = [v, [v[0], v[1]], [v[1], v[2]], [v[2], v[0]]].some((c) => {
      const m = (k: 'getX' | 'getY' | 'getZ') => c.reduce((s, j) => s + pos[k](j), 0) / c.length, z = m('getZ');
      return z > Z0 && z < Z1 && within(at(z)[1], m('getX'), m('getY'));
    });
    if (!spans) keep.push(...v);
  }
  g.setIndex(keep);
  g.computeVertexNormals();
}

export function buildF16(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = livery(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color('#6c7175'), bottom: new THREE.Color('#7d8286'), livery: L, roughness: 0.55, metalness: 0.05 });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);

  const zs = mergeStations(stations(-7.37, -5.34, 34, 0.55, 0), stations(-5.34, STEP_Z - 0.1, 52), [STEP_Z + 0.03, STEP_Z + 0.06], stations(STEP_Z + 0.12, 5.8, 78), [5.06, 5.07]);
  const hull = loftProfile({ stations: zs, profile: BODY, sub: BODY_SUB, capEnd: true });
  openMouth(hull, (z) => intakeLoop(z));
  skin(flatSides(hull));
  v.fuselageSections = sectionsFromProfile(BODY, -7.2, 5.7, 40);
  const ringSub = [...BODY_SUB, ...BODY_SUB.slice().reverse()];
  /** where the lofted body's outline at z crosses the line coordinate[axis] = at: the largest k * other coordinate */
  const cross = (z: number, axis: 0 | 1, at: number, k: 1 | -1): number => {
    let best = -9;
    for (const pts of [ring(mirrorHalf(BODY(z)), ringSub), ...(z > LIP_Z && z < STEP_Z + 0.05 ? [intakeLoop(z)] : [])]) pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length], o = axis ? 0 : 1;
      if ((a[axis] - at) * (b[axis] - at) <= 0 && a[axis] !== b[axis]) best = Math.max(best, k * (a[o] + ((at - a[axis]) / (b[axis] - a[axis])) * (b[o] - a[o])));
    });
    return k * best;
  };
  const place: F16Place = {
    skin,
    top: (z, x) => cross(z, 0, x, 1),
    under: (z, x) => cross(z, 0, x, -1),
    side: (z, y) => cross(z, 1, y, 1),
    canopyW: (z) => sectionAt(CANOPY, z).w,
    rail: (z) => sectionAt(CANOPY, z).y ?? 0,
  };

  // --- the ventral intake: 1.52 m across and 0.56 m deep, a hand's breadth of air between its roof and the keel
  const ci = intake({
    loop: intakeLoop,
    outer: stations(LIP_Z, INTAKE_END, 36, 0.3, 0),
    lip: LIP,
    lipK,
    depth: DUCT,
    n: 144,
    rake: visor,
    rakeFade: FADE,
    fan: FAN,
    ductRings: 30,
    ductRing: (u, _z, inner0) => ductLoop(u, inner0),
    // (painted light, darkening inward)
    ductShade: { k0: 0.17, fall: 4.6, floor: 0.006, fan: 1 },
    ductShadeRaked: true,
  });
  skin(ci.skin);
  // the lip's own paint, a lighter band worn smooth, laid a hair over the skin from its joint, 6 cm back along the outside,
  // to where the duct begins
  const rim = resample(intakeLoop(LIP_Z), dense(144)), lipIn = offsetLoop(rim, -LIP), kL = rim.map(([x, y]) => lipK(x, y));
  /** the rim moved q of the lip's thickness inward */
  const inset = (q: number): P2[] => rim.map(([x, y], i) => [x + (lipIn[i][0] - x) * kL[i] * q, y + (lipIn[i][1] - y) * kL[i] * q]);
  const inner0 = inset(1);
  const band = [8, 7, 6, 5, 4, 3, 2, 1, 0].map((k) => {
    const th = (k / 8) * Math.PI;
    return offsetLoop(inset((1 - Math.cos(th)) * 0.5), 0.002 * Math.cos(th)).map(([x, y], i): P3 => [x, y, LIP_Z - Math.sin(th) * (LIP * 0.55 * kL[i] + 0.002) + visor(x, y)]);
  });
  // (as far in as the skin's own last ring: further at a distance, where the duct has fewer of them)
  const within = [Math.max(0.1, DUCT / (dense(30) - 1) + 0.01), 0.02].map((d) => offsetLoop(ductLoop(d / DUCT, inner0), -0.003).map(([x, y]): P3 => [x, y, LIP_Z + 0.02 + d + visor(x, y) * (1 - (0.02 + d) / FADE)]));
  const outside = [0.02, 0.042, 0.064].map((d) => offsetLoop(resample(intakeLoop(LIP_Z + d), dense(144)), 0.002).map(([x, y]): P3 => [x, y, LIP_Z + d + visor(x, y) * (1 - d / FADE)]));
  v.addMesh(skinRings([...within, ...band, ...outside]), new THREE.MeshStandardMaterial({ color: 0x7f8589, roughness: 0.66, metalness: 0 }));
  v.addMesh(ci.duct, pm.duct);
  // inside the mouth: the thin strut from its floor up and back to its roof
  /** the duct's floor (k -1) or roof (k 1) at x, on the ring built at z (the visor's rake still leans it forward) */
  const wall = (z: number, x: number, k: 1 | -1): THREE.Vector3 => {
    const L = ductLoop((z - LIP_Z) / DUCT, inner0);
    let best = -9;
    L.forEach((p, i) => {
      const q = L[(i + 1) % L.length];
      if ((p[0] - x) * (q[0] - x) <= 0 && p[0] !== q[0]) best = Math.max(best, k * (p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1])));
    });
    return new THREE.Vector3(x, k * best, z + 0.02 + visor(x, k * best) * Math.max(0, 1 - (z - LIP_Z) / FADE));
  };
  const foot = wall(-3.06, 0, -1), head = wall(-2.7, 0, 1);
  const strut = roundBox(0.014, foot.distanceTo(head) + 0.02, 0.045, 0.006).rotateX(Math.atan2(head.z - foot.z, head.y - foot.y));
  v.addMesh(strut.translate(0, (foot.y + head.y) / 2, (foot.z + head.z) / 2), new THREE.MeshStandardMaterial({ color: 0x777d81, roughness: 0.6, metalness: 0.1 }));
  /** the top of the intake's outside at x */
  const roofAt = (z: number, x: number): number => {
    const L = intakeLoop(z);
    let best = -9;
    L.forEach((p, i) => {
      const q = L[(i + 1) % L.length];
      if ((p[0] - x) * (q[0] - x) <= 0 && p[0] !== q[0]) best = Math.max(best, p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1]));
    });
    return best;
  };
  // the diverter: a wedge on edge between the intake's roof and the keel, with air on both sides of it. Its sides spread
  // back from a thin upright edge (measured on the reference) to the step where the trunk begins
  const divW = curve([[-3.28, 0.006], [-2.6, 0.2], [STEP_Z, 0.45]]), divT = curve([[-3.28, -0.15], [-2.6, -0.1], [STEP_Z, 0.0]]);
  skin(loftProfile({
    stations: stations(-3.28, STEP_Z + 0.02, 28),
    profile: (z) => {
      const w = divW(z), y = (x: number) => roofAt(z, x) - 0.025, up = divT(z);
      return [[0, y(0)], [w / 2, y(w / 2)], [w, y(w)], [w, up], [0, up]] as P2[];
    },
    sub: [2, 2, 3, 2],
    capStart: true,
  }));
  // the block behind it, between the intake's shoulders and the strakes: it begins with a flat upright face, the step, and
  // its flat sides run back into the trunk's
  const blockW = curve([[STEP_Z, 0.68], [-1.4, 0.695], [-1.05, 0.69], [-0.7, 0.62]]);
  skin(loftProfile({
    stations: stations(STEP_Z, -0.7, 18),
    profile: (z) => [[0, -0.32], [0.5, -0.32], [blockW(z), -0.36], [blockW(z), -0.01], [0, -0.01]] as P2[],
    sub: [1, 1, 4, 1],
  }));
  {
    // its face on its own points, so that it shades flat like the reference's and not smeared into the sides
    const w = blockW(STEP_Z), s = new THREE.Shape();
    ([[-w, -0.01], [-w, -0.36], [-0.5, -0.32], [0.5, -0.32], [w, -0.36], [w, -0.01]] as P2[]).forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    skin(strip(new THREE.ShapeGeometry(s).rotateY(Math.PI).translate(0, 0, STEP_Z)));
  }
  // --- canopy (frameless, gold tinted), seat and pilot
  v.cockpitEye.set(0, 0.86, -3.6);
  // (the arch: the hoop frame behind the seat)
  buildCanopy(v, CANOPY, HOOP_Z, []);
  {
    // the smoky gold of the canopy's radar-reflective coating: the sky mirrored in dark gold, the
    // pilot a shadow behind it, a touch lighter than the F-22's. It ends at the hoop: the piece
    // behind it, fixed to the spine, is plain smoke-grey glass whose tail fades into the skin
    const glass = v.canopy!, hoop = sectionAt(CANOPY, HOOP_Z);
    glass.geometry = loft([...CANOPY.filter((s) => s.z < HOOP_Z), hoop], 64, 10, false);
    const far = glass.children[0] as THREE.Mesh;
    far.geometry = glass.geometry;
    const o = { absorb: 1.15, haze: 0.012, smudge: 0.5 };
    const p = { color: '#7a6232', roughness: 0.05, metalness: 0.55, envMapIntensity: 1.7 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
    const tail = v.addMesh(loft([hoop, ...CANOPY.filter((s) => s.z > HOOP_Z && s.z < TAIL_Z - 0.05), sectionAt(CANOPY, TAIL_Z)], 64, 10, false), acrylic(new THREE.MeshStandardMaterial({ color: '#7d858a', roughness: 0.1, metalness: 0.2, envMapIntensity: 1.1 }), { absorb: 0.9, haze: 0.03, smudge: 0.5 }), v.body, false);
    tail.renderOrder = 11;
    // the glass ends in a painted fairing that runs out to a point on the spine (the sills end inside it)
    // (the glass's own shape carried on: 91-343, 91-340 and a Shaw jet photographed from the side, Wikimedia Commons)
    const end = (z: number, d: number): Section => { const s = sectionAt(CANOPY, z); return { ...s, z, w: s.w + d, top: s.top + d + 0.03, y: (s.y ?? 0) - 0.03 }; };
    skin(loft([end(TAIL_Z - 0.012, 0.001), end(TAIL_Z, 0.004), { z: -1.62, w: 0.15, top: 0.082, bot: 0.03, y: 0.84, n: 2 }, { z: -1.45, w: 0.105, top: 0.05, bot: 0.03, y: 0.842, n: 2 }, { z: -1.2, w: 0.04, top: 0.012, bot: 0.03, y: 0.838, n: 2 }], 40, 8, false));
    // seen through it: the deck's equipment behind the seat
    rakeHoop(glass.geometry);
    rakeHoop(tail.geometry);
    // the frame (buildCanopy adds it last): its thick rails give way to a thin dark seal along the glass's foot, and one across its tail
    {
      const seal: THREE.BufferGeometry[] = [];
      for (const sx of [-1, 1]) {
        const p: THREE.Vector3[] = [];
        for (let i = 0; i <= 24; i++) { const z = -4.94 + ((TAIL_Z + 4.94) * i) / 24, q = sectionAt(CANOPY, z); p.push(new THREE.Vector3(sx * q.w * 0.995, (q.y ?? 0) + 0.006, z)); }
        seal.push(strip(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 56, 0.012, 6, false)));
      }
      seal.push(strip(loft([[-0.036, 0.001], [-0.034, 0.007], [0.004, 0.007], [0.006, 0.001]].map(([dz, d]) => { const z = TAIL_Z + dz, q = sectionAt(CANOPY, z); return { ...q, z, w: q.w + d, top: q.top + d + 0.03, y: (q.y ?? 0) - 0.03 }; }), 64, 2, false)));
      const frame = v.hideInCockpit[v.hideInCockpit.length - 1] as THREE.Mesh;
      frame.geometry.dispose();
      frame.geometry = join(seal);
      rakeHoop(frame.geometry);
    }
    // the frame's front, joining the two sills round the foot of the glass
    {
      // (a smooth round foot, and above it a hand's breadth of the glass painted over)
      const foot: THREE.Vector3[] = [];
      for (const z of [-4.74, -4.8, -4.86, -4.905, -4.94]) foot.push(new THREE.Vector3(-sectionAt(CANOPY, z).w * 0.995, 0.497, z));
      foot.push(new THREE.Vector3(-0.07, 0.497, -4.966), new THREE.Vector3(0, 0.497, -4.973));
      for (const q of foot.slice(0, 6).reverse()) foot.push(new THREE.Vector3(-q.x, q.y, q.z));
      const band = loft([...CANOPY.filter((q) => q.z < -4.86), sectionAt(CANOPY, -4.86)].map((q) => ({ ...q, w: q.w + 0.004, top: q.top + 0.004 })), 64, 6, false);
      v.hideInCockpit.push(v.addMesh(join([strip(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(foot), 48, 0.0121, 8, false)), strip(band)]), pm.frame));
      // the hoop's broad painted band, over its dark seal
      const bow = (p: [number, number][]) => { const g = loft(p.map(([dz, o]) => { const q = sectionAt(CANOPY, HOOP_Z + dz); return { ...q, z: HOOP_Z + dz, w: q.w + o, top: q.top + o }; }), 64, 3, false); rakeHoop(g); return g; };
      skin(bow([[-0.034, 0.005], [-0.03, 0.01], [0.03, 0.01], [0.034, 0.005]]));
      v.hideInCockpit.push(v.addMesh(join([strip(bow([[-0.062, 0.002], [-0.06, 0.006], [-0.03, 0.006]])), strip(bow([[0.03, 0.006], [0.058, 0.006], [0.06, 0.002]]))]), pm.frame));
    }
    const deck = v.addMesh(join([roundBox(0.3, 0.1, 0.16, 0.02).translate(0, 0.885, -2.42), roundBox(0.16, 0.07, 0.2, 0.02).translate(0, 0.87, -2.2)]), pm.antenna);
    deck.userData.detail = true;
  }
  // ACES II tilted back 30 degrees, side-stick on the right console
  addPilot(v, new THREE.Vector3(0, 0.86, -3.6), 0.45, { style: 'us', stick: 'side', martinBaker: false });
  const shroud = loftProfile({
    stations: stations(-4.72, -4.37, 6),
    profile: (z) => {
      const u = sstep(-4.72, -4.37, z);
      const w = place.canopyW(z) - 0.035; // (inside the glass, whose front is narrower than the tub)
      return [[0, 0.16], [w * 0.9, 0.18], [w, 0.44], [w * 0.72, 0.52 - u * 0.05], [0, 0.54 - u * 0.05]] as P2[];
    },
    sub: 3,
    capEnd: true,
  });
  v.hideInCockpit.push(v.addMesh(shroud, pm.seat));

  // --- wing: full-span leading-edge flaps, inboard flaperons
  const panels = wingPanels(
    WING,
    [
      { x0: 1.42, x1: 4.65, hinge: (x) => wle(x) + 0.17 * (wte(x) - wle(x)), kind: 'lef', maxDeg: 25, leading: true },
      { x0: 1.096, x1: 3.6, hinge: (x) => wte(x) - flaperonChord(x), kind: 'flaperon', maxDeg: 20 },
    ],
    { chordPts: 34, thickPos: 0.4 },
  );
  skin(panels.fixed);
  skin(mirror(panels.fixed));
  for (const cs of panels.moving) {
    for (const side of [1, -1] as const) {
      const g = stamp(side > 0 ? cs.geo.clone() : mirror(cs.geo));
      const a = cs.axis.clone();
      if (side < 0) a.x = -a.x;
      if (cs.kind === 'lef') a.negate(); // (the leading-edge flaps droop; about the shared axis they would swing up)
      v.addSurface(g, paint, new THREE.Vector3(cs.hinge.x * side, cs.hinge.y, cs.hinge.z), side > 0 ? a : a.negate(), cs.kind, side, cs.maxDeg);
    }
  }
  // the radar-warning receivers' stubby cans (Block 50), one under each leading-edge flap far out, moving with it (photo: 91-380)
  for (const s of v.surfaces) if (s.kind === 'lef' && Math.abs(s.pivot.position.x) > 3) {
    const x = Math.sign(s.pivot.position.x) * 3.93, z = wle(3.93), q = s.pivot.position;
    const can = lathe([[0.001, -0.17], [0.03, -0.168], [0.034, -0.16], [0.034, 0.04], [0.022, 0.13], [0.002, 0.2]], 16).translate(x, -0.036, z);
    v.addMesh(stamp(join([strip(can), strip(roundBox(0.02, 0.05, 0.16, 0.006).translate(x, -0.014, z + 0.09))]).translate(-q.x, -q.y, -q.z)), paint, s.pivot);
  }
  // --- all-moving stabilators (anhedral) on the flanges beside the engine
  const stab = wing({ sections: STAB, chordPts: 24, spanSub: 6, tip: 'round', thickPos: 0.45 });
  for (const side of [1, -1] as const) {
    const g = stamp(side > 0 ? stab.clone() : mirror(stab));
    const axis = new THREE.Vector3(1, -0.176 * side, 0).normalize();
    v.addSurface(g, paint, new THREE.Vector3(1.1 * side, SHELF - 0.009, STAB_PIVOT), axis, 'stab', side, 25);
    // (static wicks on its trailing edge, moving with it)
    const wicks = join([2.05, 2.42].map((x) => rod(new THREE.Vector3((x - 1.1) * side, 0.02 - (x - 1.05) * 0.1745, 1.05), new THREE.Vector3((x - 1.1) * side, 0.02 - (x - 1.05) * 0.1745, 1.22), 0.006, 0.003, 5)));
    v.addMesh(wicks, pm.rubber, v.surfaces[v.surfaces.length - 1].pivot).userData.detail = true;
  }

  // --- fin with rudder; ventral fins canted out
  const f = finPanels(FIN, RUDDER, finMatrix(0, 0.6, 0, 1), { chordPts: 30 });
  skin(f.fixed);
  v.addSurface(stamp(f.rudder.geo), paint, f.rudder.hinge, f.rudder.axis, 'rudder', 0, 30);
  // static wicks on the rudder's trailing edge, moving with it
  {
    const p = f.rudder.hinge;
    v.addMesh(join([[2.35, 6.545], [2.75, 6.74], [3.055, 6.89]].map(([y, z]) => rod(new THREE.Vector3(0, y, z).sub(p), new THREE.Vector3(0, y, z + 0.17).sub(p), 0.006, 0.003, 5))), pm.rubber, v.surfaces[v.surfaces.length - 1].pivot).userData.detail = true;
  }
  // the fin's tip: a cap whose front carries on the fin's slope, widening aft round the warning antenna; on it the
  // anti-collision light's clear drum and a short whip
  skin(loftProfile({
    stations: mergeStations(stations(5.624, 5.83, 14), stations(5.83, 7.028, 18), [6.9, 6.95]),
    profile: (z) => {
      const k = Math.sqrt(Math.min(1, Math.max(0.004, (z - 5.624) / 0.35))), w = 0.037 * k + 0.029 * sstep(6.45, 6.95, z);
      const t = Math.min(3.238, 3.05 + (z - 5.624) * 0.91); // (its front edge, on the fin's slope)
      const b = 3.044 + 0.045 * sstep(6.9, 6.95, z);
      return [[0, b], [w, b + 0.001], [w, Math.max(3.047, t - 0.01)], [0, t]] as P2[];
    },
    sub: [1, 1, 2],
    capStart: true,
    capEnd: true,
  }));
  v.addNavLight(new THREE.Vector3(0, 3.26, 6.33), 'strobe', 0.03);
  skin(lathe([[0.001, -0.02], [0.085, -0.02], [0.08, 0], [0.06, 0.022], [0.001, 0.022]], 18).rotateX(-Math.PI / 2).scale(0.75, 1, 1.5).translate(0, 3.236, 6.33));
  // (a short glass drum under a flat metal lid)
  skin(lathe([[0.001, 0.064], [0.05, 0.064], [0.054, 0.068], [0.054, 0.074], [0.05, 0.078], [0.001, 0.078]], 18).rotateX(-Math.PI / 2).translate(0, 3.256, 6.33));
  v.addMesh(lathe([[0.049, 0], [0.049, 0.064]], 18).rotateX(-Math.PI / 2).translate(0, 3.256, 6.33), new THREE.MeshStandardMaterial({ color: 0xcfd6d8, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.8 }));
  v.addMesh(rod(new THREE.Vector3(0, 3.23, 6.5), new THREE.Vector3(0, 3.315, 6.565), 0.006, 0.004, 6), pm.rubber).userData.detail = true;
  // on the cap's square end, the four round covers of the warning receiver's aerials
  v.addMesh(join([-1, 1].flatMap((sx) => [3.128, 3.192].map((y) => lathe([[0.001, 0.008], [0.02, 0.006], [0.025, 0], [0.025, -0.004]], 14).translate(sx * 0.032, y, 7.028)))), new THREE.MeshStandardMaterial({ color: 0x6a7074, roughness: 0.6, metalness: 0.05 })).userData.detail = true;
  // the fin's root: a slab-sided housing with rounded shoulders growing out of the spine and carried aft over the nozzle to a
  // square end, its top half reaching further back than the bottom one. Behind its foot there is air under it
  const slab = (z0: number, z1: number, n: number, bottom: (z: number) => number) => loftProfile({
    stations: [...stations(z0, z1 - 0.016, n), z1 - 0.008, z1 - 0.002, z1], // (the last sliver keeps the square end's edge sharp)
    profile: (z) => {
      const k = sstep(z1 - 0.016, z1 + 0.004, z) * 0.012; // (its back edges are rounded off)
      const w = ROOT_W(z) - k, t = ROOT_TOP(z) - k, b = bottom(z) + k, r = Math.min(ROOT_R(z), (t - b) * 0.8), e = Math.min(w * 0.98, r), c = 0.018;
      return [[0, b], [w - c, b], [w, b + c], [w, t - r], [w - e * 0.134, t - r * 0.5], [w - e * 0.5, t - r * 0.134], [w - e, t], [0, t]] as P2[];
    },
    sub: [1, 1, 1, 2, 2, 2, 1],
    capStart: true,
    capEnd: true,
  });
  skin(slab(1.4, 5.17, 40, () => 0.5));
  skin(slab(5.0, 6.0, 12, (z) => 0.765 - sstep(5.17, 5.85, z) * 0.055));
  skin(slab(5.5, 6.085, 6, () => 0.945));
  // the tail light under the step, a short tube with a glass end
  skin(strip(lathe([[0.001, 5.96], [0.02, 5.96], [0.02, 6.05], [0.016, 6.055], [0.016, 6.06], [0.001, 6.06]], 14).translate(0, 0.905, 0)));
  v.addMesh(lathe([[0.015, 6.058], [0.015, 6.078], [0.009, 6.086], [0.001, 6.088]], 14).translate(0, 0.905, 0), new THREE.MeshStandardMaterial({ color: 0xcfd6d8, roughness: 0.2, metalness: 0.1 }));
  const vm = new THREE.Matrix4().makeRotationZ(-(Math.PI / 2 - (15 * Math.PI) / 180));
  vm.premultiply(new THREE.Matrix4().makeTranslation(0.415, -0.55, 0));
  const ventral = wing({ sections: VENTRAL, chordPts: 18, spanSub: 4, tip: 'round', thickPos: 0.45, matrix: vm });
  skin(ventral);
  skin(mirror(ventral));

  // --- the F110-GE-129 and its nozzle: the same engine as the F-15EX's, so the very same nozzle (nozzles.ts,
  // nozzleF15EX: built from the animated 3D model's, in metres). Its petals end where the F-16's did, 6.53 m back
  const nz = nozzleF15EX({ cx: 0, cy: 0.04, z0: 5.58, z1: 6.53, r0: 0.565, r1: 0.455, floor: 5.82 });
  const nzOut = v.addMesh(nz.outer, nz.mat);
  const nzIn = v.addMesh(nz.inner, pm.nozzleIn);
  nzIn.userData.detail = true;
  v.morphNozzle(nzOut, nzIn);
  v.nozzles.push({ pos: new THREE.Vector3(0, 0.04, 6.48), radius: 0.43, depth: 0.6, area: nz.area, swing: 0.5 });
  v.buildFlames(6.0);

  // the dark ring of heat-stained metal where the body ends and the nozzle begins
  v.addMesh(loftProfile({
    stations: stations(5.65, 5.802, 4),
    profile: (z) => BODY(z).map(([x, y]) => [x * 1.004, 0.035 + (y - 0.035) * 1.004] as P2),
    sub: BODY_SUB,
  }), new THREE.MeshStandardMaterial({ color: 0x44474a, roughness: 0.6, metalness: 0.3 }));

  // --- the split speedbrakes either side of the nozzle
  buildBrakes16(v, paint, new THREE.MeshStandardMaterial({ color: 0x8b9092, roughness: 0.6, metalness: 0.15 }));

  // --- the gun's port, antennas, probes, launchers, hook and the cockpit's fittings
  buildDetails16(v, place);
  v.addMesh(join([
    formationStrip(new THREE.Vector3(place.side(-4.6, -0.14), -0.14, -4.6), new THREE.Vector3(1, -0.45, 0).normalize(), new THREE.Vector3(0, 0, 1), 0.34, 0.03),
    formationStrip(new THREE.Vector3(-place.side(-4.6, -0.14), -0.14, -4.6), new THREE.Vector3(-1, -0.45, 0).normalize(), new THREE.Vector3(0, 0, 1), 0.34, 0.03),
    formationStrip(new THREE.Vector3(0.75, -0.05, 2.8), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), 0.45, 0.035),
    formationStrip(new THREE.Vector3(-0.75, -0.05, 2.8), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), 0.45, 0.035),
  ]), pm.formation, v.body, false);
  // the position lights: the lens is a coloured length of the intake's teardrop blister, so it has the blister's shape
  for (const sx of [-1, 1]) {
    v.addNavLight(new THREE.Vector3(sx * (place.side(LIGHT_Z, -0.43) - 0.002), -0.43, LIGHT_Z), sx < 0 ? 'red' : 'green', 0.04);
    (v.body.children[v.body.children.length - 1] as THREE.Mesh).geometry = lathe([[0.02, -0.14], [0.0305, -0.135], [0.0365, -0.1], [0.04, -0.05], [0.0405, 0], [0.03, 0.004]], 18).scale(1.6, 1, 1);
  }
  v.addNavLight(new THREE.Vector3(0, -0.835, 0.8), 'strobe');
  // --- landing gear: the nose leg just behind the intake's lip folds aft, its wheel turning to lie flat under the
  // duct; the mains stand out from hinges near the belly's middle and fold forward and in, tipping over on their way into the bays side by side
  buildGearSet(v, {
    nose: { top: new THREE.Vector3(0, -0.915, -2.5), axle: new THREE.Vector3(0, -SPECS.F16C.gear.height + 0.23, -2.64), r: 0.23, w: 0.15, twin: false, retract: 'aft', doors: false, twist: 90 },
    mains: { top: new THREE.Vector3(0.081, -0.714, 1.344), axle: new THREE.Vector3(1.18, -SPECS.F16C.gear.height + 0.352, 1.34), r: 0.352, w: 0.22, retract: 'forward', outboard: 0.03, doors: false },
    strutColor: '#9a9e9d',
    doorColor: '#767b7f',
  });
  wheels16(v);
  buildGear16(v, paint, team === 'blue' ? '416' : '216');
}
