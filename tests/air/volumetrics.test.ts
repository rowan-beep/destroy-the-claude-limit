// The volumetric clouds and smoke: where the clouds are (src/world/cloudMap.ts), the pieces a smoke trail
// is drawn from (src/render/trails.ts) and the balls of smoke (src/render/particles.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CELL, Cloud, cloudsInCell, CloudMap, drawCloudMap, MAP_RES, MAP_SIZE, TOWER_KM } from '../../src/world/cloudMap';
import { deckFor, WEATHER_PRESETS, WeatherKind } from '../../src/world/weather';
import { TrailRenderer, TrailStyle } from '../../src/render/trails';
import { ParticleSystem } from '../../src/render/particles';
import { rayMatrix } from '../../src/render/cloudVolume';

const KINDS = ['clear', 'cloudy', 'overcast', 'rain', 'storm', 'snow'] as WeatherKind[];

function field(kind: WeatherKind, r = 5): Cloud[] {
  const w = { ...WEATHER_PRESETS[kind] }, out: Cloud[] = [];
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) out.push(...cloudsInCell(i, j, w, deckFor(w)));
  return out;
}
function mapOf(clouds: Cloud[]): { map: CloudMap; steps: number } {
  const g = drawCloudMap(clouds, 0, 0);
  for (let steps = 1; ; steps++) {
    const s = g.next();
    if (s.done) return { map: s.value, steps };
  }
}

test('the same clouds stand in the same place every time, and more of them under a cloudier sky', () => {
  assert.deepEqual(field('cloudy', 2), field('cloudy', 2));
  assert.ok(field('cloudy').length > field('clear').length * 2);
  assert.ok(field('clear').length > 0);
});

test('only a storm has towers, and they stand on its deck', () => {
  for (const k of KINDS) {
    const towers = field(k).filter((c) => c.tower);
    assert.equal(towers.length > 0, k === 'storm', k);
    for (const t of towers) {
      assert.equal(t.base, deckFor(WEATHER_PRESETS[k]).base);
      assert.ok(t.height / 1000 > TOWER_KM && t.base + t.height <= 10500 + 1e-6);
    }
    // (the shader tells a tower from a cumulus by its height)
    for (const c of field(k)) if (!c.tower) assert.ok(c.height / 1000 < TOWER_KM, `${k} ${c.height}`);
  }
});

test('the map holds every cloud: inside at its middle, with its base, and nothing but clean numbers', () => {
  const clouds = field('storm'), { map, steps } = mapOf(clouds);
  assert.ok(map.data.every((v) => Number.isFinite(v)));
  // (drawn in many small shares, so no one frame pays for it)
  assert.ok(steps > 8, `${steps} shares`);
  const at = (x: number, z: number) => (Math.floor(((z + MAP_SIZE / 2) / MAP_SIZE) * MAP_RES) * MAP_RES + Math.floor(((x + MAP_SIZE / 2) / MAP_SIZE) * MAP_RES)) * 4;
  for (const c of clouds) {
    if (Math.abs(c.x) > MAP_SIZE / 2 - 1000 || Math.abs(c.z) > MAP_SIZE / 2 - 1000) continue;
    const o = at(c.x, c.z);
    assert.ok(map.data[o] > 0.25, `inside ${map.data[o]}`);
    assert.equal(map.data[o + 3], 0);
    if (c.tower) assert.ok(map.data[o + 2] > TOWER_KM, 'a tower stands through the small clouds round it');
    assert.ok(map.low <= c.base && map.high >= c.base + c.height);
  }
});

test('the way to the nearest cloud is never too long (a ray must not leap over one)', () => {
  const clouds = field('cloudy', 3), { map } = mapOf(clouds), T = MAP_SIZE / MAP_RES;
  const inside: [number, number][] = [];
  for (let j = 0; j < MAP_RES; j++) for (let i = 0; i < MAP_RES; i++) if (map.data[(j * MAP_RES + i) * 4 + 3] === 0) inside.push([i, j]);
  assert.ok(inside.length > 100);
  for (let k = 0; k < 300; k++) {
    const i = (k * 7919) % MAP_RES, j = (k * 104729) % MAP_RES;
    let near = Infinity;
    for (const [a, b] of inside) near = Math.min(near, Math.hypot(a - i, b - j));
    // (counted in steps between texels: up to 8 % over the straight line, which the shader's margin covers near clouds)
    const said = map.data[(j * MAP_RES + i) * 4 + 3], real = Math.min(60, (near * T) / 1000);
    assert.ok(said <= real * 1.09 + 1e-3, `${said} km, really ${real}`);
  }
});

test('an empty sky makes an empty map', () => {
  const { map } = mapOf([]);
  assert.equal(map.high, 0);
  assert.equal(map.low, 0);
});

test('far off the theater there are no clouds', () => {
  const w = { ...WEATHER_PRESETS.cloudy };
  assert.equal(cloudsInCell(Math.ceil(2e6 / CELL), 0, w, deckFor(w)).length, 0);
});

const style: TrailStyle = { width0: 1, width1: 8, life: 20, color: new THREE.Color(1, 1, 1), alpha: 0.6, spacing: 10 };

test('the pieces of a trail join without a gap: each ends where, as wide and as it turns as the next begins', () => {
  const r = new TrailRenderer(500), t = r.create(style), p = new THREE.Vector3();
  for (let i = 0; i < 200; i++) {
    p.set(Math.sin(i * 0.05) * 300, 1000 + i, i * 9);
    t.add(p, i / 30);
  }
  r.update(200 / 30, new THREE.Vector3(0, 1000, 0));
  const g = r.mesh.geometry as THREE.InstancedBufferGeometry, n = g.instanceCount;
  assert.equal(n, t.xs.length - 1);
  assert.equal(g.drawRange.count, 36);
  const get = (name: string, i: number) => {
    const a = g.getAttribute(name);
    return [0, 1, 2, 3].slice(0, a.itemSize).map((k) => a.getComponent(i, k));
  };
  for (let i = 0; i + 1 < n; i++) {
    assert.deepEqual(get('iB', i), get('iA', i + 1), `end ${i}`);
    assert.deepEqual(get('iTanB', i), get('iTanA', i + 1), `plane ${i}`);
    assert.equal(get('iAlong', i)[1], get('iAlong', i + 1)[0]);
  }
  for (let i = 0; i < n; i++) {
    const [x, y, z, w] = get('iTanA', i);
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-5 && w >= 0 && w <= 0.61);
  }
  // older smoke is wider
  assert.ok(get('iA', 0)[3] > get('iB', n - 1)[3]);
});

test('trails end cleanly: nothing is drawn once they are gone, and never more than there is room for', () => {
  const r = new TrailRenderer(50), eye = new THREE.Vector3();
  for (let k = 0; k < 4; k++) {
    const t = r.create(style);
    for (let i = 0; i < 40; i++) t.add(new THREE.Vector3(i * 12, 0, k * 50), 0);
    t.emitting = false;
  }
  r.update(0.1, eye);
  const g = r.mesh.geometry as THREE.InstancedBufferGeometry;
  assert.ok(g.instanceCount > 0 && g.instanceCount <= 50);
  r.update(100, eye);
  assert.equal(r.trails.length, 0);
  assert.equal(g.instanceCount, 0);
  assert.equal(g.drawRange.count, 0);
});

test('smoke balls are drawn farthest first', () => {
  const s = new ParticleSystem(200, null, false, 14), eye = new THREE.Vector3(100, 50, -30);
  const c0 = new THREE.Color(1, 1, 1);
  for (let i = 0; i < 150; i++) s.spawn({ x: ((i * 7919) % 997) - 500, y: ((i * 31) % 97) * 3, z: ((i * 104729) % 991) - 500, life: 5, size0: 2, size1: 5, c0, a0: 0.5 });
  s.update(0.01, eye);
  const g = (s as unknown as { body: THREE.Mesh }).body.geometry as THREE.InstancedBufferGeometry, at = g.getAttribute('iPos');
  const o = (s as unknown as { body: THREE.Mesh }).body.position;
  let last = Infinity;
  for (let i = 0; i < g.instanceCount; i++) {
    const d = Math.hypot(at.getX(i) + o.x - eye.x, at.getY(i) + o.y - eye.y, at.getZ(i) + o.z - eye.z);
    assert.ok(d <= last + 0.2, `${i}: ${d} after ${last}`);
    last = d;
  }
  assert.equal(g.instanceCount, 150);
});

test('rays go where the camera looks, whatever way depth is stored', () => {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 1.7e6);
  const v = new THREE.Vector4(0.4, -0.7, 0, 1).applyMatrix4(rayMatrix(cam));
  const back = new THREE.Vector3(v.x, v.y, v.z).multiplyScalar(500).applyMatrix4(cam.projectionMatrix);
  assert.ok(Math.abs(back.x - 0.4) < 1e-6 && Math.abs(back.y + 0.7) < 1e-6);
});

test('the samples of a few frames in a row fill the step evenly, so no ripples stay in the clouds', async () => {
  const { stepShift } = await import('../../src/render/cloudVolume');
  for (const n of [4, 8, 16]) for (let from = 0; from + n <= 64; from += n) {
    const s = Array.from({ length: n }, (_, i) => stepShift(from + i)).sort((a, b) => a - b);
    assert.ok(s[0] >= 0 && s[n - 1] < 1);
    for (let i = 0; i < n; i++) assert.ok(Math.abs((s[(i + 1) % n] - s[i] + 1) % 1 - 1 / n) < 1e-9, `${n} frames from ${from}`);
  }
});
