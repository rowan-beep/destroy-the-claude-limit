// How the cannons' tracer rounds are drawn (src/render/tracers.ts): a round glowing point with a short tail, never a square-ended strip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { tracerBurn, tracerMaterial, tracerTail, tracerView, TRACER_FADE, TRACER_GLOW, TRACER_TAIL } from '../../src/render/tracers';
import { AIRCRAFT_TYPES, SPECS } from '../../src/aircraft/specs';

test('the tail never reaches back past the muzzle, on any jet at any speed', () => {
  for (const t of AIRCRAFT_TYPES) {
    const port = SPECS[t].gun.muzzleVelocity;
    if (!port) continue;
    for (const jet of [0, 150, 400, 700]) for (const age of [0, 0.004, 0.01, 0.05, 2]) {
      const speed = port + jet, back = tracerTail(age, port, speed) * speed;
      assert.ok(back <= port * age + 1e-9, `${t}: ${back} m of tail, ${port * age} m from the muzzle`);
      assert.ok(back <= TRACER_TAIL * speed + 1e-9);
    }
  }
  assert.equal(tracerTail(-1, 1000, 1000), 0);
  assert.equal(tracerTail(1, 0, 0), 0);
});

test('a tracer burns out instead of blinking off', () => {
  assert.equal(tracerBurn(8), 1);
  assert.equal(tracerBurn(0), 0);
  assert.equal(tracerBurn(-1), 0);
  assert.ok(Math.abs(tracerBurn(TRACER_FADE / 2) - 0.5) < 1e-9);
});

test('a tracer is a glow about the size of a real one, drawn to the size of the picture it goes into', () => {
  assert.ok(TRACER_GLOW < 0.25, 'the old strip was 0.44 m wide');
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 2), tracerMaterial());
  tracerView.call(m, { getCurrentViewport: (v: THREE.Vector4) => v.set(0, 0, 1234, 567) } as never);
  assert.deepEqual(m.material.uniforms.view.value.toArray(), [1234, 567]);
  assert.equal(m.material.depthWrite, false);
});
