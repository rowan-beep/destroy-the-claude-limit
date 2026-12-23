// The F-15EX's two cockpits as seen from outside through the glass, and the canopy's frames: the glareshield with the
// HUD on its truss arms, the ejection seats' tall headboxes and rails, the rear cockpit's hood, the mirrors, and the
// painted windscreen frame, bow and sill with their dark inner faces.
// Where they are and how big: measured side on against the player's 3D model (War Thunder's F-15EX); the painted frames,
// the seat's headbox and canopy breakers, the trusses and the faceted hoods also as in close-up photos of real F-15EXs
// (Kadena and Portland, US Air Force). All of it is our own geometry. The pilot's own view hides these parts: cockpit.ts
// builds that one.
// GUESS: the seats' and hoods' sizes are good to about 2 cm, the small fittings on them to about 3 cm; the video
// recorder on the rear hood and the plates on the glareshield are judged by eye.
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { join, roundBox, strip } from './kit';
import { partMaterials } from './parts';

export interface CockpitPlace {
  /** the front and the rear seat's eye points */
  front: THREE.Vector3;
  rear: THREE.Vector3;
  /** the glass's section at z: half width, sill height, height above the sill, superellipse power */
  glass: (z: number) => { w: number; y: number; top: number; n: number };
  /** a band that hugs the glass from sill to sill: middle z at the sill, width, how far it stands out and in, forward lean */
  band: (z: number, width: number, out: number, inn: number, lean?: number) => THREE.BufferGeometry;
  /** the windscreen's rear frame and the bow: each one's foot, and how far it leans forward per metre up */
  archZ: number;
  archLean: number;
  bowZ: number;
  bowLean: number;
  /** adds a part in the jet's own paint */
  paint: (g: THREE.BufferGeometry) => THREE.Mesh;
}

/** the windscreen frame's and the bow's widths (m) */
export const FRAME_W = 0.09;
export const BOW_W = 0.065;

type P3 = [number, number, number];

/** flat facets between cross sections (z, and points from the middle outward and down); mirrored, closed at both ends */
export function faceted(secs: { z: number; pts: [number, number][] }[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const quad = (a: P3, b: P3, c: P3, d: P3) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  const ring = (s: (typeof secs)[number]): P3[] => [...s.pts.slice().reverse().map(([x, y]): P3 => [-x, y, s.z]), ...s.pts.filter(([x]) => x > 0).map(([x, y]): P3 => [x, y, s.z])];
  const rings = secs.map(ring);
  for (let i = 0; i + 1 < rings.length; i++) {
    const a = rings[i], b = rings[i + 1];
    for (let j = 0; j + 1 < a.length; j++) quad(a[j], b[j], b[j + 1], a[j + 1]);
  }
  for (const [r, back] of [[rings[0], false], [rings[rings.length - 1], true]] as const) {
    const m: P3 = [0, r[0][1], r[0][2]];
    for (let j = 0; j + 1 < r.length; j++) {
      if (back) pos.push(...m, ...r[j + 1], ...r[j]);
      else pos.push(...m, ...r[j], ...r[j + 1]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** a square bar from a to b */
export function bar(a: P3, b: P3, w: number, t: number): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length();
  const g = new THREE.BoxGeometry(t, l + w * 0.7, w);
  // (its broad side stays level across the jet)
  const up = d.normalize(), x = new THREE.Vector3(1, 0, 0), z = new THREE.Vector3().crossVectors(x, up).normalize();
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, up, z));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

function box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.008, tilt = 0): THREE.BufferGeometry {
  const g = r ? roundBox(w, h, d, Math.min(r, w * 0.45, h * 0.45, d * 0.45), 1) : new THREE.BoxGeometry(w, h, d);
  if (tilt) g.rotateX(tilt);
  return g.translate(x, y, z);
}

/** The canopy's frames: painted outside like the jet, dark inside, with the joint between windscreen and canopy. */
export function buildCanopyFrames(v: AirframeVisual, p: CockpitPlace): void {
  const pm = partMaterials();
  /** a point on the glass at z and height y, moved out by d */
  const on = (z: number, y: number, side: number, d: number): P3 => {
    const g = p.glass(z), u = Math.max(0, Math.min(1, (y - g.y) / g.top));
    const x = g.w * Math.pow(1 - Math.pow(u, g.n), 1 / g.n);
    const nx = Math.pow(x / g.w, g.n - 1) / g.w, ny = Math.pow(u, g.n - 1) / g.top, l = Math.hypot(nx, ny) || 1;
    return [side * (x + (nx / l) * d), y + (ny / l) * d, z];
  };
  // where the frame's foot meets the sill it spreads into a gusset, ahead of it 12 cm along and up, behind it 4.5 cm
  const gusset = (side: number, dir: number, size: number): THREE.BufferGeometry => {
    const N = 6, pos: number[] = [], y0 = p.glass(p.archZ).y;
    const edge = (y: number) => p.archZ - p.archLean * (y - y0) + dir * (FRAME_W / 2 - 0.004);
    const at = (i: number, k: number, d: number): P3 => {
      const y = y0 + (i / N) * size;
      // (its foot stands a little up from the glass's, clear of the body's rim)
      const z = edge(y) + dir * k * size * (1 - i / N);
      return on(z, Math.max(y, p.glass(z).y) + 0.009 * (1 - i / N), side, d);
    };
    const tri = (a: P3, b: P3, c: P3) => (side * dir > 0 ? pos.push(...a, ...b, ...c) : pos.push(...a, ...c, ...b));
    for (let i = 0; i < N; i++) {
      const [a, b, c, d] = [at(i, 0, 0.018), at(i, 1, 0.018), at(i + 1, 1, 0.018), at(i + 1, 0, 0.018)];
      tri(a, c, b);
      tri(a, d, c);
      // (its sloping edge, down to the glass)
      const [e, f] = [at(i, 1, -0.002), at(i + 1, 1, -0.002)];
      tri(b, c, f);
      tri(b, f, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  // (the bow's band covers the round hoop the canopy builder puts there)
  const outer = [p.band(p.archZ, FRAME_W, 0.022, 0, p.archLean), p.band(p.bowZ, BOW_W, 0.03, 0, p.bowLean)];
  for (const s of [-1, 1]) outer.push(strip(gusset(s, -1, 0.12)), strip(gusset(s, 1, 0.045)));
  const o = p.paint(join(outer));
  o.name = 'canopy-frame';
  // the dark inner faces, and the thin joint between the windscreen's frame and the canopy's own
  const dark = [
    p.band(p.archZ, FRAME_W - 0.008, 0.001, 0.02, p.archLean),
    p.band(p.bowZ, BOW_W - 0.008, 0.001, 0.016, p.bowLean),
    p.band(p.archZ + 0.012, 0.006, 0.0228, 0, p.archLean),
  ];
  // three mirrors inside the canopy's front frame: one at the top, one on each shoulder
  const faces: THREE.BufferGeometry[] = [];
  for (const th of [0, -0.62, 0.62]) {
    const g0 = p.glass(p.archZ), y = g0.y + g0.top * Math.pow(Math.cos(th), 2 / g0.n) - 0.05;
    const z = p.archZ - p.archLean * (y - g0.y) + 0.07, x = on(z, y + 0.03, Math.sign(th) || 1, 0)[0] - Math.sign(th) * 0.045;
    const w = th ? 0.075 : 0.105, place = (g: THREE.BufferGeometry) => strip(g.rotateZ(-th * 0.9).translate(th ? x : 0, th ? y : y + 0.005, z));
    dark.push(place(box(0, 0, 0, w, 0.04, 0.016, 0.006)));
    faces.push(place(new THREE.PlaneGeometry(w - 0.012, 0.028).translate(0, 0, 0.0085)));
  }
  const d = v.addMesh(join(dark), pm.rubber);
  const m = v.addMesh(join(faces), new THREE.MeshStandardMaterial({ color: 0x8d969e, roughness: 0.12, metalness: 0.9 }));
  d.userData.detail = m.userData.detail = true;
  v.hideInCockpit.push(o, d, m);
}

/** The glareshield and HUD, the seats' tops and the rear hood. */
export function buildCockpits(v: AirframeVisual, p: CockpitPlace): void {
  const pm = partMaterials();
  const inside = (g: THREE.BufferGeometry, m: THREE.Material, name: string) => {
    const o = v.addMesh(g, m);
    o.userData.detail = true;
    o.name = name;
    v.hideInCockpit.push(o);
  };
  const hoods: THREE.BufferGeometry[] = [], black: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], seat: THREE.BufferGeometry[] = [], pale: THREE.BufferGeometry[] = [], lens: THREE.BufferGeometry[] = [];

  // --- the front glareshield: a flat top with a facet down each side, from the windscreen's foot to the panel -----
  const E = p.front, z0 = E.z - 1.42, z1 = E.z - 0.7;
  const gs = (z: number) => {
    const u = (z - z0) / (z1 - z0), top = E.y - 0.335 + 0.12 * u, w = p.glass(z).w - 0.045;
    return { z, pts: [[0, top + 0.004], [w * (0.36 + 0.06 * u), top], [w - 0.02, top - 0.05 - 0.05 * u], [w, Math.min(top - 0.09, 0.79)], [w, 0.5]] as [number, number][] };
  };
  hoods.push(faceted([gs(z0), gs(z0 + 0.36), gs(z1)]));
  // (the panel under it is the hood's own outline, a little smaller)
  const face = (s: { z: number; pts: [number, number][] }, z: number) => ({ z, pts: s.pts.map(([x, y]): [number, number] => [Math.max(0, x - 0.012), y > 0.55 ? y - 0.012 : y]) });
  black.push(faceted([face(gs(z1), z1 - 0.01), face(gs(z1), z1 + 0.012)]));
  const topAt = (z: number) => E.y - 0.331 + (0.12 * (z - z0)) / (z1 - z0), rise = -Math.atan(0.12 / (z1 - z0));
  // the plates down its middle: the HUD's bed, a hatch with its latch and a grab handle ahead of it
  metal.push(box(0, topAt(-5.84) + 0.006, -5.84, 0.19, 0.022, 0.3, 0.005, rise), box(0, topAt(-6.1) + 0.003, -6.1, 0.13, 0.014, 0.2, 0.004, rise));
  black.push(box(0, topAt(-6.05) + 0.016, -6.05, 0.014, 0.016, 0.07, 0.004, rise), box(0, topAt(-6.17) + 0.016, -6.17, 0.05, 0.012, 0.012, 0.004, rise));
  lens.push(new THREE.CylinderGeometry(0.062, 0.066, 0.014, 20).scale(1, 1, 0.8).rotateX(rise).translate(0, topAt(-5.83) + 0.022, -5.83));
  // the HUD's two truss arms, leaning back toward the pilot, and the clear plate between them
  {
    const zf = -5.87, y0 = topAt(zf) + 0.012;
    const a: [number, number] = [0, 0], b: [number, number] = [0.2, 0.03], c: [number, number] = [0.16, 0.185], d: [number, number] = [0.235, 0.195];
    const mid = (s: [number, number], t: [number, number], k: number): [number, number] => [s[0] + (t[0] - s[0]) * k, s[1] + (t[1] - s[1]) * k];
    const bars: [[number, number], [number, number], number][] = [[a, b, 0.016], [a, c, 0.016], [c, d, 0.02], [b, d, 0.016], [mid(a, b, 0.5), mid(a, c, 0.52), 0.012], [mid(a, b, 0.5), c, 0.013], [mid(b, d, 0.5), c, 0.012]];
    for (const sx of [-0.098, 0.098]) for (const [s, t, w] of bars) black.push(bar([sx, y0 + s[1], zf + s[0]], [sx, y0 + t[1], zf + t[0]], w, 0.011));
    black.push(box(0, y0 + d[1], zf + d[0], 0.2, 0.012, 0.012, 0.003));
    const g = new THREE.PlaneGeometry(0.185, 0.19);
    g.rotateX(0.62).translate(0, y0 + 0.105, zf + 0.15);
    const hg = v.addMesh(g, pm.glass);
    hg.userData.detail = true;
    v.hideInCockpit.push(hg);
  }

  // --- the rear cockpit's hood over its wide screen, rising from the deck behind the front seat ------------------
  {
    const Y = p.rear.y;
    const at = (z: number, top: number, flat: number, w: number, side: number) => ({ z, pts: [[0, top + 0.003], [flat, top], [w, top - side], [w, 0.5]] as [number, number][] });
    const w = p.glass(-4.1).w - 0.06;
    const last = at(-3.985, Y - 0.145, 0.24, w - 0.04, 0.14);
    hoods.push(faceted([at(-4.42, Y - 0.33, 0.24, w, 0.03), at(-4.22, Y - 0.29, 0.22, w, 0.05), at(-4.1, Y - 0.17, 0.2, w - 0.03, 0.13), last]));
    black.push(faceted([face(last, -3.99), face(last, -3.976)]));
    // the lip round the screen, and the recorder standing ahead of the hood's top
    black.push(box(0, Y - 0.15, -3.972, 0.52, 0.016, 0.05, 0.005), box(0.03, Y - 0.2, -4.2, 0.12, 0.08, 0.1), box(0.03, Y - 0.145, -4.17, 0.07, 0.04, 0.08));
    metal.push(new THREE.CylinderGeometry(0.022, 0.022, 0.07, 14).rotateZ(Math.PI / 2).translate(-0.07, Y - 0.2, -4.18));
  }

  // --- the ejection seats' tops (ACES II): headbox, side plates, canopy breakers, rails -------------------------------
  for (const [e, low] of [[p.front, 0], [p.rear, 0.045]] as const) {
    const at = (x: number, y: number, z: number, w: number, h: number, d: number, r = 0.008, tilt = 0.07) => box(x, e.y + y - low, e.z + z, w, h, d, r, tilt);
    seat.push(at(0, 0, 0.335, 0.27, 0.33, 0.17, 0.02), at(0, -0.33, 0.4, 0.34, 0.36, 0.14, 0.02));
    black.push(at(0, 0, 0.243, 0.17, 0.22, 0.022, 0.008));
    metal.push(at(0, 0.168, 0.34, 0.2, 0.02, 0.13, 0.008));
    for (const s of [-1, 1]) {
      // the plates either side of the head, the breakers' prongs above them, and the bar that joins those
      metal.push(at(s * 0.152, -0.03, 0.29, 0.024, 0.3, 0.1, 0.006), at(s * 0.105, 0.168, 0.253, 0.02, 0.096, 0.034, 0.005, -0.12));
      // (the rails lean back more than the seat)
      metal.push(at(s * 0.19, -0.17, 0.4, 0.034, 0.6, 0.07, 0.006, 0.3));
      black.push(at(s * 0.209, -0.02, 0.436, 0.004, 0.26, 0.035, 0, 0.3));
      pale.push(at(s * 0.166, -0.06, 0.29, 0.004, 0.035, 0.05, 0, 0.07));
    }
    metal.push(at(0, 0.15, 0.256, 0.21, 0.014, 0.016, 0.004));
  }
  const S = (l: THREE.BufferGeometry[]) => join(l.map((g) => strip(g)));
  inside(S(hoods), new THREE.MeshStandardMaterial({ color: 0x303336, roughness: 0.82, metalness: 0.05, flatShading: true }), 'cockpit-hoods');
  inside(S(seat), pm.seat, 'seat-tops');
  inside(S(metal), new THREE.MeshStandardMaterial({ color: 0x3d4145, roughness: 0.6, metalness: 0.3 }), 'seat-metal');
  inside(S(black), pm.rubber, 'cockpit-black');
  inside(S(pale), new THREE.MeshStandardMaterial({ color: 0xb9bcb8, roughness: 0.7, metalness: 0 }), 'seat-plates');
  inside(S(lens), new THREE.MeshStandardMaterial({ color: 0x5c6b74, roughness: 0.08, metalness: 0.8 }), 'hud-lens');
}
