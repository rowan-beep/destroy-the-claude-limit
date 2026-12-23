// The F-16C's cockpit as seen from outside through the glass: the long faceted glareshield with the head-up display on it, the
// instrument panel with its keypad and pedestal, the consoles, the ACES II seat's headbox, canopy breakers and rails, and the deck
// behind the seat with its boxes and pipes.
// Where they are and how big: ruled on straight side, top and front views of War Thunder's F-16C Block 50 with its canopy hidden,
// the 3D model the player named. All of it is our own geometry. The pilot's own view hides these parts: cockpit.ts builds that one.
// GUESS: the big parts are good to about 1 cm, the small fittings (latches, switches, pipes) to about 3 cm and judged by eye; what
// is below the sill (the consoles' height, the pedestal's foot) to about 4 cm.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { join, roundBox, strip } from './kit';
import { partMaterials } from './parts';
import { bar, faceted } from './f15exCockpit';

export interface F16CockpitPlace {
  /** the glass's foot at z: half width and height */
  foot: (z: number) => { w: number; y: number };
}

type P2 = [number, number];
type P3 = [number, number, number];

/** the seat's lean and that of its rails (rad) */
const LEAN = 0.34, RAIL_LEAN = 0.42;

function box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.008, tilt = 0): THREE.BufferGeometry {
  const g = r ? roundBox(w, h, d, Math.min(r, w * 0.45, h * 0.45, d * 0.45), 1) : new THREE.BoxGeometry(w, h, d);
  if (tilt) g.rotateX(tilt);
  return g.translate(x, y, z);
}

function pipe(pts: P3[], r: number, n = 20): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n, r, 6, false);
}

export function buildCockpit16(v: AirframeVisual, p: F16CockpitPlace): void {
  const pm = partMaterials();
  const inside = (l: THREE.BufferGeometry[], m: THREE.Material, name: string) => {
    const o = v.addMesh(join(l.map((g) => strip(g))), m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  const hood: THREE.BufferGeometry[] = [], black: THREE.BufferGeometry[] = [], grey: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [];
  const pale: THREE.BufferGeometry[] = [], cloth: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [], yellow: THREE.BufferGeometry[] = [];

  // --- the glareshield: a flat top with a facet down each side, from the foot of the glass to the panel ----------
  const w = (z: number, most: number) => Math.min(most, p.foot(z).w - 0.035);
  const hoodSecs: { z: number; pts: P2[] }[] = [
    { z: -4.915, pts: [[0, 0.545], [0.05, 0.543], [w(-4.915, 0.12), 0.51], [w(-4.915, 0.2), 0.44]] },
    { z: -4.84, pts: [[0, 0.634], [0.1, 0.63], [w(-4.84, 0.22), 0.56], [w(-4.84, 0.3), 0.44]] },
    { z: -4.6, pts: [[0, 0.722], [0.165, 0.718], [w(-4.6, 0.31), 0.6], [w(-4.6, 0.355), 0.44]] },
    { z: -4.275, pts: [[0, 0.79], [0.2, 0.785], [0.335, 0.63], [0.35, 0.46]] },
  ];
  hood.push(faceted(hoodSecs));
  // the panel's own brow behind it, leaning back at the foot, and its dark face
  const brow = (z: number, k: number): { z: number; pts: P2[] } => ({ z, pts: [[0, 0.8 - k], [0.205 - k, 0.795 - k], [0.33 - k, 0.66 - k], [0.335 - k, 0.44]] });
  hood.push(faceted([brow(-4.274, 0.012), brow(-4.2, 0)]));
  black.push(faceted([brow(-4.202, 0.012), brow(-4.186, 0.016)]));
  // the bed of the head-up display let into the hood's top, with its plates and cable
  const topAt = (z: number) => 0.722 + ((z + 4.6) * 0.068) / 0.325, rise = -Math.atan(0.068 / 0.325);
  black.push(box(0, topAt(-4.53) + 0.004, -4.53, 0.18, 0.016, 0.36, 0.004, rise));
  metal.push(box(0, topAt(-4.68) + 0.016, -4.68, 0.13, 0.012, 0.1, 0.003, rise), box(0, topAt(-4.47) + 0.018, -4.47, 0.07, 0.02, 0.08, 0.004, rise));
  black.push(pipe([[0.02, topAt(-4.72) + 0.02, -4.72], [0.055, topAt(-4.64) + 0.028, -4.64], [0.045, topAt(-4.54) + 0.028, -4.54], [0.01, topAt(-4.46) + 0.03, -4.46]], 0.006, 16));
  // the head-up display: its housing, the two side plates and the clear plate that leans back between them
  black.push(box(0, 0.79, -4.31, 0.17, 0.05, 0.17, 0.008, rise));
  {
    const s = new THREE.Shape();
    ([[-4.4, 0.785], [-4.3, 0.868], [-4.168, 0.944], [-4.196, 0.89], [-4.2, 0.785]] as P2[]).forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
    // (a plate in the z-y plane, 7 mm thick, a slot cut out of its middle)
    const hole = new THREE.Path();
    ([[-4.35, 0.806], [-4.29, 0.852], [-4.222, 0.892], [-4.224, 0.806]] as P2[]).forEach(([z, y], i) => (i ? hole.lineTo(z, y) : hole.moveTo(z, y)));
    s.holes.push(hole);
    for (const x of [-0.092, 0.085]) black.push(new THREE.ExtrudeGeometry(s, { depth: 0.007, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(x + 0.007, 0, 0));
    const g = new THREE.PlaneGeometry(0.172, 0.2, 1, 1).rotateX(0.98).translate(0, 0.878, -4.262);
    const hg = v.addMesh(g, pm.glass);
    hg.userData.detail = true;
    hg.name = 'hud-glass';
    v.hideInCockpit.push(hg);
  }
  // the angle-of-attack and refuelling lights' fences either side of it
  for (const sx of [-1, 1]) {
    metal.push(bar([sx * 0.155, 0.795, -4.41], [sx * 0.125, 0.835, -4.28], 0.05, 0.012));
    lit.push(box(sx * 0.124, 0.838, -4.268, 0.012, 0.034, 0.006, 0.002));
  }

  // --- the panel: two screens, the keypad under the head-up display, the pedestal between the knees ---------------------------
  const TILT = -0.2;
  for (const sx of [-1, 1]) {
    grey.push(box(sx * 0.2, 0.615, -4.178, 0.17, 0.17, 0.02, 0.006, TILT));
    lit.push(strip(new THREE.PlaneGeometry(0.115, 0.115).rotateX(TILT).translate(sx * 0.2, 0.617, -4.1665)));
    grey.push(box(sx * 0.2, 0.735, -4.186, 0.13, 0.04, 0.016, 0.004, TILT));
  }
  grey.push(box(0, 0.705, -4.165, 0.17, 0.13, 0.06, 0.008, TILT));
  for (let k = 0; k < 16; k++) metal.push(box(((k % 4) - 1.5) * 0.031, 0.752 - Math.floor(k / 4) * 0.028, -4.146 + Math.floor(k / 4) * 0.0057, 0.02, 0.017, 0.01, 0.002, TILT));
  black.push(box(0, 0.5, -4.135, 0.175, 0.3, 0.09, 0.01, TILT));
  metal.push(box(0, 0.53, -4.081, 0.15, 0.1, 0.012, 0.004, TILT), strip(new THREE.CylinderGeometry(0.036, 0.036, 0.01, 18).rotateX(Math.PI / 2 + TILT).translate(0, 0.425, -4.055)));
  metal.push(strip(new THREE.CylinderGeometry(0.016, 0.02, 0.045, 12).rotateX(Math.PI / 2 + TILT).translate(0, 0.36, -4.035)));

  // --- the consoles, with their switches, along the well's sides; the sill's latches -------------------------------------------
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const z = -4.09 + k * 0.215, x = sx * (p.foot(z).w - 0.105);
      (k % 2 ? black : grey).push(box(x, 0.33 + k * 0.012, z, 0.13, 0.05, 0.205, 0.006));
      for (let j = 0; j < 9; j++) (j % 4 === 1 ? metal : black).push(box(x + ((j % 3) - 1) * 0.036, 0.362 + k * 0.012, z - 0.066 + Math.floor(j / 3) * 0.066, 0.016, 0.022, 0.016, 0.003));
    }
    for (const z of [-4.5, -4.44, -3.78, -3.71, -3.42, -3.36]) metal.push(box(sx * (p.foot(z).w - 0.036), p.foot(z).y - 0.026, z, 0.014, 0.022, 0.024, 0.003));
    yellow.push(strip(new THREE.TorusGeometry(0.045, 0.011, 8, 16).scale(1, 1.4, 1).translate(sx * 0.07, 0.24, -3.82)));
  }

  // --- the seat's top (ACES II): headbox, the parachute's bag with its straps, the canopy breakers, side pads, rails ------------------
  {
    const up: P2 = [Math.sin(LEAN), Math.cos(LEAN)]; // (z, y) along the seat's back
    // (x, how far up from the headbox's middle, how far aft of its front face)
    const at = (x: number, u: number, d: number, W: number, H: number, D: number, r = 0.008, tilt = LEAN) => box(x, 0.872 + u * up[1] - d * up[0], -3.398 + u * up[0] + d * up[1], W, H, D, r, tilt);
    metal.push(at(0, -0.02, 0.095, 0.2, 0.3, 0.15, 0.014));
    black.push(at(-0.055, 0, 0.008, 0.075, 0.28, 0.03, 0.01), at(0.055, 0, 0.008, 0.075, 0.28, 0.03, 0.01), at(0, -0.01, 0.016, 0.05, 0.26, 0.02, 0.006));
    const bag = (g: THREE.BufferGeometry) => g.scale(1, 0.86, 1).rotateX(LEAN + 0.12).translate(0, 0.958, -3.262);
    cloth.push(bag(strip(new THREE.SphereGeometry(0.1, 24, 14))));
    for (const a of [-1, 1]) pale.push(bag(strip(new THREE.TorusGeometry(0.1005, 0.0075, 5, 30).scale(1, 1, 2.2).rotateY(a * 0.86))));
    // the breakers: a prong either side ahead of the bag, swept out and back into a wing
    for (const s of [-1, 1]) {
      pale.push(at(s * 0.104, 0.07, 0.02, 0.012, 0.2, 0.032, 0.003));
      pale.push(bar([s * 0.104, 1.028, -3.338], [s * 0.176, 0.968, -3.318], 0.036, 0.012));
      cloth.push(at(s * 0.152, -0.15, 0.09, 0.085, 0.15, 0.17, 0.02));
      metal.push(at(s * 0.2, -0.21, 0.05, 0.02, 0.17, 0.15, 0.006));
    }
    pale.push(at(0, 0.152, 0.02, 0.2, 0.014, 0.02, 0.003));
    // the rails lean back a little more than the seat
    for (const s of [-1, 1]) {
      const a = RAIL_LEAN, len = 0.52, mid: P2 = [-3.205, 0.72];
      metal.push(box(s * 0.234, mid[1], mid[0], 0.036, len, 0.062, 0.005, a));
      black.push(box(s * 0.2535, mid[1] + 0.06, mid[0] + 0.03, 0.004, 0.3, 0.026, 0, a));
      pale.push(box(s * 0.234, mid[1] + (len / 2) * Math.cos(a) + 0.002, mid[0] + (len / 2) * Math.sin(a) + 0.002, 0.04, 0.012, 0.066, 0.003, a));
    }
  }

  // --- the deck behind the seat: closed up to the sill, a box in the middle, the canopy's actuator and its pipes ------------------------
  {
    const f = (z: number): { z: number; pts: P2[] } => ({ z, pts: [[0, 0.578], [p.foot(z).w - 0.03, 0.578], [p.foot(z).w - 0.02, 0.3]] });
    hood.push(faceted([f(-3.03), f(-2.9), f(-2.7), f(-2.55)]));
    black.push(box(0, 0.68, -3.115, 0.2, 0.21, 0.135, 0.01, 0.06));
    for (let k = 0; k < 5; k++) metal.push(box(0, 0.605 + k * 0.036, -3.046 + k * 0.002, 0.17, 0.008, 0.008, 0.002, 0.06));
    metal.push(strip(new THREE.CylinderGeometry(0.02, 0.02, 0.27, 12).rotateZ(Math.PI / 2).translate(-0.11, 0.835, -2.83)), strip(new THREE.CylinderGeometry(0.034, 0.034, 0.06, 14).rotateZ(Math.PI / 2).translate(0.03, 0.835, -2.83)));
    black.push(box(0.06, 0.8, -2.8, 0.1, 0.1, 0.1, 0.012), box(-0.24, 0.79, -2.83, 0.03, 0.12, 0.06, 0.006));
    for (const sx of [-1, 1]) black.push(bar([sx * 0.16, 0.575, -2.86], [sx * 0.16, 0.84, -2.82], 0.03, 0.02));
    black.push(pipe([[-0.17, 0.57, -2.94], [-0.17, 0.72, -2.94], [-0.165, 0.8, -2.92], [-0.14, 0.835, -2.86]], 0.017, 18), strip(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 12).translate(-0.17, 0.635, -2.94)));
    for (let k = 0; k < 3; k++) black.push(pipe([[-0.415 + k * 0.022, 0.55, -3.32], [-0.4 + k * 0.022, 0.588, -3.24], [-0.31 + k * 0.022, 0.59, -3.05], [-0.25 + k * 0.02, 0.588, -2.9]], 0.008, 16));
    black.push(pipe([[0.17, 0.62, -3.2], [0.16, 0.6, -3.1], [0.13, 0.59, -2.96], [0.12, 0.62, -2.84]], 0.012, 16));
    // under the grey glass: the lamp on its bracket and two bent pipes
    metal.push(box(0, 0.94, -2.56, 0.05, 0.075, 0.1, 0.01, 0.35), box(0, 0.865, -2.6, 0.2, 0.05, 0.24, 0.012));
    for (const x of [-0.06, 0.06]) metal.push(pipe([[x, 0.865, -2.72], [x, 0.9, -2.68], [x, 0.905, -2.62], [x, 0.87, -2.58]], 0.012, 12));
  }

  inside(hood, new THREE.MeshStandardMaterial({ color: 0x303336, roughness: 0.82, metalness: 0.05, flatShading: true }), 'cockpit-hood');
  inside(black, pm.rubber, 'cockpit-black');
  inside(grey, pm.frame, 'cockpit-grey');
  inside(metal, new THREE.MeshStandardMaterial({ color: 0x565b5f, roughness: 0.6, metalness: 0.3 }), 'cockpit-metal');
  inside(pale, new THREE.MeshStandardMaterial({ color: 0x9b9f9c, roughness: 0.6, metalness: 0.1 }), 'cockpit-pale');
  inside(cloth, new THREE.MeshStandardMaterial({ color: 0x3d5552, roughness: 0.9, metalness: 0 }), 'seat-cloth');
  inside(lit, new THREE.MeshBasicMaterial({ color: 0x1f5a35 }), 'cockpit-lit');
  inside(yellow, new THREE.MeshStandardMaterial({ color: 0xc9a52c, roughness: 0.6 }), 'seat-handles');
}
