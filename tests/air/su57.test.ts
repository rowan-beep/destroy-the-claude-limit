// The serial Su-57 with its round nozzles, measured on photographs of jets in service, on published drawings and on 3D models: its size, the
// closed skin, both ducts down to their blockers, the slots between the wing's pieces, the gear and its doors, the weapon bays, the rails outside.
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
  const { buildSu57 } = await import('../../src/aircraft/models/su57');
  const ac = new Aircraft('SU57', 'blue', 'T', load);
  const v = new AirframeVisual(ac);
  buildSu57(v);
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

test('Su-57: the published size, one seat, both sides alike', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.SU57;
  assert.equal(S.crew, 1);
  const j = await jet();
  assert.equal(j.v.pilots.length, 1);
  pose(j, { gearPos: 0 });
  const b = new THREE.Box3().setFromPoints(tris(j.v, solid).flat());
  // 20.1 m long, 14.1 m across. (The 4.6 m of height that is often quoted does not fit the photographs: with one's camera worked out, the fins'
  // tips stand 4.3 m over the ground.)
  near(b.max.z - b.min.z, 20.1, 0.12, 'length');
  near(b.max.x - b.min.x, 14.1, 0.06, 'span');
  near(b.max.x + b.min.x, 0, 0.004, 'left and right alike');
  near(b.max.y + S.gear.height, 4.33, 0.06, 'height on its wheels');
});

test('Su-57: every mesh is whole triangles with real numbers', async () => {
  const j = await jet('su57-max');
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, 'a mesh has ' + n + ' corners');
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('Su-57: the nose widens without a dip, wing and tailplane run parallel, the fins lean out', async () => {
  const F = await import('../../src/aircraft/models/su57Shape');
  let wide = 0;
  for (let z = F.NOSE_Z + 0.06; z <= -4.2; z += 0.04) {
    const xs = Math.max(...F.outline(z).map((p) => p[0]));
    assert.ok(xs >= wide - 2e-3, 'the nose has a dip at z ' + z.toFixed(2));
    wide = xs;
  }
  const turn = (f: (x: number) => number, a: number, b: number) => (Math.atan((f(b) - f(a)) / (b - a)) * 180) / Math.PI;
  near(turn(F.wingLe, 3.6, 6), 48, 2, 'the leading edge of the wing');
  near(turn(F.stabLe, 3.2, 4.4), turn(F.wingLe, 3.6, 6), 2, 'the leading edge of the tailplane beside the wing');
  near((F.CANT * 180) / Math.PI, 26, 1, 'the fins lean out');
  near(F.TIP * 2, 14.1, 0.01, 'the span');
  // where the housing meets the glove the height under the jet runs through without a jump
  for (let z = 0.7; z < 3.3; z += 0.13) for (let x = 2.1; x < 2.42; x += 0.004) assert.ok(Math.abs(F.lowY(x + 0.004, z) - F.lowY(x, z)) < 0.012, 'a step under the jet at x ' + x.toFixed(3) + ', z ' + z.toFixed(2));
});

test('Su-57: the nose runs into a small round point, not a cut-off end', async () => {
  const F = await import('../../src/aircraft/models/su57Shape');
  const size = (d: number) => { const p = F.outline(F.NOSE_Z + d), y = p.map((q) => q[1]); return [Math.max(...y) - Math.min(...y), 2 * Math.max(...p.map((q) => q[0]))]; };
  // (height and width a little behind the tip; it was 11 cm high right at its end)
  for (const [d, most] of [[0.002, 0.03], [0.01, 0.045], [0.05, 0.11], [0.1, 0.18]]) for (const s of size(d)) assert.ok(s > 0 && s < most, `${s.toFixed(3)} m across, ${d} m behind the tip`);
  // it widens ever more slowly: no shoulder and no hollow
  let was = Infinity;
  for (let d = 0.05; d < 0.75; d += 0.05) { const grown = size(d + 0.05)[0] - size(d)[0]; assert.ok(grown > 0 && grown < was + 0.003, `the nose's outline bends the wrong way ${d.toFixed(2)} m behind the tip`); was = grown; }
});

test('Su-57: no looking through the jet: not at the intakes, the nozzles, the slots of the flaps or the shut belly', async () => {
  const j = await jet(), F = await import('../../src/aircraft/models/su57Shape');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid), at = columns(T);
  const down = (x: number, z: number, what: string) => assert.ok(hit(at(x, z), [x, 4, z], [x, -3, z]) < 6.5, 'daylight at ' + what + ', x ' + x.toFixed(3) + ', z ' + z.toFixed(3));
  for (const s of [1, -1]) {
    const ex = F.engineX(9), l = F.LIP.reduce((m, p) => [m[0] + p[0] / F.LIP.length, m[1] + p[1] / F.LIP.length], [0, 0]);
    for (const [x, y] of [[0, 0], [0.2, 0.1], [-0.2, -0.1], [0.3, 0], [-0.32, 0.05]]) {
      assert.ok(hit(T, [(ex + x) * s, F.BLOCKER.y + y, 11], [(F.engineX(5) + x) * s, F.BLOCKER.y + y, 3]) < 9, 'daylight up a nozzle at ' + x + ', ' + y);
      assert.ok(hit(T, [(l[0] + x) * s, l[1] + y, -5], [(l[0] + x) * s, l[1] + y, 5]) < 9, 'daylight in an intake at ' + x + ', ' + y);
    }
    // straight down, every 2 mm across each slot
    for (let x = 3.3; x < 6.2; x += 0.37) for (let d = -0.05; d < 0.06; d += 0.002) down(x * s, F.slatHinge(x) + d, "the leading-edge flap's hinge");
    for (let x = 3.3; x < 6.2; x += 0.31) if (Math.abs(x - F.SPLIT) > 0.02) for (let d = -0.05; d < 0.08; d += 0.002) down(x * s, (x < F.SPLIT ? F.flapHinge : F.aileronHinge)(x) + d, "a trailing flap's hinge");
    for (let x = 1.2; x < 2.4; x += 0.11) for (let d = -0.04; d < 0.05; d += 0.002) down(x * s, F.levHinge(x) + d, "the hinge of the flap over the intake");
  }
  // from below: the first thing is the skin, or a shut door
  for (const [x0, x1, z0, z1] of [[0.003, 0.5, -1.4, 7], [0.003, 0.3, -5.4, -3.2], [1.0, 2.3, 0.8, 3.1]]) for (let z = z0; z < z1; z += 0.113) for (let x = x0; x < x1; x += 0.083) for (const s of [-1, 1]) {
    const y = F.lowY(x, z), d = hit(at(x * s, z), [x * s, -3, z], [x * s, 0, z]) - 3;
    assert.ok(d < y + 0.05, 'a hole in the shut belly at x ' + (x * s).toFixed(2) + ', z ' + z.toFixed(2) + ': ' + ((d - y) * 100).toFixed(1) + ' cm deep');
  }
});

test('Su-57: each intake leads down its own duct to a closed wheel of vanes, and nothing stands in it, with the bays open too', async () => {
  const j = await jet(), F = await import('../../src/aircraft/models/su57Shape'), h = F.hull();
  const D = [...corners(h.duct), ...corners(h.lining)], G = cellsOf(D), inv = new THREE.Matrix4(), { partMaterials } = await import('../../src/aircraft/models/parts'), ducts = partMaterials().duct;
  let walls = 0;
  // (the walls of the bays, the wheels on their way and stowed)
  for (const b of ['main', 'left', 'right'] as const) j.ac.bayDoor[b] = 1;
  for (const g of [0.02, 0.3, 0.5, 1]) {
    pose(j, { gearPos: g });
    inv.copy(j.v.body.matrixWorld).invert();
    for (const l of j.v.gear) { const p = cuts(tris(j.v, () => true, l.pivot), G); assert.ok(!p, 'the gear at ' + g + ' runs through a duct at ' + (p && place(p))); }
    for (const c of j.v.bayCavities) { const p = cuts(corners((c.mesh as THREE.Mesh).geometry, inv.clone().multiply(c.mesh.matrixWorld)), G); assert.ok(!p, 'a bay runs through a duct at ' + (p && place(p))); }
    for (const o of j.v.body.children) {
      const m = o as THREE.Mesh;
      // (the walls of the gear's bays)
      if (!m.isMesh || !m.visible || !(m.material as THREE.MeshStandardMaterial).vertexColors || (m.material as THREE.Material).side !== THREE.DoubleSide || m.material === ducts) continue;
      walls++;
      const p = cuts(corners(m.geometry, inv.clone().multiply(m.matrixWorld)), G);
      assert.ok(!p, 'the wall of a wheel bay runs through a duct at ' + (p && place(p)));
    }
  }
  assert.ok(walls >= 2, 'the wheel bays have walls');
  // the end is shut: whichever way one looks down the duct's last piece, there is the wheel of vanes
  const T = tris(j.v, solid), { x, y, z, r } = F.BLOCKER;
  for (const s of [-1, 1]) for (let i = 0; i < 24; i++) for (const k of [0.05, 0.4, 0.75, 0.97]) {
    const a = (i / 24) * 2 * Math.PI, to = V((x + Math.cos(a) * r * k) * s, y + Math.sin(a) * r * k, z + 0.05), from = V(x * s, y, z - 0.7);
    assert.ok(hit(T, from.toArray(), to.toArray()) <= from.distanceTo(to) + 1e-3, 'a gap round the vanes at ' + (a * 57.3).toFixed(0) + ' degrees');
  }
});

test('Su-57: the wheels stand where the drawings have them, fold away inside the skin, and clear their doors on the way', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), { lowY } = await import('../../src/aircraft/models/su57Shape'), g = SPECS.SU57.gear;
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
  near(at(nose.rig!.wheels[0]).z, g.nose, 0.04, 'nose wheels');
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

test('Su-57: the gear doors shut flush, stand open with the legs down, and match left to right', async () => {
  const j = await jet(), { v } = j, doors = v.gear.filter((l) => l.door), turned = (gp: number) => { pose(j, { gearPos: gp }); return doors.map((d) => 2 * Math.acos(Math.min(1, Math.abs(d.pivot.quaternion.w)))); };
  const shut = turned(0), down = turned(1);
  assert.ok(doors.length >= 5);
  doors.forEach((d, i) => {
    assert.ok(shut[i] < 0.01, 'a door stands open with the gear up');
    assert.ok(down[i] > 0.4 || Math.abs(d.pivot.position.x) < 0.02, 'a door is only ' + down[i].toFixed(2) + ' open with the gear down');
  });
  const mains = doors.filter((d) => Math.abs(d.pivot.position.x) > 1);
  for (const d of mains) assert.ok(mains.some((o) => o !== d && o.pivot.position.clone().setX(-o.pivot.position.x).distanceTo(d.pivot.position) < 1e-4), 'a main door without a twin');
});

test('Su-57: the weapon bays: doors shut flush, and the missiles come out clear of them and of each other in every loadout', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.SU57, bays = ['main', 'left', 'right'] as const;
  for (const [l, r] of [[1, 12], [2, 11], [3, 10], [4, 9], [5, 6], [7, 8]]) {
    const a = S.stations.find((s) => s.id === l)!, b = S.stations.find((s) => s.id === r)!;
    for (const [p, q] of [[a.pos, b.pos], [a.bayOut ?? a.pos, b.bayOut ?? b.pos]]) assert.ok(p[0] === -q[0] && p[1] === q[1] && p[2] === q[2], l + ' and ' + r);
    assert.ok(a.hang === b.hang && a.attach === b.attach && a.bayFrom === b.bayFrom && a.baySag === b.baySag && (a.bayYaw ?? 0) === -(b.bayYaw ?? 0) && a.allowed.join() === b.allowed.join(), l + ' and ' + r + ': hung differently');
  }
  let seen = 0;
  for (const load of S.loadouts.map((l) => l.id)) {
    const j = await jet(load), { v, ac } = j, X = v as unknown as Inside, doors = v.bayDoors.filter((d) => d.bay !== 'gun');
    X.buildStores();
    if (!X.bayStores.length) continue;
    seen++;
    for (const b of bays) assert.ok(doors.some((d) => d.bay === b), b + ' has doors');
    for (const k of [0, 0.35, 0.5, 0.65, 0.8, 1]) {
      for (const b of bays) ac.bayDoor[b] = k;
      pose(j, { gearPos: 0 });
      if (!k) for (const d of doors) assert.ok(Math.abs(d.pivot.quaternion.w) > 0.99999, 'a bay door stands open');
      const G = cellsOf(doors.flatMap((d) => tris(v, () => true, d.pivot))), own = X.bayStores.map((b) => ({ id: b.id, T: tris(v, () => true, b.g) }));
      for (const o of own) { const c = cuts(o.T, G); assert.ok(!c, load + ', bays at ' + k + ': the store on ' + o.id + ' runs through a door at ' + (c && place(c))); }
      for (const a of own) for (const b of own) if (b.id > a.id) { const c = cuts(a.T, cellsOf(b.T)); assert.ok(!c, load + ', bays at ' + k + ': the stores on ' + a.id + ' and ' + b.id + ' touch at ' + (c && place(c))); }
    }
  }
  assert.ok(seen >= 3, 'only ' + seen + ' loadouts with something in the bays');
});

test('Su-57: what hangs outside stays clear of the gear, the bay doors and its neighbours, two rails of it under the intakes', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.SU57;
  // (measured on a photograph of an armed jet from below)
  for (const id of [3, 10]) near(Math.abs(S.stations.find((s) => s.id === id)!.pos[0]), 1.32, 0.02, 'the rail under an intake');
  for (const load of ['su57-max', 'su57-strike']) {
    const j = await jet(load), { v, ac } = j, X = v as unknown as Inside;
    X.buildStores();
    pose(j, { gearPos: 0 });
    const own = [...X.stationMeshes].map(([id, g]) => ({ id, T: tris(v, () => true, g) })).filter((o) => o.T.length), G = cellsOf([...own.flatMap((o) => o.T), ...X.pylons.flatMap((p) => tris(v, () => true, p))]);
    assert.ok(own.length >= 2, load + ' carries something outside');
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

test('Su-57: its short-range missile is the slim K-74M2; the other jets keep their R-74M', async () => {
  const { storeGeometry } = await import('../../src/aircraft/models/stores'), wide = (t?: string) => { const g = storeGeometry('R74M' as never, t as never); g.computeBoundingBox(); return g.boundingBox!.max.x - g.boundingBox!.min.x; };
  assert.ok(wide('SU57') < wide('SU35') - 0.03, `${wide('SU57').toFixed(3)} against ${wide('SU35').toFixed(3)}`);
  assert.equal(wide('SU35'), wide());
});

test('Su-57: the front flaps and the flaps over the intakes droop, and everything that moves matches left to right', async () => {
  const j = await jet(), S = j.v.surfaces, kind = (k: string) => S.filter((s) => s.kind === k);
  assert.ok(kind('lef').length >= 4 && kind('flap').length >= 2 && kind('aileron').length >= 2 && kind('stab').length === 2 && kind('rudder').length === 2, S.map((s) => s.kind).join(' '));
  for (const s of kind('lef')) assert.ok(V(0, 0, -0.3).applyAxisAngle(s.axis, 0.3).y < -0.03, 'a front flap swings up');
  for (const k of ['lef', 'flap', 'aileron', 'stab', 'rudder']) {
    const L = kind(k).filter((s) => s.pivot.position.x < 0), R = kind(k).filter((s) => s.pivot.position.x > 0);
    assert.equal(L.length, R.length, k + ': pairs');
    for (const a of L) assert.ok(R.some((b) => a.pivot.position.clone().setX(-a.pivot.position.x).distanceTo(b.pivot.position) < 1e-5), k + ': one has no twin');
  }
});

test('Su-57: from the seat the side walls stand inside the glass, under the bow', async () => {
  const { COCKPIT_LAYOUTS } = await import('../../src/aircraft/models/cockpitLayouts'), { glassX, glassY } = await import('../../src/aircraft/models/su57Shape');
  const L = COCKPIT_LAYOUTS.SU57, { v } = await jet();
  assert.ok(!L.tubMax || L.tubMax < glassX(v.cockpitEye.z) + 0.03, 'the wall stands outside the glass');
  assert.ok(v.cockpitEye.y < glassY(0, v.cockpitEye.z) - 0.12, 'the pilot has head room');
});

test('Su-57: the canopy is as low as on the photographs, highest over the pilot, and nothing in the cockpit reaches through the glass', async () => {
  const { glassX, glassY, bowZ } = await import('../../src/aircraft/models/su57Shape');
  for (const [z, y] of [[-6.6, 0.85], [-5.8, 1.136], [-5.4, 1.138], [-5, 1.073], [-4.6, 0.992], [-4.2, 0.917]]) near(glassY(0, z), y, 0.02, `the hump's height at ${z}`);
  near(bowZ(0), -6.13, 0.05, 'the bow');
  const { v } = await jet(), p = V(0, 0, 0);
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !/^(cockpit-|seat-|hud-)/.test(m.name)) return;
    const a = m.geometry.getAttribute('position');
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i);
      const x = Math.abs(p.x);
      if (p.z > -7.3 && p.z < -5.1 && x < glassX(p.z) - 0.02 && p.y > 0.6) assert.ok(p.y < glassY(x, p.z) + 0.001, `${m.name} stands out of the glass at ${p.toArray().map((q) => q.toFixed(2))}`);
    }
  });
});

test('Su-57: the body runs into the engines with no slot beside them, above and below', async () => {
  const { v } = await jet(), all = tris(v).filter((t) => t.some((p) => p.z > 4.4 && p.z < 7.3) && t.some((p) => Math.abs(p.x) < 2.5));
  // (how high the skin is met from above, or how low from below)
  const met = (x: number, z: number, up: boolean) => {
    let y = up ? -9 : 9;
    for (const [a, b, c] of all) {
      const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / d, w = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / d;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const q = a.y + u * (b.y - a.y) + w * (c.y - a.y);
      if (q > -1.2 && q < 0.45) y = up ? Math.max(y, q) : Math.min(y, q);
    }
    return y;
  };
  for (const s of [1, -1]) for (const up of [true, false]) for (const x of [0.7, 0.75, 0.8, 0.85]) {
    let last = met(s * x, 4.51, up);
    for (let z = 4.56; z < 5.6; z += 0.05) { const y = met(s * x, z, up); assert.ok(Math.abs(y - last) < 0.035, `a step ${up ? 'above' : 'below'} at ${s * x}, ${z.toFixed(2)}: ${last.toFixed(3)} to ${y.toFixed(3)}`); last = y; }
  }
});
