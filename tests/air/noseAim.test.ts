// Mouse aim (src/ai/noseAim.ts): the jet's nose goes to where the mouse points and stops there -- no overshoot,
// no rocking -- and nothing holds the height: slow, the nose stays on the aim and the jet sinks. Flown in the real
// flight model (FlightModel.step at the physics rate, the stick set 60 times a second as the game does).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Aircraft } from '../../src/aircraft/aircraft';
import { PHYSICS_DT } from '../../src/core/constants';
import { noseAim, noseError, stoppableRate, wobbleStep, stabilityHelp, WOBBLE_SLOW } from '../../src/ai/noseAim';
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

/** a jet banked `bankDeg` right (negative: left), flying straight */
function banked(type: AircraftType, kts: number, bankDeg: number): Aircraft {
  const a = new Aircraft(type, 'blue' as never, 'T');
  a.fm.setAirborne(new THREE.Vector3(0, 5000, 0), 0, kts * 0.5144, 0);
  a.controls.throttle = 0.85;
  a.fm.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, -1), bankDeg * DEG));
  a.fm.updateAxes();
  return a;
}

test('banked one way, the mouse the other way: it rolls all the way over and turns to the mouse', () => {
  for (const t of ['F15EX', 'F16C', 'TYPHOON', 'SU35', 'GRIPEN'] as AircraftType[])
    for (const side of [1, -1]) {
      const a = banked(t, 350, 45 * side);
      const aim = aimFrom(new THREE.Vector3(a.fm.fwd.x, 0, a.fm.fwd.z).normalize(), 0, -30 * side);
      const steps = Math.round(1 / 60 / PHYSICS_DT);
      let crossedAt = -1, final = 0;
      for (let f = 0; f < 6 * 60; f++) {
        noseAim(a, aim, { gOverride: false });
        for (let k = 0; k < steps; k++) a.fm.step(PHYSICS_DT, a.controls);
        if (crossedAt < 0 && a.fm.bank * side < -20) crossedAt = f / 60;
        final = Math.acos(Math.min(1, a.fm.fwd.dot(aim))) / DEG;
      }
      assert.ok(crossedAt >= 0 && crossedAt < 2, `${t} ${side}: banked the other way only at ${crossedAt.toFixed(2)} s`);
      assert.ok(final < 3, `${t} ${side}: ${final.toFixed(2)} deg off after 6 s`);
    }
});

test('the wobble: a swing one way and back raises it, a steady roll does not, and it fades', () => {
  const w = { sign: 0, level: 0 };
  for (let i = 0; i < 60; i++) wobbleStep(w, 30, 1 / 60);
  assert.equal(w.level, 0, 'a steady roll is not a wobble');
  for (let i = 0; i < 4; i++) for (let k = 0; k < 30; k++) wobbleStep(w, i % 2 ? 25 : -25, 1 / 60);
  assert.ok(w.level > 0.6, `level ${w.level.toFixed(2)} after four swings`);
  const was = w.level;
  for (let i = 0; i < 300; i++) wobbleStep(w, 0, 1 / 60);
  assert.ok(w.level < was * 0.3, 'it fades');
});

test('the stability help is only for slow jets', () => {
  assert.equal(stabilityHelp(1, WOBBLE_SLOW[1] + 1), 0);
  assert.equal(stabilityHelp(1, 400), 0);
  assert.equal(stabilityHelp(0, 100), 0);
  assert.equal(stabilityHelp(1, WOBBLE_SLOW[0] - 1), 1);
});

test('slow turns: the wobble is damped (little roll rocking once the turn is made)', () => {
  for (const t of ['F15EX', 'F16C', 'FA18EF', 'SU35', 'TYPHOON'] as AircraftType[]) {
    const a = new Aircraft(t, 'blue' as never, 'T');
    a.fm.setAirborne(new THREE.Vector3(0, 5000, 0), 0, 160 * 0.5144, 0);
    a.controls.throttle = 0.85;
    const aim = aimFrom(a.fm.fwd, 5, 25);
    const steps = Math.round(1 / 60 / PHYSICS_DT);
    let sum = 0, n = 0;
    for (let f = 0; f < 10 * 60; f++) {
      noseAim(a, aim, { gOverride: false });
      for (let k = 0; k < steps; k++) a.fm.step(PHYSICS_DT, a.controls);
      if (f >= 5 * 60) (sum += a.fm.rollRate ** 2), n++;
    }
    const rms = Math.sqrt(sum / n);
    // (without the help: 20 to 26 deg/s here)
    assert.ok(rms < 12, `${t}: roll rocking ${rms.toFixed(1)} deg/s from 5 s on`);
  }
});

/** the direction `v` laid level */
const flat = (v: THREE.Vector3) => new THREE.Vector3(v.x, 0, v.z).normalize();

/** a jet trimmed in level flight: flown 4 s with the aim kept on the level path, raised by the AoA */
function trimmed(type: AircraftType, kts: number): Aircraft {
  const a = new Aircraft(type, 'blue' as never, 'T');
  a.fm.setAirborne(new THREE.Vector3(0, 5000, 0), 0, kts * 0.5144, 0);
  a.controls.throttle = 0.85;
  const steps = Math.round(1 / 60 / PHYSICS_DT);
  for (let f = 0; f < 4 * 60; f++) {
    noseAim(a, aimFrom(flat(a.fm.vel), a.fm.alpha / DEG, 0), { gOverride: false, dt: 1 / 60 });
    for (let k = 0; k < steps; k++) a.fm.step(PHYSICS_DT, a.controls);
  }
  return a;
}

test('the further the aim above the nose, the harder the pull (never less: the AoA asked stops at the limit)', () => {
  for (const t of FIGHTERS)
    for (const kts of [200, 350, 500]) {
      // (a jet already flying: before its first step the flight model has no airspeed pressure to make G with)
      const a = trimmed(t, kts);
      let last = -Infinity;
      for (const up of [10, 20, 35, 50, 70, 90]) {
        noseAim(a, aimFrom(a.fm.fwd, up, 0), { gOverride: false, dt: 1 / 60 });
        // (before: an aim 50 to 90 degrees up asked an AoA past the stall, where the lift curve falls: less pull)
        assert.ok(a.controls.pitch >= last - 1e-9, `${t} ${kts} kt: ${up} deg up pulls ${a.controls.pitch.toFixed(2)}, less than ${last.toFixed(2)}`);
        last = a.controls.pitch;
      }
    }
});

test('fast, a 90 degree turn ends without rocking: the roll settles as the nose arrives', () => {
  for (const t of ['F16C', 'F15EX', 'SU35', 'GRIPEN', 'FA18EF', 'TYPHOON'] as AircraftType[]) {
    const a = trimmed(t, 450);
    const aim = aimFrom(flat(a.fm.fwd), Math.asin(a.fm.fwd.y) / DEG, 90);
    const steps = Math.round(1 / 60 / PHYSICS_DT);
    let sum = 0, n = 0, final = 0;
    for (let f = 0; f < 14 * 60; f++) {
      noseAim(a, aim, { gOverride: false, dt: 1 / 60 });
      for (let k = 0; k < steps; k++) a.fm.step(PHYSICS_DT, a.controls);
      if (f >= 7 * 60) (sum += a.fm.rollRate ** 2), n++;
      final = Math.acos(Math.min(1, a.fm.fwd.dot(aim))) / DEG;
    }
    const rms = Math.sqrt(sum / n);
    // (before: 20 to 33 deg/s, the bank swinging back and forth after the nose arrived)
    assert.ok(rms < 15, `${t}: roll rocking ${rms.toFixed(1)} deg/s after 7 s`);
    assert.ok(final < 2, `${t}: ${final.toFixed(1)} deg off after 14 s`);
  }
});

test('slow, a small correction to the side: the nose does not swing past and back', () => {
  for (const t of ['F16C', 'F15EX', 'SU35', 'GRIPEN', 'FA18EF', 'TYPHOON'] as AircraftType[]) {
    const a = trimmed(t, 150);
    const aim = aimFrom(flat(a.fm.fwd), Math.asin(a.fm.fwd.y) / DEG, 5);
    const side = new THREE.Vector3().crossVectors(aim, new THREE.Vector3(0, 1, 0)).normalize();
    const steps = Math.round(1 / 60 / PHYSICS_DT);
    let past = 0;
    for (let f = 0; f < 8 * 60; f++) {
      noseAim(a, aim, { gOverride: false, dt: 1 / 60 });
      for (let k = 0; k < steps; k++) a.fm.step(PHYSICS_DT, a.controls);
      // how far the nose has gone past the aim, sideways (world)
      past = Math.max(past, Math.asin(clampN(a.fm.fwd.dot(side))) / DEG);
    }
    // (before: 6 to 8.6 degrees past at 150 kt, then back; now 1 to 3)
    assert.ok(past < 3.5, `${t}: the nose swung ${past.toFixed(1)} deg past the aim`);
  }
});

const clampN = (x: number) => Math.max(-1, Math.min(1, x));

test('once the nose reaches the mouse it stays: no hunting side to side', () => {
  let total = 0;
  for (const t of ['F16C', 'F15EX', 'SU35', 'GRIPEN', 'FA18EF', 'TYPHOON'] as AircraftType[])
    for (const kts of [300, 200, 150])
      for (const right of [5, -30]) {
        const a = trimmed(t, kts);
        const aim = aimFrom(flat(a.fm.fwd), Math.asin(a.fm.fwd.y) / DEG, right);
        const steps = Math.round(1 / 60 / PHYSICS_DT);
        let arrived = false, last = 0, flips = 0;
        for (let f = 0; f < 10 * 60; f++) {
          noseAim(a, aim, { gOverride: false, dt: 1 / 60 });
          for (let k = 0; k < steps; k++) a.fm.step(PHYSICS_DT, a.controls);
          const e = noseError(a.fm.fwd, a.fm.up, a.fm.right, aim);
          if (e.total < 2 * DEG) arrived = true;
          // after arriving: each time the nose goes from one side of the mouse to the other (past 0.3 degrees)
          if (arrived) {
            const sg = Math.abs(e.yaw) > 0.3 * DEG ? Math.sign(e.yaw) : 0;
            if (sg && last && sg !== last) flips++;
            if (sg) last = sg;
          }
        }
        assert.ok(flips <= 1, `${t} ${kts} kt, ${right} deg: the nose went side to side ${flips} times after arriving`);
        total += flips;
      }
  // (before: 22 over these 36 flights, twice in every slow 5 degree nudge; now 0)
  assert.ok(total <= 3, `the nose went side to side ${total} times in all`);
});
