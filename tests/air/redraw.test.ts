// How often the cockpit displays are redrawn (src/avionics/redraw.ts): the attitude displays 60 times a second, the big
// screens and the flying needles 20 to 30, and the layouts' own rates on a slow computer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AIRCRAFT_TYPES } from '../../src/aircraft/specs';
import { COCKPIT_LAYOUTS } from '../../src/aircraft/models/cockpitLayouts';
import { ATTITUDE_HZ, FrameWatch, MAP_HZ, MOVING_HZ, RedrawTimer, plainHz, smoothHz } from '../../src/avionics/redraw';

/** redraws in ten seconds at `fps`, the frames uneven by `jitter` of their length */
function count(hz: number, fps: number, jitter = 0): number {
  const t = new RedrawTimer(0.03);
  let n = 0, at = 0, i = 0;
  while (at < 10) {
    const dt = (1 + (i++ % 2 ? jitter : -jitter)) / fps;
    at += dt;
    if (t.due(dt, hz)) n++;
  }
  return n / 10;
}

test('a display gets the rate asked for, or every frame when there are fewer frames than that', () => {
  for (const fps of [30, 48, 60, 75, 120, 144, 240])
    for (const hz of [4, 8, 20, 30, 60])
      for (const jitter of [0, 0.1, 0.3]) {
        const got = count(hz, fps, jitter), want = Math.min(hz, fps);
        assert.ok(Math.abs(got - want) <= want * 0.03 + 0.2, `${hz} Hz at ${fps} fps (jitter ${jitter}): ${got}`);
      }
});

test('after a button press it is redrawn on the next frame, and a pause leaves no burst behind', () => {
  const t = new RedrawTimer(0.5);
  assert.ok(!t.due(1 / 60, 4));
  t.soon();
  assert.ok(t.due(1 / 60, 4));
  assert.ok(!t.due(1 / 60, 4));
  t.due(5, 4);
  let n = 0;
  for (let i = 0; i < 30; i++) if (t.due(1 / 60, 4)) n++;
  assert.ok(n <= 3, `${n} redraws in the half second after a 5 s stop`);
});

test('every jet: the attitude displays at 60, the big screens at 20 or more, none slower than its layout says', () => {
  for (const type of AIRCRAFT_TYPES) {
    let attitude = 0;
    for (const { def } of COCKPIT_LAYOUTS[type].displays) {
      for (const map of [false, true]) assert.ok(smoothHz(def, map) >= plainHz(def), `${type} ${def.id}`);
      if (def.kind === 'standby' || def.gauge === 'adi') (attitude++, assert.equal(smoothHz(def), ATTITUDE_HZ, `${type} ${def.id}`));
      if (def.kind === 'mfd' || def.kind === 'lad') (assert.equal(smoothHz(def), MOVING_HZ), assert.equal(smoothHz(def, true), MAP_HZ));
      // what does not move with the jet costs what it did
      if (def.kind === 'ufc' || def.kind === 'dwp' || /^(fuel|clock|rpm|egt)/.test(def.gauge ?? '')) assert.equal(smoothHz(def), plainHz(def), `${type} ${def.id}`);
    }
    assert.ok(attitude > 0, `${type} has an attitude display`);
  }
});

test('a slow computer keeps the old rates; a hitch or a pause does not count', () => {
  const w = new FrameWatch();
  const run = (fps: number, s: number) => {
    for (let i = 0; i < fps * s; i++) w.step(1 / fps);
    return w.fast;
  };
  assert.ok(run(60, 5));
  w.step(8);
  w.step(0);
  assert.ok(run(60, 1), 'one hitch');
  assert.ok(!run(30, 6), '30 fps');
  assert.ok(!run(45, 10), 'between the two: as it was');
  assert.ok(run(60, 5), 'fast again');
  assert.ok(run(45, 10), 'between the two: as it was');
});
