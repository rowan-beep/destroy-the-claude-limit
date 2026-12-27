// The Su-35S's landing gear: the doors are made of the very skin that is cut out for them (so they close flush), the bays behind them,
// the main legs that swing forward about one slanted pin until their wheels lie flat over the intakes' ducts, and the twin-wheeled nose
// leg that folds forward under the cockpit.
//
// Where the parts are comes from the panel lines of the model the body was measured on, from "Russian Su-35S Multirole Air Superiority
// Fighter" by ikhsanfahrip on Sketchfab, whose gear is down (numbers only, no mesh of either is used), and from photographs of jet 07 at
// Le Bourget in 2013:
// - each main bay has two doors, both made of the fairing between the engine's box and the wing and hinged at its outer edge: one over the
//   leg, one ahead of it over the wheel, which opens far out under the wing and takes a crescent of the engine box's wall with it
// - the nose bay has one long door on its right edge; a narrow plate under the drag strut closes the groove the strut lies in
// GUESS: the tyres' size (1030 x 350 and 620 x 180 mm, set against photographs), the shocks' travel, the pin's exact slant (worked out so
// that the wheel ends up flat in its bay), the pipes and boxes on the bays' walls.
import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { P2, join, strip, lathe, rod, tube, roundBox, modelDensity } from './kit';
import { partMaterials } from './parts';
import { doorRod } from './gear';
import { frame } from './f15exBays';
import { band, hose as hosed } from './gearDetails';
import { sheet, wingRoot, skinX, skinY, wing, foilAt, depthOf } from './su35Shape';
import type { P3 } from './kit';
import { below, cut, hang, press, slab, tint, Bay, trough, bulkhead, bare, type Door, type Face, type Tint } from './f16Gear';
import { limb, opening, slabZ } from './fa18Gear';
import { along, grow, inside, round } from './f35aGear';

const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

type V3 = THREE.Vector3;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the main leg (right side): its pin's middle, the slanted line it turns about, how far, the shock's travel; the foot of its line on the ground */
const MAIN = { pin: [1.84, 0.2, 1.5], axis: [0.6284, 0.6289, 0.4578], swing: 121.51, stroke: 0.12 } as const;
/** the nose leg: it is drawn in a little as it folds */
const NOSE = { pin: [0, 0, -4.6], swing: 106, stroke: 0.1, home: -0.06 } as const;
/** the legs as gear.ts first builds them (their wheels are where the jet's weight puts them: `gear` in specs.ts) */
export const PINS = { main: MAIN.pin, nose: NOSE.pin };
export const WHEELS = { main: { r: 0.515, w: 0.33 }, nose: { r: 0.31, w: 0.175, x: 0.12 } } as const;

// ---------------------------------------------------------------------------
// the main doors' outlines (right side)
// ---------------------------------------------------------------------------
/** where the front door ends and the leg's begins; the bay's two ends */
export const SPLIT = 0.21;
const FRONT = -1.28, REAR = 2.36, HINGE = 2.205;
/** the front door's outer edge, on the wing's flat underside; how far down the engine box's wall it reaches */
const flap = along([[FRONT, 1.79], [-1.2, 1.86], [-1.06, HINGE], [SPLIT, HINGE]]);
const bite = along([[-1.2, 0], [-1.16, 0.035], [-1.1, 0.085], [-1.0, 0.135], [-0.9, 0.16], [-0.8, 0.165], [-0.7, 0.155], [-0.6, 0.135], [-0.5, 0.11], [-0.35, 0.065], [-0.2, 0.025], [-0.08, 0]]);
// (over the leg the fairing's own edge; at its end, beside the flaperon's root, it runs straight on inside it)
export const outer = (z: number): number => (z < SPLIT ? flap(z) : wingRoot.edge(Math.min(z, 2.16))[0] + (z < 2.16 ? 0.005 : 0.005 - 0.06 * (z - 2.16)));
export const lower = (z: number): number => wingRoot.crease(z)[1] - bite(z);
const kept = new Map<number, number>();
/** the height of the fairing, and beyond it of the wing's underside */
export function root(x: number, z: number): number {
  const u = Math.abs(x), k = Math.round(u * 2000) * 100000 + Math.round((z + 10) * 2000);
  let y = kept.get(k);
  if (y === undefined) kept.set(k, (y = wingRoot.under(u, z)));
  return y;
}
/** the underside's height at x, z near the middle of the jet */
export const belly = (x: number, z: number): number => skinY(x, z, false);
const wayIn = (f: (x: number, z: number) => number) => (x: number, z: number, e = 0.012): V3 => V(-(f(x + e, z) - f(x - e, z)) / (2 * e), 1, -(f(x, z + e) - f(x, z - e)) / (2 * e)).normalize();
const rootIn = wayIn(root), bellyIn = wayIn(belly);
const steps = (a: number, b: number, d: number): number[] => { const n = Math.max(1, Math.round((b - a) / d)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };

/** Cut a main door (side s, from z0 to z1) out of the skin: first the box round it, then slice by slice what lies above its lower edge and inside its outer one; the rest goes back. */
function mainDoor(v: AirframeVisual, paint: THREE.Material, s: number, z0: number, z1: number): THREE.BufferGeometry {
  const box = [below(V(0, 0, 1), z1), below(V(0, 0, -1), -z0), below(V(s, 0, 0), 2.25), below(V(-s, 0, 0), -1.3), below(V(0, 1, 0), 0.3), below(V(0, -1, 0), 0.55)], sheet: THREE.BufferGeometry[] = [];
  for (const o of v.body.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== paint) continue;
    const c = cut(m.geometry, box);
    if (c) sheet.push(c);
  }
  const rest = join(sheet), out = slices(rest, s, z0, z1, (z) => lower(z) - 0.003, () => 0, outer), back = new THREE.Mesh(rest, paint);
  back.castShadow = back.receiveShadow = true;
  v.body.add(back);
  return out;
}
/** the triangles of `g` that reach into the stretch from a to b along the jet */
function stretchOf(g: THREE.BufferGeometry, a: number, b: number): THREE.BufferGeometry {
  const p = g.attributes.position, n = g.index ? g.index.count : p.count, at = (i: number) => (g.index ? g.index.getX(i) : i), ids: number[] = [];
  for (let i = 0; i < n; i += 3) {
    const t = [at(i), at(i + 1), at(i + 2)], z = [p.getZ(t[0]), p.getZ(t[1]), p.getZ(t[2])];
    if (Math.max(z[0], z[1], z[2]) > a && Math.min(z[0], z[1], z[2]) < b) ids.push(...t);
  }
  const o = new THREE.BufferGeometry();
  for (const [name, q] of Object.entries(g.attributes)) {
    const s = q.itemSize, arr = new Float32Array(ids.length * s);
    ids.forEach((v, k) => { for (let c = 0; c < s; c++) arr[k * s + c] = q.getComponent(v, c); });
    o.setAttribute(name, new THREE.Float32BufferAttribute(arr, s));
  }
  return o;
}
/** the mirror image of loose triangles (position, normal, colour), wound the right way round again */
function mirrored(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const o = g.clone();
  for (const [name, q] of Object.entries(o.attributes)) {
    const a = q.array as Float32Array, s = q.itemSize, flip = name === 'position' || name === 'normal';
    if (flip) for (let i = 0; i < a.length; i += s) a[i] = -a[i];
    for (let i = 0; i + 3 * s <= a.length; i += 3 * s) for (let c = 0; c < s; c++) { const t = a[i + s + c]; a[i + s + c] = a[i + 2 * s + c]; a[i + 2 * s + c] = t; }
  }
  return o;
}
/** take out of `from` (with `copy`, out of a copy of it), slice by slice between z0 and z1, what lies above lo, below hi and between x0 and x1; it comes back in one piece */
function slices(from: THREE.BufferGeometry, s: number, z0: number, z1: number, lo: (z: number) => number, x0: (z: number) => number, x1: (z: number) => number, hi?: (z: number) => number, copy = false): THREE.BufferGeometry {
  const out: THREE.BufferGeometry[] = [], zs = steps(z0, z1, 0.05), own = copy ? stretchOf(from, z0, z1) : from;
  // (the outer edge's bends are slices' ends too)
  for (const z of [-1.2, -1.06]) if (z > z0 && z < z1) zs.push(z);
  zs.sort((a, b) => a - b);
  for (let i = 0; i + 1 < zs.length; i++) {
    const [a, b] = [zs[i], zs[i + 1]], d = b - a;
    if (d < 1e-4) continue;
    const over = (f: (z: number) => number, k: number) => { const n = V(0, d * k, -(f(b) - f(a)) * k).normalize(); return below(n, n.y * f(a) + n.z * a); }, side = (f: (z: number) => number, k: number) => { const n = V(s * d * k, 0, -(f(b) - f(a)) * k).normalize(); return below(n, n.x * s * f(a) + n.z * a); };
    const c = cut(copy ? stretchOf(own, a, b) : own, [below(V(0, 0, 1), b), below(V(0, 0, -1), -a), over(lo, -1), ...(hi ? [over(hi, 1)] : []), side(x1, 1), side(x0, -1)]);
    if (c) out.push(c);
  }
  return join(out);
}
/** a piece of skin made into a plate on a door's inner face, from a to b behind the skin, lit like the skin it follows */
function plate(skin: THREE.BufferGeometry, a: number, b: number): THREE.BufferGeometry {
  const p = skin.attributes.position, q = skin.attributes.normal, pos: number[] = [], nor: number[] = [], edges = new Map<string, [number, number] | null>(), key = (i: number) => `${Math.round(p.getX(i) * 9000)},${Math.round(p.getY(i) * 9000)},${Math.round(p.getZ(i) * 9000)}`;
  // (which way is in: the same for all the triangles that meet at a point, or the plate's edge would be ragged)
  const inward = new Map<string, V3>();
  for (let i = 0; i < p.count; i++) { const k = key(i), m = inward.get(k), one = V(q.getX(i), q.getY(i), q.getZ(i)); if (m) m.add(one); else inward.set(k, one); }
  for (const m of inward.values()) m.normalize();
  const at = (i: number, t: number) => V(p.getX(i), p.getY(i), p.getZ(i)).addScaledVector(inward.get(key(i))!, -t);
  const add = (v: V3, n: V3) => { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); };
  const n = skin.index ? skin.index.count : p.count, ix = (i: number) => (skin.index ? skin.index.getX(i) : i);
  for (let i = 0; i < n; i += 3) {
    const t = [ix(i), ix(i + 1), ix(i + 2)];
    for (const k of [t[0], t[2], t[1]]) add(at(k, b), V(-q.getX(k), -q.getY(k), -q.getZ(k)));
    for (const [u, w] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const back = `${key(w)}|${key(u)}`; if (edges.has(back)) edges.set(back, null); else edges.set(`${key(u)}|${key(w)}`, [u, w]); }
  }
  for (const e of edges.values()) {
    if (!e) continue;
    const [u, w] = e, c = [at(u, a), at(u, b), at(w, a), at(w, b)], m = c[1].clone().sub(c[0]).cross(c[2].clone().sub(c[0]));
    if (m.lengthSq() < 1e-16) continue;
    m.normalize();
    for (const k of [0, 1, 2, 2, 1, 3]) add(c[k], m);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** the wall of the intake's duct drawn in where the wheel passes over it on its way into its bay */
export function dentDuct(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i), b = z > -1.3 && z < 0 ? bite(z) : 0;
    if (b < 1e-3 || x < 1.05) continue;
    const c = wingRoot.crease(z), k = Math.min(1, Math.max(0, (y - (c[1] - b - 0.14)) / 0.13)), xf = c[0] - 0.034 - 0.95 * b, x1 = Math.min(x, x + (Math.min(x, xf) - x) * k * k * (3 - 2 * k)), e = (x1 - (xf - 0.6 * b)) / (0.6 * b);
    p.setX(i, Math.sign(p.getX(i)) * x1);
    if (e > 0) p.setY(i, Math.min(y, -0.095 - 0.45 * b * Math.min(1, e)));
  }
  return g;
}

export const NOSE_DOOR: P2[] = [[-0.26, -4.505], [-0.26, -6.76], [-0.2, -6.86], [0.2, -6.86], [0.26, -6.76], [0.26, -4.505]];
export const PLATE: P2[] = [[-0.062, -4.505], [0.062, -4.505], [0.062, -3.12], [-0.062, -3.12]];

/** Doors, bays and legs, over what buildGearSet made. */
export function buildGearSu35(v: AirframeVisual, paint: THREE.Material): void {
  // (the light far-away copy leaves out everything on the gear: its belly stays whole)
  if (modelDensity() < 1) return;
  const pm = partMaterials();
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const grey = std(0x9ba3a6, 0.45, 0.15), pale = std(0xaeb5b5, 0.6, 0.06, { vertexColors: true }), red = std(0xa3231f, 0.55, 0.05), redIn = std(0xa3231f, 0.6, 0.05, { vertexColors: true });
  const bayMat = std(0xa2a8a6, 0.75, 0.05, { vertexColors: true, side: THREE.DoubleSide }), chrome = std(0xe4e7e9, 0.16, 0.95), steel = std(0x7c8182, 0.45, 0.5);
  const dark = std(0x2c2f30, 0.6, 0.3), hose = std(0x141516, 0.7, 0.1), brass = std(0x9c8250, 0.4, 0.75), brown = std(0x5d4c3b, 0.55, 0.2), yellow = std(0xb79a2c, 0.6, 0.05), mirror = std(0xf0f2f3, 0.1, 1), soot = std(0x3b3f42, 0.8, 0.05, { side: THREE.DoubleSide });
  const TAN: Tint = [0.92, 0.72, 0.42], RED: Tint = [1.0, 0.24, 0.2];
  const put = (to: THREE.Object3D, gs: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(gs.map((g) => (g.attributes.color ? g : strip(g)))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
    return o;
  };
  type Hung = Door & { face: Face; hinge: V3 };
  /** a jack from the bay (P, body frame) to Q on a door (body frame, the door shut); it follows the door (gear.ts, doorRod) */
  const link = (d: Hung, P: V3, Q: V3, r: number, m: THREE.Material = grey) => {
    const prof: P2[] = [[0, 0], [r * 0.55, 0], [r * 0.55, 0.36], [r * 1.05, 0.37], [r * 1.12, 0.4], [r, 0.41], [r, 0.93], [r * 0.6, 0.95], [r * 0.6, 1], [0, 1]];
    const o = new THREE.Mesh(strip(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 14)), m);
    o.castShadow = true;
    o.userData.rodAt = Q.clone().sub(d.hinge).toArray();
    o.userData.rodTo = P.toArray();
    d.leg.pivot.add(o);
    d.leg.hideWhenUp.push(o);
    doorRod(o, d.leg.pivot, v.gear);
  };
  const legs = v.gear.filter((g) => g.rig);

  // ---------------------------------------------------------------------------
  // the main bays: a flat well for the wheel over the intake's duct, a channel behind it for the leg
  // ---------------------------------------------------------------------------
  /** the main doors' linings by where they start, made for one side and mirrored for the other */
  const linings = new Map<number, THREE.BufferGeometry[]>();
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x, mir = (p: P2[]): P2[] => (s > 0 ? p : p.map(([x, y]): P2 => [-x, y]).reverse());
    const door = (z0: number, z1: number, hinge: V3, axis: V3, open: number): Hung => {
      const skin = mainDoor(v, paint, s, z0, z1);
      // (inside its own outline: nothing of its joints shows)
      const within = (m: V3) => m.z > z0 + 0.004 && m.z < z1 - 0.004 && Math.abs(m.x) < outer(m.z) - 0.006 && m.y > lower(m.z) + 0.004;
      const d = hang(v, skin, { hinge, axis, open }, { paint, inner: red }, within, z0 < SPLIT ? 0.0075 : undefined);
      // (its red lining would shine through the joint round the shut door)
      d.leg.hideWhenUp.push(d.leg.pivot.children[0]);
      d.leg.pivot.name = 'gear-door';
      return { ...d, hinge, face: (z, x) => ({ p: V(x, root(x, z), z).sub(hinge), n: rootIn(x, z) }) };
    };
    /** what shows inside a main door: a floor in shade, a raised frame round it and ribs across it, all following the skin (flatter over the wheel, which lies close); the red lining stays in sight round the edge */
    const lined = (d: Hung, z0: number, z1: number, ribs: number[]) => {
      const whole = d.skin.geometry.clone().translate(d.hinge.x, d.hinge.y, d.hinge.z);
      const steep = z0 > SPLIT, top = (e: number) => (z: number) => wingRoot.edge(z)[1] - e, off = (e: number) => (z: number) => outer(z) - e, x0 = (e: number) => (z: number) => wingRoot.crease(z)[0] + e;
      // a piece of it from a to b along the jet; from its lower edge in by `lo` (or, for the frame along the hinge, from 9 cm short of the outer edge) to `hi` short of the outer edge.
      // (over the leg the skin climbs steeply to its outer edge, upright at the end: there the frame stands in from it by height)
      const part = (a: number, b: number, lo: number | 'hinge', hi: number, h: number, t: number) => {
        const rail = lo === 'hinge', from = rail ? (steep ? x0(0.12) : off(0.09)) : x0(lo);
        return tint(plate(slices(whole, s, a, b, rail && steep ? top(0.09) : () => -9, from, steep ? outer : off(hi), steep ? top(hi) : undefined, true), 0.006, steep ? h : h * 0.6).translate(-d.hinge.x, -d.hinge.y, -d.hinge.z), t);
      };
      // (the other side's is its mirror image)
      const twin = linings.get(z0), own = twin ? twin.map(mirrored) : [
        part(z0 + 0.003, z1 - 0.003, 0.043, 0.043, 0.022, 0.84), part(z0, z0 + 0.05, 0.04, 0.04, 0.036, 1), part(z1 - 0.05, z1, 0.04, 0.04, 0.036, 1), part(z0 + 0.05, z1 - 0.05, 'hinge', 0.04, 0.036, 1),
        ...ribs.map((z) => part(z - 0.02, z + 0.02, 0.05, 0.09, 0.032, 1.02)),
      ];
      linings.set(z0, own);
      put(d.leg.pivot, own.map((g) => g.clone()), pale).castShadow = false;
    };

    // --- the door over the leg
    const h1 = V(X(2.028), 0.199, SPLIT), h1b = V(X(wingRoot.edge(REAR)[0]), wingRoot.edge(REAR)[1], REAR);
    h1.set(X(wingRoot.edge(SPLIT)[0]), wingRoot.edge(SPLIT)[1], SPLIT);
    const one = door(SPLIT, REAR, h1, h1b.clone().sub(h1).multiplyScalar(s), 57);
    {
      lined(one, SPLIT + 0.045, REAR - 0.045, [0.69, 1.15, 1.63, 2.03]);
      // its hinges, the jack from the bay's roof
      for (const z of [0.45, 1.0, 1.75, 2.2]) {
        const c = wingRoot.edge(z), o = V(X(c[0]), c[1], z).sub(h1), f = (x: number, up: number) => { const q = one.face(z, X(x)); return q.p.addScaledVector(q.n, up); };
        put(one.leg.pivot, [limb([f(c[0] - 0.13, 0.02), f(c[0] - 0.06, 0.035), o.clone().add(V(X(-0.026), 0.034, 0)), o.clone().add(V(X(-0.012), 0.022, 0))], [0.011, 0.015, 0.015, 0.01], 10)], grey);
      }
      const z = 0.72, x = 1.86, f = one.face(z, X(x)), Q = f.p.clone().addScaledVector(f.n, 0.06);
      put(one.leg.pivot, [...[-0.02, 0.02].map((e) => limb([f.p.clone().addScaledVector(f.n, 0.015).add(V(0, 0, e)), Q.clone().add(V(0, 0, e))], [0.03, 0.017], 10)), rod(Q.clone().add(V(0, 0, -0.032)), Q.clone().add(V(0, 0, 0.032)), 0.011, 0.011, 10)], grey);
      link(one, V(X(1.955), 0.27, 1.0), Q.add(h1), 0.024);
      // (the crooks that hold it shut)
      put(one.leg.pivot, [0.5, 1.4, 2.1].map((k) => { const g = one.face(k, X(wingRoot.crease(k)[0] + 0.03)), p = g.p.clone().addScaledVector(g.n, 0.036); return strip(roundBox(0.03, 0.04, 0.03, 0.005).translate(p.x, p.y, p.z)); }), grey, true);
    }

    // --- the door over the wheel: it opens far out under the wing, clear of the wheel's way in
    const h2 = V(X(HINGE), root(HINGE, -0.4), SPLIT), two = door(FRONT, SPLIT, h2, V(0, 0, s), 124);
    {
      lined(two, -1.2, SPLIT - 0.045, [-0.78, -0.45, -0.12]);
      const z = -1.12, x = 1.8, f = two.face(z, X(x)), Q = f.p.clone().addScaledVector(f.n, 0.07);
      put(two.leg.pivot, [...[-0.02, 0.02].map((e) => limb([f.p.clone().addScaledVector(f.n, 0.015).add(V(0, 0, e)), Q.clone().add(V(0, 0, e))], [0.03, 0.017], 10)), rod(Q.clone().add(V(0, 0, -0.032)), Q.clone().add(V(0, 0, 0.032)), 0.011, 0.011, 10)], grey);
      link(two, V(X(1.45), 0.3, -1.21), Q.add(h2), 0.022);
      for (const k of [-0.95, -0.2, 0.12]) {
        const g = (u: number, up: number) => { const q = two.face(k, X(u)); return q.p.addScaledVector(q.n, up); }, e = V(0, 0, k - SPLIT);
        put(two.leg.pivot, [limb([g(2.06, 0.012), g(2.12, 0.018), e.clone().add(V(X(-0.024), 0.02, 0)), e.clone().add(V(X(-0.008), 0.014, 0))], [0.01, 0.012, 0.011, 0.009], 10)], grey);
      }
    }

    // --- the bay
    const bay = new Bay(), T = [0, 0.03, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.97, 1];
    const roof = (x: number, z: number) => (x < 2.08 ? skinY(x, z, true) : foilAt(wing, x, depthOf(wing, x, z))[1]) - 0.016;
    const innerX = along([[FRONT, 0.86], [0.02, 0.86], [0.08, 1.33], [REAR, 1.33 + 0.217 * (REAR - 0.08)]]), floor = along([[FRONT, -0.045], [-1, -0.075], [0, -0.08], [0.3, -0.1], [REAR, -0.11]]);
    const right = (z: number): P2[] => {
      const c = wingRoot.crease(z), y = lower(z), b = bite(z), o = outer(z), x1 = b > 0.004 ? skinX(y, z) : c[0], xf = c[0] - 0.016 - 0.95 * b, fl = Math.max(floor(z), y + 0.012), xi = innerX(z), w = o - 0.012;
      return [[x1, y - 0.001], [xf, y + 0.008], [xf, fl - (y + 0.008 < fl - 0.45 * b ? 0.45 * b : 0)], [xf - 0.6 * b, fl], [xi, fl], ...T.map((t): P2 => { const x = xi + (w - xi) * t; return [x, roof(x, z) - (t === 0 || t === 1 ? 0.03 : 0)]; }), [w, root(o, z) + 0.05], [o - 0.003, root(o, z) + 0.0145], [o + 0.006, root(o, z) + 0.0012]];
    };
    const sec = (z: number) => mir(right(z)), zs = [...steps(FRONT, -1.06, 0.044), ...steps(-1, 0.02, 0.085), 0.08, 0.15, SPLIT, SPLIT + 0.0005, ...steps(0.35, REAR, 0.2)];
    // (a hair behind the split the outer wall steps in to the leg's channel)
    bay.add(trough((z) => mir(right(z).slice(3)), zs), 0.86);
    const notch = (z: number) => mir(right(z).slice(0, 4)), nz = zs.filter((z) => z < -0.06);
    bay.add(trough(notch, [nz[nz.length - 1], ...zs.filter((z) => z >= -0.06)]), 0.86);
    for (const z of [FRONT, REAR]) {
      const c = wingRoot.crease(z)[0], o = outer(z);
      bay.add(bulkhead(sec(z), mir([0.9, 0.75, 0.6, 0.45, 0.3, 0.15].map((t): P2 => { const x = c + (o - c) * t; return [x, root(x, z) + 0.0004]; })), z), z < 0 ? 0.8 : 0.72);
    }
    {
      // (the step in the outer wall between the two)
      const z = SPLIT, a = wingRoot.edge(z)[0], b = outer(z - 0.001), q = new THREE.Shape(([[a - 0.012, root(a, z) + 0.0145], [b, root(b, z) + 0.0145], [b, roof(b, z)], [a - 0.012, roof(a, z)]] as P2[]).map(([x, y]) => new THREE.Vector2(X(x), y)));
      bay.add(new THREE.ShapeGeometry(q).translate(0, 0, z), 0.8);
    }
    const box = (x: number, y: number, z: number, w: number, h: number, l: number, t: Tint | number = 1.05, r = 0.008) => bay.add(roundBox(w, h, l, Math.min(r, w * 0.3, h * 0.3, l * 0.3)).translate(X(x), y, z), t);
    const bar = (a: [number, number, number], b: [number, number, number], r: number, t: Tint | number = 1.05, seg = 12) => bay.add(rod(V(X(a[0]), a[1], a[2]), V(X(b[0]), b[1], b[2]), r, r, seg), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(X(x), y, z)), r, 6, 26), t);
    // frames across the leg's channel, uprights on the wheel well's inner wall, stringers under its roof
    for (const [z, dp, w] of [[0.32, 0.035, 0.02], [0.72, 0.025, 0.014], [1.12, 0.035, 0.02], [1.72, 0.035, 0.022], [2.05, 0.025, 0.014]]) bay.add(frame(mir(right(z).slice(4, -2)), z, dp, w), 1);
    for (let z = -1.18; z < 0; z += 0.14) { const h = roof(0.87, z) + 0.05; box(0.868, -0.05 + h / 2 - 0.02, z, 0.014, h - 0.06, 0.02, 1, 0.003); }
    for (const y of [0.12, 0.34]) box(0.867, y, -0.62, 0.012, 0.014, 1.2, 0.92, 0.003);
    for (const x of [1.0, 1.24, 1.48, 1.72, 1.96]) { const y0 = roof(x, -1.24), y1 = roof(x, -1.13); bar([x, y0 - 0.012, -1.27], [x, y1 - 0.012, -1.13], 0.007, 0.95, 8); }
    // the front wall: a tan duct across it, a bottle, valves; pipes round the well's top edge and along the channel to the leg
    pipe(0.034, TAN, [0.9, 0.08, -1.2], [1.05, 0.1, -1.215], [1.3, 0.12, -1.22], [1.52, 0.1, -1.23], [1.66, 0.16, -1.235]);
    for (const x of [1.0, 1.28, 1.55]) bar([x - 0.012, 0.11, -1.218], [x + 0.012, 0.11, -1.219], 0.04, 0.6, 16);
    bar([0.92, 0.4, -1.2], [1.2, 0.41, -1.2], 0.045, 1.05, 18);
    for (const [x, y, z, w, h, l, t] of [[1.36, 0.42, -1.22, 0.12, 0.1, 0.06, 1.05], [1.56, 0.36, -1.235, 0.08, 0.12, 0.05, 0.4], [0.905, 0.2, -0.08, 0.05, 0.12, 0.09, 1.05], [0.895, 0.34, -0.2, 0.04, 0.08, 0.1, 0.4]] as const) box(x, y, z, w, h, l, t);
    for (let k = 0; k < 3; k++) pipe(0.009, k === 1 ? 0.14 : 1, [0.89 + k * 0.008, 0.02 + k * 0.05, -1.18], [0.885, 0.0 + k * 0.05, -0.9], [0.885, 0.02 + k * 0.05, -0.5], [0.89, 0.02 + k * 0.05, -0.12], [1.02, 0.03 + k * 0.05, 0.02], [1.3, 0.02 + k * 0.05, 0.03]);
    // (behind the leg's pin: the thick air duct the photographs show, hoses to the leg)
    pipe(0.045, TAN, [1.62, 0.36, 2.3], [1.64, 0.36, 2.0], [1.66, 0.38, 1.75], [1.6, 0.4, 1.5], [1.53, 0.42, 1.2], [1.47, 0.44, 0.9], [1.4, 0.46, 0.5]);
    for (let k = 0; k < 4; k++) pipe(0.0085, k % 2 ? 1 : 0.14, [1.7 + k * 0.03, 0.0, 2.32], [1.72 + k * 0.03, 0.02 + k * 0.012, 2.1], [1.75 + k * 0.03, 0.1 + k * 0.012, 1.9], [1.78 + k * 0.025, 0.22, 1.76], [1.8 + k * 0.02, 0.28, 1.68]);
    for (let k = 0; k < 2; k++) pipe(0.0085, k ? 0.14 : 1, [2.0, 0.3 + k * 0.025, 0.3], [2.005, 0.31 + k * 0.025, 0.7], [2.02, 0.31 + k * 0.025, 1.2], [2.04, 0.3 + k * 0.025, 1.9], [2.08, 0.28 + k * 0.02, 2.3]);
    for (const [x, y, z, w, h, l, t] of [[2.0, 0.36, 1.95, 0.08, 0.09, 0.14, 1.05], [1.98, 0.4, 0.55, 0.07, 0.07, 0.16, 1.05], [1.74, 0.34, 2.24, 0.12, 0.09, 0.1, 0.4], [1.9, 0.26, 2.31, 0.1, 0.12, 0.06, 1.05]] as const) box(x, y, z, w, h, l, t);
    // what the leg's pin turns in (the slanted bearing inboard of its top, the outboard one), the retraction jack's fork
    {
      const a = V(...(MAIN.axis as unknown as [number, number, number])), P = V(...(MAIN.pin as unknown as [number, number, number])), at = (k: number) => { const q = P.clone().addScaledVector(a, k); return V(X(q.x), q.y, q.z); };
      bay.add(rod(at(-0.36), at(-0.3), 0.085, 0.085, 22), 1.08);
      bay.add(rod(at(-0.37), at(-0.36), 0.05, 0.05, 6), 0.6);
      box(1.585, -0.03, 1.33, 0.05, 0.16, 0.24, 1);
      for (const e of [-0.035, 0.035]) box(1.88 + e, 0.02, 2.24, 0.014, 0.13, 0.09, 1.05);
      box(1.88, 0.02, 2.315, 0.16, 0.15, 0.04, 1);
    }
    // (a lip over the skin's edge ahead: nothing shines through between the two)
    { const z = FRONT, c = wingRoot.crease(z)[0], o = outer(z), at = (t: number, dz: number, up: number) => { const x = c - 0.02 + (o + 0.026 - c) * t; return V(X(x), root(Math.max(c, x), z) + up, z + dz); }; bay.add(strip(sheet(steps(0, 1, 0.05).map((t): P3[] => [[-0.007, 0.003], [0.001, 0.012], [0.001, 0.03]].map(([dz, up]) => at(t, dz, up).toArray() as P3)), s > 0)), 0.5); }
    // (the mouth's edges ahead are red)
    bay.add(new THREE.ShapeGeometry(new THREE.Shape((() => { const z = FRONT + 0.004, c = wingRoot.crease(z)[0], o = outer(z), r = steps(0, 1, 0.1).map((t): P2 => { const x = c + (o - c) * t; return [x, root(x, z) + 0.0004]; }); return [...r, ...[...r].reverse().map(([x, y]): P2 => [x, y + 0.04])]; })().map(([x, y]) => new THREE.Vector2(X(x), y)))).translate(0, 0, FRONT + 0.004), RED);
    one.leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.35, 0.55), (x, z) => (Math.abs(x) > wingRoot.crease(z)[0] - 0.05 ? root(x, z) : -9)), bayMat, v.body, false));
    // the crescent's floor in the engine box's wall is dark
    one.leg.hideWhenUp.push(v.addMesh(strip(trough(notch, nz)), soot, v.body, false));
  }

  // ---------------------------------------------------------------------------
  // the nose bay
  // ---------------------------------------------------------------------------
  {
    const Za = -6.86, Zb = -4.505, h = V(0.262, belly(0.26, Za) - 0.002, Za), axis = V(0, belly(0.26, Zb) - belly(0.26, Za), Zb - Za).normalize(), ON = { belly, inward: bellyIn };
    const cutOut = opening(v, paint, NOSE_DOOR, 0.05), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, belly(x, z), z).sub(h), n: bellyIn(x, z) });
    pivot.position.copy(h);
    pivot.name = 'gear-door';
    v.body.add(pivot);
    const rows: [number, number][] = [[-6.74, -6.3], [-6.22, -5.75], [-5.67, -5.2], [-5.12, -4.62]];
    put(pivot, inside(cutOut, NOSE_DOOR, h, face, grow(NOSE_DOOR, -0.022).map(([x, z]): P2 => [z, x]), rows.map(([a, b]) => round([[a, -0.2], [a, 0.17], [b, 0.17], [b, -0.2]], 0.05)), ON), redIn).castShadow = false;
    const skin = new THREE.Mesh(cutOut.translate(-h.x, -h.y, -h.z), paint);
    skin.castShadow = skin.receiveShadow = true;
    skin.userData.skin = true;
    pivot.add(skin);
    const leg: GearLeg = { pivot, axis, retractDeg: -95, hideWhenUp: [], door: true, flush: true }, d: Hung = { leg, skin, face, hinge: h };
    v.gear.push(leg);
    const line = (z: number) => V(0.262, belly(0.26, z) - 0.002, z).sub(h);
    for (const z of [-6.08, -5.6, -5.16, -4.74]) {
      const f = (x: number, up: number) => { const q = face(z, x); return q.p.addScaledVector(q.n, up); }, o = line(z);
      put(pivot, [limb([f(0.02, 0.03), f(0.1, 0.045), f(0.19, 0.055), o.clone().add(V(-0.016, 0.05, 0)), o.clone().add(V(-0.006, 0.027, 0))], [0.012, 0.017, 0.02, 0.018, 0.013], 10), rod(o.clone().add(V(-0.006, 0.025, -0.035)), o.clone().add(V(-0.006, 0.025, 0.035)), 0.012, 0.012, 12)], red);
    }
    {
      // its jack; the latches along the free edge; the small bottle with its pipes on its inner side
      const z = -5.45, Q = V(0.11, belly(0.11, z) + 0.075, z), f = face(z, 0.11), q = Q.clone().sub(h);
      put(pivot, [...[-0.02, 0.02].map((e) => limb([f.p.clone().addScaledVector(f.n, 0.02).add(V(0, 0, e)), q.clone().add(V(0, 0, e))], [0.028, 0.016], 10)), rod(q.clone().add(V(0, 0, -0.032)), q.clone().add(V(0, 0, 0.032)), 0.011, 0.011, 10)], red);
      link(d, V(0.27, 0.13, z), Q, 0.02);
      const g = (k: number, x: number, up: number) => { const w = face(k, x); return w.p.addScaledVector(w.n, up); };
      put(pivot, [-6.4, -5.9, -5.0].map((k) => { const p = g(k, -0.215, 0.045); return strip(roundBox(0.03, 0.05, 0.05, 0.006).translate(p.x, p.y, p.z)); }), red, true);
      put(pivot, [rod(g(-5.02, 0.06, 0.058), g(-4.8, 0.06, 0.058), 0.026, 0.026, 18), rod(g(-5.035, 0.06, 0.058), g(-5.02, 0.06, 0.058), 0.012, 0.024, 18), rod(g(-4.8, 0.06, 0.058), g(-4.785, 0.06, 0.058), 0.024, 0.012, 18)], brown, true);
      put(pivot, [0, 1].map((k) => tube([g(-5.04, 0.06, 0.055), g(-5.2, 0.09 - k * 0.02, 0.045), g(-5.7, 0.1 - k * 0.02, 0.04), g(-6.2, 0.1 - k * 0.02, 0.042), g(-6.6, 0.08 - k * 0.02, 0.04)], 0.006, 6, 34)), hose, true);
    }
    const bay = new Bay(), W = 0.285, edge = along([[Za, 0.2], [-6.76, 0.26], [Zb, 0.26]]), roofY = along([[Za, 0.44], [-6.72, 0.515], [-6.35, 0.52], [-6.2, 0.66], [-5.4, 0.62], [-5.1, 0.47], [-4.9, 0.36], [Zb, 0.28]]);
    const wide = along([[Za, 0.22], [-6.74, W], [Zb, W]]), foot = (x: number, z: number): P2 => { const n = bellyIn(x, z); return [x + n.x * 0.0145, belly(x, z) + n.y * 0.0145]; };
    const sec = (z: number): P2[] => { const a = edge(z), w = wide(z), r = roofY(z), f = foot(a, z); return [[-f[0], f[1]], [-w, belly(a, z) + 0.035], [-w, r - 0.03], [-w + 0.03, r], [0, r], [w - 0.03, r], [w, r - 0.03], [w, belly(a, z) + 0.035], f]; };
    const zs = [Za, -6.8, -6.76, -6.72, -6.5, -6.35, -6.2, -6, -5.8, -5.6, -5.4, -5.25, -5.1, -4.9, -4.7, Zb];
    bay.add(trough(sec, zs), 0.85);
    const across = Array.from({ length: 19 }, (_, i) => 1 - (i + 1) / 10);
    bay.add(bulkhead(sec(Za), across.map((t): P2 => foot(edge(Za) * t, Za)), Za), 0.85);
    // the rear wall is open to the groove the drag strut lies in
    const G = 0.075, top = 0.14, gz = -3.02;
    bay.add(new THREE.ShapeGeometry((() => { const q = sec(Zb), o = new THREE.Shape([...q, ...across.filter((t) => t * 0.26 > G).map((t): P2 => foot(0.26 * t, Zb)), [G, belly(G, Zb) + 0.01] as P2, [G, top] as P2, [-G, top] as P2, [-G, belly(G, Zb) + 0.01] as P2, ...across.filter((t) => t * 0.26 < -G).map((t): P2 => foot(0.26 * t, Zb))].map(([a, b]) => new THREE.Vector2(a, b))); return o; })()).translate(0, 0, Zb), 0.8);
    const gs = (z: number): P2[] => { const y = belly(0.06, z) + 0.0145; return [[-0.06, y], [-G, y + 0.02], [-G, top], [G, top], [G, y + 0.02], [0.06, y]]; };
    bay.add(trough(gs, [Zb, ...steps(-4.4, -3.12, 0.16), -3.115]), 0.8);
    bay.add(bulkhead(gs(-3.115), [], -3.115), 0.7);
    const box = (x: number, y: number, z: number, a: number, q: number, l: number, t: Tint | number = 1.05) => bay.add(roundBox(a, q, l, Math.min(0.008, a * 0.3, q * 0.3, l * 0.3)).translate(x, y, z), t);
    const pipe = (r: number, t: Tint | number, ...p: [number, number, number][]) => bay.add(tube(p.map(([x, y, z]) => V(x, y, z)), r, 6, 30), t);
    // the walls' uprights and rails, ribs across the roof
    for (let z = -6.66; z < -4.75; z += 0.17) for (const x of [-1, 1]) { const r = roofY(z), y = belly(0.26, z) + 0.05; box(x * (W - 0.007), (r + y) / 2, z, 0.014, r - y - 0.02, 0.02, 1.02); }
    for (const x of [-1, 1]) for (const y of [0.0, 0.16]) box(x * (W - 0.006), y, -5.65, 0.012, 0.014, 2.05, 0.95);
    for (const z of [-6.1, -5.9, -5.7, -5.5, -4.72]) box(0, roofY(z) - 0.008, z, 0.54, 0.016, 0.02, 0.92);
    // pipes along both walls, a bottle, boxes, the lamps' leads
    for (const x of [-1, 1]) for (let k = 0; k < 3; k++) pipe(0.0085, k === 1 ? 0.14 : 1, [x * 0.268, 0.24 + k * 0.03, -6.7], [x * 0.264, 0.22 + k * 0.03, -6.2], [x * 0.266, 0.12 + k * 0.03, -5.7], [x * 0.264, 0.06 + k * 0.03, -5.2], [x * 0.266, 0.04 + k * 0.03, -4.55]);
    bay.add(rod(V(-0.235, -0.07, -6.0), V(-0.235, -0.07, -5.7), 0.034, 0.034, 18), 1.05);
    for (const [x, y, z, a, q, l, t] of [[0.255, 0.3, -5.95, 0.05, 0.1, 0.18, 1.05], [-0.255, 0.3, -5.8, 0.05, 0.1, 0.14, 0.4], [-0.258, -0.05, -5.05, 0.045, 0.09, 0.14, 1.05], [0.26, 0.05, -6.55, 0.04, 0.09, 0.12, 1.05], [0.262, -0.06, -4.78, 0.04, 0.08, 0.1, 0.4]] as const) box(x, y, z, a, q, l, t);
    pipe(0.007, 0.14, [0.1, 0.23, -4.52], [0.12, 0.24, -4.8], [0.16, 0.27, -5.1], [0.2, 0.3, -5.4], [0.25, 0.3, -5.85]);
    // the leg's trunnion blocks, the drag strut's fork
    for (const s of [-1, 1]) box(s * 0.268, 0.0, -4.6, 0.034, 0.14, 0.15);
    for (const e of [-0.05, 0.05]) box(e, 0.05, -3.16, 0.012, 0.13, 0.07);
    leg.hideWhenUp.push(v.addMesh(sealed(bay.build(-0.2, 0.48), belly), bayMat, v.body, false));
    void gz;
  }

  // ---------------------------------------------------------------------------
  // the legs
  // ---------------------------------------------------------------------------
  for (const leg of legs) {
    const r = leg.rig!, H = r.hinge.clone(), s = Math.sign(H.x);
    for (const w of r.wheels) w.clear();
    const { low } = bare(v, leg);
    low.clear();
    leg.twist = leg.inboard = 0;
    leg.lead = true;
    r.stow = s ? 0.02 : 0.03; // (its tyre clear of the door that shuts under it)
    const brace = (kind: 'fold' | 'jack', m1: THREE.Object3D, m2: THREE.Object3D, p: V3, q: V3, l1: number, l2: number, pole = V(0, 1, 0)) => {
      r.braces.push({ kind, m1, m2, p, q, l1, l2, pole });
      leg.hideWhenUp.push(m1, m2);
    };
    /** something drawn `l` long up y, for a part that is stretched to its length */
    const unit = (g: THREE.BufferGeometry, l: number) => strip(g.scale(1, 1 / l, 1)), lz = (p: P2[], l: number) => unit(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), 20), l);
    const box = (p: V3, w: number, h: number, l: number, e = 0.01) => strip(roundBox(w, h, l, Math.min(e, w * 0.3, h * 0.3, l * 0.3)).translate(p.x, p.y, p.z));
    /** a torque link, `l` long up y: two arms that meet at its joint, a web between them */
    const fork = (l: number, w0: number, w1: number, t = 0.02) => {
      const c = new THREE.Shape([[-w0, 0], [w0, 0], [w0 * 0.92, l * 0.3], [w1, l * 0.86], [w1, l], [-w1, l], [-w1, l * 0.86], [-w0 * 0.92, l * 0.3]].map(([x, y]) => new THREE.Vector2(x, y))), q = w0 * 0.5;
      c.holes.push(new THREE.Path([[-q, l * 0.16], [-q * 0.9, l * 0.4], [0, l * 0.62], [q * 0.9, l * 0.4], [q, l * 0.16]].map(([x, y]) => new THREE.Vector2(x, y))));
      return [unit(new THREE.ExtrudeGeometry(c, { depth: t, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 }).translate(0, 0, -t / 2), l), unit(new THREE.CylinderGeometry(t, t, w0 * 2 + 0.024, 16).rotateZ(Math.PI / 2), l), unit(new THREE.CylinderGeometry(t * 0.95, t * 0.95, w1 * 2 + 0.014, 16).rotateZ(Math.PI / 2).translate(0, l, 0), l)];
    };
    if (s) {
      const ay = -2.3 + WHEELS.main.r, [px, , pz] = MAIN.pin, a = V(...(MAIN.axis as unknown as [number, number, number]));
      /** a point of the jet's right side, in the leg's frame */
      const L = (x: number, y: number, z: number) => V(s * x, y, z).sub(H);
      /** beside the leg's line, `h` above the axle, `x` outboard and `z` behind */
      const on = (h: number, x = 0, z = 0) => L(px + x, ay + h, pz + z), ring = (h0: number, h1: number, q: number, seg = 30) => rod(on(h0), on(h1), q, q, seg);
      leg.axis.set(a.x, s * a.y, s * a.z).normalize();
      leg.retractDeg = MAIN.swing;
      r.dir.set(0, -1, 0);
      r.extend = MAIN.stroke;
      const pin = (k: number) => V(s * a.x * k, a.y * k, a.z * k);
      const R = 0.088;
      // --- the cylinder with its domed top, its bands; the slanted pin beside its head with the three ribs that hold it
      put(leg.pivot, [
        strip(new THREE.LatheGeometry([[0.001, 0.0], [0.03, -0.004], [0.06, -0.018], [0.08, -0.045], [R, -0.09]].reverse().map(([x, y]) => new THREE.Vector2(x, y)), 30).translate(on(2.08).x, on(2.08).y, on(2.08).z)),
        ring(2.0, 0.456, R), ring(0.5, 0.43, R + 0.012), ring(0.43, 0.415, R + 0.004),
        rod(pin(-0.3), pin(-0.04), 0.052, 0.056, 24), rod(pin(-0.27), pin(-0.23), 0.078, 0.078, 24), rod(pin(0.02), pin(0.14), 0.045, 0.045, 20),
        limb([on(1.99, -0.03, -0.03), pin(-0.2).add(V(0, 0.05, 0)), pin(-0.25)], [0.05, 0.036, 0.034], 12), limb([on(1.5, -0.03, -0.02), on(1.68, -0.12, -0.07), pin(-0.25)], [0.05, 0.036, 0.034], 12), limb([on(1.72, 0, -0.05), pin(-0.2).add(V(0, -0.02, -0.05)), pin(-0.25)], [0.045, 0.03, 0.03], 12),
        // the retraction jack's lug behind, the links' ears, the downlock's lug and bracket inboard, the small lozenge on the front
        ...[-0.03, 0.03].map((e) => limb([on(1.62, e, 0.05), on(1.62, e, 0.13)], [0.045, 0.026], 12)), rod(on(1.62, -0.05, 0.13), on(1.62, 0.05, 0.13), 0.015, 0.015, 12),
        ...[-0.05, 0.05].map((e) => limb([on(0.5, e, 0.06), on(0.5, e, 0.135)], [0.036, 0.022], 12)), rod(on(0.5, -0.075, 0.135), on(0.5, 0.075, 0.135), 0.014, 0.014, 12),
        limb([on(0.97, -0.06), on(0.93, -0.14), on(0.9, -0.17)], [0.045, 0.03, 0.022], 12), limb([on(0.82, -0.06), on(0.86, -0.13), on(0.9, -0.17)], [0.04, 0.028, 0.022], 12), rod(on(0.9, -0.17, -0.04), on(0.9, -0.17, 0.04), 0.02, 0.02, 14),
        strip(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 4).rotateX(Math.PI / 2).scale(0.7, 1, 1).translate(on(0.65, 0, -0.09).x, on(0.65).y, on(0.65, 0, -0.09).z)), rod(on(0.65, 0, -0.09), on(0.65, 0, -0.108), 0.013, 0.013, 10),
      ], grey);
      const front = V(0, 0, -1), back = V(-s * 0.5, 0, 1);
      put(leg.pivot, [1.88, 1.74, 1.71, 1.56, 1.39, 1.225, 1.065, 0.985, 0.88, 0.76, 0.71, 0.595].map((h, i) => band(on(h + 0.01), on(h - 0.01), 0.5, R, i === 5 || i === 9 ? 0.02 : 0.012, i % 2 ? back : front)), steel, true);
      // --- the slim actuator down its back; hoses down its inner side to the brake, tagged
      put(leg.pivot, [rod(on(1.5, 0.045, 0.11), on(1.12, 0.045, 0.11), 0.021, 0.021, 14), rod(on(1.53, 0.045, 0.11), on(1.5, 0.045, 0.11), 0.026, 0.026, 14), rod(on(1.12, 0.045, 0.11), on(1.09, 0.045, 0.11), 0.026, 0.026, 14), ...[1.52, 0.8].map((h) => box(on(h, 0.045, 0.095), 0.03, 0.03, 0.05, 0.004))], grey);
      put(leg.pivot, [rod(on(1.09, 0.045, 0.11), on(0.8, 0.045, 0.11), 0.011, 0.011, 12)], chrome, true);
      const runs = [0, 1, 2].map((k) => hosed([on(1.86, -0.04 - k * 0.02, 0.1), on(1.6, -0.06 - k * 0.018, 0.085), on(1.35, -0.045 - k * 0.022, 0.1 + (k % 2) * 0.02), on(1.05, -0.06 - k * 0.018, 0.085), on(0.78, -0.05 - k * 0.02, 0.1), on(0.6, -0.055 - k * 0.02, 0.095)], 0.0095, 40));
      put(leg.pivot, runs.map((h) => h.hose), hose, true);
      put(leg.pivot, runs.map((h) => h.ends), brass, true);
      put(leg.pivot, [[1.2, 0], [0.72, 1]].map(([h, k]) => rod(on(h, -0.055 - k * 0.018, 0.09), on(h - 0.035, -0.055 - k * 0.018, 0.09), 0.0125, 0.0125, 10)), yellow, true);
      put(leg.pivot, [box(on(1.3, 0.0, -0.0895), 0.05, 0.07, 0.003, 0.001)], dark, true);
      // --- the sliding shock, its foot with the axle, the towing eye under it
      const off = 0.32, hw = WHEELS.main.w / 2;
      put(low, [rod(on(0.95), on(0.1), 0.069, 0.069, 30)], chrome);
      put(low, [
        limb([on(0.16), on(0.1), on(0, 0.0), on(-0.09)], [0.074, 0.086, 0.09, 0.07], 28), rod(on(-0.08), on(-0.126), 0.045, 0.04, 20), strip(new THREE.TorusGeometry(0.026, 0.009, 8, 20).rotateY(Math.PI / 2).translate(on(-0.15).x, on(-0.15).y, on(-0.15).z)),
         rod(on(0, 0.05), on(0, off - hw + 0.02), 0.075, 0.062, 26), rod(on(0, off - hw), on(0, off + 0.06), 0.045, 0.04, 20),
        ...[-0.05, 0.05].map((e) => limb([on(0.07, e, 0.05), on(0.07, e, 0.135)], [0.036, 0.022], 12)), rod(on(0.07, -0.075, 0.135), on(0.07, 0.075, 0.135), 0.014, 0.014, 12), box(on(0.02, -0.075, -0.03), 0.026, 0.07, 0.06),
      ], grey);
      {
        // the brake inside the wheel's inner side: a cast ring with its pistons, two pipes to it
        const A = (x: number, q = 0, t = 0) => on(Math.sin(t) * q, x, Math.cos(t) * q), x0 = off - hw + 0.012, olive = std(0x565a3f, 0.6, 0.25);
        put(low, [rod(A(x0), A(x0 + 0.1), 0.2, 0.2, 40), rod(A(x0 - 0.02), A(x0 + 0.01), 0.115, 0.14, 32)], olive);
        put(low, Array.from({ length: 10 }, (_, i) => { const t = (i / 10) * Math.PI * 2 + 0.15; return [rod(A(x0 - 0.024, 0.158, t), A(x0 + 0.004, 0.158, t), 0.026, 0.03, 18), rod(A(x0 - 0.032, 0.158, t), A(x0 - 0.024, 0.158, t), 0.012, 0.012, 6)]; }).flat(), steel);
        put(low, [0, 1].map((k) => tube([on(0.4, -0.06 - k * 0.02, 0.095), on(0.26, -0.085 - k * 0.02, 0.16), on(0.12, -0.05, 0.19 + k * 0.02), A(0.06, 0.17, 0.35 + k * 0.4), A(x0 - 0.02, 0.158, 0.3 + k * 0.63)], 0.0085, 8, 30)), hose, true);
      }
      const w = r.wheels[0];
      w.position.copy(on(0, off));
      low.add(w);
      wheel(w, WHEELS.main.r, WHEELS.main.w, s, true);
      // --- the torque links behind it, brown; the jack that pulls the leg up
      {
        const p = on(0.5, 0, 0.135), q = on(0.07, 0, 0.135), l = 0.3, one = () => put(leg.pivot, fork(l, 0.062, 0.026, 0.02), brown);
        r.links = { upper: one(), lower: one(), a: p, b: q, l1: l, l2: l, pole: V(0, 0, 1), across: V(1, 0, 0) };
        put(r.links.upper, [unit(new THREE.CylinderGeometry(0.03, 0.03, 0.085, 18).rotateZ(Math.PI / 2).translate(0, l, 0), l)], grey);
      }
      const jl = 0.6, jr = 0.72, q = 0.036;
      brace('jack', put(v.body, [lz([[0.001, -q], [q * 0.8, -q], [q * 0.8, 0.03], [q * 1.2, 0.045], [q * 1.2, 0.1], [q, 0.105], [q, jl - 0.06], [q * 1.2, jl - 0.055], [q * 1.2, jl], [0.001, jl]], jl)], grey), put(v.body, [lz([[0.001, -0.024], [0.026, -0.024], [0.026, 0.02], [0.019, 0.03], [0.019, jr], [0.001, jr]], jr)], chrome), V(s * 1.88, 0.02, 2.24), on(1.62, 0, 0.13), jl, jr);
    } else {
      const L = (x: number, y: number, z: number) => V(x, y, z).sub(H), wy = -2.3 + WHEELS.nose.r, wz = NOSE.pin[2] + 0.365;
      leg.axis.set(1, 0, 0);
      leg.retractDeg = NOSE.swing;
      r.dir.set(0, -1, 0);
      r.extend = NOSE.stroke;
      r.draw = NOSE.home;
      /** beside the leg's line at height y, `x` to the right and `z` behind */
      const on = (y: number, x = 0, z = 0) => L(x, y, H.z + z), ring = (y0: number, y1: number, q: number, seg = 28) => rod(on(y0), on(y1), q, q, seg);
      put(leg.pivot, [
        // the head: two arms out to the trunnion's stubs, open between them for the drag strut
        ...[-1, 1].flatMap((e) => [rod(on(0, e * 0.19), on(0, e * 0.255), 0.036, 0.036, 22), rod(on(0, e * 0.165), on(0, e * 0.2), 0.05, 0.05, 22), limb([on(0.0, e * 0.18), on(-0.2, e * 0.145), on(-0.42, e * 0.085), on(-0.6, e * 0.035), on(-0.72, 0)], [0.044, 0.042, 0.045, 0.052, 0.055], 16)]),
        strip(roundBox(0.17, 0.06, 0.05, 0.015).translate(0, on(-0.4).y, 0)),
        ring(-0.55, -1.2, 0.067), ring(-0.6, -0.63, 0.075), ring(-0.76, -0.78, 0.072), ring(-1.02, -1.05, 0.074),
        // the drag strut's lug behind
        ...[-0.034, 0.034].map((e) => limb([on(-0.84, e, 0.04), on(-0.86, e, 0.17)], [0.052, 0.03], 12)), rod(on(-0.86, -0.055, 0.17), on(-0.86, 0.055, 0.17), 0.018, 0.018, 14),
        // the steering gear: the box in front, the collar with a cylinder either side, its motor behind
        box(on(-0.965, 0, -0.095), 0.17, 0.15, 0.09, 0.015), box(on(-0.905, 0, -0.1), 0.2, 0.02, 0.1, 0.005), limb([on(-1.05), on(-1.1), on(-1.17), on(-1.22)], [0.07, 0.092, 0.094, 0.078], 26),
        ...[-1, 1].flatMap((e) => [rod(on(-1.0, e * 0.112), on(-1.2, e * 0.112), 0.028, 0.028, 18), rod(on(-0.985, e * 0.112), on(-1.0, e * 0.112), 0.02, 0.02, 14), rod(on(-1.2, e * 0.112), on(-1.215, e * 0.112), 0.02, 0.02, 14), box(on(-1.1, e * 0.085, 0), 0.05, 0.05, 0.05)]),
        rod(on(-1.1, 0, 0.07), on(-1.1, 0, 0.21), 0.04, 0.04, 22), rod(on(-1.1, 0, 0.21), on(-1.1, 0, 0.225), 0.03, 0.03, 18),
        ...[-0.036, 0.036].map((e) => limb([on(-1.2, e, -0.05), on(-1.2, e, -0.115)], [0.03, 0.02], 10)), rod(on(-1.2, -0.055, -0.115), on(-1.2, 0.055, -0.115), 0.013, 0.013, 12),
        // the lamps' brackets
        ...[-1, 1].map((e) => limb([on(-0.34, e * 0.1, -0.02), on(-0.34, e * 0.131, -0.05)], [0.026, 0.022], 10)), limb([on(-0.8, 0, -0.05), on(-0.8, 0, -0.09)], [0.03, 0.026], 10),
      ], grey);
      // --- three lamps, two up at the arms and one on the cylinder: a dark can, a bright reflector, the bulb's glass
      for (const [x, y, z, q] of [[-0.131, -0.34, -0.09, 0.09], [0.131, -0.34, -0.09, 0.09], [0, -0.8, -0.125, 0.09]] as const) {
        const p = on(y, x, z), turned = (g: THREE.BufferGeometry) => strip(g.rotateX(-Math.PI / 2).translate(p.x, p.y, p.z));
        put(leg.pivot, [turned(new THREE.LatheGeometry([[0.001, -0.058], [q * 0.4, -0.055], [q * 0.8, -0.03], [q, -0.004], [q, 0.012], [q * 0.94, 0.014], [q * 0.93, 0.002]].map(([a, b]) => new THREE.Vector2(a, b)), 32))], grey);
        put(leg.pivot, [turned(new THREE.LatheGeometry([[0.001, -0.03], [q * 0.4, -0.025], [q * 0.75, -0.01], [q * 0.94, 0.006]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 32)), ...[0, 1, 2, 3, 4, 5].map((k) => { const t = (k / 6) * Math.PI * 2; return rod(p.clone().add(V(Math.cos(t) * q, Math.sin(t) * q, -0.014)), p.clone().add(V(Math.cos(t) * q, Math.sin(t) * q, -0.004)), 0.006, 0.006, 8); })], mirror);
        put(leg.pivot, [rod(p.clone().add(V(0, 0, 0.012)), p.clone().add(V(0, 0, -0.008)), 0.02, 0.014, 16)], pm.lens).receiveShadow = false;
      }
      // --- braces from the arms' ends, the hoses' bundle down the right side, tags
      put(leg.pivot, [-1, 1].map((e) => tube([on(-0.03, e * 0.2, 0.03), on(-0.45, e * 0.13, 0.06), on(-0.88, e * 0.072, 0.03)], 0.013, 10, 20)), brown);
      const runs = [0, 1, 2, 3].map((k) => hosed([on(-0.03, 0.11 + k * 0.014, 0.05), on(-0.35, 0.115 + k * 0.012, 0.035), on(-0.6, 0.075 + k * 0.012, -0.02 + k * 0.01), on(-0.85, 0.085 + k * 0.012, 0.02 * (k % 2)), on(-1.08, 0.13 + k * 0.01, 0.045), on(-1.24, 0.1 + k * 0.01, 0.04)], 0.0085, 44));
      put(leg.pivot, runs.map((h) => h.hose), hose, true);
      put(leg.pivot, runs.map((h) => h.ends), brass, true);
      put(leg.pivot, [tube([on(-0.36, -0.11, -0.03), on(-0.5, -0.1, -0.08), on(-0.62, 0.02, -0.09), on(-0.74, 0.03, -0.085)], 0.0075, 6, 24), tube([on(-0.36, 0.11, -0.03), on(-0.46, 0.06, -0.075), on(-0.56, -0.03, -0.085), on(-0.74, -0.03, -0.085)], 0.0075, 6, 24)], hose, true);
      put(leg.pivot, [on(-0.47, 0.02, -0.078), on(-0.5, -0.09, -0.078), on(-0.95, 0.11, 0.02)].map((p) => rod(p.clone().add(V(-0.014, 0.004, 0)), p.clone().add(V(0.014, -0.004, 0)), 0.0125, 0.0125, 10)), yellow, true);
      // --- below the collar: the short bright shock, the casting that bends forward and then back to the axle
      const W = L(0, wy, wz);
      put(low, [ring(-1.05, -1.32, 0.05, 24)], chrome);
      put(low, [
        limb([on(-1.29), on(-1.4, 0, -0.02), on(-1.55, 0, -0.045), on(-1.7, 0, 0.0), on(-1.84, 0, 0.14), W.clone().add(V(0, 0.045, -0.08)), W], [0.062, 0.066, 0.072, 0.07, 0.062, 0.055, 0.05], 22), ring(-1.27, -1.31, 0.074),
        rod(on(-1.55, -0.085, -0.05), on(-1.55, 0.085, -0.05), 0.03, 0.03, 18), ...[-0.036, 0.036].map((e) => limb([on(-1.42, e, -0.06), on(-1.42, e, -0.115)], [0.028, 0.02], 10)), rod(on(-1.42, -0.055, -0.115), on(-1.42, 0.055, -0.115), 0.013, 0.013, 12),
        rod(W.clone().add(V(-0.223, 0, 0)), W.clone().add(V(0.223, 0, 0)), 0.026, 0.026, 18), rod(W.clone().add(V(-0.045, 0, 0)), W.clone().add(V(0.045, 0, 0)), 0.052, 0.052, 22),
        // the small strut back to the mudguard
        rod(on(-1.62, 0, 0.05), W.clone().add(V(0, 0.09, 0.33)), 0.013, 0.013, 12),
      ], grey);
      put(low, [rod(on(-1.55, -0.09, -0.05), on(-1.55, -0.085, -0.05), 0.018, 0.018, 14), rod(on(-1.55, 0.085, -0.05), on(-1.55, 0.09, -0.05), 0.018, 0.018, 14)], dark);
      {
        // the mudguard: two side plates with four slats across behind the wheels, on arms from the axle's ends
        const at = (q: number, deg: number, x: number) => W.clone().add(V(x, Math.sin((deg * Math.PI) / 180) * q, Math.cos((deg * Math.PI) / 180) * q)), X = 0.2145;
        const rim: P2[] = [[0.335, 16], [0.337, 0], [0.352, -14], [0.375, -26], [0.4, -36]], side: P2[] = [...rim, [0.3, -42], [0.19, -30], [0.17, 0], [0.25, 22]];
        const c = new THREE.Shape(side.map(([q, d]) => new THREE.Vector2(Math.cos((d * Math.PI) / 180) * q, Math.sin((d * Math.PI) / 180) * q)));
        put(low, [
          ...[-1, 1].map((e) => strip(new THREE.ExtrudeGeometry(c, { depth: 0.005, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(W.x + e * X + 0.0025, W.y, W.z))),
          ...rim.slice(0, 4).map(([q, d]) => strip(new THREE.BoxGeometry(X * 2, 0.034, 0.005).rotateX(((d + 24) * Math.PI) / 180).translate(at(q - 0.002, d, 0).x, at(q - 0.002, d, 0).y, at(q - 0.002, d, 0).z))),
          ...[-1, 1].map((e) => limb([at(0.02, 0, e * 0.217), at(0.12, -4, e * 0.219), at(0.22, -6, e * 0.218)], [0.016, 0.007, 0.006], 10)),
        ], grey);
      }
      r.wheels.forEach((w, i) => { const e = i ? 1 : -1; w.position.copy(W).setX(e * WHEELS.nose.x); low.add(w); wheel(w, WHEELS.nose.r, WHEELS.nose.w, e, false); });
      {
        const p = on(-1.2, 0, -0.115), q = on(-1.42, 0, -0.115), l = 0.17;
        r.links = { upper: put(leg.pivot, fork(l, 0.042, 0.02, 0.016), grey), lower: put(leg.pivot, fork(l, 0.042, 0.02, 0.016), grey), a: p, b: q, l1: l, l2: l, pole: V(0, 0, -1), across: V(1, 0, 0) };
      }
      // --- the drag strut, a long jack from the end of its groove; the plate under it closes the groove
      const p = V(0, 0.035, -3.16), lug = on(-0.86, 0, 0.17), l1 = 1.42, l2 = 1.2, q = 0.038;
      brace('jack', put(v.body, [lz([[0.001, -q], [q * 0.8, -q], [q * 0.8, 0.03], [q * 1.15, 0.045], [q * 1.15, 0.1], [q, 0.105], [q, l1 * 0.5], [q * 1.12, l1 * 0.505], [q * 1.12, l1 * 0.525], [q, l1 * 0.53], [q, l1 - 0.07], [q * 1.2, l1 - 0.065], [q * 1.2, l1], [0.001, l1]], l1)], grey), put(v.body, [lz([[0.001, -0.032], [0.033, -0.032], [0.033, 0.035], [0.026, 0.05], [0.026, l2], [0.001, l2]], l2)], chrome), p, lug, l1, l2);
      const h = V(0, belly(0, -3.12), -3.12), cutOut = opening(v, paint, PLATE, 0.05), pivot = new THREE.Group(), face: Face = (z, x) => ({ p: V(x, belly(x, z), z).sub(h), n: bellyIn(x, z) });
      pivot.position.copy(h);
      pivot.name = 'gear-door';
      v.body.add(pivot);
      put(pivot, inside(cutOut, PLATE, h, face, slabZ(-4.48, -3.15, -0.05, 0.05), [], { belly, inward: bellyIn }).concat([-4.35, -3.95, -3.5].flatMap((z) => [-0.03, 0.03].map((x) => tint(press(face, slab(z - 0.03, z + 0.03, x - 0.004, x + 0.004, 0.002, 1), [], 0.05), 1)))), pale).castShadow = false;
      const skin = new THREE.Mesh(cutOut.translate(-h.x, -h.y, -h.z), paint);
      skin.castShadow = skin.receiveShadow = true;
      skin.userData.skin = true;
      pivot.add(skin);
      v.gear.push({ pivot, axis: V(1, 0, 0), retractDeg: -30, hideWhenUp: [], door: true, flush: true, along: { leg, at: lug.clone().add(V(0, -0.07, 0.046)) } });
    }
  }
}

/** a bay with a dark seal at its mouth: seen through the joints round the shut doors, its pale edge would shine */
function sealed(g: THREE.BufferGeometry, under: (x: number, z: number) => number): THREE.BufferGeometry {
  const p = g.getAttribute('position'), c = g.getAttribute('color');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < under(p.getX(i), p.getZ(i)) + 0.0135) c.setXYZ(i, c.getX(i) * 0.3, c.getY(i) * 0.3, c.getZ(i) * 0.3);
  return g;
}

/** A wheel (its axle along x, its face to the side `s`): green hubs; the main one a pressed plate with four spring clips and a round lid with 37 holes in its middle. */
function wheel(to: THREE.Object3D, r: number, w: number, s: number, main: boolean): void {
  const pm = partMaterials(), hw = w / 2, rim = r * (main ? 0.56 : 0.52), hub = new THREE.MeshStandardMaterial({ color: 0x3f5734, roughness: 0.5, metalness: 0.12 }), pit = new THREE.MeshStandardMaterial({ color: 0x0a0c0a, roughness: 0.9, metalness: 0 }), cap = new THREE.MeshStandardMaterial({ color: 0x7d8486, roughness: 0.45, metalness: 0.5 });
  const prof: P2[] = [[rim, -hw * 0.8], [rim + (r - rim) * 0.3, -hw * 0.98], [r - hw * 0.5, -hw], [r - hw * 0.18, -hw * 0.88]];
  for (let k = 0; k <= 32; k++) {
    const x = -hw * 0.78 + (k / 32) * hw * 1.56;
    prof.push([r - ((main ? [-0.6, -0.3, 0, 0.3, 0.6] : [-0.42, 0, 0.42]).some((g) => Math.abs(x / hw - g) < 0.03) ? 0.007 : 0) - 0.016 * Math.abs(x / hw) ** 3, x]);
  }
  prof.push([r - hw * 0.18, hw * 0.88], [r - hw * 0.5, hw], [rim + (r - rim) * 0.3, hw * 0.98], [rim, hw * 0.8]);
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, detail = false) => {
    const o = new THREE.Mesh(join(g.map((k) => strip(k))), m);
    o.castShadow = o.receiveShadow = true;
    if (detail) o.userData.detail = true;
    to.add(o);
  };
  // (drawn facing +z, then turned to the side the wheel shows)
  const out = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2)), at = (q: number, t: number, z: number) => V(Math.cos(t) * q, Math.sin(t) * q, z), R = rim;
  add([lathe(prof, 64).rotateY(Math.PI / 2)], pm.tire);
  const back = out(lathe([[R * 1.04, -hw * 0.76], [R * 1.03, -hw * 0.9], [R * 0.93, -hw * 0.88], [R * 0.88, -hw * 0.4]].reverse() as P2[], 48));
  if (main) {
    // (counted and measured on a photograph of the wheel from the side; `u` = the lip's radius, the depths are a GUESS)
    const u = R * 1.05, lip = hw * 0.97, step = lip - 0.016, flat = step - 0.014, low = flat - 0.02, lid = flat - 0.003;
    // the pressed plate: flat, its shoulder drawn in at four places for the spring clips; then a groove, two sloping rings with a step between them, the lip
    const clips = range(4, (k) => ((16 + 90 * k) * Math.PI) / 180), N = 120;
    const press = (q: number) => { let e = 0.612; for (const c of clips) { const d = Math.abs(Math.atan2(Math.sin(q - c), Math.cos(q - c))) / 0.3; if (d < 1) e -= 0.062 * (1 - d ** 4) ** 2; } return e; };
    const line = (e: number): P2[] => [[0.345, flat - 0.004], [0.35, flat], [e - 0.03, flat], [e - 0.012, flat - 0.0025], [e + 0.004, flat - 0.0125], [e + 0.018, low + 0.002], [Math.max(e + 0.035, 0.63), low], [0.695, low], [0.709, low + 0.004], [0.724, flat - 0.003], [0.738, flat + 0.002], [0.838, step], [0.846, step - 0.0015], [0.853, step + 0.0015], [0.86, step + 0.0045], [0.95, step + 0.01], [0.962, step + 0.0125], [0.978, lip], [0.992, lip - 0.001], [1, lip - 0.005], [1, hw * 0.74]];
    const rows = range(N, (j) => line(press((j / N) * Math.PI * 2))), n = rows[0].length, pos: number[] = [], ix: number[] = [];
    rows.forEach((r, j) => r.forEach(([q, z]) => pos.push(Math.cos((j / N) * Math.PI * 2) * q * u, Math.sin((j / N) * Math.PI * 2) * q * u, z)));
    for (let j = 0; j < N; j++) for (let k = 0; k + 1 < n; k++) { const p = j * n + k, o = ((j + 1) % N) * n + k; ix.push(p, p + 1, o + 1, p, o + 1, o); }
    const dish = new THREE.BufferGeometry();
    dish.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    dish.setIndex(ix);
    dish.computeVertexNormals();
    // the round lid in its middle: one hole, then six, twelve and eighteen round it
    const hole = u * 0.033, spots: THREE.Vector2[] = [new THREE.Vector2(0, 0)];
    for (const [m, q, t0] of [[6, 0.09, 0], [12, 0.178, 0], [18, 0.263, 0]] as const) for (let k = 0; k < m; k++) spots.push(new THREE.Vector2(Math.cos((k / m) * Math.PI * 2 + t0) * q * u, Math.sin((k / m) * Math.PI * 2 + t0) * q * u));
    const disc = new THREE.Shape(range(48, (k) => new THREE.Vector2(Math.cos((k / 24) * Math.PI) * u * 0.308, Math.sin((k / 24) * Math.PI) * u * 0.308)));
    disc.holes.push(...spots.map((c) => new THREE.Path(range(14, (k) => new THREE.Vector2(c.x + Math.cos((-k / 7) * Math.PI) * hole, c.y + Math.sin((-k / 7) * Math.PI) * hole)))));
    const dull = new THREE.MeshStandardMaterial({ color: 0x3f4a3f, roughness: 0.55, metalness: 0.15 });
    add([back, out(dish), out(lathe([[u * 0.345, low], [u * 0.345, flat - 0.004]].reverse() as P2[], 48))], hub);
    add([out(new THREE.ShapeGeometry(disc).translate(0, 0, lid)), out(lathe([[u * 0.318, low], [u * 0.316, lid - 0.002], [u * 0.308, lid]], 48)), ...spots.map((c) => out(lathe([[hole * 1.02, lid], [hole * 0.97, lid - 0.013]], 14).translate(c.x, c.y, 0)))], dull);
    // (dark: behind the lid, the gap round it, the two data plates)
    const tag = (q: number, w1: number, h1: number, up: number) => out(roundBox(h1, w1, 0.002, 0.0006).rotateY(-0.38).translate(u * 0.792, 0, (flat + step) / 2 + 0.002 + up).rotateZ(q));
    add([out(new THREE.CircleGeometry(u * 0.35, 40).translate(0, 0, lid - 0.0128)), out(new THREE.CircleGeometry(R * 0.95, 36).rotateY(Math.PI).translate(0, 0, -hw * 0.45)), tag(-0.14, u * 0.165, u * 0.05, 0), tag(2.83, u * 0.2, u * 0.05, 0)], pit, true);
    add([...clips.flatMap((c) => { const q = u * 0.642, z = low + 0.006, ends = [-0.15, 0.15].map((d) => at(q, c + d, z)); return [out(rod(ends[0], ends[1], 0.0016, 0.0016, 6)), ...ends.map((p) => out(new THREE.TorusGeometry(0.0055, 0.0015, 6, 14).translate(p.x, p.y, p.z)))]; }),
      tag(-0.14, u * 0.145, u * 0.016, 0.0012), tag(2.83, u * 0.18, u * 0.03, 0.0012), out(rod(at(u * 0.67, 2.58, low), at(u * 0.67, 2.58, low + 0.02), 0.0055, 0.0045, 10))], cap, true);
  } else {
    const face = (m: number) => out(lathe(([[R * 1.05, hw * 0.78], [R * 1.04, hw * 0.95], [R * 0.97, hw * 0.98], [R * 0.93, hw * 0.88], [R * 0.9, hw * 0.55], [R * 0.72, hw * 0.45], [R * 0.68, hw * 0.55], [R * 0.4, hw * 0.6], [R * 0.36, hw * 0.75], [0.001, hw * 0.76]] as P2[]).map(([a, z]): P2 => [a, z * m]).sort((a, b) => (m < 0 ? a[0] - b[0] : 0)), 48));
    add([face(1), face(-1), ...Array.from({ length: 8 }, (_, k) => { const t = (k / 8) * Math.PI * 2; return out(rod(at(R * 0.54, t, hw * 0.55), at(R * 0.54, t, hw * 0.66), 0.006, 0.006, 6)); })], hub);
    add([out(rod(at(0, 0, hw * 0.75), at(0, 0, hw * 0.95), R * 0.24, R * 0.22, 24))], cap, true);
  }
}
