// Every jet's cockpit: its own switch plates with the controls they name, standing on the consoles; grips, hands, seat and
// footwell; nothing in front of the displays, and no more work to draw than the shapes need.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const texts: string[] = [];
const noop = (): unknown =>
  new Proxy(function () {}, { get: (_t, k) => (k === 'width' || k === 'height' ? 64 : k === 'data' ? new Uint8ClampedArray(64 * 64 * 4) : noop()), apply: () => noop() });
const context = () => {
  const s: Record<string | symbol, unknown> = {};
  return new Proxy({}, { get: (_t, k) => (k in s ? s[k] : k === 'fillText' ? (t: string) => void texts.push(t) : noop()), set: (_t, k, v) => ((s[k] = v), true) });
};
(globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 64, height: 64, style: {}, getContext: () => context(), toDataURL: () => '' }) };

const { PLATES } = await import('../../src/aircraft/models/cockpitPlates');
const { readPlate, hose, strap, plateStrip, Atlas } = await import('../../src/aircraft/models/cockpitFit');
const { COCKPIT_LAYOUTS } = await import('../../src/aircraft/models/cockpitLayouts');
const { createAirframe } = await import('../../src/aircraft/models');
const { SPECS } = await import('../../src/aircraft/specs');
type T = keyof typeof PLATES;
/** the Su-57's middle display stands behind the stick, its caution display behind the gear handle (they did before) */
const HIDDEN: Partial<Record<T, string>> = {};
// (Santa's sleigh has no cockpit)
const TYPES = (Object.keys(COCKPIT_LAYOUTS) as T[]).filter((t) => t !== 'SLEIGH');

test('every jet has its own plates, each control of a known kind and named', () => {
  assert.deepEqual(Object.keys(PLATES).filter((t) => t !== 'SLEIGH').sort(), [...TYPES].sort());
  const seen = new Set<string>();
  for (const t of TYPES) {
    const P = PLATES[t], all = [...P.quad, ...P.left, ...P.right, ...P.wallL, ...P.wallR, ...(P.front ?? [])];
    let n = 0;
    for (const s of all) for (const r of readPlate(s).rows) for (const i of r) {
      n++;
      assert.match(i.kind, /^[tgyrkKblLwdipcChv]$/, `${t}: ${s}`);
      assert.ok(i.label || i.kind === 'v', `${t}: a control without a name in ${s}`);
    }
    assert.ok(n >= 35, `${t} has ${n} controls`);
    const key = JSON.stringify(P.left);
    assert.ok(!seen.has(key), `${t} shares another jet's console`);
    seen.add(key);
  }
  // the Russian jets' plates are in Russian
  for (const t of ['SU35', 'SU57', 'MIG31'] as T[]) assert.ok(PLATES[t].left.every((s) => !/[A-Z]{3}/.test(s.split('|')[0])), t);
});

test('a strip puts its controls on the plate and never beside it', () => {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), box = new THREE.Box3(), A = new Atlas(2048, 2350);
  const n = plateStrip(A, { o: V(1, 2, 3), u: V(1, 0, 0), v: V(0, 0, 1), n: V(0, 1, 0) }, 0.2, 0.3, ['FUEL|A:t B:g C:r;D:K E:b F:l', 'X|G:L H:w I:d;J:i K:p;M:c N:C6 O:h P:v'], (g) => { g.computeBoundingBox(); box.union(g.boundingBox!); }, true);
  assert.equal(n, 15);
  assert.ok(box.min.x > 0.999 && box.max.x < 1.201 && box.min.z > 2.999 && box.max.z < 3.301, 'inside the strip');
  assert.ok(box.min.y > 1.985 && box.max.y < 2.045 && box.max.y > 2.015, `controls stand ${box.max.y - 2} out`);
  assert.ok(A.used < 2048);
});

test('hoses and belts are whole shapes', () => {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const g of [hose([V(0, 0, 0), V(0, 0.1, 0), V(0.1, 0.2, 0)], 0.01), strap([V(0, 0, 0), V(0, 0.1, 0.02), V(0, 0.2, 0)], 0.04, V(1, 0, 0))]) assert.ok([...g.attributes.normal.array].every(Number.isFinite));
});

for (const t of TYPES)
  test(`${t}: the fittings are in place, the displays in plain sight, the drawing light`, () => {
    texts.length = 0;
    const v = createAirframe({ type: t, spec: SPECS[t], callsign: 'T', stations: [], team: 'blue' } as never), c = v.getCockpit(), eye = v.cockpitEye;
    c.root.updateMatrixWorld(true);
    const solid: THREE.Mesh[] = [];
    let tris = 0, meshes = 0;
    c.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry;
      meshes++;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      for (const x of g.attributes.position.array) if (!Number.isFinite(x)) assert.fail('a broken shape');
      if (!(m.material as THREE.Material).transparent) solid.push(m);
    });
    assert.ok(c.plateRoom > 0 && c.plateRoom <= 1, `the plates' picture is ${c.plateRoom.toFixed(2)} full`);
    assert.ok(tris < 150000 && meshes < 125, `${tris} triangles in ${meshes} meshes`);
    // what the plates say is written on them
    const P = PLATES[t];
    for (const s of [...P.left, ...P.right]) if (s.split('|')[0]) assert.ok(texts.includes(s.split('|')[0]), `${t}: ${s.split('|')[0]} is not written`);
    // no fitting stands before a display (the stick's hand may pass before the lowest ones)
    const ray = new THREE.Raycaster(), hidden: string[] = [];
    c.slots.forEach((s, i) => {
      const p = s.screen.getWorldPosition(new THREE.Vector3()), d = p.clone().sub(eye), far = d.length();
      ray.set(eye, d.normalize());
      const h = ray.intersectObjects(solid, false).find((q) => q.object !== s.screen);
      if (h && h.distance < far - 0.03) hidden.push(c.layout.displays[i].def.id);
    });
    assert.ok(hidden.join('; ') === (HIDDEN[t] ?? ''), `hidden: ${hidden.join('; ')}`);
  });
