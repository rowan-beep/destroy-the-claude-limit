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
import { intake, partMaterials, acrylic } from './parts';
import { nozzleF15EX } from './nozzles';
import { RADOME_Z, LIGHT_Z, LIGHT_Y, flaperonChord, lefChord, paintDetails16, paintText16, wheels16, buildDetails16, F16Place } from './f16Details';
import { buildCockpit16 } from './f16Cockpit';
import { buildGear16 } from './f16Gear';
import { buildBrakes16 } from './f16Brakes';
import { buildCanopy, buildGearSet, wingPanels, finPanels, sectionsFromProfile } from './common';
import { finMatrix, colorize } from './kit';
import { SPECS } from '../specs';
import { BODY, BODY_SUB, foreBody, aftBody, STEP_Z, JOIN_Z, LIP_Z, INTAKE_END, intakeLoop, CANOPY, HOOP_Z, TAIL_Z, TIP, glassSheet, glassFoot, sillLine, creased } from './f16Shape';
import { PLUMES } from './plume';

/** the tailplanes' and the speedbrakes' level, on the flat shelf either side of the engine */
const SHELF = 0.021;

// The wing, the tail and the fins: outlines, thickness and place measured on War Thunder's model like the body (f16Shape.ts);
// the launchers, the fin's leading edge and the fins under the tail fall within 1 cm of a side-on photograph of a real Block 50
// (92-0893). The leading edge is swept 40 degrees, the trailing edge runs straight across
const wle = (x: number) => -0.673 + (x - 1.42) * 0.8391;
const wte = (x: number) => 3.155 - 0.055 * sstep(3.5, 3.7, x);
// (t: kit.ts's wing() builds half the thickness its `t` says, so every t here is twice the real one)
const WING: WingStation[] = [
  // (its root lies inside the body, whose own edge is the strake; aft of that edge it runs in to the shelf's side)
  { x: 1.02, le: -0.35, te: 3.12, y: 0.014, t: 0.11 },
  { x: 1.38, le: -0.6, te: 3.155, y: 0.013, t: 0.072 },
  { x: 1.42, le: wle(1.42), te: 3.155, y: 0.012, t: 0.08 },
  { x: 2.8, le: wle(2.8), te: 3.155, y: 0.012, t: 0.08 },
  { x: 3.58, le: wle(3.58), te: 3.155, y: 0.019, t: 0.084 },
  { x: 3.62, le: wle(3.62), te: 3.1, y: 0.019, t: 0.085 },
  { x: 4.65, le: wle(4.65), te: 3.1, y: 0.024, t: 0.086 },
];
/** the wing's camber, and how far its trailing edge stands over its leading edge (a little nose-down twist toward the tip) */
const CAMBER = 0.0135, TWIST = curve([[1.02, 0.022], [1.5, 0.024], [2.8, 0.035], [4.65, 0.052]]);
const STAB: WingStation[] = [
  { x: 1.077, le: 4.384, te: 6.872, y: SHELF - 0.005, t: 0.112 },
  // (the tip's aft corner is cut off)
  { x: 2.45, le: 5.594, te: 6.872, y: SHELF - 0.247, t: 0.095 },
  { x: 2.79, le: 5.894, te: 6.73, y: SHELF - 0.307, t: 0.086 },
];
const STAB_PIVOT = 5.78;
/** the engine's middle */
const NOZ_Y = 0.01;
// the fin: its leading edge swept 47.5 degrees and its trailing edge 25, so the tip overhangs the nozzle; below the rudder it
// runs inside the root housing (ROOT_TOP)
const FIN: WingStation[] = [
  { x: 0, le: 3.1, te: 5.5, t: 0.1 },
  // (it widens to its full chord just inside the housing's top)
  { x: 0.56, le: 3.632, te: 5.85, t: 0.104 },
  { x: 0.575, le: 3.648, te: 6.16, t: 0.104 },
  { x: 0.62, le: 3.696, te: 6.18, t: 0.104 },
  { x: 2.44, le: 5.681, te: 7.036, t: 0.082 },
  { x: 2.452, le: 5.76, te: 7.041, t: 0.082 }, // (its squared-off end starts inside the cap)
];
/** the fin's root housing: the height of its top, rising out of the spine, then level to its square end */
const ROOT_TOP = curve([[1.36, 0.742], [1.8, 0.822], [2.2, 0.896], [2.42, 0.943], [2.77, 1.04], [3.19, 1.1], [3.6, 1.174], [3.9, 1.184], [4.05, 1.18], [6.32, 1.178]]);
// (29 cm wide along the spine, its sides drawing in over the nozzle to 10 cm at its square end; the photograph of 90-818 from
// behind shows the same narrow end)
const ROOT_W = curve([[1.36, 0.03], [1.8, 0.125], [2.2, 0.144], [2.5, 0.147], [5.15, 0.147], [5.4, 0.141], [5.7, 0.112], [6.0, 0.069], [6.25, 0.049], [6.32, 0.046]]);
// (its shoulders rounded right over ahead of the fin, sharper beside it)
const ROOT_R = curve([[1.36, 0.2], [2.4, 0.2], [2.8, 0.25], [3.2, 0.17], [3.6, 0.17], [3.85, 0.11], [4.0, 0.07], [4.5, 0.034], [6.32, 0.02]]);
const RUDDER = { h0: 0.62, h1: 2.45, hinge: (h: number) => 4.95 + h * 0.68 };
const VENTRAL: WingStation[] = [
  // (an upright trailing edge, the lower aft corner cut off)
  { x: -0.25, le: 2.6, te: 4.143, t: 0.045 },
  { x: 0, le: 2.653, te: 4.143, t: 0.045 },
  { x: 0.572, le: 2.985, te: 4.143, t: 0.045 },
  { x: 0.775, le: 3.103, te: 3.26, t: 0.05 },
];

/** the cap on the fin: the height of its top and where its square end is */
const CAP_TOP = 3.24, CAP_END = 7.15;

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
  paintText16(L);
  const teamCol = team === 'blue' ? '#34508a' : '#8a2d29';
  // (a warm grey: the paint shader keeps such marks flat, see seamDepth in kit.ts)
  const ink = 'rgba(58,55,50,0.85)';
  // the band across the fin under its cap, the insignia, the tail code and the serial (both sides read the right way round)
  for (const g of [L.gs, L.gr]) {
    g.fillStyle = teamCol;
    const [x0, y0] = S(5.3, 3.03);
    g.fillRect(x0, y0, 1.8 * ps, 0.2 * ps);
  }
  const star = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => lowVis(g, team, x, y, r);
  L.sideDraw(5.72, 2.5, (g, x, y) => star(g, x, y, 0.2 * ps));
  L.sideText(team === 'blue' ? 'SK' : 'CP', 5.31, 1.98, 0.46 * ps, ink);
  L.sideDraw(5.09, 1.46, (g, x, y) => {
    stencil(g, 'AF', x - 0.24 * ps, y - 0.03 * ps, 0.13 * ps, ink);
    stencil(g, team === 'blue' ? '91' : '47', x - 0.24 * ps, y + 0.1 * ps, 0.13 * ps, ink);
    stencil(g, team === 'blue' ? '416' : '216', x + 0.1 * ps, y + 0.1 * ps, 0.29 * ps, ink);
  });
  // the insignia on the body's sides behind the wing (where 92-0893 has it), on top of the left wing and under the right one
  // (the skin there slopes 45 degrees and takes half its paint from the top and half from the side: drawn on both, each squeezed so that
  // the two lie on each other)
  for (const sx of [-1, 1]) {
    const [x, y] = T(sx * 0.53, 3.75);
    gt.save();
    gt.translate(x, y);
    gt.scale(0.72, 1);
    gt.rotate((-sx * Math.PI) / 2);
    star(gt, 0, 0, 0.15 * pt);
    gt.restore();
  }
  L.sideDraw(3.75, 0.485, (g, x, y) => {
    g.save();
    g.translate(x, y);
    g.scale(1, 0.7);
    star(g, 0, 0, 0.15 * ps);
    g.restore();
  });
  star(gt, ...T(-3.1, 1.66), 0.3 * pt);
  star(gb, ...B(3.1, 1.66), 0.3 * pb);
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
export function lowVis(g: CanvasRenderingContext2D, team: string, x: number, y: number, r: number): void {
  const blue = team === 'blue', ink = 'rgba(69,66,61,0.9)';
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

// The ventral intake, the big mouth of the F110 jets: seen head on, the upper lip sags a little in the middle, the corners are
// round and high, the sides run down into one deep curve. Its outline, the sweep of its edge and its straight sides follow War
// Thunder's F-16C Block 50 as seen from ten sides, where photographs of wide-mouthed jets agree (Wikimedia Commons: 91-0418,
// 91-380 and 94-047 in flight, crew chiefs in and at the intake of two others). The outside is f16Shape.ts's intakeLoop.
/** how far the mouth's edge lies from LIP_Z: the upper lip juts forward like a visor across the whole width; at the
 * corners it curves back, hollow, and from there the edge drops straight */
const corner = (x: number, y: number): number => {
  // (0 down the sides, 1 along the top: by the angle up from the mouth's middle, so it holds for the lip's inside too)
  const a = (Math.atan2(y + 0.55, Math.abs(x)) * 180) / Math.PI;
  return sstep(0, 1, Math.pow(Math.min(1, Math.max(0, (a - 5) / 18.5)), 1.7));
};
const visor = (x: number, y: number): number => -0.25 * corner(x, y);
/** the lip's thickness there, as a part of LIP: blunt and round at the sides and the bottom, nearly a blade along the visor */
const lipK = (x: number, y: number): number => 1 - 0.62 * corner(x, y);
/** the engine's face, seen whole from the mouth under the duct's roof. GUESS: its size and place, set so that from ahead it looks as
 * large and as high as on War Thunder's model */
const FADE = 0.85, FAN = { cx: 0, cy: -0.235, r: 0.29 }, DUCT = 2.9, LIP = 0.026;
/** the duct by metres in from the lip: its half width, roof and floor, each one even sweep from the lip's own edge (W, T, B) to the
 * engine's face. The floor climbs over the folded nose leg (measured on War Thunder's model from z -3 to z -1.2); the roof stays
 * 4 cm under the intake's own until the trunk begins, then rises into the body. GUESS: how fast the sides draw in */
const ductRun = (W: number, T: number, B: number) => ({
  w: curve([[0, W], [0.35, W - 0.03], [0.75, 0.645], [1.3, 0.56], [2, 0.42], [DUCT, FAN.r]]),
  top: curve([[0, T], [0.4, -0.335], [0.9, -0.3], [1.4, -0.262], [1.75, -0.224], [2.1, -0.15], [DUCT, FAN.cy + FAN.r]]),
  bot: curve([[0, B], [0.2, -0.79], [0.6, -0.74], [1, -0.69], [1.4, -0.63], [1.8, -0.575], [2.05, -0.54], [DUCT, FAN.cy - FAN.r]]),
});
const runs = new WeakMap<P2[], { u: P2[]; run: ReturnType<typeof ductRun> }>();
/** the duct's outline: the mouth's own shape, stretched between those lines and turning round on the way in, so no fold runs along it */
const ductLoop = (u: number, inner0: P2[]): P2[] => {
  let r = runs.get(inner0);
  if (!r) {
    const W = Math.max(...inner0.map((p) => p[0])), T = Math.max(...inner0.map((p) => p[1])), B = Math.min(...inner0.map((p) => p[1]));
    runs.set(inner0, (r = { u: inner0.map(([x, y]): P2 => [x / W, (2 * y - T - B) / (T - B)]), run: ductRun(W, T, B) }));
  }
  const d = Math.max(0, u) * DUCT, k = sstep(0.05, 0.9, u), W = r.run.w(d), T = r.run.top(d), B = r.run.bot(d);
  return r.u.map(([x, y]): P2 => {
    const l = Math.hypot(x, y) || 1;
    return [(x + (x / l - x) * k) * W, (T + B) / 2 + ((y + (y / l - y) * k) * (T - B)) / 2];
  });
};
/** the engine's face: a round nose, the fixed vanes that stand out from it to the duct, and the fan's own blades dark behind them */
function engineFace(): { still: THREE.BufferGeometry; blades: THREE.BufferGeometry } {
  const z = 0, r = FAN.r, paint = (g: THREE.BufferGeometry, k: number) => colorize(strip(g), (_p, c) => c.setRGB(k, k, k * 1.03));
  const g = [
    paint(lathe([[0.001, z - 0.2], [0.03, z - 0.192], [0.058, z - 0.165], [0.077, z - 0.12], [0.085, z - 0.06], [0.085, z]], 24), 0.17),
    paint(new THREE.RingGeometry(0.08, r, 40).rotateY(Math.PI).translate(0, 0, z - 0.004), 0.008),
  ];
  const turning: THREE.BufferGeometry[] = [];
  for (const [n, thick, deep, turn, at, k] of [[32, 0.004, 0.05, 0.75, -0.03, 0.05], [20, 0.006, 0.05, 0, -0.09, 0.12]]) for (let i = 0; i < n; i++) {
    (turn ? turning : g).push(paint(new THREE.BoxGeometry(r - 0.08, thick, deep).rotateX(turn).translate(0.08 + (r - 0.08) / 2, 0, z + at).rotateZ((i / n) * Math.PI * 2), k));
  }
  return { still: join(g), blades: join(turning) };
}

export function buildF16(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = livery(team);
    liveries.set(team, L);
  }
  // (two greys above, as on every US Block 50: the back and the inner wings darker, the nose, the fin and the tailplanes paler. Where
  // the darker one ends is read off photographs of 92-0893, 91-366, 91-342 and 91-403; GUESS: its edge on the wing, to about 30 cm)
  const paint = skinMaterial({ top: new THREE.Color('#757a7d'), bottom: new THREE.Color('#7d8286'), camo: { color: new THREE.Color('#5a6067'), amount: 1, layout: 'spine' }, livery: L, roughness: 0.55, metalness: 0.05, seamDepth: 0.0016 });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);

  // the body in two lofts that share their upper side: the forebody down to its own keel (over the intake there is air under it),
  // and from behind the intake on the whole body down to the trunk's floor
  const hull = creased(join([
    loftProfile({ stations: mergeStations(stations(-7.392, -5.4, 34, 0.6, 0), stations(-5.4, JOIN_Z, 62), [-4.6, -4.5, -2.78, -2.7]), profile: foreBody, sub: BODY_SUB, capStart: true }),
    loftProfile({ stations: mergeStations(stations(JOIN_Z, 2.17, 46), stations(2.19, 5.32, 40), stations(5.325, 5.95, 12)), profile: aftBody, sub: BODY_SUB }),
  ]));
  skin(hull);
  v.fuselageSections = sectionsFromProfile(BODY, -7.2, 5.85, 40);
  const ringSub = [...BODY_SUB, ...BODY_SUB.slice().reverse()];
  /** where the lofted body's outline at z crosses the line coordinate[axis] = at: the largest k * other coordinate */
  const cross = (z: number, axis: 0 | 1, at: number, k: 1 | -1): number => {
    let best = -9;
    for (const pts of [ring(mirrorHalf(BODY(z)), ringSub), ...(z > LIP_Z && z < JOIN_Z ? [intakeLoop(z)] : [])]) pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length], o = axis ? 0 : 1;
      if ((a[axis] - at) * (b[axis] - at) <= 0 && a[axis] !== b[axis]) best = Math.max(best, k * (a[o] + ((at - a[axis]) / (b[axis] - a[axis])) * (b[o] - a[o])));
    });
    return k * best;
  };
  const place: F16Place = {
    skin,
    top: (z, x) => cross(z, 0, x, 1),
    under: (z, x) => cross(z, 0, x, -1),
    side: (z, y) => {
      // (on the intake behind its lip the skin is swept forward, so the outline that reaches z there was built a little behind it)
      let x = cross(z, 1, y, 1);
      if (y < -0.25 && z < LIP_Z + FADE && z > LIP_Z - 0.25) for (let i = 0; i < 3; i++) {
        const k = visor(x, y);
        x = cross(Math.max(LIP_Z + 1e-4, (z - k * (1 + LIP_Z / FADE)) / (1 - k / FADE)), 1, y, 1);
      }
      return x;
    },
    canopyW: (z) => glassFoot(z).w,
    rail: (z) => glassFoot(z).y,
  };

  // --- the ventral intake: 1.52 m across and 0.56 m deep, a hand's breadth of air between its roof and the keel
  const ci = intake({
    loop: intakeLoop,
    outer: mergeStations(stations(LIP_Z, INTAKE_END, 36, 0.3, 0), [JOIN_Z]),
    lip: LIP,
    lipK,
    depth: DUCT,
    n: 144,
    rake: visor,
    rakeFade: FADE,
    ductRings: 30,
    ductRing: (u, _z, inner0) => ductLoop(u, inner0),
  });
  skin(ci.skin);
  // the lip's own grey, laid a hair over the skin from its joint, 6 cm back along the outside, over the edge and a hand's breadth into
  // the mouth, where it ends in a clean line round the duct's off-white (the photograph of 90-0710's intake, Wikimedia Commons)
  const rim = resample(intakeLoop(LIP_Z), dense(144)), lipIn = offsetLoop(rim, -LIP), kL = rim.map(([x, y]) => lipK(x, y));
  /** the rim moved q of the lip's thickness inward */
  const inset = (q: number): P2[] => rim.map(([x, y], i) => [x + (lipIn[i][0] - x) * kL[i] * q, y + (lipIn[i][1] - y) * kL[i] * q]);
  const inner0 = inset(1);
  const band = [8, 7, 6, 5, 4, 3, 2, 1, 0].map((k) => {
    const th = (k / 8) * Math.PI;
    return offsetLoop(inset((1 - Math.cos(th)) * 0.5), 0.002 * Math.cos(th)).map(([x, y], i): P3 => [x, y, LIP_Z - Math.sin(th) * (LIP * 0.55 * kL[i] + 0.002) + visor(x, y)]);
  });
  // (as far in as the skin's own last ring: further at a distance, where the duct has fewer of them)
  const within = [Math.max(0.125, DUCT / (dense(30) - 1) + 0.01), 0.06, 0.02].map((d) => offsetLoop(ductLoop(d / DUCT, inner0), -0.003).map(([x, y]): P3 => [x, y, LIP_Z + 0.02 + d + visor(x, y) * (1 - (0.02 + d) / FADE)]));
  const outside = [0.02, 0.042, 0.064].map((d) => offsetLoop(resample(intakeLoop(LIP_Z + d), dense(144)), 0.002).map(([x, y]): P3 => [x, y, LIP_Z + d + visor(x, y) * (1 - d / FADE)]));
  v.addMesh(skinRings([...within, ...band, ...outside]), new THREE.MeshStandardMaterial({ color: 0x787e82, roughness: 0.66, metalness: 0 }));
  // the duct: off-white paint, in shadow within half a metre
  const lit = colorize(ci.duct, (p, c) => {
    const d = Math.max(0, p.z - LIP_Z - visor(p.x, p.y) * Math.max(0, 1 - (p.z - LIP_Z) / FADE)), k = 0.26 * Math.exp(-d / 0.32) + 0.003;
    c.setRGB(k, k * 0.975, k * 0.9);
  });
  const face = engineFace(), faceZ = LIP_Z + 0.02 + DUCT;
  v.addMesh(join([lit, face.still.translate(FAN.cx, FAN.cy, faceZ)]), pm.duct);
  v.addFan(face.blades, pm.duct, FAN.cx, FAN.cy, faceZ, 32, -1);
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
  const strut = roundBox(0.01, foot.distanceTo(head) + 0.02, 0.06, 0.0045).rotateX(Math.atan2(head.z - foot.z, head.y - foot.y));
  v.addMesh(strut.translate(0, (foot.y + head.y) / 2, (foot.z + head.z) / 2), new THREE.MeshStandardMaterial({ color: 0x4a4845, roughness: 0.6, metalness: 0.1 }));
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
  const divW = curve([[-3.28, 0.006], [-3, 0.05], [-2.6, 0.16], [-2.4, 0.26], [-2, 0.415], [STEP_Z, 0.5]]), divT = curve([[-3.28, -0.15], [-2.6, -0.1], [STEP_Z, -0.03]]);
  skin(loftProfile({
    stations: stations(-3.28, STEP_Z + 0.02, 28),
    profile: (z) => {
      const w = divW(z), y = (x: number) => roofAt(z, x) - 0.012, up = divT(z);
      return [[0, y(0)], [w / 2, y(w / 2)], [w, y(w)], [w, up], [0, up]] as P2[];
    },
    sub: [2, 2, 3, 2],
    capStart: true,
  }));
  // the block behind it, between the intake's shoulders and the strakes. Its back edge is the body's own outline where that begins,
  // point for point, and its front edge that of the flat upright face, the step: nothing is open between them. The sides run
  // straight from one to the other, their feet sunk in the intake's shoulders and their heads in the strakes
  {
    const all = ring(mirrorHalf(aftBody(JOIN_Z)), ringSub), from = all.findIndex(([x, y]) => x > 0.5 && y > -0.31), to = all.findIndex(([x, y], i) => i > from && x > 0.89 && y > -0.1);
    const back = all.slice(from, to + 1), W = 0.572, rows = 12, pos: number[] = [], idx: number[] = [];
    const front = back.map((_, k): P2 => [W, -0.235 + (0.215 * k) / (back.length - 1)]);
    for (let r = 0; r <= rows; r++) {
      const s = r / rows, z = STEP_Z + (JOIN_Z - STEP_Z) * s;
      back.forEach(([x, y], k) => pos.push(front[k][0] + (x - front[k][0]) * s ** 1.4, front[k][1] + (y - front[k][1]) * s, z));
    }
    const n = back.length;
    for (let r = 0; r < rows; r++) for (let k = 0; k < n - 1; k++) {
      const a = r * n + k;
      idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const side = creased(g), s = new THREE.Shape();
    skin(side);
    skin(mirror(side));
    ([[-W, front[n - 1][1]], [-W, front[0][1]], [W, front[0][1]], [W, front[n - 1][1]]] as P2[]).forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    skin(strip(new THREE.ShapeGeometry(s).rotateY(Math.PI).translate(0, 0, STEP_Z)));
  }
  // --- canopy (frameless, gold tinted), seat and pilot
  v.cockpitEye.set(0, 0.9, -3.6);
  // (the arch: the hoop frame behind the seat)
  buildCanopy(v, CANOPY, HOOP_Z, []);
  {
    // the smoky gold of the canopy's radar-reflective coating: the sky mirrored in dark gold, the
    // pilot a shadow behind it, clearly seen (photographs of 92-0893 and other Shaw and Aviano jets, Wikimedia Commons). It ends at the hoop: the piece
    // behind it, fixed to the spine, is plain smoke-grey glass whose tail fades into the skin
    const glass = v.canopy!;
    glass.geometry = glassSheet(stations(-4.965, HOOP_Z, 44, 0.35, 0));
    const far = glass.children[0] as THREE.Mesh;
    far.geometry = glass.geometry;
    const o = { absorb: 0.62, haze: 0.012, smudge: 0.4 };
    const p = { color: '#94702c', roughness: 0.05, metalness: 0.45, envMapIntensity: 1.5 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
    const tail = v.addMesh(glassSheet(stations(HOOP_Z, TAIL_Z, 16)), acrylic(new THREE.MeshStandardMaterial({ color: '#7d858a', roughness: 0.1, metalness: 0.2, envMapIntensity: 1.1 }), { absorb: 0.9, haze: 0.03, smudge: 0.5 }), v.body, false);
    tail.renderOrder = 11;
    // the glass ends in a painted fairing that runs out to a point on the spine, the glass's own shape carried on (91-343, 91-340
    // and a Shaw jet photographed from the side, Wikimedia Commons)
    skin(loft([TAIL_Z - 0.012, TAIL_Z, -1.7, -1.6, -1.5, -1.43].map((z, i): Section => ({ z, w: TIP.w(z) + (i ? 0.004 : 0.001), top: TIP.top(z) + (i ? 0.003 : 0.001) - 0.87, bot: 0.03, y: 0.87, n: 1.75 })), 40, 6, false));
    // (buildCanopy adds its frame last: the thick rails give way to a thin dark seal along the glass's foot, and one across its tail)
    {
      const seal = [-1, 1].map((sx) => strip(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sillLine(sx, -4.94, TAIL_Z, 40, -0.002, 0.005)), dense(60), 0.011, 6, false)));
      seal.push(strip(glassSheet([-0.036, -0.034, 0.004, 0.006].map((d) => TAIL_Z + d), [0.001, 0.007, 0.007, 0.001])));
      const frame = v.hideInCockpit[v.hideInCockpit.length - 1] as THREE.Mesh;
      frame.geometry.dispose();
      frame.geometry = join(seal);
    }
    // the frame's front, joining the two sills round the foot of the glass: a smooth round foot, and above it a hand's breadth of
    // the glass painted over
    {
      const side = (sx: number) => [-4.74, -4.8, -4.86, -4.905, -4.94].map((z) => { const f = glassFoot(z); return new THREE.Vector3(sx * (f.w - 0.002), f.y + 0.005, z); });
      const foot = [...side(-1), new THREE.Vector3(-0.07, 0.553, -4.968), new THREE.Vector3(0, 0.553, -4.977), new THREE.Vector3(0.07, 0.553, -4.968), ...side(1).reverse()];
      v.hideInCockpit.push(v.addMesh(join([strip(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(foot), 48, 0.0121, 8, false)), strip(glassSheet(stations(-4.965, -4.86, 6), 0.004))]), pm.frame));
      // the hoop's broad painted band, between its dark seals
      const bow = (d: number[], out: number[]) => strip(glassSheet(d.map((q) => HOOP_Z + q), out));
      skin(bow([-0.034, -0.03, 0.03, 0.034], [0.005, 0.01, 0.01, 0.005]));
      v.hideInCockpit.push(v.addMesh(join([bow([-0.062, -0.06, -0.03], [0.002, 0.006, 0.006]), bow([0.03, 0.058, 0.06], [0.006, 0.006, 0.002])]), pm.frame));
    }
  }
  // ACES II tilted back 30 degrees, side-stick on the right console
  addPilot(v, new THREE.Vector3(0, 0.9, -3.6), 0.45, { style: 'us', stick: 'side', martinBaker: false });
  buildCockpit16(v, { foot: glassFoot });

  // --- wing: full-span leading-edge flaps, inboard flaperons
  const panels = wingPanels(
    WING,
    [
      { x0: 1.42, x1: 4.65, hinge: (x) => wle(x) + lefChord(x), kind: 'lef', maxDeg: 25, leading: true },
      { x0: 1.096, x1: 3.6, hinge: (x) => wte(x) - flaperonChord(x), kind: 'flaperon', maxDeg: 20 },
    ],
    { chordPts: 34, thickPos: 0.42, camber: CAMBER, washDrop: (x) => -TWIST(x) },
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
  // the radar-warning receivers' stubby cans (Block 50), one let into each leading-edge flap far out, moving with it (photo: 91-380;
  // its place and size off War Thunder's model, to about 1 cm): its front stands out ahead of the edge, its tail runs out under the wing
  for (const s of v.surfaces) if (s.kind === 'lef' && Math.abs(s.pivot.position.x) > 3) {
    const x = Math.sign(s.pivot.position.x) * 3.945, z = wle(3.93), q = s.pivot.position;
    const can = strip(lathe([[0.001, -0.128], [0.03, -0.126], [0.038, -0.115], [0.041, -0.02], [0.041, 0.12], [0.035, 0.26], [0.02, 0.37], [0.002, 0.41]], 18).rotateX(0.06).translate(x, 0.014, z));
    // (shaded as if it hung clear of the wing: the coarse occlusion volume would turn it black)
    can.setAttribute('skin', new THREE.BufferAttribute(new Float32Array(can.attributes.position.array).map((q3, i) => q3 - (i % 3 === 1 ? 0.2 : i % 3 === 2 ? 0.5 : 0)), 3));
    v.addMesh(can.translate(-q.x, -q.y, -q.z), paint, s.pivot);
  }
  // --- all-moving stabilators (anhedral) on the flanges beside the engine
  const stab = wing({ sections: STAB, chordPts: 24, spanSub: 6, tip: 'round', thickPos: 0.45 });
  for (const side of [1, -1] as const) {
    const g = stamp(side > 0 ? stab.clone() : mirror(stab));
    const axis = new THREE.Vector3(1, -0.176 * side, 0).normalize();
    v.addSurface(g, paint, new THREE.Vector3(1.1 * side, SHELF - 0.009, STAB_PIVOT), axis, 'stab', side, 25);
    // (static wicks on its trailing edge, moving with it)
    const wicks = join([2.05, 2.42].map((x) => rod(new THREE.Vector3((x - 1.1) * side, 0.009 - (x - 1.05) * 0.1763, 1.07), new THREE.Vector3((x - 1.1) * side, 0.009 - (x - 1.05) * 0.1763, 1.24), 0.006, 0.003, 5)));
    v.addMesh(wicks, pm.rubber, v.surfaces[v.surfaces.length - 1].pivot).userData.detail = true;
  }

  // --- fin with rudder; ventral fins canted out
  const f = finPanels(FIN, RUDDER, finMatrix(0, 0.6, 0, 1), { chordPts: 30, sink: 0 }); // (its foot, 0.6 m up, is inside the housing already: any deeper it would stand in the jet pipe)
  {
    // (the panel over the housing is shaded as one flat side down to its foot, not turned under at its cut edge)
    const p = f.fixed.getAttribute('position'), n = f.fixed.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const l = Math.hypot(n.getX(i), n.getZ(i));
      if (p.getY(i) > 1.17 && p.getY(i) < 1.3 && l > 0.05) n.setXYZ(i, n.getX(i) / l, 0, n.getZ(i) / l);
    }
  }
  skin(f.fixed);
  v.addSurface(stamp(f.rudder.geo), paint, f.rudder.hinge, f.rudder.axis, 'rudder', 0, 30);
  // static wicks on the rudder's trailing edge, moving with it
  {
    const p = f.rudder.hinge;
    v.addMesh(join([[2.35, 6.69], [2.75, 6.88], [3.03, 7.01]].map(([y, z]) => rod(new THREE.Vector3(0, y, z).sub(p), new THREE.Vector3(0, y, z + 0.17).sub(p), 0.006, 0.003, 5))), pm.rubber, v.surfaces[v.surfaces.length - 1].pivot).userData.detail = true;
  }
  // the fin's tip: a cap whose front carries on the fin's slope, widening aft round the warning antenna; on it the
  // anti-collision light's clear drum and a short whip
  skin(loftProfile({
    stations: mergeStations(stations(5.69, 5.9, 14), stations(5.9, CAP_END, 18), [7.02, 7.07]),
    profile: (z) => {
      const k = Math.sqrt(Math.min(1, Math.max(0.004, (z - 5.69) / 0.35))), w = 0.036 * k + 0.028 * sstep(6.0, 6.6, z);
      const t = Math.min(CAP_TOP, 3.05 + (z - 5.69) * 0.9166); // (its front edge, on the fin's slope)
      const b = 3.044 + 0.045 * sstep(7.02, 7.07, z);
      return [[0, b], [w, b + 0.001], [w, Math.max(3.047, t - 0.01)], [0, t]] as P2[];
    },
    sub: [1, 1, 2],
    capStart: true,
    capEnd: true,
  }));
  v.addNavLight(new THREE.Vector3(0, CAP_TOP + 0.022, 6.43), 'strobe', 0.03);
  // (on a thin oval plate wider than the cap: War Thunder's model)
  skin(lathe([[0.001, -0.004], [0.098, -0.004], [0.1, 0], [0.098, 0.006], [0.05, 0.012], [0.001, 0.012]], 24).rotateX(-Math.PI / 2).scale(1, 1, 1.75).translate(0, CAP_TOP + 0.004, 6.43));
  // (a short glass drum under a flat metal lid)
  skin(lathe([[0.001, 0.064], [0.05, 0.064], [0.054, 0.068], [0.054, 0.074], [0.05, 0.078], [0.001, 0.078]], 18).rotateX(-Math.PI / 2).translate(0, CAP_TOP + 0.018, 6.43));
  v.addMesh(lathe([[0.049, 0], [0.049, 0.064]], 18).rotateX(-Math.PI / 2).translate(0, CAP_TOP + 0.018, 6.43), new THREE.MeshStandardMaterial({ color: 0xcfd6d8, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.8 }));
  v.addMesh(rod(new THREE.Vector3(0, CAP_TOP - 0.008, 6.6), new THREE.Vector3(0, CAP_TOP + 0.077, 6.665), 0.006, 0.004, 6), pm.rubber).userData.detail = true;
  // on the cap's square end, the four round covers of the warning receiver's aerials
  v.addMesh(join([-1, 1].flatMap((sx) => [3.128, 3.192].map((y) => lathe([[0.001, 0.008], [0.02, 0.006], [0.025, 0], [0.025, -0.004]], 14).translate(sx * 0.032, y, CAP_END)))), new THREE.MeshStandardMaterial({ color: 0x6a7074, roughness: 0.6, metalness: 0.05 })).userData.detail = true;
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
  skin(slab(1.36, 5.33, 44, (z) => 0.5 + 0.07 * sstep(3.9, 4.3, z))); // (its hidden foot stays clear of the jet pipe)
  skin(slab(5.15, 6.2, 14, (z) => 0.755 - sstep(5.33, 6.0, z) * 0.06));
  skin(slab(5.6, 6.312, 8, () => 0.945));
  // the tail light under the step, a short tube with a glass end
  skin(strip(lathe([[0.001, 6.16], [0.02, 6.16], [0.02, 6.25], [0.016, 6.255], [0.016, 6.26], [0.001, 6.26]], 14).translate(0, 0.905, 0)));
  v.addMesh(lathe([[0.015, 6.258], [0.015, 6.278], [0.009, 6.286], [0.001, 6.288]], 14).translate(0, 0.905, 0), new THREE.MeshStandardMaterial({ color: 0xcfd6d8, roughness: 0.2, metalness: 0.1 }));
  const vm = new THREE.Matrix4().makeRotationZ(-(Math.PI / 2 - (15 * Math.PI) / 180));
  vm.premultiply(new THREE.Matrix4().makeTranslation(0.415, -0.55, 0));
  const ventral = wing({ sections: VENTRAL, chordPts: 18, spanSub: 4, tip: 'round', thickPos: 0.45, matrix: vm });
  skin(ventral);
  skin(mirror(ventral));

  // --- the F110-GE-129 and its nozzle: the same engine as the F-15EX's, so the very same nozzle (nozzles.ts,
  // nozzleF15EX: built from the animated 3D model's, in metres). Its petals end 6.69 m back: the model has them 8 cm further, a side-on photograph of 92-0893 2 cm less
  const nz = nozzleF15EX({ cx: 0, cy: NOZ_Y, z0: 5.74, z1: 6.69, r0: 0.576, r1: 0.455, floor: 4.44 });
  const nzOut = v.addMesh(nz.outer, nz.mat);
  const nzIn = v.addMesh(nz.inner, pm.nozzleIn);
  nzIn.userData.detail = true;
  v.morphNozzle(nzOut, nzIn);
  v.nozzles.push({ pos: new THREE.Vector3(0, NOZ_Y, 6.64), radius: 0.43, depth: 2.2, area: nz.area, swing: 0.5 });
  v.buildFlames(PLUMES.f110);

  // round the nozzle's pipe, the engine bay's dark lining: a wall from the pipe out to the body's skin, and a closed sleeve just
  // outside the pipe and the nozzle's root. No sky shows past the petals or, far off, where the pipe itself is not drawn
  {
    const zw = 5.503, r = 0.5165;
    const edge = BODY(zw), ring = [...edge, ...edge.slice().reverse().map(([x, y]) => [-x, y] as P2)];
    const pos: number[] = [];
    const tri = (...p: [number, number, number][]) => p.forEach((q) => pos.push(...q));
    const on = (x: number, y: number): [number, number, number] => { const l = Math.hypot(x, y - NOZ_Y); return [(x / l) * r, NOZ_Y + ((y - NOZ_Y) / l) * r, zw]; };
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5) continue;
      tri([a[0], a[1], zw], [b[0], b[1], zw], on(b[0], b[1]));
      tri([a[0], a[1], zw], on(b[0], b[1]), on(a[0], a[1]));
    }
    const wall = new THREE.BufferGeometry();
    wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wall.computeVertexNormals();
    const sleeve = strip(lathe([[0.001, 4.432], [r, 4.432], [r, zw]], 48, 0, NOZ_Y));
    const root = strip(lathe([[0.55, zw], [0.549, 5.86], [0.541, 5.9]], 48, 0, NOZ_Y)); // on to the petals' hinges
    const dark = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    v.addMesh(join([strip(wall), sleeve, root]), dark);
  }

  // the dark ring of heat-stained metal where the body ends and the nozzle begins
  v.addMesh(loftProfile({
    stations: stations(5.8, 5.952, 4),
    profile: (z) => BODY(z).map(([x, y]) => [x * 1.004, NOZ_Y + (y - NOZ_Y) * 1.004] as P2),
    sub: BODY_SUB,
  }), new THREE.MeshStandardMaterial({ color: 0x44474a, roughness: 0.6, metalness: 0.3 }));

  // --- the split speedbrakes either side of the nozzle
  buildBrakes16(v, paint, new THREE.MeshStandardMaterial({ color: 0x8b9092, roughness: 0.6, metalness: 0.15 }));

  // --- the gun's port, antennas, probes, launchers, hook and the cockpit's fittings
  buildDetails16(v, place);
  // the position lights: the lens is a coloured length of the intake's teardrop blister, so it has the blister's shape
  for (const sx of [-1, 1]) {
    v.addNavLight(new THREE.Vector3(sx * (place.side(LIGHT_Z, LIGHT_Y) + 0.004), LIGHT_Y, LIGHT_Z), sx < 0 ? 'red' : 'green', 0.03);
    (v.body.children[v.body.children.length - 1] as THREE.Mesh).geometry = lathe([[0.0235, -0.131], [0.0255, -0.128], [0.0265, -0.06], [0.0265, -0.008], [0.0235, -0.006]], 18).scale(1.35, 1, 1);
  }
  v.addNavLight(new THREE.Vector3(0, -0.858, 0.8), 'strobe', 0.035);
  // --- landing gear: the nose leg just behind the intake's lip folds aft, its wheel turning to lie flat under the
  // duct; the mains stand out from hinges near the belly's middle and fold forward and in, tipping over on their way into the bays side by side
  buildGearSet(v, {
    nose: { top: new THREE.Vector3(0, -0.808, -2.395), axle: new THREE.Vector3(0, -SPECS.F16C.gear.height + 0.23, -2.59), r: 0.23, w: 0.15, twin: false, retract: 'aft', doors: false, twist: 90 },
    mains: { top: new THREE.Vector3(0.069, -0.757, 1.465), axle: new THREE.Vector3(1.18, -SPECS.F16C.gear.height + 0.352, 1.41), r: 0.352, w: 0.22, retract: 'forward', outboard: 0.03, doors: false },
    strutColor: '#9a9e9d',
    doorColor: '#767b7f',
  });
  wheels16(v);
  buildGear16(v, paint, team === 'blue' ? '416' : '216');
}
