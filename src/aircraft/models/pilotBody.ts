// The pilot's body as soft shapes. Each part (a hand, a sleeve, the legs, the trunk, a boot) is described by how far a point lies
// from its surface; bones with a girth along them melt into each other, cloth gets its folds from the same description, and one
// closed skin is laid over the whole. So nothing is a ball or a tube stuck to the next, and the light runs smoothly over it.

import * as THREE from 'three';

type V3 = THREE.Vector3;
/** how far (x, y, z) lies outside the surface; negative inside */
export type Field = (x: number, y: number, z: number) => number;
export const P = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);

/** two shapes as one, melted together over the width k */
const melt = (a: number, b: number, k: number): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const step = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** where a point is beside a bone: along it (m), to its side, above it, and its distance from it */
interface Beside { s: number; u: number; v: number; q: number; t: number }
const at: Beside = { s: 0, u: 0, v: 0, q: 0, t: 0 };

/** A bone from a to b, its girth `prof` [part of the length, radius] smoothly along it; `extra` adds to the surface there (folds, seams, pockets). */
function bone(a: V3, b: V3, prof: [number, number][], extra?: (p: Beside) => number, side = P(1, 0, 0)): Field {
  const L = a.distanceTo(b), d = b.clone().sub(a).divideScalar(L || 1), u = side.clone().addScaledVector(d, -side.dot(d)).normalize(), v = u.clone().cross(d).normalize();
  const N = 32, tab = new Float32Array(N + 2);
  for (let i = 0; i <= N + 1; i++) {
    const t = Math.min(1, i / N);
    let k = 1;
    while (k < prof.length - 1 && t > prof[k][0]) k++;
    const [t0, r0] = prof[k - 1], [t1, r1] = prof[k];
    tab[i] = r0 + (r1 - r0) * step(t0, t1, t);
  }
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2, all = L / 2 + Math.max(...prof.map((p) => p[1])) + 0.004, far = all + 0.1;
  return (x, y, z) => {
    // (far off, a lower bound will do)
    const fx = x - mx, fy = y - my, fz = z - mz, ff = fx * fx + fy * fy + fz * fz;
    if (ff > far * far) return Math.sqrt(ff) - all;
    const px = x - a.x, py = y - a.y, pz = z - a.z, s = px * d.x + py * d.y + pz * d.z, t = Math.min(1, Math.max(0, s / L));
    const qx = px - d.x * t * L, qy = py - d.y * t * L, qz = pz - d.z * t * L, q = Math.sqrt(qx * qx + qy * qy + qz * qz);
    const g = t * N, i = g | 0, r = tab[i] + (tab[i + 1] - tab[i]) * (g - i);
    if (!extra || q > r + 0.09) return q - r;
    at.s = s; at.t = t; at.q = q; at.u = px * u.x + py * u.y + pz * u.z; at.v = px * v.x + py * v.y + pz * v.z;
    return q - r - extra(at);
  };
}

/**
 * Folds of cloth on a limb `L` m long: `n` single folds, each a soft ridge that runs slantwise part of the way round and dies out, a
 * shallow valley beside it. Most lie where `where` (part of the length) is high, by the joints; between them the cloth is smooth and
 * only swells a little.
 */
const folds = (L: number, n: number, h: number, seed: number, where: (t: number) => number) => {
  let k = seed * 1000 + 17;
  const rnd = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
  for (let i = 0; i < 5; i++) rnd();
  const F: { s: number; a: number; m: number; h: number; w: number; r: number }[] = [];
  for (let tries = 0; F.length < n && tries < 4000; tries++) {
    const t = rnd();
    if (rnd() > where(t)) continue;
    const s = t * L, a = rnd() * Math.PI * 2;
    // (not two on the same spot)
    if (F.some((f) => Math.abs(f.s - s) < 0.011 && Math.cos(f.a - a) > 0.1)) continue;
    F.push({ s, a, m: (rnd() < 0.5 ? -1 : 1) * (0.006 + rnd() * 0.02), h: h * (0.55 + rnd() * 0.45), w: 0.0075 + rnd() * 0.005, r: 0.8 + rnd() * 0.8 });
  }
  return (p: Beside): number => {
    const a = Math.atan2(p.v, p.u);
    let d = h * 0.22 * Math.sin(p.s * 31 + seed * 2 + 1.3 * Math.sin(a + seed)) * Math.sin(a * 2 + p.s * 9 + seed);
    for (const f of F) {
      let b = a - f.a;
      if (b > Math.PI) b -= Math.PI * 2; else if (b < -Math.PI) b += Math.PI * 2;
      const q = b / f.r;
      if (q > 1 || q < -1) continue;
      const e = (p.s - f.s - f.m * b - 0.004 * Math.sin(b * 2.2 + f.a)) / f.w;
      if (e > 3 || e < -3) continue;
      const g = 1 - q * q;
      d += f.h * g * g * (Math.exp(-e * e) - 0.42 * Math.exp(-(e - 1.5) * (e - 1.5) * 1.4));
    }
    return d;
  };
};

/** a raised patch with soft edges: 1 inside [a, b], falling off over e */
const on = (x: number, a: number, b: number, e: number): number => step(a - e, a + e, x) * (1 - step(b - e, b + e, x));

/**
 * The skin over a field inside a box: one closed surface (surface nets), its points drawn onto the surface itself and its normals
 * taken from the field, so folds finer than the net still catch the light. Faces wholly where `hidden` says are left out.
 */
export function skin(f: Field, lo: V3, hi: V3, cell: number, fine = 0.0012, hidden?: (x: number, y: number, z: number) => boolean): THREE.BufferGeometry {
  const B = 6, n = [0, 1, 2].map((k) => Math.max(1, Math.ceil((hi.getComponent(k) - lo.getComponent(k)) / cell / B)) * B), [nx, ny, nz] = n, sx = nx + 1, sxy = sx * (ny + 1);
  const val = new Float32Array(sxy * (nz + 1)).fill(1), done = new Uint8Array(val.length), id = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], nor: number[] = [], blocks: [number, number, number][] = [];
  const reach = (B * cell * Math.sqrt(3)) / 2 + 0.006;
  for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = f(lo.x + (i + B / 2) * cell, lo.y + (j + B / 2) * cell, lo.z + (k + B / 2) * cell);
    if (Math.abs(c) > reach) continue;
    blocks.push([i, j, k]);
    for (let c2 = k; c2 <= k + B; c2++) for (let b = j; b <= j + B; b++) for (let a = i; a <= i + B; a++) {
      const q = a + b * sx + c2 * sxy;
      if (!done[q]) { done[q] = 1; val[q] = f(lo.x + a * cell, lo.y + b * cell, lo.z + c2 * cell); }
    }
  }
  const corner = [0, 1, sx, sx + 1, sxy, sxy + 1, sxy + sx, sxy + sx + 1], edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], e = fine;
  for (const [bi, bj, bk] of blocks) for (let k = bk; k < bk + B; k++) for (let j = bj; j < bj + B; j++) for (let i = bi; i < bi + B; i++) {
    const q = i + j * sx + k * sxy;
    let m = 0;
    for (let c = 0; c < 8; c++) if (val[q + corner[c]] < 0) m++;
    if (!m || m === 8) continue;
    let x = 0, y = 0, z = 0, c = 0;
    for (const [a, b] of edges) {
      const va = val[q + corner[a]], vb = val[q + corner[b]];
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
      c++;
    }
    let X = lo.x + (i + x / c) * cell, Y = lo.y + (j + y / c) * cell, Z = lo.z + (k + z / c) * cell, gx = 0, gy = 0, gz = 0;
    for (let r = 0; r < 2; r++) {
      gx = f(X + e, Y, Z) - f(X - e, Y, Z); gy = f(X, Y + e, Z) - f(X, Y - e, Z); gz = f(X, Y, Z + e) - f(X, Y, Z - e);
      const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
      gx /= l; gy /= l; gz /= l;
      if (r) break;
      const d = Math.max(-cell * 0.5, Math.min(cell * 0.5, f(X, Y, Z)));
      X -= gx * d; Y -= gy * d; Z -= gz * d;
    }
    id[i + j * nx + k * nx * ny] = pos.length / 3;
    pos.push(X, Y, Z);
    nor.push(gx, gy, gz);
  }
  const gone = hidden ? Uint8Array.from({ length: pos.length / 3 }, (_, i) => (hidden(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) ? 1 : 0)) : null;
  const ix: number[] = [], A = [1, nx, nx * ny], S = [1, sx, sxy];
  for (const [bi, bj, bk] of blocks) for (let k = bk; k < bk + B; k++) for (let j = bj; j < bj + B; j++) for (let i = bi; i < bi + B; i++) {
    const q = i + j * sx + k * sxy, c = i + j * nx + k * nx * ny, p = [i, j, k];
    for (let w = 0; w < 3; w++) {
      const u = (w + 1) % 3, v = (w + 2) % 3;
      if (!p[u] || !p[v] || val[q] < 0 === val[q + S[w]] < 0) continue;
      const a = id[c], b = id[c - A[u]], d = id[c - A[u] - A[v]], g = id[c - A[v]];
      if (a < 0 || b < 0 || d < 0 || g < 0 || (gone && gone[a] && gone[b] && gone[d] && gone[g])) continue;
      if (val[q] < 0) ix.push(a, b, d, a, d, g); else ix.push(a, d, b, a, g, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(ix);
  return g;
}

/** the point of the surface found going out from `from` (inside) along `dir`, `off` m above it */
export function surfaceAt(f: Field, from: V3, dir: V3, off = 0): V3 {
  const d = dir.clone().normalize(), p = from.clone();
  let t = 0;
  for (let i = 0; i < 60; i++) { p.copy(from).addScaledVector(d, t); const v = f(p.x, p.y, p.z); if (v > -0.0003) break; t += Math.max(0.0006, -v * 0.8); }
  return p.addScaledVector(d, off);
}

/** A webbing strap laid on the surface all round a bone at `c` (across `axis`), or over the points `rays` give. */
export function girdle(f: Field, rays: [V3, V3][], w: number, along: V3, th = 0.0028, closed = true): THREE.BufferGeometry {
  const n = rays.length, pos: number[] = [], ix: number[] = [], a = along.clone().normalize();
  for (const [o, d] of rays) for (const [s, h] of [[-1, -0.002], [-1, th], [1, th], [1, -0.002]]) { const q = surfaceAt(f, o.clone().addScaledVector(a, (s * w) / 2), d, h); pos.push(q.x, q.y, q.z); }
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let j = 0; j < 3; j++) { const p = i * 4 + j, q = ((i + 1) % n) * 4 + j; ix.push(p, q, p + 1, p + 1, q, q + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(ix);
  // (wind it outward whichever way the rays ran round)
  const p = new THREE.Vector3(pos[3], pos[4], pos[5]), q = new THREE.Vector3(pos[6], pos[7], pos[8]), r = new THREE.Vector3(pos[15], pos[16], pos[17]);
  if (r.sub(p).cross(q.sub(p)).dot(rays[0][1]) < 0) for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  g.setIndex(ix);
  const o = g.toNonIndexed();
  o.computeVertexNormals();
  return o;
}
/** rays out of the axis a-b at part t, all round */
export function round(a: V3, b: V3, t: number, n = 28): { rays: [V3, V3][]; axis: V3 } {
  const axis = b.clone().sub(a).normalize(), u = P(1, 0, 0).addScaledVector(axis, -axis.x).normalize(), v = axis.clone().cross(u), c = a.clone().lerp(b, t);
  return { axis, rays: Array.from({ length: n }, (_, i): [V3, V3] => { const q = (i / n) * Math.PI * 2; return [c, u.clone().multiplyScalar(Math.cos(q)).addScaledVector(v, Math.sin(q))]; }) };
}

// ---------------------------------------------------------------------------
// the parts
// ---------------------------------------------------------------------------

/** where the glove ends at the wrist, in the hand's own frame (grip radius r) */
export const wristOf = (r: number): V3 => P(r + 0.043, -0.04, r + 0.072);

/**
 * A right hand in a flying glove closed round an upright grip of radius r at the origin. The back of the hand faces right and aft (+x, +z),
 * the fingers go round the front (-z), the first one on the trigger, the thumb lies along the left, by the head of the grip.
 */
function handField(r: number): Field {
  const R = r + 0.0098, C = (a: number, h: number, q: number) => P(Math.cos(a) * q, h, Math.sin(a) * q), W = wristOf(r), parts: [Field, number][] = [];
  // the bones of the back of the hand fan out from the wrist to the knuckles
  const row = [0.031, 0.0105, -0.01, -0.0295], size = [1, 1.03, 1, 0.93], back = W.clone().multiplyScalar(0.9);
  const crease = (p: Beside) => -0.0005 * (on(p.t, 0.92, 1.1, 0.06) + on(p.t, -0.1, 0.06, 0.05));
  const knuckles: V3[] = [];
  row.forEach((h, i) => {
    const k = size[i], j0 = C(0.62 - i * 0.03, h, R + 0.0105), first = i === 0;
    knuckles.push(j0);
    const j1 = C(-0.48, h - 0.001, R + 0.0045), j2 = C(first ? -1.22 : -1.42, h - (first ? 0.001 : 0.003), R + (first ? 0.0035 : 0.0012)), j3 = C(first ? -1.85 : -2.32, h - (first ? 0.003 : 0.004), R + (first ? 0.0015 : 0));
    const f0 = bone(j0, j1, [[0, 0.0124 * k], [0.5, 0.0115 * k], [1, 0.0114 * k]], crease), f1 = bone(j1, j2, [[0, 0.0114 * k], [0.5, 0.0108 * k], [1, 0.0108 * k]], crease), f2 = bone(j2, j3, [[0, 0.0108 * k], [0.6, 0.0104 * k], [1, 0.0099 * k]]);
    parts.push([(x, y, z) => melt(melt(f0(x, y, z), f1(x, y, z), 0.009), f2(x, y, z), 0.008), 0.0042]);
  });
  const hand: Field[] = knuckles.map((k, i) => bone(back.clone().add(P(0, 0.012 - i * 0.008, 0)), k, [[0, 0.021], [0.5, 0.0172], [1, 0.0126 * size[i]]]));
  // the palm's pads: under the little finger's side, and the ball of the thumb
  hand.push(bone(P(W.x * 0.72, -0.03, W.z * 0.74), C(0.9, -0.016, R + 0.006), [[0, 0.021], [1, 0.016]]), bone(P(W.x * 0.66, -0.016, W.z * 0.78), C(1.55, 0.008, R + 0.0075), [[0, 0.0215], [0.6, 0.0195], [1, 0.0158]]));
  const t0 = C(1.55, 0.008, R + 0.0075), t1 = C(2.15, 0.031, R + 0.0052), t2 = C(2.75, 0.043, R + 0.0042), t3 = C(3.25, 0.049, R + 0.0034);
  const thumb = [bone(t0, t1, [[0, 0.0158], [0.5, 0.0142], [1, 0.0137]], crease), bone(t1, t2, [[0, 0.0137], [0.5, 0.0127], [1, 0.0125]], crease), bone(t2, t3, [[0, 0.0125], [0.6, 0.0121], [1, 0.0111]])];
  // the glove's wrist: gathered, then its loose cuff
  const arm = W.clone().sub(back).normalize(), w0 = back.clone().addScaledVector(arm, -0.012), w1 = W.clone().addScaledVector(arm, 0.03);
  const wrist = bone(w0, w1, [[0, 0.0275], [0.3, 0.0288], [0.55, 0.0305], [1, 0.0345]], (p) => 0.0006 * Math.sin(p.s * 560 + 0.8 * Math.sin(Math.atan2(p.v, p.u) * 2)) * on(p.t, 0.2, 0.62, 0.12) + 0.0014 * on(p.t, 0.9, 1.2, 0.03));
  return (x, y, z) => {
    let b = 1;
    for (const f of hand) b = melt(b, f(x, y, z), 0.024);
    b = melt(b, wrist(x, y, z), 0.024);
    let d = 1;
    for (const [f, k] of parts) d = melt(d, f(x, y, z), k);
    d = melt(d, b, 0.013);
    let t = melt(thumb[0](x, y, z), thumb[1](x, y, z), 0.01);
    t = melt(t, thumb[2](x, y, z), 0.009);
    // (pressed flat where it lies on the grip)
    return Math.max(melt(d, t, 0.011), r - 0.0015 - Math.sqrt(x * x + z * z));
  };
}

const made = new Map<string, THREE.BufferGeometry>();
/** each shape is made once and copied for every jet that needs it */
const once = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => { let g = made.get(key); if (!g) made.set(key, (g = make())); return g.clone(); };

export function handShape(r: number, cell = 0.0048): THREE.BufferGeometry {
  return once(`hand ${r} ${cell}`, () => { const W = wristOf(r); return skin(handField(r), P(-r - 0.034, -0.09, -r - 0.034), P(W.x + 0.055, 0.075, W.z + 0.06), cell, 0.0007); });
}

/** A sleeve along +y: the upper arm (shoulder at 0, elbow at len) or the forearm (elbow at 0, its cuff at len). */
function sleeveField(len: number, fore: boolean, k: number, seed: number): Field {
  const o = P(0, 0, 0), e = P(0, len, 0);
  if (!fore) return bone(o, e, [[0, 0.061 * k], [0.25, 0.0585 * k], [0.55, 0.0525 * k], [0.85, 0.0485 * k], [1, 0.0475 * k]], folds(len, 15, 0.0085, seed, (t) => 0.12 + 0.88 * Math.max(step(0.55, 0.95, t), 1 - step(0.05, 0.3, t))));
  const cloth = folds(len, 14, 0.0075, seed, (t) => 0.1 + 0.9 * Math.max(1 - step(0.1, 0.45, t), on(t, 0.72, 0.86, 0.08)));
  return bone(o, e, [[0, 0.0475 * k], [0.22, 0.0495 * k], [0.55, 0.0435 * k], [0.85, 0.0375 * k], [1, 0.0365 * k]], (p) => cloth(p) * (1 - step(0.86, 0.91, p.t)) + 0.0022 * on(p.t, 0.9, 1.2, 0.012) - 0.0012 * on(p.t, 0.945, 0.955, 0.006));
}
export const sleeve = (len: number, fore: boolean, cell = 0.011, k = 1, seed = 1): THREE.BufferGeometry =>
  once(`sleeve ${len} ${fore} ${cell} ${k} ${seed}`, () => skin(sleeveField(len, fore, k, seed), P(-0.085, -0.075, -0.085), P(0.085, len + 0.06, 0.085), cell));

/** the joints of a sitting pilot; the left side's x is turned round */
export interface Joints { hip: V3; knee: V3; ankle: V3; shoulder: V3; neck: V3; pelvis: V3; chest: V3 }

/** The trousers, both legs from the seat to the boots' tops, with the anti-g suit's bladders and pockets over them (`suit`: a pressure suit, plain). */
export function legsField(J: Joints, plain = false): Field {
  const mk = (seed: number) => {
    const back = J.knee.clone().sub(J.hip).cross(P(1, 0, 0)).normalize(), down = back.y > 0 ? back.clone().negate() : back;
    const LT = J.hip.distanceTo(J.knee), LS = J.knee.distanceTo(J.ankle);
    const fT = folds(LT, 20, plain ? 0.0085 : 0.0095, seed, (t) => 0.14 + 0.86 * Math.max(1 - step(0.1, 0.35, t), step(0.72, 0.98, t)));
    const fS = folds(LS, 20, plain ? 0.008 : 0.0088, seed + 4, (t) => 0.12 + 0.88 * Math.max(1 - step(0.02, 0.22, t), step(0.66, 0.95, t)));
    // (v points up from the thigh and ahead of the shin: a pocket lies on the shin, the bladders' quilting on both)
    const quilt = (p: Beside, a: number, b: number, L: number) => { const w = on(p.t, a, b, 0.025); void L; return w * 0.0035; };
    const box = (s: number, u: number, hs: number, hu: number) => on(s, -hs, hs, 0.009) * on(u, -hu, hu, 0.009);
    const thigh = bone(J.hip, J.knee, [[0, 0.093], [0.2, 0.0895], [0.55, 0.0775], [0.85, 0.0655], [1, 0.063]], plain ? fT : (p) => fT(p) + quilt(p, 0.16, 0.78, LT));
    const shin = bone(J.knee, J.ankle, [[0, 0.0605], [0.28, 0.0595], [0.6, 0.0515], [0.85, 0.046], [1, 0.05]], plain ? fS : (p) => fS(p) + quilt(p, 0.14, 0.66, LS) + step(0.008, 0.03, p.v) * (0.01 * box(p.s - LS * 0.34, p.u, 0.056, 0.031) + 0.003 * box(p.s - LS * 0.34 + 0.034, p.u, 0.02, 0.031)));
    const calf = bone(J.knee.clone().lerp(J.ankle, 0.12).addScaledVector(down, 0.012), J.knee.clone().lerp(J.ankle, 0.5).addScaledVector(down, 0.008), [[0, 0.05], [0.4, 0.058], [1, 0.045]]);
    const cap = bone(J.knee.clone().addScaledVector(down, -0.008), J.knee.clone().addScaledVector(down, -0.004).lerp(J.ankle, 0.06), [[0, 0.0585], [1, 0.0565]], folds(0.05, 5, 0.005, seed + 9, () => 1));
    return (x: number, y: number, z: number) => melt(melt(melt(thigh(x, y, z), shin(x, y, z), 0.03), calf(x, y, z), 0.03), cap(x, y, z), 0.02);
  };
  const R = mk(1.3), L = mk(3.1), seat = bone(P(-J.hip.x * 0.62, J.hip.y + 0.012, J.hip.z + 0.025), P(J.hip.x * 0.62, J.hip.y + 0.012, J.hip.z + 0.025), [[0, 0.098], [1, 0.098]]);
  return (x, y, z) => melt(x > 0 ? R(x, y, z) : L(-x, y, z), seat(x, y, z), 0.045);
}

/** The trunk: hips, belly, ribs, shoulders and the collar, in a loose flying suit (`smooth`: without its folds, for what is worn over it). */
export function trunkField(J: Joints, smooth = false): Field {
  const s = J.shoulder, c = J.chest, p = J.pelvis;
  const cloth = (f: (p: Beside) => number) => (smooth ? undefined : f);
  const parts: [Field, number][] = [
    [bone(p.clone().add(P(-0.07, 0, 0)), p.clone().add(P(0.07, 0, 0)), [[0, 0.1], [1, 0.1]]), 0.05],
    [bone(p.clone().add(P(0, 0.02, 0)), c, [[0, 0.108], [0.45, 0.11], [1, 0.112]], cloth(folds(0.33, 16, 0.011, 2.2, (t) => 1 - step(0.5, 0.95, t)))), 0.06],
    [bone(c.clone().add(P(-0.088, 0.015, 0.008)), c.clone().add(P(0.088, 0.015, 0.008)), [[0, 0.1], [0.5, 0.101], [1, 0.1]]), 0.06],
    [bone(c.clone().add(P(-0.088, 0.075, 0.008)), c.clone().add(P(0.088, 0.075, 0.008)), [[0, 0.094], [1, 0.094]]), 0.06],
    // (a man's sides run nearly straight down from the ribs)
    [bone(P(-0.07, p.y + 0.085, p.z), P(0.07, p.y + 0.085, p.z), [[0, 0.101], [1, 0.101]]), 0.06],
    [bone(P(-0.08, (p.y + c.y) / 2 + 0.03, (p.z + c.z) / 2), P(0.08, (p.y + c.y) / 2 + 0.03, (p.z + c.z) / 2), [[0, 0.101], [1, 0.101]], cloth(folds(0.11, 5, 0.007, 4, () => 1))), 0.06],
    // the muscle from the neck to each shoulder, and the shoulder's round
    [bone(P(0.03, J.neck.y - 0.035, J.neck.z + 0.008), P(s.x - 0.01, s.y + 0.004, s.z), [[0, 0.064], [0.6, 0.061], [1, 0.0665]], cloth(folds(0.18, 7, 0.007, 5, (t) => t))), 0.05],
    [bone(P(-0.03, J.neck.y - 0.035, J.neck.z + 0.008), P(-s.x + 0.01, s.y + 0.004, s.z), [[0, 0.064], [0.6, 0.061], [1, 0.0665]], cloth(folds(0.18, 7, 0.007, 7, (t) => t))), 0.05],
    [bone(P(0, J.neck.y - 0.05, J.neck.z + 0.006), J.neck, [[0, 0.072], [0.7, 0.0665], [1, 0.0685]], (q) => 0.0035 * on(q.t, 0.62, 1.2, 0.08)), 0.03],
  ];
  return (x, y, z) => { let d = 1; for (const [g, k] of parts) d = melt(d, g(x, y, z), k); return d; };
}

/** The survival vest over the trunk: a padded shell open down the middle, its pockets, and the life vest's collar over the shoulders. */
export function vestField(J: Joints): Field {
  const body = trunkField(J, true), c = J.chest, lo = c.y - 0.225, hi = J.shoulder.y + 0.055, lobes = [-1, 1].map((s) => bone(P(s * 0.062, c.y + 0.035, c.z - 0.104), P(s * 0.1, J.shoulder.y + 0.045, J.shoulder.z - 0.045), [[0, 0.021], [0.5, 0.027], [1, 0.03]])), behind = [-1, 1].map((s) => bone(P(s * 0.1, J.shoulder.y + 0.045, J.shoulder.z - 0.045), P(s * 0.075, J.shoulder.y + 0.01, J.shoulder.z + 0.085), [[0, 0.033], [1, 0.03]]));
  return (x, y, z) => {
    const ax = Math.abs(x), front = z < c.z ? 1 : 0;
    const pocket = front * on(ax, 0.052, 0.122, 0.011) * (on(y, c.y - 0.198, c.y - 0.112, 0.011) * 0.013 + on(y, c.y - 0.142, c.y - 0.112, 0.008) * 0.004);
    const d = body(x, y, z) - 0.021 - pocket + front * 0.007 * (1 - step(0.004, 0.014, ax));
    // (cut off at its hem and the arm holes)
    let v = -melt(melt(-d, y - lo, 0.016), melt(hi - y, 0.24 - 0.55 * Math.max(0, y - c.y) - ax, 0.03), 0.016);
    for (const l of lobes) v = melt(v, l(x, y, z), 0.014);
    for (const l of behind) v = melt(v, l(x, y, z), 0.02);
    return v;
  };
}

/** A laced flying boot, its ankle at the origin, the toe towards -z and the sole level. */
function bootField(): Field {
  const shaft = bone(P(0, -0.012, 0.012), P(0, 0.115, 0.03), [[0, 0.046], [0.4, 0.047], [0.9, 0.055], [1, 0.056]], folds(0.13, 7, 0.0055, 2, (t) => 1 - step(0.5, 0.9, t)));
  const heel = bone(P(0, -0.052, 0.03), P(0, -0.02, 0.02), [[0, 0.034], [1, 0.041]]), foot = bone(P(0, -0.036, 0.005), P(0.003, -0.056, -0.12), [[0, 0.045], [0.5, 0.0385], [1, 0.0345]]);
  const ball = bone(P(-0.016, -0.06, -0.115), P(0.018, -0.06, -0.12), [[0, 0.029], [1, 0.029]]), toe = bone(P(-0.008, -0.061, -0.165), P(0.012, -0.061, -0.165), [[0, 0.0285], [1, 0.0275]], undefined, P(0, 1, 0));
  return (x, y, z) => {
    let d = melt(melt(heel(x, y, z), shaft(x, y, z), 0.03), foot(x, y, z), 0.03);
    d = melt(melt(d, ball(x, y, z), 0.025), toe(x, y, z), 0.03);
    // the toe cap's seam, the tongue between the lacing's edges
    d += 0.0012 * on(z, -0.139, -0.134, 0.0025) - 0.002 * on(Math.abs(x), 0.014, 0.024, 0.003) * (y > -0.045 && z < 0.0 && z > -0.118 ? 1 : 0);
    // the sole: everything below the welt a little wider, cut flat, with an instep before the heel
    const flat = -0.088 + 0.007 * on(z, -0.03, 0.004, 0.006), welt = -melt(-(d - 0.0045), -(y + 0.072), 0.004);
    return -melt(-Math.min(d, welt), y - flat, 0.006);
  };
}
export const boot = (cell = 0.0118): THREE.BufferGeometry => once(`boot ${cell}`, () => skin(bootField(), P(-0.075, -0.1, -0.215), P(0.075, 0.185, 0.1), cell, 0.0009));

/** the whole trousers, trunk or vest as one shape; `key` names these joints */
export const legs = (key: string, J: Joints, cell = 0.0165, plain = false): THREE.BufferGeometry =>
  once(`legs ${key} ${cell} ${plain}`, () => { const x = J.knee.x + 0.12; return skin(legsField(J, plain), P(-x, J.ankle.y - 0.07, Math.min(J.ankle.z, J.knee.z) - 0.09), P(x, Math.max(J.hip.y, J.knee.y) + 0.13, J.hip.z + 0.14), cell); });
export const trunk = (key: string, J: Joints, cell = 0.018): THREE.BufferGeometry =>
  once(`trunk ${key} ${cell}`, () => { const f = trunkField(J), v = vestField(J); return skin(f, P(-J.shoulder.x - 0.08, J.pelvis.y - 0.12, Math.min(J.chest.z, J.pelvis.z, J.neck.z) - 0.15), P(J.shoulder.x + 0.08, J.neck.y + 0.08, Math.max(J.chest.z, J.pelvis.z, J.neck.z) + 0.15), cell, undefined, (x, y, z) => v(x, y, z) < -0.0015 || z > Math.max(J.chest.z, J.pelvis.z) + 0.06); });
export const vest = (key: string, J: Joints, cell = 0.0125): THREE.BufferGeometry =>
  once(`vest ${key} ${cell}`, () => skin(vestField(J), P(-J.shoulder.x - 0.06, J.chest.y - 0.25, J.chest.z - 0.2), P(J.shoulder.x + 0.06, J.shoulder.y + 0.1, J.chest.z + 0.18), cell, undefined, (_x, y, z) => z > J.chest.z + 0.07 && y < J.shoulder.y));

/** The harness, every strap lying on the suit: over the shoulders and down the chest, across the chest, over the lap; `at` are its fittings. */
export function harness(J: Joints, plain = false, th = 0.0035): { webs: THREE.BufferGeometry[]; lap: V3; chest: V3[]; hips: V3[]; lock: V3; ends: V3[] } {
  const body = trunkField(J), leg = legsField(J, plain), coat = vestField(J), both: Field = (x, y, z) => Math.min(body(x, y, z), leg(x, y, z)), chest: Field = (x, y, z) => Math.min(body(x, y, z), coat(x, y, z));
  const webs: THREE.BufferGeometry[] = [], rings: V3[] = [], hips: V3[] = [], ends: V3[] = [], c = J.chest, m = (a: number, b: number, t: number) => a + (b - a) * t;
  for (const s of [-1, 1]) {
    const over: [V3, V3][] = [];
    for (let k = 0; k <= 20; k++) { const a = m(2.1, 0.15, k / 20); over.push([P(s * m(0.092, 0.084, k / 20), c.y + 0.06, c.z), P(0, Math.sin(a), -Math.cos(a))]); }
    for (let k = 1; k <= 9; k++) over.push([P(s * m(0.084, 0.07, k / 9), c.y + 0.06 - k * 0.031, c.z), P(0, 0, -1)]);
    webs.push(girdle(chest, over, 0.042, P(1, 0, 0), th, false));
    for (const y of [0.01, -0.13]) rings.push(surfaceAt(chest, P(s * 0.082, c.y + y, c.z), P(0, 0, -1), th + 0.0025));
  }
  webs.push(girdle(chest, Array.from({ length: 11 }, (_, k): [V3, V3] => [P((k - 5) * 0.017, c.y - 0.035, c.z), P(0, 0, -1)]), 0.03, P(0, 1, 0), th, false));
  const lap = P(0, 0.72, -0.69).normalize(), from = (x: number) => P(x, J.pelvis.y + 0.005, J.pelvis.z - 0.01), across = Array.from({ length: 23 }, (_, k): [V3, V3] => [from((k - 11) * 0.0178), lap]);
  webs.push(girdle(both, across, 0.046, P(0, 0.69, 0.72), th, false));
  for (const s of [-1, 1]) { ends.push(surfaceAt(both, from(s * 0.1958), lap, 0.002)); hips.push(surfaceAt(both, from(s * 0.1), lap, th + 0.0035)); }
  return { webs, lap, chest: rings, hips, lock: surfaceAt(both, from(0), lap, th + 0.0025), ends };
}

/** A man's head and neck from the middle of his helmet: a broad jaw and chin, cheekbones, brow, nose, the neck's two cords. */
export function faceField(): Field {
  const parts: [Field, number][] = [
    [bone(P(0, 0.005, 0.03), P(0, -0.02, -0.022), [[0, 0.092], [1, 0.084]]), 0.03],
    [bone(P(0, -0.2, 0.02), P(0, -0.07, 0.014), [[0, 0.066], [1, 0.063]]), 0.03],
    [bone(P(-0.034, 0.004, -0.088), P(0.034, 0.004, -0.088), [[0, 0.015], [1, 0.015]]), 0.02],
    [bone(P(-0.015, -0.131, -0.083), P(0.015, -0.131, -0.083), [[0, 0.0235], [1, 0.0235]]), 0.03],
    [bone(P(0, -0.085, -0.03), P(0, -0.1, -0.066), [[0, 0.055], [1, 0.042]]), 0.035],
    [bone(P(0, -0.03, -0.106), P(0, -0.068, -0.122), [[0, 0.008], [1, 0.0125]]), 0.012],
    [bone(P(0, -0.142, -0.036), P(0, -0.158, -0.038), [[0, 0.013], [1, 0.011]]), 0.02],
  ];
  for (const s of [-1, 1]) parts.push(
    [bone(P(s * 0.06, -0.068, 0.006), P(s * 0.056, -0.105, -0.016), [[0, 0.019], [1, 0.021]]), 0.025],
    [bone(P(s * 0.056, -0.105, -0.016), P(s * 0.02, -0.131, -0.08), [[0, 0.021], [1, 0.021]]), 0.025],
    [bone(P(s * 0.05, -0.045, -0.066), P(s * 0.063, -0.045, -0.035), [[0, 0.021], [1, 0.019]]), 0.025],
    [bone(P(s * 0.056, -0.08, 0.026), P(s * 0.018, -0.19, -0.034), [[0, 0.015], [1, 0.013]]), 0.022],
  );
  return (x, y, z) => { let d = 1; for (const [g, k] of parts) d = melt(d, g(x, y, z), k); return d; };
}
export const face = (cell = 0.0095): THREE.BufferGeometry => once(`face ${cell}`, () => skin(faceField(), P(-0.1, -0.215, -0.15), P(0.1, 0.06, 0.13), cell, 0.0012, (_x, y, z) => y < -0.205 || (z > 0.03 && y > -0.05)));

/** The helmet below its painted crown, from its middle: one shell with the ear cups swelling out of it, open at the face, its edge rolled. */
export const helmetLower = (cell = 0.0095): THREE.BufferGeometry => once(`helmet ${cell}`, () => {
  const egg = (x: number, y: number, z: number, a: number, b: number, c: number) => { const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c)); return k1 ? (k0 * (k0 - 1)) / k1 : -a; };
  return skin((x, y, z) => {
    const ax = Math.abs(x), out = melt(egg(x, y, z, 0.1275, 0.1415, 0.1495), egg(ax - 0.1, y + 0.062, z - 0.008, 0.043, 0.054, 0.056), 0.02), wall = Math.max(out, -(egg(x, y, z, 0.102, 0.116, 0.124)));
    // the opening for the face runs back below the ears' front; the rim under the ears and the neck is level
    const open = z + 0.03 - 0.5 * (y + 0.06), cut = melt(open, y + 0.128, 0.03);
    return -melt(-wall, cut, 0.01);
  }, P(-0.16, -0.15, -0.17), P(0.16, 0.012, 0.17), cell, 0.001, (_x, y) => y > 0.006);
});

/** the same shape for the left side: x turned round, the faces still outward */
export function mirrored(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const o = g.clone();
  for (const k of ['position', 'normal']) { const a = o.attributes[k]; for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i)); }
  const ix = o.index!;
  for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); }
  return o;
}

/** Turns and stretches a two-bone arm from shoulder to wrist, the elbow towards `pole`; both bones run along their own +y. */
export function poseArm(upper: THREE.Object3D, fore: THREE.Object3D, shoulder: V3, wrist: V3, l1: number, l2: number, pole: V3): void {
  const d = _a.subVectors(wrist, shoulder), full = d.length() || 1e-6;
  d.divideScalar(full);
  const k = Math.max(1, full / ((l1 + l2) * 0.995)), a1 = l1 * k, a2 = l2 * k, a = (a1 * a1 - a2 * a2 + full * full) / (2 * full), h = Math.sqrt(Math.max(0, a1 * a1 - a * a));
  _b.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  const e = _c.copy(shoulder).addScaledVector(d, a).addScaledVector(_b, h);
  upper.position.copy(shoulder);
  upper.quaternion.setFromUnitVectors(UP, _b.subVectors(e, shoulder).normalize());
  fore.position.copy(e);
  fore.quaternion.setFromUnitVectors(UP, _b.subVectors(wrist, e).normalize());
  upper.scale.set(1, k, 1);
  fore.scale.set(1, k, 1);
}
const UP = P(0, 1, 0), _a = P(0, 0, 0), _b = P(0, 0, 0), _c = P(0, 0, 0);
