// Missile smoke (src/render/missileSmoke.ts, trails.ts): a burning motor lays an unbroken column of
// smoke along its whole path, at any speed and frame rate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Trail, TrailRenderer, TrailStyle } from '../../src/render/trails';
import { smokeDensity, trailStyle } from '../../src/render/missileSmoke';
import { MISSILES } from '../../src/weapons/weaponSpecs';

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
});
