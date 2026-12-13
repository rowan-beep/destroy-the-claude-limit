// Santa's reindeer team for the Christmas sleigh: nine animals (Rudolph in
// front, then four pairs). Each animal is one continuous skinned body from
// reindeerAnatomy.ts (the gait rig's pivots are its bones), dressed with a
// harness fitted to the body's surface, bells, ribbons, lights, traces and
// reins. All animals face -z; the origin is the hitch point. The anatomy and
// harness geometry are shared by all nine animals (each has its own skeleton
// and antlers); update() only sets rotations/positions and never allocates.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { poseReindeer } from './gait';
import { createReindeerKit, buildReindeer, REST, type ReindeerAnatomy } from './reindeerAnatomy';

type RGB = [number, number, number];

function paint<T extends THREE.BufferGeometry>(g: T, c: RGB): T {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

export interface LegRig { shoulder: THREE.Object3D; elbow: THREE.Object3D; wrist: THREE.Object3D; hoof: THREE.Object3D }
export interface ReindeerRig {
  /** frontLeft, frontRight, hindLeft, hindRight; front: shoulder = elbow, elbow = carpus, wrist = fetlock, hoof = coffin;
   *  hind: shoulder = hip, elbow = stifle, wrist = hock, hoof = fetlock */
  legs: [LegRig, LegRig, LegRig, LegRig];
  body: THREE.Object3D; neck: THREE.Object3D; head: THREE.Object3D;
  jaw?: THREE.Object3D; earL?: THREE.Object3D; earR?: THREE.Object3D;
  antlers?: THREE.Object3D; tail?: THREE.Object3D; bells?: THREE.Object3D[];
}

export interface ReindeerTeam {
  group: THREE.Group;
  /** one rig per animal (9, Rudolph first) exposing the joint pivots */
  rigs: ReindeerRig[];
  noseMaterial: THREE.MeshStandardMaterial;
  nosePos: THREE.Vector3;
  update(time: number, speed: number, boost: number): void;
  dispose(): void;
}

interface Animal {
  an: ReindeerAnatomy;
  root: THREE.Group;
  body: THREE.Object3D;
  neck: THREE.Object3D;
  head: THREE.Object3D;
  rig: ReindeerRig;
  off: number;
  x: number; z: number;
  tail: THREE.Object3D;
  rudolph: boolean;
  blink: number;
  nostrils: THREE.Mesh[];
  bulbs: THREE.Mesh[];
  ribbons: THREE.Object3D[]; // pairs: segment 1, segment 2
  nextBreath: number;
  bitL: THREE.Vector3; bitR: THREE.Vector3;
  nostrilL: THREE.Vector3; nostrilR: THREE.Vector3;
}

const SEGS = 8;
const UP = new THREE.Vector3(0, 1, 0);

class Cable {
  meshes: THREE.Mesh[] = [];
  pts: THREE.Vector3[] = [];
  baseSag = 0;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material,
    public radius: number, public sag: number, public sway: number, public phase: number) {
    this.baseSag = sag;
    for (let i = 0; i <= SEGS; i++) this.pts.push(new THREE.Vector3());
    for (let i = 0; i < SEGS; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      parent.add(m);
      this.meshes.push(m);
    }
  }
  update(a: THREE.Vector3, b: THREE.Vector3, time: number): void {
    for (let k = 0; k <= SEGS; k++) {
      const t = k / SEGS, w = 4 * t * (1 - t);
      const p = this.pts[k];
      p.x = a.x + (b.x - a.x) * t + this.sway * Math.sin(time * 1.7 + this.phase + t * 4) * w;
      p.y = a.y + (b.y - a.y) * t - this.sag * w + this.sway * 0.6 * Math.sin(time * 2.1 + this.phase * 1.3 + t * 5) * w;
      p.z = a.z + (b.z - a.z) * t;
    }
    for (let k = 0; k < SEGS; k++) {
      const p = this.pts[k], q = this.pts[k + 1], m = this.meshes[k];
      const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
      m.position.set((p.x + q.x) * 0.5, (p.y + q.y) * 0.5, (p.z + q.z) * 0.5);
      _d.set(dx / len, dy / len, dz / len);
      m.quaternion.setFromUnitVectors(UP, _d);
      m.scale.set(this.radius, len * 1.04, this.radius);
    }
  }
}
const _d = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _inv = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _mat = new THREE.Matrix4();
const _one = new THREE.Vector3(1, 1, 1);

function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function strip<T extends THREE.BufferGeometry>(g: T): T {
  g.deleteAttribute('uv');
  if (!g.index) {
    const n = g.attributes.position.count, ix: number[] = [];
    for (let i = 0; i < n; i++) ix.push(i);
    g.setIndex(ix);
  }
  if (!g.attributes.color) paint(g, [1, 1, 1]);
  return g;
}
function mergeG(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  return mergeGeometries(list.map(strip), false) as THREE.BufferGeometry;
}
const _o = new THREE.Object3D();
function put<T extends THREE.BufferGeometry>(g: T, p: [number, number, number] | THREE.Vector3, s: [number, number, number] = [1, 1, 1], r: [number, number, number] = [0, 0, 0], c?: RGB): T {
  if (p instanceof THREE.Vector3) _o.position.copy(p); else _o.position.set(p[0], p[1], p[2]);
  _o.scale.set(s[0], s[1], s[2]); _o.rotation.set(r[0], r[1], r[2]); _o.updateMatrix();
  g.applyMatrix4(_o.matrix);
  if (c) paint(g, c);
  return g;
}
/** a small part at p turned so its local +y follows `normal` */
function putN<T extends THREE.BufferGeometry>(g: T, p: THREE.Vector3, normal: THREE.Vector3, spin = 0): T {
  _q.setFromUnitVectors(UP, _p.copy(normal).normalize());
  if (spin) _q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin));
  _mat.compose(p, _q, _one);
  g.applyMatrix4(_mat);
  return g;
}
const ball = (r: number, p: [number, number, number] | THREE.Vector3, s: [number, number, number], c: RGB, w = 10, h = 7) => put(new THREE.SphereGeometry(r, w, h), p, s, [0, 0, 0], c);

/**
 * A flat leather band through points on a body surface (closed or open):
 * width across the band, a little thickness, the outside facing `out` (from the centre).
 */
function band(pts: THREE.Vector3[], centre: THREE.Vector3 | ((p: THREE.Vector3) => THREE.Vector3), width: number, thick: number, closed: boolean, axis?: THREE.Vector3): THREE.BufferGeometry {
  const n = pts.length, pos: number[] = [], idx: number[] = [];
  const m = closed ? n : n - 1;
  for (let i = 0; i < n; i++) {
    const p = pts[i], prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n];
    const tan = closed || (i > 0 && i < n - 1) ? next.clone().sub(prev) : i === 0 ? next.clone().sub(p) : p.clone().sub(prev);
    tan.normalize();
    const c = typeof centre === 'function' ? centre(p) : centre;
    const out = p.clone().sub(c);
    out.addScaledVector(tan, -out.dot(tan)).normalize();
    const across = axis ? axis.clone().addScaledVector(tan, -axis.dot(tan)).normalize() : new THREE.Vector3().crossVectors(tan, out).normalize();
    for (const [o, w] of [[0, -1], [0, 1], [1, 1], [1, -1]] as [number, number][]) {
      pos.push(p.x + out.x * thick * o + across.x * width * 0.5 * w, p.y + out.y * thick * o + across.y * width * 0.5 * w, p.z + out.z * thick * o + across.z * width * 0.5 * w);
    }
  }
  for (let i = 0; i < m; i++) {
    const a = i * 4, b = ((i + 1) % n) * 4;
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      idx.push(a + k, b + k, b + k1, a + k, b + k1, a + k1);
    }
  }
  if (!closed) { // end caps
    const e = (n - 1) * 4;
    idx.push(0, 1, 2, 0, 2, 3, e, e + 2, e + 1, e, e + 3, e + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** point of a ring at an angle (0 = +x, PI/2 = up), interpolated */
function at(ring: THREE.Vector3[], a: number): THREE.Vector3 {
  const n = ring.length;
  let f = ((a / (Math.PI * 2)) % 1 + 1) % 1 * n;
  const i = Math.floor(f); f -= i;
  return ring[i % n].clone().lerp(ring[(i + 1) % n], f);
}
/** outward normal of a ring at an angle (from its centroid) */
function outAt(ring: THREE.Vector3[], a: number): THREE.Vector3 {
  const c = new THREE.Vector3();
  for (const p of ring) c.add(p);
  c.multiplyScalar(1 / ring.length);
  return at(ring, a).sub(c).normalize();
}

export function createReindeerTeam(): ReindeerTeam {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const G = <T extends THREE.BufferGeometry>(g: T): T => { geos.push(g); return g; };
  const M = <T extends THREE.Material>(m: T): T => { mats.push(m); return m; };

  // the anatomy: one skin shared by the team (six coats as colour variants)
  const kit = createReindeerKit();
  const furMat = kit.materials.fur;

  // ---- materials ----------------------------------------------------------
  const leather = M(new THREE.MeshStandardMaterial({ color: 0x4a2412, roughness: 0.55 }));
  const goldMat = M(new THREE.MeshStandardMaterial({ color: 0xe6b428, roughness: 0.25, metalness: 0.95 }));
  const decoMat = M(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.6 }));
  const nostrilMat = M(new THREE.MeshStandardMaterial({ color: 0x0a0806, roughness: 0.5 }));
  const snowMat = M(new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 1 }));
  const feltMat = M(new THREE.MeshStandardMaterial({ color: 0x8a1018, roughness: 1, side: THREE.DoubleSide }));
  const ribRed = M(new THREE.MeshStandardMaterial({ color: 0xc41020, roughness: 0.5, side: THREE.DoubleSide }));
  const ribGreen = M(new THREE.MeshStandardMaterial({ color: 0x1c7a30, roughness: 0.5, side: THREE.DoubleSide }));
  const hollyMat = M(new THREE.MeshStandardMaterial({ color: 0x1b5a28, roughness: 0.5 }));
  const berryMat = M(new THREE.MeshStandardMaterial({ color: 0xd01020, roughness: 0.3 }));
  const noseMaterial = M(new THREE.MeshStandardMaterial({
    color: 0xff1a10, emissive: 0xff2410, emissiveIntensity: 2.2, roughness: 0.3,
  }));
  const cableMat = M(new THREE.MeshStandardMaterial({ color: 0x3a1f10, roughness: 0.7 }));
  const reinMat = M(new THREE.MeshStandardMaterial({ color: 0x7a1c14, roughness: 0.6 }));
  const bulbMats = [0xff3020, 0x30ff50, 0x3a70ff, 0xffd030, 0xff60e0].map((c) => M(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5), toneMapped: false })));
  const sparkMat0 = (): THREE.Texture => {
    const n = 32, d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const r = Math.hypot((x + 0.5) / n - 0.5, (y + 0.5) / n - 0.5) * 2, v = Math.max(0, 1 - r), a = v * v;
      const o = (y * n + x) * 4;
      d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.round(a * 255);
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  };
  const dotTex = sparkMat0();
  texs.push(dotTex);

  // ---- shared small parts -----------------------------------------------------
  const bellG = G(mergeG([put(new THREE.SphereGeometry(0.026, 9, 7), [0, -0.03, 0], [1, 1.1, 1]),
    put(new THREE.TorusGeometry(0.019, 0.004, 5, 10), [0, -0.054, 0], [1, 1, 1], [Math.PI / 2, 0, 0]),
    put(new THREE.TorusGeometry(0.008, 0.002, 4, 8), [0, -0.003, 0])]));
  const hitchRingG = G(new THREE.TorusGeometry(0.03, 0.008, 6, 10));
  const cableG = G(new THREE.CylinderGeometry(1, 1, 1, 4, 1, true));
  const bulbG = G(new THREE.SphereGeometry(0.011, 7, 5));
  const nostrilG = G(new THREE.SphereGeometry(0.0075, 8, 6).scale(0.55, 1.15, 0.6));
  const starShape = (ro: number, ri: number): THREE.Shape => {
    const sh = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? ri : ro, a = (i / 10) * Math.PI * 2 + Math.PI / 2; (i ? sh.lineTo : sh.moveTo).call(sh, Math.cos(a) * r, Math.sin(a) * r); }
    sh.closePath();
    return sh;
  };
  const bigStarG = G(new THREE.ExtrudeGeometry(starShape(0.04, 0.017), { depth: 0.012, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1 }).translate(0, 0, -0.006));
  const ribbonSegG = G(new THREE.BoxGeometry(0.02, 0.002, 0.1).translate(0, 0, 0.05));
  const tasselG = G(mergeG([put(new THREE.SphereGeometry(0.014, 8, 6), [0, 0, 0], [1, 1, 1], [0, 0, 0], [1, 1, 1]),
    put(new THREE.ConeGeometry(0.02, 0.07, 8), [0, -0.045, 0], [1, 1, 1], [Math.PI, 0, 0], [0.75, 0.06, 0.06])]));
  const stud = (p: THREE.Vector3, k = 1) => put(new THREE.SphereGeometry(0.007, 5, 4), p, [k, k, k]);
  const starAt = (p: THREE.Vector3, n: THREE.Vector3, k = 1) => putN(new THREE.ExtrudeGeometry(starShape(0.017 * k, 0.0075 * k), { depth: 0.004, bevelEnabled: false }).rotateX(-Math.PI / 2), p, n);

  // ---- the harness, fitted to the body (body-local) ------------------------------
  // girth behind the elbows, a back band in front of the hips, a felt saddle pad between
  const GIRTH_Z = -0.25, BACK_Z = 0.22;
  const girth = kit.trunkRing(GIRTH_Z, 0.008, 48);
  const backRing = kit.trunkRing(BACK_Z, 0.008, 48);
  const ctr = (z: number) => new THREE.Vector3(0, -0.2, z);
  const bodyStrapG = G(mergeG([
    band(girth, ctr(GIRTH_Z), 0.055, 0.008, true, new THREE.Vector3(0, 0, 1)),
    band(backRing, ctr(BACK_Z), 0.04, 0.008, true, new THREE.Vector3(0, 0, 1)),
  ]));
  const padG = G((() => { // saddle pad hugging the back between the bands
    const rows: THREE.Vector3[][] = [];
    const nz = 7, na = 18, A0 = Math.PI / 2 - 1.05, A1 = Math.PI / 2 + 1.05;
    for (let i = 0; i <= nz; i++) {
      const z = GIRTH_Z + 0.03 + ((BACK_Z - 0.03 - (GIRTH_Z + 0.03)) * i) / nz;
      const ring = kit.trunkRing(z, 0.014, 96);
      const row: THREE.Vector3[] = [];
      for (let j = 0; j <= na; j++) {
        const a = A0 + ((A1 - A0) * j) / na;
        const edge = Math.sin(Math.PI * j / na) * Math.sin(Math.PI * i / nz);
        row.push(at(ring, a).addScaledVector(outAt(ring, a), 0.006 * edge));
      }
      rows.push(row);
    }
    const pos: number[] = [], idx: number[] = [];
    for (const r of rows) for (const p of r) pos.push(p.x, p.y, p.z);
    for (let i = 0; i < nz; i++) for (let j = 0; j < na; j++) { const a = i * (na + 1) + j, b = a + 1, c = a + na + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  })());
  // brass: studs along the spine, trace D-rings on the back band, buckles, rivets on the girth, chest plate
  const topOf = (ring: THREE.Vector3[]) => at(ring, Math.PI / 2);
  const traceRing: THREE.Vector3[] = [];
  const bodyBrassG = G(mergeG((() => {
    const l: THREE.BufferGeometry[] = [];
    l.push(stud(topOf(backRing).add(new THREE.Vector3(0, 0.01, 0)), 1.4), stud(topOf(girth).add(new THREE.Vector3(0, 0.01, 0)), 1.4));
    for (const s of [-1, 1]) {
      const sideA = s > 0 ? 0.05 : Math.PI - 0.05;
      const dr = at(backRing, sideA).addScaledVector(outAt(backRing, sideA), 0.012);
      traceRing.push(dr);
      l.push(put(new THREE.TorusGeometry(0.02, 0.005, 5, 10), dr, [1, 1, 1], [0, Math.PI / 2, 0]));
      const bk = s > 0 ? -0.45 : Math.PI + 0.45;
      l.push(putN(new THREE.BoxGeometry(0.03, 0.008, 0.026), at(backRing, bk).addScaledVector(outAt(backRing, bk), 0.006), outAt(backRing, bk)));
      const ga = s > 0 ? -0.35 : Math.PI + 0.35;
      l.push(put(new THREE.TorusGeometry(0.02, 0.005, 5, 10), at(girth, ga).addScaledVector(outAt(girth, ga), 0.012), [1, 1, 1], [0, Math.PI / 2, 0]));
      for (let rv = 0; rv < 4; rv++) {
        const ra = s > 0 ? -0.8 + rv * 0.2 : Math.PI + 0.8 - rv * 0.2;
        l.push(stud(at(girth, ra).addScaledVector(outAt(girth, ra), 0.01), 0.6));
      }
      for (let rv = 0; rv < 3; rv++) {
        const ra = s > 0 ? 0.3 + rv * 0.3 : Math.PI - 0.3 - rv * 0.3;
        l.push(stud(at(girth, ra).addScaledVector(outAt(girth, ra), 0.01), 0.6));
      }
    }
    const bottom = at(girth, -Math.PI / 2);
    l.push(putN(new THREE.BoxGeometry(0.034, 0.004, 0.018), bottom.addScaledVector(outAt(girth, -Math.PI / 2), 0.01), outAt(girth, -Math.PI / 2)));
    for (let e = 0; e < 3; e++) {
      const z = GIRTH_Z + 0.08 + e * 0.12;
      const ring = kit.trunkRing(z, 0.02, 48);
      l.push(starAt(topOf(ring), new THREE.Vector3(0, 1, 0)));
    }
    return l;
  })()));
  const traceAnchor = [traceRing[0], traceRing[1]]; // +x side, -x side

  // ---- neck collar (neck-local) -------------------------------------------------
  const COLLAR_D = 0.13;
  const collarRing = kit.neckRing(COLLAR_D, 0.012, 48);
  const collarTrim = kit.neckRing(COLLAR_D - 0.035, 0.016, 48);
  const neckCentre = (d: number) => new THREE.Vector3(0, 0, -d);
  const collarG = G(band(collarRing, neckCentre(COLLAR_D), 0.06, 0.022, true, new THREE.Vector3(0, 0, 1)));
  const neckBrassG = G(mergeG((() => {
    const l: THREE.BufferGeometry[] = [];
    l.push(band(collarTrim, neckCentre(COLLAR_D - 0.035), 0.008, 0.006, true, new THREE.Vector3(0, 0, 1)));
    for (const s of [-1, 1]) {
      const a = s > 0 ? -0.4 : Math.PI + 0.4;
      l.push(starAt(at(collarRing, a).addScaledVector(outAt(collarRing, a), 0.024), outAt(collarRing, a)));
    }
    const b = -Math.PI / 2;
    l.push(putN(new THREE.BoxGeometry(0.034, 0.004, 0.018), at(collarRing, b).addScaledVector(outAt(collarRing, b), 0.024), outAt(collarRing, b)));
    return l;
  })()));
  const hollyPts = [Math.PI + 0.45, -0.45].map((a) => ({ p: at(collarRing, a).addScaledVector(outAt(collarRing, a), 0.024), n: outAt(collarRing, a) }));
  const hollyLeafG = G(mergeG(hollyPts.flatMap(({ p, n }) => [0, 1, 2].map((lf) => putN(new THREE.SphereGeometry(1, 6, 4).scale(0.03, 0.004, 0.014).rotateY((lf - 1) * 0.9).translate((lf - 1) * 0.016, 0, 0), p, n)))));
  const hollyBerryG = G(mergeG(hollyPts.flatMap(({ p, n }) => [0, 1, 2].map((b) => putN(new THREE.SphereGeometry(0.007, 6, 5).translate((b - 1) * 0.008, 0.008, (b % 2) * 0.007), p, n)))));
  // bells hang from the bottom of the collar (positions in the neck frame)
  const bellPoints = (nb: number) => {
    const out: THREE.Vector3[] = [];
    for (let b = 0; b < nb; b++) {
      const a = Math.PI * (1.15 + 0.7 * (b / (nb - 1)));
      out.push(at(collarRing, a).addScaledVector(outAt(collarRing, a), 0.02));
    }
    return out;
  };
  const lightPoints = [0, 1, 2].map((b) => { const a = 0.5 + (Math.PI - 1.0) * (b / 2); return at(collarRing, a).addScaledVector(outAt(collarRing, a), 0.024); });
  const ribbonPoints = [1, -1].map((s) => { const a = s > 0 ? 0.75 : Math.PI - 0.75; return at(collarRing, a).addScaledVector(outAt(collarRing, a), 0.024); });

  // ---- bridle (head-local) ---------------------------------------------------------
  const nose = kit.headRing(0.3, 0.006, 40);
  const crown = kit.headRing(0.0, 0.006, 40);
  const headC = (f: number) => new THREE.Vector3(0, -0.01, -f);
  const sideOf = (ring: THREE.Vector3[], s: number) => at(ring, s > 0 ? -0.15 : Math.PI + 0.15);
  const bitPts = [1, -1].map((s) => { const p = at(nose, s > 0 ? -0.55 : Math.PI + 0.55); return p.addScaledVector(outAt(nose, s > 0 ? -0.55 : Math.PI + 0.55), 0.008); });
  const bridleStrapG = G(mergeG((() => {
    const l: THREE.BufferGeometry[] = [];
    l.push(band(nose, headC(0.3), 0.018, 0.004, true, new THREE.Vector3(0, 0, 1)));
    l.push(band(crown, headC(0.0), 0.018, 0.004, true, new THREE.Vector3(0, 0, 1)));
    for (const s of [-1, 1]) {
      // cheek strap from the crown, under the eye, to the noseband
      const a = sideOf(crown, s), b = sideOf(nose, s);
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const f = t * 0.3, guess = a.clone().lerp(b, t);
        const ring = kit.headRing(f, 0.005, 40);
        // nearest ring point to the straight guess, pulled down a little under the eye
        let best = ring[0], bd = 1e9;
        for (const p of ring) { const d = p.distanceTo(guess) + Math.max(0, p.y - guess.y + 0.03 * Math.sin(Math.PI * t)) * 2; if (d < bd) { bd = d; best = p; } }
        pts.push(best.clone());
      }
      l.push(band(pts, (p) => new THREE.Vector3(0, -0.01, p.z), 0.014, 0.004, false));
    }
    return l;
  })()));
  const bridleBrassG = G(mergeG((() => {
    const l: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      l.push(stud(sideOf(crown, s).addScaledVector(outAt(crown, s > 0 ? -0.15 : Math.PI + 0.15), 0.006)));
      const bp = bitPts[s > 0 ? 0 : 1];
      l.push(put(new THREE.TorusGeometry(0.018, 0.0045, 5, 10), bp, [1, 1, 1], [0, Math.PI / 2, 0]));
    }
    l.push(put(new THREE.CylinderGeometry(0.0035, 0.0035, bitPts[0].distanceTo(bitPts[1]), 6), bitPts[0].clone().lerp(bitPts[1], 0.5), [1, 1, 1], [0, 0, Math.PI / 2]));
    const top = at(nose, Math.PI / 2);
    l.push(putN(new THREE.BoxGeometry(0.03, 0.004, 0.014), top.addScaledVector(outAt(nose, Math.PI / 2), 0.004), outAt(nose, Math.PI / 2)));
    return l;
  })()));

  // ---- antler ornaments (built per animal from its own tine tips) -------------------
  const ornaments = (an: ReindeerAnatomy, rand: () => number, orn: number) => {
    const brass: THREE.BufferGeometry[] = [], deco: THREE.BufferGeometry[] = [], snow: THREE.BufferGeometry[] = [];
    for (const t of an.antlerTips) if (rand() < 0.4) snow.push(ball(0.007, [t.x, t.y + 0.003, t.z], [1, 0.7, 1], [0.97, 0.98, 1.0], 6, 5));
    for (let o = 0; o < orn; o++) {
      const kind = Math.floor(rand() * 3);
      if (kind === 0) { // red ribbon bow tied round the beam
        const p = an.antlerBeam[Math.floor(rand() * an.antlerBeam.length)];
        deco.push(put(new THREE.TorusGeometry(0.022, 0.005, 5, 12), p, [1, 1, 1], [Math.PI / 2 - 0.4, 0, 0], [0.8, 0.08, 0.08]));
        deco.push(put(new THREE.BoxGeometry(0.012, 0.045, 0.003), [p.x + 0.012, p.y - 0.025, p.z], [1, 1, 1], [0, 0, 0.35], [0.75, 0.06, 0.06]));
        deco.push(put(new THREE.BoxGeometry(0.012, 0.04, 0.003), [p.x - 0.01, p.y - 0.022, p.z + 0.004], [1, 1, 1], [0, 0, -0.3], [0.75, 0.06, 0.06]));
      } else if (kind === 1 && an.antlerTips.length) { // tiny bell on a tine
        const t = an.antlerTips[Math.floor(rand() * an.antlerTips.length)];
        brass.push(put(new THREE.SphereGeometry(0.011, 8, 6), [t.x, t.y - 0.02, t.z]));
        brass.push(put(new THREE.CylinderGeometry(0.0015, 0.0015, 0.014, 4), [t.x, t.y - 0.006, t.z]));
      } else { // bauble hanging from the beam
        const p = an.antlerBeam[Math.floor(rand() * an.antlerBeam.length)];
        deco.push(put(new THREE.CylinderGeometry(0.0012, 0.0012, 0.035, 4), [p.x, p.y - 0.017, p.z], [1, 1, 1], [0, 0, 0], [0.9, 0.85, 0.7]));
        deco.push(ball(0.013, [p.x, p.y - 0.045, p.z], [1, 1, 1], rand() < 0.5 ? [0.8, 0.08, 0.1] : [0.1, 0.5, 0.2], 9, 7));
      }
    }
    return { brass: brass.length ? G(mergeG(brass)) : null, deco: deco.length ? G(mergeG(deco)) : null, snow: snow.length ? G(mergeG(snow)) : null };
  };

  const group = new THREE.Group();
  group.name = 'reindeerTeam';

  const addMesh = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  const animals: Animal[] = [];
  const SPACING = 3.0, REAR_Z = -1.6, PAIR_X = 1.1;
  const layout: { x: number; z: number }[] = [];
  for (let r = 0; r < 4; r++) {
    const z = REAR_Z - r * SPACING;
    layout.push({ x: -PAIR_X, z }, { x: PAIR_X, z });
  }
  layout.push({ x: 0, z: REAR_Z - 4 * SPACING });
  // coats: 0 dark brown, 1 chestnut, 2 grey-brown, 3 light cream, 4 dark with a white blaze, 5 dappled
  const COATS = [0, 4, 2, 5, 3, 0, 5, 2, 1]; // layout order; Rudolph (last) is chestnut
  const haloMat = M(new THREE.SpriteMaterial({ map: dotTex, color: 0xff3018, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  let haloSprite: THREE.Sprite | null = null;

  layout.forEach((l, i) => {
    const rudolph = i === layout.length - 1;
    const coat = COATS[i];
    const rand = rng32(1000 + i * 77);
    const strapMat = rudolph ? goldMat : leather;
    const an = buildReindeer(kit, { seed: 11 + i * 3, coat, rudolph, antlerSize: rudolph ? 1.08 : 0.86 + 0.16 * rand() });
    const root = an.root;
    root.position.set(l.x, 0, l.z);
    root.scale.setScalar(rudolph ? 1.06 : 1 + (rand() - 0.5) * 0.1);
    group.add(root);
    const { body, neck, head } = an.rig;
    const tail = an.rig.tail!;

    // [EXTRAS] frost dust on the back and shoulders
    {
      const dust: THREE.BufferGeometry[] = [];
      for (let d = 0; d < 10; d++) {
        const z = -0.45 + rand() * 1.15, x = (rand() - 0.5) * 0.25;
        const s = kit.surface(new THREE.Vector3(0, -0.15, z), new THREE.Vector3(x, 1, 0), -0.002);
        const w = 0.03 + rand() * 0.03;
        dust.push(putN(new THREE.SphereGeometry(1, 6, 3).scale(w, 0.005, 0.03 + rand() * 0.03), s, new THREE.Vector3(x * 1.5, 1, 0)));
      }
      addMesh(body, G(mergeG(dust)), snowMat);
    }

    const bulbs: THREE.Mesh[] = [];
    const ribbons: THREE.Object3D[] = [];

    // [EXTRAS] padded neck collar with brass trim, bells, holly, charms, ribbons, lights
    addMesh(neck, collarG, rudolph ? goldMat : leather);
    const bellFix = new THREE.Group();
    bellFix.rotation.x = -REST.neck; // keeps bell pivots hanging straight down while the neck pitches
    neck.add(bellFix);
    const bellsList: THREE.Object3D[] = [];
    const nb = 3 + (i % 3);
    for (const bp of bellPoints(nb)) {
      const pv = new THREE.Group();
      // collar point in the neck frame, expressed in the counter-rotated frame
      pv.position.copy(bp).applyAxisAngle(_one.set(1, 0, 0), REST.neck);
      bellFix.add(pv);
      addMesh(pv, bellG, goldMat);
      bellsList.push(pv);
    }
    addMesh(neck, hollyLeafG, hollyMat);
    addMesh(neck, hollyBerryG, berryMat);
    addMesh(neck, neckBrassG, goldMat);
    for (const rp of ribbonPoints) {
      const rib = new THREE.Group();
      rib.position.copy(rp);
      rib.rotation.x = -REST.neck * 0.8; // trail back along the neck
      neck.add(rib);
      addMesh(rib, ribbonSegG, i % 2 ? ribGreen : ribRed);
      const rib2 = new THREE.Group();
      rib2.position.z = 0.1;
      rib.add(rib2);
      addMesh(rib2, ribbonSegG, i % 2 ? ribGreen : ribRed);
      ribbons.push(rib, rib2);
    }
    // fairy lights along the collar
    lightPoints.forEach((lp, b) => bulbs.push(addMesh(neck, bulbG, bulbMats[(b + i) % 5], lp.x, lp.y, lp.z)));

    // nose: Rudolph's glows, the others have a dark nose with flaring nostrils
    if (rudolph) an.nose.material = noseMaterial;
    const nostrils: THREE.Mesh[] = [];
    for (const np of [an.anchors.nostrilL, an.anchors.nostrilR]) {
      const nos = addMesh(head, nostrilG, nostrilMat, np.x, np.y, np.z);
      nos.scale.set(0.8, 1.1, 0.6);
      nostrils.push(nos);
      if (rudolph) nos.visible = false;
    }
    addMesh(head, bridleStrapG, strapMat);
    addMesh(head, bridleBrassG, goldMat);

    // antler ornaments; Rudolph's with a gold star
    {
      const orn = rudolph ? 3 : Math.floor(rand() * 3);
      const o = ornaments(an, rand, orn);
      const ant = an.rig.antlers!;
      if (o.brass) addMesh(ant, o.brass, goldMat);
      if (o.deco) addMesh(ant, o.deco, decoMat);
      if (o.snow) addMesh(ant, o.snow, snowMat);
      if (rudolph) {
        // a gold star on the brow band, between the antlers
        const star = addMesh(head, bigStarG, goldMat, 0, 0.112, -0.115);
        star.rotation.set(-0.55, Math.PI, 0);
        star.scale.setScalar(0.85);
      }
    }

    // harness: girth, back band, saddle pad with gold trim, rivets, D-rings, buckles, lights
    addMesh(body, bodyStrapG, strapMat);
    addMesh(body, padG, feltMat);
    addMesh(body, bodyBrassG, goldMat);
    for (let b = 0; b < 5; b++) {
      const a = Math.PI * (1.2 + 0.6 * (b / 4));
      const p = at(girth, a).addScaledVector(outAt(girth, a), 0.016);
      bulbs.push(addMesh(body, bulbG, bulbMats[(b + i * 2) % 5], p.x, p.y, p.z));
    }

    // Rudolph: halo sprite on the nose
    if (rudolph) {
      haloSprite = new THREE.Sprite(haloMat);
      haloSprite.position.copy(an.anchors.noseTip);
      haloSprite.scale.setScalar(0.4);
      head.add(haloSprite);
    }

    const rig: ReindeerRig = { ...an.rig, bells: bellsList };
    animals.push({
      an, root, body, neck, head, rig, rudolph,
      off: Math.floor(i / 2) * 0.9 + (i % 2) * 0.35 + (rudolph ? 0.6 : 0), x: l.x, z: l.z, tail,
      blink: rand() * 3, nostrils, bulbs, ribbons, nextBreath: rand() * 2,
      bitL: bitPts[1], bitR: bitPts[0], nostrilL: an.anchors.nostrilL, nostrilR: an.anchors.nostrilR,
    });
  });
  const rudolphA = animals[animals.length - 1];

  // ---- [EXTRAS] traces, reins to the bit, tassels --------------------------------
  const traceTo: { animal: Animal; side: number; cable: Cable; rein: Cable; tassel: THREE.Mesh }[] = [];
  const mainLine = new Cable(group, cableG, cableMat, 0.012, 0.18, 0.04, 0.3);
  const hitch = new THREE.Vector3(0, 0.1, 0);
  const leadZ = REAR_Z - 4 * SPACING;
  const leadPt = new THREE.Vector3(0, 0.1, leadZ + 0.3);
  animals.forEach((an, i) => {
    const sides = an.x === 0 ? [-1, 1] : [an.x < 0 ? 1 : -1];
    sides.forEach((s, k) => {
      const cable = new Cable(group, cableG, cableMat, 0.008, 0.12, 0.03, i * 0.9 + k);
      const rein = new Cable(group, cableG, reinMat, 0.005, 0.28, 0.05, i * 1.3 + k + 2);
      const tassel = addMesh(group, tasselG, decoMat);
      traceTo.push({ animal: an, side: s, cable, rein, tassel });
    });
  });

  const sleighHitch = new THREE.Mesh(hitchRingG, goldMat);
  sleighHitch.scale.setScalar(2);
  sleighHitch.position.set(0, 0.1, 0);
  group.add(sleighHitch);

  // ---- [EXTRAS] pooled particles: hoof sparkles and breath puffs -------------------
  const NS = 300, NB = 120;
  const mkPoints = (n: number, size: number, tint: THREE.ColorRepresentation) => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos[i * 3 + 1] = -9999;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geos.push(g);
    const m = M(new THREE.PointsMaterial({ map: dotTex, size, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, color: new THREE.Color(tint) }));
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    group.add(pts);
    return { pts, pos, col, vel: new Float32Array(n * 3), age: new Float32Array(n).fill(99), life: new Float32Array(n).fill(1), cur: 0, n };
  };
  const sparks = mkPoints(NS, 0.09, 0xffd966);
  const breath = mkPoints(NB, 0.16, 0xcfe4ff);
  const emit = (P: ReturnType<typeof mkPoints>, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) => {
    const i = P.cur; P.cur = (P.cur + 1) % P.n;
    P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z;
    P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz;
    P.age[i] = 0; P.life[i] = life;
  };
  const stepP = (P: ReturnType<typeof mkPoints>, dt: number, gain: number, tw: number, time: number) => {
    for (let i = 0; i < P.n; i++) {
      const a = P.age[i] += dt;
      if (a >= P.life[i]) { P.pos[i * 3 + 1] = -9999; P.col[i * 3] = P.col[i * 3 + 1] = P.col[i * 3 + 2] = 0; continue; }
      P.pos[i * 3] += P.vel[i * 3] * dt; P.pos[i * 3 + 1] += P.vel[i * 3 + 1] * dt; P.pos[i * 3 + 2] += P.vel[i * 3 + 2] * dt;
      const f = 1 - a / P.life[i];
      const v = f * f * gain * (1 + tw * Math.sin(time * 18 + i * 7.3));
      P.col[i * 3] = v; P.col[i * 3 + 1] = v; P.col[i * 3 + 2] = v;
    }
    (P.pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (P.pts.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  };

  let lastT = -1, sparkAcc = 0;
  const nosePos = new THREE.Vector3();

  function update(time: number, speed: number, boost: number): void {
    const dt = lastT < 0 ? 0 : Math.min(0.1, Math.max(0, time - lastT));
    lastT = time;
    const sp = Math.max(0, speed), bo = Math.min(1, Math.max(0, boost));
    kit.uniforms.time.value = time;
    kit.uniforms.wind.value = Math.min(1, sp / 250) * 0.6 + bo * 0.6;

    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      // Gallop, spine, neck, ears, antlers, tail and bells come from gait.ts as offsets around zero.
      poseReindeer(a.rig, time, a.off * 2.4, sp, bo, i + 1);
      // Add the model's rest pose back on top (the skeleton is bound at these).
      a.neck.rotation.x += REST.neck - bo * 0.25;
      a.head.rotation.x += REST.head + bo * 0.2;
      a.tail.rotation.x += REST.tail;
      const e0 = a.rig.earL, e1 = a.rig.earR;
      if (e0) { e0.rotation.x += REST.earX; e0.rotation.z += REST.earZ; }
      if (e1) { e1.rotation.x += REST.earX; e1.rotation.z += -REST.earZ; }
      // the gait's mouth opening, softened: reindeer pant with the mouth only slightly open
      const jw = a.rig.jaw;
      if (jw) jw.rotation.x = REST.jaw + (jw.rotation.x - REST.jaw) * 0.45;

      // life: breathing, nostril flare, blink, tail flick
      const br = 0.5 + 0.5 * Math.sin(time * (1.6 + 1.2 * bo) + a.off * 3);
      a.body.scale.set(1 + 0.008 * br, 1 + 0.01 * br, 1);
      const fl = 1 + 0.45 * br + 0.2 * bo;
      a.nostrils[0].scale.set(0.8 * fl, 1.1 * fl, 0.6); a.nostrils[1].scale.set(0.8 * fl, 1.1 * fl, 0.6);
      const bph = ((time + a.blink) % 3.4) / 3.4;
      const b = bph < 0.06 ? Math.sin((bph / 0.06) * Math.PI) : 0;
      for (let k = 0; k < 2; k++) { a.an.lidsU[k].rotation.x = -0.45 + 0.62 * b; a.an.lidsL[k].rotation.x = 0.35 - 0.2 * b; }
      const flick = Math.max(0, Math.sin(time * 0.7 + i * 5.1)) ** 30;
      a.tail.rotation.z += 0.5 * flick * Math.sin(time * 30);
      a.head.rotation.y += 0.12 * Math.max(0, Math.sin(time * 0.31 + i * 2.3)) ** 12;
      for (let k = 0; k < a.ribbons.length; k += 2) {
        const ph = time * 5 + i + k;
        a.ribbons[k].rotation.y = 0.35 * Math.sin(ph) * (1 + bo);
        a.ribbons[k].rotation.x = -REST.neck * 0.8 + 0.2 * Math.sin(ph * 0.8 + 1);
        a.ribbons[k + 1].rotation.y = 0.5 * Math.sin(ph - 1.2) * (1 + bo);
        a.ribbons[k + 1].rotation.x = 0.25 * Math.sin(ph * 0.9);
      }
      for (let k = 0; k < a.bulbs.length; k++) {
        const w = Math.max(0, Math.sin(time * 2.8 - k * 0.7 + i * 1.3));
        a.bulbs[k].scale.setScalar(0.55 + 0.75 * w * w);
      }
      a.an.tongue.visible = bo > 0.5;
      if (a.an.tongue.visible) a.an.tongue.scale.z = 0.7 + 0.6 * (bo - 0.5) * 2;
    }
    furMat.emissiveIntensity = 0.015 * (1 + Math.sin(time * 1.3));

    group.updateMatrixWorld(true);
    _inv.copy(group.matrixWorld).invert();

    mainLine.update(hitch, leadPt, time);
    for (let i = 0; i < traceTo.length; i++) {
      const t = traceTo[i], a = t.animal;
      // Trace: back-band D-ring to a point on the central line behind the animal.
      _a.copy(traceAnchor[t.side > 0 ? 0 : 1]).applyMatrix4(a.body.matrixWorld).applyMatrix4(_inv);
      _b.set(0, 0.1, Math.min(-0.2, a.z + 1.1));
      t.cable.sag = t.cable.baseSag * (1 - 0.5 * bo);
      t.cable.update(_a, _b, time);
      t.tassel.position.copy(_b);
      t.tassel.rotation.set(0.2 * Math.sin(time * 2 + i), 0, 0.2 * Math.sin(time * 2.4 + i * 2));
      // Rein: from the bit ring at the mouth back to the driver's hands.
      _a.copy(t.side > 0 ? a.bitR : a.bitL).applyMatrix4(a.head.matrixWorld).applyMatrix4(_inv);
      _b.set(t.side * 0.12, 0.45, 0.1);
      t.rein.sag = t.rein.baseSag * (1 - 0.6 * bo);
      t.rein.update(_a, _b, time);
    }
    noseMaterial.emissiveIntensity = 2.0 + 0.5 * Math.sin(time * 3.1);
    if (haloSprite) {
      haloSprite.scale.setScalar(0.36 + 0.07 * Math.sin(time * 3.1));
      haloMat.opacity = 0.7 + 0.2 * Math.sin(time * 3.1);
    }
    nosePos.copy(rudolphA.an.anchors.noseTip).applyMatrix4(rudolphA.head.matrixWorld).applyMatrix4(_inv);

    // sparkles shed from hooves, drifting back with speed
    sparkAcc += dt * (70 + 90 * bo + 0.3 * Math.min(sp, 300));
    while (sparkAcc >= 1) {
      sparkAcc -= 1;
      const a = animals[(Math.random() * animals.length) | 0];
      const hf = a.rig.legs[(Math.random() * 4) | 0].hoof;
      _p.set(0, -0.04, 0).applyMatrix4(hf.matrixWorld).applyMatrix4(_inv);
      emit(sparks, _p.x, _p.y, _p.z, (Math.random() - 0.5) * 0.6, Math.random() * 0.3 - 0.1, 1.5 + 0.035 * sp + Math.random(), 1.0 + Math.random() * 1.1);
    }
    stepP(sparks, dt, 1.0, 0.5, time);
    // breath puffs from the nostrils
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      if (time < a.nextBreath - 4) a.nextBreath = time;
      if (time >= a.nextBreath) {
        a.nextBreath = time + 1.0 + Math.random() * 0.6 - 0.25 * bo;
        for (let k = 0; k < 2; k++) {
          _p.copy(k ? a.nostrilR : a.nostrilL).applyMatrix4(a.head.matrixWorld).applyMatrix4(_inv);
          emit(breath, _p.x, _p.y, _p.z, (Math.random() - 0.5) * 0.15, 0.15 + Math.random() * 0.15, 1.0 + 0.02 * sp, 0.9 + Math.random() * 0.5);
        }
      }
    }
    stepP(breath, dt, 0.4, 0, time);
  }

  update(0, 0, 0);
  update(0.016, 0, 0);

  function dispose(): void {
    for (const a of animals) a.an.dispose();
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const t of texs) t.dispose();
    kit.dispose();
    group.clear();
  }

  return { group, rigs: [animals[animals.length - 1], ...animals.slice(0, -1)].map((a) => a.rig), noseMaterial, nosePos, update, dispose };
}
