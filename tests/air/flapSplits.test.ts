// Where two flaps stand side by side, nothing of the fixed wing may be left between them: when they part it would stand out like a spike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { AircraftType } from '../../src/aircraft/specs';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

test('no jet leaves a sliver of wing between two flaps', async () => {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { Aircraft } = await import('../../src/aircraft/aircraft');
  // (type, how to build it, where the flap and the aileron meet)
  const jets: [AircraftType, (v: InstanceType<typeof AirframeVisual>) => void, number][] = [
    ['F15EX', (await import('../../src/aircraft/models/f15ex')).buildF15EX, 4.05],
    ['FA18EF', (await import('../../src/aircraft/models/fa18')).buildFA18, 4.3925],
    ['F22', (await import('../../src/aircraft/models/f22')).buildF22, 4.55],
    ['GRIPEN', (await import('../../src/aircraft/models/gripen')).buildGripen, 2.632],
    ['J20', (await import('../../src/aircraft/models/j20')).buildJ20, 4.325],
    ['MIG31', (await import('../../src/aircraft/models/mig31')).buildMig31, 4.33],
    ['SU35', (await import('../../src/aircraft/models/su35')).buildSu35, 4.34],
    ['SU57', (await import('../../src/aircraft/models/su57')).buildSu57, 5.14],
    ['TYPHOON', (await import('../../src/aircraft/models/typhoon')).buildTyphoon, 3.205],
    ['RAFALE', (await import('../../src/aircraft/models/rafale')).buildRafale, 2.727],
  ];
  for (const [type, build, X] of jets) {
    const v = new AirframeVisual(new Aircraft(type, 'blue', 'T'));
    build(v);
    v.root.updateMatrixWorld(true);
    const inv = v.body.matrixWorld.clone().invert(), flaps = new Set<THREE.Object3D>(v.surfaces.filter((s) => /flap|aileron/.test(s.kind)).map((s) => s.pivot));
    const near: { moving: boolean; p: THREE.Vector3 }[] = [];
    v.body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      let moving = false;
      for (let q: THREE.Object3D | null = mesh; q; q = q.parent) moving ||= flaps.has(q);
      const M = inv.clone().multiply(mesh.matrixWorld), a = mesh.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(M);
        if (Math.abs(Math.abs(p.x) - X) < 0.052) near.push({ moving, p });
      }
    });
    const rear = Math.max(...near.filter((n) => n.moving).map((n) => n.p.z)), at = near.filter((n) => n.moving && n.p.z > rear - 0.01).map((n) => n.p.y);
    assert.ok(at.length > 0, `${type}: the two meet there`);
    // (level with the flaps' rear edge: stores and tailplanes stand higher or lower)
    const left = near.filter((n) => !n.moving && n.p.z > rear - 0.3 && n.p.z < rear + 0.05 && n.p.y > Math.min(...at) - 0.03 && n.p.y < Math.max(...at) + 0.03);
    assert.equal(left.length, 0, `${type}: wing left between its flaps`);
  }
});
