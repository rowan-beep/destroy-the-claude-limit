// The analytic terrain of the active theater (Triad Isles or Frostfall Strait).
//
// terrainHeight(x, z) is a pure deterministic function: the terrain worker
// uses it to build render chunks and the height grid, the main thread uses it
// for collision and landing. Everything about the three islands lives here:
// Skye's razor ridges, sea lochs and cliffs; Capri's terraced limestone crags
// and grottoes; Samos' pine hills, pebble beaches and the dividing mountain.

import { NM, WORLD_SEED, MAP_HALF } from '../core/constants';
import { duneHeight, sandColor, oasisNear, pondRadius } from './desert';
import { hash2f } from '../core/rng';
import { Simplex2 } from '../core/noise';
import { smoothstep, clamp01, clamp, lerp } from '../core/math';
import {
  ISLANDS,
  ISLAND_BY_ID,
  IslandDef,
  IslandId,
  AIRFIELDS,
  AirfieldDef,
  FIELD_FLAT,
  SKYE_LOCHS,
  CAPRI_GROTTOES,
  toIslandLocal,
  fromIslandLocal,
  activeMap,
} from './islands';

const N = new Simplex2(WORLD_SEED);
/** what nearestIsland() reports where there is no land anywhere */
const ROLE_SEA = { id: 'sea', style: 'islet', name: 'OPEN WATER', description: '', owner: 'contested', cx: 0, cz: 0, rx: 1, ry: 1, rot: 0, warp: 0, cos: 1, sin: 0, reff: 1, bound: 0 } as IslandDef;
const N2 = new Simplex2(WORLD_SEED * 7 + 3);
const N3 = new Simplex2(WORLD_SEED * 13 + 11);

export const DEEP_SEA = -460;

// Domain warp: bends the coordinates the mountain noise is sampled at, so
// ridges wander, fork and meet like real ranges instead of lining up in
// regular rows or radiating from a centre.
let WX = 0, WZ = 0;
function warp(x: number, z: number, scale: number, amp: number, seed: number): void {
  WX = x + amp * N3.fbm(x / scale + seed * 1.7, z / scale - seed * 2.3, 2);
  WZ = z + amp * N3.fbm(x / scale - seed * 3.1, z / scale + seed * 0.9, 2);
}
/** island id reported for pack-ice floes */
export const ICE = '__ice';

// ---------------------------------------------------------------------------
// Precomputed features
// ---------------------------------------------------------------------------

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  width: number;
  /** 0 at mouth .. 1 at head, for depth taper */
  t0: number;
  t1: number;
}

const skyeLochSegs: Seg[] = [];
for (const loch of SKYE_LOCHS) {
  const pts = loch.pts.map(([u, v]) => [u * NM, v * NM] as [number, number]);
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    skyeLochSegs.push({
      ax: pts[i][0],
      ay: pts[i][1],
      bx: pts[i + 1][0],
      by: pts[i + 1][1],
      width: loch.width,
      t0: i / n,
      t1: (i + 1) / n,
    });
  }
}

interface Cove {
  u: number;
  v: number;
  r: number;
  name: string;
}
const capriCoves: Cove[] = [];

interface FieldPre {
  f: AirfieldDef;
  bound: number;
}
let fieldPre: FieldPre[] = [];
let fieldsByIsland: Record<IslandId, AirfieldDef[]> = {};

/** Rebuild everything derived from the active map's layout (map change). */
export function refreshTerrainCaches(): void {
  fieldPre = AIRFIELDS.filter((f) => !f.carrier).map((f) => ({
    f,
    bound: f.length / 2 + FIELD_FLAT.alongPad + FIELD_FLAT.blend + 1500,
  }));
  fieldsByIsland = {};
  for (const i of ISLANDS) fieldsByIsland[i.id] = [];
  for (const f of AIRFIELDS) if (!f.carrier) (fieldsByIsland[f.island] ??= []).push(f);
  initCoves();
  initVolcanoes();
  initCinders();
}

// ---------------------------------------------------------------------------
// Coastline
// ---------------------------------------------------------------------------

/** Normalised warped radius: < 1 means land. */
function warpedRadius(isl: IslandDef, u: number, v: number, x: number, z: number): number {
  const nu = u / isl.rx;
  const nv = v / isl.ry;
  const r = Math.sqrt(nu * nu + nv * nv);
  const w = isl.warp;
  if (isl.style === 'tropic') {
    // small islands: the coast wanders at the island's own scale (headlands,
    // bays and points), not at the scale of a 100 km landmass
    const s = isl.reff, o = isl.cx * 0.0003;
    const t1 = N.noise(x / (s * 1.6) + o, z / (s * 1.6) - o);
    const t2 = N.noise(x / (s * 0.55) - 2.7 + o, z / (s * 0.55) + 8.8);
    const t3 = N2.noise(x / (s * 0.18), z / (s * 0.18) + o);
    const t4 = N3.noise(x / 700, z / 700);
    return r * (1 + w * (0.22 * t1 + 0.12 * t2 + 0.05 * t3) + 0.015 * t4);
  }
  const n1 = N.noise(x / 95000 + 11.3, z / 95000 - 4.1);
  const n2 = N.noise(x / 31000 - 2.7, z / 31000 + 8.8);
  const n3 = N2.noise(x / 9000, z / 9000);
  const n4 = N3.noise(x / 2600, z / 2600);
  return r * (1 + w * (0.2 * n1 + 0.085 * n2 + 0.035 * n3) + 0.012 * n4);
}

// Place Capri's grotto coves exactly on the (warped) coastline.
function initCoves(): void {
  capriCoves.length = 0;
  const capri = ISLANDS.find((i) => i.id === 'capri');
  if (!capri) return;
  for (const g of CAPRI_GROTTOES) {
    const a = (g.angle * Math.PI) / 180;
    let lo = 0.3,
      hi = 1.8;
    for (let it = 0; it < 40; it++) {
      const mid = (lo + hi) / 2;
      const u = Math.cos(a) * capri.rx * mid;
      const v = Math.sin(a) * capri.ry * mid;
      const w = fromIslandLocal(capri, u, v);
      const rr = warpedRadius(capri, u, v, w.x, w.z);
      if (rr < 1) lo = mid;
      else hi = mid;
    }
    const m = (lo + hi) / 2 - 0.004;
    capriCoves.push({ u: Math.cos(a) * capri.rx * m, v: Math.sin(a) * capri.ry * m, r: g.radius, name: g.name });
  }
}

export function getGrottoes(): { x: number; z: number; r: number; name: string }[] {
  const capri = ISLANDS.find((i) => i.id === 'capri');
  if (!capri) return [];
  return capriCoves.map((c) => {
    const w = fromIslandLocal(capri, c.u, c.v);
    return { x: w.x, z: w.z, r: c.r, name: c.name };
  });
}

// ---------------------------------------------------------------------------
// Island height models
// ---------------------------------------------------------------------------

function fieldSuppression(isl: IslandId, x: number, z: number, inner: number, outer: number): number {
  let s = 1;
  const fs = fieldsByIsland[isl];
  if (!fs) return s;
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i];
    const dx = x - f.x;
    const dz = z - f.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < outer) s = Math.min(s, smoothstep(inner, outer, d));
  }
  return s;
}

function skyeLand(x: number, z: number, u: number, v: number, d: number): number {
  const cliffMask = smoothstep(-0.15, 0.35, N.noise(x / 9000 + 3.1, z / 9000 - 1.7));
  const cliffH = (70 + 200 * (0.5 + 0.5 * N2.noise(x / 4200, z / 4200))) * cliffMask;
  const coast = cliffH * smoothstep(0, 160, d) + (1 - cliffMask) * Math.min(d * 0.045, 45);
  const moor = 300 * smoothstep(0, 17000, d) * (0.55 + 0.45 * N.fbm(x / 23000, z / 23000, 3));
  const sup = fieldSuppression('skye', x, z, 7000, 21000);
  // Massifs: broad highland blocks topped with razor-sharp ridged crests (Cuillin style).
  const massif = smoothstep(-0.18, 0.32, N2.fbm(x / 58000 + 5, z / 58000 - 9, 3)) * smoothstep(1500, 14000, d);
  warp(x, z, 22000, 6500, 1);
  const crest = N.ridged(WX / 16000, WZ / 16000, 6, 2.05, 0.52, 1.6);
  const mount = massif * sup * (650 * (0.6 + 0.4 * N3.fbm(x / 12000, z / 12000, 2)) + 2100 * Math.pow(crest, 1.35));
  const hills = N3.billow(x / 8500, z / 8500, 4) * 240 * smoothstep(0, 4500, d) * (0.4 + 0.6 * sup);
  const detail = N.fbm(x / 1500, z / 1500, 3) * 30 * smoothstep(0, 700, d);
  let h = coast + moor + mount + hills + detail;

  // Sea lochs: long, steep-sided fjords cut from the sea deep into the island.
  let lochCarve = 1;
  let lochDepth = 0;
  for (let i = 0; i < skyeLochSegs.length; i++) {
    const s = skyeLochSegs[i];
    const abx = s.bx - s.ax, aby = s.by - s.ay;
    const ab2 = abx * abx + aby * aby;
    let t = ((u - s.ax) * abx + (v - s.ay) * aby) / ab2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = s.ax + abx * t - u;
    const py = s.ay + aby * t - v;
    const dist = Math.sqrt(px * px + py * py);
    const along = lerp(s.t0, s.t1, t);
    const w = s.width * (1 - 0.55 * along) * (1 + 0.25 * N3.noise(u / 6000, v / 6000));
    if (dist < w * 3.2) {
      const k = smoothstep(w * 0.55, w * 3.2, dist);
      if (k < lochCarve) {
        lochCarve = k;
        lochDepth = -70 * (1 - along * 0.7);
      }
    }
  }
  if (lochCarve < 1) {
    // steep walls: most of the height change happens near the water
    const k = Math.pow(lochCarve, 0.55);
    h = lerp(lochDepth, h, k);
  }
  return h;
}

function terrace(h: number, step: number, riser: number): number {
  const k = h / step;
  const f = Math.floor(k);
  const fr = k - f;
  return (f + smoothstep(1 - riser, 1, fr)) * step;
}

function capriLand(x: number, z: number, u: number, v: number, d: number): number {
  const cliff = (190 + 170 * (0.5 + 0.5 * N.noise(x / 5200, z / 5200))) * smoothstep(0, 130, d);
  const sup = fieldSuppression('capri', x, z, 6000, 17000);
  const pr = 0.5 + 0.5 * N2.fbm(x / 15000 - 3, z / 15000 + 7, 4);
  const plateau = 1350 * Math.pow(pr, 1.25) * smoothstep(400, 13000, d) * (0.35 + 0.65 * sup);
  const raw = cliff + plateau;
  const terraced = lerp(raw, terrace(raw, 88, 0.24), 0.82);
  const crags = Math.pow(N.ridged(x / 3400, z / 3400, 4, 2.2, 0.5, 2.5), 3) * 340 * smoothstep(700, 4800, d) * sup;
  const detail = N3.fbm(x / 850, z / 850, 3) * 16;
  let h = terraced + crags + detail;

  // Grotto coves: small round bites of shallow turquoise water in the cliffs.
  for (let i = 0; i < capriCoves.length; i++) {
    const c = capriCoves[i];
    const du = u - c.u, dv = v - c.v;
    const dist = Math.sqrt(du * du + dv * dv);
    if (dist < c.r * 1.25) {
      const k = smoothstep(c.r * 0.82, c.r * 1.2, dist);
      h = lerp(-5 - 5 * (1 - dist / c.r), h, Math.pow(k, 0.5));
    }
  }
  return h;
}

/** Local (u) position of the Samos dividing ridge crest line for a given v. */
export function samosRidgeU(v: number): number {
  return 3200 * Math.sin(v / 26000) + 2600 * N3.noise(v / 41000, 3.7);
}

function samosLand(x: number, z: number, u: number, v: number, d: number): number {
  const beach = Math.min(d * 0.03, 20);
  const sup = fieldSuppression('samos', x, z, 6000, 19000);
  const hp = 0.5 + 0.5 * N.fbm(x / 27000 + 1.1, z / 27000 - 6.6, 5);
  const hills = Math.pow(hp, 1.45) * 1300 * smoothstep(350, 12000, d) * (0.3 + 0.7 * sup);
  const roll = N2.billow(x / 6800, z / 6800, 3) * 170 * smoothstep(150, 2800, d);
  const detail = N3.fbm(x / 1200, z / 1200, 3) * 22 * smoothstep(0, 400, d);

  // The dividing mountain: a massive N-S wall through the middle of Samos.
  const du = u - samosRidgeU(v) - 1800 * N2.noise(v / 9000 + 2.2, u / 30000);
  const wr = 11500 * (0.85 + 0.3 * (0.5 + 0.5 * N3.noise(v / 17000 - 1.1, 4.4)));
  const prof = Math.exp(-(du * du) / (wr * wr));
  const ridgeEnd = smoothstep(1200, 9500, d);
  // summits and saddles along the crest instead of an even wall
  const crest = 3100 + 1300 * N.ridged(v / 9500 + 4.2, du / 30000 + 1.3, 4, 2.0, 0.5, 1.6);
  warp(x, z, 14000, 4200, 2);
  const carve = N.ridged(WX / 9000 + 3.3, WZ / 9000 - 8.1, 3, 2.0, 0.5, 1.25);
  const ridge = crest * Math.pow(prof, 0.85) * ridgeEnd * (0.9 + 0.1 * carve) + 500 * carve * prof * ridgeEnd;
  const spurW = wr * 2.3;
  const spurs = Math.pow(N2.ridged(WX / 6800, WZ / 6800, 5, 2.1, 0.5, 1.8), 1.5) * 950 * Math.exp(-(du * du) / (spurW * spurW)) * ridgeEnd;
  return beach + hills + roll + detail + ridge + spurs;
}

// ---------------------------------------------------------------------------
// Frostfall Strait
// ---------------------------------------------------------------------------

/**
 * Arctic range: low ice cliffs at the shore, a rolling ice cap, then huge
 * ridged mountains (knife-edge crests, deep glacial valleys) reaching well
 * over 7,000 m. Airfields sit on flattened coastal plains.
 */
/**
 * Glacial approach valleys: 1 far from any runway of this island, falling to
 * 0 along the runway and its extended centreline for ~17 NM each way, so the
 * big ranges never stand in the way of a 3 degree approach.
 */
function approachValleys(islId: IslandId, x: number, z: number): number {
  const fs = fieldsByIsland[islId];
  if (!fs) return 1;
  let s = 1;
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i];
    const dx = x - f.x, dz = z - f.z;
    const along = Math.abs(dx * f.ax + dz * f.az);
    if (along > 34000) continue;
    const across = Math.abs(dx * f.rxv + dz * f.rzv);
    const out = Math.max(0, along - f.length / 2);
    const inner = 2200 + out * 0.2;
    const outer = inner + 5500 + out * 0.3;
    const k = smoothstep(inner, outer, across);
    // the valley closes gradually far out
    s = Math.min(s, lerp(k, 1, smoothstep(26000, 34000, along)));
  }
  return s;
}

/**
 * Great snow cones (Fuji-style stratovolcanoes): broad concave flanks many
 * kilometres across rising to a small summit crater, scattered over every
 * Frostfall landmass but kept clear of the airfields and their approaches.
 */
interface Volcano {
  x: number;
  z: number;
  /** base radius (m) */
  r: number;
  /** summit height above the surrounding land (m) */
  h: number;
  /** flank curvature: higher = more concave (steeper top, longer skirts) */
  k: number;
}
let volcanoesByIsland: Record<IslandId, Volcano[]> = {};

/** Distance from (x,z) to a runway's centreline extended `reach` m each way. */
function corridorDist(f: AirfieldDef, x: number, z: number, reach: number): number {
  const dx = x - f.x, dz = z - f.z;
  const along = dx * f.ax + dz * f.az;
  const across = dx * f.rxv + dz * f.rzv;
  const oa = Math.max(0, Math.abs(along) - f.length / 2 - reach);
  return Math.sqrt(oa * oa + across * across);
}

function initVolcanoes(): void {
  volcanoesByIsland = {};
  for (const isl of ISLANDS) {
    if (isl.style !== 'frost') continue;
    const list: Volcano[] = [];
    const fs = fieldsByIsland[isl.id] ?? [];
    const small = isl.id === 'hvitoy';
    const step = small ? 15000 : 33000;
    const seed = isl.id.charCodeAt(0) * 31 + isl.id.charCodeAt(1) * 7 + isl.id.length;
    for (let gv = -isl.ry; gv <= isl.ry; gv += step) {
      for (let gu = -isl.rx; gu <= isl.rx; gu += step) {
        const gi = Math.round(gu / step), gj = Math.round(gv / step);
        const r1 = hash2f(gi + seed, gj - seed * 3);
        const r2 = hash2f(gj * 5 + seed, gi * 3 - 11);
        const r3 = hash2f(gi * 7 - seed, gj * 11 + 5);
        const u = gu + (r1 - 0.5) * step * 0.75;
        const v = gv + (r2 - 0.5) * step * 0.75;
        const w = fromIslandLocal(isl, u, v);
        const rr = warpedRadius(isl, u, v, w.x, w.z);
        if (rr > (small ? 0.62 : 0.72)) continue;
        const inland = (1 - rr) * isl.reff;
        // big cones inland, smaller ones nearer the coast
        let r = (small ? 7500 : 17000) + r3 * (small ? 4000 : 15000);
        r = Math.min(r, inland * 1.15);
        if (r < 6000) continue;
        let ok = true;
        for (const f of fs) {
          const fd = Math.hypot(w.x - f.x, w.z - f.z);
          if (fd < r * 0.8 + 11000 || corridorDist(f, w.x, w.z, 30000) < r * 0.7 + 6500) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
        const h = (small ? 5000 : 5200) + (r / (small ? 11500 : 32000)) * 2600 + r2 * 900;
        list.push({ x: w.x, z: w.z, r, h, k: 1.55 + 0.5 * r1 });
      }
    }
    volcanoesByIsland[isl.id] = list;
  }
}

function volcanoHeight(islId: IslandId, x: number, z: number): number {
  const list = volcanoesByIsland[islId];
  if (!list) return 0;
  let best = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    const dx = x - c.x, dz = z - c.z;
    const d2 = dx * dx + dz * dz;
    const reach = c.r * 1.3;
    if (d2 >= reach * reach) continue;
    // an irregular footprint: the mountain's outline wanders, it is not a circle
    const wob = N3.fbm(x / (c.r * 0.8) + i * 3.1, z / (c.r * 0.8) - i * 1.7, 2);
    const t = (Math.sqrt(d2) / c.r) * (1 + 0.3 * wob);
    if (t >= 1) continue;
    // the mountain's mass: broad shoulders, a steeper summit pyramid
    const env = Math.pow(1 - t, c.k * 0.8);
    // arêtes and valleys wandering across the massif (domain-warped ridged
    // noise, not pleats radiating from the summit), several summits and cols
    warp(x, z, c.r * 0.9, c.r * 0.38, i + 5);
    // big shapes only in the multiplier (fine octaves of kilometres of height make needles)
    // smooth massing scales the mountain; the sharp arêtes are added on top at a bounded size
    const mass = N2.fbm(WX / (c.r * 0.5) + i * 11.3, WZ / (c.r * 0.5) - i * 6.1, 3);
    const rdg = N.ridged(WX / (c.r * 0.33) + i * 5.7, WZ / (c.r * 0.33) - i * 9.2, 3, 2.0, 0.5, 1.25);
    const fine = N2.ridged(WX / (c.r * 0.12) - i * 3.3, WZ / (c.r * 0.12) + i * 8.8, 4, 2.05, 0.5, 1.3);
    let h = c.h * env * (0.78 + 0.34 * mass) + (700 * rdg + 150 * fine) * Math.min(1, env * 2.5);
    // cirques: bowls scooped out of the upper flanks
    const cirque = smoothstep(0.25, 0.7, N2.noise(WX / (c.r * 0.3) - i * 2.2, WZ / (c.r * 0.3) + i * 4.4));
    h *= 1 - 0.18 * cirque * smoothstep(0.08, 0.35, t) * (1 - smoothstep(0.6, 0.9, t));
    if (h > best) best = h;
  }
  return best;
}

function frostLand(isl: IslandDef, x: number, z: number, u: number, v: number, d: number): number {
  const valley = approachValleys(isl.id, x, z);
  const coast = (22 + 38 * (0.5 + 0.5 * N.noise(x / 6000 + 2.2, z / 6000 - 5.1))) * smoothstep(0, 120, d);
  const cap = 480 * smoothstep(0, 15000, d) * (0.5 + 0.5 * N2.fbm(x / 30000 - 8, z / 30000 + 3, 3));
  const sup = fieldSuppression(isl.id, x, z, 6500, 21000) * valley;
  // broad, rounded massifs (wide shoulders instead of knife-edges)
  const massif = smoothstep(-0.38, 0.22, N2.fbm(x / 42000 + 13, z / 42000 - 4, 3)) * smoothstep(1200, 10000, d);
  warp(x, z, 26000, 7000, 3);
  const dome = 0.5 + 0.5 * N.fbm(WX / 26000 + 50, WZ / 26000 - 20, 4);
  // crests, arêtes and V-shaped glacial valleys over the mass
  const alp = N.ridged(WX / 13000 + 50, WZ / 13000 - 20, 3, 2.0, 0.5, 1.0);
  const alpFine = N2.ridged(WX / 4200 - 7, WZ / 4200 + 3, 3, 2.0, 0.5, 1.2);
  const peaks = massif * sup * (600 + 3300 * Math.pow(dome, 1.7) + 480 * alp + 180 * alpFine);
  const hills = N3.billow(x / 9000, z / 9000, 3) * 220 * smoothstep(0, 4000, d) * (0.4 + 0.6 * sup);
  // snow fills the small hollows: only gentle drifts at this scale
  const detail = N.fbm(x / 1800, z / 1800, 3) * 14 * smoothstep(0, 700, d);
  const ground = coast + cap * (0.35 + 0.65 * valley) + hills + detail;
  let h = ground + peaks;
  if (isl.id === 'hvitoy') {
    // a broad wall of mountains down the middle of the contested island, between its two airfields
    const du = u - 2600 * Math.sin(v / 9000) - 1500 * N2.noise(v / 7000 + 1.9, 3.3);
    const prof = Math.exp(-(du * du) / (8500 * 8500));
    warp(x, z, 12000, 3800, 4);
    const cut = N.ridged(WX / 9000 + 2.2, WZ / 9000 - 5.5, 3, 2.0, 0.5, 1.0);
    const wall = (3900 + 2000 * (0.5 + 0.5 * N.fbm(v / 12000 + 3.3, 7.7, 3))) * Math.pow(prof, 1.1) * smoothstep(1500, 9000, d) * (0.9 + 0.1 * cut) + 400 * cut * prof * smoothstep(1500, 9000, d);
    h = Math.max(h, ground + wall * fieldSuppression(isl.id, x, z, 5000, 14000) * valley);
  }
  // the great snow cones stand on the land (no stacking onto the massifs)
  const cone = volcanoHeight(isl.id, x, z);
  if (cone > 0) h = Math.max(h, ground + cone * sup * smoothstep(0, 3000, d));
  // the highest summits flatten off toward ~8,000 m
  if (h > 7000) h = 7000 + 1500 * Math.tanh((h - 7000) / 1500);
  return h;
}

/** Small rocky islets: ice cliffs and a single snow cone. */
function isletLand(x: number, z: number, d: number): number {
  const cliff = (40 + 50 * (0.5 + 0.5 * N.noise(x / 2500, z / 2500))) * smoothstep(0, 90, d);
  const t = 1 - smoothstep(0, 6000, d);
  const peak = 1500 * Math.pow(1 - t, 1.7) * (0.8 + 0.2 * N.fbm(x / 3800 - 9, z / 3800 + 4, 2)) * smoothstep(200, 2500, d);
  return cliff + peak + N3.fbm(x / 900, z / 900, 3) * 20;
}

/**
 * Pack ice: flat floes of all sizes with open water between them, thick near
 * the coasts and toward the edges of the map, none in the open strait.
 * Returns the floe surface height, or 0 for open water.
 */
function packIce(x: number, z: number, offshore: number): number {
  const edge = smoothstep(MAP_HALF * 0.55, MAP_HALF * 0.92, Math.max(Math.abs(x), Math.abs(z)));
  const coast = (1 - smoothstep(4000, 26000, offshore)) * smoothstep(0.1, 0.6, N2.noise(x / 55000 + 3, z / 55000 - 7) + 0.2) * 0.85;
  const mask = Math.max(edge * (0.55 + 0.45 * N3.noise(x / 40000, z / 40000)), coast);
  if (mask < 0.06) return 0;
  const C = 6200;
  const cx = Math.floor(x / C), cz = Math.floor(z / C);
  let f1 = 1e9, f2 = 1e9, bi = 0, bj = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gi = cx + i, gj = cz + j;
      const px = (gi + 0.15 + 0.7 * hash2f(gi, gj)) * C;
      const pz = (gj + 0.15 + 0.7 * hash2f(gj + 91, gi - 37)) * C;
      const dx = x - px, dz = z - pz;
      const dd = dx * dx + dz * dz;
      if (dd < f1) {
        f2 = f1;
        f1 = dd;
        bi = gi;
        bj = gj;
      } else if (dd < f2) f2 = dd;
    }
  }
  // this floe exists at all? (denser pack where the mask is strong)
  if (hash2f(bi * 7 + 3, bj * 13 - 5) > mask * 0.95) return 0;
  const d1 = Math.sqrt(f1), d2 = Math.sqrt(f2);
  // leads of open water between floes, wider in looser pack
  const gap = 110 + 520 * (1 - mask) + 120 * N3.noise(x / 1500, z / 1500);
  if (d2 - d1 < gap) return 0;
  // rounded, ragged floes: some shrink well inside their cell
  const r = C * (0.34 + 0.55 * hash2f(bj - 11, bi + 17));
  if (d1 > r * (1 + 0.14 * N.noise(x / 1400, z / 1400) + 0.05 * N2.noise(x / 300, z / 300))) return 0;
  return 1.3 + 0.4 * hash2f(bi, bj);
}


// ---------------------------------------------------------------------------
// Jade Archipelago: nineteen tropical islands, each its own landform
// ---------------------------------------------------------------------------

/**
 * Where a tropical island's reef stands and how deep its lagoon is: the big old
 * volcanic islands sit inside a barrier reef a kilometre or two offshore (a wide
 * turquoise lagoon between, Bora Bora style), the small rocky ones have a
 * fringing reef close in, an atoll's reef is its own ring.
 */
function reefPlan(isl: IslandDef): { R: number; L: number } {
  const k = isl.kind;
  if (k === 'atoll') return { R: 0, L: 0 };
  if (k === 'strato' || k === 'shield' || k === 'highland' || k === 'twin' || k === 'hills' || k === 'crescent' || k === 'ridge') {
    return { R: clamp(isl.reff * 0.15, 750, 1900), L: 7 + 9 * hash2f(isl.cx * 0.001, isl.cz * 0.001) };
  }
  if (k === 'cay') return { R: 520, L: 3 };
  return { R: 340, L: 2.4 };
}

/**
 * The sea floor off a tropical island, dOut metres from its coast: a lagoon of
 * white sand (shallow by the beach, deeper between), coral heads dotted through
 * it, the reef crest awash where the surf breaks, passes through the reef here
 * and there, then the steep reef front and the blue drop-off into the deep.
 */
function jadeSea(isl: IslandDef, dOut: number, x: number, z: number): number {
  const { R, L } = reefPlan(isl);
  const seed = isl.cx * 0.0007 + isl.cz * 0.0003;
  // the open sea beyond the reef: a steep reef front, then the blue drop-off
  const fore = (o: number, top: number) => -(top + 45 * smoothstep(0, 450, o) + 290 * smoothstep(450, 7000, o)) + N3.noise(x / 7000, z / 7000) * 6 * smoothstep(500, 4000, o);
  if (R === 0) return fore(dOut, 2.5);
  const Rw = R * (1 + 0.18 * N2.noise(x / 2600 + seed, z / 2600 - seed));
  const W = R > 600 ? 180 : 110;
  // well out past the reef the crest and the passes no longer show (and cost nothing)
  const o = dOut - Rw - W * 0.5;
  if (o > 1500) return fore(o, 2.5);
  const crest = 0.3 + 0.35 * (0.5 + 0.5 * N3.noise(x / 170, z / 170));
  // passes: gaps through the reef where the lagoon opens to the sea
  const pass = smoothstep(0.36, 0.5, N.noise(x / 3400 - seed * 7, z / 3400 + seed * 13));
  const back = Rw - W * 0.5;
  if (o > 0) return fore(o, lerp(crest + 5 * pass, 2.5, smoothstep(450, 1500, o)));
  let depth: number;
  if (dOut > back) depth = crest;
  else {
    // the lagoon: 2 m at the beach, L in the middle, rising to the back of the reef
    const t = dOut / Math.max(1, back);
    depth = lerp(2, crest, smoothstep(0.6, 1, t)) + (L - 1) * Math.pow(Math.sin(Math.PI * Math.min(1, t)), 0.75) * smoothstep(0, 0.15, t);
    // coral heads scattered through the deeper lagoon
    if (depth > 2.2) {
      const c = cells(x, z, 320, 41);
      if (c.h < 0.45) depth = lerp(0.8 + 0.6 * c.h, depth, smoothstep(25, 75, c.d1));
    }
  }
  // through a pass the water stays lagoon-deep, out to the open sea
  depth = lerp(depth, Math.max(depth, L * 0.8, 5), pass);
  return -depth;
}

/** Distance to the nearest of a jittered grid of points (cell size c), its cell hash and the 2nd nearest. */
function cells(x: number, z: number, c: number, seed: number): { d1: number; d2: number; h: number } {
  const ci = Math.floor(x / c), cj = Math.floor(z / c);
  let d1 = 1e9, d2 = 1e9, h = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gi = ci + i, gj = cj + j;
      const px = (gi + 0.15 + 0.7 * hash2f(gi + seed, gj - seed)) * c;
      const pz = (gj + 0.15 + 0.7 * hash2f(gj * 3 + seed, gi * 5 - seed)) * c;
      const dd = Math.hypot(x - px, z - pz);
      if (dd < d1) {
        d2 = d1;
        d1 = dd;
        h = hash2f(gi * 7 + seed * 3, gj * 13 - seed);
      } else if (dd < d2) d2 = dd;
    }
  }
  return { d1, d2, h };
}

/** A volcanic cone: concave flanks, radial gullies, a summit crater. r = 0 at the summit .. 1 at the base. */
function coneShape(r: number, H: number, x: number, z: number, seed: number, crater: number, k = 1.65): number {
  if (r >= 1) return 0;
  let h = H * Math.pow(1 - r, k);
  // gullies cut down the flanks by the rain
  warp(x, z, 3000, 900, seed);
  const g = N.ridged(WX / 1700 + seed, WZ / 1700 - seed, 3, 2.0, 0.5, 1.2);
  h += (g - 0.5) * 300 * Math.sin(Math.PI * Math.min(1, r * 1.15)) * Math.min(1.4, H / 1500);
  // the crater at the top: a bowl inside a raised rim
  if (crater > 0 && r < crater * 1.6) {
    const q = r / crater;
    h += H * 0.014 * Math.exp(-((q - 1) * (q - 1)) / 0.09);
    if (q < 1) h -= H * 0.085 * (1 - q * q);
  }
  return Math.max(0, h);
}

/**
 * How an old tropical volcano is worn down by the rain: deep amphitheatre valleys
 * radiating from the summit with knife-edged ridges between them (Kauai, Tahiti,
 * Moorea). a = angle round the summit, r = 0 at the summit .. 1 at the coast.
 * Returns 0 on the crests .. 1 down the valley floors, deepest on the middle flanks.
 */
function radialValleys(a: number, r: number, x: number, z: number, n: number, seed: number): number {
  return radialCut(a, r, x, z, n, seed) * Math.pow(Math.sin(Math.PI * clamp01(r * 1.06)), 0.8) * smoothstep(0.04, 0.22, r);
}

/** The radial valley pattern alone (0 on the crests .. 1 down a valley), no fading toward the summit or the coast. */
function radialCut(a: number, r: number, x: number, z: number, n: number, seed: number): number {
  const ca = Math.cos(a), sa = Math.sin(a);
  // the valleys wander and fork (noise read round a circle, so there is no seam)
  const q = a * n * 0.5 + 1.5 * N2.noise(r * 2.2 + seed + ca * 0.9, sa * 0.9 - seed) + 0.5 * N3.noise(x / 2600, z / 2600);
  // broad valley floors, sharp crests
  return Math.pow(1 - Math.abs(Math.sin(q)), 0.55);
}

/** Fine gullies scoring a volcano's flanks, radial from its summit but wandering, forking and patchy; none on the summit cone. */
function fineGullies(a: number, r: number, x: number, z: number, n: number, seed: number): number {
  const q = a * n * 0.5 + 1.8 * N2.noise(r * 3.1 + seed + Math.cos(a) * 1.3, Math.sin(a) * 1.3 - seed) + 0.9 * N3.noise(x / 700 + seed, z / 700);
  const g = Math.pow(1 - Math.abs(Math.sin(q)), 1.6);
  return g * (0.3 + 0.7 * smoothstep(-0.35, 0.45, N.noise(x / 2600 - seed, z / 2600 + seed))) * smoothstep(0.08, 0.32, r);
}

/** The same for a long range: valleys running down both sides from the crest line. u along the range (m), w = 0 on the crest .. 1 at the coast. */
function sideValleys(u: number, w: number, x: number, z: number, spacing: number, seed: number): number {
  const uu = u + spacing * 0.9 * N.noise(u / (spacing * 4.3) + seed, 3.3);
  const q = (uu / spacing) * Math.PI + 1.3 * N2.noise(w * 2.5 + seed, u / (spacing * 3)) + 0.7 * N3.noise(x / 2400, z / 2400);
  const cut = Math.pow(1 - Math.abs(Math.sin(q)), 0.55);
  return cut * Math.pow(Math.sin(Math.PI * clamp01(w * 1.05)), 0.8) * smoothstep(0.05, 0.25, w);
}

/** Kahiki: the windward side of the shield, where the sea has cut it back into tall cliffs (1 = full windward). */
function shieldWindward(nu: number, nv: number): number {
  return smoothstep(-0.15, 0.55, Math.cos(Math.atan2(nv, nu) - 0.9));
}

/** Tamaru: where the crest of the range runs (island-local, nv measured from it) and how wide each side is. */
function highlandCrest(nu: number, seed: number): number {
  return 0.2 + 0.1 * N2.noise(nu * 1.6 + seed, 3.1);
}

/**
 * How deeply a tropical island is cut by valleys at this point: 0 on the crests .. the
 * island's erosion strength down a valley floor (what the shape takes away, and what the
 * colouring darkens: wet, shaded valley floors, sunlit crests).
 */
const _ero = { id: '', x: NaN, z: NaN, e: 0 };
function erosion(isl: IslandDef, x: number, z: number, u: number, v: number): number {
  // (a chunk vertex's colour asks for the same point its height just did)
  if (x === _ero.x && z === _ero.z && isl.id === _ero.id) return _ero.e;
  const e = erosionAt(isl, x, z, u, v);
  _ero.id = isl.id;
  _ero.x = x;
  _ero.z = z;
  _ero.e = e;
  return e;
}

function erosionAt(isl: IslandDef, x: number, z: number, u: number, v: number): number {
  const seed = isl.id.charCodeAt(0) + isl.id.charCodeAt(1) * 3 + isl.id.length * 7;
  const nu = u / isl.rx, nv = v / isl.ry;
  const r = Math.sqrt(nu * nu + nv * nv) * (1 + 0.08 * N2.noise(x / 6000 + seed, z / 6000 - seed));
  const ang = Math.atan2(nv, nu);
  switch (isl.kind) {
    case 'strato':
      // a younger volcano: deep ravines (barrancos) cut into its flanks below the summit cone
      return 0.4 * radialValleys(ang, r, x, z, 15, seed) * smoothstep(0.1, 0.32, r);
    case 'shield': {
      // the rainy windward side worn into deep valleys, the dry lee side smoother (Hawaii);
      // on the windward coast the valleys are great amphitheatres opening on the sea
      const wind = shieldWindward(nu, nv);
      const radial = 0.46 * radialValleys(ang, Math.min(1, r), x, z, 16, seed) * (0.3 + 0.7 * wind);
      const amph = 0.8 * Math.pow(radialCut(ang, r, x, z, 16, seed), 1.6) * smoothstep(0.3, 0.68, r) * wind;
      return Math.max(radial, amph);
    }
    case 'highland': {
      const w = Math.abs(nv - highlandCrest(nu, seed)) / 0.8;
      return 0.46 * sideValleys(u, Math.min(1, w), x, z, 2100, seed);
    }
    case 'twin': {
      const a = Math.hypot(nu - 0.45, nv) / 0.62, b = Math.hypot(nu + 0.48, nv + 0.05) / 0.58;
      return 0.42 * radialValleys(Math.atan2(nv, nu - 0.45), Math.min(a, b), x, z, 12, seed);
    }
    case 'ridge':
      return 0.42 * sideValleys(u, Math.min(1, Math.abs(nv) / 0.75), x, z, 1500, seed);
    case 'cone':
      return 0.16 * radialValleys(ang, r, x, z, 18, seed);
    case 'spires':
    case 'caldera':
      return 0.2 * radialValleys(ang, r, x, z, 14, seed) * smoothstep(0.5, 0.75, r);
    default:
      return 0;
  }
}

/**
 * Jade: how far the mountains keep back from a runway, 0 on the airfield's plain .. 1
 * clear of it: low ground for a few kilometres round the field, and a widening valley
 * along each extended centreline so the approaches stay open between the ranges.
 */
function jadeFieldMask(islId: IslandId, x: number, z: number): number {
  const fs = fieldsByIsland[islId];
  if (!fs) return 1;
  let s = 1;
  for (let i = 0; i < fs.length; i++) {
    const f = fs[i];
    const dx = x - f.x, dz = z - f.z;
    const along = dx * f.ax + dz * f.az;
    const across = dx * f.rxv + dz * f.rzv;
    const out = Math.abs(along) - f.length / 2;
    // the field and its apron (the hangars stand to the right of the runway)
    const oa = Math.max(0, out - 700);
    const oc = Math.max(0, Math.abs(across - 250) - 1000);
    s = Math.min(s, smoothstep(1300, 6500, Math.hypot(oa, oc)));
    if (out > 0 && out < 24000) {
      const inner = 1000 + out * 0.1;
      const outer = inner + 2800 + out * 0.2;
      const k = smoothstep(inner, outer, Math.abs(across));
      s = Math.min(s, lerp(k, 1, smoothstep(17000, 24000, out)));
    }
  }
  return s;
}

/** Jade: little volcanic cones (cinder and spatter cones) on the flanks of the big volcanoes. */
interface Cinder {
  x: number;
  z: number;
  r: number;
  h: number;
}
let cindersByIsland: Record<IslandId, Cinder[]> = {};

function initCinders(): void {
  cindersByIsland = {};
  for (const isl of ISLANDS) {
    if (isl.style !== 'tropic') continue;
    const n = isl.kind === 'strato' ? 9 : isl.kind === 'shield' ? 7 : isl.kind === 'twin' ? 3 : 0;
    const list: Cinder[] = [];
    const seed = isl.id.charCodeAt(0) * 13 + isl.id.length;
    for (let k = 0; k < n * 3 && list.length < n; k++) {
      const a = hash2f(seed, k * 7 + 1) * Math.PI * 2;
      const rr = 0.3 + 0.42 * hash2f(k * 3 - 5, seed);
      const w = fromIslandLocal(isl, Math.cos(a) * rr * isl.rx, Math.sin(a) * rr * isl.ry);
      if (jadeFieldMask(isl.id, w.x, w.z) < 0.95) continue;
      const r = 450 + 500 * hash2f(k + 11, seed * 3);
      if (list.some((c) => Math.hypot(c.x - w.x, c.z - w.z) < (c.r + r) * 1.3)) continue;
      list.push({ x: w.x, z: w.z, r, h: r * (0.32 + 0.18 * hash2f(seed - k, 17)) });
    }
    cindersByIsland[isl.id] = list;
  }
}

function cinderHeight(islId: IslandId, x: number, z: number): number {
  const list = cindersByIsland[islId];
  if (!list) return 0;
  let best = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    const dx = x - c.x, dz = z - c.z;
    if (dx * dx + dz * dz > c.r * c.r) continue;
    const q = Math.sqrt(dx * dx + dz * dz) / c.r;
    // a steep cone of cinders with a small crater in its top
    let h = c.h * Math.pow(1 - q, 1.4);
    if (q < 0.22) h -= c.h * 0.35 * (1 - (q / 0.22) * (q / 0.22));
    if (h > best) best = h;
  }
  return best;
}

function tropicLand(isl: IslandDef, x: number, z: number, u: number, v: number, d: number): number {
  const H = isl.peak ?? 500;
  const seed = isl.id.charCodeAt(0) + isl.id.charCodeAt(1) * 3 + isl.id.length * 7;
  // radial distance in the island's frame, 0 at the centre .. ~1 at the coast
  const nu = u / isl.rx, nv = v / isl.ry;
  const r = Math.sqrt(nu * nu + nv * nv) * (1 + 0.08 * N2.noise(x / 6000 + seed, z / 6000 - seed));
  // wide, gently shelving sand beaches, then a low coastal plain
  const beach = Math.min(d * 0.012, 3.5);
  const plain = 18 * smoothstep(250, 2600, d) * (0.6 + 0.4 * N.fbm(x / 4200 + seed, z / 4200, 2));
  const sup = jadeFieldMask(isl.id, x, z);
  const ground = beach + plain;
  // the mountains' foot: they rise from the coastal plain a kilometre or two inland, except along
  // the rocky stretches of the bigger islands' coasts, where the sea has cut their slopes off in cliffs
  let inl = smoothstep(200, 2200, d);
  if (H > 700) {
    const cm = smoothstep(0.15, 0.5, N.noise(x / 5200 + seed, z / 5200 - seed * 0.3));
    if (cm > 0) inl = lerp(inl, smoothstep(12, 110 + 90 * (0.5 + 0.5 * N2.noise(x / 1300, z / 1300 - seed)), d), cm);
  }
  let f = 0;
  /** how much this island is worth roughing up (none on the sand and the reefs) */
  let rugged = 1;
  /** the gullies scoring its slopes: radial from (gx, gy) (island-local, normalised) or across the range */
  let gully: 'radial' | 'side' | '' = 'radial';
  let gullies = 64;
  let gx = 0, gy = 0;
  /** the lowland hills between the coast and the mountains (m) */
  let hills = 0;
  switch (isl.kind) {
    case 'strato': {
      // a great stratovolcano: a steep summit cone above long concave flanks and a broad apron
      const t = Math.min(1, r);
      f = H * (0.72 * Math.pow(1 - t, 2.4) + 0.28 * Math.pow(1 - t, 1.1));
      // rain gullies and lava ridges down the flanks, and the summit crater
      warp(x, z, 3000, 900, seed);
      const g = N.ridged(WX / 1500 + seed, WZ / 1500 - seed, 3, 2.0, 0.5, 1.2);
      f += (g - 0.5) * 380 * Math.sin(Math.PI * Math.min(1, t * 1.1)) * (1 - 0.6 * smoothstep(0.3, 0.06, t));
      if (t < 0.075) {
        const q = t / 0.05;
        f += H * 0.012 * Math.exp(-((q - 1) * (q - 1)) / 0.08);
        if (q < 1) f -= H * 0.055 * (1 - q * q);
      }
      f *= inl;
      hills = 120;
      gullies = 80;
      break;
    }
    case 'shield': {
      // broad and low-angled, a summit plateau with a pit crater; on the windward side the sea has
      // cut the flank off in a wall of cliffs hundreds of metres tall (the profile runs on as if the
      // island were bigger)
      const t = Math.min(1, r);
      const wind = shieldWindward(nu, nv);
      const tt = t * (1 - 0.24 * wind);
      f = H * Math.pow(1 - tt, 1.3) - (t < 0.07 ? H * 0.06 * (1 - t / 0.07) : 0);
      warp(x, z, 4000, 1200, seed);
      f += N.ridged(WX / 2200 + seed, WZ / 2200, 3, 2.0, 0.5, 1.2) * 220 * Math.sin(Math.PI * t);
      const cliffEdge = smoothstep(12, 150 + 120 * (0.5 + 0.5 * N2.noise(x / 1800, z / 1800)), d);
      f *= lerp(inl, cliffEdge, wind);
      hills = 110 * (1 - wind);
      gullies = 76;
      break;
    }
    case 'highland': {
      // a range down the island's long axis, north of the middle (the plain and the runway lie south
      // of it): a steep north face, long spurs falling south to the plain, summits and cols on the crest
      warp(x, z, 9000, 2500, seed);
      const sv = nv - highlandCrest(nu, seed);
      const w = (sv > 0 ? 0.32 : 0.58) * (0.85 + 0.3 * (0.5 + 0.5 * N2.noise(nu * 2.3 - seed, 7.7)));
      const spine = Math.exp(-((sv / w) * (sv / w))) * Math.pow(1 - smoothstep(0.42, 1.0, Math.abs(nu)), 1.3);
      // a few great massifs along the crest with high cols between them, a spur range branching south
      const peaks = Math.pow(0.5 + 0.5 * N.fbm(WX / 8000 + seed, WZ / 8000, 3), 1.4);
      const rdg = N.ridged(WX / 3000 + seed, WZ / 3000 - seed, 4, 2.0, 0.5, 1.25);
      const spurU = nu - 0.18 - 0.08 * N2.noise(nv * 2 + seed, 2.2);
      const spur = Math.exp(-((spurU / 0.13) * (spurU / 0.13))) * smoothstep(0.55, 0.05, -sv) * smoothstep(-0.75, -0.15, nv) * (sv < 0 ? 1 : 0);
      const mass = Math.max(spine * (0.32 + 0.95 * peaks), 0.55 * spur * (0.5 + 0.5 * peaks));
      f = (H * 0.9 * mass + 420 * rdg * Math.sqrt(Math.max(spine, spur * 0.6)) + 160 * N2.fbm(x / 3000, z / 3000, 3)) * inl;
      hills = 140;
      gully = 'side';
      break;
    }
    case 'karst': {
      // limestone towers (Ha Long Bay, El Nido): sheer walls, jungle-domed tops, all sizes,
      // some merged into massifs; low jungle between them
      const c = cells(x, z, 820, seed);
      const tall = c.h < 0.78 ? 0.35 + 0.65 * hash2f(seed, Math.floor(c.h * 997)) : 0;
      const rad = (240 + 220 * c.h) * (1 + 0.18 * N2.noise(x / 260, z / 260));
      const core = rad * 0.74;
      // a rounded dome on top of near-vertical walls
      const dome = 1 - 0.3 * Math.pow(Math.min(1, c.d1 / core), 2);
      const wall = 1 - smoothstep(core, rad, c.d1);
      const tower = tall * H * dome * Math.pow(wall, 0.3) * (0.9 + 0.1 * N3.noise(x / 140, z / 140));
      f = Math.max(tower, 45 * inl * (0.5 + 0.5 * N.fbm(x / 1500, z / 1500, 2)));
      // the towers stand right at the waterline too: sea cliffs
      f *= smoothstep(0, 60, d) * 0.6 + 0.4;
      rugged = 0.4;
      gully = '';
      break;
    }
    case 'atoll': {
      // a ring of reef awash, palm-covered islets (motus) standing on parts of it and passes
      // cut through it; inside, a turquoise lagoon dotted with coral heads
      const ring = isl.reff * 0.2 * (0.8 + 0.4 * (0.5 + 0.5 * N2.noise(x / 2500, z / 2500)));
      if (d > ring) {
        let depth = 2.5 + 13 * smoothstep(ring, ring + 2600, d) + N3.noise(x / 300, z / 300) * 0.8;
        const c = cells(x, z, 300, 17);
        if (c.h < 0.5) depth = lerp(0.7 + 0.8 * c.h, depth, smoothstep(30, 85, c.d1));
        return -depth;
      }
      const across = Math.sin(Math.PI * Math.min(1, d / ring));
      const motu = smoothstep(-0.05, 0.25, N.noise(x / 1900 + seed, z / 1900 - seed));
      const pass = smoothstep(0.42, 0.58, N2.noise(x / 2700 - seed, z / 2700 + seed));
      let a = -0.45 + 0.25 * N3.noise(x / 150, z / 150);
      a = lerp(a, 0.3 + 2.6 * Math.pow(across, 0.6), motu * (1 - pass));
      return lerp(a, -2, pass);
    }
    case 'caldera': {
      // the broken rim of a sunken volcano round a flooded crater: sheer inner walls, long outer slopes
      const crest = 0.7 + 0.04 * N2.noise(x / 2500, z / 2500);
      if (r < 0.52) return -6 - 30 * smoothstep(0.5, 0.2, r);
      const inner = Math.pow(smoothstep(0.5, crest, r), 0.55);
      const outer = Math.pow(1 - smoothstep(crest, 1.04, r), 1.4);
      const rim = r < crest ? inner : outer;
      const breach = smoothstep(0.75, 0.95, Math.cos(Math.atan2(nv, nu) - 0.6));
      f = H * rim * (1 - 0.92 * breach) * (0.78 + 0.22 * N.fbm(x / 1800 + seed, z / 1800, 3)) * Math.max(inl, smoothstep(10, 120, d) * (r < crest ? 1 : 0));
      hills = 60;
      gullies = 48;
      break;
    }
    case 'twin': {
      const a = Math.hypot(nu - 0.45, nv) / 0.62, b = Math.hypot(nu + 0.48, nv + 0.05) / 0.58;
      f = Math.max(coneShape(a, H, x, z, seed, 0.08, 1.75), coneShape(b, H * 0.8, x, z, seed + 5, 0.08, 1.75), 0.36 * H * Math.exp(-Math.pow(nv / 0.3, 2)) * (1 - smoothstep(0.4, 0.9, Math.abs(nu)))) * inl;
      hills = 90;
      gullies = 40;
      if (a > b) gx = -0.48, gy = -0.05;
      else gx = 0.45;
      break;
    }
    case 'ridge': {
      // a knife-edged ridge: straight steep sides, a sharp crest that wanders, peaks and notches along it
      warp(x, z, 5000, 1300, seed);
      const along = 1 - Math.pow(Math.min(1, Math.abs(nu)), 2.2);
      const cv = nv - 0.12 * N2.noise(nu * 2.2 + seed, 1.3);
      const prof = Math.pow(Math.max(0, 1 - Math.abs(cv) / 0.7), 1.45);
      f = (H * along * prof * (0.62 + 0.38 * N.fbm(WX / 3600 + seed, WZ / 3600, 3)) + 300 * N.ridged(WX / 1800, WZ / 1800 + seed, 3, 2.0, 0.5, 1.2) * prof * along) * inl;
      hills = 50;
      gully = 'side';
      break;
    }
    case 'mesa': {
      // a flat-topped plateau: a sheer cliff band on a talus apron, ledges and benches in the walls,
      // a gently rolling top cut by a few ravines
      const edge = d + 300 * N2.noise(x / 2000, z / 2000) + 90 * N.noise(x / 520, z / 520);
      const top = smoothstep(isl.reff * 0.17, isl.reff * 0.215, edge);
      const apron = smoothstep(isl.reff * 0.03, isl.reff * 0.17, edge);
      const raw = H * (0.18 * apron + 0.82 * top);
      f = lerp(raw, terrace(raw, 70, 0.3), 0.55 * (1 - top * top)) + 24 * N.fbm(x / 900, z / 900, 3) * top + 30 * inl * (1 - top);
      rugged = 0.5;
      gully = '';
      break;
    }
    case 'cone':
      f = coneShape(r * 1.05, H, x, z, seed, 0.1, 1.5) * Math.max(smoothstep(100, 900, d), inl);
      hills = 40;
      gullies = 44;
      break;
    case 'spires': {
      // needle peaks: slender, near-vertical spires of rock in clusters out of a jungle-covered massif,
      // the tallest in the middle, the odd one standing alone near the shore
      // (read through a warp, so the spires are lumpy, leaning and buttressed, not perfect cones)
      warp(x, z, 700, 260, seed + 4);
      const c = cells(WX, WZ, 1100, seed);
      const cluster = smoothstep(-0.25, 0.35, N.noise(x / 4200 + seed, z / 4200 - seed)) * (1 - smoothstep(0.35, 0.95, r)) + (c.h < 0.08 ? 0.6 : 0);
      const has = c.h < 0.7 * Math.min(1, cluster * 1.5) ? 1 : 0;
      const k = (0.45 + 0.55 * hash2f(seed, Math.floor(c.h * 7919))) * (0.55 + 0.45 * (1 - smoothstep(0.1, 0.8, r)));
      const R = 380 + 300 * hash2f(Math.floor(c.h * 3571), seed);
      const q = Math.max(0, 1 - c.d1 / (R * (1 + 0.15 * N2.noise(x / 180, z / 180))));
      let spire = has * H * k * Math.pow(q, 1.15) * smoothstep(0.98, 0.62, r);
      // fluted walls: ribs and gullies running down each spire
      if (spire > 50) spire *= 0.9 + 0.2 * N.ridged(x / 150 + seed, z / 150, 2, 2.0, 0.5, 1.3);
      const base = 520 * inl * Math.pow(Math.max(0, 1 - r), 0.8) * (0.75 + 0.25 * N.fbm(x / 2500, z / 2500, 2)) + 50 * inl;
      f = Math.max(spire, base) + 0.18 * Math.min(spire, base);
      hills = 40;
      gully = '';
      break;
    }
    case 'hills': {
      // rolling green hills: rounded tops, winding valleys between them
      const b = N.billow(x / 2400 + seed, z / 2400, 3);
      f = H * 1.15 * inl * (0.22 + 0.78 * (0.5 + 0.5 * N.fbm(x / 3300 + seed, z / 3300, 4))) * (0.55 + 0.45 * b) * (1 - smoothstep(0.55, 1.02, r));
      rugged = 0.5;
      gully = '';
      break;
    }
    case 'crescent': {
      // a bay bitten out of one side: the sea fills the hollow of the crescent
      const bay = Math.hypot(nu - 0.55, nv) < 0.62;
      if (bay) return -4 - 18 * smoothstep(0.62, 0.2, Math.hypot(nu - 0.55, nv));
      f = H * Math.exp(-Math.pow((r - 0.45) / 0.3, 2)) * (0.75 + 0.25 * N.fbm(x / 2200 + seed, z / 2200, 3)) * inl;
      hills = 50;
      gully = 'side';
      break;
    }
    default:
      // sand cay
      return Math.min(d * 0.01, 2.6) + 0.6 * N3.noise(x / 200, z / 200);
  }
  // valleys and knife ridges worn into the old volcanoes and ranges
  if (f > 0) f *= 1 - erosion(isl, x, z, u, v);
  // cinder cones on the big volcanoes' flanks
  const cinder = cinderHeight(isl.id, x, z);
  if (cinder > 0) f += cinder * inl;
  if (f > 0 && rugged > 0) {
    // the slopes are scored by gullies running straight down them (radial on the volcanoes,
    // across the range on the long islands), with rough knobs and spurs between
    let gul: number;
    if (gully === 'radial') gul = fineGullies(Math.atan2(nv - gy, nu - gx), Math.hypot(nu - gx, nv - gy), x, z, gullies, seed + 3); else if (gully === 'side') gul = Math.pow(1 - Math.abs(Math.sin((u / 650) * Math.PI + 1.2 * N2.noise(x / 1900, z / 1900 + seed))), 1.8);
    else gul = 0;
    warp(x, z, 1400, 380, seed + 9);
    const rr = N2.ridged(WX / 820 + seed, WZ / 820, 3, 2.1, 0.5, 1.35) - 0.45;
    f += (rr * (5 + 0.028 * f) - gul * 0.07 * f * smoothstep(40, 400, f)) * rugged;
  }
  // rolling foothills on the lowland between the beaches and the mountains
  if (hills > 0) f += (N3.billow(x / 2300 + seed, z / 2300, 3) - 0.18) * hills * smoothstep(350, 2600, d) * (1 - smoothstep(0.2 * H, 0.55 * H, f));
  return ground + Math.max(0, f) * sup;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface TerrainInfo {
  h: number;
  island: IslandId | null;
  /** metres inland from the coast (negative = offshore) */
  inland: number;
  /** 0..1 airfield levelling weight */
  field: number;
  /** the island whose coast is nearest (offshore too; null far out at sea) */
  near?: IslandId | null;
}

const _loc = { u: 0, v: 0 };

function seaFloor(dOut: number, x: number, z: number): number {
  const depth = activeMap.id === 'frost'
    ? 3 + 70 * smoothstep(0, 4500, dOut) + 450 * smoothstep(4500, 30000, dOut)
    : activeMap.id === 'jade'
      ? // reef flats and turquoise shallows a kilometre or two wide, then the blue drop-off
        1.5 + 9 * smoothstep(0, 1800, dOut) + 320 * smoothstep(1800, 9000, dOut)
      : 2 + 42 * smoothstep(0, 3200, dOut) + 400 * smoothstep(3200, 42000, dOut);
  return -depth + N3.noise(x / 7000, z / 7000) * 6 * smoothstep(0, 4000, dOut);
}

export function terrainInfo(x: number, z: number, out: TerrainInfo): TerrainInfo {
  let best = DEEP_SEA;
  let bestIsland: IslandId | null = null;
  let bestInland = -1e9;
  let near: IslandId | null = null;
  // the Dune Sea: sand everywhere, no coast (its regions only name the ground)
  const dune = activeMap.id === 'dune';
  if (dune) {
    best = duneHeight(x, z);
    bestIsland = x < -15 * NM ? 'ergwest' : x > 15 * NM ? 'ergeast' : 'qasr';
    bestInland = 1e5;
    near = bestIsland;
  }
  for (let i = 0; i < (dune ? 0 : ISLANDS.length); i++) {
    const isl = ISLANDS[i];
    const dx = x - isl.cx, dz = z - isl.cz;
    if (dx * dx + dz * dz > isl.bound * isl.bound) continue;
    toIslandLocal(isl, x, z, _loc);
    const rr = warpedRadius(isl, _loc.u, _loc.v, x, z);
    const d = (1 - rr) * isl.reff;
    let h: number;
    if (d <= 0) {
      h = isl.style === 'tropic' ? jadeSea(isl, -d, x, z) : seaFloor(-d, x, z);
    } else {
      if (isl.style === 'tropic') h = tropicLand(isl, x, z, _loc.u, _loc.v, d);
      else if (isl.style === 'frost') h = frostLand(isl, x, z, _loc.u, _loc.v, d);
      else if (isl.style === 'islet') h = isletLand(x, z, d);
      else if (isl.style === 'skye') h = skyeLand(x, z, _loc.u, _loc.v, d);
      else if (isl.style === 'capri') h = capriLand(x, z, _loc.u, _loc.v, d);
      else h = samosLand(x, z, _loc.u, _loc.v, d);
      // meet the sea floor profile (-2 m at the waterline) continuously
      h -= 2 * (1 - smoothstep(0, 30, d));
    }
    if (h > best) best = h;
    if (d > bestInland) {
      bestInland = d;
      bestIsland = d > 0 ? isl.id : null;
      near = isl.id;
    }
  }
  if (best === DEEP_SEA && !dune) {
    best = DEEP_SEA + N3.noise(x / 20000, z / 20000) * 30;
  }
  // Frostfall: pack ice floating on the sea
  if (best < 0.5 && activeMap.id === 'frost') {
    const floe = packIce(x, z, -bestInland);
    if (floe > 0) {
      best = floe;
      bestIsland = ICE;
      bestInland = 0;
    }
  }

  // Approach corridors: valleys along each runway's extended centreline keep
  // the terrain under a 2.3 deg plane so every 3 deg ILS glideslope is flyable.
  best = carveApproaches(x, z, best);

  // Airfields: level the terrain to field elevation with a smooth blend.
  let fieldW = 0;
  for (let i = 0; i < fieldPre.length; i++) {
    const fp = fieldPre[i];
    const f = fp.f;
    const dx = x - f.x, dz = z - f.z;
    if (Math.abs(dx) > fp.bound || Math.abs(dz) > fp.bound) continue;
    const along = dx * f.ax + dz * f.az;
    const across = dx * f.rxv + dz * f.rzv;
    const ha = f.length / 2 + FIELD_FLAT.alongPad;
    const oa = Math.max(0, Math.abs(along) - ha);
    const oc = Math.max(0, FIELD_FLAT.acrossMin - across, across - FIELD_FLAT.acrossMax);
    const dist = Math.sqrt(oa * oa + oc * oc);
    const w = 1 - smoothstep(0, FIELD_FLAT.blend, dist);
    if (w > 0) {
      best = lerp(best, f.elev, w);
      if (w > fieldW) fieldW = w;
      if (w > 0.5) {
        bestIsland = f.island;
        if (bestInland < 500) bestInland = 500;
      }
    }
  }
  out.h = best;
  out.island = bestIsland;
  out.inland = bestInland;
  out.field = fieldW;
  out.near = near;
  return out;
}

const APPROACH_LEN = 13 * NM;
const APPROACH_TAN = Math.tan((2.0 * Math.PI) / 180);

function carveApproaches(x: number, z: number, h: number): number {
  if (h <= 0) return h;
  for (let i = 0; i < fieldPre.length; i++) {
    const f = fieldPre[i].f;
    const dx = x - f.x, dz = z - f.z;
    const reach = APPROACH_LEN + f.length / 2;
    if (dx * dx + dz * dz > reach * reach) continue;
    const along = dx * f.ax + dz * f.az;
    const across = dx * f.rxv + dz * f.rzv;
    // distance before whichever threshold we are beyond
    const d = Math.abs(along) - f.length / 2;
    if (d <= -200 || d > APPROACH_LEN) continue;
    const dd = Math.max(0, d);
    // valley width grows with distance; ragged walls so it reads as a valley, not a trench
    const halfW = (800 + dd * 0.14) * (1 + 0.28 * N2.noise(along / 5200 + i * 7.1, across > 0 ? 1.7 : -1.7));
    const ac = Math.abs(across);
    if (ac > halfW) continue;
    const w = (1 - smoothstep(halfW * 0.35, halfW, ac)) * (1 - smoothstep(APPROACH_LEN * 0.78, APPROACH_LEN, dd));
    // keep a little of the relief above a 2 deg plane (well under the 3 deg glideslope)
    const cap = f.elev + APPROACH_TAN * dd - 15;
    if (h > cap) h -= w * (h - cap) * 0.88;
  }
  return h;
}

const _info: TerrainInfo = { h: 0, island: null, inland: 0, field: 0 };

/** Terrain height (m above mean sea level) at a world position. Sea floor is negative. */
export function terrainHeight(x: number, z: number): number {
  // (the Dune Sea's sand runs on past the map's edge to the horizon)
  if ((x < -MAP_HALF - 50000 || x > MAP_HALF + 50000 || z < -MAP_HALF - 50000 || z > MAP_HALF + 50000) && activeMap.id !== 'dune') return DEEP_SEA;
  return terrainInfo(x, z, _info).h;
}

/** Height of the surface an aircraft can touch: terrain or water. */
export function surfaceHeight(x: number, z: number): number {
  const h = terrainHeight(x, z);
  return h > 0 ? h : 0;
}

/** Terrain normal by central differences. */
export function terrainNormal(x: number, z: number, eps = 8): { x: number; y: number; z: number } {
  const hL = terrainHeight(x - eps, z);
  const hR = terrainHeight(x + eps, z);
  const hD = terrainHeight(x, z - eps);
  const hU = terrainHeight(x, z + eps);
  const nx = hL - hR;
  const nz = hD - hU;
  const ny = 2 * eps;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
  return { x: nx / l, y: ny / l, z: nz / l };
}

// ---------------------------------------------------------------------------
// Surface appearance & vegetation (used by the chunk worker)
// ---------------------------------------------------------------------------

export interface SurfaceColor {
  r: number;
  g: number;
  b: number;
  /** 0..1 how much of the ground here lies under the trees (Jade: the forest floor's shade near the camera) */
  f?: number;
  /**
   * Jade only: what the ground is made of, for the terrain shader's close-up textures (0..1 each):
   * bare rock (cliffs, crags, cinders), sand, grass (clearings, meadows, the alpine grassland) and snow.
   */
  mRock?: number;
  mSand?: number;
  mGrass?: number;
  mSnow?: number;
}

function mix3(out: SurfaceColor, r: number, g: number, b: number, t: number): void {
  out.r += (r - out.r) * t;
  out.g += (g - out.g) * t;
  out.b += (b - out.b) * t;
}

/**
 * Ground colour for a terrain vertex. No grass anywhere: bare earth, peat,
 * limestone, rock, pebble, sand and snow, with darker forest-floor tones where
 * trees are dense so distant forests read correctly.
 */
export function surfaceColor(x: number, z: number, info: TerrainInfo, slope: number, out: SurfaceColor): SurfaceColor {
  const h = info.h;
  const n1 = N3.noise(x / 420, z / 420);
  const n2 = N.noise(x / 2300, z / 2300);
  const n3 = N2.noise(x / 90, z / 90);
  const vary = 0.5 + 0.5 * n1;

  out.f = 0;
  if (activeMap.id === 'dune') return sandColor(x, z, h, slope, info.field, out);
  if (activeMap.id === 'frost') return frostColor(x, z, info, slope, out, n1, n2, n3);
  if (activeMap.id === 'jade') return jadeColor(x, z, info, slope, out, n1, n2, n3);
  if (h < 0.5) {
    // sea bed: sand shallows fading to deep blue-black
    const depth = -h;
    out.r = 0.78;
    out.g = 0.72;
    out.b = 0.56;
    mix3(out, 0.5, 0.62, 0.6, smoothstep(0, 6, depth));
    mix3(out, 0.1, 0.22, 0.3, smoothstep(4, 40, depth));
    mix3(out, 0.03, 0.07, 0.12, smoothstep(40, 200, depth));
    return out;
  }

  const isl = info.island;
  if (isl === 'skye') {
    // peat and heather browns, dark basalt rock
    out.r = 0.36 + 0.06 * vary;
    out.g = 0.29 + 0.04 * vary;
    out.b = 0.22 + 0.03 * vary;
    mix3(out, 0.44, 0.33, 0.27, 0.35 * (0.5 + 0.5 * n2));
  } else if (isl === 'capri') {
    // terra rossa soil and pale limestone
    out.r = 0.58 + 0.06 * vary;
    out.g = 0.4 + 0.05 * vary;
    out.b = 0.3 + 0.04 * vary;
    mix3(out, 0.7, 0.63, 0.53, smoothstep(0.1, 0.8, n2) * 0.45);
  } else {
    // Samos: warm red-brown earth like the reference screenshots
    out.r = 0.62 + 0.06 * vary;
    out.g = 0.44 + 0.05 * vary;
    out.b = 0.38 + 0.04 * vary;
    mix3(out, 0.7, 0.52, 0.46, 0.4 * (0.5 + 0.5 * n2));
  }

  // forest floor darkening where trees are dense
  const fd = treeDensity(x, z, info, slope);
  if (fd > 0) {
    if (isl === 'samos') mix3(out, 0.22, 0.26, 0.16, fd * 0.75);
    else if (isl === 'capri') mix3(out, 0.3, 0.32, 0.2, fd * 0.6);
    else mix3(out, 0.25, 0.26, 0.18, fd * 0.6);
  }

  // rock on steep slopes
  const rockT = smoothstep(0.42, 0.72, slope + n3 * 0.06);
  if (rockT > 0) {
    // warm, weathered limestone (not snow-white)
    if (isl === 'capri') mix3(out, 0.74 + 0.05 * n2, 0.66 + 0.04 * n2, 0.55 + 0.03 * n2, rockT);
    else if (isl === 'skye') mix3(out, 0.3, 0.3, 0.31, rockT);
    else mix3(out, 0.52, 0.47, 0.44, rockT);
  }

  // beaches: pebbles on Samos, pale sand elsewhere
  const beachT = (1 - smoothstep(60, 260, info.inland)) * (1 - smoothstep(4, 16, h)) * (1 - rockT);
  if (beachT > 0) {
    if (isl === 'samos') mix3(out, 0.62 + 0.08 * n3, 0.6 + 0.08 * n3, 0.56 + 0.08 * n3, beachT);
    else mix3(out, 0.82, 0.76, 0.6, beachT);
  }

  // high altitude: scree then snow
  const snowLine = isl === 'samos' ? 3500 : 2150;
  const scree = smoothstep(snowLine - 900, snowLine - 200, h + n2 * 150);
  if (scree > 0) mix3(out, 0.5, 0.49, 0.48, scree * 0.6);
  const snow = smoothstep(snowLine, snowLine + 350, h + n2 * 180) * (1 - smoothstep(0.75, 0.95, slope));
  if (snow > 0) mix3(out, 0.93, 0.94, 0.97, snow);

  // airfield grounds: dry compacted earth
  if (info.field > 0.3) mix3(out, 0.55, 0.49, 0.41, smoothstep(0.3, 0.9, info.field) * 0.85);
  return out;
}

/** Frostfall: snow and ice everywhere, dark rock on the steep faces, pale floes. */
function frostColor(x: number, z: number, info: TerrainInfo, slope: number, out: SurfaceColor, n1: number, n2: number, n3: number): SurfaceColor {
  const h = info.h;
  if (info.island === ICE) {
    // sea ice: blue-white, a little grey where it is thin
    const v = 0.5 + 0.5 * n1;
    out.r = 0.82 + 0.08 * v;
    out.g = 0.88 + 0.06 * v;
    out.b = 0.93 + 0.04 * v;
    return out;
  }
  if (h < 0.5) {
    // sea bed: pale glacial silt in the shallows, fading to the deep
    const depth = -h;
    out.r = 0.55;
    out.g = 0.7;
    out.b = 0.76;
    mix3(out, 0.2, 0.42, 0.56, smoothstep(2, 25, depth));
    mix3(out, 0.04, 0.1, 0.2, smoothstep(25, 220, depth));
    return out;
  }
  // wind-packed snow with faint blue in the hollows
  const v = 0.5 + 0.5 * n1;
  out.r = 0.9 + 0.05 * v;
  out.g = 0.92 + 0.05 * v;
  out.b = 0.96 + 0.03 * v;
  mix3(out, 0.8, 0.86, 0.94, 0.3 * (0.5 + 0.5 * n2));
  // exposed rock only where it is too steep for snow to hold (beyond ~48 deg),
  // dark and crisp; everything gentler stays under snow
  const rockT = smoothstep(0.75, 0.92, slope + n3 * 0.02);
  if (rockT > 0) mix3(out, 0.2 + 0.03 * n2, 0.2 + 0.03 * n2, 0.22 + 0.025 * n2, rockT);
  // blue-grey ice cliffs at the shore
  const shore = (1 - smoothstep(40, 220, info.inland)) * (1 - smoothstep(10, 70, h));
  if (shore > 0) mix3(out, 0.62, 0.72, 0.8, shore * 0.7);
  // airfields: ploughed, compacted snow and gravel
  if (info.field > 0.3) mix3(out, 0.66, 0.68, 0.7, smoothstep(0.3, 0.9, info.field) * 0.8);
  return out;
}

const VOLCANIC = new Set(['strato', 'shield', 'cone', 'twin', 'caldera']);
const LIMESTONE = new Set(['karst', 'spires']);

const _cl = { u: 0, v: 0 };

/** Jade: cleared ground on the low coastal plains (fields, red laterite, grass), 0..1. No trees grow there. */
const _clr = { x: NaN, z: NaN, h: NaN, c: 0 };
function jadeClearing(x: number, z: number, h: number, inland: number): number {
  if (h > 90 || inland < 300) return 0;
  // (the colouring asks twice for each vertex: for the forest and for the clearing itself)
  if (x === _clr.x && z === _clr.z && h === _clr.h) return _clr.c;
  _clr.x = x;
  _clr.z = z;
  _clr.h = h;
  return (_clr.c = clearingAt(x, z, h));
}

function clearingAt(x: number, z: number, h: number): number {
  // warped and ragged-edged: fields and pasture, never round blobs
  const w = 0.4 * N.noise(x / 700 + 1.1, z / 700 - 2.3);
  const n = N3.noise(x / 1600 + 3.3 + w, z / 1600 - 7.1 - w) + 0.14 * N2.noise(x / 230 + 5.1, z / 230 + 0.7);
  return smoothstep(0.6, 0.7, n) * (1 - smoothstep(40, 90, h));
}

/**
 * Jade Archipelago: white coral sand and black volcanic sand, lagoons with coral heads and
 * seagrass, reef crests, a mosaic of jungle greens, clearings on the plains, lava flows on
 * the young volcanoes, cinder summits, grey limestone walls.
 */
function jadeColor(x: number, z: number, info: TerrainInfo, slope: number, out: SurfaceColor, n1: number, n2: number, n3: number): SurfaceColor {
  const h = info.h;
  out.mRock = out.mSand = out.mGrass = out.mSnow = 0;
  const isl = info.island ? ISLAND_BY_ID[info.island] : info.near ? ISLAND_BY_ID[info.near] : undefined;
  const kind = isl?.kind;
  const volcanic = !!kind && VOLCANIC.has(kind);
  if (h < 0.5) {
    const depth = -h;
    const dOut = -info.inland;
    // white coral sand
    out.r = 0.9;
    out.g = 0.88;
    out.b = 0.76;
    const R = isl ? reefPlan(isl).R : 0;
    if (isl && dOut < (R > 0 ? R + 300 : 300)) {
      // a few seagrass beds and coral heads on the lagoon floor
      const grass = smoothstep(0.4, 0.65, N2.noise(x / 650 + 9, z / 650 - 4)) * smoothstep(1.5, 4, depth) * (R > 0 ? 1 - smoothstep(R * 0.7, R, dOut) : 0);
      mix3(out, 0.42, 0.48, 0.32, grass * 0.45);
      if (depth > 1.2 && depth < 20) {
        const c = cells(x, z, 320, 41);
        mix3(out, 0.55 + 0.1 * c.h, 0.47, 0.38, (1 - smoothstep(30, 70, c.d1)) * (c.h < 0.3 ? 0.6 : 0) * smoothstep(1.2, 3, depth));
      }
      // the reef crest: coral and coralline algae, ochre and rose with dark patches
      const crest = R > 0 ? 1 - smoothstep(60, 230, Math.abs(dOut - R)) : depth < 1.5 ? 1 : 0;
      if (crest > 0) {
        mix3(out, 0.72 + 0.06 * n3, 0.6 + 0.05 * n3, 0.5 + 0.04 * n3, crest * 0.85);
        mix3(out, 0.34, 0.32, 0.25, crest * smoothstep(0.1, 0.5, N3.noise(x / 90, z / 90)) * 0.6);
      }
    }
    // a sea cliff's foot: rock, not sand (its colour runs up the wall to the next vertex)
    const foot = smoothstep(0.12, 0.3, slope);
    if (foot > 0) {
      if (kind && LIMESTONE.has(kind)) mix3(out, 0.22, 0.25, 0.2, foot);
      else mix3(out, 0.16, 0.16, 0.15, foot);
    }
    out.mSand = (1 - foot) * (1 - smoothstep(4, 14, depth));
    // the reef front and the drop-off: dark coral, then the deep
    mix3(out, 0.3, 0.38, 0.36, smoothstep(14, 30, depth));
    mix3(out, 0.06, 0.15, 0.24, smoothstep(30, 80, depth));
    mix3(out, 0.02, 0.06, 0.12, smoothstep(80, 260, depth));
    return out;
  }
  const v = 0.5 + 0.5 * n1;
  // the open ground: olive and brown-green grass and fern, mossy patches, bare soil showing where
  // it is steeper or drier (never a flat, saturated green)
  const m = 0.5 + 0.5 * N.noise(x / 1400 + 1.7, z / 1400 - 2.9);
  out.r = 0.22 + 0.04 * v;
  out.g = 0.29 + 0.04 * v;
  out.b = 0.13 + 0.03 * v;
  mix3(out, 0.3, 0.33, 0.16, smoothstep(0.55, 0.9, m) * 0.5);
  mix3(out, 0.15, 0.24, 0.1, smoothstep(0.45, 0.1, m) * 0.5);
  mix3(out, 0.27, 0.31, 0.15, 0.3 * (0.5 + 0.5 * n2));
  // soil and broken rock on the steeper open slopes, red-brown laterite on the old lowlands
  const soil = smoothstep(0.32, 0.62, slope + 0.08 * n3) * (1 - smoothstep(0.7, 0.9, slope));
  if (soil > 0) mix3(out, 0.33 + 0.03 * n2, 0.27 + 0.02 * n2, 0.18 + 0.02 * n2, soil * (h < 900 ? 0.55 : 0.45));
  const fd = treeDensity(x, z, info, slope);
  // where the forest stands the ground takes the colour of its canopy seen from above: a deep
  // green, the colour the trees' crowns are (the terrain shader lays a texture of crowns over it
  // further out and darkens it close by, where the 3D trees stand over it, into their shade);
  // the palm groves stand in grass
  if (fd > 0) {
    const grove = jadeGrove(x, z, h, info.inland);
    // (the cloud forest's floor is mossy and lit through a thinner canopy)
    const up = smoothstep(1100, 1700, h);
    // (the canopy's own mosaic, seen from afar: patches of yellower, bluer and darker green a few hundred metres across)
    const cm1 = N2.noise(x / 520 + 3.1, z / 520 - 8.7), cm2 = N3.noise(x / 260 - 4.4, z / 260 + 2.2);
    const fr = 0.115 + 0.03 * cm1 - 0.012 * cm2, fg = 0.2 + 0.018 * cm1 + 0.012 * cm2, fb = 0.075 - 0.012 * cm1 + 0.018 * cm2;
    // (a pine stand's floor is open needle litter between the trunks, not a roof of crowns)
    const pine = jadePineStand(x, z, h);
    mix3(out, fr, fg, fb, Math.min(1, fd * 1.25) * (grove ? 0.3 : 0.9 - 0.2 * up) * (1 - 0.45 * pine));
    out.f = fd * (grove ? 0.3 : 1 - 0.45 * up) * (1 - 0.6 * pine);
  }
  // deep shaded valley floors, sunlit crests
  if (isl && h > 60) {
    toIslandLocal(isl, x, z, _cl);
    const e = erosion(isl, x, z, _cl.u, _cl.v);
    if (e > 0) {
      const k = e / 0.45;
      mix3(out, 0.09, 0.17, 0.08, smoothstep(0.35, 0.9, k) * 0.35);
      mix3(out, 0.25, 0.31, 0.14, smoothstep(0.2, 0.0, k) * 0.25 * smoothstep(300, 900, h));
    }
  }
  // the low coastal plain: palm groves and grass, lighter
  const plain = (1 - smoothstep(25, 90, h)) * smoothstep(120, 400, info.inland);
  mix3(out, 0.26, 0.34, 0.14, plain * (out.f ? 0.45 - 0.4 * out.f : 0.45));
  // clearings: red laterite fields and grass
  const clr = jadeClearing(x, z, h, info.inland);
  if (clr > 0) {
    if (n2 > 0.35) mix3(out, 0.46 + 0.04 * n3, 0.36 + 0.03 * n3, 0.22, clr * 0.45);
    else mix3(out, 0.31 + 0.04 * n3, 0.38 + 0.04 * n3, 0.17, clr * 0.55);
  }
  // grass wherever the trees leave the ground open: the clearings, the glades, the plain
  out.mGrass = Math.max(out.mGrass ?? 0, clr, (1 - (out.f ?? 0)) * (1 - smoothstep(3500, 3900, h)) * 0.85, plain * 0.6);
  // the montane forest: mossy, darker; then the blue-green of the pine and conifer forest
  mix3(out, 0.15, 0.22, 0.11, smoothstep(1100, 1700, h + n2 * 150) * 0.45);
  // (under the pines and firs the floor is needle litter, brown and mossy)
  mix3(out, 0.2, 0.19, 0.12, smoothstep(1700, 2300, h + n2 * 150) * (1 - smoothstep(2900, 3300, h)) * 0.35 * (out.f ?? 0));
  // the tree line: tussock grass and heath, yellow-brown; then bare rock, cinders and ash near the big summits
  const alp = smoothstep(2900, 3400, h + n2 * 150);
  if (alp > 0) {
    mix3(out, 0.44 + 0.05 * n3, 0.42 + 0.04 * n3, 0.24, alp * 0.8);
    out.mGrass = Math.max(out.mGrass ?? 0, alp * (1 - smoothstep(3500, 3900, h)));
  }
  let bare = smoothstep(3450, 3950, h + n2 * 200);
  // the young cone's upper slopes are still bare rock and cinders
  if (kind === 'cone') bare = Math.max(bare, smoothstep(0.38, 0.62, h / (isl?.peak ?? 1) + n2 * 0.05));
  if (bare > 0) {
    mix3(out, 0.36 + 0.05 * n3, 0.29 + 0.03 * n3, 0.26 + 0.03 * n3, bare);
    mix3(out, 0.46, 0.27, 0.19, bare * smoothstep(0.1, 0.6, n2) * 0.7);
    out.mRock = Math.max(out.mRock ?? 0, bare * 0.6);
    out.mGrass = (out.mGrass ?? 0) * (1 - bare);
  }
  // lava flows down the young volcanoes: black rock streaks from the summit, the older ones greening over
  if (isl && (kind === 'strato' || kind === 'cone')) {
    const lu = (x - isl.cx) / isl.rx, lv = (z - isl.cz) / isl.ry;
    const a = Math.atan2(lv, lu), rr = Math.hypot(lu, lv);
    const flow = smoothstep(0.62, 0.8, 0.5 + 0.5 * N2.noise(Math.cos(a) * 2.6 + rr * 1.4, Math.sin(a) * 2.6 - rr * 0.8)) * (1 - smoothstep(0.75, 0.95, rr));
    const young = kind === 'cone' ? 1 : smoothstep(900, 1600, h);
    mix3(out, 0.13 + 0.02 * n3, 0.12 + 0.02 * n3, 0.12 + 0.02 * n3, flow * young * 0.9);
  }
  // cliffs: jungle clings to all but the steepest walls; dark basalt on the volcanoes,
  // grey streaked limestone on the towers, red rock on the mesa
  const cliffV = smoothstep(0.55, 0.78, slope + n3 * 0.05);
  if (cliffV > 0) mix3(out, 0.12, 0.24, 0.1, cliffV * 0.5);
  const rockT = smoothstep(0.72, 0.92, slope + n3 * 0.06);
  out.mRock = Math.max(out.mRock ?? 0, rockT);
  if (rockT > 0) {
    if (kind === 'mesa') mix3(out, 0.58 + 0.05 * n2, 0.34 + 0.04 * n2, 0.22 + 0.03 * n2, rockT);
    else if (kind && LIMESTONE.has(kind)) {
      // weathered limestone: pale grey with black and orange streaks, green ledges
      const streak = 0.5 + 0.5 * N.noise(x / 45 + z / 300, z / 45 - x / 300);
      mix3(out, 0.31 + 0.06 * streak, 0.31 + 0.05 * streak, 0.28 + 0.04 * streak, rockT * 0.9);
      mix3(out, 0.17, 0.17, 0.16, rockT * smoothstep(0.55, 0.85, streak) * 0.6);
      // vines and shrubs hang down the walls in vertical strips
      const vine = smoothstep(0.1, 0.6, N2.noise(x / 70 + z / 900, z / 70 - x / 900) + 0.35 * n3);
      mix3(out, 0.1, 0.22, 0.08, rockT * vine * 0.7);
    } else mix3(out, 0.2 + 0.03 * n2, 0.19 + 0.03 * n2, 0.19 + 0.02 * n2, rockT * 0.85);
  }
  // limestone towers show grey on their walls even where the slope is moderate
  if (kind && LIMESTONE.has(kind) && h > 60) mix3(out, 0.3, 0.33, 0.27, smoothstep(0.5, 0.68, slope) * (1 - rockT) * 0.35);
  // beaches: black sand below the volcanoes, white coral sand everywhere else
  // (only on flat ground: sand at the foot of a sea cliff would smear up its wall)
  let beachT = (1 - smoothstep(60, 200, info.inland)) * (1 - smoothstep(2.5, 7, h)) * (1 - smoothstep(0.15, 0.35, slope));
  if (beachT > 0 && kind && kind !== 'cay' && kind !== 'atoll') {
    // (a coarse far tile can't see the tower or the sea cliff beside it: look 60 m around; at the
    // foot of a wall there is no sand, only boulders and wet dark rock)
    const rise = Math.max(terrainHeight(x + 60, z), terrainHeight(x - 60, z), terrainHeight(x, z + 60), terrainHeight(x, z - 60)) - h;
    const wall = smoothstep(8, 20, rise);
    beachT *= 1 - wall;
    if (wall > 0) {
      if (kind && LIMESTONE.has(kind)) mix3(out, 0.26, 0.27, 0.23, wall * 0.8);
      else mix3(out, 0.15, 0.15, 0.14, wall * 0.85);
      out.mRock = Math.max(out.mRock ?? 0, wall);
    }
  }
  if (beachT > 0) {
    if (volcanic && N2.noise(x / 5000, z / 5000) > -0.2) mix3(out, 0.18 + 0.03 * n3, 0.17 + 0.03 * n3, 0.17 + 0.03 * n3, beachT);
    else mix3(out, 0.97 + 0.02 * n3, 0.94 + 0.02 * n3, 0.82 + 0.03 * n3, beachT);
  }
  // sand cays and atoll islets: sand under the palms
  let sand = beachT;
  if (kind === 'cay' || kind === 'atoll') {
    const k = 0.6 * (1 - smoothstep(1.6, 2.6, h)) + 0.15;
    mix3(out, 0.95, 0.91, 0.76, k);
    sand = Math.max(sand, k);
  }
  // airfields: mown grass and red laterite
  if (info.field > 0.3) mix3(out, 0.4, 0.42, 0.24, smoothstep(0.3, 0.9, info.field) * 0.8);
  // snow on the great volcano's summit: drifts lying in its gullies and on the shaded side, rock showing through
  if (h > 3900) {
    const sn = smoothstep(4050, 4400, h + 260 * n2 + 120 * n3) * (1 - smoothstep(0.7, 0.9, slope));
    if (sn > 0) {
      mix3(out, 0.92, 0.94, 0.97, sn);
      out.mSnow = sn;
      out.mRock = (out.mRock ?? 0) * (1 - sn);
    }
  }
  out.mSand = sand * (1 - (out.mSnow ?? 0));
  out.mGrass = (out.mGrass ?? 0) * (1 - sand) * (1 - (out.mRock ?? 0)) * (1 - (out.mSnow ?? 0)) * (1 - smoothstep(0.3, 0.9, info.field) * 0.5);
  return out;
}

/** Tree density 0..1 at a point. Trees are scattered over every island. */
export function treeDensity(x: number, z: number, info: TerrainInfo, slope: number): number {
  if (activeMap.id === 'frost') return 0;
  // the Dune Sea: palms round the oases only, thickest near the water
  if (activeMap.id === 'dune') {
    const near = oasisNear(x, z, 1);
    if (!near) return 0;
    const rp = pondRadius(near.o, Math.atan2(z - near.o.z, x - near.o.x));
    const d = near.d;
    if (d < rp * 1.08) return 0;
    // (the grove's edge wanders: thick tongues of palms reaching out, bays of sand between them)
    const edge = rp * (2.0 + 0.7 * N.noise(x / 900 + 3.3, z / 900 - 1.7));
    return 0.85 * (1 - smoothstep(edge * 0.75, edge, d)) * (0.55 + 0.45 * N.noise(x / 160, z / 160));
  }
  const h = info.h;
  if (activeMap.id === 'jade') return jadeHabitat(x, z, info, slope) * jadePattern(x, z, info.h);
  if (h < 3 || info.inland < 120 || info.field > 0.25) return 0;
  const clump = N2.noise(x / 2600 + 7.7, z / 2600 - 3.3);
  const clump2 = N.noise(x / 700, z / 700);
  let d: number;
  const isl = info.island;
  if (isl === 'samos') {
    d = 0.78 * smoothstep(-0.55, 0.25, clump) * (1 - smoothstep(1700, 2700, h));
  } else if (isl === 'capri') {
    d = 0.38 * smoothstep(-0.35, 0.45, clump) * (1 - smoothstep(1000, 1400, h));
  } else {
    d = 0.3 * smoothstep(-0.25, 0.55, clump) * (1 - smoothstep(700, 1150, h));
  }
  d *= 0.75 + 0.25 * clump2;
  d *= 1 - smoothstep(0.5, 0.75, slope);
  return d < 0 ? 0 : d;
}

/**
 * Jade: how much forest the ground here can carry, 0..1, from what the terrain is (height,
 * shore, slope, airfields, clearings): closed rainforest on the lowlands and hills, montane
 * and pine forest higher up, thinning to scrub at the tree line (~3,300 m) and none on the
 * cliffs. The trees' pattern on top of it (stands, glades, gaps) is jadePattern.
 */
export function jadeHabitat(x: number, z: number, info: TerrainInfo, slope: number): number {
  const h = info.h;
  // (the forest comes up to the airfields' mown grass, not kilometres short of it)
  if (h < 1.5 || info.inland < 35 || info.field > 0.5) return 0;
  const isl = info.island ? ISLAND_BY_ID[info.island] : undefined;
  const kind = isl?.kind;
  // palms on the sand of the cays and the atolls' islets
  if (kind === 'cay' || kind === 'atoll') return 0.7;
  let dd = (1 - smoothstep(2900, 3600, h)) * (1 - jadeClearing(x, z, h, info.inland));
  // nothing holds on a cliff; steep slopes carry a thinner, broken cover
  dd *= (1 - smoothstep(0.72, 0.93, slope)) * (1 - 0.2 * smoothstep(0.5, 0.72, slope));
  if (kind === 'mesa' && h > (isl?.peak ?? 0) * 0.85) dd *= 0.5;
  // the young cone's upper slopes are still bare rock and cinders
  if (kind === 'cone') dd *= 1 - smoothstep(0.42, 0.7, h / (isl?.peak ?? 1));
  return dd < 0 ? 0 : dd;
}

/**
 * Jade: the pattern of the trees over their habitat, 0..1: dense stands with thinner patches
 * between them, open glades and meadows with ragged edges, the gaps where old giants fell,
 * scars of old landslides on the high slopes. Never an even carpet.
 */
export function jadePattern(x: number, z: number, h: number): number {
  // stands: the forest's density wanders at the scale of a few hundred metres
  const stand = 0.5 + 0.5 * N.fbm(x / 1300 + 7.1, z / 1300 - 3.3, 3);
  let p = 0.7 + 0.3 * smoothstep(0.22, 0.62, stand);
  // glades and meadows: open ground, the trees thinning into them over a ragged edge
  const gw = 0.35 * N2.noise(x / 420 - 1.3, z / 420 + 5.2);
  const glade = smoothstep(0.5, 0.66, N3.noise(x / 1500 + 11.7 + gw, z / 1500 - 4.4 - gw) + 0.12 * N.noise(x / 160, z / 160));
  p *= 1 - glade * 0.85;
  // tree-fall gaps in the canopy, tens of metres across
  const gap = N2.noise(x / 85 + 3.7, z / 85 - 9.1);
  p *= 1 - 0.8 * smoothstep(0.6, 0.78, gap);
  return p;
}

/**
 * Jade: how many of the candidate places (a 10 m grid) a tree takes, for forest cover `cover`:
 * palm plantations stand close, the rainforest's canopy trees a crown apart, the pines in open
 * stands, the scrub of the tree line in low thickets.
 */
export function jadeTreeFill(info: TerrainInfo, cover: number, x: number, z: number): number {
  const isl = info.island ? ISLAND_BY_ID[info.island] : undefined;
  const kind = isl?.kind;
  const h = info.h;
  if (kind === 'cay' || kind === 'atoll') return cover * 0.32;
  // dense palm groves along the coasts, behind the beaches
  if (info.inland < 300 && h < 28) return cover * 0.48;
  if (jadeGrove(x, z, h, info.inland)) return cover * 0.6;
  // the higher the forest, the smaller and closer its trees; the open pine woods between. Where the
  // merged jungle patches make the roof, the single trees are the giants over it and the palms,
  // ferns and shrubs in its gaps
  const zone = h + 150 * N2.noise(x / 1500, z / 1500);
  if (jadePatchHere(info, x, z)) return cover * (zone < 900 ? 0.2 : 0.26);
  const k = zone < 900 ? 0.5 : zone < 1800 ? 0.62 : zone < 2900 ? 0.72 : 0.6;
  return cover * k;
}

/** Jade: whether a merged patch of jungle roof (kind 13) belongs here: the lowland and hill rainforest, not the beach strand, the palm groves, the limestone or an airfield. */
export function jadePatchHere(info: TerrainInfo, x: number, z: number): boolean {
  const isl = info.island ? ISLAND_BY_ID[info.island] : undefined;
  const kind = isl?.kind;
  if (!isl || kind === 'cay' || kind === 'atoll' || info.field > 0.3) return false;
  if (info.inland < 260 || info.h < 18) return false;
  if (LIMESTONE.has(kind ?? '') && info.h > 45) return false;
  if (jadeGrove(x, z, info.h, info.inland)) return false;
  // up to where the pines and firs take over (their stands begin lower, in patches)
  const zone = info.h + 150 * N2.noise(x / 1500, z / 1500);
  if (zone > 1900) return false;
  return jadePineStand(x, z, info.h) < 0.5;
}

/** Jade: how much this is a stand of pines and firs, 0..1 (the mountains above ~1,100 m, in patches; all of it above ~1,850 m). */
export function jadePineStand(x: number, z: number, h: number): number {
  const zone = h + 150 * N2.noise(x / 1500, z / 1500);
  if (zone < 1100) return 0;
  if (zone > 1850) return 1;
  const t = 0.25 - 0.4 * smoothstep(1100, 1700, zone);
  return smoothstep(t - 0.35, t, N.noise(x / 900 + 31.7, z / 900 - 12.9));
}

/**
 * Jade: the height (m above the ground) of the forest's roof here, for the canopy shell the
 * terrain draws over thick forest from a few hundred metres out (0 where there is none): the
 * jungle's rolling crowns ~18 m up, lower over the pine and fir stands and toward the tree line.
 */
export function jadeCanopyTop(x: number, z: number, h: number, forest: number): number {
  if (forest < 0.25) return 0;
  // none over the pine and fir stands (they stand apart, dark spires over a needle floor: a roof
  // would bury them in a flat slab), so none above ~1,900 m nor in the stands lower down
  const fade = 1 - jadePineStand(x, z, h);
  if (fade <= 0) return 0;
  return 18 * fade * smoothstep(0.25, 0.6, forest) * (0.82 + 0.3 * (0.5 + 0.5 * N.noise(x / 85 + 7.3, z / 85 - 1.9)));
}

export type TreeKind = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
// 0 conifer, 1 umbrella pine, 2 cypress, 3 broadleaf; Jade's nine (tropicTrees.ts):
// 4 coconut palm, 5 rainforest emergent, 6 canopy tree, 7 tree fern, 8 pandanus,
// 9 mountain pine, 10 montane conifer, 11 montane broadleaf, 12 shrub

/** Palm groves (old plantations) in patches over Jade's coastal plains. */
function jadeGrove(x: number, z: number, h: number, inland: number): boolean {
  return h < 70 && inland < 1800 && h > 2 && N.noise(x / 520 + 4.1, z / 520 - 2.7) > 0.22;
}

/** Which tree species grows here (deterministic from a per-tree random 0..1). */
export function treeKind(info: TerrainInfo, r: number, x = 0, z = 0, cover = -1): TreeKind {
  const isl = info.island;
  if (activeMap.id === 'dune') return 4;
  if (activeMap.id === 'jade') return jadeTreeKind(info, r, x, z, cover);
  if (isl === 'samos') return r < 0.82 ? 0 : r < 0.92 ? 3 : 2;
  if (isl === 'capri') return r < 0.5 ? 1 : r < 0.78 ? 2 : 3;
  return r < 0.55 ? 0 : 3;
}

/**
 * Jade's forests by habitat, as on a real high Pacific island: coconut palms and pandanus
 * along the beach strand and on the cays, palm groves on the coastal plain, a closed canopy
 * of broadleaf trees over the lowlands and hills with giants standing out of it, tree ferns
 * and wild palms down the wet valley floors, and tree ferns among small mossy trees in the
 * cloud forest up high. The limestone towers carry a scrub of pandanus and small trees.
 */
function jadeTreeKind(info: TerrainInfo, r: number, x: number, z: number, cover = -1): TreeKind {
  const isl = info.island ? ISLAND_BY_ID[info.island] : undefined;
  const kind = isl?.kind;
  const h = info.h;
  if (kind === 'cay' || kind === 'atoll') return r < 0.75 ? 4 : r < 0.92 ? 8 : 12;
  if (info.inland < 300 && h < 28) return r < 0.62 ? 4 : r < 0.82 ? 8 : r < 0.9 ? 6 : 12;
  if (kind && LIMESTONE.has(kind) && h > 45) return r < 0.3 ? 8 : r < 0.65 ? 6 : 12;
  if (jadeGrove(x, z, h, info.inland)) return r < 0.85 ? 4 : r < 0.95 ? 6 : 12;
  // the zones of a high tropical island, their borders wandering
  const zone = h + 150 * N2.noise(x / 1500, z / 1500);
  // wet valley floors: tree ferns and wild palms
  if (isl && h > 40 && zone < 1800 && r < 0.3) {
    toIslandLocal(isl, x, z, _cl);
    if (erosion(isl, x, z, _cl.u, _cl.v) > 0.27) return r < 0.18 ? 7 : zone < 600 ? 4 : 11;
  }
  // the forest's edges and its thin patches: scrub and saplings
  const edge = cover >= 0 ? cover : jadeHabitat(x, z, info, 0) * jadePattern(x, z, h);
  if (r > 0.86 + 0.12 * smoothstep(0.3, 0.7, edge)) return 12;
  // conifer stands: dark, close-set pines and firs in patches on the mountains (none on the lowlands),
  // their edges ragged
  const inStand = jadePineStand(x, z, h) + 0.25 * N2.noise(x / 230, z / 230) > 0.5;
  // under and over the jungle roof: giants, wild palms, tree ferns and thickets among the canopy trees
  if (zone < 1900 && jadePatchHere(info, x, z)) return r < 0.07 ? (zone < 1000 ? 5 : 11) : r < 0.2 ? 7 : r < 0.3 ? (zone < 700 ? 4 : 7) : r < 0.5 ? 12 : zone < 1000 ? 6 : 11;
  if (zone < 900) return r < 0.06 ? 5 : r < 0.09 ? 7 : 6;
  if (zone < 1700) {
    // lower montane: broadleaf canopy, oaks and laurels, tree ferns, and the first stands of pines
    if (inStand) return r < 0.6 ? 9 : r < 0.85 ? 10 : 11;
    return r < 0.12 ? 7 : r < 0.62 ? 11 : 6;
  }
  if (zone < 2900) {
    // upper montane: pine and fir forest, a few broadleaves and tree ferns in the hollows
    if (inStand || zone > 1850) return r < 0.45 ? 9 : r < 0.95 ? 10 : 11;
    return r < 0.55 ? 11 : r < 0.75 ? 7 : 10;
  }
  // the tree line: stunted firs and pines among the scrub
  return r < 0.55 ? 10 : r < 0.68 ? 9 : 12;
}

/** How big a tree grows (1 = the species' usual size), from a per-tree random 0..1. */
export function treeScale(kind: number, info: TerrainInfo, r: number): number {
  if (activeMap.id === 'dune') return 0.75 + 0.4 * r;
  if (activeMap.id === 'jade') {
    const isl = info.island ? ISLAND_BY_ID[info.island] : undefined;
    const h = info.h;
    if (kind === 4) return 0.8 + 0.4 * r;
    if (kind === 5) return 0.9 + 0.4 * r;
    if (kind === 7) return 0.9 + 0.7 * r;
    if (kind === 8) return 0.75 + 0.5 * r;
    // pines and conifers: tall in the montane forest, stunted at the tree line
    if (kind === 9) return (0.95 + 0.5 * r) * (1 - 0.4 * smoothstep(2700, 3400, h));
    if (kind === 10) return (0.9 + 0.6 * r) * (1 - 0.5 * smoothstep(2700, 3400, h));
    if (kind === 11) return (0.85 + 0.5 * r) * (1 - 0.3 * smoothstep(1500, 2600, h));
    if (kind === 12) return (0.6 + 0.8 * r) * (1 - 0.3 * smoothstep(2800, 3500, h));
    // canopy trees: a crown apart in the closed forest; smaller up in the cloud forest, on the
    // thin soil of the limestone and out on the windy beach strand
    let s = 0.74 + 0.48 * r;
    s *= 1 - 0.3 * smoothstep(900, 1900, h);
    if (isl && LIMESTONE.has(isl.kind ?? '')) s *= 0.7;
    if (info.inland < 190 && h < 16) s *= 0.75;
    return s;
  }
  return kind === 5 ? 1.0 + 0.55 * r : kind === 4 ? 0.85 + 0.35 * r : 0.75 + 0.6 * r * r + (kind === 0 && info.island === 'samos' ? 0.15 : 0);
}

/** Nearest island to a point with its inland distance (negative offshore). */
export function nearestIsland(x: number, z: number): { island: IslandDef; inland: number } {
  // (the ocean map has no land at all: open water everywhere)
  if (!ISLANDS.length) return { island: ROLE_SEA, inland: -1e9 };
  let best: IslandDef = ISLANDS[0];
  let bestD = -Infinity;
  for (const isl of ISLANDS) {
    toIslandLocal(isl, x, z, _loc);
    const rr = warpedRadius(isl, _loc.u, _loc.v, x, z);
    const d = (1 - rr) * isl.reff;
    if (d > bestD) {
      bestD = d;
      best = isl;
    }
  }
  return { island: best, inland: bestD };
}

refreshTerrainCaches();
