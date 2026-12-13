// Missile smoke (src/render/missileSmoke.ts, trails.ts): a burning motor lays an unbroken ribbon of
// smoke and evenly spaced puffs along its whole path, at any speed and frame rate, lit like the sky.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Trail, TrailRenderer, TrailStyle } from '../../src/render/trails';
import {
  MAX_PUFFS_PER_FRAME, PuffSpot, puffGap, puffLook, puffSpots, smokeColour, smokeDensity, trailStyle,
} from '../../src/render/missileSmoke';
import { MISSILES } from '../../src/weapons/weaponSpecs';
import { newVaporLight } from '../../src/render/vaporLight';

const style = (spacing: number): TrailStyle => ({ width0: 1, width1: 5, life: 60, color: new THREE.Color(1, 1, 1), alpha: 0.5, spacing });

/** move an emitter `step` metres a frame for `frames` frames, laying a trail */
function lay(spacing: number, step: number, frames: number): Trail {
  const t = new Trail(style(spacing));
  const p = new THREE.Vector3();
  for (let i = 0; i < frames; i++) {
    t.add(p, i / 60);
    p.x += step;
  }
  return t;
}

test('a trail grows along its whole path when the emitter moves less than its spacing a frame', () => {
  // (it used to stop at two points: one straight line from where it began to the emitter)
  const t = lay(30, 4, 600); // a jet's contrail: 4 m a frame, a point every 30 m
  const len = 4 * 599;
  assert.ok(t.xs.length >= Math.floor(len / 30), `${t.xs.length} points over ${len} m`);
  // (a point about every 30 m: the last spot short of 30 m from the one before)
  for (let i = 1; i < t.xs.length - 1; i++) {
    const gap = t.xs[i] - t.xs[i - 1];
    assert.ok(gap >= 26 - 1e-9 && gap <= 34 + 1e-9, `gap ${gap}`);
  }
  // the head stays on the emitter
  assert.equal(t.xs[t.xs.length - 1], len);
  assert.equal(t.ls[t.ls.length - 1], len);
});

test('a fast emitter lays a point every frame', () => {
  const t = lay(12, 16, 100); // a missile at Mach 3
  assert.equal(t.xs.length, 100);
});

test('a missile trail is drawn from ignition', () => {
  const r = new TrailRenderer(2000);
  const t = r.create(trailStyle(0.45, 'ARH', new THREE.Color(1, 1, 1)));
  const p = new THREE.Vector3();
  for (let i = 0; i < 120; i++) {
    t.add(p, i / 60);
    r.update(i / 60, new THREE.Vector3(0, 300, 0));
    p.x += 15;
  }
  assert.equal(r.trails.length, 1);
  assert.ok(t.xs.length > 100);
  assert.ok((r.mesh.geometry.drawRange.count as number) > 0);
});

/** puffs laid flying `dist` metres at `speed` m/s and `fps` */
function puffs(dist: number, speed: number, fps: number, gap: number): PuffSpot[] {
  const all: PuffSpot[] = [];
  const out: PuffSpot[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  let carry = gap;
  while (a.x < dist) {
    b.set(Math.min(dist, a.x + speed / fps), 0, 0);
    carry = puffSpots(a, b, carry, gap, out);
    all.push(...out.map((p) => ({ ...p })));
    a.copy(b);
  }
  return all;
}

test('puffs are evenly spaced along the path, across frames', () => {
  for (const fps of [30, 60, 144]) {
    const ps = puffs(3000, 1000, fps, 10);
    assert.equal(ps[0].x, 0, 'the first puff is at the nozzle');
    for (let i = 1; i < ps.length; i++) assert.ok(Math.abs(ps[i].x - ps[i - 1].x - 10) < 1e-6, `${fps} fps: gap ${ps[i].x - ps[i - 1].x}`);
    assert.ok(Math.abs(ps.length - 301) <= 1, `${fps} fps: ${ps.length}`);
  }
});

test('a missile leaves as many puffs at any frame rate (no dotted line at speed)', () => {
  const n = [20, 30, 60, 144].map((fps) => puffs(5000, 1200, fps, 10).length);
  for (const k of n) assert.ok(Math.abs(k - n[0]) <= 1, `${n}`);
});

test('a very long frame does not flood the particles', () => {
  const out: PuffSpot[] = [];
  puffSpots(new THREE.Vector3(), new THREE.Vector3(5000, 0, 0), 0, 10, out);
  assert.equal(out.length, MAX_PUFFS_PER_FRAME);
});

test('puffs are closer for a smoky motor and further apart far from the eye', () => {
  assert.ok(puffGap(1, 500) < puffGap(0.4, 500));
  assert.ok(puffGap(0.45, 6000) > puffGap(0.45, 500));
  assert.ok(puffGap(0.45, 1e6) <= 4 * puffGap(0.45, 0));
});

test('every missile smokes on its boost; a ramjet burns clean', () => {
  for (const [type, s] of Object.entries(MISSILES)) {
    if (!('smoke' in s)) continue;
    assert.ok(smokeDensity(s.smoke, 'boost') > 0, type);
    assert.equal(smokeDensity(s.smoke, 'ramjet'), 0, type);
    assert.ok(smokeDensity(s.smoke, 'sustain') < smokeDensity(s.smoke, 'boost'), type);
  }
});

test('a classic smoky motor leaves a thicker, longer-lasting trail than a reduced-smoke one', () => {
  const c = new THREE.Color();
  for (const seeker of ['ARH', 'IR'] as const) {
    const thin = trailStyle(0.4, seeker, c), thick = trailStyle(1, seeker, c);
    assert.ok(thick.width1 > thin.width1 && thick.life > thin.life && thick.alpha > thin.alpha, seeker);
  }
  assert.ok(puffLook(1).size1 > puffLook(0.4).size1 && puffLook(1).alpha > puffLook(0.4).alpha);
});

test('smoke is white in daylight, dim at night, and never brighter than white smoke', () => {
  const day = newVaporLight();
  day.sunDir.set(0, 0.9, 0.4).normalize();
  day.sunCol.setRGB(1.1, 1.05, 0.96);
  day.ambCol.setRGB(0.16, 0.19, 0.26);
  const night = newVaporLight();
  night.sunDir.set(0, -0.4, 0.9).normalize();
  night.sunCol.setRGB(0.02, 0.02, 0.04);
  night.ambCol.setRGB(0.03, 0.035, 0.05);
  const d = smokeColour(day, new THREE.Color()), n = smokeColour(night, new THREE.Color());
  const white = new THREE.Color().setRGB(0.92, 0.92, 0.94, THREE.SRGBColorSpace);
  assert.ok(d.r > 0.75 && d.g > 0.75 && d.b > 0.75, `day ${d.toArray()}`);
  assert.ok(n.r < 0.1 && n.g < 0.1 && n.b < 0.1, `night ${n.toArray()}`);
  for (const c of [d, n]) assert.ok(c.r <= white.r + 1e-6 && c.g <= white.g + 1e-6 && c.b <= white.b + 1e-6);
});
