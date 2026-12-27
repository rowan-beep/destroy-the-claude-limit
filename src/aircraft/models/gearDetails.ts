// Small parts that landing gear legs have in common, drawn once: clamp bands, coil springs, data plates, hoses with their
// fittings, bolted flanges, cast wheel faces and brake housings. Every one returns plain geometry (position and normal) in the
// frame its points were given in; the caller picks the materials and hangs it on its leg.
import * as THREE from 'three';
import { P2, join, strip, lathe, rod, tube } from './kit';

type V3 = THREE.Vector3;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Turn a shape drawn round +y onto the line from a to b, its +z side toward `face`; its origin at a. */
function onLine(g: THREE.BufferGeometry, a: V3, b: V3, face: V3): THREE.BufferGeometry {
  const y = b.clone().sub(a).normalize(), z = face.clone().addScaledVector(y, -face.dot(y));
  if (z.lengthSq() < 1e-8) z.set(y.y, y.z, y.x).addScaledVector(y, -(y.y * y.x + y.z * y.y + y.x * y.z));
  z.normalize();
  return strip(g.applyMatrix4(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(a)));
}

/** A clamp band round a tube of radius `r` at `t` (0-1) of the way from a to b, `w` wide, its two ears and bolt on the side `face`. */
export function band(a: V3, b: V3, t: number, r: number, w: number, face: V3): THREE.BufferGeometry {
  const at = a.clone().lerp(b, t), y = b.clone().sub(a).normalize(), e = r + 0.0035;
  return join([
    rod(at.clone().addScaledVector(y, -w / 2), at.clone().addScaledVector(y, w / 2), e, e, 28),
    onLine(new THREE.BoxGeometry(0.007, w, 0.02).translate(-0.007, 0, r + 0.01), at, b, face),
    onLine(new THREE.BoxGeometry(0.007, w, 0.02).translate(0.007, 0, r + 0.01), at, b, face),
    onLine(new THREE.CylinderGeometry(0.0038, 0.0038, 0.032, 6).rotateZ(Math.PI / 2).translate(0, 0, r + 0.013), at, b, face),
  ].map((g) => strip(g)));
}

/** A coil spring from a to b: `R` its radius, `q` its wire's. */
export function coil(a: V3, b: V3, R: number, q: number, turns: number, per = 9): THREE.BufferGeometry {
  const len = a.distanceTo(b), n = Math.round(turns * per);
  return onLine(tube(Array.from({ length: n + 1 }, (_, i) => V(Math.cos((i / per) * Math.PI * 2) * R, (i / n) * len, Math.sin((i / per) * Math.PI * 2) * R)), q, 5, n), a, b, V(0.31, 0.2, 0.93));
}

/** A data plate laid round a cylinder of radius `r` between a and b: its black sheet, and the white lines printed on it. */
export function plate(a: V3, b: V3, r: number, wide: number, face: V3, lines = 6): { sheet: THREE.BufferGeometry; print: THREE.BufferGeometry } {
  const len = a.distanceTo(b);
  const patch = (rr: number, a0: number, a1: number, y0: number, y1: number, n: number) => {
    const pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= n; i++) { const t = a0 + ((a1 - a0) * i) / n; for (const y of [y0, y1]) pos.push(Math.sin(t) * rr, y, Math.cos(t) * rr); }
    for (let i = 0; i < n; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 2, k + 3, k + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return strip(g);
  };
  const w = wide / 2;
  return {
    sheet: onLine(patch(r + 0.0012, -w, w, 0, len, 8), a, b, face),
    // (lines of uneven length, like print too small to read)
    print: onLine(join(Array.from({ length: lines }, (_, i) => { const y = len * (0.1 + (0.82 * i) / lines), k = ((i * 7) % 5) / 5; return patch(r + 0.0018, -w * 0.82, w * (0.05 + 0.75 * k), y, y + (len / lines) * 0.26, 4); })), a, b, face),
  };
}

/** A hose of radius `q` through the points, and the metal fittings swaged on its two ends (a ferrule and a nut each). */
export function hose(points: V3[], q: number, seg = 26): { hose: THREE.BufferGeometry; ends: THREE.BufferGeometry } {
  const curve = new THREE.CatmullRomCurve3(points), len = curve.getLength(), k = Math.min(0.2, (q * 3.6) / len);
  const end = (t0: number, t1: number) => { const a = curve.getPointAt(t0), b = curve.getPointAt(t1), m = a.clone().lerp(b, 0.42); return [rod(a, m, q * 1.7, q * 1.7, 6), rod(m, b, q * 1.32, q * 1.32, 8)]; };
  return { hose: tube(points, q, 6, seg), ends: join([...end(0, k), ...end(1, 1 - k)].map((g) => strip(g))) };
}

/** A flange round the line from a to b at a: a ring as thick as `h` with `n` bolt heads on its face (looking from b to a). */
export function flange(a: V3, b: V3, r: number, h: number, n: number, q = 0.0055): { ring: THREE.BufferGeometry; heads: THREE.BufferGeometry } {
  const y = b.clone().sub(a).normalize(), e = a.clone().addScaledVector(y, h);
  return { ring: rod(a, e, r, r, 30), heads: onLine(join(Array.from({ length: n }, (_, i) => { const t = ((i + 0.5) / n) * Math.PI * 2; return strip(new THREE.CylinderGeometry(q, q, 0.007, 6).translate(Math.cos(t) * (r - q * 1.5), -0.003, Math.sin(t) * (r - q * 1.5))); })), a, b, V(0, 0, 1)) };
}

export interface CastWheel {
  /** the rim's radius, half the wheel's width, the side its face looks to along x (1 or -1) */
  R: number;
  hw: number;
  s: number;
  /** the holes: how many, their middle's radius and their half sizes across and out (fractions of R); 0 round .. 1 egg-shaped, their point inward */
  holes: number;
  at: number;
  size: P2;
  egg?: number;
  /** how far out the plate stands (fraction of hw), and how deep the dish between it and the rim is */
  face?: number;
  /** tie bolts: how many, on which radius (fraction of R) */
  bolts?: number;
  boltAt?: number;
  /** the plate's outer edge (fraction of R): beyond it the dished rim begins */
  edge?: number;
  /** the rim apart from the plate, for a wheel whose two are not of one colour */
  split?: boolean;
}

/** A cast wheel's outside: the plate with its holes, their edges rounded over, the stepped rim round it, bolts and a dark well behind. */
export function castWheel(o: CastWheel): { cast: THREE.BufferGeometry; rim: THREE.BufferGeometry | null; bolts: THREE.BufferGeometry; well: THREE.BufferGeometry; face: number } {
  const { R, hw, s } = o, f = hw * (o.face ?? 0.6), edge = R * (o.edge ?? 0.78), egg = o.egg ?? 0;
  const out = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2));
  const hole = (k: number, grow: number): THREE.Vector2[] => {
    const a = ((k + 0.5) / o.holes) * Math.PI * 2 + Math.PI / 2, [u, v] = [o.size[0] * R + grow, o.size[1] * R + grow];
    return Array.from({ length: 24 }, (_, i) => {
      const t = (i / 24) * Math.PI * 2, y = Math.sin(t) * v, x = Math.cos(t) * u * (1 + egg * 0.45 * Math.sin(t)), r = o.at * R + y;
      return new THREE.Vector2(Math.cos(a) * r - Math.sin(a) * x, Math.sin(a) * r + Math.cos(a) * x);
    });
  };
  const disc = (r: number, grow: number) => { const c = new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false); for (let k = 0; k < o.holes; k++) c.holes.push(new THREE.Path(hole(k, grow).reverse())); return c; };
  // the plate's face, and the chamfered wall of every hole going in from it
  const cast = [strip(new THREE.ShapeGeometry(disc(edge, 0.004), 40).translate(0, 0, f))];
  const pos: number[] = [];
  for (let k = 0; k < o.holes; k++) {
    const rings: [THREE.Vector2[], number][] = [[hole(k, 0.004), f], [hole(k, 0.0008), f - 0.003], [hole(k, 0), f - 0.02]];
    for (let h = 0; h < 2; h++) for (let i = 0; i < 24; i++) {
      const j = (i + 1) % 24, [p, z0] = rings[h], [q, z1] = rings[h + 1], c = [[p[i], z0], [p[j], z0], [q[j], z1], [q[i], z1]] as [THREE.Vector2, number][];
      for (const e of [0, 2, 1, 0, 3, 2]) pos.push(c[e][0].x, c[e][0].y, c[e][1]);
    }
  }
  const walls = new THREE.BufferGeometry();
  walls.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  walls.computeVertexNormals();
  cast.push(strip(walls));
  // the rim: a step up from the plate, a dish, two beads and the lip over the tyre's edge
  const step: P2[] = [[edge, f], [edge + R * 0.012, f + hw * 0.07], [edge + R * 0.05, f + hw * 0.09], [R * 0.9, hw * 0.74], [R * 0.925, hw * 0.8], [R * 0.955, hw * 0.93], [R * 0.985, hw * 0.98], [R * 1.012, hw * 0.93], [R * 1.012, hw * 0.7]];
  const rim = o.split ? [] : cast;
  rim.push(strip(lathe(step.reverse(), 52)), strip(lathe([[R * 0.86, -hw * 0.3], [R * 0.9, -hw * 0.8], [R * 1.0, -hw * 0.84], [R * 1.0, hw * 0.7]], 40)));
  const heads: THREE.BufferGeometry[] = [];
  for (let k = 0; k < (o.bolts ?? 0); k++) {
    const a = ((k + 0.25) / o.bolts!) * Math.PI * 2, r = (o.boltAt ?? 0.72) * R, x = Math.cos(a) * r, y = Math.sin(a) * r;
    heads.push(rod(V(x, y, f), V(x, y, f + 0.004), R * 0.034, R * 0.034, 12), rod(V(x, y, f + 0.004), V(x, y, f + 0.012), R * 0.024, R * 0.024, 6));
  }
  if (!heads.length) heads.push(rod(V(0, 0, f - 0.004), V(0, 0, f - 0.002), 0.004, 0.004, 6));
  return { cast: out(join(cast)), rim: o.split ? out(join(rim)) : null, bolts: out(join(heads.map((g) => strip(g)))), well: out(new THREE.CircleGeometry(R * 0.9, 36).translate(0, 0, f - 0.021)), face: f };
}

export interface Brake {
  /** the wheel's middle, and the way from it to the leg (one unit along the axle) */
  c: V3;
  to: V3;
  /** along the axle toward the leg: where the housing's plate stands, how far its pistons reach out of it */
  x: number;
  reach: number;
  /** the pistons: their angles (degrees, 0 behind the axle, 90 above it), their circle's radius, their own */
  pistons: number[];
  r: number;
  q: number;
  /** the discs' radius */
  disc: number;
  /** which way 90 degrees is, for an axle that does not lie across the jet */
  up?: V3;
}

/** A brake seen from the leg's side: the stack of discs with its drive keys, a cast carrier with an arm to every piston, their caps, bleed screws, and the pipe that joins them. */
export function brake(o: Brake): { cast: THREE.BufferGeometry; caps: THREE.BufferGeometry; discs: THREE.BufferGeometry; pipe: THREE.BufferGeometry } {
  const up = o.up ? o.up.clone().addScaledVector(o.to, -o.up.dot(o.to)).normalize() : V(0, 1, 0), back = o.up ? up.clone().cross(o.to).normalize() : V(0, 0, 1);
  const at = (x: number, r: number, deg: number) => { const a = (deg * Math.PI) / 180; return o.c.clone().addScaledVector(o.to, x).addScaledVector(back, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r); };
  const cyl = (x0: number, x1: number, r: number, deg: number, q0: number, q1: number, seg = 18) => rod(at(x0, r, deg), at(x1, r, deg), q0, q1, seg);
  const { x, reach, r, q } = o, cast: THREE.BufferGeometry[] = [], caps: THREE.BufferGeometry[] = [], pipe: THREE.BufferGeometry[] = [];
  const discs = [cyl(x - 0.075, x - 0.05, 0, 0, o.disc, o.disc, 40), cyl(x - 0.044, x - 0.03, 0, 0, o.disc * 0.985, o.disc * 0.985, 40), cyl(x - 0.024, x - 0.012, 0, 0, o.disc * 0.97, o.disc * 0.97, 40)];
  for (let k = 0; k < 9; k++) discs.push(cyl(x - 0.076, x - 0.01, o.disc * 0.985, k * 40 + 11, 0.011, 0.011, 6));
  // the carrier: a hub with a scalloped plate, and a tapered arm to each piston
  cast.push(cyl(x - 0.014, x, 0, 0, r * 0.94, r * 0.9, 36), cyl(x, x + reach * 0.45, 0, 0, r * 0.5, r * 0.44, 28));
  for (const d of o.pistons) {
    cast.push(rod(at(x + reach * 0.2, r * 0.42, d), at(x + reach * 0.28, r * 0.86, d), q * 0.62, q * 0.7, 12));
    cast.push(cyl(x - 0.012, x + reach * 0.7, r, d, q * 1.08, q, 22));
    caps.push(cyl(x + reach * 0.7, x + reach * 0.86, r, d, q * 0.9, q * 0.86, 22), cyl(x + reach * 0.86, x + reach, r, d, q * 0.52, q * 0.46, 6));
    // (the bleed screw beside each)
    caps.push(rod(at(x + reach * 0.5, r + q * 0.9, d + 6), at(x + reach * 0.5, r + q * 1.5, d + 6), 0.0045, 0.0035, 6));
  }
  const s = [...o.pistons].sort((a, b) => a - b);
  for (let i = 0; i + 1 < s.length; i++) {
    const [a, b] = [s[i], s[i + 1]];
    pipe.push(tube(Array.from({ length: 6 }, (_, k) => at(x + reach * (0.62 + 0.22 * Math.sin((k / 5) * Math.PI)), r + q * (0.55 + 0.25 * Math.sin((k / 5) * Math.PI)), a + ((b - a) * k) / 5)), 0.0052, 6, 16));
  }
  const j = (g: THREE.BufferGeometry[]) => join(g.map((k) => strip(k)));
  return { cast: j(cast), caps: j(caps), discs: j(discs), pipe: j(pipe.length ? pipe : [rod(at(x, 0, 0), at(x + 0.001, 0, 0), 0.004, 0.004, 6)]) };
}
