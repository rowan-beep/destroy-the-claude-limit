// The J-20 of the raised-spine series with WS-10C nozzles, its body measured on photographs of the jets shown at Zhuhai in December 2026: its size,
// the closed skin, both ducts down to their fans, the slots between the wing's pieces, the gear and its doors, the weapon bays, the pylons, the canopy.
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
  const { buildJ20 } = await import('../../src/aircraft/models/j20');
  const ac = new Aircraft('J20', 'blue', 'T', load);
  const v = new AirframeVisual(ac);
  buildJ20(v);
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

test('J-20: the measured size, one seat, both sides alike', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.J20;
  assert.equal(S.crew, 1);
  const j = await jet();
  assert.equal(j.v.pilots.length, 1);
  pose(j, { gearPos: 0 });
  const b = new THREE.Box3().setFromPoints(tris(j.v, solid).flat());
  near(b.max.z - b.min.z, S.length, 0.1, 'length');
  near(b.max.x - b.min.x, S.span, 0.06, 'span');
  near(b.max.x + b.min.x, 0, 0.004, 'left and right alike');
  near(b.max.y + S.gear.height, S.height, 0.05, 'height on its wheels');
});

test('J-20: it is called J-20A wherever the player reads its name; its type id, which saved data uses, stays', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), { LIBRARY } = await import('../../src/aircraft/library'), { MISSILES, BOMBS } = await import('../../src/weapons/weaponSpecs');
  assert.equal(SPECS.J20.type, 'J20');
  assert.equal(SPECS.J20.shortName, 'J-20A');
  assert.equal(SPECS.J20.name, 'Chengdu J-20A Mighty Dragon');
  assert.doesNotMatch(JSON.stringify([SPECS, LIBRARY, MISSILES, BOMBS]), /J-20B/);
});

test('J-20: every mesh is whole triangles with real numbers', async () => {
  const j = await jet('j20-max');
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, 'a mesh has ' + n + ' corners');
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('J-20: the nose widens without a dip, wing and canard are swept alike, the fins lean out', async () => {
  const F = await import('../../src/aircraft/models/j20Shape');
  let wide = 0;
  for (let z = F.NOSE_Z + 0.06; z <= F.LIP.zo; z += 0.04) {
    const xs = Math.max(...F.outline(z).map((p) => p[0]));
    assert.ok(xs >= wide - 2e-3, 'the nose has a dip at z ' + z.toFixed(2));
    wide = xs;
  }
  const turn = (f: (x: number) => number, a: number, b: number) => (Math.atan((f(b) - f(a)) / (b - a)) * 180) / Math.PI;
  near(turn(F.wingLe, 3, 5.9), 48.8, 1, 'the leading edge of the wing');
  near(turn(F.canardLe, 2.1, 3.8), 51, 1.5, 'the leading edge of the canard');
  near((F.FIN.cant * 180) / Math.PI, 25, 1, 'the fins lean out');
  near(F.TIP * 2, 13, 0.02, 'the span');
});

test('J-20: no looking through the jet: not at the intakes, the nozzles, the slots of the flaps or the shut belly', async () => {
  const j = await jet(), F = await import('../../src/aircraft/models/j20Shape');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid), at = columns(T);
  const down = (x: number, z: number, what: string) => assert.ok(hit(at(x, z), [x, 4, z], [x, -3, z]) < 6.5, 'daylight at ' + what + ', x ' + x.toFixed(3) + ', z ' + z.toFixed(3));
  for (const s of [1, -1]) {
    const m = F.ductAt(-4.3, 0), n = F.ductAt(-4.3, Math.PI), l = [(m[0] + n[0]) / 2, (m[1] + n[1]) / 2];
    for (const [x, y] of [[0, 0], [0.1, 0.1], [-0.1, -0.1], [0.15, 0], [-0.12, 0.05]]) {
      assert.ok(hit(T, [(F.ENGINE.x + x) * s, F.ENGINE.y + y, 11], [(F.ENGINE.x + x) * s, F.ENGINE.y + y, 3]) < 9, 'daylight up a nozzle at ' + x + ', ' + y);
      assert.ok(hit(T, [(l[0] + x) * s, l[1] + y, -6.2], [(l[0] + x) * s, l[1] + y, 5]) < 10.5, 'daylight in an intake at ' + x + ', ' + y);
    }
    // straight down, every 2 mm across each slot
    for (let x = 2.9; x < 5.9; x += 0.37) for (let d = -0.05; d < 0.06; d += 0.002) down(x * s, F.slatHinge(x) + d, "the leading-edge flap's hinge");
    for (let x = 2.6; x < 6; x += 0.31) if (Math.abs(x - F.SPLIT) > 0.02) for (let d = -0.05; d < 0.08; d += 0.002) down(x * s, F.flapHinge(x) + d, "a trailing flap's hinge");
  }
  // from below: the first thing is the skin, or a shut door
  for (const [x0, x1, z0, z1] of [[0.003, 1.2, -3.6, 2.6], [0.003, 0.2, -6.5, -3.9]]) for (let z = z0; z < z1; z += 0.113) for (let x = x0; x < x1; x += 0.083) for (const s of [-1, 1]) {
    const y = F.skinY(x, z, false), d = hit(at(x * s, z), [x * s, -3, z], [x * s, 0, z]) - 3;
    assert.ok(d < y + 0.05, 'a hole in the shut belly at x ' + (x * s).toFixed(2) + ', z ' + z.toFixed(2) + ': ' + ((d - y) * 100).toFixed(1) + ' cm deep');
  }
});

test('J-20: each intake leads down its own bent duct to its own fan, which does not show from the mouth, and nothing stands in it', async () => {
  const j = await jet(), F = await import('../../src/aircraft/models/j20Shape'), D = corners(F.hull().duct), G = cellsOf(D);
  for (const b of ['main', 'left', 'right'] as const) j.ac.bayDoor[b] = 1;
  for (const g of [0.02, 0.3, 0.5, 1]) {
    pose(j, { gearPos: g });
    const inv = j.v.body.matrixWorld.clone().invert();
    for (const l of j.v.gear) { const p = cuts(tris(j.v, () => true, l.pivot), G); assert.ok(!p, 'the gear at ' + g + ' runs through a duct at ' + (p && place(p))); }
    for (const c of j.v.bayCavities) { const p = cuts(corners((c.mesh as THREE.Mesh).geometry, inv.clone().multiply(c.mesh.matrixWorld)), G); assert.ok(!p, 'a bay runs through a duct at ' + (p && place(p))); }
  }
  // no straight line from the mouth to the fan's rim, its blades or the tip of its nose
  const right = D.filter((t) => t[0].x > 0), front = right.filter((t) => t[0].z < -4).flat(), c = front.reduce((m, p) => m.add(p), V(0, 0, 0)).multiplyScalar(1 / front.length);
  for (let i = 0; i < front.length; i += Math.max(1, Math.floor(front.length / 40))) for (const k of [0, 0.5, 0.9]) {
    const m = c.clone().lerp(front[i], k);
    for (let a = 0; a < 12; a++) for (const r of [0, 0.2, 0.42]) {
      const to = V(F.FAN.x + Math.cos(a * 0.5236) * r, F.FAN.y + Math.sin(a * 0.5236) * r, F.FAN.z - 0.1);
      assert.ok(hit(right, m.toArray(), to.toArray()) < m.distanceTo(to) - 0.01, 'the fan shows from ' + place(m));
    }
  }
});

test('J-20: the wheels stand where the photographs have them, fold away inside the skin, and clear their doors on the way', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), { skinY } = await import('../../src/aircraft/models/j20Shape'), g = SPECS.J20.gear;
  const legs = v.gear.filter((l) => l.rig), nose = legs.find((l) => Math.abs(l.rig!.hinge.x) < 0.01)!, mains = legs.filter((l) => l !== nose);
  assert.equal(mains.length, 2);
  const at = (o: THREE.Object3D) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  Object.assign(j.ac.fm, { gearPos: 1, onGround: true, agl: 0 });
  for (let i = 0; i < 40; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
  for (const m of mains) {
    assert.equal(m.rig!.wheels.length, 1, 'one wheel a leg');
    const w = at(m.rig!.wheels[0]);
    near(Math.abs(w.x), g.track, 0.04, 'main wheel, out');
    near(w.z, g.main, 0.04, 'main wheel, back');
  }
  assert.equal(nose.rig!.wheels.length, 1, 'one nose wheel');
  near(at(nose.rig!.wheels[0]).z, g.nose, 0.04, 'nose wheel');
  // nothing of the wheels hangs out of the shut belly
  pose(j, { gearPos: 0.03 });
  pose(j, { gearPos: 0.001 });
  const inv = v.body.matrixWorld.clone().invert(), p = new THREE.Vector3();
  for (const l of legs) l.rig!.wheels.forEach((w) => w.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const a = m.geometry.getAttribute('position'), M = inv.clone().multiply(m.matrixWorld);
    for (let i = 0; i < a.count; i += 7) {
      p.fromBufferAttribute(a, i).applyMatrix4(M);
      const lo = skinY(Math.abs(p.x), p.z, false);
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

test('J-20: the gear doors shut flush, stand open with the legs down, and match left to right', async () => {
  const j = await jet(), { v } = j, doors = v.gear.filter((l) => l.door), turned = (gp: number) => { pose(j, { gearPos: gp }); return doors.map((d) => 2 * Math.acos(Math.min(1, Math.abs(d.pivot.quaternion.w)))); };
  const shut = turned(0), down = turned(1);
  assert.ok(doors.length >= 3);
  doors.forEach((d, i) => {
    assert.ok(shut[i] < 0.01, 'a door stands open with the gear up');
    assert.ok(down[i] > 0.4 || Math.abs(d.pivot.position.x) < 0.14, 'a door is only ' + down[i].toFixed(2) + ' open with the gear down');
  });
  const mains = doors.filter((d) => Math.abs(d.pivot.position.x) > 1);
  assert.ok(mains.length >= 2);
  for (const d of mains) assert.ok(mains.some((o) => o !== d && o.pivot.position.clone().setX(-o.pivot.position.x).distanceTo(d.pivot.position) < 1e-4), 'a main door without a twin');
});

test('J-20: the weapon bays: doors shut flush, and the missiles come out clear of them and of each other', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.J20, bays = ['main', 'left', 'right'] as const;
  for (const [l, r] of [[1, 10], [2, 9], [3, 8], [4, 7], [5, 6]]) {
    const a = S.stations.find((s) => s.id === l)!, b = S.stations.find((s) => s.id === r)!;
    for (const [p, q] of [[a.pos, b.pos], [a.bayOut ?? a.pos, b.bayOut ?? b.pos]]) assert.ok(p[0] === -q[0] && p[1] === q[1] && p[2] === q[2], l + ' and ' + r);
    assert.ok(a.hang === b.hang && a.bayFrom === b.bayFrom && a.bayTo === b.bayTo && a.baySwing === b.baySwing && (a.armX ?? 0) === -(b.armX ?? 0) && a.armY === b.armY && a.allowed.join() === b.allowed.join(), l + ' and ' + r + ': hung differently');
  }
  const j = await jet('j20-stealth'), { v, ac } = j, X = v as unknown as Inside, doors = v.bayDoors.filter((d) => d.bay !== 'gun');
  X.buildStores();
  assert.equal(X.bayStores.length, 6);
  for (const b of bays) assert.ok(doors.some((d) => d.bay === b), b + ' has doors');
  for (const k of [0, 0.32, 0.37, 0.4, 0.42, 0.44, 0.47, 0.5, 0.56, 0.62, 0.7, 0.78, 0.85, 0.92, 1]) {
    for (const b of bays) ac.bayDoor[b] = k;
    pose(j, { gearPos: 0 });
    if (!k) for (const d of doors) assert.ok(Math.abs(d.pivot.quaternion.w) > 0.99999, 'a bay door stands open');
    const G = cellsOf(doors.flatMap((d) => tris(v, () => true, d.pivot))), own = X.bayStores.map((b) => ({ id: b.id, T: tris(v, () => true, b.g) }));
    for (const o of own) { const c = cuts(o.T, G); assert.ok(!c, 'bays at ' + k + ': the store on ' + o.id + ' runs through a door at ' + (c && place(c))); }
    for (const a of own) for (const b of own) if (b.id > a.id) { const c = cuts(a.T, cellsOf(b.T)); assert.ok(!c, 'bays at ' + k + ': the stores on ' + a.id + ' and ' + b.id + ' touch at ' + (c && place(c))); }
  }
});

test('J-20: the side bay\'s missile turns out on its rail\'s three arms, and the door shuts again behind it', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), j = await jet('j20-stealth'), { v, ac } = j, X = v as unknown as Inside, DEG = Math.PI / 180;
  X.buildStores();
  Object.assign(ac.fm, { onGround: false, agl: 500, gearPos: 0 });
  const at = (k: number) => { for (const b of ['main', 'left', 'right'] as const) ac.bayDoor[b] = k; for (let i = 0; i < 40; i++) v.update(0.05); v.root.updateMatrixWorld(true); };
  for (const s of [-1, 1]) {
    const bay = s < 0 ? 'left' : 'right', d = SPECS.J20.stations.find((q) => q.bay === bay)!, o = d.bayOut!, g = X.bayStores.find((b) => b.id === d.id)!.g;
    // stowed and out are the two ends of one turn about the arms' shaft
    const a = d.baySwing! * DEG * s, x = o[0] - d.armX!, y = o[1] - d.armY!;
    near(d.armX! + x * Math.cos(a) - y * Math.sin(a), d.pos[0], 0.003, bay + ': stowed, across');
    near(d.armY! + x * Math.sin(a) + y * Math.cos(a), d.pos[1], 0.003, bay + ': stowed, up');
    const doors = v.bayDoors.filter((q) => q.bay === bay), big = doors.filter((q) => q.shut), flaps = doors.filter((q) => !q.shut), open = (q: { pivot: THREE.Object3D }) => 2 * Math.acos(Math.min(1, Math.abs(q.pivot.quaternion.w))) / DEG;
    assert.ok(big.length === 1 && flaps.length === 3, bay + ': one door, three flaps');
    at(0.5);
    assert.ok(open(big[0]) > 90 && flaps.every((q) => open(q) > 90), bay + ': everything is open as the missile comes out');
    at(1);
    assert.ok(open(big[0]) < 0.1 && flaps.every((q) => open(q) > 90), bay + ': the door is shut behind the missile, the flaps stay open');
    assert.ok(g.position.distanceTo(new THREE.Vector3(...o)) < 1e-6, bay + ': the missile is where it is launched from');
    // the empty rail stays out until the bay shuts
    v.removeStation(d.id);
    at(1);
    assert.ok(g.visible && !(g.children[0] as THREE.Mesh).visible, bay + ': the missile is gone, its rail is not');
    at(0);
    assert.ok(!g.visible && doors.every((q) => open(q) < 0.1), bay + ': all shut');
  }
});

test('J-20: two pylons a wing where the photographs from below have them; what hangs there stays clear of the gear, the bays and its neighbours', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), { storeGeometry } = await import('../../src/aircraft/models/stores'), S = SPECS.J20;
  for (const [id, x] of [[1, -4.55], [2, -3.1], [9, 3.1], [10, 4.55]]) near(S.stations.find((s) => s.id === id)!.pos[0], x, 0.05, 'pylon ' + id);
  const tank = storeGeometry('TANK', 'J20');
  tank.computeBoundingBox();
  near(tank.boundingBox!.max.z - tank.boundingBox!.min.z, 6.4, 0.05, 'the length of its tank');
  for (const load of ['j20-max', 'j20-ferry']) {
    const j = await jet(load), { v, ac } = j, X = v as unknown as Inside;
    X.buildStores();
    pose(j, { gearPos: 0 });
    const inside = new Set(X.bayStores.map((b) => b.id)), own = [...X.stationMeshes].filter(([id]) => !inside.has(id)).map(([id, g]) => ({ id, T: tris(v, () => true, g) })), G = cellsOf([...own.flatMap((o) => o.T), ...X.pylons.flatMap((p) => tris(v, () => true, p))]);
    assert.ok(own.length >= 2 && own.every((o) => o.T.length), load + ' carries something outside');
    for (const a of own) for (const b of own) if (b.id > a.id) { const c = cuts(a.T, cellsOf(b.T)); assert.ok(!c, load + ': the stores on ' + a.id + ' and ' + b.id + ' touch at ' + (c && place(c))); }
    for (const g of [1, 0.8, 0.6, 0.45, 0.3, 0.2, 0.1]) {
      pose(j, { gearPos: g });
      for (const l of v.gear) { const c = cuts(tris(v, () => true, l.pivot), G); assert.ok(!c, load + ', gear at ' + g + ': it touches a store at ' + (c && place(c))); }
    }
    for (const k of [0.3, 0.6, 1]) {
      for (const b of ['main', 'left', 'right'] as const) ac.bayDoor[b] = k;
      pose(j, { gearPos: 0 });
      for (const o of [...v.bayDoors.map((d) => d.pivot), ...X.bayStores.map((b) => b.g)]) { const c = cuts(tris(v, () => true, o), G); assert.ok(!c, load + ', bays at ' + k + ': something from a bay touches a store outside at ' + (c && place(c))); }
    }
  }
});

test('J-20: the front flaps droop, and everything that moves matches left to right', async () => {
  const j = await jet(), S = j.v.surfaces, kind = (k: string) => S.filter((s) => s.kind === k);
  assert.ok(kind('lef').length >= 2 && kind('flap').length >= 2 && kind('aileron').length >= 2 && kind('canard').length === 2 && kind('rudder').length === 2, S.map((s) => s.kind).join(' '));
  for (const s of kind('lef')) assert.ok(V(0, 0, -0.3).applyAxisAngle(s.axis, 0.3).y < -0.03, 'a front flap swings up');
  for (const k of ['lef', 'flap', 'aileron', 'canard', 'rudder']) {
    const L = kind(k).filter((s) => s.pivot.position.x < 0), R = kind(k).filter((s) => s.pivot.position.x > 0);
    assert.equal(L.length, R.length, k + ': pairs');
    for (const a of L) assert.ok(R.some((b) => a.pivot.position.clone().setX(-a.pivot.position.x).distanceTo(b.pivot.position) < 1e-5), k + ': one has no twin');
  }
});

test('J-20: the canopy is as high as on the photographs and runs into the spine, and nothing in the cockpit reaches through the glass', async () => {
  const { glassX, glassY, GLASS_Z } = await import('../../src/aircraft/models/j20Shape');
  for (const [z, y] of [[-7.8, 1.069], [-7.2, 1.314], [-6.8, 1.34], [-6.4, 1.326], [-6, 1.303], [-5.75, 1.28]]) near(glassY(0, z), y, 0.02, `the hump's height at ${z}`);
  const { v } = await jet(), p = V(0, 0, 0);
  assert.ok(v.cockpitEye.y < glassY(0, v.cockpitEye.z) - 0.12, 'the pilot has head room');
  let seen = 0;
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !/^(cockpit-|seat-|hud-)/.test(m.name)) return;
    seen++;
    const a = m.geometry.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i);
      const x = Math.abs(p.x);
      if (p.z > GLASS_Z[0] + 0.2 && p.z < GLASS_Z[1] - 0.2 && x < glassX(p.z) - 0.02 && p.y > 0.75) assert.ok(p.y < glassY(x, p.z) + 0.001, `${m.name} stands out of the glass at ${place(p)}`);
    }
  });
  assert.ok(seen > 3, 'the cockpit has parts');
});

test('J-20: the body runs into the engines with no step beside them, above and below', async () => {
  const { v } = await jet(), F = await import('../../src/aircraft/models/j20Shape'), at = columns(tris(v, solid).filter((t) => t.some((p) => p.z > 5.9 && p.z < 7.7)));
  for (const s of [1, -1]) for (const up of [1, -1]) for (const x of [0.55, 0.7, 0.85, 1.0]) {
    const met = (z: number) => up * (4 - hit(at(s * x, z), [s * x, 4 * up, z], [s * x, 0, z]));
    let last = met(6.0);
    for (let z = 6.04; z < F.SLEEVE_Z - 0.05; z += 0.04) { const y = met(z); assert.ok(Math.abs(y - last) < 0.03, `a step ${up > 0 ? 'above' : 'below'} at ${s * x}, ${z.toFixed(2)}: ${last.toFixed(3)} to ${y.toFixed(3)}`); last = y; }
  }
});
