// Santa's sleigh warp on the screen (warpPass.ts): the picture bends while the warp is up, the
// pass is skipped entirely when it is not, and REDUCED EFFECTS leaves only a soft vignette.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SleighWarp, WarpWorld, WARP_RANGE, WARP_CHARGE, WARP_TIME, WARP_EXIT } from '../../src/aircraft/sleighWarp';
import { WarpPass, warpPostParams, WARP_PULSE_TIME, WARP_SNAP_TIME } from '../../src/render/warpPass';

const world: WarpWorld = { mapHalf: 370000, heightAt: () => 0 };

test('warp: the range is 144 km (240 km cut by 40 %)', () => {
  assert.equal(WARP_RANGE, 144000);
  const w = new SleighWarp();
  assert.ok(w.press({ x: 0, y: 3000, z: 0 }, 90, 3000, world));
  let last = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 20 * 60; i++) {
    const at = w.update(1 / 60, world);
    if (at) last = at;
  }
  assert.ok(Math.abs(last.x - 144000) < 1, `jumped ${last.x}`);
});

test('warp screen pass: skipped at intensity 0, in every state', () => {
  const pass = new WarpPass();
  assert.equal(pass.enabled, false);
  for (const s of ['idle', 'charging', 'warping', 'exiting', 'cooldown'] as const) {
    for (const reduced of [false, true]) {
      const p = warpPostParams(s, 0.3, 0, reduced);
      assert.equal(p.enabled, false, s);
      assert.equal(p.fov, 0, s);
      pass.set(p, 1.6, 1);
      assert.equal(pass.enabled, false, s);
    }
  }
  // (and a broken intensity is no warp either)
  assert.equal(warpPostParams('warping', 1, NaN, false).enabled, false);
});

test('warp screen pass: on through a whole warp, with the ripple on engaging, the snap on dropping out and the fov kick', () => {
  const pass = new WarpPass();
  const w = new SleighWarp();
  assert.ok(w.press({ x: 0, y: 3000, z: 0 }, 0, 3000, world));
  let sawPulse = false, sawSnap = false, maxFov = -1e9, minFov = 1e9, maxK = 0;
  const T = WARP_CHARGE + WARP_TIME + WARP_EXIT + 1;
  for (let i = 0; i < T * 60; i++) {
    w.update(1 / 60, world);
    const p = warpPostParams(w.state, w.t, w.intensity, false);
    pass.set(p, 1.6, i / 60);
    assert.equal(pass.enabled, w.intensity > 0, `${w.state} ${w.t.toFixed(2)}`);
    if (p.pulse >= 0) {
      sawPulse = true;
      assert.equal(w.state, 'warping');
      assert.ok(w.t <= WARP_PULSE_TIME);
    }
    if (p.snap >= 0) {
      sawSnap = true;
      assert.equal(w.state, 'exiting');
      assert.ok(w.t <= WARP_SNAP_TIME);
    }
    maxFov = Math.max(maxFov, p.fov);
    minFov = Math.min(minFov, p.fov);
    maxK = Math.max(maxK, p.k);
    assert.ok(Number.isFinite(p.fov) && p.fov < 60 && p.fov > -15);
  }
  assert.ok(sawPulse && sawSnap);
  assert.ok(maxK > 0.95, 'full strength mid-warp');
  assert.ok(maxFov > 35, `a strong fov kick (${maxFov.toFixed(1)} deg)`);
  assert.ok(minFov < -3, 'a squeeze while charging and a snap past normal');
  // back to normal after it: the pass is off again
  assert.equal(w.state, 'cooldown');
  assert.equal(pass.enabled, false);
});

test('warp screen pass: REDUCED EFFECTS keeps only the vignette (no fov kick)', () => {
  const p = warpPostParams('warping', 2, 1, true);
  assert.ok(p.enabled && p.gentle);
  assert.equal(p.fov, 0);
  const pass = new WarpPass();
  pass.set(p, 1.6, 0);
  assert.equal((pass.uniforms as Record<string, { value: number }>).uGentle.value, 1);
  // the full warp is not gentle
  assert.ok(!warpPostParams('warping', 2, 1, false).gentle);
});
