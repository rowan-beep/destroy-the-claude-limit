// The Jade Archipelago's far forest ring drawn as impostors (treeImpostors.ts): one quad per tree past
// the near range instead of its far shape, the same trees in the same places, far fewer triangles;
// every other map keeps exactly the tree meshes it had.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { applyMapData, activeMap, ISLAND_BY_ID, fromIslandLocal } from '../../src/world/islands';
import { setMapDimensions } from '../../src/core/constants';
import { refreshGridSize } from '../../src/world/heightGrid';
import { refreshTerrainCaches, terrainHeight } from '../../src/world/terrain';
import { handleRequest } from '../../src/world/terrainGen';
import { TreeSystem } from '../../src/world/trees';
import { buildTropicTree } from '../../src/world/tropicTrees';
import { impostorStyle, measureFarShape } from '../../src/world/treeImpostors';

function useMap(id: 'jade' | 'triad'): void {
  applyMapData(id);
  setMapDimensions(activeMap.sizeNm, activeMap.maxTerrain);
  refreshGridSize();
  refreshTerrainCaches();
}

/** a worker pool that does every job at once, on this thread */
const pool = {
  submit(req: Record<string, unknown>, _p: number, cb: (r: unknown) => void) {
    cb(handleRequest({ ...req, id: 1 } as never));
    return { cancel() {}, job: {} };
  },
  setPriority() {},
  tick() {},
};

function trisOf(scene: THREE.Scene): number {
  let t = 0;
  for (const o of scene.children) {
    const im = o as THREE.InstancedMesh;
    if (im.isInstancedMesh && im.visible !== false) t += (im.geometry.attributes.position.count / 3) * im.count;
  }
  return t;
}

test('impostors: each species has its silhouette and its far shape\'s size and colours', () => {
  useMap('jade');
  assert.equal(impostorStyle(9), impostorStyle(10), 'pines and firs: the same dark cone');
  assert.notEqual(impostorStyle(9), impostorStyle(6));
  assert.notEqual(impostorStyle(4), impostorStyle(6), 'a palm is not a round crown');
  for (const k of [4, 6, 9, 10, 11, 12, 13]) {
    const g = buildTropicTree(k, true);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    const m = measureFarShape(g);
    assert.ok(Math.abs(m.h - (b.max.y - Math.min(0, b.min.y))) < 1e-6, `kind ${k} height`);
    assert.ok(m.w >= b.max.x - b.min.x - 1e-6 && m.w < 2 * Math.hypot(b.max.x - b.min.x, b.max.z - b.min.z), `kind ${k} width`);
    assert.ok(m.crownBase >= 0 && m.crownBase < 0.9, `kind ${k} crown base ${m.crownBase}`);
    assert.ok(m.foliage.g > m.foliage.r, `kind ${k} foliage is green`);
  }
  // the pines stay dark (darker than a canopy tree)
  const pine = measureFarShape(buildTropicTree(9, true)).foliage, canopy = measureFarShape(buildTropicTree(6, true)).foliage;
  assert.ok(pine.g < canopy.g * 1.05, 'dark pines');
});

test('impostors: the far ring of the Jade forest is quads, only past the near range, at a fraction of the triangles', () => {
  useMap('jade');
  const m = ISLAND_BY_ID.mauna;
  const p = fromIslandLocal(m, 0.6 * m.rx, 0.1 * m.ry);
  const cam = new THREE.Vector3(p.x, terrainHeight(p.x, p.z) + 150, p.z);
  const look = new THREE.Vector3(1, -0.15, 0).normalize();
  const scene = new THREE.Scene();
  const ts = new TreeSystem(pool as never, scene);
  ts.setRanges(2600, 7000);
  ts.update(cam, look, 1.0);
  (ts as unknown as { rebuild(c: THREE.Vector3): void }).rebuild(cam);
  const st = ts.stats;
  assert.ok(st.impostors > 2000, `${st.impostors} impostors`);
  const imp = (ts as unknown as { imp: { mesh: THREE.InstancedMesh } }).imp.mesh;
  const kinds = imp.geometry.getAttribute('iKind').array as Float32Array;
  const mat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  let near = 0;
  for (let i = 0; i < imp.count; i++) {
    imp.getMatrixAt(i, mat);
    pos.setFromMatrixPosition(mat).add(imp.position);
    const d = Math.hypot(pos.x - cam.x, pos.z - cam.z);
    // (the visible set is centred where the camera was: the jungle patches from 0.42 of the near range, the rest from all of it)
    const from = kinds[i] === 13 ? 0.42 * 2600 : 2600;
    if (d < from - 1) near++;
  }
  assert.equal(near, 0, 'no impostor inside its range');
  const withImp = trisOf(scene);
  // the same view drawn with the far shapes only
  (ts as unknown as { imp: unknown }).imp = null;
  imp.count = 0;
  (ts as unknown as { rebuild(c: THREE.Vector3): void }).rebuild(cam);
  const without = trisOf(scene);
  assert.ok(withImp < without * 0.85, `tree triangles ${Math.round(withImp / 1000)}k with impostors, ${Math.round(without / 1000)}k without`);
});

test('impostors: every other map keeps exactly its tree meshes (no impostors)', () => {
  useMap('triad');
  const scene = new THREE.Scene();
  const ts = new TreeSystem(pool as never, scene);
  ts.setRanges(2600, 7000);
  assert.equal(ts.stats.impostors, 0);
  // four species there, a near and a far mesh each, nothing more
  assert.equal(scene.children.length, 8);
  assert.ok(scene.children.every((o) => (o as THREE.InstancedMesh).isInstancedMesh && (o as THREE.InstancedMesh).geometry.attributes.position.count > 6));
  useMap('jade');
});
