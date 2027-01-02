// The Su-35S's small parts: the infra-red sensor's ball in its housing ahead of the windscreen (right), a small sensor's fairing (left),
// the refuelling probe in its recess (left), the air-data tubes, pins and aerials round the nose and on the back, the light strips, the
// gun's fairing with its barrel (right), the scoops, outlet and flare dispensers on the shelves between the engines, the scoop at each
// fin's foot, the warners and aerials on the fins and the sting, the plates of the engines' tail rings,
// and the lights.
// Where they are and how big: measured on "Su-35S (War Thunder)" by 610member (Sketchfab, CC BY), mostly to about 2 cm; how the gun's
// muzzle, the sensor's glass and the light strips look, from photographs of jet 07 at Le Bourget in 2013 (Vitaly V. Kuzmin).
// GUESS: how deep the probe's recess and the scoops go.

import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { type P2, type P3, colorize, join, mirror, strip } from './kit';
import { decal } from './f35aDetails';
import './su35Tips';
import { box, cyl, prism } from './f35aCockpit';
import { pod, eased } from './typhoonDetails';
import { creased, sheet, push, steps, stretch, skinX, skinY, glassX, fin, finPoint, finDepth, foilAt, depthOf, ringRow, wing, POD, FIN_X, FIN_TOP, ENGINE } from './su35Shape';

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const pair = (g: Geo): Geo[] => [g, mirror(g.clone())];
const top = (x: number, z: number) => skinY(x, z, true), bot = (x: number, z: number) => skinY(x, z, false);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0), out = (s: number) => V(s, 0, 0);
/** on the body's side [z, y], on its back and belly [x, z] */
const onSide = (s: number) => (z: number, y: number) => V(s * skinX(y, z), y, z), onTop = (x: number, z: number) => V(x, top(x, z), z), onBelly = (x: number, z: number) => V(x, bot(x, z), z);
const rect = (a0: number, b0: number, a1: number, b1: number): P2[] => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
const grown = ([a0, b0, a1, b1]: readonly [number, number, number, number], d: number) => rect(a0 - d, b0 - d, a1 + d, b1 + d);
const oval = (a: number, b: number, ra: number, rb = ra, n = 22): P2[] => range(n, (i): P2 => [a + Math.cos((i / n) * 2 * Math.PI) * ra, b + Math.sin((i / n) * 2 * Math.PI) * rb]);
/** a thin plate standing in the plane of the jet's length: outline [z, y] about x, w thick */
const blade = (o: P2[], x: number, w: number) => prism(o, x - w / 2, x + w / 2, Math.min(0.003, w * 0.3));
/** an air-data tube on its short strut: where the strut stands, which way is out, its height, the tube's two ends along z */
const pitot = (p: THREE.Vector3, n: THREE.Vector3, h: number, z0: number, z1: number, r: number): Geo[] => {
  const q = p.clone().addScaledVector(n, h), a = p.clone().addScaledVector(n, -0.02);
  return [cyl(a.toArray() as P3, q.toArray() as P3, r * 1.1, 10), cyl([q.x, q.y, z1], [q.x, q.y, z0 + 0.03], r, 12), cyl([q.x, q.y, z0 + 0.03], [q.x, q.y, z0], r, 12, r * 0.6)];
};

const NAMES = ['body', 'skinny', 'dome', 'dark', 'shade', 'grey', 'steel', 'glow', 'ball', 'white', 'pale', 'red', 'caps'] as const;
type Lists = Record<(typeof NAMES)[number], Geo[]>;

export function buildDetailsSu35(v: AirframeVisual, skin: (g: Geo) => THREE.Mesh): void {
  const L = Object.fromEntries(NAMES.map((k) => [k, []])) as unknown as Lists;
  nose(L);
  back(L);
  gun(L);
  shelves(L);
  fins(L);
  sting(L);
  under(L);
  wingEnds(L);

  skin(creased(join(L.body.map((g) => strip(g)))));
  const add = (k: keyof Lists, p: THREE.MeshStandardMaterialParameters, shadow = false) => { if (L[k].length) v.addMesh(join(L[k].map((g) => strip(g))), new THREE.MeshStandardMaterial(p), v.body, shadow).userData.detail = true; }, two = THREE.DoubleSide;
  add('dark', { color: 0x15181a, roughness: 0.75, side: two }, true);
  add('shade', { color: 0x3d444a, roughness: 0.8, side: two });
  // (the scoops at the fins' feet, of the same pale skin as the fins' front edges above them)
  add('skinny', { color: 0x989d9a, roughness: 0.5, metalness: 0.05 }, true);
  add('grey', { color: 0x7d868c, roughness: 0.6, metalness: 0.1, side: two }, true);
  add('steel', { color: 0x74777a, roughness: 0.4, metalness: 0.6, side: two });
  // (the light strips: cream by day, and they shine a little by themselves for the dark)
  add('glow', { color: 0xcfc8a4, emissive: 0x1a1d0e, roughness: 0.55, side: two });
  add('ball', { color: 0x4a3a1c, roughness: 0.05, metalness: 0.65, envMapIntensity: 1.6 });
  // (the big sensor's glass, silvery with what stands behind it)
  add('dome', { color: 0x7f8a90, roughness: 0.04, metalness: 0.9, envMapIntensity: 1.5 });
  add('white', { color: 0xd3d5d3, roughness: 0.5, side: two });
  add('pale', { color: 0x858782, roughness: 0.6, metalness: 0.1, side: two });
  add('red', { color: 0x6e1f1a, roughness: 0.6 });
  // (grey, no bluer: in the sun they were the sky's own colour and looked like holes)
  add('caps', { color: 0x6c6e6c, roughness: 0.55, side: two });
  v.addMesh(tailPlates(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.45, side: two })).userData.detail = true;

  // --- the lights: red and green at the wingtips (su35Tips.ts puts them in their place), a white one on the sting, flashing beacons on the back and the belly
  for (const s of [-1, 1] as const) v.addNavLight(V(s * (POD.x + 0.1885), POD.y(4.7), 4.7), s < 0 ? 'red' : 'green', 0.0295);
  v.addNavLight(V(0, top(0, -1.68) + 0.022, -1.68), 'strobe', 0.03);
  v.addNavLight(V(0, bot(0, 2.6) - 0.02, 2.6), 'strobe', 0.03);
}

/** round the nose */
function nose({ body, dome, dark, shade, grey, steel, glow, ball, white, pale }: Lists): void {
  // the infra-red sensor's ball and the housing behind it, which runs out beside the windscreen's foot
  dome.push(strip(new THREE.SphereGeometry(0.112, 36, 24).translate(0.215, 0.985, -9.095)));
  const beside = (x: number, r: number, y: number, z: number) => Math.max(x, z > -8.9 ? glassX(y, z) + r + 0.004 : 0);
  body.push(pod(eased([[-9.1, 0.215, 0.985, 0.117, 0.117], [-9.02, 0.218, 0.985, 0.12, 0.121], [-8.92, 0.232, 0.988, 0.111, 0.114], [-8.8, beside(0.25, 0.085, 1.0, -8.8), 0.998, 0.085, 0.092], [-8.68, beside(0.27, 0.052, 1.02, -8.68), 1.012, 0.052, 0.062], [-8.56, beside(0.29, 0.022, 1.04, -8.56), 1.026, 0.022, 0.03], [-8.48, 0.305, 1.03, 0.002, 0.002]], 22), 40));
  dark.push(strip(new THREE.TorusGeometry(0.1135, 0.0045, 8, 44).translate(0.215, 0.985, -9.102)));
  // the small sensor on the left: a fairing cut slanting in front, a round window in it
  {
    const x = -0.235, y = 0.735, F = (z: number, rx: number, ry: number, dy: number) => [z, x, y + dy, rx, ry, 3] as const;
    body.push(pod([F(-9.79, 0.066, 0.052, 0.0), F(-9.72, 0.068, 0.056, 0.012), F(-9.62, 0.064, 0.056, 0.026), F(-9.52, 0.05, 0.044, 0.044), F(-9.44, 0.03, 0.026, 0.064), F(-9.39, 0.004, 0.004, 0.078)], 32));
    const face = (r: number, d: number) => strip(new THREE.CircleGeometry(r, 26).rotateY(Math.PI).translate(x, y + 0.004, -9.79 - d));
    shade.push(strip(new THREE.PlaneGeometry(0.128, 0.1).rotateY(Math.PI).translate(x, y, -9.7895)));
    dark.push(face(0.041, 0.0015));
    ball.push(strip(new THREE.SphereGeometry(0.036, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1).rotateX(-Math.PI / 2).translate(x, y + 0.004, -9.791)));
  }
  // the refuelling probe, folded away on the left: a long dark recess, the probe's white tip and its tube, the cover plate behind
  {
    const o: P2[] = [...range(9, (i): P2 => { const t = Math.PI / 2 + (i / 8) * Math.PI; return [-9.1 + Math.cos(t) * 0.12, 0.732 + Math.sin(t) * 0.066]; }), [-8.7, 0.684], [-8.7, 0.812]], at = (z: number, d: number): P3 => { const y = mix(0.738, 0.772, (z + 9.1) / 0.7), x = skinX(y, z); return [-(x - d), y, z]; };
    dark.push(decal(o, onSide(-1), out(-1), 0.006, 5));
    grey.push(cyl(at(-8.96, 0.01), at(-8.71, 0.01), 0.044, 22), cyl(at(-9.03, 0.007), at(-8.96, 0.01), 0.035, 22, 0.04));
    steel.push(cyl(at(-9.07, 0.003), at(-9.03, 0.007), 0.029, 20, 0.035), cyl(at(-8.945, 0.01), at(-8.925, 0.01), 0.048, 22), cyl(at(-8.75, 0.01), at(-8.735, 0.01), 0.048, 22));
    white.push(cyl(at(-9.155, -0.008), at(-9.07, 0.003), 0.012, 20, 0.029), strip(new THREE.SphereGeometry(0.012, 14, 10).translate(...at(-9.155, -0.008))));
    body.push(decal([[-8.72, 0.675], [-8.36, 0.71], [-8.36, 0.855], [-8.72, 0.818]], onSide(-1), out(-1), 0.007, 6));
    grey.push(decal(oval(-8.45, 0.785, 0.035), onSide(-1), out(-1), 0.014, 3));
  }
  // the air-data tubes: one on each side behind the radome, one more on the left by the cockpit; four pins below
  for (const s of [-1, 1]) {
    const p = V(s * skinX(0.51, -9.8), 0.51, -9.8);
    steel.push(...pitot(p, V(s * 0.94, 0.34, 0), 0.055, -9.97, -9.76, 0.0105));
    pale.push(decal([[-9.86, 0.475], [-9.75, 0.475], [-9.75, 0.545], [-9.86, 0.545]], onSide(s), out(s), 0.004, 3));
    for (const [z, y] of [[-9.66, -0.05], [-9.62, -0.22]]) { const x = skinX(y, z); steel.push(cyl([s * (x - 0.01), y, z], [s * (x + 0.035), y - 0.012, z - 0.012], 0.0075, 10, 0.005)); }
    // the window's two lenses, a round lens ahead of them
    for (const y of [0.302, 0.232]) dark.push(decal(oval(-9.385, y, 0.022, 0.024, 18), onSide(s), out(s), 0.004, 2));
    dark.push(decal(oval(-9.63, 0.19, 0.018, 0.018, 16), onSide(s), out(s), 0.005, 2));
    // the light strip under the colours' edge
    shade.push(decal(grown([-9.04, 0.055, -8.63, 0.1], 0.013), onSide(s), out(s), 0.003, 8));
    glow.push(decal(rect(-9.04, 0.055, -8.63, 0.1), onSide(s), out(s), 0.009, 8));
  }
  steel.push(...pitot(V(-skinX(0.75, -6.5), 0.75, -6.5), V(-0.94, 0.34, 0), 0.05, -6.6, -6.46, 0.008));
  // under it: a small black aerial, a pale blade, a stub, a long black fairing with a lamp at its end
  { const y = (z: number) => bot(0, z); dark.push(pod([[-9.63, 0, y(-9.63) - 0.004, 0.004, 0.004, 3], [-9.62, 0, y(-9.62) - 0.008, 0.024, 0.022, 3], [-9.53, 0, y(-9.53) - 0.01, 0.026, 0.024, 3], [-9.5, 0, y(-9.5) - 0.004, 0.004, 0.004, 3]], 24));
    pale.push(blade([[-8.985, y(-8.98) + 0.02], [-8.845, y(-8.85) + 0.02], [-8.862, -0.505], [-8.93, -0.51]], 0, 0.016));
    dark.push(pod([[-8.16, 0, y(-8.16), 0.004, 0.004, 3], [-8.14, 0, y(-8.14) - 0.01, 0.028, 0.028, 3], [-8.02, 0, y(-8.02) - 0.01, 0.028, 0.028, 3], [-7.99, 0, y(-7.99), 0.004, 0.004, 3]], 24));
    dark.push(pod([[-7.77, 0, y(-7.77), 0.004, 0.004, 3], [-7.72, 0, y(-7.72) - 0.012, 0.03, 0.03, 3], [-7.4, 0, y(-7.4) - 0.018, 0.034, 0.036, 3], [-7.3, 0, y(-7.3) - 0.006, 0.026, 0.02, 3], [-7.28, 0, y(-7.28), 0.004, 0.004, 3]], 26));
    ball.push(strip(new THREE.SphereGeometry(0.017, 16, 10).translate(0, y(-7.36) - 0.054, -7.36))); }
}

/** along the back behind the canopy */
function back({ body, dark, shade, grey, ball, white, pale }: Lists): void {
  // the missile warner that looks back over the tail, in a capsule of its own
  { const y = (z: number) => top(0, z); body.push(pod([[-5.57, 0, y(-5.57), 0.003, 0.003], [-5.555, 0, y(-5.555) + 0.004, 0.026, 0.022], [-5.52, 0, y(-5.52) + 0.008, 0.043, 0.04], [-5.45, 0, y(-5.45) + 0.012, 0.053, 0.052], [-5.38, 0, y(-5.38) + 0.014, 0.054, 0.055], [-5.335, 0, y(-5.335) + 0.012, 0.052, 0.05]], 30));
    dark.push(strip(new THREE.CircleGeometry(0.052, 28).scale(1, 0.97, 1).translate(0, y(-5.335) + 0.012, -5.3352)));
    ball.push(strip(new THREE.SphereGeometry(0.036, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).rotateX(Math.PI / 2).translate(0, y(-5.33) + 0.024, -5.334))); }
  // a white aerial and a black one, the thin yellowish mast further back
  white.push(blade([[-4.78, top(0, -4.78) - 0.02], [-4.63, top(0, -4.63) - 0.02], [-4.715, top(0, -4.7) + 0.135], [-4.775, top(0, -4.76) + 0.135]], 0, 0.026));
  dark.push(blade([[-4.4, top(0, -4.4) - 0.02], [-4.25, top(0, -4.25) - 0.02], [-4.29, top(0, -4.3) + 0.062], [-4.37, top(0, -4.37) + 0.062]], 0, 0.04));
  pale.push(cyl([0, top(0, -2.58) - 0.02, -2.585], [0, 1.45, -2.43], 0.011, 12, 0.007));
  // the beacon's foot, the half dome over an outlet (open behind), two lugs beside it
  grey.push(strip(new THREE.CylinderGeometry(0.042, 0.05, 0.03, 24).translate(0, top(0, -1.68) + 0.004, -1.68)));
  const y = top(0, 3.1) - 0.012;
  pale.push(strip(new THREE.SphereGeometry(1, 30, 16, Math.PI, Math.PI).rotateX(0).scale(0.098, 0.088, 0.19).translate(0, y, 3.115)));
  shade.push(strip(new THREE.CircleGeometry(1, 30).scale(0.092, 0.082, 1).translate(0, y, 3.09)));
  for (const s of [-1, 1]) grey.push(pod([[3.26, s * 0.9, top(0.9, 3.26), 0.004, 0.004], [3.285, s * 0.9, top(0.9, 3.28) + 0.01, 0.024, 0.02, 3], [3.35, s * 0.9, top(0.9, 3.35) + 0.012, 0.028, 0.026, 3], [3.362, s * 0.9, top(0.9, 3.36) + 0.006, 0.02, 0.014, 3]], 20));
  // the outlet on the hump's left side, with its slats
  dark.push(decal(rect(-0.272, 3.565, -0.128, 3.872), onTop, UP, 0.004, 6));
  for (let k = 0; k <= 4; k++) { const z = 3.575 + k * 0.0725; grey.push(decal(rect(-0.272, z, -0.128, z + 0.008), onTop, UP, 0.014, 4)); }
  for (const x of [-0.272, -0.136]) grey.push(decal(rect(x, 3.565, x + 0.008, 3.872), onTop, UP, 0.012, 4));
}

/** the gun in the right strake: a long low swelling, the barrel in a hollow at the middle of it, looking forward along a trough */
function gun({ body, dark, steel }: Lists): void {
  const x = 1.04, y = (z: number) => top(x, z);
  body.push(pod(eased([[-4.985, x, y(-4.985) + 0.006, 0.066, 0.062], [-4.9, x, y(-4.9) + 0.004, 0.058, 0.052], [-4.75, x, y(-4.75) - 0.002, 0.036, 0.03], [-4.58, x, y(-4.58) - 0.004, 0.003, 0.003]], 12), 30));
  dark.push(strip(new THREE.CircleGeometry(1, 28).scale(0.064, 0.06, 1).rotateY(Math.PI).translate(x, y(-4.985) + 0.006, -4.9845)));
  steel.push(cyl([x, y(-4.985) + 0.022, -4.96], [x, y(-4.985) + 0.012, -5.17], 0.0235, 20), cyl([x, y(-4.985) + 0.014, -5.13], [x, y(-4.985) + 0.012, -5.176], 0.028, 20));
  dark.push(strip(new THREE.CircleGeometry(0.0155, 18).rotateY(Math.PI).translate(x, y(-4.985) + 0.012, -5.1768)));
}

/** a flare dispenser's plate: fourteen round caps in three rows, on the skin at(x, z) */
function flares(x0: number, x1: number, z0: number, z1: number, at: (x: number, z: number) => THREE.Vector3, up: THREE.Vector3, L: Lists): void {
  L.pale.push(decal(rect(x0, z0, x1, z1), at, up, 0.007, 6));
  L.shade.push(decal(rect(x0 - 0.006, z0 - 0.006, x1 + 0.006, z1 + 0.006), at, up, 0.003, 6));
  const w = (x1 - x0) / 3, r = Math.min(0.0275, w * 0.45);
  for (let i = 0; i < 3; i++) for (let k = 0; k < (i === 1 ? 4 : 5); k++) {
    const x = x0 + w * (i + 0.5), z = mix(z0, z1, (k + (i === 1 ? 1 : 0.5)) / 5);
    L.shade.push(decal(oval(x, z, r + 0.0035, r + 0.0035, 16), at, up, 0.009, 1));
    L.caps.push(decal(oval(x, z, r, r, 16), at, up, 0.012, 1));
  }
}

/** the shelves between the engines */
function shelves(L: Lists): void {
  for (const s of [-1, 1]) {
    // a scoop with a round front, open behind
    const y = (z: number) => top(0.44, z), row = (z: number, w: number, h: number) => [z, s * 0.44, y(z) + h * 0.35, w, h, 3.2] as const;
    L.body.push(pod([row(3.462, 0.003, 0.003), row(3.47, 0.034, 0.045), row(3.49, 0.05, 0.068), row(3.53, 0.056, 0.08), row(3.62, 0.057, 0.08), row(3.72, 0.056, 0.062), row(3.8, 0.054, 0.038)], 32));
    L.dark.push(strip(new THREE.PlaneGeometry(0.1, 0.045).translate(s * 0.44, y(3.8) + 0.022, 3.7995)));
    const [a, b] = s > 0 ? [0.348, 0.528] : [-0.528, -0.348];
    flares(a, b, 3.905, 4.29, onTop, UP, L);
    flares(a, b, 4.315, 4.7, onTop, UP, L);
    const [c, d] = s > 0 ? [0.085, 0.24] : [-0.24, -0.085];
    flares(c, d, 7.72, 8.06, onBelly, DOWN, L);
  }
}

/** on the fins */
function fins({ body, skinny, dark, grey, steel, glow, white, red }: Lists): void {
  const both = (l: Geo[], g: Geo) => l.push(...pair(strip(g)));
  // the scoop at the foot of the front edge: a tall round-cornered tube, dark inside
  const O = (z: number, w: number, h: number, dy = 0) => [z, FIN_X, 0.625 + dy, w, h, 3.4] as const;
  both(skinny, pod([O(2.476, 0.0385, 0.0885), O(2.468, 0.044, 0.094), O(2.476, 0.047, 0.097), O(2.6, 0.049, 0.099), O(2.76, 0.049, 0.097), O(2.8, 0.046, 0.09), O(2.9, 0.022, 0.05), O(2.96, 0.004, 0.02)], 32));
  both(dark, pod([O(2.7, 0.002, 0.002), O(2.69, 0.036, 0.086), O(2.476, 0.0385, 0.0885)], 28));
  // the lowest part of the front edge's pale sheath, on both faces
  both(skinny, push(creased(stretch(finPoint, [0.3, 0.38, 0.46, 0.548], () => 0, (y) => finDepth(y, fin.le(y) + 0.27), { n: 18, ends: [false, false] })), 0.0045));
  both(skinny, strip(sheet([fin.le(3.62) + 0.02, 5, 5.25, 5.5, 5.75, 5.94].map((z) => [-0.011, 0.011].map((d): P3 => [FIN_X + d, FIN_TOP(z) - 0.0035, z])))));
  both(grey, new THREE.SphereGeometry(0.026, 18, 12).translate(2.02, skinY(2.02, 2.72, true) + 0.004, 2.72));
  // the light strips on both faces
  for (const k of [0, 1] as const) {
    const at = (z: number, y: number) => V(finPoint(y, finDepth(y, z))[k][0], y, z), o = (d: number): P2[] => { const [a, b]: P2[] = [[5.062, 2.45], [5.196, 2.83]], n = 0.029 + d, u = [0.3326, 0.943]; return [[a[0] - n * u[1] - d * u[0], a[1] + n * u[0] - d * u[1]], [a[0] + n * u[1] - d * u[0], a[1] - n * u[0] - d * u[1]], [b[0] + n * u[1] + d * u[0], b[1] - n * u[0] + d * u[1]], [b[0] - n * u[1] + d * u[0], b[1] + n * u[0] + d * u[1]]]; };
    both(dark, decal(o(0.013), at, out(k ? 1 : -1), 0.003, 6));
    both(glow, decal(o(0), at, out(k ? 1 : -1), 0.009, 6));
  }
  // behind the cap: the radar warner's tube with a dark ball, a shorter one with a red tip, a thin one with small vanes, a wick
  const X = FIN_X;
  both(body, pod(eased([[5.44, X, 2.646, 0.012, 0.05, 2.6], [5.52, X, 2.646, 0.036, 0.062, 2.6], [5.7, X, 2.646, 0.049, 0.066, 2.4], [5.95, X, 2.646, 0.052, 0.064, 2.2], [6.0, X, 2.646, 0.046, 0.052, 2]], 12), 26));
  both(dark, new THREE.SphereGeometry(0.044, 22, 14).translate(X, 2.646, 5.998));
  both(grey, pod(eased([[5.66, X, 2.838, 0.012, 0.004], [5.78, X, 2.838, 0.026, 0.022], [5.96, X, 2.838, 0.03, 0.03], [5.99, X, 2.838, 0.027, 0.027]], 8), 22));
  both(red, pod(eased([[5.985, X, 2.838, 0.026, 0.026], [6.04, X, 2.838, 0.023, 0.023], [6.12, X, 2.838, 0.002, 0.002]], 6), 20));
  both(grey, pod(eased([[5.8, X, 2.952, 0.012, 0.003], [5.88, X, 2.952, 0.018, 0.016], [6.0, X, 2.952, 0.016, 0.016]], 6), 18));
  both(white, cyl([X, 2.952, 5.98], [X, 2.952, 6.17], 0.012, 14, 0.009));
  both(red, cyl([X, 2.952, 6.165], [X, 2.952, 6.24], 0.009, 14, 0.002));
  for (const a of [0, 1]) both(white, strip(new THREE.BoxGeometry(a ? 0.07 : 0.003, a ? 0.003 : 0.07, 0.05).translate(X, 2.952, 6.05)));
  both(steel, cyl([X, 2.572, 5.93], [X, 2.576, 6.04], 0.006, 10, 0.004));
}

/** on the tail sting */
function sting({ body, dark, shade, grey, steel }: Lists): void {
  dark.push(blade([[7.84, top(0, 7.84) - 0.02], [8.025, top(0, 8.02) - 0.02], [7.985, 0.425], [7.88, 0.425]], 0, 0.045));
  for (const s of [-1, 1]) {
    // a dark window on each side with a raised frame; the shelf under it that runs out to a corner
    shade.push(decal(grown([8.475, 0.095, 8.885, 0.172], 0.014), onSide(s), out(s), 0.004, 8));
    dark.push(decal(rect(8.475, 0.095, 8.885, 0.172), onSide(s), out(s), 0.011, 8));
    const e = (z: number) => skinX(0.03, z) - 0.03, plan: P2[] = [[e(8.42), 8.42], [0.342, 8.765], [0.35, 8.785], [0.346, 8.808], [e(8.985), 8.985]], sh = new THREE.Shape();
    plan.forEach(([x, z], i) => (i ? sh.lineTo(x, -z) : sh.moveTo(x, -z)));
    const g = strip(new THREE.ExtrudeGeometry(sh, { depth: 0.016, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }).rotateX(-Math.PI / 2).translate(0, 0.022, 0));
    body.push(s > 0 ? g : mirror(g));
    steel.push(cyl([s * 0.062, top(0.06, 8.86) + 0.004, 8.86], [s * 0.066, top(0.06, 8.86) + 0.012, 9.09], 0.0035, 8));
  }
  grey.push(decal(rect(-0.026, 8.58, 0.026, 8.8), onTop, UP, 0.006, 4));
  dark.push(blade([[8.8, top(0, 8.8) - 0.01], [8.97, top(0, 8.97) - 0.01], [8.95, top(0, 8.95) + 0.035], [8.87, top(0, 8.87) + 0.03]], 0, 0.02));
  steel.push(cyl([0, top(0, 8.95) + 0.028, 8.94], [0, top(0, 8.95) + 0.03, 9.1], 0.004, 8));
  // under it: an aerial bent aft, a small drain
  dark.push(blade([[7.775, -0.24], [7.84, -0.24], [7.822, -0.35], [7.965, -0.362], [7.965, -0.376], [7.785, -0.366]], 0, 0.022));
  dark.push(box(0, bot(0, 8.965) - 0.004, 8.965, 0.018, 0.02, 0.075, 0.003));
}

/** under the engines' boxes: a long swelling with the hook of the pylon in it */
function under({ body, dark, steel }: Lists): void {
  const x = (z: number) => mix(1.37, 1.56, (z - 0.9) / 1.75), y = (z: number) => bot(x(z), z), row = (z: number, w: number, h: number) => [z, x(z), y(z) + 0.004, w, h] as const;
  body.push(...pair(pod(eased([row(0.88, 0.003, 0.003), row(1.15, 0.055, 0.032), row(1.55, 0.085, 0.052), row(2.0, 0.07, 0.042), row(2.4, 0.035, 0.02), row(2.68, 0.003, 0.003)], 18), 32)));
  const at = (a: number, z: number) => V(a, y(z) - 0.0485, z);
  dark.push(...pair(decal(rect(x(1.55) - 0.045, 1.485, x(1.55) + 0.045, 1.615), at, DOWN, 0.004, 3)));
  steel.push(...pair(cyl([x(1.55) - 0.04, y(1.55) - 0.056, 1.55], [x(1.55) + 0.04, y(1.55) - 0.056, 1.55], 0.009, 10)));
}

/** near the wing's tips: a light strip on its top and underside, wicks on its rear edge (what the tips themselves wear: su35Tips.ts) */
function wingEnds({ dark, glow, steel }: Lists): void {
  const both = (l: Geo[], g: Geo) => l.push(...pair(strip(g)));
  for (const [k, z] of [[1, 3.42], [0, 3.58]] as const) {
    const on = (x: number, q: number) => V(x, foilAt(wing, x, depthOf(wing, x, q))[k], q), o = (d: number) => rect(6.775 - d, z - 0.11 - d, 6.825 + d, z + 0.11 + d), up = k ? UP : DOWN;
    both(dark, decal(o(0.012), on, up, 0.003, 5));
    both(glow, decal(o(0), on, up, 0.007, 5));
  }
  for (const x of [5.75, 6.45]) { const z = wing.te(x), y = 0.5 * (wing.lo(x)[wing.lo(x).length - 1] + wing.hi(x)[wing.hi(x).length - 1]); both(steel, cyl([x, y, z - 0.03], [x, y - 0.002, z + 0.13], 0.0055, 10, 0.003)); }
}

/** the plates round the engines' tail rings, each a shade of its own: a row browned by the heat, a blued one, the square ones at the nozzle's edge with bright rims */
function tailPlates(): Geo {
  const base = new THREE.Color(), o: Geo[] = [], pick = (seed: number) => { const q = Math.sin(seed * 127.1 + 11.7) * 43758.5453; return q - Math.floor(q); };
  // (the ring's points at even steps round it; what lies inside the body is left out by lying under its skin)
  const N = 34, around = (z: number): P2[] => { const r = ringRow(z), c = r.map((p, i) => (i ? Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) : 0)); for (let i = 1; i < c.length; i++) c[i] += c[i - 1]; const all = c[c.length - 1]; let k = 0; return range(N * 4 + 1, (j): P2 => { const s = (j / (N * 4)) * all; while (k < r.length - 2 && c[k + 1] < s) k++; const u = (s - c[k]) / Math.max(1e-9, c[k + 1] - c[k]); return [mix(r[k][0], r[k + 1][0], u), mix(r[k][1], r[k + 1][1], u)]; }); };
  const lift = ([x, y]: P2, z: number, h: number): P3 => { const l = Math.hypot(x - ENGINE.x, y - ENGINE.y); return [x + ((x - ENGINE.x) / l) * h, y + ((y - ENGINE.y) / l) * h, z]; };
  const band = (z0: number, z1: number, h: number, gap: number, tint: (i: number) => [number, number, number]) => {
    const zs = [z0 + gap, ...steps(z0 + gap, z1 - gap, 0.09).slice(1, -1), z1 - gap], rows = zs.map((z) => ({ z, p: around(z) }));
    for (let i = 0; i < N; i++) {
      const c = tint(i), edge = 0.09, cut = (p: P2[], j: number): P2 => { const u = i * 4 + mix(edge, 4 - edge, j / 4), k = Math.min(p.length - 2, Math.floor(u)), f = u - k; return [mix(p[k][0], p[k + 1][0], f), mix(p[k][1], p[k + 1][1], f)]; };
      const g = sheet([rows[0], ...rows, rows[rows.length - 1]].map(({ z, p }, r, a) => range(7, (j) => lift(cut(p, Math.max(0, Math.min(4, j - 1))), z, r === 0 || r === a.length - 1 || j === 0 || j === 6 ? 0.0005 : h))), true);
      o.push(colorize(creased(strip(g)), (_p, q) => void q.copy(base.setRGB(...c))));
    }
  };
  band(5.68, 5.98, 0.004, 0.004, (i) => { const k = 0.75 + pick(i) * 0.5; return [0.17 * k, 0.135 * k, 0.11 * k]; });
  band(5.98, 6.17, 0.007, 0.004, (i) => { const k = 0.75 + pick(i + 50) * 0.5, b = pick(i + 90); return [mix(0.13, 0.19, b) * k, mix(0.14, 0.165, b) * k, mix(0.19, 0.14, b) * k]; });
  band(6.17, 6.352, 0.01, 0.005, (i) => { const k = 0.8 + pick(i + 130) * 0.45; return [0.235 * k, 0.215 * k, 0.2 * k]; });
  return join(o.flatMap(pair));
}
