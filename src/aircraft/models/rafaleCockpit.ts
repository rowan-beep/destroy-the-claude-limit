// The Rafale's cockpit as seen from outside through the glass: the long black coaming, the head-level display's hood with the
// head-up display's lens on top and its two posts, the side screens (the F4's larger ones), the angled side panels, pale consoles
// with their switches, the black sills, the bow with its three mirrors and two grab handles, the Martin-Baker Mk16F's headbox with
// its tubes, the post and arms that brace the hoop, and the ribbed black cover behind it.
// Where they are and how big: measured on the 3D model the player named, with its canopy hidden, through its viewer (sections every
// few centimetres; the big parts are good to about 1 cm). All of it is our own geometry. The pilot's own view hides these parts:
// cockpit.ts builds that one.
// GUESS: the small fittings (switches, latches, hoses), to about 3 cm and judged by eye; the head-up display's clear plate, which
// the model leaves out, and the size of the F4's side screens, by photographs.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, roundBox, rod, strip, tube } from './kit';
import { partMaterials } from './parts';
import { bar } from './f15exCockpit';
import { FRAMES, creased, glassFoot, glassSheet } from './rafaleShape';

const V = (p: P3) => new THREE.Vector3(...p);
const pipe = (pts: P3[], r: number, n = 20) => tube(pts.map(V), r, 7, n);
const cyl = (a: P3, b: P3, r: number, n = 18, r2 = r) => rod(V(a), V(b), r, r2, n);
function box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.008, tilt = 0): THREE.BufferGeometry {
  const g = r ? roundBox(w, h, d, Math.min(r, w * 0.45, h * 0.45, d * 0.45), 1) : new THREE.BoxGeometry(w, h, d);
  if (tilt) g.rotateX(tilt);
  return strip(g.translate(x, y, z));
}
/** a sheet over half outlines from the middle out, mirrored; `flat`: creased where it bends */
function shell(rows: P3[][]): THREE.BufferGeometry {
  const w = 2 * rows[0].length - 1, pos: number[] = [], ix: number[] = [];
  for (const s of rows) for (const p of [...s.slice(1).reverse().map(([x, y, z]): P3 => [-x, y, z]), ...s]) pos.push(...p);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < w; j++) { const a = i * w + j, b = a + w; ix.push(a, b, b + 1, a, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(ix);
  return creased(g);
}
const at = (z: number, p: P2[]): P3[] => p.map(([x, y]) => [x, y, z]);
/** turned to face the other way */
function flip(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ix = g.index!;
  for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); }
  g.computeVertexNormals();
  return strip(g);
}
/** a prism: an outline [z, y] from x0 to x1 */
function prism(o: P2[], x0: number, x1: number, bevel = 0): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // (drawn mirrored, for the turn below brings it back)
  o.forEach(([z, y], i) => (i ? s.lineTo(-z, y) : s.moveTo(-z, y)));
  return strip(new THREE.ExtrudeGeometry(s, { depth: x1 - x0 - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }).rotateY(Math.PI / 2).translate(x0 + bevel, 0, 0));
}
/** a flat four-sided plate by its corners, seen from the side they run round to the left */
function quad(a: P3, b: P3, c: P3, d: P3): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.computeVertexNormals();
  return strip(g);
}

export function buildCockpitRafale(v: AirframeVisual): void {
  const pm = partMaterials();
  const inside = (l: THREE.BufferGeometry[], m: THREE.Material, name: string) => {
    if (!l.length) return;
    const o = v.addMesh(join(l), m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  type G = THREE.BufferGeometry[];
  const hood: G = [], black: G = [], pale: G = [], light: G = [], metal: G = [], cloth: G = [], blue: G = [], yellow: G = [], red: G = [], white: G = [], lens: G = [], lit: G = [], screens: G = [], mirror: G = [], mesh: G = [];

  // --- the coaming: flat on top, its sides sloping down to the sill, cut back obliquely over the panels -----------------------------------
  {
    const last: P3[] = [[0, 0.897, -4.735], [0.225, 0.893, -4.735], [0.325, 0.785, -4.7], [0.355, 0.735, -4.645], [0.378, 0.665, -4.6]];
    const rows: P3[][] = [
      at(-5.7, [[0, 0.535], [0.1, 0.535], [0.15, 0.53], [0.18, 0.527], [0.2, 0.52]]), at(-5.45, [[0, 0.66], [0.17, 0.66], [0.215, 0.62], [0.245, 0.59], [0.262, 0.56]]), at(-5.2, [[0, 0.762], [0.235, 0.762], [0.265, 0.7], [0.29, 0.64], [0.3, 0.593]]),
      at(-5.1, [[0, 0.8], [0.25, 0.8], [0.283, 0.73], [0.306, 0.665], [0.32, 0.605]]), at(-4.95, [[0, 0.845], [0.24, 0.845], [0.29, 0.765], [0.325, 0.69], [0.345, 0.62]]), at(-4.85, [[0, 0.875], [0.235, 0.875], [0.31, 0.785], [0.34, 0.735], [0.36, 0.636]]), last,
    ];
    hood.push(shell(rows));
    // (its edge, and the dark underside)
    const inner = last.map(([x, y, z], i): P3 => [Math.max(0, x - (i ? 0.012 : 0)), y - (i < 4 ? 0.013 : 0), z]);
    hood.push(shell([last, inner]));
    black.push(shell([inner, inner.map(([x, y, z]): P3 => [x * 0.96, y - 0.06, z - 0.14])]));
    // the shelf beside it, out to the glass
    for (const s of [1, -1]) {
      const pos: P3[][] = [-5.45, -5.2, -5.1, -4.95, -4.85, -4.72].map((z, i) => { const x = [0.262, 0.3, 0.32, 0.345, 0.36, 0.372][i], f = glassFoot(z); return [[x - 0.012, f.y - 0.007, z], [f.w - 0.004, f.y - 0.003, z]]; });
      for (let i = 0; i + 1 < pos.length; i++) { const [a, b] = pos[i], [d, c] = pos[i + 1], m = ([x, y, z]: P3): P3 => [s * x, y, z]; black.push(s > 0 ? quad(m(a), m(d), m(c), m(b)) : quad(m(a), m(b), m(c), m(d))); }
    }
    // on it: a small sensor, two grilles and two slots, two round vents by the windscreen's foot
    const y = (z: number) => 0.762 + (z + 5.2) * 0.41;
    black.push(box(0.012, 0.823, -5.07, 0.022, 0.02, 0.03, 0.004, -0.3), box(0.012, 0.834, -5.066, 0.03, 0.008, 0.018, 0.002, -0.3));
    for (const s of [-1, 1]) {
      black.push(box(s * 0.105, y(-5.33) + 0.0015, -5.33, 0.072, 0.003, 0.03, 0, -0.39));
      for (let k = 0; k < 6; k++) hood.push(box(s * 0.105 - 0.03 + k * 0.012, y(-5.33) + 0.0035, -5.33, 0.002, 0.002, 0.03, 0, -0.39));
      black.push(strip(new THREE.RingGeometry(0.012, 0.03, 26).rotateX(-Math.PI / 2 + 0.42).translate(s * 0.085, y(-5.47) + 0.012, -5.5)));
    }
  }

  // --- the head-level display: a deep hood standing out of the panel, the lens on top, the screen aft, the pedestal under it ---------------
  {
    const W = 0.093;
    black.push(prism([[-4.86, 0.84], [-4.735, 0.896], [-4.572, 0.941], [-4.522, 0.8], [-4.585, 0.637], [-4.7, 0.56], [-4.86, 0.5]], -W, W, 0.004), prism([[-4.86, 0.6], [-4.605, 0.64], [-4.7, 0.47], [-4.74, 0.3], [-4.86, 0.3]], -0.068, 0.068, 0.004));
    lens.push(quad([-0.076, 0.9085, -4.722], [-0.08, 0.9465, -4.585], [0.08, 0.9465, -4.585], [0.076, 0.9085, -4.722]));
    const f = (t: number, d = 0.003): [number, number] => [0.941 - 0.141 * t + d * 0.33, -4.572 + 0.05 * t + d * 0.94];
    const [ya, za] = f(0.06), [yb, zb] = f(0.94);
    screens.push(quad([-0.082, yb, zb], [0.082, yb, zb], [0.082, ya, za], [-0.082, ya, za]));
    // the picture on it: the radar's arc over a line, a map below
    {
      const n = V([0, 0.33, 0.94]).normalize(), e = V([0, 0.941 - 0.8, -4.572 + 4.522]).normalize(), o = V([0, ...f(0.5, 0.0045)]), p = (x: number, y: number): THREE.Vector3 => o.clone().addScaledVector(e, y).add(V([x, 0, 0])).addScaledVector(n, 0.0005);
      const seg = (a: P2, b: P2, w: number) => { const A = p(...a), B = p(...b), d = B.clone().sub(A), q = new THREE.Vector3().crossVectors(d, n).normalize().multiplyScalar(w / 2); lit.push(quad(A.clone().sub(q).toArray() as P3, A.clone().add(q).toArray() as P3, B.clone().add(q).toArray() as P3, B.clone().sub(q).toArray() as P3), quad(A.clone().sub(q).toArray() as P3, B.clone().sub(q).toArray() as P3, B.clone().add(q).toArray() as P3, A.clone().add(q).toArray() as P3)); };
      for (let k = 0; k < 14; k++) { const a = Math.PI * (0.08 + 0.06 * k), b = a + Math.PI * 0.06; seg([Math.cos(a) * 0.058, Math.sin(a) * 0.052 + 0.004], [Math.cos(b) * 0.058, Math.sin(b) * 0.052 + 0.004], 0.0016); }
      seg([-0.07, 0], [0.07, 0], 0.0014); seg([0, 0.004], [0, 0.04], 0.0012); seg([-0.025, -0.055], [-0.025, -0.004], 0.0012); seg([-0.02, -0.02], [0.06, -0.034], 0.0012); seg([0.012, 0.026], [0.03, 0.034], 0.0022); seg([-0.036, 0.03], [-0.03, 0.036], 0.003);
    }
    // the pedestal's keys, with their thin red lines
    for (const [y, z] of [[0.772, -4.5345], [0.74, -4.5465], [0.708, -4.559]] as P2[]) {
      for (let k = 0; k < 4; k++) hood.push(box(-0.054 + k * 0.036, y, z, 0.026, 0.022, 0.006, 0.002, 0.37));
      red.push(box(0, y - 0.0165, z - 0.006, 0.15, 0.0014, 0.004, 0, 0.37));
    }
    for (const s of [-1, 1]) metal.push(box(s * 0.05, 0.668, -4.571, 0.018, 0.014, 0.008, 0.002, 0.37));
    // the head-up display's two posts, thin fins, and the clear plate between them
    for (const s of [-1, 1]) black.push(prism([[-4.835, 0.872], [-4.735, 0.885], [-4.742, 0.94], [-4.768, 1.0], [-4.785, 0.998], [-4.812, 0.93]], s * 0.128 - 0.006, s * 0.128 + 0.006), prism([[-4.8, 0.88], [-4.7, 0.9], [-4.73, 0.925]], s * 0.115 - 0.012, s * 0.115 + 0.012));
    const g = v.addMesh(quad([-0.12, 0.905, -4.8], [0.12, 0.905, -4.8], [0.108, 1.062, -4.7], [-0.108, 1.062, -4.7]), pm.glass);
    g.userData.detail = true;
    g.name = 'hud-glass';
    v.hideInCockpit.push(g);
  }

  // --- the side screens under the coaming, the keys over them, the angled panels outboard -------------------------------------------------
  const T = -0.2, face = (y: number) => -4.852 - (0.78 - y) * 0.203 * -1;
  for (const s of [-1, 1]) {
    // (15.9 cm square on the F4: they fill the panel from the hood to the side panel)
    black.push(box(s * 0.165, 0.758, face(0.758) - 0.012, 0.152, 0.182, 0.02, 0.004, T));
    const c = (x: number, y: number, d: number): P3 => [s * x, y, face(y) + d];
    const face4 = (x0: number, x1: number, y0: number, y1: number, d: number) => (s > 0 ? quad(c(x0, y0, d), c(x1, y0, d), c(x1, y1, d), c(x0, y1, d)) : quad(c(x1, y0, d), c(x0, y0, d), c(x0, y1, d), c(x1, y1, d)));
    screens.push(face4(0.099, 0.233, 0.686, 0.836, 0.004));
    if (s > 0) {
      // the compass rose on the right, the stores on the left
      lit.push(strip(new THREE.RingGeometry(0.047, 0.0485, 40).rotateX(0.2).translate(0.166, 0.762, face(0.762) + 0.0055)), face4(0.1652, 0.1668, 0.72, 0.8, 0.0055));
    } else {
      for (let k = 0; k < 5; k++) lit.push(face4(0.113 + k * 0.026, 0.1145 + k * 0.026, 0.72 + (k === 2 ? -0.012 : 0.01), k === 2 ? 0.81 : 0.755, 0.0055));
      lit.push(face4(0.104, 0.228, 0.822, 0.8235, 0.0055));
    }
    for (let k = 0; k < 3; k++) metal.push(box(s * (0.15 + k * 0.027), 0.868, -4.79, 0.022, 0.018, 0.01, 0.002, T));
    black.push(box(s * 0.166, 0.669, -4.862, 0.15, 0.012, 0.09, 0.003));
    for (let k = 0; k < 4; k++) white.push(box(s * (0.12 + k * 0.03), 0.6765, -4.822, 0.004, 0.003, 0.012, 0));
    // the angled side panel in its pale frame
    const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.24, s * -0.42, 0, 'YXZ')).setPosition(s * 0.29, 0.655, -4.795), on = (x: number, y: number, d: number, w: number, h: number, t: number, r = 0.002) => strip(roundBox(w, h, t, Math.min(r, w * 0.4, h * 0.4, t * 0.4), 1).translate(s * x, y, d).applyMatrix4(M));
    const plate = (e: number, d: number, t: number) => { const o = new THREE.Shape(); ([[-0.062 + e, -0.15 + e], [0.052 - e, -0.15 + e], [0.052 - e, 0.045 - e * 1.5], [-0.012, 0.142 - e * 1.6], [-0.062 + e, 0.15 - e]] as P2[]).map(([x, y]): P2 => [s * x, y]).forEach(([x, y], i) => (i ? o.lineTo(x, y) : o.moveTo(x, y))); return strip(new THREE.ExtrudeGeometry(o, { depth: t, bevelEnabled: false }).translate(0, 0, d).applyMatrix4(M)); };
    pale.push(plate(0, -0.022, 0.02));
    black.push(plate(0.009, -0.003, 0.005));
    if (s > 0) {
      // the standby horizon and a green display
      metal.push(on(0, 0.02, 0.004, 0.062, 0.062, 0.006));
      blue.push(on(0, 0.034, 0.0075, 0.05, 0.026, 0.002, 0));
      yellow.push(on(0, 0.007, 0.0075, 0.05, 0.026, 0.002, 0));
      lit.push(on(0, -0.06, 0.004, 0.05, 0.012, 0.002, 0), on(0.012, -0.08, 0.004, 0.024, 0.01, 0.002, 0));
      yellow.push(on(-0.034, 0.108, 0.004, 0.026, 0.012, 0.002, 0));
    } else {
      for (let k = 0; k < 9; k++) white.push(on(-0.024 + (k % 3) * 0.024, 0.05 - Math.floor(k / 3) * 0.018, 0.004, 0.018, 0.012, 0.004, 0.001));
      lit.push(on(-0.01, -0.03, 0.004, 0.042, 0.022, 0.002, 0), on(0.02, -0.046, 0.004, 0.03, 0.018, 0.002, 0));
      yellow.push(on(0.01, -0.095, 0.004, 0.02, 0.02, 0.006));
    }
    for (let k = 0; k < 6; k++) metal.push(on(-0.042 + (k % 3) * (k < 3 ? 0.022 : 0.034), s > 0 ? 0.078 - Math.floor(k / 3) * 0.19 : 0.108 - Math.floor(k / 3) * 0.03, 0.006, 0.012, 0.012, 0.012, 0.003));
  }

  // --- the sills, walls and consoles, the floor ---------------------------------------------------------------------------------------------
  const top = (z: number) => (z < -4.51 ? 0.49 : z < -4.13 ? 0.39 - (z + 4.5) * 0.13 : 0.4);
  for (const s of [-1, 1]) {
    const Z = [-5.0, -4.86, -4.72, -4.6, -4.5, -4.4, -4.3, -4.15, -4, -3.9, -3.8, -3.65, -3.5, -3.42, -3.3, -3, -2.7, -2.45, -2.25], m = ([x, y, z]: P3): P3 => [s * x, y, z];
    const q = (a: P3, b: P3, c: P3, d: P3) => (s > 0 ? quad(m(a), m(b), m(c), m(d)) : quad(m(a), m(d), m(c), m(b)));
    const f = (z: number) => { const g = glassFoot(z); return { w: g.w - 0.002, y: g.y - 0.003 }; };
    for (let i = 0; i + 1 < Z.length; i++) {
      const z0 = Z[i], z1 = Z[i + 1], a = f(z0), b = f(z1), xi = 0.378;
      if (z0 < -4.73) { hood.push(q([a.w - 0.028, 0.47, z0], [b.w - 0.028, 0.47, z1], [b.w - 0.028, b.y - 0.006, z1], [a.w - 0.028, a.y - 0.006, z0])); continue; }
      hood.push(q([xi, a.y, z0], [xi, b.y, z1], [b.w, b.y, z1], [a.w, a.y, z0]));
      // (its inner lip, then the wall: pale down to the console, dark aft of the seat)
      hood.push(q([xi, a.y - 0.05, z0], [xi, b.y - 0.05, z1], [xi, b.y, z1], [xi, a.y, z0]));
      (z1 <= -3.79 ? light : hood).push(q([xi + 0.002, z1 <= -3.79 ? 0.34 : 0.61, z0], [xi + 0.002, z1 <= -3.79 ? 0.34 : 0.61, z1], [xi + 0.002, b.y - 0.045, z1], [xi + 0.002, a.y - 0.045, z0]));
    }
    // eight pale fasteners along the sill, two latches aft
    for (let k = 0; k < 8; k++) { const z = -4.335 + k * 0.044; white.push(cyl([s * 0.412, f(z).y - 0.003, z], [s * 0.412, f(z).y + 0.0025, z], 0.0062, 10)); }
    for (const z of [-3.72, -3.15]) metal.push(box(s * 0.41, f(z).y + 0.002, z, 0.022, 0.006, 0.05, 0.002));
    // the console: its top slopes down aft, a step up ahead; the wall beside the seat
    const zc = [-4.8, -4.512, -4.51, -4.13, -4.128, -3.8];
    for (let i = 0; i + 1 < zc.length; i += 1) light.push(q([0.236, top(zc[i]), zc[i]], [0.236, top(zc[i + 1]), zc[i + 1]], [0.38, top(zc[i + 1]), zc[i + 1]], [0.38, top(zc[i]), zc[i]]), q([0.236, 0.18, zc[i]], [0.236, 0.18, zc[i + 1]], [0.236, top(zc[i + 1]), zc[i + 1]], [0.236, top(zc[i]), zc[i]]));
    const lay = (x: number, z: number, w: number, d: number, t: number, r = 0.002) => box(s * x, top(z) + t / 2, z, w, t, d, r, z < -4.51 || z > -4.13 ? 0 : 0.13);
    for (const [z, d] of [[-4.42, 0.12], [-4.28, 0.13], [-4.02, 0.16], [-3.87, 0.1]] as P2[]) {
      black.push(lay(0.306, z, 0.104, d, 0.006));
      for (let k = 0; k < 9; k++) (k % 5 === 2 ? red : k % 3 ? metal : white).push(box(s * (0.27 + (k % 3) * 0.034), top(z) + 0.012, z - d * 0.3 + Math.floor(k / 3) * d * 0.3, 0.011, 0.014, 0.011, 0.002));
    }
    if (s < 0) for (let k = 0; k < 4; k++) (k % 2 ? black : yellow).push(box(-0.3, top(-4.16) + 0.004, -4.18 + k * 0.014, 0.06, 0.008, 0.014, 0));
    // under the side-stick and the throttle: a moulded block with an arm rest
    pale.push(box(s * 0.318, 0.532, -4.585, 0.085, 0.085, 0.13, 0.014), box(s * 0.352, 0.552, -4.44, 0.05, 0.024, 0.15, 0.01));
    black.push(cyl([s * 0.318, 0.572, -4.6], [s * 0.322, 0.605, -4.6], 0.03, 18, 0.02), box(s * 0.35, 0.567, -4.43, 0.045, 0.02, 0.1, 0.008));
    // yellow-and-black on the seat's sides
    for (let k = 0; k < 6; k++) (k % 2 ? black : yellow).push(box(s * 0.229, 0.468 - k * 0.006, -4.49 + k * 0.02, 0.006, 0.02, 0.02, 0, 0.13));
  }
  black.push(shell([at(-5.32, [[0, 0.185], [0.24, 0.185], [0.241, 0.58]]), at(-4.8, [[0, 0.185], [0.24, 0.185], [0.241, 0.66]])]), shell([at(-4.8, [[0, 0.185], [0.24, 0.185]]), at(-3.8, [[0, 0.185], [0.24, 0.185]])]));
  hood.push(quad([-0.38, 0.18, -3.8], [0.38, 0.18, -3.8], [0.38, 0.62, -3.8], [-0.38, 0.62, -3.8]), quad([-0.24, 0.18, -5.31], [0.24, 0.18, -5.31], [0.24, 0.6, -5.31], [-0.24, 0.6, -5.31]));
  // (pale cheeks beside the knees)
  for (const s of [-1, 1]) light.push(box(s * 0.238, 0.58, -4.81, 0.006, 0.17, 0.12, 0));

  // --- the seat: the back leaning 29 degrees, the pan with its cushion, the firing handle's loop between the knees
  cloth.push(prism([[-4.02, 0.905], [-4.33, 0.335], [-4.26, 0.3], [-3.94, 0.88]], -0.185, 0.185, 0.01), prism([[-4.29, 0.33], [-4.4, 0.312], [-4.64, 0.42], [-4.65, 0.36], [-4.5, 0.25], [-4.25, 0.25]], -0.2, 0.2, 0.01));
  black.push(prism([[-3.96, 0.9], [-4.24, 0.3], [-4.6, 0.34], [-4.52, 0.19], [-4.12, 0.19], [-3.88, 0.72]], -0.215, 0.215));
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI, b = ((k + 1) / 8) * Math.PI, q = (t: number): P3 => [Math.cos(t) * 0.045, 0.415 + Math.sin(t) * 0.075, -4.655 - Math.sin(t) * 0.02]; (k % 2 ? black : yellow).push(cyl(q(a), q(b), 0.0105, 10)); }

  // --- the seat's top: the broad quilted head pad, the headbox, its arms and tubes, bottles, bolsters ---------------------------------------
  {
    cloth.push(prism([[-3.942, 1.01], [-3.924, 1.188], [-3.914, 1.196], [-3.785, 1.186], [-3.785, 1.0], [-3.9, 0.995]], -0.13, 0.13, 0.006));
    cloth.push(prism([[-3.938, 0.985], [-3.941, 1.02], [-3.9, 1.02], [-3.89, 0.96]], -0.085, 0.085, 0.004));
    black.push(prism([[-3.768, 1.181], [-3.605, 1.156], [-3.498, 1.082], [-3.625, 0.89], [-3.665, 0.89], [-3.77, 1.03]], -0.131, 0.131, 0.006), prism([[-3.93, 0.9], [-3.88, 1.0], [-3.79, 1.1], [-3.73, 1.1], [-3.66, 0.9], [-3.86, 0.66], [-3.97, 0.72]], -0.085, 0.085));
    // (seams on the pad, scuffed edges on the box)
    for (const x of [-0.045, 0.045]) black.push(box(x, 1.1, -3.9345, 0.003, 0.17, 0.004, 0, 0.09));
    for (const y of [1.05, 1.13]) black.push(box(0, y, -3.94 + (y - 1.01) * 0.1, 0.25, 0.003, 0.004, 0, 0.09));
    metal.push(box(0, 1.1605, -3.601, 0.262, 0.0025, 0.004, 0, 0.3), box(0, 1.187, -3.766, 0.262, 0.0025, 0.004, 0, 0.1));
    black.push(box(0.05, 1.1625, -3.67, 0.07, 0.004, 0.06, 0.001, 0.15));
    for (const s of [-1, 1]) {
      // the arm beside the pad, the plate under it, the red-and-yellow warning
      black.push(bar([s * 0.142, 1.1, -3.925], [s * 0.17, 0.95, -3.905], 0.05, 0.02), bar([s * 0.17, 0.96, -3.9], [s * 0.18, 0.8, -3.94], 0.06, 0.022), cyl([s * 0.14, 1.1, -3.92], [s * 0.168, 1.1, -3.92], 0.017, 14), prism([[-3.93, 0.96], [-3.89, 1.03], [-3.862, 1.0], [-3.86, 0.86], [-3.93, 0.82]], s > 0 ? 0.133 : -0.153, s > 0 ? 0.153 : -0.133));
      red.push(box(s * 0.1375, 1.075, -3.64, 0.0015, 0.075, 0.03, 0, -0.5));
      for (let k = 0; k < 3; k++) yellow.push(box(s * 0.1385, 1.055 + k * 0.02, -3.629 - k * 0.011, 0.0015, 0.008, 0.024, 0, -1.1));
      // the catapult's tubes, lying along the back
      black.push(cyl([s * 0.176, 0.78, -3.905], [s * 0.176, 0.9, -3.8], 0.024, 18), cyl([s * 0.176, 0.9, -3.8], [s * 0.176, 1.0, -3.713], 0.03, 20), cyl([s * 0.176, 1.0, -3.713], [s * 0.176, 1.02, -3.696], 0.018, 14), cyl([s * 0.208, 0.8, -3.84], [s * 0.2, 0.975, -3.69], 0.02, 16));
      white.push(cyl([s * 0.176, 1.02, -3.696], [s * 0.176, 1.027, -3.69], 0.009, 10));
      // the blue bottles' caps
      blue.push(cyl([s * 0.215, 0.832, -3.832], [s * 0.247, 0.835, -3.832], 0.0165, 18));
      black.push(cyl([s * 0.246, 0.835, -3.832], [s * 0.2478, 0.835, -3.832], 0.007, 12));
      // the shoulder straps' tops out of the box, the ribbed bolsters beside the pilot
      cloth.push(pipe([[s * 0.045, 0.98, -3.93], [s * 0.05, 0.93, -3.945], [s * 0.072, 0.88, -3.985]], 0.016, 10), bar([s * 0.2, 0.775, -3.985], [s * 0.205, 0.57, -4.175], 0.06, 0.05), bar([s * 0.205, 0.57, -4.175], [s * 0.2, 0.44, -4.42], 0.06, 0.05));
    }
    blue.push(box(-0.247, 0.735, -3.985, 0.03, 0.055, 0.05, 0.006, -0.5), box(-0.256, 0.76, -3.98, 0.03, 0.02, 0.026, 0.004, -0.5));
    blue.push(cyl([0.235, 0.842, -3.9], [0.235, 0.846, -3.77], 0.013, 14), cyl([0.235, 0.846, -3.77], [0.235, 0.847, -3.735], 0.017, 14), cyl([0.235, 0.86, -3.75], [0.235, 0.885, -3.75], 0.011, 12));
    // behind the seat: hoses, a flat box on the left with its lid, a round one on the right
    black.push(box(-0.28, 0.69, -3.597, 0.12, 0.135, 0.13, 0.008), box(-0.28, 0.758, -3.6, 0.09, 0.012, 0.1, 0.004), box(-0.3, 0.645, -3.72, 0.05, 0.05, 0.06, 0.006), box(-0.1, 0.66, -3.64, 0.1, 0.08, 0.16, 0.008), box(0.1, 0.66, -3.68, 0.13, 0.09, 0.12, 0.01), cyl([0.3, 0.62, -3.62], [0.3, 0.66, -3.62], 0.035, 22));
    metal.push(cyl([-0.23, 0.66, -3.75], [-0.17, 0.68, -3.76], 0.014, 12), cyl([0.2, 0.65, -3.55], [0.26, 0.65, -3.55], 0.012, 12));
    for (let k = 0; k < 3; k++) black.push(pipe([[-0.17, 0.84 - k * 0.02, -3.76], [-0.21, 0.76 - k * 0.02, -3.73 + k * 0.012], [-0.21, 0.67, -3.7 + k * 0.016], [-0.17, 0.635, -3.66]], 0.008, 16), pipe([[0.16, 0.84 - k * 0.02, -3.74], [0.21, 0.75 - k * 0.02, -3.7 + k * 0.012], [0.22, 0.67, -3.66 + k * 0.016], [0.15, 0.635, -3.58]], 0.007, 16));
  }

  // --- behind it: the floor, the post up to the hoop's top and the arms to its feet, two wire guards, the ribbed cover ----------------------
  {
    const Y = [[-3.3, 0.964], [-3.0, 0.976], [-2.8, 0.932], [-2.6, 0.896], [-2.4, 0.868], [-2.2, 0.845]] as P2[];
    const h = (z: number) => { let i = 0; while (i + 2 < Y.length && z > Y[i + 1][0]) i++; return Y[i][1] + ((Y[i + 1][1] - Y[i][1]) * (z - Y[i][0])) / (Y[i + 1][0] - Y[i][0]); };
    const row = (z: number, d = 0): P3[] => { const y1 = h(z) + d, y0 = 0.638, w = 0.29 + d, n = 2.35; return Array.from({ length: 17 }, (_, i): P3 => { const a = (i / 16) * (Math.PI / 2); return [w * Math.sin(a) ** (2 / n), y0 + (y1 - y0) * Math.cos(a) ** (2 / n), z]; }); };
    const rows: P3[][] = [row(-3.3)];
    for (const z of [-3.155, -3.0, -2.843, -2.69, -2.54]) for (const [dz, d] of [[-0.016, 0], [-0.01, 0.013], [0, 0.018], [0.01, 0.013], [0.016, 0]]) rows.push(row(z + dz, d));
    rows.push(row(-2.48), row(-2.47, -0.008), row(-2.468, -0.03), row(-2.468).map(([x, , z]): P3 => [x, 0.638, z]));
    hood.push(shell(rows));
    // (its front, a dark wall with a frame)
    black.push(shell([row(-3.3).map(([x, , z]): P3 => [x, 0.638, z]), row(-3.3)].reverse()), shell([row(-3.301, 0.004), row(-3.301, -0.02).map(([x, y]): P3 => [x, y, -3.306])]));
    hood.push(shell([at(-3.8, [[0, 0.62], [0.38, 0.62]]), at(-3.49, [[0, 0.62], [0.38, 0.62]]), at(-3.488, [[0, 0.668], [0.38, 0.668]]), at(-3.44, [[0, 0.668], [0.38, 0.668]]), at(-3.438, [[0, 0.638], [0.38, 0.638]]), at(-2.2, [[0, 0.638], [0.38, 0.65]])]));
    black.push(bar([0, 0.91, -3.385], [0, 1.165, -3.303], 0.05, 0.04), cyl([-0.035, 0.915, -3.38], [0.035, 0.915, -3.38], 0.03, 18));
    for (const s of [-1, 1]) {
      black.push(bar([s * 0.02, 0.9, -3.39], [s * 0.33, 0.755, -3.43], 0.045, 0.03), bar([s * 0.03, 0.94, -3.375], [s * 0.2, 1.1, -3.33], 0.026, 0.02));
      light.push(box(s * 0.13, 0.785, -3.44, 0.1, 0.085, 0.035, 0.012, -0.2), cyl([s * 0.13, 0.79, -3.46], [s * 0.13, 0.79, -3.485], 0.014, 14));
      for (let k = 0; k < 5; k++) mesh.push(box(s * (0.09 + k * 0.02), 0.785, -3.464, 0.0016, 0.1, 0.0016, 0, -0.2), box(s * 0.13, 0.745 + k * 0.02, -3.456 - k * 0.004, 0.11, 0.0016, 0.0016, 0));
    }
  }

  // --- the bow, the hoop and the glass's end from inside: black channels; three mirrors, two handles ------------------------------------------
  {
    const off = (f: (y: number) => number, d: number) => (y: number) => f(y) + d;
    const channel = (a: (y: number) => number, b: (y: number) => number, d: number) => flip(glassSheet(a, b, [0, 0.04, 0.2, 0.8, 0.96, 1], [-0.002, -d * 0.55, -d, -d, -d * 0.55, -0.002]));
    hood.push(channel(off(FRAMES.bow[0], 0.004), off(FRAMES.bow[1], -0.002), 0.036), channel(off(FRAMES.hoop[0], 0.004), off(FRAMES.hoop[1], -0.004), 0.03));
    // the mirrors: pieces of a band just behind the bow
    const b = glassSheet(off(FRAMES.bow[1], 0.004), off(FRAMES.bow[1], 0.0045), [0, 1], [-0.012, -0.052]), p = b.attributes.position, n = p.count / 2;
    const piece = (ok: (x: number, y: number) => boolean, into: G, dz: number) => {
      for (let i = 0; i + 1 < n; i++) {
        const mx = (p.getX(i) + p.getX(i + 1)) / 2, my = (p.getY(i) + p.getY(i + 1)) / 2;
        if (!ok(mx, my)) continue;
        const c = (k: number): P3 => [p.getX(k), p.getY(k), p.getZ(k) + dz];
        into.push(quad(c(i), c(i + n), c(i + n + 1), c(i + 1)), quad(c(i), c(i + 1), c(i + n + 1), c(i + n)));
      }
    };
    piece((x, y) => Math.abs(x) < 0.115 && y > 1, mirror, 0.004);
    piece((x, y) => y > 0.86 && y < 1.0, mirror, 0.004);
    piece((x, y) => Math.abs(x) < 0.13 && y > 1, black, 0);
    piece((x, y) => y > 0.84 && y < 1.02, black, 0);
    for (const s of [-1, 1]) light.push(pipe([[s * 0.392, 0.832, -4.43], [s * 0.378, 0.828, -4.4], [s * 0.374, 0.79, -4.372], [s * 0.376, 0.735, -4.36], [s * 0.392, 0.712, -4.375]], 0.0075, 18));
  }

  inside(hood, new THREE.MeshStandardMaterial({ color: 0x353431, roughness: 0.85, metalness: 0.03, side: THREE.DoubleSide }), 'cockpit-hood');
  inside(black, new THREE.MeshStandardMaterial({ color: 0x242321, roughness: 0.75, metalness: 0.05 }), 'cockpit-black');
  inside(pale, new THREE.MeshStandardMaterial({ color: 0x8d8b85, roughness: 0.6, metalness: 0.1 }), 'cockpit-pale');
  inside(light, new THREE.MeshStandardMaterial({ color: 0x75736d, roughness: 0.65, metalness: 0.1 }), 'cockpit-consoles');
  inside(metal, new THREE.MeshStandardMaterial({ color: 0x4d4f50, roughness: 0.6, metalness: 0.3 }), 'cockpit-metal');
  inside(cloth, new THREE.MeshStandardMaterial({ color: 0x34352f, roughness: 0.92, metalness: 0 }), 'seat-cloth');
  inside(blue, new THREE.MeshStandardMaterial({ color: 0x3f9fb8, roughness: 0.5 }), 'seat-bottles');
  inside(yellow, new THREE.MeshStandardMaterial({ color: 0xb0791c, roughness: 0.6 }), 'seat-handles');
  inside(red, new THREE.MeshStandardMaterial({ color: 0x9c2b22, roughness: 0.6 }), 'seat-marks');
  inside(white, new THREE.MeshStandardMaterial({ color: 0xc9cbc9, roughness: 0.5, metalness: 0.1 }), 'cockpit-white');
  inside(mirror, new THREE.MeshStandardMaterial({ color: 0xdfe3e5, roughness: 0.18, metalness: 0.55 }), 'cockpit-mirrors');
  inside(mesh, new THREE.MeshStandardMaterial({ color: 0x8b8d8d, roughness: 0.6, metalness: 0.4 }), 'cockpit-mesh');
  inside(lens, new THREE.MeshStandardMaterial({ color: 0xf0e3c0, roughness: 0.25, metalness: 0.05, emissive: 0x4a4128 }), 'hud-lens');
  inside(lit, new THREE.MeshBasicMaterial({ color: 0x7fa892 }), 'cockpit-lit');
  inside(screens, new THREE.MeshStandardMaterial({ color: 0x0c1012, roughness: 0.2, metalness: 0.1 }), 'cockpit-screens');
}
