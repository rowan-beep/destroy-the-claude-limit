// The Su-57's weapon bays: openings cut in the skin along the doors' outlines, the doors made of the very skin that was cut out, and what
// is behind them.
// - Two long bays one behind the other down the middle, two missiles side by side in each: a toothed door a side, hung on the outer edge.
// - A bay under each wing's root behind a boat-shaped cover: nearly the whole cover is one door on its inner edge, its two tips stay. The
//   missile swings down and out past it on a trapeze.
// The main doors' outlines were read off "Su-57.jpg" (named in Cyrillic letters) on Wikimedia Commons, a serial jet from straight below, laid flat on our own body; how
// the doors hang and where the short missiles end up off the photographs of a Su-57 with all its bays open (The Aviationist, 11 November 2025).
// GUESS: how deep the bays are, what is on their walls, how far the covers open (about 60 degrees on that photograph).
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, join, strip, rod, tube, roundBox, modelDensity } from './kit';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { Bay, trough, bulkhead, type Face, type Tint } from './f16Gear';
import { limb, mirrorPlan } from './fa18Gear';
import { along, grow, inside, round } from './f35aGear';
import { bolts } from './typhoonGear';
import { podRow, podX, upY } from './su57Shape';
import { belly, eased, foot, inward, lip, piece, sealed, ON } from './su57Gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

// The doors' outlines from below, [x, z], right side.
const EDGE = 0.572;
export const FRONT: P2[] = [[0, -2.31], [0.2, -2.435], [0.5, -2.265], [EDGE, -2.32], [EDGE, 2.465], [0.465, 2.42], [0.165, 2.6], [0, 2.49]];
export const REAR: P2[] = [[0, 3.17], [0.185, 3.06], [0.465, 3.22], [EDGE, 3.17], [EDGE, 7.97], [0.49, 7.945], [0.185, 8.11], [0, 8.01]];
/** the cover's door, from the front along its outer edge and back along the inner one */
const TIPS = [-1.2, 2.34, 2.46] as const;
const between = (a: number, b: number, n: number) => range(n + 1).map((i) => a + ((b - a) * i) / n);
export const COVER: P2[] = [...between(TIPS[0], TIPS[1], 24).map((z): P2 => [podX(z)[1] - 0.012, z]), ...between(TIPS[2], TIPS[0], 24).map((z): P2 => [podX(z)[0] + 0.012, z])];

const rows = new Map<number, P2[]>();
/** the cover's skin at x, z */
export const coverY = (x: number, z: number): number => {
  const k = Math.round(z * 2000);
  let r = rows.get(k);
  if (!r) rows.set(k, (r = podRow(k / 2000, 48)));
  const u = Math.min(r[r.length - 1][0], Math.max(r[0][0], Math.abs(x)));
  let i = 1;
  while (i < r.length - 1 && r[i][0] < u) i++;
  const [a, b] = [r[i - 1], r[i]];
  return a[1] + ((b[1] - a[1]) * (u - a[0])) / Math.max(1e-9, b[0] - a[0]);
};
const coverIn = (x: number, z: number, e = 0.012): THREE.Vector3 => V(-(coverY(x + e, z) - coverY(x - e, z)) / (2 * e), 1, -(coverY(x, z + e) - coverY(x, z - e)) / (2 * e)).normalize();
const COVERED = { belly: (x: number, z: number) => coverY(x, z) + 0.0012, inward: coverIn };

export function buildBaysSu57(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy leaves out the gear, the bays and their doors: its belly stays whole)
  if (modelDensity() < 1) return;
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const cast = std(0xb1b3aa, 0.48, 0.14), rib = std(0xb2b1a6, 0.62, 0.05, { vertexColors: true }), steel = std(0x7c8182, 0.45, 0.5), dark = std(0x2b2e30, 0.6, 0.3);
  const bayMat = std(0xb9b8ae, 0.78, 0.04, { vertexColors: true, side: THREE.DoubleSide });
  type Hung = { pivot: THREE.Object3D; face: Face; hinge: THREE.Vector3; put: (gs: THREE.BufferGeometry[], m: THREE.Material, detail?: boolean) => void; rods: (at: THREE.Vector3[], to: THREE.Vector3[], r: number) => void };
  /** a door cut along `plan`, hung on the line from `a` to `b` (body frame), with its lining */
  const door = (plan: P2[], top: number, a: THREE.Vector3, b: THREE.Vector3, open: number, bay: 'main' | 'left' | 'right', panel: P2[], dishes: P2[][], on = ON, low = belly, cells: P2 = [0.09, 0.06], bend?: [number, number, number]): Hung => {
    const hinge = a.clone().lerp(b, 0.5), axis = b.clone().sub(a).normalize();
    const skin = piece(v, paint, plan, top, low), face: Face = (z, x) => ({ p: V(x, on.belly(x, z), z).sub(hinge), n: on.inward(x, z) });
    const lined = inside(skin, plan, hinge, face, panel, dishes, on, bend, cells);
    if (open < 0) axis.negate();
    v.addBayDoor(skin, paint, hinge, axis, bay, Math.abs(open));
    // (open before the missiles start on their way out)
    const entry = v.bayDoors[v.bayDoors.length - 1], pivot = entry.pivot;
    entry.done = 0.62;
    (pivot.children[0] as THREE.Mesh).userData.skin = true;
    const put = (gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
      const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
      o.castShadow = o.receiveShadow = true;
      if (detail) o.userData.detail = true;
      pivot.add(o);
    };
    put(lined, rib, true);
    /** jacks from the bay (body frame) to points on the door (body frame, the door shut): laid out again whenever the door moves */
    const rods = (at: THREE.Vector3[], to: THREE.Vector3[], r: number) => {
      entry.rods = at.map((q, i) => {
        const o = new THREE.Mesh(strip(new THREE.LatheGeometry(([[0, -0.01], [r * 0.6, -0.01], [r * 0.6, 0.4], [r * 1.05, 0.41], [r * 1.12, 0.44], [r, 0.45], [r, 0.94], [r * 0.6, 0.96], [r * 0.6, 1.01], [0, 1.01]] as P2[]).map(([x, y]) => new THREE.Vector2(x, y)), 14)), dark);
        o.castShadow = true;
        o.userData.rodAt = q.clone().sub(hinge).toArray();
        o.userData.rodTo = to[i].toArray();
        pivot.add(o);
        doorRod(o, pivot);
        return o;
      });
    };
    return { pivot, face, hinge, put, rods };
  };
  const TEAL: Tint = [0.22, 0.42, 0.44], GOLD: Tint = [0.6, 0.46, 0.16], RED: Tint = [0.5, 0.14, 0.1], BUFF: Tint = [0.98, 0.94, 0.8];
  const seed = (k: number) => { const q = Math.sin(k * 12.9898 + 4.1) * 43758.5453; return q - Math.floor(q); };

  // ---------------------------------------------------------------------------
  // the two main bays
  // ---------------------------------------------------------------------------
  // (`up`: the rear bay's roof lies higher, as the belly under it rises toward the tail; `MX`: the missiles' place out from the middle)
  const MX = 0.262;
  for (const [plan, Z0, Z1, m0, m1, up] of [[FRONT, -2.447, 2.64, -1.72, 2.1, 0], [REAR, 3.02, 8.15, 3.3, 7.2, 0.03]] as const) {
    const za = plan[3][1], zb = plan[4][1], bays = 7, zs = between(za + 0.07, zb - 0.07, bays);
    for (const s of [-1, 1] as const) {
      const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], y = (z: number) => belly(EDGE, z) + 0.012;
      const cells = zs.slice(1).map((b, i) => round([P(zs[i] + 0.04, 0.07), P(b - 0.04, 0.07), P(b - 0.04, 0.5), P(zs[i] + 0.04, 0.5)], 0.045));
      const d = door(mirrorPlan(s, plan), -0.5, V(X(EDGE + 0.002), y(za), za), V(X(EDGE + 0.002), y(zb), zb), s * 97, 'main', grow(plan, -0.03).map(([x, z]): P2 => [z, X(x)]), cells);
      const q = (z: number, x: number, up: number) => { const f = d.face(z, X(x)); return f.p.addScaledVector(f.n, up); };
      // cast arms from the hinge line in over the ribs, the tube they sit on, latches along the free edge
      const g: THREE.BufferGeometry[] = [];
      for (const z of zs) g.push(limb([q(z, 0.2, 0.017), q(z, 0.34, 0.032), q(z, 0.48, 0.04), q(z, 0.545, 0.03), q(z, 0.568, 0.014)], [0.009, 0.0145, 0.017, 0.0155, 0.011], 10), rod(q(z - 0.034, 0.566, 0.016), q(z + 0.034, 0.566, 0.016), 0.012, 0.012, 14));
      g.push(rod(q(za + 0.1, 0.537, 0.03), q(zb - 0.1, 0.537, 0.03), 0.012, 0.012, 14));
      for (const z of zs.slice(1).map((b, i) => (b + zs[i]) / 2)) { const p = q(z, 0.036, 0.024); g.push(strip(roundBox(0.03, 0.03, 0.07, 0.006).translate(p.x, p.y, p.z))); }
      d.put(g, cast, true);
      d.put(bolts(d.face, range(40).flatMap((i): P2[] => [[za + 0.06 + (i * (zb - za - 0.12)) / 39, X(0.046)], [za + 0.06 + (i * (zb - za - 0.12)) / 39, X(0.528)]]), 0.0045, 0.0225), steel, true);
      const jz = [zs[1], up ? zs[bays - 1] : 2.17];
      d.rods(jz.map((z) => { const f = d.face(z, X(0.4)); return f.p.addScaledVector(f.n, 0.045).add(d.hinge); }), jz.map((z) => V(X(0.55), -0.36, z)), 0.013);
    }
    const b = new Bay(), W = 0.578, R = -0.163 + up;
    const sec = (z: number): P2[] => { const y = belly(W, z), h: P2[] = [foot(W, z), [W + 0.006, y + 0.035], [W + 0.008, R - 0.05], [W - 0.035, R], [W * 0.5, R]]; return [...h.map(([x, q]): P2 => [-x, q]), [0, R], ...[...h].reverse()]; }, upper = (z: number) => sec(z).slice(1, -1);
    b.add(trough(sec, between(Z0, Z1, 14)), 0.8);
    for (const z of [Z0, Z1]) b.add(bulkhead(sec(z), range(35).map((i): P2 => foot((1 - (i + 1) / 18) * W, z, 0.002)), z), 0.95);
    const half = [...plan], mouth: P2[] = [...half, ...half.slice(1, -1).reverse().map(([x, z]): P2 => [-x, z])];
    b.add(strip(lip([[-W - 0.02, Z0 + 0.005], [W + 0.02, Z0 + 0.005], [W + 0.02, Z1 - 0.005], [-W - 0.02, Z1 - 0.005]].map(([x, z]): P2 => [x, z]), grow(mouth, -0.004))), 1.1);
    const n = 9;
    for (let i = 0; i <= n; i++) { const z = Z0 + 0.14 + ((Z1 - Z0 - 0.28) * i) / n; b.add(frame(upper(z), z, i % 2 ? 0.013 : 0.018, i % 2 ? 0.011 : 0.016), i % 2 ? 0.92 : 1.12); }
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.01) => b.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => b.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 7, 40), t);
    const zm = (m0 + m1) / 2, L = Z1 - Z0;
    // the beam down the middle of the roof with its lightening holes, its cable
    box(0, R - 0.012, zm, 0.032, 0.026, L - 0.2, 0.95, 0.004);
    for (let z = Z0 + 0.3; z < Z1 - 0.2; z += 0.24) b.add(rod(V(0, R - 0.024, z), V(0, R - 0.0265, z), 0.011, 0.011, 14), 0.25);
    for (const s of [-1, 1]) {
      const X = (x: number) => s * x;
      // the ejector over each missile: a long case with its hooks, sway braces, the two cylinders' feet
      box(X(MX), -0.212 + up, zm + 0.05, 0.1, 0.075, 1.72, 1.12, 0.012);
      for (const e of [-0.78, -0.28, 0.32, 0.86]) box(X(MX), -0.2 + up, zm + e, 0.13, 0.07, 0.075, 0.98, 0.008);
      for (const [dz, w, l, t] of [[-0.58, 0.07, 0.12, 0.14], [-0.42, 0.05, 0.05, 0.1], [-0.08, 0.075, 0.09, 0.36], [0.12, 0.06, 0.16, 0.14], [0.52, 0.05, 0.07, 0.12], [0.68, 0.075, 0.08, 0.22]] as const) box(X(MX), -0.2505 + up, zm + dz, w, 0.008, l, t, 0.002);
      for (const e of [-0.4, 0.5]) for (const k of [-1, 1]) b.add(rod(V(X(MX) + k * 0.03, -0.245 + up, zm + e), V(X(MX) + k * 0.03, -0.262 + up, zm + e), 0.011, 0.009, 10), 0.3);
      // bundles and lines along the wall with their clips, one crossing the roof at each end
      for (let k = 0; k < 4; k++) pipe(0.0085, k === 3 ? TEAL : 0.12, ...range(6).map((i): [number, number, number] => [X(0.569 - (i % 2) * 0.004), -0.3 - k * 0.022 - (i % 3) * 0.006, Z0 + 0.1 + ((L - 0.2) * i) / 5]));
      for (let i = 0; i < 8; i++) box(X(0.566), -0.335, Z0 + 0.36 + (i * (L - 0.72)) / 7, 0.034, 0.1, 0.016, GOLD, 0.003);
      pipe(0.0075, 1.1, [X(0.565), -0.47, Z0 + 0.1], [X(0.57), -0.475, zm - 1], [X(0.566), -0.47, zm], [X(0.57), -0.478, zm + 1], [X(0.565), -0.47, Z1 - 0.1]);
      box(X(0.581), -0.55, zm, 0.012, 0.016, L - 0.24, 0.95, 0.003);
      // slim units on the wall between the frames
      for (let k = 0; k < 9; k++) { const z = Z0 + 0.42 + (k * (L - 0.84)) / 8; if (k % 3 !== 1) box(X(0.566), -0.42 - (k % 2) * 0.13, z, 0.035, 0.07 + seed(k) * 0.04, 0.1 + seed(k + 20) * 0.1, [1.08, 0.36, 0.9, 0.16][k % 4], 0.005); }
      // ahead of the missiles and behind them there is room: boxes, a bottle, valves, hoses
      for (const [zc, w] of [[(Z0 + m0) / 2, m0 - Z0], [(Z1 + m1) / 2, Z1 - m1]] as const) {
        box(X(0.42), -0.24, zc, 0.2, 0.14, w * 0.42, 1.06); box(X(0.2), -0.215, zc - w * 0.08, 0.15, 0.09, w * 0.3, 0.38); box(X(0.52), -0.48, zc + w * 0.06, 0.08, 0.14, w * 0.34, 1.02);
        for (const e of [-0.055, 0.055]) b.add(rod(V(X(0.42 + e), -0.31, zc), V(X(0.42 + e), -0.328, zc), 0.013, 0.011, 10), e < 0 ? RED : 0.3);
        pipe(0.0085, 0.12, [X(0.36), -0.27, zc + w * 0.2], [X(0.33), -0.33, zc + w * 0.28], [X(0.24), -0.29, zc + w * 0.18], [X(0.2), -0.25, zc + w * 0.06]);
        pipe(0.0085, RED, [X(0.47), -0.3, zc + w * 0.16], [X(0.54), -0.36, zc + w * 0.24], [X(0.555), -0.42, zc + w * 0.16]);
      }
      b.add(rod(V(X(0.34), -0.33, Z0 + 0.09), V(X(0.08), -0.33, Z0 + 0.09), 0.045, 0.045, 22), BUFF);
      for (const e of [0.13, 0.29]) b.add(rod(V(X(e - 0.01), -0.33, Z0 + 0.09), V(X(e + 0.01), -0.33, Z0 + 0.09), 0.049, 0.049, 22), 0.3);
      for (let k = 0; k < 3; k++) pipe(0.0075, [0.12, TEAL, 1.1][k] as Tint | number, [X(0.56), -0.3 - k * 0.03, Z1 - 0.05], [X(0.36), -0.42 - k * 0.03, Z1 - 0.035], [X(0.1), -0.4 - k * 0.03, Z1 - 0.035], [X(0.04), -0.24, Z1 - 0.04 - k * 0.02]);
    }
    v.addBayCavity(sealed(b.build(-0.72, -0.16)), bayMat, 'main');
  }

  // ---------------------------------------------------------------------------
  // the side bays
  // ---------------------------------------------------------------------------
  for (const s of [-1, 1] as const) {
    const bay = s < 0 ? 'left' : 'right', X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const at = (z: number, t: number) => { const [a, b] = podX(z); return a + (b - a) * t; }, zs = between(-1.1, 2.28, 6);
    const mirrored = { belly: COVERED.belly, inward: (x: number, z: number) => { const n = coverIn(Math.abs(x), z); return x < 0 ? n.setX(-n.x) : n; } };
    const cells = zs.slice(1).map((b, i) => round([P(zs[i] + 0.035, at(zs[i] + 0.035, 0.16)), P(b - 0.035, at(b - 0.035, 0.16)), P(b - 0.035, at(b - 0.035, 0.84)), P(zs[i] + 0.035, at(zs[i] + 0.035, 0.84))], 0.035));
    const ya = (z: number) => coverY(podX(z)[0] + 0.012, z) + 0.006;
    const d = door(mirrorPlan(s, COVER), -0.1, V(X(2.421), ya(-1.2), -1.2), V(X(2.431), ya(1.2), 1.2), -s * 62, bay, COVER.map(([x, z]): P2 => { const [a, b] = podX(z); return [Math.min(2.3, Math.max(-1.165, z)), X(a + (b - a) * (x > (a + b) / 2 ? 0.93 : 0.07))]; }), cells, mirrored, (x, z) => coverY(x, z), [0.09, 0.045]);
    const q = (z: number, x: number, up: number) => { const f = d.face(z, X(x)); return f.p.addScaledVector(f.n, up); }, g: THREE.BufferGeometry[] = [];
    for (const z of zs.slice(0, 5)) g.push(limb([q(z, at(z, 0.62), 0.016), q(z, at(z, 0.4), 0.028), q(z, at(z, 0.18), 0.03), q(z, at(z, 0.035), 0.012)], [0.008, 0.0125, 0.0135, 0.01], 10));
    d.put(g, cast, true);
    d.put(bolts(d.face, range(30).map((i): P2 => { const z = -1.1 + i * 0.116; return [z, X(at(z, 0.9))]; }), 0.0042, 0.0225), steel, true);
    d.rods([0.05, 1.3].map((z) => { const f = d.face(z, X(at(z, 0.5))); return f.p.addScaledVector(f.n, 0.03).add(d.hinge); }), [0.05, 1.3].map((z) => V(X(2.5), -0.17, z)), 0.012);

    const b = new Bay(), Z0 = -1.215, Z1 = 2.475;
    const right = (z: number): P2[] => {
      const [a, c] = podX(z), u = (x: number) => coverY(x, z), roof = (x: number) => upY(x, z) - 0.024;
      return [[a + 0.003, u(a) + 0.002], [a + 0.005, u(a) + 0.028], ...range(9).map((i): P2 => { const x = a + 0.012 + ((c - a - 0.024) * i) / 8; return [x, Math.max(roof(x), u(a) + 0.04)]; }), [c - 0.005, u(c) + 0.028], [c - 0.003, u(c) + 0.002]];
    };
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(1, -1));
    b.add(trough(sec, between(Z0, Z1, 16)), 0.8);
    for (const z of [Z0, Z1]) b.add(bulkhead(sec(z), mir(range(23).map((i): P2 => { const x = at(z, 1 - (i + 1) / 24); return [x, coverY(x, z) + 0.003]; })), z), 0.92);
    for (let i = 0; i < 8; i++) { const z = Z0 + 0.2 + (i * (Z1 - Z0 - 0.4)) / 7; b.add(frame(upper(z), z, i % 2 ? 0.014 : 0.02, i % 2 ? 0.02 : 0.03), i % 2 ? 0.92 : 1.12); }
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05) => b.add(roundBox(w, h, l, Math.min(0.009, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => b.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 7, 34), t);
    for (let k = 0; k < 3; k++) {
      pipe(0.008, k === 1 ? TEAL : 0.12, ...between(-1.0, 2.35, 5).map((z, i): [number, number, number] => [podX(z)[0] + 0.022 + (i % 2) * 0.004, -0.2 - k * 0.022, z]));
      pipe(0.0075, k === 2 ? 1.1 : 0.13, ...between(-0.6, 2.35, 5).map((z, i): [number, number, number] => [podX(z)[1] - 0.05 - k * 0.022, upY(podX(z)[1] - 0.05, z) - 0.045 - (i % 2) * 0.004, z]));
    }
    for (const z of [-0.7, -0.1, 0.55, 1.2, 1.85]) box(podX(z)[0] + 0.026, -0.225, z, 0.03, 0.085, 0.016, GOLD);
    // the trapeze's beam on the roof with its two bearings; small units ahead of the missile and behind it
    box(2.6, -0.045, 0.65, 0.07, 0.06, 1.5, 1.1);
    for (const z of [0.2, 1.1]) b.add(rod(V(X(2.55), -0.075, z), V(X(2.65), -0.075, z), 0.03, 0.03, 18), 0.4);
    for (const [x, y, z, w, h, l, t] of [[2.545, -0.075, 1.5, 0.09, 0.06, 0.24, 1.06], [2.84, -0.085, 0.85, 0.1, 0.06, 0.2, 0.4], [2.7, -0.16, 2.28, 0.18, 0.12, 0.18, 1.0], [2.9, -0.13, 1.35, 0.08, 0.07, 0.2, 0.9], [2.57, -0.2, -1.05, 0.1, 0.06, 0.12, 0.4]] as const) box(x, y, z, w, h, l, t);
    v.addBayCavity(sealed(b.build(-0.35, 0)), bayMat, bay);
  }
}
