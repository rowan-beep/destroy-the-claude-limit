// The Gripen E, measured on a 3D model of the real jet and checked on photographs: its size, the closed skin, the intakes down to the fan, the
// gear that folds forward into its bays, the doors, the front flaps, the weapon stations with their own pylons, and its own drop tank.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(3)} (want ${b} +- ${tol})`);

async function jet() {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const { buildGripen } = await import('../../src/aircraft/models/gripen');
  const ac = new Aircraft('GRIPEN', 'blue', 'T');
  const v = new AirframeVisual(ac);
  buildGripen(v);
  v.root.updateMatrixWorld(true);
  return { v, ac };
}
type Jet = Awaited<ReturnType<typeof jet>>;
/** fly it at the given pose for three seconds */
const pose = ({ v, ac }: Jet, set: Record<string, unknown>) => {
  Object.assign(ac.fm, { onGround: false, agl: 500 }, set);
  for (let i = 0; i < 60; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
};
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const corners = (g: THREE.BufferGeometry, M = new THREE.Matrix4()): THREE.Vector3[][] => {
  const p = g.getAttribute('position'), ix = g.getIndex(), n = ix ? ix.count : p.count, out: THREE.Vector3[][] = [];
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
  for (let i = 0; i + 2 < n; i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  return out;
};
/** the triangles in sight of the meshes `sel` takes under `top`, in the body's frame */
const tris = (v: Jet['v'], sel: (m: THREE.Mesh) => boolean = () => true, top: THREE.Object3D = v.body): THREE.Vector3[][] => {
  const out: THREE.Vector3[][] = [], inv = v.body.matrixWorld.clone().invert();
  top.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !sel(m)) return;
    for (let q: THREE.Object3D | null = m; q; q = q.parent) if (!q.visible) return;
    for (const t of corners(m.geometry, inv.clone().multiply(m.matrixWorld))) out.push(t);
  });
  return out;
};
const solid = (m: THREE.Mesh) => !(m.material as THREE.Material).transparent && (m.material as THREE.Material).blending !== THREE.AdditiveBlending;
/** how far along the ray it first meets one of the triangles (`front`: one that faces it, as the screen shows them) */
const hit = (T: THREE.Vector3[][], from: number[], to: number[], front = false): number => {
  const a = V(from[0], from[1], from[2]), ray = new THREE.Ray(a, V(to[0], to[1], to[2]).sub(a).normalize()), h = new THREE.Vector3();
  let d = Infinity;
  for (const [p, q, r] of T) if (ray.intersectTriangle(p, q, r, front, h)) d = Math.min(d, h.distanceTo(a));
  return d;
};

test('Gripen E: the published size, one seat, both sides alike', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.GRIPEN;
  assert.equal(S.crew, 1);
  const j = await jet();
  assert.equal(j.v.pilots.length, 1);
  pose(j, { gearPos: 0 });
  const b = new THREE.Box3().setFromPoints(tris(j.v, solid).flat());
  // 15.2 m long with its probe, 8.6 m across, 4.5 m tall on its wheels
  near(b.max.z - b.min.z, 15.2, 0.12, 'length');
  near(b.max.x - b.min.x, 8.6, 0.06, 'span over the wingtip rails');
  near(b.max.x + b.min.x, 0, 0.004, 'left and right alike');
  near(b.max.y + S.gear.height, 4.5, 0.12, 'height on its wheels');
});

test('Gripen E: every mesh is whole triangles with real numbers', async () => {
  const j = await jet();
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, `a mesh has ${n} corners`);
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('Gripen E: the nose runs smooth into the windscreen, and the wings, foreplanes and fin stand where they were measured', async () => {
  const G = await import('../../src/aircraft/models/gripenShape');
  let wide = 0, up = -9;
  for (let z = G.NOSE_Z + 0.06; z <= -4.5; z += 0.04) {
    const r = G.outline(z), xs = Math.max(...r.map((p) => p[0])), hi = Math.max(...r.map((p) => p[1]));
    assert.ok(xs >= wide - 1.5e-3 && hi >= up - 1e-3, `the nose has a dip at z ${z.toFixed(2)}`);
    [wide, up] = [xs, hi];
  }
  // (beside the glass's round tip the skin climbs evenly: no step, no ripple)
  const T = corners(G.hull().skin).filter((t) => t.some((p) => p.z > -4.8) && t.some((p) => p.z < -3.9));
  const at = (x: number, z: number) => 3 - hit(T, [x, 3, z], [x, -3, z]);
  for (const s of [-1, 1]) for (const x of [0.28, 0.32, 0.36]) for (let z = -4.7; z < -4.02 && (z < -4.5 || x > G.glassFoot(z + 0.02).w + 0.01); z += 0.02) {
    const a = at(x * s, z), b = at(x * s, z + 0.02), slope = (b - a) / 0.02;
    assert.ok(slope > 0.09 && slope < 0.36, `a crease ahead of the windscreen at ${(x * s).toFixed(2)}, ${z.toFixed(2)}: ${slope.toFixed(2)}`);
  }
  near(G.wingLe(2.2), 1.33, 0.03, 'wing, leading edge');
  near(G.wingRear(2.2), 5.05, 0.03, 'wing, trailing edge');
  assert.ok(G.wingLe(G.TOOTH + 0.05) < G.wingLe(G.TOOTH - 0.05) - 0.1, 'the leading edge has its step');
  near(G.canardPoint(2, 0)[0][2], -0.68, 0.04, 'foreplane, leading edge');
  near(G.finRear(2.4), 6.78, 0.03, 'fin, trailing edge');
});

test('Gripen E: no looking through the jet: not at the intakes, the nozzle, the hinges, the fin\'s foot, the cockpit or the shut belly', async () => {
  const j = await jet(), G = await import('../../src/aircraft/models/gripenShape'), { belly } = await import('../../src/aircraft/models/gripenGear');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid), E = G.ENGINE;
  for (const [x, y] of [[0, 0], [0.12, 0.08], [-0.15, 0.05], [0, -0.2], [0.3, 0.1], [-0.05, 0.3]]) assert.ok(hit(T, [x, E.y + y, 9.5], [x, E.y + y, 2]) < 8, `daylight up the nozzle at ${x}, ${y}`);
  for (const s of [1, -1]) {
    for (const [x, y] of [[0.62, 0.05], [0.7, 0.2], [0.8, 0], [0.66, -0.25], [0.8, -0.2]]) assert.ok(hit(T, [x * s, y, -4], [x * s, y, 4]) < 7.5, `daylight in an intake at ${x * s}, ${y}`);
    for (let x = 1.15; x < 4; x += 0.29) { const z = G.elevonHinge(x); for (const d of [-0.004, 0.012, 0.03]) assert.ok(hit(T, [x * s, 2, z + d], [x * s, -3, z + d]) < 3, `daylight at the elevons' hinge at ${(x * s).toFixed(2)}`); }
    // from behind and above, at the corner where the rudder's stub meets the fairing at the fin's foot
    for (let y = 0.68; y < 0.8; y += 0.008) for (const x of [0.06, 0.08, 0.1, 0.12]) assert.ok(hit(T, [x * s * 3, y + 1, 8.4], [x * s, y, G.STUB_Z]) < 3.6, `daylight at the fin's foot at ${(x * s).toFixed(2)}, ${y.toFixed(3)}`);
    // down through the glass past the consoles, and at the windscreen's foot
    for (let z = -3.6; z < -2.7; z += 0.03) for (let x = 0; x < 0.44; x += 0.03) { const to = V(x * s, 0.3, z), from = V(-1.33 * s, 1.29, 0.77).add(to); assert.ok(hit(T, from.toArray(), to.toArray(), true) < 3, `a hole beside the pilot at ${(x * s).toFixed(2)}, ${z.toFixed(2)}`); }
    for (let z = -4.46; z < -4; z += 0.02) { const f = G.glassFoot(z); for (const k of [0, 0.4, 0.8, 0.96]) assert.ok(hit(T, [f.w * k * s, 2, z], [f.w * k * s, -2, z]) < 2 - f.y + 0.05, `a hole at the windscreen's foot at ${z.toFixed(2)}`); }
  }
  for (let y = 0.85; y < 2; y += 0.13) for (const d of [-0.003, 0.012, 0.03]) assert.ok(hit(T, [-3, y, G.RUDDER.hinge(y) + d], [3, y, G.RUDDER.hinge(y) + d]) < 3.2, `daylight at the rudder's hinge at ${y.toFixed(2)}`);
  // from below, over the bays: the first thing is the skin, or a shut door
  for (const [x0, x1, z0, z1] of [[0, 0.22, -3.45, -1.65], [0.78, 1.36, 0.36, 2.34]]) for (let z = z0; z < z1; z += 0.093) for (let x = x0; x < x1; x += 0.071) for (const s of [-1, 1]) {
    const y = belly(x, z), d = hit(T, [x * s, -3, z], [x * s, 0, z]) - 3;
    assert.ok(d < y + 0.03, `a hole in the shut belly at x ${(x * s).toFixed(2)}, z ${z.toFixed(2)}: ${((d - y) * 100).toFixed(1)} cm deep`);
  }
});

test('Gripen E: both intakes lead to the engine\'s one fan, and nothing stands in the ducts', async () => {
  const j = await jet(), { hull, FAN } = await import('../../src/aircraft/models/gripenShape');
  pose(j, { gearPos: 0 });
  const D = corners(hull().duct), all = tris(j.v, solid).filter((t) => t.some((p) => p.z > -2.7) && t.some((p) => p.z < 3.1));
  for (const s of [-1, 1]) {
    // from inside the duct at its half of the fan
    for (let i = 0; i < 12; i++) for (const r of [0.12, 0.25, 0.37]) {
      const a = ((i + 0.5) / 12) * Math.PI - Math.PI / 2, to = V((Math.cos(a) * r + 0.02) * s, FAN.y + Math.sin(a) * r, FAN.z), from = V(0.25 * s, FAN.y, 1.9);
      assert.ok(hit(all, from.toArray(), to.toArray()) < from.distanceTo(to) + 0.12, `daylight at the fan, ${(a * 57.3).toFixed(0)} degrees, ${r} m out`);
    }
    // from its middle out to every side, the duct's own wall comes first (the foreplane's pivot and its fairing stay outside)
    for (let z = -2.2; z < -0.6; z += 0.08) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * 2 * Math.PI, m = [0.74 * s, 0, z], out = [0.74 * s + Math.cos(a), Math.sin(a), z], d = hit(D, m, out);
      if (d < 0.6) assert.ok(hit(all, m, out) > d - 0.003, `something pokes into the duct at z ${z.toFixed(2)}, ${(a * 57.3).toFixed(0)} degrees`);
    }
  }
});

test('Gripen E: both main legs fold forward and in, the nose leg back, behind shut doors', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), { belly } = await import('../../src/aircraft/models/gripenGear'), g = SPECS.GRIPEN.gear;
  const legs = v.gear.filter((l) => l.rig), nose = legs.find((l) => Math.abs(l.rig!.hinge.x) < 0.01)!, mains = legs.filter((l) => l !== nose);
  assert.equal(mains.length, 2);
  const at = (o: THREE.Object3D) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  Object.assign(j.ac.fm, { gearPos: 1, onGround: true, agl: 0 });
  for (let i = 0; i < 40; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
  for (const m of mains) {
    const w = at(m.rig!.wheels[0]);
    near(Math.abs(w.x), g.track, 0.04, 'main wheel, out');
    near(w.z, g.main, 0.04, 'main wheel, back');
  }
  near(at(nose.rig!.wheels[0]).z, g.nose, 0.04, 'nose wheel');
  assert.equal(nose.rig!.wheels.length, 1, 'one nose wheel');
  // the nose wheel trails behind its leg on an arm, which hangs down off the ground; the shock's foot stays on the arm
  const arm = nose.rig!.arm!, foot = () => { const f = new THREE.Vector3().setFromMatrixPosition(arm.shock.m2.matrixWorld); return arm.o.worldToLocal(f).distanceTo(arm.shock.b); }, down = at(nose.rig!.wheels[0]);
  assert.ok(down.z > at(arm.o).z + 0.25, 'the nose wheel stands well behind the pin of its arm');
  assert.ok(foot() < 1e-3, 'the shock stands on the arm');
  pose(j, { gearPos: 1 });
  const out = legs.map((l) => at(l.rig!.wheels[0])), hung = out[legs.indexOf(nose)];
  assert.ok(hung.y < down.y - 0.08 && hung.z < down.z - 0.1 && foot() < 1e-3, `in the air the arm hangs down: from ${down.toArray().map((q) => q.toFixed(2))} to ${hung.toArray().map((q) => q.toFixed(2))}`);
  pose(j, { gearPos: 0.03 });
  legs.forEach((l, i) => {
    const w = at(l.rig!.wheels[0]), o = out[i], way = `a wheel goes from ${o.toArray().map((q) => q.toFixed(2))} to ${w.toArray().map((q) => q.toFixed(2))}`;
    assert.ok(w.y > o.y + 0.7 && (l === nose ? w.z > o.z + 0.7 : w.z < o.z - 0.7), way);
  });
  // nothing of the wheels hangs out of the shut belly
  pose(j, { gearPos: 0.001 });
  const inv = v.body.matrixWorld.clone().invert(), p = new THREE.Vector3();
  for (const l of legs) l.rig!.wheels.forEach((w) => w.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const a = m.geometry.getAttribute('position'), M = inv.clone().multiply(m.matrixWorld);
    for (let i = 0; i < a.count; i += 3) {
      p.fromBufferAttribute(a, i).applyMatrix4(M);
      const lo = belly(Math.abs(p.x), p.z);
      assert.ok(p.y > lo, `a stowed wheel reaches ${((lo - p.y) * 100).toFixed(1)} cm below the belly at ${p.toArray().map((q) => q.toFixed(2))}`);
    }
  }));
});

test('Gripen E: the big doors shut again once the legs are down, the plates on the legs stay out', async () => {
  const j = await jet(), { v } = j, doors = v.gear.filter((l) => l.door), turned = (gp: number) => { pose(j, { gearPos: gp }); return doors.map((d) => 2 * Math.acos(Math.min(1, Math.abs(d.pivot.quaternion.w)))); };
  const shut = turned(0), mid = turned(0.5), down = turned(1), cycle = doors.filter((d) => d.cycle);
  assert.equal(cycle.length, 6, 'the outer door, the corner door and the long nose door on each side');
  doors.forEach((d, i) => {
    assert.ok(shut[i] < 0.01, 'a door stands open with the gear up');
    assert.ok(d.cycle ? mid[i] > 0.8 && down[i] < 0.01 : down[i] > 0.5, `a door: ${mid[i].toFixed(2)} on the way, ${down[i].toFixed(2)} down`);
  });
});

test('Gripen E: on the main legs the torque links stay ahead of the plate behind them, and the hose on its two ends, through all the shock gives', async () => {
  const j = await jet(), { v } = j, mains = v.gear.filter((l) => l.rig && Math.abs(l.rig.hinge.x) > 0.1), plates = v.gear.filter((l) => l.door && !l.cycle && l.follow && l.follow.rig!.hinge.x !== 0);
  assert.equal(plates.length, 2, 'a plate behind each main leg');
  const ends: number[] = [];
  for (const ground of [true, false]) {
    pose(j, { gearPos: 1, onGround: ground, agl: ground ? 0 : 500 });
    for (const m of mains) {
      const r = m.rig!, h = r.loops![0], a = m.pivot.localToWorld(h.a.clone()), low = r.lower.getWorldPosition(new THREE.Vector3()).distanceTo(a), K = V(0, 0, 0);
      assert.ok(h.o.getWorldPosition(K).distanceTo(a) < 1e-3, 'the hose hangs at the cylinder');
      ends.push(low);
      const tip = h.o.localToWorld(V(0, 1, 0)), foot = r.lower.parent!.localToWorld(h.b.clone().add(r.lower.position));
      assert.ok(tip.distanceTo(foot) < 1e-3, `the hose ends ${(tip.distanceTo(foot) * 1000).toFixed(1)} mm from the foot`);
      const plate = tris(v, () => true, plates.find((p) => p.follow === m)!.pivot), links = [r.links!.upper, r.links!.lower].flatMap((o) => tris(v, () => true, o)).flat().filter((_, i) => i % 7 === 0), q = V(0, 0, 0);
      let gap = Infinity;
      for (const [A, B, C] of plate) { const t = new THREE.Triangle(A, B, C); if (t.getArea() > 1e-9) for (const p of links) if (p.distanceToSquared(A) < 0.09) gap = Math.min(gap, t.closestPointToPoint(p, q).distanceTo(p)); }
      assert.ok(gap > 0.004, `the torque links stand ${(gap * 1000).toFixed(1)} mm from the plate behind them (${ground ? 'on the ground' : 'in the air'})`);
    }
  }
  assert.ok(Math.abs(ends[0] - ends[2]) > 0.05, 'the shock moves between the two');
});

test('Gripen E: the folded main wheels touch neither the big doors as they open nor the bays', async () => {
  const j = await jet(), { v } = j;
  for (const gearPos of [0.03, 0.05, 0.08]) {
    pose(j, { gearPos });
    const m = v.gear.find((l) => l.rig && l.rig.hinge.x > 0.1)!, w = m.rig!.wheels[0], C = v.body.worldToLocal(w.getWorldPosition(new THREE.Vector3()));
    const tyre = tris(v, (o) => (o.material as THREE.MeshStandardMaterial).color?.getHex() === 0x1c1c1d, w).flat().filter((_, i) => i % 11 === 0);
    assert.ok(tyre.length > 200, 'the tyre is there');
    const doors = v.gear.filter((l) => l.door && l.cycle && l.pivot.position.x > 0.3).flatMap((d) => tris(v, () => true, d.pivot)).filter((t) => t.some((p) => p.distanceTo(C) < 0.6));
    for (const p of tyre) {
      // straight down from the tyre's lower half there is a door, not above it
      if (p.y > C.y) continue;
      const up = hit(doors, [p.x, C.y + 0.02, p.z], [p.x, C.y - 1, p.z]);
      assert.ok(C.y + 0.02 - up < p.y - 0.001, `gear at ${gearPos}: a door stands ${((C.y + 0.02 - up - p.y) * 1000).toFixed(1)} mm into the tyre at ${p.toArray().map((q) => q.toFixed(2))}`);
    }
  }
});

test('Gripen E: the nose leg\'s plate carries the jet\'s number on a sheet of its own, just off the paint', async () => {
  const { v } = await jet(), { numberOf } = await import('../../src/aircraft/models/gripenPaint'), marks: THREE.Mesh[] = [];
  v.body.traverse((o) => { if (o.userData.mark) marks.push(o as THREE.Mesh); });
  assert.equal(marks.length, 1);
  assert.ok(numberOf('blue') !== numberOf('red') && numberOf('blue').length === 6);
  const plate = v.gear.find((l) => l.pivot === marks[0].parent)!, uv = marks[0].geometry.getAttribute('uv');
  assert.ok(plate.door && !plate.cycle, 'it is on the plate that stays out');
  const u = Array.from({ length: uv.count }, (_, i) => uv.getX(i)), w = Array.from({ length: uv.count }, (_, i) => uv.getY(i));
  for (const a of [u, w]) assert.ok(Math.min(...a) < 0.05 && Math.max(...a) > 0.95, 'the whole number stands on the plate');
});

test('Gripen E: the front flaps droop, the foreplanes turn, everything matches left to right', async () => {
  const j = await jet(), S = j.v.surfaces, kind = (k: string) => S.filter((s) => s.kind === k);
  assert.ok(kind('lef').length >= 2 && kind('flap').length === 2 && kind('aileron').length === 2 && kind('canard').length === 2 && kind('rudder').length === 1, S.map((s) => s.kind).join(' '));
  for (const s of kind('lef')) assert.ok(V(0, 0, -0.3).applyAxisAngle(s.axis, 0.3).y < -0.03, 'a front flap swings up');
  for (const k of ['lef', 'flap', 'aileron', 'canard']) {
    const L = kind(k).filter((s) => s.pivot.position.x < 0), R = kind(k).filter((s) => s.pivot.position.x > 0);
    assert.equal(L.length, R.length, `${k}: pairs`);
    for (const a of L) assert.ok(R.some((b) => a.pivot.position.clone().setX(-a.pivot.position.x).distanceTo(b.pivot.position) < 1e-5), `${k}: one has no twin`);
  }
});

test('Gripen E: from the seat, the cockpit\'s walls stay inside the skin, also beside the wide intakes', async () => {
  const { COCKPIT_LAYOUTS } = await import('../../src/aircraft/models/cockpitLayouts'), { glassFoot, skinX } = await import('../../src/aircraft/models/gripenShape');
  const max = COCKPIT_LAYOUTS.GRIPEN.tubMax;
  assert.ok(max, 'the walls have a limit: without it they follow the intakes out to 0.87 m');
  // (just under the canopy's rail)
  for (let z = -3.7; z < -2.3; z += 0.1) { const w = skinX(glassFoot(z).y - 0.06, z); assert.ok(max < w, `at z ${z.toFixed(1)} the body is ${w.toFixed(3)} m out`); }
});

test('Gripen E: ten weapon stations: tips, two pylons a wing, two belly rails, the middle, the pod; each load fits and is the same on both sides', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.GRIPEN, st = S.stations;
  assert.equal(st.length, 10);
  const same = (a: (typeof st)[0], b: (typeof st)[0]) => b.pos[0] === -a.pos[0] && b.pos[1] === a.pos[1] && b.pos[2] === a.pos[2] && b.hang === a.hang && b.attach === a.attach && b.railDrop === a.railDrop && b.mount === a.mount && b.allowed.join() === a.allowed.join();
  // (the targeting pod's pylon under the right intake is the one without a twin)
  const lone = st.filter((s) => s.pos[0] !== 0 && !st.some((o) => same(s, o)));
  assert.deepEqual(lone.map((s) => s.id), [6]);
  assert.deepEqual(st.filter((s) => s.pos[0] > 1).map((s) => s.pos[0]).sort((a, b) => a - b), [1.93, 2.91, 4.275]);
  for (const l of S.loadouts) for (const [id, w] of Object.entries(l.stores)) {
    const s = st.find((q) => q.id === +id)!, twin = s.pos[0] === 0 || lone.includes(s) ? s : st.find((o) => same(s, o))!;
    assert.ok(s.allowed.includes(w!), `${l.id}: ${w} does not fit ${s.label}`);
    assert.equal((l.stores as Record<number, string>)[twin.id], w, `${l.id}: ${s.label} and its twin differ`);
  }
});

test('Gripen E: missiles, bombs and the tank stay clear of each other, of the ground, and of the gear and its doors on their whole way', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.GRIPEN, { storeCenterX, storeCenterY, storeGeometry } = await import('../../src/aircraft/models/stores'), j = await jet(), { v } = j;
  const gear: { t: number; P: THREE.Vector3[] }[] = [];
  for (let t = 0; t <= 1.0001; t += 0.1) {
    pose(j, { gearPos: t });
    gear.push({ t, P: v.gear.flatMap((l) => (l.pivot.visible ? tris(v, () => true, l.pivot).flat().filter((_, i) => i % 3 === 0) : [])).filter((p) => Math.abs(p.x) < 3.2) });
  }
  // (the stores' own corners, in cells of 6 cm)
  const cell = (x: number, y: number, z: number) => `${Math.floor(x / 0.06)},${Math.floor(y / 0.06)},${Math.floor(z / 0.06)}`;
  for (const l of S.loadouts) {
    const own = Object.entries(l.stores).map(([id, w]) => {
      const s = st(+id), P = corners(storeGeometry(w as never, 'GRIPEN')).flat().map((p) => p.add(V(storeCenterX(s, w as never), storeCenterY(s, w as never), s.pos[2])));
      assert.ok(Math.min(...P.map((p) => p.y)) > -S.gear.height + 0.2, `${l.id}: the ${w} on ${s.label} nearly touches the ground`);
      return { s, w, P, box: new THREE.Box3().setFromPoints(P).expandByScalar(0.02), at: new Set(P.map((p) => cell(p.x, p.y, p.z))) };
    });
    for (const a of own) {
      for (const { t, P } of gear) for (const p of P) if (a.box.containsPoint(p) && a.at.has(cell(p.x, p.y, p.z))) assert.ok(a.P.every((q) => q.distanceTo(p) > 0.02), `${l.id}, gear at ${t.toFixed(1)}: something of it touches the ${a.w} on ${a.s.label} at ${p.toArray().map((q) => q.toFixed(2))}`);
      for (const b of own) if (b.s.id > a.s.id && a.box.intersectsBox(b.box)) for (const p of a.P) if (b.box.containsPoint(p)) assert.ok(b.P.every((q) => q.distanceTo(p) > 0.03), `${l.id}: ${a.s.label} and ${b.s.label} touch at ${p.toArray().map((q) => q.toFixed(2))}`);
    }
  }
  function st(id: number) { return S.stations.find((s) => s.id === id)!; }
});

test('Gripen E: its own flat drop tank and its own pylons, each the mirror of its twin; no other jet gets them', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), { jetRacks } = await import('../../src/aircraft/models/racks'), { storeGeometry } = await import('../../src/aircraft/models/stores');
  const size = (name?: string) => { const g = storeGeometry('TANK', name); g.computeBoundingBox(); return g.boundingBox!.getSize(new THREE.Vector3()); };
  const own = size('GRIPEN'), std = size('F16C');
  near(own.z, 4.76, 0.05, 'tank, long');
  assert.ok(own.y < own.x * 0.8, `an oval tank: ${own.x.toFixed(2)} wide, ${own.y.toFixed(2)} high`);
  assert.ok(Math.abs(std.z - own.z) > 0.05 || Math.abs(std.y - own.y) > 0.05, 'the other jets keep their own tank');
  const box = (id: number, store: string) => { const g = jetRacks(SPECS.GRIPEN, [{ def: SPECS.GRIPEN.stations.find((s) => s.id === id)!, store: store as never }]).geo!; return new THREE.Box3().setFromPoints(corners(g).flat()); };
  for (const [l, r] of [[1, 10], [2, 9], [3, 8], [4, 7]]) for (const store of SPECS.GRIPEN.stations.find((s) => s.id === r)!.allowed) {
    const a = box(l, store), b = box(r, store);
    near(a.min.x, -b.max.x, 0.004, `${l} and ${r} with ${store}: outer edge`);
    near(a.max.x, -b.min.x, 0.004, `${l} and ${r} with ${store}: inner edge`);
    near(a.min.y, b.min.y, 0.012, `${l} and ${r} with ${store}: lowest point`);
    near(a.max.z, b.max.z, 0.004, `${l} and ${r} with ${store}: rear end`);
  }
});
