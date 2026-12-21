// The F-15EX's wheel bays: openings cut in the belly under the bay doors, and the bays behind them, lined and
// framed, with their pipes, boxes and the jack that folds the leg (as the animated 3D model's bays have them, seen
// with its doors open: light grey, arched frames across the main bays' roofs, a grille on the inner wall, the nose bay
// a plain trough with two ridges along its roof).
//
// The skin cut out of each opening is kept and shown whenever the door over it is shut (gear.ts hides a door that
// has shut flush, and a door of a leg that is up): so the belly looks as before with the doors shut.
// The light far model is built without any of this (its belly stays whole).
//
// GUESS: the frames', pipes' and boxes' sizes and places, judged by eye off the model, to about 3 cm. The bays' depth
// is what the jet has room for: up to the intake ducts' floors over the main bays, up to under the cockpit floor
// over the nose bay.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, join, strip, tube, roundBox, modelDensity } from './kit';
import { doorRod } from './gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** a side of a cutting box: what has n . p < d is inside */
type Plane = { n: THREE.Vector3; d: number };
const below = (n: THREE.Vector3, d: number): Plane => ({ n, d });
/** the box x0..x1, y0..y1, z0..z1 as planes */
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Plane[] => [
  below(V(-1, 0, 0), -x0), below(V(1, 0, 0), x1), below(V(0, -1, 0), -y0), below(V(0, 1, 0), y1), below(V(0, 0, -1), -z0), below(V(0, 0, 1), z1),
];

/**
 * Take what lies inside every plane out of `g` (its own attributes kept, its morph targets too, new edges clean); returns
 * the piece.
 */
function cut(g: THREE.BufferGeometry, planes: Plane[]): THREE.BufferGeometry | null {
  // (a morph target's attribute is carried as one more attribute, named '@key@i')
  const names = [...Object.keys(g.attributes), ...Object.entries(g.morphAttributes).flatMap(([k, list]) => list.map((_, i) => `@${k}@${i}`))];
  const attrs = names.map((n) => (n[0] === '@' ? (g.morphAttributes as Record<string, THREE.BufferAttribute[]>)[n.split('@')[1]][+n.split('@')[2]] : g.attributes[n]) as THREE.BufferAttribute);
  const sizes = attrs.map((a) => a.itemSize);
  const at = names.indexOf('position');
  const po = sizes.slice(0, at).reduce((a, b) => a + b, 0);
  const row = (i: number): number[] => attrs.flatMap((a, k) => Array.from({ length: sizes[k] }, (_, c) => a.getComponent(i, c)));
  const side = (r: number[], p: Plane) => r[po] * p.n.x + r[po + 1] * p.n.y + r[po + 2] * p.n.z - p.d;
  const keep: number[] = [], add: number[][] = [], out: number[][] = [];
  const n = g.index ? g.index.count : attrs[0].count;
  const ix = (i: number) => (g.index ? g.index.getX(i) : i);
  const fan = (poly: number[][], to: number[][]) => {
    for (let i = 1; i + 1 < poly.length; i++) to.push(poly[0], poly[i], poly[i + 1]);
  };
  let hit = false;
  for (let i = 0; i < n; i += 3) {
    const ids = [ix(i), ix(i + 1), ix(i + 2)];
    // (most of the skin is nowhere near)
    const P = ids.map((q) => [attrs[at].getX(q), attrs[at].getY(q), attrs[at].getZ(q)]);
    if (planes.some((p) => P.every((q) => q[0] * p.n.x + q[1] * p.n.y + q[2] * p.n.z >= p.d))) {
      keep.push(...ids);
      continue;
    }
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
      for (let i = 0; i < old; i++) for (let c = 0; c < s; c++) arr[i * s + c] = base![k].getComponent(i, c);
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
function frame(sec: P2[], z: number, depth: number, t: number): THREE.BufferGeometry {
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

export interface BayDoors {
  /** the nose: the leg's door and the bay door ahead of it */
  noseLeg: GearLeg;
  noseBay: GearLeg;
  /** each main (left, right): the leg's door and the outer bay door */
  mainLeg: [GearLeg, GearLeg];
  mainBay: [GearLeg, GearLeg];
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
    if (m.geometry.groups.length <= 1) skins.push(m);
  });

  // heights by ray: the belly's skin at (x, z), and the first thing above `from` (the duct's floor), in the body frame
  const ray = new THREE.Raycaster();
  const W = v.body.matrixWorld;
  const up = V(0, 1, 0).transformDirection(W);
  const hits = (x: number, z: number, from: number) => {
    ray.set(V(x, from, z).applyMatrix4(W), up);
    ray.far = 2.5;
    return ray.intersectObjects(solid, false).map((h) => h.point.clone().applyMatrix4(inv).y);
  };
  const skinY = (x: number, z: number) => hits(x, z, -1.4)[0] ?? -0.84;
  // (from above the trunks' lower skins, a few cm over the belly: the first thing then is the duct's floor)
  const roofY = (x: number, z: number, cap: number) => Math.min(cap, (hits(x, z, -0.62)[0] ?? 9) - 0.035);

  // the openings: the skin cut out of each, and a piece kept to show while its door is shut
  const open = (planes: Plane[], door: GearLeg) => {
    const plug = new ShutOnly();
    for (const m of skins) {
      const piece = cut(m.geometry, planes);
      if (!piece) continue;
      piece.computeBoundingSphere();
      const p = new THREE.Mesh(piece, m.material);
      // (a piece of the intake's skin, which tilts by morphing: it tilts with it)
      if (v.inletMorphs.includes(m)) v.inletMorphs.push(p);
      p.castShadow = m.castShadow;
      p.receiveShadow = true;
      plug.add(p);
    }
    v.body.add(plug);
    door.hideWhenUp.push(plug);
  };

  const bayMat = new THREE.MeshStandardMaterial({ color: 0xc3c6c3, roughness: 0.78, metalness: 0.05, vertexColors: true, side: THREE.DoubleSide });
  const metal = new THREE.MeshStandardMaterial({ color: 0x9a9e9b, roughness: 0.5, metalness: 0.45 });
  const hose = new THREE.MeshStandardMaterial({ color: 0x2b2d2e, roughness: 0.7, metalness: 0.1 });
  const grille = new THREE.MeshStandardMaterial({ color: 0x5d615f, roughness: 0.6, metalness: 0.3 });

  // --- the main bays: the wheel's, under the duct (x 0.37 to 1.41, z 0.24 to 1.59), and the leg's behind it
  const MZ0 = 0.24, MZ1 = 1.59, LZ1 = 2.56;
  for (const [i, s] of [[0, -1], [1, 1]] as const) {
    // (the leg's door and the outer door: left first)
    const legDoor = doors.mainLeg[i], bayDoor = doors.mainBay[i];
    // measured before the openings are cut
    const N = 17;
    const span = (z: number): [number, number] => (z <= MZ1 + 0.005 ? [0.37, 1.41] : [0.8, 1.28]);
    const zs = [MZ0, 0.45, 0.7, 0.95, 1.2, 1.45, MZ1, MZ1 + 0.02, 1.9, 2.25, LZ1];
    const under = new Map<number, P2[]>();
    const S = zs.map((z) => {
      const [a, b] = span(z);
      const xs = Array.from({ length: N }, (_, k) => a + ((b - a) * k) / (N - 1));
      const roof = xs.map((x) => roofY(s * x, z, -0.3));
      const pts: P2[] = [[a, skinY(s * a, z) + 0.004]];
      xs.forEach((x, k) => pts.push([x, roof[k]]));
      pts.push([b, skinY(s * b, z) + 0.004]);
      under.set(z, xs.slice(1, -1).reverse().map((x): P2 => [s * x, skinY(s * x, z) + 0.004]));
      return pts.map(([x, y]): P2 => [s * x, y]);
    });
    const at = new Map(zs.map((z, k) => [z, S[k]]));
    const bits: THREE.BufferGeometry[] = [strip(trough((z) => at.get(z)!, zs, (z) => under.get(z)!))];
    // arched frames across the wheel's bay, and two across the leg's
    for (const z of [0.45, 0.7, 0.95, 1.2, 1.45, 1.9, 2.25]) bits.push(frame(at.get(z)!, z, 0.035, 0.018));
    const bay = new THREE.Mesh(shade(join(bits), -0.84, -0.4), bayMat);
    bay.receiveShadow = true;
    const parts: [THREE.BufferGeometry, THREE.Material][] = [];
    const p = (x: number, y: number, z: number) => V(s * x, y, z);
    // pipes along the outer wall and up by the roof, hoses down the inner wall
    const r0 = (x: number, z: number) => roofY(s * x, z, -0.3);
    parts.push([join([
      strip(tube([p(1.37, -0.62, MZ0), p(1.37, -0.6, 0.9), p(1.37, -0.62, MZ1)], 0.012, 6, 16)),
      strip(tube([p(1.36, -0.55, MZ0), p(1.355, -0.54, 0.9), p(1.36, -0.55, MZ1)], 0.009, 6, 16)),
      strip(tube([p(0.62, r0(0.62, 0.3) - 0.03, MZ0), p(0.64, r0(0.64, 0.9) - 0.03, 0.9), p(0.62, r0(0.62, 1.5) - 0.03, MZ1)], 0.011, 6, 16)),
    ]), metal]);
    parts.push([join([
      strip(tube([p(0.41, -0.6, MZ0), p(0.415, -0.58, 0.8), p(0.41, -0.56, MZ1)], 0.01, 6, 16)),
      strip(tube([p(0.42, -0.5, MZ0), p(0.425, -0.49, 0.8), p(0.42, -0.48, MZ1)], 0.008, 6, 16)),
    ]), hose]);
    // boxes on the walls, the grille on the inner wall at the back, the beam and jack of the leg's bay
    parts.push([join([
      strip(roundBox(0.06, 0.12, 0.2, 0.012).translate(s * 1.36, -0.66, 0.5)),
      strip(roundBox(0.06, 0.1, 0.16, 0.012).translate(s * 1.36, -0.66, 1.25)),
      strip(roundBox(0.06, 0.12, 0.18, 0.012).translate(s * 0.42, -0.5, 0.55)),
      strip(roundBox(0.5, 0.06, 0.08, 0.012).translate(s * 1.04, -0.33, 2.5)),
    ]), metal]);
    parts.push([strip(roundBox(0.02, 0.16, 0.3, 0.008).translate(s * 0.39, -0.62, 1.3)), grille]);
    const jack = new THREE.CylinderGeometry(0.04, 0.04, 0.55, 12).rotateX(Math.PI / 2).translate(s * 1.12, -0.38, 2.22);
    const rod = new THREE.CylinderGeometry(0.022, 0.022, 0.3, 10).rotateX(Math.PI / 2).translate(s * 1.12, -0.38, 1.82);
    parts.push([join([strip(jack)]), metal], [strip(rod), new THREE.MeshStandardMaterial({ color: 0xe2e6e9, roughness: 0.16, metalness: 0.95 })]);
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
    open(s > 0 ? box(0.375, 1.405, -0.95, -0.7, MZ0 + 0.005, MZ1 - 0.005) : box(-1.405, -0.375, -0.95, -0.7, MZ0 + 0.005, MZ1 - 0.005), bayDoor);
    open(s > 0 ? box(0.805, 1.275, -0.95, -0.7, MZ1 + 0.025, LZ1 - 0.005) : box(-1.275, -0.805, -0.95, -0.7, MZ1 + 0.025, LZ1 - 0.005), legDoor);
  }

  // --- the nose bay: under the bay door (z -5.58 to -4.0, 0.38 wide) and the leg's door behind it
  {
    const NZ0 = -5.58, NZ1 = -4.0, NZ2 = -3.24, N = 7;
    const nunder = new Map<number, P2[]>();
    const zs = [NZ0, -5.3, -4.95, -4.6, -4.25, NZ1, NZ1 + 0.02, -3.6, NZ2];
    const S = zs.map((z) => {
      const w = z <= NZ1 + 0.005 ? 0.19 : 0.17;
      const xs = Array.from({ length: N }, (_, k) => -w + (2 * w * k) / (N - 1));
      const pts: P2[] = [[-w, skinY(-w, z) + 0.004]];
      for (const x of xs) pts.push([x, Math.abs(x) > w - 0.01 ? 0.0 : 0.03]);
      pts.push([w, skinY(w, z) + 0.004]);
      nunder.set(z, xs.slice(1, -1).reverse().map((x): P2 => [x, skinY(x, z) + 0.004]));
      return pts;
    });
    const at = new Map(zs.map((z, k) => [z, S[k]]));
    const bits: THREE.BufferGeometry[] = [strip(trough((z) => at.get(z)!, zs, (z) => nunder.get(z)!))];
    for (const z of [-5.3, -4.95, -4.6, -4.25, -3.6]) bits.push(frame(at.get(z)!, z, 0.025, 0.014));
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
    open(box(-0.185, 0.185, -0.7, -0.45, NZ0 + 0.005, NZ1 - 0.005), doors.noseBay);
    open(box(-0.165, 0.165, -0.7, -0.45, NZ1 + 0.025, NZ2 - 0.005), doors.noseLeg);
    // the bay door's rod, the model's one door rod: from a bracket on the bay's roof down to a pair of lugs on the
    // door's inner face, just below its hinge. It follows the door as it swings (gear.ts, doorRod).
    // GUESS: its ends and thickness, by eye off the model; it runs from our roof, deeper than the model's
    {
      const pivot = doors.noseBay.pivot;
      // (the door is built open: its pivot's frame is the body's, moved to the hinge)
      const P = V(-0.12, 0.02, -4.72), Q = V(-0.17, -0.63, -4.72).sub(pivot.position);
      const prof = [[0, 0], [0.008, 0], [0.008, 0.12], [0.0115, 0.3], [0.0115, 0.7], [0.008, 0.88], [0.008, 1], [0, 1]];
      const rod = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 10)), metal);
      rod.castShadow = true;
      rod.userData.rodAt = Q.toArray();
      rod.userData.rodTo = P.toArray();
      pivot.add(rod);
      doorRod(rod, pivot);
      // the lugs on the door, the pin through them and the rod's eye
      const lugs = join([
        ...[-0.012, 0.012].map((e) => strip(new THREE.BoxGeometry(0.036, 0.04, 0.006).translate(Q.x - 0.008, Q.y, Q.z + e))),
        strip(new THREE.CylinderGeometry(0.006, 0.006, 0.034, 8).rotateX(Math.PI / 2).translate(Q.x, Q.y, Q.z)),
      ]);
      const l = new THREE.Mesh(lugs, metal);
      l.castShadow = true;
      pivot.add(l);
      // the bracket on the roof
      const b = new THREE.Mesh(strip(roundBox(0.05, 0.03, 0.05, 0.006).translate(P.x, P.y, P.z)), metal);
      g.add(b);
    }
  }
}

/** A gear door to hang on its hinges, as the gearDoor call drew it. */
export interface HingedDoor {
  door: GearLeg;
  along: 'x' | 'z';
  /** the door's own tilt (gearDoor's tip, degrees) and the side its inner face looks to (gearDoor's inner.facing) */
  tip: number;
  facing: number;
  /** the hinge's length along the door (its outline's u from and to) */
  u0: number;
  u1: number;
  /** 'rail': one long hinge down the whole edge (the main bay doors); 'lugs': two small hinges near its ends */
  kind: 'rail' | 'lugs';
}

/**
 * The doors' hinges, as the animated 3D model has them: the main bay doors hang on a long dark rail down their hinge
 * edge (its knuckles in a row), the nose bay door and the legs' doors on two small hinges each, a pair of plates and a
 * pin. All on the door's inner face, so they swing with it and lie inside the skin once it is shut.
 * GUESS: sizes and the small hinges' places, by eye off the model (to about 1 cm).
 */
export function hingeDoors15(list: HingedDoor[]): void {
  if (modelDensity() < 1) return;
  const T = 0.016; // (gearDoor's plate)
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3d3f, roughness: 0.55, metalness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8e9294, roughness: 0.45, metalness: 0.6 });
  for (const d of list) {
    const s = d.along === 'z' ? -d.facing : d.facing;
    const len = d.u1 - d.u0, cu = (d.u0 + d.u1) / 2;
    const rail: THREE.BufferGeometry[] = [], lug: THREE.BufferGeometry[] = [];
    if (d.kind === 'rail') {
      // the leaf on the door, and the knuckles along the hinge line (6 cm each, 1 cm apart)
      rail.push(new THREE.BoxGeometry(len * 0.97, 0.034, 0.005).translate(cu, -0.024, s * (T / 2 + 0.0025)));
      const n = Math.max(2, Math.floor((len * 0.97) / 0.07));
      const step = (len * 0.97) / n;
      for (let k = 0; k < n; k++) {
        rail.push(new THREE.CylinderGeometry(0.011, 0.011, step - 0.01, 10).rotateZ(Math.PI / 2).translate(cu - (len * 0.97) / 2 + step * (k + 0.5), -0.011, s * (T / 2 + 0.011)));
      }
    } else {
      for (const f of [0.28, 0.72]) {
        const u = d.u0 + len * f;
        // the plate on the door, the two lugs standing off it and the pin through them
        lug.push(new THREE.BoxGeometry(0.06, 0.05, 0.004).translate(u, -0.034, s * (T / 2 + 0.002)));
        for (const e of [-0.016, 0.016]) lug.push(new THREE.BoxGeometry(0.006, 0.04, 0.032).translate(u + e, -0.028, s * (T / 2 + 0.018)));
        lug.push(new THREE.CylinderGeometry(0.0065, 0.0065, 0.046, 8).rotateZ(Math.PI / 2).translate(u, -0.016, s * (T / 2 + 0.026)));
      }
    }
    // turned the way gearDoor turns the door's own parts
    const axis = d.along === 'z' ? V(0, 0, 1) : V(1, 0, 0);
    const q = new THREE.Quaternion().setFromAxisAngle(axis, (d.tip * Math.PI) / 180);
    for (const [gs, mat] of [[rail, dark], [lug, steel]] as const) {
      if (!gs.length) continue;
      const g = join(gs.map((x) => strip(x)));
      if (d.along === 'z') g.rotateY(-Math.PI / 2);
      g.applyQuaternion(q);
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true;
      d.door.pivot.add(m);
    }
  }
}
