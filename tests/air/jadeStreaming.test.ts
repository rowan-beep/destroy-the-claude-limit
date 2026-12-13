// Streaming the Jade Archipelago's ground round a fast, low jet (src/world/terrainLOD.ts,
// src/world/trees.ts): the terrain tiles ahead are asked for before the jet gets there, tiles it
// has left behind stop holding up the queue, the trees near it are queued among the terrain tiles
// instead of after all of them, and the forest is drawn round where it is looking. Every other map
// streams exactly as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyMapData, activeMap, ISLAND_BY_ID, fromIslandLocal, MapId } from '../../src/world/islands';
import { setMapDimensions } from '../../src/core/constants';
import { refreshGridSize, computeGridRows, GRID_N, HeightGrid } from '../../src/world/heightGrid';
import { refreshTerrainCaches, terrainHeight } from '../../src/world/terrain';
import { refreshCarriers } from '../../src/world/carriers';
import { TerrainLOD } from '../../src/world/terrainLOD';
import { TreeSystem } from '../../src/world/trees';

// (the terrain material draws its textures on a canvas: a stand-in is enough here)
const g = globalThis as unknown as Record<string, unknown>;
g.document ??= {
  createElement: () => ({ width: 0, height: 0, getContext: () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }),
};
g.localStorage ??= { getItem: () => null, setItem() {} };

let clock = 0;
const realNow = performance.now.bind(performance);
function fakeClock(on: boolean): void {
  (performance as unknown as { now: () => number }).now = on ? () => clock : realNow;
}

function useMap(id: MapId): HeightGrid {
  applyMapData(id);
  setMapDimensions(activeMap.sizeNm, activeMap.maxTerrain);
  refreshGridSize();
  refreshTerrainCaches();
  refreshCarriers();
  return new HeightGrid(computeGridRows(terrainHeight, 0, GRID_N));
}

interface Job {
  req: { type: string; cx: number; cz: number; size: number; res?: number };
  p: number;
  cb: (r: unknown) => void;
  cancelled: boolean;
}

/** A worker pool that does `rate` jobs a second, lowest priority number first (chunks are faked from the height grid). */
class SlowPool {
  q: Job[] = [];
  credit = 0;
  constructor(private grid: HeightGrid, private rate: number) {}
  get pending(): number {
    return this.q.filter((j) => !j.cancelled).length;
  }
  submit(req: Job['req'], p: number, cb: Job['cb']) {
    const j: Job = { req, p, cb, cancelled: false };
    this.q.push(j);
    return { cancel: () => (j.cancelled = true), job: j };
  }
  setPriority(j: Job, p: number): void {
    j.p = p;
  }
  tick(dt: number): void {
    this.credit += this.rate * dt;
    while (this.credit >= 1) {
      this.q = this.q.filter((j) => !j.cancelled);
      if (!this.q.length) {
        this.credit = 0;
        return;
      }
      let bi = 0;
      for (let i = 1; i < this.q.length; i++) if (this.q[i].p < this.q[bi].p) bi = i;
      const j = this.q.splice(bi, 1)[0];
      this.credit -= 1;
      if (j.req.type !== 'chunk') continue;
      const r = j.req, vN = (r.res ?? 32) + 1, tot = vN * vN + 4 * vN, h = r.size / 2;
      const mx = this.grid.maxInRect(r.cx - h, r.cz - h, r.cx + h, r.cz + h);
      j.cb({ type: 'chunk', id: 0, positions: new Float32Array(tot * 3), normals: new Float32Array(tot * 3), colors: new Uint8Array(tot * 4), minH: Math.min(-5, mx - 300), maxH: mx });
    }
  }
}

/** The finest level of the visible terrain tiles covering a point. */
function levelAt(lod: TerrainLOD, x: number, z: number): number {
  let best = -1;
  for (const m of lod.group.children as THREE.Mesh[]) {
    if (!m.visible) continue;
    const half = m.geometry.boundingBox!.max.x;
    if (Math.abs(x - m.position.x) <= half && Math.abs(z - m.position.z) <= half) best = Math.max(best, Math.round(Math.log2((activeMap.sizeNm * 1852) / (2 * half))));
  }
  return best;
}

/** Fly across an island at Mach 1, 150 m up, with a pool that cannot keep up; how often the ground 400 m ahead is at full detail. */
function machRun(id: MapId, rate: number): { ahead: number; under: number } {
  const grid = useMap(id);
  fakeClock(true);
  try {
    const pool = new SlowPool(grid, rate);
    const lod = new TerrainLOD(pool as never, grid);
    lod.setQuality({ splitK: 2.7, maxLevel: 10 });
    const isl = id === 'jade' ? ISLAND_BY_ID.mauna : ISLAND_BY_ID.samos;
    const a = fromIslandLocal(isl, -isl.rx * 0.9, 0.15 * isl.ry), b = fromIslandLocal(isl, isl.rx * 0.9, 0.15 * isl.ry);
    const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
    const cam = new THREE.Vector3(a.x, 0, a.z);
    const dt = 1 / 30;
    const place = () => (cam.y = Math.max(0, grid.height(cam.x, cam.z)) + 150);
    place();
    for (let i = 0; i < 400; i++) {
      clock += dt * 1000;
      lod.update(cam);
      pool.tick(dt);
    }
    let ahead = 0, under = 0, n = 0;
    for (let i = 0; i < 30 * 25; i++) {
      clock += dt * 1000;
      cam.addScaledVector(dir, 340 * dt);
      place();
      lod.update(cam);
      pool.tick(dt);
      if (i < 60) continue;
      n++;
      if (levelAt(lod, cam.x + dir.x * 400, cam.z + dir.z * 400) >= 10) ahead++;
      if (levelAt(lod, cam.x, cam.z) >= 10) under++;
    }
    return { ahead: ahead / n, under: under / n };
  } finally {
    fakeClock(false);
  }
}

test('jade: at Mach 1, 150 m over the volcano, the ground 400 m ahead is already at full detail even when the terrain workers fall behind', () => {
  const r = machRun('jade', 30);
  assert.ok(r.under > 0.97, `full detail under the jet ${(r.under * 100).toFixed(0)}% of the time`);
  assert.ok(r.ahead > 0.9, `full detail 400 m ahead ${(r.ahead * 100).toFixed(0)}% of the time`);
});

test('jade: the trees round the camera are queued among the terrain tiles, not after every one of them', () => {
  const grid = useMap('jade');
  const pool = new SlowPool(grid, 0);
  const ts = new TreeSystem(pool as never, new THREE.Scene());
  ts.setRanges(2600, 7000);
  const m = ISLAND_BY_ID.mauna;
  const cam = new THREE.Vector3(m.cx, terrainHeight(m.cx, m.cz) + 150, m.cz + 6000);
  ts.update(cam, new THREE.Vector3(0, 0, -1), 1.0);
  const prios = pool.q.filter((j) => j.req.type === 'trees').map((j) => j.p).sort((a, b) => a - b);
  assert.ok(prios.length > 50);
  // a terrain tile right by the camera is queued at about 0..3, a distant coarse one at 3..5
  assert.ok(prios[0] < 1, `nearest tree cell queued at ${prios[0]}`);
  assert.ok(prios[prios.length - 1] < 6, `farthest tree cell queued at ${prios[prios.length - 1]}`);
});

test('every other map streams its terrain and trees exactly as before (no look-ahead, trees after the terrain)', () => {
  const grid = useMap('triad');
  const pool = new SlowPool(grid, 0);
  const ts = new TreeSystem(pool as never, new THREE.Scene());
  ts.setRanges(2600, 7000);
  const s = ISLAND_BY_ID.samos;
  ts.update(new THREE.Vector3(s.cx, 2000, s.cz), new THREE.Vector3(0, 0, -1), 1.0);
  const prios = pool.q.filter((j) => j.req.type === 'trees').map((j) => j.p);
  assert.ok(prios.length > 50 && Math.min(...prios) >= 50, 'tree cells after every terrain tile');
  assert.ok(pool.q.every((j) => j.req.type !== 'trees' || (j.req as { spacing?: number }).spacing === 30), 'the old 30 m tree grid');
});
