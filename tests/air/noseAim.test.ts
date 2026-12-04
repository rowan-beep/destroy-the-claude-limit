// Mouse aim (src/ai/noseAim.ts): the jet's nose goes to where the mouse points and stops there -- no overshoot,
// no rocking -- and nothing holds the height: slow, the nose stays on the aim and the jet sinks. Flown in the real
// flight model (FlightModel.step at the physics rate, the stick set 60 times a second as the game does).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Aircraft } from '../../src/aircraft/aircraft';
import { PHYSICS_DT } from '../../src/core/constants';
import { noseAim, noseError, stoppableRate } from '../../src/ai/noseAim';
import { steerToward } from '../../src/ai/steering';
import type { AircraftType } from '../../src/aircraft/specs';

const DEG = Math.PI / 180;
const FIGHTERS: AircraftType[] = ['F15EX', 'FA18EF', 'F16C', 'TYPHOON', 'SU35', 'RAFALE', 'F22', 'MIG31', 'SU57', 'GRIPEN', 'J20'];

/** an aim `up` degrees above and `right` degrees right of the starting nose, fixed in the world */
function aimFrom(fwd: THREE.Vector3, up: number, right: number): THREE.Vector3 {
  const a = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -right * DEG);
  const side = new THREE.Vector3().crossVectors(a, new THREE.Vector3(0, 1, 0)).normalize();
  return a.applyAxisAngle(side, up * DEG).normalize();
}

interface Flight {
  /** how far the nose went past the aim (deg), measured along the way it set off */
  over: number;
  /** the nose's error at the end (deg) */
  final: number;
  /** the most the nose sat above the aim in the second half (deg) */
  aboveLate: number;
  /** height change (m) */
  dAlt: number;
}

/** fly `secs` with the mouse aim on (`old`: the previous controller), the aim moving by `aimAt(t)` if given */
function fly(type: AircraftType, kts: number, up: number, right: number, secs: number, old = false, aimAt?: (t: number, a0: THREE.Vector3) => THREE.Vector3): Flight {
  const a = new Aircraft(type, 'blue' as never, 'T');
  a.fm.setAirborne(new THREE.Vector3(0, 5000, 0), 0, kts * 0.5144, 0);
  a.controls.throttle = 0.85;
  const aim0 = aimFrom(a.fm.fwd, up, right);
  let aim = aim0.clone();
  const d0 = aim0.clone().sub(a.fm.fwd).normalize();
  const steps = Math.round(1 / 60 / PHYSICS_DT);
  const y0 = a.fm.pos.y;
  let over = 0, aboveLate = -Infinity, final = 0;
  const frames = Math.round(secs * 60);
  for (let f = 0; f < frames; f++) {
    if (aimAt) aim = aimAt(f / 60, aim0);
    if (old) steerToward(a, aim, { gCap: a.spec.gLimit, tau: 0.45, override: false, rudder: 0 });
    else noseAim(a, aim, { gOverride: false });
    for (let k = 0; k < steps; k++) a.fm.step(PHYSICS_DT, a.controls);
    if (!aimAt) over = Math.max(over, (-aim.clone().sub(a.fm.fwd).dot(d0) * 180) / Math.PI);
    final = Math.acos(Math.min(1, a.fm.fwd.dot(aim))) / DEG;
    if (f > frames / 2) aboveLate = Math.max(aboveLate, noseError(a.fm.fwd, a.fm.up, a.fm.right, aim).pitch / -DEG);
  }
  return { over, final, aboveLate, dAlt: a.fm.pos.y - y0 };
}

test('stoppableRate: err / tau, capped by what can still be stopped, and by the most', () => {
  assert.ok(Math.abs(stoppableRate(0.1, 0.5, 100, 10) - 0.2) < 1e-12);
  // little power: v = sqrt(2 a err)
  assert.ok(Math.abs(stoppableRate(0.5, 0.1, 0.25, 10) - 0.5) < 1e-12);
  assert.equal(stoppableRate(-1, 0.01, 100, 2), -2);
  assert.equal(stoppableRate(0, 0.3, 1, 1), 0);
});

test('noseError: up, right and the whole angle', () => {
  const fwd = new THREE.Vector3(0, 0, -1), up = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3(1, 0, 0);
  const e = noseError(fwd, up, right, aimFrom(fwd, 10, 0));
  assert.ok(Math.abs(e.pitch / DEG - 10) < 1e-6 && Math.abs(e.yaw) < 1e-9);
  const r = noseError(fwd, up, right, aimFrom(fwd, 0, 20));
  assert.ok(Math.abs(r.yaw / DEG - 20) < 1e-6 && Math.abs(r.total / DEG - 20) < 1e-6);
});

test('every fighter: the nose goes up / down onto the aim and stops there (no overshoot)', () => {
  for (const t of FIGHTERS)
    for (const up of [15, -12]) {
      const r = fly(t, 350, up, 0, 6);
      assert.ok(r.over < 1, `${t} ${up}: ${r.over.toFixed(2)} deg past the aim`);
      assert.ok(r.final < 1, `${t} ${up}: ${r.final.toFixed(2)} deg off at the end`);
    }
});

test('every fighter: a turn to the side, no overshoot', () => {
  for (const t of FIGHTERS) {
    const r = fly(t, 350, 0, 30, 8);
    assert.ok(r.over < 1, `${t}: ${r.over.toFixed(2)} deg past the aim`);
    assert.ok(r.final < 2.5, `${t}: ${r.final.toFixed(2)} deg off at the end`);
  }
});

test('slow: the nose stays on the aim, nothing adds lift, and the jet sinks', () => {
  for (const t of FIGHTERS.filter((x) => x !== 'MIG31')) {
    const r = fly(t, 150, 0, 0, 8);
    // (near the AoA limit the nose can sit a degree or two low; never above the aim)
    assert.ok(r.final < 2, `${t}: nose ${r.final.toFixed(2)} deg off the aim`);
    // (the old mouse aim pulled the nose up over the aim to hold the height)
    assert.ok(r.aboveLate < 1, `${t}: nose ${r.aboveLate.toFixed(2)} deg above the aim`);
    assert.ok(r.dAlt < -50, `${t}: only ${r.dAlt.toFixed(0)} m lost (should sink)`);
  }
});

test('the aim swept to the side and stopped: the nose follows and stops with it', () => {
  // 10 degrees a second for 3 s, then held
  const sweep = (t: number, a0: THREE.Vector3) => a0.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -Math.min(t, 3) * 10 * DEG);
  for (const t of ['F15EX', 'F16C', 'TYPHOON', 'SU35'] as AircraftType[]) {
    const r = fly(t, 350, 0, 0, 7, false, sweep);
    assert.ok(r.final < 2, `${t}: ${r.final.toFixed(2)} deg off after the sweep`);
  }
});

test('far less overshoot than the old mouse aim', () => {
  const now = fly('F15EX', 350, 20, 0, 8);
  const was = fly('F15EX', 350, 20, 0, 8, true);
  assert.ok(was.over > 5 && now.over < 1, `old ${was.over.toFixed(1)}, new ${now.over.toFixed(1)} deg past the aim`);
});
