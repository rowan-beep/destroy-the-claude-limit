// The sun's shadows fall on the side of a surface that faces the sun, and the jets' bodies throw one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { castShadowOnly, sunShadowBias } from '../../src/render/shadowSide';
import { SHADOW_ONLY } from '../../src/render/layers';

test('the sun shadow margin goes toward the sun with either kind of depth buffer', () => {
  assert.ok(sunShadowBias(false) < 0);
  assert.equal(sunShadowBias(true), -sunShadowBias(false));
  // the reason for the turned sign: three.js's PCF lookup does not turn it round itself.
  // If this fails after a three.js update, it does now: make sunShadowBias() negative for both.
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  const pcf = src.slice(src.indexOf('float getShadow( sampler2DShadow shadowMap'));
  const body = pcf.slice(0, pcf.indexOf('bool inFrustum'));
  assert.ok(body.includes('shadowCoord.z += shadowBias;'));
  assert.ok(!body.includes('shadowCoord.z -= shadowBias;') && !body.includes('USE_REVERSED_DEPTH_BUFFER'));
});

test('the shadow-only bodies are seen while the shadows are drawn, and never in the picture', () => {
  const cam = new THREE.PerspectiveCamera();
  const body = new THREE.Mesh();
  body.layers.set(SHADOW_ONLY);
  let seen = false, fail = false;
  const r = { shadowMap: { render: (_l: unknown, _s: unknown, c: THREE.Camera) => { seen = body.layers.test(c.layers); if (fail) throw new Error('x'); } } };
  castShadowOnly(r);
  const draw = r.shadowMap.render;
  draw([], null, cam);
  assert.ok(seen);
  assert.ok(!body.layers.test(cam.layers));
  fail = true;
  assert.throws(() => draw([], null, cam));
  assert.ok(!body.layers.test(cam.layers));
});
