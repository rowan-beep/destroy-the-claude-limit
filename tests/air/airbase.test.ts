// The airbase: paving, buildings, numbers and boards (airpave.ts, airbase.ts, airsigns.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { baseGeometry, SHELTERS, TOWER } from '../../src/world/airbase';
import { APRON, links, paveGeometry, TAXI } from '../../src/world/airpave';
import { numberGeometry, signGeometry } from '../../src/world/airsigns';
import { papiSize } from '../../src/world/airfieldMeshes';
import { RUNWAY_Y } from '../../src/world/airfieldMeshes.consts';

const L = 3300, W = 50;
const ray = new THREE.Raycaster();
const from = (g: THREE.BufferGeometry, o: [number, number, number], d: [number, number, number]): THREE.Intersection[] => {
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  ray.set(new THREE.Vector3(...o), new THREE.Vector3(...d).normalize());
  return ray.intersectObject(m);
};
const paved = (x: number, z: number): boolean => {
  const p = paveGeometry(L, W);
  return [p.asphalt, p.shoulder, p.concrete, ...(x > 482 ? [baseGeometry('blue', L).main] : [])].some((g) => from(g, [x, 3, z], [0, -1, 0]).some((h) => h.point.y > 0.15));
};

test('a jet rolls from the runway to its shelter without leaving the paving', () => {
  const z = links(L)[2];
  for (let x = 0; x <= 520; x += 4) assert.ok(paved(x, x > 425 ? SHELTERS[3] : z), `grass at x = ${x}`);
  for (let a = -L / 2 + 70; a <= L / 2 - 70; a += 50) assert.ok(paved(TAXI.x, a));
  assert.ok(!paved(110, 400));
});

test('paving faces up, lies at or under the height the wheels roll on', () => {
  const p = paveGeometry(L, W);
  for (const [k, g] of Object.entries(p)) {
    const q = g.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < q.count; i += 3) {
      a.fromBufferAttribute(q, i), b.fromBufferAttribute(q, i + 1), c.fromBufferAttribute(q, i + 2);
      assert.ok(b.sub(a).cross(c.sub(a)).y >= -1e-6, `${k}: triangle ${i / 3} faces down`);
      assert.ok(q.getY(i) <= RUNWAY_Y + 0.06);
    }
  }
});

test('nothing stands on the runway, the taxiway or in the way of the shelters', () => {
  for (const g of [baseGeometry('blue', L).main, baseGeometry('blue', L).detail]) {
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i), z = q.getZ(i), y = q.getY(i);
      assert.ok(Number.isFinite(x + y + z));
      assert.ok(!(Math.abs(x) < W / 2 + 15 && Math.abs(z) < L / 2 + 120), `on the runway at ${x}, ${z}`);
      assert.ok(Math.abs(x - TAXI.x) > 20, `on the taxiway at ${x}, ${z}`);
      assert.ok(!(x > APRON.x0 && x < 410 && y > RUNWAY_Y + 0.05 && Math.abs(z) < 600), `on the apron at ${x}, ${z}`);
    }
  }
});

test('the open shelters take the widest jet: 20 m across, 6 m high', () => {
  const g = baseGeometry('blue', L).main;
  for (const i of [0, 2, 3, 5, 7])
    for (const [dz, y] of [[0, 1], [-7.5, 2.5], [7.5, 2.5], [-3.5, 6], [3.5, 6], [-10, 2], [10, 2]])
      assert.ok(from(g, [470, y, SHELTERS[i] + dz], [1, 0, 0])[0].distance > 45, `shelter ${i}: blocked at ${dz}, ${y}`);
  // nothing of the porch outside comes through the lining
  for (const y of [0.5, 1.5, 2.5, 3.5]) for (let x = 490; x < 515; x += 1) assert.ok(from(g, [x, y, SHELTERS[0]], [0, 0, -1])[0].distance > 11.6);
  for (const x of [503, 505]) assert.ok(Math.abs(from(g, [x, 2, SHELTERS[0]], [0, 0, -1])[0].distance - from(g, [x + 8, 2, SHELTERS[0]], [0, 0, -1])[0].distance) < 0.02);
  for (const i of [1, 4, 6]) assert.ok(from(g, [470, 2, SHELTERS[i] + 2], [1, 0, 0])[0].distance < 18, `shelter ${i} stands open`);
});

test('the beacon stands on the tower\'s mast; the hangar is open in front and closed behind', () => {
  const g = baseGeometry('blue', L).main;
  const mast = from(g, [TOWER.x, 60, TOWER.z], [0, -1, 0])[0].point.y;
  assert.ok(Math.abs(TOWER.beacon - mast) < 0.4, `mast ${mast}`);
  const open = from(g, [530, 4, -760], [1, 0, 0])[0].distance, shut = from(g, [530, 4, -901], [1, 0, 0])[0].distance;
  for (let z = -923; z < -877; z += 0.13) assert.ok(from(g, [530, 4, z], [1, 0, 0])[0].distance < 18, `a gap between the doors at ${z}`);
  assert.ok(open > 50, `open hangar ${open}`);
  assert.ok(shut < 20, `closed hangar ${shut}`);
});

test('the numbers read for the pilot landing there; the boards count down', () => {
  const g = numberGeometry('09', '27', L), p = g.attributes.position, uv = g.attributes.uv;
  // near end: 0 on the left, its foot towards the landing jet
  assert.equal(Math.floor(uv.getX(0) * 10), 0);
  assert.ok(p.getX(0) < 0 && p.getZ(0) > p.getZ(2));
  assert.equal(Math.floor(uv.getX(12) * 10), 2);
  assert.ok(p.getX(12) > 0 && p.getZ(12) < p.getZ(14));
  const s = signGeometry(L, W), q = s.attributes.position;
  const last = Array.from({ length: q.count / 6 }, (_, i) => i * 6).filter((i) => q.getZ(i) > -L / 2 + 300 && q.getZ(i) < -L / 2 + 310 && s.attributes.normal.getZ(i) > 0.9);
  assert.ok(last.length === 2 && last.every((i) => Math.floor(s.attributes.uv.getX(i) * 10) === 1));
});

test('the glide-slope lights: true to size beside the runway, readable and apart from 4 km', () => {
  assert.deepEqual(papiSize(150), { w: 1, h: 1 });
  const k = papiSize(4000);
  assert.ok(k.w * 1.24 < 9 && k.h * 0.34 > 4);
});

test('every base shares one set of buildings, light enough to draw', () => {
  const a = baseGeometry('blue', L);
  assert.equal(baseGeometry('blue', L), a);
  const tris = [a.main, a.detail, a.glass, a.lit].reduce((n, g) => n + g.attributes.position.count / 3, 0);
  assert.ok(tris < 75000, `${tris} triangles`);
});
