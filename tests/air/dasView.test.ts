// The F-35A's see-through view (DAS): the clear circle in the middle of the view and its fading ring,
// the mask that keeps the cockpit pass out of the circle (with either depth buffer), the stand-ins for
// the jet's outside model that follow it and put it back afterwards, and the key that turns it off and on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// a stand-in canvas: the model paints textures (decals) these checks never look at
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => noop(), toDataURL: () => '' }),
};

test('DAS: clear in the middle, the cockpit back at the edges, a smooth ring between', async () => {
  const { dasClear, bayer4, DAS_R0, DAS_R1 } = await import('../../src/render/dasView');
  assert.equal(dasClear(0), 1);
  assert.equal(dasClear(DAS_R0), 1);
  assert.equal(dasClear(DAS_R1), 0);
  // the screen's corners and its top and bottom edges (half a screen height out) show the cockpit
  assert.ok(DAS_R1 < 1 && DAS_R0 > 0.4, 'the circle covers the middle and leaves the edges');
  let last = 1;
  for (let d = 0; d <= 1.2; d += 0.01) {
    const c = dasClear(d);
    assert.ok(c <= last + 1e-9, `never clearer further out (at ${d.toFixed(2)})`);
    assert.ok(c >= 0 && c <= 1);
    last = c;
  }
  // the dither: 16 different thresholds, all strictly between 0 and 1 (fully clear and fully back both exact)
  const t = new Set<number>();
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) t.add(bayer4(x, y));
  assert.equal(t.size, 16);
  for (const v of t) assert.ok(v > 0 && v < 1);
  assert.equal(bayer4(5, 6), bayer4(1, 2), 'the pattern repeats every 4 pixels');
});

test('DAS: the mask passes the depth test with either depth buffer and writes no colour', async () => {
  const { dasMask } = await import('../../src/render/dasView');
  for (const rev of [false, true]) {
    const m = dasMask(rev);
    const mat = m.material as THREE.ShaderMaterial;
    // three.js turns the test round for the reversed buffer (ALWAYS becomes NEVER there)
    assert.equal(mat.depthFunc, rev ? THREE.NeverDepth : THREE.AlwaysDepth);
    assert.ok(mat.depthTest && mat.depthWrite, 'writes the depth (a depth write needs the test on)');
    assert.equal(mat.colorWrite, false);
    assert.equal(m.frustumCulled, false);
    assert.ok(m.renderOrder < -1e6, 'drawn before everything else in the cockpit pass');
    assert.match(mat.vertexShader, rev ? /0\.99999/ : /-0\.99999/, 'at the nearest depth');
  }
});

test('DAS: only in the F-35A, only while the pilot is alive, and the key is free', async () => {
  const { seeThroughOn } = await import('../../src/render/dasView');
  const { DEFAULT_BINDINGS } = await import('../../src/core/input');
  assert.equal(seeThroughOn('F35A', true, true), true);
  assert.equal(seeThroughOn('F35A', false, true), false);
  assert.equal(seeThroughOn('F35A', true, false), false);
  for (const t of ['F22', 'F16', 'F15EX', 'SU57', 'J20']) assert.equal(seeThroughOn(t, true, true), false, t);
  assert.deepEqual(DEFAULT_BINDINGS.das, ['Digit8']);
  for (const [a, keys] of Object.entries(DEFAULT_BINDINGS)) if (a !== 'das') assert.ok(!keys.includes('Digit8'), `8 is also ${a}`);
});

test('DAS: the stand-ins follow the outside model and put it back', async () => {
  const visual = await import('../../src/aircraft/models/visual');
  const { buildF35A } = await import('../../src/aircraft/models/f35a');
  const { SPECS } = await import('../../src/aircraft/specs');
  const { DasMirror, DAS_HIDDEN_LAYER } = await import('../../src/render/dasView');
  const { SHADOW_ONLY } = await import('../../src/render/layers');
  const v = new visual.AirframeVisual({ type: 'F35A', spec: SPECS.F35A, callsign: 'T', stations: [], team: 'blue' } as never);
  buildF35A(v);
  // the jet somewhere in the world, turned
  v.root.position.set(1200, 3000, -800);
  v.root.quaternion.setFromEuler(new THREE.Euler(0.2, 1.1, -0.4));
  const before = new Map<THREE.Object3D, number>();
  v.root.traverse((o) => before.set(o, o.layers.mask));
  const drawn = [...before].filter(([o, l]) => (o as THREE.Mesh).isMesh && l & 1).length;

  const mir = new DasMirror(v.root);
  assert.ok(mir.count >= drawn && drawn > 50, `${mir.count} stand-ins for ${drawn} meshes`);
  // the real model leaves the picture but still casts its shadow
  assert.equal(DAS_HIDDEN_LAYER, SHADOW_ONLY);
  let left = 0;
  v.root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && before.get(o)! & 1) {
      assert.equal(o.layers.mask, 1 << DAS_HIDDEN_LAYER);
      left++;
    }
  });
  assert.equal(left, drawn);
  for (const c of mir.group.children) assert.equal(c.layers.mask, 1, 'stand-ins are drawn');

  // a moving part: the stand-in keeps its place on the jet wherever the jet is
  const part = v.body.children.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh;
  part.position.x += 0.3;
  part.updateMatrix();
  mir.update();
  const copy = mir.group.children.find((c) => (c as THREE.Mesh).geometry === part.geometry)!;
  const inBody = new THREE.Matrix4().copy(v.root.matrixWorld).invert().multiply(part.matrixWorld);
  for (let i = 0; i < 16; i++) assert.ok(Math.abs(copy.matrix.elements[i] - inBody.elements[i]) < 1e-6);
  // hidden on the jet (the parts round the pilot in the cockpit view), hidden as a stand-in
  part.visible = false;
  mir.update();
  assert.equal(copy.visible, false);
  part.visible = true;

  mir.dispose();
  v.root.traverse((o) => assert.equal(o.layers.mask, before.get(o), 'every layer as it was'));
  assert.equal(mir.group.children.length, 0);
});
