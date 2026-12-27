// The Rafale's landing gear: openings cut in the belly along the doors' outlines, the doors made of the very skin that was cut
// out (so they close flush), the bays behind them under the intakes' ducts, the main legs whose wheel turns flat on its way in,
// and the twin-wheeled nose leg with its two square lamps.
//
// The doors' outlines were read off the player's 3D model of the jet from straight below; where the parts are and how they move
// (pins, hinge lines, angles, the wheels' path) was measured on a second, animated model, part by part through its viewer (no mesh
// of either is used):
// - all three legs fold forward: the main leg 86 degrees about a pin slanted 14 degrees in plan, its wheel turning 92 degrees
//   round the leg (79 on that model: a little more here keeps the wheel out of the intake's duct over it), the nose leg 89.5 degrees
// - the long doors of the bays open first and shut again behind the legs, up or down; the plates behind the main legs and the two
//   small doors behind the nose leg stay open with the gear down
// GUESS: the small parts (hoses, valves, brackets) and what is on the bays' walls, sized by eye, good to about 3 cm.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { edgesAt, P2, join, strip, lathe, rod, tube, roundBox, offsetLoop, colorize } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { band, brake, castWheel, flange, hose as pipe, plate as label } from './gearDetails';
import { bodyRing } from './rafaleShape';
import { hang, press, slab, tint, Bay, trough, bulkhead, bare, type Door, type Face, type Tint } from './f16Gear';
import { limb, opening, inPlan, mirrorPlan, disc, slabZ } from './fa18Gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** the main leg (right side): a point of its pin and the pin's direction inboard, its line through `line` down along `down`, how it folds and turns, how far the shock comes out in the air */
const MAIN = { pin: [1.0, -0.432, 1.308], axis: [-0.9671, -0.0975, 0.235], line: [1.0, -0.45, 1.35], down: [0.0951, -0.9955, 0.005], swing: 85.7, turn: 92, from: 0.85, stroke: 0.3 } as const;
/** the nose leg: its pin, its line, its swing */
const NOSE = { pin: [0, -0.333, -3.355], down: [0, -0.9936, -0.113], swing: 89.5, stroke: 0.215 } as const;
/** the legs as gear.ts first builds them (their wheels are where the jet's weight puts them: `gear` in specs.ts) */
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
/** the wheels (radius, width), and where the nose wheels stand */
export const WHEELS = { main: { r: 0.398, w: 0.272 }, nose: { r: 0.1805, w: 0.13, x: 0.152 } } as const;

// The doors' outlines from below, [x, z], right side.
export const LONG: P2[] = [[0.42, -0.594], [0.945, -0.594], [1.1, -0.3], [1.155, -0.1], [1.155, 0.3], [1.13, 0.72], [1.056, 0.99], [0.635, 0.866], [0.4555, 0.706], [0.432, 0.2]];
export const PLATE: P2[] = [[0.635, 0.866], [1.056, 0.99], [1.1, 1.457], [0.93, 1.449], [0.766, 1.452], [0.678, 1.457], [0.645, 1.1]];
export const FRONT: P2[] = [[-0.247, -5.22], [0.247, -5.22], [0.247, -3.565], [-0.247, -3.565]];
export const REAR: P2[] = [[0, -3.565], [0.247, -3.565], [0.247, -3.0], [0, -3.0]];

const along = (k: P2[]) => (z: number): number => {
  let i = 0;
  while (i + 2 < k.length && z > k[i + 1][0]) i++;
  const [a, b] = [k[i], k[i + 1]], t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  return a[1] + (b[1] - a[1]) * t;
};
/** the belly's height at x, z */
const rings = new Map<number, { r: P2[]; near: (x: number) => readonly number[] }>();
export function belly(x: number, z: number): number {
  const at = (zk: number): number => {
    let g = rings.get(zk);
    if (!g) {
      const r = bodyRing(zk / 50);
      rings.set(zk, (g = { r, near: edgesAt(r) }));
    }
    const r = g.r, u = Math.abs(x);
    let y = Infinity;
    for (const i of g.near(u)) {
      const a = r[i], b = r[(i + 1) % r.length];
      if (a[0] > u !== b[0] > u) y = Math.min(y, a[1] + ((b[1] - a[1]) * (u - a[0])) / (b[0] - a[0]));
    }
    return y;
  };
  const k = Math.floor(z * 50), t = z * 50 - k;
  return at(k) * (1 - t) + at(k + 1) * t;
}
/** the underside of the intake's duct over the main bay (0.02 clear of it), by x and z; beside the duct the bay is higher */
const DUCT_X = along([[-0.6, 0.702], [-0.5, 0.7], [0.2, 0.65], [0.9, 0.57], [1.7, 0.505]]), DUCT_Y = along([[-0.6, 0.076], [-0.5, 0.09], [0.2, 0.112], [0.9, 0.05], [1.7, 0.005]]), DUCT_H = along([[-0.6, 0.312], [-0.5, 0.305], [0.2, 0.285], [0.9, 0.315], [1.7, 0.345]]);
const roof = (x: number, z: number): number => {
  const u = (x - DUCT_X(z)) / 0.36;
  return Math.min(-0.09, Math.abs(u) < 1 ? DUCT_Y(z) - (DUCT_H(z) + 0.02) * Math.sqrt(1 - u * u) : 1);
};

/** Doors, bays and legs, over what buildGearSet made. */
export function buildGearRafale(v: AirframeVisual, paint: THREE.Material): void {
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  // (legs, doors' insides and the fittings are a pale grey, the bays' walls a darker, warmer one)
  const white = std(0xb2b5b3, 0.45, 0.12), rib = std(0xb3b2ac, 0.55, 0.06, { vertexColors: true }), edge = std(0x9c9c98, 0.6, 0.06, { vertexColors: true }), grey = std(0x6b7173, 0.62, 0.1);
  const bayMat = std(0xa9aaab, 0.75, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xe4e7e9, 0.16, 0.95), steel = std(0x85898a, 0.45, 0.5);
  const dark = std(0x2a2c2d, 0.6, 0.35), hose = std(0x141516, 0.7, 0.1);
  // (the legs are painted silver, the nose leg's links are dark metal)
  const silver = std(0xb3b8ba, 0.36, 0.34), gun = std(0x5b6062, 0.42, 0.6), black = std(0x222425, 0.55, 0.15), ink = std(0xc9cbc9, 0.6, 0.05), yellow = std(0xc29a26, 0.55, 0.08);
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
    const d = hang(v, opening(v, paint, plan, top), { hinge, axis, open }, { paint, inner: edge }, inPlan(plan));
    // (its edges are dark where they meet the skin: seen through the joint while it is shut, they would shine)
    d.leg.pivot.children.forEach((o) => {
      const m = o as THREE.Mesh;
      if (m.material === edge) colorize(m.geometry, (p, c) => c.setScalar(Math.abs(p.y + hinge.y - belly(p.x + hinge.x, p.z + hinge.z)) < 0.004 ? 0.06 : 1));
    });
    const face: Face = (z, x) => {
      const e = 0.008, y = belly(x, z), kx = (belly(x + e, z) - belly(x - e, z)) / (2 * e), kz = (belly(x, z + e) - belly(x, z - e)) / (2 * e);
      return { p: V(x, y, z).sub(hinge), n: V(-kx, 1, -kz).normalize() };
    };
    put(d.leg.pivot, [tint(press(face, panel, dishes, 0.02), 1), tint(press(face, panel, [offsetLoop(panel, -0.022)], 0.028), 1.06), ...dishes.flatMap((o) => dish(face, o)), ...more(face)], rib);
    d.leg.pivot.name = 'gear-door';
    return Object.assign(d, { face, hinge, axis: d.leg.axis, open });
  };
  /** a point of the open door as a point of the shut one, in its pivot's frame */
  const shut = (d: Hung, p: THREE.Vector3) => p.clone().sub(d.hinge).applyAxisAngle(d.axis, -d.open * D2R);
  /** a jack from the bay (P, body frame; or a point of the leg on side `leg`, in its pivot's frame) to Q on a door (its pivot's frame); it follows the door (gear.ts, doorRod) */
  const link = (d: Hung, P: THREE.Vector3, Q: THREE.Vector3, r: number, leg?: number) => {
    const prof: P2[] = leg === undefined
      ? [[0, 0], [r * 0.55, 0], [r * 0.55, 0.36], [r * 1.05, 0.37], [r * 1.12, 0.4], [r, 0.41], [r, 0.93], [r * 0.6, 0.95], [r * 0.6, 1], [0, 1]]
      : [[0, -0.06], [r * 1.5, -0.05], [r * 1.5, 0.06], [r, 0.09], [r, 0.9], [r * 1.5, 0.94], [r * 1.5, 1.05], [0, 1.06]];
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), white);
    o.castShadow = true;
    o.userData.rodAt = Q.toArray();
    o.userData.rodTo = P.toArray();
    if (leg !== undefined) o.userData.rodLeg = leg;
    d.leg.pivot.add(o);
    d.leg.hideWhenUp.push(o);
    doorRod(o, d.leg.pivot, v.gear);
  };

  // ---------------------------------------------------------------------------
  // the main bays
  // ---------------------------------------------------------------------------
  const legs = v.gear.filter((g) => g.rig);
  const xi = along([[-0.594, 0.42], [0.2, 0.432], [0.706, 0.4555], [0.866, 0.635], [1.1, 0.645], [1.457, 0.678]]), xo = along([[-0.594, 0.945], [-0.3, 1.1], [-0.1, 1.155], [0.3, 1.155], [0.72, 1.13], [0.99, 1.056], [1.457, 1.1]]);
  const Z0 = -0.594, Z1 = 1.457;
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)];
    const h1 = V(X(0.438), -0.674, 0.05), a1 = V(-0.028, -s * 0.022, -s);
    const one = make(mirrorPlan(s, LONG), -0.46, h1, a1, 92.7,
      [P(-0.565, 0.45), P(-0.565, 0.925), P(-0.29, 1.068), P(-0.1, 1.12), P(0.3, 1.12), P(0.71, 1.095), P(0.945, 1.028), P(0.843, 0.655), P(0.69, 0.485), P(0.2, 0.462)],
      // (two dished pockets, where the wheel and the brake come to lie)
      [turned(-0.17, X(0.85), 0.215, 0.095, s * 0.52), round([P(0.32, 0.75), P(0.38, 0.735), P(0.62, 0.86), P(0.69, 0.95), P(0.68, 1.045), P(0.32, 1.065)])]);
    one.leg.cycle = true;
    {
      // the lug its jack pushes on, at the front inner corner, and the maker's plate
      const Q = V(X(0.368), -0.53, -0.487), g = [-0.03, 0.03].map((e) => {
        const c = new THREE.Shape(([[0.368, -0.53], [0.40, -0.535], [0.63, -0.692], [0.47, -0.692], [0.43, -0.66], [0.352, -0.545]] as P2[]).map(([x, y]) => new THREE.Vector2(X(x) - h1.x, y - h1.y)));
        return strip(new THREE.ExtrudeGeometry(c, { depth: 0.007, bevelEnabled: false }).translate(0, 0, Q.z + e - 0.0035 - h1.z));
      });
      const q = Q.clone().sub(h1);
      put(one.leg.pivot, [...g, rod(q.clone().add(V(0, 0, -0.04)), q.clone().add(V(0, 0, 0.04)), 0.011, 0.011, 10)], white);
      link(one, V(X(0.325), -0.27, -0.487), q, 0.024);
      put(one.leg.pivot, [press(one.face, slab(0.66, 0.7, X(0.5) - 0.028, X(0.5) + 0.028, 0.004, 1), [], 0.0225)], white, true);
    }

    // the plate behind the leg: it hangs on two hooks that lie on the skin outside, and a rod from the leg swings it
    const h2 = V(X(0.844), -0.607, 1.5475), a2 = V(-0.953, -s * 0.303, -s * 0.017);
    const two = make(mirrorPlan(s, PLATE), -0.44, h2, a2, 89.4, [P(0.93, 0.668), P(1.025, 1.022), P(1.425, 1.062), P(1.42, 0.705), P(1.1, 0.676)],
      [round([P(0.965, 0.705), P(1.0, 0.77), P(1.1, 0.79), P(1.19, 0.765), P(1.21, 0.715), P(1.1, 0.7)])], (f) => [
        tint(press(f, disc(1.32, X(0.92), 0.045, 20), [], 0.0225), 0.8), tint(press(f, slab(1.375, 1.39, Math.min(X(0.72), X(1.04)), Math.max(X(0.72), X(1.04)), 0.004, 1), [], 0.034), 1.2),
      ]);
    two.leg.follow = legs.find((g) => Math.sign(g.rig!.hinge.x) === s);
    {
      const out: Face = (z, x) => { const f = two.face(z, x); return { p: f.p, n: f.n.clone().negate() }; }, hook: THREE.BufferGeometry[] = [], tip: THREE.BufferGeometry[] = [];
      for (const [pl, T] of [[[P(1.363, 0.969), P(1.363, 1.02), P(1.47, 1.02), P(1.51, 0.998), P(1.51, 0.977), P(1.47, 0.969)], V(X(0.9875), -0.562, 1.55)], [[P(1.363, 0.661), P(1.363, 0.753), P(1.462, 0.753), P(1.515, 0.716), P(1.515, 0.692), P(1.462, 0.661)], V(X(0.704), -0.652, 1.545)]] as [P2[], THREE.Vector3][]) {
        hook.push(press(out, pl, [], 0.012, -0.0125));
        const e = out(1.505, T.x), q = T.clone().sub(h2), a = e.p.clone().addScaledVector(e.n, 0.007);
        tip.push(tube([a.clone().add(V(0, 0, -0.03)), a, V(q.x, (a.y + q.y) / 2 - 0.012, q.z - 0.004), q], 0.0085, 8, 14), rod(q.clone().add(V(-0.014, 0, 0)), q.clone().add(V(0.014, 0, 0)), 0.013, 0.013, 10));
      }
      put(two.leg.pivot, hook, grey);
      put(two.leg.pivot, tip, dark);
      // the two angle brackets inside that hold them, and the lug in the middle for the leg's rod
      put(two.leg.pivot, [0.98, 0.72].map((x) => press(two.face, slab(1.3, 1.44, X(x) - 0.016, X(x) + 0.016, 0.006, 2), [], 0.036)), dark, true);
      const L = two.face(1.11, X(0.9)), lug = L.p.clone().addScaledVector(L.n, 0.06), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), L.n);
      put(two.leg.pivot, [...[-0.018, 0.018].map((e) => new THREE.BoxGeometry(0.008, 0.05, 0.07).translate(e, -0.018, 0)), new THREE.BoxGeometry(0.07, 0.01, 0.1).translate(0, -0.038, 0), new THREE.CylinderGeometry(0.009, 0.009, 0.05, 10).rotateZ(Math.PI / 2)].map((g) => strip(g.applyQuaternion(q).translate(lug.x, lug.y, lug.z))), steel);
      link(two, V(X(0.92), -0.86, 1.41).sub(V(X(MAIN.pin[0]), MAIN.pin[1], MAIN.pin[2])), lug, 0.012, s);
    }

    // the bay: a lip over the skin's edge, walls up from it, the roof wrapped round the duct
    const bay = new Bay(), mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const wi = (z: number) => Math.min(xi(z), 0.47), wo = (z: number) => Math.max(xo(z), 1.1), over: number[] = [0.12, 0.26, 0.4, 0.55, 0.7, 0.84];
    const right = (z: number): P2[] => {
      const a = wi(z) - 0.004, b = wo(z) + 0.004, r = over.map((t): P2 => { const x = a + (b - a) * t; return [x, roof(x, z)]; });
      return [[xi(z), belly(xi(z), z)], [xi(z), belly(xi(z), z) + 0.014], [a, belly(a, z) + 0.018], [a, roof(a, z)], ...r, [b, roof(b, z) - 0.05], [b, belly(b, z) + 0.018], [xo(z), belly(xo(z), z) + 0.014], [xo(z), belly(xo(z), z)]];
    };
    const sec = (z: number) => mir(right(z)), top = (z: number) => mir(right(z).slice(2, -2));
    const zs = [Z0, -0.45, -0.3, -0.2, -0.1, 0.1, 0.3, 0.5, 0.706, 0.72, 0.79, 0.866, 0.99, 1.1, 1.28, Z1];
    bay.add(trough(sec, zs), 0.5);
    for (const z of [Z0, Z1]) bay.add(bulkhead(sec(z), mir([0.75, 0.5, 0.25].map((t): P2 => { const x = xi(z) + (xo(z) - xi(z)) * t; return [x, belly(x, z)]; })), z), z < 0 ? 0.62 : 0.5);
    // the frames round the duct: two deep ones, light ones between
    for (const [z, w, dp, t] of [[-0.4, 0.016, 0.022, 0.55], [-0.16, 0.016, 0.022, 0.55], [0.08, 0.016, 0.022, 0.55], [0.29, 0.03, 0.07, 0.72], [0.47, 0.016, 0.022, 0.55], [0.665, 0.035, 0.1, 0.8], [0.86, 0.03, 0.05, 0.7], [1.06, 0.018, 0.03, 0.6], [1.28, 0.03, 0.05, 0.7]]) bay.add(frame(top(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const bar = (a: [number, number, number], b: [number, number, number], r: number, t: Tint | number = 1.05) => bay.add(rod(V(X(a[0]), a[1], a[2]), V(X(b[0]), b[1], b[2]), r, r, 10), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 20), t);
    // the stringers along the walls
    for (const y of [-0.3, -0.46]) for (const [a, b] of [[-0.58, 0.2], [0.2, 0.7]]) bar([wi(a) + 0.008, y, a], [wi(b) + 0.008, y, b], 0.009, 0.6);
    for (const y of [-0.24, -0.4]) bar([1.14, y, -0.12], [1.13, y, 0.7], 0.009, 0.6);
    // hoses down the front wall and along the outer one, pipes under the roof
    for (let k = 0; k < 4; k++) pipe(0.009, 0.1, [0.6 + k * 0.035, roof(0.6 + k * 0.035, -0.55) + 0.005, -0.56], [0.6 + k * 0.035, -0.4, -0.57], [0.61 + k * 0.05, -0.56 + k * 0.012, -0.565], [0.8 + k * 0.02, -0.6 + k * 0.02, -0.55], [0.93, -0.56 + k * 0.03, -0.56]);
    for (let k = 0; k < 4; k++) pipe(0.008, 0.1, [0.9 + k * 0.012, -0.36 - k * 0.03, -0.575], [1.06, -0.34 - k * 0.03, -0.3], [1.135, -0.32 - k * 0.03, -0.06], [1.135, -0.3 - k * 0.03, 0.5], [1.09, -0.26 - k * 0.03, 0.95]);
    pipe(0.011, 0.85, ...[-0.57, -0.3, 0, 0.3, 0.6, 0.9, 1.2, 1.44].map((z): [number, number, number] => [0.495, roof(0.495, z) - 0.03, z]));
    pipe(0.008, 0.85, [1.04, -0.14, -0.4], [1.07, -0.13, 0.1], [1.05, -0.13, 0.6], [1.0, -0.14, 1.2], [1.0, -0.16, 1.44]);
    // the white bottle on the front wall, valves, the fittings the leg, its strut and its jacks hang from
    bar([0.47, -0.32, -0.55], [0.47, -0.5, -0.55], 0.032, 1.1);
    box(0.79, -0.33, -0.575, 0.16, 0.1, 0.03, 1);
    for (const [x, y, z, w, h, l, t] of [[1.06, -0.2, -0.02, 0.06, 0.08, 0.12, 0.95], [0.5, -0.36, 0.2, 0.045, 0.09, 0.14, 0.95], [0.5, -0.42, 0.42, 0.04, 0.06, 0.08, 0.3], [1.05, -0.22, 0.4, 0.06, 0.09, 0.1, 0.35]] as const) box(x, y, z, w, h, l, t);
    box(0.325, -0.245, -0.487, 0.07, 0.05, 0.08, 1.05);
    bar([0.34, -0.25, -0.487], [0.44, -0.25, -0.487], 0.02, 1.05);
    box(0.705, -0.31, 0.7, 0.05, 0.08, 0.07, 1.05);
    for (const e of [-0.035, 0.035]) box(0.612 + e, -0.375, 0.835, 0.014, 0.11, 0.09, 1.05);
    box(0.5, -0.49, 1.44, 0.07, 0.14, 0.1, 0.95, 0.02);
    box(1.115, -0.42, 1.28, 0.03, 0.17, 0.16, 0.95, 0.02);
    two.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.72, -0.2)), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bay
  // ---------------------------------------------------------------------------
  {
    // (its hinge line runs down with the belly, 7.5 cm over its edge)
    const hy = (z: number) => -0.345 - 0.0725 * (z + 5.22), h1 = V(0.25, hy(-4.4), -4.4), one = make(FRONT, -0.36, h1, V(0, -0.0725, 1), 88, slabZ(-5.19, -3.595, -0.21, 0.21), [slabZ(-5.15, -4.42, -0.175, 0.175), slabZ(-4.37, -3.635, -0.175, 0.175)], (f) => [
      // (in the two dished panels a small round cover)
      tint(press(f, disc(-3.86, -0.05, 0.035, 18), [], 0.02), 0.75), tint(press(f, disc(-3.86, -0.05, 0.014, 10), [], 0.03), 0.6)]);
    one.leg.cycle = true;
    // its three goose-neck arms in to the hinge, the jack on the middle one
    {
      const g: THREE.BufferGeometry[] = [];
      for (const z of [-5.1, -4.5, -3.7]) {
        // (each a flat plate standing on the door, bent over at the top and back out to the hinge)
        const f = one.face(z, 0.155), o = V(0, hy(z) - h1.y, z - h1.z), y0 = f.p.y - o.y + 0.012, c = new THREE.Shape();
        ([[-0.175, y0 - 0.006], [-0.055, y0 + 0.012], [-0.082, y0 + 0.05], [-0.092, 0.03], [-0.08, 0.045], [-0.03, 0.038], [-0.012, 0.014], [0.012, 0], [0.008, 0.02], [-0.015, 0.06], [-0.07, 0.078], [-0.115, 0.072], [-0.13, 0.03], [-0.142, y0 + 0.04]] as P2[]).forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        g.push(strip(new THREE.ExtrudeGeometry(c, { depth: 0.024, bevelEnabled: false }).translate(o.x, o.y, o.z - 0.012)), rod(o.clone().add(V(0, 0, -0.035)), o.clone().add(V(0, 0, 0.035)), 0.013, 0.013, 12), strip(press(one.face, slabZ(z - 0.04, z + 0.04, 0.08, 0.2), [], 0.026)));
      }
      put(one.leg.pivot, g, white);
      link(one, V(0.23, -0.075, -4.5), V(0.145, hy(-4.5) + 0.066, -4.5).sub(h1), 0.026);
    }
    const small: Hung[] = [];
    for (const s of [-1, 1]) {
      const d = make(mirrorPlan(s, REAR), -0.36, V(s * 0.262, -0.468, -3.28), V(0, 0, s), 33, slabZ(-3.535, -3.03, Math.min(s * 0.025, s * 0.215), Math.max(s * 0.025, s * 0.215)));
      small.push(d);
      link(d, V(s * 0.235, -0.24, -3.09), V(s * 0.165, -0.49, -3.095).sub(d.hinge), 0.024);
      put(d.leg.pivot, [-3.48, -3.095].flatMap((z) => { const f = d.face(z, s * 0.19), p = f.p.clone().addScaledVector(f.n, 0.03); return [limb([p, V(p.x * 0.4, Math.max(p.y, 0) + 0.02, p.z), V(0, 0, z - d.hinge.z)], [0.014, 0.012, 0.011], 8), strip(roundBox(0.05, 0.04, 0.05, 0.01).translate(p.x - s * 0.02, p.y - 0.005, p.z))]; }), white, true);
    }

    const bay = new Bay(), Za = -5.22, Zb = -3.0, W = 0.288, R = 0.0, w = 0.247;
    const sec = (z: number): P2[] => [[-w, belly(w, z)], [-w, belly(w, z) + 0.014], [-W, belly(W, z) + 0.02], [-W, R - 0.05], [-W + 0.05, R], [W - 0.05, R], [W, R - 0.05], [W, belly(W, z) + 0.02], [w, belly(w, z) + 0.014], [w, belly(w, z)]];
    bay.add(trough(sec, [Za, -4.8, -4.4, -4, -3.565, -3.28, Zb]), 0.5);
    for (const z of [Za, Zb]) bay.add(bulkhead(sec(z), [0.75, 0.5, 0.25, 0, -0.25, -0.5, -0.75].map((t): P2 => [w * t, belly(w * t, z)]), z), 0.62);
    const box = (x: number, y: number, z: number, a: number, h: number, l: number, t: Tint | number = 1.05) => bay.add(roundBox(a, h, l, Math.min(0.008, a * 0.3, h * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 6, 24), t);
    const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number, t: Tint | number = 1.05) => bay.add(rod(a, b, r, r, 12), t);
    for (const z of [-5, -4.76, -4.28, -4.04, -3.8, -3.42, -3.18]) { box(0, R - 0.012, z, 0.46, 0.022, 0.018, 0.65); for (const x of [-W + 0.01, W - 0.01]) box(x, -0.22, z, 0.018, 0.34, 0.018, 0.65); }
    for (const x of [-W + 0.012, W - 0.012]) box(x, -0.33, -4.1, 0.022, 0.03, 2.18, 0.8);
    // the big covers on its walls, the hoses that run back along it, a bottle, valves
    box(W - 0.012, -0.17, -4.92, 0.02, 0.2, 0.32, 0.95);
    box(-W + 0.012, -0.17, -4.6, 0.02, 0.18, 0.42, 0.95);
    for (let k = 0; k < 3; k++) pipe(0.009, 0.1, [-0.25, -0.1 - k * 0.035, -4.75], [-0.262, -0.09 - k * 0.035, -4.4], [-0.255, -0.1 - k * 0.035, -3.9], [-0.225 + k * 0.02, -0.16 - k * 0.03, -3.5], [-0.12 + k * 0.03, -0.24, -3.3]);
    for (let k = 0; k < 2; k++) pipe(0.009, 0.1, [0.262, -0.1 - k * 0.04, -4.35], [0.258, -0.1 - k * 0.04, -3.9], [0.2, -0.16 - k * 0.03, -3.5], [0.11 - k * 0.03, -0.24, -3.3]);
    pipe(0.007, 0.9, [-0.12, -0.02, -5.2], [-0.13, -0.022, -4.6], [-0.1, -0.022, -3.9], [-0.12, -0.022, -3.05]);
    bar(V(0.1, -0.05, -5.15), V(0.1, -0.05, -4.88), 0.036, 1);
    for (const [x, y, z, a, h, l, t] of [[-0.1, -0.06, -5.18, 0.16, 0.09, 0.05, 0.95], [0.25, -0.05, -4.5, 0.06, 0.05, 0.07, 1.05], [-0.255, -0.2, -5.0, 0.05, 0.08, 0.1, 0.95], [0.255, -0.2, -3.98, 0.05, 0.09, 0.1, 0.35]] as const) box(x, y, z, a, h, l, t);
    // the leg's trunnion blocks, the drag strut's fork, the small doors' jacks
    for (const s of [-1, 1]) { box(s * 0.31, -0.333, -3.355, 0.035, 0.13, 0.15); box(s * 0.235, -0.215, -3.09, 0.05, 0.05, 0.06); box(s * 0.05, -0.46, -2.985, 0.016, 0.16, 0.09); }
    small[0].leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.55, 0)), bayMat, v.body, false));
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
      r.braces.push({ kind, m1, m2, p, q: q.clone().sub(H), l1, l2, pole });
      leg.hideWhenUp.push(m1, m2);
    };
    /** a turned part along its own line, `l` long */
    const lz = (p: P2[], l: number) => strip(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 20).scale(1, 1 / l, 1));
    /** something drawn `l` long up y, for a part that is stretched to its length */
    const unit = (g: THREE.BufferGeometry, l: number) => strip(g.scale(1, 1 / l, 1));
    if (s) {
      /** a point of the jet's right side, in the leg's frame */
      const L = (x: number, y: number, z: number) => V(s * x, y, z).sub(H);
      const [px, py, pz] = MAIN.pin, [ux, uy, uz] = MAIN.axis;
      leg.axis.set(-ux, -s * uy, -s * uz).normalize();
      leg.retractDeg = MAIN.swing;
      r.dir.set(s * MAIN.down[0], MAIN.down[1], MAIN.down[2]).normalize();
      /** on the pin, at x */
      const pin = (x: number) => { const t = (px - x) / -ux; return L(x, py + uy * t, pz + uz * t); };
      /** on the leg's line, at height y */
      const on = (y: number) => { const t = (y - MAIN.line[1]) / MAIN.down[1]; return L(MAIN.line[0] + MAIN.down[0] * t, y, MAIN.line[2] + MAIN.down[2] * t); };
      const ringAt = (y: number, h: number, q: number, seg = 26) => rod(on(y), on(y - h), q, q, seg);
      const block = (x: number, y: number, z: number, a: number, h: number, l: number, e = 0.012) => { const p = L(x, y, z); return strip(roundBox(a, h, l, Math.min(e, a * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z)); };

      // --- what swings but does not turn: the pin with its head, the outer cylinder, the web to its inboard end
      put(leg.pivot, [
        rod(pin(0.862), pin(1.102), 0.06, 0.06, 26), rod(pin(0.868), pin(0.89), 0.064, 0.064, 26), rod(pin(0.765), pin(0.862), 0.046, 0.046, 20), rod(pin(0.7), pin(0.742), 0.046, 0.046, 20), rod(pin(0.513), pin(0.865), 0.029, 0.029, 18),
        limb([pin(0.99), on(-0.52), on(-0.66), on(-0.9), on(-1.134)], [0.058, 0.07, 0.076, 0.078, 0.08], 26), ringAt(-0.665, 0.045, 0.0815), ringAt(-1.11, 0.026, 0.0855), ringAt(-0.9, 0.012, 0.0815),
        limb([pin(0.75), L(0.82, -0.7, 1.372), L(0.91, -0.93, 1.366), on(-1.06)], [0.03, 0.027, 0.034, 0.055], 14), limb([pin(0.93), L(0.945, -0.6, 1.36), L(0.965, -0.85, 1.36)], [0.04, 0.034, 0.03], 12),
        // the arm the retraction jack pulls, the fork for the drag strut's foot, the ears of its lock
        limb([pin(0.722), L(0.712, -0.395, 1.322)], [0.034, 0.024], 14), rod(L(0.69, -0.395, 1.322), L(0.73, -0.395, 1.322), 0.028, 0.028, 16),
        ...[-0.036, 0.036].map((e) => limb([L(0.96, -1.07, 1.352).add(V(e, 0, 0)), L(0.895, -1.11, 1.385).add(V(e, 0, 0))], [0.046, 0.034], 12)), rod(L(0.845, -1.11, 1.385), L(0.945, -1.11, 1.385), 0.017, 0.017, 12),
        ...[-0.022, 0.022].map((e) => limb([L(0.86, -0.6, 1.36).add(V(e, 0, 0)), L(0.8, -0.585, 1.37).add(V(e, 0, 0))], [0.03, 0.02], 10)),
        // the strut that turns the wheel, down its front to a crank on a shaft along its outer side
        rod(L(0.8, -0.41, 1.285), L(0.918, -0.664, 1.238), 0.0125, 0.0125, 12), rod(L(0.913, -0.654, 1.24), L(0.988, -0.872, 1.226), 0.0255, 0.0255, 18), rod(L(0.915, -0.66, 1.239), L(0.922, -0.68, 1.238), 0.03, 0.03, 18), rod(L(0.988, -0.872, 1.226), L(1.014, -0.935, 1.215), 0.013, 0.013, 12),
        rod(L(1.137, -0.962, 1.165), L(1.137, -0.968, 1.432), 0.016, 0.016, 16), ...[[1.18, 0.026], [1.27, 0.028], [1.38, 0.026]].map(([z, q]) => rod(L(1.137, -0.963, z), L(1.137, -0.963, z + 0.03), q, q, 16)),
        limb([L(1.137, -0.962, 1.205), L(1.08, -0.965, 1.2), L(1.014, -0.938, 1.212)], [0.022, 0.017, 0.022], 12), limb([L(1.137, -0.966, 1.305), L(1.13, -1.0, 1.33), on(-1.04).add(V(s * 0.06, 0, 0))], [0.028, 0.026, 0.03], 12), limb([L(1.137, -0.966, 1.4), L(1.12, -1.0, 1.39), on(-1.04).add(V(s * 0.06, 0, 0.03))], [0.028, 0.026, 0.03], 12),
        // behind it the bell-crank and the rod to the plate's lug, with its bracket
        limb([L(1.137, -0.968, 1.424), L(1.1, -1.02, 1.442), L(1.055, -1.075, 1.468)], [0.019, 0.016, 0.017], 10), rod(L(1.055, -1.075, 1.468), L(1.052, -1.17, 1.482), 0.0105, 0.0105, 10), block(0.945, -0.87, 1.4, 0.06, 0.07, 0.09), rod(L(0.89, -0.86, 1.41), L(0.95, -0.86, 1.41), 0.012, 0.012, 10),
      ], silver);
      put(leg.pivot, [rod(pin(1.1), pin(1.1035), 0.048, 0.048, 26), rod(pin(0.511), pin(0.514), 0.0295, 0.0295, 18)], dark);
      {
        // two ribbed black hoses down its back with yellow marks on them, a bare pipe beside them, the fittings at their ends
        const lines = [[pin(0.84).add(V(0, 0.03, 0.05)), L(0.93, -0.6, 1.432), L(0.965, -0.85, 1.442), L(1.0, -1.05, 1.445), L(1.02, -1.13, 1.445)], [pin(0.8).add(V(0, 0.03, 0.05)), L(0.9, -0.6, 1.425), L(0.938, -0.85, 1.434), L(0.972, -1.05, 1.438), L(0.99, -1.13, 1.438)]];
        const run = lines.map((p, i) => pipe(p, i ? 0.0075 : 0.0105, 30)), curve = new THREE.CatmullRomCurve3(lines[0]);
        const ringOn = (k: number, h: number, q: number) => { const a = curve.getPointAt(k), d = curve.getTangentAt(k); return rod(a.clone().addScaledVector(d, -h / 2), a.clone().addScaledVector(d, h / 2), q, q, 8); };
        put(leg.pivot, [...run.map((h) => h.hose), ...Array.from({ length: 34 }, (_, i) => ringOn(0.16 + i * 0.022, 0.006, 0.0135))], hose, true);
        put(leg.pivot, [0.3, 0.56, 0.86].map((k) => ringOn(k, 0.024, 0.0145)), yellow, true);
        put(leg.pivot, [...run.map((h) => h.ends), tube([L(0.96, -0.56, 1.425), L(0.99, -0.72, 1.436), L(1.012, -0.9, 1.434), L(1.03, -1.08, 1.436)], 0.005, 6, 20)], steel, true);
        // two black bands high on the cylinder, the ring the jet is towed and tied down by on its outer side, the dark plate and the plug under it
        put(leg.pivot, [band(on(-0.5), on(-1.1), 0.33, 0.0805, 0.02, V(s * 0.3, 0, -1)), band(on(-0.5), on(-1.1), 0.45, 0.0805, 0.02, V(s * 0.3, 0, -1))], black, true);
        const dir = V(s * 0.9, 0, -0.44).normalize(), eye = on(-0.82).addScaledVector(dir, 0.118), side = V(dir.z, 0, -dir.x);
        put(leg.pivot, [
          strip(new THREE.TorusGeometry(0.036, 0.0095, 10, 28).applyMatrix4(new THREE.Matrix4().makeBasis(dir, V(0, 1, 0).applyAxisAngle(side, -0.55), side.clone().negate())).translate(eye.x, eye.y - 0.012, eye.z)),
          ...[-0.017, 0.017].map((e) => limb([on(-0.8).addScaledVector(dir, 0.06).addScaledVector(side, e), on(-0.805).addScaledVector(dir, 0.096).addScaledVector(side, e)], [0.026, 0.015], 10)), rod(on(-0.805).addScaledVector(dir, 0.09).addScaledVector(side, -0.03), on(-0.805).addScaledVector(dir, 0.09).addScaledVector(side, 0.03), 0.009, 0.009, 10),
        ], steel);
        const tag = label(on(-0.905), on(-0.845), 0.0785, 0.85, V(s * 1, 0, 0.35), 4);
        put(leg.pivot, [tag.sheet, rod(on(-0.94).add(V(s * 0.07, 0, 0.02)), on(-0.94).add(V(s * 0.096, 0, 0.028)), 0.017, 0.015, 14)], black, true);
        put(leg.pivot, [tag.print], ink, true);
        const nut = flange(on(-1.084), on(-2), 0.086, 0.002, 16);
        put(leg.pivot, [nut.heads, ...[1.162, 1.434].map((z, i) => rod(L(1.137, -0.963, z), L(1.137, -0.963, z + (i ? 0.012 : -0.012)), 0.021, 0.021, 6)), rod(L(1.137, -0.963, 1.225), L(1.137, -0.963, 1.24), 0.0275, 0.0275, 16), rod(L(1.137, -0.963, 1.33), L(1.137, -0.963, 1.345), 0.0275, 0.0275, 16)], gun, true);
      }

      // --- what turns with the wheel: the collar round the leg's foot, the shock sliding in it
      const turner = new THREE.Group(), held = new THREE.Group(), at = on(-1.2);
      turner.position.copy(at);
      held.position.copy(at).negate();
      leg.pivot.add(turner);
      turner.add(held);
      held.add(r.lower);
      leg.turn = { o: turner, axis: r.dir.clone(), angle: -s * MAIN.turn * D2R, from: MAIN.from };
      put(held, [
        ringAt(-1.13, 0.27, 0.0715), ringAt(-1.142, 0.03, 0.078), ringAt(-1.3, 0.018, 0.077), ringAt(-1.37, 0.034, 0.079),
        block(1.08, -1.356, 1.275, 0.15, 0.05, 0.06), rod(L(1.0, -1.356, 1.265), L(1.16, -1.356, 1.265), 0.022, 0.022, 16),
        // the unit behind it, the valves and the pale box in front
        rod(L(1.052, -1.165, 1.482), L(1.062, -1.32, 1.482), 0.026, 0.026, 16), rod(L(1.052, -1.17, 1.482), L(1.053, -1.195, 1.482), 0.032, 0.032, 16), block(1.06, -1.2, 1.44, 0.05, 0.035, 0.06), block(1.063, -1.3, 1.44, 0.05, 0.035, 0.06), block(1.066, -1.345, 1.482, 0.036, 0.03, 0.036),
        block(1.04, -1.255, 1.14, 0.12, 0.075, 0.095), block(1.045, -1.23, 1.215, 0.09, 0.05, 0.07), block(0.985, -1.3, 1.24, 0.05, 0.09, 0.1), rod(L(1.0, -1.2, 1.12), L(1.0, -1.31, 1.12), 0.013, 0.013, 10), ...[0, 1, 2].map((k) => rod(L(1.025 + k * 0.028, -1.315, 1.13), L(1.025 + k * 0.028, -1.355, 1.13), 0.011, 0.011, 10)),
      ], silver);
      put(held, [tube([L(1.0, -1.21, 1.12), L(0.97, -1.17, 1.2), L(0.98, -1.15, 1.29)], 0.0065, 6, 14), tube([L(1.08, -1.21, 1.12), L(1.1, -1.16, 1.2), L(1.09, -1.14, 1.28)], 0.0065, 6, 14)], hose, true);

      // --- the sliding shock, the axle's block and its foot, the brake
      const W = seat[0].clone().setZ(1.3575 - H.z), wx = Math.abs(W.x + H.x), wy = W.y + H.y, wz = W.z + H.z;
      put(low, [rod(on(-1.03), on(-1.5), 0.0545, 0.0545, 26)], chrome);
      put(low, [
        limb([on(-1.462), on(-1.5), on(-1.545), on(-1.585)], [0.06, 0.068, 0.068, 0.055], 24), rod(L(1.035, wy, wz), L(1.18, wy, wz), 0.055, 0.055, 24), rod(L(1.17, wy, wz), L(wx, wy, wz), 0.036, 0.034, 18),
        block(1.095, -1.525, 1.295, 0.13, 0.05, 0.05), rod(L(1.03, -1.525, 1.285), L(1.165, -1.525, 1.285), 0.02, 0.02, 14),
        block(1.112, -1.625, 1.362, 0.075, 0.05, 0.07), ...[-0.02, 0.02].map((e) => rod(L(1.112 + e, -1.64, 1.362), L(1.112 + e, -1.665, 1.362), 0.009, 0.009, 8)),
      ], silver);
      put(low, [rod(L(1.033, wy, wz), L(1.036, wy, wz), 0.034, 0.034, 20)], dark);
      {
        // the brake: its discs, the carrier with an arm to every piston (none where the leg comes down), the pipe round them
        const b = brake({ c: L(wx, wy, wz), to: V(-s, 0, 0), x: wx - 1.186, reach: 0.046, pistons: [-76, -34, 8, 48, 132, 172, 214, 256], r: 0.122, q: 0.023, disc: 0.186 });
        put(low, [b.discs], dark);
        put(low, [b.cast], gun);
        put(low, [b.caps, b.pipe], steel, true);
        put(low, [band(on(-1.4), on(-1.6), 0.42, 0.0665, 0.012, V(-s, 0, 0.3)), ...Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * Math.PI * 2; return rod(L(1.036, wy + Math.sin(a) * 0.045, wz + Math.cos(a) * 0.045), L(1.03, wy + Math.sin(a) * 0.045, wz + Math.cos(a) * 0.045), 0.0055, 0.0055, 6); })], gun, true);
      }
      put(low, [[0, 0.05], [0.035, -0.03]].map(([k, dz]) => tube([L(1.1 + k * 0.5, -1.665, 1.362), L(1.115 + k, -1.72, 1.36 + dz), L(1.15, -1.715 + k, 1.36 + dz * 2), L(1.17, -1.64, 1.36 + dz * 2)], 0.0075, 6, 18)), hose, true);
      const w = r.wheels[0];
      w.position.copy(W);
      low.add(w);
      wheel(w, WHEELS.main.r, WHEELS.main.w, s, true);
      r.extend = MAIN.stroke;

      // --- the torque links in front: two forked plates; the upper one carries the brake's lines
      {
        const a = L(1.085, -1.356, 1.265), b = L(1.1, -1.525, 1.285), l1 = 0.306, l2 = 0.302;
        const fork = (l: number, w0: number, w1: number) => {
          const c = new THREE.Shape([[-w0, 0], [w0, 0], [w1, l], [-w1, l]].map(([x, y]) => new THREE.Vector2(x, y))), h = new THREE.Path([[-w0 + 0.026, 0.05], [0, l * 0.68], [w0 - 0.026, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
          c.holes.push(h);
          return [unit(new THREE.ExtrudeGeometry(c, { depth: 0.026, bevelEnabled: false }).translate(0, 0, -0.013), l), unit(new THREE.CylinderGeometry(0.02, 0.02, w0 * 2 + 0.008, 14).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(0.019, 0.019, w1 * 2 + 0.02, 14).rotateZ(Math.PI / 2).translate(0, l, 0), l)];
        };
        const up = put(held, fork(l1, 0.066, 0.02), silver), lo = put(held, fork(l2, 0.06, 0.018), silver);
        put(up, [-0.026, 0, 0.026].flatMap((x) => [unit(new THREE.CylinderGeometry(0.0095, 0.0095, 0.11, 10).translate(x, l1 * 0.62, 0.032), l1), unit(new THREE.CylinderGeometry(0.013, 0.013, 0.03, 10).translate(x, l1 * 0.75, 0.032), l1)]), silver, true);
        // the grey box on it with its yellow lead; the brake's hoses, which loop out round the joint
        put(up, [unit(roundBox(0.1, 0.1, 0.03, 0.006).translate(0, l1 * 0.36, 0.034), l1)], steel);
        put(up, [-1, 1].flatMap((x) => [0.22, 0.5].map((y) => unit(rod(V(x * 0.038, l1 * y, 0.048), V(x * 0.038, l1 * y, 0.053), 0.005, 0.005, 6), l1))), gun, true);
        put(up, [unit(tube([V(0.05, l1 * 0.12, 0.03), V(0.066, l1 * 0.3, 0.046), V(0.06, l1 * 0.52, 0.05), V(0.03, l1 * 0.6, 0.04)], 0.0042, 6, 18), l1)], yellow, true);
        const out = (i: number) => 0.062 + i * 0.022, sides = [-1, 1].flatMap((e) => [0, 1].map((i) => [e, i] as const));
        put(up, sides.map(([e, i]) => unit(tube([V(e * (0.045 + i * 0.01), l1 * 0.06, 0.02), V(e * (out(i) + 0.014), l1 * 0.36, 0.03), V(e * (out(i) + 0.012), l1 * 0.72, 0.018), V(e * out(i), l1, 0)], 0.0072, 7, 20), l1)), hose, true);
        put(lo, sides.map(([e, i]) => unit(tube([V(e * out(i), 0, 0), V(e * (out(i) + 0.012), l2 * 0.28, 0.012), V(e * (out(i) + 0.006), l2 * 0.66, 0.012), V(e * (0.045 + i * 0.01), l2 * 0.97, 0)], 0.0072, 7, 20), l2)), hose, true);
        r.links = { upper: up, lower: lo, a, b, l1, l2, pole: V(0, 0, -1), across: V(1, 0, 0) };
      }

      // --- the drag strut in front: two channelled bars that fold back at their joint, the lock's link and spring on the lower one
      {
        const p = V(s * 0.612, -0.385, 0.835), k = V(s * 0.72, -0.735, 1.1), q = V(s * 0.895, -1.11, 1.385), l1 = p.distanceTo(k) + 0.001, l2 = k.distanceTo(q) + 0.001;
        const bar = (l: number, w0: number, w1: number, t: number) => {
          const c = (x: number, th: number, e: number) => unit(new THREE.ExtrudeGeometry(new THREE.Shape([[-w0 / 2 + e, 0.02 + e], [w0 / 2 - e, 0.02 + e], [w1 / 2 - e, l - 0.02 - e], [-w1 / 2 + e, l - 0.02 - e]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: th, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x, 0, 0), l);
          return [c(-t / 2, 0.009, 0), c(t / 2 - 0.009, 0.009, 0), c(-t / 2, t, 0.014), ...[[0, w0], [l, w1]].map(([y, d]) => unit(new THREE.CylinderGeometry(d * 0.56, d * 0.56, t + 0.012, 18).rotateZ(Math.PI / 2).translate(0, y, 0), l))];
        };
        const up = put(v.body, bar(l1, 0.07, 0.074, 0.05), silver), lo = put(v.body, bar(l2, 0.072, 0.056, 0.052), silver);
        put(up, [unit(new THREE.CylinderGeometry(0.022, 0.022, 0.068, 16).rotateZ(Math.PI / 2).translate(0, l1, 0), l1), unit(new THREE.CylinderGeometry(0.018, 0.018, 0.066, 16).rotateZ(Math.PI / 2), l1)], dark);
        // (the round boss half way along the lower bar)
        put(lo, [unit(new THREE.CylinderGeometry(0.021, 0.021, 0.06, 20).rotateZ(Math.PI / 2).translate(0, l2 * 0.36, 0), l2), unit(new THREE.CylinderGeometry(0.0125, 0.0125, 0.064, 6).rotateZ(Math.PI / 2).translate(0, l2, 0), l2)], gun, true);
        brace('fold', up, lo, p, q, l1, l2, V(0, 0.35, 1));
        // (the spring lies beside the lower bar, behind it: which way that is in the bar's own frame)
        const d = q.clone().sub(k).normalize(), back = V(0, d.z, -d.y).multiplyScalar(-1).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d).invert()).setY(0).normalize().multiplyScalar(-0.075);
        const coil: THREE.Vector3[] = [], n = 11;
        for (let i = 0; i <= n * 10; i++) { const a = (i / 10) * Math.PI * 2; coil.push(V(back.x + Math.cos(a) * 0.024, 0.14 + (i / (n * 10)) * 0.2, back.z + Math.sin(a) * 0.024)); }
        const y3 = (y: number) => V(back.x, y, back.z);
        put(lo, [unit(tube(coil, 0.0055, 5, n * 14), l2), unit(rod(y3(0.05), y3(0.44), 0.009, 0.009, 10), l2), ...[[0.12, 0.14], [0.34, 0.36]].map(([a, b]) => unit(rod(y3(a), y3(b), 0.03, 0.03, 14), l2)), unit(rod(V(0, 0.44, 0), y3(0.44), 0.012, 0.012, 8), l2)], steel, true);
        const lockBar = (l: number, w0: number) => [...[-0.018, 0.018].map((x) => unit(new THREE.BoxGeometry(0.009, l, w0).translate(x, l / 2, 0), l)), ...[0, l].map((y) => unit(new THREE.CylinderGeometry(w0 * 0.62, w0 * 0.62, 0.052, 14).rotateZ(Math.PI / 2).translate(0, y, 0), l))];
        const m1 = put(v.body, lockBar(0.23, 0.034), silver), m2 = put(v.body, lockBar(0.12, 0.03), silver);
        r.locks = [{ m1, m2, a: L(0.8, -0.585, 1.37), l1: 0.23, l2: 0.125, pole: V(0, -1, 0) }];
        leg.hideWhenUp.push(m1, m2);
        // the jack that pulls the leg up, above it
        const jl = 0.43, jr = 0.44;
        brace('jack', put(v.body, [lz([[0.001, -0.03], [0.026, -0.03], [0.026, 0.02], [0.036, 0.03], [0.036, jl - 0.06], [0.04, jl - 0.055], [0.04, jl - 0.01], [0.03, jl], [0.001, jl]], jl)], silver), put(v.body, [lz([[0.001, -0.022], [0.024, -0.022], [0.024, 0.02], [0.017, 0.03], [0.017, jr], [0.001, jr]], jr)], chrome), V(s * 0.705, -0.335, 0.735), V(s * 0.712, -0.395, 1.322), jl, jr);
      }
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), k = NOSE.down[2] / NOSE.down[1];
      leg.axis.set(1, 0, 0);
      leg.retractDeg = NOSE.swing;
      r.dir.set(...NOSE.down).normalize();
      /** on the leg's line at height y, `z` behind it, `x` beside it */
      const c = (y: number, x = 0, z = 0) => L(x, y, H.z + (y - H.y) * k + z);
      const block = (p: THREE.Vector3, a: number, h: number, l: number, lean = 0, e = 0.01) => strip(roundBox(a, h, l, Math.min(e, a * 0.3, h * 0.3, l * 0.3)).rotateX(lean).translate(p.x, p.y, p.z));
      const tilt = Math.atan2(-NOSE.down[2], -NOSE.down[1]);
      // the trunnion: a plate with four holes under a saddle, from two eyes down to the barrel
      {
        const o = new THREE.Shape(), half: P2[] = [[0.095, -0.5], [0.165, -0.3], [0.24, -0.09], [0.292, -0.05], [0.292, 0.055], [0.215, 0.055], [0.15, -0.01], [0, -0.05]], all = [...half, ...half.slice(0, -1).reverse().map(([x, y]): P2 => [-x, y])];
        all.forEach(([x, y], i) => (i ? o.lineTo(x, y) : o.moveTo(x, y)));
        o.closePath();
        for (const [x, y, q] of [[0.155, -0.1, 0.034], [-0.155, -0.1, 0.034], [0.11, -0.245, 0.024], [-0.11, -0.245, 0.024]]) o.holes.push(new THREE.Path().absarc(x, y, q, 0, Math.PI * 2, true) as THREE.Path);
        const web = new THREE.ExtrudeGeometry(o, { depth: 0.044, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1, curveSegments: 14 }).translate(0, 0, -0.022).rotateX(tilt);
        put(leg.pivot, [strip(web), ...[-1, 1].flatMap((e) => [rod(V(e * 0.235, 0, 0), V(e * 0.298, 0, 0), 0.052, 0.052, 22), limb([V(e * 0.262, -0.02, 0), c(-0.6, e * 0.165), c(-0.8, e * 0.085)], [0.042, 0.03, 0.025], 12)]),
          // the barrel with its bands, the steering housing round its foot, the lug behind for the drag strut
          rod(c(-0.5), c(-1.03), 0.084, 0.072, 26), rod(c(-0.6), c(-0.622), 0.089, 0.088, 26), rod(c(-0.76), c(-0.782), 0.083, 0.083, 26), rod(c(-0.93), c(-0.95), 0.081, 0.081, 26),
          limb([c(-1.02), c(-1.08), c(-1.16), c(-1.23)], [0.076, 0.094, 0.096, 0.086], 24), rod(c(-1.25), c(-1.318), 0.086, 0.084, 26), rod(c(-1.335), c(-1.4), 0.074, 0.072, 26),
          ...[-0.03, 0.03].map((e) => limb([c(-1.14, e, 0.05), L(e, -1.24, -3.325), L(e, -1.252, -3.318)], [0.05, 0.034, 0.028], 12)), rod(L(-0.05, -1.25, -3.325), L(0.05, -1.25, -3.325), 0.015, 0.015, 12),
          // the steering motors: a drum on either side with its towing stub, the valve block in front
          ...[-1, 1].flatMap((e) => [rod(c(-1.12, e * 0.07, -0.02), c(-1.12, e * 0.118, -0.02), 0.047, 0.045, 22), rod(c(-1.215, e * 0.08, -0.02), c(-1.215, e * 0.206, -0.02), 0.021, 0.02, 16), rod(c(-1.215, e * 0.19, -0.02), c(-1.215, e * 0.207, -0.02), 0.024, 0.024, 16)]),
          block(c(-1.05, 0.02, -0.13), 0.1, 0.05, 0.06, tilt), block(c(-1.13, -0.03, -0.125), 0.06, 0.09, 0.06, tilt), block(c(-1.17, 0.045, -0.12), 0.05, 0.06, 0.05, tilt), rod(c(-0.99, 0.03, -0.145), c(-1.1, 0.03, -0.145), 0.017, 0.017, 12), rod(c(-1.01, -0.04, -0.14), c(-1.09, -0.04, -0.14), 0.015, 0.015, 12), rod(c(-1.275, 0.02, -0.1), c(-1.275, 0.15, -0.06), 0.022, 0.022, 14), block(c(-1.275, 0.03, -0.09), 0.11, 0.05, 0.05, tilt),
          rod(c(-1.365, -0.05, -0.07), c(-1.365, 0.05, -0.07), 0.02, 0.02, 14), ...[-1, 1].map((e) => block(c(-1.365, e * 0.06, -0.03), 0.02, 0.05, 0.1, tilt)), rod(L(-0.075, -1.405, -3.32), L(0.075, -1.405, -3.32), 0.02, 0.02, 14), ...[-1, 1].map((e) => limb([c(-1.375, e * 0.06, 0.03), L(e * 0.062, -1.405, -3.32)], [0.026, 0.024], 10)),
          // brackets of the lamps
          ...[-1, 1].flatMap((e) => [block(c(-0.82, e * 0.125, -0.03), 0.085, 0.09, 0.06, tilt), rod(c(-0.835, e * 0.05), c(-0.835, e * 0.1), 0.02, 0.02, 10), block(c(-1.075, e * 0.115, 0.0), 0.075, 0.018, 0.1, tilt)]),
        ], silver);
      }
      {
        // black bands, the data plate, bolts round the steering housing, the motors' caps
        put(leg.pivot, [band(c(-0.5), c(-1.03), 0.36, 0.0805, 0.016, V(1, 0, 0.4)), band(c(-0.5), c(-1.03), 0.64, 0.078, 0.016, V(1, 0, 0.4)), ...[-1, 1].map((e) => rod(c(-1.12, e * 0.117, -0.02), c(-1.12, e * 0.1235, -0.02), 0.036, 0.034, 22))], black, true);
        const tag = label(c(-0.9), c(-0.82), 0.079, 0.9, V(0, 0, 1), 5), nut = flange(c(-1.248), c(-2), 0.0875, 0.002, 16);
        put(leg.pivot, [tag.sheet], black, true);
        put(leg.pivot, [tag.print], ink, true);
        put(leg.pivot, [nut.heads, rod(c(-1.32), c(-1.334), 0.078, 0.078, 26), ...[-1, 1].map((e) => rod(c(-1.12, e * 0.1235, -0.02), c(-1.12, e * 0.13, -0.02), 0.012, 0.012, 6))], gun, true);
        // hoses that loop behind the links
        const run = [-1, 1].map((e) => pipe([c(-1.2, e * 0.05, 0.1), c(-1.22, e * 0.06, 0.15), c(-1.29, e * 0.066, 0.175), c(-1.36, e * 0.055, 0.15), c(-1.385, e * 0.045, 0.1)], 0.0078, 26));
        put(leg.pivot, run.map((h) => h.hose), hose, true);
        put(leg.pivot, run.map((h) => h.ends), steel, true);
      }
      // the two square lamps, tipped down a little
      for (const e of [-1, 1]) {
        const p = c(-0.965, e * 0.13, -0.05), a = tilt - 0.3;
        put(leg.pivot, [strip(roundBox(0.092, 0.2, 0.09, 0.014).rotateX(a).translate(p.x, p.y, p.z))], silver);
        const glass = (w: number, h: number, dz: number) => strip(roundBox(w, h, 0.006, 0.0025).translate(0, 0, dz).rotateX(a).translate(p.x, p.y, p.z));
        put(leg.pivot, [glass(0.08, 0.186, -0.044)], dark);
        put(leg.pivot, [glass(0.07, 0.174, -0.0475)], pm.lens).receiveShadow = false;
      }
      // hoses: from the bay down the barrel's back and sides to the steering
      put(leg.pivot, [
        ...[-0.05, -0.028, 0.028, 0.05].map((x, i) => tube([L(x * 2.4, -0.24 - (i % 2) * 0.02, -3.2), c(-0.42, x * 1.6, 0.085), c(-0.62, x, 0.095), c(-0.85, x, 0.09), c(-1.03, x * 0.9, 0.095)], 0.0085, 6, 26)),
        ...[-1, 1].flatMap((e) => [tube([c(-0.6, e * 0.09, 0.05), c(-0.7, e * 0.12, 0.04), c(-0.78, e * 0.13, 0.03)], 0.007, 6, 14), tube([c(-1.03, e * 0.07, 0.06), c(-1.0, e * 0.1, 0), c(-1.02, e * 0.08, -0.08), c(-1.05, e * 0.04, -0.12)], 0.0085, 6, 18)]),
      ], hose, true);
      put(low, [rod(c(-1.13), c(-1.6), 0.044, 0.044, 24)], chrome);
      const W = seat, ay = W[0].y + H.y, az = W[0].z + H.z, wx = WHEELS.nose.x;
      put(low, [
        limb([c(-1.53), c(-1.55), L(0, -1.63, az - 0.045), L(0, -1.67, az - 0.03)], [0.052, 0.06, 0.06, 0.05], 22), rod(L(0, -1.66, az - 0.03), L(0, -1.772, az), 0.05, 0.047, 20), rod(L(-wx - 0.02, ay, az), L(wx + 0.02, ay, az), 0.03, 0.03, 18), ...[-1, 1].map((e) => rod(L(e * 0.075, ay, az), L(e * 0.1, ay, az), 0.045, 0.042, 18)),
        rod(L(-0.07, -1.57, -3.46), L(0.07, -1.57, -3.46), 0.022, 0.022, 14), block(L(0, -1.57, -3.47), 0.11, 0.05, 0.05),
      ], silver);
      {
        const a = L(0, -1.405, -3.32), b = L(0, -1.57, -3.445), l1 = 0.262, l2 = 0.292;
        const fork = (l: number, w0: number, w1: number) => [...[-1, 1].map((e) => unit(limb([V(e * w0, 0, 0), V(e * w0 * 0.92, l * 0.4, 0), V(e * w1, l, 0)], [0.018, 0.015, 0.015], 10), l)), unit(new THREE.CylinderGeometry(0.0185, 0.0185, w0 * 2 + 0.03, 14).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(0.02, 0.02, w1 * 2 + 0.035, 14).rotateZ(Math.PI / 2).translate(0, l, 0), l), unit(new THREE.BoxGeometry(w1 * 2 + 0.02, 0.05, 0.012).translate(0, l * 0.8, 0), l)];
        const up = put(leg.pivot, fork(l1, 0.06, 0.03), gun), lo = put(leg.pivot, fork(l2, 0.055, 0.03), gun);
        // (three plugs on the upper one, with their leads)
        put(up, [-0.024, 0, 0.024].flatMap((x) => [unit(new THREE.CylinderGeometry(0.01, 0.01, 0.075, 10).translate(x, l1 * 0.82, 0.04), l1), unit(new THREE.CylinderGeometry(0.0125, 0.0125, 0.022, 10).translate(x, l1 * 0.9, 0.04), l1)]).concat([unit(new THREE.BoxGeometry(0.075, 0.03, 0.03).translate(0, l1 * 0.72, 0.028), l1)]), silver, true);
        put(up, [-0.024, 0.024].map((x) => unit(tube([V(x, l1 * 0.68, 0.04), V(x * 1.2, l1 * 0.5, 0.055), V(x, l1 * 0.3, 0.03), V(x * 0.6, l1 * 0.2, 0.0)], 0.0065, 6, 14), l1)), hose, true);
        r.links = { upper: up, lower: lo, a, b, l1, l2, pole: V(0, 0, 1) };
      }
      r.wheels.forEach((w, i) => { w.position.copy(W[i]).setX(i ? wx : -wx); low.add(w); wheel(w, WHEELS.nose.r, WHEELS.nose.w, i ? 1 : -1, false); });
      r.extend = NOSE.stroke;
      // the drag strut that is the jack as well: its barrel from the bay's end, the white rod out of it to the leg, a unit and leads on its side
      const l1 = 0.76, l2 = 0.74, barrel = put(v.body, [lz([[0.001, -0.026], [0.03, -0.026], [0.03, 0.03], [0.034, 0.05], [0.034, 0.44], [0.038, 0.445], [0.038, 0.47], [0.034, 0.475], [0.034, 0.6], [0.041, 0.605], [0.041, l1], [0.001, l1]], l1)], silver);
      put(barrel, [unit(rod(V(0, 0.5, 0.058), V(0, 0.62, 0.058), 0.014, 0.014, 12), l1), unit(rod(V(0, 0.42, 0.058), V(0, 0.5, 0.058), 0.008, 0.008, 10), l1), unit(roundBox(0.06, 0.035, 0.07, 0.008).translate(0, 0.62, 0.03), l1), unit(roundBox(0.09, 0.016, 0.03, 0.005).translate(0, 0.14, 0), l1)], silver, true);
      put(barrel, [unit(tube([V(0.02, 0.02, 0.045), V(0.035, 0.14, 0.04), V(0.02, 0.3, 0.055), V(0, 0.42, 0.058)], 0.0055, 6, 16), l1)], hose, true);
      brace('jack', barrel, put(v.body, [lz([[0.001, -0.028], [0.028, -0.028], [0.028, 0.03], [0.0265, 0.035], [0.0265, l2], [0.001, l2]], l2)], silver), V(0, -0.49, -2.965), V(0, -1.25, -3.325), l1, l2);
    }
  }
}

/** a bay with a dark seal round its mouth: seen through the joints round the shut doors, its pale lip would shine */
function sealed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < belly(p.getX(i), p.getZ(i)) + 0.02) c.setXYZ(i, c.getX(i) * 0.06, c.getY(i) * 0.06, c.getZ(i) * 0.06);
  return g;
}
/** a shallow dish pressed into a door's inner panel (whose hole it fills): a sloped wall down to a floor */
function dish(f: Face, o: P2[]): THREE.BufferGeometry[] {
  const i = offsetLoop(o, -0.03), n = o.length, pos: number[] = [], at = ([z, x]: P2, h: number) => { const q = f(z, x); return q.p.addScaledVector(q.n, 0.012 + h); };
  const up = f(o[0][0], o[0][1]).n;
  for (let k = 0; k < n; k++) {
    const m = (k + 1) % n, a = at(o[k], 0.02), b = at(o[m], 0.02), c = at(i[m], 0.0105), d = at(i[k], 0.0105);
    const inward = b.clone().sub(a).cross(d.clone().sub(a)).dot(up) > 0;
    for (const t of inward ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) pos.push(t.x, t.y, t.z);
  }
  const wall = new THREE.BufferGeometry();
  wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wall.computeVertexNormals();
  return [tint(wall, 0.8), tint(press(f, offsetLoop(o, -0.0295), [], 0.0105), 0.94)];
}
/** an outline with its corners rounded off */
function round(p: P2[], r = 0.05): P2[] {
  return p.flatMap((c, i) => {
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], to = (q: P2): P2 => { const d = Math.hypot(q[0] - c[0], q[1] - c[1]), k = Math.min(r, d * 0.45) / d; return [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]; }, u = to(a), w = to(b);
    return [0, 0.25, 0.5, 0.75, 1].map((t): P2 => [0, 1].map((j) => u[j] * (1 - t) ** 2 + 2 * c[j] * t * (1 - t) + w[j] * t * t) as P2);
  });
}
/** an oval, `a` by `b`, turned by `t`, as an outline [z, x] */
const turned = (z: number, x: number, a: number, b: number, t: number): P2[] => Array.from({ length: 24 }, (_, k): P2 => { const q = (k / 24) * Math.PI * 2, u = Math.cos(q) * a, w = Math.sin(q) * b; return [z + u * Math.cos(t) - w * Math.sin(t), x + u * Math.sin(t) + w * Math.cos(t)]; });

/** A wheel (its axle along x, its face to the side `s`): the main one's hub is a disc with nine round holes inside a broad rim, the nose wheels' a pale dish round a dark, hollow hub. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, main: boolean): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (main ? 0.545 : 0.61), hub = new THREE.MeshStandardMaterial({ color: 0xc3c5c4, roughness: 0.5, metalness: 0.15 }), dark = new THREE.MeshStandardMaterial({ color: main ? 0x141617 : 0x4b4f50, roughness: 0.7, metalness: 0.25 });
  const prof: P2[] = [[rim, -hw * 0.78], [rim + (r - rim) * 0.3, -hw * 0.97], [r - hw * 0.5, -hw], [r - hw * 0.14, -hw * 0.82]];
  for (let k = 0; k <= 24; k++) {
    const x = -hw * 0.74 + (k / 24) * hw * 1.48;
    prof.push([r - ([-0.42, 0, 0.42].some((g) => Math.abs(x / hw - g) < 0.035) ? 0.007 : 0) - 0.012 * (x / hw) ** 4, x]);
  }
  prof.push([r - hw * 0.14, hw * 0.82], [r - hw * 0.5, hw], [rim + (r - rim) * 0.3, hw * 0.97], [rim, hw * 0.78]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    to.add(o);
  };
  // (drawn facing +z, then turned to the side the wheel shows)
  const out = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2));
  add([lathe(prof, 56).rotateY(Math.PI / 2)], pm.tire);
  if (main) {
    // the main wheel, off photographs of the Rafale C: nine round holes through a dark steel plate, a pale rim with its two steps, a dark cap
    const R0 = rim * 0.985, c = castWheel({ R: R0, hw, s, holes: 9, at: 0.535, size: [0.088, 0.088], face: 0.66, edge: 0.76, bolts: 18, boltAt: 0.695, split: true }), q = c.face, metal = new THREE.MeshStandardMaterial({ color: 0x6d7273, roughness: 0.42, metalness: 0.5 }), cap = new THREE.MeshStandardMaterial({ color: 0x3f4344, roughness: 0.5, metalness: 0.4 });
    const steps = (p: P2[]) => out(lathe([...p].reverse(), 40));
    add([c.rim!], new THREE.MeshStandardMaterial({ color: 0xa3a8a9, roughness: 0.4, metalness: 0.35 }));
    add([c.cast, steps([[R0 * 0.27, q + 0.016], [R0 * 0.3, q + 0.014], [R0 * 0.35, q + 0.003], [R0 * 0.37, q - 0.001]])], metal);
    add([steps([[0.001, q + 0.034], [R0 * 0.2, q + 0.033], [R0 * 0.235, q + 0.028], [R0 * 0.24, q + 0.01]]), c.well], cap);
    add([c.bolts, ...Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * Math.PI * 2; return out(new THREE.CylinderGeometry(R0 * 0.019, R0 * 0.019, 0.006, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * R0 * 0.29, Math.sin(a) * R0 * 0.29, q + 0.016)); })], dark);
    return;
  }
  const R = rim * 0.985, f = hw * 0.42;
  const inner = out(lathe([[R * 1.05, -hw * 0.74], [R * 1.03, -hw * 0.84], [R * 0.92, -hw * 0.8], [R * 0.86, -hw * 0.3]].reverse() as P2[], 40));
  add([inner, out(lathe([[R * 1.05, hw * 0.76], [R * 1.02, hw * 0.92], [R * 0.95, hw * 0.94], [R * 0.86, hw * 0.7], [R * 0.7, f + 0.004], [R * 0.66, f]], 40))], hub);
  add([out(lathe([[R * 0.665, f - 0.001], [R * 0.6, f - 0.004], [R * 0.42, f - 0.004], [R * 0.4, f + 0.01], [R * 0.3, f + 0.014], [R * 0.23, f + 0.014], [R * 0.21, f + 0.006], [R * 0.2, f - 0.03], [0.001, f - 0.03]], 32)), ...Array.from({ length: 6 }, (_, k) => { const a = (k / 6) * Math.PI * 2; return out(new THREE.CylinderGeometry(R * 0.045, R * 0.045, 0.012, 8).rotateX(Math.PI / 2).translate(Math.cos(a) * R * 0.52, Math.sin(a) * R * 0.52, f)); }),
    out(new THREE.CircleGeometry(R * 0.95, 32).rotateY(Math.PI).translate(0, 0, -hw * 0.3))], dark);
}
