// The SR-71A, its body measured on free photographs of the jets of Beale AFB and NASA and of those kept in museums: its size, the closed skin, the
// spikes that draw back with speed, the gear with its three wheels a leg, the doors, both cockpits under their own hoods.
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
  const { buildSr71 } = await import('../../src/aircraft/models/sr71');
  const ac = new Aircraft('SR71', 'blue', 'T');
  const v = new AirframeVisual(ac);
  buildSr71(v);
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
test('SR-71: the measured size, two seats, both sides alike', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.SR71;
  assert.equal(S.crew, 2);
  const j = await jet();
  assert.equal(j.v.pilots.length, 2);
  pose(j, { gearPos: 0 });
  const b = new THREE.Box3().setFromPoints(tris(j.v, solid).flat());
  near(b.max.z - b.min.z, S.length, 0.15, 'length');
  near(b.max.x - b.min.x, S.span, 0.1, 'span');
  near(b.max.x + b.min.x, 0, 0.004, 'left and right alike');
  near(b.max.y + S.gear.height, S.height, 0.35, 'height on its wheels');
});

test('SR-71: every mesh is whole triangles with real numbers', async () => {
  const j = await jet();
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, 'a mesh has ' + n + ' corners');
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('SR-71: the chines widen without a dip from the nose to the wing, which is swept as on the real jet', async () => {
  const F = await import('../../src/aircraft/models/sr71Shape');
  let wide = 0;
  for (let t = F.NOSE + 0.05; t <= F.CORNER; t += 0.05) {
    const x = F.chineX(t);
    assert.ok(x >= wide - 2e-3, 'the chine has a dip at ' + t.toFixed(2));
    wide = x;
  }
  const turn = (f: (x: number) => number, a: number, b: number) => (Math.atan((f(b) - f(a)) / (b - a)) * 180) / Math.PI;
  near(turn(F.wingLe2, 6.2, 7.2), 60, 4, 'the leading edge of the outer wing');
  near(F.nacelle(-8).x, 4.35, 0.15, 'the nacelles stand');
});

test('SR-71: no looking through the jet: not at the nozzles, the inlets, the slots of the elevons or the shut belly', async () => {
  const j = await jet(), F = await import('../../src/aircraft/models/sr71Shape');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid), at = columns(T), down = (x: number, z: number, what: string) => assert.ok(hit(at(x, z), [x, 5, z], [x, -3, z]) < 7, 'daylight at ' + what + ', x ' + x.toFixed(3) + ', z ' + z.toFixed(3));
  for (const s of [1, -1]) {
    const n = F.nacelle(F.FLAPS), m = F.nacelle(F.LIP);
    for (const [x, y] of [[0, 0], [0.2, 0.1], [-0.2, -0.1], [0.3, 0], [-0.1, 0.35]]) assert.ok(hit(T, [(n.x + x) * s, n.y + y, 14], [(n.x + x) * s, n.y + y, 3]) < 11, 'daylight up a nozzle at ' + x + ', ' + y);
    for (let a = 0; a < 6.28; a += 0.5) { const x = m.x + Math.cos(a) * m.r * 0.94, y = m.y + Math.sin(a) * m.r * 0.94; assert.ok(hit(T, [x * s, y, -5], [x * s, y, 12]) < 15, 'daylight in an inlet at ' + a.toFixed(1)); }
    for (let x = 1.05; x < 3.05; x += 0.31) for (let d = -0.0607; d < 0.07; d += 0.003) down(x * s, F.hinge(x) + F.TAIL + d, "the inner elevon's hinge");
    for (let x = 5.35; x < 7.3; x += 0.33) for (let d = -0.0607; d < 0.07; d += 0.003) down(x * s, F.hinge2(x) + F.TAIL + d, "the outer elevon's hinge");
  }
  // from below: the first thing is the skin, or a shut door
  for (const [x0, x1, z0, z1] of [[0.003, 2.9, 0.3, 1.6], [0.003, 0.5, -12.8, -9.3]]) for (let z = z0; z < z1; z += 0.071) for (let x = x0; x < x1; x += 0.083) for (const s of [-1, 1]) {
    const y = F.skinY(x, z, false), d = hit(at(x * s, z), [x * s, -3, z], [x * s, 0, z]) - 3;
    assert.ok(d < y + 0.05, 'a hole in the shut belly at x ' + (x * s).toFixed(2) + ', z ' + z.toFixed(2) + ': ' + ((d - y) * 100).toFixed(1) + ' cm deep');
  }
});

test('SR-71: the spikes stand out of the inlets and draw back with speed, both alike', async () => {
  const j = await jet(), { v } = j, tip = () => v.spikes.map((q) => new THREE.Box3().setFromObject(q.o).min.z);
  assert.equal(v.spikes.length, 2);
  pose(j, { gearPos: 0, mach: 0.9 });
  const slow = tip();
  pose(j, { gearPos: 0, mach: 3.2 });
  pose(j, { gearPos: 0, mach: 3.2 });
  const fast = tip();
  near(slow[0], slow[1], 0.002, 'the two tips');
  for (const i of [0, 1]) near(fast[i] - slow[i], 0.66, 0.02, 'the way back');
});

test('SR-71: three wheels a main leg and two in front stand where the photographs have them, fold away inside the skin, and clear the doors on the way', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), { skinY } = await import('../../src/aircraft/models/sr71Shape'), g = SPECS.SR71.gear;
  const legs = v.gear.filter((l) => l.rig), nose = legs.find((l) => Math.abs(l.rig!.hinge.x) < 0.01)!, mains = legs.filter((l) => l !== nose);
  assert.equal(mains.length, 2);
  const at = (o: THREE.Object3D) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  Object.assign(j.ac.fm, { gearPos: 1, onGround: true, agl: 0 });
  for (let i = 0; i < 40; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
  for (const m of mains) {
    assert.equal(m.rig!.wheels.length, 3, 'three wheels a leg');
    const w = at(m.rig!.wheels[1]);
    near(Math.abs(w.x), g.track, 0.04, 'main wheel, out');
    near(w.z, g.main, 0.04, 'main wheel, back');
  }
  assert.equal(nose.rig!.wheels.length, 2, 'two nose wheels');
  near(at(nose.rig!.wheels[0]).z, g.nose, 0.04, 'nose wheel');
  // folded, nothing of the legs stands out of the belly or the wing's top
  pose(j, { gearPos: 0.03 });
  pose(j, { gearPos: 0.021 });
  const inv = v.body.matrixWorld.clone().invert(), p = new THREE.Vector3();
  for (const l of legs) l.pivot.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const a = m.geometry.getAttribute('position'), M = inv.clone().multiply(m.matrixWorld);
    for (let i = 0; i < a.count; i += 5) {
      p.fromBufferAttribute(a, i).applyMatrix4(M);
      const lo = skinY(Math.abs(p.x), p.z, false), hi = skinY(Math.abs(p.x), p.z, true);
      assert.ok(p.y > lo + 0.004, 'a stowed leg reaches ' + ((lo - p.y) * 100).toFixed(1) + ' cm below the belly at ' + place(p));
      assert.ok(p.y < hi - 0.004, 'a stowed leg reaches ' + ((p.y - hi) * 100).toFixed(1) + ' cm above the skin at ' + place(p));
    }
  });
  // on the way no part of a leg runs through a door's outer skin
  const doors = v.gear.filter((l) => l.door);
  for (const k of [1, 0.85, 0.7, 0.6, 0.5, 0.45, 0.35, 0.3, 0.2, 0.1, 0.021]) {
    pose(j, { gearPos: k });
    const G = cellsOf(doors.flatMap((d) => tris(v, (m) => !!m.userData.skin, d.pivot)));
    for (const l of legs) { const c = cuts(tris(v, () => true, l.pivot), G); assert.ok(!c, 'with the gear at ' + k + ' a leg runs through a door at ' + (c && place(c))); }
  }
});

test('SR-71: the gear doors shut flush, stand open with the legs down, and match left to right', async () => {
  const j = await jet(), { v } = j, doors = v.gear.filter((l) => l.door), turned = (gp: number) => { pose(j, { gearPos: gp }); return doors.map((d) => 2 * Math.acos(Math.min(1, Math.abs(d.pivot.quaternion.w)))); };
  const shut = turned(0), down = turned(1);
  assert.equal(doors.length, 7);
  doors.forEach((d, i) => {
    assert.ok(shut[i] < 0.01, 'a door stands open with the gear up');
    assert.ok(down[i] > 0.4, 'a door is only ' + down[i].toFixed(2) + ' open with the gear down');
  });
  for (const d of doors) if (Math.abs(d.pivot.position.x) > 0.01) assert.ok(doors.some((o) => o !== d && o.pivot.position.clone().setX(-o.pivot.position.x).distanceTo(d.pivot.position) < 1e-4), 'a door without a twin');
});

test('SR-71: the elevons and fins match left to right', async () => {
  const j = await jet(), S = j.v.surfaces, kind = (k: string) => S.filter((s) => s.kind === k);
  assert.equal(kind('stab').length, 4);
  assert.equal(kind('rudder').length, 2);
  for (const k of ['stab', 'rudder']) for (const a of kind(k).filter((s) => s.pivot.position.x < 0)) assert.ok(kind(k).some((b) => a.pivot.position.clone().setX(-a.pivot.position.x).distanceTo(b.pivot.position) < 1e-5), k + ': one has no twin');
});

test('SR-71: nothing in the two cockpits reaches through the skin, and each pilot has head room', async () => {
  const { v } = await jet(), { skinY } = await import('../../src/aircraft/models/sr71Shape'), { EYES } = await import('../../src/aircraft/models/sr71Cockpit'), { SCREEN, TAIL, paneZ } = await import('../../src/aircraft/models/sr71Shape'), p = V(0, 0, 0);
  for (const e of EYES) assert.ok(skinY(0, e.z, true) - e.y > 0.12, 'head room at z ' + e.z);
  let seen = 0;
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !/^(cockpit-|seat-|hud-)/.test(m.name)) return;
    seen++;
    m.updateWorldMatrix(true, false);
    const a = m.geometry.getAttribute('position'), M = v.body.matrixWorld.clone().invert().multiply(m.matrixWorld);
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).applyMatrix4(M);
      // (under the windscreen's two panes: behind them)
      if (p.z < SCREEN + TAIL + 0.45 && p.y > 0.79) assert.ok(p.z > paneZ(p.x, p.y) - 0.02, m.name + ' stands out of the windscreen at ' + place(p));
      else if (p.y > 0.2) assert.ok(p.y < skinY(Math.abs(p.x), p.z, true) + 0.03, m.name + ' stands out of the skin at ' + place(p));
    }
  });
  assert.ok(seen > 3, 'the cockpits have parts');
});
test('SR-71: the suck-in doors hang open at low speed and lie flush above Mach 1.4, both sides alike', async () => {
  const j = await jet(), { v } = j, S = await import('../../src/aircraft/models/sr71Shape');
  const out = () => v.reliefs.map(({ o }) => {
    let lo = 9, hi = -9;
    for (const t of tris(v, () => true, o)) for (const p of t) {
      const n = S.nacelle(p.z - S.TAIL), d = Math.hypot(Math.abs(p.x) - n.x, p.y - n.y) - n.r;
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    return [lo, hi];
  });
  assert.ok(v.reliefs.length >= 10 && v.reliefs.length % 2 === 0);
  pose(j, { gearPos: 0, mach: 0.4 });
  const open = out();
  pose(j, { gearPos: 0, mach: 2 });
  const shut = out();
  for (let i = 0; i < open.length; i++) {
    assert.ok(open[i][0] < -0.08, `door ${i} hangs in only ${(-open[i][0]).toFixed(3)} m`);
    assert.ok(open[i][1] < shut[i][1] + 0.005, `door ${i} stands out by ${(open[i][1] - shut[i][1]).toFixed(3)} m as it opens`);
    near(open[i][0], open[i ^ 1][0], 0.002, `doors ${i}, left and right, open`);
  }
  // (those at the bottom lie in the wing's fillet, outside the round)
  assert.ok(shut.every(([lo]) => lo > -0.02), 'a shut door lies inside the round');
});
test('SR-71: from the seat the hood is round the pilot, the walls stay under the skin and the nose is closed', async () => {
  const { v } = await jet(), { skinY, TAIL } = await import('../../src/aircraft/models/sr71Shape');
  assert.ok(v.seatGlass && v.seatParts.length >= 4);
  const root = v.getCockpit().root, eye = v.cockpitEye;
  root.updateMatrixWorld(true);
  const solid: THREE.Mesh[] = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m.material as THREE.Material).transparent) solid.push(m); });
  const ray = new THREE.Raycaster();
  const hit = (x: number, y: number, z: number) => { ray.set(eye, V(x, y, z).normalize()); return ray.intersectObjects(solid, false)[0]; };
  // overhead, behind, and everywhere down through the nose between the panes' lower edge and the panel there is something in the way
  for (const d of [[0, 1, 0], [0.5, 1, 0.1], [-0.5, 1, -0.2], [0, 0.4, 1]] as const) assert.ok(hit(...d), `nothing at ${d}`);
  for (let y = -0.3; y > -0.6; y -= 0.02) for (const x of [-0.25, -0.1, 0.003, 0.1, 0.25]) assert.ok(hit(x, y, -1), `daylight through the nose at ${x}, ${y.toFixed(2)}`);
  // through the side windows nothing of the cockpit stands outside
  for (const s of [1, -1]) for (const y of [-0.28, -0.2, -0.1]) assert.equal(hit(s, y, -0.15), undefined, `something outside the window at ${y}`);
  assert.ok(skinY(0, -26.48 + TAIL, true) > eye.y + 0.2, 'no head room');
});
