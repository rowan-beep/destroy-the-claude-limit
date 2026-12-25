// The Rafale F4's own fittings in the pilot's view: the coaming, flat on top with its sides sloping down and cut back obliquely; the
// head-level display standing out of the panel in its block, the head-up display's lens on top of it and the pedestal under it; the
// two fins beside the head-up display and its wide clear plate with clipped corners.
// Where they are and how big: the 3D model the player named (sections of its cockpit, see rafaleCockpit.ts). All of it is our own
// geometry. GUESS: the block stands out 15 cm here, not the model's 30, or it would hide a third of either side screen from this
// jet's fixed eye point (on photographs taken from the seat both side screens are seen whole).
import * as THREE from 'three';

type Part = [THREE.BufferGeometry, THREE.Material];
type P2 = [number, number];

/** the coaming's end over the panel, from the middle out: half width, how far below its top, how far it comes back toward the pilot */
export const COAM: [number, number, number][] = [[0, 0, 0], [0.24, 0, 0], [0.258, 0.008, 0], [0.345, 0.112, 0.035], [0.376, 0.162, 0.085], [0.392, 0.235, 0.125]];
/** its underside at x, below its top */
export const coamDrop = (x: number): number => {
  const a = Math.abs(x);
  let i = 0;
  while (i + 2 < COAM.length && a > COAM[i + 1][0]) i++;
  const [p, q] = [COAM[i], COAM[i + 1]];
  return p[1] + ((q[1] - p[1]) * (a - p[0])) / (q[0] - p[0]);
};

/** the wells for the legs: from the pedestal out to the side panels, and how far down the panel they begin */
export const LEGWELL = { x0: 0.096, x1: 0.25, top: 0.285 };
/** the three mirrors along the canopy bow (angle round it from the right-hand foot, over the top) */
export const MIRRORS: [number, number][] = [[Math.PI / 2 - 0.2, Math.PI / 2 + 0.2], [0.42, 0.78], [Math.PI - 0.78, Math.PI - 0.42]];

function tris(pos: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The coaming, from the windscreen's foot to `lip` this side of the panel's top; `foot` is the glass's half width at z. */
export function rafaleCoaming(top: number, zPanel: number, lip: number, foot: (z: number) => number): THREE.BufferGeometry[] {
  type P3 = [number, number, number];
  const z1 = zPanel + lip, pos: number[] = [], full = (h: P3[]): P3[] => [...h.slice(1).reverse().map(([x, y, z]): P3 => [-x, y, z]), ...h];
  // (how far ahead of its end, how far below its top there, how wide)
  const rows = ([[-0.96, 0.36, 0.5], [-0.72, 0.237, 0.7], [-0.46, 0.133, 0.86], [-0.21, 0.052, 0.95], [-0.11, 0.022, 0.98]] as const).map(([d, fall, k]) => {
    const w = Math.min(0.392 * k, foot(z1 + d) - 0.02) / 0.392;
    return full(COAM.map(([x, y]): P3 => [x * w, top - fall - y * k, z1 + d]));
  });
  const end = full(COAM.map(([x, y, z]): P3 => [x, top - y, z1 + z]));
  rows.push(end);
  const quads = (A: P3[], B: P3[], both = false) => {
    for (let j = 0; j + 1 < A.length; j++) {
      pos.push(...A[j], ...B[j], ...B[j + 1], ...A[j], ...B[j + 1], ...A[j + 1]);
      if (both) pos.push(...A[j], ...B[j + 1], ...B[j], ...A[j], ...A[j + 1], ...B[j + 1]);
    }
  };
  for (let i = 0; i + 1 < rows.length; i++) quads(rows[i], rows[i + 1]);
  // its edge, 12 mm thick, and the underside back to the panel
  const T = 0.012, low = full(COAM.map(([x, y, z], i): P3 => [Math.max(0, x - (i > 1 ? T : 0)), top - y - (i < 4 ? T : 0), z1 + z]));
  quads(end, low, true);
  quads(low, low.map(([x, y]): P3 => [x, y, zPanel - 0.04]), true);
  return [tris(pos)];
}

/** The head-level display's block (x right, y up from the screen's middle, z out of the screen): `w` by `h` the screen, `deep` how far it stands out. */
export function rafaleBlock(w: number, h: number, deep: number, m: { dark: THREE.Material; bezel: THREE.Material; metal: THREE.Material; button: THREE.Material; lens: THREE.Material; red: THREE.Material }): Part[] {
  const out: Part[] = [], hw = w / 2 + 0.013, t = h / 2 + 0.02, b = -h / 2 - 0.018;
  // from the side, [z, y]
  const s = new THREE.Shape();
  ([[0.012, t - 0.004], [0.004, t], [-deep - 0.03, t - 0.028], [-deep - 0.03, b - 0.19], [-deep + 0.035, b - 0.19], [-0.045, b - 0.04], [0.012, b]] as P2[]).forEach(([z, y], i) => (i ? s.lineTo(-z, y) : s.moveTo(-z, y)));
  out.push([new THREE.ExtrudeGeometry(s, { depth: 2 * hw - 0.006, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 }).rotateY(Math.PI / 2).translate(-hw + 0.003, 0, 0), m.dark]);
  // the frame round the screen
  for (const [x, y, a, c] of [[0, h / 2 + 0.008, w + 0.022, 0.012], [0, -h / 2 - 0.008, w + 0.022, 0.012], [-w / 2 - 0.007, 0, 0.012, h + 0.028], [w / 2 + 0.007, 0, 0.012, h + 0.028]]) out.push([new THREE.BoxGeometry(a, c, 0.014).translate(x, y, 0.02), m.bezel]);
  // the lens in its top
  out.push([new THREE.BoxGeometry(2 * hw - 0.03, 0.003, deep * 0.72).rotateX(-0.15).translate(0, t - 0.0125, -deep * 0.5), m.lens]);
  // the keys down the pedestal, thin red lines between them, two catches
  const y0 = b - 0.075, y1 = b - 0.16, at = (y: number): [number, number] => [y, -0.045 + ((y - (b - 0.04)) / 0.15) * (deep - 0.08) + 0.003], lean = Math.atan2(deep - 0.08, 0.15);
  for (let r = 0; r < 3; r++) {
    const [y, z] = at(y0 + ((y1 - y0) * r) / 2);
    for (let k = 0; k < 4; k++) out.push([new THREE.BoxGeometry(0.026, 0.02, 0.006).rotateX(lean).translate(-0.054 + k * 0.036, y, z + 0.002), m.button]);
    const [yl, zl] = at(y - 0.0165);
    out.push([new THREE.BoxGeometry(2 * hw - 0.02, 0.0012, 0.002).rotateX(lean).translate(0, yl, zl), m.red]);
  }
  for (const sx of [-1, 1]) out.push([new THREE.BoxGeometry(0.014, 0.01, 0.012).translate(sx * 0.05, b - 0.024, -0.012), m.metal]);
  return out;
}

/** The head-up display's fins (y from the coaming's top `top` up), and its plate's outline about its middle: `hw` half wide, `h` high. */
export function rafaleHud(hw: number, h: number, top: number, z: number, m: { dark: THREE.Material; metal: THREE.Material }): { parts: Part[]; glass: THREE.Shape } {
  const parts: Part[] = [], s = new THREE.Shape();
  ([[-0.075, -0.02], [0.05, -0.02], [0.022, 0.045], [0.0, 0.118], [-0.018, 0.116], [-0.05, 0.05]] as P2[]).forEach(([a, b], i) => (i ? s.lineTo(-a, b) : s.moveTo(-a, b)));
  for (const sx of [-1, 1]) {
    parts.push([new THREE.ExtrudeGeometry(s, { depth: 0.009, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1 }).rotateY(Math.PI / 2).translate(sx * (hw + 0.006) - 0.0045, top, z), m.dark]);
    parts.push([new THREE.CylinderGeometry(0.0055, 0.0055, 0.016, 12).rotateZ(Math.PI / 2).translate(sx * (hw + 0.004), top + 0.085, z - 0.003), m.metal]);
  }
  const g = new THREE.Shape(), c = 0.034, y0 = -h / 2, y1 = h / 2;
  ([[-hw, y0], [hw, y0], [hw, y1 - c], [hw - c, y1], [-hw + c, y1], [-hw, y1 - c]] as P2[]).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  return { parts, glass: g };
}

/** One mirror let into the bow, from angle a to b; `at` gives the bow's outline and `yc` its middle's height. */
export function rafaleMirror(a: number, b: number, z: number, at: (t: number) => [number, number], yc: number, m: { dark: THREE.Material; mirror: THREE.Material }): Part[] {
  const N = 14, strip = (r0: number, r1: number, grow: number, dz: number) => {
    const pos: number[] = [], P = (t: number, r: number) => { const [x, y] = at(t), l = Math.hypot(x, y - yc) || 1; return [x - (x / l) * r, y - ((y - yc) / l) * r, z + dz + r * 0.12]; };
    for (let i = 0; i < N; i++) {
      const t0 = a - grow + ((b - a + 2 * grow) * i) / N, t1 = a - grow + ((b - a + 2 * grow) * (i + 1)) / N;
      const [A, B, C, D] = [P(t0, r0), P(t1, r0), P(t1, r1), P(t0, r1)];
      pos.push(...A, ...B, ...C, ...A, ...C, ...D, ...A, ...C, ...B, ...A, ...D, ...C);
    }
    return tris(pos);
  };
  return [[strip(0.036, 0.074, 0.012, 0), m.dark], [strip(0.0415, 0.0685, 0, 0.002), m.mirror]];
}
