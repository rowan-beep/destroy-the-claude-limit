// The F-15EX's wheel bays: openings cut in the belly under the bay doors, and the bays behind them, lined and
// framed, with their pipes, boxes and the jack that folds the leg (as the animated 3D model's bays have them, seen
// with its doors open: light grey, arched frames across the main bays' roofs, a grille on the inner wall, the nose bay
// a plain trough with two ridges along its roof).
//
// The skin cut out of each opening is kept and shown whenever the door over it is shut (gear.ts hides a door that
// has shut flush, and a door of a leg that is up): so the belly looks as before with the doors shut.
// The same piece of skin is the door's outer face (shellDoor), so a door is curved like the belly it closes, wears its
// paint, and swings shut flush. Each hangs on the hinge line, slants and all, that the 3D model's door turns about in its
// animation, and opens by the model's angle.
// The light far model is built without any of this (its belly stays whole, its doors are flat plates).
//
// GUESS: the frames', pipes' and boxes' sizes and places, judged by eye off the model, to about 3 cm. The bays' depth
// is what the jet has room for: up to the intake ducts' floors over the main bays, up to under the cockpit floor
// over the nose bay.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { P2, join, strip, tube, roundBox, modelDensity } from './kit';
import { doorRod } from './gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** a side of a cutting box: what has n . p < d is inside */
export type Plane = { n: THREE.Vector3; d: number };
const below = (n: THREE.Vector3, d: number): Plane => ({ n, d });
/** the box x0..x1, y0..y1, z0..z1 as planes */
export const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Plane[] => [
  below(V(-1, 0, 0), -x0), below(V(1, 0, 0), x1), below(V(0, -1, 0), -y0), below(V(0, 1, 0), y1), below(V(0, 0, -1), -z0), below(V(0, 0, 1), z1),
];

/** is all of `g` outside one of the planes? By the box round its points, with a hair to spare. */
function clearOf(g: THREE.BufferGeometry, planes: Plane[]): boolean {
  const b = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);
  if (b.isEmpty()) return false;
  return planes.some((p) => (p.n.x > 0 ? b.min.x : b.max.x) * p.n.x + (p.n.y > 0 ? b.min.y : b.max.y) * p.n.y + (p.n.z > 0 ? b.min.z : b.max.z) * p.n.z > p.d + 1e-5);
}

/**
 * Take what lies inside every plane out of `g` (its own attributes kept, its morph targets too, new edges clean); returns
 * the piece.
 */
export function cut(g: THREE.BufferGeometry, planes: Plane[]): THREE.BufferGeometry | null {
  // (a morph target's attribute is carried as one more attribute, named '@key@i')
  if (clearOf(g, planes)) return null;
  const names = [...Object.keys(g.attributes), ...Object.entries(g.morphAttributes).flatMap(([k, list]) => list.map((_, i) => `@${k}@${i}`))];
  const attrs = names.map((n) => (n[0] === '@' ? (g.morphAttributes as Record<string, THREE.BufferAttribute[]>)[n.split('@')[1]][+n.split('@')[2]] : g.attributes[n]) as THREE.BufferAttribute);
  const sizes = attrs.map((a) => a.itemSize);
  const at = names.indexOf('position');
  const po = sizes.slice(0, at).reduce((a, b) => a + b, 0);
  const row = (i: number): number[] => {
    const r: number[] = [];
    for (let k = 0; k < attrs.length; k++) for (let c = 0; c < sizes[k]; c++) r.push(attrs[k].getComponent(i, c));
    return r;
  };
  const side = (r: number[], p: Plane) => r[po] * p.n.x + r[po + 1] * p.n.y + r[po + 2] * p.n.z - p.d;
  const keep: number[] = [], add: number[][] = [], out: number[][] = [];
  const n = g.index ? g.index.count : attrs[0].count;
  const ix = (i: number) => (g.index ? g.index.getX(i) : i);
  const fan = (poly: number[][], to: number[][]) => {
    for (let i = 1; i + 1 < poly.length; i++) to.push(poly[0], poly[i], poly[i + 1]);
  };
  let hit = false;
  // (most of the skin is nowhere near: which planes each corner is outside of, one bit each, worked out once a corner;
  // a triangle with all three outside one plane is left alone)
  const off = new Uint8Array(attrs[at].count);
  for (let i = 0; i < off.length; i++) {
    const x = attrs[at].getX(i), y = attrs[at].getY(i), z = attrs[at].getZ(i);
    for (let k = 0; k < planes.length; k++) if (x * planes[k].n.x + y * planes[k].n.y + z * planes[k].n.z >= planes[k].d) off[i] |= 1 << k;
  }
  for (let i = 0; i < n; i += 3) {
    const i0 = ix(i), i1 = ix(i + 1), i2 = ix(i + 2);
    if (off[i0] & off[i1] & off[i2]) {
      keep.push(i0, i1, i2);
      continue;
    }
    const ids = [i0, i1, i2];
    hit = true;
    let poly = ids.map(row);
    for (const p of planes) {
      const inside: number[][] = [], outside: number[][] = [];
      for (let a = 0; a < poly.length; a++) {
        const A = poly[a], B = poly[(a + 1) % poly.length], da = side(A, p), db = side(B, p);
        (da < 0 ? inside : outside).push(A);
        if (da < 0 !== db < 0) {
          const t = da / (da - db), M = A.map((x, c) => x + (B[c] - x) * t);
          inside.push(M);
          outside.push(M);
        }
      }
      if (outside.length > 2) fan(outside, add);
      poly = inside;
      if (poly.length < 3) break;
    }
    if (poly.length > 2) fan(poly, out);
  }
  if (!hit) return null;
  const pack = (rows: number[][], geo: THREE.BufferGeometry, base: THREE.BufferAttribute[] | null) => {
    let o = 0;
    names.forEach((name, k) => {
      const s = sizes[k], old = base ? base[k].count : 0;
      const arr = new Float32Array((old + rows.length) * s);
      if (base && base[k].array instanceof Float32Array && !(base[k] as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) arr.set(base[k].array);
      else for (let i = 0; i < old; i++) for (let c = 0; c < s; c++) arr[i * s + c] = base![k].getComponent(i, c);
      rows.forEach((r, i) => { for (let c = 0; c < s; c++) arr[(old + i) * s + c] = r[o + c]; });
      o += s;
      const a = new THREE.BufferAttribute(arr, s);
      if (name[0] !== '@') geo.setAttribute(name, a);
      else {
        const [, key, i] = name.split('@');
        ((geo.morphAttributes as Record<string, THREE.BufferAttribute[]>)[key] ??= [])[+i] = a;
      }
    });
  };
  const first = attrs[0].count;
  pack(add, g, attrs);
  g.setIndex([...keep, ...add.map((_, i) => first + i)]);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  if (!out.length) return null;
  const piece = new THREE.BufferGeometry();
  piece.morphTargetsRelative = g.morphTargetsRelative;
  pack(out, piece, null);
  piece.setIndex(out.map((_, i) => i));
  return piece;
}

/**
 * A group in sight exactly when gear.ts would hide it: put in a door's hideWhenUp, it shows while that door is out of
 * sight (shut flush, or with the gear up). Clones keep the turn.
 */
export class ShutOnly extends THREE.Group {
  shown = true;
  constructor() {
    super();
    Object.defineProperty(this, 'visible', { get: () => this.shown, set: (x: boolean) => { this.shown = !x; }, configurable: true, enumerable: true });
  }
  override copy(src: THREE.Object3D, recursive?: boolean): this {
    super.copy(src, recursive);
    if (src instanceof ShutOnly) this.shown = src.shown;
    return this;
  }
}

/**
 * Rays straight up or down through meshes that all stand in one frame, fast. Each mesh's triangles are sorted once onto a
 * grid in plan, and a ray is tested (by three.js itself, so with the very same result) only against those over its cell.
 * Testing every ray against the whole jet, some 900 rays on 800 000 triangles, took 10 s each time the jet was built.
 */
export class PlanProbe {
  /** cell size (m) */
  private static readonly CELL = 0.1;
  /** each mesh's stand-ins, one a cell: the mesh with only the triangles over that cell */
  private bins = new Map<THREE.Mesh, Map<number, THREE.Mesh>>();

  /** only rays in x0..x1, z0..z1 (the meshes' own frame) may be asked for */
  constructor(private meshes: THREE.Mesh[], private x0: number, private x1: number, private z0: number, private z1: number) {}

  private key(x: number, z: number): number {
    const c = PlanProbe.CELL;
    return Math.floor((x - this.x0) / c) * 4096 + Math.floor((z - this.z0) / c);
  }

  private bin(m: THREE.Mesh): Map<number, THREE.Mesh> {
    const g = m.geometry, c = PlanProbe.CELL, pad = 1e-5;
    const n = g.index ? g.index.count : g.attributes.position.count;
    const lists = new Map<number, number[]>();
    const p = new THREE.Vector3();
    // (each corner as a ray test sees it: moved by its morph targets)
    const count = g.attributes.position.count, px = new Float64Array(count), pz = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      m.getVertexPosition(i, p);
      px[i] = p.x;
      pz[i] = p.z;
    }
    for (let i = 0; i + 2 < n; i += 3) {
      const a = g.index ? g.index.getX(i) : i, b = g.index ? g.index.getX(i + 1) : i + 1, d = g.index ? g.index.getX(i + 2) : i + 2;
      const xa = Math.max(this.x0, Math.min(px[a], px[b], px[d]) - pad), xb = Math.min(this.x1, Math.max(px[a], px[b], px[d]) + pad);
      if (!(xa <= xb)) continue;
      const za = Math.max(this.z0, Math.min(pz[a], pz[b], pz[d]) - pad), zb = Math.min(this.z1, Math.max(pz[a], pz[b], pz[d]) + pad);
      if (!(za <= zb)) continue;
      const j1 = Math.floor((xb - this.x0) / c), k1 = Math.floor((zb - this.z0) / c);
      for (let j = Math.floor((xa - this.x0) / c); j <= j1; j++) for (let k = Math.floor((za - this.z0) / c); k <= k1; k++) {
        const q = j * 4096 + k, l = lists.get(q);
        if (l) l.push(a, b, d);
        else lists.set(q, [a, b, d]);
      }
    }
    const out = new Map<number, THREE.Mesh>();
    if (g.boundingSphere === null) g.computeBoundingSphere();
    for (const [q, l] of lists) {
      const h = new THREE.BufferGeometry();
      h.setAttribute('position', g.attributes.position);
      h.morphAttributes = g.morphAttributes;
      h.morphTargetsRelative = g.morphTargetsRelative;
      h.setIndex(l);
      h.boundingSphere = g.boundingSphere;
      h.boundingBox = g.boundingBox;
      const o = new THREE.Mesh(h, Array.isArray(m.material) ? m.material[g.groups[0]?.materialIndex ?? 0] : m.material);
      o.morphTargetInfluences = m.morphTargetInfluences;
      o.matrixWorld = m.matrixWorld;
      out.set(q, o);
    }
    return out;
  }

  /** what `ray` (vertical in the meshes' frame, at x, z there) hits, nearest first */
  hits(ray: THREE.Raycaster, x: number, z: number): THREE.Intersection[] {
    const q = this.key(x, z), near: THREE.Mesh[] = [];
    for (const m of this.meshes) {
      let b = this.bins.get(m);
      if (!b) this.bins.set(m, (b = this.bin(m)));
      const o = b.get(q);
      if (o) near.push(o);
    }
    return ray.intersectObjects(near, false);
  }

  /** a mesh's geometry has changed: sort it again before the next ray */
  changed(m: THREE.Mesh): void {
    this.bins.delete(m);
  }
}

/** darker the further in it is: colours by height from y0 (the opening) to y1 (the roof) */
function shade(g: THREE.BufferGeometry, y0: number, y1: number): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0))), s = 1 - 0.6 * k;
    c.set([s, s, s * 0.98], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** a trough along z: `sec` from one edge of the opening up over the roof to the other, its ends closed down to `floor` */
function trough(sec: (z: number) => P2[], zs: number[], floor: (z: number) => P2[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const S = zs.map(sec), n = S[0].length;
  const q = (a: P2, za: number, b: P2, zb: number, c: P2, zc: number) => pos.push(a[0], a[1], za, b[0], b[1], zb, c[0], c[1], zc);
  for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j + 1 < n; j++) {
    q(S[i][j], zs[i], S[i + 1][j], zs[i + 1], S[i][j + 1], zs[i]);
    q(S[i][j + 1], zs[i], S[i + 1][j], zs[i + 1], S[i + 1][j + 1], zs[i + 1]);
  }
  // the ends: the section closed along the skin (`floor`, from its last point back to its first), so the cap reaches
  // down to the belly's curve everywhere
  for (const e of [0, zs.length - 1]) {
    const poly = [...S[e], ...floor(zs[e])];
    const tris = THREE.ShapeUtils.triangulateShape(poly.map(([x, y]) => new THREE.Vector2(x, y)), []);
    for (const [a, b, c] of tris) q(poly[a], zs[e], poly[b], zs[e], poly[c], zs[e]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A frame across a trough at z: a flange `depth` deep standing in from the section's walls and roof (each point moved in
 * along the mean of its two sides' inward normals), `t` thick, with its inner edge closed. The lips are left out.
 */
export function frame(sec: P2[], z: number, depth: number, t: number): THREE.BufferGeometry {
  // (the whole section: up one wall, over the roof, down the other)
  const P = sec;
  const n = P.length;
  // the bay's middle, low down: inward is toward it
  const cx = (P[0][0] + P[n - 1][0]) / 2, cy = Math.min(P[0][1], P[n - 1][1]);
  const segN = (a: P2, b: P2): [number, number] => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    let nx = -dy / l, ny = dx / l;
    const mx = (a[0] + b[0]) / 2 - cx, my = (a[1] + b[1]) / 2 - cy;
    if (nx * mx + ny * my > 0) [nx, ny] = [-nx, -ny];
    return [nx, ny];
  };
  const Q: P2[] = P.map((p, i) => {
    const a = i > 0 ? segN(P[i - 1], p) : null, b = i + 1 < n ? segN(p, P[i + 1]) : null;
    let nx = (a?.[0] ?? 0) + (b?.[0] ?? 0), ny = (a?.[1] ?? 0) + (b?.[1] ?? 0);
    const l = Math.hypot(nx, ny) || 1;
    nx /= l; ny /= l;
    // (a sharp corner: the flange keeps its depth from both sides)
    const k = a && b ? Math.min(1.8, 1 / Math.max(0.55, nx * a[0] + ny * a[1])) : 1;
    return [p[0] + nx * depth * k, p[1] + ny * depth * k];
  });
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i + 1 < n; i++) {
    for (const zz of [z - t / 2, z + t / 2]) quad([P[i][0], P[i][1], zz], [P[i + 1][0], P[i + 1][1], zz], [Q[i + 1][0], Q[i + 1][1], zz], [Q[i][0], Q[i][1], zz]);
    quad([Q[i][0], Q[i][1], z - t / 2], [Q[i + 1][0], Q[i + 1][1], z - t / 2], [Q[i + 1][0], Q[i + 1][1], z + t / 2], [Q[i][0], Q[i][1], z + t / 2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return strip(g);
}

/** a piecewise straight line through [z, value] points */
const line = (pts: P2[]) => (z: number): number => {
  let i = 1;
  while (i + 1 < pts.length && z > pts[i][0]) i++;
  const [a, b] = [pts[i - 1], pts[i]];
  return a[1] + ((b[1] - a[1]) * Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0]))));
};

/**
 * A bay door, right side (the left one mirrored): the hinge line from a to b (shut or open, it stays put), how far it
 * opens about that line (deg, right-handed from a to b for `turn` 1), and the patch of belly it closes: between z0 and z1,
 * from the hinge's edge `near` to the far edge, both as [z, x] points.
 * Hinges and angles: the 3D model's, from its animation, exactly. The patches: the model's open doors, turned shut (their
 * edges to about 2 cm).
 */
export interface DoorDef { a: [number, number, number]; b: [number, number, number]; open: number; turn: 1 | -1; z0: number; z1: number; near: P2[]; far: P2[] }
const SPLIT = 0.73; // where the two bay doors meet
export const DOORS15: Record<'outer' | 'inner' | 'leg' | 'noseBay' | 'noseLeg', DoorDef> = {
  // the outer bay door, its rear corner cut away for the leg
  outer: { a: [1.326, -0.798, 0.3], b: [1.353, -0.803, 1.3], open: 96.7, turn: 1, z0: 0.25, z1: 1.36, near: [[0.25, 1.33], [0.97, 1.345], [1.335, 1.085], [1.36, 1.075]], far: [[0.25, SPLIT], [1.36, SPLIT]] },
  // the inner one, hung on the wall of the trough between the trunks, which runs in toward the tail
  inner: { a: [0.401, -0.726, 0.3], b: [0.228, -0.618, 1.3], open: 58, turn: -1, z0: 0.25, z1: 1.36, near: [[0.25, 0.41], [1.36, 0.218]], far: [[0.25, SPLIT], [1.36, SPLIT]] },
  // the leg's, pointed when open, longer ahead of the leg
  leg: { a: [0.719, -0.822, 1.4], b: [0.839, -0.82, 2.32], open: 88.7, turn: -1, z0: 1.36, z1: 2.262, near: [[1.36, 0.714], [2.262, 0.832]], far: [[1.36, 1.055], [1.427, 1.105], [1.826, 1.33], [2.262, 1.29]] },
  // the nose bay's, hinged along its left side (it opens 76.8 degrees on the model, whose wheel fork cuts through its edge
  // on the way past: 9 more let ours by)
  noseBay: { a: [-0.213, -0.551, -5.5], b: [-0.213, -0.539, -4.2], open: 86, turn: -1, z0: -5.575, z1: -4.167, near: [[-5.575, -0.207], [-4.167, -0.207]], far: [[-5.575, 0.19], [-4.167, 0.19]] },
  // the nose leg's, hinged across its rear end
  noseLeg: { a: [-0.2, -0.551, -3.264], b: [0.2, -0.551, -3.264], open: 105.1, turn: -1, z0: -4.167, z1: -3.245, near: [[-4.167, -0.172], [-3.245, -0.172]], far: [[-4.167, 0.172], [-3.245, 0.172]] },
};

/** Hang `leg`'s door on its hinge line (s -1: mirrored to the left): its open pose is the pivot unturned. */
export function hangDoor(leg: GearLeg, d: DoorDef, s: 1 | -1): void {
  const a = V(s * d.a[0], d.a[1], d.a[2]), b = V(s * d.b[0], d.b[1], d.b[2]);
  leg.pivot.position.addVectors(a, b).multiplyScalar(0.5);
  leg.axis.subVectors(b, a).normalize();
  // (mirrored, it turns the other way round)
  leg.retractDeg = -d.open * d.turn * s;
}

export interface BayDoors {
  /** the nose: the leg's door and the bay door ahead of it */
  noseLeg: GearLeg;
  noseBay: GearLeg;
  /** each main (left, right): the leg's door, the outer bay door and the inner one */
  mainLeg: [GearLeg, GearLeg];
  mainBay: [GearLeg, GearLeg];
  mainInner: [GearLeg, GearLeg];
  /** the nose leg door's number plate */
  digits: THREE.Material;
}

/** a number plate's picture: what part of the square it fills */
export const DIGITS_UV = [0, 0.3, 1, 0.5] as const;

/**
 * What a door is made of besides its skin, in the body's frame with the door shut: the tray inside it (a thin flange
 * round the edge, the thicker panel in from it, low ribs across), and a way to stand things on it.
 */
class Shell {
  private readonly sec = new Map<number, { x: number[]; l: number[] }>();
  constructor(private readonly d: DoorDef, private readonly s: number, private readonly y: (x: number, z: number) => number) {}
  private at(z: number) {
    let c = this.sec.get(z);
    if (!c) {
      const near = line(this.d.near)(z), far = line(this.d.far)(z), x: number[] = [], l: number[] = [];
      for (let i = 0; i <= 48; i++) {
        x.push(this.s * (near + ((far - near) * i) / 48));
        l.push(i ? l[i - 1] + Math.hypot(x[i] - x[i - 1], this.y(x[i], z) - this.y(x[i - 1], z)) : 0);
      }
      this.sec.set(z, (c = { x, l }));
    }
    return c;
  }
  /** how wide the door is along its skin at z */
  width(z: number): number { return this.at(z).l[48]; }
  /** the skin's point `u` metres in from the near edge at z */
  p(u: number, z: number): THREE.Vector3 {
    const { x, l } = this.at(z);
    let i = 1;
    while (i < 48 && l[i] < u) i++;
    const k = (u - l[i - 1]) / Math.max(1e-6, l[i] - l[i - 1]), X = x[i - 1] + (x[i] - x[i - 1]) * k;
    return V(X, this.y(X, z), z);
  }
  /** the frame there: across the door (away from the near edge), into the jet, and along */
  frame(u: number, z: number): { p: THREE.Vector3; across: THREE.Vector3; up: THREE.Vector3; along: THREE.Vector3 } {
    const p = this.p(u, z), e = 0.012, w = this.width(z);
    const across = this.p(Math.min(w, u + e), z).sub(this.p(Math.max(0, u - e), z)).normalize();
    const z0 = Math.max(this.d.z0, z - 0.03), z1 = Math.min(this.d.z1, z + 0.03);
    const along = V(p.x, this.y(p.x, z1), z1).sub(V(p.x, this.y(p.x, z0), z0)).normalize();
    const up = V(0, 0, 0).crossVectors(along, across).normalize();
    if (up.y < 0) up.negate();
    return { p, across, up, along };
  }
  /** `g`, drawn with x across, y into the jet and z along the door, stood on the skin at (u, z), `h` in from it */
  on(g: THREE.BufferGeometry, u: number, z: number, h = 0): THREE.BufferGeometry {
    const { p, across, up, along } = this.frame(u, z);
    const ax = V(0, 0, 0).crossVectors(up, along).normalize();
    if (ax.dot(across) < 0) g.scale(-1, 1, 1);
    const m = new THREE.Matrix4().makeBasis(ax, up, along).setPosition(p.addScaledVector(up, h));
    g.applyMatrix4(m);
    // (a mirrored piece: its faces turned back round)
    if (ax.dot(across) < 0) flip(g);
    return strip(g);
  }
  /** the tray: `ribs` at these z, `bulk` how deep the panel is, `rim` how wide the flange is along the hinge */
  tray(ribs: number[], bulk = 0.026, rim = 0.03): THREE.BufferGeometry {
    const { z0, z1 } = this.d;
    const zs: P2[] = [[z0, 0.001], [z0 + 0.003, 0.01], [z0 + 0.03, 0.01], [z0 + 0.044, bulk]];
    const inner: P2[] = Array.from({ length: 7 }, (_, i): P2 => [z0 + 0.044 + ((z1 - z0 - 0.088) * (i + 1)) / 8, bulk]);
    for (const r of ribs) inner.push([r - 0.016, bulk], [r - 0.01, bulk + 0.012], [r + 0.01, bulk + 0.012], [r + 0.016, bulk]);
    inner.sort((a, b) => a[0] - b[0]);
    zs.push(...inner.filter(([z, h]) => h > bulk || !ribs.some((r) => Math.abs(z - r) < 0.0155)), [z1 - 0.044, bulk], [z1 - 0.03, 0.01], [z1 - 0.003, 0.01], [z1, 0.001]);
    const rows = (w: number): P2[] => [[0, 0.001], [0.003, 0.01], [rim, 0.01], [rim + 0.014, 9], ...Array.from({ length: 7 }, (_, i): P2 => [rim + 0.014 + ((w - rim - 0.058) * (i + 1)) / 8, 9]), [w - 0.044, 9], [w - 0.03, 0.01], [w - 0.003, 0.01], [w, 0.001]];
    const pos: number[] = [], idx: number[] = [];
    const M = rows(1).length;
    for (const [z, hz] of zs) for (const [u, hu] of rows(this.width(z))) {
      const { p, up } = this.frame(u, z);
      // (the ribs stop at the flange)
      pos.push(...p.addScaledVector(up, Math.min(hz, hu)).toArray());
    }
    for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j + 1 < M; j++) {
      const q = i * M + j;
      idx.push(q, q + M, q + 1, q + 1, q + M, q + M + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mid = Math.floor(zs.length / 2) * M + (M >> 1);
    if (g.attributes.normal.getY(mid) < 0) flip(g);
    return strip(toCreasedNormals(g, 0.45));
  }
}

/** turn a geometry's faces round */
function flip(g: THREE.BufferGeometry): void {
  if (g.index) {
    const ix = g.index;
    for (let i = 0; i + 2 < ix.count; i += 3) {
      const a = ix.getX(i);
      ix.setX(i, ix.getX(i + 1));
      ix.setX(i + 1, a);
    }
  }
  const n = g.attributes.normal as THREE.BufferAttribute | undefined;
  if (n) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
}

/**
 * Heights straight up through `solid`, in the body frame, of every face that looks down (or has two sides): what a ray from
 * below would meet. Binned once, so the many samples the bays and doors take cost next to nothing.
 */
function heights(solid: THREE.Mesh[], box3: THREE.Box3): (x: number, z: number, from: number) => number[] {
  const C = 0.04, bins = new Map<number, number[]>(), T: number[] = [];
  const key = (i: number, k: number) => i * 4096 + k;
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
  for (const m of solid) {
    const g = m.geometry, p = g.attributes.position as THREE.BufferAttribute, ix = g.index, n = ix ? ix.count : p.count;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!box3.intersectsBox(g.boundingBox!)) continue;
    const two = (m.material as THREE.Material).side !== THREE.FrontSide;
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(p, ix ? ix.getX(i) : i);
      b.fromBufferAttribute(p, ix ? ix.getX(i + 1) : i + 1);
      c.fromBufferAttribute(p, ix ? ix.getX(i + 2) : i + 2);
      const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x), z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
      if (x1 < box3.min.x || x0 > box3.max.x || z1 < box3.min.z || z0 > box3.max.z || Math.min(a.y, b.y, c.y) > box3.max.y) continue;
      const det = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      // (the face's normal points down when this is positive)
      if (Math.abs(det) < 1e-12 || (det < 0 && !two)) continue;
      const t = T.length;
      T.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, det);
      for (let q = Math.floor((Math.max(x0, box3.min.x) - box3.min.x) / C); q <= Math.floor((Math.min(x1, box3.max.x) - box3.min.x) / C); q++) {
        for (let k = Math.floor((Math.max(z0, box3.min.z) - box3.min.z) / C); k <= Math.floor((Math.min(z1, box3.max.z) - box3.min.z) / C); k++) {
          const l = bins.get(key(q, k));
          if (l) l.push(t);
          else bins.set(key(q, k), [t]);
        }
      }
    }
  }
  return (x, z, from) => {
    const out: number[] = [];
    for (const t of bins.get(key(Math.floor((x - box3.min.x) / C), Math.floor((z - box3.min.z) / C))) ?? []) {
      const ax = T[t], ay = T[t + 1], az = T[t + 2], bx = T[t + 3] - ax, bz = T[t + 5] - az, cx = T[t + 6] - ax, cz = T[t + 8] - az, d = T[t + 9];
      const u = ((x - ax) * cz - cx * (z - az)) / d, w = (bx * (z - az) - (x - ax) * bz) / d;
      if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      const y = ay + (T[t + 4] - ay) * u + (T[t + 7] - ay) * w;
      if (y > from) out.push(y);
    }
    return out.sort((p, q) => p - q);
  };
}

/** The bays, and their openings cut in the skin. Call after the gear, its doors and the ducts are done. */
export function buildBays15(v: AirframeVisual, doors: BayDoors): void {
  if (modelDensity() < 1) return;
  v.root.updateMatrixWorld(true);
  const inv = v.body.matrixWorld.clone().invert();
  const rel = new THREE.Matrix4(), I = new THREE.Matrix4();
  // what moves with the gear is not skin
  const skip = new Set<THREE.Object3D>();
  for (const g of v.gear) {
    g.pivot.traverse((o) => skip.add(o));
    for (const h of g.hideWhenUp) h.traverse((o) => skip.add(o));
  }
  const skins: THREE.Mesh[] = [], solid: THREE.Mesh[] = [];
  v.body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || skip.has(m) || !m.geometry?.getAttribute('position')) return;
    rel.multiplyMatrices(inv, m.matrixWorld);
    if (!rel.equals(I)) return;
    solid.push(m);
    // (the blade antennas on the centre line stand on the skin, their swept tips over the nose bay's door: they stay whole)
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    const thin = m.geometry.boundingBox!.max.x - m.geometry.boundingBox!.min.x < 0.06;
    if (m.geometry.groups.length <= 1 && !thin) skins.push(m);
  });

  // heights straight up: the belly's skin at (x, z), and the first thing above `from` (the duct's floor)
  // (the two stretches of belly with bays in them)
  const mainAt = heights(solid, new THREE.Box3(V(-1.45, -1, 0.1), V(1.45, 0.4, 2.45)));
  const noseAt = heights(solid, new THREE.Box3(V(-0.3, -1, -5.7), V(0.3, 0.4, -3.1)));
  const hits = (x: number, z: number, from: number) => (z > 0 ? mainAt : noseAt)(x, z, from);
  // (under the belly hang an antenna and a light or two: the skin is the first thing above them)
  const skinY = (x: number, z: number) => hits(x, z, z > 0 ? -0.9 : -0.62)[0] ?? -0.84;
  // (from above the trunks' lower skins, a few cm over the belly: the first thing then is the duct's floor)
  // (nor the intake trunk's own skin, whose inner wall crosses the wheel's bay until it is cut away below)
  const trunk = (m: THREE.Mesh) => v.inletMorphs.includes(m) && !!m.geometry.getAttribute('skin');
  const ductAt = heights(solid.filter((m) => !trunk(m)), new THREE.Box3(V(-1.45, -1, 0.1), V(1.45, 0.4, 2.45)));
  const roofY = (x: number, z: number, cap: number) => Math.min(cap, (ductAt(x, z, Math.max(-0.62, skinY(x, z) + 0.03))[0] ?? 9) - 0.035);

  // the openings: the skin cut out of each, and a piece kept to show while its door is shut; the outermost layer of it
  // is the door's outer face as well
  const open = (d: DoorDef, s: number, [top, slope]: P2, door: GearLeg, y: (x: number, z: number) => number, trim: (sh: Shell) => [THREE.BufferGeometry, THREE.Material][]) => {
    // the patch as planes: its two ends, each straight stretch of its two edges, and nothing over top + slope |x|
    const planes: Plane[] = [below(V(0, -1, 0), 0.97), below(V(-s * slope, 1, 0), top), below(V(0, 0, -1), -d.z0), below(V(0, 0, 1), d.z1)];
    const side = d.near[0][1] < d.far[0][1] ? 1 : -1;
    for (const [pts, out] of [[d.near, -side], [d.far, side]] as const) for (let i = 0; i + 1 < pts.length; i++) {
      const [za, xa] = pts[i], [zb, xb] = pts[i + 1];
      const n = V(s * out * (zb - za), 0, -out * (xb - xa)).normalize();
      planes.push({ n, d: n.x * s * xa + n.z * za });
    }
    const sh = new Shell(d, s, y);
    // the door is drawn shut, in the body's frame, and turned open about its hinge
    const turn = new THREE.Quaternion().setFromAxisAngle(door.axis, (-door.retractDeg * Math.PI) / 180);
    const hang = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const o = new THREE.Mesh(g, m);
      o.quaternion.copy(turn);
      o.position.copy(door.pivot.position).negate().applyQuaternion(turn);
      o.castShadow = o.receiveShadow = true;
      door.pivot.add(o);
    };
    door.pivot.clear();
    const plug = new ShutOnly();
    const outer = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const m of skins) {
      const piece = cut(m.geometry, planes);
      if (!piece) continue;
      piece.computeBoundingSphere();
      piece.computeBoundingBox();
      const p = new THREE.Mesh(piece, m.material);
      // (a piece of the intake's skin, which tilts by morphing: it tilts with it)
      if (v.inletMorphs.includes(m)) v.inletMorphs.push(p);
      p.castShadow = m.castShadow;
      p.receiveShadow = true;
      plug.add(p);
      // (the trunks' own skins run on a few cm inside the belly: those are not the door's)
      const c = piece.boundingBox!.getCenter(V(0, 0, 0));
      if (!v.inletMorphs.includes(p) && piece.boundingBox!.min.y < y(c.x, c.z) + 0.012) {
        const mat = m.material as THREE.Material;
        const l = outer.get(mat);
        if (l) l.push(piece);
        else outer.set(mat, [piece]);
      }
    }
    // (one piece to a paint: visual.ts then leaves them alone, and the paint, laid on by the skin's direction, stays as it
    // is on the shut belly)
    for (const [mat, l] of outer) hang(l.length > 1 ? mergeGeometries(l, false)! : l[0], mat);
    for (const [g, m] of trim(sh)) hang(g, m);
    v.body.add(plug);
    door.hideWhenUp.push(plug);
  };

  const inside = new THREE.MeshStandardMaterial({ color: 0xdfe0dd, roughness: 0.6, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3d3f, roughness: 0.55, metalness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8e9294, roughness: 0.45, metalness: 0.6 });
  // the hinges, only where the 3D model has them: a long rail of knuckles down the bay doors' whole hinge edge, two pairs of
  // lugs on each of the others. (GUESS: their sizes, by eye off the model, to about 1 cm)
  const rail = (sh: Shell, d: DoorDef, s: number): THREE.BufferGeometry[] => {
    const a = V(s * d.a[0], d.a[1], d.a[2]), b = V(s * d.b[0], d.b[1], d.b[2]);
    const z0 = d.z0 + 0.03, z1 = Math.min(d.z1, d.near.length > 2 ? d.near[1][0] : d.z1) - 0.03, n = Math.floor((z1 - z0) / 0.07), step = (z1 - z0) / n;
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
    return Array.from({ length: n }, (_, k) => k).flatMap((k) => {
      const z = z0 + step * (k + 0.5), c = a.clone().lerp(b, (z - a.z) / (b.z - a.z));
      return [strip(new THREE.CylinderGeometry(0.011, 0.011, step - 0.01, 10).applyQuaternion(q).translate(c.x, c.y, c.z)), sh.on(new THREE.BoxGeometry(0.03, 0.005, step - 0.01), 0.018, z, 0.012)];
    });
  };
  const lugs = (sh: Shell, d: DoorDef): THREE.BufferGeometry[] => [0.28, 0.72].flatMap((f) => {
    const z = d.z0 + (d.z1 - d.z0) * f;
    return [
      sh.on(new THREE.BoxGeometry(0.05, 0.004, 0.06), 0.03, z, 0.012),
      ...[-0.016, 0.016].map((e) => sh.on(new THREE.BoxGeometry(0.04, 0.032, 0.006), 0.024, z + e, 0.028)),
      sh.on(new THREE.CylinderGeometry(0.0065, 0.0065, 0.046, 8).rotateX(Math.PI / 2), 0.014, z, 0.036),
    ];
  });
  const bayMat = new THREE.MeshStandardMaterial({ color: 0xc3c6c3, roughness: 0.78, metalness: 0.05, vertexColors: true, side: THREE.DoubleSide });
  const metal = new THREE.MeshStandardMaterial({ color: 0x9a9e9b, roughness: 0.5, metalness: 0.45 });
  const hose = new THREE.MeshStandardMaterial({ color: 0x2b2d2e, roughness: 0.7, metalness: 0.1 });
  const grille = new THREE.MeshStandardMaterial({ color: 0x5d615f, roughness: 0.6, metalness: 0.3 });

  // --- the main bays: the wheel's, under the duct, and the leg's behind it, each as wide as its opening
  const { outer, inner, leg } = DOORS15;
  const MZ0 = outer.z0 - 0.008, MZ1 = outer.z1 - 0.002, LZ1 = leg.z1 + 0.006;
  const edge = { in: line(inner.near), out: line(outer.near), legIn: line(leg.near), legOut: line(leg.far) };
  for (const [i, s] of [[0, -1], [1, 1]] as const) {
    // (the leg's door and the bay doors: left first)
    const legDoor = doors.mainLeg[i];
    // measured before the openings are cut
    const N = 17;
    const span = (z: number): [number, number] => (z <= MZ1 + 0.001 ? [edge.in(z) - 0.004, edge.out(z) + 0.004] : [edge.legIn(z) - 0.004, edge.legOut(z) + 0.004]);
    const zs = [MZ0, 0.45, 0.65, 0.85, 0.97, 1.15, 1.335, MZ1, MZ1 + 0.004, 1.43, 1.6, 1.826, 2.05, LZ1];
    const under = new Map<number, P2[]>();
    const S = zs.map((z) => {
      const [a, b] = span(z);
      // (five points up to the duct's inner side, where the roof steps down, the same ones at every station; in the leg's bay
      // they run straight across)
      const K = 4, wheel = z <= MZ1 + 0.001;
      const xs = Array.from({ length: N }, (_, k) => (!wheel ? a + ((b - a) * k) / (N - 1) : k <= K ? a + ((0.655 - a) * k) / K : 0.69 + ((b - 0.69) * (k - K - 1)) / (N - K - 2)));
      // (the lowest of the duct's floor round each point, so that it never pokes through between them)
      const zr = wheel ? [Math.max(MZ0, z - 0.09), z, Math.min(MZ1, z + 0.09)] : [z];
      const roof = xs.map((x, k) => {
        const x0 = (x + (xs[k - 1] ?? x)) / 2, x1 = (x + (xs[k + 1] ?? x)) / 2;
        return Math.min(...zr.flatMap((q) => [x0, x, x1].map((e) => roofY(s * e, q, -0.3))));
      });
      // (the walls end a little over the skin, behind the doors' hinges; the ends right on it: no daylight under them)
      const pts: P2[] = [[a, skinY(s * a, z) + 0.004]];
      xs.forEach((x, k) => pts.push([x, roof[k]]));
      pts.push([b, skinY(s * b, z) + 0.004]);
      under.set(z, Array.from({ length: 59 }, (_, k) => b - ((b - a) * (k + 1)) / 60).map((x): P2 => [s * x, skinY(s * x, z) + 0.0002]));
      return pts.map(([x, y]): P2 => [s * x, y]);
    });
    const at = new Map(zs.map((z, k) => [z, S[k]]));
    const bits: THREE.BufferGeometry[] = [strip(trough((z) => at.get(z)!, zs, (z) => under.get(z)!))];
    // the step in from the wheel's bay to the leg's is one flat piece whose lower edge runs straight, up to 9 cm off the
    // rounded belly: a strip along the skin closes it
    const step: number[] = [];
    {
      const z = MZ1 + 0.002, [a0, b0] = span(MZ1), [a1, b1] = span(MZ1 + 0.004);
      for (const [x0, x1] of [[a0, a1], [b1, b0]]) {
        const n = Math.max(1, Math.ceil((x1 - x0) / 0.02));
        const at = Array.from({ length: n + 1 }, (_, k) => x0 + ((x1 - x0) * k) / n), y = at.map((x) => skinY(s * x, z) - 0.0003);
        const hi = Math.max(...y) + 0.03;
        for (let k = 0; k < n; k++) {
          const a = s * at[k], b = s * at[k + 1];
          step.push(a, y[k], z, b, y[k + 1], z, b, hi, z, a, y[k], z, b, hi, z, a, hi, z);
        }
      }
    }
    const stepG = new THREE.BufferGeometry();
    stepG.setAttribute('position', new THREE.Float32BufferAttribute(step, 3));
    stepG.computeVertexNormals();
    bits.push(strip(stepG));
    // arched frames across the wheel's bay, and two across the leg's
    for (const z of [0.45, 0.65, 0.85, 1.15, 1.6, 2.05]) bits.push(frame(at.get(z)!, z, 0.028, 0.018));
    const bay = new THREE.Mesh(shade(join(bits), -0.84, -0.4), bayMat);
    bay.receiveShadow = true;
    const parts: [THREE.BufferGeometry, THREE.Material][] = [];
    const p = (x: number, y: number, z: number) => V(s * x, y, z);
    // pipes along the outer wall and up by the roof, hoses along the roof's inner side
    const r0 = (x: number, z: number) => roofY(s * x, z, -0.3);
    const o0 = edge.out(0.6);
    parts.push([join([
      strip(tube([p(o0 - 0.012, -0.62, MZ0), p(o0 - 0.01, -0.6, 0.6), p(o0 - 0.012, -0.62, 0.95)], 0.012, 6, 16)),
      strip(tube([p(o0 - 0.012, -0.55, MZ0), p(o0 - 0.008, -0.54, 0.6), p(o0 - 0.012, -0.55, 0.95)], 0.009, 6, 16)),
      strip(tube([p(0.62, r0(0.62, 0.3) - 0.03, MZ0), p(0.64, r0(0.64, 0.8) - 0.03, 0.8), p(0.62, r0(0.62, 1.3) - 0.03, MZ1)], 0.011, 6, 16)),
    ]), metal]);
    parts.push([join([0.46, 0.5].map((x) => strip(tube([p(x, r0(x, 0.3) - 0.022, MZ0), p(x + 0.01, r0(x + 0.01, 0.8) - 0.022, 0.8), p(x, r0(x, 1.3) - 0.022, MZ1)], 0.009, 6, 16)))), hose]);
    // boxes in the corners the wheel leaves free, the grille on the inner wall at the back, the beam of the leg's bay, and
    // the one across the wheel's bay that the leg's drag brace and jack hang from
    parts.push([join([
      strip(roundBox(0.06, 0.12, 0.12, 0.012).translate(s * (o0 - 0.04), -0.66, 0.34)),
      strip(roundBox(0.06, 0.1, 0.14, 0.012).translate(s * (edge.out(1.2) - 0.03), -0.62, 1.22)),
      strip(roundBox(0.08, 0.12, 0.1, 0.012).translate(s * 0.47, -0.58, 0.31)),
      strip(roundBox(0.42, 0.06, 0.06, 0.012).translate(s * 1.05, -0.33, LZ1 - 0.04)),
      strip(roundBox(0.3, 0.05, 0.05, 0.01).translate(s * 0.9, -0.475, 1.46)),
      ...[0.79, 0.86, 0.915, 1.005].map((x) => strip(roundBox(0.014, 0.1, 0.06, 0.006).translate(s * x, -0.52, 1.473))),
      ...[0.78, 1.03].map((x) => strip(roundBox(0.03, 0.2, 0.04, 0.008).translate(s * x, -0.39, 1.45))),
    ]), metal]);
    parts.push([strip(roundBox(0.02, 0.13, 0.22, 0.008).translate(s * (edge.in(1.18) + 0.012), -0.5, 1.18)), grille]);
    const g = new THREE.Group();
    g.add(bay);
    for (const [geo, m] of parts) {
      const o = new THREE.Mesh(geo, m);
      o.castShadow = o.receiveShadow = true;
      g.add(o);
    }
    v.body.add(g);
    legDoor.hideWhenUp.push(g);
    // the openings: the wheel's under the two bay doors, the leg's under its own door
    open(outer, s, [-0.7, 0], doors.mainBay[i], skinY, (sh) => [[sh.tray([0.45, 0.7, 0.95]), inside], [join(rail(sh, outer, s)), dark]]);
    // (the trough's wall climbs to the inner door's hinge; the stowed tyre lies close along there, so the lining stops short)
    open(inner, s, [-0.4825, -0.31], doors.mainInner[i], skinY, (sh) => [[sh.tray([0.45, 0.65, 0.85, 1.05], 0.026, 0.13), inside], [join(rail(sh, inner, s)), dark]]);
    open(leg, s, [-0.7, 0], legDoor, skinY, (sh) => [
      // (thin: the stowed leg lies 2.5 cm over the skin here)
      [sh.tray([1.7, 2.02], 0.016, 0.09), inside],
      [join([
        ...lugs(sh, leg),
        // the strap its rod's lug stands on, the latch at its point
        sh.on(new THREE.BoxGeometry(0.13, 0.004, 0.035), 0.125, 1.86, 0.019),
        sh.on(new THREE.BoxGeometry(0.075, 0.006, 0.06), sh.width(1.8) - 0.09, 1.8, 0.02),
        ...[-0.014, 0.014].map((e) => sh.on(new THREE.BoxGeometry(0.05, 0.03, 0.006), sh.width(1.8) - 0.09, 1.8 + e, 0.035)),
      ]), steel],
    ]);
    // (the intake trunk's inner wall runs on inside the body, across the wheel's bay: nothing of it belongs in there)
    // (nor of its lower skin, a few cm over the belly, between the bay's front wall and the edge of the opening; from
    // x 1.17 outward it is the lower of the two, and so the jet's skin)
    for (const m of skins) if (trunk(m)) {
      cut(m.geometry, s > 0 ? box(0.2, 0.76, -0.76, -0.29, MZ0 - 0.004, MZ1 + 0.004) : box(-0.76, -0.2, -0.76, -0.29, MZ0 - 0.004, MZ1 + 0.004));
      cut(m.geometry, s > 0 ? box(0.38, 1.15, -1, -0.5, MZ0 - 0.004, outer.z0 + 0.001) : box(-1.15, -0.38, -1, -0.5, MZ0 - 0.004, outer.z0 + 0.001));
    }
    // the leg's door has a rod, from the bay's inner wall to a lug on its face (the model's runs over a small lever on the
    // way. GUESS: straight here)
    {
      const pivot = legDoor.pivot, Pr = V(s * 0.812, -0.6, 1.775), Qr = V(s * 0.848, -0.89, 1.856).sub(pivot.position);
      const rod = new THREE.Mesh(strip(new THREE.LatheGeometry([[0, 0], [0.007, 0], [0.007, 0.3], [0.011, 0.34], [0.011, 0.86], [0.007, 0.9], [0.007, 1], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 10)), metal);
      rod.castShadow = true;
      rod.userData.rodAt = Qr.toArray();
      rod.userData.rodTo = Pr.toArray();
      pivot.add(rod);
      doorRod(rod, pivot);
      const lug = new THREE.Mesh(join([
        ...[-0.012, 0.012].map((e) => strip(new THREE.BoxGeometry(0.05, 0.03, 0.006).translate(Qr.x - s * 0.018, Qr.y, Qr.z + e))),
        strip(new THREE.CylinderGeometry(0.006, 0.006, 0.034, 8).rotateX(Math.PI / 2).translate(Qr.x, Qr.y, Qr.z)),
      ]), metal);
      lug.castShadow = true;
      pivot.add(lug);
      g.add(new THREE.Mesh(strip(roundBox(0.05, 0.03, 0.04, 0.006).translate(s * 0.79, -0.6, 1.775)), metal));
    }
  }

  // --- the nose bay: under the bay door and the leg's door behind it
  {
    const { noseBay, noseLeg } = DOORS15;
    const NZ0 = noseBay.z0 - 0.005, NZ1 = noseBay.z1 - 0.001, NZ2 = noseLeg.z1 + 0.005, N = 7;
    const nunder = new Map<number, P2[]>();
    // (close together, so that the lining's lower edge follows the skin: no daylight between the two along the hinge)
    const zs = [NZ0, -5.42, -5.3, -5.18, -5.06, -4.95, -4.83, -4.71, -4.6, -4.5, -4.4, -4.3, NZ1, NZ1 + 0.003, -4, -3.85, -3.7, -3.55, -3.4, NZ2];
    const S = zs.map((z) => {
      const [a, w] = z <= NZ1 + 0.001 ? [-0.21, 0.194] : [-0.176, 0.176];
      const xs = Array.from({ length: N }, (_, k) => a + ((w - a) * k) / (N - 1));
      const pts: P2[] = [[a, skinY(a, z) + 0.0005]];
      xs.forEach((x, k) => pts.push([x, k === 0 || k === N - 1 ? 0.0 : 0.03]));
      pts.push([w, skinY(w, z) + 0.0005]);
      nunder.set(z, Array.from({ length: 23 }, (_, k) => w - ((w - a) * (k + 1)) / 24).map((x): P2 => [x, skinY(x, z) + 0.0002]));
      return pts;
    });
    const at = new Map(zs.map((z, k) => [z, S[k]]));
    const bits: THREE.BufferGeometry[] = [strip(trough((z) => at.get(z)!, zs, (z) => nunder.get(z)!))];
    for (const z of [-5.3, -4.95, -4.6, -4.3, -3.7]) bits.push(frame(at.get(z)!, z, 0.025, 0.014));
    // two ridges along the roof
    for (const x of [-0.07, 0.07]) bits.push(strip(roundBox(0.03, 0.035, NZ2 - NZ0 - 0.04, 0.008).translate(x, 0.012, (NZ0 + NZ2) / 2)));
    const bay = new THREE.Mesh(shade(join(bits), -0.56, -0.05), bayMat);
    bay.receiveShadow = true;
    const g = new THREE.Group();
    g.add(bay);
    const pipes = join([
      strip(tube([V(0.16, -0.25, NZ0 + 0.02), V(0.165, -0.24, -4.6), V(0.15, -0.26, NZ2 - 0.02)], 0.01, 6, 16)),
      strip(tube([V(-0.16, -0.18, NZ0 + 0.02), V(-0.165, -0.17, -4.6), V(-0.15, -0.19, NZ2 - 0.02)], 0.008, 6, 16)),
      strip(roundBox(0.05, 0.1, 0.16, 0.01).translate(-0.16, -0.32, -5.1)),
      strip(roundBox(0.05, 0.08, 0.12, 0.01).translate(0.16, -0.36, -3.5)),
    ]);
    const o = new THREE.Mesh(pipes, metal);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
    v.body.add(g);
    doors.noseLeg.hideWhenUp.push(g);
    // the bay door: a raised frame and a hose on its inner face (its lining thin: the wheel's fork passes close by it)
    open(noseBay, 1, [-0.45, 0], doors.noseBay, skinY, (sh) => {
      const ring: THREE.BufferGeometry[] = [];
      const [u0, u1, z0, z1] = [0.12, 0.29, -5.32, -4.93];
      for (const u of [u0, u1]) ring.push(sh.on(new THREE.BoxGeometry(0.01, 0.006, z1 - z0), u, (z0 + z1) / 2, 0.023));
      for (const z of [z0, z1]) ring.push(sh.on(new THREE.BoxGeometry(u1 - u0 + 0.01, 0.006, 0.01), (u0 + u1) / 2, z, 0.023));
      const at = (u: number, z: number) => { const c = sh.frame(u, z); return c.p.addScaledVector(c.up, 0.027); };
      // a lip along the hinge, inside the skin with the door shut: it covers the gap the open door leaves under the bay's wall
      for (let k = 0, n = 8, l = noseBay.z1 - noseBay.z0; k < n; k++) ring.push(sh.on(new THREE.BoxGeometry(0.03, 0.003, l / n + 0.001), -0.004, noseBay.z0 + ((k + 0.5) / n) * l, 0.004));
      return [
        [join([sh.tray([], 0.021), ...ring]), inside],
        [join(lugs(sh, noseBay)), steel],
        [strip(tube([at(0.09, -4.9), at(0.1, -4.6), at(0.12, -4.45), at(0.2, -4.42), at(0.24, -4.36)], 0.007, 6, 20)), hose],
      ];
    });
    // the leg's door: a tray stiffened like a ladder, two beams along it, four across, crosses between (the model), and
    // the jet's number on a plate in the bay the model leaves plain (GUESS: that it goes there; photos show it on a nose
    // gear door), hung on two swan-necked arms
    open(noseLeg, 1, [-0.45, 0], doors.noseLeg, skinY, (sh) => {
      const W = sh.width(-3.7), H = 0.036, z0 = noseLeg.z0, z1 = noseLeg.z1;
      const c = (u: number, z: number, h: number) => { const q = sh.frame(u, z); return q.p.addScaledVector(q.up, h); };
      // (a web standing on the door from one place to another, its foot on the skin)
      const web = (ua: number, za: number, ub: number, zb: number, h = H) => {
        const n = 4, a = V(0, 0, 0), T = 0.004, pos: number[] = [], idx: number[] = [];
        for (let k = 0; k <= n; k++) {
          const u = ua + ((ub - ua) * k) / n, z = za + ((zb - za) * k) / n;
          a.copy(c(ub, zb, 0)).sub(c(ua, za, 0));
          const side = V(0, 0, 0).crossVectors(sh.frame(u, z).up, a).normalize().multiplyScalar(T);
          for (const [e, y] of [[-1, 0.004], [-1, h], [1, h], [1, 0.004]]) pos.push(...c(u, z, y).addScaledVector(side, e).toArray());
        }
        for (let k = 0; k < n; k++) for (let e = 0; e < 3; e++) {
          const q = k * 4 + e;
          idx.push(q, q + 1, q + 4, q + 1, q + 5, q + 4);
        }
        idx.push(0, 2, 1, 0, 3, 2, n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        return strip(toCreasedNormals(g, 0.5));
      };
      const [l, r] = [W / 2 - 0.1, W / 2 + 0.1], e = 0.02;
      const at = [z0 + 0.012, -3.93, -3.7, -3.47, -3.32, z1 - 0.012];
      const webs = [
        web(e, at[0], e, at[5], 0.03), web(W - e, at[0], W - e, at[5], 0.03), web(l, at[0], l, at[5]), web(r, at[0], r, at[5]),
        ...at.map((z) => web(e, z, W - e, z)),
        // the crosses: the two bays at the far end, the short one at the hinge
        ...[[0, 1], [1, 2], [3, 4]].flatMap(([p, q]) => [web(l, at[p], r, at[q]), web(r, at[p], l, at[q])]),
      ];
      const plate = new THREE.PlaneGeometry(W - 0.05, 0.21, 6, 1).rotateX(-Math.PI / 2);
      {
        // (upright as the door hangs: its top toward the hinge, read from ahead)
        const P = plate.attributes.position as THREE.BufferAttribute, uv = plate.attributes.uv as THREE.BufferAttribute, N0 = plate.attributes.normal as THREE.BufferAttribute;
        for (let k = 0; k < P.count; k++) {
          const u = W / 2 + P.getX(k), v0 = (P.getZ(k) + 0.105) / 0.21, f0 = sh.frame(u, (at[2] + at[3]) / 2 - 0.105 + v0 * 0.21);
          uv.setXY(k, DIGITS_UV[0] + (1 - (u - 0.025) / (W - 0.05)) * (DIGITS_UV[2] - DIGITS_UV[0]), 1 - DIGITS_UV[3] + v0 * (DIGITS_UV[3] - DIGITS_UV[1]));
          N0.setXYZ(k, f0.up.x, f0.up.y, f0.up.z);
          P.setXYZ(k, ...f0.p.addScaledVector(f0.up, H + 0.002).toArray());
        }
      }
      const pin = V(noseLeg.a[0], noseLeg.a[1], noseLeg.a[2]);
      const arms = [-0.075, 0.075].flatMap((x) => [
        strip(tube([V(x, skinY(x, -3.36) + 0.01, -3.37), V(x, -0.52, -3.335), V(x, -0.497, -3.29), V(x, pin.y + 0.03, pin.z + 0.012), V(x, pin.y, pin.z)], 0.009, 8, 20)),
        strip(new THREE.CylinderGeometry(0.014, 0.014, 0.024, 10).rotateZ(Math.PI / 2).translate(x, pin.y, pin.z)),
      ]);
      return [[join([sh.tray([], 0.011), ...webs]), inside], [join(arms), steel], [plate, doors.digits]];
    });
    // the bay door's rod, the model's one door rod: from a bracket on the bay's roof down to a pair of lugs on the
    // door's inner face, just below its hinge. It follows the door as it swings (gear.ts, doorRod).
    // GUESS: its ends and thickness, by eye off the model; it runs from our roof, deeper than the model's
    {
      const pivot = doors.noseBay.pivot;
      // (the door is built open: its pivot's frame is the body's, moved to the hinge)
      const P = V(-0.12, 0.02, -4.72), Q = V(-0.19, -0.63, -4.72).sub(pivot.position);
      const prof = [[0, 0], [0.008, 0], [0.008, 0.12], [0.0115, 0.3], [0.0115, 0.7], [0.008, 0.88], [0.008, 1], [0, 1]];
      const rod = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 10)), metal);
      rod.castShadow = true;
      rod.userData.rodAt = Q.toArray();
      rod.userData.rodTo = P.toArray();
      pivot.add(rod);
      doorRod(rod, pivot);
      // the lugs on the door, the pin through them and the rod's eye
      const lugs = join([
        ...[-0.012, 0.012].map((e) => strip(new THREE.BoxGeometry(0.044, 0.04, 0.006).translate(Q.x - 0.014, Q.y, Q.z + e))),
        strip(new THREE.CylinderGeometry(0.006, 0.006, 0.034, 8).rotateX(Math.PI / 2).translate(Q.x, Q.y, Q.z)),
      ]);
      const l = new THREE.Mesh(lugs, metal);
      l.castShadow = true;
      pivot.add(l);
      // the leg's door has one from the leg itself, off the clamp half way down it: it swings with the leg, a little
      // further (gear.ts, doorRod: rodLeg)
      const lp = doors.noseLeg.pivot, leg = v.gear.find((q) => q.rig && !q.rig.hinge.x)!;
      const Al = V(0, -1.145, -3.108).sub(lp.position), Bl = V(0, -1.1, -3.345).sub(leg.rig!.hinge);
      const lr = new THREE.Mesh(strip(new THREE.LatheGeometry([[0, 0], [0.007, 0], [0.007, 0.15], [0.012, 0.22], [0.012, 0.8], [0.007, 0.87], [0.007, 1], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 10)), metal);
      lr.castShadow = true;
      lr.userData.rodAt = Al.toArray();
      lr.userData.rodTo = Bl.toArray();
      lr.userData.rodLeg = 0;
      lp.add(lr);
      doorRod(lr, lp, v.gear);
      const ll = new THREE.Mesh(strip(roundBox(0.03, 0.04, 0.03, 0.006).translate(Al.x, Al.y, Al.z + 0.008)), metal);
      ll.castShadow = true;
      lp.add(ll);
      // the bracket on the roof
      const b = new THREE.Mesh(strip(roundBox(0.05, 0.03, 0.05, 0.006).translate(P.x, P.y, P.z)), metal);
      g.add(b);
    }
  }
}
