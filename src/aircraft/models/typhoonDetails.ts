// The Typhoon's small parts: the infra-red sensor's ball in its housing ahead of the windscreen (left), the refuelling probe's fairing
// (right), the air-data vanes and aerials round the nose, the foreplanes' pivots, the strakes under the cockpit, the grilles where the
// wing meets the intake, the gun's fairing (right), the scoops, drains and missile launchers' slots underneath, the arrester hook, the
// flaps' fairings with the flare dispensers, the scoop at the foot of the fin, the brake parachute's cover and the warner's stub between
// the nozzles, what sits on the wingtip pods, the lights, and the air brake behind the cockpit with its bay and jack.
// Where they are and how big: measured on "Typhoon FGR.4 (War Thunder)" by KojfDiscord (Sketchfab, CC BY), mostly to about 2 cm; the air
// brake (the model's stays shut): the panel's outline from the model, how it opens and its insides from photographs taken at landings.
// GUESS: the air brake's jack and ribs, how deep its bay is; the hook's thickness.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, lathe, mirror, strip } from './kit';
import { unitRod } from './gear';
import { cut, below } from './f16Gear';
import { bar } from './f15exCockpit';
import { decal } from './f35aDetails';
import { box, cyl, pipe, sheet, flank, prism } from './f35aCockpit';
import { skinX, skinY, foilAt, wing, depthOf, finPoint, finDepth, fin as finPlane, flapHinge, through, FAIR_Z } from './typhoonShape';

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const top = (x: number, z: number) => skinY(Math.abs(x), z, true), bot = (x: number, z: number) => skinY(Math.abs(x), z, false);
const under = (x: number, z: number) => foilAt(wing, x, Math.min(1, Math.max(0, depthOf(wing, x, z))))[0];
/** on the body's side [z, y], on its back and belly [x, z] */
const onSide = (s: number) => (z: number, y: number) => V(s * skinX(y, z), y, z), onTop = (x: number, z: number) => V(x, top(x, z), z), onBelly = (x: number, z: number) => V(x, bot(x, z), z);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0), out = (s: number, y = 0) => V(s, y, 0);
const both = (g: Geo): Geo[] => [g, mirror(g.clone())];
const rect = (a0: number, b0: number, a1: number, b1: number): P2[] => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
const oval = (a: number, b: number, ra: number, rb = ra, n = 22): P2[] => range(n, (i): P2 => [a + Math.cos((i / n) * 2 * Math.PI) * ra, b + Math.sin((i / n) * 2 * Math.PI) * rb]);
/** a round or square-shouldered body along z: rows of z, middle x and y, half width, half height, squareness */
type Row = readonly [number, number, number, number, number, number?];
export function pod(rows: readonly Row[], n = 28): Geo {
  const ringOf = ([z, cx, cy, rx, ry, k = 2]: Row): P3[] => range(n + 1, (i): P3 => { const t = ((i % n) / n) * 2 * Math.PI, c = -Math.cos(t), s = Math.sin(t); return [cx + Math.sign(c) * Math.abs(c) ** (2 / k) * rx, cy + Math.sign(s) * Math.abs(s) ** (2 / k) * ry, z]; });
  return sheet(rows.map(ringOf));
}
/** rows between keyed ones, smoothly */
export const eased = (keys: readonly Row[], n: number, k?: number): Row[] => {
  const z = keys.map((r) => r[0]), f = [1, 2, 3, 4].map((c) => through(z, keys.map((r) => r[c] as number), true));
  return range(n + 1, (i): Row => { const u = i / n, q = mix(z[0], z[z.length - 1], (1 - Math.cos(u * Math.PI)) / 2); return [q, f[0](q), f[1](q), Math.max(0, f[2](q)), Math.max(0, f[3](q)), k]; });
};
/** a thin plate standing in the plane of the jet's length: outline [z, y] about x, w thick */
const fin = (o: P2[], x: number, w: number) => prism(o, x - w / 2, x + w / 2, Math.min(0.003, w * 0.3));

/** the flaps' fairings under the wing: where across, half width; the fixed part and the part that moves with the flap */
export const FAIRINGS = [{ x: 2.118, w: 0.085, z0: 1.45, deep: 0.182 }, { x: 3.724, w: 0.07, z0: 3.05, deep: 0.132 }] as const;
export function fairing(i: 0 | 1, moving: boolean): Geo {
  const { x, w, z0, deep } = FAIRINGS[i], full = z0 + (i ? 0.38 : 0.5), z1 = 4.4, end = 4.83, hinge = flapHinge(x) + 0.05;
  const size = (z: number) => (z < full ? Math.max(0.02, Math.sin(((z - z0) / (full - z0)) * (Math.PI / 2)) ** 0.8) : z < z1 ? 1 : Math.max(0.04, 1 - ((z - z1) / (end - z1)) ** 1.15));
  const zs = moving ? [hinge + 0.006, ...[4.35, 4.42, 4.5, 4.58, 4.66, 4.74, 4.8].filter((z) => z > hinge + 0.02), end] : [z0, z0 + 0.04, ...range(6, (k) => mix(z0 + 0.1, full, k / 5)), ...range(5, (k) => mix(full, hinge, (k + 1) / 5))];
  const row = (z: number): P3[] => { const k = size(z), y = under(x, z), d = deep * k ** 0.9, h = w * k ** 0.7; return [[-1, 0.02], [-1, -0.45], [-0.96, -0.72], [-0.8, -0.92], [-0.5, -1], [0, -1.01], [0.5, -1], [0.8, -0.92], [0.96, -0.72], [1, -0.45], [1, 0.02]].map(([a, b]): P3 => [x + a * h, b > 0 ? y + b : y + b * d, z]).reverse(); };
  const rows = zs.map(row), cap = (r: P3[], fore: boolean) => { const c: P3 = [x, r[0][1], r[0][2]]; return sheet(fore ? [r.map(() => c), r] : [r, r.map(() => c)]); };
  return join([sheet(rows), moving ? cap(rows[0], true) : cap(rows[rows.length - 1], false)]);
}

export function buildDetailsTyphoon(v: AirframeVisual, skin: (g: Geo) => THREE.Mesh): void {
  const add = (g: Geo[], m: THREE.Material, shadow = true) => {
    const mesh = v.addMesh(join(g.map((q) => strip(q))), m, v.body, shadow);
    mesh.userData.detail = true;
    return mesh;
  };
  const body: Geo[] = [], black: Geo[] = [], shade: Geo[] = [], grey: Geo[] = [], steel: Geo[] = [], glow: Geo[] = [], tray: Geo[] = [], ball: Geo[] = [], white: Geo[] = [], pale: Geo[] = [], red: Geo[] = [];

  // --- the infra-red sensor: a ball in a teardrop housing, left of the windscreen ----------------------------------------------------------
  body.push(pod([[-5.843, -0.385, 0.553, 0.004, 0.004, 2.2], [-5.838, -0.385, 0.553, 0.052, 0.046, 2.2], [-5.822, -0.385, 0.56, 0.082, 0.078, 2.2], [-5.8, -0.385, 0.576, 0.094, 0.11, 2.2], [-5.775, -0.386, 0.594, 0.098, 0.138, 2.2], [-5.748, -0.387, 0.604, 0.0985, 0.153, 2.2],
    ...eased([[-5.72, -0.388, 0.607, 0.098, 0.154], [-5.6, -0.393, 0.606, 0.098, 0.153], [-5.4, -0.408, 0.575, 0.091, 0.14], [-5.2, -0.436, 0.535, 0.072, 0.105], [-5.05, -0.465, 0.51, 0.05, 0.066], [-4.9, -0.5, 0.492, 0.012, 0.012]], 14, 2.2), [-4.88, -0.505, 0.49, 0.001, 0.001, 2.2]], 32));
  {
    // (a round window in the slope of its front: the rim, a dark well, the glass standing a little proud of it)
    const c = V(-0.387, 0.668, -5.801), n = V(-0.1, 0.44, -0.9).normalize(), turn = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n), seat = (g: Geo, d: number) => strip(g.applyQuaternion(turn).translate(c.x + n.x * d, c.y + n.y * d, c.z + n.z * d));
    body.push(seat(new THREE.TorusGeometry(0.071, 0.0125, 12, 44), 0.002));
    black.push(seat(new THREE.TorusGeometry(0.06, 0.006, 8, 40), 0.008));
    ball.push(seat(new THREE.SphereGeometry(0.062, 30, 12, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.5), 0.004));
  }
  // --- the refuelling probe's fairing on the right ----------------------------------------------------------------------------------------
  body.push(pod([...eased([[-5.565, 0.432, 0.536, 0.001, 0.001], [-5.5, 0.44, 0.54, 0.022, 0.022], [-5.35, 0.462, 0.552, 0.048, 0.048], [-5.15, 0.484, 0.566, 0.065, 0.065], [-4.95, 0.501, 0.576, 0.07, 0.07], [-4.7, 0.517, 0.584, 0.07, 0.07], [-4.6, 0.522, 0.586, 0.068, 0.068]], 24), [-4.555, 0.524, 0.587, 0.06, 0.06], [-4.522, 0.525, 0.587, 0.044, 0.044], [-4.505, 0.526, 0.587, 0.022, 0.022], [-4.5, 0.526, 0.587, 0.001, 0.001]]));
  // --- a small blade ahead of the windscreen, four vanes under the nose with their forward-pointing tubes, a black blade under it ------------
  body.push(fin([[-5.915, 0.63], [-5.835, 0.65], [-5.845, 0.715], [-5.862, 0.717]], 0.07, 0.008));
  for (const [x, y] of [[0.39, -0.135], [0.185, -0.268]] as P2[]) for (const s of [-1, 1]) {
    const n = V(s * x, (y - 0.12) * 1.15, 0).normalize(), m = new THREE.Matrix4().makeBasis(V(0, 0, 1).cross(n), n, V(0, 0, 1)).setPosition(s * x, y, 0);
    grey.push(fin([[-5.89, -0.03], [-5.79, -0.03], [-5.735, 0.062], [-5.758, 0.066]], 0, 0.008).applyMatrix4(m), cyl([0, 0.061, -5.77], [0, 0.066, -5.735], 0.006, 10).applyMatrix4(m), cyl([0, 0.058, -5.8], [0, 0.0615, -5.768], 0.003, 8, 0.006).applyMatrix4(m));
  }
  black.push(fin([[-5.365, -0.27], [-5.265, -0.27], [-5.275, -0.37], [-5.335, -0.37]], 0, 0.02));
  // --- a flush inlet on the left, the foreplanes' pivots, the strakes ----------------------------------------------------------------------
  black.push(decal([[-5.5, 0.262], [-5.36, 0.226], [-5.36, 0.306]], onSide(-1), out(-1), 0.0025));
  for (const s of [-1, 1]) {
    body.push(strip(new THREE.SphereGeometry(1, 28, 20).scale(0.055, 0.088, 0.142).rotateY(-s * 0.07).translate(s * 0.562, 0.148, -5.085)), strip(new THREE.SphereGeometry(0.031, 16, 12).translate(s * 0.6, 0.135, -4.915)));
    // (a shelf with a round nose, cut square aft, in a shallow dark hollow)
    const o: P2[] = [[0.6, -3.545], [0.7, -3.54], [0.768, -3.51], [0.818, -3.455], [0.842, -3.38], [0.858, -3.1], [0.878, -2.68], [0.877, -2.63], [0.852, -2.605], [0.6, -2.595]], sh = new THREE.Shape();
    o.forEach(([x, z], i) => (i ? sh.lineTo(x, -z) : sh.moveTo(x, -z)));
    const g = strip(new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.006, bevelSegments: 3 }).rotateX(-Math.PI / 2).translate(0, 0.289, 0));
    body.push(s > 0 ? g : mirror(g));
    const slot = (r: number): P2[] => range(28, (i): P2 => { const t = Math.PI / 2 + (i / 27) * Math.PI * 2, q = i < 14 ? -3.51 : -2.63; return [q + Math.cos(i < 14 ? Math.PI / 2 + (i / 13) * Math.PI : -Math.PI / 2 + ((i - 14) / 13) * Math.PI) * r * 1.2 + t * 0, 0.297 + Math.sin(i < 14 ? Math.PI / 2 + (i / 13) * Math.PI : -Math.PI / 2 + ((i - 14) / 13) * Math.PI) * r]; });
    shade.push(decal(slot(0.038), onSide(s), out(s), 0.0045, 14));
    grey.push(decal(slot(0.031), onSide(s), out(s), 0.0075, 14));
  }
  // --- formation strips: three lengths in a dark frame ------------------------------------------------------------------------------------
  for (const s of [-1, 1]) {
    tray.push(decal(rect(-3.503, 0.492, -2.532, 0.563), onSide(s), out(s, 0.3), 0.005, 14));
    for (const [a, b] of [[-3.49, -3.19], [-3.175, -2.885], [-2.87, -2.545]]) glow.push(decal(rect(a, 0.5, b, 0.555), onSide(s), out(s, 0.3), 0.0095, 14));
  }
  // --- between the body and the intake: the slot air's oval outlet, a round hole, the fine slits on the box's shoulder, the big grille -----------
  for (const s of [-1, 1]) {
    black.push(decal(range(24, (i): P2 => { const t = (i / 24) * 2 * Math.PI, a = Math.cos(t) * 0.112, b = Math.sin(t) * 0.043; return [-2.7 + a, -0.062 + b + a * 0.24]; }), onSide(s), out(s, -0.6), 0.003), decal(oval(-3.61, -0.105, 0.036, 0.03), onSide(s), out(s, -0.6), 0.003));
    for (let k = 0; k < 19; k++) { const z = -3.035 + k * 0.0256; shade.push(decal(rect(z - 0.0035, -0.226, z + 0.0035, -0.17), onSide(s), out(s, 0.3), 0.002, 3)); }
    for (let k = 0; k < 13; k++) { const z = -2.155 + k * 0.0444, lo = [-0.283, -0.27, -0.264][k] ?? mix(-0.262, -0.19, (k - 3) / 9), hi = [-0.215, -0.166][k] ?? -0.04; black.push(decal(range(12, (i): P2 => { const u = i < 6 ? i / 5 : (11 - i) / 5; return [z + (i < 6 ? 0.0095 : -0.0095) - 0.02 * Math.sin(Math.PI * Math.min(1, Math.max(0, (mix(lo, hi, u) + 0.12) / 0.16))) * (k > 1 ? 0.35 : 0), mix(lo, hi, u)]; }), onSide(s), out(s, 0.2), 0.003, 1)); }
    grey.push(decal(rect(-2.075, -0.125, -1.6, -0.116), onSide(s), out(s, 0.2), 0.0055, 10));
  }
  steel.push(cyl([-0.905, -0.455, -2.6], [-0.93, -0.456, -2.6], 0.043, 26, 0.04));
  black.push(cyl([-0.929, -0.456, -2.6], [-0.9315, -0.456, -2.6], 0.026, 20));
  // --- the auxiliary power's exhaust on the left, two pairs of red caps are paint; the spine's beacon; the scoops on the deck ------------------
  black.push(decal(oval(-1.068, 0.6, 0.062, 0.1, 30), onTop, V(-0.5, 0.86, 0), 0.004, 8));
  steel.push(strip(new THREE.TorusGeometry(1, 0.08, 8, 40).scale(0.066, 0.104, 0.05).rotateX(-Math.PI / 2).rotateZ(Math.atan2(top(1.12, 0.6) - top(1.02, 0.6), -0.1) + Math.PI).translate(-1.068, top(1.068, 0.6) + 0.002, 0.6)));
  { const y = top(0, 1.375); grey.push(pod([[1.275, 0, y, 0.001, 0.001], [1.285, 0, y, 0.024, 0.02], [1.31, 0, y, 0.036, 0.034], [1.4, 0, y - 0.002, 0.036, 0.034], [1.46, 0, y - 0.006, 0.02, 0.018], [1.475, 0, y - 0.008, 0.001, 0.001]], 18)); }
  for (const s of [-1, 1]) {
    const x0 = s * 0.365, y = (z: number) => top(0.365, z), w = 0.055;
    const g = sheet([[4.965, 0.001], [5.02, 0.016], [5.09, 0.034], [5.15, 0.046]].map(([z, h]): P3[] => [[x0 - w, y(z) - 0.035, z], [x0 - w * 0.9, y(z) + h + 0.012, z], [x0 + w * 0.9, y(z) + h - 0.012, z], [x0 + w, y(z) - 0.06, z]]));
    body.push(g);
    black.push(sheet([[[x0 - w * 0.9, y(5.147) + 0.052, 5.147], [x0 + w * 0.9, y(5.147) + 0.03, 5.147]], [[x0 - w, y(5.147) - 0.035, 5.146], [x0 + w, y(5.147) - 0.06, 5.146]]] as P3[][]));
  }

  // --- the scoop at the foot of the fin: a round mouth, square flanks, a slot across its end; and the plate from there into the fin -------------
  {
    const K: Row[] = [[3.222, 0, 1.006, 0.104, 0.106], [3.24, 0, 1.006, 0.111, 0.114], [3.3, 0, 1.0, 0.115, 0.125], [3.42, 0, 0.972, 0.119, 0.156], [3.6, 0, 0.94, 0.125, 0.186], [3.85, 0, 0.922, 0.131, 0.199], [4.1, 0, 0.91, 0.133, 0.202], [4.3, 0, 0.897, 0.133, 0.202], [4.415, 0, 0.888, 0.131, 0.202]], q = through([3.222, 3.42, 3.8, 4.415], [2, 2.5, 3.6, 4]);
    const rows = eased(K, 24).map((r): Row => [r[0], r[1], r[2], r[3], r[4], q(r[0])]);
    body.push(pod(rows, 40), pod([[3.222, 0, 1.006, 0.093, 0.095], [3.216, 0, 1.006, 0.099, 0.101], [3.222, 0, 1.006, 0.104, 0.106]], 40));
    black.push(sheet([[3.222, 0.093, 0.095], [3.36, 0.08, 0.082], [3.362, 0.001, 0.001]].map(([z, a, b]) => range(29, (i): P3 => { const t = (i / 28) * 2 * Math.PI; return [Math.cos(t) * a, 1.006 + Math.sin(t) * b, z]; }))));
    for (const s of [-1, 1]) {
      const w = (y: number) => { const u = Math.abs((y - 0.888) / 0.202); return 0.131 * Math.max(0, 1 - u ** 4) ** 0.25; }, Y = [0.7, 0.78, 0.86, 0.94, 1.0, 1.04, 1.07];
      black.push(flank(s, Y.map((y) => [[0.04, y, 4.4155], [w(y) + 0.0004, y, 4.4155]] as P3[])));
      // (the plate: its face runs from the slot into the fin's side)
      const f = (y: number, z: number) => Math.abs(finPoint(y, Math.max(0.001, finDepth(y, z)))[1][0]), Z = [4.436, 4.5, 4.6, 4.7, 4.8, 4.9, 5.0], g = Z.map((z, i): P3[] => { const hi = mix(1.075, 1.05, i / 6); return range(8, (j): P3 => { const y = mix(0.72, hi, j / 7), k = 1 - i / 6; return [Math.max(f(y, z) + 0.0015, mix(f(y, z), 0.128 - (j === 7 ? 0.012 : 0), k * k * (3 - 2 * k)) + 0.0015), y, z]; }); });
      const face = sheet(s > 0 ? g.map((r) => [...r].reverse()) : g.map((r) => r.map(([x, y, z]): P3 => [-x, y, z])));
      body.push(face);
      const lid = Z.map((z, i): P3[] => { const [x, y] = g[i][7]; return [[0.02, y + 0.002, z], [x, y, z]]; });
      body.push(flank(s, lid));
      black.push(flank(s, [[[0.03, 1.07, 4.432], [g[0][7][0] - 0.004, 1.07, 4.432]], [[0.03, 0.72, 4.432], [g[0][0][0] - 0.004, 0.72, 4.432]]] as P3[][]));
    }
  }

  // --- between the nozzles: the brake parachute's cover, the missile warner's stub over it, the latch ------------------------------------------
  // (the housing ends in a flat plate: the stub in its collar, a row of rivets, a tall arched cover, and under that the round door of the parachute
  // with its shoulders, a bolted bracket on either side and the latch below. After photographs from right behind; GUESS: its size to 1-2 cm)
  {
    const Z = FAIR_Z, J = 0.4, T = 0.578, B = 0.2, W = 0.096, C = 0.265, R = 0.137, half = (k: number) => range(k + 1, (i) => Math.cos((i / k) * Math.PI));
    const ridge = (x: number, y: number) => 0.078 * Math.sqrt(Math.max(0, 1 - ((y - J) / (y > J ? T - J : J - B)) ** 2 - (x / W) ** 2));
    const face = (x: number, y: number) => { const d = 0.05 * Math.sqrt(Math.max(0, 1 - (Math.hypot(x, y - C) / R) ** 5)), r = ridge(x, y), k = 0.02, h = Math.max(0, k - Math.abs(d - r)) / k; return Math.max(d, r) + (h * h * k) / 4; };
    /** a cover as rows from below: its half width, how far it stands out, and a rim that goes in to the plate */
    const cover = (ys: number[], w: (y: number) => number, z: (x: number, y: number) => number): P3[][] => ys.map((y) => { const q = half(30).map((t): P3 => [t * w(y), y, Z + z(t * w(y), y)]); return [[q[0][0], y, Z - 0.012], ...q, [q[30][0], y, Z - 0.012]]; });
    const arch = cover(range(19, (i) => J - 0.01 + (T - J + 0.01) * Math.sin((i / 18) * (Math.PI / 2))), (y) => Math.max(0.0005, W * Math.sqrt(Math.max(0, 1 - (Math.max(0, y - J) / (T - J)) ** 2))) + 0.004, (x, y) => 0.012 + ridge(x, y));
    const edge = (y: number) => { const c = Math.sqrt(Math.max(0, R * R - (y - C) ** 2)), k = 0.03, n = y > C ? W + 0.007 : 0, h = Math.max(0, k - Math.abs(c - n)) / k; return Math.max(0.0005, y > C ? Math.min(R, Math.max(c, n) + (h * h * k) / 4) : c); };
    const door = cover([...range(17, (i) => C - R * Math.cos((i / 16) * (Math.PI / 2))), ...range(14, (i) => mix(C, J, (i + 1) / 14))], edge, (x, y) => 0.02 + face(x, y));
    door.push(door[door.length - 1].map(([x, y]): P3 => [x, y, Z - 0.012]));
    // (their backs: the door and the collar stand out past the housing, and show from ahead)
    const back = door.map((r): P3[] => [r[r.length - 1], [0, r[0][1], Z - 0.012], r[0]]);
    body.push(sheet(arch), sheet(door), sheet(back), pod([[6.7, 0, 0.6485, 0.056, 0.056], [6.7, 0, 0.6485, 0.068, 0.068], [6.734, 0, 0.6485, 0.068, 0.068], [6.738, 0, 0.6485, 0.064, 0.064], [6.738, 0, 0.6485, 0.056, 0.056]], 32));
    const stud = (x: number, y: number, z: number, r: number) => cyl([x, y, z - 0.004], [x, y, z + 0.0022], r, 12, r * 0.75);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) grey.push(stud(s * (0.046 + i * 0.019), 0.571, Z, 0.0052));
      const o: P2[] = [[0.1, 0.364], [0.186, 0.364], [0.142, 0.302], [0.1, 0.302]], sh = new THREE.Shape(o.map(([x, y]) => new THREE.Vector2(s * x, y)));
      steel.push(strip(new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false }).translate(0, 0, Z - 0.002)));
      for (const [x, y] of [[0.171, 0.355], [0.151, 0.334], [0.148, 0.356]] as P2[]) grey.push(stud(s * x, y, Z + 0.006, 0.0042));
      for (const [x, y] of [[0.078, 0.29], [0.084, 0.25], [0.066, 0.2]] as P2[]) grey.push(stud(s * x, y, Z + 0.02 + face(x, y), 0.0045));
    }
    for (const [x, y] of [[0, 0.492], [-0.014, 0.469], [0.014, 0.469]] as P2[]) black.push(cyl([x, y, Z + 0.006 + ridge(x, y)], [x, y, Z + 0.0135 + ridge(x, y)], 0.0052, 14));
  }
  body.push(pod([[6.55, 0, 0.648, 0.058, 0.058], ...range(10, (i): Row => { const a = (i / 9) * (Math.PI / 2), r = Math.max(0.0006, 0.058 * Math.cos(a)); return [7.032 + 0.058 * Math.sin(a), 0, 0.65, r, r]; })], 28));
  steel.push(box(0, 0.12, 6.745, 0.05, 0.02, 0.045, 0.004), cyl([-0.036, 0.113, 6.76], [0.036, 0.113, 6.76], 0.008, 10), bar([0, 0.113, 6.745], [0, -0.12, 6.735], 0.02, 0.014));

  // --- the gun's fairing on the right: a long swelling into the wing's root, an oval cover at its nose; fine slits under it ----------------------
  {
    const rows: Row[] = eased([[-2.44, 0.9, -0.392, 0.001, 0.001], [-2.4, 0.905, -0.392, 0.05, 0.05], [-2.28, 0.915, -0.394, 0.074, 0.083], [-2.05, 0.93, -0.4, 0.09, 0.098], [-1.7, 0.952, -0.408, 0.104, 0.1], [-1.35, 0.98, -0.41, 0.108, 0.09], [-1.0, 1.02, -0.408, 0.1, 0.07], [-0.55, 1.08, -0.405, 0.05, 0.03], [-0.4, 1.1, -0.404, 0.001, 0.001]], 26);
    body.push(pod(rows, 28));
    const at = (z: number, y: number) => { let i = 0; while (i + 2 < rows.length && z > rows[i + 1][0]) i++; const a = rows[i], b = rows[i + 1], t = (z - a[0]) / (b[0] - a[0]), [cx, cy, rx, ry] = [1, 2, 3, 4].map((c) => mix(a[c] as number, b[c] as number, t)); return V(cx + rx * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2)), y, z); };
    shade.push(decal(oval(-2.285, -0.392, 0.088, 0.058), at, out(1), 0.004));
    body.push(decal(oval(-2.285, -0.392, 0.079, 0.05), at, out(1), 0.008));
    for (let k = 0; k < 16; k++) if (k !== 8) { const z = -1.86 + k * 0.02; shade.push(decal(rect(z - 0.003, -0.556, z + 0.003, -0.53), onSide(1), out(1), 0.002, 2)); }
  }

  // --- the flaps' fairings: the fixed parts; the flare dispenser's two rows of cells on the inner ones ------------------------------------------
  for (const i of [0, 1] as const) body.push(...both(fairing(i, false)));
  for (let k = 0; k < 16; k++) { const z = 2.44 + k * 0.0466, x = FAIRINGS[0].x + (k % 2 ? 0.026 : -0.026); black.push(...both(strip(new THREE.CircleGeometry(0.0175, 14).rotateX(Math.PI / 2).translate(x, under(FAIRINGS[0].x, z) - FAIRINGS[0].deep * 1.012 - 0.0015, z)))); }

  belly(body, black, shade, grey, steel);
  // --- the plate with round holes hanging under the intake's ramp: the slot that draws off its slow air
  for (const s of [-1, 1]) {
    const y = (x: number) => -0.411 + 0.222 * x * x, xs = range(13, (i) => mix(0.105, 0.765, i / 12)), at = (x: number, t: number): P3 => [s * x, y(x) - 0.012 - 0.058 * t, mix(-3.03, -2.955, t)];
    const rows = [xs.map((x): P3 => { const q = at(x, 0); return [q[0], q[1] + 0.02, q[2]]; }), xs.map((x) => at(x, 0)), xs.map((x) => at(x, 1)), xs.map((x): P3 => { const q = at(x, 1); return [q[0], q[1] + 0.09, q[2] + 0.03]; })];
    grey.push(sheet(s > 0 ? rows.map((r) => [...r].reverse()) : rows));
    for (let i = 0; i < 7; i++) black.push(decal(oval(0.17 + i * 0.09, 0.5, 0.027, 0.34, 18), (a, b) => V(...at(a, b)), V(0, -0.8, -0.6), 0.006, 2));
  }

  // --- the wingtip pods: a small scoop near the front and one aft, the jammers' blister on the side, the yellow lamps, a blade under each --------
  for (const s of [-1, 1]) {
    const cx = s * 5.364, cy = (z: number) => -0.42 + (z - 3.2) * 0.0633, R = 0.1355, at = (z: number, a: number) => V(cx + s * Math.cos(a) * R, cy(z) + Math.sin(a) * R, z), n = (a: number) => V(s * Math.cos(a), Math.sin(a), 0);
    for (const [z, a] of (s < 0 ? [[3.42, 0.66], [4.94, 0.66]] : [[3.42, -0.6], [5.18, -0.5]]) as P2[]) { const p = at(z, a), d = n(a); body.push(pod([[z - 0.075, p.x, p.y, 0.001, 0.001], [z - 0.06, p.x, p.y, 0.026, 0.026], [z - 0.02, p.x, p.y, 0.034, 0.034], [z + 0.03, p.x, p.y, 0.026, 0.026], [z + 0.075, p.x - d.x * 0.01, p.y - d.y * 0.01, 0.002, 0.002]], 16)); }
    const o = (z: number, a: number, w: number, h: number, k = 5): P2[] => (k ? range(20, (i): P2 => { const t = (i / 20) * 2 * Math.PI; return [z + Math.cos(t) * w, a + Math.sin(t) * h]; }) : rect(z - w, a - h, z + w, a + h));
    shade.push(decal(o(4.275, 0.05, 0.158, 0.3), at, out(s), 0.004, 2));
    black.push(pod([[4.25, cx + s * 0.13, cy(4.3) + 0.012, 0.0005, 0.0005], [4.251, cx + s * 0.13, cy(4.3) + 0.012, 0.0225, 0.0345]]));
    body.push(pod([[4.235, cx + s * 0.128, cy(4.3) + 0.012, 0.018, 0.034], [4.26, cx + s * 0.132, cy(4.3) + 0.012, 0.028, 0.036], [4.33, cx + s * 0.131, cy(4.33) + 0.012, 0.027, 0.034], [4.42, cx + s * 0.127, cy(4.42) + 0.01, 0.015, 0.02], [4.455, cx + s * 0.124, cy(4.45) + 0.01, 0.002, 0.004]], 18));
    for (const a of [0.72, -0.6]) for (const [z, w] of [[4.326, 0.044], [4.47, 0.062]]) glow.push(decal(o(z, a, w, 0.15, 0), at, n(a), 0.006, 5));
    body.push(fin([[4.16, cy(4.2) - 0.12], [4.36, cy(4.36) - 0.12], [4.31, cy(4.3) - 0.2], [4.26, cy(4.3) - 0.2]], cx - s * 0.03, 0.01));
  }

  // (the receivers' noses, paler: on both pods in front, on the left one behind too)
  const tip = (s: number, r: P2[]) => { const g = lathe(r.map(([a, z]): P2 => [a + 0.0045, z]), 24, 0, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXY(i, p.getX(i) + 5.364 * s, p.getY(i) - 0.42 + (p.getZ(i) - 3.2) * 0.0633); g.computeVertexNormals(); pale.push(strip(g)); };
  for (const s of [-1, 1]) tip(s, [[0.002, 2.9808], [0.02, 2.987], [0.036, 3.0095], [0.054, 3.06], [0.082, 3.15], [0.107, 3.3]]);
  tip(-1, [[0.112, 5.08], [0.091, 5.2], [0.063, 5.29], [0.036, 5.3405], [0.016, 5.358], [0.002, 5.3612]]);
  // (the right pod's square end: the lids over the two decoys, each with its catches, and a grey box beside them)
  {
    const z = 5.3812, c = (x: number, y: number, r: number, d = 0, n = 26) => strip(new THREE.CircleGeometry(r, n).translate(5.364 + x, -0.282 + y, z + d));
    pale.push(c(0, 0, 0.1125, 0, 36));
    for (const y of [0.0555, -0.0585]) {
      red.push(c(0.004, y, 0.0545, 0.0012), c(-0.052, y - 0.012, 0.026, 0.0008, 16), c(-0.078, y - 0.018, 0.0165, 0.001, 14), c(0.05, y + (y > 0 ? 0.036 : -0.036), 0.0095, 0.001, 10), c(-0.062, y + (y > 0 ? 0.02 : 0.026), 0.0085, 0.001, 10));
      black.push(c(0.05, y + (y > 0 ? 0.036 : -0.036), 0.0045, 0.002, 8), c(-0.062, y + (y > 0 ? 0.02 : 0.026), 0.0045, 0.002, 8), c(-0.052, y - 0.036, 0.0045, 0.002, 8));
    }
    pale.push(box(5.364 + 0.083, -0.282, 5.392, 0.036, 0.098, 0.03, 0.01));
  }
  // --- the small light on the fin's back edge under its cap, and the dark pocket under it
  body.push(box(0, 3.2375, 7.855, 0.022, 0.075, 0.066, 0.003), cyl([0, 3.235, 7.87], [0, 3.235, 7.9], 0.02, 14), cyl([0, 3.235, 7.898], [0, 3.235, 7.946], 0.031, 20, 0.029));
  black.push(cyl([0, 3.235, 7.945], [0, 3.235, 7.9475], 0.023, 18), box(0, 3.183, 7.826, 0.014, 0.034, 0.02, 0.002));
  ball.push(strip(new THREE.SphereGeometry(0.013, 12, 8).translate(0, 3.235, 7.947)));

  // --- the light strip on the fin's leading edge, a small port near its foot --------------------------------------------------------------------
  for (const s of [-1, 1]) {
    const at = (y: number, c: number) => { const [a, b] = finPoint(y, c); return V(s * Math.abs(b[0]), y, (a[2] + b[2]) / 2); };
    for (const [a, b] of [[1.47, 1.735], [1.75, 2.015], [2.03, 2.295]]) glow.push(decal(rect(a, 0.03, b, 0.062), at, out(s), 0.0025, 6));
    shade.push(decal(range(16, (i): P2 => { const t = (i / 16) * 2 * Math.PI, y = 1.33 + Math.sin(t) * 0.02; return [y, finDepth(y, finPlane.le(1.33) + 0.42 + Math.cos(t) * 0.02)]; }), at, out(s), 0.0025, 2));
  }

  skin(join(body.map((g) => strip(g))));
  add(black, new THREE.MeshStandardMaterial({ color: 0x0d0e0f, roughness: 0.9, side: THREE.DoubleSide }));
  add(shade, new THREE.MeshStandardMaterial({ color: 0x4a5054, roughness: 0.8, side: THREE.DoubleSide }), false);
  add(grey, new THREE.MeshStandardMaterial({ color: 0x7b8387, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide }));
  add(steel, new THREE.MeshStandardMaterial({ color: 0x6d7173, roughness: 0.45, metalness: 0.5 }));
  add(tray, new THREE.MeshStandardMaterial({ color: 0x5b6266, roughness: 0.65, side: THREE.DoubleSide }), false);
  // (the formation strips: a pale yellow-green by day, and they shine a little by themselves for the dark)
  add(glow, new THREE.MeshStandardMaterial({ color: 0xbfbb8f, emissive: 0x181e0e, roughness: 0.55, side: THREE.DoubleSide }), false);
  add(ball, new THREE.MeshStandardMaterial({ color: 0x1b1a1a, roughness: 0.05, metalness: 0.6, envMapIntensity: 1.5 }), false);
  add(pale, new THREE.MeshStandardMaterial({ color: 0x959c98, roughness: 0.55, side: THREE.DoubleSide }), false);
  add(red, new THREE.MeshStandardMaterial({ color: 0x6a1814, roughness: 0.6, side: THREE.DoubleSide }), false);
  if (white.length) add(white, new THREE.MeshStandardMaterial({ color: 0xc9cccb, roughness: 0.6 }));

  // --- the lights: red and green on the pods, white on the fin's foot, two flashing beacons ---------------------------------------------------
  v.addNavLight(V(-5.5, -0.335, 3.9), 'red', 0.03);
  v.addNavLight(V(5.5, -0.335, 3.9), 'green', 0.03);
  v.addNavLight(V(0, top(0, 1.36) + 0.03, 1.36), 'strobe', 0.03);
  v.addNavLight(V(0, bot(0, 2.9) - 0.012, 2.9), 'strobe', 0.03);
}

/** underneath: from the plate behind the intake's strut back to the hook */
function belly(body: Geo[], black: Geo[], shade: Geo[], grey: Geo[], steel: Geo[]): void {
  const on = (o: P2[], lift = 0.003, sub = 5) => decal(o, onBelly, DOWN, lift * 1.5, sub);
  // the plate with its holes behind the strut, a grey oval, a dark fairing with a slot
  grey.push(on(range(20, (i): P2 => { const t = (i / 20) * 2 * Math.PI; return [Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.5 * 0.055, -2.83 + Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.4 * 0.19]; }), 0.004, 2));
  for (const z of [-2.98, -2.91, -2.75, -2.68]) black.push(on(oval(0, z, 0.015, 0.015, 12), 0.006, 1));
  grey.push(strip(new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55).scale(0.036, 0.045, 0.088).translate(-0.32, bot(0.32, -2.487) + 0.004, -2.487)));
  { const y = bot(0.58, -2.37); black.push(box(-0.58, y - 0.002, -2.375, 0.05, 0.012, 0.235, 0.005), prism([[-2.478, y + 0.01], [-2.462, y - 0.235], [-2.448, y - 0.25], [-2.3, y - 0.25], [-2.288, y - 0.238], [-2.272, y + 0.01]], -0.591, -0.569, 0.008)); }
  // the wide outlet behind the nose wheel's bay, with its vanes
  black.push(on([[-0.2, -0.882], [-0.17, -0.9], [0.17, -0.9], [0.2, -0.882], [0.2, -0.79], [0.17, -0.77], [-0.17, -0.77], [-0.2, -0.79]], 0.0035));
  for (let k = 0; k < 7; k++) grey.push(box(-0.15 + k * 0.05, bot(0.1, -0.83) - 0.005, -0.83, 0.006, 0.008, 0.1, 0));
  // a round hole on the left, two grilles on the right, small rings, the drains and flush inlets
  black.push(on(oval(-0.765, -0.26, 0.04), 0.003));
  for (const [a, b] of [[-0.32, -0.09], [0.04, 0.34]]) { shade.push(on(rect(0.745, a - 0.008, 0.855, b + 0.008), 0.002)); for (let k = 0; k < 13; k++) { const z = mix(a, b, (k + 0.5) / 13); black.push(on(rect(0.75, z - 0.005, 0.85, z + 0.005), 0.004, 2)); } }
  for (const s of [-1, 1]) {
    for (const z of [-0.67, -0.63, -0.59]) shade.push(on(oval(s * 0.84, z, 0.014, 0.014, 12), 0.003, 1));
    shade.push(on(range(20, (i): P2 => { const t = (i / 20) * 2 * Math.PI; return [s * 0.435 + Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.7 * 0.045, 2.5 + Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.7 * 0.125]; }), 0.0022, 2));
    black.push(on(oval(s * 0.435, 2.5, 0.027, 0.098), 0.004));
    for (const d of [-0.032, 0.032]) grey.push(on(rect(s * 0.435 - 0.024, 2.496 + d, s * 0.435 + 0.024, 2.504 + d), 0.006, 1));
    black.push(on([[s * 0.45, 2.83], [s * 0.45 - 0.07, 3.0], [s * 0.45 + 0.07, 3.0]], 0.003));
    for (const z of [3.78]) shade.push(on(oval(s * 0.5, z, 0.045), 0.0022)), black.push(on(oval(s * 0.5, z, 0.012, 0.012, 10), 0.004, 1));
    black.push(on(rect(s * 0.5 - 0.048, 4.0, s * 0.5 + 0.048, 4.096), 0.003));
    grey.push(on(oval(s * 0.5, 4.048, 0.034), 0.005));
    black.push(on(oval(s * 0.5, 4.048, 0.026), 0.0065));
  }
  // pale teardrops with a hole at the front: one left of the middle, one further out on the right
  for (const [x, z] of [[-0.3, 3.7], [0.75, 3.7]]) {
    grey.push(on([...range(13, (i): P2 => { const t = Math.PI + (i / 12) * Math.PI; return [x + Math.cos(t) * 0.076, z + 0.076 + Math.sin(t) * 0.076]; }), [x + 0.06, z + 0.2], [x + 0.025, z + 0.33], [x, z + 0.39], [x - 0.025, z + 0.33], [x - 0.06, z + 0.2]], 0.006, 2));
    black.push(on(oval(x, z + 0.076, 0.03), 0.009));
  }
  // black drain masts
  for (const [x, z, l] of [[-0.495, 4.47, 0.15], [0.51, 4.47, 0.19], [-0.53, 5.06, 0.15], [0.5, 5.22, 0.19]]) { const y = bot(x, z) + 0.004; black.push(fin([[z - l / 2, y], [z + l / 2, y], [z + l * 0.42, y - 0.035], [z + l * 0.1, y - 0.045], [z + l * 0.05, y - 0.07], [z - l * 0.08, y - 0.07], [z - l * 0.28, y - 0.03]], x, 0.03)); }
  for (const x of [-0.28, 0.6]) black.push(on(oval(x, 5.3, 0.025), 0.003));
  // the coolers' ducts beside the main wheels' doors: an open mouth ahead, a shorter floor aft
  for (const s of [-1, 1]) {
    const x0 = 0.632, x1 = 0.898, y = (x: number, z: number) => bot(x, z), Z = [1.812, 1.95, 2.1, 2.25, 2.4, 2.51], d = (z: number) => (z < 2.1 ? 0.12 : mix(0.12, 0.075, (z - 2.1) / 0.55));
    const o = (z: number, e: number): P3[] => [[x0 + e, y(x0, z) + 0.02, z], [x0 + e, y(x0, z) - d(z) + 0.012 + e, z], [x0 + 0.012 + e, y(x0, z) - d(z) + e, z], [x1 - 0.012 - e, y(x1, z) - d(z) + e, z], [x1 - e, y(x1, z) - d(z) + 0.012 + e, z], [x1 - e, y(x1, z) + 0.02, z]];
    const M = (r: P3[]) => (s > 0 ? [...r].reverse() : r.map(([a, b, c]): P3 => [-a, b, c]));
    body.push(sheet(Z.map((z) => M(o(z, 0)))), sheet([M(o(1.812, 0.01)), M(o(1.812, 0))]), sheet([M(o(2.51, 0)), M(o(2.51, 0.01))]));
    shade.push(sheet([1.812, 1.95, 2.1, 2.25, 2.4, 2.51].map((z) => M(o(z, 0.01)).reverse())));
    black.push(sheet([M(o(2.05, 0.01)), M(o(2.05, 0.01)).map(([a, , c]): P3 => [a, bot(0.77, 2.05) + 0.01, c])]));
    // (the side walls run on past the floor)
    for (const x of [x0, x1]) body.push(prism([[2.505, y(x, 2.5) + 0.02], [2.505, y(x, 2.5) - d(2.5) + 0.006], [2.55, y(x, 2.55) - d(2.55) + 0.008], [2.66, y(x, 2.66) - 0.004], [2.66, y(x, 2.66) + 0.02]], s * x - (s * x < 0 !== (x === x0) ? 0 : 0.01), s * x + (s * x < 0 !== (x === x0) ? 0.01 : 0)));
    // the missile launchers in the body's corners: two curved bands, a crook, a groove
    for (const z0 of [-1.37, 3.256]) {
      // (a band ends where the body does)
      const edge = (z: number) => { let q = x + 0.09; while (q > x && !Number.isFinite(bot(q, z))) q -= 0.004; return q - 0.003; };
      const x = 0.965, band = (z: number, w: number) => { const e = Math.min(edge(z - w), edge(z), edge(z + w)); black.push(on([[s * (x - 0.09), z - w], [s * e, z - w], [s * e, z + w], [s * (x - 0.09), z + w]], 0.004, 4)); };
      band(z0, 0.018); band(z0 + 0.865, 0.014);
      black.push(on(rect(s * (x - 0.075), z0 + 0.09, s * (x - 0.045), z0 + 0.215), 0.004), on(rect(s * (x - 0.075), z0 + 0.09, s * x, z0 + 0.13), 0.004), on(rect(s * (x - 0.05) - 0.006, z0 + 0.26, s * (x - 0.05) + 0.006, z0 + 0.55), 0.004));
    }
  }
  // --- the hook: its plate, the forked root, the arm along the middle, the shoe between the nozzles --------------------------------------------
  {
    const y = (z: number) => Math.min(bot(0, z), bot(0.04, z)) - 0.03;
    steel.push(box(0, y(4) + 0.022, 4, 0.17, 0.02, 0.06, 0.004), bar([-0.045, y(4.06), 4.06], [-0.012, y(4.36), 4.36], 0.022, 0.028), bar([0.045, y(4.06), 4.06], [0.012, y(4.36), 4.36], 0.022, 0.028), cyl([-0.055, y(4.06), 4.06], [0.055, y(4.06), 4.06], 0.012, 12), cyl([-0.03, y(4.34), 4.34], [0.03, y(4.34), 4.34], 0.018, 14));
    steel.push(pipe(range(7, (i): P3 => { const z = mix(4.34, 5.72, i / 6); return [0, y(z) - 0.004, z]; }), 0.0165, 20, 10), box(0, y(5.72) - 0.004, 5.78, 0.05, 0.036, 0.22, 0.01, -0.06), prism([[5.88, y(5.88) + 0.018], [6.1, y(6) + 0.014], [6.2, y(6) - 0.012], [6.19, y(6) - 0.05], [6.12, y(6) - 0.042], [6.06, y(6) - 0.012], [5.88, y(5.88) - 0.022]], -0.026, 0.026, 0.004));
    black.push(box(0, y(5.95) + 0.03, 5.96, 0.09, 0.02, 0.1, 0.004));
  }
}

/** where the air brake lies: half width, from its hinge to its rear edge; how far it opens */
export const BRAKE = { w: 0.398, z0: -1.735, z1: 0.345, deg: 50 } as const;
/** the height of a piece of skin at x, z */
function heights(g: Geo): (x: number, z: number) => number {
  const p = g.attributes.position, ix = g.index?.array, n = ix ? ix.length : p.count, t: number[][] = [];
  for (let i = 0; i < n; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => (ix ? ix[i + k] : i + k)); t.push([a, b, c].flatMap((k) => [p.getX(k), p.getY(k), p.getZ(k)])); }
  return (x, z) => {
    let best = -9;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of t) {
      if (z < Math.min(az, bz, cz) - 1e-6 || z > Math.max(az, bz, cz) + 1e-6) continue;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u > -1e-4 && v > -1e-4 && u + v < 1.0002) best = Math.max(best, u * ay + v * by + (1 - u - v) * cy);
    }
    return best > -9 ? best : top(x, z);
  };
}
/** a piece of skin's own inside, `d` under it */
function lining(g: Geo, d: number): Geo {
  const o = g.index ? g.toNonIndexed() : g.clone(), p = o.attributes.position, n = o.attributes.normal;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i) * d, p.getY(i) - n.getY(i) * d, p.getZ(i) - n.getZ(i) * d);
  for (let i = 0; i < p.count; i += 3) { const a = [p.getX(i), p.getY(i), p.getZ(i)]; p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, a[0], a[1], a[2]); }
  o.computeVertexNormals();
  return strip(o);
}
export function airbrakeTyphoon(v: AirframeVisual, hull: THREE.Mesh, paint: THREE.Material): void {
  const { w, z0, z1, deg } = BRAKE, X = V(1, 0, 0), Z = V(0, 0, 1);
  const panel0 = cut(hull.geometry, [below(X, w), below(X.clone().negate(), w), below(Z, z1), below(Z.clone().negate(), -z0), below(V(0, -1, 0), -0.5)]);
  if (!panel0) return;
  const panel = panel0, on = heights(panel), inner = lining(panel, 0.013);
  const hinge = V(0, top(0, z0), z0), s = v.addSurface(panel, paint, hinge, V(1, 0, 0), 'rudder', 0, 0);
  v.surfaces.splice(v.surfaces.indexOf(s), 1);
  v.speedbrake = { pivot: s.pivot, axis: V(-1, 0, 0), maxDeg: deg };
  const std = (color: number, roughness: number, metalness: number, side: THREE.Side = THREE.DoubleSide) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side });
  const white = std(0xc4c8c6, 0.6, 0.08), dark = std(0x2c2f30, 0.8, 0.1);
  const hang = (g: Geo[], m: THREE.Material) => { const o = new THREE.Mesh(join(g.map((q) => strip(q))).translate(-hinge.x, -hinge.y, -hinge.z), m); o.castShadow = false; o.receiveShadow = true; o.userData.detail = true; s.pivot.add(o); };
  // --- the plate's underside: a skin, channels along its edges with a row of round holes, ribs
  const zs = range(23, (i) => mix(z0 + 0.012, z1 - 0.008, i / 22)), xs = range(17, (i) => mix(-w + 0.006, w - 0.006, i / 16)), under: Geo[] = [], holes: Geo[] = [];
  under.push(inner);
  const deep = (z: number) => 0.022 + 0.058 * Math.min(1, (z - z0) / 0.45);
  for (const k of [-1, 1]) {
    for (const x of [w - 0.006, w - 0.085]) under.push(sheet(zs.map((z): P3[] => [[k * x, on(k * x, z) - 0.011, z], [k * x, on(w - 0.006, z) - deep(z), z]])));
    under.push(sheet(zs.map((z): P3[] => [[k * (w - 0.006), on(w - 0.006, z) - deep(z), z], [k * (w - 0.085), on(w - 0.006, z) - deep(z), z]])));
    for (let i = 0; i < 13; i++) { const z = z0 + 0.38 + i * 0.131; holes.push(strip(new THREE.CircleGeometry(0.021, 18).rotateX(Math.PI / 2).translate(k * (w - 0.0455), on(w - 0.006, z) - deep(z) - 0.0015, z))); if (deep(z) > 0.06) holes.push(strip(new THREE.CircleGeometry(0.019, 18).rotateY((k * Math.PI) / 2).translate(k * (w - 0.0045), on(w - 0.006, z) - 0.045, z))); }
  }
  for (const z of [z0 + 0.4, z0 + 0.8, z0 + 1.2, z0 + 1.62, z1 - 0.01]) under.push(sheet([xs.map((x): P3 => [x, on(x, z) - 0.013, z]), xs.map((x): P3 => [x, on(x, z) - 0.055, z])]));
  under.push(box(0, on(0, -0.49) - 0.052, -0.49, 0.1, 0.066, 0.12, 0.008));
  hang(under, white);
  hang(holes, dark);
  // --- the bay it lies in: white, a hand deep, ribs and pipes on its floor; the jack stands in a dark slot
  const lay: Geo[] = [], pipes: Geo[] = [], zb = range(19, (i) => mix(z0 + 0.004, z1 - 0.004, i / 18)), e = w - 0.002, floor = (x: number, z: number) => Math.min(top(x, z) - 0.09, top(0, z) - 0.17);
  lay.push(sheet(zb.map((z) => range(15, (i): P3 => { const x = mix(-e, e, i / 14); return [x, floor(x, z), z]; }))));
  for (const k of [-1, 1]) lay.push(sheet(zb.map((z): P3[] => [[k * e, on(k * e, z) - 0.003, z], [k * e, floor(e, z), z]])));
  for (const z of [z0 + 0.004, z1 - 0.004]) lay.push(sheet([range(15, (i): P3 => { const x = mix(-e, e, i / 14); return [x, on(x, z) - 0.003, z]; }), range(15, (i): P3 => { const x = mix(-e, e, i / 14); return [x, floor(x, z), z]; })]));
  for (let k = 0; k < 6; k++) { const z = z0 + 0.28 + k * 0.31; lay.push(box(0, floor(0, z) + 0.018, z, 0.62, 0.036, 0.016, 0)); }
  for (const x of [-0.24, -0.215, 0.2, 0.26]) pipes.push(pipe(range(9, (i): P3 => { const z = mix(z0 + 0.05, z1 - 0.05, i / 8); return [x + Math.sin(i * 1.7) * 0.006, floor(x, z) + 0.045, z]; }), 0.009, 24));
  pipes.push(sheet([-0.3, -0.1, 0.1, 0.16].map((z): P3[] => [[-0.07, floor(0, z) + 0.012, z], [0.07, floor(0, z) + 0.012, z]])));
  const bay = v.addMesh(join(lay.map((q) => strip(q))), white), lines = v.addMesh(join(pipes.map((q) => strip(q))), dark);
  const barrel = v.addMesh(unitRod(0.036, 16), std(0xd2d5d3, 0.5, 0.2, THREE.FrontSide)), rod = v.addMesh(unitRod(0.02, 14), std(0xe9edf0, 0.12, 1, THREE.FrontSide));
  for (const m of [bay, lines, barrel, rod]) { m.visible = false; m.userData.detail = true; m.castShadow = false; }
  v.speedbrake.show = [bay, lines];
  v.speedbrake.strut = { base: V(0, top(0, 0) - 0.15, 0), at: V(0, top(0, -0.49) - 0.06 - hinge.y, -0.49 - z0), barrel, rod, len: 0.86 };
}
