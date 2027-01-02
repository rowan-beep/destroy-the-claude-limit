// The paving of an airbase and what is painted on it, in the field's own axes (x across, z against the heading), and
// the materials of the whole base: tyre rubber where the jets touch down, paving joints, concrete slabs with their
// oil stains, weathered walls, and the apron floodlights' light after dark.

import * as THREE from 'three';
import { RUNWAY_Y } from './airfieldMeshes.consts';
import { FIELD_LAMPS, litByLamps } from '../render/lampLight';
import { NIGHT } from '../render/night';
import { makePavementTexture } from '../render/textures';
import { MASTS, SHELTERS } from './airbase';

type Geo = THREE.BufferGeometry;
type P = readonly [number, number];

/** the taxiway's middle line (m across from the runway's), and its width */
export const TAXI = { x: 185, w: 23 } as const;
/** the apron: from x0 to x1 across, its length */
export const APRON = { x0: 205, x1: 430, l: 1400 } as const;

const UP = [0, 1, 0];

/** Triangles lying on the ground at height y (any turn of their corners). */
class Sheet {
  private pos: number[] = [];
  private nor: number[] = [];
  tri(a: readonly number[], b: readonly number[], c: readonly number[]): void {
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
    this.pos.push(...a, ...(up ? b : c), ...(up ? c : b));
    this.nor.push(...UP, ...UP, ...UP);
  }
  quad(a: P, b: P, c: P, d: P, y: number): void {
    const v = [a, b, c, d].map(([x, z]) => [x, y, z]);
    this.tri(v[0], v[1], v[2]);
    this.tri(v[0], v[2], v[3]);
  }
  /** a rectangle with its middle at (x, z) */
  rect(x: number, z: number, w: number, l: number, y: number): void {
    this.quad([x - w / 2, z - l / 2], [x + w / 2, z - l / 2], [x + w / 2, z + l / 2], [x - w / 2, z + l / 2], y);
  }
  /** a slab: the rectangle, and its sides sloping down into the grass */
  slab(x: number, z: number, w: number, l: number, y: number): void {
    this.rect(x, z, w, l, y);
    const O = 1.4, B = -0.06, x0 = x - w / 2, x1 = x + w / 2, z0 = z - l / 2, z1 = z + l / 2;
    const top = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], low = [[x0 - O, B, z0 - O], [x1 + O, B, z0 - O], [x1 + O, B, z1 + O], [x0 - O, B, z1 + O]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.tri(top[i], low[i], low[j]);
      this.tri(top[i], low[j], top[j]);
    }
  }
  /** a band w wide along a path */
  band(path: readonly P[], w: number, y: number): void {
    const side = path.map((p, i): P => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [((b[1] - a[1]) / d) * (w / 2), (-(b[0] - a[0]) / d) * (w / 2)];
    });
    for (let i = 0; i < path.length - 1; i++) {
      const [p, q, s, t] = [path[i], path[i + 1], side[i], side[i + 1]];
      this.quad([p[0] + s[0], p[1] + s[1]], [q[0] + t[0], q[1] + t[1]], [q[0] - t[0], q[1] - t[1]], [p[0] - s[0], p[1] - s[1]], y);
    }
  }
  /** the rounded inside of a corner at (x, z) between two strips, towards (sx, sz) */
  fillet(x: number, z: number, sx: number, sz: number, r: number, y: number): void {
    const n = 8, cx = x + sx * r, cz = z + sz * r;
    const at = (i: number): number[] => [cx - sx * r * Math.cos((i / n) * (Math.PI / 2)), y, cz - sz * r * Math.sin((i / n) * (Math.PI / 2))];
    for (let i = 0; i < n; i++) this.tri([x, y, z], at(i), at(i + 1));
  }
  build(): Geo {
    const g = new THREE.BufferGeometry(), uv = new Float32Array((this.pos.length / 3) * 2);
    for (let i = 0; i < uv.length / 2; i++) uv.set([this.pos[i * 3] / 30, this.pos[i * 3 + 2] / 30], i * 2);
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

/** a quarter circle from (x0, z0), leaving along z, to (x1, z1), arriving along x */
function bend(x0: number, z0: number, x1: number, z1: number, n = 24): P[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * (Math.PI / 2);
    return [x0 + (x1 - x0) * (1 - Math.cos(t)), z0 + (z1 - z0) * Math.sin(t)] as P;
  });
}

/** where the links between runway and taxiway are (z) */
export const links = (L: number): number[] => [-L / 2 + 70, -L / 4, 0, L / 4, L / 2 - 70];

export interface PaveGeometry {
  asphalt: Geo;
  shoulder: Geo;
  concrete: Geo;
  white: Geo;
  yellow: Geo;
  black: Geo;
}

const made = new Map<string, PaveGeometry>();

/** The paving and the paint of a base with a runway L x W. Shared: don't change it. */
export function paveGeometry(L: number, W: number): PaveGeometry {
  const key = L + 'x' + W, had = made.get(key);
  if (had) return had;
  const Y = RUNWAY_Y, h = W / 2, tx = TAXI.x, tw = TAXI.w / 2, Z = links(L);

  const asphalt = new Sheet();
  asphalt.rect(0, 0, W, L, Y);
  for (const e of [-1, 1]) asphalt.slab(0, e * (L / 2 + 60), W, 120, Y - 0.02);
  asphalt.slab(tx, 0, tw * 2, L - 117, Y - 0.03);
  for (const z of Z) {
    asphalt.slab(tx / 2, z, tx, tw * 2, Y - 0.04);
    // the corners rounded, as wide as a jet's turn needs
    for (const s of [-1, 1]) {
      if (Math.abs(z + s * 90) > L / 2) continue;
      asphalt.fillet(h + 7.5, z + s * tw, 1, s, 26, Y - 0.045);
      asphalt.fillet(tx - tw, z + s * tw, -1, s, 26, Y - 0.045);
    }
  }
  // the taxiway's links into the apron
  for (const z of [-600, -300, 0, 300, 600]) {
    asphalt.slab((tx + APRON.x0) / 2, z, APRON.x0 - tx, 32, Y - 0.045);
    for (const s of [-1, 1]) asphalt.fillet(tx + tw, z + s * 16, 1, s, 8.4, Y - 0.046);
  }

  const shoulder = new Sheet();
  for (const e of [-1, 1]) {
    shoulder.slab(e * (h + 3.75), 0, 7.5, L + 240, Y - 0.06);
    shoulder.slab(tx + e * (tw + 2.5), 0, 5, L - 107, Y - 0.07);
  }

  const concrete = new Sheet();
  concrete.slab((APRON.x0 + APRON.x1) / 2, 0, APRON.x1 - APRON.x0, APRON.l, Y - 0.05);
  for (const a of SHELTERS) {
    concrete.slab(452, a, 64, 34, Y - 0.055);
    concrete.slab(480, a, 12, 60, Y - 0.052);
  }
  concrete.slab(560, 800, 150, 120, Y - 0.05); // the tower and its car park
  concrete.slab(557, 892, 74, 80, Y - 0.2); // inside the fuel farm's bund
  concrete.slab(560, -830, 170, 250, Y - 0.05); // the hangars

  // roads: behind the shelters, between the rows of offices, and the lanes joining them
  for (const [x, z, w, l] of [[615, 0, 7, 1900], [711, -101, 7, 772], [663, -340, 96, 6], [663, 20, 96, 6], [663, 262, 96, 6], [625, 850, 20, 7], [630, -830, 30, 7]] as const) asphalt.slab(x, z, w, l, x === 615 ? 0.14 : 0.12);
  asphalt.slab(583, 776, 64, 7, Y - 0.02);

  const white = new Sheet(), my = Y + 0.04;
  for (const s of [-1, 1]) white.rect(s * (h - 1.2), 0, 0.9, L, my);
  for (const e of [-1, 1]) {
    const th = (e * L) / 2; // (e = 1: the near end, landing towards -z)
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) white.rect(s * (2.2 + i * 2.75), th - e * 30, 1.75, 45, my);
    white.rect(0, th - e * 3, W - 3, 1.8, my);
    for (const s of [-1, 1]) white.rect(s * 13, th - e * 400, 9, 60, my);
    // the touchdown zone, every 150 m
    for (const [d, n] of [[150, 3], [300, 3], [600, 2], [750, 2], [900, 1]] as const) for (let k = 0; k < n; k++) for (const s of [-1, 1]) white.rect(s * (8 + k * 3.2), th - e * d, 1.8, 22.5, my);
  }
  for (let a = -L / 2 + 150; a < L / 2 - 150; a += 60) white.rect(0, a, 0.9, 36, my);
  // the parking spaces of the offices and the tower
  for (let k = 0; k < 12; k++) white.rect(592, 806 + k * 2.9, 5, 0.12, Y);

  const yellow = new Sheet(), black = new Sheet(), yy = Y + 0.03;
  // chevrons on the blast pads: no jet may roll there
  for (const e of [-1, 1])
    for (let k = 0; k < 4; k++) {
      const z = e * (L / 2 + 8 + k * 28), q = h - 2;
      for (const s of [-1, 1]) yellow.band([[0, z], [s * q, z + e * q]], 1, yy);
    }
  // the taxiway's middle line, its double edge lines; round the corners onto the runway and off it
  const line = (path: readonly P[], y = yy - 0.01): void => yellow.band(path, 0.3, y);
  line([[tx, -L / 2 + 60], [tx, L / 2 - 60]]);
  for (const z of Z) {
    line([[h - 4, z], [tx, z]]);
    for (const s of [-1, 1]) {
      const end = Math.abs(z + s * 60) > L / 2;
      if (!end) line(bend(tx, z + s * 32, tx - 32, z));
      // (not across the piano keys and the numbers)
      if (L / 2 - Math.abs(z + s * 48) > 100) line(bend(0.9, z + s * 48, 48, z), my + 0.01);
    }
    // the holding position: two lines and two broken ones, on black
    black.rect(h + 41.4, z, 2.9, TAXI.w, Y);
    for (const d of [42, 42.6]) yellow.rect(h + d, z, 0.3, TAXI.w, Y + 0.012);
    for (const d of [40.3, 40.9]) for (let k = -5; k <= 5; k++) yellow.rect(h + d, z + k * 2.1, 0.3, 1.05, Y + 0.012);
  }
  for (const s of [-1, 1]) {
    // (the edge lines open where the links come in)
    const cuts = [-L / 2 + 60, ...Z.flatMap((z) => [z - 24, z + 24]).sort((a, b) => a - b), L / 2 - 60];
    if (s < 0) for (let i = 0; i < cuts.length - 1; i += 2) { const a = cuts[i], b = cuts[i + 1]; if (b - a > 4) for (const d of [0.4, 0.75]) yellow.rect(tx - tw + d, (a + b) / 2, 0.15, b - a, yy - 0.01); }
    else for (const d of [0.4, 0.75]) for (const [a, b] of [[-L / 2 + 60, -618], [-582, -318], [-282, -18], [18, 282], [318, 582], [618, L / 2 - 60]]) yellow.rect(tx + tw - d, (a + b) / 2, 0.15, b - a, yy - 0.01);
  }
  // the apron: a taxi lane along it, the lines into the shelters, a row of parking places with their stop bars
  const ay = Y, lane = 405;
  line([[tx + 9, 600], [lane, 600]], ay);
  line([[tx + 9, -600], [lane, -600]], ay);
  line([[tx + 9, 0], [276, 0]], ay);
  line([[320, 0], [lane, 0]], ay);
  line([[lane, -600], [lane, 600]], ay);
  for (const a of SHELTERS) {
    line([[lane + 16, a], [512, a]], ay);
    for (const s of [-1, 1]) line(bend(lane, a + s * 16, lane + 16, a, 8), ay);
  }
  for (let k = -11; k <= 11; k++) {
    const z = k * 24;
    if (Math.abs(z) < 30) continue; // (the roundel)
    for (const x of [262, 335]) {
      line([[x - 22, z], [x + 8, z]], ay);
      yellow.rect(x + 8, z, 0.3, 4, ay);
      for (const s of [-1, 1]) white.rect(x - 2, z + s * 12, 34, 0.14, ay);
    }
  }
  const g = { asphalt: asphalt.build(), shoulder: shoulder.build(), concrete: concrete.build(), white: white.build(), yellow: yellow.build(), black: black.build() };
  made.set(key, g);
  return g;
}

// ---------------------------------------------------------------- what they are made of

/** how bright the apron floodlights are now (0 by day), and the runway's size */
export const FIELD_LOOK = { floodK: { value: 0 }, halfL: { value: 1650 }, halfW: { value: 25 }, grit: { value: null as THREE.Texture | null } };

const COMMON = /* glsl */ `
uniform sampler2D grit;
uniform float floodK, halfL, halfW;
varying vec3 vField;
// (even noise about 0, at most about +-0.5)
float gritAt( vec2 p ) { return texture2D( grit, p ).g * 4.64 - 1.0; }
float cellOf( vec2 c ) { return fract( sin( dot( c, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
// a line every "step" metres, w wide: finer than a pixel it pales instead of flickering
float lineAt( float x, float step, float w ) {
  float f = max( fwidth( x ), 1e-4 ), d = abs( fract( x / step + 0.5 ) - 0.5 ) * step;
  return ( 1.0 - smoothstep( w * 0.5, w * 0.5 + f, d ) ) * min( 1.0, w / f );
}
// tyre rubber: two dark lanes where the wheels touch down, streaked along the runway
float rubberAt( vec3 p ) {
  if ( abs( p.x ) > halfW || abs( p.z ) > halfL ) return 0.0;
  float e = halfL - abs( p.z );
  float zone = smoothstep( 120.0, 330.0, e ) * ( 1.0 - smoothstep( 620.0, 1300.0, e ) ), a = abs( p.x );
  float lane = exp( - pow( ( a - 3.0 ) / 2.3, 2.0 ) ) + 0.35 * exp( - pow( a / 8.0, 2.0 ) );
  float streak = 0.75 + 1.1 * gritAt( vec2( p.x / 5.3, p.z / 420.0 ) ) + 0.5 * gritAt( vec2( p.x / 1.9, p.z / 160.0 ) );
  return clamp( lane * ( zone + 0.13 ) * streak, 0.0, 1.0 );
}
// the masts' light: each throws it forward over the apron, as far as a lamp that high does
vec3 floodAt( vec3 p, vec3 n ) {
  if ( floodK <= 0.0 || abs( p.z ) > ${(MASTS.n * MASTS.step + 160).toFixed(1)} ) return vec3( 0.0 );
  float sum = 0.0, k0 = clamp( floor( p.z / ${MASTS.step.toFixed(1)} + 0.5 ), ${(-MASTS.n).toFixed(1)}, ${MASTS.n.toFixed(1)} );
  for ( int i = -1; i <= 1; i ++ ) {
    float k = k0 + float( i );
    if ( abs( k ) > ${MASTS.n.toFixed(1)} + 0.1 ) continue;
    vec3 d = vec3( ${MASTS.x.toFixed(1)}, ${MASTS.h.toFixed(1)}, k * ${MASTS.step.toFixed(1)} ) - p;
    float r2 = dot( d, d );
    sum += max( dot( n, d ), 0.0 ) * ${(MASTS.h ** 2).toFixed(1)} / ( r2 * sqrt( r2 ) ) * mix( 0.25, 1.0, smoothstep( -12.0, 25.0, d.x ) );
  }
  return vec3( 1.0, 0.93, 0.8 ) * sum * floodK * ( 1.0 - smoothstep( 20.0, 30.0, p.y ) );
}
// the lamps in the shelters and the hangars, on what faces the room
vec3 roomAt( vec3 p, vec3 n ) {
  if ( floodK <= 0.0 || p.x < 484.1 || p.x > 595.1 ) return vec3( 0.0 );
  vec3 c; vec3 h;
  if ( p.x < 520.5 ) { c = vec3( 502.0, 5.0, clamp( floor( ( p.z + 560.0 ) / 160.0 + 0.5 ), 0.0, 7.0 ) * 160.0 - 560.0 ); h = vec3( 18.6, 5.0, 12.5 ); }
  else { c = vec3( 571.0, 9.0, p.z < -830.0 ? -900.0 : -760.0 ); h = vec3( 23.97, 9.35, 30.97 ); }
  // (a wall's own inner face counts as inside, the slab beyond it doesn't)
  vec3 d = c - p;
  if ( any( greaterThan( abs( d - n * 0.06 ), h ) ) || dot( n, d ) <= 0.0 ) return vec3( 0.0 );
  // (from the lamps under the roof, and back from floor and walls)
  float up = clamp( d.y / h.y * 0.5 + 0.5, 0.0, 1.0 );
  return vec3( 1.0, 0.9, 0.74 ) * floodK * ( 0.16 + 0.34 * max( n.y, 0.0 ) + 0.16 * ( 1.0 - abs( n.y ) ) * ( 1.0 - 0.6 * up ) );
}
`;

/** Lambert in the field's axes: `body` changes diffuseColor (with the place, vField); the floodlights shine on it. */
function fieldMat(m: THREE.MeshLambertMaterial, name: string, body: string, ribs = false): THREE.MeshLambertMaterial {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FIELD_LOOK);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vField;\nvarying vec3 vFieldN;${ribs ? '\nattribute float rib;\nvarying float vRib;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvField = position;\nvFieldN = normal;${ribs ? '\nvRib = rib;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vFieldN;${ribs ? '\nvarying float vRib;' : ''}\n${COMMON}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{\n${body}\n}`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{ vec3 fn = normalize( vFieldN ); if ( ! gl_FrontFacing ) fn = - fn;\nreflectedLight.directDiffuse += ( floodAt( vField, fn ) + roomAt( vField, fn ) ) * BRDF_Lambert( diffuseColor.rgb ); }');
  };
  m.customProgramCacheKey = () => 'field-' + name;
  return m;
}

const PAINT = /* glsl */ `
  // worn thin, and blackened by the tyres
  float wear = gritAt( vField.xz / 7.0 ) + 0.7 * gritAt( vField.xz / 1.7 );
  diffuseColor.rgb *= ( 1.0 - 0.72 * rubberAt( vField ) ) * ( 0.9 + 0.14 * wear );`;

let mats: ReturnType<typeof make> | null = null;
function make(dune: boolean) {
  FIELD_LOOK.grit.value = makePavementTexture(77, [128, 128, 128], 0.5);
  const L = (o: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial(o);
  const asphalt = fieldMat(L({ map: makePavementTexture(21, [66, 67, 69], 0.16) }), 'asphalt', /* glsl */ `
  vec2 p = vField.xz;
  // laid in lanes, each a shade of its own; joints between them and across; old repairs
  float lane = floor( p.x / 6.25 ), tone = cellOf( vec2( lane, floor( p.y / 480.0 ) ) );
  float fixed1 = step( 0.95, cellOf( vec2( lane, floor( p.y / 23.0 ) ) ) );
  float grain = gritAt( p / 2.3 ), stain = gritAt( p / 61.0 ) + gritAt( p / 23.0 );
  diffuseColor.rgb *= 0.94 + 0.12 * tone + 0.16 * stain + 0.1 * grain * exp( - length( fwidth( p ) ) * 6.0 );
  diffuseColor.rgb *= 1.0 - 0.17 * fixed1;
  diffuseColor.rgb *= 1.0 - 0.38 * max( lineAt( p.x, 6.25, 0.07 ), lineAt( p.y, 30.0, 0.06 ) );
  diffuseColor.rgb *= 1.0 - 0.7 * rubberAt( vField );`);
  const shoulder = fieldMat(L({ map: makePavementTexture(45, [98, 96, 90], 0.2) }), 'shoulder', /* glsl */ `
  diffuseColor.rgb *= 0.95 + 0.2 * gritAt( vField.xz / 37.0 ) + 0.15 * gritAt( vField.xz / 9.0 );`);
  const concrete = fieldMat(L({ map: makePavementTexture(33, [146, 143, 136], 0.07) }), 'concrete', /* glsl */ `
  vec2 p = vField.xz, c = floor( p / 7.5 ), q = fract( p / 7.5 ) * 7.5;
  float far = exp( - length( fwidth( p ) ) * 0.25 );
  diffuseColor.rgb *= 0.95 + 0.11 * ( cellOf( c ) - 0.5 ) * far + 0.14 * gritAt( p / 53.0 ) + 0.08 * gritAt( p / 11.0 );
  // tarred joints, darker at the edges of the slabs; a few oil stains
  diffuseColor.rgb *= 1.0 - 0.5 * max( lineAt( p.x, 7.5, 0.05 ), lineAt( p.y, 7.5, 0.05 ) );
  vec2 e = min( q, 7.5 - q );
  diffuseColor.rgb *= 1.0 - 0.07 * exp( - min( e.x, e.y ) * 2.5 ) * far;
  vec2 o = ( q - 3.75 ) - ( vec2( cellOf( c + 3.1 ), cellOf( c + 7.7 ) ) - 0.5 ) * 3.0;
  float spot = step( 0.86, cellOf( c + 1.3 ) ), size = 0.3 + 0.9 * cellOf( c + 5.2 );
  diffuseColor.rgb *= 1.0 - 0.45 * spot * smoothstep( 1.0, 0.2, length( o ) / size + 0.8 * gritAt( p / 3.1 ) );`);
  // (the Dune Sea: runways of packed, dark sand; the markings stay)
  if (dune) {
    asphalt.color.setRGB(1.45, 1.15, 0.82);
    shoulder.color.setRGB(1.3, 1.08, 0.8);
  }
  const white = fieldMat(L({ color: 0xe2e2dc }), 'paint', PAINT), yellow = fieldMat(L({ color: 0xd6a81c }), 'paint', PAINT), black = fieldMat(L({ color: 0x1c1d1f }), 'paint', PAINT);
  for (const m of [asphalt, shoulder, concrete, white, yellow, black]) litByLamps(m, FIELD_LAMPS);
  const struct = fieldMat(L({ vertexColors: true, side: THREE.DoubleSide }), 'struct', /* glsl */ `
  vec3 n = abs( normalize( vFieldN ) );
  float along = n.x > 0.7 ? vField.z : n.z > 0.7 ? vField.x : vField.x;
  // rain streaks down the walls, damp at the foot; corrugated sheet
  float run = gritAt( vec2( along / 4.0, vField.y / 38.0 ) ) + 0.6 * gritAt( vec2( along, vField.y ) / 17.0 );
  diffuseColor.rgb *= 0.97 + 0.17 * run * ( n.y > 0.8 ? 0.4 : 1.0 ) - 0.14 * exp( - vField.y * 1.1 ) * ( 1.0 - step( 0.8, n.y ) );
  if ( vRib > 0.5 ) { float f = fwidth( along ) / 0.5; diffuseColor.rgb *= 1.0 + 0.16 * sin( along * 12.566 ) * exp( - f * f * 6.0 ); }`, true);
  const glass = new THREE.MeshStandardMaterial({ color: 0x1d2a33, metalness: 0.55, roughness: 0.14, side: THREE.DoubleSide });
  const lit = new THREE.MeshLambertMaterial({ color: 0x39434a, emissive: 0xffffff, side: THREE.DoubleSide });
  // (what glows is each pane's own colour: a warm room, a white lamp)
  lit.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 color;\nvarying vec3 vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = color;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlow;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vGlow * vGlow;');
  };
  lit.customProgramCacheKey = () => 'field-lit';
  lit.emissiveIntensity = 0;
  return { asphalt, shoulder, concrete, white, yellow, black, struct, glass, lit };
}

/** Paint with a picture (the runway numbers), worn like the rest. */
export function paintMat(map: THREE.Texture): THREE.Material {
  const m = fieldMat(new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false }), 'number', PAINT);
  return litByLamps(m, FIELD_LAMPS);
}

/** The materials of every base on the map. */
export const fieldMats = (dune: boolean): ReturnType<typeof make> => (mats ??= make(dune));

/** GUESS (by eye): the floodlights' and the rooms' light in the dark (`dark`: 0 at noon, 1 on a moonless night) */
export function lightBase(dark: number, sun: number): void {
  const k = Math.max(0, (dark - 0.25) / 0.75);
  FIELD_LOOK.floodK.value = (NIGHT.dark ? 4 : 0.8) * k * sun; // (PITCH BLACK: the eye gets used to the dark)
  if (mats) mats.lit.emissiveIntensity = 1.3 * k;
}
