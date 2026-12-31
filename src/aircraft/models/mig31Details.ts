// The MiG-31BM's small parts: the fins under the tail, the wing fences, the gun's long pod on the right side, the folded refuelling probe and the
// pitot tube ahead of the windscreen, the boom on the nose, scoops, ridges, rods and aerials, the lamps; the plates between the two nozzles; and
// the dark seals inside the slots, so that nothing shows through.
//
// Placed on photographs on Wikimedia Commons (those named in mig31Shape.ts) and on tnikita's model on Sketchfab.
// GUESS: the aerials' own sizes, how deep the recesses go, and what stands on the parts of the belly that no photograph shows.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, colorize, join, lathe, mirror, rod, strip } from './kit';
import { decal } from './f35aDetails';
import { AILERON, ENGINE, FIN, FLAP, SLAT, STAB, creased, finLe, finSide, finTe, finX, flapHinge, lowY, poly, sheet, sideX, slatHinge, stabAt, stabTe, steps, upY, ventralX, VENTRAL, wingAt, wingLe, wingTe, BOOM_Z, NOSE_Z, END_Z } from './mig31Shape';

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const spread = (a: number, b: number, n: number) => range(n + 1, (i) => mix(a, b, i / n));
/** a long rounded body: at every z its middle and its two half sizes */
type Ring = [z: number, x: number, y: number, rx: number, ry: number];
const bulb = (r: Ring[], n = 24, a0 = 0, a1 = Math.PI * 2) => sheet(r.map(([z, x, y, p, q]) => range(n + 1, (i): P3 => { const a = mix(a0, a1, i / n); return [x + p * Math.cos(a), y + q * Math.sin(a), z]; })));

/** the gun's pod on the right side: its middle, how thick, its ends; the muzzles are at the front */
export const GUN = { x: 1.69, y: -0.645, r: 0.16, z0: 1.19, z1: 3.6 } as const;
const gunR = poly([[1.19, 0.048], [1.3, 0.078], [1.45, 0.122], [1.58, 0.15], [1.7, 0.159], [1.8, 0.16], [3.0, 0.16], [3.1, 0.155], [3.25, 0.13], [3.45, 0.088], [3.56, 0.066], [3.595, 0.045], [3.6, 0.004]]);

// --- the fins under the tail -------------------------------------------------------------------------------------------------------------------

/** the ventral fin's lower edge at z */
const ventralEdge = poly(VENTRAL.slice(1, 4).map(([z, y]): P2 => [z, y]));
/** a ventral fin, right side: a thin plate with chamfered edges, its top inside the belly */
export function ventral(): Geo {
  const z0 = VENTRAL[0][0], z1 = VENTRAL[3][0], n = 12;
  return creased(sheet([z0, z0 + 0.02, ...steps(z0 + 0.08, VENTRAL[2][0], 0.1), ...steps(VENTRAL[2][0], z1 - 0.08, 0.13).slice(1), z1 - 0.03, z1].map((z) => {
    const lo = ventralEdge(z), hi = Math.max(lo + 0.05, lowY(1.19, z) + 0.06), half = (y: number) => Math.min(0.016 + 0.03 * ((y - lo) / 0.7), 0.003 + 0.26 * Math.min((y - lo) * 0.9, z1 - z, (z - z0) * 0.8 + 0.02));
    const side = (s: number) => range(n + 1, (i): P3 => { const y = lo + (hi - lo) * (i / n) ** 1.5; return [ventralX(y) + s * half(y), y, z]; });
    return [...side(-1).reverse(), ...side(1).slice(1)];
  })), 25);
}

// --- the wing fences -----------------------------------------------------------------------------------------------------------------------------

export const FENCE_X = 3.35;
const fenceH = poly([[0.945, 0.03], [0.96, 0.075], [1.0, 0.125], [1.08, 0.165], [1.25, 0.185], [2.4, 0.19], [3.6, 0.15], [4.24, 0.112], [4.33, 0.09], [4.38, 0.05], [4.4, 0.004]]);
/** the fence on the right wing: `front`, the piece that goes with the slat, or the one behind it */
export function fence(front: boolean): Geo {
  const cut = slatHinge(FENCE_X), x = FENCE_X, zs = front ? [0.945, 0.96, 0.98, 1.0, 1.04, 1.08, 1.16, 1.25, 1.35, cut - 0.004] : [cut - 0.001, ...steps(cut + 0.1, 4.24, 0.2), 4.28, 4.33, 4.36, 4.38, 4.395, 4.4];
  const row = (z: number, k = 1): P3[] => { const y = wingAt(x, z)[1], h = fenceH(z) * k, w = 0.013; return [[w, -0.02], [w, h * 0.86], [w * 0.75, h * 0.96], [0, h], [-w * 0.75, h * 0.96], [-w, h * 0.86], [-w, -0.02]].map(([d, u]): P3 => [x + d, y + u, z]); };
  const rows = zs.map((z) => row(z));
  // (closed where the two pieces meet)
  if (front) rows.push(row(cut - 0.004, 0.02)); else rows.unshift(...[-0.045, 0].map((d) => row(cut - 0.001 + d).map(([a, b, c]): P3 => [x + (a - x) * 0.5, b - 0.006, c])));
  return creased(sheet(rows), 40);
}

// --- the arms over the flaps' hinges ----------------------------------------------------------------------------------------------------------

const ARMS = [3.05, 5.1] as const;
/** the small fairings under a hinge, right side: the half on the wing, or the one that goes with the flap; `wall`: only the end that closes it in the gap */
export function arm(k: 0 | 1, rear: boolean, wall = false): Geo {
  const x0 = ARMS[k], h = flapHinge(x0), [a, b] = rear ? [h + 0.052, h + 0.3] : [h - 0.32, h - 0.003], n = 12, m = 12;
  const row = (z: number, d: number): P3[] => { const t = rear ? (z - a) / (b - a) : (b - z) / (b - a), w = 0.034 * Math.sqrt(Math.max(0.0005, 1 - t ** 1.7)), y = 0.068 * Math.max(0, 1 - t * t); return range(m + 1, (i): P3 => { const u = (2 * i) / m - 1; return [x0 + u * w, wingAt(x0 + u * w, z)[0] + 0.004 - d * y * (1 - u ** 4), z]; }); };
  const rows = range(n + 1, (i) => row(mix(a, b, i / n), 1));
  if (wall) return creased(strip(sheet(rear ? [row(a, 0), row(a, 1)] : [row(b, 1), row(b, 0)])));
  return creased(strip(sheet(rows)));
}

// --- the seals ---------------------------------------------------------------------------------------------------------------------------------

const mid = (x: number, z: number): P3 => { const [a, b] = wingAt(x, z); return [x, (a + b) / 2, z]; };
const across = (x0: number, x1: number, z0: (x: number) => number, z1: (x: number) => number) => sheet(spread(0, 1, 14).map((t) => [x0, x1].map((x) => mid(x, mix(z0(x), z1(x), t)))));

/** the dark strip between flap and aileron, right side: each carries its half and takes it along when it moves */
export function endSeal(k: 0 | 1): Geo {
  const m = (FLAP[1] + AILERON[0]) / 2, z0 = (x: number) => flapHinge(x) + 0.052, te = (x: number) => wingTe(x) - 0.012;
  return k ? across(m - 0.0006, AILERON[0] + 0.012, z0, te) : across(FLAP[1] - 0.012, m + 0.0006, z0, te);
}

/** dark strips inside the slots of slats, flaps, ailerons and tailplanes, right side */
export function seals(): Geo {
  const along = (x0: number, x1: number, z: (x: number) => number, d0: number, d1: number) => sheet(steps(x0, x1, 0.16).map((x) => [mid(x, z(x) + d0), mid(x, z(x) + d1)]));
  const te = (x: number) => wingTe(x) - 0.03;
  return join([
    along(SLAT[0], SLAT[1], slatHinge, -0.032, 0.014), along(FLAP[0], AILERON[1], flapHinge, -0.012, 0.062),
    across(FLAP[0] - 0.006, FLAP[0] + 0.012, flapHinge, te), across(AILERON[1] - 0.012, AILERON[1] + 0.006, flapHinge, te),
    across(SLAT[0] - 0.006, SLAT[0] + 0.012, (x) => wingLe(x) + 0.02, slatHinge), across(SLAT[1] - 0.012, SLAT[1] + 0.006, (x) => wingLe(x) + 0.02, slatHinge),
  ]);
}

// --- all of them -----------------------------------------------------------------------------------------------------------------------------------

export function buildDetailsMig31(v: AirframeVisual, skin: (g: Geo) => void): void {
  const body: Geo[] = [], metal: Geo[] = [], pale: Geo[] = [], black: Geo[] = [], brown: Geo[] = [], dark: Geo[] = [], tip: Geo[] = [], red: Geo[] = [], green: Geo[] = [], white: Geo[] = [];
  const add = (g: Geo[], m: THREE.Material, detail = true) => { if (g.length) v.addMesh(join(g.map((q) => strip(q))), m, v.body, false).userData.detail = detail; };
  const both = (list: Geo[], ...g: Geo[]) => { for (const q of g) list.push(q, mirror(q)); };

  both(body, ventral(), fence(false), arm(0, false), arm(1, false));
  both(dark, seals(), arm(0, false, true), arm(1, false, true));

  // --- the boom on the radome: a pale cone, a stout tube that draws in, and the thin one it ends in, with a small port on each side
  // ("RF-92369" from the side)
  {
    const y = -0.067, z0 = NOSE_Z + 0.23, r0 = (upY(0, z0) - lowY(0, z0)) / 2;
    body.push(turned([[r0 - 0.012, z0 + 0.012], [r0 + 0.0015, z0], [(upY(0, -11.51) - lowY(0, -11.51)) / 2 + 0.004, -11.51], [0.038, -11.56], [0.0355, -11.62], [0.0345, -11.99], [0.032, -12.07], [0.026, -12.13], [0.02, -12.165], [0.012, -12.18]], 32, 0, y));
    metal.push(rod(V(0, y, -12.175), V(0, y, BOOM_Z), 0.0135, 0.0115, 18));
    for (const s of [1, -1]) dark.push(new THREE.SphereGeometry(0.009, 14, 8).scale(0.4, 1, 1.8).translate(s * 0.0345, y, -11.94));
  }

  // --- the refuelling probe, folded into its trough left of the windscreen: a black body, a white nozzle; ahead of it the dark end of the trough
  {
    const px = (z: number) => -0.385 + 0.02 * (z + 7.6), at = (z: number) => upY(-px(z), z), R = poly([[-7.99, 0.05], [-7.86, 0.052], [-7.7, 0.052], [-7.5, 0.062], [-7.38, 0.06], [-7.26, 0.04], [-7.17, 0.012]]);
    black.push(creased(bulb([...spread(-7.9, -7.17, 14)].map((z): Ring => [z, px(z), at(z) + 0.022 * Math.min(1, (-7.1 - z) / 0.25), R(z), R(z)]))));
    const z = -7.9, x = px(z), y = at(z) + 0.022, dip = -0.24; // (its nose follows the slope of the jet's own)
    const cone = (p: P2[]) => turned(p, 24).rotateX(Math.atan(dip)).translate(x, y, z);
    metal.push(cone([[0.05, 0.01], [0.054, 0], [0.054, -0.028], [0.049, -0.034], [0.049, -0.062], [0.055, -0.066], [0.055, -0.09], [0.046, -0.094]]));
    pale.push(cone([[0.047, -0.09], [0.05, -0.1], [0.044, -0.14], [0.03, -0.17], [0.012, -0.186], [0.0005, -0.188]]));
    const on = (a: number, b: number) => V(b, upY(Math.abs(b), a), a), o: P2[] = [[-8.27, -0.375], [-8.2, -0.425], [-8.05, -0.452], [-7.9, -0.455], [-7.6, -0.46], [-7.4, -0.45], [-7.4, -0.31], [-7.6, -0.3], [-7.9, -0.3], [-8.05, -0.305], [-8.2, -0.335]];
    dark.push(decal(o, on, V(0, 1, 0), 0.0025, 4));
    white.push(decal([[-8.22, -0.377], [-8.17, -0.41], [-8.11, -0.405], [-8.11, -0.35], [-8.17, -0.345]], on, V(0, 1, 0), 0.004, 3));
  }

  // --- the pitot tube on its leaning foot, right of the middle, and the brown blade beside it
  {
    const foot = (z: number) => upY(0.24, z);
    black.push(creased(sheet(spread(-0.005, 1, 4).map((t) => { const x = 0.244, y = mix(foot(-7.82), 0.925, t), a = mix(-7.9, -7.8, t), b = mix(-7.72, -7.69, t); return [[0, a], [0.012, a + 0.03], [0.012, b - 0.04], [0, b], [-0.012, b - 0.04], [-0.012, a + 0.03], [0, a]].map(([d, z]): P3 => [x + d, y, z]); }), true), 30));
    const at = (z: number): [number, number] => { const t = (z + 7.69) / -0.93; return [mix(0.244, 0.225, t), mix(0.935, 0.812, t)]; };
    black.push(bulb(poly2([[-8.2, 0.013], [-8.1, 0.02], [-7.98, 0.027], [-7.88, 0.028], [-7.78, 0.02], [-7.69, 0.002]]).map(([z, r]): Ring => [z, ...at(z), r, r]), 18));
    pale.push(rod(V(...at(-8.18), -8.18), V(...at(-8.62), -8.62), 0.0125, 0.009, 16));
    dark.push(new THREE.CircleGeometry(0.006, 12).rotateY(Math.PI).translate(...at(-8.6205), -8.6215));
    brown.push(creased(sheet(spread(0, 1, 3).map((t) => { const x = 0.172 + 0.012 * t, a = mix(-8.17, -8.13, t), b = mix(-7.99, -8.03, t), y = (z: number) => upY(0.172, z) - 0.004 + 0.1 * t, w = 0.007 * (1 - 0.4 * t); return [[0, a], [w, a + 0.03], [w, b - 0.02], [0, b], [-w, b - 0.02], [-w, a + 0.03], [0, a]].map(([d, z]): P3 => [x + d, y(z), z]); }), true), 30));
    // (six thin pins ahead of the probe)
    for (const z of [-8.36, -8.31, -8.17, -8.09, -8.01, -7.93]) { const y = upY(0.2, z); black.push(rod(V(-0.2, y - 0.01, z), V(-0.203, y + 0.062, z), 0.007, 0.005, 8)); }
  }

  // --- the humps on the intakes' roofs, behind the hollow in front of them
  {
    const floor = (z: number) => -0.1 * Math.max(0, Math.min(1, (-3.02 - z) / 0.46)) - 0.006, w = poly([[-3.41, 0.012], [-3.36, 0.06], [-3.3, 0.1], [-3.15, 0.165], [-3.0, 0.19], [-2.85, 0.17], [-2.7, 0.11], [-2.6, 0.05], [-2.54, 0.012]]), h = poly([[-3.41, -0.082], [-3.36, -0.03], [-3.3, 0.03], [-3.15, 0.118], [-3.0, 0.152], [-2.85, 0.135], [-2.7, 0.08], [-2.6, 0.03], [-2.54, 0.004]]);
    both(body, creased(sheet([-3.41, -3.39, -3.36, -3.33, -3.3, -3.22, -3.15, -3.07, -3.0, -2.92, -2.85, -2.77, -2.7, -2.65, -2.6, -2.57, -2.54].map((z) => { const x = 1.21, n = 18, r = range(n + 1, (i): P3 => { const a = (Math.PI * i) / n, q = x + w(z) * Math.cos(a); return [q, upY(q, z) + mix(floor(z), Math.max(h(z), floor(z) + 0.002), Math.sin(a) ** 1.25), z]; }); return r; }))));
  }

  // --- the pods along the lower edge of the intakes, the strakes on their sides, the small lamps' housings
  {
    const r = poly([[-3.5, 0.002], [-3.35, 0.026], [-3.1, 0.05], [-2.8, 0.06], [-2.55, 0.055], [-2.35, 0.035], [-2.2, 0.003]]);
    both(body, creased(bulb(spread(-3.5, -2.2, 18).map((z): Ring => [z, 1.19, lowY(1.19, Math.max(z, -3.3)) + 0.004, r(z) * 1.05, r(z)]))));
    const s = poly([[-1.88, 0.004], [-1.8, 0.03], [-1.6, 0.045], [0.0, 0.045], [0.25, 0.03], [0.4, 0.004]]);
    both(body, creased(sheet([-1.88, -1.84, -1.8, -1.7, -1.6, ...steps(-1.4, 0, 0.35), 0.1, 0.2, 0.3, 0.4].map((z) => { const x = sideX(-0.29, z), d = s(z); return [[x - 0.01, -0.306, z], [x + d * 0.8, -0.297, z], [x + d, -0.29, z], [x + d * 0.8, -0.283, z], [x - 0.01, -0.274, z]] as P3[]; })), 60));
    both(metal, ...[-0.03, 0.03].map((d) => rod(V(sideX(-0.7, -2.7) - 0.01, -0.7, -2.7 + d), V(sideX(-0.7, -2.7) + 0.075, -0.735, -2.74 + d), 0.009, 0.004, 8)));
  }

  // --- the gun's pod: slots and gills in its skin, a dark window, the six muzzles behind the hole in its nose
  {
    const { x, y, z0 } = GUN;
    body.push(creased(bulb([z0, 1.22, 1.3, 1.38, 1.45, 1.52, 1.58, 1.64, 1.7, 1.8, ...steps(2, 3, 0.25), 3.05, 3.1, 3.17, 3.25, 3.35, 3.45, 3.52, 3.56, 3.58, 3.595, 3.6].map((z): Ring => [z, x, y, gunR(z), gunR(z)]), 32)));
    body.push(lathe([[0.04, z0 + 0.006], [0.041, z0 - 0.002], [0.046, z0 - 0.004], [0.048, z0]], 32, x, y));
    dark.push(lathe([[0.0405, z0 + 0.004], [0.039, z0 + 0.08], [0.0005, z0 + 0.081]], 24, x, y));
    metal.push(...range(6, (i) => { const a = (i / 6) * Math.PI * 2; return rod(V(x + 0.023 * Math.cos(a), y + 0.023 * Math.sin(a), z0 + 0.079), V(x + 0.023 * Math.cos(a), y + 0.023 * Math.sin(a), z0 + 0.022), 0.0085, 0.0085, 10); }));
    const on = (z: number, a: number) => V(x + gunR(z) * Math.cos(a), y + gunR(z) * Math.sin(a), z), box = (z: number, a: number, w: number, h: number): P2[] => [[z - w, a - h], [z + w, a - h], [z + w, a + h], [z - w, a + h]];
    for (const q of [1.74, 1.79, 1.86, 1.91, 1.98, 2.03]) for (const a of [0.36, -0.42]) dark.push(decal(box(q, a, 0.01, 0.24), on, V(1, a, 0), 0.003, 4));
    // (under it, where the empty cases leave)
    dark.push(decal(box(2.27, -1.62, 0.11, 0.2), on, V(0, -1, 0), 0.004, 8));
    for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) dark.push(decal(box(2.13 + j * 0.115, 0.72 - i * 0.18, 0.046, 0.045), on, V(1, 0.72 - i * 0.18, 0), 0.003, 3));
    dark.push(decal([[2.53, 0.42], [2.73, 0.42], [2.75, 0.86], [2.56, 0.9]], on, V(1, 0.6, 0), 0.006, 8));
  }

  // --- the bulge over the gun's feed, on the flank just above the pod: a low hood, highest in its middle, drawn out aft
  {
    const top = poly([[2.08, -0.455], [2.2, -0.4], [2.38, -0.325], [2.52, -0.285], [2.66, -0.32], [2.8, -0.385], [2.96, -0.45]]), out = poly([[2.08, 0], [2.2, 0.022], [2.38, 0.045], [2.55, 0.052], [2.72, 0.036], [2.88, 0.014], [2.96, 0]]);
    body.push(creased(sheet(spread(2.08, 2.96, 23).map((z) => spread(1, 0, 13).map((t): P3 => { const y = mix(top(z), -0.475, t), k = t < 0.45 ? Math.sin((t / 0.45) * (Math.PI / 2)) ** 0.7 : Math.cos(((t - 0.45) / 0.55) * (Math.PI / 2)) ** 0.8; return [sideX(y, z) - 0.002 + (out(z) + 0.002) * k, y, z]; }))), 40));
  }

  // --- the fairing along the joint of wing and body, underneath: from the wing's glove back to the flap, with a bulge ahead of its middle
  // (measured in "bn99 2020", on the left side)
  {
    const low = poly([[-1.45, 0.6], [-1.2, 0.592], [-0.7, 0.555], [0.2, 0.445], [1, 0.362], [1.8, 0.34], [2.6, 0.352], [3.4, 0.37], [4, 0.395], [4.6, 0.445], [4.95, 0.478]]);
    const out = poly([[-1.45, 0], [-1.2, 0.03], [-0.7, 0.08], [-0.3, 0.12], [0.4, 0.133], [0.8, 0.125], [0.92, 0.138], [1.06, 0.178], [1.3, 0.155], [1.75, 0.088], [2.1, 0.07], [2.8, 0.082], [3.4, 0.076], [4, 0.066], [4.6, 0.04], [4.95, 0.004]]);
    const zs = [-1.45, -1.35, ...steps(-1.2, 0.7, 0.19), 0.8, 0.86, 0.92, 0.98, 1.06, 1.16, 1.3, 1.5, 1.75, ...steps(2.1, 4.6, 0.25), 4.75, 4.95];
    both(body, creased(sheet(zs.map((z) => range(11, (i): P3 => { const a = (1 - i / 10) * (Math.PI / 2), x0 = sideX(low(z), z) - 0.006, x1 = x0 + 0.004 + out(z), wing = wingAt(Math.max(1.61, x1), z)[0] + 0.006, h = Math.max(0.002, wing - low(z)); return [x0 + (x1 - x0) * Math.cos(a), wing - h * Math.sin(a), z]; }))), 40));
  }

  // --- the ridge along each fin's foot, out to the rear edge, with a small box under it
  {
    const x = (z: number, y: number) => Math.max(sideX(y, Math.min(z, END_Z - 0.01)), finX(y) + (z > finLe(y) && z < finTe(y) ? finSide(y, z) : 0)), r = poly([[4.75, 0.003], [4.95, 0.03], [5.3, 0.047], [8.2, 0.045], [8.6, 0.03], [8.82, 0.003]]), y = (z: number) => mix(0.665, 0.565, (z - 4.75) / 4.05);
    both(body, creased(bulb([4.75, 4.85, 4.95, 5.1, 5.3, ...steps(5.6, 8.2, 0.3), 8.4, 8.6, 8.75, 8.82].map((z): Ring => [z, x(z, y(z)) - 0.006, y(z), r(z), r(z)]), 18)));
    both(body, creased(bulb([7.7, 7.72, 7.76, 7.84, 7.95, 8.03, 8.07, 8.09].map((z, i): Ring => { const k = [0.05, 0.6, 0.9, 1, 1, 0.9, 0.6, 0.05][i]; return [z, x(z, 0.53) - 0.004, 0.53, 0.038 * k, 0.05 * k]; }), 14)));
  }

  // --- on the fins: a flat plate with a red front corner, the fairing over the rudder's bearing, pods and rods at the rear edge
  for (const s of [1, -1] as const) {
    const on = (y: number, z: number, d: number) => V(s * (finX(y) + d), y, z), y = 2.745;
    const slab = (p: P2[], t: number) => { const m = p.length, row = (u: number) => [...p, p[0]].map(([d, z]): P3 => { const q = on(y + u, z, d); return [q.x, q.y, q.z]; }), g = [sheet([row(-t), row(t)], s > 0)]; for (const u of [-t, t]) { const c = row(u); for (let i = 1; i + 1 < m; i++) g.push(sheet([[c[0], c[i]], [c[0], c[i + 1]]], u > 0 === s > 0)); } return join(g.map(strip)); };
    body.push(slab([[0.01, 7.88], [0.05, 7.93], [0.115, 8.13], [0.115, 8.82], [0.01, 8.88]], 0.009));
    tip.push(slab([[0.07, 7.985], [0.1165, 8.126], [0.1165, 8.17], [0.085, 8.075]], 0.0102));
    const bulbAt = (q: number, z0: number, z1: number, d: number, rx: number, ry: number, n = 14) => { const g = bulb(range(n + 1, (i): Ring => { const t = i / n, k = Math.max(0.03, Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 0.55); return [mix(z0, z1, t), finX(q) + d, q, rx * k, ry * k]; }), 16); return s > 0 ? g : mirror(g); };
    body.push(creased(bulbAt(1.575, 8.08, 8.32, finSide(1.575, 8.2) + 0.035, 0.05, 0.05)), rodG(on(1.575, 8.2, 0.03), on(1.575, 8.2, finSide(1.575, 8.2) + 0.04), 0.03));
    // (GUESS: the same on the fins' inner sides, which the photographs hardly show)
    for (const [q, d, r, z1] of [[2.6, 0.03, 0.03, 9.13], [2.545, -0.032, 0.036, 9.16]] as const) {
      body.push(creased(bulbAt(q, 8.8, z1, d, r, r)));
      const g = lathe([[r * 0.93, z1 - 0.1], [r * 1.02, z1 - 0.06], [r * 0.8, z1 - 0.02], [r * 0.4, z1 + 0.012], [0.0005, z1 + 0.022]], 16, finX(q) + d, q);
      tip.push(s > 0 ? g : mirror(g));
    }
    for (const q of [2.74, 2.68, 2.29, 2.26, 2.225]) { const e = finTe(q); metal.push(rod(on(q, e - 0.06, 0), on(q, e + 0.07, 0), 0.0055, 0.0045, 8)); tip.push(rod(on(q, e + 0.066, 0), on(q, e + 0.1, 0), 0.0085, 0.0075, 10)); }
  }

  // --- the rods at the wingtips, front and rear, with red ends; the lamps between them
  for (const s of [1, -1] as const) {
    const P = (x: number, y: number, z: number) => V(s * x, y, z), x = 6.655, y0 = (wingAt(6.6, 4.1)[0] + wingAt(6.6, 4.1)[1]) / 2, y1 = (wingAt(6.6, 5.9)[0] + wingAt(6.6, 5.9)[1]) / 2;
    body.push(rod(P(x, y0, 4.05), P(x, y0 + 0.008, 3.64), 0.03, 0.033, 18));
    tip.push(turned([[0.0332, 3.642], [0.0335, 3.58], [0.028, 3.51], [0.016, 3.462], [0.0005, 3.45]], 18, s * x, y0 + 0.008));
    body.push(rod(P(x, y1, 5.7), P(x, y1 - 0.004, 5.98), 0.022, 0.018, 16));
    tip.push(rod(P(x, y1 - 0.004, 5.978), P(x, y1 - 0.006, 6.075), 0.0195, 0.013, 16));
    const [a, b] = wingAt(6.72, 4.16), y = (a + b) / 2;
    metal.push(rod(P(6.7, y, 4.3), P(6.742, y, 4.12), 0.03, 0.036, 18));
    (s < 0 ? red : green).push(new THREE.SphereGeometry(0.034, 20, 14).scale(1, 1, 1.25).translate(s * 6.745, y, 4.105));
    v.addNavLight(P(6.748, y, 4.1), s < 0 ? 'red' : 'green', 0.024);
  }

  // --- wicks at the tailplanes' rear corners and the wings' rear edges
  for (const [x, z, y] of [[STAB.x1 - 0.05, stabTe(STAB.x1 - 0.05), stabAt(STAB.x1 - 0.05, stabTe(STAB.x1 - 0.05) - 0.01)[1]], ...[6.25, 5.75].map((q) => [q, wingTe(q), wingAt(q, wingTe(q))[1]])]) both(dark, rod(V(x, y - 0.004, z - 0.02), V(x, y - 0.004, z + 0.1), 0.004, 0.002, 6));

  // --- the aerials on the spine and under the belly; the beacons
  {
    const z = -1.95, y = upY(0, z);
    body.push(creased(sheet(spread(-0.02, 1, 6).map((t) => { const c = z + 0.14 * t, a = mix(0.034, 0.019, t), w = mix(0.012, 0.006, t); return range(13, (i): P3 => { const q = (-i / 12) * Math.PI * 2; return [w * Math.cos(q), y + 0.375 * t, c + a * Math.sin(q)]; }); })), 50));
    const blade = (x: number, q: number, h: number, l: number, up: 1 | -1) => { const at = (d: number) => (up > 0 ? upY(Math.abs(x), d) : lowY(Math.abs(x), d)); return creased(sheet(spread(0, 1, 4).map((t) => { const a = q + l * 0.42 * t, b = q + l * (1 - 0.06 * t), w = 0.011 * (1 - 0.5 * t); return ([[0, a], [w, mix(a, b, 0.3)], [w, mix(a, b, 0.75)], [0, b], [-w, mix(a, b, 0.75)], [-w, mix(a, b, 0.3)], [0, a]] as P2[]).map(([d, e]): P3 => [x + d, at(e) + up * (h * t - 0.006), e]); }), up > 0), 30); };
    // (GUESS: where the upper beacon sits. The lower one shines out of the dark oval opening in the belly's keel; a second opening beside it)
    for (const [x, q, a, b] of [[0, 5.6, 0.034, 0.075], [0.2, 6.5, 0.028, 0.055]]) { const g = new THREE.SphereGeometry(1, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI).scale(a, 0.006, b); dark.push(strip(g.rotateZ(Math.atan((lowY(x + 0.02, q) - lowY(x - 0.02, q)) / 0.04)).translate(x, lowY(x, q) + 0.001, q))); }
    for (const [q, up] of [[4.6, 1], [5.6, -1]] as const) { const e = up > 0 ? upY(0, q) : lowY(0, q); if (up > 0) metal.push(lathe([[0.052, 0], [0.05, 0.012], [0.036, 0.016]], 24).rotateX(up > 0 ? -Math.PI / 2 : Math.PI / 2).translate(0, e, q)); if (up > 0) red.push(new THREE.SphereGeometry(0.036, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.2, 1).translate(0, e + 0.012, q)); v.addNavLight(V(0, e + up * 0.035, q), 'strobe', 0.022); }
  }

  // --- between the two shrouds: a plate above and one below, a post up the middle, the lug with its hole on the lower one
  const burnt: Geo[] = [];
  {
    // (how far in the shrouds reach beside a plate `h` off their middle)
    const R = poly([[8.83, 0.7], [9.08, 0.695], [9.23, 0.686], [9.4, 0.669], [9.55, 0.65]]), gap = (z: number, h: number) => 0.735 - Math.sqrt(R(z) ** 2 - h * h) + 0.012;
    for (const [h, z1, s] of [[0.5, 9.36, 1], [0.47, 9.52, -1]]) {
      const zs = spread(8.8, z1, 7), at = (z: number, t: number, d: number): P3 => { const w = gap(z, h); return [w * t, ENGINE.y + s * (h - 0.05 * Math.abs(t) ** 3 - d), z]; }, T = [-1, -0.7, -0.35, 0, 0.35, 0.7, 1];
      const ring = (z: number, k = 1) => { const top = T.map((t) => at(z, t, 0)), low = [...T].reverse().map((t) => at(z, t, 0.022 * k)); return s > 0 ? [...top, ...low, top[0]] : [...top, ...low, top[0]].reverse(); };
      (s > 0 ? burnt : body).push(creased(sheet([...zs.map((z) => ring(z)), ring(z1, 0.02)]), 35), strip(new THREE.BoxGeometry(0.02, 0.018, z1 - 8.9).translate(0, ENGINE.y + s * (h + 0.006), (z1 + 8.9) / 2)));
      for (const e of [-1, 1]) (s > 0 ? burnt : body).push(strip(new THREE.BoxGeometry(0.016, 0.04, z1 - 8.95).translate(e * 0.085, ENGINE.y + s * (h - 0.035), (z1 + 8.95) / 2)));
    }
    burnt.push(strip(new THREE.BoxGeometry(0.03, 0.91, 0.16).translate(0, ENGINE.y + 0.02, 9.0)));
    const lug = new THREE.Shape([[-0.072, 0], [0.072, 0], [0.058, 0.075], [0.03, 0.105], [-0.03, 0.105], [-0.058, 0.075]].map(([x, y]) => new THREE.Vector2(x, y)));
    lug.holes.push(new THREE.Path(range(18, (i) => new THREE.Vector2(0.017 * Math.cos((i / 18) * Math.PI * 2), 0.058 + 0.017 * Math.sin((i / 18) * Math.PI * 2)))));
    body.push(strip(new THREE.ExtrudeGeometry(lug, { depth: 0.03, bevelEnabled: false }).translate(0, ENGINE.y - 0.455, 9.43)));
  }

  skin(join(body.map((g) => strip(g))));
  add(burnt, new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.07, 0.06, 0.053), roughness: 0.6, metalness: 0.45 }));
  const glass = (c: number, e: number) => new THREE.MeshStandardMaterial({ color: c, emissive: e, roughness: 0.18, metalness: 0.05 });
  add(metal, new THREE.MeshStandardMaterial({ color: 0x8f918e, roughness: 0.4, metalness: 0.65 }));
  add(pale, new THREE.MeshStandardMaterial({ color: 0xb9bdbd, roughness: 0.55, metalness: 0.05 }), false);
  add(black, new THREE.MeshStandardMaterial({ color: 0x2b2e30, roughness: 0.62, metalness: 0.05 }), false);
  add(brown, new THREE.MeshStandardMaterial({ color: 0x5a3327, roughness: 0.6, metalness: 0.05 }));
  add([colorize(join(dark.map((g) => strip(g))), (_p, c) => c.setRGB(0.016, 0.017, 0.019))], new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: 0.9, side: THREE.DoubleSide }));
  add(tip, new THREE.MeshStandardMaterial({ color: 0xa8352a, roughness: 0.55, metalness: 0.02 }));
  add(red, glass(0x6a1a14, 0x120202));
  add(green, glass(0x145a38, 0x020f07));
  add(white, glass(0x8b9ea0, 0x060808));
}
/** a turned body whose outline is given from the rear forward */
const turned = (p: P2[], n: number, x = 0, y = 0) => lathe([...p].reverse(), n, x, y);
/** corner points with more between them, the way the body tables are read */
const poly2 = (p: P2[], n = 14): P2[] => { const f = poly(p), a = p[0][0], b = p[p.length - 1][0]; return spread(a, b, n).map((z): P2 => [z, f(z)]); };
const rodG = (a: THREE.Vector3, b: THREE.Vector3, r: number) => rod(a, b, r, r, 14);
