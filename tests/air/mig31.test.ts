// The MiG-31BM, measured on photographs of jets in service and on a 3D model: its size, the closed skin, both ducts down to their fans with
// nothing standing in them, the gear with its two wheels a leg, the front covers that are the air brakes, the missiles under the belly and wings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(3)} (want ${b} +- ${tol})`);

async function jet(load?: string) {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const { buildMig31 } = await import('../../src/aircraft/models/mig31');
  const ac = new Aircraft('MIG31', 'blue', 'T', load);
  const v = new AirframeVisual(ac);
  buildMig31(v);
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

/** triangles by the cells they cross, to find what cuts what */
const CELL = 0.08;
type Cells = Map<string, THREE.Vector3[][]>;
const cellsOf = (T: THREE.Vector3[][]): Cells => {
  const g: Cells = new Map();
  for (const t of T) {
    const b = new THREE.Box3().setFromPoints(t);
    for (let x = Math.floor(b.min.x / CELL); x <= b.max.x / CELL; x++) for (let y = Math.floor(b.min.y / CELL); y <= b.max.y / CELL; y++) for (let z = Math.floor(b.min.z / CELL); z <= b.max.z / CELL; z++) {
      const k = x + ',' + y + ',' + z, r = g.get(k);
      if (r) r.push(t);
      else g.set(k, [t]);
    }
  }
  return g;
};
/** the first place where an edge of one of the triangles A runs through one of B */
const cuts = (A: THREE.Vector3[][], B: Cells): THREE.Vector3 | null => {
  const ray = new THREE.Ray(), h = new THREE.Vector3();
  for (const t of A) for (let e = 0; e < 3; e++) {
    const a = t[e], b = t[(e + 1) % 3], L = a.distanceTo(b);
    if (L < 1e-6) continue;
    ray.origin.copy(a);
    ray.direction.copy(b).sub(a).divideScalar(L);
    const n = Math.ceil(L / (CELL / 2)), seen = new Set<string>();
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n), k = Math.floor(p.x / CELL) + ',' + Math.floor(p.y / CELL) + ',' + Math.floor(p.z / CELL);
      if (seen.has(k)) continue;
      seen.add(k);
      for (const [u, v, w] of B.get(k) ?? []) if (ray.intersectTriangle(u, v, w, false, h) && h.distanceTo(a) < L) return h.clone();
    }
  }
  return null;
};
/** the triangles over and under each spot of the ground, for looking straight up or down */
const columns = (T: THREE.Vector3[][]) => {
  const g = new Map<string, THREE.Vector3[][]>(), C = 0.05;
  for (const t of T) {
    const b = new THREE.Box3().setFromPoints(t);
    for (let x = Math.floor(b.min.x / C); x <= b.max.x / C; x++) for (let z = Math.floor(b.min.z / C); z <= b.max.z / C; z++) { const k = x + ',' + z, r = g.get(k); if (r) r.push(t); else g.set(k, [t]); }
  }
  return (x: number, z: number) => g.get(Math.floor(x / C) + ',' + Math.floor(z / C)) ?? [];
};
const place = (p: THREE.Vector3) => p.toArray().map((q) => q.toFixed(2)).join(', ');
type Inside = { stationMeshes: Map<number, THREE.Object3D>; pylons: THREE.Object3D[]; bayStores: { id: number; g: THREE.Object3D }[]; buildStores: () => void };

test('MiG-31: the published size, two seats, both sides alike', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.MIG31;
  assert.equal(S.crew, 2);
  const j = await jet();
  assert.equal(j.v.pilots.length, 2);
  pose(j, { gearPos: 0 });
  const b = new THREE.Box3().setFromPoints(tris(j.v, solid).flat());
  // 22.69 m long with the boom, 13.46 m across, 6.15 m high
  near(b.max.z - b.min.z, 22.69, 0.35, 'length');
  near(b.max.x - b.min.x, 13.46, 0.12, 'span');
  near(b.max.x + b.min.x, 0, 0.01, 'left and right alike');
  near(b.max.y + S.gear.height, 6.15, 0.25, 'height on its wheels');
});

test('MiG-31: every mesh is whole triangles with real numbers', async () => {
  const j = await jet('foxhound-int');
  (j.v as unknown as Inside).buildStores();
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, 'a mesh has ' + n + ' corners');
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('MiG-31: the paint reaches from the boom to the nozzles, over and under the jet as well', async () => {
  const { liveryMig31 } = await import('../../src/aircraft/models/mig31Paint'), { box } = liveryMig31('blue');
  // (the sheets for the upper and lower side are square: a small one smears whatever lies outside it)
  assert.ok(box.half * 2 >= box.len * 0.98, `the sheet from above covers ${(box.half * 2).toFixed(1)} of ${box.len} m`);
  assert.ok(box.z0 <= -12.4 && box.z0 + box.len >= 9.9, 'the ends');
});

test('MiG-31: no looking through the jet: not at the intakes, the nozzles, the slots of the wing, its root or the shut belly', async () => {
  const j = await jet(), F = await import('../../src/aircraft/models/mig31Shape');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid), at = columns(T);
  const down = (x: number, z: number, what: string) => assert.ok(hit(at(x, z), [x, 4, z], [x, -3, z]) < 6.5, 'daylight at ' + what + ', x ' + x.toFixed(3) + ', z ' + z.toFixed(3));
  for (const s of [1, -1]) {
    for (const [x, y] of [[0, 0], [0.3, 0.1], [-0.3, -0.1], [0.1, 0.4], [-0.2, -0.45]]) {
      assert.ok(hit(T, [(F.ENGINE.x + x) * s, F.ENGINE.y + y, 11], [(F.ENGINE.x + x) * s, F.ENGINE.y + y, 3]) < 9, 'daylight up a nozzle at ' + x + ', ' + y);
      assert.ok(hit(T, [(1.15 + x) * s, 0.05 + y, -7], [(1.15 + x) * s, 0.05 + y, 5]) < 11, 'daylight in an intake at ' + x + ', ' + y);
    }
    // straight down, every 2 mm across each slot and along the joint of wing and body
    for (let x = F.SLAT[0] + 0.05; x < F.SLAT[1] - 0.05; x += 0.37) for (let d = -0.05; d < 0.06; d += 0.002) down(x * s, F.slatHinge(x) + d, "the slat's edge");
    for (let x = F.FLAP[0] + 0.05; x < F.AILERON[1] - 0.05; x += 0.31) for (let d = -0.05; d < 0.06; d += 0.002) down(x * s, F.flapHinge(x) + d, "a trailing flap's hinge");
    for (let z = -1.2; z < 5; z += 0.21) for (let x = 1.55; x < 1.72; x += 0.004) if (z > F.wingLe(x) + 0.02) down(x * s, z, "the wing's root");
  }
  // from below: the first thing is the skin or a shut door (the ejectors and the seeker's pit lie deeper, over the body's middle)
  for (const [x0, x1, z0, z1] of [[0.8, 1.5, -2.6, 2.6], [0.003, 0.24, -5.4, -3.7], [0.8, 1.3, 2.6, 6]]) for (let z = z0; z < z1; z += 0.113) for (let x = x0; x < x1; x += 0.083) for (const s of [-1, 1]) {
    const y = F.lowY(x, z), d = hit(at(x * s, z), [x * s, -3, z], [x * s, 0, z]) - 3;
    assert.ok(d < y + 0.05, 'a hole in the shut belly at x ' + (x * s).toFixed(2) + ', z ' + z.toFixed(2) + ': ' + ((d - y) * 100).toFixed(1) + ' cm deep');
  }
});

test('MiG-31: nothing of the wheels, their bays or the body stands in the intake ducts', async () => {
  const j = await jet(), { v } = j, { inDuct } = await import('../../src/aircraft/models/mig31Shape'), { partMaterials } = await import('../../src/aircraft/models/parts'), duct = partMaterials().duct;
  assert.ok(inDuct(0.78, 0.4, 0) > 0.1 && inDuct(1.5, 0.4, 0) < 0, 'the measure itself');
  for (const [g, b] of [[1, 0], [0.5, 0], [0, 1]]) {
    pose(j, { gearPos: g, speedbrakePos: b });
    let n = 0;
    for (const t of tris(v, (m) => m.material !== duct && solid(m))) for (let e = 0; e < 3; e++) for (let i = 0; i < 5; i++) {
      const p = t[e].clone().lerp(t[(e + 1) % 3], i / 5);
      if (p.z < -2.2 || p.z > 2.5 || p.y > 0.8) continue;
      n++;
      assert.ok(inDuct(Math.abs(p.x), p.y, p.z) < 0.005, `gear ${g}, brake ${b}: something stands ${(inDuct(Math.abs(p.x), p.y, p.z) * 100).toFixed(1)} cm deep in a duct at ${place(p)}`);
    }
    assert.ok(n > 1000, 'there is something round the ducts');
  }
});

test('MiG-31: two wheels one behind the other on each main leg, stowed inside the skin, clear of their doors on the way', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), { lowY } = await import('../../src/aircraft/models/mig31Shape'), g = SPECS.MIG31.gear;
  const legs = v.gear.filter((l) => l.rig), nose = legs.find((l) => Math.abs(l.rig!.hinge.x) < 0.01)!, mains = legs.filter((l) => l !== nose);
  assert.equal(mains.length, 2);
  const at = (o: THREE.Object3D) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  Object.assign(j.ac.fm, { gearPos: 1, onGround: true, agl: 0 });
  for (let i = 0; i < 40; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
  for (const m of mains) {
    assert.equal(m.rig!.wheels.length, 2, 'two wheels a leg');
    const [a, b] = m.rig!.wheels.map(at).sort((p, q) => p.z - q.z);
    assert.ok(b.z - a.z > 0.9, 'one behind the other');
    assert.ok(Math.abs(b.x) - Math.abs(a.x) > 0.25, 'the front one runs further in');
    near((Math.abs(a.x) + Math.abs(b.x)) / 2, g.track, 0.05, 'the main wheels, out');
    near((a.z + b.z) / 2, g.main, 0.06, 'the main wheels, back');
  }
  assert.equal(nose.rig!.wheels.length, 2, 'twin nose wheels');
  near(at(nose.rig!.wheels[0]).z, g.nose, 0.05, 'nose wheels');
  // nothing of the wheels hangs out of the shut belly
  pose(j, { gearPos: 0.03 });
  pose(j, { gearPos: 0.001 });
  const inv = v.body.matrixWorld.clone().invert(), p = new THREE.Vector3();
  for (const l of legs) l.rig!.wheels.forEach((w) => w.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const a = m.geometry.getAttribute('position'), M = inv.clone().multiply(m.matrixWorld);
    for (let i = 0; i < a.count; i += 3) {
      p.fromBufferAttribute(a, i).applyMatrix4(M);
      const lo = lowY(Math.abs(p.x), p.z);
      assert.ok(p.y > lo, 'a stowed wheel reaches ' + ((lo - p.y) * 100).toFixed(1) + ' cm below the belly at ' + place(p));
    }
  }));
  // on the way the wheels never run through a door's outer skin
  const doors = v.gear.filter((l) => l.door);
  for (const k of [1, 0.85, 0.7, 0.6, 0.5, 0.45, 0.35, 0.3, 0.2, 0.1, 0.02]) {
    pose(j, { gearPos: k });
    const G = cellsOf(doors.flatMap((d) => tris(v, (m) => !!m.userData.skin, d.pivot)));
    for (const l of legs) for (const w of l.rig!.wheels) { const c = cuts(tris(v, () => true, w), G); assert.ok(!c, 'with the gear at ' + k + ' a wheel runs through a door at ' + (c && place(c))); }
  }
});

test('MiG-31: the gear doors shut flush, stand open with the legs down, and match left to right; the front covers open as air brakes too', async () => {
  const j = await jet(), { v } = j, doors = v.gear.filter((l) => l.door), turned = (gearPos: number, speedbrakePos = 0) => { pose(j, { gearPos, speedbrakePos }); return doors.map((d) => 2 * Math.acos(Math.min(1, Math.abs(d.pivot.quaternion.w)))); };
  const shut = turned(0), braking = turned(0, 1), both = turned(1, 1), down = turned(1);
  assert.ok(doors.length >= 9);
  doors.forEach((d, i) => {
    assert.ok(shut[i] < 0.01, 'a door stands open with the gear up');
    assert.ok(down[i] > 0.4, 'a door is only ' + down[i].toFixed(2) + ' open with the gear down');
    if (d.brake) assert.ok(braking[i] > 0.6 && both[i] >= down[i] - 1e-6, 'a brake opens ' + braking[i].toFixed(2));
    else assert.ok(braking[i] < 0.01, 'the brakes move another door');
  });
  assert.equal(doors.filter((d) => d.brake).length, 2, 'two air brakes');
  for (const d of doors.filter((q) => Math.abs(q.pivot.position.x) > 0.1)) assert.ok(doors.some((o) => o !== d && o.pivot.position.clone().setX(-o.pivot.position.x).distanceTo(d.pivot.position) < 1e-4), 'a door without a twin');
  // a brake hangs down and forward: its rear edge drops
  pose(j, { gearPos: 0, speedbrakePos: 1 });
  for (const d of doors.filter((q) => q.brake)) { const b = new THREE.Box3().setFromPoints(tris(v, (m) => !!m.userData.skin, d.pivot).flat()); assert.ok(b.min.y < -1.5 && b.max.z < 0, 'it opens at the back: ' + place(b.min)); }
});

test('MiG-31: the missiles hang alike on both sides, clear of the gear, its doors, the air brakes and each other in every loadout', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.MIG31, { lowY } = await import('../../src/aircraft/models/mig31Shape');
  for (const [l, r] of [[1, 8], [2, 7], [3, 6], [4, 5]]) {
    const a = S.stations.find((s) => s.id === l)!, b = S.stations.find((s) => s.id === r)!;
    assert.ok(a.pos[0] === -b.pos[0] && a.pos[1] === b.pos[1] && a.pos[2] === b.pos[2] && a.hang === b.hang && a.allowed.join() === b.allowed.join(), l + ' and ' + r + ': hung differently');
  }
  const seen = new Set<string>();
  for (const load of S.loadouts.map((l) => l.id)) {
    const j = await jet(load), { v } = j, X = v as unknown as Inside;
    X.buildStores();
    pose(j, { gearPos: 0 });
    const own = [...X.stationMeshes].map(([id, g]) => ({ id, T: tris(v, () => true, g) })).filter((o) => o.T.length);
    // (the same things on the same hooks need no second look)
    const key = own.map((o) => o.id + ':' + o.T.length).join();
    if (seen.has(key)) continue;
    seen.add(key);
    for (const a of own) for (const b of own) if (b.id > a.id) { const c = cuts(a.T, cellsOf(b.T)); assert.ok(!c, load + ': the stores on ' + a.id + ' and ' + b.id + ' touch at ' + (c && place(c))); }
    for (const o of own) if (o.id >= 3 && o.id <= 6) for (const t of o.T) for (const p of t) assert.ok(p.y < lowY(Math.abs(p.x), p.z) + 0.004, load + ': the missile on ' + o.id + ' sinks into the belly at ' + place(p));
    const G = cellsOf([...own.flatMap((o) => o.T), ...X.pylons.flatMap((p) => tris(v, () => true, p))]);
    for (const [g, b] of [[1, 0], [0.8, 0], [0.6, 0], [0.45, 0], [0.3, 0], [0.15, 0], [0, 1], [0, 0.5]]) {
      pose(j, { gearPos: g, speedbrakePos: b });
      for (const l of v.gear) { const c = cuts(tris(v, () => true, l.pivot), G); assert.ok(!c, `${load}, gear at ${g}, brakes at ${b}: it touches a store at ${c && place(c)}`); }
    }
  }
  assert.ok(seen.size >= 2, 'the loadouts differ');
});

test('MiG-31: its R-37M is 4.06 m long, carried with the upper tail fins folded and flown with all four out', async () => {
  const { storeGeometry } = await import('../../src/aircraft/models/stores'), { STORES } = await import('../../src/aircraft/specs');
  const size = (...a: [string | undefined, boolean, boolean]) => { const g = storeGeometry('R37M' as never, ...(a as [never, boolean, boolean])); g.computeBoundingBox(); return g.boundingBox!; };
  const held = size('MIG31', false, false), free = size('MIG31', false, true), other = size(undefined, false, false);
  for (const b of [held, free, other]) near(b.max.z - b.min.z, STORES.R37M.length, 0.12, 'length');
  near(STORES.R37M.length, 4.06, 0.001, 'length');
  assert.ok(held.max.y < free.max.y - 0.05, 'the upper fins are not folded: ' + held.max.y.toFixed(3) + ' against ' + free.max.y.toFixed(3));
  near(free.max.y, other.max.y, 1e-6, 'the same missile elsewhere');
});

test('MiG-31: the slats droop, and everything that moves matches left to right', async () => {
  const j = await jet(), S = j.v.surfaces, kind = (k: string) => S.filter((s) => s.kind === k);
  for (const k of ['lef', 'flap', 'aileron', 'stab', 'rudder']) assert.ok(kind(k).length >= 2, k);
  for (const s of kind('lef')) assert.ok(V(0, 0, -0.3).applyAxisAngle(s.axis, 0.3).y < -0.03, 'a slat swings up');
  for (const k of ['lef', 'flap', 'aileron', 'stab', 'rudder']) {
    const L = kind(k).filter((s) => s.pivot.position.x < 0), R = kind(k).filter((s) => s.pivot.position.x > 0);
    assert.equal(L.length, R.length, k + ': pairs');
    for (const a of L) assert.ok(R.some((b) => a.pivot.position.clone().setX(-a.pivot.position.x).distanceTo(b.pivot.position) < 1e-5), k + ': one has no twin');
  }
});

test('MiG-31: the hood is as low as on the photographs and runs into the spine; the pilots have head room', async () => {
  const { hoodY, upY } = await import('../../src/aircraft/models/mig31Shape');
  for (const [z, y] of [[-7.4, 1.015], [-7, 1.194], [-6.6, 1.37], [-6.2, 1.454], [-5.4, 1.448], [-4.5, 1.395], [-3, 1.271]]) near(hoodY(0, z), y, 0.02, `the hood's height at ${z}`);
  for (let z = -7; z < -3; z += 0.05) assert.ok(Math.abs(hoodY(0, z + 0.05) - hoodY(0, z)) < 0.04, 'a step in the hood at ' + z.toFixed(2));
  near(hoodY(0, -4), upY(0, -4), 0.004, 'hood and body');
  const { v } = await jet();
  assert.ok(v.cockpitEye.y < hoodY(0, v.cockpitEye.z) - 0.1, 'the pilot has head room');
});

test('MiG-31: the shots leave the gun where its fairing ends in front', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), [x, y, z] = SPECS.MIG31.gun!.port, j = await jet(), { v } = j;
  // (the fairing's front face round the port)
  pose(j, { gearPos: 0 });
  let front = Infinity, r = 0;
  for (const t of tris(v, solid)) for (const p of t) if (p.x > x + 0.01 && Math.hypot(p.x - x, p.y - y) < 0.2 && p.z > z - 0.3 && p.z < z + 1.5) { front = Math.min(front, p.z); r = Math.max(r, Math.hypot(p.x - x, p.y - y)); }
  near(front, z, 0.08, 'the muzzle');
  assert.ok(r > 0.14, 'the fairing round it');
});

test('MiG-31: the body runs into the engines with no step beside them, above and below', async () => {
  const { v } = await jet(), all = tris(v, solid).filter((t) => t.some((p) => p.z > 8 && p.z < 9.3) && t.some((p) => Math.abs(p.x) < 1.6));
  const met = (x: number, z: number, up: boolean) => { const d = hit(all, [x, up ? 0.9 : -1.2, z], [x, -0.08, z]); return up ? 0.9 - d : d - 1.2; };
  for (const s of [1, -1]) for (const up of [true, false]) for (const x of [0.6, 0.735, 0.85]) {
    let last = met(s * x, 8.3, up);
    for (let z = 8.34; z < 9.2; z += 0.04) { const y = met(s * x, z, up); assert.ok(Math.abs(y - last) < 0.03, `a step ${up ? 'above' : 'below'} at ${(s * x).toFixed(2)}, ${z.toFixed(2)}: ${last.toFixed(3)} to ${y.toFixed(3)}`); last = y; }
  }
});
