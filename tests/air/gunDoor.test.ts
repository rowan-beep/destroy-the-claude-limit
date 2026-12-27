// The doors over the guns of the F-35A and the F-22: shut until the trigger is pulled, open before the first round leaves, shut again
// after the burst; the jets without one fire at once, as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Aircraft } from '../../src/aircraft/aircraft';
import { AIRCRAFT_TYPES, SPECS, GUN_DOOR_CLOSE_S, type AircraftType } from '../../src/aircraft/specs';
import { createAirframe } from '../../src/aircraft/models';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const DT = 1 / 120;
/** a jet in the air with its gun picked, and a stand-in for the world it shoots into */
function shooter(type: AircraftType) {
  const ac = new Aircraft(type, 'blue', 'T');
  ac.fm.onGround = false;
  ac.selectedWeapon = 'GUN';
  let rounds = 0, soonest = 1;
  const sim = { time: 0, events: { emit() {} }, bullets: { spawn: () => { rounds++; soonest = Math.min(soonest, ac.gunDoor); } } };
  const run = (s: number, trigger: boolean) => {
    ac.trigger = trigger;
    for (let i = 0; i < Math.round(s / DT); i++) (ac as never as { updateGun(dt: number, sim: unknown): void }).updateGun(DT, sim);
  };
  return { ac, run, get rounds() { return rounds; }, get soonest() { return soonest; } };
}

test('only the F-35A and the F-22 have a door over the gun', () => {
  assert.deepEqual(AIRCRAFT_TYPES.filter((t) => SPECS[t].gun.doorS).sort(), ['F22', 'F35A']);
});

for (const type of ['F35A', 'F22'] as const) {
  test(`${type}: the door is open before the first round, and shuts after the burst`, () => {
    const j = shooter(type), S = SPECS[type].gun.doorS!;
    j.run(1, false);
    assert.equal(j.ac.gunDoor, 0);
    j.run(S * 0.8, true);
    assert.ok(j.ac.gunDoor > 0.5 && j.ac.gunDoor < 1);
    assert.equal(j.rounds, 0);
    assert.equal(j.ac.gunFiring, false);
    j.run(1, true);
    assert.ok(j.rounds > 20);
    assert.equal(j.soonest, 1, 'a round left through a door not yet open');
    // still open for a second burst: it fires at once
    j.run(0.3, false);
    assert.equal(j.ac.gunDoor, 1);
    j.run(DT, true);
    assert.equal(j.ac.gunFiring, true);
    const n = j.rounds;
    j.run(0.6 + GUN_DOOR_CLOSE_S + 0.1, false);
    assert.equal(j.ac.gunDoor, 0);
    assert.ok(j.rounds - n <= 1);
  });

  test(`${type}: a quick tap of the trigger still fires`, () => {
    const j = shooter(type);
    j.run(0.12, true);
    j.run(2, false);
    assert.ok(j.rounds >= 1 && j.rounds < 14, `${j.rounds} rounds`);
    assert.equal(j.soonest, 1);
    assert.equal(j.ac.gunDoor, 0);
  });

  test(`${type}: shut it lies in the skin; open it stands up inboard of the gun, and the barrels show`, () => {
    const ac = new Aircraft(type, 'blue', 'T'), v = createAirframe(ac), s = Math.sign(SPECS[type].gun.port[0]);
    const d = v.bayDoors.filter((b) => b.bay === 'gun'), wells = v.bayCavities.filter((c) => c.bay === 'gun');
    assert.equal(d.length, 1);
    assert.equal(wells.length, 3);
    const box = () => { v.root.updateMatrixWorld(true); return new THREE.Box3().setFromObject(d[0].pivot, true); };
    const shut = box();
    d[0].pivot.quaternion.setFromAxisAngle(d[0].axis, (d[0].maxDeg * Math.PI) / 180);
    const open = box(), port = SPECS[type].gun.port;
    assert.ok(open.max.y > shut.max.y + 0.12, 'it stands up');
    assert.ok(open.max.x - open.min.x < shut.max.x - shut.min.x, 'on its edge');
    assert.ok(s > 0 ? open.min.x < shut.min.x + 0.02 : open.max.x > shut.max.x - 0.02, 'about its inboard edge');
    for (const x of [-0.06, 0, 0.06]) for (const y of [0, 0.06]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(port[0] + x, port[1] + y, port[2]), new THREE.Vector3(0, 0, -1));
      assert.equal(ray.intersectObject(d[0].pivot, true).length, 0, 'clear of the line of fire');
    }
    assert.ok(port[2] > shut.min.z && port[2] < shut.max.z, 'the gun is under it');
  });
}

test('a jet without a door fires at once', () => {
  const j = shooter('F16C');
  j.run(DT, true);
  assert.equal(j.ac.gunFiring, true);
});
