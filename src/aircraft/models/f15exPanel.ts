// The F-15EX's own fittings in the pilot's view: the HUD's thick posts with two curved bars over the glass, the up-front
// controller with one keypad under its window and knobs either side, and the rows of keys down both sides of the big
// display. From Boeing's photo of the F-15EX's front cockpit (published by The War Zone, June 2024).
// GUESS: sizes scaled from that one wide-angle photo against the display's 48 cm width, good to about 1 cm; the
// window stays in the middle, where the game's text is drawn (the real one sits 1 to 2 cm further right).
import * as THREE from 'three';

type Part = [THREE.BufferGeometry, THREE.Material];

/** The HUD's frame: hw the glass's half width, y its middle, ph its height, foot where the posts stand. */
export function eagleHudFrame(hw: number, y: number, ph: number, foot: number, z: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  // (built upright round the glass's middle, then leaned with it: the glass's corners are at 0.88 and 0.72 hw)
  const x0 = hw * 0.88 + 0.009, x1 = hw * 0.72 + 0.009, top = ph / 2 - 0.006, low = foot - y - 0.01;
  const slope = (x0 - x1) / (ph - 0.02), xAt = (v: number) => x1 + slope * (ph / 2 - 0.02 - v);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(0.014, (top - low) / Math.cos(Math.atan(slope)), 0.045);
    g.rotateZ(s * Math.atan(slope));
    out.push(g.translate(s * xAt((top + low) / 2), (top + low) / 2, 0));
  }
  // the bars: one along the glass's curved top edge, one standing clear above and ahead of it
  for (const [ye, rise, dz] of [[ph / 2 - 0.014, 0.017, 0], [ph / 2 - 0.007, 0.03, -0.018]]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const u = i / 6 - 1;
      pts.push(new THREE.Vector3(u * xAt(ye), ye + rise * (1 - u * u), dz));
    }
    out.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0022, 6));
  }
  return out.map((g) => g.rotateX(-0.12).translate(0, y, z));
}

/** how wide the up-front controller's box is, and how far its middle is left of the window's */
export const EAGLE_UFC = { w: 0.27, x: -0.018 };

const KEYS = ['GREC\nC/M', 'A\n1', 'N\n2', 'B\n3', 'GREC\nC/M', 'MARK', 'W\n4', 'M\n5', 'E\n6', 'I/P', '\u25b2', '\u2022\n7', 'S\n8', 'C\n9', 'SHF', 'A/P', 'CLR', '-\n0', 'DATA', 'MENU'];

/** the keypad's legends, one cell a key */
export function eagleKeyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 360;
  const g = c.getContext('2d')!;
  g.fillStyle = '#24272a';
  g.fillRect(0, 0, 640, 360);
  g.fillStyle = '#e4e4dc';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  KEYS.forEach((k, i) => {
    const x = (i % 5) * 128 + 64, y = Math.floor(i / 5) * 90 + 45, rows = k.split('\n');
    rows.forEach((r, j) => {
      g.font = `bold ${r.length > 2 ? 30 : rows.length > 1 ? 40 : 46}px Arial, sans-serif`;
      g.fillText(r, x, y + (j - (rows.length - 1) / 2) * 40);
    });
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The controller's face below and beside its window (x right, y up from the window's middle, z out of the box). */
export function eagleUfc(m: { bezel: THREE.Material; metal: THREE.Material; white: THREE.Material; keys: THREE.Material }): Part[] {
  const out: Part[] = [];
  const cyl = (x: number, y: number, z: number, r0: number, r1: number, h: number, n = 16) => new THREE.CylinderGeometry(r1, r0, h, n).rotateX(Math.PI / 2).translate(x, y, z + h / 2);
  out.push([new THREE.BoxGeometry(0.108, 0.053, 0.01).translate(0, -0.0525, 0.005), m.bezel]);
  for (let i = 0; i < 20; i++) {
    const col = i % 5, row = Math.floor(i / 5);
    const k = new THREE.BoxGeometry(0.0182, 0.0102, 0.004), uv = k.getAttribute('uv');
    // (the front face shows its cell of the legends; the sides a blank corner)
    for (let j = 0; j < uv.count; j++) {
      const front = j >= 16 && j < 20;
      uv.setXY(j, front ? (col + uv.getX(j)) / 5 : 0.004, front ? (3 - row + uv.getY(j)) / 4 : 0.004);
    }
    out.push([k.translate((col - 2) * 0.0206, -0.0335 - row * 0.0121, 0.012), m.keys]);
  }
  // the knobs: two sizes, each with a white pointer
  for (const [x, y, r, a] of [[-0.135, -0.008, 0.0095, 0.5], [-0.074, -0.012, 0.0125, -0.4], [-0.074, -0.054, 0.0105, 0.9], [0.09, -0.012, 0.0125, 0.2], [0.09, -0.054, 0.0105, -0.7]]) {
    out.push([cyl(x, y, 0, r * 1.25, r * 1.15, 0.003), m.bezel], [cyl(x, y, 0.003, r, r * 0.88, 0.014), m.bezel]);
    out.push([new THREE.BoxGeometry(0.0016, r * 0.75, 0.0008).translate(0, r * 0.45, 0.0172).rotateZ(a).translate(x, y, 0), m.white]);
  }
  // the HUD's brightness switch, and the screws in the corners
  out.push([cyl(-0.105, -0.026, 0, 0.0062, 0.0062, 0.004, 6), m.metal]);
  out.push([new THREE.CylinderGeometry(0.0032, 0.002, 0.018, 8).rotateX(Math.PI / 2 - 0.45).translate(-0.105, -0.023, 0.012), m.metal]);
  for (const x of [EAGLE_UFC.x - EAGLE_UFC.w / 2 + 0.008, EAGLE_UFC.x + EAGLE_UFC.w / 2 - 0.008]) for (const y of [0.027, -0.066]) out.push([cyl(x, y, 0, 0.0032, 0.003, 0.0014, 10), m.metal]);
  return out;
}

/** The keys down both sides of the big display (half its width and its bezel's margin given). */
export function eagleSideKeys(half: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) out.push(new THREE.BoxGeometry(0.0085, 0.0135, 0.008).translate(s * (half + 0.0075), 0.068 - i * 0.024, 0.008));
  return out;
}
