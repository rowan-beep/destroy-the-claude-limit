// The F-35A's two weapon bays: openings cut in the belly along the doors' outlines (saw-toothed at both ends, a joggled joint between
// the two doors), an inner door on goose-neck arms from the keel side and an outer one from the bay's outer edge, and the bay itself:
// deep on the outer side for a bomb, its roof stepping down under the intake's duct toward the middle, where the missile hangs.
// Outlines, depths and the fittings' places were measured on the player's 3D model of the jet (numbers only).
// GUESS: how far the doors open (72 and 90 degrees: clear of the main legs and of each other), what the small boxes are.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, join, strip, rod, tube, roundBox, modelDensity } from './kit';
import { frame } from './f15exBays';
import { press, Bay, trough, bulkhead, type Face, type Tint } from './f16Gear';
import { limb, opening, mirrorPlan, slabZ } from './fa18Gear';
import { along, belly, foot, grow, inside, inward, lip, round, ACROSS } from './f35aGear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// The doors' outlines from below, [x, z], right side.
const JOINT: P2[] = [[0.8125, -2.068], [0.9035, -0.664], [0.965, -0.56], [1.03, 0.321], [0.9815, 0.441], [1.056, 1.6535], [1.128, 1.816], [1.118, 2.271]];
export const INNER: P2[] = [[0.5525, -2.263], ...JOINT, [0.985, 2.333], [0.7215, 2.18], [0.715, 1.9525], [0.504, 1.8225], [0.465, 0.815], [0.4875, 0.685], [0.429, -0.9075], [0.377, -1.07], [0.364, -1.931]];
export const OUTER: P2[] = [[0.975, -2.175], [1.235, -2.0125], [1.36, -1.704], [1.425, -1.81], [1.544, 1.816], [1.513, 2.096], [1.446, 2.3165], [1.3325, 2.261], [1.209, 2.3425], ...[...JOINT].reverse()];
const MOUTH: P2[] = [...OUTER.slice(0, 10), ...INNER.slice(9), INNER[0], JOINT[0]];

export function buildBays35(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy has its doors shut for good: its belly stays whole)
  if (modelDensity() < 1) return;
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const white = std(0xc3c5c1, 0.45, 0.1), rib = std(0xc4c6c1, 0.5, 0.06, { vertexColors: true }), dark = std(0x24272a, 0.6, 0.25);
  const bayMat = std(0xb8b9b4, 0.72, 0.05, { vertexColors: true, side: THREE.DoubleSide });
  const xi = along([[-2.1, 0.5], [-1.931, 0.375], [-1.07, 0.387], [-0.9075, 0.44], [0.685, 0.498], [0.815, 0.476], [1.8225, 0.515], [1.9525, 0.725], [2.2, 0.76]]), xo = along([[-2.1, 1.08], [-2.0125, 1.22], [-1.704, 1.35], [-1.65, 1.42], [1.816, 1.534], [2.096, 1.503], [2.2, 1.47]]);
  // the roof: low under the intake's duct in front, stepping up outboard and aft
  const under = along([[-2.2, -0.62], [-1.95, -0.585], [-1.6, -0.53], [-1.2, -0.46], [-1.0, -0.44], [-0.6, -0.3], [-0.3, -0.2], [2.3, -0.2]]), outer = along([[-2.2, -0.62], [-1.95, -0.585], [-1.55, -0.2], [2.3, -0.17]]);
  for (const s of [-1, 1] as const) {
    const bay = s < 0 ? 'left' : 'right', X = (x: number) => s * x, P = (z: number, x: number): P2 => [z, X(x)];
    const door = (plan: P2[], h0: THREE.Vector3, h1: THREE.Vector3, open: number, out: number, dishes: P2[][], arms: { z: number; a: number }[], more: (f: Face, hinge: THREE.Vector3) => THREE.BufferGeometry[]) => {
      const mp = mirrorPlan(s, plan), hinge = h0.clone().add(h1).multiplyScalar(0.5), axis = h1.clone().sub(h0).normalize();
      hinge.x *= s;
      if (s < 0) axis.set(axis.x, -axis.y, -axis.z);
      axis.multiplyScalar(out);
      const skin = opening(v, paint, mp, -0.45), face: Face = (z, x) => ({ p: V(x, belly(x, z), z).sub(hinge), n: inward(x, z) }), panel = grow(plan, -0.045).map(([x, z]): P2 => P(z, x));
      const lined = inside(skin, mp, hinge, face, panel, dishes);
      v.addBayDoor(skin, paint, hinge, axis, bay, open);
      const pivot = v.bayDoors[v.bayDoors.length - 1].pivot;
      const put = (gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
        const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
        o.receiveShadow = true;
        if (detail) o.userData.detail = true;
        pivot.add(o);
      };
      put(lined, rib, true);
      // its arms: a rib across the door, up over the edge to the hinge
      const e = along(plan === INNER ? [[-1.931, 0.364], [-1.07, 0.377], [-0.9075, 0.429], [0.685, 0.4875], [0.815, 0.465], [1.8225, 0.504]] : [[-1.81, 1.425], [1.816, 1.544]]), g: THREE.BufferGeometry[] = [];
      for (const { z, a } of arms) {
        const f = (u: number, h: number) => { const q = face(z, X(e(z) + (plan === INNER ? u : -u))); return q.p.addScaledVector(q.n, h); };
        const h = axis.clone().multiplyScalar((z - hinge.z) / axis.z), k = X(plan === INNER ? 0.016 : -0.016);
        g.push(limb([f(a, 0.022), f(a * 0.62, 0.05), f(a * 0.3, 0.09), h.clone().add(V(k, 0.05, 0)), h.clone().add(V(-k * 0.4, 0.024, 0)), h], [0.015, 0.02, 0.025, 0.022, 0.018, 0.018], 8), rod(h.clone().add(V(0, 0, -0.03)), h.clone().add(V(0, 0, 0.03)), 0.022, 0.022, 14), press(face, slabZ(z - 0.024, z + 0.024, X(e(z) + (plan === INNER ? a * 0.45 : -a * 0.45)), X(e(z) + (plan === INNER ? a + 0.06 : -a - 0.06))), [], 0.03));
      }
      put(g, white, true);
      put(more(face, hinge), dark, true);
    };
    // the inner door turns about the keel side's edge; its latches stand at both ends
    door(INNER, V(0.338, -0.838, -1.93), V(0.475, -0.982, 1.82), 90, -1, [
      round([P(-1.93, 0.45), P(-1.95, 0.74), P(-0.7, 0.82), P(-0.6, 0.88), P(0.3, 0.945), P(0.4, 0.9), P(1.66, 0.975), P(1.75, 0.62), P(0.84, 0.545), P(0.62, 0.565), P(-0.86, 0.505), P(-1.08, 0.45)], 0.06),
    ], [{ z: -1.66, a: 0.3 }, { z: -0.71, a: 0.32 }, { z: 0.39, a: 0.32 }, { z: 1.24, a: 0.34 }, { z: 1.7, a: 0.34 }], (f, hinge) => [[-2.12, 0.58], [2.16, 0.98]].flatMap(([z, x]) => { const q = f(z, X(x)), p = q.p.clone().addScaledVector(q.n, 0.045); return [strip(roundBox(0.05, 0.05, 0.08, 0.01).translate(p.x, p.y, p.z)), rod(p.clone().add(V(-0.04, 0.02, 0)), p.clone().add(V(0.04, 0.02, 0)), 0.014, 0.014, 10)]; }).concat([
      // the missile's launcher hangs from the two middle arms
      strip(roundBox(0.05, 0.05, 1.12, 0.012).translate(X(0.6) - hinge.x, belly(0.6, -0.16) + 0.085 - hinge.y, -0.16 - hinge.z)),
    ]));
    // the outer door: beside its hinge a hexagon plate with four bolts, at its rear end a dark grille
    door(OUTER, V(1.43, -0.69, -1.7), V(1.538, -0.555, 1.8), 72, 1, [
      round([P(-1.95, 0.99), P(-1.8, 1.17), P(-1.58, 1.28), P(-1.1, 1.36), P(-0.98, 1.29), P(0.25, 1.32), P(0.4, 1.41), P(1.66, 1.42), P(1.62, 1.13), P(0.44, 1.05), P(0.32, 1.1), P(-0.54, 1.03), P(-0.66, 0.97), P(-1.95, 0.89)], 0.05),
    ], [{ z: -1.6, a: 0.42 }, { z: -0.64, a: 0.32 }, { z: -0.18, a: 0.32 }, { z: 1.26, a: 0.42 }, { z: 1.69, a: 0.14 }], (f) => [
      ...[-0.87, -0.64, -0.4, -0.16, 0.08].map((z) => { const q = f(z, X(along([[-1.81, 1.385], [1.816, 1.5]])(z))); return rod(q.p.clone().addScaledVector(q.n, 0.02), q.p.clone().addScaledVector(q.n, 0.05), 0.013, 0.013, 10); }),
      strip(press(f, slabZ(1.86, 2.08, X(1.28), X(1.4)), [], 0.031)),
    ]);

    // the bay
    const b = new Bay(), mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse()), Z0 = -2.07, Z1 = 2.2;
    const right = (z: number): P2[] => {
      const a = xi(z), c = xo(z), u = under(z), o = outer(z), w = Math.min(c - 0.14, 1.19);
      return [foot(a, z), [a - 0.022, belly(a, z) + 0.05], [a - 0.03, Math.min(-0.72, u - 0.12)], [a, Math.min(-0.55, u - 0.03)], [a + 0.08, u], [0.72, u], [0.86, u + (o - u) * 0.25], [0.95, u + (o - u) * 0.7], [1.03, o], [w, o], [w + (c + 0.012 - w) * 0.55, o + (belly(c, z) + 0.05 - o) * 0.5], [c + 0.012, belly(c, z) + 0.05], foot(c, z)];
    };
    const sec = (z: number) => mir(right(z)), upper = (z: number) => mir(right(z).slice(2, -1));
    const zs = [Z0, -2.0125, -1.931, -1.704, -1.55, -1.3, -1.07, -0.9075, -0.6, -0.3, 0, 0.35, 0.685, 0.815, 1.2, 1.6, 1.8225, 1.9525, 2.096, Z1];
    b.add(trough(sec, zs), 0.8);
    for (const z of [Z0, Z1]) b.add(bulkhead(sec(z), mir(ACROSS.map((t): P2 => { const x = xi(z) + (xo(z) - xi(z)) * t; return foot(x, z); })), z), 0.86);
    const hole: P2[] = [...zs.map((z): P2 => [xo(z), z]), ...[...zs].reverse().map((z): P2 => [xi(z), z])];
    b.add(strip(lip(MOUTH.map(([x, z]): P2 => [X(x), z]), hole.map(([x, z]): P2 => [X(x), z]))), 1.1);
    for (const [z, w, dp, t] of [[-1.8, 0.02, 0.03, 0.8], [-1.32, 0.035, 0.06, 1.05], [-0.95, 0.02, 0.03, 0.8], [-0.55, 0.02, 0.03, 0.8], [-0.12, 0.035, 0.05, 1.05], [0.3, 0.02, 0.03, 0.8], [0.72, 0.02, 0.03, 0.8], [1.04, 0.035, 0.06, 1.05], [1.4, 0.02, 0.03, 0.8], [1.64, 0.035, 0.06, 1.05], [1.98, 0.02, 0.03, 0.8]]) b.add(frame(upper(z), z, dp, w), t);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.08) => b.add(roundBox(w, h, l, Math.min(0.012, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => b.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 8, 36), t);
    const buff: Tint = [0.92, 0.9, 0.82], red: Tint = [0.55, 0.12, 0.1], gold: Tint = [0.62, 0.48, 0.16];
    // stringers along the roof and the slanted wall
    for (const x of [1.08, 1.16]) for (const [a, c] of [[-1.5, 0.3], [0.3, 2.18]]) b.add(new THREE.BoxGeometry(0.01, 0.022, c - a).translate(X(x), outer((a + c) / 2) - 0.012, (a + c) / 2), 0.75);
    for (const t of [0.3, 0.6]) b.add(tube([-1.5, -0.5, 0.5, 1.4, 2.15].map((z) => { const c = xo(z), w = Math.min(c - 0.14, 1.19), o = outer(z), k = t / 0.55; return V(X(k < 1 ? w + (c + 0.012 - w) * 0.55 * k : w + (c + 0.012 - w) * (0.55 + (k - 1) * 0.45)) - s * 0.01, o + (belly(c, z) + 0.05 - o) * (k < 1 ? 0.5 * k : 0.5 + (k - 1) * 0.5), z); }), 0.009, 5, 20), 0.75);
    // the big pale air pipes: one forward along the inner wall, one aft that dips round the frame
    pipe(0.042, buff, [0.5, -0.68, -2.05], [0.47, -0.69, -1.7], [0.45, -0.7, -1.35], [0.47, -0.66, -1.08], [0.56, -0.6, -0.92]);
    pipe(0.042, buff, [0.66, -0.36, 0.28], [0.7, -0.42, 0.52], [0.86, -0.44, 0.86], [0.88, -0.44, 1.1], [0.74, -0.45, 1.42], [0.78, -0.46, 1.8], [0.8, -0.47, 2.19]);
    for (const [x, y, z] of [[0.46, -0.695, -1.5], [0.78, -0.43, 0.68], [0.8, -0.445, 1.27]] as const) b.add(rod(V(X(x), y, z - 0.01), V(X(x), y, z + 0.01), 0.049, 0.049, 16), red);
    // black bundles with gold clips
    for (let k = 0; k < 3; k++) {
      pipe(0.011, 0.1, [0.98 + k * 0.024, -0.62, -2.05], [1.02 + k * 0.024, -0.52, -1.75], [1.0 + k * 0.024, -0.36, -1.5], [0.92 + k * 0.024, -0.43 + k * 0.03, -1.1], [0.9 + k * 0.022, -0.3 + k * 0.02, -0.7], [0.93 + k * 0.022, -0.21, -0.35]);
      pipe(0.01, 0.1, [1.34 - k * 0.012, -0.47 + k * 0.024, -1.4], [1.35 - k * 0.012, -0.46 + k * 0.024, -0.7], [1.38 - k * 0.012, -0.49 + k * 0.024, 0.1], [1.34 - k * 0.012, -0.39 + k * 0.024, 0.55], [1.4 - k * 0.012, -0.47 + k * 0.024, 1.1], [1.41 - k * 0.012, -0.48 + k * 0.024, 2.0]);
      pipe(0.01, 0.1, [0.52 + k * 0.02, -0.26, 0.5 + k * 0.03], [0.6, -0.235, 0.7 + k * 0.03], [0.9, -0.225, 0.95 + k * 0.03], [1.12, -0.2, 1.2 + k * 0.03], [1.1, -0.2, 1.7], [0.95, -0.21, 2.15]);
    }
    for (const [x, y, z] of [[1.02, -0.5, -1.72], [0.95, -0.4, -1.12], [1.37, -0.45, 0.1], [1.4, -0.46, 1.2], [1.12, -0.2, 1.25]] as const) box(x, y, z, 0.075, 0.045, 0.022, gold);
    // the bomb rack under the roof with its three hinged sway braces, the pumps, boxes and valves round it
    box(1.02, -0.215, 0.0, 0.13, 0.07, 1.35, 1.05);
    for (const z of [-0.5, -0.06, 0.49]) { box(1.02, -0.26, z, 0.19, 0.03, 0.1, 1.12); for (const e of [-0.08, 0.08]) b.add(rod(V(X(1.02 + e), -0.25, z), V(X(1.02 + e * 1.25), -0.285, z), 0.017, 0.013, 10), 0.35); }
    b.add(roundBox(0.24, 0.2, 0.32, 0.04).rotateY(s * 0.35).translate(X(0.8), -0.5, -1.02), 1.12);
    for (const [x, y, z, w, h, l, t] of [[1.1, -0.21, -1.08, 0.16, 0.07, 0.24, 1.05], [1.24, -0.33, 1.32, 0.1, 0.12, 0.24, 1.05], [0.56, -0.62, 0.9, 0.08, 0.2, 0.34, 0.9], [0.56, -0.62, 1.42, 0.08, 0.16, 0.26, 0.35], [0.45, -0.72, -0.1, 0.06, 0.22, 1.2, 1.1], [1.0, -0.25, 1.86, 0.2, 0.08, 0.22, 1.05], [1.32, -0.36, -1.15, 0.05, 0.1, 0.2, 1.05]] as const) box(x, y, z, w, h, l, t);
    for (const z of [-0.45, -0.1, 0.25]) b.add(rod(V(X(0.485), -0.7, z), V(X(0.5), -0.7, z), 0.03, 0.03, 14), z === -0.1 ? red : 0.3);
    for (const [y, z] of [[-0.35, 1.02], [-0.35, 1.12]]) b.add(rod(V(X(1.1), y + 0.12, z), V(X(1.1), y + 0.04, z), 0.035, 0.035, 14), 0.2);
    v.addBayCavity(b.build(-0.9, -0.15), bayMat, bay);
  }
}
