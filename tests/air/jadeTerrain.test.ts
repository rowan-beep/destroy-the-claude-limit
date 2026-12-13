// The Jade Archipelago's terrain (src/world/terrain.ts, terrainGen.ts, islands.ts): taller
// mountains, dense forests of many kinds, runways still flat with open approaches, every
// spawn above the ground, the renderer's ground the same as the collision ground, no NaN.
// And every other map exactly as it was before the Jade work (fixtures/nonJadeTerrain.json
// was computed by the code before it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyMapData, activeMap, ISLANDS, ISLAND_BY_ID, AIRFIELDS, MapId, fromIslandLocal, ROLES } from '../../src/world/islands';
import { setMapDimensions, MAP_HALF, NM } from '../../src/core/constants';
import { refreshGridSize } from '../../src/world/heightGrid';
import { refreshTerrainCaches, terrainHeight, terrainInfo, TerrainInfo } from '../../src/world/terrain';
import { refreshCarriers } from '../../src/world/carriers';
import { buildChunk, buildTrees, TREE_STRIDE, JADE_TREE_STRIDE } from '../../src/world/terrainGen';
import { groundSurface } from '../../src/world/ground';
import { OASES } from '../../src/world/desert';
import base from './fixtures/nonJadeTerrain.json';

function useMap(id: MapId): void {
  applyMapData(id);
  setMapDimensions(activeMap.sizeNm, activeMap.maxTerrain);
  refreshGridSize();
  refreshTerrainCaches();
  refreshCarriers();
}

// ---- the same sample points the fixture was computed at ----
function samplePoints(): [number, number][] {
  const pts: [number, number][] = [];
  for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) pts.push([-MAP_HALF + (i + 0.37) * ((2 * MAP_HALF) / 20), -MAP_HALF + (j + 0.61) * ((2 * MAP_HALF) / 20)]);
  for (const isl of ISLANDS) for (let k = 0; k < 30; k++) {
    const a = k * 2.39996, r = Math.sqrt((k + 0.5) / 30) * Math.max(isl.rx, isl.ry) * 1.2;
    pts.push([isl.cx + Math.cos(a) * r, isl.cz + Math.sin(a) * r]);
  }
  for (const f of AIRFIELDS) for (let k = 0; k < 6; k++) pts.push([f.x + (k - 2.5) * 700 * f.ax, f.z + (k - 2.5) * 700 * f.az]);
  return pts;
}
function treeCells(id: string): [number, number][] {
  const out: [number, number][] = [];
  for (const isl of ISLANDS.slice(0, 3)) for (const [du, dv] of [[0, 0], [0.3, 0.2], [-0.4, -0.1]]) out.push([Math.round((isl.cx + du * isl.rx) / 1024) * 1024, Math.round((isl.cz + dv * isl.ry) / 1024) * 1024]);
  if (id === 'dune') for (const o of OASES.slice(0, 4)) out.push([Math.round(o.x / 1024) * 1024, Math.round(o.z / 1024) * 1024]);
  return out;
}
function chunkSpots(): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const isl of ISLANDS.slice(0, 3)) for (const size of [145, 1158]) out.push([isl.cx + 0.2 * isl.rx, isl.cz - 0.15 * isl.ry, size]);
  return out;
}

const B = base as Record<string, { heights: number[]; trees: [number, number][]; chunks: [number, number, number][] }>;

for (const id of ['triad', 'frost', 'dune', 'ocean'] as MapId[]) {
  test(`${id}: terrain heights, trees and ground colours are exactly what they were before the Jade work`, () => {
    useMap(id);
    const want = B[id];
    const pts = samplePoints();
    assert.equal(pts.length, want.heights.length);
    let worst = 0;
    for (let i = 0; i < pts.length; i++) worst = Math.max(worst, Math.abs(terrainHeight(pts[i][0], pts[i][1]) - want.heights[i]));
    assert.ok(worst < 0.002, `heights differ by up to ${worst} m`);
    const spacing = id === 'dune' ? 13 : 30;
    treeCells(id).forEach(([cx, cz], i) => {
      const t = buildTrees({ type: 'trees', id: 1, cx, cz, size: 1024, spacing });
      let sum = 0;
      for (let k = 0; k < t.data.length; k++) sum += t.data[k] * ((k % 7) + 1);
      assert.equal(t.count, want.trees[i][0], `tree count in cell ${cx},${cz}`);
      assert.ok(Math.abs(sum - want.trees[i][1]) <= 0.2 + Math.abs(want.trees[i][1]) * 1e-6, `tree placement in cell ${cx},${cz}`);
    });
    chunkSpots().forEach(([cx, cz, size], i) => {
      const c = buildChunk({ type: 'chunk', id: 1, cx, cz, size, res: 32, skirt: 15 });
      let col = 0, nrm = 0, pos = 0;
      for (let k = 0; k < c.colors.length; k++) col += c.colors[k] * ((k % 4) + 1);
      for (let k = 0; k < c.normals.length; k++) nrm += c.normals[k] * ((k % 3) + 1);
      for (let k = 0; k < c.positions.length; k++) pos += c.positions[k];
      assert.equal(c.mats, undefined, 'only Jade chunks carry ground materials');
      assert.equal(c.shell, undefined, 'only Jade chunks carry a canopy roof');
      assert.ok(Math.abs(col - want.chunks[i][0]) <= 64, `chunk colours at ${cx},${cz} (${size} m): ${col} vs ${want.chunks[i][0]}`);
      assert.ok(Math.abs(nrm - want.chunks[i][1]) < 0.01, `chunk normals at ${cx},${cz}`);
      assert.ok(Math.abs(pos - want.chunks[i][2]) < 0.5, `chunk heights at ${cx},${cz}`);
    });
  });
}

/** highest point of an island, on a 60 m lattice */
function peakOf(id: string): number {
  const isl = ISLAND_BY_ID[id];
  const R = Math.max(isl.rx, isl.ry) * 1.1;
  let best = -1e9;
  for (let z = isl.cz - R; z <= isl.cz + R; z += 120) for (let x = isl.cx - R; x <= isl.cx + R; x += 120) best = Math.max(best, terrainHeight(x, z));
  // refine round the best point
  return best;
}

test('jade: the mountains are far taller (Mauna Jade over 14,000 ft) and still under the map ceiling', () => {
  useMap('jade');
  const mauna = peakOf('mauna');
  assert.ok(mauna > 4300 && mauna < activeMap.maxTerrain, `Mauna Jade ${mauna.toFixed(0)} m`);
  assert.ok(peakOf('kahiki') > 3000, 'Kahiki over 3,000 m');
  assert.ok(peakOf('tamaru') > 2300, 'Tamaru over 2,300 m');
  for (const id of ['nalu', 'ahi']) assert.ok(peakOf(id) > 1800, `${id} over 1,800 m`);
  // (the Needles island was taken off the map at the owner's request)
  assert.ok(!ISLANDS.some((i) => i.id === 'needles'), 'no Needles island');
  // nothing anywhere above the ceiling the line-of-sight code assumes
  let top = -1e9;
  for (let z = -MAP_HALF; z <= MAP_HALF; z += 300) for (let x = -MAP_HALF; x <= MAP_HALF; x += 300) top = Math.max(top, terrainHeight(x, z));
  assert.ok(top < activeMap.maxTerrain, `highest point ${top.toFixed(0)} m, ceiling ${activeMap.maxTerrain} m`);
});

test('jade: every runway is flat and level, its apron paved, and the collision ground is the runway', () => {
  useMap('jade');
  for (const f of AIRFIELDS) {
    for (let a = -f.length / 2 - 100; a <= f.length / 2 + 100; a += 50) {
      for (let c = -f.width; c <= f.width; c += 10) {
        const x = f.x + f.ax * a + f.rxv * c, z = f.z + f.az * a + f.rzv * c;
        const h = terrainHeight(x, z);
        assert.ok(Math.abs(h - f.elev) < 0.05, `${f.id}: ground ${h.toFixed(2)} m at ${a},${c} (field ${f.elev} m)`);
        if (Math.abs(a) < f.length / 2 && Math.abs(c) < f.width / 2) assert.equal(groundSurface(x, z).kind, 'runway');
      }
    }
    // the field's flat ground round it: level within a metre for 800 m to the hangar side
    for (let a = -f.length / 2; a <= f.length / 2; a += 300) {
      for (let c = -300; c <= 800; c += 100) {
        const x = f.x + f.ax * a + f.rxv * c, z = f.z + f.az * a + f.rzv * c;
        assert.ok(Math.abs(terrainHeight(x, z) - f.elev) < 1, `${f.id}: apron ground at ${a},${c}`);
      }
    }
  }
});

test('jade: both approaches to every runway stay clear: the ground under a 2.3 degree plane, well below the 3 degree glideslope, for 10 NM', () => {
  useMap('jade');
  const tan3 = Math.tan((3 * Math.PI) / 180);
  const tanClear = Math.tan((2.3 * Math.PI) / 180);
  for (const f of AIRFIELDS) {
    for (const end of [-1, 1]) {
      for (let d = 300; d <= 10 * NM; d += 150) {
        for (const c of [-300, 0, 300]) {
          const a = end * (f.length / 2 + d);
          const x = f.x + f.ax * a + f.rxv * c, z = f.z + f.az * a + f.rzv * c;
          const h = terrainHeight(x, z);
          const gs = f.elev + tan3 * d;
          assert.ok(h <= f.elev + 1 + tanClear * d, `${f.id} ${end > 0 ? 'far' : 'near'} end: ground ${h.toFixed(0)} m at ${d} m out (glideslope ${gs.toFixed(0)} m)`);
        }
      }
    }
  }
});

test('jade: every mode spawns and patrols above the high ground', () => {
  useMap('jade');
  // the lowest air spawn any mode uses is the fight altitude less 800 m (ffa: mapAlt(6400) - 650 - 150)
  const lowest = activeMap.fightAlt - 800;
  assert.ok(lowest > activeMap.maxTerrain + 300, `lowest spawn ${lowest} m, highest ground ${activeMap.maxTerrain} m`);
  // and over the arena itself, right above the volcano's summit
  const arena = ROLES.arena;
  let top = 0;
  for (let z = arena.cz - 20000; z <= arena.cz + 20000; z += 250) for (let x = arena.cx - 20000; x <= arena.cx + 20000; x += 250) top = Math.max(top, terrainHeight(x, z));
  assert.ok(lowest > top + 400, `arena summit ${top.toFixed(0)} m`);
  // each side's runway is on its home island
  assert.equal(ROLES.duelBlue.island, ROLES.blueHome.id);
  assert.equal(ROLES.duelRed.island, ROLES.redHome.id);
});

test('jade: the ground the renderer draws is the ground the jets collide with, with no NaN anywhere', () => {
  useMap('jade');
  const spots: [number, number, number][] = [];
  for (const id of ['mauna', 'kahiki', 'tamaru', 'tuaha', 'nalu', 'kaluna', 'mesa']) {
    const isl = ISLAND_BY_ID[id];
    for (const [u, v] of [[0, 0], [0.4, 0.3], [-0.5, -0.2], [0.85, 0]]) {
      const p = fromIslandLocal(isl, u * isl.rx, v * isl.ry);
      spots.push([p.x, p.z, 145], [p.x, p.z, 1158]);
    }
  }
  let shells = 0;
  for (const [cx, cz, size] of spots) {
    const c = buildChunk({ type: 'chunk', id: 1, cx, cz, size, res: 32, skirt: 15 });
    const vN = 33;
    for (let k = 0; k < c.positions.length; k++) assert.ok(Number.isFinite(c.positions[k]) && Number.isFinite(c.normals[k]), 'finite mesh');
    assert.ok(c.mats && c.mats.length === c.colors.length, 'Jade chunks carry their ground materials');
    if (c.shell) {
      // the forest's roof: at most ~25 m over the ground, or tucked under it where there is no forest
      assert.equal(c.shell.length, vN * vN);
      for (let k = 0; k < vN * vN; k++) {
        const d = c.shell[k] - c.positions[k * 3 + 1];
        assert.ok(Number.isFinite(d) && d >= -8.01 && d <= 25, `canopy roof ${d} m over the ground`);
      }
      shells++;
    }
    for (let j = 0; j < vN; j += 4) {
      for (let i = 0; i < vN; i += 4) {
        const k = (j * vN + i) * 3;
        const x = c.positions[k] + cx, z = c.positions[k + 2] + cz;
        const h = terrainHeight(x, z);
        assert.ok(Math.abs(c.positions[k + 1] - h) < 1e-3, `mesh ${c.positions[k + 1]} vs terrain ${h} at ${x},${z}`);
        const g = groundSurface(x, z);
        if (g.kind === 'terrain') assert.ok(Math.abs(g.h - h) < 1e-3, 'collision ground = drawn ground');
      }
    }
  }
  assert.ok(shells > 5, 'the forested tiles carry a canopy roof');
  // the height function itself, everywhere on the map
  let n = 0;
  for (let z = -MAP_HALF; z <= MAP_HALF; z += 997) for (let x = -MAP_HALF; x <= MAP_HALF; x += 1013) {
    const h = terrainHeight(x, z);
    assert.ok(Number.isFinite(h), `terrain at ${x},${z}`);
    n++;
  }
  assert.ok(n > 20000);
});

test('jade: real forests (thousands of trees a square kilometre), every kind of tree, all standing on the ground', () => {
  useMap('jade');
  const info: TerrainInfo = { h: 0, island: null, inland: 0, field: 0 };
  const kinds = new Set<number>();
  let lowCrowns = 0, lowCells = 0;
  for (const id of ['mauna', 'kahiki', 'tamaru', 'nalu']) {
    const isl = ISLAND_BY_ID[id];
    for (const [u, v] of [[0.62, 0.1], [-0.55, 0.3], [0.3, -0.62], [0.15, 0.2], [-0.2, -0.1], [0.05, 0.05]]) {
      const p = fromIslandLocal(isl, u * isl.rx, v * isl.ry);
      const cx = Math.round(p.x / 1024) * 1024, cz = Math.round(p.z / 1024) * 1024;
      const t = buildTrees({ type: 'trees', id: 1, cx, cz, size: 1024, spacing: 10 });
      terrainInfo(cx, cz, info);
      if (info.h > 20 && info.h < 700 && info.field === 0) {
        for (let i = 0; i < t.count; i++) lowCrowns += t.data[i * (t.stride ?? TREE_STRIDE) + 5] === 13 ? 8 : 1;
        lowCells++;
      }
      let prev = -1;
      const st = t.stride ?? TREE_STRIDE;
      assert.equal(st, JADE_TREE_STRIDE);
      for (let i = 0; i < t.count; i++) {
        const b = i * st;
        const x = t.data[b] + cx, y = t.data[b + 1], z = t.data[b + 2] + cz;
        kinds.add(t.data[b + 5]);
        assert.ok(Number.isFinite(x + y + z + t.data[b + 3] + t.data[b + 4] + t.data[b + 7] + t.data[b + 8]), 'finite tree');
        // (only the jungle patches lean with the slope, and never further than 0.8)
        if (t.data[b + 5] !== 13) assert.ok(t.data[b + 7] === 0 && t.data[b + 8] === 0);
        else assert.ok(Math.hypot(t.data[b + 7], t.data[b + 8]) <= 0.8001);
        assert.ok(t.data[b + 3] > 0.2 && t.data[b + 3] < 2.5, 'tree scale');
        // sorted by their level-of-detail number (the far rings draw a prefix of each cell)
        assert.ok(t.data[b + 6] >= prev);
        prev = t.data[b + 6];
        if (i % 7 === 0) {
          const h = terrainHeight(x, z);
          assert.ok(h > 1, 'no trees in the sea');
          assert.ok(y <= h - 1.1 && y > h - 6, `tree base ${y.toFixed(1)} m on ground ${h.toFixed(1)} m`);
        }
      }
    }
  }
  assert.ok(lowCells > 0);
  // the old forest was ~700 trees per km^2 (30 m grid), each one crown; now the jungle roof is merged
  // patches of eight crowns each (kind 13) with the single trees among them
  assert.ok(lowCrowns / lowCells > 6000, `${Math.round(lowCrowns / lowCells)} crowns per km2 in the lowland forest`);
  // palms, rainforest, tree ferns, pandanus, pines, conifers, montane broadleaves, shrubs, jungle patches
  for (const k of [4, 5, 6, 7, 9, 10, 11, 12, 13]) assert.ok(kinds.has(k), `tree kind ${k} grows somewhere`);
});
