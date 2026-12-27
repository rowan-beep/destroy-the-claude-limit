// The Typhoon's cockpit as seen from outside through the glass: the long grey coaming with its sloping shoulders, the head-up display's
// box standing out of the panel with the big round clear plate over it, three screens of the same size in pale frames (the middle one
// lower), the green-lit keys either side of the head-up display, the slanting panel at each end, the pale pedestal with the stick, the two
// consoles, the Mk16A seat with its guard rails and yellow straps, the two bottles behind it, the boxes on the long shelf under the glass,
// the hood's dark frame and its mirrors.
// Where they are and how big: measured on "Eurofighter Typhoon" by timonfreud (Sketchfab, CC BY) with its glass hidden, good to about 1 cm;
// its bow stands 11.5 cm further forward than on the jet our body was measured on, so its cockpit is moved back by that much. The boxes on
// the shelf and the mirrors: photographs. All of it is our own geometry. The pilot's own view hides these parts: cockpit.ts builds that one.
// GUESS: the small switches, the shelf's boxes and hoses, by eye to about 3 cm. The words on the panels are left out.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join } from './kit';
import { bar } from './f15exCockpit';
import { box, cyl, pipe, sheet, shell, flank, at, prism, face, flat, slab, knob, along, Face } from './f35aCockpit';
import { partMaterials } from './parts';
import { glassFoot, glassTop, glassX, frameRow, hoop, BOW, GLASS_Z } from './typhoonShape';

type G = THREE.BufferGeometry[];
const NAMES = ['hood', 'black', 'pale', 'tub', 'white', 'metal', 'cloth', 'strap', 'yellow', 'red', 'green', 'screen', 'lines', 'mirror', 'glass'] as const;
type Lists = Record<(typeof NAMES)[number], G>;

/** the wall behind the seat: where it stands at height y */
const WALL = (y: number) => -3.525 + (y - 0.18) * 0.135;
/** the sill's inner edge */
const sill = (z: number) => glassFoot(z).w - 0.052;

/** the coaming, its wings down to the glass, the panel with the three screens */
function dash(l: Lists): void {
  const { hood, black, pale, metal, white, green, screen, lines, glass, red } = l;
  // --- the coaming ------------------------------------------------------------------------------------------------------------------------
  const E: P2[] = [[0, 1.04], [0.12, 1.036], [0.2, 1.005], [0.33, 0.945], [0.385, 0.9], [0.4, 0.8]];
  const row = (z: number, end = false): P3[] => {
    const drop = (-4.565 - z) * 0.278, f = glassFoot(z);
    return E.map(([x, y], i): P3 => { const v = Math.max(f.y - 0.004, Math.min(y - drop, glassTop(z) - 0.03 - x * 0.12)); return [Math.min(x, Math.max(0, glassX(v, z) - 0.014)), v, z + (end ? [0, 0, 0.008, 0.02, 0.045, 0.11][i] : 0)]; });
  };
  // (a dark tray closes it at the windscreen's tip)
  black.push(shell([-5.722, -5.7, -5.66, -5.6, -5.5, -5.38].map((z) => { const f = glassFoot(z); return at(z, [[0, f.y - 0.012], [Math.max(0.004, f.w - 0.002), f.y - 0.004]]); })));
  const edge = row(-4.565, true), rows = [-5.62, -5.5, -5.35, -5.2, -5, -4.85, -4.7, -4.6].map((z) => row(z));
  hood.push(shell([...rows, edge]));
  const inner = edge.map(([x, y, z]): P3 => [Math.max(0, x - (x > 0.15 ? 0.012 : 0)), y - 0.012, z]);
  black.push(shell([edge, inner]), shell([inner, inner.map(([x, y, z]): P3 => [x * 0.99, y - 0.012, z - 0.05])]));
  // (from it out to the glass, and on to the bow)
  for (const s of [1, -1]) {
    const Z = [-5.5, -5.35, -5.2, -5, -4.85, -4.7, -4.565, -4.45, -4.36];
    hood.push(flank(s, Z.map((z) => { const f = glassFoot(z), q = z > -4.6 ? sill(z) : row(z)[5][0]; return [[q - 0.004, f.y - 0.005, z], [f.w - 0.004, f.y - 0.003, z]] as P3[]; })));
  }
  // --- the panel: the face under the coaming and the one behind the screens ---------------------------------------------------------------
  const low = face([-0.335, 0.64, -4.518], [0.335, 0.64, -4.518], [0.335, 0.925, -4.572], [-0.335, 0.925, -4.572]), up = face([-0.335, 0.925, -4.566], [0.335, 0.925, -4.566], [0.335, 1.045, -4.578], [-0.335, 1.045, -4.578]);
  const at1 = (f: Face, w: number, y0: number, y1: number): Face => (x, y, h = 0) => f((x + w) / (2 * w), (y - y0) / (y1 - y0), h);
  const lo = at1(low, 0.335, 0.64, 0.925), hi = at1(up, 0.335, 0.925, 1.045);
  // (the leg wells either side of the pedestal: the panel ends higher there)
  l.tub.push(flat(lo, -0.335, 0.335, 0.735, 0.925, 0), flat(lo, -0.1, 0.1, 0.61, 0.735, 0), flat(hi, -0.335, 0.335, 0.925, 1.035, 0));
  black.push(slab(lo, -0.335, 0.335, 0.917, 0.927, 0, 0.012));
  // --- the screens: 15.5 cm frames, the glass 12 cm square ---------------------------------------------------------------------------------
  const mhdd = (x: number, y: number, kind: number) => {
    pale.push(slab(lo, x - 0.0785, x + 0.0785, y - 0.078, y + 0.078, 0, 0.016));
    black.push(slab(lo, x - 0.0635, x + 0.0635, y - 0.0625, y + 0.0635, 0.016, 0.0168));
    screen.push(flat(lo, x - 0.0605, x + 0.0605, y - 0.0595, y + 0.0605, 0.0175));
    for (let k = 0; k < 6; k++) {
      const t = -0.05 + k * 0.02;
      for (const s of [-1, 1]) black.push(slab(lo, x + s * 0.071 - 0.0045, x + s * 0.071 + 0.0045, y + t - 0.006, y + t + 0.006, 0.016, 0.0185));
      black.push(slab(lo, x + t - 0.0065, x + t + 0.0065, y - 0.0745, y - 0.0665, 0.016, 0.0185));
    }
    for (const s of [-1, 1]) black.push(knob(((u, v, h = 0) => lo(x + s * 0.071 + u, y - 0.07 + v, h)) as Face, 0, 0, 0.0075, 0.03));
    // what they show: a map with the jet in its middle, the attack display, the engines
    const seg = (a: P2, b: P2, w = 0.0011) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / d) * (w / 2), ny = ((b[0] - a[0]) / d) * (w / 2), p = (q: P2, k: number) => lo(x + q[0] + nx * k, y + q[1] + ny * k, 0.0182), [A, B, C, D] = [p(a, -1), p(b, -1), p(b, 1), p(a, 1)]; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...A, ...B, ...C, ...A, ...C, ...D], 3)); g.computeVertexNormals(); lines.push(g); };
    const arc = (r: number, a0: number, a1: number, o: P2 = [0, 0]) => { const n = 18; for (let i = 0; i < n; i++) { const p = (t: number): P2 => [o[0] + Math.cos(t) * r, o[1] + Math.sin(t) * r]; seg(p(a0 + ((a1 - a0) * i) / n), p(a0 + ((a1 - a0) * (i + 1)) / n)); } };
    if (kind === 0) { arc(0.046, 0, 2 * Math.PI); arc(0.024, 0, 2 * Math.PI); seg([-0.004, -0.006], [0, 0.008]); seg([0.004, -0.006], [0, 0.008]); seg([0, 0.008], [0.02, 0.052]); }
    if (kind === 1) { arc(0.085, 1.05, 2.09, [0, -0.045]); seg([0, -0.045], [0.0425, 0.0287]); seg([0, -0.045], [-0.0425, 0.0287]); seg([-0.012, 0.02], [-0.004, 0.02], 0.004); seg([0.016, 0.006], [0.022, 0.006], 0.004); seg([-0.052, -0.052], [0.052, -0.052]); }
    if (kind === 2) for (const s of [-1, 1]) { arc(0.018, -0.6, 3.9, [s * 0.026, 0.028]); arc(0.014, -0.6, 3.9, [s * 0.026, -0.012]); seg([s * 0.026, 0.028], [s * 0.026 + 0.012, 0.038]); seg([s * 0.045, -0.05], [s * 0.012, -0.05], 0.003); }
  };
  mhdd(-0.231, 0.818, 0); mhdd(0, 0.738, 1); mhdd(0.231, 0.818, 2);
  // --- the keys either side of the head-up display: a block of green-lit ones on the left, the standby dial and small switches on the right ---
  for (let r = 0; r < 3; r++) for (let k = 0; k < 8 - r * 2; k++) { const x = -0.105 - k * 0.0235, y = 0.948 + r * 0.0245; black.push(slab(hi, x - 0.0095, x + 0.0095, y - 0.009, y + 0.009, 0, 0.004)); green.push(slab(hi, x - 0.006, x + 0.006, y - 0.0035, y + 0.0035, 0.004, 0.0046)); }
  black.push(slab(hi, 0.125, 0.197, 0.938, 1.006, 0, 0.012));
  screen.push(flat(hi, 0.133, 0.189, 0.945, 0.999, 0.0125));
  green.push(flat(hi, 0.14, 0.182, 0.971, 0.9725, 0.013));
  for (let k = 0; k < 4; k++) metal.push(knob(hi, 0.218 + k * 0.026, 0.944, 0.0055, 0.012));
  white.push(slab(hi, 0.222, 0.246, 0.962, 0.97, 0, 0.004)); red.push(slab(hi, 0.262, 0.274, 0.96, 0.972, 0, 0.004));
  // --- the slanting panel at each end -----------------------------------------------------------------------------------------------------
  for (const s of [-1, 1]) {
    const p = (x: number, y: number, z: number): P3 => [s * x, y, z], f = s > 0 ? face(p(0.335, 0.76, -4.535), p(0.398, 0.76, -4.45), p(0.392, 0.905, -4.485), p(0.335, 0.945, -4.565)) : face(p(0.398, 0.76, -4.45), p(0.335, 0.76, -4.535), p(0.335, 0.945, -4.565), p(0.392, 0.905, -4.485));
    l.tub.push(flat(f, 0, 1, 0, 1, 0));
    black.push(slab(f, 0.06, 0.94, 0.03, 0.9, 0, 0.004));
    if (s < 0) { for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) { metal.push(slab(f, 0.14 + k * 0.26, 0.34 + k * 0.26, 0.08 + r * 0.1, 0.15 + r * 0.1, 0.004, 0.007)); green.push(slab(f, 0.19 + k * 0.26, 0.29 + k * 0.26, 0.1 + r * 0.1, 0.13 + r * 0.1, 0.007, 0.0074)); } screen.push(flat(f, 0.18, 0.82, 0.62, 0.82, 0.0045)); }
    else { for (let k = 0; k < 3; k++) white.push(slab(f, 0.2 + k * 0.22, 0.31 + k * 0.22, 0.14, 0.5, 0.004, 0.007)); white.push(slab(f, 0.28, 0.6, 0.62, 0.8, 0.004, 0.0065)); }
  }
  // --- the head-up display: its box, the small display and knobs on it, the round plate on two struts ----------------------------------------
  black.push(prism([[-4.62, 1.02], [-4.565, 1.05], [-4.42, 1.094], [-4.414, 1.082], [-4.462, 0.905], [-4.56, 0.87]], -0.079, 0.079, 0.004));
  hood.push(prism([[-4.575, 1.052], [-4.422, 1.0985], [-4.408, 1.094], [-4.418, 1.078], [-4.56, 1.03]], -0.084, 0.084, 0.003));
  {
    const f = face([-0.079, 0.905, -4.461], [0.079, 0.905, -4.461], [0.079, 1.076, -4.4155], [-0.079, 1.076, -4.4155]);
    for (let k = 0; k < 7; k++) white.push(slab(f, 0.12 + k * 0.112, 0.2 + k * 0.112, 0.86, 0.925, 0, 0.004));
    metal.push(slab(f, 0.17, 0.83, 0.5, 0.8, 0, 0.005));
    screen.push(flat(f, 0.23, 0.77, 0.55, 0.76, 0.0056));
    green.push(flat(f, 0.3, 0.56, 0.645, 0.665, 0.0062));
    for (const s of [0.24, 0.76]) metal.push(knob(f, s, 0.32, 0.016, 0.012));
    for (let k = 0; k < 4; k++) white.push(slab(f, 0.4 + k * 0.055, 0.44 + k * 0.055, 0.28, 0.34, 0, 0.004));
    for (const s of [0.12, 0.88]) metal.push(knob(f, s, 0.12, 0.009, 0.014));
    const o: P2[] = [[-0.081, 1.03], [-0.118, 1.06], [-0.14, 1.11], [-0.142, 1.17], [-0.134, 1.22], [-0.112, 1.255], [-0.075, 1.276], [0, 1.285]], full = [...o, ...o.slice(0, -1).reverse().map(([x, y]): P2 => [-x, y])], tilt = (p: P2, h = 0): P3 => [p[0], p[1], -4.645 + (p[1] - 1.02) * 0.415 + h];
    const c: P3 = tilt([0, 1.16]), pos: number[] = [];
    for (let i = 0; i < full.length; i++) pos.push(...c, ...tilt(full[(i + 1) % full.length]), ...tilt(full[i]));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); glass.push(g);
    metal.push(pipe(full.map((p) => tilt(p)), 0.0032, 48, 6));
    for (const s of [-1, 1]) { black.push(cyl([s * 0.146, 1.2, -4.572], [s * 0.086, 1.088, -4.432], 0.0045, 8), bar([s * 0.143, 1.15, -4.592], [s * 0.143, 1.215, -4.564], 0.022, 0.008), cyl([s * 0.143, 1.15, -4.592], [s * 0.1, 1.0, -4.65], 0.0065, 8)); }
  }
}

/** the pedestal and stick, the consoles, the walls and floor */
function tub(l: Lists): void {
  const { hood, black, pale, metal, white, yellow, tub: grey, red } = l;
  // the pedestal: pale, narrow at its foot, the stick's gaiter in a round well
  pale.push(shell([[[0, 0.655, -4.515], [0.1, 0.655, -4.515]], [[0, 0.545, -4.42], [0.1, 0.545, -4.42]], [[0, 0.5, -4.3], [0.092, 0.5, -4.3]], [[0, 0.495, -4.275], [0.06, 0.495, -4.275]], [[0, 0.18, -4.26], [0.06, 0.18, -4.26]]] as P3[][]));
  for (const s of [-1, 1]) pale.push(flank(s, [[[0.1, 0.655, -4.515], [0.1, 0.18, -4.515]], [[0.1, 0.545, -4.42], [0.1, 0.18, -4.42]], [[0.092, 0.5, -4.3], [0.092, 0.18, -4.3]], [[0.06, 0.495, -4.275], [0.06, 0.18, -4.26]]] as P3[][]));
  { const f = face([-0.1, 0.545, -4.42], [0.1, 0.545, -4.42], [0.1, 0.655, -4.515], [-0.1, 0.655, -4.515]); for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) if (r < 2 || k < 3) (k === 2 ? metal : white).push(slab(f, 0.08 + k * 0.17, 0.2 + k * 0.17, 0.1 + r * 0.28, 0.27 + r * 0.28, 0, 0.005)); for (let k = 0; k < 4; k++) (k % 2 ? black : yellow).push(slab(f, 0.62 + k * 0.08, 0.7 + k * 0.08, 0.66, 0.92, 0, 0.004)); }
  black.push(cyl([0, 0.498, -4.325], [0, 0.53, -4.327], 0.045, 24, 0.03));
  // the consoles: the left one lower and dark, the right one pale with its rows of switches
  const top = (s: number, z: number) => (s < 0 ? 0.512 : 0.556) - Math.max(0, z + 3.78) * 0.18;
  const warn = (f: Face, u: number, v: number, w: number, h: number) => { for (let k = 0; k < 6; k++) (k % 2 ? black : yellow).push(slab(f, u + (w * k) / 6, u + (w * (k + 1)) / 6, v, v + h, 0.003, 0.0045)); };
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? 0.3 : 0.272, Z = [-4.46, -4.2, -3.95, -3.78, WALL(0.5)], box5 = (z0: number, z1: number, u0: number, u1: number): Face => { const y0 = top(s, z0), y1 = top(s, z1); return s > 0 ? face([u0, y1, z1], [u1, y1, z1], [u1, y0, z0], [u0, y0, z0]) : face([-u1, y1, z1], [-u0, y1, z1], [-u0, y0, z0], [-u1, y0, z0]); };
    (s < 0 ? grey : pale).push(flank(s, Z.map((z) => [[x0, 0.18, z], [x0, top(s, z), z], [0.41, top(s, z), z]] as P3[])));
    // (ahead of it a slope up to the slanting panel)
    grey.push(flank(s, [[[0.335, 0.76, -4.535], [0.4, 0.76, -4.45]], [[x0, top(s, -4.46), -4.46], [0.41, top(s, -4.46), -4.43]]] as P3[][]), flank(s, [[[0.335, 0.18, -4.54], [0.335, 0.76, -4.535]], [[x0, 0.18, -4.46], [x0, top(s, -4.46), -4.46]]] as P3[][]));
    const f = box5(-4.44, -3.86, x0, 0.4);
    for (const [v, h] of [[0.02, 0.2], [0.25, 0.28], [0.56, 0.2], [0.79, 0.19]]) metal.push(slab(f, 0.05, 0.95, v, v + h, 0, 0.003));
    for (let r = 0; r < 9; r++) for (let k = 0; k < 3; k++) { if ((r * 5 + k * 3 + (s > 0 ? 1 : 0)) % 4 === 0) continue; const u = 0.2 + k * 0.3, w = 0.07 + r * 0.105; if ((r + k) % 3) black.push(cyl(f(u, w, 0.003), f(u, w + 0.012, 0.026), 0.0045, 8, 0.0035), knob(f, u, w, 0.0085, 0.008)); else (r % 4 === 1 ? red : white).push(slab(f, u - 0.06, u + 0.06, w - 0.012, w + 0.012, 0.003, 0.008)); }
    warn(f, 0.08, s < 0 ? 0.8 : 0.42, 0.36, 0.09); warn(f, 0.55, 0.12, 0.3, 0.035);
    if (s < 0) { // the throttle on its quadrant
      black.push(box(-0.335, top(-1, -4.2) + 0.012, -4.17, 0.05, 0.024, 0.2, 0.006), bar([-0.335, 0.52, -4.17], [-0.332, 0.585, -4.185], 0.03, 0.022), box(-0.328, 0.61, -4.2, 0.075, 0.05, 0.07, 0.018, 0.2));
    }
    // the wall from the console up to the sill, the sill with its latches, its lip
    const W = [-4.52, -4.4, -4.2, -4, -3.8, -3.6, WALL(0.81)], foot = (z: number) => glassFoot(z).y - 0.004;
    hood.push(flank(s, W.map((z) => [[sill(z), foot(z) - 0.045, z], [sill(z), foot(z), z], [glassFoot(z).w - 0.004, foot(z) + 0.002, z]] as P3[])), flank(s, W.map((z) => [[0.41, 0.4, z], [sill(z) + 0.003, foot(z) - 0.045, z]] as P3[])));
    for (const z of [-4.22, -3.95, -3.66]) metal.push(box(s * (sill(z) + 0.024), foot(z) + 0.004, z, 0.024, 0.008, 0.055, 0.002));
    metal.push(pipe([[s * 0.385, 0.66, -4.4], [s * 0.372, 0.69, -4.3], [s * 0.372, 0.7, -4.1], [s * 0.385, 0.68, -4]], 0.008, 16));
  }
  // the floor, the front wall behind the pedals, the wall behind the seat, the pedals
  grey.push(shell([[[0, 0.18, -4.95], [0.34, 0.18, -4.95]], [[0, 0.18, WALL(0.18)], [0.41, 0.18, WALL(0.18)]]] as P3[][]));
  black.push(shell([[[0, 0.72, -4.56], [0.335, 0.72, -4.56]], [[0, 0.6, -4.95], [0.335, 0.6, -4.95]], [[0, 0.18, -4.95], [0.335, 0.18, -4.95]]] as P3[][]));
  for (const s of [-1, 1]) black.push(flank(s, [[[0.335, 0.18, -4.95], [0.335, 0.62, -4.95]], [[0.335, 0.18, -4.53], [0.335, 0.78, -4.53]]] as P3[][]));
  for (const s of [-1, 1]) { metal.push(box(s * 0.17, 0.3, -4.78, 0.1, 0.13, 0.02, 0.004, -0.35), bar([s * 0.17, 0.24, -4.76], [s * 0.17, 0.2, -4.6], 0.03, 0.012)); }
  hood.push(shell([[[0, 0.18, WALL(0.18)], [0.41, 0.18, WALL(0.18)]], [[0, 0.8, WALL(0.8)], [0.41, 0.8, WALL(0.8)]]] as P3[][]));
}

/** the long shelf behind the seat with what stands on it, under the glass to its end */
function shelf(l: Lists): void {
  const { hood, black, metal, tub: grey, pale } = l, Z = [WALL(0.8), -3.3, -3, -2.7, -2.4, -2.15, -2.0, GLASS_Z[1] + 0.02], y = (z: number) => glassFoot(z).y - 0.012;
  grey.push(shell(Z.map((z) => [[0, y(z), z], [Math.max(0.05, glassFoot(z).w - 0.004), y(z) + 0.006, z]] as P3[])));
  // (closed at the back, up to the glass: nothing of the body's inside shows)
  {
    const z = GLASS_Z[1] + 0.012, a = y(z) - 0.02, b = glassTop(z) - 0.004;
    hood.push(shell(Array.from({ length: 15 }, (_, i) => { const q = a + (b - a) * Math.sin((i / 14) * (Math.PI / 2)); return [[0, q, z], [Math.max(0.004, glassX(q, z) - 0.004), q, z]] as P3[]; })));
  }
  // (and the inner face of the frame there, which shows through the glass from the other side)
  const inner = [-3.45, -3.3, -3.1, -2.9, -2.7, -2.6, -2.5, -2.4, -2.3, -2.2, -2.1, -2.0, -1.93, GLASS_Z[1] + 0.012].map((z) => frameRow(Math.min(z, GLASS_Z[1])).map(([x, q]): P3 => [Math.max(0, x - 0.005), q - 0.003, z]).reverse());
  hood.push(sheet(inner), sheet(inner.map((r) => r.map(([x, q, z]): P3 => [-x, q, z]).reverse())));
  // (photographs: a beam across behind the seat, two boxes with ribs, a round canister, cables down either side; the hood's motor aft)
  black.push(box(0, y(-3.3) + 0.045, -3.32, 0.62, 0.09, 0.075, 0.012), box(-0.17, y(-3) + 0.07, -3.02, 0.22, 0.14, 0.34, 0.016), box(0.16, y(-3) + 0.055, -2.98, 0.2, 0.11, 0.3, 0.016));
  for (let k = 0; k < 6; k++) metal.push(box(-0.17, y(-3) + 0.142, -3.15 + k * 0.05, 0.19, 0.006, 0.012, 0.002)), k < 5 && metal.push(box(0.16, y(-3) + 0.112, -3.08 + k * 0.05, 0.17, 0.006, 0.012, 0.002));
  hood.push(prism([[-2.72, y(-2.7)], [-2.7, y(-2.7) + 0.15], [-2.62, y(-2.6) + 0.175], [-2.4, y(-2.4) + 0.12], [-2.2, y(-2.2) + 0.07], [-2.14, y(-2.2)]], -0.075, 0.075, 0.012));
  black.push(cyl([0.18, y(-2.6) + 0.055, -2.66], [0.18, y(-2.6) + 0.055, -2.42], 0.052, 24), cyl([-0.18, y(-2.6) + 0.04, -2.64], [-0.18, y(-2.6) + 0.04, -2.46], 0.036, 20));
  metal.push(cyl([0.18, y(-2.6) + 0.055, -2.42], [0.18, y(-2.6) + 0.055, -2.4], 0.02, 14), cyl([0.18, y(-2.6) + 0.055, -2.6], [0.18, y(-2.6) + 0.055, -2.585], 0.054, 24));
  for (const s of [-1, 1]) {
    black.push(pipe([[s * 0.27, y(-3.3) + 0.02, -3.3], [s * 0.31, y(-3) + 0.018, -3.1], [s * 0.3, y(-2.8) + 0.018, -2.8], [s * 0.25, y(-2.5) + 0.018, -2.5], [s * 0.1, y(-2.3) + 0.02, -2.3]], 0.011, 30));
    pale.push(box(s * 0.33, y(-3.1) + 0.02, -3.12, 0.05, 0.03, 0.09, 0.005));
  }
}

/** the hood's frame from inside, the seals, the mirrors on the bow */
function frames(l: Lists): void {
  const { black, hood, mirror, metal } = l, off = (f: (y: number) => number, d: number) => (y: number) => f(y) + d;
  const inward = (g: THREE.BufferGeometry) => { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } g.computeVertexNormals(); return g; };
  hood.push(inward(hoop(off(BOW[0], 0.004), off(BOW[1], 0.03), [-0.004, -0.018, -0.022, -0.018, -0.004], 48)));
  // the frame along the hood's foot, inside the glass
  for (const s of [1, -1]) {
    const Z = [-4.26, -4.1, -3.9, -3.7, -3.4, -3.1, -2.8, -2.5, -2.25, -2.05, -1.95];
    black.push(flank(s, Z.map((z) => { const f = glassFoot(z), y = f.y + 0.042; return [[f.w - 0.03, f.y + 0.004, z], [Math.max(0.02, glassX(y, z) - 0.022), y, z], [Math.max(0.03, glassX(y, z) - 0.004), y + 0.004, z]] as P3[]; })));
    // a mirror high on either side, just behind the bow (photographs)
    const m: P3 = [s * 0.27, 1.21, -4.27], q = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.15, s * 0.3, s * -0.62)).setPosition(...m), put = (g: THREE.BufferGeometry, t: G) => t.push(g.applyMatrix4(q));
    put(box(0, 0, -0.008, 0.125, 0.052, 0.016, 0.007), black);
    put(box(0, 0, 0.001, 0.112, 0.04, 0.003, 0.001), mirror);
    metal.push(bar([s * 0.28, 1.222, -4.285], [s * 0.305, 1.252, -4.345], 0.018, 0.01));
  }
}

/** the seat: pan and back, the head pad, the headbox, guard rails, straps, the bottles behind */
function seat(l: Lists): void {
  const { hood, black, metal, cloth, strap, yellow, red, pale } = l, D = 0.115, z = (o: P2[]): P2[] => o.map(([a, b]) => [a + D, b]);
  // the pan and its sides, the back, both cushions
  black.push(prism(z([[-4.46, 0.46], [-4.4, 0.2], [-3.88, 0.2], [-3.52, 1.0], [-3.63, 1.02], [-3.9, 0.45], [-4.2, 0.47]]), -0.165, 0.165));
  for (const s of [-1, 1]) black.push(prism(z([[-4.46, 0.465], [-4.4, 0.51], [-4.32, 0.545], [-4.05, 0.53], [-3.96, 0.58], [-3.865, 0.78], [-3.82, 0.785], [-3.745, 0.705], [-3.8, 0.5], [-3.88, 0.38], [-4.44, 0.24]]), s > 0 ? 0.178 : -0.212, s > 0 ? 0.212 : -0.178, 0.004));
  cloth.push(prism(z([[-4.42, 0.49], [-4.4, 0.51], [-4.2, 0.488], [-3.99, 0.48], [-3.95, 0.43], [-4.4, 0.43]]), -0.175, 0.175, 0.01), prism(z([[-3.99, 0.5], [-3.835, 0.86], [-3.8, 0.87], [-3.74, 0.84], [-3.9, 0.46]]), -0.165, 0.165, 0.012));
  // the head pad and the headbox: a flat top falling a little aft, its back cut under
  cloth.push(prism(z([[-3.78, 1.04], [-3.695, 1.26], [-3.67, 1.285], [-3.63, 1.27], [-3.7, 1.02]]), -0.105, 0.105, 0.01));
  hood.push(prism(z([[-3.665, 1.3], [-3.645, 1.334], [-3.6, 1.336], [-3.582, 1.29], [-3.47, 1.266], [-3.462, 1.235], [-3.575, 0.975], [-3.64, 0.96], [-3.74, 1.03]]), -0.118, 0.118, 0.006));
  metal.push(box(0, 1.283, -3.525 + D * 0, 0.2, 0.003, 0.004, 0, 0.2));
  black.push(prism(z([[-3.56, 1.2], [-3.52, 1.25], [-3.468, 1.24], [-3.5, 1.16]]), -0.035, 0.035));
  for (const s of [-1, 1]) {
    // the catapult's tubes and rails up the back, with their collars
    black.push(cyl([s * 0.14, 0.24, -3.86 + D], [s * 0.14, 1.09, -3.555 + D], 0.026, 20), bar([s * 0.105, 0.3, -3.8 + D], [s * 0.105, 1.05, -3.54 + D], 0.03, 0.04));
    for (const t of [0.42, 0.66, 0.86]) metal.push(cyl([s * 0.14, 0.24 + 0.85 * t, -3.86 + D + 0.305 * t], [s * 0.14, 0.268 + 0.85 * t, -3.85 + D + 0.305 * t], 0.032, 20));
    black.push(box(s * 0.138, 1.075, -3.66 + D, 0.055, 0.1, 0.07, 0.006, 0.35), box(s * 0.135, 0.965, -3.7 + D, 0.075, 0.06, 0.08, 0.008, 0.35), cyl([s * 0.15, 0.945, -3.755 + D], [s * 0.207, 0.942, -3.755 + D], 0.019, 16));
    metal.push(cyl([s * 0.2, 0.942, -3.755 + D], [s * 0.212, 0.942, -3.755 + D], 0.013, 14));
    // the guard rail round the pilot's shoulder
    black.push(pipe([[s * 0.112, 1.24, -3.735 + D], [s * 0.114, 1.12, -3.77 + D], [s * 0.122, 1.055, -3.79 + D], [s * 0.17, 1.045, -3.785 + D], [s * 0.21, 1.03, -3.765 + D], [s * 0.224, 0.985, -3.7 + D], [s * 0.232, 0.93, -3.665 + D], [s * 0.233, 0.82, -3.69 + D]], 0.0105, 48, 9));
    metal.push(box(s * 0.2, 0.832, -3.69 + D, 0.075, 0.016, 0.03, 0.004));
    // the straps: over the pad, down the back
    strap.push(bar([s * 0.05, 1.25, -3.7 + D - 0.012], [s * 0.052, 1.08, -3.775 + D - 0.012], 0.042, 0.005), bar([s * 0.052, 1.08, -3.787 + D], [s * 0.042, 0.98, -3.8 + D], 0.042, 0.005), bar([s * 0.042, 0.98, -3.8 + D], [s * 0.085, 0.89, -3.86 + D], 0.038, 0.005), bar([s * 0.085, 0.89, -3.86 + D], [s * 0.088, 0.53, -4.0 + D], 0.042, 0.005));
    black.push(box(s * 0.086, 0.745, -3.925 + D, 0.056, 0.05, 0.016, 0.004, 0.38));
    metal.push(box(s * 0.086, 0.752, -3.935 + D, 0.04, 0.014, 0.01, 0.003, 0.38));
    // the pan's fittings: the boxes on its sides, the arming lever, warnings on the headbox
    black.push(box(s * 0.226, 0.47, -3.96 + D, 0.03, 0.1, 0.17, 0.008), box(s * 0.226, 0.44, -4.16 + D, 0.026, 0.07, 0.11, 0.008), box(s * 0.228, 0.51, -4.37 + D, 0.034, 0.05, 0.1, 0.012));
    metal.push(pipe([[s * 0.216, 0.67, -3.85 + D], [s * 0.225, 0.66, -3.82 + D], [s * 0.225, 0.6, -3.77 + D], [s * 0.222, 0.48, -3.81 + D]], 0.0085, 18));
    red.push(box(s * 0.1186, 1.18, -3.53 + D, 0.0015, 0.05, 0.035, 0, 0.25));
    yellow.push(box(s * 0.1195, 1.18, -3.53 + D, 0.0015, 0.012, 0.026, 0, 0.25));
  }
  // the firing handle's loop between the knees
  for (let k = 0; k < 12; k++) { const q = (t: number): P3 => { const a = -0.45 * Math.PI + t * 1.9 * Math.PI; return [Math.cos(a) * 0.036 * (Math.sin(a) > 0 ? 1 : 0.75), 0.595 + Math.sin(a) * (Math.sin(a) > 0 ? 0.048 : 0.1), -4.24 + D + Math.sin(a) * 0.012]; }; (k % 3 === 2 ? black : yellow).push(cyl(q(k / 12), q((k + 1) / 12), 0.0068, 10)); }
  // behind it: the tall bottle with its bent foot on the right, the drum on the left, their hoses
  metal.push(cyl([0.225, 0.8, -3.52 + D], [0.225, 0.99, -3.49 + D], 0.052, 26, 0.046), cyl([0.225, 0.985, -3.49 + D], [0.225, 1.015, -3.487 + D], 0.045, 24, 0.025), cyl([0.225, 0.892, -3.506 + D], [0.225, 0.91, -3.503 + D], 0.062, 26), cyl([0.225, 0.945, -3.497 + D], [0.225, 0.955, -3.495 + D], 0.055, 26));
  metal.push(cyl([-0.115, 0.812, -3.505 + D], [-0.115, 0.935, -3.515 + D], 0.052, 26), cyl([-0.115, 0.815, -3.505 + D], [-0.115, 0.822, -3.506 + D], 0.058, 26), cyl([-0.115, 0.92, -3.514 + D], [-0.115, 0.93, -3.515 + D], 0.058, 26), cyl([-0.115, 0.935, -3.515 + D], [-0.115, 0.955, -3.517 + D], 0.03, 20, 0.012));
  pale.push(box(0.225, 1.022, -3.485 + D, 0.03, 0.014, 0.024, 0.004), cyl([0.205, 1.0, -3.47 + D], [0.205, 1.03, -3.467 + D], 0.007, 10));
  black.push(pipe([[0.24, 1.02, -3.47 + D], [0.29, 1.03, -3.47 + D], [0.325, 0.99, -3.5 + D], [0.33, 0.9, -3.52 + D], [0.318, 0.825, -3.53 + D]], 0.0065, 26), pipe([[-0.1, 0.95, -3.52 + D], [-0.06, 0.99, -3.56 + D], [0.0, 1.0, -3.58 + D]], 0.0065, 16), pipe([[0.18, 0.99, -3.5 + D], [0.13, 1.045, -3.53 + D], [0.06, 1.05, -3.56 + D]], 0.008, 16));
}

export function buildCockpitTyphoon(v: AirframeVisual): void {
  const l = Object.fromEntries(NAMES.map((n) => [n, []])) as unknown as Lists;
  dash(l);
  tub(l);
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
  inside(l.hood, mat(0x414442, 0.82, 0.04, true), 'cockpit-hood');
  inside(l.black, mat(0x222425, 0.72, 0.08, true), 'cockpit-black');
  inside(l.pale, mat(0x8f9699, 0.6, 0.1, true), 'cockpit-pale');
  inside(l.tub, mat(0x4d5254, 0.75, 0.06, true), 'cockpit-tub');
  inside(l.white, mat(0xb9bfc1, 0.55, 0.05), 'cockpit-white');
  inside(l.metal, mat(0x5b6063, 0.5, 0.35), 'cockpit-metal');
  inside(l.cloth, mat(0x2a2c2a, 0.92, 0, true), 'seat-cloth');
  inside(l.strap, mat(0x7d7038, 0.85, 0, true), 'seat-straps');
  inside(l.yellow, mat(0xc09a2a, 0.6), 'cockpit-yellow');
  inside(l.red, mat(0x9d2a22, 0.6), 'cockpit-red');
  inside(l.green, new THREE.MeshBasicMaterial({ color: 0x5f9a3a }), 'cockpit-keys');
  inside(l.screen, mat(0x07090b, 0.2, 0.1), 'cockpit-screens');
  inside(l.lines, new THREE.MeshBasicMaterial({ color: 0x5fa58c }), 'cockpit-lines');
  inside(l.mirror, mat(0xdfe3e5, 0.16, 0.6), 'cockpit-mirrors');
  inside(l.glass, partMaterials().glass, 'hud-glass');
}
