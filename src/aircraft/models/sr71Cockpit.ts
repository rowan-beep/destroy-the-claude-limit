// The SR-71A's two cockpits as seen from outside through its windows: blue-grey walls, black panels packed with round dials (there are no screens in front),
// the two standby instruments up in the windscreen's corner, the consoles with their rows of switches, the reconnaissance systems officer's radar scope and
// map viewer in the rear, the Lockheed seats, and the bolts with their red sealant round the front windows.
// Where they are: the hoods and the windows from our own skin; what is on the panels from the photographs of the Air Force Museum's 61-7976 ("... cockpit, forward view",
// "forward cockpit, left side", "... right side"). GUESS: the rear cockpit, of which there is no free photograph, and where the crew's eyes are along the jet.
// From the seat these parts are hidden: cockpit.ts builds that view.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, strip } from './kit';
import { bar } from './f15exCockpit';
import { box, cyl, pipe, shell, flank, prism, face, flat, slab, knob, sheet, Face } from './f35aCockpit';
import { hoodX, paneZ, skinY, TAIL, WINDOWS } from './sr71Shape';

type G = THREE.BufferGeometry[];
const NAMES = ['blue', 'black', 'white', 'metal', 'cloth', 'strap', 'yellow', 'red', 'seal', 'hood', 'screen', 'green', 'glass'] as const;
type Lists = Record<(typeof NAMES)[number], G>;
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** where the two crewmen's eyes are */
export const EYES = [new THREE.Vector3(0, 1.055, -26.48 + TAIL), new THREE.Vector3(0, 1.06, -24.88 + TAIL)] as const;
/** the sill under the windows; the wall between the cockpits and the one behind the rear seat */
const SILL = 0.79, WALL = -25.78 + TAIL, BACK = -24.12 + TAIL;
/** half the width inside the hoods at height y */
const wide = (z: number, y = SILL) => Math.max(0.01, hoodX(y, z) - 0.018);

/** a round dial: its black case, the pale ring, a few marks and the needle */
function dial(l: Lists, f: Face, x: number, y: number, r: number, a: number): void {
  l.metal.push(knob(f, x, y, r * 1.08, 0.006, r * 1.06));
  l.black.push(knob(f, x, y, r, 0.012, r * 0.97));
  const p = (q: number, t: number): P3 => f(x + Math.cos(t) * q, y + Math.sin(t) * q, 0.0135);
  for (let k = 0; k < 8; k++) { const t = (k / 8) * Math.PI * 2; l.white.push(bar(p(r * 0.72, t), p(r * 0.88, t), 0.002, 0.0006)); }
  l.white.push(bar(p(0, a), p(r * 0.66, a), 0.0026, 0.0008));
}
/** the same everywhere, but never twice: a number 0 .. 1 for each place */
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/** the seat, the Lockheed C-2's shape: a flat headrest between two ears, the tall black back with the parachute, the pan with the D ring at its front */
function seat(l: Lists, e: THREE.Vector3): void {
  const X = (g: THREE.BufferGeometry) => g.rotateX(0.16).translate(0, e.y, e.z), at = (to: G, ...g: G) => to.push(...g.map(X));
  at(l.black, box(0, -0.5, 0.35, 0.44, 0.86, 0.06, 0.02), box(0, 0.03, 0.33, 0.25, 0.2, 0.08, 0.02), box(0, -0.9, 0.1, 0.45, 0.14, 0.44, 0.03));
  at(l.cloth, box(0, 0.035, 0.275, 0.19, 0.16, 0.05, 0.02), box(0, -0.42, 0.29, 0.34, 0.5, 0.09, 0.035), box(0, -0.81, 0.08, 0.38, 0.06, 0.4, 0.025));
  for (const s of [-1, 1]) {
    at(l.black, box(s * 0.145, 0.03, 0.28, 0.022, 0.19, 0.17, 0.008), box(s * 0.235, -0.8, 0.06, 0.035, 0.2, 0.4, 0.012));
    at(l.metal, cyl([s * 0.19, -0.95, 0.4], [s * 0.19, 0.12, 0.4], 0.018, 12), box(s * 0.19, 0.13, 0.4, 0.05, 0.025, 0.06, 0.005));
    at(l.strap, bar([s * 0.08, -0.1, 0.27], [s * 0.1, -0.45, 0.22], 0.045, 0.006), bar([s * 0.1, -0.45, 0.22], [s * 0.07, -0.76, 0.06], 0.045, 0.006));
  }
  at(l.yellow, pipe([[-0.045, -0.79, -0.13], [-0.05, -0.74, -0.15], [0, -0.71, -0.155], [0.05, -0.74, -0.15], [0.045, -0.79, -0.13]], 0.011, 20));
  at(l.red, box(0, 0.155, 0.33, 0.09, 0.02, 0.05, 0.005));
}

/** one cockpit, its middle the crewman's eyes `e`; everything but the walls */
function office(l: Lists, e: THREE.Vector3, rear: boolean): void {
  const Y = (y: number) => e.y + y, Z = (z: number) => e.z + z, W = 0.285, top = -0.255, foot = -0.8;
  // --- the panel, leaning back a little; its two wings turn in towards the crewman
  const plane = face([-W, Y(foot), Z(-0.54)], [W, Y(foot), Z(-0.54)], [W, Y(top), Z(-0.61)], [-W, Y(top), Z(-0.61)]), p: Face = (x, y, h = 0) => plane((x + W) / (2 * W), (y - foot) / (top - foot), h);
  // (its upper corners cut, as the windscreen comes in there)
  l.black.push(slab(p, -W, W, foot + 0.16, -0.315, -0.02, 0), slab(face(p(-W, -0.315), p(W, -0.315), p(W - 0.07, top), p(0.07 - W, top)), 0, 1, 0, 1, -0.02, 0));
  const wing = (s: number): Face => { const a: P3 = [s * (W + 0.004), Y(-0.69), Z(-0.55)], b: P3 = [s * 0.43, Y(-0.69), Z(-0.37)], c: P3 = [s * 0.41, Y(-0.4), Z(-0.41)], d: P3 = [s * (W + 0.004), Y(-0.325), Z(-0.602)]; return s > 0 ? face(a, b, c, d) : face(b, a, d, c); };
  for (const s of [-1, 1]) {
    const f = wing(s), u = (k: number) => (s > 0 ? k : 1 - k);
    l.black.push(slab(f, 0, 1, 0, 1, -0.012, 0));
    for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) { const h = hash(r * 7 + k * 3 + s * 11 + (rear ? 50 : 0)), q: P2 = [u(0.2 + k * 0.28), 0.14 + r * 0.17]; if (r > 2 && k === 1) continue; if (h > 0.55) l.white.push(knob(f, q[0], q[1], 0.006, 0.014)); else if (h > 0.25) l.metal.push(knob(f, q[0], q[1], 0.0075, 0.012)); else dialAt(l, f, q[0], q[1], h * 20); }
  }
  if (rear) {
    // the radar's round scope over the map viewer's square glass, dials round them
    l.black.push(knob(p, 0, -0.36, 0.088, 0.03, 0.082)); l.screen.push(knob(p, 0, -0.36, 0.07, 0.032, 0.07));
    for (const r of [0.025, 0.045, 0.062]) l.green.push(...range(20, (k) => { const a = (k / 20) * Math.PI * 2, b = ((k + 1) / 20) * Math.PI * 2; return bar(p(Math.cos(a) * r, -0.36 + Math.sin(a) * r, 0.0325), p(Math.cos(b) * r, -0.36 + Math.sin(b) * r, 0.0325), 0.0016, 0.0003); }));
    l.metal.push(slab(p, -0.095, 0.095, -0.63, -0.47, 0, 0.016)); l.screen.push(flat(p, -0.08, 0.08, -0.615, -0.485, 0.0165));
    for (const [x, y, r, a] of [[-0.14, -0.32, 0.036, 0.8], [-0.225, -0.32, 0.036, 2.2], [0.14, -0.32, 0.036, 1.5], [0.225, -0.32, 0.036, 4.1], [-0.14, -0.41, 0.032, 2.9], [-0.22, -0.41, 0.032, 0.2], [0.14, -0.41, 0.032, 5.1], [0.22, -0.41, 0.032, 3.3], [-0.17, -0.5, 0.03, 1.1], [0.17, -0.5, 0.03, 2.5], [-0.24, -0.5, 0.028, 3.8], [0.24, -0.5, 0.028, 0.9]]) dial(l, p, x, y, r, a);
  } else {
    // as in the photograph: the attitude indicator and the course indicator in the middle, the flight instruments round them, the engines' gauges in pairs at the right
    for (const [x, y, r, a] of [[0, -0.315, 0.05, 0], [0, -0.43, 0.045, 1.2], [-0.095, -0.32, 0.037, 2.1], [-0.175, -0.33, 0.03, 0.7], [0.09, -0.32, 0.037, 1.5], [0.09, -0.415, 0.035, 2.8], [-0.165, -0.43, 0.026, 3.4], [-0.095, -0.505, 0.03, 0.4], [-0.16, -0.505, 0.026, 1.9], [-0.22, -0.4, 0.028, 4.4], [-0.235, -0.48, 0.026, 2.6], [0.09, -0.505, 0.028, 5.2]]) dial(l, p, x, y, r, a);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 2; k++) dial(l, p, 0.165 + k * 0.06, -0.31 - r * 0.062, 0.0265, 2.2 + hash(r * 2 + k) * 1.2);
    l.white.push(slab(p, -0.013, 0.013, -0.27, -0.267, 0.012, 0.014)); l.red.push(slab(p, -0.245, -0.205, -0.345, -0.325, 0, 0.012), slab(p, -0.12, -0.085, -0.385, -0.37, 0, 0.01));
    l.metal.push(slab(p, -0.125, -0.07, -0.455, -0.39, 0, 0.01));
    // the two standby instruments, one over the other up in the windscreen's corner
    const u = face([-0.05, Y(-0.25), Z(-0.64)], [0.05, Y(-0.25), Z(-0.64)], [0.04, Y(-0.1), Z(-0.66)], [-0.04, Y(-0.1), Z(-0.66)]);
    l.black.push(slab(u, 0, 1, 0, 1, -0.05, 0));
    dial(l, (x, y, h) => u(0.5 + x * 11, 0.5 + y * 6.6, h), 0, 0, 0.034, 1.57);
  }
  for (let k = 0; k < 11; k++) { const x = -0.25 + k * 0.05; (k % 5 === 1 ? l.red : k % 2 ? l.metal : l.white).push(knob(p, x, foot + 0.2, 0.0055, 0.014)); }

  // --- the shelf over it, black, sloping away under the windscreen and down at its sides
  const X: P2[] = [[0, 0], [0.1, -0.002], [0.19, -0.012], [0.28, -0.035], [0.35, -0.075], [0.41, -0.13]];
  const row = (z: number) => X.map(([x, d]): P3 => { const s = Math.min(x, 0.44); return [s, Math.min(Y(top + 0.02) + d, skinY(Math.max(s, 0.001), Z(z), true) - 0.03 - 0.06 * s), Z(z)]; });
  l.black.push(shell((rear ? [-0.84, -0.7, -0.6, -0.56] : [-1.02, -0.9, -0.78, -0.66, -0.56]).map(row)), shell([row(-0.56), row(-0.56).map(([x, y, z]): P3 => [x * 0.99, y - 0.03, z - 0.006])]));

  // --- the consoles, the walls above them up to the sill
  const y0 = -0.5, Zs = [-0.66, -0.58, -0.5, -0.42, -0.35, -0.27, -0.2, -0.1, 0, 0.2, 0.42], out = 0.44;
  for (const s of [-1, 1]) {
    const x0 = 0.262, f: Face = s > 0 ? face([x0, Y(y0), Z(0.3)], [out, Y(y0), Z(0.3)], [out, Y(y0), Z(-0.4)], [x0, Y(y0), Z(-0.4)]) : face([-out, Y(y0), Z(0.3)], [-x0, Y(y0), Z(0.3)], [-x0, Y(y0), Z(-0.4)], [-out, Y(y0), Z(-0.4)]);
    l.blue.push(flank(s, Zs.map((z) => { const b = Math.max(0.1, wide(Z(z))), a = Math.min(skinY(Math.min(out + 0.045, b + 0.1), Z(z), true) - 0.04, 0.66); return [[x0, Y(-1.12), Z(z)], [x0, Y(y0), Z(z)], [out, Y(y0) + 0.002, Z(z)], [Math.min(out + 0.045, b + 0.1), a, Z(z)], [Math.min(out + 0.03, b - 0.012), Math.min(SILL, skinY(Math.min(out + 0.03, b - 0.012), Z(z), true) - 0.045), Z(z)]] as P3[]; })));
    for (const [v, h] of [[0.02, 0.28], [0.32, 0.16], [0.5, 0.22], [0.74, 0.24]]) l.black.push(slab(f, 0.06, 0.94, v, v + h, 0, 0.006));
    for (let r = 0; r < 14; r++) for (let k = 0; k < 4; k++) { const h = hash(r * 4 + k + s * 31 + (rear ? 97 : 0)), q: P2 = [0.17 + k * 0.22, 0.05 + r * 0.067]; if (h < 0.12) continue; (h < 0.2 ? l.red : h < 0.26 ? l.yellow : h < 0.7 ? l.white : l.metal).push(knob(f, q[0], q[1], h > 0.9 ? 0.011 : 0.006, 0.015)); }
    // the map lamp on its bent neck, the hose along the wall
    {
      const q = (x: number, y: number, z: number): P3 => [s * Math.min(x, wide(Z(z), Math.max(SILL, Y(y))) - 0.03), Y(y), Z(z)], [a, b] = [q(0.4, -0.3, 0.06), q(0.4, -0.32, 0.14)];
      l.metal.push(pipe([q(0.42, -0.4, -0.02), q(0.41, -0.33, -0.06), q(0.4, -0.29, 0), q(0.4, -0.3, 0.07)], 0.006, 18)); l.black.push(cyl(a, b, 0.018, 14)); l.red.push(cyl(b, [b[0], b[1] - 0.005, b[2] + 0.016], 0.017, 14));
    }
    if (!rear) l.metal.push(box(s * 0.12, Y(-0.92), Z(-1.0), 0.1, 0.14, 0.02, 0.004, -0.35), bar([s * 0.12, Y(-0.98), Z(-0.98)], [s * 0.12, Y(-1.08), Z(-0.8)], 0.03, 0.012));
    // the two throttles in their quadrant
    if (s < 0 && !rear) { l.metal.push(prism(range(13, (i): P2 => { const a = (i / 12) * Math.PI; return [Z(-0.2) - 0.1 * Math.cos(a), Y(y0) + 0.07 * Math.sin(a)]; }), -0.37, -0.29, 0.004)); for (const k of [0, 1]) l.black.push(box(-0.312 - k * 0.036, Y(y0) + 0.13, Z(-0.24), 0.03, 0.04, 0.075, 0.012, 0.2)), l.metal.push(bar([-0.312 - k * 0.036, Y(y0) + 0.05, Z(-0.2)], [-0.312 - k * 0.036, Y(y0) + 0.12, Z(-0.235)], 0.016, 0.01)); }
  }
  seat(l, e);
}
const dialAt = (l: Lists, f: Face, u: number, v: number, a: number) => { const k = 0.019; l.metal.push(knob(f, u, v, k * 1.1, 0.006, k * 1.06)); l.black.push(knob(f, u, v, k, 0.012, k * 0.97)); const c = f(u, v, 0.0135), q = f(u + Math.cos(a) * 0.05, v + Math.sin(a) * 0.03, 0.0135); l.white.push(bar(c, q, 0.0022, 0.0006)); };

/** a wall across the whole body at z */
const across = (z: number): THREE.BufferGeometry => shell(range(17, (i) => { const a = (i / 16) * (Math.PI / 2), T = skinY(0, z, true) - 0.016, y = -0.09 + (T + 0.09) * Math.sin(a); return [[0, y, z], [y < SILL - 0.06 ? 0.49 : Math.min(0.49, wide(z, Math.min(y, T - 0.002)) + 0.004), y, z]] as P3[]; }));

/** what closes the two rooms: floors, the walls across; the bolts round the front windows, the handles */
function rooms(l: Lists): void {
  const floor = (z0: number, z1: number) => l.blue.push(shell([[[0, -0.08, z0], [0.5, -0.08, z0]], [[0, -0.08, z1], [0.5, -0.08, z1]]] as P3[][]));
  floor(-27.75 + TAIL, WALL); floor(WALL, BACK);
  l.blue.push(across(BACK));
  // (the wall ahead of the pilot's feet closes the nose right up to the skin; a shelf runs back from it to the panel)
  const nose = -27.6 + TAIL, X = range(13, (i) => i * 0.05);
  l.hood.push(shell([X.map((x): P3 => [x, skinY(Math.max(x, 0.001), nose, true) - 0.012, nose]), X.map((x): P3 => [x, -0.09, nose])]), shell([[[0, 0.7, nose], [0.36, 0.7, nose]], [[0, 0.7, -27.12 + TAIL], [0.36, 0.7, -27.12 + TAIL]]] as P3[][]));
  l.black.push(box(0, 0.86, WALL + 0.07, 0.34, 0.2, 0.12, 0.012), box(0.1, 0.8, BACK - 0.08, 0.3, 0.22, 0.14, 0.012));
  // ribs under the hoods
  for (const t of [-26.28, -25.9, -25.34, -24.6]) {
    const z = t + TAIL, T = skinY(0, z, true) - 0.016, line = (d: number, k: number): P3[] => { const a = range(21, (i): P3 => { const u = (i / 20) * (Math.PI / 2), y = SILL + (T - d - SILL) * Math.sin(u); return [i === 20 ? 0 : Math.max(0, wide(z, Math.min(y, T - 0.002)) - d * Math.cos(u)), y, z + k]; }); return [...a, ...a.slice(0, -1).reverse().map(([x, y, q]): P3 => [-x, y, q])]; };
    l.hood.push(sheet([line(-0.004, -0.016), line(0.022, -0.016), line(0.022, 0.016), line(-0.004, 0.016)]));
  }
  // the frames' bolts under their caps of sealant
  for (const s of [-1, 1]) {
    for (const [a, b, n] of [[[0.07, 0.83], [0.25, 0.79], 6], [[0.255, 0.825], [0.07, 1.045], 8]] as [P2, P2, number][]) for (let i = 0; i <= n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, y = a[1] + ((b[1] - a[1]) * i) / n + (a[1] < b[1] ? 0.03 : -0.012), z = paneZ(x, y); l.seal.push(cyl([s * (x - 0.012), y - 0.006, z + 0.006], [s * (x - 0.019), y - 0.009, z + 0.01], 0.0055, 10)); }
    for (const [a, b] of [[0, 1], [1, 2], [2, 3]]) { const w = WINDOWS[0]; for (let i = 0; i < 8; i++) { const k = (i + 0.5) / 8, z = w[a][0] + (w[b][0] - w[a][0]) * k, y = w[a][1] + (w[b][1] - w[a][1]) * k + (a === 0 ? -0.016 : a === 2 ? 0.016 : 0), q = z + (a === 1 ? 0.018 : 0), x = hoodX(y, q); l.seal.push(cyl([s * (x - 0.013), y - 0.006, q], [s * (x - 0.02), y - 0.01, q], 0.0055, 10)); } }
    l.hood.push(pipe([[s * 0.43, 0.84, -26.1 + TAIL], [s * 0.4, 0.83, -26.06 + TAIL], [s * 0.4, 0.83, -25.94 + TAIL], [s * 0.43, 0.84, -25.9 + TAIL]], 0.008, 16));
  }
}

export function buildCockpitSr71(v: AirframeVisual, hood: THREE.BufferGeometry): void {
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
  inside(l.blue, mat(0x656d7b, 0.66, 0.06, true), 'cockpit-tub');
  // (the hoods' own inside, their bolts and the wall behind the pilot frame the windows in the view from the seat too)
  const roof = mat(0x24272b, 0.8, 0.05, true), sealant = mat(0xb9532b, 0.7);
  l.hood.push(hood, across(WALL));
  inside(l.hood, roof, 'hood-inside');
  v.seatParts.push({ g: join(l.hood.map((q) => strip(q))), m: roof }, { g: join(l.seal.map((q) => strip(q))), m: sealant });
  inside(l.black, mat(0x191b1c, 0.62, 0.08, true), 'cockpit-black');
  inside(l.white, mat(0xc4c8c8, 0.55), 'cockpit-white');
  inside(l.metal, mat(0x7d8385, 0.42, 0.45), 'cockpit-metal');
  inside(l.cloth, mat(0x3c3f33, 0.94, 0, true), 'seat-cloth');
  inside(l.strap, mat(0x77735f, 0.85, 0, true), 'seat-straps');
  inside(l.yellow, mat(0xd2b73c, 0.6), 'cockpit-yellow');
  inside(l.red, mat(0xb0261d, 0.55), 'cockpit-red');
  inside(l.seal, sealant, 'cockpit-sealant');
  inside(l.screen, mat(0x07090b, 0.2, 0.1), 'cockpit-screens');
  inside(l.green, new THREE.MeshBasicMaterial({ color: 0x4f9a56 }), 'cockpit-lines');
}
