// The Su-57's cockpit as seen from outside through the glass: the grey coaming with the wide head-up display on it, two big screens side by
// side in black frames, a small one under them, the key panel between them and the display, the turquoise walls and consoles every Sukhoi
// has, the K-36D-5 seat (built as the Su-35's: the two look alike from outside), the wall behind it, and the dark green frame inside the hood.
// Where they are: the glass and its bow from our own skin; the pilot's head and the display's plate from a photograph from the side
// ("Sukhoi T-50 PAK FA canopy.jpg", Wikimedia Commons); the frame's colour from "Su-57E nose at Dubai Airshow 2025.jpg".
// GUESS: the screens' frames (35 x 27 cm for a 15-inch glass), the consoles and what is on them, by eye. No words are written on the panels.
// The pilot's own view hides these parts: cockpit.ts builds that one.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join } from './kit';
import { bar } from './f15exCockpit';
import { box, cyl, pipe, shell, flank, prism, face, flat, slab, knob, Face } from './f35aCockpit';
import { partMaterials } from './parts';
import { seat } from './su35Cockpit';
import * as hull from './su57Shape';

const { BOW, sheet } = hull;
/** everything in here is written this much further forward than it stands: photographs put the glass, the pilot and what is round them there */
const AFT = 0.14;
const glassX = (z: number) => hull.glassX(z + AFT), glassY = (x: number, z: number) => hull.glassY(x, z + AFT), glassAt = (y: number, z: number) => hull.glassAt(y, z + AFT), bowZ = (x: number) => hull.bowZ(x) - AFT;
const hoop = (rows: readonly (readonly [number, number])[], n: number) => hull.hoop(rows.map((r): [number, number] => [r[0], r[1]]), n).map((r) => r.map(([x, y, z]): P3 => [x, y, z - AFT]));

type G = THREE.BufferGeometry[];
const NAMES = ['hood', 'black', 'frame', 'tub', 'white', 'metal', 'cloth', 'strap', 'yellow', 'red', 'screen', 'green', 'blue', 'glass'] as const;
type Lists = Record<(typeof NAMES)[number], G>;

/** where the pilot's eyes are */
export const EYE = new THREE.Vector3(0, 0.925, -5.95 + AFT);
/** the coaming's aft edge, the wall behind the seat, the floor and the step in it ahead of the nose wheels' bay */
const EDGE = -6.6, WALL = -5.4, FLOOR = -0.13, STEP = -5.62, DECK = 0.12, BACK = -5.21;
const foot = (z: number) => { const w = glassX(Math.min(z, -5.31)); return { w, y: glassY(w, z) }; };
const sill = (z: number) => foot(z).w - 0.05;

/** the coaming, the panel with its screens, the head-up display */
function dash(l: Lists): void {
  const { hood, black, metal, white, green, blue, screen, glass, red, tub } = l;
  const E: P2[] = [[0, 0.768], [0.15, 0.766], [0.27, 0.742], [0.365, 0.69], [0.42, 0.63], [0.44, 0.52]];
  const row = (z: number, end = false): P3[] => {
    const drop = (EDGE - z) * 0.3, f = foot(z);
    return E.map(([x, y], i): P3 => { const v = Math.max(f.y - 0.004, Math.min(y - drop, glassY(0, z) - 0.035 - x * 0.16)); return [Math.min(x, Math.max(0, glassAt(v, z) - 0.016)), v, z + (end ? [0, 0, 0.006, 0.02, 0.05, 0.1][i] : 0)]; });
  };
  // (a dark tray closes it at the windscreen's tip)
  black.push(shell([-7.53, -7.48, -7.42, -7.32, -7.2, -7.1].map((z) => { const f = foot(z); return [[0, f.y - 0.014, z], [Math.max(0.004, f.w - 0.002), f.y - 0.006, z]] as P3[]; })));
  const edge = row(EDGE, true), rows = [-7.3, -7.2, -7.1, -7, -6.9, -6.8, -6.7].map((z) => row(z));
  hood.push(shell([...rows, edge]));
  const inner = edge.map(([x, y, z]): P3 => [Math.max(0, x - (x > 0.15 ? 0.012 : 0)), y - 0.012, z]);
  black.push(shell([edge, inner]), shell([inner, inner.map(([x, y, z]): P3 => [x * 0.99, y - 0.012, z - 0.05])]));
  for (const s of [1, -1]) hood.push(flank(s, [-7.25, -7.1, -7, -6.9, -6.8, -6.7, EDGE, -6.5, -6.42].map((z) => { const f = foot(z), q = z > EDGE - 0.01 ? sill(z) : row(z)[5][0]; return [[q - 0.004, f.y - 0.007, z], [f.w - 0.004, f.y - 0.004, z]] as P3[]; })));

  // --- the panel
  const W = 0.41, Y0 = 0.29, Y1 = 0.755, plane = face([-W, Y0, -6.525], [W, Y0, -6.525], [W, Y1, -6.64], [-W, Y1, -6.64]);
  const p: Face = (x, y, h = 0) => plane((x + W) / (2 * W), (y - Y0) / (Y1 - Y0), h);
  const T: P2[] = [[0, 0.738], [0.15, 0.736], [0.27, 0.702], [0.365, 0.615], [W, 0.53]];
  tub.push(shell([T.map(([x, y]) => p(x, y)), T.map(([x]) => p(x, 0.3))]));
  const seg = (to: G, x: number, y: number, a: P2, b: P2, w = 0.0014) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / d) * (w / 2), ny = ((b[0] - a[0]) / d) * (w / 2), c = (q: P2, k: number) => p(x + q[0] + nx * k, y + q[1] + ny * k, 0.0212), g = new THREE.BufferGeometry(), [A, B, C, D] = [c(a, -1), c(b, -1), c(b, 1), c(a, 1)]; g.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...B, ...C, ...A, ...C, ...D], 3)); g.computeVertexNormals(); to.push(g); };
  const arc = (to: G, x: number, y: number, r: number, a0: number, a1: number, o: P2 = [0, 0]) => { const n = 18, q = (t: number): P2 => [o[0] + Math.cos(t) * r, o[1] + Math.sin(t) * r]; for (let i = 0; i < n; i++) seg(to, x, y, q(a0 + ((a1 - a0) * i) / n), q(a0 + ((a1 - a0) * (i + 1)) / n)); };
  // --- the two big screens, with keys all round
  for (const s of [-1, 1]) {
    const x = s * 0.189, y = 0.515;
    black.push(slab(p, x - 0.178, x + 0.178, y - 0.135, y + 0.135, 0, 0.018));
    metal.push(slab(p, x - 0.158, x + 0.158, y - 0.118, y + 0.118, 0.018, 0.019));
    screen.push(flat(p, x - 0.153, x + 0.153, y - 0.114, y + 0.114, 0.02));
    for (let k = 0; k < 10; k++) { const t = -0.135 + k * 0.03; for (const e of [-0.1265, 0.1265]) white.push(slab(p, x + t - 0.0075, x + t + 0.0075, y + e - 0.004, y + e + 0.004, 0.018, 0.0205)); }
    for (let k = 0; k < 7; k++) { const t = -0.09 + k * 0.03; for (const e of [-1, 1]) white.push(slab(p, x + e * 0.168 - 0.0045, x + e * 0.168 + 0.0045, y + t - 0.0075, y + t + 0.0075, 0.018, 0.0205)); }
    // what they show: the map with the jet in it, the radar's fan with the engines' bars beside it
    if (s < 0) { arc(green, x, y, 0.09, 0, 2 * Math.PI); arc(blue, x, y, 0.048, 0, 2 * Math.PI); seg(green, x, y, [-0.006, -0.008], [0, 0.012], 0.002); seg(green, x, y, [0.006, -0.008], [0, 0.012], 0.002); seg(blue, x, y, [0, 0.012], [0.05, 0.095]); seg(blue, x, y, [0.05, 0.095], [0.12, 0.06]); for (let k = 0; k < 5; k++) seg(blue, x, y, [-0.14, 0.08 - k * 0.014], [-0.115, 0.08 - k * 0.014], 0.004); }
    else { arc(green, x, y, 0.15, 1.0, 2.14, [-0.03, -0.085]); arc(blue, x, y, 0.09, 1.0, 2.14, [-0.03, -0.085]); seg(green, x, y, [-0.03, -0.085], [0.051, 0.041]); seg(green, x, y, [-0.03, -0.085], [-0.111, 0.041]); for (const [u, v] of [[-0.05, 0.02], [0.004, 0.0], [-0.02, 0.05]]) seg(blue, x, y, [u - 0.004, v], [u + 0.004, v], 0.005); for (const k of [0, 1]) seg(green, x, y, [0.1 + k * 0.022, -0.08], [0.1 + k * 0.022, 0.01 + k * 0.012], 0.008); }
  }
  // the key panel between the coaming and the screens, with its little screen; the standby display at the top right; the small screen below
  black.push(slab(p, -0.12, 0.12, 0.658, 0.73, 0, 0.012), slab(p, 0.19, 0.285, 0.655, 0.704, 0, 0.012), slab(p, -0.09, 0.09, 0.305, 0.375, 0, 0.014));
  screen.push(flat(p, -0.045, 0.045, 0.672, 0.72, 0.0125), flat(p, 0.2, 0.275, 0.661, 0.698, 0.0125), flat(p, -0.078, 0.078, 0.313, 0.367, 0.0145));
  green.push(flat(p, -0.035, 0.02, 0.704, 0.709, 0.013), flat(p, -0.035, 0.03, 0.688, 0.693, 0.013)); blue.push(flat(p, 0.21, 0.265, 0.678, 0.681, 0.013));
  for (const s of [-1, 1]) for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) white.push(slab(p, s * (0.062 + k * 0.021) - 0.0075, s * (0.062 + k * 0.021) + 0.0075, 0.669 + r * 0.0155, 0.679 + r * 0.0155, 0.012, 0.0145));
  for (let k = 0; k < 12; k++) { const x = -0.33 + k * 0.06; if (Math.abs(x) < 0.11) continue; (k % 5 === 2 ? red : k % 3 ? metal : white).push(knob(p, x, 0.34, 0.0065, k % 3 ? 0.014 : 0.006)); }
  metal.push(cyl(p(-0.385, 0.47, 0.01), p(-0.385, 0.47, 0.05), 0.005, 8)); red.push(cyl(p(-0.385, 0.47, 0.05), p(-0.385, 0.47, 0.066), 0.014, 16));

  // --- the head-up display: a wide low box in the coaming, its lens, the slanted plate in a thin frame
  black.push(prism([[-7.0, 0.62], [-6.93, 0.7], [-6.84, 0.755], [-6.6, 0.79], [-6.575, 0.776], [-6.6, 0.68]], -0.135, 0.135, 0.005));
  screen.push(box(0, 0.7755, -6.7, 0.2, 0.006, 0.12, 0.002, 0.13));
  {
    const zt = -6.565, yt = Math.min(0.945, glassY(0.13, zt) - 0.04), a: P3 = [-0.145, 0.782, -6.735], b: P3 = [0.145, 0.782, -6.735], c: P3 = [0.13, yt, zt], d: P3 = [-0.13, yt, zt], pl = face(a, b, c, d);
    glass.push(flat(pl, 0, 1, 0, 1, 0));
    for (const s of [-1, 1]) { black.push(bar([s * 0.148, 0.76, -6.75], [s * 0.141, 0.822, -6.69], 0.02, 0.006)); metal.push(cyl([s * 0.141, 0.82, -6.69], [s * 0.1315, yt, zt], 0.0028, 8)); }
    metal.push(cyl(c, d, 0.0028, 8));
  }
}

/** the walls, consoles, floor and pedals: all turquoise */
function sides(l: Lists): void {
  const { tub, black, metal, white, red, frame, yellow } = l;
  const top = (z: number) => 0.325 - Math.max(0, z + 6) * 0.1;
  for (const s of [-1, 1]) {
    const Z = [-6.5, -6.3, -6.1, -5.9, -5.7, WALL], x0 = 0.272, x1 = 0.46;
    tub.push(flank(s, Z.map((z) => [[x0, z > STEP ? DECK - 0.1 : FLOOR, z], [x0, top(z), z], [x1, top(z), z]] as P3[])));
    tub.push(flank(s, [[[0.33, 0.43, -6.57], [0.45, 0.43, -6.5]], [[x0, top(-6.5), -6.5], [x1, top(-6.5), -6.42]]] as P3[][]), flank(s, [[[0.33, FLOOR, -6.6], [0.33, 0.43, -6.57]], [[x0, FLOOR, -6.5], [x0, top(-6.5), -6.5]]] as P3[][]));
    tub.push(flank(s, [[[0.4, 0.36, -6.55], [0.385, 0.55, -6.592]], [[0.45, 0.36, -6.47], [0.442, 0.5, -6.47]]] as P3[][]));
    const c = (z0: number, z1: number): Face => (s > 0 ? face([x0, top(z1), z1], [x1, top(z1), z1], [x1, top(z0), z0], [x0, top(z0), z0]) : face([-x1, top(z1), z1], [-x0, top(z1), z1], [-x0, top(z0), z0], [-x1, top(z0), z0])), f = c(-6.46, -5.66);
    for (const [v, h] of [[0.02, 0.17], [0.21, 0.24], [0.47, 0.2], [0.69, 0.28]]) black.push(slab(f, 0.08, 0.92, v, v + h, 0, 0.004));
    for (let r = 0; r < 10; r++) for (let k = 0; k < 3; k++) { if ((r * 5 + k * 3 + (s > 0 ? 1 : 0)) % 4 === 0) continue; const u = 0.22 + k * 0.28, w = 0.05 + r * 0.095; if ((r + k) % 3) metal.push(cyl(f(u, w, 0.004), f(u, w + 0.01, 0.026), 0.0045, 8, 0.0035)), black.push(knob(f, u, w, 0.0085, 0.009)); else (r % 4 === 1 ? red : white).push(slab(f, u - 0.06, u + 0.06, w - 0.01, w + 0.01, 0.004, 0.009)); }
    if (s < 0) { // the two throttles on their quadrant
      black.push(box(-0.345, top(-6.2) + 0.014, -6.14, 0.08, 0.028, 0.24, 0.008));
      for (const e of [0, 1]) black.push(bar([-0.327 - e * 0.036, 0.33, -6.12], [-0.327 - e * 0.036, 0.415, -6.135], 0.026, 0.014), box(-0.327 - e * 0.036, 0.442, -6.15, 0.032, 0.056, 0.085, 0.013, 0.2));
    }
    // the wall up to the sill, a pipe along it, the sill
    const Q = [-6.6, -6.45, -6.3, -6.1, -5.9, -5.7, -5.5, WALL], y = (z: number) => foot(z).y - 0.006;
    frame.push(flank(s, Q.map((z) => [[sill(z), y(z) - 0.05, z], [sill(z), y(z), z], [foot(z).w - 0.004, y(z) + 0.002, z]] as P3[])));
    tub.push(flank(s, Q.map((z) => [[Math.min(x1, sill(z) + 0.004), Math.min(top(z), y(z) - 0.06) - 0.02, z], [sill(z) + 0.004, y(z) - 0.05, z]] as P3[])));
    metal.push(pipe([[s * 0.45, y(-6.4) - 0.075, -6.4], [s * 0.455, y(-6.2) - 0.08, -6.2], [s * 0.45, y(-6) - 0.085, -6.0], [s * 0.43, y(-5.8) - 0.09, -5.8]], 0.0085, 18));
    for (const z of [-6.25, -5.95, -5.65]) metal.push(box(s * (sill(z) + 0.024), y(z) + 0.005, z, 0.024, 0.01, 0.06, 0.002));
    // the pedals
    metal.push(box(s * 0.15, 0.03, -6.98, 0.11, 0.15, 0.02, 0.004, -0.35), bar([s * 0.15, -0.03, -6.96], [s * 0.15, -0.1, -6.76], 0.032, 0.013));
  }
  // the floor with its step, the wall ahead of the pedals, the pedestal, the wall behind the seat
  tub.push(shell([[-7.2, FLOOR + 0.04], [-7.0, FLOOR], [STEP, FLOOR], [STEP + 0.004, DECK - 0.1], [WALL, DECK - 0.1]].map(([z, y]) => [[0, y, z], [0.47, y, z]] as P3[])));
  black.push(shell([[[0, 0.42, -6.62], [0.4, 0.42, -6.62]], [[0, 0.3, -7.1], [0.4, 0.3, -7.1]], [[0, -0.09, -7.2], [0.4, -0.09, -7.2]]] as P3[][]));
  for (const s of [-1, 1]) black.push(flank(s, [[[0.4, FLOOR, -7.2], [0.4, 0.32, -7.2]], [[0.4, FLOOR, -6.55], [0.4, 0.42, -6.55]]] as P3[][]));
  tub.push(prism([[-6.62, 0.31], [-6.52, 0.29], [-6.46, 0.18], [-6.46, FLOOR], [-6.7, FLOOR], [-6.7, 0.31]], -0.085, 0.085, 0.004));
  { const f = face([-0.08, 0.185, -6.455], [0.08, 0.185, -6.455], [0.08, 0.287, -6.515], [-0.08, 0.287, -6.515]); for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) ((r + k) % 2 ? white : metal).push(knob(f, 0.2 + k * 0.3, 0.2 + r * 0.3, 0.008, 0.01)); yellow.push(slab(f, 0.05, 0.95, 0.02, 0.06, 0, 0.003)); }
  frame.push(shell([[[0, DECK - 0.1, WALL], [0.44, DECK - 0.1, WALL]], [[0, 0.62, WALL], [glassAt(0.62, WALL) - 0.01, 0.62, WALL]]] as P3[][]));
}

/** the shelf behind the seat and the wall that closes it at the end of the glass: nothing of the body's inside shows */
function back(l: Lists): void {
  const { black, metal, hood, frame } = l, Y = 0.62;
  hood.push(shell([WALL - 0.002, -5.33, BACK].map((z) => [[0, Y, z], [glassAt(Y, z) - 0.006, Y, z]] as P3[])));
  const top = glassY(0, BACK) - 0.004;
  hood.push(shell(Array.from({ length: 17 }, (_, i) => { const q = Y - 0.01 + (top - Y + 0.01) * Math.sin((i / 16) * (Math.PI / 2)); return [[0, q, BACK], [Math.max(0.004, glassAt(q, BACK) - 0.004), q, BACK]] as P3[]; })));
  // the hood's jack in the middle, a bottle and a box beside it
  metal.push(cyl([0, Y + 0.02, -5.36], [0, Y + 0.33, -5.235], 0.02, 16), cyl([0, Y + 0.02, -5.365], [0, Y + 0.17, -5.305], 0.03, 18));
  black.push(cyl([0.16, Y + 0.05, -5.38], [0.16, Y + 0.05, -5.23], 0.042, 20), box(-0.17, Y + 0.05, -5.3, 0.15, 0.1, 0.13, 0.01));
  for (const s of [-1, 1]) frame.push(bar([s * 0.27, Y, -5.25], [s * 0.2, Y + 0.36, -5.235], 0.03, 0.02));
}

/** the bow and the hood's frame from inside, the mirrors on the bow */
function frames(l: Lists): void {
  const { black, frame, metal } = l, B = BOW;
  const g = sheet(hoop([[-B - 0.004, -0.004], [-B + 0.008, -0.026], [B - 0.008, -0.026], [B + 0.004, -0.004]], 48));
  g.computeVertexNormals();
  frame.push(g);
  for (const s of [1, -1]) {
    // along the hood's foot, inside the glass, with its row of hooks
    const Z = [-5.98, -5.85, -5.7, -5.55, -5.42, -5.32];
    frame.push(flank(s, Z.map((z) => { const f = foot(z), y = f.y + 0.045; return [[f.w - 0.034, f.y + 0.002, z], [Math.max(0.02, glassAt(y, z) - 0.028), y, z], [Math.max(0.03, glassAt(y, z) - 0.004), y + 0.004, z]] as P3[]; })));
    for (const z of [-5.85, -5.62, -5.42]) { const f = foot(z); metal.push(box(s * (f.w - 0.036), f.y + 0.022, z, 0.012, 0.02, 0.05, 0.003)); }
    // a mirror either side
    const z = bowZ(0.33) + 0.02;
    black.push(box(s * 0.3, glassY(0.3, z) - 0.095, z, 0.09, 0.045, 0.014, 0.006, 0.1));
  }
}

export function buildCockpitSu57(v: AirframeVisual): void {
  const l = Object.fromEntries(NAMES.map((n) => [n, []])) as unknown as Lists;
  dash(l);
  sides(l);
  back(l);
  frames(l);
  {
    const q = { black: [] as G, metal: [] as G, cloth: [] as G, strap: [] as G, red: [] as G, white: [] as G, yellow: [] as G };
    seat(q);
    // (the Su-35's seat stands with the pilot's eyes at 1.38, -6.95)
    for (const [k, gs] of Object.entries(q)) for (const g of gs) l[k as keyof Lists].push(g.translate(0, EYE.y - 1.395, EYE.z - AFT + 6.95));
  }
  const inside = (g: G, m: THREE.Material, name: string) => {
    if (!g.length) return;
    const o = v.addMesh(join(g).translate(0, 0, AFT), m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  const mat = (color: number, roughness: number, metalness = 0.05, both = false) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: both ? THREE.DoubleSide : THREE.FrontSide });
  inside(l.hood, mat(0x3a4042, 0.85, 0.03, true), 'cockpit-hood');
  inside(l.black, mat(0x222526, 0.7, 0.08, true), 'cockpit-black');
  inside(l.frame, mat(0x27473f, 0.6, 0.08, true), 'cockpit-frame');
  inside(l.tub, mat(0x3f8c90, 0.7, 0.04, true), 'cockpit-tub');
  inside(l.white, mat(0xb9bfc1, 0.55, 0.05), 'cockpit-white');
  inside(l.metal, mat(0x6a7173, 0.45, 0.4), 'cockpit-metal');
  inside(l.cloth, mat(0x2e302c, 0.94, 0, true), 'seat-cloth');
  inside(l.strap, mat(0x6e6f58, 0.85, 0, true), 'seat-straps');
  inside(l.yellow, mat(0xc09a2a, 0.6), 'cockpit-yellow');
  inside(l.red, mat(0xb0261d, 0.55), 'cockpit-red');
  inside(l.screen, mat(0x07090b, 0.2, 0.1), 'cockpit-screens');
  inside(l.green, new THREE.MeshBasicMaterial({ color: 0x4f9a56 }), 'cockpit-lines');
  inside(l.blue, new THREE.MeshBasicMaterial({ color: 0x5a93b8 }), 'cockpit-lines');
  inside(l.glass, partMaterials().glass, 'hud-glass');
}
