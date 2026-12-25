// The Rafale's parts that stand off the skin: the optics and the refuelling probe on the nose, the blocks ahead of the canards, the
// SPECTRA aerials on the intakes and across the top of the fin, the gun's trough, the wingtips' launch rails, the fairings under the
// wings, the auxiliary engine's exhaust beside the fin, the parachute's housing, the decoy launchers beside the nozzles, the hook,
// aerials, vanes and lights.
//
// Placed and sized on the player's 3D model (Rafale C F3 with AASM-250 Hammer: measured in its viewer, none of its mesh, textures or
// artwork is used). What makes it an F4:
// - the front-sector optics' new infrared channel: a small dark ball to starboard in place of the F3's gold one, and a faceted housing
//   with flat, green-tinted windows to port (photograph of the new OSF, omnirole-rafale.com)
// - GUESS: the satellite link's low radome on the spine; its place and shape are not published.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AirframeVisual } from './visual';
import { P2, P3, join, strip, roundBox, lathe, rod, tube, skinRings, mirror, curve, ring, mirrorHalf, colorize } from './kit';
import { sheet } from './f16Details';
import { type Plane, below, cut } from './f16Gear';
import { BODY, END_Z, HINGE_Z, skinY, cowlSide, JOIN_Z, bodyRing } from './rafaleShape';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Geo = THREE.BufferGeometry;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const top = (x: number, z: number) => skinY(x, z, true) ?? 0;
const under = (x: number, z: number) => skinY(x, z, false) ?? 0;

/** a plate standing upright along the jet: its outline [z, y], \`w\` thick, its edges a little rounded */
const plate = (x: number, w: number, pts: P2[], bevel = Math.min(0.004, w * 0.35)): Geo => {
  const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  return strip(new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, bevel - w / 2).rotateY(-Math.PI / 2).translate(x, 0, 0));
};
/** closed rings along z through outlines given at a few places, straight or smooth in between */
const tubeOf = (keys: [number, P2[]][], sub = 1, cap = true): Geo => strip(skinRings(keys.map(([z, p]) => (sub > 1 ? ring(p, new Array(p.length).fill(sub)) : p).map(([x, y]): P3 => [x, y, z])), true, cap, cap));
/** a rectangle with cut corners: middle, half sizes, the cut */
const oct = (cx: number, cy: number, w: number, h: number, c: number): P2[] => [[cx + w - c, cy - h], [cx + w, cy - h + c], [cx + w, cy + h - c], [cx + w - c, cy + h], [cx - w + c, cy + h], [cx - w, cy + h - c], [cx - w, cy - h + c], [cx - w + c, cy - h]];

/** what moves with the outboard elevon: the rear half of the actuator's fairing under the wing */
export const FAIRING = { x: 3.66, y: curve([[2, -0.247], [2.6, -0.24], [3.2, -0.222], [3.6, -0.206], [4, -0.176], [4.43, -0.148]]), w: 0.067, d: curve([[2.05, 0.004], [2.1, 0.028], [2.3, 0.112], [2.6, 0.214], [2.9, 0.258], [3.05, 0.267], [3.2, 0.264], [3.5, 0.236], [3.8, 0.172], [4.1, 0.085], [4.3, 0.028], [4.43, 0.004]]) };
export function fairing(z0: number, z1: number): Geo {
  const { x, y, w, d } = FAIRING, n = Math.max(4, Math.round((z1 - z0) / 0.09));
  // (slab sides, a round keel; its top is inside the wing)
  return low(strip(skinRings(Array.from({ length: n + 1 }, (_, i) => {
    const z = lerp(z0, z1, i / n), h = d(z), k = w * Math.min(1, Math.sqrt(Math.max(0.002, h) / 0.13)), t = y(z);
    return ([[0, -h], [0.5, -h * 0.985], [0.8, -h + 0.018 * Math.min(1, h / 0.1)], [0.96, -h + 0.05 * Math.min(1, h / 0.1)], [1, -h * 0.45], [1, 0.02], [-1, 0.02], [-1, -h * 0.45], [-0.96, -h + 0.05 * Math.min(1, h / 0.1)], [-0.8, -h + 0.018 * Math.min(1, h / 0.1)], [-0.5, -h * 0.985]] as P2[]).map(([a, b]): P3 => [x + a * k, t + b, z]);
  }), true, true, true)));
}

/** the fairings' own field in the paint, out beside the wings: in the open there, clear of the wing's shade and marks (from vertex `from` on) */
export const HUNG = 3.6;
export function hung(g: Geo, from = 0): Geo {
  const at = (g.attributes.skin as THREE.BufferAttribute).clone();
  for (let i = from; i < at.count; i++) at.setXYZ(i, at.getX(i) + Math.sign(at.getX(i)) * HUNG, at.getY(i) - 0.4, at.getZ(i));
  return g.setAttribute('skin', at);
}

/** what hangs close under the jet takes the underside's paint and shade on its upright sides too */
const low = (g: Geo): Geo => {
  const n = g.attributes.normal as THREE.BufferAttribute, q = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) { q.fromBufferAttribute(n, i); q.y -= 0.42; q.normalize(); n.setXYZ(i, q.x, q.y, q.z); }
  return g;
};

export interface Parts {
  /** the body and the right intake's outside, to cut into */
  hull: THREE.Mesh;
  cowl: THREE.Mesh;
  /** the wings' fixed parts: right, left */
  wings: [THREE.Mesh, THREE.Mesh];
  paint: THREE.Material;
  wingAt: (x: number) => number;
}

export function buildDetailsRafale(v: AirframeVisual, skin: (g: Geo) => THREE.Mesh, o: Parts): void {
  const add = (g: Geo[], m: THREE.Material, shadow = true) => {
    const mesh = v.addMesh(join(g.map((q) => strip(q))), m, v.body, shadow);
    mesh.userData.detail = true;
    return mesh;
  };
  /** the same for parts that carry their own colours */
  const tinted = (g: Geo[], m: THREE.Material) => { v.addMesh(join(g), m).userData.detail = true; };
  const body: Geo[] = [], plain: Geo[] = [], pale: Geo[] = [], metal: Geo[] = [], steel: Geo[] = [], black: Geo[] = [], shade: Geo[] = [], glow: Geo[] = [], tray: Geo[] = [], green: Geo[] = [], dark: Geo[] = [], ball: Geo[] = [];
  const two = (g: Geo): Geo[] => [g, mirror(g.clone())];

  nose(body, metal, steel, black, green, ball);

  // --- the black blocks on the shoulders' edges, just ahead of the canards' roots, and the fairing each canard turns against
  {
    const out = curve([[-3.41, 1.024], [-3.3, 1.07], [-3.2, 1.132], [-3.1, 1.194], [-3.055, 1.19]]);
    const row = (z: number, x1: number, k: number): P2[] => { const x0 = 0.93, y0 = 0.349 + (1 - k) * 0.03, y1 = 0.462 - (1 - k) * 0.03, c = 0.011; return [[x0, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0, y1 + 0.004]]; };
    const g = tubeOf([-3.41, -3.37, -3.3, -3.2, -3.1, -3.055].map((z, i): [number, P2[]] => [z, row(z, out(z), i === 0 ? 0 : i === 1 ? 0.6 : 1)]));
    dark.push(...two(g));
    const side = curve([[-3.05, 1.183], [-2.95, 1.173], [-2.7, 1.125], [-2.36, 1.07]]), hi = curve([[-3.05, 0.465], [-2.95, 0.466], [-2.7, 0.459], [-2.36, 0.452]]);
    body.push(...two(tubeOf([-3.05, -2.95, -2.82, -2.7, -2.5, -2.36].map((z): [number, P2[]] => [z, [[0.93, 0.35], [side(z) - 0.004, 0.352], [side(z), 0.36], [side(z), hi(z) - 0.012], [side(z) - 0.01, hi(z)], [0.93, hi(z) + 0.012]]]))));
  }

  // --- low on each intake's side the SPECTRA jammer's aerial: a five-sided box with a dark face, tapering back into the cowl
  {
    // z, outer side, inner lower corner, bottom, where its outer side meets the cowl
    const K: [number, number, number, number, number][] = [[-2.885, 1.112, 0.985, -0.592, -0.452], [-2.86, 1.126, 0.983, -0.604, -0.443], [-2.6, 1.131, 0.992, -0.604, -0.455], [-2.4, 1.116, 1.002, -0.597, -0.483], [-2.2, 1.093, 1.012, -0.588, -0.515], [-2.1, 1.082, 1.022, -0.583, -0.537], [-2.03, 1.07, 1.03, -0.574, -0.552]];
    const rows = K.map(([z, x, i, b, t]): [number, P2[]] => [z, [[i, b + 0.03], [i + 0.014, b + 0.004], [i + 0.03, b], [x - 0.022, b], [x - 0.006, b + 0.006], [x, b + 0.022], [x, t - 0.012], [x - 0.012, t], [x - 0.05, t + 0.03], [i + 0.012, -0.475]]]);
    body.push(...two(tubeOf(rows)));
    const f = new THREE.Shape(([[1.008, -0.58], [1.094, -0.58], [1.1, -0.568], [1.1, -0.474], [1.056, -0.437], [0.999, -0.484], [0.999, -0.571]] as P2[]).map(([x, y]) => new THREE.Vector2(-x, y)));
    dark.push(...two(strip(new THREE.ShapeGeometry(f).rotateY(Math.PI)).translate(0, 0, -2.8875)));
  }

  gun(o, body, shade, black);

  roof(o.hull, body, shade, black);
  rescue(o.hull, shade);

  // --- on the spine: the aerial leaning aft, and the satellite link's low radome behind it (GUESS)
  body.push(plate(0, 0.02, [[-0.91, 0.87], [-0.7, 0.87], [-0.545, 1.168], [-0.585, 1.18], [-0.69, 1.172]]));
  {
    const z0 = -0.2, z1 = 0.62, y = (x: number, z: number) => (skinY(Math.abs(x), z, true) ?? 0.8);
    plain.push(sheet(18, 26, V(0, 1, 0), (a, b) => {
      const z = lerp(z0, z1, b), u = Math.sin(Math.PI * Math.pow(b, 0.8)), w = 0.152 * Math.pow(Math.max(0, u), 0.55), q = a * 2 - 1, x = q * w;
      return V(x, y(x, z) - 0.004 + 0.062 * Math.pow(Math.max(0, u), 0.7) * Math.sqrt(Math.max(0, 1 - q * q)), z);
    }));
  }

  fin(v, body, plain, metal, black, green, glow, tray, dark);
  tail(o.hull, body, pale, steel, black, shade, tray);

  // --- the wingtips' rails, and the fairings under the wings
  {
    const out = curve([[1.63, 5.049], [1.75, 5.05], [2.2, 5.046], [3, 5.045], [4.1, 5.036], [4.4, 5.034], [4.55, 5.03]]);
    const inn = curve([[1.63, 5.035], [1.7, 4.995], [1.8, 4.928], [1.95, 4.878], [2.2, 4.846], [2.6, 4.848], [3, 4.85], [4.1, 4.842], [4.3, 4.842], [4.42, 4.856], [4.5, 4.9], [4.55, 4.96]]);
    const hi = curve([[1.63, -0.297], [1.7, -0.277], [1.8, -0.252], [1.95, -0.236], [2.2, -0.214], [2.6, -0.197], [3, -0.178], [3.6, -0.148], [4.1, -0.121], [4.4, -0.11], [4.5, -0.117], [4.55, -0.135]]);
    const lo = curve([[1.63, -0.312], [1.7, -0.336], [1.8, -0.343], [1.95, -0.346], [2.2, -0.336], [2.6, -0.317], [3, -0.293], [3.6, -0.265], [4.1, -0.236], [4.4, -0.22], [4.5, -0.203], [4.55, -0.176]]);
    const row = (z: number): P2[] => { const a = inn(z), b = out(z), h = hi(z), l = lo(z), c = Math.min(0.014, (h - l) * 0.3, (b - a) * 0.3); return [[a + c * 1.6, l], [b - c, l], [b, l + c], [b, h - c], [b - c, h], [a + c * 1.6, h], [a, h - c * 1.8], [a, l + c * 1.8]]; };
    const run = (z0: number, z1: number, n: number) => tubeOf(Array.from({ length: n + 1 }, (_, i): [number, P2[]] => { const z = lerp(z0, z1, i / n); return [z, row(z)]; }));
    const mid = (z: number) => (hi(z) + lo(z)) / 2;
    plain.push(...two(run(1.93, 4.24, 16)));
    dark.push(...two(run(1.63, 1.93, 7)), ...two(run(4.24, 4.55, 8)));
    // (the two lips the missile's shoes run between)
    for (const d of [0.036, -0.036]) plain.push(...two(tubeOf([2, 2.6, 3.2, 3.8, 4.2].map((z): [number, P2[]] => [z, oct(out(z) + 0.005, mid(z) + d, 0.011, 0.007, 0.003)]))));
    for (const [z0, z1] of [[2.42, 2.56], [3.86, 3.98]]) tray.push(...two(sheet(1, 2, V(1, 0, 0), (a, b) => { const z = lerp(z0, z1, a); return V(out(z) + 0.0015, mid(z) + (b - 0.5) * 0.052, z); })));
    hung(skin(join(two(fairing(2.05, HINGE_Z)))).geometry);
  }
  lights(v, o, glow, tray, green);
  belly(v, body, black, shade);

  skin(join(body.map((g) => strip(g))));
  // (seen from the side these lie over the body: they take the plain field above the fin instead of its lines)
  {
    const g = join(plain.map((q) => strip(q))), at = (g.attributes.position as THREE.BufferAttribute).clone();
    for (let i = 0; i < at.count; i++) at.setXYZ(i, at.getX(i), at.getY(i) + 3.3, at.getZ(i));
    skin(g.setAttribute('skin', at));
  }
  add(pale, new THREE.MeshStandardMaterial({ color: 0x8d9193, roughness: 0.6, metalness: 0.12 }));
  add(metal, new THREE.MeshStandardMaterial({ color: 0x5b5a57, roughness: 0.62, metalness: 0.35 }));
  add(steel, new THREE.MeshStandardMaterial({ color: 0x8b8c8a, roughness: 0.42, metalness: 0.5 }));
  add(dark, new THREE.MeshStandardMaterial({ color: 0x343635, roughness: 0.72, metalness: 0.05 }));
  add(black, new THREE.MeshStandardMaterial({ color: 0x0d0e0f, roughness: 0.9, side: THREE.DoubleSide }));
  tinted(shade, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }));
  // (the formation strips: apricot by day, and they shine a little by themselves for the dark)
  add(tray, new THREE.MeshStandardMaterial({ color: 0x69747a, roughness: 0.62, side: THREE.DoubleSide }), false);
  add(glow, new THREE.MeshStandardMaterial({ color: 0xc98f5c, emissive: 0x2c1c0c, roughness: 0.55, side: THREE.DoubleSide }), false);
  add(ball, new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.06, metalness: 0.55, envMapIntensity: 1.5 }), false);
  add(green, new THREE.MeshStandardMaterial({ color: 0x173b3a, roughness: 0.12, metalness: 0.3, envMapIntensity: 1.1 }), false);
}

/** the front-sector optics, the refuelling probe, the airflow vanes and the aerials under the nose */
function nose(body: Geo[], metal: Geo[], steel: Geo[], black: Geo[], green: Geo[], ball: Geo[]): void {
  // --- the infrared channel, to starboard: a small dark glass ball in a low collar, a streamlined fairing behind it
  {
    const c = V(0.13, 0.457, -6.235), r = 0.05;
    ball.push(new THREE.SphereGeometry(r, 28, 20).translate(c.x, c.y, c.z));
    body.push(lathe([[r * 0.9, -0.02], [r + 0.009, -0.016], [r + 0.012, 0], [r + 0.012, 0.075]], 28).rotateX(Math.PI / 2 - 0.17).translate(c.x, c.y - 0.022, c.z));
    body.push(sheet(16, 18, V(0, 1, 0), (a, b) => {
      const z = lerp(c.z + 0.002, -5.965, b), u = Math.sqrt(Math.max(0, 1 - b ** 1.7)), q = (a * 2 - 1) * Math.PI / 2, x = c.x + Math.sin(q) * (r + 0.004) * u;
      return V(x, Math.max(top(x, z) - 0.006, lerp(top(x, z) - 0.02, c.y - 0.002 + Math.cos(q) * r, u)), z);
    }));
  }
  // --- the television and laser channel, to port: a faceted box, its flat front window and two side windows tinted green
  {
    const cx = -0.085, at = (x: number, y: number, z: number) => V(cx + x, y, z), z0 = -6.31, z1 = -6.125;
    const yb = (z: number) => top(0.085, z) - 0.02, hi = (z: number) => 0.5 + (z - z0) * 0.03;
    // plan: the front edge narrower than the back
    const f = 0.053, w = 0.071, zs = -6.268;
    const P = [at(-f, 0, z0), at(f, 0, z0), at(w, 0, zs), at(w, 0, z1), at(-w, 0, z1), at(-w, 0, zs)];
    const wall = (a: THREE.Vector3, b: THREE.Vector3, k0: number, k1: number, inset: number, off: number): Geo => {
      const n = V(b.z - a.z, 0, a.x - b.x).normalize();
      if (n.x * (a.x + b.x - 2 * cx) + n.z * (a.z + b.z - z0 - z1) < 0) n.negate();
      return sheet(1, 1, n, (s, t) => { const u = inset + s * (1 - 2 * inset), p = a.clone().lerp(b, u), y0 = yb(p.z), y1 = hi(p.z) - 0.012; p.y = lerp(y0, y1, lerp(k0, k1, t)); return p.addScaledVector(n, off); });
    };
    P.forEach((a, i) => { const b = P[(i + 1) % 6]; body.push(wall(a, b, 0, 1, 0, 0)); if (i === 0) green.push(wall(a, b, 0.3, 0.97, 0.05, 0.0035)); });
    // (its lid, the edges folded down)
    const lid = P.map((p) => V(p.x, hi(p.z) - 0.012, p.z)), in2 = P.map((p) => V(cx + (p.x - cx) * 0.84, hi(p.z), -6.215 + (p.z + 6.215) * 0.86)), pos: number[] = [];
    lid.forEach((a, i) => { const b = lid[(i + 1) % 6], c = in2[i], d = in2[(i + 1) % 6]; for (const q of [a, b, c, b, d, c]) pos.push(q.x, q.y, q.z); });
    for (let i = 1; i < 5; i++) for (const q of [in2[0], in2[i], in2[i + 1]]) pos.push(q.x, q.y, q.z);
    body.push(facing(pos, V(cx, 0.4, -6.21)));
    metal.push(rod(at(0, 0.45, z0 - 0.0005), at(0, 0.45, z0 - 0.0035), 0.0015, 0.0015, 6));
  }
  // --- the fixed probe: a flattened leg rising from the starboard cheek, a bend, the pipe pointing ahead with its steel collar and black tip
  {
    const keys: [THREE.Vector3, number, number][] = [[V(0.436, 0.375, -5.53), 0.028, 0.115], [V(0.443, 0.435, -5.63), 0.028, 0.1], [V(0.449, 0.52, -5.75), 0.028, 0.074], [V(0.4535, 0.612, -5.87), 0.028, 0.058], [V(0.474, 0.738, -6.07), 0.0275, 0.05], [V(0.504, 0.868, -6.285), 0.029, 0.047], [V(0.516, 0.905, -6.362), 0.034, 0.045], [V(0.521, 0.911, -6.43), 0.039, 0.043], [V(0.523, 0.904, -6.6), 0.041, 0.042], [V(0.523, 0.897, -6.745), 0.041, 0.041]];
    const path = new THREE.CatmullRomCurve3(keys.map((k) => k[0])), n = 44, m = keys.length - 1;
    const rows = Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, u = t * m, j = Math.min(m - 1, Math.floor(u)), f = u - j, c = path.getPoint(t), d = path.getTangent(t), w = lerp(keys[j][1], keys[j + 1][1], f), h = lerp(keys[j][2], keys[j + 1][2], f);
      const side = V(1, 0, 0).addScaledVector(d, -d.x).normalize(), upw = d.clone().cross(side).normalize();
      return Array.from({ length: 20 }, (_q, a): P3 => { const e = (a / 20) * Math.PI * 2, p = c.clone().addScaledVector(side, Math.cos(e) * w).addScaledVector(upw, Math.sin(e) * h); return [p.x, p.y, p.z]; });
    });
    body.push(strip(skinRings(rows, true, true, true)));
    const [cx, cy] = [0.523, 0.897];
    steel.push(lathe([[0.0425, -6.74], [0.043, -6.752], [0.04, -6.775], [0.037, -6.8], [0.0365, -6.812]], 22, cx, cy));
    metal.push(lathe([[0.0436, -6.752], [0.0436, -6.758]], 22, cx, cy));
    black.push(lathe([[0.001, -6.898], [0.013, -6.894], [0.025, -6.878], [0.032, -6.855], [0.0335, -6.835], [0.0365, -6.828], [0.0365, -6.808]], 22, cx, cy));
  }
  // --- the airflow's four small fins, and the two blade aerials under the nose
  for (const s of [1, -1]) for (const [x, y] of [[0.392, -0.218], [0.243, -0.412]]) {
    const d = V(x * s, y + (Math.abs(y) < 0.3 ? 0.09 : -0.03), 0).normalize(), a = V(x * s, y, 0).addScaledVector(d, -0.02), at = (r: number, z: number) => a.clone().addScaledVector(d, r).setZ(z), th = V(-d.y, d.x, 0).multiplyScalar(0.0035);
    const p = [at(0, -5.93), at(0, -5.79), at(0.108, -5.772), at(0.106, -5.792)], pos: number[] = [];
    const quad = (q: THREE.Vector3[]) => { for (const i of [0, 1, 2, 0, 2, 3]) pos.push(q[i].x, q[i].y, q[i].z); };
    quad(p.map((q) => q.clone().add(th)));
    quad(p.map((q) => q.clone().sub(th)));
    p.forEach((q, i) => { const r = p[(i + 1) % 4]; quad([q.clone().add(th), r.clone().add(th), r.clone().sub(th), q.clone().sub(th)]); });
    body.push(facing(pos, p[0].clone().add(p[2]).multiplyScalar(0.5)));
  }
  body.push(plate(0, 0.012, [[-5.655, -0.47], [-5.55, -0.47], [-5.575, -0.57], [-5.625, -0.57]]), plate(0, 0.017, [[-4.1, -0.55], [-3.965, -0.55], [-3.995, -0.762], [-4.085, -0.762]]));
  // the two static ports' plates and the outside air's probe
  metal.push(...[1, -1].map((s) => rod(V(0.4 * s, -0.16, -5.52), V(0.452 * s, -0.17, -5.52), 0.018, 0.014, 12)));
}

/** triangles turned to look away from a point */
function facing(pos: number[], from: THREE.Vector3): Geo {
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
  for (let i = 0; i < pos.length; i += 9) {
    a.fromArray(pos, i); b.fromArray(pos, i + 3); c.fromArray(pos, i + 6);
    const n = b.clone().sub(a).cross(c.clone().sub(a)), m = a.clone().add(b).add(c).divideScalar(3).sub(from);
    if (n.dot(m) < 0) { b.toArray(pos, i + 6); c.toArray(pos, i + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** takes a hole with straight edges out of a side's skin: its upper and lower edge at the places `zs` along the jet; only what is further out than `from` */
function trough(m: THREE.Mesh, s: 1 | -1, from: number, zs: number[], hi: (z: number) => number, lo: (z: number) => number): void {
  const line = (p: P2, q: P2, up: boolean): Plane => { const n = V(0, q[0] - p[0], p[1] - q[1]).normalize(); if (up !== n.y > 0) n.negate(); return below(n, n.y * p[1] + n.z * p[0]); };
  for (let i = 0; i + 1 < zs.length; i++) {
    const a = zs[i], b = zs[i + 1];
    cut(m.geometry, [below(V(0, 0, 1), b), below(V(0, 0, -1), -a), below(V(-s, 0, 0), -from), line([a, hi(a)], [b, hi(b)], true), line([a, lo(a)], [b, lo(b)], false)]);
  }
}
/** the hollow behind such a hole, its edge on the skin exactly along the cut */
function hollow(s: 1 | -1, zs: number[], hi: (z: number) => number, lo: (z: number) => number, skinX: (z: number, y: number) => number, deep: (z: number, b: number) => number): Geo {
  const per = 3;
  return sheet((zs.length - 1) * per, 18, V(s, 0, 0), (a, b) => {
    const u = a * (zs.length - 1), i = Math.min(zs.length - 2, Math.floor(u + 1e-9)), f = u - i, z = lerp(zs[i], zs[i + 1], f), y = lerp(lerp(lo(zs[i]), lo(zs[i + 1]), f), lerp(hi(zs[i]), hi(zs[i + 1]), f), b);
    return V(s * (skinX(z, y) - deep(z, b)), y, z);
  });
}

/** the 30 mm gun, starboard side only: its muzzle in a bulge on the intake's flank, the trough the shells leave through ahead of it */
function gun(o: Parts, body: Geo[], shade: Geo[], black: Geo[]): void {
  const Z0 = -2.36, Z1 = -1.83, hi = curve([[Z0, -0.212], [-2.25, -0.182], [-2.1, -0.168], [-1.95, -0.164], [Z1, -0.163]]), lo = curve([[Z0, -0.218], [-2.25, -0.262], [-2.1, -0.288], [-1.95, -0.299], [Z1, -0.303]]);
  const zs = [Z0, -2.3, -2.25, -2.18, -2.1, -2.02, -1.95, -1.89, Z1], skinX = (z: number, y: number) => cowlSide(z, y);
  trough(o.cowl, 1, 1, [...zs, Z1 + 0.02, Z1 + 0.2], (z) => (z > Z1 + 0.01 ? -0.166 : hi(z)), (z) => (z > Z1 + 0.01 ? -0.3 : lo(z)));
  // (from z -1.75 on the rear body carries that side)
  trough(o.hull, 1, 1, [-1.8, Z1 + 0.2], () => -0.166, () => -0.3);
  const deep = curve([[Z0, 0], [-2.3, 0.02], [-2.2, 0.045], [-2.1, 0.07], [-1.95, 0.082], [Z1, 0.086]]);
  shade.push(colorize(strip(hollow(1, zs, hi, lo, skinX, (z, b) => deep(z) * Math.pow(Math.max(0, 1 - Math.abs(b * 2 - 1) ** 2.6), 0.8) * (0.75 + 0.5 * b))), (p, c) => { const k = lerp(0.15, 0.012, Math.min(1, Math.max(0, (p.z + 2.35) / 0.46))); c.setRGB(k, k * 1.06, k * 1.1); }));
  // the bulge behind it, open in front round the barrel
  const cy = -0.235, bx = 1.298, r = 0.06;
  const bulge = curve([[Z1, 0.06], [-1.75, 0.062], [-1.6, 0.066], [-1.5, 0.058], [-1.4, 0.034], [-1.3, 0]]), yt = curve([[Z1, -0.15], [-1.6, -0.165], [-1.3, -0.215]]), yb = curve([[Z1, -0.325], [-1.7, -0.335], [-1.6, -0.372], [-1.42, -0.392], [-1.3, -0.33]]);
  const face = (z: number, b: number): THREE.Vector3 => { const y = lerp(yb(z), yt(z), b); return V(skinX(z, y) + 0.001 + bulge(z) * Math.pow(Math.max(0, 1 - Math.abs(b * 2 - 1) ** 2.4), 0.8), y, z); };
  body.push(sheet(16, 18, V(1, 0, 0), (a, b) => face(lerp(Z1, -1.3, a), b)));
  // its front: from the bulge's edge in to the hole
  const around = (a: number): THREE.Vector3 => { const c = Math.cos(a), s = Math.sin(a); return V(bx + c * r, cy + s * r, Z1 + 0.004); };
  const flat = (g: Geo): Geo => { const q = strip(g), n = q.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0, -1); return q; };
  shade.push(colorize(flat(sheet(48, 1, V(0, 0, -1), (a, b) => { const p = face(Z1, a), t = Math.PI * (a - 0.5); return b < 0.5 ? p : around(t); })), (_p, c) => c.setRGB(0.13, 0.15, 0.16)));
  shade.push(colorize(flat(sheet(48, 1, V(0, 0, -1), (a, b) => { const t = Math.PI * (0.5 + a), y = lerp(hi(Z1), lo(Z1), a), q = Math.pow(Math.max(0, 1 - Math.abs(1 - a * 2) ** 2.6), 0.8); return b < 0.5 ? around(t) : V(skinX(Z1, y) - deep(Z1) * q - 0.001, y, Z1 + 0.004); })), (_p, c) => c.setRGB(0.012, 0.012, 0.012)));
  // (and the two corners between them)
  for (const [e, ya, yb2] of [[-1, lo(Z1), yb(Z1)], [1, hi(Z1), yt(Z1)]] as const) shade.push(colorize(flat(sheet(4, 1, V(0, 0, -1), (a, b) => { const y = lerp(ya, yb2, a); return b < 0.5 ? around((e * Math.PI) / 2) : V(skinX(Z1, y) + 0.001, y, Z1 + 0.004); })), (_p, c) => c.setRGB(0.1, 0.115, 0.12)));
  black.push(lathe([[r, Z1 + 0.002], [0.05, Z1 + 0.05], [0.043, Z1 + 0.13], [0.001, Z1 + 0.13]], 48, bx, cy));
  // (dark behind the whole of that wall)
  black.push(sheet(48, 1, V(0, 0, -1), (a, b) => { const e = Math.PI * (0.42 + 1.16 * a), p = around(e), k = b < 0.5 ? 0.98 : 1.5, y = cy + (p.y - cy) * k; return V(Math.min(bx + (p.x - bx) * k, skinX(Z1 + 0.012, y) - 0.005), y, Z1 + 0.012); }));
  shade.push(colorize(strip(lathe([[0.001, -1.76], [0.0165, -1.76], [0.0165, -1.818], [0.019, -1.822], [0.03, -1.822], [0.039, -1.81], [0.039, -1.66]], 32, bx, cy)), (p, c) => { const q = Math.hypot(p.x - bx, p.y - cy), k = q < 0.0168 ? 0.008 : p.z > -1.8 ? 0.03 : 0.11; c.setRGB(k, k * 0.95, k * 0.9); }));
  // under the bulge the breech's vent: a slotted grille looking down
  for (let i = 0; i < 6; i++) {
    const z = -1.6 + i * 0.034, x = skinX(z, -0.385);
    black.push(strip(roundBox(0.075, 0.012, 0.017, 0.004, 1).rotateZ(0.32).translate(x + 0.022, -0.381, z)));
  }
  body.push(strip(roundBox(0.1, 0.014, 0.24, 0.006, 1).rotateZ(0.32).translate(skinX(-1.515, -0.385) + 0.015, -0.3795, -1.515)));
}

/** behind the canopy: the air conditioning's opening in four cells, and the grilles behind it */
function roof(hull: THREE.Mesh, body: Geo[], shade: Geo[], black: Geo[]): void {
  const X = 0.2045, Z0 = -1.984, Z1 = -1.695, F = 0.8;
  cut(hull.geometry, [below(V(1, 0, 0), X), below(V(-1, 0, 0), X), below(V(0, 0, 1), Z1), below(V(0, 0, -1), -Z0), below(V(0, -1, 0), -0.7)]);
  const g: Geo[] = [], t = (x: number, z: number) => top(Math.abs(x), z), wall = (f: (a: number, b: number) => THREE.Vector3, n: THREE.Vector3) => g.push(strip(sheet(12, 3, n, f)));
  for (const z of [Z0, Z1]) wall((a, b) => { const x = (a * 2 - 1) * X; return V(x, lerp(F, t(x, z) + 0.0008, b), z); }, V(0, 0, z === Z0 ? 1 : -1));
  for (const s of [1, -1]) wall((a, b) => { const z = lerp(Z0, Z1, a); return V(X * s, lerp(F, t(X, z) - 0.0003, b), z); }, V(-s, 0, 0));
  wall((a, b) => V((a * 2 - 1) * X, F, lerp(Z0, Z1, b)), V(0, 1, 0));
  shade.push(colorize(join(g), (p, c) => { const k = 0.008 + 0.08 * Math.pow(Math.max(0, (p.y - F) / 0.2), 2); c.setRGB(k, k * 1.02, k * 1.03); }));
  // the cross between the cells, a hand's breadth deep
  const z = -1.848;
  // (its corners are round)
  for (const s of [1, -1]) for (const e of [Z0, Z1]) { const k = e === Z0 ? 1 : -1, r = 0.024; body.push(sheet(6, 1, V(0, 1, 0), (a, b) => { const q = (a * Math.PI) / 2, x = s * (X + 0.001 - (b < 0.5 ? 0 : r * (1 - Math.cos(q)))), w = e - 0.001 * k + (b < 0.5 ? 0 : r * (1 - Math.sin(q)) * k); return V(x, t(x, w) + 0.0004, w); })); }
  for (const e of [1, -1]) shade.push(colorize(strip(sheet(12, 3, V(0, 0, e), (a, b) => { const x = (a * 2 - 1) * X; return V(x, t(x, z) - 0.004 - b * 0.1, z + 0.004 * e); })), (p, c) => { const k = 0.01 + 0.09 * Math.max(0, 1 - (t(p.x, z) - p.y) / 0.06); c.setRGB(k, k * 1.05, k * 1.08); }));
  body.push(sheet(12, 1, V(0, 1, 0), (a, b) => { const x = (a * 2 - 1) * X; return V(x, t(x, z) - 0.004, z + (b - 0.5) * 0.008); }));
  body.push(plate(0, 0.008, [[Z0, 0.86], [Z1, 0.83], [Z1, t(0, Z1) - 0.003], [Z0, t(0, Z0) - 0.003]]));
  for (const s of [1, -1]) for (const [a0, a1] of [[Z0 + 0.003, z - 0.006], [z + 0.006, Z1 - 0.002]]) {
    shade.push(colorize(strip(sheet(10, 12, V(0, 1, -0.4), (a, b) => { const x = s * lerp(0.006, X - 0.002, a), e = (b * Math.PI) / 2; return V(x, t(x, a1) - 0.012 - 0.13 * (1 - Math.cos(e)), a1 - (a1 - a0) * 0.8 * Math.sin(e)); })), (p, c) => { const k = 0.006 + 0.2 * Math.pow(Math.max(0, 1 - (t(p.x, a1) - 0.012 - p.y) / 0.12), 1.5); c.setRGB(k, k * 0.98, k * 0.95); }));
  }
  // the slots behind it, six a side
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) black.push(sheet(16, 3, V(0, 1, 0), (a, b) => { const k = Math.round(b * 3), x = s * lerp(0.016, 0.25 - i * 0.006, a), q = -1.65 + i * 0.0187 + (k > 1 ? 0.0085 : 0) - 0.024 * (Math.abs(x) / 0.25) ** 1.6 * (1 - i / 5); return V(x, t(x, q) + (k === 1 || k === 2 ? 0.0032 : -0.004), q); }));
}

/** either side behind the canopy: the opening the rescuers reach through, behind a guard of thin bars, in a yellow and black frame */
function rescue(hull: THREE.Mesh, shade: Geo[]): void {
  const out: P2[] = [[-2.236, 0.873], [-2.216, 0.884], [-2.187, 0.884], [-2.167, 0.879], [-2.151, 0.864], [-2.142, 0.841], [-2.142, 0.781], [-2.151, 0.76], [-2.167, 0.748], [-2.189, 0.743], [-2.246, 0.744], [-2.267, 0.751], [-2.283, 0.766], [-2.291, 0.788], [-2.288, 0.81], [-2.278, 0.824]];
  const inn: P2[] = [[-2.213, 0.862], [-2.202, 0.864], [-2.184, 0.861], [-2.173, 0.855], [-2.167, 0.84], [-2.167, 0.781], [-2.171, 0.772], [-2.179, 0.767], [-2.19, 0.766], [-2.244, 0.767], [-2.257, 0.771], [-2.265, 0.781], [-2.266, 0.794], [-2.262, 0.806]];
  const hub: P2 = [-2.2095, 0.806], N = 60;
  // the body's side at (z, y), and `up` off it square to the skin
  const memo = new Map<number, P2[]>(), row = (z: number): P2[] => { let r = memo.get(z); if (!r) memo.set(z, (r = bodyRing(z).filter(([x, y]) => x >= 0 && y > 0.66))); return r; };
  const side = (z: number, y: number): number => { const r = row(z); for (let i = 1; i < r.length; i++) if (r[i - 1][1] <= y && r[i][1] >= y) return lerp(r[i - 1][0], r[i][0], (y - r[i - 1][1]) / (r[i][1] - r[i - 1][1] || 1)); return r[0][0]; };
  const at = (z: number, y: number, up: number): P3 => { const x = side(z, y), m = (side(z, y + 0.004) - side(z, y - 0.004)) / 0.008, l = Math.hypot(1, m); return [x + up / l, y - (up * m) / l, z]; };
  // how far out from the hub an outline runs at an angle
  const reach = (o: P2[], a: number): number => {
    const dz = Math.cos(a), dy = Math.sin(a);
    for (let i = 0; i < o.length; i++) {
      const p = o[i], q = o[(i + 1) % o.length], ez = q[0] - p[0], ey = q[1] - p[1], det = dz * ey - dy * ez, u = ((p[0] - hub[0]) * dy - (p[1] - hub[1]) * dz) / det, t = ((p[0] - hub[0]) * ey - (p[1] - hub[1]) * ez) / det;
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) return t;
    }
    return 0.05;
  };
  const A = Array.from({ length: N + 1 }, (_, i) => -(i / N) * Math.PI * 2), ro = A.map((a) => reach(out, a)), ri = A.map((a) => reach(inn, a));
  const loop = (t: number, up: number): P3[] => A.map((a, i) => { const r = lerp(ri[i], ro[i], t); return at(hub[0] + Math.cos(a) * r, hub[1] + Math.sin(a) * r, up); });
  const point = (a: number, r: number, up: number): THREE.Vector3 => V(...at(hub[0] + Math.cos(a) * r, hub[1] + Math.sin(a) * r, up));
  for (const s of [1, -1]) cut(hull.geometry, [...inn.map((p, i) => { const q = inn[(i + 1) % inn.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), ny = -(q[0] - p[0]) / l, nz = (q[1] - p[1]) / l, k = nz * (p[0] - hub[0]) + ny * (p[1] - hub[1]) > 0 ? 1 : -1; return below(V(0, ny * k, nz * k), k * (nz * p[0] + ny * p[1]) + 0.004); }), below(V(-s, 0, 0), -0.2)]);
  const g: Geo[] = [], plain = (q: Geo, k: number) => colorize(strip(q), (_p, c) => c.setRGB(k * 0.94, k, k * 1.03));
  // the frame, in slanting stripes
  const frame = strip(loft([loop(1, -0.002), loop(1, 0.002), loop(0.93, 0.0032), loop(0.5, 0.0034), loop(0.06, 0.0032), loop(0, 0.002)]));
  g.push(colorize(frame, (p, c) => { const q = Math.atan2(p.y - hub[1], p.z - hub[0]) / (Math.PI * 2) * 22, w = q - Math.floor(q); if (w > 0.7) c.setRGB(0.05, 0.043, 0.02); else c.setRGB(0.4, 0.27, 0.04); }));
  // the box behind it
  g.push(colorize(strip(loft([loop(0, 0.002), loop(0, -0.02), loop(0, -0.055)])), (p, c) => { const d = Math.max(0, Math.min(1, (side(p.z, p.y) - p.x) / 0.05)), k = lerp(0.1, 0.012, d); c.setRGB(k * 0.95, k, k * 1.03); }));
  g.push(plain(strip(loft([loop(0, -0.055), A.map((): P3 => at(hub[0], hub[1], -0.055))])), 0.011));
  // the handle in it, on its cable
  g.push(plain(strip(tube([point(2.5, 0.05, -0.04), point(2.2, 0.025, -0.028), point(0.4, 0.012, -0.024), point(-0.5, 0.034, -0.03), point(-1.2, 0.04, -0.045)], 0.0034, 8, 22)), 0.045), plain(rod(point(2.9, 0.04, -0.034), point(1.2, 0.006, -0.024), 0.008, 0.008, 8), 0.03));
  // the guard: a wire round the opening, two rings and the bars between them
  const wire = (pts: THREE.Vector3[], r: number) => g.push(plain(strip(tube(pts, r, 6, pts.length * 2)), 0.17));
  wire(A.map((_, i) => V(...loop(0, 0.0015)[i])), 0.0016);
  for (const r of [0.0152, 0.0385]) wire(A.filter((_, i) => i % 2 === 0).map((a) => { const e = reach(inn, a); return point(a, Math.min(r, e), 0.0004); }), r < 0.02 ? 0.0015 : 0.0011);
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, e = reach(inn, a); g.push(plain(rod(point(a, 0.0152, 0.0002), point(a, i % 2 || i === 2 ? e : Math.min(e, 0.0385), 0.0002), 0.0011, 0.0011, 6), 0.17)); }
  shade.push(...g.flatMap((q) => [q, mirror(q.clone())]));
}

/** on the fin: its foot, the SPECTRA pod with the small fin on it, side blades and strips */
function fin(v: AirframeVisual, body: Geo[], plain: Geo[], metal: Geo[], black: Geo[], green: Geo[], glow: Geo[], tray: Geo[], dark: Geo[]): void {
  // its root running far forward along the spine: a sharp ridge that thickens into the fin
  {
    const ridge = curve([[0.95, 0.808], [1.5, 0.842], [2.06, 0.9], [2.3, 0.948], [2.5, 1.003], [2.7, 1.075], [2.9, 1.155], [3.05, 1.2], [3.4, 1.18], [4.2, 1.1], [5.1, 1]]), w = curve([[0.95, 0.004], [1.5, 0.028], [2, 0.055], [2.5, 0.081], [2.8, 0.095], [3.1, 0.1035], [3.6, 0.106], [4, 0.1], [4.6, 0.073], [5.2, 0.036], [5.4, 0.026]]);
    const side = (s: number) => sheet(44, 12, V(s, 0.2, 0), (a, b) => {
      const z = lerp(0.95, 5.3, a), h = ridge(z), y0 = top(Math.min(0.105, w(z)), z) - 0.006, y = lerp(y0, h, 1 - (1 - b) ** 1.5), q = Math.min(1, Math.max(0, (y - y0) / (h - y0)));
      // (ahead of the fin it closes to a rounded ridge; beside it, it runs into the fin's own side)
      const m = Math.min(1, Math.max(0, (z - 2.75) / 0.45)), shut = w(z) * Math.pow(1 - Math.pow(q, 1.7), 0.62), into = finHalf(y, z) - 0.006 * Math.min(1, q * 2) + Math.max(0, w(z) - finHalf(y0, z)) * (1 - q) ** 1.6;
      return V(s * lerp(shut, Math.max(0, into), m * m * (3 - 2 * m)), y, z);
    });
    body.push(side(1), side(-1));
  }
  // the pod: a flat-sided box, its front rounded, its bottom edges cut
  {
    const yb = curve([[5.18, 2.812], [5.3, 2.797], [5.8, 2.812], [6.3, 2.829], [6.6, 2.839], [6.95, 2.851], [7.1, 2.856]]), yt = curve([[5.18, 3.045], [5.3, 3.056], [5.8, 3.074], [6.3, 3.092], [6.6, 3.101], [7, 3.112]]);
    const w = (z: number) => 0.108 * Math.min(1, Math.sqrt(Math.max(0.004, 1 - (1 - Math.min(1, (z - 5.184) / 0.105)) ** 2)));
    const row = (z: number, y1 = yt(z), k = 1): P2[] => { const a = w(z) * k, l = yb(z), c = Math.min(0.012, a * 0.4), b = Math.min(0.034, a * 0.5); return [[a - b, l], [a - 0.003, l + b * 0.75], [a, l + b * 0.95], [a, y1 - c], [a - c * 0.35, y1 - c * 0.35], [a - c, y1], [-a + c, y1], [-a + c * 0.35, y1 - c * 0.35], [-a, y1 - c], [-a, l + b * 0.95], [-a + 0.003, l + b * 0.75], [-a + b, l]]; };
    const zs = [5.184, 5.19, 5.2, 5.215, 5.24, 5.27, 5.3, 5.5, 5.8, 6.1, 6.4, 6.7, 6.985];
    plain.push(tubeOf(zs.map((z): [number, P2[]] => [z, row(z)])));
    plain.push(tubeOf([[6.98, row(6.98, 3.012)], [7.05, row(7.05, 3.013)]]), tubeOf([[6.97, oct(0, 3.062, 0.079, 0.052, 0.006)], [7.075, oct(0, 3.062, 0.079, 0.048, 0.006)]]));
    // its glass end, faceted
    green.push(tubeOf([[7.05, row(7.05, 3.009, 0.97)], [7.085, row(7.05, 3.005, 0.93)], [7.142, row(7.05, 2.995, 0.52)]]), tubeOf([[7.074, oct(0, 3.062, 0.06, 0.03, 0.006)], [7.079, oct(0, 3.062, 0.058, 0.028, 0.006)]]));
    // the steps along its upper edges, the pipe on its back
    for (const s of [1, -1]) plain.push(strip(roundBox(0.03, 0.055, 0.15, 0.004, 1).translate(0.096 * s, 3.073, 6.9)));
    metal.push(rod(V(0.022, 3.106, 6.62), V(0.022, 3.146, 7.05), 0.0135, 0.0135, 12), rod(V(0.022, 3.146, 7.05), V(0.022, 3.147, 7.065), 0.0155, 0.0155, 12));
    // on each side the missile warner's dark eye
    for (const s of [1, -1]) { dark.push(new THREE.SphereGeometry(0.047, 18, 12).scale(0.75, 1, 1).translate(0.111 * s, 2.955, 6.35)); plain.push(lathe([[0.055, 0], [0.053, 0.004], [0.046, 0.004]], 22).rotateY(s > 0 ? Math.PI / 2 : -Math.PI / 2).translate(0.108 * s, 2.955, 6.35)); }
  }
  // the small fin on top of it
  {
    const s = new THREE.Shape();
    s.moveTo(5.74, 3.06);
    s.lineTo(6.02, 3.24);
    s.bezierCurveTo(6.2, 3.36, 6.36, 3.452, 6.52, 3.452);
    s.bezierCurveTo(6.66, 3.452, 6.78, 3.37, 7.032, 3.268);
    s.lineTo(6.975, 3.15);
    s.lineTo(6.9, 3.09);
    s.lineTo(5.74, 3.06);
    plain.push(strip(new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelOffset: -0.012, bevelThickness: 0.009, bevelSegments: 3, curveSegments: 16 }).translate(0, 0, -0.015).rotateY(-Math.PI / 2)));
  }
  // a small blade on either side of the fin
  for (const s of [1, -1]) {
    const y = 2.523, p: P2[] = [[0.03, 5.436], [0.03, 5.725], [0.186, 5.715], [0.196, 5.7], [0.196, 5.475], [0.186, 5.45]], g = new THREE.ExtrudeGeometry(new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x * s, z))), { depth: 0.004, bevelEnabled: true, bevelSize: 0.004, bevelOffset: -0.004, bevelThickness: 0.004, bevelSegments: 2 });
    plain.push(strip(g.rotateX(Math.PI / 2)).translate(0, y + 0.002, 0));
  }
  // the rudder's hinges, and its actuator's small blister at the top
  for (const [y, z] of [[1.667, 5.446], [2.62, 6.05]]) for (const s of [1, -1]) metal.push(strip(roundBox(0.012, 0.03, 0.05, 0.004, 1).rotateX(-0.57).translate(0.055 * s, y, z)));
  for (const s of [1, -1]) body.push(new THREE.SphereGeometry(1, 14, 10).scale(0.012, 0.026, 0.045).rotateX(-0.57).translate(0.063 * s, 2.655, 6.03));
  // the strip along its leading edge, glowing
  {
    const lie = (t0: number, t1: number, wide: number, up: number, s: number) => sheet(8, 2, V(s, 0, 0), (a, b) => { const t = lerp(t0, t1, a), c = (b - 0.5) * wide; const z = 4.53 + t * 0.29 + c * 0.57, y = 2.06 + t * 0.2 - c * 0.82; return V(s * (finHalf(y, z) + up), y, z); });
    for (const s of [1, -1]) { glow.push(lie(0, 1, 0.055, 0.0042, s)); tray.push(lie(-0.07, 1.07, 0.09, 0.002, s)); }
  }
  void black;
  v.addNavLight(V(0, 2.86, 7.146), 'strobe', 0.02);
}
const FIN_LE = curve([[0.6, 2.42], [0.758, 2.44], [1, 2.7], [1.15, 2.942], [1.35, 3.27], [1.6, 3.655], [1.9, 4.085], [2.2, 4.515], [2.5, 4.943]]), FIN_TE = curve([[0.6, 5.87], [0.758, 5.9], [1, 5.985], [1.15, 6.05], [1.35, 6.13], [1.6, 6.25], [1.9, 6.385], [2.2, 6.518], [2.5, 6.654]]);
/** half the fin's thickness (the same section as its mesh: rafale.ts) */
function finHalf(y: number, z: number): number {
  const le = FIN_LE(y), te = FIN_TE(y); if (z <= le) return 0;
  const c = Math.min(1, Math.max(0, (z - le) / (te - le))), u = Math.pow(c, Math.log(0.3) / Math.log(0.36));
  return 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4) * 0.1065 * (te - le) * 0.5;
}

/** round the nozzles: the exhaust beside the fin, the parachute's housing, the block between the engines, the decoy launchers, the shelf's windows */
function tail(hull: THREE.Mesh, body: Geo[], pale: Geo[], steel: Geo[], black: Geo[], shade: Geo[], tray: Geo[]): void {
  // --- the auxiliary engine's exhaust, port side only: a round pipe out of the spine's cheek, cut on a slant, looking aft and outward
  {
    /** the spine's port cheek from low on its side round to its top, `up` off the skin */
    const cheek = (z: number, b: number, up: number): THREE.Vector3 => {
      const y = lerp(0.575, 0.768, 1 - (1 - b) ** 1.35), at = (h: number) => V(-cowlSide(z, h), h, z), p = at(y), d = at(y + 0.003).sub(at(y - 0.003)).normalize();
      return p.add(V(-d.y, d.x, 0).multiplyScalar(up));
    };
    const L = 0.212, zs = [0, 0.2, 0.38, 0.54, 0.68, 0.79, 0.87, 0.93, 0.97, 0.99, 1].map((t) => 2.99 + t * L), bow = (z: number) => 0.0795 * Math.max(0, 1 - Math.min(1, Math.max(0, (z - 2.99) / L)) ** 3) ** 0.46, hi = (z: number) => 0.6775 + bow(z), lo = (z: number) => 0.6775 - bow(z);
    // out of the skin behind its mouth, and the hollow it blows along
    trough(hull, -1, 0.1, [2.83, ...zs], (z) => hi(Math.max(z, 2.99)), (z) => lo(Math.max(z, 2.99)));
    const deep = curve([[2.99, 0.12], [3.07, 0.095], [3.14, 0.05], [3.195, 0]]);
    shade.push(colorize(strip(hollow(-1, zs, hi, lo, cowlSide, (z, b) => deep(z) * Math.pow(Math.max(0, 1 - Math.abs(b * 2 - 1) ** 3), 0.7))), (p, q) => { const k = lerp(0.006, 0.02, Math.min(1, Math.max(0, (p.z - 3.02) / 0.175)) ** 3); q.setRGB(k * 1.12, k, k * 0.9); }));
    // the pipe's cowl swelling out of the spine and ending in a sharp rim
    const E = curve([[2.62, 0.0005], [2.72, 0.016], [2.84, 0.047], [2.92, 0.059], [2.992, 0.062]]), swell = (b: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, b)))), 0.55);
    const rim = (z: number, b: number, less: number) => cheek(z, b, E(z) * swell(b) - less);
    body.push(sheet(12, 24, V(-1, 0.4, 0), (a, b) => rim(lerp(2.62, 2.992, a), b, 0), true));
    black.push(sheet(1, 24, V(0, 0, 1), (a, b) => rim(2.992, b, a * 0.008).setZ(2.9925)));
    // (round it: the outer half under the cowl, the inner one let into the spine where the hollow begins; shut at the end)
    const inner = (b: number): THREE.Vector3 => { const y = lerp(lo(2.99), hi(2.99), b); return V(-(cowlSide(2.99, y) - 0.122 * Math.pow(Math.max(0, 1 - Math.abs(b * 2 - 1) ** 3), 0.7)), y, 0); };
    const loop = (e: number, z: number): THREE.Vector3 => (e < 0.5 ? rim(z, e * 2, 0.008) : inner(2 - e * 2)).setZ(z);
    black.push(sheet(3, 56, V(0, 0, 1), (a, e) => loop(e, lerp(2.86, 2.992, a))), sheet(3, 56, V(0, 0, 1), (a, e) => loop(e, 2.862).lerp(V(-0.19, 0.68, 2.862), a)));
    // (its rim where it is let into the spine)
    shade.push(colorize(strip(tube([...zs.map((z) => V(-cowlSide(z, hi(z)) - 0.001, hi(z), z)), ...zs.slice(0, -1).reverse().map((z) => V(-cowlSide(z, lo(z)) - 0.001, lo(z), z))], 0.006, 60, 8)), (_p, c) => c.setRGB(0.05, 0.046, 0.043)));
    // a drain behind it
    black.push(sheet(8, 8, V(-1, 0, 0), (a, b) => { const e = b * Math.PI * 2, z = 3.25 + Math.cos(e) * a * 0.022, y = 0.632 + Math.sin(e) * a * 0.022; return V(-cowlSide(z, y) - 0.0015, y, z); }));
  }
  // --- the brake parachute's housing: a rounded beam under the rudder, its lower rear end held in a black shell
  {
    const half: P2[] = [[0, 0.402], [0.045, 0.409], [0.09, 0.434], [0.128, 0.486], [0.148, 0.548], [0.154, 0.61], [0.148, 0.672], [0.13, 0.716], [0.098, 0.742], [0.055, 0.752], [0, 0.754]];
    const wide = curve([[5.2, 1.175], [5.433, 1.17], [5.6, 1.11], [5.8, 1.045], [6, 1.01], [6.2, 1]]);
    const row = (z: number, k = 1, dy = 0): P3[] => ring(mirrorHalf(half), new Array(20).fill(2)).map(([x, y]): P3 => [x * k * wide(z), 0.58 + (y - 0.58) * k + dy, z]);
    body.push(strip(skinRings([row(5.43, 1, 0.012), row(5.55, 1, 0.009), row(5.7, 1, 0.005), row(5.85, 1, 0.002), row(6.18, 0.985, -0.003), row(6.21, 0.955, -0.004), row(6.224, 0.87, -0.006), row(6.226, 0.5, -0.008)], true, false, true)));
    // (the shell: a cup from side to side round the bottom, five-sided from the side: its front edge slants forward, its upper edge falls
    // away towards the back, where the cup is longest)
    const A = Math.PI * 0.885, B = Math.PI * 2.115, back = curve([[0.39, 6.345], [0.44, 6.315], [0.52, 6.24], [0.6, 6.185], [0.69, 6.15]]), cup = (k: number) => (a: number, b: number): THREE.Vector3 => {
      const e = lerp(A, B, b), y = 0.6 + Math.sin(e) * 0.21, z0 = lerp(5.885, 6.03, (y - 0.39) / 0.29);
      return V(Math.cos(e) * 0.17 * k, 0.6 + Math.sin(e) * 0.21 * k, lerp(z0, back(y), a));
    };
    black.push(sheet(8, 28, V(0, -1, 0), cup(1)), sheet(8, 28, V(0, 1, 0), cup(0.968)));
    for (const a of [0, 1]) black.push(sheet(1, 28, V(0, 0, a ? 1 : -1), (t, b) => cup(lerp(0.968, 1, t))(a, b)));
  }
  // --- the block between the engines, stepping back from the belly up to the housing
  {
    const gap = (y: number) => Math.max(0.03, 0.5 - Math.sqrt(Math.max(0, 0.452 ** 2 - y * y)));
    const slab2 = (y0: number, y1: number, z0: number, z1: number, inset = 0): Geo => {
      const n = 14, r = Array.from({ length: n + 1 }, (_, i): P2 => { const y = lerp(y0, y1, i / n); return [Math.max(0.02, gap(y) - inset), y]; });
      return strip(new THREE.ExtrudeGeometry(new THREE.Shape([...r, ...r.slice().reverse().map(([x, y]): P2 => [-x, y])].map(([x, y]) => new THREE.Vector2(x, y))), { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0));
    };
    body.push(slab2(-0.42, -0.3, 5.3, 5.402), slab2(-0.308, -0.2, 5.3, 5.682), slab2(-0.212, 0.392, 5.3, 5.862));
    // the bright plates over it, under the housing
    for (const s of [1, -1]) for (const [z0, z1] of [[5.47, 5.6], [5.64, 5.77]]) tray.push(sheet(1, 1, V(s, 1, 0), (a, b) => V(s * lerp(0.12, 0.224, a), lerp(0.448, 0.38, a) - (z0 - 5.47) * 0.1, lerp(z0, z1, b))));
    body.push(...[1, -1].map((s) => sheet(2, 3, V(s, 1, 0), (a, b) => V(s * lerp(0.1, 0.232, a), lerp(0.458, 0.3735, a) - 0.006 - b * 0.03, lerp(5.4, 5.8, b)))));
  }
  // --- beside each nozzle the decoy launchers: a long slim fairing ending in two tubes
  {
    const y = (z: number) => lerp(-0.072, -0.083, (z - 4.7) / 0.85), x = (z: number) => lerp(1.165, 1.127, (z - 4.7) / 0.85);
    body.push(...two2(tubeOf([4.72, 5, 5.2, 5.36, 5.5].map((z, i): [number, P2[]] => [z, oct(x(z), y(z), i === 0 ? 0.03 : 0.039, i === 0 ? 0.05 : 0.073, 0.02)]))));
    pale.push(...two2(tubeOf([[5.375, oct(x(5.375), y(5.375), 0.0405, 0.0745, 0.02)], [5.497, oct(x(5.5), y(5.5), 0.0405, 0.0745, 0.02)]])));
    for (const d of [0.034, -0.034]) steel.push(...two2(lathe([[0.029, 5.49], [0.029, 5.578], [0.0265, 5.592], [0.02, 5.601], [0.01, 5.605], [0.001, 5.606]], 18, x(5.55), y(5.55) + d)));
    // (the dark frame they lie in)
    black.push(...two2(strip(roundBox(0.012, 0.15, 0.118, 0.005, 1).translate(x(5.55) - 0.034, y(5.55), 5.556))));
  }
  // --- low on each side an outlet: a flange on the skin, a neck, a flat oval sleeve looking down and outward
  {
    const P = V(1.06, -0.206, 4.788), d = V(0.62, -0.785, 0).normalize(), n = V(0.785, 0.62, 0).normalize();
    const tube = (k: [number, number, number][], cap = false): Geo => strip(skinRings(k.map(([t, a, b]) => Array.from({ length: 36 }, (_q, i): P3 => { const e = (i / 36) * Math.PI * 2; return [P.x + d.x * t + n.x * Math.sin(e) * b, P.y + d.y * t + n.y * Math.sin(e) * b, P.z - Math.cos(e) * a]; })), true, false, cap));
    body.push(...two2(tube([[-0.06, 0.112, 0.066], [0.008, 0.112, 0.066], [0.013, 0.106, 0.061], [0.014, 0.08, 0.04], [0.032, 0.078, 0.036], [0.034, 0.088, 0.041], [0.092, 0.086, 0.036], [0.094, 0.084, 0.034], [0.092, 0.08, 0.031]])));
    black.push(...two2(tube([[0.0925, 0.0805, 0.0315], [0.045, 0.074, 0.026]], true)));
  }
}
const two2 = (g: Geo): Geo[] => [g, mirror(g.clone())];

/** the two windows in the wing's leading edge, seen from above: (x, z) from one end of the edge round behind to the other */
export const GLASS_W: P2[] = [[1.715, -1.0], [1.712, -0.9], [1.7, -0.765], [1.725, -0.72], [1.805, -0.652], [1.868, -0.77], [1.9, -0.83]], GLASS_NAV: P2[] = [[1.885, -0.85], [1.885, -0.6], [1.893, -0.55], [1.925, -0.512], [2.13, -0.449]];
/** a patch lying on the body's side, \`up\` off it: a rectangle with round corners, l long and w wide, sloping by \`tilt\` */
function patch(s: number, mz: number, my: number, l: number, w: number, r: number, up: number, tilt = 0): Geo {
  // (columns close together at the ends, where the corners turn)
  const u = [0, 0.02, 0.08, 0.18, 0.31, 0.46, 0.64, 0.82, 1].map((k) => k * r), at = [...u.map((d) => d - l / 2), ...Array.from({ length: 7 }, (_, i) => -l / 2 + r + ((l - 2 * r) * (i + 1)) / 8), ...u.map((d) => l / 2 - d).reverse()];
  return sheet(at.length - 1, 6, V(s, 0, 0), (a, b) => {
    const q = at[Math.round(a * (at.length - 1))], d = Math.min(l / 2 - Math.abs(q), r), h = w / 2 - r + Math.sqrt(Math.max(0, r * r - (r - d) ** 2)), y = my + q * tilt + (b * 2 - 1) * h, z = mz + q;
    return V(s * (cowlSide(z, y) + up), y, z);
  });
}

/** the formation strips on the body, the square lamps, and the position lights under glass in the wings' leading edges */
function lights(v: AirframeVisual, o: Parts, glow: Geo[], tray: Geo[], green: Geo[]): void {
  for (const s of [1, -1]) {
    for (const [z0, z1, y0, y1, h] of [[-5.36, -5.03, 0.09, 0.115, 0.062], [4.72, 5.03, 0.257, 0.255, 0.066]]) {
      const mz = (z0 + z1) / 2, my = (y0 + y1) / 2, tilt = (y1 - y0) / (z1 - z0);
      glow.push(patch(s, mz, my, z1 - z0, h, 0.014, 0.0075, tilt));
      tray.push(patch(s, mz, my, z1 - z0 + 0.044, h + 0.04, 0.045, 0.003, tilt));
    }
    tray.push(patch(s, -4.735, 0.236, 0.105, 0.105, 0.014, 0.003));
    green.push(patch(s, -4.735, 0.236, 0.066, 0.066, 0.004, 0.0065));
  }
  // (two pieces of the wing's own leading edge, taken out and put back as glass)
  const le = (x: number) => -0.604 + 1.158 * (x - 2), clear = new THREE.MeshStandardMaterial({ color: 0x33383a, roughness: 0.1, metalness: 0.2, envMapIntensity: 1.5 });
  for (const [i, s] of [[0, 1], [1, -1]] as const) for (const [edge, x0, x1, kind] of [[GLASS_W, 1.715, 1.86, 'w'], [GLASS_NAV, 1.885, 2.09, s < 0 ? 'red' : 'green']] as const) {
    // (inside a point well within; every edge a plane standing upright)
    const mx = (x0 + x1) / 2 - 0.01, mz = le(mx) + 0.05, planes = edge.slice(1).map((q, k) => {
      const p = edge[k], n = V((q[1] - p[1]) * s, 0, -(q[0] - p[0])).normalize();
      if (n.dot(V(mx * s, 0, mz)) > n.dot(V(p[0] * s, 0, p[1]))) n.negate();
      return below(n, n.dot(V(p[0] * s, 0, p[1])));
    });
    const g = cut(o.wings[i].geometry, planes);
    if (!g) continue;
    const lens = kind === 'w' ? clear : new THREE.MeshStandardMaterial({ color: kind === 'red' ? 0x74120e : 0x0c5230, emissive: kind === 'red' ? 0x140201 : 0x010c06, roughness: 0.12, metalness: 0.1, envMapIntensity: 1.4 });
    v.addMesh(g, lens).userData.detail = true;
    if (kind !== 'w') v.addNavLight(V(((x0 + x1) / 2) * s, -0.085, le((x0 + x1) / 2) + 0.022), kind, 0.014);
  }
}

/** a skin through rows of points, faceted, or smooth when asked */
const loft = (rows: P3[][], smooth = false): Geo => {
  const pos: number[] = [], w = rows[0].length;
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < w; j++) {
    const p = rows[i][j], q = rows[i][j + 1], r = rows[i + 1][j], s = rows[i + 1][j + 1];
    pos.push(...p, ...q, ...s, ...p, ...s, ...r);
  }
  let g: Geo = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (smooth) g = mergeVertices(g, 1e-5);
  g.computeVertexNormals();
  return strip(g);
};

/**
 * Under the engines: the hook on its hinge, and what cools and drains them. Both engines are the same, not mirrored: these stand at the
 * same place under each, so they are not symmetrical on the jet.
 */
function belly(v: AirframeVisual, body: Geo[], black: Geo[], shade: Geo[]): void {
  const tone = (g: Geo, k: number, tint: P3 = [0.92, 1, 1.05]): Geo => colorize(g, (_p, c) => c.setRGB(k * tint[0], k * tint[1], k * tint[2]));
  const WARM: P3 = [1.06, 1, 0.9];
  const belt = (p: THREE.Vector3, c: THREE.Color): void => { const k = lerp(0.07, 0.27, Math.min(1, Math.max(0, (under(Math.abs(p.x), p.z) - p.y) / 0.08))); c.setRGB(k * 0.9, k, k * 1.04); };
  // the hook's hinge fairing, a low wedge with two cheeks that hold the pin
  const deep = curve([[3.08, 0.002], [3.25, 0.038], [3.4, 0.075], [3.55, 0.098], [3.64, 0.1]]);
  shade.push(colorize(strip(sheet(10, 10, V(0, -1, 0), (a, b) => { const z = lerp(3.08, 3.53, b), q = a * 2 - 1, x = q * lerp(0.05, 0.08, b); return V(x, under(Math.abs(x), z) + 0.004 - deep(z) * Math.pow(Math.max(0, 1 - q ** 6), 0.5), z); })), belt));
  black.push(sheet(6, 3, V(0, 0, 1), (a, b) => V((a * 2 - 1) * 0.076, lerp(under(0, 3.525) + 0.004, under(0, 3.525) - 0.088, b), 3.525)));
  const y0 = under(0, 3.6);
  for (const s of [1, -1]) {
    shade.push(colorize(plate(0.0725 * s, 0.013, [[3.51, y0 + 0.01], [3.655, y0 + 0.01], [3.655, -0.625], [3.645, -0.645], [3.625, -0.655], [3.51, -0.645]]), belt));
    shade.push(tone(strip(new THREE.CylinderGeometry(0.015, 0.015, 0.016, 6).rotateZ(Math.PI / 2).translate(0.087 * s, -0.607, 3.588)), 0.16, WARM));
  }
  // the hook, lying along the belly: its eye on the pin, a flat arm in two black clamps, the claw that widens behind and the shoe across it
  const arm = curve([[3.588, -0.607], [4.8, -0.543], [4.9, -0.534], [4.96, -0.522], [5, -0.514], [5.035, -0.516], [5.07, -0.545]]);
  const row = (z: number, w: number, h: number): [number, P2[]] => [z, oct(0, arm(z), w, h, Math.min(w, h) * 0.38)];
  const hook = 0.2;
  shade.push(tone(tubeOf([row(3.6, 0.015, 0.02), row(3.66, 0.016, 0.02), row(3.72, 0.021, 0.018), row(4.8, 0.021, 0.015)]), hook, WARM));
  shade.push(tone(tubeOf([row(4.79, 0.0225, 0.0165), row(4.87, 0.036, 0.013), row(4.95, 0.055, 0.012), row(5.01, 0.07, 0.014), row(5.04, 0.076, 0.02), row(5.062, 0.077, 0.03)]), hook, WARM));
  shade.push(tone(new THREE.CylinderGeometry(0.031, 0.031, 0.05, 18).rotateZ(Math.PI / 2).translate(0, -0.607, 3.588), hook * 0.9, WARM), tone(strip(roundBox(0.062, 0.044, 0.018, 0.005, 1).translate(0, arm(3.92), 3.92)), hook * 0.8, WARM));
  shade.push(tone(plate(0, 0.055, [[5.066, -0.5], [5.088, -0.498], [5.092, -0.6], [5.078, -0.618], [5.062, -0.61]]), hook, WARM), tone(strip(roundBox(0.11, 0.05, 0.026, 0.006, 1).translate(0, -0.552, 5.1)), hook * 0.9, WARM));
  black.push(...[4.089, 4.445].map((z) => strip(roundBox(0.056, 0.05, 0.044, 0.01, 2).translate(0, arm(z) + 0.002, z))));
  // the bracket the arm rests in, the jack that pushes it down out of its slot
  for (const s of [1, -1]) body.push(plate(0.034 * s, 0.013, [[4.53, under(0.03, 4.53) + 0.004], [4.65, under(0.03, 4.65) + 0.004], [4.64, -0.553], [4.56, -0.558]]));
  black.push(sheet(16, 1, V(0, -1, 0), (a, b) => { const t = a * Math.PI * 2, x = -0.045 + Math.cos(t) * 0.017 * b, z = 3.77 + Math.sin(t) * 0.06 * b; return V(x, under(Math.abs(x), z) - 0.0015, z); }));
  shade.push(tone(rod(V(-0.045, under(0.045, 3.78) + 0.01, 3.79), V(-0.03, -0.605, 3.69), 0.007, 0.007, 10), 0.4));

  // the cooling scoops, one under each engine: two channels back to back, one open ahead, the other behind, on flanges
  for (const cx of [-0.68, 0.524]) {
    const skin = (x: number, z: number) => under(Math.abs(cx + x), z), W = 0.0825, H = 0.056, C = 0.015;
    /** the channel's outline at z (its foot at zf, its floor at zb), `o` inside the outer face */
    const chan = (zf: number, zb: number, o: number): P3[] => {
      const w = W - o, d = H - o, zAt = (h: number) => lerp(zf, zb, h / H), Y = skin(0, 1.85) - d;
      const pts: P2[] = [[-w, d - C], [-w + C, d], [w - C, d], [w, d - C]];
      const line = pts.map(([x, h]): P3 => [cx + x, Y + d - h, zAt(h)]);
      return [[cx - w, skin(-w, zf) + 0.004, zf], ...line, [cx + w, skin(w, zf) + 0.004, zf]];
    };
    const dim = (p: THREE.Vector3): number => { const h = Math.min(1, Math.max(0, (skin(p.x - cx, p.z) - p.y) / H)); return lerp(0.055, 0.3, h * h); };
    const paintIt = (g: Geo) => colorize(g, (p, c) => { const k = dim(p); c.setRGB(k * 0.82, k, k * 1.12); });
    shade.push(paintIt(loft([chan(1.614, 1.643, 0), chan(1.827, 1.813, 0)])), paintIt(loft([chan(1.833, 1.818, -0.0025), chan(2.088, 2.046, -0.0025)])), paintIt(loft([chan(1.827, 1.813, 0), chan(1.833, 1.818, -0.0025)])));
    // (inside: grey at the mouth, black within a hand's breadth)
    for (const [zf, zb, zi, o] of [[1.614, 1.643, 1.75, 0], [2.088, 2.046, 1.93, -0.0025]]) {
      const inner = loft([chan(zf, zb, o), chan(zf + (zi - zf) * 0.02, zb + (zi - zf) * 0.02, 0.0045), chan(lerp(zf, zi, 0.5), lerp(zb, zi, 0.5), 0.0045), chan(zi, zi, 0.0045)]);
      const roof = loft([0, 0.35, 0.7, 1].map((t): P3[] => [-1, -0.33, 0.33, 1].map((q): P3 => { const z = lerp(zf, zi, t); return [cx + q * W, skin(q * W, z) - 0.002, z]; })));
      shade.push(...[inner, roof].map((g) => colorize(g, (p, c) => { const t = Math.min(1, Math.abs((p.z - zf) / (zi - zf))), k = 0.2 * (1 - t) ** 2 + 0.004; c.setRGB(k * 0.9, k, k * 1.04); })));
      const end = chan(zi, zi, 0.0045);
      black.push(loft([end.slice(0, 3), end.slice(3).reverse()]));
    }
    // the flanges, rounded at their corners
    for (const s of [1, -1]) for (const [z0, z1, w] of [[1.614, 1.83, 0.024], [1.833, 2.088, 0.067]]) {
      const at = (a: number, b: number, d: number): P3 => { const r = 0.02 * Math.max(0, b * w - (w - 0.02)) / 0.02, z = lerp(z0 + r * 0.7, z1 - r * 0.7, a), x = s * (W + w * b); return [cx + x, skin(x, z) - d, z]; };
      const as = [0, 0.25, 0.5, 0.75, 1], bs = [0, 0.35, 0.7, 0.85, 1];
      const edge: P3[][] = [bs.map((b) => at(0, b, 0)), ...as.map((a) => bs.map((b) => at(a, b, 0.006))), bs.map((b) => at(1, b, 0))];
      shade.push(tone(loft(edge), 0.24), tone(loft([as.map((a) => at(a, 1, 0.006)), as.map((a) => at(a, 1, -0.003))]), 0.1));
    }
  }

  // the drains: a short pipe with a collar on a pointed plate...
  for (const [cx, cz] of [[-0.684, 2.565], [0.45, 2.565], [-0.553, 3.012], [0.547, 3.012]]) {
    const y = (x: number, z: number) => under(Math.abs(cx + x), cz + z), y1 = y(0, 0), N = 24;
    const oval = (f: number, d: number): P3[] => Array.from({ length: N + 1 }, (_, i): P3 => { const t = (i / N) * Math.PI * 2; return [cx + Math.sin(t) * 0.02 * f, y1 - d, cz + Math.cos(t) * 0.053 * (f > 1 ? f * 0.96 : f)]; });
    const pipe = [[1.3, -0.004], [1.12, 0.012], [1, 0.022], [0.98, 0.031], [1.22, 0.032], [1.22, 0.036], [1.02, 0.037], [1.02, 0.056]] as P2[];
    for (let i = 0; i + 1 < pipe.length; i++) shade.push(tone(loft([oval(...pipe[i]), oval(...pipe[i + 1])], true), pipe[i][0] === 1.22 && i === 5 ? 0.15 : 0.1));
    shade.push(tone(loft([oval(1.02, 0.056), oval(0.8, 0.0565)], true), 0.2), colorize(loft([oval(0.8, 0.0565), oval(0.76, 0.02)], true), (p, c) => { const k = p.y < y1 - 0.04 ? 0.07 : 0.004; c.setRGB(k, k, k); }));
    black.push(loft([oval(0.76, 0.02), oval(0.01, 0.02)]));
    const plan: P2[] = [[0, -0.1], [0.058, -0.052], [0.058, 0.045], [0.045, 0.074], [0.02, 0.09], [-0.02, 0.09], [-0.045, 0.074], [-0.058, 0.045], [-0.058, -0.052], [0, -0.1]];
    const line = (f: number, d: number) => plan.map(([x, z]): P3 => [cx + x * f, y(x * f, z * f) - d, cz + z * f]);
    shade.push(tone(loft([line(0.05, 0.005), line(0.5, 0.005), line(1, 0.005)]), 0.19), tone(loft([line(1, 0.005), line(1, -0.003)]), 0.08));
  }
  // ...and a wide round one with a raised rim
  for (const [cx, cz] of [[-0.86, 2.46], [0.28, 2.46]]) {
    const circle = (r: number, d: number): P3[] => Array.from({ length: 33 }, (_, i): P3 => { const t = (i / 32) * Math.PI * 2, x = Math.sin(t) * r, z = Math.cos(t) * r; return [cx + x, under(Math.abs(cx + x), cz + z) - d, cz + z]; });
    shade.push(tone(loft([circle(0.077, -0.001), circle(0.069, 0.013)], true), 0.1), tone(loft([circle(0.069, 0.013), circle(0.06, 0.014)], true), 0.16), tone(loft([circle(0.06, 0.014), circle(0.058, 0.001)], true), 0.03));
    black.push(loft([circle(0.0585, 0.004), circle(0.04, 0.004), circle(0.02, 0.004), circle(0.001, 0.004)]));
  }
  v.addNavLight(V(0, under(0, 0.3) - 0.004, 0.3), 'strobe', 0.03);
}
export { JOIN_Z, END_Z };
