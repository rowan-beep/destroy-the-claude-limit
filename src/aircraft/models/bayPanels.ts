// Weapon bays drawn on the skin: a door that lies on it and the bay's shaded inside behind it (the J-20 and the Su-57).

import * as THREE from 'three';
import { P2 } from './kit';
import { DEG } from '../../core/constants';

let _bayMat: THREE.MeshStandardMaterial | null = null;
/** the bay interior: dark primer, launch rails and ribs in shadow */
export function bayInteriorMaterial(): THREE.MeshStandardMaterial {
  if (!_bayMat) _bayMat = new THREE.MeshStandardMaterial({ color: '#34393e', roughness: 0.85, metalness: 0.1, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return _bayMat;
}

/**
 * A panel lying on the skin between two points of each cross-section:
 * `edge(z)` gives its two edges in (x, y); it sits `out` outside the skin and
 * is `thick` deep (0 = a single outward-facing surface).
 */
export function skinPanel(z0: number, z1: number, edge: (z: number) => [P2, P2], out: number, thick: number, nz = 18, shade?: (u: number, v: number) => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const ring: { o: THREE.Vector3[]; i: THREE.Vector3[]; c: THREE.Vector3 }[] = [];
  const NU = shade ? 12 : 1;
  for (let k = 0; k <= nz; k++) {
    const z = z0 + ((z1 - z0) * k) / nz;
    const [a, b] = edge(z);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy) || 1;
    let nx = dy / L, ny = -dx / L;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (nx * mx + ny * (my + 0.05) < 0) (nx = -nx), (ny = -ny);
    const o: THREE.Vector3[] = [], i: THREE.Vector3[] = [];
    for (let u = 0; u <= NU; u++) {
      const x = a[0] + (dx * u) / NU, y = a[1] + (dy * u) / NU;
      o.push(new THREE.Vector3(x + nx * out, y + ny * out, z));
      i.push(new THREE.Vector3(x + nx * (out - thick), y + ny * (out - thick), z));
    }
    // a point inside the panel: every face is wound to point away from it
    const c = new THREE.Vector3(mx + nx * (out - Math.max(thick, 0.02) / 2), my + ny * (out - Math.max(thick, 0.02) / 2), z);
    ring.push({ o, i, c });
  }
  const centre = ring[nz >> 1].c;
  const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _f = new THREE.Vector3();
  const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, c: number, ref: THREE.Vector3) => {
    _f.crossVectors(_e1.subVectors(q, p), _e2.subVectors(r, p));
    const cen = _e1.copy(p).add(q).add(r).multiplyScalar(1 / 3).sub(ref);
    if (_f.dot(cen) < 0) [q, r] = [r, q];
    pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
    for (let n = 0; n < 3; n++) col.push(c, c, c);
  };
  let ref = centre;
  const quad = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, t: THREE.Vector3, c = 1) => {
    tri(p, q, r, c, ref);
    tri(p, r, t, c, ref);
  };
  for (let k = 0; k < nz; k++) {
    const A = ring[k], B = ring[k + 1];
    ref = _f.clone().addVectors(A.c, B.c).multiplyScalar(0.5);
    for (let u = 0; u < NU; u++) {
      const c = shade ? shade((u + 0.5) / NU, (k + 0.5) / nz) : 1;
      quad(A.o[u], B.o[u], B.o[u + 1], A.o[u + 1], c);
      if (thick > 0) quad(A.i[u], A.i[u + 1], B.i[u + 1], B.i[u], c * 0.85);
    }
    if (thick > 0) {
      quad(A.o[0], A.i[0], B.i[0], B.o[0], 0.8);
      quad(A.o[NU], B.o[NU], B.i[NU], A.i[NU], 0.8);
    }
  }
  ref = centre;
  if (thick > 0) for (const R of [ring[0], ring[nz]]) for (let u = 0; u < NU; u++) quad(R.o[u], R.i[u], R.i[u + 1], R.o[u + 1], 0.8);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Rotation sign about `axis` (through `hinge`) that swings `p` outward along `n`. */
export function swingSign(p: THREE.Vector3, hinge: THREE.Vector3, axis: THREE.Vector3, n: THREE.Vector3, deg: number): number {
  const r = p.clone().sub(hinge).applyAxisAngle(axis, deg * DEG).add(hinge);
  return r.clone().sub(p).dot(n) >= 0 ? 1 : -1;
}
