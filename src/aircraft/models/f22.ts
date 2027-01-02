// Lockheed Martin F-22A Raptor: 18.92 m long, 13.56 m span, 5.08 m tall. One seat under a one-piece gold-tinted canopy; a nose with one
// sharp edge all round that runs out over the intakes' lips into the wings; two four-sided intakes; a diamond wing with a flap along its
// whole leading edge, a flaperon and an aileron behind; two canted fins; big tailplanes on short booms; two flat nozzles that swing up and
// down between them.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section } from './builder';
import { P2, P3, lathe, strip, join as joinAll, mirror, stamp, Livery, skinMaterial, colorize } from './kit';
import { partMaterials, acrylic, withMorph } from './parts';
import { buildCanopy, buildGearSet, sectionsFromProfile, setMainWing } from './common';
import { SPECS } from '../specs';
import { ENGINE, hull, sheet, stretch, creased, steps, wingPoint, wingAt, wingLe, wingTe, lefHinge, flapHinge, aileronHinge, stabPoint, finPoint, finDepth, rudderHinge, finAt, finTe, outline, glassX, glassY, FAN, SPLIT, LEF_IN, FLAPERON_IN, AILERON_OUT, WING_IN, CORNER, TIP, STAB_IN, STAB_TIP, STAB_BACK, STAB_PIVOT, RUDDER_LOW, FIN_TOP, NOSE_Z } from './f22Shape';
import { liveryF22, F22_TOP, F22_BOTTOM, FIN_SHEET, GUN_DOOR } from './f22Paint';
import { beam, bulkhead, flapLiner, flapSides, flapSkin, holed, hookFairing, opened, pipe, punched, shroudLip, walls, EXIT, SWING } from './f22Nozzle';
import { buildCockpitF22, EYE } from './f22Cockpit';
import { buildGearF22, PINS, WHEELS } from './f22Gear';
import { buildBaysF22 } from './f22Bays';
import { buildDetailsF22, fairing } from './f22Details';
import { buildGunDoor } from './gunDoor';
import { PLUMES } from './plume';

export { bayInteriorMaterial, skinPanel, swingSign } from './bayPanels';

const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const spread = (a: number, b: number, n: number) => range(n + 1, (i) => a + ((b - a) * i) / n);
const liveries = new Map<string, Livery>();

/** the glass as the cockpit's fittings know it */
const CANOPY: Section[] = [-6.86, -6.7, -6.5, -6.2, -5.9, -5.6, -5.3, -5, -4.7, -4.4, -4.15, -3.95].map((z) => { const w = glassX(z), y = glassY(w, z); return { z, w: Math.max(0.02, w), top: Math.max(0.01, glassY(0, z) - y), bot: 0.02, y, n: 2.15 }; });

/** the engine's face at the end of a duct: a round nose, the fan's broad blades and the dark behind them */
function fanFace(): { still: THREE.BufferGeometry; blades: THREE.BufferGeometry } {
  const r = FAN.r, hub = 0.12, tone = (g: THREE.BufferGeometry, k: number) => colorize(strip(g), (_p, c) => c.setRGB(k, k, k * 1.02)), g = [
    tone(lathe([0, 0.18, 0.36, 0.54, 0.72, 0.88, 1].map((u): P2 => [Math.max(0.001, hub * Math.sin(u * 1.62)), -0.15 - hub * Math.cos(u * 1.62)]).concat([[hub, 0.02]]), 28), 0.03),
    tone(new THREE.RingGeometry(0.05, r + 0.03, 44).rotateY(Math.PI).translate(0, 0, 0.055), 0.004),
  ];
  const turning: THREE.BufferGeometry[] = [];
  // each blade turns from flat at its root to steep at its tip
  for (let i = 0; i < 24; i++) {
    const blade = sheet(range(6, (k) => { const u = k / 5, q = hub - 0.01 + (r + 0.006 - hub) * u, a = 0.55 + 0.55 * u, half = 0.03 + 0.014 * u; return [-1, 0, 1].map((e): P3 => [q, e * half * Math.sin(a), -0.05 + e * half * Math.cos(a) + (e ? 0 : 0.004)]); }));
    turning.push(tone(blade.rotateZ((i / 24) * Math.PI * 2), 0.028));
  }
  return { still: joinAll(g).translate(FAN.x, FAN.y, FAN.z - 0.02), blades: joinAll(turning) };
}

export function buildF22(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = liveryF22(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color(F22_TOP), bottom: new THREE.Color(F22_BOTTOM), livery: L, roughness: 0.5, metalness: 0.15, finSheet: FIN_SHEET, plainWall: { x: 0.54, z0: -3.72, z1: -2.8, y: -0.1, at: [-4.55, -0.72] }, coated: true, openSide: [3.4, 7.9, 0.08, 0.82] });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);
  const pair = (g: THREE.BufferGeometry) => { skin(g); skin(mirror(g)); };

  // --- the body with its two intakes
  const body = hull();
  skin(body.skin);
  v.fuselageSections = sectionsFromProfile((z) => outline(z), NOSE_Z + 0.05, 6.9, 44);
  v.addMesh(colorize(body.duct, (p, c) => { const k = 0.1 * Math.exp(-((Math.max(0, p.z + 3.6) / 1.8) ** 1.4)) + 0.016; c.setRGB(k * 0.97, k, k * 1.02); }), pm.duct);
  { const g = fanFace(); v.addMesh(joinAll([g.still, mirror(g.still)]), pm.duct).userData.detail = true; for (const s of [-1, 1]) v.addFan(g.blades, pm.duct, FAN.x * s, FAN.y, FAN.z - 0.02, 24); }

  // --- the canopy: one piece of glass, gold from the film inside it
  v.cockpitEye.copy(EYE);
  buildCanopy(v, CANOPY, -5, []);
  {
    const arch = v.hideInCockpit.pop() as THREE.Mesh;
    arch.geometry.dispose();
    arch.removeFromParent();
    const glass = v.canopy!, far = glass.children[0] as THREE.Mesh;
    glass.geometry = body.glass(0.001);
    far.geometry = glass.geometry;
    const o = { absorb: 0.34, haze: 0.012, smudge: 0.35 }, p = { color: '#b08a4e', roughness: 0.03, metalness: 0.35, envMapIntensity: 1.5 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
  }
  addPilot(v, EYE.clone(), 0.32, { style: 'us', stick: 'side', martinBaker: false, own: true, seatless: true });

  buildCockpitF22(v);

  // --- the wing: a leading-edge flap, a flaperon and an aileron a side
  const part = (x0: number, x1: number, d: number, z0: (x: number) => number, z1: (x: number) => number, o: Parameters<typeof stretch>[4], at: number[] = []) => stretch(wingPoint, [x0, ...at, x1].flatMap((x, i, a) => (i ? steps(a[i - 1], x, d).slice(1) : [x])), (x) => Math.max(0, (z0(x) - wingLe(Math.max(x, WING_IN))) / (wingTe(x) - wingLe(Math.max(x, WING_IN)))), (x) => Math.min(1, (z1(x) - wingLe(Math.max(x, WING_IN))) / (wingTe(x) - wingLe(Math.max(x, WING_IN)))), o);
  const front = () => -99, rear = () => 99, tail = (x: number) => (x < SPLIT ? flapHinge(x) : aileronHinge(x));
  pair(creased(joinAll([
    part(WING_IN - 0.01, LEF_IN, 0.05, front, flapHinge, { n: 40, ends: [false, false] }, [WING_IN]),
    // (each piece runs 4 mm on into its neighbour: no hairline between them)
    part(LEF_IN - 0.004, SPLIT + 0.004, 0.14, lefHinge, flapHinge, { n: 30, nose: 0.02, ends: [false, false] }),
    part(SPLIT, AILERON_OUT + 0.004, 0.16, lefHinge, aileronHinge, { n: 26, nose: 0.02, ends: [false, false] }),
    part(AILERON_OUT, TIP, 0.1, lefHinge, rear, { n: 26, nose: 0.02, ends: [false, true] }, [CORNER]),
  ])));
  setMainWing([2.2, 3.2, 4.4, CORNER, TIP].map((x) => { const le = wingLe(x), te = wingTe(x), [a, b] = wingAt(x, le + (te - le) * 0.42); return { x, le, te, y: (a + b) / 2, t: (b - a) / (te - le) }; }));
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
    const h = hinge(0.35, LEF_IN, TIP, lefHinge);
    // (a tongue on the flaperon's outer end closes the gap to the aileron: it goes with the flaperon, so nothing is left standing between the two)
    const tongue = [false, true].map((turn) => creased(sheet(spread(0, 1, 12).map((t) => [SPLIT - 0.01, SPLIT + 0.008].map((x): P3 => { const z0 = flapHinge(x) + 0.06, z = z0 + (wingTe(x) - 0.012 - z0) * t; return [x, mid(x, z, 0.5), z]; })), turn)));
    moving(creased(part(LEF_IN + 0.006, TIP, 0.15, front, (x) => lefHinge(x) - 0.01, { n: 16 })), h.a, h.axis, 'lef', 25);
    for (const [x0, x1, kind, hz, deg, k] of [[FLAPERON_IN, SPLIT - 0.006, 'flap', flapHinge, 30, 0], [SPLIT + 0.006, AILERON_OUT - 0.006, 'aileron', aileronHinge, 25, 1]] as const) {
      const f = hinge(0.5, Math.max(2.6, x0), x1, (x) => hz(x) + 0.05);
      moving(joinAll([creased(part(x0, x1, 0.13, (x) => hz(x) + 0.055, rear, { n: 18, nose: 0.048 })), fairing(k, true), ...(k ? [] : tongue)]), f.a, f.axis, kind, deg);
    }
  }

  // --- the tailplanes, moving whole
  moving(creased(stretch(stabPoint, [...steps(STAB_IN, STAB_BACK, 0.1), ...steps(STAB_BACK, STAB_TIP, 0.17).slice(1)], () => 0, () => 1, { n: 26 })), new THREE.Vector3(...STAB_PIVOT), new THREE.Vector3(1, 0, 0), 'stab', 25);

  // --- the canted fins with their rudders
  {
    const cut = (h: number) => finDepth(h, rudderHinge(h)), top = FIN_TOP - 0.3;
    pair(creased(joinAll([
      stretch(finPoint, [-0.16, 0, 0.1, RUDDER_LOW], () => 0, () => 1, { n: 34, ends: [false, true] }),
      stretch(finPoint, steps(RUDDER_LOW - 0.003, top, 0.16), () => 0, cut, { n: 24, ends: [false, true] }),
      stretch(finPoint, [top - 0.002, FIN_TOP - 0.15, FIN_TOP - 0.03, FIN_TOP - 0.015, FIN_TOP - 0.004, FIN_TOP], () => 0, () => 1, { n: 28, ends: [true, true] }),
    ])));
    const g = creased(stretch(finPoint, steps(RUDDER_LOW + 0.01, top - 0.008, 0.16), (h) => finDepth(h, rudderHinge(h) + 0.05), () => 1, { n: 14, nose: 0.045 }));
    const at = (h: number) => new THREE.Vector3(...finAt(h, 0, rudderHinge(h) + 0.05)), a = at(RUDDER_LOW), axis = at(top).sub(a).normalize();
    for (const s of [1, -1] as const) v.addSurface(stamp(s > 0 ? g.clone() : mirror(g)), paint, new THREE.Vector3(a.x * s, a.y, a.z), new THREE.Vector3(axis.x * s, axis.y, axis.z), 'rudder', s, 30);
  }

  // --- dark seals inside the slots of the flaps and rudders: nothing shows through
  {
    const at = (x: number, z: number): P3 => [x, mid(x, z, 0.5), z];
    const along = (x0: number, x1: number, z: (x: number) => number, d0: number, d1: number, n: number) => sheet(spread(x0, x1, n).map((x) => [at(x, z(x) + d0), at(x, z(x) + d1)]));
    const ends = (x0: number, x1: number, z0: (x: number) => number, z1: (x: number) => number) => sheet(spread(0, 1, 14).map((t) => [x0, x1].map((x) => at(x, z0(x) + (z1(x) - z0(x)) * t))));
    // (the wing's own end walls beside the flaps, a hair inside its skin; near the body the wing's stations slant along its foot)
    const station = (x: number, z: number) => wingPoint(x, (z - wingLe(x)) / (wingTe(x) - wingLe(x)));
    const wall = (x: number, z0: number, z1: number, turn: boolean) => sheet(spread(z0, z1, 12).map((z) => station(x, z).map(([a, b, c], k): P3 => [a, b + (k ? -0.0002 : 0.0002), c])), turn);
    const top = FIN_TOP - 0.3, up = sheet(spread(RUDDER_LOW - 0.004, top + 0.006, 12).map((h) => [-0.012, 0.052].map((d) => finAt(h, 0, rudderHinge(h) + d))));
    const shut = (h: number) => sheet(spread(0, 1, 8).map((t) => [-0.012, 0.012].map((d) => finAt(h + d, 0, rudderHinge(h) + (finTe(h) - 0.02 - rudderHinge(h)) * t))));
    const g = joinAll([along(LEF_IN, TIP - 0.004, lefHinge, -0.03, 0.012, 20), along(FLAPERON_IN + 0.02, SPLIT, flapHinge, -0.012, 0.07, 18), along(SPLIT, AILERON_OUT, aileronHinge, -0.012, 0.07, 12),
      sheet(spread(0, 1, 14).map((t) => [LEF_IN - 0.004, LEF_IN + 0.014].map((x): P3 => { const [a, b] = station(x, wingLe(x) + 0.006 + (lefHinge(x) - wingLe(x) - 0.006) * t); return [a[0], (a[1] + b[1]) / 2, a[2]]; }))), ends(AILERON_OUT - 0.014, AILERON_OUT + 0.004, aileronHinge, (x) => wingTe(x) - 0.015), wall(LEF_IN, wingLe(LEF_IN) + 0.004, lefHinge(LEF_IN) + 0.01, false), wall(SPLIT, flapHinge(SPLIT) - 0.01, aileronHinge(SPLIT) + 0.004, true), wall(AILERON_OUT, aileronHinge(AILERON_OUT) - 0.01, wingTe(AILERON_OUT) - 0.004, true), up, shut(RUDDER_LOW - 0.004), shut(top + 0.004)]);
    // (covers a hair below the skin over the slots, above and below)
    const cover = joinAll(([0, 1] as const).flatMap((k) => ([[WING_IN, SPLIT - 0.004, flapHinge], [SPLIT + 0.004, AILERON_OUT - 0.004, aileronHinge]] as const).map(([a, b, z0]) => sheet(spread(a, b, 20).map((x) => [-0.004, 0.02, 0.046].map((d): P3 => { const p = station(x, z0(x) + d)[k]; return [p[0], p[1] + (k ? -0.0015 : 0.0015), p[2]]; })), !k))));
    const tone = (q: THREE.BufferGeometry, hex: number) => { const t = new THREE.Color(hex); return colorize(joinAll([q, mirror(q)]), (_p, c) => void c.copy(t)); };
    v.addMesh(tone(g, 0x222426), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })).userData.detail = true;
    pair(cover);
  }

  // --- no brake panel: both rudders swing outward, the ailerons go up and the flaperons down
  v.rudderBrake = 0.75;
  v.surfaceBrake = { aileron: -20, flap: 20 };

  // --- the tail end: the beam with the hook's fairing, the nozzles' walls and pipes, and their flaps
  pair(beam());
  pair(hookFairing());
  {
    const dark = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9, metalness: 0.1 }), lip = shroudLip(), wall = walls();
    pair(lip.edge);
    v.addMesh(joinAll([bulkhead(), mirror(bulkhead()), lip.roof, mirror(lip.roof), wall.seals, mirror(wall.seals)]), dark).userData.detail = true;
    v.addMesh(holed(joinAll([wall.plates, mirror(wall.plates)])), new THREE.MeshStandardMaterial({ vertexColors: true, map: punched(), roughness: 0.62, metalness: 0.35 })).userData.detail = true;
    const place = (g: THREE.BufferGeometry) => g.translate(-SWING[0], -SWING[1], -SWING[2]), sides = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.4 });
    // (all of it is drawn from the point the nozzles swing about, so that the fire inside knows where its axis is)
    const still = new THREE.Group();
    still.position.set(...SWING);
    v.body.add(still);
    for (const s of [1, -1] as const) {
      const hand = (g: THREE.BufferGeometry) => (s > 0 ? g : mirror(g)), swing = new THREE.Group();
      swing.position.set(...SWING);
      v.body.add(swing);
      v.addMesh(place(hand(pipe())), pm.nozzleIn, still);
      const moved: THREE.Mesh[] = [];
      for (const up of [1, -1] as const) {
        const both = (g: THREE.BufferGeometry, painted = false) => { const a = hand(g.clone()), b = hand(opened(g, up)); return withMorph(place(painted ? stamp(a) : a), place(b)); };
        moved.push(v.addMesh(both(flapSkin(up), true), paint, swing));
        const inner = v.addMesh(both(flapLiner(up)), pm.nozzleIn, swing), side = v.addMesh(both(flapSides(up)), sides, swing);
        side.userData.detail = true;
        moved.push(inner, side);
      }
      v.morphNozzle(...moved);
      v.nozzles.push({ pos: new THREE.Vector3(ENGINE.x * s, 0, EXIT.z - SWING[2]), radius: EXIT.r, parent: swing, depth: EXIT.z - EXIT.deep, aspect: EXIT.aspect, area: EXIT.area, swing: 0.6, servo: 2, softRoot: true });
      v.vectoring.push({ pivot: swing, side: s });
    }
    v.buildFlames(PLUMES.f119);
  }

  // --- the landing gear, the weapon bays, the gun's door
  const { gear } = SPECS.F22, pin = (p: readonly number[]) => new THREE.Vector3(p[0], p[1], p[2]);
  buildGearSet(v, {
    nose: { top: pin(PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), ...WHEELS.nose, twin: false, retract: 'forward', doors: false },
    mains: { top: pin(PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), ...WHEELS.main, retract: 'forward', outboard: 0, doors: false },
    doorColor: '#7c7f82',
  });
  buildGearF22(v, paint);
  buildBaysF22(v, paint);
  buildDetailsF22(v, skin);
  // the gun's door, on the right shoulder where the wing's leading edge starts: hung on its inner edge, it stands up while the gun fires
  buildGunDoor(v, paint, {
    side: 1, plan: GUN_DOOR, floor: -0.12, open: 104,
    muzzle: [1.66, 0.02, -0.45], barrels: { n: 6, ring: 0.04, r: 0.014, back: 0.38, drop: 0.03 }, inner: 0x5d6163, edge: 0x9a9b6c, rib: 0xb9bab4,
  });
}
