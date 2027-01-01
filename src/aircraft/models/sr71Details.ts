// The SR-71A's small parts: the air data boom with its hooked side probe, the lamps and the beacons, the whip aerials under the chines, the navigator's
// star window, the two slots ahead of the windscreen, the fins' and the tail's fittings.
//
// Placed on free photographs: "Front view of an SR-71A.jpg" (the boom from above), "SR-71 Blackbird Nosedown View.jpg" (the boom from ahead),
// "SR-71A in flight near Beale AFB 1981.JPEG" (the beacon on the back), "NASA's SR-71A aircraft taxiing.jpg" (the slots, the aerials),
// "26 0019097 Rohr Collection Image.jpg" (the star window). GUESS: the lamps at the wings' tips.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, rod, strip, tube } from './kit';
import { decal } from './f35aDetails';
import { TAIL, chineX, chineY, creased, reach2, sheet, skinY, tipY } from './sr71Shape';

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ring = (cx: number, cy: number, rx: number, ry: number, n = 20): P2[] => range(n, (i): P2 => [cx + rx * Math.cos((i / n) * 2 * Math.PI), cy + ry * Math.sin((i / n) * 2 * Math.PI)]);

export function buildDetailsSr71(v: AirframeVisual, skin: (g: Geo) => void): void {
  const body: Geo[] = [], metal: Geo[] = [], dark: Geo[] = [], glass: Geo[] = [], red: Geo[] = [], lampR: Geo[] = [], lampG: Geo[] = [], white: Geo[] = [], steel: Geo[] = [];
  const add = (g: Geo[], m: THREE.Material) => { if (g.length) v.addMesh(join(g.map((q) => strip(q))), m, v.body, false).userData.detail = true; };
  const shiny = (c: number, e = 0, metalness = 0.05) => new THREE.MeshStandardMaterial({ color: c, emissive: e, roughness: 0.14, metalness });
  const top = (x: number, t: number) => V(x, skinY(x, t + TAIL, true), t + TAIL), low = (x: number, t: number) => V(x, skinY(x, t + TAIL, false), t + TAIL);

  // --- the boom on the nose: thick where it leaves the radome, drooping a little; on its left a hook with a round head that feels the air's direction
  {
    const at = (t: number) => mix(0.145, 0.055, (t + 31.79) / (-32.72 + 31.79)), rows = ([[-31.66, 0.062], [-31.79, 0.05], [-31.95, 0.041], [-32.2, 0.035], [-32.45, 0.029], [-32.66, 0.022], [-32.705, 0.019], [-32.72, 0.014]] as P2[]).map(([t, r]) => range(21, (i): P3 => { const a = (i / 20) * 2 * Math.PI; return [r * Math.cos(a), at(t) + r * Math.sin(a), t + TAIL]; }));
    metal.push(creased(sheet(rows), 40));
    dark.push(creased(sheet([rows[rows.length - 1], rows[rows.length - 1].map(([x, y, z]): P3 => [x * 0.1, at(-32.72) + (y - at(-32.72)) * 0.1, z + 0.012])]), 40));
    const P = (x: number, y: number, t: number) => V(-x, at(t) - y, t + TAIL);
    metal.push(tube([P(0.02, 0, -32.2), P(0.075, 0.012, -32.255), P(0.118, 0.02, -32.3), P(0.13, 0.022, -32.345), P(0.13, 0.022, -32.4)], 0.0105, 20, 10), new THREE.SphereGeometry(0.0165, 16, 12).translate(-0.13, at(-32.41) - 0.022, -32.41 + TAIL));
    for (const a of [0.4, 2.1, 3.9, 5.5]) dark.push(new THREE.SphereGeometry(0.0022, 6, 5).translate(-0.13 + 0.009 * Math.cos(a), at(-32.41) - 0.022 + 0.009 * Math.sin(a), -32.424 + TAIL));
    steel.push(rod(V(0, at(-31.955), -31.955 + TAIL), V(0, at(-31.975), -31.975 + TAIL), 0.0435, 0.0435, 20));
  }

  // --- ahead of the windscreen: two slots that blow the rain off it
  for (const s of [1, -1] as const) dark.push(decal([[0.1, -28.02], [0.235, -27.99], [0.235, -27.945], [0.1, -27.965]].map(([x, t]): P2 => [x * s, t]), (x, t) => top(x, t), V(0, 1, 0), 0.0025, 6));
  // --- the five slots low on each side of the nose
  for (const s of [1, -1] as const) for (let i = 0; i < 5; i++) { const t = -28.62 + i * 0.062; dark.push(decal([[0.8, t], [0.98, t + 0.02], [0.98, t + 0.05], [0.8, t + 0.03]].map(([x, q]): P2 => [x * s, q]), (x, q) => top(x, q), V(s * 0.5, 1, 0), 0.0025, 4)); }

  // --- the star window behind the rear cockpit: round, in a flat ring
  {
    const c: P2 = [0, -23.43];
    steel.push(decal(ring(c[0], c[1], 0.125, 0.125, 28), (x, t) => top(x, t), V(0, 1, 0), 0.0025, 6));
    glass.push(decal(ring(c[0], c[1], 0.095, 0.095, 28), (x, t) => top(x, t), V(0, 1, 0), 0.0045, 6));
  }

  // --- aerials: a blade on the back, a whip under each chine, a blade on the keel
  const blade = (x: number, y: number, t: number, h: number, c0: number, c1: number, back: number, w: number): Geo => creased(sheet(range(5, (k) => { const u = k / 4, c = mix(c0, c1, u), z0 = t + back * u + TAIL; return range(17, (i): P3 => { const a = (i / 16) * 2 * Math.PI, q = Math.cos(a); return [x + w * (1 - 0.5 * u) * Math.sin(a) * (1 - 0.3 * q), y + h * u, z0 + (c / 2) * (1 - q)]; }); })), 50);
  const cap = (x: number, y: number, t: number, c: number, w: number): Geo => creased(sheet([range(17, (i): P3 => { const a = (i / 16) * 2 * Math.PI, q = Math.cos(a); return [x + w * 0.5 * Math.sin(a) * (1 - 0.3 * q), y, t + TAIL + (c / 2) * (1 - q)]; }), range(17, (): P3 => [x, y, t + TAIL + c / 2])]), 50);
  {
    const y = skinY(0, -24.6 + TAIL, true) - 0.01;
    body.push(blade(0, y, -24.72, 0.13, 0.22, 0.12, 0.1, 0.013), cap(0, y + 0.13, -24.62, 0.12, 0.013));
    const k = skinY(0, -21.4 + TAIL, false) + 0.01;
    body.push(blade(0, k, -21.5, -0.2, 0.3, 0.16, 0.12, 0.016), cap(0, k - 0.2, -21.38, 0.16, 0.016));
  }
  for (const s of [1, -1] as const) { const a = low(1.22 * s, -24), b = V(1.275 * s, a.y - 0.2, a.z + 0.06); steel.push(rod(a.clone().add(V(0, 0.02, 0)), a.clone().add(V(0.004 * s, -0.02, 0.004)), 0.016, 0.012, 12), rod(a.clone().add(V(0.004 * s, -0.02, 0.004)), b, 0.006, 0.003, 8)); }

  // --- the beacons: a red glass on the back and on the keel
  for (const [t, up] of [[-18.38, true], [-17.1, false]] as const) {
    const p = up ? top(0, t) : low(0, t), m = up ? 1 : -1;
    steel.push(new THREE.CylinderGeometry(0.06, 0.068, 0.02, 24).translate(0, p.y + m * 0.006, p.z));
    red.push(new THREE.SphereGeometry(0.046, 20, 12, 0, 2 * Math.PI, 0, Math.PI / 2).scale(1, 1.3, 1).rotateX(up ? 0 : Math.PI).translate(0, p.y + m * 0.014, p.z));
    v.addNavLight(V(0, p.y + m * 0.05, p.z), 'strobe', 0.018);
  }
  // --- the lamps: on the wings' tips and on the chines beside the cockpit, a white one in the tail's tip
  for (const s of [1, -1] as const) {
    const t = -3.55, x = reach2(t), p = V(s * (x - 0.004), tipY(t), t + TAIL);
    (s < 0 ? lampR : lampG).push(new THREE.SphereGeometry(0.03, 14, 10).scale(0.55, 0.45, 1.8).translate(p.x, p.y, p.z));
    v.addNavLight(p, s < 0 ? 'red' : 'green', 0.022);
  }
  for (const s of [1, -1] as const) {
    const t = -25.8, q = V(s * (chineX(t) - 0.006), chineY(t), t + TAIL);
    (s < 0 ? lampR : lampG).push(new THREE.SphereGeometry(0.024, 14, 10).scale(0.5, 0.45, 1.9).translate(q.x, q.y, q.z));
    v.addNavLight(q, s < 0 ? 'red' : 'green', 0.016);
  }
  white.push(new THREE.SphereGeometry(0.016, 12, 10).translate(0, 0.02, 0.128 + TAIL));

  skin(join(body.map((g) => strip(g))));
  add(metal, new THREE.MeshStandardMaterial({ color: 0x8f877a, roughness: 0.36, metalness: 0.75 }));
  add(steel, new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.6, metalness: 0.25 }));
  add(dark, new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.9 }));
  add(glass, shiny(0x1d2a30, 0, 0.3));
  add(red, shiny(0x8c1a12, 0x140202));
  add(lampR, shiny(0x7a1c15, 0x120202));
  add(lampG, shiny(0x145a38, 0x020f07));
  add(white, shiny(0xcfd2cc, 0x181814));
}
