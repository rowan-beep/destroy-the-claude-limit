// Santa's sleigh as an airframe (src/aircraft/models/santaSleigh.ts): built in Node, flown a few seconds through the
// visual's update (reindeer, Rudolph's nose, the pooled sparkle trail), then disposed. The whole rig is centred fore
// and aft on the aircraft's origin with the runners on y = 0, the eye sits in the seat, and nothing goes NaN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

test("Santa's sleigh: builds, animates, trails sparkles and disposes", async () => {
  const { AirframeVisual } = await import('../../src/aircraft/models/visual');
  const { buildSantaSleigh } = await import('../../src/aircraft/models/santaSleigh');
  const { FlightModel, neutralControls } = await import('../../src/aircraft/flightModel');
  const { SPECS } = await import('../../src/aircraft/specs');
  const fm = new FlightModel(SPECS.SLEIGH);
  fm.setAirborne(new THREE.Vector3(0, 3000, 0), 0, 0);
  const ac = { type: 'SLEIGH', spec: SPECS.SLEIGH, callsign: 'T', stations: [], team: 'blue', fm, alive: true, controls: neutralControls() };
  const v = new AirframeVisual(ac as never);
  buildSantaSleigh(v);
  assert.ok(v.magic && v.noCockpit);

  // (the meshes: the team's pooled particles park their spare points far below)
  const box = new THREE.Box3();
  v.body.updateMatrixWorld(true);
  v.body.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) box.expandByObject(o);
  });
  assert.ok(box.max.z - box.min.z > 15, `rig ${(box.max.z - box.min.z).toFixed(1)} m long: the sleigh and the whole team`);
  assert.ok(Math.abs(box.max.z + box.min.z) / 2 < 0.5, 'centred fore and aft');
  assert.ok(box.min.y > -0.6, `nothing far below the runners (${box.min.y.toFixed(2)})`);
  assert.ok(v.cockpitEye.y > 1 && v.cockpitEye.y < 4, 'the eye in the seat');
  assert.ok(v.cockpitEye.z > 0, 'the seat is behind the team');

  const scene = new THREE.Scene();
  scene.add(v.root);
  const c = { ...neutralControls(), throttle: 1.1 };
  for (let i = 0; i < 240; i++) {
    fm.step(1 / 60, c);
    v.updateLod(i < 120 ? 50 : 3000, Math.tan(0.6));
    v.update(1 / 60);
  }
  const pts = scene.getObjectByName('sleigh-sparkles') as THREE.Points;
  assert.ok(pts, 'the trail is in the scene');
  const pos = pts.geometry.attributes.position.array as Float32Array;
  let lit = 0;
  for (let i = 0; i < pos.length; i++) assert.ok(Number.isFinite(pos[i]));
  const col = pts.geometry.attributes.color.array as Float32Array;
  for (let i = 0; i < col.length; i += 3) if (col[i] + col[i + 1] + col[i + 2] > 0) lit++;
  assert.ok(lit > 20, `${lit} sparkles lit`);
  v.dispose();
  assert.equal(scene.getObjectByName('sleigh-sparkles'), undefined, 'the trail goes with it');
});
