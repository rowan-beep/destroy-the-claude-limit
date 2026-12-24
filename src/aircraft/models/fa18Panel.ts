// The Super Hornet's own fittings in the pilot's view: the glareshield with its rounded shoulders and the plate over the touch
// keypad, the head-up display's two raked ladder frames and its yellow-green lens, the keypad's knobs, and the canopy's
// yellow-and-black jettison handle on the left.
// Where they are and how big: War Thunder's F/A-18E Block 2 seen from its own pilot's eye, the 3D model the player named, looked at
// through its viewer. All of it is our own geometry. GUESS: sizes good to about 1 cm; the fire and caution lights stand on the
// plate, which is blank on the model.
import * as THREE from 'three';

type Part = [THREE.BufferGeometry, THREE.Material];
type P2 = [number, number];

/** the glareshield's end over the panel, from the middle out: half width and how far below its top */
export const HOOD: P2[] = [[0, 0], [0.1, 0.002], [0.16, 0.012], [0.225, 0.04], [0.27, 0.077], [0.292, 0.115], [0.3, 0.175]];
/** the plate at its end: half width and height */
export const PLATE = { hw: 0.108, h: 0.046 };

/** The glareshield, from the windscreen's foot to `lip` this side of the panel's top; `foot` is the glass's half width at z. */
export function rhinoHood(top: number, zPanel: number, lip: number, foot: (z: number) => number): THREE.BufferGeometry[] {
  const pos: number[] = [], z1 = zPanel + lip;
  // (how far ahead of its end, how far below its top there, how wide)
  const secs = ([[-1.05, 0.215, 0.5], [-0.82, 0.155, 0.8], [-0.6, 0.1, 0.93], [-0.36, 0.045, 0.98], [-0.13, 0.008, 1], [0, 0, 1]] as const).map(([d, fall, k]) => {
    const z = z1 + d, w = Math.min(0.3 * k, foot(z) - 0.03) / 0.3, half = HOOD.map(([x, y]): P2 => [x * w, top - fall - y]);
    return { z, pts: [...half.slice(1).reverse().map(([x, y]): P2 => [-x, y]), ...half] };
  });
  for (let i = 0; i + 1 < secs.length; i++) {
    const A = secs[i], B = secs[i + 1];
    for (let j = 0; j + 1 < A.pts.length; j++) {
      const p = (S: typeof A, k: number) => [S.pts[k][0], S.pts[k][1], S.z];
      pos.push(...p(A, j), ...p(B, j), ...p(B, j + 1), ...p(A, j), ...p(B, j + 1), ...p(A, j + 1));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // its edge: the outline, 12 mm thick, back to the panel
  const T = 0.012, all: P2[] = [...HOOD.slice(1).reverse().map(([x, y]): P2 => [-x, -y]), ...HOOD.map(([x, y]): P2 => [x, -y])];
  const low = all.map(([x, y]): P2 => [x * (1 - T / 0.3), y - T * (1 - Math.abs(x) / 0.4)]).reverse(), s = new THREE.Shape();
  [...all, ...low].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const rim = new THREE.ExtrudeGeometry(s, { depth: lip + 0.02, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 });
  const plate = new THREE.BoxGeometry(2 * PLATE.hw, PLATE.h, 0.05).translate(0, top - PLATE.h / 2 + 0.002, z1 - 0.018);
  return [g, rim.translate(0, top, zPanel - 0.02), plate];
}

/** The head-up display: its well and lens in the glareshield, and a raked frame either side of the glass (y from `y0` to `y1`). */
export function rhinoHud(hw: number, y0: number, y1: number, top: number, z: number, m: { dark: THREE.Material; metal: THREE.Material; lens: THREE.Material }): Part[] {
  const parts: Part[] = [], h = y1 - y0;
  parts.push([new THREE.BoxGeometry(2 * hw - 0.02, 0.02, 0.24).rotateX(0.05).translate(0, top - 0.013, z - 0.06), m.dark]);
  parts.push([new THREE.CircleGeometry(1, 36).scale(hw * 0.72, 0.052, 1).rotateX(-Math.PI / 2 + 0.12).translate(0, top + 0.003, z - 0.055), m.lens]);
  parts.push([new THREE.CylinderGeometry(0.012, 0.012, 0.07, 14).rotateX(Math.PI / 2).translate(0, top + 0.006, z + 0.03), m.dark]);
  // the frames: broad and open at the foot, leaning back toward the pilot, their heads below the pilot's eye (z, y)
  const s = new THREE.Shape(), o = new THREE.Path(), yt = y0 + h * 0.62;
  ([[-0.085, top - 0.02], [0.0, top - 0.02], [0.02, yt - 0.03], [0.024, yt], [0.01, yt + 0.008], [-0.02, yt - 0.012]] as P2[]).forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b)));
  ([[-0.068, top + 0.002], [-0.01, top + 0.002], [0.007, yt - 0.036], [-0.016, yt - 0.03]] as P2[]).forEach(([a, b], i) => (i ? o.lineTo(a, b) : o.moveTo(a, b)));
  s.holes.push(o);
  for (const sx of [-1, 1]) for (const d of [0.003, 0.014]) parts.push([new THREE.ExtrudeGeometry(s, { depth: 0.005, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(sx * (hw + d) + 0.0025, 0, z), m.dark]);
  for (const sx of [-1, 1]) for (const [y, dz] of [[yt - 0.006, 0.014], [top + 0.05, -0.03]]) parts.push([new THREE.CylinderGeometry(0.006, 0.006, 0.02, 12).rotateZ(Math.PI / 2).translate(sx * (hw + 0.009), y, z + dz), m.metal]);
  return parts;
}

/** The knobs round the touch keypad (x right, y up from its middle, z toward the pilot). */
export function rhinoKnobs(m: { dark: THREE.Material; metal: THREE.Material; white: THREE.Material }): Part[] {
  const out: Part[] = [], knob = (x: number, y: number, r: number) => {
    out.push([new THREE.CylinderGeometry(r, r * 1.15, 0.016, 16).rotateX(Math.PI / 2).translate(x, y, 0.012), m.metal]);
    out.push([new THREE.BoxGeometry(0.0016, r, 0.001).translate(0, r * 0.4, 0.0205).rotateZ(((x * 91 + y * 37) * 3) % 2).translate(x, y, 0), m.white]);
  };
  for (const y of [0.034, 0.0, -0.034]) for (const s of [-1, 1]) knob(s * 0.088, y, 0.0062);
  for (const x of [-0.06, -0.03, 0, 0.03, 0.06]) knob(x, -0.077, 0.0068);
  return out;
}

/** The canopy's jettison handle: a bar striped yellow and black, `at` its top end, its foot `to`. */
export function rhinoHandle(at: THREE.Vector3, to: THREE.Vector3, m: { yellow: THREE.Material; dark: THREE.Material }): Part[] {
  const out: Part[] = [], N = 13, d = to.clone().sub(at), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  for (let i = 0; i < N; i++) {
    const g = new THREE.CylinderGeometry(0.0075, 0.0075, d.length() / N + 0.0005, 12).applyQuaternion(q), p = at.clone().addScaledVector(d, (i + 0.5) / N);
    out.push([g.translate(p.x, p.y, p.z), i % 2 ? m.dark : m.yellow]);
  }
  out.push([new THREE.SphereGeometry(0.011, 12, 8).translate(to.x, to.y, to.z), m.yellow]);
  return out;
}
