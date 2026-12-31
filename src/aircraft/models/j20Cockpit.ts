// The J-20A's cockpit as seen from outside through the glass: the dark coaming, the head-up display's round-cornered plate that shines green in daylight
// photographs, one screen across the panel with a narrow one at either end, the key panel over them, dark grey consoles, the seat (built as the
// Gripen's Martin-Baker: the Chinese one is of the same kind), the wall and shelf behind it, the dark green frame inside the hood.
// Where they are: the glass and its bow from our own skin; the pilot's head and the display's plate (0.26 m wide, from 0.90 to 1.12 m up) from the
// photographs of the jets at Zhuhai in 2026, through each picture's own camera.
// GUESS: everything below the glass's edge, laid out after the cockpit AVIC shows at Zhuhai; no words are written on the panels.
// The pilot's own view hides these parts: cockpit.ts builds that one.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, colorize } from './kit';
import { bar } from './f15exCockpit';
import { box, cyl, pipe, shell, flank, prism, face, flat, slab, knob, sheet, mesh, Face } from './f35aCockpit';
import { seat } from './gripenCockpit';
import { BOW, bowZ, glassX, glassY } from './j20Shape';

type G = THREE.BufferGeometry[];
const NAMES = ['hood', 'black', 'frame', 'tub', 'white', 'metal', 'cloth', 'olive', 'strap', 'yellow', 'red', 'screen', 'green', 'blue', 'plate'] as const;
type Lists = Record<(typeof NAMES)[number], G>;

/** where the pilot's eyes are */
export const EYE = new THREE.Vector3(0, 1.1, -6.72);
/** the coaming's aft edge, the wall behind the seat, the floor; the shelf behind the wall and where it ends */
const EDGE = -7.37, WALL = -6.09, FLOOR = 0.03, SHELF = 0.84, BACK = -5.72;
const foot = (z: number) => { const w = glassX(Math.min(z, -6.04)); return { w, y: glassY(w, z) }; };
const sill = (z: number) => foot(z).w - 0.05;
/** how far out the glass is at a height */
const glassAt = (y: number, z: number): number => { let a = 0, b = glassX(z); if (glassY(b, z) >= y) return b; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (glassY(m, z) > y) a = m; else b = m; } return a; };

/** the coaming, the panel with its screens, the head-up display */
function dash(l: Lists): void {
  const { hood, black, metal, white, green, blue, screen, plate, red, tub, yellow } = l;
  const E: P2[] = [[0, 0.93], [0.15, 0.928], [0.27, 0.904], [0.365, 0.852], [0.42, 0.79], [0.45, 0.7]];
  const row = (z: number, end = false): P3[] => {
    const drop = (EDGE - z) * 0.27, f = foot(z);
    return E.map(([x, y], i): P3 => { const v = Math.max(f.y - 0.004, Math.min(y - drop, glassY(0, z) - 0.035 - x * 0.16)); return [Math.min(x, Math.max(0, glassAt(v, z) - 0.016)), v, z + (end ? [0, 0, 0.006, 0.02, 0.05, 0.1][i] : 0)]; });
  };
  // (a dark tray closes it at the windscreen's tip)
  black.push(shell([-8.19, -8.17, -8.13, -8.07, -7.98, -7.88].map((z) => { const f = foot(z); return [[0, f.y - 0.014, z], [Math.max(0.004, f.w - 0.002), f.y - 0.006, z]] as P3[]; })));
  const edge = row(EDGE, true);
  hood.push(shell([...[-8.02, -7.94, -7.86, -7.78, -7.7, -7.6, -7.5, -7.42].map((z) => row(z)), edge]));
  const inner = edge.map(([x, y, z]): P3 => [Math.max(0, x - (x > 0.15 ? 0.012 : 0)), y - 0.012, z]);
  black.push(shell([edge, inner]), shell([inner, inner.map(([x, y, z]): P3 => [x * 0.99, y - 0.012, z - 0.05])]));
  for (const s of [1, -1]) hood.push(flank(s, [-8.02, -7.94, -7.86, -7.78, -7.7, -7.6, -7.5, EDGE, -7.27, -7.19].map((z) => { const f = foot(z), q = z > EDGE - 0.01 ? sill(z) : row(z)[5][0]; return [[q - 0.004, f.y - 0.007, z], [f.w - 0.004, f.y - 0.004, z]] as P3[]; })));

  // --- the panel
  const W = 0.42, Y0 = 0.45, Y1 = 0.915, plane = face([-W, Y0, -7.295], [W, Y0, -7.295], [W, Y1, -7.41], [-W, Y1, -7.41]);
  const p: Face = (x, y, h = 0) => plane((x + W) / (2 * W), (y - Y0) / (Y1 - Y0), h);
  const T: P2[] = [[0, 0.9], [0.15, 0.898], [0.27, 0.864], [0.365, 0.777], [W, 0.7]];
  tub.push(shell([T.map(([x, y]) => p(x, y)), T.map(([x]) => p(x, 0.46))]));
  const seg = (to: G, a: P2, b: P2, w = 0.0016) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / d) * (w / 2), ny = ((b[0] - a[0]) / d) * (w / 2), c = (q: P2, k: number) => p(q[0] + nx * k, q[1] + ny * k, 0.0192), v = [c(a, -1), c(b, -1), c(b, 1), c(a, 1)]; to.push(mesh([...v[0], ...v[1], ...v[2], ...v[0], ...v[2], ...v[3]])); };
  const arc = (to: G, x: number, y: number, r: number, a0: number, a1: number) => { const n = 20, q = (t: number): P2 => [x + Math.cos(t) * r, y + Math.sin(t) * r]; for (let i = 0; i < n; i++) seg(to, q(a0 + ((a1 - a0) * i) / n), q(a0 + ((a1 - a0) * (i + 1)) / n)); };
  // the one screen across the middle, the narrow ones beside it, keys under it
  const Y = 0.655;
  black.push(slab(p, -0.262, 0.262, Y - 0.122, Y + 0.122, 0, 0.016));
  screen.push(flat(p, -0.25, 0.25, Y - 0.105, Y + 0.11, 0.0172));
  for (const s of [-1, 1]) { black.push(slab(p, s * 0.323 - 0.05, s * 0.323 + 0.05, Y - 0.115, Y + 0.095, 0, 0.014)); screen.push(flat(p, s * 0.323 - 0.041, s * 0.323 + 0.041, Y - 0.1, Y + 0.083, 0.0152)); }
  for (let k = 0; k < 14; k++) white.push(slab(p, -0.236 + k * 0.0363 - 0.009, -0.236 + k * 0.0363 + 0.009, Y - 0.1185, Y - 0.1105, 0.016, 0.0182));
  // what it shows: the map with the jet in it, the radar's fan
  arc(green, -0.13, Y, 0.085, 0, 2 * Math.PI); arc(blue, -0.13, Y, 0.045, 0, 2 * Math.PI); seg(green, [-0.136, Y - 0.008], [-0.13, Y + 0.012]); seg(green, [-0.124, Y - 0.008], [-0.13, Y + 0.012]); seg(blue, [-0.13, Y + 0.012], [-0.09, Y + 0.09]); seg(blue, [-0.09, Y + 0.09], [-0.03, Y + 0.06]);
  arc(green, 0.12, Y - 0.08, 0.15, 1.0, 2.14); arc(blue, 0.12, Y - 0.08, 0.09, 1.0, 2.14); seg(green, [0.12, Y - 0.08], [0.201, Y + 0.046]); seg(green, [0.12, Y - 0.08], [0.039, Y + 0.046]); for (const [u, v] of [[0.1, 0.02], [0.15, 0], [0.13, 0.05]]) seg(blue, [u - 0.006, Y + v], [u + 0.006, Y + v], 0.008);
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) seg(k % 2 ? blue : green, [s * 0.323 - 0.03, Y - 0.08 + k * 0.034], [s * 0.323 - 0.03 + 0.014 + 0.012 * ((k * 3) % 4), Y - 0.08 + k * 0.034], 0.006);
  // the key panel between the coaming and the screen; switches under the screens
  black.push(slab(p, -0.115, 0.115, 0.79, 0.888, 0, 0.014));
  screen.push(flat(p, -0.045, 0.045, 0.835, 0.878, 0.0146)); green.push(flat(p, -0.035, 0.02, 0.86, 0.866, 0.0152), flat(p, -0.035, 0.03, 0.845, 0.85, 0.0152));
  for (const s of [-1, 1]) for (let r = 0; r < 5; r++) for (let k = 0; k < 2; k++) white.push(slab(p, s * (0.066 + k * 0.024) - 0.0085, s * (0.066 + k * 0.024) + 0.0085, 0.797 + r * 0.0175, 0.809 + r * 0.0175, 0.014, 0.0165));
  for (let k = 0; k < 13; k++) { const x = -0.36 + k * 0.06; if (Math.abs(x) < 0.09) continue; (k % 5 === 2 ? red : k % 3 ? metal : white).push(knob(p, x, 0.497, 0.0065, k % 3 ? 0.014 : 0.006)); }
  yellow.push(slab(p, -0.4, -0.375, 0.6, 0.605, 0, 0.004)); metal.push(cyl(p(-0.396, 0.63, 0.004), p(-0.396, 0.63, 0.05), 0.005, 8)); red.push(cyl(p(-0.396, 0.63, 0.05), p(-0.396, 0.63, 0.066), 0.014, 16));

  // --- the head-up display: a low box in the coaming with its lens; the plate, round at its corners, in two short arms
  black.push(prism([[-7.76, 0.78], [-7.68, 0.85], [-7.58, 0.905], [-7.36, 0.948], [-7.335, 0.936], [-7.36, 0.85]], -0.13, 0.13, 0.005));
  screen.push(box(0, 0.9355, -7.45, 0.19, 0.006, 0.12, 0.002, 0.18));
  {
    const H = 0.138, a: P3 = [-H, 0.905, -7.305], b: P3 = [H, 0.905, -7.305], c: P3 = [H, 1.137, -7.13], d: P3 = [-H, 1.137, -7.13], pl = face(a, b, c, d), at = (u: number, v: number, h = 0) => pl((u + H) / (2 * H), v / 0.29, h);
    // (outline: from the middle of the lower edge round; a fan of thin triangles, seen from both sides)
    const o: P2[] = [], R: readonly (readonly [number, number, number, number])[] = [[H, 0, 0.034, -90], [H, 0.29, 0.07, 0], [-H, 0.29, 0.07, 90], [-H, 0, 0.034, 180]];
    for (const [x, y, r, t] of R) for (let i = 0; i <= 8; i++) { const w = ((t + (i / 8) * 90) * Math.PI) / 180; o.push([x - Math.sign(x) * r + Math.cos(w) * r, (y ? y - r : r) + Math.sin(w) * r]); }
    const tri: number[] = [], rim: P3[][] = [[], []];
    o.forEach((q, i) => { const n = o[(i + 1) % o.length]; tri.push(...at(0, 0.14), ...at(...q), ...at(...n)); });
    [...o, o[0]].forEach((q) => { rim[0].push(at(q[0], q[1], -0.0015)); rim[1].push(at(q[0], q[1], 0.0015)); });
    plate.push(mesh(tri));
    metal.push(sheet(rim));
    for (const s of [-1, 1]) black.push(bar([s * (H + 0.004), 0.885, -7.33], [s * (H + 0.002), 0.965, -7.25], 0.018, 0.006));
  }
}

/** the walls, consoles, floor and pedals: dark grey */
function sides(l: Lists): void {
  const { tub, black, metal, white, frame, hood } = l, top = (z: number) => 0.49 - Math.max(0, z + 6.75) * 0.08;
  for (const s of [-1, 1]) {
    const Z = [-7.27, -7.1, -6.9, -6.7, -6.5, -6.3, WALL], x0 = 0.275, x1 = 0.48;
    tub.push(flank(s, Z.map((z) => [[x0, FLOOR, z], [x0, top(z), z], [x1, top(z), z]] as P3[])));
    tub.push(flank(s, [[[0.33, 0.59, -7.34], [0.46, 0.59, -7.27]], [[x0, top(-7.27), -7.27], [x1, top(-7.27), -7.19]]] as P3[][]), flank(s, [[[0.33, FLOOR, -7.37], [0.33, 0.59, -7.34]], [[x0, FLOOR, -7.27], [x0, top(-7.27), -7.27]]] as P3[][]));
    tub.push(flank(s, [[[0.41, 0.52, -7.32], [0.395, 0.72, -7.36]], [[0.47, 0.52, -7.24], [0.46, 0.67, -7.24]]] as P3[][]));
    const f = s > 0 ? face([x0, top(-6.4), -6.4], [x1, top(-6.4), -6.4], [x1, top(-7.23), -7.23], [x0, top(-7.23), -7.23]) : face([-x1, top(-6.4), -6.4], [-x0, top(-6.4), -6.4], [-x0, top(-7.23), -7.23], [-x1, top(-7.23), -7.23]);
    for (const [v, h] of [[0.02, 0.15], [0.19, 0.2], [0.41, 0.17], [0.6, 0.22], [0.84, 0.14]]) black.push(slab(f, 0.08, 0.92, v, v + h, 0, 0.004));
    for (let r = 0; r < 10; r++) for (let k = 0; k < 3; k++) { if ((r * 5 + k * 3 + (s > 0 ? 1 : 0)) % 4 === 0) continue; const u = 0.22 + k * 0.28, w = 0.05 + r * 0.095; if ((r + k) % 3) metal.push(cyl(f(u, w, 0.004), f(u, w + 0.01, 0.026), 0.0045, 8, 0.0035)); else white.push(knob(f, u, w, 0.0085, 0.009)); }
    if (s < 0) { // the two throttles on their quadrant
      black.push(box(-0.35, top(-6.95) + 0.014, -6.92, 0.08, 0.028, 0.24, 0.008));
      for (const e of [0, 1]) black.push(bar([-0.332 - e * 0.036, 0.5, -6.9], [-0.332 - e * 0.036, 0.585, -6.915], 0.026, 0.014), box(-0.332 - e * 0.036, 0.612, -6.93, 0.032, 0.056, 0.085, 0.013, 0.2));
    }
    // the wall up to the sill, a pipe along it, the sill
    const Q = [-7.37, -7.2, -7.0, -6.8, -6.6, -6.4, -6.2, WALL], y = (z: number) => foot(z).y - 0.006;
    frame.push(flank(s, Q.map((z) => [[sill(z), y(z) - 0.05, z], [sill(z), y(z), z], [foot(z).w - 0.004, y(z) + 0.002, z]] as P3[])));
    tub.push(flank(s, Q.map((z) => [[x1 - 0.004, top(z) - 0.02, z], [sill(z) + 0.004, y(z) - 0.05, z]] as P3[])));
    metal.push(pipe([[s * 0.462, y(-7.15) - 0.1, -7.15], [s * 0.468, y(-6.95) - 0.12, -6.95], [s * 0.465, y(-6.7) - 0.14, -6.7], [s * 0.45, y(-6.45) - 0.15, -6.45]], 0.0085, 18));
    metal.push(bar([s * 0.468, y(-7.05) - 0.07, -7.05], [s * 0.462, y(-6.5) - 0.09, -6.5], 0.016, 0.01));
    for (const z of [-7.05, -6.7, -6.35]) metal.push(box(s * (sill(z) + 0.024), y(z) + 0.005, z, 0.024, 0.01, 0.06, 0.002));
    // the pedals
    metal.push(box(s * 0.15, 0.19, -7.75, 0.11, 0.15, 0.02, 0.004, -0.35), bar([s * 0.15, 0.13, -7.73], [s * 0.15, 0.06, -7.53], 0.032, 0.013));
  }
  // the floor, the wall ahead of the pedals, the pedestal, the wall behind the seat
  tub.push(shell([[-7.97, FLOOR + 0.04], [-7.77, FLOOR], [WALL, FLOOR]].map(([z, y]) => [[0, y, z], [0.478, y, z]] as P3[])));
  black.push(shell([[[0, 0.58, -7.39], [0.41, 0.58, -7.39]], [[0, 0.46, -7.87], [0.4, 0.46, -7.87]], [[0, 0.07, -7.97], [0.4, 0.07, -7.97]]] as P3[][]));
  for (const s of [-1, 1]) black.push(flank(s, [[[0.41, FLOOR, -7.97], [0.41, 0.48, -7.97]], [[0.41, FLOOR, -7.32], [0.41, 0.58, -7.32]]] as P3[][]));
  black.push(prism([[-7.2, FLOOR], [-7.2, 0.3], [-7.14, 0.34], [-7.04, 0.33], [-7.0, 0.28], [-7.0, FLOOR]], -0.07, 0.07, 0.006));
  hood.push(shell([[[0, FLOOR, WALL], [0.47, FLOOR, WALL]], [[0, 0.6, WALL], [0.47, 0.6, WALL]], [[0, SHELF, WALL], [glassAt(SHELF, WALL) - 0.01, SHELF, WALL]]] as P3[][]));
}

/** the shelf behind the seat, and the wall that closes it where the glass ends: nothing of the body's inside shows */
function back(l: Lists): void {
  const { black, metal, hood, frame, olive } = l;
  const Z = [WALL - 0.002, -6.03, -5.96, -5.88, -5.8, BACK], floor = (z: number) => SHELF + 0.27 * Math.max(0, (z + 6.03) / 0.31) ** 0.9, out = (y: number, z: number) => Math.max(0.004, glassAt(y, z) - 0.006);
  hood.push(shell(Z.map((z) => { const y = Math.max(floor(z), glassY(glassX(z), z) - 0.03), w = out(y + 0.02, z); return [[0, y, z], [w, y, z]] as P3[]; })));
  { const y = floor(BACK), t = glassY(0, BACK) - 0.004; hood.push(shell([0, 0.35, 0.7, 1].map((k) => { const q = y - 0.01 + (t - y + 0.01) * k; return [[0, q, BACK], [out(q, BACK), q, BACK]] as P3[]; }))); }
  // the hood's jack in the middle, a bottle, a box, the hoops behind the headbox
  metal.push(cyl([0, 0.86, -6.03], [0, 1.18, -5.86], 0.018, 16), cyl([0, 0.86, -6.035], [0, 1.02, -5.95], 0.028, 18));
  black.push(cyl([0.17, 0.9, -6.07], [0.17, 0.94, -5.95], 0.042, 20), box(-0.18, 0.9, -6.0, 0.15, 0.1, 0.1, 0.01));
  olive.push(box(0.3, 0.88, -6.04, 0.08, 0.07, 0.06, 0.008));
  for (const s of [-1, 1]) frame.push(bar([s * 0.3, 0.84, -6.0], [s * 0.2, 1.16, -5.88], 0.03, 0.02));
}

/** the bow and the hood's frame from inside */
function frames(l: Lists): void {
  const { black, frame, metal, white } = l;
  // the bow stands in one slanting plane: at every height a place on the glass
  const hoop = (d: number, h: number, n = 26): P3[] => {
    const half: P3[] = [], y0 = foot(-7.24).y;
    let zt = bowZ(1.25) + d;
    for (let k = 0; k < 6; k++) zt = bowZ(glassY(0, zt)) + d;
    const yt = glassY(0, zt);
    for (let i = 0; i <= n; i++) {
      const y = y0 + (yt - y0) * Math.sin((i / n) * (Math.PI / 2)), z = i === n ? zt : bowZ(y) + d, x = i === n ? 0 : glassAt(y, z);
      const m = Math.hypot(x * 0.8, 0.35) || 1;
      half.push([Math.max(0, x + (h * x * 0.8) / m), y + (h * 0.35 * (i / n)) / m, z]);
    }
    return [...half, ...half.slice(0, -1).reverse().map(([x, y, z]): P3 => [-x, y, z])];
  };
  const g = sheet([hoop(-BOW - 0.004, -0.004), hoop(-BOW + 0.008, -0.028), hoop(BOW - 0.008, -0.028), hoop(BOW + 0.004, -0.004)]);
  frame.push(g, sheet([hoop(BOW, -0.002), hoop(-BOW, -0.002)]));
  for (const s of [1, -1]) {
    // along the hood's foot, inside the glass, with its hooks; up the slanting edge behind
    const Z = [-7.2, -7.0, -6.8, -6.6, -6.4, -6.2, -6.06];
    frame.push(flank(s, Z.map((z) => { const f = foot(z), y = f.y + 0.04; return [[f.w - 0.034, f.y + 0.002, z], [glassAt(y, z) - 0.028, y, z], [glassAt(y, z) - 0.004, y + 0.004, z]] as P3[]; })));
    const R = [-6.04, -5.98, -5.92, -5.86, -5.8, -5.74, -5.68, -5.64];
    frame.push(flank(s, R.map((z) => { const w = glassX(z), y = glassY(w, z), i = Math.max(0, w - 0.04); return [[Math.max(0, w - 0.03), y - 0.034, z - 0.01], [i, glassY(i, z) - 0.03, z - 0.035], [i, glassY(i, z) - 0.004, z - 0.04]] as P3[]; })));
    for (const z of [-6.95, -6.65, -6.35]) { const f = foot(z); metal.push(box(s * (f.w - 0.036), f.y + 0.022, z, 0.012, 0.02, 0.05, 0.003)); }
    // a mirror and a handle either side
    const z = bowZ(1.15) + 0.03, y = 1.12;
    black.push(box(s * (glassAt(y, z) - 0.07), y - 0.02, z + 0.01, 0.09, 0.045, 0.014, 0.006, 0.1));
    white.push(cyl([s * (sill(-7.1) + 0.004), foot(-7.1).y + 0.05, -7.12], [s * (sill(-7.1) + 0.004), foot(-7.1).y + 0.05, -7.0], 0.007, 10));
  }
}

export function buildCockpitJ20(v: AirframeVisual): void {
  const l = Object.fromEntries(NAMES.map((n) => [n, []])) as unknown as Lists;
  dash(l);
  sides(l);
  back(l);
  frames(l);
  {
    const q = { hood: [] as G, black: [] as G, metal: [] as G, cloth: [] as G, olive: [] as G, strap: [] as G, red: [] as G, white: [] as G, yellow: [] as G };
    seat(q);
    // (the Gripen's seat stands with the pilot's eyes at 0.78, -2.82; 3 cm lower here, its head box clear of the glass)
    for (const [k, gs] of Object.entries(q)) for (const g of gs) l[k as keyof Lists].push(g.translate(0, EYE.y - 0.81, EYE.z + 2.82));
  }
  const inside = (g: G, m: THREE.Material, name: string) => {
    if (!g.length) return;
    const o = v.addMesh(join(g), m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  const mat = (color: number, roughness: number, metalness = 0.05, two = false) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: two ? THREE.DoubleSide : THREE.FrontSide });
  inside(l.hood, mat(0x2b2f31, 0.88, 0.03, true), 'cockpit-hood');
  inside(l.black, mat(0x1d2022, 0.7, 0.08, true), 'cockpit-black');
  inside(l.frame, mat(0x2a3b36, 0.62, 0.08, true), 'cockpit-frame');
  inside(l.tub, mat(0x41474c, 0.72, 0.04, true), 'cockpit-tub');
  inside(l.white, mat(0xb9bfc1, 0.55, 0.05), 'cockpit-white');
  inside(l.metal, mat(0x6a7173, 0.45, 0.4, true), 'cockpit-metal');
  inside(l.cloth, mat(0x262825, 0.94, 0, true), 'seat-cloth');
  inside(l.olive, mat(0x474c3b, 0.94, 0, true), 'seat-cushions');
  inside(l.strap, mat(0x6f7256, 0.88, 0, true), 'seat-straps');
  inside(l.yellow, mat(0xc09a2a, 0.6), 'cockpit-yellow');
  inside(l.red, mat(0xb0261d, 0.55), 'cockpit-red');
  inside(l.screen, mat(0x07090b, 0.2, 0.1), 'cockpit-screens');
  inside(l.green, new THREE.MeshBasicMaterial({ color: 0x4f9a56 }), 'cockpit-lines');
  inside(l.blue, new THREE.MeshBasicMaterial({ color: 0x5a93b8 }), 'cockpit-lines');
  // (the plate mirrors green light; a yellower band along its foot)
  inside(l.plate.map((g) => colorize(g, (q, c) => c.setHex(0x6ecb73).lerp(new THREE.Color(0xd8df5c), Math.min(1, Math.max(0, (0.96 - q.y) / 0.02))))), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2 }), 'hud-glass');
}
