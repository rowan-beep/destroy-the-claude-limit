// The F-35A's parts that stand off the skin: the EOTS's faceted window under the chin with the sensor in it, the six cameras' windows, the
// two air-data probes, the boxy air inlet on the right shoulder (the left one has the gun's bulge instead: f35aSkin.ts), the hook's housing,
// the scoops under the wing roots, the cooling air's outlet under the left side, lamps and formation strips.
//
// Placed and sized on the 3D model named in f35aShape.ts (measured in its viewer; none of its mesh, textures or artwork is used).
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, strip, rod, mirror, curve, skinRings } from './kit';
import { partMaterials } from './parts';
import { below, cut } from './f16Gear';
import { sheet, skinX, skinY, wingAt, ROOT, finPoint, finDepth } from './f35aShape';

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** the underside at x, z: the body's, or the wing's outside its root */
const under = (x: number, z: number) => (Math.abs(x) < ROOT ? skinY(x, z, false) : wingAt(Math.abs(x), z)[0]);

/** how far out the fin's outer face is at y, z */
const finOut = (y: number, z: number) => finPoint(y, finDepth(y, z))[1][0];

/** a flat outline laid on the skin: `at` gives the place of each of its points; it faces along `out` */
export function decal(o: P2[], at: (a: number, b: number) => THREE.Vector3, out: THREE.Vector3, lift = 0.004, sub = 6): Geo {
  const edge = o.flatMap((p, i) => { const q = o[(i + 1) % o.length]; return range(sub, (k): P2 => [mix(p[0], q[0], k / sub), mix(p[1], q[1], k / sub)]); });
  const c: P2 = [o.reduce((s, p) => s + p[0], 0) / o.length, o.reduce((s, p) => s + p[1], 0) / o.length], R = 5, pos: number[] = [], idx: number[] = [], n = edge.length;
  const put = (a: number, b: number) => { const p = at(a, b); pos.push(p.x, p.y, p.z); };
  put(...c);
  for (let r = 1; r <= R; r++) for (const e of edge) put(mix(c[0], e[0], r / R), mix(c[1], e[1], r / R));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    idx.push(0, 1 + i, 1 + j);
    for (let r = 0; r + 1 < R; r++) { const a = 1 + r * n; idx.push(a + i, a + n + i, a + n + j, a + i, a + n + j, a + j); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const N = g.attributes.normal as THREE.BufferAttribute;
  if (N.getX(0) * out.x + N.getY(0) * out.y + N.getZ(0) * out.z < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); g.computeVertexNormals(); }
  const P = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * lift, P.getY(i) + N.getY(i) * lift, P.getZ(i) + N.getZ(i) * lift);
  return g;
}
const onTop = (x: number, z: number) => V(x, skinY(x, z, true), z), onBelly = (x: number, z: number) => V(x, skinY(x, z, false), z), onSide = (s: number) => (z: number, y: number) => {
  // (ahead of the cowl's first ring the lip runs on along the same line)
  const a = -3.19, b = -3.1;
  return V(s * (z > a || y > 0 || z < -4 ? skinX(y, z) : skinX(y, a) + ((skinX(y, b) - skinX(y, a)) * (z - a)) / (b - a)), y, z);
};
/** a regular hexagon, two of its corners along the first direction */
const hex = (a: number, b: number, r: number): P2[] => range(6, (k): P2 => [a + Math.cos((k * Math.PI) / 3) * r, b + Math.sin((k * Math.PI) / 3) * r]);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0);

/** a smooth lesser of two (their crease rounded over `r`) */
const least = (a: number, b: number, r = 0.007) => { const k = Math.max(0, r - Math.abs(a - b)) / r; return Math.min(a, b) - (k * k * r) / 4; };
const ease = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

/** the camera housing on the back: the spine's hump, ended by a flat face that slopes down to the rear and turns outward at its sides */
const Z_TOP = [-1.77, -1.47], Z_LOW = [-1.97, -1.08], X_BOX = 0.225;
export function backY(x: number, z: number): number {
  const [z0, z1] = Z_TOP, a = Math.abs(x);
  if (z <= z0 || z >= z1 || a >= X_BOX) return skinY(x, z, true);
  const base = (q: number) => skinY(x, z1, true) - 0.0275 * (q - z1), h = skinY(x, z0, true) - base(z0);
  return mix(base(z) + Math.max(0, least(h, (-1.562 - 0.2 * Math.max(0, a - 0.06) - z) * 0.65)), skinY(x, z, true), Math.max(ease(0.17, X_BOX, a), ease(-1.5, z1, z)));
}
/** the one under the belly: a low ridge with a sloping face at each end */
export function bellyY(x: number, z: number): number {
  const [z0, z1] = Z_LOW, a = Math.abs(x);
  if (z <= z0 || z >= z1 || a >= X_BOX) return skinY(x, z, false);
  const base = mix(skinY(x, z0, false), skinY(x, z1, false), (z - z0) / (z1 - z0));
  const h = least(least(Math.min(0.094, 0.11 - 0.56 * a) + (z + 1.5) * -0.004, (z + 1.876) * 0.67, 0.01), (-1.152 - z) * 0.8, 0.01);
  return mix(base - Math.max(0, h), skinY(x, z, false), ease(0.19, X_BOX, a));
}
/** put them on: the smooth skin there cut out, a finer piece laid in, lapped over the cut's edge */
function housings(hull: THREE.Mesh, body: Geo[]): void {
  for (const [at, [z0, z1], up] of [[backY, Z_TOP, 1], [bellyY, Z_LOW, -1]] as const) {
    const o = 0.003, w = X_BOX - o;
    cut(hull.geometry, [below(V(1, 0, 0), w), below(V(-1, 0, 0), w), below(V(0, 0, 1), z1 - o), below(V(0, 0, -1), -z0 - o), below(V(0, -up, 0), -0.75)]);
    const n = 72, m = Math.round((z1 - z0) / 0.006), zs = range(m + 1, (j) => mix(z0, z1, j / m)), xs = range(n + 1, (i) => mix(-X_BOX, X_BOX, i / n));
    body.push(sheet(zs.map((z) => xs.map((x): P3 => [x, at(x, z) + up * 0.0002, z])), up > 0));
  }
}

export function buildDetails35(v: AirframeVisual, skin: (g: Geo) => THREE.Mesh, hull: THREE.Mesh): void {
  const pm = partMaterials();
  const add = (g: Geo[], m: THREE.Material, shadow = true) => {
    const mesh = v.addMesh(join(g.map((q) => strip(q))), m, v.body, shadow);
    mesh.userData.detail = true;
    return mesh;
  };
  const two = (g: Geo): Geo[] => [g, mirror(g.clone())];
  const body: Geo[] = [], black: Geo[] = [], lens: Geo[] = [], plum: Geo[] = [], white: Geo[] = [], glow: Geo[] = [], tray: Geo[] = [], metal: Geo[] = [];

  eots(v, hull, add, body);
  housings(hull, body);

  // --- the cameras' windows (the DAS): ahead of the canopy, on the nose's sides, behind the step on the back, and two under the belly
  lens.push(decal([[-0.032, -6.437], [-0.11, -6.437], [-0.1, -6.386], [-0.048, -6.386]], onTop, UP));
  const back = (x: number, z: number) => V(x, backY(x, z), z), low = (x: number, z: number) => V(x, bellyY(x, z), z);
  lens.push(decal([[-0.036, -1.592], [0.036, -1.592], [0.025, -1.655], [-0.025, -1.655]], back, V(0, 0.7, 0.7)));
  lens.push(decal([[-0.043, -1.846], [0.043, -1.846], [0.03, -1.782], [-0.03, -1.782]], low, V(0, -0.7, -0.7)));
  lens.push(decal([[-0.043, -1.178], [0.043, -1.178], [0.03, -1.232], [-0.03, -1.232]], low, V(0, -0.7, 0.7)));
  for (const s of [1, -1]) {
    plum.push(decal([[-6.129, -0.189], [-6.084, -0.193], [-6.081, -0.26], [-6.145, -0.298], [-6.173, -0.26]], onSide(s), V(s, 0, 0)));
  }

  // --- lamps: ahead of the canopy, beside the step on the back, under the right intake, on the booms and behind the fins
  white.push(decal(hex(0.084, -6.407, 0.034), onTop, UP), decal(hex(0.965, -2.362, 0.036), onBelly, DOWN));
  for (const s of [1, -1]) {
    white.push(decal([[s * 0.078, -1.594], [s * 0.126, -1.604], [s * 0.112, -1.65], [s * 0.074, -1.642]], back, V(0, 0.7, 0.7)));
    white.push(decal(hex(s * 1.54, 5.35, 0.034), onBelly, DOWN));
    const at = (z: number, y: number) => { return V(s * finOut(y, z), y, z); };
    white.push(decal(hex(5.7, 0.218, 0.036), (z, y) => { let a = 0, b = 0.302; for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (finPoint(m, finDepth(m, z))[1][1] < y) a = m; else b = m; } return V(s * finOut(a, z), y, z); }, V(s, 0, 0), 0.008));
    // (the strips that glow for flying in formation: two along each intake, one up each fin's front)
    for (const [z0, z1] of [[-3.216, -2.896], [-2.744, -2.406]]) for (const [g, d, h] of [[glow, 0, 0.008], [tray, 0.007, 0.0035]] as const) g.push(decal([[z0 - d, -0.129 - d], [z1 + d, -0.129 - d], [z1 + d, -0.101 + d], [z0 - d, -0.101 + d]], onSide(s), V(s, 0, 0), h, 6));
    const up = (z: number, y: number) => { return V(s * finOut(y, z), y, z); }, le = (y: number) => 3.334 + 1.0248 * y;
    for (const [g, d, h] of [[glow, 0, 0.008], [tray, 0.007, 0.0035]] as const) g.push(decal([[le(0.95) + 0.21 - d, 0.95 - d], [le(0.95) + 0.25 + d, 0.95 - d], [le(1.5) + 0.25 + d, 1.5 + d], [le(1.5) + 0.21 - d, 1.5 + d]], up, V(s, 0.3, 0), h, 6));
  }

  // --- the two air-data probes: each a flat arm out of the skin that bends forward into a tube
  for (const s of [1, -1]) {
    const x0 = skinX(-0.385, -6.335), P = (d: number, y: number, z: number) => V(s * (x0 + d), y, z);
    const arm = range(9, (k): P3[] => { const t = k / 8, c = P(-0.012 + 0.062 * Math.sin((t * Math.PI) / 2), mix(-0.379, -0.412, t), mix(-6.335, -6.418, 1 - Math.cos((t * Math.PI) / 2))), a = mix(0.05, 0.013, t ** 0.7), b = mix(0.014, 0.011, t); return range(12, (i): P3 => { const u = (i / 12) * Math.PI * 2, w = (t * Math.PI) / 2; return [c.x - s * Math.sin(w) * Math.cos(u) * a * 0, c.y + Math.sin(u) * b, c.z + Math.cos(u) * a * Math.cos(w)].map((q, k2) => (k2 === 0 ? q + s * Math.sin(w) * Math.cos(u) * a : q)) as P3; }); });
    const g = strip(skinRings(arm, true, true, true));
    if (s < 0) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const q = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, q); } g.computeVertexNormals(); }
    body.push(g);
    metal.push(rod(P(0.05, -0.412, -6.405), P(0.052, -0.436, -6.52), 0.0125, 0.0105, 16), rod(P(0.052, -0.436, -6.52), P(0.0525, -0.4425, -6.556), 0.0105, 0.005, 16));
  }

  inlet(body, black);

  // --- the hook's housing, a long blister under the engine
  {
    const y0 = curve([[2.15, -1.068], [2.25, -1.0725], [2.35, -1.077], [2.5, -1.09], [2.6, -1.102], [2.8, -1.14], [3, -1.184], [3.2, -1.226], [3.32, -1.235], [3.42, -1.228], [3.6, -1.187], [3.8, -1.137], [4.1, -1.066], [4.4, -0.995], [4.6, -0.946], [4.7, -0.917], [4.8, -0.889]]);
    // (across it, how much of its height is left: where it is tall and where it is low)
    const tall = curve([[0, 1], [0.225, 0.99], [0.45, 0.95], [0.676, 0.84], [0.856, 0.49], [1, 0]]), flat = curve([[0, 1], [0.256, 0.97], [0.51, 0.86], [0.77, 0.5], [0.9, 0.18], [1, 0]]);
    const U = range(23, (i) => 1.04 * Math.sin(((i / 22) * 2 - 1) * Math.PI * 0.5 * 0.98) / Math.sin(Math.PI * 0.49));
    body.push(sheet(range(81, (j) => {
      const z = mix(2.2, 4.78, j / 80), d = Math.max(0, skinY(0, z, false) - y0(z)), t = Math.max(0, Math.min(1, (d - 0.04) / 0.12)), w = mix(0.195, 0.222, t);
      return U.map((u): P3 => { const a = Math.min(1, Math.abs(u)); return [u * w, skinY(u * w, z, false) - d * mix(flat(a), tall(a), t) + (Math.abs(u) > 1 || d < 0.001 ? 0.004 : 0), z]; });
    })));
  }

  scoops(body, black);
  outlet(body, black);

  skin(join(body.map((g) => strip(g))));
  add(black, new THREE.MeshStandardMaterial({ color: 0x131415, roughness: 0.75, metalness: 0.1 }));
  add(metal, new THREE.MeshStandardMaterial({ color: 0x9b9d9a, roughness: 0.35, metalness: 0.7 }));
  add(lens, new THREE.MeshStandardMaterial({ color: 0x131d30, roughness: 0.08, metalness: 0.55, envMapIntensity: 1.5 }), false);
  add(plum, new THREE.MeshStandardMaterial({ color: 0x2a1622, roughness: 0.08, metalness: 0.55, envMapIntensity: 1.5 }), false);
  add(white, new THREE.MeshStandardMaterial({ color: 0xd9dbd4, roughness: 0.25, metalness: 0.05, emissive: 0x20201c }), false);
  add(tray, new THREE.MeshStandardMaterial({ color: 0x33363a, roughness: 0.6 }), false);
  add(glow, pm.formation, false);

  // --- the lights that burn: red and green in the wingtips' leading edges, white on the fins, the strobe under the belly
  v.addNavLight(V(-5.33, wingAt(5.33, 2.35)[0], 2.05), 'red', 0.014);
  v.addNavLight(V(5.33, wingAt(5.33, 2.35)[0], 2.05), 'green', 0.014);
  v.addNavLight(V(0.965, skinY(0.965, -2.362, false) - 0.006, -2.362), 'strobe', 0.02);
  for (const s of [1, -1]) v.addNavLight(V(s * (finOut(0.225, 5.7) + 0.006), 0.225, 5.7), 'strobe', 0.02);
}

/** the EOTS: a window of flat panes in a thin frame under the chin, the skin over it cut open, the sensor's drum and mirrors inside */
function eots(v: AirframeVisual, hull: THREE.Mesh, add: (g: Geo[], m: THREE.Material, shadow?: boolean) => THREE.Mesh, body: Geo[]): void {
  const T = V(0, -0.556, -6.85), J = V(0, -0.68, -6.69), A = [1, -1].map((s) => V(s * 0.178, -0.594, -6.454)), B = [1, -1].map((s) => V(s * 0.146, -0.734, -6.322)), C = V(0, -0.746, -6.23), E = [1, -1].map((s) => V(s * 0.157, -0.655, -6.085)), F = V(0, -0.69, -6.055), G = [V(0.13, -0.64, -5.985), V(0, -0.657, -5.965), V(-0.13, -0.64, -5.985)];
  // the opening: a little inside the frame's foot
  const ring = [T, A[0], E[0], E[1], A[1]], m = V(0, 0, -6.4), planes = ring.map((a, i) => { const b = ring[(i + 1) % ring.length], n = V(b.z - a.z, 0, a.x - b.x).normalize(); if (n.dot(V(m.x - a.x, 0, m.z - a.z)) > 0) n.negate(); return below(n, n.x * a.x + n.z * a.z - 0.006); });
  cut(hull.geometry, [...planes, below(UP, -0.3)]);
  // the skirt: the skin turned down to the window's edge all round
  {
    const inn = [T, A[0], E[0], G[0], G[1], G[2], E[1], A[1]], c = V(0, 0, -6.4), n = inn.length, S = 8, K = 5, rows: P3[][] = range(K + 1, () => []);
    for (let i = 0; i < n * S; i++) {
      const a = inn[Math.floor(i / S)], b = inn[(Math.floor(i / S) + 1) % n], q = a.clone().lerp(b, (i % S) / S), d = V(q.x * 1.6, 0, q.z - c.z).normalize();
      for (let k = 0; k <= K; k++) { const t = k / K, x = q.x + d.x * 0.07 * t, z = q.z + d.z * 0.07 * t, s = skinY(x, z, false); rows[k].push([x, mix(s, Math.min(q.y, s), (1 - t) ** 2) + (k === K ? 0.003 : 0), z]); }
    }
    for (const r of rows) r.push(r[0]);
    // (facing down: which way round that is depends on the way round the window)
    const [p, q, r] = [rows[1][0], rows[1][1], rows[2][0]], up = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
    body.push(sheet(rows, up > 0));
  }
  // inside: a black tray with walls up to the skin
  {
    const o = ring.map((p) => V(p.x * 1.04, p.y, m.z + (p.z - m.z) * 1.02)), top = -0.5, pos: number[] = [], tri = (...q: THREE.Vector3[]) => q.forEach((p) => pos.push(p.x, p.y, p.z));
    o.forEach((a, i) => { const b = o[(i + 1) % o.length], a1 = V(a.x, top, a.z), b1 = V(b.x, top, b.z), c = V(0, top, m.z); tri(a, b, b1, a, b1, a1, a1, b1, c); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    add([g], new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.85, side: THREE.DoubleSide }), false);
  }
  // the frame
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r = 0.0062) => rod(a, b, r, r, 8), n0 = [0, 1].flatMap((i) => [bar(T, A[i], 0.007), bar(A[i], B[i]), bar(J, B[i]), bar(B[i], C), bar(B[i], E[i]), bar(A[i], E[i], 0.007), bar(E[i], F)]);
  const quad = (...p: THREE.Vector3[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p.flatMap((q) => q.toArray()), 3)); g.setIndex(p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]); g.computeVertexNormals(); return g; };
  // (its back edge closes against the skin with a plate)
  body.push(quad(E[0], F, G[1], G[0]), quad(F, E[1], G[2], G[1]));
  add([...n0, bar(T, J), bar(C, F), ...[T, J, C, F, ...A, ...B, ...E].map((p) => new THREE.SphereGeometry(0.0072, 8, 6).translate(p.x, p.y, p.z))], new THREE.MeshStandardMaterial({ color: 0x3f4245, roughness: 0.55, metalness: 0.2, side: THREE.DoubleSide }));
  // the panes
  const out = (g: Geo) => { const n = g.attributes.normal as THREE.BufferAttribute, p = g.attributes.position as THREE.BufferAttribute; const c = V(0, -0.6, -6.4), q = V(p.getX(0), p.getY(0), p.getZ(0)).sub(c); if (q.dot(V(n.getX(0), n.getY(0), n.getZ(0))) < 0) { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const k = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, k); } g.computeVertexNormals(); } return g; };
  add([0, 1].flatMap((i) => [quad(T, A[i], J), quad(J, A[i], B[i]), quad(J, B[i], C), quad(A[i], E[i], B[i]), quad(B[i], E[i], F, C)]).map(out), new THREE.MeshStandardMaterial({ color: 0x10181c, roughness: 0.06, metalness: 0.5, envMapIntensity: 1.5, transparent: true, opacity: 0.42, depthWrite: false }), false);
  // the sensor: a drum on a fork, its gold mirror and its silver plate; the small camera in the window's front
  const disc = (c: THREE.Vector3, r: number, t: number, d: THREE.Vector3) => rod(c.clone().addScaledVector(d, -t / 2), c.clone().addScaledVector(d, t / 2), r, r, 24), d1 = V(0.55, -0.6, -0.58).normalize(), d2 = V(-0.5, -0.7, -0.5).normalize();
  add([disc(V(0, -0.555, -6.38), 0.12, 0.11, UP), disc(V(0, -0.6, -6.4), 0.088, 0.05, V(0, -0.6, -0.8).normalize()), disc(V(0.03, -0.6, -6.14), 0.05, 0.09, UP), disc(V(0, -0.6, -6.77), 0.018, 0.05, UP)], new THREE.MeshStandardMaterial({ color: 0x25282a, roughness: 0.5, metalness: 0.4 }), false);
  add([disc(V(-0.045, -0.645, -6.42), 0.05, 0.012, d2)], new THREE.MeshStandardMaterial({ color: 0x9a6a3c, roughness: 0.25, metalness: 0.85 }), false);
  add([disc(V(0.055, -0.642, -6.4), 0.042, 0.012, d1), disc(V(0.03, -0.652, -6.14), 0.033, 0.01, UP), disc(V(0, -0.625, -6.77), 0.014, 0.006, UP)], new THREE.MeshStandardMaterial({ color: 0x9a9c9b, roughness: 0.35, metalness: 0.6 }), false);
}

/** the air inlet on the right shoulder: a box of flat faces that sinks into the slope behind it, open in front along a slanting line */
const BOX = {
  // its corners from the inner foot over the top to the outer foot, as x; their heights along the jet
  x: [1.355, 1.4, 1.45, 1.505, 1.55, 1.605, 1.645],
  y: [
    [[-2.5, 0], [-0.5, 0]],
    [[-2.4, 0.272], [-2.1, 0.275], [-1.8, 0.281], [-1.6, 0.287], [-1.4, 0.291], [-1, 0.292], [-0.5, 0.288]],
    [[-2.4, 0.281], [-2.1, 0.284], [-1.8, 0.28], [-1.4, 0.277], [-1, 0.271], [-0.5, 0.264]],
    [[-2.45, 0.275], [-2.1, 0.273], [-1.8, 0.267], [-1.4, 0.257], [-1, 0.25], [-0.5, 0.243]],
    [[-2.5, 0.255], [-2.1, 0.2545], [-1.8, 0.25], [-1.4, 0.241], [-1, 0.232], [-0.5, 0.2265]],
    [[-2.45, 0.205], [-2.1, 0.215], [-1.8, 0.221], [-1.4, 0.212], [-1, 0.203], [-0.5, 0.199]],
    [[-2.5, 0], [-0.5, 0]],
  ] as P2[][],
};
function inlet(body: Geo[], black: Geo[]): void {
  const n = BOX.x.length, y = BOX.y.map((k) => curve(k)), N = 40, Z1 = -0.6;
  // (the mouth's edge, straight in plan: its corner stands forward over the outer side)
  const lip = (x: number) => (x < 1.55 ? mix(-2.325, -2.475, (x - 1.36) / 0.19) : mix(-2.475, -2.385, (x - 1.55) / 0.09));
  // the box's own height: straight from corner to corner, running steeply down past the last ones; behind, it runs out into the skin
  const box = (x: number, z: number): number => {
    const q = BOX.x.slice(1, -1), h = q.map((_, i) => y[i + 1](z)), m = q.length - 1;
    const v = x <= q[0] ? h[0] - (q[0] - x) * 0.45 : x >= q[m] ? h[m] - (x - q[m]) * 3.1 : (() => { let i = 0; while (x > q[i + 1]) i++; return mix(h[i], h[i + 1], (x - q[i]) / (q[i + 1] - q[i])); })();
    return v;
  };
  // the greater of box and skin, their join rounded like a bead of sealant
  const top = (x: number, z: number): P3 => {
    const s = skinY(x, z, true), e = ease(-1.1, -0.66, z), r = 0.012, h = mix(box(x, z), s - 0.01, e), k = Math.max(0, r - Math.abs(h - s)) / r;
    return [x, Math.max(h, s) + (k * k * r) / 4 + 0.0015, z];
  };
  // (each face on its own, so its edges stay sharp and its flats flat)
  const bands: [number, number, number][] = [[1.3, 1.4, 14], ...BOX.x.slice(1, -2).map((x, i): [number, number, number] => [x, BOX.x[i + 2], 3]), [1.605, 1.7, 18]];
  for (const [x0, x1, c] of bands) {
    const xs = range(c + 1, (i) => mix(x0, x1, i / c)), z0 = (x: number) => (x < 1.36 || x > 1.64 ? (x < 1.36 ? -2.325 : -2.385) : lip(x));
    const g = sheet(range(N + 1, (j) => xs.map((x) => top(x, mix(z0(x), Z1, j / N)))), true), p = g.attributes.position as THREE.BufferAttribute;
    // (its rim tucked under the skin, the light on it left as it was)
    g.computeVertexNormals();
    const nn = g.attributes.normal as THREE.BufferAttribute, q = V(0, 0, 0), D = 0.03;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), rim = Math.max(1 - ease(1.3, 1.35, x), ease(1.655, 1.685, x), ease(-0.85, -0.66, z));
      if (rim > 0) { q.set((skinY(x - D, z, true) - skinY(Math.min(x + D, 1.7), z, true)) / (Math.min(x + D, 1.7) - x + D), 1, (skinY(x, z - D, true) - skinY(x, z + D, true)) / (2 * D)).normalize().multiplyScalar(rim).addScaledVector(V(nn.getX(i), nn.getY(i), nn.getZ(i)), 1 - rim).normalize(); nn.setXYZ(i, q.x, q.y, q.z); }
      p.setY(i, p.getY(i) - 0.004 * Math.max(1 - ease(1.3, 1.325, x), ease(1.675, 1.7, x), ease(-0.64, Z1, z)));
    }
    body.push(g);
  }
  // the lip's thickness and the lining behind it
  const at = (i: number, z: number, d: number): P3 => { const x = BOX.x[i], s = skinY(x, z, true); return i === 0 ? [1.372 + d, s - 0.006, z] : i === n - 1 ? [1.64 - d * 0.6, s - 0.006, z] : [i === n - 2 ? x - d : x, Math.max(Math.min(y[i](z), top(x, z)[1]) + 0.0015 - d, s - 0.006), z]; };
  const faces = (r: P3[][], turn: boolean) => range(n - 1, (i) => sheet(r.map((q) => [q[i], q[i + 1]]), turn));
  const Z = BOX.x.map((x, i) => lip(i === 0 ? 1.372 : i === n - 1 ? 1.64 : x)), out = range(n, (i): P3 => at(i, Z[i], 0)), inn = range(7, (j) => range(n, (i): P3 => at(i, Z[i] + (j / 6) * 0.42, 0.007)));
  body.push(...faces([out, inn[0]], false));
  black.push(...faces(inn, false));
  const floor = range(5, (j): P3[] => range(7, (i): P3 => { const x = mix(1.398, 1.632, i / 6), z = lip(x) + 0.03 + (j / 4) * 0.36; return [x, skinY(x, z, true) + 0.006, z]; }));
  black.push(sheet(floor, true), sheet([inn[6], range(n, (i): P3 => [inn[6][i][0], skinY(inn[6][i][0], inn[6][i][2], true) - 0.02, inn[6][i][2]])], false));
}

/** the scoops under the wing roots: a lip across the lower edge, open to the front */
function scoops(body: Geo[], black: Geo[]): void {
  const X = [2.17, 2.2, 2.25, 2.3, 2.35, 2.4, 2.45, 2.475], LIP = (x: number) => mix(1.17, 0.81, (x - 2.17) / 0.305) - 0.02 * Math.sin(((x - 2.17) / 0.305) * Math.PI);
  const Y: ((z: number) => number)[] = ([[], [[1.13, -0.238], [1.25, -0.262], [1.35, -0.275], [1.5, -0.29]], [[1.08, -0.217], [1.2, -0.2235], [1.3, -0.228], [1.5, -0.24]], [[1.03, -0.196], [1.1, -0.2], [1.25, -0.206], [1.35, -0.207], [1.5, -0.199]], [[0.98, -0.172], [1.1, -0.181], [1.25, -0.19], [1.35, -0.19], [1.5, -0.182]], [[0.88, -0.118], [1, -0.142], [1.1, -0.156], [1.25, -0.166], [1.5, -0.161]], [[0.83, -0.068], [0.95, -0.094], [1.1, -0.122], [1.25, -0.14], [1.5, -0.139]], []] as P2[][]).map((k) => (k.length ? curve(k) : () => 0));
  const Z1 = 1.62, N = 14, n = X.length;
  const P = (i: number, z: number, d: number): P3 => {
    const s = under(X[i], z), e = Math.max(0, Math.min(1, (z - 1.25) / (Z1 - 1.25)));
    if (i === 0 || i === n - 1) return [X[i], s + 0.006, z];
    return [X[i], mix(Math.min(Y[i](Math.min(z, 1.5)), s - 0.002), s + 0.004, e * e * (3 - 2 * e)) + d, z];
  };
  // (rounded from corner to corner)
  const M = 28, bow = (f: (i: number) => P3): P3[] => { const q = range(n, f), [y, z] = [1, 2].map((k) => curve(q.map((p): P2 => [p[0], p[k]]))); return range(M + 1, (i) => { const x = mix(X[0], X[n - 1], i / M); return [x, y(x), z(x)]; }); };
  const out = range(N + 1, (j) => bow((i) => P(i, mix(LIP(X[i]), Z1, j / N), 0))), inn = range(4, (j) => bow((i) => P(i, LIP(X[i]) + j * 0.05, 0.007)));
  const pair = (g: Geo) => [g, mirror(g.clone())];
  body.push(...pair(sheet(out)), ...pair(sheet([inn[0], out[0]])));
  const dark = range(5, (j) => range(M + 1, (i): P3 => { const x = mix(X[0] + 0.004, X[n - 1] - 0.004, i / M), z = LIP(x) - 0.004 + j * 0.045; return [x, under(x, z) - 0.006, z]; }));
  black.push(...pair(sheet(inn, true)), ...pair(sheet(dark)));
}

/** under the left side: the cooling air's outlet, a low fairing with a toothed end and a black grille sloping up behind it */
function outlet(body: Geo[], black: Geo[]): void {
  const X = [0.86, 0.91, 0.98, 1.05, 1.12, 1.19, 1.26, 1.33], Z = [3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4, 4.1, 4.2, 4.25];
  const H = [[0, 0, 0, 0, 0, 0, 0, 0], [0, 4, 12, 13, 12, 10, 4, 0], [0, 12, 34, 37, 35, 29, 9, 0], [0, 26, 57, 62, 59, 48, 16, 0], [0, 40, 83, 91, 90, 70, 30, 0], [0, 32, 87, 101, 97, 72, 27, 0], [0, 24, 68, 71, 70, 49, 13, 0], [0, 6, 25, 27, 28, 25, 2, 0], [0, 0, 2, 3, 3, 1, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]];
  const cx = Z.map((_, j) => curve(X.map((x, i): P2 => [x, H[j][i] / 1000]))), h = (x: number, z: number) => curve(Z.map((q, j): P2 => [q, cx[j](x)]))(z);
  const P = (x: number, z: number): P3 => [-x, skinY(-x, z, false) - Math.max(-0.004, h(x, z) - 0.001), z], Q = (x: number, z: number): P3 => [-x, skinY(-x, z, false) - Math.max(0, h(x, z)) - 0.004, z];
  // (teeth: the painted part ends in points)
  const n = 32, xs = range(n + 1, (i) => mix(0.875, 1.318, i / n)), end = (i: number) => 3.79 + (i % 4 === 0 ? -0.022 : i % 4 === 2 ? 0.022 : 0) + 0.02;
  body.push(sheet(range(10, (j) => xs.map((x, i) => P(x, mix(3.41, end(i), j / 9)))), true));
  black.push(sheet(range(13, (j) => xs.map((x, i) => Q(x, mix(end(i), 4.24 - Math.max(0, Math.abs(x - 1.08) - 0.07) * 1.1, j / 12)))), true));
}
