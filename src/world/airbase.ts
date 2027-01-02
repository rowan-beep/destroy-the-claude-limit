// The buildings of an airbase, as geometry in the field's own axes (x across the runway, z against its heading,
// y up from the grass): hardened shelters, sunshades, control tower, hangars, fuel farm, offices, radar, vehicles.
// Shapes after photographs of real bases (GUESS: every size not fixed by the jets that have to fit in).
// Worked out once per team and shared by all its fields.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RUNWAY_Y } from './airfieldMeshes.consts';

type Geo = THREE.BufferGeometry;
type V3 = readonly [number, number, number];
type P = readonly [number, number];

/** floodlight masts along the back of the apron: x, the distance between two, how many either side of the middle, height */
export const MASTS = { x: 428, step: 200, n: 3, h: 25 } as const;
/** the shelters' places along the apron */
export const SHELTERS: readonly number[] = Array.from({ length: 8 }, (_, i) => -560 + i * 160);
/** half the width and the height of a shelter's opening */
const HAS_R = 12.4, HAS_H = 9.8, HAS_X0 = 484, HAS_X1 = 521;

export interface BaseGeometry {
  /** walls, roofs: seen from afar */
  main: Geo;
  /** small parts: drawn near the camera only */
  detail: Geo;
  glass: Geo;
  /** windows and lamps that are lit after dark */
  lit: Geo;
}

const C = (r: number, g: number, b: number): THREE.Color => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const CONCRETE = C(0.6, 0.575, 0.52), STAINED = C(0.5, 0.44, 0.35), LINING = C(0.33, 0.32, 0.3), EARTH = C(0.43, 0.41, 0.33);
const STEEL = C(0.5, 0.52, 0.54), DARK = C(0.22, 0.23, 0.25), BLACK = C(0.07, 0.07, 0.08), FABRIC = C(0.72, 0.64, 0.49);
const WALL = C(0.72, 0.66, 0.55), TRIM = C(0.52, 0.45, 0.37), WHITE = C(0.88, 0.88, 0.86), ROOF = C(0.42, 0.43, 0.44);
const METAL = C(0.62, 0.64, 0.64), SAFETY = C(0.85, 0.66, 0.1), ORANGE = C(0.93, 0.4, 0.08), OLIVE = C(0.33, 0.37, 0.27);

/** Parts of one colour: position, normal, colour, and `rib` (1: corrugated sheet). */
function tone(g: Geo, c: THREE.Color, rib = 0): Geo {
  const o = g.index ? g.toNonIndexed() : g, n = o.attributes.position.count;
  const col = new Float32Array(n * 3), r = new Float32Array(n).fill(rib);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k);
  o.setAttribute('color', new THREE.BufferAttribute(col, 3));
  o.setAttribute('rib', new THREE.BufferAttribute(r, 1));
  return o;
}

/** A flat polygon (corners in order; it is seen from both sides). */
function flat(pts: readonly V3[]): Geo {
  const pos: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) pos.push(...pts[0], ...pts[i], ...pts[i + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** a box standing on height y */
const box = (w: number, h: number, d: number, x: number, y: number, z: number): Geo => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
/** a square steel beam from a to b */
function beam(a: V3, b: V3, t: number): Geo {
  _a.set(...a);
  _b.set(...b).sub(_a);
  const len = _b.length();
  const g = new THREE.BoxGeometry(t, len, t);
  g.applyQuaternion(_q.setFromUnitVectors(_up, _b.normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

const tube = (r0: number, r1: number, h: number, x: number, y: number, z: number, n = 24, open = false): Geo => new THREE.CylinderGeometry(r1, r0, h, n, 1, open).translate(x, y + h / 2, z);

class Site {
  readonly main: Geo[] = [];
  readonly detail: Geo[] = [];
  readonly glass: Geo[] = [];
  readonly lit: Geo[] = [];
  private seed = 7;
  rnd(): number {
    this.seed = (Math.imul(this.seed, 48271) >>> 0) % 2147483647;
    return this.seed / 2147483647;
  }
  put(c: THREE.Color, ...g: Geo[]): void {
    for (const q of g) this.main.push(tone(q, c));
  }
  rib(c: THREE.Color, ...g: Geo[]): void {
    for (const q of g) this.main.push(tone(q, c, 1));
  }
  fine(c: THREE.Color, ...g: Geo[]): void {
    for (const q of g) this.detail.push(tone(q, c));
  }
  /** a pane of glass w x h on a wall, its middle at (x, y, z), the wall facing x or z (`side` its sign); some have the light on */
  pane(x: number, y: number, z: number, w: number, h: number, axis: 'x' | 'z', side: number, lit = 0.35): void {
    const e = 0.07 * side, a = w / 2, b = h / 2;
    const ring = (o: number, p: number, q: number): V3[] =>
      axis === 'x' ? [[x + o, y - q, z - p], [x + o, y + q, z - p], [x + o, y + q, z + p], [x + o, y - q, z + p]] : [[x - p, y - q, z + o], [x + p, y - q, z + o], [x + p, y + q, z + o], [x - p, y + q, z + o]];
    this.fine(TRIM, flat(ring(e * 0.6, a + 0.12, b + 0.12)));
    (this.rnd() < lit ? this.lit : this.glass).push(tone(flat(ring(e, a, b)), C(1, 0.82, 0.55)));
  }
  /** rows of windows on all four walls of a box */
  windows(x: number, z: number, w: number, d: number, floors: number, fh: number, y0 = 0, gap = 3.2): void {
    for (let f = 0; f < floors; f++) {
      const y = y0 + f * fh + fh * 0.58;
      for (const s of [-1, 1]) {
        for (let k = 0, n = Math.floor((d - 2) / gap); k < n; k++) this.pane(x + (s * w) / 2, y, z + (k - (n - 1) / 2) * gap, 1.5, 1.35, 'x', s);
        for (let k = 0, n = Math.floor((w - 2) / gap); k < n; k++) this.pane(x + (k - (n - 1) / 2) * gap, y, z + (s * d) / 2, 1.5, 1.35, 'z', s);
      }
    }
  }
  /** a handrail along a path, at height y */
  rail(path: readonly P[], y: number, closed = true): void {
    const n = path.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [x0, z0] = path[i], [x1, z1] = path[(i + 1) % n];
      for (const h of [0.55, 1.1]) this.fine(STEEL, beam([x0, y + h, z0], [x1, y + h, z1], 0.06));
      const m = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2));
      for (let k = 0; k < m; k++) this.fine(STEEL, box(0.07, 1.1, 0.07, x0 + ((x1 - x0) * k) / m, y, z0 + ((z1 - z0) * k) / m));
    }
  }
}

/** the outline of an arch: n + 1 points [z, y] from one foot to the other, its sides steep as on the real shelters */
function arch(r: number, h: number, n: number): P[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = Math.PI * (1 - i / n), c = Math.cos(t), s = Math.sin(t);
    return [Math.sign(c) * Math.abs(c) ** 0.86 * r, s ** 0.94 * h] as P;
  });
}

/** An arched shell along x (smooth). */
function shell(p: readonly P[], x0: number, x1: number, z: number, y = 0): Geo {
  const pos: number[] = [], idx: number[] = [];
  for (const [pz, py] of p) pos.push(x0, y + py, z + pz, x1, y + py, z + pz);
  for (let i = 0; i < p.length - 1; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A hardened shelter, its opening towards the apron (-x): a thick concrete arch on a corrugated steel lining, two sliding doors braced by steel frames. */
function shelter(s: Site, a: number, open: boolean, earth: boolean): void {
  const N = 20, skin = earth ? STAINED : CONCRETE, inn = arch(HAS_R, HAS_H, N), out = arch(HAS_R + 1, HAS_H + 0.9, N), F = RUNWAY_Y;
  s.put(skin, shell(out, HAS_X0, HAS_X1, a));
  s.rib(LINING, shell(inn, HAS_X0, HAS_X1 - 1, a));
  for (let i = 0; i < N; i++) {
    const ring = (x: number): Geo => flat([[x, inn[i][1], a + inn[i][0]], [x, out[i][1], a + out[i][0]], [x, out[i + 1][1], a + out[i + 1][0]], [x, inn[i + 1][1], a + inn[i + 1][0]]]);
    s.put(skin, ring(HAS_X0));
  }
  // the floor; the back wall with the exhaust opening, the blast deflector behind it
  s.put(C(0.42, 0.41, 0.39), flat([[HAS_X0 - 1, F, a - HAS_R], [HAS_X0 - 1, F, a + HAS_R], [HAS_X1 - 1, F, a + HAS_R], [HAS_X1 - 1, F, a - HAS_R]]));
  for (const x of [HAS_X1 - 1, HAS_X1]) s.put(skin, flat(out.map(([z, y]) => [x, y, a + z] as V3)));
  for (const [x, e] of [[HAS_X1 - 1, -0.05], [HAS_X1, 0.05]] as const) s.put(BLACK, flat([[x + e, 0.4, a - 3.2], [x + e, 4.2, a - 3.2], [x + e, 4.2, a + 3.2], [x + e, 0.4, a + 3.2]]));
  s.put(CONCRETE, flat([[HAS_X1 + 6, 0, a - 5], [HAS_X1 + 6, 0, a + 5], [HAS_X1 + 9, 5.4, a + 5], [HAS_X1 + 9, 5.4, a - 5]]), box(0.6, 5.4, 10, HAS_X1 + 9.3, 0, a), ...[-5, 5].map((d) => flat([[HAS_X1 + 6, 0, a + d], [HAS_X1 + 9, 5.4, a + d], [HAS_X1 + 9, 0, a + d]])));
  // the crew door in its concrete porch
  s.put(skin, box(5, 3.6, 2.78, 505, 0, a - HAS_R - 1.41));
  s.fine(DARK, box(1.2, 2.2, 0.1, 505, 0, a - HAS_R - 2.82));
  s.fine(STEEL, box(1.5, 0.1, 1, 505, 2.6, a - HAS_R - 3.2));
  // the light tubes under the roof, two rows; floodlights and vents on top
  for (const dz of [-4.5, 4.5]) for (let x = HAS_X0 + 4; x < HAS_X1 - 3; x += 6) s.lit.push(tone(box(2.4, 0.1, 0.25, x, HAS_H * 0.9 - 0.25, a + dz), C(1, 0.95, 0.85)));
  for (const dz of [-7, 7]) s.fine(STEEL, beam([HAS_X0 + 0.6, 8.6, a + dz], [HAS_X0 - 0.2, 11.2, a + dz], 0.08), box(0.3, 0.35, 0.5, HAS_X0 - 0.3, 11.1, a + dz));
  for (const x of [497, 510]) s.fine(DARK, tube(0.35, 0.35, 1, x, HAS_H + 0.7, a, 10), tube(0.6, 0.3, 0.3, x, HAS_H + 1.6, a, 10));
  // the doors, on their rails: a half each, a concrete slab, the steel frame bracing it from the front
  const door = arch(HAS_R + 0.6, HAS_H + 0.5, N).slice(0, N / 2 + 1), x = HAS_X0 - 0.9;
  s.fine(DARK, box(0.25, 0.06, HAS_R * 4 + 3, x, F, a), box(0.25, 0.06, HAS_R * 4 + 3, x - 3.4, F, a));
  for (const sd of [-1, 1]) {
    const off = open ? HAS_R + 0.4 : 0, at = (z: number): number => a + sd * (off - z);
    const edge: V3[] = [...door.map(([z, y]) => [0, y + F, at(z)] as V3), [0, F, at(0)]];
    for (const e of [x - 0.25, x + 0.25]) s.put(skin, flat(edge.map(([, y, z]) => [e, y, z] as V3)));
    for (let i = 0; i < edge.length; i++) {
      const p = edge[i], q = edge[(i + 1) % edge.length];
      s.put(skin, flat([[x - 0.25, p[1], p[2]], [x + 0.25, p[1], p[2]], [x + 0.25, q[1], q[2]], [x - 0.25, q[1], q[2]]]));
    }
    // (door[i] runs from the foot, z = -R, to the top at z = 0)
    const fr = x - 0.45, toe = x - 3.4, T = 0.24;
    const ribs = [N / 2, 7, 5, 3].map((i) => door[i]);
    ribs.forEach(([z, y], k) => {
      const Z = at(z);
      s.put(STEEL, beam([fr, F, Z], [fr, y * 0.97 + F, Z], T), beam([toe, F + 0.3, Z], [fr, y * 0.92 + F, Z], T), beam([toe, F + 0.3, Z], [fr, F + 0.3, Z], T));
      s.fine(STEEL, beam([(toe + fr) / 2, y * 0.47 + F, Z], [fr, y * 0.47 + F, Z], 0.16));
      const nx = ribs[k + 1];
      if (!nx) return;
      const Z2 = at(nx[0]);
      s.put(STEEL, beam([toe, F + 0.3, Z], [toe, F + 0.3, Z2], T));
      s.fine(STEEL, beam([toe, F + 0.3, Z], [(toe + fr) / 2, nx[1] * 0.47 + F, Z2], 0.16), beam([(toe + fr) / 2, y * 0.47 + F, Z], [(toe + fr) / 2, nx[1] * 0.47 + F, Z2], 0.16), beam([fr, y * 0.94 + F, Z], [(toe + fr) / 2, nx[1] * 0.47 + F, Z2], 0.16));
    });
  }
  // earth banked against the flank without the crew door, on every other one
  if (!earth) return;
  const z1 = a + HAS_R + 9, z0 = a + HAS_R - 0.6, top = 6.2, e = HAS_X1;
  s.put(EARTH, flat([[HAS_X0 + 6, 0, z1], [HAS_X0 + 10, top, z0], [e, top, z0], [e + 5, 0, z1]]), flat([[HAS_X0 + 6, 0, z1], [HAS_X0 + 2, 0, a + HAS_R], [HAS_X0 + 10, top, z0]]), flat([[e + 5, 0, z1], [e, 0, a + HAS_R - 3], [e, top, z0]]));
}

/** A fabric sunshade on steel trusses, open at both ends. */
function sunshade(s: Site, x0: number, z: number): void {
  const r = 11.6, leg = 3.4, rise = 6.6, n = 12, len = 21, F = RUNWAY_Y;
  const p = (k: number): P[] => Array.from({ length: n + 1 }, (_, i) => [-Math.cos((Math.PI * i) / n) * (r - k), leg + Math.sin((Math.PI * i) / n) * (rise - k)] as P);
  const top = p(0), low = p(0.7);
  s.put(FABRIC, shell(top, x0, x0 + len, z, F + 0.12));
  for (let j = 0; j <= 3; j++) {
    const x = x0 + 0.2 + (j * (len - 0.4)) / 3, line = j % 3 === 0 ? s.put : s.fine;
    for (let i = 0; i < n; i++) {
      line.call(s, STEEL, beam([x, F + top[i][1], z + top[i][0]], [x, F + top[i + 1][1], z + top[i + 1][0]], 0.12));
      s.fine(STEEL, beam([x, F + low[i][1], z + low[i][0]], [x, F + low[i + 1][1], z + low[i + 1][0]], 0.1), beam([x, F + low[i][1], z + low[i][0]], [x, F + top[i + 1][1], z + top[i + 1][0]], 0.07));
    }
    for (const sd of [-1, 1]) {
      s.put(STEEL, box(0.16, leg, 0.16, x, F, z + sd * r));
      s.fine(STEEL, box(0.12, leg, 0.12, x, F, z + sd * (r - 0.7)), beam([x, F, z + sd * (r - 0.7)], [x, F + leg, z + sd * r], 0.07), box(0.8, 0.35, 1.4, x, F, z + sd * (r - 0.35)));
    }
  }
  s.lit.push(tone(box(1.4, 0.08, 0.2, x0 + len / 2, F + leg + rise - 0.9, z), C(1, 0.95, 0.85)));
}

/** where the control tower stands */
export const TOWER = { x: 540, z: 760, beacon: 39.4 } as const;

function tower(s: Site, team: THREE.Color): void {
  const { x, z } = TOWER;
  // the shaft, its ribs at the corners, a slot of windows up each side
  s.put(WALL, box(8.4, 23, 8.4, x, 0, z));
  for (const a of [-1, 1]) for (const b of [-1, 1]) s.put(TRIM, box(1.5, 23, 1.5, x + a * 3.95, 0, z + b * 3.95));
  for (let k = 0; k < 6; k++) for (const sd of [-1, 1]) {
    s.pane(x + sd * 4.2, 4.5 + k * 3.1, z, 1, 1.6, 'x', sd);
    s.pane(x, 4.5 + k * 3.1, z + sd * 4.2, 1, 1.6, 'z', sd);
  }
  // the head flares out to the room under the cab
  const oct = (r: number, y: number): V3[] => Array.from({ length: 8 }, (_, i) => [x + Math.cos(((i + 0.5) * Math.PI) / 4) * r, y, z + Math.sin(((i + 0.5) * Math.PI) / 4) * r] as V3);
  const wall = (c: THREE.Color, r0: number, y0: number, r1: number, y1: number): void => {
    const p = oct(r0, y0), q = oct(r1, y1);
    for (let i = 0; i < 8; i++) s.put(c, flat([p[i], q[i], q[(i + 1) % 8], p[(i + 1) % 8]]));
  };
  wall(WALL, 5.4, 20.6, 7.6, 23);
  wall(WALL, 7.6, 23, 7.6, 26);
  wall(TRIM, 7.95, 26, 7.95, 26.7);
  s.put(TRIM, flat(oct(7.95, 26)), flat(oct(7.95, 26.7)));
  for (let i = 0; i < 8; i++) {
    const m = ((i + 1) * Math.PI) / 4, c = Math.cos(m), n = Math.sin(m), d = 7.6 * Math.cos(Math.PI / 8) + 0.06, w = 1.9;
    const P0 = (o: number, y: number): V3 => [x + c * d - n * o, y, z + n * d + c * o];
    (i % 3 ? s.glass : s.lit).push(tone(flat([P0(-w, 23.9), P0(-w, 25.3), P0(w, 25.3), P0(w, 23.9)]), C(1, 0.85, 0.6)));
  }
  s.rail(oct(7.7, 0).map(([px, , pz]) => [px, pz] as P), 26.7);
  // the cab: glass leaning out at the top, thin mullions, the flat roof with its aerials
  const b0 = oct(5.1, 27.6), b1 = oct(6.1, 31.2);
  wall(TRIM, 5.1, 26.7, 5.1, 27.6);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    s.glass.push(tone(flat([b0[i], b1[i], b1[j], b0[j]]), WHITE));
    s.put(DARK, beam(b0[i], b1[i], 0.16));
    const mid = (p: V3, q: V3): V3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    s.fine(DARK, beam(mid(b0[i], b0[j]), mid(b1[i], b1[j]), 0.1));
  }
  wall(WHITE, 6.7, 31.2, 6.7, 32);
  s.put(WHITE, flat(oct(6.7, 31.2)), flat(oct(6.7, 32)));
  s.rail(oct(6.2, 0).map(([px, , pz]) => [px, pz] as P), 32);
  s.put(METAL, box(3, 1.6, 3, x, 32, z));
  s.put(team, box(3.1, 0.5, 3.1, x, 33.1, z));
  s.put(STEEL, box(0.3, 5.6, 0.3, x, 33.6, z));
  for (const [dx, dz, h] of [[-3, -3, 5], [3, -3.2, 3.6], [-3.4, 3, 4.2], [3.2, 3.2, 6]] as const) s.fine(WHITE, box(0.07, h, 0.07, x + dx, 32, z + dz));
  s.fine(DARK, tube(0.9, 0.9, 0.35, x + 3, 33, z, 14));
  // the operations building at its foot
  s.put(WALL, box(34, 7.6, 17, x + 25, 0, z - 14));
  s.put(TRIM, box(34.5, 0.9, 17.5, x + 25, 7.2, z - 14), box(34.3, 0.5, 17.3, x + 25, 3.55, z - 14));
  s.put(ROOF, box(33.4, 0.1, 16.4, x + 25, 8.02, z - 14));
  s.windows(x + 25, z - 14, 34, 17, 2, 3.7);
  s.put(WALL, box(6, 3.2, 5, x + 7, 0, z - 6));
  for (const dx of [16, 27, 34]) s.fine(METAL, box(2.6, 1.5, 2, x + dx, 8.1, z - 14));
  // flagpole
  s.fine(WHITE, tube(0.09, 0.05, 11, x - 8, 0, z - 14, 8));
  s.fine(team, flat([[x - 8, 10.8, z - 14], [x - 8, 9, z - 14], [x - 8, 9, z - 11.2], [x - 8, 10.8, z - 11.2]]));
}

/** A maintenance hangar: steel frame and corrugated sheet, a shallow pitched roof, sliding door leaves on the apron side. */
function hangar(s: Site, z: number, open: boolean, team: THREE.Color): void {
  const X0 = 547, X1 = 595, HZ = 31, eave = 13.5, ridge = 18.5, F = RUNWAY_Y, doorH = 11, doorZ = 24;
  const gable = (x: number): V3[] => [[x, 0, z - HZ], [x, eave, z - HZ], [x, ridge, z], [x, eave, z + HZ], [x, 0, z + HZ]];
  s.rib(METAL, flat(gable(X1)));
  for (const sd of [-1, 1]) {
    s.rib(METAL, flat([[X0, 0, z + sd * HZ], [X0, eave, z + sd * HZ], [X1, eave, z + sd * HZ], [X1, 0, z + sd * HZ]]));
    s.rib(ROOF, flat([[X0 - 0.8, eave - 0.1, z + sd * (HZ + 0.8)], [X0 - 0.8, ridge + 0.1, z], [X1 + 0.8, ridge + 0.1, z], [X1 + 0.8, eave - 0.1, z + sd * (HZ + 0.8)]]));
    // front wall beside the door; the eaves, the team's stripe along the wall
    s.rib(METAL, flat([[X0, 0, z + sd * doorZ], [X0, eave + 1.13, z + sd * doorZ], [X0, eave, z + sd * HZ], [X0, 0, z + sd * HZ]]));
    s.put(team, box(X1 - X0, 1.6, 0.14, (X0 + X1) / 2, eave - 2.6, z + sd * (HZ + 0.09)));
    s.fine(WHITE, beam([X0 - 0.5, eave - 0.2, z + sd * (HZ + 0.9)], [X1 + 0.5, eave - 0.2, z + sd * (HZ + 0.9)], 0.3));
    for (let x = X0 + 6; x < X1; x += 9) s.fine(WHITE, box(0.16, eave, 0.16, x, 0, z + sd * (HZ + 0.15)));
    for (let x = X0 + 5; x < X1 - 3; x += 4.5) s.pane(x, 9, z + sd * HZ, 3.2, 1.2, 'z', sd, 0.5);
  }
  s.rib(METAL, flat([[X0, doorH, z - doorZ], [X0, eave + 1.13, z - doorZ], [X0, ridge, z], [X0, eave + 1.13, z + doorZ], [X0, doorH, z + doorZ]]));
  s.put(team, box(0.14, 1.6, doorZ * 2, X0 - 0.1, doorH + 0.7, z));
  s.put(DARK, box(1.6, 0.7, HZ * 2, X0 - 0.9, doorH, z));
  s.put(C(0.5, 0.49, 0.46), flat([[X0 - 3, F, z - doorZ], [X0 - 3, F, z + doorZ], [X0 + 0.06, F, z + doorZ], [X0 + 0.06, F, z - doorZ]]),
    flat([[X0 + 0.06, F, z - HZ + 0.06], [X0 + 0.06, F, z + HZ - 0.06], [X1 - 0.06, F, z + HZ - 0.06], [X1 - 0.06, F, z - HZ + 0.06]]));
  // the door leaves: eight, closed across the front or stacked at its ends
  for (let k = 0; k < 8; k++) {
    const w = (doorZ * 2) / 8, side = k < 4 ? -1 : 1, n = k < 4 ? k : 7 - k;
    const Z = open ? z + side * (doorZ + w / 2 - 0.6 - (n > 1 ? w : 0)) : z - doorZ + (k + 0.5) * w;
    const X = X0 - 0.6 - (open ? (n % 2) * 0.5 : (k % 2) * 0.5);
    s.rib(k % 2 ? METAL : STEEL, box(0.3, doorH - F, w + (open ? -0.1 : 0.5), X, F, Z));
    if (!open || n > 1) s.pane(X - 0.15, 7.6, Z, w - 1.6, 1.4, 'x', -1, 0.5);
  }
  // inside: portal frames, lamps, a gantry crane; a door for people outside
  for (let x = X0 + 1; x < X1; x += 9) {
    for (const sd of [-1, 1]) s.fine(STEEL, box(0.5, eave, 0.5, x, 0, z + sd * (HZ - 0.5)), beam([x, eave - 0.3, z + sd * (HZ - 0.5)], [x, ridge - 0.4, z], 0.4));
    s.fine(STEEL, beam([x, eave - 0.6, z - HZ + 0.5], [x, eave - 0.6, z + HZ - 0.5], 0.22));
    for (const dz of [-20, -7, 7, 20]) s.lit.push(tone(box(1, 0.2, 1, x + 4, eave - 1.1, z + dz), C(1, 0.95, 0.85)));
  }
  s.fine(SAFETY, box(0.8, 1, HZ * 2 - 3, X0 + 28, eave - 2.6, z));
  s.fine(DARK, box(0.1, 2.2, 1.2, X0 - 0.06, 0, z + 27.5));
  for (const dx of [10, 24, 38]) s.fine(METAL, tube(0.7, 0.7, 1, X0 + dx, ridge, z, 12), tube(1, 0.5, 0.45, X0 + dx, ridge + 1, z, 12));
}

function fuelFarm(s: Site): void {
  const X = [540, 574], Z = [872, 912];
  for (const x of X)
    for (const z of Z) {
      s.put(C(0.55, 0.54, 0.5), tube(12.2, 12.2, 0.5, x, 0, z, 32));
      s.put(WHITE, tube(11, 11, 12.6, x, 0.5, z, 36, true));
      s.put(WHITE, tube(11.1, 0.4, 2.1, x, 13.1, z, 36, true));
      for (const y of [4.2, 8.2, 12.8]) s.put(C(0.76, 0.76, 0.74), tube(11.14, 11.14, 0.22, x, y, z, 36, true));
      // the stair winding up the wall, the rail round the roof
      const n = 26;
      for (let i = 0; i < n; i++) {
        const t = -0.4 + (i / n) * 2.1, c = Math.cos(t), q = Math.sin(t), y = 0.6 + (i / n) * 12.4;
        s.fine(STEEL, new THREE.BoxGeometry(0.9, 0.08, 0.8).rotateY(-t).translate(x + c * 11.5, y, z + q * 11.5));
        if (i % 2 === 0) s.fine(STEEL, box(0.06, 1.1, 0.06, x + c * 11.95, y, z + q * 11.95));
        const t2 = -0.4 + ((i + 1) / n) * 2.1;
        s.fine(STEEL, beam([x + c * 11.95, y + 1.1, z + q * 11.95], [x + Math.cos(t2) * 11.95, y + 1.1 + 12.4 / n, z + Math.sin(t2) * 11.95], 0.07));
      }
      s.rail(Array.from({ length: 18 }, (_, i) => [x + Math.cos((i * Math.PI) / 9) * 10.8, z + Math.sin((i * Math.PI) / 9) * 10.8] as P), 13.1);
      s.fine(STEEL, tube(0.25, 0.25, 0.7, x + 2, 14.7, z, 8));
      s.fine(METAL, beam([x - 11, 1.1, z - 3], [x - 15.5, 1.1, z - 3], 0.35));
    }
  // the bund round them, the manifold of pipes, the pump house with its filling stand
  const [bx0, bx1, bz0, bz1] = [521, 593, 853, 931];
  for (const z of [bz0, bz1]) s.put(CONCRETE, box(bx1 - bx0 + 0.5, 1.7, 0.5, (bx0 + bx1) / 2, 0, z));
  for (const x of [bx0, bx1]) s.put(CONCRETE, box(0.5, 1.7, bz1 - bz0, x, 0, (bz0 + bz1) / 2));
  for (const x of [524.5, 525.3]) s.fine(METAL, beam([x, 0.9, 846], [x, 0.9, 912], 0.3));
  s.fine(METAL, beam([525, 1.1, 869], [559, 1.1, 869], 0.3), beam([525, 1.1, 909], [559, 1.1, 909], 0.3));
  s.put(WALL, box(9, 3.8, 7, 528, 0, 842));
  s.put(TRIM, box(9.6, 0.4, 7.6, 528, 3.8, 842));
  s.windows(528, 842, 9, 7, 1, 3.8);
  for (const dx of [0, 9]) for (const dz of [-3, 3]) s.put(STEEL, box(0.25, 5, 0.25, 540 + dx, 0, 841 + dz));
  s.put(WHITE, box(12, 0.5, 9, 544.5, 5, 841));
  for (const dz of [-1, 1]) s.fine(C(0.7, 0.14, 0.1), box(0.9, 1.7, 0.6, 544.5, RUNWAY_Y, 841 + dz));
}

/** Offices, messes and barracks behind the shelters, in two rows with a road between: flat roofs and pitched ones. */
function blocks(s: Site): void {
  for (let i = 0; i < 14; i++) {
    const col = i % 2, x = col ? 762 : 660, z = -430 + Math.floor(i / 2) * 122 + (col ? 18 : 0);
    const w = 15 + s.rnd() * 5, d = 30 + s.rnd() * 26, floors = 1 + Math.floor(s.rnd() * 3), fh = 3.5, h = floors * fh + 0.5, pitched = s.rnd() < 0.5;
    const wallC = [WALL, CONCRETE, C(0.56, 0.36, 0.28), C(0.76, 0.74, 0.68)][Math.floor(s.rnd() * 4)];
    s.put(wallC, box(w, h, d, x, 0, z));
    s.windows(x, z, w, d, floors, fh, 0.2, 3.6);
    if (pitched) {
      const e = 0.8, rz = d / 2 + e, rx = w / 2 + e, y = h - 0.05, t = h + w * 0.26;
      const roof = s.rnd() < 0.5 ? C(0.38, 0.27, 0.23) : ROOF;
      for (const sd of [-1, 1]) {
        s.rib(roof, flat([[x + sd * rx, y, z - rz], [x + sd * rx, y, z + rz], [x, t, z + rz], [x, t, z - rz]]));
        s.put(wallC, flat([[x - w / 2, h, z + (sd * d) / 2], [x + w / 2, h, z + (sd * d) / 2], [x, t - 0.25, z + (sd * d) / 2]]));
        s.fine(WHITE, beam([x + sd * rx, y, z - rz], [x + sd * rx, y, z + rz], 0.22));
      }
    } else {
      s.put(TRIM, box(w + 0.5, 0.9, 0.4, x, h - 0.3, z - d / 2), box(w + 0.5, 0.9, 0.4, x, h - 0.3, z + d / 2), box(0.4, 0.9, d, x - w / 2, h - 0.3, z), box(0.4, 0.9, d, x + w / 2, h - 0.3, z));
      s.put(ROOF, box(w - 0.3, 0.1, d - 0.3, x, h, z));
      for (let k = 0; k < 3; k++) s.fine(METAL, box(2.2, 1.3, 1.8, x - 3 + s.rnd() * 6, h + 0.1, z - d / 3 + (k * d) / 3));
    }
    // the door in its porch, on the side of the road between the rows
    const sd = col ? -1 : 1, px = x + sd * (w / 2 + 1);
    s.put(TRIM, box(2.6, 0.3, 4.4, px, 2.9, z));
    for (const dz of [-1.9, 1.9]) s.fine(TRIM, box(0.25, 2.9, 0.25, px + sd, 0, z + dz));
    s.fine(DARK, box(0.14, 2.3, 2, x + sd * (w / 2 + 0.1), 0, z));
  }
}

/** The radar: a white ball of flat panels on a platform, on a steel lattice. */
function radar(s: Site): void {
  const x = 711, z = 300, r = 4.2, h = 16;
  const leg = (i: number, y: number): V3 => {
    const k = r - (y / h) * 0.9;
    return [x + [-1, 1, 1, -1][i % 4] * k, y, z + [-1, -1, 1, 1][i % 4] * k];
  };
  for (let i = 0; i < 4; i++) {
    s.put(STEEL, beam(leg(i, 0), leg(i, h), 0.34));
    s.put(CONCRETE, box(1.3, 0.5, 1.3, leg(i, 0)[0], 0, leg(i, 0)[2]));
    for (let k = 0; k < 4; k++) {
      const y0 = k * 4, y1 = y0 + 4;
      s.put(STEEL, beam(leg(i, y0), leg(i + 1, y1), 0.18), beam(leg(i + 1, y0), leg(i, y1), 0.18), beam(leg(i, y1), leg(i + 1, y1), 0.2));
    }
  }
  s.put(DARK, box(13, 0.5, 13, x, h, z));
  s.rail([[x - 6.4, z - 6.4], [x + 6.4, z - 6.4], [x + 6.4, z + 6.4], [x - 6.4, z + 6.4]], h + 0.5);
  s.put(METAL, tube(5.4, 5.4, 1.4, x, h + 0.5, z, 24));
  // (a ball of flat triangles, cut off at its foot)
  const ball = new THREE.IcosahedronGeometry(7, 2).toNonIndexed(), q = ball.attributes.position;
  for (let i = 0; i < q.count; i++) q.setY(i, Math.max(q.getY(i), -4.6));
  ball.computeVertexNormals();
  s.put(WHITE, ball.translate(x, h + 6.4, z));
  for (let k = 0; k < 40; k++) s.fine(STEEL, box(0.7, 0.05, 0.05, x + r + 0.3, 0.5 + k * 0.4, z));
  for (const dz of [-0.35, 0.35]) s.fine(STEEL, box(0.07, h + 1.2, 0.07, x + r + 0.3, 0, z + dz));
  s.put(WALL, box(8, 3.4, 6, x - 12, 0, z));
  s.put(TRIM, box(8.5, 0.3, 6.5, x - 12, 3.4, z));
}

/** Masts, vehicles, fence, windsock... */
function yard(s: Site, L: number): void {
  for (let k = -MASTS.n; k <= MASTS.n; k++) {
    const { x, h } = MASTS, z = k * MASTS.step;
    s.put(STEEL, tube(0.42, 0.2, h, x, 0, z, 10));
    s.put(CONCRETE, box(1.4, 0.9, 1.4, x, 0, z));
    s.put(DARK, box(0.25, 0.25, 5.4, x, h, z));
    for (let j = -2; j <= 2; j++) {
      s.put(DARK, new THREE.BoxGeometry(0.45, 0.6, 0.8).rotateZ(0.6).translate(x - 0.3, h + 0.35, z + j * 1.2));
      s.lit.push(tone(new THREE.BoxGeometry(0.06, 0.5, 0.7).rotateZ(0.6).translate(x - 0.5, h + 0.21, z + j * 1.2), C(1, 0.96, 0.86)));
    }
  }
  const wheel = (x: number, y: number, z: number, r: number): Geo => new THREE.CylinderGeometry(r, r, 0.35, 12).rotateZ(Math.PI / 2).translate(x, y + r, z);
  const F = RUNWAY_Y - 0.05;
  for (let k = 0; k < 6; k++) {
    // a fuel bowser, parked along the edge of the apron; an aircraft tug beside it
    const x = 418 + (k % 3) * 1.5, z = -505 + k * 200, c = k % 2 ? WHITE : OLIVE;
    s.put(DARK, box(1.1, 0.35, 9.4, x, F + 0.75, z));
    s.put(c, new THREE.CylinderGeometry(1.2, 1.2, 6.2, 16).rotateX(Math.PI / 2).scale(1, 0.88, 1).translate(x, F + 2.15, z + 1.4));
    s.put(c, box(2.35, 1.1, 2, x, F + 0.7, z - 3.9), box(2.3, 1.1, 1.45, x, F + 1.8, z - 3.55));
    s.glass.push(tone(flat([[x - 1, F + 1.95, z - 4.32], [x + 1, F + 1.95, z - 4.32], [x + 1, F + 2.7, z - 4.32], [x - 1, F + 2.7, z - 4.32]]), WHITE));
    for (const sd of [-1, 1]) {
      s.glass.push(tone(flat([[x + sd * 1.18, F + 1.95, z - 4.1], [x + sd * 1.18, F + 2.7, z - 4.1], [x + sd * 1.18, F + 2.7, z - 3], [x + sd * 1.18, F + 1.95, z - 3]]), WHITE));
      for (const dz of [-3.7, 2.2, 3.5]) s.fine(BLACK, wheel(x + sd * 1.02, F, z + dz, 0.52));
      s.fine(DARK, box(0.3, 0.6, 2.2, x + sd * 1, F + 0.55, z - 1));
    }
    const tz = z + 12;
    s.put(SAFETY, box(2, 0.75, 4, x, F + 0.45, tz), box(1.5, 0.35, 1, x, F + 1.2, tz + 1.3));
    s.fine(DARK, box(1.3, 0.5, 0.6, x, F + 1.2, tz + 0.2), box(0.16, 0.16, 1.2, x, F + 0.5, tz - 2.5));
    for (const sd of [-1, 1]) for (const dz of [-1.2, 1.3]) s.fine(BLACK, wheel(x + sd * 0.85, F, tz + dz, 0.42));
  }
  // the fence behind the base: posts with an arm leaning out, three wires
  const FX = 830;
  for (let z = -1000; z <= 1000; z += 4) s.fine(STEEL, box(0.08, 2.4, 0.08, FX, 0, z), beam([FX, 2.4, z], [FX + 0.35, 2.8, z], 0.06));
  for (const [dx, y] of [[0, 0.3], [0, 1.25], [0, 2.3], [0.17, 2.6], [0.35, 2.8]] as const) s.fine(STEEL, box(0.04, 0.05, 2000, FX + dx, y, 0));
  // the windsock: five rings of orange and white on a hinged frame
  const wx = -62, wz = -L / 2 + 350;
  s.put(WHITE, tube(0.12, 0.07, 6.4, wx, 0, wz, 10));
  for (let i = 0; i < 5; i++) {
    const r = (k: number): number => 0.46 - k * 0.055, droop = (k: number): number => 6.2 - 0.05 * k * k;
    const g = new THREE.CylinderGeometry(r(i), r(i + 1), 0.74, 14, 1, true).rotateZ(Math.PI / 2 - 0.1 * i).translate(wx + 0.55 + i * 0.72, droop(i + 0.5), wz);
    s.put(i % 2 ? WHITE : ORANGE, g);
  }
}

const made = new Map<string, BaseGeometry>();

/** The buildings of a base of this team by a runway this long. Shared: don't change them. */
export function baseGeometry(team: 'blue' | 'red', L: number): BaseGeometry {
  const key = team + L, had = made.get(key);
  if (had) return had;
  const s = new Site(), t = team === 'blue' ? C(0.16, 0.28, 0.55) : C(0.6, 0.16, 0.13);
  SHELTERS.forEach((a, i) => shelter(s, a, ![1, 4, 6].includes(i), i % 2 === 1));
  for (const end of [-1, 1]) for (let k = 0; k < 4; k++) sunshade(s, 290, end * (612 + k * 24));
  tower(s, t);
  hangar(s, -760, true, t);
  hangar(s, -900, false, t);
  fuelFarm(s);
  blocks(s);
  radar(s);
  yard(s, L);
  // the team's roundel on the apron
  s.put(t, new THREE.CircleGeometry(20, 48).rotateX(-Math.PI / 2).translate(298, RUNWAY_Y + 0.01, 0));
  s.put(WHITE, new THREE.CircleGeometry(9, 40).rotateX(-Math.PI / 2).translate(298, RUNWAY_Y + 0.02, 0));
  // the distance boards beside the runway (their figures: airsigns.ts)
  for (let n = 1; n <= Math.floor(L / 304.8); n++)
    for (const sd of [-1, 1]) {
      const z = n * 304.8 - L / 2;
      s.fine(C(0.03, 0.03, 0.035), box(2.4, 1.9, 0.16, sd * 46, 0.4, z));
      for (const d of [-0.8, 0.8]) s.fine(STEEL, box(0.08, 0.45, 0.08, sd * 46 + d, 0, z));
    }
  const merge = (l: Geo[]): Geo => {
    const g = mergeGeometries(l)!;
    g.computeBoundingSphere();
    return g;
  };
  const b = { main: merge(s.main), detail: merge(s.detail), glass: merge(s.glass), lit: merge(s.lit) };
  made.set(key, b);
  return b;
}
