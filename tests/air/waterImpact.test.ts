// Going into the Jade sea is a physical event (waterImpact.ts): the jet breaks the surface,
// slows hard and sinks, the view follows it under and fades to black, then comes back up above
// the water, and the crash is the ordinary crash all along (crashed, 'IMPACTED THE SEA').
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyMapData } from '../../src/world/islands';
import { SEA, buildSea, seaHeight } from '../../src/world/seaWaves';
import { FlightModel, neutralControls } from '../../src/aircraft/flightModel';
import { SPECS } from '../../src/aircraft/specs';
import { WaterImpact, WaterStage, WATER_SURFACE_AT, WATER_SURFACE_TIME } from '../../src/aircraft/waterImpact';
import { UNDERWATER, underwaterActive } from '../../src/render/underwaterPass';

const DT = 1 / 120;

/** fly `f` into the deep sea off the map's edge; returns the stages it went through, with the time each began (s after the crash) */
function intoTheSea(f: FlightModel, pitch: number, speed: number, y: number) {
  SEA.t = 0;
  SEA.impacts.length = 0;
  f.setAirborne(new THREE.Vector3(1e6, y, 1e6), 90, speed, pitch);
  for (let i = 0; i < 2400 && !f.crashed; i++) {
    f.step(DT, neutralControls());
    SEA.t += DT;
  }
  assert.ok(f.crashed, 'it hit the water');
  const stages: { s: WaterStage; t: number }[] = [];
  const fades: number[] = [];
  let deepest = 0;
  const w = f.water!;
  assert.ok(w, 'a water impact');
  for (let i = 0; i < 8 / DT; i++) {
    if (!stages.length || stages[stages.length - 1].s !== w.stage) stages.push({ s: w.stage, t: w.t });
    f.step(DT, neutralControls());
    SEA.t += DT;
    fades.push(w.fade);
    deepest = Math.max(deepest, seaHeight(f.pos.x, f.pos.z) - f.pos.y);
    // the crash is never undone
    assert.ok(f.crashed);
    assert.equal(f.crashCause, 'IMPACTED THE SEA');
  }
  if (stages[stages.length - 1].s !== w.stage) stages.push({ s: w.stage, t: w.t });
  return { w, stages, fades, deepest };
}

test('water impact: a dive into the Jade sea breaks the surface, sinks, fades to black and ends as the normal crash', () => {
  applyMapData('jade');
  buildSea(8, 60);
  const f = new FlightModel(SPECS.F15EX);
  const { w, stages, fades, deepest } = intoTheSea(f, -30, 200, 120);
  assert.deepEqual(
    stages.map((s) => s.s),
    ['impact', 'sinking', 'black', 'surfacing', 'done'],
  );
  // the water stops it: from 200 m/s to a slow sink within a couple of seconds, well under the surface
  assert.ok(w.speed > 150);
  assert.ok(deepest > 15, `went ${deepest.toFixed(1)} m down`);
  assert.ok(f.vel.length() < 8, `sinking at ${f.vel.length().toFixed(1)} m/s`);
  // the fade: clear at first, black between 1.5 and 2.7 s after the impact, back to clear above the water
  assert.ok(fades[Math.round(0.4 / DT)] < 0.05, 'clear as it goes in');
  const black = fades.findIndex((x) => x >= 1) * DT;
  assert.ok(black >= 1.5 && black <= 2.7, `black after ${black.toFixed(2)} s`);
  const back = stages.find((s) => s.s === 'surfacing')!.t;
  assert.ok(Math.abs(back - WATER_SURFACE_AT) < 0.02);
  assert.equal(w.fade, 0);
  assert.ok(stages.find((s) => s.s === 'done')!.t >= WATER_SURFACE_AT + WATER_SURFACE_TIME - 0.02);
  // the camera rode with it until the view came back up, the wreck is out of sight after
  assert.ok(!w.cameraFollows && !w.wreckVisible);
  // one plunge splash for the renderer
  assert.equal(w.splashes.length, 1);
  assert.equal(w.splashes[0].kind, 'plunge');
  // the screen pass: on while fading or under water, skipped otherwise
  assert.ok(underwaterActive(0, 0.5) && underwaterActive(3, 0) && !underwaterActive(0, 0));
  assert.equal(UNDERWATER.fade, 0);
});

test('water impact: a flat, fast arrival skips off the water once, then goes in', () => {
  applyMapData('jade');
  buildSea(4, 60);
  const f = new FlightModel(SPECS.F15EX);
  const { w, stages } = intoTheSea(f, -3, 120, 8);
  assert.equal(stages[0].s, 'skip');
  assert.ok(stages.some((s) => s.s === 'impact' || s.s === 'sinking'), stages.map((s) => s.s).join());
  assert.equal(stages[stages.length - 1].s, 'done');
  assert.equal(w.splashes.length, 2);
  assert.equal(w.splashes[0].kind, 'skim');
});

test('water impact: a slow ditching floats for a moment, then settles and sinks', () => {
  const pos = new THREE.Vector3(0, 0.3, 0), vel = new THREE.Vector3(35, -3, 0), q = new THREE.Quaternion();
  const wi = new WaterImpact(pos, vel, 19, 0);
  assert.equal(wi.stage, 'floating');
  const world = { surface: () => 0, floor: () => -200 };
  let floated = 0;
  for (let i = 0; i < 6 / DT; i++) {
    wi.step(DT, pos, vel, q, world);
    if (wi.stage === 'floating') floated += DT;
  }
  assert.ok(floated > 1 && floated < 2, `floated ${floated.toFixed(2)} s`);
  assert.ok(pos.y < -5, `sank to ${pos.y.toFixed(1)} m`);
  assert.equal(wi.stage, 'done');
});

test('water impact: it comes to rest on a shallow bottom', () => {
  const pos = new THREE.Vector3(0, 0, 0), vel = new THREE.Vector3(150, -120, 0), q = new THREE.Quaternion();
  const wi = new WaterImpact(pos, vel, 19, 0);
  const world = { surface: () => 0, floor: () => -12 };
  for (let i = 0; i < 6 / DT; i++) wi.step(DT, pos, vel, q, world);
  assert.ok(wi.resting);
  assert.ok(Math.abs(pos.y - -10.5) < 1e-6);
  assert.ok(Number.isFinite(q.x + q.y + q.z + q.w) && Math.abs(q.length() - 1) < 1e-6);
});

test('water impact: behind the results screen (the sim stopped) the view still comes back up, the wreck stays put', () => {
  const pos = new THREE.Vector3(0, 0, 0), vel = new THREE.Vector3(150, -120, 0), q = new THREE.Quaternion();
  const wi = new WaterImpact(pos, vel, 19, 0);
  const world = { surface: () => 0, floor: () => -300 };
  for (let i = 0; i < 2.8 / DT; i++) wi.step(DT, pos, vel, q, world);
  assert.equal(wi.stage, 'black');
  assert.equal(wi.fade, 1);
  const at = pos.clone();
  for (let i = 0; i < 120; i++) wi.advanceView(1 / 60);
  assert.equal(wi.stage, 'done');
  assert.equal(wi.fade, 0);
  assert.ok(pos.equals(at));
});
