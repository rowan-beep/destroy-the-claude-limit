// The engines' fans and turbines: they turn with the engine, both the same way, run down when it stops, stand still on a
// parked jet, and the blades stay inside the intake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const TWO = ['F15EX', 'FA18EF', 'RAFALE', 'TYPHOON', 'F22', 'SU35', 'MIG31'] as const, ONE = ['F16C', 'GRIPEN'] as const;
async function jet(type: string) {
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const { createAirframe } = await import('../../src/aircraft/models/index');
  const ac = new Aircraft(type as never, 'blue', 'T');
  Object.assign(ac.fm, { onGround: false, agl: 500 });
  ac.fm.rpm.fill(1);
  return { ac, v: createAirframe(ac) };
}
const run = (v: { update(dt: number): void }, s: number, dt = 1 / 60) => { for (let i = 0; i < s / dt; i++) v.update(dt); };

test('how fast a fan turns: with the power, slower at idle, a little in the wind when its engine is out', async () => {
  const { fanGoal, fanSpin, stepFan } = await import('../../src/aircraft/models/fans');
  assert.ok(fanGoal(true, 1, 0) > 0.99 && fanGoal(true, 0, 0) < 0.5 && fanGoal(true, 0, 0) > 0.2);
  assert.equal(fanGoal(false, 1, 0), 0, 'no engine, no wind');
  assert.ok(fanGoal(false, 1, 250) > 0.1 && fanGoal(false, 1, 900) < fanGoal(true, 0, 0), 'the wind turns it, slower than idle');
  const f = fanSpin();
  stepFan(f, 1, 1 / 60, 24, 1);
  assert.ok(f.n === 1 && f.turn < 0, 'at its speed from the first moment, clockwise from behind');
  const g = fanSpin();
  stepFan(g, 1, 1 / 60, 24, -1);
  assert.equal(g.turn, -f.turn, 'or the other way');
  // never so far from one picture to the next that it looks like turning backwards, at 30 pictures a second too
  for (const count of [20, 32]) for (const fps of [20, 30, 60, 144]) {
    const h = fanSpin();
    stepFan(h, 1, 1 / fps, count, 1);
    assert.ok(-h.turn < 0.45 * (Math.PI * 2) / count && -h.turn > 0.01, `${count} blades, ${fps} pictures a second`);
  }
  const slow = fanSpin();
  stepFan(slow, fanGoal(true, 0, 0), 1 / 144, 24, 1);
  const fast = fanSpin();
  stepFan(fast, 1, 1 / 144, 24, 1);
  assert.ok(-slow.turn < -fast.turn * 0.6, 'slower at idle, to the eye too');
  for (let k = 0; k < 60; k++) stepFan(f, 0, 1 / 60, 24, 1);
  assert.ok(f.n > 0.5, 'it is heavy: still turning a second later');
  for (let k = 0; k < 60 * 40; k++) stepFan(f, 0, 1 / 60, 24, 1);
  const at = f.turn;
  stepFan(f, 0, 1, 24, 1);
  assert.ok(f.n === 0 && f.turn === at, 'stopped');
});

for (const type of [...TWO, ...ONE]) test(`${type}: the fans turn with their engines and stay inside the intake`, async () => {
  const { ac, v } = await jet(type);
  assert.equal(v.fans.length, (ONE as readonly string[]).includes(type) ? 1 : 2);
  run(v, 0.5);
  for (const f of v.fans) {
    let o: THREE.Object3D | null = f.mesh;
    while (o && o !== v.body) o = o.parent;
    assert.equal(o, v.body, 'on this jet, not on the one it was copied from');
    // (they turn round their own middles: nothing sticks out at any angle)
    const g = f.mesh.geometry;
    g.computeBoundingBox();
    const b = g.boundingBox!;
    assert.ok(Math.abs(b.min.x + b.max.x) < 0.04 && Math.abs(b.min.y + b.max.y) < 0.04, 'centred');
    // it is the blades that turn, one by one, not a disc: as many as the jet's fan has, all alike
    const p = g.getAttribute('position'), step = (Math.PI * 2) / v.fanBlades, M = new THREE.Matrix4().makeRotationZ(step), q = new THREE.Vector3(), n = p.count / v.fanBlades;
    assert.ok(v.fanBlades >= 20 && Number.isInteger(n), `${v.fanBlades} blades`);
    for (let k = 0; k < n; k++) {
      q.fromBufferAttribute(p, k).applyMatrix4(M);
      let d = 1;
      for (let i = 0; i < p.count; i++) d = Math.min(d, Math.hypot(p.getX(i) - q.x, p.getY(i) - q.y, p.getZ(i) - q.z));
      assert.ok(d < 1e-4, 'every blade like the one before it');
    }
  }
  const a = v.fans.map((f) => f.mesh.rotation.z);
  v.update(1 / 60);
  v.fans.forEach((f, i) => assert.notEqual(f.mesh.rotation.z, a[i], 'turning'));
  if (v.fans.length === 2) {
    assert.ok(Math.abs(v.fans[0].mesh.position.x + v.fans[1].mesh.position.x) < 1e-6);
    assert.equal(v.fans[0].mesh.rotation.z, v.fans[1].mesh.rotation.z, 'both the same way');
    // one engine out, standing in no wind: only that fan stops
    ac.fm.engineOut[0] = true;
    Object.assign(ac.fm, { tas: 0 });
    run(v, 40, 0.05);
    const left = v.fans.find((f) => f.e === 0)!, right = v.fans.find((f) => f.e === 1)!;
    assert.ok(left.mesh.position.x < 0 && right.mesh.position.x > 0);
    const l = left.mesh.rotation.z, rr = right.mesh.rotation.z;
    v.update(1 / 60);
    assert.ok(left.mesh.rotation.z === l && right.mesh.rotation.z !== rr);
  }
});

test('the turbines up the pipes turn too, on every jet; on a parked jet nothing does', async () => {
  for (const type of ['F15EX', 'F16C', 'SU57', 'J20', 'F35A', 'SR71', 'F22']) {
    const { v } = await jet(type);
    run(v, 0.5);
    const u = v.burners.map((m) => m.userData.burner ?? m.userData), before = u.map((q) => q.turn.value);
    v.update(1 / 60);
    assert.ok(u.length > 0 && u.every((q, i) => q.turn.value !== before[i]), type);
    const { v: p } = await jet(type);
    p.enginesOff = true;
    run(p, 1);
    assert.ok(p.burners.every((m) => { const q = m.userData.burner ?? m.userData; return q.turn.value === 0; }), `${type} parked`);
    assert.ok(p.fans.every((f) => f.mesh.rotation.z === 0));
  }
});

test('the turbine vanes that are modelled up the pipe are the ones that turn, and nothing else in there does', async () => {
  for (const [type, count, engines] of [['FA18EF', 48, 2], ['GRIPEN', 48, 1], ['TYPHOON', 30, 2], ['SU35', 33, 2], ['SU57', 33, 2]] as const) {
    const { v } = await jet(type);
    let pipes = 0;
    v.body.traverse((o) => {
      const m = o as THREE.Mesh, t = m.isMesh && v.burners.includes(m.material as never) ? m.geometry.getAttribute('turns') : undefined;
      if (!t) return;
      pipes++;
      let n = 0;
      for (let i = 0; i < t.count; i++) n += t.getX(i);
      assert.ok(n > 0 && n < t.count / 2 && n % count === 0, `${type}: ${n} of ${t.count} corners`);
      assert.equal((m.material as THREE.Material).userData.burner.vanes.value, 1);
    });
    assert.equal(pipes, engines, type);
  }
});
