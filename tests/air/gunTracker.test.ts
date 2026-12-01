// The gun tracker (the HUD's lead circle) shows only for a locked target inside 2 NM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunTrackerShows, GUN_TRACKER_RANGE } from '../../src/weapons/gunnery';

test('the gun tracker range is 2 nautical miles', () => {
  assert.equal(GUN_TRACKER_RANGE, 2 * 1852);
});

test('the gun tracker shows only when locked and inside 2 NM', () => {
  for (const r of [30, 500, 1852, 3000, 3703]) {
    assert.equal(gunTrackerShows(r, true), true, `locked at ${r} m`);
    assert.equal(gunTrackerShows(r, false), false, `not locked at ${r} m`);
  }
  for (const r of [3704, 3705, 5000, 18520]) {
    assert.equal(gunTrackerShows(r, true), false, `locked at ${r} m`);
    assert.equal(gunTrackerShows(r, false), false, `not locked at ${r} m`);
  }
});
