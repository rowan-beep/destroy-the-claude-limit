// The J-20's landing gear: openings cut in the skin along the doors' outlines, the doors made of the very skin that was cut out (so they close
// flush), the bays behind them, two legs that swing out and up on pins at the body's lower corners, and the nose leg, which folds forward.
//
// Read off photographs through cameras fitted to our own body (numbers only):
// - "J-20 at China's Air Force Aviation Open Activity 20250921.jpg" and "J-20 at Changchun Air Show 20250921.jpg" (Wikimedia Commons, by the same
//   photographer, CC BY-SA 4.0): the main leg's open-work brace with its clevis and tube, the fork on the cylinder it holds, the door with its rod,
//   the nose door on the right side with its two pointed ends, the swallow-tailed plate that hangs on the jack, the pair of oval lights, the fork.
// - press photographs of 61622 at Zhuhai, December 2026: the main door's toothed rear edge, the torque links, where every wheel stands.
// GUESS: how the main legs fold (no picture shows one half way): the pins' places, how far the shocks are drawn in, that the doors swing wider while
// the wheels pass; how far the shocks give; what is on the bays' walls; the small parts' sizes.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, dense, modelDensity, join, strip, lathe, rod, tube, roundBox } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { ductAt, lineY, lowLine, lowY, section, skinX } from './j20Shape';
import { creased } from './f16Shape';
import { press, Bay, trough, bulkhead, bare, tint, type Door, type Face, type Tint } from './f16Gear';
import { limb, opening, mirrorPlan, slabZ } from './fa18Gear';
import { along, grow, inside, round } from './f35aGear';
import { bolts } from './typhoonGear';
import { cut, gusset, hull } from './gripenGear';
import { brake, castWheel, flange, hose as pipework, plate } from './gearDetails';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** the main leg (right side): its pin, its wheel's middle folded, how far the shock gives; the strut's line passes `top` along `down`, `z` along the jet */
const MAIN = { pin: [1.142, -0.97, 2.04], axis: [0.209, 0.361, 0.909], home: [1.072, -0.273, 1.716], stroke: 0.14, top: [1.42, -0.9], down: [0.12, -0.99277], z: 1.975, brace: [1.648, -0.115, 1.215] } as const;
/** the nose leg: its pin, its wheel's middle folded, where the jack that swings it is held */
/** a point of the slanted line the main leg swings about: [x, y] on the right side, at z */
const shaft = (z: number): P2 => { const k = (z - MAIN.pin[2]) / MAIN.axis[2]; return [MAIN.pin[0] + MAIN.axis[0] * k, MAIN.pin[1] + MAIN.axis[1] * k]; };
const NOSE = { pin: [0, -0.5, -4.8], home: [0, -0.5, -6.11], stroke: 0.14, jack: [0, -0.72, -3.72] } as const;
/** the legs as gear.ts first builds them (their wheels are where the jet's weight puts them: `gear` in specs.ts) */
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
export const WHEELS = { main: { r: 0.469, w: 0.36 }, nose: { r: 0.283, w: 0.19 } } as const;

/** the main door's outline on the body's side, [z, y] */
export const SIDE: P2[] = [[1.279, 0.02], [1.145, -0.22], [1.175, -0.33], [1.172, -0.5], [1.21, -0.65], [1.365, -0.742], [1.53, -0.805], [1.77, -0.895], [2.44, -0.91], [2.575, -0.86], [2.445, -0.71], [2.49, -0.53], [2.335, -0.4], [2.38, -0.285], [2.27, -0.088]];
let side: P2[] | null = null;
/** the same from below, [x, z], right side */
export const mainDoor = (): P2[] => (side ??= SIDE.map(([z, y]): P2 => [skinX(y, z), z]));
// The nose bay's single door, hung on its right edge, and the plate behind it, whose swallow tail takes the door's rear point.
const NW = 0.312;
export const NOSE_DOOR: P2[] = [[-NW, -6.4], [0, -6.7], [NW, -6.4], [NW, -4.87], [0.13, -4.595], [0, -4.44], [-0.13, -4.595], [-NW, -4.87]];
export const PLATE: P2[] = [[-0.13, -4.595], [0, -4.44], [0.13, -4.595], [0.13, -3.86], [0.09, -3.83], [-0.09, -3.83], [-0.13, -3.86]];

const lines = new Map<number, P2[][]>();
let drawn = NaN, across: P2[][] = [];
/** the line across the underside at j centimetres (the skin's rows are finer on the jet flown than on one far away) */
const line = (j: number): P2[] => { const k = modelDensity(); if (k !== drawn) { drawn = k; const m = lines.get(k); if (m) across = m; else lines.set(k, (across = [])); } return (across[j + 2000] ??= lowLine(j / 100)); };
const caches = new Map<number, Map<number, number>[]>();
const heights = (): Map<number, number>[] => { const k = modelDensity(); let m = caches.get(k); if (!m) caches.set(k, (m = [])); return m; };
/** the underside's height at x, z: behind the lips between two lines across it a centimetre apart, ahead of them worked out on the spot */
export function belly(x: number, z: number): number {
  // (asked millions of times, mostly for places already asked: every answer is kept, in rows under small numbers)
  const k = Math.round((z + 10) * 2e5), row = (heights()[Math.round(Math.abs(x) * 2e5)] ??= new Map());
  let y = row.get(k);
  if (y === undefined) row.set(k, (y = bellyAt(x, z)));
  return y;
}
function bellyAt(x: number, z: number): number {
  const j = Math.floor(z * 100), t = z * 100 - j, u = Math.max(0.001, Math.abs(x));
  if (z > -3.7) return lineY(line(j), u) * (1 - t) + lineY(line(j + 1), u) * t;
  return lowY(u, z);
}
/** the way in from the underside at x, z */
export const inward = (x: number, z: number, e = 0.012): THREE.Vector3 => V(-(belly(x + e, z) - belly(x - e, z)) / (2 * e), 1, -(belly(x, z + e) - belly(x, z - e)) / (2 * e)).normalize();
export const eased = (x: number, z: number): number => belly(x, z) + 0.0014;
export const ON = { belly: eased, inward };
/** an outline with points every `d` along it, so that what is drawn along it follows the skin's bends */
export const finer = (p: P2[], d = 0.035): P2[] => p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d)); return Array.from({ length: n }, (_, k): P2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
/** the plate round a bay's mouth behind the skin's edge, open inside `hole` */
export const lip = (plan: P2[], hole: P2[], bend?: [number, number, number]): THREE.BufferGeometry => press((z, x) => ({ p: V(x, belly(x, z), z), n: inward(x, z) }), grow(plan, 0.03).map(([x, z]): P2 => [z, x]), [hole.map(([x, z]): P2 => [z, x])], 0.006, 0.002, bend);
/** where a bay's wall stands on the plate round its mouth */
export const foot = (x: number, z: number, h = 0.006): P2 => { const n = inward(x, z); return [x + n.x * h, belly(x, z) + n.y * h]; };
/** steps across a bay's mouth, from its far edge back */
export const ACROSS = Array.from({ length: 35 }, (_, i) => 1 - (i + 1) / 36);

/** A piece of the outer skin: what else lay under the outline is thrown away. */
export function piece(v: AirframeVisual, paint: THREE.Material, plan: P2[], top: number): THREE.BufferGeometry {
  const g = opening(v, paint, plan, top), p = g.attributes.position, keep: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const x = Math.abs(p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    // (a cut along the edge of an earlier one leaves pieces without any area)
    const [ax, ay, az] = [1, 2].map((k) => [p.getX(i + k) - p.getX(i), p.getY(i + k) - p.getY(i), p.getZ(i + k) - p.getZ(i)]).reduce((a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
    if (y < belly(x, z) + 0.05 && ax * ax + ay * ay + az * az > 1e-16) keep.push(i, i + 1, i + 2);
  }
  const o = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute, n = a.itemSize, q = new Float32Array(keep.length * n);
    keep.forEach((k, j) => { for (let c = 0; c < n; c++) q[j * n + c] = a.array[k * n + c]; });
    o.setAttribute(name, new THREE.BufferAttribute(q, n));
  }
  return o;
}

/** a bay with a dark seal at its mouth: seen through the joints round the shut doors, its pale edge would shine */
export function sealed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < belly(p.getX(i), p.getZ(i)) + 0.0135) c.setXYZ(i, c.getX(i) * 0.3, c.getY(i) * 0.3, c.getZ(i) * 0.3);
  return g;
}

/** Doors, bays and legs, over what buildGearSet made. */
export function buildGearJ20(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy leaves out the gear, the bays and their doors: its belly stays whole)
  if (modelDensity() < 1) return;
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const white = std(0xc3c5c2, 0.45, 0.12), rib = std(0xc3c2b8, 0.55, 0.06, { vertexColors: true });
  const bayMat = std(0xb9b8ae, 0.75, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xd6dadc, 0.16, 0.95), steel = std(0x7c8182, 0.45, 0.5);
  const dark = std(0x232628, 0.6, 0.3), rubber = std(0x141516, 0.7, 0.1), led = std(0xf1f4f5, 0.18, 0.5, { side: THREE.DoubleSide }), pale = std(0xd4d5d1, 0.5, 0.05);
  const put = (to: THREE.Object3D, gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
    return o;
  };
  type Hung = Door & { face: Face; hinge: THREE.Vector3 };
  const hung: Hung[] = [];
  // (where the side turns under into the belly the lining's thickness turns over a hand's breadth, or it would crease)
  const soft = (x: number, z: number) => inward(x, z, 0.03);
  /** a door cut along `plan`, with its inner panel (outline [z, x], body frame) and that one's dishes */
  const make = (plan: P2[], top: number, hinge: THREE.Vector3, axis: THREE.Vector3, open: number, panel: P2[], dishes: P2[][] = [], cells: P2 = [0.08, 0.05], more: Partial<GearLeg> = {}): Hung => {
    const cutOut = piece(v, paint, plan, top), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, eased(x, z), z).sub(hinge), n: soft(x, z) });
    pivot.position.copy(hinge);
    pivot.name = 'gear-door';
    v.body.add(pivot);
    const edged = cutOut.clone(), en = edged.getAttribute('normal').clone(), ep = edged.getAttribute('position');
    edged.setAttribute('normal', en);
    for (let i = 0; i < en.count; i++) { const m = inward(ep.getX(i), ep.getZ(i)); en.setXYZ(i, -m.x, -m.y, -m.z); }
    const lining = put(pivot, inside(edged, plan, hinge, face, panel, dishes.map((d) => finer(d)), { belly: eased, inward: soft }, undefined, cells), rib);
    lining.castShadow = false;
    // (what faces inward at all is lit as one smooth sheet, also round the corner)
    const lp = lining.geometry.attributes.position, ln = lining.geometry.attributes.normal, q = new THREE.Vector3();
    for (let i = 0; i < lp.count; i++) { const m = soft(lp.getX(i) + hinge.x, lp.getZ(i) + hinge.z); if (q.fromBufferAttribute(ln, i).dot(m) > 0.6) ln.setXYZ(i, m.x, m.y, m.z); }
    const skin = new THREE.Mesh(cutOut.translate(-hinge.x, -hinge.y, -hinge.z), paint);
    skin.castShadow = skin.receiveShadow = true;
    skin.userData.skin = true;
    pivot.add(skin);
    const leg: GearLeg = { pivot, axis: axis.clone().normalize(), retractDeg: -open, hideWhenUp: [], door: true, flush: true, ...more }, d = { leg, skin, face, hinge };
    v.gear.push(leg);
    hung.push(d);
    return d;
  };
  /** a rod from the bay (P, body frame) to Q on a door (body frame, the door shut); it follows the door (gear.ts, doorRod) */
  const link = (d: Hung, P: THREE.Vector3, Q: THREE.Vector3, r: number, m: THREE.Material) => {
    const prof: P2[] = [[0, -0.03], [r * 1.5, -0.03], [r * 1.5, 0.03], [r * 0.8, 0.06], [r, 0.1], [r, 0.9], [r * 0.8, 0.94], [r * 1.5, 0.97], [r * 1.5, 1.03], [0, 1.03]];
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), m);
    o.castShadow = true;
    o.userData.rodAt = Q.clone().sub(d.hinge).toArray();
    o.userData.rodTo = P.toArray();
    d.leg.pivot.add(o);
    d.leg.hideWhenUp.push(o);
    doorRod(o, d.leg.pivot, v.gear);
  };
  /** a lug standing on a door's inner face at z, x with its pin `h` up along `dir`; the pin's middle (door's frame) */
  const lug = (d: Hung, z: number, x: number, h: number, dir: THREE.Vector3, q = 0.024): THREE.Vector3 => {
    const f = d.face(z, x), p = f.p.clone().addScaledVector(f.n, h), e = (k: number) => dir.clone().multiplyScalar(k);
    put(d.leg.pivot, [...[-0.02, 0.02].map((k) => limb([f.p.clone().addScaledVector(f.n, 0.016).add(e(k)), p.clone().add(e(k))], [q * 1.25, q * 0.7], 10)), rod(p.clone().add(e(-0.032)), p.clone().add(e(0.032)), q * 0.46, q * 0.46, 10)], white);
    return p;
  };
  const legs = v.gear.filter((g) => g.rig);
  const T = [0.0, 0.05, 0.1, 0.17, 0.25, 0.34, 0.43, 0.52, 0.6, 0.68, 0.76, 0.84, 0.92, 1];

  // ---------------------------------------------------------------------------
  // the main bays: in the body's sides under the wing's roots
  // ---------------------------------------------------------------------------
  const BENT: [number, number, number] = [1.18, 1.82, 0.035];
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], swap = (p: P2[]): P2[] => p.map(([x, z]): P2 => [z, X(x)]), plan = mainDoor(), at = (z: number, y: number): P2 => [z, X(skinX(y, z))];
    const Z0 = 1.09, Z1 = 2.625, A = 1.195, far = (z: number) => skinX(0.04, z);

    // the door: hung along its upper edge on two arms, its lower end turned under the body's corner
    const a = V(plan[0][0], 0.02, 1.279), b = V(plan[plan.length - 1][0], -0.088, 2.27), hinge = a.clone().lerp(b, 0.5), axis = b.clone().sub(a).normalize();
    hinge.x = X(hinge.x + 0.004);
    axis.set(axis.x, s * axis.y, s * axis.z);
    const dish = (z0: number, z1: number, y0: number, y1: number) => round([at(z0, y0), at(z1, y0), at(z1, y1), at(z0, y1)], 0.045);
    const d = make(mirrorPlan(s, plan), 0.09, hinge, axis, 53, swap(grow([[skinX(-0.075, 1.238), 1.238], ...plan.slice(1, -1), [skinX(-0.18, 2.305), 2.305]], -0.035)), [dish(1.24, 1.56, -0.3, -0.16), dish(1.64, 1.95, -0.34, -0.17), dish(1.25, 1.56, -0.6, -0.38), dish(1.64, 1.95, -0.78, -0.42), dish(2.03, 2.3, -0.78, -0.46), dish(2.03, 2.26, -0.38, -0.2)], [0.08, 0.03], { wide: 58 });
    // (its lining is thin along the hinge, where the wheel passes closest)
    { const n = inward(skinX(-0.1, 1.77), 1.77).multiply(V(s, 1, 1)), r = V(0, 0, 0); for (const c of d.leg.pivot.children) { const p = (c as THREE.Mesh).geometry?.attributes.position; if (p) for (let i = 0; i < p.count; i++) { r.fromBufferAttribute(p, i); const w = 1 - THREE.MathUtils.smoothstep(Math.sqrt(Math.max(0, r.lengthSq() - r.dot(axis) ** 2)), 0.08, 0.15), k = r.dot(n) - 0.008; if (w > 0 && k > 0) { r.addScaledVector(n, -k * w); p.setXYZ(i, r.x, r.y, r.z); } } } }
    const f = (z: number, y: number, up: number) => { const q = d.face(z, X(skinX(y, z))); return q.p.addScaledVector(q.n, up); };
    for (const z of [1.4, 2.17]) {
      const o = axis.clone().multiplyScalar((z - hinge.z) / axis.z);
      put(d.leg.pivot, [limb([f(z, -0.74, 0.016), f(z, -0.6, 0.028), f(z, -0.44, 0.032), f(z, -0.28, 0.03), f(z, -0.18, 0.026), o], [0.012, 0.017, 0.02, 0.019, 0.017, 0.014], 10), rod(o.clone().add(V(0, 0, -0.04)), o.clone().add(V(0, 0, 0.04)), 0.017, 0.017, 14)], white);
    }
    {
      const q = lug(d, 2.0, X(skinX(-0.72, 2.0)), 0.05, V(0, 0, 1), 0.024);
      link(d, V(X(1.33), -0.52, 2.235), q.add(hinge), 0.0165, white);
      // the white latch block at mid height, its bolts along the edges
      const m = f(1.32, -0.5, 0.045), k = d.face(1.32, X(skinX(-0.5, 1.32))).n, up = V(0, 1, 0).addScaledVector(k, -k.y).normalize();
      put(d.leg.pivot, [strip(new THREE.BoxGeometry(1, 1, 1).applyMatrix4(new THREE.Matrix4().makeBasis(k.clone().multiplyScalar(0.05), up.multiplyScalar(0.11), V(0, 0, 0.07))).translate(m.x, m.y, m.z)), rod(m.clone().addScaledVector(k, 0.02), m.clone().addScaledVector(k, 0.075), 0.017, 0.013, 12)], white);
      const row = (p: P2, q2: P2, n: number): P2[] => Array.from({ length: n }, (_, i): P2 => at(p[0] + ((q2[0] - p[0]) * i) / (n - 1), p[1] + ((q2[1] - p[1]) * i) / (n - 1)));
      put(d.leg.pivot, bolts(d.face, [...row([1.32, -0.052], [2.2, -0.16], 24), ...row([1.58, -0.785], [1.84, -0.872], 9), ...row([1.88, -0.878], [2.42, -0.885], 16)], 0.0036), steel, true);
    }

    // the bay itself: in to the duct, up beside it to under the wing's root (its floor climbs over the weapon bay's rear end)
    const floor = along([[Z0, -0.63], [1.7, -0.9], [Z1, -0.9]]);
    const bay = new Bay(), mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const right = (z: number): P2[] => { const B = far(z); return [foot(A, z), [A - 0.012, belly(A, z) + 0.035], [1.12, floor(z)], [0.62, floor(z)], [0.585, floor(z) + 0.05], [0.585, Math.min(-0.2, ductAt(z, -Math.PI / 2, 0.02)[1])], ...[-88, -76, -64, -52, -40, -28, -16].map((g) => { const [x, y] = ductAt(z, g * D2R, 0.014); return [Math.max(0.585, x), y] as P2; }), [0.94, 0.215], [1.2, 0.225], [1.46, 0.2], [B - 0.07, 0.13], [B - 0.012, 0.05], foot(B, z)]; };
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(2, -1));
    bay.add(trough(sec, [Z0, 1.15, 1.25, 1.4, 1.55, 1.7, 1.85, 2.0, 2.15, 2.3, 2.45, Z1]), 0.86);
    for (const z of [Z0, Z1]) bay.add(bulkhead(sec(z), mir(ACROSS.map((t): P2 => foot(A + (far(z) - A) * t, z, 0.002))), z), z < 2 ? 0.9 : 0.82);
    const zs = Array.from({ length: 9 }, (_, i) => Z1 + 0.01 + ((Z0 - Z1 - 0.02) * i) / 8);
    bay.add(strip(lip([[A - 0.01, Z0 - 0.01], [A - 0.01, Z1 + 0.01], ...zs.map((z): P2 => [far(z) + 0.004, z])].map(([x, z]): P2 => [X(x), z]), grow(plan, -0.004).map(([x, z]): P2 => [X(x), z]), BENT)), 1.1);
    for (const [z, w, dp, t] of [[1.135, 0.014, 0.018, 1], [1.45, 0.012, 0.012, 0.95], [1.72, 0.012, 0.012, 0.95], [1.98, 0.012, 0.012, 0.95], [2.24, 0.022, 0.045, 1.08], [2.44, 0.014, 0.026, 0.98]] as const) bay.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 30), t);
    const BLUE: Tint = [0.16, 0.34, 0.72], GOLD: Tint = [0.6, 0.46, 0.16];
    // the inner wall's stringers, the front and rear walls' stiffeners
    for (const y of [-0.76, -0.55, -0.34]) box(0.594, y, 2.1, 0.014, 0.018, 1.04, 0.98, 0.003);
    for (let z = 1.2; z < 2.6; z += 0.15) { const y = floor(z) + 0.05; box(0.592, (y - 0.24) / 2, z, 0.01, -0.24 - y, 0.014, 1.0, 0.003); }
    for (const [z, x0] of [[Z0 + 0.014, 0.72], [Z1 - 0.014, 0.72]] as const) for (let x = x0; x < 1.6; x += 0.16) { const y0 = x < A ? floor(z) + 0.02 : belly(x, z) + 0.04, y1 = x < 1 ? -0.12 : 0.17; box(x, (y0 + y1) / 2, z, 0.014, y1 - y0, 0.024, 1.0, 0.003); }
    // hydraulic lines, black bundles with gold clips, a pale air pipe behind the wheel
    for (let k = 0; k < 2; k++) pipe(0.0075, BLUE, [0.604, -0.42 - k * 0.028, 1.12], [0.603, -0.42 - k * 0.028, 1.7], [0.604, -0.46 - k * 0.028, 2.25], [0.7, -0.6 - k * 0.02, 2.5], [0.86, -0.84, 2.58 - k * 0.02]);
    for (let k = 0; k < 3; k++) {
      pipe(0.0085, 0.12, [0.603, -0.57 + k * 0.024, 1.12], [0.605, -0.56 + k * 0.024, 1.6], [0.603, -0.6 + k * 0.024, 2.2], [0.605, -0.57 + k * 0.024, 2.6]);
      pipe(0.0085, 0.12, [1.02 + k * 0.024, 0.205, 1.12], [1.05 + k * 0.024, 0.203, 1.5], [1.03 + k * 0.024, 0.205, 2.1], [1.06 + k * 0.024, 0.203, 2.6]);
    }
    for (const z of [1.3, 1.9, 2.36]) { box(0.598, -0.55, z, 0.03, 0.09, 0.016, GOLD, 0.003); box(1.06, 0.202, z, 0.09, 0.03, 0.016, GOLD, 0.003); }
    pipe(0.022, 1.12, [1.0, 0.17, 2.5], [1.2, 0.13, 2.53], [1.35, 0.0, 2.54], [1.36, -0.3, 2.53], [1.16, -0.6, 2.55], [0.86, -0.8, 2.55]);
    for (const y of [-0.06, -0.3]) bay.add(rod(V(X(1.35), y - 0.014, 2.535), V(X(1.355), y + 0.014, 2.535), 0.029, 0.029, 16), 0.35);
    // boxes and a bottle behind the wheel, the leg's bearings, the brace's bracket on the front wall, the door rod's on the frame
    for (const [x, y, z, w, h, l, t] of [[0.72, -0.72, 2.42, 0.2, 0.2, 0.2, 1.08], [0.93, -0.76, 2.54, 0.16, 0.18, 0.1, 0.4], [1.12, 0.05, 2.42, 0.22, 0.2, 0.22, 1.05], [0.9, -0.1, 2.45, 0.09, 0.26, 0.16, 1.0], [0.67, -0.42, 1.17, 0.12, 0.22, 0.1, 1.05]] as const) box(x, y, z, w, h, l, t, 0.014);
    bay.add(rod(V(X(1.16), -0.42, 2.33), V(X(1.16), -0.12, 2.36), 0.05, 0.05, 20), [0.75, 0.2, 0.15]);
    for (const z of [2.262, 2.478]) { const [x, y] = shaft(z); box(x - 0.012, y + 0.012, z, 0.1, 0.07, 0.042, 1.08, 0.014); if (z > 2.4) box(x - 0.2, y + 0.012, z, 0.34, 0.05, 0.028, 1.02, 0.01); }
    { const [x, y, z] = MAIN.brace; for (const e of [-0.075, 0.075]) box(x - 0.03 + e * 0.42, y + 0.02 + e, z - 0.055, 0.05, 0.02, 0.12, 1.08, 0.005); box(x - 0.07, y + 0.05, Z0 + 0.03, 0.1, 0.22, 0.05, 1.05, 0.012); }
    bay.add(limb([V(X(1.33), -0.52, 2.235), V(X(1.27), -0.42, 2.25), V(X(1.2), -0.2, 2.26)], [0.02, 0.026, 0.03], 12), 1.08);
    box(0.67, -0.56, 2.39, 0.16, 0.09, 0.06, 1.05, 0.012);
    d.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.7, 0.4)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bay
  // ---------------------------------------------------------------------------
  {
    // one door across the whole bay, hung on its right edge: two swan necks, the long torque tube along its free edge, a hose up its middle
    const ya = belly(NW - 0.004, -6.35), yb = belly(NW - 0.004, -4.9), zm = -5.635, rise = (yb - ya) / 1.45, h = V(NW - 0.004, (ya + yb) / 2 + 0.018, zm);
    const F = (z: number, x: number): P2 => [z, x], dish = (z0: number, z1: number, x0: number, x1: number) => round([F(z0, x0), F(z1, x0), F(z1, x1), F(z0, x1)], 0.045);
    const d = make(NOSE_DOOR, -0.45, h, V(0, rise, 1).normalize(), 93, grow(NOSE_DOOR, -0.032).map(([x, z]): P2 => [z, x]), [[-6.36, -6.02], [-5.94, -5.6], [-5.52, -5.18], [-5.1, -4.9]].flatMap(([a, b]) => [dish(a, b, 0.05, 0.215), dish(a, b, -0.165, -0.03)]), [0.08, 0.035]);
    const f = (z: number, x: number, up: number) => { const q = d.face(z, x); return q.p.addScaledVector(q.n, up); };
    for (const z of [-6.0, -5.62, -5.24]) {
      const o = V(0, (z - zm) * rise, z - zm);
      put(d.leg.pivot, [limb([f(z, -0.05, 0.02), f(z, 0.06, 0.034), f(z, 0.16, 0.04), f(z, 0.24, 0.032), o], [0.01, 0.014, 0.0155, 0.014, 0.011], 10), rod(o.clone().add(V(0, 0, -0.036)), o.clone().add(V(0, 0, 0.036)), 0.0135, 0.0135, 14)], white);
    }
    put(d.leg.pivot, [rod(f(-6.3, -0.235, 0.036), f(-4.93, -0.235, 0.036), 0.0135, 0.0135, 14), ...[-6.28, -5.95, -5.6, -5.25, -4.95].map((z) => rod(f(z - 0.018, -0.235, 0.036), f(z + 0.018, -0.235, 0.036), 0.022, 0.022, 16))], white);
    put(d.leg.pivot, [rod(f(-5.72, -0.09, 0.04), f(-5.02, -0.09, 0.04), 0.0125, 0.0125, 12), rod(f(-5.06, -0.09, 0.04), f(-4.99, -0.09, 0.04), 0.019, 0.019, 14)], dark);
    { const g = pipework([f(-5.7, -0.09, 0.045), f(-5.74, -0.02, 0.05), f(-5.71, 0.08, 0.06), f(-5.78, 0.18, 0.06), f(-5.72, 0.27, 0.04)], 0.0085), k = pipework([f(-6.26, -0.235, 0.05), f(-6.2, -0.14, 0.05), f(-6.1, -0.18, 0.045), f(-6.02, -0.235, 0.05)], 0.0075); put(d.leg.pivot, [g.hose, k.hose], rubber, true); put(d.leg.pivot, [g.ends, k.ends], steel, true); }
    for (const [z, x] of [[-5.88, 0.13], [-5.36, 0.13]] as const) { const q = f(z, x, 0.03); put(d.leg.pivot, [strip(roundBox(0.06, 0.05, 0.11, 0.01).translate(q.x, q.y, q.z))], white, true); }
    put(d.leg.pivot, bolts(d.face, [...Array.from({ length: 34 }, (_, i): P2 => [-6.36 + i * 0.0445, -0.284]), ...Array.from({ length: 34 }, (_, i): P2 => [-6.36 + i * 0.0445, 0.284])], 0.0032), steel, true);
    // the plate under the jack: it hangs by two pairs of links and lies along the jack, whatever the leg does
    const nose = legs.find((g) => Math.abs(g.rig!.hinge.x) < 0.01)!, hp = V(0, belly(0, -3.83) + 0.012, -3.835);
    const p = make(PLATE, -0.7, hp, V(1, 0, 0), 0, grow(PLATE, -0.018).map(([x, z]): P2 => [z, x]), [], [0.08, 0.03], { along: { leg: nose, at: V(0, -0.845, 0) } });
    for (const [z, up] of [[-4.34, 0.074], [-3.98, 0.066]]) {
      const q = (x: number, up: number) => { const k = p.face(z, x); return k.p.addScaledVector(k.n, up); };
      put(p.leg.pivot, [...[-0.052, 0.052].flatMap((e) => [limb([q(e, 0.012), q(e, up)], [0.012, 0.0095], 10), rod(q(e * 1.35, 0.018), q(e * 0.65, 0.018), 0.012, 0.012, 12)]), rod(q(-0.062, up), q(0.062, up), 0.0085, 0.0085, 10), strip(roundBox(0.2, 0.014, 0.05, 0.004).translate(q(0, 0.012).x, q(0, 0.012).y, q(0, 0.012).z))], white);
    }

    const bay = new Bay(), Za = -6.715, Zb = -4.425, W = NW + 0.012;
    // (its roof is the cockpit's floor over the wheel, higher behind it where the lights and the leg's head lie)
    const roofY = along([[Za, -0.19], [-5.6, -0.17], [-5.4, -0.06], [-4.6, -0.06], [Zb, -0.2]]);
    const sec = (z: number): P2[] => { const y = belly(W, z), r = roofY(z), q = foot(W, z); return [[-q[0], q[1]], [-W - 0.01, y + 0.03], [-W - 0.01, r - 0.05], [-W + 0.04, r], [0, r], [W - 0.04, r], [W + 0.01, r - 0.05], [W + 0.01, y + 0.03], q]; };
    bay.add(trough(sec, [Za, -6.55, -6.4, -6.2, -6.0, -5.8, -5.6, -5.4, -5.2, -5.0, -4.87, -4.7, -4.56, Zb]), 0.86);
    bay.add(bulkhead(sec(Za), ACROSS.map((t): P2 => foot((t * 2 - 1) * W, Za, 0.002)), Za), 0.9);
    // (its rear wall is open below where the jack passes to its own slot)
    { const r = roofY(Zb), S2 = W + 0.01, w = 0.128, y = (x: number) => belly(x, Zb) + 0.004; for (const e of [-1, 1]) bay.add(gusset([V(e * w, y(w), Zb), V(e * S2, y(S2), Zb), V(e * S2, r, Zb), V(e * w, r, Zb)], 0.004, 0), 0.9); bay.add(gusset([V(-w, -0.62, Zb), V(w, -0.62, Zb), V(w, r, Zb), V(-w, r, Zb)], 0.004, 0), 0.9); }
    // the jack's slot behind it
    const Zc = -3.62, slot = (z: number): P2[] => { const y = belly(0.135, z), r = -0.62; return [[-foot(0.135, z)[0], foot(0.135, z)[1]], [-0.139, y + 0.03], [-0.139, r], [0, r], [0.139, r], [0.139, y + 0.03], foot(0.135, z)]; };
    bay.add(trough(slot, [Zb, -4.2, -4.0, -3.85, Zc]), 0.84);
    bay.add(bulkhead(slot(Zc), ACROSS.map((t): P2 => foot((t * 2 - 1) * 0.135, Zc, 0.002)), Zc), 0.9);
    const rim: P2[] = [[-W, Za - 0.01], [W, Za - 0.01], [W, -4.56], [0.15, -4.4], [0.15, -3.8], [-0.15, -3.8], [-0.15, -4.4], [-W, -4.56]], mouth: P2[] = [...NOSE_DOOR.slice(0, 5), ...PLATE.slice(3), ...NOSE_DOOR.slice(6)];
    bay.add(strip(lip(rim, grow(mouth, -0.0035), [0, W + 0.03, 0.03])), 1.1);
    const box = (x: number, y: number, z: number, a: number, q: number, l: number, t: Tint | number = 1.05) => bay.add(roundBox(a, q, l, Math.min(0.008, a * 0.3, q * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...q: [number, number, number][]) => bay.add(tube(q.map(([x, y, z]) => V(x, y, z)), r, 6, 30), t);
    for (let z = -6.62; z < -4.5; z += 0.16) for (const x of [-1, 1]) { const r = roofY(z) - 0.05, y = belly(W, z) + 0.05; box(x * (W + 0.004), (r + y) / 2, z, 0.014, r - y, 0.02, 1.02); }
    for (const x of [-1, 1]) for (const y of [-0.56, -0.36]) box(x * (W + 0.004), y, -5.57, 0.012, 0.014, 2.2, 0.95);
    for (const z of [-6.5, -6.2, -5.9, -5.62, -5.1, -4.62]) box(0, roofY(z) - 0.012, z, W * 2 - 0.08, 0.024, 0.02, 0.92);
    for (const x of [-1, 1]) for (let k = 0; k < 3; k++) pipe(0.0075, k === 0 ? [0.16, 0.34, 0.72] : 0.12, [x * 0.308, -0.42 - k * 0.026, -6.66], [x * 0.306, -0.41 - k * 0.026, -6.0], [x * 0.306, -0.44 - k * 0.026, -5.3], [x * 0.308, -0.46 - k * 0.026, -4.46]);
    for (const [x, y, z, a, q, l, t] of [[0.29, -0.3, -6.3, 0.055, 0.12, 0.2, 1.05], [-0.285, -0.3, -6.1, 0.06, 0.1, 0.26, 0.4], [0.28, -0.6, -5.5, 0.05, 0.09, 0.18, 1.02], [-0.285, -0.62, -5.35, 0.05, 0.1, 0.15, 1.02], [-0.16, -0.3, -6.67, 0.16, 0.12, 0.07, 1], [0.15, -0.34, -6.67, 0.12, 0.18, 0.07, 0.4], [0.2, -0.12, -5.3, 0.12, 0.1, 0.2, 1.05], [-0.2, -0.12, -5.2, 0.12, 0.1, 0.24, 0.95]] as const) box(x, y, z, a, q, l, t);
    // the leg's trunnion blocks, the jack's bracket
    for (const s of [-1, 1]) box(s * 0.262, -0.5, -4.8, 0.1, 0.16, 0.2);
    for (const e of [-0.05, 0.05]) box(e, -0.74, -3.68, 0.016, 0.16, 0.11);
    d.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.75, -0.1)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the legs
  // ---------------------------------------------------------------------------
  for (const leg of legs) {
    const r = leg.rig!, H = r.hinge.clone(), s = Math.sign(H.x), seat = r.wheels.map((w) => w.position.clone());
    for (const w of r.wheels) w.clear();
    const { low } = bare(v, leg);
    low.clear();
    leg.twist = leg.inboard = 0;
    leg.lead = true;
    r.stow = 0;
    const brace = (kind: 'fold' | 'jack', m1: THREE.Object3D, m2: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, l1: number, l2: number, pole = V(0, 1, 0)) => {
      r.braces.push({ kind, m1, m2, p, q, l1, l2, pole });
      leg.hideWhenUp.push(m1, m2);
    };
    /** something drawn `l` long up y, for a part that is stretched to its length */
    const unit = (g: THREE.BufferGeometry, l: number) => strip(g.scale(1, 1 / l, 1)), lz = (p: P2[], l: number) => unit(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 26), l);
    /** a torque link, `l` long up y: two cast cheeks that close in on its joint, a web between them, a wide eye at its root */
    const link2 = (l: number, w0: number, w1: number, q = 0.024) => {
      const c = new THREE.Shape([[-w0, 0.012], [w0, 0.012], [w1, l - 0.004], [-w1, l - 0.004]].map(([x, y]) => new THREE.Vector2(x, y)));
      c.holes.push(new THREE.Path(round([[-w0 * 0.6, l * 0.24], [w0 * 0.6, l * 0.24], [w1 * 0.75, l * 0.68], [-w1 * 0.75, l * 0.68]], 0.01).map(([x, y]) => new THREE.Vector2(x, y))));
      const cheeks = [-1, 1].map((e) => { const g = cut(hull([[0, 0, q], [0, l, q * 0.65]]), -0.0065, 0.0065), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + e * (w0 + (w1 - w0) * Math.min(1, Math.max(0, p.getY(i) / l)))); return unit(g, l); });
      return [...cheeks, unit(new THREE.ExtrudeGeometry(c, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006), l), unit(new THREE.CylinderGeometry(q * 0.96, q * 0.96, w0 * 2 + 0.026, 24).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(q * 0.63, q * 0.63, w1 * 2 + 0.02, 18).rotateZ(Math.PI / 2).translate(0, l, 0), l)];
    };
    const banded = (p: THREE.Vector3[], q: number, at: number[], to: THREE.Object3D = leg.pivot) => {
      const h = pipework(p, q), c = new THREE.CatmullRomCurve3(p), d = 0.007 / c.getLength();
      put(to, [h.hose], rubber, true);
      put(to, [h.ends], steel, true);
      if (at.length) put(to, at.map((t) => rod(c.getPointAt(Math.max(0, t - d)), c.getPointAt(Math.min(1, t + d)), q * 1.22, q * 1.22, 10)), steel, true);
    };
    /** how far the shock is drawn in or out for the wheel to come home: from `d0` (pin to wheel) along `u` to the length of `d1` */
    const fit = (d0: THREE.Vector3, u: THREE.Vector3, l: number): number => { const b = d0.dot(u), c = d0.lengthSq() - l * l; return -b + Math.sqrt(b * b - c); };
    if (s) {
      /** a point of the jet's right side, in the leg's frame */
      const L = (x: number, y: number, z: number) => V(s * x, y, z).sub(H), [px, py, pz] = MAIN.pin, W = seat[0], wx = Math.abs(W.x + H.x), wy = W.y + H.y, wz = W.z + H.z;
      const u = V(MAIN.down[0], MAIN.down[1], 0).normalize(), d0 = V(wx - px, wy - py, wz - pz), d1 = V(MAIN.home[0] - px, MAIN.home[1] - py, MAIN.home[2] - pz), draw = fit(d0, u, d1.length()), a0 = d0.clone().addScaledVector(u, draw);
      // the slanted line the leg swings about, and how far
      const ax = V(MAIN.axis[0], MAIN.axis[1], MAIN.axis[2]).normalize(), flat = (a: THREE.Vector3) => a.clone().addScaledVector(ax, -a.dot(ax)).normalize(), f0 = flat(a0), f1 = flat(d1);
      leg.axis.set(ax.x, s * ax.y, s * ax.z);
      leg.retractDeg = Math.atan2(f0.clone().cross(f1).dot(ax), f0.dot(f1)) / D2R;
      r.dir.set(s * u.x, u.y, u.z);
      r.extend = MAIN.stroke;
      r.draw = draw;
      r.drawBy = 0.55;

      const [tx, ty] = MAIN.top, k = u.x / u.y, zs = MAIN.z;
      /** on the strut's line at height y, `x` outboard and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(tx + (y - ty) * k + x, y, zs + z), ring = (y0: number, y1: number, q: number, seg = 34) => rod(on(y0), on(y1), q, q, seg);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, q = 0.01) => strip(roundBox(w, h, l, Math.min(q, w * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z)), pin = (z: number) => L(...shaft(z), z);
      const Q = L(1.43, -0.872, 1.93);
      // --- the head: a beam along the jet in two bearings, two arms from it out to the cylinder, a broad web ahead of that
      put(leg.pivot, [
        rod(pin(2.243), pin(2.497), 0.028, 0.028, 22), rod(pin(2.29), pin(2.45), 0.038, 0.038, 26),
        limb([pin(2.42), L(1.235, -0.815, 2.32), L(1.325, -0.835, 2.17), on(-0.955, 0, 0.03)], [0.038, 0.043, 0.05, 0.072], 20), limb([pin(2.31), L(1.262, -0.855, 2.19), L(1.32, -0.868, 2.06), on(-0.95, 0, -0.03)], [0.034, 0.036, 0.042, 0.06], 18),
        // the cylinder: a square-shouldered casting that narrows down to a flange, the web on its front, a rib up each side
        limb([on(-0.915), on(-0.95), on(-1.1), on(-1.235)], [0.086, 0.103, 0.1045, 0.1005], 38), ring(-1.2, -1.246, 0.112), ring(-0.985, -1.0, 0.1085),
        gusset([on(-0.93, 0, -0.05), on(-0.93, 0, -0.165), on(-1.02, 0, -0.158), on(-1.19, 0, -0.095), on(-1.19, 0, -0.05)], 0.05, 0), block(on(-1.06, 0.088, 0), 0.05, 0.24, 0.11, 0.014), block(on(-1.06, 0, 0.094), 0.1, 0.22, 0.04, 0.012),
        // the fork on top that holds the brace's tube, its pin
        ...[-0.066, 0.066].map((q) => limb([on(-0.965, 0.03, q - 0.045), Q.clone().add(V(0, 0, q))], [0.062, 0.041], 18)), rod(Q.clone().add(V(0, 0, -0.092)), Q.clone().add(V(0, 0, 0.092)), 0.022, 0.022, 18),
        // the rack ahead of it that carries the pipes, a valve block behind
        ...[-0.93, -1.17].map((y) => block(on(y, -0.075, -0.105), 0.03, 0.022, 0.1, 0.005)), rod(on(-0.925, -0.075, -0.142), on(-1.175, -0.075, -0.142), 0.008, 0.008, 10), block(on(-1.09, -0.02, 0.122), 0.055, 0.09, 0.034),
      ], white);
      put(leg.pivot, [flange(on(-1.2465), on(-1.1), 0.108, 0.005, 16, 0.0052).heads, rod(Q.clone().add(V(0, 0, 0.092)), Q.clone().add(V(0, 0, 0.102)), 0.028, 0.028, 6), rod(Q.clone().add(V(0, 0, -0.092)), Q.clone().add(V(0, 0, -0.102)), 0.028, 0.028, 6), rod(pin(2.497), pin(2.506), 0.024, 0.024, 6),
        ...[-1.06, -1.12].map((y) => rod(on(y, -0.02, 0.139), on(y, -0.02, 0.153), 0.011, 0.011, 6))], steel, true);
      { const d = plate(on(-1.03), on(-1.1), 0.1055, 0.5, V(s * 0.6, 0, -0.8), 4); put(leg.pivot, [d.sheet], dark, true); put(leg.pivot, [d.print], pale, true); }
      for (const q of [0, 1, 2]) banded([L(1.22, -0.765, 2.37 - q * 0.02), L(1.32, -0.775, 2.16 - q * 0.02), on(-0.83, -0.075 + q * 0.018, 0.02), on(-0.875, -0.075 + q * 0.018, -0.12), on(-0.96, -0.082 + q * 0.018, -0.15), on(-1.14, -0.082 + q * 0.018, -0.148), on(-1.235, -0.06 + q * 0.018, -0.14), on(-1.262, -0.02 + q * 0.016, -0.118)], 0.0082, [0.42, 0.7]);
      // --- the collar below it (it holds the torque links ahead and turns with the piston), the piston, the foot
      const A = (x: number) => L(x, wy, wz), xs = tx + (wy - ty) * k;
      put(leg.pivot, [
        limb([on(-1.246), on(-1.27), on(-1.36), on(-1.385)], [0.092, 0.0985, 0.0985, 0.09], 34), ring(-1.262, -1.278, 0.105), ring(-1.352, -1.37, 0.105),
        ...[-0.036, 0.036].map((q) => limb([on(-1.3, q * 1.1, -0.08), on(-1.272, q, -0.166)], [0.036, 0.0255], 14)), rod(on(-1.272, -0.056, -0.166), on(-1.272, 0.056, -0.166), 0.0135, 0.0135, 14),
        limb([on(-1.3, 0, 0.08), on(-1.268, 0, 0.128)], [0.034, 0.027], 14), rod(on(-1.268, -0.034, 0.128), on(-1.268, 0.034, 0.128), 0.016, 0.016, 14),
      ], white);
      put(leg.pivot, [flange(on(-1.3855), on(-1.2), 0.094, 0.005, 14, 0.005).heads], steel, true);
      put(low, [rod(on(-1.16), on(-1.5), 0.066, 0.066, 36)], chrome);
      put(low, [
        limb([on(-1.478), on(-1.49), on(-1.56), on(-1.64), on(-1.69), on(-1.712)], [0.07, 0.0785, 0.079, 0.0765, 0.066, 0.048], 34), rod(A(xs - 0.09), A(xs + 0.1), 0.055, 0.055, 32), rod(A(xs), A(wx + 0.06), 0.036, 0.033, 22), rod(A(xs - 0.09), A(xs - 0.1), 0.042, 0.042, 26),
        ...[-0.036, 0.036].map((q) => limb([on(-1.56, q * 1.05, -0.055), on(-1.58, q, -0.122)], [0.032, 0.024], 14)), rod(on(-1.58, -0.056, -0.122), on(-1.58, 0.056, -0.122), 0.0135, 0.0135, 14), rod(on(-1.71), on(-1.735), 0.022, 0.015, 14), block(on(-1.545, 0.03, 0.084), 0.06, 0.07, 0.04, 0.008),
      ], white);
      put(low, [rod(A(xs - 0.1), A(xs - 0.109), 0.022, 0.022, 6), rod(on(-1.545, 0.03, 0.104), on(-1.545, 0.03, 0.122), 0.01, 0.01, 6)], steel, true);
      {
        const b = brake({ c: A(wx), to: V(-s, 0, 0), x: 0.1, reach: 0.036, pistons: [20, 70, 120, 200, 250, 300, 340], r: 0.142, q: 0.027, disc: 0.2 });
        put(low, [b.cast, b.discs], std(0x54585a, 0.55, 0.25));
        put(low, [b.caps, b.pipe], steel, true);
        banded([on(-1.545, 0.03, 0.122), L(xs + 0.07, wy + 0.13, wz + 0.14), L(wx - 0.13, wy + 0.17, wz + 0.05)], 0.0085, [0.5], low);
      }
      const w = r.wheels[0];
      w.position.copy(W);
      low.add(w);
      wheel(w, WHEELS.main.r, WHEELS.main.w, s, true);
      {
        const l = 0.25, pair = () => { const o = put(r.lower.parent!, link2(l, 0.036, 0.016, 0.0245), white); put(o, [unit(new THREE.CylinderGeometry(0.0125, 0.0125, 0.058, 12).rotateZ(Math.PI / 2).translate(0, l, 0), l)], steel, true); return o; };
        r.links = { upper: pair(), lower: pair(), a: on(-1.272, 0, -0.166), b: on(-1.58, 0, -0.122), l1: l, l2: l, pole: V(0, 0, -1), across: V(1, 0, 0) };
        // the brakes' two hoses, from the collar in a loop out over the wheel's side to the foot
        for (const e of [0, 1]) {
          const a = on(-1.29, 0.09, 0.03 + e * 0.03), b = on(-1.53, 0.055, 0.07 + e * 0.022), h = a.distanceTo(b), loop = new THREE.Group(), path = [V(0, 0, 0), V(0, h * 0.02, 0.035), V(0, h * 0.35, 0.075 + e * 0.012), V(0, h * 0.8, 0.045), V(0, h, 0)];
          r.lower.parent!.add(loop);
          put(loop, [unit(tube(path, 0.0085, 8, 34), h)], rubber);
          (r.loops ??= []).push({ o: loop, a, b });
          put(leg.pivot, [rod(on(-1.29, 0.075, 0.03 + e * 0.03), a, 0.013, 0.0115, 8)], steel, true);
        }
      }
      // --- the brace that locks it: an open-work frame from the bay's front upper corner, a stout tube from its clevis to the cylinder's fork
      {
        const p = V(s * MAIN.brace[0], MAIN.brace[1], MAIN.brace[2]), d = p.distanceTo(Q.clone().add(H)), l1 = d * 0.6, l2 = d * 0.404, hw = 0.082, t = 0.021;
        const eye = (y: number, q0: number, w0: number, l: number) => unit(new THREE.CylinderGeometry(q0, q0, w0, 26).rotateZ(Math.PI / 2).translate(0, y, 0), l);
        // (drawn up y, its width along x: `square` below keeps that along the jet)
        const c = new THREE.Shape(([[-hw * 0.9, 0], [hw * 0.9, 0], [hw, l1 * 0.3], [hw * 1.08, l1], [hw * 0.62, l1], [hw * 0.5, l1 * 0.8], [-hw * 0.5, l1 * 0.8], [-hw * 0.62, l1], [-hw * 1.08, l1], [-hw, l1 * 0.3]] as P2[]).map(([x, y]) => new THREE.Vector2(x, y)));
        for (const o of [[[-0.05, 0.06], [0.05, 0.06], [0.054, 0.175], [-0.054, 0.175]], [[-0.054, 0.21], [0.054, 0.21], [0.058, 0.35], [-0.058, 0.35]], [[-0.054, 0.385], [0.054, 0.385], [0.022, 0.455], [-0.022, 0.455]]] as P2[][]) c.holes.push(new THREE.Path(round(o.map(([x, y]): P2 => [x, (y / 0.62) * l1]), 0.016).map(([x, y]) => new THREE.Vector2(x, y))));
        const frameG = unit(new THREE.ExtrudeGeometry(c, { depth: t * 2, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -t), l1);
        const g = new THREE.Group();
        v.body.add(g);
        const m1 = put(g, [frameG, eye(0, 0.034, hw * 2.05, l1), ...[-1, 1].map((e) => unit(new THREE.CylinderGeometry(0.036, 0.036, hw * 0.46, 24).rotateZ(Math.PI / 2).translate(e * hw * 0.85, l1, 0), l1))], white);
        put(m1, [eye(l1, 0.017, hw * 2.4, l1), eye(0, 0.017, hw * 2.5, l1)], steel, true);
        const m2 = put(g, [lz([[0.001, 0.01], [0.03, 0.02], [0.0425, 0.06], [0.0425, l2 * 0.42], [0.05, l2 * 0.52], [0.0625, l2 * 0.68], [0.066, l2 * 0.84], [0.056, l2 - 0.035], [0.03, l2 - 0.012], [0.001, l2 - 0.01]], l2), unit(new THREE.CylinderGeometry(0.04, 0.04, 0.115, 26).rotateZ(Math.PI / 2), l2), unit(new THREE.CylinderGeometry(0.031, 0.031, 0.112, 24).rotateZ(Math.PI / 2).translate(0, l2, 0), l2)], white);
        put(m2, [lz([[0.0425, l2 * 0.24], [0.0448, l2 * 0.245], [0.0448, l2 * 0.31], [0.0425, l2 * 0.315]], l2)], dark, true);
        put(m2, [unit(tube([V(-0.03, 0.02, 0.036), V(-0.034, l2 * 0.3, 0.046), V(-0.036, l2 * 0.6, 0.066), V(-0.03, l2 * 0.92, 0.07)], 0.006, 7, 24), l2)], rubber, true);
        brace('fold', m1, m2, p, Q, l1, l2, V(-s, 0.3, 0));
        r.braces[r.braces.length - 1].across = V(0, 0, 1);
        // (past the middle of the swing the wheel fills the doorway and passes where the brace lies: it goes out of sight behind that)
        leg.turn = { o: null, axis: V(0, 1, 0), angle: 1e-6, from: -0.09, hide: g };
        // the jack that swings it, from the bay's rear wall to the beam's rear end
        const off = V(0.044, 0.122, 0), [ex, ey] = shaft(2.4), j = V(s * 0.775, -0.56, 2.39); off.addScaledVector(ax, -off.dot(ax));
        const jq = L(ex + off.x, ey + off.y, 2.4 + off.z), jl = 0.28, jr = 0.26;
        put(leg.pivot, [limb([pin(2.4), jq], [0.038, 0.026], 14), rod(jq.clone().add(V(0, 0, -0.03)), jq.clone().add(V(0, 0, 0.03)), 0.0145, 0.0145, 14)], white);
        brace('jack', put(v.body, [lz([[0.001, -0.026], [0.026, -0.026], [0.026, 0.02], [0.036, 0.03], [0.036, jl - 0.05], [0.041, jl - 0.045], [0.041, jl], [0.001, jl]], jl)], white), put(v.body, [lz([[0.001, -0.02], [0.022, -0.02], [0.022, 0.018], [0.0175, 0.026], [0.0175, jr], [0.001, jr]], jr)], chrome), j, jq, jl, jr);
      }
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), W = seat[0], wy = W.y + H.y, wz = W.z + H.z;
      const d0 = W.clone(), d1 = V(0, NOSE.home[1] - H.y, NOSE.home[2] - H.z), zl = H.z;
      leg.axis.set(1, 0, 0);
      leg.retractDeg = d0.angleTo(d1) / D2R;
      r.dir.set(0, -1, 0);
      r.extend = NOSE.stroke;
      r.draw = fit(d0, V(0, -1, 0), d1.length());
      r.drawBy = 0.6;
      /** on the leg's line at height y, `x` beside and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(x, y, zl + z), ring = (y0: number, y1: number, q: number, seg = 34) => rod(on(y0), on(y1), q, q, seg);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, q = 0.01) => strip(roundBox(w, h, l, Math.min(q, w * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z));
      // --- the head: a trunnion across the bay with a gusset down each side, the cylinder, the lug behind it for the jack
      put(leg.pivot, [
        limb([on(H.y, -0.232), on(H.y, -0.14), on(H.y), on(H.y, 0.14), on(H.y, 0.232)], [0.038, 0.046, 0.07, 0.046, 0.038], 28), limb([on(-0.5), on(-0.6), on(-0.9), on(-1.12), on(-1.2)], [0.066, 0.072, 0.073, 0.0705, 0.074], 36), ring(-0.72, -0.736, 0.078),
        ...[-1, 1].map((e) => gusset([on(H.y - 0.02, e * 0.05), on(H.y - 0.02, e * 0.2), on(-0.82, e * 0.066)], 0.018, 0.018)),
        ...[-0.034, 0.034].map((e) => gusset([on(-0.86, e, 0.05), on(-0.98, e, 0.222), on(-1.04, e, 0.222), on(-1.13, e, 0.05)], 0.0, 0.016)), ...[-0.034, 0.034].map((e) => rod(on(-1.01, e - 0.009, 0.232), on(-1.01, e + 0.009, 0.232), 0.036, 0.036, 22)), rod(on(-1.01, -0.05, 0.232), on(-1.01, 0.05, 0.232), 0.017, 0.017, 16),
        // the steering unit: a square collar with a jack across its front, the links' lugs behind
        block(on(-1.235), 0.165, 0.075, 0.18, 0.02), ring(-1.2, -1.21, 0.088), limb([on(-1.272), on(-1.285), on(-1.31), on(-1.328)], [0.082, 0.087, 0.085, 0.07], 34), rod(on(-1.232, -0.15, -0.112), on(-1.232, 0.15, -0.112), 0.028, 0.028, 22), ...[-1, 1].map((e) => rod(on(-1.232, e * 0.15, -0.112), on(-1.232, e * 0.172, -0.112), 0.033, 0.033, 22)), block(on(-1.232, 0, -0.105), 0.075, 0.07, 0.06),
        ...[-0.032, 0.032].map((q) => limb([on(-1.285, q, 0.06), on(-1.28, q, 0.115)], [0.03, 0.021], 14)), rod(on(-1.28, -0.05, 0.115), on(-1.28, 0.05, 0.115), 0.0115, 0.0115, 12),
        // the lights' bracket
        block(on(-1.0, 0, -0.1), 0.17, 0.032, 0.07, 0.006), block(on(-1.1, 0, -0.095), 0.15, 0.028, 0.07, 0.006),
      ], white);
      // --- two tall oval lights side by side, each a black case with a field of small lamps, the cables from their tops
      for (const e of [-1, 1]) {
        const zf = -0.198, yc = -1.052, oval = (hw: number, hh: number): P2[] => Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * Math.PI * 2; return [Math.cos(a) * hw, Math.sin(a) * hw + Math.sign(Math.sin(a)) * (hh - hw)] as P2; });
        const slab = (hw: number, hh: number, z0: number, z1: number, hole?: P2) => { const c = new THREE.Shape(oval(hw, hh).map(([a, b]) => new THREE.Vector2(a, b))); if (hole) c.holes.push(new THREE.Path(oval(hole[0], hole[1]).reverse().map(([a, b]) => new THREE.Vector2(a, b)))); const o = on(yc, e * 0.068, z0); return strip(new THREE.ExtrudeGeometry(c, { depth: z1 - z0, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 }).translate(o.x, o.y, o.z)); };
        put(leg.pivot, [slab(0.056, 0.108, zf + 0.022, zf + 0.092), slab(0.0585, 0.111, zf, zf + 0.024, [0.047, 0.0985]), ...[-0.06, -0.02, 0.02, 0.06].map((y) => block(on(yc + y, e * 0.068, zf + 0.1), 0.09, 0.01, 0.026, 0.002))], dark);
        const cups: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 5; i++) for (const c of [-1, 1]) { const o = on(yc - 0.068 + i * 0.034, e * 0.068 + c * 0.0195, zf + 0.018); cups.push(strip(new THREE.LatheGeometry([[0.001, 0.002], [0.008, 0.0035], [0.0135, 0.0085], [0.0168, 0.017]].map(([a, b]) => new THREE.Vector2(a, b)), 16).rotateX(-Math.PI / 2).translate(o.x, o.y, o.z))); }
        put(leg.pivot, cups, led);
        const glass = new THREE.Shape(oval(0.0475, 0.099).map(([a, b]) => new THREE.Vector2(a, b))), o = on(yc, e * 0.068, zf + 0.004);
        put(leg.pivot, [strip(new THREE.ShapeGeometry(glass, 12).rotateY(Math.PI).translate(o.x, o.y, o.z))], pm.lens).receiveShadow = false;
        banded([on(yc + 0.108, e * 0.068, zf + 0.06), on(yc + 0.16, e * 0.062, zf + 0.065), on(yc + 0.25, e * 0.03, zf + 0.1), on(yc + 0.38, e * 0.055, zf + 0.13), on(yc + 0.46, e * 0.07, zf + 0.17)], 0.0085, [0.25]);
      }
      put(leg.pivot, [flange(on(-1.3285), on(-1.2), 0.077, 0.004, 14, 0.0045).heads, ...[-1, 1].map((e) => rod(on(H.y, e * 0.232), on(H.y, e * 0.24), 0.028, 0.028, 6)), ...[-1, 1].flatMap((e) => [0.055, -0.055].map((z) => rod(on(-1.198, e * 0.06, z), on(-1.188, e * 0.06, z), 0.0085, 0.0085, 6)))], steel, true);
      banded([on(-0.75, 0.05, 0.06), on(-0.95, 0.055, 0.075), on(-1.12, 0.05, 0.1), on(-1.24, 0.045, 0.16), on(-1.3, 0.04, 0.185), on(-1.21, 0.035, 0.215), on(-1.255, 0.03, 0.12)], 0.0085, [0.2, 0.42]);
      banded([on(-1.175, -0.07, -0.09), on(-1.16, -0.1, -0.13), on(-1.23, -0.12, -0.16), on(-1.29, -0.08, -0.115)], 0.0065, []);
      { const d = plate(on(-0.86), on(-0.76), 0.0735, 0.9, V(0.7, 0, 0.7), 5); put(leg.pivot, [d.sheet], dark, true); put(leg.pivot, [d.print], pale, true); }
      // --- the piston and the fork: a deep arch over the wheel, an arm down each side ahead of the axle and back to it
      put(low, [rod(on(-1.2), on(-1.42), 0.0435, 0.0435, 34)], chrome);
      {
        // (drawn about the axle, y up along the leg)
        const place = (g: THREE.BufferGeometry) => strip(g.translate(0, wy - H.y, wz - H.z)), zt = zl - wz, c = new THREE.Shape(), a = 0.162, b = 0.119, y0 = 0.15;
        c.moveTo(-a, y0);
        c.lineTo(-a, 0.255);
        c.bezierCurveTo(-a, 0.345, -0.11, 0.394, -0.056, 0.402);
        c.lineTo(0.056, 0.402);
        c.bezierCurveTo(0.11, 0.394, a, 0.345, a, 0.255);
        c.lineTo(a, y0);
        c.lineTo(b, y0);
        c.lineTo(b, 0.235);
        c.bezierCurveTo(b, 0.297, 0.076, 0.321, 0, 0.321);
        c.bezierCurveTo(-0.076, 0.321, -b, 0.297, -b, 0.235);
        c.lineTo(-b, y0);
        const arch = creased(strip(new THREE.ExtrudeGeometry(c, { depth: 0.088, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 18 }).translate(0, 0, -0.044 + zt - 0.028)));
        const arm = (e: number) => {
          const g = cut(hull([[zt - 0.052, 0.19, 0.022], [zt - 0.004, 0.19, 0.022], [0.0, 0, 0.034]], 24), -0.0165, 0.0165, [round(hull([[zt * 0.62 - 0.022, 0.165, 0.0135], [zt * 0.62 - 0.02, 0.128, 0.0135]], 16), 0.004), round(hull([[zt * 0.3 - 0.012, 0.085, 0.0125], [zt * 0.3 - 0.01, 0.058, 0.0125]], 16), 0.004)], 0.004), p = g.getAttribute('position');
          for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + e * 0.1405);
          g.computeVertexNormals();
          return g;
        };
        put(low, [
          place(arch), ...[-1, 1].flatMap((e) => [place(arm(e)), place(rod(V(e * 0.112, 0, 0), V(e * 0.166, 0, 0), 0.031, 0.031, 28))]), place(limb([V(0, 0.462, zt), V(0, 0.445, zt), V(0, 0.4, zt), V(0, 0.35, zt)], [0.052, 0.06, 0.068, 0.07], 32)),
          // two lugs on the arch's front for the tow bar, the arm behind it that carries the torque links
          ...[-0.03, 0.03].map((e) => place(limb([V(e, 0.372, zt - 0.06), V(e, 0.368, zt - 0.1)], [0.024, 0.017], 12))), place(rod(V(-0.046, 0.368, zt - 0.1), V(0.046, 0.368, zt - 0.1), 0.0085, 0.0085, 12)),
          ...[-0.034, 0.034].map((e) => place(limb([V(e, 0.385, zt + 0.02), V(e, 0.392, zt + 0.075), V(e, 0.392, zt + 0.098)], [0.03, 0.021, 0.0165], 12))), place(rod(V(-0.05, 0.392, zt + 0.098), V(0.05, 0.392, zt + 0.098), 0.011, 0.011, 12)),
        ], white);
        // (a black placard on each side of the arch, the axle's nuts)
        put(low, [-1, 1].map((e) => place(strip(new THREE.BoxGeometry(0.002, 0.075, 0.062).translate(e * 0.1685, 0.215, zt - 0.028)))), dark, true);
        put(low, [-1, 1].flatMap((e) => [place(rod(V(e * 0.166, 0, 0), V(e * 0.178, 0, 0), 0.021, 0.021, 6)), place(rod(V(e * 0.178, 0, 0), V(e * 0.185, 0, 0), 0.012, 0.012, 12))]), steel, true);
        const l = 0.205, pair = () => { const o = put(r.lower.parent!, link2(l, 0.032, 0.014, 0.0205), white); put(o, [unit(new THREE.CylinderGeometry(0.0105, 0.0105, 0.054, 12).rotateZ(Math.PI / 2).translate(0, l, 0), l)], steel, true); return o; };
        r.links = { upper: pair(), lower: pair(), a: on(-1.28, 0, 0.115), b: V(0, wy - H.y + 0.392, zl - H.z + 0.098), l1: l, l2: l, pole: V(0, 0, 1), across: V(1, 0, 0) };
      }
      const w = r.wheels[0];
      w.position.copy(W);
      low.add(w);
      wheel(w, WHEELS.nose.r, WHEELS.nose.w, 1, false);
      // --- the jack behind that swings it: a fat white barrel with a black mouth round the ram's ball end
      const jl = 0.8, jr = 0.82, m1 = put(v.body, [lz([[0.001, -0.03], [0.026, -0.03], [0.026, 0.03], [0.044, 0.05], [0.044, jl * 0.62], [0.0475, jl * 0.625], [0.0475, jl * 0.65], [0.044, jl * 0.655], [0.044, jl - 0.07], [0.05, jl - 0.06], [0.05, jl], [0.038, jl], [0.036, jl - 0.03]], jl)], white);
      put(m1, [lz([[0.0365, jl - 0.031], [0.0365, jl - 0.004], [0.028, jl - 0.004], [0.02, jl - 0.026]], jl)], dark, true);
      brace('jack', m1, put(v.body, [lz([[0.001, -0.03], [0.026, -0.03], [0.026, 0.018], [0.0215, 0.03], [0.0215, jr], [0.001, jr]], jr)], white), V(...NOSE.jack), on(-1.01, 0, 0.232), jl, jr);
    }
  }
  // with the doors shut nothing they carry may stand below the skin
  for (const { leg, hinge, skin } of hung) for (const c of leg.pivot.children) {
    const m = c as THREE.Mesh, p = m.geometry?.attributes.position, tone = m.geometry?.attributes.color;
    if (!p || m === skin || m.userData.rodAt) continue;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + hinge.x, z = p.getZ(i) + hinge.z;
      p.setY(i, Math.max(p.getY(i), belly(x, z) + (tone && tone.getX(i) < 0.3 ? 0.0006 : 0.004) / Math.max(0.3, inward(Math.abs(x), z).y) - hinge.y));
    }
  }
}

/** A wheel (its axle along x, its face to the side `s`): the main one with sixteen deep slots round a toothed ring and a domed cap, the nose wheel a pale dish with a ring of small holes, the same on both sides. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, main: boolean): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (main ? 0.6 : 0.575);
  const mat = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), cast = main ? mat(0x565b5d, 0.5, 0.3) : mat(0xc3c6c6, 0.45, 0.2), pit = mat(0x0b0c0c, 0.9, 0), dark = mat(0x3a3d3e, 0.55, 0.4), steel = mat(0x8a8e90, 0.4, 0.5);
  const prof: P2[] = [[rim, -hw * 0.8], [rim + (r - rim) * 0.34, -hw * 0.98], [r - hw * 0.42, -hw], [r - hw * 0.2, -hw * 0.92]];
  for (let k = 0; k <= 32; k++) {
    const x = -hw * 0.8 + (k / 32) * hw * 1.6;
    prof.push([r - ((main ? [-0.66, -0.4, -0.14, 0.14, 0.4, 0.66] : [-0.56, -0.28, 0, 0.28, 0.56]).some((g) => Math.abs(x / hw - g) < 0.028) ? 0.0065 : 0) - hw * 0.12 * Math.abs(x / (hw * 0.8)) ** 3.2, x]);
  }
  prof.push([r - hw * 0.2, hw * 0.92], [r - hw * 0.42, hw], [rim + (r - rim) * 0.34, hw * 0.98], [rim, hw * 0.8]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
  };
  add([lathe(prof, 64).rotateY(Math.PI / 2)], pm.tire);
  for (const e of main ? [s] : [1, -1]) {
    const out = (g: THREE.BufferGeometry) => strip(g.rotateY((e * Math.PI) / 2)), at = (q: number, t: number, z: number) => V(Math.cos(t) * q, Math.sin(t) * q, z), R = rim;
    const c = castWheel(main ? { R, hw, s: e, holes: 16, at: 0.68, size: [0.07, 0.125], face: 0.42, edge: 0.86, bolts: 0 } : { R, hw, s: e, holes: 18, at: 0.76, size: [0.042, 0.055], face: 0.42, edge: 0.86, bolts: 0 }), f = c.face;
    add([c.cast, ...(c.rim ? [c.rim] : [])], cast);
    add([c.well], pit);
    if (main) {
      // a ring of sixteen teeth between the slots' feet, stepped rings inside it, the cap
      const teeth = new THREE.Shape(Array.from({ length: 128 }, (_, i) => { const a = (i / 128) * Math.PI * 2, q = R * (i % 8 < 4 ? 0.52 : 0.455); return new THREE.Vector2(Math.cos(a) * q, Math.sin(a) * q); }));
      teeth.holes.push(new THREE.Path().absarc(0, 0, R * 0.36, 0, Math.PI * 2, true));
      add([out(new THREE.ExtrudeGeometry(teeth, { depth: 0.02, bevelEnabled: false }).translate(0, 0, f - 0.002)), out(lathe(([[R * 0.4, f + 0.018], [R * 0.4, f + 0.034], [R * 0.375, f + 0.038], [R * 0.33, f + 0.038], [R * 0.32, f + 0.02], [0.001, f + 0.02]] as P2[]), 44))], cast);
      add([out(lathe(([[R * 0.29, f + 0.02], [R * 0.29, f + 0.04], [R * 0.27, f + 0.046], [R * 0.14, f + 0.05], [0.001, f + 0.05]] as P2[]), 40))], mat(0x6d7274, 0.4, 0.4));
      add([...Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return out(rod(at(R * 0.22, a, f + 0.044), at(R * 0.22, a, f + 0.053), 0.0052, 0.0052, 6)); }), ...Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return out(rod(at(R * 0.895, a, hw * 0.66), at(R * 0.895, a, hw * 0.78), 0.0046, 0.0042, 6)); })], steel, true);
      add([out(lathe([[R * 0.85, f + 0.0024], [R * 0.835, f + 0.0024]], 60)), out(lathe([[R * 0.31, f + 0.0385], [R * 0.3, f + 0.0385]], 48))], pit, true);
    } else {
      // a stepped hub with the axle's bearing in it
      add([out(lathe(([[R * 0.56, f - 0.002], [R * 0.54, hw * 0.6], [R * 0.48, hw * 0.68], [R * 0.36, hw * 0.68]] as P2[]), 40))], cast);
      add([out(lathe(([[R * 0.36, hw * 0.68], [R * 0.36, hw * 0.42], [R * 0.22, hw * 0.42]] as P2[]), 32))], dark);
      add([out(lathe(([[R * 0.22, hw * 0.42], [R * 0.22, hw * 1.18], [0.001, hw * 1.18]] as P2[]), 26))], steel);
    }
  }
  if (main) add([strip(lathe([[rim * 0.99, -hw * 0.8], [rim * 0.99, hw * 0.1], [0.001, hw * 0.1]], 40).rotateY((s * Math.PI) / 2))], pit);
}
