// The auto-land's route planner: the quickest way from where the jet is now to
// the runway, whichever way it is pointing.
//
// A route is a turn, a straight leg, a second turn and a straight final onto
// the runway. Every route the jet could fly is tried (either runway end, left
// or right turns, a short or a long final) from the quickest up, and the first
// that works is flown: it must stay clear of the hills, and be long enough to
// lose the height and the speed the jet has. So a jet four miles out goes
// straight in, or makes one turn onto a short final; only one that is far too
// high or too fast flies any further than that.

import { activeMap, type AirfieldDef } from '../world/islands';
import { terrainHeight } from '../world/terrain';
import { DEG, NM } from '../core/constants';
import { clamp } from '../core/math';
import { wind } from '../core/weather';
import { GLIDESLOPE_DEG, GS_AIMPOINT, runwayDesignator } from '../avionics/nav';

export interface Runway {
  f: AirfieldDef;
  /** unit vector of the landing direction (horizontal) */
  ux: number;
  uz: number;
  /** touchdown aim point (world) */
  aim: { x: number; y: number; z: number };
  /** landing runway heading (deg) and designator */
  hdg: number;
  name: string;
}

/** The two ways onto a runway. */
export function runwayEnds(f: AirfieldDef): Runway[] {
  return [1, -1].map((s) => {
    const ux = f.ax * s, uz = f.az * s;
    const hdg = (f.heading + (s > 0 ? 0 : 180)) % 360;
    // threshold at the approach end, aim point 300 m in
    const a = -f.length / 2 + GS_AIMPOINT;
    return { f, ux, uz, aim: { x: f.x + ux * a, y: f.elev, z: f.z + uz * a }, hdg, name: runwayDesignator(hdg) };
  });
}

/** What the last few miles look like: a runway's, or a carrier's. */
export interface FinalShape {
  /** slope of the glide path, and how far out it starts (m) */
  tan: number;
  len: number;
  /** on-speed this far before the touchdown point (m), slowing down until then */
  stable: number;
  /** the lengths of straight final to choose from (m) */
  finals: number[];
}
export const RUNWAY_FINAL: FinalShape = { tan: Math.tan(GLIDESLOPE_DEG * DEG), len: 3500, stable: 1500, finals: [1.3, 2.2, 3, 4, 5.5, 8, 11, 15, 20].map((n) => n * NM) };
/** (a deck takes a longer, steadier final: it has to be met to the metre) */
export const DECK_FINAL: FinalShape = { tan: Math.tan(3.5 * DEG), len: 5200, stable: 2800, finals: [2.8, 3.4, 4.2, 5.5, 8, 11, 15, 20].map((n) => n * NM) };

/** What the planner needs to know about the jet. */
export interface ArrivalJet {
  x: number;
  y: number;
  z: number;
  /** velocity over the ground (m/s) */
  vx: number;
  vz: number;
  /** calibrated airspeed now, and on-speed for the landing (m/s) */
  cas: number;
  onSpeed: number;
  /** how well it slows down: 1 for a fighter, less for a slippery jet */
  drag: number;
  /** radius of the turn onto final (m) */
  radius: number;
  /** what the final looks like */
  fin: FinalShape;
}

/** The fastest it may be going `d` metres before the touchdown point and still slow down in time (m/s, calibrated). */
export function speedAt(d: number, onSpeed: number, drag: number, fin = RUNWAY_FINAL): number {
  return Math.sqrt(onSpeed * onSpeed + 2 * 1.3 * drag * Math.max(0, d - fin.stable));
}

/** The highest it may be `d` metres before the touchdown point and still get down (m above the field). */
export function heightAt(d: number, drag: number, fin = RUNWAY_FINAL): number {
  const a = Math.min(d, fin.len), b = clamp(d - fin.len, 0, 5000), c = Math.max(0, d - fin.len - 5000);
  return Math.max(0, a) * fin.tan + b * Math.tan(6 * drag * DEG) + c * Math.tan(16 * drag * DEG);
}

/** Along-route distance needed to lose this height (m above the field). */
export function distanceFor(h: number, drag: number, fin = RUNWAY_FINAL): number {
  const top = heightAt(fin.len + 5000, drag, fin);
  return h <= top ? fin.len + 5000 : fin.len + 5000 + (h - top) / Math.tan(16 * drag * DEG);
}

/** A planned route, as points a fixed step apart, the first at the jet and the last at the touchdown point. */
export class Arrival {
  readonly x: number[] = [];
  readonly z: number[] = [];
  /** the lowest safe height at each point (world, m) */
  readonly floor: number[] = [];
  /** where the jet has got to (a fractional index) */
  at = 0;
  constructor(
    readonly rwy: Runway,
    /** length of the straight final (m) */
    readonly final: number,
    readonly step: number,
    readonly drag: number,
    readonly fin: FinalShape,
  ) {}

  get length(): number {
    return (this.x.length - 1) * this.step;
  }

  /** metres left to fly to the touchdown point */
  get left(): number {
    return this.length - this.at * this.step;
  }

  point(i: number, out: { x: number; z: number }): { x: number; z: number } {
    const n = this.x.length - 1;
    const k = clamp(Math.floor(i), 0, n - 1), t = i - k;
    out.x = this.x[k] + (this.x[k + 1] - this.x[k]) * t;
    out.z = this.z[k] + (this.z[k + 1] - this.z[k]) * t;
    return out;
  }

  /** Follow the jet along the route. Returns how far off it the jet is (m). */
  advance(x: number, z: number): number {
    const n = this.x.length - 1;
    let best = Infinity, bi = this.at;
    const from = Math.max(0, Math.floor(this.at) - 1), to = Math.min(n - 1, Math.floor(this.at) + Math.ceil(1500 / this.step));
    for (let k = from; k <= to; k++) {
      const ax = this.x[k], az = this.z[k], bx = this.x[k + 1] - ax, bz = this.z[k + 1] - az;
      const t = clamp(((x - ax) * bx + (z - az) * bz) / Math.max(1e-6, bx * bx + bz * bz), 0, 1);
      const d = Math.hypot(x - ax - bx * t, z - az - bz * t);
      if (d < best - 0.01) {
        best = d;
        bi = k + t;
      }
    }
    this.at = Math.max(this.at, bi);
    return best;
  }

  /**
   * The height to fly at a point (world, m), clear of the ground: down from `hold`, the height at the
   * start, in one steady descent spread over the whole route (never left so late that it can't be made up).
   */
  height(i: number, hold: number): number {
    const n = this.x.length - 1;
    const k = clamp(i, 0, n);
    const a = Math.floor(k), b = Math.min(n, a + 1);
    const fl = this.floor[a] + (this.floor[b] - this.floor[a]) * (k - a);
    const y0 = this.rwy.aim.y, h = hold - y0;
    const top = heightAt(this.length - k * this.step, this.drag, this.fin);
    const steady = top * Math.min(1, h / Math.max(1, heightAt(this.length, this.drag, this.fin)));
    return Math.max(fl, y0 + Math.min(top, h, Math.max(steady, 450)));
  }
}

interface Shape {
  rwy: Runway;
  final: number;
  /** first turn: centre, radius, direction (+1 right), start angle and sweep; the straight; the second turn */
  c1x: number;
  c1z: number;
  r1: number;
  t1: number;
  a1: number;
  w1: number;
  c2x: number;
  c2z: number;
  r2: number;
  t2: number;
  a2: number;
  w2: number;
  sx: number;
  sz: number;
  hx: number;
  hz: number;
  straight: number;
  length: number;
  score: number;
}

const TAU = Math.PI * 2;
const mod = (a: number) => ((a % TAU) + TAU) % TAU;

/**
 * Turn, straight, turn: from (x, z) heading h to (gx, gz) heading g. Headings
 * are clockwise from north; north is -z, east is +x.
 */
function shape(rwy: Runway, final: number, x: number, z: number, h: number, r1: number, t1: number, gx: number, gz: number, g: number, r2: number, t2: number): Shape | null {
  // turn centres: to the right of the heading for a right turn
  const c1x = x + Math.cos(h) * r1 * t1, c1z = z + Math.sin(h) * r1 * t1;
  const c2x = gx + Math.cos(g) * r2 * t2, c2z = gz + Math.sin(g) * r2 * t2;
  const dx = c2x - c1x, dz = c2z - c1z;
  const d = Math.hypot(dx, dz);
  // the straight leg's heading H: the start and end offsets from the centres line up along it
  const off = r1 * t1 - r2 * t2;
  if (d < Math.abs(off) + 1) return null;
  const H = Math.atan2(dx, -dz) + Math.asin(clamp(off / d, -1, 1));
  const w1 = mod((H - h) * t1), w2 = mod((g - H) * t2);
  const straight = Math.sqrt(Math.max(0, d * d - off * off));
  // (a turn of a hair under a full circle is a hair the other way: the straight takes that up)
  const s1 = w1 > TAU - 0.004 ? 0 : w1, s2 = w2 > TAU - 0.004 ? 0 : w2;
  return {
    rwy, final, c1x, c1z, r1, t1, a1: h, w1: s1, c2x, c2z, r2, t2, a2: H, w2: s2,
    sx: c1x - Math.cos(H) * r1 * t1, sz: c1z - Math.sin(H) * r1 * t1, hx: Math.sin(H), hz: -Math.cos(H),
    straight, length: s1 * r1 + straight + s2 * r2 + final, score: 0,
  };
}

// The routes cross the same ground over and over: its height is looked up once per 160 m square
// (plenty for routes that clear it by 180 m) and kept.
const CELL = 160;
const cells = new Map<number, number>();
let cellsFor = '';
function ground(x: number, z: number): number {
  if (cellsFor !== activeMap.id || cells.size > 60000) {
    cells.clear();
    cellsFor = activeMap.id;
  }
  const a = Math.round(x / CELL), b = Math.round(z / CELL);
  const k = (a + 5000) * 20000 + b + 5000;
  let h = cells.get(k);
  if (h === undefined) cells.set(k, (h = terrainHeight(a * CELL, b * CELL)));
  return h;
}

/** Lay the points of a route out, with the lowest safe height at each. Returns how far (m) the ground gets in the way. */
function lay(s: Shape, j: ArrivalJet): { a: Arrival; block: number } {
  const n = Math.max(12, Math.min(400, Math.ceil(s.length / 220)));
  const step = s.length / n;
  const a = new Arrival(s.rwy, s.final, step, j.drag, j.fin);
  const l1 = s.w1 * s.r1, l2 = l1 + s.straight, l3 = l2 + s.w2 * s.r2;
  const elev = s.rwy.aim.y;
  for (let i = 0; i <= n; i++) {
    const d = i * step;
    let x: number, z: number, hd: number;
    if (d < l1) {
      hd = s.a1 + (d / s.r1) * s.t1;
      x = s.c1x - Math.cos(hd) * s.r1 * s.t1;
      z = s.c1z - Math.sin(hd) * s.r1 * s.t1;
    } else if (d < l2) {
      hd = s.a2;
      x = s.sx + s.hx * (d - l1);
      z = s.sz + s.hz * (d - l1);
    } else if (d < l3) {
      hd = s.a2 + ((d - l2) / s.r2) * s.t2;
      x = s.c2x - Math.cos(hd) * s.r2 * s.t2;
      z = s.c2z - Math.sin(hd) * s.r2 * s.t2;
    } else {
      hd = Math.atan2(s.rwy.ux, -s.rwy.uz);
      const b = s.length - d;
      x = s.rwy.aim.x - s.rwy.ux * b;
      z = s.rwy.aim.z - s.rwy.uz * b;
    }
    a.x.push(x);
    a.z.push(z);
    // the ground under the route and to either side; the last mile is the runway's own clear approach
    const left = s.length - d;
    // (on the straight final, two miles out and closer, the glideslope passes the hills by 25 m and more)
    const straight = left < s.final;
    const room = left < 1200 ? 0 : straight ? clamp(18 + (left - j.fin.len) * 0.05, 18, 170) : clamp(90 + (left - j.fin.len) * 0.05, 90, 280);
    const wide = straight ? 0 : clamp((left - 2000) * 0.08, 0, 350);
    let g = left > 3500 ? ground(x, z) : terrainHeight(x, z);
    if (wide > 60) {
      const rx = Math.cos(hd) * wide, rz = Math.sin(hd) * wide;
      g = Math.max(g, ground(x + rx, z + rz) - 40, ground(x - rx, z - rz) - 40);
    }
    a.floor.push(room > 0 ? g + room : elev);
  }
  // climb for high ground in good time (at 10 degrees), and is there room to come down after it?
  const up = Math.tan(10 * DEG) * step;
  for (let i = n - 1; i >= 0; i--) a.floor[i] = Math.max(a.floor[i], a.floor[i + 1] - up);
  let block = 0;
  for (let i = 0; i <= n; i++) {
    const left = s.length - i * step;
    block = Math.max(block, a.floor[i] - (elev + heightAt(left, j.drag, j.fin)), a.floor[i] - (j.y + 60 + i * step * Math.tan(16 * DEG)));
  }
  return { a, block };
}

/**
 * The quickest route that works, or the least bad
 * one when none does. `ends`: the runway ends it may land on.
 */
export function planArrival(j: ArrivalJet, ends: Runway[]): Arrival {
  const h = Math.atan2(j.vx, -j.vz);
  const v = Math.hypot(j.vx, j.vz);
  // the first turn is flown at the speed it has now, at about 60 degrees of bank
  const r1 = Math.max(j.radius, (v * v) / (9.81 * 1.75));
  const all: Shape[] = [];
  for (const rwy of ends) {
    const g = Math.atan2(rwy.ux, -rwy.uz);
    const tail = -Math.cos((wind.fromDeg - rwy.hdg) * DEG) * wind.surfaceKts;
    for (const fin of j.fin.finals) {
      const gx = rwy.aim.x - rwy.ux * fin, gz = rwy.aim.z - rwy.uz * fin;
      for (const t1 of [1, -1])
        for (const t2 of [1, -1]) {
          const s = shape(rwy, fin, j.x, j.z, h, r1, t1, gx, gz, g, j.radius, t2);
          if (!s) continue;
          // a final this short only for a jet that is as good as lined up
          if (fin < 2 * NM && (s.w2 > 12 * DEG || s.w1 > 12 * DEG)) continue;
          // too high or too fast for the distance: as many seconds as it would be worth going further for
          const high = Math.max(0, j.y - rwy.aim.y - heightAt(s.length, j.drag, j.fin) - 40 - s.length * 0.012);
          const fast = Math.max(0, j.cas / speedAt(s.length, j.onSpeed, j.drag, j.fin) - 1.08);
          s.score = s.length / 130 + Math.max(0, tail - 3) * 3 + high * 1.5 + fast * 900;
          all.push(s);
        }
    }
  }
  all.sort((a, b) => a.score - b.score);
  let best: Arrival | null = null, bestCost = Infinity;
  for (let i = 0; i < all.length && i < 40; i++) {
    if (all[i].score >= bestCost) break;
    const { a, block } = lay(all[i], j);
    const cost = all[i].score + (block > 0 ? 60 + block * 3 : 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = a;
    }
  }
  return best!;
}

