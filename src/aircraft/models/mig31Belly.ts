// What is let into the MiG-31BM's belly: the four ejectors that push the big missiles out, each between the grooves for their fins; the pits for the
// missiles' plugs ahead of them; the infrared seeker's two tubes folded away under the nose. The openings are cut out of the painted skin.
// Where they are and what is in them: the photograph from below of a jet without missiles, "Mikoyan-Gurevich MiG-31BM bn99 2020.jpg" on Wikimedia Commons,
// through a camera fitted to our own body. GUESS: how deep they are, and the shapes of the small parts.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, join, mirror, stamp, strip, rod, roundBox } from './kit';
import { cut, below, type Plane } from './f16Gear';
import { box } from './f35aCockpit';
import { lowY, creased, sheet } from './mig31Shape';

type G = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), mix = (a: number, b: number, t: number) => a + (b - a) * t;
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

/** how far out the missiles hang, and the ejectors' and the pits' ends ahead and behind */
export const LINE = 0.46;
export const EJECTORS: readonly P2[] = [[-2.35, -0.42], [1.78, 3.86]];
const PITS: readonly { z: P2; w: number }[] = [{ z: [-2.98, -2.55], w: 0.083 }, { z: [1.08, 1.7], w: 0.097 }];
/** the seeker's slot under the nose */
export const SEEKER = { z0: -6.96, z1: -6.12, w: 0.165 } as const;

/** an opening: [how far along, how far it reaches inboard, outboard], and its whole edge as [out, along] */
type Row = [number, number, number];
const edge = (rows: Row[]): P2[] => [...rows.map(([u, , b]): P2 => [b, u]), ...[...rows].reverse().map(([u, a]): P2 => [a, u])].filter((p, i, l) => { const q = l[(i + 1) % l.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });
/** the ejector's: a wide head, the beam's narrow channel with a claw's notch on each side, the cross piece, the box behind it */
function rowsOf(len: number): Row[] {
  const k = len - 2.08; // (the front ones' channel is a little shorter)
  return ([[0, 0.1, 0.1], [0.34, 0.1, 0.1], [0.34, 0.056, 0.056], [0.66 + k / 2, 0.056, 0.056], [0.69 + k / 2, 0.056, 0.1], [0.78 + k / 2, 0.056, 0.1], [0.81 + k / 2, 0.056, 0.056], [0.89 + k, 0.056, 0.056], [1.01 + k, 0.112, 0.056], [1.06 + k, 0.112, 0.056], [1.06 + k, 0.056, 0.056], [1.2 + k, 0.056, 0.056], [1.2 + k, 0.086, 0.086], [1.52 + k, 0.086, 0.086], [1.52 + k, 0.1, 0.1], [len, 0.1, 0.1]] as Row[]).map(([u, a, b]) => [u, -a, b]);
}

/** All of it: the skin's openings, their walls, what stands in them. */
export function buildBellyMig31(v: AirframeVisual, paint: THREE.Material): void {
  const wells: G[] = [], dark: G[] = [], grey: G[] = [], pale: G[] = [], bright: G[] = [], holes: G[] = [], claws: G[] = [];
  // the skin round the openings, taken out of the body in one piece so that the cuts are quick
  const cloth: G[] = [];
  const near = (x: number, z: number) => (Math.abs(x) < 0.63 && ((z > -3.1 && z < -0.3) || (z > 0.95 && z < 4))) || (Math.abs(x) < 0.3 && z > -7.1 && z < -6);
  for (const o of v.body.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.material !== paint) continue;
    const g = m.geometry, p = g.attributes.position as THREE.BufferAttribute, ix = g.index, n = ix ? ix.count : p.count, keep: number[] = [], mine: number[] = [];
    for (let i = 0; i < n; i += 3) {
      const t = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k));
      (t.every((q) => p.getY(q) < -0.6) && t.some((q) => near(p.getX(q), p.getZ(q))) ? mine : keep).push(...t);
    }
    if (!mine.length) continue;
    const c = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'skin']) { const a = g.attributes[name] as THREE.BufferAttribute; c.setAttribute(name, new THREE.Float32BufferAttribute(mine.flatMap((q) => [a.getX(q), a.getY(q), a.getZ(q)]), 3)); }
    c.setIndex(mine.map((_, i) => i));
    g.setIndex(keep);
    cloth.push(c);
  }
  /** cuts a hole with straight sides upward along `line` ([x, z], its parts convex), gives it walls and a floor */
  const open = (parts: P2[][], line: P2[], deep: number, shade: number) => {
    for (const q of parts) {
      const mx = q.reduce((s, p) => s + p[0], 0) / q.length, mz = q.reduce((s, p) => s + p[1], 0) / q.length;
      const sides: Plane[] = q.map((a, i) => { const b = q[(i + 1) % q.length], n = V(b[1] - a[1], 0, a[0] - b[0]).normalize(); if (n.x * (mx - a[0]) + n.z * (mz - a[1]) > 0) n.negate(); return below(n, n.x * a[0] + n.z * a[1]); });
      for (const g of cloth) cut(g, sides);
    }
    const pos: number[] = [], col: number[] = [], y = (p: P2) => lowY(Math.abs(p[0]), p[1]);
    const put = (p: P2, h: number, c: number) => { pos.push(p[0], y(p) + h, p[1]); col.push(c, c, c); };
    line.forEach((a, i) => {
      const b = line[(i + 1) % line.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.12));
      for (let k = 0; k < n; k++) {
        const p: P2 = [mix(a[0], b[0], k / n), mix(a[1], b[1], k / n)], q: P2 = [mix(a[0], b[0], (k + 1) / n), mix(a[1], b[1], (k + 1) / n)];
        for (const [r, h] of [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]] as const) put(r, h ? deep : -0.001, h ? shade * 0.35 : shade);
      }
    });
    for (const t of THREE.ShapeUtils.triangulateShape(line.map(([a, b]) => new THREE.Vector2(a, b)), [])) for (const i of t) put(line[i], deep - 0.001, shade * 0.4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    wells.push(g);
  };

  for (const m of [1, -1] as const) {
    for (const [z0, z1] of EJECTORS) {
      const len = z1 - z0, R = rowsOf(len), X = (x: number) => m * (LINE + x), k = len - 2.08;
      open(R.slice(1).flatMap((b, i) => { const a = R[i]; return b[0] - a[0] < 1e-6 ? [] : [[[X(a[1]), z0 + a[0]], [X(a[2]), z0 + a[0]], [X(b[2]), z0 + b[0]], [X(b[1]), z0 + b[0]]] as P2[]]; }), edge(R).map(([x, u]): P2 => [X(x), z0 + u]), 0.14, 0.34);
      // what stands in it, drawn level and laid along the skin: x outboard, y up from the skin, z from the front end
      const ya = lowY(LINE, z0 + 0.05), yb = lowY(LINE, z1 - 0.05), M = new THREE.Matrix4().makeRotationX(-Math.atan2(yb - ya, len - 0.1)).setPosition(m * LINE, ya, z0);
      const put = (to: G[], ...g: G[]) => { for (const q of g) to.push((m < 0 ? mirror(strip(q)) : strip(q)).applyMatrix4(M)); };
      const B = (x: number, y: number, z: number, w: number, h: number, d: number, r = 0.004) => box(x, y, z, w, h, d, r), bar = (a: number[], b: number[], r: number) => rod(V(a[0], a[1], a[2]), V(b[0], b[1], b[2]), r, r, 10);
      // the head: a block with two clamps and a bolt across
      put(dark, B(0, 0.045, 0.17, 0.15, 0.06, 0.29, 0.008), B(0, 0.02, 0.07, 0.05, 0.03, 0.08), B(0, 0.022, 0.31, 0.12, 0.02, 0.04));
      put(grey, B(-0.052, 0.012, 0.19, 0.036, 0.032, 0.11), B(0.052, 0.012, 0.15, 0.036, 0.032, 0.09), bar([-0.085, 0.004, 0.245], [0.085, 0.004, 0.245], 0.011), bar([0, 0.03, 0.05], [0, -0.012, 0.05], 0.017));
      put(bright, bar([-0.06, 0, 0.105], [-0.02, 0.002, 0.13], 0.009), bar([0.03, 0.0, 0.2], [0.06, 0.0, 0.225], 0.008));
      // the beam in its channel, with the two claws
      const c0 = 0.35, c1 = 1.21 + k;
      put(dark, ...[-0.034, 0.034].map((x) => B(x, 0.03, (c0 + c1) / 2, 0.014, 0.05, c1 - c0, 0.003)), B(0, 0.075, (c0 + c1) / 2, 0.07, 0.03, c1 - c0), B(0.066, 0.02, 0.735 + k / 2, 0.05, 0.04, 0.07, 0.006), B(-0.075, 0.02, 1.025 + k, 0.055, 0.04, 0.05, 0.006));
      put(grey, bar([0, 0.036, c0], [0, 0.036, c1], 0.013), ...range(4, (i) => B(0, 0.036, mix(c0, c1, (i + 0.5) / 4), 0.052, 0.03, 0.026)), bar([0.03, 0.012, 0.735 + k / 2], [0.093, -0.004, 0.735 + k / 2], 0.009), bar([-0.03, 0.012, 1.03 + k], [-0.104, -0.004, 1.03 + k], 0.009));
      // the cross piece: two pistons with their pads, bright arms between them
      const zc = 1.36 + k;
      put(dark, B(0, 0.07, zc, 0.15, 0.03, 0.3), B(0, 0.03, zc - 0.13, 0.15, 0.05, 0.035), B(0, 0.03, zc + 0.14, 0.15, 0.05, 0.03));
      put(grey, bar([0, 0.07, zc - 0.03], [0, -0.012, zc - 0.03], 0.034), bar([0, 0.012, zc - 0.03], [0, -0.016, zc - 0.03], 0.043));
      put(claws, bar([-0.075, 0.006, zc - 0.095], [0.075, 0.006, zc + 0.045], 0.0105), bar([0.075, 0.006, zc - 0.095], [-0.075, 0.006, zc + 0.045], 0.0105), ...[-1, 1].map((s) => B(s * 0.066, 0.004, zc + 0.075, 0.03, 0.022, 0.05)));
      // the box behind it: a plate, a frame, a lock
      const zb = 1.8 + k;
      put(grey, B(0, 0.06, zb + 0.02, 0.13, 0.014, 0.3), B(0, 0.022, zb - 0.235, 0.18, 0.03, 0.022));
      put(dark, B(0, 0.04, zb + 0.225, 0.17, 0.05, 0.03), ...[-1, 1].map((s) => B(s * 0.084, 0.03, zb, 0.014, 0.035, 0.46, 0.003)), B(0, 0.05, zb - 0.09, 0.05, 0.03, 0.06));
      put(bright, bar([-0.05, 0.045, zb + 0.13], [0.05, 0.045, zb + 0.13], 0.008));
      // (the opening's bright rim)
      const loop = [...edge(R), edge(R)[0]];
      put(pale, ...loop.slice(1).map((b, i) => { const a = loop[i], n = Math.hypot(b[0] - a[0], b[1] - a[1]), q = roundBox(0.006, 0.006, n + 0.006, 0.0015); q.rotateY(Math.atan2(b[0] - a[0], b[1] - a[1])); return q.translate((a[0] + b[0]) / 2, 0.0015, (a[1] + b[1]) / 2); }));
    }
    PITS.forEach(({ z: [z0, z1], w }, i) => {
      const line: P2[] = [[m * (LINE - w), z0], [m * (LINE + w), z0], [m * (LINE + w), z1], [m * (LINE - w), z1]], zc = (z0 + z1) / 2, d = z1 - z0, y = (z: number) => lowY(LINE, z), slope = -Math.atan2(y(z1) - y(z0), d);
      open([line], line, 0.075, 0.32);
      const at = (x: number, up: number, z: number, a: number, b: number, c: number) => box(x, 0, z - zc, a, b, c, 0.004).rotateX(slope).translate(m * LINE, y(zc) + up, zc);
      for (const s of [-1, 1]) pale.push(at(s * w, 0.0015, zc, 0.009, 0.007, d), at(0, 0.0015, zc + (s * d) / 2, w * 2, 0.007, 0.009));
      if (i) {
        for (const [x, z, a, c] of [[-0.028, z0 + 0.13, 0.05, 0.16], [0.035, z0 + 0.2, 0.05, 0.2], [-0.028, z0 + 0.4, 0.06, 0.2]]) grey.push(at(m * x, 0.028, z, a, 0.02, c));
        dark.push(at(0, 0.02, z1 - 0.07, 0.15, 0.03, 0.05), at(m * 0.045, 0.02, z1 - 0.2, 0.03, 0.04, 0.16));
        bright.push(at(m * 0.035, 0.012, z0 + 0.14, 0.03, 0.016, 0.03), at(-m * 0.03, 0.012, z1 - 0.17, 0.034, 0.016, 0.034));
      } else {
        grey.push(at(m * 0.03, 0.03, zc, 0.036, 0.03, d - 0.1));
        dark.push(at(-m * 0.03, 0.04, zc + 0.03, 0.04, 0.03, d - 0.14));
      }
    });
  }

  // --- the seeker: a slot with round ends, the tubes' pale flank nearly filling it
  {
    const { z0, z1, w } = SEEKER, line = range(40, (i): P2 => { const a = (i / 40) * Math.PI * 2, s = Math.sin(a); return [w * Math.cos(a), (s > 0 ? z1 - w : z0 + w) + w * s]; });
    open([line], line, 0.1, 0.2);
    const y = (z: number) => lowY(0, z), q = w - 0.022, rows = range(29, (i) => { const t = i / 28, z = mix(z0 + 0.022, z1 - 0.022, t), e = Math.min(z - z0 - 0.022, z1 - 0.022 - z), r = e >= q ? q : Math.sqrt(Math.max(1e-6, q * q - (q - e) ** 2)); return range(17, (j) => { const a = Math.PI * (j / 16); return [-r * Math.cos(a), y(z) + 0.07 - (0.066 + 0.012 * (r / q)) * Math.sin(a) ** 0.7 * (r / q) ** 0.35, z] as [number, number, number]; }); });
    grey.push(creased(sheet(rows)));
    for (const t of [0.27, 0.73]) { const z = mix(z0, z1, t); dark.push(creased(sheet([-0.006, 0.006].map((d) => range(17, (j) => { const a = Math.PI * (j / 16); return [-(q + 0.0025) * Math.cos(a), y(z + d) + 0.069 - 0.0815 * Math.sin(a) ** 0.7, z + d] as [number, number, number]; }))))); }
    // the aerial beside it, on its brown foot
    const f = V(-0.335, lowY(0.335, -6.2), -6.2), blade = (t: number) => { const c = V(f.x - 0.02 * t, f.y - 0.235 * t, f.z + 0.055 * t), a = mix(0.047, 0.036, t); return range(13, (i) => { const b = (i / 12) * Math.PI * 2; return [c.x + 0.0075 * Math.cos(b), c.y, c.z + a * Math.sin(b)] as [number, number, number]; }); };
    bright.push(creased(sheet([-0.02, 0.25, 0.5, 0.75, 1].map(blade)), 50), creased(sheet([blade(1), blade(1).map((p) => [mix(p[0], f.x - 0.02, 0.96), p[1] - 0.004, mix(p[2], f.z + 0.055, 0.96)] as [number, number, number])]), 50));
  }

  // --- small things on the belly, both sides alike (the photograph "bn99 2020"): a round scoop with a shallow lip, a flat oval blister,
  // two T-shaped handles, two small curved aerials and two short probes under the nose
  const lumps: G[] = [], dome = (x: number, z: number, a: number, c: number, h: number, n = 9) => { const g = new THREE.SphereGeometry(1, 28, n, 0, Math.PI * 2, 0, Math.PI / 2); g.rotateX(Math.PI).scale(a, h, c); const d = (lowY(x + 0.03, z) - lowY(x - 0.03, z)) / 0.06; return g.rotateZ(Math.atan(d)).translate(x, lowY(x, z) + 0.001, z); };
  for (const m of [1, -1]) {
    const put = (to: G[], ...g: G[]) => { for (const q of g) to.push(m > 0 ? strip(q) : mirror(strip(q))); };
    put(lumps, dome(1.03, 3.08, 0.068, 0.19, 0.024), dome(1.17, 2.14, 0.062, 0.13, 0.022));
    put(holes, dome(1.17, 2.315, 0.056, 0.056, 0.016));
    for (const [x, z, w] of [[0.86, 3.82, 0.3], [0.77, 4.02, -0.25]]) {
      const y = lowY(x, z) - 0.013, c = Math.cos(w), s = Math.sin(w);
      put(bright, rod(V(x - 0.055 * c, y, z - 0.055 * s), V(x + 0.055 * c, y, z + 0.055 * s), 0.011, 0.011, 10), rod(V(x, y, z), V(x - 0.1 * s, y, z + 0.1 * c), 0.009, 0.009, 10), ...[-0.045, 0.045].map((q) => rod(V(x + q * c, y, z + q * s), V(x + q * c, y + 0.018, z + q * s), 0.008, 0.008, 8)));
    }
    if (m < 0) for (const z of [-7.0, -6.6]) {
      const y = lowY(0.27, z), row = (t: number) => range(9, (i) => { const b = (i / 8) * Math.PI * 2; return [0.27 + 0.004 * Math.cos(b), y + 0.004 - 0.062 * t, z + 0.045 * t * t + mix(0.03, 0.01, t) * Math.sin(b)] as [number, number, number]; });
      put(bright, creased(sheet([0, 0.35, 0.7, 1].map(row)), 50));
    } else for (const [x, z] of [[0.55, -7.1], [0.6, -5.98]]) { const y = lowY(x, z); put(grey, rod(V(x - 0.01, y + 0.01, z), V(x + 0.02, y - 0.035, z - 0.004), 0.012, 0.009, 10), rod(V(x + 0.02, y - 0.035, z + 0.012), V(x + 0.02, y - 0.035, z - 0.04), 0.006, 0.004, 8)); }
  }
  cloth.push(stamp(join(lumps)));

  for (const g of cloth) {
    const o = new THREE.Mesh(g, paint);
    o.castShadow = o.receiveShadow = true;
    v.body.add(o);
  }
  const std = (color: number, roughness: number, metalness: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const add = (g: G[], m: THREE.Material) => { const o = v.addMesh(join(g.map((q) => (q.attributes.color ? q : strip(q)))), m, v.body, false); o.userData.detail = true; o.receiveShadow = true; };
  add(wells, std(0x777d7c, 0.85, 0.04, { vertexColors: true, side: THREE.DoubleSide }));
  add(dark, std(0x24282a, 0.62, 0.3));
  add(holes, std(0x08090a, 0.9, 0));
  add(grey, std(0x7d8485, 0.55, 0.2));
  add(pale, std(0x8b9498, 0.6, 0.06));
  add(bright, std(0xb4b8b6, 0.42, 0.5));
  add(claws, std(0x6d7375, 0.45, 0.45));
}
