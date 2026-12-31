// The Su-57's landing gear: openings cut in the skin along the doors' outlines, the doors made of the very skin that was cut out (so they
// close flush), the bays behind them, two straight legs that fold forward while their wheels turn over to lie flat above the intakes'
// ducts, and the nose leg with its twin wheels, which folds forward under the cockpit.
//
// Read off photographs on Wikimedia Commons (numbers only):
// - the doors' outlines from "Su-57.jpg" (named in Cyrillic letters), a serial jet from straight below, laid flat on our own body. Each main bay has one big door, from
//   the glove's underside round the engine housing's corner; it hangs outside the leg as long as the gear is out. The nose bay has two long
//   doors that shut again behind the wheels, a short toothed pair that stays open beside the leg, and a narrow plate on the drag brace.
// - the legs from "Su-57 054@TYN (20241121145841).jpg" and "Sukhoi T-50 PAK FA canopy.jpg": a main leg 10 cm behind its axle, its torque links
//   ahead of it; the nose leg leans forward, its fork trails, two long steering jacks lie along the jet, a comb-like mudguard behind the wheels.
// - how high the jet stands (2.24 m from our zero line to the ground) from three photographs of jets on the ground.
// GUESS: how the wheels lie in their bays (the reference jets are never seen with a bay open and the wheel in it), how far the shocks give and
// how far they are drawn in as the legs fold, the braces, what is on the bays' walls, the small parts' sizes.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, dense, join, strip, lathe, rod, tube, roundBox, modelDensity } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { LOW_JOINTS, ductAt, lineY, lowLine, lowY, upY } from './su57Shape';
import { press, Bay, trough, bulkhead, bare, tint, type Door, type Face, type Tint } from './f16Gear';
import { limb, opening, mirrorPlan, slabZ } from './fa18Gear';
import { along, grow, inside, round } from './f35aGear';
import { bolts } from './typhoonGear';
import { cut, gusset, hull } from './gripenGear';
import { band, brake, castWheel, flange, hose as pipework, plate } from './gearDetails';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** how far the ground is below the jet's zero line, standing (`gear.height` in specs.ts) */
const GROUND = -2.24;
/**
 * The main leg (right side): its pin and the way the pin points (rad from outboard forward), how far the leg swings on it (rad), how far it turns the
 * wheel over about its own line (rad) and from which part of the swing on, how long it is from pin to foot folded, by which part of the swing it is
 * drawn in to that, how far the shock gives. Found by trying: the one way of folding that keeps the wheel off the door, the duct and the skins.
 */
const MAIN = { pin: [2.254, -0.174, 2.636], slant: 0.4553, swing: 1.2654, twist: -1.6661, turn: 0.85, long: 1.493, drawn: 0.33, stroke: 0.38 } as const;
/** the nose leg: its pin, its wheels' middle folded */
const NOSE = { pin: [0, -0.53, -3.56], home: [0, -0.366, -4.93], stroke: 0.18 } as const;
const PX = Math.cos(MAIN.slant), PZ = Math.sin(MAIN.slant);
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
export const WHEELS = { main: { r: 0.515, w: 0.34 }, nose: { r: 0.31, w: 0.175, x: 0.155 } } as const;

// The doors' outlines from below, [x, z], right side.
export const SIDE: P2[] = [[2.385, 0.585], [2.405, 1.2], [2.43, 2.1], [2.35, 2.165], [2.345, 2.7], [2.34, 3.148], [2.03, 3.184], [1.85, 3.133], [1.785, 2.525], [1.725, 1.915], [1.64, 1.457], [1.75, 0.925], [1.925, 0.52], [1.995, 0.35], [2.05, 0.546], [2.2, 0.505]];
const TOOTH: P2[] = [[0, -3.965], [0.08, -3.92], [0.15, -3.96], [0.305, -3.87]], HEEL: P2[] = [[0.305, -3.475], [0.24, -3.435], [0.1, -3.425], [0, -3.5]];
export const NOSE_LONG: P2[] = [[0, -5.42], [0.1, -5.47], [0.2, -5.43], [0.305, -5.5], ...[...TOOTH].reverse()];
export const NOSE_SHORT: P2[] = [...TOOTH, ...HEEL];
export const PLATE: P2[] = [[0, -3.5], [0.1, -3.425], [0.1, -2.68], [0.075, -2.57], [0.03, -2.49], [0, -2.46], [-0.03, -2.49], [-0.075, -2.57], [-0.1, -2.68], [-0.1, -3.425]];

const caches = new Map<number, Map<number, number>[]>();
/** (the skin's rows are finer on the jet flown than on one far away) */
const heights = (): Map<number, number>[] => { const k = dense(1); let m = caches.get(k); if (!m) caches.set(k, (m = [])); return m; };
const lines = new Map<number, Map<number, P2[]>>();
/** the line across the underside at j centimetres */
const line = (j: number): P2[] => { const k = dense(1); let m = lines.get(k); if (!m) lines.set(k, (m = new Map())); let r = m.get(j); if (!r) m.set(j, (r = lowLine(j / 100))); return r; };
/** the underside's height at x, z: between two lines across it a centimetre apart, or worked out on the spot where its pieces meet */
export function belly(x: number, z: number): number {
  // (asked millions of times, mostly for places already asked: every answer is kept, in rows under small numbers)
  const u = Math.abs(x), k = Math.round((z + 10) * 2e5), row = (heights()[Math.round(u * 2e5)] ??= new Map());
  let y = row.get(k);
  if (y === undefined) row.set(k, (y = bellyAt(x, z)));
  return y;
}
function bellyAt(x: number, z: number): number {
  const j = Math.floor(z * 100), t = z * 100 - j, v = Math.max(0.002, Math.abs(x));
  if (!LOW_JOINTS.some((b) => b * 100 > j - 0.01 && b * 100 < j + 1.01)) return lineY(line(j), v) * (1 - t) + lineY(line(j + 1), v) * t;
  return lowY(Math.abs(x), z);
}
/** the way in from the underside at x, z */
export const inward = (x: number, z: number, e = 0.012): THREE.Vector3 => V(-(belly(x + e, z) - belly(x - e, z)) / (2 * e), 1, -(belly(x, z + e) - belly(x, z - e)) / (2 * e)).normalize();
export const eased = (x: number, z: number): number => belly(x, z) + 0.0012;
export const ON = { belly: eased, inward };
/** the plate round a bay's mouth behind the skin's edge, open inside `hole` */
export const lip = (plan: P2[], hole: P2[]): THREE.BufferGeometry => press((z, x) => ({ p: V(x, belly(x, z), z), n: inward(x, z) }), grow(plan, 0.03).map(([x, z]): P2 => [z, x]), [hole.map(([x, z]): P2 => [z, x])], 0.006, 0.002);
/** where a bay's wall stands on the plate round its mouth */
export const foot = (x: number, z: number, h = 0.006): P2 => { const n = inward(x, z); return [x + n.x * h, belly(x, z) + n.y * h]; };
/** steps across a bay's mouth, from its far edge back */
const ACROSS = Array.from({ length: 35 }, (_, i) => 1 - (i + 1) / 36);
/** an outline with points every `d` along it, so that what is drawn along it follows the skin's bends */
const finer = (p: P2[], d = 0.04): P2[] => p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d)); return Array.from({ length: n }, (_, k): P2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });

/** A piece of the outer skin (at height `low`): what else lay under the outline is thrown away, but for the jet's upper side (out where the glove is thin, that lies as low as the box the cut is made in). */
export function piece(v: AirframeVisual, paint: THREE.Material, plan: P2[], top: number, low = belly): THREE.BufferGeometry {
  const g = opening(v, paint, plan, top), p = g.attributes.position, keep: number[] = [], back: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const x = Math.abs(p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    // (a cut along the edge of an earlier one leaves pieces without any area)
    const [ax, ay, az] = [1, 2].map((k) => [p.getX(i + k) - p.getX(i), p.getY(i + k) - p.getY(i), p.getZ(i + k) - p.getZ(i)]).reduce((a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
    if (ax * ax + ay * ay + az * az <= 1e-16) continue;
    if (low !== belly && ay > 0) back.push(i, i + 1, i + 2);
    else if (y < low(x, z) + 0.05) keep.push(i, i + 1, i + 2);
  }
  const pick = (from: number[]) => {
    const o = new THREE.BufferGeometry();
    for (const name of Object.keys(g.attributes)) {
      const a = g.attributes[name] as THREE.BufferAttribute, n = a.itemSize, q = new Float32Array(from.length * n);
      from.forEach((k, j) => { for (let c = 0; c < n; c++) q[j * n + c] = a.array[k * n + c]; });
      o.setAttribute(name, new THREE.BufferAttribute(q, n));
    }
    return o;
  };
  if (back.length) {
    const m = new THREE.Mesh(pick(back), paint);
    m.castShadow = m.receiveShadow = true;
    v.body.add(m);
  }
  return pick(keep);
}

/** a bay with a dark seal at its mouth: seen through the joints round the shut doors, its pale edge would shine */
export function sealed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < belly(p.getX(i), p.getZ(i)) + 0.0135) c.setXYZ(i, c.getX(i) * 0.3, c.getY(i) * 0.3, c.getZ(i) * 0.3);
  return g;
}

export type Hung = Door & { face: Face; hinge: THREE.Vector3 };
/** Hangs doors cut from the skin. */
export function doors(v: AirframeVisual, paint: THREE.Material, mats: { lining: THREE.Material; rod: THREE.Material }) {
  const hung: Hung[] = [];
  // (round a fold in the skin, such as where the housing meets the glove, the lining's thickness turns over a hand's breadth, or it would crease)
  const soft = (x: number, z: number) => inward(x, z, 0.04);
  /** a door cut along `plan` (body frame, [x, z]), with its inner panel (outline [z, x]) and that one's dishes */
  const make = (plan: P2[], top: number, hinge: THREE.Vector3, axis: THREE.Vector3, open: number, panel: P2[], dishes: P2[][] = [], cells: P2 = [0.08, 0.05], more: Partial<GearLeg> = {}): Hung => {
    const cutOut = piece(v, paint, plan, top), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, eased(x, z), z).sub(hinge), n: soft(x, z) });
    pivot.position.copy(hinge);
    pivot.name = 'gear-door';
    v.body.add(pivot);
    const edged = cutOut.clone(), en = edged.getAttribute('normal').clone(), ep = edged.getAttribute('position');
    edged.setAttribute('normal', en);
    for (let i = 0; i < en.count; i++) { const m = inward(ep.getX(i), ep.getZ(i)); en.setXYZ(i, -m.x, -m.y, -m.z); }
    const lining = new THREE.Mesh(join(inside(edged, plan, hinge, face, panel, dishes.map((d) => finer(d)), { belly: eased, inward: soft }, undefined, cells)), mats.lining);
    // (what faces inward at all is lit as one smooth sheet, also across the fold)
    const lp = lining.geometry.attributes.position, ln = lining.geometry.attributes.normal, q = new THREE.Vector3();
    for (let i = 0; i < lp.count; i++) { const m = soft(lp.getX(i) + hinge.x, lp.getZ(i) + hinge.z); if (q.fromBufferAttribute(ln, i).dot(m) > 0.6) ln.setXYZ(i, m.x, m.y, m.z); }
    lining.receiveShadow = true;
    pivot.add(lining);
    const skin = new THREE.Mesh(cutOut.translate(-hinge.x, -hinge.y, -hinge.z), paint);
    skin.castShadow = skin.receiveShadow = true;
    skin.userData.skin = true;
    pivot.add(skin);
    const leg: GearLeg = { pivot, axis: axis.clone().normalize(), retractDeg: -open, hideWhenUp: [], door: true, flush: true, ...more }, d = { leg, skin, face, hinge };
    v.gear.push(leg);
    hung.push(d);
    return d;
  };
  /** a jack from the bay (P, body frame) to Q on a door (body frame, the door shut); it follows the door (gear.ts, doorRod) */
  const link = (d: Hung, P: THREE.Vector3, Q: THREE.Vector3, r: number) => {
    const prof: P2[] = [[0, 0], [r * 0.55, 0], [r * 0.55, 0.36], [r * 1.05, 0.37], [r * 1.12, 0.4], [r, 0.41], [r, 0.93], [r * 0.6, 0.95], [r * 0.6, 1], [0, 1]];
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), mats.rod);
    o.castShadow = true;
    o.userData.rodAt = Q.clone().sub(d.hinge).toArray();
    o.userData.rodTo = P.toArray();
    d.leg.pivot.add(o);
    d.leg.hideWhenUp.push(o);
    doorRod(o, d.leg.pivot, v.gear);
  };
  /** with the doors shut nothing they carry may stand below the skin */
  const flush = () => {
    for (const { leg, hinge, skin } of hung) for (const c of leg.pivot.children) {
      const m = c as THREE.Mesh, p = m.geometry?.attributes.position, tone = m.geometry?.attributes.color;
      if (!p || m === skin || m.userData.rodAt) continue;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + hinge.x, z = p.getZ(i) + hinge.z;
        p.setY(i, Math.max(p.getY(i), belly(x, z) + (tone && tone.getX(i) < 0.3 ? 0.0005 : 0.004) / Math.max(0.3, inward(Math.abs(x), z).y) - hinge.y));
      }
    }
  };
  return { make, link, flush };
}

/** Doors, bays and legs, over what buildGearSet made. */
export function buildGearSu57(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy leaves out the gear, the bays and their doors: its belly stays whole)
  if (modelDensity() < 1) return;
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const cast = std(0xb1b3aa, 0.48, 0.14), rib = std(0xaaa897, 0.62, 0.05, { vertexColors: true }), bayMat = std(0xa3a18f, 0.78, 0.04, { vertexColors: true, side: THREE.DoubleSide });
  const chrome = std(0xe4e7e9, 0.14, 0.95), steel = std(0x7c8182, 0.45, 0.5), dark = std(0x26292b, 0.6, 0.3), rubber = std(0x141516, 0.7, 0.1), led = std(0xf1f4f5, 0.18, 0.5, { side: THREE.DoubleSide }), pale = std(0xd4d5d1, 0.5, 0.05), red = std(0xa5352a, 0.6, 0.05), brass = std(0x9c8250, 0.4, 0.75);
  const put = (to: THREE.Object3D, gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
    return o;
  };
  const { make, link, flush } = doors(v, paint, { lining: rib, rod: dark });
  /** a lug standing on a door's inner face at z, x with its pin `h` up along `dir`; the pin's middle (door's frame) */
  const lug = (d: Hung, z: number, x: number, h: number, dir: THREE.Vector3, q = 0.024): THREE.Vector3 => {
    const f = d.face(z, x), p = f.p.clone().addScaledVector(f.n, h), e = (k: number) => dir.clone().multiplyScalar(k);
    put(d.leg.pivot, [...[-0.02, 0.02].map((k) => limb([f.p.clone().addScaledVector(f.n, 0.016).add(e(k)), p.clone().add(e(k))], [q * 1.25, q * 0.7], 10)), rod(p.clone().add(e(-0.032)), p.clone().add(e(0.032)), q * 0.46, q * 0.46, 10)], cast);
    return p;
  };
  const legs = v.gear.filter((g) => g.rig), Zax = V(0, 0, 1);

  // ---------------------------------------------------------------------------
  // the main bays: a flat well for the wheel over the duct, a channel behind it for the leg
  // ---------------------------------------------------------------------------
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], swap = (p: P2[]): P2[] => p.map(([x, z]): P2 => [z, X(x)]);
    // --- the door: hung on the glove's outer edge
    const a = V(X(2.408), -0.318, 0.585), b = V(X(2.42), -0.33, 2.1), h = a.clone().lerp(b, 0.5), axis = b.clone().sub(a).multiplyScalar(s);
    const one = make(mirrorPlan(s, SIDE), -0.2, h, axis, 97.5, swap(grow(SIDE, -0.035)),
      [[P(0.72, 2.18), P(1.05, 2.18), P(1.05, 1.86), P(0.72, 2.02)], [P(1.14, 2.18), P(1.62, 2.18), P(1.62, 1.74), P(1.42, 1.75), P(1.14, 1.84)], [P(1.72, 2.18), P(2.04, 2.18), P(2.04, 1.85), P(1.72, 1.79)], [P(2.24, 2.18), P(2.62, 2.18), P(2.62, 1.9), P(2.24, 1.86)], [P(2.72, 2.17), P(3.06, 2.16), P(3.06, 1.96), P(2.72, 1.92)]].map((q) => round(q, 0.045)), [0.09, 0.03]);
    const on = (z: number) => a.clone().lerp(b, (z - a.z) / (b.z - a.z)).sub(h);
    for (const z of [0.78, 1.06, 1.68, 2.0]) {
      const f = (x: number, up: number) => { const q = one.face(z, X(x)); return q.p.addScaledVector(q.n, up); }, o = on(z).add(V(0, 0.024, 0));
      put(one.leg.pivot, [limb([f(1.95, 0.018), f(2.08, 0.034), f(2.2, 0.036), f(2.32, 0.032), o], [0.011, 0.016, 0.018, 0.017, 0.013], 10), rod(o.clone().add(V(0, 0, -0.034)), o.clone().add(V(0, 0, 0.034)), 0.0135, 0.0135, 14)], cast);
    }
    {
      const q = lug(one, 1.84, X(2.14), 0.05, Zax, 0.024);
      link(one, V(X(2.3), -0.1, 1.84), q.add(h), 0.024);
      put(one.leg.pivot, bolts(one.face, finer(grow(SIDE, -0.02), 0.09).map(([x, z]): P2 => [z, X(x)]), 0.0042, 0.024), steel, true);
      put(one.leg.pivot, [strip(press(one.face, slabZ(2.38, 2.52, Math.min(X(2.02), X(2.14)), Math.max(X(2.02), X(2.14))), [], 0.0014, 0.0085))], red, true);
    }

    // --- the bay
    const bay = new Bay(), mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const Z0 = 0.62, Z1 = 3.2, IN = along([[0.3, 1.985], [0.52, 1.92], [0.925, 1.745], [1.457, 1.635], [1.915, 1.72], [2.525, 1.78], [3.133, 1.845], [3.3, 1.86]]), OUT = along([[0.3, 2.39], [1.2, 2.41], [2.1, 2.435], [2.165, 2.358], [3.3, 2.348]]);
    /** round the duct from its side up over its back, a finger off its skin; how far out that is at height y */
    const over = (z: number, a: number): P2 => ductAt(z, a, 0.016), wall = (z: number) => over(z, 0)[0];
    const top = (x: number, z: number) => upY(x, z) - 0.021, well = along([[0.3, 1.075], [1.8, 1.075], [3.2, 1.3]]);
    /** the way round the duct at which the bay's inner wall leaves it: lower down where the duct is wider than the wall is out, or the wall would cut into it */
    const from = (z: number): number => { let a = -0.35; for (const x = IN(z) - 0.02; a > -1.35 && over(z, a)[0] > x; a -= 0.02); return a; };
    const right = (z: number): P2[] => {
      const i = IN(z), o = OUT(z), e = well(z), a0 = from(z), round = Array.from({ length: 15 }, (_, k) => over(z, a0 + (k / 14) * (Math.PI / 2 - a0))), w = Math.min(i - 0.02, round[0][0]);
      const up = round.map(([x, y]): P2 => [z < 1.95 ? Math.min(i - 0.02, x) : x, y]), n = up[up.length - 1];
      return [foot(i - 0.006, z), [i - 0.02, belly(i - 0.02, z) + 0.03], [w, belly(w, z) + 0.035], ...up, [e, n[1]], ...Array.from({ length: 15 }, (_, k): P2 => { const x = e + (o + 0.03 - e) * (k / 14); return [x, top(x, z)]; }), [o + 0.03, belly(Math.min(2.44, o + 0.03), z) + 0.03], foot(o + 0.004, z)];
    };
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(-17, -1));
    // (ahead of z 0.62 and round the door's teeth the lip alone closes the joint)
    bay.add(trough(sec, [Z0, 0.7, 0.8, 0.925, 1.05, 1.2, 1.35, 1.457, 1.6, 1.75, 1.93, 1.97, 2.1, 2.165, 2.3, 2.5, 2.7, 2.9, 3.05, 3.133, Z1]), 0.86);
    for (const z of [Z0, Z1]) bay.add(bulkhead(sec(z), mir(ACROSS.map((t): P2 => foot(IN(z) + (OUT(z) - IN(z)) * t, z, 0.002))), z), z < 2 ? 0.9 : 0.8);
    // (the front corner of the mouth, below the wall ahead: a shallow box)
    bay.add(trough((z) => mir([foot(IN(z) - 0.004, z), ...Array.from({ length: 16 }, (_, k) => foot(IN(z) - 0.004 + (OUT(z) + 0.004 - IN(z)) * (k / 15), z, 0.05)), foot(OUT(z), z)]), [0.33, 0.4, 0.45, 0.5, 0.55, Z0]), 0.6);
    const X2 = (p: P2[]): P2[] => p.map(([x, z]): P2 => [X(x), z]);
    bay.add(strip(lip(X2(grow(SIDE, 0.02)), X2(grow(SIDE, -0.004)))), 1.1);
    for (const [z, w, dp, t] of [[0.95, 0.014, 0.018, 0.9], [1.93, 0.02, 0.03, 1.0], [2.32, 0.02, 0.03, 1.0], [2.9, 0.02, 0.03, 1.0]] as const) bay.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, q: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, q, l, Math.min(r, w * 0.3, q * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 26), t);
    const TEAL: Tint = [0.22, 0.42, 0.44], GOLD: Tint = [0.6, 0.46, 0.16];
    // uprights on the duct's side and on the wall behind
    for (let z = 0.75; z < 3.1; z += 0.15) { const a0 = from(z), x = Math.min(IN(z) - 0.02, over(z, a0)[0]), y0 = belly(x, z) + 0.05, y1 = over(z, a0 + 0.05)[1]; if (y1 > y0 + 0.05) box(x + 0.004, (y0 + y1) / 2, z, 0.014, y1 - y0, 0.02, 1.0, 0.003); }
    for (const x of [1.95, 2.1, 2.25]) { const y0 = belly(x, 3.18) + 0.05, y1 = top(x, 3.18) - 0.01; box(x, (y0 + y1) / 2, 3.188, 0.014, y1 - y0, 0.022, 1.0, 0.003); }
    // hydraulic lines along the duct's wall, black bundles with clips under the roof, a bottle, boxes
    for (let k = 0; k < 3; k++) {
      const q = (z: number, d = 0): [number, number, number] => { const p = over(z, -0.1 - k * 0.09 - d * 3); return [p[0] + 0.012, p[1], z]; };
      pipe(0.0075, k === 1 ? TEAL : 0.75, q(0.7), q(1.0), q(1.5, 0.02), q(2.0, 0.01), q(2.5), q(3.1, 0.02));
      pipe(0.0085, 0.13, [2.31 + k * 0.022, -0.06, 0.7], [2.32 + k * 0.022, -0.075, 1.2], [2.33 + k * 0.022, -0.085, 1.8], [2.3 + k * 0.02, -0.09, 2.3]);
    }
    for (const z of [0.9, 1.4, 1.95]) box(2.34, -0.075, z, 0.085, 0.035, 0.016, GOLD, 0.003);
    for (const [x, y, z, w, q, l, t] of [[wall(2.35) + 0.04, -0.42, 2.25, 0.07, 0.13, 0.2, 1.08], [wall(2.85) + 0.04, -0.62, 2.85, 0.07, 0.14, 0.16, 0.42], [2.2, -0.3, 3.15, 0.14, 0.1, 0.07, 1.05], [2.02, -0.2, 3.13, 0.1, 0.12, 0.09, 0.42]] as const) box(x, y, z, w, q, l, t);
    bay.add(rod(V(X(wall(2.5) + 0.05), -0.82, 2.3), V(X(wall(2.7) + 0.05), -0.8, 2.65), 0.036, 0.036, 18), [0.62, 0.22, 0.16]);
    // the pin's two bearings, the brace's bracket, the jack's fork
    {
      const [px, py, pz] = MAIN.pin, u = V(PX, 0, -PZ), at = (k: number) => V(X(px + u.x * k), py, pz + u.z * k);
      bay.add(rod(at(0.1), at(0.14), 0.062, 0.062, 22), 1.05);
      bay.add(rod(at(-0.3), at(-0.24), 0.07, 0.07, 22), 1.05);
      bay.add(rod(at(-0.31), at(-0.3), 0.036, 0.036, 6), 0.6);
      box(px - 0.27 * u.x, py + 0.09, pz + 0.27 * PZ, 0.12, 0.09, 0.1);
      for (const e of [-0.032, 0.032]) box(2.2 + e, -0.08, 3.1, 0.014, 0.1, 0.12);
    }
    one.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.9, 0.05)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bay
  // ---------------------------------------------------------------------------
  let shortDoor: Hung | null = null;
  {
    for (const s of [-1, 1]) {
      const X = (x: number) => s * x, swap = (p: P2[]): P2[] => p.map(([x, z]): P2 => [z, X(x)]);
      const hingeOf = (za: number, zb: number) => { const ya = belly(0.303, za) + 0.02, yb = belly(0.303, zb) + 0.02; return { h: V(X(0.301), (ya + yb) / 2, (za + zb) / 2), axis: V(0, s * (yb - ya), s * (zb - za)) }; };
      // --- the long door: it shuts again behind the wheels, whether they go up or down
      const A = hingeOf(-5.45, -3.9), long = make(mirrorPlan(s, NOSE_LONG), -0.45, A.h, A.axis, 96, swap(grow(NOSE_LONG, -0.022).map(([x, z]): P2 => [Math.min(x, 0.262), z])),
        [[-5.32, -5.0], [-4.92, -4.56], [-4.48, -4.1]].map(([a, b]) => round([[a, X(0.05)], [a, X(0.235)], [b, X(0.235)], [b, X(0.05)]], 0.035)), [0.09, 0.025], { door: undefined, cycle: true });
      // --- the short one beside the leg
      const B = hingeOf(-3.87, -3.475), short = make(mirrorPlan(s, NOSE_SHORT), -0.45, B.h, B.axis, 87, swap(grow(NOSE_SHORT, -0.022).map(([x, z]): P2 => [Math.min(x, 0.262), z])), [round([[-3.82, X(0.05)], [-3.8, X(0.22)], [-3.53, X(0.22)], [-3.53, X(0.05)]], 0.035)], [0.09, 0.025]);
      shortDoor ??= short;
      for (const [d, zs, q] of [[long, [-5.2, -4.74, -4.2], A], [short, [-3.78, -3.56], B]] as const) for (const z of zs) {
        const f = (x: number, up: number) => { const w = d.face(z, X(x)); return w.p.addScaledVector(w.n, up); }, o = V(0, ((z - q.h.z) * q.axis.y) / q.axis.z, z - q.h.z);
        put(d.leg.pivot, [limb([f(0.14, 0.018), f(0.2, 0.032), f(0.26, 0.03), o], [0.01, 0.0135, 0.0125, 0.009], 10), rod(o.clone().add(V(0, 0, -0.03)), o.clone().add(V(0, 0, 0.03)), 0.011, 0.011, 12)], cast);
      }
      { const q = lug(long, -4.4, X(0.2), 0.045, Zax, 0.017); link(long, V(X(0.27), -0.36, -4.4), q.add(A.h), 0.013); }
      { const q = lug(short, -3.67, X(0.2), 0.04, Zax, 0.015); link(short, V(X(0.27), -0.4, -3.67), q.add(B.h), 0.012); }
      // (the oblong access panel the photographs show on its outside is painted; its bolts show inside)
      put(short.leg.pivot, bolts(short.face, [-3.84, -3.74, -3.64, -3.54].flatMap((z): P2[] => [[z, X(0.034)], [z, X(0.244)]]), 0.0035), steel, true);
    }
    const bay = new Bay(), Za = -5.5, Zb = -3.435, W = 0.312, roofY = along([[Za, -0.17], [-5.32, -0.033], [-4.4, -0.033], [-4.2, -0.07], [-3.9, -0.24], [Zb, -0.3]]);
    const sec = (z: number): P2[] => { const r = roofY(z), y = belly(0.3, z), f = foot(0.306, z); return [[-f[0], f[1]], [-W, y + 0.03], [-W, r - 0.03], [-W + 0.03, r], [0, r], [W - 0.03, r], [W, r - 0.03], [W, y + 0.03], f]; };
    bay.add(trough(sec, [Za, -5.4, -5.3, -5.1, -4.9, -4.7, -4.5, -4.35, -4.2, -4.05, -3.9, -3.75, -3.6, Zb]), 0.86);
    bay.add(bulkhead(sec(Za), ACROSS.map((t) => t * 2 - 1).map((t): P2 => foot(0.306 * t, Za, 0.002)), Za), 0.9);
    // the rear wall is open to the groove the drag brace lies in
    const G = 0.106, lid = -0.4, gz = -2.45, across = ACROSS.map((t) => t * 2 - 1);
    const rear = [...sec(Zb), ...across.filter((t) => t * 0.306 > G).map((t): P2 => foot(0.306 * t, Zb, 0.002)), [G, belly(G, Zb) + 0.004] as P2, [G, lid] as P2, [-G, lid] as P2, [-G, belly(G, Zb) + 0.004] as P2, ...across.filter((t) => t * 0.306 < -G).map((t): P2 => foot(0.306 * t, Zb, 0.002))];
    bay.add(new THREE.ShapeGeometry(new THREE.Shape(rear.map(([x, y]) => new THREE.Vector2(x, y)))).translate(0, 0, Zb), 0.82);
    const gs = (z: number): P2[] => { const w = z < -2.68 ? G : 0.006 + 0.1 * Math.sqrt(Math.max(0, (gz - z) / (gz + 2.68))), y = belly(w, z) + 0.006; return [[-w, y], [-w, lid], [w, lid], [w, y]]; };
    bay.add(trough(gs, [Zb, -3.2, -2.95, -2.7, -2.62, -2.55, -2.5, -2.47, gz]), 0.7);
    const mouth: P2[] = [...NOSE_LONG.slice(0, 4), ...HEEL.slice(0, 3), ...PLATE.slice(2, 9), ...[...HEEL.slice(0, 3)].reverse().map(([x, z]): P2 => [-x, z]), ...NOSE_LONG.slice(1, 4).reverse().map(([x, z]): P2 => [-x, z])];
    bay.add(strip(lip([[-0.33, -5.53], [0.33, -5.53], [0.33, -3.4], [0.14, -3.4], [0.14, -2.43], [-0.14, -2.43], [-0.14, -3.4], [-0.33, -3.4]], grow(mouth, -0.003))), 1.1);
    const box = (x: number, y: number, z: number, a: number, q: number, l: number, t: Tint | number = 1.05) => bay.add(roundBox(a, q, l, Math.min(0.008, a * 0.3, q * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 6, 26), t);
    for (let z = -5.36; z < -3.9; z += 0.16) for (const x of [-1, 1]) { const r = roofY(z), y = belly(0.3, z) + 0.05; box(x * (W - 0.006), (r + y) / 2, z, 0.014, r - y, 0.02, 1.02); }
    for (const x of [-1, 1]) for (const y of [-0.52, -0.3]) box(x * (W - 0.006), y, -4.62, 0.012, 0.014, 1.55, 0.95);
    for (const z of [-5.2, -4.95, -4.7, -4.45, -4.2]) box(0, roofY(z) - 0.01, z, 0.58, 0.02, 0.02, 0.92);
    for (const x of [-1, 1]) for (let k = 0; k < 3; k++) pipe(0.0075, k === 1 ? 0.13 : [0.3, 0.46, 0.47], [x * 0.292, -0.2 - k * 0.028, -5.4], [x * 0.29, -0.19 - k * 0.028, -4.9], [x * 0.292, -0.22 - k * 0.028, -4.2], [x * 0.288, -0.32 - k * 0.028, -3.5]);
    for (const [x, y, z, a, q, l, t] of [[0.28, -0.42, -5.1, 0.045, 0.1, 0.18, 1.05], [-0.28, -0.42, -4.95, 0.045, 0.1, 0.14, 0.4], [0.275, -0.4, -4.05, 0.05, 0.1, 0.12, 1.02], [-0.275, -0.4, -4.1, 0.05, 0.1, 0.16, 0.42], [-0.14, -0.22, -5.42, 0.14, 0.09, 0.09, 1], [0.12, -0.24, -5.44, 0.12, 0.13, 0.07, 0.4]] as const) box(x, y, z, a, q, l, t);
    // the leg's trunnion blocks, the forks of the brace and the jack
    for (const s of [-1, 1]) box(s * 0.268, NOSE.pin[1], NOSE.pin[2], 0.08, 0.12, 0.13);
    for (const e of [-0.04, 0.04]) { box(e, -0.45, -2.72, 0.012, 0.1, 0.09); box(e, -0.16, -4.16, 0.012, 0.13, 0.08); }
    shortDoor!.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.7, -0.07)), bayMat, v.body, false));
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
    r.stow = 0;
    const brace = (kind: 'fold' | 'jack', m1: THREE.Object3D, m2: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, l1: number, l2: number, pole = V(0, 1, 0)) => {
      r.braces.push({ kind, m1, m2, p, q, l1, l2, pole });
      leg.hideWhenUp.push(m1, m2);
    };
    /** something drawn `l` long up y, for a part that is stretched to its length */
    const unit = (g: THREE.BufferGeometry, l: number) => strip(g.scale(1, 1 / l, 1)), lz = (p: P2[], l: number) => unit(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 22), l);
    /** a torque link, `l` long up y: two cast cheeks that close in on its joint, a web between them, a wide eye at its root */
    const link2 = (l: number, w0: number, w1: number, q = 0.024) => {
      const c = new THREE.Shape([[-w0, 0.012], [w0, 0.012], [w1, l - 0.004], [-w1, l - 0.004]].map(([x, y]) => new THREE.Vector2(x, y)));
      const cheeks = [-1, 1].map((e) => { const g = cut(hull([[0, 0, q], [0, l, q * 0.65]]), -0.0065, 0.0065), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + e * (w0 + (w1 - w0) * Math.min(1, Math.max(0, p.getY(i) / l)))); return unit(g, l); });
      return [...cheeks, unit(new THREE.ExtrudeGeometry(c, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006), l), unit(new THREE.CylinderGeometry(q * 0.96, q * 0.96, w0 * 2 + 0.026, 24).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(q * 0.63, q * 0.63, w1 * 2 + 0.02, 18).rotateZ(Math.PI / 2).translate(0, l, 0), l)];
    };
    const banded = (p: THREE.Vector3[], q: number, at: number[], to: THREE.Object3D = leg.pivot) => {
      const h = pipework(p, q), c = new THREE.CatmullRomCurve3(p), d = 0.007 / c.getLength();
      put(to, [h.hose], rubber, true);
      put(to, [h.ends], steel, true);
      put(to, at.map((t) => rod(c.getPointAt(Math.max(0, t - d)), c.getPointAt(Math.min(1, t + d)), q * 1.22, q * 1.22, 10)), steel, true);
    };
    const tubeOf = (q: number, l: number) => lz([[0.001, -q], [q * 0.8, -q], [q * 0.8, 0.02], [q * 1.12, 0.03], [q * 1.12, l - 0.05], [q * 1.3, l - 0.045], [q * 1.3, l], [0.001, l]], l), ram = (q: number, l: number) => lz([[0.001, -q], [q, -q], [q, 0.02], [q * 0.74, 0.03], [q * 0.74, l], [0.001, l]], l);
    if (s) {
      /** a point of the jet's right side, in the leg's frame */
      const L = (x: number, y: number, z: number) => V(s * x, y, z).sub(H), [px, py, pz] = MAIN.pin, W = seat[0], wx = Math.abs(W.x + H.x), wy = W.y + H.y, wz = W.z + H.z;
      {
        leg.axis.set(PX, 0, -s * PZ);
        leg.retractDeg = MAIN.swing / D2R;
        leg.turn = { o: null, axis: V(0, -1, 0), angle: s * MAIN.twist, from: MAIN.turn };
        r.dir.set(0, -1, 0);
        r.extend = MAIN.stroke;
        r.draw = MAIN.long - (py - wy);
        r.drawBy = MAIN.drawn;
      }
      /** on the strut's line at height y, `x` outboard and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(px + x, y, pz + z), ring = (y0: number, y1: number, q: number, seg = 32) => rod(on(y0), on(y1), q, q, seg), pin = (k: number) => V(s * PX * k, 0, -PZ * k);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, q = 0.01) => strip(roundBox(w, h, l, Math.min(q, w * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z));
      // --- the head on its slanted pin, the long cylinder with its collars, the stack of rings at its foot
      put(leg.pivot, [
        rod(pin(-0.24), pin(0.1), 0.042, 0.042, 24), limb([pin(-0.2), pin(-0.1), on(-0.33, 0, 0), on(-0.45)], [0.05, 0.062, 0.078, 0.082], 22), limb([on(-0.11), on(-0.17), on(-0.3), on(-0.62), on(-1.18)], [0.045, 0.062, 0.078, 0.086, 0.084], 34),
        ring(-0.5, -0.516, 0.094), ring(-0.72, -0.75, 0.095), ring(-0.95, -0.966, 0.092), ring(-1.17, -1.2, 0.1),
        // the lugs: ahead for the torque links, inboard for the brace, behind for the jack
        ...[-0.036, 0.036].map((q) => limb([on(-1.17, q * 0.9, -0.06), on(-1.175, q, -0.115)], [0.034, 0.024], 12)), rod(on(-1.175, -0.056, -0.115), on(-1.175, 0.056, -0.115), 0.0135, 0.0135, 12),
        ...[-0.022, 0.022].map((q) => limb([on(-0.735, -0.05, q), on(-0.72, -0.115, q)], [0.036, 0.024], 12)), rod(on(-0.72, -0.115, -0.04), on(-0.72, -0.115, 0.04), 0.0135, 0.0135, 12),
        ...[-0.022, 0.022].map((q) => limb([on(-0.36, q, 0.05), on(-0.35, q, 0.115)], [0.04, 0.026], 12)), rod(on(-0.35, -0.04, 0.115), on(-0.35, 0.04, 0.115), 0.0135, 0.0135, 12),
        // a valve block and the slim cylinder of the shrinking gear down its back
        block(on(-0.86, 0.02, 0.095), 0.075, 0.09, 0.045), rod(on(-0.56, 0.03, 0.115), on(-0.8, 0.03, 0.115), 0.02, 0.02, 14), rod(on(-0.53, 0.03, 0.115), on(-0.56, 0.03, 0.115), 0.026, 0.026, 14),
      ], cast);
      // (the stack of rings at its foot is dark)
      put(leg.pivot, [...[0, 1, 2, 3, 4].map((k) => ring(-1.2 - k * 0.02, -1.213 - k * 0.02, 0.1 - k * 0.002)), ring(-1.2, -1.3, 0.084)], dark);
      put(leg.pivot, [flange(on(-0.9505), on(-0.8), 0.091, 0.005, 14, 0.005).heads, flange(on(-0.7505), on(-0.5), 0.0945, 0.004, 12, 0.005).heads, rod(pin(0.1), pin(0.112), 0.026, 0.026, 6), rod(pin(-0.24), pin(-0.252), 0.026, 0.026, 6), rod(on(-0.8, 0.03, 0.115), on(-0.84, 0.03, 0.115), 0.011, 0.011, 10),
        ...[-0.6, -0.85, -1.08].map((y, i) => band(on(y + 0.01), on(y - 0.01), 0.5, 0.086, 0.013, V(-s * (0.4 + i * 0.3), 0, 1)))], steel, true);
      { const d = plate(on(-0.71), on(-0.6), 0.087, 0.9, V(s, 0, -0.5), 6); put(leg.pivot, [d.sheet], dark, true); put(leg.pivot, [d.print], pale, true); }
      for (const q of [0, 1, 2]) banded([L(px - 0.12, -0.14, pz + 0.12 + q * 0.02), on(-0.36, -0.06 + q * 0.02, 0.1), on(-0.6, -0.055 + q * 0.018, 0.092), on(-0.9, -0.06 + q * 0.018, 0.09), on(-1.14, -0.05 + q * 0.018, 0.092)], 0.0075, [0.3 + q * 0.07, 0.62 - q * 0.04, 0.9]);
      // --- the piston, the foot with its stub to the axle, the brake
      const A = (x: number) => L(x, wy, wz), F = wy + 0.16;
      put(low, [rod(on(-1.24 + MAIN.stroke + 0.12), on(F), 0.06, 0.06, 36)], chrome);
      put(low, [
        limb([on(F + 0.006), on(F), on(wy + 0.06), on(wy - 0.05), on(wy - 0.085)], [0.066, 0.075, 0.08, 0.07, 0.05], 32), limb([on(wy + 0.015), L(px + 0.1, wy + 0.004, (pz + wz) / 2), A(wx - 0.24), A(wx - 0.17)], [0.074, 0.066, 0.058, 0.055], 26), rod(A(wx - 0.18), A(wx + 0.06), 0.045, 0.04, 22),
        ...[-0.036, 0.036].map((q) => limb([on(wy + 0.11, q * 0.9, -0.05), on(wy + 0.115, q, -0.11)], [0.034, 0.024], 12)), rod(on(wy + 0.115, -0.056, -0.11), on(wy + 0.115, 0.056, -0.11), 0.0135, 0.0135, 12), rod(on(wy - 0.08), on(wy - 0.11), 0.026, 0.02, 16), block(on(wy + 0.05, -0.03, 0.085), 0.06, 0.06, 0.04, 0.006),
        strip(new THREE.TorusGeometry(0.022, 0.007, 8, 20).rotateY(Math.PI / 2).translate(on(wy - 0.13).x, on(wy - 0.13).y, on(wy - 0.13).z)),
      ], cast);
      put(low, [flange(on(F + 0.0005), on(F - 0.2), 0.074, 0.004, 12, 0.0045).heads, rod(on(wy + 0.05, -0.04, 0.105), on(wy + 0.05, -0.04, 0.125), 0.0095, 0.0095, 6)], steel, true);
      {
        const b2 = brake({ c: A(wx), to: V(-s, 0, 0), x: 0.105, reach: 0.045, pistons: [20, 65, 110, 155, 200, 245, 290, 335], r: 0.16, q: 0.03, disc: 0.225 });
        put(low, [b2.cast, b2.discs], std(0x54585a, 0.55, 0.25));
        put(low, [b2.caps, b2.pipe], steel, true);
        banded([on(wy + 0.05, -0.04, 0.125), L(px + 0.08, wy + 0.14, wz + 0.26), L(wx - 0.17, wy + 0.17, wz + 0.09)], 0.008, [0.5], low);
      }
      const w = r.wheels[0];
      w.position.copy(W);
      low.add(w);
      wheel(w, WHEELS.main.r, WHEELS.main.w, s, true);
      {
        const l = 0.455, pair = () => { const o = put(r.lower.parent!, link2(l, 0.034, 0.016, 0.026), cast); put(o, [unit(new THREE.CylinderGeometry(0.0125, 0.0125, 0.058, 12).rotateZ(Math.PI / 2).translate(0, l, 0), l)], steel, true); return o; };
        r.links = { upper: pair(), lower: pair(), a: on(-1.175, 0, -0.115), b: on(wy + 0.115, 0, -0.11), l1: l, l2: l, pole: V(0, 0, -1), across: V(1, 0, 0) };
        // the brakes' hose, from the cylinder's back in a loop to the union on the foot
        const a = on(-1.16, -0.03, 0.105), b2 = on(wy + 0.08, -0.03, 0.115), h = a.distanceTo(b2), loop = new THREE.Group(), path = [V(0, 0, 0), V(0, h * 0.08, 0.04), V(0, h * 0.4, 0.085), V(0, h * 0.8, 0.045), V(0, h, 0)];
        r.lower.parent!.add(loop);
        put(loop, [unit(tube(path, 0.0085, 8, 34), h)], rubber);
        r.loops = [{ o: loop, a, b: b2 }];
      }
      // --- the brace inboard, from a point on the pin's own line (so it swings with the leg); the jack behind that pulls the leg up
      {
        const p = V(s * (px - PX * 0.27), py + 0.045, pz + PZ * 0.27), q = on(-0.72, -0.115, 0), d = p.distanceTo(q.clone().add(H)), l1 = d * 0.56, l2 = d * 0.56;
        brace('jack', put(v.body, [tubeOf(0.024, l1)], cast), put(v.body, [ram(0.026, l2)], cast), p, q, l1, l2);
        const j = V(s * 2.2, -0.075, 3.1), g = on(-0.35, 0, 0.115);
        brace('jack', put(v.body, [tubeOf(0.032, 0.36)], cast), put(v.body, [ram(0.03, 0.36)], chrome), j, g, 0.36, 0.36);
      }
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), W = seat[0].clone().setX(0), wy = W.y + H.y, wz = W.z + H.z;
      // (the leg leans forward: its foot stands ahead of the axle)
      const footAt = V(0, -1.62, -3.79), u = footAt.clone().sub(H).normalize(), k = u.z / u.y, tilt = Math.atan(k);
      const d0 = W.clone(), d1 = V(0, NOSE.home[1] - H.y, NOSE.home[2] - H.z);
      leg.axis.set(1, 0, 0);
      leg.lead = true;
      r.dir.copy(u);
      r.extend = NOSE.stroke;
      // how far the shock is drawn in for the wheels to come home, and how far the leg swings then
      { const b = d0.dot(u), c = d0.lengthSq() - d1.lengthSq(); r.draw = -b + Math.sqrt(b * b - c); }
      r.drawBy = 0.5;
      { const e = d0.clone().addScaledVector(u, r.draw), ang = (q: THREE.Vector3) => Math.atan2(-q.z, -q.y), t = ang(d1) - ang(e); leg.retractDeg = (t < 0 ? t + 2 * Math.PI : t) / D2R; }
      /** on the leg's line at height y, `x` beside and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(x, y, H.z + (y - H.y) * k + z), ring = (y0: number, y1: number, q: number, seg = 32) => rod(on(y0), on(y1), q, q, seg);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, q = 0.01) => strip(roundBox(w, h, l, Math.min(q, w * 0.3, h * 0.3, l * 0.3)).rotateX(tilt).translate(p.x, p.y, p.z));
      put(leg.pivot, [
        // the head: a stout trunnion across the bay, two struts down to the cylinder
        limb([on(H.y, -0.235), on(H.y, -0.15), on(H.y), on(H.y, 0.15), on(H.y, 0.235)], [0.034, 0.042, 0.06, 0.042, 0.034], 26), limb([on(-0.5), on(-0.56), on(-0.8), on(-1.27)], [0.05, 0.062, 0.064, 0.063], 34), ...[-1, 1].map((e) => limb([on(H.y - 0.01, e * 0.19), on(-0.76, e * 0.11), on(-0.92, e * 0.045)], [0.03, 0.026, 0.03], 14)),
        ring(-0.93, -0.95, 0.072), ring(-1.02, -1.16, 0.078), ring(-1.24, -1.285, 0.074),
        // the lug behind for the drag brace, the one ahead for the jack
        ...[-0.026, 0.026].map((e) => limb([on(-0.86, e, 0.04), on(-0.83, e, 0.12)], [0.042, 0.026], 14)), rod(on(-0.83, -0.046, 0.12), on(-0.83, 0.046, 0.12), 0.015, 0.015, 14),
        ...[-0.024, 0.024].map((e) => limb([on(-0.66, e, -0.04), on(-0.64, e, -0.1)], [0.036, 0.024], 14)), rod(on(-0.64, -0.042, -0.1), on(-0.64, 0.042, -0.1), 0.0135, 0.0135, 14),
        // the steering: two long jacks lying along the jet either side, their yokes on a cross block
        block(on(-1.09, 0, 0), 0.24, 0.085, 0.11, 0.016), block(on(-1.1, 0, 0.09), 0.09, 0.1, 0.08),
        ...[-1, 1].flatMap((e) => [rod(on(-1.0, e * 0.125, -0.3), on(-1.12, e * 0.125, 0.04), 0.036, 0.036, 22), rod(on(-0.995, e * 0.125, -0.315), on(-1.0, e * 0.125, -0.3), 0.028, 0.034, 22), block(on(-1.125, e * 0.125, 0.06), 0.075, 0.085, 0.075), rod(on(-1.13, e * 0.125, 0.09), on(-1.22, e * 0.125, 0.33), 0.032, 0.032, 22), rod(on(-1.22, e * 0.125, 0.33), on(-1.225, e * 0.125, 0.343), 0.03, 0.022, 22)]),
        // the ears of the torque links ahead
        ...[-0.032, 0.032].map((e) => limb([on(-1.22, e, -0.05), on(-1.21, e, -0.105)], [0.03, 0.021], 12)), rod(on(-1.21, -0.05, -0.105), on(-1.21, 0.05, -0.105), 0.0125, 0.0125, 12),
        limb([on(-0.8, 0.0, -0.05), on(-0.8, -0.03, -0.1)], [0.028, 0.026], 10), limb([on(-0.62, 0.05, -0.02), on(-0.6, 0.1, -0.08)], [0.022, 0.02], 10),
      ], cast);
      put(leg.pivot, [-1, 1].flatMap((e) => [[-1.052, -0.155], [-1.18, 0.225]].map(([y, z]) => rod(on(y, e * 0.125, z - 0.013), on(y - 0.0095, e * 0.125, z + 0.013), 0.0375, 0.0375, 22))), red, true);
      put(leg.pivot, [flange(on(-1.2855), on(-1.1), 0.072, 0.004, 12, 0.0045).heads, flange(on(-1.0195), on(-1.2), 0.077, 0.004, 12, 0.0045).heads, ...[-1, 1].map((e) => rod(on(H.y, e * 0.235), on(H.y, e * 0.244), 0.026, 0.026, 6))], steel, true);
      // --- the big landing light on the leg's front, two small round ones above it
      for (const [x, y, z, q] of [[-0.03, -0.82, -0.14, 0.105], [0.1, -0.6, -0.11, 0.045], [-0.1, -0.62, -0.1, 0.035]] as const) {
        const p = on(y, x, z), turned = (g: THREE.BufferGeometry) => strip(g.rotateX(-Math.PI / 2).translate(p.x, p.y, p.z));
        put(leg.pivot, [turned(new THREE.LatheGeometry([[0.001, -0.62], [0.4, -0.58], [0.8, -0.36], [1, -0.04], [1, 0.13], [0.94, 0.15], [0.93, 0.02]].map(([a, b]) => new THREE.Vector2(a * q, b * q)), 32))], cast);
        put(leg.pivot, [turned(new THREE.LatheGeometry([[0.001, -0.32], [0.4, -0.27], [0.75, -0.11], [0.94, 0.06]].reverse().map(([a, b]) => new THREE.Vector2(a * q, b * q)), 32))], led);
        put(leg.pivot, [rod(p.clone().add(V(0, 0, -q * 0.13)), p.clone().add(V(0, 0, q * 0.1)), q * 0.92, q * 0.92, 28)], pm.lens).receiveShadow = false;
      }
      { const d = plate(on(-0.98), on(-0.84), 0.0655, 0.9, V(0.9, 0, 0.5), 5); put(leg.pivot, [d.sheet], dark, true); put(leg.pivot, [d.print], pale, true); }
      put(leg.pivot, [block(on(-0.76, 0.16, -0.06), 0.09, 0.12, 0.09, 0.012)], dark);
      for (const q of [0, 1, 2]) banded([on(-0.56, 0.12 + q * 0.014, 0.05), on(-0.74, 0.09 + q * 0.012, 0.045), on(-0.95, 0.08 + q * 0.012, 0.05), on(-1.1, 0.075 + q * 0.012, 0.075), on(-1.26, 0.06 + q * 0.012, 0.05)], 0.0068, [0.35 + q * 0.06, 0.7]);
      // --- the short bright shock, the foot with a pivot, the fork that trails from it back to the axle between the wheels
      const f = on(-1.62), ax = (x: number, y = 0, z = 0) => L(x, wy + y, wz + z);
      put(low, [rod(on(-1.24 + NOSE.stroke + 0.1), on(-1.5), 0.046, 0.046, 32)], chrome);
      put(low, [
        limb([on(-1.46), on(-1.48), on(-1.56), on(-1.64), on(-1.7, 0, 0.01)], [0.05, 0.058, 0.064, 0.066, 0.05], 28), limb([on(-1.6, 0, 0.0), on(-1.73, 0, 0.03), L(0, wy + 0.1, wz - 0.13), ax(0)], [0.062, 0.066, 0.06, 0.056], 24),
        rod(f.clone().add(V(-0.085, 0, 0)), f.clone().add(V(0.085, 0, 0)), 0.034, 0.034, 22), ...[-0.032, 0.032].map((e) => limb([on(-1.6, e, -0.05), on(-1.6, e, -0.105)], [0.03, 0.021], 12)), rod(on(-1.6, -0.05, -0.105), on(-1.6, 0.05, -0.105), 0.0125, 0.0125, 12),
        rod(ax(-0.262), ax(0.262), 0.027, 0.027, 20), rod(ax(-0.05), ax(0.05), 0.058, 0.058, 26),
        // the arm over the wheels that steadies the mudguard
        limb([on(-1.6, 0, 0.05), on(-1.55, 0, 0.15), ax(0, 0.345, -0.03)], [0.016, 0.013, 0.011], 10), limb([ax(0, 0.345, -0.03), ax(0, 0.26, 0.25), ax(0, 0.03, 0.36)], [0.011, 0.011, 0.011], 10),
      ], cast);
      put(low, [-1, 1].map((e) => rod(f.clone().add(V(e * 0.085, 0, 0)), f.clone().add(V(e * 0.094, 0, 0)), 0.02, 0.02, 6)), steel, true);
      {
        // the mudguard: a plate either side from the axle's ends back, five slats across behind the wheels
        const at = (q: number, deg: number, x: number) => ax(x, Math.sin(deg * D2R) * q, Math.cos(deg * D2R) * q), X = 0.264, R = WHEELS.nose.r;
        const rim: P2[] = [[R + 0.03, -1], [R + 0.032, -12], [R + 0.034, -23], [R + 0.038, -34], [R + 0.044, -45]], side: P2[] = [[R + 0.05, 2], [R + 0.052, -20], [R + 0.075, -47], [R * 0.9, -56], [R * 0.42, -62], [0.045, -110], [0.045, 110], [R * 0.5, 12]];
        const c = new THREE.Shape(side.map(([q, d]) => new THREE.Vector2(Math.cos(d * D2R) * q, Math.sin(d * D2R) * q)));
        // (its slots)
        for (const d of [-8, -22, -35]) c.holes.push(new THREE.Path([[R * 0.72, d + 3], [R + 0.012, d + 3], [R + 0.016, d - 3.6], [R * 0.72, d - 4]].map(([q, a]) => new THREE.Vector2(Math.cos(a * D2R) * q, Math.sin(a * D2R) * q))));
        put(low, [
          ...[-1, 1].map((e) => strip(new THREE.ExtrudeGeometry(c, { depth: 0.005, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(W.x + e * X + 0.0025, W.y, W.z))),
          ...rim.map(([q, d]) => { const p = at(q, d, 0); return strip(new THREE.BoxGeometry(X * 2, 0.036, 0.005).rotateX((d + 24) * D2R).translate(p.x, p.y, p.z)); }),
        ], cast);
      }
      r.wheels.forEach((w, i) => { const e = i ? 1 : -1; w.position.copy(W).setX(e * WHEELS.nose.x); low.add(w); wheel(w, WHEELS.nose.r, WHEELS.nose.w, e, false); });
      {
        const l = 0.235, pair = () => { const o = put(r.lower.parent!, link2(l, 0.03, 0.014, 0.021), cast); put(o, [unit(new THREE.CylinderGeometry(0.0105, 0.0105, 0.05, 12).rotateZ(Math.PI / 2).translate(0, l, 0), l)], steel, true); return o; };
        r.links = { upper: pair(), lower: pair(), a: on(-1.21, 0, -0.105), b: on(-1.6, 0, -0.105), l1: l, l2: l, pole: V(0, 0, -1), across: V(1, 0, 0) };
      }
      // --- the drag brace, a long jack from the end of its groove, and the plate under it that closes the groove; the jack ahead that swings the leg
      const p = V(0, -0.5, -2.72), eye = on(-0.83, 0, 0.12), l1 = 0.62, l2 = 0.62, q = 0.034;
      brace('jack', put(v.body, [lz([[0.001, -q], [q * 0.8, -q], [q * 0.8, 0.03], [q * 1.15, 0.045], [q * 1.15, 0.1], [q, 0.105], [q, l1 - 0.07], [q * 1.2, l1 - 0.065], [q * 1.2, l1], [0.001, l1]], l1)], cast), put(v.body, [ram(0.03, l2)], chrome), p, eye, l1, l2);
      brace('jack', put(v.body, [tubeOf(0.026, 0.42)], cast), put(v.body, [ram(0.024, 0.42)], chrome), V(0, -0.16, -4.16), on(-0.64, 0, -0.1), 0.42, 0.42);
      const h = V(0, belly(0, -2.5), -2.5), cutOut = piece(v, paint, PLATE, -0.45), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, eased(x, z), z).sub(h), n: inward(x, z) });
      pivot.position.copy(h);
      pivot.name = 'gear-door';
      v.body.add(pivot);
      put(pivot, inside(cutOut, PLATE, h, face, slabZ(-3.38, -2.7, -0.07, 0.07), [], ON).concat([-3.3, -3.0, -2.76].flatMap((z) => [-0.03, 0.03].map((x) => tint(press(face, slabZ(z - 0.03, z + 0.03, x - 0.004, x + 0.004), [], 0.05), 1)))), rib).castShadow = false;
      const skin = new THREE.Mesh(cutOut.translate(-h.x, -h.y, -h.z), paint);
      skin.castShadow = skin.receiveShadow = true;
      skin.userData.skin = true;
      pivot.add(skin);
      v.gear.push({ pivot, axis: V(1, 0, 0), retractDeg: -30, hideWhenUp: [], door: true, flush: true, along: { leg, at: eye.clone().add(V(0, -0.075, 0.03)) } });
    }
  }
  flush();
  void brass;
  void gusset;
}

/** A wheel (its axle along x, its face to the side `s`): the main one a bright rim round a ring of twelve slots with a broad bolted cap, the nose wheel smaller with round holes. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, main: boolean): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (main ? 0.56 : 0.56);
  const mat = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), cast = mat(0xb4b7b7, 0.42, 0.25), pit = mat(0x0b0c0c, 0.9, 0), dark = mat(0x3a3d3e, 0.55, 0.4), steel = mat(0x8a8e90, 0.4, 0.5);
  const prof: P2[] = [[rim, -hw * 0.8], [rim + (r - rim) * 0.34, -hw * 0.98], [r - hw * 0.5, -hw], [r - hw * 0.24, -hw * 0.92]];
  for (let k = 0; k <= 32; k++) {
    const x = -hw * 0.8 + (k / 32) * hw * 1.6;
    prof.push([r - ((main ? [-0.62, -0.31, 0, 0.31, 0.62] : [-0.45, 0, 0.45]).some((g) => Math.abs(x / hw - g) < 0.03) ? 0.0075 : 0) - hw * 0.14 * Math.abs(x / (hw * 0.8)) ** 3.2, x]);
  }
  prof.push([r - hw * 0.24, hw * 0.92], [r - hw * 0.5, hw], [rim + (r - rim) * 0.34, hw * 0.98], [rim, hw * 0.8]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
  };
  add([lathe(prof, 64).rotateY(Math.PI / 2)], pm.tire);
  const out = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2)), at = (q: number, t: number, z: number) => V(Math.cos(t) * q, Math.sin(t) * q, z), R = rim;
  const c = castWheel(main ? { R, hw, s, holes: 12, at: 0.66, size: [0.066, 0.12], face: 0.4, edge: 0.82, bolts: 0 } : { R, hw, s, holes: 10, at: 0.69, size: [0.075, 0.075], face: 0.42, edge: 0.84, bolts: 0 }), f = c.face;
  add([c.cast, ...(c.rim ? [c.rim] : [])], cast);
  add([c.well], pit);
  // the cap in the middle: a stepped ring, a dark lid with its bolts
  const q = main ? 0.46 : 0.42;
  add([out(lathe(([[R * q, f - 0.001], [R * q, f + 0.012], [R * (q - 0.03), f + 0.017], [R * (q - 0.1), f + 0.017], [R * (q - 0.12), f + 0.008]] as P2[]), 44))], cast);
  add([out(lathe(([[R * (q - 0.12), f + 0.008], [R * (q - 0.14), f + 0.02], [R * (q - 0.17), f + 0.024], [R * 0.12, f + 0.026]] as P2[]), 40))], dark);
  add([out(lathe(([[R * 0.12, f + 0.026], [R * 0.11, f + 0.036], [0.001, f + 0.037]] as P2[]), 28))], steel);
  add([...Array.from({ length: main ? 10 : 6 }, (_, k) => { const a = (k / (main ? 10 : 6)) * Math.PI * 2 + 0.2; return out(rod(at(R * (q - 0.065), a, f + 0.016), at(R * (q - 0.065), a, f + 0.023), 0.0055, 0.0055, 6)); }), ...Array.from({ length: main ? 24 : 12 }, (_, k) => { const a = (k / (main ? 24 : 12)) * Math.PI * 2; return out(rod(at(R * 0.885, a, hw * 0.62), at(R * 0.885, a, hw * 0.75), 0.0046, 0.0042, 6)); })], steel, true);
  add([strip(lathe([[rim * 0.99, -hw * 0.8], [rim * 0.99, hw * 0.1], [0.001, hw * 0.1]], 40).rotateY((s * Math.PI) / 2))], pit);
  // (the twin nose wheels' inner sides, seen past each other: a plain dished disc round the axle)
  if (!main) add([strip(lathe([[rim * 1.01, hw * 0.8], [rim * 0.95, hw * 0.78], [rim * 0.93, hw * 0.4], [rim * 0.55, hw * 0.26], [rim * 0.46, hw * 0.3], [rim * 0.44, hw * 0.62], [0.001, hw * 0.63]], 44).rotateY((-s * Math.PI) / 2))], cast);
}
