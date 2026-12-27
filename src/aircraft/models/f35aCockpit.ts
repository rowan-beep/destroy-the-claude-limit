// The F-35A's cockpit as seen from outside through the glass: the long faceted dark hood with its little sensor and the wing on either
// side of it, the one wide screen (20 by 8 inches) under it, the two slanting side panels, the pedestal with its keypad and standby
// display, the consoles with the throttle's slot and the side-stick's mount, the dark sills with their latches, the broad bow ahead
// of the pilot, the pale explosive cord that lies along the glass, the Martin-Baker US16E's head pad, headbox and tubes, the shelf
// behind it and the ribbed end of the canopy's frame.
// Where they are and how big: measured on "F-35A Lightning II" by Jeyhun1985 (Sketchfab, from War Thunder, CC BY) with its glass
// hidden: heights every 5 cm from above, the panels by their corners; good to about 1 cm. All of it is our own geometry. The pilot's
// own view hides these parts: cockpit.ts builds that one.
// GUESS: the small switches and the hoses, by eye to about 2 cm. The words on the panels are left out.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, roundBox, rod, strip, tube } from './kit';
import { bar } from './f15exCockpit';
import { creased, glassFoot, glassLine } from './f35aShape';

type G = THREE.BufferGeometry[];
const V = (p: P3) => new THREE.Vector3(...p);
export const pipe = (pts: P3[], r: number, n = 20, k = 7) => tube(pts.map(V), r, k, n);
export const cyl = (a: P3, b: P3, r: number, n = 18, r2 = r) => rod(V(a), V(b), r, r2, n);
export function box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.004, tilt = 0): THREE.BufferGeometry {
  const g = r ? roundBox(w, h, d, Math.min(r, w * 0.45, h * 0.45, d * 0.45), 1) : new THREE.BoxGeometry(w, h, d);
  if (tilt) g.rotateX(tilt);
  return strip(g.translate(x, y, z));
}
export function mesh(pos: number[], ix?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (ix) { g.setIndex(ix); return creased(g); }
  g.computeVertexNormals();
  return strip(g);
}
/** a sheet over rows of points, the first row ahead; seen from above when a row runs from left to right */
export function sheet(rows: P3[][]): THREE.BufferGeometry {
  const w = rows[0].length, ix: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < w; j++) { const a = i * w + j, b = a + w; ix.push(a, b, b + 1, a, b + 1, a + 1); }
  return mesh(rows.flat(2), ix);
}
/** the same over half outlines from the middle out, mirrored */
export const shell = (rows: P3[][]) => sheet(rows.map((s) => [...s.slice(1).reverse().map(([x, y, z]): P3 => [-x, y, z]), ...s]));
/** on one side: rows from the inside out for the right, turned round for the left */
export const flank = (s: number, rows: P3[][]) => sheet(rows.map((r) => (s > 0 ? r : r.map(([x, y, z]): P3 => [-x, y, z]).reverse())));
export const at = (z: number, p: P2[]): P3[] => p.map(([x, y]) => [x, y, z]);
/** a prism: an outline [z, y] from x0 to x1 */
export function prism(o: P2[], x0: number, x1: number, bevel = 0): THREE.BufferGeometry {
  const s = new THREE.Shape();
  o.forEach(([z, y], i) => (i ? s.lineTo(-z, y) : s.moveTo(-z, y)));
  return strip(new THREE.ExtrudeGeometry(s, { depth: x1 - x0 - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }).rotateY(Math.PI / 2).translate(x0 + bevel, 0, 0));
}
/** a plane by its corners as the pilot sees them (lower left, lower right, upper right, upper left): across, up, out of it */
export type Face = (u: number, v: number, h?: number) => P3;
export function face(a: P3, b: P3, c: P3, d: P3): Face {
  const [A, B, C, D] = [a, b, c, d].map(V), n = B.clone().sub(A).cross(D.clone().sub(A)).normalize();
  return (u, v, h = 0) => A.clone().multiplyScalar((1 - u) * (1 - v)).addScaledVector(B, u * (1 - v)).addScaledVector(C, u * v).addScaledVector(D, (1 - u) * v).addScaledVector(n, h).toArray() as P3;
}
export const flat = (f: Face, u0: number, u1: number, v0: number, v1: number, h: number) => { const [a, b, c, d] = [f(u0, v0, h), f(u1, v0, h), f(u1, v1, h), f(u0, v1, h)]; return mesh([...a, ...b, ...c, ...a, ...c, ...d]); };
/** a block standing on it, from h0 to h1 */
export function slab(f: Face, u0: number, u1: number, v0: number, v1: number, h0: number, h1: number): THREE.BufferGeometry {
  const r: P2[] = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], pos: number[] = [], q = (a: P3, b: P3, c: P3, d: P3) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  q(...(r.map(([u, v]) => f(u, v, h1)) as [P3, P3, P3, P3]));
  r.forEach(([u, v], i) => { const [x, y] = r[(i + 1) % 4]; q(f(u, v, h0), f(x, y, h0), f(x, y, h1), f(u, v, h1)); });
  return mesh(pos);
}
export const knob = (f: Face, u: number, v: number, r: number, h: number, r2 = r * 0.85) => cyl(f(u, v), f(u, v, h), r, 14, r2);
export const along = (k: P2[]) => (z: number) => { let i = 0; while (i + 2 < k.length && z > k[i + 1][0]) i++; const [a, b] = [k[i], k[i + 1]]; return a[1] + ((b[1] - a[1]) * Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])))); };

/** the sill's inner edge and its height; the shelf behind the seat */
const SILL_X = along([[-6.17, 0.1], [-6.05, 0.2], [-5.97, 0.275], [-5.82, 0.325], [-5.6, 0.37], [-5.4, 0.408], [-5.2, 0.436], [-4.97, 0.473], [-4.65, 0.478], [-4.46, 0.47], [-4.27, 0.45], [-4.1, 0.42], [-4.0, 0.4]]);
const SILL_Y = along([[-6.17, 0.4], [-6, 0.405], [-5.75, 0.395], [-5.45, 0.385], [-5.2, 0.38], [-5, 0.4], [-4.85, 0.44], [-4.7, 0.48], [-4.47, 0.53], [-4.25, 0.59], [-4.1, 0.63], [-4, 0.65]]);
const SHELF = along([[-4.03, 0.65], [-3.95, 0.678], [-3.85, 0.698], [-3.7, 0.735], [-3.62, 0.745], [-3.46, 0.788]]);
/** the bow's front and back edges */
const BOW = { fore: -5.208, aft: (y: number) => -5.09 - 0.048 * Math.min(1, Math.max(0, (y - 0.5) / 0.55)) };

/** a point `d` inside the glass at z, `t` of the way from its foot over to the middle */
function under(z: number, t: number, d: number): P3 {
  const l = glassLine(z, 2), n = l.length - 1, k = Math.min(n - 1e-6, t * n), i = Math.floor(k), f = k - i, a = l[i], b = l[i + 1];
  const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f, e = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [Math.max(0, x + ((a[1] - b[1]) / e) * d), y + ((b[0] - a[0]) / e) * d, z];
}
const span = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);

const NAMES = ['hood', 'black', 'pale', 'tub', 'metal', 'cloth', 'yellow', 'red', 'white', 'cord', 'olive', 'green', 'screen', 'lines', 'tint', 'hot'] as const;
/** the pieces, by what they are made of */
export type Lists = Record<(typeof NAMES)[number], G>;
const lists = () => Object.fromEntries(NAMES.map((n) => [n, []])) as unknown as Lists;
const FLOOR = along([[-5.9, -0.02], [-5.34, -0.02], [-5.04, -0.155], [-4.33, -0.155]]);

/** the slanting panels on one side: the inner strip, the outer one */
export function sidePanel(s: number): [Face, Face] {
  const p = (x: number, y: number, z: number): P3 => [s * x, y, z], f = (a: P3, b: P3, c: P3, d: P3) => (s > 0 ? face(a, b, c, d) : face(b, a, d, c));
  return [f(p(0.28, 0.335, -5.183), p(0.35, 0.335, -5.178), p(0.35, 0.612, -5.266), p(0.28, 0.64, -5.266)), f(p(0.35, 0.335, -5.178), p(0.413, 0.335, -5.162), p(0.413, 0.572, -5.224), p(0.35, 0.612, -5.264))];
}
/** the pedestal's three faces: the row of knobs, the switches beside the standby display, the keypad */
export const PEDESTAL = {
  row: face([-0.085, 0.456, -5.292], [0.085, 0.456, -5.292], [0.082, 0.503, -5.3], [-0.082, 0.503, -5.3]),
  sub: face([-0.088, 0.372, -5.246], [0.088, 0.372, -5.246], [0.088, 0.456, -5.29], [-0.088, 0.456, -5.29]),
  keys: face([-0.088, 0.297, -5.198], [0.088, 0.297, -5.198], [0.088, 0.372, -5.246], [-0.088, 0.372, -5.246]),
};

/** what is on the screen: four portals under a strip of small readings */
function picture(l: Lists, g: Face): void {
  const { screen, lines, tint, hot, yellow } = l;
  screen.push(flat(g, 0, 1, 0, 1, 0));
  // four portals: faint tints, thin lines, the jet's own shape on two of them, warnings in red and yellow
  const seg = (a: P2, b: P2, w = 0.0011) => { const A = V(g(a[0], a[1], 0.0012)), B = V(g(b[0], b[1], 0.0012)), n = V([0, 0.196, 0.98]), q = new THREE.Vector3().crossVectors(B.clone().sub(A), n).normalize().multiplyScalar(w / 2), c = [A.clone().sub(q), A.clone().add(q), B.clone().add(q), B.clone().sub(q)].map((p) => p.toArray()); lines.push(mesh([...c[0], ...c[1], ...c[2], ...c[0], ...c[2], ...c[3]])); };
  const path = (p: P2[], o: P2, k: P2, w?: number) => { for (let i = 0; i + 1 < p.length; i++) seg([o[0] + p[i][0] * k[0], o[1] + p[i][1] * k[1]], [o[0] + p[i + 1][0] * k[0], o[1] + p[i + 1][1] * k[1]], w); };
  for (let i = 0; i < 4; i++) {
    tint.push(flat(g, i / 4 + 0.004, i / 4 + 0.246, 0.31, 0.9, 0.0006));
    if (i) seg([i / 4, 0], [i / 4, 0.93], 0.0016);
  }
  seg([0, 0.93], [1, 0.93]); seg([0, 0.29], [0.5, 0.29]); seg([0.5, 0.29], [1, 0.29]); seg([0.125, 0], [0.125, 0.29]); seg([0.625, 0], [0.625, 0.29]); seg([0.875, 0], [0.875, 0.29]);
  const ring = (o: P2, r: number) => path(Array.from({ length: 11 }, (_, k): P2 => { const a = 2.4 + k * 0.43; return [Math.cos(a) * r * 0.4, Math.sin(a) * r]; }), o, [1, 1], 0.001);
  for (let c = 0; c < 3; c++) for (const y of [0.76, 0.44]) ring([0.045 + c * 0.08, y], 0.07);
  for (let c = 0; c < 3; c++) seg([0.025 + c * 0.08, 0.6], [0.065 + c * 0.08, 0.6], 0.003);
  const jet: P2[] = [[0, 1], [0.07, 0.72], [0.16, 0.5], [0.6, -0.12], [0.6, -0.26], [0.2, -0.24], [0.2, -0.42], [0.38, -0.72], [0.3, -0.82], [0.1, -0.7], [0, -0.7]], both: P2[] = [...jet, ...jet.slice(0, -1).reverse().map(([x, y]): P2 => [-x, y])];
  path(both, [0.375, 0.6], [0.095, 0.26]); path(both, [0.88, 0.58], [0.075, 0.23]);
  for (let k = 0; k < 3; k++) for (let j = 0; j < 2; j++) path([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]], [0.565 + j * 0.06, 0.4 + k * 0.15], [0.05, 0.1]);
  for (let k = 0; k < 4; k++) { seg([0.02, 0.05 + k * 0.055], [0.1, 0.05 + k * 0.055], 0.0016); seg([0.68, 0.06 + k * 0.05], [0.74, 0.06 + k * 0.05], 0.0014); }
  hot.push(flat(g, 0.255, 0.42, 0.94, 0.985, 0.0008), flat(g, 0.9, 0.985, 0.1, 0.25, 0.0008));
  yellow.push(slab(g, 0.755, 0.79, 0.5, 0.6, 0.0004, 0.0009), slab(g, 0.96, 0.995, 0.5, 0.6, 0.0004, 0.0009));
}

/** the hood, the panel under it, the pedestal; `live`: without the pictures on the displays and the gear handle, which cockpit.ts draws and moves */
function dash(l: Lists, live: boolean): void {
  const { hood, black, pale, tub, metal, yellow, red, white } = l;
  // --- the hood: a pointed box ahead, flat on top, its aft edge over the screen ----------------------------------------------------------
  {
    const foot = 0.3, last: P3[] = [[0, 0.776, -5.262], [0.243, 0.776, -5.262], [0.273, 0.735, -5.275], [0.279, 0.5, -5.3]];
    hood.push(shell([
      at(-5.93, [[0, foot], [0.13, foot], [0.199, foot], [0.2, foot]]), at(-5.946, [[0, 0.45], [0.13, 0.45], [0.19, 0.44], [0.2, foot]]), at(-5.905, [[0, 0.594], [0.1, 0.594], [0.196, 0.545], [0.214, foot]]),
      at(-5.72, [[0, 0.648], [0.165, 0.648], [0.25, 0.588], [0.262, foot]]), at(-5.56, [[0, 0.695], [0.226, 0.695], [0.262, 0.655], [0.27, foot]]), at(-5.505, [[0, 0.711], [0.24, 0.711], [0.267, 0.675], [0.273, foot]]),
      at(-5.5, [[0, 0.7085], [0.238, 0.7085], [0.265, 0.6735], [0.271, foot]]), at(-5.495, [[0, 0.714], [0.24, 0.714], [0.268, 0.678], [0.274, foot]]), last,
    ]));
    // (its edge, 12 mm thick, and the underside back to the screen)
    const inner = last.map(([x, y, z], i): P3 => [Math.max(0, x - (i ? 0.012 : 0)), y - (i < 2 ? 0.014 : i === 2 ? 0.008 : 0), z]);
    hood.push(shell([last, inner]), shell([inner, inner.map(([x, y, z]): P3 => [x, y - (i0(y) ? 0.03 : 0), z - 0.085])]));
    // the wing on either side, down to the side panel
    for (const s of [-1, 1]) {
      hood.push(flank(s, [
        [[0.268, 0.3, -5.47], [0.3, 0.3, -5.472], [0.345, 0.3, -5.47], [0.35, 0.3, -5.465]], [[0.268, 0.58, -5.475], [0.3, 0.57, -5.477], [0.345, 0.52, -5.472], [0.36, 0.3, -5.462]],
        [[0.274, 0.668, -5.29], [0.3, 0.655, -5.29], [0.394, 0.563, -5.285], [0.408, 0.3, -5.285]], [[0.279, 0.682, -5.262], [0.3, 0.668, -5.257], [0.405, 0.58, -5.217], [0.413, 0.3, -5.2]], [[0.279, 0.64, -5.268], [0.3, 0.633, -5.264], [0.392, 0.566, -5.225], [0.4, 0.3, -5.206]],
      ]));
      for (const [y, z] of [[0.545, -5.4], [0.505, -5.44]] as P2[]) black.push(bar([s * 0.367, y - 0.012, z - 0.028], [s * 0.374, y + 0.012, z + 0.028], 0.006, 0.02));
      // (bolts along the seam and the aft edge)
      for (const [x, y, z] of [[0.215, 0.716, -5.48], [0.215, 0.768, -5.29], [0.075, 0.7, -5.545]] as P3[]) metal.push(cyl([s * x, y, z], [s * x, y + 0.002, z], 0.006, 10));
    }
    // the sensor on top of it, its plate and round window
    const y = (z: number) => 0.695 + (z + 5.56) * 0.29;
    black.push(box(-0.028, y(-5.53) + 0.001, -5.53, 0.12, 0.006, 0.07, 0.003, -0.28), cyl([0.012, y(-5.555) + 0.022, -5.57], [0.012, y(-5.47) + 0.017, -5.47], 0.0245, 20), box(0.012, y(-5.52) + 0.01, -5.52, 0.034, 0.03, 0.09, 0.006, -0.28), box(0.046, y(-5.53) + 0.006, -5.53, 0.03, 0.012, 0.03, 0.003, -0.28));
    metal.push(cyl([-0.055, y(-5.53) + 0.003, -5.53], [-0.055, y(-5.53) + 0.0065, -5.5295], 0.016, 20), cyl([-0.1, y(-5.53), -5.53], [-0.1, y(-5.53) + 0.016, -5.53], 0.008, 12));
    for (const x of [-0.08, 0.075]) metal.push(cyl([x, y(-5.52), -5.52], [x, y(-5.52) + 0.004, -5.52], 0.004, 8));
  }

  // --- the screen in its bezel with the two knobs over it, and what is on it ------------------------------------------------------------
  {
    const f = face([-0.271, 0.506, -5.302], [0.271, 0.506, -5.302], [0.271, 0.716, -5.344], [-0.271, 0.716, -5.344]);
    black.push(slab(f, 0, 1, 0, 1, -0.05, 0));
    for (const u of [0.068, 0.932]) metal.push(cyl(f(u, 0.935), f(u, 0.935, 0.012), 0.0095, 14, 0.0085));
    const g: Face = (u, w, h = 0) => f(0.038 + u * 0.924, 0.06 + w * 0.84, h + 0.001);
    if (!live) picture(l, g);
  }

  // --- the pedestal: a row of knobs, four more beside the standby display, the keypad, the socket, the post down to the floor -------------
  {
    const { row: a, sub: b, keys: c } = PEDESTAL;
    black.push(slab(a, 0, 1, 0, 1, -0.06, 0.004), slab(c, 0.16, 0.98, 0.04, 0.96, 0, 0.004), slab(b, 0.51, 0.99, 0.02, 0.98, 0, 0.006));
    pale.push(slab(b, 0, 1, 0, 1, -0.06, 0), slab(c, 0, 1, 0, 1, -0.06, 0));
    for (const [u, r] of [[0.08, 0.004], [0.27, 0.0085], [0.45, 0.004], [0.55, 0.004], [0.76, 0.0085], [0.93, 0.004]] as P2[]) metal.push(knob(a, u, 0.42, r, 0.016));
    for (const [u, w] of [[0.25, 0.8], [0.12, 0.47], [0.36, 0.47], [0.25, 0.14]] as P2[]) white.push(knob(b, u, w, 0.0065, 0.018));
    if (!live) l.tint.push(flat(b, 0.56, 0.94, 0.5, 0.92, 0.0068));
    if (!live) l.hot.push(flat(b, 0.56, 0.94, 0.12, 0.5, 0.0068));
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) hood.push(slab(c, 0.2 + k * 0.125, 0.305 + k * 0.125, 0.09 + r * 0.22, 0.27 + r * 0.22, 0.004, 0.0075));
    metal.push(knob(c, 0.84, 0.74, 0.0085, 0.012), knob(c, 0.86, 0.46, 0.0065, 0.01));
    white.push(knob(c, 0.07, 0.5, 0.005, 0.006));
    // (the lip under it: a small dark button and the pale socket)
    pale.push(sheet([[[-0.088, 0.297, -5.198], [0.088, 0.297, -5.198]], [[-0.088, 0.272, -5.196], [0.088, 0.272, -5.196]], [[-0.04, 0.25, -5.172], [0.04, 0.25, -5.172]], [[-0.036, 0.02, -5.2], [0.036, 0.02, -5.2]], [[-0.036, -0.1, -5.22], [0.036, -0.1, -5.22]]]), box(0.008, 0.268, -5.186, 0.056, 0.05, 0.03, 0.004, -0.5));
    for (const s of [-1, 1]) pale.push(flank(s, [[[0.036, 0.297, -5.2], [0.088, 0.297, -5.2]], [[0.04, 0.25, -5.172], [0.088, 0.272, -5.197]], [[0.036, 0.02, -5.2], [0.088, 0.03, -5.27]], [[0.036, -0.1, -5.22], [0.088, -0.1, -5.27]]]), box(s * 0.086, 0.2, -5.3, 0.004, 0.42, 0.13, 0));
    pale.push(cyl([0.008, 0.268, -5.18], [0.008, 0.279, -5.16], 0.021, 20));
    black.push(cyl([0.008, 0.2795, -5.1595], [0.008, 0.28, -5.159], 0.015, 18), cyl([-0.045, 0.284, -5.198], [-0.045, 0.289, -5.188], 0.008, 14));
    // the wall behind the feet, with its three black openings a side
    for (const s of [-1, 1]) {
      const f = face([s > 0 ? 0.09 : -0.275, 0.0, -5.72], [s > 0 ? 0.275 : -0.09, 0.0, -5.72], [s > 0 ? 0.275 : -0.09, 0.42, -5.72], [s > 0 ? 0.09 : -0.275, 0.42, -5.72]);
      tub.push(flat(f, 0, 1, 0, 1, 0));
      for (let k = 0; k < 3; k++) black.push(slab(f, 0.05 + k * 0.32, 0.31 + k * 0.32, 0.34, 0.62, 0, 0.002));
    }
  }

  // --- the slanting side panels: the gear handle and the stores' release on the left, the master arm and the selector on the right --------
  for (const s of [-1, 1]) {
    const [n, o] = sidePanel(s), t = (q: number) => (s > 0 ? q : 1 - q);
    const u = (q0: number, q1: number): [number, number] => (s > 0 ? [q0, q1] : [1 - q1, 1 - q0]), on = (f: Face, q0: number, q1: number, v0: number, v1: number, h0: number, h1: number) => slab(f, ...u(q0, q1), v0, v1, h0, h1);
    pale.push(on(n, 0, 1, 0, 1, -0.035, 0), on(o, 0, 0.97, 0, 1, -0.035, 0));
    black.push(on(n, 0.12, 0.96, 0.03, 0.96, 0, 0.0045));
    for (let k = 0; k < 5; k++) for (const q of [0.2, 0.88]) metal.push(knob(n, t(q), 0.07 + k * 0.21, 0.0026, 0.0045));
    if (s < 0) {
      // the wheel-shaped gear handle on its lever, its slot, the red light, a white switch
      hood.push(on(n, 0.36, 0.6, 0.3, 0.68, 0.003, 0.0075));
      if (!live) metal.push(cyl(n(t(0.48), 0.6, 0), n(t(0.48), 0.63, 0.046), 0.005, 10));
      if (!live) pale.push(cyl(n(t(0.27), 0.63, 0.05), n(t(0.69), 0.63, 0.05), 0.015, 18));
      if (!live) red.push(on(n, 0.34, 0.6, 0.17, 0.25, 0.003, 0.0045));
      white.push(cyl(n(t(0.3), 0.085, 0.012), n(t(0.66), 0.085, 0.012), 0.005, 12));
      black.push(on(o, 0.08, 0.86, 0.06, 0.74, 0, 0.0045));
      for (let k = 0; k < 6; k++) (k % 2 ? black : yellow).push(on(o, 0.1 + k * 0.125, 0.225 + k * 0.125, 0.44, 0.6, 0.003, k % 2 ? 0.006 : 0.0075));
      white.push(cyl(o(t(0.47), 0.52, 0.003), o(t(0.47), 0.52, 0.026), 0.0135, 18, 0.0125), knob(o, t(0.47), 0.16, 0.0055, 0.018));
    } else {
      yellow.push(on(n, 0.14, 0.94, 0.44, 0.64, 0.003, 0.006));
      for (let k = 0; k < 5; k++) { const h = 0.0085, q = 0.16 + k * 0.16, p = (a: number, b: number) => n(a, b, h); black.push(mesh([...p(q, 0.44), ...p(q + 0.07, 0.44), ...p(q + 0.13, 0.64), ...p(q, 0.44), ...p(q + 0.13, 0.64), ...p(q + 0.06, 0.64)])); }
      black.push(on(n, 0.36, 0.72, 0.47, 0.61, 0.006, 0.011));
      red.push(on(n, 0.45, 0.63, 0.46, 0.63, 0.011, 0.021));
      black.push(on(o, 0.12, 0.9, 0.06, 0.72, 0, 0.0045));
      white.push(knob(o, 0.5, 0.48, 0.01, 0.012), on(o, 0.43, 0.57, 0.4, 0.56, 0.012, 0.02));
    }
  }
}

/** the sills and what stands on them */
function rails(l: Lists): void {
  const { hood, black, tub, metal, yellow } = l;
  // --- the sills with their latches, the walls under them; dark ahead, beside the hood ---------------------------------------------------
  for (const s of [-1, 1]) {
    const Z = [-6.165, -6.14, -6.1, -6.05, -5.97, -5.9, -5.82, -5.7, -5.6, -5.5, -5.4, -5.3, -5.2, -5.1, -4.97, -4.85, -4.75, -4.65, -4.55, -4.46, -4.36, -4.27, -4.18, -4.1, -4.0];
    const rows = Z.map((z): P3[] => { const f = glassFoot(z), y = SILL_Y(z), w = Math.max(0.004, f.w - 0.003), xo = Math.max(0.003, w - 0.02), xi = Math.min(SILL_X(z), xo - 0.001); return [[xi - 0.002, y - 0.075, z], [xi, y - 0.004, z], [xi + 0.004, y, z], [xo, y + 0.004, z], [w - 0.006, f.y - 0.03, z], [w, f.y - 0.002, z]]; });
    hood.push(flank(s, rows));
    // (the dark well beside the hood; the pale wall down to the console)
    const i = Z.indexOf(-5.2);
    black.push(flank(s, rows.slice(0, i + 1).map((r, k): P3[] => [[0, 0.1, Z[k]], [Math.max(0.001, r[0][0] - 0.004), 0.1, Z[k]], r[0]])));
    tub.push(flank(s, rows.slice(i).map((r): P3[] => [[r[0][0] + 0.008, 0.16, r[0][2]], [r[0][0] + 0.004, r[0][1] + 0.004, r[0][2]]])));
    for (const [z, x] of [[-4.963, 0.522], [-4.559, 0.515], [-4.177, 0.482]] as P2[]) {
      const y = SILL_Y(z), g = Math.min(x, glassFoot(z).w - 0.034), l = new THREE.CapsuleGeometry(0.017, 0.062, 4, 14).rotateX(Math.PI / 2).scale(1, 0.12, 1).rotateX(-0.27).translate(s * g, y + 0.0035, z);
      black.push(strip(l));
      metal.push(box(s * g, y + 0.008, z + 0.004, 0.011, 0.007, 0.052, 0.002, -0.27));
    }
    for (const [z, x] of [[-4.868, 0.522], [-4.456, 0.51], [-4.278, 0.49]] as P2[]) { const y = SILL_Y(z) + 0.003, g = Math.min(x, glassFoot(z).w - 0.036); metal.push(cyl([s * g, y, z], [s * g, y + 0.004, z + 0.001], 0.0165, 18), box(s * g, y + 0.008, z + 0.002, 0.007, 0.01, 0.03, 0.002, -0.27), box(s * g, y + 0.008, z + 0.002, 0.03, 0.01, 0.007, 0.002, -0.27)); }
    // the brackets at the bow's foot and the loops to pull oneself up by
    metal.push(box(s * 0.5, 0.452, -4.985, 0.02, 0.018, 0.05, 0.003));
    metal.push(pipe([[s * 0.39, 0.752, -5.12], [s * 0.392, 0.75, -5.085], [s * 0.4, 0.725, -5.07], [s * 0.432, 0.655, -5.062], [s * 0.445, 0.625, -5.075], [s * 0.45, 0.62, -5.11]], 0.0065, 22, 9));
  }
  // the canopy's yellow-and-black handle on the right sill
  black.push(bar([0.47, 0.42, -4.985], [0.455, 0.5, -4.925], 0.022, 0.018), pipe([[0.475, 0.415, -5.01], [0.48, 0.45, -4.99], [0.47, 0.485, -4.95]], 0.004, 14));
  for (let k = 0; k < 5; k++) (k % 2 ? black : yellow).push(cyl([0.428 + k * 0.012, 0.512 - k * 0.002, -4.905 - k * 0.006], [0.44 + k * 0.012, 0.51 - k * 0.002, -4.911 - k * 0.006], 0.0105, 12));
}

/** the consoles, the floor and the wall behind the seat */
function consoles(l: Lists): void {
  const { hood, black, pale, tub, metal, red, white } = l;
  // --- the consoles, the floor, the step and the wall behind the seat -------------------------------------------------------------------
  {
    const Y = [along([[-5.17, 0.262], [-4.93, 0.218], [-4.05, 0.205]]), along([[-5.17, 0.318], [-4.86, 0.285], [-4.77, 0.235], [-4.6, 0.2], [-4.05, 0.195]])];
    for (const s of [-1, 1]) {
      const z = [-5.17, -5.04, -4.93, -4.86, -4.77, -4.6, -4.33, -4.05], y = Y[s < 0 ? 0 : 1];
      tub.push(flank(s, z.map((q): P3[] => [[0.276, FLOOR(q) - 0.002, q], [0.276, y(q), q], [SILL_X(q) + 0.01, y(q) + 0.012, q]])));
      tub.push(flank(s, [[[0, FLOOR(-5.9), -5.9], [0.277, FLOOR(-5.9), -5.9]], [[0, FLOOR(-5.34), -5.34], [0.277, FLOOR(-5.34), -5.34]], [[0, FLOOR(-5.04), -5.04], [0.277, FLOOR(-5.04), -5.04]], [[0, -0.155, -4.33], [0.277, -0.155, -4.33]], [[0, 0.29, -4.25], [0.277, 0.29, -4.25]], [[0, 0.29, -4.035], [0.277, 0.29, -4.035]], [[0, 0.65, -4.032], [0.277, 0.65, -4.032]]]));
      tub.push(flank(s, [[[0.27, 0.15, -4.055], [0.46, 0.15, -4.055]], [[0.27, 0.65, -4.05], [0.46, 0.65, -4.05]]]));
    }
    // the left console: a block of toggles behind white guards, the throttle's box with its slot, a red guard, the radio's panel, the locker
    const L = (x0: number, x1: number, z0: number, y0: number, z1: number, y1: number): Face => face([x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]);
    const sw = L(-0.328, -0.274, -4.978, 0.29, -5.17, 0.326), th = L(-0.465, -0.3, -4.755, 0.258, -5.165, 0.318);
    pale.push(slab(sw, 0, 1, 0, 1, -0.12, 0));
    black.push(slab(sw, 0.1, 0.9, 0.04, 0.98, 0, 0.0035), slab(th, 0, 1, 0, 1, -0.06, 0), slab(th, -0.03, 1.02, -0.09, 0.002, -0.04, -0.02));
    for (const w of [0.42, 0.52, 0.74, 0.84]) white.push(slab(sw, 0.18, 0.86, w, w + 0.018, 0.002, 0.014));
    for (const w of [0.48, 0.8]) black.push(knob(sw, 0.52, w, 0.0035, 0.02));
    metal.push(slab(th, 0.36, 0.6, -0.01, 0.6, 0, 0.003));
    black.push(slab(th, 0.44, 0.52, 0.02, 0.56, 0.003, 0.0055), knob(th, 0.1, -0.02 + 0.06, 0.009, 0.014), box(-0.302, 0.313, -5.05, 0.012, 0.012, 0.016, 0.002), box(-0.302, 0.301, -4.97, 0.012, 0.012, 0.016, 0.002));
    red.push(slab(th, 0.13, 0.23, 0.11, 0.24, 0, 0.022));
    const ra = L(-0.47, -0.395, -4.527, 0.222, -4.7, 0.226), lid = L(-0.39, -0.3, -4.39, 0.212, -4.7, 0.216);
    black.push(slab(ra, 0, 1, 0, 1, -0.004, 0.004));
    metal.push(knob(ra, 0.5, 0.78, 0.012, 0.012), knob(ra, 0.25, 0.42, 0.006, 0.008), knob(ra, 0.72, 0.42, 0.006, 0.008), knob(ra, 0.3, 0.16, 0.005, 0.008), knob(ra, 0.7, 0.16, 0.005, 0.008));
    pale.push(slab(lid, 0, 1, 0, 1, -0.004, 0.004));
    const lo = L(-0.452, -0.272, -4.02, 0.655, -4.373, 0.584);
    hood.push(slab(lo, 0, 1, 0, 1, -0.03, 0));
    tub.push(slab(lo, 0.02, 0.98, 0.02, 0.98, -0.4, -0.03));
    for (let k = 0; k < 7; k++) if (k !== 3) black.push(slab(lo, 0.2, 0.88, 0.1 + k * 0.115, 0.17 + k * 0.115, 0, 0.004));
    metal.push(slab(lo, 0.36, 0.74, 0.45, 0.5, 0, 0.003));
    // the right one: the side-stick's black plate and collar, a red guard, the clip for a map on its arm, the panel with a pink label
    const st = L(0.283, 0.47, -4.79, 0.262, -5.145, 0.321), rp = L(0.297, 0.462, -4.378, 0.204, -4.614, 0.208);
    black.push(slab(st, 0, 1, 0, 1, -0.05, 0.004), slab(st, 0.06, 0.6, 0.06, 0.52, 0.004, 0.02), cyl(st(0.33, 0.3, 0.02), st(0.33, 0.3, 0.05), 0.032, 24, 0.027));
    hood.push(cyl(st(0.33, 0.3, 0.018), st(0.33, 0.3, 0.024), 0.046, 26));
    for (const [a, b] of [[0.09, 0.09], [0.57, 0.09], [0.57, 0.49], [0.85, 0.03]] as P2[]) metal.push(knob(st, a, b, 0.0035, 0.022));
    red.push(slab(st, 0.76, 0.86, 0.1, 0.24, 0.004, 0.026));
    {
      const R = 7, row = (z: number, d: number) => span(R).map((q): P3 => [0.272 + q * 0.125, 0.372 - Math.sin(q * Math.PI) * 0.016 + d, z]);
      white.push(sheet([row(-4.738, 0), row(-4.678, 0)]), sheet([row(-4.678, -0.003), row(-4.738, -0.003)]));
      for (const z of [-4.738, -4.678]) metal.push(cyl([0.266, 0.372, z], [0.276, 0.372, z], 0.006, 10), cyl([0.392, 0.372, z], [0.403, 0.372, z], 0.006, 10));
      metal.push(cyl([0.332, 0.36, -4.708], [0.335, 0.25, -4.7], 0.009, 14), bar([0.33, 0.255, -4.715], [0.465, 0.29, -4.775], 0.014, 0.008), bar([0.33, 0.255, -4.695], [0.465, 0.29, -4.65], 0.014, 0.008), bar([0.462, 0.29, -4.78], [0.462, 0.29, -4.645], 0.014, 0.008), bar([0.39, 0.27, -4.745], [0.39, 0.27, -4.672], 0.01, 0.007));
    }
    black.push(slab(rp, 0, 1, 0, 1, -0.004, 0.006));
    hood.push(slab(rp, 0.05, 0.42, 0.12, 0.92, 0.006, 0.009), slab(rp, 0.5, 0.95, 0.68, 0.94, 0.006, 0.009));
    red.push(slab(rp, 0.62, 0.86, 0.18, 0.7, 0.006, 0.0095));
    // the air hoses up the wall behind the seat
    for (let k = 0; k < 5; k++) metal.push(pipe([[-0.27, 0.22 + k * 0.03, -4.22 + k * 0.028], [-0.2 + k * 0.02, 0.33, -4.2 + k * 0.028], [-0.12 + k * 0.035, 0.42 + (k % 2) * 0.05, -4.13 + k * 0.012], [-0.08 + k * 0.04, 0.44 + (k % 2) * 0.05, -4.04]], 0.0135, 18));
  }
}

/** what lies behind the seat */
function shelf(l: Lists): void {
  const { hood, black, metal } = l;
  // --- the shelf behind the seat with its long box, and the ribbed end of the canopy's frame ----------------------------------------------
  {
    const Z = [-4.035, -3.95, -3.85, -3.75, -3.66, -3.6];
    hood.push(shell(Z.map((z): P3[] => { const f = glassFoot(z); return [[0, SHELF(z), z], [f.w - 0.05, SHELF(z), z], [f.w - 0.03, SHELF(z) + 0.012, z], [f.w - 0.003, f.y - 0.003, z]]; })));
    for (let k = 0; k < 6; k++) metal.push(box(-0.4 + k * 0.16, 0.655, -4.04, 0.024, 0.016, 0.02, 0.004));
    hood.push(box(0, 0.79, -3.64, 0.57, 0.066, 0.045, 0.012), box(0, 0.75, -3.7, 0.56, 0.02, 0.11, 0.004));
    for (const s of [-1, 1]) hood.push(box(s * 0.243, 0.77, -3.735, 0.082, 0.07, 0.17, 0.006));
    black.push(box(0, 0.763, -3.7, 0.4, 0.012, 0.075, 0));
    // from the shelf's end up to the glass's edge
    const E = [-3.6, -3.55, -3.51, -3.475, -3.44, -3.415, -3.39, -3.365, -3.345], base = (z: number, w: number): P3 => [w, Math.min(SHELF(z), 0.788), Math.min(z, -3.462)];
    const rim = E.map((z): P3 => { const f = glassFoot(z); return [Math.max(0, f.w - 0.003), f.y - 0.003, z]; });
    for (const s of [-1, 1]) {
      const m = ([x, y, z]: P3): P3 => [s * x, y, z];
      for (let i = 0; i + 1 < rim.length; i++) { const a = m(rim[i]), b = m(rim[i + 1]), c = m(base(E[i + 1], rim[i + 1][0])), d = m(base(E[i], rim[i][0])); black.push(s > 0 ? mesh([...a, ...b, ...c, ...a, ...c, ...d]) : mesh([...a, ...c, ...b, ...a, ...d, ...c])); }
      for (const [i, w] of [[2, 0.012], [4, 0.012], [6, 0.01]] as P2[]) hood.push(bar(m(base(E[i], rim[i][0] * 0.98)), m([rim[i][0] * 0.98, rim[i][1] - 0.006, rim[i][2] - 0.004]), w, 0.012));
    }
    hood.push(shell([at(-3.6, [[0, SHELF(-3.6)], [0.37, SHELF(-3.6)]]), at(-3.462, [[0, 0.788], [0.27, 0.788]])]));
  }
}

/** the canopy from inside */
function bow(l: Lists): void {
  const { hood, black, cord, olive } = l;
  // --- the bow, broad and dark, and the pale cord along the glass -----------------------------------------------------------------------
  {
    const T = span(18), y0 = (z: number, t: number) => under(z, t, 0)[1], edge = (aft: boolean, d: number) => [...T.map((t): P3 => { const z = aft ? BOW.aft(y0(-5.15, t)) : BOW.fore; return under(z, t, d); }), ...T.slice(0, -1).reverse().map((t): P3 => { const z = aft ? BOW.aft(y0(-5.15, t)) : BOW.fore, p = under(z, t, d); return [-p[0], p[1], p[2]]; })].reverse();
    // (outside, front, inside with its raised middle, back)
    const mid = (k: number, d: number) => { const a = edge(false, d), b = edge(true, d); return a.map((p, i): P3 => [p[0] + (b[i][0] - p[0]) * k, p[1] + (b[i][1] - p[1]) * k, p[2] + (b[i][2] - p[2]) * k]); };
    hood.push(sheet([edge(false, 0.034), edge(false, 0.012), edge(true, 0.012), edge(true, 0.034), mid(0.8, 0.052), mid(0.2, 0.052), edge(false, 0.034)]));
    const c = 0.0045, d = 0.0085, line = (p: P3[]) => cord.push(pipe(p, c, p.length * 2, 6)), Z = (a: number, b: number, n: number) => span(n).map((q) => a + (b - a) * q);
    // round the bow, along the sills, over behind the seat, and down the middle
    const FT = 0.07;
    line(edge(true, d).map(([x, y, z]): P3 => [x, y, z + 0.008]).filter((p) => p[1] > glassFoot(-5.1).y + 0.06 && (Math.abs(p[0]) > 0.05 || p[0] === 0)));
    for (const s of [-1, 1]) {
      const m = ([x, y, z]: P3): P3 => [s * x, y, z];
      line([under(-5.079, 0.2, d), under(-5.074, 0.14, d), under(-5.055, 0.095, d), under(-5.02, FT, d), ...Z(-4.96, -4.06, 12).map((z) => under(z, FT, d)), under(-4.0, 0.085, d), under(-3.965, 0.115, d), under(-3.937, 0.15, d)].map(m));
      const B = [0.24, 0.32, 0.4], w = (t: number, e: number) => { const p = under(-3.955 + t * 0.14, t, 0.007 + e); return m(p); };
      for (const e of [0, 0.006]) { const g = sheet(B.map((t): P3[] => [-0.05, 0.05].map((q): P3 => { const p = under(-3.955 + t * 0.14 + q, t, 0.007 + e); return m(p); }))); olive.push(g, strip(turned(g))); }
      black.push(cyl(w(0.32, 0.007), w(0.32, 0.014), 0.012, 12));
    }
    const arch = span(16).map((q) => { const t = 0.14 + q * 0.78; return under(-3.955 + t * 0.14, t, d); });
    line([...arch, ...arch.slice().reverse().map(([x, y, z]): P3 => [-x, y, z])]);
    line(Z(-5.13, -3.84, 22).map((z) => { const p = under(z, 1, d); return [0, p[1], z]; }));
  }
}

/** the ejection seat */
function seat(l: Lists): void {
  const { hood, black, metal, cloth, yellow, red, green } = l;
  // --- the seat: pan and back, the head pad with its two cheeks, the headbox, tubes, straps, a green bottle ------------------------------
  {
    black.push(prism([[-4.99, 0.1], [-4.93, -0.12], [-4.42, -0.12], [-4.22, 0.6], [-4.3, 0.66], [-4.43, 0.12]], -0.215, 0.215));
    for (const s of [-1, 1]) cloth.push(prism([[-4.985, 0.125], [-4.97, 0.145], [-4.8, 0.13], [-4.52, 0.09], [-4.47, 0.09], [-4.47, 0.05], [-4.96, 0.07]], s > 0 ? 0.02 : -0.205, s > 0 ? 0.205 : -0.02, 0.008));
    cloth.push(prism([[-4.525, 0.12], [-4.505, 0.4], [-4.46, 0.6], [-4.4, 0.62], [-4.32, 0.6], [-4.44, 0.12]], -0.19, 0.19, 0.012));
    for (let k = 0; k < 8; k++) { const q = (t: number): P3 => [Math.cos(t) * 0.048, 0.12 + Math.sin(t) * 0.07, -4.968 - Math.sin(t) * 0.02]; (k % 2 ? black : yellow).push(cyl(q((k / 8) * Math.PI), q(((k + 1) / 8) * Math.PI), 0.0095, 10)); }
    // the head pad: the middle with its narrow top, a cheek on either side standing further forward
    cloth.push(prism([[-4.352, 0.79], [-4.355, 1.02], [-4.335, 1.045], [-4.275, 1.04], [-4.262, 0.75], [-4.33, 0.75]], -0.09, 0.09, 0.008), prism([[-4.35, 1.03], [-4.352, 1.11], [-4.34, 1.124], [-4.292, 1.121], [-4.272, 1.03]], -0.047, 0.047, 0.006));
    for (const s of [-1, 1]) {
      const e = [[0.086, -4.362, 1.03, 0.755], [0.13, -4.388, 1.025, 0.753], [0.17, -4.408, 1.0, 0.76], [0.196, -4.405, 0.95, 0.785], [0.204, -4.39, 0.91, 0.81]] as const;
      const ring = ([x, z, y1, y0]: readonly [number, number, number, number]): P3[] => { const k = Math.min(1, (0.207 - x) / 0.03), h = (y1 - y0) / 2, m = (y1 + y0) / 2, zb = -4.258 - (1 - k) * 0.03, o: P3[] = []; for (let i = 0; i <= 16; i++) { const a = (i / 16) * 2 * Math.PI, c = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.45, d = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.45; o.push([s * x, m + c * h, (z + zb) / 2 + d * ((zb - z) / 2)]); } return o; };
      const g = sheet(s > 0 ? e.map(ring) : e.map(ring).reverse()), q = ring(e[4]), c0: P3 = [s * 0.2065, 0.86, -4.33];
      cloth.push(g);
      for (let i = 0; i < 16; i++) cloth.push(s > 0 ? mesh([...c0, ...q[i + 1], ...q[i]]) : mesh([...c0, ...q[i], ...q[i + 1]]));
      // the thin rods beside it, the frame's cheek under it
      black.push(cyl([s * 0.17, 0.98, -4.262], [s * 0.17, 1.125, -4.236], 0.0055, 10), cyl([s * 0.17, 1.125, -4.236], [s * 0.17, 1.14, -4.234], 0.008, 10));
      black.push(bar([s * 0.215, 0.62, -4.32], [s * 0.2, 0.8, -4.25], 0.05, 0.016));
      // the catapult's tubes with their bands, the straps out of the box
      black.push(cyl([s * 0.183, 0.12, -4.36], [s * 0.183, 0.76, -4.17], 0.03, 20));
      for (const t of [0.35, 0.72]) metal.push(cyl([s * 0.183, 0.12 + 0.64 * t, -4.36 + 0.19 * t], [s * 0.183, 0.137 + 0.64 * t, -4.355 + 0.19 * t], 0.034, 20));
      black.push(bar([s * 0.055, 0.76, -4.3], [s * 0.07, 0.62, -4.46], 0.045, 0.006), bar([s * 0.07, 0.62, -4.46], [s * 0.1, 0.55, -4.56], 0.045, 0.006));
      metal.push(box(s * 0.062, 0.7, -4.37, 0.05, 0.03, 0.012, 0.003, 0.9));
      // the pan's side: a plate with its knobs
      black.push(box(s * 0.232, 0.13, -4.62, 0.02, 0.07, 0.42, 0.005));
      for (let k = 0; k < 4; k++) metal.push(cyl([s * 0.235, 0.165, -4.76 + k * 0.045], [s * 0.235, 0.17, -4.76 + k * 0.045], 0.006, 10));
    }
    green.push(cyl([-0.16, 0.42, -4.19], [0.16, 0.42, -4.19], 0.042, 22));
    metal.push(cyl([0.16, 0.42, -4.19], [0.19, 0.42, -4.19], 0.016, 14), cyl([-0.17, 0.42, -4.19], [-0.16, 0.42, -4.19], 0.03, 18));
    // the headbox: narrow on top, wide below, its lid in three panels, a warning on each side
    {
      const up: [number, number][] = [[-4.252, 1.03], [-3.962, 1.107], [-3.945, 1.066]], w1 = [0.115, 0.118, 0.13], dn: [number, number][] = [[-4.225, 0.86], [-4.045, 0.775], [-4.03, 0.782]], w2 = [0.178, 0.235, 0.24];
      const L = (s: number, i: number): P3 => [s * w1[i], up[i][1], up[i][0]], D = (s: number, i: number): P3 => [s * w2[i], dn[i][1], dn[i][0]];
      hood.push(sheet([[L(-1, 0), L(1, 0)], [L(-1, 1), L(1, 1)], [L(-1, 2), L(1, 2)], [D(-1, 2), D(1, 2)]]), sheet([[D(-1, 0), D(1, 0)], [L(-1, 0), L(1, 0)]]));
      for (const s of [-1, 1]) {
        const q = [L(s, 0), L(s, 1), L(s, 2), D(s, 2), D(s, 1), D(s, 0)], c: P3 = [s * 0.17, 0.95, -4.1];
        for (let i = 0; i < 6; i++) { const a = q[i], b = q[(i + 1) % 6]; hood.push(s > 0 ? mesh([...c, ...a, ...b]) : mesh([...c, ...b, ...a])); }
        const f: Face = face([s * 0.1465, 0.955, -4.17], [s * 0.1575, 0.955, -4.1], [s * 0.134, 1.0, -4.085], [s * 0.1225, 1.0, -4.155]), h = s * 0.004;
        const lab = (u0: number, u1: number, v0: number, v1: number, d: number) => { const g = flat(f, u0, u1, v0, v1, h + s * d); return s > 0 ? turned(g) : g; };
        red.push(lab(0, 1, 0, 1, 0));
        for (let k = 0; k < 5; k++) yellow.push(lab(0.1 + k * 0.17, 0.2 + k * 0.17, 0.42, 0.88, 0.0025));
        black.push(box(s * 0.055, 1.0725, -4.1, 0.003, 0.004, 0.25, 0, -0.26));
      }
      for (let k = 0; k < 3; k++) black.push(box(0, 1.045 + k * 0.0265, -4.2 + k * 0.1, 0.23, 0.004, 0.003, 0, -0.26));
      black.push(box(0, 0.9, -4.0, 0.12, 0.17, 0.07, 0.012, 0.26));
    }
  }
}

/** what the pilot sees of it besides what cockpit.ts builds for every jet (its displays, the stick, the throttle, the seat) */
export function around35(): Lists {
  const l = lists();
  dash(l, true);
  rails(l);
  bow(l);
  return l;
}

export function buildCockpit35(v: AirframeVisual): void {
  const l = lists();
  dash(l, false);
  rails(l);
  consoles(l);
  shelf(l);
  bow(l);
  seat(l);
  const inside = (g: G, m: THREE.Material, name: string) => {
    if (!g.length) return;
    const o = v.addMesh(join(g), m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  const mat = (color: number, roughness: number, metalness = 0.05, both = false) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: both ? THREE.DoubleSide : THREE.FrontSide });
  inside(l.hood, mat(0x2f3233, 0.8, 0.05, true), 'cockpit-hood');
  inside(l.black, mat(0x1b1d1e, 0.72, 0.05, true), 'cockpit-black');
  inside(l.pale, mat(0x83888a, 0.6, 0.1), 'cockpit-pale');
  inside(l.tub, mat(0x5d6264, 0.7, 0.08, true), 'cockpit-tub');
  inside(l.metal, mat(0x6c7071, 0.5, 0.35), 'cockpit-metal');
  inside(l.cloth, mat(0x191a1b, 0.88, 0, true), 'seat-cloth');
  inside(l.yellow, mat(0xb08a24, 0.6), 'cockpit-yellow');
  inside(l.red, mat(0xa92620, 0.55, 0.05, true), 'cockpit-red');
  inside(l.white, mat(0xc4c8c9, 0.5, 0.1, true), 'cockpit-white');
  inside(l.cord, mat(0xb7b897, 0.7), 'canopy-cord');
  inside(l.olive, mat(0x6b7450, 0.75), 'canopy-blocks');
  inside(l.green, mat(0x1f4a2a, 0.45, 0.1), 'oxygen-bottle');
  inside(l.screen, mat(0x0a1230, 0.2, 0.1), 'cockpit-screen');
  inside(l.tint, new THREE.MeshBasicMaterial({ color: 0x10264a }), 'cockpit-portals');
  inside(l.lines, new THREE.MeshBasicMaterial({ color: 0x6fa8b8 }), 'cockpit-lines');
  inside(l.hot, new THREE.MeshBasicMaterial({ color: 0xb05a34 }), 'cockpit-warnings');
}
const i0 = (y: number) => y > 0.7;
/** a sheet seen from its other side */
function turned(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g.clone(), p = o.attributes.position;
  for (let i = 0; i < p.count; i += 3) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]; p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, x, y, z); }
  o.computeVertexNormals();
  return strip(o);
}
