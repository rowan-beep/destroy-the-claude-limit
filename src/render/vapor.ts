// Condensation on a jet pulling hard, as the real thing looks:
//  - vapour over the lifting surfaces: where the wing, the strakes and the body work hard the air over them
//    falls below its dew point and a cloud forms ON the metal. Every type has its own: vaporProfiles.ts says
//    what it looks like, vaporMap.ts fits it to the model, vaporCloud.ts draws it as a true volume;
//  - vortex ropes (vaporRopes.ts): threads spun off the tips, strakes and canards that stay in the air behind;
//  - the sound barrier (shockCloud.ts): near Mach 1 a 3-D cone of condensing cloud round the fuselage that
//    slides aft as the jet speeds up.

import * as THREE from 'three';
import type { Aircraft } from '../aircraft/aircraft';
import type { AirframeVisual } from '../aircraft/models/visual';
import { vaporNoiseReady, startVaporNoise } from './vaporNoise';
import { VortexRopes, type Rope, type RopeAir, type RopeStyle } from './vaporRopes';
import { wakePair } from './wake';
import { atmosphere } from '../core/atmosphere';
import { newVaporLight, type VaporLight } from './vaporLight';
import { ShockCloud, shockSamples } from './shockCloud';
import { VAPOR_PROFILES, type VaporProfile } from './vaporProfiles';
import { drawTailMap, drawVaporMap, type VaporMap } from './vaporMap';
import { mapTexture, VaporCloud } from './vaporCloud';

/** the height of the jet's upper surface at a point of its plan (jet frame), or null off the airframe */
export type SurfaceProbe = (x: number, z: number) => number | null;

/** GUESS (picked for speed only: any size gives the same answers): the probe's grid cell (m) */
const PROBE_CELL = 0.25;
/** (a triangle's box is widened by this (m) on the grid, far more than rounding, so no hit is ever left out) */
const PROBE_PAD = 1e-6;

/**
 * A probe that drops rays through the given geometries (in the jet's frame): straight down from 8 m up, the
 * highest front face hit, as a THREE.Raycaster on a mesh with a MeshBasicMaterial sees it (the same test,
 * Ray.intersectTriangle with back faces culled). The triangles are sorted onto a grid in plan once, so each
 * ray is tested only against those over its own cell: a far model has 30 000 to 80 000 triangles, and testing
 * them all for each of the fit's 600 to 1700 rays froze the game for 0.3 to 1.4 s each time a jet first pulled hard.
 */
export function probeFromParts(parts: { geo: THREE.BufferGeometry }[]): SurfaceProbe {
  // every triangle a ray from above can hit, 9 numbers each (a, b, c), and the part it is in
  const tri: number[] = [];
  const partOf: number[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (const { geo } of parts) {
    const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) continue;
    // (Mesh.raycast first tries the bounding sphere, worked out if missing, and the box if there is one)
    if (geo.boundingSphere === null) geo.computeBoundingSphere();
    geos.push(geo);
    const index = geo.index;
    // (the triangles Mesh.raycast walks: the draw range, groups ignored with a single material)
    const start = Math.max(0, geo.drawRange.start);
    const end = Math.min(index ? index.count : pos.count, geo.drawRange.start + geo.drawRange.count);
    for (let i = start; i + 2 < end; i += 3) {
      a.fromBufferAttribute(pos, index ? index.getX(i) : i);
      b.fromBufferAttribute(pos, index ? index.getX(i + 1) : i + 1);
      c.fromBufferAttribute(pos, index ? index.getX(i + 2) : i + 2);
      // facing down: a ray from above meets its back, which is culled (only a clear back face is left out)
      const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      if (ny < -1e-9) continue;
      tri.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      partOf.push(geos.length - 1);
    }
  }
  const n = tri.length / 9;
  if (n === 0) return () => null;
  // the plan's extent
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let t = 0; t < n; t++) {
    const k = t * 9;
    x0 = Math.min(x0, tri[k], tri[k + 3], tri[k + 6]);
    x1 = Math.max(x1, tri[k], tri[k + 3], tri[k + 6]);
    z0 = Math.min(z0, tri[k + 2], tri[k + 5], tri[k + 8]);
    z1 = Math.max(z1, tri[k + 2], tri[k + 5], tri[k + 8]);
  }
  x0 -= PROBE_PAD;
  z0 -= PROBE_PAD;
  const nx = Math.floor((x1 + PROBE_PAD - x0) / PROBE_CELL) + 1;
  const nz = Math.floor((z1 + PROBE_PAD - z0) / PROBE_CELL) + 1;
  const cellX = (x: number) => Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / PROBE_CELL)));
  const cellZ = (z: number) => Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / PROBE_CELL)));
  // each triangle goes in every cell its (widened) box in plan touches: count, then fill
  const span = (t: number) => {
    const k = t * 9;
    return [
      cellX(Math.min(tri[k], tri[k + 3], tri[k + 6]) - PROBE_PAD),
      cellX(Math.max(tri[k], tri[k + 3], tri[k + 6]) + PROBE_PAD),
      cellZ(Math.min(tri[k + 2], tri[k + 5], tri[k + 8]) - PROBE_PAD),
      cellZ(Math.max(tri[k + 2], tri[k + 5], tri[k + 8]) + PROBE_PAD),
    ];
  };
  const first = new Int32Array(nx * nz + 1);
  for (let t = 0; t < n; t++) {
    const [i0, i1, j0, j1] = span(t);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) first[i * nz + j + 1]++;
  }
  for (let q = 0; q < nx * nz; q++) first[q + 1] += first[q];
  const fill = first.slice(0, nx * nz);
  const list = new Int32Array(first[nx * nz]);
  for (let t = 0; t < n; t++) {
    const [i0, i1, j0, j1] = span(t);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) list[fill[i * nz + j]++] = t;
  }
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const hit = new THREE.Vector3();
  // each part's sphere / box test for this ray: 0 not yet made, 1 passed, 2 failed (Mesh.raycast skips the part)
  const partTest = new Uint8Array(geos.length);
  const partOk = (p: number): boolean => {
    if (partTest[p] === 0) {
      const g = geos[p];
      const pass = (g.boundingSphere!.containsPoint(ray.origin) || ray.intersectSphere(g.boundingSphere!, hit) !== null) && (g.boundingBox === null || ray.intersectsBox(g.boundingBox));
      partTest[p] = pass ? 1 : 2;
    }
    return partTest[p] === 1;
  };
  return (x, z) => {
    const fx = Math.floor((x - x0) / PROBE_CELL), fz = Math.floor((z - z0) / PROBE_CELL);
    if (!(fx >= 0 && fx < nx && fz >= 0 && fz < nz)) return null;
    ray.origin.set(x, 8, z);
    partTest.fill(0);
    let best: number | null = null;
    const q = fx * nz + fz;
    for (let s = first[q]; s < first[q + 1]; s++) {
      if (!partOk(partOf[list[s]])) continue;
      const k = list[s] * 9;
      a.set(tri[k], tri[k + 1], tri[k + 2]);
      b.set(tri[k + 3], tri[k + 4], tri[k + 5]);
      c.set(tri[k + 6], tri[k + 7], tri[k + 8]);
      if (ray.intersectTriangle(a, b, c, true, hit) && (best === null || hit.y > best)) best = hit.y;
    }
    return best;
  };
}

export interface Station {
  x: number;
  le: number;
  te: number;
  /** upper-surface height along the chord (5 samples, leading edge to trailing edge) */
  y: number[];
}

/** a rough wing planform from the spec (the probe refines it where it can) */
function planform(ac: Aircraft): { root: number; tip: number; semi: number; inner: number; zLe: number; sweep: number } {
  const s = ac.spec;
  const delta = ac.type === 'TYPHOON' || ac.type === 'RAFALE' || ac.type === 'GRIPEN';
  const lam = delta ? 0.16 : ac.type === 'SR71' ? 0.1 : 0.3;
  const sweep = (delta ? 52 : ac.type === 'SR71' ? 60 : 40) * (Math.PI / 180);
  const b = s.span, A = s.wingArea;
  const semi = b / 2;
  const root = Math.min(s.length * 0.62, (2 * A) / (b * (1 + lam)));
  const tip = root * lam;
  // the mean chord's quarter point a little behind the centre of gravity
  const yMac = (b / 6) * ((1 + 2 * lam) / (1 + lam));
  const mac = (2 / 3) * root * ((1 + lam + lam * lam) / (1 + lam));
  const zLe = s.length * 0.03 - yMac * Math.tan(sweep) - mac * 0.25;
  return { root, tip, semi, inner: Math.max(0.55, b * 0.08), zLe, sweep };
}

/** The wing's span stations: where its leading and trailing edges and upper surface really are. */
function wingStations(p: ReturnType<typeof planform>, side: number, probe: SurfaceProbe | null): Station[] {
  const out: Station[] = [];
  const NS = 9;
  const outer = p.semi * 0.985;
  const chordAt = (x: number) => p.root * (1 - (1 - p.tip / p.root) * (x / p.semi));
  for (let i = 0; i <= NS; i++) {
    const x = p.inner + (outer - p.inner) * (i / NS);
    const cEst = chordAt(x);
    const leEst = p.zLe + x * Math.tan(p.sweep);
    let le = leEst, te = leEst + cEst;
    let ys: number[] | null = null;
    if (probe) {
      // scan the chord line for the metal: the run of hits round the estimated mid-chord is the wing
      const step = 0.25;
      const zA = leEst - Math.max(1.5, cEst * 0.5), zB = leEst + cEst * 1.6 + 1;
      const zMid = leEst + cEst * 0.45;
      const runs: [number, number][] = [];
      let runStart: number | null = null;
      for (let z = zA; z <= zB + 1e-6; z += step) {
        const hit = probe(x * side, z) !== null;
        if (hit && runStart === null) runStart = z;
        if (!hit && runStart !== null) {
          runs.push([runStart, z - step]);
          runStart = null;
        }
      }
      if (runStart !== null) runs.push([runStart, zB]);
      if (runs.length) {
        let best = runs[0];
        let bestD = Infinity;
        for (const r of runs) {
          const d = zMid < r[0] ? r[0] - zMid : zMid > r[1] ? zMid - r[1] : 0;
          if (d < bestD) {
            bestD = d;
            best = r;
          }
        }
        if (bestD < cEst * 0.6) {
          // (over the fuselage the run is the whole body: keep a wing's worth of it)
          le = Math.max(best[0], zMid - cEst * 0.75);
          te = Math.min(best[1], zMid + cEst * 0.9);
          if (te - le < 0.6) {
            le = best[0];
            te = best[1];
          }
          ys = [];
          for (let k = 0; k < 5; k++) {
            const z = le + 0.08 + (te - le - 0.16) * (k / 4);
            ys.push(probe(x * side, z) ?? NaN);
          }
          // fill the odd miss from its neighbours
          for (let k = 0; k < 5; k++) {
            if (!Number.isNaN(ys[k])) continue;
            let v = NaN;
            for (let r = 1; r < 5 && Number.isNaN(v); r++) v = !Number.isNaN(ys[k - r] ?? NaN) ? ys[k - r] : !Number.isNaN(ys[k + r] ?? NaN) ? ys[k + r] : NaN;
            ys[k] = v;
          }
          if (ys.some((v) => Number.isNaN(v))) ys = null;
        }
      }
    }
    if (!ys) {
      // nothing under the ray here (past the real tip, or no mesh to probe): past the
      // tip the wing is over; otherwise carry the last station's height
      if (probe && out.length) break;
      const prev = out[out.length - 1];
      ys = prev ? prev.y.slice() : [0.05, 0.05, 0.05, 0.05, 0.05];
    }
    out.push({ x: x * side, le, te, y: ys });
  }
  return out;
}

/** the main wing's stations fitted to a jet's far model, left (side -1) then right (+1): see wingFit */
export type WingFit = [Station[], Station[]];

/**
 * The fits, worked out once per model and kept: the far model is shared by every jet of a type and team, the
 * control surfaces' meshes by every jet built from the same template. Nothing in a fit changes after it is
 * made (the stations are read, never written), so every jet's vapour can use the same one.
 */
const wingFits = new WeakMap<object, Map<string, WingFit>>();
const surfaceFits = new WeakMap<THREE.BufferGeometry, Map<number, Station[]>>();

/** the main wing's stations for this jet, from its far model (null: it has none, the wing is the planform's) */
export function wingFit(ac: Aircraft, v: AirframeVisual): WingFit | null {
  const parts = v.farLod?.parts;
  if (!parts) return null;
  let bySpec = wingFits.get(parts);
  if (!bySpec) wingFits.set(parts, (bySpec = new Map()));
  // (what planform() reads)
  const key = `${ac.type}:${ac.spec.span}:${ac.spec.wingArea}:${ac.spec.length}`;
  let fit = bySpec.get(key);
  if (!fit) {
    const probe = probeFromParts(parts);
    const p = planform(ac);
    fit = [wingStations(p, -1, probe), wingStations(p, 1, probe)];
    bySpec.set(key, fit);
  }
  return fit;
}

/** a control surface's stations, kept for its mesh (see surfaceStations) */
function surfaceFit(geo: THREE.BufferGeometry, pivotX: number): Station[] {
  let byPivot = surfaceFits.get(geo);
  if (!byPivot) surfaceFits.set(geo, (byPivot = new Map()));
  let st = byPivot.get(pivotX);
  if (!st) byPivot.set(pivotX, (st = surfaceStations(geo, pivotX)));
  return st;
}

/** the vapour's tailplanes and canards on this jet: each one's pivot and mesh */
function vaporSurfaces(v: AirframeVisual): { pivot: THREE.Object3D; mesh: THREE.Mesh; stab: boolean }[] {
  const out: { pivot: THREE.Object3D; mesh: THREE.Mesh; stab: boolean }[] = [];
  for (const surf of v.surfaces) {
    if (surf.kind !== 'stab' && surf.kind !== 'canard') continue;
    const mesh = surf.pivot.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
    if (mesh) out.push({ pivot: surf.pivot, mesh, stab: surf.kind === 'stab' });
  }
  return out;
}

interface FittedMap {
  map: VaporMap;
  tex: THREE.DataTexture | null;
}
const jetMaps = new WeakMap<object, Map<string, FittedMap>>();
const tailMaps = new WeakMap<THREE.BufferGeometry, Map<string, FittedMap>>();
/** the wing of a jet without a far model: flat, from its spec */
const flat = () => 0.05;

function kept<K extends object>(all: WeakMap<K, Map<string, FittedMap>>, owner: K, key: string, make: () => VaporMap): FittedMap {
  let of = all.get(owner);
  if (!of) all.set(owner, (of = new Map()));
  let m = of.get(key);
  if (!m) of.set(key, (m = { map: make(), tex: null }));
  return m;
}

/** the vapour's map over this jet, from its far model (kept: every jet of a model shares it) */
function jetMap(ac: Aircraft, v: AirframeVisual): FittedMap {
  const parts = v.farLod?.parts, p = VAPOR_PROFILES[ac.type];
  return kept(jetMaps, parts ?? v, ac.type, () => {
    const wing = wingFit(ac, v)?.[1] ?? wingStations(planform(ac), 1, null);
    return drawVaporMap(p, wing, parts ? probeFromParts(parts) : flat, ac.spec.span / 2);
  });
}

function tailMap(geo: THREE.BufferGeometry, pivotX: number, p: VaporProfile): FittedMap | null {
  const st = surfaceFit(geo, pivotX);
  if (st.length < 3 || p.tail.height <= 0) return null;
  return kept(tailMaps, geo, `${pivotX}:${p.tail.height}:${p.tail.onset}`, () => drawTailMap(st, p.tail.height, p.tail.onset));
}

/**
 * Fit the vapour to a jet now, so its first hard pull costs nothing: the combat renderer calls this as each
 * jet's model is built (the loading screen for the jets a mission starts with). Once per model; a jet of a
 * model already fitted costs a lookup.
 */
export function prepareVaporFit(ac: Aircraft, v: AirframeVisual): void {
  jetMap(ac, v);
  for (const s of vaporSurfaces(v)) tailMap(s.mesh.geometry, s.pivot.position.x, VAPOR_PROFILES[ac.type]);
}

/** a control surface's stations, read straight off its own mesh (in the mesh's own frame) */
function surfaceStations(geo: THREE.BufferGeometry, pivotX: number, ns = 7): Station[] {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const probe = probeFromParts([{ geo }]);
  // the root end is the one nearer the centre line
  const rootMin = Math.abs(pivotX + bb.min.x) < Math.abs(pivotX + bb.max.x);
  const xRoot = rootMin ? bb.min.x : bb.max.x, xTip = rootMin ? bb.max.x : bb.min.x;
  const out: Station[] = [];
  for (let i = 0; i < ns; i++) {
    const x = xRoot + (xTip - xRoot) * Math.min(0.985, i / (ns - 1) + 0.012);
    const runs: [number, number][] = [];
    let runStart: number | null = null;
    const step = 0.1;
    for (let z = bb.min.z - 0.1; z <= bb.max.z + 0.1; z += step) {
      const hit = probe(x, z) !== null;
      if (hit && runStart === null) runStart = z;
      if (!hit && runStart !== null) {
        runs.push([runStart, z - step]);
        runStart = null;
      }
    }
    if (runStart !== null) runs.push([runStart, bb.max.z + 0.1]);
    if (!runs.length) break;
    let best = runs[0];
    for (const r of runs) if (r[1] - r[0] > best[1] - best[0]) best = r;
    const le = best[0], te = best[1];
    if (te - le < 0.15) break;
    const y: number[] = [];
    for (let k = 0; k < 5; k++) y.push(probe(x, le + 0.05 + (te - le - 0.1) * (k / 4)) ?? out[out.length - 1]?.y[k] ?? 0);
    out.push({ x, le, te, y });
  }
  return out;
}

function skinAt(st: Station, c: number): number {
  const cc = Math.min(1, Math.max(0, c));
  const k = cc * 4;
  const k0 = Math.min(3, Math.floor(k));
  return st.y[k0] + (st.y[k0 + 1] - st.y[k0]) * (k - k0);
}

// ============================================================================
// the effect on one jet
// ============================================================================

interface Emitter {
  rope: Rope | null;
  style: RopeStyle;
  /** where the vortex leaves the surface, in the frame of `pivot` (the airframe's body when null) */
  at: THREE.Vector3;
  pivot: THREE.Object3D | null;
  /** the stretch lying on the airframe, leading to the apex */
  head: THREE.Vector3[];
  /** the load at which it shows, and how strong it gets */
  onset: number;
  gain: number;
}

const STEPS = { low: 18, medium: 28, high: 40 };

/**
 * Tiny stand-ins for the vapour (a cloud, a vortex thread, the barrier's cloud). The loading screen draws them
 * once, so the shaders are compiled before the first hard pull or the first barrier break instead of freezing
 * the picture for a moment in the middle of a fight.
 */
export function vaporSamples(): THREE.Object3D[] {
  startVaporNoise();
  const map: VaporMap = { data: new Float32Array(16).fill(0.4), nx: 2, nz: 2, x0: 0, z0: 0, cell: 0.5, mirror: false, y0: 0, y1: 0.4, most: 0.4 };
  const cloud = new VaporCloud(map, mapTexture(map), 0.3, 18);
  cloud.update(1, 0, 0, newVaporLight(), 0);
  cloud.mesh.visible = true;
  const ropes = new VortexRopes(24);
  const r = ropes.create({ w0: 0.2, w1: 1, life: 3, alpha: 0.6, wander: 1 });
  for (let i = 0; i < 4; i++) r.add(new THREE.Vector3(i * 3, 0, -3), 0, 1, 1);
  ropes.update(0, new THREE.Vector3());
  const g = new THREE.Group();
  g.add(cloud.mesh, ropes.mesh);
  return [g, ...shockSamples()];
}

export class VaporFx {
  /** the barrier cloud (in the scene); the surface vapour lives on the airframe itself */
  readonly group = new THREE.Group();
  private shock: ShockCloud;
  /** past Mach 1 (the same hysteresis as the boom), for the cone's stages */
  private shockSup: boolean;
  readonly clouds: VaporCloud[] = [];
  private emitters: Emitter[] = [];
  private profile: VaporProfile;
  private t = Math.random() * 50;
  /** smoothed strengths 0..1 */
  coneK = 0;
  loadK = 0;
  transK = 0;
  private hidden = false;
  /** the load the wing's wake is made by, without the shivers of the ride (G) */
  private lift = 1;
  private flown = 0;

  constructor(
    readonly ac: Aircraft,
    v: AirframeVisual,
    private ropes: VortexRopes | null,
    quality: 'low' | 'medium' | 'high' = 'high',
  ) {
    startVaporNoise();
    const p = (this.profile = VAPOR_PROFILES[ac.type]);
    const steps = STEPS[quality];
    // ---- the sound barrier: a true volume round the jet
    this.shockSup = ac.fm.mach >= 1.0;
    this.shock = new ShockCloud(ac.spec.length, ac.spec.span, quality === 'low' ? 10 : quality === 'medium' ? 14 : 18, p.cone);
    this.group.add(this.shock.group);

    // ---- the cloud over the wings and the back
    const fit = jetMap(ac, v), seed = Math.random();
    this.addCloud(v.body, fit, seed, steps);
    // ---- the threads: over the strakes, and off the wingtips
    const floor = (x: number, z: number) => skinOf(fit.map, x, z);
    const wing = wingFit(ac, v) ?? ([wingStations(planform(ac), -1, null), wingStations(planform(ac), 1, null)] as WingFit);
    for (const side of [-1, 1] as const) {
      for (const vx of p.vortices) {
        const pts = vx.path.map(([x, h, z]) => new THREE.Vector3(x * side, floor(x, z) + h, z));
        this.emitters.push({
          rope: null, at: pts[pts.length - 1], pivot: null, head: pts.slice(0, -1).reverse(), onset: vx.onset, gain: vx.strength,
          style: { w0: vx.width[0], w1: vx.width[1], life: vx.life, alpha: 0.5, wander: 0.9 },
        });
      }
      const st = wing[side < 0 ? 0 : 1];
      if (st.length < 2) continue;
      const tip = st[st.length - 1];
      this.emitters.push({
        // (it leaves near the back of the tip)
        rope: null, at: new THREE.Vector3(tip.x, skinAt(tip, 0.7) + 0.04, tip.le + 0.8 * (tip.te - tip.le)), pivot: null, head: [], onset: p.tip.onset, gain: p.tip.strength,
        style: { w0: 0.12, w1: 0.95, life: p.tip.life, alpha: 0.9, wander: 0.5, tip: { side, out: Math.abs(tip.x), seed: seed * 50 } },
      });
    }
    // ---- tailplanes and canards, each on its own pivot so the vapour moves with it
    for (const surf of vaporSurfaces(v)) {
      const x = surf.pivot.position.x, m = tailMap(surf.mesh.geometry, x, p);
      if (!m) continue;
      this.addCloud(surf.pivot, m, seed + x, Math.round(steps * 0.6));
      const st = surfaceFit(surf.mesh.geometry, x), tip = st[st.length - 1];
      if (p.tail.thread > 0)
        this.emitters.push({
          rope: null, at: new THREE.Vector3(tip.x, skinAt(tip, 0.6) + 0.03, tip.le + 0.8 * (tip.te - tip.le)), pivot: surf.pivot, head: [], onset: Math.max(0.1, p.tail.onset - 0.2), gain: p.tail.thread,
          style: { w0: 0.08, w1: 0.6, life: 1.6, alpha: 0.75, wander: 0.6 },
        });
    }
    // (the barrier cloud and its rings each show and hide themselves)
  }

  private addCloud(parent: THREE.Object3D, m: FittedMap, seed: number, steps: number): void {
    if (m.map.most <= 0.01) return;
    m.tex ??= mapTexture(m.map);
    const c = new VaporCloud(m.map, m.tex, seed, steps, this.profile.density, this.profile.veil);
    parent.add(c.mesh);
    this.clouds.push(c);
  }

  /** hide everything (a wreck, a jet that is not drawn) */
  setHidden(h: boolean): void {
    this.hidden = h;
    if (!h) return;
    for (const c of this.clouds) c.mesh.visible = false;
    this.shock.setHidden(true);
  }

  /** follow the jet; `now` is a steady clock (s) */
  update(dt: number, light: VaporLight, now: number): void {
    const fm = this.ac.fm;
    this.t += dt;
    const alt = fm.pos.y;
    const hum = light.humidity;
    // damp low air makes vapour; high up there is too little water in it
    const damp = (1 - smoothstep(3500, 7500, alt)) * hum;
    // on the wings the day counts for more: a jet that is wrapped in cloud on a wet day shows a wisp or two on a dry one (GUESS)
    const wet = wetness(alt, hum);
    // the barrier's cloud wants moist air, but even high and dry the shock makes a thin veil of ice crystals,
    // never quite none up to about 12 km
    const shockDamp = Math.max(damp, 0.45 * (1 - smoothstep(9500, 13500, alt)));
    const m = fm.mach;
    const flying = !fm.onGround && this.ac.alive && !this.hidden;
    const g = fm.nz;
    const alpha = fm.alpha * (180 / Math.PI);
    const fast = smoothstep(95, 150, fm.tas), p = this.profile;
    // the load: from the first wisp to a full shroud as this jet pulls harder; a high angle of attack does it too
    const pull = Math.min(1, Math.max(0, (g - p.g[0]) / (p.g[1] - p.g[0]))) * fast;
    const hiA = smoothstep(13, 26, alpha) * smoothstep(55, 90, fm.tas) * (1 - smoothstep(48, 62, alpha));
    const loadWant = !flying ? 0 : Math.min(1, Math.max(pull, 0.85 * p.aoa * hiA) * wet);
    const transWant = !flying ? 0 : smoothstep(0.86, 0.95, m) * (1 - smoothstep(1.04, 1.14, m)) * Math.min(1, damp);
    // (a small cone forms at Mach 0.96, explodes at Mach 1, is small again by 1.015, and fully gone by 1.07 (fading from 1.05); backwards when slowing)
    const coneWant = !flying ? 0 : smoothstep(0.945, 0.965, m) * (1 - smoothstep(1.05, 1.07, m)) * Math.min(1, shockDamp);
    // vapour forms and clears quickly, with a flicker as conditions wander
    const k = 1 - Math.exp(-dt * 8);
    this.coneK += (coneWant - this.coneK) * k;
    // (on the wings it flashes up and is gone again in a few frames)
    this.loadK += (loadWant - this.loadK) * (1 - Math.exp(-dt * (loadWant > this.loadK ? 14 : 11)));
    this.transK += (transWant - this.transK) * k;

    // ---- the cloud on the jet
    const on = (this.loadK > 0.015 || this.transK > 0.015) && vaporNoiseReady() && !this.hidden;
    // the flicker: strongest while the cloud is only just forming, calmer when the jet is well wrapped
    const amp = 0.42 * smoothstep(0, 0.25, this.loadK) * (1 - 0.6 * this.loadK);
    const flickL = amp * flicker(this.t, 0), flickR = amp * flicker(this.t, 37.7);
    for (const c of this.clouds) {
      c.mesh.visible = on;
      if (on) c.update(this.loadK, this.transK * 0.8, this.shock.shockZ(m), light, now, flickL, flickR);
    }

    // ---- the sound barrier
    const noise = vaporNoiseReady();
    const shockFlick = 0.96 + 0.04 * Math.sin(this.t * 23.0) * Math.sin(this.t * 7.3 + 1.0);
    // the crossing of Mach 1 sets the cone off (the boom fires on the same crossing: game.watchBarrier)
    if (!flying) this.shockSup = m >= 1.0;
    else if (!this.shockSup && m >= 1.0) {
      this.shockSup = true;
      if (shockDamp > 0.08) this.shock.burst(1);
    } else if (this.shockSup && m < 0.995) {
      this.shockSup = false;
      if (shockDamp > 0.08) this.shock.burst(0.6);
    }
    this.shock.update(dt, now, fm.pos, fm.quat, m, Math.min(1, this.coneK * shockFlick), light, noise && !this.hidden, this.shockSup);

    // ---- the vortex ropes
    if (this.ropes) {
      const spacing = Math.max(3, fm.tas * 0.035);
      // (the wing leaves its lift in the air as a pair of vortices: they carry the threads along)
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(fm.quat), lift = new THREE.Vector3().crossVectors(right, fm.vel).normalize();
      this.lift += (Math.max(0, g) - this.lift) * (1 - Math.exp(-dt * 4));
      const air: RopeAir = { right, lift, pair: wakePair(this.ac.spec.span, this.ac.spec.wingArea, fm.mass * 9.81 * this.lift, atmosphere(alt).rho, fm.tas), flown: (this.flown += fm.vel.length() * dt) };
      for (const e of this.emitters) {
        const str = e.gain * smoothstep(e.onset, e.onset + 0.35, this.loadK + 0.6 * (e.at.x < 0 ? flickL : flickR));
        if (str < 0.03 || this.hidden) {
          if (e.rope) {
            e.rope.emitting = false;
            e.rope = null;
          }
          continue;
        }
        if (!e.rope) e.rope = this.ropes.create(e.style);
        e.rope.add(this.toWorld(e.at, e.pivot), now, str, spacing, air);
        e.rope.head = e.head.map((h) => this.toWorld(h, e.pivot));
        e.rope.headStrength = str;
      }
    }
  }

  /** a point in a surface's frame (the body's when `pivot` is null) in the world */
  private toWorld(p: THREE.Vector3, pivot: THREE.Object3D | null): THREE.Vector3 {
    const fm = this.ac.fm;
    const q = p.clone();
    if (pivot) q.applyQuaternion(pivot.quaternion).add(pivot.position);
    return q.applyQuaternion(fm.quat).add(fm.pos);
  }

  dispose(): void {
    this.shock.dispose();
    this.group.removeFromParent();
    for (const c of this.clouds) c.dispose();
    this.clouds.length = 0;
    for (const e of this.emitters) if (e.rope) e.rope.emitting = false;
    this.emitters.length = 0;
  }
}

/** how readily the air over the wings turns to cloud: 1 on an ordinary day low down, much less on a dry one (GUESS) */
export function wetness(alt: number, hum: number): number {
  return Math.max(0, (1 - smoothstep(2500, 7500, alt)) * (hum < 1 ? 1 - (1 - hum) * 3.8 : 1 + (hum - 1) * 1.35));
}

/** an uneven flicker, -1..1: several beats a second that never repeat in step */
export function flicker(t: number, seed: number): number {
  const a = Math.sin(t * 19.3 + seed) * Math.sin(t * 7.1 + seed * 1.3), b = Math.sin(t * 31.7 + seed * 2.1) * Math.sin(t * 4.3 + seed * 0.7);
  return 0.6 * a + 0.4 * b;
}

/** the height of the cloud's floor over a spot of the jet's plan */
function skinOf(m: VaporMap, x: number, z: number): number {
  const i = Math.min(m.nx - 1, Math.max(0, Math.round((Math.abs(x) - m.x0) / m.cell))), j = Math.min(m.nz - 1, Math.max(0, Math.round((z - m.z0) / m.cell)));
  return m.data[(j * m.nx + i) * 4];
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
