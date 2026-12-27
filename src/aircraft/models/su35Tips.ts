// The Su-35S's wingtips. Without tip missiles: the long jamming pods (L265), as on the reference model. With them: the launch rail that the
// real jet has there instead (it carries one or the other): a deep beam along the wing's end with the missile's launcher under it.
// The pod: measured on "Su-35S (War Thunder)" by 610member (Sketchfab, CC BY).
// The rail: after photographs of 07 RED at Paris in 2013 (a pale rounded cap in front, two light strips at the rear, the lower side slanting up
// to the wing's rear corner). GUESS: its size, 3.2 m long, 12 cm wide and 20 cm deep.

import * as THREE from 'three';
import { join, mirror, stamp, strip } from './kit';
import { decal } from './f35aDetails';
import { pod, eased } from './typhoonDetails';
import { creased, tipPod, tipCorner, POD } from './su35Shape';
import { WINGTIPS } from './wingtips';

type Geo = THREE.BufferGeometry;
/** the rail: its middle across, its middle up, half its width and depth, its ends */
export const RAIL = { x: 7.369, y: 0.262, w: 0.06, h: 0.1, z0: 1.7, z1: 4.92 } as const;

type Part = { geo: [Geo, Geo]; mat: 'paint' | 'ends' | 'lamp' | 'dark' | 'glow' };
const kept: { pod?: Part[]; rail?: Part[] } = {};
const both = (g: Geo, mat: Part['mat']): Part => ({ geo: [stamp(mirror(g.clone())), stamp(g)], mat });

/** the lamp in its small fairing on an outer face at x, a rounded glass behind it */
const lampFairing = (x: number, y: number): Geo => pod(eased([[4.52, x - 0.012, y, 0.012, 0.012], [4.58, x, y, 0.022, 0.022], [4.68, x + 0.004, y, 0.028, 0.028]], 6), 22);
const lampGlass = (x: number, y: number): Geo => pod(eased([[4.72, x + 0.004, y, 0.028, 0.028], [4.77, x + 0.003, y, 0.023, 0.023], [4.808, x, y, 0.004, 0.004]], 6), 22);

function podParts(): Part[] {
  const x = POD.x + 0.1845, y = POD.y(4.7), side = pod(eased([[1.55, POD.x - 0.17, POD.y(1.55) - 0.085, 0.004, 0.004], [1.68, POD.x - 0.172, POD.y(1.68) - 0.085, 0.022, 0.022], [2.2, POD.x - 0.172, POD.y(2.2) - 0.085, 0.022, 0.022], [2.34, POD.x - 0.17, POD.y(2.34) - 0.085, 0.004, 0.004]], 12), 18);
  return [both(creased(join([tipPod('tube'), tipCorner()])), 'paint'), both(creased(strip(lampFairing(x, y))), 'paint'), both(creased(tipPod('ends')), 'ends'), both(strip(side), 'ends'), both(strip(lampGlass(x, y)), 'lamp')];
}

function railParts(): Part[] {
  const { x, y, w, h, z0, z1 } = RAIL, top = y + h, row = (z: number, a: number, b: number, up = top - b) => [z, x, up, a, b, 6] as const, zc = z0 + 0.24;
  // the cap: a blunt round nose, a little slimmer than the beam behind it
  const cap = pod([...[0, 3, 12, 24, 38, 54, 72, 90].map((a) => { const q = Math.sin((a * Math.PI) / 180), t = 1 - Math.cos((a * Math.PI) / 180); return [z0 + 0.11 * t, x, y, Math.max(0.0005, (w - 0.004) * q), Math.max(0.0005, (h - 0.006) * (a ? 0.4 + 0.6 * q : 0)), 3 + 3 * q] as const; }), [zc, x, y, w - 0.004, h - 0.006, 6]], 36);
  const beam = pod([[zc - 0.002, x, y, 0.004, 0.004, 6], row(zc, w - 0.006, h - 0.006, y), row(zc + 0.008, w, h), row(z1 - 0.52, w, h), row(z1 - 0.44, w, h - 0.004), row(z1 - 0.05, w - 0.006, 0.05), row(z1 - 0.012, w - 0.012, 0.036), row(z1, w - 0.026, 0.02, top - 0.036), row(z1 + 0.001, 0.002, 0.002, top - 0.036)], 40);
  const face = (z: number, q: number) => new THREE.Vector3(x + w, q, z), OUT = new THREE.Vector3(1, 0, 0), box = (za: number, zb: number, ya: number, yb: number, lift: number): Geo => strip(decal([[za, ya], [zb, ya], [zb, yb], [za, yb]], face, OUT, lift, 2));
  const seams = [2.4, 2.75, 3.35, 3.9].map((z) => box(z, z + 0.006, y - h * 0.8, y + h * 0.8, 0.0012)), strips = [[3.98, 4.22], [4.28, 4.42]] as const;
  return [
    both(creased(strip(beam)), 'paint'), both(creased(strip(lampFairing(x + w - 0.004, y + 0.03))), 'paint'), both(creased(strip(cap)), 'ends'), both(strip(lampGlass(x + w - 0.004, y + 0.03)), 'lamp'),
    both(join([...seams, ...strips.map(([a, b]) => box(a - 0.012, b + 0.012, y - 0.012, y + 0.068, 0.0012))]), 'dark'), both(join(strips.map(([a, b]) => box(a, b, y, y + 0.056, 0.007))), 'glow'),
  ];
}

const mats: Partial<Record<Part['mat'], THREE.Material>> = {};
const material = (k: Exclude<Part['mat'], 'paint'>): THREE.Material => (mats[k] ??= new THREE.MeshStandardMaterial({ ends: { color: 0x8c9092, roughness: 0.6 }, glow: { color: 0xcfc8a4, emissive: 0x1a1d0e, roughness: 0.55, side: THREE.DoubleSide }, lamp: { color: 0xc4c8c8, roughness: 0.25 }, dark: { color: 0x2a2f33, roughness: 0.8, side: THREE.DoubleSide } }[k]));

WINGTIPS.SU35 = {
  stations: [1, 12],
  make(v, side, armed) {
    const parts = armed ? (kept.rail ??= railParts()) : (kept.pod ??= podParts());
    // (the red and the green light sit in the lamp's fairing)
    v.moveNavLight(side < 0 ? 'red' : 'green', side * (armed ? RAIL.x + RAIL.w - 0.0005 : POD.x + 0.1885), armed ? RAIL.y + 0.03 : POD.y(4.7), 4.7);
    return parts.map((p) => {
      const m = new THREE.Mesh(p.geo[side < 0 ? 0 : 1], p.mat === 'paint' ? v.skinNow : material(p.mat));
      m.castShadow = m.receiveShadow = p.mat !== 'dark';
      return m;
    });
  },
};
