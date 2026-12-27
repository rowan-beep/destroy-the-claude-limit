// The doors that hide the gun of the F-35A and the F-22: a flush panel hinged along its inboard edge. It stands up beside the gun just
// before the first round and lies down again after the burst. Under it is the well with the barrels in it.
// Seen on film: the F-35A's 181-round ground test (Edwards, 2015) and the F-22's gun tests (ground and air). On both the panel turns up about
// its inboard edge, and is open in a tenth to a third of a second. The F-35A's is dark inside, with a frame and pale ribs; the F-22's is grey, its edge primer.
// GUESS: sizes in metres (read off film against the panels around them), how far each opens, the well's depth.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, join, strip, rod } from './kit';
import { partMaterials } from './parts';
import { opening, inPlan } from './fa18Gear';
import { rim } from './f35aGear';

export interface GunDoor {
  /** which side of the jet: 1 right, -1 left */
  side: 1 | -1;
  /** the outline from above, [distance from the centre line, z]; the first and last points are the hinge's two ends (front, back) */
  plan: P2[];
  /** nothing of the jet lower than this is cut */
  floor: number;
  /** degrees it stands up */
  open: number;

  /** the muzzles' middle, and the barrels: how many, on what radius, how thick, how far back they show, how much lower they are there */
  muzzle: [number, number, number];
  barrels: { n: number; ring: number; r: number; back: number; drop: number };
  /** the well's floor keeps this far from the centre line (the F-35A's intake duct bulges in beside it) */
  foot?: number;
  inner: number;
  edge: number;
  rib: number;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function buildGunDoor(v: AirframeVisual, paint: THREE.Material, d: GunDoor): void {
  const s = d.side, plan = d.plan.map(([x, z]): P2 => [x * s, z]);
  const skin = opening(v, paint, plan, d.floor, true);
  // the skin's height, off the piece cut out of it (a copy: the piece itself moves to its hinge)
  const p = skin.attributes.position.clone(), tri = new THREE.Triangle(), at = V(0, 0, 0), up = V(0, 1, 0), ray = new THREE.Ray();
  const mid = plan.reduce((m, q) => [m[0] + q[0] / plan.length, m[1] + q[1] / plan.length] as P2, [0, 0] as P2);
  const height = (x0: number, z0: number): number => {
    // (a point on the outline itself is looked up just inside it)
    const x = x0 + (mid[0] - x0) * 0.004, z = z0 + (mid[1] - z0) * 0.004;
    let y = -Infinity, near = Infinity, by = 0;
    ray.set(V(x, 5, z), V(0, -1, 0));
    for (let i = 0; i < p.count; i += 3) {
      tri.a.fromBufferAttribute(p, i), tri.b.fromBufferAttribute(p, i + 1), tri.c.fromBufferAttribute(p, i + 2);
      if (ray.intersectTriangle(tri.a, tri.b, tri.c, false, at)) y = Math.max(y, at.y);
      for (const q of [tri.a, tri.b, tri.c]) {
        const e = Math.hypot(q.x - x, q.z - z);
        if (e < near - 1e-6 || (e < near + 1e-6 && q.y > by)) (near = e), (by = q.y);
      }
    }
    return y > -Infinity ? y : by;
  };
  const std = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2, ...o });

  // --- the door: the skin itself, a dark edge, a lining, a frame and ribs
  const f = plan[0], b = plan[plan.length - 1], hf = V(f[0], height(f[0], f[1]), f[1]), hb = V(b[0], height(b[0], b[1]), b[1]);
  const hinge = hf.clone().add(hb).multiplyScalar(0.5), axis = hb.clone().sub(hf).normalize().multiplyScalar(s);
  const T = 0.014, edge = rim(skin, T, inPlan(plan)).translate(-hinge.x, -hinge.y, -hinge.z);
  const n = skin.attributes.normal, pos: number[] = [], nor: number[] = [];
  for (let i = 0; i < p.count; i += 3) for (const k of [i, i + 2, i + 1]) {
    pos.push(p.getX(k) - n.getX(k) * T - hinge.x, p.getY(k) - n.getY(k) * T - hinge.y, p.getZ(k) - n.getZ(k) * T - hinge.z);
    nor.push(-n.getX(k), -n.getY(k), -n.getZ(k));
  }
  const lining = new THREE.BufferGeometry();
  lining.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  /** a strip along the door's inside between two points of the plan */
  const strut = (a: P2, c: P2, r: number, low: number) => {
    const m: THREE.BufferGeometry[] = [], N = 5, q = (t: number) => { const x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t; return V(x, height(x, z) - low, z).sub(hinge); };
    for (let i = 0; i < N; i++) m.push(strip(rod(q(i / N), q((i + 1) / N), r, r, 6)));
    return m;
  };
  const inset = (k: number) => plan.map(([x, z]): P2 => [mid[0] + (x - mid[0]) * k, mid[1] + (z - mid[1]) * k]);
  const ring = inset(0.88), frameBars = ring.flatMap((q, i) => strut(q, ring[(i + 1) % ring.length], 0.009, 0.026));
  const across = (t: number): [P2, P2] => {
    const z = f[1] + (b[1] - f[1]) * t, xs: number[] = [];
    ring.forEach((q, i) => { const w = ring[(i + 1) % ring.length]; if (q[1] > z !== w[1] > z) xs.push(q[0] + ((w[0] - q[0]) * (z - q[1])) / (w[1] - q[1])); });
    return [[Math.min(...xs), z], [Math.max(...xs), z]];
  };
  const ribs = [0.28, 0.5, 0.72].flatMap((t) => strut(...across(t), 0.007, 0.024));
  v.addBayDoor(skin, paint, hinge, axis, 'gun', d.open);
  const pivot = v.bayDoors[v.bayDoors.length - 1].pivot;
  const put = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; pivot.add(o); };
  put(edge, std(d.edge, { vertexColors: true, side: THREE.DoubleSide }));
  put(lining, std(d.inner));
  put(join(frameBars), std(d.edge));
  put(join(ribs), std(d.rib));

  // --- the well: walls down from the skin's edge, a floor that rises to the front like the trough the gun fires out through
  const front = Math.min(...plan.map((q) => q[1])), long = Math.max(...plan.map((q) => q[1])) - front;
  // (under the barrels, but nowhere through the skin below: near the outer edge the jet is thin)
  const low = d.muzzle[1] - d.barrels.drop - d.barrels.ring - d.barrels.r * 1.25 - 0.02;
  const floor = (h: number, z: number) => h - 0.03 + (Math.min(h - 0.03, low) - h + 0.03) * Math.min(1, (z - front) / (long * 0.45));
  const loop: P2[] = plan.flatMap((q, i) => { const w = plan[(i + 1) % plan.length]; return [0, 0.25, 0.5, 0.75].map((t): P2 => [q[0] + (w[0] - q[0]) * t, q[1] + (w[1] - q[1]) * t]); });
  const wp: number[] = [], wc: number[] = [], tone = (y: number) => [y, y, y];
  const top = loop.map(([x, z]) => V(x, height(x, z) - 0.001, z)), bot = loop.map(([x, z]) => V(s * Math.max(d.foot ?? 0, s * (mid[0] + (x - mid[0]) * 0.94)), floor(height(x, z), z), mid[1] + (z - mid[1]) * 0.97));
  const hub = bot.reduce((m, q) => m.addScaledVector(q, 1 / bot.length), V(0, 0, 0));
  loop.forEach((_, i) => {
    const j = (i + 1) % loop.length;
    for (const [q, c] of [[top[i], 1], [bot[i], 0.35], [top[j], 1], [top[j], 1], [bot[i], 0.35], [bot[j], 0.35], [bot[i], 0.35], [hub, 0.25], [bot[j], 0.35]] as [THREE.Vector3, number][]) wp.push(q.x, q.y, q.z), wc.push(...tone(c));
  });
  const well = new THREE.BufferGeometry();
  well.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)).setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
  well.computeVertexNormals();
  // (the floor is lit as one, whichever way round the outline runs: nine corners to a side, the last three the floor's)
  const area = plan.reduce((a, q, i) => { const w = plan[(i + 1) % plan.length]; return a + q[0] * w[1] - w[0] * q[1]; }, 0);
  for (let i = 0; i < wp.length / 3; i++) if (i % 9 > 5) well.attributes.normal.setXYZ(i, 0, Math.sign(area), 0);
  v.addBayCavity(well, std(0x4a4d4f, { vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 }), 'gun');

  // --- the barrels, held together by a clamp just behind the muzzles, and their bores
  const [mx, my, mz] = d.muzzle, B = d.barrels, m0 = V(mx, my, mz), m1 = V(mx, my - B.drop, mz + B.back), metal: THREE.BufferGeometry[] = [], bores: THREE.BufferGeometry[] = [];
  const dir = m0.clone().sub(m1).normalize(), e1 = up.clone().cross(dir).normalize(), e2 = dir.clone().cross(e1);
  for (let k = 0; k < B.n; k++) {
    const a = ((k + 0.5) / B.n) * Math.PI * 2, o = e1.clone().multiplyScalar(Math.cos(a) * B.ring).addScaledVector(e2, Math.sin(a) * B.ring);
    metal.push(strip(rod(m1.clone().add(o), m0.clone().add(o), B.r, B.r, 10)));
    bores.push(strip(rod(m0.clone().add(o), m0.clone().add(o).addScaledVector(dir, 0.002), B.r * 0.62, B.r * 0.62, 10)));
  }
  for (const back of [0.05, B.back * 0.6]) metal.push(strip(rod(m0.clone().addScaledVector(dir, -back - 0.025), m0.clone().addScaledVector(dir, -back), B.ring + B.r * 1.25, B.ring + B.r * 1.25, 20)));
  v.addBayCavity(join(metal), partMaterials().darkMetal, 'gun');
  v.addBayCavity(join(bores), std(0x050505, { roughness: 1, metalness: 0 }), 'gun');
}
