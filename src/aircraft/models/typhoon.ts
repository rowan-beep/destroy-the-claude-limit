// Eurofighter Typhoon: 15.96 m long, 11.09 m over its wingtip pods, 5.28 m tall. One seat under a long clear canopy; foreplanes ahead of and
// below the windscreen's bow; one wide intake that smiles under the body, a strut in its middle, a ramp ahead of it that keeps the body's own
// slow air out; a 53-degree delta wing with slats and two flaperons a side; one big fin over a long housing that carries the brake parachute
// between the two EJ200 nozzles; the air brake on the spine behind the canopy.

import * as THREE from 'three';
import { AirframeVisual } from './visual';
import { addPilot } from './pilot';
import { Section } from './builder';
import { P2, P3, join as joinAll, strip, mirror, stamp, Livery, skinMaterial, colorize, lathe } from './kit';
import { partMaterials, acrylic } from './parts';
import { buildCanopy, buildGearSet, sectionsFromProfile, setMainWing } from './common';
import { nozzleTyphoon } from './nozzles';
import { liveryTyphoon } from './typhoonPaint';
import { buildGearTyphoon, PINS, WHEELS } from './typhoonGear';
import { buildCockpitTyphoon } from './typhoonCockpit';
import { airbrakeTyphoon, buildDetailsTyphoon, fairing } from './typhoonDetails';
import { SPECS } from '../specs';
import { hull, hoop, sheet, stretch, creased, wing, wingPoint, canardPoint, fin as finPlane, finPoint, finDepth, depthOf, foilAt, slatHinge, flapHinge, outline, glassFoot, glassTop, ENGINE, END_Z, NOSE_Z, WING_IN, ROOT, TIP, SLAT, FLAPS, CANARD_IN, CANARD_TIP, RUDDER, FIN_TOP, CAP_Y, BOW, BOW_Z } from './typhoonShape';
import { PLUMES } from './plume';

const liveries = new Map<string, Livery>();

/** the pilot's eye */
const EYE = new THREE.Vector3(0, 1.14, -3.82);
/** the glass as the cockpit's fittings know it */
const CANOPY: Section[] = [-5.7, -5.5, -5.2, -4.9, -4.6, -4.35, -4, -3.6, -3.2, -2.8, -2.4, -2.1, -1.92].map((z) => { const f = glassFoot(z), t = glassTop(z); return { z, w: Math.max(0.02, f.w), top: Math.max(0.01, t - f.y), bot: 0.02, y: f.y, n: 2.1 }; });
/** the foreplanes turn about a line across the body here */
export const CANARD_PIVOT = new THREE.Vector3(0.62, 0.06, -4.9);
/** the engines' middles and the nozzles' length */
export const NOZ = { x: ENGINE.x, y: ENGINE.y, z0: END_Z, z1: END_Z + 0.536, r0: ENGINE.r, r1: 0.44 } as const;

const spread = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const every = (a: number, b: number, d: number) => spread(a, b, Math.max(1, Math.round((b - a) / d)));

/** the engine's face at the end of the duct: the EJ200's pointed nose, its broad fan blades (it has no fixed vanes ahead of them) and the dark behind. GUESS: how many blades */
function fanFace(f: { x: number; y: number; z: number; r: number }): { still: THREE.BufferGeometry; blades: THREE.BufferGeometry } {
  const hub = 0.125, tone = (g: THREE.BufferGeometry, k: number) => colorize(strip(g), (_p, c) => c.setRGB(k, k, k * 1.02)), g = [
    tone(lathe([[0.001, -0.33], [0.012, -0.322], [0.045, -0.262], [0.08, -0.19], [0.108, -0.12], [hub, -0.05], [hub, 0.02]], 28), 0.055),
    tone(new THREE.RingGeometry(0.05, f.r + 0.02, 44).rotateY(Math.PI).translate(0, 0, -0.002), 0.004),
  ];
  const turning: THREE.BufferGeometry[] = [];
  // each blade turns from flat at its root to steep at its tip
  for (let i = 0; i < 20; i++) {
    const blade = sheet(spread(0, 1, 5).map((u) => { const q = hub - 0.01 + (f.r + 0.006 - hub) * u, a = 0.5 + 0.55 * u, half = 0.034 + 0.012 * u; return [-1, 0, 1].map((e): P3 => [q, e * half * Math.sin(a), -0.05 + e * half * Math.cos(a) + (e ? 0 : 0.004)]); }));
    turning.push(tone(blade.rotateZ((i / 20) * Math.PI * 2), 0.045));
  }
  return { still: joinAll(g).translate(f.x, f.y, f.z), blades: joinAll(turning) };
}

export function buildTyphoon(v: AirframeVisual): void {
  const pm = partMaterials();
  const team = v.ac.team;
  let L = liveries.get(team);
  if (!L) {
    L = liveryTyphoon(team);
    liveries.set(team, L);
  }
  const paint = skinMaterial({ top: new THREE.Color('#758386'), bottom: new THREE.Color('#7d8b8d'), livery: L, roughness: 0.56, metalness: 0.05 });
  v.paintMat = paint;
  const skin = (g: THREE.BufferGeometry) => v.addMesh(stamp(g), paint);
  const pair = (g: THREE.BufferGeometry) => { skin(g); skin(mirror(g)); };

  // --- the body, with the intake under it and the fin's housing
  const body = hull();
  const hullMesh = skin(body.skin);
  v.fuselageSections = sectionsFromProfile((z) => outline(z), NOSE_Z + 0.1, END_Z - 0.05, 40);
  // (pale paint inside the lips, dark within a metre and a half)
  v.addMesh(colorize(body.duct, (p, c) => { const k = 0.11 * Math.exp(-((Math.max(0, p.z + 3.12) / 0.55) ** 1.1)) + 0.004; c.setRGB(k * 0.97, k, k * 1.01); }), pm.duct);
  { const g = fanFace(body.fan); v.addMesh(joinAll([mirror(g.still), g.still]), pm.duct); for (const s of [-1, 1]) v.addFan(g.blades, pm.duct, body.fan.x * s, body.fan.y, body.fan.z, 20); }
  v.addMesh(body.lining, new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.85, metalness: 0.1, side: THREE.DoubleSide })).userData.detail = true;

  // --- the canopy: windscreen and one long clear hood, the bow between them
  v.cockpitEye.copy(EYE);
  buildCanopy(v, CANOPY, BOW_Z, []);
  {
    const arch = v.hideInCockpit.pop() as THREE.Mesh;
    arch.geometry.dispose();
    arch.removeFromParent();
    const glass = v.canopy!, far = glass.children[0] as THREE.Mesh;
    glass.geometry = body.glass(0.001);
    far.geometry = glass.geometry;
    const o = { absorb: 0.3, haze: 0.012, smudge: 0.35 }, p = { color: '#97a1a3', roughness: 0.03, metalness: 0, envMapIntensity: 1.5 };
    glass.material = acrylic(new THREE.MeshStandardMaterial(p), o);
    far.material = acrylic(new THREE.MeshStandardMaterial({ ...p, side: THREE.BackSide }), o);
    skin(hoop(BOW[0], BOW[1], [-0.012, 0.006, 0.007, 0.006, -0.012], 48));
  }
  addPilot(v, EYE.clone(), 0.32, { style: 'eu', stick: 'center', martinBaker: true, own: true, seatless: true });
  buildCockpitTyphoon(v);

  // --- the wing: one long slat and two flaperons a side
  const slat = (x: number) => depthOf(wing, x, slatHinge(x)), trail = (d: number) => (x: number) => depthOf(wing, x, flapHinge(x) + d);
  const [F0, F1, F2] = FLAPS;
  pair(creased(joinAll([
    stretch(wingPoint, [...every(WING_IN, F0, 0.09)], () => 0, trail(0), { n: 26, ends: [false, true] }),
    stretch(wingPoint, every(F0, SLAT[0], 0.13), () => 0, trail(0), { n: 26, ends: [false, true] }),
  ])));
  pair(creased(stretch(wingPoint, every(SLAT[0], SLAT[1], 0.19), slat, trail(0), { n: 24, nose: 0.03, ends: [false, true] })));
  pair(creased(stretch(wingPoint, every(SLAT[1], F2, 0.07), () => 0, trail(0), { n: 26, ends: [true, true] })));
  pair(creased(stretch(wingPoint, every(F2, TIP, 0.05), () => 0, () => 1, { n: 26, ends: [true, false] })));
  setMainWing([ROOT, 2.2, 3.2, 4.2, TIP].map((x) => { const [a, b] = foilAt(wing, x, 0.42), le = wing.le(x), te = wing.te(x); return { x, le, te, y: (a + b) / 2, t: (b - a) / (te - le) }; }));
  const mid = (x: number, z: number, k: number) => { const [a, b] = foilAt(wing, x, depthOf(wing, x, z)); return a + (b - a) * k; };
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
    const h = hinge(0.35, SLAT[0], SLAT[1], slatHinge);
    moving(creased(stretch(wingPoint, every(SLAT[0] + 0.006, SLAT[1] - 0.004, 0.19), () => 0, (x) => depthOf(wing, x, slatHinge(x) - 0.01), { n: 16 })), h.a, h.axis, 'lef', 20);
    for (const [i, [x0, x1, kind]] of ([[F0 + 0.008, F1, 'flap'], [F1, F2 - 0.006, 'aileron']] as const).entries()) {
      const f = hinge(0.5, x0, x1, (x) => flapHinge(x) + 0.045);
      // (each carries the tail of the fairing under it)
      moving(joinAll([creased(stretch(wingPoint, every(x0, x1, 0.2), trail(0.05), () => 1, { n: 18, nose: 0.042 })), fairing(i as 0 | 1, true)]), f.a, f.axis, kind, 25);
    }
  }
  // the pods at the wings' tips
  // (their middle rises a little from front to back)
  // (the left one ends round, a warning receiver's nose at each end; the right one holds the two towed decoys and is cut off square)
  const nose: P2[] = [[0.002, 2.982], [0.02, 2.988], [0.036, 3.01], [0.054, 3.06], [0.082, 3.15], [0.107, 3.3], [0.123, 3.46], [0.132, 3.7], [0.136, 4], [0.136, 4.5]];
  const tipPod = (s: number, tail: P2[]) => {
    const g = lathe([...nose, ...tail], 24, 0, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXY(i, p.getX(i) + 5.364 * s, p.getY(i) - 0.42 + (p.getZ(i) - 3.2) * 0.0633);
    g.computeVertexNormals();
    return creased(g);
  };
  skin(tipPod(-1, [[0.132, 4.8], [0.125, 4.96], [0.112, 5.08], [0.091, 5.2], [0.063, 5.29], [0.036, 5.34], [0.016, 5.357], [0.002, 5.36]]));
  skin(tipPod(1, [[0.135, 4.8], [0.132, 5.1], [0.127, 5.36], [0.122, 5.378], [0.114, 5.38], [0.002, 5.38]]));

  // --- the foreplanes, all-moving
  moving(creased(stretch(canardPoint, every(CANARD_IN, CANARD_TIP, 0.13), () => 0, () => 1, { n: 24, ends: [true, true] })), CANARD_PIVOT, new THREE.Vector3(1, 0, 0), 'canard', 22);

  // --- the fin with its rudder
  {
    const hz = RUDDER.hinge, R0 = RUDDER.y0, R1 = RUDDER.y1;
    skin(creased(joinAll([
      stretch(finPoint, [0.66, 0.73, R0], () => 0, () => 1, { n: 30, ends: [false, true] }),
      stretch(finPoint, every(R0, R1, 0.2), () => 0, (y) => finDepth(y, hz(y)), { n: 24, ends: [false, false] }),
      stretch(finPoint, [R1, 3.2, CAP_Y, ...[0.15, 0.3, 0.45, 0.6, 0.72, 0.83, 0.92, 0.97, 1].map((k) => CAP_Y + (FIN_TOP - CAP_Y) * k)], () => 0, () => 1, { n: 30, ends: [true, false] }),
    ])));
    const at = (y: number) => new THREE.Vector3(0, y, hz(y) + 0.045), a = at(R0);
    v.addSurface(stamp(creased(stretch(finPoint, every(R0 + 0.008, R1 - 0.008, 0.2), (y) => finDepth(y, hz(y) + 0.05), () => 1, { n: 14, nose: 0.04 }))), paint, a, at(R1).sub(a).normalize(), 'rudder', 0, 25);
  }

  // --- dark seals inside the slots of the slats, flaps and rudder: nothing shows through; and the pale strips that close the slots off outside
  {
    const P3 = (x: number, z: number, k = 0.5): [number, number, number] => [x, mid(x, z, k), z];
    const along = (x0: number, x1: number, z: (x: number) => number, d0: number, d1: number, n: number) => sheet(spread(x0, x1, n).map((x) => [P3(x, z(x) + d0), P3(x, z(x) + d1)]));
    const ends = (x0: number, x1: number, z0: (x: number) => number, z1: (x: number) => number) => sheet(spread(0, 1, 14).map((t) => [x0, x1].map((x) => P3(x, z0(x) + (z1(x) - z0(x)) * t))));
    const hz = RUDDER.hinge, up = sheet(spread(RUDDER.y0 - 0.006, RUDDER.y1 + 0.006, 12).map((y) => [-0.012, 0.05].map((d): [number, number, number] => [0, y, hz(y) + d]))), across = (y: number) => sheet(spread(0, 1, 8).map((t) => { const z = hz(y) + (finPlane.te(y) - 0.02 - hz(y)) * t; return [[0, y - 0.012, z], [0, y + 0.012, z]] as [number, number, number][]; }));
    const wings = joinAll([along(SLAT[0], SLAT[1], slatHinge, -0.03, 0.014, 26), along(F0, F2, flapHinge, -0.012, 0.055, 30), ends(F0 - 0.004, F0 + 0.012, flapHinge, (x) => wing.te(x) - 0.012), ends(F2 - 0.01, F2 + 0.004, flapHinge, (x) => wing.te(x) - 0.012), ends(SLAT[0] - 0.004, SLAT[0] + 0.01, (x) => wing.le(x) + 0.02, slatHinge), ends(SLAT[1] - 0.008, SLAT[1] + 0.004, (x) => wing.le(x) + 0.02, slatHinge)]);
    // (a hair below the skin on both faces of the wing and the fin, stopping short of the hinge's own line, which turns inside them)
    const face = (k: 0 | 1) => sheet(spread(F0 + 0.006, F2 - 0.004, 30).map((x) => [-0.004, 0.038].map((d): [number, number, number] => { const z = flapHinge(x) + d, y = foilAt(wing, x, depthOf(wing, x, z))[k]; return [x, y + (k ? -0.0012 : 0.0012), z]; })));
    const side = (s: number) => sheet(spread(RUDDER.y0 + 0.004, RUDDER.y1 - 0.004, 14).map((y) => [-0.004, 0.04].map((d): [number, number, number] => { const z = hz(y) + d, [a, b] = finPoint(y, finDepth(y, z)); return [s * (Math.max(Math.abs(a[0]), Math.abs(b[0])) - 0.0012), y, z]; })));
    const tone = (hex: number) => { const q = new THREE.Color(hex); return (_p: THREE.Vector3, c: THREE.Color) => void c.copy(q); };
    const strips = joinAll([face(0), face(1)]);
    v.addMesh(joinAll([
      colorize(joinAll([wings, mirror(wings), up, across(RUDDER.y0), across(RUDDER.y1)]), tone(0x222426)),
      colorize(joinAll([strips, mirror(strips)]), tone(0x7f8a8b)),
      colorize(joinAll([side(1), side(-1)]), tone(0x9a968e)),
    ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })).userData.detail = true;
  }

  buildDetailsTyphoon(v, skin);
  airbrakeTyphoon(v, hullMesh, paint);

  // --- the engines
  for (const s of [-1, 1]) {
    const nz = nozzleTyphoon({ cx: NOZ.x * s, cy: NOZ.y, z0: NOZ.z0, z1: NOZ.z1, r0: NOZ.r0, r1: NOZ.r1 });
    const nzOut = v.addMesh(nz.outer, nz.mat), nzIn = v.addMesh(nz.inner, pm.nozzleIn);
    nzIn.userData.detail = true;
    v.morphNozzle(nzOut, nzIn);
    v.nozzles.push({ pos: new THREE.Vector3(NOZ.x * s, NOZ.y, NOZ.z1 - 0.03), radius: 0.4, depth: 0.7, area: nz.area });
  }
  v.buildFlames(PLUMES.ej200);

  // --- landing gear
  const { gear } = SPECS.TYPHOON;
  buildGearSet(v, {
    nose: { top: new THREE.Vector3(...PINS.nose), axle: new THREE.Vector3(0, -gear.height + WHEELS.nose.r, gear.nose), ...WHEELS.nose, twin: false, retract: 'aft', doors: false },
    mains: { top: new THREE.Vector3(...PINS.main), axle: new THREE.Vector3(gear.track, -gear.height + WHEELS.main.r, gear.main), ...WHEELS.main, retract: 'inward', outboard: 0.1, doors: false },
    doorColor: '#828a8f',
  });
  buildGearTyphoon(v, paint);
}
