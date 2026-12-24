// The Super Hornet's cockpit as seen from outside through the glass: the long rounded glareshield with the head-up display's
// two raked frames on it, the instrument panel with its screens and pedestal, the consoles, the dark sills, the tall Martin-Baker
// (SJU-17) seat with its tubes and the canopy's actuator behind it, and the grilled deck back to the canopy's tail.
// Where they are and how big: measured on War Thunder's F/A-18E Block 2 with its canopy hidden, looked at through its viewer,
// the 3D model the player named. All of it is our own geometry. The pilot's own view hides these parts: cockpit.ts builds that one.
// GUESS: the big parts are good to about 1 cm, the small fittings (switches, latches, hoses) to about 3 cm and judged by eye.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { join, roundBox, rod, strip, tube } from './kit';
import { partMaterials } from './parts';
import { bar } from './f15exCockpit';
import { BOW_Z, GLASS_END, creased, glassFoot, glassSheet, railFoot, railSheet } from './fa18Shape';

type P2 = [number, number];
type P3 = [number, number, number];

/** the seat's lean (rad) */
const LEAN = 0.27;

function box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.008, tilt = 0): THREE.BufferGeometry {
  const g = r ? roundBox(w, h, d, Math.min(r, w * 0.45, h * 0.45, d * 0.45), 1) : new THREE.BoxGeometry(w, h, d);
  if (tilt) g.rotateX(tilt);
  return strip(g.translate(x, y, z));
}
const V = (p: P3) => new THREE.Vector3(...p);
const pipe = (pts: P3[], r: number, n = 20) => tube(pts.map(V), r, 7, n);
const cyl = (a: P3, b: P3, r: number, n = 18) => rod(V(a), V(b), r, r, n);

/** a sheet over half outlines from the middle out, one at each z, mirrored; smooth where it bends gently */
function shell(secs: { z: number; pts: P2[] }[]): THREE.BufferGeometry {
  const n = secs[0].pts.length, pos: number[] = [], ix: number[] = [], w = 2 * n - 1;
  for (const s of secs) for (const [x, y] of [...s.pts.slice(1).reverse().map(([x, y]): P2 => [-x, y]), ...s.pts]) pos.push(x, y, s.z);
  for (let i = 0; i + 1 < secs.length; i++) for (let j = 0; j + 1 < w; j++) { const a = i * w + j, b = a + w; ix.push(a, b, b + 1, a, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(ix);
  return creased(g);
}

export function buildCockpit18(v: AirframeVisual): void {
  const pm = partMaterials();
  const inside = (l: THREE.BufferGeometry[], m: THREE.Material, name: string) => {
    const o = v.addMesh(join(l), m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  const hood: THREE.BufferGeometry[] = [], black: THREE.BufferGeometry[] = [], grey: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], pale: THREE.BufferGeometry[] = [];
  const cloth: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [], map: THREE.BufferGeometry[] = [], off: THREE.BufferGeometry[] = [], yellow: THREE.BufferGeometry[] = [], red: THREE.BufferGeometry[] = [], lens: THREE.BufferGeometry[] = [], mesh: THREE.BufferGeometry[] = [];

  // --- the glareshield, from the windscreen's foot to the panel: rounded at the sides, flat on top, its end turned down over the panel ---
  const X = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.345];
  const rows: [number, number[]][] = [
    [-6.03, [0.803, 0.803, 0.799, 0.79, 0.776, 0.756, 0.716, 0.66]],
    [-5.9, [0.834, 0.833, 0.826, 0.815, 0.793, 0.766, 0.73, 0.68]],
    [-5.7, [0.879, 0.879, 0.876, 0.865, 0.843, 0.808, 0.768, 0.715]],
    [-5.5, [0.925, 0.925, 0.924, 0.917, 0.896, 0.858, 0.813, 0.748]],
    [-5.3, [0.972, 0.972, 0.971, 0.967, 0.95, 0.914, 0.87, 0.79]],
    [-5.1, [1.009, 1.009, 1.009, 1.006, 0.988, 0.952, 0.908, 0.835]],
    [-4.95, [1.026, 1.027, 1.03, 1.028, 1.01, 0.976, 0.93, 0.862]],
    [-4.872, [1.032, 1.035, 1.038, 1.036, 1.018, 0.984, 0.938, 0.87]],
  ];
  const lerpAt = (xs: number[], ys: number[], x: number): number => { let i = 0; while (i < xs.length - 2 && x > xs[i + 1]) i++; const t = Math.min(1, (x - xs[i]) / (xs[i + 1] - xs[i])); return ys[i] + (ys[i + 1] - ys[i]) * t; };
  const hoodY = (z: number, x: number): number => lerpAt(rows.map((r) => r[0]), rows.map((r) => lerpAt(X, r[1], x)), z);
  // (never wider than the sill it lies on, nor than the glass above it)
  const sec = (z: number, ys: number[], d = 0): { z: number; pts: P2[] } => {
    const w = Math.min(0.352, railFoot(z).w - 0.045, glassFoot(z).w - 0.012);
    const pts = X.map((x, i): P2 => [Math.min(x, w) - (i > 4 ? d * 0.7 : 0), lerpAt(X, ys, Math.min(x, w)) - d]);
    return { z, pts: [...pts, [w + 0.004 - d, 0.74]] };
  };
  hood.push(shell(rows.map(([z, y]) => sec(z, y))));
  // (its aft edge: a 1.5 cm lip, and the dark underside behind it)
  const last = rows[rows.length - 1][1];
  hood.push(shell([sec(-4.872, last), sec(-4.8715, last, 0.015)]));
  black.push(shell([sec(-4.8715, last, 0.015), sec(-4.97, last, 0.016)]));
  // two seams across it and the vent slots along its right side
  for (const x of [-0.1, 0.1]) black.push(bar([x, 1.0065, -5.12], [x, 1.032, -4.89], 0.005, 0.004));
  for (let k = 0; k < 6; k++) { const z = -5.75 + k * 0.13; for (const sx of [-1, 1]) black.push(strip(new THREE.PlaneGeometry(0.012, 0.045).rotateX(-Math.PI / 2).rotateZ(-sx * 0.66).rotateX(-0.22).translate(sx * 0.225, hoodY(z, 0.225) + 0.0025, z))); }

  // --- the head-up display: a well in the hood's top with its yellow-green lens, a raked frame either side, the two clear plates ---
  black.push(box(0, 1.004, -5.12, 0.17, 0.02, 0.27, 0.006, -0.17), box(0, 1.036, -4.915, 0.15, 0.03, 0.055, 0.008, -0.1));
  lens.push(strip(new THREE.CircleGeometry(1, 30).scale(0.066, 0.052, 1).rotateX(-Math.PI / 2 - 0.17).translate(0, 1.0245, -5.13)));
  metal.push(cyl([0, 1.02, -5.03], [0, 1.028, -4.96], 0.014, 12));
  {
    const s = new THREE.Shape(), h = new THREE.Path();
    ([[-5.155, 1.0], [-5.075, 1.0], [-4.985, 1.138], [-4.972, 1.166], [-4.99, 1.178], [-5.035, 1.158]] as P2[]).forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
    ([[-5.137, 1.012], [-5.08, 1.012], [-5.0, 1.138], [-5.03, 1.146]] as P2[]).forEach(([z, y], i) => (i ? h.lineTo(z, y) : h.moveTo(z, y)));
    s.holes.push(h);
    for (const x of [-0.099, -0.087, 0.081, 0.093]) black.push(strip(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x + 0.006, 0, 0)));
    for (const sx of [-1, 1]) black.push(cyl([sx * 0.08, 1.166, -4.982], [sx * 0.101, 1.166, -4.982], 0.008, 10), cyl([sx * 0.08, 1.09, -5.06], [sx * 0.101, 1.09, -5.06], 0.007, 10), box(sx * 0.09, 1.012, -5.09, 0.034, 0.03, 0.12, 0.006, -0.17));
    for (const [y, z, h2] of [[1.1, -5.045, 0.21], [1.085, -5.092, 0.16]] as const) {
      const g = v.addMesh(new THREE.PlaneGeometry(0.164, h2).rotateX(0.7).translate(0, y, z), pm.glass);
      g.userData.detail = true;
      g.name = 'hud-glass';
      v.hideInCockpit.push(g);
    }
  }

  // --- the panel: leaning, its foot ahead; two screens, the keypad and the map between them, the engine display and the standby dials ---
  const T = -0.2, face = (y: number) => -4.965 - (0.9 - y) * 0.203;
  const on = (x: number, y: number, d: number, w: number, h: number, t: number, r = 0.004) => box(x, y - d * 0.2, face(y) + d, w, h, t, r, T);
  {
    const s = new THREE.Shape();
    ([[-0.325, 0.56], [0.325, 0.56], [0.325, 0.85], [0.27, 0.94], [0.18, 1.005], [-0.18, 1.005], [-0.27, 0.94], [-0.325, 0.85]] as P2[]).forEach(([x, y], i) => (i ? s.lineTo(x, y - 0.8) : s.moveTo(x, y - 0.8)));
    black.push(strip(new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }).rotateX(T).translate(0, 0.8, face(0.8) - 0.01)));
  }
  const scr = (x: number, y: number, d: number, w: number, h: number) => strip(new THREE.PlaneGeometry(w, h).rotateX(T).translate(x, y - d * 0.2, face(y) + d));
  for (const sx of [-1, 1]) {
    grey.push(on(sx * 0.2, 0.885, 0.012, 0.165, 0.165, 0.024, 0.006));
    off.push(scr(sx * 0.2, 0.887, 0.0245, 0.118, 0.118));
    for (let k = 0; k < 5; k++) for (const e of [-1, 1]) metal.push(on(sx * 0.2 + e * 0.071, 0.84 + k * 0.023, 0.026, 0.011, 0.011, 0.006, 0.002), on(sx * 0.2 - 0.046 + k * 0.023, 0.887 + e * 0.071, 0.026, 0.011, 0.011, 0.006, 0.002));
  }
  // the touch keypad under the head-up display, standing proud, and its knobs
  grey.push(on(0, 0.9, 0.03, 0.18, 0.17, 0.06, 0.008));
  lit.push(scr(0, 0.92, 0.0605, 0.125, 0.105));
  for (let k = 0; k < 16; k++) black.push(on(-0.045 + (k % 4) * 0.03, 0.958 - Math.floor(k / 4) * 0.025, 0.061, 0.022, 0.016, 0.002, 0));
  for (const [x, y] of [[-0.078, 0.955], [-0.078, 0.9], [0.078, 0.955], [0.078, 0.9], [-0.05, 0.845], [0, 0.84], [0.05, 0.845]]) metal.push(strip(new THREE.CylinderGeometry(0.0085, 0.01, 0.02, 12).rotateX(Math.PI / 2 + T).translate(x, y - 0.014, face(y) + 0.068)));
  // the map below it on the pedestal, which runs down between the knees
  black.push(box(0, 0.52, -5.0, 0.19, 0.46, 0.1, 0.01, T), on(0, 0.72, 0.03, 0.175, 0.165, 0.05, 0.008));
  map.push(scr(0, 0.722, 0.056, 0.118, 0.118));
  pale.push(on(-0.045, 0.6, 0.045, 0.05, 0.035, 0.004, 0));
  for (const [x, y] of [[0.04, 0.6], [0.0, 0.56], [0.055, 0.54], [-0.05, 0.5], [0.03, 0.48]]) metal.push(on(x, y, 0.048, 0.016, 0.016, 0.02, 0.004));
  grey.push(on(-0.205, 0.715, 0.01, 0.16, 0.09, 0.02, 0.006), on(0.205, 0.7, 0.01, 0.16, 0.13, 0.02, 0.006));
  for (let k = 0; k < 7; k++) lit.push(scr(-0.262 + k * 0.019, 0.722 + (k % 2) * 0.012, 0.021, 0.012, 0.006));
  for (const [x, y] of [[0.165, 0.735], [0.21, 0.735], [0.165, 0.68], [0.21, 0.68]]) metal.push(strip(new THREE.RingGeometry(0.0155, 0.02, 18).rotateX(T).translate(x, y - 0.004, face(y) + 0.0215)));
  off.push(scr(0.258, 0.71, 0.0215, 0.04, 0.05));
  for (let k = 0; k < 8; k++) metal.push(on(-0.27 + k * 0.019, 0.66, 0.02, 0.009, 0.013, 0.016, 0.002));

  // --- the sills, flat and dark, with the canopy's hooks; the consoles against the walls and their switches ---
  for (const sx of [-1, 1]) {
    const pos: number[] = [], ix: number[] = [], Z = Array.from({ length: 13 }, (_, i) => -4.9 + i * 0.0785);
    Z.forEach((z, i) => {
      const f = railFoot(z), y = f.y - 0.006;
      pos.push(sx * (f.w - 0.001), y, z, sx * 0.338, y, z, sx * 0.338, y - 0.055, z);
      if (i) for (const k of [0, 1]) { const a = (i - 1) * 3 + k, b = i * 3 + k; ix.push(...(sx > 0 ? [a, a + 1, b + 1, a, b + 1, b] : [a, b + 1, a + 1, a, b, b + 1])); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(ix);
    hood.push(creased(g));
    for (const z of [-4.62, -3.98, -3.86, -3.28]) metal.push(box(sx * 0.4, railFoot(z).y + 0.008, z, 0.016, 0.03, 0.034, 0.004), box(sx * 0.4, railFoot(z).y + 0.002, z, 0.034, 0.008, 0.05, 0.002));
    for (let k = 0; k < 4; k++) {
      const z = -4.72 + k * 0.21, x = sx * 0.31;
      (k % 2 ? black : grey).push(box(x, 0.47, z, 0.105, 0.07, 0.2, 0.006));
      for (let j = 0; j < 9; j++) (j % 4 === 1 ? metal : black).push(box(x + ((j % 3) - 1) * 0.03, 0.512, z - 0.064 + Math.floor(j / 3) * 0.064, 0.014, 0.022, 0.014, 0.003));
    }
    // (the pale walls between the consoles and the sills, with their ribs, and the consoles' pale edge)
    pale.push(box(sx * 0.352, 0.66, -4.4, 0.004, 0.17, 0.66, 0, 0), box(sx * 0.256, 0.462, -4.4, 0.006, 0.08, 0.84, 0));
    for (let k = 0; k < 5; k++) metal.push(box(sx * 0.348, 0.66, -4.7 + k * 0.15, 0.008, 0.16, 0.012, 0));
  }
  // the tub's walls and floor, dark
  {
    const f = (z: number, top: number): { z: number; pts: P2[] } => ({ z, pts: [[0, 0.428], [Math.min(0.336, railFoot(z).w - 0.066), 0.428], [0.338, railFoot(z).y - top]] });
    const g = shell([-5.0, -4.9, -4.7, -4.45, -4.2, -3.942].map((z) => f(z, 0.056)));
    black.push(g);
  }
  // (the canopy's jettison lever on the left, the brake's handle)
  yellow.push(pipe([[-0.335, 0.86, -4.86], [-0.345, 0.83, -4.79], [-0.345, 0.78, -4.76], [-0.335, 0.72, -4.77]], 0.011, 12));
  red.push(box(-0.3, 0.7, -4.8, 0.03, 0.03, 0.03, 0.008), box(-0.31, 0.53, -4.36, 0.03, 0.02, 0.05, 0.004));

  // --- the seat's top: the tall headbox with its cross-ribbed lid, the head pad between two straps, tubes and boxes behind --------------
  {
    const up: P2 = [Math.sin(LEAN), Math.cos(LEAN)]; // (z, y) along the seat's back
    // (x, how far up from the headbox's middle, how far aft of its front face)
    const o = (u: number, d: number): P2 => [1.13 + u * up[1] - d * up[0], -4.166 + u * up[0] + d * up[1]];
    const at = (x: number, u: number, d: number, W: number, H: number, D: number, r = 0.008, tilt = LEAN) => { const [y, z] = o(u, d); return box(x, y, z, W, H, D, r, tilt); };
    const q = (x: number, u: number, d: number): P3 => { const [y, z] = o(u, d); return [x, y, z]; };
    black.push(at(0, -0.02, 0.165, 0.3, 0.37, 0.28, 0.012), at(0, -0.02, 0.03, 0.2, 0.35, 0.05, 0.012));
    // side plates, broader ahead, with their raised frames
    for (const s of [-1, 1]) {
      hood.push(at(s * 0.153, 0.01, 0.15, 0.022, 0.37, 0.27, 0.006));
      red.push(at(s * 0.1652, 0.13, 0.13, 0.002, 0.03, 0.15, 0));
      pale.push(at(s * 0.1652, 0.045, 0.14, 0.002, 0.012, 0.07, 0), at(s * 0.1652, -0.02, 0.11, 0.002, 0.045, 0.012, 0), at(s * 0.1652, -0.02, 0.19, 0.002, 0.045, 0.012, 0), at(s * 0.1652, -0.036, 0.15, 0.002, 0.01, 0.08, 0));
      // the parachute's straps down the front, and on down to the harness
      cloth.push(at(s * 0.092, 0.0, -0.004, 0.046, 0.37, 0.03, 0.008), pipe([q(s * 0.092, -0.17, -0.005), [s * 0.1, 0.9, -4.235], [s * 0.115, 0.82, -4.25]], 0.017, 10));
      pale.push(box(s * 0.115, 0.79, -4.258, 0.036, 0.05, 0.014, 0.004, 0.2));
    }
    black.push(at(0, -0.01, -0.012, 0.115, 0.3, 0.05, 0.016));
    // the lid: a rim, a cross
    const lid: P2 = o(0.197, 0.16);
    hood.push(box(0, lid[0], lid[1], 0.335, 0.014, 0.3, 0.004, 0.12));
    for (const s of [-1, 1]) {
      const y = (z: number) => lid[0] + 0.009 - (z - lid[1]) * 0.12;
      hood.push(bar([s * 0.135, y(lid[1] - 0.12), lid[1] - 0.12], [-s * 0.135, y(lid[1] + 0.12), lid[1] + 0.12], 0.02, 0.008), box(s * 0.16, y(lid[1]) + 0.004, lid[1], 0.016, 0.014, 0.3, 0.003, 0.12));
    }
    // behind: the drogue's tube on the left, the gas bottle on the right, the box between them with its placard, cross tubes and hoses
    black.push(cyl(q(-0.185, -0.42, 0.36), q(-0.17, 0.12, 0.37), 0.04, 22), cyl(q(-0.17, 0.12, 0.37), q(-0.17, 0.16, 0.37), 0.045, 22));
    red.push(cyl(q(-0.1755, -0.03, 0.367), q(-0.1745, 0.01, 0.368), 0.0415, 22));
    black.push(cyl(q(0.175, -0.42, 0.35), q(0.175, -0.13, 0.36), 0.05, 24), at(0, -0.06, 0.37, 0.2, 0.25, 0.07, 0.008));
    pale.push(cyl(q(0.175, -0.27, 0.355), q(0.175, -0.21, 0.357), 0.0508, 24), at(0, -0.12, 0.406, 0.09, 0.03, 0.002, 0));
    red.push(at(0, -0.02, 0.406, 0.12, 0.055, 0.002, 0));
    for (const x of [-0.05, 0.05]) metal.push(at(x, -0.42, 0.34, 0.036, 0.7, 0.05, 0.006));
    metal.push(cyl(q(-0.12, 0.1, 0.35), q(0.12, 0.1, 0.35), 0.03, 16), cyl(q(-0.16, 0.17, 0.33), q(0.16, 0.17, 0.33), 0.018, 14), box(0, lid[0] - 0.005, lid[1] + 0.185, 0.07, 0.04, 0.05, 0.006, 0.1));
    black.push(pipe([q(-0.1, 0.15, 0.32), q(-0.1, 0.2, 0.37), q(-0.1, 0.05, 0.41), q(-0.08, -0.12, 0.4)], 0.009, 18), pipe([q(0.02, 0.15, 0.34), q(0.02, 0.1, 0.41), q(0.02, 0.02, 0.41)], 0.009, 14));
    yellow.push(pipe([q(0.09, 0.19, 0.32), q(0.12, 0.17, 0.38), q(0.12, 0.08, 0.4)], 0.01, 14));
    for (let k = 0; k < 4; k++) black.push(pipe([q(0.16, -0.34 - k * 0.02, 0.25), [0.215, 0.78 - k * 0.02, -4.04], [0.235, 0.66, -4.1 + k * 0.02], [0.2, 0.55, -4.16]], 0.008, 16));
    red.push(box(-0.255, 0.84, -4.02, 0.03, 0.035, 0.04, 0.006));
  }

  // --- the deck behind the seat, level with the sill: two grilles, a row of five, the canopy's actuator, the raised box at its end --------
  {
    const at = (z: number) => railFoot(z).y - 0.007, SL = -Math.atan((at(-2.72) - at(-3.94)) / 1.22);
    const f = (z: number): { z: number; pts: P2[] } => ({ z, pts: [[0, at(z)], [0.2, at(z)], [railFoot(z).w - 0.001, at(z)]] });
    hood.push(shell([-3.94, -3.7, -3.45, -3.2, -2.95, -2.72, -2.66].map(f)));
    black.push(strip(new THREE.PlaneGeometry(0.9, 0.44).rotateY(Math.PI).translate(0, at(-3.94) - 0.221, -3.941)));
    const lay = (x: number, z: number, w: number, d: number, t: number, up = 0) => box(x, at(z) + up + t / 2, z, w, t, d, Math.min(0.004, t * 0.4), SL);
    const grille = (x: number, z: number, w: number, d: number) => {
      mesh.push(lay(x, z, w, d, 0.003));
      for (const e of [-1, 1]) black.push(lay(x + (e * w) / 2, z, 0.006, d, 0.005), lay(x, z + (e * d) / 2, w, 0.006, 0.005));
    };
    for (const x of [-0.115, 0.115]) grille(x, -3.4, 0.15, 0.15);
    for (let k = 0; k < 5; k++) grille(-0.2 + k * 0.1, -3.16, 0.075, 0.2);
    for (let k = 0; k < 4; k++) hood.push(lay(-0.15 + k * 0.1, -3.16, 0.012, 0.22, 0.012));
    hood.push(lay(0, -3.29, 0.6, 0.016, 0.01), lay(0, -3.03, 0.56, 0.016, 0.01), lay(0, -2.87, 0.43, 0.3, 0.05), ...[-0.29, 0.29].map((x) => lay(x, -3.2, 0.016, 0.62, 0.01)));
    for (const x of [-0.17, -0.06, 0.06, 0.17]) pale.push(lay(x, -3.49, 0.012, 0.012, 0.006));
    // the actuator: a cylinder across, its arms and fittings
    const y = at(-3.68) + 0.045;
    metal.push(cyl([-0.21, y, -3.66], [0.01, y + 0.01, -3.7], 0.034, 18), cyl([0.03, y + 0.02, -3.7], [0.15, y + 0.02, -3.7], 0.045, 20), cyl([-0.23, y, -3.655], [-0.2, y, -3.66], 0.02, 12));
    for (const x of [0.02, 0.16]) black.push(box(x, y - 0.005, -3.7, 0.022, 0.1, 0.12, 0.012));
    metal.push(bar([-0.06, y + 0.03, -3.85], [-0.04, y + 0.03, -3.72], 0.04, 0.03), bar([0.08, y + 0.035, -3.86], [0.08, y + 0.025, -3.74], 0.05, 0.03));
    pale.push(cyl([-0.075, y + 0.035, -3.85], [-0.035, y + 0.035, -3.85], 0.016, 12));
    black.push(lay(-0.3, -3.62, 0.1, 0.16, 0.002), pipe([[0.27, at(-3.0), -3.02], [0.27, at(-2.9) + 0.03, -2.9], [0.24, at(-2.8) + 0.08, -2.78]], 0.01, 12));
  }

  // the canopy's bow from inside, and the bulkhead its painted tail starts at
  {
    const flip = (g: THREE.BufferGeometry) => { const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } g.computeVertexNormals(); return strip(g); };
    hood.push(flip(glassSheet([-0.05, -0.046, 0.046, 0.05].map((d) => BOW_Z + d), [-0.002, -0.018, -0.018, -0.002])));
    const Z = Array.from({ length: 24 }, (_, i) => BOW_Z + (i / 23) * (GLASS_END + 0.03 - BOW_Z));
    for (const sx of [-1, 1]) hood.push(flip(railSheet(sx, Z, -0.004)));
    // (it closes the space under the glass's edge: from the edge straight down to the deck, seen from in front)
    const p = glassSheet([GLASS_END + 0.004, GLASS_END + 0.01], -0.003).getAttribute('position'), n = p.count / 2, pos: number[] = [], low = railFoot(-2.7).y - 0.02;
    for (let i = 0; i + 1 < n; i++) {
      const a = [p.getX(i), p.getY(i), p.getZ(i)], b = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)], c = [a[0] * 1.6, low, -2.69], d = [b[0] * 1.6, low, -2.69];
      pos.push(...a, ...b, ...c, ...b, ...d, ...c, ...a, ...c, ...b, ...b, ...c, ...d);
    }
    // (and on either side the corner under the rails)
    for (const sx of [-1, 1]) {
      const r = railSheet(sx, [GLASS_END + 0.004, GLASS_END + 0.01]).getAttribute('position'), e = sx < 0 ? 0 : n - 1, mid = [p.getX(e) * 1.6, low, -2.69];
      for (let i = 0; i + 1 < r.count / 2; i++) {
        const a = [r.getX(i), r.getY(i), r.getZ(i)], b = [r.getX(i + 1), r.getY(i + 1), r.getZ(i + 1)];
        pos.push(...mid, ...a, ...b, ...mid, ...b, ...a);
      }
      const f = [p.getX(e), p.getY(e), p.getZ(e)], l = [r.getX(r.count / 2 - 1), r.getY(r.count / 2 - 1), r.getZ(0)];
      pos.push(...mid, ...l, ...f, ...mid, ...f, ...l);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    hood.push(strip(g));
  }

  inside(hood, new THREE.MeshStandardMaterial({ color: 0x302f2d, roughness: 0.85, metalness: 0.04 }), 'cockpit-hood');
  inside(black, pm.rubber, 'cockpit-black');
  inside(grey, pm.frame, 'cockpit-grey');
  inside(metal, new THREE.MeshStandardMaterial({ color: 0x4d4f50, roughness: 0.6, metalness: 0.3 }), 'cockpit-metal');
  inside(pale, new THREE.MeshStandardMaterial({ color: 0xaeb0ab, roughness: 0.6, metalness: 0.1 }), 'cockpit-pale');
  inside(cloth, new THREE.MeshStandardMaterial({ color: 0x48452f, roughness: 0.92, metalness: 0 }), 'seat-cloth');
  inside(mesh, new THREE.MeshStandardMaterial({ color: 0x55534d, roughness: 0.9, metalness: 0.1 }), 'deck-grilles');
  inside(lit, new THREE.MeshBasicMaterial({ color: 0x1f6a3a }), 'cockpit-lit');
  inside(map, new THREE.MeshBasicMaterial({ color: 0x5f6f4e }), 'cockpit-map');
  inside(off, new THREE.MeshStandardMaterial({ color: 0x12211a, roughness: 0.25, metalness: 0.1 }), 'cockpit-screens');
  inside(yellow, new THREE.MeshStandardMaterial({ color: 0x8a6a20, roughness: 0.6 }), 'seat-handles');
  inside(red, new THREE.MeshStandardMaterial({ color: 0x72281e, roughness: 0.6 }), 'seat-marks');
  inside(lens, new THREE.MeshStandardMaterial({ color: 0xa79f3a, roughness: 0.3, metalness: 0.1 }), 'hud-lens');
}
