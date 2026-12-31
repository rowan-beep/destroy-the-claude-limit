// Chengdu J-20A, the jet with the raised back behind its canopy: 21.1 m long, 13.0 m span, 4.68 m tall. One seat; a wide body whose sharp edge runs from
// the nose out over two diverterless intakes; big canards that stand up a little towards their tips; a delta wing behind them; two all-moving fins that
// lean out, and two fixed ones under the tail booms; two WS-10C engines with saw-toothed nozzles; one big weapon bay in the belly and a small one on
// each flank.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section } from './builder';
import { P3, join as joinAll, mirror, stamp, Livery, skinMaterial, colorize, strip } from './kit';
import { partMaterials, acrylic } from './parts';
import { nozzleJ20A } from './nozzles';
import { buildCanopy, buildGearSet, sectionsFromProfile, setMainWing } from './common';
import { SPECS } from '../specs';
import { hull, sheet, stretch, creased, steps, wingPoint, wingAt, wingLe, wingTe, slatHinge, flapHinge, canardPoint, finPoint, finAt, finTe, finCut, finDepth, plinthPoint, ventralPoint, outline, glassX, glassY, CANARD, ENGINE, SLEEVE_R, SLEEVE_Z, SPLIT, SLAT_OUT, AILERON_OUT, WING_IN, KINK, TIP, FIN, NOSE_Z } from './j20Shape';
import { FIN_SHEET, J20_BOTTOM, J20_TOP, liveryJ20 } from './j20Paint';
import { PLUMES } from './plume';
import { buildBaysJ20 } from './j20Bays';
import { PINS, WHEELS, buildGearJ20 } from './j20Gear';
import { EYE, buildCockpitJ20 } from './j20Cockpit';
import { buildDetailsJ20, fairing } from './j20Details';

const liveries = new Map<string, Livery>();

/** the glass as the cockpit's fittings know it */
const CANOPY: Section[] = [-8.15, -8, -7.8, -7.5, -7.2, -6.9, -6.6, -6.3, -6.03, -5.7].map((z) => { const w = glassX(z), y = glassY(w, z); return { z, w: Math.max(0.02, w), top: Math.max(0.01, glassY(0, z) - y), bot: 0.02, y, n: 2.15 }; });
/** the nozzles: from inside the sleeve's teeth to the petals' tips */
export const NOZ = { z0: SLEEVE_Z - 0.14, z1: 8.5, r0: SLEEVE_R - 0.024, r1: 0.46 } as const;

export function buildJ20(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = liveryJ20(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color(J20_TOP), bottom: new THREE.Color(J20_BOTTOM), livery: L, roughness: 0.5, metalness: 0.12, finSheet: FIN_SHEET, coated: true, openSide: [5.4, 9.5, 0.36, 0.86] });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);
  const pair = (g: THREE.BufferGeometry) => { skin(g); skin(mirror(g)); };

  // --- the body with its two intakes
  const body = hull();
  skin(body.skin);
  v.fuselageSections = sectionsFromProfile((z) => outline(z), NOSE_Z + 0.05, SLEEVE_Z, 46);
  v.addMesh(colorize(strip(body.duct), (p, c) => { const k = 0.014 + 0.2 * Math.exp(-((Math.max(0, p.z + 5) / 1.0) ** 1.3)); c.setRGB(k * 0.98, k, k * 1.02); }), pm.duct);

  // --- the canopy
  v.cockpitEye.copy(EYE);
  buildCanopy(v, CANOPY, -7, []);
  {
    const arch = v.hideInCockpit.pop() as THREE.Mesh;
    arch.geometry.dispose();
    arch.removeFromParent();
    const glass = v.canopy!, far = glass.children[0] as THREE.Mesh;
    glass.geometry = body.glass(0.001);
    far.geometry = glass.geometry;
    const o = { absorb: 0.34, haze: 0.012, smudge: 0.35 }, p = { color: '#8f9a96', roughness: 0.03, metalness: 0, envMapIntensity: 1.5 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
  }
  buildCockpitJ20(v);
  addPilot(v, EYE.clone(), 0.32, { style: 'ru', stick: 'center', martinBaker: true, own: true, seatless: true });

  // --- the wing: a slat, a flaperon and an aileron a side
  const c = (x: number, z: number) => Math.min(1, Math.max(0, (z - wingLe(x)) / (wingTe(x) - wingLe(x))));
  const part = (x0: number, x1: number, d: number, z0: (x: number) => number, z1: (x: number) => number, o: Parameters<typeof stretch>[4], at: number[] = []) => stretch(wingPoint, [x0, ...at, x1].flatMap((x, i, a) => (i ? steps(a[i - 1], x, d).slice(1) : [x])), (x) => c(x, z0(x)), (x) => c(x, z1(x)), o);
  const front = () => -99, rear = () => 99;
  pair(creased(joinAll([
    part(WING_IN, WING_IN + 0.02, 0.02, front, flapHinge, { n: 60, ends: [false, false] }),
    part(WING_IN + 0.02, SPLIT + 0.004, 0.14, slatHinge, flapHinge, { n: 40, nose: 0.02, ends: [false, false] }),
    part(SPLIT, SLAT_OUT + 0.004, 0.16, slatHinge, flapHinge, { n: 28, nose: 0.02, ends: [false, false] }),
    part(SLAT_OUT, AILERON_OUT + 0.004, 0.06, front, flapHinge, { n: 30, ends: [true, false] }),
    part(AILERON_OUT, TIP, 0.09, front, rear, { n: 34, ends: [true, true] }),
  ])));
  setMainWing([WING_IN, 3.6, 4.8, KINK, TIP].map((x) => { const le = wingLe(x), te = wingTe(x), [a, b] = wingAt(x, le + (te - le) * 0.42); return { x, le, te, y: (a + b) / 2, t: (b - a) / (te - le) }; }));
  const mid = (x: number, z: number, k: number) => { const [a, b] = wingAt(x, z); return a + (b - a) * k; };
  const hinge = (k: number, x0: number, x1: number, z: (x: number) => number) => { const at = (x: number) => new THREE.Vector3(x, mid(x, z(x), k), z(x)); const a = at(x0); return { a, axis: at(x1).sub(a).normalize() }; };
  const moving = (g: THREE.BufferGeometry, a: THREE.Vector3, axis: THREE.Vector3, kind: 'lef' | 'flap' | 'aileron' | 'canard', deg: number) => {
    for (const s of [1, -1] as const) {
      const x = axis.clone();
      if (s < 0) x.x = -x.x;
      if (kind === 'lef') x.negate(); // (the leading edge goes down)
      v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), s > 0 ? x : x.negate(), kind, s, deg);
    }
  };
  {
    const h = hinge(0.35, 3, SLAT_OUT, slatHinge);
    moving(creased(part(WING_IN + 0.024, SLAT_OUT - 0.006, 0.14, front, (x) => slatHinge(x) - 0.01, { n: 16 })), h.a, h.axis, 'lef', 25);
    for (const [x0, x1, kind, deg] of [[2.478, SPLIT - 0.006, 'flap', 30], [SPLIT + 0.006, AILERON_OUT - 0.006, 'aileron', 25]] as const) {
      const f = hinge(0.5, Math.max(2.9, x0), x1, (x) => flapHinge(x) + 0.04);
      moving(joinAll([creased(part(x0, x1, 0.12, (x) => flapHinge(x) + 0.045, rear, { n: 18, nose: 0.04 })), fairing(kind === 'flap' ? 0 : 1, true)]), f.a, f.axis, kind, deg);
    }
  }

  // (dark strips inside the slots between the wing's pieces: no daylight through them)
  for (const [x0, x1, z, a, b] of [[WING_IN + 0.02, SLAT_OUT, slatHinge, -0.05, 0.03], [2.474, AILERON_OUT, flapHinge, -0.03, 0.085]] as const) {
    const xs = steps(x0, x1, 0.3), row = (d: number, h: number) => xs.map((x): P3 => [x, mid(Math.max(WING_IN, x), z(x) + d, 0.5) + h, z(x) + d]), box = strip(sheet([row(a, 0.004), row(a, -0.004), row(b, -0.004), row(b, 0.004), row(a, 0.004)]));
    for (const g of [box, mirror(box)]) v.addMesh(colorize(g, (_p, c) => c.setRGB(0.03, 0.032, 0.035)), pm.duct);
  }

  // --- the canards, moving whole
  moving(creased(stretch(canardPoint, steps(CANARD.x0, CANARD.x1, 0.12), () => 0, () => 1, { n: 28, ends: [true, true] })), new THREE.Vector3(...CANARD.pivot), new THREE.Vector3(1, CANARD.rise, 0).normalize(), 'canard', 25);

  // --- the fins, moving whole on their fixed feet, and the ventral fins
  {
    const cut = (y: number) => finDepth(y, finCut(y)), { low, front: corner, back, top } = FIN;
    const g = creased(joinAll([stretch(finPoint, steps(low, corner, 0.06), cut, () => 1, { n: 30, nose: 0.01, ends: [true, false] }), stretch(finPoint, [...steps(corner, back, 0.15), ...steps(back, top - 0.012, 0.07).slice(1), top - 0.004, top], () => 0, () => 1, { n: 34, ends: [false, true] })]));
    const a = new THREE.Vector3(...finAt(low, 0, FIN.pivotZ)), axis = new THREE.Vector3(...finAt(low + 1, 0, FIN.pivotZ)).sub(a).normalize();
    for (const s of [1, -1] as const) v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), new THREE.Vector3(axis.x * s, axis.y, axis.z), 'rudder', s, 22);
    pair(creased(stretch(finPoint, [0.36, ...steps(0.4, corner - 0.004, 0.06)], () => 0, (y) => finDepth(y, Math.min(finCut(Math.max(y, low)), finTe(y)) - 0.012), { n: 26, ends: [false, true] })));
    pair(creased(stretch(plinthPoint, [0, 0.5, 0.92, 1], () => 0, () => 1, { n: 26, ends: [false, true] })));
    pair(creased(stretch(ventralPoint, steps(-0.02, 1, 0.1), () => 0, () => 1, { n: 26, ends: [false, true] })));
  }
  v.rudderBrake = 0.75;

  buildDetailsJ20(v, skin);

  // --- the engines
  for (const sx of [-1, 1] as const) {
    const nz = nozzleJ20A({ cx: ENGINE.x * sx, cy: ENGINE.y, z0: NOZ.z0, z1: NOZ.z1, r0: NOZ.r0, r1: NOZ.r1, floor: 5.75 });
    const nzOut = v.addMesh(nz.outer, nz.mat), nzIn = v.addMesh(nz.inner, pm.nozzleIn);
    nzIn.userData.detail = true;
    v.morphNozzle(nzOut, nzIn);
    v.nozzles.push({ pos: new THREE.Vector3(ENGINE.x * sx, ENGINE.y, NOZ.z1 - 0.08), radius: 0.41, depth: 2.2, area: nz.area });
  }
  v.buildFlames(PLUMES.ws10);

  // --- landing gear
  const { gear } = SPECS.J20;
  const pin = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);
  buildGearSet(v, {
    nose: { top: pin(PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), ...WHEELS.nose, twin: false, retract: 'forward', doors: false },
    mains: { top: pin(PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), ...WHEELS.main, retract: 'forward', outboard: 0, doors: false },
    doorColor: '#9aa7b2',
  });
  buildGearJ20(v, paint);
  buildBaysJ20(v, paint);
}
