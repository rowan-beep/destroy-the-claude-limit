// Every jet with leading-edge flaps (and the Su-57's LEVCONs) droops them: built the way the game builds it and
// driven by its own update(), the flaps' front edge goes down, never up. It runs over every jet in SPECS, so a new
// jet is covered without being added here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// a stand-in canvas: the models paint textures (decals) these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const { SPECS } = await import('../../src/aircraft/specs');
/** the jets with no leading-edge flaps */
const NONE = ['F15EX', 'SR71', 'X15', 'SLEIGH'];

for (const type of Object.keys(SPECS)) {
  test(`${type}: ${NONE.includes(type) ? 'has no leading-edge flaps' : 'the leading-edge flaps droop'}`, async () => {
    const { Aircraft } = await import('../../src/aircraft/aircraft');
    const { createAirframe } = await import('../../src/aircraft/models');
    const ac = new Aircraft(type as never, 'blue', 'T');
    const v = createAirframe(ac);
    const lefs = v.surfaces.filter((s) => s.kind === 'lef');
    if (NONE.includes(type)) return assert.equal(lefs.length, 0);
    assert.ok(lefs.length >= 2 && lefs.length % 2 === 0, `${lefs.length} leading-edge flaps`);
    // each flap's point furthest ahead, in its pivot's frame
    const fronts = lefs.map((s) => {
      const best = new THREE.Vector3(0, 0, Infinity), q = new THREE.Vector3();
      for (const o of s.pivot.children) {
        const p = (o as THREE.Mesh).geometry?.getAttribute('position');
        if (p) for (let i = 0; i < p.count; i++) if (q.fromBufferAttribute(p, i).applyMatrix4(o.matrix).z < best.z) best.copy(q);
      }
      assert.ok(best.z < 0, 'nothing ahead of the hinge');
      return best;
    });
    const drop = (i: number) => fronts[i].clone().applyQuaternion(lefs[i].pivot.quaternion).y - fronts[i].y;
    const settle = () => { for (let i = 0; i < 60; i++) v.update(0.05); };
    const at = (i: number) => `flap at x ${lefs[i].pivot.position.x.toFixed(2)}`;
    // parked with the gear down, as in the hangar
    ac.fm.gearPos = 1;
    settle();
    const parked = lefs.map((_, i) => drop(i));
    parked.forEach((d, i) => assert.ok(d < -0.01, `parked: ${at(i)} moved ${(d * 100).toFixed(1)} cm`));
    // flying slowly at a high angle of attack, gear up: down again
    ac.fm.gearPos = 0;
    ac.fm.onGround = false;
    ac.fm.alpha = (15 * Math.PI) / 180;
    settle();
    lefs.forEach((_, i) => assert.ok(drop(i) < parked[i], `in a hard turn: ${at(i)} moved ${(drop(i) * 100).toFixed(1)} cm`));
    // left and right alike
    for (const [i, s] of lefs.entries()) {
      const j = lefs.findIndex((o) => o !== s && Math.abs(o.pivot.position.x + s.pivot.position.x) < 1e-3 && Math.abs(o.pivot.position.z - s.pivot.position.z) < 1e-3);
      assert.ok(j >= 0 && Math.abs(drop(i) - drop(j)) < 1e-3, `${at(i)}: the other side moves differently`);
    }
  });
}
