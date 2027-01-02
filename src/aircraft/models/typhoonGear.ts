// The Typhoon's landing gear: openings cut in the belly along the doors' outlines, the doors made of the very skin that was cut out (so
// they close flush), the bays behind them, the main legs that fold inward under the engines, and the single-wheeled nose leg that folds
// aft between the two ducts of the intake.
//
// Where the parts are was measured on "Eurofighter Typhoon" by timonfreud on Sketchfab, whose gear is down (numbers only, no mesh of it is
// used), and set against the panel lines of the model the body was measured on and photographs of jets landing and taxiing:
// - the wheels stand 4.0 m apart; a bent plate covers each leg's channel in the wing and hangs outboard of the leg, a square door under
//   the wheel hangs from the keel; both stay open with the gear down
// - the nose bay has one long door, hung on its left edge
// - the real jet stands 3.5 degrees nose up; the game parks every jet level, so the nose leg stands 19 cm shorter here and the main legs
//   10 cm longer than on that model
// GUESS: the way the shocks are drawn in as the legs fold (they do not fit their bays otherwise), the struts' travel, the hoses, valves
// and what is on the bays' walls.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, join, strip, lathe, rod, tube, roundBox, modelDensity } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { wing, foilAt, depthOf, skinY } from './typhoonShape';
import { press, slab, tint, Bay, trough, bulkhead, bare, type Door, type Face, type Tint } from './f16Gear';
import { limb, opening, mirrorPlan, disc, slabZ } from './fa18Gear';
import { along, grow, inside, round } from './f35aGear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** the main leg (right side): its pin, the way down along it, how far it swings, the wheel's middle on the ground, the shock's travel and where it stands folded */
const MAIN = { pin: [1.875, -0.36, 1.455], down: [-0.097, -0.9953, 0], swing: 88, stroke: 0.16, home: -0.21 } as const;
/** the nose leg */
const NOSE = { pin: [0, -0.83, -2.39], swing: 105.5, stroke: 0.19, home: 0.072 } as const;
/** the legs as gear.ts first builds them (their wheels are where the jet's weight puts them: `gear` in specs.ts) */
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
export const WHEELS = { main: { r: 0.4, w: 0.255 }, nose: { r: 0.257, w: 0.19 } } as const;

// The doors' outlines from below, [x, z], right side.
export const INNER: P2[] = [[0.235, 0.965], [0.915, 0.965], [1.03, 1.055], [1.03, 1.767], [0.91, 1.807], [0.235, 1.81]];
export const PLATE: P2[] = [[1.03, 1.055], [1.065, 1.085], [1.185, 1.17], [1.335, 1.19], [1.995, 1.295], [1.995, 1.765], [1.42, 1.74], [1.065, 1.755], [1.03, 1.767]];
export const NOSE_DOOR: P2[] = [[-0.185, -2.4], [-0.14, -2.5], [-0.06, -2.56], [0.06, -2.56], [0.14, -2.5], [0.185, -2.4], [0.185, -1.03], [0.13, -0.95], [-0.13, -0.95], [-0.185, -1.03]];

const under = (x: number, z: number) => foilAt(wing, x, Math.min(1, Math.max(0, depthOf(wing, x, z))))[0];
const cache = new Map<number, number>();
/** the underside's height at x, z: the body's, and beside it the wing's */
export function belly(x: number, z: number): number {
  const u = Math.abs(x), k = Math.round(u * 2000) * 100000 + Math.round((z + 10) * 2000);
  let y = cache.get(k);
  if (y === undefined) {
    y = u < 1.3 ? skinY(u, z, false) : Infinity;
    if (u > 1.1 && z > -1) y = Math.min(Number.isFinite(y) ? y : 0, under(u, z));
    cache.set(k, y);
  }
  return y;
}
/** the way in from the underside at x, z */
const inward = (x: number, z: number, e = 0.012): THREE.Vector3 => V(-(belly(x + e, z) - belly(x - e, z)) / (2 * e), 1, -(belly(x, z + e) - belly(x, z - e)) / (2 * e)).normalize();
/** the same a little higher in the corner between the body's side and the wing, where a flat panel would cut across it */
const eased = (x: number, z: number): number => { const d = Math.abs(Math.abs(x) - 1.16) / 0.14; return belly(x, z) + (d < 1 ? 0.026 * (1 - d * d) ** 2 : 0); };
const ON = { belly: eased, inward };
/** the plate round a bay's mouth behind the skin's edge, open inside `hole` */
const lip = (plan: P2[], hole: P2[]): THREE.BufferGeometry => press((z, x) => ({ p: V(x, belly(x, z), z), n: inward(x, z) }), grow(plan, 0.03).map(([x, z]): P2 => [z, x]), [hole.map(([x, z]): P2 => [z, x])], 0.006, 0.002);
/** where a bay's wall stands on the plate round its mouth */
const foot = (x: number, z: number): P2 => { const n = inward(x, z); return [x + n.x * 0.0145, belly(x, z) + n.y * 0.0145]; };
/** steps across a bay's mouth, from its far edge back */
const ACROSS = Array.from({ length: 19 }, (_, i) => 1 - (i + 1) / 20);

/** a solid between eight corners: four round its foot, the same four at its top */
function hexa(c: THREE.Vector3[]): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const q = c[(p.getY(i) > 0 ? 4 : 0) + (p.getZ(i) > 0 ? 2 : 0) + (p.getX(i) > 0 ? 1 : 0)]; p.setXYZ(i, q.x, q.y, q.z); }
  g.computeVertexNormals();
  // (whichever way round the corners came, its faces look outward)
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, g.index!.getX(i)), mid = c.reduce((a, b) => a.clone().add(b)).divideScalar(8), n = at(1).sub(at(0)).cross(at(2).sub(at(0)));
  if (n.dot(at(0).sub(mid)) < 0) { const x = g.index!; for (let i = 0; i < x.count; i += 3) { const k = x.getX(i); x.setX(i, x.getX(i + 1)); x.setX(i + 1, k); } g.computeVertexNormals(); }
  return strip(g);
}
/** a frame's edge on a door's inner face along the points [z, x]: a web `h` high with a flange on it, and ribs from it toward the door's own edge (`to`: 1 ahead, -1 behind) */
export function edging(face: Face, pts: P2[], h: number, to: number): THREE.BufferGeometry[] {
  const q = ([z, x]: P2, up: number, dz: number, dx = 0) => { const f = face(z, x); return f.p.addScaledVector(f.n, up).add(V(dx, 0, dz)); }, out: THREE.BufferGeometry[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]], bar = (u0: number, u1: number, z0: number, z1: number) => out.push(hexa([q(a, u0, z0), q(b, u0, z0), q(a, u0, z1), q(b, u0, z1), q(a, u1, z0), q(b, u1, z0), q(a, u1, z1), q(b, u1, z1)]));
    bar(0.002, h, -0.0025, 0.0025);
    bar(h, h + 0.004, -0.009, 0.009);
  }
  for (const p of pts) out.push(hexa([q(p, 0.002, 0, -0.0025), q(p, 0.002, 0, 0.0025), q(p, 0.002, -to * 0.016, -0.0025), q(p, 0.002, -to * 0.016, 0.0025), q(p, h, 0, -0.0025), q(p, h, 0, 0.0025), q(p, h, -to * 0.01, -0.0025), q(p, h, -to * 0.01, 0.0025)]));
  return out;
}
/** bolt heads (or rivets) of radius `r` on a door's inner face */
export const bolts = (face: Face, pts: P2[], r: number, up = 0.022): THREE.BufferGeometry[] => pts.map(([z, x]) => { const f = face(z, x); return rod(f.p.clone(), f.p.clone().addScaledVector(f.n, up), r, r * 0.8, 5); });

/** A piece of the outer skin: what else lay under the outline (the wing's skin where it runs on inside the body) is thrown away. */
function piece(v: AirframeVisual, paint: THREE.Material, plan: P2[], top: number, wall: boolean): THREE.BufferGeometry {
  const g = opening(v, paint, plan, top);
  if (!wall) return g;
  const p = g.attributes.position, keep: number[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const x = Math.abs(p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3;
    if (y < under(x, z) + (x < 1.165 ? -0.004 : 0.012)) keep.push(i, i + 1, i + 2);
  }
  const o = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name] as THREE.BufferAttribute, n = a.itemSize, d = new Float32Array(keep.length * n);
    keep.forEach((k, j) => { for (let c = 0; c < n; c++) d[j * n + c] = a.array[k * n + c]; });
    o.setAttribute(name, new THREE.BufferAttribute(d, n));
  }
  return o;
}

/** The body's side runs on behind the wing's root, across the main wheels' bays: what stands in a bay is taken out. */
function clearBays(v: AirframeVisual, paint: THREE.Material): void {
  for (const o of v.body.children) {
    const m = o as THREE.Mesh, p = m.isMesh && m.material === paint ? m.geometry.getAttribute('position') : null;
    if (!p) continue;
    const idx = m.geometry.index ? Array.from(m.geometry.index.array) : Array.from({ length: p.count }, (_, i) => i), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    const keep: number[] = [];
    for (let i = 0; i < idx.length; i += 3) {
      const T = idx.slice(i, i + 3);
      a.fromBufferAttribute(p, T[0]); b.fromBufferAttribute(p, T[1]); c.fromBufferAttribute(p, T[2]);
      n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
      a.add(b).add(c).divideScalar(3);
      const x = Math.abs(a.x), y = a.y;
      if (((x > 1.08 && x < 1.34) || (x > 1.73 && x < 1.81)) && a.z > 0.85 && a.z < 1.85 && y < -0.13 && y > under(x, a.z) + 0.03 && Math.abs(n.x) > 0.7) continue;
      keep.push(...T);
    }
    if (keep.length < idx.length) m.geometry.setIndex(keep);
  }
}

/** Doors, bays and legs, over what buildGearSet made. */
export function buildGearTyphoon(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy leaves out everything on the gear: its belly stays whole)
  if (modelDensity() < 1) return;
  const pm = partMaterials();
  clearBays(v, paint);
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const white = std(0xb6b7b2, 0.42, 0.12), rib = std(0xb2b6b6, 0.55, 0.06, { vertexColors: true });
  const bayMat = std(0xa8adae, 0.75, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xe4e7e9, 0.16, 0.95), steel = std(0x7c8182, 0.45, 0.5);
  const dark = std(0x2c2f30, 0.6, 0.3), hose = std(0x141516, 0.7, 0.1), red = std(0x8c2a24, 0.6, 0.1), brass = std(0x9c8250, 0.4, 0.75), blue = std(0x2f5f86, 0.55, 0.1), yellow = std(0xb79a2c, 0.6, 0.05), mirror = std(0xf0f2f3, 0.1, 1);
  const put = (to: THREE.Object3D, gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
    return o;
  };
  type Hung = Door & { face: Face; hinge: THREE.Vector3; axis: THREE.Vector3; open: number };
  /** a door cut along `plan`, with its inner panel (outline [z, x], body frame) */
  const make = (plan: P2[], top: number, wall: boolean, hinge: THREE.Vector3, axis: THREE.Vector3, open: number, panel: P2[], dishes: P2[][] = [], more: (f: Face) => THREE.BufferGeometry[] = () => []): Hung => {
    const cutOut = piece(v, paint, plan, top, wall), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, eased(x, z), z).sub(hinge), n: inward(x, z) });
    pivot.position.copy(hinge);
    pivot.name = 'gear-door';
    v.body.add(pivot);
    put(pivot, [...inside(cutOut, plan, hinge, face, panel, dishes, ON, Math.abs(hinge.x) > 1 ? [1.03, 1.25, 0.018] : undefined), ...more(face)], rib).castShadow = false;
    const skin = new THREE.Mesh(cutOut.translate(-hinge.x, -hinge.y, -hinge.z), paint);
    skin.castShadow = skin.receiveShadow = true;
    skin.userData.skin = true;
    pivot.add(skin);
    const leg: GearLeg = { pivot, axis: axis.clone().normalize(), retractDeg: -open, hideWhenUp: [], door: true, flush: true };
    v.gear.push(leg);
    return { leg, skin, face, hinge, axis: leg.axis, open };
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
  const legs = v.gear.filter((g) => g.rig), legOf = (s: number) => legs.find((g) => Math.sign(g.rig!.hinge.x) === s)!;

  // ---------------------------------------------------------------------------
  // the main bays: a square well under the engine for the wheel, a channel out through the wing for the leg
  // ---------------------------------------------------------------------------
  const XI = 0.235, Z0 = 0.965, Z1 = 1.81;
  const xo = along([[Z0, 0.915], [1.055, 1.03], [1.085, 1.065], [1.17, 1.185], [1.19, 1.335], [1.295, 1.995], [1.742, 1.995], [1.757, 1.065], [1.807, 0.91], [Z1, 0.86]]);
  /** the roof: the floor of the engine's bay, the wing's upper skin */
  const roof = (x: number, z: number): number => (x < 1.02 ? -0.27 - 0.1 * Math.max(0, 1 - ((x - 0.51) / 0.42) ** 2) : foilAt(wing, x, depthOf(wing, x, z))[1] - 0.035);
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], swap = (p: P2[]): P2[] => p.map(([x, z]): P2 => [z, X(x)]), inset = (p: P2[], d: number) => swap(grow(p, -d));
    // the door under the wheel: from the keel, down and out; it stays open
    const h1 = V(X(0.225), -0.745, 1.39), one = make(mirrorPlan(s, INNER), -0.4, true, h1, V(0, -0.012, -s), 77, inset(INNER, 0.03),
      [round([P(1.05, 0.33), P(1.05, 0.93), P(1.13, 0.985), P(1.33, 0.985), P(1.33, 0.33)], 0.05), round([P(1.44, 0.33), P(1.44, 0.985), P(1.7, 0.985), P(1.73, 0.93), P(1.73, 0.33)], 0.05)],
      (f) => [tint(press(f, disc(1.19, X(0.66), 0.05, 20), [], 0.022), 0.8), tint(press(f, disc(1.59, X(0.66), 0.05, 20), [], 0.022), 0.8)]);
    for (const z of [1.04, 1.74]) {
      const f = (x: number, h: number) => { const q = one.face(z, X(x)); return q.p.addScaledVector(q.n, h); }, h = V(0, 0, z - h1.z);
      put(one.leg.pivot, [limb([f(0.44, 0.02), f(0.37, 0.04), f(0.29, 0.07), h.clone().add(V(X(0.02), 0.03, 0)), h], [0.014, 0.018, 0.022, 0.022, 0.019], 10), rod(h.clone().add(V(0, 0, -0.035)), h.clone().add(V(0, 0, 0.035)), 0.022, 0.022, 14), strip(press(one.face, slabZ(z - 0.035, z + 0.035, Math.min(X(0.3), X(0.46)), Math.max(X(0.3), X(0.46))), [], 0.03))], white);
    }
    // its front edge: a deep web with a flange, ribs between them and a row of bolts
    put(one.leg.pivot, [...edging(one.face, [0.29, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9].map((x): P2 => [0.992, X(x)]), 0.045, 1), ...edging(one.face, [0.29, 0.4, 0.5, 0.6, 0.7, 0.8, 0.89].map((x): P2 => [1.796, X(x)]), 0.03, -1)], white);
    put(one.leg.pivot, bolts(one.face, [[0.3, 0.9, 0.977], [0.3, 0.88, 1.803]].flatMap(([a, b, z]) => Array.from({ length: 14 }, (_, i): P2 => [z, X(a + ((b - a) * i) / 13)])), 0.004, 0.007), steel, true);
    put(one.leg.pivot, bolts(one.face, [1.36, 1.41].flatMap((z) => Array.from({ length: 13 }, (_, i): P2 => [z, X(0.34 + i * 0.052)])), 0.004), steel, true);
    {
      // the jack at its front edge
      const Q = V(X(0.4), belly(0.4, 1.0) + 0.085, 1.0), f = one.face(1.0, X(0.41)), q = Q.clone().sub(h1);
      put(one.leg.pivot, [...[-0.026, 0.026].map((e) => limb([f.p.clone().addScaledVector(f.n, 0.02).add(V(0, 0, e)), q.clone().add(V(0, 0, e))], [0.034, 0.02], 10)), rod(q.clone().add(V(0, 0, -0.04)), q.clone().add(V(0, 0, 0.04)), 0.013, 0.013, 10)], white);
      link(one, V(X(0.3), -0.46, 1.0), Q, 0.024);
      // the up-locks' rollers at the far edge
      put(one.leg.pivot, [1.16, 1.64].flatMap((z) => { const g = one.face(z, X(0.985)), p = g.p.clone().addScaledVector(g.n, 0.05); return [strip(roundBox(0.022, 0.07, 0.05, 0.006).translate(p.x, p.y, p.z)), rod(p.clone().add(V(-0.028, 0.02, 0)), p.clone().add(V(0.028, 0.02, 0)), 0.013, 0.013, 10)]; }), white, true);
    }

    // the plate over the leg's channel, bent round the body's lower edge: hinged at its far end in the wing, it hangs outboard of the leg
    const h2 = V(X(1.99), -0.474, 1.53), two = make(mirrorPlan(s, PLATE), -0.4, true, h2, V(0, 0, s), 91, swap([[1.055, 1.115], [1.18, 1.205], [1.335, 1.222], [1.965, 1.323], [1.965, 1.733], [1.42, 1.71], [1.07, 1.725]]),
      [round([P(1.265, 1.37), P(1.335, 1.76), P(1.46, 1.76), P(1.46, 1.37)], 0.04), round([P(1.53, 1.37), P(1.53, 1.76), P(1.69, 1.76), P(1.675, 1.37)], 0.04)],
      (f) => [[1.22, 1.3], [1.83, 1.9]].map(([a, b]) => tint(press(f, slabZ(1.36, 1.68, Math.min(X(a), X(b)), Math.max(X(a), X(b))), [], 0.036), 1.06)));
    two.leg.follow = legOf(s);
    // a row of rivets along each of its edges, and its frame's flange
    {
      const front = (x: number) => along([[1.12, 1.135], [1.185, 1.185], [1.335, 1.207], [1.99, 1.308]])(x), row = (f: (x: number) => number, n: number): P2[] => Array.from({ length: n }, (_, i): P2 => { const x = 1.2 + (0.75 * i) / (n - 1); return [f(x), X(x)]; });
      put(two.leg.pivot, bolts(two.face, [...row((x) => front(x) + 0.024, 25), ...row((x) => front(x) + 0.044, 25), ...row(() => 1.722, 25), ...row(() => 1.702, 25), ...row(() => 1.495, 19)], 0.0036), steel, true);
      put(two.leg.pivot, edging(two.face, [1.26, 1.4, 1.54, 1.68, 1.82, 1.94].map((x): P2 => [front(x) + 0.012, X(x)]), 0.022, 1), white);
    }
    {
      const H = legOf(s).rig!.hinge;
      for (const z of [1.4, 1.62]) {
        const f = two.face(z, X(1.265)), Q = f.p.clone().addScaledVector(f.n, 0.065);
        put(two.leg.pivot, [...[-0.018, 0.018].map((e) => limb([f.p.clone().addScaledVector(f.n, 0.02).add(V(0, 0, e)), Q.clone().add(V(0, 0, e))], [0.026, 0.017], 10)), rod(Q.clone().add(V(0, 0, -0.03)), Q.clone().add(V(0, 0, 0.03)), 0.011, 0.011, 10)], white);
        link(two, V(X(1.83), -1.09, z).sub(H), Q.add(h2), 0.012, s);
      }
      put(two.leg.pivot, [1.36, 1.69].map((z) => rod(V(0, 0, z - h2.z - 0.04), V(0, 0, z - h2.z + 0.04), 0.02, 0.02, 14)), white);
    }

    // the bay itself
    const bay = new Bay(), mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse()), T = [0.02, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.98];
    const right = (z: number): P2[] => { const b = xo(z), a = XI - 0.09, w = b + 0.012; return [foot(XI, z), [XI - 0.012, belly(XI, z) + 0.035], [a, belly(XI, z) + 0.06], ...T.map((t): P2 => { const x = a + (w - a) * t; return [x, roof(x, z)]; }), [w, belly(b, z) + 0.045], foot(b, z)]; };
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(2, -1));
    const zs = [Z0, 1.0, 1.055, 1.085, 1.13, 1.17, 1.19, 1.215, 1.24, 1.268, 1.295, 1.305, 1.315, 1.4, 1.5, 1.6, 1.7, 1.742, 1.757, 1.78, 1.807, Z1];
    bay.add(trough(sec, zs), 0.8);
    for (const z of [Z0, Z1]) bay.add(bulkhead(sec(z), mir(ACROSS.map((t): P2 => foot(XI + (xo(z) - XI) * t, z))), z), z < 1.2 ? 0.85 : 0.7);
    // (the plate round the mouth: under the wheel's door, and round the channel)
    const all: P2[] = [[XI, Z0], [0.915, Z0], [1.03, 1.055], [1.065, 1.085], [1.185, 1.17], [1.335, 1.19], [1.995, 1.295], [1.995, 1.765], [1.42, 1.74], [1.065, 1.755], [0.91, 1.807], [XI, Z1]], X2 = (p: P2[]): P2[] => p.map(([x, z]): P2 => [X(x), z]);
    bay.add(strip(lip(X2(all), X2(grow(all, -0.004)))), 1.1);
    for (const [z, w, dp, t] of [[1.07, 0.016, 0.03, 0.8], [1.36, 0.022, 0.045, 0.95], [1.48, 0.012, 0.022, 0.7], [1.6, 0.022, 0.045, 0.95], [1.7, 0.012, 0.022, 0.7]]) bay.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const bar = (a: [number, number, number], b: [number, number, number], r: number, t: Tint | number = 1.05) => bay.add(rod(V(X(a[0]), a[1], a[2]), V(X(b[0]), b[1], b[2]), r, r, 10), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 26), t);
    // the front and the rear wall's uprights with the two stringers across them
    for (const x of [0.32, 0.46, 0.6, 0.74, 0.88]) { box(x, -0.58, Z0 + 0.012, 0.014, 0.3, 0.024, 1.05, 0.003); box(x, -0.52, Z1 - 0.012, 0.014, 0.42, 0.024, 0.9, 0.003); }
    for (const y of [-0.5, -0.63]) { box(0.56, y, Z0 + 0.008, 0.62, 0.012, 0.016, 0.95, 0.003); box(0.55, y, Z1 - 0.008, 0.62, 0.012, 0.016, 0.8, 0.003); }
    // three dished covers in the channel's rear wall, the struts across its roof
    for (const x of [1.32, 1.5, 1.68]) { bay.add(rod(V(X(x), -0.36, 1.744), V(X(x), -0.36, 1.728), 0.078, 0.07, 24), 0.95); bay.add(rod(V(X(x), -0.36, 1.73), V(X(x), -0.36, 1.726), 0.05, 0.05, 20), 0.7); }
    box(1.5, -0.36, 1.746, 0.62, 0.2, 0.012, 0.85, 0.003);
    bar([1.25, -0.25, 1.32], [1.9, -0.26, 1.4], 0.013, 0.95);
    // pipes and hoses: four out along the channel to the leg, two across the wheel's roof, a loop at the front
    for (let k = 0; k < 4; k++) pipe(0.0085, 0.12, [0.95, -0.33, 1.33 + k * 0.022], [1.12, -0.3 - k * 0.01, 1.33 + k * 0.022], [1.4, -0.24 - k * 0.012, 1.36 + k * 0.022], [1.7, -0.25 - k * 0.012, 1.38 + k * 0.022], [1.84, -0.29, 1.4 + k * 0.02]);
    for (let k = 0; k < 2; k++) pipe(0.009, 1, [0.27, -0.3, 1.42 + k * 0.03], [0.5, -0.29, 1.42 + k * 0.03], [0.72, -0.29, 1.4 + k * 0.03], [0.86, -0.3, 1.34 + k * 0.03], [0.98, -0.31, 1.33 + k * 0.03]);
    pipe(0.011, 0.95, [0.17, -0.5, 1.02], [0.17, -0.5, 1.3], [0.17, -0.47, 1.6], [0.17, -0.47, 1.78]);
    for (let k = 0; k < 3; k++) pipe(0.0085, 0.12, [0.82, -0.36, 0.985], [0.82 - k * 0.022, -0.45, 0.99], [0.8 - k * 0.022, -0.56, 0.99], [0.7 - k * 0.03, -0.62, 0.995], [0.58, -0.66 + k * 0.02, 0.99]);
    bar([0.7, -0.42, 1.79], [0.7, -0.6, 1.79], 0.034, 1);
    for (const [x, y, z, w, h, l, t] of [[0.42, -0.44, 0.995, 0.11, 0.1, 0.05, 1.05], [0.3, -0.42, 1.0, 0.05, 0.07, 0.07, 1.05], [0.42, -0.36, 1.77, 0.12, 0.13, 0.06, 0.35], [0.95, -0.36, 1.72, 0.07, 0.1, 0.06, 1], [0.19, -0.42, 1.2, 0.05, 0.08, 0.14, 1.05], [0.19, -0.4, 1.55, 0.05, 0.07, 0.1, 0.35]] as const) box(x, y, z, w, h, l, t);
    // what the leg, its stay and its jack are pinned to
    for (const z of [1.27, 1.375, 1.695]) box(1.875, -0.33, z, 0.13, 0.15, 0.03, 1.05, 0.01);
    for (const e of [-0.035, 0.035]) box(1.405, -0.4, 1.62 + e, 0.07, 0.13, 0.014);
    box(1.29, -0.3, 1.36, 0.07, 0.07, 0.07);
    two.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.75, -0.2)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bay
  // ---------------------------------------------------------------------------
  {
    const h = V(-0.188, -0.868, -1.75), d = make(NOSE_DOOR, -0.55, false, h, V(0, 0, -1), 95, grow(NOSE_DOOR, -0.025).map(([x, z]): P2 => [z, x]),
      [round([[-2.36, -0.13], [-2.36, 0.13], [-1.9, 0.13], [-1.9, -0.13]], 0.05), round([[-1.8, -0.13], [-1.8, 0.13], [-1.45, 0.13], [-1.45, -0.13]], 0.05), round([[-1.35, -0.13], [-1.35, 0.13], [-1.05, 0.13], [-1.05, -0.13]], 0.05)]);
    for (const z of [-2.28, -1.6, -1.12]) {
      const f = (x: number, up: number) => { const q = d.face(z, x); return q.p.addScaledVector(q.n, up); }, o = V(0, 0, z - h.z);
      put(d.leg.pivot, [limb([f(-0.02, 0.02), f(-0.08, 0.035), f(-0.14, 0.05), o.clone().add(V(0.015, 0.03, 0)), o], [0.012, 0.016, 0.019, 0.019, 0.016], 10), rod(o.clone().add(V(0, 0, -0.035)), o.clone().add(V(0, 0, 0.035)), 0.019, 0.019, 14), strip(press(d.face, slabZ(z - 0.03, z + 0.03, -0.14, 0.02), [], 0.028))], white);
    }
    {
      const Q = V(-0.1, belly(0.1, -1.9) + 0.07, -1.9), f = d.face(-1.9, -0.1), q = Q.clone().sub(h);
      put(d.leg.pivot, [...[-0.022, 0.022].map((e) => limb([f.p.clone().addScaledVector(f.n, 0.02).add(V(0, 0, e)), q.clone().add(V(0, 0, e))], [0.028, 0.017], 10)), rod(q.clone().add(V(0, 0, -0.034)), q.clone().add(V(0, 0, 0.034)), 0.011, 0.011, 10)], white);
      link(d, V(-0.165, -0.52, -1.9), Q, 0.02);
      put(d.leg.pivot, [press(d.face, slab(-2.12, -1.98, 0.02, 0.1, 0.006, 1), [], 0.0225)], red, true);
      put(d.leg.pivot, [0, 1].map((k) => tube([-2.3, -2.0, -1.7, -1.4, -1.1].map((z, i) => { const g = d.face(z, 0.15 - k * 0.013 - (i % 2) * 0.004); return g.p.addScaledVector(g.n, 0.032); }), 0.0055, 6, 30)), hose, true);
    }
    const bay = new Bay(), Za = -2.56, Zb = -0.95, W = 0.192, edge = along([[Za, 0.06], [-2.5, 0.14], [-2.4, 0.185], [-1.03, 0.185], [Zb, 0.13]]), roofY = along([[Za, -0.62], [-2.2, -0.62], [-1.95, -0.33], [Zb, -0.33]]);
    const wide = along([[Za, 0.1], [-2.5, 0.16], [-2.4, W], [-1.03, W], [Zb, 0.16]]);
    const sec = (z: number): P2[] => { const a = edge(z), w = wide(z), y = belly(a, z), r = roofY(z), f = foot(a, z); return [[-f[0], f[1]], [-w, y + 0.03], [-w, r - 0.03], [-w + 0.03, r], [0, r], [w - 0.03, r], [w, r - 0.03], [w, y + 0.03], f]; };
    const zs = [Za, -2.53, -2.5, -2.45, -2.4, -2.2, -2.1, -1.95, -1.7, -1.4, -1.15, -1.03, -0.99, Zb];
    bay.add(trough(sec, zs), 0.8);
    for (const z of [Za, Zb]) bay.add(bulkhead(sec(z), ACROSS.map((t) => t * 2 - 1).map((t): P2 => foot(edge(z) * t, z)), z), 0.85);
    bay.add(strip(lip(NOSE_DOOR, [...zs.map((z): P2 => [edge(z) - 0.003, z]), ...[...zs].reverse().map((z): P2 => [-edge(z) + 0.003, z])])), 1.1);
    const box = (x: number, y: number, z: number, a: number, q: number, l: number, t: Tint | number = 1.05) => bay.add(roundBox(a, q, l, Math.min(0.008, a * 0.3, q * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 6, 26), t);
    // the walls' uprights, a rail along them
    for (let z = -2.4; z < -1; z += 0.155) for (const x of [-1, 1]) { const r = roofY(z), y = belly(0.185, z) + 0.05; box(x * (W - 0.007), (r + y) / 2, z, 0.014, r - y, 0.02, 1.02); }
    for (const x of [-1, 1]) for (const y of [-0.5, -0.72]) box(x * (W - 0.006), y, -1.55, 0.012, 0.014, 1.1, 0.95);
    for (const z of [-1.85, -1.55, -1.25]) box(0, -0.34, z, 0.36, 0.024, 0.02, 0.9);
    // pipes along both walls, a bottle, two terminal blocks, valves
    for (const x of [-1, 1]) for (let k = 0; k < 2; k++) pipe(0.008, k ? 1 : 0.12, [x * 0.178, -0.62 - k * 0.03, -2.3], [x * 0.174, -0.6 - k * 0.03, -2.0], [x * 0.176, -0.64 - k * 0.03, -1.7], [x * 0.174, -0.6 - k * 0.03, -1.35], [x * 0.176, -0.62 - k * 0.03, -0.97]);
    pipe(0.0085, 0.12, [0.03, -0.6, -2.5], [0.04, -0.61, -2.3], [0.05, -0.52, -2.05], [0.05, -0.36, -1.9], [0.05, -0.355, -1.4], [0.04, -0.36, -0.97]);
    bay.add(rod(V(0.15, -0.44, -1.92), V(0.15, -0.44, -1.7), 0.03, 0.03, 16), 1.05);
    for (const [x, y, z, a, q, l, t] of [[0.165, -0.79, -2.2, 0.05, 0.06, 0.14, 1.08], [0.165, -0.79, -1.45, 0.05, 0.06, 0.14, 1.08], [-0.165, -0.45, -1.3, 0.05, 0.1, 0.16, 0.95], [0.165, -0.45, -1.15, 0.05, 0.1, 0.12, 0.4], [-0.165, -0.5, -1.9, 0.04, 0.06, 0.06, 1.05]] as const) box(x, y, z, a, q, l, t);
    // the leg's trunnion blocks, the drag strut's and the jack's forks
    for (const s of [-1, 1]) box(s * 0.176, -0.8, -2.39, 0.03, 0.15, 0.13);
    for (const [x, y, z] of [[0, -0.57, -1.53], [0.085, -0.6, -1.74]]) for (const e of [-0.04, 0.04]) box(x + e, y, z, 0.012, 0.16, 0.08);
    d.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.9, -0.33)), bayMat, v.body, false));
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
    /** a torque link, `l` long up y: a fork that narrows to its joint, a window through its web from `h0` to `h1` of its length with `rim` left beside it */
    const fork = (l: number, w0: number, w1: number, h0: number, h1: number, rim: number) => {
      const half = (t: number) => w0 + (w1 - w0) * Math.min(1, t * 1.15), pts = (e: number[][]) => e.map(([x, y]) => new THREE.Vector2(x, y));
      const c = new THREE.Shape(pts([[-w0, 0], [w0, 0], [half(0.45), l * 0.45], [w1, l * 0.87], [w1, l], [-w1, l], [-w1, l * 0.87], [-half(0.45), l * 0.45]])), m = (h0 + h1) / 2, q = (t: number) => Math.max(0.006, half(t) - rim);
      c.holes.push(new THREE.Path(pts([[-q(h0) * 0.7, l * h0], [-q(h0 + 0.05), l * (h0 + 0.05)], [-q(m), l * m], [-q(h1) * 0.8, l * (h1 - 0.03)], [0, l * h1], [q(h1) * 0.8, l * (h1 - 0.03)], [q(m), l * m], [q(h0 + 0.05), l * (h0 + 0.05)], [q(h0) * 0.7, l * h0]])));
      return [unit(new THREE.ExtrudeGeometry(c, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 }).translate(0, 0, -0.01), l), unit(new THREE.CylinderGeometry(0.021, 0.021, w0 * 2 + 0.03, 16).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(0.02, 0.02, w1 * 2 + 0.012, 16).rotateZ(Math.PI / 2).translate(0, l, 0), l)];
    };
    if (s) {
      /** a point of the jet's right side, in the leg's frame */
      const L = (x: number, y: number, z: number) => V(s * x, y, z).sub(H), [px, py, pz] = MAIN.pin, k = MAIN.down[0] / MAIN.down[1];
      leg.axis.set(0, 0, -s);
      leg.retractDeg = MAIN.swing;
      r.dir.set(s * MAIN.down[0], MAIN.down[1], MAIN.down[2]).normalize();
      r.extend = MAIN.stroke;
      r.draw = MAIN.home;
      // (drawn in early, so that the tyre passes over the edge of the door under it)
      r.drawBy = 0.6;
      /** on the leg's line at height y, `x` outboard and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(px + (y - py) * k + x, y, pz + z), ring = (y0: number, y1: number, q: number, seg = 28) => rod(on(y0), on(y1), q, q, seg);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, e = 0.01) => strip(roundBox(w, h, l, Math.min(e, w * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z));
      // --- the head: a pin along the jet with two arms down to the cylinder, the cylinder with its bands
      put(leg.pivot, [
        rod(L(px, py, 1.285), L(px, py, 1.365), 0.052, 0.052, 26), rod(L(px, py, 1.67), L(px, py, 1.72), 0.05, 0.05, 26), rod(L(px, py, 1.3), L(px, py, 1.71), 0.03, 0.03, 18),
        limb([L(px, py, 1.325), on(-0.5, 0, -0.105), on(-0.68, 0, -0.035), on(-0.8)], [0.05, 0.046, 0.054, 0.07], 18), limb([L(px, py, 1.695), on(-0.52, 0, 0.2), on(-0.72, 0, 0.1), on(-0.9, 0, 0.01)], [0.047, 0.042, 0.048, 0.06], 18), limb([on(-0.47, 0, -0.1), on(-0.62, 0, 0.04), on(-0.54, 0, 0.18)], [0.022, 0.018, 0.022], 10),
        rod(on(-0.42), on(-0.8), 0.052, 0.066, 24), limb([on(-0.76), on(-0.84), on(-0.98), on(-1.33)], [0.062, 0.074, 0.079, 0.08], 28), ring(-1.29, -1.4, 0.088), ring(-1.4, -1.412, 0.081), ring(-1.412, -1.432, 0.071),
        // the stay's lug behind, the jack's in front, the links' fork
        ...[-0.034, 0.034].map((e) => limb([on(-1.3, -0.02, 0.05 + e * 0.4), on(-1.33, -0.02, 0.145 + e)], [0.05, 0.03], 12)), rod(on(-1.33, -0.02, 0.095), on(-1.33, -0.02, 0.2), 0.016, 0.016, 12), limb([on(-0.6, -0.02, -0.07), on(-0.62, -0.06, -0.075)], [0.04, 0.026], 12), rod(on(-0.62, -0.06, -0.11), on(-0.62, -0.06, -0.04), 0.014, 0.014, 10),
        ...[-0.036, 0.036].map((e) => limb([on(-1.24, e, -0.06), on(-1.25, e, -0.125)], [0.036, 0.022], 12)), rod(on(-1.25, -0.055, -0.125), on(-1.25, 0.055, -0.125), 0.014, 0.014, 12),
        // the plate's two lugs, the lamp's arm, the valve block
        ...[1.4, 1.62].map((z) => limb([on(-1.07, 0.03, (z - pz) * 0.5), L(1.83, -1.09, z)], [0.024, 0.017], 10)), limb([on(-1.0, 0.05, -0.03), on(-1.0, 0.1, -0.06)], [0.03, 0.022], 10), block(on(-0.93, -0.085, -0.02), 0.05, 0.09, 0.07), block(on(-1.17, -0.085, 0.02), 0.04, 0.06, 0.06),
      ], white);
      put(leg.pivot, [rod(L(px, py, 1.28), L(px, py, 1.2845), 0.036, 0.036, 20), rod(L(px, py, 1.721), L(px, py, 1.7255), 0.036, 0.036, 20)], steel);
      // the clamp bands round the cylinder
      put(leg.pivot, [ring(-0.868, -0.882, 0.0815), ring(-1.108, -1.122, 0.0845), ring(-1.262, -1.274, 0.0845), ...[-0.875, -1.115, -1.268].map((y) => block(on(y, -0.05, -0.074), 0.026, 0.02, 0.018, 0.003))], brass);
      {
        // the landing light on its arm, facing forward: a square black can, a bright reflector sunk in it, the bulb
        const p = on(-1.0, 0.123, -0.1), q = (x: number, y: number, z: number) => p.clone().add(V(x, y, z)), W2 = 0.057, H2 = 0.064, side = (x: number, y: number, w: number, h: number) => strip(new THREE.BoxGeometry(w, h, 0.036).translate(p.x + x, p.y + y, p.z + 0.012));
        put(leg.pivot, [block(q(0, 0, 0.06), 0.114, 0.128, 0.066, 0.012), side(-W2, 0, 0.008, 0.136), side(W2, 0, 0.008, 0.136), side(0, H2, 0.122, 0.008), side(0, -H2, 0.122, 0.008)], dark);
        put(leg.pivot, [strip(new THREE.CylinderGeometry(0.076, 0.03, 0.026, 4, 1, true).scale(-1, 1, 1).rotateY(Math.PI / 4).rotateX(-Math.PI / 2).translate(p.x, p.y, p.z + 0.012)), strip(new THREE.BoxGeometry(0.05, 0.05, 0.002).translate(p.x, p.y, p.z + 0.026))], mirror);
        put(leg.pivot, [rod(q(0, 0, 0.024), q(0, 0, 0.006), 0.017, 0.012, 16)], pm.lens).receiveShadow = false;
      }
      // two brake hoses down the front, tagged, to their fittings on a small plate; blue ones from there along the links to the brake
      const hx = (i: number) => 0.012 + i * 0.03;
      put(leg.pivot, [0, 1].map((i) => tube([on(-0.46, hx(i) * 0.6, -0.085), on(-0.7, hx(i) * 0.8, -0.092), on(-0.88, hx(i), -0.094), on(-1.115, hx(i), -0.096), on(-1.19, hx(i) * 1.3, -0.104)], 0.0085, 8, 26)), hose, true);
      put(leg.pivot, [0, 1].map((i) => rod(on(-0.93 - i * 0.015, hx(i), -0.0945), on(-0.965 - i * 0.015, hx(i), -0.0948), 0.0105, 0.0105, 10)), yellow, true);
      put(leg.pivot, [block(on(-1.2, 0.03, -0.1), 0.13, 0.012, 0.034, 0.003), ...[0, 1].map((i) => rod(on(-1.17, hx(i) * 1.3, -0.104), on(-1.225, hx(i) * 1.3, -0.104), 0.0125, 0.0125, 6))], steel, true);
      // --- the sliding shock, its foot with the axle, the brake
      const W = seat[0], wy = W.y + H.y, wx = Math.abs(W.x + H.x), A = (x: number) => L(x, wy, pz - 0.04), fy = wy, fx = px + (fy - py) * k;
      put(low, [rod(on(-1.05), on(fy + 0.1), 0.054, 0.054, 28)], chrome);
      put(low, [
        limb([on(fy + 0.105), on(fy + 0.06), on(fy), on(fy - 0.055)], [0.06, 0.071, 0.074, 0.062], 26), rod(on(fy - 0.05), on(fy - 0.1), 0.036, 0.034, 18), rod(L(fx - 0.02, wy, pz - 0.02), A(wx - 0.13), 0.052, 0.046, 24), rod(A(wx - 0.13), A(wx + 0.05), 0.036, 0.034, 20),
        ...[-0.034, 0.034].map((e) => limb([on(fy + 0.08, e, -0.045), on(fy + 0.09, e, -0.125)], [0.036, 0.022], 12)), rod(on(fy + 0.09, -0.052, -0.125), on(fy + 0.09, 0.052, -0.125), 0.014, 0.014, 12),
        rod(A(wx - 0.175), A(wx - 0.14), 0.125, 0.15, 30),
        block(on(fy - 0.02, -0.075, 0.0), 0.04, 0.05, 0.05),
      ], white);
      // (the brake: its dark drum of discs, six pistons in bare metal, the bridge between them)
      put(low, [rod(A(wx - 0.142), A(wx - 0.05), 0.19, 0.19, 34), rod(A(wx - 0.215), A(wx - 0.205), 0.03, 0.03, 12)], dark);
      put(low, [...Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2 + 0.2, q = V(0, Math.sin(a) * 0.108, Math.cos(a) * 0.108); return [rod(A(wx - 0.2).add(q), A(wx - 0.17).add(q), 0.025, 0.028, 18), rod(A(wx - 0.208).add(q), A(wx - 0.2).add(q), 0.012, 0.012, 6)]; }).flat(), rod(A(wx - 0.146), A(wx - 0.134), 0.192, 0.192, 34), ...Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2, q = V(0, Math.sin(a) * 0.17, Math.cos(a) * 0.17); return rod(A(wx - 0.154).add(q), A(wx - 0.14).add(q), 0.007, 0.007, 6); })], steel);
      const hk = (i: number) => 0.092 + i * 0.021;
      put(low, [0, 1].map((i) => tube([on(fy + 0.09, hk(i), -0.125), on(fy + 0.02, hk(i) * 1.12, -0.165), on(fy - 0.06, hk(i) * 1.25, -0.15), L(wx - 0.2, wy - 0.075 - i * 0.02, pz - 0.1), L(wx - 0.185, wy - 0.06 + i * 0.1, pz - 0.14 + i * 0.03)], 0.0085, 8, 26)), blue, true);
      const w = r.wheels[0];
      w.position.copy(W);
      low.add(w);
      wheel(w, WHEELS.main.r, WHEELS.main.w, s, true);
      // --- the torque links in front of it
      {
        const a = on(-1.25, 0, -0.125), b = on(fy + 0.09, 0, -0.125), l1 = 0.32, l2 = 0.32, link2 = () => put(leg.pivot, fork(l1, 0.056, 0.026, 0.24, 0.62, 0.02), white);
        r.links = { upper: link2(), lower: link2(), a, b, l1, l2, pole: V(0, 0, -1), across: V(1, 0, 0) };
        // the damper in their joint, a banded cylinder across it; the hoses that go round the joint outside it
        const bit = (m: THREE.Material, detail: boolean, ...g: THREE.BufferGeometry[]) => put(r.links!.upper, g.map((k) => unit(k, l1)), m, detail), y = V(0, l1, 0), X1 = (x: number) => V(s * x, 0, 0).add(y);
        bit(white, false, rod(X1(-0.05), X1(0.07), 0.0265, 0.0265, 20), rod(X1(0.07), X1(0.076), 0.017, 0.017, 12));
        bit(brass, true, rod(X1(-0.054), X1(-0.049), 0.021, 0.021, 14), rod(X1(0.048), X1(0.058), 0.028, 0.028, 20));
        const run = (z: number) => [0, 1].map((i) => unit(tube([V(s * (0.05 + i * 0.02), -0.012, z), V(s * hk(i) * 0.95, l1 * 0.3, z * 1.2), V(s * hk(i), l1 * 0.72, z * 0.7), V(s * hk(i), l1, 0)], 0.0085, 8, 18), l1));
        put(r.links.upper, run(0.02), blue, true);
        put(r.links.lower, [0, 1].map((i) => unit(tube([V(s * hk(i), 0, 0), V(s * hk(i) * 1.02, l2 * 0.35, 0.016), V(s * hk(i), l2 * 0.75, 0.01), V(s * hk(i), l2, 0)], 0.0085, 8, 18), l2)), blue, true);
        put(r.links.upper, [0.34, 0.76].map((k) => unit(roundBox(0.05, 0.012, 0.026, 0.004).translate((s * (hk(0) + hk(1))) / 2, l1 * k, k < 0.5 ? 0.022 : 0.012), l1)), white, true);
      }
      // --- the side stay: a sprung strut from the wing, a channelled bar to the leg's foot; and the jack that pulls the leg up
      {
        const p = V(s * 1.405, -0.46, 1.62), q = on(-1.33, -0.02, 0.145), l1 = 0.57, l2 = 0.43;
        // (its upper half: two cheeks with lightening holes; the lock's coil spring lies along it)
        const cheek = new THREE.Shape([[-0.026, 0], [0.026, 0], [0.034, l1 * 0.25], [0.03, l1 * 0.8], [0.03, l1], [-0.03, l1], [-0.03, l1 * 0.8], [-0.034, l1 * 0.25]].map(([x, y]) => new THREE.Vector2(x, y)));
        for (const h of [0.2, 0.42, 0.64]) cheek.holes.push(new THREE.Path().absellipse(0, l1 * h, 0.013, 0.036, 0, Math.PI * 2, true, 0) as THREE.Path);
        const up = put(v.body, [...[-1, 1].map((e) => unit(new THREE.ExtrudeGeometry(cheek, { depth: 0.008, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, e * 0.02 - 0.004), l1)), unit(new THREE.BoxGeometry(0.01, l1 - 0.06, 0.036).translate(-0.024, l1 / 2, 0), l1), ...[0, l1].map((y) => unit(new THREE.CylinderGeometry(0.032, 0.032, 0.054, 18).rotateX(Math.PI / 2).translate(0, y, 0), l1))], white);
        put(up, [unit(tube(Array.from({ length: 73 }, (_, i) => V(-s * 0.05 + Math.cos((i / 8) * Math.PI * 2) * 0.017, l1 * 0.5 + (i / 72) * 0.17, Math.sin((i / 8) * Math.PI * 2) * 0.017)), 0.0042, 5, 128), l1), unit(rod(V(-s * 0.05, l1 * 0.44, 0), V(-s * 0.05, l1 * 0.87, 0), 0.007, 0.007, 8), l1)], steel, true);
        put(up, [l1 * 0.47, l1 * 0.83].map((y) => unit(roundBox(0.06, 0.02, 0.03, 0.005).translate(-s * 0.036, y, 0), l1)), white, true);
        const bar = [-1, 1].map((e) => unit(new THREE.BoxGeometry(0.058, l2 - 0.03, 0.01).translate(0, l2 / 2, e * 0.02), l2)).concat([unit(new THREE.BoxGeometry(0.012, l2 - 0.07, 0.04).translate(0, l2 / 2, 0), l2), ...[0, l2].map((y) => unit(new THREE.CylinderGeometry(0.034, 0.034, 0.058, 18).rotateX(Math.PI / 2).translate(0, y, 0), l2))]);
        brace('fold', up, put(v.body, bar, white), p, q, l1, l2, V(0, 0, -1));
        const jl = 0.31, jr = 0.3;
        brace('jack', put(v.body, [lz([[0.001, -0.03], [0.024, -0.03], [0.024, 0.02], [0.035, 0.03], [0.035, jl - 0.05], [0.039, jl - 0.045], [0.039, jl], [0.001, jl]], jl)], white), put(v.body, [lz([[0.001, -0.022], [0.024, -0.022], [0.024, 0.02], [0.018, 0.03], [0.018, jr], [0.001, jr]], jr)], chrome), V(s * 1.29, -0.33, 1.36), on(-0.62, -0.06, -0.075), jl, jr);
      }
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), W = seat[0], wy = W.y + H.y, wz = W.z + H.z, k = (wz - H.z) / (wy - H.y), tilt = Math.atan(k);
      leg.axis.set(-1, 0, 0);
      leg.retractDeg = NOSE.swing;
      r.dir.set(0, wy - H.y, wz - H.z).normalize();
      r.extend = NOSE.stroke;
      r.draw = NOSE.home;
      /** on the leg's line at height y, `x` beside and `z` behind it */
      const on = (y: number, x = 0, z = 0) => L(x, y, H.z + (y - H.y) * k + z), ring = (y0: number, y1: number, q: number, seg = 26) => rod(on(y0), on(y1), q, q, seg);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, e = 0.01) => strip(roundBox(w, h, l, Math.min(e, w * 0.3, h * 0.3, l * 0.3)).rotateX(-tilt).translate(p.x, p.y, p.z));
      put(leg.pivot, [
        // the trunnion's bar with its two braces, the barrel, the steering collar
        rod(on(H.y, -0.165), on(H.y, 0.165), 0.034, 0.034, 22), rod(on(H.y, -0.09), on(H.y, 0.09), 0.044, 0.044, 22), ...[-1, 1].map((e) => limb([on(H.y, e * 0.145), on(-0.96, e * 0.06)], [0.028, 0.03], 12)),
        rod(on(-0.785), on(-1.24), 0.057, 0.059, 28), ring(-0.79, -0.82, 0.062), ring(-1.02, -1.04, 0.063), limb([on(-1.18), on(-1.23), on(-1.3), on(-1.35)], [0.06, 0.072, 0.075, 0.066], 26), ring(-1.34, -1.41, 0.062), ring(-1.41, -1.445, 0.068),
        // the drag strut's lug behind, the jack's bracket on the right
        ...[-0.03, 0.03].map((e) => limb([on(-1.13, e, 0.04), on(-1.15, e, 0.09)], [0.042, 0.026], 12)), rod(on(-1.15, -0.045, 0.09), on(-1.15, 0.045, 0.09), 0.014, 0.014, 12), limb([on(-1.06, 0.03), on(-1.0, 0.075, 0.02), on(-0.985, 0.085, 0.04)], [0.05, 0.03, 0.026], 14),
        // the two steering drums with their towing stubs, the valve block and the ring of the free-fall lock ahead
        ...[-1, 1].flatMap((e) => [rod(on(-1.31, e * 0.05), on(-1.31, e * 0.15), 0.024, 0.022, 18), rod(on(-1.31, e * 0.14), on(-1.31, e * 0.168), 0.029, 0.029, 18), rod(on(-1.31, e * 0.06), on(-1.31, e * 0.085), 0.034, 0.034, 18)]),
        block(on(-1.3, 0, -0.085), 0.1, 0.05, 0.05), block(on(-1.23, -0.02, -0.08), 0.05, 0.07, 0.04), strip(new THREE.TorusGeometry(0.036, 0.0075, 8, 22).translate(0.0, -1.14 - H.y, on(-1.14).z - 0.072)), limb([on(-1.11, 0.02, -0.05), on(-1.11, 0.02, -0.075)], [0.016, 0.012], 8),
        ...[-1, 1].map((e) => limb([on(-1.4, e * 0.034, -0.045), on(-1.41, e * 0.034, -0.084)], [0.026, 0.018], 10)), rod(on(-1.41, -0.05, -0.084), on(-1.41, 0.05, -0.084), 0.012, 0.012, 12), rod(on(-1.42, -0.03, 0.05), on(-1.42, -0.03, 0.11), 0.012, 0.012, 10),
      ], white);
      // the taxi lamp under the trunnion on the left
      put(leg.pivot, [rod(on(-1.06, -0.1, -0.03), on(-1.06, -0.1, 0.04), 0.05, 0.034, 24), rod(on(-1.06, -0.05), on(-1.06, -0.09), 0.016, 0.016, 10)], dark);
      { const p = on(-1.06, -0.1, -0.03); put(leg.pivot, [strip(new THREE.LatheGeometry([[0.018, -0.02], [0.03, -0.012], [0.04, 0.004], [0.046, 0.006], [0.05, 0]].map(([a, b]) => new THREE.Vector2(a, b)), 28).rotateX(-Math.PI / 2).translate(p.x, p.y, p.z))], mirror); put(leg.pivot, [rod(p, p.clone().add(V(0, 0, -0.004)), 0.026, 0.02, 20)], pm.lens).receiveShadow = false; }
      put(leg.pivot, [...[-0.03, -0.012, 0.012, 0.03].map((x, i) => tube([on(-0.8, x * 1.4, 0.05), on(-0.95, x, 0.066), on(-1.1, x, 0.07 + (i % 2) * 0.006), on(-1.24, x * 1.3, 0.08), on(-1.3, x * 1.6, 0.075)], 0.0065, 6, 22)), tube([on(-1.22, 0.05, -0.05), on(-1.27, 0.07, -0.08), on(-1.33, 0.05, -0.095)], 0.0065, 6, 12)], hose, true);
      // --- the strut and its foot: one arm down the wheel's right side to the axle
      const up = wy + 0.36;
      put(low, [rod(on(-1.2), on(up - 0.02), 0.037, 0.037, 24)], chrome);
      put(low, [
        rod(on(up + 0.015), on(up - 0.055), 0.05, 0.05, 24), limb([on(up - 0.025, 0.01), on(up - 0.012, 0.07), on(up - 0.05, 0.13, 0.004), on(up - 0.16, 0.163, 0.004), on(up - 0.27, 0.155, 0.0), L(0.135, wy, wz)], [0.036, 0.033, 0.03, 0.028, 0.029, 0.037], 16),
        rod(L(0.16, wy, wz), L(0.1, wy, wz), 0.043, 0.043, 22), rod(L(0.175, wy, wz), L(0.16, wy, wz), 0.026, 0.026, 6), rod(L(0.1, wy, wz), L(-0.1, wy, wz), 0.024, 0.024, 16), rod(L(0.14, wy + 0.04, wz + 0.05), L(0.185, wy + 0.04, wz + 0.05), 0.016, 0.016, 10),
        ...[-1, 1].map((e) => limb([on(up - 0.02, e * 0.03, -0.035), on(up - 0.01, e * 0.034, -0.084)], [0.026, 0.018], 10)), rod(on(up - 0.01, -0.05, -0.084), on(up - 0.01, 0.05, -0.084), 0.012, 0.012, 12),
        // the towing lugs behind
        ...[-0.022, 0.022].map((e) => rod(on(up - 0.02 + e, 0, 0.04), on(up - 0.02 + e, 0, 0.125), 0.009, 0.009, 10)), ...[0.075, 0.115].map((z) => rod(on(up + 0.01, 0, z), on(up - 0.05, 0, z), 0.011, 0.011, 10)),
      ], white);
      const w = r.wheels[0];
      w.position.copy(W);
      low.add(w);
      wheel(w, WHEELS.nose.r, WHEELS.nose.w, -1, false);
      {
        const a = on(-1.41, 0, -0.084), b = on(up - 0.01, 0, -0.084), l1 = 0.19, l2 = 0.19;
        r.links = { upper: put(leg.pivot, fork(l1, 0.052, 0.02, 0.16, 0.6, 0.016), white), lower: put(leg.pivot, fork(l2, 0.052, 0.02, 0.16, 0.6, 0.016), white), a, b, l1, l2, pole: V(0, 0, -1), across: V(1, 0, 0) };
      }
      // --- the drag strut from the bay's roof, the jack beside it
      const tele = (l1: number, l2: number, q: number, p: THREE.Vector3, e: THREE.Vector3) => brace('jack',
        put(v.body, [lz([[0.001, -q], [q * 0.8, -q], [q * 0.8, 0.02], [q * 1.15, 0.03], [q * 1.15, 0.075], [q, 0.08], [q, l1 * 0.62], [q * 1.12, l1 * 0.63], [q * 1.12, l1 * 0.66], [q, l1 * 0.67], [q, l1 - 0.05], [q * 1.15, l1 - 0.045], [q * 1.15, l1], [0.001, l1]], l1)], dark),
        put(v.body, [lz([[0.001, -q * 0.8], [q * 0.8, -q * 0.8], [q * 0.8, 0.02], [q * 0.62, 0.03], [q * 0.62, l2], [0.001, l2]], l2)], chrome), p, e, l1, l2);
      tele(0.5, 0.45, 0.04, V(0, -0.64, -1.53), on(-1.15, 0, 0.09));
      tele(0.38, 0.32, 0.028, V(0.085, -0.665, -1.74), on(-0.985, 0.085, 0.04));
    }
  }
}

/** a bay with a dark seal at its mouth: seen through the joints round the shut doors, its pale edge would shine */
function sealed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < belly(p.getX(i), p.getZ(i)) + 0.0135) c.setXYZ(i, c.getX(i) * 0.3, c.getY(i) * 0.3, c.getZ(i) * 0.3);
  return g;
}

/** A wheel (its axle along x, its face to the side `s`). The main one's rim is a bright ring round a dark cover with rings of slots, the brake's fan behind it; the nose wheel's a broad bright dish round a dark hub with ten bolts. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, main: boolean): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (main ? 0.61 : 0.51), hub = new THREE.MeshStandardMaterial({ color: 0xc6c9ca, roughness: 0.42, metalness: 0.35 }), dark = new THREE.MeshStandardMaterial({ color: 0x1b1d1e, roughness: 0.7, metalness: 0.25 }), pit = new THREE.MeshStandardMaterial({ color: 0x070808, roughness: 0.9, metalness: 0 });
  const prof: P2[] = [[rim, -hw * 0.8], [rim + (r - rim) * 0.32, -hw * 0.98], [r - hw * 0.44, -hw], [r - hw * 0.16, -hw * 0.88]];
  for (let k = 0; k <= 28; k++) {
    const x = -hw * 0.78 + (k / 28) * hw * 1.56;
    prof.push([r - ((main ? [-0.55, -0.18, 0.18, 0.55] : [-0.42, 0, 0.42]).some((g) => Math.abs(x / hw - g) < 0.032) ? 0.007 : 0) - 0.014 * Math.abs(x / hw) ** 3, x]);
  }
  prof.push([r - hw * 0.16, hw * 0.88], [r - hw * 0.44, hw], [rim + (r - rim) * 0.32, hw * 0.98], [rim, hw * 0.8]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
  };
  // (drawn facing +z, then turned to the side the wheel shows)
  const out = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2)), at = (q: number, t: number, z: number) => V(Math.cos(t) * q, Math.sin(t) * q, z);
  add([lathe(prof, 60).rotateY(Math.PI / 2)], pm.tire);
  const R = rim * 0.985, back = out(lathe([[R * 1.05, -hw * 0.76], [R * 1.03, -hw * 0.88], [R * 0.92, -hw * 0.86], [R * 0.86, -hw * 0.4]].reverse() as P2[], 44));
  if (main) {
    const R1 = R * 0.7, f = hw * 0.62;
    add([back, out(lathe([[R * 1.05, hw * 0.78], [R * 1.04, hw * 0.96], [R * 0.98, hw * 1.03], [R * 0.93, hw * 1.0], [R * 0.9, hw * 0.88], [R * 0.76, hw * 0.8], [R1 * 1.02, hw * 0.78], [R1, f]], 56)), ...[0, 1, 2].map((k) => { const a = (k / 3) * Math.PI * 2 + 0.6; return out(rod(at(R * 0.78, a, hw * 0.78), at(R * 0.78, a, hw * 0.9), 0.012, 0.01, 10)); })], hub);
    // (the cover: rings with five spokes across them, dark behind)
    const rings = [0.98, 0.84, 0.7, 0.56, 0.42].map((q) => out(lathe([[R1 * q, f - 0.012], [R1 * q, f], [R1 * (q - 0.085), f], [R1 * (q - 0.085), f - 0.012]], 44)));
    add([...rings, out(lathe([[R1 * 0.3, f - 0.012], [R1 * 0.3, f + 0.006], [R1 * 0.24, f + 0.012], [0.001, f + 0.012]], 28)), ...Array.from({ length: 5 }, (_, k) => out(new THREE.BoxGeometry(R1 * 0.7, R1 * 0.08, 0.008).translate(R1 * 0.62, 0, f - 0.004).rotateZ((k / 5) * Math.PI * 2 + 0.3)))], dark);
    add([out(new THREE.CircleGeometry(R1, 36).translate(0, 0, f - 0.03)), out(new THREE.CircleGeometry(R * 0.95, 36).rotateY(Math.PI).translate(0, 0, -hw * 0.45))], pit);
  } else {
    const face = (m: number) => out(lathe(([[R * 1.05, hw * 0.78], [R * 1.03, hw * 0.93], [R * 0.96, hw * 0.95], [R * 0.88, hw * 0.78], [R * 0.72, hw * 0.55], [R * 0.66, hw * 0.5]] as P2[]).map(([a, z]): P2 => [a, z * m]).sort((a, b) => (m < 0 ? a[0] - b[0] : 0)), 46));
    add([face(1), face(-1), out(new THREE.CylinderGeometry(R * 0.2, R * 0.2, 0.05, 6).rotateX(Math.PI / 2).translate(0, 0, hw * 0.62)), ...Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * Math.PI * 2; return out(rod(at(R * 0.5, a, hw * 0.4), at(R * 0.5, a, hw * 0.6), 0.0065, 0.0065, 8)); })], hub);
    add([-1, 1].flatMap((m) => [out((m < 0 ? new THREE.CircleGeometry(R * 0.68, 36).rotateY(Math.PI) : new THREE.CircleGeometry(R * 0.68, 36)).translate(0, 0, m * hw * 0.5)), out(new THREE.CylinderGeometry(R * 0.32, R * 0.36, 0.02, 24).rotateX(Math.PI / 2).translate(0, 0, m * hw * 0.56))]), dark);
  }
}
