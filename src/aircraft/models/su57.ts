// Sukhoi Su-57, the serial jet: 20.1 m long, 14.1 m span, about 4.35 m tall. One seat; a wide, flat body with a sharp edge all round; movable
// leading-edge extensions (LEVCONs) in front of the wing; two raked intakes under them, well apart; small all-moving fins that lean out
// 26 degrees and all-moving tailplanes on flat booms; two AL-41F1 engines whose round nozzles swivel; a long sting between them.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section } from './builder';
import { P2, P3, join as joinAll, mirror, stamp, strip, Livery, skinMaterial, colorize } from './kit';
import { partMaterials, acrylic } from './parts';
import { nozzleSu57 } from './nozzles';
import { buildCanopy, buildGearSet, sectionsFromProfile, setMainWing } from './common';
import { SPECS } from '../specs';
import { hull, BLOCKER, THROAT_AT, sheet, stretch, creased, steps, wingPoint, wingAt, wingLe, wingTe, wingEnd, slatHinge, flapHinge, aileronHinge, stabPoint, stabAt, finPoint, finAt, ridgeRow, levPoint, levHinge, outline, glassX, glassY, engineX, ENGINE, SPLIT, SLAT_OUT, AILERON_OUT, FLAPERON_IN, WING_IN, KINK, CORNER, TIP, LEV, LEV_TIP, STAB, STAB_PIVOT, FIN_TOP, FIN_PIVOT_Z, RIDGE, BOOM_Z, NOSE_Z, TAIL_Z, GLASS_REAR, BOW, hoop } from './su57Shape';
import { FIN_SHEET, liverySu57, SU57_TOP, SU57_BOTTOM } from './su57Paint';
import { buildDetailsSu57, fairing } from './su57Details';
import { buildCockpitSu57, EYE } from './su57Cockpit';
import { buildGearSu57, PINS, WHEELS } from './su57Gear';
import { buildBaysSu57 } from './su57Bays';
import { sleeveMap, wrapped } from './su57Sleeve';
import { PLUMES } from './plume';

const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const spread = (a: number, b: number, n: number) => range(n + 1, (i) => a + ((b - a) * i) / n);
const liveries = new Map<string, Livery>();
/** what the nozzles swivel about: the Su-35's nozzle, a little larger */
export const NOZ = { x: engineX(7.44), y: ENGINE.y, z: 7.44, l: 1.272, r0: 0.617, r1: 0.55, scale: 1.045 } as const;

/** the glass as the cockpit's fittings know it */
const CANOPY: Section[] = [-7.25, -7.1, -6.9, -6.6, -6.3, -6, -5.7, -5.4, GLASS_REAR, -5.0].map((z) => { const w = glassX(z), y = glassY(w, z); return { z, w: Math.max(0.02, w), top: Math.max(0.01, glassY(0, z) - y), bot: 0.02, y, n: 2.15 }; });

/**
 * What ends the ducts: a closed disc with swept vanes standing on it round a hub, so nothing of the engine shows ("blockers" reported inside the
 * intake at The Aviationist, 13 December 2020: faint curved lines deep in the dark). GUESS: how many vanes and their sweep.
 */
function blocker(): THREE.BufferGeometry {
  const { x, y, z, r } = BLOCKER, g: THREE.BufferGeometry[] = [new THREE.CircleGeometry(r + 0.02, 40).rotateY(Math.PI).translate(0, 0, -0.012), strip(new THREE.SphereGeometry(0.1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).translate(0, 0, -0.012))];
  for (let i = 0; i < 22; i++) g.push(sheet(range(8, (k) => { const u = k / 7, q = 0.09 + (r - 0.09) * u, a = (i / 22) * Math.PI * 2 + 0.75 * u * u; return [[-0.004, -0.012], [-0.003, -0.075], [0.003, -0.075], [0.004, -0.012]].map(([t, d]): P3 => { const b = a + t / q; return [q * Math.cos(b), q * Math.sin(b), d]; }); })));
  const one = joinAll(g.map(strip)).translate(x, y, z);
  return joinAll([one, mirror(one)]);
}

export function buildSu57(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = liverySu57(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color(SU57_TOP), bottom: new THREE.Color(SU57_BOTTOM), livery: L, roughness: 0.5, metalness: 0.08, finSheet: FIN_SHEET, plainWall: { x: 1.5, z0: -1.6, z1: 0.27, y: -0.3, at: [-2.6, -0.45] }, coated: true });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);
  const pair = (g: THREE.BufferGeometry) => { skin(g); skin(mirror(g)); };

  // --- the body with its two intakes
  const body = hull();
  skin(body.skin);
  v.fuselageSections = sectionsFromProfile((z) => outline(z), NOSE_Z + 0.05, TAIL_Z - 0.1, 46);
  // (the mouth is lined pale; from the throat back the duct lies ever deeper in shadow, and a wheel of vanes shuts off the sight of the engine)
  const tone = (g: THREE.BufferGeometry, k: number) => colorize(strip(g), (_p, c) => c.setRGB(k * 0.98, k, k * 1.02));
  v.addMesh(tone(body.lining, 0.5), pm.duct);
  v.addMesh(joinAll([colorize(strip(body.duct), (p, c) => { const x = Math.abs(p.x), d = Math.max(0, p.z - (THROAT_AT[0] + THROAT_AT[1] * x + THROAT_AT[2] * p.y)), k = 0.012 + 0.488 * Math.exp(-((d / 0.62) ** 1.25)); c.setRGB(k * 0.98, k, k * 1.02); }), tone(blocker(), 0.02)]), pm.duct);
  v.addMesh(tone(body.marks, 0.27), pm.duct).userData.detail = true;
  v.addMesh(tone(body.dark, 0.012), pm.duct);
  v.addMesh(wrapped(body.metal), new THREE.MeshStandardMaterial({ map: sleeveMap(), roughness: 0.46, metalness: 0.5 }));

  // --- the canopy
  v.cockpitEye.copy(EYE);
  buildCanopy(v, CANOPY, -6.1, []);
  {
    const arch = v.hideInCockpit.pop() as THREE.Mesh;
    arch.geometry.dispose();
    arch.removeFromParent();
    const glass = v.canopy!, far = glass.children[0] as THREE.Mesh;
    glass.geometry = body.glass(0.001);
    far.geometry = glass.geometry;
    const o = { absorb: 0.34, haze: 0.012, smudge: 0.35 }, p = { color: '#a5a295', roughness: 0.03, metalness: 0, envMapIntensity: 1.5 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
    // the bow between windscreen and hood (from the seat, the cockpit's own stands in its place)
    v.hideInCockpit.push(skin(creased(sheet(hoop([[-BOW, -0.014], [-BOW, 0.006], [0, 0.0085], [BOW, 0.006], [BOW, -0.014]]), true))));
  }
  addPilot(v, EYE.clone(), 0.32, { style: 'ru', stick: 'center', martinBaker: true, own: true, seatless: true });
  buildCockpitSu57(v);

  // --- the wing: a slat, a flaperon and an aileron a side
  const c = (x: number, z: number) => Math.min(1, Math.max(0, (z - wingLe(x)) / (wingTe(x) - wingLe(x))));
  const part = (x0: number, x1: number, d: number, z0: (x: number) => number, z1: (x: number) => number, o: Parameters<typeof stretch>[4], at: number[] = []) => stretch(wingPoint, [x0, ...at, x1].flatMap((x, i, a) => (i ? steps(a[i - 1], x, d).slice(1) : [x])), (x) => c(x, z0(x)), (x) => c(x, z1(x)), o);
  const front = () => -99, rear = () => 99;
  /** the wingtips' narrow ends take their paint from the sting's pale tip: beside them the side sheets hold the booms' dark */
  const capped = (g: THREE.BufferGeometry) => { const q = stamp(g), a = q.getAttribute('skin') as THREE.BufferAttribute; for (let i = 0; i < a.count; i += 3) if ([0, 1, 2].every((k) => Math.abs(a.getX(i + k)) > TIP - 1e-3)) for (const k of [0, 1, 2]) a.setZ(i + k, 9.2 + (a.getZ(i + k) - 5) * 0.3); return q; };
  /** the wall at the slat's inner end, where the body's edge stands open once the slat is down */
  const slatWall = () => { const x = WING_IN - 0.002; return sheet(steps(wingLe(x) + 0.001, slatHinge(x) + 0.02, 0.04).map((z) => { const [a, b] = wingAt(x, z); return [[x, a + 0.001, z], [x, b - 0.001, z]] as P3[]; })); };
  const wings = (g: THREE.BufferGeometry) => { v.addMesh(capped(g), paint); v.addMesh(capped(mirror(g)), paint); };
  wings(creased(joinAll([
    part(WING_IN, WING_IN + 0.55, 0.05, slatHinge, flapHinge, { n: 40, nose: 0.02, ends: [false, false] }),
    part(WING_IN + 0.55, SPLIT + 0.004, 0.14, slatHinge, flapHinge, { n: 40, nose: 0.02, ends: [false, false] }),
    part(SPLIT, SLAT_OUT + 0.004, 0.16, slatHinge, aileronHinge, { n: 28, nose: 0.02, ends: [false, false] }),
    part(SLAT_OUT, TIP, 0.09, front, rear, { n: 34, ends: [true, true] }, [KINK, CORNER]),
    slatWall(),
  ])));
  setMainWing([WING_IN, 4, 5, KINK, TIP].map((x) => { const le = wingLe(x), te = wingTe(x), [a, b] = wingAt(x, le + (te - le) * 0.42); return { x, le, te, y: (a + b) / 2, t: (b - a) / (te - le) }; }));
  const mid = (x: number, z: number, k: number) => { const [a, b] = wingAt(x, z); return a + (b - a) * k; };
  const hinge = (k: number, x0: number, x1: number, z: (x: number) => number) => { const at = (x: number) => new THREE.Vector3(x, mid(x, z(x), k), z(x)); const a = at(x0); return { a, axis: at(x1).sub(a).normalize() }; };
  const moving = (g: THREE.BufferGeometry, a: THREE.Vector3, axis: THREE.Vector3, kind: 'lef' | 'flap' | 'aileron' | 'stab', deg: number) => {
    for (const s of [1, -1] as const) {
      const x = axis.clone();
      if (s < 0) x.x = -x.x;
      if (kind === 'lef') x.negate(); // (the leading edge goes down)
      v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), s > 0 ? x : x.negate(), kind, s, deg);
    }
  };
  {
    const h = hinge(0.35, 3.7, SLAT_OUT, slatHinge);
    moving(creased(part(WING_IN + 0.006, SLAT_OUT - 0.006, 0.12, front, (x) => slatHinge(x) - 0.01, { n: 16 })), h.a, h.axis, 'lef', 30);
    for (const [x0, x1, kind, hz, end, deg] of [[FLAPERON_IN, SPLIT - 0.006, 'flap', flapHinge, wingEnd, 35], [SPLIT + 0.006, AILERON_OUT - 0.006, 'aileron', aileronHinge, wingEnd, 22]] as const) {
      const f = hinge(0.5, Math.max(3.8, x0), x1, (x) => hz(x) + 0.04);
      moving(joinAll([creased(part(x0, x1, 0.1, (x) => hz(x) + 0.045, end, { n: 18, nose: 0.04 })), fairing(kind === 'flap' ? 0 : 1, true)]), f.a, f.axis, kind, deg);
    }
  }

  // --- the LEVCONs
  {
    const at = (x: number) => { const [a, b] = levPoint(x, 0.999); return new THREE.Vector3(x, (a[1] + b[1]) / 2, levHinge(x)); }, a = at(LEV.xr), axis = at(LEV.x1).sub(a).normalize();
    moving(creased(stretch(levPoint, [1.0, 1.03, 1.065, 1.1, ...steps(LEV.xr, LEV.x1, 0.1), 2.5, 2.54, 2.575, LEV_TIP - 0.002], () => 0, () => 1, { n: 22 })), a, axis, 'lef', 20);
  }

  // --- the tailplanes, moving whole, each with the rear of its fin's ridge
  {
    const inner = stretch(stabPoint, steps(STAB.x0, STAB.x1 + 0.016, 0.08), () => 1e-5, () => 1, { n: 26, nose: 0.02 }), outer = stretch(stabPoint, [...steps(STAB.x1 + 0.014, 3.4, 0.08), ...steps(3.4, STAB.x3, 0.16).slice(1), ...steps(STAB.x3, STAB.x4, 0.07).slice(1)], () => 0, () => 1, { n: 30 });
    const ridge = sheet([...steps(BOOM_Z + 0.012, RIDGE.zp, 0.12), RIDGE.zp + 0.004].map((z, i, a) => ridgeRow(Math.min(z, RIDGE.zp), (x) => stabAt(x, Math.min(z, RIDGE.zp))[1]).map(([x, y]): P3 => (i === a.length - 1 ? [2.497, stabAt(2.497, RIDGE.zp)[1], z] : [x, y, z]))));
    moving(joinAll([creased(joinAll([inner, outer])), creased(ridge, 30)]), new THREE.Vector3(...STAB_PIVOT), new THREE.Vector3(1, 0, 0), 'stab', 22);
  }
  // --- the fins, moving whole
  {
    const g = creased(stretch(finPoint, [...steps(0.012, FIN_TOP - 0.02, 0.15), FIN_TOP - 0.01, FIN_TOP - 0.003, FIN_TOP], () => 0, () => 1, { n: 34 }));
    const a = new THREE.Vector3(...finAt(0, 0, FIN_PIVOT_Z)), axis = new THREE.Vector3(...finAt(1, 0, FIN_PIVOT_Z)).sub(a).normalize();
    for (const s of [1, -1] as const) v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), new THREE.Vector3(axis.x * s, axis.y, axis.z), 'rudder', s, 20);
  }
  v.rudderBrake = 0.75;

  buildDetailsSu57(v, skin);

  // --- the engines: nozzles that swivel on gimbals
  for (const sx of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(NOZ.x * sx, NOZ.y, NOZ.z);
    v.body.add(pivot);
    const rest = new THREE.Group();
    rest.scale.setScalar(NOZ.scale);
    pivot.add(rest);
    const nz = nozzleSu57({ cx: 0, cy: 0, z0: 0, z1: NOZ.l, r0: NOZ.r0, r1: NOZ.r1, floor: 0.15 });
    const nzOut = v.addMesh(nz.outer, nz.mat, rest), nzIn = v.addMesh(nz.inner, pm.nozzleIn, rest);
    nzIn.userData.detail = true;
    v.morphNozzle(nzOut, nzIn);
    v.nozzles.push({ pos: new THREE.Vector3(0, 0, (NOZ.l - 0.05) * NOZ.scale), radius: 0.46 * NOZ.scale, parent: pivot, depth: 2.05 * NOZ.scale, area: nz.area });
    v.vectoring.push({ pivot, side: sx });
  }
  v.buildFlames(PLUMES.al41);

  // --- landing gear
  const { gear } = SPECS.SU57;
  buildGearSet(v, {
    nose: { top: new THREE.Vector3(...PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), r: WHEELS.nose.r, w: WHEELS.nose.w, twin: true, retract: 'forward', doors: false },
    mains: { top: new THREE.Vector3(...PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), ...WHEELS.main, retract: 'forward', outboard: 0, doors: false },
    doorColor: '#9aa7b2',
  });
  buildGearSu57(v, paint);
  buildBaysSu57(v, paint);
}
