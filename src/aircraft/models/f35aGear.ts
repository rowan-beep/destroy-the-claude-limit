// The F-35A's landing gear: openings cut in the belly along the doors' outlines, the doors made of the very skin that was cut out (so
// they close flush), the bays behind them, the main legs that fold forward about one slanted pin until their wheels lie nearly flat
// over the weapon bays, and the single-wheeled nose leg whose wheel hangs on one arm on its left side.
//
// Where everything is was measured on the player's 3D model of the jet, whose gear is folded (numbers only, no mesh of it is used):
// the parts below are therefore written down as they lie folded, on the jet's right side, and turned down about the pin.
// - the main leg swings 105.5 degrees about (0.695, 0.551, 0.462) through its upper pin: the only line that brings the wheel from
//   where it lies to where it stands without turning it round the leg
// - the nose leg swings 99.6 degrees and stands raked 3.3 degrees forward
// - each main bay has two doors, both hinged at their outer edge: the front one shuts again behind the wheel, the rear one stays open
//   beside the leg; both nose doors stay open (photos: USAF, 48th FW and 35th FW flight lines)
// GUESS: the shock absorbers' travel, the nose wheel's arm (from photos), the hoses, valves and what is on the bays' walls.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { sameplace, P2, join, strip, mirror, lathe, rod, tube, roundBox, offsetLoop, modelDensity } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { band, brake, castWheel, flange, hose as pipe, plate as label } from './gearDetails';
import { skinY } from './f35aShape';
import { press, slab, tint, Bay, trough, bulkhead, bare, DOOR_T, type Door, type Face, type Tint } from './f16Gear';
import { limb, opening, inPlan, mirrorPlan, slabZ } from './fa18Gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** the main leg (right side): its upper pin, the line it turns about, how far, the leg's line folded (a point and the way down), the wheel folded (its middle and its axle, outward) */
const MAIN = { pin: [1.838, -0.17, 2.245], axis: [0.695, 0.551, 0.462], swing: 105.5, at: [1.695, -0.2134, 1.512], down: [-0.2366, -0.0444, -0.9707], hub: [1.5283, 0.0053, 0.3673], axle: [0.345, 0.9305, -0.1232], stroke: 0.265 } as const;
/** the nose leg */
const NOSE = { pin: [0, -0.65, -3.996], swing: 99.6, down: [0, 0.2226, -0.975], hub: [0, -0.357, -5.593], stroke: 0.365 } as const;
/** the legs as gear.ts first builds them (their wheels are where the jet's weight puts them: `gear` in specs.ts) */
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
export const WHEELS = { main: { r: 0.4246, w: 0.27 }, nose: { r: 0.295, w: 0.171 } } as const;

// The doors' outlines from below, [x, z], right side.
const JOINT: P2[] = [[1.62, 1.385], [1.7, 1.335], [1.788, 1.251], [1.86, 1.165], [1.95, 1.09]];
export const FORE: P2[] = [[2.108, 0.096], [1.955, -0.182], [1.87, -0.118], [1.77, -0.189], [1.663, -0.118], [1.532, 0.042], [1.564, 1.411], ...JOINT, [2.072, 1.038], [2.15, 0.867]];
export const AFT: P2[] = [[2.072, 1.038], ...[...JOINT].reverse(), [1.564, 1.411], [1.589, 2.272], [1.653, 2.382], [1.745, 2.308], [1.866, 2.489], [2.118, 2.318], [2.214, 2.176], [2.197, 1.287]];
const MOUTH: P2[] = [...FORE.slice(0, 6), ...AFT.slice(7), ...FORE.slice(-2)];
/** the nose doors: their front ends are not alike */
const NOSE_SIDE: P2[] = [[0.365, -5.86], [0.365, -4.93], [0.349, -4.8], [0.336, -4.6], [0.317, -4.4], [0.285, -4.2], [0.286, -3.8], [0.268, -3.73], [0.125, -3.65], [0, -3.74]];
export const NOSE_R: P2[] = [[0, -5.963], [0.177, -6.071], [0.23, -5.968], [0.268, -6.076], [0.352, -5.9], ...NOSE_SIDE];
export const NOSE_L: P2[] = ([[0, -5.963], [0.1745, -6.071], [0.205, -6.0154], [0.2376, -6.08], [0.2715, -6.007], [0.287, -6.037], [0.352, -5.9], ...NOSE_SIDE] as P2[]).map(([x, z]): P2 => [-x, z]).reverse();

/** a straight-sided curve through [z, value] points */
export const along = (k: P2[]) => (z: number): number => {
  let i = 0;
  while (i + 2 < k.length && z > k[i + 1][0]) i++;
  const [a, b] = [k[i], k[i + 1]], t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
};
/** a closed outline pushed out by d (in, if negative), whichever way round it runs */
export const grow = (p: P2[], d: number): P2[] => offsetLoop(p, THREE.ShapeUtils.area(p.map(([a, b]) => new THREE.Vector2(a, b))) > 0 ? d : -d);
const cache: Map<number, number>[] = [];
/** the underside's height at x, z */
export function belly(x: number, z: number): number {
  const u = Math.abs(x), k = Math.round((z + 10) * 2000), row = (cache[Math.round(u * 2000)] ??= new Map());
  let y = row.get(k);
  if (y === undefined) {
    y = skinY(u, z, false);
    // (just ahead of the wing's root there is nothing there: the edge's own height)
    if (!Number.isFinite(y)) y = 0.02;
    row.set(k, y);
  }
  return y;
}
/** the way in from the underside at x, z */
export const inward = (x: number, z: number, e = 0.012): THREE.Vector3 => V(-(belly(x + e, z) - belly(x - e, z)) / (2 * e), 1, -(belly(x, z + e) - belly(x, z - e)) / (2 * e)).normalize();

/** the plate round a bay's mouth behind the skin's edge, open inside `hole` */
export const lip = (plan: P2[], hole: P2[]): THREE.BufferGeometry => press((z, x) => ({ p: V(x, belly(x, z), z), n: inward(x, z) }), grow(plan, 0.035).map(([x, z]): P2 => [z, x]), [hole.map(([x, z]): P2 => [z, x])], 0.006, 0.002);
/** The edges of a piece cut from the skin, `t` deep (its joints with other skins inside it left out): dark where they meet the outside, so that no light line shows round a shut door. */
export function rim(skin: THREE.BufferGeometry, t: number, within: (m: THREE.Vector3) => boolean): THREE.BufferGeometry {
  const p = skin.attributes.position as THREE.BufferAttribute, q = skin.attributes.normal as THREE.BufferAttribute, pos: number[] = [], col: number[] = [];
  const id = sameplace(p, 2000), key = (u: number, w: number) => id[u] * p.count + id[w], open = new Map<number, [number, number] | null>();
  for (let i = 0; i < p.count; i += 3) for (const [u, w] of [[i, i + 1], [i + 1, i + 2], [i + 2, i]]) {
    const back = key(w, u);
    if (open.has(back)) open.set(back, null);
    else open.set(key(u, w), [u, w]);
  }
  const at = (i: number, k: number) => [p.getX(i) - q.getX(i) * k, p.getY(i) - q.getY(i) * k, p.getZ(i) - q.getZ(i) * k];
  for (const e of open.values()) {
    if (!e || within(V((p.getX(e[0]) + p.getX(e[1])) / 2, 0, (p.getZ(e[0]) + p.getZ(e[1])) / 2))) continue;
    // (a dark band where the seal is, the pale edge behind it)
    for (const [a, b, c] of [[0, t * 0.45, 0.06], [t * 0.45, t, 1]]) {
      const [u0, w0, u1, w1] = [at(e[0], a), at(e[1], a), at(e[0], b), at(e[1], b)];
      pos.push(...u0, ...u1, ...w0, ...w0, ...u1, ...w1);
      for (let k = 0; k < 18; k++) col.push(c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const o = strip(g);
  o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return o;
}
/** the underside a door is cut from: its height, and the way in from it */
export interface Under { belly: (x: number, z: number) => number; inward: (x: number, z: number) => THREE.Vector3 }
const OWN: Under = { belly, inward };
/** a lining's large triangles cut up, each new corner as high over the skin as its edge's ends: it follows the skin's bends instead of cutting across them */
function drape(g: THREE.BufferGeometry, hinge: THREE.Vector3, on: Under, most = 0.12): THREE.BufferGeometry {
  const s = g.index ? g.toNonIndexed() : g, p = s.attributes.position, n = s.attributes.normal, c = s.attributes.color;
  type C = number[]; // x, height over the skin, z, normal, colour, the skin's own height there
  const over = (x: number, z: number) => on.belly(x + hinge.x, z + hinge.z) - hinge.y;
  const get = (i: number): C => { const o = over(p.getX(i), p.getZ(i)); return [p.getX(i), p.getY(i) - o, p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), c.getX(i), c.getY(i), c.getZ(i), o]; };
  const out: C[] = [], todo: [C, C, C][] = [];
  for (let i = 0; i < p.count; i += 3) todo.push([get(i), get(i + 1), get(i + 2)]);
  while (todo.length) {
    // (cut across the longest edge, as long as one is too long or the skin bends under one)
    const t = todo.pop()!, len = (a: C, b: C) => Math.hypot(a[0] - b[0], a[2] - b[2]), l0 = len(t[0], t[1]), l1 = len(t[1], t[2]), l2 = len(t[2], t[0]), L = Math.max(l0, l1, l2), k = l0 === L ? 0 : l1 === L ? 1 : 2;
    const bends = (a: C, b: C) => { const h = Math.abs(over((a[0] + b[0]) / 2, (a[2] + b[2]) / 2) - (a[9] + b[9]) / 2); return h > 0.004 && h < 0.02; }; // (more is no bend but a step: the skin's edge)
    if (L <= most && (L < 0.03 || !(bends(t[0], t[1]) || bends(t[1], t[2]) || bends(t[2], t[0])))) { out.push(t[0], t[1], t[2]); continue; }
    const a = t[k], b = t[(k + 1) % 3], d = t[(k + 2) % 3], m: C = new Array(10);
    for (let i = 0; i < 9; i++) m[i] = (a[i] + b[i]) / 2;
    m[9] = over(m[0], m[2]);
    todo.push([a, m, d], [m, b, d]);
  }
  const o = new THREE.BufferGeometry(), put = (name: string, k: number) => { const v = new Float32Array(out.length * 3); out.forEach((q, i) => { v[i * 3] = q[k]; v[i * 3 + 1] = k ? q[k + 1] : q[1] + q[9]; v[i * 3 + 2] = q[k + 2]; }); o.setAttribute(name, new THREE.BufferAttribute(v, 3)); };
  put('position', 0);
  put('normal', 3);
  put('color', 6);
  o.setIndex(out.map((_, i) => i));
  return o;
}
/** What a door shows inside: its edges, a floor over all of it, a pressed panel with dishes and a bead round it (`panel` and `dishes` as [z, x]; the geometry is in the door's own frame but for its edges, which are moved there too). */
export function inside(skin: THREE.BufferGeometry, plan: P2[], hinge: THREE.Vector3, face: Face, panel: P2[], dishes: P2[][], on = OWN, bend?: [number, number, number], cells?: P2): THREE.BufferGeometry[] {
  // (lit like the skin they follow, not triangle by triangle)
  const even = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
    const p = g.attributes.position, n = g.attributes.normal, q = new THREE.Vector3();
    // (every corner is shared by some six triangles)
    const known = new Map<number, Map<number, THREE.Vector3>>();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let row = known.get(x);
      if (!row) known.set(x, (row = new Map()));
      let m = row.get(z);
      if (!m) row.set(z, (m = on.inward(x + hinge.x, z + hinge.z)));
      if (q.fromBufferAttribute(n, i).dot(m) > 0.88) n.setXYZ(i, m.x, m.y, m.z);
    }
    return g;
  };
  return [rim(skin, DOOR_T, inPlan(plan)).translate(-hinge.x, -hinge.y, -hinge.z), ...([[press(face, plan.map(([x, z]): P2 => [z, x]), [], 0.0015, 0, bend, cells), 0.9], [press(face, panel, dishes, 0.018, 0, bend, cells), 1], [press(face, panel, [grow(panel, -0.02)], 0.026, 0, bend, cells), 1.05]] as const).map(([g, t]) => even(drape(tint(g, t), hinge, on))), ...dishes.flatMap((o) => dish(face, o).map((g) => even(drape(g, hinge, on))))];
}
/** steps across a bay's mouth, from its far edge back */
export const ACROSS = Array.from({ length: 19 }, (_, i) => 1 - (i + 1) / 20);
/** where a bay's wall stands on the plate round its mouth */
export const foot = (x: number, z: number): P2 => { const n = inward(x, z); return [x + n.x * 0.0145, belly(x, z) + n.y * 0.0145]; };

/** Doors, bays and legs, over what buildGearSet made. */
export function buildGear35(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy leaves out everything on the gear: its belly stays whole)
  if (modelDensity() < 1) return;
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const white = std(0xc3c5c1, 0.45, 0.1), rib = std(0xbfc0ba, 0.55, 0.06, { vertexColors: true });
  const bayMat = std(0xb4b4ae, 0.75, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xe4e7e9, 0.16, 0.95), steel = std(0x7c8182, 0.45, 0.5);
  const dark = std(0x2c2f30, 0.6, 0.3), hose = std(0x141516, 0.7, 0.1), yellow = std(0xb98a1c, 0.55, 0.1);
  const braid = std(0xa9adaf, 0.5, 0.45), black = std(0x1d1f20, 0.55, 0.12), ink = std(0xd2d4d2, 0.6, 0.05), red = std(0xb03a2c, 0.6, 0.05), blue = std(0x3d6fa6, 0.5, 0.1), rust = std(0xa35d2c, 0.7, 0.1), bare1 = std(0xaaa9a1, 0.45, 0.3);
  const put = (to: THREE.Object3D, gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
    return o;
  };
  type Hung = Door & { face: Face; hinge: THREE.Vector3; axis: THREE.Vector3; open: number };
  /** a door cut along `plan`, with its inner panel (outline [z, x], body frame) */
  const make = (plan: P2[], top: number, hinge: THREE.Vector3, axis: THREE.Vector3, open: number, panel: P2[], dishes: P2[][] = [], more: (f: Face) => THREE.BufferGeometry[] = () => []): Hung => {
    const cutOut = opening(v, paint, plan, top), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, belly(x, z), z).sub(hinge), n: inward(x, z) });
    pivot.position.copy(hinge);
    v.body.add(pivot);
    put(pivot, [...inside(cutOut, plan, hinge, face, panel, dishes), ...more(face)], rib).castShadow = false;
    // (the skin itself, its paint as it was)
    const skin = new THREE.Mesh(cutOut.translate(-hinge.x, -hinge.y, -hinge.z), paint);
    skin.castShadow = skin.receiveShadow = true;
    skin.userData.skin = true;
    pivot.add(skin);
    const leg: GearLeg = { pivot, axis: axis.clone().normalize(), retractDeg: -open, hideWhenUp: [], door: true, flush: true }, d = { leg, skin };
    v.gear.push(leg);
    d.leg.pivot.name = 'gear-door';
    return Object.assign(d, { face, hinge, axis: d.leg.axis, open });
  };
  /** a jack from the bay (P, body frame) to Q on a door (body frame, the door shut); it follows the door (gear.ts, doorRod) */
  const link = (d: Hung, P: THREE.Vector3, Q: THREE.Vector3, r: number) => {
    const prof: P2[] = [[0, 0], [r * 0.55, 0], [r * 0.55, 0.36], [r * 1.05, 0.37], [r * 1.12, 0.4], [r, 0.41], [r, 0.93], [r * 0.6, 0.95], [r * 0.6, 1], [0, 1]];
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), dark);
    o.castShadow = true;
    o.userData.rodAt = Q.clone().sub(d.hinge).toArray();
    o.userData.rodTo = P.toArray();
    d.leg.pivot.add(o);
    d.leg.hideWhenUp.push(o);
    doorRod(o, d.leg.pivot, v.gear);
  };
  /** a door's arms: from its middle over its edge to the hinge, at each z; `a` is how far in the foot reaches */
  const arms = (d: Hung, s: number, at: { z: number; edge: number; a: number; r: number }[]) => {
    for (const { z, edge: xe, a, r } of at) {
      const f = (u: number, h: number) => { const q = d.face(z, s * (xe - u)); return q.p.addScaledVector(q.n, h); };
      // (the hinge's line at this z)
      const t = (z - d.hinge.z) / d.axis.z, h = d.axis.clone().multiplyScalar(t);
      put(d.leg.pivot, [limb([f(a, 0.02), f(a * 0.72, 0.034), f(a * 0.42, 0.055), f(a * 0.2, 0.082), h.clone().add(V(-s * 0.012, 0.012, 0)), h], [r * 0.8, r, r * 1.15, r * 1.2, r * 1.1, r], 10), rod(h.clone().add(V(0, 0, -0.032)), h.clone().add(V(0, 0, 0.032)), r * 1.25, r * 1.25, 14), press(d.face, slabZ(z - 0.035, z + 0.035, s * (xe - a - 0.05), s * (xe - a * 0.55)), [], 0.026)], white);
    }
  };

  const legs = v.gear.filter((g) => g.rig);
  // ---------------------------------------------------------------------------
  // the main bays
  // ---------------------------------------------------------------------------
  const Z0 = -0.095, Z1 = 2.46;
  const xi = along([[Z0, 1.65], [0.042, 1.545], [1.411, 1.575], [2.272, 1.6], [2.46, 1.7]]), xo = along([[Z0, 2.0], [0.096, 2.1], [0.867, 2.14], [1.038, 2.06], [1.287, 2.185], [2.176, 2.2], [2.318, 2.105], [2.46, 1.95]]);
  const wi = along([[-0.095, 1.42], [0.0, 1.16], [0.12, 1.04], [0.62, 1.04], [0.8, 1.14], [0.98, 1.47], [2.46, 1.5]]), wo = along([[-0.095, 2.05], [0.096, 2.13], [0.867, 2.165], [1.287, 2.215], [2.46, 2.22]]);
  const top = (x: number, z: number) => Math.min(skinY(x, z, true), skinY(-x, z, true)) - 0.045;
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)];
    const swap = (p: P2[]): P2[] => p.map(([x, z]): P2 => [z, X(x)]);
    const inset = (p: P2[], d: number) => swap(grow(p, -d));
    const h1 = V(X(2.145), -0.045, 0.5), a1 = V(0.05, s * -0.115, s).normalize(), h2 = V(X(2.222), -0.215, 1.75), a2 = V(0.011, s * -0.078, s).normalize();
    const one = make(mirrorPlan(s, FORE), 0.055, h1, a1, 104, inset(FORE, 0.032),
      [round([P(0.16, 1.63), P(0.16, 1.98), P(0.74, 2.05), P(0.93, 2.0), P(1.06, 1.88), P(1.2, 1.74), P(1.28, 1.63)], 0.07)],
      (f) => [0.1, 0.8].flatMap((z) => [press(f, slabZ(z - 0.016, z + 0.016, X(1.6), X(2.06)), [], 0.034)]).map((g) => tint(g, 1.06)));
    one.leg.cycle = true;
    arms(one, s, [{ z: 0.1, edge: 2.1, a: 0.3, r: 0.02 }, { z: 0.8, edge: 2.14, a: 0.16, r: 0.02 }]);
    {
      // its jack, at the front inner corner
      const Q = V(X(1.6), belly(1.6, 0.09) + 0.13, 0.09), f = one.face(0.09, X(1.61));
      put(one.leg.pivot, [...[-0.03, 0.03].map((e) => limb([f.p.clone().addScaledVector(f.n, 0.055).add(V(0, 0, e)), Q.clone().sub(h1).add(V(0, 0, e))], [0.03, 0.022], 10)), rod(Q.clone().sub(h1).add(V(0, 0, -0.045)), Q.clone().sub(h1).add(V(0, 0, 0.045)), 0.014, 0.014, 10)], white);
      link(one, V(X(1.9), -0.06, -0.07), Q, 0.028);
      // the rollers of its up-locks at the inner edge
      put(one.leg.pivot, [0.3, 1.2].flatMap((z) => { const q = one.face(z, X(1.62)), p = q.p.clone().addScaledVector(q.n, 0.085); return [strip(roundBox(0.02, 0.05, 0.05, 0.006).translate(p.x, p.y - 0.01, p.z)), rod(p.clone().add(V(-0.025, 0.015, 0)), p.clone().add(V(0.025, 0.015, 0)), 0.013, 0.013, 10)]; }), white, true);
    }
    const two = make(mirrorPlan(s, AFT), 0.055, h2, a2, 74, inset(AFT, 0.032),
      [round([P(1.52, 1.64), P(1.4, 1.74), P(1.27, 1.86), P(1.22, 1.97), P(1.3, 2.1), P(1.42, 2.13), P(2.02, 2.14), P(2.02, 1.66)], 0.07), round([P(2.14, 1.66), P(2.14, 2.13), P(2.27, 2.04), P(2.31, 1.86), P(2.22, 1.74)], 0.04)],
      (f) => [[1.4, 0.022], [2.08, 0.026]].flatMap(([z, w]) => [tint(press(f, slabZ(z - w / 2, z + w / 2, X(1.63), X(2.15)), [], 0.034), 1.06)]).concat([tint(press(f, slab(1.62, 1.72, Math.min(X(2.05), X(2.11)), Math.max(X(2.05), X(2.11)), 0.004, 1), [], 0.0215), 1.25)]));
    arms(two, s, [{ z: 1.4, edge: 2.19, a: 0.17, r: 0.018 }, { z: 2.08, edge: 2.2, a: 0.2, r: 0.019 }]);
    {
      const Q = V(X(2.0), belly(2.0, 1.58) + 0.1, 1.58), f = two.face(1.58, X(2.0));
      put(two.leg.pivot, [...[-0.026, 0.026].map((e) => limb([f.p.clone().add(V(0, 0.01, e)), Q.clone().sub(h2).add(V(0, 0, e))], [0.036, 0.02], 10)), rod(Q.clone().sub(h2).add(V(0, 0, -0.04)), Q.clone().sub(h2).add(V(0, 0, 0.04)), 0.012, 0.012, 10)], white);
      link(two, V(X(1.98), 0.09, 1.58), Q, 0.024);
    }

    // the bay: over the mouth's edge its walls, inboard over the weapon bay for the wheel, close under the back's skin
    const bay = new Bay(), mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const right = (z: number): P2[] => {
      const a = wi(z), b = wo(z), xa = xi(z), xb = xo(z), fl = Math.min(-0.05 - 0.5 * (a - 1.02), -0.05), r = [0.02, 0.18, 0.34, 0.5, 0.66, 0.82, 0.98].map((t): P2 => { const x = a + (b - a) * t; return [x, top(x, z)]; });
      return [foot(xa, z), [xa - 0.014, Math.max(-0.36, belly(xa, z) + 0.05)], [a, fl], ...r, [b, belly(b, z) + 0.03], foot(xb, z)];
    };
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(2, -1));
    const zs = [Z0, -0.03, 0.042, 0.12, 0.25, 0.4, 0.55, 0.7, 0.8, 0.9, 0.98, 1.1, 1.287, 1.5, 1.75, 2, 2.176, 2.32, Z1];
    bay.add(trough(sec, zs), 0.82);
    for (const z of [Z0, Z1]) bay.add(bulkhead(sec(z), mir(ACROSS.map((t): P2 => { const x = xi(z) + (xo(z) - xi(z)) * t; return foot(x, z); })), z), z < 0.5 ? 0.9 : 0.6);
    const hole: P2[] = [[xo(Z0), Z0], [xi(Z0), Z0], ...[0.042, 0.7, 1.411, 2.272].map((z): P2 => [xi(z), z]), [1.66, 2.36], [1.745, 2.29], [1.866, 2.46], [2.105, 2.305], ...[2.176, 1.287, 1.038, 0.867, 0.096].map((z): P2 => [xo(z), z])];
    bay.add(strip(lip(MOUTH.map(([x, z]): P2 => [X(x), z]), hole.map(([x, z]): P2 => [X(x), z]))), 1.12);
    for (const [z, w, dp, t] of [[0.92, 0.03, 0.045, 0.95], [1.16, 0.016, 0.025, 0.75], [1.42, 0.03, 0.04, 0.9], [1.72, 0.016, 0.025, 0.75], [1.98, 0.03, 0.04, 0.9], [2.22, 0.016, 0.025, 0.75]]) bay.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const bar = (a: [number, number, number], b: [number, number, number], r: number, t: Tint | number = 1.05) => bay.add(rod(V(X(a[0]), a[1], a[2]), V(X(b[0]), b[1], b[2]), r, r, 10), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 26), t);
    const T = (x: number, z: number) => top(x, z) - 0.02;
    // black bundles along the roof and down the outer wall, pale pipes beside them
    for (let k = 0; k < 3; k++) pipe(0.011, 0.1, [2.12 - k * 0.012, -0.02 - k * 0.03, 0.2], [2.12 - k * 0.012, -0.04 - k * 0.03, 0.84], [2.02 - k * 0.02, T(2.0, 1.0) - k * 0.004, 1.02], [1.86, T(1.86, 1.2) - 0.01 - k * 0.024, 1.2 + k * 0.03], [1.9, T(1.9, 1.5) - k * 0.024, 1.5 + k * 0.02], [2.1, T(2.1, 1.75) - 0.01 - k * 0.024, 1.75 + k * 0.02], [2.17, -0.05 - k * 0.03, 2.0], [2.12, -0.1 - k * 0.03, 2.4]);
    pipe(0.009, 1.1, [2.19, -0.12, 1.2], [2.19, -0.12, 1.45], [2.1, T(2.1, 1.6) - 0.02, 1.62], [2.19, -0.12, 1.85], [2.19, -0.14, 2.3]);
    pipe(0.008, 1.1, [1.5, -0.1, 1.0], [1.52, -0.08, 1.4], [1.51, -0.1, 1.9], [1.52, -0.14, 2.42]);
    for (let k = 0; k < 2; k++) pipe(0.01, 0.1, [1.56 - k * 0.02, T(1.56, 1.0) - 0.004, 1.0], [1.55 - k * 0.02, T(1.55, 1.5) - 0.004, 1.5], [1.6 - k * 0.02, T(1.6, 2) - 0.004, 2.0], [1.75 - k * 0.02, T(1.75, 2.3) - 0.02, 2.4]);
    bar([1.8, -0.09, -0.05], [1.8, -0.09, 0.02], 0.02, 0.2);
    // the partition ahead of the leg, the leg's two forks, the drag brace's, the door jacks' lugs, valves
    for (const e of [-0.055, 0.055]) { box(1.838 + e * 0.8, -0.1, 2.245 + e * 0.6, 0.03, 0.2, 0.16, 0.5); box(1.592 + e * 0.8, -0.36, 2.065 + e * 0.6, 0.026, 0.22, 0.12, 0.5); }
    box(2.03, -0.08, 1.077, 0.09, 0.14, 0.12, 0.22, 0.02);
    box(1.98, 0.095, 1.58, 0.07, 0.05, 0.08, 1.1);
    box(1.9, -0.05, -0.075, 0.09, 0.08, 0.05, 1.1);
    for (const [x, y, z, w, h, l, t] of [[1.53, -0.2, 1.62, 0.06, 0.11, 0.17, 1.1], [1.53, -0.24, 1.86, 0.05, 0.08, 0.1, 0.35], [2.17, -0.06, 1.62, 0.06, 0.09, 0.14, 1.1], [1.72, T(1.72, 2.1) - 0.02, 2.1, 0.12, 0.06, 0.16, 1.05], [2.05, T(2.05, 2.25), 2.25, 0.09, 0.05, 0.1, 0.35]] as const) box(x, y, z, w, h, l, t);
    two.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.5, 0.35)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bay
  // ---------------------------------------------------------------------------
  {
    const hA = V(0.354, -0.435, -5.835), hB = V(0.29, -0.69, -4.17), Hm = hA.clone().add(hB).multiplyScalar(0.5), n = hB.clone().sub(hA).normalize();
    for (const s of [-1, 1]) {
      const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)], plan = s > 0 ? NOSE_R : NOSE_L;
      const d = make(plan, -0.3, V(X(Hm.x), Hm.y, Hm.z), V(n.x, s * n.y, s * n.z), 78, grow(plan, -0.03).map(([x, z]): P2 => [z, x]),
        [round([P(-5.76, 0.06), P(-5.76, 0.31), P(-5.21, 0.31), P(-5.21, 0.06)], 0.05), round([P(-5.05, 0.06), P(-5.05, 0.31), P(-4.86, 0.305), P(-4.25, 0.23), P(-4.25, 0.06)], 0.05), round([P(-4.09, 0.06), P(-4.09, 0.23), P(-3.82, 0.225), P(-3.8, 0.06)], 0.04)],
        (f) => [[-5.835, 0.024], [-5.13, 0.018], [-4.17, 0.018]].map(([z, w]) => tint(press(f, slabZ(z - w / 2, z + w / 2, X(0.05), X(along(NOSE_SIDE.map(([a, b]): P2 => [b, a]))(z) - 0.04)), [], 0.036), 1.06)));
      // (the leg's pull keeps them on their way: they hang at its sides)
      arms(d, s, [{ z: -5.13, edge: 0.36, a: 0.14, r: 0.018 }, { z: -4.17, edge: 0.28, a: 0.1, r: 0.017 }]);
      {
        // the big plate at the front, that the jack pulls on
        const z = -5.835, h = d.axis.clone().multiplyScalar((z - d.hinge.z) / d.axis.z), Q = V(X(0.15), -0.4, z), q = Q.clone().sub(d.hinge), f = (x: number, up: number) => { const g = d.face(z, X(x)); return g.p.addScaledVector(g.n, up); };
        const sh = new THREE.Shape([f(0.11, 0.012), f(0.31, 0.012), f(0.33, 0.05), h.clone().add(V(X(0.012), -0.02, 0)), h.clone().add(V(X(0.012), 0.022, 0)), h.clone().add(V(X(-0.04), 0.03, 0)), V(q.x + X(0.045), q.y - 0.012, 0), V(q.x + X(0.022), q.y + 0.026, 0), V(q.x - X(0.022), q.y + 0.022, 0), V(q.x - X(0.026), q.y - 0.02, 0)].map((p) => new THREE.Vector2(p.x, p.y)));
        put(d.leg.pivot, [strip(new THREE.ExtrudeGeometry(sh, { depth: 0.018, bevelEnabled: false }).translate(0, 0, h.z - 0.009)), rod(h.clone().add(V(0, 0, -0.03)), h.clone().add(V(0, 0, 0.03)), 0.021, 0.021, 14), rod(q.clone().add(V(0, 0, -0.03)), q.clone().add(V(0, 0, 0.03)), 0.014, 0.014, 12)], white);
        link(d, V(-X(0.27), -0.17, z + (s > 0 ? -0.03 : -0.075)), Q.clone().add(V(0, 0, s > 0 ? -0.02 : -0.03)), s > 0 ? 0.022 : 0.026);
        // what lies on the doors: boxes, leads and the towing chart
        const lay = (a: number, b: number, x0: number, x1: number, up: number, t: number) => tint(press(d.face, slab(a, b, Math.min(X(x0), X(x1)), Math.max(X(x0), X(x1)), 0.006, 1), [], up), t);
        put(d.leg.pivot, s < 0 ? [lay(-5.68, -5.36, 0.2, 0.25, 0.045, 1.1), lay(-4.92, -4.68, 0.13, 0.23, 0.05, 1.1), lay(-4.1, -4.02, 0.12, 0.16, 0.02, 0.3)] : [lay(-4.92, -4.87, 0.09, 0.12, 0.0125, 0.25), lay(-4.82, -4.72, 0.07, 0.13, 0.0125, 0.3)], rib, true);
        if (s < 0) put(d.leg.pivot, [0, 1, 2].map((k) => tube([-5.7, -5.4, -5.1, -4.95, -4.68, -4.4, -4.05].map((zz, i) => { const g = d.face(zz, X(0.17 - k * 0.016 + (i === 3 || i === 4 ? 0 : 0.012 * (i % 2)))); return g.p.addScaledVector(g.n, 0.032); }), 0.006, 6, 40)), hose, true);
      }
    }

    const bay = new Bay(), Za = -5.956, Zb = -3.745, W = 0.383, roofY = along([[-5.956, -0.052], [-5.35, -0.052], [-5.06, -0.186], [-3.5, -0.186]]);
    const side = along([[-5.956, 0.31], [-5.86, 0.358], [-4.93, 0.358], [-4.8, 0.342], [-4.6, 0.329], [-4.4, 0.31], [-4.2, 0.279], [-3.8, 0.279], [-3.745, 0.27]]);
    const sec = (z: number): P2[] => { const a = side(z), y = belly(a, z), r = roofY(z); return [[-foot(a, z)[0], foot(a, z)[1]], [-W, y + 0.05], [-W, r - 0.02], [-W + 0.02, r], [0, r], [W - 0.02, r], [W, r - 0.02], [W, y + 0.05], foot(a, z)]; };
    const zs = [Za, -5.86, -5.6, -5.35, -5.2, -5.06, -4.93, -4.8, -4.6, -4.4, -4.2, -4, -3.8, Zb];
    bay.add(trough(sec, zs), 0.8);
    for (const z of [Za, Zb]) bay.add(bulkhead(sec(z), [...ACROSS.map((t) => t * 2 - 1)].map((t): P2 => [side(z) * t, belly(side(z) * t, z) + 0.0145]), z), 0.85);
    bay.add(strip(lip([...NOSE_R.slice(0, -1), ...NOSE_L.slice(0, -1)], [...zs.map((z): P2 => [side(z), z]), ...[...zs].reverse().map((z): P2 => [-side(z), z])])), 1.12);
    const box = (x: number, y: number, z: number, a: number, h: number, l: number, t: Tint | number = 1.1) => bay.add(roundBox(a, h, l, Math.min(0.008, a * 0.3, h * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 6, 26), t);
    // the grid of ribs over the roof and the walls
    const ribs = (x: number, y: number, z: number, a: number, h: number, l: number) => bay.add(new THREE.BoxGeometry(a, h, l).translate(x, y, z), 0.7);
    for (let z = -5.86; z < -3.8; z += 0.128) {
      const r = roofY(z);
      ribs(0, r - 0.008, z, W * 2 - 0.03, 0.016, 0.006);
      for (const x of [-1, 1]) { const y = belly(side(z), z) + 0.06; ribs(x * (W - 0.008), (r + y) / 2, z, 0.016, r - y, 0.006); }
    }
    for (const x of [-0.32, -0.2, -0.08, 0.04, 0.16, 0.28]) for (const [a, b] of [[-5.95, -5.35], [-5.35, -5.06], [-5.06, -3.76]]) { const l = Math.hypot(b - a, roofY(b) - roofY(a)); bay.add(new THREE.BoxGeometry(0.006, 0.016, l).rotateX(-Math.atan2(roofY(b) - roofY(a), b - a)).translate(x, (roofY(a) + roofY(b)) / 2 - 0.008, (a + b) / 2), 0.7); }
    for (const s of [-1, 1]) for (const y of [-0.28, -0.42]) for (const [a, b] of [[-5.95, -5.0], [-5.0, -3.76]]) ribs(s * (W - 0.008), y, (a + b) / 2, 0.016, 0.006, b - a);
    // on the left wall and roof: electronics in white boxes, the corrugated air pipe that runs aft, two green bottles
    box(-0.32, -0.2, -5.52, 0.1, 0.14, 0.37);
    box(-0.33, -0.33, -4.66, 0.09, 0.2, 0.31);
    const green: Tint = [0.1, 0.42, 0.14], buff: Tint = [0.78, 0.68, 0.5];
    for (const y of [-0.27, -0.37]) bay.add(rod(V(-0.32, y, -4.34), V(-0.32, y, -4.1), 0.037, 0.037, 16), green);
    pipe(0.028, 0.16, [-0.24, -0.1, -5.42], [-0.22, -0.11, -5.3], [-0.12, -0.16, -5.1], [-0.115, -0.215, -5.0]);
    pipe(0.026, buff, [-0.115, -0.215, -5.03], [-0.115, -0.22, -4.6], [-0.12, -0.22, -4.2], [-0.115, -0.225, -3.8]);
    for (const z of [-4.8, -4.6, -4.2]) bay.add(rod(V(-0.115, -0.22, z - 0.012), V(-0.115, -0.22, z + 0.012), 0.032, 0.032, 14), 0.9);
    for (let k = 0; k < 3; k++) pipe(0.011, 0.1, [-0.25 + k * 0.02, -0.08, -5.94], [-0.17 + k * 0.02, -0.085, -5.7], [-0.13 + k * 0.02, -0.09, -5.4], [-0.05 - k * 0.022, -0.17, -5.12], [-0.05 - k * 0.022, -0.215, -4.95], [-0.05 - k * 0.022, -0.215, -4.3], [-0.04 - k * 0.02, -0.215, -3.8]);
    // on the right: the leg's brace fitting, valves, the long white box of the ladder's bay
    box(0.34, -0.36, -4.45, 0.07, 0.28, 1.0, 1.05);
    box(0.3, -0.15, -5.62, 0.11, 0.09, 0.2);
    box(0.33, -0.15, -5.8, 0.06, 0.07, 0.11, 0.9);
    for (let k = 0; k < 3; k++) pipe(0.009, 0.1, [0.3, -0.12, -5.5], [0.24 - k * 0.02, -0.09, -5.35], [0.07 + k * 0.03, -0.12 - k * 0.012, -5.22], [0.06 + k * 0.03, -0.2, -5.0], [0.05 + k * 0.03, -0.215, -4.5], [0.06 + k * 0.03, -0.215, -3.8]);
    box(0.33, -0.55, -4.723, 0.07, 0.12, 0.12, 0.35);
    for (const s of [-1, 1]) { box(s * 0.335, -0.65, -3.996, 0.07, 0.13, 0.15, 1.1); box(s * 0.27, -0.13, -5.89, 0.05, 0.09, 0.05, 1.1); }
    // the hoses that go down to the steering
    pipe(0.019, 0.1, [0.03, -0.2, -3.86], [0.03, -0.4, -3.87], [0.035, -0.6, -3.9], [0.04, -0.7, -3.96]);
    pipe(0.019, 0.1, [0.08, -0.2, -3.86], [0.08, -0.4, -3.87], [0.075, -0.6, -3.9], [0.07, -0.7, -3.96]);
    legs.find((g) => Math.abs(g.rig!.hinge.x) < 0.1)!.hideWhenUp.length = 0;
    v.gear.filter((g) => g.door).at(-1)!.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.8, -0.08)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the legs
  // ---------------------------------------------------------------------------
  for (const leg of legs) {
    const r = leg.rig!, H = r.hinge.clone(), s = Math.sign(H.x), M = s ? MAIN : NOSE;
    for (const w of r.wheels) w.clear();
    const { low } = bare(v, leg);
    low.clear();
    leg.twist = leg.inboard = 0;
    r.stow = 0;
    const pin = V(...(M.pin as unknown as [number, number, number])), axis = s ? V(...MAIN.axis).normalize() : V(1, 0, 0), back = new THREE.Quaternion().setFromAxisAngle(axis, -M.swing * D2R);
    /** a direction folded (the jet's right side) to one with the leg down, in the leg's frame */
    const turn = (d: THREE.Vector3) => { const q = d.clone().applyQuaternion(back); if (s < 0) q.x = -q.x; return q; };
    const dir = turn(V(...(M.down as unknown as [number, number, number])).normalize()), lift = dir.clone().multiplyScalar(-M.stroke);
    /** a point folded to one with the leg down; what slides stands higher by the shock's travel, with the jet's weight on it */
    const U = (p: THREE.Vector3) => turn(p.clone().sub(pin)), D = (p: THREE.Vector3) => U(p).add(lift);
    const down = (g: THREE.BufferGeometry, slides = false) => { const o = strip(g).translate(-pin.x, -pin.y, -pin.z).applyQuaternion(back), m = s < 0 ? strip(mirror(o)) : o; return slides ? m.translate(lift.x, lift.y, lift.z) : m; };
    const fix = (gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => put(leg.pivot, gs.map((g) => down(g)), m, detail), slide = (gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => put(low, gs.map((g) => down(g, true)), m, detail);
    leg.axis.copy(axis);
    if (s < 0) leg.axis.set(axis.x, -axis.y, -axis.z);
    leg.retractDeg = M.swing;
    r.dir.copy(dir);
    r.extend = M.stroke;
    const brace = (kind: 'fold' | 'jack', m1: THREE.Object3D, m2: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) => {
      r.braces.push({ kind, m1, m2, p, q, l1, l2, pole });
      leg.hideWhenUp.push(m1, m2);
    };
    /** something drawn `l` long up y, for a part that is stretched to its length */
    const unit = (g: THREE.BufferGeometry, l: number) => strip(g.scale(1, 1 / l, 1));
    const lz = (p: P2[], l: number) => unit(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 20), l);
    /** a torque link, `l` long up y: a flat fork that narrows to its joint, with a round hole */
    const fork = (l: number, w0: number, w1: number, hole: number) => {
      const c = new THREE.Shape([[-w0, 0], [w0, 0], [w1 * 1.1, l * 0.62], [w1, l], [-w1, l], [-w1 * 1.1, l * 0.62]].map(([x, y]) => new THREE.Vector2(x, y)));
      c.holes.push(new THREE.Path().absarc(0, l * 0.24, hole, 0, Math.PI * 2, true) as THREE.Path);
      return [unit(new THREE.ExtrudeGeometry(c, { depth: 0.022, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 12 }).translate(0, 0, -0.011), l), ...[-1, 1].map((e) => unit(limb([V(e * w0, 0, 0), V(e * w1 * 1.05, l * 0.6, 0), V(e * w1 * 0.7, l, 0)], [0.021, 0.014, 0.014], 8), l)), unit(new THREE.CylinderGeometry(0.02, 0.02, w0 * 2 + 0.02, 14).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(0.017, 0.017, w1 * 2 + 0.03, 14).rotateZ(Math.PI / 2).translate(0, l, 0), l)];
    };

    if (s) {
      const a = V(...MAIN.axle).normalize(), hub = V(...MAIN.hub), d = V(...MAIN.down).normalize();
      /** on the leg's line at z */
      const on = (z: number) => V(...MAIN.at).addScaledVector(d, (z - MAIN.at[2]) / d.z);
      const ring = (z0: number, z1: number, q: number, seg = 28) => rod(on(z0), on(z1), q, q, seg);
      const lie = new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), d);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, e = 0.01) => strip(roundBox(w, h, l, Math.min(e, w * 0.3, h * 0.3, l * 0.3)).applyQuaternion(lie).translate(p.x, p.y, p.z));
      const E1 = V(...MAIN.pin), E2 = V(1.592, -0.447, 2.065), Q = V(1.766, -0.252, 1.313);
      const eye = (p: THREE.Vector3, h: number, q: number) => rod(p.clone().addScaledVector(axis, -h), p.clone().addScaledVector(axis, h), q, q, 24);

      // --- the head: two arms from the cylinder to the two eyes on the pin's line, a strut between them
      fix([
        eye(E1, 0.052, 0.075), eye(E2, 0.05, 0.062), limb([E1, V(1.812, -0.178, 2.1), V(1.79, -0.19, 1.95), on(1.78)], [0.066, 0.058, 0.066, 0.086], 20), limb([E2, V(1.6, -0.4, 1.98), V(1.655, -0.31, 1.83), on(1.66)], [0.055, 0.05, 0.055, 0.07], 18), limb([V(1.79, -0.2, 2.06), V(1.7, -0.32, 2.02), V(1.61, -0.42, 1.98)], [0.036, 0.024, 0.036], 12),
        // the cylinder with its rings, the swivelling collar with the brace's lug, the lower bearing
        rod(on(1.84), on(1.76), 0.072, 0.086, 28), ring(1.78, 1.18, 0.0855), ring(1.785, 1.765, 0.091), ring(1.655, 1.635, 0.0905), ring(1.425, 1.41, 0.0905), ring(1.37, 1.205, 0.099), ring(1.362, 1.338, 0.105), ring(1.236, 1.212, 0.105),
        ring(1.2, 1.18, 0.09), ring(1.11, 1.07, 0.087), ring(1.075, 0.9, 0.08), ring(1.0, 0.985, 0.0845), ring(0.915, 0.885, 0.0905),
        ...[-0.036, 0.036].map((e) => limb([on(1.313 + e).add(V(0.05, 0, 0)), Q.clone().addScaledVector(d, -e)], [0.052, 0.034], 12)), rod(Q.clone().addScaledVector(d, -0.056), Q.clone().addScaledVector(d, 0.056), 0.02, 0.02, 14),
        ...[0, 1, 2, 3, 4, 5].flatMap((k) => { const t = (k / 6) * Math.PI * 2, o = V(Math.cos(t) * 0.104, Math.sin(t) * 0.104, 0).applyQuaternion(lie); return [1.378, 1.197].map((z) => rod(on(z).add(o), on(z - 0.014).add(o), 0.0085, 0.0085, 8)); }),
        // the filling stub inboard, the fork of the links
        rod(on(1.53), on(1.53).add(V(-0.13, 0.02, 0)), 0.036, 0.036, 18), ...[-0.032, 0.032].map((e) => limb([on(0.92).add(V(0.03, -0.04, 0)), V(1.628, -0.302, 0.905).addScaledVector(a, e)], [0.05, 0.026], 12)), rod(V(1.628, -0.302, 0.905).addScaledVector(a, -0.05), V(1.628, -0.302, 0.905).addScaledVector(a, 0.05), 0.015, 0.015, 12),
        rod(on(0.93).add(V(-0.05, 0.04, 0)), V(1.472, -0.16, 0.925), 0.02, 0.018, 12),
        block(on(1.7).add(V(0.1, -0.02, 0)), 0.05, 0.06, 0.1), block(on(1.12).add(V(0.05, -0.085, 0)), 0.07, 0.04, 0.09),
      ], white);
      fix([eye(E1, 0.06, 0.05), eye(E2, 0.058, 0.04), rod(on(1.53).add(V(-0.128, 0.02, 0)), on(1.53).add(V(-0.133, 0.0205, 0)), 0.03, 0.03, 16), ring(1.178, 1.17, 0.0885), ring(1.126, 1.118, 0.0885),
        // the electronics box
        block(V(1.835, -0.318, 1.79), 0.12, 0.11, 0.17, 0.014), block(V(1.86, -0.33, 1.69), 0.05, 0.05, 0.05)], dark);
      fix([rod(V(1.476, -0.163, 0.925), V(1.452, -0.137, 0.925), 0.021, 0.021, 12)], yellow);
      {
        /** round the cylinder: the way the data plate looks, and `t` radians on from there */
        const f0 = V(0, 0, -1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().negate())), f1 = d.clone().cross(f0).normalize();
        const about = (t: number) => f0.clone().multiplyScalar(Math.cos(t)).addScaledVector(f1, Math.sin(t)), by = (z: number, t: number, q: number) => on(z).addScaledVector(about(t), q);
        // the data plate with its red heading, a smaller one beside the box
        const tag = label(on(1.435), on(1.605), 0.0856, 1.25, f0, 11), tag2 = label(on(1.24), on(1.33), 0.0992, 0.7, about(0.5), 4);
        fix([tag.sheet], black, true);
        fix([tag.print, tag2.print], ink, true);
        fix([label(on(1.607), on(1.637), 0.0856, 1.25, f0, 1).sheet], red, true);
        // bare metal clamps, the collar's two hinge pins, the bolts round the lower bearing
        fix([band(on(1.78), on(1.18), 0.13, 0.0858, 0.018, about(2)), ring(1.402, 1.38, 0.0925), ring(1.166, 1.13, 0.0905), band(on(1.075), on(0.9), 0.24, 0.0805, 0.016, about(2.2)), ring(0.985, 0.978, 0.0855),
          ...[1.55, -2.5].map((t) => rod(by(1.385, t, 0.118), by(1.19, t, 0.118), 0.0105, 0.0105, 12)), ...[1.55, -2.5].map((t) => rod(by(1.392, t, 0.118), by(1.385, t, 0.118), 0.015, 0.015, 6)), flange(on(0.884), on(0), 0.0895, 0.004, 14).heads], steel, true);
        fix([1.55, -2.5].flatMap((t) => [1.35, 1.225].map((z) => rod(by(z + 0.017, t, 0.11), by(z - 0.017, t, 0.11), 0.021, 0.021, 14))), white);
        // the box's cover: a plate, its screws
        fix([strip(roundBox(0.1, 0.006, 0.135, 0.003).applyQuaternion(lie).translate(1.835, -0.375, 1.79))], black);
        fix([-1, 1].flatMap((e) => [-0.055, 0, 0.055].map((z) => rod(V(1.835 + e * 0.041, -0.377, 1.79 + z), V(1.835 + e * 0.041, -0.381, 1.79 + z), 0.0045, 0.0045, 6))), steel, true);
        // braided silver hoses down the leg from the box and the bay, with blue-ringed plugs; a thin steel pipe beside them
        const lines = [
          pipe([V(1.8, -0.31, 1.7), V(1.77, -0.315, 1.55), V(1.735, -0.33, 1.42), V(1.71, -0.335, 1.3), V(1.66, -0.33, 1.15), V(1.645, -0.33, 1.0)], 0.0105, 40),
          pipe([V(1.82, -0.33, 1.7), V(1.79, -0.335, 1.55), V(1.76, -0.345, 1.42), V(1.735, -0.35, 1.28), V(1.69, -0.345, 1.12), V(1.665, -0.34, 1.0)], 0.0085, 40),
          pipe([V(1.84, -0.31, 1.87), V(1.86, -0.3, 1.98), V(1.88, -0.26, 2.1), V(1.87, -0.2, 2.2)], 0.013, 24),
          pipe([V(1.81, -0.32, 1.87), V(1.81, -0.34, 1.98), V(1.78, -0.33, 2.08), V(1.74, -0.24, 2.18)], 0.012, 24),
        ];
        fix(lines.map((h) => h.hose), braid, true);
        fix([...lines.slice(0, 2).map((h) => h.ends), ...lines.slice(2).map((h) => h.ends)], black, true);
        fix([tube([V(1.62, -0.31, 1.6), V(1.64, -0.33, 1.4), V(1.63, -0.335, 1.2), V(1.6, -0.32, 1.02)], 0.0055, 6, 24), tube([V(1.603, -0.3, 1.6), V(1.62, -0.322, 1.4), V(1.61, -0.328, 1.2), V(1.585, -0.31, 1.02)], 0.0045, 6, 24)], steel, true);
        fix([[1.71, -0.335, 1.3, 1.66, -0.33, 1.15], [1.735, -0.35, 1.28, 1.69, -0.345, 1.12]].flatMap(([x, y, z, u, v1, w]) => { const p = V(x, y, z), q = V(u, v1, w); return [0.12, 0.62].map((k) => rod(p.clone().lerp(q, k), p.clone().lerp(q, k + 0.09), 0.0145, 0.0145, 12)); }), blue, true);
        fix([[1.71, -0.335, 1.3, 1.66, -0.33, 1.15], [1.735, -0.35, 1.28, 1.69, -0.345, 1.12]].flatMap(([x, y, z, u, v1, w]) => { const p = V(x, y, z), q = V(u, v1, w); return [rod(p.clone().lerp(q, 0.22), p.clone().lerp(q, 0.6), 0.0125, 0.0125, 12)]; }), bare1, true);
        // the brakes' three black hoses, from there to the links
        fix([0, 1, 2].map((k) => tube([V(1.7 + k * 0.012, -0.335 - k * 0.004, 1.18), V(1.72 - k * 0.012, -0.36, 1.05 + k * 0.01), V(1.675 + k * 0.008, -0.345, 0.93)], 0.0095, 6, 16)), hose, true);
      }

      // --- the sliding strut, the foot with its axle, the brake
      slide([rod(on(1.15), on(0.45), 0.066, 0.066, 28)], chrome);
      const A0 = hub.clone().addScaledVector(a, -0.29), at = (h: number) => hub.clone().addScaledVector(a, h);
      slide([
        limb([on(0.52), on(0.46), on(0.4), on(0.325)], [0.074, 0.088, 0.09, 0.078], 26), rod(on(0.33), on(0.315), 0.05, 0.05, 20), rod(A0, at(-0.13), 0.062, 0.058, 24), rod(at(-0.13), at(0.05), 0.042, 0.038, 20),
        ...[-0.03, 0.03].map((e) => limb([on(0.43).add(V(0.05, -0.02, 0)), V(1.574, -0.302, 0.425).addScaledVector(a, e)], [0.045, 0.026], 12)), rod(V(1.574, -0.302, 0.425).addScaledVector(a, -0.052), V(1.574, -0.302, 0.425).addScaledVector(a, 0.052), 0.016, 0.016, 12),
        limb([on(0.4).add(V(0.0, -0.08, 0)), on(0.4).add(V(0.0, -0.14, 0.01))], [0.022, 0.012], 10),
      ], white);
      {
        // the brake: its discs, the cast carrier like a star with a big bare metal piston on every arm, the pipe round them, the hoses to it
        const b = brake({ c: hub, to: a.clone().negate(), up: d.clone().negate(), x: 0.158, reach: 0.062, pistons: [-90, -18, 54, 126, 198], r: 0.128, q: 0.037, disc: 0.194 });
        slide([b.discs], dark);
        slide([b.cast], bare1);
        slide([b.caps], steel);
        slide([b.pipe], hose, true);
        // the blue plug on the end of the foot, the clamp above it, the ring the jet is tied down by beside the links' lug
        slide([rod(A0, A0.clone().addScaledVector(a, -0.004), 0.034, 0.034, 28)], blue, true);
        slide([rod(A0.clone().addScaledVector(a, 0.012), A0, 0.0635, 0.058, 28), band(on(0.6), on(0.3), 0.36, 0.0905, 0.014, a.clone().negate())], bare1, true);
        const E = V(1.574, -0.302, 0.425), n1 = a.clone().cross(d).normalize(), c = E.clone().addScaledVector(a, -0.098);
        slide([strip(new THREE.TorusGeometry(0.029, 0.007, 8, 24).applyMatrix4(new THREE.Matrix4().makeBasis(a, d, n1)).translate(c.x, c.y, c.z)), rod(E.clone().addScaledVector(a, -0.052), E.clone().addScaledVector(a, -0.07), 0.0125, 0.0125, 12)], white, true);
        const line = [-1, 0, 1].map((k) => pipe([E.clone().addScaledVector(a, k * 0.021).addScaledVector(n1, -0.03), E.clone().addScaledVector(a, k * 0.021).addScaledVector(d, 0.07).addScaledVector(n1, -0.025), hub.clone().addScaledVector(a, -0.235 + k * 0.012).addScaledVector(d, 0.02 + k * 0.03).addScaledVector(n1, -0.128)], 0.0085, 20));
        slide(line.map((h) => h.hose), hose, true);
        slide(line.map((h) => h.ends), steel, true);
      }
      const w = r.wheels[0];
      w.position.copy(D(hub));
      low.add(w);
      wheel(w, WHEELS.main.r, WHEELS.main.w, s, true);

      // --- the torque links with the brakes' four hoses along their outer side
      {
        const ua = V(1.628, -0.302, 0.905), kn = V(1.736, -0.32, 0.62), lb = V(1.574, -0.302, 0.425), l1 = ua.distanceTo(kn), l2 = kn.distanceTo(lb) + 0.002;
        const u = put(leg.pivot, fork(l1, 0.052, 0.02, 0.026), white), l = put(leg.pivot, fork(l2, 0.052, 0.02, 0.026), white);
        const pole = turn(V(1, -0.17, 0.25)).normalize();
        // (turned so that the hoses lie on their outer side)
        r.links = { upper: u, lower: l, a: U(ua), b: D(lb), l1, l2, pole, across: dir.clone().cross(pole).normalize() };
        for (const [m, q] of [[u, l1], [l, l2]] as [THREE.Object3D, number][]) put(m, [-0.023, 0, 0.023].flatMap((x) => [...[0, 1].map((k) => unit(new THREE.SphereGeometry(0.0095, 8, 6).translate(x, q * k, 0.034), q)), unit(tube([V(x, 0, 0.034), V(x, q * 0.5, 0.04), V(x, q * 1.0, 0.034)], 0.0095, 7, 14), q)]), hose, true);
        // (the white block that holds them at the joint, its edges rusty; the bolts of the joint)
        put(u, [unit(roundBox(0.088, 0.03, 0.036, 0.004).translate(0, l1 * 0.9, 0.034), l1)], white, true);
        put(u, [-1, 1].map((e) => unit(roundBox(0.09, 0.0055, 0.038, 0.002).translate(0, l1 * 0.9 + e * 0.0165, 0.034), l1)), rust, true);
        put(u, [...[-1, 1].map((e) => unit(rod(V(e * 0.036, l1, 0), V(e * 0.045, l1, 0), 0.012, 0.012, 6), l1)), ...[-1, 1].map((e) => unit(rod(V(e * 0.063, 0, 0), V(e * 0.072, 0, 0), 0.013, 0.013, 6), l1))], steel, true);
      }

      // --- the drag brace: a channelled beam from the bay's outer wall, a rod to the collar; the spring and the lock's link on the beam
      {
        const mx = (p: THREE.Vector3) => (s < 0 ? V(-p.x, p.y, p.z) : p), p = mx(V(2.0125, -0.145, 1.077)), q = U(Q), l1 = 0.862, l2 = 0.646;
        const beam = [-1, 1].map((e) => unit(new THREE.ExtrudeGeometry(new THREE.Shape(([[-0.026, 0], [-0.045, 0.06], [-0.045, l1 - 0.08], [-0.03, l1], [0.03, l1], [0.045, l1 - 0.08], [0.036, 0.06], [0.026, 0]] as P2[]).map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.009, bevelEnabled: false }).rotateY(Math.PI / 2).translate(e * 0.027 - 0.0045, 0, 0), l1));
        const up1 = put(v.body, [...beam, unit(new THREE.BoxGeometry(0.05, l1 - 0.12, 0.012).translate(0, l1 / 2, 0.012), l1), ...[0, l1].map((y) => unit(new THREE.CylinderGeometry(0.04, 0.04, 0.074, 18).rotateZ(Math.PI / 2).translate(0, y, 0), l1)),
          // (the lock's link lies along it)
          unit(rod(V(0.055, 0.06, 0.012), V(0.055, 0.36, 0.05), 0.0085, 0.0085, 10), l1), unit(roundBox(0.03, 0.06, 0.05, 0.008).translate(0.045, 0.37, 0.04), l1)], white);
        put(up1, [unit(new THREE.CylinderGeometry(0.046, 0.046, 0.05, 18).rotateZ(Math.PI / 2), l1), unit(new THREE.CylinderGeometry(0.018, 0.018, 0.084, 14).rotateZ(Math.PI / 2).translate(0, l1, 0), l1)], dark);
        const coil: THREE.Vector3[] = [], n = 9;
        for (let i = 0; i <= n * 10; i++) { const t = (i / 10) * Math.PI * 2; coil.push(V(-0.06 + Math.cos(t) * 0.024, l1 - 0.28 + (i / (n * 10)) * 0.17, Math.sin(t) * 0.024)); }
        put(up1, [unit(tube(coil, 0.0055, 6, n * 12), l1), unit(rod(V(-0.06, l1 - 0.32, 0), V(-0.06, l1 - 0.06, 0), 0.01, 0.01, 10), l1), ...[l1 - 0.29, l1 - 0.1].map((y) => unit(rod(V(-0.06, y, 0), V(-0.06, y + 0.012, 0), 0.031, 0.031, 18), l1))], steel, true);
        put(up1, [unit(tube([V(-0.05, 0.05, 0.02), V(-0.056, 0.25, 0.03), V(-0.05, 0.45, 0.025), V(-0.055, l1 - 0.3, 0)], 0.0065, 6, 20), l1)], hose, true);
        const lo = put(v.body, [lz([[0.001, 0.02], [0.03, 0.03], [0.026, 0.07], [0.0225, 0.1], [0.0225, l2 - 0.1], [0.028, l2 - 0.06], [0.03, l2 - 0.02], [0.001, l2 - 0.01]], l2), ...[0, l2].map((y) => unit(new THREE.CylinderGeometry(0.031, 0.031, 0.046, 18).rotateZ(Math.PI / 2).translate(0, y, 0), l2))], white);
        const tag = label(V(0, l2 * 0.36, 0), V(0, l2 * 0.56, 0), 0.0226, 2.4, V(1, 0, 0), 6);
        put(lo, [unit(tag.sheet, l2)], black, true);
        put(lo, [unit(tag.print, l2)], ink, true);
        put(lo, [0.14, 0.86].map((k) => unit(band(V(0, 0, 0), V(0, l2, 0), k, 0.0235, 0.012, V(0, 0, 1)), l2)), steel, true);
        brace('fold', up1, lo, p, q, l1, l2, V(0, 0.25, 1));
      }
    } else {
      const d = V(...NOSE.down).normalize(), aft = V(0, d.z, -d.y), on = (t: number, x = 0, h = 0) => V(x, -0.65, -3.996).addScaledVector(d, t).addScaledVector(aft, h);
      // (`aft`: the side of the leg that looks back when it stands, down when it lies)
      const lie = new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), d), hub = V(...NOSE.hub);
      const block = (p: THREE.Vector3, w: number, h: number, l: number, e = 0.01) => strip(roundBox(w, h, l, Math.min(e, w * 0.3, h * 0.3, l * 0.3)).applyQuaternion(lie).translate(p.x, p.y, p.z));
      const Q = V(0.096, -0.486, -4.35);
      fix([
        // the trunnion: two arms spread to the pins, a bar across behind them
        ...[-1, 1].flatMap((e) => [rod(V(e * 0.2, -0.65, -3.996), V(e * 0.283, -0.65, -3.996), 0.047, 0.047, 24), limb([V(e * 0.245, -0.648, -4.0), V(e * 0.17, -0.625, -4.1), on(0.3, e * 0.055)], [0.043, 0.03, 0.042], 14), limb([V(e * 0.235, -0.645, -4.01), on(0.06, e * 0.14), on(0.08, e * 0.05)], [0.036, 0.026, 0.036], 14)]),
        // the barrel, the steering drum round it with its bolts, the lower bearing
        rod(on(-0.005), on(0.62), 0.067, 0.072, 28), rod(on(0.1), on(0.12), 0.0735, 0.0735, 28), rod(on(0.3), on(0.32), 0.076, 0.076, 28), rod(on(0.475), on(0.5), 0.092, 0.098, 28), rod(on(0.5), on(0.575), 0.104, 0.104, 32), rod(on(0.585), on(0.61), 0.095, 0.095, 30), rod(on(0.61), on(0.665), 0.085, 0.085, 28), rod(on(0.665), on(0.685), 0.093, 0.093, 28), rod(on(0.685), on(0.71), 0.066, 0.064, 24),
        ...Array.from({ length: 10 }, (_, k) => { const t = (k / 10) * Math.PI * 2; return rod(on(0.665, Math.cos(t) * 0.083, Math.sin(t) * 0.083), on(0.7, Math.cos(t) * 0.083, Math.sin(t) * 0.083), 0.0085, 0.0085, 8); }),
        // the steering motor behind the barrel on the left, with its gear case and valves
        rod(on(0.59, -0.075, 0.12), on(0.42, -0.075, 0.12), 0.066, 0.064, 26), rod(on(0.42, -0.075, 0.12), on(0.26, -0.075, 0.12), 0.05, 0.046, 24), rod(on(0.26, -0.075, 0.12), on(0.24, -0.075, 0.12), 0.034, 0.034, 18), rod(on(0.5, -0.075, 0.12), on(0.485, -0.075, 0.12), 0.071, 0.071, 26), rod(on(0.6, -0.075, 0.12), on(0.59, -0.075, 0.12), 0.05, 0.05, 20),
        limb([on(0.54, -0.02, 0.05), on(0.54, -0.06, 0.1)], [0.07, 0.06], 16), rod(on(0.42, -0.02, 0.1), on(0.3, -0.02, 0.1), 0.026, 0.026, 16), rod(on(0.38, -0.135, 0.1), on(0.38, -0.17, 0.09), 0.027, 0.024, 16), block(on(0.35, 0.04, 0.095), 0.06, 0.05, 0.1), rod(on(0.36, 0.075, 0.08), on(0.28, 0.075, 0.08), 0.017, 0.017, 12), block(on(0.46, 0.09, 0.05), 0.045, 0.05, 0.07),
        // the brace's lug, slanting up to the right, with its nut
        limb([on(0.36, 0.02, -0.02), Q], [0.052, 0.036], 16), rod(Q.clone().add(V(-0.02, 0.012, -0.03)), Q.clone().add(V(0.02, -0.012, 0.03)), 0.026, 0.026, 16),
        // the lamp's bracket and box
        block(on(0.215, -0.055, -0.085), 0.05, 0.05, 0.06), block(on(0.215, -0.055, -0.158), 0.145, 0.105, 0.135, 0.012),
        // the fork of the links
        ...[-1, 1].map((e) => limb([on(0.6, e * 0.045, 0.06), V(e * 0.052, -0.626, -4.628)], [0.032, 0.023], 12)), rod(V(-0.066, -0.626, -4.628), V(0.066, -0.626, -4.628), 0.014, 0.014, 12),
      ], white);
      fix([rod(on(-0.17), on(0), 0.056, 0.058, 26), rod(on(-0.215), on(-0.17), 0.028, 0.028, 6), rod(on(-0.235), on(-0.215), 0.016, 0.016, 10), rod(on(0.16, 0.093, 0.02), on(-0.12, 0.093, 0.02), 0.034, 0.034, 20), rod(on(-0.12, 0.093, 0.02), on(-0.145, 0.093, 0.02), 0.024, 0.024, 16), ...[-1, 1].map((e) => rod(V(e * 0.283, -0.65, -3.996), V(e * 0.297, -0.65, -3.996), 0.036, 0.036, 20))], steel);
      // the lamp's glass looks ahead
      {
        const p = on(0.215, -0.055, -0.209), n = aft.clone().negate();
        fix([rod(p, p.clone().addScaledVector(n, 0.002), 0.06, 0.06, 28)], dark);
        const lens = put(leg.pivot, [down(rod(p.clone().addScaledVector(n, 0.001), p.clone().addScaledVector(n, 0.005), 0.052, 0.05, 28))], pm.lens);
        lens.receiveShadow = false;
      }
      fix([
        tube([on(-0.23), on(-0.29, 0, 0.0), on(-0.3, 0, 0.05), on(-0.24, 0, 0.085), on(-0.1, 0.01, 0.085), on(0.1, 0.02, 0.085), on(0.24, 0.03, 0.1)], 0.007, 6, 30),
        ...[0, 1, 2].map((k) => tube([on(-0.05, 0.04 + k * 0.014, 0.075), on(0.1, 0.05 + k * 0.012, 0.085), on(0.24, 0.06 + k * 0.01, 0.08 - k * 0.012), on(0.33, 0.07, 0.07 - k * 0.02)], 0.0065, 6, 20)),
        tube([on(0.4, 0.02, 0.13), on(0.48, 0.05, 0.13), on(0.6, 0.06, 0.1), on(0.68, 0.06, 0.06)], 0.0075, 6, 18), tube([on(0.44, 0.03, 0.12), on(0.52, 0.07, 0.11), on(0.62, 0.08, 0.07), on(0.69, 0.07, 0.03)], 0.0075, 6, 18),
      ], hose, true);
      {
        // clamps, data plates left and right, the bolts of the drum's flanges, two braided hoses down its side
        const tags = [label(on(0.29), on(0.18), 0.0705, 1.1, V(1, 0, 0), 6), label(on(0.572), on(0.51), 0.1042, 0.6, V(-1, 0, 0).addScaledVector(aft, -0.6), 4)];
        fix(tags.map((g) => g.sheet), black, true);
        fix(tags.map((g) => g.print), ink, true);
        fix([band(on(0), on(0.7), 0.215, 0.069, 0.014, V(1, 0, 0.2)), band(on(0), on(0.7), 0.53, 0.0715, 0.014, V(1, 0, 0.2)), flange(on(0.499), on(0), 0.103, 0.002, 16).heads, flange(on(0.576), on(2), 0.103, 0.002, 16).heads, rod(on(0.712), on(0.722), 0.056, 0.053, 26),
          ...[-1, 1].map((e) => rod(V(e * 0.066, -0.626, -4.628), V(e * 0.075, -0.626, -4.628), 0.011, 0.011, 6))], steel, true);
        const run = [0, 1].map((k) => pipe([on(0.02, 0.075, -0.03 - k * 0.022), on(0.15, 0.082, -0.03 - k * 0.022), on(0.32, 0.086, -0.03 - k * 0.022), on(0.45, 0.108, -0.03 - k * 0.022), on(0.56, 0.116, -0.03 - k * 0.022)], 0.0075, 30));
        fix(run.map((h) => h.hose), braid, true);
        fix(run.map((h) => h.ends), black, true);
      }
      slide([rod(on(0.6), on(1.2), 0.043, 0.043, 26)], chrome);
      slide([band(on(1.18), on(1.275), 0.3, 0.0605, 0.014, aft), rod(on(1.215, -0.05, -0.05), on(1.215, -0.04, -0.05), 0.011, 0.011, 6), rod(on(1.215, 0.04, -0.05), on(1.215, 0.05, -0.05), 0.011, 0.011, 6), ...[-1, 1].map((e) => rod(V(e * 0.064, -0.47, -5.238), V(e * 0.073, -0.47, -5.238), 0.011, 0.011, 6))], steel, true);
      // the foot: a clamp round the strut, one arm over the tyre and down its left side to the axle, the tie-down lug behind it
      slide([
        rod(on(1.16), on(1.18), 0.056, 0.06, 24), rod(on(1.18), on(1.275), 0.06, 0.06, 26), limb([on(1.23, 0.01, 0), on(1.265, -0.055, 0.0), on(1.32, -0.115, 0.01), on(1.42, -0.132, 0.035), on(1.53, -0.13, 0.058), on(1.61, -0.122, 0.068)], [0.05, 0.05, 0.047, 0.041, 0.036, 0.043], 18),
        rod(V(-0.152, hub.y, hub.z), V(-0.085, hub.y, hub.z), 0.05, 0.05, 24), rod(V(-0.16, hub.y, hub.z), V(-0.152, hub.y, hub.z), 0.034, 0.034, 6), rod(V(-0.1, hub.y, hub.z), V(0.075, hub.y, hub.z), 0.03, 0.03, 18),
        limb([on(1.5, -0.13, 0.06), on(1.49, -0.132, 0.125)], [0.026, 0.02], 10), rod(on(1.49, -0.15, 0.13), on(1.49, -0.114, 0.13), 0.02, 0.02, 14),
        ...[-1, 1].map((e) => limb([on(1.24, e * 0.04, 0.03), V(e * 0.05, -0.47, -5.238)], [0.034, 0.024], 12)), rod(V(-0.064, -0.47, -5.238), V(0.064, -0.47, -5.238), 0.015, 0.015, 12),
        rod(on(1.215, -0.04, -0.05), on(1.215, 0.04, -0.05), 0.017, 0.017, 12),
      ], white);
      const w = r.wheels[0];
      w.position.copy(D(hub));
      low.add(w);
      wheel(w, WHEELS.nose.r, WHEELS.nose.w, -1, false);
      {
        const ua = V(0, -0.626, -4.628), kn = V(0, -0.665, -4.96), lb = V(0, -0.47, -5.238), l1 = ua.distanceTo(kn), l2 = kn.distanceTo(lb) + 0.002;
        r.links = { upper: put(leg.pivot, fork(l1, 0.05, 0.016, 0.022), white), lower: put(leg.pivot, fork(l2, 0.05, 0.016, 0.022), white), a: U(ua), b: D(lb), l1, l2, pole: V(0, 0, 1) };
      }
      // --- the drag brace on its right, that folds in the middle: dark beams with the lock's spring and leads on the upper one
      {
        const p = V(0.281, -0.591, -4.723), l1 = 0.528, l2 = 0.257;
        const plate = (l: number, w0: number, w1: number, t: number) => [-1, 1].map((e) => unit(new THREE.ExtrudeGeometry(new THREE.Shape(([[-w0, 0], [-w1, l], [w1, l], [w0, 0]] as P2[]).map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.007, bevelEnabled: false }).rotateY(Math.PI / 2).translate(e * t - 0.0035, 0, 0), l)).concat([unit(new THREE.BoxGeometry(t * 2, l * 0.8, 0.008).translate(0, l * 0.5, 0), l), ...[0, l].map((y) => unit(new THREE.CylinderGeometry(0.027, 0.027, t * 2 + 0.02, 16).rotateZ(Math.PI / 2).translate(0, y, 0), l))]);
        const up1 = put(v.body, plate(l1, 0.022, 0.033, 0.022), dark), lo = put(v.body, plate(l2, 0.03, 0.026, 0.026), dark);
        const coil: THREE.Vector3[] = [], n = 14;
        for (let i = 0; i <= n * 10; i++) { const t = (i / 10) * Math.PI * 2; coil.push(V(0.042 + Math.cos(t) * 0.014, 0.12 + (i / (n * 10)) * 0.24, Math.sin(t) * 0.014)); }
        put(up1, [unit(tube(coil, 0.004, 5, n * 12), l1), unit(rod(V(0.042, 0.06, 0), V(0.042, 0.42, 0), 0.007, 0.007, 8), l1)], steel, true);
        put(up1, [unit(tube([V(-0.03, 0.02, 0.02), V(-0.04, 0.15, 0.03), V(-0.03, 0.3, 0.028), V(-0.02, 0.45, 0.03)], 0.006, 6, 18), l1)], hose, true);
        brace('fold', up1, lo, p, U(Q), l1, l2, V(0.1, -0.2, 1));
      }
    }
  }
}

/** a bay with a dark seal at its mouth: seen through the joints round the shut doors, its pale edge would shine */
function sealed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < belly(p.getX(i), p.getZ(i)) + 0.0135) c.setXYZ(i, c.getX(i) * 0.3, c.getY(i) * 0.3, c.getZ(i) * 0.3);
  return g;
}
/** a shallow dish pressed into a door's inner panel (whose hole it fills): a sloped wall down to a floor */
export function dish(f: Face, o: P2[]): THREE.BufferGeometry[] {
  const i = grow(o, -0.028), n = o.length, pos: number[] = [], at = ([z, x]: P2, h: number) => { const q = f(z, x); return q.p.addScaledVector(q.n, 0.012 + h); };
  const up = f(o[0][0], o[0][1]).n;
  for (let k = 0; k < n; k++) {
    const m = (k + 1) % n, a = at(o[k], 0.018), b = at(o[m], 0.018), c = at(i[m], 0.0085), d = at(i[k], 0.0085);
    const inside = b.clone().sub(a).cross(d.clone().sub(a)).dot(up) > 0;
    for (const t of inside ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) pos.push(t.x, t.y, t.z);
  }
  const wall = new THREE.BufferGeometry();
  wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wall.computeVertexNormals();
  return [tint(wall, 0.84), tint(press(f, grow(o, -0.0275), [], 0.0085), 0.95)];
}
/** an outline with its corners rounded off */
export function round(p: P2[], r = 0.05): P2[] {
  return p.flatMap((c, i) => {
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], to = (q: P2): P2 => { const d = Math.hypot(q[0] - c[0], q[1] - c[1]), k = Math.min(r, d * 0.45) / d; return [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]; }, u = to(a), w = to(b);
    return [0, 0.25, 0.5, 0.75, 1].map((t): P2 => [0, 1].map((j) => u[j] * (1 - t) ** 2 + 2 * c[j] * t * (1 - t) + w[j] * t * t) as P2);
  });
}

/** A wheel (its axle along x, its face to the side `s`): the main one's hub is a white disc with nine rounded holes, a wire bracket over its cap; the nose wheel's a smooth pale dish. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, main: boolean): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (main ? 0.585 : 0.545), hub = new THREE.MeshStandardMaterial({ color: 0xcfd0cb, roughness: 0.5, metalness: 0.12 }), dark = new THREE.MeshStandardMaterial({ color: main ? 0x17191a : 0x55585a, roughness: 0.75, metalness: 0.2 });
  const prof: P2[] = [[rim, -hw * 0.8], [rim + (r - rim) * 0.32, -hw * 0.98], [r - hw * 0.42, -hw], [r - hw * 0.16, -hw * 0.9]];
  for (let k = 0; k <= 28; k++) {
    const x = -hw * 0.78 + (k / 28) * hw * 1.56;
    prof.push([r - ((main ? [-0.55, -0.18, 0.18, 0.55] : [-0.42, 0, 0.42]).some((g) => Math.abs(x / hw - g) < 0.032) ? 0.008 : 0) - (main ? 0.017 : 0.012) * Math.abs(x / hw) ** 3, x]);
  }
  prof.push([r - hw * 0.16, hw * 0.9], [r - hw * 0.42, hw], [rim + (r - rim) * 0.32, hw * 0.98], [rim, hw * 0.8]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    to.add(o);
  };
  // (drawn facing +z, then turned to the side the wheel shows)
  const out = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2)), at = (q: number, t: number, z: number) => V(Math.cos(t) * q, Math.sin(t) * q, z);
  add([lathe(prof, 60).rotateY(Math.PI / 2)], pm.tire);
  const R = rim * 0.985;
  const back = out(lathe([[R * 1.05, -hw * 0.76], [R * 1.03, -hw * 0.88], [R * 0.92, -hw * 0.86], [R * 0.86, -hw * 0.4]].reverse() as P2[], 44));
  const steps = (p: P2[], n = 48) => out(lathe([...p].reverse(), n)), metal = new THREE.MeshStandardMaterial({ color: 0x9c9b96, roughness: 0.4, metalness: 0.55 });
  if (main) {
    // off photographs of an F-35A's: nine rounded holes, broader toward the rim, the brake's blue paint behind them; a bare metal cap
    // under a three-cornered wire; three valves
    const c = castWheel({ R, hw, s, holes: 9, at: 0.605, size: [0.11, 0.118], egg: 0.45, face: 0.74, edge: 0.81 }), f = c.face;
    add([c.cast, back, steps([[R * 0.29, f + 0.012], [R * 0.33, f + 0.011], [R * 0.37, f + 0.004], [R * 0.39, f - 0.001]]),
      ...[1, 4, 6].map((k) => { const t = ((k + 0.5) / 9) * Math.PI * 2 + Math.PI / 2; return out(rod(at(R * 0.605, t, f - 0.012), at(R * 0.605, t, f + 0.004), 0.0125, 0.0105, 14)); }),
      // the hub's far side, seen past the brake
      out(lathe([[R * 0.34, -hw * 0.5], [R * 0.34, f - 0.02]], 30))], hub);
    const corner = [0, 1, 2].map((k) => at(R * 0.32, (k / 3) * Math.PI * 2 - 0.5236, f + 0.04));
    add([steps([[0.001, f + 0.036], [R * 0.2, f + 0.034], [R * 0.265, f + 0.026], [R * 0.295, f + 0.008]], 36), ...Array.from({ length: 3 }, (_, k) => { const t = (k / 3) * Math.PI * 2 + 0.5236; return out(rod(at(R * 0.1, t, f + 0.03), at(R * 0.1, t, f + 0.041), 0.006, 0.006, 6)); })], metal);
    add([...corner.flatMap((p, k) => [out(rod(p, corner[(k + 1) % 3], 0.0034, 0.0034, 6)), out(rod(p.clone().setZ(f), p, 0.006, 0.006, 8))]), out(new THREE.CircleGeometry(R * 0.95, 36).rotateY(Math.PI).translate(0, 0, -hw * 0.45))], dark);
    add([c.well], new THREE.MeshStandardMaterial({ color: 0x182a62, roughness: 0.6, metalness: 0.1 }));
  } else {
    // a smooth white dish on both sides, a raised ring round its middle, a boss with its nut
    const f = hw * 0.5, side = (m: number, p: P2[], n = 48) => { const g = lathe([...p].reverse(), n); return out(m > 0 ? g : g.rotateY(Math.PI)); };
    add([1, -1].map((m) => side(m, [[R * 0.2, f + 0.004], [R * 0.44, f + 0.004], [R * 0.45, f + 0.012], [R * 0.52, f + 0.012], [R * 0.53, f + 0.002], [R * 0.74, f + 0.004], [R * 0.86, hw * 0.74], [R * 0.93, hw * 0.92], [R * 1.0, hw * 0.96], [R * 1.05, hw * 0.78]])), hub);
    add([1, -1].flatMap((m) => [side(m, [[0.001, f + 0.026], [R * 0.13, f + 0.026], [R * 0.15, f + 0.022], [R * 0.2, f + 0.006], [R * 0.21, f + 0.002]], 30), ...Array.from({ length: 8 }, (_, k) => { const a = (k / 8) * Math.PI * 2; return out(rod(at(R * 0.32, a, m * (f + 0.002)), at(R * 0.32, a, m * (f + 0.009)), 0.006, 0.006, 6)); })]), metal);
    add([1, -1].map((m) => out(new THREE.CylinderGeometry(R * 0.085, R * 0.085, 0.014, 6).rotateX(Math.PI / 2).translate(0, 0, m * (f + 0.032)))), dark);
  }
}
