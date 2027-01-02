// Dassault Rafale C, standard F4: 15.30 m long, 10.90 m across the wingtip missiles, 5.34 m tall. A slim nose with the front-sector optics
// and the fixed refuelling probe ahead of the windscreen; two intakes tucked under the forebody's broad shoulders, each behind a splitter
// plate; big all-moving canards on those shoulders, close ahead of a cropped delta wing with slats and two elevons a side; one swept fin
// with the SPECTRA pod across its top and the brake parachute's housing at its foot; two close-set M88s.
//
// There are no separate airbrakes: to slow down, the canards stand up into the airflow and the elevons work against each other.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { P2, WingStation, loftProfile, stations, mergeStations, wing, mirror, join, stamp, lathe, Livery, skinMaterial, curve, colorize, finMatrix, strip } from './kit';
import { partMaterials, acrylic } from './parts';
import { nozzleRafale } from './nozzles';
import { buildCanopy, buildGearSet, wingPanels, finPanels, sectionsFromProfile } from './common';
import { SPECS } from '../specs';
import { buildGearRafale, PINS, WHEELS } from './rafaleGear';
import { buildCockpitRafale } from './rafaleCockpit';
import { buildDetailsRafale, fairing, hung } from './rafaleDetails';
import { liveryRafale } from './rafalePaint';
import { cut } from './f16Gear';
import { LOFTS, BODY, bodyRing, hingeRings, NOSE_Z, SCREEN_Z, TAIL_Z, JOIN_Z, HINGE_Z, END_Z, intake, splitter, gapWall, seals, behindLip, FAN, CANOPY, BOW_Z, GLASS_Z, FRAMES, glassSheet, tailWall, creased, CANARD_BITE, CANARD_FIELD } from './rafaleShape';
import { PLUMES } from './plume';

// The wing, the canards and the fin: outlines, thickness and place measured on the player's 3D model like the body (rafaleShape.ts).
// (t: kit.ts's wing() builds half the thickness its `t` says, so every t here is twice the real one)
// x, leading edge, trailing edge, y, how far the trailing edge stands up, t, how far the leading edge hangs down
// prettier-ignore
const WINGS: number[][] = [
  [1.25, -1.44, 4.644, -0.036, 0.001, 0.0905, 0.0236], [1.62, -1.011, 4.617, -0.0569, 0.0012, 0.0903, 0.0236], [1.8, -0.804, 4.602, -0.0668, 0.0025, 0.0904, 0.0231], [2, -0.574, 4.585, -0.0786, 0.0063, 0.091, 0.0225], [2.2, -0.344, 4.568, -0.0902, 0.01, 0.0918, 0.021],
  [2.5, 0.001, 4.542, -0.1075, 0.015, 0.0927, 0.02], [2.7, 0.231, 4.524, -0.1195, 0.0181, 0.0932, 0.0204], [3, 0.576, 4.498, -0.1368, 0.0237, 0.0945, 0.021], [3.3, 0.921, 4.471, -0.153, 0.0295, 0.0956, 0.021], [3.5, 1.151, 4.454, -0.1643, 0.0325, 0.0985, 0.0231],
  [3.9, 1.611, 4.418, -0.18, 0.036, 0.1095, 0.0275], [4.2, 1.955, 4.392, -0.196, 0.0415, 0.1175, 0.033], [4.5, 2.3, 4.365, -0.2075, 0.0445, 0.1255, 0.0385], [4.7, 2.53, 4.348, -0.2174, 0.0461, 0.131, 0.0415], [4.88, 2.737, 4.332, -0.226, 0.0475, 0.137, 0.045],
];
const col = (k: number) => curve(WINGS.map((w): P2 => [w[0], w[k]]));
const wle = col(1), wte = col(2);
const RISE = col(4), DROOP = col(6);
const WING: WingStation[] = WINGS.map(([x, le, te, y, , t]) => ({ x, le, te, y, t }));
/** the leading edge is sharper than the sections' round nose: over its first 15 cm it reaches 3 cm further forward */
const keen = (out: number) => (_x: number, d: number): readonly [number, number, number] => [out * Math.max(0, 1 - d / (5 * out)) ** 2, 0, 0];
/** where the wing leaves the body's sharp edge, the hinge lines, and where the elevons part */
const ROOT = 1.586, SLAT0 = 2.124, SLAT1 = 4.81, ELEVON0 = 1.262, SPLIT = 2.727, ELEVON1 = 4.845;
const slatHinge = (x: number) => 0.064 + (x - SLAT0) * 1.071;
// prettier-ignore
const CANARDS: number[][] = [
  [1.056, -2.36, -1.547, 0.4185, 0, 0.2, 0], [1.07, -2.5, -1.544, 0.4188, 0, 0.168, 0.004], [1.1, -2.74, -1.538, 0.419, -0.003, 0.1327, 0.01], [1.17, -3.06, -1.523, 0.419, -0.0045, 0.1034, 0.0144], [1.25, -3.014, -1.506, 0.419, -0.0045, 0.103, 0.0144],
  [1.4, -2.829, -1.475, 0.4185, -0.0042, 0.104, 0.0132], [1.55, -2.642, -1.443, 0.4175, -0.0025, 0.1007, 0.0124], [1.7, -2.456, -1.412, 0.4168, -0.0008, 0.0965, 0.012], [1.85, -2.27, -1.38, 0.4168, -0.0008, 0.0885, 0.012], [2, -2.084, -1.349, 0.4168, -0.001, 0.0755, 0.0126], [2.18, -1.861, -1.311, 0.4162, 0, 0.0556, 0.0117], [2.225, -1.79, -1.302, 0.4162, 0, 0.0515, 0.01], [2.255, -1.7, -1.295, 0.4162, 0, 0.049, 0.007],
];
const CANARD: WingStation[] = CANARDS.map(([x, le, te, y, , t]) => ({ x, le, te, y, t }));
const ccol = (k: number) => curve(CANARDS.map((w): P2 => [w[0], w[k]]));
/**
 * The bite out of each canard's rear inner corner, that clears the body's shoulder when the canard turns: its edge goes in from the root
 * and curves out to the trailing edge, and the canard ends there in an upright wall.
 */
function bite(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const E: P2[] = CANARD_BITE.flatMap((p, i, k): P2[] => (i ? [[(k[i - 1][0] + p[0]) / 2, (k[i - 1][1] + p[1]) / 2], p] : [p]));
  const pos = g.attributes.position, ix = g.index, n = ix ? ix.count : pos.count, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const span = E.map(([x, z]): P2 => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n; i += 3) {
      const v = (k: number) => (ix ? ix.getX(i + k) : i + k);
      a.fromBufferAttribute(pos, v(0)); b.fromBufferAttribute(pos, v(1)); c.fromBufferAttribute(pos, v(2));
      const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(d) < 1e-12) continue;
      const p = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / d, q = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / d;
      if (p < -1e-6 || q < -1e-6 || p + q > 1 + 1e-6) continue;
      const y = a.y + p * (b.y - a.y) + q * (c.y - a.y);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    return lo <= hi ? [lo, hi] : [0, 0];
  });
  cut(g, CANARD_BITE.slice(1).map(([x, z], i) => { const [u, w] = CANARD_BITE[i], l = Math.hypot(x - u, z - w), nn = new THREE.Vector3((z - w) / l, 0, -(x - u) / l); return { n: nn, d: nn.x * x + nn.z * z }; }));
  const wall: number[] = [];
  for (let i = 0; i + 1 < E.length; i++) {
    const [p, q, s, t] = [E[i], E[i + 1], span[i], span[i + 1]];
    if (s[0] === s[1] || t[0] === t[1]) continue;
    wall.push(p[0], s[0], p[1], p[0], s[1], p[1], q[0], t[1], q[1], p[0], s[0], p[1], q[0], t[1], q[1], q[0], t[0], q[1]);
  }
  const w = new THREE.BufferGeometry();
  w.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
  w.computeVertexNormals();
  return join([strip(g.index ? g.toNonIndexed() : g), w]);
}
const CANARD_PIVOT = new THREE.Vector3(1.05, 0.417, -2.3);
/** the fin by height above the jet's middle */
const FOOT = 0.745;
const FIN: WingStation[] = ([[0.6, 2.42, 5.87, 0.106], [0.758, 2.44, 5.9, 0.104], [1, 2.7, 5.985, 0.103], [1.15, 2.942, 6.05, 0.105], [1.35, 3.27, 6.13, 0.107], [1.6, 3.655, 6.25, 0.107], [1.9, 4.085, 6.385, 0.1065], [2.2, 4.515, 6.518, 0.1065], [2.5, 4.943, 6.654, 0.11], [2.7, 5.235, 6.755, 0.1165], [2.82, 5.41, 6.81, 0.12]] as const).map(([y, le, te, t]) => ({ x: y - FOOT, le, te, t }));
const RUDDER = { h0: 0.01, h1: 2.8 - FOOT, hinge: (h: number) => 4.857 + h * 0.6366 };
/** the engines' middles */
export const NOZ = { x: 0.5, y: 0, z0: 5.517, z1: 5.932, r0: 0.4455, r1: 0.3235 } as const;

const liveries = new Map<string, Livery>();

/** the pilot's eye: over the head-level display, his helmet a finger's breadth before the head pad */
const EYE = new THREE.Vector3(0, 1.07, -4.14);

export function buildRafale(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = liveryRafale(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color('#707b7f'), bottom: new THREE.Color('#8d989e'), livery: L, roughness: 0.58, metalness: 0.04, seamDepth: 0.0014 });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);

  // --- the body: the nose, the cockpit, the spine behind it over the intakes' gap, the engines' housing, and its end beside the elevons
  const span = (a: number, b: number, step: number) => stations(a, b, Math.max(2, Math.round((b - a) / step)));
  const hull = skin(creased(join([
    loftProfile({ stations: mergeStations([NOSE_Z, -8.086, -8.07, -8.03], span(-7.95, SCREEN_Z, 0.08)), ...LOFTS.nose, capStart: true }),
    loftProfile({ stations: mergeStations(span(SCREEN_Z, TAIL_Z, 0.07), [-4.73, -4.7]), ...LOFTS.cockpit }),
    loftProfile({ stations: span(TAIL_Z, JOIN_Z, 0.05), ...LOFTS.back }),
    loftProfile({ stations: span(JOIN_Z, HINGE_Z, 0.09), ...LOFTS.aft }),
    loftProfile({ stations: span(HINGE_Z, END_Z, 0.06), ...LOFTS.tail }),
    cove(false), stern(),
  ])));
  // (over the shelves that wall stands in the open: it takes a plain field of the paint, out of the coarse occlusion volume's shade)
  {
    const g = strip(cove(true)), at = (g.attributes.position as THREE.BufferAttribute).clone();
    for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) + 3.3);
    skin(g.setAttribute('skin', at));
  }
  v.fuselageSections = sectionsFromProfile(BODY, -8.0, END_Z, 40);

  // --- the intakes, the splitter plates ahead of them and the wall at the back of the gap between plate and body
  const { skin: trunk, rim, duct } = intake();
  const plates = splitter(), wall = gapWall(), face = engineFace();
  const still = face.still.translate(FAN.cx, FAN.cy, FAN.z);
  for (const sx of [-1, 1]) v.addFan(face.blades, pm.duct, FAN.cx * sx, FAN.cy, FAN.z, 30, -1);
  const lipPaint = new THREE.MeshStandardMaterial({ color: 0x78838a, roughness: 0.62, metalness: 0.03 });
  // (grey inside, in shadow within a metre)
  const lit = colorize(creased(duct), (p, c) => {
    const d = Math.max(0, behindLip(Math.abs(p.x), p.y, p.z)), k = 0.046 * Math.exp(-d / 0.55) + 0.0035;
    c.setRGB(k * 0.96, k, k * 1.02);
  });
  const cowls: THREE.Mesh[] = [];
  for (const m of [(g: THREE.BufferGeometry) => g, mirror]) {
    cowls.push(skin(m(creased(trunk))));
    v.addMesh(m(creased(rim)), lipPaint);
    skin(join([...plates.map((g) => m(creased(g))), m(wall), ...seals().map(m)]));
    v.addMesh(join([m(lit), m(still)]), pm.duct);
  }

  // --- the canopy: windscreen, one clear bubble behind the bow, and the painted tail behind the hoop
  v.cockpitEye.copy(EYE);
  buildCanopy(v, CANOPY, BOW_Z, []);
  {
    const glass = v.canopy!, far = glass.children[0] as THREE.Mesh;
    glass.geometry = glassSheet(GLASS_Z, FRAMES.tail, 60);
    far.geometry = glass.geometry;
    const o = { absorb: 0.25, haze: 0.01, smudge: 0.3 }, p = { color: '#9aa4a6', roughness: 0.03, metalness: 0, envMapIntensity: 1.5 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
    // (the painted tail's edge runs slanting up: the rear body's first hand's breadth gives way to the glass over it)
    const rear = (y: number) => Math.max(TAIL_Z, FRAMES.tail(y));
    skin(glassSheet(FRAMES.tail, rear, 14, 0.0005));
    // (and its rear edge tucks in under the spine)
    skin(glassSheet((y) => rear(y) - 0.004, (y) => rear(y) + 0.02, 2, [0.0002, -0.002, -0.004]));
    const Y = [0.9, 0.94, 0.9875, 1.02, 1.05, 1.08];
    for (let i = 0; i + 1 < Y.length; i++) {
      const [y0, y1] = [Y[i], Y[i + 1]], z0 = FRAMES.tail(y0), m = (FRAMES.tail(y1) - z0) / (y1 - y0), l = Math.hypot(1, m);
      cut(hull.geometry, [{ n: new THREE.Vector3(0, 1, 0), d: y1 }, { n: new THREE.Vector3(0, -1, 0), d: -y0 }, { n: new THREE.Vector3(0, 0, -1), d: -(TAIL_Z - 0.001) }, { n: new THREE.Vector3(0, -m / l, 1 / l), d: (z0 - m * y0) / l }]);
    }
    v.addMesh(strip(tailWall()), new THREE.MeshStandardMaterial({ color: 0x2b2d2e, roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide }));
    const band = (a: (y: number) => number, b: (y: number) => number, h: number) => glassSheet(a, b, [0, 0.05, 0.5, 0.95, 1], [0.001, h, h, h, 0.001]);
    skin(join([band(FRAMES.bow[0], FRAMES.bow[1], 0.006), band(FRAMES.hoop[0], FRAMES.hoop[1], 0.004)].map((g) => strip(g))));
    // (a rounded finger on either side of the hoop, pointing forward along the glass)
    skin(strip(glassSheet((y) => FRAMES.hoop[0](y) - 0.115 * Math.sqrt(Math.max(0, 1 - ((y - 0.935) / 0.042) ** 2)), (y) => FRAMES.hoop[0](y) + 0.004, 10, -0.004, 24)));
    const frame = v.hideInCockpit[v.hideInCockpit.length - 1] as THREE.Mesh;
    frame.geometry.dispose();
    const off = (f: (y: number) => number, d: number) => (y: number) => f(y) + d;
    frame.geometry = join([band(off(FRAMES.tail, -0.012), off(FRAMES.tail, 0.004), 0.004)]);
  }
  addPilot(v, EYE, 0.5, { style: 'eu', stick: 'side', martinBaker: true, own: true, seatless: true });
  // (the seat pan is 72 cm under the glass here: the pilot sits a size smaller than in the American jets)
  v.body.getObjectByName('pilot')!.scale.setScalar(0.9);
  buildCockpitRafale(v);

  // --- the wing: slats in two lengths, and two elevons
  const panels = wingPanels(
    WING,
    [
      { x0: SLAT0, x1: SLAT1, hinge: slatHinge, kind: 'lef', maxDeg: 20, leading: true },
      { x0: ELEVON0, x1: SPLIT - 0.004, hinge: () => HINGE_Z + 0.004, kind: 'flap', maxDeg: 25 },
      { x0: SPLIT + 0.004, x1: ELEVON1, hinge: () => HINGE_Z + 0.004, kind: 'aileron', maxDeg: 25 },
    ],
    { chordPts: 36, thickPos: 0.36, droop: DROOP, droopChord: 0.4, washDrop: (x) => -RISE(x), edge: keen(0.03), tip: 'flat' },
  );
  const fixed = uncapped(panels.fixed);
  const wings: [THREE.Mesh, THREE.Mesh] = [skin(fixed), skin(mirror(fixed))];
  for (const kind of ['lef', 'flap', 'aileron'] as const) {
    const run = panels.moving.filter((m) => m.kind === kind), own = strip(creased(join(run.map((m) => m.geo)))), geo = kind === 'aileron' ? join([own, strip(fairing(HINGE_Z + 0.012, 4.43))]) : own, h = run[0].hinge, a0 = run[0].axis;
    for (const side of [1, -1] as const) {
      const g = stamp(side > 0 ? geo.clone() : mirror(geo)), a = a0.clone();
      if (kind === 'aileron') hung(g, own.attributes.position.count);
      if (side < 0) a.x = -a.x;
      if (kind === 'lef') a.negate(); // (the slats droop; about the shared axis they would swing up)
      v.addSurface(g, paint, new THREE.Vector3(h.x * side, h.y, h.z), side > 0 ? a : a.negate(), kind, side, run[0].maxDeg);
    }
  }

  // --- the canards, all-moving
  const canard = creased(wing({ sections: CANARD, chordPts: 26, spanSub: 7, tip: 'round', thickPos: 0.32, droop: ccol(6), droopChord: 0.2, washDrop: ccol(4), edge: keen(0.035) })), canardCut = bite(canard);
  // (painted out beside the wings, or their marks show on the body under them too; there the coarse occlusion volume is open sky as well)
  const open = (g: THREE.BufferGeometry) => { const at = (stamp(g).attributes.skin as THREE.BufferAttribute).clone(); for (let i = 0; i < at.count; i++) at.setXYZ(i, at.getX(i) + Math.sign(at.getX(i)) * CANARD_FIELD, at.getY(i) + 1.3, at.getZ(i)); return g.setAttribute('skin', at); };
  for (const side of [1, -1] as const) v.addSurface(open(side > 0 ? canardCut.clone() : mirror(canardCut)), paint, new THREE.Vector3(CANARD_PIVOT.x * side, CANARD_PIVOT.y, CANARD_PIVOT.z), new THREE.Vector3(1, 0, 0), 'canard', side, 24);

  // no brake panels on this jet: with the air brake out the canards' trailing edges come up, and the elevons work against each other, the outer
  // ones up and the inner ones down (film of its landings; GUESS: how many degrees)
  v.surfaceBrake = { canard: -30, aileron: -20, flap: 20 };

  // --- the fin with its rudder
  const fin = finPanels(FIN, RUDDER, finMatrix(0, FOOT, 0, 1), { chordPts: 32, thickPos: 0.36, sink: 0 });
  skin(fin.fixed);
  v.addSurface(stamp(fin.rudder.geo), paint, fin.rudder.hinge, fin.rudder.axis, 'rudder', 0, 25);

  // --- engines
  for (const sx of [-1, 1]) {
    const nz = nozzleRafale({ cx: NOZ.x * sx, cy: NOZ.y, z0: NOZ.z0, z1: NOZ.z1, r0: NOZ.r0, r1: NOZ.r1 });
    const nzOut = v.addMesh(nz.outer, nz.mat);
    const nzIn = v.addMesh(nz.inner, pm.nozzleIn);
    nzIn.userData.detail = true;
    v.morphNozzle(nzOut, nzIn);
    // (the flame stands in the inner petals, whose end is well inside the outer ones)
    v.nozzles.push({ pos: new THREE.Vector3(NOZ.x * sx, NOZ.y, NOZ.z0 + 0.25), radius: 0.31, depth: 1.18, area: nz.area, softRoot: true });
  }
  v.buildFlames(PLUMES.m88);

  // --- landing gear
  const { gear } = SPECS.RAFALE, pin = (p: readonly [number, number, number]) => new THREE.Vector3(...p);
  buildGearSet(v, {
    nose: { top: pin(PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), r: WHEELS.nose.r, w: WHEELS.nose.w, twin: true, retract: 'forward', doors: false },
    mains: { top: pin(PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), r: WHEELS.main.r, w: WHEELS.main.w, retract: 'forward', outboard: 0, doors: false },
    lead: true,
    doorColor: '#8e979b',
  });
  // (the details first: the aerial under the nose goes with the door it stands on)
  buildDetailsRafale(v, skin, { hull, cowl: cowls[0], wings, paint, wingAt: wle });
  buildGearRafale(v, paint);
}

/** the wall the elevons' inner ends run along ahead of their hinge: the body is narrower behind it */
function cove(upper: boolean): THREE.BufferGeometry {
  const [a, b] = hingeRings(), pos: number[] = [], n = a.length;
  for (let i = 0; i < n; i++) {
    const p = a[i], q = a[(i + 1) % n], r = b[i], s = b[(i + 1) % n];
    if ((p[1] + q[1] + r[1] + s[1]) / 4 > 0.03 !== upper) continue;
    for (const [x, y] of [p, q, r, q, s, r]) pos.push(x, y, HINGE_Z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i));
  g.computeVertexNormals();
  return g;
}

/** the body's end wall round the two nozzles */
function stern(): THREE.BufferGeometry {
  const s = new THREE.Shape(bodyRing(END_Z).map(([x, y]) => new THREE.Vector2(x, y)));
  for (const k of [-1, 1]) s.holes.push(new THREE.Path().absarc(NOZ.x * k, NOZ.y, 0.44, 0, Math.PI * 2, true) as THREE.Path);
  return new THREE.ShapeGeometry(s, 24).translate(0, 0, END_Z);
}

/** the wing outboard of the body's edge, without the end walls inside it: where two stretches meet, hidden walls bend the light along the joint */
function uncapped(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g, p = src.getAttribute('position'), pos: number[] = [], same = (a: number, b: number) => Math.abs(a - b) < 1e-5;
  for (let i = 0; i < p.count; i += 3) {
    const x = p.getX(i), z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, xm = (x + p.getX(i + 1) + p.getX(i + 2)) / 3;
    if (xm < ROOT - 0.05) continue;
    if (same(x, p.getX(i + 1)) && same(x, p.getX(i + 2)) && x < 4.86 && z > (x > SLAT0 + 0.01 && x < SLAT1 - 0.01 ? slatHinge(x) : -9) - 0.05 && z < HINGE_Z + 0.02 && !(same(x, SLAT0) && z < slatHinge(x)) && !(same(x, SLAT1) && z < slatHinge(x))) continue;
    for (let j = i; j < i + 3; j++) pos.push(p.getX(j), p.getY(j), p.getZ(j));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(Array.from({ length: pos.length / 3 }, (_, i) => i));
  return creased(out);
}

/** the engine's face at the end of the duct: a round nose, the fixed vanes from it out to the duct, and the fan's own blades dark behind them */
function engineFace(): { still: THREE.BufferGeometry; blades: THREE.BufferGeometry } {
  const r = FAN.r, tinted = (g: THREE.BufferGeometry, k: number) => colorize(strip(g), (_p, c) => c.setRGB(k, k, k * 1.03));
  const g = [
    tinted(lathe([[0.001, -0.17], [0.03, -0.162], [0.055, -0.138], [0.072, -0.1], [0.08, -0.05], [0.08, 0]], 24), 0.1),
    tinted(new THREE.RingGeometry(0.075, r + 0.01, 40).rotateY(Math.PI).translate(0, 0, -0.004), 0.004),
  ];
  const turning: THREE.BufferGeometry[] = [];
  for (const [n, thick, deep, turn, at, k] of [[30, 0.004, 0.06, 0.75, -0.03, 0.03], [15, 0.007, 0.06, 0, -0.1, 0.07]]) for (let i = 0; i < n; i++) {
    (turn ? turning : g).push(tinted(new THREE.BoxGeometry(r - 0.075, thick, deep).rotateX(turn).translate(0.075 + (r - 0.075) / 2, 0, at).rotateZ((i / n) * Math.PI * 2), k));
  }
  return { still: join(g), blades: join(turning) };
}
