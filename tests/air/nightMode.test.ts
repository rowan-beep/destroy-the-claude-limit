import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Aircraft } from '../../src/aircraft/aircraft';
import { createAirframe } from '../../src/aircraft/models';
import { sceneKelvin, sceneLight } from '../../src/game/camera/cameraBody';
import { Environment, SUN_VIEW, type TimeOfDay } from '../../src/render/environment';
import { darkness } from '../../src/render/fireLights';
import { isNight, NIGHT } from '../../src/render/night';
import { VOLUME } from '../../src/render/volume';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const at = new THREE.Vector3(0, 1500, 0);
const sky = (tod: TimeOfDay, dark = false, weather: Record<string, number> = {}, pos = at) => {
  NIGHT.dark = dark;
  const env = new Environment(new THREE.Scene());
  env.setTimeOfDay(tod);
  Object.assign(env.weather, weather);
  env.update(pos, pos);
  const w = env.uniformsForWater;
  // (as the clouds hand it on to the smoke, the lamps and the fires)
  VOLUME.volSunDir.value.copy(w.sunDir);
  VOLUME.volSunCol.value.copy(w.sunColor);
  VOLUME.volAmbCol.value.copy(w.zenith).lerp(w.horizon, 0.6).multiplyScalar(0.8);
  const mat = (env as unknown as { skyMat: THREE.ShaderMaterial }).skyMat.uniforms;
  return { env, w, mat, dark: darkness(), sky: lum(w.horizon), stars: mat.stars.value as number, moon: mat.moon.value as number };
};

test('night is far darker than dusk, but not black: a moon high enough to see by, and stars', () => {
  const dusk = sky('dusk'), night = sky('night');
  assert.ok(night.env.sun.intensity > 0.5 && night.env.sun.intensity < dusk.env.sun.intensity, 'the moon lights the ground, less than a low sun');
  assert.ok(night.env.sunDir.y > 0.4, 'the moon stands high enough to light the land');
  assert.ok(night.env.sun.color.b > night.env.sun.color.r, 'its light is cool');
  assert.ok(night.sky > 0.005 && night.sky < dusk.sky * 0.25, `sky ${night.sky} against ${dusk.sky}`);
  assert.ok(night.stars > 0.9 && night.moon === 1 && dusk.stars === 0 && dusk.moon === 0);
  sky('night'); // no lens rays from the moon
  assert.equal(SUN_VIEW[3], 0);
  // the lamps, the landing lights and the flames light things up, as they do in the dark
  assert.ok(night.dark > 0.5, `lamps ${night.dark}`);
  assert.ok(sky('noon').dark < 0.05);
});

test('nothing stays day-bright at night: not the sky high up, the weather, the sand or the inside of a cloud', () => {
  const high = new THREE.Vector3(0, 15000, 0);
  const cases: [string, Record<string, number>, THREE.Vector3][] = [
    ['high', {}, high],
    ['storm', { gloom: 0.8, deckBase: 2500, deckTop: 4500, deckSolid: 1, vis: 0.4 }, at],
    ['sand', { dust: 1, vis: 0.3 }, at],
    ['in cloud', { gloom: 0.2, deckBase: 1000, deckTop: 2000, deckSolid: 1, vis: 0.9 }, at],
  ];
  for (const [name, w, p] of cases) {
    const day = sky('noon', false, w, p), night = sky('night', false, w, p);
    for (const [what, a, b] of [['sky', night.sky, day.sky], ['overhead', lum(night.w.zenith), lum(day.w.zenith)], ['haze', lum((night.env as unknown as { fog: THREE.Fog }).fog.color), lum((day.env as unknown as { fog: THREE.Fog }).fog.color)]] as const)
      assert.ok(a < b * 0.16, `${name}, ${what}: ${a} against ${b} by day`);
  }
  assert.equal(sky('night', false, { deckBase: 2500, deckTop: 4500, deckSolid: 1 }).stars < 0.1, true, 'no stars through an overcast');
});

test('PITCH BLACK over the night puts out the moon and the stars', () => {
  const s = sky('night', true);
  assert.equal(s.env.sun.intensity, 0);
  assert.equal(s.stars, 0);
  assert.equal(lum(s.mat.sunColor.value as THREE.Color), 0);
  assert.equal(s.env.daylight, 0);
  // and the time of day after it is day again
  assert.equal(sky('morning').moon, 0);
  assert.equal(isNight(), false);
});

test('a jet shows its position lights at night, as in PITCH BLACK', () => {
  const shown = (tod: TimeOfDay): boolean => {
    sky(tod);
    const ac = new Aircraft('F15EX', 'blue', 'T'), v = createAirframe(ac);
    v.update(1 / 60);
    return !!(v as unknown as { navGlow: THREE.Object3D | null }).navGlow?.visible;
  };
  assert.equal(shown('noon'), false);
  assert.equal(shown('night'), true);
  sky('noon');
});

test('NIGHT is in the menu with the other times, and the cameras know its light', () => {
  const menu = readFileSync('src/ui/menu/mainMenu.ts', 'utf8');
  const list = menu.slice(menu.indexOf('const TIMES'), menu.indexOf('];', menu.indexOf('const TIMES')));
  assert.deepEqual([...list.matchAll(/^ {2}\['(\w+)'/gm)].map((m) => m[1]), ['dawn', 'morning', 'noon', 'afternoon', 'dusk', 'night']);
  const ref = (t: TimeOfDay) => sceneLight(t, 0, 0, 1, false).ref;
  assert.ok(ref('night') < ref('dusk') - 4 && ref('night') > sceneLight('noon', 0, 0, 1, true).ref);
  assert.ok(Number.isFinite(sceneKelvin('night', 0)));
});
