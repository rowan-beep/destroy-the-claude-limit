// The SR-71A's landing gear: openings cut in the skin along the doors' outlines, the doors made of the very skin that was cut out (so they close
// flush), the bays behind them, two main legs with three wheels side by side that swing in toward the keel, and the nose leg, which folds forward.
//
// Read off photographs through cameras fitted to our own body (numbers only; all in the public domain or free of rights):
// - "NASA's SR-71A aircraft taxiing.jpg": from dead ahead: where every wheel stands, the arch over the middle one, the legs' braces, the curved doors
//   outside them with their rods, the inner doors hanging from the keel, the nose doors.
// - "SR-71A taking off from Beale AFB 1981.JPEG": how far the shocks come out, the doors' length along the jet.
// - museum close-ups (Evergreen, Robins, Duxford): the inner doors' ribs, gussets and rods, the hoses' loops, the spiders on the wheels, the nose bay
//   with its two tanks, its pipes and blankets, the lamps, the cover on the nose leg's drag brace.
// GUESS: what is in the main bays (no picture looks into them); that the main legs' braces are jacks; how far the legs turn past the level, which is
// what lets the three wheels lie inside the body; the small parts' sizes.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, modelDensity, join, strip, lathe, rod, tube, roundBox } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { lower, skinY, heightAt } from './sr71Shape';
import { creased } from './f16Shape';
import { press, Bay, trough, bulkhead, bare, tint, type Door, type Face, type Tint } from './f16Gear';
import { limb, opening, mirrorPlan } from './fa18Gear';
import { grow, inside, round } from './f35aGear';
import { bolts } from './typhoonGear';
import { cut, gusset, hull } from './gripenGear';
import { castWheel, flange, hose as pipework } from './gearDetails';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** the main leg (right side): its pin, how far past the level it folds (deg), how far the shock gives, how far apart its three wheels stand */
const MAIN = { pin: [2.555, -0.01, 0.92], past: 2, stroke: 0.47, apart: 0.288 } as const;
/** the nose leg: the same; its pair of wheels from the middle; where the brace behind it is held */
const NOSE = { pin: [0, -0.25, -10.64], past: 9, stroke: 0.24, apart: 0.2035, brace: [0, -0.31, -9.47] } as const;
/** the legs as gear.ts first builds them (their wheels are where the jet's weight puts them: `gear` in specs.ts) */
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
export const WHEELS = { main: { r: 0.349, w: 0.187 }, nose: { r: 0.3175, w: 0.171 } } as const;

/** the keel's edge, the joint between the two doors, the leg door's hinge (x); the doors seen from below, [x, z], right side */
const KEEL = 0.095, JOINT = 1.18, HINGE = 2.745, FRONT = 0.465, BACK = 1.42;
export const INNER: P2[] = [[KEEL, FRONT], [JOINT, FRONT], [JOINT, BACK], [KEEL, BACK]];
export const OUTER: P2[] = [[JOINT, 0.515], [HINGE, 0.475], [HINGE, 1.215], [JOINT, 1.255]];
// The nose bay's two long doors and the plate that hangs on the drag brace behind them.
const NW = 0.37, NA = -12.58, NB = -10, NC = -9.485, SLOT = 0.15;
export const NOSE_DOOR: P2[] = [[0, NA], [NW, NA], [NW, NB], [0, NB]];
export const PLATE: P2[] = [[-SLOT, NB], [SLOT, NB], [SLOT, NC], [-SLOT, NC]];

const lines = new Map<number, Map<number, P2[]>>();
/** the line across the underside at j centimetres (the skin's rows are finer on the jet flown than on one far away) */
const line = (j: number): P2[] => { const k = modelDensity(); let m = lines.get(k); if (!m) lines.set(k, (m = new Map())); let l = m.get(j); if (!l) m.set(j, (l = lower(j / 100))); return l; };
/** the underside's height at x, z */
export function belly(x: number, z: number): number { const j = Math.floor(z * 100), t = z * 100 - j, u = Math.abs(x); return heightAt(line(j), u) * (1 - t) + heightAt(line(j + 1), u) * t; }
/** the way in from the underside at x, z */
export const inward = (x: number, z: number, e = 0.012): THREE.Vector3 => V(-(belly(x + e, z) - belly(x - e, z)) / (2 * e), 1, -(belly(x, z + e) - belly(x, z - e)) / (2 * e)).normalize();
export const eased = (x: number, z: number): number => belly(x, z) + 0.0014;
/** an outline with points every `d` along it, so that what is drawn along it follows the skin's bends */
const finer = (p: P2[], d = 0.035): P2[] => p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d)); return Array.from({ length: n }, (_, k): P2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
/** the plate round a bay's mouth behind the skin's edge, open inside `hole` */
const lip = (plan: P2[], hole: P2[], bend?: [number, number, number]): THREE.BufferGeometry => press((z, x) => ({ p: V(x, belly(x, z), z), n: inward(x, z) }), grow(plan, 0.028).map(([x, z]): P2 => [z, x]), [hole.map(([x, z]): P2 => [z, x])], 0.006, 0.002, bend);
/** where a bay's wall stands on the plate round its mouth */
const foot = (x: number, z: number, h = 0.006): P2 => { const n = inward(x, z); return [x + n.x * h, belly(x, z) + n.y * h]; };
/** steps across a bay's mouth, from its far edge back */
const ACROSS = Array.from({ length: 35 }, (_, i) => 1 - (i + 1) / 36);

/** A piece of the outer skin: what else lay under the outline is thrown away. */
function piece(v: AirframeVisual, paint: THREE.Material, plan: P2[], top: number): THREE.BufferGeometry {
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
function sealed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < belly(p.getX(i), p.getZ(i)) + 0.0135) c.setXYZ(i, c.getX(i) * 0.15, c.getY(i) * 0.15, c.getZ(i) * 0.15);
  return g;
}

/** Doors, bays and legs, over what buildGearSet made. */
export function buildGearSr71(v: AirframeVisual, paint: THREE.Material): void {
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const black = std(0x26292c, 0.48, 0.3), frameMat = std(0x343b41, 0.5, 0.25, { vertexColors: true }), alu = std(0xa7abad, 0.42, 0.45, { vertexColors: true }), inner = std(0x2b2f32, 0.55, 0.2, { vertexColors: true });
  const bayMat = std(0xb9b8ae, 0.72, 0.06, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xd6dadc, 0.16, 0.95), steel = std(0x8b9092, 0.4, 0.6), tank = std(0xb4b6b6, 0.24, 0.9);
  const dark = std(0x141617, 0.6, 0.3), braid = std(0x9ea2a3, 0.5, 0.45), red = std(0x8f2b22, 0.55, 0.08), cream = std(0x8b8677, 0.7, 0.05), brass = std(0x9a8040, 0.45, 0.5), lamp = std(0xe9edf0, 0.12, 0.85, { side: THREE.DoubleSide }), wine = std(0x3c1417, 0.55, 0.05);
  const put = (to: THREE.Object3D, gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
    return o;
  };
  type Hung = Door & { face: Face; hinge: THREE.Vector3 };
  const hung: Hung[] = [];
  const soft = (x: number, z: number) => inward(x, z, 0.03);
  /** a door cut along `plan`, with its inner panel (outline [z, x], body frame) and that one's dishes */
  const make = (plan: P2[], top: number, hinge: THREE.Vector3, axis: THREE.Vector3, open: number, mat: THREE.Material, panel: P2[], dishes: P2[][] = [], cells: P2 = [0.08, 0.05], more: Partial<GearLeg> = {}): Hung => {
    const cutOut = piece(v, paint, plan, top), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, eased(x, z), z).sub(hinge), n: soft(x, z) });
    pivot.position.copy(hinge);
    pivot.name = 'gear-door';
    v.body.add(pivot);
    const edged = cutOut.clone(), en = edged.getAttribute('normal').clone(), ep = edged.getAttribute('position');
    edged.setAttribute('normal', en);
    for (let i = 0; i < en.count; i++) { const m = inward(ep.getX(i), ep.getZ(i)); en.setXYZ(i, -m.x, -m.y, -m.z); }
    const lining = put(pivot, inside(edged, plan, hinge, face, panel, dishes.map((d) => finer(d)), { belly: eased, inward: soft }, undefined, cells), mat);
    lining.castShadow = false;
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
  /** a rod from P (body frame, or with `on` the frame of the leg on that side) to Q on a door (body frame, the door shut); it follows the door (gear.ts, doorRod) */
  const link = (d: Hung, P: THREE.Vector3, Q: THREE.Vector3, r: number, m: THREE.Material, on?: number, prof: P2[] = [[0, -0.03], [r * 1.5, -0.03], [r * 1.5, 0.03], [r * 0.8, 0.06], [r, 0.1], [r, 0.9], [r * 0.8, 0.94], [r * 1.5, 0.97], [r * 1.5, 1.03], [0, 1.03]]) => {
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), m);
    o.castShadow = true;
    o.userData.rodAt = Q.clone().sub(d.hinge).toArray();
    o.userData.rodTo = P.toArray();
    if (on !== undefined) o.userData.rodLeg = on;
    d.leg.pivot.add(o);
    d.leg.hideWhenUp.push(o);
    doorRod(o, d.leg.pivot, v.gear);
  };
  const legs = v.gear.filter((g) => g.rig);
  const ON = (d: Hung) => (z: number, x: number, up: number) => { const q = d.face(z, x); return q.p.addScaledVector(q.n, up); };
  const row = (a: P2, b: P2, n: number): P2[] => Array.from({ length: n }, (_, i): P2 => [a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)]);

  // ---------------------------------------------------------------------------
  // the main bays: from the keel out through the wing's root to where the leg hangs
  // ---------------------------------------------------------------------------
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x, swap = (p: P2[]): P2[] => p.map(([x, z]): P2 => [z, X(x)]), box4 = (z0: number, z1: number, x0: number, x1: number, r = 0.02) => round([[z0, X(x0)], [z1, X(x0)], [z1, X(x1)], [z0, X(x1)]] as P2[], r), leg = legs.find((g) => Math.sign(g.rig!.hinge.x) === s)!;

    // the inner door: hung at the keel, its outer end down; ribs across it with pale panels between them
    {
      const a = V(X(KEEL + 0.004), belly(KEEL, FRONT) + 0.012, FRONT), b = V(X(KEEL + 0.004), belly(KEEL, BACK) + 0.012, BACK), hinge = a.clone().lerp(b, 0.5), axis = b.clone().sub(a).multiplyScalar(-s);
      const cells: [number, number][] = [[0.2, 0.4], [0.44, 0.64], [0.68, 0.88], [0.92, 1.09]], z0 = 0.57, z1 = 1.315;
      const d = make(mirrorPlan(s, INNER), 0, hinge, axis, 94, frameMat, swap(grow(INNER, -0.016)), cells.map(([x0, x1]) => box4(z0, z1, x0, x1)), [0.08, 0.05]), f = ON(d);
      put(d.leg.pivot, cells.map(([x0, x1]) => press(d.face, finer(box4(z0 + 0.03, z1 - 0.03, x0 + 0.03, x1 - 0.03, 0.006), 0.05), [], 0.0015, 0.0212, undefined, [0.08, 0.05])), cream).castShadow = false;
      put(d.leg.pivot, bolts(d.face, [0.487, 0.545, 1.34, 1.398].flatMap((z) => row([z, X(0.16)], [z, X(1.155)], 35)).concat([0.42, 0.66, 0.9, 1.12].flatMap((x) => row([0.585, X(x)], [1.3, X(x)], 24))), 0.0042, 0.0235), steel, true);
      // stiffeners standing along the two sides, the gusset that takes the rod at each, the catches at the far corners
      for (const e of [0, 1]) {
        const z = e ? 1.403 : 0.482, i = e ? -1 : 1, g = [f(z, X(0.175), 0.02), f(z, X(0.43), 0.02), f(z, X(0.255), 0.19), f(z, X(0.21), 0.19)];
        put(d.leg.pivot, [gusset(g, 0.007)], steel);
        put(d.leg.pivot, [...row([0.2, 0.03], [0.39, 0.03], 7), ...row([0.21, 0.05], [0.23, 0.17], 5), ...row([0.375, 0.055], [0.265, 0.165], 6)].map(([x, h]) => { const p = f(z, X(x), h); return rod(p.clone().add(V(0, 0, -0.007)), p.clone().add(V(0, 0, 0.007)), 0.005, 0.005, 6); }), black, true);
        for (const [z2, h] of [[z + i * 0.085, 0.04]] as const) put(d.leg.pivot, [limb([0.17, 0.45, 0.75, 1.0, 1.155].map((x) => f(z2, X(x), h * 0.55)), [0.012, 0.013, 0.013, 0.013, 0.011], 8)], black);
        const q = f(z, X(0.231), 0.162), P = V(X(0.24), 0.2, z);
        put(d.leg.pivot, [rod(q.clone().add(V(0, 0, -0.016)), q.clone().add(V(0, 0, 0.016)), 0.022, 0.022, 16)], steel);
        link(d, P, q.clone().add(d.hinge), 0.0125, chrome, undefined, [[0, -0.02], [0.018, -0.02], [0.018, 0.02], [0.012, 0.03], [0.012, 0.55], [0.021, 0.555], [0.021, 0.99], [0.026, 0.99], [0.026, 1.02], [0, 1.02]]);
        put(d.leg.pivot, [gusset([f(z, X(1.065), 0.02), f(z, X(1.163), 0.02), f(z, X(1.163), 0.1), f(z, X(1.133), 0.1)], 0.03)], dark);
      }
    }

    // the leg's own door: hung outside it from the wing, pushed along by a stout rod from the leg
    {
      const a = V(X(HINGE - 0.004), belly(HINGE, 0.475) + 0.012, 0.475), b = V(X(HINGE - 0.004), belly(HINGE, 1.215) + 0.012, 1.215), hinge = a.clone().lerp(b, 0.5), axis = b.clone().sub(a).multiplyScalar(s);
      const d = make(mirrorPlan(s, OUTER), 0, hinge, axis, 102, inner, swap(grow(OUTER, -0.018)), [[1.26, 1.58], [1.64, 1.93], [2.13, 2.38], [2.43, 2.66]].flatMap(([x0, x1]) => [box4(0.58, 0.835, x0, x1, 0.03), box4(0.895, 1.15, x0, x1, 0.03)]), [0.08, 0.09], { follow: leg }), f = ON(d);
      put(d.leg.pivot, bolts(d.face, [0.545, 0.865, 1.185].flatMap((z) => row([z, X(1.22)], [z, X(2.7)], 43)), 0.0038, 0.0235), black, true);
      const q = f(1.015, X(2.01), 0.055);
      put(d.leg.pivot, [...[-0.03, 0.03].map((e) => limb([f(1.015 + e, X(2.01), 0.014), f(1.015 + e, X(2.01), 0.055)], [0.03, 0.019], 10)), rod(q.clone().add(V(0, 0, -0.042)), q.clone().add(V(0, 0, 0.042)), 0.011, 0.011, 10), ...[0.562, 1.168].map((z) => limb([1.22, 1.7, 2.1, 2.5, 2.7].map((x) => f(z, X(x), 0.02)), [0.009, 0.01, 0.01, 0.01, 0.009], 8))], black);
      link(d, V(s * 0.085, -0.8, 0), q.add(d.hinge), 0.019, black, s);
    }

    // the bay itself: a box beside the keel under the body's round, and the leg's well in the wing's root
    const Z0 = FRONT - 0.018, Z1 = BACK + 0.014, K = KEEL - 0.014, E = JOINT + 0.022, W1 = 1.27, F = HINGE + 0.016;
    const bay = new Bay(), mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse()), top = (x: number, z: number, d = 0.008) => skinY(x, z, true) - d;
    const arch = (z: number): P2[] => [[K, 0.47], [K + 0.05, 0.52], ...[0.4, 0.62, 0.7, 0.78, 0.86, 0.94, 1.02, 1.1, 1.19, E].map((x): P2 => [x, Math.min(0.52, top(x, z))])];
    const roof = (z: number): P2[] => [foot(K, z), [K, belly(K, z) + 0.035], ...arch(z)];
    const shut = (z: number): P2[] => [...roof(z), [E, belly(E, z) + 0.03], foot(E, z)], open = (z: number): P2[] => { const r = roof(z), l = r[r.length - 1]; return [...r, l, l]; };
    const well = (z: number): P2[] => [foot(E, z), [E, top(E, z)], ...[1.36, 1.44, 1.6, 1.8, 2.0, 2.2, 2.4, 2.6, 2.7].map((x): P2 => [x, top(x, z)]), [F - 0.01, top(F, z) - 0.006], [F, top(F, z) - 0.03], foot(F, z)];
    const walls = (S: (z: number) => P2[], zs: number[], t: number) => bay.add(trough((z) => mir(S(z)), zs), t), end = (S: (z: number) => P2[], x0: number, x1: number, z: number, t: number) => bay.add(bulkhead(mir(S(z)), mir(ACROSS.map((k): P2 => foot(x0 + (x1 - x0) * k, z, 0.002))), z), t);
    walls(open, [Z0, 0.6, 0.75, 0.9, 1.05, 1.16, W1], 0.86); walls(shut, [W1, Z1], 0.86);
    walls((z) => well(z).slice(1), [Z0, 0.6, 0.75, 0.9, 1.05, 1.16, W1], 0.88);
    end(shut, K, E, Z0, 0.92); end(shut, K, E, Z1, 0.86); end(well, E, F, Z0, 0.92); end(well, E, F, W1, 1.02);
    const mouth: P2[] = [[KEEL, FRONT], [JOINT, FRONT], [JOINT + 0.001, 0.515], [HINGE, 0.475], [HINGE, 1.215], [JOINT + 0.001, 1.255], [JOINT, BACK], [KEEL, BACK]];
    bay.add(strip(lip(mouth, grow(mouth, -0.004)).scale(s, 1, 1)), 1.15);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 30), t);
    const BLUE: Tint = [0.16, 0.34, 0.72], GOLD: Tint = [0.62, 0.46, 0.14];
    for (const [z, dp, w] of [[0.49, 0.02, 0.014], [0.705, 0.016, 0.012], [0.92, 0.016, 0.012], [1.135, 0.016, 0.012], [1.31, 0.016, 0.012], [1.395, 0.02, 0.014]] as const) bay.add(frame(mir(roof(z).slice(1)), z, dp, w), 1.0);
    // the keel's wall: two stringers, stiffeners, bundles along it; stiffeners on the walls ahead and behind
    for (const y of [-0.42, -0.12, 0.2]) box(K + 0.007, y, 0.94, 0.012, 0.018, 0.95, 0.98, 0.003);
    for (const z of [0.58, 0.77, 0.96, 1.15, 1.34]) box(K + 0.005, -0.06, z, 0.009, 0.95, 0.014, 1.0, 0.003);
    for (const [z, i] of [[Z0, 1], [Z1, -1]] as const) for (let x = 0.25; x < 1.2; x += 0.155) { const y0 = belly(x, z) + 0.04, y1 = Math.min(0.5, top(x, z, 0.03)); box(x, (y0 + y1) / 2, z + i * 0.012, 0.014, y1 - y0, 0.022, 1.0, 0.003); }
    for (let k = 0; k < 3; k++) {
      pipe(0.0085, k ? 0.16 : BLUE, [K + 0.016, -0.3 - k * 0.027, 0.46], [K + 0.014, -0.29 - k * 0.027, 0.75], [K + 0.015, -0.31 - k * 0.027, 1.1], [K + 0.014, -0.3 - k * 0.027, 1.42]);
      pipe(0.0075, k === 1 ? GOLD : 1.1, [0.3, 0.44 - k * 0.03, 1.452], [0.55, 0.42 - k * 0.03, 1.452], [0.72, 0.3 - k * 0.03, 1.452], [0.95, 0.14 - k * 0.03, 1.452], [1.2, 0.04 - k * 0.03, 1.452]);
      pipe(0.0075, k ? 1.05 : 0.2, [0.2, -0.3 + k * 0.03, 0.466], [0.45, -0.2 + k * 0.03, 0.466], [0.8, -0.1 + k * 0.03, 0.466], [1.22, -0.04 + k * 0.03, 0.468]);
    }
    for (const z of [0.63, 1.2]) box(K + 0.012, -0.33, z, 0.024, 0.1, 0.016, GOLD, 0.003);
    for (const [x, y, z, w, h, l, t] of [[0.17, 0.42, 0.9, 0.14, 0.13, 0.22, 1.05], [0.13, 0.3, 0.6, 0.09, 0.2, 0.13, 0.5], [0.16, 0.28, 1.33, 0.12, 0.24, 0.14, 1.08], [1.02, 0.08, 0.475, 0.2, 0.16, 0.05, 1.05], [0.62, 0.2, 1.39, 0.22, 0.14, 0.07, 0.45], [0.86, -0.02, 1.37, 0.16, 0.2, 0.1, 1.05]] as const) box(x, y, z, w, h, l, t, 0.012);
    // the door jacks' brackets; the leg's two bearings, the brackets of its jacks, the slanted ribs of the well's rear wall
    for (const z of [0.482, 1.403]) box(0.225, 0.235, z, 0.07, 0.07, 0.04, 1.08);
    for (const z of [0.5, 1.225]) box(MAIN.pin[0], 0.006, z, 0.17, 0.19, 0.05, 1.08, 0.012);
    for (const e of [-1, 1]) for (const q of [-0.024, 0.024]) box(1.36, 0.045, MAIN.pin[2] + e * 0.165 + q, 0.09, 0.15, 0.014, 1.06, 0.005);
    for (let x = 1.42; x < 2.45; x += 0.085) bay.add(limb([V(X(x), belly(x, W1) + 0.03, W1 - 0.008), V(X(x + 0.06), top(x + 0.06, W1) - 0.02, W1 - 0.008)], [0.008, 0.008], 6), 1.2);
    for (let x = 1.5; x < 2.5; x += 0.17) box(x, (belly(x, Z0) + top(x, Z0)) / 2, Z0 + 0.01, 0.014, 0.23, 0.02, 1.0, 0.003);
    for (let k = 0; k < 2; k++) pipe(0.0085, k ? 1.1 : 0.18, [E + 0.02, 0.115 - k * 0.03, Z0 + 0.03], [1.7, 0.1 - k * 0.03, Z0 + 0.028], [2.2, 0.09 - k * 0.03, Z0 + 0.03], [2.72, 0.07 - k * 0.03, Z0 + 0.03]);
    hung[hung.length - 1].leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.5, 0.5)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bay
  // ---------------------------------------------------------------------------
  {
    const nose = legs.find((g) => Math.abs(g.rig!.hinge.x) < 0.01)!;
    for (const s of [-1, 1]) {
      const X = (x: number) => s * x, a = V(X(NW - 0.004), belly(NW, NA) + 0.012, NA), b = V(X(NW - 0.004), belly(NW, NB) + 0.012, NB), hinge = a.clone().lerp(b, 0.5), axis = b.clone().sub(a).multiplyScalar(s);
      const swap = (p: P2[]): P2[] => p.map(([x, z]): P2 => [z, X(x)]), box4 = (z0: number, z1: number, x0: number, x1: number, r = 0.02) => round([[z0, X(x0)], [z1, X(x0)], [z1, X(x1)], [z0, X(x1)]] as P2[], r), at = (f: number) => NA + (NB - NA) * f;
      const d = make(mirrorPlan(s, NOSE_DOOR), 0, hinge, axis, 112, alu, swap(grow(NOSE_DOOR, -0.014)), [[0.03, 0.14], [0.17, 0.33], [0.4, 0.54], [0.57, 0.68], [0.7, 0.78], [0.81, 0.96]].map(([p, q]) => box4(at(p), at(q), 0.09, 0.295)), [0.1, 0.05]), f = ON(d);
      const flat = (o: P2[], m: THREE.Material, h = 0.0015, base = 0.0212) => { put(d.leg.pivot, [press(d.face, finer(o, 0.05), [], h, base, undefined, [0.1, 0.05])], m, true).castShadow = false; };
      const egg = (f0: number, x: number, a0: number, b0: number): P2[] => Array.from({ length: 20 }, (_, i) => { const t = (i / 20) * Math.PI * 2; return [at(f0) + Math.cos(t) * a0, X(x + Math.sin(t) * b0)]; });
      // two pale panels ahead, pairs of holes, the long wine-red pad in its frame, a grille behind
      flat(box4(at(0.2), at(0.3), 0.125, 0.26, 0.006), cream);
      for (const [q, x] of [[0.36, 0.14], [0.36, 0.25], [0.6, 0.14], [0.6, 0.245], [0.65, 0.14], [0.65, 0.245], [0.72, 0.14], [0.72, 0.245], [0.762, 0.14], [0.762, 0.245]] as const) flat(egg(q, x, 0.032, 0.022), dark, 0.0015, q === 0.36 ? 0.0195 : 0.0212);
      put(d.leg.pivot, [limb([0.41, 0.44, 0.5, 0.53].map((q) => f(at(q), X(0.195), 0.03)), [0.016, 0.03, 0.03, 0.016], 12)], wine);
      for (let i = 0; i < 11; i++) for (let j = 0; j < 4; j++) { const q = box4(at(0.823 + i * 0.0123), at(0.8305 + i * 0.0123), 0.102 + j * 0.048, 0.138 + j * 0.048, 0.004); flat(q, dark, 0.001, 0.0212); }
      for (let i = 0; i < 5; i++) put(d.leg.pivot, [limb([f(at(0.04 + i * 0.022), X(0.11), 0.008), f(at(0.05 + i * 0.022), X(0.275), 0.008)], [0.006, 0.006], 6)], steel, true);
      put(d.leg.pivot, bolts(d.face, [...row([at(0.015), X(0.045)], [at(0.985), X(0.045)], 70), ...row([at(0.015), X(0.325)], [at(0.985), X(0.325)], 70)], 0.0036, 0.0235), steel, true);
      // three hinge arms to the bay's edge, the rod that works it
      for (const q of [0.1, 0.5, 0.9]) { const z = at(q), o = V(0, 0, z - hinge.z); put(d.leg.pivot, [limb([f(z, X(0.17), 0.022), f(z, X(0.26), 0.032), f(z, X(0.325), 0.03), o.clone().add(V(0, 0.006, 0))], [0.01, 0.014, 0.014, 0.011], 8), rod(o.clone().add(V(0, 0, -0.03)), o.clone().add(V(0, 0, 0.03)), 0.012, 0.012, 12)], steel); }
      const q = f(at(0.37), X(0.24), 0.045);
      put(d.leg.pivot, [limb([f(at(0.37), X(0.24), 0.014), q], [0.022, 0.014], 10), rod(q.clone().add(V(0, 0, -0.024)), q.clone().add(V(0, 0, 0.024)), 0.009, 0.009, 10)], steel);
      link(d, V(X(0.25), 0.12, at(0.385)), q.clone().add(hinge), 0.0125, chrome);
    }
    // the black plate that hangs on the leg's drag brace: it lies along it, whatever the leg does; its rear end closes the slot behind the bay, the
    // rest of it lies above the long doors when they are shut
    {
      const hp = V(0, belly(0, NC) + 0.012, NC - 0.004);
      const p = make(PLATE, 0, hp, V(1, 0, 0), 0, inner, grow(PLATE, -0.014).map(([x, z]): P2 => [z, x]), [], [0.08, 0.05], { along: { leg: nose, at: V(0, -0.674, 0.15) } }), f = ON(p), ahead = (z: number, x: number, up: number) => f(z, x, up);
      const tongue: P2[] = [[-9.96, -0.14], [-10.1, -0.14], [-10.5, -0.11], [-10.5, 0.11], [-10.1, 0.14], [-9.96, 0.14]];
      put(p.leg.pivot, [press(p.face, tongue, [], 0.008, 0.046, undefined, [0.08, 0.05]), ...[-1, 1].map((s) => limb([ahead(-9.55, s * 0.118, 0.02), ahead(-9.9, s * 0.118, 0.03), ahead(-10.02, s * 0.118, 0.056), ahead(-10.25, s * 0.108, 0.058), ahead(-10.49, s * 0.096, 0.058)], [0.009, 0.01, 0.011, 0.01, 0.009], 8)),
        ...[-10.42, -10.12, -9.66].flatMap((z) => { const h = z > -10 ? 0.02 : 0.052; return [...[-0.05, 0.05].map((x) => limb([f(z, x, h), f(z, x, h + 0.045)], [0.016, 0.01], 8)), rod(f(z, -0.062, h + 0.045), f(z, 0.062, h + 0.045), 0.008, 0.008, 8)]; })], black);
    }

    const bay = new Bay(), W = NW + 0.014, Za = NA - 0.014, Zb = NB + 0.014, R = 0.56;
    const sec = (z: number): P2[] => { const y = belly(W, z), q = foot(W, z); return [[-q[0], q[1]], [-W, y + 0.03], [-W, R - 0.1], [-W + 0.1, R], [0, R], [W - 0.1, R], [W, R - 0.1], [W, y + 0.03], q]; };
    const zs = Array.from({ length: 11 }, (_, i) => Za + ((Zb - Za) * i) / 10);
    bay.add(trough(sec, zs), 0.9);
    bay.add(bulkhead(sec(Za), ACROSS.map((t): P2 => foot((t * 2 - 1) * W, Za, 0.002)), Za), 0.95);
    // (its rear wall, open in the middle where the brace passes into its own slot)
    const S2 = SLOT + 0.012, SR = -0.03, Zc = NC + 0.014;
    for (const e of [-1, 1]) bay.add(gusset([V(e * S2, belly(S2, Zb) + 0.004, Zb), V(e * W, belly(W, Zb) + 0.004, Zb), V(e * W, R, Zb), V(e * S2, R, Zb)], 0.004), 0.9);
    bay.add(gusset([V(-S2, SR, Zb), V(S2, SR, Zb), V(S2, R, Zb), V(-S2, R, Zb)], 0.004), 0.9);
    const slot = (z: number): P2[] => { const y = belly(S2, z), q = foot(S2 - 0.004, z); return [[-q[0], q[1]], [-S2, y + 0.03], [-S2, SR - 0.03], [-S2 + 0.03, SR], [0, SR], [S2 - 0.03, SR], [S2, SR - 0.03], [S2, y + 0.03], q]; };
    bay.add(trough(slot, [Zb, -9.85, -9.7, -9.58, Zc]), 0.84);
    bay.add(bulkhead(slot(Zc), ACROSS.map((t): P2 => foot((t * 2 - 1) * S2, Zc, 0.002)), Zc), 0.9);
    const mouth: P2[] = [[-NW, NA], [NW, NA], [NW, NB], [SLOT, NB + 0.001], [SLOT, NC], [-SLOT, NC], [-SLOT, NB + 0.001], [-NW, NB]];
    bay.add(strip(lip(mouth, grow(mouth, -0.004))), 1.15);
    const box = (x: number, y: number, z: number, a: number, q: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(a, q, l, Math.min(r, a * 0.3, q * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...q: [number, number, number][]) => bay.add(tube(q.map(([x, y, z]) => V(x, y, z)), r, 6, 30), t);
    const TAN: Tint = [0.86, 0.58, 0.2], RUST: Tint = [0.5, 0.17, 0.08], BLUE: Tint = [0.16, 0.34, 0.72], GOLD: Tint = [0.95, 0.72, 0.14];
    // the frame between the wheels' room ahead and the tanks' behind, smaller ones each side of it
    for (const [z, dp, w, t] of [[-12.3, 0.02, 0.014, 0.95], [-11.95, 0.02, 0.014, 0.95], [-11.46, 0.045, 0.03, 0.62], [-11.39, 0.028, 0.012, 1.0], [-10.2, 0.03, 0.02, 0.9]] as const) bay.add(frame(sec(z).slice(1, -1), z, dp, w), t);
    for (const s of [-1, 1]) {
      // ahead: quilted blankets, tan over the front corner and the upper side, rust-red below
      box(s * 0.3, 0.02, Za + 0.016, 0.13, 0.62, 0.024, TAN, 0.01);
      box(s * (W - 0.014), 0.2, -11.98, 0.024, 0.2, 0.86, TAN, 0.01);
      box(s * (W - 0.012), -0.11, -12.0, 0.02, 0.36, 0.96, RUST, 0.008);
      for (let i = 0; i < 10; i++) box(s * (W - 0.023), -0.11, -12.42 + i * 0.094, 0.004, 0.35, 0.004, [0.3, 0.09, 0.04], 0.001);
      for (const y of [0.02, -0.24]) for (let i = 0; i < 6; i++) bay.add(rod(V(s * (W - 0.02), y, -12.4 + i * 0.17), V(s * (W - 0.028), y, -12.4 + i * 0.17), 0.012, 0.012, 10), 1.3);
      pipe(0.028, [0.62, 0.3, 0.2], [s * 0.33, 0.34, -12.44], [s * 0.33, 0.37, -12.36], [s * 0.32, 0.37, -12.24], [s * 0.3, 0.45, -12.16]);
      // behind: a rail low down each side
      box(s * (W - 0.008), -0.28, -10.72, 0.014, 0.02, 1.36, 1.0, 0.003);
    }
    // the front wall's and the roof's stiffeners, the yellow jack under the roof
    for (const x of [-0.18, 0, 0.18]) box(x, 0.1, Za + 0.008, 0.016, 0.85, 0.014, 1.0, 0.003);
    for (const x of [-0.24, 0.24]) box(x, R - 0.012, -12.02, 0.018, 0.022, 1.0, 1.0, 0.003);
    bay.add(rod(V(0.02, R - 0.06, -12.15), V(0.02, R - 0.06, -11.82), 0.016, 0.016, 12), 1.1);
    bay.add(limb([V(0.02, R - 0.06, -11.85), V(0.02, R - 0.06, -11.8), V(0.02, R - 0.06, -11.54), V(0.02, R - 0.06, -11.5)], [0.03, 0.042, 0.042, 0.03], 16), GOLD);
    for (const e of [-0.05, 0.09]) bay.add(rod(V(e, R - 0.05, -12.1), V(e, R - 0.05, -11.5), 0.012, 0.012, 10), GOLD);
    // beside the tanks: on the right the valves' rows with their white and blue pipes, on the left a few lines and boxes
    for (const [y, z0] of [[-0.02, -11.28], [-0.13, -11.22]] as const) for (let i = 0; i < 7; i++) {
      const z = z0 + i * 0.13;
      box(W - 0.06, y, z, 0.08, 0.07, 0.085, i % 3 === 1 ? 0.72 : 1.12, 0.01);
      bay.add(rod(V(W - 0.095, y, z), V(W - 0.13, y, z), 0.017, 0.015, 10), i % 2 ? BLUE : 1.25);
      bay.add(rod(V(W - 0.06, y + 0.03, z + 0.02), V(W - 0.06, y + 0.075, z + 0.02), 0.012, 0.012, 8), i % 2 ? 1.2 : [0.7, 0.55, 0.2]);
    }
    for (let k = 0; k < 4; k++) pipe(0.0075, [1.2, BLUE, 1.15, 0.9][k] as Tint | number, [W - 0.03, 0.1 + k * 0.03, -11.36], [W - 0.05, 0.08 + k * 0.032, -11.0], [W - 0.04, 0.1 + k * 0.03, -10.65], [W - 0.06, 0.06 + k * 0.035, -10.3]);
    for (let k = 0; k < 3; k++) pipe(0.008, 1.2, [W - 0.1, -0.02, -11.2 + k * 0.28], [W - 0.15, 0.1, -11.18 + k * 0.28], [0.17, 0.07, -11.12 + k * 0.28], [0.1, 0.14, -11.1 + k * 0.28]);
    for (let k = 0; k < 3; k++) pipe(0.0085, [1.15, 0.2, BLUE][k] as Tint | number, [-W + 0.02, -0.02 - k * 0.035, -11.38], [-W + 0.034, 0.0 - k * 0.035, -10.95], [-W + 0.024, -0.03 - k * 0.035, -10.4], [-W + 0.09, 0.1 - k * 0.03, -10.05]);
    for (const [x, y, z, a, q, l, t] of [[-W + 0.045, -0.2, -11.1, 0.06, 0.12, 0.2, 1.05], [-W + 0.045, -0.2, -10.35, 0.06, 0.1, 0.16, 0.5], [0.28, 0.02, -10.09, 0.12, 0.3, 0.09, 1.05], [-0.28, 0.0, -10.08, 0.12, 0.22, 0.08, 0.95]] as const) box(x, y, z, a, q, l, t, 0.01);
    // the leg's bearings, the brace's bracket at the slot's far end
    for (const s of [-1, 1]) box(s * 0.33, -0.23, NOSE.pin[2], 0.1, 0.17, 0.2, 1.05, 0.012);
    for (const e of [-0.055, 0.055]) box(e, -0.22, NOSE.brace[2] - 0.01, 0.016, 0.26, 0.07);
    const shell = v.addMesh(sealed(bay.build(-0.35, 0.6)), bayMat, v.body, false), balls = put(v.body, [-11.37, -10.95].map((z) => strip(new THREE.SphereGeometry(0.22, 40, 28).translate(0, 0.325, z))), tank);
    put(balls, [-11.37, -10.95].map((z) => strip(new THREE.TorusGeometry(0.2205, 0.004, 6, 48).translate(0, 0.325, z))), steel, true);
    hung[hung.length - 1].leg.hideWhenUp.push(shell, balls);
  }

  // ---------------------------------------------------------------------------
  // the legs
  // ---------------------------------------------------------------------------
  for (const leg of legs) {
    const r = leg.rig!, H = r.hinge.clone(), s = Math.sign(H.x), seat = r.wheels[0].position.clone();
    for (const w of r.wheels) w.clear();
    const { low } = bare(v, leg);
    low.clear();
    r.wheels = [];
    leg.twist = leg.inboard = 0;
    leg.lead = true;
    r.stow = 0;
    r.dir.set(0, -1, 0);
    const jack = (m1: THREE.Object3D, m2: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, l1: number, l2: number) => { r.braces.push({ kind: 'jack', m1, m2, p, q, l1, l2, pole: V(0, 1, 0) }); leg.hideWhenUp.push(m1, m2); };
    /** something drawn `l` long up y, for a part that is stretched to its length */
    const unit = (g: THREE.BufferGeometry, l: number) => strip(g.scale(1, 1 / l, 1)), lz = (p: P2[], l: number) => unit(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 24), l);
    /** a torque link, `l` long up y: an open triangle that closes in on its joint, with a round hole low in it, a wide eye at its root */
    const link2 = (l: number, w0: number, w1: number, q: number, hole: number) => {
      const c = new THREE.Shape([[-w0, 0.01], [w0, 0.01], [w1, l - 0.004], [-w1, l - 0.004]].map(([x, y]) => new THREE.Vector2(x, y)));
      c.holes.push(new THREE.Path().absarc(0, l * 0.3, hole, 0, Math.PI * 2, true), new THREE.Path().absarc(0, l * 0.3 + hole * 2.2, hole * 0.62, 0, Math.PI * 2, true));
      const flanges = [-1, 1].map((e) => { const g = cut(hull([[0, 0, q], [0, l, q * 0.65]]), -0.005, 0.005), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + e * (w0 + (w1 - w0) * Math.min(1, Math.max(0, p.getY(i) / l)))); return unit(g, l); });
      return [...flanges, unit(new THREE.ExtrudeGeometry(c, { depth: 0.008, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -0.004), l), unit(new THREE.CylinderGeometry(q * 0.9, q * 0.9, w0 * 2 + 0.026, 20).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(q * 0.63, q * 0.63, w1 * 2 + 0.022, 16).rotateZ(Math.PI / 2).translate(0, l, 0), l)];
    };
    const pipes = (p: THREE.Vector3[], q: number, m: THREE.Material, at: number[] = [], to: THREE.Object3D = leg.pivot) => {
      const h = pipework(p, q), c = new THREE.CatmullRomCurve3(p), d = 0.008 / c.getLength();
      put(to, [h.hose], m, true);
      put(to, [h.ends, ...at.map((t) => rod(c.getPointAt(Math.max(0, t - d)), c.getPointAt(Math.min(1, t + d)), q * 1.3, q * 1.3, 10))], steel, true);
    };
    const block = (p: THREE.Vector3, w: number, h: number, l: number, q = 0.01) => strip(roundBox(w, h, l, Math.min(q, w * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z));
    if (s) {
      /** a point of the jet's right side, in the leg's frame */
      const L = (x: number, y: number, z: number) => V(s * x, y, z).sub(H), wx = Math.abs(seat.x + H.x), wy = seat.y + H.y, wz = seat.z + H.z;
      leg.axis.set(0, 0, -s);
      leg.retractDeg = 90 + MAIN.past;
      r.extend = r.draw = MAIN.stroke;
      r.drawBy = 0.2;
      /** on the leg's line at height y, `x` outboard and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(wx + x, y, wz + z), ring = (y0: number, y1: number, q: number, seg = 36) => rod(on(y0), on(y1), q, q, seg);
      // --- the head: a trunnion along the jet, the cylinder with its steps, bands and collar
      put(leg.pivot, [
        rod(L(MAIN.pin[0], MAIN.pin[1], 0.48), L(MAIN.pin[0], MAIN.pin[1], 1.245), 0.042, 0.042, 24), limb([-0.27, -0.16, 0, 0.16, 0.27].map((z) => L(MAIN.pin[0], MAIN.pin[1], wz + z)), [0.05, 0.062, 0.098, 0.062, 0.05], 24),
        limb([on(0.0), on(-0.1), on(-0.3), on(-0.84)], [0.085, 0.104, 0.106, 0.106], 36), limb([on(-0.8), on(-0.84), on(-0.98), on(-1.022)], [0.1, 0.114, 0.114, 0.104], 36),
        ...[-1, 1].map((e) => gusset([on(-0.03, 0, e * 0.07), on(-0.03, 0, e * 0.25), on(-0.24, 0, e * 0.095)], 0.03)),
        // the lugs of its two jacks, of the door's rod, of the links ahead
        ...[-1, 1].flatMap((e) => [limb([on(-0.44, -0.02, e * 0.08), on(-0.44, -0.02, e * 0.165)], [0.045, 0.034], 14)]), limb([on(-0.8, 0.06), on(-0.8, 0.1)], [0.04, 0.03], 12),
        ...[-0.05, 0.05].map((q) => limb([on(-0.93, q, -0.08), on(-0.93, q, -0.155)], [0.04, 0.026], 12)), rod(on(-0.93, -0.075, -0.155), on(-0.93, 0.075, -0.155), 0.013, 0.013, 12),
        block(on(-0.66, -0.02, -0.118), 0.07, 0.12, 0.05),
      ], black);
      put(leg.pivot, [ring(-0.35, -0.372, 0.1035), ring(-0.56, -0.582, 0.1035), ring(-0.79, -0.806, 0.111), ring(-0.985, -0.998, 0.1155), flange(on(-1.0225), on(-0.9), 0.108, 0.004, 14, 0.005).heads], steel, true);
      put(leg.pivot, [ring(-1.0, -1.02, 0.1125)], red, true);
      // (the pipes that run down behind the leg in their clips)
      for (const e of [-1, 1]) pipes([on(-0.13, e * 0.035, 0.116), on(-0.4, e * 0.036, 0.118), on(-0.72, e * 0.036, 0.118), on(-0.79, e * 0.06, 0.12), on(-0.97, e * 0.07, 0.109)], 0.0085, steel, [0.25, 0.5, 0.78]);
      pipes([on(-0.2, -0.05, -0.104), on(-0.45, -0.06, -0.1), on(-0.6, -0.06, -0.115)], 0.0085, braid, [0.4]);
      // --- the piston, the arch over the middle wheel, the axle through all three
      const A = (x: number, y = 0, z = 0) => L(wx + x, wy + y, wz + z);
      put(low, [rod(on(-0.72), on(-1.13), 0.083, 0.083, 40)], chrome);
      {
        const c = new THREE.Shape(), a = 0.168, b = 0.118, y0 = -0.02;
        c.moveTo(-a, y0); c.lineTo(-a, 0.33); c.bezierCurveTo(-a, 0.42, -0.14, 0.466, -0.085, 0.47); c.lineTo(0.085, 0.47); c.bezierCurveTo(0.14, 0.466, a, 0.42, a, 0.33); c.lineTo(a, y0);
        c.lineTo(b, y0); c.lineTo(b, 0.3); c.bezierCurveTo(b, 0.36, 0.08, 0.381, 0, 0.381); c.bezierCurveTo(-0.08, 0.381, -b, 0.36, -b, 0.3); c.lineTo(-b, y0);
        const g = new THREE.ExtrudeGeometry(c, { depth: 0.11, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, -0.055), p = g.getAttribute('position');
        // (broad over the wheel, narrower at the axle)
        for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (0.62 + 0.5 * THREE.MathUtils.smoothstep(p.getY(i), 0.02, 0.36)));
        const o = A(0);
        put(low, [creased(strip(g.translate(o.x, o.y, o.z))), ring(-1.08, -1.13, 0.1), ...[-1, 1].map((e) => rod(A(e * 0.112), A(e * 0.18), 0.066, 0.066, 30)), rod(A(-0.43), A(0.455), 0.04, 0.04, 24),
          ...[-0.05, 0.05].map((q) => limb([A(q, 0.42, -0.045), A(q, 0.36, -0.14)], [0.036, 0.024], 12)), rod(A(-0.075, 0.36, -0.14), A(0.075, 0.36, -0.14), 0.012, 0.012, 12)], black);
        put(low, [rod(A(0.455), A(0.485), 0.03, 0.03, 6), rod(A(-0.43), A(-0.455), 0.03, 0.03, 6), ...[-1, 1].map((e) => rod(A(e * 0.16, 0.05, 0.045), A(e * 0.16, 0.2, 0.062), 0.006, 0.006, 6))], steel, true);
      }
      for (const e of [-1, 0, 1]) {
        const w = new THREE.Group();
        w.position.copy(A(e * MAIN.apart));
        low.add(w);
        r.wheels.push(w);
        wheel(w, WHEELS.main.r, WHEELS.main.w, e ? [s * e] : [], true);
      }
      // --- ahead: the torque links, the brakes' two big hoses round them in loops
      {
        const l = 0.392, pair = () => { const o = put(r.lower.parent!, link2(l, 0.062, 0.02, 0.02, 0.026), black); put(o, [unit(new THREE.CylinderGeometry(0.0115, 0.0115, 0.075, 12).rotateZ(Math.PI / 2).translate(0, l, 0), l)], steel, true); return o; };
        r.links = { upper: pair(), lower: pair(), a: on(-0.93, 0, -0.155), b: A(0, 0.36, -0.14), l1: l, l2: l, pole: V(0, 0, -1), across: V(1, 0, 0) };
        for (const e of [0, 1]) {
          const a = on(-0.7, -0.04 - e * 0.035, -0.1 - e * 0.02), b = A(-0.1 - e * 0.02, 0.395, -0.06), h = a.distanceTo(b), loop = new THREE.Group(), q = 0.34 - e * 0.09; // (drawn up y from `a`: its z is the way ahead)
          r.lower.parent!.add(loop);
          put(loop, [unit(tube([V(0, 0, 0), V(0, h * 0.03, q * 0.42), V(0, h * 0.28, q * 0.9), V(0, h * 0.6, q), V(0, h * 0.95, q * 0.62), V(0, h, 0)], 0.0125, 8, 40), h)], braid);
          (r.loops ??= []).push({ o: loop, a, b });
          put(leg.pivot, [limb([on(-0.66, -0.03, -0.085), a], [0.022, 0.017], 10)], steel, true);
        }
      }
      // --- the two jacks beside each other that swing it in and hold it out, from the roof of the well
      for (const e of [-1, 1]) {
        const l1 = 0.63, l2 = 0.64, q = e > 0 ? 0.027 : 0.022;
        jack(put(v.body, [lz([[0.001, -0.026], [0.024, -0.026], [0.024, 0.02], [q, 0.035], [q, l1 - 0.05], [q + 0.006, l1 - 0.045], [q + 0.006, l1], [0.001, l1]], l1)], black), put(v.body, [lz([[0.001, -0.024], [0.026, -0.024], [0.026, 0.02], [0.0165, 0.035], [0.0165, l2], [0.001, l2]], l2)], e > 0 ? chrome : black), V(s * 1.36, 0.012, MAIN.pin[2] + e * 0.165), on(-0.44, -0.02, e * 0.165), l1, l2);
      }
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), wy = seat.y + H.y, wz = seat.z + H.z;
      leg.axis.set(1, 0, 0);
      leg.retractDeg = 90 + NOSE.past;
      r.extend = r.draw = NOSE.stroke;
      r.drawBy = 0.2;
      /** on the leg's line at height y, `x` beside and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(x, y, wz + z), ring = (y0: number, y1: number, q: number, seg = 34) => rod(on(y0), on(y1), q, q, seg), A = (x: number, y = 0, z = 0) => L(x, wy + y, wz + z);
      // --- the head: a trunnion across the bay with a strut down each side, the cylinder, the steering's square body with a jack on each side
      put(leg.pivot, [
        limb([-0.3, -0.2, 0, 0.2, 0.3].map((x) => on(H.y, x)), [0.04, 0.05, 0.075, 0.05, 0.04], 26), limb([on(H.y), on(-0.4), on(-0.8), on(-1.1)], [0.072, 0.076, 0.076, 0.076], 36),
        ...[-1, 1].map((e) => limb([on(H.y - 0.02, e * 0.25), on(-0.45, e * 0.16), on(-0.66, e * 0.07)], [0.032, 0.03, 0.034], 14)),
        block(on(-0.94, 0, -0.025), 0.2, 0.19, 0.25, 0.03), block(on(-0.93, 0, -0.17), 0.13, 0.13, 0.07, 0.015), ring(-0.835, -0.852, 0.092), ...[-1, 1].flatMap((e) => [rod(on(-0.89, e * 0.14, -0.1), on(-0.89, e * 0.14, 0.11), 0.036, 0.036, 22), rod(on(-0.98, e * 0.13, -0.07), on(-0.98, e * 0.13, 0.08), 0.026, 0.026, 18)]),
        ...[-0.055, 0.055].map((q) => limb([on(-1.07, q, 0.06), on(-1.09, q, 0.115)], [0.032, 0.022], 12)), rod(on(-1.09, -0.075, 0.115), on(-1.09, 0.075, 0.115), 0.0115, 0.0115, 12),
        limb([on(-1.05), on(-1.1), on(-1.26), on(-1.28), on(-1.33), on(-1.345)], [0.084, 0.084, 0.078, 0.089, 0.089, 0.08], 36),
        // the brace's lug behind, the lamps' arms
        ...[-0.035, 0.035].map((e) => gusset([on(-0.61, e, 0.05), on(-0.7, e, 0.12), on(-0.77, e, 0.12), on(-0.83, e, 0.05)], 0.014)), rod(on(-0.735, -0.05, 0.105), on(-0.735, 0.05, 0.105), 0.016, 0.016, 14),
        limb([on(-0.84, 0.06, -0.03), on(-0.86, 0.175, -0.01)], [0.022, 0.018], 10), limb([on(-0.62, 0.04, -0.05), on(-0.62, 0.05, -0.1)], [0.024, 0.02], 10),
      ], black);
      put(leg.pivot, [ring(-0.5, -0.52, 0.0795), ring(-0.79, -0.806, 0.08), flange(on(-1.3455), on(-1.2), 0.083, 0.004, 14, 0.0048).heads, ...[-1, 1].flatMap((e) => [-0.103, 0.113].map((z) => rod(on(-0.89, e * 0.14, z), on(-0.89, e * 0.14, z + Math.sign(z) * 0.012), 0.02, 0.02, 6)))], steel, true);
      // --- the lamps: a big one beside the leg, a smaller one with a yellow rim ahead of it, higher up
      for (const [x, y, z, q, rim] of [[0.185, -0.87, -0.045, 0.1, steel], [0.045, -0.62, -0.125, 0.074, brass]] as const) {
        const o = on(y, x, z), turn = (p: P2[]) => strip(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 32).rotateX(-Math.PI / 2).translate(o.x, o.y, o.z));
        put(leg.pivot, [turn([[0.001, -0.075], [q * 0.35, -0.07], [q * 0.8, -0.035], [q * 0.97, 0], [q * 0.97, 0.014]])], dark);
        put(leg.pivot, [turn([[q * 0.93, 0.004], [q, 0.004], [q, 0.022], [q * 0.93, 0.022], [q * 0.93, 0.004]])], rim);
        put(leg.pivot, [turn([[0.001, -0.045], [q * 0.4, -0.038], [q * 0.75, -0.02], [q * 0.94, 0.006]]), rod(V(o.x, o.y, o.z + 0.04), V(o.x, o.y, o.z + 0.005), 0.01, 0.007, 10)], lamp);
        put(leg.pivot, [turn([[q * 0.94, 0.012], [q * 0.6, 0.02], [0.001, 0.024]])], pm.lens).receiveShadow = false;
        pipes([V(o.x, o.y + q * 0.5, o.z + 0.055), on(y + q * 1.3, x * 0.7, 0.02), on(y + q * 2.2, x * 0.4, 0.085)], 0.007, dark);
      }
      for (const e of [-1, 1]) pipes([on(-0.34, e * 0.05, 0.06), on(-0.55, e * 0.07, 0.05), on(-0.75, e * 0.085, 0.05), on(-0.85, e * 0.11, 0.06), on(-0.98, e * 0.11, 0.1), on(-1.05, e * 0.085, 0.1)], 0.0085, e > 0 ? braid : steel, [0.3, 0.62]);
      // --- the piston, the axle's forging between the wheels, the post for the jack under it
      put(low, [rod(on(-1.0), on(-1.42), 0.056, 0.056, 36)], chrome);
      put(low, [limb([on(-1.39), on(-1.42), on(-1.52), A(0), A(0, -0.06)], [0.058, 0.07, 0.07, 0.072, 0.05], 32), rod(A(-0.285), A(0.285), 0.034, 0.034, 24), ...[-1, 1].map((e) => rod(A(e * 0.05), A(e * 0.112), 0.056, 0.05, 28)), rod(A(0, -0.05), A(0, -0.125), 0.017, 0.013, 14),
        ...[-0.055, 0.055].map((q) => limb([A(q, 0.0, 0.05), A(q, 0.02, 0.11)], [0.032, 0.021], 12)), rod(A(-0.075, 0.02, 0.11), A(0.075, 0.02, 0.11), 0.0115, 0.0115, 12), ...[-0.03, 0.03].map((q) => limb([A(q, 0.02, -0.05), A(q, 0.02, -0.095)], [0.024, 0.016], 10))], black);
      put(low, [-1, 1].map((e) => rod(A(e * 0.285), A(e * 0.3), 0.024, 0.024, 6)), steel, true);
      for (const e of [-1, 1]) {
        const w = new THREE.Group();
        w.position.copy(A(e * NOSE.apart));
        low.add(w);
        r.wheels.push(w);
        wheel(w, WHEELS.nose.r, WHEELS.nose.w, [e], false);
      }
      {
        const l = 0.385, pair = () => { const o = put(r.lower.parent!, link2(l, 0.064, 0.016, 0.018, 0.031), black); put(o, [unit(new THREE.CylinderGeometry(0.0105, 0.0105, 0.07, 12).rotateZ(Math.PI / 2).translate(0, l, 0), l)], steel, true); return o; };
        r.links = { upper: pair(), lower: pair(), a: on(-1.09, 0, 0.115), b: A(0, 0.02, 0.11), l1: l, l2: l, pole: V(0, 0, 1), across: V(1, 0, 0) };
      }
      // --- the drag brace behind, which draws out as the leg folds
      const jl = 0.9, jr = 0.88;
      jack(put(v.body, [lz([[0.001, -0.03], [0.028, -0.03], [0.028, 0.03], [0.04, 0.05], [0.04, jl - 0.07], [0.046, jl - 0.06], [0.046, jl], [0.001, jl]], jl)], black), put(v.body, [lz([[0.001, -0.03], [0.028, -0.03], [0.028, 0.025], [0.023, 0.04], [0.023, jr], [0.001, jr]], jr)], chrome), V(...NOSE.brace), on(-0.735, 0, 0.105), jl, jr);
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

/** A wheel (its axle along x): a tyre with silvery sides and a dark tread; on each of `faces` what shows outside (the main wheels' black three-armed spider over the brake, the nose wheel's pale dish), a plain disc on its other sides. */
function wheel(to: THREE.Object3D, r: number, w: number, faces: number[], main: boolean): void {
  const mat = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const hw = w / 2, R = main ? 0.2032 : 0.2, side = mat(main ? 0x8e9294 : 0x4a4c4d, 0.62, 0.25), tread = mat(0x2d2e2f, 0.85, 0.02), cast = mat(0x2f2b29, 0.5, 0.35), pit = mat(0x0d0d0d, 0.9, 0), disc = mat(0x4a3a30, 0.6, 0.35), steel = mat(0x8a8e90, 0.35, 0.65);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
  };
  // (round shoulders: the three lie close under the skin)
  const edge = (e: number): P2[] => [[R, e * hw * 0.74], [R + (r - R) * 0.1, e * hw * 0.84], [R + (r - R) * 0.34, e * hw * 0.99], [R + (r - R) * 0.52, e * hw], [R + (r - R) * 0.7, e * hw * 0.955], [R + (r - R) * 0.85, e * hw * 0.84]], prof: P2[] = [];
  for (let k = 0; k <= 36; k++) {
    const x = -1 + (k / 36) * 2, g = [-0.56, -0.28, 0, 0.28, 0.56].some((q) => Math.abs(x - q) < 0.03);
    prof.push([r - (g ? 0.007 : 0) - (r - R) * 0.15 * Math.abs(x) ** 3.4, x * hw * 0.84]);
  }
  const turned = (p: P2[], n = 64) => lathe(p, n).rotateY(Math.PI / 2);
  add([turned(edge(-1)), turned([...edge(1)].reverse())], side);
  add([turned(prof)], tread);
  for (const e of [-1, 1]) {
    const out = (g: THREE.BufferGeometry) => strip(g.rotateY((e * Math.PI) / 2)), at = (q: number, t: number, z: number) => V(Math.cos(t) * q, Math.sin(t) * q, z), ring = (p: P2[], n = 48) => out(lathe(p, n));
    if (!faces.includes(e)) { add([ring([[R * 1.005, hw * 0.74], [R * 0.95, hw * 0.78], [R * 0.9, hw * 0.5], [R * 0.3, hw * 0.45], [0.001, hw * 0.45]])], cast); continue; }
    if (main) {
      // the rim's edge, the brake's brown disc deep inside, the spider's three broad arms, a drum and a nut at its middle
      add([ring([[R * 1.005, hw * 0.74], [R * 0.985, hw * 0.84], [R * 0.95, hw * 0.84], [R * 0.93, hw * 0.7], [R * 0.93, hw * 0.1]])], cast);
      add([ring([[R * 0.935, hw * 0.12], [R * 0.4, hw * 0.12], [0.001, hw * 0.12]])], pit);
      add([ring([[R * 0.84, hw * 0.16], [R * 0.84, hw * 0.3], [R * 0.5, hw * 0.3], [R * 0.5, hw * 0.16]])], disc);
      const arm = new THREE.Shape(([[-0.036, 0.03], [0.036, 0.03], [0.031, 0.11], [0.04, R * 0.945], [-0.04, R * 0.945], [-0.031, 0.11]] as P2[]).map(([a, b]) => new THREE.Vector2(a, b)));
      arm.holes.push(new THREE.Path(round([[-0.014, 0.105], [0.014, 0.105], [0.016, 0.165], [-0.016, 0.165]], 0.008).reverse().map(([a, b]) => new THREE.Vector2(a, b))));
      add([0, 1, 2].map((k) => out(new THREE.ExtrudeGeometry(arm, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, hw * 0.55).rotateZ((k * 2 * Math.PI) / 3))), cast);
      add([ring([[0.062, hw * 0.4], [0.062, hw * 0.86], [0.052, hw * 0.95], [0.036, hw * 0.95], [0.034, hw * 1.12], [0.001, hw * 1.12]], 32)], cast);
      add([out(rod(at(0, 0, hw * 1.1), at(0, 0, hw * 1.28), 0.02, 0.018, 6)), ...Array.from({ length: 9 }, (_, i) => out(rod(at(0.045, (i / 9) * Math.PI * 2, hw * 0.94), at(0.045, (i / 9) * Math.PI * 2, hw * 1.02), 0.0042, 0.0042, 6))), ...Array.from({ length: 18 }, (_, i) => out(rod(at(R * 0.965, (i / 18) * Math.PI * 2, hw * 0.83), at(R * 0.965, (i / 18) * Math.PI * 2, hw * 0.9), 0.0045, 0.004, 6)))], steel, true);
    } else {
      const c = castWheel({ R, hw, s: e, holes: 10, at: 0.64, size: [0.1, 0.1], face: 0.5, edge: 0.88, bolts: 0 }), pale = mat(0x8f9394, 0.45, 0.35);
      add([c.cast, ...(c.rim ? [c.rim] : [])], pale);
      add([c.well], pit);
      add([ring([[R * 0.3, c.face - 0.002], [R * 0.3, c.face + 0.02], [R * 0.26, c.face + 0.026], [0.001, c.face + 0.026]], 30)], pale);
      add(Array.from({ length: 10 }, (_, i) => out(rod(at(R * 0.4, (i / 10) * Math.PI * 2, c.face), at(R * 0.4, (i / 10) * Math.PI * 2, c.face + 0.009), 0.005, 0.005, 6))), steel, true);
    }
  }
}
