// The Gripen E's cockpit as seen from outside through the glass: the long dark coaming that falls to the sills like a roof, the head-up
// display's low box with its bent clear plate, one wide screen across the whole panel, the small screen and the keys on the slanting
// panels at its ends, the pale consoles, the stick's black pedestal, the Martin-Baker seat with its tan straps and red labels, the two
// black boxes and the hoses on the shelf behind it, the bow with three mirrors, the cord that shatters the hood along its top.
// Where they are and how big: measured on "JAS39E Gripen (War Thunder)" by KojfDiscord (Sketchfab, CC BY), good to about 1.5 cm. That model
// has the older jets' three screens: the wide one and the panels around it are drawn from a photograph of Saab's own Gripen E cockpit.
// All of it is our own geometry. The pilot's own view hides these parts: cockpit.ts builds that one.
// GUESS: the small switches and what stands lower than the sills, by eye to about 3 cm. The words on the labels are left out.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join } from './kit';
import { bar } from './f15exCockpit';
import { box, cyl, pipe, sheet, shell, flank, prism, face, flat, slab, knob, along, Face } from './f35aCockpit';
import { partMaterials } from './parts';
import { glassFoot, glassTop, glassX, frameRow, hoop, BOW, GLASS_Z } from './gripenShape';

export const EYE = new THREE.Vector3(0, 0.78, -2.82);

type G = THREE.BufferGeometry[];
const NAMES = ['hood', 'black', 'pale', 'tub', 'white', 'metal', 'cloth', 'olive', 'strap', 'yellow', 'red', 'green', 'screen', 'lines', 'blue', 'mirror', 'cord', 'glass'] as const;
type Lists = Record<(typeof NAMES)[number], G>;

const FLOOR = -0.2;
/** the wall behind the seat: where it stands at height y */
const WALL = (y: number) => -2.45 + (y - 0.42) * 0.545;
/** the sill's inner edge */
const sill = (z: number) => glassFoot(z).w - 0.045;
/** the coaming's ridge */
const ridge = along([[-4.5, 0.335], [-4.26, 0.43], [-3.9, 0.51], [-3.506, 0.598], [-3.4, 0.622]]);

/** the coaming, the panel with its one wide screen, the panels at the ends, the head-up display */
function dash(l: Lists): void {
  const { hood, black, pale, metal, white, green, screen, lines, blue, glass, yellow } = l;
  // --- the coaming: a roof from its ridge down to the sills ---------------------------------------------------------------------------------
  const E: P2[] = [[0, 1], [0.09, 1], [0.12, 0.985], [0.2, 0.86], [0.29, 0.58], [0.335, 0.22], [0.36, 0]];
  const row = (z: number, end = false): P3[] => {
    const f = glassFoot(z), y0 = f.y - 0.006, y1 = Math.max(y0 + 0.002, Math.min(ridge(z), glassTop(z) - 0.03));
    return E.map(([x, k], i): P3 => { const y = Math.min(y0 + (y1 - y0) * k, glassTop(z) - 0.026 - x * 0.1); return [Math.min(x, Math.max(0, glassX(Math.max(y, y0 + 0.001), z) - 0.014)), y, z + (end ? [0, 0, -0.01, -0.035, -0.06, 0.02, 0.13][i] : 0)]; });
  };
  const edge = row(-3.43, true), rows = [-4.4, -4.33, -4.26, -4.15, -4, -3.85, -3.7, -3.57, -3.49].map((z) => row(z));
  // (ahead of it, and under its sides, a dark floor out to the glass's foot)
  black.push(shell([-4.4749, -4.467, -4.455, -4.44, -4.42, -4.4, -4.35, -4.3, -4.25, -4.2].map((z) => { const f = glassFoot(z); return [[0, f.y - 0.009, z], [Math.max(0.004, f.w * 0.8), f.y - 0.008, z], [Math.max(0.005, f.w - 0.0005), f.y - 0.004, z]] as P3[]; })));
  hood.push(shell([...rows, edge]));
  const inner = edge.map(([x, y, z]): P3 => [Math.max(0, x - (x > 0.15 ? 0.012 : 0)), y - 0.012, z]);
  black.push(shell([edge, inner]), shell([inner, inner.map(([x, y, z]): P3 => [x * 0.99, y - 0.012, z - 0.05])]));
  for (const s of [1, -1]) {
    hood.push(flank(s, [-4.38, -4.3, -4.15, -4, -3.8, -3.6, -3.43, -3.3, -3.2].map((z) => { const f = glassFoot(z), q = z > -3.45 ? sill(z) : row(z)[6][0]; return [[q - 0.004, f.y - 0.007, z], [f.w - 0.004, f.y - 0.004, z]] as P3[]; })));
    // two raised strips ahead of the display's box
    hood.push(bar([s * 0.075, ridge(-3.78) - 0.005, -3.78], [s * 0.075, ridge(-3.62) + 0.001, -3.62], 0.022, 0.012));
  }
  // --- the panel, leaning back at its foot; the wide screen in its black frame with small keys along the edges --------------------------------
  const P = face([-0.29, 0.24, -3.385], [0.29, 0.24, -3.385], [0.29, 0.6, -3.485], [-0.29, 0.6, -3.485]), at = (x: number, y: number, h = 0) => P((x + 0.29) / 0.58, (y - 0.24) / 0.36, h);
  l.tub.push(flat(at, -0.29, 0.29, 0.24, 0.6, 0));
  black.push(slab(at, -0.268, 0.268, 0.302, 0.55, 0, 0.018));
  screen.push(flat(at, -0.2415, 0.2415, 0.325, 0.528, 0.0186));
  for (let k = 0; k < 20; k++) { metal.push(slab(at, -0.235 + k * 0.0242, -0.225 + k * 0.0242, 0.534, 0.541, 0.018, 0.0205)); if (k < 10) for (const s of [-1, 1]) metal.push(slab(at, s * 0.255 - 0.005, s * 0.255 + 0.005, 0.332 + k * 0.0195, 0.342 + k * 0.0195, 0.018, 0.0205)); }
  // what it shows: a strip of buttons and dials along the top, three pages under it
  {
    const H = 0.0192, r = (x0: number, x1: number, y0: number, y1: number, t: G, h = H) => t.push(flat(at, x0, x1, y0, y1, h)), seg = (a: P2, b: P2, w = 0.0012) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / d) * (w / 2), ny = ((b[0] - a[0]) / d) * (w / 2); lines.push(sheet([[at(a[0] + nx, a[1] + ny, H + 4e-4), at(b[0] + nx, b[1] + ny, H + 4e-4)], [at(a[0] - nx, a[1] - ny, H + 4e-4), at(b[0] - nx, b[1] - ny, H + 4e-4)]])); };
    const arc = (cx: number, cy: number, q: number, a0: number, a1: number) => { const p = (t: number): P2 => [cx + Math.cos(t) * q, cy + Math.sin(t) * q]; for (let i = 0; i < 16; i++) seg(p(a0 + ((a1 - a0) * i) / 16), p(a0 + ((a1 - a0) * (i + 1)) / 16)); };
    r(-0.2395, -0.115, 0.327, 0.4985, blue); r(-0.113, 0.113, 0.327, 0.4985, blue); r(0.115, 0.2395, 0.327, 0.4985, blue);
    for (let k = 0; k < 5; k++) r(-0.236 + k * 0.024, -0.215 + k * 0.024, 0.507, 0.52, k === 1 ? green : blue);
    for (const x of [0.03, 0.12]) { arc(x, 0.514, 0.009, -0.5, 3.6); seg([x, 0.514], [x + 0.006, 0.52]); }
    r(-0.04, -0.005, 0.509, 0.52, white); r(0.2, 0.206, 0.504, 0.523, green);
    arc(-0.177, 0.345, 0.12, 1.12, 2.02); arc(-0.177, 0.345, 0.07, 1.12, 2.02); seg([-0.177, 0.345], [-0.125, 0.453]); seg([-0.177, 0.345], [-0.229, 0.453]); seg([-0.19, 0.42], [-0.182, 0.42], 0.004); seg([-0.16, 0.448], [-0.152, 0.448], 0.004);
    arc(0, 0.39, 0.075, 0, Math.PI * 2); arc(0, 0.39, 0.038, 0, Math.PI * 2); seg([-0.006, 0.38], [0, 0.4], 0.002); seg([0.006, 0.38], [0, 0.4], 0.002); seg([0, 0.4], [0.03, 0.492]); seg([0.03, 0.492], [0.09, 0.47]);
    for (let k = 0; k < 6; k++) { const y = 0.48 - k * 0.024; seg([0.124, y], [0.165 + (k % 3) * 0.012, y], 0.003); seg([0.2, y], [0.23, y], 0.003); }
  }
  // under it the foot of the panel over the pedestal
  black.push(slab(at, -0.1, 0.1, 0.24, 0.296, 0, 0.006));
  for (const s of [-1, 1]) for (const y of [0.25, 0.286]) metal.push(knob(at, s * 0.09, y, 0.004, 0.009));
  // --- the slanting pale panels at the ends: on the left the small screen with keys round it, on the right a grille and the handle ------------
  for (const s of [-1, 1]) {
    const q = (x: number, y: number, z: number): P3 => [s * x, y, z], A = q(0.292, 0.2, -3.33), B = q(0.4, 0.2, -3.23), C = q(0.4, 0.405, -3.3), D = q(0.292, 0.47, -3.43), f = s > 0 ? face(A, B, C, D) : face(B, A, D, C);
    pale.push(flat(f, 0, 1, 0, 1, 0));
    if (s < 0) {
      black.push(slab(f, 0.1, 0.9, 0.12, 0.62, 0, 0.007)); screen.push(flat(f, 0.2, 0.8, 0.2, 0.55, 0.0074)); green.push(flat(f, 0.23, 0.77, 0.23, 0.52, 0.0078));
      for (let k = 0; k < 5; k++) { white.push(slab(f, 0.16 + k * 0.145, 0.24 + k * 0.145, 0.135, 0.17, 0.007, 0.0095)); white.push(slab(f, 0.16 + k * 0.145, 0.24 + k * 0.145, 0.575, 0.605, 0.007, 0.0095)); }
      for (const [u, v] of [[0.2, 0.72], [0.5, 0.86]]) for (let k = 0; k < 4; k++) (k % 2 ? black : yellow).push(slab(f, u + k * 0.06, u + 0.06 + k * 0.06, v, v + 0.07, 0, 0.004));
      for (const u of [0.2, 0.5, 0.75]) metal.push(cyl(f(u, 0.8, 0), f(u, 0.83, 0.022), 0.0045, 8, 0.0035));
    } else {
      for (let k = 0; k < 6; k++) for (const u of [0.1, 0.52]) black.push(slab(f, u, u + 0.36, 0.32 + k * 0.062, 0.355 + k * 0.062, 0, 0.0025));
      black.push(cyl(f(0.5, 0.8, 0), f(0.5, 0.8, 0.03), 0.012, 14), bar(f(0.5, 0.82, 0.035), f(0.5, 0.42, 0.042), 0.02, 0.014));
      for (let k = 0; k < 5; k++) (k % 2 ? black : yellow).push(slab(f, 0.44, 0.58, 0.12 + k * 0.03, 0.15 + k * 0.03, 0, 0.012));
    }
  }
  // --- the head-up display: the low box, its keys, the clear plate bent forward on two thin posts -----------------------------------------------
  black.push(prism([[-3.6, 0.578], [-3.585, 0.602], [-3.46, 0.634], [-3.41, 0.638], [-3.398, 0.628], [-3.41, 0.555], [-3.45, 0.54]], -0.1, 0.1, 0.004));
  metal.push(prism([[-3.594, 0.606], [-3.588, 0.612], [-3.47, 0.6385], [-3.47, 0.632]], -0.078, 0.078, 0.001));
  { const f = face([-0.095, 0.552, -3.4085], [0.095, 0.552, -3.4085], [0.095, 0.628, -3.3975], [-0.095, 0.628, -3.3975]); for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) white.push(slab(f, 0.06 + k * 0.085, 0.12 + k * 0.085, 0.14 + r * 0.26, 0.29 + r * 0.26, 0, 0.004)); screen.push(flat(f, 0.7, 0.95, 0.2, 0.75, 0.002)); green.push(flat(f, 0.73, 0.88, 0.5, 0.58, 0.0025)); }
  {
    // (the plate curves back towards its foot)
    const side: P2[] = [[-3.468, 0.632], [-3.478, 0.665], [-3.497, 0.7], [-3.523, 0.735], [-3.556, 0.768]], w = (k: number) => (k === 0 ? 0.092 : k === 4 ? 0.098 : 0.108);
    glass.push(sheet(side.map(([z, y], k) => [-1, -0.5, 0, 0.5, 1].map((t): P3 => [t * w(k), y, z - (1 - t * t) * 0.012]))));
    for (const s of [-1, 1]) black.push(pipe(side.slice(0, 4).map(([z, y], k): P3 => [s * (w(k) + 0.004), y, z]), 0.0042, 14));
    black.push(pipe([-1, -0.5, 0, 0.5, 1].map((t): P3 => [t * 0.098, 0.768, -3.556 - (1 - t * t) * 0.012]), 0.0025, 18));
  }
}

/** the pedestal, the consoles, the walls and floor */
function tub(l: Lists): void {
  const { hood, black, pale, metal, white, yellow, tub: grey, red } = l;
  // the black pedestal under the stick
  black.push(prism([[-3.47, FLOOR], [-3.47, 0.28], [-3.4, 0.27], [-3.3, 0.12], [-3.24, 0.085], [-3.2, FLOOR]], -0.085, 0.085, 0.008), cyl([0, 0.1, -3.32], [0, 0.14, -3.33], 0.05, 24, 0.03));
  // the consoles: pale plates full of keys and dials, falling a little aft
  const top = (z: number) => 0.2 - (z + 3.3) * 0.13, X0 = 0.268, X1 = 0.4;
  for (const s of [-1, 1]) {
    const Z = [-3.3, -3.1, -2.9, -2.72, WALL(0.12)], f = s > 0 ? face([X0, top(-2.7), -2.7], [X1, top(-2.7), -2.7], [X1, top(-3.28), -3.28], [X0, top(-3.28), -3.28]) : face([-X1, top(-2.7), -2.7], [-X0, top(-2.7), -2.7], [-X0, top(-3.28), -3.28], [-X1, top(-3.28), -3.28]);
    pale.push(flank(s, Z.map((z) => [[X0, FLOOR, z], [X0, top(z), z], [X1 + 0.01, top(z), z]] as P3[])));
    for (const [v, h] of [[0.02, 0.2], [0.25, 0.2], [0.48, 0.2], [0.71, 0.27]]) metal.push(slab(f, 0.04, 0.96, v, v + h, 0, 0.003));
    for (let r = 0; r < 11; r++) for (let k = 0; k < 4; k++) {
      if ((r * 5 + k * 3 + (s > 0 ? 1 : 0)) % 5 === 0) continue;
      const u = 0.16 + k * 0.225, w = 0.05 + r * 0.088;
      if ((r + k) % 4 === 0) black.push(knob(f, u, w, 0.0095, 0.011)); else if ((r + k) % 4 === 1) black.push(slab(f, u - 0.07, u + 0.07, w - 0.014, w + 0.014, 0.003, 0.008)); else (r === 6 && k === 2 ? red : white).push(slab(f, u - 0.06, u + 0.06, w - 0.01, w + 0.01, 0.003, 0.007));
    }
    // (the throttle on its rail on the left)
    if (s < 0) black.push(box(-0.32, top(-3.05) + 0.012, -3.02, 0.05, 0.024, 0.22, 0.006), bar([-0.32, top(-3) + 0.01, -3.04], [-0.318, 0.255, -3.06], 0.03, 0.022), box(-0.314, 0.275, -3.075, 0.075, 0.05, 0.075, 0.018, 0.2));
    // the wall from the console up to the sill, two rows of switches on it; the sill with its latches; a grab rail
    const W = [-3.3, -3.1, -2.9, -2.7, -2.5, WALL(0.44)], foot = (z: number) => glassFoot(z).y - 0.004;
    hood.push(flank(s, W.map((z) => [[sill(z), foot(z) - 0.045, z], [sill(z), foot(z), z], [glassFoot(z).w - 0.004, foot(z) + 0.002, z]] as P3[])));
    grey.push(flank(s, W.map((z) => [[X1 + 0.01, Math.min(top(z), 0.2) - 0.02, z], [sill(z) + 0.003, foot(z) - 0.045, z]] as P3[])));
    for (const [z0, z1, y] of [[-3.12, -2.84, 0.32], [-2.96, -2.7, 0.38]]) { const x = 0.396, o = s > 0 ? face([x, y, z0], [x, y, z1], [x - 0.004, y + 0.045, z1], [x - 0.004, y + 0.045, z0]) : face([-x, y, z1], [-x, y, z0], [-x + 0.004, y + 0.045, z0], [-x + 0.004, y + 0.045, z1]); pale.push(slab(o, 0, 1, 0, 1, 0, 0.006)); for (let k = 0; k < 8; k++) (k % 3 ? black : white).push(slab(o, 0.05 + k * 0.118, 0.11 + k * 0.118, 0.3, 0.7, 0.006, 0.011)); }
    for (const z of [-3.05, -2.75, -2.5]) metal.push(box(s * (sill(z) + 0.022), foot(z) + 0.004, z, 0.022, 0.008, 0.05, 0.002));
  }
  // the floor, the front wall behind the pedals, the pedals, the wall behind the seat
  grey.push(shell([[[0, FLOOR, -4.0], [0.3, FLOOR, -4.0]], [[0, FLOOR, WALL(FLOOR)], [0.41, FLOOR, WALL(FLOOR)]]] as P3[][]));
  black.push(shell([[[0, 0.3, -3.42], [0.3, 0.3, -3.42]], [[0, 0.28, -4.0], [0.3, 0.28, -4.0]], [[0, FLOOR, -4.0], [0.3, FLOOR, -4.0]]] as P3[][]));
  for (const s of [-1, 1]) black.push(flank(s, [[[0.3, FLOOR, -4.0], [0.3, 0.3, -4.0]], [[0.3, FLOOR, -3.32], [0.3, 0.42, -3.38]]] as P3[][]), box(s * 0.16, -0.06, -3.82, 0.1, 0.13, 0.02, 0.004, -0.35));
  // (beside the panel's ends, ahead of the consoles: the side walls and the floor run on as far as the front wall)
  for (const s of [-1, 1]) black.push(
    flank(s, [-3.8, -3.6, -3.4, -3.26].map((z) => { const f = glassFoot(z); return [[0.295, FLOOR + 0.001, z], [0.41, FLOOR + 0.001, z], [0.41, 0.2, z], [Math.min(0.41, f.w - 0.012), f.y - 0.008, z]] as P3[]; })),
    flank(s, [0.41, 0.36, 0.29].map((x) => [[x, FLOOR, -3.79], [x, glassFoot(-3.79).y - 0.01, -3.79]] as P3[])),
  );
  for (const s of [-1, 1]) metal.push(bar([s * 0.16, -0.12, -3.8], [s * 0.16, FLOOR + 0.02, -3.62], 0.03, 0.012));
  hood.push(shell([[[0, FLOOR, WALL(FLOOR)], [0.41, FLOOR, WALL(FLOOR)]], [[0, 0.42, WALL(0.42)], [sill(WALL(0.42)), 0.42, WALL(0.42)]], [[0, 0.545, WALL(0.545)], [sill(WALL(0.545)) + 0.02, 0.545, WALL(0.545)]]] as P3[][]));
  yellow.push(box(-0.2445, 0.1, -3.02, 0.002, 0.03, 0.05, 0));
}

/** the long shelf behind the seat under the glass, with what stands on it */
function shelf(l: Lists): void {
  const { hood, black, metal, tub: grey, pale, yellow, white } = l, END = GLASS_Z[1] + 0.014, Z = [WALL(0.545), -2.3, -2.15, -2, -1.85, END], y = (z: number) => glassFoot(z).y - 0.012;
  grey.push(shell(Z.map((z) => [[0, y(z), z], [Math.max(0.05, glassFoot(z).w - 0.004), y(z) + 0.006, z]] as P3[])));
  // (closed at the back, up to the glass: nothing of the body's inside shows)
  { const a = y(END) - 0.02, b = glassTop(END) - 0.004; hood.push(shell(Array.from({ length: 15 }, (_, i) => { const q = a + (b - a) * Math.sin((i / 14) * (Math.PI / 2)); return [[0, q, END], [Math.max(0.004, glassX(q, END) - 0.004), q, END]] as P3[]; }))); }
  // the inner face of the hood's frame, which shows through the glass from the other side
  const inner = [-3.18, -3, -2.8, -2.6, -2.4, -2.2, -2, -1.85, END].map((z) => frameRow(Math.min(z, GLASS_Z[1])).map(([x, q]): P3 => [Math.max(0, x - 0.005), q - 0.003, z]).reverse());
  hood.push(sheet(inner), sheet(inner.map((r) => r.map(([x, q, z]): P3 => [-x, q, z]).reverse())));
  // the cross beam with two rods ahead of it, the first box on the right with its pale elbow, the ribbed one behind with its yellow warning
  black.push(box(0, y(-2.25) + 0.012, -2.25, 0.68, 0.028, 0.028, 0.005), box(0.123, 0.679, -2.02, 0.215, 0.152, 0.142, 0.008), box(-0.027, 0.684, -1.806, 0.3, 0.15, 0.15, 0.008));
  for (const d of [0.05, 0.09, 0.13]) metal.push(cyl([-0.28, y(-2.3) + 0.014, -2.25 - d], [0.1, y(-2.3) + 0.014, -2.25 - d], 0.011, 12));
  metal.push(box(0.21, y(-2.33) + 0.03, -2.35, 0.13, 0.06, 0.1, 0.008), box(-0.24, y(-2.35) + 0.02, -2.37, 0.12, 0.04, 0.05, 0.006));
  white.push(cyl([0.052, 0.705, -2.09], [0.052, 0.705, -2.125], 0.018, 16), cyl([0.052, 0.705, -2.12], [0.052, 0.735, -2.13], 0.017, 16), cyl([0.052, 0.733, -2.13], [0.052, 0.74, -2.132], 0.021, 16));
  black.push(pipe([[0.052, 0.69, -2.125], [0.05, 0.62, -2.155], [-0.03, 0.6, -2.11], [-0.03, 0.6, -2.0], [0.02, 0.6, -1.92]], 0.006, 24));
  for (let k = 0; k < 9; k++) black.push(box(-0.16 + k * 0.033, 0.684, -1.8825, 0.012, 0.13, 0.008, 0.001));
  { const t: P3[] = [[-0.05, 0.7604, -1.84], [0.05, 0.7604, -1.84], [0, 0.7604, -1.765]], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...t[0], ...t[2], ...t[1]], 3)); g.computeVertexNormals(); yellow.push(g); white.push(box(0.075, 0.7598, -1.8, 0.04, 0.002, 0.07, 0)); }
  // the thick hoses along either side
  black.push(pipe([[-0.16, y(-2.1) + 0.02, -2.14], [-0.24, y(-2.1) + 0.045, -2.1], [-0.265, y(-2) + 0.04, -2.0], [-0.25, y(-1.85) + 0.045, -1.85], [-0.245, y(-1.75) + 0.06, -1.73]], 0.022, 30, 10), pipe([[0.15, y(-1.85) + 0.02, -1.9], [0.22, y(-1.83) + 0.04, -1.83], [0.235, y(-1.75) + 0.05, -1.73]], 0.018, 20, 10));
  for (const [z, q] of [[-2.05, 0.043], [-1.94, 0.042]]) pale.push(cyl([-0.262, y(z) + q, z - 0.012], [-0.26, y(z) + q, z + 0.012], 0.0265, 18));
  for (const s of [-1, 1]) black.push(pipe([[s * 0.3, y(-2.3) + 0.018, -2.36], [s * 0.315, y(-2.1) + 0.016, -2.1], [s * 0.3, y(-1.8) + 0.016, -1.76]], 0.007, 20));
  // the cord along the top of the hood that breaks it before the seat goes
  const C = [-3.4, -3.25, -3.05, -2.85, -2.6, -2.35, -2.1, -1.9, GLASS_Z[1] - 0.004];
  l.cord.push(sheet(C.map((z) => [[-0.0065, glassTop(z) - 0.006, z], [0.0065, glassTop(z) - 0.006, z]] as P3[])), sheet(C.map((z) => [[0.0065, glassTop(z) - 0.0065, z], [-0.0065, glassTop(z) - 0.0065, z]] as P3[])), box(0, glassTop(-3.395) - 0.01, -3.395, 0.03, 0.007, 0.03, 0.002), box(0, glassTop(-1.74) - 0.01, -1.735, 0.03, 0.007, 0.03, 0.002));
}

/** the hood's frame from inside, the seals, the bow with its mirrors */
function frames(l: Lists): void {
  const { black, hood, mirror, metal } = l, off = (f: (y: number) => number, d: number) => (y: number) => f(y) + d;
  const inward = (g: THREE.BufferGeometry) => { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } g.computeVertexNormals(); return g; };
  hood.push(inward(hoop(off(BOW[0], 0.004), off(BOW[1], 0.045), [-0.004, -0.018, -0.024, -0.02, -0.004], 48)));
  for (const s of [1, -1]) {
    const Z = [-3.12, -3, -2.8, -2.6, -2.4, -2.2, -2, -1.85, GLASS_Z[1]];
    black.push(flank(s, Z.map((z) => { const f = glassFoot(z), y = f.y + 0.03; return [[f.w - 0.034, f.y + 0.002, z], [Math.max(0.02, glassX(y, z) - 0.024), y, z], [Math.max(0.03, glassX(y, z) - 0.004), y + 0.003, z]] as P3[]; })));
    // the handles low on the bow
    metal.push(pipe([[s * 0.372, 0.545, -3.215], [s * 0.35, 0.56, -3.185], [s * 0.342, 0.61, -3.205], [s * 0.35, 0.655, -3.24], [s * 0.362, 0.66, -3.255]], 0.0065, 20));
  }
  // the mirrors: one at the top, one at each side, turned with the bow
  for (const [a, w] of [[0, 0.19], [1, 0.165], [-1, 0.165]] as const) {
    // (each lies along the bow and looks at the pilot's head)
    const p: P3 = a ? [a * 0.262, 0.765, -3.275] : [0, 0.892, -3.345], X = a ? new THREE.Vector3(0.5, a * -0.78, a * 0.38).normalize() : new THREE.Vector3(1, 0, 0), N = new THREE.Vector3(a * 0.05, EYE.y, EYE.z).sub(new THREE.Vector3(...p)).normalize(), Y = N.clone().cross(X).normalize(), q = new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y)).setPosition(...p), put = (g: THREE.BufferGeometry, t: G) => t.push(g.applyMatrix4(q));
    put(box(0, 0, -0.007, w + 0.01, 0.05, 0.014, 0.007), black);
    put(box(0, 0, 0.001, w, 0.041, 0.003, 0.001), mirror);
  }
}

/** the seat: pan and back, the headbox with its pad, the straps, the tubes and fittings behind */
export function seat(l: Pick<Lists, 'hood' | 'black' | 'metal' | 'cloth' | 'olive' | 'strap' | 'yellow' | 'red' | 'white'>): void {
  const { hood, black, metal, cloth, olive, strap, yellow, red, white } = l;
  // the pan with its sides and cushion
  black.push(prism([[-3.27, FLOOR + 0.01], [-3.27, 0.05], [-2.93, 0.045], [-2.86, 0.045], [-2.71, 0.06], [-2.78, FLOOR + 0.01]], -0.19, 0.19));
  for (const s of [-1, 1]) black.push(prism([[-3.28, -0.08], [-3.27, 0.075], [-3.1, 0.09], [-2.92, 0.12], [-2.82, 0.3], [-2.755, 0.325], [-2.66, 0.13], [-2.76, -0.14]], s > 0 ? 0.2 : -0.23, s > 0 ? 0.23 : -0.2, 0.004));
  olive.push(prism([[-3.29, 0.05], [-3.27, 0.1], [-3.1, 0.085], [-2.94, 0.075], [-2.92, 0.04]], -0.185, 0.185, 0.012));
  yellow.push(prism([[-3.292, 0.045], [-3.284, 0.082], [-3.1, 0.068], [-3.1, 0.045]], -0.192, 0.192, 0.006));
  // the back cushion, the frame behind it
  olive.push(prism([[-2.752, 0.53], [-2.722, 0.532], [-2.86, 0.3], [-2.87, 0.06], [-2.93, 0.06], [-2.925, 0.2]], -0.185, 0.185, 0.012));
  black.push(prism([[-2.66, 0.55], [-2.56, 0.52], [-2.76, 0.05], [-2.86, 0.05]], -0.15, 0.15));
  // the headbox: two tall side plates, the pad between them, the lid falling aft
  const H: P2[] = [[-2.589, 0.972], [-2.384, 0.883], [-2.305, 0.862], [-2.367, 0.65], [-2.494, 0.575], [-2.66, 0.586], [-2.702, 0.69], [-2.625, 0.93]];
  for (const s of [-1, 1]) black.push(prism(H, s > 0 ? 0.142 : -0.156, s > 0 ? 0.156 : -0.142, 0.003));
  black.push(prism([[-2.6, 0.955], [-2.39, 0.868], [-2.4, 0.66], [-2.5, 0.585], [-2.65, 0.592], [-2.62, 0.9]], -0.142, 0.142, 0.002));
  cloth.push(prism([[-2.645, 0.93], [-2.612, 0.958], [-2.57, 0.94], [-2.63, 0.61], [-2.69, 0.585], [-2.735, 0.61], [-2.73, 0.7]], -0.13, 0.13, 0.014));
  hood.push(prism([[-2.598, 0.97], [-2.585, 0.982], [-2.565, 0.976], [-2.385, 0.892], [-2.388, 0.884]], -0.174, 0.174, 0.002));
  // the fittings on the lid: the drogue's cap, its pipe, a red cap; the tubes up the back with their collars and hoses
  black.push(cyl([0.03, 0.9, -2.43], [0.03, 0.935, -2.415], 0.032, 22, 0.024), cyl([0.03, 0.912, -2.405], [0.13, 0.905, -2.4], 0.015, 14), cyl([-0.02, 0.902, -2.35], [-0.02, 0.9, -2.31], 0.018, 16));
  red.push(cyl([0.03, 0.895, -2.31], [0.03, 0.88, -2.3], 0.012, 14));
  const back = (y: number) => -2.695 + (y - 0.026) * 0.468;
  for (const s of [-1, 1]) {
    black.push(cyl([s * 0.14, 0.05, back(0.05) - 0.03], [s * 0.14, 0.86, back(0.86) - 0.03], 0.024, 18), bar([s * 0.085, 0.03, back(0.03) - 0.01], [s * 0.085, 0.84, back(0.84) - 0.01], 0.04, 0.03));
    for (const y of [0.42, 0.6, 0.75]) metal.push(cyl([s * 0.14, y, back(y) - 0.03], [s * 0.14, y + 0.024, back(y + 0.024) - 0.03], 0.03, 18));
    // a round unit at each shoulder, a box above it
    black.push(cyl([s * 0.17, 0.5, -2.575], [s * 0.212, 0.5, -2.575], 0.04, 24), box(s * 0.168, 0.545, -2.53, 0.03, 0.05, 0.08, 0.006), box(s * 0.166, 0.66, -2.34, 0.03, 0.07, 0.05, 0.006));
    metal.push(cyl([s * 0.21, 0.5, -2.575], [s * 0.217, 0.5, -2.575], 0.022, 18));
    // the two labels on each side plate, red with a white line
    const tag = (z: number, y: number) => { const n = s > 0 ? face([0.1572, y - 0.018, z + 0.055], [0.1572, y - 0.018 + 0.024, z - 0.055], [0.1572, y + 0.018 + 0.024, z - 0.055], [0.1572, y + 0.018, z + 0.055]) : face([-0.1572, y - 0.018 + 0.024, z - 0.055], [-0.1572, y - 0.018, z + 0.055], [-0.1572, y + 0.018, z + 0.055], [-0.1572, y + 0.018 + 0.024, z - 0.055]); red.push(flat(n, 0, 1, 0, 1, 0.0005)); white.push(flat(n, 0.1, 0.72, 0.4, 0.6, 0.0011)); return n; };
    tag(-2.578, 0.722);
    { const n = tag(-2.592, 0.676); for (let k = 0; k < 3; k++) yellow.push(flat(n, 0.76 + k * 0.07, 0.8 + k * 0.07, 0.15, 0.85, 0.0012)); }
    // the straps: over the pad, down to their buckles, on beside the cushion
    strap.push(bar([s * 0.096, 0.965, -2.6], [s * 0.096, 0.935, -2.652], 0.045, 0.004), bar([s * 0.096, 0.935, -2.652], [s * 0.096, 0.69, -2.738], 0.045, 0.004), bar([s * 0.096, 0.69, -2.738], [s * 0.1, 0.56, -2.735], 0.045, 0.004), bar([s * 0.14, 0.69, -2.7], [s * 0.165, 0.5, -2.74], 0.03, 0.004), bar([s * 0.12, 0.33, -2.895], [s * 0.1, 0.1, -2.96], 0.04, 0.005));
    olive.push(bar([s * 0.115, 0.55, -2.76], [s * 0.125, 0.33, -2.9], 0.045, 0.012));
    red.push(bar([s * 0.119, 0.465, -2.823], [s * 0.121, 0.435, -2.842], 0.06, 0.018));
    metal.push(box(s * 0.1, 0.55, -2.755, 0.05, 0.03, 0.012, 0.003, 0.4), box(s * 0.12, 0.33, -2.905, 0.05, 0.03, 0.01, 0.003, 0.4));
    black.push(pipe([[s * 0.17, 0.86, -2.33], [s * 0.185, 0.78, -2.38], [s * 0.185, 0.66, -2.45], [s * 0.18, 0.55, -2.5]], 0.0075, 20));
  }
  // the firing handle's loop between the knees, the bottle low on the left
  for (let k = 0; k < 12; k++) { const q = (t: number): P3 => { const a = -0.45 * Math.PI + t * 1.9 * Math.PI; return [Math.cos(a) * 0.05, 0.125 + Math.sin(a) * 0.036, -3.27 + Math.sin(a) * 0.03]; }; (k % 3 === 2 ? black : yellow).push(cyl(q(k / 12), q((k + 1) / 12), 0.0075, 10)); }
  metal.push(cyl([-0.17, 0.02, -2.72], [-0.17, 0.16, -2.65], 0.035, 20), cyl([-0.17, 0.16, -2.65], [-0.17, 0.185, -2.638], 0.03, 18, 0.012));
}

export function buildCockpitGripen(v: AirframeVisual): void {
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
  inside(l.hood, mat(0x33363a, 0.84, 0.04, true), 'cockpit-hood');
  inside(l.black, mat(0x1e2022, 0.72, 0.08, true), 'cockpit-black');
  inside(l.pale, mat(0x7d8a96, 0.6, 0.1, true), 'cockpit-pale');
  inside(l.tub, mat(0x3d4348, 0.75, 0.06, true), 'cockpit-tub');
  inside(l.white, mat(0xb4babd, 0.55, 0.05, true), 'cockpit-white');
  inside(l.metal, mat(0x52595e, 0.5, 0.35, true), 'cockpit-metal');
  inside(l.cloth, mat(0x222120, 0.94, 0, true), 'seat-cloth');
  inside(l.olive, mat(0x474a37, 0.94, 0, true), 'seat-cushions');
  inside(l.strap, mat(0x927a50, 0.88, 0, true), 'seat-straps');
  inside(l.yellow, mat(0xc09a2a, 0.6, 0.05, true), 'cockpit-yellow');
  inside(l.red, mat(0xa02a24, 0.6, 0.05, true), 'cockpit-red');
  inside(l.green, new THREE.MeshBasicMaterial({ color: 0x5b8a4a }), 'cockpit-keys');
  inside(l.screen, mat(0x07090b, 0.2, 0.1), 'cockpit-screens');
  inside(l.lines, new THREE.MeshBasicMaterial({ color: 0x7fb6a4 }), 'cockpit-lines');
  inside(l.blue, new THREE.MeshBasicMaterial({ color: 0x122536 }), 'cockpit-pages');
  inside(l.mirror, mat(0xdfe3e5, 0.16, 0.6), 'cockpit-mirrors');
  inside(l.cord, mat(0xaeb8b8, 0.6, 0, true), 'canopy-cord');
  inside(l.glass, partMaterials().glass, 'hud-glass');
}
