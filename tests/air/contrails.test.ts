// Contrails and wingtip threads (src/render/wake.ts, vaporRopes.ts): they move as the wing that made them makes the air
// move, they belong to the air and not to the jet, and they never jump.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPECS } from '../../src/aircraft/specs';
import { atmosphere } from '../../src/core/atmosphere';
import { CONTRAIL_LIFE, Contrail, ContrailRenderer, noise1, wakeAt, wakePair, type WakePoint } from '../../src/render/wake';
import { Rope } from '../../src/render/vaporRopes';

const rho = atmosphere(9500).rho;
const pt = (): WakePoint => ({ side: 0, up: 0, r: 0, a: 0 });
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

test('contrails: get their vortex pair from the wing: its span, its shape and its load', () => {
  // an airliner's (747: 64 m, 525 m2, 300 t), measured in flight at 1.5 to 2.5 m/s and some 48 to 51 m apart
  const big = wakePair(64.4, 525, 300e3 * 9.81, 0.38, 250);
  assert.ok(big.gap > 46, `${big.gap}`);
  assert.ok(big.gap < 52, `${big.gap}`);
  assert.ok(big.sink > 1.3, `${big.sink}`);
  assert.ok(big.sink < 2.7, `${big.sink}`);
  const lift = 20e3 * 9.81, one = wakePair(13, 56, lift, rho, 250), five = wakePair(13, 56, 5 * lift, rho, 250);
  assert.ok(five.sink > one.sink * 3, `${five.sink}`);
  assert.ok(five.clock < one.clock / 3, `${five.clock}`);
  // a stubby delta carries more of its lift inboard than a long wing of the same span
  assert.ok(wakePair(11, 60, lift, rho, 250).gap < wakePair(11, 28, lift, rho, 250).gap, `${wakePair(11, 60, lift, rho, 250).gap}`);
  for (const s of Object.values(SPECS)) {
    const w = wakePair(s.span, s.wingArea, s.emptyMass * 1.3 * 9.81, rho, 250);
    assert.ok(w.gap < s.span * 0.79, s.name);
    assert.ok(w.gap > s.span * 0.55, s.name);
  }
});

test('contrails: start at the engines, sink, weave together, let go and fade', () => {
  const w = wakePair(13, 56, 20e3 * 9.81, rho, 250), o = pt();
  let met = 0, apart = 0;
  for (let s = 0; s < 4000; s += 10) {
    wakeAt(w, 1, 0.9, 0, s, 3, o);
    assert.ok(Math.abs(o.side - 0.9) < 0.3, `${Math.abs(o.side - 0.9)}`);
    assert.ok(Math.abs(o.up) < 0.3, `${Math.abs(o.up)}`);
    assert.ok(o.r < 1.5, `${o.r}`);
    const age = 5.5 * w.clock;
    wakeAt(w, 1, 0.9, age, s, 3, o);
    assert.ok(o.up < -w.sink * w.clock * 2, `${o.up}`);
    if (o.side < w.gap * 0.15) met++;
    if (o.side > w.gap * 0.35) apart++;
    wakeAt(w, 1, 0.9, CONTRAIL_LIFE * 1.1, s, 3, o);
    assert.ok(o.a < 0.02, `${o.a}`);
  }
  // (here the ropes touch, there they are still apart: waves, not a pair of rails)
  assert.ok(met > 15, `${met}`);
  assert.ok(apart > 80, `${apart}`);
});

test('contrails: never jump: every point moves smoothly with age and from one point to the next', () => {
  const w = wakePair(13, 56, 3 * 20e3 * 9.81, rho, 250), a = pt(), b = pt();
  for (const side of [-1, 0, 1] as const)
    for (let s = 0; s < 1500; s += 25)
      for (let t = 0; t < 40; t += 0.5) {
        wakeAt(w, side, 0.9, t, s, 8, a);
        wakeAt(w, side, 0.9, t + 1 / 60, s, 8, b);
        assert.ok(Math.hypot(a.side - b.side, a.up - b.up) < 0.8, `${Math.hypot(a.side - b.side, a.up - b.up)}`);
        assert.ok(Math.abs(a.a - b.a) < 0.09, `${Math.abs(a.a - b.a)}`);
        assert.equal([a.side, a.up, a.r, a.a].every(Number.isFinite), true);
      }
});

test('contrails: stay with the air they were laid in while the jet flies on', () => {
  const c = new Contrail(0.9), w = wakePair(13, 56, 20e3 * 9.81, rho, 250), p = new THREE.Vector3();
  for (let i = 0; i < 300; i++) c.add(p.set(0, 9500, -i * 4), i / 60, X, Y, w, 1);
  const laid = c.d.slice(0, 40 * 14);
  for (let i = 300; i < 900; i++) c.add(p.set(0, 9500, -i * 4), i / 60, X, Y, w, 1);
  assert.deepEqual(c.d.slice(0, 40 * 14), laid);
  assert.ok(c.length < 460, `${c.length}`);
});

test('contrails: keep to their share of the picture with a sky full of jets, and end when a jet is gone', () => {
  const r = new ContrailRenderer(2000), w = wakePair(13, 56, 20e3 * 9.81, rho, 250), p = new THREE.Vector3();
  const all = Array.from({ length: 8 }, () => r.create(0.9));
  all.forEach((c, k) => {
    for (let i = 0; i < 2400; i++) c.add(p.set(k * 80, 9500, -i * 4), i / 60, X, Y, w, 1);
  });
  r.update(40, p);
  const geo = r.mesh.geometry as THREE.InstancedBufferGeometry;
  assert.ok(geo.instanceCount > 500, `${geo.instanceCount}`);
  assert.ok(geo.instanceCount <= 2000, `${geo.instanceCount}`);
  for (const c of all) c.emitting = false;
  r.update(40 + CONTRAIL_LIFE * 1.2, p);
  assert.equal(r.trails.length, 0);
  r.dispose();
});

test("contrails: the wingtips' threads keep their pattern in the air too, and left and right share one weave", () => {
  const tip = (side: -1 | 1) => new Rope({ w0: 0.1, w1: 1, life: 4, alpha: 0.9, wander: 0.5, tip: { side, out: 6.5, seed: 4 } });
  const L = tip(-1), R = tip(1), pair = wakePair(13, 56, 7 * 20e3 * 9.81, 1, 250), p = new THREE.Vector3();
  // (the right one begins later)
  for (let i = 0; i < 120; i++) {
    const air = { right: X, lift: Y, pair, flown: i * 4 };
    L.add(p.set(-6.5, 1500, -i * 4), i / 60, 1, 9, air);
    if (i >= 30) R.add(p.set(6.5, 1500, -i * 4), i / 60, 1, 9, air);
  }
  const before = L.ls.slice(0, 20);
  for (let i = 120; i < 160; i++) L.add(p.set(-6.5, 1500, -i * 4), i / 60, 1, 9, { right: X, lift: Y, pair, flown: i * 4 });
  assert.deepEqual(L.ls.slice(0, 20), before);
  for (const [r, x] of [[L, 0], [R, 0]] as const) r.ls.forEach((s, i) => assert.ok(Math.abs(s + r.zs[i] - x) < 1e-6));
});

test('contrails: uneven noise stays in range and does not repeat', () => {
  let lo = 1, hi = -1;
  for (let i = -500; i < 500; i++) {
    const v = noise1(i * 0.37);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  assert.ok(lo < -0.8, `${lo}`);
  assert.ok(hi > 0.8, `${hi}`);
  assert.ok(lo >= -1, `${lo}`);
  assert.ok(hi <= 1, `${hi}`);
});
