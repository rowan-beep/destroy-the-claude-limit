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
import { P2, loftProfile, keyedProfile, stations, mergeStations, wing, WingStation, finMatrix, both, mirror, join, stamp, lathe, rrect, Livery, skinMaterial, line, rivets, weather, prng, roundel, LINE, LINE_LIGHT, sstep, resample, curve } from './kit';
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
}

/**
 * Cross-section (right half, bottom centre to top centre): a flat belly to a rounded edge, the lower
 * wall leaning out to the chine, the upper side rounding in over the shoulder to a broad crown. The
 * F-35's body is smoother than the Raptor's: the chine is a soft edge, not a knife.
 */
function sec(k: Sec): P2[] {
  return [
    [0, k.yb],
    [k.xb * 0.55, k.yb],
    [k.xb, k.yb + 0.012],
    [k.xs, k.ys],
    [k.xc - 0.01, k.yc - 0.03],
    [k.xc, k.yc],
    [k.xc - 0.025, k.yc + 0.03],
    [k.xsh, k.ysh],
    [k.xsp, k.ysp],
    [k.xsp * 0.62, k.ysp + k.hump * 0.75],
    [k.xsp * 0.3, k.ysp + k.hump * 0.95],
    [0, k.ysp + k.hump],
  ];
}

const S = (yb: number, xb: number, xs: number, ys: number, xc: number, yc: number, xsh: number, ysh: number, xsp: number, ysp: number, hump: number): P2[] =>
  sec({ yb, xb, xs, ys, xc, yc, xsh, ysh, xsp, ysp, hump });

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
  { z: -7.4, pts: S(-0.32, 0.06, 0.2, -0.24, 0.27, -0.04, 0.2, 0.1, 0.09, 0.19, 0.02) },
  { z: -6.8, pts: S(-0.52, 0.14, 0.36, -0.4, 0.45, -0.07, 0.34, 0.22, 0.17, 0.36, 0.04) },
  { z: -6.2, pts: S(-0.62, 0.16, 0.44, -0.47, 0.56, -0.08, 0.38, 0.3, 0.2, 0.46, 0.05) },
  { z: -5.5, pts: S(-0.6, 0.22, 0.54, -0.48, 0.68, -0.06, 0.5, 0.38, 0.4, 0.54, 0.04) },
  { z: -4.7, pts: S(-0.64, 0.28, 0.64, -0.52, 0.8, -0.04, 0.62, 0.45, 0.52, 0.6, 0.03) },
  // inside the intakes: the body wall between the ducts
  { z: -3.9, pts: S(-0.7, 0.36, 0.76, -0.58, 0.88, -0.02, 0.78, 0.5, 0.58, 0.63, 0.04) },
  { z: -3.1, pts: S(-0.77, 0.46, 0.86, -0.62, 0.92, 0.0, 0.9, 0.58, 0.62, 0.7, 0.15) },
  // from here back the body has its full width: the intake skins have run into it
  { z: -2.4, pts: S(-0.8, 1.0, 1.42, -0.55, 1.6, 0.2, 1.05, 0.6, 0.5, 0.95, 0.23) },
  { z: -1.0, pts: S(-0.8, 1.0, 1.28, -0.5, 1.55, 0.2, 1.0, 0.57, 0.46, 0.87, 0.18) },
  { z: 0.6, pts: S(-0.8, 1.0, 1.24, -0.5, 1.52, 0.2, 0.98, 0.56, 0.45, 0.86, 0.15) },
  { z: 2.0, pts: S(-0.8, 0.98, 1.18, -0.5, 1.47, 0.19, 0.93, 0.54, 0.43, 0.84, 0.14) },
  // the belly stays the bays' full width to their aft end (so the doors lie flush), then pulls in
  { z: 3.05, pts: S(-0.79, 0.98, 1.1, -0.47, 1.38, 0.18, 0.84, 0.46, 0.4, 0.8, 0.135) },
  { z: 3.6, pts: S(-0.78, 0.86, 0.96, -0.42, 1.3, 0.18, 0.78, 0.44, 0.38, 0.78, 0.12) },
  { z: 4.4, pts: S(-0.72, 0.55, 0.7, -0.3, 1.18, 0.17, 0.68, 0.42, 0.34, 0.7, 0.08) },
  { z: 5.0, pts: S(-0.6, 0.3, 0.6, -0.22, 0.98, 0.16, 0.6, 0.42, 0.28, 0.66, 0.05) },
  // the engine shroud: rounding into the nozzle's circle (centre y 0.12, radius 0.56)
  { z: BODY_END, pts: S(-0.46, 0.1, 0.42, -0.32, 0.6, 0.12, 0.44, 0.52, 0.16, 0.66, 0.02) },
]);
const BODY_SUB = [3, 2, 2, 2, 1, 1, 2, 3, 3, 3, 3];

/** where the intake skins end and run into the body (the body's own section there, outer part) */
const INTAKE_END_Z = -2.4;
const INTAKE_X = 0.9;
const INTAKE_END: P2[] = (() => {
  const q = BODY(INTAKE_END_Z);
  const xi = INTAKE_X;
  const yb = q[0][1];
  const t = (q[7][0] - xi) / Math.max(1e-6, q[7][0] - q[8][0]);
  const top: P2 = [xi, q[7][1] + (q[8][1] - q[7][1]) * t];
  return resample([[xi, yb], q[2], q[3], q[4], q[5], q[6], q[7], top], 144);
})();

// the canopy: 3 m of glass from z -6.25 to -3.25, 1.1 m wide, its top 1.32 m up, the sills at 0.5-0.66 m.
// Angular, off the side and top photos: a straight windscreen rising 0.68 m over its first 1.15 m, a
// near-flat top, a short straight fall at the back; from above pointed at both ends with long straight
// sides; the section a pointed arch (exponent 1.7) rather than a round bubble. Behind the glass a short
// fairing runs into the high spine.
const CANOPY: Section[] = [
  { z: -6.25, w: 0.04, top: 0.02, bot: 0.02, y: 0.5, n: 1.8 },
  { z: -5.85, w: 0.26, top: 0.24, bot: 0.03, y: 0.53, n: 1.7 },
  { z: -5.45, w: 0.42, top: 0.47, bot: 0.03, y: 0.56, n: 1.7 },
  { z: -5.1, w: 0.53, top: 0.68, bot: 0.03, y: 0.59, n: 1.7 },
  { z: -4.4, w: 0.55, top: 0.7, bot: 0.03, y: 0.62, n: 1.7 },
  { z: -3.75, w: 0.52, top: 0.66, bot: 0.03, y: 0.64, n: 1.7 },
  { z: -3.4, w: 0.36, top: 0.57, bot: 0.03, y: 0.66, n: 1.7 },
  { z: -3.0, w: 0.2, top: 0.5, bot: 0.03, y: 0.68, n: 1.8 },
  { z: -2.55, w: 0.06, top: 0.44, bot: 0.03, y: 0.7, n: 2 },
];
/** the one frame bow: ahead of the pilot's head (in the side photo it stands in front of the helmet) */
const CANOPY_BOW = -5.0;
const CANOPY_FADE: [number, number] = [-3.0, -2.6];

// the wing off the top view: 34 deg leading edge through the tip at (5.32, 2.19); the trailing edge swept
// forward 11 deg from (1.85, 4.28) to the tip at 3.6 (a 1.4 m tip chord); a leading-edge extension from
// the kink at x 2.45 inboard, sweeping in at 50 deg to the body
const wle = (x: number) => -1.398 + x * 0.6745;
const wte = (x: number) => 4.643 - x * 0.196;
const wingY = (x: number) => 0.18 - Math.max(0, x - 1.55) * 0.005;
const WING: WingStation[] = [
  { x: 1.25, le: -0.85, te: wte(1.25), y: wingY(1.25), t: 0.05 },
  { x: 2.45, le: wle(2.45), te: wte(2.45), y: wingY(2.45), t: 0.048 },
  { x: 5.32, le: wle(5.32), te: wte(5.32), y: wingY(5.32), t: 0.036 },
];
// the all-moving tailplanes off the top view: tip at 3.36 m out, a 1.44 m tip chord, 34 deg leading edge,
// the root trailing edge the last thing on the jet (z 7.63)
const STAB: WingStation[] = [
  { x: 1.05, le: 4.25, te: 7.64, y: 0.18, t: 0.04 },
  { x: 1.45, le: 4.48, te: 7.6, y: 0.18, t: 0.038 },
  { x: 3.36, le: 5.79, te: 7.23, y: 0.16, t: 0.03 },
];
const STAB_PIVOT = 5.8;
// the fins off the two-view drawing: root 3.38..5.69 on the booms at +-1.5 m (0.27 m up), the tip
// 5.54..6.87 2.37 m up the 17.5 deg cant, 2.55 m above the body datum (4.4 m above the ground)
const FIN: WingStation[] = [
  { x: 0, le: 3.38, te: 5.69, t: 0.045 },
  { x: 2.37, le: 5.54, te: 6.87, t: 0.03 },
];
const RUDDER = { h0: 0.15, h1: 2.1, hinge: (h: number) => 5.27 + 0.486 * h };
const FIN_ROOT = { x: 1.5, y: 0.27, cant: 17.5 };

// --- weapons bays: two side by side under the belly, each with an inner door hinged at the keel and
// an outer door hinged at its outer edge (both swing down to hang beside the stores)
const BAY: P2 = [-0.9, 3.1];
const BAY_KEEL = 0.08;
const BAY_MID = 0.52;
const BAY_OUT = 0.98;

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
  weather(gt, L.top.width, L.top.height, rnd, 0.55, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 0.8, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.5, [1, 0.1]);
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

  // --- the diverterless intakes: tall mouths (1 m high, 0.75 m wide) beside the forebody, their lips swept
  // and raked so the top outer corner is foremost (head-on, the outer lip leans out at the bottom; the
  // top lip rises outward); a bump on the body wall ahead of each mouth spills the slow air
  const mouth = (z: number): P2[] => {
    const u = sstep(-3.5, -2.7, z);
    const ib: P2 = [INTAKE_X + 0.04, -0.77 + 0.02 * u];
    const ob: P2 = [1.42 - 0.02 * u, -0.79 + 0.06 * u];
    const ot: P2 = [1.48 + 0.06 * u, 0.22];
    const it: P2 = [INTAKE_X, 0.24 - 0.02 * u];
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
    outer: stations(-3.5, -2.36, 26, 0.3, 0),
    lip: 0.04,
    depth: 1.3,
    n: 72,
    rake: (x, y) => 0.35 * (0.22 - y) + 0.5 * (1.5 - x),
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
    d.translate(1.24 * sx, -0.24, -3.5 + 1.3 - 0.02);
    v.addMesh(d, blind);
  }
  // the DSI bump: a gentle swelling on the body wall, highest just ahead of the mouth's inner lip,
  // feathering out forward and into the duct
  const bump = loftProfile({
    stations: stations(-4.5, -3.0, 22),
    profile: (z) => {
      const u = (z + 4.5) / 1.5;
      const h = 0.075 * Math.sin(Math.PI * Math.min(1, 0.04 + u * 0.66)) ** 1.8 + 0.002;
      const hh = 0.3 * Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.62)) ** 0.8 + 0.01;
      const x0 = BODY(z)[4][0] - 0.06;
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
    fair.translate(0, -0.56 * 0.45, 0);
    skin(fair);
    const win = new THREE.CylinderGeometry(0.08, 0.12, 0.15, 7, 1);
    win.rotateX(Math.PI / 2);
    win.scale(1, 0.6, 1);
    win.translate(0, -0.6, -6.48);
    v.addMesh(win, pm.lens);
  }
  // the DAS windows: small dark windows round the jet (two under the nose, one each side ahead of the
  // canopy, one on the spine behind it, one underneath aft)
  {
    const das: [THREE.Vector3, THREE.Vector3][] = [
      [new THREE.Vector3(0.3, -0.49, -6.3), new THREE.Vector3(0.45, -1, 0)],
      [new THREE.Vector3(-0.3, -0.49, -6.3), new THREE.Vector3(-0.45, -1, 0)],
      [new THREE.Vector3(0.575, 0.2, -5.6), new THREE.Vector3(1, 0.4, 0)],
      [new THREE.Vector3(-0.575, 0.2, -5.6), new THREE.Vector3(-1, 0.4, 0)],
      [new THREE.Vector3(0, 1.19, -2.0), new THREE.Vector3(0, 1, 0)],
      [new THREE.Vector3(0, -0.8, 2.6), new THREE.Vector3(0, -1, 0)],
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
    { chordPts: 34, thickPos: 0.42 },
  );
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
  const boom = loftProfile({
    stations: stations(3.2, 6.1, 24),
    profile: (z) => {
      const u = sstep(3.2, 4.4, z);
      const e = sstep(5.3, 6.1, z);
      const hw = (0.5 * u + 0.03) * (1 - 0.62 * e);
      const hh = (0.12 - 0.04 * (1 - u)) * (1 - 0.3 * e) + 0.015;
      return rrect(1.1 - 0.08 * e, 0.16 - 0.04 * (1 - u), hw, hh, Math.min(hw, hh) * 0.55, 3);
    },
    sub: 1,
    full: true,
    capStart: true,
    capEnd: true,
  });
  skin(both(boom));
  // the stingers: separate rounded pods running on behind the nozzle under the tailplanes, clear of the
  // exhaust; U-shaped from behind (the player's rear photo), flat on top where the tailplane sits on
  // them, the bottom rising to the tail (the two-view drawing's side view: -0.16 m at z 6.25, 0 at 6.75)
  const stingBot = curve([[5.4, -0.04], [5.9, -0.17], [6.25, -0.16], [6.5, -0.08], [6.75, 0.0], [7.0, 0.06], [7.35, 0.13]]);
  const stingHalf = curve([[5.4, 0.2], [6.0, 0.21], [6.6, 0.17], [7.1, 0.1], [7.35, 0.03]]);
  const sting = loftProfile({
    stations: stations(5.4, 7.35, 22),
    profile: (z) => {
      const w = stingHalf(z), top = 0.25, bot = stingBot(z), hh = (top - bot) / 2, yc = (top + bot) / 2;
      const cx = 1.03 - 0.06 * sstep(6.0, 7.35, z);
      const pts: P2[] = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const c = Math.cos(a), sn = Math.sin(a);
        const e = sn < 0 ? 2 / 2.3 : 2 / 5;
        pts.push([cx + w * Math.sign(c) * Math.pow(Math.abs(c), e), yc + hh * Math.sign(sn) * Math.pow(Math.abs(sn), e)]);
      }
      return pts;
    },
    sub: 1,
    full: true,
    capStart: true,
    capEnd: true,
  });
  skin(both(sting));

  // --- the keel fairing behind the bays: a separate rounded pod hanging under the belly on the centreline
  // (the arresting hook's housing), U-shaped from behind, 0.84 m wide and 0.24 m below the belly at its
  // deepest; its front a long gentle ramp out of the belly from the bays' aft end, its tail fading up into
  // the lower body (the two-view drawing's side view: about -1.0 m at z 3.75-4.0)
  const keelBottom = curve([[2.9, -0.77], [3.2, -0.8], [3.45, -0.87], [3.7, -0.95], [3.95, -1.01], [4.2, -0.99], [4.5, -0.88], [4.85, -0.7]]);
  const keelHalf = curve([[2.9, 0.26], [3.4, 0.36], [3.9, 0.42], [4.4, 0.36], [4.85, 0.2]]);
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
    v.addSurface(g, paint, new THREE.Vector3(1.25 * side, 0.18, STAB_PIVOT), new THREE.Vector3(1, 0, 0), 'stab', side, 25);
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
  const nz = nozzleF135({ cx: 0, cy: 0.12, z0: BODY_END - 0.02, z1: 6.15, r0: 0.56, r1: 0.5, floor: BODY_END + 0.1 });
  const nzOut = v.addMesh(nz.outer, nz.mat);
  const nzIn = v.addMesh(nz.inner, pm.nozzleIn);
  nzIn.userData.detail = true;
  v.morphNozzle(nzOut, nzIn);
  v.nozzles.push({ pos: new THREE.Vector3(0, 0.12, 6.11), radius: 0.45, depth: 0.7, area: nz.area });
  v.buildFlames(6.5);

  // --- the GAU-22/A in the left shoulder over the intake: a long low blister, the muzzle behind a
  // flush door at its front (shut until it fires)
  {
    const gun = lathe([[0.004, -3.0], [0.06, -2.85], [0.09, -2.45], [0.09, -1.2], [0.05, -0.7], [0.004, -0.5]], 10, 0, 0);
    gun.scale(1.4, 0.55, 1);
    gun.translate(-1.12, 0.62, 0);
    skin(gun);
    const door = new THREE.PlaneGeometry(0.12, 0.05);
    door.rotateY(Math.PI);
    door.translate(-1.12, 0.64, -2.93);
    v.addMesh(door, pm.darkMetal);
  }

  // --- antennas, formation strips, lights (the F-35 has no pitot boom: its air data are flush ports)
  v.addMesh(join([
    blade(new THREE.Vector3(0, -0.74, -3.6), 0.1, 0.2, new THREE.Vector3(0, -1, 0)),
    blade(new THREE.Vector3(0, -1.0, 4.0), 0.09, 0.18, new THREE.Vector3(0, -1, 0)),
  ]), pm.antenna);
  v.addMesh(join([
    formationStrip(new THREE.Vector3(0.84, 0.12, -5.1), new THREE.Vector3(1, 0.4, 0), new THREE.Vector3(0, 0, 1), 0.42, 0.032),
    formationStrip(new THREE.Vector3(-0.84, 0.12, -5.1), new THREE.Vector3(-1, 0.4, 0), new THREE.Vector3(0, 0, 1), 0.42, 0.032),
    formationStrip(new THREE.Vector3(1.42, -0.1, 1.2), new THREE.Vector3(1, -0.33, 0), new THREE.Vector3(0, 0, 1), 0.5, 0.032),
    formationStrip(new THREE.Vector3(-1.42, -0.1, 1.2), new THREE.Vector3(-1, -0.33, 0), new THREE.Vector3(0, 0, 1), 0.5, 0.032),
  ]), pm.formation, v.body, false);
  v.addNavLight(new THREE.Vector3(-5.3, wingY(5.3), 2.9), 'red');
  v.addNavLight(new THREE.Vector3(5.3, wingY(5.3), 2.9), 'green');
  v.addNavLight(new THREE.Vector3(0, -0.81, 0.6), 'strobe');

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
    const belly = (z: number) => BODY(z)[0][1];
    const edgeAt = (a: number, b: number) => (z: number): [P2, P2] => [[a * sx, belly(z)], [b * sx, belly(z)]];
    const zm = (BAY[0] + BAY[1]) / 2;
    const ym = belly(zm);
    const axis = new THREE.Vector3(0, 0, 1);
    const down = new THREE.Vector3(0, -1, 0);
    // inner door: hinged at the keel
    const inner = stamp(skinPanel(BAY[0], BAY[1], edgeAt(BAY_KEEL, BAY_MID), 0.006, 0.022));
    const hi = new THREE.Vector3(BAY_KEEL * sx, ym, zm);
    v.addBayDoor(inner, paint, hi, axis.clone().multiplyScalar(swingSign(new THREE.Vector3(BAY_MID * sx, ym, zm), hi, axis, down, 30)), bay, 95);
    // outer door: hinged at its outer edge
    const outer = stamp(skinPanel(BAY[0], BAY[1], edgeAt(BAY_MID, BAY_OUT), 0.006, 0.022));
    const ho = new THREE.Vector3(BAY_OUT * sx, ym, zm);
    v.addBayDoor(outer, paint, ho, axis.clone().multiplyScalar(swingSign(new THREE.Vector3(BAY_MID * sx, ym, zm), ho, axis, down, 30)), bay, 95);
    v.addBayCavity(skinPanel(BAY[0], BAY[1], edgeAt(BAY_KEEL, BAY_OUT), 0.002, 0, 18, ribs), cavity, bay);
  }
}

// (kept for the shape tests: the body's section at z, the wing's edges)
export const F35A_SHAPE = { body: BODY, wle, wte, wingY, NOSE_Z, BODY_END, BAY, BAY_KEEL, BAY_OUT, WING, STAB, FIN, FIN_ROOT, CANOPY };
