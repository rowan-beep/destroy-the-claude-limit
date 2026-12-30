// The Gripen E's small parts: the infra-red sensor's gold ball in its housing ahead of the windscreen (right of the middle), the long
// probe on the nose with the strakes at its foot, vanes and aerials round the nose, the foreplanes' fairings with a lamp in each and the
// sleeves they turn in, the gun's box and long fairing under the left intake, the position lights on the intakes' flanks, the light
// strips, the three warners' windows on the hump, the trays and fences behind it, the aerials on the back, the outlets and scoops round
// the engine, the flare dispensers, the air brakes' fairings, the lamps on the tail's shelves, and the missile rails on the tip pods.
// Where they are and how big: measured on "JAS39E Gripen (War Thunder)" by KojfDiscord (Sketchfab, CC BY), mostly to about 1 cm.
// GUESS: what each window and outlet is for; the rails' insides are simpler than the real ones.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, mirror, strip } from './kit';
import { partMaterials } from './parts';
import { decal } from './f35aDetails';
import { box, cyl, prism, sheet } from './f35aCockpit';
import { pod, eased } from './typhoonDetails';
import { creased, keys, finDepth, finPoint, sideX, skinX, skinY, wingAt, foot, FIN_TOP, HUMP_Z, POD } from './gripenShape';

type Geo = THREE.BufferGeometry;
type Row = readonly [number, number, number, number, number, number?];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const top = (x: number, z: number) => skinY(Math.abs(x), z, true), bot = (x: number, z: number) => skinY(Math.abs(x), z, false);
/** on the body's side [z, y] (on the fuselage's own between the intakes), on its back and its belly [x, z] */
const onSide = (s: number) => (z: number, y: number) => V(s * skinX(y, z), y, z), onNose = (s: number) => (z: number, y: number) => V(s * sideX(y, z), y, z);
const onTop = (x: number, z: number) => V(x, top(x, z), z), onBelly = (x: number, z: number) => V(x, bot(x, z), z);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0), out = (s: number, y = 0) => V(s, y, 0);
const pair = (g: Geo): Geo[] => [g, mirror(g.clone())];
const rect = (a0: number, b0: number, a1: number, b1: number): P2[] => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
const grown = (a0: number, b0: number, a1: number, b1: number, d: number) => rect(a0 - d, b0 - d, a1 + d, b1 + d);
const oval = (a: number, b: number, ra: number, rb = ra, n = 22): P2[] => range(n, (i): P2 => [a + Math.cos((i / n) * 2 * Math.PI) * ra, b + Math.sin((i / n) * 2 * Math.PI) * rb]);
/** a thin plate standing in the plane of the jet's length: outline [z, y] about x, w thick */
const blade = (o: P2[], x: number, w: number) => prism(o, x - w / 2, x + w / 2, Math.min(0.003, w * 0.3));
/** a thin plate lying flat: outline [x, z] at height y */
const plate = (o: P2[], y: number, h: number): Geo => {
  const sh = new THREE.Shape(o.map(([x, z]) => new THREE.Vector2(x, -z))), b = Math.min(0.003, h * 0.3);
  return strip(new THREE.ExtrudeGeometry(sh, { depth: h - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2 }).rotateX(-Math.PI / 2).translate(0, y - h / 2 + b, 0));
};
/** a half ball of radius r at p looking along n */
const dome = (p: THREE.Vector3, n: THREE.Vector3, r: number, flat = 1): Geo => strip(new THREE.SphereGeometry(r, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, flat, 1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, n)).translate(p.x, p.y, p.z));

const NAMES = ['body', 'dark', 'shade', 'grey', 'steel', 'glow', 'gold', 'white', 'pale', 'flare'] as const;
type Lists = Record<(typeof NAMES)[number], Geo[]>;

export function buildDetailsGripen(v: AirframeVisual, skin: (g: Geo) => THREE.Mesh): void {
  const L = Object.fromEntries(NAMES.map((k) => [k, []])) as unknown as Lists;
  nose(L);
  flanks(L);
  gun(L);
  back(L);
  tail(L);
  under(L);
  tips(L);

  skin(creased(join(L.body.map((g) => strip(g)))));
  const add = (k: keyof Lists, p: THREE.MeshStandardMaterialParameters, shadow = false) => { if (L[k].length) v.addMesh(join(L[k].map((g) => strip(g))), new THREE.MeshStandardMaterial(p), v.body, shadow).userData.detail = true; }, two = THREE.DoubleSide;
  add('dark', { color: 0x141618, roughness: 0.75, side: two }, true);
  add('shade', { color: 0x3b4146, roughness: 0.8, side: two });
  add('grey', { color: 0x7c8388, roughness: 0.55, metalness: 0.1, side: two }, true);
  add('steel', { color: 0x8a8c8c, roughness: 0.38, metalness: 0.6, side: two }, true);
  // (the light strips: cream by day, and they shine a little by themselves for the dark)
  add('glow', { color: 0xd8d6c2, emissive: 0x1a1d10, roughness: 0.55, side: two });
  // (the sensor's glass, gold with what stands behind it)
  add('gold', { color: 0xa8702a, roughness: 0.08, metalness: 0.75, envMapIntensity: 1.4 });
  add('white', { color: 0xd2d4d2, roughness: 0.5, side: two });
  add('pale', { color: 0xa3a9ac, roughness: 0.5, metalness: 0.1, side: two });
  add('flare', { color: 0x7e8068, roughness: 0.6, side: two });
  {
    // (the lamps' glass, lit like the landing lights)
    const m = v.addMesh(join([-1, 1].flatMap((s) => [dome(V(s * 1.0185, 0.2235, -2.29), V(s, -0.04, -0.3).normalize(), 0.0195, 0.62), dome(V(s * 0.841, -0.03, 5.778), V(s * 0.76, 0.03, 0.65).normalize(), 0.026, 0.6)])), partMaterials().lens, v.body, false);
    m.userData.detail = true;
  }

  // --- the lights: red and green on the intakes' flanks, a white one at the end of either shelf, flashing beacons on the fin's pod and the belly
  for (const s of [-1, 1] as const) v.addNavLight(V(s * 0.992, -0.194, -1.462), s < 0 ? 'red' : 'green', 0.027);
  v.addNavLight(V(0, 2.362, 5.635), 'strobe', 0.026);
  v.addNavLight(V(0, bot(0, 4.605) - 0.012, 4.605), 'strobe', 0.024);
}

/** the sensor, the probe with its strakes, the vanes and blades round the nose */
function nose({ body, dark, grey, steel, gold, white, glow }: Lists): void {
  // the ball, the white ring it sits in, the housing that runs aft into the glass
  gold.push(strip(new THREE.SphereGeometry(0.0665, 34, 24).translate(0.1, 0.389, -4.648)));
  white.push(pod([[-4.647, 0.1, 0.389, 0.0672, 0.0672], [-4.65, 0.1, 0.389, 0.0705, 0.0705], [-4.64, 0.1, 0.389, 0.0735, 0.0735], [-4.612, 0.1, 0.389, 0.0745, 0.0745]], 40));
  body.push(pod([[-4.6125, 0.1, 0.389, 0.0738, 0.0738], ...eased([[-4.612, 0.1, 0.389, 0.076, 0.076], [-4.53, 0.102, 0.391, 0.0785, 0.0785], [-4.44, 0.105, 0.396, 0.081, 0.08], [-4.35, 0.107, 0.404, 0.081, 0.08], [-4.28, 0.109, 0.415, 0.076, 0.072], [-4.22, 0.11, 0.432, 0.06, 0.054], [-4.18, 0.111, 0.45, 0.034, 0.034], [-4.165, 0.112, 0.46, 0.006, 0.006]], 22)], 40));
  // the probe: a stepped tube; a flat strake on either side of its foot
  steel.push(cyl([0, -0.262, -6.58], [0, -0.272, -6.75], 0.02, 20, 0.0135), cyl([0, -0.272, -6.75], [0, -0.29, -6.99], 0.0115, 18), cyl([0, -0.29, -6.99], [0, -0.315, -7.34], 0.0085, 16, 0.0065), cyl([0, -0.315, -7.34], [0, -0.3165, -7.36], 0.0065, 14, 0.003));
  grey.push(plate([[0, -6.625], [0.03, -6.6], [0.112, -6.4], [0.112, -6.365], [0, -6.365], [-0.112, -6.365], [-0.112, -6.4], [-0.03, -6.6]], -0.2515, 0.007));
  // the swept vanes on its sides, each on a round foot; the pin, the blade and the drain under it
  for (const s of [-1, 1]) {
    const x = sideX(-0.056, -4.09), p = V(s * (x + 0.002), -0.056, -4.1);
    steel.push(dome(p, out(s), 0.018, 0.9), plate((([[x - 0.01, -4.112], [x + 0.012, -4.106], [x + 0.085, -4.012], [x + 0.085, -3.985], [x - 0.01, -4.066]]) as P2[]).map(([a, b]): P2 => [s * a, b]), -0.056, 0.007));
  }
  grey.push(blade([[-4.352, -0.49], [-4.305, -0.49], [-4.262, -0.612], [-4.288, -0.616]], 0, 0.016), blade([[-3.83, -0.49], [-3.66, -0.49], [-3.6, -0.682], [-3.615, -0.697], [-3.662, -0.697]], 0.1685, 0.02));
  dark.push(decal(oval(0, -3.56, 0.016), onBelly, DOWN, 0.003, 3), decal(oval(0, -4.32, 0.018), onBelly, DOWN, 0.003, 3));
  // the aerial's oval cover, left of the middle
  body.push(pod(eased([[-4.06, -0.187, -0.492, 0.002, 0.002], [-4.0, -0.187, -0.496, 0.035, 0.036], [-3.9, -0.187, -0.498, 0.057, 0.062], [-3.8, -0.187, -0.498, 0.064, 0.071], [-3.7, -0.187, -0.497, 0.055, 0.058], [-3.63, -0.187, -0.495, 0.032, 0.03], [-3.605, -0.187, -0.492, 0.002, 0.002]], 20), 32));
  // the light strips beside the cockpit
  for (const s of [-1, 1]) { dark.push(decal(grown(-3.91, -0.119, -3.692, -0.048, 0.008), onNose(s), out(s), 0.0025, 6)); glow.push(decal(rect(-3.9, -0.112, -3.702, -0.055), onNose(s), out(s), 0.006, 6)); }
}

/** the intakes' flanks: the foreplanes' fairings and sleeves, the position lights, the round probes, the strips, the fences by the wing's root */
function flanks({ body, dark, shade, steel, glow, grey, pale }: Lists): void {
  // (the fairing: how far out it stands and its lower and upper edge, by z)
  const T: P3[] = [[-2.432, 0.9, 0.22], [-2.428, 0.913, 0.22], [-2.415, 0.927, 0.22], [-2.39, 0.95, 0.222], [-2.35, 0.978, 0.225], [-2.31, 1.004, 0.227], [-2.275, 1.022, 0.229], [-2.235, 1.026, 0.231], [-2.21, 1.024, 0.233], [-2.14, 1.01, 0.24], [-2.0, 0.986, 0.254], [-1.86, 0.971, 0.266], [-1.72, 0.965, 0.277], [-1.58, 0.962, 0.282]];
  const half = [0.004, 0.013, 0.027, 0.044, 0.062, 0.0715, 0.077, 0.08, 0.0805, 0.079, 0.07, 0.061, 0.052, 0.04], rows = T.map(([z, x, y], i): Row => [z, x - 0.09, y, 0.09 * Math.min(1, half[i] / 0.04), half[i], 2.1]);
  // (its inner side ends just inside the intake's wall: it may not stand in the duct)
  const bulge = pod(rows, 36), at = bulge.attributes.position;
  for (let i = 0; i < at.count; i++) at.setX(i, Math.max(at.getX(i), skinX(at.getY(i), at.getZ(i)) - 0.008));
  body.push(...pair(bulge));
  // the sleeve the foreplane turns in
  body.push(...pair(sheet([[0.9, 0.092], [0.985, 0.092], [1.0, 0.087], [1.0, 0.072], [0.96, 0.07]].map(([x, r]) => range(37, (i): P3 => { const t = (i / 36) * 2 * Math.PI; return [x, 0.292 + Math.sin(t) * r, -1.235 - Math.cos(t) * r]; })))));
  steel.push(...pair(cyl([0.93, 0.29, -1.235], [1.06, 0.29, -1.235], 0.062, 28)));
  for (const s of [-1, 1]) {
    dark.push(dome(V(s * 1.0115, 0.2235, -2.288), V(s, -0.04, -0.3).normalize(), 0.026, 0.3));
    // the position light's capsule: its clear front half is a pale lens (the light itself is a lamp behind it)
    const cx = 0.958, cy = -0.1955, cap = eased([[-1.52, cx, cy, 0.004, 0.003], [-1.49, cx, cy, 0.036, 0.018], [-1.44, cx, cy, 0.05, 0.026], [-1.39, cx, cy, 0.056, 0.0295], [-1.33, cx, cy, 0.056, 0.0295], [-1.26, cx, cy, 0.036, 0.02], [-1.2, cx, cy, 0.004, 0.003]], 22), lens = cap.filter((r) => r[0] < -1.405), rest = cap.filter((r) => r[0] >= -1.405);
    const side = (g: Geo) => (s > 0 ? g : mirror(g));
    pale.push(side(pod([...lens, [-1.405, cx, cy, 0.0545, 0.029]], 24)));
    body.push(side(pod([[-1.405, cx, cy, 0.0545, 0.029], ...rest], 24)));
    // the round probe with a flat blade across it
    { const x = skinX(-0.1, -0.985); grey.push(dome(V(s * (x - 0.004), -0.1, -0.985), out(s), 0.03, 0.8), cyl([s * (x + 0.02), -0.1, -0.985], [s * (x + 0.085), -0.1, -0.985], 0.012, 12)); dark.push(decal(oval(-0.985, -0.1, 0.036), onSide(s), out(s), 0.002, 1)); }
    // the strips: one behind the probe, one under the wing's root
    for (const [a, b, c, d] of [[-0.835, 0.022, -0.63, 0.09], [-0.49, -0.203, -0.29, -0.143]]) { dark.push(decal(grown(a, b, c, d, 0.009), onSide(s), out(s), 0.0025, 6)); glow.push(decal(rect(a, b, c, d), onSide(s), out(s), 0.006, 6)); }
    // the fence along the root's shoulder, rising aft to a square end
    const f = (z: number) => mix(0.375, 0.366, (z + 0.36) / 0.44);
    body.push(prism([[-0.37, f(-0.37) - 0.03], [0.085, f(0.085) - 0.05], [0.085, 0.437], [0.06, 0.4425], [-0.1, 0.42], [-0.37, f(-0.37) + 0.012]].map(([z, y]): P2 => [z, y]), -0.006, 0.006, 0.002).applyMatrix4(new THREE.Matrix4().makeRotationZ(s * -0.55).setPosition(s * 0.93, 0, 0)).translate(s * -0.21, 0.055, 0));
  }
  // a round lamp on the right shoulder
  { const p = onTop(0.632, -1.42); shade.push(strip(new THREE.CylinderGeometry(0.036, 0.04, 0.008, 28).translate(p.x, p.y + 0.001, p.z))); pale.push(dome(V(p.x, p.y + 0.004, p.z), UP, 0.027, 0.7)); }
}

/** the gun under the left side: a pale muzzle's hood, the dark open box behind it, then a long swelling fairing with a grille, open at its end */
function gun({ body, dark, shade, steel }: Lists): void {
  const cx = -0.378;
  // (the hood over the barrel's end)
  body.push(pod([[-2.862, cx, -0.44, 0.044, 0.024, 2.6], [-2.855, cx, -0.442, 0.048, 0.03, 2.6], [-2.78, cx, -0.447, 0.05, 0.042, 2.8], [-2.7, cx, -0.45, 0.05, 0.05, 3]], 28));
  dark.push(pod([[-2.862, cx, -0.44, 0.04, 0.02, 2.4], [-2.76, cx, -0.442, 0.03, 0.018, 2.4], [-2.758, cx, -0.442, 0.001, 0.001]], 24));
  steel.push(cyl([cx, -0.44, -2.866], [cx, -0.44, -2.72], 0.0165, 18)); // (the barrel: SPECS.GRIPEN.gun.port)
  shade.push(prism([[-2.7, -0.40], [-2.105, -0.40], [-2.105, -0.504], [-2.115, -0.512], [-2.59, -0.512], [-2.7, -0.478]], cx - 0.0505, cx + 0.0505, 0.004));
  // the fairing: z, its middle, half width, bottom
  const K = [[-2.108, -0.378, 0.05, -0.508], [-1.8, -0.379, 0.05, -0.514], [-1.5, -0.38, 0.053, -0.535], [-1.3, -0.379, 0.064, -0.562], [-1.1, -0.377, 0.086, -0.601], [-0.9, -0.376, 0.116, -0.64], [-0.7, -0.377, 0.143, -0.666], [-0.5, -0.38, 0.16, -0.679], [-0.3, -0.38, 0.164, -0.682], [-0.1, -0.379, 0.161, -0.677], [0.1, -0.377, 0.146, -0.664], [0.28, -0.376, 0.115, -0.641], [0.46, -0.375, 0.062, -0.608]];
  const at = (z: number, c: number) => { let i = 0; while (i + 2 < K.length && z > K[i + 1][0]) i++; const t = (z - K[i][0]) / (K[i + 1][0] - K[i][0]), a = K[Math.max(0, i - 1)][c], b = K[i][c], d = K[i + 1][c], e = K[Math.min(K.length - 1, i + 2)][c]; return b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a))); };
  const n = 30, zs = range(38, (i) => mix(-2.108, 0.46, i / 37));
  // (each row: from the skin on one side down round the bottom and up again; near the end it is nearly round)
  const row = (z: number): P3[] => { const x = at(z, 1), w = at(z, 2), y = at(z, 3), k = z < 0.1 ? 0.62 : mix(0.62, 0.95, (z - 0.1) / 0.36); return range(n + 1, (i): P3 => { const t = (i / n) * Math.PI, c = Math.cos(t), s = Math.sin(t), px = x + Math.sign(c) * Math.abs(c) ** k * w, roof = Math.max(bot(px, z), bot(x, z)) + 0.03; return [px, mix(roof, y, Math.abs(s) ** k), z]; }); };
  const R = zs.map(row), end = R[R.length - 1];
  body.push(sheet(R));
  const mid: P3 = [at(0.46, 1), (end[0][1] + at(0.46, 3)) / 2, 0.46], into = (k: number, z: number) => end.map(([x, y]): P3 => [mix(mid[0], x, k), mix(mid[1], y, k), z]);
  body.push(sheet([end, into(0.86, 0.462)]), sheet([R[0].map(([x]): P3 => [x, -0.45, -2.108]), R[0]]));
  dark.push(sheet([into(0.86, 0.462), into(0.8, 0.3), into(0, 0.29)].map((r) => [...r, r[0]])));
  // the grille in its flank: a dark hollow with a net of bars
  const low = (x: number, z: number) => { const c = at(z, 1), w = at(z, 2), y = at(z, 3), u = Math.min(1, Math.abs((x - c) / w)), s = (1 - u ** (2 / 0.62)) ** 0.5; return V(x, mix(bot(x, z) + 0.03, y, Math.max(0, s) ** 0.62), z); };
  shade.push(decal(rect(-0.459, -0.552, -0.351, -0.253), low, DOWN, 0.0015, 6));
  dark.push(decal(rect(-0.452, -0.545, -0.358, -0.26), low, DOWN, 0.0035, 6));
  for (let i = 1; i < 14; i++) { const z = mix(-0.545, -0.26, i / 14); shade.push(decal(rect(-0.452, z - 0.0025, -0.358, z + 0.0025), low, DOWN, 0.006, 4)); }
  for (let i = 1; i < 5; i++) { const x = mix(-0.452, -0.358, i / 5); shade.push(decal(rect(x - 0.0025, -0.545, x + 0.0025, -0.26), low, DOWN, 0.0065, 4)); }
}

/** the hump and what stands behind it */
function back({ body, dark, shade, white, steel, grey, glow }: Lists): void {
  // three pale windows with bolts round them
  for (const z of [-1.4, -1.15, -0.895]) {
    const y = top(0, z), t = Math.atan2(top(0, z + 0.04) - top(0, z - 0.04), 0.08), m = new THREE.Matrix4().makeRotationX(-t).setPosition(0, y, z);
    white.push(strip(new THREE.CylinderGeometry(0.039, 0.0435, 0.009, 34).translate(0, 0.003, 0)).applyMatrix4(m));
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * Math.PI + 0.39; shade.push(strip(new THREE.CylinderGeometry(0.0022, 0.0022, 0.001, 8).translate(Math.cos(a) * 0.031, 0.0079, Math.sin(a) * 0.031)).applyMatrix4(m)); }
  }
  // the trays that lead the cooling air out of the hump: a floor on the shoulder that narrows to a point, and a wall along the spine, its top edge coming down to the same point
  {
    const Z = [-0.53, HUMP_Z, -0.4, -0.3, -0.2, -0.13, -0.06, 0, 0.05, 0.1, 0.15, 0.194], wall = keys([[-0.55, 0.046], [-0.4, 0.064], [-0.3, 0.075], [-0.2, 0.083], [-0.1, 0.09], [0, 0.095], [0.1, 0.0985], [0.194, 0.1]]), up = keys([[-0.55, 0.862], [-0.4, 0.866], [-0.3, 0.872], [-0.2, 0.866], [-0.1, 0.855], [0, 0.833], [0.1, 0.8], [0.194, 0.7795]]);
    const foot = keys([[-0.55, 0.756], [-0.4, 0.758], [-0.2, 0.767], [0, 0.772], [0.194, 0.777]]), lip = keys([[-0.55, 0.723], [-0.4, 0.728], [-0.2, 0.739], [-0.06, 0.7445], [0.194, 0.7765]]), wide = (z: number) => (z < HUMP_Z + 0.001 ? 0.19 : z < -0.06 ? 0.214 : mix(0.214, 0.1022, (z + 0.06) / 0.254));
    const row = (z: number): P3[] => {
      const x = wall(z), w = Math.max(x + 0.002, wide(z)), f = foot(z), l = lip(z), r = Math.min(0.012, (w - x) * 0.4), on = (q: number) => mix(f, l, (q - x) / Math.max(0.001, w - x));
      return ([[x - 0.004, up(z) - 0.004], [x - 0.003, up(z)], [x, up(z)], [x + 0.0015, up(z) - 0.004], [x + 0.002, on(x) + Math.min(r * 1.4, (up(z) - f) * 0.5)], [x + 0.0045, on(x) + r * 0.45], [x + r, on(x + r) + r * 0.06], [w - 0.003, on(w)], [w, on(w) - 0.002], [w, on(w) - 0.006], [w - 0.002, on(w) - 0.008], [x, Math.min(on(x) - 0.008, on(w) + 0.004)]] as P2[]).map(([a, b]): P3 => [a, b, z]);
    };
    body.push(...pair(sheet(Z.map(row))));
    dark.push(...pair(sheet(Z.filter((z) => z > HUMP_Z - 0.01 && z < 0.12).map((z) => [[wall(z) - 0.0035, up(z) - 0.012, z], [wall(z) - 0.0035, foot(z) - 0.03, z]] as P3[]))));
  }
  // the big blade aerial on its oval foot and the small one behind it
  body.push(pod([[0.185, 0, top(0, 0.3) - 0.012, 0.002, 0.002], [0.21, 0, top(0, 0.3) - 0.012, 0.016, 0.016], [0.33, 0, top(0, 0.3) - 0.012, 0.027, 0.02], [0.45, 0, top(0, 0.3) - 0.012, 0.016, 0.016], [0.505, 0, top(0, 0.3) - 0.014, 0.002, 0.002]], 20));
  const wing = (o: readonly [number, number, number][], t: number) => sheet(o.flatMap(([y, a, b], i) => { const k = t * mix(1, 0.55, i / (o.length - 1)), n = 18; return [range(n + 1, (j): P3 => { const u = (j / n) * 2 * Math.PI, c = (1 - Math.cos(u)) / 2, f = 1.48 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4) * 5 * k; return [u < Math.PI ? f : -f, y, mix(a, b, c)]; })]; }));
  const cap = (y: number, a: number, b: number, t: number) => box(0, y - 0.001, (a + b) / 2, t, 0.003, b - a - 0.012, 0.001);
  { const y = top(0, 0.35); body.push(wing([[y - 0.01, 0.215, 0.452], [y + 0.02, 0.232, 0.455], [1.12, 0.41, 0.55], [1.224, 0.468, 0.576]], 0.026)); body.push(cap(1.224, 0.468, 0.576, 0.013)); }
  { const y = top(0, 1.07); body.push(wing([[y - 0.01, 1.035, 1.096], [0.924, 1.065, 1.108]], 0.012), cap(0.924, 1.065, 1.108, 0.007)); }
  // the small probe on the scoop at the fin's foot
  { const y = top(0, 3.555); grey.push(pod([[3.515, 0, y, 0.001, 0.001], [3.53, 0, y, 0.011, 0.009], [3.56, 0, y, 0.012, 0.01], [3.595, 0, y, 0.001, 0.001]], 14), cyl([0, y - 0.01, 3.562], [0, 1.069, 3.572], 0.005, 10)); }
  // the fin: the probe ahead of its leading edge, the two vanes across it, the light strips on the fairing at its foot, the dark inlets behind them
  steel.push(cyl([0, 1.561, 4.56], [0, 1.561, 4.36], 0.0125, 16, 0.0095), cyl([0, 1.561, 4.36], [0, 1.561, 3.955], 0.006, 12, 0.0045));
  body.push(pod(eased([[4.548, 0, 1.561, 0.0135, 0.0165], [4.62, 0, 1.566, 0.017, 0.024], [4.72, 0, 1.566, 0.019, 0.022], [4.84, 0, 1.563, 0.01, 0.005]], 10), 20));
  for (const s of [-1, 1]) {
    const y = 1.8, fx = (z: number) => finPoint(y, Math.max(0.001, finDepth(y, z)))[1][0];
    body.push(plate((([[0, 5.0], [0.05, 5.02], [0.172, 5.062], [0.181, 5.075], [0.181, 5.29], [0.17, 5.312], [0.12, 5.3], [0, 5.29]]) as P2[]).map(([x, z]): P2 => [s * x, z]), y, 0.01), pod([[5.0, s * 0.012, y, 0.004, 0.003], [5.06, s * fx(5.06), y, 0.016, 0.014], [5.16, s * fx(5.16), y, 0.018, 0.019], [5.25, s * fx(5.25), y, 0.012, 0.011], [5.3, s * fx(5.3), y, 0.002, 0.002]], 16));
    for (const [a, b, c, d] of [[4.075, 0.795, 4.26, 0.864], [4.44, 0.876, 4.622, 0.934]]) { dark.push(decal(grown(a, b, c, d, 0.011), onSide(s), out(s, 0.15), 0.0025, 6)); glow.push(decal(rect(a, b, c, d), onSide(s), out(s, 0.15), 0.006, 6)); }
  }
  // (left: a slanting mouth cut into the fairing; right: a round outlet)
  const mouth = (d: number, dz = 0, dy = 0): P2[] => { const c: P2 = [4.785, 0.832]; return ([[4.632, 0.75], [4.624, 0.763], [4.624, 0.778], [4.632, 0.793], [4.715, 0.895], [4.732, 0.91], [4.752, 0.92], [4.778, 0.925], [4.925, 0.925], [4.945, 0.921], [4.956, 0.91], [4.952, 0.894], [4.825, 0.793], [4.785, 0.758], [4.765, 0.744], [4.745, 0.736], [4.655, 0.736], [4.642, 0.741]] as P2[]).map(([z, y]): P2 => [mix(z, c[0], d) + dz, mix(y, c[1], d) + dy]); };
  grey.push(decal(mouth(0), onSide(-1), out(-1, 0.1), 0.0025, 3));
  shade.push(decal(mouth(0.05, -0.004, 0.003), onSide(-1), out(-1, 0.1), 0.008, 3));
  dark.push(decal(mouth(0.13, -0.011, 0.006), onSide(-1), out(-1, 0.1), 0.0145, 3));
  shade.push(decal(oval(4.725, 0.758, 0.046), onSide(1), out(1, 0.1), 0.0025, 2));
  dark.push(decal(oval(4.725, 0.758, 0.039), onSide(1), out(1, 0.1), 0.0045, 2));
  // the beacon's foot on the fin's pod, the pin at the fin's top
  white.push(pod([[5.545, 0, 2.343, 0.002, 0.002], [5.57, 0, 2.346, 0.026, 0.012], [5.635, 0, 2.347, 0.04, 0.02], [5.7, 0, 2.346, 0.026, 0.012], [5.735, 0, 2.343, 0.002, 0.002]], 24));
  steel.push(cyl([0, FIN_TOP - 0.01, 6.71], [0, FIN_TOP - 0.006, 6.86], 0.0045, 10, 0.003));
}

/** round the engine: vents and outlets on the back's slopes, flare dispensers, the air brakes' fairings, the lamps at the shelves' ends */
function tail({ body, dark, shade, steel, pale, flare, grey, white }: Lists): void {
  /** a hooded outlet: half a cone standing out of the skin, open aft, dark inside */
  const hood = (s: number, z0: number, z1: number, y: number, r: number) => {
    const x1 = skinX(y, z1), x0 = skinX(y, z0), len = z1 - z0, K = range(9, (i) => i / 8), prof = (k: number) => r * Math.sqrt(1 - (1 - k) ** 2.2);
    const row = (k: number, f = 1): Row => [mix(z0, z1, k), s * (mix(x0, x1, k) - r * 0.1), y, Math.max(0.0005, prof(k) * 1.12 * f), Math.max(0.0005, prof(k) * f)];
    pale.push(pod(K.map((k) => row(k)), 26), pod([row(1), [z1 + 0.001, row(1)[1], y, row(1)[3] * 0.9, r * 0.9], [z1 - len * 0.1, row(1)[1], y, row(1)[3] * 0.86, r * 0.86]], 26));
    dark.push(pod([[z1 - len * 0.1, row(1)[1], y, row(1)[3] * 0.86, r * 0.86], [z1 - len * 0.5, row(1)[1], y, r * 0.5, r * 0.5], [z1 - len * 0.52, row(1)[1], y, 0.0005, 0.0005]], 26));
  };
  hood(-1, 4.128, 4.23, 0.352, 0.026); hood(-1, 4.13, 4.22, 0.21, 0.016); hood(-1, 4.68, 4.83, 0.561, 0.03);
  // the outlet with a ring in it and its ramp (left), a plain dark one (right)
  shade.push(decal([[3.182, 0.222], [3.182, 0.244], [3.2, 0.259], [3.33, 0.259], [3.33, 0.21], [3.2, 0.21]], onSide(-1), out(-1, 0.6), 0.003, 5));
  pale.push(decal([[3.29, 0.259], [3.335, 0.263], [3.378, 0.237], [3.378, 0.23], [3.335, 0.205], [3.285, 0.205]], onSide(-1), out(-1, 0.6), 0.0065, 4));
  { const p = onSide(-1)(3.315, 0.236), n = V(-0.6, 0.8, 0).normalize(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n), seat = (g: Geo, d: number) => strip(g.applyQuaternion(q).translate(p.x + n.x * d, p.y + n.y * d, p.z)); steel.push(seat(new THREE.TorusGeometry(0.02, 0.006, 8, 26), 0.009)); dark.push(seat(new THREE.CircleGeometry(0.019, 24), 0.0092)); }
  dark.push(decal(oval(3.405, 0.223, 0.022, 0.012), onSide(1), out(1, 0.6), 0.004, 2));
  // the flare dispensers: three on the right shelf's slope, one below; five by four cells in a pale frame each
  for (const [z, y0, y1] of [[4.662, 0.108, 0.185], [4.947, 0.094, 0.167], [5.233, 0.078, 0.146]]) {
    const at = onSide(1), n = V(0.55, 0.83, 0).normalize(), z0 = z - 0.079, z1 = z + 0.079;
    shade.push(decal(rect(z0 - 0.009, y0 - 0.0045, z1 + 0.009, y1 + 0.0045), at, n, 0.0025, 5));
    pale.push(decal(rect(z0 - 0.003, y0 - 0.0015, z1 + 0.003, y1 + 0.0015), at, n, 0.0045, 5));
    for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) { const a = mix(z0, z1, i / 5) + 0.0022, b = mix(z0, z1, (i + 1) / 5) - 0.0022, c = mix(y0, y1, k / 4) + 0.0012, d = mix(y0, y1, (k + 1) / 4) - 0.0012; flare.push(decal(rect(a, c, b, d), at, n, 0.0085, 1)); }
  }
  shade.push(decal(rect(0.605, 4.275, 0.805, 4.435), onBelly, DOWN, 0.003, 5));
  for (let i = 0; i < 5; i++) for (let k = 0; k < 4; k++) flare.push(decal(rect(mix(0.61, 0.8, i / 5) + 0.003, mix(4.28, 4.43, k / 4) + 0.003, mix(0.61, 0.8, (i + 1) / 5) - 0.003, mix(4.28, 4.43, (k + 1) / 4) - 0.003), onBelly, DOWN, 0.0065, 1));
  // the air brakes' hinge fairings: a sharp nose, a gap with a ball in it, a long tail
  for (const s of [-1, 1]) {
    const cx = (z: number) => s * (skinX(0.29, z) - 0.004), row = (z: number, w: number, h: number): Row => [z, cx(z), 0.296 - (z - 5.57) * 0.012, w, h];
    body.push(pod(eased([row(5.57, 0.001, 0.001), row(5.66, 0.018, 0.012), row(5.78, 0.034, 0.024), row(5.875, 0.044, 0.034)], 9), 24), pod([row(5.905, 0.03, 0.03), row(5.915, 0.046, 0.039), ...eased([row(5.94, 0.048, 0.041), row(6.1, 0.048, 0.041), row(6.35, 0.042, 0.036), row(6.55, 0.026, 0.02), row(6.725, 0.001, 0.001)], 14)], 24));
    dark.push(pod([row(5.86, 0.036, 0.028), row(5.92, 0.036, 0.028)], 20));
    steel.push(strip(new THREE.SphereGeometry(0.009, 12, 8).translate(cx(5.905) + s * 0.028, 0.262, 5.905)));
    // the lamp in the step where the shelf begins; the pale lamp at its end in its dark round hollow
    dark.push(dome(V(s * 0.83, -0.03, 5.768), V(s * 0.76, 0.03, 0.65).normalize(), 0.046, 0.32));
    const x = 0.541;
    shade.push(decal(oval(6.862, 0.034, 0.062, 0.046, 30), onSide(s), out(s), 0.003, 1));
    grey.push(pod([[6.77, s * x, 0.032, 0.036, 0.03, 2.6], [6.865, s * x, 0.032, 0.038, 0.03, 2.5], [6.872, s * x, 0.032, 0.035, 0.027, 2.4], [6.868, s * x, 0.032, 0.031, 0.024, 2.3]], 24));
    white.push(pod([[6.868, s * x, 0.032, 0.031, 0.024, 2.3], [6.874, s * x, 0.032, 0.02, 0.015], [6.875, s * x, 0.032, 0.001, 0.001]], 20));
  }
  // small vents on the left: a slot in a ramp, a round one
  dark.push(decal([[5.52, -0.1455], [5.535, -0.151], [5.58, -0.149], [5.595, -0.1415], [5.58, -0.137], [5.535, -0.138]], onSide(-1), out(-1, -0.4), 0.003, 3));
}

/** the belly behind the wheels: the drain's mast, vents, small scoops, the ventral blade, the jacks' knobs under the wings */
function under({ body, dark, shade, steel, grey }: Lists): void {
  // (the mast: a long wedge, open ahead)
  body.push(pod([[3.988, 0, bot(0, 4.0) + 0.006, 0.03, 0.055, 3], [3.985, 0, bot(0, 4.0) + 0.004, 0.039, 0.064, 3], ...eased([[3.99, 0, bot(0, 4.0) + 0.004, 0.043, 0.072, 3], [4.08, 0, bot(0, 4.08) + 0.002, 0.043, 0.09, 3], [4.2, 0, bot(0, 4.2), 0.036, 0.08, 2.8], [4.32, 0, bot(0, 4.32), 0.024, 0.045, 2.4], [4.41, 0, bot(0, 4.41) + 0.002, 0.008, 0.006, 2]], 14)], 28));
  dark.push(pod([[3.986, 0, bot(0, 4.0) + 0.006, 0.03, 0.055, 3], [4.05, 0, bot(0, 4.05) + 0.006, 0.026, 0.05, 3], [4.052, 0, bot(0, 4.05) + 0.006, 0.001, 0.001]], 24));
  // the round grille, the slot in its ramp beside it, the small drains
  shade.push(decal(oval(-0.09, 3.25, 0.073, 0.073, 30), onBelly, DOWN, 0.0015, 1));
  dark.push(decal(oval(-0.09, 3.25, 0.067, 0.067, 30), onBelly, DOWN, 0.0035, 1));
  for (let i = -3; i <= 3; i++) { const d = i * 0.0175, h = Math.sqrt(0.067 ** 2 - d * d), w = i ? 0.0014 : 0.003; shade.push(decal(rect(-0.09 + d - w, 3.25 - h, -0.09 + d + w, 3.25 + h), onBelly, DOWN, 0.006, 4), decal(rect(-0.09 - h, 3.25 + d - w, -0.09 + h, 3.25 + d + w), onBelly, DOWN, 0.0062, 4)); }
  shade.push(decal([[-0.4, 3.595], [-0.35, 3.595], [-0.345, 3.55], [-0.36, 3.47], [-0.39, 3.47], [-0.405, 3.55]], onBelly, DOWN, 0.002, 4));
  dark.push(decal(rect(-0.392, 3.595, -0.355, 3.692), onBelly, DOWN, 0.0035, 4), decal(oval(-0.47, 3.21, 0.014), onBelly, DOWN, 0.003, 2));
  // a scoop low on the left, open aft; the small ones on the middle line and the right
  { const y = bot(0.65, 5.1), x = -0.65; body.push(pod([[5.035, x, y + 0.012, 0.043, 0.036, 2.8], ...eased([[5.036, x, y + 0.012, 0.046, 0.039, 2.8], [5.09, x, y + 0.01, 0.046, 0.036, 2.6], [5.14, x, y + 0.006, 0.034, 0.024, 2.3], [5.175, x, y + 0.006, 0.004, 0.003, 2]], 8)], 26)); dark.push(pod([[5.037, x, y + 0.012, 0.043, 0.036, 2.8], [5.075, x, y + 0.012, 0.03, 0.02, 2.6], [5.076, x, y + 0.012, 0.001, 0.001]], 22)); }
  { const y = bot(0, 5.02); body.push(pod([[5.07, 0, y, 0.003, 0.003], [5.062, 0, y, 0.027, 0.016], [5.03, 0, y, 0.026, 0.016], [4.99, 0, y, 0.013, 0.008], [4.965, 0, y, 0.002, 0.002]].reverse() as unknown as Row[], 20)); }
  steel.push(blade([[4.562, bot(0, 4.6) + 0.01], [4.615, bot(0, 4.6) + 0.01], [4.655, -0.538], [4.632, -0.5415], [4.606, -0.5405]], 0, 0.013), blade([[4.52, bot(0.31, 4.55) + 0.008], [4.585, bot(0.31, 4.55) + 0.008], [4.578, bot(0.31, 4.55) - 0.02], [4.535, bot(0.31, 4.55) - 0.02]], 0.31, 0.022));
  for (const z of [4.84, 5.112, 5.38]) grey.push(cyl([0.735, bot(0.735, z) + 0.004, z], [0.735, bot(0.735, z) - 0.012, z], 0.005, 10), cyl([0.735, bot(0.735, z) + 0.002, z], [0.735, bot(0.735, z) - 0.003, z], 0.011, 14));
  { const y = bot(0.69, 5.6); steel.push(cyl([-0.69, y + 0.004, 5.6], [-0.69, y - 0.004, 5.6], 0.035, 26)); dark.push(cyl([-0.69, y - 0.003, 5.6], [-0.69, y - 0.005, 5.6], 0.03, 24)); }
  // the ventral blade under the engine: round-ended, thin
  { const o: P2[] = [[6.198, bot(0, 6.21) + 0.012], [6.575, bot(0, 6.56) + 0.012], [6.578, bot(0, 6.56) - 0.035], [6.56, bot(0, 6.56) - 0.044], [6.255, -0.4765], [6.23, -0.472]]; body.push(blade(o, 0, 0.034)); }
  // the pylons' feet under the wings, and the two rails side by side under the belly: flat below, closing to a sharp edge behind
  body.push(...pair(foot(0, false)), ...pair(foot(1, false)));
  {
    const y = keys([[0.95, -0.549], [1.4, -0.5475], [1.8, -0.543], [2.2, -0.539], [2.6, -0.535], [2.98, -0.531]]), zs = [0.98, 1.2, 1.5, 1.9, 2.3, 2.5, 2.6, 2.68, 2.76, 2.83, 2.89, 2.935, 2.97], close = (z: number) => Math.sqrt(Math.max(0, 1 - Math.max(0, (z - 2.42) / 0.555) ** 2));
    const row = (z: number): P3[] => { const m = mix(0.475, 0.4725, close(z)), h = 0.0545 * close(z) + 0.0006, low = Math.min(y(z), bot(m, z) - 0.001) + (z > 2.9 ? (z - 2.9) * 0.9 : 0), up = (x: number) => Math.max(bot(x, z), low + 0.004) + 0.012; return ([[m + h, up(m + h)], [m + h, low], [m - h, low], [m - h, up(m - h)]] as P2[]).map(([a, b]): P3 => [a, b, z]); };
    body.push(...pair(sheet(zs.map(row))), ...pair(pod(eased([[0.96, 0.532, -0.532, 0.002, 0.002], [1.05, 0.535, -0.533, 0.022, 0.014], [1.18, 0.536, -0.528, 0.026, 0.018], [1.32, 0.532, -0.52, 0.02, 0.014], [1.42, 0.528, -0.515, 0.002, 0.002]], 10), 18)));
  }
  // the round pads for the jacks and the hoists, a hair proud; the elevons' hinge covers
  for (const [x, z] of [[1.05, 2.735], [1.02, 2.52], [0.585, 2.505], [0.3, 1.6]]) grey.push(...pair(decal(oval(x, z, 0.04, 0.04, 26), (a, b) => V(a, x > 0.95 ? wingAt(a, b)[0] : bot(a, b), b), DOWN, 0.0025, 1)));
  body.push(...pair(pod(eased([[4.235, 3.485, wingAt(3.485, 4.24)[0] + 0.004, 0.003, 0.002], [4.27, 3.485, wingAt(3.485, 4.27)[0] + 0.004, 0.042, 0.012], [4.34, 3.485, wingAt(3.485, 4.34)[0] + 0.004, 0.047, 0.016], [4.385, 3.485, wingAt(3.485, 4.385)[0] + 0.004, 0.046, 0.016]], 8), 22)));
}

/** the pods at the wings' tips: a dark window in the slanted nose, the missile's rail in a pale recess on the outer face, a knob behind */
function tips({ dark, shade, pale, steel, grey }: Lists): void {
  const x = POD.x - 0.0002, y = POD.y, both = (l: Geo[], g: Geo) => l.push(...pair(strip(g)));
  const face = (o: P2[], lift: number) => decal(o.map(([z, d]): P2 => [z, d]), (z, d) => V(x, y(z) + d, z), out(1), lift, 3);
  // the window: two rounded panes, one over the other, on the slant
  for (const k of [-1, 1]) {
    const o = ([[4.146, 0.0015], [4.159, 0.052], [4.166, 0.062], [4.18, 0.0665], [4.215, 0.069], [4.24, 0.064], [4.254, 0.05], [4.258, 0.03], [4.254, 0.012], [4.246, 0.0015]] as P2[]).map(([a, b]): P2 => [a, b * k]), on = (a: number, b: number) => { const z = 2.12 + ((a - 4.09) / 0.19) * 0.18; return V(a, y(z) + b, z); };
    both(dark, decal(o, on, V(0.688, 0, -0.726), 0.004, 4));
  }
  // the recess and the rail standing out in it; the two hooks' cut-outs, the fixing holes
  both(shade, face(rect(2.53, -0.045, 4.88, 0.058), 0.002));
  both(pale, face([[2.53, -0.045], [2.6, -0.045], [2.6, 0.058], [2.53, 0.058]], 0.004));
  const rail = (z0: number, z1: number, d0: number, d1: number, w: number) => { const h = d1 - d0, m = (d0 + d1) / 2, c = (z0 + z1) / 2; return new THREE.BoxGeometry(w, h, z1 - z0).applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.atan(0.0269))).translate(x + w / 2, y(c) + m, c); };
  both(pale, rail(2.98, 4.79, 0.026, 0.048, 0.02)); both(pale, rail(2.98, 4.79, -0.038, -0.016, 0.02)); both(steel, rail(2.95, 4.79, -0.014, 0.024, 0.009)); both(pale, rail(2.98, 3.015, -0.042, 0.052, 0.023));
  for (const [a, b] of [[2.62, 2.92], [3.48, 3.61], [4.64, 4.74]]) { both(dark, face(rect(a, -0.022, b, 0.032), a < 3 ? 0.006 : 0.0115)); both(steel, rail(a + 0.03, b - 0.02, -0.006, 0.014, 0.016)); }
  for (const z of [3.96, 4.07]) both(dark, cyl([x + 0.004, y(z) + 0.004, z], [x + 0.0225, y(z) + 0.004, z], 0.016, 20));
  both(dark, cyl([x + 0.004, y(4.3) + 0.004, 4.3], [x + 0.0225, y(4.3) + 0.004, 4.3], 0.015, 20));
  both(grey, cyl([x - 0.004, y(5.35) + 0.002, 5.35], [x + 0.008, y(5.35) + 0.002, 5.35], 0.012, 16));
}
