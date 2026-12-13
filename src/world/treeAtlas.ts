// The Jade Archipelago's foliage and bark, drawn procedurally into one texture atlas: the cards the
// tree shapes (tropicTrees.ts) are built from sample it. 4 x 4 cells of 256 px:
//
//   PINE        a pine branch tip: long needles in tufts round a twig, dark blue-green, lighter at the tips
//   FIR         a fir spray: a flat herringbone of side twigs closely set with short needles
//   LEAF_SMALL  a cluster of small oval leaves on twigs (montane oaks and laurels)
//   LEAF_BIG    a cluster of big glossy tropical leaves with drip tips (canopy trees, emergents)
//   PALM        a length of coconut frond: a rib with long leaflets angled toward its tip
//   FERN        a length of tree-fern frond: pinnae cut into small lobes, lacy
//   STRAP       a fan of long sword-shaped leaves (pandanus)
//   SHRUB       a dense, round cluster of small leaves (undergrowth)
//   VINE        hanging liana strands with small leaves
//   BARK, BARK_PALM, BARK_PINE, SOLID   opaque: fibrous grey bark, a palm's rings, a pine's red-brown plates, plain
//
// The leaves' colour comes from the shape's own vertex colours (the species' green, tinted per tree):
// the atlas carries only the light and shade inside a cluster (bright leaf faces, darker gaps, lighter
// needle tips) and the cut-out. Its mipmaps keep each cell's coverage (the share of it that is leaf), so
// a tree far off does not thin away to nothing as the alpha averages down.
//
// Built straight into byte arrays (no canvas): it works the same in a worker-free unit test.

import * as THREE from 'three';

export const ATLAS_SIZE = 1024;
const CELL_PX = 256;
const GRID = ATLAS_SIZE / CELL_PX;

export const CELL = {
  PINE: 0,
  FIR: 1,
  LEAF_SMALL: 2,
  LEAF_BIG: 3,
  PALM: 4,
  FERN: 5,
  STRAP: 6,
  SHRUB: 7,
  BARK: 8,
  BARK_PALM: 9,
  BARK_PINE: 10,
  SOLID: 11,
  VINE: 12,
} as const;

/** The cell's rectangle in texture coordinates (u0, v0, u1, v1), inset so the mipmaps do not bleed. */
export function cellRect(cell: number, inset = 3): [number, number, number, number] {
  const cx = cell % GRID, cy = Math.floor(cell / GRID);
  const p = inset / ATLAS_SIZE;
  return [cx / GRID + p, cy / GRID + p, (cx + 1) / GRID - p, (cy + 1) / GRID - p];
}

/** a small deterministic random sequence */
function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** value noise 0..1 */
function vnoise(x: number, y: number, seed: number): number {
  const h = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const i = Math.floor(x), j = Math.floor(y);
  const fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
}

/** One cell being drawn: straight-alpha RGBA floats, 0..1, y up. */
class Cell {
  readonly px = new Float32Array(CELL_PX * CELL_PX * 4);
  constructor(bg: [number, number, number], opaque = false) {
    for (let i = 0; i < CELL_PX * CELL_PX; i++) {
      this.px[i * 4] = bg[0];
      this.px[i * 4 + 1] = bg[1];
      this.px[i * 4 + 2] = bg[2];
      this.px[i * 4 + 3] = opaque ? 1 : 0;
    }
  }

  /** paint colour `c` with coverage `a` over pixel (x, y) */
  private put(x: number, y: number, c: [number, number, number], a: number): void {
    if (a <= 0 || x < 0 || y < 0 || x >= CELL_PX || y >= CELL_PX) return;
    const o = (y * CELL_PX + x) * 4;
    const da = this.px[o + 3];
    const oa = a + da * (1 - a);
    for (let k = 0; k < 3; k++) this.px[o + k] = (c[k] * a + this.px[o + k] * da * (1 - a)) / Math.max(oa, 1e-6);
    this.px[o + 3] = oa;
  }

  /** a tapering stroke from (x0, y0) to (x1, y1), w0 -> w1 px wide, colour c0 -> c1 */
  seg(x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, c0: [number, number, number], c1: [number, number, number] = c0): void {
    const r = Math.max(w0, w1) / 2 + 1;
    const xa = Math.floor(Math.min(x0, x1) - r), xb = Math.ceil(Math.max(x0, x1) + r);
    const ya = Math.floor(Math.min(y0, y1) - r), yb = Math.ceil(Math.max(y0, y1) + r);
    const dx = x1 - x0, dy = y1 - y0;
    const L2 = Math.max(1e-6, dx * dx + dy * dy);
    const col: [number, number, number] = [0, 0, 0];
    for (let y = Math.max(0, ya); y <= Math.min(CELL_PX - 1, yb); y++) {
      for (let x = Math.max(0, xa); x <= Math.min(CELL_PX - 1, xb); x++) {
        const px = x + 0.5, py = y + 0.5;
        const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / L2));
        const ex = px - (x0 + dx * t), ey = py - (y0 + dy * t);
        const w = w0 + (w1 - w0) * t;
        // (thinner than a pixel: fainter instead of thinner)
        const cov = Math.max(0, Math.min(1, 0.5 - (Math.sqrt(ex * ex + ey * ey) - Math.max(w, 1) / 2))) * Math.min(1, w);
        if (cov <= 0) continue;
        col[0] = c0[0] + (c1[0] - c0[0]) * t;
        col[1] = c0[1] + (c1[1] - c0[1]) * t;
        col[2] = c0[2] + (c1[2] - c0[2]) * t;
        this.put(x, y, col, cov);
      }
    }
  }

  /** a leaf: an ellipse rx x ry at (cx, cy) turned by `rot`, pointed at both ends, lighter down its middle */
  leaf(cx: number, cy: number, rx: number, ry: number, rot: number, c: [number, number, number], tip = 0.35): void {
    const r = Math.max(rx, ry) + 2;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const col: [number, number, number] = [0, 0, 0];
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(CELL_PX - 1, Math.ceil(cy + r)); y++) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(CELL_PX - 1, Math.ceil(cx + r)); x++) {
        const px = x + 0.5 - cx, py = y + 0.5 - cy;
        const u = (px * cs + py * sn) / rx, v = (-px * sn + py * cs) / ry;
        // pointed ends: the half-width narrows toward the tips
        const half = Math.pow(Math.max(0, 1 - u * u), 0.5 + tip);
        const d = (Math.abs(v) - half) * ry;
        const cov = Math.max(0, Math.min(1, 0.5 - d)) * (Math.abs(u) < 1 ? 1 : 0);
        if (cov <= 0) continue;
        // a lighter midrib, darker edges, the sunny half a little brighter
        const k = 0.78 + 0.22 * (1 - Math.abs(v) / Math.max(half, 1e-3)) + (Math.abs(v) < 0.08 ? 0.12 : 0) + (v > 0 ? 0.06 : -0.04);
        col[0] = c[0] * k;
        col[1] = c[1] * k;
        col[2] = c[2] * k;
        this.put(x, y, col, cov);
      }
    }
  }
}

const rgb = (r: number, g: number, b: number): [number, number, number] => [r, g, b];

// ---- the cells ---------------------------------------------------------------------------------------

/** a pine branch tip: needles in tufts round a twig running up the card, a big tuft at the end */
function pine(c: Cell): void {
  const r = rng(11);
  const twig = rgb(0.42, 0.3, 0.2);
  c.seg(128, 6, 126, 232, 4.5, 2, twig);
  const tuft = (x: number, y: number, n: number, len: number, spread: number) => {
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + (r() * 2 - 1) * spread;
      const L = len * (0.65 + 0.35 * r());
      const ex = x + Math.cos(a) * L * (r() < 0.5 ? -1 : 1) * 0.9, ey = y + Math.sin(a) * L;
      const dark = 0.7 + 0.3 * r();
      c.seg(x, y, ex, ey, 2.3, 1.2, rgb(0.46 * dark, 0.58 * dark, 0.54 * dark), rgb(0.9, 1.0, 0.78));
    }
  };
  // side twigs off the branch, each ending in its own tuft, and tufts all along it
  for (let y = 40; y < 200; y += 34) {
    for (const side of [-1, 1]) {
      const ex = 127 + side * (34 + 18 * r()), ey = y + 26 + 10 * r();
      c.seg(127, y, ex, ey, 2.4, 1.4, twig);
      tuft(ex, ey, 20, 40, 1.3);
    }
  }
  for (let y = 24; y < 214; y += 12) tuft(127 + (r() - 0.5) * 4, y, 28, 56, 1.35);
  tuft(126, 222, 44, 40, 1.7);
}

/** a fir spray: a flat, ragged herringbone of side twigs closely set with short needles, in a pointed outline */
function fir(c: Cell): void {
  const r = rng(23);
  const twig = rgb(0.4, 0.31, 0.22);
  c.seg(128, 4, 128, 248, 4, 1.5, twig);
  let side = 1;
  for (let y = 10; y < 240; y += 6 + 4 * r()) {
    side = -side;
    const t = y / 248;
    // the spray's outline: widest a third of the way out, pointed at the tip; ragged
    const L = 112 * Math.min(1, 0.45 + 1.6 * t) * (1 - 0.82 * t) * (0.7 + 0.45 * r());
    if (r() < 0.08) continue;
    const a = (Math.PI / 2) * (0.5 + 0.12 * r()) * side;
    const ex = 128 + Math.sin(a) * L, ey = y + Math.cos(a) * L * 0.9;
    c.seg(128, y, ex, ey, 2, 1, twig);
    // needles along the side twig, both sides, short and dense, lighter toward its tip
    for (let s2 = 0.06; s2 < 1.02; s2 += 0.05 + 0.03 * r()) {
      const x = 128 + (ex - 128) * s2, yy = y + (ey - y) * s2;
      for (const ns of [-1, 1]) {
        const na = Math.atan2(ey - y, ex - 128) + ns * (0.75 + 0.35 * r());
        const nl = (8 + 6 * r()) * (1 - 0.35 * s2);
        const dark = 0.72 + 0.28 * r();
        const k = 0.75 + 0.25 * s2;
        c.seg(x, yy, x + Math.cos(na) * nl, yy + Math.sin(na) * nl, 2.4, 1.3, rgb(0.44 * dark, 0.56 * dark, 0.48 * dark), rgb(0.78 * k, 0.9 * k, 0.72 * k));
      }
    }
  }
}

/** a cluster of leaves on twigs radiating from the bottom of the card, in a rough round outline */
function cluster(c: Cell, seed: number, n: number, rx: [number, number], ry: [number, number], tip: number, twigs: number): void {
  const r = rng(seed);
  const twig = rgb(0.4, 0.32, 0.24);
  const ends: [number, number][] = [];
  for (let i = 0; i < twigs; i++) {
    const a = Math.PI / 2 + (i / Math.max(1, twigs - 1) - 0.5) * 2.2 + (r() - 0.5) * 0.3;
    const L = 70 + 45 * r();
    const ex = 128 + Math.cos(a) * L, ey = 20 + Math.sin(a) * L + 30;
    c.seg(128, 6, ex, ey, 4, 1.5, twig);
    ends.push([ex, ey]);
  }
  for (let i = 0; i < n; i++) {
    // leaves crowd round the twig ends and fill the round outline in between
    const e = ends[i % ends.length];
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 62;
    let x = e[0] * 0.55 + 128 * 0.45 + Math.cos(a) * d;
    let y = e[1] * 0.55 + 140 * 0.45 + Math.sin(a) * d;
    const dc = Math.hypot(x - 128, y - 132);
    if (dc > 112) {
      x = 128 + ((x - 128) * 112) / dc;
      y = 132 + ((y - 132) * 112) / dc;
    }
    const lx = rx[0] + (rx[1] - rx[0]) * r(), ly = ry[0] + (ry[1] - ry[0]) * r();
    // leaves deeper in the cluster are in shade
    const sh = 0.6 + 0.4 * (i / n) * (0.75 + 0.25 * r());
    c.leaf(x, y, lx, ly, Math.atan2(y - 6, x - 128) + (r() - 0.5) * 1.2, rgb(0.9 * sh, 0.97 * sh, 0.8 * sh), tip);
  }
}

/** a length of frond: a rib up the card, leaflets both sides angled toward its tip */
function frond(c: Cell, seed: number, step: number, len: number, width: number, angle: number, lobes: boolean): void {
  const r = rng(seed);
  const rib = rgb(0.85, 0.82, 0.6);
  c.seg(128, 0, 128, 252, 6, 2.5, rib);
  for (let y = 4; y < 248; y += step) {
    const t = y / 252;
    const L = len * (0.7 + 0.3 * Math.sin(Math.PI * (0.25 + 0.75 * t))) * (0.9 + 0.2 * r());
    for (const side of [-1, 1]) {
      const a = angle + (r() - 0.5) * 0.15;
      const ex = 128 + side * Math.sin(a) * L, ey = y + Math.cos(a) * L;
      const sh = 0.8 + 0.2 * r();
      if (!lobes) {
        c.seg(128, y, ex, ey, width, width * 0.25, rgb(0.86 * sh, 0.95 * sh, 0.74 * sh), rgb(0.95 * sh, 1.0 * sh, 0.8 * sh));
        continue;
      }
      // a fern pinna: a thin stalk set with small rounded lobes
      c.seg(128, y, ex, ey, 2, 1, rgb(0.78 * sh, 0.86 * sh, 0.66 * sh));
      for (let s = 0.12; s < 0.98; s += 0.09) {
        const x = 128 + (ex - 128) * s, yy = y + (ey - y) * s;
        const w = width * (1 - s * 0.7);
        const pa = Math.atan2(ey - y, ex - 128);
        c.leaf(x, yy, w * 0.9, w * 0.45, pa + side * 0.9, rgb(0.88 * sh, 0.97 * sh, 0.76 * sh), 0.1);
      }
    }
  }
}

/** a fan of long sword leaves from the bottom of the card */
function straps(c: Cell): void {
  const r = rng(61);
  for (let i = 0; i < 11; i++) {
    const a = Math.PI / 2 + (i / 10 - 0.5) * 2.0 + (r() - 0.5) * 0.2;
    const L = 170 + 70 * r();
    const bend = (r() - 0.5) * 0.6;
    let x = 128, y = 4;
    const sh = 0.75 + 0.25 * r();
    for (let s = 0; s < 8; s++) {
      const t = (s + 1) / 8;
      const aa = a + bend * t - (Math.cos(a) > 0 ? 1 : -1) * 0.25 * t * t;
      const nx = x + Math.cos(aa) * (L / 8), ny = y + Math.sin(aa) * (L / 8);
      c.seg(x, y, nx, ny, 12 * (1 - 0.8 * (s / 8)), 12 * (1 - 0.8 * t), rgb(0.86 * sh, 0.95 * sh, 0.72 * sh), rgb(0.94 * sh, 1.0 * sh, 0.78 * sh));
      x = nx;
      y = ny;
    }
  }
}

/** hanging liana strands with small leaves */
function vines(c: Cell): void {
  const r = rng(71);
  for (let i = 0; i < 5; i++) {
    let x = 40 + i * 44 + (r() - 0.5) * 20, y = 252;
    for (let s = 0; s < 12; s++) {
      const nx = x + (r() - 0.5) * 8, ny = y - 20 - 6 * r();
      c.seg(x, y, nx, ny, 2.5, 2, rgb(0.42, 0.38, 0.26));
      if (r() < 0.8) c.leaf(nx + (r() < 0.5 ? -6 : 6), ny, 8, 4, r() * 6.28, rgb(0.86, 0.96, 0.74), 0.3);
      x = nx;
      y = ny;
      if (y < 30) break;
    }
  }
}

/** opaque bark: vertical fibres (grey), a palm's rings, or a pine's red-brown plates */
function bark(c: Cell, kind: 'grey' | 'palm' | 'pine'): void {
  for (let y = 0; y < CELL_PX; y++) {
    for (let x = 0; x < CELL_PX; x++) {
      let k: number;
      if (kind === 'palm') {
        // leaf scars: a darker ring every 16 px, a little ragged
        const ring = (y + 2.5 * vnoise(x / 20, 0, 5)) % 16;
        k = 0.92 + 0.08 * vnoise(x / 6, y / 30, 6) - (ring < 3 ? 0.3 : 0);
      } else if (kind === 'pine') {
        // plates split by dark furrows
        const n = vnoise(x / 18 + 0.6 * vnoise(x / 40, y / 90, 11), y / 90, 7);
        const f = Math.abs(n - 0.5) < 0.07 ? 0.6 : 1;
        k = (0.82 + 0.18 * vnoise(x / 7, y / 30, 8)) * f;
      } else {
        k = 0.74 + 0.16 * vnoise(x / 5, y / 60, 9) + 0.1 * vnoise(x / 2, y / 25, 10);
      }
      const o = (y * CELL_PX + x) * 4;
      c.px[o] = k;
      c.px[o + 1] = k;
      c.px[o + 2] = k;
      c.px[o + 3] = 1;
    }
  }
}

let _atlas: THREE.DataTexture | null = null;
const _means: [number, number, number][] = [];

const srgbLin = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** The mean colour (linear) of a cell's leaves or bark: what a shape's vertex colour is multiplied by, on average. */
export function cellMean(cell: number): [number, number, number] {
  if (!_atlas) getFoliageAtlas();
  return _means[cell] ?? [1, 1, 1];
}

/** The cell a texture coordinate falls in. */
export function cellAt(u: number, v: number): number {
  return Math.min(GRID - 1, Math.max(0, Math.floor(u * GRID))) + GRID * Math.min(GRID - 1, Math.max(0, Math.floor(v * GRID)));
}

/** The foliage atlas (built once). */
export function getFoliageAtlas(): THREE.DataTexture {
  if (_atlas) return _atlas;
  const leafBg = rgb(0.7, 0.78, 0.6);
  const cells: Cell[] = [];
  for (let i = 0; i < GRID * GRID; i++) cells.push(new Cell(i >= CELL.BARK && i <= CELL.SOLID ? rgb(1, 1, 1) : leafBg, i === CELL.SOLID));
  pine(cells[CELL.PINE]);
  fir(cells[CELL.FIR]);
  cluster(cells[CELL.LEAF_SMALL], 31, 210, [8, 12], [4, 6], 0.25, 7);
  cluster(cells[CELL.LEAF_BIG], 37, 120, [14, 20], [6, 8.5], 0.55, 6);
  frond(cells[CELL.PALM], 41, 7, 118, 7, 1.05, false);
  frond(cells[CELL.FERN], 47, 11, 92, 9, 1.15, true);
  straps(cells[CELL.STRAP]);
  cluster(cells[CELL.SHRUB], 53, 190, [8, 12], [4, 6.5], 0.2, 9);
  bark(cells[CELL.BARK], 'grey');
  bark(cells[CELL.BARK_PALM], 'palm');
  bark(cells[CELL.BARK_PINE], 'pine');
  vines(cells[CELL.VINE]);

  // level 0, then the mip chain (each cell keeps the share of it that is leaf)
  const N = ATLAS_SIZE;
  const lvl0 = new Float32Array(N * N * 4);
  for (let i = 0; i < cells.length; i++) {
    const cx = (i % GRID) * CELL_PX, cy = Math.floor(i / GRID) * CELL_PX;
    const p = cells[i].px;
    for (let y = 0; y < CELL_PX; y++) lvl0.set(p.subarray(y * CELL_PX * 4, (y + 1) * CELL_PX * 4), ((cy + y) * N + cx) * 4);
  }
  // each cell's mean colour where it is leaf or bark (linear): the impostors take it into their colours
  for (let i = 0; i < cells.length; i++) {
    const p = cells[i].px;
    let r = 0, g = 0, bb = 0, w = 0;
    for (let k = 0; k < CELL_PX * CELL_PX; k++) {
      const a = p[k * 4 + 3];
      r += srgbLin(p[k * 4]) * a;
      g += srgbLin(p[k * 4 + 1]) * a;
      bb += srgbLin(p[k * 4 + 2]) * a;
      w += a;
    }
    _means[i] = w > 0 ? [r / w, g / w, bb / w] : [1, 1, 1];
  }
  const coverage0: number[] = [];
  for (let i = 0; i < cells.length; i++) coverage0.push(cellCoverage(lvl0, N, i, CELL_PX, 1));
  const levels: Float32Array[] = [lvl0];
  for (let size = N / 2; size >= 1; size /= 2) {
    const src = levels[levels.length - 1];
    const ss = size * 2;
    const dst = new Float32Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // alpha-weighted colour (no dark fringes), plain mean alpha
        let r = 0, g = 0, b = 0, a = 0, w = 0;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const o = ((y * 2 + dy) * ss + x * 2 + dx) * 4;
          const aa = src[o + 3];
          const ww = aa + 0.02;
          r += src[o] * ww;
          g += src[o + 1] * ww;
          b += src[o + 2] * ww;
          w += ww;
          a += aa;
        }
        const o = (y * size + x) * 4;
        dst[o] = r / w;
        dst[o + 1] = g / w;
        dst[o + 2] = b / w;
        dst[o + 3] = a / 4;
      }
    }
    const cellSize = size / GRID;
    if (cellSize >= 2) {
      for (let i = 0; i < cells.length; i++) {
        if (i >= CELL.BARK && i <= CELL.SOLID) continue;
        // the scale that brings this level's leaf share (alpha over 0.5) back to level 0's
        let lo = 1, hi = 6;
        for (let it = 0; it < 14; it++) {
          const mid = (lo + hi) / 2;
          if (cellCoverage(dst, size, i, cellSize, mid) < coverage0[i]) lo = mid;
          else hi = mid;
        }
        scaleCellAlpha(dst, size, i, cellSize, (lo + hi) / 2);
      }
    }
    levels.push(dst);
  }
  const toBytes = (f: Float32Array): Uint8Array => {
    const u = new Uint8Array(f.length);
    for (let i = 0; i < f.length; i++) u[i] = Math.max(0, Math.min(255, Math.round(f[i] * 255)));
    return u;
  };
  const mips = levels.map((f, i) => ({ data: toBytes(f), width: N >> i, height: N >> i }));
  const t = new THREE.DataTexture(mips[0].data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.mipmaps = mips as unknown as THREE.DataTexture['mipmaps'];
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return (_atlas = t);
}

/** the share of a cell's texels with alpha (times `scale`) over 0.5 */
function cellCoverage(buf: Float32Array, size: number, cell: number, cellSize: number, scale: number): number {
  const cx = (cell % GRID) * cellSize, cy = Math.floor(cell / GRID) * cellSize;
  let n = 0;
  for (let y = 0; y < cellSize; y++) for (let x = 0; x < cellSize; x++) if (buf[((cy + y) * size + cx + x) * 4 + 3] * scale > 0.5) n++;
  return n / (cellSize * cellSize);
}

function scaleCellAlpha(buf: Float32Array, size: number, cell: number, cellSize: number, scale: number): void {
  const cx = (cell % GRID) * cellSize, cy = Math.floor(cell / GRID) * cellSize;
  for (let y = 0; y < cellSize; y++) {
    for (let x = 0; x < cellSize; x++) {
      const o = ((cy + y) * size + cx + x) * 4 + 3;
      buf[o] = Math.min(1, buf[o] * scale);
    }
  }
}
