// The Jade Archipelago's far forest ring as impostors: every tree beyond the near range (2.6 km on
// high: a few pixels tall there) is one camera-facing quad, two triangles instead of its far shape's
// 18-46 (a jungle patch's 100), all the species in a single draw.
//
// The quad turns about the vertical to face the camera, is sized to the species' far shape, and
// its fragment shader draws the species' silhouette: the dark cone of a pine or fir on its short
// trunk, the round crown of a canopy tree, an emergent or a montane oak, the star of a palm's
// fronds on its leaning trunk, a tree fern's umbrella, a low shrub, the lumpy row of crowns of a
// jungle patch. Its foliage and wood colours are measured from the far shape itself and its
// foliage carries each tree's own tint; it is lit like the real trees (the same Lambert material,
// the terrain's mountain and cloud shadows), with a rounded normal so a crown is lit on its sunny
// side. Edges go through alpha-to-coverage, so a three-pixel tree is soft, not a jagged block.

import * as THREE from 'three';
import { applyTerrainLight } from '../render/terrainLight';
import { cellAt, cellMean } from './treeAtlas';

/** silhouette styles */
const CROWN = 0, CONE = 1, PALM = 2, FERN = 3, SHRUB = 4, PATCH = 5;

/** which silhouette each Jade species draws (by tree kind) */
export function impostorStyle(kind: number): number {
  if (kind === 9 || kind === 10) return CONE;
  if (kind === 4) return PALM;
  if (kind === 7) return FERN;
  if (kind === 12 || kind === 8) return SHRUB;
  if (kind === 13) return PATCH;
  return CROWN;
}

const MAX_KINDS = 16;
const ONE: [number, number, number] = [1, 1, 1];

export interface ImpostorKind {
  /** width and height (m) of the far shape at scale 1, and where its crown starts (share of the height) */
  w: number;
  h: number;
  crownBase: number;
  /** mean foliage and wood colours of the far shape (linear) */
  foliage: THREE.Color;
  wood: THREE.Color;
}

/**
 * Measure a species' far shape: its size, where the foliage starts, and its colours (a textured
 * shape's colours times the mean of the atlas cell each corner samples: what the cards look like).
 */
export function measureFarShape(g: THREE.BufferGeometry): ImpostorKind {
  const pos = g.attributes.position;
  const col = g.attributes.color as THREE.BufferAttribute | undefined;
  const uv = g.attributes.uv as THREE.BufferAttribute | undefined;
  let minY = Infinity, maxY = -Infinity, maxR = 0, folMinY = Infinity;
  const fol = new THREE.Color(0, 0, 0), wood = new THREE.Color(0, 0, 0);
  let nf = 0, nw = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    maxR = Math.max(maxR, Math.hypot(x, z));
    if (col) {
      const r = col.getX(i), gg = col.getY(i), b = col.getZ(i);
      const m = uv ? cellMean(cellAt(uv.getX(i), uv.getY(i))) : ONE;
      // (the tree shader's own rule: green-dominant is foliage, the rest wood)
      if (gg >= r * 1.05) {
        fol.r += r * m[0];
        fol.g += gg * m[1];
        fol.b += b * m[2];
        nf++;
        folMinY = Math.min(folMinY, y);
      } else {
        wood.r += r * m[0];
        wood.g += gg * m[1];
        wood.b += b * m[2];
        nw++;
      }
    }
  }
  if (nf) fol.multiplyScalar(1 / nf);
  else fol.setRGB(0.02, 0.05, 0.015);
  if (nw) wood.multiplyScalar(1 / nw);
  else wood.setRGB(0.05, 0.035, 0.02);
  const h = Math.max(0.5, maxY - Math.min(0, minY));
  return { w: Math.max(0.5, maxR * 2), h, crownBase: Number.isFinite(folMinY) ? Math.min(0.85, Math.max(0, (folMinY - Math.min(0, minY)) / h)) : 0.3, foliage: fol, wood };
}

const VERT_PARS = /* glsl */ `
attribute float iKind;
uniform vec4 impShape[ ${MAX_KINDS} ];
varying vec2 vImp;
varying vec4 vImpShape;
varying float vImpKind;
varying float vImpSeed;
varying vec3 vImpR;
varying vec3 vImpU;
varying vec3 vImpF;
`;

const VERT_NORMAL = /* glsl */ `
  // the quad turns about the vertical to face the camera
  vec4 impShp = impShape[ int( iKind + 0.5 ) ];
  vec4 impO = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  vec3 impC = cameraPosition - impO.xyz;
  vec3 impF = normalize( vec3( impC.x, 0.0, impC.z ) + vec3( 0.0, 0.0, 1e-5 ) );
  vec3 impR = vec3( impF.z, 0.0, -impF.x );
  vec3 objectNormal = impF;
  vImp = vec2( position.x * impShp.x, position.y * impShp.y );
  vImpShape = impShp;
  vImpKind = iKind;
  vImpSeed = fract( sin( dot( impO.xz, vec2( 0.0127, 0.0311 ) ) ) * 4375.85 );
  vImpR = normalize( ( viewMatrix * vec4( impR, 0.0 ) ).xyz );
  vImpU = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  vImpF = normalize( ( viewMatrix * vec4( impF, 0.0 ) ).xyz );
`;

const VERT_BEGIN = /* glsl */ `
  vec3 transformed = impR * position.x * impShp.x + vec3( 0.0, position.y * impShp.y, 0.0 );
`;

const FRAG_PARS = /* glsl */ `
uniform vec3 impFoliage[ ${MAX_KINDS} ];
uniform vec3 impWood[ ${MAX_KINDS} ];
varying vec2 vImp;
varying vec4 vImpShape;
varying float vImpKind;
varying float vImpSeed;
varying vec3 vImpR;
varying vec3 vImpU;
varying vec3 vImpF;

// an ellipse's inside (m, positive inside) and its rounded normal (right, up, toward the camera)
float impEllipse( vec2 p, vec2 c, vec2 r, float rag, out vec3 n ) {
  vec2 d = ( p - c ) / r;
  float a = atan( d.y, d.x );
  float q = length( d ) * ( 1.0 + rag * ( 0.6 * sin( a * 5.0 + vImpSeed * 40.0 ) + 0.4 * sin( a * 9.0 + vImpSeed * 17.0 ) ) );
  float z = sqrt( max( 0.0, 1.0 - min( q * q, 1.0 ) ) );
  n = normalize( vec3( d.x, d.y, z + 0.25 ) );
  return ( 1.0 - q ) * min( r.x, r.y );
}

// the silhouette: inside (m, positive inside), whether it is wood, and the normal
float impSilhouette( vec2 p, out float wood, out vec3 n ) {
  float w = vImpShape.x, h = vImpShape.y, cb = vImpShape.z * h;
  int style = int( vImpShape.w + 0.5 );
  wood = 0.0;
  n = vec3( 0.0, 0.0, 1.0 );
  float e = -1.0;
  if ( style == ${CONE} ) {
    // a pine or fir: a dark cone of tiers on a short trunk
    float t = clamp( ( p.y - cb ) / max( h - cb, 0.1 ), 0.0, 1.0 );
    float tiers = 0.82 + 0.18 * fract( t * 4.0 + vImpSeed );
    float hw = 0.5 * w * pow( 1.0 - t, 0.85 ) * tiers;
    e = min( hw - abs( p.x ), min( p.y - cb, h - p.y ) );
    n = normalize( vec3( sign( p.x ) * 0.55 * clamp( abs( p.x ) / max( hw, 0.05 ), 0.0, 1.0 ), 0.45, 0.8 ) );
    float tr = min( 0.06 * w + 0.15 - abs( p.x ), cb + 0.5 - p.y );
    if ( tr > e ) {
      e = tr;
      wood = 1.0;
      n = vec3( 0.0, 0.0, 1.0 );
    }
  } else if ( style == ${PALM} ) {
    // a coconut palm: a thin leaning trunk and a star of drooping fronds
    float lean = ( vImpSeed - 0.5 ) * 0.5 * w;
    float tx = lean * ( p.y / h ) * ( p.y / h );
    float tr = min( 0.25 + 0.02 * w - abs( p.x - tx ), h * 0.9 - p.y );
    vec2 c = vec2( lean, h * 0.88 );
    vec2 d = ( p - c ) / vec2( 0.5 * w, 0.32 * h );
    float a = atan( d.y, d.x );
    float fr = smoothstep( 0.25, 0.65, abs( sin( a * 3.5 + vImpSeed * 9.0 ) ) );
    float reach = mix( 0.45, 1.0, fr ) * ( d.y < 0.0 ? 1.0 : 0.7 );
    float q = length( d ) / reach;
    e = ( 1.0 - q ) * 0.25 * min( w, h );
    n = normalize( vec3( d.x, d.y, 0.6 ) );
    if ( tr > e ) {
      e = tr;
      wood = 1.0;
      n = vec3( 0.0, 0.0, 1.0 );
    }
  } else if ( style == ${FERN} ) {
    // a tree fern: a slim trunk under a flat umbrella of fronds
    e = impEllipse( p, vec2( 0.0, h * 0.84 ), vec2( 0.5 * w, 0.18 * h ), 0.25, n );
    float tr = min( 0.05 * w + 0.12 - abs( p.x ), h * 0.8 - p.y );
    if ( tr > e ) {
      e = tr;
      wood = 1.0;
      n = vec3( 0.0, 0.0, 1.0 );
    }
  } else if ( style == ${SHRUB} ) {
    e = impEllipse( p, vec2( 0.0, h * 0.5 ), vec2( 0.5 * w, 0.5 * h ), 0.15, n );
  } else if ( style == ${PATCH} ) {
    // a jungle patch: a row of overlapping crowns over the understory
    for ( int i = 0; i < 7; i++ ) {
      float fi = float( i );
      float hs = fract( sin( fi * 12.7 + vImpSeed * 31.0 ) * 437.5 );
      vec2 c = vec2( ( -0.39 + 0.13 * fi + 0.04 * ( hs - 0.5 ) ) * w, h * ( 0.5 + 0.28 * hs ) );
      vec2 r = vec2( 0.11 * w * ( 0.75 + 0.5 * hs ), h * ( 0.24 + 0.14 * hs ) );
      vec3 ni;
      float ei = impEllipse( p, c, r, 0.12, ni );
      if ( ei > e ) {
        e = ei;
        n = ni;
      }
    }
    float under = min( 0.46 * w - abs( p.x ), h * 0.5 - p.y );
    if ( under > e ) {
      e = under;
      n = vec3( 0.0, 0.3, 1.0 );
    }
  } else {
    // a round crown on its trunk (canopy tree, emergent, montane oak)
    e = impEllipse( p, vec2( 0.0, ( cb + h ) * 0.5 ), vec2( 0.5 * w, 0.52 * ( h - cb ) ), 0.12, n );
    float tr = min( 0.05 * w + 0.2 - abs( p.x ), cb + 0.3 * ( h - cb ) - p.y );
    if ( tr > e ) {
      e = tr;
      wood = 1.0;
      n = vec3( 0.0, 0.0, 1.0 );
    }
  }
  return e;
}
`;

const FRAG_COLOR = /* glsl */ `
  float impWoodK;
  vec3 impN;
  float impE = impSilhouette( vImp, impWoodK, impN );
  // soft edges through alpha-to-coverage (the trees are a few pixels tall)
  float impA = clamp( impE / max( fwidth( impE ), 1e-3 ) + 0.5, 0.0, 1.0 );
  if ( impA < 0.02 ) discard;
  int impK = int( vImpKind + 0.5 );
  // the foliage shaded lower down and inside (its own shadow: a wide jungle patch most of all), and
  // tinted by the tree's own colour
  int impStyle = int( vImpShape.w + 0.5 );
  float impShadeY = mix( 0.72, 1.05, clamp( vImp.y / max( vImpShape.y, 0.1 ), 0.0, 1.0 ) );
  float impAo = impStyle == ${PATCH} ? 0.74 : impStyle == ${CONE} ? 0.95 : 0.88;
  vec3 impFol = impFoliage[ impK ] * impShadeY * impAo;
  #if defined( USE_INSTANCING_COLOR )
    impFol *= vColor.rgb;
  #endif
  diffuseColor.rgb = mix( impFol, impWood[ impK ], impWoodK );
  diffuseColor.a = impA;
`;

/** The impostors: one instanced mesh for every species in the far ring. */
export class TreeImpostors {
  readonly mesh: THREE.InstancedMesh;
  private kindAttr: THREE.InstancedBufferAttribute;
  private shapes: THREE.Vector4[];
  readonly kinds: (ImpostorKind | null)[] = [];

  constructor(kinds: number[], farShape: (kind: number) => THREE.BufferGeometry, startCap = 4096) {
    this.shapes = Array.from({ length: MAX_KINDS }, () => new THREE.Vector4(1, 1, 0.3, CROWN));
    const fol = Array.from({ length: MAX_KINDS }, () => new THREE.Color(0.02, 0.05, 0.015));
    const wood = Array.from({ length: MAX_KINDS }, () => new THREE.Color(0.05, 0.035, 0.02));
    for (let k = 0; k < MAX_KINDS; k++) this.kinds.push(null);
    for (const k of kinds) {
      if (k >= MAX_KINDS) continue;
      const g = farShape(k);
      const m = measureFarShape(g);
      g.dispose();
      this.kinds[k] = m;
      this.shapes[k].set(m.w, m.h, m.crownBase, impostorStyle(k));
      fol[k].copy(m.foliage);
      wood[k].copy(m.wood);
    }
    // a quad, x -0.5..0.5 across, y 0..1 up (not indexed: two triangles, six corners)
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    this.kindAttr = new THREE.InstancedBufferAttribute(new Float32Array(startCap), 1);
    this.kindAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iKind', this.kindAttr);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide, alphaToCoverage: true });
    applyTerrainLight(mat);
    const lit = mat.onBeforeCompile;
    const shapes = this.shapes;
    mat.onBeforeCompile = (shader, renderer) => {
      lit(shader, renderer);
      shader.uniforms.impShape = { value: shapes };
      shader.uniforms.impFoliage = { value: fol };
      shader.uniforms.impWood = { value: wood };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <beginnormal_vertex>', VERT_NORMAL)
        .replace('#include <begin_vertex>', VERT_BEGIN);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
        .replace('#include <color_fragment>', FRAG_COLOR)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize( vImpR * impN.x + vImpU * impN.y + vImpF * impN.z );');
    };
    mat.customProgramCacheKey = () => 'tree-impostors';
    this.mesh = new THREE.InstancedMesh(geo, mat, startCap);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(startCap * 3).fill(1), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = -1;
    this.mesh.name = 'trees';
  }

  /** how many fit before the buffers grow */
  get capacity(): number {
    return this.mesh.instanceMatrix.count;
  }

  /** double the buffers (up to `cap`) */
  grow(cap: number): void {
    const im = this.mesh;
    const n = Math.min(cap, im.instanceMatrix.count * 2);
    if (n <= im.instanceMatrix.count) return;
    const m = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16);
    m.array.set(im.instanceMatrix.array);
    m.setUsage(THREE.DynamicDrawUsage);
    im.instanceMatrix = m;
    const c = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    c.array.set(im.instanceColor!.array);
    c.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = c;
    const k = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    k.array.set(this.kindAttr.array);
    k.setUsage(THREE.DynamicDrawUsage);
    this.kindAttr = k;
    im.geometry.setAttribute('iKind', k);
  }

  /** tree `i`: at (x, y, z) relative to the mesh's origin, scale s, its species and foliage tint */
  set(i: number, x: number, y: number, z: number, s: number, kind: number, r: number, g: number, b: number): void {
    const a = this.mesh.instanceMatrix.array as Float32Array, o = i * 16;
    a[o] = s; a[o + 1] = 0; a[o + 2] = 0; a[o + 3] = 0;
    a[o + 4] = 0; a[o + 5] = s; a[o + 6] = 0; a[o + 7] = 0;
    a[o + 8] = 0; a[o + 9] = 0; a[o + 10] = s; a[o + 11] = 0;
    a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
    const c = this.mesh.instanceColor!.array as Float32Array;
    c[i * 3] = r;
    c[i * 3 + 1] = g;
    c[i * 3 + 2] = b;
    (this.kindAttr.array as Float32Array)[i] = kind;
  }

  /** `count` trees written; the mesh sits at `origin` */
  finish(count: number, origin: THREE.Vector3, visible: boolean): void {
    const im = this.mesh;
    im.count = count;
    im.visible = visible && count > 0;
    im.position.copy(origin);
    im.updateMatrix();
    for (const attr of [im.instanceMatrix, im.instanceColor!, this.kindAttr]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
