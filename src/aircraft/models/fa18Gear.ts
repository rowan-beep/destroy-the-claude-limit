// The Super Hornet's landing gear: openings cut in the belly along the doors' saw-toothed outlines, the doors made of the
// very skin that was cut out (so they close flush), the bays behind them, the main legs with their trailing arms and the
// twin-wheeled nose leg with its launch bar.
//
// Everything that says where a part is and how it moves (pins, hinge lines, angles, the doors' outlines) was measured on
// War Thunder's animated F/A-18E Block 2, looked at through its viewer (no mesh of it is used):
// - the main leg swings aft and in about one slanted pin, 125 degrees; its arm hangs 41 degrees lower off the ground than
//   on it, and folds 7 more; the wheel turns 48 degrees at the arm's end on the way, so that it lies flat in the bay
// - the nose leg swings forward 101 degrees; its launch bar folds up along it
// GUESS: the small parts (pipes, bottles, brackets, collars), sized by eye, good to about 3 cm.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { edgesAt, P2, join, strip, lathe, rod, tube, roundBox, offsetLoop } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { band, brake, castWheel, coil, flange, hose as pipe, plate as label } from './gearDetails';
import { bodyRing } from './fa18Shape';
import { type Plane, type Door, type Face, type Tint, below, cut, hang, press, pocket, slab, tint, Bay, trough, bulkhead, bare } from './f16Gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;
/** a value along z from a few points of it, straight between them */
const along = (t: [number, number][]) => (z: number): number => {
  let i = 1;
  while (i + 1 < t.length && t[i][0] < z) i++;
  const k = Math.min(1, Math.max(0, (z - t[i - 1][0]) / (t[i][0] - t[i - 1][0])));
  return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * k;
};

/** where the main leg is pinned, its knee, the arm's end and the wheel's middle (right side, on the ground, as the model stands) */
const MAIN = { pin: [1.008, -0.747, 1.655], knee: [1.14, -1.363, 1.507], tip: [1.305, -1.541, 2.17], wheel: [1.605, -1.6, 2.131], swing: 124.9, fold: 7.5, droop: 41, turn: 48.1 } as const;
const NOSE = { pin: [0, -0.325, -3.748], swing: 100.9, bar: 60, stroke: 0.177 } as const;
/** the legs as gear.ts first builds them (their wheels are where the jet's weight puts them: `gear` in specs.ts) */
export const PINS = { main: MAIN.pin, nose: NOSE.pin };

// The doors' outlines from below, [x, z], right side. (The three main doors meet: one opening, L-shaped.)
const D1: P2[] = [[0.383, 1.312], [0.581, 1.207], [0.725, 1.284], [0.869, 1.207], [1.068, 1.312], [1.068, 1.77], [0.977, 1.95], [0.7, 2.36], [0.565, 2.568], [0.352, 2.568], [0.262, 2.505], [0.3, 2.15], [0.322, 1.92], [0.352, 1.7], [0.352, 1.45], [0.383, 1.42]];
const D2: P2[] = [[0.212, 2.5], [0.262, 2.522], [0.352, 2.575], [0.507, 2.6], [0.512, 2.8], [0.538, 2.95], [0.56, 3.08], [0.595, 3.33], [0.49, 3.376], [0.325, 3.309], [0.245, 3.345], [0.19, 3.32], [0.2, 2.9]];
const D3: P2[] = [[0.509, 2.6], [0.575, 2.535], [0.65, 2.503], [0.733, 2.437], [0.845, 2.482], [0.98, 2.437], [1.04, 2.472], [1.04, 3.31], [0.96, 3.345], [0.855, 3.332], [0.712, 3.402], [0.598, 3.333], [0.563, 3.08], [0.541, 2.95], [0.515, 2.8]];
const N1: P2[] = [[-0.1285, -5.612], [0.343, -5.612], [0.343, -4.888], [-0.1285, -4.888]];
const N2: P2[] = [[-0.364, -5.612], [-0.1285, -5.612], [-0.1285, -4.888], [-0.364, -4.888]];
const N3: P2[] = [[-0.178, -4.857], [0.178, -4.857], [0.178, -3.556], [-0.178, -3.556]];
const PLATE: P2[] = [[-0.09, -3.53], [0.09, -3.53], [0.09, -2.65], [0.155, -2.51], [0.155, -2.36], [-0.155, -2.36], [-0.155, -2.51], [-0.09, -2.65]];

/** Cut the skin along an outline seen from below ([x, z]), under `top` (or, with `over`, above it): the piece, as one sheet. */
export function opening(v: AirframeVisual, paint: THREE.Material, plan: P2[], top: number, over = false): THREE.BufferGeometry {
  const xs = plan.map((p) => p[0]), zs = plan.map((p) => p[1]);
  const around = [over ? below(V(0, -1, 0), -top) : below(V(0, 1, 0), top), below(V(1, 0, 0), Math.max(...xs)), below(V(-1, 0, 0), -Math.min(...xs)), below(V(0, 0, 1), Math.max(...zs)), below(V(0, 0, -1), -Math.min(...zs))];
  const sheet: THREE.BufferGeometry[] = [];
  for (const o of v.body.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== paint) continue;
    const c = cut(m.geometry, around);
    if (c) sheet.push(c);
  }
  // (the box around it first, then the outline out of that, triangle by triangle; the rest goes back on the jet)
  const rest = join(sheet), out: THREE.BufferGeometry[] = [];
  for (const t of THREE.ShapeUtils.triangulateShape(plan.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
    const sides: Plane[] = t.map((i, k) => {
      const a = plan[i], b = plan[t[(k + 1) % 3]], c = plan[t[(k + 2) % 3]], n = V(b[1] - a[1], 0, a[0] - b[0]).normalize();
      if (n.x * (c[0] - a[0]) + n.z * (c[1] - a[1]) > 0) n.negate();
      return below(n, n.x * a[0] + n.z * a[1]);
    });
    const c = cut(rest, sides);
    if (c) out.push(c);
  }
  const back = new THREE.Mesh(rest, paint);
  back.castShadow = back.receiveShadow = true;
  v.body.add(back);
  return join(out);
}
/** whether a point is inside an outline, and not on its edge */
export const inPlan = (plan: P2[]) => (m: THREE.Vector3): boolean => {
  let odd = false, near = Infinity;
  plan.forEach((a, i) => {
    const b = plan[(i + 1) % plan.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((m.x - a[0]) * dx + (m.z - a[1]) * dz) / (dx * dx + dz * dz)));
    near = Math.min(near, Math.hypot(m.x - a[0] - dx * t, m.z - a[1] - dz * t));
    if (a[1] > m.z !== b[1] > m.z && m.x < a[0] + (dx * (m.z - a[1])) / dz) odd = !odd;
  });
  return odd && near > 0.003;
};

/** the belly's height at x, z */
const rings = new Map<number, { r: P2[]; near: (x: number) => readonly number[] }>();
function belly(x: number, z: number): number {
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

/** a round limb along points, its radius given at each (closed at both ends) */
export function limb(p: THREE.Vector3[], r: number[], seg = 20): THREE.BufferGeometry {
  const path = new THREE.CatmullRomCurve3(p), n = (p.length - 1) * 4, g = new THREE.TubeGeometry(path, n, 1, seg), a = g.attributes.position, ends: THREE.BufferGeometry[] = [];
  for (let i = 0; i <= n; i++) {
    // (TubeGeometry's rings stand at equal steps along the curve)
    const c = path.getPointAt(i / n), t = path.getUtoTmapping(i / n, 0) * (p.length - 1), k = Math.min(p.length - 2, Math.floor(t)), R = r[k] + (r[k + 1] - r[k]) * (t - k);
    for (let j = 0; j <= seg; j++) { const q = i * (seg + 1) + j; a.setXYZ(q, c.x + (a.getX(q) - c.x) * R, c.y + (a.getY(q) - c.y) * R, c.z + (a.getZ(q) - c.z) * R); }
    if (i && i < n) continue;
    const d = path.getTangentAt(i / n).multiplyScalar(i ? 1 : -1);
    ends.push(rod(c, c.clone().addScaledVector(d, 0.001), R, R * 0.97, seg));
  }
  g.computeVertexNormals();
  return join([strip(g), ...ends]);
}
/** a mirrored outline (x turned over) for the left side */
export const mirrorPlan = (s: number, p: P2[]): P2[] => (s > 0 ? p : p.map(([x, z]): P2 => [-x, z]).reverse());

/** Doors, bays and legs, over what buildGearSet made. */
export function buildGear18(v: AirframeVisual, paint: THREE.Material): void {
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  // (gear, bays and the doors' insides are gloss white on Navy jets, the doors' edges red)
  const white = std(0xc3c6c3, 0.45, 0.08), rib = std(0xc3c6c3, 0.5, 0.06, { vertexColors: true }), red = std(0xa3231d, 0.55, 0.05);
  const bayMat = std(0xc0c3bf, 0.7, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xe2e6e9, 0.16, 0.95), steel = std(0x8d9191, 0.45, 0.5);
  const dark = std(0x26292b, 0.6, 0.35), hose = std(0x17191a, 0.7, 0.1), mesh = std(0x5a5956, 0.85, 0.15), placard = std(0xa9791f, 0.6, 0.1), brass = std(0x9a7c45, 0.4, 0.7), bare1 = std(0x74777a, 0.38, 0.75), black = std(0x202224, 0.55, 0.15), ink = std(0xd5d7d5, 0.6, 0.05);
  const legs = v.gear.filter((g) => g.rig);
  const put = (to: THREE.Object3D, gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
    return o;
  };

  /** a door cut along `plan`, red at its edges, with its inner panel (outline [z, x], body frame) in white */
  const make = (plan: P2[], top: number, hinge: THREE.Vector3, axis: THREE.Vector3, open: number, panel: P2[], more: (f: Face) => THREE.BufferGeometry[] = () => []): Door & { face: Face } => {
    const d = hang(v, opening(v, paint, plan, top), { hinge, axis, open }, { paint, inner: red }, inPlan(plan));
    const face: Face = (z, x) => {
      const e = 0.008, y = belly(x, z), kx = (belly(x + e, z) - belly(x - e, z)) / (2 * e), kz = (belly(x, z + e) - belly(x, z - e)) / (2 * e);
      return { p: V(x, y, z).sub(hinge), n: V(-kx, 1, -kz).normalize() };
    };
    put(d.leg.pivot, [tint(press(face, panel, [], 0.022), 1), tint(press(face, panel, [offsetLoop(panel, -0.02)], 0.028), 1.05), ...more(face)], rib);
    return Object.assign(d, { face });
  };
  /** a rod from the bay (P, body frame) to a pair of lugs on a door's inner face at (x, z), `up` above it; it follows the door (gear.ts, doorRod) */
  const link = (d: Door & { face: Face }, P: THREE.Vector3, x: number, z: number, up: number, r: number) => {
    const f = d.face(z, x), Q = f.p.clone().addScaledVector(f.n, up);
    const prof: P2[] = [[0, 0], [r * 1.3, 0], [r * 1.3, 0.06], [r * 0.8, 0.08], [r * 0.8, 0.4], [r * 1.25, 0.42], [r * 1.25, 0.92], [r * 0.7, 0.94], [r * 0.7, 1], [0, 1]];
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 12)), white);
    o.castShadow = true;
    o.userData.rodAt = Q.toArray();
    o.userData.rodTo = P.toArray();
    d.leg.pivot.add(o);
    doorRod(o, d.leg.pivot);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), f.n), g = [
      ...[-0.014, 0.014].map((e) => new THREE.BoxGeometry(0.034, up + 0.01, 0.007).translate(0, (up - 0.01) / 2 - up + 0.012, e)),
      new THREE.BoxGeometry(0.06, 0.008, 0.075).translate(0, 0.026 - up, 0), new THREE.CylinderGeometry(0.007, 0.007, 0.046, 8).rotateX(Math.PI / 2)];
    put(d.leg.pivot, g.map((k) => k.applyQuaternion(q).translate(Q.x, Q.y, Q.z)), steel, true);
  };
  /** the hinge brackets on a door's edge at each z: a goose-neck from the hinge line on to its inner face, `w` long */
  const necks = (d: Door & { face: Face }, H: THREE.Vector3, axis: THREE.Vector3, zs: number[], w: number) => {
    const g: THREE.BufferGeometry[] = [];
    for (const z of zs) {
      const h = V(H.x + (axis.x / axis.z) * (z - H.z), H.y + (axis.y / axis.z) * (z - H.z), z).sub(H), x = H.x + h.x, a = d.face(z, x + w * 0.45), b = d.face(z, x + w);
      const p = a.p.clone().addScaledVector(a.n, 0.05), q = b.p.clone().addScaledVector(b.n, 0.03);
      for (const e of [-0.013, 0.013]) g.push(tube([V(h.x, h.y, h.z + e), V(p.x, Math.max(p.y, h.y + 0.03), p.z + e), V(q.x, q.y, q.z + e)], 0.008, 6, 10));
      g.push(rod(V(h.x, h.y, h.z - 0.028), V(h.x, h.y, h.z + 0.028), 0.011, 0.011, 10), roundBox(0.05, 0.012, 0.06, 0.004).translate(q.x, q.y - 0.004, q.z));
    }
    d.leg.hideWhenUp.push(put(d.leg.pivot, g, white, true));
  };

  // ---------------------------------------------------------------------------
  // the main bays
  // ---------------------------------------------------------------------------
  const roofY = along([[1.2, -0.468], [1.74, -0.338], [2.24, -0.242], [2.9, -0.203], [3.41, -0.2]]);
  const xi = along([[1.2, 0.344], [1.7, 0.344], [2.48, 0.254], [2.5, 0.206], [2.9, 0.196], [3.41, 0.186]]), xo = along([[1.2, 1.075], [1.79, 1.075], [1.93, 1.045], [3.41, 1.044]]);
  const Z0 = 1.2, Z1 = 3.41;
  for (const s of [-1, 1]) {
    // (skin first: the recess on the nacelle's corner, whose panel the fuselage missile station hangs from. It is there gear up or down)
    recess(v, paint, s, bayMat);
    const X = (x: number) => s * x;
    const P = (z: number, x: number): P2 => [z, X(x)];
    const h1 = V(X(0.358), -0.797, 1.36), a1 = V(0.094, -s * 0.026, -s * 0.995), one = make(mirrorPlan(s, D1), -0.55, h1, a1, 74.4,
      [P(1.335, 0.4), P(1.335, 1.045), P(1.758, 1.045), P(1.94, 0.953), P(2.345, 0.68), P(2.542, 0.55), P(2.542, 0.37), P(2.3, 0.315), P(1.92, 0.347), P(1.72, 0.375)],
      (f) => {
        // the round bulge at its free edge, the dimple, the flange along the front
        const c = Array.from({ length: 13 }, (_, i): P2 => { const a = (i / 12) * Math.PI, r = 0.155; return P(1.72 + Math.cos(a) * r, Math.min(1.044, 1.02) - Math.sin(a) * r * 0.75); });
        return [tint(press(f, c, [], 0.036), 1), tint(press(f, slab(2.13, 2.19, X(0.6) - 0.03, X(0.6) + 0.03, 0.03, 6), [], 0.0235), 0.55), tint(press(f, slab(1.345, 1.37, Math.min(X(0.41), X(1.03)), Math.max(X(0.41), X(1.03)), 0.01), [], 0.036), 1.05)];
      });
    const h2 = V(X(0.19), -0.681, 3.255), a2 = V(0.042, -s * 0.019, -s * 0.999), two = make(mirrorPlan(s, D2), -0.55, h2, a2, 84.3,
      [P(2.6, 0.24), P(2.625, 0.49), P(2.95, 0.515), P(3.29, 0.568), P(3.29, 0.215), P(2.95, 0.222)],
      (f) => [tint(press(f, [P(3.24, 0.24), P(3.24, 0.54), P(3.285, 0.55), P(3.285, 0.23)], [], 0.045), 1.02)]);
    const h3 = V(X(1.058), -0.798, 2.475), a3 = V(-0.008, s * 0.038, s * 0.999), three = make(mirrorPlan(s, D3), -0.6, h3, a3, 81.7,
      [P(2.53, 0.66), P(2.53, 0.985), P(3.28, 0.985), P(3.28, 0.62), P(3.0, 0.575), P(2.66, 0.545)],
      (f) => [...pocket(f, slab(2.62, 2.9, Math.min(X(0.62), X(0.93)), Math.max(X(0.62), X(0.93)), 0.03)), ...pocket(f, slab(2.96, 3.24, Math.min(X(0.66), X(0.93)), Math.max(X(0.66), X(0.93)), 0.03))]);
    for (const [d, z, x] of [[one, 2.44, 0.43], [two, 2.75, 0.33]] as const) put(d.leg.pivot, [press(d.face, slab(z - 0.045, z + 0.045, X(x) - 0.024, X(x) + 0.024, 0.004, 1), [], 0.0245)], placard, true);
    // the catch near the front door's free corner
    {
      const f = one.face(1.42, X(0.95)), g = [new THREE.BoxGeometry(0.12, 0.008, 0.05), ...[-0.02, 0.02].map((e) => new THREE.BoxGeometry(0.1, 0.04, 0.006).translate(0, 0.02, e)), new THREE.CylinderGeometry(0.009, 0.009, 0.05, 8).rotateX(Math.PI / 2).translate(0.02, 0.028, 0)];
      put(one.leg.pivot, g.map((q) => q.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), f.n)).translate(f.p.x, f.p.y + 0.038, f.p.z)), dark, true);
    }
    necks(one, h1, a1, [1.42, 1.98, 2.44], s * 0.1);
    necks(two, h2, a2, [2.62, 3.22], s * 0.1);
    necks(three, h3, a3, [2.56, 3.22], -s * 0.1);

    // the bay: straight walls up from the skin, the roof just under the intake duct
    const bay = new Bay();
    const mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const right = (z: number): P2[] => {
      const a = xi(z), b = xo(z), r = roofY(z);
      return [[a, belly(a, z)], [a, r - 0.1], [a + 0.06, r - 0.02], [(a + b) / 2, r], [b - 0.1, r - 0.01], [b, r - 0.12], [b, belly(b, z)]];
    };
    const sec = (z: number) => mir(right(z)), roof = (z: number) => mir(right(z).slice(1, -1));
    bay.add(trough(sec, [Z0, 1.45, 1.74, 1.79, 1.93, 2.24, 2.48, 2.5, 2.9, Z1]), 0.62);
    for (const z of [Z0, Z1]) bay.add(bulkhead(sec(z), mir([0.75, 0.5, 0.25].map((t): P2 => { const x = xi(z) + (xo(z) - xi(z)) * t; return [x, belly(x, z)]; })), z), 0.85);
    // the frames across it: slim ones, and the deep one between the front and the rear doors
    for (const [z, w, dp] of [[1.36, 0.02, 0.035], [1.56, 0.03, 0.05], [1.8, 0.02, 0.035], [2.04, 0.02, 0.035], [2.26, 0.03, 0.05], [2.47, 0.045, 0.085], [2.68, 0.02, 0.035], [2.86, 0.03, 0.05], [3.05, 0.02, 0.035], [3.24, 0.03, 0.05]]) bay.add(frame(roof(z), z, dp, w), 1.1);
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const bar = (a: [number, number, number], b: [number, number, number], r: number, t: Tint | number = 1.05) => bay.add(rod(V(X(a[0]), a[1], a[2]), V(X(b[0]), b[1], b[2]), r, r, 10), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 20), t);
    // two long stringers under the roof, the beam along the inner wall's foot with its ribs, the flange along the outer edge
    for (const x of [0.5, 0.82]) for (const [a, b] of [[1.22, 1.74], [1.74, 2.24], [2.24, 2.9], [2.9, 3.4]]) bar([x, roofY(a) - 0.012, a], [x, roofY(b) - 0.012, b], 0.011, 1);
    for (const [a, b] of [[1.21, 1.7], [1.7, 2.48]]) bay.add(new THREE.BoxGeometry(0.03, 0.05, Math.hypot(b - a, xi(b) - xi(a))).rotateY(Math.atan2(X(xi(b) - xi(a)), b - a)).translate(X((xi(a) + xi(b)) / 2 + 0.014), belly(xi((a + b) / 2), (a + b) / 2) + 0.05, (a + b) / 2), 1.1);
    box(xi(2.95) + 0.018, -0.63, 2.95, 0.03, 0.045, 0.88, 1.1);
    for (const z of [1.3, 1.5, 1.7, 1.9, 2.1, 2.3, 2.6, 2.8, 3.0, 3.2]) box(xi(z) + 0.012, (belly(xi(z), z) + roofY(z) - 0.08) / 2, z, 0.022, roofY(z) - 0.12 - belly(xi(z), z), 0.018, 1.1);
    for (const z of [2.62, 2.8, 2.98, 3.16, 3.32]) box(xo(z) - 0.012, (belly(xo(z), z) + roofY(z) - 0.1) / 2, z, 0.022, roofY(z) - 0.14 - belly(xo(z), z), 0.018, 1.1);
    box(1.03, -0.735, 2.95, 0.03, 0.03, 0.85, 1.1);
    // pipes and hoses, bottles, a pair of black cylinders on the rear wall, boxes
    pipe(0.009, 0.9, [0.42, -0.5, 1.21], [0.43, -0.42, 1.6], [0.4, -0.33, 2.1], [0.42, -0.27, 2.6], [0.38, -0.25, 3.4]);
    pipe(0.007, 0.35, [0.7, -0.5, 1.21], [0.66, -0.4, 1.7], [0.74, -0.3, 2.2], [0.64, -0.255, 2.7], [0.7, -0.24, 3.4]);
    pipe(0.012, 1, [0.94, -0.52, 1.22], [0.96, -0.42, 1.8], [0.93, -0.3, 2.35], [0.95, -0.28, 2.8], [0.92, -0.26, 3.39]);
    pipe(0.008, 0.3, [0.3, -0.36, 2.52], [0.45, -0.3, 2.56], [0.62, -0.32, 2.6], [0.8, -0.27, 2.55], [0.96, -0.34, 2.6]);
    pipe(0.007, 1, [xi(1.3) + 0.03, -0.62, 1.22], [0.375, -0.6, 1.7], [0.33, -0.56, 2.1], [0.285, -0.55, 2.45]);
    for (const x of [0.62, 0.74]) { bar([x, -0.36, 3.12], [x, -0.36, 3.36], 0.045, 0.3); bar([x, -0.36, 3.36], [x, -0.36, 3.4], 0.02, 1); }
    bar([0.36, -0.42, 2.7], [0.36, -0.42, 2.98], 0.05, 1.05);
    for (const z of [2.75, 2.93]) bar([0.36, -0.42, z], [0.36, -0.42, z + 0.015], 0.054, 0.5);
    bay.add(new THREE.SphereGeometry(0.075, 16, 12).translate(X(0.48), -0.42, 2.2), 1.05);
    for (const [x, y, z, w, h, l, t] of [[0.88, -0.35, 2.72, 0.1, 0.07, 0.14, 1.05], [0.5, -0.33, 3.0, 0.09, 0.06, 0.12, 0.35], [0.8, -0.3, 3.02, 0.13, 0.05, 0.1, 1.05], [0.56, -0.44, 1.42, 0.12, 0.05, 0.14, 1.05], [0.84, -0.47, 1.36, 0.09, 0.05, 0.1, 0.35], [0.9, -0.5, 3.395, 0.2, 0.18, 0.03, 0.9], [0.36, -0.55, 3.395, 0.2, 0.2, 0.03, 0.9]] as const) box(x, y, z, w, h, l, t);
    for (const [x, y] of [[0.8, -0.5], [0.8, -0.56], [0.5, -0.45], [0.44, -0.65]]) bar([x, y, 3.36], [x + 0.14, y, 3.36], 0.007, 0.4);
    // the fittings the leg, its brace and its jack hang from
    box(0.31, -0.6, 1.666, 0.06, 0.1, 0.09, 1.05, 0.012);
    box(0.36, -0.42, 1.58, 0.1, 0.09, 0.07, 1.05, 0.012);
    box(1.03, -0.7, 1.72, 0.06, 0.2, 0.09, 1.05, 0.015);
    // the doors' rods: one crank works the front and the inner door, another the outer one
    bar([0.333, -0.406, 2.44], [0.333, -0.406, 2.62], 0.02, 1.05);
    box(0.333, -0.36, 2.53, 0.05, 0.07, 0.05);
    link(one, V(X(0.325), -0.47, 2.451), X(0.43), 2.4, 0.055, 0.013);
    link(two, V(X(0.325), -0.47, 2.6), X(0.33), 2.66, 0.055, 0.013);
    box(0.912, -0.32, 2.521, 0.06, 0.07, 0.07);
    link(three, V(X(0.9), -0.38, 2.521), X(0.945), 2.57, 0.055, 0.015);
    for (const d of [one, two, three]) d.leg.pivot.name = 'gear-door';
    one.leg.hideWhenUp.push(v.addMesh(bay.build(-0.8, -0.25), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bays
  // ---------------------------------------------------------------------------
  {
    const h1 = V(0.36, -0.296, -5.275), a1 = V(0.009, -0.007, 1), h2 = V(-0.359, -0.29, -4.938), a2 = V(0.009, 0.007, -1), h3 = V(0.186, -0.442, -3.632), a3 = V(0, -0.011, 1);
    const one = make(N1, -0.25, h1, a1, 69.1, slabZ(-5.588, -4.912, -0.105, 0.31), (f) => [
      // a round cover with its toothed ring, a box of slots nearer the hinge, a small lamp
      tint(press(f, disc(-5.3, 0.02, 0.115, 28), [disc(-5.3, 0.02, 0.098, 28)], 0.036), 0.4), tint(press(f, disc(-5.3, 0.02, 0.098, 28), [], 0.026), 0.75),
      ...Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2; return tint(press(f, disc(-5.3 + Math.cos(a) * 0.084, 0.02 + Math.sin(a) * 0.084, 0.007, 6), [], 0.031), 0.3); }),
      ...Array.from({ length: 6 }, (_, k) => tint(press(f, slab(-5.5 + k * 0.062, -5.465 + k * 0.062, 0.17, 0.275, 0.006, 1), [], 0.0235), 0.35)), tint(press(f, slab(-5.52, -5.13, 0.155, 0.29, 0.012), [slab(-5.51, -5.14, 0.165, 0.28, 0.01)], 0.034), 0.85),
      tint(press(f, disc(-5.52, 0.04, 0.02, 10), [], 0.032), 0.4)]);
    const two = make(N2, -0.2, h2, a2, 52.1, slabZ(-5.588, -4.912, -0.335, -0.152), (f) => pocket(f, slab(-5.5, -5.05, -0.29, -0.19, 0.03)));
    // (its six windows of perforated sheet, seen from both sides)
    const three = make(N3, -0.3, h3, a3, 89.3, slabZ(-4.832, -3.58, -0.15, 0.15), (f) => pocket(f, slab(-4.74, -4.56, 0.01, 0.05, 0.004, 1)));
    {
      const out: THREE.BufferGeometry[] = [], inn: THREE.BufferGeometry[] = [], bead: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 6; k++) {
        const z0 = -4.765 + k * 0.183, w = slab(z0, z0 + 0.165, -0.14, -0.035, 0.004, 1);
        inn.push(press(three.face, w, [], 0.0295));
        bead.push(tint(press(three.face, offsetLoop(w, 0.009), [w], 0.034), 1.05));
        const piece = cut(three.skin.geometry.clone(), [below(V(1, 0, 0), -0.035 - h3.x), below(V(-1, 0, 0), 0.14 + h3.x), below(V(0, 0, 1), z0 + 0.165 - h3.z), below(V(0, 0, -1), -(z0 - h3.z))]);
        if (piece) { const p = piece.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 0.0012); out.push(strip(piece)); }
      }
      put(three.leg.pivot, [...inn, ...out], mesh);
      put(three.leg.pivot, bead, rib, true);
    }
    necks(one, h1, a1, [-5.5, -5.0], -0.1);
    necks(two, h2, a2, [-5.5, -5.0], 0.09);
    necks(three, h3, a3, [-4.72, -4.2, -3.68], -0.09);

    const bay = new Bay(), FZ0 = -5.62, FZ1 = -4.884, MZ = -3.552, FR = 0.215, MR = 0.12, w = 0.1795;
    const tr = (sec: P2[], z0: number, z1: number, t: number) => bay.add(trough(() => sec, [z0, z1]), t);
    const front = (z: number): P2[] => [[-0.366, belly(0.366, z)], [-0.366, FR - 0.08], [-0.3, FR], [0.28, FR], [0.345, FR - 0.08], [0.345, belly(0.345, z)]];
    const mid = (z: number): P2[] => [[-w, belly(w, z)], [-w, MR - 0.05], [-w + 0.05, MR], [w - 0.05, MR], [w, MR - 0.05], [w, belly(w, z)]];
    const wide = along([[-3.552, 0.091], [-2.65, 0.091], [-2.51, 0.156], [-2.357, 0.156]]);
    bay.add(trough(front, [FZ0, -5.2, FZ1]), 0.62);
    bay.add(trough(mid, [FZ1, -4.4, -4, MZ]), 0.62);
    bay.add(trough((z) => [[-wide(z), belly(wide(z), z)], [-wide(z), -0.27], [-wide(z) + 0.03, -0.24], [wide(z) - 0.03, -0.24], [wide(z), -0.27], [wide(z), belly(wide(z), z)]], [MZ, -2.65, -2.51, -2.357]), 0.62);
    const under = (x: number, z: number, n: number): P2[] => Array.from({ length: n }, (_, i): P2 => { const u = x * (1 - (2 * (i + 1)) / (n + 1)); return [u, belly(u, z)]; });
    bay.add(bulkhead(front(FZ0), under(0.345, FZ0, 5), FZ0), 0.85);
    // (round the way through from the front bay to the leg's, and from there to the brace's)
    bay.add(new THREE.ShapeGeometry(new THREE.Shape([[-0.366, belly(0.366, FZ1)], ...front(FZ1).slice(1, -1), [0.345, belly(0.345, FZ1)], [w, belly(w, FZ1)], [w, MR - 0.05], [w - 0.05, MR], [-w + 0.05, MR], [-w, MR - 0.05], [-w, belly(w, FZ1)]].map(([a, b]) => new THREE.Vector2(a, b)))).translate(0, 0, FZ1), 0.85);
    bay.add(new THREE.ShapeGeometry(new THREE.Shape([...mid(MZ), [0.091, belly(0.091, MZ)], [0.091, -0.27], [0.061, -0.24], [-0.061, -0.24], [-0.091, -0.27], [-0.091, belly(0.091, MZ)]].map(([a, b]) => new THREE.Vector2(a, b)))).translate(0, 0, MZ), 0.85);
    bay.add(new THREE.PlaneGeometry(0.312, 0.25).translate(0, -0.355, -2.357), 0.85);
    tr([[-0.05, -0.236], [0.05, -0.236]], -3.5, -2.4, 0.9);
    const box = (x: number, y: number, z: number, a: number, h: number, l: number, t: Tint | number = 1.05) => bay.add(roundBox(a, h, l, Math.min(0.008, a * 0.3, h * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 6, 20), t);
    const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number, t: Tint | number = 1.05) => bay.add(rod(a, b, r, r, 12), t);
    // ribs: across the roofs and down the walls
    for (const z of [-5.48, -5.34, -5.2, -5.06, -4.95]) { box(-0.01, FR - 0.01, z, 0.58, 0.02, 0.016); for (const x of [-0.357, 0.336]) box(x, -0.08, z, 0.016, 0.4, 0.016); }
    for (const x of [-0.15, 0.13]) box(x, FR - 0.012, -5.25, 0.016, 0.022, 0.72);
    for (let z = -4.72; z < -3.6; z += 0.16) { box(0, MR - 0.01, z, 0.25, 0.02, 0.016); for (const x of [-w + 0.008, w - 0.008]) box(x, -0.17, z, 0.014, 0.44, 0.016); }
    for (const z of [-3.4, -3.15, -2.9, -2.65]) box(0, -0.248, z, 0.13, 0.016, 0.02);
    for (const x of [-w + 0.012, w - 0.012]) box(x, -0.4, -4.22, 0.022, 0.03, 1.28, 1.1);
    // pipes, a clamped bottle, the valves on the right wall, wiring
    pipe(0.011, 1, [-0.3, 0.16, -5.6], [-0.28, 0.18, -5.3], [-0.16, 0.18, -5.1], [-0.13, 0.08, -4.8], [-0.15, 0.06, -4.2], [-0.14, 0.05, -3.6]);
    pipe(0.008, 0.35, [0.25, 0.17, -5.6], [0.2, 0.18, -5.2], [0.14, 0.09, -4.8], [0.13, 0.08, -4.1], [0.1, 0.0, -3.57]);
    pipe(0.007, 1, [0.33, -0.05, -5.6], [0.325, -0.02, -5.2], [0.3, 0.04, -4.95]);
    pipe(0.008, [0.75, 0.12, 0.1], [0.155, -0.02, -4.6], [0.16, -0.06, -4.3], [0.15, 0.0, -4.05], [0.16, -0.08, -3.8]);
    bar(V(0.08, 0.14, -5.42), V(-0.1, 0.14, -5.1), 0.04, 1);
    for (const t of [0.2, 0.75]) bar(V(0.08 - 0.18 * t, 0.14, -5.42 + 0.32 * t), V(0.08 - 0.18 * (t + 0.08), 0.14, -5.42 + 0.32 * (t + 0.08)), 0.045, 0.5);
    for (const [x, y, z, a, h, l, t] of [[0.15, -0.12, -4.62, 0.05, 0.08, 0.1, 1.05], [0.15, -0.1, -4.45, 0.045, 0.06, 0.06, 0.5], [0.15, -0.2, -4.38, 0.045, 0.05, 0.09, 1.05], [-0.15, -0.14, -4.5, 0.045, 0.1, 0.16, 1.05], [0.29, 0.02, -5.4, 0.08, 0.12, 0.14, 1.05], [-0.31, 0.05, -5.45, 0.08, 0.1, 0.16, 0.5], [0, 0.17, -5.58, 0.3, 0.07, 0.05, 1.05]] as const) box(x, y, z, a, h, l, t);
    // the leg's trunnion blocks and the brace's fitting
    for (const x of [-0.15, 0.15]) box(x, -0.325, -3.748, 0.055, 0.12, 0.13);
    for (const x of [-0.05, 0.05]) box(x, -0.36, -2.461, 0.022, 0.13, 0.12);
    link(one, V(0.16, -0.2, -4.93), 0.24, -4.96, 0.05, 0.011);
    link(two, V(-0.13, -0.08, -4.93), -0.26, -4.96, 0.05, 0.011);
    link(three, V(0.12, -0.12, -4.8), 0.1, -4.8, 0.05, 0.011);
    one.leg.hideWhenUp.push(v.addMesh(bay.build(-0.45, 0.2), bayMat, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the legs
  // ---------------------------------------------------------------------------
  const lz = (p: P2[], l: number) => strip(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 20).scale(1, 1 / l, 1));
  for (const leg of legs) {
    const r = leg.rig!, H = r.hinge.clone(), s = Math.sign(H.x);
    const seat = r.wheels.map((w) => w.position.clone());
    for (const w of r.wheels) w.clear();
    const { low } = bare(v, leg);
    low.clear();
    leg.twist = leg.inboard = 0;
    r.stow = 0;
    const brace = (kind: 'fold' | 'jack', m1: THREE.Object3D, m2: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, l1: number, l2: number, pole = V(0, 1, 0)) => {
      r.braces.push({ kind, m1, m2, p, q: q.clone().sub(H), l1, l2, pole });
      leg.hideWhenUp.push(m1, m2);
    };
    if (s) {
      const B = (p: readonly [number, number, number]) => V(s * p[0], p[1], p[2]);
      /** a point of the jet's right side, in the leg's frame */
      const L = (x: number, y: number, z: number) => V(s * x, y, z).sub(H);
      const K = B(MAIN.knee).sub(H), T = B(MAIN.tip).sub(H), W = B(MAIN.wheel).sub(H);
      leg.axis.set(-0.652, -s * -0.207, -s * 0.729).normalize();
      leg.retractDeg = MAIN.swing;
      // the pin it swings about, the thick barrel leaning out to the knee's cross tube
      const pin = V(s * 0.652, -0.207, 0.729).normalize(), n = (a: number) => pin.clone().multiplyScalar(a);
      const on = (y: number) => L(0.838 + (0.837 + y) * -0.336, y, 1.42 + (0.837 + y) * -0.155);
      put(leg.pivot, [
        rod(n(-0.5), n(0.07), 0.05, 0.05, 16), rod(n(-0.07), n(0.05), 0.08, 0.08, 18), rod(n(-0.43), n(-0.3), 0.075, 0.075, 18),
        limb([on(-0.7), on(-0.85), on(-1.0), on(-1.16), on(-1.27)], [0.088, 0.094, 0.087, 0.089, 0.1], 24), ...[-0.9, -1.02, -1.05].map((y) => rod(on(y), on(y - 0.02), 0.096, 0.095, 24)),
        limb([on(-1.18), L(1.0, -1.29, 1.492), L(1.06, -1.35, 1.505)], [0.088, 0.1, 0.082], 22), rod(L(0.985, -1.363, 1.507), L(1.155, -1.363, 1.507), 0.084, 0.084, 26), ...[0.99, 1.13].map((x) => rod(L(x, -1.363, 1.507), L(x + 0.02, -1.363, 1.507), 0.09, 0.09, 26)),
        // the lugs of the side brace, inboard at the front, with their upright pin
        ...[-1.115, -1.285].map((y) => strip(roundBox(0.15, 0.035, 0.1, 0.015).translate(L(0.875, y, 1.43).x, L(0.875, y, 1.43).y, L(0.875, y, 1.43).z))),
        rod(L(0.826, -1.085, 1.42), L(0.814, -1.32, 1.418), 0.035, 0.035, 14), rod(L(0.814, -1.3, 1.418), L(0.813, -1.33, 1.418), 0.045, 0.045, 14),
        // the ears the shock strut hangs between, high on its outer side, and the towing eye down its back
        ...[-0.045, 0.045].map((e) => strip(roundBox(0.018, 0.11, 0.13, 0.006).translate(L(0.965, -0.835, 1.58).x + e, L(0.965, -0.835, 1.58).y, L(0.965, -0.835, 1.58).z))), strip(roundBox(0.14, 0.11, 0.1, 0.02).translate(L(0.925, -0.82, 1.5).x, L(0.925, -0.82, 1.5).y, L(0.925, -0.82, 1.5).z)),
        strip(new THREE.TorusGeometry(0.036, 0.013, 8, 20).rotateY(Math.PI / 2).translate(on(-1.1).x + s * 0.03, on(-1.1).y, on(-1.1).z + 0.128)), strip(roundBox(0.055, 0.075, 0.06, 0.012).translate(on(-1.1).x + s * 0.03, on(-1.1).y, on(-1.1).z + 0.078)),
        // the slim rod down its front to the crank that turns the wheel
        rod(L(0.905, -0.8, 1.31), L(1.143, -1.393, 1.362), 0.016, 0.016, 10), tube([L(1.143, -1.393, 1.362), L(1.2, -1.36, 1.39), L(1.245, -1.31, 1.46), L(1.25, -1.27, 1.6)], 0.018, 8, 14), rod(L(1.12, -1.38, 1.37), L(1.17, -1.4, 1.36), 0.026, 0.026, 10),
        rod(L(1.03, -1.363, 1.507), L(1.03, -1.3, 1.375), 0.03, 0.026, 12), rod(L(1.0, -1.31, 1.38), L(1.15, -1.385, 1.365), 0.018, 0.018, 10),
      ], white);
      {
        // the hoses down it with their brass fittings, two bare metal clamps, the data plate on its front, the bolts of its foot
        const run = [
          pipe([on(-0.72).add(V(0, 0, -0.1)), on(-0.95).add(V(s * 0.01, 0, -0.1)), on(-1.15).add(V(s * 0.02, 0, -0.1)), L(1.08, -1.3, 1.41), L(1.2, -1.36, 1.44)], 0.008, 26),
          pipe([on(-0.72).add(V(s * 0.05, 0, -0.085)), on(-1.0).add(V(s * 0.05, 0, -0.085)), on(-1.2).add(V(s * 0.06, 0, -0.085))], 0.006, 20),
          pipe([on(-0.78).add(V(s * 0.09, 0, 0.055)), on(-0.95).add(V(s * 0.085, 0, 0.066)), on(-1.1).add(V(s * 0.09, 0, 0.068)), on(-1.22).add(V(s * 0.12, 0, 0.06)), L(1.21, -1.37, 1.6)], 0.0065, 26),
          pipe([on(-0.82).add(V(s * 0.1, 0, 0.03)), on(-0.98).add(V(s * 0.096, 0, 0.04)), on(-1.12).add(V(s * 0.1, 0, 0.044)), on(-1.24).add(V(s * 0.135, 0, 0.04)), L(1.225, -1.36, 1.575)], 0.0065, 26),
        ];
        put(leg.pivot, run.map((h) => h.hose), hose, true);
        put(leg.pivot, run.map((h) => h.ends), brass, true);
        put(leg.pivot, [band(on(-0.7), on(-1.3), 0.38, 0.0905, 0.016, V(s, 0, -0.4)), band(on(-0.7), on(-1.3), 0.7, 0.0895, 0.016, V(s, 0, -0.4))], bare1, true);
        const tag = label(on(-1.0), on(-0.93), 0.0935, 0.9, V(s * 0.5, 0, -1), 5);
        put(leg.pivot, [tag.sheet], black, true);
        put(leg.pivot, [tag.print], ink, true);
        put(leg.pivot, [0.99, 1.13].flatMap((x, i) => Array.from({ length: 8 }, (_, k) => { const a = (k / 8) * Math.PI * 2 + 0.2, q = L(x + (i ? 0.02 : 0), -1.363 + Math.sin(a) * 0.074, 1.507 + Math.cos(a) * 0.074), e = s * (i ? 0.007 : -0.007); return rod(q, q.clone().add(V(e, 0, 0)), 0.0065, 0.0065, 6); })), steel, true);
      }
      // the trailing arm, about the knee's pin
      const arm = new THREE.Group(), tip = new THREE.Group(), t0 = T.clone().sub(K), u = (t: number) => t0.clone().multiplyScalar(t);
      arm.position.copy(K);
      tip.position.copy(t0);
      low.add(arm);
      arm.add(tip);
      const A = (x: number, y: number, z: number) => L(x, y, z).sub(K);
      const lug = A(1.152, -1.428, 1.933);
      // two cheeks round the knee's cross tube that run together into the tube
      const cheek = (x: number, to: number) => {
        const c = new THREE.Shape(), R = 0.092, a = Math.atan2(-0.135, 0.2);
        // (drawn [aft, up] about the pin: round the eye, then along to the tube)
        c.moveTo(Math.cos(a + 1.75) * R, Math.sin(a + 1.75) * R); c.absarc(0, 0, R, a + 1.75, a - 1.75, false); c.lineTo(0.2, -0.185); c.lineTo(0.235, -0.065); c.closePath();
        const g = new THREE.ExtrudeGeometry(c, { depth: 0.03, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.015).rotateY(-Math.PI / 2), a3 = g.attributes.position;
        for (let i = 0; i < a3.count; i++) a3.setX(i, a3.getX(i) + x + (to - x) * Math.max(0, Math.min(1, (a3.getZ(i) - 0.03) / 0.19)));
        g.computeVertexNormals();
        return strip(g);
      };
      put(arm, [
        cheek(A(0.966, 0, 0).x, A(1.075, 0, 0).x), cheek(A(1.172, 0, 0).x, A(1.14, 0, 0).x), rod(A(0.94, -1.363, 1.507), A(1.2, -1.363, 1.507), 0.052, 0.052, 20),
        limb([A(1.072, -1.45, 1.64), A(1.1, -1.475, 1.7), A(1.164, -1.503, 1.81), A(1.228, -1.534, 1.93), A(1.29, -1.565, 2.04), A(1.35, -1.6, 2.18)], [0.07, 0.092, 0.09, 0.086, 0.078, 0.062], 22),
        ...[[1.17, -1.506, 1.822], [1.222, -1.531, 1.918]].map(([x, y, z]) => rod(A(x, y, z), A(x + 0.012, y - 0.006, z + 0.021), 0.092, 0.092, 22)),
        // the shock strut's lugs
        ...[-0.04, 0.04].map((e) => strip(new THREE.ExtrudeGeometry(new THREE.Shape([[-0.065, -0.09], [0.065, -0.09], [0.032, 0.02], [0, 0.036], [-0.032, 0.02]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.018, bevelEnabled: false }).translate(0, 0, -0.009).rotateY(-Math.PI / 2).translate(lug.x + e, lug.y, lug.z))),
        rod(lug.clone().add(V(-0.056, 0, 0)), lug.clone().add(V(0.056, 0, 0)), 0.02, 0.02, 12), strip(roundBox(0.1, 0.05, 0.12, 0.015).translate(lug.x + s * 0.01, lug.y - 0.075, lug.z)),
        strip(new THREE.TorusGeometry(0.03, 0.01, 8, 18).rotateY(Math.PI / 2).translate(u(1).x, u(1).y - 0.13, u(1).z + 0.02)),
      ], white);
      // (the rod along it that turns the wheel, in its bellows)
      const ra = A(1.25, -1.3, 1.6), rb = A(1.3, -1.405, 2.12), rr = (t: number) => ra.clone().lerp(rb, t);
      put(arm, [rod(rr(0), rr(1), 0.01, 0.01, 8), ...[[0, 0.04], [0.42, 0.5], [0.94, 1]].map(([a, b]) => rod(rr(a), rr(b), 0.018, 0.018, 10))], white, true);
      // (two coil springs in white paint on it, a collar at each of their ends)
      put(arm, [coil(rr(0.08), rr(0.4), 0.025, 0.0062, 9, 10), coil(rr(0.55), rr(0.82), 0.025, 0.0062, 8, 10), ...[0.07, 0.41, 0.54, 0.83].map((k) => rod(rr(k - 0.012), rr(k + 0.012), 0.031, 0.031, 14))], white, true);
      put(arm, [rod(rr(0.07), rr(0.83), 0.013, 0.013, 10)], bare1, true);
      {
        // the clamp round the arm, the hoses along it to the brake with their fittings
        put(arm, [band(A(1.17, -1.506, 1.822), A(1.234, -1.537, 1.939), 0.5, 0.0885, 0.02, V(0, -1, 0))], bare1, true);
        const run = [0, 1, 2].map((k) => pipe([A(1.13 + k * 0.022, -1.33 - k * 0.012, 1.6 + k * 0.01), A(1.15 + k * 0.026, -1.375 - k * 0.012, 1.69), A(1.19 + k * 0.026, -1.41 - k * 0.012, 1.8), A(1.245 + k * 0.024, -1.44 - k * 0.012, 1.93 + k * 0.01), A(1.3 + k * 0.02, -1.468 - k * 0.012, 2.04 + k * 0.012), A(1.33 + k * 0.018, -1.5 - k * 0.012, 2.11 + k * 0.014)], 0.0072, 34));
        put(arm, run.map((h) => h.hose), hose, true);
        put(arm, run.map((h) => h.ends), brass, true);
        // (the block they are screwed to, on the arm's back)
        put(arm, [strip(roundBox(0.07, 0.035, 0.05, 0.008).translate(A(1.26, 0, 0).x, A(0, -1.45, 0).y, A(0, 0, 1.985).z))], white, true);
      }
      // its end: the block that turns with the wheel, the axle and the brake
      const c = W.clone().sub(T), Q = (x: number, y: number, z: number) => L(x, y, z).sub(T);
      put(tip, [
        rod(V(-s * 0.05, 0.02, -0.03), V(s * 0.09, -0.02, 0.0), 0.06, 0.055, 16), rod(V(s * 0.06, c.y * 0.6, c.z * 0.6), V(c.x - s * 0.05, c.y, c.z), 0.055, 0.05, 16),
        strip(roundBox(0.08, 0.2, 0.14, 0.03).translate(s * 0.075, -0.03, -0.01)), rod(Q(1.36, -1.41, 2.25), Q(1.38, -1.5, 2.2), 0.026, 0.03, 10), rod(Q(1.3, -1.405, 2.1), Q(1.37, -1.415, 2.27), 0.02, 0.02, 10),
      ], white);
      {
        // the brake: its discs, the cast carrier with an arm to each of six bare metal pistons, the pipe round them
        const b = brake({ c, to: V(-s, 0, 0), x: s * c.x - 0.158, reach: 0.054, pistons: [-68, -8, 52, 128, 188, 248], r: 0.128, q: 0.03, disc: 0.186 });
        put(tip, [b.discs], dark);
        put(tip, [b.cast], white);
        put(tip, [b.caps], bare1);
        put(tip, [b.pipe], brass, true);
        const line = [0, 1].map((k) => pipe([V(s * 0.03, 0.075, -0.06 - k * 0.02), V(s * 0.085, 0.13, -0.05 - k * 0.025), c.clone().add(V(-s * (s * c.x - 0.12), 0.135 - k * 0.04, -0.105 - k * 0.03))], 0.0068, 18));
        put(tip, line.map((h) => h.hose), hose, true);
        put(tip, line.map((h) => h.ends), brass, true);
        put(tip, [-1, 1].flatMap((e) => [0.05, -0.08].map((y) => rod(V(s * 0.075, y, -0.01 + e * 0.069), V(s * 0.075, y, -0.01 + e * 0.081), 0.011, 0.011, 6))), steel, true);
      }
      const w = r.wheels[0];
      w.position.copy(c);
      tip.add(w);
      wheel(w, 0.38, 0.305, s, 6);
      // the shock strut: a fat white barrel with its dark placard band, the black gaiter and the bright rod below
      const sa = L(0.965, -0.837, 1.59), len = 0.52;
      const up = put(leg.pivot, [lz([[0.001, -0.03], [0.036, -0.03], [0.036, 0.05], [0.062, 0.07], [0.078, 0.075], [0.078, 0.12], [0.072, 0.125], [0.072, 0.4], [0.079, 0.405], [0.079, 0.45], [0.066, 0.46], [0.066, len], [0.001, len]], len)], white);
      {
        // (drawn to its length, as it is) its two black data plates, the collar's bolts, the filler valve
        const fit = (g: THREE.BufferGeometry) => strip(g.scale(1, 1 / len, 1)), tags = [V(1, 0, 0.35), V(-1, 0, -0.35)].map((q) => label(V(0, 0.36, 0), V(0, 0.225, 0), 0.072, 1.75, q, 9)), small1 = label(V(0, 0.19, 0), V(0, 0.15, 0), 0.072, 0.6, V(0, 0, 1), 3);
        put(up, [...tags.map((g) => fit(g.sheet)), fit(small1.sheet)], black, true);
        put(up, [...tags.map((g) => fit(g.print)), fit(small1.print)], ink, true);
        put(up, [fit(flange(V(0, 0.452, 0), V(0, 1, 0), 0.08, 0.01, 14).heads), fit(rod(V(0.06, 0.1, 0.035), V(0.09, 0.1, 0.052), 0.012, 0.009, 8))], steel, true);
        put(up, [fit(band(V(0, 0, 0), V(0, len, 0), 0.745, 0.0725, 0.014, V(0, 0, -1)))], bare1, true);
      }
      const ram = put(leg.pivot, [lz([[0.001, -0.026], [0.03, -0.026], [0.03, 0.03], [0.05, 0.045], [0.05, 0.085], [0.001, 0.085]], len)], white);
      put(ram, [lz([[0.044, 0.08], [0.044, len]], len)], chrome);
      // (nothing over the rod: photographs of the jet show it bare, with a clamp above the lug)
      put(ram, [strip(rod(V(0, 0.088, 0), V(0, 0.118, 0), 0.051, 0.051, 22).scale(1, 1 / len, 1))], bare1);
      const [, ky, kz] = MAIN.knee, reach = Math.hypot(MAIN.wheel[1] - ky, MAIN.wheel[2] - kz), rest = Math.asin((ky - MAIN.wheel[1]) / reach), drop = K.y - seat[0].y;
      r.arm = { o: arm, reach, rest, drop, fold: MAIN.fold * D2R, tip: { o: tip, axis: V(-0.859, s * 0.416, s * 0.299).normalize(), angle: MAIN.turn * D2R }, shock: { m1: up, m2: ram, a: sa, b: lug, l1: len, l2: len } };
      r.extend = Math.sin(rest + MAIN.droop * D2R) * reach - drop;
      // the side brace in from its lugs to the bay's inner wall, whose joint stays put against the bay's front while the leg swings; the jack that pulls the leg in
      const p = B([0.31, -0.647, 1.666]), q = B([0.82, -1.203, 1.419]), l1 = 0.348, l2 = 0.4505, eye = (R: number, l: number, a: number, b: number): P2[] => [[0.001, -0.02], [a, -0.02], [a, 0.05], [R, 0.09], [R, l - 0.09], [b, l - 0.05], [b, l + 0.02], [0.001, l + 0.02]];
      brace('fold', put(v.body, [lz(eye(0.044, l1, 0.036, 0.034), l1)], white), put(v.body, [lz(eye(0.042, l2, 0.036, 0.04), l2), strip(new THREE.SphereGeometry(0.056, 14, 10).scale(1, 1 / l2, 1)), strip(new THREE.SphereGeometry(0.052, 14, 10).scale(1, 1 / l2, 1).translate(0, 1, 0))], white), p, q, l1, l2, V(s * 0.742, -0.052, -0.668));
      const j = B([0.296, -0.413, 1.58]), jq = B([0.678, -0.57, 1.464]), jl = 0.4;
      brace('jack', put(v.body, [lz([[0.001, -0.02], [0.034, -0.02], [0.034, 0.03], [0.052, 0.045], [0.052, jl - 0.05], [0.034, jl - 0.045], [0.034, jl], [0.001, jl]], jl)], white), put(v.body, [lz([[0.001, -0.025], [0.028, -0.025], [0.028, 0.03], [0.02, 0.035], [0.02, jl], [0.001, jl]], jl)], chrome), j, jq, jl, jl);
      put(leg.pivot, [-0.026, 0.026].map((e) => strip(roundBox(0.07, 0.07, 0.014, 0.005).translate(L(0.678, -0.57, 1.464).x, L(0.678, -0.57, 1.464).y - 0.015, L(0.678, -0.57, 1.464).z + e))), white);
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), W = seat, ay = W[0].y + H.y, az = W[0].z + H.z;
      leg.axis.set(1, 0, 0);
      leg.retractDeg = NOSE.swing;
      const c = (y: number) => L(0, y, -3.748 + ((y + 0.325) / (ay + 0.325)) * (az + 3.748)), plate = (pts: P2[], x: number, t: number) => strip(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-(z - H.z), y - H.y))), { depth: t, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x - t / 2, 0, 0));
      put(leg.pivot, [
        // the trunnion with its two struts, the barrel and its collars
        rod(L(-0.16, -0.325, -3.748), L(0.16, -0.325, -3.748), 0.045, 0.045, 16), ...[-1, 1].map((e) => rod(L(e * 0.13, -0.33, -3.748), c(-0.66).add(V(e * 0.045, 0, 0)), 0.024, 0.024, 10)),
        rod(c(-0.3), c(-1.09), 0.065, 0.065, 22), ...[[-0.52, -0.56, 0.072], [-0.84, -0.9, 0.074], [-1.07, -1.13, 0.092], [-1.145, -1.17, 0.098]].map(([a, b, q]) => rod(c(a), c(b), q, q, 24)),
        // the plates behind it that the drag brace pulls on
        ...[-0.04, 0.04].map((x) => plate([[-3.72, -0.86], [-3.64, -0.9], [-3.53, -0.985], [-3.525, -1.03], [-3.56, -1.06], [-3.72, -1.09]], x, 0.018)), rod(L(-0.065, -1.015, -3.557), L(0.065, -1.015, -3.557), 0.03, 0.03, 16),
        // the steering unit: its body, the motor across the back, the arms forward to the launch bar's pin
        rod(c(-1.16), c(-1.27), 0.085, 0.078, 24), rod(c(-1.26), c(-1.345), 0.062, 0.062, 22), rod(L(-0.085, -1.17, -3.59), L(0.085, -1.17, -3.59), 0.066, 0.066, 20), rod(L(-0.1, -1.17, -3.59), L(0.1, -1.17, -3.59), 0.03, 0.03, 12),
        ...[-1, 1].flatMap((e) => [plate([[-3.6, -1.2], [-3.7, -1.22], [-4.0, -1.245], [-4.005, -1.295], [-3.7, -1.3], [-3.58, -1.24]], e * 0.088, 0.016), rod(L(e * 0.105, -1.215, -3.62), L(e * 0.105, -1.262, -3.93), 0.011, 0.011, 8), plate([[-3.93, -1.17], [-3.96, -1.17], [-3.975, -1.34], [-3.95, -1.345]], e * 0.112, 0.012)]),
        rod(L(-0.115, -1.271, -3.977), L(0.115, -1.271, -3.977), 0.018, 0.018, 12),
        // the towing eye on its side, the brackets of what it carries at the front
        strip(new THREE.TorusGeometry(0.033, 0.012, 8, 18).rotateY(Math.PI / 2).translate(c(-0.74).x - 0.08, c(-0.74).y, c(-0.74).z + 0.01)), rod(c(-0.7), c(-0.7).add(V(-0.085, 0, 0.01)), 0.02, 0.02, 10),
        strip(roundBox(0.09, 0.03, 0.12, 0.008).translate(c(-0.6).x - 0.05, c(-0.6).y, c(-0.6).z - 0.1)), strip(roundBox(0.1, 0.04, 0.12, 0.008).translate(c(-1.0).x - 0.04, c(-1.0).y, c(-1.0).z - 0.1)),
      ], white);
      // the valve pack at its front, the landing light and the three approach lights
      put(leg.pivot, [strip(roundBox(0.085, 0.16, 0.075, 0.012).translate(-0.045, -0.9 - H.y, -3.905 - H.z)), rod(L(-0.095, -0.82, -3.9), L(-0.095, -1.05, -3.9), 0.034, 0.034, 14), rod(L(-0.03, -1.0, -3.9), L(-0.03, -1.05, -3.9), 0.03, 0.03, 12),
        strip(roundBox(0.082, 0.2, 0.07, 0.01).translate(-0.095, -0.7 - H.y, -3.9 - H.z)), strip(lathe([[0.001, 0.085], [0.045, 0.08], [0.074, 0.02], [0.078, 0], [0.072, 0]], 24).translate(0, -0.535 - H.y, -3.91 - H.z))], white);
      put(leg.pivot, [strip(lathe([[0.001, -0.014], [0.04, -0.01], [0.071, 0.004]], 24).translate(0, -0.535 - H.y, -3.91 - H.z))], pm.lens);
      for (const [y, col] of [[-0.64, 0x1f9a52], [-0.695, 0xd08a1c], [-0.75, 0xc22a22]] as const) put(leg.pivot, [strip(new THREE.CircleGeometry(0.021, 18).rotateY(Math.PI).translate(-0.095, y - H.y, -3.9365 - H.z))], std(col, 0.3, 0, { emissive: col, emissiveIntensity: 0.35 }), true);
      put(leg.pivot, [[-0.02, 0.02], [0.03, 0.03], [0.055, 0.0]].map(([x, d]) => tube([L(x, -0.36, -3.8), c(-0.55).add(V(x, 0, -0.075 - d)), c(-0.8).add(V(x * 0.8, 0, -0.08)), c(-1.02).add(V(x * 0.5, 0, -0.095)), c(-1.2).add(V(x * 1.4, 0, -0.09))], 0.007, 6, 18)), hose, true);
      {
        // clamps round the barrel, the data plates, brass on the hoses' ends, bolts round the steering unit
        const low1 = c(-1.2);
        put(leg.pivot, [band(c(-0.3), c(-1.09), 0.42, 0.065, 0.014, V(1, 0, -0.5)), band(c(-0.3), c(-1.09), 0.62, 0.065, 0.014, V(1, 0, -0.5)), rod(c(-1.272), c(-1.286), 0.0785, 0.0785, 26)], bare1, true);
        const tags = [label(c(-0.83), c(-0.73), 0.065, 1.2, V(-1, 0, 0.35), 6), label(c(-1.135), c(-1.075), 0.092, 0.7, V(1, 0, -0.2), 4)];
        put(leg.pivot, tags.map((g) => g.sheet), black, true);
        put(leg.pivot, tags.map((g) => g.print), ink, true);
        put(leg.pivot, [flange(c(-1.145), c(-2), 0.0985, 0.004, 16).heads, ...[-1, 1].map((e) => rod(V(e * 0.099, low1.y + 0.03, L(0, 0, -3.59).z), V(e * 0.109, low1.y + 0.03, L(0, 0, -3.59).z), 0.017, 0.017, 6)), ...[-1, 1].map((e) => rod(L(e * 0.112, -1.271, -3.977), L(e * 0.124, -1.271, -3.977), 0.013, 0.013, 6))], steel, true);
        const run = [0, 1].map((k) => pipe([c(-0.62).add(V(0.06 + k * 0.012, 0, 0.045)), c(-0.8).add(V(0.066 + k * 0.012, 0, 0.05)), c(-0.98).add(V(0.074 + k * 0.012, 0, 0.045)), c(-1.1).add(V(0.094 + k * 0.012, 0, 0.035)), c(-1.2).add(V(0.09 + k * 0.012, 0, 0.06))], 0.0068, 26));
        put(leg.pivot, run.map((h) => h.hose), hose, true);
        put(leg.pivot, run.map((h) => h.ends), brass, true);
      }
      // the launch bar: two rails to its T-shaped head; it folds up along the leg
      const bar = new THREE.Group(), b0 = L(0, -1.271, -3.977), tipB = V(0, 0.274, -0.694), bu = tipB.clone().normalize(), bn = V(0, bu.z, -bu.y).negate();
      bar.position.copy(b0);
      leg.pivot.add(bar);
      put(bar, [...[-0.026, 0.026].map((x) => strip(new THREE.BoxGeometry(0.012, 0.055, 0.7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), bu)).translate(x, tipB.y / 2, tipB.z / 2))), rod(V(-0.05, 0, 0), V(0.05, 0, 0), 0.032, 0.032, 14), rod(tipB.clone().add(V(-0.055, 0, 0)), tipB.clone().add(V(0.055, 0, 0)), 0.028, 0.028, 16), rod(tipB.clone().addScaledVector(bu, -0.05), tipB, 0.024, 0.026, 12)], white);
      put(bar, [strip(new THREE.BoxGeometry(0.042, 0.02, 0.62).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, -1), bu)).translate(0, tipB.y / 2 + bn.y * 0.008, tipB.z / 2 + bn.z * 0.008))], dark);
      leg.turn = { o: bar, axis: V(1, 0, 0), angle: NOSE.bar * D2R, from: 0 };
      // below the collar: the bright piston, the axle, the holdback fitting and the two wheels
      put(low, [rod(c(-1.15), c(ay + 0.05), 0.046, 0.046, 20)], chrome);
      put(low, [rod(c(ay + 0.09), c(ay - 0.03), 0.056, 0.056, 18), strip(roundBox(0.1, 0.1, 0.13, 0.02).translate(0, ay + 0.015 - H.y, az - H.z)), rod(V(W[0].x - 0.09, W[0].y, W[0].z), V(W[1].x + 0.09, W[1].y, W[1].z), 0.032, 0.032, 16)], white);
      const la = L(0, -1.249, -3.67), lb = L(0, ay + 0.045, -3.68), arms = (l: number, x: number) => put(leg.pivot, [-1, 1].map((e) => strip(new THREE.BoxGeometry(0.02, 1, 0.058).translate(e * x, 0.5, 0))).concat([strip(new THREE.CylinderGeometry(0.02, 0.02, 0.11, 12).rotateZ(Math.PI / 2).scale(1, 1 / l, 1)), strip(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 12).rotateZ(Math.PI / 2).scale(1, 1 / l, 1).translate(0, 1, 0)), strip(new THREE.BoxGeometry(x * 2, 0.3, 0.012).translate(0, 0.55, 0))]), white);
      r.links = { upper: arms(0.405, 0.042), lower: arms(0.372, 0.028), a: la, b: lb, l1: 0.405, l2: 0.372, pole: V(0, 0, 1) };
      // the holdback fitting at their knee: two cheeks with the claw's pin between them, a spring on top; it folds flat with the leg
      const claw = new THREE.Group(), rest = la.distanceTo(lb);
      leg.pivot.add(claw);
      put(claw, [...[-0.022, 0.022].map((x) => limb([V(x, 0, -0.01), V(x, 0, 0.13)], [0.02, 0.012], 10)), rod(V(-0.04, 0, 0.03), V(0.04, 0, 0.03), 0.017, 0.017, 12), rod(V(-0.03, 0, 0.12), V(0.03, 0, 0.12), 0.011, 0.011, 10),
        rod(V(0, 0.04, -0.03), V(0, 0.034, 0.075), 0.006, 0.006, 8), rod(V(0, -0.01, -0.028), V(0, 0.046, -0.028), 0.008, 0.008, 8), rod(V(0, 0, 0.072), V(0, 0.04, 0.072), 0.007, 0.007, 8)], white);
      put(claw, [rod(V(0, 0.039, -0.015), V(0, 0.035, 0.06), 0.012, 0.012, 12)], dark);
      r.links.end = { o: claw, d: [rest, rest + NOSE.stroke], a: [0.17, -1.8] };
      r.wheels.forEach((w, i) => { w.position.copy(W[i]).setX(i ? 0.22 : -0.22); low.add(w); wheel(w, 0.28, 0.17, i ? 1 : -1, 10); });
      r.extend = NOSE.stroke;
      // the drag brace: its thick barrel from the bay's end, the bright rod to the leg; and the long belly plate it carries
      const p = V(0, -0.382, -2.461), q = V(0, -1.015, -3.557), l1 = 1.02, l2 = 1.08;
      brace('jack', put(v.body, [lz([[0.001, -0.03], [0.034, -0.03], [0.034, 0.05], [0.054, 0.08], [0.054, 0.82], [0.062, 0.83], [0.062, 0.9], [0.056, 0.905], [0.056, 0.98], [0.064, 0.985], [0.064, l1], [0.001, l1]], l1)], white),
        put(v.body, [lz([[0.001, -0.028], [0.03, -0.028], [0.03, 0.04], [0.036, 0.07], [0.036, l2], [0.001, l2]], l2)], chrome), p, q, l1, l2);
      {
        // (its data plate and clamps)
        const up = r.braces[r.braces.length - 1].m1, fit = (g: THREE.BufferGeometry) => strip(g.scale(1, 1 / l1, 1)), tags = [V(1, 0, 0.3), V(-1, 0, -0.3)].map((d) => label(V(0, 0.52, 0), V(0, 0.4, 0), 0.054, 1.5, d, 7));
        put(up, tags.map((g) => fit(g.sheet)), black, true);
        put(up, tags.map((g) => fit(g.print)), ink, true);
        put(up, [fit(band(V(0, 0, 0), V(0, l1, 0), 0.22, 0.054, 0.014, V(1, 0, 0))), fit(band(V(0, 0, 0), V(0, l1, 0), 0.66, 0.054, 0.014, V(1, 0, 0)))], bare1, true);
      }
      const pl = make(PLATE, -0.3, p, V(1, 0, 0), 30, slabZ(-3.5, -2.55, -0.07, 0.07), (f) => [-3.3, -3.0, -2.7].map((z) => tint(press(f, slab(z - 0.012, z + 0.012, -0.066, 0.066, 0.004, 1), [], 0.05), 1.05)));
      pl.leg.along = { leg, at: q.clone().sub(H) };
    }
  }
}

/** a round one */
export const disc = (z: number, x: number, r: number, n: number): P2[] => Array.from({ length: n }, (_, k): P2 => [z + Math.cos((k / n) * Math.PI * 2) * r, x + Math.sin((k / n) * Math.PI * 2) * r]);
/** a plain panel, z0..z1 by x0..x1, as an outline [z, x] */
export const slabZ = (z0: number, z1: number, x0: number, x1: number): P2[] => [[z0, x0], [z1, x0], [z1, x1], [z0, x1]];

/** A wheel (its axle along x, its face to the side `s`): the tyre with its grooves; the main wheels' hub is a dished disc with oval holes, the nose wheels' has thin spokes. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, n: number): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (n === 6 ? 0.565 : 0.51), hub = new THREE.MeshStandardMaterial({ color: 0xb9bbb6, roughness: 0.5, metalness: 0.15 }), dark = new THREE.MeshStandardMaterial({ color: 0x141617, roughness: 0.85, metalness: 0.1 });
  const prof: P2[] = [[rim, -hw * 0.78], [rim + (r - rim) * 0.3, -hw * 0.97], [r - hw * 0.42, -hw], [r - hw * 0.1, -hw * 0.82]];
  for (let k = 0; k <= 24; k++) {
    const x = -hw * 0.74 + (k / 24) * hw * 1.48;
    prof.push([r - ([-0.45, -0.15, 0.15, 0.45].some((g) => Math.abs(x / hw - g) < 0.035) ? 0.008 : 0) - 0.012 * (x / hw) ** 4, x]);
  }
  prof.push([r - hw * 0.1, hw * 0.82], [r - hw * 0.42, hw], [rim + (r - rim) * 0.3, hw * 0.97], [rim, hw * 0.78]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    to.add(o);
  };
  // (drawn facing +z, then turned to the side the wheel shows)
  const out = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2));
  add([lathe(prof, 48).rotateY(Math.PI / 2)], pm.tire);
  if (n === 6) {
    // the main wheel, off a photograph of an F/A-18E's: six rounded holes, a black ring where the plate meets the rim, a brass-coloured ring round the axle's nut
    const R0 = rim * 0.985, c = castWheel({ R: R0, hw, s, holes: 6, at: 0.51, size: [0.105, 0.125], egg: 0.2, face: 0.55, edge: 0.75, bolts: 6, boltAt: 0.67 }), q = c.face, brass = new THREE.MeshStandardMaterial({ color: 0xa08c4e, roughness: 0.45, metalness: 0.55 }), nut = new THREE.MeshStandardMaterial({ color: 0xaeb1b0, roughness: 0.35, metalness: 0.6 });
    add([c.cast, out(lathe([[R0 * 0.2, q + 0.026], [R0 * 0.24, q + 0.024], [R0 * 0.31, q + 0.004], [R0 * 0.33, q - 0.001]].reverse() as P2[], 36))], hub);
    add([out(lathe([[R0 * 0.755, q + 0.006], [R0 * 0.768, q + 0.0125], [R0 * 0.782, q + 0.013], [R0 * 0.79, q + 0.011]].reverse() as P2[], 48)), c.well], dark);
    add([out(lathe([[0.001, q + 0.028], [R0 * 0.165, q + 0.03], [R0 * 0.2, q + 0.029], [R0 * 0.205, q + 0.022]].reverse() as P2[], 36))], brass);
    add([c.bolts, out(new THREE.CylinderGeometry(R0 * 0.105, R0 * 0.105, 0.012, 6).rotateX(Math.PI / 2).translate(0, 0, q + 0.034)), out(new THREE.CylinderGeometry(R0 * 0.06, R0 * 0.06, 0.008, 14).rotateX(Math.PI / 2).translate(0, 0, q + 0.042))], nut);
    return;
  }
  const f = hw * 0.2, R = rim * 0.985;
  // the rim's lip, its slope in to the face, the face with its holes, the cap
  const face = new THREE.Shape(), R1 = R * 0.8;
  face.absarc(0, 0, R1, 0, Math.PI * 2, false);
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2, h = new THREE.Path();
    const e = 0.055, o = (q: number, b: number): [number, number] => [Math.cos(a + b) * q, Math.sin(a + b) * q], g = Math.PI / n;
    h.moveTo(...o(R1 * 0.36, -g + e * 2)); h.lineTo(...o(R1 * 0.9, -g + e)); h.lineTo(...o(R1 * 0.92, 0)); h.lineTo(...o(R1 * 0.9, g - e)); h.lineTo(...o(R1 * 0.36, g - e * 2)); h.closePath();
    face.holes.push(h);
  }
  const lip: P2[] = [[R * 1.05, hw * 0.74], [R * 1.03, hw * 0.84], [R * 0.93, hw * 0.8], [R * 0.9, f + hw * 0.1], [R1, f], [R1 * 0.98, f - 0.012]];
  const cap: P2[] = [[R1 * 0.33, f - 0.002], [R1 * 0.33, f + 0.03], [R1 * 0.24, f + 0.036], [R1 * 0.24, f + 0.06], [R1 * 0.1, f + 0.062], [0.001, f + 0.05]];
  add([out(new THREE.ExtrudeGeometry(face, { depth: 0.014, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, f - 0.014)), out(lathe(lip, 40)), out(lathe(cap, 24)),
    ...Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2; return out(new THREE.CylinderGeometry(R * 0.028, R * 0.028, 0.012, 8).rotateX(Math.PI / 2).translate(Math.cos(a) * R1 * 0.955, Math.sin(a) * R1 * 0.955, f + 0.003)); }),
    // the inner side: a plain rim
    out(lathe([[R * 1.05, -hw * 0.74], [R * 1.03, -hw * 0.84], [R * 0.92, -hw * 0.8], [R * 0.86, -hw * 0.3]].reverse() as P2[], 40))], hub);
  add([out(new THREE.CircleGeometry(R * 0.95, 32).translate(0, 0, f - 0.05)), out(new THREE.CircleGeometry(R * 0.95, 32).rotateY(Math.PI).translate(0, 0, -hw * 0.3))], dark);
}

/** The recess on the nacelle's lower corner, beside the wheel bay: the skin's corner taken out, the panel behind, its ledge and its ends. */
function recess(v: AirframeVisual, paint: THREE.Material, s: number, mat: THREE.Material): void {
  const z0 = 1.878, z1 = 2.955, top = (z: number) => -0.59 + ((z - z0) / (z1 - z0)) * 0.046, floor = (z: number) => (z < 2.42 ? 1.092 : 1.055), x0 = 1.096;
  const m = (top(z1) - top(z0)) / (z1 - z0), n = V(0, 1, -m).normalize();
  for (const o of v.body.children) {
    const k = o as THREE.Mesh;
    if (k.isMesh && k.material === paint) cut(k.geometry, [below(V(-s, 0, 0), -x0), below(n, n.y * top(z0) + n.z * z0), below(V(0, 0, 1), z1), below(V(0, 0, -1), -z0)]);
  }
  const g = new Bay(), X = (x: number) => s * x;
  /** the nacelle's skin outside x0 and under the ledge, at z */
  const skin = (z: number): P2[] => bodyRing(z).filter(([x, y]) => x > x0 && y < top(z) && y > -1).sort((a, b) => b[1] - a[1]);
  const outX = (z: number, y: number) => { const r = skin(z); let b = r[0]; for (const p of r) if (Math.abs(p[1] - y) < Math.abs(b[1] - y)) b = p; return b[0]; };
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number) => {
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap((p) => [p.x, p.y, p.z]), 3));
    q.computeVertexNormals();
    g.add(q, t);
  };
  // the panel in its four fields, the step half way, the ledge above it
  const zs = [z0, 1.96, 2.05, 2.13, 2.22, 2.32, 2.42, 2.4201, 2.52, 2.63, 2.74, 2.85, z1], low = (z: number) => belly(x0 + 0.003, z) + 0.001;
  for (let i = 0; i + 1 < zs.length; i++) {
    const a = zs[i], b = zs[i + 1], fa = X(floor(a)), fb = X(floor(b));
    quad(V(fa, low(a) - 0.002, a), V(fb, low(b) - 0.002, b), V(fb, top(b), b), V(fa, top(a), a), a < 2.13 ? 0.34 : a < 2.42 ? 0.26 : a < 2.52 ? 0.36 : 0.85);
    quad(V(X(1.05), low(a), a), V(X(1.05), low(b), b), V(X(x0 + 0.003), low(b), b), V(X(x0 + 0.003), low(a), a), 0.7);
    // (a lip closes the hair's breadth between this ledge and the skin's cut edge)
    const lip = [V(X(x0 + 0.0005), low(a) - 0.004, a), V(X(x0 + 0.0005), low(b) - 0.004, b), V(X(x0 + 0.0005), low(b) + 0.001, b), V(X(x0 + 0.0005), low(a) + 0.001, a)] as const;
    quad(lip[0], lip[1], lip[2], lip[3], 0.7);
    quad(lip[3], lip[2], lip[1], lip[0], 0.7);
  }
  for (let i = 0; i < 6; i++) {
    const a = z0 + ((z1 - z0) * i) / 6, b = z0 + ((z1 - z0) * (i + 1)) / 6;
    quad(V(X(1.05), top(a), a), V(X(1.05), top(b), b), V(X(outX(b, top(b)) + 0.002), top(b), b), V(X(outX(a, top(a)) + 0.002), top(a), a), 0.6);
  }
  for (const z of [z0, z1]) {
    const pts: P2[] = [[1.05, top(z) + 0.004], [outX(z, top(z)) + 0.003, top(z) + 0.004], ...skin(z).map(([x, y]): P2 => [x + 0.002, y]), [x0, belly(x0, z)], [1.05, belly(x0, z)]];
    g.add(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(X(a), b)))).translate(0, 0, z), 0.7);
  }
  // its frames, and the ejector's foot that the missile's rail bolts to
  for (const [z, w] of [[2.13, 0.02], [2.46, 0.03], [2.52, 0.02], [2.7, 0.018], [2.79, 0.018]]) { const y0 = belly(x0, z) + 0.008; g.add(new THREE.BoxGeometry(0.016, top(z) - y0, w).translate(X(floor(z) + 0.008), (top(z) + y0) / 2, z), z < 2.6 ? 0.45 : 1); }
  g.add(new THREE.BoxGeometry(0.014, 0.018, 0.4).translate(X(1.062), -0.615, 2.73), 1);
  v.addMesh(g.build(-1.2, -0.5), mat, v.body, false);
}
