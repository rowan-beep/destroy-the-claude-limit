// Streaming quadtree terrain. The whole 740 km theater is a single quadtree;
// nodes near the camera split down to ~720 m tiles (22 m vertex spacing)
// while the distant islands render as a handful of coarse tiles. Tiles are
// generated in background workers and swapped in without holes: a parent
// stays visible until all of its children are ready.

import * as THREE from 'three';
import { FIELD_LAMPS, litByLamps } from '../render/lampLight';
import { activeMap } from './islands';
import { TERRAIN_LIGHT, TERRAIN_LIGHT_GLSL, applyTerrainLight } from '../render/terrainLight';
import { MAP_HALF, MAP_SIZE } from '../core/constants';
import { WorkerPool } from './workerPool';
import { buildChunkIndices, ChunkResult } from './terrainGen';
import { HeightGrid } from './heightGrid';
import { getTerrainDetailTexture } from '../render/textures';
import { getCanopyTexture, CANOPY_TILE } from '../render/jadeTextures';
import { loadSettings } from '../core/settings';

const RES = 32;
/** (Jade) the canopy shell's grid: every other vertex of a tile's */
const SHELL_RES = 16;
/** (Jade) above this the forest's roof is no different from the ground's own canopy texture: no shell (m) */
const SHELL_TOP = 9000;
/** (Jade) the shell dissolves in between these distances from the camera, where the 3D trees take over (m) */
const SHELL_NEAR0 = 380;
const SHELL_NEAR1 = 640;

/** Triangle indices of a plain (res x res) grid, no skirts. */
function gridIndices(res: number): Uint32Array {
  const vN = res + 1;
  const idx = new Uint32Array(res * res * 6);
  let p = 0;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const a = j * vN + i, b = a + 1, c = a + vN, d = c + 1;
      if ((i + j) & 1) {
        idx[p++] = a; idx[p++] = c; idx[p++] = b;
        idx[p++] = b; idx[p++] = c; idx[p++] = d;
      } else {
        idx[p++] = a; idx[p++] = c; idx[p++] = d;
        idx[p++] = a; idx[p++] = d; idx[p++] = b;
      }
    }
  }
  return idx;
}
const smoothstep01 = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const EMPTY_BELOW = -95; // tiles entirely deeper than this are hidden under the abyss plane

type NodeState = 'none' | 'pending' | 'ready' | 'empty';

class TNode {
  children: TNode[] | null = null;
  mesh: THREE.Mesh | null = null;
  /** (Jade) the forest canopy's roof over this tile, if it has thick forest */
  shell: THREE.Mesh | null = null;
  state: NodeState = 'none';
  cancel: (() => void) | null = null;
  job: unknown = null;
  maxH: number;
  minH = -100;
  lastSeen = 0;
  /** (Jade) when it was last visited, ms */
  lastSeenT = 0;
  visible = false;
  constructor(
    public level: number,
    public cx: number,
    public cz: number,
    public size: number,
  ) {
    this.maxH = 6000;
  }
}

export interface TerrainQuality {
  splitK: number;
  maxLevel: number;
}

export class TerrainLOD {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshLambertMaterial;
  /** (Jade) the canopy shell's material and its grid (every other vertex of a tile) */
  private shellMaterial: THREE.MeshLambertMaterial | null = null;
  private shellIndex: THREE.BufferAttribute | null = null;
  private root: TNode;
  private index: THREE.BufferAttribute;
  private frame = 0;
  private meshCount = 0;
  private quality: TerrainQuality = { splitK: 2.3, maxLevel: 10 };
  private sandBeyond = false;
  private levelOffset = 0;
  private camX = 0;
  private camY = 0;
  private camZ = 0;
  /**
   * The Jade Archipelago: the tiles are asked for where a fast camera is about to be (a point
   * up to a second ahead of it counts as near), and tiles nobody has looked at for a while stop
   * waiting in the queue, so a jet at Mach 1 low over an island never outruns its own detail.
   */
  private jade = false;
  private leadOn = false;
  private leadX = 0;
  private leadZ = 0;
  private prevX = 1e12;
  private prevZ = 0;
  private prevT = 0;
  private velX = 0;
  private velZ = 0;
  private now = 0;

  constructor(
    private pool: WorkerPool,
    private grid: HeightGrid,
  ) {
    this.group.name = 'terrain';
    this.index = new THREE.BufferAttribute(buildChunkIndices(RES), 1);
    this.material = createTerrainMaterial();
    // the Dune Sea has no sea round it: its sand runs on past the map's edge to the horizon, so the
    // quadtree covers four times the map (two extra levels keep the tiles near the camera the same size)
    this.sandBeyond = activeMap.id === 'dune';
    this.jade = activeMap.id === 'jade';
    if (this.jade) {
      this.shellMaterial = createShellMaterial();
      this.shellIndex = new THREE.BufferAttribute(gridIndices(SHELL_RES), 1);
    }
    this.levelOffset = this.sandBeyond ? 2 : 0;
    this.root = new TNode(0, 0, 0, this.sandBeyond ? MAP_SIZE * 4 : MAP_SIZE);
    this.initBounds(this.root);
  }

  setQuality(q: TerrainQuality): void {
    this.quality = q;
  }

  get stats(): { meshes: number; pending: number } {
    return { meshes: this.meshCount, pending: this.pool.pending };
  }

  private initBounds(n: TNode): void {
    const h = n.size / 2;
    n.maxH = this.grid.maxInRect(n.cx - h, n.cz - h, n.cx + h, n.cz + h) + 40;
    // (past the edge the height grid has nothing: the dunes there stand as high as anywhere on the map)
    if (this.sandBeyond && (Math.abs(n.cx) + h > MAP_HALF || Math.abs(n.cz) + h > MAP_HALF)) n.maxH = Math.max(n.maxH, activeMap.maxTerrain + 40);
    if (n.maxH < EMPTY_BELOW) n.state = 'empty';
  }

  private distTo(n: TNode): number {
    const h = n.size / 2;
    const dx = Math.max(0, Math.abs(this.camX - n.cx) - h);
    const dz = Math.max(0, Math.abs(this.camZ - n.cz) - h);
    let dy = 0;
    if (this.camY > n.maxH) dy = this.camY - n.maxH;
    else if (this.camY < n.minH) dy = n.minH - this.camY;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!this.leadOn) return d;
    // (Jade) or from where the camera will be in a moment, whichever is nearer
    const lx = Math.max(0, Math.abs(this.leadX - n.cx) - h);
    const lz = Math.max(0, Math.abs(this.leadZ - n.cz) - h);
    return Math.min(d, Math.sqrt(lx * lx + dy * dy + lz * lz));
  }

  update(camPos: THREE.Vector3): void {
    this.frame++;
    this.camX = camPos.x;
    this.camY = camPos.y;
    this.camZ = camPos.z;
    if (this.jade) {
      this.now = performance.now();
      const dt = (this.now - this.prevT) / 1000;
      if (dt > 0.005 && dt < 0.5 && this.prevX < 1e11) {
        // (smoothed: one long frame must not throw the point about)
        const k = Math.min(1, dt * 4);
        this.velX += ((camPos.x - this.prevX) / dt - this.velX) * k;
        this.velZ += ((camPos.z - this.prevZ) / dt - this.velZ) * k;
      } else if (dt >= 0.5) this.velX = this.velZ = 0;
      this.prevX = camPos.x;
      this.prevZ = camPos.z;
      this.prevT = this.now;
      const sp = Math.hypot(this.velX, this.velZ);
      // up to a second ahead (700 m at most), only when moving fast and low enough for it to matter
      const ahead = Math.min(sp * 1.0, 700) * (1 - smoothstep01((camPos.y - 3000) / 6000));
      this.leadOn = sp > 60 && ahead > 30;
      if (this.leadOn) {
        this.leadX = camPos.x + (this.velX / sp) * ahead;
        this.leadZ = camPos.z + (this.velZ / sp) * ahead;
      }
    }
    this.visit(this.root);
    if (this.jade) {
      if (this.frame % 15 === 0) this.pruneStale(this.root);
    } else if (this.frame % 60 === 0) this.prune(this.root);
  }

  /**
   * (Jade) Free tiles nobody has looked at for three seconds, and take tiles out of the queue
   * that have waited unseen for over one (the camera has moved on: the work is for nothing,
   * and it holds up the tiles it now needs).
   */
  private pruneStale(n: TNode): void {
    if (n.state === 'pending' && this.now - n.lastSeenT > 1000 && n.cancel) {
      n.cancel();
      n.cancel = null;
      n.job = null;
      n.state = 'none';
    }
    if (!n.children) return;
    for (const c of n.children) this.pruneStale(c);
    const stale = this.now - n.children[0].lastSeenT > 3000;
    if (stale && n.children.every((c) => !c.children)) {
      for (const c of n.children) this.freeNode(c);
      n.children = null;
    }
  }

  /** Returns true if the node's area is fully covered by visible meshes (or is empty ocean). */
  private visit(n: TNode): boolean {
    n.lastSeen = this.frame;
    n.lastSeenT = this.now;
    if (n.state === 'empty') {
      this.setVisible(n, false);
      if (n.children) for (const c of n.children) this.hideSubtree(c);
      return true;
    }
    const d = this.distTo(n);
    const wantSplit = n.level < this.quality.maxLevel + this.levelOffset && d < this.quality.splitK * n.size;
    if (wantSplit) {
      if (!n.children) this.makeChildren(n);
      let covered = true;
      for (const c of n.children!) if (!this.visit(c)) covered = false;
      if (covered) {
        this.setVisible(n, false);
        return true;
      }
      this.request(n, d);
      if (n.state === 'ready') {
        this.setVisible(n, true);
        for (const c of n.children!) this.hideSubtree(c);
        return true;
      }
      return false;
    }
    this.request(n, d);
    if (n.children) for (const c of n.children) this.hideSubtree(c);
    if (n.state === 'ready') {
      this.setVisible(n, true);
      return true;
    }
    return false;
  }

  private makeChildren(n: TNode): void {
    const q = n.size / 4;
    const s = n.size / 2;
    n.children = [
      new TNode(n.level + 1, n.cx - q, n.cz - q, s),
      new TNode(n.level + 1, n.cx + q, n.cz - q, s),
      new TNode(n.level + 1, n.cx - q, n.cz + q, s),
      new TNode(n.level + 1, n.cx + q, n.cz + q, s),
    ];
    for (const c of n.children) this.initBounds(c);
  }

  private request(n: TNode, dist: number): void {
    if (n.state !== 'none') {
      if (n.state === 'pending' && n.job) this.pool.setPriority(n.job as never, dist / n.size);
      return;
    }
    n.state = 'pending';
    const skirt = Math.max(15, (n.size / RES) * 1.5);
    const h = this.pool.submit(
      { type: 'chunk', cx: n.cx, cz: n.cz, size: n.size, res: RES, skirt },
      dist / n.size,
      (res) => this.onChunk(n, res as ChunkResult),
    );
    n.cancel = h.cancel;
    n.job = h.job;
  }

  private onChunk(n: TNode, res: ChunkResult): void {
    n.cancel = null;
    n.job = null;
    n.minH = res.minH;
    n.maxH = res.maxH;
    if (res.maxH < EMPTY_BELOW) {
      n.state = 'empty';
      return;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(res.normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(res.colors, 4, true));
    if (res.mats) geo.setAttribute('jadeMat', new THREE.BufferAttribute(res.mats, 4, true));
    geo.setIndex(this.index);
    const half = n.size / 2;
    const midY = (res.minH + res.maxH) / 2;
    const rY = (res.maxH - res.minH) / 2 + 60;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, midY, 0), Math.sqrt(half * half * 2 + rY * rY));
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-half, res.minH - 60, -half), new THREE.Vector3(half, res.maxH, half));
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(n.cx, 0, n.cz);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.visible = false;
    n.mesh = mesh;
    n.state = 'ready';
    this.meshCount++;
    this.group.add(mesh);
    if (res.shell && this.shellMaterial && this.shellIndex) {
      // the forest's roof: every other vertex of the tile, lifted to the canopy's height
      const sN = SHELL_RES + 1, vN = RES + 1, k = RES / SHELL_RES;
      const sp = new Float32Array(sN * sN * 3), sn = new Float32Array(sN * sN * 3), sc = new Uint8Array(sN * sN * 4);
      for (let j = 0; j < sN; j++) {
        for (let i = 0; i < sN; i++) {
          const src = j * k * vN + i * k, dst = j * sN + i;
          sp[dst * 3] = res.positions[src * 3];
          sp[dst * 3 + 1] = res.shell[src];
          sp[dst * 3 + 2] = res.positions[src * 3 + 2];
          for (let q = 0; q < 3; q++) sn[dst * 3 + q] = res.normals[src * 3 + q];
          for (let q = 0; q < 4; q++) sc[dst * 4 + q] = res.colors[src * 4 + q];
        }
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      sg.setAttribute('normal', new THREE.BufferAttribute(sn, 3));
      sg.setAttribute('color', new THREE.BufferAttribute(sc, 4, true));
      sg.setIndex(this.shellIndex);
      sg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, midY + 10, 0), Math.sqrt(half * half * 2 + (rY + 30) * (rY + 30)));
      const sm = new THREE.Mesh(sg, this.shellMaterial);
      sm.position.copy(mesh.position);
      sm.matrixAutoUpdate = false;
      sm.updateMatrix();
      sm.receiveShadow = true;
      sm.castShadow = false;
      sm.visible = false;
      // (after the trees, before the ground: the ground hidden under the roof is never shaded)
      sm.renderOrder = -0.5;
      n.shell = sm;
      this.group.add(sm);
    }
  }

  private setVisible(n: TNode, v: boolean): void {
    n.visible = v;
    if (n.mesh) n.mesh.visible = v;
    if (n.shell) n.shell.visible = v && this.camY < SHELL_TOP;
  }

  private hideSubtree(n: TNode): void {
    this.setVisible(n, false);
    if (n.children) for (const c of n.children) this.hideSubtree(c);
  }

  /** Free tiles not seen for a while. */
  private prune(n: TNode): void {
    if (!n.children) return;
    for (const c of n.children) this.prune(c);
    const stale = this.frame - n.children[0].lastSeen > 240;
    if (stale && n.children.every((c) => !c.children)) {
      for (const c of n.children) this.freeNode(c);
      n.children = null;
    }
  }

  private freeNode(n: TNode): void {
    if (n.cancel) n.cancel();
    if (n.mesh) {
      this.group.remove(n.mesh);
      n.mesh.geometry.dispose();
      n.mesh = null;
      this.meshCount--;
    }
    if (n.shell) {
      this.group.remove(n.shell);
      n.shell.geometry.dispose();
      n.shell = null;
    }
    n.state = n.state === 'empty' ? 'empty' : 'none';
  }

  /** True when nothing near the camera is still waiting for generation. */
  isSettled(): boolean {
    return this.pool.pending === 0;
  }
}

/** Triplanar sampling: the texture projected along each world axis, blended by the surface normal. */
const TRIPLANAR_GLSL = /* glsl */ `
vec3 triWeights( vec3 n ) {
  vec3 w = pow( abs( n ), vec3( 4.0 ) );
  return w / ( w.x + w.y + w.z + 1e-5 );
}
#ifdef TERRAIN_SIMPLE
// low / medium graphics: one planar sample instead of three
vec4 triSample( sampler2D t, vec3 p, vec3 w, float s ) {
  return texture2D( t, p.xz / s );
}
#else
vec4 triSample( sampler2D t, vec3 p, vec3 w, float s ) {
  // the side projections only where they count: on flat and gently sloping ground (most of it)
  // their weight is next to nothing, and skipping them saves two of every three lookups.
  // (the gradients are taken outside the branches, so the mip level stays right at their edges)
  vec2 a = p.xz / s, b = p.zy / s, c = p.xy / s;
  vec2 bx = dFdx( b ), by = dFdy( b ), cx = dFdx( c ), cy = dFdy( c );
  vec4 r = texture2D( t, a ) * w.y;
  float sum = w.y;
  if ( w.x > 0.03 ) {
    r += textureGrad( t, b, bx, by ) * w.x;
    sum += w.x;
  }
  if ( w.z > 0.03 ) {
    r += textureGrad( t, c, cx, cy ) * w.z;
    sum += w.z;
  }
  return r / max( sum, 1e-4 );
}
#endif
`;

export function createTerrainMaterial(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const detail = getTerrainDetailTexture();
  // the Frostfall theater: a world of snow and ice
  const defs: Record<string, string> = {};
  if (activeMap.id === 'frost') defs.SNOW_WORLD = '';
  // the Dune Sea: sand everywhere, no rock faces anywhere, wind ripples instead
  if (activeMap.id === 'dune') defs.SAND_WORLD = '';
  // the Jade Archipelago: grass, sand, rock and snow each with its own close-up texture (the
  // chunks carry what the ground is made of), and the forest canopy seen from afar
  const jade = activeMap.id === 'jade';
  if (jade) {
    defs.JADE_WORLD = '';
    defs.CANOPY_TILE = CANOPY_TILE.toFixed(1);
  }
  let q = 'high';
  try {
    q = loadSettings().graphics.quality;
  } catch {
    /* defaults */
  }
  const simple = q === 'low' || q === 'medium';
  if (simple) defs.TERRAIN_SIMPLE = '';
  mat.defines = defs;
  mat.customProgramCacheKey = () => 'terrain-v4-' + activeMap.id + (simple ? '-s' : '');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.detailMap = { value: detail };
    if (jade) shader.uniforms.canopyMap = { value: getCanopyTexture() };
    Object.assign(shader.uniforms, TERRAIN_LIGHT);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDetailXZ;\nvarying float vHeight;\nvarying vec3 vWNormal;\n#ifdef JADE_WORLD\nattribute vec4 jadeMat;\nvarying vec4 vMat;\n#endif')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n{ vec4 dwp = modelMatrix * vec4( transformed, 1.0 ); vDetailXZ = dwp.xz; vHeight = dwp.y; vWNormal = normal; }\n#ifdef JADE_WORLD\nvMat = jadeMat;\n#endif',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D detailMap;\nvarying vec2 vDetailXZ;\nvarying float vHeight;\nvarying vec3 vWNormal;\n#ifdef JADE_WORLD\nuniform sampler2D canopyMap;\nvarying vec4 vMat;\n#endif\n' + TRIPLANAR_GLSL + TERRAIN_LIGHT_GLSL,
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
        {
          // baked mountain shadows + sky visibility, and drifting cloud shadows
          vec2 tl = terrainLight( vDetailXZ, vHeight );
          float cs = cloudShadow( vDetailXZ, vHeight );
          reflectedLight.directDiffuse *= tl.r * ( 1.0 - 0.62 * cs );
          reflectedLight.indirectDiffuse *= ( 0.45 + 0.55 * tl.g ) * ( 1.0 - 0.18 * cs );
          // shadowed snow and rock pick up the blue sky
          reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), vec3( 0.92, 0.98, 1.12 ), ( 1.0 - tl.r ) * tlGrid.w );
          // snow in shadow is lit by the whole blue sky: bright and blue, never black
          reflectedLight.indirectDiffuse *= 1.0 + tSnow * vec3( 0.55, 0.7, 0.95 );
          #if NUM_DIR_LIGHTS > 0
          if ( tSnow > 0.01 ) {
            // snow's forward-scattering sheen, and ice crystals glinting in the sun up close
            vec3 L = directionalLights[ 0 ].direction;
            vec3 V = normalize( vViewPosition );
            vec3 H = normalize( L + V );
            float nh = max( dot( normal, H ), 0.0 );
            float lit = tl.r * ( 1.0 - 0.62 * cs ) * max( dot( normal, L ), 0.0 );
            vec2 cell = floor( vDetailXZ * 5.0 );
            float hsh = fract( sin( dot( cell + floor( V.xy * 60.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
            float glint = step( 0.992, hsh ) * pow( nh, 24.0 ) * tClose;
            reflectedLight.directDiffuse += directionalLights[ 0 ].color * tSnow * lit * ( 0.07 * pow( nh, 10.0 ) + 1.6 * glint );
          }
          #endif
        }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        // (with anti-aliasing an edge pixel's colour is extrapolated past the triangle and a
        // near-black seabed channel dips below zero: pow() of that is NaN, dotting the coasts)
        diffuseColor.rgb *= pow( max( vColor.rgb, vec3( 0.0 ) ), vec3( 2.2 ) );
        // the forest floor near the camera, where the trees stand drawn over it, lies in their
        // shade; further out the ground's own colour is the canopy seen from afar
        #ifdef JADE_WORLD
        // (Jade: further out the canopy texture below takes over from the floor's shade)
        diffuseColor.rgb *= 1.0 - 0.32 * clamp( vColor.a, 0.0, 1.0 ) * ( 1.0 - smoothstep( 140.0, 480.0, length( vViewPosition ) ) );
        #else
        diffuseColor.rgb *= 1.0 - 0.5 * clamp( vColor.a, 0.0, 1.0 ) * ( 1.0 - smoothstep( 1800.0, 6000.0, length( vViewPosition ) ) );
        #endif
        diffuseColor.a = 1.0;
        // surface relief (metres) for the lighting, and how much of this is snow
        float tBump = 0.0;
        float tSnow = 0.0;
        float tClose = 0.0;
        {
          float camDist = length( vViewPosition );
          // projected from above on flat ground and from the side on slopes, so
          // nothing stretches into smears on the mountainsides
          vec3 wp = vec3( vDetailXZ.x, vHeight, vDetailXZ.y );
          vec3 tw = triWeights( normalize( vWNormal ) );
          vec4 t1 = triSample( detailMap, wp, tw, 48.0 );
          vec4 t4 = triSample( detailMap, wp, tw, 9.0 );
          float d1 = t1.r;
          float d2 = triSample( detailMap, wp, tw, 410.0 ).r;
          float d3 = texture2D( detailMap, vDetailXZ / 3700.0 ).r;
          float d4 = t4.r;
          // rock: blocks and fractures at two scales, fine grain
          vec4 tr = triSample( detailMap, wp, tw, 26.0 );
          float rockTex = ( 0.5 + 0.5 * smoothstep( 0.02, 0.2, tr.g ) ) * ( 0.75 + 0.5 * t4.b ) * ( 0.85 + 0.3 * smoothstep( 0.05, 0.3, triSample( detailMap, wp, tw, 7.0 ).g ) );
          float nearF = 1.0 - smoothstep( 1500.0, 9000.0, camDist );
          #ifdef JADE_WORLD
          // (the fine grain carries on further out: no band a few hundred metres off where the ground turns smooth)
          float closeF = 1.0 - smoothstep( 100.0, 1100.0, camDist );
          #else
          float closeF = 1.0 - smoothstep( 80.0, 600.0, camDist );
          #endif
          tClose = closeF;
          float g = mix( 1.0, 0.72 + 0.56 * d1, nearF * 0.9 );
          g *= 0.84 + 0.32 * d2;
          g *= 0.88 + 0.24 * d3;
          g *= mix( 1.0, 0.8 + 0.4 * d4, closeF );
          float steep = 1.0 - clamp( vWNormal.y, 0.0, 1.0 );
          // snow: bright and low-saturation vertex colour
          float mn = min( vColor.r, min( vColor.g, vColor.b ) );
          float sat = max( vColor.r, max( vColor.g, vColor.b ) ) - mn;
          tSnow = smoothstep( 0.72, 0.84, mn ) * ( 1.0 - smoothstep( 0.08, 0.16, sat ) );
          // real snow is an even white: its texture comes from the light on its surface, not from grey blotches
          g = mix( g, ( 1.0 - 0.16 * ( 1.0 - g ) ) * mix( 1.0, 0.94 + 0.12 * t4.b, closeF ), tSnow );
          // rock faces: fractured blocks and strata instead of a smooth smear
          float strata = 0.5 + 0.5 * sin( vHeight * 0.09 + d2 * 6.0 );
          #ifdef JADE_WORLD
          // (jungle clings to most of Jade's steep slopes: strata and blocks only where the rock is bare)
          float cliff = smoothstep( 0.15, 0.65, vMat.r ) * smoothstep( 0.1, 0.4, steep ) * nearF * ( 1.0 - tSnow );
          #else
          float cliff = smoothstep( 0.35, 0.7, steep ) * nearF * ( 1.0 - tSnow );
          #endif
          #ifdef SAND_WORLD
          // (a steep slip face is still sand: no fractured blocks or strata on it)
          cliff = 0.0;
          #endif
          #ifdef JADE_WORLD
          // (no strata on Jade's rock: even bands of them read as stripes across a whole mountainside)
          g *= mix( 1.0, mix( 1.0, rockTex, 0.8 ), cliff );
          #else
          g *= mix( 1.0, ( 0.86 + 0.22 * strata ) * mix( 1.0, rockTex, 0.8 ), cliff );
          #endif
          diffuseColor.rgb *= g;
          #ifdef JADE_WORLD
          {
            vec4 jm = clamp( vMat, 0.0, 1.0 );
            float fClose = 1.0 - smoothstep( 120.0, 1400.0, camDist );
            float forest = clamp( vColor.a, 0.0, 1.0 );
            // grass: blades combed two ways, tufts, patches of yellower and bluer green
            vec2 gp = vec2( vDetailXZ.x * 0.83 + vDetailXZ.y * 0.55, -vDetailXZ.x * 0.55 + vDetailXZ.y * 0.83 );
            float blade = texture2D( detailMap, gp * vec2( 1.0 / 1.6, 1.0 / 7.0 ) ).r;
            float blade2 = texture2D( detailMap, gp.yx * vec2( 1.0 / 1.1, 1.0 / 5.0 ) ).b;
            float tuft = texture2D( detailMap, vDetailXZ / 13.0 ).g;
            vec3 gTint = mix( vec3( 0.9, 0.96, 0.84 ), vec3( 1.06, 1.02, 0.82 ), smoothstep( 0.3, 0.75, d1 ) );
            gTint = mix( gTint, vec3( 0.86, 0.94, 0.9 ), smoothstep( 0.55, 0.85, d2 ) * 0.5 );
            vec3 gMod = gTint * ( 1.0 + fClose * ( 0.34 * ( blade - 0.5 ) + 0.24 * ( blade2 - 0.5 ) - 0.14 * smoothstep( 0.05, 0.3, tuft ) ) );
            diffuseColor.rgb *= mix( vec3( 1.0 ), gMod, jm.b );
            // sand: fine grain and shell grit
            float sg = texture2D( detailMap, vDetailXZ / 1.7 ).b;
            float sgr = texture2D( detailMap, vDetailXZ / 0.6 ).r;
            diffuseColor.rgb *= mix( 1.0, ( 0.92 + 0.14 * sg ) * ( 0.96 + 0.08 * sgr * fClose ), jm.g );
            // bare rock: cracked blocks, dark crevices, weathering stains (projected onto the walls)
            vec4 rb = triSample( detailMap, wp, tw, 11.0 );
            float crevice = smoothstep( 0.0, 0.12, tr.g ) * ( 0.7 + 0.3 * smoothstep( 0.0, 0.2, rb.g ) );
            vec3 rMod = vec3( 0.7 + 0.42 * crevice ) * mix( vec3( 1.0 ), vec3( 1.08, 1.03, 0.9 ), smoothstep( 0.5, 0.8, rb.r ) ) * ( 0.9 + 0.2 * t4.b );
            diffuseColor.rgb *= mix( vec3( 1.0 ), rMod, jm.r * nearF );
            // the forest from a few hundred metres out: one rolling roof of crowns, each its own green, dark gaps between
            // (two layers, one turned and scaled against the other: no repeating grid of crowns from afar)
            vec4 cn = texture2D( canopyMap, vDetailXZ / CANOPY_TILE );
            vec4 cn2 = texture2D( canopyMap, vec2( vDetailXZ.x * 0.8 - vDetailXZ.y * 0.6, vDetailXZ.x * 0.6 + vDetailXZ.y * 0.8 ) / ( CANOPY_TILE * 0.83 ) + 0.37 );
            if ( cn2.r > cn.r ) cn = cn2;
            float cw = smoothstep( 0.15, 0.6, forest ) * smoothstep( 140.0, 480.0, camDist );
            // (dark shaded gaps between the crowns, the crowns' sunlit tops a little brighter than the ground's mean)
            vec3 crown = mix( vec3( 0.88, 0.96, 1.06 ), vec3( 1.12, 1.07, 0.84 ), cn.g ) * ( 0.38 + 0.82 * cn.r ) * ( 0.9 + 0.2 * cn.b );
            diffuseColor.rgb *= mix( vec3( 1.0 ), crown, cw );
            tBump += ( jm.b * ( ( blade - 0.5 ) * 0.05 + ( tuft - 0.5 ) * 0.25 ) * fClose
                     + jm.r * ( ( rb.g - 0.5 ) * 0.9 + ( tr.g - 0.5 ) * 1.3 )
                     + cw * ( cn.r * 2.4 + ( cn.b - 0.5 ) * 0.6 ) ) * ( 1.0 - smoothstep( 800.0, 5000.0, camDist ) );
          }
          #endif
          #ifdef SNOW_WORLD
          {
            // crisp rock breaking through on steep faces and ridges, snow lodged in its cracks and ledges
            float edge = steep + ( d2 - 0.5 ) * 0.05;
            float rockF = smoothstep( 0.74, 0.8, edge ) * ( 1.0 - 0.45 * smoothstep( 0.62, 0.74, d4 ) * closeF );
            rockF *= smoothstep( 150.0, 500.0, vHeight );
            vec3 rock = vec3( 0.052, 0.052, 0.058 ) * rockTex * ( 0.85 + 0.3 * d1 ) * ( 0.9 + 0.2 * sin( vHeight * 0.11 + d2 * 5.0 ) );
            diffuseColor.rgb = mix( diffuseColor.rgb, rock, rockF );
            tSnow *= 1.0 - rockF;
            tBump += rockF * ( ( tr.g - 0.5 ) * 1.2 + ( d1 - 0.5 ) * 1.5 );
          }
          #endif
          // relief: wind-built drifts and sastrugi ridges on snow, rough grain elsewhere
          float sast = texture2D( detailMap, vec2( vDetailXZ.x * 0.8 + vDetailXZ.y * 0.6, -vDetailXZ.x * 0.6 + vDetailXZ.y * 0.8 ) * vec2( 1.0 / 70.0, 1.0 / 11.0 ) ).r;
          float snowH = ( d1 - 0.5 ) * 0.45 + ( sast - 0.5 ) * 0.3 + ( d4 - 0.5 ) * 0.04;
          float grndH = ( d1 - 0.5 ) * 0.6 + ( d4 - 0.5 ) * 0.14 + cliff * ( tr.g - 0.5 ) * 1.0;
          #ifdef SAND_WORLD
          {
            // wind ripples: crests across the wind (it blows toward the east-south-east), a few metres
            // apart and long across it, and finer ones up close; they shade the sand faintly too
            vec2 wd = vec2( 0.985, 0.174 );
            float sa = dot( vDetailXZ, wd ), sc = dot( vDetailXZ, vec2( -wd.y, wd.x ) );
            // (the ripples fade out a few hundred metres away: further, their stretched texture
            // only shimmers in moire rings; from the air the broad wind streaks carry on)
            float ripF = 1.0 - smoothstep( 120.0, 650.0, camDist );
            float rip = texture2D( detailMap, vec2( sc / 55.0, sa / 3.2 ) ).r;
            float rip2 = texture2D( detailMap, vec2( sc / 14.0, sa / 0.9 ) ).r;
            float streak = texture2D( detailMap, vec2( sc / 900.0, sa / 60.0 ) ).r;
            // (gentle relief: real ripples are a few centimetres high, their shading soft)
            grndH = ( ( rip - 0.5 ) * 0.12 + ( rip2 - 0.5 ) * 0.05 * closeF ) * ripF + ( d1 - 0.5 ) * 0.12;
            diffuseColor.rgb *= ( 1.0 + 0.05 * ( rip - 0.5 ) * ripF ) * ( 0.96 + 0.08 * streak * ( 1.0 - smoothstep( 4000.0, 15000.0, camDist ) ) );
          }
          #endif
          tBump += mix( grndH, snowH, tSnow ) * ( 1.0 - smoothstep( 600.0, 4000.0, camDist ) );
          // wet dark sand at the waterline
          diffuseColor.rgb *= mix( 0.72, 1.0, smoothstep( 0.0, 2.5, vHeight ) );
          diffuseColor.rgb = byMoonlight( diffuseColor.rgb );
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          // bump the shading normal from the relief (screen-space derivatives)
          vec2 dh = vec2( dFdx( tBump ), dFdy( tBump ) );
          vec3 sx = dFdx( -vViewPosition );
          vec3 sy = dFdy( -vViewPosition );
          vec3 r1 = cross( sy, normal );
          vec3 r2 = cross( normal, sx );
          float det = dot( sx, r1 ) * faceDirection;
          vec3 grad = sign( det ) * ( dh.x * r1 + dh.y * r2 );
          vec3 bumped = normalize( abs( det ) * normal - grad );
          normal = normalize( mix( normal, bumped, step( 1e-12, abs( det ) ) ) );
        }`,
      );
  };
  return litByLamps(mat, FIELD_LAMPS);
}

/**
 * (Jade) The forest's roof seen from a few hundred metres out: a sheet over the thick forest at the
 * height of its crowns, textured with crowns (each its own green, dark gaps between, lit by the sun
 * across their domes) in the forest's own colour. Near the camera it dissolves (screen-door, no
 * sorting) where the 3D trees stand; past it, it is what makes a jungle read as one closed canopy.
 */
export function createShellMaterial(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  applyTerrainLight(mat);
  const lit = mat.onBeforeCompile;
  mat.defines = { CANOPY_TILE: CANOPY_TILE.toFixed(1), SHELL_NEAR0: SHELL_NEAR0.toFixed(1), SHELL_NEAR1: SHELL_NEAR1.toFixed(1) };
  mat.customProgramCacheKey = () => 'jade-canopy-shell-v1';
  mat.onBeforeCompile = (shader, renderer) => {
    lit(shader, renderer);
    shader.uniforms.canopyMap = { value: getCanopyTexture() };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D canopyMap;')
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        float shDist = length( vViewPosition );
        {
          float fade = smoothstep( SHELL_NEAR0, SHELL_NEAR1, shDist );
          float dth = fract( sin( dot( floor( gl_FragCoord.xy ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
          if ( dth > fade ) discard;
        }
        diffuseColor.rgb *= pow( max( vColor.rgb, vec3( 0.0 ) ), vec3( 2.2 ) );
        diffuseColor.a = 1.0;
        vec2 sxz = vTlWorld.xz;
        vec4 cn = texture2D( canopyMap, sxz / CANOPY_TILE );
        vec4 cn2 = texture2D( canopyMap, vec2( sxz.x * 0.8 - sxz.y * 0.6, sxz.x * 0.6 + sxz.y * 0.8 ) / ( CANOPY_TILE * 0.83 ) + 0.37 );
        if ( cn2.r > cn.r ) cn = cn2;
        // (crown tops as bright as the trees' own sunlit crowns, so the near and far forest blend)
        diffuseColor.rgb *= mix( vec3( 0.88, 0.96, 1.06 ), vec3( 1.12, 1.07, 0.84 ), cn.g ) * ( 0.55 + 0.8 * cn.r ) * ( 0.9 + 0.2 * cn.b );
        float tBump = ( cn.r * 3.0 + ( cn.b - 0.5 ) * 0.8 ) * ( 1.0 - smoothstep( 1500.0, 7000.0, shDist ) );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          // the crowns' domes lit by the sun (a bump from their height, screen-space derivatives)
          vec2 dh = vec2( dFdx( tBump ), dFdy( tBump ) );
          vec3 sx = dFdx( -vViewPosition );
          vec3 sy = dFdy( -vViewPosition );
          vec3 r1 = cross( sy, normal );
          vec3 r2 = cross( normal, sx );
          float det = dot( sx, r1 ) * faceDirection;
          vec3 grad = sign( det ) * ( dh.x * r1 + dh.y * r2 );
          vec3 bumped = normalize( abs( det ) * normal - grad );
          normal = normalize( mix( normal, bumped, step( 1e-12, abs( det ) ) ) );
        }`,
      );
  };
  return mat;
}
