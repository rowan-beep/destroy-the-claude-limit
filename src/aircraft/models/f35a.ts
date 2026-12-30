// Lockheed Martin F-35A Lightning II: 15.67 m long, 10.7 m span, 4.38 m tall. A short pointed nose with a sharp edge all round it, the
// EOTS's faceted window under its chin; one smoked canopy with its frame bow inside, ahead of the pilot; a high broad back that runs from
// behind the glass to the engine; slanting four-sided intakes behind a bump on the body's wall; the wing at the height of the body's edge;
// one round engine between two tail booms that carry the canted fins and the all-moving tailplanes.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section } from './builder';
import { P2, join as joinAll, mirror, stamp, Livery, skinMaterial, colorize } from './kit';
import { partMaterials, acrylic } from './parts';
import { buildCanopy, buildGearSet, sectionsFromProfile, setMainWing } from './common';
import { nozzleF135 } from './nozzles';
import { livery35, FIN_SHEET } from './f35aPaint';
import { buildDetails35 } from './f35aDetails';
import { buildCockpit35 } from './f35aCockpit';
import { buildBays35 } from './f35aBays';
import { buildGunDoor } from './gunDoor';
import { buildGear35, PINS, WHEELS } from './f35aGear';
import { SPECS } from '../specs';
import { hull, sheet, endTeeth, tailEnd, tongue, wingAt, stretch, creased, wingFixed, wingFlap, stabPoint, finPoint, finDepth, depthOf, foilAt, wing, flapHinge, outline, glassFoot, glassTop, FLAP_IN, ROOT, TIP, STAB_X, RUDDER, NOSE_Z, END_Z, P3line } from './f35aShape';
import { PLUMES } from './plume';

const liveries = new Map<string, Livery>();

/** the pilot's eye */
const EYE = new THREE.Vector3(0, 0.92, -4.64);
/** the glass as the cockpit's fittings know it */
const CANOPY: Section[] = [-6.17, -6.05, -5.85, -5.6, -5.3, -5, -4.7, -4.4, -4.1, -3.8, -3.6, -3.45, -3.35].map((z) => { const f = glassFoot(z), t = glassTop(z); return { z, w: Math.max(0.02, f.w), top: Math.max(0.01, t - f.y), bot: 0.02, y: f.y, n: 1.9 }; });
const BOW_Z = -5.16;

/** the wing's hinge lines: the leading-edge flap's, and the flaperon's (the body's, f35aShape.ts); how far the flaperon reaches */
export const LEF_HINGE = (x: number) => 0.39 + ((x - 2.375) * (2.265 - 0.39)) / (5.34 - 2.375);
export const FLAP_OUT = 4.84;
/** the tailplanes turn about a line across the booms here */
export const STAB_PIVOT = new THREE.Vector3(1.55, 0.03, 6.05);
/** the engine's middle and the nozzle's length */
export const NOZ = { y: -0.06, z0: 5.35, z1: 6.0775, r0: 0.688, r1: 0.478 } as const;

const spread = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

export function buildF35A(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = livery35(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color('#5f6368'), bottom: new THREE.Color('#62666b'), livery: L, roughness: 0.52, metalness: 0.2, finSheet: FIN_SHEET, plainWall: { x: 1.2, z0: -3.8, z1: -2.6, y: 0.22, at: [-3.95, -0.3] }, openSide: [3.5, 7.4, 0.02, 0.85] });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);
  const pair = (g: THREE.BufferGeometry) => { skin(g); skin(mirror(g)); };

  // --- the body, with the intakes and the tail booms
  const body = hull();
  const hullMesh = skin(body.skin);
  v.fuselageSections = sectionsFromProfile((z) => outline(z).map(([x, y]): P2 => [Math.min(x, 1.75), y]), NOSE_Z + 0.2, END_Z - 0.05, 40);
  // (the body's coat runs on inside, dark within a metre)
  v.addMesh(colorize(body.duct, (p, c) => { const s = Math.min(1, Math.max(0, (Math.abs(p.x) - 1) / 0.4)), k = (0.095 + 0.055 * s) * Math.exp(-((Math.max(0, p.z + 3.2 + 0.5 * s) / (0.42 + 0.4 * s)) ** 1.2)) + 0.004; c.setRGB(k * 0.96, k, k * 0.98); }), pm.duct);

  // --- the canopy
  v.cockpitEye.copy(EYE);
  buildCanopy(v, CANOPY, BOW_Z, []);
  {
    // (its frame is inside this one: f35aCockpit.ts)
    const arch = v.hideInCockpit.pop() as THREE.Mesh;
    arch.geometry.dispose();
    arch.removeFromParent();
    const glass = v.canopy!, far = glass.children[0] as THREE.Mesh;
    glass.geometry = body.glass(0.002);
    far.geometry = glass.geometry;
    const o = { absorb: 1.0, haze: 0.015, smudge: 0.5 }, p = { color: '#6e675c', roughness: 0.05, metalness: 0.4, envMapIntensity: 1.6 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
  }
  addPilot(v, EYE.clone(), 0.28, { style: 'us', stick: 'side', martinBaker: true, own: true, seatless: true, ankle: [-1.028, -0.61] });
  buildCockpit35(v);

  // --- the wing: one leading-edge flap and one flaperon a side
  const span = (a: number, b: number) => [...spread(a, Math.min(b, 2.75), Math.max(1, Math.round((Math.min(b, 2.75) - a) / 0.05))), ...spread(2.75, b, Math.round((b - 2.75) / 0.2)).slice(1)];
  const lef = (x: number) => depthOf(wing, x, LEF_HINGE(x)), trail = (d: number) => (x: number) => depthOf(wing, x, flapHinge(x) + d);
  pair(creased(stretch(wingFixed, span(ROOT, FLAP_OUT), lef, trail(0), { n: 24, nose: 0.03, ends: [false, true] })));
  pair(creased(stretch(wingFixed, spread(FLAP_OUT, TIP, 4), lef, () => 1, { n: 24, nose: 0.03, ends: [true, true] })));
  setMainWing([ROOT, 2.9, 3.6, 4.4, TIP].map((x) => { const [a, b] = foilAt(wing, x, 0.42), le = wing.le(x), te = wing.te(x); return { x, le, te, y: (a + b) / 2, t: (b - a) / (te - le) }; }));
  const hinge = (p: P3line, x0: number, x1: number, z: (x: number) => number) => { const at = (x: number) => new THREE.Vector3(x, p(x), z(x)); const a = at(x0); return { a, axis: at(x1).sub(a).normalize() }; };
  const moving = (g: THREE.BufferGeometry, a: THREE.Vector3, axis: THREE.Vector3, kind: 'lef' | 'flaperon' | 'stab', deg: number) => {
    for (const s of [1, -1] as const) {
      const x = axis.clone();
      if (s < 0) x.x = -x.x;
      if (kind === 'lef') x.negate(); // (the leading edge goes down)
      v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), s > 0 ? x : x.negate(), kind, s, deg);
    }
  };
  const mid = (x: number, z: number, k: number) => { const [a, b] = foilAt(wing, x, depthOf(wing, x, z)); return a + (b - a) * k; };
  {
    const h = hinge((x) => mid(x, LEF_HINGE(x), 0.5), ROOT, TIP, LEF_HINGE);
    moving(creased(stretch(wingFixed, span(ROOT + 0.006, TIP), () => 0, (x) => depthOf(wing, x, LEF_HINGE(x) - 0.012), { n: 14 })), h.a, h.axis, 'lef', 25);
    const f = hinge((x) => mid(Math.max(x, 2.6), flapHinge(x), 0.5), FLAP_IN, FLAP_OUT, (x) => flapHinge(x) + 0.05);
    moving(creased(stretch(wingFlap, [...spread(FLAP_IN + 0.012, 2.6, 20), ...spread(2.6, FLAP_OUT - 0.008, 10).slice(1)], trail(0.055), () => 1, { n: 18, nose: 0.048 })), f.a, f.axis, 'flaperon', 25);
  }

  // --- dark seals inside the slots of the flaps and rudders: nothing shows through
  {
    const across = (p: (t: number, dz: number) => [number, number, number], d0: number, d1: number, n: number) => sheet(spread(0, 1, n).map((t) => [p(t, d0), p(t, d1)]));
    const flat = (x0: number, x1: number, z: (x: number) => number) => (t: number, d: number): [number, number, number] => { const x = x0 + (x1 - x0) * t; const [a, b] = wingAt(x, z(x) + 0.05, z !== LEF_HINGE); return [x, (a + b) / 2, z(x) + d]; };
    const upright = (t: number, d: number): [number, number, number] => { const y = RUDDER.y0 - 0.01 + (RUDDER.y1 + 0.006 - RUDDER.y0) * t, [a, b] = finPoint(y, finDepth(y, RUDDER.hinge(y) + d)); return [(a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2]; };
    const ends = (x0: number, x1: number, z0: (x: number) => number, z1: (x: number) => number, flap: boolean) => sheet(spread(0, 1, 16).map((t) => [x0, x1].map((x): [number, number, number] => { const z = z0(x) + (z1(x) - z0(x)) * t, [a, b] = wingAt(x, z, flap); return [x, (a + b) / 2, z]; })));
    const seals = joinAll([across(flat(ROOT, TIP - 0.004, LEF_HINGE), -0.03, 0.02, 24), across(flat(FLAP_IN + 0.012, FLAP_OUT, flapHinge), -0.01, 0.035, 24), across(upright, -0.01, 0.035, 12), tongue(),
      // (and at the flaps' ends)
      ends(FLAP_OUT - 0.012, FLAP_OUT + 0.004, (x) => flapHinge(x), (x) => wing.te(x) - 0.012, true), ends(FLAP_IN - 0.004, FLAP_IN + 0.018, (x) => flapHinge(x), (x) => wing.te(x) - 0.012, true), ends(ROOT, ROOT + 0.012, (x) => wing.le(x) + 0.012, LEF_HINGE, false)]);
    v.addMesh(joinAll([seals, mirror(seals)]), new THREE.MeshStandardMaterial({ color: 0x222426, roughness: 0.9, side: THREE.DoubleSide })).userData.detail = true;
  }

  // --- the all-moving tailplanes, each with the end of its boom
  {
    const g = creased(stretch(stabPoint, [...spread(STAB_X, 2.2, 8), ...spread(2.2, 3.42, 6).slice(1)], () => 0, () => 1, { n: 26 }));
    moving(joinAll([g, tailEnd()]), STAB_PIVOT, new THREE.Vector3(1, 0, 0), 'stab', 25);
  }

  // --- the canted fins with their rudders
  {
    const hz = RUDDER.hinge, up = (a: number, b: number, d: number) => spread(a, b, Math.max(1, Math.round((b - a) / d)));
    pair(creased(stretch(finPoint, [-0.03, 0, 0.1, 0.2, RUDDER.y0], () => 0, () => 1, { n: 40, ends: [false, true] })));
    pair(creased(stretch(finPoint, [RUDDER.y0 - 0.012, RUDDER.y0, 0.345, 0.38, 0.42, 0.5, 0.6, 0.7, 0.82, ...up(1, RUDDER.y1, 0.2)], () => 0, (y) => finDepth(y, hz(y)), { n: 24, ends: [false, true] })));
    const g = creased(stretch(finPoint, [RUDDER.y0 + 0.012, 0.345, 0.38, 0.42, 0.5, 0.6, 0.7, 0.82, ...up(1, RUDDER.y1, 0.2)], (y) => finDepth(y, hz(y) + 0.05), () => 1, { n: 12, nose: 0.045 }));
    const at = (y: number) => { const [a, b] = finPoint(y, finDepth(y, hz(y) + 0.05)); return new THREE.Vector3((a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2); }, a = at(0.42), axis = at(RUDDER.y1).sub(a).normalize();
    for (const s of [1, -1] as const) v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), new THREE.Vector3(axis.x * s, axis.y, axis.z), 'rudder', s, 30);
  }

  // --- no brake panel: both rudders swing outward and the flaps come down a little, front and rear
  // (which surfaces: the maker's own description; GUESS: how far each goes)
  v.rudderBrake = 0.75;
  v.surfaceBrake = { flaperon: 12, lef: 6 };

  buildDetails35(v, skin, hullMesh);

  // --- the engine
  const end = endTeeth(NOZ.y);
  skin(end.teeth);
  v.addMesh(end.lining, new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.85, metalness: 0.1 })).userData.detail = true;
  const nz = nozzleF135({ cx: 0, cy: NOZ.y, z0: NOZ.z0, z1: NOZ.z1, r0: NOZ.r0, r1: NOZ.r1 });
  const nzOut = v.addMesh(nz.outer, nz.mat), nzIn = v.addMesh(nz.inner, pm.nozzleIn);
  nzIn.userData.detail = true;
  v.morphNozzle(nzOut, nzIn);
  v.nozzles.push({ pos: new THREE.Vector3(0, NOZ.y, NOZ.z1 - 0.04), radius: NOZ.r1, depth: 0.7, area: nz.area });
  v.buildFlames(PLUMES.f135);

  // --- landing gear
  const { gear } = SPECS.F35A, pin = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);
  buildGearSet(v, {
    nose: { top: pin(PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), r: WHEELS.nose.r, w: WHEELS.nose.w, twin: false, retract: 'forward', doors: false },
    mains: { top: pin(PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), r: WHEELS.main.r, w: WHEELS.main.w, retract: 'forward', outboard: 0, doors: false },
    lead: true,
    doorColor: '#5d6166',
  });
  buildGear35(v, paint);
  buildBays35(v, paint);
  // (the door lies inside the taped panel on the left shoulder: f35aLines.ts)
  buildGunDoor(v, paint, {
    side: -1, plan: [[1.3, -2.93], [1.46, -2.945], [1.575, -2.84], [1.6, -2.44], [1.5, -2.385], [1.29, -2.41]], floor: 0.06, open: 104,
    muzzle: [-1.45, 0.265, -2.56], barrels: { n: 4, ring: 0.034, r: 0.02, back: 0.16, drop: 0.012 }, foot: 1.41, inner: 0x24272a, edge: 0x2c2f32, rib: 0xa9aca8,
  });
}
