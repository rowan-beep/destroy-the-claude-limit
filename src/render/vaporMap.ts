// The map of the vapour on one jet, looking down on it: for every spot, how high the skin (or, behind the
// wing, the wake) lies there, how high the cloud can stand over it, the load at which it forms, and how torn
// it is. Drawn once per model from the jet's own shape and its profile (vaporProfiles.ts), read by the shader
// in vaporCloud.ts. No WebGL here.

import type { VaporProfile } from './vaporProfiles';

export interface MapStation {
  x: number;
  le: number;
  te: number;
  y: number[];
}

export interface VaporMap {
  /** skin height, cloud height, onset, tear: 4 numbers a cell, x first */
  data: Float32Array;
  nx: number;
  nz: number;
  x0: number;
  z0: number;
  /** size of a cell (m) */
  cell: number;
  /** half a jet, mirrored */
  mirror: boolean;
  /** the lowest skin and the highest cloud top (m) */
  y0: number;
  y1: number;
  /** the highest cloud over the skin (m); 0: nothing here */
  most: number;
}

/** GUESS: fine enough for the eye, cheap enough for the loading screen */
const CELL = 0.2;
/** how fast the wake climbs away behind the wing (the jet's nose points above its path) */
const WAKE = 0.16;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** collects the clouds over one spot: the highest leads, the others lend it their height at the seams */
class Spot {
  h = 0;
  w = 0;
  onset = 0;
  tear = 0;
  add(h: number, onset: number, tear: number): void {
    if (h <= 0.004) return;
    // (soft maximum: two clouds side by side grow together instead of meeting in a crease)
    this.h = Math.pow(Math.pow(this.h, 3) + Math.pow(h, 3), 1 / 3);
    const w = h * h;
    this.onset += onset * w;
    this.tear += tear * w;
    this.w += w;
  }
}

/** how high a sheet stands along its chord, 0..1: up at once behind the leading edge, then thinning out */
function sheetShape(c: number, c0: number, c1: number): number {
  if (c <= c0 || c >= c1) return 0;
  const k = (c - c0) / (c1 - c0);
  return Math.sqrt(smooth(0, 0.3, k)) * (1 - smooth(0.42, 1, k) * 0.999);
}

/** the wing (or tail) at x: its edges, between the stations */
function edges(st: MapStation[], x: number): { le: number; te: number; s: number } | null {
  const n = st.length;
  if (n < 2) return null;
  const a = Math.abs(st[0].x), b = Math.abs(st[n - 1].x);
  const s = (x - a) / (b - a);
  if (s < 0 || s > 1.04) return null;
  for (let i = 0; i < n - 1; i++) {
    const xa = Math.abs(st[i].x), xb = Math.abs(st[i + 1].x);
    if (x <= xb || i === n - 2) {
      const k = clamp((x - xa) / Math.max(1e-6, xb - xa), 0, 1.3);
      return { le: st[i].le + (st[i + 1].le - st[i].le) * k, te: st[i].te + (st[i + 1].te - st[i].te) * k, s: clamp(s) };
    }
  }
  return null;
}

/** The whole jet's map (its right half): `probe` gives the skin's height, `wing` the right wing's stations. */
export function drawVaporMap(p: VaporProfile, wing: MapStation[], probe: (x: number, z: number) => number | null, halfSpan: number): VaporMap {
  let zMin = Infinity, zMax = -Infinity, xMax = halfSpan;
  if (p.sheet)
    for (const s of wing) {
      zMin = Math.min(zMin, s.le);
      zMax = Math.max(zMax, s.le + (s.te - s.le) * Math.max(1, p.sheet.chord[1]));
    }
  for (const pl of p.plumes)
    for (const [x, z, r] of pl.path) {
      zMin = Math.min(zMin, z - r);
      zMax = Math.max(zMax, z + r);
      xMax = Math.max(xMax, x + r);
    }
  if (!(zMax > zMin)) return { data: new Float32Array(4), nx: 1, nz: 1, x0: 0, z0: 0, cell: CELL, mirror: true, y0: 0, y1: 0, most: 0 };
  const nx = Math.ceil((xMax + 0.4) / CELL) + 1, nz = Math.ceil((zMax - zMin + 1) / CELL) + 1;
  const x0 = 0, z0 = zMin - 0.5;
  // ---- the floor: the skin from above, the fins left out, and the wake behind it
  const floor = new Float32Array(nx * nz).fill(NaN);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const y = probe(x0 + i * CELL, z0 + j * CELL);
      if (y !== null) floor[j * nx + i] = y;
    }
  if (p.fin) {
    const i0 = Math.floor((p.fin[0] - x0) / CELL), i1 = Math.min(nx - 1, Math.ceil((p.fin[1] - x0) / CELL));
    for (let j = Math.max(0, Math.floor((p.fin[2] - z0) / CELL)); j < nz; j++) {
      const row = j * nx, a = i0 > 0 ? floor[row + i0 - 1] : NaN, b = i1 < nx ? floor[row + i1] : NaN;
      const ya = Number.isNaN(a) ? b : a, yb = Number.isNaN(b) ? a : b;
      for (let i = Math.max(0, i0); i < i1; i++) floor[row + i] = ya + ((yb - ya) * (i - i0 + 1)) / (i1 - i0 + 1);
    }
  }
  /** where each strip of the jet begins, from the front: no cloud hangs in the air ahead of the metal */
  const lead = new Float32Array(nx).fill(Infinity);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++)
      if (!Number.isNaN(floor[j * nx + i])) {
        lead[i] = z0 + j * CELL;
        break;
      }
    let last = NaN;
    for (let j = 0; j < nz; j++) {
      const k = j * nx + i;
      // (behind the metal the air runs on, up and away; a tailplane far below the wake does not pull it down)
      if (Number.isNaN(last)) last = floor[k];
      else last = Number.isNaN(floor[k]) ? last + WAKE * CELL : Math.max(floor[k], last - 1.2 * CELL);
      floor[k] = last;
    }
    // (ahead of the metal: as high as its front edge)
    let first = NaN;
    for (let j = nz - 1; j >= 0; j--) {
      const k = j * nx + i;
      if (Number.isNaN(floor[k])) floor[k] = first;
      else first = floor[k];
    }
  }
  for (let j = 0; j < nz; j++) for (let i = 1; i < nx; i++) if (Number.isNaN(floor[j * nx + i])) floor[j * nx + i] = floor[j * nx + i - 1];
  for (let q = 0; q < floor.length; q++) if (Number.isNaN(floor[q])) floor[q] = 0;
  // (beside a wall, as the body over the wing, the cloud lies on the lower side and the wall cuts it off)
  const low = floor.slice();
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      let y = floor[j * nx + i];
      for (let d = -2; d <= 2; d++) {
        const k = i + d < 0 ? -(i + d) : Math.min(nx - 1, i + d);
        if (floor[j * nx + k] < floor[j * nx + i] - 0.22 * Math.abs(d)) y = Math.min(y, floor[j * nx + k]);
      }
      low[j * nx + i] = y;
    }
  floor.set(low);
  // (smoothed a little: the cloud lies over steps and seams, not in them)
  const soft = floor.slice();
  for (let j = 1; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i, l = i > 0 ? floor[k - 1] : floor[k + 1];
      soft[k] = (floor[k] * 2 + l + floor[k + 1] + floor[k - nx] + floor[k + nx]) / 6;
    }

  // ---- the cloud over it
  const data = new Float32Array(nx * nz * 4);
  let y0 = Infinity, y1 = -Infinity, most = 0;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL, at = new Spot();
      if (p.sheet && wing.length > 1) {
        const inner = Math.abs(wing[0].x), e = edges(wing, Math.max(x, inner));
        if (e) {
          const c = (z - e.le) / Math.max(0.3, e.te - e.le), { chord, height, onset } = p.sheet;
          // (it thins to nothing at the tip, and runs in over the body's shoulder)
          const span = (1 - smooth(0.86, 1.02, e.s)) * smooth(inner - (p.sheet.inward ?? 1.1), inner + 0.1, x);
          const h = (height[0] + (height[1] - height[0]) * e.s) * sheetShape(c, chord[0], chord[1]) * span;
          at.add(h, onset[0] + (onset[1] - onset[0]) * e.s + 0.16 * clamp(c), (p.sheet.tear ?? 0.4) * smooth(0.2, 1, c));
        }
      }
      for (const pl of p.plumes) {
        const n = pl.path.length;
        let bestH = 0, bestT = 0;
        for (let k = 0; k < n - 1; k++) {
          const A = pl.path[k], B = pl.path[k + 1], dx = B[0] - A[0], dz = B[1] - A[1];
          const t = clamp(((x - A[0]) * dx + (z - A[1]) * dz) / (dx * dx + dz * dz));
          // (narrowing at its far end, so it trails off in rags instead of stopping)
          const T1 = (k + t) / (n - 1), r = (A[2] + (B[2] - A[2]) * t) * (1 - 0.45 * smooth(0.6, 1, T1)), d = Math.hypot(x - A[0] - dx * t, z - A[1] - dz * t) / r;
          if (d >= 1) continue;
          const T = T1, h = (A[3] + (B[3] - A[3]) * t) * Math.sqrt(1 - d * d);
          if (h > bestH) {
            bestH = h;
            bestT = T;
          }
        }
        const tear = pl.tear ?? [0.1, 0.8];
        // (it dies away at its far end)
        const end = smooth(0.55, 1, bestT);
        at.add(bestH * (1 - end), pl.onset + 0.2 * bestT * bestT + 0.25 * end, (tear[0] + (tear[1] - tear[0]) * bestT) * (1 + 0.5 * end));
      }
      const q = (j * nx + i) * 4, y = soft[j * nx + i];
      at.h *= smooth(-0.1, 0.5, z - lead[i]);
      data[q] = y;
      data[q + 1] = at.h;
      data[q + 2] = at.w > 0 ? at.onset / at.w : 1;
      data[q + 3] = at.w > 0 ? at.tear / at.w : 0.5;
      if (at.h > 0.01) {
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + at.h);
        most = Math.max(most, at.h);
      }
    }
  spreadEdges(data, nx, nz);
  return { data, nx, nz, x0, z0, cell: CELL, mirror: true, y0: most ? y0 : 0, y1: most ? y1 : 0, most };
}

/** where there is no cloud the onset and tear are the nearest cloud's, so its edge does not change them */
function spreadEdges(data: Float32Array, nx: number, nz: number): void {
  for (let pass = 0; pass < 2; pass++) {
    const was = data.slice();
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const q = (j * nx + i) * 4;
        if (was[q + 1] > 0 || was[q + 2] < 1) continue;
        let n = 0, o = 0, t = 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
          const r = (b * nx + a) * 4;
          if (was[r + 2] >= 1) continue;
          n++;
          o += was[r + 2];
          t += was[r + 3];
        }
        if (n) {
          data[q + 2] = o / n;
          data[q + 3] = t / n;
        }
      }
  }
}

/** The map of one tailplane or canard, in its own frame, from its stations. */
export function drawTailMap(st: MapStation[], height: number, onset: number): VaporMap {
  const cell = 0.12;
  const xs = st.map((s) => s.x), xa = Math.min(...xs), xb = Math.max(...xs);
  const za = Math.min(...st.map((s) => s.le)), zb = Math.max(...st.map((s) => s.te));
  const x0 = xa - 0.24, z0 = za - 0.24;
  const nx = Math.ceil((xb - xa + 0.48) / cell) + 1, nz = Math.ceil((zb - za + 0.6) / cell) + 1;
  const data = new Float32Array(nx * nz * 4);
  const flip = Math.abs(st[0].x - xa) > 1e-6;
  // (from the root out, as the wing's)
  const run = st.map((s) => ({ ...s, x: Math.abs(s.x - st[0].x) }));
  const span = Math.max(1e-3, run[run.length - 1].x);
  let y0 = Infinity, y1 = -Infinity, most = 0;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const X = x0 + i * cell, z = z0 + j * cell, x = clamp(flip ? st[0].x - X : X - st[0].x, 0, span);
      const e = edges(run, x)!, c = (z - e.le) / Math.max(0.2, e.te - e.le);
      const f = (x / span) * (st.length - 1), k = Math.min(st.length - 2, Math.floor(f)), g = f - k;
      const cy = clamp(c) * 4, m = Math.min(3, Math.floor(cy));
      const at = (s: MapStation) => s.y[m] + (s.y[m + 1] - s.y[m]) * (cy - m);
      const y = at(st[k]) + (at(st[k + 1]) - at(st[k])) * g;
      const out = flip ? st[0].x - X : X - st[0].x;
      const h = height * (1 - 0.5 * e.s) * sheetShape(c, 0.03, 0.95) * (1 - smooth(0.88, 1.02, out / span)) * smooth(-0.1, 0.12, out);
      const q = (j * nx + i) * 4;
      data[q] = y;
      data[q + 1] = h;
      data[q + 2] = onset + 0.2 * e.s + 0.1 * clamp(c);
      data[q + 3] = 0.6 * clamp(c);
      if (h > 0.004) {
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + h);
        most = Math.max(most, h);
      }
    }
  return { data, nx, nz, x0, z0, cell, mirror: false, y0: most ? y0 : 0, y1: most ? y1 : 0, most };
}
