// Mikoyan MiG-31BM "Foxhound": 22.7 m long with its boom, 13.5 m span, 6.15 m tall. Two seats, the rear one under a metal hood with small windows;
// two great box intakes with raked mouths beside a flat-sided nose; a shoulder wing that droops, with slats, flaps and ailerons; two fins that
// lean out a little and two under the tail; two D-30F6 engines close together, their nozzles deep inside plain round shrouds.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { Section } from './builder';
import { P3, Livery, join as joinAll, mirror, stamp, strip, skinMaterial, colorize } from './kit';
import { partMaterials, acrylic } from './parts';
import { nozzleMig31 } from './nozzles';
import { PLUMES } from './plume';
import { FIN_SHEET, liveryMig31, MIG31_BOTTOM, MIG31_TOP } from './mig31Paint';
import { arm, buildDetailsMig31, endSeal, fence } from './mig31Details';
import { buildGearSet, sectionsFromProfile, setMainWing } from './common';
import { buildBellyMig31 } from './mig31Belly';
import { addPilot } from './pilot';
import { buildCockpitMig31, EYES, periscopes } from './mig31Cockpit';
import { buildGearMig31, PINS, WHEELS } from './mig31Gear';
import { hull, hoodX, upY, rim, wingRoot, outline, sheet, stretch, creased, steps, wingPoint, wingAt, wingLe, wingTe, stabPoint, finPoint, finX, slatHinge, flapHinge, rudderHinge, SLAT, FLAP, AILERON, STAB, FIN, FAN, RUDDER_Y, TIP, ROOT, NOSE_Z, END_Z, ENGINE } from './mig31Shape';

const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const liveries = new Map<string, Livery>();
/** the shrouds round the nozzles: from inside the body's end to their lip */
export const NOZ = { x: ENGINE.x, y: ENGINE.y, z0: 8.834, z1: 9.8, r0: 0.7, r1: 0.5 } as const;

/** the windscreen and the front hood as the cockpit's fittings know them */
const CANOPY: Section[] = [-7.4, -7.2, -7, -6.8, -6.6, -6.43, -6.2, -6, -5.8, -5.6, -5.3].map((z) => ({ z, w: hoodX(0.985, z), top: upY(0, z) - 0.985, bot: 0.02, y: 0.985, n: 2.2 }));

/** What ends the ducts, some five metres behind the lips: the engine's first stage, dark. GUESS: how many blades and how large the hub. */
function fanFace(): { still: THREE.BufferGeometry; blades: THREE.BufferGeometry } {
  const r = FAN.r, hub = 0.15, g: THREE.BufferGeometry[] = [new THREE.CircleGeometry(r + 0.03, 40).rotateY(Math.PI).translate(0, 0, 0.05), new THREE.SphereGeometry(hub, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1, 1.3).translate(0, 0, -0.03)];
  const turning: THREE.BufferGeometry[] = [], tone = (q: THREE.BufferGeometry) => colorize(strip(q), (_p, c) => c.setScalar(0.016));
  for (let i = 0; i < 24; i++) turning.push(sheet(range(6, (k) => { const u = k / 5, q = hub - 0.01 + (r + 0.006 - hub) * u, a = 0.5 + 0.55 * u, h = 0.04 + 0.02 * u; return [-1, 1].map((e): P3 => [q, e * h * Math.sin(a), -0.03 + e * h * Math.cos(a)]); })).rotateZ((i / 24) * Math.PI * 2));
  return { still: joinAll(g.map(strip)).translate(FAN.x, FAN.y, FAN.z), blades: tone(joinAll(turning.map(strip))) };
}

export function buildMig31(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = liveryMig31(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color(MIG31_TOP), bottom: new THREE.Color(MIG31_BOTTOM), livery: L, roughness: 0.55, metalness: 0.06, shadeLift: 0.32, finSheet: FIN_SHEET, plainWall: { x: 0.9, z0: -4.9, z1: 5.7, y: 0.8, at: [3, -0.05] } });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);
  const pair = (g: THREE.BufferGeometry) => { skin(g); skin(mirror(g)); };

  // --- the body with its box intakes
  const body = hull();
  skin(body.skin);
  v.fuselageSections = sectionsFromProfile((z) => outline(z), NOSE_Z + 0.1, END_Z - 0.05, 46);
  const tone = (g: THREE.BufferGeometry, r: number, gg = r, b = r) => colorize(strip(g), (_p, c) => c.setRGB(r, gg, b));
  // (pale grey at the mouth, ever deeper in shadow down the duct)
  const deep = (g: THREE.BufferGeometry) => colorize(strip(g), (p, c) => { const k = 0.012 + 0.35 * Math.exp(-((Math.max(0, p.z + 4.5) / 1.5) ** 1.5)); c.setRGB(k * 0.98, k, k * 1.02); });
  const face = fanFace(), fan = face.still;
  for (const s of [-1, 1]) v.addFan(face.blades, pm.duct, FAN.x * s, FAN.y, FAN.z, 24);
  v.addMesh(joinAll([deep(body.lining), deep(body.duct), tone(fan, 0.016), tone(mirror(fan), 0.016)]), pm.duct);
  v.addMesh(joinAll([colorize(strip(body.dark), (p, c) => c.setScalar(p.z > 8.8 && Math.abs(p.x) > 1.2 ? 0.24 : 0.03)), tone(body.seal, 0.25, 0.185, 0.165), tone(body.frame, 0.34), tone(body.reveal, 0.05, 0.075, 0.07)]), pm.duct);
  // --- the windows (their far sides drawn first, as they show through the near ones), the two cockpits and their crew
  {
    const o = { absorb: 0.34, haze: 0.012, smudge: 0.35 }, p = { color: '#a5a295', roughness: 0.03, metalness: 0, envMapIntensity: 1.5 }, pane = strip(body.glass);
    v.canopy = v.addMesh(pane, acrylic(new THREE.MeshStandardMaterial(p), o));
    v.canopy.renderOrder = 11; // (after the clouds, as buildCanopy's)
    const far = new THREE.Mesh(pane, acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o));
    far.renderOrder = 10.99;
    v.canopy.add(far);
    v.hideInCockpit.push(far);
    v.canopySections = CANOPY;
    v.windscreenArchZ = -6.43;
    v.cockpitEye.copy(EYES[0]);
    EYES.forEach((eye, i) => addPilot(v, eye.clone(), 0.26, { style: 'ru', stick: 'center', martinBaker: true, own: true, seatless: true }));
    buildCockpitMig31(v, body.hood);
    const top = periscopes();
    skin(creased(joinAll(top.skin.map(strip)), 35));
    v.addMesh(joinAll([...top.dark.map((g) => tone(g, 0.03)), ...top.glass.map((g) => tone(g, 0.36, 0.29, 0.17))]), pm.duct);
  }

  // --- the wing: slats, flaps and ailerons, cut out of one measured surface
  const c = (x: number, z: number) => Math.min(1, Math.max(0, (z - wingLe(x)) / (wingTe(x) - wingLe(x))));
  const part = (x0: number, x1: number, d: number, z0: (x: number) => number, z1: (x: number) => number, o: Parameters<typeof stretch>[4], at: number[] = []) => stretch(wingPoint, [x0, ...at, x1].flatMap((x, i, a) => (i ? steps(a[i - 1], x, d).slice(1) : [x])), (x) => c(x, z0(x)), (x) => c(x, z1(x)), o);
  // (the walls inside the gaps are dark: a piece's faces that lie wholly in a gap come away from its painted ones)
  const parted = (g: THREE.BufferGeometry, inGap: (x: number, y: number, z: number) => boolean): { skin: THREE.BufferGeometry; gap: THREE.BufferGeometry } => {
    const s = strip(g), p = s.getAttribute('position'), n = s.getAttribute('normal'), ix = s.getIndex(), m = ix ? ix.count : p.count, out = [[], []] as number[][], nor = [[], []] as number[][];
    for (let i = 0; i < m; i += 3) {
      const t = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k)), k = t.every((q) => inGap(p.getX(q), p.getY(q), p.getZ(q))) ? 1 : 0;
      for (const q of t) out[k].push(p.getX(q), p.getY(q), p.getZ(q)), nor[k].push(n.getX(q), n.getY(q), n.getZ(q));
    }
    const [skin, gap] = out.map((a, k) => { const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); h.setAttribute('normal', new THREE.Float32BufferAttribute(nor[k], 3)); h.setIndex(a.slice(0, a.length / 3).map((_, i) => i)); return h; });
    return { skin, gap };
  };
  const shadow: THREE.BufferGeometry[] = [];
  const between = (z: number, a: number, b: number) => z > a - 0.0015 && z < b + 0.0015;
  const front = () => -99, rear = () => 99, slot = (x: number) => slatHinge(x) + 0.004;
  const wing = parted(creased(joinAll([
    part(1.6, FLAP[0], 0.06, front, rear, { n: 40, ends: [false, true] }),
    part(FLAP[0], SLAT[0], 0.06, front, flapHinge, { n: 36, ends: [false, true] }),
    part(SLAT[0], AILERON[1], 0.14, slot, flapHinge, { n: 30, nose: 0.02, ends: [false, false] }),
    part(AILERON[1], SLAT[1], 0.14, slot, rear, { n: 34, nose: 0.02, ends: [true, false] }),
    part(SLAT[1], TIP, 0.06, front, rear, { n: 40, ends: [true, true] }, [6.48]),
  ])), (x, _y, z) => (x > FLAP[0] - 0.01 && x < AILERON[1] + 0.01 && between(z, flapHinge(x), flapHinge(x))) || (x > SLAT[0] - 0.01 && x < SLAT[1] + 0.01 && between(z, slot(x) - 0.02, slot(x))));
  pair(wing.skin);
  shadow.push(wing.gap, mirror(wing.gap));
  pair(creased(wingRoot()));
  setMainWing([1.9, 3, 4, 5, 6, TIP].map((x) => { const le = wingLe(x), te = wingTe(x), [a, b] = wingAt(x, le + (te - le) * 0.42); return { x, le, te, y: (a + b) / 2, t: (b - a) / (te - le) }; }));
  const moving = (g: THREE.BufferGeometry, a: THREE.Vector3, axis: THREE.Vector3, kind: 'lef' | 'flap' | 'aileron' | 'stab', deg: number, wall?: THREE.BufferGeometry) => {
    for (const s of [1, -1] as const) {
      const x = axis.clone();
      if (s < 0) x.x = -x.x;
      if (kind === 'lef') x.negate(); // (the leading edge goes down)
      const c = v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), s > 0 ? x : x.negate(), kind, s, deg);
      if (wall) c.pivot.add(new THREE.Mesh(tone(s > 0 ? wall.clone() : mirror(wall), 0.03).translate(-a.x * s, -a.y, -a.z), pm.duct));
    }
  };
  const hinge = (k: number, x0: number, x1: number, z: (x: number) => number) => { const at = (x: number) => { const [a, b] = wingAt(x, z(x)); return new THREE.Vector3(x, a + (b - a) * k, z(x)); }, a = at(x0); return { a, axis: at(x1).sub(a).normalize() }; };
  {
    const h = hinge(0.3, 2.7, SLAT[1], slatHinge);
    const slat = parted(creased(part(SLAT[0] + 0.006, SLAT[1] - 0.006, 0.12, front, (x) => slatHinge(x) - 0.008, { n: 16 })), (x, _y, z) => between(z, slatHinge(x) - 0.008, slatHinge(x)));
    moving(joinAll([slat.skin, fence(true)]), h.a, h.axis, 'lef', 13, slat.gap);
    for (const [[x0, x1], kind, deg] of [[FLAP, 'flap', 30], [AILERON, 'aileron', 20]] as const) {
      const f = hinge(0.5, x0, x1, (x) => flapHinge(x) + 0.045);
      const flap = parted(creased(part(x0 + 0.006, x1 - 0.006, 0.12, (x) => flapHinge(x) + 0.05, rear, { n: 18, nose: 0.042 })), (x, _y, z) => between(z, flapHinge(x), flapHinge(x) + 0.05));
      moving(joinAll([flap.skin, arm(kind === 'flap' ? 0 : 1, true)]), f.a, f.axis, kind, deg, joinAll([flap.gap, endSeal(kind === 'flap' ? 0 : 1), arm(kind === 'flap' ? 0 : 1, true, true)].map(strip)));
    }
  }

  // --- the tailplanes, moving whole
  moving(creased(stretch(stabPoint, [...steps(STAB.x0, STAB.x1, 0.15), ...steps(STAB.x1, STAB.x2, 0.08).slice(1)], () => 0, () => 1, { n: 28 })), new THREE.Vector3(...STAB.pivot), new THREE.Vector3(1, 0, 0), 'stab', 22);

  // --- the fins and their rudders
  {
    const cut = (y: number) => { const a = finPoint(y, 1e-6)[0][2], b = finPoint(y, 1)[0][2]; return (rudderHinge(y) - a) / (b - a); }, chord = (y: number) => finPoint(y, 1)[0][2] - finPoint(y, 1e-6)[0][2], [y0, y1] = RUDDER_Y;
    const fin = parted(creased(joinAll([
      stretch(finPoint, steps(FIN.y0, y0 - 0.006, 0.1), () => 0, () => 1, { n: 34, ends: [false, true] }),
      stretch(finPoint, steps(y0 - 0.006, y1 + 0.006, 0.14), () => 0, cut, { n: 30, ends: [false, false] }),
      stretch(finPoint, [...steps(y1 + 0.006, FIN.corner, 0.14), ...steps(FIN.corner, FIN.y1, 0.07).slice(1)], () => 0, () => 1, { n: 34 }),
    ])), (_x, y, z) => y > y0 - 0.02 && y < y1 + 0.02 && between(z, rudderHinge(y) - 0.005, rudderHinge(y) + 0.005));
    pair(fin.skin);
    shadow.push(fin.gap, mirror(fin.gap));
    const { skin: g, gap } = parted(creased(stretch(finPoint, steps(y0 + 0.004, y1 - 0.004, 0.14), (y) => cut(y) + 0.028 / chord(y), () => 1, { n: 16, nose: 0.022 })), (_x, y, z) => between(z, rudderHinge(y) - 0.005, rudderHinge(y) + 0.032)), at = (y: number) => new THREE.Vector3(finX(y), y, rudderHinge(y) + 0.03), a = at(y0), axis = at(y1).sub(a).normalize();
    for (const s of [1, -1] as const) {
      const c = v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), new THREE.Vector3(axis.x * s, axis.y, axis.z), 'rudder', s, 25);
      c.pivot.add(new THREE.Mesh(tone(s > 0 ? gap.clone() : mirror(gap), 0.03).translate(-a.x * s, -a.y, -a.z), pm.duct));
    }
  }
  v.addMesh(joinAll(shadow.map((g) => tone(g, 0.03))), pm.duct);

  buildDetailsMig31(v, skin);

  // --- the engines
  const flush = rim();
  for (const s of [-1, 1] as const) {
    const nz = nozzleMig31({ cx: NOZ.x * s, cy: NOZ.y, z0: NOZ.z0, z1: NOZ.z1, r0: NOZ.r0, r1: NOZ.r1, floor: 7.2, rim: (a) => flush(s > 0 ? a : Math.PI - a) }), out = v.addMesh(nz.outer, nz.mat), inn = v.addMesh(nz.inner, pm.nozzleIn);
    inn.userData.detail = true;
    v.morphNozzle(out, inn);
    v.nozzles.push({ pos: new THREE.Vector3(NOZ.x * s, NOZ.y, NOZ.z1 - 0.1), radius: 0.5, depth: 2.1, area: nz.area });
  }
  v.buildFlames(PLUMES.d30);

  const { gear } = v.ac.spec;
  buildGearSet(v, {
    nose: { top: new THREE.Vector3(...PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), r: WHEELS.nose.r, w: WHEELS.nose.w, twin: true, retract: 'aft', doors: false },
    mains: { top: new THREE.Vector3(...PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), ...WHEELS.main, retract: 'forward', outboard: 0, doors: false },
    doorColor: '#b6bec3',
  });
  buildGearMig31(v, paint);
  buildBellyMig31(v, paint);
}
