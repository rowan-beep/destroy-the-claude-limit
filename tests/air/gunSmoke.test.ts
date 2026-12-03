// Gun smoke (src/render/gunSmoke.ts): puffs of smoke from the gun port, as many as the burst is long, each gone
// in 0.3 s.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunSmokePuffs, GUN_SMOKE_INTERVAL, GUN_SMOKE_LIFE, GUN_SMOKE_MAX_FRAME } from '../../src/render/gunSmoke';
import { SPECS, AIRCRAFT_TYPES } from '../../src/aircraft/specs';

/** fire for `secs` at `fps`, counting the puffs */
function burst(secs: number, fps: number): number {
  let acc = GUN_SMOKE_INTERVAL;
  let n = 0;
  for (let t = 0; t < secs - 1e-9; t += 1 / fps) {
    const d = gunSmokePuffs(acc, 1 / fps);
    acc = d.acc;
    n += d.n;
  }
  return n;
}

test('each puff is gone in 0.3 s', () => {
  assert.equal(GUN_SMOKE_LIFE, 0.3);
});

test('the first puff comes as the gun starts', () => {
  assert.equal(gunSmokePuffs(GUN_SMOKE_INTERVAL, 1 / 60).n, 1);
});

test('the longer the burst, the more puffs: one per interval of firing', () => {
  let prev = 0;
  for (const secs of [0.05, 0.2, 0.5, 1, 2, 4]) {
    const n = burst(secs, 60);
    const want = Math.floor(secs / GUN_SMOKE_INTERVAL) + 1;
    assert.ok(Math.abs(n - want) <= 1, `${secs} s: ${n} puffs, about ${want} expected`);
    assert.ok(n >= prev, 'fewer puffs for a longer burst');
    prev = n;
  }
  // the same at a low frame rate
  assert.ok(Math.abs(burst(2, 20) - burst(2, 60)) <= 2);
});

test('a long frame puts out no more than the most a frame, and saves nothing up', () => {
  const d = gunSmokePuffs(0, 2);
  assert.equal(d.n, GUN_SMOKE_MAX_FRAME);
  assert.ok(d.acc <= GUN_SMOKE_INTERVAL);
});

test('only a short wake of puffs: at 500 knots the oldest is under 80 m behind', () => {
  const v = (500 * 1852) / 3600;
  assert.ok(v * GUN_SMOKE_LIFE < 80);
});

test('every jet with a gun has a gun port to smoke from', () => {
  for (const t of AIRCRAFT_TYPES) {
    const g = SPECS[t].gun;
    if (g.rounds > 0) assert.ok(g.port.every(Number.isFinite) && Math.abs(g.port[2]) < SPECS[t].length, t);
  }
});
