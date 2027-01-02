// Saab JAS 39E Gripen E: 15.2 m long with its nose probe, 8.6 m over its wingtip pods, 4.5 m tall. One seat under a bubble; the infrared
// ball ahead of the windscreen to the right; an intake box on each side standing off the fuselage behind a pointed splitter plate, a
// foreplane on each one's shoulder; a low delta wing with a step in its leading edge; one fin with the jammers' pod across it and a scoop
// at its foot; one F414G nozzle.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section } from './builder';
import { P2, P3, lathe, strip, join as joinAll, mirror, stamp, Livery, skinMaterial, colorize } from './kit';
import { partMaterials, acrylic } from './parts';
import { buildCanopy, buildGearSet, sectionsFromProfile, setMainWing } from './common';
import { buildGearGripen, PINS, WHEELS } from './gripenGear';
import { nozzleGripen } from './nozzles';
import { buildCockpitGripen, EYE } from './gripenCockpit';
import { buildDetailsGripen } from './gripenDetails';
import { liveryGripen, numberOf, GRIPEN_TOP, GRIPEN_BOTTOM } from './gripenPaint';
import { SPECS } from '../specs';
import { foot, hull, hoop, sheet, stretch, creased, steps, wingIn, wingOut, wingAt, wingLe, wingRear, elevonHinge, lefHinge, canardPoint, finPoint, finLe, finDepth, finRear, finPod, tipPod, outline, glassFoot, glassTop, FAN, LEF, ELEVONS, SPLIT, TOOTH, TIP, WING_IN, CANARD_X, CANARD_PIVOT, RUDDER, POD_Y, FIN_TOP, FIN_POD_CAPS, ENGINE, NOSE_Z, BOW, BOW_Z } from './gripenShape';
import { PLUMES } from './plume';

const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const spread = (a: number, b: number, n: number) => range(n + 1, (i) => a + ((b - a) * i) / n);
const liveries = new Map<string, Livery>();

/** the glass as the cockpit's fittings know it */
const CANOPY: Section[] = [-4.45, -4.3, -4.1, -3.9, -3.7, -3.5, -3.3, -3.1, -2.9, -2.6, -2.3, -2, -1.73].map((z) => { const f = glassFoot(z), t = glassTop(z); return { z, w: Math.max(0.02, f.w), top: Math.max(0.01, t - f.y), bot: 0.02, y: f.y, n: 2.15 }; });
/** the nozzle: its middle, its length and its mouth */
export const NOZ = { y: ENGINE.y, z0: 7.165, z1: 7.84, r0: 0.4715, r1: 0.445 } as const;

/** the engine's face at the end of the ducts: a round nose, the fan's broad blades and the dark behind them */
function fanFace(): { still: THREE.BufferGeometry; blades: THREE.BufferGeometry } {
  const r = FAN.r, hub = 0.12, paint = (g: THREE.BufferGeometry, k: number) => colorize(strip(g), (_p, c) => c.setRGB(k, k, k * 1.02)), g = [
    paint(lathe([0, 0.18, 0.36, 0.54, 0.72, 0.88, 1].map((u): P2 => [Math.max(0.001, hub * Math.sin(u * 1.62)), -0.15 - hub * Math.cos(u * 1.62)]).concat([[hub, 0.02]]), 28), 0.055),
    paint(new THREE.RingGeometry(0.05, r + 0.02, 44).rotateY(Math.PI).translate(0, 0, 0.055), 0.004),
  ];
  const turning: THREE.BufferGeometry[] = [];
  // each blade turns from flat at its root to steep at its tip
  for (let i = 0; i < 28; i++) {
    const w = (i / 28) * Math.PI * 2, blade = sheet(range(6, (k) => { const u = k / 5, q = hub - 0.01 + (r + 0.006 - hub) * u, a = 0.55 + 0.55 * u, half = 0.026 + 0.012 * u; return [-1, 0, 1].map((e): P3 => [q, e * half * Math.sin(a), -0.05 + e * half * Math.cos(a) + (e ? 0 : 0.004)]); }));
    turning.push(paint(blade.rotateZ(w), 0.05));
  }
  return { still: joinAll(g).translate(0, FAN.y, FAN.z), blades: joinAll(turning) };
}

export function buildGripen(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = liveryGripen(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color(GRIPEN_TOP), bottom: new THREE.Color(GRIPEN_BOTTOM), livery: L, roughness: 0.56, metalness: 0.05 });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);
  const pair = (g: THREE.BufferGeometry) => { skin(g); skin(mirror(g)); };

  // --- the body with the two intakes beside it; grey paint a little way into their ducts, the fan at the end
  const body = hull();
  skin(body.skin);
  v.fuselageSections = sectionsFromProfile((z) => outline(z), NOSE_Z + 0.05, ENGINE.z - 0.02, 44);
  v.addMesh(colorize(body.duct, (p, c) => { const k = 0.1 * Math.exp(-((Math.max(0, p.z + 2.6) / 1.8) ** 1.4)) + 0.016; c.setRGB(k * 0.97, k, k * 1.02); }), pm.duct);
  { const g = fanFace(); v.addMesh(g.still, pm.duct); v.addFan(g.blades, pm.duct, 0, FAN.y, FAN.z, 28); }
  v.addMesh(body.dark, new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.85, metalness: 0.1, side: THREE.DoubleSide })).userData.detail = true;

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
    const o = { absorb: 0.3, haze: 0.012, smudge: 0.35 }, p = { color: '#9aa2a2', roughness: 0.03, metalness: 0, envMapIntensity: 1.5 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
    // (from the seat, the cockpit's own bow stands in its place)
    v.hideInCockpit.push(skin(creased(hoop(BOW[0], BOW[1], [-0.014, 0.005, 0.0065, 0.005, -0.014], 48, [0, 0.03, 0.5, 0.97, 1]))));
  }
  addPilot(v, EYE.clone(), 0.32, { style: 'eu', stick: 'center', martinBaker: true, own: true, seatless: true });
  buildCockpitGripen(v);

  // --- the wing: two leading-edge flaps and two elevons a side, the leading edge stepped between the flaps
  const part = (p: typeof wingIn, x0: number, x1: number, d: number, z0: (x: number) => number, z1: (x: number) => number, o: Parameters<typeof stretch>[4]) => stretch(p.point, steps(x0, x1, d), (x) => Math.max(0, (z0(x) - p.le(x)) / (p.te(x) - p.le(x))), (x) => Math.min(1, (z1(x) - p.le(x)) / (p.te(x) - p.le(x))), o);
  const front = () => -99, lefBack = (x: number) => lefHinge(x), hingeIn = (x: number) => elevonHinge(Math.min(x, SPLIT - 1e-6)), hingeOut = (x: number) => elevonHinge(Math.max(x, SPLIT + 1e-6)), rear = (x: number) => wingRear(x);
  const [[L0, L1], [L2, L3]] = LEF, [[E0, E1], [E2, E3]] = ELEVONS;
  pair(creased(joinAll([
    part(wingIn, WING_IN, L0, 0.075, front, hingeIn, { n: 28, ends: [false, true] }),
    part(wingIn, L0, SPLIT, 0.14, lefBack, hingeIn, { n: 26, nose: 0.02, ends: [false, true] }),
    part(wingIn, SPLIT, L1, 0.12, lefBack, hingeOut, { n: 26, nose: 0.02, ends: [true, false] }),
    part(wingIn, L1, TOOTH + 0.003, 0.03, front, hingeOut, { n: 26, ends: [true, true] }), // (3 mm over the next piece: no crack between them)
    part(wingOut, TOOTH, L2, 0.03, front, hingeOut, { n: 26, ends: [true, true] }),
    part(wingOut, L2, L3, 0.14, lefBack, hingeOut, { n: 24, nose: 0.02, ends: [false, false] }),
    part(wingOut, L3, TIP, 0.05, front, hingeOut, { n: 26, ends: [true, false] }),
  ])));
  setMainWing([0.97, 1.6, 2.4, TOOTH, 4.15].map((x) => { const le = wingLe(x), te = wingRear(x), [a, b] = wingAt(x, le + (te - le) * 0.42); return { x, le, te, y: (a + b) / 2, t: (b - a) / (te - le) }; }));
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
  for (const [p, x0, x1] of [[wingIn, L0 + 0.004, L1 - 0.004], [wingOut, L2 + 0.004, L3 - 0.004]] as const) {
    const h = hinge(0.35, x0, x1, lefHinge);
    moving(creased(part(p, x0, x1, 0.15, front, (x) => lefHinge(x) - 0.009, { n: 16 })), h.a, h.axis, 'lef', 20);
  }
  for (const [x0, x1, kind, hz] of [[E0, E1, 'flap', hingeIn], [E2, E3, 'aileron', hingeOut]] as const) {
    const h = hinge(0.5, x0, x1, (x) => hz(x) + 0.05), g: THREE.BufferGeometry[] = [];
    // (the outer one crosses the step in the leading edge: the sections behind it are the same)
    if (x1 > TOOTH) g.push(part(wingIn, x0, TOOTH + 0.003, 0.13, (x) => hz(x) + 0.055, rear, { n: 14, nose: 0.045, ends: [true, false] }), part(wingOut, TOOTH, x1, 0.15, (x) => hz(x) + 0.055, rear, { n: 14, nose: 0.045, ends: [false, true] }));
    else g.push(part(wingIn, x0, x1, 0.15, (x) => hz(x) + 0.055, rear, { n: 14, nose: 0.045 }));
    g.push(foot(kind === 'flap' ? 0 : 1, true)); // (the tail of the pylon's foot)
    // (a thin lip on the inner one closes the slit to the outer one; it moves with it, so nothing is left standing when the two part)
    if (kind === 'flap') for (const up of [1, -1]) {
      const at = (x: number, t: number): P3 => { const a = hz(x) + 0.055, z = a + (rear(x) - 0.012 - a) * t; return [x, mid(x, z, 0.5) + up * 0.0008, z]; };
      const row = (x: number) => spread(0, 1, 14).map((t) => at(x, t)), [p, q] = [row(x1 - 0.01), row(SPLIT + 0.0052)];
      g.push(sheet(p.map((_, i) => (up > 0 ? [p[i], q[i]] : [q[i], p[i]]))));
    }
    moving(creased(joinAll(g)), h.a, h.axis, kind, 25);
  }
  pair(creased(tipPod(0, 1)));

  // --- the foreplanes, moving whole
  moving(creased(stretch(canardPoint, steps(CANARD_X[0], CANARD_X[1], 0.11), () => 0, () => 1, { n: 24, ends: [true, true] })), new THREE.Vector3(...CANARD_PIVOT), new THREE.Vector3(1, 0.13, 0).normalize(), 'canard', 25);

  // --- the fin with its rudder; the jammers' pod across it, the tip on top
  {
    const hz = RUDDER.hinge, R0 = RUDDER.y0, R1 = RUDDER.y1;
    skin(creased(joinAll([
      stretch(finPoint, [0.93, R0 + 0.32, ...steps(1.2, R1, 0.18)], () => 0, (y) => finDepth(y, hz(y)), { n: 24, ends: [false, true] }),
      stretch(finPoint, [R1, 2.12, 2.14, 2.16, 2.18, 2.2, 2.225], () => 0, () => 1, { n: 30, ends: [true, false] }),
      stretch(finPoint, [2.33, 2.4, 2.5, 2.6, 2.7, 2.79, 2.8, 2.805, FIN_TOP], () => 0, () => 1, { n: 26, ends: [true, false] }),
    ])));
    skin(creased(finPod(FIN_POD_CAPS[0], FIN_POD_CAPS[1])));
    skin(creased(joinAll([finPod(4.9, FIN_POD_CAPS[0]), finPod(FIN_POD_CAPS[1], 7)])));
    const at = (y: number) => new THREE.Vector3(0, y, hz(y) + 0.045), a = at(R0);
    v.addSurface(stamp(creased(stretch(finPoint, [R0, 0.83, 0.88, 0.94, 1.02, ...steps(1.15, R1 - 0.008, 0.2)], (y) => finDepth(y, hz(y) + 0.05), () => 1, { n: 14, nose: 0.04 }))), paint, a, at(R1).sub(a).normalize(), 'rudder', 0, 25);
  }

  // --- dark seals inside the slots of the flaps, elevons and rudder: nothing shows through
  {
    const at = (x: number, z: number, k = 0.5): P3 => [x, mid(x, z, k), z];
    const along = (x0: number, x1: number, z: (x: number) => number, d0: number, d1: number, n: number) => sheet(spread(x0, x1, n).map((x) => [at(x, z(x) + d0), at(x, z(x) + d1)]));
    const ends = (x0: number, x1: number, z0: (x: number) => number, z1: (x: number) => number) => sheet(spread(0, 1, 14).map((t) => [x0, x1].map((x) => at(x, z0(x) + (z1(x) - z0(x)) * t))));
    const hz = RUDDER.hinge, up = sheet(spread(RUDDER.y0 - 0.004, RUDDER.y1 + 0.006, 12).map((y) => [-0.012, 0.05].map((d): P3 => [0, y, hz(y) + d]))), across = (y: number) => sheet(spread(0, 1, 8).map((t) => { const z = hz(y) + (finRear(y) - 0.02 - hz(y)) * t; return [[0, y - 0.012, z], [0, y + 0.012, z]] as P3[]; }));
    const le = (x: number) => wingLe(x) + 0.02;
    const wings = joinAll([along(L0, L1, lefHinge, -0.03, 0.012, 14), along(L2, L3, lefHinge, -0.03, 0.012, 14), along(E0, E1, hingeIn, -0.012, 0.06, 18), along(E2, E3, hingeOut, -0.012, 0.06, 18), ends(SPLIT - 0.012, SPLIT + 0.012, () => elevonHinge(SPLIT - 0.012) - 0.02, (x) => elevonHinge(x) + 0.075), ends(L0 - 0.004, L0 + 0.01, le, lefHinge), ends(L1 - 0.01, L1 + 0.003, le, lefHinge), ends(L2 - 0.003, L2 + 0.01, le, lefHinge), ends(L3 - 0.01, L3 + 0.004, le, lefHinge)]);
    // (a hair below the skin on both faces of the wing and the fin, stopping short of the hinge's own line, which turns inside them)
    const face = (k: 0 | 1) => joinAll(([[E0, E1, hingeIn], [E2, E3, hingeOut]] as const).map(([a, b, z0]) => sheet(spread(a + 0.004, b - 0.004, 20).map((x) => [-0.004, 0.036].map((d): P3 => { const z = z0(x) + d, y = wingAt(x, z)[k]; return [x, y + (k ? -0.0012 : 0.0012), z]; })))));
    const side = (s: number) => sheet(spread(RUDDER.y0 + 0.004, RUDDER.y1 - 0.004, 18).map((y) => [-0.004, 0.036].map((d): P3 => { const z = hz(y) + d; return [s * (finPoint(y, finDepth(y, z))[1][0] - 0.0012), y, z]; })));
    const tone = (hex: number) => { const q = new THREE.Color(hex); return (_p: THREE.Vector3, c: THREE.Color) => void c.copy(q); }, both = (g: THREE.BufferGeometry, hex: number) => colorize(joinAll([g, mirror(g)]), tone(hex));
    v.addMesh(joinAll([both(wings, 0x222426), colorize(joinAll([up, across(RUDDER.y0 - 0.004), across(RUDDER.y1 + 0.004)]), tone(0x222426)), both(joinAll([face(0), face(1)]), 0x6d7378), colorize(joinAll([side(1), side(-1)]), tone(0x6d7378))]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })).userData.detail = true;
  }

  buildDetailsGripen(v, skin);

  // --- the F414G's nozzle
  const nz = nozzleGripen({ cx: 0, cy: NOZ.y, z0: NOZ.z0, z1: NOZ.z1, r0: NOZ.r0, r1: NOZ.r1 });
  const nzOut = v.addMesh(nz.outer, nz.mat), nzIn = v.addMesh(nz.inner, pm.nozzleIn);
  nzIn.userData.detail = true;
  v.morphNozzle(nzOut, nzIn);
  v.nozzles.push({ pos: new THREE.Vector3(0, NOZ.y, NOZ.z1 - 0.04), radius: 0.36, depth: 1.86, area: nz.area, swing: 0.5, servo: 2, softRoot: true });
  v.buildFlames(PLUMES.f414);

  // --- landing gear: one nose wheel on a trailing arm folding aft, the mains folding forward
  const { gear } = SPECS.GRIPEN;
  buildGearSet(v, {
    nose: { top: new THREE.Vector3(...PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), ...WHEELS.nose, twin: false, retract: 'aft', doors: false },
    mains: { top: new THREE.Vector3(...PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), ...WHEELS.main, retract: 'forward', outboard: 0.1, doors: false },
    doorColor: '#828a8f',
  });
  buildGearGripen(v, paint, numberOf(v.ac.team).slice(2));
}
