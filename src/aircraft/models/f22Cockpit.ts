// The F-22A's cockpit as seen from outside through the gold glass: the long black hood with chamfered shoulders, the wide head-up display's
// round-shouldered frame on it, one large and three smaller screens with white keys all round, the keypad on top of them, the black sills,
// throttles on the left, the stick on the right, the ACES II seat with its yellow handles, and the shelf of boxes and cables behind it.
// Where they are: "F-22A Raptor" by manilov.ap (Sketchfab, CC BY), good to about 3 cm; what they look like: "F-22 cockpit close-up" and
// "Lockheed Martin F-22A Raptor cockpit" (Wikimedia Commons). All of it is our own geometry. The pilot's own view hides these parts:
// cockpit.ts builds that one.
// GUESS: the head-up display and the hood's lip, to about 5 cm; what stands lower than the sills; the cables. Labels are left out.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join } from './kit';
import { bar } from './f15exCockpit';
import { box, cyl, pipe, sheet, shell, flank, prism, face, flat, slab, knob, along, Face } from './f35aCockpit';
import { partMaterials } from './parts';
import { glassX, glassY } from './f22Shape';

export const EYE = new THREE.Vector3(0, 0.95, -5.4);

type G = THREE.BufferGeometry[];
const NAMES = ['hood', 'black', 'dark', 'tub', 'metal', 'pale', 'cloth', 'strap', 'yellow', 'red', 'white', 'cable', 'screen', 'green', 'blue', 'cyan', 'glass'] as const;
type Lists = Record<(typeof NAMES)[number], G>;

const FLOOR = -0.08, WALL = -4.6, LIP = -5.9;
const foot = (z: number) => glassY(glassX(z), z);
const sill = (z: number) => Math.max(0, glassX(z) - 0.05);
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
/** the hood's ridge */
const ridge = along([[-6.86, 0.435], [-6.72, 0.535], [-6.5, 0.645], [-6.25, 0.718], [-6.1, 0.742], [LIP, 0.765]]);

/** the hood, the screens under it, the keypad and the head-up display on it */
function dash(l: Lists): void {
  const { hood, black, dark, metal, white, screen, green, blue, cyan, red, glass } = l;
  // --- the hood: flat on top, a facet down each shoulder, steep sides to the sills --------------------------------------------------------
  const E: P2[] = [[0, 1], [0.1, 1], [0.215, 0.985], [0.315, 0.68], [0.362, 0.3], [0.375, 0]];
  const row = (z: number): P3[] => {
    const w = sill(z) + 0.02, y0 = foot(z) - 0.015, y1 = Math.max(y0 + 0.003, Math.min(ridge(z), glassY(0, z) - 0.03));
    return E.map(([x, k]): P3 => { const a = Math.min(x, w * (x / 0.375)); return [a, Math.min(y0 + (y1 - y0) * k, glassY(a, z) - 0.018), z]; });
  };
  const rows = [-6.85, -6.8, -6.72, -6.62, -6.5, -6.4, -6.25, -6.1, -5.99].map(row), edge = row(LIP);
  hood.push(shell([...rows, edge]));
  const inner = edge.map(([x, y, z]): P3 => [Math.max(0, x - (x > 0.2 ? 0.013 : 0)), y - 0.013, z]);
  black.push(shell([edge, inner]), shell([inner, inner.map(([x, y, z]): P3 => [x * 0.985, y - 0.01, z - 0.12])]));
  // (a dark floor from under its sides out to the glass's foot)
  const fz = [-6.9, -6.87, -6.82, -6.74, -6.66, -6.5, -6.3, -6.1, -5.95, -5.85];
  for (const s of [1, -1]) dark.push(flank(s, fz.map((z): P3[] => [[Math.max(0, sill(z) - 0.03), foot(z) - 0.014, z], [Math.max(0.002, glassX(z) - 0.002), foot(z) - 0.004, z]])));
  // a cover plate ahead of the display, screws along the hood's edges
  metal.push(box(0, ridge(-6.33) + 0.002, -6.33, 0.17, 0.006, 0.17, 0.002, -0.24));
  for (const s of [1, -1]) for (const z of [-6.02, -6.16, -6.3, -6.44]) metal.push(cyl([s * 0.19, ridge(z) - 0.004, z], [s * 0.19, ridge(z) + 0.003, z], 0.006, 8));

  // --- the panel, leaning back: the large screen in the middle, a smaller one either side, a fourth between the knees ---------------------------
  const P = face([-0.35, 0.29, -5.935], [0.35, 0.29, -5.935], [0.35, 0.745, -6.03], [-0.35, 0.745, -6.03]), at: Face = (x, y, h = 0) => P((x + 0.35) / 0.7, (y - 0.29) / 0.455, h);
  dark.push(sheet([[-0.2, 0.735], [-0.335, 0.6], [-0.345, 0.29]].map(([x, y]): P3[] => [at(x, y), at(-x, y)])));
  const show = (f: Face, x0: number, x1: number, y0: number, y1: number, keys: number) => {
    const m = 0.021, W = x1 - x0, H = y1 - y0;
    black.push(slab(f, x0, x1, y0, y1, 0, 0.022));
    screen.push(flat(f, x0 + m, x1 - m, y0 + m, y1 - m, 0.0224));
    for (let i = 0; i < keys; i++) {
      const u = 0.17 + (0.66 * i) / (keys - 1), k = 0.0052;
      for (const e of [m * 0.48, -m * 0.48]) {
        const y = e > 0 ? y0 + e : y1 + e, x = e > 0 ? x0 + e : x1 + e;
        white.push(slab(f, x0 + W * u - k, x0 + W * u + k, y - k, y + k, 0.022, 0.0255), slab(f, x - k, x + k, y0 + H * u - k, y0 + H * u + k, 0.022, 0.0255));
      }
    }
    for (const [x, y] of [[x0 + 0.009, y1 - 0.009], [x1 - 0.009, y1 - 0.009]]) metal.push(knob(f, x, y, 0.006, 0.032));
  };
  /** a thin line on a screen */
  const seg = (f: Face, t: G, a: P2, b: P2, w = 0.0014) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / d) * (w / 2), ny = ((b[0] - a[0]) / d) * (w / 2), h = 0.0232; t.push(sheet([[f(a[0] + nx, a[1] + ny, h), f(b[0] + nx, b[1] + ny, h)], [f(a[0] - nx, a[1] - ny, h), f(b[0] - nx, b[1] - ny, h)]])); };
  const arc = (f: Face, t: G, x: number, y: number, r: number, a0 = 0, a1 = 2 * Math.PI, n = 28) => { const p = (i: number): P2 => { const w = a0 + ((a1 - a0) * i) / n; return [x + Math.cos(w) * r, y + Math.sin(w) * r]; }; for (let i = 0; i < n; i++) seg(f, t, p(i), p(i + 1)); };
  const text = (f: Face, t: G, x: number, y: number, n: number, w: number) => { for (let i = 0; i < n; i++) t.push(flat(f, x, x + w * (0.55 + 0.45 * Math.abs(Math.sin(i * 2.3 + x * 90))), y - i * 0.0075, y - i * 0.0075 + 0.0032, 0.0232)); };
  show(at, -0.112, 0.112, 0.386, 0.61, 6);
  for (const s of [1, -1]) show(at, s * 0.216 - 0.089, s * 0.216 + 0.089, 0.402, 0.58, 5);
  // (what they show: the picture ahead in the middle, attack on the left, defence on the right)
  arc(at, blue, 0, 0.44, 0.045); arc(at, blue, 0, 0.44, 0.095, 0.35, Math.PI - 0.35);
  seg(at, white, [0, 0.44], [-0.045, 0.548]); seg(at, white, [0, 0.44], [0.045, 0.548]); arc(at, white, 0, 0.44, 0.117, 1.18, 1.96, 8);
  arc(at, green, -0.216, 0.492, 0.044); arc(at, blue, -0.216, 0.478, 0.058, 0.1, 3.04, 18);
  arc(at, blue, 0.216, 0.49, 0.036); arc(at, blue, 0.216, 0.49, 0.057);
  for (const [x, y] of [[-0.02, 0.505], [0.012, 0.512], [0.055, 0.47], [-0.228, 0.512], [-0.205, 0.51], [0.208, 0.52], [0.228, 0.506]]) { seg(at, cyan, [x, y], [x, y + 0.011]); seg(at, cyan, [x - 0.003, y], [x + 0.003, y], 0.004); }
  text(at, green, -0.085, 0.57, 2, 0.03); text(at, green, -0.17, 0.548, 3, 0.018); text(at, green, 0.262, 0.44, 3, 0.018); red.push(flat(at, -0.153, -0.15, 0.455, 0.475, 0.0232));
  // the keypad with its small green displays, standing out under the hood's lip; the two warning lights beside it
  const K = face([-0.095, 0.625, -5.965], [0.095, 0.625, -5.965], [0.1, 0.742, -5.905], [-0.1, 0.742, -5.905]), k2: Face = (x, y, h = 0) => K((x + 0.1) / 0.2, y / 0.13, h);
  black.push(slab(k2, -0.1, 0.1, 0, 0.13, -0.05, 0.008));
  for (let i = 0; i < 9; i++) white.push(slab(k2, -0.092 + i * 0.021, -0.077 + i * 0.021, 0.108, 0.122, 0.008, 0.012));
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) white.push(slab(k2, -0.085 + i * 0.018, -0.073 + i * 0.018, 0.014 + j * 0.018, 0.026 + j * 0.018, 0.008, 0.012));
  for (let j = 0; j < 5; j++) green.push(flat(k2, 0.0, 0.055, 0.016 + j * 0.017, 0.026 + j * 0.017, 0.0085));
  for (const s of [1, -1]) {
    dark.push(slab(at, s * 0.2 - 0.045, s * 0.2 + 0.045, 0.6, 0.66, 0, 0.03));
    screen.push(flat(at, s * 0.2 - 0.034, s * 0.2 + 0.034, 0.61, 0.65, 0.0304));
    text(at, green, s * 0.2 - 0.028, 0.638, 3, 0.04);
    metal.push(box(s * 0.165, 0.712, -5.925, 0.075, 0.034, 0.03, 0.004));
    for (const d of [-0.016, 0.016]) red.push(box(s * 0.165 + d, 0.712, -5.9085, 0.026, 0.022, 0.004, 0.002));
  }
  // the pedestal
  const Q = face([-0.105, 0.12, -5.77], [0.105, 0.12, -5.77], [0.105, 0.38, -5.92], [-0.105, 0.38, -5.92]), q: Face = (x, y, h = 0) => Q((x + 0.105) / 0.21, y / 0.3, h);
  black.push(prism([[-6.05, FLOOR], [-5.7, FLOOR], [-5.77, 0.12], [-5.92, 0.38], [-6.05, 0.38]], -0.105, 0.105));
  show(q, -0.092, 0.092, 0.09, 0.278, 5);
  arc(q, green, -0.03, 0.215, 0.014, -0.6, 3.6, 12); arc(q, green, 0.02, 0.215, 0.014, -0.6, 3.6, 12); text(q, green, -0.055, 0.17, 3, 0.05); seg(q, red, [0.025, 0.12], [0.045, 0.14]); seg(q, red, [0.025, 0.14], [0.045, 0.12]);
  for (let i = 0; i < 4; i++) metal.push(knob(q, -0.06 + i * 0.04, 0.045, 0.011, 0.02));

  // --- the head-up display: a broad frame with round shoulders, two deep cheeks that run forward into the hood, one bent clear plate ----------------
  {
    const zf = (y: number) => -6.13 + (y - 0.735) * 0.42, top = 0.965, half = 0.142, r = 0.062;
    const arch = (h: number, t: number): P3[] => [...range(5, (i): P3 => { const y = 0.735 + ((t - r - 0.735) * i) / 4; return [-h, y, zf(y)]; }), ...range(7, (i): P3 => { const a = Math.PI - (i / 6) * (Math.PI / 2), y = t - r + Math.sin(a) * r; return [-h + r + Math.cos(a) * r, y, zf(y)]; }), ...range(7, (i): P3 => { const a = Math.PI / 2 - (i / 6) * (Math.PI / 2), y = t - r + Math.sin(a) * r; return [h - r + Math.cos(a) * r, y, zf(y)]; }), ...range(5, (i): P3 => { const y = t - r - ((t - r - 0.735) * i) / 4; return [h, y, zf(y)]; })];
    const o = arch(half, top), i2 = arch(half - 0.016, top - 0.016), sh = (p: P3[], d: number) => p.map(([x, y, z]): P3 => [x, y, z + d]);
    black.push(sheet([o, sh(o, 0.045)]), sheet([sh(i2, 0.045), i2]), sheet([sh(o, 0.045), sh(i2, 0.045)]), sheet([i2, o]));
    // (bent like a barrel, leaning back towards the pilot)
    glass.push(sheet(range(9, (j): P3[] => { const y = 0.742 + ((top - 0.017 - 0.742) * j) / 8, w = half - 0.016 - (y > top - 0.016 - r ? r - Math.sqrt(Math.max(0, r * r - (y - (top - 0.016 - r)) ** 2)) : 0); return range(13, (i): P3 => { const x = -w + (2 * w * i) / 12; return [x, y, zf(y) + 0.012 - 0.03 * (1 - (x / half) ** 2)]; }); })));
    for (const s of [1, -1]) black.push(prism([[-6.17, 0.725], [zf(0.88) + 0.02, 0.88], [zf(0.88) + 0.045, 0.88], [zf(0.8) + 0.07, 0.8], [-5.98, 0.745], [-5.95, 0.735]], s * half - 0.007, s * half + 0.007));
    black.push(box(0, 0.752, -6.07, 0.2, 0.03, 0.12, 0.006, -0.06));
    screen.push(box(0, 0.768, -6.075, 0.15, 0.003, 0.07, 0.001, -0.06));
  }
}

/** the sills, the walls and floor, the consoles with throttles and stick */
function tub(l: Lists): void {
  const { black, dark, tub: t, metal, white, pale, yellow, red } = l;
  const zs = [-6.3, -6.1, -5.98, -5.9, -5.7, -5.5, -5.3, -5.1, -4.9, -4.75, WALL];
  for (const s of [1, -1]) {
    // the sill from the glass's foot inwards, its rolled inner edge, the wall down to the console
    dark.push(flank(s, zs.map((z): P3[] => [[sill(z) + 0.004, foot(z) - 0.014, z], [glassX(z) - 0.002, foot(z) - 0.003, z]])));
    dark.push(flank(-s, zs.map((z): P3[] => [[-(sill(z) + 0.004), foot(z) - 0.014, z], [-(sill(z) - 0.004), foot(z) - 0.026, z], [-(sill(z) - 0.002), foot(z) - 0.085, z], [-(sill(z) + 0.03), foot(z) - 0.1, z]])));
    t.push(flank(-s, zs.map((z): P3[] => [[-(sill(z) + 0.02), foot(z) - 0.095, z], [-0.4, 0.2, z]])));
    black.push(flank(s, zs.map((z): P3[] => [[0.262, 0.235, z], [0.41, 0.25, z]])), flank(-s, zs.map((z): P3[] => [[-0.262, 0.235, z], [-0.25, FLOOR, z]])));
    // (its panels, each with switches)
    for (let i = 0; i < 5; i++) {
      const z = -5.8 + i * 0.2;
      dark.push(box(s * 0.335, 0.246, z, 0.125, 0.012, 0.185, 0.003, 0));
      for (let j = 0; j < 9; j++) (j % 4 === 2 ? white : metal).push(cyl([s * (0.295 + (j % 3) * 0.038), 0.25, z - 0.06 + Math.floor(j / 3) * 0.055], [s * (0.295 + (j % 3) * 0.038), 0.268, z - 0.056 + Math.floor(j / 3) * 0.055], 0.0055, 8));
    }
    // the canopy's and the seat's latches along the sill
    for (const z of [-5.62, -5.1]) metal.push(box(s * (sill(z) - 0.008), foot(z) - 0.05, z, 0.014, 0.034, 0.07, 0.004));
  }
  white.push(box(sill(-5.36) - 0.006, foot(-5.36) - 0.055, -5.36, 0.004, 0.026, 0.06, 0.001));
  t.push(shell([-6.3, -5.5, -5, WALL].map((z): P3[] => [[0, FLOOR, z], [0.26, FLOOR, z]])));
  t.push(sheet([[[-0.33, foot(-6.28) - 0.05, -6.28], [0.33, foot(-6.28) - 0.05, -6.28]], [[-0.33, FLOOR, -6.28], [0.33, FLOOR, -6.28]]]));
  // the throttles on the left, the stick on its rest on the right
  black.push(box(-0.32, 0.27, -5.62, 0.07, 0.03, 0.2, 0.008));
  for (const d of [-0.02, 0.022]) black.push(box(-0.32 + d, 0.33, -5.63, 0.036, 0.05, 0.075, 0.012, 0.25), box(-0.32 + d, 0.295, -5.615, 0.012, 0.05, 0.03, 0.003));
  black.push(box(0.33, 0.265, -5.36, 0.1, 0.04, 0.26, 0.012), cyl([0.33, 0.26, -5.6], [0.33, 0.31, -5.6], 0.03, 16, 0.024), box(0.33, 0.365, -5.6, 0.034, 0.12, 0.046, 0.014, -0.18), box(0.33, 0.425, -5.612, 0.044, 0.036, 0.056, 0.01, -0.18));
  red.push(cyl([0.33, 0.436, -5.59], [0.33, 0.45, -5.592], 0.006, 10));
  // the ejection handles: a yellow loop at each side of the seat
  for (const s of [1, -1]) {
    const p = range(13, (i): P3 => { const a = -0.25 * Math.PI + (i / 12) * 1.5 * Math.PI; return [s * 0.222, 0.305 + Math.sin(a) * 0.058, -5.53 - Math.cos(a) * 0.036]; });
    yellow.push(pipe(p, 0.012, 30, 8));
    pale.push(box(s * 0.222, 0.245, -5.5, 0.02, 0.05, 0.1, 0.004));
  }
}

/** the ACES II seat: rails, headbox with its two pads, the pitot arms at its sides, cushions and straps */
function seat(l: Lists): void {
  const { black, dark, metal, cloth, strap, pale, white, red } = l;
  const LEAN = 0.24, up: P2 = [Math.sin(LEAN), Math.cos(LEAN)];
  // (across, up along the back from the headbox's middle, aft of its front face)
  const p = (x: number, u: number, d: number): P3 => [x, 0.815 + u * up[1] - d * up[0], -5.185 + u * up[0] + d * up[1]];
  const at = (x: number, u: number, d: number, w: number, h: number, e: number, r = 0.008, tilt = LEAN) => box(...p(x, u, d), w, h, e, r, tilt);
  // the back's shell and the pan
  dark.push(at(0, -0.42, 0.07, 0.4, 0.56, 0.08, 0.016), box(0, 0.17, -5.42, 0.4, 0.12, 0.42, 0.02));
  for (const s of [1, -1]) dark.push(at(s * 0.2, -0.45, 0.02, 0.02, 0.5, 0.16, 0.006), box(s * 0.205, 0.2, -5.42, 0.022, 0.16, 0.42, 0.008));
  cloth.push(at(0, -0.4, 0.018, 0.3, 0.46, 0.045, 0.02), box(0, 0.25, -5.42, 0.33, 0.06, 0.38, 0.024));
  // the headbox: a wedge that is lower behind, two pads and the slot between them in front, a cap on top
  black.push(at(0, 0, 0.115, 0.236, 0.27, 0.19, 0.012), at(0, 0.128, 0.13, 0.2, 0.03, 0.15, 0.01, LEAN + 0.2));
  for (const s of [1, -1]) {
    cloth.push(at(s * 0.058, -0.005, 0.012, 0.094, 0.235, 0.04, 0.016));
    dark.push(at(s * 0.128, 0.01, 0.06, 0.02, 0.27, 0.13, 0.006), at(s * 0.128, -0.02, -0.005, 0.016, 0.2, 0.05, 0.006));
    // the pitot arms, folded back along the box; the breakers standing over it
    metal.push(at(s * 0.146, 0.05, 0.11, 0.014, 0.04, 0.17, 0.004), cyl(p(s * 0.146, 0.07, 0.03), p(s * 0.15, 0.115, 0.0), 0.007, 10, 0.004));
    dark.push(at(s * 0.095, 0.155, 0.05, 0.016, 0.06, 0.03, 0.003));
    // the rails, and the rocket's tubes between them
    metal.push(at(s * 0.105, -0.12, 0.265, 0.034, 0.76, 0.05, 0.005), at(s * 0.105, 0.2, 0.27, 0.05, 0.05, 0.075, 0.006));
    dark.push(cyl(p(s * 0.055, -0.45, 0.235), p(s * 0.055, 0.1, 0.235), 0.026, 14));
    // the shoulder straps from the box's foot to the shoulders, the lap belt's ends
    strap.push(bar(p(s * 0.075, -0.1, 0.0), p(s * 0.095, -0.24, -0.075), 0.044, 0.006), bar(p(s * 0.095, -0.24, -0.075), p(s * 0.085, -0.46, -0.13), 0.044, 0.006));
    pale.push(at(s * 0.1395, -0.05, 0.08, 0.003, 0.05, 0.07, 0));
  }
  dark.push(at(0, 0.02, 0.012, 0.018, 0.2, 0.026, 0.004), at(0, 0.16, 0.06, 0.2, 0.014, 0.02, 0.003));
  black.push(at(0, -0.19, 0.12, 0.27, 0.11, 0.17, 0.02));
  white.push(at(0, 0.06, 0.2112, 0.07, 0.04, 0.003, 0)); red.push(at(0, 0.0, 0.2112, 0.05, 0.02, 0.003, 0));
}

/** the wall behind the seat and the shelf out to the canopy's rear frame, with its boxes and cables */
function shelf(l: Lists): void {
  const { black, dark, tub: t, metal, white, cable, pale } = l;
  const w = (z: number) => Math.max(0.02, glassX(z) - 0.006), y = (z: number) => foot(z) - 0.02, zs = [WALL, -4.5, -4.35, -4.25, -4.175, -4.1, -4.03, -3.965];
  dark.push(shell(zs.map((z): P3[] => { const c = Math.max(0, w(z) - 0.09); return [[0, y(z) - 0.05, z], [c * 0.98, y(z) - 0.05, z], [c, y(z) - 0.03, z], [w(z), y(z) + 0.012, z]]; })));
  t.push(sheet([[[-w(WALL), y(WALL) - 0.05, WALL], [w(WALL), y(WALL) - 0.05, WALL]], [[-w(WALL), FLOOR - 0.01, WALL - 0.02], [w(WALL), FLOOR - 0.01, WALL - 0.02]]]));
  const g = y(-4.4) - 0.05;
  black.push(box(-0.2, g + 0.055, -4.44, 0.2, 0.1, 0.2, 0.01), box(0.17, g + 0.045, -4.46, 0.24, 0.08, 0.16, 0.01), box(0.05, g + 0.07, -4.24, 0.2, 0.09, 0.14, 0.012));
  metal.push(box(-0.2, g + 0.108, -4.44, 0.16, 0.006, 0.16, 0.002), cyl([-0.31, g + 0.05, -4.28], [-0.12, g + 0.06, -4.22], 0.032, 16), cyl([0.29, g + 0.03, -4.36], [0.29, g + 0.1, -4.35], 0.02, 14));
  // bundles of cable from box to box, pale ties round them, a white placard on the side
  const run = (p: P3[], r = 0.007) => cable.push(pipe(p, r, 26, 7));
  for (let i = 0; i < 4; i++) run([[-0.12 + i * 0.012, g + 0.09, -4.36], [-0.05 + i * 0.01, g + 0.135 + i * 0.006, -4.33 + i * 0.008], [0.04, g + 0.13 + i * 0.004, -4.36 - i * 0.012], [0.1 + i * 0.014, g + 0.085, -4.4]]);
  run([[-0.28, g + 0.06, -4.56], [-0.33, g + 0.075, -4.4], [-0.32, g + 0.07, -4.27]], 0.009); run([[0.27, g + 0.05, -4.55], [0.34, g + 0.07, -4.42], [0.31, g + 0.08, -4.28], [0.15, g + 0.1, -4.2]], 0.009);
  for (const x of [-0.03, 0.03]) pale.push(box(x, g + 0.137, -4.34, 0.008, 0.026, 0.05, 0.002));
  for (const s of [1, -1]) white.push(flat(s > 0 ? face([0.36, g + 0.047, -4.33], [0.36, g + 0.047, -4.25], [0.385, g + 0.09, -4.25], [0.385, g + 0.09, -4.33]) : face([-0.36, g + 0.047, -4.25], [-0.36, g + 0.047, -4.33], [-0.385, g + 0.09, -4.33], [-0.385, g + 0.09, -4.25]), 0, 1, 0, 1, 0.002));
}

export function buildCockpitF22(v: AirframeVisual): void {
  const l = Object.fromEntries(NAMES.map((n) => [n, []])) as unknown as Lists;
  dash(l);
  tub(l);
  seat(l);
  shelf(l);
  const inside = (g: G, m: THREE.Material, name: string) => {
    if (!g.length) return;
    const o = v.addMesh(join(g), m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  const mat = (color: number, roughness: number, metalness = 0.05) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
  inside(l.hood, mat(0x25272a, 0.86), 'cockpit-hood');
  inside(l.black, mat(0x1b1d1f, 0.7, 0.08), 'cockpit-black');
  inside(l.dark, mat(0x2b2e31, 0.75, 0.08), 'cockpit-dark');
  inside(l.tub, mat(0x4c5156, 0.75, 0.06), 'cockpit-tub');
  inside(l.metal, mat(0x5c6166, 0.5, 0.35), 'cockpit-metal');
  inside(l.pale, mat(0x8d9498, 0.6, 0.15), 'cockpit-pale');
  inside(l.cloth, mat(0x2d302c, 0.94, 0), 'seat-cloth');
  inside(l.strap, mat(0x565a4a, 0.9, 0), 'seat-straps');
  inside(l.yellow, mat(0xd0a51f, 0.55), 'seat-handles');
  inside(l.red, mat(0xa5281f, 0.55), 'cockpit-red');
  inside(l.white, mat(0xc6c9c6, 0.6), 'cockpit-white');
  inside(l.cable, mat(0xa8a394, 0.7), 'cockpit-cables');
  inside(l.screen, mat(0x07090b, 0.2, 0.1), 'cockpit-screens');
  inside(l.green, new THREE.MeshBasicMaterial({ color: 0x3f9a55 }), 'cockpit-green');
  inside(l.blue, new THREE.MeshBasicMaterial({ color: 0x2b4a8c }), 'cockpit-blue');
  inside(l.cyan, new THREE.MeshBasicMaterial({ color: 0x46b8c4 }), 'cockpit-cyan');
  inside(l.glass, partMaterials().glass, 'hud-glass');
}
