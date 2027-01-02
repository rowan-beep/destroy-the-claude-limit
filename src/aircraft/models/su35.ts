// Sukhoi Su-35S: 21.9 m long, 15.3 m over its wingtip pods, 5.9 m tall. One seat under a tall bubble, its infrared ball ahead of the
// windscreen to the right; a wide lifting body that runs out into long strakes; two engines far apart in boxes of their own, each behind a
// raked intake with a ramp; two upright fins on booms outside them; tailplanes that move whole; a long tail sting; two AL-41F1S nozzles that
// swivel. There is no air brake on its back, unlike the earlier ones of its family: the rudders splay to slow it down.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section } from './builder';
import { P2, P3, lathe, strip, join as joinAll, mirror, stamp, Livery, skinMaterial, colorize } from './kit';
import { partMaterials, acrylic } from './parts';
import { buildCanopy, buildGearSet, sectionsFromProfile, setMainWing } from './common';
import { buildGearSu35, dentDuct, PINS, WHEELS } from './su35Gear';
import { nozzleSu35 } from './nozzles';
import { buildCockpitSu35, EYE } from './su35Cockpit';
import { buildDetailsSu35 } from './su35Details';
import { liverySu35, SU35_TOP, SU35_BOTTOM, POD_SHEET, BAY_WALL } from './su35Paint';
import { SPECS } from '../specs';
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
import { hull, flaperonRoot, hoop, sheet, FAN, stretch, creased, wing, wingPoint, stabPoint, stabRoot, STAB_X, fin, finPoint, finFoot, finDepth, foilAt, depthOf, lefHinge, flapHinge, outline, glassFoot, glassTop, ventralPoint, ENGINE, END_Z, NOSE_Z, WING_IN, LEF, FLAPERON, RUDDER, FIN_FOOT, FIN_X, BOW, BOW_Z } from './su35Shape';
import { PLUMES } from './plume';

const liveries = new Map<string, Livery>();
const plain = new Map<string, Livery>();

/** The markings, the radome and the bare metal alone (under a paint job of the player's own). */
export function su35PlainLivery(team: string): Livery {
  let L = plain.get(team);
  if (!L) {
    L = liverySu35(team, false);
    plain.set(team, L);
  }
  return L;
}

/** the glass as the cockpit's fittings know it */
const CANOPY: Section[] = [-8.9, -8.7, -8.4, -8.1, -7.8, -7.5, -7.2, -6.9, -6.6, -6.3, -6, -5.86].map((z) => { const f = glassFoot(z), t = glassTop(z); return { z, w: Math.max(0.02, f.w), top: Math.max(0.01, t - f.y), bot: 0.02, y: f.y, n: 2.1 }; });
/** the tailplanes turn about a line across the body here (GUESS: its place along the boom; the model has no hinge drawn) */
export const STAB_PIVOT = new THREE.Vector3(2.25, -0.3, 5.3);
/** the nozzles: their gimbals' middle, their length and their mouths */
export const NOZ = { x: ENGINE.x, y: -0.207, z: ENGINE.z, l: 1.272, r0: 0.617, r1: 0.55, droop: 0.027 } as const;

const spread = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const every = (a: number, b: number, d: number) => spread(a, b, Math.max(1, Math.round((b - a) / d)));

/** the engine's face at the end of the duct: a round nose, the fan's broad blades and the dark behind them */
function fanFace(): { still: THREE.BufferGeometry; blades: THREE.BufferGeometry } {
  const r = FAN.r, hub = 0.128, paint = (g: THREE.BufferGeometry, k: number) => colorize(strip(g), (_p, c) => c.setRGB(k, k, k * 1.02)), g = [
    paint(lathe([0, 0.18, 0.36, 0.54, 0.72, 0.88, 1].map((u): P2 => [Math.max(0.001, hub * Math.sin(u * 1.62)), -0.16 - hub * Math.cos(u * 1.62)]).concat([[hub, 0.02]]), 28), 0.055),
    paint(new THREE.RingGeometry(0.05, r + 0.02, 44).rotateY(Math.PI).translate(0, 0, 0.055), 0.004),
  ];
  const turning: THREE.BufferGeometry[] = [];
  // each blade turns from flat at its root to steep at its tip
  for (let i = 0; i < 23; i++) {
    const w = (i / 23) * Math.PI * 2, blade = sheet(range(6, (k) => { const u = k / 5, q = hub - 0.01 + (r + 0.006 - hub) * u, a = 0.55 + 0.55 * u, half = 0.034 + 0.014 * u; return [-1, 0, 1].map((e): P3 => [q, e * half * Math.sin(a), -0.05 + e * half * Math.cos(a) + (e ? 0 : 0.004)]); }));
    turning.push(paint(blade.rotateZ(w), 0.045));
  }
  return { still: joinAll(g).translate(FAN.x, FAN.y, FAN.z), blades: joinAll(turning) };
}

export function buildSu35(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = liverySu35(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color(SU35_TOP), bottom: new THREE.Color(SU35_BOTTOM), livery: L, roughness: 0.5, metalness: 0.05, finSheet: POD_SHEET, plainWall: BAY_WALL, openSide: [-2.7, 8.4, -0.35, 0.66] });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);
  const pair = (g: THREE.BufferGeometry) => { skin(g); skin(mirror(g)); };

  // --- the body with the fixed part of its wings, the two intakes under it and the engines' rings behind
  const body = hull();
  skin(body.skin);
  skin(body.tail);
  v.fuselageSections = sectionsFromProfile((z) => outline(z), NOSE_Z + 0.1, END_Z - 0.05, 46);
  v.addMesh(colorize(dentDuct(body.duct), (p, c) => { const k = 0.085 * Math.exp(-((Math.max(0, p.z + 3.3) / 1.9) ** 1.4)) + 0.014; c.setRGB(k * 0.96, k, k * 1.03); }), pm.duct);
  { const g = fanFace(); v.addMesh(joinAll([mirror(g.still), g.still]), pm.duct); for (const s of [-1, 1]) v.addFan(g.blades, pm.duct, FAN.x * s, FAN.y, FAN.z, 23); }
  v.addMesh(body.slot, new THREE.MeshStandardMaterial({ color: 0x4d5a63, roughness: 0.8, side: THREE.DoubleSide })).userData.detail = true;
  v.rudderBrake = 0.75;

  // --- the canopy: windscreen and one long hood, the bow between them
  v.cockpitEye.copy(EYE);
  buildCanopy(v, CANOPY, BOW_Z, []);
  {
    const arch = v.hideInCockpit.pop() as THREE.Mesh;
    arch.geometry.dispose();
    arch.removeFromParent();
    const glass = v.canopy!, far = glass.children[0] as THREE.Mesh;
    glass.geometry = body.glass(0.001);
    far.geometry = glass.geometry;
    const o = { absorb: 0.3, haze: 0.012, smudge: 0.35 }, p = { color: '#a5a295', roughness: 0.03, metalness: 0, envMapIntensity: 1.5 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
    // (from the seat, the cockpit's own bow stands in its place)
    v.hideInCockpit.push(skin(creased(hoop(BOW[0], BOW[1], [-0.016, 0.006, 0.0085, 0.006, -0.016], 48, 0, [0, 0.03, 0.5, 0.97, 1]))));
  }
  addPilot(v, EYE.clone(), 0.32, { style: 'ru', stick: 'center', martinBaker: true, own: true, seatless: true });
  buildCockpitSu35(v);

  // --- the wing's moving parts: one leading-edge flap and one flaperon a side
  const root = flaperonRoot();
  setMainWing([WING_IN, 3.2, 4.5, 6, 7.3].map((x) => { const [a, b] = foilAt(wing, x, 0.42), le = wing.le(x), te = wing.te(x); return { x, le, te, y: (a + b) / 2, t: (b - a) / (te - le) }; }));
  const mid = (x: number, z: number, k: number) => { const [a, b] = foilAt(wing, x, depthOf(wing, x, z)); return a + (b - a) * k; };
  const hinge = (k: number, x0: number, x1: number, z: (x: number) => number) => { const at = (x: number) => new THREE.Vector3(x, mid(x, z(x), k), z(x)); const a = at(x0); return { a, axis: at(x1).sub(a).normalize() }; };
  const moving = (g: THREE.BufferGeometry, a: THREE.Vector3, axis: THREE.Vector3, kind: 'lef' | 'flaperon' | 'stab', deg: number) => {
    for (const s of [1, -1] as const) {
      const x = axis.clone();
      if (s < 0) x.x = -x.x;
      if (kind === 'lef') x.negate(); // (the leading edge goes down)
      v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), s > 0 ? x : x.negate(), kind, s, deg);
    }
  };
  {
    const h = hinge(0.35, LEF[0], LEF[1], lefHinge), f = hinge(0.5, FLAPERON[0], FLAPERON[1], (x) => flapHinge(x) + 0.05);
    moving(creased(stretch(wingPoint, every(LEF[0], LEF[1] - 0.005, 0.2), () => 0, (x) => depthOf(wing, x, lefHinge(x) - 0.012), { n: 16 })), h.a, h.axis, 'lef', 30);
    moving(creased(joinAll([stretch(wingPoint, every(FLAPERON[0], FLAPERON[1] - 0.006, 0.2), (x) => depthOf(wing, x, flapHinge(x) + 0.05), () => 1, { n: 18, nose: 0.045 }), root.moving])), f.a, f.axis, 'flaperon', 35);
    pair(creased(root.fixed));
  }

  // --- the tailplanes, moving whole
  moving(creased(joinAll([stretch(stabPoint, every(STAB_X[0], STAB_X[1], 0.16), () => 0, () => 1, { n: 24, ends: [true, true] }), stabRoot()])), STAB_PIVOT, new THREE.Vector3(1, 0, 0), 'stab', 20);

  // --- the fins with their rudders, on the booms' outer edge; the ventral fins under them
  {
    const R0 = RUDDER.y0, R1 = RUDDER.y1, hz = RUDDER.front;
    pair(creased(joinAll([
      stretch(finPoint, [FIN_FOOT, ...every(R0, R1, 0.18)], () => 0, (y) => finDepth(y, hz(y)), { n: 24, ends: [false, false] }),
      stretch(finPoint, [R1, 2.75, 2.98, 3.2, 3.33, 3.46, 3.56, 3.59, 3.607, 3.616, 3.62], () => 0, () => 1, { n: 30, ends: [true, false] }),
      finFoot(),
    ])));
    const at = (y: number) => new THREE.Vector3(FIN_X, y, RUDDER.hinge(y) + 0.05), a = at(R0), axis = at(R1).sub(a).normalize(), g = creased(stretch(finPoint, every(R0 + 0.006, R1 - 0.008, 0.18), (y) => finDepth(y, hz(y) + 0.05), () => 1, { n: 14, nose: 0.045 }));
    for (const s of [1, -1] as const) v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), axis.clone(), 'rudder', s, 25);
    pair(creased(stretch(ventralPoint, [0.33, 0.5, 0.7, 0.95, 1.05, 1.15, 1.24, 1.268, 1.282, 1.292, 1.3], () => 0, () => 1, { n: 22, ends: [false, false] })));
  }

  // --- dark seals inside the slots of the flaps and rudders: nothing shows through; and strips close under the skin beside the flaperons' and rudders' noses
  {
    const spread = (a: number, b: number, n: number) => range(n + 1, (i) => a + ((b - a) * i) / n), at = (x: number, z: number, k = 0.5): P3 => [x, mid(x, z, k), z];
    const along = (x0: number, x1: number, z: (x: number) => number, d0: number, d1: number, n: number) => sheet(spread(x0, x1, n).map((x) => [at(x, z(x) + d0), at(x, z(x) + d1)]));
    const ends = (x0: number, x1: number, z0: (x: number) => number, z1: (x: number) => number) => sheet(spread(0, 1, 14).map((t) => [x0, x1].map((x) => at(x, z0(x) + (z1(x) - z0(x)) * t))));
    const [L0, L1] = LEF, [F0, F1] = FLAPERON, hz = RUDDER.front, le = (x: number) => wing.le(x) + 0.02, te = (x: number) => wing.te(x) - 0.012;
    const up = sheet(spread(RUDDER.y0 - 0.006, RUDDER.y1 + 0.006, 12).map((y) => [-0.02, 0.05].map((d): P3 => [FIN_X, y, hz(y) + d]))), across = (y: number) => sheet(spread(0, 1, 8).map((t) => { const z = hz(y) + (fin.te(y) - 0.02 - hz(y)) * t; return [[FIN_X, y - 0.012, z], [FIN_X, y + 0.012, z]] as P3[]; }));
    // (upright across the slot's inner end, beside the body)
    const shut = sheet([-0.07, -0.03, 0, 0.012].map((d) => { const x = L0 - 0.004, z = lefHinge(L0) + d, [a, b] = foilAt(wing, L0, depthOf(wing, L0, z)); return [[x, a + 0.0015, z], [x, b - 0.0015, z]] as P3[]; }));
    const dark = joinAll([along(L0, L1, lefHinge, -0.034, 0.014, 26), along(F0, F1, flapHinge, -0.012, 0.055, 22), root.seal, ends(F1 - 0.01, F1 + 0.006, flapHinge, te), ends(L0 - 0.02, L0 + 0.01, le, lefHinge), shut, ends(L1 - 0.008, L1 + 0.006, le, lefHinge), up, across(RUDDER.y0), across(RUDDER.y1)]);
    // (a hair below the skin on both faces, stopping short of the hinge's own line, which turns inside them)
    const face = (k: 0 | 1) => sheet(spread(F0 + 0.006, F1 - 0.004, 24).map((x) => [-0.004, 0.038].map((d): P3 => { const z = flapHinge(x) + d, y = foilAt(wing, x, depthOf(wing, x, z))[k]; return [x, y + (k ? -0.0012 : 0.0012), z]; })));
    const side = (s: 0 | 1) => sheet(spread(RUDDER.y0 + 0.004, RUDDER.y1 - 0.004, 14).map((y) => [-0.004, 0.038].map((d): P3 => { const z = hz(y) + d, p = finPoint(y, finDepth(y, z))[s]; return [p[0] + (s ? -0.0012 : 0.0012), y, z]; })));
    const tone = (hex: number) => { const q = new THREE.Color(hex); return (_p: THREE.Vector3, c: THREE.Color) => void c.copy(q); }, both = (g: THREE.BufferGeometry, hex: number) => colorize(joinAll([g, mirror(g)]), tone(hex));
    v.addMesh(joinAll([both(dark, 0x202326), both(face(0), 0x94a8b2), both(joinAll([face(1), side(0), side(1)]), 0x5b636b)]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })).userData.detail = true;
  }

  buildDetailsSu35(v, skin);

  // --- the engines: nozzles that swivel on gimbals
  for (const sx of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(NOZ.x * sx, NOZ.y, NOZ.z);
    v.body.add(pivot);
    // (at rest it points a degree and a half down)
    const rest = new THREE.Group();
    rest.rotation.x = NOZ.droop;
    pivot.add(rest);
    const nz = nozzleSu35({ cx: 0, cy: 0, z0: 0, z1: NOZ.l, r0: NOZ.r0, r1: NOZ.r1, floor: 0.15 });
    const nzOut = v.addMesh(nz.outer, nz.mat, rest), nzIn = v.addMesh(nz.inner, pm.nozzleIn, rest);
    nzIn.userData.detail = true;
    v.morphNozzle(nzOut, nzIn);
    v.nozzles.push({ pos: new THREE.Vector3(0, -NOZ.droop * (NOZ.l - 0.05), NOZ.l - 0.05), radius: 0.46, parent: pivot, depth: 2.05, area: nz.area });
    v.vectoring.push({ pivot, side: sx });
  }
  v.buildFlames(PLUMES.al41);

  // --- landing gear
  const { gear } = SPECS.SU35;
  buildGearSet(v, {
    nose: { top: new THREE.Vector3(...PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), r: WHEELS.nose.r, w: WHEELS.nose.w, twin: true, retract: 'forward', doors: false },
    mains: { top: new THREE.Vector3(...PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), r: WHEELS.main.r, w: WHEELS.main.w, retract: 'forward', outboard: 0.1, doors: false },
    doorColor: '#9fb3c0',
  });
  buildGearSu35(v, paint);
}
