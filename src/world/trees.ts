// Scattered trees over every island: conifers on Samos' hills, umbrella pines
// and cypresses on Capri, sparse pines and broadleaves on Skye, Jade's five
// tropical species (tropicTrees.ts) over the archipelago. Tree cells
// (1 km squares) are generated in the workers; the visible set is packed
// into a few instanced meshes around a floating origin.

import * as THREE from 'three';
import { applyTerrainLight } from '../render/terrainLight';
import { WorkerPool } from './workerPool';
import { TreeResult, TREE_STRIDE } from './terrainGen';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { srgbToLinear } from '../core/math';
import { activeMap } from './islands';
import { buildTropicTree, tropicTint, TreeLod } from './tropicTrees';
import { TreeImpostors } from './treeImpostors';
import { getFoliageAtlas } from './treeAtlas';

const CELL = 1024;
const SPACING = 30;
/** the oases' palm groves stand closer together than any forest */
const DUNE_SPACING = 13;
/** Jade's forests stand close: a tree may grow on every point of a 10 m grid (terrainGen buildJadeTrees) */
const JADE_SPACING = 10;
const KINDS = 14;

/** the species each theater grows (see treeKind): only these get meshes */
function kindsHere(): number[] {
  if (activeMap.id === 'jade') return [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
  if (activeMap.id === 'triad') return [0, 1, 2, 3];
  // (the Dune Sea: palms round the oases)
  if (activeMap.id === 'dune') return [4];
  return [];
}
const NEAR_CAP = 60000;
const FAR_CAP = 60000;
const FAR_FRACTION = 0.4;
/** Jade: the share of its (much denser) trees still drawn beyond the near range */
const JADE_FAR_FRACTION = 0.22;
/** Jade: each mesh's instance buffer starts this big and doubles when it fills (nine species, two shapes each) */
const JADE_START_CAP = 4096;
/** Jade: the merged jungle patches are drawn out to this share of the near range (the canopy shell beyond) */
const JADE_PATCH_REACH = 0.65;
/**
 * Only the trees within this share of the near range get the full-detail shape; beyond it (where a tree
 * is a few pixels tall) the simple far shape, with no trees left out until the far ring.
 */
const DETAIL_SHARE = 0.35;
/**
 * Jade: only the trees within this share of the near range get the full shape (every branch and
 * leaf cluster); out to the detail share the mid one, beyond it the far one.
 */
const JADE_FULL_SHARE = 0.08;
/**
 * Jade: beyond these shares of the near range a tree is an impostor (one camera-facing quad, see
 * treeImpostors.ts) instead of its far shape: the single trees past the near range (a few pixels
 * tall there), the jungle patches (100 triangles each) from a little under half of it.
 */
const JADE_IMP_SINGLE = 1.0;
const JADE_IMP_PATCH = 0.42;
/** at most this many impostors (every species together) */
const IMP_CAP = 240000;
/** the impostors' slot after every species' full, mid and far ones */
const IMP_SLOT = KINDS * 3;
/** trees this close are always drawn, whichever way the camera looks (m) */
const KEEP_ALL = 600;
/** Jade: looking back from a fast jet shows the forest it just crossed, not a bare ring (m) */
const JADE_KEEP_ALL = 1300;
/** extra angle drawn beyond each edge of the view, so turning never shows a gap before the next rebuild (rad) */
const VIEW_MARGIN = 0.45;
/** rebuild once the view has turned this far since the last one (rad) */
const TURN_REBUILD = 0.2;
/**
 * Distance rings the trees are drawn in, nearest first: a crown hidden behind a nearer one is then
 * thrown away by the depth test before it is shaded (looking across a forest, most of them are).
 */
const RINGS = 32;

interface Cell {
  i: number;
  j: number;
  cx: number;
  cz: number;
  state: 'pending' | 'ready';
  data: Float32Array | null;
  count: number;
  lastUsed: number;
  cancel: (() => void) | null;
  /** floats per tree in data */
  stride: number;
  /** (Jade) per tree: cos and sin of its turn, and its foliage tint, worked out once when the cell arrives */
  trig?: Float32Array;
  tint?: Float32Array;
}

function colorize(geo: THREE.BufferGeometry, r: number, g: number, b: number, vary = 0.08): THREE.BufferGeometry {
  const n = geo.attributes.position.count;
  const cols = new Float32Array(n * 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    const k = 1 + vary * Math.sin(i * 12.9898 + y * 0.7);
    cols[i * 3] = srgbToLinear(r * k);
    cols[i * 3 + 1] = srgbToLinear(g * k);
    cols[i * 3 + 2] = srgbToLinear(b * k);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

function nonIndexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  return ng;
}

function trunk(h: number, r: number, seg: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r * 0.7, r, h, seg, 1, true);
  g.translate(0, h / 2, 0);
  return colorize(nonIndexed(g), 0.28, 0.2, 0.14, 0.05);
}

function cone(radius: number, height: number, y: number, seg: number, c: [number, number, number]): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(radius, height, seg, 1, false);
  g.translate(0, y + height / 2, 0);
  return colorize(nonIndexed(g), c[0], c[1], c[2]);
}

function blob(radius: number, y: number, sy: number, detail: number, c: [number, number, number]): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  g.scale(1, sy, 1);
  g.translate(0, y, 0);
  return colorize(nonIndexed(g), c[0], c[1], c[2], 0.12);
}

function buildTreeGeometry(kind: number, far: boolean | TreeLod): THREE.BufferGeometry {
  if (kind >= 4) return buildTropicTree(kind, far);
  far = far === true || far === 2;
  const seg = far ? 5 : 8;
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 0) {
    // conifer / Samian pine
    parts.push(trunk(5, 0.35, far ? 4 : 6));
    const g1: [number, number, number] = [0.12, 0.2, 0.1];
    const g2: [number, number, number] = [0.14, 0.23, 0.11];
    if (far) {
      parts.push(cone(3.4, 13, 3, seg, g1));
    } else {
      parts.push(cone(3.6, 7, 3, seg, g1));
      parts.push(cone(2.9, 6.5, 6.5, seg, g2));
      parts.push(cone(2.0, 6, 10.5, seg, g1));
    }
  } else if (kind === 1) {
    // umbrella / stone pine
    parts.push(trunk(8, 0.4, far ? 4 : 6));
    parts.push(blob(5.2, 9, 0.38, far ? 0 : 1, [0.16, 0.25, 0.12]));
  } else if (kind === 2) {
    // Mediterranean cypress
    parts.push(trunk(2, 0.3, 4));
    parts.push(cone(1.4, 15, 1, seg, [0.09, 0.17, 0.09]));
    if (!far) parts.push(blob(1.5, 4, 1.6, 0, [0.1, 0.18, 0.1]));
  } else {
    // broadleaf (oak / plane)
    parts.push(trunk(4.5, 0.4, far ? 4 : 6));
    parts.push(blob(3.8, 7, 0.85, far ? 0 : 1, [0.2, 0.28, 0.12]));
    if (!far) parts.push(blob(2.6, 8.8, 0.8, 0, [0.22, 0.31, 0.13]));
  }
  const merged = mergeGeometries(parts, false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

export class TreeSystem {
  private cells = new Map<string, Cell>();
  /** per kind (null: a species this theater does not grow) */
  private near: (THREE.InstancedMesh | null)[] = [];
  /** (Jade) the mid level of detail between the near and far shapes */
  private mid: (THREE.InstancedMesh | null)[] = [];
  private far: (THREE.InstancedMesh | null)[] = [];
  private meshes: THREE.InstancedMesh[] = [];
  /** each tree carries its own foliage colour (Jade) */
  private tinted = false;
  /** share of the near range drawn in full detail (Jade's crowns are bigger and richer: a little less of it) */
  private detailShare = DETAIL_SHARE;
  /** the trees to draw this time round (cell, tree, mesh slot, distance ring), sorted nearest first */
  private vis = { cell: new Uint16Array(65536), tree: new Uint32Array(65536), slot: new Uint8Array(65536), ring: new Uint8Array(65536) };
  private order = new Uint32Array(65536);
  private ringCount = new Uint32Array((KINDS * 3 + 1) * RINGS);
  /** Jade: the far ring's impostors (null on every other map) */
  private imp: TreeImpostors | null = null;
  private cellList: Cell[] = [];
  private nearR = 2600;
  private farR = 7000;
  private origin = new THREE.Vector3();
  private dirty = true;
  private lastBuildPos = new THREE.Vector3(1e12, 0, 0);
  private lastBuildTime = 0;
  private frame = 0;
  private pendingCount = 0;
  /** the view the visible set was built for: horizontal heading, pitch, and the half-width it covers (rad) */
  private view = { heading: 0, pitch: 0, half: Math.PI, cull: false };
  private built = { heading: 1e9, pitch: 1e9 };
  private readonly m = new THREE.Matrix4();
  /**
   * The Jade Archipelago: dense forests, trees sorted in each cell by their level-of-detail
   * number, cells streamed in the same queue order as the terrain (not after all of it), the
   * visible set rebuilt more often and centred a little ahead of a fast camera.
   */
  private jade = false;
  /** share of the trees drawn at all (Jade: fewer on the lower graphics settings) */
  private density = 1;
  private farFraction = FAR_FRACTION;
  private keepAll = KEEP_ALL;
  /** the camera's velocity, measured between frames (m/s), and where it was */
  private vel = new THREE.Vector3();
  private prevCam = new THREE.Vector3(1e12, 0, 0);
  private prevT = 0;
  private lead = new THREE.Vector3();
  enabled = true;

  constructor(
    private pool: WorkerPool,
    scene: THREE.Scene,
  ) {
    const kinds = kindsHere();
    this.tinted = activeMap.id === 'jade';
    this.jade = activeMap.id === 'jade';
    // (Jade: leaves and needles are cut out of the foliage atlas, seen from both sides; alpha to
    // coverage softens their edges where there is multisampling)
    const mat = this.jade
      ? new THREE.MeshLambertMaterial({ vertexColors: true, map: getFoliageAtlas(), side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true })
      : new THREE.MeshLambertMaterial({ vertexColors: true });
    applyTerrainLight(mat);
    if (this.jade) {
      this.farFraction = JADE_FAR_FRACTION;
      this.keepAll = JADE_KEEP_ALL;
    }
    if (this.tinted) this.detailShare = 0.25;
    if (this.tinted) {
      // each tree's own colour tints only its foliage (green-dominant vertex colours), not its wood
      const lit = mat.onBeforeCompile;
      mat.onBeforeCompile = (shader, renderer) => {
        lit(shader, renderer);
        // a leaf card's normal is bent out from its crown whichever side of it is seen: not turned round
        // for the back face (the trunks are closed tubes, their back faces hidden)
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
        shader.vertexShader = shader.vertexShader.replace(
          '#include <color_vertex>',
          `vColor = vec4( 1.0 );
          vColor.rgb *= color;
          #ifdef USE_INSTANCING_COLOR
            vColor.rgb = mix( vColor.rgb, vColor.rgb * instanceColor.rgb, step( color.r * 1.05, color.g ) );
          #endif`,
        );
      };
      mat.customProgramCacheKey = () => 'trees-tinted-cards';
    }
    for (let k = 0; k < KINDS; k++) {
      if (!kinds.includes(k)) {
        this.near.push(null);
        this.mid.push(null);
        this.far.push(null);
        continue;
      }
      const n = new THREE.InstancedMesh(buildTreeGeometry(k, 0), mat, this.jade ? JADE_START_CAP : NEAR_CAP);
      const md = this.jade ? new THREE.InstancedMesh(buildTreeGeometry(k, 1), mat, JADE_START_CAP) : null;
      const f = new THREE.InstancedMesh(buildTreeGeometry(k, 2), mat, this.jade ? JADE_START_CAP : FAR_CAP);
      for (const im of md ? [n, md, f] : [n, f]) {
        im.count = 0;
        im.frustumCulled = false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (this.tinted) {
          im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.instanceMatrix.count * 3).fill(1), 3);
          im.instanceColor.setUsage(THREE.DynamicDrawUsage);
        }
        im.receiveShadow = true;
        im.castShadow = false;
        // before the ground: the ground hidden behind the crowns (its shader is the costliest) is then
        // skipped by the depth test instead of shaded and painted over
        im.renderOrder = -1;
        im.name = 'trees';
        scene.add(im);
        this.meshes.push(im);
      }
      this.near.push(n);
      this.mid.push(md);
      this.far.push(f);
    }
    if (this.jade) {
      this.imp = new TreeImpostors(kinds, (k) => buildTreeGeometry(k, true), JADE_START_CAP);
      scene.add(this.imp.mesh);
      this.meshes.push(this.imp.mesh);
    }
  }

  setRanges(near: number, far: number): void {
    this.nearR = near;
    this.farR = far;
    // (Jade: the lower settings, with their shorter ranges, also draw fewer of the trees)
    if (this.jade) this.density = Math.min(1, Math.max(0.45, near / 2600));
    this.dirty = true;
  }

  isSettled(): boolean {
    return this.pendingCount === 0;
  }

  /**
   * `look` (the camera's forward direction) and `halfWidth` (half its horizontal field of view, rad):
   * only the trees in front of the camera are drawn (they are half the scene's triangles). Without
   * them every tree in range is drawn (loading screens).
   */
  update(cam: THREE.Vector3, look?: THREE.Vector3, halfWidth = Math.PI): void {
    this.frame++;
    const high = cam.y > 12000;
    for (const im of this.meshes) im.visible = this.enabled && !high && im.count > 0;
    if (!this.enabled || high) return;

    // Horizontal range shrinks naturally with altitude in the far ring check below.
    const ci = Math.round(cam.x / CELL);
    const cj = Math.round(cam.z / CELL);
    const rc = Math.ceil(this.farR / CELL) + 1;
    for (let dj = -rc; dj <= rc; dj++) {
      for (let di = -rc; di <= rc; di++) {
        const i = ci + di, j = cj + dj;
        const cx = i * CELL, cz = j * CELL;
        const dx = Math.max(0, Math.abs(cam.x - cx) - CELL / 2);
        const dz = Math.max(0, Math.abs(cam.z - cz) - CELL / 2);
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d > this.farR) continue;
        const key = i + ',' + j;
        let c = this.cells.get(key);
        if (!c) {
          c = { i, j, cx, cz, state: 'pending', data: null, count: 0, lastUsed: this.frame, cancel: null, stride: TREE_STRIDE };
          this.cells.set(key, c);
          this.pendingCount++;
          const cell = c;
          const spacing = activeMap.id === 'dune' ? DUNE_SPACING : this.jade ? JADE_SPACING : SPACING;
          // (Jade: the cells near the camera are queued among the terrain tiles, not behind every one of them)
          const prio = this.jade ? 0.4 + d / 1500 : 50 + d / CELL;
          const h = this.pool.submit({ type: 'trees', cx, cz, size: CELL, spacing }, prio, (res) => {
            const r = res as TreeResult;
            cell.data = r.data;
            cell.count = r.count;
            cell.stride = r.stride ?? TREE_STRIDE;
            if (this.jade) this.prepare(cell);
            cell.state = 'ready';
            cell.cancel = null;
            this.pendingCount--;
            this.dirty = true;
          });
          c.cancel = h.cancel;
        }
        c.lastUsed = this.frame;
      }
    }

    // evict old cells
    if (this.frame % 120 === 0) {
      for (const [k, c] of this.cells) {
        if (this.frame - c.lastUsed > 300) {
          if (c.cancel) {
            c.cancel();
            this.pendingCount--;
          }
          this.cells.delete(k);
        }
      }
    }

    // which way the camera looks: level-ish views only draw the trees in front; looking steeply down
    // (or up) the ground in view spreads all round, so everything in range is drawn
    const v = this.view;
    if (look) {
      v.heading = Math.atan2(look.x, look.z);
      v.pitch = Math.asin(THREE.MathUtils.clamp(look.y, -1, 1));
      v.half = Math.min(Math.PI, halfWidth + VIEW_MARGIN);
      v.cull = Math.abs(v.pitch) < 0.6 && v.half < Math.PI * 0.95;
    } else v.cull = false;
    let turn = Math.abs(v.heading - this.built.heading);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    const turned = v.cull !== (this.built.heading < 1e8) || (v.cull && (turn > TURN_REBUILD || Math.abs(v.pitch - this.built.pitch) > TURN_REBUILD));
    const now = performance.now();
    let centre = cam;
    let moveLimit = 220;
    if (this.jade) {
      // a fast jet: the set is centred a third of a second ahead and rebuilt every ~100 m, so the
      // full-detail trees and the forest close by never trail behind it
      const dtm = (now - this.prevT) / 1000;
      if (dtm > 0.005 && dtm < 0.5 && this.prevCam.x < 1e11) this.vel.subVectors(cam, this.prevCam).divideScalar(dtm);
      else if (dtm >= 0.5) this.vel.set(0, 0, 0);
      this.prevCam.copy(cam);
      this.prevT = now;
      const sp = Math.hypot(this.vel.x, this.vel.z);
      // (only when looking the way it flies: looking back, the detail stays round the camera)
      const facing = look && sp > 1 ? Math.max(0, (look.x * this.vel.x + look.z * this.vel.z) / (sp * Math.max(1e-3, Math.hypot(look.x, look.z)))) : 1;
      const ahead = Math.min(0.33 * sp, 250) * facing;
      centre = this.lead.set(cam.x + (sp > 1 ? (this.vel.x / sp) * ahead : 0), cam.y, cam.z + (sp > 1 ? (this.vel.z / sp) * ahead : 0));
      moveLimit = 110;
    }
    const moved = centre.distanceTo(this.lastBuildPos);
    if ((this.dirty && now - this.lastBuildTime > 250) || moved > moveLimit || turned) {
      this.rebuild(centre);
      this.lastBuildTime = now;
    }
  }

  private rebuild(cam: THREE.Vector3): void {
    this.dirty = false;
    this.lastBuildPos.copy(cam);
    this.origin.set(Math.round(cam.x / 256) * 256, 0, Math.round(cam.z / 256) * 256);
    // trees per species and level of detail (full, mid, far)
    const counts = [new Array(KINDS).fill(0), new Array(KINDS).fill(0), new Array(KINDS).fill(0)];
    const near2 = this.nearR * this.nearR;
    const far2 = this.farR * this.farR;
    const detail2 = near2 * this.detailShare * this.detailShare;
    // (Jade: the full shapes only close by; every other map has no mid level, its near shapes reach the detail share)
    const full2 = this.jade ? near2 * JADE_FULL_SHARE * JADE_FULL_SHARE : detail2;
    const e = this.m.elements;
    const v = this.view;
    const cull = v.cull;
    this.built.heading = cull ? v.heading : 1e9;
    this.built.pitch = v.pitch;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    const cosHalf = Math.cos(v.half);
    const keep2 = this.keepAll * this.keepAll;
    const farFrac = this.farFraction * this.density;
    const dens = this.density;
    const sorted = this.jade;
    const patch2 = (this.nearR * JADE_PATCH_REACH) ** 2;
    const imp = this.imp;
    const impSingle2 = (this.nearR * JADE_IMP_SINGLE) ** 2;
    const impPatch2 = (this.nearR * JADE_IMP_PATCH) ** 2;
    let impCount = 0;
    // 1. which trees, in which mesh and distance ring
    const vis = this.vis;
    const cells = this.cellList;
    cells.length = 0;
    let n = 0;
    const ringK = RINGS / this.farR;
    const rc = this.ringCount;
    rc.fill(0);
    for (const c of this.cells.values()) {
      if (c.state !== 'ready' || !c.data || c.count === 0) continue;
      const dx = Math.max(0, Math.abs(cam.x - c.cx) - CELL / 2);
      const dz = Math.max(0, Math.abs(cam.z - c.cz) - CELL / 2);
      if (dx * dx + dz * dz > far2) continue;
      // a whole cell well behind the view: skip it without looking at its trees
      if (cull) {
        const ccx = c.cx - cam.x, ccz = c.cz - cam.z;
        const cl = Math.hypot(ccx, ccz);
        if (cl > CELL * 0.75 + this.keepAll && (ccx * fx + ccz * fz) / cl < Math.cos(Math.min(Math.PI, v.half + Math.asin(Math.min(1, (CELL * 0.75) / cl))))) continue;
      }
      const ci = cells.length;
      cells.push(c);
      const d = c.data;
      // (Jade's cells hold their trees sorted by level-of-detail number: a cell wholly beyond the near
      // range needs only the first share of them, and none past the density this setting draws)
      const cd2 = dx * dx + dz * dz;
      // (on the lower settings the single trees are thinned, but never the jungle patches: within their
      // reach every one is kept, or the roof would have holes right by the camera)
      const thinSingles = sorted && dens < 1 && cd2 < patch2;
      const lim = sorted ? (cd2 >= near2 ? this.farShare(Math.sqrt(cd2), farFrac) : thinSingles ? 2 : dens) : 2;
      const st = c.stride;
      for (let t = 0; t < c.count; t++) {
        const b = t * st;
        if (d[b + 6] > lim) break;
        const x = d[b] + c.cx, z = d[b + 2] + c.cz;
        const ddx = x - cam.x, ddz = z - cam.z;
        const dd = ddx * ddx + ddz * ddz;
        if (dd > far2) continue;
        if (cull && dd > keep2 && ddx * fx + ddz * fz < cosHalf * Math.sqrt(dd)) continue;
        const kind = d[b + 5] | 0;
        if (thinSingles && kind !== 13 && d[b + 6] > dens) continue;
        // (Jade's merged jungle patches only out to the near range: past it the canopy shell is the roof)
        if (kind === 13 && dd > patch2) continue;
        const isNear = dd < detail2;
        const lod = dd < full2 ? 0 : isNear ? 1 : 2;
        if (dd >= near2 && d[b + 6] > (sorted ? this.farShare(Math.sqrt(dd), farFrac) : FAR_FRACTION)) continue;
        // (Jade: the far ring as impostors)
        const asImp = imp !== null && !isNear && dd >= (kind === 13 ? impPatch2 : impSingle2);
        if (!asImp && !this.meshOf(kind, lod)) continue;
        if (n === vis.cell.length) this.growVis();
        const slot = asImp ? IMP_SLOT : kind * 3 + lod;
        const ring = Math.min(RINGS - 1, (Math.sqrt(dd) * ringK) | 0);
        vis.cell[n] = ci;
        vis.tree[n] = t;
        vis.slot[n] = slot;
        vis.ring[n] = ring;
        rc[slot * RINGS + ring]++;
        n++;
      }
    }
    // 2. nearest first within each mesh (a counting sort by ring)
    let acc = 0;
    for (let k = 0; k < rc.length; k++) {
      const c = rc[k];
      rc[k] = acc;
      acc += c;
    }
    if (this.order.length < n) this.order = new Uint32Array(vis.cell.length);
    const order = this.order;
    for (let i = 0; i < n; i++) order[rc[vis.slot[i] * RINGS + vis.ring[i]]++] = i;
    // 3. write them out in that order
    for (let o = 0; o < n; o++) {
      const i = order[o];
      const c = cells[vis.cell[i]];
      const d = c.data!;
      const b = vis.tree[i] * c.stride;
      const slot = vis.slot[i];
      if (slot === IMP_SLOT) {
        // an impostor: where it stands, its size and its foliage tint
        if (impCount >= IMP_CAP || !imp) continue;
        if (impCount >= imp.capacity) imp.grow(IMP_CAP);
        const t = vis.tree[i];
        const tint = c.tint;
        imp.set(impCount++, d[b] + c.cx - this.origin.x, d[b + 1], d[b + 2] + c.cz - this.origin.z, d[b + 3] * 1.1, d[b + 5] | 0, tint ? tint[t * 3] : 1, tint ? tint[t * 3 + 1] : 1, tint ? tint[t * 3 + 2] : 1);
        continue;
      }
      const kind = (slot / 3) | 0;
      const lod = slot - kind * 3;
      const isNear = lod < 2;
      const im = this.meshOf(kind, lod)!;
      const idx = counts[lod][kind];
      // (over the cap the farthest go, not just any)
      if (idx >= (isNear ? NEAR_CAP : FAR_CAP)) continue;
      if (idx >= im.instanceMatrix.count) this.grow(im, isNear ? NEAR_CAP : FAR_CAP);
      counts[lod][kind]++;
      const ddx = d[b] + c.cx - cam.x, ddz = d[b + 2] + c.cz - cam.z;
      const dd = ddx * ddx + ddz * ddz;
      const s = d[b + 3] * (isNear ? 1 : dd < near2 ? 1.05 : 1.15);
      const rot = d[b + 4];
      if (c.trig) {
        // (Jade: thousands more trees; straight into the buffers, nothing worked out twice)
        const t = vis.tree[i];
        const cs = c.trig[t * 2] * s, sn = c.trig[t * 2 + 1] * s;
        const a = im.instanceMatrix.array as Float32Array, o16 = idx * 16;
        // (a jungle patch leans with the slope it stands on, so all its crowns hug the ground)
        const gx = d[b + 7], gz = d[b + 8];
        a[o16] = cs; a[o16 + 1] = gx * cs - gz * sn; a[o16 + 2] = -sn; a[o16 + 3] = 0;
        a[o16 + 4] = 0; a[o16 + 5] = s; a[o16 + 6] = 0; a[o16 + 7] = 0;
        a[o16 + 8] = sn; a[o16 + 9] = gx * sn + gz * cs; a[o16 + 10] = cs; a[o16 + 11] = 0;
        a[o16 + 12] = d[b] + c.cx - this.origin.x; a[o16 + 13] = d[b + 1]; a[o16 + 14] = d[b + 2] + c.cz - this.origin.z; a[o16 + 15] = 1;
        if (im.instanceColor && c.tint) {
          const ca = im.instanceColor.array as Float32Array;
          ca[idx * 3] = c.tint[t * 3];
          ca[idx * 3 + 1] = c.tint[t * 3 + 1];
          ca[idx * 3 + 2] = c.tint[t * 3 + 2];
        }
        continue;
      }
      const cs = Math.cos(rot) * s, sn = Math.sin(rot) * s;
      e[0] = cs; e[1] = 0; e[2] = -sn; e[3] = 0;
      e[4] = 0; e[5] = s; e[6] = 0; e[7] = 0;
      e[8] = sn; e[9] = 0; e[10] = cs; e[11] = 0;
      e[12] = d[b] + c.cx - this.origin.x; e[13] = d[b + 1]; e[14] = d[b + 2] + c.cz - this.origin.z; e[15] = 1;
      im.instanceMatrix.array.set(e, idx * 16);
      if (this.tinted && im.instanceColor) tropicTint(kind, rot, d[b + 6], im.instanceColor.array as Float32Array, idx * 3);
    }
    imp?.finish(impCount, this.origin, this.enabled);
    for (let k = 0; k < KINDS; k++) {
      for (const [im, cnt] of [
        [this.near[k], counts[0][k]],
        [this.mid[k], counts[1][k]],
        [this.far[k], counts[2][k]],
      ] as [THREE.InstancedMesh | null, number][]) {
        if (!im) continue;
        im.count = cnt;
        im.visible = this.enabled && cnt > 0;
        im.position.copy(this.origin);
        im.updateMatrix();
        im.instanceMatrix.clearUpdateRanges();
        im.instanceMatrix.addUpdateRange(0, cnt * 16);
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) {
          im.instanceColor.clearUpdateRanges();
          im.instanceColor.addUpdateRange(0, cnt * 3);
          im.instanceColor.needsUpdate = true;
        }
      }
    }
  }

  /** a species' mesh at a level of detail (0 full, 1 mid, 2 far); null where this map has none */
  private meshOf(kind: number, lod: number): THREE.InstancedMesh | null {
    return lod === 0 ? this.near[kind] : lod === 1 ? this.mid[kind] : this.far[kind];
  }

  /**
   * (Jade) the share of the trees drawn at distance d beyond the near range: thinning out toward
   * the far edge (there each tree is a dot or two; the ground's own canopy texture carries the forest).
   */
  private farShare(d: number, farFrac: number): number {
    const t = Math.min(1, Math.max(0, (d - this.nearR) / Math.max(1, this.farR - this.nearR)));
    return farFrac * (1 - 0.7 * t * t * (3 - 2 * t));
  }

  /** (Jade) a newly arrived cell: each tree's turn and tint, once. */
  private prepare(c: Cell): void {
    const d = c.data!;
    const n = c.count;
    c.trig = new Float32Array(n * 2);
    c.tint = new Float32Array(n * 3);
    for (let t = 0; t < n; t++) {
      const b = t * c.stride;
      c.trig[t * 2] = Math.cos(d[b + 4]);
      c.trig[t * 2 + 1] = Math.sin(d[b + 4]);
      tropicTint(d[b + 5] | 0, d[b + 4], d[b + 6], c.tint, t * 3);
    }
  }

  /** Jade: double a mesh's instance buffers (they start small: most species are few in most views). */
  private grow(im: THREE.InstancedMesh, cap: number): void {
    const n = Math.min(cap, im.instanceMatrix.count * 2);
    const m = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16);
    m.array.set(im.instanceMatrix.array);
    m.setUsage(THREE.DynamicDrawUsage);
    im.instanceMatrix = m;
    if (im.instanceColor) {
      const c = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      c.array.set(im.instanceColor.array);
      c.setUsage(THREE.DynamicDrawUsage);
      im.instanceColor = c;
    }
  }

  private growVis(): void {
    const v = this.vis;
    const m = v.cell.length * 2;
    const grow = <T extends Uint8Array | Uint16Array | Uint32Array>(a: T, make: (n: number) => T): T => {
      const b = make(m);
      b.set(a);
      return b;
    };
    v.cell = grow(v.cell, (k) => new Uint16Array(k));
    v.tree = grow(v.tree, (k) => new Uint32Array(k));
    v.slot = grow(v.slot, (k) => new Uint8Array(k));
    v.ring = grow(v.ring, (k) => new Uint8Array(k));
  }

  get stats(): { cells: number; near: number; far: number; impostors: number } {
    return {
      cells: this.cells.size,
      near: this.near.reduce((a, m) => a + (m?.count ?? 0), 0) + this.mid.reduce((a, m) => a + (m?.count ?? 0), 0),
      far: this.far.reduce((a, m) => a + (m?.count ?? 0), 0),
      impostors: this.imp?.mesh.count ?? 0,
    };
  }
}
