// The light of runway and deck lamps on the ground round them. The lamps of an airfield (or a carrier's deck) stand
// still, so their light is worked out once, as a map of the ground seen from above, and the pavement, the markings,
// the grass and the deck take it from there with their own colours. However many lamps: one look into one map.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SUN_UNIT } from './fireLights';

/** where on the ground a lamp stands (its field's own x and z), and its colour */
export type GroundLamp = readonly [x: number, z: number, color: readonly [number, number, number]];

/** GUESS (by eye): a lamp's light in the middle of its pool, in noon suns, at noon, and how much more on a moonless night (the eye opens up) */
const POWER_DAY = 0.12;
const POWER_DARK = 5;
/** GUESS (by eye): how wide the bright middle of a pool is, and how far from the lamp its light is gone (m) */
const CORE = 3;
const REACH = 18;

/** a lamp's light on the ground r metres from it: 1 in the middle, 0 from REACH on */
export function lampPool(r: number): number {
  if (r >= REACH) return 0;
  const f = 1 - (r / REACH) ** 2;
  return (f * f) / (1 + (r / CORE) ** 2) ** 1.25;
}

/**
 * The lamps as things to look at: under each point a dark stake down to height `foot`, and on it a small dome of
 * glass in the lamp's colour. (No stake on lamps lower than that.)
 */
export function lampFixtures(at: readonly number[], colors: readonly number[], foot: number): { stakes: THREE.BufferGeometry; domes: THREE.BufferGeometry } {
  const stakes: THREE.BufferGeometry[] = [], domes: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, r: number, gr: number, b: number): THREE.BufferGeometry => {
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set([r, gr, b], i * 3);
    return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  };
  for (let i = 0; i < at.length; i += 3) {
    const [x, y, z] = [at[i], at[i + 1], at[i + 2]], h = y - 0.05 - foot;
    domes.push(paint(new THREE.SphereGeometry(0.075, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, y - 0.05, z), colors[i], colors[i + 1], colors[i + 2]));
    if (h <= 0) continue;
    stakes.push(paint(new THREE.CylinderGeometry(0.095, 0.095, 0.07, 10).translate(x, y - 0.085, z), 0.16, 0.15, 0.06));
    stakes.push(paint(new THREE.CylinderGeometry(0.03, 0.03, h, 6, 1, true).translate(x, foot + h / 2, z), 0.1, 0.1, 0.1));
  }
  return { stakes: stakes.length ? mergeGeometries(stakes)! : new THREE.BufferGeometry(), domes: mergeGeometries(domes)! };
}

export interface LampUniforms {
  lampMap: { value: THREE.Texture };
  /** x, z where the map starts, and 1 / its size */
  lampRect: { value: THREE.Vector4 };
  /** from the world to the field's own axes (y up from the ground) */
  lampTo: { value: THREE.Matrix4 };
  /** strength (0: off) */
  lampK: { value: number };
}

export function lampUniforms(): LampUniforms {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  t.needsUpdate = true;
  return { lampMap: { value: t }, lampRect: { value: new THREE.Vector4(0, 0, 1, 1) }, lampTo: { value: new THREE.Matrix4() }, lampK: { value: 0 } };
}

/** The map of all the lamps' light. Kept as its square root (the faint outskirts need the steps), white being 1. */
export function bakeLamps(lamps: readonly GroundLamp[], stepX: number, stepZ: number): { map: THREE.DataTexture; rect: THREE.Vector4 } {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of lamps) {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
  }
  x0 -= REACH + stepX;
  z0 -= REACH + stepZ;
  const w = Math.ceil((x1 + REACH + stepX - x0) / stepX), h = Math.ceil((z1 + REACH + stepZ - z0) / stepZ);
  const sum = new Float32Array(w * h * 3);
  for (const [x, z, c] of lamps) {
    const i0 = Math.max(0, Math.floor((x - REACH - x0) / stepX)), i1 = Math.min(w - 1, Math.ceil((x + REACH - x0) / stepX));
    const j0 = Math.max(0, Math.floor((z - REACH - z0) / stepZ)), j1 = Math.min(h - 1, Math.ceil((z + REACH - z0) / stepZ));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const l = lampPool(Math.hypot(x0 + (i + 0.5) * stepX - x, z0 + (j + 0.5) * stepZ - z));
        if (l <= 0) continue;
        const at = (j * w + i) * 3;
        for (let k = 0; k < 3; k++) sum[at + k] += l * c[k];
      }
  }
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    // (lamps side by side add up: past white they keep their colour)
    const top = Math.max(1, sum[i * 3], sum[i * 3 + 1], sum[i * 3 + 2]);
    for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.round(255 * Math.sqrt(sum[i * 3 + k] / top));
    data[i * 4 + 3] = 255;
  }
  const map = new THREE.DataTexture(data, w, h);
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return { map, rect: new THREE.Vector4(x0, z0, 1 / (w * stepX), 1 / (h * stepZ)) };
}

/** Let a (Lambert or standard) material take the lamps' light. Before its first use. */
export function litByLamps<M extends THREE.Material>(mat: M, u: LampUniforms): M {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 lampTo;\nvarying vec3 vLampAt;')
      .replace('#include <project_vertex>', 'vLampAt = ( lampTo * ( modelMatrix * vec4( transformed, 1.0 ) ) ).xyz;\n#include <project_vertex>');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D lampMap;\nuniform vec4 lampRect;\nuniform float lampK;\nvarying vec3 vLampAt;')
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `{
  vec2 luv = ( vLampAt.xz - lampRect.xy ) * lampRect.zw;
  vec3 lamp = texture2D( lampMap, luv ).rgb;
  // (only on the ground they stand on: not on a hill or the sea far below)
  if ( lampK > 0.0 && all( greaterThan( luv, vec2( 0.0 ) ) ) && all( lessThan( luv, vec2( 1.0 ) ) ) ) {
    vec3 add = lamp * lamp * lampK * ( 1.0 - smoothstep( 2.0, 6.0, abs( vLampAt.y ) ) ) * BRDF_Lambert( diffuseColor.rgb );
    // (white paint close to a lamp never gets brighter than white)
    reflectedLight.directDiffuse += add / ( 1.0 + max( add.r, max( add.g, add.b ) ) * 0.9 );
  }
}
#include <aomap_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => key.call(mat) + '|lamps';
  return mat;
}

/** the strength for lampK: `dark` is 0 at noon, 1 on a moonless night (darkness) */
export const lampStrength = (dark: number): number => (POWER_DAY + POWER_DARK * dark) * SUN_UNIT;

/** the light of the lamps of the airfield nearest to the camera (the paving and the ground share it) */
export const FIELD_LAMPS = lampUniforms();
