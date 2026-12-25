// The Rafale C F4, measured on the 3D model the player named and checked on photographs and film: its size, the closed skin, the gear that
// folds forward into its bays, the air brake it makes with its canards and elevons, the nozzles, and the weapon stations.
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
  const { buildRafale } = await import('../../src/aircraft/models/rafale');
  const ac = new Aircraft('RAFALE', 'blue', 'T');
  const v = new AirframeVisual(ac);
  buildRafale(v);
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
/** the triangles in sight of the meshes `sel` takes, in the body's frame */
const tris = (v: Jet['v'], sel: (m: THREE.Mesh) => boolean = () => true): THREE.Vector3[][] => {
  const out: THREE.Vector3[][] = [], inv = v.body.matrixWorld.clone().invert();
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !sel(m)) return;
    for (let q: THREE.Object3D | null = m; q; q = q.parent) if (!q.visible) return;
    const M = inv.clone().multiply(m.matrixWorld), p = m.geometry.getAttribute('position'), ix = m.geometry.getIndex();
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(M);
    for (let i = 0; i + 2 < (ix ? ix.count : p.count); i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  });
  return out;
};
const solid = (m: THREE.Mesh) => !(m.material as THREE.Material).transparent && (m.material as THREE.Material).blending !== THREE.AdditiveBlending;
/** how far along the ray it first meets one of the triangles */
const hit = (T: THREE.Vector3[][], from: number[], to: number[]): number => {
  const a = new THREE.Vector3(...from), ray = new THREE.Ray(a, new THREE.Vector3(...to).sub(a).normalize()), h = new THREE.Vector3();
  let d = Infinity;
  for (const [p, q, r] of T) if (ray.intersectTriangle(p, q, r, false, h)) d = Math.min(d, h.distanceTo(a));
  return d;
};

test('Rafale: a C F4, one seat, one pilot, and the published size', async () => {
  const { SPECS } = await import('../../src/aircraft/specs');
  assert.equal(SPECS.RAFALE.name, 'Dassault Rafale C F4');
  assert.equal(SPECS.RAFALE.crew, 1);
  const j = await jet();
  assert.equal(j.v.pilots.length, 1);
  pose(j, { gearPos: 0 });
  const b = new THREE.Box3().setFromPoints(tris(j.v, solid).flat());
  // 15.27 m long, 10.90 m across with its wingtip missiles, 5.34 m tall on its wheels
  near(b.max.z - b.min.z, 15.27, 0.1, 'length');
  const tip = SPECS.RAFALE.stations.find((s) => s.id === 13)!;
  near(2 * (tip.attachX! + 0.28), 10.9, 0.1, 'span with a missile on each tip, its fins included');
  near(b.max.y + SPECS.RAFALE.gear.height, 5.34, 0.08, 'height on its wheels');
  near(b.max.x + b.min.x, 0, 0.004, 'left and right alike');
});

test('Rafale: every mesh is whole triangles with real numbers', async () => {
  const j = await jet();
  j.v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position'), n = m.geometry.getIndex()?.count ?? p.count;
    assert.equal(n % 3, 0, `a mesh has ${n} corners`);
    for (let i = 0; i < p.count; i++) assert.ok(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), 'a broken point');
  });
});

test('Rafale: the body is the same on both sides, its nose has no dip, and its lengths meet', async () => {
  const { bodyRing, NOSE_Z, SCREEN_Z, TAIL_Z, JOIN_Z } = await import('../../src/aircraft/models/rafaleShape');
  for (const z of [-7.5, -6, -4, -2, 0, 2, 3.5, 4.5]) {
    const r = bodyRing(z);
    for (const [x, y] of r) assert.ok(r.some(([a, b]) => Math.abs(a + x) < 1e-6 && Math.abs(b - y) < 1e-6), `the body is not the same on both sides at z ${z}`);
  }
  let up = -9, down = 9, wide = 0;
  for (let z = NOSE_Z + 0.02; z <= -6; z += 0.04) {
    const r = bodyRing(z), xs = Math.max(...r.map((p) => p[0])), hi = Math.max(...r.map((p) => p[1])), lo = Math.min(...r.map((p) => p[1]));
    assert.ok(xs >= wide - 1e-3 && hi >= up - 1e-3 && lo <= down + 1e-3, `the nose has a dip at z ${z.toFixed(2)}`);
    [wide, up, down] = [xs, hi, lo];
  }
  // where one length of the body hands over to the next, the outside has no step (the cockpit's tub, and the intakes' shoulders from the
  // wall at JOIN_Z on, are left out)
  const off = (p: number[], line: number[][]) => line.reduce((m, a, i) => {
    const b = line[(i + 1) % line.length], dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.min(m, Math.hypot(a[0] + dx * k - p[0], a[1] + dy * k - p[1]));
  }, Infinity);
  for (const [z, from, to] of [[SCREEN_Z, -1, 0.47], [TAIL_Z, -1, 0.79], [JOIN_Z, 0.6, 2]]) {
    const back = bodyRing(z);
    for (const p of bodyRing(z - 1e-6)) if (p[1] > from && p[1] < to && Math.hypot(p[0], p[1]) > 0.4) assert.ok(off(p, back) < 0.002, `a step of ${(off(p, back) * 1000).toFixed(1)} mm at z ${z}, ${p.map((q) => q.toFixed(2))}`);
  }
});

test('Rafale: no looking through the jet: not at the intakes, the nozzles, the joints, or the shut belly', async () => {
  const j = await jet(), { SCREEN_Z, TAIL_Z, JOIN_Z, skinY } = await import('../../src/aircraft/models/rafaleShape');
  pose(j, { gearPos: 0 });
  const T = tris(j.v, solid);
  for (const s of [1, -1]) {
    // into the intakes: the duct bends in to the fan's face, nothing but metal at its end
    for (const [x, y] of [[0.7, -0.2], [0.8, -0.05], [0.85, -0.35]]) assert.ok(hit(T, [x * s, y, -4], [x * s * 0.75, y + 0.1, 3]) < 7.2, `daylight in an intake at ${x}, ${y}`);
    // up the nozzles
    for (const [x, y] of [[0, 0], [0.12, 0.08], [-0.15, 0.05], [0, -0.15], [0.3, 0.1], [-0.05, 0.33]]) assert.ok(hit(T, [(0.5 + x) * s, y, 9], [(0.5 + x) * s, y, 2]) < 8, `daylight up a nozzle at ${x}, ${y}`);
  }
  // the belly with the doors shut: from below, over the bays, the first thing is the skin
  for (let z = -5.3; z < 3; z += 0.19) for (const x of [-1, -0.75, -0.5, -0.15, 0.15, 0.5, 0.75, 1]) {
    if (z < -2 && Math.abs(x) > 0.25) continue; // (ahead of the engines the trunk is narrow)
    assert.ok(hit(T, [x, -3, z], [x, 0, z]) < 3.02, `a hole in the shut belly at x ${x}, z ${z.toFixed(2)}`);
  }
  // at a slant through the body's joints, where light once came through hairline gaps: what is met first is close to the skin
  for (const z of [SCREEN_Z, TAIL_Z, JOIN_Z]) for (let x = 0.03; x < 0.3; x += 0.021) for (const s of [1, -1]) {
    const y = skinY(x, z - 1e-6, false)!;
    if (z !== SCREEN_Z) continue;
    for (const d of [-0.003, -0.001, 0.0005, 0.002]) assert.ok(hit(T, [x * s, y - 0.21, z - 1 + d], [x * s, y, z + d]) < 1.2, `a gap under the nose at x ${(x * s).toFixed(2)}`);
  }
});

test('Rafale: the gear folds forward into its bays behind shut doors', async () => {
  const j = await jet(), { v } = j, { SPECS } = await import('../../src/aircraft/specs'), g = SPECS.RAFALE.gear;
  const legs = v.gear.filter((l) => l.rig), nose = legs.find((l) => Math.abs(l.rig!.hinge.x) < 0.01)!, mains = legs.filter((l) => l !== nose);
  assert.equal(mains.length, 2);
  const at = (o: THREE.Object3D) => v.body.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  Object.assign(j.ac.fm, { gearPos: 1, onGround: true, agl: 0 });
  for (let i = 0; i < 40; i++) v.update(0.05);
  v.root.updateMatrixWorld(true);
  for (const m of mains) {
    const w = at(m.rig!.wheels[0]);
    near(Math.abs(w.x), g.track, 0.02, 'main wheel, out');
    near(w.z, g.main, 0.02, 'main wheel, back');
  }
  near(at(nose.rig!.wheels[0]).z, g.nose, 0.02, 'nose wheels');
  assert.equal(nose.rig!.wheels.length, 2);
  pose(j, { gearPos: 1 });
  const out = legs.map((l) => at(l.rig!.wheels[0]));
  pose(j, { gearPos: 0.03 });
  legs.forEach((l, i) => { const w = at(l.rig!.wheels[0]); assert.ok(w.z < out[i].z - 0.9 && w.y > out[i].y + 0.9, `a wheel goes from ${out[i].toArray().map((q) => q.toFixed(2))} to ${w.toArray().map((q) => q.toFixed(2))}`); });
  // (a main wheel turns on its way and lies flat over the shut doors)
  for (const m of mains) assert.ok(Math.abs(new THREE.Vector3(1, 0, 0).transformDirection(m.rig!.wheels[0].matrixWorld).y) > 0.7, 'a main wheel stands in its bay');
  // nothing of the legs hangs out of the shut belly
  const { belly } = await import('../../src/aircraft/models/rafaleGear');
  pose(j, { gearPos: 0.0 });
  const inv = v.body.matrixWorld.clone().invert(), p = new THREE.Vector3();
  for (const l of legs) l.pivot.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const a = m.geometry.getAttribute('position'), M = inv.clone().multiply(m.matrixWorld);
    for (let i = 0; i < a.count; i += 3) {
      p.fromBufferAttribute(a, i).applyMatrix4(M);
      const lo = belly(Math.min(1.1, Math.abs(p.x)), p.z);
      assert.ok(p.y > lo - 0.012, `a stowed leg reaches ${((lo - p.y) * 100).toFixed(1)} cm below the belly at ${p.toArray().map((q) => q.toFixed(2))}`);
    }
  });
});

test('Rafale: the wheels go through their openings, not through the skin, and stay out of the intake\'s duct over them', async () => {
  const j = await jet(), { v } = j, { belly, LONG, PLATE, FRONT, REAR } = await import('../../src/aircraft/models/rafaleGear'), { intake } = await import('../../src/aircraft/models/rafaleShape');
  const within = (P: number[][], x: number, z: number): boolean => P.reduce((o, [ax, az], i) => { const [bx, bz] = P[(i + 1) % P.length]; return az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax) ? !o : o; }, false);
  const off = (P: number[][], x: number, z: number): number => P.reduce((m, a, i) => {
    const b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.min(m, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z));
  }, Infinity);
  // the duct's floor, looked up from below
  const g = intake().duct, dp = g.getAttribute('position'), di = g.getIndex()!, duct: THREE.Vector3[][] = [];
  for (let i = 0; i < di.count; i += 3) duct.push([0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(dp, di.getX(i + k))));
  const floor = new Map<string, number>(), ductY = (x: number, z: number): number => {
    const X = Math.round(x * 25) / 25, Z = Math.round(z * 25) / 25, k = `${X}/${Z}`;
    if (!floor.has(k)) floor.set(k, -1 + hit(duct, [X, -1, Z], [X, 1, Z]));
    return floor.get(k)!;
  };
  const p = new THREE.Vector3(), holes = [LONG, PLATE, FRONT, REAR, REAR.map(([x, z]) => [-x, z])];
  for (let t = 0.8; t > 0.05; t -= 0.05) {
    Object.assign(j.ac.fm, { onGround: false, agl: 500, gearPos: t });
    for (let i = 0; i < 6; i++) v.update(0.05);
    v.root.updateMatrixWorld(true);
    const inv = v.body.matrixWorld.clone().invert();
    for (const l of v.gear) if (l.rig && l.rig.hinge.x > -0.01) for (const w of l.rig.wheels) w.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const a = m.geometry.getAttribute('position'), M = inv.clone().multiply(m.matrixWorld);
      for (let i = 0; i < a.count; i += 5) {
        p.fromBufferAttribute(a, i).applyMatrix4(M);
        if (p.y < -0.85) continue;
        const where = `gear at ${t.toFixed(2)}, ${p.toArray().map((q) => q.toFixed(2))}`;
        if (Math.abs(p.y - belly(Math.min(1.1, Math.abs(p.x)), p.z)) < 0.012 && !holes.some((P) => within(P, p.x, p.z))) assert.ok(Math.min(...holes.map((P) => off(P, p.x, p.z))) < 0.02, `a wheel cuts the skin: ${where}`);
        if (p.y > -0.4 && p.x > 0.3 && p.z > -0.6) assert.ok(p.y < ductY(p.x, p.z) + 0.004, `a wheel stands in the intake: ${where}`);
      }
    });
  }
});

test('Rafale: no brake panels: the canards and the elevons slow it down, and go back', async () => {
  const j = await jet(), { v } = j;
  assert.equal(v.speedbrake, null);
  /** how far a surface's trailing edge stands up, half a metre behind its hinge */
  const rise = (kind: string) => v.surfaces.filter((s) => s.kind === kind).map((s) => new THREE.Vector3(0, 0, 0.5).applyQuaternion(s.pivot.quaternion).y);
  const kinds = ['canard', 'aileron', 'flap'];
  pose(j, { gearPos: 0, flapPos: 0, speedbrakePos: 0 });
  const rest = kinds.map(rise);
  for (const r of rest) assert.equal(r.length, 2, 'one on each side');
  pose(j, { speedbrakePos: 1 });
  const out = kinds.map(rise);
  for (const s of [0, 1]) {
    assert.ok(out[0][s] > rest[0][s] + 0.2, 'the canard\'s rear edge comes up');
    assert.ok(out[1][s] > rest[1][s] + 0.13, 'the outer elevon comes up');
    assert.ok(out[2][s] < rest[2][s] - 0.1, 'the inner elevon goes down');
  }
  for (const r of out) near(r[0], r[1], 0.002, 'both sides alike');
  pose(j, { speedbrakePos: 0 });
  kinds.map(rise).forEach((r, i) => near(r[0], rest[i][0], 0.002, 'back where it was'));
});

test('Rafale: in air refuelling the basket comes to the tip of its probe', async () => {
  const j = await jet(), { receiverPoint } = await import('../../src/game/tanker'), p = receiverPoint(j.ac, 'probe');
  const V = tris(j.v, solid).flat(), front = V.filter((q) => Math.abs(q.x - p.x) < 0.1 && q.y > 0.7).reduce((a, q) => Math.min(a, q.z), 0);
  assert.ok(V.some((q) => q.distanceTo(p) < 0.05), 'metal at the point');
  near(front, p.z, 0.05, 'the front end of the probe');
});

test('Rafale: the slats droop', async () => {
  const j = await jet(), lefs = j.v.surfaces.filter((s) => s.kind === 'lef');
  assert.equal(lefs.length, 2);
  for (const s of lefs) assert.ok(new THREE.Vector3(0, 0, -0.3).applyAxisAngle(s.axis, 0.3).y < -0.03, 'a slat swings up');
});

test('Rafale: the nozzles are a pair, their outer petals lean in 9.6 degrees, the inner ring shuts further', async () => {
  const j = await jet(), { NOZ } = await import('../../src/aircraft/models/rafale'), { nozzleRafale } = await import('../../src/aircraft/models/nozzles');
  assert.equal(j.v.nozzles.length, 2);
  near(j.v.nozzles[0].pos.x, -j.v.nozzles[1].pos.x, 1e-6, 'a pair');
  near(j.v.nozzles[0].area![1], 1, 1e-6, 'open');
  near(j.v.nozzles[0].area![0], 0.669, 0.01, 'shut');
  const g = nozzleRafale({ cx: 0, cy: 0, z0: 0, z1: NOZ.z1 - NOZ.z0, r0: NOZ.r0, r1: NOZ.r1 }).outer, p = g.attributes.position, q = g.morphAttributes.position![0];
  // the outer petals' ends: the outermost points past 40 cm behind the root
  let shut = 0, open = 0;
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) > 0.39) shut = Math.max(shut, Math.hypot(p.getX(i), p.getY(i)));
    if (q.getZ(i) > 0.39) open = Math.max(open, Math.hypot(q.getX(i), q.getY(i)));
  }
  near(open - shut, 0.415 * Math.sin((9.6 * Math.PI) / 180), 0.008, 'the outer petals\' swing');
});

test('Rafale: the weapon stations stand in pairs where the real jet has them', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), S = SPECS.RAFALE, st = S.stations;
  assert.equal(st.length, 13);
  for (const s of st) assert.ok(Math.abs(s.pos[0]) < 1e-9 || st.some((o) => o.pos[0] === -s.pos[0] && o.pos[1] === s.pos[1] && o.pos[2] === s.pos[2] && (o.footX ?? 0) === -(s.footX ?? 0) && o.footY === s.footY), `${s.label} has no twin`);
  assert.deepEqual(st.filter((s) => s.hang !== undefined && s.pos[0] > 1.5).map((s) => s.pos[0]).sort((a, b) => a - b), [2.1, 3.2, 4.25]);
  // every load hangs on stations that take it, and the two sides carry the same
  for (const l of S.loadouts) for (const [id, w] of Object.entries(l.stores)) {
    const s = st.find((q) => q.id === +id)!, twin = st.find((o) => o.pos[0] === -s.pos[0] && o.pos[2] === s.pos[2])!;
    assert.ok(s.allowed.includes(w!), `${l.id}: ${w} does not fit ${s.label}`);
    assert.equal((l.stores as Record<number, string>)[twin.id], w, `${l.id}: ${s.label} and its twin differ`);
  }
});

test('Rafale: the missiles on the engines\' corners hang at a slant, square to their pylons, clear of the gear on its whole way', async () => {
  const { SPECS } = await import('../../src/aircraft/specs'), { storeRoll } = await import('../../src/aircraft/models/stores');
  const [l, r] = [6, 8].map((id) => SPECS.RAFALE.stations.find((s) => s.id === id)!);
  near(storeRoll(l), -storeRoll(r), 1e-9, 'mirrored');
  near((Math.abs(storeRoll(r)) * 180) / Math.PI, 38, 1, 'the slant');
  assert.equal(storeRoll(SPECS.RAFALE.stations.find((s) => s.id === 7)!), 0, 'the others hang straight');
  const j = await jet(), { v } = j, p = new THREE.Vector3();
  // (a Meteor: 3.65 m long, 0.178 m thick)
  for (let g = 0; g <= 1.0001; g += 0.1) {
    pose(j, { gearPos: g });
    const inv = v.body.matrixWorld.clone().invert();
    let least = Infinity;
    for (const leg of v.gear) leg.pivot.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const a = m.geometry.getAttribute('position'), M = inv.clone().multiply(m.matrixWorld);
      for (let i = 0; i < a.count; i += 2) {
        p.fromBufferAttribute(a, i).applyMatrix4(M);
        if (Math.abs(p.z - r.pos[2]) < 1.83) least = Math.min(least, Math.hypot(Math.abs(p.x) - r.pos[0], p.y - r.pos[1]) - 0.089);
      }
    });
    assert.ok(least > 0.05, `gear at ${g.toFixed(1)}: ${(least * 100).toFixed(1)} cm from the missile`);
  }
});
