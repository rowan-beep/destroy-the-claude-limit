// The J-20's three weapon bays: openings cut in the skin along the doors' outlines, the doors made of the very skin that was cut out,
// and what is behind them.
// - The main bay under the ducts: a door a side in two panels, the outer one hung on the bay's outer edge, the inner one folded flat on it;
//   both ends of the bay saw-toothed, with slanted plates behind the teeth; a beam down the middle; four long missiles side by side.
// - A bay in each side of the body: one long door that swings up, pointed at both ends, a missile on a rail with three bent arms that turns out
//   from under it. Once it is out the door shuts again over the arms, which come out through three small flaps along its lower edge.
// Outlines and places were measured on emperornie's photograph from below with the bays open (Wikimedia Commons, CC BY-SA 2.0) and on
// photographs of jets with a missile shown on the side bay's rail.
// GUESS: how far the side doors and their flaps open; where in the bay the arms turn (racks.ts, swingRail); how deep the bays are (the ducts lie right over them); what the small boxes are.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, join, strip, rod, tube, roundBox, modelDensity } from './kit';
import { frame } from './f15exBays';
import { Bay, trough, bulkhead, type Face, type Tint } from './f16Gear';
import { limb, mirrorPlan } from './fa18Gear';
import { along, grow, inside, round } from './f35aGear';
import { bolts } from './typhoonGear';
import { gusset } from './gripenGear';
import { SWING_ARMS } from './racks';
import { sheet, skinX } from './j20Shape';
import { belly, eased, finer, foot, inward, lip, piece, sealed, ON } from './j20Gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// The doors' outlines from below, [x, z], right side: a tooth a panel at each end.
/** where the main doors fold, where they are hung */
const FOLD = 0.56, EDGE = 1.12;
export const BAY_OUT: P2[] = [[FOLD, -3.3], [0.84, -3.58], [EDGE, -3.3], [EDGE, 1.4], [0.84, 1.65], [FOLD, 1.4]];
export const BAY_IN: P2[] = [[0, -3.3], [0.28, -3.58], [FOLD, -3.3], [FOLD, 1.4], [0.28, 1.65], [0, 1.4]];
/** the side door on the wall, [z, y] */
export const WALL: P2[] = [[-3.36, -0.07], [-0.3, -0.12], [-0.2, -0.23], [-0.4, -0.575], [-3.3, -0.52], [-3.46, -0.27]];
/** the flaps under it that the rail's arms go through, [z, y]: six-sided, half on the door's lower edge and half below it */
export const FLAPS: P2[][] = ([[-2.17, -1.97, -0.515], [-1.4, -1.13, -0.52], [-0.7, -0.33, -0.53]] as const).map(([a, b, y]) => [[a - 0.06, y], [a, y + 0.075], [b, y + 0.075], [b + 0.05, y], [b - 0.01, y - 0.075], [a + 0.03, y - 0.075]]);
/** The wall's opening: the door with the flaps' upper halves cut out of its lower edge, or (`all`) with their lower halves added to it. */
function outline(all: boolean): P2[] {
  const out: P2[] = WALL.slice(0, 3), [A, B] = [WALL[3], WALL[4]], k = (B[1] - A[1]) / (B[0] - A[0]);
  // (where a slanted side of a flap meets the edge)
  const meet = ([z, y]: P2, [z1, y1]: P2): P2 => { const t = (y - A[1] - k * (z - A[0])) / (k * (z1 - z) - (y1 - y)); return [z + (z1 - z) * t, y + (y1 - y) * t]; };
  for (const [front, topF, topA, aft, lowA, lowF] of [...FLAPS].reverse()) {
    // (the last one takes in the door's own corner)
    const corner = aft[0] > A[0];
    if (all) out.push(...(corner ? [topA, aft] : [meet(aft, lowA)]), lowA, lowF, meet(front, lowF));
    else out.push(...(corner ? [] : [meet(aft, lowA), aft]), topA, topF, front, meet(front, lowF));
  }
  return [...out, ...WALL.slice(4)];
}
let wall: P2[] | undefined;
/** straight on the wall is not straight from below: points along the way */
const onWall = (p: P2[], d = 0.17): P2[] => finer(p, d).map(([z, y]): P2 => [skinX(y, z), z]);
export const sideDoor = (): P2[] => (wall ??= onWall(outline(false)));

export function buildBaysJ20(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy leaves out the gear, the bays and their doors: its belly stays whole)
  if (modelDensity() < 1) return;
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const white = std(0xc3c5c2, 0.45, 0.1), rib = std(0xc3c2b8, 0.5, 0.06, { vertexColors: true }), steel = std(0x7c8182, 0.45, 0.5);
  const bayMat = std(0xb9b8ae, 0.72, 0.05, { vertexColors: true, side: THREE.DoubleSide });
  type Hung = { pivot: THREE.Object3D; face: Face; hinge: THREE.Vector3; put: (gs: THREE.BufferGeometry[], m: THREE.Material, detail?: boolean) => void };
  /** a door cut along `plan`, hung on the line from a to b (right side), with its lining `deep` */
  const door = (s: number, plan: P2[], top: number, a: THREE.Vector3, b: THREE.Vector3, open: number, bay: 'main' | 'left' | 'right', dishes: P2[][], deep: P2, bend?: [number, number, number], edge = 0.03): Hung => {
    const mp = mirrorPlan(s, plan), hinge = a.clone().lerp(b, 0.5), axis = b.clone().sub(a).normalize();
    hinge.x *= s;
    axis.set(axis.x, axis.y * s, axis.z * s);
    const skin = piece(v, paint, mp, top), under = bay === 'main' ? 0 : 0.004, face: Face = (z, x) => { const n = inward(x, z); return { p: V(x, eased(x, z), z).sub(hinge).addScaledVector(n, under), n }; }, panel = grow(plan, -edge).map(([x, z]): P2 => [z, s * x]);
    const lined = inside(skin, mp, hinge, face, panel, dishes.map((d) => finer(d, 0.05)), ON, bend, deep);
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
  const zs = [-3.24, -2.62, -2.0, -1.38, -0.76, -0.14, 0.48, 1.1];
  for (const s of [-1, 1] as const) {
    const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], at = (x: number, z: number, up: number) => V(x, belly(x, z) + up, z);
    const rows = (x0: number, x1: number) => zs.slice(1).map((b, i) => round([P(zs[i] + 0.05, x0), P(b - 0.05, x0), P(b - 0.05, x1), P(zs[i] + 0.05, x1)], 0.04));
    const out = door(s, BAY_OUT, -0.7, at(EDGE + 0.004, -3.2, 0.004), at(EDGE + 0.004, 1.3, 0.004), 143, 'main', rows(0.64, 0.92), [0.12, 0.07]);
    const inn = door(s, BAY_IN, -0.7, at(FOLD, -3.2, 0.036), at(FOLD, 1.3, 0.036), -175, 'main', rows(0.07, 0.48), [0.12, 0.07]);
    // (the inner panel hangs on the outer one)
    inn.pivot.position.sub(out.pivot.position);
    out.pivot.add(inn.pivot);
    // the outer panel: bright arms to the bay's edge in pairs, small lugs between them, bolts along both edges
    const g: THREE.BufferGeometry[] = [], q = (z: number, x: number, up: number) => { const f = out.face(z, X(x)); return f.p.addScaledVector(f.n, up); };
    for (const z of zs.slice(1, -1).flatMap((c) => [c - 0.045, c + 0.045])) g.push(limb([q(z, 0.95, 0.018), q(z, 1.0, 0.032), q(z, 1.06, 0.036), q(z, 1.115, 0.012)], [0.01, 0.015, 0.0165, 0.012], 10));
    for (const z of zs.slice(1, -1)) g.push(rod(q(z - 0.085, 1.112, 0.014), q(z + 0.085, 1.112, 0.014), 0.013, 0.013, 14), strip(roundBox(0.09, 0.018, 0.15, 0.005).translate(q(z, 0.99, 0.016).x, q(z, 0.99, 0.016).y, z - out.hinge.z)));
    for (const z of zs.slice(1).map((b, i) => (b + zs[i]) / 2)) g.push(limb([q(z, 1.02, 0.014), q(z, 1.06, 0.026), q(z, 1.105, 0.012)], [0.008, 0.011, 0.009], 8));
    out.put(g, white, true);
    out.put(bolts(out.face, range(36).map((i): P2 => [-3.2 + i * 0.128, X(0.965)]), 0.005, 0.024), steel, true);
    // the inner panel: lugs along the fold, the bright bolts of its free edge
    const f2 = (z: number, x: number, up: number) => { const f = inn.face(z, X(x)); return f.p.addScaledVector(f.n, up); };
    inn.put(zs.slice(0, -1).flatMap((z) => [z + 0.14, z + 0.48]).map((z) => limb([f2(z, 0.49, 0.014), f2(z, 0.53, 0.024), f2(z, 0.553, 0.026)], [0.01, 0.012, 0.01], 10)), white, true);
    inn.put(bolts(inn.face, range(36).map((i): P2 => [-3.2 + i * 0.128, X(0.045)]), 0.005, 0.024), steel, true);
  }

  // ---------------------------------------------------------------------------
  // the main bay
  // ---------------------------------------------------------------------------
  {
    const b = new Bay(), Z0 = -3.2, Z1 = 1.05, W = EDGE + 0.008, roof = -0.43;
    const tri = (x: number) => { const f = (Math.abs(x) / FOLD) % 1; return 1 - Math.abs(2 * f - 1); }, ahead = (x: number) => -3.31 - 0.28 * tri(x), aft = (x: number) => 1.41 + 0.25 * tri(x);
    const half = (z: number): P2[] => [foot(W, z), [W + 0.008, belly(W, z) + 0.04], [W + 0.008, roof - 0.06], [W - 0.04, roof], [0.84, roof], [0.56, roof], [0.28, roof]];
    const sec = (z: number): P2[] => { const h = half(z); return [...h.map(([x, y]): P2 => [-x, y]), [0, roof], ...[...h].reverse()]; }, upper = (z: number) => sec(z).slice(1, -1);
    b.add(trough(sec, [Z0, -2.7, -2.2, -1.7, -1.2, -0.7, -0.2, 0.3, 0.7, Z1]), 0.62);
    // both ends: a slanted plate from the wall down to the opening's teeth, folded along every tooth, its sides closed
    const xs = range(17).map((i) => (i / 8 - 1) * EDGE), ramp = (z: number, y: number, end: (x: number) => number) => {
      const row = xs.map((x) => [[x, y, z], [x, belly(x, end(x)) + 0.004, end(x)]]);
      b.add(strip(sheet((end(0) > 0 ? [...row].reverse() : row) as [number, number, number][][])), end(0) > 0 ? 1.45 : 1.1);
      for (const s of [-1, 1]) b.add(gusset([V(s * W, y, z), V(s * W, belly(W, end(EDGE)) + 0.004, end(EDGE)), V(s * W, belly(W, z) + 0.004, z)], 0.004, 0), 0.8);
      // (its folds' ribs, a row of bolts along the teeth)
      for (let i = 1; i < 16; i++) { const x = xs[i], p = V(x, y, z), q = V(x, belly(x, end(x)) + 0.012, end(x)); if (i % 2 === 0) b.add(rod(p.clone().lerp(q, 0.06), p.clone().lerp(q, 0.93), 0.006, 0.006, 6), 0.8); }
      for (let i = 0; i < 44; i++) { const x = (i / 43 - 0.5) * 2.16, m = V(x, y, z).lerp(V(x, belly(x, end(x)), end(x)), 0.9); b.add(rod(m, m.clone().add(V(0, -0.009, 0)), 0.0045, 0.004, 6), 0.5); }
    };
    ramp(Z0, -0.52, ahead);
    ramp(Z1, -0.61, aft);
    for (const [z, y] of [[Z0, -0.52], [Z1, -0.61]] as const) b.add(gusset([V(-W, y, z), V(W, y, z), V(W, roof, z), V(-W, roof, z)], 0.004, 0), 0.7);
    // the pale plate across the front with its ribs, the yellow teeth ahead of it
    for (const s of [-1, 1]) {
      const on = (x: number, t: number, up = 0.008) => V(s * x, -0.52, Z0).lerp(V(s * x, belly(x, ahead(x)), ahead(x)), t).add(V(0, -up, up));
      b.add(gusset([on(0.06, 0.42), on(1.08, 0.42), on(1.08, 0.56), on(0.06, 0.56)], 0.006, 0), 1.18);
      for (const x of [0.2, 0.42, 0.64, 0.86, 1.04]) b.add(limb([on(x, 0.08), on(x, 0.42)], [0.01, 0.01], 8), 1.1);
      for (const x of [0.28, 0.84]) b.add(gusset([on(x - 0.13, 0.66, 0.012), on(x + 0.13, 0.66, 0.012), on(x, 0.93, 0.012)], 0.004, 0), [1.1, 0.86, 0.32]);
    }
    const right: P2[] = [[0, -3.3], [0.28, -3.58], [FOLD, -3.3], [0.84, -3.58], [EDGE, -3.3], [EDGE, 1.4], [0.84, 1.65], [FOLD, 1.4], [0.28, 1.65], [0, 1.4]];
    const whole: P2[] = [...right, ...right.slice(1, -1).reverse().map(([x, z]): P2 => [-x, z])];
    b.add(strip(lip(grow(whole, 0.004), grow(whole, -0.004))), 1.1);
    for (let z = -3.05, i = 0; z < 0.95; z += 0.21, i++) b.add(frame(upper(z), z, i % 3 === 1 ? 0.06 : 0.032, i % 3 === 1 ? 0.03 : 0.018), i % 3 === 1 ? 1.0 : 0.8);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.08, r = 0.012) => b.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => b.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 7, 32), t);
    const BUFF: Tint = [0.95, 0.92, 0.82], RED: Tint = [0.5, 0.12, 0.1], GOLD: Tint = [0.62, 0.48, 0.16], BLUE: Tint = [0.16, 0.34, 0.72];
    // the beam down the middle: a web, the pale flange the doors shut against, the fittings on it
    box(0, -0.66, -1.1, 0.026, 0.46, 4.2, 0.62, 0.004);
    box(0, -0.876, -1.1, 0.09, 0.022, 4.3, 0.92, 0.006);
    for (let z = -3.0; z < 0.9; z += 0.21) for (const e of [-1, 1]) box(e * 0.026, -0.66, z, 0.026, 0.4, 0.014, 0.75, 0.003);
    for (const z of [-2.55, -1.75, -0.95, -0.15, 0.6]) { box(0, -0.872, z, 0.13, 0.04, 0.11, 1.05, 0.01); b.add(rod(V(-0.085, -0.872, z), V(0.085, -0.872, z), 0.014, 0.014, 12), 0.5); }
    // the dark tube across the bay ahead of the rear plates
    b.add(rod(V(-W + 0.03, -0.66, 1.014), V(W - 0.03, -0.66, 1.014), 0.03, 0.03, 20), 0.14);
    for (const x of [-0.95, -0.55, -0.1, 0.1, 0.55, 0.95]) box(x, -0.63, 1.02, 0.045, 0.09, 0.05, 0.9);
    for (const s of [-1, 1]) {
      const X = (x: number) => s * x;
      // two launchers: a white case each with its dark face and fittings
      for (const x of [0.3, 0.8]) {
        const y = -0.505, q = s * x, z = -1.05;
        box(q, y, z, 0.105, 0.085, 1.3, 1.12);
        for (const e of [-0.66, 0.66]) box(q, y + 0.01, z + e, 0.125, 0.075, 0.07, 1.05);
        for (const [dz, w, l, t] of [[-0.48, 0.07, 0.1, 0.12], [-0.3, 0.05, 0.06, 0.1], [-0.12, 0.078, 0.07, 0.35], [0.08, 0.075, 0.14, 0.14], [0.27, 0.04, 0.05, 0.12], [0.45, 0.08, 0.06, 0.2]] as const) box(q, y - 0.043, z + dz, w, 0.008, l, t, 0.002);
        for (const e of [-1, 1]) { box(q + e * 0.056, y - 0.01, z, 0.01, 0.026, 1.1, 0.16, 0.003); for (const dz of [-0.36, 0.02, 0.38]) box(q + e * 0.062, y + 0.014, z + dz, 0.022, 0.045, 0.07, 0.3, 0.004); }
        for (const e of [-0.4, 0.4]) box(q, -0.445, z + e, 0.075, 0.04, 0.12, 0.55);
      }
      // a pale air pipe that bends down the wall, black bundles with gold clips along the wall and the roof, blue and pale lines
      pipe(0.03, BUFF, [X(0.1), -0.475, -2.45], [X(0.42), -0.475, -2.45], [X(0.86), -0.48, -2.47], [X(1.05), -0.56, -2.5], [X(1.09), -0.82, -2.54]);
      pipe(0.03, BUFF, [X(0.1), -0.475, 0.52], [X(0.42), -0.475, 0.52], [X(0.86), -0.48, 0.54], [X(1.05), -0.56, 0.57], [X(1.09), -0.82, 0.61]);
      for (const z of [-2.45, 0.52]) b.add(rod(V(X(0.548), -0.476, z), V(X(0.572), -0.476, z), 0.036, 0.036, 16), RED);
      for (let k = 0; k < 4; k++) {
        pipe(0.0095, 0.1, [X(1.112), -0.58 - k * 0.024, -3.15], [X(1.116), -0.56 - k * 0.024, -2.2], [X(1.112), -0.59 - k * 0.024, -1.0], [X(1.116), -0.56 - k * 0.024, 0.1], [X(1.112), -0.59 - k * 0.024, 0.95]);
        pipe(0.0095, 0.1, [X(0.5 + k * 0.022), -0.443, -3.1], [X(0.51 + k * 0.022), -0.443, -2.0], [X(0.5 + k * 0.022), -0.443, -0.8], [X(0.51 + k * 0.022), -0.443, 0.2], [X(0.5 + k * 0.022), -0.443, 0.95]);
      }
      for (const z of [-2.9, -2.1, -1.4, -0.7, 0.0, 0.72]) { box(X(1.108), -0.61, z, 0.03, 0.11, 0.018, GOLD, 0.003); box(X(0.54), -0.446, z, 0.1, 0.03, 0.018, GOLD, 0.003); }
      for (let k = 0; k < 2; k++) pipe(0.0075, k ? BLUE : 1.1, [X(1.02), -0.452 - k * 0.02, -3.1], [X(1.03), -0.452 - k * 0.02, -2.0], [X(1.02), -0.452 - k * 0.02, -0.4], [X(1.03), -0.452 - k * 0.02, 0.95]);
      // what is packed between the frames: rows of dark units with their unions, short hoses from one to the next
      const seed = (k: number) => { const q = Math.sin(k * 12.9898 + 4.1) * 43758.5453; return q - Math.floor(q); };
      for (let k = 0; k < 40; k++) {
        const z = -3.0 + Math.floor(k / 4) * 0.4 + seed(k) * 0.16, x = 0.12 + (k % 4) * 0.25 + seed(k + 50) * 0.08, w = 0.05 + seed(k + 90) * 0.08, l = 0.06 + seed(k + 130) * 0.12, h = 0.03 + seed(k + 170) * 0.035;
        // (nothing where the launchers hang or a stowed missile's fins reach up to)
        if (z > 0.75 || [0.3, 0.8].some((c) => Math.abs(x - c) < (Math.abs(z + 1.05) < 0.8 ? 0.13 : 0.2) + w / 2 && (Math.abs(z + 1.05) < 0.8 || z > 0.1))) continue;
        box(X(x), roof - h / 2, z, w, h, l, [0.16, 0.3, 0.12, 0.75, 0.22][k % 5]);
        b.add(rod(V(X(x), roof - h, z), V(X(x), roof - h - 0.014, z), 0.012, 0.01, 10), k % 3 ? 0.65 : RED);
        pipe(0.007, k % 4 === 1 ? RED : k % 4 === 2 ? 0.9 : 0.12, [X(x + w * 0.4), roof - 0.02, z], [X(x + 0.05), roof - 0.045, z + 0.07], [X(x + 0.04 - seed(k + 250) * 0.09), roof - 0.045, z + 0.17], [X(x + 0.02), roof - 0.012, z + 0.26]);
      }
      // the pale beam the doors hang on, a big fitting at each hinge, small ones between
      box(X(1.108), -0.835, -0.95, 0.03, 0.1, 4.2, 1.45, 0.008);
      for (const z of zs.slice(1, -1)) { box(X(1.085), -0.83, z, 0.05, 0.11, 0.15, 1.5); for (const e of [-0.045, 0.045]) b.add(rod(V(X(1.055), -0.845, z + e), V(X(1.066), -0.845, z + e), 0.014, 0.014, 10), 0.35); }
      for (const z of zs.slice(1).map((c, i) => (c + zs[i]) / 2)) box(X(1.088), -0.835, z, 0.04, 0.09, 0.04, 1.4);
      for (const y of [-0.52, -0.72]) box(X(1.13), y, -1.1, 0.012, 0.016, 4.1, 0.9, 0.003);
      for (const [x, y, z, w, h, l, t] of [[1.08, -0.72, -2.1, 0.07, 0.14, 0.24, 1.08], [1.08, -0.72, -0.35, 0.07, 0.14, 0.2, 0.4], [1.08, -0.7, 0.3, 0.06, 0.12, 0.2, 1.05], [0.55, -0.47, -2.75, 0.14, 0.07, 0.2, 1.05], [0.1, -0.47, -2.7, 0.1, 0.07, 0.16, 0.35], [0.98, -0.47, -2.8, 0.14, 0.07, 0.18, 1.02]] as const) box(X(x), y, z, w, h, l, t);
    }
    v.addBayCavity(sealed(b.build(-0.92, -0.43)), bayMat, 'main');
  }

  // ---------------------------------------------------------------------------
  // the side bays
  // ---------------------------------------------------------------------------
  for (const s of [-1, 1] as const) {
    const bay = s < 0 ? 'left' : 'right', X = (x: number) => s * x, plan = sideDoor(), at = (z: number, y: number): P2 => [z, X(skinX(y, z))], fine: [number, number, number] = [1.4, 1.84, 0.035];
    const cells = [-3.3, -2.7, -2.1, -1.5, -0.9, -0.34], rows = (y0: number, y1: number) => cells.slice(1).map((b, i) => round([at(cells[i] + 0.05, y0), at(b - 0.05, y0), at(b - 0.05, y1), at(cells[i] + 0.05, y1)], 0.035));
    const a = V(plan[0][0] + 0.004, -0.07, -3.36), e = V(skinX(-0.12, -0.3) + 0.004, -0.12, -0.3), clear = (z: number) => !FLAPS.some((h) => z > h[0][0] - 0.05 && z < h[3][0] + 0.05);
    const low2 = [[-3.25, -2.8], [-2.73, -2.31], [-1.85, -1.53], [-1.0, -0.84]].map(([p, q]) => round([at(p, -0.49), at(q, -0.49), at(q, -0.37), at(p, -0.37)], 0.035));
    const d = door(s, plan, 0.1, a, e, 120, bay, [...rows(-0.31, -0.17), ...low2], [0.09, 0.05], fine);
    Object.assign(v.bayDoors[v.bayDoors.length - 1], { done: 0.33, shut: 0.68 });
    const q = (z: number, y: number, h: number) => { const f = d.face(z, X(skinX(y, z))); return f.p.addScaledVector(f.n, h); }, top = (z: number) => -0.07 - 0.05 * ((z + 3.36) / 3.06);
    d.put([...[-3.0, -2.4, -1.8, -1.2, -0.6].flatMap((z) => [limb([q(z, clear(z) ? -0.46 : -0.4, 0.014), q(z, -0.36, 0.028), q(z, -0.24, 0.03), q(z, top(z) - 0.025, 0.02)], [0.009, 0.0125, 0.0135, 0.011], 10), rod(q(z - 0.03, top(z) - 0.025, 0.02), q(z + 0.03, top(z) - 0.025, 0.02), 0.011, 0.011, 12)]), rod(q(-3.2, -0.335, 0.03), q(-0.4, -0.355, 0.03), 0.0115, 0.0115, 12)], white, true);
    d.put(bolts(d.face, range(24).map((i) => -3.24 + i * 0.125).filter(clear).map((z): P2 => at(z, -0.5 - (z + 3.24) * 0.024)), 0.0042, 0.023), steel, true);
    // the three flaps, hung on their lower edges: they stay open while the rail is out
    for (const h of FLAPS) {
      const on = onWall(h), [p, q] = [h[5], h[4]].map(([z, y]) => V(skinX(y, z) + 0.004, y, z)), f = door(s, on, 0.1, p, q, -125, bay, [], [0.05, 0.05], fine, 0.018);
      v.bayDoors[v.bayDoors.length - 1].done = 0.3;
      f.put([h[5][0] + 0.03, h[4][0] - 0.03].map((z) => { const g = f.face(z, X(skinX(h[5][1] + 0.02, z))); return rod(g.p.clone().addScaledVector(g.n, 0.014).add(V(0, 0, -0.018)), g.p.clone().addScaledVector(g.n, 0.014).add(V(0, 0, 0.018)), 0.009, 0.009, 12); }), white, true);
    }

    const b = new Bay(), Z0 = -3.49, Z1 = -0.17, mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const low = (z: number) => skinX(-0.655, z), high = (z: number) => skinX(-0.045, z);
    // (its inner wall stands off the duct, which narrows away from it further aft)
    const inner = along([[Z0, 1.262], [-3, 1.246], [-2.5, 1.232], [-1.8, 1.2], [Z1, 1.18]]);
    const right = (z: number): P2[] => { const A = low(z), B = high(z), i = inner(z); return [foot(A, z), [A - 0.02, belly(A - 0.02, z) + 0.024], [1.34, belly(1.34, z) + 0.05], [1.24, -0.7], [i, -0.66], [i, -0.13], [i + 0.022, -0.04], [1.42, 0.005], [B - 0.07, 0.005], [B - 0.012, -0.012], foot(B, z)]; };
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(2, -2)), across = range(9).map((i) => i / 8);
    b.add(trough(sec, [Z0, -3.3, -3.0, -2.7, -2.4, -2.1, -1.8, -1.5, -1.2, -0.9, -0.6, -0.35, Z1]), 0.84);
    for (const z of [Z0, Z1]) b.add(bulkhead(sec(z), mir(across.map((t): P2 => foot(low(z) + (high(z) - low(z)) * t, z, 0.002))), z), 0.92);
    const zr = range(13).map((i) => Z0 - 0.01 + ((Z1 - Z0 + 0.02) * i) / 12);
    b.add(strip(lip([...zr.map((z): P2 => [X(low(z) - 0.004), z]), ...[...zr].reverse().map((z): P2 => [X(high(z) + 0.004), z])], grow(onWall(outline(true)), -0.004).map(([x, z]): P2 => [X(x), z]), fine)), 1.1);
    for (const [z, w, dp, t] of [[-3.15, 0.018, 0.022, 0.95], [-2.7, 0.026, 0.034, 1.08], [-2.25, 0.018, 0.022, 0.95], [-1.8, 0.026, 0.034, 1.08], [-1.35, 0.018, 0.022, 0.95], [-0.9, 0.026, 0.034, 1.08], [-0.3, 0.018, 0.022, 0.95]] as const) b.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.08) => b.add(roundBox(w, h, l, Math.min(0.01, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => b.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 7, 30), t);
    for (let k = 0; k < 3; k++) pipe(0.008, 0.1, [1.272, -0.12 - k * 0.02, -3.45], [1.244, -0.12 - k * 0.02, -2.5], [1.215, -0.12 - k * 0.02, -1.7], [1.2, -0.12 - k * 0.02, -0.9], [1.195, -0.12 - k * 0.02, -0.2]);
    for (let k = 0; k < 2; k++) pipe(0.007, k ? [0.16, 0.34, 0.72] : 1.1, [1.5 + k * 0.02, -0.008, -3.4], [1.52 + k * 0.02, -0.008, -2.4], [1.5 + k * 0.02, -0.008, -1.3], [1.52 + k * 0.02, -0.008, -0.25]);
    for (const z of [-3.0, -2.45, -1.58, -1.1, -0.65]) box(inner(z) + 0.018, -0.14, z, 0.024, 0.08, 0.016, [0.62, 0.48, 0.16]);
    // the shaft the rail's arms turn on, its bearings, the ram that turns it, boxes
    b.add(rod(V(X(1.395), -0.65, -2.32), V(X(1.395), -0.65, -0.36), 0.0125, 0.0125, 16), 0.9);
    for (const z of SWING_ARMS) for (const k of [-0.055, 0.055]) b.add(roundBox(0.04, 0.04, 0.02, 0.005).translate(X(1.38), -0.655, z + k), 1.05);
    pipe(0.019, 0.4, [1.27, -0.665, -2.95], [1.32, -0.668, -2.6]); pipe(0.01, 1.1, [1.32, -0.668, -2.62], [1.385, -0.655, -2.3]);
    for (const [x, y, z, w, h, l, t] of [[1.28, -0.665, -3.22, 0.09, 0.06, 0.2, 1.05], [1.26, -0.655, -0.31, 0.09, 0.07, 0.14, 0.35], [1.3, -0.08, -3.3, 0.06, 0.1, 0.16, 1.02]] as const) box(x, y, z, w, h, l, t);
    v.addBayCavity(sealed(b.build(-0.7, 0.0)), bayMat, bay);
  }
}
