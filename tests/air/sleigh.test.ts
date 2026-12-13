// Santa's sleigh: an unarmed free-flight ship with a magical flight model (hover, vertical
// takeoff, capped acceleration to 250 m/s cruise and a Mach 11.2 boost, landing on its runners;
// it goes where the nose points, turns level when banked, and flies straight to the mouse),
// and its warp: a cinematic jump that never leaves the map or goes under the ground.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FlightModel, neutralControls } from '../../src/aircraft/flightModel';
import { SPECS, COMBAT_TYPES, jetAllowedIn, SLEIGH_CRUISE, SLEIGH_MACH } from '../../src/aircraft/specs';
import { groundSurface } from '../../src/world/ground';
import { sleighReadout } from '../../src/ui/hud/sleighHud';
import { DEFAULT_BINDINGS } from '../../src/core/input';
import { SleighWarp, warpDestination, WarpWorld, WARP_COOLDOWN, WARP_RANGE, WARP_TIME, WARP_GROUND_GRACE, WARP_HOLD_SPEED, WARP_HOLD_STOP } from '../../src/aircraft/sleighWarp';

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
  assert.equal(SLEIGH_MACH, 11.2);
  assert.equal(s.maxMach, 11.2);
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

test('accelerates to 250 m/s cruise and boosts to Mach 11.2, no faster', () => {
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
    assert.ok(f.mach <= SLEIGH_MACH + 1e-6, `mach ${f.mach}`);
  }
  assert.ok(f.mach > SLEIGH_MACH - 0.05, `boost Mach ${f.mach.toFixed(2)}`);
  assert.ok(maxA <= 251, `accel ${maxA.toFixed(1)}`);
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

/** a sleigh flying level at `v` m/s, 3 km up */
function flying(v: number): FlightModel {
  const f = fm();
  f.setAirborne(new THREE.Vector3(0, 3000, 0), 0, v);
  return f;
}
const slipDeg = (f: FlightModel) => (f.vel.length() < 1 ? 0 : Math.acos(Math.min(1, f.vel.clone().normalize().dot(f.fwd))) / (Math.PI / 180));

test('it goes where the nose points: a full loop with the path never far off the nose', () => {
  const f = flying(250);
  let worst = 0, top = 0;
  for (let i = 0; i < 6 / DT; i++) {
    f.step(DT, ctl(1, { pitch: 1 }));
    worst = Math.max(worst, slipDeg(f));
    top = Math.max(top, f.pos.y);
  }
  assert.ok(worst < 6, `the path was ${worst.toFixed(1)} deg off the nose`);
  assert.ok(top > 3700, `looped only up to ${top.toFixed(0)} m`);
});

test('banked and let go: it holds the bank, turns level and keeps its height (it used to roll over and dive)', () => {
  const f = flying(200);
  for (let i = 0; i < 0.5 / DT; i++) f.step(DT, ctl(0.8, { roll: 1 }));
  const bank = f.bank;
  const h0 = f.heading;
  run(f, 6, ctl(0.8));
  assert.ok(bank > 30, `banked ${bank.toFixed(0)}`);
  assert.ok(Math.abs(f.bank - bank) < 15, `bank went from ${bank.toFixed(0)} to ${f.bank.toFixed(0)}`);
  assert.ok(Math.abs(f.pos.y - 3000) < 30, `height ${f.pos.y.toFixed(0)}`);
  assert.ok(((f.heading - h0 + 360) % 360) > 30, 'turned right');
});

test('mouse aim: the nose goes to the mouse and stops there, slow or at Mach 11', () => {
  const DEG = Math.PI / 180;
  for (const [v, secs] of [[200, 5], [250, 8], [0, 6]] as const) {
    const f = flying(v);
    const aim = new THREE.Vector3(Math.sin(120 * DEG), 0.1, -Math.cos(120 * DEG)).normalize();
    let over = 0, prevErr = Infinity, closest = Infinity;
    for (let i = 0; i < secs / DT; i++) {
      f.step(DT, ctl(v / 250, { aim }));
      const err = Math.acos(Math.min(1, f.fwd.dot(aim))) / DEG;
      closest = Math.min(closest, err);
      // (no swinging past: once close it never wanders off again)
      if (closest < 3) over = Math.max(over, err - closest);
      prevErr = err;
    }
    // (in a hover the nose stays level and the heading turns to the mouse)
    const want = v === 0 ? 0.5 : 1;
    const h = new THREE.Vector3(f.fwd.x, 0, f.fwd.z).normalize().dot(new THREE.Vector3(aim.x, 0, aim.z).normalize());
    assert.ok(v === 0 ? h > Math.cos(2 * DEG) : prevErr < want, `${v} m/s: ${prevErr.toFixed(1)} deg off`);
    assert.ok(over < 2, `${v} m/s: swung ${over.toFixed(1)} deg past`);
  }
  // at Mach 11.2 the turn is slower, and still exact
  const f = fm();
  f.setAirborne(new THREE.Vector3(0, 8000, 0), 0, 0);
  run(f, 20, ctl(1.1));
  assert.ok(f.mach > 11);
  const aim = new THREE.Vector3(1, 0, 0);
  run(f, 20, ctl(1.1, { aim }));
  assert.ok(f.fwd.dot(aim) > Math.cos(1 * (Math.PI / 180)), 'turned 90 degrees at Mach 11');
  assert.ok(Math.abs(f.pos.y - 8000) < 800, `height ${f.pos.y.toFixed(0)}`);
});

test('it can turn at any speed: a 180 in seconds and a few km, by bank, stick or mouse (it used to take maps)', () => {
  for (const [v, boost] of [[250, false], [1700, false], [SLEIGH_MACH * 300, true]] as const) {
    for (const how of ['bank', 'aim'] as const) {
      const f = fm();
      f.setAirborne(new THREE.Vector3(0, 8000, 0), 0, v);
      if (boost) f.magicBoost = 1;
      const c = ctl(boost ? 1.1 : Math.min(1, v / 250));
      const aim = new THREE.Vector3(0.02, 0, 1).normalize();
      let t180 = -1, wide = 0;
      for (let i = 0; i < 20 / DT && t180 < 0; i++) {
        if (how === 'bank') c.roll = f.bank < 60 ? 1 : 0;
        else c.aim = aim;
        f.step(DT, c);
        wide = Math.max(wide, Math.hypot(f.pos.x, f.pos.z));
        if (f.heading > 175 && f.heading < 185) t180 = i * DT;
      }
      assert.ok(t180 > 0 && t180 < 8, `${v.toFixed(0)} m/s ${how}: 180 degrees took ${t180.toFixed(1)} s`);
      assert.ok(wide < 16000, `${v.toFixed(0)} m/s ${how}: the turn was ${(wide / 1000).toFixed(1)} km wide`);
      if (how === 'aim') assert.ok(Math.abs(f.pos.y - 8000) < 50, `${v.toFixed(0)} m/s: lost ${(8000 - f.pos.y).toFixed(0)} m in the turn`);
    }
  }
});

test('hovering: rolling turns it on the spot, and it rights itself when let go', () => {
  const f = fm();
  f.setAirborne(new THREE.Vector3(0, 2000, 0), 0, 0);
  run(f, 1.5, ctl(0, { roll: 1 }));
  assert.ok(Math.abs(f.bank) < 20, `bank ${f.bank.toFixed(0)} (it used to roll over)`);
  assert.ok(f.heading > 30 && f.heading < 180, `turned to ${f.heading.toFixed(0)}`);
  run(f, 3, ctl(0));
  assert.ok(Math.abs(f.bank) < 1 && Math.abs(f.pitchAngle) < 1, 'level again');
  assert.ok(Math.abs(f.pos.y - 2000) < 3 && f.vel.length() < 0.5, 'still hovering in place');
});

// ---------------------------------------------------------------------------
// warp
// ---------------------------------------------------------------------------
const bumpy: WarpWorld = { heightAt: (x, z) => 800 + 700 * Math.sin(x / 3000) * Math.cos(z / 2000) };
/** a world with the ground far below: nothing to hit */
const deep: WarpWorld = { heightAt: () => -1e6 };

test('warp destination: always the whole 144 km along the aim, past the edge of the map too', () => {
  assert.equal(WARP_RANGE, 144000);
  for (let i = 0; i < 500; i++) {
    const p = { x: (Math.random() * 2 - 1) * 400000, y: Math.random() * 300000, z: (Math.random() * 2 - 1) * 400000 };
    const aim = { x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() * 2 - 1 };
    const d = warpDestination(p, aim);
    assert.ok(d);
    assert.ok(Math.abs(Math.hypot(d.x - p.x, d.y - p.y, d.z - p.z) - WARP_RANGE) < 1e-6);
    const h = warpDestination(p, Math.random() * 360)!;
    assert.ok(Math.abs(Math.hypot(h.x - p.x, h.z - p.z) - WARP_RANGE) < 1e-6 && h.y === p.y);
  }
  // only an aim that is no direction at all goes nowhere
  assert.equal(warpDestination({ x: 0, y: 3000, z: 0 }, { x: 0, y: 0, z: 0 }), null);
  assert.equal(warpDestination({ x: 0, y: 3000, z: 0 }, NaN), null);
});

function fullWarp(w: SleighWarp, world: WarpWorld): { x: number; y: number; z: number } | null {
  let last = null;
  for (let i = 0; i < 20 / DT; i++) {
    const p = w.update(DT, world);
    if (p) {
      // above the ground all the way, except the very point where it hits
      if (!w.hit) assert.ok(p.y >= world.heightAt(p.x, p.z), 'not under the ground while it is still going');
      last = p;
    }
  }
  return last;
}

test('warp: charges, jumps 144 km ahead, exits and cools down', () => {
  const b = new SleighWarp();
  assert.ok(b.press({ x: 0, y: 3000, z: 0 }, 90, 2000));
  assert.equal(b.state, 'charging');
  // no re-entry during the transition
  b.update(0.2, bumpy);
  const far = fullWarp(b, bumpy);
  assert.ok(far && Math.abs(far.x - WARP_RANGE) < 1 && Math.abs(far.z) < 1, `jumped to ${far?.x}`);
  assert.ok(!b.hit);
  assert.ok(b.state === 'cooldown' || b.state === 'idle');
});

test('warp: no activation during a transition or the cooldown', () => {
  const w = new SleighWarp();
  w.press({ x: 0, y: 3000, z: 0 }, 0, 2000);
  w.update(1.1, bumpy);
  assert.equal(w.state, 'warping');
  for (let i = 0; i < (WARP_TIME + 0.05) / DT; i++) w.update(DT, bumpy);
  assert.equal(w.state, 'exiting');
  assert.ok(!w.press({ x: 0, y: 3000, z: 0 }, 0, 2000));
  w.update(1.1, bumpy);
  assert.equal(w.state, 'cooldown');
  assert.ok(!w.press({ x: 0, y: 3000, z: 0 }, 0, 2000));
  assert.equal(w.refused, 'COOLDOWN');
  w.update(WARP_COOLDOWN + 0.1, bumpy);
  assert.equal(w.state, 'idle');
  assert.ok(w.press({ x: 0, y: 3000, z: 0 }, 0, 2000));
});

test('warp: cancel while charging, and while warping it eases to a stop where it is', () => {
  const w = new SleighWarp();
  w.press({ x: 0, y: 3000, z: 0 }, 0, 2000);
  w.update(0.5, bumpy);
  assert.ok(w.press({ x: 0, y: 3000, z: 0 }, 0, 2000));
  assert.equal(w.state, 'cooldown');

  const v = new SleighWarp();
  v.press({ x: 0, y: 3000, z: 0 }, 0, 2000);
  v.update(1.05, bumpy);
  let p = null;
  for (let i = 0; i < 2 / DT; i++) p = v.update(DT, bumpy) ?? p;
  assert.ok(p);
  const at = -p.z;
  v.press({ x: 0, y: 3000, z: 0 }, 0, 2000);
  let q = p;
  for (let i = 0; i < 3 / DT; i++) q = v.update(DT, bumpy) ?? q;
  const stop = -q.z;
  assert.ok(stop >= at && stop < at + 1000, `stopped at ${stop.toFixed(0)} from ${at.toFixed(0)}`);
  assert.ok(stop < 40000, 'did not finish the jump');
});

test('warp: anywhere, no limits: straight up into space, past the edge of the map, from the ground', () => {
  // straight up: 144 km higher, and again from high up (no ceiling)
  for (const y0 of [3000, 170000]) {
    const w = new SleighWarp();
    assert.ok(w.press({ x: 0, y: y0, z: 0 }, { x: 0, y: 1, z: 0 }, y0));
    const up = fullWarp(w, bumpy)!;
    assert.ok(Math.abs(up.y - (y0 + WARP_RANGE)) < 1 && Math.abs(up.x) < 1e-6 && Math.abs(up.z) < 1e-6, `up to ${up.y}`);
  }
  // climbing at 45 degrees: up and along
  const c = new SleighWarp();
  c.press({ x: 0, y: 3000, z: 0 }, { x: Math.SQRT1_2, y: Math.SQRT1_2, z: 0 }, 2000);
  const ce = fullWarp(c, bumpy)!;
  assert.ok(Math.abs(ce.x - WARP_RANGE * Math.SQRT1_2) < 1 && Math.abs(ce.y - (3000 + WARP_RANGE * Math.SQRT1_2)) < 1);
  // from right at the edge of an 80 NM map, out past it: the whole way (the sea goes on out there)
  const e = new SleighWarp();
  assert.ok(e.press({ x: 0, y: 3000, z: -73000 }, 0, 3000));
  const out = fullWarp(e, { heightAt: () => 0 })!;
  assert.ok(Math.abs(out.z - (-73000 - WARP_RANGE)) < 1, `to ${out.z}`);
  // from the ground, pointing up: away it goes
  const g = new SleighWarp();
  assert.ok(g.press({ x: 0, y: bumpy.heightAt(0, 0), z: 0 }, { x: 0.2, y: 1, z: 0 }, 0));
  assert.equal(g.refused, '');
  const gu = fullWarp(g, bumpy)!;
  assert.ok(!g.hit && gu.y > 100000, `from the ground to ${gu.y}`);
  // from flat ground, level: the first stretch slides along it, and it goes the whole way
  const flat: WarpWorld = { heightAt: () => 50 };
  const f = new SleighWarp();
  assert.ok(f.press({ x: 0, y: 50, z: 0 }, 90, 0));
  const fe = fullWarp(f, flat)!;
  assert.ok(!f.hit && Math.abs(fe.x - WARP_RANGE) < 1);
});

test('nonstop warp (hold SHIFT, tap 7): keeps going while SHIFT is held, stops soon after it is let go', () => {
  const w = new SleighWarp();
  assert.ok(w.press({ x: 0, y: 5000, z: 0 }, 90, 5000, true));
  assert.ok(w.hold);
  assert.equal(w.label, 'NONSTOP WARP CHARGING');
  let at = { x: 0, y: 5000, z: 0 };
  // 20 s held: far past the 144 km of an ordinary warp
  for (let i = 0; i < 21 / DT; i++) {
    w.holdInput(true, null);
    at = w.update(DT, deep) ?? at;
  }
  assert.equal(w.state, 'warping');
  assert.equal(w.label, 'NONSTOP WARP (HOLD SHIFT)');
  assert.ok(at.x > 500000, `went ${(at.x / 1000).toFixed(0)} km`);
  assert.ok(Math.abs(at.y - 5000) < 1e-6 && Math.abs(at.z) < 1e-6, 'straight along the heading');
  assert.ok(w.intensity > 0.99, 'full strength while it goes');
  // let go: it slows down and drops out within a second or so, not much further on
  const x0 = at.x;
  let t = 0;
  while (w.state === 'warping' && t < 5) {
    w.holdInput(false, null);
    at = w.update(DT, deep) ?? at;
    t += DT;
  }
  assert.equal(w.state, 'exiting');
  assert.ok(t <= WARP_HOLD_STOP + 0.05, `stopped after ${t.toFixed(2)} s`);
  assert.ok(at.x - x0 < WARP_HOLD_SPEED * WARP_HOLD_STOP, `coasted ${((at.x - x0) / 1000).toFixed(1)} km`);
  // (holding SHIFT again does not start it again)
  w.holdInput(true, null);
  w.update(DT, deep);
  assert.notEqual(w.state, 'warping');
  for (let i = 0; i < (WARP_COOLDOWN + 2) / DT; i++) w.update(DT, deep);
  assert.equal(w.state, 'idle');
});

test('nonstop warp: it steers toward where you aim, tapping 7 again stops it, letting go while it charges makes it an ordinary warp', () => {
  // going east, aiming north: it turns north
  const w = new SleighWarp();
  w.press({ x: 0, y: 5000, z: 0 }, 90, 5000, true);
  for (let i = 0; i < 6 / DT; i++) {
    w.holdInput(true, { x: 0, y: 0, z: -1 });
    w.update(DT, deep);
  }
  assert.ok(w.dir.z < -0.99 && Math.abs(w.dir.x) < 0.1, `heading ${JSON.stringify(w.dir)}`);
  // the key again: it stops
  assert.ok(w.press({ x: 0, y: 5000, z: 0 }, 0, 5000, false));
  let t = 0;
  while (w.state === 'warping' && t < 5) {
    w.holdInput(true, null);
    w.update(DT, deep);
    t += DT;
  }
  assert.equal(w.state, 'exiting');
  // SHIFT let go before the jump: an ordinary 144 km warp
  const o = new SleighWarp();
  o.press({ x: 0, y: 3000, z: 0 }, 90, 3000, true);
  o.holdInput(false, null);
  assert.ok(!o.hold);
  const end = fullWarp(o, bumpy)!;
  assert.ok(Math.abs(end.x - WARP_RANGE) < 1);
  // and into the sea it crashes, like any warp
  const c = new SleighWarp();
  c.press({ x: 0, y: 3000, z: 0 }, { x: 1, y: -0.2, z: 0 }, 3000, true);
  for (let i = 0; i < 10 / DT && !c.hit; i++) {
    c.holdInput(true, null);
    c.update(DT, { heightAt: () => 0 });
  }
  assert.ok(c.hit, 'it hit the sea');
});

test('warp: pointed into the ground or the sea it goes, and ends where it hits', () => {
  // diving 45 degrees from 3 km at a flat sea: hits it about 4.2 km along
  const sea: WarpWorld = { heightAt: () => 0 };
  const w = new SleighWarp();
  assert.ok(w.press({ x: 0, y: 3000, z: 0 }, { x: Math.SQRT1_2, y: -Math.SQRT1_2, z: 0 }, 3000));
  const end = fullWarp(w, sea)!;
  assert.ok(w.hit, 'it hit the sea');
  assert.ok(end.y < 0 && end.y > -1, `at the surface (${end.y})`);
  assert.ok(Math.abs(end.x - 3000) < 60, `where the line meets the sea (${end.x.toFixed(0)})`);
  assert.ok(Math.abs(w.dir.x - Math.SQRT1_2) < 1e-9 && Math.abs(w.dir.y + Math.SQRT1_2) < 1e-9, 'it knows which way it was going');
  assert.notEqual(w.state, 'warping');
  // level at 1 km across hills that reach 1.5 km: it runs into the first one in the way
  const h = new SleighWarp();
  h.press({ x: 0, y: 1000, z: 0 }, 90, 200);
  const hill = fullWarp(h, bumpy)!;
  assert.ok(h.hit && hill.x > 0 && hill.x < WARP_RANGE);
  assert.ok(Math.abs(hill.y - (bumpy.heightAt(hill.x, hill.z) - 0.5)) < 1e-6);
  // nothing in the way: never a hit
  const d = new SleighWarp();
  d.press({ x: 0, y: 1000, z: 0 }, { x: 0, y: -1, z: 0.1 }, 1000);
  fullWarp(d, deep);
  assert.ok(!d.hit);
  // from the ground, the first bit only slides along it
  assert.ok(WARP_GROUND_GRACE > 0);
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
