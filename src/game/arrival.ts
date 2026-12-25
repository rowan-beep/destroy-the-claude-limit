// The auto-land's route planner: the quickest way from where the jet is now to
// the runway, whichever way it is pointing.
//
// A route is a turn, a straight leg, a second turn and a straight final onto
// the runway. Every route the jet could fly is tried (either runway end, left
// or right turns, a short or a long final) from the quickest up, and the first
// that works is flown: it must stay clear of the hills, and be long enough to
// lose the height and the speed the jet has. So a jet four miles out goes
// straight in, or makes one turn onto a short final; one that is too high or
// too fast flies on and turns back to the other end, and a full circle is the
// last thing tried.

import { activeMap, type AirfieldDef } from '../world/islands';
import { terrainHeight } from '../world/terrain';
import { DEG, KT, NM } from '../core/constants';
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
export const RUNWAY_FINAL: FinalShape = { tan: Math.tan(GLIDESLOPE_DEG * DEG), len: 2400, stable: 650, finals: [1.1, 1.5, 1.8, 2.2, 3, 4, 5.5, 8, 11, 15, 20].map((n) => n * NM) };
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
  /** calibrated airspeed now (m/s) */
  cas: number;
  /** how steeply it can come down and slow down */
  way: Descent;
  /** how much steeper than the comfortable way down it may come in (1: no steeper) */
  steep: number;
  /** radius of the turn onto a final this long (m), and of a turn at the speed it has now */
  radius: (final: number) => number;
  radiusNow: number;
}

/**
 * The steepest, fastest way down for one jet: how high and how fast it may be at every distance before
 * the touchdown point and still arrive at landing speed on the glide path. Worked out backwards from the
 * runway, from what its drag can take off it with the throttle closed and the speedbrake out: a steep
 * fast dive first (up to 35 degrees), and the braking last.
 */
export class Descent {
  private readonly h: number[] = [0];
  private readonly v: number[];
  private static readonly STEP = 200;
  /** the steepest dive its drag can hold (rad) */
  readonly dive: number;
  /** `brake`: how hard it slows down at 300 kt (m/s/s); `onSpeed`: its landing speed (m/s, calibrated) */
  constructor(
    readonly brake: number,
    readonly onSpeed: number,
    readonly fin: FinalShape,
  ) {
    this.v = [onSpeed];
    this.dive = Math.asin(clamp((brake * (470 / 300) ** 1.95 * 0.95) / 9.81, 0.15, Math.sin(35 * DEG)));
    let v = onSpeed, h = 0, slope = Math.atan(fin.tan);
    const top = 470 * KT, dd = Descent.STEP;
    for (let i = 1; i <= 400; i++) {
      const d = i * dd;
      // (four fifths of it: the rest is for turns, gusts and being a little late)
      // (below 280 kt the landing gear helps)
      const drag = 0.84 * brake * Math.max(clamp(0.6 + ((v / KT - 200) / 50) * 0.26, 0.5, 0.9), (v / (300 * KT)) ** 1.95);
      let want = Math.atan(fin.tan), slow = 0;
      if (d > fin.stable) {
        // drag grows with the square of the speed: so dive while fast, as steeply as the drag can hold
        // the speed there, and do the slowing down last, low and nearly level
        if (v >= top) want = Math.max(want, Math.asin(clamp(drag / 9.81, 0, Math.sin(35 * DEG))));
        else if (d > fin.len) want = clamp(Math.asin((0.4 * drag) / 9.81), 1 * DEG, want + 1.5 * DEG);
        // (the pull-outs between the slopes are eased)
        slope = Math.min(want, slope + 1.7 * DEG);
        slow = v < top ? Math.max(0.25, drag - 9.81 * Math.sin(slope)) : 0;
      }
      h += Math.tan(slope) * dd;
      v = Math.sqrt(v * v + 2 * slow * dd);
      this.h.push(h);
      this.v.push(v);
    }
  }
  private at(a: number[], d: number): number {
    const k = Math.max(0, d) / Descent.STEP, i = Math.min(a.length - 2, Math.floor(k));
    return a[i] + (a[i + 1] - a[i]) * (k - i);
  }
  /** the highest it may be `d` metres before the touchdown point (m above it) */
  height(d: number): number {
    return this.at(this.h, d);
  }
  /** the highest it could be there and still get in, coming down slowly and steeply with the brakes out (m above the field) */
  over(d: number): number {
    const steep = Math.asin(clamp((this.brake * (this.fin === DECK_FINAL ? 0.5 : 0.86)) / 9.81, 0.04, 0.34));
    return Math.max(this.height(d), this.fin.len * this.fin.tan + (d - this.fin.len) * Math.tan(steep));
  }
  /** the fastest it may be going there (m/s, calibrated), at `h` metres above the field: height it hasn't got is speed it may have */
  speed(d: number, h = Infinity, onSpeed = this.onSpeed): number {
    const v = this.at(this.v, d);
    const over = this.height(d) - h, spare = over > 60 ? Math.min(3000, over - 60) : over < -40 ? over + 40 : 0;
    // (too high for a fast arrival: slowly then, where the same drag makes a steeper way down)
    const least = d > this.fin.len ? Math.min(v, Math.max(1.5 * this.onSpeed, 280 * KT)) : 0;
    return Math.max(least, Math.sqrt(Math.max(0, v * v - this.onSpeed * this.onSpeed + 2 * 9.81 * 0.6 * spare) + onSpeed * onSpeed));
  }
  /** along-route distance it needs to come down from `h` metres above the field */
  distance(h: number): number {
    let i = 0;
    while (i < this.h.length - 1 && this.h[i] < h) i++;
    return i < this.h.length - 1 ? i * Descent.STEP : (i * Descent.STEP * h) / this.h[i];
  }
}

/** the run in to the field is flown this low (m above it), hills allowing */
const RUN_IN = 750;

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
    readonly way: Descent,
    /** length of the turn onto final (m) */
    readonly bend = 0,
    /** length of the first turn (m) */
    readonly lead = 0,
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
   * The height to fly at a point (world, m): low, clear of the ground, and down the glide path at the
   * end. A jet that starts higher (`hold`: its height at the start) dives for it straight away: low and
   * early there is nothing left to be too high for.
   */
  height(i: number, hold: number): number {
    const n = this.x.length - 1;
    const k = clamp(i, 0, n);
    const a = Math.floor(k), b = Math.min(n, a + 1);
    const fl = this.floor[a] + (this.floor[b] - this.floor[a]) * (k - a);
    const y0 = this.rwy.aim.y, h = hold - y0;
    const top = this.way.height(this.length - k * this.step);
    return Math.max(fl, y0 + Math.min(top, h, RUN_IN));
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
  const a = new Arrival(s.rwy, s.final, step, j.way, s.w2 * s.r2, s.w1 * s.r1);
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
    const room = left < 1200 ? 0 : straight ? clamp(18 + (left - j.way.fin.len) * 0.05, 18, 170) : clamp(90 + (left - j.way.fin.len) * 0.05, 90, 280);
    const wide = straight ? 0 : clamp((left - 2000) * 0.08, 0, 350);
    let g = left > 3500 ? ground(x, z) : terrainHeight(x, z);
    if (wide > 60) {
      const rx = Math.cos(hd) * wide, rz = Math.sin(hd) * wide;
      g = Math.max(g, ground(x + rx, z + rz) - 40, ground(x - rx, z - rz) - 40);
    }
    a.floor.push(room > 0 ? g + room : elev);
  }
  // climb for high ground in good time (at 14 degrees), and is there room to come down after it?
  const up = Math.tan(14 * DEG) * step;
  for (let i = n - 1; i >= 0; i--) a.floor[i] = Math.max(a.floor[i], a.floor[i + 1] - up);
  let block = 0;
  for (let i = 0; i <= n; i++) {
    const left = s.length - i * step;
    block = Math.max(block, a.floor[i] - (elev + j.way.over(left)), a.floor[i] - (j.y + 60 + i * step * Math.tan((j.cas > 330 * KT ? 21 : 14) * DEG)));
  }
  return { a, block };
}

/**
 * The quickest route that works, or the least bad
 * one when none does. `ends`: the runway ends it may land on.
 */
export function planArrival(j: ArrivalJet, ends: Runway[]): Arrival;
/** `fits`: only routes of a length (m), turning (deg) and height too high to come down from (m) that will do; null when there is none. */
export function planArrival(j: ArrivalJet, ends: Runway[], fits: (length: number, round: number, high: number) => boolean): Arrival | null;
export function planArrival(j: ArrivalJet, ends: Runway[], fits?: (length: number, round: number, high: number) => boolean): Arrival | null {
  const h = Math.atan2(j.vx, -j.vz);
  const r1 = j.radiusNow;
  const all: Shape[] = [];
  for (const rwy of ends) {
    const g = Math.atan2(rwy.ux, -rwy.uz);
    const tail = -Math.cos((wind.fromDeg - rwy.hdg) * DEG) * wind.surfaceKts;
    for (const fin of j.way.fin.finals) {
      const r2 = j.radius(fin);
      const gx = rwy.aim.x - rwy.ux * fin, gz = rwy.aim.z - rwy.uz * fin;
      for (const t1 of [1, -1])
        for (const t2 of [1, -1]) {
          const s = shape(rwy, fin, j.x, j.z, h, r1, t1, gx, gz, g, r2, t2);
          if (!s) continue;
          // a final this short only for a jet that is as good as lined up
          if (fin < 1.4 * NM && (s.w2 > 12 * DEG || s.w1 > 12 * DEG)) continue;
          // too high or too fast for the distance: as many seconds as it would be worth going further for
          const h0 = j.y - rwy.aim.y;
// (speed is height too: it has to come off on the way down as well)
          const energy = h0 + (0.8 * Math.max(0, j.cas * j.cas - (270 * KT) ** 2)) / 19.6;
          const high = Math.max(0, h0 - j.way.over(s.length) * j.steep - 60, j.steep > 1 ? energy - j.way.over(s.length) * j.steep * 1.12 - 200 : 0);
          const fast = Math.max(0, j.cas / j.way.speed(s.length, h0) - 1.12);
          // nobody lands off a full circle who can help it: turning further than round to the runway costs
          const round = (t1 === t2 ? s.w1 + s.w2 : Math.max(s.w1, s.w2)) / DEG;
          s.score = s.length / 170 + Math.max(0, tail - 4) * 2 + high * 0.4 + fast * 400 + Math.max(0, round - 200) * 0.35 + (round > 290 ? 90 : 0);
          if (fits && !fits(s.length, round, high)) continue;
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
  return best;
}

