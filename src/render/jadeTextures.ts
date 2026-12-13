// Ground textures of the Jade Archipelago's terrain shader (that map only; see
// createTerrainMaterial in world/terrainLOD.ts).
//
// The forest canopy seen from above: a tileable sheet of tree crowns 5 to 10 m
// across, packed edge to edge with dark gaps between them. It covers the forest
// floor wherever the trees stand thick, from a few hundred metres out, so a
// forest reads as one rolling roof of crowns between and beyond the 3D trees.
//   R = crown height (0 in the gaps, 1 on top of a crown)
//   G = the crown's own tint (0..1: each tree a slightly different green)
//   B = leaf clusters over the crown (fine noise)

import * as THREE from 'three';
import { tileableNoiseData } from './textures';

/** World size (m) one tile of the canopy texture covers. */
export const CANOPY_TILE = 160;

let canopy: THREE.Texture | null = null;

function hash(a: number, b: number, c: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

export function getCanopyTexture(): THREE.Texture {
  if (canopy) return canopy;
  const size = 512;
  // a jittered grid of crowns, 16 to a side (10 m apart), wrapping round so the tile repeats seamlessly
  const cells = 16;
  const cs = size / cells;
  const leaf = tileableNoiseData(size, 211, 3, 48);
  // each cell's crowns: centre (within the cell), radius, height, tint (a big one, and sometimes a smaller one)
  const P = new Float32Array(cells * cells * 2 * 5);
  for (let gj = 0; gj < cells; gj++) {
    for (let gi = 0; gi < cells; gi++) {
      for (let k = 0; k < 2; k++) {
        const o = ((gj * cells + gi) * 2 + k) * 5;
        P[o] = (0.15 + 0.7 * hash(gi, gj, 1 + k * 5)) * cs;
        P[o + 1] = (0.15 + 0.7 * hash(gi, gj, 2 + k * 5)) * cs;
        // (no second crown in most cells)
        P[o + 2] = k === 1 && hash(gi, gj, 9) > 0.55 ? 0 : cs * (k ? 0.38 + 0.2 * hash(gi, gj, 3) : 0.62 + 0.38 * hash(gi, gj, 4));
        P[o + 3] = 0.72 + 0.28 * hash(gi, gj, 6 + k);
        P[o + 4] = hash(gi, gj, 8 + k * 3);
      }
    }
  }
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ci = Math.floor(x / cs), cj = Math.floor(y / cs);
      let best = 0, tint = 0.5;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          // (wrapping round, so the tile repeats seamlessly)
          const gi = (ci + di + cells) % cells, gj = (cj + dj + cells) % cells;
          for (let k = 0; k < 2; k++) {
            const o = ((gj * cells + gi) * 2 + k) * 5;
            const r = P[o + 2];
            if (r === 0) continue;
            const dx = x + 0.5 - ((ci + di) * cs + P[o]), dy = y + 0.5 - ((cj + dj) * cs + P[o + 1]);
            const q = (dx * dx + dy * dy) / (r * r);
            if (q >= 1) continue;
            // a rounded, slightly lumpy dome
            const hgt = Math.sqrt(1 - q) * P[o + 3];
            if (hgt > best) {
              best = hgt;
              tint = P[o + 4];
            }
          }
        }
      }
      const i = (y * size + x) * 4;
      data[i] = Math.round(Math.min(1, best) * 255);
      data[i + 1] = Math.round(tint * 255);
      data[i + 2] = Math.round(Math.max(0, Math.min(1, 0.5 + 0.5 * leaf[y * size + x])) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  canopy = tex;
  return tex;
}
