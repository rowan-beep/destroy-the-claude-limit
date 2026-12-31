// The Su-35S's cockpit as seen from outside through the glass: the grey coaming with the head-up display's heavy box and its slanted
// plate, the two big MFI-35 screens side by side with a column of small round instruments between them, the turquoise panel, walls and
// consoles every Sukhoi has, the K-36D-3.5 seat with its cloth-covered headrest and twin firing loops, the shelf behind it, the hood's
// teal frame with its second arch and the three mirrors on the bow.
// Where they are: the glass, both arches and the display's plate were measured on the model our body was measured on (it has nothing else
// inside); the colours, the seat's cover, the frame and the mirrors come from photographs of jet 07 at Le Bourget in 2013.
// GUESS: the screens' frames (33 x 27 cm for a 23 x 30 cm glass), the consoles, switches and what stands on the shelf, by eye. The words
// on the panels are left out. The pilot's own view hides these parts: cockpit.ts builds that one.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join } from './kit';
import { bar } from './f15exCockpit';
import { box, cyl, pipe, shell, flank, prism, face, flat, slab, knob, Face } from './f35aCockpit';
import { partMaterials } from './parts';
import { glassFoot, glassTop, glassX, hoop, BOW, GLASS_Z } from './su35Shape';

type G = THREE.BufferGeometry[];
const NAMES = ['hood', 'black', 'teal', 'tub', 'white', 'metal', 'cloth', 'strap', 'yellow', 'red', 'screen', 'green', 'blue', 'mirror', 'glass'] as const;
type Lists = Record<(typeof NAMES)[number], G>;

/** where the pilot's eyes are */
export const EYE = new THREE.Vector3(0, 1.38, -6.95);
/** the coaming's aft edge, the wall behind the seat, the floor and the step in it over the nose wheels' bay */
const EDGE = -7.6, WALL = -6.4, FLOOR = 0.3, STEP = -6.9, DECK = 0.68;
const sill = (z: number) => glassFoot(z).w - 0.05;

/** the coaming, the panel with its screens, the head-up display */
function dash(l: Lists): void {
  const { hood, black, metal, white, green, blue, screen, glass, red, tub } = l;
  const E: P2[] = [[0, 1.2], [0.13, 1.198], [0.23, 1.175], [0.315, 1.12], [0.365, 1.075], [0.385, 0.99]];
  const row = (z: number, end = false): P3[] => {
    const drop = (EDGE - z) * 0.2, f = glassFoot(z);
    return E.map(([x, y], i): P3 => { const v = Math.max(f.y - 0.006, Math.min(y - drop, glassTop(z) - 0.03 - x * 0.12)); return [Math.min(x, Math.max(0, glassX(v, z) - 0.014)), v, z + (end ? [0, 0, 0.006, 0.02, 0.05, 0.1][i] : 0)]; });
  };
  // (a dark tray closes it at the windscreen's tip)
  black.push(shell([-8.925, -8.88, -8.8, -8.7, -8.6, -8.5].map((z) => { const f = glassFoot(z); return [[0, f.y - 0.014, z], [Math.max(0.004, f.w - 0.002), f.y - 0.006, z]] as P3[]; })));
  const edge = row(EDGE, true), rows = [-8.72, -8.6, -8.45, -8.3, -8.15, -8, -7.85, -7.7].map((z) => row(z));
  hood.push(shell([...rows, edge]));
  const inner = edge.map(([x, y, z]): P3 => [Math.max(0, x - (x > 0.15 ? 0.012 : 0)), y - 0.012, z]);
  black.push(shell([edge, inner]), shell([inner, inner.map(([x, y, z]): P3 => [x * 0.99, y - 0.012, z - 0.05])]));
  // (from it out to the glass and back past the bow)
  for (const s of [1, -1]) hood.push(flank(s, [-8.6, -8.4, -8.2, -8, -7.85, -7.7, EDGE, -7.5, -7.42].map((z) => { const f = glassFoot(z), q = z > EDGE - 0.01 ? sill(z) : row(z)[5][0]; return [[q - 0.004, f.y - 0.007, z], [f.w - 0.004, f.y - 0.004, z]] as P3[]; })));

  // --- the panel ---------------------------------------------------------------------------------------------------------------------------
  const W = 0.366, Y0 = 0.74, Y1 = 1.185, plane = face([-W, Y0, -7.545], [W, Y0, -7.545], [W, Y1, -7.64], [-W, Y1, -7.64]);
  const p: Face = (x, y, h = 0) => plane((x + W) / (2 * W), (y - Y0) / (Y1 - Y0), h);
  // (its top follows the coaming's shoulders, just under them)
  const T: P2[] = [[0, 1.168], [0.13, 1.168], [0.23, 1.145], [0.315, 1.09], [W, 1.045]];
  tub.push(shell([T.map(([x, y]) => p(x, y)), T.map(([x]) => p(x, 0.8))]), flat(p, -0.12, 0.12, 0.62, 0.8, 0));
  black.push(slab(p, -W, W, 0.796, 0.803, 0, 0.012));
  // --- the two big screens: 33 x 27 cm frames with keys all round
  const seg = (to: G, x: number, y: number, a: P2, b: P2, w = 0.0014) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / d) * (w / 2), ny = ((b[0] - a[0]) / d) * (w / 2), c = (q: P2, k: number) => p(x + q[0] + nx * k, y + q[1] + ny * k, 0.0212), g = new THREE.BufferGeometry(), [A, B, C, D] = [c(a, -1), c(b, -1), c(b, 1), c(a, 1)]; g.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...B, ...C, ...A, ...C, ...D], 3)); g.computeVertexNormals(); to.push(g); };
  const arc = (to: G, x: number, y: number, r: number, a0: number, a1: number, o: P2 = [0, 0]) => { const n = 18, q = (t: number): P2 => [o[0] + Math.cos(t) * r, o[1] + Math.sin(t) * r]; for (let i = 0; i < n; i++) seg(to, x, y, q(a0 + ((a1 - a0) * i) / n), q(a0 + ((a1 - a0) * (i + 1)) / n)); };
  for (const s of [-1, 1]) {
    const x = s * 0.2, y = 0.99;
    black.push(slab(p, x - 0.163, x + 0.163, y - 0.133, y + 0.133, 0, 0.018));
    metal.push(slab(p, x - 0.146, x + 0.146, y - 0.113, y + 0.116, 0.018, 0.019));
    screen.push(flat(p, x - 0.142, x + 0.142, y - 0.108, y + 0.112, 0.02));
    for (let k = 0; k < 9; k++) { const t = -0.12 + k * 0.03; for (const e of [-0.124, 0.125]) white.push(slab(p, x + t - 0.0075, x + t + 0.0075, y + e - 0.0045, y + e + 0.0045, 0.018, 0.0205)); }
    for (let k = 0; k < 7; k++) { const t = -0.09 + k * 0.03; for (const e of [-1, 1]) white.push(slab(p, x + e * 0.1545 - 0.0045, x + e * 0.1545 + 0.0045, y + t - 0.0075, y + t + 0.0075, 0.018, 0.0205)); }
    // what they show: the map with the jet in it, the radar's fan with the engines' bars beside it
    if (s < 0) { arc(green, x, y, 0.085, 0, 2 * Math.PI); arc(blue, x, y, 0.045, 0, 2 * Math.PI); seg(green, x, y, [-0.006, -0.008], [0, 0.012], 0.002); seg(green, x, y, [0.006, -0.008], [0, 0.012], 0.002); seg(blue, x, y, [0, 0.012], [0.05, 0.095]); seg(blue, x, y, [0.05, 0.095], [0.11, 0.06]); for (let k = 0; k < 5; k++) seg(blue, x, y, [-0.13, 0.08 - k * 0.014], [-0.105, 0.08 - k * 0.014], 0.004); }
    else { arc(green, x, y, 0.15, 1.0, 2.14, [-0.03, -0.085]); arc(blue, x, y, 0.09, 1.0, 2.14, [-0.03, -0.085]); seg(green, x, y, [-0.03, -0.085], [0.051, 0.041]); seg(green, x, y, [-0.03, -0.085], [-0.111, 0.041]); for (const [u, v] of [[-0.05, 0.02], [0.004, 0.0], [-0.02, 0.05]]) seg(blue, x, y, [u - 0.004, v], [u + 0.004, v], 0.005); for (const k of [0, 1]) { seg(green, x, y, [0.095 + k * 0.022, -0.08], [0.095 + k * 0.022, 0.01 + k * 0.012], 0.008); } }
  }
  // the column of round instruments between them, the row of small switches under the screens
  for (const [y, r] of [[1.09, 0.03], [1.015, 0.03], [0.94, 0.03], [0.88, 0.018]]) { metal.push(knob(p, 0, y, r, 0.012, r)); screen.push(cyl(p(0, y, 0.012), p(0, y, 0.0125), r * 0.86, 24)); white.push(slab(p, -0.0012, 0.0012, y, y + r * 0.62, 0.0125, 0.0132)); }
  for (let k = 0; k < 14; k++) { const x = -0.325 + k * 0.05; if (Math.abs(x) < 0.03) continue; (k % 5 === 2 ? red : k % 3 ? metal : white).push(knob(p, x, 0.828, 0.0065, k % 3 ? 0.014 : 0.006)); }
  { // the landing gear's handle on the left
    metal.push(cyl(p(-0.345, 0.93, 0.01), p(-0.345, 0.93, 0.05), 0.005, 8)); red.push(cyl(p(-0.345, 0.93, 0.05), p(-0.345, 0.93, 0.066), 0.014, 16)); }

  // --- the head-up display: a heavy box through the coaming, the control panel on its face and beside it, the slanted plate in its frame ---
  black.push(prism([[-7.98, 1.09], [-7.9, 1.205], [-7.8, 1.235], [-7.585, 1.252], [-7.565, 1.236], [-7.6, 1.09]], -0.098, 0.098, 0.005));
  screen.push(cyl([0, 1.2435, -7.74], [0, 1.2465, -7.74], 0.055, 28));
  {
    const f = face([-0.096, 1.1, -7.594], [0.096, 1.1, -7.594], [0.096, 1.232, -7.561], [-0.096, 1.232, -7.561]);
    metal.push(slab(f, 0.05, 0.95, 0.1, 0.92, 0, 0.004)); screen.push(flat(f, 0.12, 0.62, 0.55, 0.84, 0.0045)); green.push(flat(f, 0.16, 0.5, 0.66, 0.7, 0.005));
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) white.push(slab(f, 0.12 + k * 0.125, 0.21 + k * 0.125, 0.16 + r * 0.12, 0.25 + r * 0.12, 0.004, 0.007));
    for (const v of [0.24, 0.5, 0.75]) black.push(knob(f, 0.8, v, 0.013, 0.014));
    const g = face([0.135, 1.115, -7.583], [0.262, 1.095, -7.575], [0.262, 1.158, -7.592], [0.135, 1.185, -7.597]);
    black.push(slab(g, 0, 1, 0, 1, -0.02, 0.012)); screen.push(flat(g, 0.06, 0.5, 0.2, 0.86, 0.0125)); green.push(flat(g, 0.1, 0.4, 0.6, 0.68, 0.013)); for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) white.push(slab(g, 0.56 + k * 0.14, 0.66 + k * 0.14, 0.16 + r * 0.26, 0.34 + r * 0.26, 0.012, 0.015));
    // (the plate: bottom edge ahead, top edge back toward the pilot; its frame, the two uprights)
    const a: P3 = [-0.094, 1.25, -7.775], b: P3 = [0.094, 1.25, -7.775], c: P3 = [0.094, 1.475, -7.645], d: P3 = [-0.094, 1.475, -7.645], pl = face(a, b, c, d);
    glass.push(flat(pl, 0, 1, 0, 1, 0));
    for (const s of [-1, 1]) { black.push(bar([s * 0.098, 1.23, -7.787], [s * 0.098, 1.4, -7.689], 0.02, 0.007), bar([s * 0.099, 1.235, -7.62], [s * 0.099, 1.38, -7.695], 0.024, 0.008)); metal.push(cyl([s * 0.0955, 1.4, -7.689], [s * 0.0955, 1.475, -7.645], 0.0028, 8)); }
    metal.push(cyl(c, d, 0.0028, 8));
  }
}

/** the walls, consoles, floor and pedals: all turquoise */
function sides(l: Lists): void {
  const { tub, black, metal, white, red, teal, yellow } = l;
  const top = (z: number) => 0.755 - Math.max(0, z + 7) * 0.12;
  for (const s of [-1, 1]) {
    const Z = [-7.5, -7.3, -7.1, -6.9, -6.7, WALL], x0 = 0.262, x1 = 0.415;
    tub.push(flank(s, Z.map((z) => [[x0, z > STEP ? DECK - 0.1 : FLOOR, z], [x0, top(z), z], [x1, top(z), z]] as P3[])));
    // (the slope at the console's front, up to the panel's end)
    tub.push(flank(s, [[[0.3, 0.86, -7.57], [0.4, 0.86, -7.5]], [[x0, top(-7.5), -7.5], [x1, top(-7.5), -7.42]]] as P3[][]), flank(s, [[[0.3, FLOOR, -7.6], [0.3, 0.86, -7.57]], [[x0, FLOOR, -7.5], [x0, top(-7.5), -7.5]]] as P3[][]));
    tub.push(flank(s, [[[0.36, 0.8, -7.55], [0.36, 1.07, -7.61]], [[0.4, 0.8, -7.47], [0.392, 1.04, -7.47]]] as P3[][]));
    const c = (z0: number, z1: number): Face => (s > 0 ? face([x0, top(z1), z1], [x1, top(z1), z1], [x1, top(z0), z0], [x0, top(z0), z0]) : face([-x1, top(z1), z1], [-x0, top(z1), z1], [-x0, top(z0), z0], [-x1, top(z0), z0])), f = c(-7.46, -6.66);
    for (const [v, h] of [[0.02, 0.17], [0.21, 0.24], [0.47, 0.2], [0.69, 0.28]]) black.push(slab(f, 0.08, 0.92, v, v + h, 0, 0.004));
    for (let r = 0; r < 10; r++) for (let k = 0; k < 3; k++) { if ((r * 5 + k * 3 + (s > 0 ? 1 : 0)) % 4 === 0) continue; const u = 0.22 + k * 0.28, w = 0.05 + r * 0.095; if ((r + k) % 3) metal.push(cyl(f(u, w, 0.004), f(u, w + 0.01, 0.026), 0.0045, 8, 0.0035)), black.push(knob(f, u, w, 0.0085, 0.009)); else (r % 4 === 1 ? red : white).push(slab(f, u - 0.06, u + 0.06, w - 0.01, w + 0.01, 0.004, 0.009)); }
    if (s < 0) { // the two throttles on their quadrant
      black.push(box(-0.32, top(-7.2) + 0.014, -7.14, 0.075, 0.028, 0.24, 0.008));
      for (const e of [0, 1]) black.push(bar([-0.303 - e * 0.036, 0.76, -7.12], [-0.303 - e * 0.036, 0.845, -7.135], 0.026, 0.014), box(-0.303 - e * 0.036, 0.872, -7.15, 0.032, 0.056, 0.085, 0.013, 0.2));
    }
    // the wall up to the sill, a pipe along it, the sill with its hooks
    const Q = [-7.6, -7.45, -7.3, -7.1, -6.9, -6.7, -6.5, WALL], y = (z: number) => glassFoot(z).y - 0.006;
    teal.push(flank(s, Q.map((z) => [[sill(z), y(z) - 0.05, z], [sill(z), y(z), z], [glassFoot(z).w - 0.004, y(z) + 0.002, z]] as P3[])));
    tub.push(flank(s, Q.map((z) => [[x1, Math.min(top(z), 0.86) - 0.02, z], [sill(z) + 0.004, y(z) - 0.05, z]] as P3[])));
    metal.push(pipe([[s * 0.39, 0.92, -7.42], [s * 0.382, 0.95, -7.25], [s * 0.378, 0.97, -7.0], [s * 0.37, 1.0, -6.75]], 0.0085, 18));
    black.push(box(s * 0.385, 0.95, -6.92, 0.035, 0.09, 0.13, 0.008), box(s * 0.392, 0.86, -7.2, 0.03, 0.06, 0.16, 0.006));
    for (const z of [-7.25, -6.95, -6.62]) metal.push(box(s * (sill(z) + 0.024), y(z) + 0.005, z, 0.024, 0.01, 0.06, 0.002));
    // the pedals
    metal.push(box(s * 0.15, 0.46, -7.98, 0.11, 0.15, 0.02, 0.004, -0.35), bar([s * 0.15, 0.4, -7.96], [s * 0.15, 0.33, -7.76], 0.032, 0.013));
  }
  // the floor with its step, the wall ahead of the pedals, the pedestal, the wall behind the seat
  tub.push(shell([[-8.3, FLOOR + 0.04], [-8.0, FLOOR], [STEP, FLOOR], [STEP + 0.004, DECK - 0.1], [WALL, DECK - 0.1]].map(([z, y]) => [[0, y, z], [0.42, y, z]] as P3[])));
  black.push(shell([[[0, 0.86, -7.62], [0.36, 0.86, -7.62]], [[0, 0.76, -8.2], [0.36, 0.76, -8.2]], [[0, 0.34, -8.3], [0.36, 0.34, -8.3]]] as P3[][]));
  for (const s of [-1, 1]) black.push(flank(s, [[[0.36, FLOOR, -8.3], [0.36, 0.78, -8.3]], [[0.36, FLOOR, -7.55], [0.36, 0.86, -7.55]]] as P3[][]));
  tub.push(prism([[-7.62, 0.8], [-7.52, 0.75], [-7.46, 0.62], [-7.46, FLOOR], [-7.7, FLOOR], [-7.7, 0.8]], -0.075, 0.075, 0.004));
  { const f = face([-0.07, 0.625, -7.455], [0.07, 0.625, -7.455], [0.07, 0.745, -7.515], [-0.07, 0.745, -7.515]); for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) ((r + k) % 2 ? white : metal).push(knob(f, 0.2 + k * 0.3, 0.2 + r * 0.3, 0.008, 0.01)); yellow.push(slab(f, 0.05, 0.95, 0.02, 0.06, 0, 0.003)); }
  teal.push(shell([[[0, DECK - 0.1, WALL], [0.42, DECK - 0.1, WALL]], [[0, glassFoot(WALL).y - 0.01, WALL], [glassFoot(WALL).w - 0.01, glassFoot(WALL).y - 0.01, WALL]]] as P3[][]));
}

/** the short shelf behind the seat, up to the end of the glass */
function shelf(l: Lists): void {
  const { black, metal, teal, hood, yellow } = l, Z = [WALL - 0.002, -6.25, -6.1, -5.95, GLASS_Z[1] - 0.01], y = (z: number) => glassFoot(z).y - 0.014;
  hood.push(shell(Z.map((z) => [[0, y(z), z], [Math.max(0.05, glassFoot(z).w - 0.004), y(z) + 0.006, z]] as P3[])));
  // (closed at the back: nothing of the body's inside shows)
  { const z = GLASS_Z[1] - 0.012, a = y(z) - 0.02, b = glassTop(z) - 0.004; hood.push(shell(Array.from({ length: 15 }, (_, i) => { const q = a + (b - a) * Math.sin((i / 14) * (Math.PI / 2)); return [[0, q, z], [Math.max(0.004, glassX(q, z) - 0.004), q, z]] as P3[]; }))); }
  // the hood's jack in the middle, a box and a round bottle beside it, cables
  metal.push(cyl([0, y(-6.3) + 0.03, -6.34], [0, y(-6) + 0.1, -5.93], 0.02, 16), cyl([0, y(-6.3) + 0.03, -6.36], [0, y(-6.2) + 0.075, -6.12], 0.03, 18));
  black.push(box(-0.17, y(-6.2) + 0.05, -6.18, 0.16, 0.1, 0.22, 0.012), cyl([0.17, y(-6.2) + 0.05, -6.3], [0.17, y(-6.1) + 0.05, -6.06], 0.045, 22));
  for (const s of [-1, 1]) { black.push(pipe([[s * 0.27, y(-6.35) + 0.015, -6.36], [s * 0.28, y(-6.2) + 0.015, -6.2], [s * 0.24, y(-6) + 0.018, -6.0], [s * 0.1, y(-5.92) + 0.03, -5.92]], 0.009, 22)); teal.push(box(s * 0.3, y(-6.25) + 0.02, -6.26, 0.05, 0.03, 0.08, 0.005)); }
  yellow.push(cyl([0.17, y(-6.2) + 0.05, -6.2], [0.17, y(-6.2) + 0.05, -6.185], 0.0465, 22));
}

/** the hood's frame from inside, its second arch, the mirrors on the bow */
function frames(l: Lists): void {
  const { black, teal, mirror, metal } = l, off = (f: (y: number) => number, d: number) => (y: number) => f(y) + d;
  const inward = (g: THREE.BufferGeometry) => { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } g.computeVertexNormals(); return g; };
  teal.push(inward(hoop(off(BOW[0], 0.004), off(BOW[1], 0.025), [-0.004, -0.02, -0.024, -0.02, -0.004], 48)));
  teal.push(inward(hoop(() => -6.588, () => -6.512, [-0.003, -0.02, -0.024, -0.02, -0.003], 48)));
  // the frame along the hood's foot, inside the glass, with its row of hooks
  for (const s of [1, -1]) {
    const Z = [-7.5, -7.35, -7.2, -7.0, -6.8, -6.6, -6.4, -6.2, -6.05, -5.9];
    teal.push(flank(s, Z.map((z) => { const f = glassFoot(z), y = f.y + 0.05; return [[f.w - 0.034, f.y + 0.004, z], [Math.max(0.02, glassX(y, z) - 0.026), y, z], [Math.max(0.03, glassX(y, z) - 0.004), y + 0.004, z]] as P3[]; })));
    for (const z of [-7.2, -6.85, -6.35]) { const f = glassFoot(z); metal.push(box(s * (f.w - 0.034), f.y + 0.024, z, 0.012, 0.02, 0.05, 0.003)); }
  }
  // the mirrors: a wide one at the top, one either side (photographs)
  for (const [x, y, z, w, turn, roll] of [[0, 1.532, -7.69, 0.15, 0, 0], [0.285, 1.42, -7.66, 0.11, 0.28, -0.8], [-0.285, 1.42, -7.66, 0.11, -0.28, 0.8]] as const) {
    const q = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.12, turn, roll)).setPosition(x, y, z), put = (g: THREE.BufferGeometry, t: G) => t.push(g.applyMatrix4(q));
    put(box(0, 0, -0.008, w, 0.05, 0.016, 0.007), black);
    put(box(0, 0, 0.001, w - 0.013, 0.038, 0.003, 0.001), mirror);
    put(box(0, 0.028, -0.012, 0.02, 0.022, 0.008, 0.002), metal);
  }
}

/** the K-36D-3.5: the pan, the back, the headrest under its cloth cover, the stabilisers' tubes behind, straps, the twin loops */
export function seat(l: Pick<Lists, 'black' | 'metal' | 'cloth' | 'strap' | 'red' | 'white' | 'yellow'>): void {
  const { black, metal, cloth, strap, red, white, yellow } = l;
  // the pan with its sides, the back, both cushions
  black.push(prism([[-7.36, 0.49], [-7.3, 0.36], [-6.93, 0.36], [-6.88, 0.6], [-6.62, 1.2], [-6.72, 1.22], [-6.98, 0.52]], -0.185, 0.185));
  for (const s of [-1, 1]) black.push(prism([[-7.37, 0.5], [-7.31, 0.565], [-7.05, 0.6], [-6.9, 0.7], [-6.8, 0.92], [-6.73, 0.93], [-6.7, 0.88], [-6.86, 0.52], [-7.33, 0.4]], s > 0 ? 0.192 : -0.232, s > 0 ? 0.232 : -0.192, 0.005));
  cloth.push(prism([[-7.35, 0.535], [-7.32, 0.56], [-7.1, 0.548], [-6.93, 0.555], [-6.9, 0.5], [-7.33, 0.48]], -0.185, 0.185, 0.012), prism([[-6.93, 0.57], [-6.8, 0.95], [-6.755, 1.22], [-6.7, 1.22], [-6.72, 0.94], [-6.87, 0.55]], -0.175, 0.175, 0.014));
  // the headrest: a broad cushion with its two wings under one olive cover, the parachute's box over and behind it
  cloth.push(prism([[-6.78, 1.24], [-6.735, 1.27], [-6.725, 1.46], [-6.68, 1.5], [-6.6, 1.485], [-6.6, 1.2], [-6.72, 1.2]], -0.13, 0.13, 0.016));
  black.push(prism([[-6.62, 1.52], [-6.55, 1.535], [-6.49, 1.5], [-6.47, 1.38], [-6.52, 1.05], [-6.66, 1.0], [-6.68, 1.2]], -0.165, 0.165, 0.012));
  for (const s of [-1, 1]) {
    cloth.push(prism([[-6.8, 1.27], [-6.79, 1.42], [-6.75, 1.47], [-6.62, 1.48], [-6.6, 1.2], [-6.76, 1.22]], s > 0 ? 0.128 : -0.185, s > 0 ? 0.185 : -0.128, 0.014));
    // the stabilisers' tubes up the back with their collars and caps, the rails between them
    metal.push(cyl([s * 0.2, 0.62, -6.62], [s * 0.2, 1.47, -6.53], 0.027, 20), cyl([s * 0.2, 1.47, -6.53], [s * 0.2, 1.505, -6.527], 0.027, 20, 0.014));
    for (const y of [0.85, 1.1, 1.36]) black.push(cyl([s * 0.2, y, -6.62 + (y - 0.62) * 0.106], [s * 0.2, y + 0.03, -6.617 + (y - 0.62) * 0.106], 0.033, 20));
    black.push(bar([s * 0.12, 0.62, -6.56], [s * 0.12, 1.38, -6.47], 0.04, 0.05));
    // the straps over the shoulders to the lap, their buckles; the arm guards folded at the sides
    strap.push(bar([s * 0.06, 1.24, -6.775], [s * 0.07, 1.12, -6.805], 0.045, 0.006), bar([s * 0.07, 1.12, -6.805], [s * 0.095, 0.8, -6.905], 0.045, 0.006), bar([s * 0.095, 0.8, -6.905], [s * 0.13, 0.6, -7.0], 0.045, 0.006));
    metal.push(box(s * 0.085, 0.93, -6.873, 0.056, 0.045, 0.014, 0.004, 0.3));
    black.push(box(s * 0.243, 0.62, -6.93, 0.03, 0.12, 0.18, 0.01), box(s * 0.245, 0.55, -7.2, 0.026, 0.08, 0.16, 0.008));
    red.push(box(s * 0.166, 1.43, -6.55, 0.002, 0.045, 0.045, 0)); white.push(box(s * 0.1665, 1.43, -6.55, 0.002, 0.012, 0.03, 0));
    // the twin firing loops between the knees, red
    for (let k = 0; k < 10; k++) { const q = (t: number): P3 => { const a = -0.4 * Math.PI + t * 1.8 * Math.PI; return [s * 0.033 + Math.cos(a) * 0.026, 0.655 + Math.sin(a) * 0.055, -7.3 + Math.sin(a) * 0.012]; }; red.push(cyl(q(k / 10), q((k + 1) / 10), 0.0075, 10)); }
  }
  black.push(box(0, 0.585, -7.305, 0.12, 0.05, 0.05, 0.008));
  yellow.push(box(0, 1.5355, -6.55, 0.1, 0.002, 0.02, 0));
}

export function buildCockpitSu35(v: AirframeVisual): void {
  const l = Object.fromEntries(NAMES.map((n) => [n, []])) as unknown as Lists;
  dash(l);
  sides(l);
  shelf(l);
  frames(l);
  seat(l);
  const inside = (g: G, m: THREE.Material, name: string) => {
    if (!g.length) return;
    const o = v.addMesh(join(g), m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  const mat = (color: number, roughness: number, metalness = 0.05, both = false) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: both ? THREE.DoubleSide : THREE.FrontSide });
  inside(l.hood, mat(0x4b5153, 0.85, 0.03, true), 'cockpit-hood');
  inside(l.black, mat(0x222526, 0.7, 0.08, true), 'cockpit-black');
  inside(l.teal, mat(0x1f5550, 0.6, 0.08, true), 'cockpit-frame');
  inside(l.tub, mat(0x3f8c90, 0.7, 0.04, true), 'cockpit-tub');
  inside(l.white, mat(0xb9bfc1, 0.55, 0.05), 'cockpit-white');
  inside(l.metal, mat(0x6a7173, 0.45, 0.4), 'cockpit-metal');
  inside(l.cloth, mat(0x5a4f38, 0.94, 0, true), 'seat-cloth');
  inside(l.strap, mat(0x6e6f58, 0.85, 0, true), 'seat-straps');
  inside(l.yellow, mat(0xc09a2a, 0.6), 'cockpit-yellow');
  inside(l.red, mat(0xb0261d, 0.55), 'cockpit-red');
  inside(l.screen, mat(0x07090b, 0.2, 0.1), 'cockpit-screens');
  inside(l.green, new THREE.MeshBasicMaterial({ color: 0x4f9a56 }), 'cockpit-lines');
  inside(l.blue, new THREE.MeshBasicMaterial({ color: 0x5a93b8 }), 'cockpit-lines');
  inside(l.mirror, mat(0xdfe3e5, 0.16, 0.6), 'cockpit-mirrors');
  inside(l.glass, partMaterials().glass, 'hud-glass');
}
