// Where the clouds are: each 14 km cell of the theater holds a few cumulus (and in a storm a towering
// cumulonimbus), always the same ones for the same weather. They are drawn into a map round the camera
// (how deep inside a cloud each spot is, the cloud's base and height, and how far the next cloud is),
// from which cloudVolume.ts makes real volumes.

import { hash2f, hash2i, Rng } from '../core/rng';
import { MAP_HALF } from '../core/constants';
import type { CloudDeck, Weather } from './weather';

export const CELL = 14000;
/** clouds are drawn out to here (m) */
export const RANGE = 75000;
/** the map: texels a side, and metres a side */
export const MAP_RES = 512;
export const MAP_SIZE = 2 * (RANGE + CELL);
/** how high a tower is before it spreads into an anvil (km): taller than this in the map means a tower */
export const TOWER_KM = 4.8;

/** one bulge of a cloud: where, how wide, how strong (1: up to the cloud's full height) */
export interface Lobe {
  x: number;
  z: number;
  rx: number;
  rz: number;
  k: number;
}
export interface Cloud {
  x: number;
  z: number;
  rx: number;
  rz: number;
  base: number;
  height: number;
  tower: boolean;
  lobes: Lobe[];
}

/** The clouds of one cell (the same every time). (GUESS: how many, how big and how high, by eye.) */
export function cloudsInCell(i: number, j: number, w: Weather, deck: CloudDeck): Cloud[] {
  const out: Cloud[] = [];
  const cx = i * CELL, cz = j * CELL;
  if (Math.abs(cx) >= MAP_HALF + 120000 || Math.abs(cz) >= MAP_HALF + 120000) return out;
  // cumulus: more and bigger clouds as the cover grows; over a solid deck they are the bumps on its top
  const onDeck = deck.solid > 0.5, cover = w.cover;
  const count = Math.floor((onDeck ? 1.5 : 0.5 + cover * 6.5) + hash2f(i, j, 7));
  for (let c = 0; c < count; c++) {
    const rng = new Rng(hash2i(i, j, 100 + c));
    const x = cx + rng.range(-0.5, 0.5) * CELL, z = cz + rng.range(-0.5, 0.5) * CELL;
    // mostly modest clouds, a few big ones
    const big = Math.pow(rng.float(), 2.2);
    const rx = 900 + (900 + 3800 * cover) * big + rng.range(0, 700), rz = rx * rng.range(0.55, 1.0);
    const base = onDeck ? deck.top - 350 : rng.range(1700, 2300) + (w.kind === 'clear' ? 400 : 0);
    const height = Math.min(4200, rx * rng.range(0.75, 1.25) * (onDeck ? 0.5 : 1));
    // a wide low body with several turrets of different heights standing on it
    const lobes: Lobe[] = [{ x, z, rx, rz, k: 0.62 }];
    const n = 3 + Math.floor(rng.float() * 3 + rx / 1100);
    for (let k = 0; k < n; k++) {
      const a = rng.range(0, Math.PI * 2), q = Math.sqrt(rng.float()) * 0.72, r = rng.range(0.3, 0.55);
      lobes.push({ x: x + Math.cos(a) * q * rx, z: z + Math.sin(a) * q * rz, rx: rx * r, rz: rx * r * rng.range(0.8, 1.2), k: rng.range(0.6, 1) });
    }
    out.push({ x, z, rx, rz, base, height, tower: false, lobes });
  }
  // storm: towering cumulonimbus with anvils
  if (w.kind === 'storm' && hash2f(i, j, 31) < 0.45) {
    const rng = new Rng(hash2i(i, j, 300));
    const x = cx + rng.range(-0.35, 0.35) * CELL, z = cz + rng.range(-0.35, 0.35) * CELL;
    const r = rng.range(2600, 4200) * 2.3, top = rng.range(8000, 10500), lean = rng.range(0, Math.PI * 2);
    out.push({ x, z, rx: r, rz: r, base: deck.base, height: top - deck.base, tower: true, lobes: [{ x, z, rx: r, rz: r, k: 1 }, { x: x + Math.cos(lean) * r * 0.45, z: z + Math.sin(lean) * r * 0.45, rx: r * 0.8, rz: r * 0.8, k: 0.55 }] });
  }
  return out;
}

export interface CloudMap {
  /** four numbers a texel: depth inside a cloud (1 its heart, 0 its rim, below 0 outside), its base, its height, the way to the nearest cloud (km) */
  data: Float32Array;
  /** the middle of the map (m) */
  x: number;
  z: number;
  /** the lowest base and highest top on it (m; 0 and 0 with no cloud) */
  low: number;
  high: number;
}

const OUT = -0.6;

/** Draw the clouds into a map, a little at a time: each `next()` does a small share (the last returns the map). */
export function* drawCloudMap(clouds: Cloud[], x: number, z: number): Generator<void, CloudMap, void> {
  const N = MAP_RES, T = MAP_SIZE / N, x0 = x - MAP_SIZE / 2, z0 = z - MAP_SIZE / 2;
  const data = new Float32Array(N * N * 4);
  const best = new Float32Array(N * N).fill(-9);
  let low = Infinity, high = 0;
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = OUT;
    data[i * 4 + 1] = 2;
    data[i * 4 + 2] = 1;
    data[i * 4 + 3] = 60;
  }
  yield;
  let work = 0;
  for (const c of clouds) {
    low = Math.min(low, c.base);
    high = Math.max(high, c.base + c.height * 1.08);
    for (const l of c.lobes) {
      // (a margin round it, so that the edge between two texels is still this cloud's)
      const mx = l.rx * 1.3 + 2 * T, mz = l.rz * 1.3 + 2 * T;
      const i0 = Math.max(0, Math.floor((l.x - mx - x0) / T)), i1 = Math.min(N - 1, Math.ceil((l.x + mx - x0) / T));
      const j0 = Math.max(0, Math.floor((l.z - mz - z0) / T)), j1 = Math.min(N - 1, Math.ceil((l.z + mz - z0) / T));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const dx = (x0 + (i + 0.5) * T - l.x) / l.rx, dz = (z0 + (j + 0.5) * T - l.z) / l.rz, d2 = dx * dx + dz * dz;
          const v = (1 - d2) * (d2 < 1 ? l.k : 1);
          const o = j * N + i;
          // (a storm tower stands through whatever small cloud is there, where it is solid itself)
          const rank = c.tower && v > 0.25 ? v + 1 : v;
          if (rank <= best[o]) continue;
          best[o] = rank;
          data[o * 4] = Math.max(OUT, v);
          data[o * 4 + 1] = c.base / 1000;
          data[o * 4 + 2] = c.height / 1000;
          if (v > -0.05) data[o * 4 + 3] = 0;
        }
      work += (i1 - i0 + 1) * (j1 - j0 + 1);
      if (work > 25000) {
        work = 0;
        yield;
      }
    }
  }
  // the way to the nearest cloud: two sweeps over the map, each texel asking its neighbours
  const S = T / 1000, D = S * Math.SQRT2, d = data;
  const ask = (o: number, p: number, s: number) => {
    const v = d[p * 4 + 3] + s;
    if (v < d[o * 4 + 3]) d[o * 4 + 3] = v;
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const o = j * N + i;
      if (i > 0) ask(o, o - 1, S);
      if (j > 0) {
        ask(o, o - N, S);
        if (i > 0) ask(o, o - N - 1, D);
        if (i < N - 1) ask(o, o - N + 1, D);
      }
    }
    if (j % 128 === 127) yield;
  }
  for (let j = N - 1; j >= 0; j--) {
    for (let i = N - 1; i >= 0; i--) {
      const o = j * N + i;
      if (i < N - 1) ask(o, o + 1, S);
      if (j < N - 1) {
        ask(o, o + N, S);
        if (i < N - 1) ask(o, o + N + 1, D);
        if (i > 0) ask(o, o + N - 1, D);
      }
    }
    if (j % 128 === 0) yield;
  }
  return { data, x, z, low: high ? low : 0, high };
}
