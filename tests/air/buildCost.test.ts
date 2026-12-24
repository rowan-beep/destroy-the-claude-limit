// Building a jet must stay quick: it happens on the page's own thread, for the hangar, its portrait and each side in a
// flight. The F-15EX once took 13 s (some 900 rays, each tested against every triangle of the jet). Counted, not timed:
// the same on any machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

test('building any jet tests no more than three million ray / triangle pairs', async () => {
  const { createAirframe } = await import('../../src/aircraft/models');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  const { JET_TYPES } = await import('../../src/aircraft/specs');
  const real = THREE.Ray.prototype.intersectTriangle;
  let n = 0;
  THREE.Ray.prototype.intersectTriangle = function (...a) {
    n++;
    return real.apply(this, a);
  };
  try {
    for (const t of JET_TYPES) {
      n = 0;
      createAirframe(new Aircraft(t, 'blue', 'T'), false);
      assert.ok(n < 3e6, `${t}: ${n} ray / triangle tests`);
    }
  } finally {
    THREE.Ray.prototype.intersectTriangle = real;
  }
});
