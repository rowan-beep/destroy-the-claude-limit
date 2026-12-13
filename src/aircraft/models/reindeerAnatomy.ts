// Reindeer anatomy: one continuous skinned skin for body, neck, head and legs,
// sculpted as a signed-distance field (muscles as smoothly blended ellipsoids,
// sweeps and round cones) and meshed by casting rays from interior axes. Each
// leg tube is stitched into a hole cut in the body tube, so the skin is one
// surface with no gaps; the bones are the gait rig's pivots (THREE.Bone).
// Rigid parts (hooves, jaw, ears, tail, eyes, nose, antlers) hang off the same
// bones. Fur: vertex-colour coat patterns, a strand micro-normal and sheen in
// the fur shader, and alpha-tested hair cards (mane, ruff, fringes, fetlocks).
//
// Frame: the animal faces -Z, +Y is up, +X is its right; the body bone sits at
// the origin and the ground is at y = GROUND. Coordinates are metres.

import * as THREE from 'three';
import type { LegRig, ReindeerRig } from './gait';

type V3 = [number, number, number];
type RGB = [number, number, number];
type SDF = (x: number, y: number, z: number) => number;

export const GROUND = -1.1;
/** rest rotations the skeleton is bound at (the team's update() adds these after the gait) */
export const REST = { neck: 0.85, head: -1.15, tail: 1.0, earX: 0.35, earZ: 1.0, jaw: -0.04 };
/** leg joint rotations the skin is bound at (the gait's resting flexion), per leg kind */
const BIND_FRONT = [0, -0.1, -0.15, 0];
const BIND_HIND = [0, -0.2, 0.2, 0];

// ---------------------------------------------------------------------------
// small maths
// ---------------------------------------------------------------------------
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixc = (a: RGB, b: RGB, t: number): RGB => { const k = clamp(t, 0, 1); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** smooth value noise in [-1, 1] */
function vnoise(x: number, y: number, z: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  let r = 0;
  for (let k = 0; k < 8; k++) {
    const dx = k & 1, dy = (k >> 1) & 1, dz = (k >> 2) & 1;
    const w = (dx ? ux : 1 - ux) * (dy ? uy : 1 - uy) * (dz ? uz : 1 - uz);
    r += w * hash3(ix + dx, iy + dy, iz + dz);
  }
  return r * 2 - 1;
}
const fbm = (x: number, y: number, z: number) => 0.55 * vnoise(x, y, z) + 0.3 * vnoise(x * 2.1 + 7, y * 2.1, z * 2.1) + 0.15 * vnoise(x * 4.3, y * 4.3 + 3, z * 4.3);
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul3 = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a: V3) => Math.sqrt(dot3(a, a));
const norm3 = (a: V3): V3 => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ---------------------------------------------------------------------------
// signed distance primitives
// ---------------------------------------------------------------------------
interface Prim { c: V3; R: number; k: number; sub: boolean; f: SDF }
function smin(a: number, b: number, k: number): number {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

/** ellipsoid (iq's bound approximation), optionally with its own axes */
function ell(c: V3, r: V3, k: number, axes?: [V3, V3, V3]): Prim {
  const [rx, ry, rz] = r;
  const ax = axes ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const f: SDF = (x, y, z) => {
    const dx = x - c[0], dy = y - c[1], dz = z - c[2];
    const lx = dx * ax[0][0] + dy * ax[0][1] + dz * ax[0][2];
    const ly = dx * ax[1][0] + dy * ax[1][1] + dz * ax[1][2];
    const lz = dx * ax[2][0] + dy * ax[2][1] + dz * ax[2][2];
    const a = lx / rx, b = ly / ry, d = lz / rz;
    const k0 = Math.sqrt(a * a + b * b + d * d);
    const a1 = lx / (rx * rx), b1 = ly / (ry * ry), d1 = lz / (rz * rz);
    const k1 = Math.sqrt(a1 * a1 + b1 * b1 + d1 * d1);
    return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
  return { c, R: Math.max(rx, ry, rz), k, sub: false, f };
}
/** capsule with radii r1 at a and r2 at b (iq's round cone) */
function rcone(a: V3, b: V3, r1: number, r2: number, k: number): Prim {
  const ba = sub3(b, a), l2 = dot3(ba, ba), rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const f: SDF = (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    const yy = px * ba[0] + py * ba[1] + pz * ba[2];
    const zz = yy - l2;
    const qx = px * l2 - ba[0] * yy, qy = py * l2 - ba[1] * yy, qz = pz * l2 - ba[2] * yy;
    const x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2;
    const kk = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > kk) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(yy) * a2 * y2 < kk) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
  };
  return { c: lerp3(a, b, 0.5), R: Math.sqrt(l2) * 0.5 + Math.max(r1, r2), k, sub: false, f };
}
const subtract = (p: Prim): Prim => ({ ...p, sub: true });

interface SweepNode { p: V3; a: number; top: number; bot: number }
/**
 * Elliptical sweep along a curve in the x = 0 plane: half-width a, and the
 * section reaching `top` above / `bot` below the axis (towards U = X x T).
 */
function sweep(nodes: SweepNode[], k: number, samples = 28): Prim {
  const curve = new THREE.CatmullRomCurve3(nodes.map((n) => new THREE.Vector3(...n.p)), false, 'catmullrom', 0.5);
  const N = samples, P: V3[] = [], A: number[] = [], TP: number[] = [], BT: number[] = [];
  const nn = nodes.length;
  for (let i = 0; i <= N; i++) {
    const t = i / N, v = curve.getPoint(t);
    P.push([0, v.y, v.z]);
    const s = t * (nn - 1), i0 = Math.min(nn - 2, Math.floor(s)), u = s - i0;
    const q0 = nodes[Math.max(0, i0 - 1)], q1 = nodes[i0], q2 = nodes[i0 + 1], q3 = nodes[Math.min(nn - 1, i0 + 2)];
    const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
    A.push(cr(q0.a, q1.a, q2.a, q3.a)); TP.push(cr(q0.top, q1.top, q2.top, q3.top)); BT.push(cr(q0.bot, q1.bot, q2.bot, q3.bot));
  }
  // tangent per segment
  const TY: number[] = [], TZ: number[] = [], L2: number[] = [];
  for (let i = 0; i < N; i++) {
    const dy = P[i + 1][1] - P[i][1], dz = P[i + 1][2] - P[i][2];
    TY.push(dy); TZ.push(dz); L2.push(dy * dy + dz * dz);
  }
  let R = 0; const c = P[N >> 1];
  for (let i = 0; i <= N; i++) R = Math.max(R, len3(sub3(P[i], c)) + Math.max(A[i], TP[i], BT[i]));
  const f: SDF = (x, y, z) => {
    let best = 1e9, bi = 0, bu = 0;
    for (let i = 0; i < N; i++) {
      const py = y - P[i][1], pz = z - P[i][2];
      let u = (py * TY[i] + pz * TZ[i]) / L2[i];
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ey = py - TY[i] * u, ez = pz - TZ[i] * u, d = ey * ey + ez * ez;
      if (d < best) { best = d; bi = i; bu = u; }
    }
    const cy = P[bi][1] + TY[bi] * bu, cz = P[bi][2] + TZ[bi] * bu;
    const a = lerp(A[bi], A[bi + 1], bu), tp = lerp(TP[bi], TP[bi + 1], bu), bt = lerp(BT[bi], BT[bi + 1], bu);
    const il = 1 / Math.sqrt(L2[bi]);
    const ty = TY[bi] * il, tz = TZ[bi] * il;
    // U = X x T = (0, -tz, ty)
    const lu = (y - cy) * -tz + (z - cz) * ty;
    const along = (y - cy) * ty + (z - cz) * tz;
    const b = lu > 0 ? tp : bt;
    const e0 = x / a, e1 = lu / b;
    const k0 = Math.sqrt(e0 * e0 + e1 * e1);
    const f0 = x / (a * a), f1 = lu / (b * b);
    const k1 = Math.sqrt(f0 * f0 + f1 * f1);
    let d = k1 < 1e-9 ? -Math.min(a, b) : (k0 * (k0 - 1)) / k1;
    if (bi === 0 && bu === 0 && along < 0) d = Math.max(d, -along);
    if (bi === N - 1 && bu === 1 && along > 0) d = Math.max(d, along);
    return d;
  };
  return { c, R, k, sub: false, f };
}

function evalPrims(list: Prim[], x: number, y: number, z: number, d0 = 1e9): number {
  let d = d0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2];
    const lb = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.R;
    if (p.sub) {
      if (lb > p.k) continue;
      d = smax(d, -p.f(x, y, z), p.k);
    } else {
      if (lb > d + p.k) continue;
      d = smin(d, p.f(x, y, z), p.k);
    }
  }
  return d;
}

function grad(f: SDF, x: number, y: number, z: number, h = 0.0008): V3 {
  const gx = f(x + h, y, z) - f(x - h, y, z);
  const gy = f(x, y + h, z) - f(x, y - h, z);
  const gz = f(x, y, z + h) - f(x, y, z - h);
  return norm3([gx, gy, gz]);
}
/** first inside-to-outside crossing along a ray from an interior point */
function cast(f: SDF, c: V3, dir: V3, maxT = 1.2): number {
  let t = 0, prev = 0;
  let d = f(c[0], c[1], c[2]);
  if (d > 0) return 0;
  while (t < maxT) {
    prev = t;
    t += Math.max(-d * 0.7, 0.0015);
    d = f(c[0] + dir[0] * t, c[1] + dir[1] * t, c[2] + dir[2] * t);
    if (d > 0) break;
  }
  let a = prev, b = Math.min(t, maxT);
  for (let i = 0; i < 18; i++) {
    const m = (a + b) * 0.5;
    if (f(c[0] + dir[0] * m, c[1] + dir[1] * m, c[2] + dir[2] * m) > 0) b = m; else a = m;
  }
  return (a + b) * 0.5;
}
/** Newton steps onto the zero set */
function project(f: SDF, p: V3, iters = 10): V3 {
  let x = p[0], y = p[1], z = p[2];
  for (let i = 0; i < iters; i++) {
    const d = f(x, y, z);
    if (Math.abs(d) < 2e-5) break;
    const h = 0.0008;
    const gx = (f(x + h, y, z) - f(x - h, y, z)) / (2 * h);
    const gy = (f(x, y + h, z) - f(x, y - h, z)) / (2 * h);
    const gz = (f(x, y, z + h) - f(x, y, z - h)) / (2 * h);
    const g2 = gx * gx + gy * gy + gz * gz || 1;
    const s = clamp(d / g2, -0.03, 0.03);
    x -= gx * s; y -= gy * s; z -= gz * s;
  }
  return [x, y, z];
}

// ---------------------------------------------------------------------------
// the animal (bind pose)
// ---------------------------------------------------------------------------
const NB: V3 = [0, 0.02, -0.56];
const NECK_DIR: V3 = [0, Math.sin(REST.neck), -Math.cos(REST.neck)];
/** atlas joint: the head bone */
const H: V3 = add3(NB, mul3(NECK_DIR, 0.52));
const HEAD_NET = REST.neck + REST.head;
/** head frame: F forward along the head, U up from it (the head bone's -Z and +Y) */
const HF: V3 = [0, Math.sin(HEAD_NET), -Math.cos(HEAD_NET)];
const HU: V3 = [0, Math.cos(HEAD_NET), Math.sin(HEAD_NET)];
const HX: V3 = [1, 0, 0];
/** head-frame point (x lateral, u up, f forward) in animal space */
const hp = (x: number, u: number, f: number): V3 => [H[0] + x, H[1] + u * HU[1] + f * HF[1], H[2] + u * HU[2] + f * HF[2]];
const HEAD_AXES: [V3, V3, V3] = [HX, HU, HF];
const TAIL: V3 = [0, 0.03, 0.83];
/** jaw hinge, head frame (x, u, f) */
const TMJ: V3 = [0, -0.032, 0.085];

interface LegDef { s: number; hind: boolean; joints: V3[]; coronet: V3; start: V3 }
function legDefs(): LegDef[] {
  const out: LegDef[] = [];
  for (const hind of [false, true]) for (const s of [-1, 1]) {
    if (!hind) {
      out.push({
        s, hind,
        joints: [[s * 0.15, -0.44, -0.38], [s * 0.14, -0.77, -0.4], [s * 0.14, -1.0, -0.405], [s * 0.14, -1.052, -0.448]],
        coronet: [s * 0.14, -1.052, -0.448],
        start: [s * 0.148, -0.585, -0.388],
      });
    } else {
      out.push({
        s, hind,
        joints: [[s * 0.15, -0.04, 0.5], [s * 0.17, -0.4, 0.36], [s * 0.13, -0.72, 0.6], [s * 0.125, -1.0, 0.565]],
        coronet: [s * 0.125, -1.052, 0.518],
        start: [s * 0.152, -0.545, 0.468],
      });
    }
  }
  return out; // FL, FR, HL, HR
}

function trunkPrims(): Prim[] {
  const L: Prim[] = [];
  const rotX = (a: number): [V3, V3, V3] => [[1, 0, 0], [0, Math.cos(a), Math.sin(a)], [0, -Math.sin(a), Math.cos(a)]];
  L.push(ell([0, -0.185, -0.12], [0.225, 0.325, 0.49], 0));
  L.push(ell([0, -0.19, 0.2], [0.232, 0.29, 0.35], 0.12, rotX(-0.12)));
  L.push(ell([0, -0.11, 0.55], [0.2, 0.25, 0.3], 0.1));
  L.push(ell([0, 0.0, 0.48], [0.11, 0.11, 0.32], 0.09));
  L.push(ell([0, 0.03, -0.34], [0.09, 0.125, 0.25], 0.09));
  for (const s of [-1, 1]) {
    L.push(ell([s * 0.085, -0.15, 0.71], [0.105, 0.21, 0.13], 0.07));
    L.push(ell([s * 0.15, -0.15, -0.42], [0.075, 0.25, 0.15], 0.07, rotX(0.45)));
    L.push(ell([s * 0.145, -0.4, -0.335], [0.08, 0.11, 0.1], 0.06));
    L.push(ell([s * 0.07, -0.32, -0.56], [0.09, 0.14, 0.1], 0.07));
    L.push(ell([s * 0.13, -0.15, -0.6], [0.075, 0.085, 0.07], 0.06));
    L.push(ell([s * 0.165, 0.0, 0.4], [0.05, 0.05, 0.06], 0.06));
    L.push(ell([s * 0.125, -0.05, 0.58], [0.09, 0.15, 0.17], 0.07));
    // thigh and stifle: part of the body's side, the leg leaves it below the stifle
    L.push(ell([s * 0.155, -0.3, 0.49], [0.085, 0.15, 0.16], 0.07, rotX(-0.25)));
    L.push(ell([s * 0.168, -0.4, 0.38], [0.05, 0.05, 0.05], 0.05));
  }
  // neck: deep, with the heavy throat mane
  L.push(sweep([
    { p: [0, -0.06, -0.5], a: 0.17, top: 0.2, bot: 0.22 },
    { p: [0, 0.08, -0.65], a: 0.14, top: 0.13, bot: 0.19 },
    { p: [0, 0.22, -0.76], a: 0.115, top: 0.095, bot: 0.165 },
    { p: [0, 0.33, -0.85], a: 0.093, top: 0.074, bot: 0.12 },
    { p: [0, 0.405, -0.9], a: 0.078, top: 0.065, bot: 0.085 },
  ], 0.1));
  // head
  L.push(ell(hp(0, 0.03, 0.06), [0.078, 0.08, 0.1], 0.05, HEAD_AXES));
  L.push(ell(hp(0, 0.055, 0.15), [0.068, 0.047, 0.09], 0.04, HEAD_AXES));
  L.push(ell(hp(0, -0.06, 0.03), [0.06, 0.07, 0.08], 0.05, HEAD_AXES));
  L.push(sweep([0.1, 0.2, 0.3, 0.38, 0.43].map((f, i) => ({
    p: hp(0, [0, 0, -0.005, -0.008, -0.01][i], f),
    a: [0.075, 0.064, 0.056, 0.055, 0.047][i], top: [0.085, 0.062, 0.052, 0.05, 0.04][i], bot: [0.09, 0.075, 0.055, 0.052, 0.042][i],
  })), 0.04));
  for (const s of [-1, 1]) {
    L.push(ell(hp(s * 0.05, -0.035, 0.13), [0.036, 0.055, 0.065], 0.03, HEAD_AXES));
    L.push(ell(hp(s * 0.028, -0.07, 0.16), [0.034, 0.035, 0.14], 0.04, HEAD_AXES));
    L.push(ell(hp(s * 0.057, 0.066, 0.152), [0.03, 0.018, 0.036], 0.025, HEAD_AXES));
    L.push(rcone(hp(s * 0.036, 0.075, 0.085), hp(s * 0.048, 0.106, 0.08), 0.022, 0.02, 0.025));
  }
  L.push(ell(hp(0, -0.01, 0.372), [0.054, 0.054, 0.064], 0.035, HEAD_AXES));
  L.push(ell(hp(0, -0.04, 0.392), [0.05, 0.026, 0.052], 0.02, HEAD_AXES));
  for (const s of [-1, 1]) L.push(subtract(ell(hp(s * 0.079, 0.031, 0.155), [0.019, 0.017, 0.022], 0.012, HEAD_AXES)));
  return L;
}

function legPrims(d: LegDef): Prim[] {
  const s = d.s, J = d.joints, L: Prim[] = [];
  if (!d.hind) {
    L.push(rcone([s * 0.15, -0.36, -0.385], J[1], 0.068, 0.037, 0));
    L.push(ell([s * 0.15, -0.53, -0.384], [0.054, 0.12, 0.06], 0.035));
    L.push(ell([s * 0.152, -0.43, -0.322], [0.042, 0.05, 0.04], 0.03));
    L.push(ell(add3(J[1], [0, 0, -0.004]), [0.039, 0.044, 0.041], 0.025));
    L.push(rcone(J[1], J[2], 0.032, 0.03, 0.02));
    L.push(rcone(add3(J[1], [0, -0.04, 0.018]), add3(J[2], [0, 0.035, 0.016]), 0.018, 0.017, 0.02));
    L.push(ell(add3(J[2], [0, 0, 0.006]), [0.032, 0.036, 0.04], 0.025));
    L.push(rcone(J[2], d.coronet, 0.029, 0.034, 0.02));
  } else {
    L.push(rcone([s * 0.165, -0.4, 0.4], J[2], 0.066, 0.038, 0));
    L.push(ell([s * 0.15, -0.5, 0.52], [0.055, 0.095, 0.068], 0.035));
    L.push(rcone([s * 0.142, -0.5, 0.57], [s * 0.13, -0.7, 0.643], 0.03, 0.025, 0.025));
    L.push(ell(J[2], [0.038, 0.048, 0.048], 0.025));
    L.push(rcone(J[2], J[3], 0.034, 0.031, 0.02));
    L.push(rcone(add3(J[2], [0, -0.05, 0.03]), add3(J[3], [0, 0.035, 0.018]), 0.018, 0.017, 0.02));
    L.push(ell(add3(J[3], [0, 0, 0.006]), [0.032, 0.036, 0.04], 0.025));
    L.push(rcone(J[3], d.coronet, 0.029, 0.034, 0.02));
  }
  return L;
}

// ---------------------------------------------------------------------------
// coat colours
// ---------------------------------------------------------------------------
const lin = (h: number): RGB => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }; // hex is sRGB, Color stores linear
interface Coat { body: RGB; dark: RGB; leg: RGB; pale: RGB; white: RGB; face: RGB; blaze?: boolean; dapple?: boolean }
/** six coats: 0 dark brown, 1 chestnut, 2 grey-brown (wild), 3 light cream, 4 dark with a white blaze, 5 dappled */
export const COATS: Coat[] = [
  { body: lin(0x4a3424), dark: lin(0x24170e), leg: lin(0x2c1d12), pale: lin(0xb9a88f), white: lin(0xe9e3d6), face: lin(0x33231a) },
  { body: lin(0x7a4a28), dark: lin(0x3e2412), leg: lin(0x45291a), pale: lin(0xd2b48e), white: lin(0xefe5d2), face: lin(0x4e2f1b) },
  { body: lin(0x6b5d4e), dark: lin(0x352c23), leg: lin(0x3a3027), pale: lin(0xc9c0b2), white: lin(0xece8e0), face: lin(0x41362c) },
  { body: lin(0xb7a184), dark: lin(0x7a6449), leg: lin(0x6b553e), pale: lin(0xe2d7c3), white: lin(0xf4efe6), face: lin(0x8c7457) },
  { body: lin(0x3e2b1e), dark: lin(0x1f140c), leg: lin(0x251810), pale: lin(0xb3a28a), white: lin(0xeee8dc), face: lin(0x2c1e14), blaze: true },
  { body: lin(0x86684a), dark: lin(0x4a3522), leg: lin(0x4a3524), pale: lin(0xd8c7ab), white: lin(0xf1eadc), face: lin(0x5a4330), dapple: true },
];

/** head-frame coordinates of an animal-space point */
function toHead(p: V3): V3 {
  const d = sub3(p, H);
  return [d[0], dot3(d, HU), dot3(d, HF)];
}

/**
 * Coat colour at a bind-pose point. part: 0 body/neck/head skin, 1 leg, 2 bridge.
 * Returns linear RGB.
 */
function coatColor(co: Coat, p: V3, n: V3, sParam: number, sNeck: number, sHead: number): RGB {
  const [x, y, z] = p;
  const ax = Math.abs(x);
  const nz = fbm(x * 9 + 3, y * 9, z * 9);
  const fine = vnoise(x * 70, y * 70, z * 70);
  let c: RGB = co.body;
  // trunk: dark back, pale flank band, white belly, white rump patch
  const back = sstep(-0.02, 0.12, y + 0.04 * nz) * sstep(0.2, 0.05, ax);
  c = mixc(c, co.dark, back * 0.7);
  const flank = sstep(-0.44, -0.34, y) * sstep(-0.18, -0.26, y + 0.03 * nz);
  c = mixc(c, co.pale, flank * 0.28 * sstep(-0.5, -0.2, z) * sstep(0.62, 0.4, z));
  const belly = sstep(-0.42, -0.53, y + 0.04 * nz) * sstep(0.75, 0.5, z);
  c = mixc(c, co.pale, belly);
  c = mixc(c, co.white, belly * sstep(-0.5, -0.58, y));
  const rump = sstep(0.66, 0.8, z + 0.04 * nz) * sstep(0.15, 0.08, ax) * sstep(-0.36, -0.22, y) * sstep(0.1, 0.0, y);
  c = mixc(c, co.white, rump);
  // neck: paler, the mane and chest ruff white
  const neckW = sstep(sNeck - 0.12, sNeck + 0.08, sParam) * (1 - sstep(sHead - 0.05, sHead + 0.02, sParam));
  if (neckW > 0) {
    const dn = sub3(p, NB);
    const along = dot3(dn, NECK_DIR);
    const under = -(dn[1] * Math.cos(REST.neck) + dn[2] * Math.sin(REST.neck)); // > 0 towards the throat
    let nc = mixc(co.pale, co.body, 0.35 + 0.25 * nz);
    nc = mixc(nc, co.white, sstep(0.0, 0.09, under + 0.02 * nz));
    nc = mixc(nc, mixc(co.body, co.dark, 0.3), sstep(0.02, 0.1, -under) * 0.6);
    c = mixc(c, nc, neckW * sstep(-0.1, 0.05, along + 0.15));
  }
  // chest ruff (front of the chest)
  const ruff = sstep(-0.48, -0.62, z + 0.03 * nz) * sstep(-0.55, -0.35, y) * sstep(0.2, 0.08, ax);
  c = mixc(c, co.white, ruff * 0.85);
  // head
  const headW = sstep(sHead - 0.05, sHead + 0.02, sParam);
  if (headW > 0) {
    const [hx, hu, hf] = toHead(p);
    const ahx = Math.abs(hx);
    let hc = co.face;
    hc = mixc(hc, co.dark, sstep(0.02, 0.07, hu) * sstep(0.04, 0.0, ahx) * 0.6); // dark forehead / nasal stripe
    const cheek = sstep(0.04, 0.07, ahx) * sstep(0.0, -0.05, hu);
    hc = mixc(hc, mixc(co.body, co.pale, 0.35), cheek * 0.7);
    const muzzle = sstep(0.31, 0.37, hf + 0.01 * nz) * sstep(0.03, -0.02, hu);
    hc = mixc(hc, co.pale, muzzle * 0.8);
    hc = mixc(hc, co.white, sstep(0.36, 0.42, hf) * sstep(0.0, -0.04, hu) * 0.8); // white lips
    const ring = Math.sqrt((hx - Math.sign(hx) * 0.078) ** 2 + (hu - 0.031) ** 2 + (hf - 0.155) ** 2);
    hc = mixc(hc, co.dark, sstep(0.0215, 0.018, ring)); // dark lid rim
    hc = mixc(hc, mixc(co.pale, co.body, 0.4), sstep(-0.05, -0.08, hu) * sstep(0.3, 0.1, hf) * 0.7); // throat
    if (co.blaze) hc = mixc(hc, co.white, sstep(0.022, 0.012, ahx + 0.004 * nz) * sstep(0.04, 0.06, hu) * sstep(0.13, 0.17, hf) * sstep(0.36, 0.3, hf));
    c = mixc(c, hc, headW);
  }
  if (co.dapple) {
    const sp = vnoise(x * 22 + 1, y * 22, z * 22);
    const onBody = sstep(-0.3, -0.1, y) * sstep(0.8, 0.6, z) * sstep(-0.6, -0.45, -z) * (1 - headW);
    c = mixc(c, co.pale, sstep(0.35, 0.5, sp) * onBody * 0.75);
  }
  // fur shimmer and patchiness
  const v = 1 + 0.1 * nz + 0.06 * fine;
  // top light hairs darker roots on the underside of things (cheap AO feel)
  const ao = (0.82 + 0.18 * sstep(-0.6, 0.4, n[1])) * (1 - headW) + headW * (0.93 + 0.07 * sstep(-0.6, 0.4, n[1]));
  return [c[0] * v * ao, c[1] * v * ao, c[2] * v * ao];
}
function legColor(co: Coat, p: V3, n: V3, hind: boolean, s: number): RGB {
  const [x, y, z] = p;
  const nz = fbm(x * 12, y * 12, z * 12 + 5);
  let c = mixc(co.body, co.leg, sstep(hind ? -0.42 : -0.5, hind ? -0.62 : -0.66, y + 0.03 * nz));
  // inner leg paler
  const inner = clamp(-n[0] * s, 0, 1);
  c = mixc(c, co.pale, inner * 0.35 * sstep(-0.45, -0.75, y));
  // white socks above the hooves
  c = mixc(c, co.white, sstep(-0.985, -1.03, y + 0.012 * nz));
  c = mixc(c, co.pale, sstep(-0.94, -0.99, y + 0.02 * nz) * 0.5);
  const v = 1 + 0.08 * nz + 0.05 * vnoise(x * 80, y * 80, z * 80);
  const ao = 0.85 + 0.15 * sstep(-0.6, 0.4, n[1]);
  return [c[0] * v * ao, c[1] * v * ao, c[2] * v * ao];
}

// ---------------------------------------------------------------------------
// the skin mesh
// ---------------------------------------------------------------------------
const NBONES = 19; // body, neck, head, 4 legs x (shoulder, elbow, wrist, hoof)
const B_BODY = 0, B_NECK = 1, B_HEAD = 2;
const legBone = (leg: number, j: number) => 3 + leg * 4 + j;

interface Row { c: V3; T: V3; U: V3; beta: number; dirSign: number; s: number }

class Builder {
  pos: number[] = [];
  part: number[] = []; // 0 main, 1 bridge, 2 leg
  sPar: number[] = []; // main: s along axis; leg: s along leg; bridge: t
  legI: number[] = [];
  idx: number[] = [];
  add(p: V3, part: number, s: number, leg = -1): number {
    this.pos.push(p[0], p[1], p[2]); this.part.push(part); this.sPar.push(s); this.legI.push(leg);
    return this.part.length - 1;
  }
  p(i: number): V3 { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]; }
  set(i: number, p: V3): void { this.pos[i * 3] = p[0]; this.pos[i * 3 + 1] = p[1]; this.pos[i * 3 + 2] = p[2]; }
  tri(a: number, b: number, c: number): void { this.idx.push(a, b, c); }
}

/** dense samples of a curve with arc length and smoothed tangents */
function sampleCurve(pts: V3[], n: number, smoothWin: number): { P: V3[]; S: number[]; T: V3[]; at(s: number): { p: V3; t: V3 } } {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const P: V3[] = [], S: number[] = [];
  for (let i = 0; i <= n; i++) { const v = curve.getPoint(i / n); P.push([v.x, v.y, v.z]); S.push(i ? S[i - 1] + len3(sub3(P[i], P[i - 1])) : 0); }
  const T: V3[] = [];
  for (let i = 0; i <= n; i++) {
    // average direction over a window of arc length
    let a = i, b = i;
    while (a > 0 && S[i] - S[a] < smoothWin) a--;
    while (b < n && S[b] - S[i] < smoothWin) b++;
    T.push(norm3(sub3(P[b], P[a])));
  }
  const at = (s: number) => {
    s = clamp(s, 0, S[n]);
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    const u = (s - S[lo]) / Math.max(1e-9, S[hi] - S[lo]);
    return { p: lerp3(P[lo], P[hi], u), t: norm3(lerp3(T[lo], T[hi], u)) };
  };
  return { P, S, T, at };
}

interface SkinData {
  geo: THREE.BufferGeometry; // positions, normals, skinIndex, skinWeight, index (no colour)
  colors: Float32Array[]; // one per coat
  furDir: Float32Array;
  /** per-vertex info for fur placement */
  part: Int8Array; legOf: Int8Array; sParam: Float32Array;
  sNeck: number; sHead: number;
}

function buildSkin(bodyF: SDF, fullF: SDF, legF: SDF[], legs: LegDef[]): SkinData {
  const b = new Builder();
  // --- main tube: rump to muzzle
  const axisPts: V3[] = [
    [0, -0.13, 0.8], [0, -0.16, 0.6], [0, -0.2, 0.32], [0, -0.21, 0.02], [0, -0.2, -0.24], [0, -0.13, -0.46],
    [0, -0.01, -0.6], [0, 0.13, -0.71], [0, 0.26, -0.8], [0, 0.36, -0.875],
    hp(0, 0.012, 0.06), hp(0, 0.0, 0.16), hp(0, -0.004, 0.26), hp(0, -0.008, 0.34), hp(0, -0.012, 0.405),
  ];
  const ax = sampleCurve(axisPts, 600, 0.07);
  const total = ax.S[ax.S.length - 1];
  const closestS = (q: V3) => { let bi = 0, bd = 1e9; for (let i = 0; i < ax.P.length; i++) { const d = len3(sub3(ax.P[i], q)); if (d < bd) { bd = d; bi = i; } } return ax.S[bi]; };
  const sNeck = closestS(NB), sHead = closestS(H);
  const R = 46;
  const rows: Row[] = [];
  const spacing = (s: number) => (s < sNeck - 0.1 ? 0.038 : s < sHead - 0.05 ? 0.031 : 0.0165);
  const c0 = ax.at(0), c1 = ax.at(total);
  const NC = 5;
  for (let k = 0; k < NC; k++) rows.push({ c: c0.p, T: c0.t, U: [0, 0, 0], beta: (Math.PI / 2) * (1 - (k + 1) / (NC + 1)), dirSign: -1, s: 0 });
  for (let s = 0.0; s <= total + 1e-6;) {
    const a = ax.at(s);
    rows.push({ c: a.p, T: a.t, U: [0, 0, 0], beta: 0, dirSign: 1, s });
    if (s >= total) break;
    s = Math.min(total, s + spacing(s));
  }
  for (let k = 0; k < NC; k++) rows.push({ c: c1.p, T: c1.t, U: [0, 0, 0], beta: (Math.PI / 2) * ((k + 1) / (NC + 1)), dirSign: 1, s: total });
  for (const r of rows) r.U = norm3(cross3(HX, r.T));
  const ringIdx: number[][] = [];
  const NR = rows.length;
  for (let r = 0; r < NR; r++) {
    const row = rows[r], ring: number[] = [];
    const cb = Math.cos(row.beta), sb = Math.sin(row.beta);
    for (let j = 0; j < R; j++) {
      const th = (j / R) * Math.PI * 2;
      const rd = add3(mul3(HX, Math.cos(th)), mul3(row.U, Math.sin(th)));
      const dir = norm3(add3(mul3(rd, cb), mul3(row.T, sb * row.dirSign)));
      const t = cast(bodyF, row.c, dir, 0.9);
      ring.push(b.add(add3(row.c, mul3(dir, t)), 0, row.s));
    }
    ringIdx.push(ring);
  }
  const tipBack = b.add(add3(c0.p, mul3(c0.t, -cast(bodyF, c0.p, mul3(c0.t, -1)))), 0, 0);
  const tipFront = b.add(add3(c1.p, mul3(c1.t, cast(bodyF, c1.p, c1.t))), 0, total);

  // --- leg holes in the main tube
  const cellRemoved: Int8Array = new Int8Array(NR * R).fill(-1);
  const cell = (r: number, j: number) => r * R + (((j % R) + R) % R);
  for (let li = 0; li < 4; li++) {
    const cov = new Uint8Array(NR * R);
    for (let r = NC; r < NR - NC; r++) for (let j = 0; j < R; j++) {
      const p = b.p(ringIdx[r][j]);
      if (p[0] * legs[li].s < 0) continue;
      if (legF[li](p[0], p[1], p[2]) < 0.045) cov[r * R + j] = 1;
    }
    for (let r = 0; r < NR - 1; r++) for (let j = 0; j < R; j++) {
      if (cov[r * R + j] || cov[r * R + (j + 1) % R] || cov[(r + 1) * R + j] || cov[(r + 1) * R + (j + 1) % R]) cellRemoved[cell(r, j)] = li;
    }
    // close: remove cells with 3+ removed neighbours, break diagonal pinches
    for (let it = 0; it < 6; it++) {
      let changed = false;
      for (let r = 1; r < NR - 2; r++) for (let j = 0; j < R; j++) {
        if (cellRemoved[cell(r, j)] === li) continue;
        const nb = [cell(r - 1, j), cell(r + 1, j), cell(r, j - 1), cell(r, j + 1)].filter((c) => cellRemoved[c] === li).length;
        if (nb >= 3 || (nb === 2 && cellRemoved[cell(r - 1, j)] === li && cellRemoved[cell(r + 1, j)] === li) || (nb === 2 && cellRemoved[cell(r, j - 1)] === li && cellRemoved[cell(r, j + 1)] === li)) {
          cellRemoved[cell(r, j)] = li; changed = true;
        }
      }
      for (let r = 0; r < NR - 2; r++) for (let j = 0; j < R; j++) {
        const a = cellRemoved[cell(r, j)] === li, bb = cellRemoved[cell(r, j + 1)] === li, c = cellRemoved[cell(r + 1, j)] === li, d = cellRemoved[cell(r + 1, j + 1)] === li;
        if ((a && d && !bb && !c) || (bb && c && !a && !d)) { cellRemoved[cell(r, a ? j + 1 : j)] = li; changed = true; }
      }
      if (!changed) break;
    }
  }
  // fill kept islands enclosed by a hole
  {
    const seen = new Uint8Array(NR * R);
    const stack = [cell(2, 0)];
    seen[stack[0]] = 1;
    while (stack.length) {
      const c = stack.pop()!; const r = Math.floor(c / R), j = c % R;
      const nbs = [r > 0 ? cell(r - 1, j) : -1, r < NR - 2 ? cell(r + 1, j) : -1, cell(r, j - 1), cell(r, j + 1)];
      for (const nb of nbs) if (nb >= 0 && !seen[nb] && cellRemoved[nb] < 0) { seen[nb] = 1; stack.push(nb); }
    }
    for (let r = 0; r < NR - 1; r++) for (let j = 0; j < R; j++) {
      const c = cell(r, j);
      if (cellRemoved[c] < 0 && !seen[c]) {
        // assign to the nearest hole's leg
        let best = -1;
        for (const nb of [cell(r - 1, j), cell(r + 1, j), cell(r, j - 1), cell(r, j + 1)]) if (nb >= 0 && nb < NR * R && cellRemoved[nb] >= 0) best = cellRemoved[nb];
        cellRemoved[c] = best >= 0 ? best : 0;
      }
    }
  }
  // main tube triangles
  for (let r = 0; r < NR - 1; r++) for (let j = 0; j < R; j++) {
    if (cellRemoved[cell(r, j)] >= 0) continue;
    const a = ringIdx[r][j], bb = ringIdx[r][(j + 1) % R], c = ringIdx[r + 1][(j + 1) % R], d = ringIdx[r + 1][j];
    b.tri(a, bb, c); b.tri(a, c, d);
  }
  for (let j = 0; j < R; j++) {
    b.tri(tipBack, ringIdx[0][j], ringIdx[0][(j + 1) % R]);
    b.tri(tipFront, ringIdx[NR - 1][j], ringIdx[NR - 1][(j + 1) % R]);
  }

  // --- legs
  for (let li = 0; li < 4; li++) {
    const L = legs[li];
    // hole boundary loop
    const next = new Map<number, number>();
    for (let r = 0; r < NR - 1; r++) for (let j = 0; j < R; j++) {
      if (cellRemoved[cell(r, j)] !== li) continue;
      const corners = [ringIdx[r][j], ringIdx[r][(j + 1) % R], ringIdx[r + 1][(j + 1) % R], ringIdx[r + 1][j]];
      const nbCells = [r > 0 ? cell(r - 1, j) : -2, cell(r, j + 1), r < NR - 2 ? cell(r + 1, j) : -2, cell(r, j - 1)];
      for (let e = 0; e < 4; e++) {
        const nc = nbCells[e];
        if (nc === -2 || cellRemoved[nc] !== li) next.set(corners[e], corners[(e + 1) % 4]);
      }
    }
    let loop: number[] = [];
    {
      const used = new Set<number>();
      for (const st of next.keys()) {
        if (used.has(st)) continue;
        const lp: number[] = [];
        let v = st, guard = 0;
        while (!used.has(v) && guard++ < 10000) { used.add(v); lp.push(v); const nx = next.get(v); if (nx === undefined) break; v = nx; }
        if (lp.length > loop.length) loop = lp;
      }
    }
    const NL = clamp(loop.length, 12, 64);
    // leg tube
    const lpts: V3[] = [L.start, ...(L.hind ? [L.joints[2], L.joints[3]] : [L.joints[1], L.joints[2]]), L.coronet];
    const lax = sampleCurve(lpts, 300, 0.035);
    const ltot = lax.S[lax.S.length - 1];
    const lrings: number[][] = [];
    const sv: number[] = [];
    for (let s = 0; ; s = Math.min(ltot, s + 0.019)) { sv.push(s); if (s >= ltot) break; }
    const legRadial = 20;
    for (let si = 0; si < sv.length; si++) {
      const s = sv[si];
      const a = lax.at(s);
      const e1 = norm3(sub3(HX, mul3(a.t, dot3(HX, a.t))));
      const e2 = norm3(cross3(a.t, e1));
      const ring: number[] = [];
      const n = si < 3 ? NL : legRadial;
      for (let j = 0; j < n; j++) {
        const th = (j / n) * Math.PI * 2;
        const dir = norm3(add3(mul3(e1, Math.cos(th)), mul3(e2, Math.sin(th))));
        const t = cast(fullF, a.p, dir, 0.3);
        ring.push(b.add(add3(a.p, mul3(dir, t)), 2, s, li));
      }
      lrings.push(ring);
    }
    const quadRings = (A: number[], B: number[]) => {
      if (A.length === B.length) {
        for (let j = 0; j < A.length; j++) { const a = A[j], bb = A[(j + 1) % A.length], c = B[(j + 1) % B.length], d = B[j]; b.tri(a, bb, c); b.tri(a, c, d); }
        return;
      }
      // zipper by parameter (both rings start at the same angle and run the same way)
      let i = 0, j = 0;
      const nA = A.length, nB = B.length;
      while (i < nA || j < nB) {
        if (j >= nB || (i < nA && (i + 1) / nA < (j + 1) / nB)) { b.tri(A[i], A[(i + 1) % nA], B[j % nB]); i++; }
        else { b.tri(A[i % nA], B[(j + 1) % nB], B[j]); j++; }
      }
    };
    for (let r = 0; r < lrings.length - 1; r++) quadRings(lrings[r], lrings[r + 1]);
    const endC = lax.at(ltot);
    const capV = b.add(add3(endC.p, mul3(endC.t, 0.004)), 2, ltot, li);
    const last = lrings[lrings.length - 1];
    for (let j = 0; j < last.length; j++) b.tri(capV, last[j], last[(j + 1) % last.length]);

    // bridge: hole boundary vertex j to first leg ring vertex j
    const S0 = lrings[0], cS = lax.at(0).p, t0 = lax.at(0).t;
    let hc: V3 = [0, 0, 0];
    for (const v of loop) hc = add3(hc, b.p(v));
    hc = mul3(hc, 1 / Math.max(1, loop.length));
    const aAx = norm3(sub3(hc, cS));
    const e1 = norm3(sub3(HX, mul3(aAx, dot3(HX, aAx))));
    const e2 = cross3(aAx, e1);
    const ang = (p: V3) => { const d = sub3(p, cS); return Math.atan2(dot3(d, e2), dot3(d, e1)); };
    const wrap = (a: number) => { while (a <= -Math.PI) a += 2 * Math.PI; while (a > Math.PI) a -= 2 * Math.PI; return a; };
    const dirOf = (ids: number[]) => { let sum = 0; for (let i = 0; i < ids.length; i++) sum += wrap(ang(b.p(ids[(i + 1) % ids.length])) - ang(b.p(ids[i]))); return sum; };
    if (dirOf(loop) * dirOf(S0) < 0) loop.reverse();
    // resample the boundary to NL points when the counts differ (only if clamped)
    let Bl = loop;
    if (loop.length !== NL) {
      Bl = [];
      for (let j = 0; j < NL; j++) Bl.push(loop[Math.floor((j * loop.length) / NL)]);
    }
    // best cyclic offset
    let bestO = 0, bestE = 1e9;
    for (let o = 0; o < NL; o++) {
      let e = 0;
      for (let j = 0; j < NL; j += 2) e += Math.abs(wrap(ang(b.p(Bl[(j + o) % NL])) - ang(b.p(S0[j]))));
      if (e < bestE) { bestE = e; bestO = o; }
    }
    const Bo = Bl.map((_, j) => Bl[(j + bestO) % NL]);
    const K = L.hind ? 4 : 4;
    const chain: number[][] = [Bo];
    for (let k = 1; k < K; k++) {
      const t = k / K, ring: number[] = [];
      for (let j = 0; j < NL; j++) {
        const Sp = b.p(S0[j]), Bp = b.p(Bo[j]);
        const dist = len3(sub3(Sp, Bp));
        const nB = grad(fullF, Bp[0], Bp[1], Bp[2]);
        let m0 = sub3(Sp, Bp); m0 = norm3(sub3(m0, mul3(nB, dot3(m0, nB))));
        const h00 = 2 * t * t * t - 3 * t * t + 1, h10 = t * t * t - 2 * t * t + t, h01 = -2 * t * t * t + 3 * t * t, h11 = t * t * t - t * t;
        const g: V3 = add3(add3(mul3(Bp, h00), mul3(m0, h10 * dist)), add3(mul3(Sp, h01), mul3(t0, h11 * dist)));
        ring.push(b.add(project(fullF, g, 14), 1, t, li));
      }
      chain.push(ring);
    }
    chain.push(S0);
    for (let r = 0; r < chain.length - 1; r++) quadRings(chain[r], chain[r + 1]);
  }

  // --- relax the bridge seams, then fix winding and normals from the field
  const nv = b.part.length;
  const adj: Set<number>[] = Array.from({ length: nv }, () => new Set<number>());
  for (let t = 0; t < b.idx.length; t += 3) {
    const [x, y, z] = [b.idx[t], b.idx[t + 1], b.idx[t + 2]];
    adj[x].add(y); adj[x].add(z); adj[y].add(x); adj[y].add(z); adj[z].add(x); adj[z].add(y);
  }
  const relax = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) if (b.part[i] === 1) { relax[i] = 1; for (const n of adj[i]) if (b.part[n] === 0) relax[n] = 2; }
  for (let it = 0; it < 5; it++) {
    const np: V3[] = [];
    for (let i = 0; i < nv; i++) {
      if (!relax[i]) { np.push([0, 0, 0]); continue; }
      let s: V3 = [0, 0, 0]; let n = 0;
      for (const k of adj[i]) { s = add3(s, b.p(k)); n++; }
      const p = b.p(i);
      np.push(n ? lerp3(p, mul3(s, 1 / n), relax[i] === 1 ? 0.5 : 0.25) : p);
    }
    for (let i = 0; i < nv; i++) if (relax[i]) b.set(i, project(fullF, np[i], 8));
  }
  const pos = new Float32Array(b.pos);
  const nor = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) { const g = grad(fullF, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); nor[i * 3] = g[0]; nor[i * 3 + 1] = g[1]; nor[i * 3 + 2] = g[2]; }
  const idx = b.idx;
  for (let t = 0; t < idx.length; t += 3) {
    const A = b.p(idx[t]), Bp = b.p(idx[t + 1]), C = b.p(idx[t + 2]);
    const fn = cross3(sub3(Bp, A), sub3(C, A));
    const n: V3 = [nor[idx[t] * 3] + nor[idx[t + 1] * 3] + nor[idx[t + 2] * 3], nor[idx[t] * 3 + 1] + nor[idx[t + 1] * 3 + 1] + nor[idx[t + 2] * 3 + 1], nor[idx[t] * 3 + 2] + nor[idx[t + 1] * 3 + 2] + nor[idx[t + 2] * 3 + 2]];
    if (dot3(fn, n) < 0) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
  }

  // --- skin weights
  const sIdx = new Uint16Array(nv * 4), sW = new Float32Array(nv * 4);
  const w = new Float32Array(NBONES);
  const segDist = (p: V3, a: V3, c: V3) => { const ab = sub3(c, a); const u = clamp(dot3(sub3(p, a), ab) / dot3(ab, ab), 0, 1); return { d: len3(sub3(p, add3(a, mul3(ab, u)))), u }; };
  for (let i = 0; i < nv; i++) {
    w.fill(0);
    const p = b.p(i), part = b.part[i], s = b.sPar[i];
    if (part === 0 || part === 1) {
      // body / neck / head along the main axis
      const sp = part === 0 ? s : 0;
      const wh = sstep(sHead - 0.075, sHead + 0.02, sp);
      let wn = sstep(sNeck - 0.08, sNeck + 0.17, sp) * sstep(-0.42, -0.12, p[1]);
      wn = Math.max(wn, wh);
      w[B_HEAD] = wh; w[B_NECK] = wn - wh; w[B_BODY] = 1 - wn;
      // legs pull the skin around the elbow / thigh
      for (let li = 0; li < 4; li++) {
        const L = legs[li];
        if (p[0] * L.s < 0.015) continue;
        let wl = 0, w1 = 0;
        if (!L.hind) {
          wl = 0.55 * sstep(0.2, 0.06, len3(sub3(p, L.joints[0]))) * sstep(L.joints[0][1] + 0.16, L.joints[0][1] - 0.02, p[1]);
        } else {
          const sd = segDist(p, L.joints[0], L.joints[1]);
          wl = 0.9 * sstep(0.24, 0.08, sd.d) * sstep(0.15, 0.8, sd.u);
          const sd2 = segDist(p, L.joints[1], L.joints[2]);
          w1 = sstep(0.0, 0.25, sd2.u) * sstep(0.12, 0.05, sd2.d);
        }
        if (part === 1 && b.legI[i] === li) wl = Math.max(wl, sstep(0, 1, s));
        if (wl <= 0) continue;
        for (let k = 0; k < 3; k++) w[k] *= 1 - wl;
        w[legBone(li, 0)] += wl * (1 - w1);
        w[legBone(li, 1)] += wl * w1;
      }
    } else {
      const li = b.legI[i], L = legs[li];
      // leg tube: by height along the chain
      const chain = L.hind ? [L.joints[1], L.joints[2], L.joints[3], L.coronet] : [L.joints[0], L.joints[1], L.joints[2], L.joints[3]];
      const bones = L.hind ? [1, 2, 3, 3] : [0, 1, 2, 3];
      let best = 1e9, seg = 0, u = 0;
      for (let k = 0; k < 3; k++) { const sd = segDist(p, chain[k], chain[k + 1]); if (sd.d < best) { best = sd.d; seg = k; u = sd.u; } }
      const segLen = len3(sub3(chain[seg + 1], chain[seg]));
      const bw = L.hind ? 0.03 : 0.025;
      const toNext = sstep(-bw, bw, (u - 1) * segLen);
      const fromPrev = sstep(bw, -bw, u * segLen);
      const bThis = bones[seg], bNext = bones[Math.min(3, seg + 1)], bPrev = bones[Math.max(0, seg - 1)];
      let wt = 1;
      if (seg > 0) { w[legBone(li, bPrev)] += fromPrev; wt -= fromPrev; }
      if (seg < 2 || (!L.hind && seg === 2)) { w[legBone(li, bNext)] += toNext; wt -= toNext; }
      w[legBone(li, bThis)] += wt;
      if (L.hind) { // top of the gaskin still feels the femur
        const sd = segDist(p, L.joints[1], L.joints[2]);
        if (seg === 0) { const f = 0.5 * sstep(0.08, 0.0, sd.u * len3(sub3(L.joints[2], L.joints[1]))); w[legBone(li, 1)] -= f * w[legBone(li, 1)]; w[legBone(li, 0)] += f; }
      }
    }
    // top four
    const order = Array.from(w.keys()).sort((a, c) => w[c] - w[a]).slice(0, 4);
    let tot = 0; for (const k of order) tot += Math.max(0, w[k]);
    for (let k = 0; k < 4; k++) { sIdx[i * 4 + k] = order[k]; sW[i * 4 + k] = tot > 0 ? Math.max(0, w[order[k]]) / tot : k === 0 ? 1 : 0; }
  }

  // --- coat colours and fur flow
  const colors = COATS.map(() => new Float32Array(nv * 3));
  const furDir = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const p = b.p(i), n: V3 = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]];
    const part = b.part[i];
    for (let c = 0; c < COATS.length; c++) {
      let col: RGB;
      if (part === 2) col = legColor(COATS[c], p, n, legs[b.legI[i]].hind, legs[b.legI[i]].s);
      else {
        col = coatColor(COATS[c], p, n, part === 0 ? b.sPar[i] : 0, sNeck, sHead);
        if (part === 1) col = mixc(col, legColor(COATS[c], p, n, legs[b.legI[i]].hind, legs[b.legI[i]].s), b.sPar[i] * 0.6);
      }
      colors[c][i * 3] = col[0]; colors[c][i * 3 + 1] = col[1]; colors[c][i * 3 + 2] = col[2];
    }
    // hair flows back along the body, down the neck and legs, forward-to-back on the head
    let fd: V3;
    if (part === 2 || part === 1) fd = [0, -1, 0.15];
    else {
      const sp = b.sPar[i];
      if (sp > sHead - 0.02) fd = mul3(HF, -1);
      else if (sp > sNeck - 0.05) fd = add3(mul3(NECK_DIR, -0.6), [0, -0.8, 0]);
      else fd = [0, -0.45, 1];
    }
    const t = norm3(sub3(fd, mul3(n, dot3(fd, n))));
    furDir[i * 3] = t[0]; furDir[i * 3 + 1] = t[1]; furDir[i * 3 + 2] = t[2];
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sW, 4));
  geo.setAttribute('furDir', new THREE.BufferAttribute(furDir, 3));
  geo.setIndex(idx);
  return {
    geo, colors, furDir, part: Int8Array.from(b.part), legOf: Int8Array.from(b.legI), sParam: Float32Array.from(b.sPar), sNeck, sHead,
  };
}

// ---------------------------------------------------------------------------
// generic lofted tube along a curve (for antlers, tail, jaw, ears)
// ---------------------------------------------------------------------------
interface LoftOpts {
  pts: V3[]; segs: number; radial: number;
  radius: (t: number) => number;
  /** section half-width multiplier along `flatAxis` (1 = round) */
  flat?: (t: number) => number; flatAxis?: V3;
  bump?: (t: number, a: number) => number;
  color: (t: number, a: number, p: V3) => RGB;
  capStart?: boolean; capEnd?: boolean;
}
interface Geo { pos: number[]; nor: number[]; col: number[]; idx: number[] }
const newGeo = (): Geo => ({ pos: [], nor: [], col: [], idx: [] });
function loftInto(g: Geo, o: LoftOpts): void {
  const curve = new THREE.CatmullRomCurve3(o.pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const N = o.segs, Rr = o.radial;
  const base = g.pos.length / 3;
  // parallel-transport frames
  const P: V3[] = [], T: V3[] = [];
  for (let i = 0; i <= N; i++) { const v = curve.getPointAt(i / N); P.push([v.x, v.y, v.z]); const tt = curve.getTangentAt(i / N); T.push([tt.x, tt.y, tt.z]); }
  let nrm: V3 = o.flatAxis ? norm3(cross3(o.flatAxis, T[0])) : norm3(cross3(Math.abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], T[0]));
  if (len3(nrm) < 0.1) nrm = norm3(cross3([0, 0, 1], T[0]));
  const rows: number[][] = [];
  for (let i = 0; i <= N; i++) {
    if (i > 0) { nrm = norm3(sub3(nrm, mul3(T[i], dot3(nrm, T[i])))); }
    let bin = cross3(T[i], nrm);
    let nn = nrm;
    if (o.flatAxis) { // keep the flat direction pointing along flatAxis
      const fa = norm3(sub3(o.flatAxis, mul3(T[i], dot3(o.flatAxis, T[i]))));
      nn = cross3(fa, T[i]); bin = fa;
      nn = norm3(nn);
    }
    const t = i / N, r = o.radius(t), fl = o.flat ? o.flat(t) : 1;
    const row: number[] = [];
    for (let j = 0; j < Rr; j++) {
      const a = (j / Rr) * Math.PI * 2;
      const bump = o.bump ? o.bump(t, a) : 1;
      const cx = Math.cos(a) * r * bump, cy = Math.sin(a) * r * fl * bump;
      const p = add3(P[i], add3(mul3(nn, cx), mul3(bin, cy)));
      // normal of the ellipse
      const en = norm3(add3(mul3(nn, Math.cos(a) * fl), mul3(bin, Math.sin(a))));
      g.pos.push(...p); g.nor.push(...en);
      const c = o.color(t, a, p); g.col.push(...c);
      row.push(g.pos.length / 3 - 1);
    }
    rows.push(row);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < Rr; j++) {
    const a = rows[i][j], b2 = rows[i][(j + 1) % Rr], c = rows[i + 1][(j + 1) % Rr], d = rows[i + 1][j];
    g.idx.push(a, d, c, a, c, b2);
  }
  const cap = (row: number[], p: V3, n: V3, c: RGB, flip: boolean) => {
    g.pos.push(...p); g.nor.push(...n); g.col.push(...c);
    const ci = g.pos.length / 3 - 1;
    for (let j = 0; j < Rr; j++) flip ? g.idx.push(ci, row[(j + 1) % Rr], row[j]) : g.idx.push(ci, row[j], row[(j + 1) % Rr]);
  };
  if (o.capStart) cap(rows[0], P[0], mul3(T[0], -1), o.color(0, 0, P[0]), true);
  if (o.capEnd) cap(rows[N], add3(P[N], mul3(T[N], o.radius(1) * 0.6)), T[N], o.color(1, 0, P[N]), false);
  void base;
}
function geoToBuffer(g: Geo, computeNormals = false): THREE.BufferGeometry {
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
  bg.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
  bg.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
  bg.setIndex(g.idx);
  if (computeNormals) bg.computeVertexNormals();
  return bg;
}

/** a ray-cast tube around an axis against an SDF (for jaw, hooves...) */
function sdfTube(f: SDF, axis: V3[], rowsN: number, radial: number, color: (p: V3, n: V3) => RGB, capEnds = true, latHint: V3 = HX): THREE.BufferGeometry {
  const ax = sampleCurve(axis, 120, 0.02);
  const tot = ax.S[ax.S.length - 1];
  const g = newGeo();
  const rows: number[][] = [];
  const NC = capEnds ? 3 : 0;
  const rowDefs: { c: V3; T: V3; beta: number; sg: number }[] = [];
  const a0 = ax.at(0), a1 = ax.at(tot);
  for (let k = 0; k < NC; k++) rowDefs.push({ c: a0.p, T: a0.t, beta: (Math.PI / 2) * (1 - (k + 1) / (NC + 1)), sg: -1 });
  for (let i = 0; i <= rowsN; i++) { const a = ax.at((tot * i) / rowsN); rowDefs.push({ c: a.p, T: a.t, beta: 0, sg: 1 }); }
  for (let k = 0; k < NC; k++) rowDefs.push({ c: a1.p, T: a1.t, beta: (Math.PI / 2) * ((k + 1) / (NC + 1)), sg: 1 });
  for (const rd of rowDefs) {
    const e1 = norm3(sub3(latHint, mul3(rd.T, dot3(latHint, rd.T))));
    const e2 = norm3(cross3(rd.T, e1));
    const row: number[] = [];
    for (let j = 0; j < radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      const dr = add3(mul3(e1, Math.cos(th)), mul3(e2, Math.sin(th)));
      const dir = norm3(add3(mul3(dr, Math.cos(rd.beta)), mul3(rd.T, Math.sin(rd.beta) * rd.sg)));
      const t = cast(f, rd.c, dir, 0.3);
      const p = add3(rd.c, mul3(dir, t));
      const n = grad(f, p[0], p[1], p[2]);
      g.pos.push(...p); g.nor.push(...n); g.col.push(...color(p, n));
      row.push(g.pos.length / 3 - 1);
    }
    rows.push(row);
  }
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < radial; j++) {
    const a = rows[i][j], b2 = rows[i][(j + 1) % radial], c = rows[i + 1][(j + 1) % radial], d = rows[i + 1][j];
    g.idx.push(a, b2, c, a, c, d);
  }
  if (capEnds) {
    for (const [row, c, d] of [[rows[0], a0.p, mul3(a0.t, -1)], [rows[rows.length - 1], a1.p, a1.t]] as [number[], V3, V3][]) {
      const t = cast(f, c, d, 0.3), p = add3(c, mul3(d, t)), n = grad(f, p[0], p[1], p[2]);
      g.pos.push(...p); g.nor.push(...n); g.col.push(...color(p, n));
      const ci = g.pos.length / 3 - 1;
      for (let j = 0; j < radial; j++) g.idx.push(ci, row[j], row[(j + 1) % radial]);
    }
  }
  // fix winding from normals
  for (let t = 0; t < g.idx.length; t += 3) {
    const ia = g.idx[t], ib = g.idx[t + 1], ic = g.idx[t + 2];
    const A: V3 = [g.pos[ia * 3], g.pos[ia * 3 + 1], g.pos[ia * 3 + 2]], B: V3 = [g.pos[ib * 3], g.pos[ib * 3 + 1], g.pos[ib * 3 + 2]], C: V3 = [g.pos[ic * 3], g.pos[ic * 3 + 1], g.pos[ic * 3 + 2]];
    const fn = cross3(sub3(B, A), sub3(C, A));
    const n: V3 = [g.nor[ia * 3] + g.nor[ib * 3] + g.nor[ic * 3], g.nor[ia * 3 + 1] + g.nor[ib * 3 + 1] + g.nor[ic * 3 + 1], g.nor[ia * 3 + 2] + g.nor[ib * 3 + 2] + g.nor[ic * 3 + 2]];
    if (dot3(fn, n) < 0) { g.idx[t + 1] = ic; g.idx[t + 2] = ib; }
  }
  return geoToBuffer(g);
}

// ---------------------------------------------------------------------------
// textures (DataTextures: no canvas needed)
// ---------------------------------------------------------------------------
function hairTexture(): THREE.DataTexture {
  const W = 64, Hh = 128, d = new Uint8Array(W * Hh * 4);
  const r = rng(99);
  const alpha = new Float32Array(W * Hh);
  for (let s = 0; s < 95; s++) {
    const x0 = r() * W, len = 0.5 + 0.5 * r(), curl = (r() - 0.5) * 6, wdt = 0.9 + r() * 0.9;
    for (let y = 0; y < Hh; y++) {
      const v = y / Hh; // 0 root, 1 tip
      if (v > len) break;
      const x = x0 + curl * v * v;
      const fade = 1 - Math.pow(v / len, 3);
      for (let dx = -2; dx <= 2; dx++) {
        const xi = Math.floor(x + dx), xx = ((xi % W) + W) % W;
        const f = Math.max(0, 1 - Math.abs(x - (xi + 0.5)) / wdt);
        alpha[y * W + xx] = Math.max(alpha[y * W + xx], f * fade);
      }
    }
  }
  for (let i = 0; i < W * Hh; i++) {
    const y = Math.floor(i / W) / Hh;
    const v = 200 + 55 * (y);
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.min(255, v);
    d[i * 4 + 3] = Math.round(clamp(alpha[i] * 1.3, 0, 1) * 255);
  }
  const t = new THREE.DataTexture(d, W, Hh, THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
function irisTexture(): THREE.DataTexture {
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1;
    const r = Math.sqrt(u * u + v * v), a = Math.atan2(v, u);
    let c: RGB = [0.92, 0.88, 0.8]; // sclera (hardly seen)
    if (r < 0.92) {
      const streak = 0.85 + 0.15 * Math.sin(a * 23 + Math.sin(a * 7) * 2);
      const k = sstep(0.92, 0.5, r);
      c = mixc([0.012, 0.008, 0.005], mixc([0.035, 0.02, 0.01], [0.09, 0.05, 0.02], k * 0.7), streak);
      if (r > 0.82) c = mixc(c, [0.02, 0.015, 0.01], (r - 0.82) / 0.1);
    }
    // horizontal oval pupil
    const pr = Math.sqrt((u / 0.5) ** 2 + (v / 0.2) ** 2);
    if (pr < 1) c = mixc([0.004, 0.004, 0.006], c, sstep(0.8, 1, pr));
    const o = (y * N + x) * 4;
    d[o] = Math.round(Math.pow(c[0], 1 / 2.2) * 255); d[o + 1] = Math.round(Math.pow(c[1], 1 / 2.2) * 255); d[o + 2] = Math.round(Math.pow(c[2], 1 / 2.2) * 255); d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------------------
// fur shader: strand micro-normal, sheen, fur card sway
// ---------------------------------------------------------------------------
const FUR_NOISE = /* glsl */ `
float furHash(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float furNoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(furHash(i), furHash(i+vec3(1,0,0)), f.x), mix(furHash(i+vec3(0,1,0)), furHash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(furHash(i+vec3(0,0,1)), furHash(i+vec3(1,0,1)), f.x), mix(furHash(i+vec3(0,1,1)), furHash(i+vec3(1,1,1)), f.x), f.y), f.z); }
`;
export interface FurUniforms { time: THREE.IUniform<number>; wind: THREE.IUniform<number> }
function furSkinMaterial(u: FurUniforms): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.86, metalness: 0,
    sheen: 0.85, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xd9c7ae),
    emissive: new THREE.Color(0xffd890), emissiveIntensity: 0,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 furDir;\nvarying vec3 vFurP;\nvarying vec3 vFurD;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFurP = position;\nvFurD = furDir;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFurP;\nvarying vec3 vFurD;\n' + FUR_NOISE)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 fd = normalize(vFurD + 1e-5);
        float al = dot(vFurP, fd);
        vec3 q = (vFurP - fd * al) * 380.0 + fd * al * 28.0;
        float h = furNoise(q) * 0.65 + furNoise(q * 2.3 + 11.0) * 0.35;
        float fw = length(fwidth(q));
        float fade = 1.0 - smoothstep(0.25, 0.9, fw);
        vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
        float dhx = dFdx(h), dhy = dFdy(h);
        vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
        float det = dot(dpx, r1);
        vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
        normal = normalize(abs(det) * normal - grad * 0.0012 * fade);
        diffuseColor.rgb *= mix(1.0, 0.9 + 0.16 * h, fade);
        roughnessFactor = clamp(roughnessFactor + 0.1 * (h - 0.5) * fade, 0.0, 1.0);
      }`);
  };
  m.customProgramCacheKey = () => 'reindeer-fur-skin';
  void u;
  return m;
}
function furCardMaterial(u: FurUniforms, tex: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.92, metalness: 0, map: tex, alphaTest: 0.4, side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = u.time; sh.uniforms.uWind = u.wind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;\nattribute float sway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = uTime * (3.0 + uWind * 3.0) + position.x * 7.0 + position.z * 5.0 + position.y * 3.0;
        transformed += sway * vec3(0.4 * sin(ph * 1.3), -0.2 * uWind, 0.6 + 0.4 * sin(ph)) * (0.012 + 0.03 * uWind);`);
  };
  m.customProgramCacheKey = () => 'reindeer-fur-card';
  return m;
}

// ---------------------------------------------------------------------------
// fur cards (hair tufts), skinned with the body
// ---------------------------------------------------------------------------
function buildCards(skin: SkinData, legs: LegDef[]): { geo: THREE.BufferGeometry; colors: Float32Array[] } {
  const P = skin.geo.attributes.position as THREE.BufferAttribute;
  const Nn = skin.geo.attributes.normal as THREE.BufferAttribute;
  const SI = skin.geo.attributes.skinIndex as THREE.BufferAttribute;
  const SW = skin.geo.attributes.skinWeight as THREE.BufferAttribute;
  const r = rng(4242);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], sw: number[] = [], si: number[] = [], sway: number[] = [], idx: number[] = [];
  const cols: number[][] = COATS.map(() => []);
  const nv = P.count;
  const get = (i: number): { p: V3; n: V3 } => ({ p: [P.getX(i), P.getY(i), P.getZ(i)], n: [Nn.getX(i), Nn.getY(i), Nn.getZ(i)] });
  // regions: predicate on vertex, count, length, width, hang (gravity) and lift, colour bias to white
  interface Region { name: string; test: (p: V3, n: V3, i: number) => boolean; count: number; len: [number, number]; wid: number; hang: number; lift: number; white: number; segs: number; sway: number }
  const sNeck = skin.sNeck, sHead = skin.sHead;
  const neckU = (p: V3) => { const dn = sub3(p, NB); return -(dn[1] * Math.cos(REST.neck) + dn[2] * Math.sin(REST.neck)); };
  const regions: Region[] = [
    { name: 'mane', test: (p, n, i) => skin.part[i] === 0 && skin.sParam[i] > sNeck - 0.06 && skin.sParam[i] < sHead - 0.06 && neckU(p) > 0.04 && Math.abs(p[0]) < 0.12, count: 260, len: [0.08, 0.18], wid: 0.034, hang: 0.85, lift: 0.25, white: 0.9, segs: 3, sway: 1 },
    { name: 'ruff', test: (p, n, i) => skin.part[i] === 0 && p[2] < -0.5 && p[2] > -0.72 && p[1] < -0.05 && p[1] > -0.45 && Math.abs(p[0]) < 0.15 && n[2] < -0.2, count: 120, len: [0.06, 0.13], wid: 0.034, hang: 0.7, lift: 0.3, white: 0.95, segs: 3, sway: 1 },
    // { name: 'crest', test: (p, n, i) => skin.part[i] === 0 && skin.sParam[i] > sNeck - 0.02 && skin.sParam[i] < sHead - 0.04 && neckU(p) < -0.05 && Math.abs(p[0]) < 0.05, count: 45, len: [0.03, 0.05], wid: 0.035, hang: 0.1, lift: 0.45, white: 0, segs: 2, sway: 0.5 },
    { name: 'belly', test: (p, n, i) => skin.part[i] === 0 && n[1] < -0.75 && p[2] > -0.35 && p[2] < 0.35 && p[1] < -0.45, count: 90, len: [0.035, 0.07], wid: 0.034, hang: 0.9, lift: 0.1, white: 0.3, segs: 2, sway: 0.7 },
    { name: 'cheek', test: (p, n, i) => { if (skin.part[i] !== 0 || skin.sParam[i] < sHead - 0.02) return false; const h = toHead(p); return h[1] < -0.05 && h[2] > 0.03 && h[2] < 0.2; }, count: 30, len: [0.03, 0.05], wid: 0.03, hang: 0.8, lift: 0.2, white: 0.6, segs: 2, sway: 0.6 },
    { name: 'fetlock', test: (p, n, i) => skin.part[i] === 2 && p[1] < -0.95 && p[1] > -1.04, count: 90, len: [0.03, 0.05], wid: 0.03, hang: 0.9, lift: 0.35, white: 0.75, segs: 2, sway: 0.4 },
    { name: 'rump', test: (p, n, i) => skin.part[i] === 0 && p[2] > 0.72 && p[1] < 0.0 && p[1] > -0.3 && Math.abs(p[0]) < 0.14, count: 30, len: [0.025, 0.045], wid: 0.035, hang: 0.5, lift: 0.4, white: 0.9, segs: 2, sway: 0.4 },
  ];
  void legs;
  for (const rg of regions) {
    const cand: number[] = [];
    for (let i = 0; i < nv; i++) { const v = get(i); if (rg.test(v.p, v.n, i)) cand.push(i); }
    if (!cand.length) continue;
    for (let c = 0; c < rg.count; c++) {
      const vi = cand[Math.floor(r() * cand.length)];
      // jitter to a neighbour-ish position along the surface
      const v = get(vi);
      const fd: V3 = [skin.furDir[vi * 3], skin.furDir[vi * 3 + 1], skin.furDir[vi * 3 + 2]];
      const side0 = norm3(cross3(v.n, fd));
      const p0 = add3(v.p, add3(mul3(side0, (r() - 0.5) * 0.02), mul3(fd, (r() - 0.5) * 0.02)));
      const len = lerp(rg.len[0], rg.len[1], r());
      const wid = rg.wid * (0.7 + 0.6 * r());
      // card direction: along the fur, lifted off the skin, pulled down by gravity
      let dir = norm3(add3(add3(mul3(fd, 1 - rg.hang), mul3([0, -1, 0], rg.hang)), mul3(v.n, rg.lift + 0.15 * r())));
      if (len3(dir) < 0.1) dir = fd;
      const twist = (r() - 0.5) * 1.6;
      let side = norm3(cross3(dir, v.n));
      side = norm3(add3(mul3(side, Math.cos(twist)), mul3(v.n, Math.sin(twist))));
      const segs = rg.segs, base = pos.length / 3, uOff = r(), tint = 0.82 + 0.3 * r();
      const root = sub3(p0, mul3(v.n, 0.012));
      for (let k = 0; k <= segs; k++) {
        const t = k / segs;
        const droop = rg.hang * 0.25 * t * t * len;
        const c = add3(add3(root, mul3(dir, t * len)), [0, -droop, 0]);
        const w = wid * (1 - 0.35 * t);
        for (const sd of [-0.5, 0.5]) {
          const q = add3(c, mul3(side, sd * w));
          pos.push(...q);
          const nn = norm3(add3(v.n, mul3(dir, 0.3)));
          nor.push(...nn);
          uv.push(uOff + (sd + 0.5) * (wid / 0.06), t);
          sway.push(rg.sway * t * t);
          for (let q2 = 0; q2 < 4; q2++) { si.push(SI.getComponent(vi, q2)); sw.push(SW.getComponent(vi, q2)); }
          for (let ci = 0; ci < COATS.length; ci++) {
            const co = skin.colors[ci];
            let col: RGB = [co[vi * 3], co[vi * 3 + 1], co[vi * 3 + 2]];
            col = mixc(col, COATS[ci].white, rg.white * (0.5 + 0.5 * t));
            const shade = (0.72 + 0.38 * t) * tint;
            cols[ci].push(col[0] * shade, col[1] * shade, col[2] * shade);
          }
        }
      }
      for (let k = 0; k < segs; k++) {
        const a = base + k * 2;
        idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('sway', new THREE.Float32BufferAttribute(sway, 1));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  geo.setIndex(idx);
  return { geo, colors: cols.map((c) => new Float32Array(c)) };
}

// ---------------------------------------------------------------------------
// rigid parts
// ---------------------------------------------------------------------------
/** one hoof (two toes + dewclaws), animal space, around a coronet point; tilt follows the pastern */
function hoofGeometry(L: LegDef): THREE.BufferGeometry {
  const co = L.coronet, s = L.s;
  const g = newGeo();
  const toeLen = 0.095, gy = GROUND;
  const hdir = norm3(sub3(co, L.hind ? L.joints[3] : L.joints[2]));
  void hdir;
  for (const side of [-1, 1]) {
    // outer toe slightly bigger
    const big = side === s ? 1.04 : 0.97;
    const cx = co[0] + side * 0.024 * big, cz = co[2] - 0.022;
    const rows = 4, radial = 12;
    const ring: number[][] = [];
    for (let i = 0; i <= rows; i++) {
      const h = i / rows; // 0 sole .. 1 coronet
      const y = gy + 0.003 + h * (co[1] - gy + 0.008);
      const shrink = 1 - 0.28 * h;
      const back = 0.012 * h; // the wall leans back towards the coronet
      const row: number[] = [];
      for (let j = 0; j < radial; j++) {
        const a = (j / radial) * Math.PI * 2;
        // toe outline: half-moon, flat inner wall (cleft), pointed toe at -z
        const ca = Math.cos(a), sa = Math.sin(a);
        let x = ca * 0.021 * big * shrink, z = sa * 0.045 * big * shrink;
        if (ca * side < 0) x *= 0.42; // inner wall towards the cleft
        if (sa < 0) { z *= 1 + 0.18 * (1 - h); x *= 1 - 0.35 * (-sa) * (1 - 0.4 * h); } // toe tip
        const px = cx + x, pz = cz + z + back;
        g.pos.push(px, y, pz);
        const nn = norm3([ca * side < 0 ? ca * 0.5 : ca, 0.25 + 0.3 * h, sa]);
        g.nor.push(...nn);
        const shine = 0.75 + 0.25 * Math.sin(y * 900 + a);
        const c: RGB = mixc([0.03, 0.025, 0.022], [0.12, 0.1, 0.085], h * 0.6 * shine);
        g.col.push(...c);
        row.push(g.pos.length / 3 - 1);
      }
      ring.push(row);
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < radial; j++) {
      const a = ring[i][j], b2 = ring[i][(j + 1) % radial], c = ring[i + 1][(j + 1) % radial], d = ring[i + 1][j];
      g.idx.push(a, b2, c, a, c, d);
    }
    // sole and top caps
    for (const [row, y, ny] of [[ring[0], gy, -1], [ring[rows], co[1] + 0.008, 1]] as [number[], number, number][]) {
      g.pos.push(cx, y + (ny < 0 ? 0.006 : 0), cz + (ny < 0 ? 0 : 0.012)); g.nor.push(0, ny, 0); g.col.push(0.04, 0.035, 0.03);
      const ci = g.pos.length / 3 - 1;
      for (let j = 0; j < radial; j++) g.idx.push(ci, row[j], row[(j + 1) % radial]);
    }
  }
  // dewclaws: behind and above the hoof
  const fet = L.hind ? L.joints[3] : L.joints[2];
  for (const side of [-1, 1]) {
    const a: V3 = [fet[0] + side * 0.022, fet[1] - 0.045, fet[2] + 0.035];
    loftInto(g, {
      pts: [a, add3(a, [side * 0.004, -0.02, 0.01]), add3(a, [side * 0.006, -0.036, 0.016])], segs: 4, radial: 8,
      radius: (t) => 0.011 * (1 - 0.75 * t), color: () => [0.05, 0.04, 0.035], capEnd: true, capStart: true,
    });
  }
  // fix winding by normals
  for (let t = 0; t < g.idx.length; t += 3) {
    const ia = g.idx[t], ib = g.idx[t + 1], ic = g.idx[t + 2];
    const A: V3 = [g.pos[ia * 3], g.pos[ia * 3 + 1], g.pos[ia * 3 + 2]], B: V3 = [g.pos[ib * 3], g.pos[ib * 3 + 1], g.pos[ib * 3 + 2]], C: V3 = [g.pos[ic * 3], g.pos[ic * 3 + 1], g.pos[ic * 3 + 2]];
    const fn = cross3(sub3(B, A), sub3(C, A));
    const n: V3 = [g.nor[ia * 3] + g.nor[ib * 3] + g.nor[ic * 3], g.nor[ia * 3 + 1] + g.nor[ib * 3 + 1] + g.nor[ic * 3 + 1], g.nor[ia * 3 + 2] + g.nor[ib * 3 + 2] + g.nor[ic * 3 + 2]];
    if (dot3(fn, n) < 0) { g.idx[t + 1] = ic; g.idx[t + 2] = ib; }
  }
  const bg = geoToBuffer(g);
  bg.computeVertexNormals();
  return bg;
}

/** lower jaw in head-frame animal space */
function jawGeometry(co: Coat): THREE.BufferGeometry {
  const f = (x: number, y: number, z: number) => {
    const h = toHead([x, y, z]);
    const nodes: [number, number, number, number, number][] = [ // f, c, a, top, bot
      [0.06, -0.07, 0.044, 0.03, 0.034], [0.18, -0.083, 0.04, 0.024, 0.028], [0.3, -0.074, 0.032, 0.02, 0.022], [0.385, -0.064, 0.026, 0.016, 0.019],
    ];
    const ff = clamp(h[2], nodes[0][0], nodes[3][0]);
    let i = 0; while (i < 2 && ff > nodes[i + 1][0]) i++;
    const u = (ff - nodes[i][0]) / (nodes[i + 1][0] - nodes[i][0]);
    const c = lerp(nodes[i][1], nodes[i + 1][1], u), a = lerp(nodes[i][2], nodes[i + 1][2], u);
    const tp = lerp(nodes[i][3], nodes[i + 1][3], u), bt = lerp(nodes[i][4], nodes[i + 1][4], u);
    const lu = h[1] - c, bb = lu > 0 ? tp : bt;
    const e = Math.sqrt((h[0] / a) ** 2 + (lu / bb) ** 2);
    let d = (e - 1) * Math.min(a, bb);
    if (h[2] < nodes[0][0]) d = Math.max(d, nodes[0][0] - h[2]);
    if (h[2] > nodes[3][0]) d = smin(Math.sqrt(Math.max(0, d) ** 2 + (h[2] - nodes[3][0]) ** 2) - 0.0, 1e9, 0) ;
    // chin: round the front
    const chin = Math.sqrt((h[0] / 0.026) ** 2 + ((h[1] + 0.066) / 0.019) ** 2 + ((h[2] - 0.385) / 0.022) ** 2);
    return smin(d, (chin - 1) * 0.019, 0.01);
  };
  return sdfTube(f, [hp(0, -0.068, 0.07), hp(0, -0.08, 0.18), hp(0, -0.072, 0.3), hp(0, -0.064, 0.39)], 16, 16, (p, n) => {
    const h = toHead(p);
    void h;
    return coatColor(co, p, n, 99, 0, 0);
  });
}

/** ear in ear-pivot local space: along +y, cupped towards -z */
function earGeometry(co: Coat): THREE.BufferGeometry {
  const g = newGeo();
  const L = 0.12, rows = 9, cols = 7;
  const outer: number[][] = [], inner: number[][] = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const w = 0.03 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)), 0.75) * (1 - 0.25 * t) + 0.004;
    const ro: number[] = [], ri: number[] = [];
    for (let j = 0; j <= cols; j++) {
      const u = (j / cols) * 2 - 1; // across
      const cup = 0.013 * (1 - u * u) * Math.sin(Math.PI * Math.min(1, t * 1.1));
      const x = u * w, y = t * L, z = cup;
      // thickness: outer surface (back, +z) and inner (front, -z)
      const th = 0.005 * (1 - t) + 0.0015;
      g.pos.push(x, y, z + th); g.nor.push(u * 0.4, 0, 1);
      let oc = mixc(co.body, co.dark, 0.2 + 0.5 * t);
      oc = mixc(oc, co.dark, sstep(0.75, 1, t) * 0.6);
      g.col.push(...oc); ro.push(g.pos.length / 3 - 1);
      g.pos.push(x * 0.9, y, z - th + 0.004 * (1 - u * u)); g.nor.push(-u * 0.4, 0, -1);
      const edge = Math.abs(u);
      let ic: RGB = mixc([0.42, 0.27, 0.24], co.pale, sstep(0.55, 0.95, edge));
      ic = mixc(ic, co.white, sstep(0.0, 0.5, 0.5 - Math.abs(u)) * sstep(0.1, 0.4, t) * 0.5);
      g.col.push(...ic); ri.push(g.pos.length / 3 - 1);
    }
    outer.push(ro); inner.push(ri);
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    g.idx.push(outer[i][j], outer[i][j + 1], outer[i + 1][j + 1], outer[i][j], outer[i + 1][j + 1], outer[i + 1][j]);
    g.idx.push(inner[i][j], inner[i + 1][j + 1], inner[i][j + 1], inner[i][j], inner[i + 1][j], inner[i + 1][j + 1]);
  }
  // rims
  for (let i = 0; i < rows; i++) for (const j of [0, cols]) {
    const a = outer[i][j], b2 = outer[i + 1][j], c = inner[i + 1][j], d = inner[i][j];
    if (j === 0) g.idx.push(a, c, b2, a, d, c); else g.idx.push(a, b2, c, a, c, d);
  }
  const bg = geoToBuffer(g);
  bg.computeVertexNormals();
  return bg;
}

/** tail in animal space, hanging back and down from TAIL: short, broad, white beneath and fluffy */
function tailGeometry(co: Coat): THREE.BufferGeometry {
  const g = newGeo();
  const d = norm3([0, -0.6, 0.8]);
  const pts: V3[] = [add3(TAIL, mul3(d, -0.02)), add3(TAIL, mul3(d, 0.05)), add3(add3(TAIL, mul3(d, 0.1)), [0, -0.008, 0]), add3(TAIL, add3(mul3(d, 0.135), [0, -0.02, 0]))];
  loftInto(g, {
    pts, segs: 10, radial: 14, radius: (t) => 0.04 * (1 - 0.15 * t) * Math.sqrt(Math.max(0.05, 1 - Math.max(0, t - 0.65) / 0.35)) + 0.003,
    flat: () => 0.85, flatAxis: [0, 1, 0],
    color: (t, a) => mixc(co.body, co.white, sstep(0.5, -0.2, Math.sin(a)) + 0.4 * t),
    capEnd: true, capStart: true,
  });
  const r = rng(3);
  for (let k = 0; k < 10; k++) {
    const t = 0.1 + 0.85 * r();
    const p = add3(add3(TAIL, mul3(d, 0.13 * t)), [(r() - 0.5) * 0.04, -0.008, 0]);
    const out: V3 = [(r() - 0.5) * 0.03, -0.02 - 0.02 * r(), 0.02 + 0.02 * t];
    loftInto(g, { pts: [p, add3(p, mul3(out, 0.6)), add3(p, out)], segs: 3, radial: 5, radius: (tt) => 0.009 * (1 - tt * 0.85), color: () => co.white, capEnd: true });
  }
  const bg = geoToBuffer(g);
  bg.computeVertexNormals();
  return bg;
}

/** nose pad (rhinarium) at the muzzle tip, facing forward-down, with nostrils; Rudolph's is a round ball */
function noseFrame(tip: V3, rudolph: boolean): { c: V3; F: V3; U: V3 } {
  const tilt = rudolph ? 0.1 : 0.22;
  const F = norm3(sub3(mul3(HF, Math.cos(tilt)), mul3(HU, Math.sin(tilt))));
  const U = cross3(HX, F);
  return { c: add3(sub3(tip, mul3(F, rudolph ? 0.006 : 0.013)), mul3(U, rudolph ? 0.002 : 0.006)), F, U };
}
function noseGeometry(tip: V3, rudolph: boolean): THREE.BufferGeometry {
  const { c, F, U } = noseFrame(tip, rudolph);
  const g = new THREE.SphereGeometry(1, 24, 16);
  const P = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (!rudolph) {
      x *= 0.047; y *= 0.034; z *= 0.021;
      // a slight furrow down the middle of the upper lip
      if (z > 0 && y < 0) z -= 0.004 * Math.exp(-((x / 0.006) ** 2)) * (-y / 0.03);
      for (const s of [-1, 1]) {
        // comma-shaped nostrils, wide apart and slanted
        const dx = x - s * 0.022, dy = y + 0.003 + (x - s * 0.022) * s * 0.5;
        const dd = Math.sqrt((dx / 0.0075) ** 2 + (dy / 0.012) ** 2);
        if (z > -0.005) z -= 0.014 * Math.max(0, 1 - dd) ** 1.3;
      }
    } else { x *= 0.056; y *= 0.05; z *= 0.05; }
    const p = add3(add3(c, mul3(HX, x)), add3(mul3(U, y), mul3(F, z)));
    P.setXYZ(i, p[0], p[1], p[2]);
  }
  g.computeVertexNormals();
  g.deleteAttribute('uv');
  return g;
}

/** eyeball: local +z is the gaze; planar UVs for the iris */
function eyeGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.0165, 18, 12);
  const P = g.attributes.position as THREE.BufferAttribute, UV = g.attributes.uv as THREE.BufferAttribute;
  // sphere poles along y; rotate so the pole is along +z
  g.rotateX(Math.PI / 2);
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i);
    UV.setXY(i, 0.5 + (x / 0.0165) * 0.5, 0.5 + (y / 0.0165) * 0.5);
  }
  return g;
}
/** eyelid shells around the eye (local frame of the eye: +z gaze, +y up) */
function lidGeometry(upper: boolean, co: Coat): THREE.BufferGeometry {
  const r = 0.0178;
  const g = new THREE.SphereGeometry(r, 16, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  // hemisphere around +y; open towards -y. Rotate so it caps the eye from above (upper) or below
  if (!upper) g.rotateX(Math.PI);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  const P = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < n; i++) {
    const y = Math.abs(P.getY(i)) / r;
    const c = mixc(co.dark, mixc(co.face, co.pale, 0.2), sstep(0.15, 0.6, y));
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}
function lashGeometry(): THREE.BufferGeometry {
  const g = newGeo();
  for (let k = 0; k < 6; k++) {
    const a = Math.PI * (0.25 + 0.5 * (k / 5)); // across the upper lid, front (+z) half
    const p: V3 = [Math.cos(a) * 0.0178 * 0.95, 0.002, Math.sin(a) * 0.0178];
    const d = norm3([Math.cos(a) * 0.4, 0.25, 1]);
    loftInto(g, { pts: [p, add3(p, mul3(d, 0.004)), add3(add3(p, mul3(d, 0.007)), [0, 0.002, 0])], segs: 2, radial: 3, radius: (t) => 0.0005 * (1 - t), color: () => [0.02, 0.015, 0.012], capEnd: true });
  }
  return geoToBuffer(g, true);
}

// ---------------------------------------------------------------------------
// antlers (head-frame coordinates: x lateral, u up, f forward)
// ---------------------------------------------------------------------------
interface AntlerOut { geo: THREE.BufferGeometry; tips: V3[]; beam: V3[] }
function antlerGeometry(seed: number, size: number): AntlerOut {
  const g = newGeo();
  const tips: V3[] = [], beamOut: V3[] = [];
  const r = rng(seed);
  const shovelSide = r() < 0.5 ? -1 : 1;
  const col = (t: number, p: V3): RGB => {
    const n = vnoise(p[0] * 60, p[1] * 60, p[2] * 60);
    let c: RGB = mixc([0.16, 0.1, 0.06], [0.36, 0.26, 0.17], sstep(0.0, 0.35, t)); // velvet base
    c = mixc(c, [0.56, 0.46, 0.33], sstep(0.3, 0.7, t));
    c = mixc(c, [0.86, 0.8, 0.68], sstep(0.75, 1.0, t)); // polished tips
    const k = 0.88 + 0.12 * n;
    return [c[0] * k, c[1] * k, c[2] * k];
  };
  const grooves = (t: number, a: number) => 1 + 0.06 * Math.sin(a * 6 + t * 9) * (1 - t) + 0.025 * Math.sin(a * 13 + t * 31);
  for (const s of [-1, 1]) {
    const k = size * (0.94 + 0.12 * r());
    const H0 = (x: number, u: number, f: number): V3 => [s * x, u, f];
    // main beam: back and out, then up and forward
    const j = () => (r() - 0.5) * 0.03 * k;
    const beam: V3[] = [
      H0(0.046, 0.1, 0.083),
      H0(0.08 + j(), 0.15 + j(), 0.0),
      H0((0.15 + j()) * k, (0.25 + j()) * k, (-0.13 + j()) * k),
      H0((0.23 + j()) * k, (0.41 + j()) * k, (-0.23 + j()) * k),
      H0((0.29 + j()) * k, (0.59 + j()) * k, (-0.24 + j()) * k),
      H0((0.3 + j()) * k, (0.74 + j()) * k, (-0.15 + j()) * k),
      H0((0.26 + j()) * k, (0.84 + j()) * k, (-0.02 + j()) * k),
    ];
    const curve = new THREE.CatmullRomCurve3(beam.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
    const at = (t: number): V3 => { const v = curve.getPointAt(t); return [v.x, v.y, v.z]; };
    const tan = (t: number): V3 => { const v = curve.getTangentAt(t); return [v.x, v.y, v.z]; };
    const beamR = (t: number) => (0.022 - 0.01 * t) * Math.sqrt(k);
    for (let q = 1; q <= 8; q++) beamOut.push(at(0.1 + 0.6 * (q / 8)));
    // the top palm: the beam flattens into a plate facing forward-in
    const palmN: V3 = norm3([s * -0.4, 0.2, 1]);
    loftInto(g, {
      pts: beam, segs: 32, radial: 9, radius: beamR,
      flat: (t) => 1 + 1.6 * sstep(0.72, 0.95, t), flatAxis: cross3(palmN, [0, 1, 0]),
      bump: grooves, color: (t, a, p) => col(t * 0.85, p), capStart: true, capEnd: true,
    });
    // burr: knobbly ring at the base
    {
      const c0 = at(0.035), t0 = norm3(tan(0.035));
      const e1 = norm3(cross3(t0, [0, 0, 1])), e2 = cross3(t0, e1);
      const ring: V3[] = [];
      for (let q = 0; q <= 16; q++) { const a = (q / 16) * Math.PI * 2; ring.push(add3(c0, add3(mul3(e1, Math.cos(a) * 0.019 * Math.sqrt(k)), mul3(e2, Math.sin(a) * 0.019 * Math.sqrt(k))))); }
      ring[16] = ring[0];
      const bs = r() * 50;
      loftInto(g, { pts: ring.slice(0, 16).concat([ring[0], ring[1]]), segs: 40, radial: 6, radius: (t) => 0.0068 * (1 + 0.55 * vnoise(t * 26 + bs, bs, 0.5)), color: () => [0.17, 0.12, 0.08] });
    }
    const tine = (t0: number, dir: V3, len: number, r0: number, curl: V3, flat = 1, flatAxis?: V3, tcol0 = 0.3) => {
      const p0 = at(t0), d = norm3(dir);
      const pts: V3[] = [p0, add3(p0, mul3(d, len * 0.35)), add3(add3(p0, mul3(d, len * 0.7)), mul3(curl, len * 0.15)), add3(add3(p0, mul3(d, len)), mul3(curl, len * 0.35))];
      loftInto(g, {
        pts, segs: 8, radial: 6, radius: (t) => r0 * (1 - 0.85 * t) + 0.0012,
        flat: () => flat, flatAxis, bump: grooves, color: (t, a, p) => col(tcol0 + (1 - tcol0) * t, p), capEnd: true,
      });
      tips.push(pts[3]);
      return pts[3];
    };
    // brow tine: a palmate shovel over the face on one side, a spike on the other
    if (s === shovelSide || r() < 0.25) {
      const p0 = at(0.04);
      const k0 = k; { const k = k0 * 0.8;
      const plate: V3[] = [p0, add3(p0, [s * -0.008, 0.06 * k, 0.06 * k]), add3(p0, [s * -0.018, 0.085 * k, 0.13 * k]), add3(p0, [s * -0.024, 0.075 * k, 0.19 * k])];
      loftInto(g, {
        pts: plate, segs: 10, radial: 10, radius: (t) => 0.0065 * (1 - 0.3 * t) + 0.0018,
        flat: (t) => 1 + 4.5 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.95)), 0.7), flatAxis: [0, 1, 0.6],
        bump: grooves, color: (t, a, p) => col(0.15 + 0.35 * t, p), capEnd: true,
      });
      // points on the shovel's front edge
      const np = 2 + Math.floor(r() * 3);
      for (let q = 0; q < np; q++) {
        const tt = 0.55 + 0.45 * (q / Math.max(1, np - 1));
        const c = new THREE.CatmullRomCurve3(plate.map((p) => new THREE.Vector3(...p))).getPointAt(tt);
        const base: V3 = [c.x, c.y + (q - np / 2) * 0.02 * k, c.z];
        loftInto(g, { pts: [base, add3(base, [0, 0.02 * k, 0.03 * k]), add3(base, [s * 0.004, 0.03 * k + (q - 1) * 0.012, 0.05 * k])], segs: 5, radial: 6, radius: (t) => 0.006 * (1 - 0.85 * t) + 0.001, color: (t, a, p) => col(0.45 + 0.5 * t, p), capEnd: true });
      }
      }
    } else {
      tine(0.04, [s * -0.1, 0.5, 1], 0.12 * k, 0.009, [0, 1, 0]);
    }
    // bez tine: forward and up, with a small palm and two points
    {
      const tip = tine(0.2, [s * 0.15, 0.45, 1], (0.2 + 0.06 * r()) * k, 0.012, [0, 1, 0.2], 1.6, [0, 0, 1], 0.35);
      for (let q = 0; q < 2; q++) loftInto(g, { pts: [tip, add3(tip, [s * (q ? 0.01 : -0.01), 0.025, 0.02]), add3(tip, [s * (q ? 0.02 : -0.015), 0.05, 0.03])], segs: 4, radial: 6, radius: (t) => 0.006 * (1 - 0.8 * t) + 0.001, color: (t, a, p) => col(0.7 + 0.3 * t, p), capEnd: true });
    }
    // back tine
    if (r() < 0.8) tine(0.47, [s * 0.4, 0.1, -1], (0.07 + 0.05 * r()) * k, 0.009, [0, 1, 0]);
    // points off the top palm
    const npts = 3 + Math.floor(r() * 3);
    for (let q = 0; q < npts; q++) {
      const t = 0.74 + 0.24 * (q / (npts - 1));
      const d: V3 = [s * (0.1 + 0.3 * r()), 0.6 + 0.4 * r(), 0.4 - 1.0 * (q / (npts - 1)) + 0.3 * r()];
      tine(t, d, (0.06 + 0.06 * r()) * k, 0.008, [0, 0.5, 0.5]);
    }
  }
  const bg = geoToBuffer(g);
  // to head-bone local space: (x, u, f) -> (x, y=u, z=-f)
  const P = bg.attributes.position as THREE.BufferAttribute, N = bg.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) { P.setZ(i, -P.getZ(i)); N.setZ(i, -N.getZ(i)); }
  bg.index!.array.reverse();
  bg.computeVertexNormals();
  const flip = (v: V3): V3 => [v[0], v[1], -v[2]];
  return { geo: bg, tips: tips.map(flip), beam: beamOut.map(flip) };
}

// ---------------------------------------------------------------------------
// public API
// ---------------------------------------------------------------------------
export interface ReindeerKit {
  materials: { fur: THREE.MeshPhysicalMaterial; card: THREE.MeshStandardMaterial; hoof: THREE.MeshStandardMaterial; antler: THREE.MeshStandardMaterial; eye: THREE.MeshPhysicalMaterial; lid: THREE.MeshStandardMaterial; nose: THREE.MeshPhysicalMaterial; mouth: THREE.MeshStandardMaterial; part: THREE.MeshStandardMaterial };
  uniforms: FurUniforms;
  /** triangles of the shared (per-animal, not counting antlers) geometry */
  triangles: number;
  /** body-local ring of surface points around the trunk at z, pushed out by `off` (bind pose) */
  trunkRing(z: number, off: number, n: number, yCenter?: number): THREE.Vector3[];
  /** neck-bone-local ring around the neck at distance d from the neck base along the neck */
  neckRing(d: number, off: number, n: number): THREE.Vector3[];
  /** head-bone-local ring around the head at distance f forward of the atlas */
  headRing(f: number, off: number, n: number): THREE.Vector3[];
  /** surface point of the trunk/neck/head (animal space) along a ray from an interior point */
  surface(from: THREE.Vector3, dir: THREE.Vector3, off?: number): THREE.Vector3;
  dispose(): void;
  /** internal */
  _: KitInternal;
}
interface KitInternal {
  skinGeos: THREE.BufferGeometry[]; cardGeos: THREE.BufferGeometry[];
  hoofGeos: THREE.BufferGeometry[]; jawGeos: THREE.BufferGeometry[]; earGeos: THREE.BufferGeometry[]; tailGeos: THREE.BufferGeometry[]; lidU: THREE.BufferGeometry[]; lidL: THREE.BufferGeometry[];
  eyeG: THREE.BufferGeometry; lashG: THREE.BufferGeometry; noseG: THREE.BufferGeometry; noseRudolphG: THREE.BufferGeometry; mouthG: THREE.BufferGeometry; tongueG: THREE.BufferGeometry;
  textures: THREE.Texture[]; legs: LegDef[]; noseTip: V3;
}

export interface ReindeerAnatomy {
  root: THREE.Group;
  rig: ReindeerRig;
  skin: THREE.SkinnedMesh;
  fur: THREE.SkinnedMesh;
  nose: THREE.Mesh;
  /** eye pivots (local +z is the gaze); lids rotate about their local x to blink */
  eyes: THREE.Object3D[];
  lidsU: THREE.Object3D[]; lidsL: THREE.Object3D[];
  tongue: THREE.Mesh;
  /** head-local points */
  anchors: { noseTip: THREE.Vector3; nostrilL: THREE.Vector3; nostrilR: THREE.Vector3; bitL: THREE.Vector3; bitR: THREE.Vector3; eyeL: THREE.Vector3; eyeR: THREE.Vector3; browL: THREE.Vector3; browR: THREE.Vector3 };
  antlerTriangles: number;
  /** antler-pivot-local points: tine tips and along the main beams (for ornaments) */
  antlerTips: THREE.Vector3[]; antlerBeam: THREE.Vector3[];
  dispose(): void;
}

/** shared geometry and materials for a team (built once: the anatomy is the same for every animal) */
export function createReindeerKit(): ReindeerKit {
  const legs = legDefs();
  const tr = trunkPrims();
  const lp = legs.map(legPrims);
  const bodyF: SDF = (x, y, z) => evalPrims(tr, x, y, z);
  const legF: SDF[] = lp.map((l) => (x: number, y: number, z: number) => evalPrims(l, x, y, z));
  const legBound = lp.map((l) => { let c: V3 = [0, 0, 0]; for (const p of l) c = add3(c, p.c); c = mul3(c, 1 / l.length); let R = 0; for (const p of l) R = Math.max(R, len3(sub3(p.c, c)) + p.R); return { c, R }; });
  const fullF: SDF = (x, y, z) => {
    const t = bodyF(x, y, z);
    let d = t;
    for (let i = 0; i < 4; i++) {
      const bd = legBound[i];
      const dx = x - bd.c[0], dy = y - bd.c[1], dz = z - bd.c[2];
      if (Math.sqrt(dx * dx + dy * dy + dz * dz) - bd.R > d + 0.1) continue;
      const l = legF[i](x, y, z);
      d = Math.min(d, smin(t, l, legs[i].hind ? 0.08 : 0.07));
    }
    return d;
  };
  const skin = buildSkin(bodyF, fullF, legF, legs);
  const cards = buildCards(skin, legs);
  const skinGeos = skin.colors.map((c) => {
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'skinIndex', 'skinWeight', 'furDir']) g.setAttribute(k, skin.geo.getAttribute(k));
    g.setIndex(skin.geo.index);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  });
  const cardGeos = cards.colors.map((c) => {
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv', 'sway', 'skinIndex', 'skinWeight']) g.setAttribute(k, cards.geo.getAttribute(k));
    g.setIndex(cards.geo.index);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  });
  const hoofGeos = legs.map(hoofGeometry);
  const jawGeos = COATS.map(jawGeometry);
  const earGeos = COATS.map(earGeometry);
  const tailGeos = COATS.map(tailGeometry);
  const lidU = COATS.map((c) => lidGeometry(true, c));
  const lidL = COATS.map((c) => lidGeometry(false, c));
  const mouthG = new THREE.SphereGeometry(1, 14, 10);
  mouthG.scale(0.026, 0.012, 0.11);
  {
    const c = hp(0, -0.05, 0.27);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...HX), new THREE.Vector3(...HU), new THREE.Vector3(...HF)).setPosition(c[0], c[1], c[2]);
    mouthG.applyMatrix4(m);
  }
  const tongueG = new THREE.SphereGeometry(1, 12, 8);
  tongueG.scale(0.016, 0.006, 0.06);
  const uniforms: FurUniforms = { time: { value: 0 }, wind: { value: 0 } };
  const hairTex = hairTexture(), irisTex = irisTexture();
  const materials = {
    fur: furSkinMaterial(uniforms),
    card: furCardMaterial(uniforms, hairTex),
    hoof: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0 }),
    antler: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.72, metalness: 0, side: THREE.DoubleSide }),
    eye: new THREE.MeshPhysicalMaterial({ map: irisTex, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.03, metalness: 0 }),
    lid: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8 }),
    nose: new THREE.MeshPhysicalMaterial({ color: 0x1c1512, roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
    mouth: new THREE.MeshStandardMaterial({ color: 0x3a1a18, roughness: 0.6 }),
    part: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.85 }),
  };
  const geosAll: THREE.BufferGeometry[] = [skin.geo, cards.geo, ...skinGeos, ...cardGeos, ...hoofGeos, ...jawGeos, ...earGeos, ...tailGeos, ...lidU, ...lidL, mouthG, tongueG];
  const muz = hp(0, -0.012, 0.33);
  const noseTip = add3(muz, mul3(HF, cast(bodyF, muz, HF, 0.3)));
  const eyeG = eyeGeometry(), lashG = lashGeometry(), noseG = noseGeometry(noseTip, false), noseRudolphG = noseGeometry(noseTip, true);
  geosAll.push(eyeG, lashG, noseG, noseRudolphG);
  const tri = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const triangles = tri(skin.geo) + tri(cards.geo) + hoofGeos.reduce((a, g) => a + tri(g), 0) + tri(jawGeos[0]) + 2 * tri(earGeos[0]) + tri(tailGeos[0])
    + 2 * (tri(eyeG) + tri(lidU[0]) + tri(lidL[0]) + tri(lashG)) + tri(noseG) + tri(mouthG) + tri(tongueG);

  // ring helpers (bind pose)
  const neckInv = new THREE.Matrix4(), headInv = new THREE.Matrix4();
  {
    const nm = new THREE.Matrix4().makeRotationX(REST.neck).setPosition(NB[0], NB[1], NB[2]);
    neckInv.copy(nm).invert();
    const hm = new THREE.Matrix4().makeRotationX(HEAD_NET).setPosition(H[0], H[1], H[2]);
    headInv.copy(hm).invert();
  }
  const ringAround = (c: V3, e1: V3, e2: V3, off: number, n: number, f: SDF): THREE.Vector3[] => {
    const out: THREE.Vector3[] = [];
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2;
      const d = norm3(add3(mul3(e1, Math.cos(a)), mul3(e2, Math.sin(a))));
      const t = cast(f, c, d, 1);
      const p = add3(c, mul3(d, t));
      const gn = grad(f, p[0], p[1], p[2]);
      out.push(new THREE.Vector3(...add3(p, mul3(gn, off))));
    }
    return out;
  };
  const kit: ReindeerKit = {
    materials, uniforms, triangles,
    trunkRing(z, off, n, yCenter = -0.2) { return ringAround([0, yCenter, z], [1, 0, 0], [0, 1, 0], off, n, bodyF); },
    neckRing(d, off, n) {
      const c = add3(NB, mul3(NECK_DIR, d));
      const up = [0, Math.cos(REST.neck), Math.sin(REST.neck)] as V3;
      return ringAround(c, [1, 0, 0], up, off, n, bodyF).map((p) => p.applyMatrix4(neckInv));
    },
    headRing(f, off, n) {
      const c = hp(0, -0.01, f);
      return ringAround(c, HX, HU, off, n, bodyF).map((p) => p.applyMatrix4(headInv));
    },
    surface(from, dir, off = 0) {
      const c: V3 = [from.x, from.y, from.z], d = norm3([dir.x, dir.y, dir.z]);
      const t = cast(fullF, c, d, 1.5), p = add3(c, mul3(d, t)), gn = grad(fullF, p[0], p[1], p[2]);
      return new THREE.Vector3(...add3(p, mul3(gn, off)));
    },
    dispose() {
      for (const g of geosAll) g.dispose();
      for (const m of Object.values(materials)) m.dispose();
      hairTex.dispose(); irisTex.dispose();
    },
    _: { skinGeos, cardGeos, hoofGeos, jawGeos, earGeos, tailGeos, lidU, lidL, eyeG, lashG, noseG, noseRudolphG, mouthG, tongueG, textures: [hairTex, irisTex], legs, noseTip },
  };
  return kit;
}

const _m4 = new THREE.Matrix4();
/** move an animal-space geometry into an object's local frame (bind pose, root at identity) */
function intoLocal(g: THREE.BufferGeometry, o: THREE.Object3D): THREE.BufferGeometry {
  o.updateWorldMatrix(true, false);
  _m4.copy(o.matrixWorld).invert();
  return g.clone().applyMatrix4(_m4);
}

/**
 * One reindeer: its own skeleton (the rig's pivots are its bones) on the kit's
 * shared skin, plus its own antlers. The root is at the body origin; place it
 * with root.position / root.scale after building.
 */
export function buildReindeer(kit: ReindeerKit, opts: { seed: number; coat: number; rudolph?: boolean; antlerSize?: number }): ReindeerAnatomy {
  const K = kit._, co = clamp(Math.floor(opts.coat), 0, COATS.length - 1);
  const mats = kit.materials;
  const root = new THREE.Group();
  root.name = 'reindeer';
  const own: THREE.BufferGeometry[] = [];
  const body = new THREE.Bone(); body.name = 'body';
  root.add(body);
  const neck = new THREE.Bone(); neck.name = 'neck';
  neck.position.set(...NB); neck.rotation.x = REST.neck;
  body.add(neck);
  const head = new THREE.Bone(); head.name = 'head';
  head.rotation.x = REST.head;
  neck.add(head);
  const place = (o: THREE.Object3D, parent: THREE.Object3D, world: V3) => {
    parent.updateWorldMatrix(true, false);
    const v = new THREE.Vector3(...world);
    parent.worldToLocal(v);
    o.position.copy(v);
    parent.add(o);
  };
  neck.remove(head); place(head, neck, H);
  const legRigs: LegRig[] = [];
  const legBones: THREE.Bone[] = [];
  for (let li = 0; li < 4; li++) {
    const L = K.legs[li];
    const bind = L.hind ? BIND_HIND : BIND_FRONT;
    const names = ['shoulder', 'elbow', 'wrist', 'hoof'];
    const bs: THREE.Bone[] = [];
    let parent: THREE.Object3D = body;
    for (let j = 0; j < 4; j++) {
      const bn = new THREE.Bone(); bn.name = `${names[j]}${li}`;
      place(bn, parent, L.joints[j]);
      bn.rotation.x = bind[j];
      bs.push(bn); parent = bn;
    }
    legRigs.push({ shoulder: bs[0], elbow: bs[1], wrist: bs[2], hoof: bs[3] });
    legBones.push(...bs);
  }
  root.updateMatrixWorld(true);
  const bones = [body, neck, head, ...legBones];
  const skeleton = new THREE.Skeleton(bones);
  const skin = new THREE.SkinnedMesh(K.skinGeos[co], mats.fur);
  skin.name = 'reindeer-skin';
  root.add(skin);
  skin.bind(skeleton, new THREE.Matrix4());
  skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.25, -0.2), 1.7);
  skin.boundingBox = new THREE.Box3(new THREE.Vector3(-0.9, -1.4, -1.9), new THREE.Vector3(0.9, 1.6, 1.4));
  const fur = new THREE.SkinnedMesh(K.cardGeos[co], mats.card);
  fur.name = 'reindeer-fur';
  root.add(fur);
  fur.bind(skeleton, new THREE.Matrix4());
  fur.boundingSphere = skin.boundingSphere;
  fur.boundingBox = skin.boundingBox;

  // rigid parts
  const rigid = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, name: string) => {
    const lg = intoLocal(g, parent); own.push(lg);
    const mesh = new THREE.Mesh(lg, m); mesh.name = name;
    parent.add(mesh);
    return mesh;
  };
  for (let li = 0; li < 4; li++) rigid(legRigs[li].hoof, K.hoofGeos[li], mats.hoof, 'hoof');
  // tail
  const tail = new THREE.Bone(); tail.name = 'tail';
  place(tail, body, TAIL); tail.rotation.x = REST.tail; root.updateMatrixWorld(true);
  rigid(tail, K.tailGeos[co], mats.part, 'tail');
  // jaw
  const jaw = new THREE.Bone(); jaw.name = 'jaw';
  place(jaw, head, hp(TMJ[0], TMJ[1], TMJ[2])); jaw.rotation.x = REST.jaw; root.updateMatrixWorld(true);
  rigid(jaw, K.jawGeos[co], mats.part, 'jaw');
  rigid(head, K.mouthG, mats.mouth, 'mouth');
  const tongue = new THREE.Mesh(K.tongueG, mats.mouth.clone());
  (tongue.material as THREE.MeshStandardMaterial).color.setHex(0xb0605c);
  tongue.position.copy(new THREE.Vector3(...hp(0, -0.062, 0.3)));
  jaw.worldToLocal(tongue.position);
  tongue.rotation.x = -REST.jaw;
  jaw.add(tongue);
  // nose
  const nose = rigid(head, opts.rudolph ? K.noseRudolphG : K.noseG, mats.nose, 'nose');
  // ears
  const ears: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Object3D(); ear.name = s < 0 ? 'earL' : 'earR';
    place(ear, head, hp(s * 0.064, 0.072, 0.035));
    ear.rotation.set(REST.earX, 0, -s * REST.earZ);
    const em = new THREE.Mesh(K.earGeos[co], mats.part);
    em.rotation.y = s * 0.5; // opening forward and out
    if (s > 0) em.scale.x = -1;
    ear.add(em);
    ears.push(ear);
  }
  // eyes
  const eyes: THREE.Object3D[] = [], lidsU: THREE.Object3D[] = [], lidsL: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Object3D(); eye.name = 'eye';
    place(eye, head, hp(s * 0.0735, 0.031, 0.157));
    // gaze: outward and a little forward (head-local: x out, z = -forward)
    eye.lookAt(new THREE.Vector3(...hp(s * 1.0, 0.05, 0.75)).applyMatrix4(root.matrixWorld));
    head.add(eye);
    eye.add(new THREE.Mesh(K.eyeG, mats.eye));
    const lu = new THREE.Object3D(), ll = new THREE.Object3D();
    eye.add(lu, ll);
    lu.add(new THREE.Mesh(K.lidU[co], mats.lid));
    lu.add(new THREE.Mesh(K.lashG, mats.lid));
    ll.add(new THREE.Mesh(K.lidL[co], mats.lid));
    lu.rotation.x = -0.45; ll.rotation.x = 0.35; // open
    eyes.push(eye); lidsU.push(lu); lidsL.push(ll);
  }
  // antlers
  const antlers = new THREE.Object3D(); antlers.name = 'antlers';
  place(antlers, head, hp(0, 0.09, 0.083));
  const ant = antlerGeometry(opts.seed * 7919 + 13, opts.antlerSize ?? 1);
  const antG = ant.geo;
  // antlerGeometry is head-bone-local; shift into the antler pivot
  const ao = antlers.position.clone();
  antG.translate(-ao.x, -ao.y, -ao.z);
  const toAnt = (v: V3) => new THREE.Vector3(v[0] - ao.x, v[1] - ao.y, v[2] - ao.z);
  own.push(antG);
  antlers.add(new THREE.Mesh(antG, mats.antler));

  root.updateMatrixWorld(true);
  const hl = (x: number, u: number, f: number) => new THREE.Vector3(x, u, -f);
  const nf = noseFrame(K.noseTip, !!opts.rudolph);
  const toHL = (p: V3) => { const h = toHead(p); return hl(h[0], h[1], h[2]); };
  const nostril = (s: number) => toHL(add3(add3(nf.c, mul3(HX, s * 0.022)), add3(mul3(nf.F, 0.016), mul3(nf.U, -0.003))));
  const rig: ReindeerRig = { legs: legRigs as [LegRig, LegRig, LegRig, LegRig], body, neck, head, jaw, earL: ears[0], earR: ears[1], antlers, tail };
  return {
    root, rig, skin, fur, nose, eyes, lidsU, lidsL, tongue,
    anchors: {
      noseTip: toHL(add3(nf.c, mul3(nf.F, opts.rudolph ? 0.044 : 0.02))), nostrilL: nostril(-1), nostrilR: nostril(1),
      bitL: hl(-0.052, -0.05, 0.335), bitR: hl(0.052, -0.05, 0.335),
      eyeL: hl(-0.0735, 0.031, 0.157), eyeR: hl(0.0735, 0.031, 0.157), browL: hl(-0.058, 0.07, 0.16), browR: hl(0.058, 0.07, 0.16),
    },
    antlerTriangles: (antG.index ? antG.index.count : 0) / 3,
    antlerTips: ant.tips.map(toAnt), antlerBeam: ant.beam.map(toAnt),
    dispose() {
      for (const g of own) g.dispose();
      (tongue.material as THREE.Material).dispose();
      skeleton.dispose();
      root.clear();
    },
  };
}
