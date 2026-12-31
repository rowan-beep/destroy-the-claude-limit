// The Su-57's small parts: the infra-red sensor's ball ahead of the windscreen (right), the ball behind the canopy, the recessed eyes of the
// missile warners, the gun's pointed fairing on the right side, the probes, the scoops and ridges at the fins' feet, the LEVCONs' hinges, the
// fairings over the flaps' hinges, aerials and lamps; and the dark seals inside the slots, so that nothing shows through.
//
// Placed on photographs on Wikimedia Commons ("Sukhoi Su-57 RF-81775 Army-2022.jpg", "Su-57E tail at Dubai Airshow 2025.jpg", "Su-57E nose at
// Dubai Airshow 2025.jpg", the overhead one named in su57Shape.ts) and on apirozkov1988's model on Sketchfab.
// GUESS: the aerials' own sizes, how deep the scoops go, and where the belly's beacon sits.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, colorize, join, lathe, mirror, rod, stamp, strip, tube } from './kit';
import { decal } from './f35aDetails';
import { AILERON_OUT, BOOM_Z, LEV, LEV_TIP, GLASS_REAR, GLASS_Z, RIDGE, SLAT_OUT, SPLIT, STAB, WING_IN, aileronHinge, creased, flapHinge, glassX, glassY, levHinge, levPoint, lowY, ridgeRow, sheet, skinX, slatHinge, steps, upY, wingAt, wingEnd, wingLe, wingTe } from './su57Shape';

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const spread = (a: number, b: number, n: number) => range(n + 1, (i) => mix(a, b, i / n));

/** the infra-red sensor's ball: right of the middle, ahead of the windscreen */
export const IRST = { x: 0.19, y: 0.42, z: -7.82, r: 0.09 } as const;
/** the gun's fairing on the right side: the muzzle is at its front; it lies along the skin, bulging out of it */
export const GUN = { y: 0.085, z0: -5.3, z1: -4.42, r: 0.062 } as const;

// --- the ridges at the fins' feet, with their scoops -----------------------------------------------------------------------------------------

const rake = (j: number) => [0, 0.94, 1, 1, 0.94, 0][j] * 0.15;
/** the part of the ridge that stands on the boom, its open mouth in front; and the dark inside of the scoop */
export function ridge(): { skin: Geo; dark: Geo } {
  const over = (z: number) => ridgeRow(z, (x) => upY(x, z)), z0 = RIDGE.z0 - 0.02;
  // (a row that leans back towards its crest)
  const lean = (d: number): P3[] => range(6, (j): P3 => { const z = z0 + d + rake(j), p = over(z)[j]; return [p[0], p[1], z]; });
  const mouth = lean(0), rows = [mouth, lean(0.05), lean(0.12), ...steps(z0 + 0.32, BOOM_Z, 0.12).map((z) => over(z).map(([x, y]): P3 => [x, y, z]))];
  const inside = (k: number, d: number, from: P3[]): P3[] => { const cx = (from[0][0] + from[5][0]) / 2, y0 = from[0][1]; return from.map(([x, y, z], j): P3 => [cx + (x - cx) * k, y0 + (y - y0) * (j === 0 || j === 5 ? 1 : k) , z + d]); };
  const lip = [mouth, inside(0.985, -0.004, mouth), inside(0.95, 0, mouth), inside(0.91, 0.03, mouth)], deep = [last(lip), inside(0.86, 0.22, mouth), inside(0.7, 0.5, mouth)];
  const end = last(deep), c: P3 = [(end[0][0] + end[5][0]) / 2, end[0][1], end[0][2] + 0.02], mid = (t: number): P3 => { const a = deep[0], q = 0.52; return [mix(a[0][0], a[5][0], t), mix(a[0][1], a[2][1], q), a[0][2] + 0.09]; };
  return {
    skin: creased(join([sheet(rows), sheet(lip, true)]), 30),
    // (across the middle a level plate parts it in two)
    dark: join([sheet(deep, true), sheet([end, end.map(() => c)], true), sheet([[mid(0.03), mid(0.97)], [mid(0.03), mid(0.97)].map(([x, y, z]): P3 => [x, y, z + 0.4])])]),
  };
}
const last = <T>(a: T[]): T => a[a.length - 1];

// --- the fairings over the flaps' hinges -----------------------------------------------------------------------------------------------------

/** the middle, half the width, from where to where, how deep and where deepest, whose hinge they cover */
const FAIRINGS = [
  { x: 3.75, w: 0.185, z0: 4.3, z1: 6.36, d: 0.125, at: 5.5, hinge: flapHinge },
  { x: 5.37, w: 0.165, z0: 4.55, z1: 6.12, d: 0.1, at: 5.45, hinge: aileronHinge },
] as const;
/** a hinge fairing, right side: the part ahead of the hinge, fixed to the wing, or the one behind it, which goes with the flap */
export function fairing(k: 0 | 1, rear: boolean): Geo {
  const f = FAIRINGS[k], cut = f.hinge(f.x) + (rear ? 0.047 : 0.036), [a, b] = rear ? [cut, f.z1] : [f.z0, cut], n = 26, m = 18;
  const row = (z: number, flat: boolean): P3[] => {
    const t = z < f.at ? (f.at - z) / (f.at - f.z0) : (z - f.at) / (f.z1 - f.at), w = f.w * Math.max(0.004, 1 - t ** 1.6), d = f.d * (1 - t * t) ** 1.25;
    return range(m + 1, (i): P3 => { const u = (2 * i) / m - 1, x = f.x + u * w, q = Math.min(z + f.hinge(x) - f.hinge(f.x), wingEnd(x) - 0.004); return [x, wingAt(x, q)[0] + 0.004 - (flat ? 0 : (d + 0.004) * (1 - u * u) ** 0.85), q]; });
  };
  const rows = range(n + 1, (i) => row(mix(a, b, i / n), false));
  if (rear) rows.unshift(row(a, true));
  else rows.push(row(b, true));
  return creased(strip(sheet(rows)));
}

// --- the seals ---------------------------------------------------------------------------------------------------------------------------------

/** dark strips inside the slots of slats, LEVCONs, flaps and tailplanes, right side; and the body's own end walls beside the slat (skin) */
export function seals(): { dark: Geo; walls: Geo } {
  const mid = (x: number, z: number): P3 => { const [a, b] = wingAt(x, z); return [x, (a + b) / 2, z]; };
  const along = (x0: number, x1: number, z: (x: number) => number, d0: number, d1: number, n: number) => sheet(spread(x0, x1, n).map((x) => [mid(x, z(x) + d0), mid(x, z(x) + d1)]));
  const across = (x0: number, x1: number, z0: (x: number) => number, z1: (x: number) => number) => sheet(spread(0, 1, 14).map((t) => [x0, x1].map((x) => mid(x, mix(z0(x), z1(x), t)))));
  const levMid = (x: number, d: number): P3 => { const [a, b] = levPoint(x, 1); return [x, (a[1] + b[1]) / 2, a[2] + d]; };
  const boom = (z: number) => (upY(2.9, z) + lowY(2.9, z)) / 2;
  const dark = join([
    along(WING_IN, SLAT_OUT, slatHinge, -0.034, 0.012, 26), along(WING_IN + 0.02, SPLIT, flapHinge, -0.012, 0.06, 18), along(SPLIT, AILERON_OUT, aileronHinge, -0.012, 0.06, 12),
    across(SPLIT - 0.008, SPLIT + 0.008, (x) => flapHinge(x), (x) => wingTe(x) - 0.03), across(AILERON_OUT - 0.012, AILERON_OUT + 0.004, aileronHinge, (x) => wingTe(x) - 0.02), across(SLAT_OUT - 0.012, SLAT_OUT + 0.004, (x) => wingLe(x) + 0.02, slatHinge),
    sheet([...spread(1.0, LEV.xr, 6), ...spread(LEV.xr, LEV_TIP - 0.01, 20).slice(1)].map((x) => [levMid(x, -0.03), levMid(x, x < LEV.xr ? 0.05 : 0.02)])),
    sheet(spread(5.68, BOOM_Z, 12).map((z) => [[2.915, boom(z), z], [2.94, STAB.y, z]] as P3[])), sheet(spread(STAB.x0 + 0.01, STAB.x1 + 0.02, 8).map((x) => [[x, STAB.y, BOOM_Z - 0.004], [x, STAB.y, BOOM_Z + 0.03]] as P3[])),
  ]);
  const wall = (x: number, z0: number, z1: number) => sheet(spread(z0, z1, 16).map((z) => { const [a, b] = wingAt(x, z); return [[x, a, z], [x, b, z]] as P3[]; }), true);
  return { dark, walls: wall(WING_IN, 0.14, slatHinge(WING_IN) + 0.01) };
}

// --- all of them -----------------------------------------------------------------------------------------------------------------------------------

export function buildDetailsSu57(v: AirframeVisual, skin: (g: Geo) => void): void {
  const body: Geo[] = [], metal: Geo[] = [], dark: Geo[] = [], red: Geo[] = [], green: Geo[] = [], white: Geo[] = [], ball: Geo[] = [], olive: Geo[] = [], pale: Geo[] = [], grille: Geo[] = [];
  const add = (g: Geo[], m: THREE.Material, detail = true) => { if (g.length) v.addMesh(join(g.map((q) => strip(q))), m, v.body, false).userData.detail = detail; };
  const both = (list: Geo[], g: Geo) => list.push(g, mirror(g));

  const r = ridge(), s0 = seals();
  both(body, r.skin); both(dark, r.dark); both(dark, s0.dark); both(body, s0.walls);
  for (const k of [0, 1] as const) both(body, fairing(k, false));

  // --- the infra-red sensor: a ball at the front of a short round housing that lies on the nose and ends bluntly at the windscreen's foot; its
  // sides run out onto the nose in a smooth skirt
  {
    const { x, y, z, r: R } = IRST;
    ball.push(new THREE.SphereGeometry(R, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.56).rotateX(-Math.PI / 2).translate(x, y, z));
    metal.push(lathe([[R * 0.985, -0.012], [R * 1.035, -0.008], [R * 1.045, 0.012], [R * 1.03, 0.02]], 40, x, y).translate(0, 0, z));
    const rows = spread(0, 1, 18).map((t) => { const q = z + 0.012 + 0.385 * t, k = R * 1.035 * (1 - 0.1 * t) * Math.sqrt(Math.max(0, 1 - t ** 5)) + 0.0005; return range(29, (i): P3 => { const a = Math.PI * (-0.5 + (2 * i) / 28), px = x + k * Math.cos(a); return [px, Math.max(y + 0.008 * t + k * Math.sin(a), upY(Math.abs(px), q) - 0.02), q]; }); });
    const skirt = spread(z - 0.17, z + 0.37, 18).map((q) => range(19, (i): P3 => { const u = 1 - i / 9, px = x + u * mix(0.13, 0.17, smooth((q - z + 0.17) / 0.2)), h = Math.max(0, y - R * 0.3 - upY(x, q)) * smooth((q - z + 0.17) / 0.17); return [px, upY(Math.abs(px), q) - 0.004 + (h + 0.004) * (1 - u * u) ** 1.5, q]; }));
    v.hideInCockpit.push(v.addMesh(stamp(join([creased(strip(sheet(rows))), creased(strip(sheet(skirt)), 60)])), v.paintMat!));
  }
  // --- behind the hood: three dark slots on either side that lean aft on their way down, each shorter than the one ahead (GUESS: their depth, so painted flat)
  for (let i = 0; i < 3; i++) {
    const z0 = -4.94 + i * 0.1, x0 = 0.17 + i * 0.01, x1 = 0.335 - i * 0.03;
    const slot = sheet(range(9, (j) => range(4, (k): P3 => { const u = j / 8, x = mix(x0, x1, u), q = z0 + 0.3 * u + 0.07 * (k / 3) * (1 - 0.3 * u); return [x, upY(x, q) + 0.004, q]; })));
    olive.push(slot, mirror(slot));
  }
  // --- the pale sealing strips along the edges of the glass
  {
    const at = (x: number, q: number): P3 => [x, glassY(Math.max(0.001, x), q) + 0.005, q], edge = [...spread(GLASS_Z[0] + 0.002, -7.3, 8), ...spread(-7.3, GLASS_REAR, 34).slice(1), ...spread(GLASS_REAR, GLASS_Z[1] - 0.002, 12).slice(1)].map((q): P2 => [glassX(q), q]);
    both(pale, sheet([-0.002, 0.0105].map((d) => edge.map(([x, q], i) => { const [a, b] = [edge[Math.max(0, i - 1)], edge[Math.min(edge.length - 1, i + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return at(Math.max(0, x + (d * (b[1] - a[1])) / l), q - (d * (b[0] - a[0])) / l); }))));
  }
  // --- the ball behind the canopy, on a low ring
  {
    const z = -3.88, y = upY(0, z);
    ball.push(new THREE.SphereGeometry(0.082, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.62).translate(0, y + 0.045, z));
    metal.push(lathe([[0.088, 0], [0.1, 0.004], [0.102, 0.03], [0.09, 0.045], [0.08, 0.045]], 32).rotateX(-Math.PI / 2).translate(0, y - 0.012, z));
  }
  // --- the missile warners' eyes: a round window at the bottom of a shallow dish behind the canopy, on both sides
  for (const s of [1, -1] as const) {
    const z = -4.83, y = 0.585, side = (a: number, b: number) => V(s * skinX(b, a), b, a), oval = (p: number, q: number, n = 30): P2[] => range(n, (i): P2 => { const t = (i / n) * Math.PI * 2; return [z + p * Math.cos(t), y + q * Math.sin(t)]; });
    // (in a long flat blister with a dished middle; the lamp's hole sits in the dish)
    const out = V(s, 0.42, 0).normalize(), lift = (q: number) => (q >= 1 ? -0.003 : 0.02 * smooth((1 - q) / 0.3) - 0.011 * smooth((0.72 - q) / 0.4));
    body.push(creased(strip(sheet(range(13, (j) => { const q = Math.max(0.01, j / 12); return range(41, (i): P3 => { const t = (i / 40) * Math.PI * 2, p = side(z + 0.27 * q * Math.cos(t), y + 0.095 * q * Math.sin(t)).addScaledVector(out, lift(q)); return [p.x, p.y, p.z]; }); }), s < 0)), 50));
    const deep = (a: number, b: number) => side(a, b).addScaledVector(out, 0.0085);
    dark.push(decal(oval(0.07, 0.04), deep, out, 0.004, 6));
    metal.push(...range(30, (i) => { const p = oval(0.075, 0.045), a = deep(...p[i]), b = deep(...p[(i + 1) % 30]); return rod(a, b, 0.006, 0.006, 6, false); }));
    // (a stub with a thick head behind it: the air's temperature)
    { const a = side(z + 0.16, y + 0.1), b = a.clone().addScaledVector(out, 0.05); metal.push(rod(a, b, 0.011, 0.01, 10), rod(b.clone().add(V(0, 0, -0.03)), b.clone().add(V(0, 0, 0.022)), 0.014, 0.011, 12)); }
  }
  // --- the gun: a pointed fairing along the right side, the muzzle's hole at its front
  {
    const n = 26, m = 20, c = (z: number) => skinX(GUN.y, z) - 0.012, rows = range(n + 1, (i) => { const t = i / n, z = mix(GUN.z0, GUN.z1, t), R = GUN.r * Math.max(0.02, 1 - Math.abs(2 * t - 1) ** 1.9); return range(m + 1, (j): P3 => { const a = -Math.PI * 0.62 + (Math.PI * 1.24 * j) / m; return [c(z) + R * Math.cos(a) * 0.95, GUN.y + R * Math.sin(a), z]; }); });
    body.push(creased(strip(sheet(rows))));
    // (GUESS: how large the opening is; photographs show it only while it fires)
    const on = (z: number, a: number) => { const R = GUN.r * Math.max(0.02, 1 - Math.abs((2 * (z - GUN.z0)) / (GUN.z1 - GUN.z0) - 1) ** 1.9); return V(c(z) + R * Math.cos(a) * 0.95, GUN.y + R * Math.sin(a), z); };
    dark.push(decal(range(24, (i): P2 => { const t = (i / 24) * Math.PI * 2; return [GUN.z0 + 0.125 + 0.045 * Math.cos(t), 0.1 + 0.5 * Math.sin(t)]; }), on, V(1, 0, -0.4), 0.0015, 2));
  }
  // --- the two rows of louvres behind it, over the LEVCON's root ("Sukhoi Su-57 RF-81775 Army-2022.jpg")
  for (const [y, h, z0, z1, n] of [[0.25, 0.046, -3.965, -3.4, 12], [0.12, 0.038, -3.945, -3.42, 11]] as const) {
    const at = (a: number, b: number) => V(skinX(b, a), b, a), round = range(30, (i): P2 => { const t = (i / 30) * Math.PI * 2, u = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.35, w = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.5, q = w * h; return [mix(z0, z1, (u + 1) / 2) - q * 0.35, y + q]; });
    grille.push(decal(round, at, V(1, 0.4, 0), 0.0025, 3));
    for (let i = 0; i < n; i++) { const z = mix(z0 + 0.05, z1 - 0.05, i / (n - 1)), k = h * 0.72; dark.push(decal([[z - 0.0085 - k * 0.35, y + k], [z + 0.0085 - k * 0.35, y + k], [z + 0.0085 + k * 0.35, y - k], [z - 0.0085 + k * 0.35, y - k]], at, V(1, 0.4, 0), 0.0045, 3)); }
  }
  // --- the radome's lightning strips: thin beads half sunk in the skin (painted, they were finer than the paint's own grain)
  for (const [y0, y1, z1] of [[0.12, -0.08, -9.3], [0.0, -0.14, -9.2], [-0.5, -0.42, -9.2]] as const)
    both(grille, tube(spread(0, 1, 24).map((t) => { const y = mix(y0, y1, t), z = mix(-8.12, z1, t); return V(skinX(y, z) + 0.0008, y, z); }), 0.0026, 48, 6));
  // --- the air data probes, bent forward: two on each side of the nose below its edge
  for (const s of [1, -1] as const) {
    const y = -0.27, z = -6.62, x = skinX(y, z), P = (d: number, u: number, q: number) => V(s * (x + d), y + u, q);
    metal.push(tube([P(-0.02, 0, z), P(0.05, 0.02, z - 0.01), P(0.075, 0.028, z - 0.04)], 0.0095, 14, 8), rod(P(0.075, 0.028, z - 0.04), P(0.078, 0.03, z - 0.2), 0.0105, 0.005, 10));
    const y2 = -0.43, z2 = -6.56, x2 = skinX(y2, z2);
    metal.push(tube([V(s * (x2 - 0.02), y2, z2), V(s * (x2 + 0.06), y2 - 0.03, z2 - 0.01), V(s * (x2 + 0.085), y2 - 0.04, z2 - 0.05)], 0.0095, 14, 8), rod(V(s * (x2 + 0.085), y2 - 0.04, z2 - 0.05), V(s * (x2 + 0.088), y2 - 0.041, z2 - 0.24), 0.0105, 0.005, 10));
  }
  // --- the LEVCONs' hinges: short knuckles across the line
  for (const x of [1.3, 1.52, 1.74, 1.96, 2.18, 2.4]) {
    const z = levHinge(x), y = levPoint(x, 1)[1][1] - 0.006, d = 0.022;
    both(body, creased(strip(sheet(spread(-0.075, 0.075, 6).map((q) => { const h = 0.016 * (1 - (q / 0.08) ** 2); return [[x - d, y, z + q], [x - d * 0.8, y + h, z + q], [x + d * 0.8, y + h, z + q], [x + d, y, z + q]] as P3[]; }), true))));
  }
  // --- wicks on the wings', tailplanes' and fins' rear edges
  for (const x of [4.2, 5.4, 6.1]) { const z = wingTe(x), y = wingAt(x, z)[0]; both(dark, rod(V(x, y, z - 0.01), V(x, y, z + 0.1), 0.004, 0.002, 6)); }
  // --- the lamps in the wingtips: red on the left, green on the right; the strobes on the fins' rear edges and the belly
  for (const s of [1, -1] as const) {
    const lamp: P2[] = [[6.93, 4.52], [7.03, 4.62], [7.03, 4.86], [6.93, 4.8]];
    for (const [k, n] of [[1, 1], [0, -1]] as const) (s < 0 ? red : green).push(decal(lamp, (a, b) => V(s * a, wingAt(a, b)[k], b), V(0, n, 0), 0.004, 3));
    for (const k of [0, 1] as const) v.addNavLight(V(s * 6.99, wingAt(6.99, 4.7)[k] + (k ? -0.003 : 0.003), 4.7), s < 0 ? 'red' : 'green', 0.017);
  }
  white.push(decal([[-0.035, 2.82], [0, 2.77], [0.035, 2.82], [0, 2.87]], (a, b) => V(a, lowY(Math.abs(a), b), b), V(0, -1, 0), 0.004, 3));
  v.addNavLight(V(0, lowY(0, 2.82) - 0.002, 2.82), 'strobe', 0.02);
  {
    const p = V(0, -0.02, 9.32);
    p.y = upY(0.01, p.z);
    white.push(decal([[-0.04, p.z], [0, p.z - 0.06], [0.04, p.z], [0, p.z + 0.06]], (a, b) => V(a, upY(Math.max(0.01, Math.abs(a)), b), b), V(0, 1, 0), 0.004, 3));
    v.addNavLight(p.add(V(0, 0.002, 0)), 'strobe', 0.02);
  }

  skin(join(body.map((g) => strip(g))));
  const glass = (c: number, e: number) => new THREE.MeshStandardMaterial({ color: c, emissive: e, roughness: 0.18, metalness: 0.05 });
  add(ball, new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 0.06, metalness: 0.6, envMapIntensity: 1.6 }), false);
  add(olive, new THREE.MeshStandardMaterial({ color: 0x1c2224, roughness: 0.6, metalness: 0.05 }));
  add(pale, new THREE.MeshStandardMaterial({ color: 0x9f9e92, roughness: 0.7, metalness: 0 }));
  add(grille, new THREE.MeshStandardMaterial({ color: 0x747c81, roughness: 0.6, metalness: 0.25 }));
  add(metal, new THREE.MeshStandardMaterial({ color: 0x8f918e, roughness: 0.38, metalness: 0.7 }));
  add([colorize(join(dark.map((g) => strip(g))), (_p, c) => c.setRGB(0.016, 0.017, 0.019))], new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: 0.9, side: THREE.DoubleSide }));
  add(red, glass(0x6a1a14, 0x120202));
  add(green, glass(0x145a38, 0x020f07));
  add(white, glass(0xcfd2cc, 0x181814));
}
