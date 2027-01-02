// The X-15's canopy and its landing skids.
//
// The canopy is a metal hood with one flat window on each side: two walls that meet in a V at a thick bar down the middle of the windscreen,
// rounded over behind the pilot and running out into the back. After photographs of the Smithsonian's X-15 (56-6670) from the front and
// both sides; heights and lengths after "X-15 ship 3 on lakebed at Edwards Air Force Base", from straight beside it (both Wikimedia Commons).
//
// The main gear is a pair of steel skids, 3 ft long and 6 in wide (NASA), each on a strut with a drag brace ahead of it, under the tailplanes.
// In flight they lie folded forward along the outside of the body. GUESS: how far out they stand, and the thickness of the struts.

import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { join, mirror, rod, strip, type P2 } from './kit';
import { partMaterials } from './parts';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u); };
/** straight lines through points, rounded a little at each */
const along = (k: P2[]) => (z: number): number => { let i = 1; while (i < k.length - 1 && z > k[i][0]) i++; return mix(k[i - 1][1], k[i][1], ease((z - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))); };

/** the bar of the windscreen: from its foot on the nose up to the crown */
const BAR: [P2, P2] = [[-5.72, 0.55], [-4.86, 0.985]];
const barZ = (y: number) => BAR[0][0] + ((y - BAR[0][1]) / (BAR[1][1] - BAR[0][1])) * (BAR[1][0] - BAR[0][0]);
const crown = along([[-4.86, 1.0], [-4.3, 1.0], [-3.4, 0.945], [-2.4, 0.9], [-1, 0.88]]);
const wide = along([[-5.8, 0.37], [-4.5, 0.37], [-3.5, 0.33], [-2.3, 0.25], [-1, 0.2]]);
const FOOT = 0.38, END = -0.98;
/** how far the two walls open from the bar, and the window in the right one, seen from the side (z, y) */
const OPEN = 0.56;
export const WINDOW: P2[] = [[-5.27, 0.665], [-4.94, 0.875], [-4.62, 0.89], [-4.36, 0.665]];

/** half the hood's width at (y, z) */
export function hoodX(y: number, z: number): number {
  const top = crown(z), h = clamp((y - FOOT) / (top - FOOT)), w = wide(z) * (1 - h ** 3.2) ** (1 / 3.2), v = (z - barZ(y)) * OPEN;
  return v <= 0 || w <= 0 ? 0 : 1 / (w ** -8 + v ** -8) ** (1 / 8);
}
/** how high the hood reaches at z */
const roof = (z: number) => Math.min(crown(z), BAR[0][1] + ((z - BAR[0][0]) / (BAR[1][0] - BAR[0][0])) * (BAR[1][1] - BAR[0][1]));

type V6 = number[];
/** what of a polygon lies on the inner side (`s` 1) or the outer side (-1) of the window's edge a-b */
function half(p: V6[], a: P2, b: P2, s: number): V6[] {
  const d = (q: V6) => s * ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[2] - a[0])), out: V6[] = [];
  p.forEach((q, i) => {
    const r = p[(i + 1) % p.length], dq = d(q), dr = d(r);
    if (dq <= 0) out.push(q);
    if ((dq < 0 && dr > 0) || (dq > 0 && dr < 0)) out.push(q.map((x, k) => mix(x, r[k], dq / (dq - dr))));
  });
  return out;
}

/** the hood's metal and its glass, both sides */
export function hood(): { skin: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const zs: number[] = [], M = 34;
  for (let z = BAR[0][0] + 0.004; z < -4.2; z += 0.035) zs.push(z);
  for (let i = 0; i <= 24; i++) zs.push(mix(-4.2, END, i / 24));
  const pos: number[] = [], idx: number[] = [];
  for (const z of zs) for (let j = 0; j <= M; j++) { const u = j / M, y = mix(FOOT, roof(z), 1 - (1 - u) ** 1.7); pos.push(j === M ? 0 : hoodX(y, z), y, z); }
  for (let i = 0; i + 1 < zs.length; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.getAttribute('normal') as THREE.BufferAttribute, v = new THREE.Vector3();
  // (no ridge along the top: only the bar's line in front has one)
  for (let i = 0; i < zs.length; i++) if (zs[i] > BAR[1][0]) { const k = i * (M + 1) + M; v.set(0, n.getY(k), n.getZ(k)).normalize(); n.setXYZ(k, v.x, v.y, v.z); }
  const lists: [number[], number[]] = [[], []];
  const put = (k: 0 | 1, p: V6[]) => { for (let i = 1; i + 1 < p.length; i++) for (const q of [p[0], p[i], p[i + 1]]) lists[k].push(...q); };
  for (let t = 0; t < idx.length; t += 3) {
    let rest: V6[] = [0, 1, 2].map((k) => { const i = idx[t + k]; return [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], n.getX(i), n.getY(i), n.getZ(i)]; });
    for (let e = 0; e < WINDOW.length && rest.length; e++) {
      const a = WINDOW[e], b = WINDOW[(e + 1) % WINDOW.length];
      put(0, half(rest, a, b, -1));
      rest = half(rest, a, b, 1);
    }
    put(1, rest);
  }
  const [skin, glass] = lists.map((l) => {
    const o = new THREE.BufferGeometry(), c = l.length / 6, p = new Float32Array(c * 3), m = new Float32Array(c * 3);
    for (let i = 0; i < c; i++) for (let k = 0; k < 3; k++) { p[i * 3 + k] = l[i * 6 + k]; m[i * 3 + k] = l[i * 6 + 3 + k]; }
    o.setAttribute('position', new THREE.BufferAttribute(p, 3));
    o.setAttribute('normal', new THREE.BufferAttribute(m, 3));
    o.setIndex(Array.from({ length: c }, (_, i) => i));
    return join([o, mirror(o)]);
  });
  return { skin, glass };
}

/** the bar down the windscreen, and the metal edge round each window */
export function hoodTrim(): { bar: THREE.BufferGeometry; edge: THREE.BufferGeometry } {
  const P = (y: number, z: number, s: number) => new THREE.Vector3(s * (hoodX(y, z) + 0.001), y, z), edge: THREE.BufferGeometry[] = [], bar: THREE.BufferGeometry[] = [];
  const line = (p: THREE.Vector3[], r: number) => strip(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p, false, 'centripetal'), p.length * 3, r, 8, false));
  for (const s of [1, -1]) WINDOW.forEach((a, e) => { const b = WINDOW[(e + 1) % WINDOW.length]; edge.push(line(Array.from({ length: 7 }, (_, i) => P(mix(a[1], b[1], i / 6), mix(a[0], b[0], i / 6), s)), 0.0075)); });
  bar.push(line([[0.5, -5.8], [BAR[0][1] - 0.004, BAR[0][0]], [0.77, barZ(0.77)], [BAR[1][1] - 0.012, BAR[1][0] + 0.03], [0.972, -4.6]].map(([y, z]) => new THREE.Vector3(0, y, z)), 0.021));
  return { bar: join(bar), edge: join(edge) };
}

/** the two skids, each on its strut; they turn level as the strut folds forward, and stay in sight against the body */
const HINGE: readonly [number, number, number] = [0.72, -0.5, 6.1], PIN: readonly [number, number, number] = [0.9, -1.205, 6.45], FOLD = 117;
export const SKID = { len: 0.914, wide: 0.152, bottom: -1.25 };
export function buildSkids(v: AirframeVisual): void {
  const pm = partMaterials(), X = new THREE.Vector3(1, 0, 0);
  const steel = new THREE.MeshStandardMaterial({ color: 0x55585a, roughness: 0.45, metalness: 0.6 });
  for (const s of [1, -1]) {
    const V = (p: readonly [number, number, number]) => new THREE.Vector3(p[0] * s, p[1], p[2]), hinge = V(HINGE), pin = V(PIN);
    // the strut: a flat forging, wider at its head, and the fork round the skid's pin
    const head = hinge.clone().add(new THREE.Vector3(0, 0.05, -0.01)), q = hinge.clone().lerp(pin, 0.35);
    const strut = new THREE.Mesh(join([rod(head, q, 0.05, 0.05, 12), rod(q, pin, 0.036, 0.036, 12), rod(hinge.clone().add(new THREE.Vector3(-0.09, 0, 0)), hinge.clone().add(new THREE.Vector3(0.05, 0, 0)), 0.062, 0.062, 14),
      rod(pin.clone().add(new THREE.Vector3(-0.07, 0, 0)), pin.clone().add(new THREE.Vector3(0.07, 0, 0)), 0.026, 0.026, 12)].map((g) => strip(g))), steel);
    // the drag brace, from ahead of it on the body down to the pin: it slides into itself as the strut folds
    const brace = new THREE.Mesh(strip(new THREE.CylinderGeometry(0.02, 0.026, 1, 10).translate(0, 0.5, 0)), steel);
    const leg = v.addGearLeg([strut], hinge, X, FOLD, [], false);
    brace.userData.rodAt = pin.clone().sub(hinge).add(new THREE.Vector3(-0.03 * s, 0.03, 0)).toArray();
    brace.userData.rodTo = [0.66 * s, -0.5, 5.35];
    leg.pivot.add(brace);
    // the skid: a long steel runner with a turned-up nose and two ribs on its back
    const L = SKID.len, w = SKID.wide / 2, y = SKID.bottom - PIN[1], side = new THREE.Shape([[-0.5 * L, 0.05], [-0.47 * L, 0.018], [-0.4 * L, 0], [0.5 * L, 0], [0.5 * L, 0.016], [-0.4 * L, 0.018], [-0.46 * L, 0.034], [-0.49 * L, 0.06]].map(([a, b]) => new THREE.Vector2(-a, b)));
    const plate = new THREE.ExtrudeGeometry(side, { depth: w * 2, bevelEnabled: false }).translate(0, y, -w).rotateY(Math.PI / 2);
    const rib = (x: number) => new THREE.ExtrudeGeometry(new THREE.Shape([[-0.3, 0], [0.3, 0], [0.06, 0.055], [-0.06, 0.055]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.014, bevelEnabled: false }).translate(0, y + 0.014, -0.007).rotateY(Math.PI / 2).translate(x, 0, 0);
    const skid = new THREE.Mesh(join([plate, rib(0.045), rib(-0.045)].map((g) => strip(g))), pm.darkMetal);
    const foot = v.addGearLeg([skid], new THREE.Vector3(), X, -FOLD, [], false);
    foot.pivot.position.copy(pin).sub(hinge);
    leg.pivot.add(foot.pivot);
    leg.outside = foot.outside = true;
    for (const m of [strut, brace, skid]) { m.castShadow = true; m.receiveShadow = true; }
  }
}
