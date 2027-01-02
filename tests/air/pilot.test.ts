// The pilot's body: smooth closed shapes, a man's build, hands that hold the grips, sleeves that reach the wrists in every jet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
const context = () => { const s: Record<string | symbol, unknown> = {}; return new Proxy({}, { get: (_t, k) => (k in s ? s[k] : noop()), set: (_t, k, v) => ((s[k] = v), true) }); };
(globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => context(), toDataURL: () => '' }) };

const B = await import('../../src/aircraft/models/pilotBody');
const { poseRig } = await import('../../src/aircraft/models/pilot');
const { createAirframe } = await import('../../src/aircraft/models');
const { COCKPIT_LAYOUTS } = await import('../../src/aircraft/models/cockpitLayouts');
const { SPECS } = await import('../../src/aircraft/specs');
const V = B.P, TYPES = Object.keys(COCKPIT_LAYOUTS) as (keyof typeof COCKPIT_LAYOUTS)[];
const J = { hip: V(0.108, -0.795, 0.1), knee: V(0.13, -0.73, -0.36), ankle: V(0.13, -1.145, -0.47), shoulder: V(0.208, -0.258, 0.12), neck: V(0, -0.19, 0.1), pelvis: V(0, -0.785, 0.125), chest: V(0, -0.42, 0.125) };
/** the widest the surface is at height y */
const width = (f: (x: number, y: number, z: number) => number, y: number, z: number) => { let w = 0; for (let x = 0; x < 0.4; x += 0.002) if (f(x, y, z) < 0) w = x; return w * 2; };

test('each part is one smooth skin: closed, its light running with its faces', () => {
  for (const [name, g] of [['hand', B.handShape(0.0215)], ['sleeve', B.sleeve(0.31, false)], ['forearm', B.sleeve(0.285, true)], ['boot', B.boot()], ['legs', B.legs('test', J)], ['vest', B.vest('test', J)]] as const) {
    const p = g.attributes.position, n = g.attributes.normal, ix = g.index!, seen = new Map<number, number>(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), m = new THREE.Vector3();
    assert.ok([...p.array, ...n.array].every(Number.isFinite), `${name}: a broken shape`);
    let wrong = 0, open = 0;
    for (let i = 0; i < ix.count; i += 3) {
      const q = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
      a.fromBufferAttribute(p, q[0]); b.fromBufferAttribute(p, q[1]).sub(a); c.fromBufferAttribute(p, q[2]).sub(a);
      b.cross(c);
      if (b.length() > 1e-9 && b.dot(m.fromBufferAttribute(n, q[0])) < 0) wrong++;
      for (let k = 0; k < 3; k++) { const u = q[k], v = q[(k + 1) % 3], key = Math.min(u, v) * 1e6 + Math.max(u, v); seen.set(key, (seen.get(key) ?? 0) + (u < v ? 1 : -1)); }
    }
    for (const k of seen.values()) if (k) open++;
    assert.ok(wrong < ix.count / 3 / 50, `${name}: ${wrong} faces turned inside`);
    // (the vest is left open at the back, against the seat)
    if (name !== 'vest') assert.ok(open === 0, `${name}: ${open} open edges`);
  }
});

test('the glove closes round the grip and does not pass through it', () => {
  for (const r of [0.0215, 0.03]) {
    const p = B.handShape(r).attributes.position;
    let near = 9, left = 0, front = 0;
    for (let i = 0; i < p.count; i++) { const q = Math.hypot(p.getX(i), p.getZ(i)); if (Math.abs(p.getY(i)) < 0.03) near = Math.min(near, q); left = Math.min(left, p.getX(i)); front = Math.min(front, p.getZ(i)); }
    assert.ok(near > r - 0.0045 && near < r + 0.002, `nearest ${near.toFixed(4)} to a grip of ${r}`);
    assert.ok(left < -r && front < -r, 'the fingers go round');
  }
});

test('he has a man\'s build: shoulders wider than the hips, a flat front, a broad neck', () => {
  const body = B.trunkField(J), coat = B.vestField(J);
  const shoulders = width(body, J.shoulder.y, J.shoulder.z), waist = width(body, -0.62, 0.125), hips = width(body, -0.79, 0.125);
  assert.ok(shoulders > 0.46 && shoulders > hips * 1.35, `shoulders ${shoulders}, hips ${hips}`);
  // (the sides run nearly straight: no hourglass)
  const ribs = width(coat, -0.4, 0.13), belt = width(coat, -0.58, 0.13);
  assert.ok(waist > hips * 0.95 && belt > ribs * 0.88, `waist ${waist}, ribs ${ribs}, belt ${belt}`);
  assert.ok(width(B.faceField(), -0.15, 0.015) > 0.12);
  // no part of the vest's front stands more than 4 cm before the rest from chest to waist
  const front = [-0.36, -0.4, -0.45, -0.5, -0.55].map((y) => B.surfaceAt(coat, V(0.085, y, 0.125), V(0, 0, -1)).z);
  assert.ok(Math.max(...front) - Math.min(...front) < 0.04, front.map((z) => z.toFixed(3)).join());
});

for (const t of TYPES)
  test(`${t}: the sleeves reach the hands on stick and throttle wherever they are`, () => {
    const v = createAirframe({ type: t, spec: SPECS[t], callsign: 'T', stations: [], team: 'blue' } as never), end = new THREE.Vector3(), at = new THREE.Vector3();
    for (const r of v.pilots) for (const [p, q, h] of [[0, 0, 0], [1, 1, 1.1], [-1, -1, 0.6]]) {
      poseRig(r, p, q, h);
      for (const [fore, grip, wrist] of [[r.fore, r.stick, r.wrist], [r.lFore, r.throttle, r.tWrist]] as const) {
        fore.updateMatrix();
        grip.updateMatrix();
        assert.ok(end.set(0, r.l2, 0).applyMatrix4(fore.matrix).distanceTo(at.copy(wrist).applyMatrix4(grip.matrix)) < 0.002);
        // (an arm is not drawn out like rubber)
        assert.ok(fore.scale.y < 1.15, `the arm is stretched ${fore.scale.y.toFixed(2)}`);
      }
    }
    const c = v.getCockpit() as unknown as { arms: { fore: THREE.Object3D; grip: THREE.Object3D; wrist: THREE.Vector3 }[] };
    assert.equal(c.arms.length, 2);
    for (const a of c.arms) {
      a.fore.updateMatrix();
      a.grip.updateMatrix();
      assert.ok(end.set(0, 0.285, 0).applyMatrix4(a.fore.matrix).distanceTo(at.copy(a.wrist).applyMatrix4(a.grip.matrix)) < 0.002);
      assert.ok(a.fore.scale.y < 1.15, `the arm is stretched ${a.fore.scale.y.toFixed(2)}`);
    }
  });
