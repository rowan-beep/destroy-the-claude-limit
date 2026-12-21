// The F-16's landing gear: openings cut in the belly with the doors made of the very skin that was cut out (so they
// close flush), the bays behind them, the main legs' three struts and the nose leg's one-armed fork.
//
// The legs are built by buildGearSet (gear.ts), which folds, steers, rolls and strokes them; here their plain looks
// are taken off and these put in their place.
//
// Layout and proportions judged by eye off pictures of War Thunder's F-16C Block 50 (no mesh of it is used). GUESS:
// every size here, good to about 3 cm, but the wheels' places, which are the real jet's wheelbase and track.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, join, strip, lathe, rod, tube, roundBox } from './kit';
import { partMaterials } from './parts';
import { span, doorRod } from './gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

// ---------------------------------------------------------------------------
// cutting the skin
// ---------------------------------------------------------------------------

/** a side of a cutting box: what has n . p < d is inside */
type Plane = { n: THREE.Vector3; d: number };
const below = (n: THREE.Vector3, d: number): Plane => ({ n, d });

/** Take what lies inside every plane out of `g` (its own attributes kept, new edges clean); returns the piece. */
function cut(g: THREE.BufferGeometry, planes: Plane[]): THREE.BufferGeometry | null {
  const names = Object.keys(g.attributes);
  const attrs = names.map((n) => g.attributes[n] as THREE.BufferAttribute);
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
      geo.setAttribute(name, new THREE.BufferAttribute(arr, s));
    });
  };
  const first = attrs[0].count;
  pack(add, g, attrs);
  g.setIndex([...keep, ...add.map((_, i) => first + i)]);
  if (!out.length) return null;
  const piece = new THREE.BufferGeometry();
  pack(out, piece, null);
  piece.setIndex(out.map((_, i) => i));
  return piece;
}

/** A sheet made solid: `skin` moved in by a, and by b (both along its normals), with its edges closed. Faces inward. */
function lining(skin: THREE.BufferGeometry, a: number, b: number, planes?: Plane[]): THREE.BufferGeometry {
  const p = skin.attributes.position as THREE.BufferAttribute, q = skin.attributes.normal as THREE.BufferAttribute;
  const at = (i: number, t: number) => V(p.getX(i) - q.getX(i) * t, p.getY(i) - q.getY(i) * t, p.getZ(i) - q.getZ(i) * t);
  const pos: number[] = [];
  const tri = (...v: THREE.Vector3[]) => v.forEach((x) => pos.push(x.x, x.y, x.z));
  // (an edge only one triangle has is the sheet's rim)
  const key = (i: number) => `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
  const rim = new Map<string, [number, number] | null>();
  for (let i = 0; i < p.count; i += 3) {
    tri(at(i, b), at(i + 2, b), at(i + 1, b));
    for (const [u, w] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
      const back = `${key(w)}|${key(u)}`, here = `${key(u)}|${key(w)}`;
      if (rim.has(back)) rim.set(back, null);
      else rim.set(here, [u, w]);
    }
  }
  for (const e of rim.values()) {
    if (!e) continue;
    const [u, w] = e;
    // (two skins meeting in the middle of a door: no wall there, it would show through the joint)
    const m = at(u, 0).add(at(w, 0)).multiplyScalar(0.5);
    if (planes && planes.every((q) => m.dot(q.n) < q.d - 0.004)) continue;
    tri(at(u, a), at(u, b), at(w, a));
    tri(at(w, a), at(u, b), at(w, b));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// doors
// ---------------------------------------------------------------------------

interface DoorSpec {
  planes: Plane[];
  hinge: THREE.Vector3;
  /** how far it opens (deg, about +z) */
  open: number;
  /** stiffeners inside: across at these z, and along (a plane pair each) */
  across: number[];
  along: Plane[][];
}

function door(v: AirframeVisual, d: DoorSpec, mats: { paint: THREE.Material; inner: THREE.Material; rib: THREE.Material }): GearLeg {
  const pieces: THREE.BufferGeometry[] = [];
  for (const o of v.body.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== mats.paint) continue;
    const c = cut(m.geometry, d.planes);
    if (c) pieces.push(c);
  }
  const skin = join(pieces);
  const pivot = new THREE.Group();
  pivot.position.copy(d.hinge);
  v.body.add(pivot);
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(g.translate(-d.hinge.x, -d.hinge.y, -d.hinge.z), m);
    o.castShadow = o.receiveShadow = true;
    pivot.add(o);
    return o;
  };
  const ribs: THREE.BufferGeometry[] = [];
  for (const z of d.across) {
    const r = cut(skin.clone(), [below(V(0, 0, 1), z + 0.012), below(V(0, 0, -1), -z + 0.012)]);
    if (r) ribs.push(strip(lining(r, 0.012, 0.034)));
  }
  for (const p of d.along) {
    const r = cut(skin.clone(), p);
    if (r) ribs.push(strip(lining(r, 0.012, 0.04)));
  }
  add(lining(skin, 0, 0.014, d.planes), mats.inner);
  // (the same skin again a hair further in, behind the joints)
  const back = skin.clone(), bp = back.attributes.position as THREE.BufferAttribute, bn = back.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) bp.setXYZ(i, bp.getX(i) - bn.getX(i) * 0.004, bp.getY(i) - bn.getY(i) * 0.004, bp.getZ(i) - bn.getZ(i) * 0.004);
  add(back, mats.paint);
  if (ribs.length) add(join(ribs), mats.rib);
  add(skin, mats.paint).userData.skin = true;
  const leg: GearLeg = { pivot, axis: V(0, 0, 1), retractDeg: -d.open, hideWhenUp: [], door: true, flush: true };
  v.gear.push(leg);
  return leg;
}

// ---------------------------------------------------------------------------
// bays
// ---------------------------------------------------------------------------

/** darker the further in it is: colours by height from y0 (the opening) to y1 (the roof) */
function shade(g: THREE.BufferGeometry, y0: number, y1: number, tint = 1): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0))), s = tint * (1 - 0.62 * k);
    c.set([s, s, s * 0.97], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** a trough along z: `sec` from one edge of the opening up over the roof to the other, its ends closed */
function trough(sec: (z: number) => P2[], zs: number[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const S = zs.map(sec), n = S[0].length;
  const q = (a: P2, za: number, b: P2, zb: number, c: P2, zc: number) => pos.push(a[0], a[1], za, b[0], b[1], zb, c[0], c[1], zc);
  for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j + 1 < n; j++) {
    q(S[i][j], zs[i], S[i + 1][j], zs[i + 1], S[i][j + 1], zs[i]);
    q(S[i][j + 1], zs[i], S[i + 1][j], zs[i + 1], S[i + 1][j + 1], zs[i + 1]);
  }
  for (const [e, f] of [[0, 1], [zs.length - 1, -1]] as const) for (let j = 1; j + 1 < n; j++) {
    const [a, b] = f > 0 ? [S[e][j], S[e][j + 1]] : [S[e][j + 1], S[e][j]];
    q(S[e][0], zs[e], a, zs[e], b, zs[e]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** a frame across a trough at z: its section, `depth` deep, `t` thick */
function frame(sec: P2[], z: number, depth: number, t: number): THREE.BufferGeometry {
  const cx = sec.reduce((a, p) => a + p[0], 0) / sec.length, low = Math.min(...sec.map((p) => p[1]));
  const s = new THREE.Shape();
  sec.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  [...sec].reverse().forEach(([x, y]) => s.lineTo(x - Math.sign(x - cx) * Math.min(depth, Math.abs(x - cx) * 0.5), y - (y > low + 0.12 ? depth : 0)));
  s.closePath();
  return strip(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, z - t / 2));
}

// ---------------------------------------------------------------------------
// legs
// ---------------------------------------------------------------------------

/** take off what buildLeg made, but the wheels (with their brakes) and what moves them */
function bare(v: AirframeVisual, leg: GearLeg): { low: THREE.Object3D; parts: (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => THREE.Mesh } {
  const r = leg.rig!, low = r.steer ?? r.lower;
  for (const c of [...leg.pivot.children]) if (c !== r.lower) leg.pivot.remove(c);
  for (const c of [...low.children]) {
    if (r.wheels.includes(c)) continue;
    // (the brake's stack sits at the wheel's middle, the rest is drawn from the leg's top)
    if (r.wheels.some((w) => w.position.distanceTo(c.position) < 1e-6)) continue;
    low.remove(c);
  }
  for (const b of r.braces) v.body.remove(b.m1, b.m2);
  r.braces = [];
  r.links = null;
  leg.hideWhenUp = [];
  return {
    low,
    parts: (g, m, to) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    },
  };
}

/** A flat girder with lightening holes along +y from 0 to 1, `len` long in fact: two flanges and a web. */
function girder(len: number, w0: number, w1: number, t: number, holes: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-w0 / 2, 0); s.lineTo(w0 / 2, 0); s.lineTo(w1 / 2, len); s.lineTo(-w1 / 2, len); s.closePath();
  for (let k = 0; k < holes; k++) {
    const u = (k + 0.75) / (holes + 0.5), w = w0 + (w1 - w0) * u, h = Math.min((len / (holes + 0.5)) * 0.36, w * 0.95);
    s.holes.push(new THREE.Path().absellipse(0, len * u, w * 0.27, h, 0, Math.PI * 2, true));
  }
  const parts = [strip(new THREE.ExtrudeGeometry(s, { depth: t * 0.35, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -t * 0.175))];
  for (const sx of [-1, 1]) {
    const a = Math.atan2(((w1 - w0) / 2) * sx, len);
    parts.push(strip(new THREE.BoxGeometry(0.011, len, t).translate(0, len / 2, 0).rotateZ(-a).translate((sx * w0) / 2, 0, 0)));
  }
  for (const [y, w] of [[0, w0], [len, w1]]) parts.push(strip(new THREE.CylinderGeometry(t * 0.62, t * 0.62, w + 0.03, 14).rotateZ(Math.PI / 2).translate(0, y, 0)));
  return join(parts).scale(1, 1 / len, 1);
}

/** Doors, bays and legs, over what buildGearSet made. `num` is the number painted on the nose door. */
export function buildGear16(v: AirframeVisual, paint: THREE.Material, num: string): void {
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const white = std(0x8f938f, 0.65, 0.08), rib = std(0x7f8480, 0.6, 0.08), legPaint = std(0xa3a6a1, 0.5, 0.15);
  const bayMat = std(0x8d918c, 0.8, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xe2e6e9, 0.16, 0.95);
  const dark = std(0x33373a, 0.6, 0.4), hose = std(0x17191a, 0.7, 0.1);
  const legs = v.gear.filter((g) => g.rig);
  const steel = std(0x8e9294, 0.45, 0.6), hingeDark = std(0x3a3d3f, 0.55, 0.5);
  const onPivot = (leg: GearLeg, gs: THREE.BufferGeometry[], m: THREE.Material) => {
    const o = new THREE.Mesh(join(gs.map((g) => strip(g))), m);
    o.castShadow = true;
    o.userData.detail = true;
    leg.pivot.add(o);
    return o;
  };
  /** the top of a door's inner face at (x, z), in the door's own frame (as built: shut, its hinge at 0) */
  const faceY = (leg: GearLeg, x: number, z: number) => {
    const m = new THREE.Mesh((leg.pivot.children[0] as THREE.Mesh).geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const hit = new THREE.Raycaster(V(x, 1, z), V(0, -1, 0)).intersectObject(m)[0];
    if (!hit) throw new Error('f16Gear: no door at ' + x.toFixed(3) + ', ' + z.toFixed(3));
    return hit.point.y;
  };
  /**
   * A door's actuator, as the animated model has one on each main door and on the nose door: its cylinder hung from a
   * bracket in the bay (P, body frame), its rod's eye on a pair of lugs on the door's inner face (Q, the shut door's
   * frame). It stretches and turns to follow the door as it swings (gear.ts, doorRod).
   */
  const actuator = (leg: GearLeg, P: THREE.Vector3, Q: THREE.Vector3, r: number, bay: THREE.BufferGeometry[]) => {
    const prof: P2[] = [[0, 0], [r * 0.55, 0], [r * 0.55, 0.42], [r, 0.45], [r, 0.9], [r * 0.75, 0.93], [r * 0.75, 1], [0, 1]];
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 12)), steel);
    o.castShadow = true;
    o.userData.rodAt = Q.toArray();
    o.userData.rodTo = P.toArray();
    leg.pivot.add(o);
    doorRod(o, leg.pivot);
    // the lugs on the door and the pin through them (across the door, as the pin lies along its hinge)
    onPivot(leg, [
      ...[-0.014, 0.014].map((e) => new THREE.BoxGeometry(0.008, 0.05, 0.03).translate(Q.x + e, Q.y - 0.012, Q.z)),
      new THREE.BoxGeometry(0.06, 0.006, 0.05).translate(Q.x, Q.y - 0.034, Q.z),
      new THREE.CylinderGeometry(0.006, 0.006, 0.042, 8).rotateZ(Math.PI / 2).translate(Q.x, Q.y, Q.z),
    ], steel);
    // the bracket it hangs from
    bay.push(strip(roundBox(0.06, 0.05, 0.05, 0.008).translate(P.x, P.y + 0.01, P.z)));
  };

  // --- the main bays and their doors
  const Z0 = -0.28, Z1 = 1.42;
  for (const s of [-1, 1]) {
    const hy = -0.42;
    const d = door(v, {
      planes: [below(V(-s, 0, 0), -0.1), below(V(0, 1, 0), hy), below(V(0, 0, 1), Z1), below(V(0, 0, -1), -Z0)],
      hinge: V(s * 0.654, hy, 0.57), open: s * 99,
      across: [-0.2, 0.12, 0.44, 0.76, 1.08, 1.36],
      along: [[below(V(0, 1, 0), -0.6), below(V(0, -1, 0), 0.625)], [below(V(s, 0, 0), 0.2), below(V(-s, 0, 0), -0.17)]],
    }, { paint, inner: white, rib });
    const mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    // (down to the skin along the keel, and its two ends down to the belly's curve)
    const keel = (z: number) => -0.846 + (z - Z0) * 0.033;
    const at = (z: number) => mir([[0.1, keel(z)], [0.1, -0.3], [0.2, -0.16], [0.45, -0.12], [0.59, -0.18], [0.65, -0.3], [0.652, hy]]);
    const sec = at(0.57);
    const shell = trough(at, [Z0, 0.1, 0.5, 0.9, Z1]);
    const bits: THREE.BufferGeometry[] = [strip(shell)];
    for (const [z, k] of [[Z0, 0.045], [Z1, 0]] as const) {
      const e = new THREE.Shape(mir([[0.1, -0.3], [0.1, -0.79 - k], [0.3, -0.75 - k], [0.4, -0.706 - k], [0.5, -0.635 - k], [0.56, -0.56 - k * 0.9], [0.61, -0.5 - k * 0.5], [0.648, hy], [0.648, -0.3]]).map(([a, b]) => new THREE.Vector2(a, b)));
      bits.push(strip(new THREE.ShapeGeometry(e).translate(0, 0, z)));
    }
    for (const z of [-0.13, 0.12, 0.37, 0.62, 0.87, 1.12]) bits.push(frame(sec, z, 0.05, 0.016));
    // pipes, a bottle, boxes and the beam the leg hangs from
    const pipe = (r: number, ...p: [number, number, number][]) => bits.push(strip(tube(p.map(([x, y, z]) => V(x * s, y, z)), r, 6, 16)));
    pipe(0.014, [0.13, -0.5, Z0], [0.14, -0.52, 0.3], [0.13, -0.48, 0.8], [0.14, -0.5, Z1]);
    pipe(0.01, [0.13, -0.42, Z0], [0.13, -0.4, 0.6], [0.14, -0.43, Z1]);
    pipe(0.016, [0.3, -0.2, Z0], [0.32, -0.21, 0.4], [0.29, -0.2, 1], [0.3, -0.2, Z1]);
    pipe(0.009, [0.36, -0.19, Z0], [0.35, -0.2, 0.5], [0.37, -0.19, Z1]);
    bits.push(strip(new THREE.CapsuleGeometry(0.07, 0.34, 4, 14).rotateX(Math.PI / 2).translate(s * 0.5, -0.24, 0.22)));
    for (const [x, y, z, w, h, l] of [[0.2, -0.27, 0.24, 0.12, 0.1, 0.16], [0.42, -0.2, 0.74, 0.16, 0.09, 0.18], [0.15, -0.62, 0.95, 0.07, 0.14, 0.2], [0.58, -0.3, 0.98, 0.08, 0.14, 0.16]]) bits.push(strip(roundBox(w, h, l, 0.012).translate(s * x, y, z)));
    bits.push(strip(roundBox(0.5, 0.07, 0.09, 0.012).translate(s * 0.37, -0.33, 1.36)), strip(roundBox(0.09, 0.2, 0.12, 0.02).translate(s * 0.1, -0.69, 1.344)), strip(roundBox(0.08, 0.14, 0.12, 0.02).translate(s * 0.135, -0.75, 0.52)));
    // the door's hinge, as the model has it: one long tube down its outer edge, its knuckles in a row, on a leaf along
    // the door's inner face; and its actuator at the bay's front, from a bracket high on the outer wall to the door
    // near its inner edge. GUESS: sizes, and the actuator's ends: on the door, the model's point moved with its hinge onto
    // ours (its hinge is 9 cm further out); in the bay, on the front wall, 5 cm higher and 7 cm further forward than the
    // model's, so that the wheel clears it as it swings up past the bay's front (by 3 cm)
    {
      const dd = V(-s * 0.554, -0.426, 0).normalize(), n = V(-s * 0.609, 0.793, 0);
      const u0 = Z0 + 0.04 - 0.57, u1 = Z1 - 0.04 - 0.57, k = Math.floor((u1 - u0) / 0.08), step = (u1 - u0) / k;
      const g: THREE.BufferGeometry[] = [];
      const leaf = dd.clone().multiplyScalar(0.03).addScaledVector(n, 0.006);
      g.push(new THREE.BoxGeometry(0.05, 0.005, u1 - u0).rotateZ(Math.atan2(dd.y, dd.x)).translate(leaf.x, leaf.y, (u0 + u1) / 2));
      const kn = dd.clone().multiplyScalar(0.012).addScaledVector(n, 0.02);
      for (let j = 0; j < k; j++) g.push(new THREE.CylinderGeometry(0.013, 0.013, step - 0.012, 12).rotateX(Math.PI / 2).translate(kn.x, kn.y, u0 + step * (j + 0.5)));
      onPivot(d, g, hingeDark);
      const qx = s * 0.22 - d.pivot.position.x, qz = -0.18 - 0.57;
      actuator(d, V(s * 0.56, -0.44, -0.25), V(qx, faceY(d, qx, qz) + 0.03, qz), 0.026, bits);
    }
    const bay = v.addMesh(shade(join(bits), -0.66, -0.16), bayMat, v.body, false);
    d.hideWhenUp.push(bay);
  }

  // --- the nose bay and its one door, hung from the right: wide enough for the wheel lying flat (as measured on the
  // reference), the door on arms that swing it clear of the wheel
  const nz0 = -2.6, nz1 = -1.12, nw = 0.245, nh = V(0.285, -0.846, -1.86), tip = 93;
  const nd = door(v, {
    planes: [below(V(0, 1, 0), -0.79), below(V(1, 0, 0), nw), below(V(-1, 0, 0), nw), below(V(0, 0, 1), nz1), below(V(0, 0, -1), -nz0),
      // (its two rear corners are cut off)
      below(V(Math.SQRT1_2, 0, Math.SQRT1_2), (nw + nz1 - 0.1) * Math.SQRT1_2), below(V(-Math.SQRT1_2, 0, Math.SQRT1_2), (nw + nz1 - 0.1) * Math.SQRT1_2)],
    hinge: nh, open: tip,
    across: [-2.2, -1.8, -1.45, -1.24],
    along: [[below(V(1, 0, 0), 0.09), below(V(-1, 0, 0), -0.065)], [below(V(1, 0, 0), -0.08), below(V(-1, 0, 0), 0.105)]],
  }, { paint, inner: white, rib });
  {
    const roof = (z: number) => -0.742 + Math.max(0, z + 1.85) * 0.085;
    const sec = (z: number): P2[] => {
      const c = Math.max(0, z - (nz1 - 0.1)), x = nw - 0.003 - c, y = roof(z), b = -0.868 + (x - 0.14) * 0.15;
      return [[-x, b], [-x, y - 0.03], [-x + 0.03, y], [x - 0.03, y], [x, y - 0.03], [x, b]];
    };
    const bits: THREE.BufferGeometry[] = [strip(trough(sec, [nz0, -1.85, nz1 - 0.1, nz1]))];
    for (const z of [-2.3, -2.05, -1.8, -1.55, -1.3]) bits.push(frame(sec(z), z, 0.022, 0.014));
    for (const x of [-0.17, 0.05, 0.18]) bits.push(strip(tube([V(x, -0.765, nz0), V(x + 0.01, -0.76, -1.9), V(x, -0.72, nz1 - 0.02)], 0.009, 6, 12)));
    // the door's actuator at the bay's front, from a bracket under the roof on the right to the door's left half; its
    // hinges are with its arms (below). GUESS: as the main ones
    {
      const qx = -0.157 - nh.x, qz = -2.45 - nh.z;
      actuator(nd, V(0.175, -0.776, -2.45), V(qx, faceY(nd, qx, qz) + 0.03, qz), 0.015, bits);
    }
    nd.hideWhenUp.push(v.addMesh(shade(join(bits), -0.88, -0.66), bayMat, v.body, false));
  }
  // its number outside, and the lamps in a slim box on its front end
  const onDoor = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(g, m);
    o.userData.detail = true;
    nd.pivot.add(o);
  };
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const c2 = canvas.getContext('2d')!;
  c2.fillStyle = 'rgba(48,54,60,0.95)';
  c2.font = 'bold 104px "Arial Narrow", Arial, sans-serif';
  c2.textAlign = 'center';
  c2.textBaseline = 'middle';
  c2.fillText(num, 128, 68);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  // (drawn on the shut door's underside: the digits' tops toward the hinge)
  // (a piece of the door's own skin, so that it lies on its curve)
  const plate = cut((nd.pivot.children.find((c) => c.userData.skin) as THREE.Mesh).geometry.clone(), [below(V(1, 0, 0), -0.175), below(V(-1, 0, 0), 0.395), below(V(0, 0, 1), -0.2), below(V(0, 0, -1), 0.64)])!;
  const pp = plate.attributes.position as THREE.BufferAttribute, uv = new Float32Array(pp.count * 2);
  for (let i = 0; i < pp.count; i++) {
    uv.set([0.5 - (pp.getZ(i) + 0.42) / 0.44, 0.5 + (pp.getX(i) + 0.285) / 0.22], i * 2);
    pp.setY(i, pp.getY(i) - 0.0015);
  }
  plate.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  onDoor(plate, std(0xffffff, 0.65, 0, { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  {
    const zf = nz0 - nh.z + 0.06;
    const box = [strip(roundBox(0.36, 0.085, 0.07, 0.02).translate(-0.285, 0.046, zf))];
    const lens: THREE.BufferGeometry[] = [];
    for (const x of [-0.155, -0.23, -0.34, -0.415]) {
      box.push(strip(new THREE.TorusGeometry(0.034, 0.005, 6, 20).translate(x, 0.048, zf - 0.036)));
      lens.push(strip(lathe([[0.001, -0.01], [0.022, -0.008], [0.033, 0]], 18).translate(x, 0.048, zf - 0.035)));
    }
    // (its arms)
    for (const z of [-0.5, -0.05, 0.4]) box.push(strip(tube([V(0, 0.012, z), V(-0.03, 0.03, z), V(-0.075, 0.012, z)], 0.011, 8, 12)));
    // (its hinges, as the model has them: where each arm meets the hinge line, a pair of lugs off a plate and the pin)
    const hinge: THREE.BufferGeometry[] = [];
    for (const z of [-0.5, -0.05, 0.4]) {
      for (const e of [-0.022, 0.022]) hinge.push(new THREE.BoxGeometry(0.034, 0.036, 0.007).translate(-0.004, 0.02, z + e));
      hinge.push(new THREE.BoxGeometry(0.05, 0.006, 0.07).translate(-0.012, 0.04, z));
      hinge.push(new THREE.CylinderGeometry(0.007, 0.007, 0.06, 8).rotateX(Math.PI / 2).translate(0, 0.012, z));
    }
    onPivot(nd, hinge, steel);
    onDoor(join(box), white);
    onDoor(join(lens), pm.lens);
  }

  for (const leg of legs) {
    const r = leg.rig!, H = r.hinge.clone(), side = Math.sign(H.x), w = r.wheels[0].position.clone();
    const { low, parts } = bare(v, leg);
    if (side) {
      // folding: the leg swings forward, in and up about one slanted pin in the keel (as measured on the reference: about
      // 30 degrees off square), and over the second half of that its wheel lies over on the leg's end, as flat as the
      // bay is wide. (GUESS: the exact angles are worked out so that the tyres keep clear of the doors, of the skin and
      // of each other all the way)
      leg.axis.set(Math.cos(29.937 * D2R), side * Math.sin(29.937 * D2R), side * -0.142).normalize();
      leg.retractDeg = 99.4;
      leg.twist = leg.inboard = 0;
      r.stow = 0;
    } else {
      leg.retractDeg -= 3.6;
      leg.twist = 0;
    }
    const brace = (kind: 'fold' | 'jack', m1: THREE.Object3D, m2: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) => {
      r.braces.push({ kind, m1, m2, p, q: q.clone().sub(H), l1, l2, pole });
      leg.hideWhenUp.push(m1, m2);
      span(m1, p, q);
      span(m2, p, q);
    };
    if (side) {
      // the lower strut out from the keel to the wheel, the shock strut down to it from the bay's outer edge, and the
      // drag brace back to it from the keel ahead
      const K = V(w.x - side * 0.2, w.y + 0.05, w.z);
      // (the axle's end of the leg, which turns the wheel)
      const end = new THREE.Group();
      end.position.copy(K);
      for (const c of [...low.children]) {
        c.position.sub(K);
        end.add(c);
      }
      low.add(end);
      leg.turn = { o: end, axis: V(0.984, side, side * 0.419).normalize(), angle: 62.4 * D2R, from: 0.467 };
      const n = K.clone().normalize(), L = K.length(), on = (t: number) => n.clone().multiplyScalar(L * t);
      parts(join([
        rod(V(0, 0, -0.075), V(0, 0, 0.075), 0.04, 0.04, 14),
        rod(on(0), on(0.82), 0.047, 0.052, 18),
        ...[0.16, 0.5, 0.74].map((t) => rod(on(t), on(t + 0.03), 0.06, 0.06, 18)),
        rod(on(0.78), on(0.87), 0.065, 0.065, 18),
        // the bracket the other two hold on to
        strip(roundBox(0.1, 0.15, 0.11, 0.025).translate(on(0.92).x, on(0.92).y + 0.035, on(0.92).z)),
      ]), legPaint, leg.pivot);
      parts(strip(tube([on(0.04).add(V(0, 0.06, 0.02)), on(0.4).add(V(0, 0.062, 0.02)), on(0.8).add(V(0, 0.08, 0.02)), K.clone().add(V(0, 0.02, 0.07))], 0.008, 6, 20)), hose, leg.pivot);
      parts(rod(on(0.6), K.clone().addScaledVector(n, 0.03), 0.041, 0.041, 16), legPaint, leg.pivot);
      parts(join([
        strip(roundBox(0.1, 0.17, 0.12, 0.03).translate(K.x + side * 0.01, K.y - 0.02, K.z)),
        rod(V(K.x - side * 0.06, w.y, w.z), V(w.x + side * 0.02, w.y, w.z), 0.042, 0.042, 14),
        rod(V(K.x, w.y, w.z + 0.05), V(K.x + side * 0.05, w.y + 0.12, w.z + 0.1), 0.02, 0.02, 8),
      ]).translate(-K.x, -K.y, -K.z), legPaint, end);
      const k = K.clone().add(H);
      // the shock: a thick barrel with its collars, the dark band, the bright piston, the lower tube
      const T = V(side * 0.585, -0.36, 1.34), q = V(k.x - side * 0.03, k.y + 0.13, k.z + 0.01);
      const d = T.distanceTo(q), l1 = d * 0.62, l2 = d * 0.6;
      const lz = (p: P2[], l: number) => strip(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 20).scale(1, 1 / l, 1));
      // (the fitting it hangs from)
      leg.hideWhenUp.push(v.addMesh(strip(roundBox(0.08, 0.1, 0.13, 0.025).translate(T.x - side * 0.005, T.y, T.z)), legPaint, v.body, false));
      const up = parts(lz([[0.001, -0.02], [0.034, -0.02], [0.034, 0.06], [0.058, 0.08], [0.058, 0.2], [0.066, 0.21], [0.066, 0.25], [0.055, 0.26], [0.055, l1 * 0.62], [0.062, l1 * 0.63], [0.062, l1 * 0.7], [0.05, l1 * 0.71], [0.05, l1 * 0.97], [0.056, l1 * 0.975], [0.056, l1], [0.001, l1]], l1), legPaint, v.body);
      const band = new THREE.Mesh(lz([[0.0515, l1 * 0.75], [0.0515, l1 * 0.93]], l1), dark);
      up.add(band);
      const ram = parts(lz([[0.001, -0.03], [0.032, -0.03], [0.044, 0.02], [0.044, d * 0.26], [0.05, d * 0.265], [0.05, d * 0.3], [0.036, d * 0.31], [0.036, l2], [0.001, l2]], l2), legPaint, v.body);
      ram.add(new THREE.Mesh(lz([[0.0365, d * 0.315], [0.0365, d * 0.5]], l2), chrome));
      brace('jack', up, ram, T, q, l1, l2, V(0, 1, 0));
      // the drag brace: two girders that fold upward at their joint
      const p = V(side * 0.175, -0.79, 0.52), e = V(k.x - side * 0.02, k.y + 0.02, k.z - 0.07), dd = p.distanceTo(e);
      brace('fold', parts(girder(dd * 0.42, 0.13, 0.1, 0.05, 2), legPaint, v.body), parts(girder(dd * 0.58 + 0.002, 0.1, 0.075, 0.05, 4), legPaint, v.body), p, e, dd * 0.42, dd * 0.58 + 0.002, V(-side * 0.3, 0.3, 1).normalize());
      // the thin jack that pulls it in
      const j = V(side * 0.2, -0.36, 0.9), jq = on(0.45).add(H).add(V(0, 0.05, 0)), jd = j.distanceTo(jq);
      brace('jack', parts(strip(new THREE.CylinderGeometry(0.02, 0.02, 1, 10).translate(0, 0.5, 0)), legPaint, v.body), parts(strip(new THREE.CylinderGeometry(0.011, 0.011, 1, 8).translate(0, 0.5, 0)), chrome, v.body), j, jq, jd * 0.6, jd * 0.8, V(0, 1, 0));
      r.extend = 0.04;
    } else {
      // the nose leg: gussets and a cross tube up in the bay, the barrel with its steering unit, the bright piston, the
      // one arm down the wheel's right side
      const dir = r.dir, foot = dir.clone().multiplyScalar((w.y + 0.3) / dir.y), L = foot.length(), on = (t: number) => dir.clone().multiplyScalar(L * t);
      const g: THREE.BufferGeometry[] = [rod(V(-0.17, 0.1, 0.01), V(0.17, 0.1, 0.01), 0.026, 0.026, 12), rod(on(-0.2), on(0.62), 0.05, 0.05, 18)];
      for (const s of [-1, 1]) {
        const t = new THREE.Shape([[0.03, 0.11], [0.165, 0.11], [0.05, -0.16], [0.03, -0.16]].map(([a, b]) => new THREE.Vector2(a, b)));
        t.holes.push(new THREE.Path().absarc(0.075, 0.04, 0.024, 0, Math.PI * 2, true));
        const e = new THREE.ExtrudeGeometry(t, { depth: 0.02, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.01);
        g.push(strip(s > 0 ? e : e.rotateY(Math.PI)));
      }
      for (const [a, b, q] of [[0.3, 0.34, 0.06], [0.42, 0.6, 0.066], [0.46, 0.5, 0.076], [0.6, 0.65, 0.07]]) g.push(rod(on(a), on(b), q, q, 18));
      // the steering motor across its front
      const m = on(0.5).add(V(0, 0, -0.075));
      g.push(rod(m.clone().add(V(-0.09, 0, 0)), m.clone().add(V(0.09, 0, 0)), 0.034, 0.034, 14), rod(m.clone().add(V(-0.12, 0, 0)), m.clone().add(V(0.12, 0, 0)), 0.02, 0.02, 12), strip(roundBox(0.06, 0.08, 0.07, 0.012).translate(m.x, m.y, m.z + 0.03)));
      parts(join(g), legPaint, leg.pivot);
      parts(join([-0.02, 0.025].map((x) => tube([V(x, 0.1, -0.055), on(0.15).add(V(x * 1.6, 0, -0.07)), on(0.35).add(V(x, 0, -0.085)), m.clone().add(V(x, 0.04, 0))], 0.007, 6, 16))), hose, leg.pivot);
      parts(rod(on(0.55), on(0.98), 0.037, 0.037, 18), chrome, low);
      const ax = 0.075 + 0.055;
      const fork = join([
        rod(on(0.9), on(1.0), 0.046, 0.05, 18),
        tube([foot.clone().add(V(-0.03, 0.01, 0)), foot.clone().add(V(0.05, 0.005, 0)), V(ax * 0.92, foot.y - 0.02, foot.z), V(ax + 0.012, (foot.y + w.y) / 2 + 0.04, (foot.z + w.z) / 2), V(ax + 0.005, w.y + 0.03, w.z), V(ax, w.y - 0.03, w.z)], 0.036, 10, 28),
        rod(V(ax + 0.03, w.y, w.z), V(-0.07, w.y, w.z), 0.034, 0.03, 14),
      ]);
      // (its arm and the brake lie on top of the folded wheel, where the intake's floor leaves them no room: apart, so
      // that they can be left out)
      const over = new THREE.Group();
      low.add(over);
      for (const c of [...low.children]) if ((c as THREE.Mesh).isMesh && !r.wheels.includes(c) && r.wheels.some((o) => o.position.distanceTo(c.position) < 1e-6)) over.add(c);
      parts(cut(fork, [below(V(-1, 0, 0), -0.04)])!, legPaint, over);
      parts(fork, legPaint, low);
      // the scissors behind
      const back = V(0, 0, 1).addScaledVector(dir, -dir.z).normalize(), la = on(0.63).addScaledVector(back, 0.06), lb = on(0.96).addScaledVector(back, 0.055), h = la.distanceTo(lb) / 2;
      const arm = () => parts(girder(h * 1.25, 0.07, 0.05, 0.022, 1), legPaint, leg.pivot);
      r.links = { upper: arm(), lower: arm(), a: la, b: lb, l1: h * 1.25, l2: h * 1.25, pole: back };
      // its lower part, from the collar down, stays in line until the leg is well on its way and then turns the wheel flat,
      // level under the intake's floor (GUESS: the last 10.8 degrees of level come at the collar)
      const C = on(0.62), end = new THREE.Group(), hold = new THREE.Group();
      end.position.copy(C);
      hold.position.copy(C).negate();
      hold.add(r.lower, r.links.upper, r.links.lower);
      end.add(hold);
      leg.pivot.add(end);
      const q = new THREE.Quaternion().setFromAxisAngle(leg.axis, 10.8 * D2R).multiply(new THREE.Quaternion().setFromAxisAngle(dir, 90 * D2R)), a = 2 * Math.acos(q.w);
      leg.turn = { o: end, axis: V(q.x, q.y, q.z).divideScalar(Math.sin(a / 2)).normalize(), angle: a, from: 0.42, hide: over };
      // the drag brace back to the bay's left wall: a long arm and a short one, which fold flat beside the leg
      const p = V(-0.185, -0.805, -1.62), e = on(0.4).add(H).add(V(-0.06, 0, 0.03)), dd = p.distanceTo(e), l1 = dd * 0.847;
      brace('fold', parts(girder(l1, 0.07, 0.08, 0.035, 5), legPaint, v.body), parts(girder(dd - l1 + 0.002, 0.08, 0.07, 0.035, 1), legPaint, v.body), p, e, l1, dd - l1 + 0.002, V(-1, 0, 0));
    }
  }
}
