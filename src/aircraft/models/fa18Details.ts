// The Super Hornet's small parts and its paint's details: the speedbrakes in the leading-edge extensions with the bays under them,
// the gun's port, the louvres between the fins, the pods on the fins' trailing edges, the flaps' hinge fairings, the wingtips'
// end plates and launch rails, the hook, probes, blades and lights; and the lines, doors, vents and words painted on the skin.
//
// Placed and sized on War Thunder's F/A-18E Block 2 (its viewer on Sketchfab: measured there, none of its mesh, textures or artwork is
// used, and its squadron's badges are left out) and checked on photographs of real jets (US Navy, Wikimedia Commons).

import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { modelDensity, P2, P3, join, strip, flip, roundBox, lathe, rod, skinRings, mirror, colorize, curve } from './kit';
import { sheet } from './f16Details';
import { type Plane, below, cut } from './f16Gear';
import { bodyRing, nacelleSection } from './fa18Shape';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------------------
// where the skin is
// ---------------------------------------------------------------------------

/** the outlines at z (the body's, and beside the intakes the nacelle's), the last few hundred kept: a part asks for many points at one z */
const outlines = new Map<number, P2[][]>();
let drawnAt = 0;
function outlinesAt(z: number): P2[][] {
  if (drawnAt !== modelDensity() || outlines.size > 400) outlines.clear();
  drawnAt = modelDensity();
  let o = outlines.get(z);
  if (!o) outlines.set(z, (o = [bodyRing(z), ...(z > -0.9 && z < 0.49 ? [nacelleSection(z)] : [])]));
  return o;
}
/** the skin's outline at z crossing the line coordinate[axis] = at: the largest k * other coordinate */
function cross(z: number, axis: 0 | 1, at: number, k: 1 | -1): number {
  let best = -9;
  const o = axis ? 0 : 1;
  for (const pts of outlinesAt(z)) for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if ((a[axis] - at) * (b[axis] - at) <= 0 && a[axis] !== b[axis]) best = Math.max(best, k * (a[o] + ((at - a[axis]) / (b[axis] - a[axis])) * (b[o] - a[o])));
  }
  return k * best;
}
const top = (z: number, x: number) => cross(z, 0, x, 1);
const under = (z: number, x: number) => cross(z, 0, x, -1);
const side = (z: number, y: number) => cross(z, 1, y, 1);

/** where a line from `from` along `dir` first meets `g` */
function hit(g: THREE.BufferGeometry, from: THREE.Vector3, dir: THREE.Vector3): THREE.Vector3 | null {
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  return new THREE.Raycaster(from, dir.clone().normalize()).intersectObject(m)[0]?.point ?? null;
}

/** the four sides of a box standing on a convex outline [x, z] */
const walls = (plan: P2[]): Plane[] => {
  const mx = plan.reduce((a, p) => a + p[0], 0) / plan.length, mz = plan.reduce((a, p) => a + p[1], 0) / plan.length;
  return plan.map((a, i) => {
    const b = plan[(i + 1) % plan.length], n = V(b[1] - a[1], 0, a[0] - b[0]).normalize();
    if (n.x * (mx - a[0]) + n.z * (mz - a[1]) > 0) n.negate();
    return below(n, n.x * a[0] + n.z * a[1]);
  });
};
const flipX = (p: P2[], s: number): P2[] => (s > 0 ? p : p.map(([x, z]): P2 => [-x, z]).reverse());

/** faces with a shade each (vertex colours), turned to look toward a point */
class Faces {
  private pos: number[] = [];
  private col: number[] = [];
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, to: THREE.Vector3, ka: number, kb = ka): void {
    this.tri(a, b, c, to, [ka, ka, kb]);
    this.tri(a, c, d, to, [ka, kb, kb]);
  }
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, to: THREE.Vector3, k: number[]): void {
    const n = b.clone().sub(a).cross(c.clone().sub(a)), turn = n.dot(to.clone().sub(a)) < 0;
    for (const [p, q] of (turn ? [[a, 0], [c, 2], [b, 1]] : [[a, 0], [b, 1], [c, 2]]) as [THREE.Vector3, number][]) {
      this.pos.push(p.x, p.y, p.z);
      this.col.push(k[q], k[q], k[q]);
    }
  }
  add(g: THREE.BufferGeometry, k: number): void {
    const h = strip(g), p = h.getAttribute('position'), ix = h.getIndex()!;
    for (let j = 0; j < ix.count; j++) {
      const i = ix.getX(j);
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.col.push(k, k, k);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

// ---------------------------------------------------------------------------
// the speedbrakes
// ---------------------------------------------------------------------------

/** the panel's outline from above, [x, z], right side: its front and back edges slant with its hinge */
const PANEL: P2[] = [[0.781, -0.344], [1.315, -0.688], [1.315, -0.15], [0.781, 0.194]];
const HINGE = { at: [0.916, 0.616, -0.422], axis: [-0.837, 0.047, 0.545], open: 60 } as const;
/** the open recess behind each of them, its front edge a chevron */
const WELL: P2[] = [[0.863, 0.246], [1.039, 0.381], [1.248, 0.257], [1.24, 0.44], [1.17, 0.485], [0.91, 0.485], [0.863, 0.45]];

/** Cut the two panels out of the skin and hang them on their hinges, over bays with ribbed walls. */
export function buildBrakes18(v: AirframeVisual, hull: THREE.Mesh, paint: THREE.Material): void {
  const tan = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), petals: { pivot: THREE.Object3D; axis: THREE.Vector3 }[] = [];
  const bays = new Faces();
  for (const s of [1, -1]) {
    const plan = flipX(PANEL, s), at = V(HINGE.at[0] * s, HINGE.at[1], HINGE.at[2]), axis = V(HINGE.axis[0], HINGE.axis[1] * s, HINGE.axis[2] * s).normalize();
    const high = below(V(0, -1, 0), -0.52), piece = cut(hull.geometry, [...walls(plan), high])!;
    const pivot = new THREE.Group();
    pivot.position.copy(at);
    v.body.add(pivot);
    v.addMesh(piece.translate(-at.x, -at.y, -at.z), paint, pivot);
    // its inner face 14 mm below, and its edges
    const inner = new Faces(), T = 0.014, mid = V(1.05 * s, 0.4, -0.25);
    {
      const g = strip(flip(piece.clone().translate(at.x, at.y - T, at.z)));
      inner.add(g, 0.3);
      plan.forEach((a, i) => {
        const b = plan[(i + 1) % 4], n = 10, p = (t: number, d: number) => { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; return V(x, top(z, Math.abs(x)) - d, z); };
        const out = V((a[0] + b[0]) * 0.5, 0.6, (a[1] + b[1]) * 0.5).multiplyScalar(2).sub(V(1.05 * s, 0.6, -0.25));
        for (let k = 0; k < n; k++) inner.quad(p(k / n, 0), p((k + 1) / n, 0), p((k + 1) / n, T), p(k / n, T), out, 0.36);
        // a stiffer edge inside it
        for (let k = 0; k < n; k++) {
          const q = (t: number, d: number) => p(t, d).lerp(V(1.05 * s, p(t, d).y, -0.25), 0.07);
          inner.quad(p(k / n, T), p((k + 1) / n, T), q((k + 1) / n, T + 0.008), q(k / n, T + 0.008), mid, 0.33);
        }
      });
    }
    // two hinge arms, and between them the longer one the jack pushes: they turn with the panel round its axis
    const back = V(0, 0, 1).addScaledVector(axis, -axis.z).normalize(), up = back.clone().cross(axis).normalize();
    if (up.y < 0) up.negate();
    const arm = (along: number, w: number, foot: number) => {
      const s2 = new THREE.Shape();
      ([[-0.022, 0.01], [-0.012, -0.02], [0.014, -0.022], [0.035, -0.012], [0.05, 0.0], [foot, 0.012], [foot, 0.026], [0.03, 0.026], [0.004, 0.018]] as P2[]).forEach(([a, b], i) => (i ? s2.lineTo(a, b) : s2.moveTo(a, b)));
      const g = new THREE.ExtrudeGeometry(s2, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2);
      return strip(g.applyMatrix4(new THREE.Matrix4().makeBasis(back, up, back.clone().cross(up)).setPosition(at.clone().addScaledVector(axis, along * s))));
    };
    // (the skin over the hinge is about 4 cm above it)
    for (const [a, w, f] of [[-0.13, 0.045, 0.11], [0.15, 0.045, 0.11], [0.02, 0.022, 0.2]] as const) inner.add(arm(-a, w, f), 0.2);
    inner.add(rod(at.clone().addScaledVector(axis, 0.155 * s), at.clone().addScaledVector(axis, -0.2 * s), 0.008, 0.008, 10), 0.14);
    v.addMesh(inner.build().translate(-at.x, -at.y, -at.z), tan, pivot);
    petals.push({ pivot, axis });

    // the bay: a pale floor, its walls with their ribs
    const floor = 0.535, c = V(1.05 * s, 0.7, -0.25), on = (x: number, z: number) => top(z, Math.min(1.315, Math.abs(x))) - 0.0005;
    plan.forEach((a, i) => {
      const b = plan[(i + 1) % 4], n = 12, p = (t: number, y?: number) => { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; return V(x, y ?? on(x, z), z); };
      for (let k = 0; k < n; k++) bays.quad(p(k / n), p((k + 1) / n), p((k + 1) / n, floor), p(k / n, floor), c, 0.13, 0.05);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const t of [0.18, 0.36, 0.55, 0.8]) {
        const q = p(t, 0), h = on(q.x, q.z) - 0.012 - floor;
        if (h > 0.03) bays.add(new THREE.BoxGeometry(0.007, h, 0.016).rotateY(Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2).translate(q.x, floor + h / 2, q.z).translate((c.x - q.x) * 0.02 / len, 0, (c.z - q.z) * 0.02 / len), 0.09);
      }
    });
    const f = plan.map(([x, z]) => V(x, floor, z));
    bays.quad(f[0], f[1], f[2], f[3], c, 0.24, 0.2);

    // the recess behind it
    const well = flipX(WELL, s), low = (x: number, z: number) => Math.min(0.567 + (z - 0.246) * 0.2, top(z, Math.abs(x)) - 0.012);
    // (its outline is hollow in front: taken out in two halves)
    for (const h of [WELL.filter((_, i) => i !== 0 && i < 5).concat([[1.039, 0.485]]), [WELL[0], WELL[1], [1.039, 0.485], WELL[5], WELL[6]]] as P2[][]) cut(hull.geometry, [...walls(flipX(h, s)), high]);
    const c2 = V(1.05 * s, 0.9, 0.42);
    well.forEach((a, i) => {
      const b = well[(i + 1) % well.length], n = 6, front = Math.min(a[1], b[1]) < 0.3 && Math.max(a[1], b[1]) > 0.35 && Math.abs(Math.abs(a[0]) - Math.abs(b[0])) > 0.1, k = front ? 0.02 : 0.16;
      const p = (t: number, d: boolean) => { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; return V(x, d ? low(x, z) : top(z, Math.abs(x)) - 0.0005, z); };
      for (let j = 0; j < n; j++) bays.quad(p(j / n, false), p((j + 1) / n, false), p((j + 1) / n, true), p(j / n, true), c2, k, k * 0.8);
    });
    for (const t of THREE.ShapeUtils.triangulateShape(well.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
      const q = t.map((i) => V(well[i][0], low(well[i][0], well[i][1]), well[i][1]));
      bays.tri(q[0], q[1], q[2], c2, q.map((p) => 0.05 + 0.2 * Math.min(1, Math.max(0, (p.z - 0.25) / 0.2))));
    }
  }
  v.addMesh(bays.build(), tan);
  v.speedbrake = { pivot: petals[0].pivot, axis: petals[0].axis, maxDeg: HINGE.open, more: petals.slice(1) };
  // (and the rudders swing out with them)
  v.rudderBrake = 1;
}

// ---------------------------------------------------------------------------
// what hangs on the wing: right side, body frame
// ---------------------------------------------------------------------------

/** a slim fairing: rings at z, each a half ellipse `w` wide hanging from `y` down to `d` below it (its top is inside the wing) */
function fairing(x: number, y: (z: number) => number, keys: [number, number, number][]): THREE.BufferGeometry {
  const rows = keys.map(([z, w, d]): P3[] => {
    const h = y(z);
    return Array.from({ length: 18 }, (_, i): P3 => {
      const a = (i / 18) * Math.PI * 2, c = Math.cos(a), s2 = Math.sin(a);
      return [x + (w / 2) * c, h + (s2 > 0 ? 0.03 * s2 : d * s2), z];
    });
  });
  return strip(skinRings(rows, true, true, true));
}
/** a bracket: a plate standing under the wing, its outline [z, y] */
const plate = (x: number, w: number, pts: P2[]): THREE.BufferGeometry => {
  const s = new THREE.Shape();
  pts.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  s.closePath();
  return strip(new THREE.ExtrudeGeometry(s, { depth: w - 0.008, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }).translate(0, 0, 0.004 - w / 2).rotateY(-Math.PI / 2).translate(x, 0, 0));
};

/** the flaps' and the ailerons' hinges under the wing: x, the wing's underside there, the fairing's front, the hinge line, the bracket's end, width, depth */
const HINGES = [
  { x: 1.54, y: 0.297, z0: 2.17, zh: 2.985, z1: 3.31, w: 0.15, d: 0.2, on: 'flap' },
  { x: 3.605, y: 0.285, z0: 2.64, zh: 3.26, z1: 3.54, w: 0.145, d: 0.21, on: 'flap' },
  { x: 5.9, y: 0.243, z0: 3.13, zh: 3.565, z1: 3.76, w: 0.065, d: 0.112, on: 'aileron' },
] as const;
/** the big pod outboard of the fold: its hinge line cuts it in two */
const POD = { x: 5.08, y: 0.25, z0: 2.525, zh: 3.455, z1: 3.76, w: 0.25, d: 0.19 };

/** the fairings that stay with the wing */
export function wingFairings(): THREE.BufferGeometry {
  const g = HINGES.map(({ x, y, z0, zh, w, d }) => {
    const L = zh - z0;
    return fairing(x, () => y, [[z0, 0.004, 0.004], [z0 + L * 0.12, w * 0.24, d * 0.16], [z0 + L * 0.3, w * 0.55, d * 0.38], [z0 + L * 0.55, w * 0.88, d * 0.68], [z0 + L * 0.8, w, d * 0.93], [zh - 0.03, w * 0.98, d], [zh - 0.012, w * 0.9, d * 0.95]]);
  });
  const { x, y, z0, zh, w, d } = POD, n = 16;
  g.push(fairing(x, () => y, Array.from({ length: n + 1 }, (_, i): [number, number, number] => {
    const u = i / n, k = Math.pow(1 - Math.pow(1 - Math.min(1, u / 0.75), 2.1), 0.62);
    return [z0 + (zh - 0.012 - z0) * u, Math.max(0.006, w * k), Math.max(0.006, d * k)];
  })));
  return join(g);
}
/** what moves with the flap or the aileron */
export function flapBrackets(on: 'flap' | 'aileron'): THREE.BufferGeometry[] {
  const g = HINGES.filter((h) => h.on === on).map(({ x, y, zh, z1, d }) => plate(x, 0.034, [[zh + 0.004, y + 0.03], [zh + 0.004, y - d * 0.92], [zh + 0.03, y - d * 0.95], [z1, y + 0.012], [z1, y + 0.03]]));
  if (on === 'aileron') g.push(fairing(POD.x, () => POD.y, [[POD.zh + 0.004, POD.w * 0.97, POD.d * 0.95], [POD.zh + 0.07, POD.w * 0.86, POD.d * 0.8], [POD.zh + 0.15, POD.w * 0.64, POD.d * 0.55], [POD.zh + 0.24, POD.w * 0.34, POD.d * 0.25], [POD.z1, 0.012, 0.01]]));
  return g;
}

/** the wingtip: a six-sided end plate with a spike ahead of it, and the missile's launch rail (LAU-127) on its outer face */
const TIP = { x: 6.375, y: 0.232 };
function wingtip(): { skin: THREE.BufferGeometry; dark: THREE.BufferGeometry } {
  const { x, y } = TIP, wall = (x0: number, w: number, pts: P2[]) => plate(x0 + w / 2, w, pts);
  const skin = [
    wall(6.31, x - 6.31, [[2.31, 0.165], [2.31, 0.3], [2.42, 0.356], [2.72, 0.356], [3.09, 0.272], [3.09, 0.19], [2.72, 0.078], [2.4, 0.078]]),
    lathe([[0.003, 2.08], [0.016, 2.16], [0.026, 2.26], [0.026, 2.36]], 12, 6.335, y),
    // (the rail: as long as the real one, 2.87 m, its end level with the aileron's: a head-on photograph of a VFA-115 jet)
    wall(x - 0.002, 0.074, [[1.25, y - 0.012], [1.27, y + 0.03], [1.5, y + 0.066], [4.03, y + 0.066], [4.12, y + 0.05], [4.12, y - 0.05], [4.03, y - 0.066], [1.62, y - 0.066], [1.3, y - 0.036]]),
    roundBox(0.014, 0.018, 2.5, 0.004, 1).translate(x + 0.077, y + 0.03, 2.78),
    roundBox(0.014, 0.018, 2.5, 0.004, 1).translate(x + 0.077, y - 0.03, 2.78),
  ];
  const dark = [2.0, 2.62, 3.05, 3.5].map((z) => new THREE.BoxGeometry(0.02, 0.036, 0.075).translate(x + 0.074, y, z));
  return { skin: join(skin.map((g) => strip(g))), dark: join(dark.map((g) => strip(g))) };
}

// ---------------------------------------------------------------------------
// everything else that stands off the skin
// ---------------------------------------------------------------------------

export interface Fin18 {
  /** the fixed part of the fin on this side, and its frame (height along it, off its middle, z) */
  g: THREE.BufferGeometry;
  m: THREE.Matrix4;
  side: 1 | -1;
  /** a height above the jet's middle as a height along the fin */
  h: (y: number) => number;
}

export function buildDetails18(v: AirframeVisual, skin: (g: THREE.BufferGeometry) => void, fins: Fin18[], duct: THREE.BufferGeometry): void {
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, shadow = true) => {
    const o = v.addMesh(join(g.map((q) => strip(q))), m, v.body, shadow);
    o.userData.detail = true;
    return o;
  };
  const body: THREE.BufferGeometry[] = [], pale: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], black: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [], tray: THREE.BufferGeometry[] = [], dome: THREE.BufferGeometry[] = [], lens: THREE.BufferGeometry[] = [], tips: THREE.BufferGeometry[] = [];
  /** a patch lying on the top of the body, z0..z1 by x0(z)..x1(z), `up` off the skin */
  const lay = (z0: number, z1: number, x0: (z: number) => number, x1: (z: number) => number, up: number, nz = 6, nx = 6) =>
    sheet(nx, nz, V(0, 1, 0), (a, b) => { const z = z0 + b * (z1 - z0), x = x0(z) + a * (x1(z) - x0(z)); return V(x, top(z, Math.abs(x)) + up, z); }, true);

  // --- the gun's port on top of the nose: the muzzle's opening in the middle and a slot for the gas on either side, sooty behind (painted)
  {
    const half = (z: number) => 0.012 + 0.036 * Math.sqrt(Math.max(0, Math.min(1, (z + 7.82) / 0.07)));
    black.push(lay(-7.82, -7.7, (z) => -half(z), half, 0.003, 10));
    metal.push(lay(-7.815, -7.765, (z) => -half(z) * 0.8, (z) => half(z) * 0.8, 0.0045, 6));
    for (const s of [1, -1]) {
      const a = (z: number) => s * (0.128 + (z + 7.81) * 0.12), b = (z: number) => s * (0.2 + (z + 7.81) * 0.28);
      black.push(lay(-7.81, -7.7, a, b, 0.003));
      metal.push(lay(-7.808, -7.75, (z) => a(z) + s * 0.006, (z) => b(z) - s * 0.006, 0.0045));
    }
    // (their lips, standing up a few millimetres)
    const rim = (pts: P2[]) => { const p = pts.map(([x, z]) => V(x, top(z, Math.abs(x)) + 0.002, z)); return p.map((q, i) => rod(q, p[(i + 1) % p.length], 0.0045, 0.0045, 6)); };
    body.push(...rim([[0, -7.822], [0.03, -7.79], [0.048, -7.75], [0.048, -7.7], [-0.048, -7.7], [-0.048, -7.75], [-0.03, -7.79]]));
    for (const s of [1, -1]) body.push(...rim([[0.128 * s, -7.81], [0.2 * s, -7.81], [0.231 * s, -7.7], [0.141 * s, -7.7]]));
  }

  // --- the interrogator's flat plate ahead of the windscreen, 4 cm proud, its front sloping
  {
    const h = curve([[-6.95, 0.6], [-6.86, 0.664], [-6.75, 0.687], [-6.65, 0.708], [-6.57, 0.72]]), y = (z: number, x: number) => h(z) - 0.62 * x * x, W = 0.212;
    const p = (x: number, z: number, d: number) => V(x * (1 + d * 0.6), y(z, x) - d, z);
    const cap = sheet(10, 14, V(0, 1, 0), (a, b) => p((a * 2 - 1) * W, -6.95 + b * 0.38, 0));
    body.push(cap);
    for (const s of [1, -1]) body.push(sheet(1, 14, V(s, 0.3, 0), (a, b) => p(s * W, -6.95 + b * 0.38, a * 0.07)));
    body.push(sheet(10, 1, V(0, 0, 1), (a, b) => p((a * 2 - 1) * W, -6.57, b * 0.05)), sheet(10, 1, V(0, 0.4, -1), (a, b) => p((a * 2 - 1) * W * (1.012), -6.955 + b * 0.095, 0.02 - b * 0.021)));
  }

  // --- under the nose: the long low blister, the blade, and either side a pitot on its curved foot; the cones that feel the airflow's angle
  body.push(skinned(-7.26, -6.79, 22, 14, (u, a) => {
    const k = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.75), z = -7.26 + u * 0.47, x = Math.cos(a) * 0.112 * k;
    return V(x, under(z, Math.abs(x)) + 0.004 + Math.sin(a) * 0.062 * k, z);
  }));
  body.push(plate(0, 0.016, [[-6.625, -0.44], [-6.43, -0.44], [-6.375, -0.784], [-6.465, -0.784]]));
  // (and the one beside the nose wheel's door)
  body.push(plate(0.19, 0.016, [[-3.46, -0.43], [-3.32, -0.43], [-3.265, -0.75], [-3.375, -0.75]]));
  // the blade on the spine
  body.push(plate(0, 0.018, [[1.53, 1.04], [1.65, 1.04], [1.745, 1.356], [1.67, 1.356]]));
  for (const s of [1, -1]) {
    const p = [V(0.33 * s, -0.362, -6.35), V(0.362 * s, -0.412, -6.4), V(0.388 * s, -0.432, -6.47), V(0.399 * s, -0.433, -6.56), V(0.398 * s, -0.424, -6.76)];
    const path = new THREE.CatmullRomCurve3(p), n = 24;
    pale.push(strip(skinRings(Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, c = path.getPoint(t), d = path.getTangent(t), o = V(c.x, c.y + 0.02, 0).normalize(), w = d.clone().cross(o).normalize(), q = w.clone().cross(d).normalize();
      // (its foot is a flat blade along the airflow, the tube at its end round)
      const a = 0.036 * Math.pow(1 - Math.min(1, t / 0.55), 1.2) + 0.0125 - 0.0065 * t, b = 0.0115 - 0.0055 * t;
      return Array.from({ length: 14 }, (_, j): P3 => { const e = (j / 14) * Math.PI * 2, k = c.clone().addScaledVector(q, Math.cos(e) * a).addScaledVector(w, Math.sin(e) * b); return [k.x, k.y, k.z]; });
    }), true, true, true)));
    const at = V(s * (side(-6.67, -0.05) - 0.003), -0.05, -6.67), dir = V(s, -0.1, -0.45).normalize();
    metal.push(rod(at, at.clone().addScaledVector(dir, 0.012), 0.024, 0.02, 14));
    pale.push(rod(at, at.clone().addScaledVector(dir, 0.075), 0.011, 0.004, 12));
  }

  // --- the louvres either side of the spine, between the fins: five rounded cowls a side that rise out of the deck, each ending in an
  // upright slot with a lip, cut on a slant (its top ahead of its foot), dark inside
  for (const s of [1, -1]) for (let i = 0; i < 5; i++) {
    const cx = s * (0.292 + i * 0.1075), z0 = 4.325, zt = 4.7, y1 = 0.777, y0 = 0.677;
    const lim = (v: number) => Math.min(1, Math.max(0, v)), pw = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
    /** round the cowl: `u` 0 where it starts, 1 at its mouth; `k` how much narrower than its outside, `inset` how much lower */
    const loop = (u: number, k: number, inset: number): P3[] => Array.from({ length: 28 }, (_, j): P3 => {
      const a = (j / 28) * Math.PI * 2 - Math.PI / 2, sx = pw(Math.cos(a), 0.64 - 0.24 * u), sy = 0.5 + 0.5 * pw(Math.sin(a), 0.95);
      const z = z0 + (zt + (1 - sy) * 0.19 - z0) * u, deck = top(z, Math.abs(cx)), rise = lim((z - z0) / (zt - z0));
      const nose = Math.sqrt(1 - (1 - lim(rise / 0.13)) ** 2);
      const lo = deck - 0.014 + (y0 - 0.6665 + 0.014) * lim((z - 4.62) / 0.27) ** 2, hi = Math.max(lo + 0.002, deck - 0.012 + 0.016 * nose + (y1 - 0.6715 - 0.004) * rise);
      return [cx + 0.041 * (0.1 + 0.9 * Math.sqrt(1 - (1 - lim(rise / 0.24)) ** 2)) * sx * k, lo + inset + (hi - lo - inset * 2) * sy, z];
    });
    const us = [0, 0.008, 0.02, 0.04, 0.065, 0.09, 0.12, 0.16, 0.25, 0.36, 0.48, 0.6, 0.72, 0.84, 0.93, 1];
    body.push(strip(skinRings([...us.map((u) => loop(u, 1, 0)), loop(1.012, 0.9, 0.005), loop(1.006, 0.72, 0.012), loop(0.97, 0.7, 0.013)])));
    black.push(strip(skinRings([loop(0.972, 0.7, 0.013), loop(0.85, 0.7, 0.013), loop(0.72, 0.68, 0.014), loop(0.7, 0, 0.03)])));
  }

  // --- the fins: three pods on each trailing edge, a red beacon, a glowing strip on the outer side
  for (const f of fins) {
    const inv = f.m.clone().invert(), local = f.g.clone().applyMatrix4(inv), o = V(0, 1, 0).applyMatrix4(f.m).sub(V(0, 0, 0).applyMatrix4(f.m)), out = o.x * f.side > 0 ? 1 : -1;
    /** the fin's outer face at a height above the jet's middle */
    const face = (y: number, z: number, up: number) => {
      const p = hit(local, V(f.h(y), out, z), V(0, -out, 0)) ?? V(f.h(y), out * 0.02, z);
      return p.setY(p.y + out * up).applyMatrix4(f.m);
    };
    for (const [y, z0, z1, round] of [[2.605, 6.3, 6.935, 0], [2.735, 6.3, 6.965, 1], [2.868, 6.36, 6.995, 1]] as const) {
      const c = V(f.h(y), 0, 0).applyMatrix4(f.m), L = z1 - z0, r = 0.044, k = z1 - 0.062;
      body.push(lathe([[0.004, z0], [0.017, z0 + L * 0.12], [0.031, z0 + L * 0.32], [0.041, z0 + L * 0.55], [r, z0 + L * 0.72], [r, k]], 18, c.x, c.y));
      dome.push(lathe(round ? [[r * 0.98, k], [r * 0.98, z1 - 0.045], [r * 0.86, z1 - 0.02], [r * 0.5, z1 - 0.004], [0.001, z1]] : [[r * 0.9, k], [r * 0.9, z1 - 0.004], [r * 0.82, z1], [0.001, z1]], 18, c.x, c.y));
    }
    // the vent under the beacon: a small box of slats
    for (let i = 0; i < 4; i++) {
      const y = 2.428 + i * 0.016, p = face(y, 5.75, 0.006), q = face(y, 5.75, 0), n = p.clone().sub(q).normalize();
      metal.push(strip(roundBox(0.02, 0.006, 0.125, 0.002, 1).applyMatrix4(new THREE.Matrix4().makeBasis(n, V(0, 0, 1).cross(n), V(0, 0, 1)).setPosition(p))));
    }
    // the rudder's hinges, two small steel brackets across the gap ahead of it
    for (const y of [0.98, 1.62]) for (const d of [-0.017, 0.017]) {
      const z = 5.7 + f.h(y + d) * 0.345, p = face(y + d, z, 0.002), n = p.clone().sub(face(y + d, z, 0)).normalize();
      metal.push(strip(roundBox(0.014, 0.012, 0.05, 0.003, 1).applyMatrix4(new THREE.Matrix4().makeBasis(n, V(0, 0, 1).cross(n), V(0, 0, 1)).setPosition(p))));
    }
    // (the beacon: a red glass blister; its flash, and the glow the strips give at night, are the lights' own)
    const b = face(2.63, 5.85, 0);
    v.addNavLight(b, 'strobe', 0.016);
    v.addNavLight(face(1.65, 5.59, 0), 'formation', 0.004);
    lens.push(strip(new THREE.SphereGeometry(1, 14, 10).scale(0.026, 0.024, 0.085).rotateZ(0.32 * f.side).translate(b.x, b.y, b.z)));
    // the glowing strip, in its three pieces, and the grey tray it lies in
    const lie = (t0: number, t1: number, wide: number, up: number) => sheet(1, 5, V(f.side, 0, 0), (a, t) => {
      const q = t0 + (t1 - t0) * t, w = (a - 0.5) * wide;
      return face(1.256 + q * 0.784 - w * 0.5, 5.36 + q * 0.46 + w * 0.86, up);
    }, true);
    for (let i = 0; i < 3; i++) glow.push(lie(i / 3 + 0.006, (i + 1) / 3 - 0.006, 0.05, 0.006));
    tray.push(lie(-0.012, 1.012, 0.076, 0.003));
  }
  // the other glowing strips: on the nose, on the engines' sides, on the wingtips' end plates
  for (const s of [1, -1]) {
    for (const [z0, z1, y] of [[-7.55, -6.63, 0.2], [4.34, 5.3, 0.24]]) {
      const lie = (a0: number, a1: number, wide: number, up: number) => sheet(8, 1, V(s, 0, 0), (a, b) => { const z = a0 + a * (a1 - a0), h = y + (b - 0.5) * wide; return V(s * (side(z, h) + up), h, z); }, true);
      for (let i = 0; i < 3; i++) glow.push(lie(z0 + ((z1 - z0) * i) / 3 + 0.005, z0 + ((z1 - z0) * (i + 1)) / 3 - 0.005, 0.036, 0.005));
      tray.push(lie(z0 - 0.015, z1 + 0.015, 0.058, 0.0025));
    }
    for (const y of [0.327, 0.112]) glow.push(sheet(1, 1, V(s, 0, 0), (a, b) => V(s * (TIP.x + 0.0025), y + (b - 0.5) * 0.026, 2.43 + a * 0.28)));
    // the position lights: a small red or green window on the extension, and one at the point of the wingtip
    const x = 1.375 * s, z = -1.58, y = top(z, 1.375);
    v.addNavLight(V(x, y + 0.001, z), s < 0 ? 'red' : 'green', 0.03);
    (v.body.children[v.body.children.length - 1] as THREE.Mesh).scale.set(0.8, 0.2, 1.7);
    v.addNavLight(V(6.335 * s, TIP.y, 2.17), s < 0 ? 'red' : 'green', 0.02);
    (v.body.children[v.body.children.length - 1] as THREE.Mesh).scale.set(1, 1, 2.6);
  }

  // --- the wing's fairings and tips
  {
    const w = wingFairings(), t = wingtip();
    for (const m of [(g: THREE.BufferGeometry) => g.clone(), mirror]) { body.push(m(w)); tips.push(m(t.skin)); black.push(m(t.dark)); }
  }

  // --- on the nacelles: low on each side, behind the main wheel's bay, a small scoop whose mouth faces aft
  for (const s of [1, -1]) {
    const p = (z: number, x: number, d: number) => V(s * x, under(z, x) - d, z);
    black.push(sheet(6, 10, V(0, -1, 0), (a, b) => { const z = 4.36 + b * 0.26; return p(z, 0.955 + b * 0.035 - a * b * 0.13, 0.004); }, true));
    body.push(sheet(6, 6, V(0, -1, 0), (a, b) => { const z = 4.58 + b * 0.13, x = 0.85 + a * 0.15; return p(z, x, 0.022 * (1 - b)); }));
    body.push(rod(p(4.36, 0.955, 0.002), p(4.6, 0.995, 0.002), 0.005, 0.005, 6), rod(p(4.36, 0.955, 0.002), p(4.6, 0.855, 0.002), 0.005, 0.005, 6));
    // the tailplane's bearing, a low blister over its root
    body.push(new THREE.SphereGeometry(1, 16, 10).scale(0.034, 0.028, 0.075).translate(1.13 * s, 0.108, 6.69));
  }

  // --- the keel box between the engines, its floor falling a little as the channel round it rises; its cheeks go on behind it and hold
  // the hook's hinge; and over the hook the small block it is damped from
  {
    const low = curve([[4.9, -0.668], [5.1, -0.664], [5.55, -0.68], [5.85, -0.691], [6.15, -0.706], [6.37, -0.72]]), up = (z: number) => under(z, 0.12) + 0.03, W = 0.064, z0 = 4.95, z1 = 6.37;
    body.push(sheet(4, 14, V(0, -1, 0), (a, b) => { const z = z0 + b * (z1 - z0); return V((a * 2 - 1) * W, low(z), z); }));
    for (const s of [1, -1]) body.push(sheet(2, 14, V(s, 0, 0), (a, b) => { const z = z0 + b * (z1 - z0); return V(s * W, low(z) + a * (up(z) - low(z)), z); }));
    body.push(sheet(2, 2, V(0, 0, 1), (a, b) => V((a * 2 - 1) * W, low(z1) + b * (up(z1) - low(z1)), z1)));
    for (const s of [1, -1]) body.push(plate(0.057 * s, 0.014, [[6.34, up(6.34)], [6.34, -0.72], [6.5, -0.722], [6.62, -0.7], [6.8, up(6.8)]]));
    body.push(plate(0, 0.118, [[6.72, up(6.72)], [6.74, -0.5], [6.9, -0.485], [7.1, -0.445], [7.14, up(7.14)]]));
  }

  // --- in the intakes: the dark slotted strip that slants down the inner wall and ends in a wider foot, where the duct sheds its slowest air
  for (const s of [1, -1]) {
    /** the wall at a height and a place along the jet */
    const wall = ([z, y]: P2) => {
      const x = 0.68 + (y - 0.03) * 0.42, p = hit(duct, V(x + 0.25, y, z), V(-1, 0, 0));
      return p ? V(s * (p.x + 0.004), p.y, p.z) : V(s * x, y, z);
    };
    const mix = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const A: P2 = [0.16, 0.039], B: P2 = [0.292, 0.031], C: P2 = [0.093, -0.338], E: P2 = [0.15, -0.444], F: P2 = [0.033, -0.57], G: P2 = [-0.104, -0.472];
    const cells: [P2, P2, P2, P2][] = [0, 1, 2, 3].map((k) => [mix(A, G, k * 0.18), mix(B, C, k / 4), mix(B, C, (k + 1) / 4), mix(A, G, (k + 1) * 0.18)]);
    cells.push([mix(A, G, 0.72), C, E, mix(A, G, 0.86)], [mix(A, G, 0.86), E, F, G]);
    for (const [a, b, c, d] of cells) black.push(sheet(3, 3, V(s, 0, 0), (e, t) => wall(mix(mix(a, b, 0.03 + e * 0.94), mix(d, c, 0.03 + e * 0.94), 0.05 + t * 0.9)), true));
  }

  skin(join(body.map((g) => strip(g))));
  // (seen from the side the wingtips lie over the body: they take their paint from the plain field above the fins instead of its lines)
  {
    const g = join(tips.map((q) => strip(q))), at = (g.attributes.position as THREE.BufferAttribute).clone();
    for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) + 2.95);
    skin(g.setAttribute('skin', at));
  }
  add(pale, new THREE.MeshStandardMaterial({ color: 0x858b8f, roughness: 0.62, metalness: 0.1 }));
  add(metal, new THREE.MeshStandardMaterial({ color: 0x5b5a57, roughness: 0.7, metalness: 0.3 }));
  add(dome, new THREE.MeshStandardMaterial({ color: 0xb4b7b6, roughness: 0.55 }));
  add(black, new THREE.MeshStandardMaterial({ color: 0x0f1011, roughness: 0.95, side: THREE.DoubleSide }));
  // (GUESS: the strips' colour by day, a pale cream; they shine a little by themselves, for the dark)
  add(tray, new THREE.MeshStandardMaterial({ color: 0x6d7377, roughness: 0.7, side: THREE.DoubleSide }), false);
  add(glow, new THREE.MeshStandardMaterial({ color: 0xbdb999, emissive: 0x23241a, roughness: 0.55, side: THREE.DoubleSide }), false);
  add(lens, new THREE.MeshStandardMaterial({ color: 0x9c1a12, roughness: 0.18, metalness: 0.1 }), false);
  hook(v);
}

/** rings round the jet's length, from a function of (0..1 along, the angle) */
function skinned(_z0: number, _z1: number, n: number, m: number, f: (u: number, a: number) => THREE.Vector3): THREE.BufferGeometry {
  return strip(skinRings(Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m }, (_, j): P3 => { const p = f(Math.min(0.999, Math.max(0.001, i / n)), (j / m) * Math.PI * 2); return [p.x, p.y, p.z]; })), true, true, true));
}

/** The arresting hook in the channel between the engines: a striped arm from its hinge up to the nozzles, its shoe at the end. */
function hook(v: AirframeVisual): void {
  const H = V(0, -0.655, 6.44), T = V(0, -0.302, 8.17), pivot = new THREE.Group(), len = H.distanceTo(T);
  pivot.position.copy(H);
  v.body.add(pivot);
  const lie = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), T.clone().sub(H).normalize());
  const put = (g: THREE.BufferGeometry[], m: THREE.Material) => { v.addMesh(join(g.map((q) => strip(q))).applyQuaternion(lie), m, pivot).userData.detail = true; };
  const steel = new THREE.MeshStandardMaterial({ color: 0x838584, roughness: 0.45, metalness: 0.5 }), paint = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6 });
  // (black and a worn white: each band its own piece, so their joints are sharp)
  const bands: THREE.BufferGeometry[] = [], a = 0.17, n = 13, L = len - 0.1 - a, r = (z: number) => 0.046 - (z / len) * 0.011;
  for (let i = 0; i < n; i++) {
    const z0 = a + (L * i) / n, z1 = a + (L * (i + 1)) / n, k = i % 2 ? 0.36 : 0.035;
    bands.push(colorize(strip(lathe([[r(z0), z0], [r(z1), z1]], 18)), (_p, c) => c.setRGB(k, k, k)));
  }
  v.addMesh(join(bands).applyQuaternion(lie), paint, pivot).userData.detail = true;
  const s = new THREE.Shape();
  // (its shoe, from behind: a half-moon hung on the pin across the arm's end)
  s.absarc(0, -0.012, 0.09, Math.PI * 1.02, Math.PI * 1.98, false);
  s.absarc(0, 0.012, 0.062, Math.PI * 1.94, Math.PI * 1.06, true);
  s.closePath();
  put([
    lathe([[0.047, 0], [0.05, 0.06], [0.049, a]], 18), new THREE.CylinderGeometry(0.058, 0.058, 0.12, 18).rotateZ(Math.PI / 2),
    lathe([[r(len - 0.1), len - 0.1], [0.045, len - 0.08], [0.045, len - 0.05]], 18),
    roundBox(0.075, 0.075, 0.12, 0.012, 2).translate(0, 0, len - 0.01), new THREE.CylinderGeometry(0.02, 0.02, 0.185, 14).rotateZ(Math.PI / 2).translate(0, 0, len + 0.012),
    new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2 }).translate(0, 0, len - 0.015),
    ...[1, -1].map((k) => roundBox(0.02, 0.055, 0.045, 0.006, 1).translate(0.076 * k, -0.008, len + 0.012)),
  ], steel);
  v.movers.push({ pivot, axis: V(1, 0, 0), maxDeg: 62, drive: 'hook', secs: 1.2, k: 0, show: [], tip: T });
}
