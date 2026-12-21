// Building a jet must stay quick: it happens on the page's own thread, for the hangar, its portrait and each side in a
// flight. The F-15EX once took 13 s (some 900 rays, each tested against every triangle of the jet). Counted, not timed:
// the same on any machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlanProbe } from '../../src/aircraft/models/f15exBays';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

test('building any jet tests no more than a million ray / triangle pairs', async () => {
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
      assert.ok(n < 1e6, `${t}: ${n} ray / triangle tests`);
    }
  } finally {
    THREE.Ray.prototype.intersectTriangle = real;
  }
});

test('the fast vertical rays hit just what three.js hits', () => {
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(0.8, 0.3, 90, 12), mat);
  // (one that a morph target moves, as the F-15EX's intakes)
  const g = new THREE.SphereGeometry(0.7, 24, 16);
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.4), 3)];
  const ball = new THREE.Mesh(g, mat);
  ball.morphTargetInfluences = [0.5];
  const meshes = [knot, ball], probe = new PlanProbe(meshes, -1.5, 1.5, -1.5, 1.5);
  const ray = new THREE.Raycaster();
  let hits = 0;
  const check = () => {
    for (let i = 0; i < 400; i++) {
      const x = Math.sin(i * 12.9) * 1.45, z = Math.sin(i * 78.2) * 1.45;
      ray.set(new THREE.Vector3(x, -3, z), new THREE.Vector3(0, 1, 0));
      const want = ray.intersectObjects(meshes, false).map((h) => h.distance);
      assert.deepEqual(probe.hits(ray, x, z).map((h) => h.distance), want);
      hits += want.length;
    }
  };
  check();
  // and after a mesh has changed
  knot.geometry.translate(0.2, 0, 0.1);
  knot.geometry.computeBoundingSphere();
  probe.changed(knot);
  check();
  assert.ok(hits > 500, `${hits} hits`);
});
