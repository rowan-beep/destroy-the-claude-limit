// Santa's sleigh: an unarmed free-flight ship with a magical flight model (hover, vertical
// takeoff, capped acceleration to 250 m/s cruise and 1,200 m/s boost, landing on its runners),
// and its warp: a cinematic jump that never leaves the map or goes under the ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FlightModel, neutralControls } from '../../src/aircraft/flightModel';
import { SPECS, COMBAT_TYPES, jetAllowedIn, SLEIGH_CRUISE, SLEIGH_BOOST } from '../../src/aircraft/specs';
import { groundSurface } from '../../src/world/ground';
import { sleighReadout } from '../../src/ui/hud/sleighHud';
import { DEFAULT_BINDINGS } from '../../src/core/input';
import { SleighWarp, warpDestination, WarpWorld, WARP_COOLDOWN, WARP_MARGIN, WARP_SAFE_AGL } from '../../src/aircraft/sleighWarp';

const DT = 1 / 60;

function fm(): FlightModel {
  return new FlightModel(SPECS.SLEIGH);
}
function run(f: FlightModel, secs: number, c = neutralControls()): void {
  for (let i = 0; i < secs / DT; i++) {
    f.step(DT, c);
    assert.ok(Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.vel.x + f.vel.y + f.vel.z), 'no NaN');
  }
}
function ctl(throttle: number, extra: Partial<ReturnType<typeof neutralControls>> = {}) {
  return { ...neutralControls(), throttle, ...extra };
}

test('spec: unarmed, free flight only, magical speeds', () => {
  const s = SPECS.SLEIGH;
  assert.equal(s.gun.rounds, 0);
  assert.equal(s.maxAAM, 0);
  assert.equal(s.stations.length, 0);
  assert.ok(!COMBAT_TYPES.includes('SLEIGH'));
  assert.ok(jetAllowedIn('SLEIGH', 'free'));
  for (const m of ['dogfight', 'strike', 'recon', 'spotter', 'ranked']) assert.ok(!jetAllowedIn('SLEIGH', m));
  assert.equal(SLEIGH_CRUISE, 250);
  assert.equal(SLEIGH_BOOST, 1200);
});

test('hovers stably with the throttle closed', () => {
  const f = fm();
  f.setAirborne(new THREE.Vector3(0, 2000, 0), 90, 0);
  run(f, 20, ctl(0));
  assert.ok(Math.abs(f.pos.y - 2000) < 5, `held ${f.pos.y.toFixed(1)}`);
  assert.ok(f.vel.length() < 1);
  assert.equal(f.magicMode, 'HOVER');
  assert.ok(!f.crashed);
});

test('takes off vertically from the ground', () => {
  const f = fm();
  f.setOnGround(new THREE.Vector3(0, 0, 0), 0);
  const g0 = f.pos.y;
  run(f, 6, ctl(0, { pitch: 1 }));
  assert.ok(f.pos.y > g0 + 60, `climbed to ${(f.pos.y - g0).toFixed(1)} m`);
  assert.ok(f.gs < 2, 'straight up');
  assert.ok(!f.onGround && !f.crashed);
});

test('accelerates to 250 m/s cruise and boosts no faster than 1,200 m/s', () => {
  const f = fm();
  f.setAirborne(new THREE.Vector3(0, 6000, 0), 0, 0);
  run(f, 15, ctl(1));
  assert.ok(Math.abs(f.tas - 250) < 3, `cruise ${f.tas.toFixed(1)}`);
  assert.equal(f.magicMode, 'FLIGHT');
  // capped acceleration: not instant
  let prev = f.tas;
  let maxA = 0;
  for (let i = 0; i < 30 / DT; i++) {
    f.step(DT, ctl(1.1));
    maxA = Math.max(maxA, (f.tas - prev) / DT);
    prev = f.tas;
    assert.ok(f.tas <= SLEIGH_BOOST + 1e-6);
  }
  assert.ok(f.tas > 1150, `boost ${f.tas.toFixed(1)}`);
  assert.ok(maxA <= 121, `accel ${maxA.toFixed(1)}`);
  assert.ok(f.magicBoost > 0.9);
});

test('brakes to a hover, lands and the ground stops it', () => {
  const f = fm();
  const gh = groundSurface(0, 0).h;
  f.setAirborne(new THREE.Vector3(0, gh + 200, 0), 0, 0);
  run(f, 10, ctl(1));
  run(f, 12, ctl(0, { speedbrake: true }));
  assert.ok(f.tas < 1, 'braked');
  run(f, 20, ctl(0, { pitch: -0.6 }));
  assert.ok(f.onGround && !f.crashed, `on ground ${f.onGround} crashed ${f.crashed} ${f.crashCause}`);
  assert.ok(Math.abs(f.agl) < 0.01);
  run(f, 3, ctl(0));
  assert.ok(f.gs < 0.5);
});

test('flown into the ground fast, it crashes', () => {
  const f = fm();
  const gh = groundSurface(0, 0).h;
  f.setAirborne(new THREE.Vector3(0, gh + 300, 0), 0, 250, -30);
  run(f, 10, ctl(1));
  assert.ok(f.crashed);
});

// ---------------------------------------------------------------------------
// warp
// ---------------------------------------------------------------------------
const bumpy: WarpWorld = { mapHalf: 50000, heightAt: (x, z) => 800 + 700 * Math.sin(x / 3000) * Math.cos(z / 2000) };

test('warp destination: always inside the bounds with a margin and above the terrain', () => {
  for (let i = 0; i < 500; i++) {
    const p = { x: (Math.random() * 2 - 1) * 47000, y: 500 + Math.random() * 5000, z: (Math.random() * 2 - 1) * 47000 };
    const d = warpDestination(p, Math.random() * 360, bumpy);
    if (!d) continue;
    assert.ok(Math.abs(d.x) <= bumpy.mapHalf - WARP_MARGIN && Math.abs(d.z) <= bumpy.mapHalf - WARP_MARGIN);
    assert.ok(d.y >= bumpy.heightAt(d.x, d.z) + WARP_SAFE_AGL - 1e-6);
  }
  // at the edge heading out there is nowhere to go
  assert.equal(warpDestination({ x: 0, y: 3000, z: -47900 }, 0, bumpy), null);
});

function fullWarp(w: SleighWarp, world: WarpWorld): { x: number; y: number; z: number } | null {
  let last = null;
  for (let i = 0; i < 20 / DT; i++) {
    const p = w.update(DT, world);
    if (p) {
      assert.ok(p.y >= world.heightAt(p.x, p.z), 'never under the ground');
      last = p;
    }
  }
  return last;
}

test('warp: charges, moves 6-12 km ahead, exits and cools down', () => {
  const w = new SleighWarp();
  assert.ok(w.press({ x: 0, y: 3000, z: 0 }, 90, 2000, bumpy));
  assert.equal(w.state, 'charging');
  // no re-entry during the transition
  w.update(0.2, bumpy);
  const end = fullWarp(w, bumpy);
  assert.ok(end);
  const dist = Math.hypot(end.x, end.z);
  assert.ok(dist >= 6000 - 1 && dist <= 12000 + 1, `dist ${dist}`);
  assert.ok(end.x > 0 && Math.abs(end.z) < 1, 'along the heading');
  assert.ok(w.state === 'cooldown' || w.state === 'idle');
});

test('warp: no activation during a transition or the cooldown', () => {
  const w = new SleighWarp();
  w.press({ x: 0, y: 3000, z: 0 }, 0, 2000, bumpy);
  w.update(1.1, bumpy);
  assert.equal(w.state, 'warping');
  for (let i = 0; i < 6 / DT; i++) w.update(DT, bumpy);
  assert.equal(w.state, 'exiting');
  assert.ok(!w.press({ x: 0, y: 3000, z: 0 }, 0, 2000, bumpy));
  w.update(1.1, bumpy);
  assert.equal(w.state, 'cooldown');
  assert.ok(!w.press({ x: 0, y: 3000, z: 0 }, 0, 2000, bumpy));
  assert.equal(w.refused, 'COOLDOWN');
  w.update(WARP_COOLDOWN + 0.1, bumpy);
  assert.equal(w.state, 'idle');
  assert.ok(w.press({ x: 0, y: 3000, z: 0 }, 0, 2000, bumpy));
});

test('warp: cancel while charging, and while warping it eases to a stop where it is', () => {
  const w = new SleighWarp();
  w.press({ x: 0, y: 3000, z: 0 }, 0, 2000, bumpy);
  w.update(0.5, bumpy);
  assert.ok(w.press({ x: 0, y: 3000, z: 0 }, 0, 2000, bumpy));
  assert.equal(w.state, 'cooldown');

  const v = new SleighWarp();
  v.press({ x: 0, y: 3000, z: 0 }, 0, 2000, bumpy);
  v.update(1.05, bumpy);
  let p = null;
  for (let i = 0; i < 2 / DT; i++) p = v.update(DT, bumpy) ?? p;
  assert.ok(p);
  const at = -p.z;
  v.press({ x: 0, y: 3000, z: 0 }, 0, 2000, bumpy);
  let q = p;
  for (let i = 0; i < 3 / DT; i++) q = v.update(DT, bumpy) ?? q;
  const stop = -q.z;
  assert.ok(stop >= at && stop < at + 1000, `stopped at ${stop.toFixed(0)} from ${at.toFixed(0)}`);
  assert.ok(stop < 10000, 'did not finish the jump');
});

test('warp: refused near the terrain', () => {
  const w = new SleighWarp();
  assert.ok(!w.press({ x: 0, y: 900, z: 0 }, 0, 100, bumpy));
  assert.equal(w.refused, 'TOO LOW');
  assert.equal(w.state, 'idle');
});

// ---------------------------------------------------------------------------
// HUD readout and controls
// ---------------------------------------------------------------------------

test('HUD readout: speed, altitude, heading, throttle, mode, boost and warp', () => {
  const r = sleighReadout({ tas: 250, alt: 1000, heading: 7, throttle: 1, mode: 'FLIGHT', boost: 0, onGround: false, warp: 'WARP READY', units: 'metric' });
  assert.equal(r.speed, '900 KM/H  250 M/S');
  assert.equal(r.alt, '1000 M');
  assert.equal(r.heading, 'HDG 007');
  assert.equal(r.throttle, 'THR 100%');
  assert.equal(r.mode, 'FLIGHT');
  assert.equal(r.boost, 'BOOST READY');
  assert.equal(r.warp, 'WARP READY');
  const b = sleighReadout({ tas: 1200, alt: 3000, heading: 359.7, throttle: 1.1, mode: 'FLIGHT', boost: 1, onGround: false, warp: 'WARPING', units: 'imperial' });
  assert.equal(b.throttle, 'THR BOOST');
  assert.equal(b.boost, 'BOOST ON');
  assert.equal(b.heading, 'HDG 000');
  assert.ok(Math.abs(b.throttleBar - 1) < 1e-9);
  assert.equal(sleighReadout({ tas: 0, alt: 0, heading: 0, throttle: 0, mode: 'HOVER', boost: 0, onGround: true, warp: '', units: 'imperial' }).mode, 'LANDED');
});

test('the climb, descend and warp keys are bound to keys nothing else uses', () => {
  const used = new Map<string, string>();
  for (const [a, keys] of Object.entries(DEFAULT_BINDINGS)) for (const k of keys) {
    if (a === 'sleighUp' || a === 'sleighDown' || a === 'warp') assert.ok(!used.has(k), `${k} also on ${used.get(k)}`);
    used.set(k, a);
  }
  for (const a of ['sleighUp', 'sleighDown', 'warp'] as const) {
    for (const k of DEFAULT_BINDINGS[a]) for (const [b, keys] of Object.entries(DEFAULT_BINDINGS)) if (b !== a) assert.ok(!keys.includes(k), `${k} on ${a} and ${b}`);
  }
});

test('the climb key lifts the sleigh in forward flight too', () => {
  const f = fm();
  f.setAirborne(new THREE.Vector3(0, 3000, 0), 0, 0);
  run(f, 12, ctl(1));
  const y0 = f.pos.y;
  run(f, 4, ctl(1, { lift: 1 }));
  assert.ok(f.pos.y > y0 + 50, `climbed ${(f.pos.y - y0).toFixed(1)}`);
  assert.ok(Math.abs(f.tas - 251) < 5);
});

test('on the ground with the throttle open it slides at a sleigh pace and stays down, then lifts off', () => {
  const f = fm();
  f.setOnGround(new THREE.Vector3(0, 0, 0), 0);
  run(f, 10, ctl(1));
  assert.ok(f.onGround && !f.crashed);
  assert.ok(f.gs <= 30.5, `slid at ${f.gs.toFixed(1)}`);
  run(f, 5, ctl(1, { lift: 1 }));
  assert.ok(!f.onGround && !f.crashed && f.agl > 50);
});
