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
import { SleighWarp, warpDestination, WarpWorld, WARP_COOLDOWN, WARP_MARGIN, WARP_SAFE_AGL, WARP_RANGE, WARP_TIME, WARP_CEILING } from '../../src/aircraft/sleighWarp';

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

test('warp: charges, jumps up to 144 km ahead (as far as the map allows), exits and cools down', () => {
  // a big map: the whole 144 km (240 km cut by 40 %)
  const big: WarpWorld = { mapHalf: 370000, heightAt: bumpy.heightAt };
  const b = new SleighWarp();
  assert.ok(b.press({ x: 0, y: 3000, z: 0 }, 90, 2000, big));
  const far = fullWarp(b, big);
  assert.ok(far && Math.abs(far.x - WARP_RANGE) < 1 && Math.abs(far.z) < 1, `jumped to ${far?.x}`);
  assert.equal(WARP_RANGE, 144000);
  // a small map: as far as it goes, short of the edge
  const w = new SleighWarp();
  assert.ok(w.press({ x: 0, y: 3000, z: 0 }, 90, 2000, bumpy));
  assert.equal(w.state, 'charging');
  // no re-entry during the transition
  w.update(0.2, bumpy);
  const end = fullWarp(w, bumpy);
  assert.ok(end);
  const dist = Math.hypot(end.x, end.z);
  assert.ok(Math.abs(dist - (bumpy.mapHalf - WARP_MARGIN)) < 1, `dist ${dist}`);
  assert.ok(end.x > 0 && Math.abs(end.z) < 1, 'along the heading');
  assert.ok(w.state === 'cooldown' || w.state === 'idle');
});

test('warp: no activation during a transition or the cooldown', () => {
  const w = new SleighWarp();
  w.press({ x: 0, y: 3000, z: 0 }, 0, 2000, bumpy);
  w.update(1.1, bumpy);
  assert.equal(w.state, 'warping');
  for (let i = 0; i < (WARP_TIME + 0.05) / DT; i++) w.update(DT, bumpy);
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
  assert.ok(stop < 40000, 'did not finish the jump');
});

test('warp: wherever the nose points, straight up into the sky too, and never under the ground', () => {
  const big: WarpWorld = { mapHalf: 370000, heightAt: bumpy.heightAt };
  // straight up: 144 km higher
  const up = warpDestination({ x: 0, y: 3000, z: 0 }, { x: 0, y: 1, z: 0 }, big);
  assert.ok(up && Math.abs(up.y - (3000 + WARP_RANGE)) < 1 && Math.abs(up.x) < 1e-6 && Math.abs(up.z) < 1e-6, `up to ${up?.y}`);
  // climbing at 45 degrees: up and along
  const c = warpDestination({ x: 0, y: 3000, z: 0 }, { x: Math.SQRT1_2, y: Math.SQRT1_2, z: 0 }, big)!;
  assert.ok(Math.abs(c.x - WARP_RANGE * Math.SQRT1_2) < 1 && Math.abs(c.y - (3000 + WARP_RANGE * Math.SQRT1_2)) < 1);
  // near the ceiling it stops under it
  const hi = warpDestination({ x: 0, y: WARP_CEILING - 20000, z: 0 }, { x: 0, y: 1, z: 0 }, big)!;
  assert.ok(hi.y <= WARP_CEILING + 1e-6);
  // diving at the ground: it ends a safe height above the surface, not under it
  const dn = warpDestination({ x: 0, y: 3000, z: 0 }, { x: 0.3, y: -1, z: 0 }, big)!;
  assert.ok(dn.y >= big.heightAt(dn.x, dn.z) + WARP_SAFE_AGL - 1e-6);
  // at the edge of a small map, pointing up and out: it still goes up (shortened to stay inside)
  const edge = warpDestination({ x: 0, y: 3000, z: -47000 }, { x: 0, y: 0.8, z: -0.6 }, bumpy);
  assert.ok(edge && Math.abs(edge.z) <= bumpy.mapHalf - WARP_MARGIN && edge.y > 3000);
  // a low sleigh can warp too, once it is off the ground
  assert.ok(new SleighWarp().press({ x: 0, y: 1000, z: 0 }, { x: 0, y: 1, z: 0 }, 40, big));
});

test('warp: refused on the ground', () => {
  const w = new SleighWarp();
  assert.ok(!w.press({ x: 0, y: 900, z: 0 }, 0, 5, bumpy));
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
