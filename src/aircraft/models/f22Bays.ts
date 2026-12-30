// The F-22A's three weapon bays: openings cut in the skin along the doors' outlines, the doors made of the very skin that was cut out,
// and what is behind them.
// - The main bay under the ducts, both halves of it open at once: a door a side in two panels, the outer one hung on the bay's outer edge,
//   the inner one folded in on it until it lies nearly level (photographs from ahead and from below, bays open); six launchers in it, the
//   middle one of each three further forward; a plate a side that folds down across its front edge to guide the air past.
// - A bay in each side of the body: two doors that part in the middle, the upper one swinging up and out, the lower one down.
// Outlines and places were measured on BorisBC's F-22 on Sketchfab (numbers only, no mesh of it is used) and on a photograph from below.
// GUESS: how far the side doors open; the bays' depth in front, where the ducts come down; what the small boxes are.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, join, strip, rod, tube, roundBox, modelDensity } from './kit';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { press, Bay, trough, bulkhead, type Face, type Tint } from './f16Gear';
import { limb, mirrorPlan, slabZ } from './fa18Gear';
import { along, grow, inside, round } from './f35aGear';
import { bolts } from './typhoonGear';
import { gusset } from './gripenGear';
import { sheet } from './f22Shape';
import { belly, eased, finer, foot, inward, lip, piece, sealed, ACROSS, ON } from './f22Gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// The doors' outlines from below, [x, z], right side.
/** where the main doors fold */
const FOLD = 0.36;
export const MAIN_OUT: P2[] = [[FOLD, -2.87], [0.379, -2.86], [0.493, -2.93], [0.607, -2.86], [0.723, -2.93], [0.951, -2.72], [1.002, -2.77], [1.05, -2.77], [1.05, 1.48], [1.0, 1.5], [0.943, 1.42], [0.444, 1.87], [FOLD, 1.798]];
export const MAIN_IN: P2[] = [[0, -2.69], [0.263, -2.92], [FOLD, -2.87], [FOLD, 1.798], [0, 1.49]];
export const SIDE_LOW: P2[] = [[1.36, -2.46], [1.58, -2.57], [1.58, 0.9], [1.47, 1.0], [1.36, 0.92]];
export const SIDE_UP: P2[] = [[1.58, -2.57], [1.8, -2.46], [1.8, 0.86], [1.66, 0.98], [1.58, 0.9]];

export function buildBaysF22(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy leaves out the gear, the bays and their doors: its belly stays whole)
  if (modelDensity() < 1) return;
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const white = std(0xc6c8c4, 0.45, 0.1), rib = std(0xc4c6c1, 0.5, 0.06, { vertexColors: true }), steel = std(0x7c8182, 0.45, 0.5);
  const bayMat = std(0xbebfba, 0.72, 0.05, { vertexColors: true, side: THREE.DoubleSide });
  type Hung = { pivot: THREE.Object3D; face: Face; hinge: THREE.Vector3; put: (gs: THREE.BufferGeometry[], m: THREE.Material, detail?: boolean) => void };
  /** a door cut along `plan`, hung on `hinge` (at z 0 of the line along the jet), with its lining */
  const door = (s: number, plan: P2[], top: number, hx: number, open: number, bay: 'main' | 'left' | 'right', dishes: P2[][], bend?: [number, number, number]): Hung => {
    const mp = mirrorPlan(s, plan), z0 = -2.4, z1 = 0.85, y0 = belly(hx, z0), y1 = belly(hx, z1), zm = (z0 + z1) / 2, hinge = V(s * hx, (y0 + y1) / 2 + 0.004, zm), axis = V(0, ((y1 - y0) / (z1 - z0)) * s, s).normalize();
    const skin = piece(v, paint, mp, top), face: Face = (z, x) => ({ p: V(x, eased(x, z), z).sub(hinge), n: inward(x, z) }), panel = grow(plan, -0.03).map(([x, z]): P2 => [z, s * x]);
    const lined = inside(skin, mp, hinge, face, panel, dishes.map((d) => finer(d, 0.05)), ON, bend, [0.1, 0.065]);
    if (open < 0) axis.negate();
    v.addBayDoor(skin, paint, hinge, axis, bay, Math.abs(open));
    const pivot = v.bayDoors[v.bayDoors.length - 1].pivot;
    const put = (gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
      const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
      o.castShadow = o.receiveShadow = true;
      if (detail) o.userData.detail = true;
      pivot.add(o);
    };
    put(lined, rib, true);
    return { pivot, face, hinge, put };
  };
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);

  // ---------------------------------------------------------------------------
  // the main bay's doors
  // ---------------------------------------------------------------------------
  for (const s of [-1, 1] as const) {
    const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)];
    const rows = (x0: number, x1: number, zs: number[]) => zs.slice(1).map((b, i) => round([P(zs[i] + 0.045, x0), P(b - 0.045, x0), P(b - 0.045, x1), P(zs[i] + 0.045, x1)], 0.04));
    const zs = [-2.62, -1.95, -1.27, -0.6, 0.08, 0.75, 1.36];
    const out = door(s, MAIN_OUT, -0.98, 1.052, 119, 'main', rows(0.43, 0.94, zs)), inn = door(s, MAIN_IN, -0.98, FOLD, -134.7, 'main', rows(0.06, 0.3, zs));
    // (the inner panel hangs on the outer one)
    inn.pivot.position.sub(out.pivot.position);
    out.pivot.add(inn.pivot);
    // the outer panel: its arms to the bay's edge, a rib across under each, a long tube down its inside with its bearings
    const g: THREE.BufferGeometry[] = [], q = (z: number, x: number, up: number) => { const f = out.face(z, X(x)); return f.p.addScaledVector(f.n, up); };
    for (const z of zs.slice(1, -1)) {
      g.push(limb([q(z, 0.52, 0.02), q(z, 0.72, 0.045), q(z, 0.9, 0.06), q(z, 1.0, 0.045), q(z, 1.045, 0.02)], [0.01, 0.0155, 0.018, 0.016, 0.012], 10), rod(q(z - 0.032, 1.04, 0.02), q(z + 0.032, 1.04, 0.02), 0.014, 0.014, 14));
      g.push(rod(q(z - 0.035, 0.86, 0.062), q(z + 0.035, 0.86, 0.062), 0.033, 0.033, 18));
    }
    g.push(rod(q(-2.5, 0.86, 0.062), q(1.25, 0.86, 0.062), 0.0225, 0.0225, 16));
    out.put(g, white, true);
    out.put(bolts(out.face, range(34).map((i): P2 => [-2.62 + i * 0.121, X(0.41)]), 0.005, 0.024), steel, true);
    // the inner panel: lugs along the fold, the bright bolts of its free edge
    const f2 = (z: number, x: number, up: number) => { const f = inn.face(z, X(x)); return f.p.addScaledVector(f.n, up); };
    inn.put(zs.slice(0, -1).flatMap((z) => [z + 0.12, z + 0.55]).map((z) => limb([f2(z, 0.2, 0.018), f2(z, 0.29, 0.032), f2(z, 0.345, 0.018)], [0.012, 0.016, 0.012], 10)), white, true);
    inn.put(bolts(inn.face, range(34).map((i): P2 => [-2.62 + i * 0.121, X(0.05)]), 0.005, 0.024), steel, true);
    // two rods from the bay's corners to the outer panel: they are laid out again whenever the door moves
    const entry = v.bayDoors.find((d) => d.pivot === out.pivot)!;
    entry.rods = [-2.42, 1.43].map((z) => {
      const r = 0.013, o = new THREE.Mesh(strip(new THREE.LatheGeometry(([[0, -0.02], [r * 1.7, -0.02], [r * 1.7, 0.03], [r * 0.8, 0.04], [r * 0.8, 0.5], [r * 1.25, 0.51], [r * 1.25, 0.96], [r * 1.7, 0.97], [r * 1.7, 1.02], [0, 1.02]] as P2[]).map(([a, b]) => new THREE.Vector2(a, b)), 12)), white);
      o.castShadow = true;
      o.userData.rodAt = q(z, 0.62, 0.035).toArray();
      o.userData.rodTo = [X(0.84), along([[-2.42, -0.92], [1.43, -0.72]])(z), z];
      out.pivot.add(o);
      doorRod(o, out.pivot);
      return o;
    });
    // the plate across the front edge: it lies flat over the shut doors and folds down
    v.addBayDoor(join([strip(roundBox(0.82, 0.009, 0.1, 0.003).translate(X(0.6), belly(0.6, -2.62) + 0.06, -2.61)), strip(roundBox(0.82, 0.016, 0.012, 0.003).translate(X(0.6), belly(0.6, -2.62) + 0.06, -2.564))]), white, V(X(0.6), belly(0.6, -2.62) + 0.06, -2.66), V(1, 0, 0), 'main', 100);
  }

  // ---------------------------------------------------------------------------
  // the main bay
  // ---------------------------------------------------------------------------
  {
    const b = new Bay(), Z0 = -2.955, Z1 = 1.885, W = 1.062;
    // (its roof comes down in front: beside the middle a hand's breadth under the ducts, between them only over the noses of the missiles)
    const roof = along([[Z0, -1.066], [-2.812, -1.056], [-2.79, -0.93], [-2.72, -0.66], [-2.4, -0.615], [-2.2, -0.565], [-2.0, -0.525], [-1.85, -0.5], [Z1, -0.5]]), under = along([[Z0, -0.965], [-2.79, -0.93], [-2.72, -0.83], [-2.6, -0.78], [-2.4, -0.72], [-2.2, -0.66], [-2.0, -0.6], [-1.8, -0.545], [-1.6, -0.505], [-1.4, -0.5], [Z1, -0.5]]);
    const half = (z: number): P2[] => { const r = roof(z), y = belly(W, z), t = z < -2.72 ? 0 : Math.min(1, Math.max(0, (-1.4 - z) / 0.8)), q = under(z), e = q - 0.06 * t; return [foot(W, z), [W + 0.014, y + 0.04], [W + 0.02, Math.min(e - 0.03, y + 0.36)], [W - 0.03, e], [0.86, q - 0.02 * t], [0.7, z < -2.8 ? q : Math.min(r, q + 0.04 * t)], [0.62, z < -2.8 ? q : r], [0.36, r], [0.24, r], [0.12, r]]; };
    const sec = (z: number): P2[] => { const h = half(z); return [...h.map(([x, y]): P2 => [-x, y]), [0, roof(z)], ...[...h].reverse()]; }, upper = (z: number) => sec(z).slice(2, -2);
    // (in the middle the slot between the nose and the intakes ends right ahead of the bay: its front wall keeps behind that)
    const front = (x: number) => Math.max(Z0, -2.815 - 0.445 * Math.abs(x)), behind = (g: THREE.BufferGeometry) => { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setZ(i, Math.max(p.getZ(i), front(p.getX(i)))); return g; };
    // (one half and its mirror image, so both sides fold alike)
    const other = (g: THREE.BufferGeometry) => { const m = g.clone().scale(-1, 1, 1), p = m.getAttribute('position'); for (let i = 0; i + 2 < p.count; i += 3) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]; p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, x, y, z); } m.computeVertexNormals(); return m; };
    const shell = behind(trough((z) => sec(z).slice(8), [Z0, -2.812, -2.79, -2.72, -2.6, -2.4, -2.2, -2.0, -1.8, -1.6, -1.4, -1.0, -0.5, 0, 0.5, 1.0, 1.5, Z1]));
    for (const g of [shell, other(shell)]) b.add(g, 0.52);
    b.add(bulkhead(sec(Z1), ACROSS.map((t): P2 => foot((t * 2 - 1) * W, Z1, 0.002)), Z1), 0.9);
    b.add(strip(sheet([1, ...ACROSS, 0].map((t) => { const x = (t * 2 - 1) * (W + 0.012), z = front(x); return [[x, foot(x, z + 0.014, 0.002)[1], z], [x, Math.abs(x) < 0.36 ? roof(Z0) : roof(Z0) + (under(Z0) - roof(Z0)) * Math.min(1, (Math.abs(x) - 0.36) / 0.26), z]]; }))), 0.9);
    const mouth: P2[] = [...MAIN_IN.slice(0, 2), ...MAIN_OUT.slice(1, 12), [0, 1.49], ...MAIN_OUT.slice(1, 12).reverse().map(([x, z]): P2 => [-x, z]), [-0.263, -2.92]];
    const edge: P2[] = [[0.263, -2.935], [0.335, -2.968], [0.4, -2.995], [W + 0.04, -2.995], [W + 0.04, Z1 + 0.04]], round2 = [[0, -2.817] as P2, ...edge, ...[...edge].reverse().map(([x, z]): P2 => [-x, z])];
    b.add(strip(press((z, x) => ({ p: V(x, belly(x, z), z), n: z < -2.72 && Math.abs(x) < 0.4 ? V(0, 1, 0) : inward(x, z) }), round2.map(([x, z]): P2 => [z, x]), [grow(mouth, -0.004).map(([x, z]): P2 => [z, x])], 0.006, 0.002)), 1.1);
    for (const [z, w, dp, t] of [[-2.3, 0.02, 0.03, 0.9], [-1.75, 0.03, 0.05, 1.1], [-1.25, 0.02, 0.03, 0.9], [-0.95, 0.03, 0.05, 1.1], [-0.1, 0.03, 0.05, 1.1], [0.32, 0.02, 0.03, 0.9], [0.59, 0.035, 0.065, 1.15], [1.02, 0.02, 0.012, 0.9], [1.38, 0.035, 0.065, 1.15]] as const) b.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.08, r = 0.012) => b.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => b.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 7, 32), t);
    const BUFF: Tint = [0.95, 0.92, 0.82], RED: Tint = [0.5, 0.12, 0.1], GOLD: Tint = [0.62, 0.48, 0.16], BLUE: Tint = [0.16, 0.34, 0.72];
    // the keel's beam down the middle: a web and the flange the doors shut against
    { const g = trough((z) => [[-0.012, -1.045], [-0.012, roof(z) + 0.01], [0.012, roof(z) + 0.01], [0.012, -1.045]], [-2.6, -2.4, -2.2, -2.0, -1.85, 0, 1.4]); b.add(g, 0.62); box(0, -1.05, -0.6, 0.1, 0.02, 3.98, 0.5, 0.006); for (let z = -1.3; z < 1.4; z += 0.3) for (const e of [-1, 1]) box(e * 0.024, -0.72, z, 0.026, 0.22, 0.014, 0.7, 0.003); }
    for (const s of [-1, 1]) {
      // three launchers: a white case each with its dark face and fittings, on two arms from the roof
      for (const [x, z] of [[0.22, -0.4], [0.485, -0.78], [0.75, -0.4]]) {
        const y = -0.575, q = s * x;
        box(q, y, z, 0.105, 0.1, 1.02, 1.12);
        for (const e of [-0.52, 0.52]) box(q, y + 0.012, z + e, 0.125, 0.085, 0.07, 1.05);
        for (const [dz, w, l, t] of [[-0.36, 0.07, 0.1, 0.12], [-0.22, 0.05, 0.06, 0.1], [-0.1, 0.078, 0.07, 0.35], [0.06, 0.075, 0.14, 0.14], [0.21, 0.04, 0.05, 0.12], [0.33, 0.08, 0.06, 0.2]] as const) box(q, y - 0.0505, z + dz, w, 0.008, l, t, 0.002);
        for (const e of [-1, 1]) { box(q + e * 0.056, y - 0.012, z, 0.01, 0.03, 0.86, 0.16, 0.003); for (const dz of [-0.28, 0.02, 0.3]) box(q + e * 0.062, y + 0.018, z + dz, 0.022, 0.05, 0.07, 0.3, 0.004); }
        for (const e of [-0.44, 0.44]) for (const k of [-1, 1]) b.add(rod(V(q + k * 0.03, y - 0.05, z + e), V(q + k * 0.03, y - 0.066, z + e), 0.011, 0.009, 10), 0.3);
        for (const e of [-0.3, 0.3]) box(q, -0.51, z + e, 0.075, 0.05, 0.11, 0.55);
      }
      // the slanted white plates at the rear, along the doors' saw-toothed end, with their bolts
      const A = [V(s * 0.03, -1.07, 1.5), V(s * 0.46, -1.07, 1.862), V(s * 0.46, -0.72, 1.67), V(s * 0.03, -0.72, 1.32)], B = [V(s * 0.46, -1.07, 1.862), V(s * 0.95, -1.07, 1.43), V(s * 0.95, -0.72, 1.285), V(s * 0.46, -0.72, 1.67)];
      for (const p of [A, B]) {
        b.add(gusset(p, 0.012), 1.2);
        const n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[1])).normalize();
        if (n.y > 0) n.negate();
        for (const [u, w] of [[0.3, 0.5], [0.68, 0.45]]) { const m = p[0].clone().lerp(p[1], u).lerp(p[3].clone().lerp(p[2], u), w); b.add(rod(m, m.clone().addScaledVector(n, 0.03), 0.017, 0.014, 12), 0.45); b.add(rod(m, m.clone().addScaledVector(n, 0.012), 0.032, 0.032, 16), 0.9); }
        for (let i = 0; i < 14; i++) { const m = p[0].clone().lerp(p[1], 0.05 + (i / 13) * 0.9).lerp(p[3].clone().lerp(p[2], 0.05 + (i / 13) * 0.9), 0.1); b.add(rod(m, m.clone().addScaledVector(n, 0.009), 0.0045, 0.004, 6), 0.5); }
      }
      const X = (x: number) => s * x;
      // pale air pipes that bend down from the roof, one ahead of the launchers, two behind
      for (const z of [0.2, 1.44]) pipe(0.033, BUFF, [X(0.06), -0.55, z], [X(0.3), -0.56, z + 0.03], [X(0.62), -0.57, z + 0.1], [X(0.86), -0.63, z + 0.12], [X(1.0), -0.78, z + 0.1], [X(1.05), -0.98, z + 0.08]);
      pipe(0.034, BUFF, [X(0.1), -0.55, -1.5], [X(0.42), -0.55, -1.5], [X(0.8), -0.57, -1.52], [X(1.0), -0.72, -1.56], [X(1.05), -0.92, -1.62]);
      for (const [x, y, z] of [[0.44, -0.565, 0.255], [0.44, -0.565, 1.495], [0.6, -0.56, -1.51]]) b.add(rod(V(X(x - 0.012), y, z), V(X(x + 0.012), y, z), 0.04, 0.04, 16), RED);
      // black bundles with gold clips along the wall and the roof, blue and pale lines
      for (let k = 0; k < 4; k++) {
        pipe(0.0095, 0.1, [X(1.045), -0.68 - k * 0.024, -1.45], [X(1.05), -0.66 - k * 0.024, -0.8], [X(1.045), -0.69 - k * 0.024, 0], [X(1.05), -0.66 - k * 0.024, 0.9], [X(1.04), -0.7 - k * 0.024, 1.8]);
        pipe(0.0095, 0.1, [X(0.448 + k * 0.022), -0.512, -1.7], [X(0.456 + k * 0.022), -0.512, -1.0], [X(0.45 + k * 0.022), -0.512, 0.1], [X(0.456 + k * 0.022), -0.513, 0.7], [X(0.45 + k * 0.022), -0.513, 1.3], [X(0.47 + k * 0.022), -0.512, 1.8]);
      }
      for (const z of [-1.1, -0.5, 0.25, 0.75, 1.3]) box(X(1.04), -0.71, z, 0.03, 0.11, 0.018, GOLD, 0.003);
      for (const z of [-1.55, 0.02, 0.3, 0.85, 1.35]) box(X(0.485), -0.515, z, 0.1, 0.03, 0.018, GOLD, 0.003);
      for (let k = 0; k < 2; k++) pipe(0.0075, k ? BLUE : 1.1, [X(0.985), -0.52 - k * 0.02, -1.3], [X(0.99), -0.52 - k * 0.02, -0.6], [X(0.98), -0.52 - k * 0.02, 0.4], [X(0.985), -0.52 - k * 0.02, 1.7]);
      // what is packed between the frames: rows of dark units with their unions, short hoses from one to the next, red and bright fittings
      const seed = (k: number) => { const q = Math.sin(k * 12.9898 + 4.1) * 43758.5453; return q - Math.floor(q); };
      for (let k = 0; k < 34; k++) {
        const z = -1.62 + Math.floor(k / 4) * 0.36 + seed(k) * 0.16, x = 0.1 + (k % 4) * 0.235 + seed(k + 50) * 0.09, w = 0.05 + seed(k + 90) * 0.08, l = 0.06 + seed(k + 130) * 0.12, h = 0.035 + seed(k + 170) * 0.05, y = along([[-1.8, -0.545], [-1.6, -0.505], [-1.4, -0.5]])(z);
        // (nothing where a stowed missile's fins reach up to: they stand at 45 degrees, wings amidships and fins at the tail)
        const fins = ([[0.22, -0.5], [0.485, -0.85], [0.75, -0.5]] as const).some(([c, m]) => Math.abs(x - c) + w / 2 > 0.11 && Math.abs(x - c) - w / 2 < 0.23 && ([[-0.4, 0.15], [1.4, 1.85]] as const).some(([p, q]) => z + 0.3 > m + p && z - l / 2 < m + q));
        if (z > 1.3 || fins) continue;
        box(X(x), y - h / 2, z, w, h, l, [0.16, 0.3, 0.12, 0.75, 0.22][k % 5]);
        b.add(rod(V(X(x), y - h, z), V(X(x), y - h - 0.016, z), 0.012, 0.01, 10), k % 3 ? 0.65 : RED);
        pipe(0.007, k % 4 === 1 ? RED : k % 4 === 2 ? 0.9 : 0.12, [X(x + w * 0.4), y - 0.02, z], [X(x + 0.07), y - 0.055 - seed(k + 210) * 0.03, z + 0.07], [X(x + 0.05 - seed(k + 250) * 0.12), y - 0.05, z + 0.17], [X(x + 0.02), y - 0.015, z + 0.26]);
      }
      // stringers along the wall, boxes, valves, a bottle
      for (const y of [-0.62, -0.98]) box(X(1.066), y, 0.0, 0.012, 0.016, 3.6, 0.95, 0.003);
      for (const [x, y, z, w, h, l, t] of [[0.92, -0.56, -1.15, 0.12, 0.1, 0.22, 1.08], [1.0, -0.88, -1.0, 0.07, 0.14, 0.24, 1.08], [1.01, -0.9, 0.45, 0.06, 0.12, 0.2, 0.4], [0.22, -0.56, 0.5, 0.16, 0.1, 0.2, 1.05], [0.52, -0.55, 0.48, 0.12, 0.08, 0.16, 0.35], [0.8, -0.56, 0.52, 0.14, 0.1, 0.22, 1.08], [0.22, -0.555, 1.05, 0.13, 0.1, 0.22, 1.02], [0.485, -0.55, 1.15, 0.08, 0.09, 0.18, 0.9], [0.24, -0.555, -1.25, 0.13, 0.1, 0.16, 0.4], [0.95, -0.6, -1.72, 0.12, 0.08, 0.12, 1.05]] as const) box(X(x), y, z, w, h, l, t);
      b.add(rod(V(X(0.75), -0.555, 0.92), V(X(0.75), -0.555, 1.24), 0.045, 0.045, 22), BUFF);
      for (const e of [0.98, 1.18]) b.add(rod(V(X(0.75), -0.555, e - 0.012), V(X(0.75), -0.555, e + 0.012), 0.049, 0.049, 22), 0.3);
      for (const [x, y, z] of [[0.35, -0.57, -1.05], [0.88, -0.56, -0.75], [0.36, -0.57, 0.42]]) { b.add(rod(V(X(x), y + 0.05, z), V(X(x), y - 0.03, z), 0.03, 0.03, 16), 0.25); b.add(rod(V(X(x), y - 0.03, z), V(X(x), y - 0.045, z), 0.018, 0.018, 6), GOLD); }
    }
    v.addBayCavity(sealed(b.build(-1.05, -0.5)), bayMat, 'main');
  }

  // ---------------------------------------------------------------------------
  // the side bays
  // ---------------------------------------------------------------------------
  for (const s of [-1, 1] as const) {
    const bay = s < 0 ? 'left' : 'right', X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], zs = [-2.42, -1.6, -0.78, 0.04, 0.84];
    const rows = (x0: number, x1: number) => zs.slice(1).map((b, i) => round([P(zs[i] + 0.04, x0), P(b - 0.04, x0), P(b - 0.04, x1), P(zs[i] + 0.04, x1)], 0.03)), fine: [number, number, number] = [1.3, 1.85, 0.04];
    const low = door(s, SIDE_LOW, -0.3, 1.362, -76, bay, rows(1.41, 1.515), fine), up = door(s, SIDE_UP, -0.3, 1.798, 96, bay, rows(1.645, 1.755), fine);
    for (const [d, x0, x1, xm] of [[low, 1.364, 1.52, 1.45], [up, 1.796, 1.64, 1.71]] as const) {
      const q = (z: number, x: number, h: number) => { const f = d.face(z, X(x)); return f.p.addScaledVector(f.n, h); }, g: THREE.BufferGeometry[] = [];
      for (const z of [-2.36, ...zs.slice(1, -1), 0.78]) g.push(limb([q(z, x1, 0.018), q(z, xm, 0.032), q(z, x0 + (xm - x0) * 0.35, 0.034), q(z, x0, 0.012)], [0.009, 0.013, 0.0135, 0.011], 10), strip(press(d.face, slabZ(z - 0.018, z + 0.018, Math.min(X(x0 + (xm - x0) * 0.2), X(x1)), Math.max(X(x0 + (xm - x0) * 0.2), X(x1))), [], 0.026, 0, fine)));
      g.push(rod(q(-2.4, x0 + (xm - x0) * 0.42, 0.036), q(0.82, x0 + (xm - x0) * 0.42, 0.036), 0.0125, 0.0125, 12));
      d.put(g, white, true);
      d.put(bolts(d.face, range(26).map((i): P2 => [-2.4 + i * 0.129, X(x1 < x0 ? 1.627 : 1.533)]), 0.0042, 0.023), steel, true);
    }

    const b = new Bay(), Z0 = -2.61, Z1 = 1.04, A = 1.35, B = 1.812, mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    // (its inner wall stands off the duct, which comes in from the lip beside it)
    const lowIn = along([[Z0, 1.44], [-2.3, 1.37], [-2.0, 1.28], [-1.6, 1.2], [Z1, 1.19]]), highIn = along([[Z0, 1.58], [-2.4, 1.52], [-2.0, 1.38], [-1.6, 1.28], [-1.1, 1.2], [Z1, 1.2]]);
    const right = (z: number): P2[] => { const a = Math.min(lowIn(z), A + 0.05), y = belly(A, z); return [foot(A, z), [A - 0.012, y + 0.035], [Math.min(a, A - 0.02), y + 0.13], [lowIn(z), -0.66], [highIn(z), -0.35], [highIn(z) + 0.05, -0.29], [1.7, -0.285], [B - 0.02, -0.31], [B + 0.012, belly(B, z) + 0.03], foot(B, z)]; };
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(2, -1));
    b.add(trough(sec, [Z0, -2.4, -2.2, -2.0, -1.8, -1.6, -1.1, -0.5, 0, 0.5, Z1]), 0.84);
    for (const z of [Z0, Z1]) b.add(bulkhead(sec(z), mir(ACROSS.map((t): P2 => foot(A + (B - A) * t, z, 0.002))), z), 0.95);
    const mouth: P2[] = [[1.36, -2.46], [1.58, -2.57], [1.8, -2.46], [1.8, 0.86], [1.66, 0.98], [1.58, 0.9], [1.47, 1.0], [1.36, 0.92]], X2 = (p: P2[]): P2[] => p.map(([x, z]): P2 => [X(x), z]);
    b.add(strip(lip(X2([[A - 0.01, Z0 - 0.01], [B + 0.01, Z0 - 0.01], [B + 0.01, Z1 + 0.01], [A - 0.01, Z1 + 0.01]]), X2(grow(mouth, -0.004)))), 1.1);
    for (const [z, w, dp, t] of [[-2.2, 0.02, 0.025, 0.95], [-1.6, 0.03, 0.04, 1.1], [-1.05, 0.02, 0.025, 0.95], [-0.5, 0.03, 0.04, 1.1], [0.05, 0.02, 0.025, 0.95], [0.55, 0.03, 0.04, 1.1]] as const) b.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.08) => b.add(roundBox(w, h, l, Math.min(0.01, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => b.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 7, 30), t);
    for (let k = 0; k < 3; k++) pipe(0.0085, 0.1, [1.42 - k * 0.02, -0.7, -2.2], [1.23, -0.62 + k * 0.022, -1.5], [1.215, -0.6 + k * 0.022, -0.6], [1.22, -0.62 + k * 0.022, 0.3], [1.215, -0.6 + k * 0.022, 0.98]);
    for (let k = 0; k < 2; k++) pipe(0.0075, k ? [0.16, 0.34, 0.72] : 1.1, [1.62, -0.305 - k * 0.02, -2.4], [1.56, -0.305 - k * 0.02, -1.4], [1.52, -0.305 - k * 0.02, 0], [1.54, -0.305 - k * 0.02, 0.98]);
    for (const z of [-1.3, -0.75, -0.2, 0.35]) box(1.215, -0.58, z, 0.03, 0.09, 0.016, [0.62, 0.48, 0.16]);
    // the launcher's two swinging arms at rest along the inner wall, its beam, boxes
    box(1.225, -0.44, -0.7, 0.05, 0.075, 1.7, 1.12);
    for (const z of [-1.15, -0.25]) { b.add(rod(V(X(1.24), -0.46, z - 0.05), V(X(1.24), -0.46, z + 0.05), 0.034, 0.034, 18), 0.4); }
    for (const [x, y, z, w, h, l, t] of [[1.24, -0.8, -1.2, 0.08, 0.11, 0.22, 1.05], [1.24, -0.8, -0.4, 0.08, 0.1, 0.16, 0.35], [1.24, -0.8, 0.5, 0.08, 0.11, 0.24, 1.05], [1.6, -0.32, 0.72, 0.16, 0.06, 0.2, 1], [1.25, -0.42, 0.95, 0.09, 0.14, 0.12, 0.4]] as const) box(x, y, z, w, h, l, t);
    v.addBayCavity(sealed(b.build(-0.95, -0.3)), bayMat, bay);
  }
}
