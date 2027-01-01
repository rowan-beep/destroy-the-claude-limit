import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Aircraft } from '../../src/aircraft/aircraft';
import { createAirframe } from '../../src/aircraft/models';
import { SPECS, JET_TYPES } from '../../src/aircraft/specs';
import { VOLUME } from '../../src/render/volume';
import { lampFixtures } from '../../src/render/lampLight';
import { LIGHT_MIN_PX, NIGHT, lampPoints, updateLights } from '../../src/render/night';

const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

const night = (dark: boolean): void => {
  NIGHT.dark = dark;
  VOLUME.volSunCol.value.setScalar(dark ? 0 : 1);
  VOLUME.volSunDir.value.set(0.4, 0.9, 0);
  VOLUME.volAmbCol.value.setScalar(dark ? 0 : 0.35);
};
/** the glow inside each nozzle, and of each disc that stands for it far away */
const glow = (type: (typeof JET_TYPES)[number], near: boolean, rpm: number, ab = 0) => {
  const ac = new Aircraft(type, 'blue', 'T'), v = createAirframe(ac);
  v.setDetail(near);
  for (let i = 0; i < 3; i++) {
    ac.fm.rpm.fill(rpm);
    ac.fm.ab.fill(ab);
    v.update(1 / 60);
  }
  const inside: number[] = [], discs: THREE.Mesh[] = [];
  v.root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (m?.userData?.burner) inside.push(m.userData.burner.night.value);
    if (m?.uniforms?.ember) discs.push(o as THREE.Mesh);
  });
  return { inside: Math.max(...inside), discs, ember: Math.max(...discs.map((d) => (d.material as THREE.ShaderMaterial).uniforms.ember.value as number)) };
};

test('night: near by the nozzle itself glows, never a disc of light in it; far away a dull ring stands for it', () => {
  night(true);
  for (const type of JET_TYPES) {
    const rocket = !!SPECS[type].rocket, near = glow(type, true, 1), far = glow(type, false, 1);
    assert.ok(near.discs.length > 0 && near.discs.every((d) => !d.visible), `${type}: a disc near by`);
    assert.ok(rocket ? near.inside === 0 : near.inside > 0.9, `${type}: ${near.inside}`);
    assert.ok(rocket ? far.ember === 0 : far.ember > 0.9, type);
    assert.ok(far.discs.every((d) => (d.material as THREE.ShaderMaterial).side === THREE.FrontSide), 'not to be seen from ahead');
  }
  const idle = glow('F15EX', true, 0.65).inside;
  assert.ok(idle > 0.1 && idle < 0.4, `idle ${idle}`);
  assert.ok(glow('F15EX', true, 1, 1).discs.every((d) => !d.visible));
  night(false);
  assert.equal(glow('F15EX', true, 1).inside, 0);
  assert.equal(glow('F15EX', false, 1).ember, 0);
});

test('night: a lamp far off is a small point that goes out close by', () => {
  const m = lampPoints({ lens: 0.3, reach: 2.2 });
  const sh = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.points.vertexShader, fragmentShader: THREE.ShaderLib.points.fragmentShader };
  m.onBeforeCompile(sh as never, null as never);
  assert.ok(sh.uniforms.lightMinPx === LIGHT_MIN_PX);
  // (its size never comes from its distance: that is what made it a ball)
  assert.ok(sh.vertexShader.includes('gl_PointSize = dot0;') && sh.fragmentShader.includes('diffuseColor.a *= vLamp;'));
  for (const dark of [true, false]) {
    night(dark);
    updateLights();
    assert.ok(LIGHT_MIN_PX.value >= 1.5 && LIGHT_MIN_PX.value <= 4);
  }
  night(false);
});

test('night: every lamp of a field has a dome of its own colour, a hand across, on a stake down to the ground', () => {
  const f = lampFixtures([0, 0.4, 0, 10, 1, 5, 20, -3, 0], [1, 0, 0, 0, 1, 0, 0, 0, 1], -0.2);
  const pos = f.domes.getAttribute('position'), col = f.domes.getAttribute('color'), n = pos.count / 3;
  for (let i = 0; i < 3; i++) {
    const box = new THREE.Box3().setFromArray(Array.from(pos.array).slice(i * n * 3, (i + 1) * n * 3)), s = box.getSize(new THREE.Vector3());
    assert.ok(s.x < 0.2 && s.x > 0.1 && s.y < 0.1);
    assert.deepEqual([0, 1, 2].map((k) => col.getComponent(i * n, k)), [0, 1, 2].map((k) => (k === i ? 1 : 0)));
  }
  f.stakes.computeBoundingBox();
  assert.ok(Math.abs(f.stakes.boundingBox!.min.y + 0.2) < 1e-6);
  // (none on the lamps down a ship's stern)
  assert.ok(f.stakes.boundingBox!.max.x < 15);
});
