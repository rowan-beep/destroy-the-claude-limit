// The F-16C's own fittings in the pilot's view: the sloping-shouldered coaming, the head-up display's side plates and round-topped
// glass, the keypad (ICP) under it, and the pedestal between the knees that carries the round instruments.
// Where they are and how big: War Thunder's F-16C Block 50 seen from its own pilot's eye, the 3D model the player named, and the
// keypad's legends as commonly published for the Block 50. All of it is our own geometry and drawing.
// GUESS: sizes good to about 1 cm; the standby horizon and the climb gauge stand where the real jet has its threat display and
// clock, as the game has no picture for those two.
import * as THREE from 'three';

type Part = [THREE.BufferGeometry, THREE.Material];
type P2 = [number, number];

/** the coaming's outline from the middle outward: half width and how far below its top */
export const COAMING: P2[] = [[0, 0], [0.205, 0.005], [0.345, 0.16]];

/** The coaming: the hood's top and facets from the glass's foot to the panel, and the lip that stands over the panel. */
export function viperCoaming(top: number, zPanel: number, lip: number, foot: (z: number) => number): THREE.BufferGeometry[] {
  const pos: number[] = [];
  // (z, how far below the panel's end the ridge lies there, and the half widths of the flat and of the shoulder)
  const secs = ([[-0.72, 0.24, 0.05, 0.12], [-0.645, 0.151, 0.1, 0.22], [-0.405, 0.063, 0.165, 0.31], [-0.03, 0, 0.205, 0.345]] as const).map(([d, fall, a, b]) => {
    const z = zPanel + d, w = Math.min(b, foot(z) - 0.035), half: P2[] = [[0, top - fall], [Math.min(a, w * 0.8), top - fall - 0.004], [w, top - fall - 0.055 - 0.105 * (b / 0.345)], [Math.min(foot(z) - 0.03, w + 0.02), top - fall - 0.36]];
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
  // the lip: the outline, 16 mm thick, over the panel's top
  const s = new THREE.Shape(), T = 0.016, up = COAMING.map(([x, y]): P2 => [x, -y]), all: P2[] = [...up.slice(1).reverse().map(([x, y]): P2 => [-x, y]), ...up];
  const low = all.map(([x, y]): P2 => [x * (1 - T / 0.345), y - T]).reverse();
  [...all, ...low].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const rim = new THREE.ExtrudeGeometry(s, { depth: lip + 0.035, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 });
  return [g, rim.translate(0, top, zPanel - 0.035)];
}

/** The head-up display: its housing, side plates and light fences, and the outline of its glass (y from the glass's middle). */
export function viperHud(hw: number, y0: number, y1: number, top: number, z: number, m: { dark: THREE.Material; metal: THREE.Material; mirror: THREE.Material }): { parts: Part[]; glass: THREE.Shape } {
  const parts: Part[] = [], h = y1 - y0;
  parts.push([new THREE.BoxGeometry(2 * hw + 0.03, 0.05, 0.16).translate(0, top - 0.012, z - 0.076), m.dark]);
  parts.push([new THREE.BoxGeometry(2 * hw - 0.03, 0.004, 0.1).translate(0, top + 0.0145, z - 0.06), m.mirror]);
  // the side plates: broad at the foot, narrowing as they rise with the glass (z, y)
  const s = new THREE.Shape();
  ([[-0.09, top - 0.02], [-0.045, y0 + h * 0.3], [-0.004, y1 - 0.012], [0.02, y1 - 0.016], [0.018, y0 + h * 0.3], [0.004, top - 0.02]] as P2[]).forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b)));
  for (const x of [-hw - 0.011, hw + 0.002]) parts.push([new THREE.ExtrudeGeometry(s, { depth: 0.009, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x + 0.009, 0, z), m.dark]);
  for (const sx of [-1, 1]) {
    // a fence either side with its small lit marks
    parts.push([new THREE.BoxGeometry(0.02, 0.055, 0.016).translate(sx * 0.15, top + 0.026, z - 0.01), m.dark]);
    for (const k of [-1, 0, 1]) parts.push([new THREE.BoxGeometry(0.009, 0.009, 0.003).translate(sx * 0.15, top + 0.027 + k * 0.014, z - 0.0015), m.metal]);
  }
  // the glass's ground edge along its round top
  const edge = Array.from({ length: 13 }, (_, i) => { const u = i / 6 - 1; return new THREE.Vector3(u * hw, y1 - 0.016 + 0.015 * (1 - u * u), z + 0.0085); });
  parts.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 24, 0.0011, 5), m.metal]);
  const g = new THREE.Shape();
  g.moveTo(-hw, -h / 2);
  g.lineTo(hw, -h / 2);
  g.lineTo(hw, h / 2 - 0.016);
  g.quadraticCurveTo(0, h / 2 + 0.014, -hw, h / 2 - 0.016);
  g.closePath();
  return { parts, glass: g };
}

const TOP_KEYS = ['COM\n1', 'COM\n2', 'IFF', 'LIST', 'A-A', 'A-G'];
const KEYS = ['T-ILS\n1', 'ALOW\n2', '3', 'RCL', 'STPT\n4', 'CRUS\n5', 'TIME\n6', 'ENTR', 'MARK\n7', 'FIX\n8', 'A-CAL\n9', 'M-SEL\n0'];

/** the keypad's legends: six keys in the top row, four by three under it, one cell each in a 6 by 4 sheet */
export function viperKeyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b2f32';
  g.fillRect(0, 0, 768, 512);
  g.fillStyle = '#e4e4dc';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const put = (k: string, col: number, row: number) => {
    const rows = k.split('\n');
    rows.forEach((r, j) => {
      g.font = `bold ${r.length > 4 ? 32 : r.length > 2 ? 40 : 58}px Arial, sans-serif`;
      g.fillText(r, col * 128 + 64, row * 128 + 64 + (j - (rows.length - 1) / 2) * 46);
    });
  };
  TOP_KEYS.forEach((k, i) => put(k, i, 0));
  KEYS.forEach((k, i) => put(k, i % 4, 1 + Math.floor(i / 4)));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The keypad's box and face (x right, y up from its middle, z toward the pilot). */
export function viperIcp(m: { bezel: THREE.Material; dark: THREE.Material; metal: THREE.Material; white: THREE.Material; keys: THREE.Material }): Part[] {
  const out: Part[] = [];
  out.push([new THREE.BoxGeometry(0.176, 0.128, 0.11).translate(0, 0, -0.055), m.dark], [new THREE.BoxGeometry(0.168, 0.12, 0.004).translate(0, 0, 0.001), m.bezel]);
  const key = (x: number, y: number, w: number, h: number, col: number, row: number) => {
    const k = new THREE.BoxGeometry(w, h, 0.006), uv = k.getAttribute('uv');
    for (let j = 0; j < uv.count; j++) {
      const front = j >= 16 && j < 20;
      uv.setXY(j, front ? (col + 0.06 + uv.getX(j) * 0.88) / 6 : 0.003, front ? (3 - row + 0.06 + uv.getY(j) * 0.88) / 4 : 0.003);
    }
    out.push([k.translate(x, y, 0.006), m.keys]);
  };
  for (let i = 0; i < 6; i++) key((i - 2.5) * 0.0245, 0.045, 0.0185, 0.0165, i, 0);
  for (let i = 0; i < 12; i++) key(((i % 4) - 1.5) * 0.0245, 0.02 - Math.floor(i / 4) * 0.0225, 0.0195, 0.0175, i % 4, 1 + Math.floor(i / 4));
  // the thumbwheels in their slots down both sides
  for (const s of [-1, 1]) for (const y of [0.012, -0.03]) {
    out.push([new THREE.BoxGeometry(0.013, 0.032, 0.003).translate(s * 0.069, y, 0.003), m.dark]);
    out.push([new THREE.CylinderGeometry(0.0125, 0.0125, 0.007, 20).rotateZ(Math.PI / 2).translate(s * 0.069, y, -0.004), m.white]);
  }
  // the four-way switch at the bottom between two toggles
  out.push([new THREE.CylinderGeometry(0.006, 0.007, 0.009, 12).rotateX(Math.PI / 2).translate(0, -0.0475, 0.007), m.metal]);
  for (const a of [0, 1, 2, 3]) out.push([new THREE.BoxGeometry(0.004, 0.0075, 0.004).translate(0, 0.0095, 0.004).rotateZ((a * Math.PI) / 2).translate(0, -0.0475, 0), m.white]);
  for (const x of [-0.034, 0.034]) {
    out.push([new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 6).rotateX(Math.PI / 2).translate(x, -0.0475, 0.004), m.metal]);
    out.push([new THREE.CylinderGeometry(0.0028, 0.0018, 0.016, 8).rotateX(Math.PI / 2 - 0.4).translate(x, -0.0445, 0.012), m.metal]);
  }
  for (const x of [-0.0795, 0.0795]) for (const y of [-0.056, 0.056]) out.push([new THREE.CylinderGeometry(0.0026, 0.0026, 0.0014, 10).rotateX(Math.PI / 2).translate(x, y, 0.0035), m.metal]);
  return out;
}

/** the pedestal: how far it stands out of the panel, half its width, and where on the panel it starts and ends */
export const PEDESTAL = { out: 0.035, hw: 0.092, top: 0.088, foot: 0.342 };

/** The pedestal's box on the panel (x right, y up from the panel's top edge, z out of it). */
export function viperPedestal(m: { bezel: THREE.Material; metal: THREE.Material }): Part[] {
  const { out, hw, top, foot } = PEDESTAL, h = foot - top;
  const parts: Part[] = [[new THREE.BoxGeometry(2 * hw, h, out + 0.1).translate(0, -(top + foot) / 2, (out - 0.1) / 2), m.bezel]];
  // the ledge under the keypad with its pull tab, and the bright edges down both sides
  parts.push([new THREE.BoxGeometry(2 * hw + 0.006, 0.006, 0.03).translate(0, -top, out + 0.006), m.metal], [new THREE.BoxGeometry(0.03, 0.012, 0.012).translate(0, -top - 0.004, out + 0.018), m.metal]);
  for (const s of [-1, 1]) parts.push([new THREE.BoxGeometry(0.003, h, 0.006).translate(s * hw, -(top + foot) / 2, out), m.metal]);
  return parts;
}
