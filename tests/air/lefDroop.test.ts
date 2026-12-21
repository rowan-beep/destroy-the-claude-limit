// Every jet's leading-edge flaps (and the Su-57's LEVCONs) droop: driven the way the flight model drives them (more
// angle of attack, flaps down, standing on the ground), their front edge goes down, never up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// a stand-in canvas: the models paint textures (decals) these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const JETS: [string, () => Promise<(v: never) => void>][] = [
  ['F22', async () => (await import('../../src/aircraft/models/f22')).buildF22 as never],
  ['FA18EF', async () => (await import('../../src/aircraft/models/fa18')).buildFA18 as never],
  ['GRIPEN', async () => (await import('../../src/aircraft/models/gripen')).buildGripen as never],
  ['J20', async () => (await import('../../src/aircraft/models/j20')).buildJ20 as never],
  ['MIG31', async () => (await import('../../src/aircraft/models/mig31')).buildMig31 as never],
  ['RAFALE', async () => (await import('../../src/aircraft/models/rafale')).buildRafale as never],
  ['SU35', async () => (await import('../../src/aircraft/models/su35')).buildSu35 as never],
  ['SU57', async () => (await import('../../src/aircraft/models/su57')).buildSu57 as never],
  ['TYPHOON', async () => (await import('../../src/aircraft/models/typhoon')).buildTyphoon as never],
];

for (const [type, load] of JETS) {
  test(`${type}: the leading-edge flaps droop`, async () => {
    const { AirframeVisual } = await import('../../src/aircraft/models/visual');
    const { SPECS } = await import('../../src/aircraft/specs');
    const spec = (SPECS as Record<string, unknown>)[type];
    const v = new AirframeVisual({ type, spec, callsign: 'T', stations: [], team: 'blue' } as never);
    (await load())(v as never);
    v.root.updateMatrixWorld(true);
    const lefs = v.surfaces.filter((s) => s.kind === 'lef');
    assert.ok(lefs.length >= 2, `${type}: ${lefs.length} leading-edge flaps`);
    for (const s of lefs) {
      // the flap's front edge, in its pivot's frame: its point furthest ahead
      let front: THREE.Vector3 | null = null;
      s.pivot.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const p = m.geometry.getAttribute('position'), q = new THREE.Vector3();
        for (let i = 0; i < p.count; i++) {
          q.fromBufferAttribute(p, i).applyMatrix4(m.matrix);
          if (!front || q.z < front.z) front = q.clone();
        }
      });
      assert.ok(front, `${type}: a leading-edge flap with no mesh`);
      // turned the way it is driven (a positive command), the front edge goes down
      const down = front!.clone().applyAxisAngle(s.axis, 0.3).y - front!.y;
      assert.ok(down < -0.01, `${type}: a leading-edge flap at x ${s.pivot.position.x.toFixed(2)} swings up (${(down * 100).toFixed(1)} cm)`);
    }
  });
}
