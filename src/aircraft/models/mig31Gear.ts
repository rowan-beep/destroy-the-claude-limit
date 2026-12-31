// The MiG-31's landing gear: openings cut in the skin, the doors made of the very skin that was cut out, the wells behind them, two main legs
// with their wheels one behind the other and side by side at once (the front one inboard), and a nose leg with twin wheels under one big mudguard.
//
// Read off photographs on Wikimedia Commons through cameras fitted to our own body (numbers only):
// - "Mikoyan-Gurevich MiG-31BM 'RF-92369 - 86 blue' (36316541623).jpg" (from the side): the big door on the box's flank and its sharp front corner, the
//   leg's lean, the wheels' middles, the nose leg with its links ahead, the mudguard, the plate with the lamps' yellow cans behind it.
// - "Merlion86 IMG 0210 (5738825389).jpg" (from below, gear out): the doors' edges on the belly.
// - photographs of jets standing at the MAKS shows: how the front cover hangs on its two arms (it is the air brake as well), the bogie with its rocker.
// The doors wrap round the box's lower corner, so they are cut out of the skin laid out flat (Wrap), not along an outline seen from below.
// GUESS: how the wheels lie in their wells, which is the one way that agrees with the doors: the bogie stays level while the leg swings forward, the front
// wheel ends up over the front cover and the rear one over the flank's door. Also the shocks' travel, the braces, what is on the wells' walls.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, join, strip, lathe, rod, tube, roundBox } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { press, cut as slice, below, Bay, trough, bulkhead, bare, tint, type Face, type Plane, type Tint } from './f16Gear';
import { limb, inPlan } from './fa18Gear';
import { dish, grow, round } from './f35aGear';
import { cut, hull } from './gripenGear';
import { band, brake, castWheel, flange, hose as pipework, plate } from './gearDetails';
import { ductFloor, ductWall, outline } from './mig31Shape';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180, mix = (a: number, b: number, t: number) => a + (b - a) * t, range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** the main leg (right side), standing: its pin, its foot, the pin the bogie turns on, the wheels' middles; the wheels' common middle folded, how the bogie lies then (deg: turned, tilted), how far the leg's hinge line is turned from the shortest way there (deg: only so do the wheels clear the well's edges and its doors on the way), when in the swing the bogie starts to turn */
export const MAIN = { pin: [1.2, -0.28, 1.93], foot: [1.62, -1.84, 2.02], eye: [1.82, -1.93, 1.98], front: [1.65, -1.975, 1.28], rear: [1.99, -1.975, 2.42], home: [1.304, -0.3465, -0.09], yaw: 4.42, roll: 1.5, lean: 25.6, late: 0.44, stroke: 0.26 } as const;
/** the nose leg: its pin, ahead of the leg's own line, the axle behind it, the axle folded */
export const NOSE = { pin: [0, -0.58, -5.42], line: -5.24, axle: [0, -2.13, -5.1], home: [0, -0.37, -3.865], stroke: 0.045 } as const;
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
export const WHEELS = { main: { r: 0.475, w: 0.28 }, nose: { r: 0.32, w: 0.18, x: 0.147 } } as const;
/** the front cover's pin, and how far it opens for the wheels and as an air brake (deg) */
export const COVER = { y: -0.72, z: -1.6, open: 55, brake: 44 } as const;

// ---------------------------------------------------------------------------
// the skin laid out flat
// ---------------------------------------------------------------------------

/** z between two of the rows kept (m) */
const ROW = 0.02, STEP = 0.01;
/** The lower skin of the body unrolled: s is how far round the body a point is from `x0` on the belly, z how far along. With x0 = 0 it covers both sides (s < 0 on the left), else the side `m`. */
export class Wrap {
  private rows = new Map<number, Float64Array>();
  constructor(readonly x0: number, readonly s0: number, readonly s1: number, readonly m: 1 | -1 = 1) {}
  private row(j: number): Float64Array {
    let o = this.rows.get(j);
    if (o) return o;
    const r = outline(j * ROW), len = [0];
    for (let i = 1; i < r.length && len[i - 1] < 4; i++) len.push(len[i - 1] + Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]));
    let k = 0;
    while (this.x0 && r[k + 1][0] < this.x0) k++;
    const from = this.x0 ? len[k] + ((this.x0 - r[k][0]) / (r[k + 1][0] - r[k][0])) * (len[k + 1] - len[k]) : 0, n = Math.round((this.s1 - this.s0) / STEP) + 1;
    o = new Float64Array(n * 2);
    let i = 0;
    for (let q = 0; q < n; q++) {
      const s = from + this.s0 + q * STEP;
      while (i < len.length - 2 && len[i + 1] < s) i++;
      const t = Math.min(1, (s - len[i]) / (len[i + 1] - len[i] || 1));
      o[q * 2] = mix(r[i][0], r[i + 1][0], t);
      o[q * 2 + 1] = mix(r[i][1], r[i + 1][1], t);
    }
    this.rows.set(j, o);
    return o;
  }
  /** x, y of the skin at s, z (the right side's) */
  xy(s: number, z: number): P2 {
    const j = Math.floor(z / ROW + 1e-9), t = z / ROW - j, a = this.row(j), b = this.row(j + 1), u = Math.min(a.length / 2 - 1.0001, Math.max(0, (s - this.s0) / STEP)), i = Math.floor(u), w = u - i, at = (k: number) => mix(mix(a[i * 2 + k], a[i * 2 + 2 + k], w), mix(b[i * 2 + k], b[i * 2 + 2 + k], w), t);
    return [at(0), at(1)];
  }
  /** the skin at s, z in the body's frame, and the way in from it */
  at(s: number, z: number): { p: THREE.Vector3; n: THREE.Vector3 } {
    let m: number = this.m;
    if (!this.x0 && s < 0) { m = -1; s = -s; }
    const e = 0.02, [x, y] = this.xy(s, z), a = this.xy(Math.max(this.s0, s - e), z), b = this.xy(s + e, z), c = this.xy(s, z - e), d = this.xy(s, z + e), ds = [b[0] - a[0], b[1] - a[1]], dz = [d[0] - c[0], d[1] - c[1]];
    return { p: V(m * x, y, z), n: V(-ds[1] * m, ds[0], (ds[1] * dz[0] - ds[0] * dz[1]) / (2 * e)).normalize() };
  }
  /** a point's s, and how far off the skin it is */
  find(x: number, y: number, z: number): [number, number] {
    const X = this.x0 ? x * this.m : Math.abs(x), n = Math.round((this.s1 - this.s0) / STEP), j = Math.floor(z / ROW + 1e-9), t = z / ROW - j, a = this.row(j), b = this.row(j + 1), P = (i: number): P2 => [mix(a[i * 2], b[i * 2], t), mix(a[i * 2 + 1], b[i * 2 + 1], t)];
    let k = 0, best = 1e9;
    for (let i = 0; i <= n; i += 4) { const [u, v] = P(i), d = (u - X) ** 2 + (v - y) ** 2; if (d < best) { best = d; k = i; } }
    let s = 0;
    best = 1e9;
    for (let i = Math.max(0, k - 5); i < Math.min(n, k + 5); i++) {
      const p = P(i), q = P(i + 1), dx = q[0] - p[0], dy = q[1] - p[1], w = Math.min(1, Math.max(0, ((X - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(p[0] + dx * w - X, p[1] + dy * w - y);
      if (d < best) { best = d; s = this.s0 + (i + w) * STEP; }
    }
    return [!this.x0 && x < 0 ? -s : s, best];
  }
  /** s of the place x out on the belly, or at height y on the side */
  on(x: number | null, y: number | null, z: number): number {
    for (let s = this.s0 + STEP; s < this.s1; s += STEP / 2) { const p = this.xy(s, z); if (x !== null ? p[0] >= x : p[1] >= y! && p[0] > 1.4) return s; }
    return this.s1;
  }
}

/** The painted skin around some doors, laid out flat, ready to be cut; what is left of it goes back on the jet. */
class Cloth {
  private parts: THREE.BufferGeometry[] = [];
  constructor(private v: AirframeVisual, private paint: THREE.Material, readonly wrap: Wrap, box: { s: P2; z: P2 }, inside: P2[] = []) {
    const [sa, sb] = box.s, [za, zb] = box.z, two = !wrap.x0, within = inPlan(inside);
    for (const o of v.body.children) {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || mesh.material !== paint) continue;
      const g = mesh.geometry, p = g.attributes.position as THREE.BufferAttribute, ix = g.index, n = ix ? ix.count : p.count, keep: number[] = [], mine: number[] = [], flat = new Map<number, [number, number]>();
      const lay = (i: number) => { let q = flat.get(i); if (!q) flat.set(i, (q = wrap.find(p.getX(i), p.getY(i), p.getZ(i)))); return q; };
      for (let i = 0; i < n; i += 3) {
        const t = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k)), zs = t.map((q) => p.getZ(q)), near = Math.max(...zs) > za && Math.min(...zs) < zb && t.every((q) => p.getY(q) < -0.1 && (two ? Math.abs(p.getX(q)) < 0.9 : p.getX(q) * wrap.m > 0.7));
        const f = near ? t.map(lay) : null;
        if (f && f.every((q) => q[1] < 0.007) && Math.max(...f.map((q) => q[0])) > sa && Math.min(...f.map((q) => q[0])) < sb) mine.push(...t);
        // (what starts just inside the skin, like the keel's front end, would hang in the opening)
        else if (!(f && inside.length && f.every((q) => q[1] < 0.03) && within(V((f[0][0] + f[1][0] + f[2][0]) / 3, 0, (zs[0] + zs[1] + zs[2]) / 3)))) keep.push(...t);
      }
      if (!mine.length) continue;
      const c = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'skin']) { const a = g.attributes[name] as THREE.BufferAttribute, w = new Float32Array(mine.length * 3); mine.forEach((q, j) => { for (let e = 0; e < 3; e++) w[j * 3 + e] = a.getComponent(q, e); }); c.setAttribute(name === 'position' ? 'real' : name, new THREE.BufferAttribute(w, 3)); }
      const w = new Float32Array(mine.length * 3);
      mine.forEach((q, j) => { w[j * 3] = lay(q)[0]; w[j * 3 + 2] = p.getZ(q); });
      c.setAttribute('position', new THREE.BufferAttribute(w, 3));
      c.setIndex(mine.map((_, j) => j));
      g.setIndex(keep);
      this.parts.push(c);
    }
  }
  /** back into the body's frame */
  private static real(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
    const names = ['real', 'normal', 'skin'], out: Record<string, number[]> = { real: [], normal: [], skin: [] };
    for (const g of gs) {
      const p = g.attributes.real as THREE.BufferAttribute, ix = g.index, n = ix ? ix.count : p.count;
      for (let i = 0; i < n; i += 3) {
        const t = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k)), [a, b, c] = t.map((q) => V(p.getX(q), p.getY(q), p.getZ(q)));
        // (a cut along the edge of an earlier one leaves pieces without any area)
        if (b.sub(a).cross(c.sub(a)).lengthSq() < 1e-14) continue;
        for (const name of names) { const q = g.attributes[name] as THREE.BufferAttribute; for (const k of t) out[name].push(q.getX(k), q.getY(k), q.getZ(k)); }
      }
    }
    const o = new THREE.BufferGeometry();
    for (const name of names) o.setAttribute(name === 'real' ? 'position' : name, new THREE.Float32BufferAttribute(out[name], 3));
    return o;
  }
  /** the piece inside an outline of [s, z] */
  take(plan: P2[]): THREE.BufferGeometry {
    const out: THREE.BufferGeometry[] = [];
    for (const t of THREE.ShapeUtils.triangulateShape(plan.map(([a, b]) => new THREE.Vector2(a, b)), [])) {
      const sides: Plane[] = t.map((i, k) => { const a = plan[i], b = plan[t[(k + 1) % 3]], c = plan[t[(k + 2) % 3]], n = V(b[1] - a[1], 0, a[0] - b[0]).normalize(); if (n.x * (c[0] - a[0]) + n.z * (c[1] - a[1]) > 0) n.negate(); return below(n, n.x * a[0] + n.z * a[1]); });
      for (const g of this.parts) { const c = slice(g, sides); if (c) out.push(c); }
    }
    return Cloth.real(out);
  }
  done(): void {
    const m = new THREE.Mesh(Cloth.real(this.parts), this.paint);
    m.castShadow = m.receiveShadow = true;
    this.v.body.add(m);
  }
}

/** how far inside an outline a point is */
const depth = (plan: P2[], s: number, z: number): number => { let d = 9; plan.forEach((a, i) => { const b = plan[(i + 1) % plan.length], u = b[0] - a[0], w = b[1] - a[1], t = Math.min(1, Math.max(0, ((s - a[0]) * u + (z - a[1]) * w) / (u * u + w * w))); d = Math.min(d, Math.hypot(s - a[0] - u * t, z - a[1] - w * t)); }); return d; };
/** cut so fine that no edge is longer than `d`, each edge in the same way on both its sides */
function finely(g: THREE.BufferGeometry, d: number): THREE.BufferGeometry {
  const names = Object.keys(g.attributes), out: number[][] = [], todo: number[][][] = [], at = names.indexOf('position') * 3;
  const get = (i: number) => names.flatMap((n) => { const a = g.attributes[n] as THREE.BufferAttribute; return [a.getX(i), a.getY(i), a.getZ(i)]; });
  for (let i = 0; i < g.attributes.position.count; i += 3) todo.push([get(i), get(i + 1), get(i + 2)]);
  while (todo.length) {
    const t = todo.pop()!, l = [0, 1, 2].map((k) => { const a = t[k], b = t[(k + 1) % 3]; return Math.hypot(a[at] - b[at], a[at + 1] - b[at + 1], a[at + 2] - b[at + 2]); }), k = l.indexOf(Math.max(...l));
    if (l[k] <= d) { out.push(...t); continue; }
    const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], m = a.map((q, i) => (q + b[i]) / 2);
    todo.push([a, m, c], [m, b, c]);
  }
  const o = new THREE.BufferGeometry();
  names.forEach((n, j) => o.setAttribute(n, new THREE.Float32BufferAttribute(out.flatMap((q) => q.slice(j * 3, j * 3 + 3)), 3)));
  return o;
}

type Hung = { leg: GearLeg; skin: THREE.Mesh; face: Face; hinge: THREE.Vector3; plan: P2[] };
const T = 0.012;
/** a band along an outline of the skin, from h0 to h1 inside it, in the frame `off` stands in the body's */
function edging(w: Wrap, plan: P2[], bands: [number, number, number][], off = V(0, 0, 0), lift: (s: number, z: number) => number = () => 0): THREE.BufferGeometry {
  const line = plan.flatMap((a, i) => { const b = plan[(i + 1) % plan.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.03)); return range(n, (k): P2 => [mix(a[0], b[0], k / n), mix(a[1], b[1], k / n)]); }), at = line.map(([s, z]) => { const q = w.at(s, z); q.p.sub(off).addScaledVector(q.n, -lift(s, z)); return q; });
  const pos: number[] = [], col: number[] = [];
  at.forEach((a, i) => {
    const b = at[(i + 1) % at.length];
    for (const [h0, h1, c] of bands) {
      const [p, q, r, t] = [a.p.clone().addScaledVector(a.n, h0), b.p.clone().addScaledVector(b.n, h0), b.p.clone().addScaledVector(b.n, h1), a.p.clone().addScaledVector(a.n, h1)];
      for (const k of [p, q, r, p, r, t]) { pos.push(k.x, k.y, k.z); col.push(c, c, c); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const o = strip(g);
  o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return o;
}

/** How a main leg folds (the side m), in the frame of its pin: where the bogie's pin has to come for the wheels to lie at home gives the shock's draw and the angle. */
export function fold(m: number) {
  const L = (p: readonly number[]) => V(m * (p[0] - MAIN.pin[0]), p[1] - MAIN.pin[1], p[2] - MAIN.pin[2]), turned = (x: number, y: number, z: number, deg: number) => new THREE.Quaternion().setFromAxisAngle(V(x, y, z), deg * D2R);
  const dir = L(MAIN.foot).normalize(), eye = L(MAIN.eye), mid = L(MAIN.front).add(L(MAIN.rear)).multiplyScalar(0.5), lie = turned(0, 1, 0, -m * MAIN.yaw).multiply(turned(0, 0, 1, -m * MAIN.roll)), end = L(MAIN.home).sub(mid.sub(eye).applyQuaternion(lie));
  const b = eye.dot(dir), draw = -b + Math.sqrt(b * b - eye.lengthSq() + end.lengthSq()), from = eye.clone().addScaledVector(dir, draw), axis = from.clone().cross(end).normalize().multiplyScalar(Math.cos(MAIN.lean * D2R)).addScaledVector(from.clone().add(end).normalize(), m * Math.sin(MAIN.lean * D2R)).normalize();
  const flat = (p: THREE.Vector3) => p.clone().addScaledVector(axis, -p.dot(axis)), angle = flat(from).angleTo(flat(end)), turn = new THREE.Quaternion().setFromAxisAngle(axis, angle).invert().multiply(lie);
  if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
  return { dir, eye, draw, axis, angle, turn };
}

/** The outlines of the main well's three doors and of the opening they leave, [s, z] on the skin laid out flat. */
export function mainPlans(w: Wrap) {
  const B = (x: number, z: number): P2 => [w.on(x, null, z), z], F = (y: number, z: number): P2 => [w.on(null, y, z), z];
  // the outlines on the flattened skin: B(x, z) on the belly, F(y, z) round the corner and on the flank
  // (off "RF-92369": the flank's door open by 60 degrees, turned back about its hinge. Its front edge runs slanting down to one point, which is also the corner of the
  // skin ahead; from there its lower edge follows the front cover and turns round that one's free end, which is rounded off like a paddle's)
  const nose: P2 = F(-0.757, -0.85), slant: P2[] = [F(-0.375, -0.52), F(-0.425, -0.572), F(-0.48, -0.622), F(-0.54, -0.67), F(-0.6, -0.716), F(-0.66, -0.76), F(-0.71, -0.802)], inner = 1.01;
  const paddle: P2[] = [F(-0.757, -0.7), F(-0.76, -0.57), F(-0.768, -0.5), F(-0.784, -0.44), F(-0.806, -0.386), B(1.51, -0.335), B(1.47, -0.296), B(1.425, -0.272), B(1.37, -0.262), B(1.24, -0.27), B(1.1, -0.285), B(inner, -0.292)];
  // (the two arms' covers are tongues at its front)
  const TONGUE: P2[] = [[1.09, 1.15], [1.36, 1.42]], cover: P2[] = [F(-0.76, -1.36), F(-0.76, -1), nose, ...paddle, B(inner, -1.42), ...TONGUE.flatMap(([a, b]): P2[] => [B(a, -1.42), B(a, -1.625), B(b, -1.625), B(b, -1.42)]), B(1.5, -1.42)];
  const top = (z: number): P2 => F(-0.33, z), rear: P2[] = [F(-0.6, 1.0), F(-0.76, 1.08), B(1.5, 1.115)];
  const side: P2[] = [top(-0.45), ...slant, nose, ...paddle, B(inner, 0.02), B(1.035, 0.1), B(1.035, 1.12), ...[...rear].reverse(), top(0.95), top(0.5), top(0)];
  const hang = B(1.55, 1.6)[0], legDoor: P2[] = [B(0.98, 1.12), B(1.5, 1.115), F(-0.8, 1.095), F(-0.8, 2.18), B(1.4, 2.2), B(0.98, 2.2)];
  const plan = cover.filter((p, i) => !i || Math.hypot(p[0] - cover[i - 1][0], p[1] - cover[i - 1][1]) > 1e-6);
  const mouth: P2[] = [plan[0], plan[1], nose, ...[...slant].reverse(), top(-0.45), top(0), top(0.5), top(0.95), F(-0.6, 1.0), F(-0.76, 1.08), F(-0.8, 1.095), F(-0.8, 2.18), B(1.4, 2.2), B(0.98, 2.2), B(0.98, 1.12), B(1.035, 1.12), B(1.035, 0.1), B(inner, 0.02), B(inner, -1.42), B(1.5, -1.42)];
  return { plan, side, legDoor, mouth, top, inner, hang, TONGUE, B };
}

/** Doors, wells and legs, over what buildGearSet made. */
export function buildGearMig31(v: AirframeVisual, paint: THREE.Material): void {
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const cast = std(0x8b938e, 0.5, 0.12), rib = std(0x969d97, 0.62, 0.05, { vertexColors: true, side: THREE.DoubleSide }), wellMat = std(0x838c84, 0.78, 0.04, { vertexColors: true, side: THREE.DoubleSide });
  const chrome = std(0xe4e7e9, 0.14, 0.95), steel = std(0x7c8182, 0.45, 0.5), dark = std(0x26292b, 0.6, 0.3), rubber = std(0x141516, 0.7, 0.1), pale = std(0xd4d5d1, 0.5, 0.05), olive = std(0xa59a35, 0.5, 0.1), dish0 = std(0x8f918a, 0.24, 0.72), guard = std(0x98a0a3, 0.55, 0.08, { side: THREE.DoubleSide });
  const put = (to: THREE.Object3D, gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
    return o;
  };
  /** Hangs a door cut along `plan` ([s, z]) out of the cloth. `lift`: how far it stands proud of the skin there. */
  const make = (c: Cloth, plan: P2[], hinge: THREE.Vector3, axis: THREE.Vector3, open: number, panel: P2[], dishes: P2[][], more: Partial<GearLeg> = {}, lift?: (s: number, z: number) => number, cells: P2 = [0.09, 0.035]): Hung => {
    const w = c.wrap, pivot = new THREE.Group(), up = lift ?? (() => 0);
    let piece = c.take(plan);
    pivot.position.copy(hinge);
    pivot.name = 'gear-door';
    v.body.add(pivot);
    if (lift) {
      piece = finely(piece, 0.05);
      const p = piece.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const [s] = w.find(p.getX(i), p.getY(i), p.getZ(i)), n = w.at(s, p.getZ(i)).n, h = lift(s, p.getZ(i)); p.setXYZ(i, p.getX(i) - n.x * h, p.getY(i) - n.y * h, p.getZ(i) - n.z * h); }
      const q = piece.attributes.normal as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const [s] = w.find(p.getX(i), p.getY(i), p.getZ(i)), z = p.getZ(i), e = 0.012, P = (a: number, b: number) => { const k = w.at(a, b); return k.p.addScaledVector(k.n, -up(a, b)); }, m = P(s + e, z).sub(P(s - e, z)).cross(P(s, z + e).sub(P(s, z - e))).normalize();
        if (m.y > 0) m.negate();
        q.setXYZ(i, m.x, m.y, m.z);
      }
    }
    // (thin: a tyre stands close over it)
    const face: Face = (z, s) => { const q = w.at(s, z); return { p: q.p.addScaledVector(q.n, -up(s, z) - 0.006).sub(hinge), n: q.n }; }, zs = (p: P2[]): P2[] => p.map(([s, z]): P2 => [z, s]);
    const lining = new THREE.Mesh(join([edging(w, plan, [[0, T * 0.45, 0.07], [T * 0.45, T, 0.95]], hinge, up), tint(press(face, zs(plan), [], 0.0015, 0, undefined, cells), 0.9), tint(press(face, zs(panel), dishes.map(zs), 0.014, 0, undefined, cells), 1), ...dishes.flatMap((d) => dish(face, zs(d)))]), rib);
    lining.receiveShadow = true;
    pivot.add(lining);
    const skin = new THREE.Mesh(piece.translate(-hinge.x, -hinge.y, -hinge.z), paint);
    skin.castShadow = skin.receiveShadow = true;
    skin.userData.skin = true;
    pivot.add(skin);
    const leg: GearLeg = { pivot, axis: axis.clone().normalize(), retractDeg: -open, hideWhenUp: [], door: true, flush: true, ...more };
    v.gear.push(leg);
    return { leg, skin, face, hinge, plan };
  };
  /** a jack from the well (P, body frame) to Q on a door (the door's frame, shut) */
  const link = (d: Hung, P: THREE.Vector3, Q: THREE.Vector3, r: number, mat: THREE.Material = dark) => {
    const prof: P2[] = [[0, 0], [r * 0.55, 0], [r * 0.55, 0.42], [r * 1.05, 0.43], [r * 1.12, 0.46], [r, 0.47], [r, 0.93], [r * 0.6, 0.95], [r * 0.6, 1], [0, 1]], o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), mat);
    o.castShadow = true;
    o.userData.rodAt = Q.toArray();
    o.userData.rodTo = P.toArray();
    d.leg.pivot.add(o);
    d.leg.hideWhenUp.push(o);
    doorRod(o, d.leg.pivot, v.gear);
  };
  /** a lug on a door's inner face at z, s, its pin `h` up along `dir` */
  const lug = (d: Hung, z: number, s: number, h: number, dir: THREE.Vector3, q = 0.022): THREE.Vector3 => {
    const f = d.face(z, s), p = f.p.clone().addScaledVector(f.n, h), e = (k: number) => dir.clone().multiplyScalar(k);
    put(d.leg.pivot, [...[-0.02, 0.02].map((k) => limb([f.p.clone().addScaledVector(f.n, 0.012).add(e(k)), p.clone().add(e(k))], [q * 1.25, q * 0.7], 10)), rod(p.clone().add(e(-0.032)), p.clone().add(e(0.032)), q * 0.46, q * 0.46, 10)], cast);
    return p;
  };
  const inset = (plan: P2[], d: number) => grow(plan, -d), TEAL: Tint = [0.3, 0.46, 0.47], GOLD: Tint = [0.6, 0.46, 0.16];

  // ---------------------------------------------------------------------------
  // the main wells
  // ---------------------------------------------------------------------------
  for (const m of [1, -1] as const) {
    const w = new Wrap(1, -0.2, 1.5, m), F = (y: number, z: number): P2 => [w.on(null, y, z), z], X = (x: number) => m * x;
    const { plan, side, legDoor, mouth, top, inner, hang, TONGUE, B } = mainPlans(w);
    const cloth = new Cloth(v, paint, w, { s: [-0.12, 1.25], z: [-1.75, 2.35] });

    // --- the front cover, which is the air brake as well: it stands a little proud, hangs on two arms from a pin well ahead of its edge
    const body: P2[] = plan.filter(([, z]) => z > -1.5), pinAt = V(X(1.26), COVER.y, COVER.z);
    const bulge = (s: number, z: number) => { if (z < -1.42) return 0; const k = Math.min(1, depth(body, s, z) / 0.2), q = 1 - (1 - k) ** 2; return 0.045 * q * q * (3 - 2 * q); };
    const S = (x: number, z: number) => w.on(x, null, z), cell = (z0: number, z1: number, x0: number, x1: number) => round([[S(x0, z0), z0], [S(x1, z0), z0], [S(x1, z1), z1], [S(x0, z1), z1]], 0.05);
    const one = make(cloth, plan, pinAt, V(1, 0, 0), COVER.open, inset(body, 0.03), [cell(-1.34, -1.12, 1.07, 1.47), cell(-1.06, -0.78, 1.07, 1.47), cell(-0.7, -0.4, 1.07, 1.42)], { brake: COVER.brake }, bulge);
    for (const [a, b] of TONGUE) {
      const x = (a + b) / 2, at = (z: number, up: number) => { const f = one.face(z, S(x, z)); return f.p.addScaledVector(f.n, up); }, o = V(X(x) - pinAt.x, 0, 0);
      put(one.leg.pivot, [limb([o, at(-1.5, 0.05), at(-1.4, 0.04), at(-1.22, 0.038), at(-1.0, 0.033)], [0.026, 0.026, 0.024, 0.02, 0.012], 14), rod(o.clone().add(V(-0.034, 0, 0)), o.clone().add(V(0.034, 0, 0)), 0.03, 0.03, 18)], cast);
    }
    { const q = lug(one, -0.93, S(1.27, -0.93), 0.045, V(1, 0, 0), 0.022); link(one, V(X(1.27), -0.5, -1.23), q, 0.024, chrome); }

    // --- the big door round the corner, hung on the flank under the strake
    const h0 = w.at(...top(-0.45)).p, h1 = w.at(...top(0.95)).p, mid = h0.clone().lerp(h1, 0.5), ax = h1.clone().sub(h0).multiplyScalar(m), sF = (y: number) => F(y, 0.4)[0];
    mid.addScaledVector(w.at(...top(0.25)).n, 0.01);
    const two = make(cloth, side, mid, ax, 60, inset(side, 0.04), [[sF(-0.4), sF(-0.53)], [sF(-0.6), sF(-0.73)]].flatMap(([a, b]) => [[-0.36, -0.06], [0.02, 0.4], [0.48, 0.88]].map(([p, q]) => round([[a, p], [a, q], [b, q], [b, p]], 0.03))).concat([[0.16, 0.56], [0.64, 1.02]].map(([p, q]) => round([[S(1.12, p), p], [S(1.4, p), p], [S(1.4, q), q], [S(1.12, q), q]], 0.04))));
    // the plates across its ends, with three holes each
    for (const [z, a, b] of [[-0.035, S(1.42, 0), sF(-0.42)], [1.03, S(1.12, 1), F(-0.66, 1.03)[0]]]) {
      const at = (t: number, h: number): THREE.Vector2 => { const f = two.face(z, mix(a, b, t)); return new THREE.Vector2(f.p.x + f.n.x * h, f.p.y + f.n.y * h); }, tall = (t: number) => 0.014 + 0.085 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.55;
      const c = new THREE.Shape([...range(17, (i) => at(i / 16, 0.009)), ...range(17, (i) => at(1 - i / 16, tall(1 - i / 16)))]);
      for (const t of [0.22, 0.5, 0.78]) c.holes.push(new THREE.Path(range(14, (i) => { const k = (i / 14) * Math.PI * 2; return at(t + (Math.cos(k) * 0.032) / (b - a), tall(t) * 0.52 + Math.sin(k) * 0.026); })));
      put(two.leg.pivot, [tint(new THREE.ExtrudeGeometry(c, { depth: 0.01, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, z - mid.z - 0.005), 1.04)], rib);
    }
    for (const z of [-0.32, 0.1, 0.48, 0.86]) { const o = w.at(...top(z)).p.sub(mid), f = two.face(z, F(-0.4, z)[0]); o.addScaledVector(w.at(...top(z)).n, 0.014); put(two.leg.pivot, [limb([f.p.clone().addScaledVector(f.n, 0.014), o], [0.012, 0.013], 10), rod(o.clone().add(V(0, 0, -0.035)), o.clone().add(V(0, 0, 0.035)), 0.013, 0.013, 12)], cast); }
    { const q = lug(two, 1.055, S(1.36, 1.05), 0.055, V(0, 0, 1), 0.022); link(two, V(X(1.52), -0.24, 1.075), q, 0.026, steel); }

    // --- the door beside the leg, hung on the belly's outer edge
    const ha = w.at(hang, 1.12), hb = w.at(hang, 2.18), h2 = ha.p.clone().lerp(hb.p, 0.5).addScaledVector(ha.n, 0.012);
    const three = make(cloth, legDoor, h2, hb.p.clone().sub(ha.p).multiplyScalar(m), 137, inset(legDoor, 0.032), [[1.18, 1.46], [1.52, 1.8], [1.86, 2.12]].map(([p, q]) => round([[S(1.05, p), p], [S(1.42, p), p], [S(1.42, q), q], [S(1.05, q), q]], 0.05)));
    for (const z of [1.2, 1.64, 2.1]) { const o = w.at(hang, z).p.addScaledVector(ha.n, 0.016).sub(h2), f = three.face(z, S(1.44, z)); put(three.leg.pivot, [limb([f.p.clone().addScaledVector(f.n, 0.012), f.p.clone().addScaledVector(f.n, 0.03).lerp(o, 0.6), o], [0.011, 0.015, 0.011], 10), rod(o.clone().add(V(0, 0, -0.04)), o.clone().add(V(0, 0, 0.04)), 0.013, 0.013, 12)], cast); }
    { const q = lug(three, 1.3, S(1.4, 1.3), 0.04, V(0, 0, 1), 0.018); link(three, V(X(1.53), -0.42, 1.3), q, 0.017, steel); }
    cloth.done();

    // --- the well
    const bay = new Bay(), IN = 0.945, Z0 = -1.44, Z1 = 2.24, hi = w.on(null, -0.25, 0), out = (s: number, z: number, h: number): P2 => { const q = w.at(s, z); return [Math.abs(q.p.x + q.n.x * h), q.p.y + q.n.y * h]; };
    const roof = (x: number, z: number) => Math.min(0.3, ductFloor(x, z, 0.018)), mir = (p: P2[]): P2[] => (m > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const right = (z: number): P2[] => { const s0 = S(IN, z), foot = out(s0, z, 0.005), y1 = roof(IN, z), end = 1.622, side = ductWall(z) + 0.018; return [foot, [IN, foot[1] + 0.03], [IN, y1 - 0.05], [IN, y1], ...range(14, (i): P2 => { const x = mix(IN, side, Math.sin((((i + 1) / 14) * Math.PI) / 2)); return [x, roof(x - 1e-6, z)]; }), [side, 0.3], [end, 0.3], [end, 0.05], [end, -0.15], out(hi, z, 0.016)]; }, sec = (z: number) => mir(right(z));
    bay.add(trough(sec, [Z0, -1.32, -1.2, -1.1, -1, -0.92, -0.85, -0.75, -0.65, -0.5, -0.25, 0, 0.3, 0.6, 0.9, 1.1, 1.25, 1.4, 1.6, 1.75, 1.9, 2, 2.1, Z1]), 0.84);
    for (const z of [Z0, Z1]) bay.add(bulkhead(sec(z), mir(range(36, (i): P2 => out(mix(hi, S(IN, z), (i + 0.5) / 36), z, 0.002))), z), 0.9);
    // the plate behind the skin round the openings, and their edges
    const wall: Face = (z, s) => { const q = w.at(s, z); return { p: q.p, n: q.n }; }, s0 = S(IN, 0) - 0.004, box: P2[] = [[s0, Z0], [hi + 0.02, Z0], [hi + 0.02, Z1], [s0, Z1]];
    bay.add(strip(press(wall, box.map(([s, z]): P2 => [z, s]), [grow(mouth, 0.002).map(([s, z]): P2 => [z, s])], 0.004, 0, undefined, [0.12, 0.04])), 0.95);
    bay.add(edging(w, mouth, [[0.0006, 0.018, 1]]), 0.35);
    for (const [a, b] of TONGUE) {
      // (the slots the arms swing through)
      const q = [B(a, -1.42), B(a, -1.625), B(b, -1.625), B(b, -1.42)], y = -0.66, c = (x: number, z: number, h: number) => { const p = w.at(S(x, z), z); return V(p.p.x, h ? y : p.p.y + 0.0006, z); }, P: THREE.Vector3[] = [];
      for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0]]) { const [x0, z0] = [w.xy(...q[i])[0], q[i][1]], [x1, z1] = [w.xy(...q[j])[0], q[j][1]]; P.push(c(x0, z0, 0), c(x1, z1, 0), c(x1, z1, 1), c(x0, z0, 0), c(x1, z1, 1), c(x0, z0, 1)); }
      P.push(...[[a, -1.625], [b, -1.625], [b, -1.42], [a, -1.625], [b, -1.42], [a, -1.42]].map(([x, z]) => c(x, z, 1)));
      const g = new THREE.BufferGeometry().setFromPoints(P);
      g.computeVertexNormals();
      bay.add(g, 0.5);
    }
    const block = (x: number, y: number, z: number, a: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(a, h, l, Math.min(r, a * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 26), t);
    // uprights and two stringers on the inner wall; frames across the rear part, where only the leg passes; pipes, boxes
    for (let z = -1.32; z < 2.2; z += 0.16) { const y0 = right(z)[1][1] + 0.02, y1 = roof(IN, z) - 0.02; block(IN + 0.007, (y0 + y1) / 2, z, 0.014, y1 - y0, 0.022, 1.04, 0.003); }
    for (const y of [-0.62, -0.3]) block(IN + 0.006, y, 0.35, 0.012, 0.02, 3.1, 0.96, 0.003);
    for (let z = 1.2; z < 2.2; z += 0.16) { if (z < 1.7 || z > 2.1) block(1.4, roof(1.19, z - 0.012) - 0.014, z, 0.42, 0.024, 0.024, 1); block(1.608, -0.1, z, 0.026, 0.3, 0.024, 1); }
    for (let k = 0; k < 3; k++) pipe(0.0075, k === 1 ? TEAL : 0.62, [IN + 0.022, -0.46 - k * 0.026, -1.4], [IN + 0.02, -0.45 - k * 0.026, -0.6], [IN + 0.02, -0.46 - k * 0.026, 0.4], [IN + 0.022, -0.44 - k * 0.026, 1.3], [IN + 0.03, -0.5 - k * 0.026, 2.2]);
    for (const z of [-1.1, -0.45, 0.25, 0.95, 1.7]) block(IN + 0.024, -0.48, z, 0.012, 0.085, 0.018, GOLD, 0.003);
    for (const [x, y, z, a, h, l, t] of [[0.98, -0.6, 1.66, 0.045, 0.16, 0.22, 1.05], [0.98, -0.64, 1.98, 0.05, 0.13, 0.17, 0.4], [1.54, -0.4, 1.72, 0.09, 0.14, 0.2, 1.05], [1.32, -0.52, 2.18, 0.26, 0.2, 0.08, 1.02], [1.05, -0.4, -1.36, 0.14, 0.2, 0.08, 0.45], [1.48, -0.42, -1.36, 0.12, 0.16, 0.08, 1.05]] as const) block(x, y, z, a, h, l, t);
    bay.add(rod(V(X(1.53), -0.28, 1.5), V(X(1.53), -0.28, 1.95), 0.042, 0.042, 18), [0.3, 0.4, 0.52]);
    // the pin's two bearings; the brackets of the two braces and the jack
    const hinge = fold(m).axis.multiplyScalar(m);
    for (const [k, l] of [[-0.225, -0.165], [0.165, 0.225]]) bay.add(rod(V(X(1.2), -0.28, 1.93).addScaledVector(hinge, m * k), V(X(1.2), -0.28, 1.93).addScaledVector(hinge, m * l), 0.064, 0.064, 22), 1.05);
    for (const e of [-0.03, 0.03]) {  block(1.16, 0.02, 1.0 + e * 1.4, 0.07, 0.2, 0.014); block(1.068 + e * 1.25, -0.12, 1.3, 0.012, 0.42, 0.09); }
    const well = v.addMesh(bay.build(-0.95, 0.1), wellMat, v.body, false);
    for (const d of [one, two, three]) d.leg.seen = true;
    two.leg.hideWhenUp.push(well);
  }

  // ---------------------------------------------------------------------------
  // the nose well
  // ---------------------------------------------------------------------------
  {
    const w = new Wrap(0, 0, 0.75), Za = -5.53, Zm = -4.79, Zb = -3.53, W = 0.31, U = 0.288, front: P2[] = [[-W, Za], [W, Za], [W, Zm], [-W, Zm]], half: P2[] = [[0, Zm], [U, Zm], [U, -3.68], [U - 0.02, -3.6], [U - 0.07, -3.55], [U - 0.13, Zb], [0, Zb]], flip = (p: P2[]): P2[] => p.map(([s, z]): P2 => [-s, z]).reverse(), cloth = new Cloth(v, paint, w, { s: [-0.4, 0.4], z: [-5.7, -3.4] }, front);
    // --- the plate ahead of the leg with its three lamps behind flush glass
    const yA = w.xy(0, Za)[1], hA = V(0, yA + 0.016, Za + 0.002), LAMPS = [[0.118, 0.2, 0.108], [0.118, 0.51, 0.108], [-0.17, 0.19, 0.052]] as const, ring = (x: number, z: number, r: number, n = 28): P2[] => range(n, (i): P2 => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
    const plateDoor = make(cloth, front, hA, V(1, 0, 0), 90, inset(front, 0.028), [round([[-0.27, -5.2], [-0.03, -5.2], [-0.03, -4.86], [-0.27, -4.86]], 0.04)]);
    for (const [x, d, r] of LAMPS) {
      const z = Za + d, f = plateDoor.face(z, x), n = f.n, at = (q: number, h: number) => f.p.clone().addScaledVector(n, h).add(V(0, 0, q)), face = (rr: number, h: number, tilt = 0) => { const c = new THREE.CircleGeometry(rr, 36).rotateX(Math.PI / 2 + tilt), p = f.p.clone().addScaledVector(n, h); return strip(c.translate(p.x, p.y, p.z)); };
      // (a dark rim, the reflector's dish behind the glass, the olive can on the inside)
      put(plateDoor.leg.pivot, [strip(new THREE.RingGeometry(r, r + 0.014, 40).rotateX(Math.PI / 2).translate(...f.p.clone().addScaledVector(n, -0.0085).toArray()))], dark);
      // (dark in flight: the lamps burn only while the gear is out)
      const band = (a: number, b: number) => strip(new THREE.RingGeometry(a, b, 40).rotateX(Math.PI / 2).translate(...f.p.clone().addScaledVector(n, -0.0085).toArray()));
      put(plateDoor.leg.pivot, [band(r * 0.22, r * 0.6), band(r * 0.68, r)], dish0);
      put(plateDoor.leg.pivot, [band(0.001, r * 0.22), band(r * 0.6, r * 0.68)], dark, true);
      const lit = put(plateDoor.leg.pivot, [face(r, -0.018)], pm.lens);
      lit.receiveShadow = false;
      plateDoor.leg.hideWhenUp.push(lit);
      const can = new THREE.LatheGeometry(([[r * 1.02, 0.012], [r * 1.02, 0.03], [r * 0.99, 0.075], [r * 0.86, 0.125], [r * 0.6, 0.165], [r * 0.3, 0.18], [0.001, 0.182]] as P2[]).map(([a, b]) => new THREE.Vector2(a, b * Math.min(1, r / 0.09))), 30);
      put(plateDoor.leg.pivot, [strip(can.translate(f.p.x, f.p.y, f.p.z))], olive);
      put(plateDoor.leg.pivot, [strip(roundBox(r * 0.55, 0.02, r * 0.5, 0.006).translate(...at(0, 0.172 * Math.min(1, r / 0.09)).toArray())), ...[0.6, 2.6, 4.7].map((a) => { const p = f.p.clone().add(V(Math.cos(a) * r * 0.78, 0.13 * Math.min(1, r / 0.09), Math.sin(a) * r * 0.78)); return rod(p, p.clone().add(V(Math.cos(a) * 0.016, 0.02, Math.sin(a) * 0.016)), r * 0.13, r * 0.13, 10); })], dark, true);
    }
    for (const x of [-0.2, 0, 0.24]) { const f = plateDoor.face(Za + 0.07, x); put(plateDoor.leg.pivot, [limb([f.p.clone().addScaledVector(f.n, 0.012), V(x, 0.004, 0.012), V(x, 0.004, 0)], [0.011, 0.011, 0.01], 8), rod(V(x - 0.03, 0.004, 0), V(x + 0.03, 0.004, 0), 0.0115, 0.0115, 12)], cast); }
    for (const e of [-1, 1]) { const f = plateDoor.face(Za + 0.33, e * 0.27), q = f.p.clone().addScaledVector(f.n, 0.04); put(plateDoor.leg.pivot, [limb([f.p.clone().addScaledVector(f.n, 0.012), q], [0.016, 0.012], 10)], cast); link(plateDoor, V(e * 0.285, -0.5, Za + 0.36), q, 0.012, steel); }

    // --- the two long doors behind it, hung on the well's edges; they stop a little short of straight down, clear of the front missiles' noses
    let first: Hung | null = null;
    for (const m of [1, -1] as const) {
      const a = w.at(m * U, Zm), b = w.at(m * U, -3.72), h = a.p.clone().lerp(b.p, 0.5).addScaledVector(a.n, 0.012), pl = m > 0 ? half : flip(half), D = (z0: number, z1: number): P2[] => round([[m * 0.05, z0], [m * 0.225, z0], [m * 0.225, z1], [m * 0.05, z1]], 0.035);
      const d = make(cloth, pl, h, b.p.clone().sub(a.p).multiplyScalar(m), 86, inset(pl, 0.024), [D(-4.72, -4.42), D(-4.36, -4.06), D(-4.0, -3.7)]);
      first ??= d;
      for (const z of [-4.7, -4.24, -3.8]) { const o = w.at(m * U, z).p.addScaledVector(a.n, 0.014).sub(h), f = d.face(z, m * 0.2); put(d.leg.pivot, [limb([f.p.clone().addScaledVector(f.n, 0.01), f.p.clone().addScaledVector(f.n, 0.016).lerp(o, 0.55), o], [0.008, 0.01, 0.009], 10), rod(o.clone().add(V(0, 0, -0.03)), o.clone().add(V(0, 0, 0.03)), 0.009, 0.009, 12)], cast); }
      { const q = lug(d, -4.62, m * 0.19, 0.04, V(0, 0, 1), 0.015); link(d, V(m * 0.275, -0.36, -4.62), q, 0.012, steel); }
      // the round blister on its outer edge
      const o = w.at(m * (U - 0.012), -4.47), g = new THREE.SphereGeometry(0.105, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1).rotateX(Math.PI), p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setX(i, m * Math.min(0.012, m * p.getX(i)));
      g.translate(o.p.x, o.p.y, o.p.z).computeVertexNormals();
      const s = strip(g);
      s.setAttribute('skin', s.attributes.position.clone());
      const blister = new THREE.Mesh(s.translate(-h.x, -h.y, -h.z), paint);
      blister.castShadow = blister.receiveShadow = true;
      d.leg.pivot.add(blister);
    }
    cloth.done();
    // --- the well
    const bay = new Bay(), Z0 = Za - 0.012, Z1 = -3.47, X = 0.318, R = 0.155;
    const top = (z: number) => (z < -5.3 ? -0.36 : z < -5.05 ? mix(-0.36, -0.12, (z + 5.3) / 0.25) : z < -4.6 ? mix(-0.12, R, (z + 5.05) / 0.45) : R);
    const foot = (s: number, z: number, h = 0.004): P2 => { const q = w.at(Math.abs(s), z); return [Math.sign(s || 1) * (q.p.x + q.n.x * h), q.p.y + q.n.y * h]; };
    const sec = (z: number): P2[] => { const r = top(z), s = w.on(X, null, z), f = foot(s, z); return [[-f[0], f[1]], [-X, f[1] + 0.03], [-X, r - 0.03], [-X + 0.03, r], [0, r], [X - 0.03, r], [X, r - 0.03], [X, f[1] + 0.03], f]; };
    bay.add(trough(sec, [Z0, -5.4, -5.3, -5.18, -5.05, -4.9, -4.75, -4.6, -4.45, -4.3, -4.1, -3.9, -3.7, Z1]), 0.84);
    for (const z of [Z0, Z1]) { const s = w.on(X, null, z); bay.add(bulkhead(sec(z), range(24, (i): P2 => foot(s * (1 - (2 * (i + 0.5)) / 24), z, 0.002)), z), 0.92); }
    const mouth: P2[] = [[-W, Za], [W, Za], [W, Zm], ...half.slice(1, 6), ...flip(half).slice(1, 6), [-W, Zm]], wall: Face = (z, s) => w.at(s, z);
    bay.add(strip(press(wall, [[Z0, -0.325], [Z0, 0.325], [Z1, 0.325], [Z1, -0.325]], [grow(mouth, 0.002).map(([s, z]): P2 => [z, s])], 0.004, 0, undefined, [0.12, 0.05])), 0.95);
    bay.add(edging(w, mouth, [[0.0006, 0.018, 1]]), 0.35);
    const block = (x: number, y: number, z: number, a: number, h: number, l: number, t: Tint | number = 1.05) => bay.add(roundBox(a, h, l, Math.min(0.008, a * 0.3, h * 0.3, l * 0.3)).translate(x, y, z), t), pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 6, 26), t);
    for (let z = -5.42; z < -3.6; z += 0.15) for (const e of [-1, 1]) { const y0 = sec(z)[7][1] + 0.02, y1 = top(z) - 0.03; block(e * (X - 0.006), (y0 + y1) / 2, z, 0.012, y1 - y0, 0.02, 1.02); }
    for (const e of [-1, 1]) block(e * (X - 0.005), -0.3, -4.0, 0.01, 0.014, 0.95, 0.95);
    for (const z of [-4.45, -4.2, -3.95, -3.7]) block(0, R - 0.008, z, 0.6, 0.016, 0.02, 0.92);
    for (const e of [-1, 1]) for (let k = 0; k < 3; k++) pipe(0.007, k === 1 ? 0.13 : TEAL, [e * 0.303, -0.42 - k * 0.026, -5.45], [e * 0.303, -0.2 - k * 0.026, -4.8], [e * 0.303, -0.05 - k * 0.026, -4.3], [e * 0.303, -0.06 - k * 0.026, -3.55]);
    for (const [x, y, z, a, h, l, t] of [[0.25, -0.44, -5.51, 0.1, 0.11, 0.05, 1.05], [-0.25, -0.44, -5.51, 0.1, 0.1, 0.05, 0.42], [-0.1, 0.05, -3.5, 0.18, 0.12, 0.05, 1.04], [0.12, 0.06, -3.5, 0.13, 0.1, 0.05, 0.42]] as const) block(x, y, z, a, h, l, t);
    for (const e of [-1, 1]) block(e * 0.285, NOSE.pin[1], NOSE.pin[2], 0.06, 0.12, 0.13);
    for (const e of [-0.036, 0.036]) block(e, 0.02, -4.32, 0.012, 0.16, 0.1);
    first!.leg.hideWhenUp.push(v.addMesh(bay.build(-0.8, 0.05), wellMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the legs
  // ---------------------------------------------------------------------------
  /** something drawn `l` long up y, for a part that is stretched to its length */
  const unit = (g: THREE.BufferGeometry, l: number) => strip(g.scale(1, 1 / l, 1)), lz = (p: P2[], l: number) => unit(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 22), l);
  const tubeOf = (q: number, l: number) => lz([[0.001, -q], [q * 0.8, -q], [q * 0.8, 0.02], [q * 1.12, 0.03], [q * 1.12, l - 0.05], [q * 1.3, l - 0.045], [q * 1.3, l], [0.001, l]], l), ram = (q: number, l: number) => lz([[0.001, -q], [q, -q], [q, 0.02], [q * 0.74, 0.03], [q * 0.74, l], [0.001, l]], l);
  for (const leg of v.gear.filter((g) => g.rig)) {
    const r = leg.rig!, H = r.hinge.clone(), m = Math.sign(H.x), dir = V(0, -1, 0);
    for (const q of r.wheels) q.clear();
    const { low } = bare(v, leg);
    low.clear();
    leg.twist = leg.inboard = 0;
    leg.seen = true;
    r.stow = 0;
    const brace = (m1: THREE.Object3D, m2: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, l1: number, l2: number) => { r.braces.push({ kind: 'jack', m1, m2, p, q, l1, l2, pole: V(0, 1, 0) }); leg.hideWhenUp.push(m1, m2); };
    /** a torque link, `l` long up y: two cast cheeks that close in on its joint, a web between them, a wide eye at its root */
    const link2 = (l: number, w0: number, w1: number, q: number) => {
      const c = new THREE.Shape([[-w0, 0.012], [w0, 0.012], [w1, l - 0.004], [-w1, l - 0.004]].map(([x, y]) => new THREE.Vector2(x, y)));
      const cheeks = [-1, 1].map((e) => { const g = cut(hull([[0, 0, q], [0, l, q * 0.65]]), -0.0065, 0.0065), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + e * (w0 + (w1 - w0) * Math.min(1, Math.max(0, p.getY(i) / l)))); return unit(g, l); });
      return [...cheeks, unit(new THREE.ExtrudeGeometry(c, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006), l), unit(new THREE.CylinderGeometry(q * 0.96, q * 0.96, w0 * 2 + 0.026, 24).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(q * 0.75, q * 0.75, w1 * 2 + 0.03, 18).rotateZ(Math.PI / 2).translate(0, l, 0), l)];
    };
    const banded = (p: THREE.Vector3[], q: number, at: number[], to: THREE.Object3D = leg.pivot) => {
      const h = pipework(p, q), c = new THREE.CatmullRomCurve3(p), d = 0.007 / c.getLength();
      put(to, [h.hose], rubber, true);
      put(to, [h.ends], steel, true);
      if (at.length) put(to, at.map((t) => rod(c.getPointAt(Math.max(0, t - d)), c.getPointAt(Math.min(1, t + d)), q * 1.22, q * 1.22, 10)), steel, true);
    };
    if (m) {
      /** a point of the jet's right side in the leg's frame */
      const L = (p: readonly number[] | [number, number, number]) => V(m * p[0], p[1], p[2]).sub(H), foot = L(MAIN.foot), { eye, draw, axis, angle, turn, ...way } = fold(m);
      dir.copy(way.dir);
      leg.axis.copy(axis);
      leg.retractDeg = angle / D2R;
      r.dir.copy(dir);
      r.extend = MAIN.stroke;
      r.draw = draw;
      r.drawBy = 0.6;
      // (the bogie turns on its pin as the leg swings, so that it stays level)
      const bogie = new THREE.Group();
      bogie.position.copy(eye);
      low.add(bogie);
      leg.turn = { o: bogie, axis: V(turn.x, turn.y, turn.z).normalize(), angle: 2 * Math.acos(turn.w), from: MAIN.late };
      /** on the leg's line at height y (body frame), `x` outboard and `z` behind it */
      const on = (y: number, x = 0, z = 0) => dir.clone().multiplyScalar((y - H.y) / dir.y).add(V(m * x, 0, z)), seg = (y0: number, y1: number, q: number, n = 32) => rod(on(y0), on(y1), q, q, n), pin = (k: number) => axis.clone().multiplyScalar(k * m);
      // --- the trunnion, the long cylinder with its collars
      put(leg.pivot, [
        limb([pin(-0.16), pin(-0.08), pin(0), pin(0.08), pin(0.16)], [0.05, 0.056, 0.07, 0.056, 0.05], 24), limb([on(-0.27), on(-0.4), on(-0.62), on(-1.0), on(-1.52)], [0.062, 0.074, 0.08, 0.08, 0.08], 34),
        ...[-0.62, -0.94, -1.24, -1.47].map((y) => seg(y, y - 0.045, 0.09)), seg(-1.515, -1.55, 0.093),
        // the lugs of the two braces, inboard and ahead; the one of the jack
        ...[-0.026, 0.026].flatMap((e) => [limb([on(-1.4, -0.03, e - 0.02), on(-1.4, -0.1, e - 0.08)], [0.04, 0.026], 12), limb([on(-0.8, -0.05, e * 0.7 + 0.01), on(-0.8, -0.1, e * 0.7 + 0.02)], [0.026, 0.02], 10), limb([on(-0.62, -0.02, e - 0.03), on(-0.62, -0.05, e - 0.09)], [0.034, 0.024], 12)]),
        limb([on(-0.84, 0, 0.06), on(-0.84, 0, 0.11)], [0.04, 0.034], 12), strip(roundBox(0.09, 0.13, 0.05, 0.008).translate(on(-0.86, 0, 0.115).x, on(-0.86, 0, 0.115).y, on(-0.86, 0, 0.115).z)),
      ], cast);
      put(leg.pivot, [seg(-1.55, -1.585, 0.086), ...[-0.72, -1.08, -1.36].map((y, i) => band(on(y), on(y - 0.02), 0.5, 0.081, 0.013, V(-m * (0.3 + i * 0.3), 0, 1)))], dark, true);
      put(leg.pivot, [flange(on(-1.5505), on(-1.2), 0.092, 0.005, 14, 0.005).heads, rod(pin(0.16), pin(0.172), 0.03, 0.03, 6), rod(pin(-0.16), pin(-0.172), 0.03, 0.03, 6)], steel, true);
      { const d = plate(on(-0.88), on(-0.76), 0.081, 1, V(m, 0, -0.2), 6); put(leg.pivot, [d.sheet], pale, true); put(leg.pivot, [d.print], dark, true); }
      for (const q of [0, 1]) banded([on(-0.4, -0.05, 0.07 + q * 0.02), on(-0.7, -0.06, 0.08 + q * 0.018), on(-1.1, -0.065, 0.075 + q * 0.018), on(-1.45, -0.06, 0.085 + q * 0.018), on(-1.56, -0.05, 0.1 + q * 0.018)], 0.0085, [0.25, 0.5 + q * 0.06, 0.78]);
      // --- the piston and the foot, a stout box out to the bogie's pin
      const S2 = eye.clone().add(V(-m * 0.02, 0.21, 0.01)), at = (o: THREE.Vector3, x: number, y: number, z: number) => o.clone().add(V(m * x, y, z));
      put(low, [rod(on(-1.5).addScaledVector(dir, -MAIN.stroke * 0.6), on(-1.68), 0.066, 0.066, 36)], chrome);
      put(low, [
        limb([on(-1.64), on(-1.67), on(-1.76), foot, on(-1.9)], [0.076, 0.086, 0.092, 0.09, 0.066], 30), limb([foot.clone().add(V(0, 0.03, 0)), foot.clone().lerp(eye, 0.5).add(V(0, 0.01, 0)), at(eye, -0.05, 0, 0)], [0.088, 0.08, 0.076], 24), limb([on(-1.72), S2.clone().lerp(on(-1.76), 0.4), at(S2, -0.05, 0, 0)], [0.07, 0.055, 0.045], 20),
        rod(at(S2, -0.06, 0, 0), at(S2, 0.065, 0, 0), 0.03, 0.03, 18), rod(at(eye, -0.06, 0, 0), at(eye, -0.045, 0, 0), 0.09, 0.09, 26),
      ], cast);
      put(low, [flange(on(-1.67), on(-1.5), 0.084, 0.005, 12, 0.0048).heads], steel, true);
      // --- the bogie: the beam, its rocker with the pin on top, the slim rod below, the brakes
      const O = (x: number, y: number, z: number) => V(m * (x - MAIN.eye[0]), y - MAIN.eye[1], z - MAIN.eye[2]), f0 = O(...MAIN.front), r0 = O(...MAIN.rear), pinS = O(1.9, -1.4, 1.53);
      put(bogie, [
        rod(V(-m * 0.045, 0, 0), V(m * 0.085, 0, 0), 0.082, 0.082, 28), rod(V(m * 0.085, 0, 0), V(m * 0.1, 0, 0), 0.05, 0.046, 20),
        limb([O(1.825, -1.968, 2.42), O(1.83, -1.955, 2.25), O(1.835, -1.935, 2.02), O(1.84, -1.945, 1.7), O(1.83, -1.968, 1.4), O(1.82, -1.972, 1.24)], [0.066, 0.07, 0.082, 0.064, 0.066, 0.056], 26),
        rod(O(1.86, -1.975, 1.28), O(1.6, -1.975, 1.28), 0.046, 0.044, 24), rod(O(1.78, -1.975, 2.42), O(2.04, -1.975, 2.42), 0.046, 0.044, 24), rod(O(1.86, -1.975, 1.28), O(1.885, -1.975, 1.28), 0.034, 0.03, 18),
        // the rocker: two bars down to the beam's front, two back to its pin
        ...[-0.04, 0.04].flatMap((e) => [limb([pinS.clone().add(V(e, 0, 0)), O(1.88, -1.65, 1.46).add(V(e * 0.95, 0, 0)), O(1.84, -1.93, 1.39).add(V(e * 0.9, 0, 0))], [0.034, 0.024, 0.03], 12), limb([pinS.clone().add(V(e, -0.01, 0)), O(1.86, -1.68, 1.76).add(V(e * 1.1, 0, 0)), O(1.84, -1.9, 1.99).add(V(e * 1.2, 0, 0))], [0.026, 0.02, 0.028], 12)]),
        rod(pinS.clone().add(V(-0.06, 0, 0)), pinS.clone().add(V(0.06, 0, 0)), 0.03, 0.03, 18), rod(O(1.77, -1.93, 1.39), O(1.91, -1.93, 1.39), 0.024, 0.024, 14),
        rod(O(1.88, -2.07, 1.98), O(1.88, -2.08, 1.62), 0.034, 0.034, 20), limb([O(1.85, -1.97, 1.98), O(1.88, -2.07, 1.99)], [0.034, 0.034], 12), limb([O(1.84, -1.99, 1.34), O(1.88, -2.085, 1.34)], [0.03, 0.024], 12),
      ], cast);
      put(bogie, [rod(O(1.88, -2.08, 1.62), O(1.88, -2.085, 1.34), 0.019, 0.019, 16)], chrome);
      put(bogie, [rod(pinS.clone().add(V(-0.067, 0, 0)), pinS.clone().add(V(-0.06, 0, 0)), 0.021, 0.021, 6), rod(pinS.clone().add(V(0.06, 0, 0)), pinS.clone().add(V(0.067, 0, 0)), 0.021, 0.021, 6), rod(V(m * 0.1, 0, 0), V(m * 0.11, 0, 0), 0.028, 0.028, 6), rod(O(1.88, -2.07, 1.76), O(1.88, -2.073, 1.72), 0.037, 0.037, 20)], steel, true);
      for (const [c, to] of [[f0, 1], [r0, -1]] as const) {
        const q = brake({ c, to: V(m * to, 0, 0), x: 0.1, reach: 0.035, pistons: [20, 65, 110, 155, 200, 245, 290, 335], r: 0.15, q: 0.026, disc: 0.215 });
        put(bogie, [q.cast, q.discs], std(0x54585a, 0.55, 0.25));
        put(bogie, [q.caps, q.pipe], steel, true);
      }
      banded([O(1.9, -1.93, 1.86), O(1.93, -1.88, 1.62), O(1.92, -1.86, 1.4), O(1.9, -1.93, 1.18), O(1.82, -2.02, 1.16), O(1.76, -2.06, 1.24)], 0.0075, [0.3, 0.6], bogie);
      banded([O(1.8, -1.86, 2.02), O(1.8, -1.84, 2.2), O(1.82, -1.86, 2.38), O(1.87, -1.86, 2.46)], 0.0075, [0.5], bogie);
      banded([on(-1.7, -0.02, 0.1), at(foot, 0.02, 0.1, 0.12), at(eye, 0.0, 0.1, 0.1), at(eye, 0.03, 0.05, 0.06)], 0.008, [], low);
      const front = r.wheels[0], second = new THREE.Group();
      front.parent?.remove(front);
      front.position.copy(f0);
      second.position.copy(r0);
      r.wheels = [front, second];
      bogie.add(front, second);
      wheel(front, WHEELS.main.r, WHEELS.main.w, -m, true);
      wheel(second, WHEELS.main.r, WHEELS.main.w, m, true);
      // the thick shock between the rocker's pin and the leg's foot
      {
        const l1 = 0.47, l2 = 0.43, q = 0.072, m1 = put(low, [lz([[0.001, -0.045], [0.04, -0.045], [0.052, 0.02], [q, 0.04], [q, 0.16], [q * 1.1, 0.165], [q * 1.1, 0.2], [q, 0.205], [q, l1 - 0.05], [q * 1.1, l1 - 0.045], [q * 1.1, l1], [0.001, l1]], l1)], cast), m2 = put(low, [lz([[0.001, -0.04], [0.045, -0.04], [0.045, 0.03], [0.05, 0.04], [0.05, l2], [0.001, l2]], l2)], dark);
        r.bogie = { m1, m2, a: S2, b: pinS, l1, l2 };
      }
      // --- the two long braces inboard, the jack that swings the leg
      {
        // (a thick upper tube, a slim lower one; its knee goes down and back as the leg comes up, held by a pair of small links from the leg)
        const l1 = 0.42, l2 = 0.93, bar = (l: number, q: number, w: number) => [lz([[0.001, -w * 1.1], [w * 0.8, -w * 1.1], [w * 0.8, 0.03], [q, 0.06], [q, l * 0.45], [q * 1.12, l * 0.45 + 0.004], [q * 1.12, l * 0.45 + 0.03], [q, l * 0.45 + 0.034], [q, l - 0.07], [w * 0.8, l - 0.04], [w * 0.8, l + w * 1.1], [0.001, l + w * 1.1]], l), unit(new THREE.CylinderGeometry(w, w, w * 2.1, 20).rotateZ(Math.PI / 2).translate(0, l, 0), l), unit(new THREE.CylinderGeometry(w, w, w * 2.1, 20).rotateZ(Math.PI / 2), l)];
        const m1 = put(v.body, bar(l1, 0.034, 0.034), cast), m2 = put(v.body, bar(l2, 0.026, 0.031), cast), thin = () => put(v.body, [unit(rod(V(0, 0, 0), V(0, 0.25, 0), 0.014, 0.014, 12), 0.25), ...[0, 0.25].map((y) => unit(rod(V(-0.018, y, 0), V(0.018, y, 0), 0.021, 0.021, 14), 0.25))], cast), t1 = thin(), t2 = thin();
        r.braces.push({ kind: 'fold', m1, m2, p: V(m * 1.068, -0.3, 1.3), q: on(-1.4, -0.1, -0.08), l1, l2, pole: V(0, -0.5, 1) });
        r.locks = [{ m1: t1, m2: t2, a: on(-0.8, -0.1, 0.02), l1: 0.25, l2: 0.25, pole: V(m * 0.5, -1, 0) }];
        leg.hideWhenUp.push(m1, m2, t1, t2);
      }
      brace(put(v.body, [tubeOf(0.034, 0.55)], cast), put(v.body, [ram(0.03, 0.55)], chrome), V(m * 1.16, -0.03, 1.0), on(-0.62, -0.05, -0.09), 0.52, 0.52);
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), D = NOSE.line - H.z, W0 = L(...NOSE.axle), d1 = L(...NOSE.home);
      leg.axis.set(1, 0, 0);
      r.dir.copy(dir);
      r.extend = NOSE.stroke;
      { const b = W0.dot(dir), c = W0.lengthSq() - d1.lengthSq(); r.draw = -b + Math.sqrt(b * b - c); }
      r.drawBy = 0.6;
      { const e = W0.clone().addScaledVector(dir, r.draw), ang = (q: THREE.Vector3) => Math.atan2(q.z, -q.y); leg.retractDeg = -(ang(d1) - ang(e)) / D2R; }
      // (it steers about its own line, not about the pin ahead of it)
      low.position.set(0, 0, D);
      /** on the leg's line at height y, `x` beside and `z` behind it: in the pivot's frame, and in the steered part's */
      const on = (y: number, x = 0, z = 0) => V(x, y - H.y, D + z), lo = (y: number, x = 0, z = 0) => V(x, y - H.y, z), seg = (y0: number, y1: number, q: number, n = 32) => rod(on(y0), on(y1), q, q, n);
      const box = (p: THREE.Vector3, a: number, h: number, l: number, q = 0.01) => strip(roundBox(a, h, l, Math.min(q, a * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z));
      put(leg.pivot, [
        limb([V(-0.25, 0, 0), V(-0.15, 0, 0), V(0, 0, 0), V(0.15, 0, 0), V(0.25, 0, 0)], [0.036, 0.044, 0.05, 0.044, 0.036], 24), limb([on(-0.5), on(-0.58), on(-0.8), on(-1.41)], [0.05, 0.08, 0.092, 0.092], 34),
        // the casting that leans forward from the cylinder to the pin
        ...[-1, 1].map((e) => limb([V(e * 0.13, 0, 0), V(e * 0.09, -0.12, 0.05), on(-0.88, e * 0.05, -0.05)], [0.036, 0.034, 0.03], 14)), limb([V(0, 0.0, 0.01), V(0, -0.08, 0.08), on(-0.72)], [0.05, 0.07, 0.07], 16),
        seg(-0.98, -1.0, 0.098), seg(-1.24, -1.26, 0.098), seg(-1.4, -1.575, 0.112), seg(-1.575, -1.6, 0.12),
        // the fork of the brace behind it, the ears of the links ahead
        ...[-1, 1].flatMap((e) => [limb([on(-1.18, e * 0.06, 0.05), on(-1.1, e * 0.045, 0.14), on(-1.03, e * 0.026, 0.235)], [0.036, 0.026, 0.026], 12), limb([on(-0.96, e * 0.06, 0.05), on(-1.0, e * 0.04, 0.15), on(-1.03, e * 0.026, 0.235)], [0.028, 0.02, 0.022], 12), limb([on(-1.45, e * 0.03, -0.08), on(-1.53, e * 0.036, -0.22)], [0.042, 0.03], 12)]), rod(on(-1.03, -0.05, 0.235), on(-1.03, 0.05, 0.235), 0.016, 0.016, 14), rod(on(-1.53, -0.062, -0.22), on(-1.53, 0.062, -0.22), 0.0145, 0.0145, 14),
        box(on(-1.33, 0, 0.11), 0.1, 0.12, 0.06),
      ], cast);
      // the dark steering damper across the leg's back, its pipes
      put(leg.pivot, [rod(on(-1.33, 0, 0.13), on(-1.335, 0, 0.33), 0.062, 0.062, 24), box(on(-1.33, 0, 0.18), 0.13, 0.13, 0.06, 0.012), rod(on(-1.335, 0, 0.33), on(-1.335, 0, 0.345), 0.045, 0.04, 20)], dark);
      put(leg.pivot, [flange(on(-1.6005), on(-1.4), 0.118, 0.004, 16, 0.005).heads, ...[-0.88, -1.12, -1.3].map((y, i) => band(on(y), on(y - 0.018), 0.5, 0.093, 0.013, V(0.5 - i * 0.4, 0, 1)))], steel, true);
      { const d = plate(on(-1.12), on(-1.02), 0.0935, 0.9, V(1, 0, 0.2), 5); put(leg.pivot, [d.sheet], pale, true); put(leg.pivot, [d.print], dark, true); }
      for (const q of [0, 1, 2]) banded([on(-0.56, 0.1 - q * 0.02, -0.04), on(-0.78, 0.07 - q * 0.02, -0.08), on(-1.1, 0.055 - q * 0.022, -0.1), on(-1.36, 0.05 - q * 0.022, -0.115), on(-1.56, 0.06 - q * 0.022, -0.118)], 0.0075, [0.3 + q * 0.06, 0.7]);
      // --- the piston, the foot, the arm that trails back to the axle, the big mudguard
      const A = lo(NOSE.axle[1]).setZ(NOSE.axle[2] - NOSE.line);
      put(low, [rod(lo(-1.4 + 0.05), lo(-1.76), 0.054, 0.054, 32)], chrome);
      put(low, [
        limb([lo(-1.735), lo(-1.75), lo(-1.84), lo(-1.95, 0, 0.02), lo(-2.06, 0, 0.08), A], [0.058, 0.068, 0.072, 0.066, 0.06, 0.052], 26), rod(A.clone().add(V(-0.262, 0, 0)), A.clone().add(V(0.262, 0, 0)), 0.028, 0.028, 20), rod(A.clone().add(V(-0.05, 0, 0)), A.clone().add(V(0.05, 0, 0)), 0.056, 0.056, 26),
        ...[-1, 1].map((e) => limb([lo(-1.82, e * 0.03, -0.05), lo(-1.84, e * 0.036, -0.18)], [0.036, 0.026], 12)), rod(lo(-1.84, -0.062, -0.18), lo(-1.84, 0.062, -0.18), 0.0145, 0.0145, 14), ...[-1, 1].map((e) => rod(A.clone().add(V(e * 0.249, 0, 0)), A.clone().add(V(e * 0.265, 0, 0)), 0.04, 0.036, 22)),
      ], cast);
      put(low, [mudguard().translate(A.x, A.y, A.z)], guard);
      put(low, [strip(roundBox(0.06, 0.05, 0.05, 0.008).translate(0, A.y + 0.26, A.z + 0.35)), rod(V(-0.05, A.y + 0.12, A.z + 0.44), V(0.05, A.y + 0.12, A.z + 0.44), 0.018, 0.018, 14), limb([lo(-1.86, 0, 0.05), V(0, A.y + 0.33, A.z + 0.1), V(0, A.y + 0.28, A.z + 0.33)], [0.022, 0.018, 0.016], 12)], cast, true);
      banded([lo(-1.78, 0.03, -0.06), lo(-1.9, 0.04, -0.14), lo(-2.02, 0.04, -0.1), A.clone().add(V(0.05, 0.06, -0.05))], 0.0065, [], low);
      r.wheels.forEach((q, i) => { const e = i ? 1 : -1; q.position.copy(A).setX(e * WHEELS.nose.x); low.add(q); wheel(q, WHEELS.nose.r, WHEELS.nose.w, e, false); });
      {
        // (it stands with its knee ahead, nearly straight; the lower link is the longer one)
        const pair = (l: number) => put(r.lower.parent!, link2(l, 0.034, 0.02, 0.026), cast);
        r.links = { upper: pair(0.155), lower: pair(0.21), a: on(-1.53, 0, -0.22), b: on(-1.84, 0, -0.18), l1: 0.155, l2: 0.21, pole: V(0, 0, -1), across: V(1, 0, 0) };
      }
      // --- the drag brace: a long jack from the well's roof to the fork behind the leg
      { const p = V(0, 0.0, -4.32), q = on(-1.03, 0, 0.235), swing = new THREE.Quaternion().setFromAxisAngle(leg.axis, leg.retractDeg * D2R), ds = [q.clone().add(H).distanceTo(p), q.clone().applyQuaternion(swing).add(H).distanceTo(p)], far = Math.max(...ds), l = Math.max(far * 0.53, 0.2); brace(put(v.body, [tubeOf(0.038, l)], cast), put(v.body, [ram(0.033, l)], chrome), p, q, l, l); }
    }
  }
}

/** The mudguard over the twin nose wheels, round their axle: a rounded shell over each wheel's back, a groove between them, a ribbed plate down each side to the axle. Its outline is read off the photograph from the side. */
function mudguard(): THREE.BufferGeometry {
  // (angle up from straight behind, radius)
  const O: P2[] = [[101, 0.357], [92, 0.37], [85, 0.381], [71, 0.403], [57, 0.427], [41, 0.448], [25, 0.465], [12, 0.476], [4, 0.481], [-7, 0.485], [-15, 0.486]], at = (d: number): number => { let i = 1; while (i < O.length - 1 && O[i][0] > d) i++; const [a, b] = [O[i - 1], O[i]]; return mix(a[1], b[1], (d - a[0]) / (b[0] - a[0])); };
  const across: P2[] = [[0.246, -0.075], [0.246, -0.045], [0.24, -0.022], [0.228, -0.006], [0.204, 0], [0.17, 0], [0.118, -0.002], [0.082, -0.014], [0.06, -0.034], [0.038, -0.048], [0, -0.052]], full = [...across, ...across.slice(0, -1).reverse().map(([x, h]): P2 => [-x, h])];
  const rows = range(33, (i) => { const d = mix(101, -15, i / 32), q = at(d), a = d * D2R; return full.map(([x, h]) => V(x, Math.sin(a) * (q + h), Math.cos(a) * (q + h))); }), pos: number[] = [], P = (...p: THREE.Vector3[]) => p.forEach((q) => pos.push(q.x, q.y, q.z));
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < full.length; j++) P(rows[i][j], rows[i + 1][j], rows[i][j + 1], rows[i][j + 1], rows[i + 1][j], rows[i + 1][j + 1]);
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // the side plates: from the shell's edge in to the axle, open below behind it; beads fan out from the axle
  const edge = range(33, (i) => { const d = mix(101, -15, i / 32), q = at(d) - 0.045; return new THREE.Vector2(Math.cos(d * D2R) * q, Math.sin(d * D2R) * q); }), inner = ([[0.34, -0.13], [0.335, -0.03], [0.3, 0.02], [0.25, 0.045], [0.16, 0.03], [0.07, -0.02], [0.035, -0.04], [-0.02, -0.045], [-0.045, 0], [-0.03, 0.09], [-0.04, 0.27]] as P2[]).map(([z, y]) => new THREE.Vector2(z, y)), g = [shell.index ? shell.toNonIndexed() : shell];
  g[0].computeVertexNormals();
  const c = new THREE.Shape([...edge, ...inner]);
  for (const e of [-1, 1]) {
    g.push(new THREE.ExtrudeGeometry(c, { depth: 0.004, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(e * 0.246 + 0.002, 0, 0));
    for (const d of [84, 66, 48, 30, 14]) { const a = d * D2R, k = (q: number) => V(e * 0.248, Math.sin(a) * q, Math.cos(a) * q); g.push(limb([k(0.11), k(0.2), k(at(d) - 0.09)], [0.004, 0.008, 0.005], 8)); }
    // (the rolled edge along its front and its open underside)
    g.push(tube([...inner].map((q) => V(e * 0.246, q.y, q.x)), 0.007, 6, 60));
  }
  for (const i of [0, 32]) g.push(tube(rows[i].filter((_, j) => j % 2 === 0), 0.006, 6, 60));
  return join(g.map((k) => strip(k.index ? k.toNonIndexed() : k)));
}

/** A wheel (its axle along x, its face to the side `s`): a green hub with a ring of holes round a small bolted cap. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, main: boolean): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (main ? 0.55 : 0.58);
  const mat = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), green = mat(0x485e4a, 0.55, 0.1), pit = mat(0x0b0c0c, 0.9, 0), steel = mat(0x8a8e90, 0.4, 0.5);
  const prof: P2[] = [[rim, -hw * 0.8], [rim + (r - rim) * 0.34, -hw * 0.98], [r - hw * 0.5, -hw], [r - hw * 0.24, -hw * 0.92]];
  for (let k = 0; k <= 32; k++) {
    const x = -hw * 0.8 + (k / 32) * hw * 1.6;
    prof.push([r - ((main ? [-0.6, -0.2, 0.2, 0.6] : [-0.45, 0, 0.45]).some((g) => Math.abs(x / hw - g) < 0.03) ? 0.0075 : 0) - hw * 0.14 * Math.abs(x / (hw * 0.8)) ** 3.2, x]);
  }
  prof.push([r - hw * 0.24, hw * 0.92], [r - hw * 0.5, hw], [rim + (r - rim) * 0.34, hw * 0.98], [rim, hw * 0.8]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
  };
  add([lathe(prof, 64).rotateY(Math.PI / 2)], pm.tire);
  const out = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2)), at = (q: number, t: number, z: number) => V(Math.cos(t) * q, Math.sin(t) * q, z), R = rim;
  const c = castWheel(main ? { R, hw, s, holes: 14, at: 0.68, size: [0.055, 0.075], face: 0.5, edge: 0.84, bolts: 0 } : { R, hw, s, holes: 12, at: 0.72, size: [0.05, 0.095], face: 0.5, edge: 0.88, bolts: 0 }), f = c.face;
  add([c.cast, ...(c.rim ? [c.rim] : [])], green);
  add([c.well], pit);
  const q = main ? 0.3 : 0.26;
  add([out(lathe(([[R * q, f - 0.001], [R * q, f + 0.014], [R * (q - 0.03), f + 0.02], [R * (q - 0.09), f + 0.022], [R * (q - 0.1), f + 0.034], [R * 0.06, f + 0.04], [0.001, f + 0.04]] as P2[]), 40))], green);
  add([...range(main ? 8 : 6, (k) => { const a = (k / (main ? 8 : 6)) * Math.PI * 2 + 0.2; return out(rod(at(R * (q - 0.045), a, f + 0.02), at(R * (q - 0.045), a, f + 0.028), 0.0055, 0.0055, 6)); }), ...range(main ? 20 : 12, (k) => { const a = (k / (main ? 20 : 12)) * Math.PI * 2; return out(rod(at(R * 0.89, a, hw * 0.68), at(R * 0.89, a, hw * 0.8), 0.005, 0.0045, 6)); })], steel, true);
  add([strip(lathe([[rim * 0.99, -hw * 0.8], [rim * 0.99, hw * 0.1], [0.001, hw * 0.1]], 40).rotateY((s * Math.PI) / 2))], pit);
  // (the twin nose wheels' inner sides, seen past each other: a plain dished disc round the axle)
  if (!main) add([strip(lathe([[rim * 1.01, hw * 0.8], [rim * 0.95, hw * 0.78], [rim * 0.93, hw * 0.4], [rim * 0.55, hw * 0.26], [rim * 0.46, hw * 0.3], [rim * 0.44, hw * 0.62], [0.001, hw * 0.63]], 44).rotateY((-s * Math.PI) / 2))], green);
}
