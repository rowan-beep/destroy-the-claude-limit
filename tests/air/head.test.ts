// The pilot's head in the cockpit view (src/render/head.ts): it lags the jet's rolls and pitches, then settles with the
// horizon a little more level than the jet. The roll lag had the wrong sign: the head ran ahead of the jet as a roll
// began, and as it stopped was thrown 3 to 4 degrees past where it settles. Flown in the real flight model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Aircraft } from '../../src/aircraft/aircraft';
import { HeadModel } from '../../src/render/head';
import { DEG, PHYSICS_DT } from '../../src/core/constants';
import type { AircraftType } from '../../src/aircraft/specs';

const FIGHTERS: AircraftType[] = ['F15EX', 'FA18EF', 'F16C', 'TYPHOON', 'SU35', 'RAFALE', 'F22', 'MIG31', 'SU57', 'GRIPEN', 'J20'];

interface Sample { t: number; bank: number; pRate: number; roll: number; pitch: number }

/** one second level, then the stick over (or back) for `hold` s and centred, drawn at `hz` frames a second */
function fly(type: AircraftType, hz: number, stick: { roll?: number; pitch?: number }, hold = 0.4, strength = 1, freeLook = false): Sample[] {
  const a = new Aircraft(type, 'blue' as never, 'T');
  a.fm.setAirborne(new THREE.Vector3(0, 5000, 0), 0, 230, 0);
  a.controls.throttle = 0.85;
  const head = new HeadModel();
  head.strength = strength;
  const out: Sample[] = [];
  let acc = 0;
  for (let f = 0; f < 4 * hz; f++) {
    const t = f / hz - 1;
    const on = t >= 0 && t < hold;
    a.controls.roll = on ? stick.roll ?? 0 : 0;
    a.controls.pitch = on ? stick.pitch ?? 0 : 0;
    for (acc += 1 / hz; acc >= PHYSICS_DT; acc -= PHYSICS_DT) a.fm.step(PHYSICS_DT, a.controls);
    const p = head.update(1 / hz, a.fm, freeLook, false);
    out.push({ t, bank: a.fm.bank, pRate: a.fm.pRate, roll: p.roll / DEG, pitch: p.pitch / DEG });
  }
  return out;
}

test('a roll leaves the head behind: rolling right, the head turns left against the jet, and the other way round', () => {
  for (const type of FIGHTERS)
    for (const side of [1, -1]) {
      // (looking round, so only the lag is there, not the levelling)
      const s = fly(type, 120, { roll: side }, 0.4, 1, true).filter((x) => x.t > 0.1 && x.t < 0.35);
      assert.ok(s.every((x) => x.pRate * side > 0), `${type}: rolls the way the stick goes`);
      assert.ok(s.every((x) => x.roll * side > 0), `${type} ${side > 0 ? 'right' : 'left'}: the head runs ahead of the roll`);
      assert.ok(Math.max(...s.map((x) => Math.abs(x.roll))) > 0.5, `${type}: the lag can be felt`);
    }
});

test('stopping a roll: the head settles levelling the horizon, without being thrown past it', () => {
  for (const type of FIGHTERS)
    for (const hz of [60, 144, 240])
      for (const side of [1, -1]) {
        const s = fly(type, hz, { roll: side });
        const end = s[s.length - 1];
        // rolled right, the head leans left against it (a more level horizon), up to 9 degrees
        assert.ok(end.roll * side > 4 && end.roll * side < 9.5, `${type} ${hz}: settles at ${end.roll.toFixed(1)}`);
        const peak = Math.max(...s.map((x) => x.roll * side));
        // (the most the levelling asked for on the way: 0.16 rad of the sine of the bank, at most 9 degrees; a quick
        // roller passes 90 degrees of bank and settles a little lower)
        const asked = Math.max(...s.map((x) => Math.min(9, (Math.sin(x.bank * side * DEG) * 0.16) / DEG)));
        assert.ok(peak < asked + 1, `${type} ${hz} fps: ${peak.toFixed(1)}, asked for ${asked.toFixed(1)}`);
        // never the wrong way
        assert.ok(Math.min(...s.map((x) => x.roll * side)) > -0.3, `${type} ${hz} fps: leaned into the roll`);
      }
});

test('the pitch lag is as it was: pulling, the head is left behind (down) at first', () => {
  const s = fly('F15EX', 120, { pitch: 1 }).filter((x) => x.t > 0.05 && x.t < 0.25);
  assert.ok(Math.min(...s.map((x) => x.pitch)) < -0.1);
});

test('HEAD MOVEMENT off: the head stays put', () => {
  for (const x of fly('F15EX', 120, { roll: 1 }, 0.4, 0)) assert.ok(x.roll === 0 && x.pitch === 0);
});
