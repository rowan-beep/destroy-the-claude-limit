// The landing lights (src/render/landingLights.ts) and the runway's and the deck's lamps (src/render/lampLight.ts): their
// light falls on what is round them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BEAMS, LandingLights } from '../../src/render/landingLights';
import { bakeLamps, lampPool, lampStrength, lampUniforms, litByLamps, type GroundLamp } from '../../src/render/lampLight';
import { BEAM_DECAY, darkness, FIRE_DECAY } from '../../src/render/fireLights';
import { VOLUME } from '../../src/render/volume';
import { Aircraft } from '../../src/aircraft/aircraft';
import { createAirframe } from '../../src/aircraft/models';
import { JET_TYPES } from '../../src/aircraft/specs';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const EYE = new THREE.Vector3();
const src = (who: object, x: number, player = false, on = 1) => ({ who, player, p: new THREE.Vector3(x, 0, 0), dir: new THREE.Vector3(0, 0, -1), on });

test('landing light: every jet has lamps on its gear, under the body, and their beam goes ahead and a little down', () => {
  for (const type of JET_TYPES) {
    const v = createAirframe(new Aircraft(type, 'blue', 'T')), p = new THREE.Vector3(), d = new THREE.Vector3();
    v.root.updateMatrixWorld(true);
    assert.ok(v.landingLamp(p, d), `${type}: no lamp`);
    assert.ok(Math.abs(p.x) < 0.2 && p.y < 0, `${type}: ${p.toArray().map((n) => n.toFixed(2))}`);
    assert.ok(d.z < -0.98 && d.y < -0.05 && d.y > -0.15, type);
    // it turns with the jet
    v.root.rotation.y = Math.PI / 2;
    v.root.updateMatrixWorld(true);
    v.landingLamp(p, d);
    assert.ok(d.x < -0.98, type);
  }
});

test('landing lights: always the same number in the scene, shared by flight and replay, and dark with the gear up', () => {
  const scene = new THREE.Scene(), a = new LandingLights(scene), me = {};
  new LandingLights(scene);
  assert.equal(scene.children.filter((o) => (o as THREE.SpotLight).isSpotLight && o.visible).length, BEAMS);
  const run = (on: number) => {
    for (let i = 0; i < 60; i++) {
      a.begin();
      a.add(src(me, 0, true, on));
      a.finish(1 / 60, EYE, 1);
    }
    return a.beams[0].light.intensity;
  };
  assert.ok(run(1) > 0);
  assert.equal(run(0), 0);
  run(1);
  a.clear();
  assert.equal(a.beams[0].light.intensity, 0);
});

test('landing lights: the second beam goes to the nearest other jet and never jumps from one to another', () => {
  const l = new LandingLights(new THREE.Scene()), one = {}, two = {};
  let last = 0, lastWho: unknown = null, swaps = 0;
  for (let i = 0; i < 900; i++) {
    l.begin();
    l.add(src(one, 100 + i));
    l.add(src(two, 700 - i * 0.6));
    l.finish(1 / 60, EYE, 1);
    const b = l.beams[1], now = b.light.intensity;
    if (b.who !== lastWho) {
      swaps++;
      assert.ok(last < 30 && now === 0, 'moved over while lit');
    }
    assert.ok(Math.abs(now - last) < 45, `jumps from ${last.toFixed(0)} to ${now.toFixed(0)}`);
    last = now;
    lastWho = b.who;
  }
  assert.equal(swaps, 2);
  assert.equal(l.beams[1].who, two);
  assert.equal(l.beams[0].light.intensity, 0);
});

test('lamps: a pool is brightest in the middle and gone at its edge; the map adds them up in the right place', () => {
  assert.equal(lampPool(0), 1);
  for (let r = 0; r < 30; r += 0.5) assert.ok(lampPool(r + 0.5) <= lampPool(r));
  assert.equal(lampPool(18), 0);
  const lamps: GroundLamp[] = [[0, 0, [1, 0, 0]], [50, 200, [0, 1, 0]]];
  const { map, rect } = bakeLamps(lamps, 1, 2), { data, width } = map.image as { data: Uint8Array; width: number };
  const at = (x: number, z: number) => {
    const i = Math.floor((x - rect.x) / 1), j = Math.floor((z - rect.y) / 2), k = (j * width + i) * 4;
    return [data[k], data[k + 1], data[k + 2]];
  };
  assert.ok(at(0, 0)[0] > 220 && at(0, 0)[1] === 0);
  assert.ok(at(50, 200)[1] > 220 && at(50, 200)[0] === 0);
  assert.deepEqual(at(25, 100), [0, 0, 0]);
  // and nothing at the map's own edge, where the ground past it takes none
  for (let i = 0; i < width; i++) assert.equal(data[i * 4] + data[i * 4 + 1], 0);
});

test('lamps and beams: faint at noon, strong in the dark', () => {
  const set = (sun: number, up: number, sky: number) => {
    VOLUME.volSunCol.value.setScalar(sun);
    VOLUME.volSunDir.value.set(Math.sqrt(1 - up * up), up, 0);
    VOLUME.volAmbCol.value.setScalar(sky);
    return darkness();
  };
  const noon = set(1, 0.9, 0.35), dusk = set(0.485, 0.087, 0.218), black = set(0, 0.087, 0);
  assert.equal(noon, 0);
  assert.ok(dusk > 0.5 && dusk < 0.8);
  assert.equal(black, 1);
  assert.ok(lampStrength(black) > 20 * lampStrength(noon));
});

test('lamps: a material keeps its own changes and takes the light where three.js puts it', () => {
  const mat = new THREE.MeshLambertMaterial(), u = lampUniforms();
  mat.onBeforeCompile = (s) => void (s.uniforms.own = { value: 1 });
  mat.customProgramCacheKey = () => 'mine';
  litByLamps(mat, u);
  for (const lib of [THREE.ShaderLib.lambert, THREE.ShaderLib.standard]) {
    const sh = { uniforms: {} as Record<string, unknown>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    mat.onBeforeCompile(sh as never, null as never);
    assert.ok(sh.uniforms.own && sh.uniforms.lampMap === u.lampMap);
    assert.ok(sh.vertexShader.includes('vLampAt = '));
    assert.ok(sh.fragmentShader.includes('texture2D( lampMap'));
  }
  assert.equal(mat.customProgramCacheKey(), 'mine|lamps');
});

test('beams: what they light stays below white, and only theirs is held down', () => {
  const c = THREE.ShaderChunk.lights_fragment_begin;
  const before = c.indexOf('beam0 = reflectedLight'), spots = c.indexOf('getSpotLightInfo'), after = c.indexOf('spotLights[ 0 ].decay');
  assert.ok(before > 0 && before < spots && spots < after);
  assert.notEqual(BEAM_DECAY, FIRE_DECAY);
  assert.equal(new THREE.SpotLight().decay, 2);
});
