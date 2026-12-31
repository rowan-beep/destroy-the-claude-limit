// The metal sleeves round the Su-57's engines, ahead of the nozzles: dark, heat-browned plates with rows of rivets and stiffening ribs across
// them, a plain darker belt behind, and a pale six-sided hatch underneath. Where they lie: the overhead photograph named in su57Shape.ts.
// GUESS: the plates' joints on top, which no picture shows sharply.
import * as THREE from 'three';
import { ENGINE, engineX } from './su57Shape';

const Z0 = 4.6, LEN = 2.72, TAU = Math.PI * 2;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

/** where each point of the sleeves lies on the picture: round the engine and along it */
export function wrapped(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g, p = f.getAttribute('position'), uv = new Float32Array(p.count * 2);
  for (let t = 0; t < p.count; t += 3) {
    const u = [0, 1, 2].map((k) => { const z = p.getZ(t + k), x = Math.abs(p.getX(t + k)) - engineX(z); return Math.atan2(p.getY(t + k) - ENGINE.y, x) / TAU + 0.5; }), top = Math.max(...u);
    // (a triangle over the seam on the inner side keeps together)
    for (let k = 0; k < 3; k++) { uv[(t + k) * 2] = top - u[k] > 0.5 ? u[k] + 1 : u[k]; uv[(t + k) * 2 + 1] = (p.getZ(t + k) - Z0) / LEN; }
  }
  return f.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

let map: THREE.DataTexture | null = null;
export function sleeveMap(): THREE.DataTexture {
  if (map) return map;
  const W = 1024, H = 512, d = new Uint8Array(W * H * 4), R = 0.68;
  const hash = (a: number, b: number) => { const q = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return q - Math.floor(q); };
  // (soft patches of heat, running on round the seam)
  const cloud = (a: number, z: number) => 0.5 + 0.25 * Math.sin(a * 3 + z * 2.1) + 0.15 * Math.sin(a * 7 - z * 4.3 + 1) + 0.1 * Math.sin(a * 13 + z * 9 + 2);
  const near = (v: number, w: number) => clamp(1 - Math.abs(v) / w);
  const JOINTS = [4.98, 5.56, 6.1, 6.62, 7.05], LONG = [-2.6, -1.95, -1.2, -0.45, 0.3, 1.05, 1.8, 2.55];
  for (let j = 0; j < H; j++) {
    const z = Z0 + ((j + 0.5) / H) * LEN;
    for (let i = 0; i < W; i++) {
      const a = ((i + 0.5) / W - 0.5) * TAU, s = a * R, c = cloud(a, z), low = clamp((-Math.sin(a) + 0.35) / 0.5);
      let k = mix(0.7, 1.2, c) * (0.93 + 0.14 * hash(Math.floor(s / 0.02), Math.floor(z / 0.35))), warm = mix(0.25, 1, cloud(a + 1.3, z * 0.7 + 4));
      if (z > 6.1 && z < 7.05) { k *= 0.72; warm *= 0.5; }
      // ribs across the underside and the flanks, one every hand's breadth
      if (z > 4.86 && z < 6.08) { const r = (z - 4.86) / 0.076, f = r - Math.floor(r); k *= 1 + low * (0.42 * near(f - 0.5, 0.2) - 0.22 * near(f - 0.8, 0.14)); }
      // rivets along the ribs' feet and the joints, 3 cm apart
      const dot = (u: number, v: number) => clamp(1.5 - Math.hypot(u, v) / 0.0045);
      const along = (s / 0.03 - Math.round(s / 0.03)) * 0.03;
      for (const q of JOINTS) { k *= 1 - 0.6 * near(z - q, 0.007); for (const e of [-0.026, 0.026]) k *= 1 + 0.5 * dot(along, z - q - e); }
      const step = (z / 0.03 - Math.round(z / 0.03)) * 0.03;
      for (const q of LONG) { const e = (a - q) * R; if (Math.abs(e) > 0.05) continue; k *= 1 - 0.5 * near(e, 0.007); for (const o of [-0.024, 0.024]) k *= 1 + 0.45 * dot(e - o, step); }
      let r = 0.047 * k * mix(0.94, 1.16, warm), g = 0.046 * k * mix(0.98, 1.03, warm), b = 0.048 * k * mix(1.05, 0.92, warm);
      // the hatch
      const hx = Math.abs(z - 5.22), hy = Math.abs((a + 1.32) * R), h = Math.max(hx, hx * 0.5 + hy * 0.866) - 0.115;
      if (h < 0) { const e = h > -0.012 ? 0.55 : 1; r = 0.33 * e; g = 0.335 * e; b = 0.33 * e; } else if (h < 0.008) { r *= 0.3; g *= 0.3; b *= 0.3; }
      const q = (j * W + i) * 4, out = (v: number) => Math.round(255 * clamp(v) ** (1 / 2.2));
      d[q] = out(r); d[q + 1] = out(g); d[q + 2] = out(b); d[q + 3] = 255;
    }
  }
  map = new THREE.DataTexture(d, W, H);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 8;
  map.needsUpdate = true;
  return map;
}
