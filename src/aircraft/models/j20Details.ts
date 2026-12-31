// The J-20A's small parts: the faceted glass under the nose with the infra-red and laser eyes in it, the missile warners' panes, two probes, the short
// strips that glow for flying in formation (two a side on the nose, two on each fin), the fairings over the flaps' hinges, the long capsule and the
// low box behind the weapon bay, the lamps.
//
// Placed on photographs of the jets at Zhuhai in 2026 and on "J-20 fighter (44040541250) (cropped).jpg" (Wikimedia Commons), each through its own camera.
// GUESS: how deep the fairings are, what the belly's capsule and box hold, and where the belly's beacon sits.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, mirror, rod, strip, tube } from './kit';
import { partMaterials } from './parts';
import { decal } from './f35aDetails';
import { creased, finDepth, finPoint, flapHinge, lowY, sheet, skinX, upY, wingAt } from './j20Shape';

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** the hinge fairings under a wing: the middle at the front and at the rear end, half the width, from where to where, how deep and where deepest */
const FAIRINGS = [
  { x0: 2.76, x1: 2.98, w: 0.155, z0: 5.5, z1: 6.8, d: 0.125, at: 5.98 },
  { x0: 5.06, x1: 5.24, w: 0.17, z0: 5.03, z1: 6.28, d: 0.115, at: 5.52 },
] as const;
/** a hinge fairing, right side: the part ahead of the hinge, fixed to the wing, or the one behind it, which goes with the flap */
export function fairing(k: 0 | 1, rear: boolean): Geo {
  const f = FAIRINGS[k], mid = (z: number) => mix(f.x0, f.x1, (z - f.z0) / (f.z1 - f.z0)), hx = mid(flapHinge(f.x1)), cut = flapHinge(hx) + (rear ? 0.047 : 0.034), [a, b] = rear ? [cut, f.z1] : [f.z0, cut], n = 26, m = 20;
  const row = (z: number, flat: boolean): P3[] => {
    const t = z < f.at ? (f.at - z) / (f.at - f.z0) : (z - f.at) / (f.z1 - f.at), w = f.w * Math.max(0.004, 1 - t ** 1.75), d = f.d * (1 - t * t) ** 1.2, c = mid(z);
    return range(m + 1, (i): P3 => { const u = (2 * i) / m - 1, x = c + u * w, q = z + flapHinge(x) - flapHinge(c); return [x, wingAt(x, q)[0] + 0.004 - (flat ? 0 : (d + 0.004) * (1 - u * u) ** 0.85), q]; });
  };
  const rows = range(n + 1, (i) => row(mix(a, b, i / n), false));
  if (rear) rows.unshift(row(a, true));
  else rows.push(row(b, true));
  return creased(strip(sheet(rows)));
}

/** the glass under the nose: its corners, right half */
const EYES: Record<string, P3> = { front: [0, -0.553, -9.4], side: [0.212, -0.585, -9.04], back: [0.2, -0.638, -8.72], heel: [0.09, -0.678, -8.53], toe: [0, -0.822, -8.915], low: [0.078, -0.822, -8.895], last: [0.07, -0.822, -8.79] };
function eyes(): { frame: Geo; panes: [Geo, Geo, Geo] } {
  const e = EYES, flip = ([x, y, z]: P3): P3 => [-x, y, z], up = ([x, y, z]: P3): P3 => [x, y + 0.03, z];
  const poly = (p: P3[]): Geo => { const g = new THREE.BufferGeometry(), v: number[] = []; for (let i = 1; i + 1 < p.length; i++) v.push(...p[0], ...p[i], ...p[i + 1]); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g; };
  // (each face drawn in, and set a hair proud of the frame)
  const inset = (p: P3[], d: number): P3[] => {
    const q = p.map((a) => V(...a)), n = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0])).normalize();
    return q.map((a, i): P3 => { const u = q[(i + 1) % q.length].clone().sub(a).normalize(), w = q[(i + q.length - 1) % q.length].clone().sub(a).normalize(), s = Math.max(0.2, u.clone().cross(w).length()), r = a.clone().add(u.add(w).multiplyScalar(d / s)).addScaledVector(n, 0.0018); return [r.x, r.y, r.z]; });
  };
  const faces: P3[][] = [[e.front, e.side, e.low, e.toe], [e.side, e.back, e.low], [e.back, e.heel, e.last, e.low]], turn = (p: P3[]) => p.map(flip).reverse();
  // (seen from outside: the corners run the way the light falls on them)
  const out = faces.map((p) => { const [a, b, c] = p.map((q) => V(...q)), n = b.clone().sub(a).cross(c.clone().sub(a)); return n.dot(a.clone().sub(V(0, -0.6, -8.95))) > 0 ? p : p.slice().reverse(); });
  const rim = [e.front, e.side, e.back, e.heel, flip(e.heel), flip(e.back), flip(e.side)];
  const frame = join([...out, ...out.map(turn), [e.heel, flip(e.heel), flip(e.last), e.last], [e.toe, e.low, e.last, flip(e.last), flip(e.low)]].map(poly).concat(strip(sheet([[...rim, rim[0]].map(up), [...rim, rim[0]]], true))));
  return { frame, panes: out.map((p) => join([poly(inset(p, 0.011)), poly(inset(turn(p), 0.011))])) as [Geo, Geo, Geo] };
}

export function buildDetailsJ20(v: AirframeVisual, skin: (g: Geo) => void): void {
  const pm = partMaterials(), body: Geo[] = [], metal: Geo[] = [], glow: Geo[] = [], tray: Geo[] = [], red: Geo[] = [], green: Geo[] = [], white: Geo[] = [], dark: Geo[] = [], amber: Geo[] = [], plate: Geo[] = [];
  const add = (g: Geo[], m: THREE.Material) => { v.addMesh(join(g.map((q) => strip(q))), m, v.body, false).userData.detail = true; };
  const glass = (c: number, e = 0, metalness = 0.05) => new THREE.MeshStandardMaterial({ color: c, emissive: e, roughness: 0.14, metalness });
  for (const k of [0, 1] as const) { const g = fairing(k, false); body.push(g, mirror(g)); }

  // --- the eyes under the nose: panes that mirror the sky in teal and amber, in a thin dark frame
  {
    const g = eyes();
    dark.push(g.frame);
    for (const [q, c] of [[g.panes[0], 0x5cc0be], [g.panes[1], 0x4fa79f], [g.panes[2], 0x8a7a62]] as const) v.addMesh(strip(q), Object.assign(glass(c, 0, 0.3), { envMapIntensity: 1.5 }), v.body, false).userData.detail = true;
  }

  // --- behind the weapon bay: a long capsule on the left, on the right a low box with two dark panes
  {
    const y = (x: number, z: number) => lowY(Math.abs(x), z) + 0.004, L = 0.31, W = 0.085, cz = 1.99;
    body.push(creased(sheet(range(27, (i) => { const t = -1 + (2 * i) / 26, z = cz + t * L, e = Math.min(1, (1 - Math.abs(t)) * (L / 0.12)), k = Math.sqrt(Math.max(0, 1 - (1 - e) ** 2)); return range(17, (j): P3 => { const a = (j / 16) * Math.PI, x = -0.66 - Math.cos(a) * W * Math.max(0.03, k); return [x, y(x, z) - Math.sin(a) ** 0.8 * 0.08 * k, z]; }); }))));
    const z0 = 1.7, z1 = 2.27, w = 0.1, h = 0.028, at = (x: number, z: number, d: number): P3 => [0.87 + x, y(0.87 + x, z) - d, z];
    body.push(creased(sheet([[z0, 1, 0], [z0 + 0.06, 0.86, h], [z1 - 0.06, 0.86, h], [z1, 1, 0]].map(([z, k, d]) => [at(-w, z, 0), at(-w * k, z, d), at(w * k, z, d), at(w, z, 0)])), 20));
    for (const z of [1.86, 2.11]) dark.push(decal([[0, z - 0.085], [0.07, z], [0, z + 0.085], [-0.07, z]], (a, b) => V(...at(a, b, h)), V(0, -1, 0), 0.002, 2));
  }

  for (const s of [1, -1] as const) {
    const side = (z: number, y: number) => V(s * skinX(y, z), y, z), up = (z: number, h: number) => { const p = finPoint(h, finDepth(h, z))[1]; return V(s * p[0], p[1], p[2]); };
    // --- the probes: straight out of the skin, then forward
    {
      const x = skinX(-0.25, -8.26), P = (d: number, y: number, z: number) => V(s * (x + d), y, z);
      metal.push(tube([P(-0.03, -0.25, -8.23), P(0.03, -0.252, -8.25), P(0.056, -0.253, -8.29), P(0.06, -0.254, -8.34)], 0.01, 18, 10), rod(P(0.06, -0.254, -8.34), P(0.062, -0.256, -8.48), 0.01, 0.004, 12));
    }
    // --- the missile warner's pane behind the radome, and the one low behind it
    amber.push(decal([[-9.33, -0.09], [-9.2, -0.185], [-9.19, -0.3], [-9.265, -0.295]], side, V(s, -0.3, 0), 0.0045, 6));
    plate.push(decal([[-9.075, -0.175], [-8.565, -0.245], [-8.575, -0.325], [-9.045, -0.25]], side, V(s, -0.3, 0), 0.003, 8));
    // --- formation strips: two short ones under the nose's edge, two up each fin
    for (const [g, d, h] of [[glow, 0, 0.006], [tray, 0.007, 0.003]] as const) {
      for (const [a, b] of [[-7.965, -7.735], [-7.605, -7.385]]) { const y = (z: number) => 0.105 + (z + 7.965) * 0.075; g.push(decal([[a - d, y(a) - 0.017 - d], [b + d, y(b) - 0.017 - d], [b + d, y(b) + 0.017 + d], [a - d, y(a) + 0.017 + d]], side, V(s, -0.3, 0), h, 6)); }
      for (const [y0, y1] of [[1.605, 1.885], [1.9, 2.18]]) { const z = (y: number) => 7.405 + (y - 1.605) * 1.1; g.push(decal([[z(y0) - d, y0 - d], [z(y0) + 0.055 + d, y0 - d * 1.5], [z(y1) + 0.055 + d, y1 + d], [z(y1) - d, y1 + d * 1.5]], up, V(s, -0.5, 0), h, 6)); }
    }
    // --- the lamps at the wingtips' front corners, above and below: red on the left, green on the right; a white one on each boom
    const lamp: P2[] = range(12, (i): P2 => [5.9 + 0.045 * Math.cos((i / 6) * Math.PI), 5.34 + 0.06 * Math.sin((i / 6) * Math.PI)]);
    for (const [k, n] of [[1, 1], [0, -1]] as const) { (s < 0 ? red : green).push(decal(lamp, (a, b) => V(s * a, wingAt(a, b)[k], b), V(0, n, 0), 0.004, 2)); v.addNavLight(V(s * 5.9, wingAt(5.9, 5.34)[k] - n * 0.004, 5.34), s < 0 ? 'red' : 'green', 0.017); }
    const b = V(s * 2.05, upY(2.05, 9.05), 9.05);
    white.push(decal([[2.02, 9.0], [2.08, 9.0], [2.08, 9.1], [2.02, 9.1]], (x, z) => V(s * x, upY(x, z), z), V(0, 1, 0), 0.004, 2));
    v.addNavLight(b, 'strobe', 0.018);
  }
  // --- the beacon on the belly
  white.push(decal([[-0.045, 2.6], [0, 2.53], [0.045, 2.6], [0, 2.67]], (a, b) => V(a, lowY(Math.abs(a), b), b), V(0, -1, 0), 0.004, 3));
  v.addNavLight(V(0, lowY(0, 2.6) - 0.002, 2.6), 'strobe', 0.02);

  skin(join(body.map((g) => strip(g))));
  add(metal, new THREE.MeshStandardMaterial({ color: 0xa9acab, roughness: 0.34, metalness: 0.7 }));
  add(tray, new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.6 }));
  add(dark, glass(0x15191d));
  add(plate, new THREE.MeshStandardMaterial({ color: 0x4c535a, roughness: 0.45, metalness: 0.1 }));
  add(amber, glass(0xb3a066, 0, 0.3));
  add(glow, pm.formation);
  add(red, glass(0x6a1a14, 0x120202));
  add(green, glass(0x145a38, 0x020f07));
  add(white, glass(0xcfd2cc, 0x181814));
}
