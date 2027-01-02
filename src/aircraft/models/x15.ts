// North American X-15: 15.3 m long, 6.8 m span, 4.0 m tall.
// A long round fuselage with the propellant tanks inside it, and a deep
// fairing (the "side tunnels") along each side carrying the plumbing and
// wiring; a small canopy faired into the top; short trapezoid wings; wedge-
// shaped upper and lower fins (thick, blunt trailing edges that work at
// Mach 6); all-moving tailplanes with strong anhedral; the "ball nose" air-
// data sensor at the tip; and the XLR99 rocket's bell nozzle in the blunt
// base. Black Inconel X skin, a NASA yellow band on the fin, U.S. AIR FORCE
// along the side.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import type { Section } from './builder';
import { P2, loftProfile, keyedProfile, stations, mergeStations, wing, WingStation, finMatrix, both, mirror, join, stamp, Livery, skinMaterial, line, rivets, weather, prng, LINE, LINE_LIGHT, curve } from './kit';
import { partMaterials, blade, probe } from './parts';
import { nozzleX15 } from './nozzles';
import { buildGearSet, wingPanels, sectionsFromProfile } from './common';
import { PLUMES } from './plume';
import { hood, hoodTrim, hoodX, buildSkids } from './x15Parts';

/**
 * Fuselage cross-section, right half, 16 points from the bottom centre round to
 * the top centre: a round body of radius R, and on each side the big "side
 * tunnel" fairing (flat-sided, a box with rounded corners, from just below the
 * middle to a little above it) standing out w beyond the body. Where w is 0 the
 * points lie on the plain circle; the fairing grows out of it as w rises.
 */
const TUNNEL_FULL = 0.34;
function tunnelled(R: number, w: number): P2[] {
  const f = Math.min(1, w / TUNNEL_FULL);
  // [angle on the circle from the bottom (deg), fairing point (x, y) in units of R / w]
  const pts: [number, number, number, number][] = [
    // angle, fairing x (in R, plus in w), fairing y (in R)
    [0, 0, 0, -1],
    [24, 0.4, 0, -0.92],
    [44, 0.69, 0, -0.73],
    [54, 0.8, 0.05, -0.63],
    [62, 1.0, 0.55, -0.6],
    [72, 1.0, 0.92, -0.53],
    [84, 1.0, 1.0, -0.36],
    [98, 1.0, 1.0, 0.06],
    [108, 1.0, 0.92, 0.23],
    [116, 1.0, 0.55, 0.3],
    [124, 0.9, 0.04, 0.33],
    [134, 0.8, 0, 0.58],
    [148, 0.6, 0, 0.8],
    [162, 0.32, 0, 0.95],
    [172, 0.14, 0, 0.99],
    [180, 0, 0, 1],
  ];
  return pts.map(([ang, bx, bxw, by]) => {
    const a = (ang * Math.PI) / 180;
    const cxp = Math.sin(a) * R, cyp = -Math.cos(a) * R;
    const fx = bx * R + bxw * w, fy = by * R;
    return [cxp + (fx - cxp) * f, cyp + (fy - cyp) * f] as P2;
  });
}

// z, body radius, side tunnel width: a long ogive nose ending in the ball, the
// tunnels growing out just behind the cockpit and running right to the base
// (sized off the three-view: the body is 1.46 m across, 2.4 m over the
// tunnels, and 15.45 m from the ball to the blunt base)
const BODY_KEYS: [number, number, number][] = [
  [-7.42, 0.105, 0],
  [-7.2, 0.25, 0],
  [-6.8, 0.37, 0],
  [-6.2, 0.48, 0],
  [-5.5, 0.57, 0],
  [-4.8, 0.64, 0.0],
  [-4.1, 0.68, 0.12],
  [-3.3, 0.7, 0.35],
  [-2.2, 0.72, 0.45],
  [0.5, 0.73, 0.47],
  [4.0, 0.73, 0.47],
  [5.6, 0.72, 0.46],
  [6.6, 0.7, 0.44],
  [7.85, 0.67, 0.42],
];
const BODY = keyedProfile(BODY_KEYS.map(([z, R, w]) => ({ z, pts: tunnelled(R, w) })));
const BODY_SUB = [3, 3, 2, 1, 2, 1, 3, 1, 2, 1, 2, 2, 2, 2, 1];
const TAIL_Z = 7.85;
/** the XLR99's bell: throat (z0, r0) about a metre inside the base, exit (z1, r1) just proud of it, the chamber's end (floor) */
const X15_BELL = { z0: TAIL_Z - 1.0, r0: 0.13, z1: TAIL_Z + 0.035, r1: 0.455, floor: TAIL_Z - 1.3 };
/** the silver base plate's outer radius, round the bell */
const X15_PLATE = 0.6;

// the room under the canopy, for the cockpit's own parts (the hood itself: x15Parts.ts)
const CANOPY: Section[] = [
  { z: -6.1, w: 0.03, top: 0.02, bot: 0.02, y: 0.45, n: 2 },
  { z: -5.75, w: 0.22, top: 0.16, bot: 0.03, y: 0.5, n: 2.4 },
  { z: -5.35, w: 0.29, top: 0.32, bot: 0.03, y: 0.53, n: 2.8 },
  { z: -4.9, w: 0.31, top: 0.48, bot: 0.03, y: 0.55, n: 3 },
  { z: -4.4, w: 0.31, top: 0.48, bot: 0.03, y: 0.56, n: 3 },
  { z: -3.8, w: 0.29, top: 0.42, bot: 0.03, y: 0.58, n: 2.8 },
  { z: -3.0, w: 0.26, top: 0.34, bot: 0.03, y: 0.62, n: 2.6 },
  { z: -2.0, w: 0.22, top: 0.24, bot: 0.03, y: 0.66, n: 2.4 },
  { z: -1.0, w: 0.2, top: 0.2, bot: 0.03, y: 0.68, n: 2.2 },
];
// the fairing runs on as a spine that sinks into the body's round back
const SPINE_TOP = curve([[-1.0, 0.88], [0.8, 0.83], [2.2, 0.765], [3.4, 0.7]]);
const PILOT_EYE = new THREE.Vector3(0, 0.78, -4.9);

// short, thin trapezoid wing on the lower edge of the side tunnels: 37 degrees
// of leading-edge sweep (25.6 at the quarter chord), the trailing edge swept
// 18 degrees forward, taper 0.2, the root 3.1 m long at the tunnel's edge
const WING: WingStation[] = [
  { x: 0.9, le: 0.26, te: 3.77, y: -0.2, t: 0.05 },
  { x: 1.15, le: 0.45, te: 3.7, y: -0.2, t: 0.048 },
  { x: 3.41, le: 2.15, te: 3.1, y: -0.2, t: 0.03 },
];
const wingTe = (x: number): number => {
  for (let i = 0; i < WING.length - 1; i++) {
    const a = WING[i], b = WING[i + 1];
    if (x <= b.x) return a.te + ((b.te - a.te) * (x - a.x)) / (b.x - a.x);
  }
  return WING[WING.length - 1].te;
};

// all-moving tailplanes, 15 degrees of anhedral; in their own frame x = span from the root
const STAB: WingStation[] = [
  { x: 0, le: 4.5, te: 7.3, t: 0.055 },
  { x: 0.3, le: 4.8, te: 7.32, t: 0.05 },
  { x: 1.95, le: 6.45, te: 7.42, t: 0.035 },
];
// they pivot from the sides of the tunnels
const STAB_ROOT = new THREE.Vector3(0.88, -0.1, 0);
const STAB_PIVOT_Z = 6.1;

// wedge fins: thick at the trailing edge (in their own frame x = height), the
// leading edges swept about 25 degrees, the trailing edges 0.6 m ahead of the base: measured on "X-15 ship 3 on lakebed at Edwards
// Air Force Base" (Wikimedia Commons). (They used to run on to the base, and with it into the rocket's bell.)
const FIN_TE = 7.2;
const UPPER_FIN: WingStation[] = [
  // (the roots carry on into the body, so the wedges sit on the round fuselage without a gap)
  { x: -0.12, le: 3.94, te: FIN_TE, t: 0.11 },
  { x: 0, le: 4.0, te: FIN_TE, t: 0.11 },
  { x: 0.5, le: 4.22, te: FIN_TE, t: 0.1 },
  { x: 1.75, le: 4.76, te: FIN_TE - 0.04, t: 0.085 },
];
/** the part that stays on for the landing: the rest was dropped on the way down, or left off for the whole flight */
const LOWER_FIN: WingStation[] = [
  { x: -0.12, le: 4.05, te: FIN_TE + 0.15, t: 0.1 },
  { x: 0, le: 4.1, te: FIN_TE + 0.15, t: 0.1 },
  { x: 0.3, le: 4.24, te: FIN_TE + 0.15, t: 0.095 },
  { x: 0.57, le: 4.37, te: FIN_TE + 0.15, t: 0.09 },
];

const YELLOW = 'rgba(240,196,25,0.97)';
const WHITE = 'rgba(232,232,228,0.92)';

function livery(): Livery {
  const L = new Livery({ half: 3.6, z0: -7.8, len: 15.8, y0: -2.0, height: 4.4 });
  const { gt, gb, gs } = L;
  const rnd = prng(15);
  const T = (x: number, z: number) => L.T(x, z);
  const B = (x: number, z: number) => L.B(x, z);
  const S = (z: number, y: number) => L.S(z, y);
  const pt = L.pt, ps = L.ps;
  // Inconel X: dark, slightly blotchy from the heat of every flight
  for (let i = 0; i < 40; i++) {
    const x = (rnd() - 0.5) * 6, z = -7 + rnd() * 14.5;
    gt.fillStyle = `rgba(${40 + rnd() * 14},${40 + rnd() * 12},${40 + rnd() * 12},${0.05 + rnd() * 0.06})`;
    gt.fillRect(...T(x, z), (0.3 + rnd() * 0.8) * pt, (0.3 + rnd() * 0.9) * pt);
  }
  // --- panel lines -----------------------------------------------------------------------
  for (const z of [-6.4, -5.9, -3.2, -1.5, 0.6, 2.6, 4.4, 6.0, 7.0]) {
    line(gt, [T(-0.9, z), T(0.9, z)], 1.1, LINE_LIGHT);
    line(gb, [B(-0.9, z), B(0.9, z)], 1.0, LINE_LIGHT);
    line(gs, [S(z, -0.62), S(z, 0.62)], 1.2, LINE);
  }
  // the side tunnel's edges
  line(gs, [S(-3.3, 0.21), S(7.7, 0.21)], 1.2, LINE);
  line(gs, [S(-3.3, -0.4), S(7.7, -0.4)], 1.2, LINE);
  line(gt, [T(0, -5.9), T(0, 7.7)], 0.9, LINE_LIGHT);
  for (const sx of [-1, 1]) {
    const W = (x: number, z: number) => T(x * sx, z);
    const Wb = (x: number, z: number) => B(x * sx, z);
    for (const [g, M] of [[gt, W], [gb, Wb]] as const) {
      line(g, [M(1.2, 3.05), M(2.2, 2.9)], 1.2, LINE); // flap hinge
      rivets(g, M(1.3, 0.8), M(3.0, 2.2), 7, 0.6);
    }
  }
  weather(gt, L.top.width, L.top.height, rnd, 0.25, [0, 1]);
  weather(gb, L.bot.width, L.bot.height, rnd, 0.25, [0, 1]);
  weather(gs, L.side.width, L.side.height, rnd, 0.25, [1, 0.1]);
  L.copySides();
  // --- markings ----------------------------------------------------------------------------
  // USAF on the upper left wing, star on the upper right; U.S. AIR FORCE down the side
  {
    gt.save();
    gt.translate(...T(-2.1, 2.2));
    gt.rotate(Math.PI);
    gt.fillStyle = WHITE;
    gt.font = `bold ${Math.round(0.42 * pt)}px "Arial Narrow", Arial, sans-serif`;
    gt.textAlign = 'center';
    gt.textBaseline = 'middle';
    gt.fillText('USAF', 0, 0);
    gt.restore();
    usInsignia(gt, ...T(2.15, 2.25), 0.34 * pt);
    usInsignia(gb, ...B(-2.15, 2.25), 0.34 * L.pb);
    gb.save();
    gb.translate(...B(2.1, 2.2));
    gb.fillStyle = WHITE;
    gb.font = `bold ${Math.round(0.42 * L.pb)}px "Arial Narrow", Arial, sans-serif`;
    gb.textAlign = 'center';
    gb.textBaseline = 'middle';
    gb.fillText('USAF', 0, 0);
    gb.restore();
  }
  L.sideText('U.S. AIR FORCE', -1.2, -0.06, 0.3 * ps, WHITE);
  L.sideDraw(3.6, 0.0, (g, x, y) => usInsignia(g, x, y, 0.2 * ps));
  // the NASA band across the upper fin, the tail number under it
  L.sideDraw(5.95, 1.85, (g, x, y) => {
    g.fillStyle = YELLOW;
    g.fillRect(x - 1.25 * ps, y - 0.24 * ps, 2.5 * ps, 0.48 * ps);
    g.fillStyle = 'rgba(20,20,22,0.95)';
    g.font = `bold ${Math.round(0.34 * ps)}px Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('NASA', x + 0.15 * ps, y + 0.02 * ps);
  });
  L.sideText('66672', 6.0, 1.3, 0.22 * ps, WHITE);
  L.sideText('X-15', -6.0, -0.05, 0.12 * ps, 'rgba(232,232,228,0.6)');
  // the cockpit: rescue and the pilot's name block
  L.sideText('RESCUE', -5.4, 0.42, 0.07 * ps, 'rgba(230,180,40,0.85)');
  return L;
}

/** US star and bars (white star in a blue disc, white bars with a red stripe). */
function usInsignia(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.save();
  g.fillStyle = 'rgba(226,226,222,0.92)';
  g.fillRect(x - r * 2.0, y - r * 0.32, r * 4.0, r * 0.64);
  g.fillStyle = 'rgba(190,40,34,0.92)';
  g.fillRect(x - r * 1.95, y - r * 0.1, r * 3.9, r * 0.2);
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = 'rgba(32,46,96,0.95)';
  g.fill();
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r * 0.92 : r * 0.36;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fillStyle = 'rgba(240,240,236,0.97)';
  g.fill();
  g.restore();
}

let liveryCache: Livery | null = null;

export function buildX15(v: AirframeVisual): void {
  const pm = partMaterials();
  liveryCache ??= livery();
  // Inconel X: near-black nickel steel with a dull metallic sheen
  const paint = skinMaterial({ top: new THREE.Color('#1a1b1e'), bottom: new THREE.Color('#1d1e21'), livery: liveryCache, roughness: 0.5, metalness: 0.16 });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);

  // --- fuselage with its side tunnels ----------------------------------------------------------
  const zs = mergeStations(stations(-7.55, -4.0, 36, 0.6, 0), stations(-4.0, 5.6, 50), stations(5.6, TAIL_Z, 14, 0, 0));
  skin(loftProfile({ stations: zs, profile: BODY, sub: BODY_SUB }));
  v.fuselageSections = sectionsFromProfile(BODY, -7.4, TAIL_Z - 0.05, 30);
  // the blunt base around the rocket, closing the whole tail (tunnels and all), open in the middle
  // where the rocket's bell runs in (nozzles.ts lays the silver base plate and the bell in it)
  {
    const rimIdx = loftProfile({ stations: [TAIL_Z - 0.004, TAIL_Z], profile: BODY, sub: BODY_SUB });
    // the cap's edge is the rim's own last ring (the whole loop, both sides: BODY() is only the right
    // half), so the two meet with no gap
    const rp = rimIdx.attributes.position;
    const n = rp.count / 2;
    const loop: THREE.Vector2[] = [];
    for (let j = n; j < 2 * n; j++) {
      const q = new THREE.Vector2(rp.getX(j), rp.getY(j));
      if (!loop.length || q.distanceTo(loop[loop.length - 1]) > 1e-5) loop.push(q);
    }
    if (loop.length > 2 && loop[0].distanceTo(loop[loop.length - 1]) < 1e-5) loop.pop();
    const rim = rimIdx.toNonIndexed();
    rim.computeVertexNormals();
    v.addMesh(rim, pm.darkMetal);
    if (THREE.ShapeUtils.isClockWise(loop)) loop.reverse();
    const sh = new THREE.Shape(loop);
    // (open out to the silver base plate's edge, which lies 3 mm proud of the cap: no overlap to flicker)
    const hole = new THREE.Path();
    hole.absarc(0, 0, X15_PLATE - 0.004, 0, Math.PI * 2, true);
    sh.holes.push(hole);
    const cap = new THREE.ShapeGeometry(sh, 24);
    cap.translate(0, 0, TAIL_Z);
    v.addMesh(cap, pm.darkMetal);
  }
  // the ball nose: the polished air-data sphere that read angle of attack and sideslip at Mach 6
  {
    const ball = new THREE.SphereGeometry(0.12, 24, 16);
    ball.translate(0, 0, -7.46);
    v.addMesh(ball, pm.darkMetal);
    const collar = new THREE.CylinderGeometry(0.108, 0.125, 0.06, 24, 1, true);
    collar.rotateX(Math.PI / 2);
    collar.translate(0, 0, -7.41);
    v.addMesh(collar, pm.hub);
  }

  // --- wings, with a landing flap inboard ------------------------------------------------------
  const panels = wingPanels(
    WING,
    [{ x0: 1.2, x1: 2.2, hinge: (x) => wingTe(x) - 0.55, kind: 'flap', maxDeg: 40 }],
    { chordPts: 36, thickPos: 0.45, spanSub: 6 },
  );
  skin(both(panels.fixed));
  for (const cs of panels.moving) {
    for (const side of [1, -1] as const) {
      const g = stamp(side > 0 ? cs.geo.clone() : mirror(cs.geo));
      const a = cs.axis.clone();
      if (side < 0) a.x = -a.x;
      v.addSurface(g, paint, new THREE.Vector3(cs.hinge.x * side, cs.hinge.y, cs.hinge.z), side > 0 ? a : a.negate(), cs.kind, side, cs.maxDeg);
    }
  }

  // --- all-moving tailplanes, drooping 15 degrees ------------------------------------------------
  for (const side of [1, -1] as const) {
    const m = new THREE.Matrix4().makeRotationZ(-15 * (Math.PI / 180));
    m.premultiply(new THREE.Matrix4().makeTranslation(STAB_ROOT.x, STAB_ROOT.y, 0));
    if (side < 0) m.premultiply(new THREE.Matrix4().makeScale(-1, 1, 1));
    const g = wing({ sections: STAB, chordPts: 28, spanSub: 5, tip: 'flat', root: 'flat', thickPos: 0.4, matrix: m });
    const hinge = new THREE.Vector3(STAB_ROOT.x * side, STAB_ROOT.y, STAB_PIVOT_Z);
    v.addSurface(stamp(g), paint, hinge, new THREE.Vector3(side, 0, 0), 'stab', side, 25);
  }

  // --- the wedge fins: a big one on top, a smaller one underneath --------------------------------
  {
    const m = finMatrix(0, 0.6, 0, 1);
    skin(wing({ sections: UPPER_FIN, chordPts: 28, spanSub: 5, tip: 'flat', root: 'flat', thickPos: 0.88, matrix: m }));
    const top = new THREE.Vector3(1.75, 0, 6.6).applyMatrix4(m);
    v.addNavLight(new THREE.Vector3(top.x, top.y + 0.03, top.z), 'strobe', 0.035);
    const mb = finMatrix(0, -0.6, 180, 1);
    skin(wing({ sections: LOWER_FIN, chordPts: 24, spanSub: 4, tip: 'flat', root: 'flat', thickPos: 0.88, matrix: mb }));
  }

  // --- canopy ---------------------------------------------------------------------------------------
  v.cockpitEye.copy(PILOT_EYE);
  // a metal hood with a flat window in each side
  {
    const h = hood(), trim = hoodTrim();
    skin(h.skin);
    // (from the seat they pass so close to the eye that the picture would cut them open)
    v.hideInCockpit.push(v.addMesh(trim.bar, pm.darkMetal));
    v.hideInCockpit.push(v.addMesh(trim.edge, new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.45, metalness: 0.5 })));
    const glass = v.addMesh(h.glass, pm.glass, v.body, false);
    glass.renderOrder = 11; // (after the clouds, as buildCanopy's)
    const far = new THREE.Mesh(h.glass, pm.glassBack);
    far.renderOrder = 10.99;
    glass.add(far);
    v.hideInCockpit.push(far);
    v.canopy = glass;
    v.canopySections = CANOPY.slice(0, CANOPY.findIndex((c) => c.z >= -4.4) + 1);
    v.windscreenArchZ = -5.8;
    v.canopyBows = [-4.45];
  }
  // the fairing carries on as a raised spine to the fin
  skin(
    loftProfile({
      stations: stations(-1.0, 3.4, 24),
      profile: (z) => {
        const top = SPINE_TOP(z);
        const w = 0.2 - 0.05 * Math.max(0, (z - 2.0) / 1.8);
        return [[0, 0.5], [w * 0.98, 0.5], [w, top - 0.14], [w * 0.7, top - 0.03], [0, top]] as P2[];
      },
      sub: 2,
      capStart: true,
      capEnd: true,
    }),
  );
  addPilot(v, PILOT_EYE, 0.2, { style: 'us', stick: 'center', martinBaker: false });
  const shroud = loftProfile({
    stations: stations(-5.55, -5.2, 6),
    profile: (z) => {
      const u = (z + 5.55) / 0.35;
      // (inside the hood's walls)
      return ([[0, 0.28], [0.28, 0.3], [0.3, 0.54], [0.22, 0.6 - u * 0.02], [0, 0.61]] as P2[]).map(([x, y]): P2 => [Math.min(x, Math.max(0, hoodX(Math.max(y, 0.5), z) - 0.02)), y]);
    },
    sub: 3,
    capEnd: true,
  });
  v.hideInCockpit.push(v.addMesh(shroud, pm.seat));

  // --- the XLR99 rocket: one bell in the base, its copper-ringed lip just proud of the base plate --------
  {
    const nz = nozzleX15({ cx: 0, cy: 0, ...X15_BELL, base: TAIL_Z, plate: X15_PLATE });
    const nzOut = v.addMesh(nz.outer, nz.mat);
    const nzIn = v.addMesh(nz.inner, pm.nozzleIn);
    nzIn.userData.detail = true;
    v.morphNozzle(nzOut, nzIn);
    v.nozzles.push({ pos: new THREE.Vector3(0, 0, TAIL_Z + 0.04), radius: 0.44, depth: X15_BELL.z1 - X15_BELL.z0, area: nz.area });
  }
  // the rocket plume: short and bright, widening as the air thins
  v.buildFlames(PLUMES.xlr99);

  // --- reaction-control thruster ports in the nose and wingtips, antennas, lights ---------------------
  // (two side by side on each side of the nose, two on top and two below)
  {
    const ports: THREE.BufferGeometry[] = [];
    for (const a of [0, 1, 2, 3]) for (const z of [-6.98, -6.88]) {
      const R = Math.max(...BODY(z).map(([x]) => x)), slope = Math.atan2(Math.max(...BODY(z + 0.05).map(([x]) => x)) - Math.max(...BODY(z - 0.05).map(([x]) => x)), 0.1);
      ports.push(new THREE.CircleGeometry(0.034, 18).rotateX(0).rotateY(Math.PI / 2 + slope).translate(R + 0.003, 0, z).rotateZ((a * Math.PI) / 2));
    }
    v.addMesh(join(ports), pm.duct);
  }
  v.addMesh(join([
    probe(new THREE.Vector3(0, 0.3, -6.9), 0.4, 0.012, new THREE.Vector3(0, 0.15, -1).normalize()),
    blade(new THREE.Vector3(0, SPINE_TOP(0.2) - 0.01, 0.2), 0.12, 0.2),
    blade(new THREE.Vector3(0, -0.73, 1.5), 0.12, 0.2, new THREE.Vector3(0, -1, 0)),
  ]), pm.antenna);
  v.addNavLight(new THREE.Vector3(-3.43, -0.2, 2.5), 'red', 0.035);
  v.addNavLight(new THREE.Vector3(3.43, -0.2, 2.5), 'green', 0.035);

  // --- landing gear: twin nose wheels, and two steel skids under the tail ----------------------------
  buildGearSet(v, {
    nose: { top: new THREE.Vector3(0, -0.45, -5.0), axle: new THREE.Vector3(0, -1.25 + 0.22, -5.3), r: 0.22, w: 0.12, twin: true, retract: 'forward' },
    doorColor: '#1b1c1f',
  });
  buildSkids(v);
}

