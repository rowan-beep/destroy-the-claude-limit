// The Su-35S, measured on 3D models of the real jet and checked on photographs: its size, the closed skin, the gear that folds forward into
// its bays, the doors, the front flaps, the wingtips (jamming pods, or rails under a missile), the weapon stations, and its own old splinter skin.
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
  const { buildSu35 } = await import('../../src/aircraft/models/su35');
  const ac = new Aircraft('SU35', 'blue', 'T');
  const v = new AirframeVisual(ac);
  buildSu35(v);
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
/** how far along the ray it first meets one of the triangles */
const hit = (T: THREE.Vector3[][], from: number[], to: number[]): number => {
  const a = V(from[0], from[1], from[2]), ray = new THREE.Ray(a, V(to[0], to[1], to[2]).sub(a).normalize()), h = new THREE.Vector3();
  let d = Infinity;
  for (const [p, q, r] of T) if (ray.intersectTriangle(p, q, r, false, h)) d = Math.min(d, h.distanceTo(a));
  return d;
};
/** a missile, bomb or tank as a rod: its middle, half its length, its radius, the way it points */
async function rods(ids: Record<number, string>) {
  const { SPECS } = await import('../../src/aircraft/specs'), { storeCenterX, storeCenterY, storeRadius, storeGeometry } = await import('../../src/aircraft/models/stores');
  return SPECS.SU35.stations.filter((s) => ids[s.id]).map((s) => {
    const store = ids[s.id] as Parameters<typeof storeRadius>[0], g = storeGeometry(store, 'SU35');
    g.computeBoundingBox();
    const [z0, z1] = [g.boundingBox!.min.z, g.boundingBox!.max.z], c = V(storeCenterX(s, store), storeCenterY(s, store), s.pos[2]), way = V(Math.sign(s.pos[0]) * Math.sin(s.toeIn ?? 0), Math.sin(s.noseDown ?? 0), 1).normalize();
    // (its thickness along its length, from ring to ring: a missile's nose is pointed)
    const p = g.getAttribute('position'), rings = new Map<number, number>();
    for (let i = 0; i < p.count; i++) { const q = Math.hypot(p.getX(i), p.getY(i)), k = Math.round(p.getZ(i) * 200) / 200; if (q <= storeRadius(store) * 1.02) rings.set(k, Math.max(rings.get(k) ?? 0, q)); }
    const body = [...rings].sort((m, n) => m[0] - n[0]);
    const balls = Array.from({ length: 161 }, (_, i) => { const z = z0 + ((z1 - z0) * i) / 160, k = Math.max(1, body.findIndex(([q]) => q >= z)), [a, b] = [body[k - 1], body[k]], u = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0] || 1))); return { c: c.clone().addScaledVector(way, z), r: a[1] + (b[1] - a[1]) * u }; });
    return { s, store, balls, r: storeRadius(store), a: c.clone().addScaledVector(way, z0), b: c.clone().addScaledVector(way, z1) };
  });
}

/** the jet with a load of its own (null: nothing at all), its stores hung */
async function loaded(id: string | null) {
  const { SPECS } = await import('../../src/aircraft/specs'), j = await jet(), l = SPECS.SU35.loadouts.find((q) => q.id === id);
  for (const st of j.ac.stations) st.store = (l?.stores as Record<number, string> | undefined)?.[st.def.id] as typeof st.store ?? null;
  j.v.buildStores();
  j.v.root.updateMatrixWorld(true);
  return j;
}

test('Su-35S: the published size, one seat, both sides alike', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.SU35;
  assert.equal(S.crew, 1);
  const j = await loaded(null);
  assert.equal(j.v.pilots.length, 1);
  pose(j, { gearPos: 0 });
  const P = tris(j.v, solid).flat(), b = new THREE.Box3().setFromPoints(P);
  // 21.9 m long, 15.3 m across the pods on its wingtips, 5.9 m tall on its wheels
  near(b.max.z - b.min.z, 21.94, 0.12, 'length');
  near(b.max.x - b.min.x, 15.3, 0.25, 'span across the pods');
  near(b.max.x + b.min.x, 0, 0.01, 'left and right alike');
  near(b.max.y + S.gear.height, 5.9, 0.15, 'height on its wheels');
});

test('Su-35S: every mesh is whole triangles with real numbers', async () => {
  const j = await loaded('flanker-max');
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, `a mesh has ${n} corners`);
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('Su-35S: the nose has no dip, and the wings, tailplanes and fins stand where they were measured', async () => {
  const { outline, wing, stab, fin, NOSE_Z, LEF, FLAPERON, WING_OUT, STAB_X } = await import('../../src/aircraft/models/su35Shape');
  let wide = 0;
  for (let z = NOSE_Z + 0.06; z <= -9; z += 0.06) {
    const xs = Math.max(...outline(z).map((p) => p[0]));
    assert.ok(xs >= wide - 1e-3, `the nose has a dip at z ${z.toFixed(2)}`);
    wide = xs;
  }
  near((Math.atan(wing.le(4.5) - wing.le(3.5)) * 180) / Math.PI, 42, 1, 'the wing\'s sweep');
  assert.ok(LEF[0] < FLAPERON[0] && FLAPERON[1] < LEF[1] && LEF[1] < WING_OUT, 'one long flap in front, one flaperon behind');
  near(STAB_X[1] * 2, 9.9, 0.15, 'across the tailplanes');
  assert.ok(stab.te(4) > stab.le(4) + 0.8 && fin.te(3) > fin.le(3) + 0.8);
});

test('Su-35S: the engine boxes run smooth along their lower corners', async () => {
  const { nacRow } = await import('../../src/aircraft/models/su35Shape');
  // how far the box reaches towards each way out and down: no ripple from one hand's breadth to the next
  for (const deg of [-75, -60, -45, -30]) {
    const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), reach = (z: number) => Math.max(...nacRow(z).map(([x, y]) => x * c + y * s));
    for (let z = -1.3; z < 1.3; z += 0.1) { const bend = reach(z - 0.1) - 2 * reach(z) + reach(z + 0.1); assert.ok(Math.abs(bend) < 0.0045, `a ripple of ${(bend * 1000).toFixed(1)} mm at z ${z.toFixed(1)}, ${deg} degrees`); }
  }
});

test('Su-35S: no looking through the jet: not at the intakes, the nozzles, the hinges, or the shut belly', async () => {
  const j = await loaded(null), { ENGINE, RUDDER, FIN_X, lefHinge, flapHinge, LEF, FLAPERON, wingRoot } = await import('../../src/aircraft/models/su35Shape'), { outer, lower, belly } = await import('../../src/aircraft/models/su35Gear');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid);
  for (const s of [1, -1]) {
    for (const [x, y] of [[1.0, -0.6], [1.25, -0.8], [1.45, -0.6], [1.25, -0.45]]) assert.ok(hit(T, [x * s, y, -5], [x * s, y, 5]) < 9.5, `daylight in an intake at ${x * s}, ${y}`);
    for (const [x, y] of [[0, 0], [0.12, 0.08], [-0.15, 0.05], [0, -0.15], [0.3, 0.1], [-0.05, 0.33]]) assert.ok(hit(T, [(ENGINE.x + x) * s, ENGINE.y + y, 11], [(ENGINE.x + x) * s, ENGINE.y + y, 2]) < 9, `daylight up a nozzle at ${x}, ${y}`);
    // straight down on the hinges of the front flap (its inner end too) and of the flaperon
    for (let x = LEF[0] + 0.006; x < LEF[1] - 0.02; x += x < 2.6 ? 0.03 : 0.31) for (const d of [-0.02, -0.008, 0.004]) assert.ok(hit(T, [x * s, 2, lefHinge(x) + d], [x * s, -3, lefHinge(x) + d]) < 3, `daylight at the front flap's hinge at ${x.toFixed(2)}, ${d}`);
    for (let x = FLAPERON[0] + 0.02; x < FLAPERON[1] - 0.02; x += 0.31) for (const d of [-0.004, 0.01, 0.03]) assert.ok(hit(T, [x * s, 2, flapHinge(x) + d], [x * s, -3, flapHinge(x) + d]) < 3, `daylight at the flaperon's hinge at ${x.toFixed(2)}`);
    for (let y = RUDDER.y0 + 0.02; y < RUDDER.y1; y += 0.23) for (const d of [-0.003, 0.012, 0.035]) assert.ok(hit(T, [(FIN_X + 0.6) * s, y, RUDDER.hinge(y) + d], [(FIN_X - 0.6) * s, y, RUDDER.hinge(y) + d]) < 1.2, `daylight at a rudder's hinge at ${y.toFixed(2)}`);
    // from outside and below, over the shut main doors: the first thing is the door's skin
    for (let z = -1.15; z < 2.3; z += 0.137) for (const k of [0.15, 0.5, 0.85]) {
      const a = wingRoot.crease(z), x = a[0] + (outer(z) - a[0]) * k, d = hit(T, [x * s, -0.6, z], [x * s, 1, z]);
      assert.ok(d < 1, `the wheel's bay is open at ${x.toFixed(2)}, ${z.toFixed(2)}`);
      assert.ok(-0.6 + d > lower(z) - 0.2);
    }
  }
  for (let z = -6.8; z < -4.55; z += 0.141) for (const x of [-0.21, -0.1, 0, 0.1, 0.21]) { const d = hit(T, [x, -2, z], [x, 0.4, z]) - 2; assert.ok(d < belly(x, z) + 0.012, `the nose gear's door is open at ${x}, ${z.toFixed(2)}`); }
});

test('Su-35S: both main legs fold forward, the nose leg too, into their bays behind shut doors', async () => {
  const j = await loaded(null), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), g = SPECS.SU35.gear;
  const legs = v.gear.filter((l) => l.rig), nose = legs.find((l) => Math.abs(l.rig!.hinge.x) < 0.01)!, mains = legs.filter((l) => l !== nose);
  assert.equal(mains.length, 2);
  assert.equal(nose.rig!.wheels.length, 2, 'two nose wheels');
  const at = (o: THREE.Object3D) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  Object.assign(j.ac.fm, { gearPos: 1, onGround: true, agl: 0 });
  for (let i = 0; i < 40; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
  for (const m of mains) {
    const w = at(m.rig!.wheels[0]);
    near(Math.abs(w.x), g.track, 0.05, 'main wheel, out');
    near(w.z, g.main, 0.05, 'main wheel, back');
  }
  near(at(nose.rig!.wheels[0]).z, g.nose, 0.05, 'nose wheels');
  pose(j, { gearPos: 1 });
  const out = legs.map((l) => at(l.rig!.wheels[0]));
  pose(j, { gearPos: 0.03 });
  legs.forEach((l, i) => {
    const w = at(l.rig!.wheels[0]), o = out[i], way = `a wheel goes from ${o.toArray().map((q) => q.toFixed(2))} to ${w.toArray().map((q) => q.toFixed(2))}`;
    assert.ok(w.y > o.y + 0.7 && w.z < o.z - 0.9, way);
  });
  // seen from below, from behind and from the sides, nothing of the legs hangs out of the shut jet
  pose(j, { gearPos: 0.0001 });
  const inLeg = (o: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (legs.some((l) => q === l.pivot || l.rig!.braces.some((b) => q === b.m1 || q === b.m2))) return true; return false; };
  const skin = tris(v, (m) => solid(m) && !inLeg(m)), leg = tris(v, (m) => solid(m) && inLeg(m)).flat().filter((_, i) => i % 41 === 0);
  const boxes = skin.map((t) => new THREE.Box3().setFromPoints(t));
  for (const p of leg) {
    let covered = false;
    for (let i = 0; i < skin.length && !covered; i++) { const b = boxes[i]; if (p.x < b.min.x || p.x > b.max.x || p.z < b.min.z || p.z > b.max.z || b.min.y > p.y) continue; covered = hit([skin[i]], [p.x, p.y, p.z], [p.x, p.y - 9, p.z]) < 9; }
    assert.ok(covered, `a stowed leg shows from below at ${p.toArray().map((q) => q.toFixed(2))}`);
  }
});

test('Su-35S: no wheel or leg goes through a main door on the way up', async () => {
  const j = await loaded(null), { v } = j, CELL = 0.01, key = (p: THREE.Vector3) => `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)},${Math.floor(p.z / CELL)}`;
  const doors = v.gear.filter((d) => d.pivot.name === 'gear-door' && Math.abs(d.pivot.position.x) > 1), legs = v.gear.filter((l) => l.rig && Math.abs(l.rig.hinge.x) > 0.01), p = new THREE.Vector3(), M = new THREE.Matrix4();
  assert.equal(doors.length, 4);
  pose(j, { gearPos: 0.5 });
  // each door's skin, as cells of its own frame
  const cells = doors.map((d) => {
    const set = new Set<string>(), inv = d.pivot.matrixWorld.clone().invert().multiply(v.body.matrixWorld);
    for (const [a, b, c] of tris(v, (m) => solid(m) && m.geometry.getAttribute('position').count > 600, d.pivot)) {
      const n = Math.min(60, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / CELL) + 1);
      for (let i = 0; i <= n; i++) for (let k = 0; k <= n - i; k++) set.add(key(p.copy(a).addScaledVector(b, i / n).addScaledVector(c, k / n).addScaledVector(a, -(i + k) / n).applyMatrix4(inv)));
    }
    assert.ok(set.size > 5000);
    return set;
  });
  for (let gp = 0.04; gp <= 1; gp += 0.048) {
    pose(j, { gearPos: gp });
    doors.forEach((d, i) => {
      const side = Math.sign(d.pivot.position.x), inv = d.pivot.matrixWorld.clone().invert();
      for (const l of legs) if (l.rig!.hinge.x * side > 0) for (const w of l.rig!.wheels.concat(l.pivot)) w.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible) return;
        const a = m.geometry.getAttribute('position');
        M.copy(inv).multiply(m.matrixWorld);
        for (let k = 0; k < a.count; k++) assert.ok(!cells[i].has(key(p.fromBufferAttribute(a, k).applyMatrix4(M))), `gear ${gp.toFixed(2)}: a leg touches door ${i}`);
      });
    });
  }
});

test('Su-35S: nothing inside a main door comes out through its skin, and its lining lies clear of the red skin behind it', async () => {
  const j = await jet(), M = new THREE.Vector3(), N = new THREE.Vector3(), E = new THREE.Vector3(), hex = (m: THREE.Mesh) => (m.material as THREE.MeshStandardMaterial).color.getHexString();
  pose(j, { gearPos: 1 });
  const doors = j.v.gear.filter((l) => l.door && Math.abs(l.pivot.position.x) > 1);
  assert.equal(doors.length, 4);
  for (const d of doors) {
    const face = d.pivot.children.find((o) => o.userData.skin) as THREE.Mesh, skin = tris(j.v, (m) => m === face, d.pivot), small = tris(j.v, (m) => hex(m) === '9ba3a6' && !m.userData.rodAt, d.pivot);
    const red = tris(j.v, (m) => hex(m) === 'a3231f', d.pivot), pale = tris(j.v, (m) => hex(m) === 'aeb5b5', d.pivot), near = (T: THREE.Vector3[][], c: THREE.Vector3) => T.filter((t) => Math.min(...t.map((p) => p.distanceTo(c))) < 0.6);
    const all = skin.filter(([a, b, c]) => E.copy(b).sub(a).cross(N.copy(c).sub(a)).length() > 2e-5), step = Math.max(1, Math.floor(all.length / 60));
    let seen = 0;
    for (let i = 0; i < all.length; i++) {
      const [a, b, c] = all[i];
      M.copy(a).add(b).add(c).divideScalar(3);
      N.copy(b).sub(a).cross(E.copy(c).sub(a)).normalize();
      const out = M.clone().addScaledVector(N, 0.05).toArray(), into = M.clone().addScaledVector(N, -0.12).toArray();
      assert.ok(hit(small, out, M.toArray()) > 0.05, `a part comes out through the door at ${M.toArray().map((q) => q.toFixed(2))}`);
      if (i % step) continue;
      const p = hit(near(pale, M), into, M.toArray()), r = hit(near(red, M), into, M.toArray());
      if (p < 0.12 && r < 0.12 && ++seen) assert.ok(r - p > 0.003, `the lining lies ${((r - p) * 1000).toFixed(1)} mm from the red at ${M.toArray().map((q) => q.toFixed(2))}`);
    }
    assert.ok(seen > 10, `the lining was met ${seen} times`);
  }
});

test('Su-35S: the front flaps droop, the flaperons, tailplanes and rudders match left to right', async () => {
  const j = await jet(), S = j.v.surfaces, kind = (k: string) => S.filter((s) => s.kind === k);
  assert.deepEqual(['lef', 'flaperon', 'stab', 'rudder'].map((k) => kind(k).length), [2, 2, 2, 2]);
  for (const s of kind('lef')) assert.ok(V(0, 0, -0.3).applyAxisAngle(s.axis, 0.3).y < -0.03, 'a front flap swings up');
  for (const k of ['lef', 'flaperon', 'stab', 'rudder']) {
    const [a, b] = kind(k);
    near(a.pivot.position.x, -b.pivot.position.x, 1e-6, `${k}: a pair`);
    near(a.pivot.position.y, b.pivot.position.y, 1e-6, `${k}: as high`);
    near(a.pivot.position.z, b.pivot.position.z, 1e-6, `${k}: as far back`);
  }
});

test('Su-35S: jamming pods on bare wingtips, launch rails under a missile, whatever was there before', async () => {
  const { POD } = await import('../../src/aircraft/models/su35Shape'), { RAIL } = await import('../../src/aircraft/models/su35Tips'), { SPECS } = await import('../../src/aircraft/specs');
  const j = await loaded(null), { v, ac } = j, R74 = SPECS.SU35.missiles.ir, tip = (id: number) => ac.stations.find((s) => s.def.id === id)!;
  /** what stands out beyond the wing's end on a side: front, rear, outermost */
  const ends = (s: number) => { const P = tris(v, solid).flat().filter((p) => p.x * s > 7.33 && p.y > 0.1); return { a: Math.min(...P.map((p) => p.z)), b: Math.max(...P.map((p) => p.z)), x: Math.max(...P.map((p) => p.x * s)) }; };
  const hang = (l: boolean, r: boolean) => { tip(1).store = l ? R74 : null; tip(12).store = r ? R74 : null; v.buildStores(); v.root.updateMatrixWorld(true); return [ends(-1), ends(1)]; };
  const bare = hang(false, false), both = hang(true, true), one = hang(true, false), back = hang(false, false);
  for (const e of [...bare, one[1], ...back]) { near(e.a, POD.z0, 0.05, 'a pod\'s front'); near(e.b, POD.z1, 0.08, 'a pod\'s rear'); }
  for (const e of [...both, one[0]]) { near(e.a, RAIL.z0, 0.05, 'a rail\'s front'); near(e.b, RAIL.z1, 0.1, 'a rail\'s rear'); }
  // the missile hangs under its rail, clear of the wing's end
  const { storeRadius } = await import('../../src/aircraft/models/stores');
  assert.ok(tip(12).def.pos[1] < RAIL.y - RAIL.h / 2 && tip(12).def.pos[1] + storeRadius(R74) < RAIL.y);
});

test('Su-35S: twelve weapon stations, five pairs and two between the engines; each load fits and is the same on both sides', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.SU35, st = S.stations;
  assert.equal(st.length, 12);
  const same = (a: (typeof st)[0], b: (typeof st)[0]) => b.pos[0] === -a.pos[0] && b.pos[1] === a.pos[1] && b.pos[2] === a.pos[2] && b.hang === a.hang && b.attach === a.attach && b.railDrop === a.railDrop && b.noseDown === a.noseDown && b.toeIn === a.toeIn && b.mount === a.mount;
  for (const s of st) assert.ok(s.pos[0] === 0 || st.some((o) => same(s, o)), `${s.label} has no twin`);
  assert.deepEqual(st.filter((s) => s.pos[0] > 0).map((s) => s.pos[0]).sort((a, b) => a - b), [1.285, 3.58, 4.72, 6.24, 7.369]);
  for (const l of S.loadouts) for (const [id, w] of Object.entries(l.stores)) {
    const s = st.find((q) => q.id === +id)!, twin = s.pos[0] === 0 ? s : st.find((o) => o !== s && same(s, o))!;
    assert.ok(s.allowed.includes(w!), `${l.id}: ${w} does not fit ${s.label}`);
    assert.equal((l.stores as Record<number, string>)[twin.id], w, `${l.id}: ${s.label} and its twin differ`);
  }
});

test('Su-35S: missiles and bombs stay clear of each other, of the ground, and of the gear and its doors on their whole way', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.SU35, j = await loaded(null), { v } = j;
  const gear: { t: number; P: THREE.Vector3[] }[] = [];
  for (let t = 0; t <= 1.0001; t += 0.1) {
    pose(j, { gearPos: t });
    gear.push({ t, P: v.gear.flatMap((l) => (l.pivot.visible ? tris(v, () => true, l.pivot).flat().filter((_, i) => i % 7 === 0) : [])) });
  }
  const line = new THREE.Line3(), c = new THREE.Vector3();
  for (const l of S.loadouts) {
    const R = await rods(l.stores as Record<number, string>);
    for (const a of R) {
      line.set(a.a, a.b);
      for (const { t, P } of gear) {
        let least = Infinity;
        for (const p of P) { const d = line.closestPointToPoint(p, true, c).distanceTo(p) - a.r; if (d > 0.05) least = Math.min(least, d); else for (const q of a.balls) least = Math.min(least, q.c.distanceTo(p) - q.r); }
        assert.ok(least > 0.02, `${l.id}, gear at ${t.toFixed(1)}: ${(least * 100).toFixed(1)} cm from the ${a.store} on ${a.s.label}`);
      }
      assert.ok(Math.min(a.a.y, a.b.y) - a.r > -S.gear.height + 0.25, `${l.id}: the ${a.store} on ${a.s.label} nearly touches the ground`);
      for (const b of R) if (b.s.id > a.s.id) {
        let least = Infinity;
        for (let i = 0; i <= 40; i++) least = Math.min(least, new THREE.Line3(b.a, b.b).closestPointToPoint(a.a.clone().lerp(a.b, i / 40), true, c).distanceTo(a.a.clone().lerp(a.b, i / 40)) - a.r - b.r);
        assert.ok(least > 0.05, `${l.id}: ${(least * 100).toFixed(1)} cm between ${a.s.label} and ${b.s.label}`);
      }
    }
  }
});

test('Su-35S: from the seat, the tub stays inside the skin and the outer canopy frame is out of the way', async () => {
  const { COCKPIT_LAYOUTS } = await import('../../src/aircraft/models/cockpitLayouts'), { glassFoot, skinX, BOW_Z } = await import('../../src/aircraft/models/su35Shape');
  for (let z = -7.6; z < -6.65; z += 0.1) { const w = skinX(glassFoot(z).y - 0.06, z); assert.ok(COCKPIT_LAYOUTS.SU35.tubMax! < w, `at z ${z.toFixed(1)} the body is ${w.toFixed(3)} m out`); }
  // the outer frame over the windscreen's joint: a hoop of skin, thin along the jet, as wide as the glass
  const j = await jet(), b = new THREE.Box3(), size = new THREE.Vector3(), hoops: THREE.Object3D[] = [];
  j.v.body.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    b.setFromObject(o).getSize(size);
    if (b.min.z < BOW_Z && b.max.z > BOW_Z && size.z < 0.6 && size.x > 0.6 && size.y > 0.35 && solid(o as THREE.Mesh)) hoops.push(o);
  });
  assert.ok(hoops.length > 0);
  for (const o of hoops) { let q: THREE.Object3D | null = o; while (q && !j.v.hideInCockpit.includes(q)) q = q.parent; assert.ok(q, 'a frame stands in sight behind the cockpit\'s own'); }
});

test('Su-35S: its old splinter colours are a skin of its own, which no other jet gets and no random paint picks', async () => {
  const { WRAPS, wrapsFor, randomPaint } = await import('../../src/aircraft/models/paint'), { AIRCRAFT_TYPES } = await import('../../src/aircraft/specs');
  assert.equal(WRAPS.find((w) => w.id === 'flanker')?.only, 'SU35');
  for (const t of AIRCRAFT_TYPES) assert.equal(wrapsFor(t).some((w) => w.id === 'flanker'), t === 'SU35', t);
  for (let i = 0; i < 400; i++) assert.notEqual(randomPaint().wrap, 'flanker');
});
