// The dark spotting dots on other jets were taken out: the aircraft-labels setting is OFF or FULL, and a
// setting saved as 'dots' before (the old default) loads as OFF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { labelsSetting, defaultSettings } from '../../src/core/settings';

test('the labels setting is off by default', () => {
  assert.equal(defaultSettings().gameplay.labels, 'off');
});

test('a saved "dots" (or anything unknown) loads as off; full stays full', () => {
  assert.equal(labelsSetting('dots'), 'off');
  assert.equal(labelsSetting('off'), 'off');
  assert.equal(labelsSetting('full'), 'full');
  assert.equal(labelsSetting(undefined), 'off');
  assert.equal(labelsSetting(42), 'off');
});
