// The F-35A's own fittings in the pilot's view: the deep hood over the one wide screen, the slanting panels on either side of it, the
// pedestal with its keypad, the sills with their latches, the broad bow with the pale explosive cord along the glass. They are the
// very parts seen from outside (f35aCockpit.ts); here they get lettering that can be read from the seat.
// GUESS: the words: the 3D model's are too coarse to read, so these are the plain names of what stands there.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { P3, join } from './kit';
import { Face, Lists, PEDESTAL, around35, sidePanel } from './f35aCockpit';

type Part = [THREE.BufferGeometry, THREE.Material];

const WORDS = ['LDG GEAR', 'HOOK', 'EMER JETT', 'PARK BRK', 'MASTER ARM', 'ARM\nSAFE', 'DEFOG', 'OFF   AUTO', 'BRT', 'VOL', 'STBY', '1', '2', '3', 'NAV', '4', '5', '6', 'COM', '7', '8', '9', 'IFF', 'CLR', '0', 'ENT', 'ALT'];
const COLS = 4, ROWS = 8;

/** all the words, one to a cell */
export function labels35(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 1024, 512);
  g.fillStyle = '#dfe3e2';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  WORDS.forEach((w, i) => {
    const x = (i % COLS) * 256 + 128, y = Math.floor(i / COLS) * 64 + 32, rows = w.split('\n');
    g.font = `bold ${rows.length > 1 ? 26 : w.length < 4 ? 50 : 38}px Arial, sans-serif`;
    rows.forEach((r, j) => g.fillText(r, x, y + (j - (rows.length - 1) / 2) * 30, 244));
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** one word laid on a panel, its middle at (u, v), `w` wide and a quarter as high, both in metres */
function word(f: Face, name: string, u: number, v: number, w: number, h: number): THREE.BufferGeometry {
  const i = WORDS.indexOf(name), V = (p: P3) => new THREE.Vector3(...p), o = V(f(u, v, h)), x = V(f(u + 0.1, v, h)).sub(o).normalize().multiplyScalar(w * 0.62), y = V(f(u, v + 0.1, h)).sub(o).normalize().multiplyScalar(w * 0.155);
  const c = [o.clone().sub(x).sub(y), o.clone().add(x).sub(y), o.clone().add(x).add(y), o.clone().sub(x).add(y)], u0 = (i % COLS) / COLS, v1 = 1 - Math.floor(i / COLS) / ROWS, uv = [[u0, v1 - 1 / ROWS], [u0 + 1 / COLS, v1 - 1 / ROWS], [u0 + 1 / COLS, v1], [u0, v1]];
  const g = new THREE.BufferGeometry(), k = [0, 1, 2, 0, 2, 3];
  g.setAttribute('position', new THREE.Float32BufferAttribute(k.flatMap((j) => c[j].toArray()), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(k.flatMap((j) => uv[j]), 2));
  g.computeVertexNormals();
  return g;
}

/** every part, in the jet's own frame, with the cockpit's materials */
export function lightningParts(m: { hood: THREE.Material; black: THREE.Material; pale: THREE.Material; metal: THREE.Material; white: THREE.Material; make: (color: number, rough: number, both?: boolean) => THREE.Material; words: THREE.Material }): Part[] {
  const l = around35(), out: Part[] = [], put = (g: THREE.BufferGeometry[], mat: THREE.Material) => { if (g.length) out.push([join(g), mat]); };
  const of: Partial<Record<keyof Lists, THREE.Material>> = { hood: m.hood, black: m.black, pale: m.pale, metal: m.metal, white: m.white, tub: m.make(0x3f4446, 0.8, true), yellow: m.make(0xb98a1c, 0.6), red: m.make(0xa3231b, 0.5, true), cord: m.make(0xb7b897, 0.7), olive: m.make(0x6b7450, 0.75) };
  for (const k of Object.keys(of) as (keyof Lists)[]) put(l[k], of[k]!);
  const [ln, lo] = sidePanel(-1), [rn, ro] = sidePanel(1), { row, sub, keys } = PEDESTAL, w: THREE.BufferGeometry[] = [];
  w.push(word(ln, 'LDG GEAR', 0.46, 0.9, 0.044, 0.006), word(ln, 'HOOK', 0.46, 0.15, 0.026, 0.006), word(lo, 'EMER JETT', 0.53, 0.66, 0.036, 0.006), word(lo, 'PARK BRK', 0.53, 0.3, 0.034, 0.006));
  w.push(word(rn, 'MASTER ARM', 0.54, 0.72, 0.046, 0.006), word(rn, 'ARM\nSAFE', 0.54, 0.36, 0.05, 0.006), word(ro, 'DEFOG', 0.51, 0.66, 0.03, 0.006), word(ro, 'OFF   AUTO', 0.51, 0.31, 0.042, 0.006));
  w.push(word(row, 'BRT', 0.27, 0.82, 0.022, 0.006), word(row, 'VOL', 0.76, 0.82, 0.022, 0.006), word(sub, 'STBY', 0.25, 0.3, 0.02, 0.002));
  ['1', '2', '3', 'NAV', '4', '5', '6', 'COM', '7', '8', '9', 'IFF', 'CLR', '0', 'ENT', 'ALT'].forEach((k, i) => w.push(word(keys, k, 0.2525 + (i % 4) * 0.125, 0.84 - Math.floor(i / 4) * 0.22, 0.022, 0.009)));
  out.push([mergeGeometries(w)!, m.words]); // (with their places on the sheet of words)
  return out;
}
