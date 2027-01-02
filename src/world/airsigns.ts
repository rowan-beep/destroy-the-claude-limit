// Figures on an airbase: the runway's numbers, and the boards beside it with the thousands of feet left.

import * as THREE from 'three';
import { RUNWAY_Y } from './airfieldMeshes.consts';

/** strokes of the figures 0-9, as painted on a runway: 3 wide, 9 high, one thick (x, y from the bottom left) */
const FIGURES: readonly (readonly (readonly [number, number, number, number])[])[] = [
  [[0, 0, 1, 9], [2, 0, 1, 9], [0, 0, 3, 1], [0, 8, 3, 1]],
  [[1, 0, 1, 9], [0.3, 7, 0.9, 1]],
  [[0, 8, 3, 1], [2, 4, 1, 5], [0, 4, 3, 1], [0, 0, 1, 5], [0, 0, 3, 1]],
  [[0, 8, 3, 1], [2, 0, 1, 9], [0.6, 4, 2, 1], [0, 0, 3, 1]],
  [[0, 3, 1, 6], [2, 0, 1, 9], [0, 3, 3, 1]],
  [[0, 8, 3, 1], [0, 4, 1, 5], [0, 4, 3, 1], [2, 0, 1, 5], [0, 0, 3, 1]],
  [[0, 8, 3, 1], [0, 0, 1, 9], [0, 4, 3, 1], [2, 0, 1, 5], [0, 0, 3, 1]],
  [[0, 8, 3, 1], [2, 0, 1, 9]],
  [[0, 0, 1, 9], [2, 0, 1, 9], [0, 0, 3, 1], [0, 4, 3, 1], [0, 8, 3, 1]],
  [[0, 4, 1, 5], [2, 0, 1, 9], [0, 0, 3, 1], [0, 4, 3, 1], [0, 8, 3, 1]],
];

const sheets: (THREE.Texture | null)[] = [null, null];
/** the figures side by side: white on nothing (paint), or on black (`board`) */
export function digitSheet(board = false): THREE.Texture {
  const had = sheets[+board];
  if (had) return had;
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 256;
  const g = c.getContext('2d')!;
  if (board) g.fillRect(0, 0, 1280, 256);
  g.fillStyle = board ? '#f4f2e6' : '#e8e8e2';
  FIGURES.forEach((f, i) => {
    for (const [x, y, w, h] of f) g.fillRect(i * 128 + 22 + x * 28, 256 - 20 - (y + h) * 24, w * 28, h * 24);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return (sheets[+board] = t);
}

class Cards {
  private pos: number[] = [];
  private uv: number[] = [];
  private nor: number[] = [];
  /** a figure on a card: its bottom left corner, the way across it and up it */
  add(n: number, o: readonly number[], x: readonly number[], y: readonly number[]): void {
    const at = (u: number, v: number): number[] => [0, 1, 2].map((k) => o[k] + x[k] * u + y[k] * v);
    const m = new THREE.Vector3(...x).cross(new THREE.Vector3(...y)).normalize();
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      this.pos.push(...at(u, v));
      this.uv.push((n + 0.02 + u * 0.96) / 10, v);
      this.nor.push(m.x, m.y, m.z);
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return g;
  }
}

/** The numbers at both ends of a runway L long, each read by the pilot landing there. */
export function numberGeometry(near: string, far: string, L: number): THREE.BufferGeometry {
  const c = new Cards(), w = 8, h = 21;
  for (const [txt, s] of [[near, 1], [far, -1]] as const)
    for (let i = 0; i < 2; i++) c.add(+txt[i], [s * (i - 1) * w, RUNWAY_Y + 0.05, s * (L / 2 - 62)], [s * w, 0, 0], [0, 0, -s * h]);
  return c.build();
}

/** The distance boards, every thousand feet down both sides of a runway L x W: on each face, the thousands left for a jet coming towards it. */
export function signGeometry(L: number, W: number): THREE.BufferGeometry {
  const c = new Cards(), FT = 304.8, total = Math.floor(L / FT), w = 1.05, h = 1.7, y = 0.5;
  for (let n = 1; n <= total; n++)
    for (const side of [-1, 1])
      for (const s of [-1, 1]) {
        // (s = 1: seen rolling towards -z)
        const left = s > 0 ? n : total + 1 - n, x = side * (W / 2 + 21), z = -L / 2 + n * FT + s * 0.1, d = String(left);
        for (let i = 0; i < d.length; i++) c.add(+d[i], [x + s * (i - d.length / 2) * w, y, z], [s * w, 0, 0], [0, h, 0]);
      }
  return c.build();
}
