// The F-16's landing gear: openings cut in the belly with the doors made of the very skin that was cut out (so they
// close flush), the bays behind them, the main legs' three struts and the nose leg's one-armed fork.
//
// The legs are built by buildGearSet (gear.ts), which folds, steers, rolls and strokes them; here their plain looks
// are taken off and these put in their place.
//
// The openings, the doors' hinge lines, the legs' pins and the way they fold were measured on War Thunder's animated F-16C
// Block 50, looked at through its viewer (no mesh of it is used); the wheels stand where the real jet's do (its track, its
// wheelbase, and a side-on photograph of 92-0893). GUESS: the small parts, sized by eye, good to about 3 cm.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, join, strip, lathe, rod, tube, roundBox, ring, mirrorHalf, offsetLoop, rrect } from './kit';
import { partMaterials } from './parts';
import { span, doorRod } from './gear';
import { frame } from './f15exBays';
import { band, brake, coil, flange, hose as pipe, plate as label } from './gearDetails';
import { aftBody, BODY_SUB } from './f16Shape';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** how the main legs fold: the pin's angles, the swing, the wheel's turn at the strut's end and when it starts, where that end is inboard of the wheel, and where along the strut the shock's foot stands */
const MAIN = { yaw: 31.62, tilt: -0.0702, swing: 85.9, turn: 61.7, from: 0.404, end: 0.18, foot: 0.86 };
/** the nose leg: its swing, when its wheel starts to turn, and the last degrees that bring it level */
const NOSE = { swing: 110, from: 0.6, level: 7.2 };

// ---------------------------------------------------------------------------
// cutting the skin
// ---------------------------------------------------------------------------

/** a side of a cutting box: what has n . p < d is inside */
export type Plane = { n: THREE.Vector3; d: number };
export const below = (n: THREE.Vector3, d: number): Plane => ({ n, d });

/** Take what lies inside every plane out of `g` (its own attributes kept, new edges clean); returns the piece. */
export function cut(g: THREE.BufferGeometry, planes: Plane[]): THREE.BufferGeometry | null {
  const names = Object.keys(g.attributes);
  const attrs = names.map((n) => g.attributes[n] as THREE.BufferAttribute);
  const sizes = attrs.map((a) => a.itemSize);
  const at = names.indexOf('position');
  const po = sizes.slice(0, at).reduce((a, b) => a + b, 0);
  const row = (i: number): number[] => {
    const r: number[] = [];
    for (let k = 0; k < attrs.length; k++) for (let c = 0; c < sizes[k]; c++) r.push(attrs[k].getComponent(i, c));
    return r;
  };
  const side = (r: number[], p: Plane) => r[po] * p.n.x + r[po + 1] * p.n.y + r[po + 2] * p.n.z - p.d;
  const add: number[][] = [], out: number[][] = [];
  const n = g.index ? g.index.count : attrs[0].count, order = g.index?.array, keep = new Uint32Array(n);
  let kept = 0;
  const fan = (poly: number[][], to: number[][]) => {
    for (let i = 1; i + 1 < poly.length; i++) to.push(poly[0], poly[i], poly[i + 1]);
  };
  // (which corners lie outside each plane, a bit a plane: worked out once a corner, most of them are nowhere near)
  const P = attrs[at], fars = Array.from({ length: Math.ceil(planes.length / 31) }, () => new Int32Array(P.count)), plain = P.array instanceof Float32Array && !(P as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute && P.itemSize === 3 ? P.array : null;
  planes.forEach((p, k) => {
    const { x, y, z } = p.n, d = p.d, far = fars[Math.floor(k / 31)], bit = 1 << k % 31;
    if (plain) for (let q = 0, o = 0; q < far.length; q++, o += 3) { if (plain[o] * x + plain[o + 1] * y + plain[o + 2] * z >= d) far[q] |= bit; }
    else for (let q = 0; q < far.length; q++) if (P.getX(q) * x + P.getY(q) * y + P.getZ(q) * z >= d) far[q] |= bit;
  });
  // (often all of it lies outside one plane)
  for (const far of fars) {
    let all = -1;
    for (let q = 0; q < far.length && all; q++) all &= far[q];
    if (all) return null;
  }
  let hit = false;
  for (let i = 0; i < n; i += 3) {
    const i0 = order ? order[i] : i, i1 = order ? order[i + 1] : i + 1, i2 = order ? order[i + 2] : i + 2;
    let away = false;
    for (const far of fars) if (far[i0] & far[i1] & far[i2]) away = true;
    if (away) {
      (keep[kept++] = i0), (keep[kept++] = i1), (keep[kept++] = i2);
      continue;
    }
    hit = true;
    let poly = [row(i0), row(i1), row(i2)];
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
      geo.setAttribute(name, new THREE.BufferAttribute(arr, s));
    });
  };
  const first = attrs[0].count;
  pack(add, g, attrs);
  const whole = new Uint32Array(kept + add.length);
  whole.set(keep.subarray(0, kept));
  for (let i = 0; i < add.length; i++) whole[kept + i] = first + i;
  g.setIndex(whole.some((i) => i >= 65535) ? new THREE.BufferAttribute(whole, 1) : new THREE.BufferAttribute(new Uint16Array(whole), 1));
  if (!out.length) return null;
  const piece = new THREE.BufferGeometry();
  pack(out, piece, null);
  piece.setIndex(out.map((_, i) => i));
  return piece;
}

/** A sheet made solid: `skin` moved in by a, and by b (both along its normals), with its edges closed. Faces inward. */
function lining(skin: THREE.BufferGeometry, a: number, b: number, within?: (m: THREE.Vector3) => boolean): THREE.BufferGeometry {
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
    if (within?.(m)) continue;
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
  /** the line it turns about */
  axis: THREE.Vector3;
  /** how far it opens (deg) */
  open: number;
}

export interface Door {
  leg: GearLeg;
  /** the piece of skin it is made of (the door's own frame) */
  skin: THREE.Mesh;
}

function door(v: AirframeVisual, d: DoorSpec, mats: { paint: THREE.Material; inner: THREE.Material }): Door {
  const pieces: THREE.BufferGeometry[] = [];
  for (const o of v.body.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== mats.paint) continue;
    const c = cut(m.geometry, d.planes);
    if (c) pieces.push(c);
  }
  return hang(v, join(pieces), d, mats, (m) => d.planes.every((q) => m.dot(q.n) < q.d - 0.004));
}

/** Hang a piece cut from the skin on its hinge as a door; `within` tells the joints inside it from its edges. */
export function hang(v: AirframeVisual, skin: THREE.BufferGeometry, d: Omit<DoorSpec, 'planes'>, mats: { paint: THREE.Material; inner: THREE.Material }, within: (m: THREE.Vector3) => boolean, thick = DOOR_T): Door {
  const pivot = new THREE.Group();
  pivot.position.copy(d.hinge);
  v.body.add(pivot);
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(g.translate(-d.hinge.x, -d.hinge.y, -d.hinge.z), m);
    o.castShadow = o.receiveShadow = true;
    pivot.add(o);
    return o;
  };
  add(lining(skin, 0, thick, within), mats.inner);
  // (the same skin again a hair further in, behind the joints)
  const back = skin.clone(), bp = back.attributes.position as THREE.BufferAttribute, bn = back.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) bp.setXYZ(i, bp.getX(i) - bn.getX(i) * 0.004, bp.getY(i) - bn.getY(i) * 0.004, bp.getZ(i) - bn.getZ(i) * 0.004);
  add(back, mats.paint);
  const face = add(skin, mats.paint);
  face.userData.skin = true;
  const leg: GearLeg = { pivot, axis: d.axis.clone().normalize(), retractDeg: -d.open, hideWhenUp: [], door: true, flush: true };
  v.gear.push(leg);
  return { leg, skin: face };
}

/** a door's thickness */
export const DOOR_T = 0.014;

/** a triangle cut along the lines k = 0, d, 2 d ... */
function sliced(t: THREE.Vector3[], k: 'x' | 'y', d: number): THREE.Vector3[][] {
  const lo = Math.min(t[0][k], t[1][k], t[2][k]), hi = Math.max(t[0][k], t[1][k], t[2][k]), out: THREE.Vector3[][] = [];
  let rest = t;
  for (let i = Math.floor(lo / d + 1e-6) + 1; i * d < hi - 1e-6; i++) {
    const at = i * d, under: THREE.Vector3[] = [], over: THREE.Vector3[] = [];
    rest.forEach((a, j) => {
      const b = rest[(j + 1) % rest.length], u = a[k] - at, w = b[k] - at;
      if (u <= 1e-9) under.push(a);
      if (u >= -1e-9) over.push(a);
      if ((u < -1e-9 && w > 1e-9) || (u > 1e-9 && w < -1e-9)) { const m = a.clone().lerp(b, u / (u - w)); m[k] = at; under.push(m); over.push(m); }
    });
    if (under.length > 2) out.push(under);
    rest = over;
  }
  if (rest.length > 2) out.push(rest);
  return out.flatMap((p) => p.slice(2).map((c, i) => [p[0], p[i + 1], c]));
}

/** a point of a door's inner face, and which way is in: by how far along the jet (z) and how far down the door from its hinge (a) */
export type Face = (z: number, a: number) => { p: THREE.Vector3; n: THREE.Vector3 };

/** A flat outline (z, a), with its holes, `h` thick, laid on a door's inner face: how the pressed panel inside is made. Where |a| lies between the first two numbers of `bend` it is cut in steps of the third. `cells`: cut along straight lines this far apart (z, a) instead, which takes far fewer triangles on a long panel. */
export function press(face: Face, outline: P2[], holes: P2[][], h: number, base = 0, bend?: [number, number, number], cells?: P2): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
  for (const q of holes) s.holes.push(new THREE.Path(q.map(([a, b]) => new THREE.Vector2(a, b))));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }), q = g.attributes.position;
  // (cut fine enough to follow the door's curve)
  let tris: THREE.Vector3[][] = [];
  for (let i = 0; i < q.count; i += 3) tris.push([0, 1, 2].map((k) => V(q.getX(i + k), q.getY(i + k), q.getZ(i + k))));
  const step = (a: number, b: number) => (bend && Math.max(Math.abs(a), Math.abs(b)) > bend[0] && Math.min(Math.abs(a), Math.abs(b)) < bend[1] ? bend[2] : 0.075);
  if (cells) for (const [k, d] of [['x', cells[0]], ['y', cells[1]]] as const) tris = tris.flatMap((t) => sliced(t, k, d));
  else for (let pass = 0; pass < (bend ? 16 : 9); pass++) {
    let more = false;
    tris = tris.flatMap((t) => {
      const long = (p: THREE.Vector3, q: THREE.Vector3) => Math.max(Math.abs(p.y - q.y) / step(p.y, q.y), Math.abs(p.x - q.x) / 0.16), l0 = long(t[0], t[1]), l1 = long(t[1], t[2]), l2 = long(t[2], t[0]), L = Math.max(l0, l1, l2), k = l0 === L ? 0 : l1 === L ? 1 : 2;
      if (L < 1) return [t];
      more = true;
      const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], m = a.clone().add(b).multiplyScalar(0.5);
      return [[a, m, c], [m, b, c]];
    });
    if (!more) break;
  }
  const pos: number[] = [];
  // (the left and the right door run opposite ways round: every face looks into the bay)
  const [z0, a0] = outline[0], o0 = face(z0, a0), turned = face(z0 + 0.01, a0).p.sub(o0.p).cross(face(z0, a0 + 0.01).p.sub(o0.p)).dot(o0.n) < 0;
  const known = new Map<number, Map<number, ReturnType<Face>>>();
  for (const t of tris) for (const p of turned ? [t[0], t[2], t[1]] : t) {
    // (every point is a corner of several triangles, and there again on the other side of the plate)
    let col = known.get(p.x), f = col?.get(p.y);
    if (!col) known.set(p.x, (col = new Map()));
    if (!f) col.set(p.y, (f = face(p.x, p.y)));
    const k = DOOR_T - 0.002 + base + p.z;
    pos.push(f.p.x + f.n.x * k, f.p.y + f.n.y * k, f.p.z + f.n.z * k);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  o.computeVertexNormals();
  return o;
}
/** a round-cornered outline, (z0..z1) by (a0..a1) */
export const slab = (z0: number, z1: number, a0: number, a1: number, r: number, sub = 4): P2[] => rrect((z0 + z1) / 2, (a0 + a1) / 2, (z1 - z0) / 2, (a1 - a0) / 2, Math.min(r, (z1 - z0) / 2 - 1e-4, (a1 - a0) / 2 - 1e-4), sub);
/** a pocket in the panel: a raised bead round it, its floor in shade */
export const pocket = (face: Face, outline: P2[], w = 0.014, h = 0.01): THREE.BufferGeometry[] => [tint(press(face, outline, [offsetLoop(outline, -w)], h), 1.1), tint(press(face, offsetLoop(outline, -w), [], 0.0045), 0.72)];
/** the same grey all over (vertex colours) */
export function tint(g: THREE.BufferGeometry, t: number): THREE.BufferGeometry {
  const s = strip(g);
  s.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(s.attributes.position.count * 3).fill(t), 3));
  return s;
}

// ---------------------------------------------------------------------------
// bays
// ---------------------------------------------------------------------------

export type Tint = [number, number, number];
/** what a bay is made of, each piece with its tint, merged into one mesh that gets darker the further in it is */
export class Bay {
  private parts: THREE.BufferGeometry[] = [];
  add(g: THREE.BufferGeometry, t: Tint | number = 1): void {
    const s = strip(g), c = typeof t === 'number' ? [t, t, t] : t, a = new Float32Array(s.attributes.position.count * 3);
    for (let i = 0; i < a.length; i++) a[i] = c[i % 3];
    s.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.parts.push(s);
  }
  build(y0: number, y1: number): THREE.BufferGeometry {
    const g = join(this.parts), p = g.attributes.position as THREE.BufferAttribute, c = g.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0))), s = 1 - 0.32 * k;
      c.setXYZ(i, c.getX(i) * s, c.getY(i) * s, c.getZ(i) * s * 0.98);
    }
    return g;
  }
}

/** a trough along z: `sec` from one edge of the opening up over the roof to the other */
export function trough(sec: (z: number) => P2[], zs: number[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const S = zs.map(sec), n = S[0].length;
  const q = (a: P2, za: number, b: P2, zb: number, c: P2, zc: number) => pos.push(a[0], a[1], za, b[0], b[1], zb, c[0], c[1], zc);
  for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j + 1 < n; j++) {
    q(S[i][j], zs[i], S[i + 1][j], zs[i + 1], S[i][j + 1], zs[i]);
    q(S[i][j + 1], zs[i], S[i + 1][j], zs[i + 1], S[i + 1][j + 1], zs[i + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** the wall across a trough's end: its section, and the skin's curve under it back to the start */
export const bulkhead = (sec: P2[], skin: P2[], z: number): THREE.BufferGeometry => new THREE.ShapeGeometry(new THREE.Shape([...sec, ...skin].map(([a, b]) => new THREE.Vector2(a, b)))).translate(0, 0, z);

// ---------------------------------------------------------------------------
// legs
// ---------------------------------------------------------------------------

/** take off what buildLeg made, but the wheels (with their brakes) and what moves them */
export function bare(v: AirframeVisual, leg: GearLeg): { low: THREE.Object3D; parts: (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => THREE.Mesh } {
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

/** A machined girder along +y from 0 to 1, `len` long in fact: two flanges and a web with round-cornered pockets through it. */
function girder(len: number, w0: number, w1: number, t: number, holes: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-w0 / 2, 0); s.lineTo(w0 / 2, 0); s.lineTo(w1 / 2, len); s.lineTo(-w1 / 2, len); s.closePath();
  const step = (len * 0.9) / holes;
  for (let k = 0; k < holes; k++) {
    const y0 = len * 0.05 + step * k + step * 0.13, y1 = y0 + step * 0.74, w = (y: number) => (w0 + ((w1 - w0) * y) / len) / 2 - 0.016;
    const r = Math.min(w(y0), w(y1), (y1 - y0) / 2) * 0.55;
    const c: P2[] = [[-w(y0), y0], [w(y0), y0], [w(y1), y1], [-w(y1), y1]];
    const p = new THREE.Path();
    c.forEach((q, i) => {
      const a = c[(i + 3) % 4], b = c[(i + 1) % 4], u = (m: P2): P2 => { const l = Math.hypot(m[0] - q[0], m[1] - q[1]); return [q[0] + ((m[0] - q[0]) / l) * r, q[1] + ((m[1] - q[1]) / l) * r]; };
      const i0 = u(a), i1 = u(b);
      if (i) p.lineTo(i0[0], i0[1]);
      else p.moveTo(i0[0], i0[1]);
      p.quadraticCurveTo(q[0], q[1], i1[0], i1[1]);
    });
    p.closePath();
    s.holes.push(p);
  }
  const parts = [strip(new THREE.ExtrudeGeometry(s, { depth: t * 0.3, bevelEnabled: false, curveSegments: 4 }).translate(0, 0, -t * 0.15))];
  for (const sx of [-1, 1]) {
    const a = Math.atan2(((w1 - w0) / 2) * sx, len);
    parts.push(strip(new THREE.BoxGeometry(0.013, len, t).translate(0, len / 2, 0).rotateZ(-a).translate((sx * (w0 - 0.012)) / 2, 0, 0)));
  }
  // (the stiffeners across it, between the pockets, and the pins through its ends)
  for (let k = 1; k < holes; k++) parts.push(strip(new THREE.BoxGeometry(w0 + ((w1 - w0) * k) / holes - 0.01, 0.01, t * 0.8).translate(0, len * 0.05 + step * k, 0)));
  for (const [y, w] of [[0, w0], [len, w1]]) parts.push(strip(new THREE.CylinderGeometry(t * 0.62, t * 0.62, w + 0.03, 14).rotateZ(Math.PI / 2).translate(0, y, 0)));
  return join(parts).scale(1, 1 / len, 1);
}

/**
 * The highest point of a surface straight below (x, z), seen from 1.5 m up, or null: just what a THREE.Raycaster finds
 * on it (the same triangle test, both sides). The triangles are sorted onto a grid in plan first, so each ray is tested
 * only against those over its cell. Testing each of thousands of rays against the whole door took 5 s a jet.
 */
export function skinAbove(g: THREE.BufferGeometry): (x: number, z: number) => number | null {
  const CELL = 0.03, PAD = 1e-5;
  const pos = g.attributes.position as THREE.BufferAttribute, ix = g.index, n = ix ? ix.count : pos.count;
  const bins = new Map<number, number[]>();
  const key = (i: number, k: number) => i * 65536 + k;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
  const corner = (i: number) => (ix ? ix.getX(i) : i);
  for (let i = 0; i + 2 < n; i += 3) {
    a.fromBufferAttribute(pos, corner(i));
    b.fromBufferAttribute(pos, corner(i + 1));
    c.fromBufferAttribute(pos, corner(i + 2));
    const j1 = Math.floor((Math.max(a.x, b.x, c.x) + PAD) / CELL), k1 = Math.floor((Math.max(a.z, b.z, c.z) + PAD) / CELL);
    for (let j = Math.floor((Math.min(a.x, b.x, c.x) - PAD) / CELL); j <= j1; j++) {
      for (let k = Math.floor((Math.min(a.z, b.z, c.z) - PAD) / CELL); k <= k1; k++) {
        const l = bins.get(key(j, k));
        if (l) l.push(i);
        else bins.set(key(j, k), [i]);
      }
    }
  }
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  return (x, z) => {
    ray.origin.set(x, 1.5, z);
    let y: number | null = null;
    for (const i of bins.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      a.fromBufferAttribute(pos, corner(i));
      b.fromBufferAttribute(pos, corner(i + 1));
      c.fromBufferAttribute(pos, corner(i + 2));
      if (ray.intersectTriangle(a, b, c, false, hit) && (y === null || hit.y > y)) y = hit.y;
    }
    return y;
  };
}

/** Doors, bays and legs, over what buildGearSet made. `num` is the number painted on the nose door. */
export function buildGear16(v: AirframeVisual, paint: THREE.Material, num: string): void {
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const white = std(0x9a9d98, 0.62, 0.08), rib = std(0x999c97, 0.58, 0.08, { vertexColors: true }), legPaint = std(0xb6b5a9, 0.5, 0.1);
  const bayMat = std(0xb4b7b1, 0.78, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xe2e6e9, 0.16, 0.95);
  const dark = std(0x33373a, 0.6, 0.4), hose = std(0x17191a, 0.7, 0.1);
  const legs = v.gear.filter((g) => g.rig);
  const copper = std(0x8d7a63, 0.45, 0.5), ink = std(0xd6d7d2, 0.6, 0.05), steel = std(0x9ea2a2, 0.45, 0.5), hingeTube = std(0x7d8080, 0.5, 0.45);
  const onPivot = (leg: GearLeg, gs: THREE.BufferGeometry[], m: THREE.Material) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    o.userData.detail = true;
    leg.pivot.add(o);
    return o;
  };
  /** the skin's height at (x, z) on a shut door, in the door's own frame */
  const skins = new Map<THREE.BufferGeometry, (x: number, z: number) => number | null>();
  const skinY = (d: Door, x: number, z: number) => {
    let at = skins.get(d.skin.geometry);
    if (!at) skins.set(d.skin.geometry, (at = skinAbove(d.skin.geometry)));
    const y = at(x, z);
    if (y === null) throw new Error('f16Gear: no door at ' + x.toFixed(3) + ', ' + z.toFixed(3));
    return y;
  };
  /**
   * A door's actuator, as the animated model has one on each main door and on the nose door: its cylinder hung from a
   * bracket in the bay (P, body frame), its rod's eye on a pair of lugs on the door's inner face (Q, the shut door's
   * frame). It stretches and turns to follow the door as it swings (gear.ts, doorRod).
   */
  const actuator = (leg: GearLeg, P: THREE.Vector3, Q: THREE.Vector3, r: number, bay: Bay) => {
    const prof: P2[] = [[0, 0], [r * 0.5, 0], [r * 0.5, 0.5], [r * 1.15, 0.51], [r * 1.15, 0.57], [r, 0.58], [r, 0.9], [r * 1.1, 0.91], [r * 1.1, 0.96], [r * 0.6, 0.97], [r * 0.6, 1], [0, 1]];
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), steel);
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
    bay.add(roundBox(0.06, 0.05, 0.05, 0.008).translate(P.x, P.y + 0.01, P.z));
  };

  // --- the main bays and their doors. The openings are the model's: from the hinge line on the body's side round under it
  // to the keel, whose strip between the two bays widens toward the front
  const Z0 = -0.232, Z1 = 1.496, HY = -0.372, HZ = 0.64, HX = 0.703, TAPER = 0.041, SLOT = 0.105, CUT_Z = 0.42, CUT_X = 0.25;
  const hx = (z: number) => HX - (z - HZ) * TAPER;
  const slot = (z: number) => SLOT + Math.max(0, CUT_Z - z) * ((CUT_X - SLOT) / (CUT_Z - Z0));
  const half = [...BODY_SUB, ...BODY_SUB.slice().reverse()];
  /** the skin round the opening at z (right side): from the hinge line down and in to the keel's strip */
  const under = (z: number): P2[] => {
    const all = ring(mirrorHalf(aftBody(z)), half).filter(([x, y]) => x > 0.02 && y < -0.2).sort((a, b) => Math.atan2(b[1] + 0.2, b[0]) - Math.atan2(a[1] + 0.2, a[0]));
    const out: P2[] = [], x1 = slot(z);
    const mix = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i < all.length; i++) {
      const b = all[i], a = all[i - 1];
      if (a && a[1] > HY && b[1] <= HY) out.push(mix(a, b, (HY - a[1]) / (b[1] - a[1])));
      if (a && a[0] > x1 && b[0] <= x1) { out.push(mix(a, b, (x1 - a[0]) / (b[0] - a[0]))); break; }
      if (b[1] < HY && b[0] > x1) out.push(b);
    }
    return out;
  };
  for (const s of [-1, 1]) {
    const cx = (CUT_Z - Z0) / Math.hypot(CUT_Z - Z0, CUT_X - SLOT), cz = (CUT_X - SLOT) / Math.hypot(CUT_Z - Z0, CUT_X - SLOT);
    const D = door(v, {
      planes: [below(V(-s, 0, 0), -SLOT), below(V(0, 1, 0), HY), below(V(0, 0, 1), Z1), below(V(0, 0, -1), -Z0), below(V(-s * cx, 0, -cz), -cx * SLOT - cz * CUT_Z)],
      hinge: V(s * HX, HY, HZ), axis: V(-s * TAPER, 0, 1), open: s * 88.5,
    }, { paint, inner: white });
    const d = D.leg, o = d.pivot.position;
    // (sections of the skin over the door's length, each by the distance down from the hinge)
    const rows = Array.from({ length: 25 }, (_, i) => {
      const z = Z0 + ((Z1 - Z0) * i) / 24, p = under(z), l = [0];
      for (let k = 1; k < p.length; k++) l.push(l[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
      return { z, p, l };
    });
    const onRow = (r: (typeof rows)[number], a: number) => {
      let k = 1;
      while (k + 1 < r.l.length && r.l[k] < a) k++;
      const t = (a - r.l[k - 1]) / (r.l[k] - r.l[k - 1] || 1), A = r.p[k - 1], B = r.p[k], dx = B[0] - A[0], dy = B[1] - A[1], n = Math.hypot(dx, dy) || 1;
      return { x: A[0] + dx * t, y: A[1] + dy * t, nx: dy / n, ny: -dx / n };
    };
    const face: Face = (z, a) => {
      const f = Math.min(23.999, Math.max(0, ((z - Z0) / (Z1 - Z0)) * 24)), i = Math.floor(f), t = f - i, A = onRow(rows[i], a), B = onRow(rows[i + 1], a), m = (p: number, q: number) => p + (q - p) * t;
      return { p: V(s * m(A.x, B.x) - o.x, m(A.y, B.y) - o.y, z - o.z), n: V(s * m(A.nx, B.nx), m(A.ny, B.ny), 0).normalize() };
    };
    /** how far it is from the hinge to the door's inner edge */
    const deep = (z: number) => { const r = rows[Math.round(((z - Z0) / (Z1 - Z0)) * 24)]; return r.l[r.l.length - 1]; };
    // inside: a panel pressed over the door, a flange round its rim, and pockets in it. GUESS: the pockets' places, good to 3 cm
    {
      const zs = [Z0 + 0.012, -0.05, 0.12, 0.28, CUT_Z, 0.7, 1.0, 1.25, Z1 - 0.012];
      const rim: P2[] = [[zs[0], 0.03], [Z1 - 0.012, 0.03], ...zs.slice().reverse().map((z): P2 => [z, deep(z) - 0.012])];
      const inner: P2[] = [[zs[0] + 0.035, 0.065], [Z1 - 0.047, 0.065], [Z1 - 0.047, deep(Z1) - 0.05], [CUT_Z, deep(CUT_Z) - 0.05], [0.12, deep(0.12) - 0.05], [zs[0] + 0.035, deep(Z0) - 0.055]];
      const g = [tint(press(face, rim, [inner], 0.012), 1.1)];
      for (const a of [0.24, 0.39, 0.54]) g.push(...pocket(face, slab(0.8, 1.1, a - 0.032, a + 0.032, 0.03)));
      g.push(...pocket(face, slab(1.16, 1.41, 0.16, 0.66, 0.05)), ...pocket(face, slab(0.52, 0.74, 0.3, 0.62, 0.04)));
      g.push(...pocket(face, [[-0.13, 0.42], [-0.02, 0.2], [0.3, 0.13], [0.42, 0.16], [0.44, 0.24], [0.3, 0.3], [0.05, 0.36], [-0.05, 0.5], [-0.12, 0.5]]));
      g.push(...pocket(face, [[0.02, 0.5], [0.12, 0.42], [0.4, 0.36], [0.45, 0.42], [0.45, 0.62], [0.38, 0.68], [0.1, 0.6]]));
      // the arm down its front edge that the actuator pulls on, and the spike under its middle hinge
      g.push(tint(press(face, [[Z0 + 0.028, 0.02], [Z0 + 0.05, 0.02], [Z0 + 0.05, deep(Z0) - 0.03], [Z0 + 0.028, deep(Z0) - 0.03]], [], 0.05), 1.1));
      for (let k = 0; k < 5; k++) g.push(tint(press(face, slab(HZ - 0.009, HZ + 0.009, 0.03, 0.09 + k * 0.03, 0.003, 1), [], 0.045 - k * 0.008), 1.15));
      onPivot(d, g, rib);
    }
    const mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    // the bay: up from the keel's strip, over the duct's round trunk, and down the outer wall to the hinge line
    const RB = 0.4, YB = -0.04;
    const right = (z: number): P2[] => {
      const u = under(z), k = u[u.length - 1], h = hx(z);
      return [[k[0], k[1]], [0.035, -0.725], [0.025, -0.442], ...[8, 22, 36, 50, 64, 77].map((e): P2 => [RB * Math.sin(e * D2R), YB - RB * Math.cos(e * D2R)]), [0.44, -0.1], [h - 0.1, -0.13], [h - 0.03, -0.24], [h - 0.012, -0.35], [h, HY]];
    };
    const at = (z: number) => mir(right(z)), roof = (z: number) => mir(right(z).slice(2, -1));
    const bay = new Bay();
    bay.add(trough(at, [Z0, -0.05, 0.12, CUT_Z, 0.7, 1.0, 1.25, Z1]));
    for (const z of [Z0, Z1]) {
      const r = at(z), u = under(z).slice(1, -1);
      bay.add(bulkhead(r, s > 0 ? u : u.map(([x, y]): P2 => [-x, y]).reverse(), z), 0.9);
    }
    // frames over the trunk, the front wall's ribs, the beam along the hinge line and a second one above it
    for (const [z, w, dp] of [[-0.1, 0.02, 0.03], [0.045, 0.03, 0.035], [0.25, 0.045, 0.035], [0.45, 0.02, 0.03], [0.87, 0.03, 0.035], [1.1, 0.02, 0.03], [1.31, 0.03, 0.035]]) bay.add(frame(roof(z), z, dp, w), 1.12);
    for (const [x, y, h, t] of [[0.3, -0.56, 0.4, 0.25], [0.4, -0.5, 0.4, 0.12], [0.5, -0.44, 0.36, 0], [0.59, -0.38, 0.26, -0.15]]) bay.add(new THREE.BoxGeometry(0.012, h, 0.022).rotateZ(-s * t).translate(s * x, y, Z0 + 0.01), 1.15);
    const along = (x: number, y: number, w: number, h: number, t = 1.1) => bay.add(new THREE.BoxGeometry(w, h, Z1 - Z0 - 0.01).rotateY(-s * Math.atan(TAPER)).translate(s * (hx((Z0 + Z1) / 2) - x), y, (Z0 + Z1) / 2), t);
    along(0.034, -0.352, 0.03, 0.036);
    along(0.075, -0.17, 0.02, 0.05, 1);
    // pipes, a valve block, boxes in the outer corner and a red-edged placard on the trunk
    const on = (e: number, r = RB): [number, number] => [r * Math.sin(e * D2R), YB - r * Math.cos(e * D2R)];
    const pipe = (r: number, t: number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x * s, y, z)), r, 6, 18), t);
    pipe(0.009, 0.8, [...on(20, 0.385), Z0], [...on(22, 0.38), 0.3], [...on(18, 0.38), 0.7], [...on(26, 0.38), 1.0], [...on(24, 0.385), Z1]);
    pipe(0.007, 0.35, [...on(48, 0.385), Z0], [...on(44, 0.38), 0.2], [...on(52, 0.38), 0.6], [...on(38, 0.375), 0.74], [...on(40, 0.38), Z1]);
    pipe(0.011, 0.95, [...on(66, 0.385), 0.5], [...on(62, 0.375), 0.8], [...on(66, 0.385), Z1]);
    pipe(0.012, 0.9, [0.06, -0.7, Z0], [0.05, -0.69, 0.4], [0.06, -0.7, Z1]);
    const box = (e: number, z: number, w: number, h: number, l: number, t: Tint | number, r = RB - 0.005) => { const [x, y] = on(e, r); bay.add(roundBox(w, h, l, 0.008).rotateZ(s * e * D2R).translate(s * x, y, z), t); };
    box(30, 1.0, 0.07, 0.05, 0.13, 1.1);
    box(12, 0.95, 0.05, 0.04, 0.07, 0.8);
    box(40, 0.72, 0.13, 0.008, 0.13, [1.05, 0.22, 0.2]);
    box(40, 0.72, 0.105, 0.01, 0.105, [1.25, 1.1, 0.2]);
    box(26, 0.14, 0.16, 0.012, 0.13, 1.05);
    for (const z of [0.15, 0.35, 0.78, 0.98, 1.2]) bay.add(roundBox(0.085, 0.05, 0.13, 0.01).translate(s * (hx(z) - 0.17), -0.14, z), 0.28);
    // the fittings the leg hangs from: the lower strut's and the drag brace's in the keel, the shock strut's on the rear wall
    bay.add(roundBox(0.075, 0.09, 0.06, 0.012).translate(s * 0.066, -0.735, 1.46), 1.05);
    bay.add(roundBox(0.05, 0.1, 0.11, 0.012).translate(s * 0.082, -0.72, 0.65), 1.05);
    bay.add(roundBox(0.11, 0.13, 0.05, 0.015).translate(s * 0.5, -0.5, 1.474), 1.05);
    // the link across the bay that locks the door: a rod with its spring from the keel out to the door's middle hinge
    {
      const a = V(s * 0.09, -0.66, HZ), b = V(s * (HX - 0.03), -0.4, HZ), u = b.clone().sub(a).normalize(), L = a.distanceTo(b), q = (t: number) => a.clone().addScaledVector(u, L * t);
      bay.add(rod(q(0), q(1), 0.009, 0.009, 8), 1.05);
      for (const [t0, t1, r] of [[0, 0.1, 0.02], [0.45, 0.62, 0.016], [0.72, 0.78, 0.024], [0.9, 1, 0.022]]) bay.add(rod(q(t0), q(t1), r, r, 10), 1.05);
      for (let k = 0; k < 9; k++) bay.add(rod(q(0.13 + k * 0.034), q(0.147 + k * 0.034), 0.017, 0.017, 10), 0.4);
      bay.add(roundBox(0.03, 0.07, 0.07, 0.008).translate(a.x, a.y, a.z), 1.05);
    }
    // the door's hinge, as the model has it: one long tube down its outer edge, its knuckles in a row, on a leaf along
    // the door's inner face; and its actuator at the bay's front, from the front wall to the arm at the door's inner edge.
    // GUESS: sizes
    {
      const f = face(HZ, 0.03), dd = face(HZ, 0.05).p.clone().sub(face(HZ, 0.01).p).normalize(), n = f.n, a = -Math.atan(TAPER) * s;
      const u0 = Z0 + 0.03 - HZ, u1 = Z1 - 0.03 - HZ, k = Math.floor((u1 - u0) / 0.08), step = (u1 - u0) / k;
      const g: THREE.BufferGeometry[] = [];
      const leaf = dd.clone().multiplyScalar(0.03).addScaledVector(n, DOOR_T);
      g.push(new THREE.BoxGeometry(0.05, 0.005, u1 - u0).rotateZ(Math.atan2(dd.y, dd.x)).translate(leaf.x, leaf.y, (u0 + u1) / 2).rotateY(a));
      const kn = dd.clone().multiplyScalar(0.012).addScaledVector(n, DOOR_T + 0.01);
      for (let j = 0; j < k; j++) g.push(new THREE.CylinderGeometry(0.012, 0.012, step - 0.012, 12).rotateX(Math.PI / 2).translate(kn.x, kn.y, u0 + step * (j + 0.5)).rotateY(a));
      onPivot(d, g, hingeTube).name = 'door-hinge';
      const qz = -0.192 - HZ, qx = s * 0.305 - o.x;
      actuator(d, V(s * 0.561, -0.455, -0.192), V(qx, skinY(D, qx, qz) + 0.06, qz), 0.026, bay);
    }
    d.hideWhenUp.push(v.addMesh(bay.build(-0.66, -0.16), bayMat, v.body, false));
  }

  // --- the nose bay and its one door, hung from the right on arms that swing it clear of the wheel; its rear corners are
  // cut off, as on the model
  const nz0 = -2.608, nz1 = -1.1, nw = 0.25, nc = 0.12, nh = V(0.288, -0.869, -1.921);
  const ND = door(v, {
    planes: [below(V(0, 1, 0), -0.79), below(V(1, 0, 0), nw), below(V(-1, 0, 0), nw), below(V(0, 0, 1), nz1), below(V(0, 0, -1), -nz0),
      below(V(Math.SQRT1_2, 0, Math.SQRT1_2), (nw + nz1 - nc) * Math.SQRT1_2), below(V(-Math.SQRT1_2, 0, Math.SQRT1_2), (nw + nz1 - nc) * Math.SQRT1_2)],
    hinge: nh, axis: V(0, 0, 1), open: 88.5,
  }, { paint, inner: white }), nd = ND.leg;
  const inX = (x: number) => Math.min(nw - 0.003, Math.max(0.003 - nw, x));
  /** the skin's height over the nose door, body frame */
  const ny = (x: number, z: number) => skinY(ND, inX(x) - nh.x, Math.min(nz1 - nc - 0.01, Math.max(nz0 + 0.004, z)) - nh.z) + nh.y;
  const nface: Face = (z, a) => {
    const x = nw - a, e = 0.01, y = ny(x, z), k = (ny(x + e, z) - ny(x - e, z)) / (Math.abs(inX(x + e) - inX(x - e)) || 1);
    return { p: V(x - nh.x, y - nh.y, z - nh.z), n: V(-k, 1, 0).normalize() };
  };
  {
    const roof = (z: number) => -0.742 + Math.max(0, z + 1.85) * 0.085;
    const wide = (z: number) => nw - Math.max(0, z - (nz1 - nc)) - 0.001;
    const sec = (z: number): P2[] => {
      const x = wide(z), y = roof(z);
      return [[-x, ny(-x, z)], [-x, y - 0.03], [-x + 0.03, y], [x - 0.03, y], [x, y - 0.03], [x, ny(x, z)]];
    };
    const bay = new Bay();
    bay.add(trough(sec, [nz0, -2.2, -1.85, nz1 - nc, nz1]));
    for (const z of [nz0, nz1]) {
      const x = wide(z);
      bay.add(bulkhead(sec(z), [0.5, 0, -0.5].map((t): P2 => [x * t, ny(x * t, z)]), z), 0.9);
    }
    // frames across the roof, two rails down its rear half, pipes along its left wall
    for (const [z, w] of [[-2.45, 0.03], [-2.18, 0.03], [-1.96, 0.02], [-1.74, 0.03], [-1.54, 0.05], [-1.2, 0.05]]) bay.add(new THREE.BoxGeometry(2 * wide(z) - 0.01, 0.02, w).translate(0, roof(z) - 0.008, z), 1.15);
    for (const x of [-0.1, 0.1]) bay.add(new THREE.BoxGeometry(0.022, 0.018, 0.36).rotateX(-0.085).translate(x, roof(-1.37) - 0.009, -1.37), 1.1);
    bay.add(new THREE.BoxGeometry(0.07, 0.012, 1.3).translate(0, -0.742, -1.92), 0.8);
    for (const [x, y] of [[-0.225, -0.785], [-0.215, -0.77], [0.225, -0.78]]) bay.add(tube([V(x, y, nz0), V(x * 0.97, y + 0.004, -1.9), V(x, y + 0.02, nz1 - nc - 0.02)], 0.007, 6, 12), 0.5);
    for (const [x, z, t] of [[0.17, -1.42, 0.35], [-0.17, -1.4, 0.35], [0.15, -2.06, 0.9]] as const) bay.add(roundBox(0.07, 0.03, 0.12, 0.008).translate(x, roof(z) - 0.012, z), t);
    // the door's actuator at the bay's front, from under the roof on the right to the door's left half. GUESS: as the main ones
    {
      const qx = -0.157 - nh.x, qz = -2.47 - nh.z;
      actuator(nd, V(0.175, -0.782, -2.47), V(qx, skinY(ND, qx, qz) + 0.044, qz), 0.015, bay);
    }
    nd.hideWhenUp.push(v.addMesh(bay.build(-0.9, -0.66), bayMat, v.body, false));
    // inside the door: its rim, the long pockets down it, the stepped pad at its front and the box along its free edge
    const L = 2 * nw, z0 = nz0 + 0.012, z1 = nz1 - 0.012;
    const rim: P2[] = [[z0, 0.012], [z1 - nc, 0.012], [z1, nc + 0.012], [z1, L - nc - 0.012], [z1 - nc, L - 0.012], [z0, L - 0.012]];
    const g = [tint(press(nface, rim, [offsetLoop(rim, -0.024)], 0.012), 1.1)];
    g.push(...pocket(nface, slab(-2.1, -1.22, 0.14, 0.172, 0.014)), ...pocket(nface, slab(-1.52, -1.24, 0.24, 0.272, 0.014)));
    g.push(tint(press(nface, [[-2.5, 0.2], [-2.02, 0.2], [-2.0, 0.24], [-1.93, 0.24], [-1.91, 0.2], [-1.62, 0.2], [-1.6, 0.31], [-1.93, 0.31], [-1.95, 0.35], [-2.5, 0.35]], [], 0.02), 1.05));
    g.push(...pocket(nface, slab(-2.5, -2.2, 0.06, 0.12, 0.01)), ...pocket(nface, slab(-2.12, -2.04, 0.4, 0.44, 0.008)));
    g.push(tint(press(nface, slab(-2.5, -1.62, 0.452, 0.474, 0.004, 1), [], 0.034), 1.1), tint(press(nface, slab(-1.65, -1.622, 0.33, 0.474, 0.004, 1), [], 0.034), 1.1));
    onPivot(nd, g, rib);
  }
  // its number outside, and the lamps in two slim boxes on its front end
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
  const plate = cut(ND.skin.geometry.clone(), [below(V(1, 0, 0), -0.175), below(V(-1, 0, 0), 0.395), below(V(0, 0, 1), -0.2), below(V(0, 0, -1), 0.64)])!;
  const pp = plate.attributes.position as THREE.BufferAttribute, uv = new Float32Array(pp.count * 2);
  for (let i = 0; i < pp.count; i++) {
    uv.set([0.5 - (pp.getZ(i) + 0.42) / 0.44, 0.5 + (pp.getX(i) + 0.285) / 0.22], i * 2);
    pp.setY(i, pp.getY(i) - 0.0015);
  }
  plate.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  onDoor(plate, std(0xffffff, 0.65, 0, { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  {
    const zf = nz0 - nh.z + 0.05, y0 = 0.062;
    const box: THREE.BufferGeometry[] = [], lens: THREE.BufferGeometry[] = [];
    for (const x of [-0.205, -0.385]) {
      box.push(strip(roundBox(0.165, 0.085, 0.07, 0.018).translate(x, y0, zf)));
      for (const e of [-0.038, 0.038]) {
        box.push(strip(new THREE.TorusGeometry(0.034, 0.005, 6, 20).translate(x + e, y0 + 0.002, zf - 0.036)));
        lens.push(strip(lathe([[0.001, -0.01], [0.022, -0.008], [0.033, 0]], 18).translate(x + e, y0 + 0.002, zf - 0.035)));
      }
    }
    // (its arms, from the door's face over its edge to the hinge line, and the hinges there: a pair of lugs and the pin)
    const hinge: THREE.BufferGeometry[] = [], arms: THREE.BufferGeometry[] = [];
    for (const z of [-0.44, 0.02, 0.308]) {
      arms.push(strip(tube([V(0, 0.012, z), V(-0.03, 0.034, z), V(-0.07, 0.03, z), V(-0.14, 0.012, z)], 0.011, 8, 12)));
      for (const e of [-0.022, 0.022]) hinge.push(new THREE.BoxGeometry(0.034, 0.036, 0.007).translate(-0.004, 0.02, z + e));
      hinge.push(new THREE.BoxGeometry(0.05, 0.006, 0.07).translate(-0.012, 0.04, z));
      hinge.push(new THREE.CylinderGeometry(0.007, 0.007, 0.06, 8).rotateX(Math.PI / 2).translate(0, 0.012, z));
    }
    // (they stand below the closed belly, so they show only while the door is open)
    nd.hideWhenUp.push(onPivot(nd, hinge, steel), onPivot(nd, arms, white));
    onDoor(join(box), white);
    onDoor(join(lens), pm.lens);
  }

  for (const leg of legs) {
    const r = leg.rig!, H = r.hinge.clone(), side = Math.sign(H.x), w = r.wheels[0].position.clone();
    const { low, parts } = bare(v, leg);
    /** (small things, left out when the jet is far away) */
    const small = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D) => { parts(g, m, to).userData.detail = true; };
    const all = (g: THREE.BufferGeometry[]) => join(g.map((k) => strip(k)));
    if (side) {
      // folding, as the model's leg does: the lower strut swings forward and in about one pin in the keel, 32 degrees off
      // square (30 on the model), through 87 degrees (82), and over the second half of that the wheel turns 63 degrees (72)
      // about its own upright line at the strut's end. (GUESS: the differences. The model's wheels stand 8 cm further out
      // than the real jet's track; these angles bring ours to where the model's lie in the bays)
      leg.axis.set(Math.cos(MAIN.yaw * D2R), side * Math.sin(MAIN.yaw * D2R), side * MAIN.tilt).normalize();
      leg.retractDeg = MAIN.swing;
      leg.twist = leg.inboard = 0;
      r.stow = 0;
    } else {
      // (the nose leg swings aft; its wheel turns flat behind it, see below)
      leg.axis.set(1, 0, 0);
      leg.retractDeg = -NOSE.swing;
      leg.twist = 0;
      r.stow = 0;
    }
    const brace = (kind: 'fold' | 'jack', m1: THREE.Object3D, m2: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) => {
      r.braces.push({ kind, m1, m2, p, q: q.clone().sub(H), l1, l2, pole });
      leg.hideWhenUp.push(m1, m2);
      span(m1, p, q);
      span(m2, p, q);
    };
    const lz = (p: P2[], l: number) => strip(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 20).scale(1, 1 / l, 1));
    if (side) {
      // the lower strut out from the keel to the wheel, the shock strut down to its end from the bay's rear wall, and the
      // drag brace back to it from the keel ahead
      const K = V(w.x - side * MAIN.end, w.y + 0.05, w.z);
      // (the axle's end of the leg, which turns the wheel)
      const end = new THREE.Group();
      end.position.copy(K);
      for (const c of [...low.children]) {
        // (the plain brake every leg is given makes way for its own, below)
        if (!r.wheels.includes(c)) { low.remove(c); continue; }
        c.position.sub(K);
        end.add(c);
      }
      low.add(end);
      leg.turn = { o: end, axis: V(0.06, side * 0.998, -side * 0.022).normalize(), angle: MAIN.turn * D2R, from: MAIN.from };
      const n = K.clone().normalize(), L = K.length(), on = (t: number) => n.clone().multiplyScalar(L * t);
      const up1 = V(-n.y * side, n.x * side, 0).normalize();
      parts(join([
        rod(V(0, 0, -0.06), V(0, 0, 0.06), 0.036, 0.036, 14),
        // its flat fork at the keel, then the round strut with its bands
        rod(on(0), on(0.16), 0.04, 0.05, 18),
        rod(on(0.12), on(0.78), 0.05, 0.053, 20),
        ...[0.3, 0.55].map((t) => rod(on(t), on(t + 0.012), 0.0545, 0.0545, 20)),
        rod(on(0.74), on(0.78), 0.063, 0.063, 20),
        rod(on(0.78), on(0.96), 0.057, 0.057, 18),
        rod(on(0.93), on(0.97), 0.064, 0.064, 18),
        // the two ears the shock strut's foot sits between
        ...[-0.034, 0.034].map((e) => strip(new THREE.ExtrudeGeometry(new THREE.Shape([[-0.085, 0], [0.075, 0], [0.024, 0.13], [-0.024, 0.13]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.014, bevelEnabled: false }).translate(0, 0, -0.007)
          .applyMatrix4(new THREE.Matrix4().makeBasis(V(side * Math.abs(n.x), n.y, 0).normalize(), up1, V(0, 0, Math.sign(side * Math.abs(n.x) * up1.y - n.y * up1.x)))).translate(on(MAIN.foot).x + up1.x * 0.02, on(MAIN.foot).y + up1.y * 0.02, on(MAIN.foot).z + e))),
      ]), legPaint, leg.pivot);
      const foot = on(MAIN.foot).addScaledVector(up1, 0.125);
      parts(join([strip(new THREE.CylinderGeometry(0.018, 0.018, 0.1, 12).rotateX(Math.PI / 2).translate(foot.x, foot.y, foot.z))]), steel, leg.pivot);
      {
        // two hoses wound down the strut, held by dark clamps, and a third straight under it
        const round = (t: number, deg: number, q: number) => on(t).addScaledVector(up1, Math.cos(deg * D2R) * q).add(V(0, 0, Math.sin(deg * D2R) * q));
        const wound = (from: number, turn: number, q: number) => pipe(Array.from({ length: 15 }, (_, i) => round(0.05 + (i / 14) * 0.74, from + turn * (i / 14), q + 0.006 * Math.sin((i / 14) * Math.PI * 3))), 0.0075, 60);
        const run = [wound(80, 245, 0.062), wound(52, 245, 0.062), pipe([round(0.1, 180, 0.058), round(0.35, 178, 0.062), round(0.6, 182, 0.062), round(0.8, 180, 0.072), round(0.9, 170, 0.084)], 0.006, 30)];
        parts(all(run.map((h) => h.hose)), hose, leg.pivot);
        small(all(run.map((h) => h.ends)), steel, leg.pivot);
        small(all([0.21, 0.45, 0.67].map((t) => band(on(0), on(1), t, 0.0535, 0.018, V(0, -0.3, -1)))), dark, leg.pivot);
        small(all([0.13, 0.725].map((t) => band(on(0), on(1), t, 0.0535, 0.012, V(0, 0.2, 1)))), copper, leg.pivot);
        const tag = label(on(0.34), on(0.43), 0.053, 1.3, V(side * 0.2, -0.4, -1), 7), nut = flange(on(0.785), on(1), 0.0665, 0.014, 12);
        small(tag.sheet, dark, leg.pivot);
        small(tag.print, ink, leg.pivot);
        small(nut.heads, steel, leg.pivot);
        parts(nut.ring, legPaint, leg.pivot);
      }
      parts(rod(on(0.7), K.clone().addScaledVector(n, 0.03), 0.045, 0.045, 16), legPaint, leg.pivot);
      // the axle's knuckle: a block beside the wheel, the brake's two housings on it, its torque arm down behind
      parts(join([
        strip(roundBox(0.09, 0.2, 0.12, 0.025).translate(K.x + side * 0.015, K.y - 0.03, K.z)),
        rod(V(K.x - side * 0.05, w.y, w.z), V(w.x + side * 0.02, w.y, w.z), 0.042, 0.042, 14),
        rod(V(K.x, w.y - 0.02, w.z + 0.06), V(K.x + side * 0.05, w.y + 0.12, w.z + 0.1), 0.02, 0.02, 8),
        rod(V(K.x - side * 0.03, w.y - 0.08, w.z - 0.03), V(K.x + side * 0.03, w.y - 0.08, w.z - 0.03), 0.02, 0.02, 10),
      ]).translate(-K.x, -K.y, -K.z), legPaint, end);
      {
        // the brake round it: the discs, the carrier's arms with their pistons, the pipe that joins them; the knuckle's bolts
        const c = w.clone().sub(K), b = brake({ c, to: V(-side, 0, 0), x: 0.088, reach: 0.054, pistons: [-90, -28, 35, 145, 208], r: 0.122, q: 0.028, disc: 0.176 });
        parts(b.discs, dark, end);
        parts(b.cast, legPaint, end);
        parts(b.caps, steel, end);
        small(b.pipe, steel, end);
        const B = V(side * 0.015, -0.03, 0);
        small(all([-1, 1].flatMap((e) => [[0.028, 0.07], [-0.028, 0.07], [0.028, -0.07], [-0.028, -0.07]].map(([x, y]) => rod(B.clone().add(V(x, y, e * 0.056)), B.clone().add(V(x, y, e * 0.068)), 0.008, 0.008, 6)))), steel, end);
        const line = [0, 1].map((i) => pipe([V(side * -0.03, 0.075, 0.05 + i * 0.012), V(side * -0.045, 0.02, 0.1 + i * 0.012), V(side * 0.0, -0.08, 0.13 + i * 0.01), c.clone().add(V(-side * 0.125, 0.03 - i * 0.11, 0.115))], 0.0068, 24));
        parts(all(line.map((h) => h.hose)), hose, end);
        small(all(line.map((h) => h.ends)), steel, end);
      }
      // the shock: the slim rod it hangs by, a thick barrel in stepped collars, the dark placarded band, the bright
      // piston, the lower tube down to its foot
      const T = V(side * 0.501, -0.53, 1.446), q = foot.clone().add(H);
      const d = T.distanceTo(q), l1 = d * 0.66, l2 = d * 0.6, u = (t: number) => d * t;
      const up = parts(lz([[0.001, -0.022], [0.026, -0.022], [0.026, u(0.1)], [0.036, u(0.13)], [0.042, u(0.16)], [0.052, u(0.165)], [0.052, u(0.2)], [0.066, u(0.21)], [0.066, u(0.25)], [0.06, u(0.255)], [0.06, u(0.3)], [0.068, u(0.305)], [0.068, u(0.35)], [0.056, u(0.36)], [0.056, u(0.45)], [0.05, u(0.455)], [0.05, l1], [0.036, l1], [0.036, l1 - 0.02], [0.001, l1 - 0.02]], l1), legPaint, v.body);
      up.add(new THREE.Mesh(lz([[0.0515, u(0.47)], [0.0515, u(0.61)]], l1), dark));
      {
        // a hose wound round its barrel, the bolts of its collar, two bands (drawn to its length, as it is)
        const fit = (g: THREE.BufferGeometry) => strip(g.scale(1, 1 / l1, 1)), a = V(0, 0, 0), b = V(0, d, 0);
        const run = [0, 1].map((k) => pipe(Array.from({ length: 13 }, (_, i) => { const f = i / 12, g = (k * 34 + 40 - side * 290 * f) * D2R, q = 0.078 - 0.018 * Math.max(0, f - 0.45) / 0.55; return V(Math.cos(g) * q, u(0.12 + 0.5 * f), Math.sin(g) * q); }), 0.007, 50));
        up.add(new THREE.Mesh(all(run.map((h) => fit(h.hose))), hose));
        small(all(run.map((h) => fit(h.ends))), steel, up);
        small(fit(flange(V(0, u(0.352), 0), b, 0.07, 0.012, 14).heads), steel, up);
        small(all([fit(band(a, b, 0.275, 0.06, 0.014, V(0, 0, 1))), fit(band(a, b, 0.4, 0.056, 0.014, V(0, 0, 1)))]), copper, up);
      }
      const ram = parts(lz([[0.001, -0.026], [0.03, -0.026], [0.03, 0.03], [0.044, 0.045], [0.044, u(0.17)], [0.049, u(0.175)], [0.049, u(0.2)], [0.045, u(0.205)], [0.045, u(0.27)], [0.036, u(0.28)], [0.036, l2], [0.001, l2]], l2), legPaint, v.body);
      ram.add(new THREE.Mesh(lz([[0.0365, u(0.285)], [0.0365, u(0.45)]], l2), chrome));
      brace('jack', up, ram, T, q, l1, l2, V(0, 1, 0));
      // the drag brace: two machined girders that fold upward at their joint
      const p = V(side * 0.118, -0.752, 0.65), e = on(0.94).add(H).add(V(0, -0.035, -0.055)), dd = p.distanceTo(e);
      {
        const a1 = dd * 0.41, a2 = dd * 0.59 + 0.002, first = parts(girder(a1, 0.11, 0.115, 0.06, 2).rotateY(Math.PI / 2), legPaint, v.body);
        brace('fold', first, parts(girder(a2, 0.115, 0.07, 0.05, 5).rotateY(Math.PI / 2), legPaint, v.body), p, e, a1, a2, V(-side * 0.3, 0.3, 1).normalize());
        // its joint: the big pin's nuts, and the sprung lock lying along the upper half
        const fit = (g: THREE.BufferGeometry) => strip(g.scale(1, 1 / a1, 1));
        small(all([...[-1, 1].map((k) => fit(rod(V(0, a1, k * 0.072), V(0, a1, k * 0.086), 0.022, 0.022, 6))), fit(coil(V(0.036, a1 * 0.5, 0), V(0.036, a1 * 0.86, 0), 0.011, 0.0032, 13))]), steel, first);
        parts(all([fit(rod(V(0.036, a1 * 0.42, 0), V(0.036, a1 * 0.92, 0), 0.006, 0.006, 8)), ...[0.44, 0.9].map((k) => fit(roundBox(0.036, 0.026, 0.03, 0.006).translate(0.03, a1 * k, 0)))]), legPaint, first);
      }
      // the jack that pulls it in, from the bay's middle to the strut
      const j = V(side * 0.119, -0.546, 0.69), jq = on(0.3).add(H).addScaledVector(up1, 0.075), jd = j.distanceTo(jq);
      brace('jack', parts(lz([[0.001, 0], [0.026, 0], [0.026, jd * 0.06], [0.035, jd * 0.07], [0.035, jd * 0.5], [0.029, jd * 0.51], [0.029, jd * 0.56], [0.001, jd * 0.56]], jd * 0.56), legPaint, v.body),
        parts(lz([[0.001, -0.02], [0.022, -0.02], [0.022, 0.03], [0.014, 0.035], [0.014, jd * 0.6], [0.001, jd * 0.6]], jd * 0.6), chrome, v.body), j, jq, jd * 0.56, jd * 0.6, V(0, 1, 0));
      parts(join([-0.02, 0.02].map((z) => strip(new THREE.BoxGeometry(0.05, 0.09, 0.01).rotateZ(Math.atan2(n.y, n.x * side) * side).translate(on(0.3).x + up1.x * 0.055, on(0.3).y + up1.y * 0.055, on(0.3).z + z)))), legPaint, leg.pivot);
      r.extend = 0.04;
    } else {
      // the nose leg: gussets and a cross tube up in the bay, the barrel with its steering unit, the bright piston, the
      // one arm down the wheel's right side
      const dir = r.dir, foot = dir.clone().multiplyScalar((w.y + 0.3) / dir.y), L = foot.length(), on = (t: number) => dir.clone().multiplyScalar(L * t);
      const g: THREE.BufferGeometry[] = [rod(V(-0.21, 0.02, 0.01), V(0.21, 0.02, 0.01), 0.024, 0.024, 12), rod(on(0), on(0.62), 0.05, 0.05, 18)];
      for (const s of [-1, 1]) {
        const t = new THREE.Shape([[0.03, 0.035], [0.2, 0.035], [0.2, -0.005], [0.055, -0.15], [0.03, -0.15]].map(([a, b]) => new THREE.Vector2(a, b)));
        t.holes.push(new THREE.Path([[0.055, -0.01], [0.055, -0.09], [0.15, -0.01]].map(([a, b]) => new THREE.Vector2(a, b))));
        const e = new THREE.ExtrudeGeometry(t, { depth: 0.022, bevelEnabled: false }).translate(0, 0, -0.011).rotateX(Math.atan2(dir.z, dir.y) + Math.PI);
        g.push(strip(s > 0 ? e : e.applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI)).applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI))));
      }
      for (const [a, b, q] of [[0.36, 0.4, 0.06], [0.48, 0.52, 0.074], [0.53, 0.6, 0.066], [0.6, 0.63, 0.078], [0.63, 0.66, 0.066]]) g.push(rod(on(a), on(b), q, q, 20));
      // the steering motor, forward off its side, with its plug
      const m = on(0.5).add(V(-0.045, 0, -0.05)), f = V(0, -0.12, -1).normalize(), mf = (t: number) => m.clone().addScaledVector(f, t);
      g.push(rod(mf(-0.04), mf(0.15), 0.036, 0.034, 16), rod(mf(0.15), mf(0.165), 0.028, 0.028, 16), rod(mf(0.165), mf(0.2), 0.01, 0.01, 8), strip(roundBox(0.075, 0.07, 0.07, 0.012).translate(m.x + 0.02, m.y, m.z)), rod(mf(0.09), mf(0.09).add(V(0, 0.06, -0.01)), 0.014, 0.012, 10));
      parts(join(g.map((x) => strip(x))), legPaint, leg.pivot);
      {
        const back = V(0, 0, 1), tag = label(on(0.3), on(0.16), 0.05, 1.3, back, 7), nut = flange(on(0.66), on(2), 0.064, 0.012, 12);
        small(all([band(on(0), on(1), 0.33, 0.05, 0.013, back), band(on(0), on(1), 0.44, 0.05, 0.013, back), band(on(0), on(1), 0.565, 0.066, 0.012, V(-1, 0, 0.3))]), copper, leg.pivot);
        small(tag.sheet, dark, leg.pivot);
        small(tag.print, ink, leg.pivot);
        small(all([nut.heads, rod(mf(0.2), mf(0.212), 0.013, 0.013, 6), rod(m.clone().add(V(0.06, 0, 0)), m.clone().add(V(0.07, 0, 0)), 0.014, 0.014, 6)]), steel, leg.pivot);
        parts(nut.ring, legPaint, leg.pivot);
        const run = [0, 1].map((i) => pipe([on(0.08).add(V(0.055 + i * 0.012, 0, 0.02)), on(0.25).add(V(0.058 + i * 0.012, 0, 0.024)), on(0.42).add(V(0.066 + i * 0.012, 0, 0.03)), on(0.56).add(V(0.078 + i * 0.01, 0, 0.02)), on(0.62).add(V(0.07 + i * 0.01, 0, -0.03))], 0.006, 24));
        parts(all(run.map((h) => h.hose)), hose, leg.pivot);
        small(all(run.map((h) => h.ends)), steel, leg.pivot);
      }
      parts(join([-0.012, 0.016].map((x) => tube([V(x, 0.0, -0.055), on(0.18).add(V(x * 1.6 - 0.01, 0, -0.08)), on(0.36).add(V(x - 0.02, 0, -0.12)), mf(0.09).add(V(x, 0.055, -0.01))], 0.007, 6, 16))), hose, leg.pivot);
      parts(rod(on(0.55), on(0.98), 0.037, 0.037, 18), chrome, low);
      const ax = 0.075 + 0.055;
      const fork = join([
        rod(on(0.86), on(1.0), 0.0395, 0.0395, 18), rod(on(0.84), on(0.87), 0.05, 0.05, 18),
        tube([foot.clone().add(V(-0.03, 0.01, 0)), foot.clone().add(V(0.05, 0.005, 0)), V(ax * 0.92, foot.y - 0.02, foot.z), V(ax + 0.012, (foot.y + w.y) / 2 + 0.04, (foot.z + w.z) / 2), V(ax + 0.005, w.y + 0.03, w.z), V(ax, w.y - 0.012, w.z)], 0.034, 12, 28),
        rod(V(ax + 0.03, w.y, w.z), V(-0.07, w.y, w.z), 0.034, 0.03, 14),
      ]);
      // (its arm lies on top of the folded wheel, where the intake's floor leaves them no room: apart, so
      // that they can be left out)
      const over = new THREE.Group();
      low.add(over);
      // (the brake that buildLeg gives every wheel: the real jet's nose wheel has none)
      for (const c of [...low.children]) if ((c as THREE.Mesh).isMesh && !r.wheels.includes(c) && r.wheels.some((o) => o.position.distanceTo(c.position) < 1e-6)) low.remove(c);
      parts(cut(fork, [below(V(-1, 0, 0), -0.04)])!, legPaint, over);
      parts(fork, legPaint, low);
      // the fork's collar and its pinch bolt, the two towing lugs ahead, the axle's nut (that one lies over the folded wheel too)
      small(band(on(0.86), on(1), 0.4, 0.0395, 0.016, V(0, 0, -1)), copper, low);
      parts(all([-0.03, 0.03].map((x) => rod(on(0.95).add(V(x, 0, -0.03)), on(0.97).add(V(x, 0, -0.078)), 0.012, 0.01, 10))), legPaint, low);
      small(rod(on(0.968).add(V(-0.046, 0, -0.068)), on(0.968).add(V(0.04, 0, -0.068)), 0.0065, 0.0065, 8), steel, low);
      small(rod(V(ax + 0.03, w.y, w.z), V(ax + 0.042, w.y, w.z), 0.02, 0.02, 6), steel, over);
      // the scissors behind
      const back = V(0, 0, 1).addScaledVector(dir, -dir.z).normalize(), la = on(0.63).addScaledVector(back, 0.06), lb = on(0.94).addScaledVector(back, 0.06), h = la.distanceTo(lb) / 2;
      const arm = () => parts(girder(h * 1.35, 0.07, 0.05, 0.024, 1), legPaint, leg.pivot);
      r.links = { upper: arm(), lower: arm(), a: la, b: lb, l1: h * 1.35, l2: h * 1.35, pole: back };
      // its lower part, from the collar down, stays in line until the leg is most of the way up and then turns the wheel
      // flat, level under the intake's floor
      const C = on(0.62), end = new THREE.Group(), hold = new THREE.Group();
      end.position.copy(C);
      hold.position.copy(C).negate();
      hold.add(r.lower, r.links.upper, r.links.lower);
      end.add(hold);
      leg.pivot.add(end);
      const q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), NOSE.level * D2R).multiply(new THREE.Quaternion().setFromAxisAngle(dir, 90 * D2R)), a = 2 * Math.acos(q.w);
      leg.turn = { o: end, axis: V(q.x, q.y, q.z).divideScalar(Math.sin(a / 2)).normalize(), angle: a, from: NOSE.from, hide: over };
      // the drag brace back to the bay's left wall: a long arm and a short one, which fold flat beside the leg
      const p = V(-0.181, -0.812, -1.648), e = on(0.5).add(H).add(V(-0.05, 0, 0.04)), dd = p.distanceTo(e), l1 = dd * 0.7;
      brace('fold', parts(girder(l1, 0.06, 0.075, 0.035, 4), legPaint, v.body), parts(girder(dd - l1 + 0.002, 0.075, 0.06, 0.035, 2), legPaint, v.body), p, e, l1, dd - l1 + 0.002, V(-1, 0, 0));
    }
  }
}
