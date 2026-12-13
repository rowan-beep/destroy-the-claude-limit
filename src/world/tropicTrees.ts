// The Jade Archipelago's trees, built like real ones: solid trunks and limbs, and foliage made of
// many alpha-tested cards that carry procedural leaf and needle textures (treeAtlas.ts), their
// normals bent out from the crown so a crown is lit as one soft mass, darker inside and underneath.
// Each species comes in three levels of detail: full (the nearest couple of hundred metres), mid
// (out to the near range's detail share) and far (beyond it: fewer, bigger cards).
//
//   4 coconut palm   a curved, ringed trunk and a crown of arching, drooping fronds
//   5 emergent       a giant on buttress roots, limbs spreading to an umbrella of leaf clusters
//   6 canopy tree    the closed rainforest roof: a broad crown of leaf clusters on visible limbs
//   7 tree fern      a dark fibrous stem under a parasol of lacy, arching fronds
//   8 pandanus       the screw pine: a leaning stem on stilt roots, arms ending in sword-leaf tufts
//   9 mountain pine  a tall, tapering trunk, bare below, a cone of whorled branch tiers of needles
//  10 conifer        the montane spire: dense whorls of drooping fir sprays from low down
//  11 montane tree   the oaks and laurels of the mid-mountain forest: a rounded crown of small leaves
//  12 shrub          undergrowth, forest edges and the scrub at the tree line
//  13 jungle patch   eight overlapping crowns, understory and lianas merged in one shape: the
//                    closed roof of the lowland and hill rainforest (about 34 m across)
//
// Foliage is coloured green-dominant and wood brown-dominant: the tree shader tints only the
// foliage by each tree's own colour (tropicTint), so crowns differ in shade and a few are in
// flower without the trunks changing. Every shape stands at y = 0 at unit scale.

import * as THREE from 'three';
import { srgbToLinear } from '../core/math';
import { CELL, cellRect } from './treeAtlas';

type V3 = [number, number, number];

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const UP: V3 = [0, 1, 0];

/** a small deterministic hash 0..1 */
function hash(a: number, b = 0, c = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** a small deterministic random sequence (a species is the same tree every time it is built) */
function rng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** Level of detail: 0 full, 1 mid, 2 far. */
export type TreeLod = 0 | 1 | 2;

/**
 * How a crown's foliage is lit and shaded: its normals bent out from the crown's middle (and up a
 * little), its colour darker deeper inside and lower down. A conifer's crown is a cone round its
 * trunk (`cone` gives its radius at a height): out from the trunk instead.
 */
interface Crown {
  c: V3;
  r: V3;
  /** how far the normals lean up */
  up: number;
  /** the darkest it gets, deep inside */
  ao: number;
  cone?: (y: number) => number;
}

function crownDepth(cr: Crown, v: V3): { d: V3; f: number; y: number } {
  if (cr.cone) {
    const rho = Math.hypot(v[0] - cr.c[0], v[2] - cr.c[2]);
    const R = Math.max(0.3, cr.cone(v[1]));
    const d: V3 = rho > 1e-4 ? [(v[0] - cr.c[0]) / rho, 0, (v[2] - cr.c[2]) / rho] : [0, 1, 0];
    return { d, f: clamp01(rho / R), y: clamp01((v[1] - (cr.c[1] - cr.r[1])) / (2 * cr.r[1])) };
  }
  const d: V3 = [(v[0] - cr.c[0]) / cr.r[0], (v[1] - cr.c[1]) / cr.r[1], (v[2] - cr.c[2]) / cr.r[2]];
  return { d, f: Math.min(1, Math.hypot(d[0], d[1], d[2])), y: clamp01(d[1] * 0.5 + 0.5) };
}

function crownNormal(cr: Crown, v: V3, own?: V3): V3 {
  const { d } = crownDepth(cr, v);
  let n = add(norm(d), [0, cr.up, 0]);
  if (own) n = add(mul(norm(n), 0.8), mul(own, 0.3));
  return norm(n);
}

function crownShade(cr: Crown, v: V3, col: V3): V3 {
  const { f, y } = crownDepth(cr, v);
  const k = (cr.ao + (1 - cr.ao) * f * f) * (0.78 + 0.22 * y);
  return mul(col, k);
}

/** the middle of the opaque white cell: untextured parts (coconuts, fins) */
const SOLID_UV: [number, number] = (() => {
  const r = cellRect(CELL.SOLID);
  return [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
})();

/** a point (u, v) of a cell, both 0..1, in texture coordinates */
function cuv(cell: number, u: number, v: number): [number, number] {
  const r = cellRect(cell);
  return [r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v];
}

/** Triangles with their own normals, colours and texture coordinates (non-indexed, ready to instance). */
class Shape {
  private p: number[] = [];
  private n: number[] = [];
  private c: number[] = [];
  private t: number[] = [];

  /** One triangle, wound so its front faces `facing`; normals, colours (sRGB) and uvs per corner. */
  tri(a: V3, b: V3, c: V3, facing: V3, na: V3, nb: V3, nc: V3, ca: V3, cb: V3 = ca, cc: V3 = ca, ua = SOLID_UV, ub = ua, uc = ua): void {
    if (dot(cross(sub(b, a), sub(c, a)), facing) < 0) {
      [b, c] = [c, b];
      [nb, nc] = [nc, nb];
      [cb, cc] = [cc, cb];
      [ub, uc] = [uc, ub];
    }
    for (const [v, nn, col, uv] of [
      [a, na, ca, ua],
      [b, nb, cb, ub],
      [c, nc, cc, uc],
    ] as [V3, V3, V3, [number, number]][]) {
      this.p.push(v[0], v[1], v[2]);
      this.n.push(nn[0], nn[1], nn[2]);
      this.c.push(srgbToLinear(col[0]), srgbToLinear(col[1]), srgbToLinear(col[2]));
      this.t.push(uv[0], uv[1]);
    }
  }

  /** A quad a-b-c-d (in order round its edge) facing `facing`. */
  quad(a: V3, b: V3, c: V3, d: V3, facing: V3, n: [V3, V3, V3, V3], col: [V3, V3, V3, V3], uv?: [[number, number], [number, number], [number, number], [number, number]]): void {
    const u = uv ?? [SOLID_UV, SOLID_UV, SOLID_UV, SOLID_UV];
    this.tri(a, b, c, facing, n[0], n[1], n[2], col[0], col[1], col[2], u[0], u[1], u[2]);
    this.tri(a, c, d, facing, n[0], n[2], n[3], col[0], col[2], col[3], u[0], u[2], u[3]);
  }

  /**
   * A tube through `pts` (radius per point), `sides` round, its bark from `cell`: round it the
   * cell's width, along it a whole cell every `period` m (0: one cell end to end). Colour per ring
   * from `col` (ring index, 0..1 up the tube). No caps: the ends are hidden in the ground and the crown.
   */
  tube(pts: V3[], radii: number[], sides: number, col: (i: number, t: number) => V3, cell: number = CELL.BARK, period = 0): void {
    const rings: { v: V3[]; n: V3[]; s: number }[] = [];
    let run = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) run += Math.hypot(...sub(pts[i], pts[i - 1]));
      const t = norm(i === pts.length - 1 ? sub(pts[i], pts[i - 1]) : sub(pts[i + 1], pts[i]));
      const ref: V3 = Math.abs(t[1]) < 0.9 ? UP : [1, 0, 0];
      const u = norm(cross(ref, t));
      const w = cross(t, u);
      const v: V3[] = [];
      const n: V3[] = [];
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        const d = add(mul(u, Math.cos(a)), mul(w, Math.sin(a)));
        v.push(add(pts[i], mul(d, radii[i])));
        n.push(d);
      }
      rings.push({ v, n, s: run });
    }
    const total = Math.max(1e-3, run);
    for (let i = 0; i + 1 < rings.length; i++) {
      const A = rings[i], B = rings[i + 1];
      const ca = col(i, i / (rings.length - 1)), cb = col(i + 1, (i + 1) / (rings.length - 1));
      // (each segment starts its own stretch of bark: the triangles share no corners, so it can)
      let va = period > 0 ? (A.s / period) % 1 : A.s / total;
      let vb = period > 0 ? va + (B.s - A.s) / period : B.s / total;
      if (vb > 1) {
        va = Math.max(0, va - (vb - 1));
        vb = Math.min(1, vb);
      }
      for (let k = 0; k < sides; k++) {
        const k1 = (k + 1) % sides;
        const facing = add(A.n[k], A.n[k1]);
        const u0 = k / sides, u1 = (k + 1) / sides;
        this.quad(A.v[k], A.v[k1], B.v[k1], B.v[k], facing, [A.n[k], A.n[k1], B.n[k1], B.n[k]], [ca, ca, cb, cb], [cuv(cell, u0, va), cuv(cell, u1, va), cuv(cell, u1, vb), cuv(cell, u0, vb)]);
      }
    }
  }

  /**
   * A ribbon of foliage between two edges (`left`, `right`, a point each per step), the cell's `uL`
   * and `uR` across it and its height along it: a branch's needle spray, a frond's leaflets.
   */
  ribbon(left: V3[], right: V3[], uL: number, uR: number, cell: number, cr: Crown, col: V3, v0 = 0, v1 = 1): void {
    const m = left.length;
    for (let i = 0; i + 1 < m; i++) {
      const a = left[i], b = right[i], c = right[i + 1], d = left[i + 1];
      const own = norm(cross(sub(b, a), sub(d, a)));
      const out = crownDepth(cr, mul(add(a, c), 0.5)).d;
      const o = dot(own, out) < 0 ? mul(own, -1) : own;
      const va = v0 + ((v1 - v0) * i) / (m - 1), vb = v0 + ((v1 - v0) * (i + 1)) / (m - 1);
      this.quad(a, b, c, d, o, [crownNormal(cr, a, o), crownNormal(cr, b, o), crownNormal(cr, c, o), crownNormal(cr, d, o)], [crownShade(cr, a, col), crownShade(cr, b, col), crownShade(cr, c, col), crownShade(cr, d, col)], [cuv(cell, uL, va), cuv(cell, uR, va), cuv(cell, uR, vb), cuv(cell, uL, vb)]);
    }
  }

  /** A flat card: its foot's middle at `o`, `U` across (w wide), `V` up it (h long). */
  card(o: V3, U: V3, V: V3, w: number, h: number, cell: number, cr: Crown, col: V3): void {
    const a = add(o, mul(U, -w / 2)), b = add(o, mul(U, w / 2));
    this.ribbon([a, add(a, mul(V, h))], [b, add(b, mul(V, h))], 0, 1, cell, cr, col);
  }

  /**
   * A clump: a lumpy, squashed icosahedron (20 triangles), untextured: coconuts, a fern's coiled
   * young fronds, a palm's crownshaft. Normals out from `centre`, darker underneath.
   */
  clump(at: V3, r: V3, centre: V3, base: V3, seed: number, lump = 0.22): void {
    const g = new THREE.IcosahedronGeometry(1, 0);
    const pos = g.attributes.position;
    const vs: V3[] = [];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const k = 1 + lump * (hash(Math.round(x * 100), Math.round(y * 100) + seed, Math.round(z * 100)) * 2 - 1);
      vs.push([at[0] + x * r[0] * k, at[1] + y * r[1] * k, at[2] + z * r[2] * k]);
    }
    g.dispose();
    const nOf = (v: V3): V3 => norm(add(norm(sub(v, centre)), [0, 0.4, 0]));
    const cOf = (v: V3): V3 => mul(base, 0.6 + 0.4 * clamp01((v[1] - at[1]) / r[1] * 0.5 + 0.5));
    for (let i = 0; i < vs.length; i += 3) {
      const a = vs[i], b = vs[i + 1], c = vs[i + 2];
      const mid = mul(add(add(a, b), c), 1 / 3);
      this.tri(a, b, c, sub(mid, at), nOf(a), nOf(b), nOf(c), cOf(a), cOf(b), cOf(c));
    }
  }

  /** A thin plate seen from both sides (a buttress root): the polygon `pts` fanned from its first corner, barked. */
  plate(pts: V3[], col: V3): void {
    const n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    // bark coordinates: across the plate and up it
    const ax = norm(sub(pts[1], pts[0]));
    const uvOf = (v: V3): [number, number] => cuv(CELL.BARK, clamp01(0.5 + dot(sub(v, pts[0]), ax) / 8), clamp01(v[1] / 8));
    for (const side of [n, mul(n, -1)]) {
      for (let i = 1; i + 1 < pts.length; i++) {
        const a = pts[0], b = pts[i], c = pts[i + 1];
        this.tri(a, b, c, side, side, side, side, col, mul(col, 0.9), mul(col, 0.8), uvOf(a), uvOf(b), uvOf(c));
      }
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.computeBoundingSphere();
    return g;
  }
}

/** Points along a gently bending trunk: `lean` (rad) at the foot easing to `top` at the crown. */
function bentTrunk(H: number, lean: number, top: number, segs: number, dir = 0): V3[] {
  const pts: V3[] = [[0, 0, 0]];
  let x = 0, y = 0;
  const step = H / segs;
  for (let i = 0; i < segs; i++) {
    const a = lean + (top - lean) * ((i + 0.5) / segs);
    x += Math.sin(a) * step;
    y += Math.cos(a) * step;
    pts.push([x * Math.cos(dir), y, x * Math.sin(dir)]);
  }
  return pts;
}

/** A limb: from `a` to `b`, bowing up `bow` m at its middle, `segs` long. */
function limb(a: V3, b: V3, bow: number, segs: number): V3[] {
  const pts: V3[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    pts.push(add(lerp3(a, b, t), [0, bow * 4 * t * (1 - t), 0]));
  }
  return pts;
}

// ---- colours (sRGB; the textures multiply them) -------------------------------------------------------

const BARK_PALM: V3 = [0.6, 0.53, 0.44];
const BARK_GREY: V3 = [0.56, 0.53, 0.47];
const BARK_DARK: V3 = [0.4, 0.32, 0.25];
const BARK_MOSS: V3 = [0.42, 0.4, 0.3];
const BARK_PINE: V3 = [0.48, 0.36, 0.28];
const FERN_TRUNK: V3 = [0.22, 0.17, 0.13];
const TWIG: V3 = [0.42, 0.33, 0.25];

/** a cell's leaves average darker than white: the vertex colours are brighter to make up for it */
const GAIN = 1.45;
const leafCol = (c: V3): V3 => mul(c, GAIN);

const NEEDLE: V3 = [0.14, 0.24, 0.15];
const FIR_NEEDLE: V3 = [0.12, 0.22, 0.14];

// ---- conifers -----------------------------------------------------------------------------------------

interface ConiferSpec {
  H: number;
  /** where the crown starts, a share of the height */
  base: number;
  /** metres between whorls */
  step: number;
  per: number;
  /** branch length at the crown's foot, and how fast it shortens up the crown */
  R: number;
  shape: number;
  el: number;
  droop: number;
  cell: number;
  /** card width, a share of the branch length */
  width: number;
  /** fir: the sprays hang either side of the branch like a roof; pine: crossed bottle brushes */
  vee: boolean;
  needle: V3;
  trunkR: number;
  seed: number;
  /** dead stubs on the bare trunk below the crown */
  stubs: number;
}

function conifer(s: Shape, lod: TreeLod, sp: ConiferSpec): void {
  const r = rng(sp.seed);
  const H = sp.H;
  const y0 = H * sp.base;
  const segs = lod === 0 ? 6 : lod === 1 ? 3 : 1;
  const pts = bentTrunk(H, 0.025, 0.0, segs, sp.seed);
  const rad = (y: number): number => sp.trunkR * (1 - 0.88 * clamp01(y / H)) + 0.03;
  // (the trunk darkens inside the crown, in its shade)
  s.tube(pts, pts.map((p) => rad(p[1])), lod === 0 ? 8 : lod === 1 ? 5 : 3, (i) => mul(BARK_PINE, (i % 2 ? 1 : 0.92) * (pts[i][1] > y0 + 1 ? 0.55 : 1)), CELL.BARK_PINE, 4);
  const axis = (y: number): V3 => {
    const t = clamp01(y / H) * segs;
    const i = Math.min(segs - 1, Math.floor(t));
    return lerp3(pts[i], pts[i + 1], t - i);
  };
  const profile = (t: number): number => sp.R * Math.pow(clamp01(1 - t), sp.shape) + 0.35;
  const cr: Crown = { c: [0, (y0 + H) / 2, 0], r: [sp.R, (H - y0) / 2, sp.R], up: 0.55, ao: 0.42, cone: (y) => profile((y - y0) / (H - y0)) + 0.3 };
  // dead stubs on the bare trunk
  if (lod === 0) {
    for (let i = 0; i < sp.stubs; i++) {
      const y = y0 * (0.35 + 0.6 * r());
      const az = r() * Math.PI * 2;
      const h: V3 = [Math.cos(az), 0, Math.sin(az)];
      const a = add(axis(y), mul(h, rad(y) * 0.8));
      s.tube([a, add(a, add(mul(h, 0.8 + 0.8 * r()), [0, -0.25, 0]))], [0.05, 0.02], 3, () => mul(BARK_PINE, 0.75), CELL.BARK_PINE);
    }
  }
  // the whorls
  const whorls: number[] = [];
  for (let y = y0; y < H - 0.5; y += sp.step * (0.8 + 0.4 * r()) * (1 - 0.3 * clamp01((y - y0) / (H - y0)))) whorls.push(y);
  let tiers = whorls;
  if (lod === 1 && sp.vee) tiers = whorls.filter((_, i) => i % 2 === 0);
  if (lod === 2) {
    const n = sp.vee ? 5 : 4;
    tiers = Array.from({ length: n }, (_, i) => y0 + ((H - 0.9 - y0) * (i + 0.15)) / n);
  }
  const per = lod === 0 ? sp.per : lod === 1 ? (sp.vee ? 4 : 3) : 3;
  const widen = lod === 0 ? 1 : lod === 1 ? (sp.vee ? 1.3 : 1.35) : 1.6;
  let az0 = r() * 6.28;
  for (const y of tiers) {
    az0 += 2.39996;
    const t = (y - y0) / (H - y0);
    for (let k = 0; k < per; k++) {
      // (a pine's crown is ragged: now and then a branch is missing)
      if (lod === 0 && !sp.vee && r() < 0.14) continue;
      const az = az0 + (k / per) * Math.PI * 2 + (r() - 0.5) * 0.6;
      const h: V3 = [Math.cos(az), 0, Math.sin(az)];
      const L = profile(t) * (0.78 + 0.44 * r()) * (lod === 2 ? 1.08 : 1);
      const el = sp.el + (r() - 0.5) * 0.2;
      const droop = sp.droop * (0.7 + 0.6 * r()) * (0.6 + 0.4 * (1 - t));
      const foot = add(axis(y), mul(h, rad(y) * 0.6));
      const path = (u: number): V3 => add(foot, add(mul(h, L * u * Math.cos(el)), [0, L * u * Math.sin(el) - droop * L * u * u, 0]));
      const n = lod === 0 ? 3 : 2;
      const P = Array.from({ length: n }, (_, i) => path(i / (n - 1)));
      const T = norm(sub(P[n - 1], P[0]));
      const S = norm(cross(T, UP));
      const W = L * sp.width * widen;
      const col = mul(leafCol(sp.needle), 0.92 + 0.16 * r());
      if (lod === 0 && !sp.vee && L > 1.4) {
        // the branch itself, showing between the tufts
        s.tube([foot, path(0.75)], [0.05 + 0.025 * L, 0.025], 3, () => mul(BARK_PINE, 0.8), CELL.BARK_PINE);
      }
      if (lod === 2) {
        // far off: one card, tilted half way between lying flat and standing, so it shows from above and the side
        const tilt = norm(add(mul(S, 0.75), mul(UP, 0.66)));
        s.ribbon(P.map((p) => add(p, mul(tilt, -W / 2))), P.map((p) => add(p, mul(tilt, W / 2))), 0, 1, sp.cell, cr, col);
        continue;
      }
      if (sp.vee) {
        // the spray's side twigs hang either side of the branch
        const hang = 0.42;
        s.ribbon(P, P.map((p) => add(p, add(mul(S, W / 2), [0, -hang * W / 2, 0]))), 0.5, 0, sp.cell, cr, col);
        s.ribbon(P, P.map((p) => add(p, add(mul(S, -W / 2), [0, -hang * W / 2, 0]))), 0.5, 1, sp.cell, cr, col);
      } else {
        // a bottle brush of needles: a flat card and one across it...
        const N = norm(cross(S, T));
        const roll = (r() - 0.5) * 0.5;
        const A = norm(add(mul(S, Math.cos(roll)), mul(N, Math.sin(roll))));
        const B = norm(add(mul(N, Math.cos(roll)), mul(S, -Math.sin(roll))));
        s.ribbon(P.map((p) => add(p, mul(A, -W / 2))), P.map((p) => add(p, mul(A, W / 2))), 0, 1, sp.cell, cr, col);
        s.ribbon(P.map((p) => add(p, mul(B, -W * 0.36))), P.map((p) => add(p, mul(B, W * 0.36))), 0, 1, sp.cell, cr, mul(col, 0.95));
        // ...and the needle tufts at its tip and half way out, turning up
        const tufts = lod === 0 ? (L > 2.2 ? [0.55, 1] : [1]) : [1];
        for (const at of tufts) {
          const c0 = path(at * 0.92);
          const tv = norm(add(T, [0, 0.9, 0]));
          const ts = Math.max(1.1, 0.42 * L) * (lod === 0 ? 1 : 1.25);
          const k0 = r() * Math.PI;
          for (let q = 0; q < (lod === 0 ? 2 : 1); q++) {
            const a = k0 + q * (Math.PI / 2);
            const ax = norm(cross(tv, [Math.cos(a), 0.2, Math.sin(a)]));
            s.card(add(c0, mul(tv, -ts * 0.3)), ax, tv, ts * 1.1, ts, sp.cell, cr, mul(col, 1.05));
          }
        }
      }
    }
  }
  if (lod === 2) {
    // far off, the tiers alone thin out to a dark stick: three crossed cone-shaped sheets of needles
    // through the whole crown give it a solid, conical pine/fir silhouette from any side
    const ys = Array.from({ length: 7 }, (_, i) => y0 + ((H - 0.4 - y0) * i) / 6);
    const half = (y: number): number => profile((y - y0) / (H - y0)) * 0.9;
    for (let q = 0; q < 3; q++) {
      const a = az0 + (q * Math.PI) / 3;
      const U: V3 = [Math.cos(a), 0, Math.sin(a)];
      s.ribbon(
        ys.map((y) => add(axis(y), mul(U, -half(y)))),
        ys.map((y) => add(axis(y), mul(U, half(y)))),
        0,
        1,
        sp.cell,
        cr,
        mul(leafCol(sp.needle), 0.96),
      );
    }
  }
  // the leader: a spike of needles at the top
  const top = axis(H);
  const lead = lod === 2 ? 1 : 2;
  for (let k = 0; k < lead; k++) {
    const a = (k / lead) * Math.PI + 0.4;
    const U: V3 = [Math.cos(a), 0, Math.sin(a)];
    s.card(add(top, [0, -2.4, 0]), U, UP, sp.vee ? 2.2 : 2.4, 3.4, sp.cell, cr, leafCol(sp.needle));
  }
}

function tropicPine(s: Shape, lod: TreeLod): void {
  // a mountain pine (Pinus kesiya, merkusii): a tall, clean, red-brown trunk, its crown in the upper
  // part a ragged cone of whorled tiers of needle brushes, the trunk showing between them
  conifer(s, lod, { H: 22, base: 0.38, step: 1.35, per: 7, R: 5.0, shape: 0.85, el: 0.14, droop: 0.34, cell: CELL.PINE, width: 0.85, vee: false, needle: NEEDLE, trunkR: 0.48, seed: 9, stubs: 7 });
}

function conifer10(s: Shape, lod: TreeLod): void {
  // a tall montane conifer (podocarp, fir): a narrow spire of dense, drooping branch tiers from low
  // down round a straight trunk, the tiers shrinking to a pointed top
  conifer(s, lod, { H: 23, base: 0.08, step: 0.92, per: 7, R: 5.4, shape: 1.0, el: -0.04, droop: 0.4, cell: CELL.FIR, width: 1.3, vee: true, needle: FIR_NEEDLE, trunkR: 0.46, seed: 10, stubs: 0 });
}

// ---- broadleaf crowns ---------------------------------------------------------------------------------

/** One mass of a broadleaf crown: an ellipsoid of leaf-cluster cards, `n` of them at full detail. */
interface Lobe {
  c: V3;
  r: V3;
  n: number;
  /** 0 round, toward 1 an umbrella: the cards lie flatter */
  flat?: number;
}

/** cards per lobe at each level of detail, and how much bigger each card gets to make up the cover */
const LOBE_SHARE = [1, 0.36, 0.13];
const LOBE_GROW = [1, 1.6, 2.5];

/**
 * A crown of leaf clusters: cards on and just inside each lobe's surface, facing out (tilted at
 * random), the leaves' twigs toward the branch. At full detail twigs run in from the lobe's middle
 * to some of them and the limbs (from `limbFrom`) reach each lobe.
 */
function leafCrown(s: Shape, lod: TreeLod, lobes: Lobe[], whole: Crown, cell: number, size: number, col: V3, seed: number, limbFrom?: V3 | ((lobe: number) => V3), limbR = 0.3, bark = BARK_DARK, upBias = 0.75): void {
  const r = rng(seed);
  for (const [li, lb] of lobes.entries()) {
    const flat = lb.flat ?? 0;
    // the lobe's own shading, blended with the whole crown's
    const cr: Crown = {
      c: lerp3(lb.c, whole.c, 0.45),
      r: lerp3(lb.r, whole.r, 0.45),
      up: whole.up,
      ao: whole.ao,
    };
    if (limbFrom && lod < 2) {
      const end = add(lb.c, [0, -lb.r[1] * 0.3, 0]);
      const from = typeof limbFrom === 'function' ? limbFrom(li) : limbFrom;
      s.tube(limb(from, end, 0.6, lod === 0 ? 3 : 1), lod === 0 ? [limbR, limbR * 0.7, limbR * 0.45, limbR * 0.12] : [limbR, limbR * 0.15], lod === 0 ? 5 : 3, () => bark, CELL.BARK);
    }
    const n = Math.max(lod === 2 ? 1 : 2, Math.round(lb.n * LOBE_SHARE[lod]));
    const sz = size * LOBE_GROW[lod];
    for (let j = 0; j < n; j++) {
      // a direction out of the lobe, more of them on top
      const y = 2 * Math.pow(r(), upBias) - 1;
      const a = r() * Math.PI * 2;
      const hr = Math.sqrt(Math.max(0, 1 - y * y));
      let d: V3 = [Math.cos(a) * hr, y * (1 - 0.5 * flat), Math.sin(a) * hr];
      d = norm(d);
      const f = lod === 2 ? 0.66 + 0.24 * r() : 0.5 + 0.5 * Math.sqrt(r());
      const P: V3 = [lb.c[0] + d[0] * lb.r[0] * f, lb.c[1] + d[1] * lb.r[1] * f, lb.c[2] + d[2] * lb.r[2] * f];
      // the card faces out, tilted at random; its twigs run toward the lobe's middle
      const tiltK = 0.75 * (1 - 0.5 * flat);
      const Nc = norm(add(add(d, [0, flat * 1.2, 0]), [(r() - 0.5) * 2 * tiltK, (r() - 0.5) * 2 * tiltK, (r() - 0.5) * 2 * tiltK]));
      let V = sub(add(d, [0, 0.6, 0]), mul(Nc, dot(add(d, [0, 0.6, 0]), Nc)));
      if (Math.hypot(...V) < 0.15) V = sub([1, 0, 0], mul(Nc, Nc[0]));
      V = norm(V);
      const U = norm(cross(Nc, V));
      const w = sz * (0.8 + 0.4 * r());
      const o = add(P, mul(V, -w * 0.5));
      const shade = 0.9 + 0.2 * r();
      s.card(o, U, V, w, w, cell, cr, mul(col, shade));
      if (lod === 0 && limbFrom && r() < 0.35) {
        // a twig from the lobe's middle out to the cluster
        s.tube([lerp3(lb.c, o, 0.25), add(o, mul(V, w * 0.1))], [0.07, 0.025], 3, () => bark, CELL.BARK);
      }
    }
  }
}

/** a canopy tree's understory: a thicket of shrub cards round `at` */
function thicket(s: Shape, lod: TreeLod, at: V3, rad: V3, n: number, col: V3, seed: number): void {
  if (lod === 2) return;
  const cr: Crown = { c: add(at, [0, -rad[1] * 0.5, 0]), r: mul(rad, 1.2), up: 0.5, ao: 0.4 };
  leafCrown(s, lod, [{ c: at, r: rad, n: Math.round(n * 1.6) }], cr, CELL.SHRUB, Math.max(2, rad[0] * 0.8), col, seed, undefined, 0.3, BARK_DARK, 0.55);
}

function canopyTree(s: Shape, lod: TreeLod): void {
  // the rainforest roof: a straight trunk on a flared foot under a broad, lumpy crown of leaf
  // clusters wide enough to meet its neighbours', its limbs showing underneath
  const H = 8.5;
  const top: V3 = [0.3, H, 0.1];
  s.tube(lod === 0 ? [[0, 0, 0], [0.04, 0.7, 0], [0.18, 4, 0.05], top] : [[0, 0, 0], top], lod === 0 ? [0.95, 0.66, 0.55, 0.42] : [0.66, 0.42], lod === 0 ? 7 : lod === 1 ? 5 : 3, () => BARK_DARK, CELL.BARK, 5);
  const C: V3 = [0, H + 5.5, 0];
  const whole: Crown = { c: C, r: [12, 7, 12], up: 0.45, ao: 0.38 };
  const green = leafCol([0.17, 0.31, 0.11]);
  leafCrown(
    s,
    lod,
    [
      { c: [0, H + 5.8, 0], r: [10.2, 5.6, 10.2], n: 125 },
      { c: [7.2, H + 4.0, 3.1], r: [5.6, 3.8, 5.6], n: 32 },
      { c: [-6.2, H + 4.4, -4.1], r: [5.4, 3.7, 5.4], n: 30 },
      { c: [-2.1, H + 3.8, 7.0], r: [5.1, 3.5, 5.1], n: 27 },
    ],
    whole,
    CELL.LEAF_BIG,
    4.0,
    green,
    60,
    add(top, [0, -1.2, 0]),
    0.32,
  );
  // the understory: shrubs, saplings and palms filling the space under the crowns
  thicket(s, lod, [2.6, 1.0, -1.4], [3.6, 2.4, 3.6], 12, leafCol([0.12, 0.24, 0.08]), 61);
  thicket(s, lod, [-3.2, 1.4, 2.4], [3.2, 2.6, 3.2], 10, leafCol([0.14, 0.27, 0.09]), 62);
  thicket(s, lod, [9.5, 1.2, -7.5], [3.8, 2.4, 3.8], 12, leafCol([0.13, 0.25, 0.085]), 63);
  if (lod < 2) {
    // a sapling out between this tree and the next
    const sap: V3 = [-10.5, 0, -6.5];
    s.tube([sap, add(sap, [0.2, 7, 0])], [0.18, 0.1], 3, () => BARK_DARK, CELL.BARK);
    leafCrown(s, lod, [{ c: add(sap, [0.2, 8, 0]), r: [3.6, 2.4, 3.6], n: 16 }], { c: add(sap, [0, 6.5, 0]), r: [4, 3, 4], up: 0.5, ao: 0.45 }, CELL.LEAF_BIG, 2.6, leafCol([0.16, 0.3, 0.1]), 64);
  }
}

function emergent(s: Shape, lod: TreeLod): void {
  // a giant: a tall column on buttress roots, limbs spreading high up to an umbrella of flat-topped
  // leaf clusters over the canopy
  const H = 27;
  s.tube(lod === 0 ? [[0, 0, 0], [0, 3, 0], [0, H * 0.5, 0], [0.2, H, 0.1]] : [[0, 0, 0], [0.2, H, 0.1]], lod === 0 ? [1.0, 0.82, 0.68, 0.5] : [0.85, 0.5], lod === 0 ? 8 : lod === 1 ? 5 : 3, (i) => mul(BARK_GREY, 0.92 + 0.05 * i), CELL.BARK, 6);
  if (lod < 2) {
    // buttress roots: thin plates flaring out from the trunk's foot
    for (let i = 0; i < (lod === 0 ? 5 : 3); i++) {
      const a = i * 1.2566 + 0.4 + 0.2 * hash(i, 5);
      const d: V3 = [Math.cos(a), 0, Math.sin(a)];
      const reach = 2.8 + 1.2 * hash(i, 6);
      const tall = 5 + 2 * hash(i, 7);
      s.plate([mul(d, 0.5), add(mul(d, reach), [0, -0.2, 0]), add(mul(d, reach * 0.45), [0, tall * 0.35, 0]), add(mul(d, 0.7), [0, tall, 0])], mul(BARK_GREY, 0.88));
    }
  }
  const C: V3 = [0, H + 3.5, 0];
  const whole: Crown = { c: [0, H + 1.5, 0], r: [13, 5.5, 13], up: 0.6, ao: 0.4 };
  const lobes: Lobe[] = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.0472 + 0.5 + 0.3 * hash(i, 4);
    const rr = 6.8 + 2.2 * hash(i, 9);
    lobes.push({ c: [Math.cos(a) * rr, H + 2.4 + 1.8 * hash(i, 2), Math.sin(a) * rr], r: [5.2, 2.5, 5.2], n: 34, flat: 0.55 });
  }
  lobes.push({ c: [0.4, H + 5, 0.3], r: [6.5, 3, 6.5], n: 40, flat: 0.45 });
  // the limbs leave the trunk one above another, not all from one fork
  const limbAt = (i: number): V3 => (i >= 6 ? [0.2, H, 0.1] : [0.2 - 0.12 * Math.cos(i * 1.0472 + 0.5), H - 7 + 1.2 * i, 0.1 - 0.12 * Math.sin(i * 1.0472 + 0.5)]);
  leafCrown(s, lod, lobes, whole, CELL.LEAF_BIG, 4.2, leafCol([0.2, 0.33, 0.12]), 50, limbAt, 0.4, BARK_GREY);
  void C;
  thicket(s, lod, [3.8, 1.2, 1.6], [3.8, 2.6, 3.8], 12, leafCol([0.12, 0.24, 0.08]), 51);
  thicket(s, lod, [-3.4, 1.4, -2.8], [3.4, 2.8, 3.4], 10, leafCol([0.14, 0.27, 0.09]), 52);
}

function montaneTree(s: Shape, lod: TreeLod): void {
  // a tree of the montane forest (oak, laurel, myrtle): a mossy trunk forking low into a rounded
  // crown of several masses of small leaves, a little ragged
  const H = 6.5;
  const top: V3 = [0.2, H, -0.1];
  s.tube([[0, 0, 0], top], [0.45, 0.32], lod === 0 ? 6 : lod === 1 ? 5 : 3, () => BARK_MOSS, CELL.BARK, 4);
  const whole: Crown = { c: [0, H + 3.6, 0], r: [7.5, 5, 7.5], up: 0.45, ao: 0.4 };
  leafCrown(
    s,
    lod,
    [
      { c: [0, H + 4.6, 0], r: [5.4, 3.7, 5.4], n: 60 },
      { c: [3.6, H + 3.2, 1.8], r: [3.5, 2.7, 3.5], n: 22 },
      { c: [-3.4, H + 3.5, -2.0], r: [3.3, 2.6, 3.3], n: 21 },
      { c: [0.6, H + 2.8, -3.6], r: [3.1, 2.4, 3.1], n: 18 },
    ],
    whole,
    CELL.LEAF_SMALL,
    2.9,
    leafCol([0.22, 0.34, 0.13]),
    80,
    add(top, [0, -1, 0]),
    0.24,
    BARK_MOSS,
  );
}

function shrub(s: Shape, lod: TreeLod): void {
  // undergrowth and the scrub of the forest edges and the high slopes: a low thicket of small leaves
  const whole: Crown = { c: [0, 0.2, 0], r: [3.6, 2.6, 3.6], up: 0.5, ao: 0.42 };
  const c1 = leafCol([0.16, 0.29, 0.1]);
  leafCrown(
    s,
    lod,
    [
      { c: [0, 1.2, 0], r: [2.5, 1.7, 2.5], n: 34 },
      { c: [2.1, 0.7, 1.0], r: [1.8, 1.2, 1.8], n: 14 },
      { c: [-1.8, 0.6, 1.5], r: [1.5, 1.0, 1.5], n: 11 },
      { c: [0.4, 0.6, -2.0], r: [1.7, 1.1, 1.7], n: 12 },
    ],
    whole,
    CELL.SHRUB,
    2.0,
    c1,
    90,
    undefined,
    0.3,
    BARK_DARK,
    0.5,
  );
}

// ---- palms, ferns, pandanus ----------------------------------------------------------------------------

/**
 * A frond from `base`, out along azimuth `az` at elevation `el`, arching down under its own weight
 * (`droop` of its length at the tip), `segs` long: leaflets either side of the midrib, hanging
 * `hang` of their width (a V upside down), the cell's left half one side and its right half the other.
 */
function frond(s: Shape, base: V3, az: number, el: number, L: number, droop: number, w: number, segs: number, cell: number, cr: Crown, col: V3, hang: number, flat = false): void {
  const h: V3 = [Math.cos(az), 0, Math.sin(az)];
  const at = (t: number): V3 => add(base, add(mul(h, L * t * Math.cos(el)), [0, L * t * Math.sin(el) - droop * L * t * t, 0]));
  const rib: V3[] = [], left: V3[] = [], right: V3[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = at(t);
    const T = norm(sub(at(Math.min(1, t + 0.02)), at(Math.max(0, t - 0.02))));
    const S = norm(cross(T, UP));
    // (the leaflets start a little way up the stalk and shorten toward the tip)
    const wt = (w / 2) * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * t)), 0.55);
    const drop: V3 = [0, -wt * hang, 0];
    rib.push(c);
    left.push(add(add(c, mul(S, wt)), drop));
    right.push(add(add(c, mul(S, -wt)), drop));
  }
  if (flat) {
    s.ribbon(left, right, 0, 1, cell, cr, col);
    return;
  }
  s.ribbon(rib, left, 0.5, 0, cell, cr, col);
  s.ribbon(rib, right, 0.5, 1, cell, cr, col);
}

function coconutPalm(s: Shape, lod: TreeLod): void {
  // a slender ringed trunk leaning out from a swollen foot, curving up toward the crown
  const pts = bentTrunk(14, 0.3, 0.06, lod === 0 ? 8 : lod === 1 ? 4 : 2);
  s.tube(pts, pts.map((_, i) => (i === 0 ? 0.36 : 0.23 - 0.06 * (i / (pts.length - 1)))), lod === 0 ? 8 : lod === 1 ? 5 : 3, (i) => mul(BARK_PALM, 0.94 + 0.06 * (i % 2)), CELL.BARK_PALM, 2.4);
  const top = pts[pts.length - 1];
  const cr: Crown = { c: add(top, [0, -1.6, 0]), r: [6, 3.5, 6], up: 0.7, ao: 0.55 };
  const n = lod === 0 ? 15 : lod === 1 ? 10 : 6;
  for (let i = 0; i < n; i++) {
    const az = i * 2.39996 + 0.3;
    // young fronds stand up, old ones droop; the oldest hang yellowing or dead
    const age = i / (n - 1);
    const el = 0.85 - 1.25 * age;
    const dead = lod < 2 && i >= n - (lod === 0 ? 2 : 1);
    const col: V3 = dead ? [0.62, 0.5, 0.3] : age > 0.6 ? leafCol([0.3, 0.4, 0.14]) : leafCol([0.24, 0.38, 0.13]);
    const L = (5.4 + 0.7 * hash(i, 3)) * (dead ? 0.9 : 1);
    frond(s, top, az, dead ? -1.1 : el, L, dead ? 0.15 : 0.4 + 0.14 * age, lod === 2 ? 2.6 : 2.3, lod === 0 ? 5 : lod === 1 ? 3 : 2, CELL.PALM, cr, col, lod === 2 ? 0 : 0.55, lod === 2);
  }
  if (lod === 0) {
    // the crownshaft and a bunch of coconuts under the crown
    s.clump(add(top, [0, -0.1, 0]), [0.3, 0.55, 0.3], top, [0.42, 0.4, 0.24], 6, 0.2);
    s.clump(add(top, [0.25, -0.75, 0.1]), [0.5, 0.42, 0.5], add(top, [0, -0.7, 0]), [0.42, 0.38, 0.16], 7, 0.35);
  }
}

function treeFern(s: Shape, lod: TreeLod): void {
  // a dark fibrous stem crowned by a parasol of lacy fronds arching out and down, a skirt of dead
  // fronds hanging under it
  const pts = bentTrunk(5, 0.12, 0.02, lod === 0 ? 3 : lod === 1 ? 2 : 1, 1.1);
  s.tube(pts, pts.map((_, i) => (i === 0 ? 0.26 : 0.16 - 0.01 * i)), lod === 0 ? 6 : lod === 1 ? 5 : 3, () => FERN_TRUNK, CELL.BARK, 2);
  const top = pts[pts.length - 1];
  const cr: Crown = { c: add(top, [0, -1, 0]), r: [4.2, 1.8, 4.2], up: 0.7, ao: 0.5 };
  const n = lod === 0 ? 16 : lod === 1 ? 10 : 6;
  for (let i = 0; i < n; i++) {
    const az = i * 2.39996;
    const el = 0.75 - 0.95 * (i / (n - 1));
    const col = leafCol(i % 3 === 0 ? [0.3, 0.46, 0.15] : [0.25, 0.42, 0.13]);
    frond(s, top, az, el, 3.5 + 0.6 * hash(i, 7), 0.5, lod === 2 ? 2.2 : 1.9, lod === 0 ? 4 : lod === 1 ? 2 : 1, CELL.FERN, cr, col, lod === 2 ? 0 : 0.22, lod === 2);
  }
  if (lod === 0) {
    // a skirt of dead fronds hanging against the stem
    for (let i = 0; i < 5; i++) frond(s, add(top, [0, -0.2, 0]), i * 1.4 + 0.5, -1.3, 2.0, 0.02, 0.8, 2, CELL.FERN, cr, [0.4, 0.31, 0.2], 0.2);
  }
}

function pandanus(s: Shape, lod: TreeLod): void {
  // the screw pine: a leaning stem on stilt roots, forking into arms that end in spiral tufts of
  // long sword-shaped leaves, the outer ones bending down
  const H = 4.5;
  const lean = 0.2;
  const fork: V3 = [Math.sin(lean) * H, Math.cos(lean) * H, 0];
  s.tube([[0, 1.2, 0], fork], [0.2, 0.16], lod === 0 ? 6 : lod === 1 ? 5 : 3, () => mul(BARK_PALM, 0.8), CELL.BARK_PALM, 1.5);
  if (lod === 0) {
    for (let i = 0; i < 5; i++) {
      const a = i * 1.4 + 0.3;
      s.tube([[Math.cos(a) * 1.3, -0.3, Math.sin(a) * 1.3], [Math.cos(a) * 0.5, 0.9, Math.sin(a) * 0.5], [0.05, 1.7, 0]], [0.06, 0.07, 0.09], 3, () => mul(BARK_PALM, 0.72), CELL.BARK_PALM);
    }
  }
  const arms: V3[] = [
    [fork[0] + 1.6, fork[1] + 2.4, 0.6],
    [fork[0] - 0.6, fork[1] + 2.9, -1.4],
    [fork[0] - 1.2, fork[1] + 2.0, 1.3],
  ];
  if (lod === 0) arms.push([fork[0] + 0.4, fork[1] + 3.3, 1.1]);
  const cr: Crown = { c: [fork[0], fork[1] + 1.8, 0], r: [3.4, 2, 3.4], up: 0.6, ao: 0.5 };
  const leaf = leafCol([0.3, 0.42, 0.17]);
  for (const [j, tip] of arms.entries()) {
    if (lod < 2) s.tube([fork, tip], [0.12, 0.08], lod === 0 ? 5 : 3, () => mul(BARK_PALM, 0.8), CELL.BARK_PALM);
    // a fan of sword leaves standing up out of the tuft, crossed, and long leaves hanging out of it
    const fans = lod === 0 ? 3 : 2;
    for (let k = 0; k < fans; k++) {
      const a = (k / fans) * Math.PI + j * 0.7;
      s.card(add(tip, [0, -0.4, 0]), [Math.cos(a), 0, Math.sin(a)], norm([0.1 * Math.cos(a + 1.5), 1, 0.1 * Math.sin(a + 1.5)]), 3.0, 2.6, CELL.STRAP, cr, leaf);
    }
    if (lod === 2) continue;
    const hangN = lod === 0 ? 5 : 3;
    for (let i = 0; i < hangN; i++) {
      const az = i * 2.39996 + j;
      frond(s, tip, az, 0.25 - 0.2 * (i % 2), 2.1, 0.6, 0.34, 2, CELL.STRAP, cr, i % 4 === 3 ? [0.55, 0.5, 0.28] : leaf, 0, true);
    }
  }
}

// ---- the jungle patch ----------------------------------------------------------------------------------

/**
 * A patch of rainforest roof about 34 m across, merged into one shape so a jungle costs a few
 * instances instead of hundreds of trees: a big crown and seven smaller ones round and under it
 * at different heights, all overlapping, a couple of trunks showing; under them saplings, a palm
 * and shrubs fill the gaps, and lianas hang from the crowns at its edges. Laid edge to edge they
 * make a closed, many-layered canopy with dark shade between the crowns.
 */
const CROWNS: [number, number, number, number, number][] = [
  // x, y (crown middle), z, radius, half-height
  [0, 19.5, 0, 9.8, 5.4],
  [11.5, 15.5, 4.5, 7.2, 4.3],
  [-9.5, 16.5, 7.5, 7.6, 4.6],
  [-6.5, 14, -10.5, 6.8, 4.1],
  [7.5, 17.5, -9.5, 7.4, 4.4],
  [15, 11.5, -6.5, 5.4, 3.5],
  [-15, 12.5, -2, 5.8, 3.6],
  [2.5, 13, 13.5, 6.4, 3.9],
];
const CROWN_GREENS: V3[] = [
  // deep green, olive, yellow-green, blue-green: every crown of the patch a different tree
  [0.15, 0.28, 0.1],
  [0.24, 0.32, 0.12],
  [0.13, 0.25, 0.11],
  [0.23, 0.35, 0.11],
  [0.12, 0.24, 0.12],
  [0.2, 0.29, 0.1],
  [0.15, 0.27, 0.14],
  [0.26, 0.34, 0.13],
];

function jungleCluster(s: Shape, lod: TreeLod): void {
  const whole: Crown = { c: [0, 12, 0], r: [20, 9, 20], up: 0.5, ao: 0.32 };
  for (let i = 0; i < CROWNS.length; i++) {
    const [x, y, z, r, ry] = CROWNS[i];
    // trunks under the three biggest crowns (the rest hide in the understory)
    const limbFrom: V3 | undefined = i < 3 && lod < 2 ? [x * 0.95, y - ry - 2.5, z * 0.95] : undefined;
    if (limbFrom) s.tube([[x * 0.9, 0, z * 0.9], limbFrom], [0.6 - 0.1 * i, 0.38], lod === 0 ? 6 : 3, () => BARK_DARK, CELL.BARK, 5);
    const lobes: Lobe[] = [{ c: [x, y, z], r: [r, ry, r], n: Math.round(118 * (r / 9.8) ** 2) }];
    if (i < 4) {
      // a lump bulging from the side of the bigger crowns
      const a = i * 2.2 + 0.7;
      lobes.push({ c: [x + Math.cos(a) * r * 0.62, y + ry * 0.15, z + Math.sin(a) * r * 0.62], r: [r * 0.52, ry * 0.62, r * 0.52], n: 22 });
    }
    leafCrown(s, lod, lobes, whole, i % 3 === 1 ? CELL.LEAF_SMALL : CELL.LEAF_BIG, i % 3 === 1 ? 4.6 : 5.0, leafCol(CROWN_GREENS[i]), 210 + i * 7, limbFrom, 0.34);
  }
  if (lod === 2) return;
  // the understory: thickets and saplings in the gaps, a wild palm, lianas
  thicket(s, lod, [6, 2.2, 6], [4.6, 2.8, 4.6], 10, leafCol([0.12, 0.24, 0.08]), 240);
  thicket(s, lod, [-7, 2.6, -5], [5, 3, 5], 10, leafCol([0.13, 0.25, 0.085]), 241);
  thicket(s, lod, [-12, 1.8, 10], [4, 2.4, 4], 8, leafCol([0.14, 0.27, 0.09]), 242);
  thicket(s, lod, [14, 1.8, 11], [3.8, 2.3, 3.8], 8, leafCol([0.12, 0.23, 0.08]), 243);
  const palm: V3 = [-2, 0, 15];
  const ptop = add(palm, [0.6, 6.5, 0.2]);
  s.tube([palm, ptop], [0.18, 0.14], 3, () => BARK_PALM, CELL.BARK_PALM, 2.4);
  const pc: Crown = { c: add(ptop, [0, -1, 0]), r: [4, 2.5, 4], up: 0.7, ao: 0.5 };
  for (let i = 0; i < (lod === 0 ? 7 : 5); i++) frond(s, ptop, i * 2.39996 + 0.3, 0.5 - 0.8 * (i / 6), 3.8, 0.42, 1.5, lod === 0 ? 3 : 2, CELL.PALM, pc, leafCol([0.24, 0.39, 0.13]), 0.5);
  // lianas hanging from the crowns on the open sides
  for (const [x, y, z, r] of [CROWNS[1], CROWNS[5], CROWNS[6], CROWNS[2]]) {
    const a = Math.atan2(z, x);
    const top: V3 = [x + Math.cos(a) * r * 0.85, y - 1, z + Math.sin(a) * r * 0.85];
    const vc: Crown = { c: [x, y - 6, z], r: [r, 6, r], up: 0.3, ao: 0.6 };
    for (let k = 0; k < 2; k++) {
      const b = a + Math.PI / 2 + k * 0.9;
      s.card(add(top, [0, -9, 0]), [Math.cos(b), 0, Math.sin(b)], UP, 3.4, 9.5, CELL.VINE, vc, leafCol([0.15, 0.26, 0.09]));
    }
  }
}

/**
 * The shape of one of Jade's tree kinds (4..13) at a level of detail: `false` or 0 full, 1 mid,
 * `true` or 2 far.
 */
export function buildTropicTree(kind: number, lod: boolean | TreeLod): THREE.BufferGeometry {
  const L: TreeLod = lod === true ? 2 : lod === false ? 0 : lod;
  const s = new Shape();
  if (kind === 4) coconutPalm(s, L);
  else if (kind === 5) emergent(s, L);
  else if (kind === 6) canopyTree(s, L);
  else if (kind === 7) treeFern(s, L);
  else if (kind === 9) tropicPine(s, L);
  else if (kind === 10) conifer10(s, L);
  else if (kind === 11) montaneTree(s, L);
  else if (kind === 12) shrub(s, L);
  else if (kind === 13) jungleCluster(s, L);
  else pandanus(s, L);
  return s.geometry();
}

/**
 * A tree's own foliage colour (multiplies its leaves; the wood keeps its colour), from two
 * random numbers it carries. Most of the canopy is shades of green; a few crowns flush red
 * with new leaves and a few are in flower.
 */
export function tropicTint(kind: number, a: number, b: number, out: Float32Array, o: number): void {
  const r = hash(a * 91.7, b * 53.3, kind);
  let t: V3 = [1, 1, 1];
  if (kind === 6) {
    if (r < 0.3) t = [1, 1, 1];
    else if (r < 0.5) t = [1.2, 1.12, 0.78];
    else if (r < 0.68) t = [0.78, 0.9, 1.05];
    else if (r < 0.82) t = [1.16, 1.02, 0.76];
    else if (r < 0.92) t = [1.12, 1.16, 1.18];
    else if (r < 0.965) t = [1.85, 0.88, 0.75];
    else if (r < 0.98) t = [4.3, 0.62, 0.75];
    else if (r < 0.992) t = [4.2, 2.0, 0.9];
    else t = [3.6, 1.25, 2.8];
  } else if (kind === 5) t = r < 0.5 ? [1, 1, 1] : r < 0.8 ? [1.15, 1.1, 0.84] : [1.2, 1.22, 1.15];
  else if (kind === 4) t = r < 0.5 ? [1, 1, 1] : r < 0.85 ? [1.2, 1.14, 0.8] : [0.86, 0.94, 0.92];
  else if (kind === 7) t = r < 0.6 ? [1, 1, 1] : r < 0.85 ? [1.1, 1.05, 0.85] : [0.9, 1.0, 0.95];
  // pines and conifers: dark blue-greens to yellow-greens, a few rusty
  else if (kind === 9 || kind === 10) t = r < 0.4 ? [1, 1, 1] : r < 0.65 ? [0.88, 0.96, 1.08] : r < 0.88 ? [1.12, 1.1, 0.9] : r < 0.96 ? [0.8, 0.88, 0.92] : [1.35, 1.0, 0.7];
  else if (kind === 11) t = r < 0.35 ? [1, 1, 1] : r < 0.6 ? [1.15, 1.1, 0.82] : r < 0.82 ? [0.86, 0.95, 1.02] : r < 0.95 ? [1.2, 1.18, 1.0] : [1.6, 1.05, 0.7];
  else if (kind === 12) t = r < 0.4 ? [1, 1, 1] : r < 0.7 ? [1.18, 1.12, 0.8] : r < 0.9 ? [0.85, 0.95, 1.0] : [1.3, 1.2, 0.85];
  // a patch of jungle: mostly greens, now and then a patch with a tree in flower or in red new leaf
  else if (kind === 13) t = r < 0.25 ? [1, 1, 1] : r < 0.42 ? [1.12, 1.06, 0.8] : r < 0.6 ? [0.84, 0.93, 1.04] : r < 0.74 ? [0.92, 0.92, 0.88] : r < 0.86 ? [1.08, 1.1, 1.0] : r < 0.95 ? [1.22, 1.02, 0.78] : [1.45, 0.98, 0.85];
  else t = r < 0.5 ? [1, 1, 1] : r < 0.8 ? [1.1, 1.12, 1.08] : [1.25, 1.12, 0.72];
  out[o] = t[0];
  out[o + 1] = t[1];
  out[o + 2] = t[2];
}
