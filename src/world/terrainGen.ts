// Pure chunk / tree / grid builders. Runs inside the terrain workers, and on
// the main thread as a fallback when workers are unavailable.

import { terrainInfo, surfaceColor, treeDensity, treeKind, treeScale, TerrainInfo, SurfaceColor, terrainHeight, jadeHabitat, jadePattern, jadeTreeFill, jadePatchHere, jadeCanopyTop } from './terrain';
import { smoothstep } from '../core/math';
import { activeMap } from './islands';
import { computeGridRows, GRID_SPACING } from './heightGrid';
import { MAP_HALF } from '../core/constants';
import { hash2f } from '../core/rng';

export interface ChunkRequest {
  type: 'chunk';
  id: number;
  cx: number;
  cz: number;
  size: number;
  res: number;
  skirt: number;
}

export interface TreeRequest {
  type: 'trees';
  id: number;
  cx: number;
  cz: number;
  size: number;
  spacing: number;
}

export interface GridRequest {
  type: 'grid';
  id: number;
  r0: number;
  r1: number;
}

/** Fine heights for the coastal cells of the height grid (k x k samples in each cell). */
export interface ShoreRequest {
  type: 'shore';
  id: number;
  /** grid cell (i, j) pairs */
  cells: Int32Array;
  k: number;
}

export type GenRequest = ChunkRequest | TreeRequest | GridRequest | ShoreRequest;

export interface ChunkResult {
  type: 'chunk';
  id: number;
  positions: Float32Array;
  normals: Float32Array;
  colors: Uint8Array;
  /** Jade only: rock, sand, grass and snow weights per vertex (the shader's close-up ground textures) */
  mats?: Uint8Array;
  /** Jade only, where the tile has thick forest: the canopy roof's height per grid vertex (vN x vN; below the ground where there is none) */
  shell?: Float32Array;
  minH: number;
  maxH: number;
}

export interface TreeResult {
  type: 'trees';
  id: number;
  /**
   * stride TREE_STRIDE: x, y, z (relative to cell centre), scale, rotY, kind, lodRand; Jade's
   * stride is JADE_TREE_STRIDE, adding the ground's slope (dh/dx, dh/dz) the jungle patches lean to
   */
  data: Float32Array;
  count: number;
  /** floats per tree (TREE_STRIDE unless given) */
  stride?: number;
}

export interface GridResult {
  type: 'grid';
  id: number;
  r0: number;
  r1: number;
  data: Float32Array;
}

export interface ShoreResult {
  type: 'shore';
  id: number;
  cells: Int32Array;
  k: number;
  /** per cell, k x k heights (row by row, z then x) */
  data: Float32Array;
}

export type GenResult = ChunkResult | TreeResult | GridResult | ShoreResult;

export const TREE_STRIDE = 7;
export const JADE_TREE_STRIDE = 9;
/** Jade: the grid (m) the merged jungle patches (kind 13, ~34 m across) are laid on, edge to edge */
const PATCH_STEP = 26;

const info: TerrainInfo = { h: 0, island: null, inland: 0, field: 0 };
const info0: TerrainInfo = { h: 0, island: null, inland: 0, field: 0 };
/** (Jade) each chunk vertex's terrain, kept from the heights pass for the colours */
const infos: TerrainInfo[] = [];
const col: SurfaceColor = { r: 0, g: 0, b: 0, f: 0 };

export function buildChunk(req: ChunkRequest): ChunkResult {
  const { cx, cz, size, res, skirt } = req;
  const step = size / res;
  const vN = res + 1;
  const sN = res + 3; // with a one-sample border for normals
  const x0 = cx - size / 2;
  const z0 = cz - size / 2;

  const hs = new Float32Array(sN * sN);
  // (Jade: the ring of border samples only; each vertex's own height comes with its terrainInfo
  // below, instead of the whole terrain being worked out twice)
  const jade = activeMap.id === 'jade';
  for (let j = 0; j < sN; j++) {
    const z = z0 + (j - 1) * step;
    for (let i = 0; i < sN; i++) {
      if (jade && j > 0 && j < sN - 1 && i > 0 && i < sN - 1) continue;
      hs[j * sN + i] = terrainHeight(x0 + (i - 1) * step, z);
    }
  }
  if (jade) {
    for (let j = 0; j < vN; j++) for (let i = 0; i < vN; i++) hs[(j + 1) * sN + i + 1] = terrainInfo(x0 + i * step, z0 + j * step, infos[j * vN + i] ??= { h: 0, island: null, inland: 0, field: 0 }).h;
  }

  const skirtCount = 4 * vN;
  const total = vN * vN + skirtCount;
  const positions = new Float32Array(total * 3);
  const normals = new Float32Array(total * 3);
  // RGB, and A: how much of the ground lies under trees (the forest floor's shade)
  const colors = new Uint8Array(total * 4);
  const mats = jade ? new Uint8Array(total * 4) : undefined;
  const shell = jade ? new Float32Array(vN * vN) : undefined;
  let anyShell = false;
  let minH = Infinity, maxH = -Infinity;

  for (let j = 0; j < vN; j++) {
    for (let i = 0; i < vN; i++) {
      const si = i + 1, sj = j + 1;
      const x = x0 + i * step;
      const z = z0 + j * step;
      const info = jade ? infos[j * vN + i] : terrainInfo(x, z, info0);
      const h = info.h;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
      const hl = hs[sj * sN + si - 1];
      const hr = hs[sj * sN + si + 1];
      const hd = hs[(sj - 1) * sN + si];
      const hu = hs[(sj + 1) * sN + si];
      let nx = hl - hr, ny = 2 * step, nz = hd - hu;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const grad = Math.sqrt(nx * nx + nz * nz) / Math.max(ny, 1e-3);
      const slope = Math.min(1, grad / 1.5);
      surfaceColor(x, z, info, slope, col);
      const k = (j * vN + i) * 3;
      positions[k] = x - cx;
      positions[k + 1] = h;
      positions[k + 2] = z - cz;
      normals[k] = nx;
      normals[k + 1] = ny;
      normals[k + 2] = nz;
      const kc = (j * vN + i) * 4;
      colors[kc] = Math.min(255, col.r * 255);
      colors[kc + 1] = Math.min(255, col.g * 255);
      colors[kc + 2] = Math.min(255, col.b * 255);
      colors[kc + 3] = Math.min(255, (col.f ?? 0) * 255);
      if (shell) {
        const top = jadeCanopyTop(x, z, h, col.f ?? 0);
        shell[j * vN + i] = top > 1 ? h + top : h - 8;
        if (top > 1) anyShell = true;
      }
      if (mats) {
        mats[kc] = Math.min(255, (col.mRock ?? 0) * 255);
        mats[kc + 1] = Math.min(255, (col.mSand ?? 0) * 255);
        mats[kc + 2] = Math.min(255, (col.mGrass ?? 0) * 255);
        mats[kc + 3] = Math.min(255, (col.mSnow ?? 0) * 255);
      }
    }
  }

  // Skirts: duplicate the border ring, dropped down to hide LOD cracks.
  let s = vN * vN;
  const edge = (i: number, j: number) => {
    const src = (j * vN + i) * 3;
    const dst = s * 3;
    positions[dst] = positions[src];
    positions[dst + 1] = positions[src + 1] - skirt;
    positions[dst + 2] = positions[src + 2];
    normals[dst] = normals[src];
    normals[dst + 1] = normals[src + 1];
    normals[dst + 2] = normals[src + 2];
    const cs = (src / 3) * 4, cd = (dst / 3) * 4;
    colors[cd] = colors[cs];
    colors[cd + 1] = colors[cs + 1];
    colors[cd + 2] = colors[cs + 2];
    colors[cd + 3] = colors[cs + 3];
    if (mats) for (let q = 0; q < 4; q++) mats[cd + q] = mats[cs + q];
    s++;
  };
  for (let i = 0; i < vN; i++) edge(i, 0); // north edge (z0)
  for (let i = 0; i < vN; i++) edge(i, vN - 1); // south edge
  for (let j = 0; j < vN; j++) edge(0, j); // west edge
  for (let j = 0; j < vN; j++) edge(vN - 1, j); // east edge

  return { type: 'chunk', id: req.id, positions, normals, colors, mats, shell: anyShell ? shell : undefined, minH, maxH };
}

/** Triangle indices shared by every chunk of the same resolution (with skirts). */
export function buildChunkIndices(res: number): Uint32Array {
  const vN = res + 1;
  const quads = res * res;
  const skirtQuads = 4 * res;
  const idx = new Uint32Array((quads + skirtQuads) * 6);
  let p = 0;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const a = j * vN + i;
      const b = a + 1;
      const c = a + vN;
      const d = c + 1;
      // alternate diagonal for a more even look
      if ((i + j) & 1) {
        idx[p++] = a; idx[p++] = c; idx[p++] = b;
        idx[p++] = b; idx[p++] = c; idx[p++] = d;
      } else {
        idx[p++] = a; idx[p++] = c; idx[p++] = d;
        idx[p++] = a; idx[p++] = d; idx[p++] = b;
      }
    }
  }
  const base = vN * vN;
  const N0 = base, S0 = base + vN, W0 = base + 2 * vN, E0 = base + 3 * vN;
  for (let i = 0; i < res; i++) {
    // north edge: grid row 0 (i), skirt N0+i ; faces outward (-z)
    let a = i, b = i + 1, sa = N0 + i, sb = N0 + i + 1;
    idx[p++] = a; idx[p++] = b; idx[p++] = sa;
    idx[p++] = b; idx[p++] = sb; idx[p++] = sa;
    // south edge
    a = (vN - 1) * vN + i; b = a + 1; sa = S0 + i; sb = S0 + i + 1;
    idx[p++] = a; idx[p++] = sa; idx[p++] = b;
    idx[p++] = b; idx[p++] = sa; idx[p++] = sb;
    // west edge
    a = i * vN; b = (i + 1) * vN; sa = W0 + i; sb = W0 + i + 1;
    idx[p++] = a; idx[p++] = sa; idx[p++] = b;
    idx[p++] = b; idx[p++] = sa; idx[p++] = sb;
    // east edge
    a = i * vN + vN - 1; b = (i + 1) * vN + vN - 1; sa = E0 + i; sb = E0 + i + 1;
    idx[p++] = a; idx[p++] = b; idx[p++] = sa;
    idx[p++] = b; idx[p++] = sb; idx[p++] = sa;
  }
  return idx;
}

export function buildTrees(req: TreeRequest): TreeResult {
  if (activeMap.id === 'jade') return buildJadeTrees(req);
  const { cx, cz, size, spacing } = req;
  const n = Math.floor(size / spacing);
  const x0 = cx - size / 2;
  const z0 = cz - size / 2;
  const cellI = Math.round(cx / size);
  const cellJ = Math.round(cz / size);
  const tmp: number[] = [];
  const eps = 6;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const gi = cellI * n + i;
      const gj = cellJ * n + j;
      const r1 = hash2f(gi, gj, 11);
      const r2 = hash2f(gi, gj, 23);
      const r3 = hash2f(gi, gj, 37);
      const r4 = hash2f(gi, gj, 41);
      const r5 = hash2f(gi, gj, 53);
      const x = x0 + (i + 0.1 + 0.8 * r1) * spacing;
      const z = z0 + (j + 0.1 + 0.8 * r2) * spacing;
      terrainInfo(x, z, info);
      const d0 = treeDensity(x, z, info, 0);
      if (r3 >= d0) continue;
      const h = info.h;
      const hx = terrainHeight(x + eps, z);
      const hz = terrainHeight(x, z + eps);
      const grad = Math.sqrt((hx - h) * (hx - h) + (hz - h) * (hz - h)) / eps;
      const slope = Math.min(1, grad / 1.5);
      const d = treeDensity(x, z, info, slope);
      if (r3 >= d) continue;
      const kind = treeKind(info, r4, x, z);
      const scale = treeScale(kind, info, r5);
      let rot = r1 * Math.PI * 2;
      // coconut palms near the shore lean out toward the sea (downhill), as they grow toward the light
      if (kind === 4 && info.inland < 260 && (hx !== h || hz !== h)) rot = Math.atan2(hz - h, -(hx - h)) + (r1 - 0.5) * 1.3;
      tmp.push(x - cx, h - 1.2, z - cz, scale, rot, kind, r2);
    }
  }
  const data = new Float32Array(tmp);
  return { type: 'trees', id: req.id, data, count: tmp.length / TREE_STRIDE };
}

/** Jade: the coarse grid (m) the forest's habitat is read on before the trees are placed. */
const HAB_STEP = 32;

/**
 * Jade's forests: a tree may stand on every point of a fine jittered grid (10 m), and takes it
 * as often as the forest there is dense (jadeHabitat x jadePattern x jadeTreeFill). The habitat
 * (height, shore, slope, clearings) changes slowly and is read on a coarse grid; the pattern
 * (stands, glades, gaps) and each tree's exact ground height are per tree. The trees go out
 * sorted by their level-of-detail number, so a distant cell's thinned set is a prefix of it.
 */
function buildJadeTrees(req: TreeRequest): TreeResult {
  const { cx, cz, size, spacing } = req;
  const n = Math.floor(size / spacing);
  const x0 = cx - size / 2;
  const z0 = cz - size / 2;
  const cellI = Math.round(cx / size);
  const cellJ = Math.round(cz / size);
  // the habitat on a coarse grid, with a one-sample border for the slopes
  const G = HAB_STEP;
  const gN = Math.round(size / G) + 1;
  const bN = gN + 2;
  const hs = new Float32Array(bN * bN);
  for (let b = 0; b < bN; b++) for (let a = 0; a < bN; a++) hs[b * bN + a] = terrainHeight(x0 + (a - 1) * G, z0 + (b - 1) * G);
  const hab = new Float32Array(gN * gN);
  const gx = new Float32Array(gN * gN);
  const gz = new Float32Array(gN * gN);
  const gh = new Float32Array(gN * gN);
  let any = false;
  for (let b = 0; b < gN; b++) {
    for (let a = 0; a < gN; a++) {
      const k = (b + 1) * bN + a + 1;
      const dx = (hs[k + 1] - hs[k - 1]) / (2 * G);
      const dz = (hs[k + bN] - hs[k - bN]) / (2 * G);
      gx[b * gN + a] = dx;
      gz[b * gN + a] = dz;
      gh[b * gN + a] = hs[k];
      // (no land anywhere near: no need to ask any more)
      if (Math.max(hs[k], hs[k + 1], hs[k - 1], hs[k + bN], hs[k - bN]) < 1) continue;
      const x = x0 + a * G, z = z0 + b * G;
      terrainInfo(x, z, info);
      const slope = Math.min(1, Math.sqrt(dx * dx + dz * dz) / 1.5);
      const v = jadeHabitat(x, z, info, slope);
      hab[b * gN + a] = v;
      if (v > 0) any = true;
    }
  }
  if (!any) return { type: 'trees', id: req.id, data: new Float32Array(0), count: 0, stride: JADE_TREE_STRIDE };
  const bil = (arr: Float32Array, fx: number, fz: number): number => {
    const a = Math.min(gN - 2, fx | 0), b = Math.min(gN - 2, fz | 0);
    const tx = fx - a, tz = fz - b;
    const k = b * gN + a;
    const top = arr[k] + (arr[k + 1] - arr[k]) * tx;
    const bot = arr[k + gN] + (arr[k + gN + 1] - arr[k + gN]) * tx;
    return top + (bot - top) * tz;
  };
  const tmp: number[] = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const gi = cellI * n + i;
      const gj = cellJ * n + j;
      const r1 = hash2f(gi, gj, 11);
      const r2 = hash2f(gi, gj, 23);
      const x = x0 + (i + 0.1 + 0.8 * r1) * spacing;
      const z = z0 + (j + 0.1 + 0.8 * r2) * spacing;
      const fx = (x - x0) / G, fz = (z - z0) / G;
      const hv = bil(hab, fx, fz);
      if (hv <= 0.002) continue;
      const r3 = hash2f(gi, gj, 37);
      // (the fullest any habitat is filled: most candidates go here, before any terrain is read)
      if (r3 >= hv * 0.62) continue;
      const cover = hv * jadePattern(x, z, bil(gh, fx, fz));
      if (r3 >= cover * 0.62) continue;
      terrainInfo(x, z, info);
      if (info.h < 1.5) continue;
      if (r3 >= jadeTreeFill(info, cover, x, z)) continue;
      const r4 = hash2f(gi, gj, 41);
      const r5 = hash2f(gi, gj, 53);
      const kind = treeKind(info, r4, x, z, cover);
      const scale = treeScale(kind, info, r5);
      const sx = bil(gx, fx, fz), sz = bil(gz, fx, fz);
      const grad = Math.sqrt(sx * sx + sz * sz);
      let rot = r1 * Math.PI * 2;
      // coconut palms near the shore lean out toward the sea (downhill), as they grow toward the light
      if (kind === 4 && info.inland < 260 && grad > 1e-4) rot = Math.atan2(sz, -sx) + (r1 - 0.5) * 1.3;
      // sunk into the slope so the downhill side of the trunk never floats
      // (its level-of-detail number is a hash of its own: tied to the jitter, the distant thinned
      // trees would line up in rows)
      tmp.push(x - cx, info.h - 1.2 - Math.min(4, grad * 3 * scale), z - cz, scale, rot, kind, hash2f(gi, gj, 67), 0, 0);
    }
  }
  // the rainforest roof: merged patches of overlapping crowns laid edge to edge wherever the
  // lowland and hill forest is thick (the single trees above stand in and among them: giants
  // over the roof, palms and ferns in the gaps), leaning with the slope so they hug the ground
  const pn = Math.floor(size / PATCH_STEP);
  for (let j = 0; j < pn; j++) {
    for (let i = 0; i < pn; i++) {
      const gi = cellI * pn + i;
      const gj = cellJ * pn + j;
      const r1 = hash2f(gi, gj, 101);
      const r2 = hash2f(gi, gj, 113);
      const x = x0 + (i + 0.2 + 0.6 * r1) * PATCH_STEP;
      const z = z0 + (j + 0.2 + 0.6 * r2) * PATCH_STEP;
      const fx = (x - x0) / G, fz = (z - z0) / G;
      const hv = bil(hab, fx, fz);
      if (hv < 0.3) continue;
      const hh = bil(gh, fx, fz);
      if (hh < 18 || hh > 2100) continue;
      const cover = hv * jadePattern(x, z, hh);
      const r3 = hash2f(gi, gj, 127);
      if (r3 >= smoothstep(0.32, 0.62, cover) * 0.97) continue;
      terrainInfo(x, z, info);
      if (!jadePatchHere(info, x, z)) continue;
      const sx = bil(gx, fx, fz), sz = bil(gz, fx, fz);
      const gl = Math.hypot(sx, sz);
      const k = gl > 0.8 ? 0.8 / gl : 1;
      // smaller up in the montane forest, and on the steep slopes
      const scale = (0.85 + 0.35 * hash2f(gi, gj, 131)) * (1 - 0.3 * smoothstep(1000, 2000, info.h)) * (1 - 0.15 * smoothstep(0.3, 0.8, gl));
      tmp.push(x - cx, info.h - 1.5, z - cz, scale, hash2f(gi, gj, 137) * Math.PI * 2, 13, hash2f(gi, gj, 139), sx * k, sz * k);
    }
  }
  // nearest-detail order: by the level-of-detail number
  const S = JADE_TREE_STRIDE;
  const count = tmp.length / S;
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  order.sort((a, b) => tmp[a * S + 6] - tmp[b * S + 6]);
  const data = new Float32Array(tmp.length);
  for (let i = 0; i < count; i++) for (let k = 0; k < S; k++) data[i * S + k] = tmp[order[i] * S + k];
  return { type: 'trees', id: req.id, data, count, stride: S };
}

function buildShore(req: ShoreRequest): ShoreResult {
  const { cells, k } = req;
  const n = cells.length / 2;
  const data = new Float32Array(n * k * k);
  const step = GRID_SPACING / k;
  for (let c = 0; c < n; c++) {
    const x0 = -MAP_HALF + cells[c * 2] * GRID_SPACING + step * 0.5;
    const z0 = -MAP_HALF + cells[c * 2 + 1] * GRID_SPACING + step * 0.5;
    for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) data[(c * k + b) * k + a] = terrainHeight(x0 + a * step, z0 + b * step);
  }
  return { type: 'shore', id: req.id, cells, k, data };
}

export function handleRequest(req: GenRequest): GenResult {
  if (req.type === 'chunk') return buildChunk(req);
  if (req.type === 'trees') return buildTrees(req);
  if (req.type === 'shore') return buildShore(req);
  const data = computeGridRows(terrainHeight, req.r0, req.r1);
  return { type: 'grid', id: req.id, r0: req.r0, r1: req.r1, data };
}

export function transferables(res: GenResult): Transferable[] {
  if (res.type === 'chunk') {
    const t: Transferable[] = [res.positions.buffer, res.normals.buffer, res.colors.buffer];
    if (res.mats) t.push(res.mats.buffer);
    if (res.shell) t.push(res.shell.buffer);
    return t;
  }
  if (res.type === 'shore') return [res.data.buffer, res.cells.buffer];
  return [res.data.buffer];
}
