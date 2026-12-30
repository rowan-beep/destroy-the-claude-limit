// The F-22A's landing gear: openings cut in the skin along the doors' outlines, the doors made of the very skin that was cut out (so
// they close flush), the bays behind them, two legs that lean out from the body's lower corners and fold up outward into its sides, and
// the nose leg with its wheel in a two-sided fork, which folds forward under the cockpit.
//
// Where the parts are was measured on "F-22A Raptor" by manilov.ap and on BorisBC's animated F-22 on Sketchfab (numbers only, no mesh of
// either is used), and set against photographs of the real jet from below, from ahead and from the side:
// - each main bay has a big door under the wing's root, bent like an S where the body's side runs into the wing, with teeth at its front;
//   it hangs down beside the wheel for as long as the leg is out. A smaller one turns down from the body's lower corner inside the leg.
// - the nose bay has two long doors, pointed at the front, that hang beside the leg; two round lights stand on the leg between them
// - the main wheels have eight long holes round a wide cap; the nose wheel has twelve small round ones
// GUESS: how far the shocks give and how far they are drawn in as the legs fold; how far the doors open (read off photographs by eye);
// the small parts' sizes; what is on the bays' walls.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, dense, join, strip, lathe, rod, tube, roundBox, modelDensity } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { edgeX, under, upY, wingAt } from './f22Shape';
import { creased } from './f16Shape';
import { press, Bay, trough, bulkhead, bare, type Door, type Face, type Tint } from './f16Gear';
import { limb, opening, mirrorPlan, slabZ } from './fa18Gear';
import { along, grow, inside, round } from './f35aGear';
import { bolts } from './typhoonGear';
import { cut, gusset, hull } from './gripenGear';
import { brake, castWheel, flange, hose as pipework, plate } from './gearDetails';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** the main leg (right side): its pin at the body's lower corner, its wheel's middle folded, how far the shock gives; the strut's line passes `top` along `down` */
const MAIN = { pin: [1.14, -0.93, 2.29], home: [1.41, -0.285, 2.235], stroke: 0.1, top: [1.32, -0.9], down: [0.12, -0.99277] } as const;
/** the nose leg: its pin, its wheel's middle folded */
const NOSE = { pin: [0, -0.79, -3.585], home: [0, -0.62, -4.53], stroke: 0.11 } as const;
/** the legs as gear.ts first builds them (their wheels are where the jet's weight puts them: `gear` in specs.ts) */
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
export const WHEELS = { main: { r: 0.42, w: 0.27 }, nose: { r: 0.28, w: 0.185 } } as const;

// The doors' outlines from below, [x, z], right side.
export const OUTER: P2[] = [[1.56, 1.95], [1.9, 1.58], [1.98, 1.65], [2.07, 1.57], [2.16, 1.65], [2.25, 1.57], [2.47, 1.77], [2.47, 2.46], [1.97, 2.87], [1.84, 2.76], [1.72, 2.87], [1.56, 2.77]];
export const INNER: P2[] = [[1.08, 1.82], [1.21, 1.71], [1.56, 1.95], [1.56, 2.77], [1.08, 2.46]];
export const NOSE_R: P2[] = [[0, -5.02], [0.25, -4.84], [0.235, -3.3], [0, -3.43]];

const caches = new Map<number, Map<number, number>[]>();
/** (the skin's rows are finer on the jet flown than on one far away) */
const heights = (): Map<number, number>[] => { const k = dense(1); let m = caches.get(k); if (!m) caches.set(k, (m = [])); return m; };
/** the underside's height at x, z: the keel's between the intakes, the body's, and beside it the wing's */
export function belly(x: number, z: number): number {
  // (rows of small numbers: asked millions of times, and one large number as the key was slow)
  const u = Math.abs(x), k = Math.round((z + 10) * 2000), cache = (heights()[Math.round(u * 2000)] ??= new Map());
  let y = cache.get(k);
  if (y === undefined) {
    y = under(u, z);
    if (!Number.isFinite(y)) y = z > -0.9 ? wingAt(Math.max(2.05, u), z)[0] : -0.2;
    cache.set(k, y);
  }
  return y;
}
/** the way in from the underside at x, z */
export const inward = (x: number, z: number, e = 0.012): THREE.Vector3 => V(-(belly(x + e, z) - belly(x - e, z)) / (2 * e), 1, -(belly(x, z + e) - belly(x, z - e)) / (2 * e)).normalize();
/** the same, a hair higher (the skin's flat pieces cut across the keel's tight curve: more of it there) */
export const eased = (x: number, z: number): number => belly(x, z) + (z < -3 ? 0.0042 : 0.0012);
export const ON = { belly: eased, inward };
/** an outline with points every `d` along it, so that what is drawn along it follows the skin's bends */
export const finer = (p: P2[], d = 0.03): P2[] => p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d)); return Array.from({ length: n }, (_, k): P2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); });
/** the plate round a bay's mouth behind the skin's edge, open inside `hole` */
export const lip = (plan: P2[], hole: P2[]): THREE.BufferGeometry => press((z, x) => ({ p: V(x, belly(x, z), z), n: inward(x, z) }), grow(plan, 0.03).map(([x, z]): P2 => [z, x]), [hole.map(([x, z]): P2 => [z, x])], 0.006, 0.002);
/** where a bay's wall stands on the plate round its mouth */
export const foot = (x: number, z: number, h = 0.006): P2 => { const n = inward(x, z); return [x + n.x * h, belly(x, z) + n.y * h]; };
/** the underside as the big door's lining follows it: its bends eased */
export const soft = (x: number, z: number): number => { let y = 0; for (let k = -3; k <= 3; k++) y += belly(x + k * 0.02, z) / 7; return Math.max(y, belly(x, z)) + 0.0012; };
export const softIn = (x: number, z: number, e = 0.03): THREE.Vector3 => V(-(soft(x + e, z) - soft(x - e, z)) / (2 * e), 1, 0).normalize();
export const SOFT = { belly: soft, inward: softIn };
/** steps across a bay's mouth, from its far edge back */
export const ACROSS = Array.from({ length: 47 }, (_, i) => 1 - (i + 1) / 48);

/** A piece of the outer skin: what else lay under the outline is thrown away. */
export function piece(v: AirframeVisual, paint: THREE.Material, plan: P2[], top: number): THREE.BufferGeometry {
  const g = opening(v, paint, plan, top), p = g.attributes.position, keep: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const x = Math.abs(p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    // (a cut along the edge of an earlier one leaves pieces without any area)
    const [ax, ay, az] = [1, 2].map((k) => [p.getX(i + k) - p.getX(i), p.getY(i + k) - p.getY(i), p.getZ(i + k) - p.getZ(i)]).reduce((a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
    if (y < belly(x, z) + 0.02 && ax * ax + ay * ay + az * az > 1e-16) keep.push(i, i + 1, i + 2);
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
export function buildGearF22(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy leaves out the gear, the bays and their doors: its belly stays whole)
  if (modelDensity() < 1) return;
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  // (legs, doors and bays are all white)
  const white = std(0xc6c8c5, 0.45, 0.1), rib = std(0xbfc1bd, 0.52, 0.06, { vertexColors: true });
  const bayMat = std(0xbcbeb9, 0.75, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xe4e7e9, 0.14, 0.95), steel = std(0x7c8182, 0.45, 0.5);
  const dark = std(0x26292b, 0.6, 0.3), rubber = std(0x141516, 0.7, 0.1), led = std(0xf1f4f5, 0.18, 0.5, { side: THREE.DoubleSide }), red = std(0xa5352a, 0.6, 0.05), pale = std(0xd4d5d1, 0.5, 0.05);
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
  const make = (plan: P2[], top: number, hinge: THREE.Vector3, axis: THREE.Vector3, open: number, panel: P2[], dishes: P2[][] = [], cells: P2 = [0.08, 0.05], on = ON): Hung => {
    const cutOut = piece(v, paint, plan, top), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, on.belly(x, z), z).sub(hinge), n: on.inward(x, z) });
    pivot.position.copy(hinge);
    pivot.name = 'gear-door';
    v.body.add(pivot);
    const edged = cutOut.clone(), en = edged.getAttribute('normal').clone(), ep = edged.getAttribute('position');
    edged.setAttribute('normal', en);
    for (let i = 0; i < en.count; i++) { const m = inward(ep.getX(i), ep.getZ(i)); en.setXYZ(i, Math.abs(ep.getX(i)) < 0.002 ? 0.08 * Math.sign(hinge.x) : -m.x, -m.y, -m.z); }
    put(pivot, inside(edged, plan, hinge, face, panel, dishes.map((d) => finer(d)), on, undefined, cells), rib).castShadow = false;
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
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), leg === undefined ? dark : white);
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
    put(d.leg.pivot, [...[-0.02, 0.02].map((k) => limb([f.p.clone().addScaledVector(f.n, 0.016).add(e(k)), p.clone().add(e(k))], [q * 1.25, q * 0.7], 10)), rod(p.clone().add(e(-0.032)), p.clone().add(e(0.032)), q * 0.46, q * 0.46, 10)], white);
    return p;
  };
  const legs = v.gear.filter((g) => g.rig), legOf = (s: number) => legs.find((g) => Math.sign(g.rig!.hinge.x) === s)!;
  const T = [0.0, 0.05, 0.1, 0.17, 0.25, 0.34, 0.43, 0.52, 0.6, 0.68, 0.76, 0.84, 0.92, 1];

  // ---------------------------------------------------------------------------
  // the main bays: in the body's sides, out under the wing's roots
  // ---------------------------------------------------------------------------
  /** the roof: a floor of the body's, then the upper skin */
  const roof = (x: number, z: number): number => Math.min(0.1, (x < edgeX(z) - 0.02 ? upY(x, z) : wingAt(x, z)[1]) - 0.022);
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], swap = (p: P2[]): P2[] => p.map(([x, z]): P2 => [z, X(x)]), Zax = V(0, 0, 1), row = (a: P2, b: P2, n: number): P2[] => Array.from({ length: n }, (_, i): P2 => [a[0] + ((b[0] - a[0]) * i) / (n - 1), X(a[1] + ((b[1] - a[1]) * i) / (n - 1))]);
    const Z0 = 1.545, Z1 = 2.895, A = 1.07, B = 2.482;

    // the big door: hung under the wing's root on two arms that bend with it
    const h1 = V(X(2.47), belly(2.47, 2.1) + 0.02, 2.115), one = make(mirrorPlan(s, OUTER), -0.075, h1, V(0, 0, s), 76, swap(grow(OUTER, -0.035)),
      [round([P(1.98, 1.63), P(1.72, 1.88), P(1.8, 1.99), P(1.8, 2.09), P(2.32, 2.09), P(2.32, 1.63)], 0.06), round([P(1.78, 2.17), P(1.84, 2.36), P(2.32, 2.4), P(2.32, 2.17)], 0.05), round([P(2.46, 1.63), P(2.46, 2.3), P(2.7, 2.02), P(2.7, 1.63)], 0.05)], [0.08, 0.03], SOFT);
    for (const z of [1.86, 2.39]) {
      const f = (x: number, up: number) => { const q = one.face(z, X(x)); return q.p.addScaledVector(q.n, up); }, o = V(0, 0, z - h1.z);
      put(one.leg.pivot, [limb([f(1.72, 0.02), f(1.86, 0.036), f(1.98, 0.042), f(2.1, 0.04), f(2.24, 0.032), f(2.36, 0.028), o], [0.01, 0.014, 0.016, 0.016, 0.015, 0.014, 0.012], 10), rod(o.clone().add(V(0, 0, -0.03)), o.clone().add(V(0, 0, 0.03)), 0.0135, 0.0135, 14), press(one.face, slabZ(z - 0.022, z + 0.022, Math.min(X(1.66), X(2.3)), Math.max(X(1.66), X(2.3))), [], 0.024, 0, [1.56, 2.2, 0.03])], white);
    }
    {
      const q = lug(one, 1.76, X(2.12), 0.04, Zax, 0.02);
      link(one, V(X(1.78), -0.02, 1.7), q.add(h1), 0.02);
      const l = lug(one, 2.62, X(1.72), 0.05, Zax, 0.018);
      put(one.leg.pivot, [rod(l.clone().add(V(0, 0, -0.03)), l.clone().add(V(0, 0, 0.03)), 0.012, 0.012, 12)], steel, true);
      put(one.leg.pivot, bolts(one.face, [...row([1.8, 2.44], [2.44, 2.44], 22), ...row([1.99, 1.585], [2.74, 1.585], 26), ...row([1.93, 1.62], [1.65, 1.88], 14)], 0.0036), steel, true);
    }

    // the small door inside the leg: hung at the body's lower corner, drawn along by the leg
    const h2 = V(X(1.088), (belly(1.085, 1.83) + belly(1.085, 2.45)) / 2 + 0.016, 2.14), dip = (belly(1.085, 2.45) - belly(1.085, 1.83)) / 0.62, two = make(mirrorPlan(s, INNER), -0.35, h2, V(0, -s * dip, -s), 110, swap(grow(INNER, -0.028).map(([x, z]): P2 => [Math.max(x, 1.2), z])),
      [[1.83, 2.06], [2.1, 2.3], [2.34, 2.5]].flatMap(([a, b], i) => [[1.225, 1.345], [1.38, 1.51]].map(([c, d], k) => round([P(a + (k ? 0.1 : i ? 0 : -0.02), c), P(b + (i === 2 && !k ? -0.05 : i === 2 ? 0.08 : 0), c), P(b + (i === 2 ? (k ? 0.13 : 0.08) : 0), d), P(a + (i ? 0 : k ? 0.15 : 0.05), d)], 0.03))), [0.08, 0.03]);
    two.leg.follow = legOf(s);
    for (const z of [1.9, 2.36]) {
      const f = (x: number, up: number) => { const q = two.face(z, X(x)); return q.p.addScaledVector(q.n, up); }, o = V(0, (z - h2.z) * dip, z - h2.z);
      put(two.leg.pivot, [limb([f(1.25, 0.018), f(1.17, 0.022), f(1.12, 0.022), o], [0.009, 0.013, 0.012, 0.0095], 10), rod(o.clone().add(V(0, 0, -0.034)), o.clone().add(V(0, 0, 0.034)), 0.0115, 0.0115, 14)], white);
    }

    // the bay itself
    const bay = new Bay(), mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const right = (z: number): P2[] => [foot(A, z), [A - 0.012, belly(A, z) + 0.04], [0.965, -0.87], [0.955, -0.3], [0.985, -0.06], ...T.map((t): P2 => { const x = 1.06 + (B - 1.06) * t; return [x, roof(x, z)]; }), [B + 0.012, roof(B, z) - 0.012], foot(B, z)];
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(2, -1));
    bay.add(trough(sec, [Z0, 1.6, 1.7, 1.8, 1.95, 2.1, 2.25, 2.4, 2.55, 2.7, 2.8, Z1]), 0.86);
    for (const z of [Z0, Z1]) bay.add(bulkhead(sec(z), mir(ACROSS.map((t): P2 => foot(A + (B - A) * t, z, 0.002))), z), z < 2 ? 0.9 : 0.8);
    const all: P2[] = [[1.08, 1.82], [1.21, 1.71], ...OUTER.slice(0, 11), [1.56, 2.77], [1.08, 2.46]], X2 = (p: P2[]): P2[] => p.map(([x, z]): P2 => [X(x), z]);
    bay.add(strip(lip(X2([[A - 0.01, Z0 - 0.01], [B + 0.01, Z0 - 0.01], [B + 0.01, Z1 + 0.01], [A - 0.01, Z1 + 0.01]]), X2(grow(all, -0.004)))), 1.1);
    for (const [z, w, dp, t] of [[1.66, 0.016, 0.03, 0.95], [1.84, 0.02, 0.045, 1.05], [2.1, 0.012, 0.018, 0.85], [2.46, 0.012, 0.018, 0.85], [2.72, 0.02, 0.045, 1.05]] as const) bay.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 26), t);
    const BLUE: Tint = [0.16, 0.34, 0.72], GOLD: Tint = [0.6, 0.46, 0.16];
    // the inner wall's uprights and rails, the front and rear walls' stiffeners
    for (let z = 1.6; z < 2.86; z += 0.13) box(0.963, -0.56, z, 0.014, 0.56, 0.02, 1.0, 0.003);
    for (const y of [-0.74, -0.44]) box(0.966, y, 2.22, 0.012, 0.014, 1.3, 0.95, 0.003);
    for (const z of [Z0 + 0.012, Z1 - 0.012]) for (const x of [1.12, 1.28, 1.44, 1.6, 1.76]) { const y0 = belly(x, z) + 0.03, y1 = roof(x, z) - 0.01; box(x, (y0 + y1) / 2, z, 0.014, y1 - y0, 0.022, 1.0, 0.003); }
    // hydraulic lines, black bundles with gold clips, a pale return line
    for (let k = 0; k < 2; k++) pipe(0.0075, BLUE, [0.985, -0.5 - k * 0.028, 1.57], [0.988, -0.5 - k * 0.028, 1.9], [0.985, -0.54 - k * 0.028, 2.2], [1.0, -0.7 - k * 0.02, 2.5], [1.05, -0.82 - k * 0.02, 2.62]);
    for (let k = 0; k < 3; k++) {
      pipe(0.0085, 0.12, [0.985, -0.2 + k * 0.024, 1.57], [0.99, -0.18 + k * 0.024, 1.95], [0.985, -0.2 + k * 0.024, 2.4], [0.99, -0.17 + k * 0.024, 2.87]);
      pipe(0.0085, 0.12, [1.2 + k * 0.022, 0.075, 1.57], [1.24 + k * 0.022, 0.08, 1.72], [1.22 + k * 0.022, 0.08, 2.5], [1.26 + k * 0.022, 0.08, 2.86]);
    }
    for (const z of [1.75, 2.2, 2.65]) { box(0.988, -0.175, z, 0.03, 0.085, 0.016, GOLD, 0.003); box(1.245, 0.078, z, 0.085, 0.03, 0.016, GOLD, 0.003); }
    pipe(0.0095, 1.1, [1.12, 0.07, 1.57], [1.13, 0.07, 2.1], [1.12, 0.07, 2.87]);
    // boxes and a bottle on the inner wall, the leg's two bearings, the brace's and the jack's brackets
    for (const [x, y, z, w, h, l, t] of [[1.0, -0.36, 1.72, 0.07, 0.13, 0.18, 1.08], [1.0, -0.62, 1.68, 0.07, 0.12, 0.13, 0.42], [1.0, -0.34, 2.62, 0.07, 0.16, 0.22, 1.08], [1.01, -0.6, 2.72, 0.09, 0.14, 0.14, 1], [1.08, 0.04, 2.0, 0.14, 0.06, 0.2, 1]] as const) box(x, y, z, w, h, l, t);
    bay.add(rod(V(X(1.0), -0.36, 1.92), V(X(1.0), -0.36, 2.2), 0.036, 0.036, 18), [0.75, 0.2, 0.15]);
    for (const [z, l] of [[1.84, 0.05], [2.43, 0.05]]) { box(1.09, -0.9, z, 0.11, 0.11, l, 1.05, 0.012); }
    box(1.3, 0.02, 2.44, 0.1, 0.16, 0.1);
    for (const e of [-0.03, 0.03]) box(1.3 + e, -0.28, 2.44, 0.016, 0.5, 0.09);
    box(1.64, -0.02, 2.0, 0.1, 0.1, 0.12);
    for (const e of [-0.032, 0.032]) box(1.64, -0.2, 2.0 + e, 0.09, 0.4, 0.014);
    two.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.8, 0.1)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bay
  // ---------------------------------------------------------------------------
  {
    let first: Hung | null = null;
    for (const s of [-1, 1]) {
      const X = (x: number) => s * x, side = along([[-4.84, 0.25], [-3.3, 0.235]]), ya = belly(0.247, -4.78), yb = belly(0.236, -3.36), rise = (yb - ya) / 1.42, zm = -4.07, h = V(X(0.241), (ya + yb) / 2 + 0.02, zm);
      const e = make(mirrorPlan(s, NOSE_R), -0.55, h, V(-0.0092, s * rise, s).normalize(), 48, [[-4.94, X(0.022)], [-4.79, X(0.222)], [-3.355, X(0.208)], [-3.475, X(0.022)]],
        [[-4.72, -4.42], [-4.34, -4.0], [-3.92, -3.52]].map(([a, b], i) => round([[a - (i ? 0 : 0.03), X(0.05)], [a, X(0.19)], [b, X(0.185)], [b, X(0.05)]], 0.035)), [0.08, 0.02]);
      first ??= e;
      for (const z of [-4.62, -3.52]) {
        const f = (x: number, up: number) => { const q = e.face(z, X(x)); return q.p.addScaledVector(q.n, up); }, o = V(X(side(z) - 0.241 + 0.002), (z - zm) * rise, z - zm);
        put(e.leg.pivot, [limb([f(0.1, 0.018), f(0.15, 0.03), f(0.2, 0.03), o], [0.01, 0.0135, 0.0125, 0.009], 10), rod(o.clone().add(V(0, 0, -0.03)), o.clone().add(V(0, 0, 0.03)), 0.011, 0.011, 12)], white);
      }
      const q = lug(e, -4.04, X(0.15), 0.04, V(0, 0, 1), 0.017);
      link(e, V(X(0.215), -0.5, -4.04), q.add(h), 0.012);
      put(e.leg.pivot, bolts(e.face, Array.from({ length: 32 }, (_, i): P2 => [-4.85 + i * 0.044, X(0.034)]), 0.0032), steel, true);
      // a placard inside each door
      put(e.leg.pivot, [strip(press(e.face, slabZ(-4.24, -4.13, Math.min(X(0.09), X(0.16)), Math.max(X(0.09), X(0.16))), [], 0.0014, 0.0085))], s > 0 ? red : dark, true);
    }

    const bay = new Bay(), Za = -5.03, Zb = -3.29, edge = along([[Za, 0.252], [-4.84, 0.252], [Zb, 0.237]]);
    // (its roof is the cockpit's floor where the wheel lies)
    const roofY = along([[Za, -0.32], [-4.2, -0.3], [-3.95, -0.36], [Zb, -0.42]]);
    const sec = (z: number): P2[] => { const a = edge(z), w = a + 0.012, y = belly(a, z), r = roofY(z), f = foot(a, z); return [[-f[0], f[1]], [-w, y + 0.03], [-w, r - 0.03], [-w + 0.03, r], [0, r], [w - 0.03, r], [w, r - 0.03], [w, y + 0.03], f]; };
    bay.add(trough(sec, [Za, -4.95, -4.84, -4.6, -4.4, -4.2, -4.05, -3.95, -3.8, -3.6, -3.45, Zb]), 0.86);
    for (const z of [Za, Zb]) bay.add(bulkhead(sec(z), ACROSS.map((t) => t * 2 - 1).map((t): P2 => foot(edge(z) * t, z, 0.002)), z), 0.9);
    const mouth: P2[] = [[0, -5.02], [0.25, -4.84], [0.235, -3.3], [0, -3.43], [-0.235, -3.3], [-0.25, -4.84]];
    bay.add(strip(lip([[-0.262, Za - 0.01], [0.262, Za - 0.01], [0.248, Zb + 0.01], [-0.248, Zb + 0.01]], grow(mouth, -0.003))), 1.1);
    const box = (x: number, y: number, z: number, a: number, q: number, l: number, t: Tint | number = 1.05) => bay.add(roundBox(a, q, l, Math.min(0.008, a * 0.3, q * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 6, 26), t);
    for (let z = -4.9; z < -3.35; z += 0.15) for (const x of [-1, 1]) { const w = edge(z), r = roofY(z), y = belly(w, z) + 0.05; box(x * (w + 0.005), (r + y) / 2, z, 0.014, r - y, 0.02, 1.02); }
    for (const x of [-1, 1]) box(x * 0.25, -0.56, -4.15, 0.012, 0.014, 1.6, 0.95);
    for (const z of [-4.85, -4.55, -4.25, -3.75, -3.45]) box(0, roofY(z) - 0.012, z, 0.46, 0.024, 0.02, 0.92);
    for (const x of [-1, 1]) for (let k = 0; k < 2; k++) pipe(0.0075, k ? [0.16, 0.34, 0.72] : 0.12, [x * 0.236, -0.44 - k * 0.026, -4.98], [x * 0.234, -0.43 - k * 0.026, -4.5], [x * 0.234, -0.46 - k * 0.026, -3.9], [x * 0.228, -0.47 - k * 0.026, -3.32]);
    for (const [x, y, z, a, q, l, t] of [[0.225, -0.62, -4.35, 0.045, 0.08, 0.16, 1.05], [-0.225, -0.62, -4.2, 0.045, 0.08, 0.13, 0.4], [0.21, -0.36, -4.05, 0.07, 0.08, 0.16, 1.02], [-0.21, -0.36, -3.9, 0.07, 0.08, 0.2, 0.95], [-0.12, -0.36, -4.94, 0.12, 0.08, 0.1, 1], [0.12, -0.38, -4.96, 0.1, 0.12, 0.08, 0.4]] as const) box(x, y, z, a, q, l, t);
    // the leg's trunnion blocks, the forks of its two struts
    for (const s of [-1, 1]) box(s * 0.206, -0.765, -3.585, 0.066, 0.1, 0.15);
    for (const e of [-0.036, 0.036]) { box(e, -0.5, -3.27 - 0.03, 0.012, 0.16, 0.06); box(e, -0.45, -3.78, 0.012, 0.17, 0.08); }
    first!.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.7, -0.1)), bayMat, v.body, false));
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
    /** how far the shock is drawn in or out for the wheel to come home: from `d0` (pin to wheel) along `u` to the length of `d1` */
    const fit = (d0: THREE.Vector3, u: THREE.Vector3, l: number): number => { const b = d0.dot(u), c = d0.lengthSq() - l * l; return -b + Math.sqrt(b * b - c); };
    if (s) {
      /** a point of the jet's right side, in the leg's frame */
      const L = (x: number, y: number, z: number) => V(s * x, y, z).sub(H), [px, py, pz] = MAIN.pin, W = seat[0], wx = Math.abs(W.x + H.x), wy = W.y + H.y, wz = W.z + H.z;
      const u = V(MAIN.down[0], MAIN.down[1], 0).normalize(), d0 = V(wx - px, wy - py, wz - pz), d1 = V(MAIN.home[0] - px, MAIN.home[1] - py, MAIN.home[2] - pz), draw = fit(d0, u, d1.length()), a0 = d0.clone().addScaledVector(u, draw);
      // the pin's line, as near straight along the jet as the two places of the wheel allow, and how far the leg swings about it
      const e = d1.clone().sub(a0).normalize(), ax = V(0, 0, 1).addScaledVector(e, -e.z).normalize(), flat = (a: THREE.Vector3) => a.clone().addScaledVector(ax, -a.dot(ax)).normalize(), f0 = flat(a0), f1 = flat(d1);
      leg.axis.set(ax.x, s * ax.y, s * ax.z);
      leg.retractDeg = Math.atan2(f0.clone().cross(f1).dot(ax), f0.dot(f1)) / D2R;
      r.dir.set(s * u.x, u.y, u.z);
      r.extend = MAIN.stroke;
      r.draw = draw;
      r.drawBy = 0.6;

      const [tx, ty] = MAIN.top, k = u.x / u.y;
      /** on the strut's line at height y, `x` outboard and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(tx + (y - ty) * k + x, y, pz + z), ring = (y0: number, y1: number, q: number, seg = 30) => rod(on(y0), on(y1), q, q, seg);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, q = 0.01) => strip(roundBox(w, h, l, Math.min(q, w * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z)), pin = (z: number) => L(px, py, z);
      // --- the head: a beam along the jet in two bearings, a cast yoke from it out to the cylinder, an arm forward to the cylinder's foot
      put(leg.pivot, [
        rod(pin(1.8), pin(2.45), 0.034, 0.034, 22), ...[[1.795, 1.835], [2.405, 2.455]].map(([a, b]) => rod(pin(a), pin(b), 0.042, 0.042, 26)), rod(pin(2.2), pin(2.32), 0.048, 0.048, 28),
        limb([pin(pz), L(1.22, -0.922, pz), L(tx, -0.905, pz), L(1.43, -0.915, pz)], [0.05, 0.056, 0.066, 0.03], 24),
        gusset([L(1.15, -0.925, 1.92), L(1.15, -0.925, 2.24), L(1.31, -0.93, 2.26), L(1.33, -1.0, 2.23)], 0.018, 0.045), limb([pin(1.9), L(1.22, -0.95, 2.06), L(1.32, -0.985, 2.225)], [0.026, 0.021, 0.026], 12),
        // the arm: from the beam's front end down to the cylinder's lower collar
        limb([pin(1.9), L(1.17, -1.0, 1.915), L(1.36, -1.285, 2.17), L(1.378, -1.318, 2.225)], [0.032, 0.027, 0.024, 0.027], 16),
        // the cylinder: a tapered casting between flanges
        limb([on(-0.862), on(-0.905), on(-1.12), on(-1.34)], [0.052, 0.068, 0.0685, 0.0675], 34), ring(-0.985, -0.999, 0.0735), ring(-1.225, -1.243, 0.0735), ring(-1.325, -1.36, 0.073),
        ...[30, 90, 150, 210, 270, 330].map((a) => { const c = Math.cos(a * D2R), w = Math.sin(a * D2R); return limb([on(-1.243, c * 0.0685, w * 0.0685), on(-1.325, c * 0.068, w * 0.068)], [0.007, 0.007], 6); }),
        // the lugs: outboard for the brace, ahead of the yoke for the jack
        ...[-0.026, 0.026].map((q) => limb([L(1.4, -0.915, pz + 0.1 + q), L(1.42, -0.9, pz + 0.15 + q)], [0.034, 0.028], 14)), limb([L(1.37, -0.908, pz), L(1.41, -0.905, pz + 0.12)], [0.045, 0.03], 14), rod(L(1.42, -0.9, pz + 0.105), L(1.42, -0.9, pz + 0.195), 0.0135, 0.0135, 14),
        ...[-0.024, 0.024].map((q) => limb([L(1.2, -0.92, 2.06 + q), L(1.225, -0.84, 2.0 + q)], [0.034, 0.024], 14)), rod(L(1.225, -0.84, 1.958), L(1.225, -0.84, 2.042), 0.0125, 0.0125, 14),
        // the ring to tie it down by, a valve block behind
        strip(new THREE.TorusGeometry(0.03, 0.0085, 8, 26).rotateY(Math.PI / 2 - 0.5 * s).translate(...L(1.475, -0.945, pz - 0.01).toArray())), limb([L(1.42, -0.918, pz), L(1.458, -0.925, pz - 0.004)], [0.02, 0.014], 10), block(on(-1.05, 0.0, 0.082), 0.05, 0.07, 0.034),
      ], white);
      put(leg.pivot, [flange(on(-1.3605), on(-1.2), 0.071, 0.005, 14, 0.0045).heads, flange(on(-0.9845), on(-1.2), 0.0725, 0.004, 12, 0.0045).heads, rod(pin(2.455), pin(2.463), 0.03, 0.03, 6), rod(pin(1.795), pin(1.787), 0.03, 0.03, 6), rod(L(1.42, -0.9, pz + 0.195), L(1.42, -0.9, pz + 0.203), 0.019, 0.019, 6), rod(L(1.42, -0.9, pz + 0.105), L(1.42, -0.9, pz + 0.097), 0.019, 0.019, 6),
        tube([on(-1.05, 0.01, 0.1), on(-1.12, 0.03, 0.095), on(-1.2, 0.02, 0.085), on(-1.3, 0.0, 0.082)], 0.0045, 7, 26)], steel, true);
      // (two black placards down its front with a red line between them)
      for (const [a, b] of [[-1.115, -1.012], [-1.215, -1.135]]) { const d = plate(on(a), on(b), 0.0695, 1.5, V(s * 0.2, 0, -1), a < -1.12 ? 4 : 6); put(leg.pivot, [d.sheet], dark, true); put(leg.pivot, [d.print], pale, true); }
      { const d = plate(on(-1.131), on(-1.119), 0.0695, 1.5, V(s * 0.2, 0, -1), 1); put(leg.pivot, [d.sheet], red, true); }
      for (const q of [0, 1, 2]) banded([L(1.2, -0.86, 2.36 + q * 0.02), L(1.29, -0.84, 2.38 + q * 0.018), on(-0.96, -0.02 + q * 0.02, 0.09), on(-1.12, -0.05 + q * 0.018, 0.084), on(-1.27, -0.045 + q * 0.018, 0.084)], 0.0075, [0.3 + q * 0.07, 0.66 - q * 0.04, 0.9]);
      // --- the piston, the foot with its stub to the axle, the brake
      const F = wy + 0.085, A = (x: number) => L(x, wy, wz), xs = tx + (wy - ty) * k;
      put(low, [rod(on(-1.2), on(F), 0.05, 0.05, 34)], chrome);
      put(low, [
        limb([on(F + 0.006), on(F), on(wy + 0.03), on(wy - 0.035), on(wy - 0.062)], [0.054, 0.0605, 0.061, 0.055, 0.042], 32), rod(A(xs - 0.075), A(xs + 0.1), 0.044, 0.044, 30), rod(A(xs), A(wx + 0.05), 0.031, 0.029, 20), rod(A(xs - 0.075), A(xs - 0.084), 0.033, 0.033, 24),
        // (the lugs of the torque links ahead, the jacking point under it, the brakes' union behind)
        ...[-0.036, 0.036].map((q) => limb([on(wy + 0.045, q * 0.9, -0.04), on(wy + 0.05, q, -0.085)], [0.024, 0.0185], 12)), rod(on(wy + 0.05, -0.052, -0.085), on(wy + 0.05, 0.052, -0.085), 0.0115, 0.0115, 12), rod(on(wy - 0.06), on(wy - 0.082), 0.02, 0.014, 14), block(on(wy + 0.03, -0.02, 0.066), 0.05, 0.045, 0.034, 0.006),
      ], white);
      put(leg.pivot, [...[-0.036, 0.036].map((q) => limb([on(-1.342, q * 0.9, -0.055), on(-1.338, q, -0.093)], [0.024, 0.0185], 12)), rod(on(-1.338, -0.052, -0.093), on(-1.338, 0.052, -0.093), 0.0115, 0.0115, 12)], white);
      put(low, [rod(A(xs - 0.084), A(xs - 0.092), 0.018, 0.018, 6), rod(on(wy + 0.03, -0.034, 0.083), on(wy + 0.03, -0.034, 0.1), 0.0085, 0.0085, 6)], steel, true);
      {
        const b = brake({ c: A(wx), to: V(-s, 0, 0), x: 0.082, reach: 0.032, pistons: [20, 70, 120, 200, 250, 300, 340], r: 0.128, q: 0.0245, disc: 0.178 });
        put(low, [b.cast, b.discs], std(0x54585a, 0.55, 0.25));
        put(low, [b.caps, b.pipe], steel, true);
        banded([on(wy + 0.03, -0.034, 0.1), L(xs + 0.02, wy + 0.09, wz + 0.12), L(wx - 0.115, wy + 0.13, wz + 0.05)], 0.007, [0.5], low);
      }
      const w = r.wheels[0];
      w.position.copy(W);
      low.add(w);
      wheel(w, WHEELS.main.r, WHEELS.main.w, s, true);
      {
        const l = 0.168, pair = () => { const o = put(r.lower.parent!, link2(l, 0.03, 0.013, 0.021), white); put(o, [unit(new THREE.CylinderGeometry(0.0115, 0.0115, 0.05, 12).rotateZ(Math.PI / 2).translate(0, l, 0), l)], steel, true); return o; };
        r.links = { upper: pair(), lower: pair(), a: on(-1.338, 0, -0.093), b: on(wy + 0.05, 0, -0.085), l1: l, l2: l, pole: V(0, 0, -1), across: V(1, 0, 0) };
        // the brakes' hose, from the cylinder's back in a loop to the union on the foot
        const a = on(-1.3, -0.02, 0.09), b = on(wy + 0.045, -0.02, 0.09), h = a.distanceTo(b), loop = new THREE.Group(), path = [V(0, 0, 0), V(0, h * 0.08, 0.03), V(0, h * 0.4, 0.058), V(0, h * 0.8, 0.03), V(0, h, 0)];
        r.lower.parent!.add(loop);
        put(loop, [unit(tube(path, 0.0075, 8, 34), h)], rubber);
        r.loops = [{ o: loop, a, b }];
        put(leg.pivot, [rod(on(-1.28, -0.02, 0.075), a, 0.0115, 0.0105, 8)], steel, true);
      }
      // --- the brace that locks it, folding in the middle, up to the bay's roof; the jack that pulls it up
      {
        const p = V(s * 1.3, -0.5, pz + 0.15), q = L(1.42, -0.9, pz + 0.15), d = p.distanceTo(q.clone().add(H)), l1 = d * 0.54, l2 = d * 0.5, eye = (y: number, q0: number, w0: number, l: number) => unit(new THREE.CylinderGeometry(q0, q0, w0, 26).rotateX(Math.PI / 2).translate(0, y, 0), l);
        const bar = (l: number, a: number, b: number, w0: number) => [...[-1, 1].map((e) => unit(gusset([V(-a, 0, e * w0), V(a, 0, e * w0), V(b, l, e * w0), V(-b, l, e * w0)], 0.011, 0), l)), unit(strip(new THREE.BoxGeometry(a * 1.3, l * 0.62, 0.012).translate(0, l * 0.5, 0)), l)];
        const m1 = put(v.body, [...bar(l1, 0.03, 0.024, 0.024), eye(0, 0.033, 0.062, l1), eye(l1, 0.027, 0.06, l1)], white), m2 = put(v.body, [...bar(l2, 0.022, 0.024, 0.014), eye(0, 0.025, 0.04, l2), eye(l2, 0.029, 0.04, l2)], white);
        put(m1, [eye(0, 0.013, 0.07, l1), eye(l1, 0.012, 0.068, l1)], steel, true);
        brace('fold', m1, m2, p, q, l1, l2, V(s, 0.25, 0));
        const j = V(s * 1.64, -0.36, 2.0), g = L(1.225, -0.84, 2.0), jl = 0.5, jr = 0.42;
        brace('jack', put(v.body, [lz([[0.001, -0.026], [0.024, -0.026], [0.024, 0.02], [0.033, 0.03], [0.033, jl - 0.05], [0.038, jl - 0.045], [0.038, jl], [0.001, jl]], jl)], white), put(v.body, [lz([[0.001, -0.02], [0.022, -0.02], [0.022, 0.018], [0.0165, 0.026], [0.0165, jr], [0.001, jr]], jr)], chrome), j, g, jl, jr);
      }
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), W = seat[0], wy = W.y + H.y;
      const d0 = W.clone(), d1 = V(0, NOSE.home[1] - H.y, NOSE.home[2] - H.z), u = d0.clone().normalize(), k = u.z / u.y, tilt = Math.atan(k);
      leg.axis.set(1, 0, 0);
      leg.retractDeg = d0.angleTo(d1) / D2R;
      r.dir.copy(u);
      r.extend = NOSE.stroke;
      r.draw = d1.length() - d0.length();
      r.drawBy = 0.6;
      /** on the leg's line at height y, `x` beside and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(x, y, H.z + (y - H.y) * k + z), ring = (y0: number, y1: number, q: number, seg = 32) => rod(on(y0), on(y1), q, q, seg);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, q = 0.01) => strip(roundBox(w, h, l, Math.min(q, w * 0.3, h * 0.3, l * 0.3)).rotateX(tilt).translate(p.x, p.y, p.z));
      // --- the head: a stout trunnion across the bay, the cylinder, a lug behind it for the strut and one above for the jack
      put(leg.pivot, [
        limb([on(H.y, -0.168), on(H.y, -0.11), on(H.y), on(H.y, 0.11), on(H.y, 0.168)], [0.034, 0.04, 0.062, 0.04, 0.034], 26), limb([on(-0.765), on(-0.8), on(-0.95), on(-1.19)], [0.05, 0.063, 0.0645, 0.063], 34), ring(-0.9, -0.914, 0.069), ring(-1.04, -1.054, 0.069), ring(-1.165, -1.215, 0.077), ring(-1.215, -1.235, 0.068),
        ...[-1, 1].map((e) => gusset([on(H.y - 0.02, e * 0.045), on(H.y - 0.02, e * 0.14), on(-1.0, e * 0.058)], 0.016, 0.018)),
        ...[-0.022, 0.022].map((e) => limb([on(-0.8, e, 0.04), L(e, -0.772, -3.472)], [0.036, 0.024], 14)), rod(L(-0.04, -0.77, -3.47), L(0.04, -0.77, -3.47), 0.0125, 0.0125, 14),
        ...[-0.022, 0.022].map((e) => limb([on(-0.8, e, 0.01), L(e, -0.752, -3.56)], [0.036, 0.024], 14)), rod(L(-0.04, -0.75, -3.56), L(0.04, -0.75, -3.56), 0.0125, 0.0125, 14),
        // the steering unit: a collar with two small jacks behind it
        ...[-1, 1].flatMap((e) => [rod(on(-1.03, e * 0.052, 0.074), on(-1.17, e * 0.045, 0.092), 0.019, 0.019, 18), rod(on(-1.17, e * 0.045, 0.092), on(-1.2, e * 0.043, 0.096), 0.0225, 0.0225, 18)]), block(on(-1.0, 0, 0.075), 0.15, 0.05, 0.05), block(on(-1.1, 0, 0.074), 0.07, 0.08, 0.04),
        // the lights' bracket
        limb([on(-1.115, -0.1, -0.05), on(-1.11, 0, -0.062), on(-1.115, 0.1, -0.05)], [0.02, 0.026, 0.02], 12), ...[-1, 1].map((e) => limb([on(-0.945, e * 0.03, -0.05), on(-0.95, e * 0.085, -0.075)], [0.022, 0.02], 12)),
      ], white);
      // --- two round lights side by side, two small lamps over them
      for (const e of [-1, 1]) {
        const at = (z: number) => on(-1.115, e * 0.112, z), bowl = strip(new THREE.LatheGeometry([[0.001, 0.05], [0.03, 0.044], [0.055, 0.028], [0.068, 0.004]].map(([a, b]) => new THREE.Vector2(a, b)), 32).rotateX(Math.PI / 2)), c = at(-0.115);
        put(leg.pivot, [rod(at(-0.035), at(-0.075), 0.034, 0.064, 30), rod(at(-0.075), at(-0.106), 0.066, 0.069, 34)], dark);
        put(leg.pivot, [strip(new THREE.TorusGeometry(0.07, 0.0062, 10, 40).translate(...at(-0.112).toArray())), ...[70, 190, 310].map((a) => { const p = at(-0.1).add(V(Math.cos(a * D2R) * 0.077, Math.sin(a * D2R) * 0.077, 0)); return strip(roundBox(0.014, 0.014, 0.022, 0.003).translate(p.x, p.y, p.z)); })], white);
        put(leg.pivot, [bowl.translate(c.x, c.y, c.z)], led);
        put(leg.pivot, [strip(new THREE.SphereGeometry(0.095, 34, 10, 0, Math.PI * 2, 0, 0.8).rotateX(-Math.PI / 2).translate(0, 0, 0.0655).translate(...at(-0.113).toArray()))], pm.lens).receiveShadow = false;
        put(leg.pivot, [rod(on(-0.95, e * 0.088, -0.03), on(-0.95, e * 0.088, -0.1), 0.033, 0.035, 26)], dark);
        put(leg.pivot, [strip(new THREE.TorusGeometry(0.033, 0.0045, 8, 28).translate(...on(-0.95, e * 0.088, -0.1).toArray()))], white);
        put(leg.pivot, [rod(on(-0.95, e * 0.088, -0.098), on(-0.95, e * 0.088, -0.104), 0.031, 0.031, 26)], pm.lens).receiveShadow = false;
        banded([on(-1.08, e * 0.11, -0.03), on(-1.02, e * 0.1, 0.01), on(-0.95, e * 0.07, 0.03), on(-0.86, e * 0.062, 0.03)], 0.006, [0.4]);
      }
      put(leg.pivot, [flange(on(-1.2355), on(-1.1), 0.067, 0.004, 12, 0.0045).heads, flange(on(-1.1645), on(-1.3), 0.075, 0.004, 12, 0.0045).heads, ...[-1, 1].map((e) => rod(on(H.y, e * 0.168), on(H.y, e * 0.176), 0.026, 0.026, 6))], steel, true);
      put(leg.pivot, [-1, 1].map((e) => rod(on(-1.2, e * 0.043, 0.096), on(-1.255, e * 0.04, 0.103), 0.0105, 0.0105, 12)), chrome);
      { const d = plate(on(-1.02), on(-0.93), 0.0655, 0.9, V(0.7, 0, 0.7), 5); put(leg.pivot, [d.sheet], dark, true); put(leg.pivot, [d.print], pale, true); }
      // --- the piston and the fork: an arch over the wheel, an arm down each side to the axle
      const S2 = new THREE.Matrix4().makeRotationX(tilt).setPosition(W), T2 = wy + 0.355, place = (g: THREE.BufferGeometry) => strip(g.applyMatrix4(S2));
      put(low, [rod(on(-1.1), on(T2 + 0.02), 0.043, 0.043, 34)], chrome);
      {
        // (drawn about the axle, y up along the leg)
        const c = new THREE.Shape(), a = 0.148, b = 0.112, y0 = 0.17;
        c.moveTo(-a, y0);
        c.lineTo(-a, 0.262);
        c.bezierCurveTo(-a, 0.332, -0.1, 0.368, -0.052, 0.374);
        c.lineTo(0.052, 0.374);
        c.bezierCurveTo(0.1, 0.368, a, 0.332, a, 0.262);
        c.lineTo(a, y0);
        c.lineTo(b, y0);
        c.lineTo(b, 0.236);
        c.bezierCurveTo(b, 0.29, 0.072, 0.311, 0, 0.311);
        c.bezierCurveTo(-0.072, 0.311, -b, 0.29, -b, 0.236);
        c.lineTo(-b, y0);
        const arch = creased(strip(new THREE.ExtrudeGeometry(c, { depth: 0.082, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -0.041)));
        const arm = (e: number) => { const g = cut(hull([[-0.024, 0.2, 0.024], [0.024, 0.2, 0.024], [0, 0, 0.034]], 24), -0.0145, 0.0145, [round(hull([[0, 0.175, 0.014], [0, 0.085, 0.011]], 16), 0.004)], 0.004), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + e * (0.131 + 0.008 * (1 - Math.min(1, Math.max(0, p.getY(i) / 0.2))))); return g; };
        put(low, [
          place(arch), ...[-1, 1].flatMap((e) => [place(arm(e)), place(rod(V(e * 0.112, 0, 0), V(e * 0.158, 0, 0), 0.03, 0.03, 26))]), place(limb([V(0, 0.44, 0), V(0, 0.425, 0), V(0, 0.38, 0), V(0, 0.35, 0)], [0.05, 0.056, 0.06, 0.066], 30)),
          // the arm behind it that carries the torque links
          ...[-0.034, 0.034].map((e) => place(limb([V(e, 0.36, 0.03), V(e, 0.372, 0.075), V(e, 0.375, 0.1)], [0.026, 0.02, 0.0165], 12))), place(rod(V(-0.05, 0.375, 0.1), V(0.05, 0.375, 0.1), 0.011, 0.011, 12)),
        ], white);
        // (its lightening holes round the arch, front and back, the axle's nuts)
        put(low, [-1, 1].flatMap((f) => [-70, -45, -20, 20, 45, 70].map((g) => { const x = Math.sin(g * D2R) * 0.127, y = 0.222 + Math.cos(g * D2R) * 0.122; return place(rod(V(x, y, f * 0.046), V(x, y, f * 0.0466), 0.0125, 0.0125, 16)); })), dark, true);
        put(low, [-1, 1].flatMap((e) => [place(rod(V(e * 0.158, 0, 0), V(e * 0.17, 0, 0), 0.02, 0.02, 6)), place(rod(V(e * 0.17, 0, 0), V(e * 0.176, 0, 0), 0.011, 0.011, 12))]), steel, true);
      }
      const w = r.wheels[0];
      w.position.copy(W);
      low.add(w);
      wheel(w, WHEELS.nose.r, WHEELS.nose.w, 1, false);
      {
        const l = 0.195, pair = () => { const o = put(r.lower.parent!, link2(l, 0.032, 0.014, 0.02), white); put(o, [unit(new THREE.CylinderGeometry(0.0105, 0.0105, 0.052, 12).rotateZ(Math.PI / 2).translate(0, l, 0), l)], steel, true); return o; };
        r.links = { upper: pair(), lower: pair(), a: on(-1.2, 0, 0.1), b: V(0, 0.375, 0.1).applyMatrix4(S2), l1: l, l2: l, pole: V(0, 0, 1), across: V(1, 0, 0) };
      }
      // --- the strut behind and the jack ahead that swings it
      const tubeOf = (q: number, l: number) => lz([[0.001, -q], [q * 0.8, -q], [q * 0.8, 0.02], [q * 1.12, 0.03], [q * 1.12, l - 0.05], [q * 1.3, l - 0.045], [q * 1.3, l], [0.001, l]], l), ram = (q: number, l: number) => lz([[0.001, -q], [q, -q], [q, 0.02], [q * 0.74, 0.03], [q * 0.74, l], [0.001, l]], l);
      brace('jack', put(v.body, [tubeOf(0.027, 0.27)], white), put(v.body, [ram(0.024, 0.26)], chrome), V(0, -0.56, -3.3), L(0, -0.77, -3.47), 0.27, 0.26);
      brace('jack', put(v.body, [tubeOf(0.025, 0.24)], white), put(v.body, [ram(0.022, 0.24)], chrome), V(0, -0.52, -3.78), L(0, -0.75, -3.56), 0.24, 0.24);
    }
  }
  // with the doors shut nothing they carry may stand below the skin
  for (const { leg, hinge, skin } of hung) for (const c of leg.pivot.children) {
    const m = c as THREE.Mesh, p = m.geometry?.attributes.position, tone = m.geometry?.attributes.color;
    if (!p || m === skin || m.userData.rodAt) continue;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) + hinge.z, side = Math.sign(hinge.x), x = z < -3 ? side * Math.max(0.0015, side * (p.getX(i) + hinge.x)) : p.getX(i) + hinge.x;
      p.setX(i, x - hinge.x);
      p.setY(i, Math.max(p.getY(i), belly(x, z) + ((tone && tone.getX(i) < 0.3 ? 0.0005 : 0.004) + (z < -3 ? 0.003 : 0)) / Math.max(0.3, inward(Math.max(0.02, Math.abs(x)), z).y) - hinge.y));
    }
  }
}

/** A wheel (its axle along x, its face to the side `s`): the main one with eight long holes round a wide cap, the nose wheel with twelve small ones, the same on both sides. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, main: boolean): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (main ? 0.6 : 0.51);
  const mat = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), cast = mat(0xbfc1be, 0.5, 0.12), pit = mat(0x0b0c0c, 0.9, 0), dark = mat(0x3a3d3e, 0.55, 0.4), steel = mat(0x8a8e90, 0.4, 0.5);
  const prof: P2[] = [[rim, -hw * 0.8], [rim + (r - rim) * 0.34, -hw * 0.98], [r - hw * 0.5, -hw], [r - hw * 0.24, -hw * 0.92]];
  for (let k = 0; k <= 32; k++) {
    const x = -hw * 0.8 + (k / 32) * hw * 1.6;
    prof.push([r - ((main ? [-0.62, -0.37, -0.12, 0.12, 0.37, 0.62] : [-0.56, -0.28, 0, 0.28, 0.56]).some((g) => Math.abs(x / hw - g) < 0.028) ? 0.0065 : 0) - hw * 0.14 * Math.abs(x / (hw * 0.8)) ** 3.2, x]);
  }
  prof.push([r - hw * 0.24, hw * 0.92], [r - hw * 0.5, hw], [rim + (r - rim) * 0.34, hw * 0.98], [rim, hw * 0.8]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
  };
  add([lathe(prof, 64).rotateY(Math.PI / 2)], pm.tire);
  for (const e of main ? [s] : [1, -1]) {
    const out = (g: THREE.BufferGeometry) => strip(g.rotateY((e * Math.PI) / 2)), at = (q: number, t: number, z: number) => V(Math.cos(t) * q, Math.sin(t) * q, z), R = rim;
    const c = castWheel(main ? { R, hw, s: e, holes: 8, at: 0.565, size: [0.083, 0.163], face: 0.36, edge: 0.8, bolts: 0 } : { R, hw, s: e, holes: 12, at: 0.7, size: [0.062, 0.062], face: 0.3, edge: 0.83, bolts: 0 }), f = c.face;
    add([c.cast, ...(c.rim ? [c.rim] : [])], cast);
    add([c.well], pit);
    if (main) {
      // the cap: a wide ring with a bolted lid in it; a dark joint round the plate, bolts round the outer flange
      add([out(lathe(([[R * 0.335, f - 0.001], [R * 0.335, f + 0.011], [R * 0.32, f + 0.015], [R * 0.275, f + 0.015], [R * 0.262, f + 0.007], [0.001, f + 0.008]] as P2[]), 44))], cast);
      add([out(lathe(([[R * 0.245, f + 0.0075], [R * 0.245, f + 0.019], [R * 0.23, f + 0.022], [0.001, f + 0.022]] as P2[]), 40))], mat(0x9b9a94, 0.45, 0.25));
      add([out(new THREE.PlaneGeometry(R * 0.035, R * 0.035).rotateZ(0.6).translate(0, 0, f + 0.0226)), out(lathe([[R * 0.822, f + 0.0024], [R * 0.806, f + 0.0024]], 60))], pit, true);
      add([...[0.6, 2.17, 3.74, 5.31].map((a) => out(rod(at(R * 0.298, a, f + 0.014), at(R * 0.298, a, f + 0.02), 0.0045, 0.0045, 6))), ...Array.from({ length: 24 }, (_, k) => { const a = (k / 24) * Math.PI * 2; return out(rod(at(R * 0.882, a, hw * 0.62), at(R * 0.882, a, hw * 0.75), 0.0042, 0.0038, 6)); })], steel, true);
    } else {
      // a stepped hub with the axle's bearing in it
      add([out(lathe(([[R * 0.46, f - 0.002], [R * 0.44, hw * 0.55], [R * 0.4, hw * 0.62], [R * 0.31, hw * 0.62]] as P2[]), 36))], cast);
      add([out(lathe(([[R * 0.31, hw * 0.62], [R * 0.31, hw * 0.4], [R * 0.2, hw * 0.4]] as P2[]), 32))], dark);
      add([out(lathe(([[R * 0.2, hw * 0.4], [R * 0.2, hw * 1.2], [0.001, hw * 1.2]] as P2[]), 26))], steel);
    }
  }
  if (main) add([strip(lathe([[rim * 0.99, -hw * 0.8], [rim * 0.99, hw * 0.1], [0.001, hw * 0.1]], 40).rotateY((s * Math.PI) / 2))], pit);
}
