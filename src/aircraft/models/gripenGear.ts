// The Gripen E's landing gear: openings cut in the skin along the doors' outlines, the doors made of the very skin that was cut out (so
// they close flush), the bays behind them, the main legs that fold forward into the wing's roots with their wheels turned flat, and the
// nose leg with its one wheel on a trailing arm, which folds aft under the cockpit.
//
// Where the parts are was measured on "JAS39E Gripen (War Thunder)" by KojfDiscord on Sketchfab, whose gear is up (numbers only, no mesh of
// it is used), and set against photographs of the Gripen E and F-39E landing, taxiing and parked:
// - the big door under each main wheel and the one round the body's lower corner beside it open only for the legs to pass, and so do the
//   nose bay's two long doors: taxiing jets have them shut; a parked one with its pressure gone has them hanging
// - a plate hung on the main bay's rear edge stays out behind each leg, and a plate with the jet's number and a landing light ahead of the nose leg
// The legs' own parts (steering unit, bracket and arm of the nose leg; ribbed cylinder, lamp, brace, torque links, foot and wheels of the
// main legs) follow close photographs of a parked Gripen E (6012) from four sides each. The right main leg alone carries the black valve.
// GUESS: those small parts' sizes, read off the photographs by eye; how the shocks are drawn in as the legs fold; when the main wheels turn on
// their way in; the hollow for the wheel in the big door; what is on the bays' walls.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, join, strip, lathe, rod, tube, roundBox, modelDensity } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { skinY, wingAt } from './gripenShape';
import { creased } from './f16Shape';
import { press, Bay, trough, bulkhead, bare, DOOR_T, type Door, type Face, type Tint } from './f16Gear';
import { limb, opening, mirrorPlan, slabZ } from './fa18Gear';
import { along, grow, inside, round } from './f35aGear';
import { edging, bolts } from './typhoonGear';
import { brake, coil, flange, hose as pipework, plate } from './gearDetails';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** the main leg (right side): its pin, its wheel's middle folded, the shock's travel, from when on (of the swing) the wheel turns flat */
const MAIN = { pin: [1.0, -0.1, 2.23], home: [1.05, -0.045, 0.92], stroke: 0.14, from: 0.4 } as const;
/** the nose leg: its pin, its wheel's middle folded */
const NOSE = { pin: [0, -0.4, -3.07], home: [0, -0.24, -1.874] } as const;
/** the nose wheel's arm (measured on photographs of 39-6003 taxiing and 39-6034 with its legs out): its pin above and ahead of the axle with the jet's weight on it, how far the pin stands ahead of the leg, how far the axle drops in the air */
const ARM = { up: 0.262, ahead: 0.304, lead: 0.1, drop: 0.125 } as const;
/** where the shock stands on it: above and behind its pin */
const SHOCK = [-0.034, 0.125] as const;
/** the legs as gear.ts first builds them (their wheels are where the jet's weight puts them: `gear` in specs.ts) */
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
export const WHEELS = { main: { r: 0.334, w: 0.23 }, nose: { r: 0.22, w: 0.14 } } as const;

// The doors' outlines from below, [x, z], right side.
export const OUTER: P2[] = [[0.967, 0.331], [1.294, 0.331], [1.395, 0.568], [1.395, 1.467], [1.361, 2.0], [1.2, 2.0], [1.097, 1.934], [0.934, 1.4], [0.934, 1.305], [0.956, 1.305], [0.95, 0.78]];
export const INNER: P2[] = [[0.748, 0.312], [0.967, 0.312], [0.967, 0.331], [0.95, 0.78], [0.956, 1.305], [0.95, 1.305], [0.748, 1.178]];
export const REAR: P2[] = [[0.793, 1.496], [0.928, 1.417], [0.934, 1.4], [1.097, 1.934], [1.2, 2.0], [1.361, 2.0], [1.338, 2.367], [0.95, 2.373]];
export const NOSE_FRONT: P2[] = [[-0.233, -3.41], [-0.15, -3.435], [-0.15, -3.51], [0.15, -3.51], [0.15, -3.435], [0.233, -3.41], [0.233, -2.95], [-0.233, -2.95]];
export const NOSE_SIDE: P2[] = [[0, -2.95], [0.233, -2.95], [0.233, -1.61], [0, -1.61]];

const cache = new Map<number, number>();
/** the underside's height at x, z: the body's, and beside it the wing's */
export function belly(x: number, z: number): number {
  const u = Math.abs(x), k = Math.round(u * 2000) * 100000 + Math.round((z + 10) * 2000);
  let y = cache.get(k);
  if (y === undefined) {
    const b = u < 0.98 ? skinY(u, z, false) : NaN;
    y = Number.isFinite(b) ? b : Infinity;
    if (u > 0.9395 && z > 0) y = Math.min(y, wingAt(u, z)[0]);
    if (!Number.isFinite(y)) y = wingAt(Math.max(0.95, u), z)[0];
    cache.set(k, y);
  }
  return y;
}
/** the way in from the underside at x, z */
const inward = (x: number, z: number, e = 0.012): THREE.Vector3 => V(-(belly(x + e, z) - belly(x - e, z)) / (2 * e), 1, -(belly(x, z + e) - belly(x, z - e)) / (2 * e)).normalize();
/** the same, a hair higher on the body's steep lower side, where a panel's facets would stand proud of it */
const eased = (x: number, z: number): number => { const u = Math.abs(x); return belly(x, z) + (z > 0 && z < 0.75 && u > 0.88 && u < 1.0 ? 0.012 * Math.min(1, (0.75 - z) / 0.2) : 0.0012); };
const ON = { belly: eased, inward };
/** the plate round a bay's mouth behind the skin's edge, open inside `hole` */
const lip = (plan: P2[], hole: P2[]): THREE.BufferGeometry => press((z, x) => ({ p: V(x, belly(x, z), z), n: inward(x, z) }), grow(plan, 0.03).map(([x, z]): P2 => [z, x]), [hole.map(([x, z]): P2 => [z, x])], 0.006, 0.002);
/** where a bay's wall stands on the plate round its mouth */
const foot = (x: number, z: number): P2 => { const n = inward(x, z); return [x + n.x * 0.0145, belly(x, z) + n.y * 0.0145]; };
/** steps across a bay's mouth, from its far edge back */
const ACROSS = Array.from({ length: 19 }, (_, i) => 1 - (i + 1) / 20);

/** A piece of the outer skin: what else lay under the outline (the body's side inside the wing's root) is thrown away. */
const piece = (v: AirframeVisual, paint: THREE.Material, plan: P2[], top: number): THREE.BufferGeometry => under(opening(v, paint, plan, top), 0.012);
/** what of a piece lies no more than `d` above the underside */
function under(g: THREE.BufferGeometry, d: number): THREE.BufferGeometry {
  const p = g.attributes.position, keep: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const x = Math.abs(p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    if (y < belly(x, z) + d) keep.push(i, i + 1, i + 2);
  }
  const o = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute, n = a.itemSize, q = new Float32Array(keep.length * n);
    keep.forEach((k, j) => { for (let c = 0; c < n; c++) q[j * n + c] = a.array[k * n + c]; });
    o.setAttribute(name, new THREE.BufferAttribute(q, n));
  }
  return o;
}

/** Doors, bays and legs, over what buildGearSet made. */
export function buildGearGripen(v: AirframeVisual, paint: THREE.Material, number: string): void {
  // (the light far-away copy leaves out everything on the gear: its belly stays whole)
  if (modelDensity() < 1) return;
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  // (the legs and the doors' insides are a warm light grey, the bays the same in shadow)
  const grey = std(0x8c8e8a, 0.5, 0.12), rib = std(0x9fa09a, 0.55, 0.06, { vertexColors: true });
  const bayMat = std(0xa2a397, 0.75, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xe4e7e9, 0.16, 0.95), steel = std(0x7c8182, 0.45, 0.5);
  const dark = std(0x2a2d2e, 0.6, 0.3), rubber = std(0x141516, 0.7, 0.1), blue = std(0x2c5a9a, 0.5, 0.1), led = std(0xf1f4f5, 0.18, 0.5), yellow = std(0xc0a02c, 0.6, 0.05), pale = std(0xc2c4bf, 0.5, 0.1);
  const put = (to: THREE.Object3D, gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
    return o;
  };
  type Hung = Door & { face: Face; hinge: THREE.Vector3 };
  const hung: Hung[] = [];
  /** a door cut along `plan`, with its inner panel (outline [z, x], body frame) */
  const make = (plan: P2[], top: number, hinge: THREE.Vector3, axis: THREE.Vector3, open: number, panel: P2[], dishes: P2[][] = [], bend?: [number, number, number], hollow?: (x: number, z: number) => number): Hung => {
    const cutOut = piece(v, paint, plan, top), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, eased(x, z), z).sub(hinge), n: inward(x, z) });
    pivot.position.copy(hinge);
    pivot.name = 'gear-door';
    v.body.add(pivot);
    // (its edge stands square on the skin, also where the body's side and the wing meet in it and the skin's own normals turn away)
    const edged = cutOut.clone(), en = edged.getAttribute('normal').clone(), ep = edged.getAttribute('position');
    edged.setAttribute('normal', en);
    for (let i = 0; i < en.count; i++) { const m = inward(ep.getX(i), ep.getZ(i)); en.setXYZ(i, Math.abs(ep.getX(i)) < 0.002 ? 0.08 * Math.sign(hinge.x) : -m.x, -m.y, -m.z); } // (the long nose doors' seals lap over each other in the middle)
    const lined = put(pivot, inside(edged, plan, hinge, face, panel, dishes, ON, bend), rib);
    lined.castShadow = false;
    if (hollow) {
      // (shaded there as one smooth sheet: its layers lie within a millimetre of each other)
      const p = lined.geometry.getAttribute('position'), n = lined.geometry.getAttribute('normal'), c = lined.geometry.getAttribute('color'), q = V(0, 0, 0);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) + hinge.x, z = p.getZ(i) + hinge.z, y = eased(x, z) - hinge.y, h = p.getY(i) - y - 0.016, k = hollow(Math.abs(x), z);
        if (k <= 0) continue;
        if (h > 0) p.setY(i, y + 0.016 + h * (1 - 0.88 * k));
        q.fromBufferAttribute(n, i).lerp(inward(x, z), k).normalize();
        n.setXYZ(i, q.x, q.y, q.z);
        const t = c.getX(i) + (0.95 - c.getX(i)) * k;
        c.setXYZ(i, t, t, t);
      }
    }
    const skin = new THREE.Mesh(cutOut.translate(-hinge.x, -hinge.y, -hinge.z), paint);
    skin.castShadow = skin.receiveShadow = true;
    skin.userData.skin = true;
    pivot.add(skin);
    const leg: GearLeg = { pivot, axis: axis.clone().normalize(), retractDeg: -open, hideWhenUp: [], door: true, flush: true };
    v.gear.push(leg);
    const d = { leg, skin, face, hinge };
    hung.push(d);
    return d;
  };
  /** a jack from the bay (P, body frame; or a point of the leg on side `leg`, in its pivot's frame) to Q on a door (body frame, the door shut); it follows the door (gear.ts, doorRod) */
  const link = (d: Hung, P: THREE.Vector3, Q: THREE.Vector3, r: number, leg?: number) => {
    const prof: P2[] = leg === undefined
      ? [[0, 0], [r * 0.55, 0], [r * 0.55, 0.36], [r * 1.05, 0.37], [r * 1.12, 0.4], [r, 0.41], [r, 0.93], [r * 0.6, 0.95], [r * 0.6, 1], [0, 1]]
      : [[0, -0.05], [r * 1.5, -0.04], [r * 1.5, 0.05], [r, 0.09], [r, 0.9], [r * 1.5, 0.94], [r * 1.5, 1.04], [0, 1.05]];
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), leg === undefined ? dark : grey);
    o.castShadow = true;
    o.userData.rodAt = Q.clone().sub(d.hinge).toArray();
    o.userData.rodTo = P.toArray();
    if (leg !== undefined) o.userData.rodLeg = leg;
    d.leg.pivot.add(o);
    d.leg.hideWhenUp.push(o);
    doorRod(o, d.leg.pivot, v.gear);
  };
  /** a lug standing on a door's inner face at z, x with its pin `h` up along `dir`; the pin's middle (door's frame) */
  const lug = (d: Hung, z: number, x: number, h: number, dir: THREE.Vector3, q = 0.024): THREE.Vector3 => {
    const f = d.face(z, x), p = f.p.clone().addScaledVector(f.n, h), e = (k: number) => dir.clone().multiplyScalar(k);
    put(d.leg.pivot, [...[-0.02, 0.02].map((k) => limb([f.p.clone().addScaledVector(f.n, 0.016).add(e(k)), p.clone().add(e(k))], [q * 1.25, q * 0.7], 10)), rod(p.clone().add(e(-0.032)), p.clone().add(e(0.032)), q * 0.46, q * 0.46, 10)], grey);
    return p;
  };
  const legs = v.gear.filter((g) => g.rig), legOf = (s: number) => legs.find((g) => Math.sign(g.rig!.hinge.x) === s)!;

  // ---------------------------------------------------------------------------
  // the main bays: under the wing's root, the wheel's part ahead, the leg's narrowing behind it
  // ---------------------------------------------------------------------------
  const xi = along([[0.312, 0.748], [1.178, 0.748], [1.305, 0.95], [1.318, 0.934], [1.4, 0.934], [1.417, 0.928], [1.496, 0.793], [2.373, 0.95]]);
  const xo = along([[0.312, 0.967], [0.331, 1.294], [0.568, 1.395], [1.467, 1.395], [2.0, 1.361], [2.373, 1.338]]);
  const wall = along([[0.312, 0.6], [1.95, 0.6], [2.373, 0.8]]);
  /** the roof: a floor of the body's, the wing's upper skin */
  const roof = (x: number, z: number): number => (x < 0.95 ? 0.13 : Math.min(0.13, wingAt(x, z)[1] - 0.006));
  for (const s of [-1, 1]) {
    // (first the body's side inside the wing's root: it would stand across the bay)
    {
      const g = opening(v, paint, mirrorPlan(s, [[0.9, 1.15], [0.97, 1.15], [0.97, 2.37], [0.9, 2.37]]), 0.14), low = under(g, 0.03);
      const o = new THREE.Mesh(low, paint);
      o.castShadow = o.receiveShadow = true;
      v.body.add(o);
    }
    const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], swap = (p: P2[]): P2[] => p.map(([x, z]): P2 => [z, X(x)]), inset = (p: P2[], d: number) => swap(grow(p, -d)), Zax = V(0, 0, 1);

    // the door round the body's lower corner: it swings down and in on two goosenecks
    const h1 = V(X(0.62), -0.4585, 0.75), rise = 0.09, one = make(mirrorPlan(s, INNER), 0.12, h1, V(0, -s * rise, -s), 97, swap([[0.768, 0.342], [0.938, 0.342], [0.925, 0.8], [0.93, 1.255], [0.768, 1.155]]), [], [0.74, 0.98, 0.012]);
    one.leg.cycle = true;
    for (const z of [0.4, 1.08]) {
      const f = (x: number, up: number) => { const q = one.face(z, X(x)); return q.p.addScaledVector(q.n, up); }, o = V(0, (z - h1.z) * rise, z - h1.z);
      put(one.leg.pivot, [limb([f(0.875, 0.032), f(0.84, 0.046), f(0.79, 0.062), o.clone().add(V(X(0.09), 0.02, 0)), o.clone().add(V(X(0.04), 0.02, 0)), o], [0.01, 0.015, 0.019, 0.021, 0.02, 0.018], 10), rod(o.clone().add(V(0, 0, -0.035)), o.clone().add(V(0, 0, 0.035)), 0.021, 0.021, 14)], grey);
    }
    {
      const q = lug(one, 0.52, X(0.87), 0.07, Zax);
      link(one, V(X(0.64), -0.12, 0.52), q.add(h1), 0.02);
      // the up-lock's roller at its front corner, rivets along both ends
      const g = one.face(0.365, X(0.9)), p = g.p.clone().addScaledVector(g.n, 0.05);
      put(one.leg.pivot, [strip(roundBox(0.05, 0.05, 0.022, 0.006).translate(p.x, p.y, p.z)), rod(p.clone().add(V(-0.03, 0.02, 0)), p.clone().add(V(0.03, 0.02, 0)), 0.011, 0.011, 10)], grey, true);
      put(one.leg.pivot, bolts(one.face, [0.353, 1.14].flatMap((z) => Array.from({ length: 5 }, (_, i): P2 => [z, X(0.772 + i * 0.018)])), 0.0036), steel, true);
    }

    // the big door under the wheel: hung on its outer edge in the wing
    const h2 = V(X(1.393), (belly(1.38, 0.56) + belly(1.38, 1.47)) / 2 + 0.014, 1.015), dip = (belly(1.38, 1.47) - belly(1.38, 0.56)) / 0.91, two = make(mirrorPlan(s, OUTER), -0.002, h2, V(0, s * dip, s), 96, inset(OUTER, 0.03),
      [round([P(0.41, 1.0), P(0.41, 1.22), P(0.52, 1.3), P(0.52, 0.99)], 0.04), round([P(0.585, 0.985), P(0.585, 1.325), P(1.265, 1.345), P(1.265, 0.985)], 0.05), round([P(1.36, 0.99), P(1.36, 1.33), P(1.5, 1.33), P(1.76, 1.3), P(1.8, 1.12)], 0.05)], undefined,
      // (the wheel lies close over its outer half: the lining is pressed flat there)
      (x, z) => along([[1.18, 0], [1.27, 1]])(x) * along([[0.56, 0], [0.7, 1], [1.14, 1], [1.3, 0]])(z));
    two.leg.cycle = true;
    for (const z of [0.64, 1.45]) {
      const f = (x: number, up: number) => { const q = two.face(z, X(x)); return q.p.addScaledVector(q.n, up); }, o = V(X(1.383), belly(1.383, z) + 0.0135, z).sub(h2);
      put(two.leg.pivot, [limb([f(1.22, 0.018), f(1.29, 0.03), f(1.35, 0.03), o], [0.011, 0.013, 0.011, 0.007], 10), rod(o.clone().add(V(0, 0, -0.03)), o.clone().add(V(0, 0, 0.03)), 0.009, 0.009, 14)], grey);
    }
    {
      const q = lug(two, 1.39, X(1.21), 0.05, Zax, 0.022);
      link(two, V(X(1.36), 0.03, 1.39), q.add(h2), 0.017);
      const row = (a: P2, b: P2, n: number): P2[] => Array.from({ length: n }, (_, i): P2 => [a[0] + ((b[0] - a[0]) * i) / (n - 1), X(a[1] + ((b[1] - a[1]) * i) / (n - 1))]);
      put(two.leg.pivot, bolts(two.face, [...row([0.35, 0.99], [0.35, 1.27], 12), ...row([0.6, 1.378], [1.45, 1.378], 30), ...row([0.4, 0.967], [1.29, 0.971], 30), ...row([1.45, 0.967], [1.9, 1.1], 17), ...row([1.5, 1.375], [1.96, 1.346], 16)], 0.0036), steel, true);
      put(two.leg.pivot, edging(two.face, [1.0, 1.08, 1.16, 1.24].map((x): P2 => [0.42, X(x)]), 0.026, 1), grey);
      put(two.leg.pivot, [0.553, 1.31].map((z) => strip(press(two.face, slabZ(z - 0.012, z + 0.012, Math.min(X(0.985), X(1.35)), Math.max(X(0.985), X(1.35))), [], 0.034))), grey);
    }

    // the plate behind the leg: hung on the bay's rear edge, pulled down and up by the leg
    const h3 = V(X(1.144), (belly(0.96, 2.36) + belly(1.33, 2.36)) / 2 + 0.004, 2.362), slope = (belly(1.33, 2.36) - belly(0.96, 2.36)) / 0.37;
    const three = make(mirrorPlan(s, REAR), 0.08, h3, V(-1, -s * slope, 0), 107.5, inset([REAR[0], [0.934, 1.405], ...REAR.slice(3)], 0.026),
      [round([P(2.06, 1.0), P(2.06, 1.31), P(2.3, 1.29), P(2.3, 1.0)], 0.05), round([P(1.56, 0.87), P(1.56, 0.945), P(1.96, 1.05), P(1.96, 0.94)], 0.04)], [0.92, 0.97, 0.02]);
    three.leg.follow = legOf(s);
    {
      const H = legOf(s).rig!.hinge, across = V(1, 0, 0);
      const row = (a: P2, b: P2, n: number): P2[] => Array.from({ length: n }, (_, i): P2 => [a[0] + ((b[0] - a[0]) * i) / (n - 1), X(a[1] + ((b[1] - a[1]) * i) / (n - 1))]);
      put(three.leg.pivot, bolts(three.face, [...row([2.035, 1.0], [2.035, 1.33], 13), ...row([1.53, 0.815], [2.3, 0.955], 26), ...row([1.45, 0.925], [1.92, 1.07], 16)], 0.0036), steel, true);
      const q = lug(three, 1.98, X(1.06), 0.05, across, 0.02);
      link(three, V(X(1.075), -0.6, 2.27).sub(H), q.add(h3), 0.011, s);
      for (const x of [1.02, 1.27]) { const k = V(X(x - 1.144), (x - 1.144) * slope, 0); put(three.leg.pivot, [rod(k.clone().add(V(-0.03, -0.03 * s * slope, 0)), k.clone().add(V(0.03, 0.03 * s * slope, 0)), 0.01, 0.01, 14)], grey); }
    }

    // the bay itself
    const bay = new Bay(), mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse()), T = [0.03, 0.12, 0.24, 0.36, 0.48, 0.56, 0.62, 0.68, 0.76, 0.84, 0.92, 0.985], Z0 = 0.312, Z1 = 2.373;
    const right = (z: number): P2[] => {
      const i = xi(z), o = xo(z), a = Math.min(wall(z), i - 0.02), w = o + 0.022, under = belly(Math.max(a, 0.6), z);
      return [foot(i, z), [i - 0.012, belly(i, z) + 0.03], [a, Math.max(under, belly(i, z) - 0.03) + 0.045], ...T.map((t): P2 => { const x = a + (w - a) * t; return [x, roof(x, z)]; }), [w, Math.min(belly(o, z) + 0.04, roof(o, z) - 0.02)], foot(o, z)];
    };
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(2, -1));
    const zs = [Z0, 0.331, 0.36, 0.45, 0.568, 0.7, 0.85, 1.0, 1.1, 1.178, 1.22, 1.26, 1.305, 1.318, 1.36, 1.4, 1.417, 1.455, 1.496, 1.6, 1.75, 1.95, 2.0, 2.15, 2.3, Z1];
    bay.add(trough(sec, zs), 0.8);
    for (const z of [Z0, Z1]) bay.add(bulkhead(sec(z), mir(ACROSS.map((t): P2 => foot(xi(z) + (xo(z) - xi(z)) * t, z))), z), z < 1 ? 0.85 : 0.7);
    const all: P2[] = [[0.748, 0.312], [0.967, 0.312], [0.967, 0.331], [1.294, 0.331], [1.395, 0.568], [1.395, 1.467], [1.361, 2.0], [1.338, 2.367], [0.95, 2.373], [0.793, 1.496], [0.928, 1.417], [0.934, 1.4], [0.934, 1.305], [0.95, 1.305], [0.748, 1.178]], X2 = (p: P2[]): P2[] => p.map(([x, z]): P2 => [X(x), z]);
    bay.add(strip(lip(X2(all), X2(grow(all, -0.004)))), 1.1);
    for (const [z, w, dp, t] of [[0.42, 0.014, 0.028, 0.8], [0.68, 0.02, 0.04, 0.95], [0.94, 0.012, 0.016, 0.7], [1.18, 0.02, 0.026, 0.95], [1.5, 0.02, 0.04, 0.95], [1.8, 0.012, 0.022, 0.75], [2.06, 0.02, 0.032, 0.95]]) bay.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 26), t);
    const BLUE: Tint = [0.16, 0.34, 0.72];
    // the inner wall's uprights and rails, the front wall's
    for (let z = 0.4; z < 1.96; z += 0.13) { const y = Math.max(belly(0.6, z), belly(xi(z), z) - 0.03) + 0.06; box(wall(z) + 0.007, (y + 0.11) / 2, z, 0.014, 0.11 - y, 0.02, 1.0, 0.003); }
    for (const y of [-0.34, -0.08]) box(0.606, y, 1.13, 0.012, 0.014, 1.6, 0.95, 0.003);
    for (const x of [0.68, 0.8, 0.92]) { const y = belly(x, Z0) + 0.05; box(x, (y + 0.1) / 2, Z0 + 0.012, 0.014, 0.1 - y, 0.024, 1.0, 0.003); }
    // hydraulic lines: blue ones along the inner wall and out to the leg, black hoses, a pale return line
    for (let k = 0; k < 2; k++) pipe(0.0075, BLUE, [0.625, -0.25 - k * 0.028, 0.34], [0.628, -0.25 - k * 0.028, 0.9], [0.625, -0.27 - k * 0.028, 1.4], [0.64, -0.23 - k * 0.028, 1.75], [0.78, -0.12 - k * 0.02, 2.05], [0.93, -0.08 - k * 0.02, 2.2]);
    for (let k = 0; k < 3; k++) pipe(0.0085, 0.12, [0.63, 0.0 + k * 0.024, 0.36], [0.632, 0.02 + k * 0.024, 0.8], [0.63, 0.0 + k * 0.024, 1.3], [0.66, 0.03 + k * 0.02, 1.7], [0.84, 0.05 + k * 0.012, 2.0], [1.0, 0.05 + k * 0.01, 2.12]);
    pipe(0.0095, 1.05, [0.7, 0.09, 0.33], [0.72, 0.09, 0.8], [0.7, 0.095, 1.3], [0.76, 0.095, 1.8], [0.9, 0.08, 2.2]);
    // boxes on the walls, a bottle, the leg's trunnion blocks and the brace's
    for (const [x, y, z, w, h, l, t] of [[0.635, -0.15, 0.55, 0.06, 0.12, 0.16, 1.05], [0.64, -0.38, 0.86, 0.07, 0.1, 0.12, 0.4], [0.635, -0.13, 1.08, 0.06, 0.1, 0.13, 1.05], [0.65, -0.34, 1.32, 0.08, 0.13, 0.1, 1], [0.85, 0.09, 0.5, 0.14, 0.05, 0.16, 0.95], [0.72, 0.0, 2.0, 0.07, 0.14, 0.12, 0.45], [1.3, 0.04, 1.66, 0.08, 0.05, 0.16, 1]] as const) box(x, y, z, w, h, l, t);
    bay.add(rod(V(X(0.66), -0.06, 1.42), V(X(0.66), -0.06, 1.7), 0.034, 0.034, 18), [0.75, 0.2, 0.15]);
    for (const [x, b] of [[0.885, 0.2], [1.342, 0.16]]) box(x, 0.0 - b / 2, 2.23, 0.03, b, 0.13, 1.05, 0.01);
    for (const e of [-0.034, 0.034]) box(0.835 + e, -0.2, 1.5, 0.014, 0.16, 0.08);
    three.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.45, 0.1)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bay
  // ---------------------------------------------------------------------------
  {
    const N = legs.find((g) => g.rig!.hinge.x === 0)!, HN = N.rig!.hinge;
    // the plate ahead of the leg: hinged at its front edge, drawn along by the leg with two rods
    // (the landing light's round window is cut out of the plate first)
    opening(v, paint, Array.from({ length: 28 }, (_, i): P2 => [0.14 + 0.0625 * Math.cos((i * Math.PI) / 14), -3.285 + 0.0625 * Math.sin((i * Math.PI) / 14)]), -0.3);
    const h = V(0, -0.5, -3.497), d = make(NOSE_FRONT, -0.3, h, V(1, 0, 0), 65, [[-3.475, -0.12], [-3.475, 0.12], [-3.39, 0.205], [-2.975, 0.205], [-2.975, -0.205], [-3.39, -0.205]],
      [round([[-3.2, -0.17], [-3.2, 0.17], [-3.02, 0.17], [-3.02, -0.17]], 0.04), round([[-3.38, -0.17], [-3.38, 0.03], [-3.23, 0.03], [-3.23, -0.17]], 0.04)]);
    d.leg.follow = N;
    {
      // the jet's last four across it, read from ahead: a piece of its own skin with a sheet of its own, sharper than the belly's
      const w = 0.43, tall = 0.15, zc = -3.074, c = document.createElement('canvas');
      c.width = 1024;
      c.height = 357;
      const q = c.getContext('2d')!, big = 0.125 * (c.height / tall);
      q.translate(c.width / 2, c.height / 2);
      q.font = `${big * 1.38}px "Bahnschrift", "DIN Alternate", "Arial Narrow", Arial, sans-serif`;
      q.scale((0.375 * (c.width / w)) / Math.max(1, q.measureText(number).width), 1);
      q.fillStyle = 'rgb(58,62,70)';
      q.textAlign = 'center';
      q.textBaseline = 'middle';
      q.fillText(number, 0, big * 0.05);
      const map = new THREE.CanvasTexture(c), g = d.skin.geometry.clone(), p = g.getAttribute('position'), uv = new Float32Array(p.count * 2);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      for (let i = 0; i < p.count; i++) uv.set([0.5 - (p.getX(i) + h.x) / w, 0.5 - (p.getZ(i) + h.z - zc) / tall], i * 2);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const o = new THREE.Mesh(g, std(0xffffff, 0.6, 0.05, { map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      o.receiveShadow = true;
      o.userData.mark = true;
      d.leg.pivot.add(o);
    }
    for (const x of [-0.233, 0.233]) {
      // (its long sides' edge in one piece: where the skin was cut across for the lamp's window a sliver of it was missing)
      const pos: number[] = [], tone: number[] = [], at = (i: number, k: number) => { const f = d.face(-3.41 + (0.46 * i) / 10, x); return f.p.addScaledVector(f.n, k).toArray(); };
      for (let i = 0; i < 10; i++) for (const [a, b, c] of [[0, DOOR_T * 0.45, 0.06], [DOOR_T * 0.45, DOOR_T, 1]]) {
        const q = [at(i, a), at(i + 1, a), at(i, b), at(i + 1, b)];
        for (const k of x > 0 ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]) { pos.push(...q[k]); tone.push(c, c, c); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const e = strip(g);
      e.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
      put(d.leg.pivot, [e], rib);
    }
    for (const x of [-0.11, 0.11]) {
      const o = V(x, 0, 0), f = (z: number, up: number) => { const q = d.face(z, x); return q.p.addScaledVector(q.n, up); };
      put(d.leg.pivot, [limb([f(-3.36, 0.018), f(-3.42, 0.03), f(-3.47, 0.03), o], [0.011, 0.015, 0.016, 0.014], 10), rod(V(x - 0.028, 0, 0), V(x + 0.028, 0, 0), 0.015, 0.015, 14)], grey);
      const q = lug(d, -3.05, x, 0.045, V(1, 0, 0), 0.02);
      link(d, V(Math.sign(x) * 0.094, -0.71, HN.z + 0.026).sub(HN), q.add(h), 0.009, 0);
    }
    {
      // the landing light behind its round window: a bright bowl with a glass over it, its can behind
      const f = d.face(-3.285, 0.14), at = (r: number, k: number) => f.p.clone().addScaledVector(f.n, k).add(V(0, 0, 0)), up = f.n.clone();
      const bowl = strip(new THREE.LatheGeometry([[0.001, 0.05], [0.03, 0.044], [0.052, 0.026], [0.062, 0.002]].map(([a, b]) => new THREE.Vector2(a, b)), 30)), turnTo = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), up);
      put(d.leg.pivot, [rod(at(0, 0.017), at(0, 0.062), 0.0595, 0.053, 30)], dark);
      put(d.leg.pivot, [rod(at(0, 0.03), at(0, 0.037), 0.0665, 0.0665, 30)], grey);
      const c = at(0, -0.005);
      const m = put(d.leg.pivot, [bowl.applyQuaternion(turnTo).translate(c.x, c.y, c.z)], led);
      (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      // (a floor in it with fourteen small lenses in rows, a bright ring round them)
      put(d.leg.pivot, [rod(at(0, 0.0145), at(0, 0.012), 0.058, 0.058, 30)], steel);
      put(d.leg.pivot, [strip(new THREE.TorusGeometry(0.0605, 0.0026, 8, 40).rotateX(Math.PI / 2).applyQuaternion(turnTo)).translate(...at(0, 0.0032).toArray())], steel, true);
      const spots = [3, 4, 4, 3].flatMap((n, a) => Array.from({ length: n }, (_, b): P2 => [(b - (n - 1) / 2) * 0.0262, (a - 1.5) * 0.0232])), set = (g: THREE.BufferGeometry) => strip(g.applyQuaternion(turnTo).translate(f.p.x, f.p.y, f.p.z));
      put(d.leg.pivot, spots.map(([a, b]) => set(new THREE.CylinderGeometry(0.0112, 0.0108, 0.009, 18).translate(a, 0.0125, b))), steel);
      put(d.leg.pivot, spots.map(([a, b]) => set(new THREE.CircleGeometry(0.0088, 18).rotateX(Math.PI / 2).translate(a, 0.0035, b))), pm.lens).receiveShadow = false;
    }

    // the two long doors behind it: they open for the leg and shut again
    for (const s of [-1, 1]) {
      const X = (x: number) => s * x, h2 = V(X(0.234), belly(0.233, -2.3) + 0.0165, -2.28), e = make(mirrorPlan(s, NOSE_SIDE), -0.3, h2, V(0, 0, s), 97, [[-2.925, X(0.022)], [-2.925, X(0.212)], [-1.635, X(0.212)], [-1.635, X(0.022)]],
        [[-2.88, -2.5], [-2.42, -2.06], [-1.98, -1.68]].map(([a, b]) => round([[a, X(0.045)], [a, X(0.185)], [b, X(0.185)], [b, X(0.045)]], 0.035)));
      e.leg.cycle = true;
      for (const z of [-2.9, -2.386, -1.8]) {
        const f = (x: number, up: number) => { const q = e.face(z, X(x)); return q.p.addScaledVector(q.n, up); }, o = V(0, 0, z - h2.z);
        put(e.leg.pivot, [limb([f(0.12, 0.018), f(0.17, 0.028), f(0.205, 0.024), o], [0.01, 0.012, 0.01, 0.007], 10), rod(o.clone().add(V(0, 0, -0.028)), o.clone().add(V(0, 0, 0.028)), 0.007, 0.007, 12)], grey);
      }
      const q = lug(e, -2.62, X(0.13), 0.045, V(0, 0, 1), 0.018);
      link(e, V(X(0.225), -0.26, -2.62), q.add(h2), 0.013);
      put(e.leg.pivot, bolts(e.face, Array.from({ length: 30 }, (_, i): P2 => [-2.91 + i * 0.0435, X(0.033)]), 0.0032), steel, true);
    }

    const bay = new Bay(), Za = -3.51, Zb = -1.61, W = 0.244, edge = along([[Za, 0.15], [-3.435, 0.15], [-3.41, 0.233], [Zb, 0.233]]), wide = along([[Za, 0.17], [-3.44, 0.17], [-3.4, W], [Zb, W]]);
    // (its roof is the cockpit's floor, higher behind it where the wheel lies)
    const roofY = along([[Za, -0.33], [-3.35, -0.26], [-2.76, -0.245], [-2.66, -0.13], [-2.3, -0.02], [-2.2, 0.03], [Zb, 0.03]]);
    const sec = (z: number): P2[] => { const a = edge(z), w = wide(z), y = belly(a, z), r = roofY(z), f = foot(a, z); return [[-f[0], f[1]], [-w, y + 0.03], [-w, r - 0.03], [-w + 0.03, r], [0, r], [w - 0.03, r], [w, r - 0.03], [w, y + 0.03], f]; };
    const zs = [Za, -3.475, -3.44, -3.425, -3.41, -3.4, -3.35, -3.2, -2.95, -2.76, -2.7, -2.66, -2.5, -2.3, -2.2, -2.0, -1.8, Zb];
    bay.add(trough(sec, zs), 0.8);
    for (const z of [Za, Zb]) bay.add(bulkhead(sec(z), ACROSS.map((t) => t * 2 - 1).map((t): P2 => foot(edge(z) * t, z)), z), 0.85);
    const mouth: P2[] = [[-0.15, -3.51], [0.15, -3.51], [0.15, -3.435], [0.233, -3.41], [0.233, -1.61], [-0.233, -1.61], [-0.233, -3.41], [-0.15, -3.435]];
    bay.add(strip(lip(mouth, grow(mouth, -0.003))), 1.1);
    const box = (x: number, y: number, z: number, a: number, q: number, l: number, t: Tint | number = 1.05) => bay.add(roundBox(a, q, l, Math.min(0.008, a * 0.3, q * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 6, 26), t);
    for (let z = -3.33; z < -1.65; z += 0.15) for (const x of [-1, 1]) { const r = roofY(z), y = belly(0.23, z) + 0.05; box(x * (W - 0.007), (r + y) / 2, z, 0.014, r - y, 0.02, 1.02); }
    for (const x of [-1, 1]) box(x * (W - 0.006), -0.4, -2.45, 0.012, 0.014, 1.65, 0.95);
    for (const z of [-3.2, -2.9, -2.4, -2.05, -1.8]) box(0, roofY(z) - 0.012, z, 0.44, 0.024, 0.02, 0.9);
    for (const x of [-1, 1]) for (let k = 0; k < 2; k++) pipe(0.0075, k ? [0.16, 0.34, 0.72] : 0.12, [x * 0.225, -0.33 - k * 0.026, -3.36], [x * 0.222, -0.32 - k * 0.026, -3.0], [x * 0.225, -0.34 - k * 0.026, -2.6], [x * 0.222, -0.3 - k * 0.026, -2.2], [x * 0.225, -0.32 - k * 0.026, -1.64]);
    pipe(0.0085, 1.05, [0.1, -0.285, -3.4], [0.11, -0.285, -3.1], [0.1, -0.265, -2.8], [0.1, -0.15, -2.62], [0.1, -0.03, -2.2], [0.1, 0.012, -1.65]);
    for (const [x, y, z, a, q, l, t] of [[0.21, -0.42, -2.75, 0.05, 0.07, 0.15, 1.05], [-0.21, -0.42, -2.55, 0.05, 0.07, 0.12, 0.4], [0.2, -0.12, -2.15, 0.07, 0.12, 0.16, 1.02], [-0.2, -0.1, -1.95, 0.07, 0.1, 0.2, 0.95], [0.21, -0.4, -1.75, 0.05, 0.08, 0.12, 0.4], [-0.12, -0.3, -3.3, 0.1, 0.06, 0.1, 1]] as const) box(x, y, z, a, q, l, t);
    // the leg's trunnion blocks, the strut's fork
    for (const s of [-1, 1]) box(s * 0.224, -0.4, -3.07, 0.03, 0.13, 0.14);
    for (const e of [-0.036, 0.036]) box(e, -0.4, -3.45, 0.012, 0.12, 0.07);
    d.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.45, 0.0)), bayMat, v.body, false));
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
    const unit = (g: THREE.BufferGeometry, l: number) => strip(g.scale(1, 1 / l, 1)), lz = (p: P2[], l: number) => unit(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 20), l);
    /** a torque link, `l` long up y: two cast cheeks that close in on its joint, a web between them, a wide eye at its root */
    const link2 = (l: number, w0: number, w1: number) => {
      const c = new THREE.Shape([[-w0, 0.012], [w0, 0.012], [w1, l - 0.004], [-w1, l - 0.004]].map(([x, y]) => new THREE.Vector2(x, y)));
      const cheeks = [-1, 1].map((e) => { const g = cut(hull([[0, 0, 0.027], [0, l, 0.0165]]), -0.0065, 0.0065), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + e * (w0 + ((w1 - w0) * Math.min(1, Math.max(0, p.getY(i) / l))))); return unit(g, l); });
      return [...cheeks, unit(new THREE.ExtrudeGeometry(c, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006), l), unit(new THREE.CylinderGeometry(0.026, 0.026, w0 * 2 + 0.028, 24).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(0.0165, 0.0165, w1 * 2 + 0.02, 18).rotateZ(Math.PI / 2).translate(0, l, 0), l)];
    };
    /** a black hose with its fittings, coloured bands round it at `at` (0-1 along it) */
    const banded = (p: THREE.Vector3[], q: number, at: number[], to: THREE.Object3D = leg.pivot) => {
      const h = pipework(p, q), c = new THREE.CatmullRomCurve3(p), d = 0.007 / c.getLength();
      put(to, [h.hose], rubber, true);
      put(to, [h.ends], steel, true);
      put(to, at.map((t) => rod(c.getPointAt(Math.max(0, t - d)), c.getPointAt(Math.min(1, t + d)), q * 1.22, q * 1.22, 10)), yellow, true);
    };
    if (s) {
      /** a point of the jet's right side, in the leg's frame */
      const L = (x: number, y: number, z: number) => V(s * x, y, z).sub(H), [px, py, pz] = MAIN.pin, W = seat[0], wx = Math.abs(W.x + H.x), wy = W.y + H.y, wz = W.z + H.z;
      const d0 = V(wx - px, wy - py, wz - pz), d1 = V(MAIN.home[0] - px, MAIN.home[1] - py, MAIN.home[2] - pz), stand = d0.length(), home = d1.length();
      d0.normalize();
      d1.normalize();
      // the pin's line, as near straight across as the two places of the wheel allow, and how far the leg swings about it
      const e = d1.clone().sub(d0).normalize(), ax = V(1, 0, 0).addScaledVector(e, -e.x).normalize(), flat = (a: THREE.Vector3, n: THREE.Vector3) => a.clone().addScaledVector(n, -a.dot(n)).normalize(), turn = (a: THREE.Vector3, b: THREE.Vector3, n: THREE.Vector3) => Math.atan2(a.clone().cross(b).dot(n), a.dot(b));
      const swing = turn(flat(d0, ax), flat(d1, ax), ax);
      leg.axis.set(ax.x, s * ax.y, s * ax.z);
      leg.retractDeg = swing / D2R;
      r.dir.set(s * d0.x, d0.y, d0.z);
      r.extend = MAIN.stroke;
      r.draw = home - stand;
      r.drawBy = 0.6;
      // the wheel turns about the leg as it goes in, its outer face up
      const lies = flat(V(1, 0, 0).applyAxisAngle(ax, swing), d1), up = flat(V(-0.03, 1, 0), d1);
      const turner = new THREE.Group();
      leg.pivot.add(turner);
      turner.add(r.lower);
      r.turner = turner;
      leg.turn = { o: null, axis: r.dir, angle: s * turn(lies, up, d1), from: MAIN.from };

      const kx = d0.x / d0.y, kz = d0.z / d0.y;
      /** on the leg's line at height y, `x` outboard and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(px + (y - py) * kx + x, y, pz + (y - py) * kz + z), ring = (y0: number, y1: number, q: number, seg = 28) => rod(on(y0), on(y1), q, q, seg);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, k = 0.01) => strip(roundBox(w, h, l, Math.min(k, w * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z));
      const pinAt = (t: number) => V(s * ax.x * t, ax.y * t, ax.z * t);
      // --- the head: a pin across the jet in two arms cast in one with the cylinder, a web between them
      put(leg.pivot, [
        rod(pinAt(-0.12), pinAt(0.34), 0.03, 0.03, 20), rod(pinAt(-0.125), pinAt(-0.06), 0.05, 0.05, 26), rod(pinAt(0.27), pinAt(0.345), 0.05, 0.05, 26),
        limb([pinAt(-0.09), on(-0.2, -0.045), on(-0.31, -0.01), on(-0.4)], [0.046, 0.054, 0.066, 0.076], 22), limb([pinAt(0.3), on(-0.17, 0.2, 0.0), on(-0.28, 0.09, 0), on(-0.4, 0.01, 0)], [0.045, 0.043, 0.05, 0.066], 18),
        gusset([pinAt(-0.05), pinAt(0.29), on(-0.17, 0.2), on(-0.32, 0.03), on(-0.3, -0.02)], 0.016, 0.034), limb([on(-0.12, -0.03), on(-0.115, 0.1), on(-0.12, 0.24)], [0.017, 0.015, 0.017], 10),
        // the cylinder: a tapered casting between flanges, ribs down it
        limb([on(-0.34), on(-0.4), on(-0.57), on(-0.7)], [0.07, 0.079, 0.083, 0.078], 32), ring(-0.358, -0.374, 0.085), ring(-0.572, -0.592, 0.0925), ring(-0.683, -0.703, 0.087),
        ...[20, 75, 130, 200, 250, 340].map((a) => { const c = Math.cos(a * D2R), w = Math.sin(a * D2R); return limb([on(-0.372, c * 0.078, w * 0.078), on(-0.575, c * 0.083, w * 0.083)], [0.0075, 0.0085], 6); }),
        // the lamp's bracket: two open side plates and the struts between them
        ...[-0.037, 0.037].map((e) => gusset([on(-0.43, e, -0.055), on(-0.45, e, -0.095), on(-0.49, e, -0.133), on(-0.61, e, -0.133), on(-0.645, e, -0.1), on(-0.635, e, -0.055)], 0.009, 0.026)), ...[[-0.452, -0.09], [-0.636, -0.102]].map(([y, z]) => rod(on(y, -0.042, z), on(y, 0.042, z), 0.0095, 0.0095, 10)),
        // the brace's knuckle ahead, the jack's lug behind
        ...[-0.034, 0.034].map((e) => limb([on(-0.65, -0.036 + e, -0.04), on(-0.672, -0.045 + e, -0.1), on(-0.685, -0.045 + e, -0.15)], [0.034, 0.031, 0.03], 14)), rod(on(-0.685, -0.096, -0.15), on(-0.685, 0.006, -0.15), 0.0165, 0.0165, 16),
        ...[-0.024, 0.024].map((e) => limb([on(-0.36, -0.03 + e, 0.03), on(-0.37, -0.06 + e, 0.082)], [0.034, 0.022], 12)), rod(on(-0.37, -0.095, 0.082), on(-0.37, -0.025, 0.082), 0.013, 0.013, 10),
        // a valve block outboard with its caps, the rear plate's lug
        block(on(-0.64, 0.088, 0.03), 0.034, 0.055, 0.075), rod(on(-0.627, 0.1, 0.045), on(-0.627, 0.122, 0.045), 0.011, 0.011, 12), rod(on(-0.65, 0.1, 0.015), on(-0.65, 0.118, 0.015), 0.009, 0.009, 12), limb([on(-0.6, 0.02, 0.05), L(1.075, -0.6, 2.27)], [0.022, 0.015], 10),
      ], grey);
      put(leg.pivot, [rod(pinAt(0.346), pinAt(0.352), 0.034, 0.034, 20), rod(pinAt(-0.131), pinAt(-0.126), 0.034, 0.034, 20), flange(on(-0.7035), on(-0.6), 0.086, 0.006, 16).heads, flange(on(-0.5715), on(-0.7), 0.091, 0.005, 16, 0.0045).heads, ...[-0.096, 0.006].map((x) => rod(on(-0.685, x - 0.004, -0.15), on(-0.685, x + 0.004, -0.15), 0.011, 0.011, 6)),
        tube([on(-0.602, 0.03, 0.088), on(-0.604, 0.088, 0.04), on(-0.608, 0.094, -0.02), on(-0.616, 0.062, -0.074), on(-0.64, 0.045, -0.1)], 0.0045, 7, 30)], steel, true);
      put(leg.pivot, [rod(on(-0.6035, 0.0945, 0.018), on(-0.6055, 0.096, 0.0), 0.0056, 0.0056, 8)], blue, true);
      {
        // the lamp: a round black can full of small bright lenses in rings
        const p = on(-0.55, 0, -0.135), dots: THREE.BufferGeometry[] = [];
        put(leg.pivot, [rod(p, p.clone().add(V(0, 0, -0.052)), 0.064, 0.0745, 34), ...[-0.03, 0, 0.03].map((e) => strip(new THREE.BoxGeometry(0.006, 0.1, 0.018).translate(p.x + e, p.y, p.z + 0.004)))], dark);
        put(leg.pivot, [strip(new THREE.TorusGeometry(0.0735, 0.0042, 8, 36).translate(p.x, p.y, p.z - 0.052))], grey);
        for (const [n, q] of [[1, 0], [6, 0.0195], [12, 0.0385], [18, 0.0575]]) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + n; dots.push(rod(p.clone().add(V(Math.cos(a) * q, Math.sin(a) * q, -0.0515)), p.clone().add(V(Math.cos(a) * q, Math.sin(a) * q, -0.0555)), 0.0083, 0.0062, 8)); }
        put(leg.pivot, dots, pm.lens).receiveShadow = false;
      }
      // the conduits down its back from the wing, the plates riveted on it
      for (const e of [0, 1, 2]) banded([on(-0.13, 0.06 + e * 0.022, 0.05), on(-0.26, 0.04 + e * 0.02, 0.085), on(-0.42, 0.012 + e * 0.02, 0.094), on(-0.56, -0.004 + e * 0.021, 0.102), on(-0.675, -0.012 + e * 0.02, 0.1)], 0.0082, [0.34 + e * 0.07, 0.62 - e * 0.05, 0.84]);
      { const d = plate(on(-0.5), on(-0.42), 0.0815, 0.62, V(s, 0, 0.25), 5); put(leg.pivot, [d.sheet], dark, true); put(leg.pivot, [d.print], pale, true); }
      // (the right leg's outer side carries a black valve with a yellow ring as well)
      if (s > 0) {
        const c = (z: number, u = 0, x = 0.128) => on(-0.655 + u, x, z);
        put(leg.pivot, [gusset([c(-0.028, 0.052, 0.166), c(0.02, 0.052, 0.166), c(0.02, -0.052, 0.166), c(-0.028, -0.052, 0.166)], 0.008), ...[-0.04, 0.04].map((u) => limb([c(-0.004, u, 0.07), c(-0.004, u, 0.166)], [0.01, 0.009], 8))], grey);
        put(leg.pivot, [rod(c(0.07), c(-0.034), 0.034, 0.034, 26), rod(c(-0.034), c(-0.075), 0.02, 0.018, 16), limb([c(-0.075), c(-0.105, -0.006, 0.112), c(-0.125, -0.012, 0.075)], [0.0135, 0.0135, 0.0125], 10), ...[[0.034, -0.016], [0.034, 0.01], [0, -0.004], [-0.034, -0.016], [-0.034, 0.01]].map(([u, z]) => rod(c(z, u, 0.17), c(z, u, 0.1715), 0.0075, 0.0075, 12))], dark, true);
        put(leg.pivot, [rod(c(0.07), c(0.079), 0.038, 0.038, 28)], yellow, true);
      }
      // --- the collar that turns with the wheel; the torque links behind it, a hose looped ahead
      const K = 0.081, foot1 = wy + 0.4, top = on(-0.724, 0, K), root = on(foot1 + 0.044, 0, K);
      /** a pair of lugs on the line at height y, a pin through them */
      const lugs = (y: number) => [...[-0.05, 0.05].map((e) => limb([on(y, e * 0.9, 0.04), on(y, e, K)], [0.027, 0.021], 14)), rod(on(y, -0.068, K), on(y, 0.068, K), 0.0125, 0.0125, 12)];
      put(turner, [ring(-0.704, -0.746, 0.079), ring(-0.746, -0.758, 0.064), ...lugs(-0.724)], grey);
      put(low, [rod(on(-0.6), on(foot1 + 0.03), 0.051, 0.051, 32)], chrome);
      // --- the foot: a deep collar round the piston, a cast arm in and down the wheel's inner side to the axle
      const xa = wx - 0.17, A = (x: number) => L(x, wy, wz), px1 = Math.abs(on(foot1).x + H.x), spine = new THREE.CatmullRomCurve3([V(px1, foot1 + 0.01, 0), V(px1 - 0.03, foot1 - 0.035, 0), V(xa + 0.044, foot1 - 0.062, 0), V(xa + 0.008, foot1 - 0.125, 0), V(xa, wy + 0.17, 0), V(xa, wy, 0)]);
      const wide = along([[0, 0.05], [0.2, 0.04], [0.4, 0.034], [0.75, 0.031], [1, 0.037]]), edge = (e: number) => Array.from({ length: 25 }, (_, i): P2 => { const t = i / 24, p = spine.getPoint(t), d = spine.getTangent(t); return [p.x - d.y * e * wide(t), p.y + d.x * e * wide(t)]; });
      const arm = new THREE.Shape([...edge(1), ...edge(-1).reverse()].map(([x, y]) => new THREE.Vector2(s * x - H.x, y - H.y)));
      put(low, [
        limb([on(foot1 + 0.088), on(foot1 + 0.08), on(foot1 + 0.01), on(foot1 - 0.03), on(foot1 - 0.052)], [0.06, 0.064, 0.061, 0.057, 0.045], 32), ring(foot1 + 0.09, foot1 + 0.076, 0.066),
        creased(strip(new THREE.ExtrudeGeometry(arm, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.009, bevelSize: 0.006, bevelSegments: 2 }).translate(0, 0, wz - H.z - 0.025))),
        rod(A(xa - 0.043), A(xa + 0.05), 0.047, 0.047, 30), rod(A(xa), A(wx + 0.05), 0.03, 0.028, 18), ...lugs(foot1 + 0.044),
        // the ring to tie it down by, on the outer side: two ears and an upright pin; the brakes' union ahead
        ...[-0.004, 0.046].map((y) => limb([on(foot1 + y, 0.045, -0.012), on(foot1 + y, 0.092, -0.018)], [0.014, 0.0115], 10)), rod(on(foot1 - 0.026, 0.09, -0.018), on(foot1 + 0.066, 0.09, -0.018), 0.0095, 0.0095, 12), rod(on(foot1 + 0.066, 0.09, -0.018), on(foot1 + 0.075, 0.09, -0.018), 0.014, 0.014, 6),
        block(on(foot1 + 0.034, -0.002, -0.064), 0.05, 0.042, 0.034, 0.006),
      ], grey);
      put(low, [rod(A(xa - 0.049), A(xa - 0.043), 0.027, 0.027, 6), rod(on(foot1 + 0.044, -0.0835, K), on(foot1 + 0.044, 0.0835, K), 0.01, 0.01, 6), rod(on(foot1 + 0.034, 0.014, -0.078), on(foot1 + 0.034, 0.014, -0.098), 0.0085, 0.0085, 6), rod(on(foot1 + 0.03, -0.01, -0.077), on(foot1 + 0.022, -0.014, -0.088), 0.0085, 0.0085, 6)], steel, true);
      // (the clamps round the arm that hold the brakes' pipe)
      put(low, [0.115, 0.2].map((y) => { const p = L(xa + (y > 0.15 ? 0.002 : 0), wy + y, wz); return strip(roundBox(0.082, 0.013, 0.076, 0.004).translate(p.x, p.y, p.z)); }), dark, true);
      {
        const b = brake({ c: A(wx), to: V(-s, 0, 0), x: 0.092, reach: 0.034, pistons: [30, 90, 150, 210, 270, 330], r: 0.104, q: 0.024, disc: 0.152 });
        put(low, [b.cast, b.discs], std(0x54585a, 0.55, 0.25));
        put(low, [b.caps, b.pipe], steel, true);
        banded([on(foot1 + 0.022, -0.014, -0.088), L(xa + 0.055, wy + 0.3, wz - 0.06), L(xa - 0.012, wy + 0.2, wz - 0.052), L(xa - 0.02, wy + 0.11, wz - 0.05)], 0.0072, [0.22, 0.6], low);
      }
      const w = r.wheels[0];
      w.position.copy(W);
      low.add(w);
      wheel(w, WHEELS.main.r, WHEELS.main.w, s, true);
      {
        const l = 0.16, pair = () => {
          const o = put(turner, link2(l, 0.038, 0.016), grey), pins = (x: number, y: number, q: number) => unit(new THREE.CylinderGeometry(q, q, x * 2, 20).rotateZ(Math.PI / 2).translate(0, y, 0), l);
          put(o, [pins(0.0525, 0, 0.0195), pins(0.0265, l, 0.0125)], dark, true);
          put(o, [pins(0.0535, 0, 0.0135), pins(0.03, l, 0.0075)], steel, true);
          return o;
        };
        r.links = { upper: pair(), lower: pair(), a: top, b: root, l1: l, l2: l, pole: V(0, 0, 1), across: V(1, 0, 0) };
        // the harness clipped along both links
        for (const o of [r.links.upper, r.links.lower]) {
          const line = [V(s * 0.03, 0.012, 0.027), V(s * 0.03, l * 0.45, 0.026), V(s * 0.016, l * 0.96, 0.02)];
          put(o, [unit(tube(line, 0.0068, 7, 16), l)], rubber, true);
          put(o, [0.3, 0.66].map((t) => unit(rod(line[0].clone().lerp(line[2], t - 0.03).add(V(0, 0, 0.002)), line[0].clone().lerp(line[2], t + 0.03).add(V(0, 0, 0.002)), 0.0088, 0.0088, 8), l)), yellow, true);
        }
        // the brakes' hose, from the cylinder's front in a loop to the union on the foot: it straightens as the shock comes out
        const a = on(-0.69, 0.02, -0.088), b = on(foot1 + 0.034, 0.014, -0.098), h = a.distanceTo(b), loop = new THREE.Group(), path = [V(0, 0, 0), V(0, h * 0.08, 0.05), V(0, h * 0.38, 0.088), V(0, h * 0.78, 0.05), V(0, h, 0)];
        turner.add(loop);
        put(loop, [unit(tube(path, 0.0078, 8, 34), h)], rubber);
        put(loop, [0.42, 0.72].map((t) => { const c = new THREE.CatmullRomCurve3(path); return unit(rod(c.getPointAt(t), c.getPointAt(t + 0.045), 0.0088, 0.0088, 10), h); }), pale, true);
        r.loops = [{ o: loop, a, b }];
        put(leg.pivot, [rod(on(-0.672, 0.02, -0.07), a, 0.0115, 0.0105, 8)], steel, true);
      }
      // --- the brace ahead of the leg, a cast plate with round holes over a knee and a strut with a big eye; the jack that pulls the leg up
      {
        const p = V(s * 0.835, -0.24, 1.5), q = on(-0.685, -0.045, -0.15), d = p.distanceTo(q.clone().add(H)), l1 = d * 0.53, l2 = d * 0.475, eye = (y: number, q0: number, w0: number, l: number) => unit(new THREE.CylinderGeometry(q0, q0, w0, 26).rotateX(Math.PI / 2).translate(0, y, 0), l);
        const flat = (pts: P2[], holes: P2[][], t: number, l: number) => { const c = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); for (const k of holes) c.holes.push(new THREE.Path(k.map(([x, y]) => new THREE.Vector2(x, y)))); return unit(creased(strip(new THREE.ExtrudeGeometry(c, { depth: t - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 }).translate(0, 0, 0.002 - t / 2))), l); };
        const dir = q.clone().add(H).sub(p).normalize(), across = V(1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir).invert()), roll = Math.atan2(across.x, across.z);
        const up1 = put(v.body, [flat([[-0.03, 0], [0.03, 0], [0.046, l1 * 0.2], [0.034, l1 * 0.85], [0.026, l1], [-0.026, l1], [-0.034, l1 * 0.85], [-0.046, l1 * 0.2]], [0.22, 0.4, 0.57, 0.73].map((t) => spot(0, l1 * t, 0.024 - t * 0.008, 16)), 0.012, l1), ...[-1, 1].map((e) => unit(limb([V(e * 0.026, 0, 0), V(e * 0.045, l1 * 0.2, 0), V(e * 0.034, l1 * 0.85, 0), V(e * 0.018, l1, 0)], [0.013, 0.0125, 0.0115, 0.013], 8), l1)), eye(0, 0.034, 0.06, l1), eye(l1, 0.038, 0.03, l1)], grey);
        const bar = put(v.body, [unit(limb([V(0, 0, 0), V(0, l2 * 0.12, 0), V(0, l2 * 0.5, 0), V(0, l2 * 0.62, 0)], [0.024, 0.0205, 0.021, 0.022], 16), l2), flat([[-0.021, l2 * 0.5], [0.021, l2 * 0.5], [0.033, l2 * 0.94], [-0.033, l2 * 0.94]], [round([[-0.008, l2 * 0.6], [0.008, l2 * 0.6], [0.017, l2 * 0.83], [-0.017, l2 * 0.83]], 0.008)], 0.034, l2), eye(0, 0.038, 0.056, l2), eye(l2, 0.0385, 0.046, l2)], grey);
        put(up1, [unit(coil(V(0.062, l1 * 0.52, 0), V(0.05, l1 * 0.96, 0), 0.013, 0.003, 11), l1)], steel, true);
        put(bar, [eye(0, 0.0245, 0.0585, l2), eye(l2, 0.0265, 0.0485, l2), unit(new THREE.CylinderGeometry(0.0235, 0.0235, 0.017, 20).translate(0, l2 * 0.36, 0), l2)], dark, true);
        put(bar, [eye(0, 0.0165, 0.062, l2), eye(l2, 0.0175, 0.051, l2)], steel, true);
        for (const o of [up1, bar]) o.traverse((c) => { (c as THREE.Mesh).geometry.rotateY(roll); });
        brace('fold', up1, bar, p, q, l1, l2, V(-s * 0.8, 0.35, 0.6));
        const j = V(s * 0.93, 0.06, 1.95), k = on(-0.37, -0.06, 0.082), jl = 0.3, jr = 0.3;
        brace('jack', put(v.body, [lz([[0.001, -0.026], [0.022, -0.026], [0.022, 0.02], [0.03, 0.03], [0.03, jl - 0.04], [0.034, jl - 0.036], [0.034, jl], [0.001, jl]], jl)], grey), put(v.body, [lz([[0.001, -0.02], [0.02, -0.02], [0.02, 0.018], [0.015, 0.026], [0.015, jr], [0.001, jr]], jr)], chrome), j, k, jl, jr);
      }
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), W = seat[0], wy = W.y + H.y, wz = W.z + H.z;
      // the wheel's arm turns on a pin low ahead of the leg: on the ground the wheel trails far behind it, in the air the arm hangs down
      const pin = V(0, wy + ARM.up, wz - ARM.ahead), reach = Math.hypot(ARM.up, ARM.ahead), k = (pin.z + ARM.lead - H.z) / (pin.y - H.y), tilt = Math.atan(k), P = pin.clone().sub(H);
      const hang = Math.asin((ARM.up + ARM.drop) / reach), d0 = P.clone().add(V(0, -Math.sin(hang), Math.cos(hang)).multiplyScalar(reach)), d1 = V(0, NOSE.home[1] - H.y, NOSE.home[2] - H.z);
      leg.axis.set(-1, 0, 0);
      leg.retractDeg = d0.angleTo(d1) / D2R;
      r.dir.set(0, -1, -k).normalize();
      r.extend = ARM.drop;
      // (hanging down from the first moment it is seen: half risen, the wheel would brush the bay's roof)
      r.draw = ARM.drop;
      r.drawBy = 0.01;
      /** on the leg's line at height y, `x` beside and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(x, y, H.z + (y - H.y) * k + z), ring = (y0: number, y1: number, q: number, seg = 30) => rod(on(y0), on(y1), q, q, seg);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, e = 0.01) => strip(roundBox(w, h, l, Math.min(e, w * 0.3, h * 0.3, l * 0.3)).rotateX(-tilt).translate(p.x, p.y, p.z));
      // --- the frame: two broad cast sides from the trunnion's ends in to the cylinder, thick along their edges, with webs across to it
      const side = (y: number) => 0.178 - ((H.y - 0.01 - y) / 0.4) * 0.114, half = (y: number) => 0.052 + Math.max(0, (H.y - 0.25 - y) / 0.15) * 0.008;
      put(leg.pivot, [
        rod(on(H.y, -0.205), on(H.y, 0.205), 0.027, 0.027, 20),
        ...[-1, 1].flatMap((e) => {
          const at = (y: number, z: number) => on(y, e * side(y), z * half(y)), a = H.y - 0.012, b = -0.6, c = -0.82;
          return [rod(on(H.y, e * 0.15), on(H.y, e * 0.207), 0.042, 0.042, 24), gusset([at(a, -1), at(b, -1), at(c, -1), at(c, 1), at(b, 1), at(a, 1)], 0.01), ...[-1, 1].map((z) => limb([at(a, z), at(b, z), at(c, z)], [0.013, 0.0125, 0.013], 8)),
            ...[-0.545, -0.665].map((y) => gusset([on(y, e * 0.035, -0.034), on(y, e * side(y), -0.045), on(y, e * side(y), 0.045), on(y, e * 0.035, 0.034)], 0.012)), limb([at(-0.665, 0.6), on(-0.8, e * 0.045, 0.034)], [0.01, 0.01], 8)];
        }),
        limb([on(-0.47, -0.15), on(-0.476), on(-0.47, 0.15)], [0.017, 0.015, 0.017], 10),
        // the cylinder, wider toward the steering unit; the two rods' lugs for the plate ahead
        limb([on(-0.455), on(-0.7), on(-0.83), on(-0.985)], [0.044, 0.049, 0.057, 0.06], 28), ring(-0.6, -0.615, 0.054), ring(-0.855, -0.875, 0.066), ring(-0.985, -1.018, 0.071),
        ...[-1, 1].flatMap((e) => [limb([on(-0.71, e * side(-0.71)), on(-0.71, e * 0.094, 0.004)], [0.02, 0.014], 12), rod(on(-0.71, e * 0.082, 0.004), on(-0.71, e * 0.106, 0.004), 0.0125, 0.0125, 12)]),
        // the strut's lug ahead
        ...[-0.024, 0.024].map((e) => limb([on(-0.945, e, -0.04), on(-0.955, e, -0.1)], [0.03, 0.022], 12)), rod(on(-0.955, -0.04, -0.1), on(-0.955, 0.04, -0.1), 0.013, 0.013, 12),
        ...[-1, 1].map((e) => rod(on(-0.83, e * 0.05, 0.012), on(-0.83, e * 0.079, 0.012), 0.033, 0.031, 26)),
      ], grey);
      {
        // --- the steering unit: a rack in a long cylinder that lies across behind the leg, four tie rods along it, a lobed lid bolted on each end
        const y0 = -0.93, z0 = 0.088, c = (x: number, u = 0, w = 0) => on(y0 + u, x, z0 + w), lobes = (q: number) => Array.from({ length: 64 }, (_, i): P2 => { const a = (i / 64) * Math.PI * 2, m = q * (1 + 0.075 * Math.cos(a * 8)); return [Math.cos(a) * m, Math.sin(a) * m]; });
        const lid = (e: number, x: number, t: number, q: number) => { const p = c(e * x); return cut(lobes(q), -t / 2, t / 2, [], 0.0025).translate(p.x, p.y, p.z); };
        put(leg.pivot, [
          rod(c(-0.182), c(0.182), 0.044, 0.044, 30), block(c(0, 0.004, -0.045), 0.15, 0.108, 0.1, 0.016), ...[-1, 1].flatMap((e) => [rod(c(e * 0.09), c(e * 0.104), 0.052, 0.052, 30), rod(c(e * 0.16), c(e * 0.182), 0.0535, 0.0535, 30), lid(e, 0.188, 0.012, 0.0535)]),
          ...[45, 135, 225, 315].map((a) => rod(c(-0.16, Math.sin(a * D2R) * 0.049, Math.cos(a * D2R) * 0.049), c(0.16, Math.sin(a * D2R) * 0.049, Math.cos(a * D2R) * 0.049), 0.0072, 0.0072, 10)), ...[-0.045, 0.045].map((x) => rod(c(x - 0.012, 0.035, 0.035), c(x + 0.012, 0.035, 0.035), 0.012, 0.012, 6)),
          rod(c(-0.06, 0.055, -0.03), c(0.05, 0.055, -0.03), 0.017, 0.017, 14),
        ], grey);
        put(leg.pivot, [-1, 1].map((e) => lid(e, 0.2, 0.012, 0.051)), pale);
        put(leg.pivot, [-1, 1].flatMap((e) => Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2, u = Math.sin(a) * 0.0445, w = Math.cos(a) * 0.0445; return rod(c(e * 0.202, u, w), c(e * 0.2115, u, w), 0.0062, 0.0056, 8); })), dark, true);
        // (its two plugs on the left with their hoses, the bright pipe bent round to the lid)
        const plug = [[-0.835, -0.05], [-0.865, -0.03]] as const;
        put(leg.pivot, plug.flatMap(([y, z]) => [rod(on(y, -0.066, z + 0.1), on(y - 0.03, -0.112, z + 0.11), 0.0135, 0.0135, 12), rod(on(y - 0.03, -0.112, z + 0.11), on(y - 0.055, -0.13, z + 0.112), 0.0165, 0.0165, 6)]), dark, true);
        put(leg.pivot, [rod(on(-0.892, -0.13, 0.062), on(-0.892, -0.15, 0.064), 0.0125, 0.0125, 14)], pale, true);
        put(leg.pivot, [tube([on(-0.8, -0.072, -0.01), on(-0.9, -0.085, 0.0), on(-0.962, -0.105, 0.028), on(-0.985, -0.14, 0.06), on(-0.972, -0.167, 0.082)], 0.0042, 7, 30)], steel, true);
        for (const e of [0, 1]) banded([on(-0.43, -0.1 + e * 0.02, 0.05), on(-0.55, -0.085 + e * 0.018, 0.064), on(-0.7, -0.088 + e * 0.014, 0.07), on(plug[e][0], -0.066, plug[e][1] + 0.1)], 0.0066, [0.45, 0.955]);
        banded([on(-0.43, 0.1, 0.05), on(-0.58, 0.085, 0.062), on(-0.76, 0.07, 0.07), on(-0.88, 0.06, 0.05)], 0.0062, [0.3, 0.66]);
        // the data plates on the cylinder's back
        for (const [a, b] of [[-0.77, -0.715], [-0.66, -0.625]]) { const d = plate(on(a), on(b), 0.0525, 0.95, V(0, 0, 1), 4); put(leg.pivot, [d.sheet], dark, true); put(leg.pivot, [d.print], pale, true); }
        put(leg.pivot, [flange(on(-1.0175), on(-0.9), 0.069, 0.004, 12, 0.005).heads, ...[-1, 1].map((e) => rod(on(-0.83, e * 0.0785, 0.012), on(-0.83, e * 0.0815, 0.012), 0.0125, 0.0125, 14))], steel, true);
        put(leg.pivot, [-1, 1].map((e) => rod(on(-0.83, e * 0.0785, 0.012), on(-0.83, e * 0.0798, 0.012), 0.021, 0.021, 20)), dark, true);
      }
      // --- the bracket with the arm's pin: a pin in two eyes under the collar, two ribs that close in on the barrel below, a web between them
      const arm = new THREE.Group(), tip = new THREE.Group(), Q = (x: number, y: number, z: number) => V(x, y, z), at = (x: number, y: number, z: number) => P.clone().add(V(x, y, z)), eye = 0.133;
      arm.position.copy(P);
      tip.position.copy(W).sub(P);
      low.add(arm);
      arm.add(tip);
      const lean = (g: THREE.BufferGeometry, e: number) => { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + e * (0.037 + (Math.max(0, p.getY(i)) / eye) * 0.011)); return g.translate(P.x, P.y, P.z); };
      put(low, [
        ring(-1.018, -1.044, 0.054), ring(-1.044, -1.062, 0.065), ring(-1.062, -1.074, 0.057),
        // (two round bosses on the collar's front, the block between the eyes)
        ...[-1, 1].flatMap((e) => [limb([on(-1.032, e * 0.03, -0.03), on(-1.03, e * 0.066, -0.056)], [0.022, 0.02], 12), rod(on(-1.03, e * 0.05, -0.058), on(-1.03, e * 0.09, -0.058), 0.021, 0.021, 20)]),
        limb([on(-1.045, 0, -0.03), at(0, eye + 0.006, 0.03), at(0, eye, 0)], [0.036, 0.032, 0.028], 18), rod(at(-0.031, eye, 0), at(0.031, eye, 0), 0.029, 0.029, 26),
        ...[-1, 1].flatMap((e) => [lean(cut(hull([[0, eye, 0.031], [0, 0.0, 0.046]]), -0.0065, 0.0065), e), rod(at(e * 0.052, eye, 0), at(e * 0.068, eye, 0), 0.0205, 0.0205, 20)]),
        gusset([at(-0.05, eye - 0.03, -0.008), at(0.05, eye - 0.03, -0.008), at(0.038, 0.012, -0.012), at(-0.038, 0.012, -0.012)], 0.01), rod(at(-0.05, eye - 0.034, -0.02), at(0.05, eye - 0.034, -0.02), 0.0085, 0.0085, 10),
        ...[-1, 1].map((e) => limb([at(e * 0.043, eye - 0.036, -0.02), at(e * 0.01, 0.04, -0.028)], [0.0075, 0.0075], 8)), rod(at(-0.043, 0, 0), at(0.043, 0, 0), 0.047, 0.047, 32),
      ], grey);
      put(low, [...[-1, 1].map((e) => rod(at(e * 0.068, eye, 0), at(e * 0.076, eye, 0), 0.0125, 0.0125, 6)), ...[-1, 1].map((e) => rod(on(-1.03, e * 0.09, -0.058), on(-1.03, e * 0.098, -0.058), 0.012, 0.012, 6)), rod(at(0, eye, -0.0265), at(0, eye, -0.0296), 0.0085, 0.0085, 14)], dark, true);
      // --- the arm: a hollowed three-cornered cheek on the left, a deep cast girder down the wheel's right side to the axle, a shield round the front of the tyre between them
      const X = 0.094, [sy, sz] = SHOCK, ax = [tip.position.z, tip.position.y] as const, cheek = [[0, 0, 0.042], [sz, sy, 0.03], [0.072, -0.1, 0.019]];
      /** a point of the girder: `u` from the pin toward the axle, `v` above that line */
      const g = (u: number, v: number): P2 => { const [a, b] = [ax[0] / reach, ax[1] / reach]; return [u * a - v * b, u * b + v * a]; };
      const windows = ([[[0.053, -0.022], [0.099, -0.05], [0.112, 0.0], [0.088, 0.017], [0.056, 0.016]], [[0.117, -0.052], [0.201, -0.044], [0.138, 0.0]], [[0.158, 0.03], [0.165, 0.079], [0.25, 0.062], [0.213, -0.03]], [[0.227, -0.038], [0.302, -0.028], [0.263, 0.039]], [[0.277, 0.052], [0.337, 0.035], [0.313, -0.012]], [[0.322, -0.024], [0.361, -0.019], [0.346, 0.018]]] as P2[][]).map((w) => round(w.map(([u, v]) => g(u, v)), 0.012));
      const girder = [[0, 0, 0.04], [0.117, 0.0556, 0.044], [0.2, 0.05, 0.041], [0.125, -0.035, 0.03], [reach, 0, 0.038]].map(([u, v, q]) => [...g(u, v), q]);
      const front = bent([[-0.034, 0.018], [-0.056, -0.03], [-0.045, -0.085], [-0.004, -0.135], [0.066, -0.19]]), back = bent([[-0.02, 0.018], [-0.04, -0.029], [-0.031, -0.079], [0.008, -0.126], [0.077, -0.179]]);
      put(arm, [
        cut(hull(cheek), -0.074, -0.061), cut(hull(cheek), -0.081, -0.073, [round([[0.05, 0.006], [0.086, 0.0], [0.091, -0.05], [0.078, -0.09], [0.063, -0.095], [0.034, -0.042]], 0.018)], 0.002), rod(Q(-0.088, 0, 0), Q(-0.046, 0, 0), 0.041, 0.041, 30),
        cut(hull(girder, 28), X - 0.015, X + 0.015, [...windows, spot(sz, sy, 0.02, 18)]), rod(Q(0.046, 0, 0), Q(X + 0.021, 0, 0), 0.041, 0.041, 30), cut(spot(sz, sy, 0.031, 24), X - 0.019, X + 0.02, [spot(sz, sy, 0.02, 18)], 0.002),
        rod(Q(-0.064, sy, sz), Q(X + 0.004, sy, sz), 0.0185, 0.0185, 18),
        shield(front, back, -0.064, X - 0.012, 0.72, 0.6), cut([...front.slice(0, 12), [0.028, -0.122], [0.062, -0.112], [0.03, -0.03]], -0.0655, -0.0575),
        // the axle
        rod(Q(X + 0.018, 0, 0).add(tip.position), Q(-0.05, 0, 0).add(tip.position), 0.02, 0.02, 18), rod(Q(X - 0.018, 0, 0).add(tip.position), Q(X + 0.02, 0, 0).add(tip.position), 0.036, 0.036, 26),
        // the filling valve that sticks out to the left over the cheek
        limb([Q(-0.03, sy + 0.012, sz), Q(-0.045, sy + 0.05, sz - 0.004)], [0.016, 0.013], 12), rod(Q(-0.03, sy + 0.05, sz - 0.004), Q(-0.088, sy + 0.05, sz - 0.004), 0.0115, 0.0115, 14),
      ], grey);
      put(arm, [rod(Q(-0.088, 0, 0), Q(-0.0895, 0, 0), 0.029, 0.029, 26), rod(Q(X + 0.021, 0, 0), Q(X + 0.0225, 0, 0), 0.029, 0.029, 26), rod(Q(-0.081, sy, sz), Q(-0.088, sy, sz), 0.022, 0.0205, 18), rod(Q(X + 0.02, 0, 0).add(tip.position), Q(X + 0.0215, 0, 0).add(tip.position), 0.025, 0.025, 24)], dark, true);
      put(arm, [rod(Q(-0.0885, 0, 0), Q(-0.094, 0, 0), 0.02, 0.0185, 22), rod(Q(X + 0.0215, 0, 0), Q(X + 0.027, 0, 0), 0.02, 0.0185, 22), rod(Q(-0.0875, sy, sz), Q(-0.0935, sy, sz), 0.0125, 0.0125, 6), rod(Q(X + 0.021, 0, 0).add(tip.position), Q(X + 0.029, 0, 0).add(tip.position), 0.0175, 0.0175, 6), rod(Q(-0.088, sy + 0.05, sz - 0.004), Q(-0.108, sy + 0.05, sz - 0.004), 0.007, 0.007, 10)], steel, true);
      put(arm, [rod(Q(-0.094, 0, 0), Q(-0.0952, 0, 0), 0.0085, 0.0085, 12), rod(Q(X + 0.027, 0, 0), Q(X + 0.0282, 0, 0), 0.0085, 0.0085, 12)], dark, true);
      put(arm, [rod(Q(-0.108, sy + 0.05, sz - 0.004), Q(-0.122, sy + 0.05, sz - 0.004), 0.0082, 0.0082, 10)], yellow, true);
      {
        // the shock's bright rod, from the arm up into the cylinder
        const l1 = 0.1, l2 = 0.36, up = new THREE.Group(), ram = put(low, [lz([[0.001, -0.026], [0.024, -0.026], [0.032, -0.014], [0.034, 0.02], [0.034, l2], [0.001, l2]], l2), unit(new THREE.CylinderGeometry(0.03, 0.03, 0.084, 20).rotateZ(Math.PI / 2), l2)], chrome);
        low.add(up);
        r.arm = { o: arm, reach, rest: Math.asin(ARM.up / reach), drop: ARM.up, fold: 0, tip: { o: tip, axis: V(1, 0, 0), angle: 0 }, shock: { m1: up, m2: ram, a: on(-0.78), b: V(0, sy, sz), l1, l2 } };
      }
      const w = r.wheels[0];
      w.position.set(0, 0, 0);
      tip.add(w);
      wheel(w, WHEELS.nose.r, WHEELS.nose.w, -1, false);
      // --- the strut from the bay's front to the collar
      const l1 = 0.53, l2 = 0.48, q = 0.027;
      brace('jack',
        put(v.body, [lz([[0.001, -q], [q * 0.8, -q], [q * 0.8, 0.02], [q * 1.15, 0.03], [q * 1.15, 0.075], [q, 0.08], [q, l1 * 0.62], [q * 1.14, l1 * 0.63], [q * 1.14, l1 * 0.66], [q, l1 * 0.67], [q, l1 - 0.05], [q * 1.2, l1 - 0.045], [q * 1.2, l1], [0.001, l1]], l1)], grey),
        put(v.body, [lz([[0.001, -q * 0.8], [q * 0.8, -q * 0.8], [q * 0.8, 0.02], [q * 0.62, 0.03], [q * 0.62, l2], [0.001, l2]], l2)], chrome), V(0, -0.42, -3.45), on(-0.955, 0, -0.1), l1, l2);
    }
  }
  // with the doors shut nothing they carry may stand below the skin
  for (const { leg, hinge, skin } of hung) for (const c of leg.pivot.children) {
    const m = c as THREE.Mesh, p = m.geometry?.attributes.position, tone = m.geometry?.attributes.color;
    if (!p || m === skin || m.material === pm.lens || m.userData.rodAt || m.userData.mark) continue;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + hinge.x, z = p.getZ(i) + hinge.z, fore = z > 0 && z < 0.75;
      p.setY(i, Math.max(p.getY(i), belly(x, z) + (tone && tone.getX(i) < 0.3 ? (fore ? 0.003 : 0.0005) : fore ? 0.01 : 0.004) - hinge.y));
    }
  }
}

/** the outline pulled tight round some circles [z, y, radius] */
export function hull(c: readonly (readonly number[])[], n = 24): P2[] {
  const p = c.flatMap(([z, y, r]) => spot(z, y, r, n)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: P2[]): P2[] => {
    const o: P2[] = [];
    for (const k of q) {
      while (o.length > 1) { const [a, b] = [o[o.length - 2], o[o.length - 1]]; if ((b[0] - a[0]) * (k[1] - a[1]) - (b[1] - a[1]) * (k[0] - a[0]) > 1e-9) break; o.pop(); }
      o.push(k);
    }
    return o.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())];
}
/** a circle of n points */
const spot = (z: number, y: number, q: number, n = 14): P2[] => Array.from({ length: n }, (_, i): P2 => [z + Math.cos((i / n) * 2 * Math.PI) * q, y + Math.sin((i / n) * 2 * Math.PI) * q]);
/** a smooth line through the points */
const bent = (p: P2[], n = 16): P2[] => new THREE.CatmullRomCurve3(p.map(([z, y]) => V(z, y, 0)), false, 'centripetal').getPoints(n).map((q): P2 => [q.x, q.y]);
/** a plate cut from [behind, above] points, across the jet from x0 to x1 */
export function cut(pts: P2[], x0: number, x1: number, holes: P2[][] = [], e = 0.003): THREE.BufferGeometry {
  const c = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  for (const h of holes) c.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(z, y))));
  return creased(strip(new THREE.ExtrudeGeometry(c, { depth: x1 - x0 - 2 * e, bevelEnabled: true, bevelThickness: e, bevelSize: e, bevelSegments: 1 }).rotateY(-Math.PI / 2).translate(x1 - e, 0, 0)));
}
/** a curved shell across the jet from x0 to x1 between two lines of as many points; it ends at the share `a` of them on the left and `b` on the right, a little higher between */
function shield(outer: P2[], inner: P2[], x0: number, x1: number, a: number, b: number): THREE.BufferGeometry {
  const n = outer.length - 1, m = 10, pos: number[] = [], idx: number[] = [], ring = 2 * (n + 1), pt = (l: P2[], t: number): P2 => { const k = Math.min(n - 1, Math.floor(t * n)), u = t * n - k; return [l[k][0] + (l[k + 1][0] - l[k][0]) * u, l[k][1] + (l[k + 1][1] - l[k][1]) * u]; };
  for (let i = 0; i <= m; i++) {
    const k = i / m, end = a + (b - a) * k - 0.03 * Math.sin(k * Math.PI);
    for (const [l, back] of [[outer, false], [inner, true]] as const) for (let j = 0; j <= n; j++) { const [z, y] = pt(l, ((back ? n - j : j) / n) * end); pos.push(x0 + (x1 - x0) * k, y, z); }
  }
  for (let i = 0; i < m; i++) for (let j = 0; j < ring; j++) { const p = i * ring + j, q = i * ring + ((j + 1) % ring); idx.push(p, q, q + ring, p, q + ring, p + ring); }
  for (const [i, flip] of [[0, true], [m, false]] as const) for (let j = 0; j < n; j++) { const p = i * ring + j, q = i * ring + ring - 1 - j, t = [p, p + 1, q - 1, p, q - 1, q]; idx.push(...(flip ? t.reverse() : t)); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return creased(g, 45);
}
/** a plate `t` thick with its corners at the points (all of one plane, more or less), a round hole of radius `q` through its middle */
export function gusset(p: THREE.Vector3[], t: number, q = 0): THREE.BufferGeometry {
  const m = p.reduce((a, b) => a.add(b), V(0, 0, 0)).multiplyScalar(1 / p.length), n = V(0, 0, 0);
  p.forEach((a, i) => n.add(a.clone().sub(m).cross(p[(i + 1) % p.length].clone().sub(m))));
  n.normalize();
  const x = p[1].clone().sub(p[0]).normalize(), y = n.clone().cross(x), c = new THREE.Shape(p.map((a) => { const d = a.clone().sub(m); return new THREE.Vector2(d.dot(x), d.dot(y)); }));
  if (q) c.holes.push(new THREE.Path(spot(0, 0, q, 20).map(([a, b]) => new THREE.Vector2(a, b))));
  return creased(strip(new THREE.ExtrudeGeometry(c, { depth: t - 0.004, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 }).translate(0, 0, 0.002 - t / 2).applyMatrix4(new THREE.Matrix4().makeBasis(x, y, n).setPosition(m))));
}

/** a bay with a dark seal at its mouth: seen through the joints round the shut doors, its pale edge would shine */
function sealed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < belly(p.getX(i), p.getZ(i)) + 0.0135) c.setXYZ(i, c.getX(i) * 0.3, c.getY(i) * 0.3, c.getZ(i) * 0.3);
  return g;
}

/** A wheel (its axle along x, its face to the side `s`): the main one a plate with twelve holes round a bright cap, the nose wheel a deep pale dish round a tall hub. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, main: boolean): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (main ? 0.585 : 0.56);
  const mat = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), cast = mat(0xa3a49e, 0.5, 0.2), pale = mat(0xb4b5b0, 0.45, 0.2), pit = mat(0x0a0b0b, 0.9, 0), dark = mat(0x3a3d3e, 0.55, 0.4);
  const prof: P2[] = [[rim, -hw * 0.8], [rim + (r - rim) * 0.34, -hw * 0.98], [r - hw * 0.62, -hw * 0.99], [r - hw * 0.34, -hw * 0.9]];
  for (let k = 0; k <= 28; k++) {
    const x = -hw * 0.74 + (k / 28) * hw * 1.48;
    prof.push([r - ((main ? [-0.5, -0.17, 0.17, 0.5] : [-0.36, 0, 0.36]).some((g) => Math.abs(x / hw - g) < 0.034) ? 0.006 : 0) - hw * 0.2 * Math.abs(x / (hw * 0.74)) ** 2.6, x]);
  }
  prof.push([r - hw * 0.34, hw * 0.9], [r - hw * 0.62, hw * 0.99], [rim + (r - rim) * 0.34, hw * 0.98], [rim, hw * 0.8]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
  };
  const out = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2)), at = (q: number, t: number, z: number) => V(Math.cos(t) * q, Math.sin(t) * q, z);
  add([lathe(prof, 60).rotateY(Math.PI / 2)], pm.tire);
  if (main) {
    // the plate: twelve holes, straight across at their outer ends and round at their inner ones, behind a groove the stepped rim
    const R = rim, f = hw * 0.62, c = new THREE.Shape().absarc(0, 0, R * 0.81, 0, Math.PI * 2, false), u = hull([[-0.0125, 0.1265, 0.0085], [0.0125, 0.1265, 0.0085], [0, 0.0985, 0.0155]], 16);
    for (let k = 0; k < 12; k++) { const a = ((k + 0.5) / 12) * Math.PI * 2; c.holes.push(new THREE.Path(u.map(([x, y]) => new THREE.Vector2(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a))))); }
    add([out(creased(strip(new THREE.ExtrudeGeometry(c, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.0025, bevelSegments: 1, curveSegments: 60 }).translate(0, 0, f - 0.023)))), out(lathe([[R * 0.4, f - 0.001], [R * 0.37, f + 0.0075], [R * 0.285, f + 0.0115], [R * 0.268, f + 0.004], [R * 0.2, f + 0.004]], 40)),
      out(lathe(([[R * 0.752, f - 0.001], [R * 0.76, f + 0.0022], [R * 0.79, f + 0.0022], [R * 0.798, f - 0.001]] as P2[]).reverse(), 60))], cast);
    add([out(lathe(([[R * 0.835, f - 0.012], [R * 0.845, f + 0.004], [R * 0.885, f + 0.0055], [R * 0.9, hw * 0.72], [R * 0.935, hw * 0.78], [R * 0.95, hw * 0.93], [R * 0.985, hw * 0.985], [R * 1.012, hw * 0.94], [R * 1.012, hw * 0.7]] as P2[]).reverse(), 60)), out(lathe([[R * 0.86, -hw * 0.3], [R * 0.9, -hw * 0.8], [R * 1.0, -hw * 0.84], [R * 1.0, hw * 0.7]], 40))], pale);
    // (the dark behind the holes, the plate's back, seen past the brake from inboard, the groove round it)
    add([out(new THREE.CircleGeometry(R * 0.9, 36).translate(0, 0, f - 0.024)), out(lathe([[0.001, f - 0.03], [R * 0.995, f - 0.03], [R * 0.995, -hw * 0.8]], 40)), out(lathe([[R * 0.27, f + 0.0045], [R * 0.205, f + 0.0045]], 34))], pit);
    // the bright cap; the yellow valve in one of the holes between two red stripes
    add([out(lathe(([[R * 0.216, f + 0.003], [R * 0.216, f + 0.029], [R * 0.2, f + 0.0335], [0.001, f + 0.034]] as P2[]), 40))], mat(0xc9cccd, 0.3, 0.7));
    const a0 = Math.PI / 12 + Math.PI / 2;
    add([out(rod(at(R * 0.6, a0, f - 0.02), at(R * 0.6, a0, f + 0.006), 0.0068, 0.0055, 10))], mat(0xc0a02c, 0.55, 0.1), true);
    add([-1, 1].map((e) => out(new THREE.BoxGeometry(0.036, 0.0095, 0.001).translate(R * 0.585, 0, f + 0.0006).rotateZ(a0 + (e * Math.PI) / 12))), mat(0x9a2a22, 0.6, 0.05), true);
    add([0.7, 2.8, 4.9].map((a) => out(rod(at(R * 0.325, a, f + 0.006), at(R * 0.325, a, f + 0.0145), 0.004, 0.004, 6))), dark, true);
  } else {
    // a deep dish with a tall hub in a dark ring, five round holes in its floor, a small yellow valve
    const R = rim, floor = hw * 0.3, face = (m: number) => out(lathe(([[R * 1.03, hw * 0.78], [R * 1.02, hw * 0.93], [R * 0.985, hw * 0.97], [R * 0.93, hw * 0.93], [R * 0.9, hw * 0.8], [R * 0.86, hw * 0.74], [R * 0.79, hw * 0.44], [R * 0.72, floor], [R * 0.4, floor * 1.08], [R * 0.37, floor * 0.85], [R * 0.3, floor * 0.85]] as P2[]).map(([a, z]): P2 => [a, z * m]).sort((a, b) => (m < 0 ? a[0] - b[0] : 0)), 54));
    add([face(1), face(-1), out(lathe(([[R * 0.3, floor * 0.7], [R * 0.3, hw * 0.74], [R * 0.285, hw * 0.79], [R * 0.2, hw * 0.79], [R * 0.2, hw * 0.98], [R * 0.185, hw * 1.02], [0.001, hw * 1.02]] as P2[]), 36))], pale);
    add([out(rod(at(0, 0, -floor * 0.86), at(0, 0, floor * 0.6), R * 0.36, R * 0.36, 26)), out(lathe([[R * 0.38, floor * 0.88], [R * 0.29, floor * 0.88]], 32)), out(rod(at(0, 0, hw * 1.015), at(0, 0, hw * 1.03), R * 0.085, R * 0.085, 6)), ...Array.from({ length: 5 }, (_, k) => out(new THREE.CircleGeometry(R * 0.085, 18).translate(...at(R * 0.56, (k / 5) * Math.PI * 2 + 0.4, floor * 1.055 + 0.0008).toArray())))], pit);
    add(Array.from({ length: 5 }, (_, k) => out(new THREE.TorusGeometry(R * 0.092, 0.0016, 6, 20).translate(...at(R * 0.56, (k / 5) * Math.PI * 2 + 0.4, floor * 1.055).toArray()))), cast, true);
    add([out(lathe(([[R * 0.3, hw * 0.4], [R * 0.325, hw * 0.4], [R * 0.325, hw * 0.46], [R * 0.3, hw * 0.46]] as P2[]), 32))], mat(0x9aa03a, 0.6, 0.05), true);
    add([out(rod(at(R * 0.6, 1.05, floor), at(R * 0.62, 1.05, floor + 0.02), 0.005, 0.0045, 8))], mat(0xc0a02c, 0.55, 0.1), true);
  }
}
