// The F-15EX's small outside fittings: the gun's port, the probes on the nose, the light strips, the louvres and
// vents, and the lamps in the wings' leading edges. Each lies on the skin as built (its place is looked up on the mesh).
// Where they are and how big: the player's 3D model (War Thunder's F-15EX), measured point by point; the pitot tube, the
// light strips and the louvre behind the canopy agree with a photo of a real F-15EX (Kadena, its camera solved) to about
// 5 cm. All of it is our own geometry.
// GUESS: the depth of the gun's recess, the colours of the bare metal parts, and the number of slats in each vent.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, both, curve, join, mirror, modelDensity, rod, roundBox, strip } from './kit';
import { box, cut, type Plane } from './f15exBays';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the outermost x of a mesh's right side at station z, height y (0 where there is none) */
export function wallOf(g: THREE.BufferGeometry): (z: number, y: number) => number {
  const p = g.getAttribute('position'), ix = g.index, n = ix ? ix.count : p.count;
  const t: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = ix ? ix.getX(i) : i;
    t.push(p.getX(k), p.getY(k), p.getZ(k));
  }
  return (z, y) => {
    let best = 0;
    for (let i = 0; i < t.length; i += 9) {
      const az = t[i + 2], bz = t[i + 5], cz = t[i + 8], ay = t[i + 1], by = t[i + 4], cy = t[i + 7];
      if ((az > z && bz > z && cz > z) || (az < z && bz < z && cz < z) || (ay > y && by > y && cy > y) || (ay < y && by < y && cy < y)) continue;
      const d = (bz - az) * (cy - ay) - (cz - az) * (by - ay);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((z - az) * (cy - ay) - (cz - az) * (y - ay)) / d, w = ((bz - az) * (y - ay) - (z - az) * (by - ay)) / d;
      if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      best = Math.max(best, t[i] + (t[i + 3] - t[i]) * u + (t[i + 6] - t[i]) * w);
    }
    return best;
  };
}

/** a sheet of nu x nw quads through at(u, w), u and w 0..1; its front is on the side dw x du points to */
function sheet(at: (u: number, w: number) => THREE.Vector3, nu: number, nw: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nw; j++) pos.push(...at(i / nu, j / nw).toArray());
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nw; j++) {
      const a = i * (nw + 1) + j, b = a + nw + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// --- the gun's port -----------------------------------------------------------------------------------------
/** The port in the right shoulder fairing, side on: a squarish round end, drawn out forward to a blunt point (the 3D model). */
const PORT = { z: -2.03, y: 0.385, rear: -1.956, half: 0.083, front: -2.1, tip: -2.464, r: 0.018 };
/** its outline [z, y], going round, `more` m bigger all round (it must stay convex: it is what cuts the hole) */
function portOutline(more = 0): P2[] {
  const { y, rear, half, front, tip, r } = PORT;
  const top: P2[] = [];
  // the rear end: a quarter of a squared circle
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * (Math.PI / 2);
    top.push([rear - 0.075 + 0.075 * Math.pow(Math.cos(a), 0.7), half * Math.pow(Math.sin(a), 0.7)]);
  }
  // the straight run forward (eased into, not a corner), and the blunt tip
  const lean = Math.atan2(half - r, front - (tip + r)), ease = 0.07;
  for (let i = 0; i <= 4; i++) {
    const u = i / 5, a = (1 - u) * (1 - u), c = u * u;
    top.push([front + 0.055 * a - ease * Math.cos(lean) * c, half - ease * Math.sin(lean) * c]);
  }
  for (let i = 0; i <= 5; i++) {
    const a = Math.PI / 2 + lean + (i / 5) * (Math.PI / 2 - lean);
    const q: P2 = [tip + r + r * Math.cos(a), r * Math.sin(a)];
    if (i === 0) for (let k = 0; k < 6; k++) {
      const l = ease + ((Math.hypot(q[0] - front, q[1] - half) - ease) * k) / 6;
      top.push([front - l * Math.cos(lean), half - l * Math.sin(lean)]);
    }
    top.push(q);
  }
  // (from the middle of the rear end down and forward, round the tip, and back along the top)
  const ring: P2[] = [...top.map(([z, h]): P2 => [z, -h]), ...top.slice(1, -1).reverse()];
  const n = ring.length;
  return ring.map(([z, h], i) => {
    const [z0, h0] = ring[(i + n - 1) % n], [z1, h1] = ring[(i + 1) % n], l = Math.hypot(z1 - z0, h1 - h0);
    return [z - (more * (h1 - h0)) / l, y + h + (more * (z1 - z0)) / l];
  });
}

/**
 * The gun's port cut in the right shoulder fairing `fairing` (in place), a rounded lip round it, and what is inside: the
 * recess with the six barrels' ends at its back and the blast trough that runs out forward of them.
 */
export function gunPort(fairing: THREE.BufferGeometry): { lip: THREE.BufferGeometry; inside: THREE.BufferGeometry; barrels: THREE.BufferGeometry; bores: THREE.BufferGeometry } {
  const at = wallOf(fairing), edge = portOutline(), n = edge.length;
  const planes: Plane[] = box(1.5, 3, -1, 1, -3, -1);
  edge.forEach(([z0, y0], i) => {
    const [z1, y1] = edge[(i + 1) % n], l = Math.hypot(z1 - z0, y1 - y0);
    if (l < 1e-6) return;
    // (the outline runs clockwise in [z, y], so its outside is to the left of the way it goes)
    const nz = -(y1 - y0) / l, ny = (z1 - z0) / l;
    planes.push({ n: V(0, ny, nz), d: ny * y0 + nz * z0 });
  });
  const ringed = (rings: THREE.Vector3[][]) => {
    const pos: number[] = [], idx: number[] = [];
    for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
    for (let k = 0; k + 1 < rings.length; k++) {
      for (let i = 0; i < n; i++) {
        const a = k * n + i, b = k * n + ((i + 1) % n);
        idx.push(a, b, a + n, b, b + n, a + n);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const lip = ringed(([[0.016, -0.003], [0.01, 0.004], [0.004, 0.0065], [0, 0.004], [-0.003, -0.012]] as P2[]).map(([more, up]) => portOutline(more).map(([z, y]) => V(at(z, y) + up, y, z))));
  // inside: from the lip in to a line down its middle, steep-walled round the barrels, a shallow gutter forward of them
  const deep = curve([[-2.462, 0.004], [-2.38, 0.02], [-2.29, 0.036], [-2.2, 0.05], [-2.16, 0.066], [-2.11, 0.105], [-2.04, 0.145], [-1.9, 0.155]]);
  const steep = curve([[-2.462, 2], [-2.18, 2.2], [-2.08, 4.5], [-1.9, 7]]);
  const inner = portOutline(-0.003), cols: number[] = [];
  const dark = new THREE.Color(0x24262a), bare = new THREE.Color(0x635f58), c = new THREE.Color();
  const inside = ringed([0, 0.03, 0.08, 0.16, 0.3, 0.52, 0.78, 1].map((w) => inner.map(([z, y]) => {
    const fz = Math.min(PORT.z, Math.max(PORT.tip + 0.02, z)), pz = z + (fz - z) * w;
    const d = 0.012 + deep(pz) * (1 - Math.pow(1 - w, steep(pz)));
    // (its floor rises inward: the tank's top is just under it)
    const py = Math.max(y + (PORT.y - y) * w, PORT.y - PORT.half + 0.034 * Math.min(1, Math.max(0, d - 0.012) / 0.05));
    c.copy(bare).lerp(dark, Math.min(1, Math.max(0, (d - 0.05) / 0.07)));
    cols.push(c.r, c.g, c.b);
    return V(at(pz, py) - d, py, pz);
  })));
  inside.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const bx = at(-1.96, PORT.y) - 0.092;
  const barrels: THREE.BufferGeometry[] = [], bores: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 6) * Math.PI * 2, r = k < 6 ? 0.041 : 0;
    const x = bx + r * Math.cos(a), y = PORT.y + r * Math.sin(a), z = k < 6 ? -1.978 : -1.968;
    barrels.push(rod(V(x, y, -1.9), V(x, y, z), 0.0175, 0.0165, 12));
    bores.push(strip(new THREE.CircleGeometry(0.0105, 12).rotateY(Math.PI).translate(x, y, z - 0.0008)));
  }
  cut(fairing, planes);
  return { lip, inside, barrels: join(barrels), bores: join(bores) };
}

// --- everything else ------------------------------------------------------------------------------------------
export interface FittingPlace {
  /** adds painted skin */
  skin: (g: THREE.BufferGeometry) => void;
  /** the body's half width at (z, y), and its top at (z, x), as lofted */
  skinSide: (z: number, y: number) => number;
  skinTop: (z: number, x: number) => number;
  /** the right tail boom's and intake trunk's outer walls at (z, y) */
  boomSide: (z: number, y: number) => number;
  trunkSide: (z: number, y: number) => number;
  /** the right wing's leading edge at span x */
  wingEdge: (x: number) => THREE.Vector3;
}

/** The front and rear light strips' lit pieces [z0, z1], and their height (the 3D model; the photo has them so too). */
export const STRIPS = {
  nose: { y0: -0.158, y1: -0.096, z: [[-6.065, -5.768], [-5.752, -5.455], [-5.439, -5.126]] as P2[] },
  boom: { y0: -0.012, y1: 0.07, z: [[5.24, 5.455], [5.477, 5.677], [5.699, 5.925]] as P2[] },
};
/** The angle-of-attack probe's round plate on the nose's side: z, y, radius. */
export const AOA = { z: -6.27, y: 0.16, r: 0.07 };
/** The round slatted vent on the body's right side, over the intake: z, y, radius. */
export const VENT = { z: -2.587, y: 0.7, r: 0.112 };
/** The louvre across the deck behind the canopy: its frame's front, rear and half width, and the frame's own width. */
export const LOUVRE = { z0: -2.235, z1: -1.93, x: 0.28, w: 0.044 };
/** The four lamps in each wing's leading edge: the middle one's span, and how far apart they are along the edge. */
export const LAMPS = { x: 2.316, step: 0.036, n: 4 };

/** All but the gun's port. The parts are hidden with the other detail far off, and the light far model has none. */
export function buildFittings(v: AirframeVisual, p: FittingPlace): void {
  const light = modelDensity() < 1;
  /** (a layer of paint: lies on the skin, drawn over it at any distance) */
  const flat = (color: number, over: number, o: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -over, polygonOffsetUnits: -over, ...o });
  const detail = (g: THREE.BufferGeometry, m: THREE.Material, shadow = false) => {
    const o = v.addMesh(g, m, v.body, shadow);
    o.userData.detail = true;
    return o;
  };
  const lit = new THREE.MeshBasicMaterial({ color: 0xc9bd62, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  /** a patch of the right side's skin z0..z1, y0..y1, `off` m clear of it */
  const patch = (wall: (z: number, y: number) => number, z0: number, z1: number, y0: number, y1: number, off: number, n = 8) =>
    sheet((u, w) => { const z = z0 + (z1 - z0) * u, y = y0 + (y1 - y0) * w; return V(wall(z, y) + off, y, z); }, n, 2);
  // the light strips: three lit pieces in a grey frame, a dark line along the top (each piece its own frame on the boom)
  {
    const lamps: THREE.BufferGeometry[] = [], frames: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
    const N = STRIPS.nose, B = STRIPS.boom;
    frames.push(patch(p.skinSide, N.z[0][0] - 0.013, N.z[2][1] + 0.013, N.y0 - 0.013, N.y1 + 0.027, 0.003, 14));
    dark.push(patch(p.skinSide, N.z[0][0], N.z[2][1], N.y1, N.y1 + 0.014, 0.0045, 14));
    for (const [z0, z1] of N.z) lamps.push(patch(p.skinSide, z0, z1, N.y0, N.y1, 0.006, 5));
    for (const [z0, z1] of B.z) {
      frames.push(patch(p.boomSide, z0 - 0.01, z1 + 0.01, B.y0 - 0.012, B.y1 + 0.028, 0.003, 4));
      dark.push(patch(p.boomSide, z0, z1, B.y1, B.y1 + 0.016, 0.0045, 4));
      lamps.push(patch(p.boomSide, z0, z1, B.y0, B.y1, 0.006, 4));
    }
    detail(both(join(lamps)), lit);
    if (light) return; // (far off only the lights themselves)
    detail(both(join(frames)), flat(0x767b80, 1));
    detail(both(join(dark)), flat(0x1b2f2c, 2));
  }
  const metal = new THREE.MeshStandardMaterial({ color: 0xaaa79e, roughness: 0.42, metalness: 0.45 });
  // the nose's probes: low down the pitot tube on its flat swept mast; above and behind it the angle-of-attack cone,
  // straight out of the middle of its round plate
  {
    const { z, y, r } = AOA;
    const plate = sheet((u, w) => { const a = -u * Math.PI * 2, q = w * r, zz = z + q * Math.cos(a), yy = y + q * Math.sin(a); return V(p.skinSide(zz, yy) + 0.003 + (w > 0.97 ? -0.002 : 0), yy, zz); }, 28, 4);
    detail(both(plate), flat(0x959a9d, 1));
    const x = p.skinSide(z, y);
    const root = V(p.skinSide(-6.54, -0.196) - 0.012, -0.196, -6.54), elbow = V(0.684, -0.268, -6.597);
    const along = elbow.clone().sub(root).normalize(), across = new THREE.Vector3().crossVectors(along, V(0, 0, 1)).normalize();
    const mast = new THREE.CylinderGeometry(0.5, 0.5, 1, 14, 1), mp = mast.getAttribute('position');
    for (let i = 0; i < mp.count; i++) {
      const k = mp.getY(i) + 0.5, chord = 0.092 - 0.016 * k;
      const q = root.clone().lerp(elbow, k).addScaledVector(across, mp.getX(i) * 0.016);
      q.z += mp.getZ(i) * chord;
      mp.setXYZ(i, q.x, q.y, q.z);
    }
    mast.computeVertexNormals();
    const back = V(0.684, -0.266, -6.55), mid = V(0.69, -0.281, -6.69), tip = V(0.687, -0.305, -6.858);
    const tail = new THREE.SphereGeometry(0.0135, 10, 8);
    tail.scale(1, 1, 2).translate(back.x, back.y, back.z);
    detail(both(join([
      rod(V(x - 0.01, y, z), V(x + 0.012, y, z), 0.021, 0.018, 14), rod(V(x + 0.012, y, z), V(x + 0.072, y, z), 0.0125, 0.003, 12),
      strip(mast), strip(tail), rod(back, mid, 0.0135, 0.0125, 12), rod(mid, tip, 0.0125, 0.0045, 12),
    ])), metal, true);
  }
  const black = flat(0x17191c, 1), slat = new THREE.MeshStandardMaterial({ color: 0x8d9499, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide });
  // the round vent on the right side of the body, its slats upright
  {
    const { z, y, r } = VENT, N = 8;
    const on = (zz: number, yy: number, off: number) => V(p.skinSide(zz, yy) + off, yy, zz);
    detail(sheet((u, w) => { const a = -u * Math.PI * 2; return on(z + w * r * Math.cos(a), y + w * r * Math.sin(a), 0.002); }, 28, 5), black);
    const bars: THREE.BufferGeometry[] = [];
    for (let k = 0; k < N; k++) {
      const dz = ((k + 0.5) / N - 0.5) * 2 * r, h = Math.sqrt(r * r - dz * dz) - 0.004;
      // (each leans: its front edge down by the skin, its rear edge standing out)
      bars.push(sheet((u, w) => on(z + dz + (u - 0.5) * 0.013, y + (w * 2 - 1) * h, 0.003 + 0.007 * u), 1, 6));
    }
    bars.push(sheet((u, w) => { const a = -u * Math.PI * 2, q = r + (w - 0.5) * 0.008; return on(z + q * Math.cos(a), y + q * Math.sin(a), 0.004); }, 32, 1));
    detail(join(bars), slat);
  }
  // the slatted opening on each intake's side; the conformal tank's nose covers its rear part
  {
    const A: P2 = [-2.73, 0.18], B: P2 = [-2.82, 0.05], C: P2 = [-2.56, 0.005], D: P2 = [-2.48, 0.125];
    const on = (u: number, w: number, off: number) => {
      const lo = [B[0] + (C[0] - B[0]) * u, B[1] + (C[1] - B[1]) * u], hi = [A[0] + (D[0] - A[0]) * u, A[1] + (D[1] - A[1]) * u];
      const z = lo[0] + (hi[0] - lo[0]) * w, y = lo[1] + (hi[1] - lo[1]) * w;
      return V(p.trunkSide(z, y) + off, y, z);
    };
    detail(both(sheet((u, w) => on(u, w, 0.002), 6, 3)), black);
    const bars: THREE.BufferGeometry[] = [];
    for (let k = 0; k <= 12; k++) bars.push(sheet((u, w) => on((k + 0.12 + 0.32 * u) / 12.6, w, 0.003 + 0.006 * u), 1, 2));
    for (const w0 of [-0.05, 0.99]) bars.push(sheet((u, w) => on(u, w0 + w * 0.06, 0.006), 6, 1));
    detail(both(join(bars)), slat);
  }
  // the louvre across the deck behind the canopy: a raised white frame, slats across it and three bars fore and aft
  {
    const { z0, z1, x: hx, w: fw } = LOUVRE;
    const on = (x: number, z: number, off: number) => V(x, p.skinTop(z, Math.abs(x)) + off, z);
    // (u across to the right, w aft: its front is up)
    const lay = (xa: number, xb: number, za: number, zb: number, off: number, nu: number, nw = 1, lean = 0) => sheet((u, w) => on(xa + (xb - xa) * u, za + (zb - za) * w, off + lean * w), nu, nw);
    detail(lay(-hx + 0.01, hx - 0.01, z0 + 0.01, z1 - 0.01, 0.002, 20, 5), black);
    const bars: THREE.BufferGeometry[] = [];
    const n = 8, za = z0 + fw, zb = z1 - fw;
    for (let k = 0; k < n; k++) bars.push(lay(-hx + fw, hx - fw, za + ((zb - za) * (k + 0.2)) / n, za + ((zb - za) * (k + 0.62)) / n, 0.003, 18, 1, 0.007));
    for (const x of [-0.12, 0, 0.12]) bars.push(lay(x - 0.004, x + 0.004, za, zb, 0.0105, 1, 5));
    detail(join(bars), new THREE.MeshStandardMaterial({ color: 0x50565b, roughness: 0.6, metalness: 0.25, side: THREE.DoubleSide }));
    detail(join([lay(-hx, hx, z0, za, 0.008, 20), lay(-hx, hx, zb, z1, 0.008, 20), lay(-hx, -hx + fw, za, zb, 0.008, 2, 5), lay(hx - fw, hx, za, zb, 0.008, 2, 5)]), new THREE.MeshStandardMaterial({ color: 0xc9cdce, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide }));
  }
  // the small bronze duct on the spine's left, ahead of the speedbrake: a narrow neck that opens out aft
  {
    const half = curve([[-0.91, 0.004], [-0.895, 0.014], [-0.8, 0.015], [-0.735, 0.036], [-0.7, 0.04], [-0.585, 0.04]]);
    const mid = curve([[-0.91, -0.246], [-0.7, -0.25], [-0.585, -0.256]]);
    const g = sheet((u, w) => {
      const z = -0.91 + 0.325 * u, s = w * 2 - 1, x = mid(z) + s * half(z);
      return V(x, p.skinTop(z, Math.abs(x)) - 0.003 + 0.017 * (1 - Math.pow(Math.abs(s), 4)) * Math.min(1, u * 14), z);
    }, 16, 6);
    // (u aft, w to the right: turned over, so that its front is up)
    const m = mirror(g);
    m.scale(-1, 1, 1);
    m.computeVertexNormals();
    detail(m, new THREE.MeshStandardMaterial({ color: 0x6f747a, roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide }), true);
  }
  // four red lamps in a flush housing in each wing's leading edge, just outboard of the root
  {
    const a = V(1, 0, 1).normalize(), f = V(1, 0, -1).normalize(), e = p.wingEdge(LAMPS.x);
    const turn = (g: THREE.BufferGeometry, along: number, out: number) => strip(g.rotateY(-Math.PI / 4).translate(e.x + a.x * along + f.x * out, e.y, e.z + a.z * along + f.z * out));
    // (built along x, facing -z, then turned to lie along the edge)
    p.skin(both(turn(roundBox(0.25, 0.074, 0.07, 0.008, 2), -0.022, -0.026)));
    detail(both(turn(new THREE.PlaneGeometry(0.168, 0.046).rotateY(Math.PI), 0, 0.0105)), black);
    const lamps = Array.from({ length: LAMPS.n }, (_, k) => turn(new THREE.CylinderGeometry(0.0125, 0.0145, 0.008, 12).rotateX(-Math.PI / 2), (k - (LAMPS.n - 1) / 2) * LAMPS.step, 0.0125));
    detail(both(join(lamps)), new THREE.MeshStandardMaterial({ color: 0xa3261f, roughness: 0.25, metalness: 0, emissive: 0x4a0d09 }));
  }
}
