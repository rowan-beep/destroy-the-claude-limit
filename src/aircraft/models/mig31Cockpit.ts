// The MiG-31BM's two cockpits as seen from outside through the windows: turquoise walls and panels with black instruments, the head-up display with
// its control box over the front panel, two screens among the round dials in front and three in the rear, the K-36 seats (built as the
// Su-35's: they look alike from outside), the wall between the two, the hoods' turquoise inside, the front hood's periscope and the rear one's folded one.
// Where they are: the hoods and windows from our own skin; the box, the seats and the periscopes from the photograph from the side named in
// mig31Shape.ts; what is on the panels from the photographs "Cockpit of Mikoyan-Gurevich MiG-31 (2) ... (8).jpg" on Wikimedia Commons.
// GUESS: those show the older jet, so where the BM's rear screens stand is a guess; the consoles and what is on them are by eye. No words are written on them.
// From the seat these parts are hidden: cockpit.ts builds that view.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, strip } from './kit';
import { bar } from './f15exCockpit';
import { box, cyl, pipe, shell, flank, prism, face, flat, slab, knob, sheet, Face } from './f35aCockpit';
import { partMaterials } from './parts';
import { seat } from './su35Cockpit';
import { hoodX, upY } from './mig31Shape';

type G = THREE.BufferGeometry[];
const NAMES = ['teal', 'black', 'pale', 'white', 'metal', 'cloth', 'strap', 'yellow', 'red', 'screen', 'green', 'amber', 'glass'] as const;
type Lists = Record<(typeof NAMES)[number], G>;
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** where the two crewmen's eyes are */
export const EYES = [new THREE.Vector3(0, 1.2, -5.93), new THREE.Vector3(0, 1.17, -4.58)] as const;
/** the sill of the windows, the floors, the wall between the cockpits, the one behind the rear seat, where the front one ends ahead */
const SILL = 0.985, WALL = -5.5, BACK = -3.98, NOSE = -7.6;
/** half the width inside the hoods at height y */
const wide = (z: number, y = SILL) => Math.max(0.004, hoodX(y, z) - 0.018);

/** a round dial: its black case, the pale ring, a few marks and the needle */
function dial(l: Lists, f: Face, x: number, y: number, r: number, a: number): void {
  l.black.push(knob(f, x, y, r, 0.012, r * 0.97));
  const p = (q: number, t: number): P3 => f(x + Math.cos(t) * q, y + Math.sin(t) * q, 0.0135);
  for (let k = 0; k < 8; k++) { const t = (k / 8) * Math.PI * 2; l.white.push(bar(p(r * 0.72, t), p(r * 0.88, t), 0.0022, 0.0006)); }
  l.white.push(bar(p(0, a), p(r * 0.66, a), 0.0028, 0.0008));
}

/** one cockpit, its middle the crewman's eyes `e`; everything but the walls */
function office(l: Lists, e: THREE.Vector3, rear: boolean): void {
  const Y = (y: number) => e.y + y, Z = (z: number) => e.z + z, W = rear ? 0.36 : 0.345, top = rear ? -0.17 : -0.235, foot = -0.76;
  // --- the panel, leaning back a little
  const plane = face([-W, Y(foot), Z(-0.52)], [W, Y(foot), Z(-0.52)], [W, Y(top), Z(-0.6)], [-W, Y(top), Z(-0.6)]), p: Face = (x, y, h = 0) => plane((x + W) / (2 * W), (y - foot) / (top - foot), h);
  l.teal.push(slab(p, -W, W, foot + 0.12, top, -0.02, 0));
  const screen = (x: number, y: number, w: number, h: number) => {
    l.black.push(slab(p, x - w - 0.016, x + w + 0.016, y - h - 0.018, y + h + 0.018, 0, 0.022));
    l.screen.push(flat(p, x - w, x + w, y - h, y + h, 0.0225));
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) l.white.push(slab(p, x - w * 0.8 + k * w * 0.4 - 0.006, x - w * 0.8 + k * w * 0.4 + 0.006, y + s * (h + 0.009) - 0.004, y + s * (h + 0.009) + 0.004, 0.022, 0.025));
    // (a map's lines)
    for (const [a, b, c, d] of [[-0.7, -0.5, 0.1, 0.2], [0.1, 0.2, 0.75, 0.05], [-0.2, 0.7, 0.1, 0.2], [-0.6, 0.3, -0.3, 0.45]]) l.green.push(bar(p(x + a * w, y + b * h, 0.0235), p(x + c * w, y + d * h, 0.0235), 0.0022, 0.0004));
  };
  if (rear) {
    for (const x of [-0.17, 0.17]) screen(x, -0.33, 0.085, 0.11);
    screen(0, -0.6, 0.085, 0.09);
    for (const [x, y, r, a] of [[-0.3, -0.27, 0.03, 0.6], [-0.3, -0.36, 0.03, 2.2], [0.3, -0.27, 0.03, 1.2], [0.3, -0.36, 0.03, 4.1], [-0.2, -0.56, 0.036, 2.8], [0.2, -0.56, 0.036, 0.3]]) dial(l, p, x, y, r, a);
  } else {
    // (as in the seat's own view: the two screens low in the middle, dials above them and at the sides)
    for (const x of [-0.098, 0.098]) screen(x, -0.51, 0.074, 0.074);
    for (const [x, y, r, a] of [[-0.29, -0.32, 0.038, 0.8], [-0.195, -0.325, 0.044, 2.0], [-0.09, -0.345, 0.046, 1.6], [0.02, -0.345, 0.046, 1.4], [-0.27, -0.42, 0.036, 3.4], [-0.27, -0.51, 0.036, 2.6], [0.125, -0.325, 0.034, 0.4], [0.21, -0.325, 0.034, 2.4], [0.295, -0.325, 0.034, 1.1], [0.25, -0.41, 0.034, 5.0], [0.25, -0.49, 0.034, 0.9]]) dial(l, p, x, y, r, a);
  }
  for (let k = 0; k < 9; k++) { const x = -0.3 + k * 0.075; (k % 4 === 1 ? l.red : k % 2 ? l.metal : l.white).push(knob(p, x, foot + 0.15, 0.006, 0.014)); }

  // --- the coaming over it, black, bent down to the sides
  const C: P2[] = [[0, top + 0.02], [W * 0.5, top + 0.018], [W * 0.85, top - 0.002], [W * 1.05, top - 0.04]];
  const row = (z: number) => C.map(([x, y]): P3 => [Math.min(x, wide(Z(z), Y(y)) - 0.006), Math.min(Y(y), upY(0, Z(z)) - 0.05), Z(z)]);
  l.black.push(shell([-0.95, -0.8, -0.65, -0.53].map(row)), shell([row(-0.53), row(-0.53).map(([x, y, z]): P3 => [x * 0.99, y - 0.025, z - 0.004])]));

  if (!rear) {
    // --- the head-up display: the box with its switches at the pilot's eyes, the projector ahead of it, the slanted plate between two arms
    const q = face([-0.128, Y(-0.215), Z(-0.49)], [0.128, Y(-0.215), Z(-0.49)], [0.128, Y(-0.075), Z(-0.515)], [-0.128, Y(-0.075), Z(-0.515)]);
    l.black.push(prism([[Z(-0.49), Y(-0.225)], [Z(-0.515), Y(-0.07)], [Z(-0.72), Y(-0.07)], [Z(-0.8), Y(-0.12)], [Z(-0.8), Y(-0.225)]], -0.132, 0.132, 0.006));
    l.amber.push(flat(q, 0.32, 0.7, 0.72, 0.86, 0.002));
    for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) ((r * 3 + k) % 5 ? l.metal : l.white).push(knob(q, 0.1 + k * 0.133, 0.14 + r * 0.19, 0.0065, 0.013));
    for (let k = 0; k < 8; k++) (k === 4 ? l.red : l.white).push(slab(q, 0.06 + k * 0.11, 0.15 + k * 0.11, -0.2, -0.04, 0, 0.004));
    l.black.push(box(0, Y(-0.18), Z(-0.95), 0.19, 0.09, 0.3, 0.01), cyl([0, Y(-0.15), Z(-0.93)], [0, Y(-0.1), Z(-0.88)], 0.062, 24, 0.056));
    const a: P3 = [-0.088, Y(-0.09), Z(-0.92)], b: P3 = [0.088, Y(-0.09), Z(-0.92)], c: P3 = [0.074, Y(0.05), Z(-0.77)], d: P3 = [-0.074, Y(0.05), Z(-0.77)];
    l.glass.push(flat(face(a, b, c, d), 0, 1, 0, 1, 0));
    for (const s of [-1, 1]) l.black.push(bar([s * 0.096, Y(-0.16), Z(-0.95)], [s * 0.084, Y(0.02), Z(-0.79)], 0.026, 0.006), bar([s * 0.105, Y(-0.12), Z(-0.78)], [s * 0.086, Y(0.0), Z(-0.8)], 0.014, 0.006));
  }

  // --- the consoles, the walls above them, the sill with its handle, a pipe
  const y0 = -0.47, Zs = [-0.62, -0.5, -0.4, -0.2, 0, 0.2, 0.34];
  for (const s of [-1, 1]) {
    const x0 = 0.262, x1 = (z: number) => wide(Z(z)) - 0.012, f: Face = s > 0 ? face([x0, Y(y0), Z(0.2)], [x1(0.2), Y(y0), Z(0.2)], [x1(-0.5), Y(y0), Z(-0.5)], [x0, Y(y0), Z(-0.5)]) : face([-x1(0.2), Y(y0), Z(0.2)], [-x0, Y(y0), Z(0.2)], [-x0, Y(y0), Z(-0.5)], [-x1(-0.5), Y(y0), Z(-0.5)]);
    l.teal.push(flank(s, Zs.map((z) => [[x0, Y(-1.02), Z(z)], [x0, Y(y0), Z(z)], [x1(z), Y(y0) + 0.002, Z(z)], [x1(z) + 0.01, SILL - 0.03, Z(z)], [wide(Z(z)) - 0.03, SILL, Z(z)], [wide(Z(z)) + 0.008, SILL + 0.004, Z(z)]] as P3[])));
    for (const [v, h] of [[0.03, 0.2], [0.27, 0.22], [0.53, 0.16], [0.73, 0.24]]) l.black.push(slab(f, 0.08, 0.92, v, v + h, 0, 0.005));
    for (let r = 0; r < 9; r++) for (let k = 0; k < 3; k++) { const n = (r * 5 + k * 3 + (s > 0 ? 1 : 0)) % 7; if (n === 3) continue; const u = 0.22 + k * 0.28, w = 0.07 + r * 0.1; (n === 1 ? l.red : n === 5 ? l.yellow : n % 2 ? l.white : l.metal).push(knob(f, u, w, 0.007, 0.016)); }
    // (a row of switches on the wall; the red handle under the sill)
    const g = (z: number, y: number): P3 => [s * (x1(z) + 0.002), Y(y), Z(z)];
    l.black.push(box(s * (x1(-0.3) - 0.006), Y(-0.33), Z(-0.3), 0.02, 0.1, 0.24, 0.004));
    for (let k = 0; k < 7; k++) { const b = g(-0.39 + k * 0.03, -0.32); l.white.push(cyl([b[0] - s * 0.016, b[1], b[2]], [b[0] - s * 0.032, b[1] + 0.006, b[2]], 0.004, 8)); }
    if (s > 0) l.red.push(box(s * (wide(Z(-0.15)) - 0.034), SILL - 0.02, Z(-0.15), 0.014, 0.018, 0.13, 0.005));
    l.metal.push(pipe([g(-0.45, -0.25), g(-0.2, -0.26), g(0.05, -0.255), g(0.3, -0.27)].map(([x, y, z]): P3 => [x - s * 0.012, y, z]), 0.007, 16));
    // the pedals
    if (!rear) l.metal.push(box(s * 0.13, Y(-0.86), Z(-0.98), 0.1, 0.14, 0.02, 0.004, -0.35), bar([s * 0.13, Y(-0.92), Z(-0.96)], [s * 0.13, Y(-1.0), Z(-0.78)], 0.03, 0.012));
    if (s < 0 && !rear) { l.black.push(box(-0.32, Y(y0) + 0.014, Z(-0.2), 0.08, 0.028, 0.22, 0.008)); for (const k of [0, 1]) l.pale.push(box(-0.302 - k * 0.038, Y(y0) + 0.095, Z(-0.21), 0.032, 0.05, 0.08, 0.012, 0.2)), l.metal.push(bar([-0.302 - k * 0.038, Y(y0) + 0.02, Z(-0.18)], [-0.302 - k * 0.038, Y(y0) + 0.08, Z(-0.2)], 0.02, 0.01)); }
  }
  // --- the K-36
  const q = { black: [] as G, metal: [] as G, cloth: [] as G, strap: [] as G, red: [] as G, white: [] as G, yellow: [] as G };
  seat(q);
  // (the Su-35's seat stands with the pilot's eyes at 1.38, -6.95)
  for (const [k, gs] of Object.entries(q)) for (const g of gs) l[k as keyof Lists].push(g.translate(0, e.y - 1.395, e.z + 6.95));
}

/** what closes the two rooms: floors, the shelf under the windscreen, the wall between the cockpits, the one at the rear; the hoods' ribs */
function rooms(l: Lists): void {
  const floor = (z0: number, z1: number, y: number) => l.teal.push(shell([[[0, y, z0], [0.41, y, z0]], [[0, y, z1], [0.41, y, z1]]] as P3[][]));
  floor(-7.1, WALL, 0.185);
  floor(WALL, BACK, 0.182);
  l.black.push(shell([[[0, 0.96, -6.88], [wide(-6.88, 0.94), 0.94, -6.88]], [[0, 0.7, -7.1], [0.3, 0.7, -7.1]], [[0, 0.185, -7.1], [0.41, 0.185, -7.1]]] as P3[][]));
  l.black.push(shell([NOSE, -7.55, -7.4, -7.2, -7, -6.8, -6.62, -6.45].map((z) => { const y = Math.min(0.955, upY(0, z) - (z < -7.45 ? 0.012 : 0.035)); return [[0, y, z], [wide(z, y - 0.01) * 0.6, y, z], [wide(z, y - 0.03) + 0.01, y - 0.012, z]] as P3[]; })));
  // (a low wall between the seats with a frame over it; the rear one goes up to the hood)
  l.teal.push(shell(range(6, (i) => { const y = 0.18 + (0.99 - 0.18) * (i / 5); return [[0, y, WALL], [y < 0.9 ? 0.41 : wide(WALL, y) + 0.01, y, WALL]] as P3[]; })));
  l.teal.push(shell(range(16, (i) => { const y = 0.18 + (upY(0, BACK) - 0.012 - 0.18) * Math.sin((i / 15) * (Math.PI / 2)); return [[0, y, BACK], [y < 0.9 ? 0.41 : wide(BACK, y) + 0.006, y, BACK]] as P3[]; })));
  for (const s of [-1, 1]) {
    l.metal.push(bar([s * 0.2, 0.98, WALL + 0.01], [s * 0.15, 1.36, WALL + 0.02], 0.03, 0.008), cyl([s * 0.3, 0.98, WALL + 0.02], [s * 0.26, 1.26, WALL - 0.02], 0.012, 12));
    l.teal.push(flank(s, [-7.1, -6.8, -6.5].map((z) => [[Math.min(0.41, wide(z)), 0.18, z], [wide(z) + 0.004, SILL, z]] as P3[])));
  }
  l.black.push(box(0, 1.03, WALL + 0.06, 0.3, 0.1, 0.1, 0.01), box(0.12, 1.02, BACK - 0.1, 0.2, 0.12, 0.16, 0.012), box(-0.16, 1.0, BACK - 0.08, 0.16, 0.09, 0.12, 0.01));
  // ribs across the hoods' inside, with a rubber seal at each end
  const rib = (z: number, w: number, h: number, to: G) => {
    const y1 = upY(0, z) - 0.014, arc = (d: number, k: number) => range(25, (i): P3 => { const a = (i / 24) * (Math.PI / 2), y = SILL + (y1 - d - SILL) * Math.sin(a); return [i === 24 ? 0 : Math.max(0, wide(z, Math.min(y, y1 - 0.002)) - d * Math.cos(a)), y, z + k]; });
    const line = (d: number, k: number) => { const a = arc(d, k); return [...a, ...a.slice(0, -1).reverse().map(([x, y, q]): P3 => [-x, y, q])]; };
    to.push(sheet([line(-0.004, -w), line(h, -w), line(h, w), line(-0.004, w)]));
  };
  for (const z of [-5.68, -4.92]) rib(z, 0.028, 0.03, l.teal);
  for (const z of [-6.44, -5.62, -4.98, -4.3]) rib(z, 0.012, 0.018, l.black);
}

/** the two periscopes on top of the hoods: the front one always up, its glass to the rear; the rear one folded flat */
export function periscopes(): { skin: G; glass: G; dark: G } {
  const y = (z: number) => upY(0, z), row = (z0: number, z1: number, h: number, w0: number, w1: number): P3[] => ([[w0, z1], [w1, z0 + 0.35 * (z1 - z0)], [w1 * 0.35, z0], [-w1 * 0.35, z0], [-w1, z0 + 0.35 * (z1 - z0)], [-w0, z1]] as P2[]).map(([x, z]): P3 => [x, y(z) + h, z]);
  // (rows from the foot up: its front leans back, its rear face stands nearly upright)
  const rows: P3[][] = ([[-6.53, -6.262, -0.02, 0.058, 0.05], [-6.505, -6.262, 0.03, 0.056, 0.046], [-6.44, -6.265, 0.11, 0.05, 0.036], [-6.4, -6.268, 0.138, 0.045, 0.028], [-6.38, -6.275, 0.147, 0.034, 0.018]] as [number, number, number, number, number][]).map((r) => row(...r)), top = rows[rows.length - 1], loop = rows.map((r) => [...r, r[0]]), cap = top.map(([x, h, z]): P3 => [x * 0.05, h + 0.002, -6.33 + (z + 6.33) * 0.05]);
  const body = sheet([...loop, [...cap, cap[0]]].reverse());
  const f = face([-0.043, y(-6.262) + 0.022, -6.2615], [0.043, y(-6.262) + 0.022, -6.2615], [0.036, y(-6.262) + 0.118, -6.2655], [-0.036, y(-6.262) + 0.118, -6.2655]);
  // the folded one: a long low lid
  const H: P2[] = [[-5.06, -0.004], [-5.0, 0.008], [-4.9, 0.03], [-4.8, 0.044], [-4.72, 0.045], [-4.6, 0.036], [-4.4, 0.022], [-4.1, 0.014], [-3.9, 0.008], [-3.84, -0.004]];
  const lid = sheet([...H].reverse().map(([z, h]) => { const w = 0.062; return ([[w + 0.006, -0.02], [w, h * 0.7], [w * 0.75, h], [0, h + 0.002], [-w * 0.75, h], [-w, h * 0.7], [-w - 0.006, -0.02]] as P2[]).map(([x, d]): P3 => [x, upY(Math.abs(x), z) + d, z]); }));
  return { skin: [body, lid], glass: [flat(f, 0, 1, 0, 1, 0.001)], dark: [slab(f, -0.08, 1.08, -0.07, 1.06, -0.004, 0.0005)] };
}

export function buildCockpitMig31(v: AirframeVisual, hood: THREE.BufferGeometry): void {
  const l = Object.fromEntries(NAMES.map((n) => [n, []])) as unknown as Lists;
  office(l, EYES[0], false);
  office(l, EYES[1], true);
  rooms(l);
  const inside = (g: G, m: THREE.Material, name: string) => {
    if (!g.length) return;
    const o = v.addMesh(join(g.map((q) => strip(q))), m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  const mat = (color: number, roughness: number, metalness = 0.05, both = false) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: both ? THREE.DoubleSide : THREE.FrontSide });
  const teal = mat(0x3a978c, 0.66, 0.04, true);
  inside(l.teal, teal, 'cockpit-tub');
  // (the hoods' own inside stays when the pilot's view is up: it frames the windows)
  v.addMesh(hood, teal).name = 'hood-inside';
  inside(l.black, mat(0x1f2223, 0.66, 0.08, true), 'cockpit-black');
  inside(l.pale, mat(0xb8b3a2, 0.6), 'cockpit-pale');
  inside(l.white, mat(0xc4c8c8, 0.55), 'cockpit-white');
  inside(l.metal, mat(0x858b8c, 0.42, 0.45), 'cockpit-metal');
  inside(l.cloth, mat(0x2e302c, 0.94, 0, true), 'seat-cloth');
  inside(l.strap, mat(0x7c7e80, 0.85, 0, true), 'seat-straps');
  inside(l.yellow, mat(0xd2b73c, 0.6), 'cockpit-yellow');
  inside(l.red, mat(0xb0261d, 0.55), 'cockpit-red');
  inside(l.screen, mat(0x07090b, 0.2, 0.1), 'cockpit-screens');
  inside(l.green, new THREE.MeshBasicMaterial({ color: 0x4f9a56 }), 'cockpit-lines');
  inside(l.amber, mat(0x3a2f1c, 0.3), 'cockpit-screens');
  inside(l.glass, partMaterials().glass, 'hud-glass');
}
