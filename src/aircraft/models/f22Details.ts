// The F-22A's few parts that stand off its skin: the fairings over the flaps' hinges under the wings, two air-data probes under the nose's
// edge, a blade aerial on the belly, the lamps in the wingtips and on the back, and the strips that glow for flying in formation.
//
// Placed on the maker's three-view drawing and on photographs on Wikimedia Commons ("F22 Raptor underside (4811699982).jpg", "Lockheed-Martin
// F-22A-30-LM Raptor 05-099 BelowNose Dawn SNF 04April2014 (14399772149).jpg", "F-22 Rolling (52091176718).jpg").
// GUESS: the probes' and the aerial's own sizes, and where the belly's beacon sits.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, mirror, rod, strip, tube } from './kit';
import { blade, partMaterials } from './parts';
import { decal } from './f35aDetails';
import { aileronHinge, creased, finDepth, finPoint, flapHinge, sheet, skinX, skinY, wingAt } from './f22Shape';

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** the hinge fairings under a wing: the middle, half the width, from where to where, how deep and where deepest, whose hinge they cover */
const FAIRINGS = [
  { x: 2.27, w: 0.19, z0: 4.36, z1: 5.68, d: 0.117, at: 5.02, hinge: flapHinge },
  { x: 5.04, w: 0.21, z0: 3.6, z1: 5.3, d: 0.097, at: 4.7, hinge: aileronHinge },
] as const;
/**
 * a hinge fairing, right side: the part ahead of the hinge, fixed to the wing, or the one behind it, which goes with the flap. Its rows run
 * along the hinge, so that the cut between the two does as well.
 */
export function fairing(k: 0 | 1, rear: boolean): Geo {
  const f = FAIRINGS[k], cut = f.hinge(f.x) + (rear ? 0.057 : 0.05), [a, b] = rear ? [cut, f.z1] : [f.z0, cut], n = 26, m = 20;
  const row = (z: number, flat: boolean): P3[] => {
    const t = z < f.at ? (f.at - z) / (f.at - f.z0) : (z - f.at) / (f.z1 - f.at), w = f.w * Math.max(0.004, 1 - t ** 1.7), d = f.d * (1 - t * t) ** 1.25;
    return range(m + 1, (i): P3 => { const u = (2 * i) / m - 1, x = f.x + u * w, q = z + f.hinge(x) - f.hinge(f.x); return [x, wingAt(x, q)[0] + 0.004 - (flat ? 0 : (d + 0.004) * (1 - u * u) ** 0.9), q]; });
  };
  const rows = range(n + 1, (i) => row(a + ((b - a) * i) / n, false));
  if (rear) rows.unshift(row(a, true));
  else rows.push(row(b, true));
  return creased(strip(sheet(rows)));
}

export function buildDetailsF22(v: AirframeVisual, skin: (g: Geo) => void): void {
  const pm = partMaterials(), body: Geo[] = [], metal: Geo[] = [], glow: Geo[] = [], tray: Geo[] = [], red: Geo[] = [], green: Geo[] = [], white: Geo[] = [];
  const add = (g: Geo[], m: THREE.Material) => { v.addMesh(join(g.map((q) => strip(q))), m, v.body, false).userData.detail = true; };
  for (const k of [0, 1] as const) { const g = fairing(k, false); body.push(g, mirror(g)); }
  body.push(blade(V(-0.21, skinY(0.21, 2.0, false) + 0.01, 2.0), 0.15, 0.21, V(0, -1, 0)));

  for (const s of [1, -1] as const) {
    // --- the probes: a short arm out of the skin, bent forward
    const x = skinX(-0.4, -7.75), P = (d: number, y: number, z: number) => V(s * (x + d), y, z);
    metal.push(tube([P(-0.03, -0.39, -7.72), P(0.045, -0.415, -7.735), P(0.078, -0.425, -7.76), P(0.087, -0.428, -7.81)], 0.0105, 18, 10), rod(P(0.087, -0.428, -7.81), P(0.09, -0.429, -7.925), 0.0105, 0.0055, 12));

    // --- formation strips: one low on each side of the nose, one up each fin
    const side = (z: number, y: number) => V(s * skinX(y, z), y, z), up = (z: number, h: number) => { const p = finPoint(h, finDepth(h, z))[1]; return V(s * p[0], p[1], p[2]); };
    const le = (h: number) => 4.0 + 0.4484 * h;
    for (const [g, d, h] of [[glow, 0, 0.007], [tray, 0.008, 0.003]] as const) {
      g.push(decal([[-5.6 - d, -0.29 - d], [-5.31 + d, -0.29 - d], [-5.31 + d, -0.245 + d], [-5.6 - d, -0.245 + d]], side, V(s, -0.5, 0), h, 6));
      g.push(decal([[le(2.05) - d, 2.05 - d], [le(2.05) + 0.055 + d, 2.05 - d], [le(2.85) + 0.055 + d, 2.85 + d], [le(2.85) - d, 2.85 + d]], up, V(s, -0.5, 0), h, 6));
    }

    // --- the lamps in the wingtips, above and below: red on the left, green on the right
    const lamp: P2[] = [[6.35, 3.74], [6.46, 3.83], [6.46, 4.02], [6.35, 3.93]];
    for (const [k, n] of [[1, 1], [0, -1]] as const) (s < 0 ? red : green).push(decal(lamp, (a, b) => V(s * a, wingAt(a, b)[k], b), V(0, n, 0), 0.004, 3));
    v.addNavLight(V(s * 6.405, wingAt(6.405, 3.88)[1] - 0.004, 3.88), s < 0 ? 'red' : 'green', 0.017);
    v.addNavLight(V(s * 6.405, wingAt(6.405, 3.88)[0] + 0.004, 3.88), s < 0 ? 'red' : 'green', 0.017);
  }
  // --- the beacons: on the back behind the canopy, on the belly behind the bays
  for (const [z, up] of [[-2.65, true], [2.28, false]] as const) {
    white.push(decal([[-0.045, z], [0, z - 0.07], [0.045, z], [0, z + 0.07]], (a, b) => V(a, skinY(a, b, up), b), V(0, up ? 1 : -1, 0), 0.004, 3));
    v.addNavLight(V(0, skinY(0, z, up) + (up ? 0.002 : -0.002), z), 'strobe', 0.02);
  }

  skin(join(body.map((g) => strip(g))));
  const glass = (c: number, e: number) => new THREE.MeshStandardMaterial({ color: c, emissive: e, roughness: 0.18, metalness: 0.05 });
  add(metal, new THREE.MeshStandardMaterial({ color: 0x8f918e, roughness: 0.38, metalness: 0.7 }));
  add(tray, new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.6 }));
  add(glow, pm.formation);
  add(red, glass(0x6a1a14, 0x120202));
  add(green, glass(0x145a38, 0x020f07));
  add(white, glass(0xcfd2cc, 0x181814));
}
