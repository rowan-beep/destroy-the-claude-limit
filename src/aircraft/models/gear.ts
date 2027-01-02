// Landing gear: tricycle legs built like the real thing and moved like it.
//
// Each leg: a trunnion it swings on, the shock strut's painted outer cylinder
// with its gland nut, the polished chrome oleo sliding in it, the torque links
// (scissors) that keep the oleo from turning, the axle and wheels -- treaded
// tyres, spoked hubs, brake stacks -- a folding drag brace and a retraction
// jack running to the airframe, brake lines down the leg, a door on the leg,
// and on the nose leg the steering collar and the landing and taxi lights.
//
// Moving parts, every frame (see updateGear):
// - retraction in sequence: the bay doors open, the legs swing (eased like
//   hydraulics, not at a constant rate), the doors close behind them; down,
//   the other way round
// - the drag brace folds at its knee and the jack telescopes as the leg swings
// - on the ground the oleos compress under the jet's weight and stroke over
//   bumps; off the ground they extend (the wheels drop a few centimetres)
// - the torque links open and close with the oleo
// - the wheels roll with the ground speed, keep spinning after lift-off and
//   are braked to a stop as the gear comes up
// - the nose wheel steers with the rudder pedals at taxi speeds

import * as THREE from 'three';
import type { AirframeVisual, GearLeg } from './visual';
import { join, strip, roundBox, rod, tube, lathe, P2 } from './kit';
import { partMaterials } from './parts';

export interface GearSpec {
  nose: {
    top: THREE.Vector3; axle: THREE.Vector3; r: number; w: number; twin: boolean; retract: 'forward' | 'aft'; launchBar?: boolean; /** false: no bay doors */ doors?: boolean;
    /** the dark wheel wells either side of the nose bay: width scaled by w (kept against the centre line), raised by dy (m), for a slim or round nose */
    well?: { w?: number; dy?: number };
    /** a wide panel down the front of the strut (w across, h down the leg) carrying the landing light with the taxi light under it (F-15) */
    panel?: { w: number; h: number };
    /** 'half': one curved arm down the side of a single wheel from a collar at the oleo's foot (F-15) */
    fork?: 'half';
    /** the leg turns this far round its own line as it folds (deg), so the wheel ends up lying flat (F-16: 90) */
    twist?: number;
  };
  /** left out: the jet builds its own (the X-15's skids) */
  mains?: {
    top: THREE.Vector3; axle: THREE.Vector3; r: number; w: number; retract: 'forward' | 'aft' | 'inward'; outboard: number; trailing?: boolean;
    /** the dark wheel well shown with the gear down: shifted inboard by dx (m), its width scaled by w, raised by dy (m), so it lies on the skin */
    well?: { dx?: number; w?: number; dy?: number };
    /** inward-folding legs: the door's length as a fraction of the leg's (default 1), kept at the leg's end (a leg in the wing root has a short door) */
    doorLen?: number;
    /** a heavier leg: the yoke at the top, a side brace to the airframe inboard, the axle knuckle down beside the wheel (F-15) */
    heavy?: boolean;
    /** the whole leg turns this far round its own line as it folds (deg), so the wheel ends up lying flat (F-15: 90) */
    twist?: number;
    /** the folding leg also swings this far in toward the centre line (deg), so the wheel ends up in a bay inboard of it */
    inboard?: number;
    /** false: no bay door and no door on the leg (the jet builds its own, see gearDoor) */
    doors?: boolean;
  };
  /** the legs wait for the bay doors to open before they fold (for jets whose doors shut again with the gear down) */
  lead?: boolean;
  doorColor: string;
  /** the legs' paint (default: bare light metal) */
  strutColor?: string;
  /** the doors' inner faces (white on most jets, the F-15's nose doors carry the jet's number) */
  inner?: { noseDoor?: THREE.Material; mainDoor?: THREE.Material; legDoor?: THREE.Material };
}

/** The moving parts of one leg (all in the leg pivot's frame unless said). */
export interface LegRig {
  /** the oleo's sliding part: slides along `dir` (top to axle, unit) */
  lower: THREE.Object3D;
  dir: THREE.Vector3;
  /** how far the oleo extends off the ground (m) */
  extend: number;
  /** current extension (eased) */
  ext: number;
  /** steering group round the leg's line (nose) */
  steer: THREE.Object3D | null;
  wheels: THREE.Object3D[];
  wheelR: number;
  /** torque links: from `a` (on the cylinder) to `b` (on the oleo, in `lower`'s frame), knee toward `pole` */
  links: { upper: THREE.Object3D; lower: THREE.Object3D; a: THREE.Vector3; b: THREE.Vector3; l1: number; l2: number; pole: THREE.Vector3; /** what hangs at the knee: turned about x from `a[0]` to `a[1]` (rad) as the two pins part from `d[0]` to `d[1]` (m) */ end?: { o: THREE.Object3D; d: [number, number]; a: [number, number] }; /** the way their pins lie: keeps the links from rolling about their length when they stand nearly straight */ across?: THREE.Vector3 } | null;
  /** hoses looped from the cylinder (`a`) to the foot (`b`, in `lower`'s frame), drawn one unit long up y with their bow to z: they flatten as the shock comes out (Gripen E) */
  loops?: { o: THREE.Object3D; a: THREE.Vector3; b: THREE.Vector3 }[];
  /** where the shock stands with the leg home (m, as `ext`): a leg too long for its bay is drawn in as it folds (Typhoon) */
  draw?: number;
  /** the share of the swing after which the shock stands at `draw` (all of it, if not given) */
  drawBy?: number;
  /** how far the leg tucks up into its bay over the end of its travel (m), and the hinge it starts from */
  stow: number;
  hinge: THREE.Vector3;
  /** what turns with the wheel as the leg folds (the leg's `twist`), the collar and all below it, `lower` inside it; without it the whole leg turns (F-15EX) */
  turner?: THREE.Object3D;
  /**
   * a trailing arm (F/A-18): `o` turns about its knee's cross pin instead of the oleo sliding: `reach` from the pin to the axle, `rest` how far it slopes
   * as built (rad), `drop` how far the axle stands below the pin with the jet's weight on it (m), `fold` how much further it turns as the leg folds (rad);
   * `tip` is its far end with the wheel, which turns on it meanwhile; `shock` the strut from the leg (`a`, pivot frame) to the arm (`b`, the arm's frame)
   */
  arm?: {
    o: THREE.Object3D; reach: number; rest: number; drop: number; fold: number;
    tip: { o: THREE.Object3D; axis: THREE.Vector3; angle: number };
    shock: { m1: THREE.Object3D; m2: THREE.Object3D; a: THREE.Vector3; b: THREE.Vector3; l1: number; l2: number };
  };
  /** the shock between a leg's foot (`a`, `lower`'s frame) and the bogie that turns on it (`b`, the frame of the leg's `turn.o`), a child of `lower` (MiG-31) */
  bogie?: { m1: THREE.Object3D; m2: THREE.Object3D; a: THREE.Vector3; b: THREE.Vector3; l1: number; l2: number };
  /** links from the leg (`a`, pivot frame) to the knees of the braces in the same place in the list, folding toward `pole` */
  locks?: { m1: THREE.Object3D; m2: THREE.Object3D; a: THREE.Vector3; l1: number; l2: number; pole: THREE.Vector3 }[];
  /** braces to the airframe: `p` fixed in the body, `q` on the leg (pivot frame) */
  braces: { kind: 'fold' | 'jack'; m1: THREE.Object3D; m2: THREE.Object3D; p: THREE.Vector3; q: THREE.Vector3; l1: number; l2: number; pole: THREE.Vector3; /** which way in the body the two links' x lies (as built, if not given) */ across?: THREE.Vector3 }[];
}

// ---------------------------------------------------------------------------
// materials
// ---------------------------------------------------------------------------

interface GearMats {
  strut: THREE.Material;
  chrome: THREE.Material;
  tire: THREE.Material;
  hub: THREE.Material;
  dark: THREE.Material;
  hose: THREE.Material;
  well: THREE.Material;
  lens: THREE.Material;
}
let GM: GearMats | null = null;
function gearMats(): GearMats {
  if (GM) return GM;
  const pm = partMaterials();
  GM = {
    strut: pm.strut,
    chrome: new THREE.MeshStandardMaterial({ color: 0xe9edf0, roughness: 0.1, metalness: 1.0 }),
    tire: pm.tire,
    hub: pm.hub,
    dark: new THREE.MeshStandardMaterial({ color: 0x2d3033, roughness: 0.55, metalness: 0.6 }),
    hose: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.7, metalness: 0.1 }),
    // the wheel well seen past the open doors: dark, primer-green-grey structure in shadow
    well: new THREE.MeshStandardMaterial({ color: 0x23272a, roughness: 0.9, metalness: 0.1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    lens: pm.lens,
  };
  return GM;
}

// ---------------------------------------------------------------------------
// parts
// ---------------------------------------------------------------------------

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/**
 * A wheel at the origin, axle along x: the tyre with its tread grooves and
 * rounded shoulders, the hub with its spokes and bolt circle, the brake stack
 * inside it (dark), on `side` (+1/-1: the side the brake faces the leg).
 */
function gearWheel(r: number, w: number, side: number): { tire: THREE.BufferGeometry; hub: THREE.BufferGeometry; brake: THREE.BufferGeometry } {
  const hw = w / 2;
  const rim = r * 0.6;
  // tyre section (radius, x): bead on the rim, the bulging sidewall, the shoulder and the crown with
  // three circumferential grooves
  const prof: P2[] = [[rim, -hw * 0.82], [rim + (r - rim) * 0.35, -hw * 1.0], [r - hw * 0.28, -hw * 0.98], [r - hw * 0.06, -hw * 0.8]];
  const grooves = [-0.42, 0, 0.42];
  for (let k = 0; k <= 16; k++) {
    const x = -hw * 0.72 + (k / 16) * hw * 1.44;
    const g = grooves.some((gx) => Math.abs(x / hw - gx) < 0.05) ? 0.012 : 0;
    prof.push([r - g, x]);
  }
  prof.push([r - hw * 0.06, hw * 0.8], [r - hw * 0.28, hw * 0.98], [rim + (r - rim) * 0.35, hw * 1.0], [rim, hw * 0.82]);
  const tire = lathe(prof, 48);
  tire.rotateY(Math.PI / 2);
  // hub: a dished wheel, its outer face recessed, a centre boss
  const hubProf: P2[] = [
    [0.001, -hw * 0.9],
    [r * 0.12, -hw * 0.9],
    [r * 0.15, -hw * 0.7],
    [rim * 0.97, -hw * 0.6],
    [rim * 1.0, -hw * 0.82],
    [rim * 1.0, hw * 0.82],
    [rim * 0.97, hw * 0.6],
    [r * 0.15, hw * 0.7],
    [r * 0.12, hw * 0.9],
    [0.001, hw * 0.9],
  ];
  const hubParts: THREE.BufferGeometry[] = [strip(lathe(hubProf, 32))];
  hubParts[0].rotateY(Math.PI / 2);
  // spokes on the outer face, the bolt circle between the two halves
  const out = -side;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const s = new THREE.BoxGeometry(0.012, rim * 0.78, rim * 0.16);
    s.translate(0, rim * 0.52, 0);
    s.rotateX(a);
    s.translate(out * hw * 0.62, 0, 0);
    hubParts.push(strip(s));
  }
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    const b = new THREE.CylinderGeometry(0.009, 0.009, 0.02, 6);
    b.rotateZ(Math.PI / 2);
    b.translate(out * hw * 0.66, Math.cos(a) * r * 0.24, Math.sin(a) * r * 0.24);
    hubParts.push(strip(b));
  }
  // the brake: a stack of discs in a housing on the leg side, its caliper torque arm
  const brake = rod(V(side * hw * 0.85, 0, 0), V(side * hw * 0.1, 0, 0), rim * 0.82, rim * 0.82, 20);
  const fins: THREE.BufferGeometry[] = [brake];
  for (let k = 0; k < 4; k++) fins.push(rod(V(side * hw * (0.25 + k * 0.15), 0, 0), V(side * hw * (0.3 + k * 0.15), 0, 0), rim * 0.88, rim * 0.88, 20));
  fins.push(strip(roundBox(0.05, rim * 0.5, 0.06, 0.01).translate(side * hw * 0.9, rim * 0.55, 0)));
  return { tire, hub: join(hubParts), brake: join(fins) };
}

/** A unit-length cylinder from the origin up +y (placed between two points each frame). */
export function unitRod(r: number, segs = 8): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, 1, segs);
  g.translate(0, 0.5, 0);
  return strip(g);
}

/** A flat link plate along +y, unit length, with round bosses at both ends. */
function unitLink(w: number, t: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(t, 1, w);
  g.translate(0, 0.5, 0);
  return strip(g);
}

const _d = new THREE.Vector3();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
/** Knee of a two-bar linkage from a to b (lengths l1, l2), bending toward `pole`. */
function knee(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const dir = _d.subVectors(b, a);
  let d = dir.length();
  dir.divideScalar(Math.max(d, 1e-6));
  d = Math.min(d, l1 + l2 - 1e-5);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const pl = _p.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (pl.lengthSq() < 1e-8) pl.set(0, 1, 0).addScaledVector(dir, -dir.y);
  pl.normalize();
  return out.copy(a).addScaledVector(dir, x).addScaledVector(pl, h);
}
/** Lay a unit +y object from a to b. */
/**
 * A rod on a door (a child of the door's pivot, drawn one unit long up its y): userData.rodAt is its end on the door
 * (the pivot's frame), userData.rodTo its other end, fixed in the body frame. Off for jets without such rods.
 * With userData.rodLeg (the leg's side: -1, 0 or 1) the other end is on that leg of `gear`, in its pivot's frame.
 */
export function doorRod(o: THREE.Object3D, pivot: THREE.Object3D, gear?: GearLeg[]): void {
  const a = o.userData.rodAt as number[], b = o.userData.rodTo as number[];
  _rb.set(b[0], b[1], b[2]);
  const on = o.userData.rodLeg as number | undefined;
  const leg = on === undefined ? undefined : gear?.find((g) => g.rig && Math.sign(g.rig.hinge.x) === on);
  if (leg) _rb.applyQuaternion(leg.pivot.quaternion).add(leg.pivot.position);
  _rb.sub(pivot.position).applyQuaternion(_rq.copy(pivot.quaternion).invert());
  span(o, _ra.set(a[0], a[1], a[2]), _rb);
}
const _ra = new THREE.Vector3(), _rb = new THREE.Vector3(), _rq = new THREE.Quaternion();

export function span(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
  _d.subVectors(b, a);
  const len = _d.length();
  o.position.copy(a);
  o.quaternion.copy(_q.setFromUnitVectors(UP, _d.divideScalar(Math.max(len, 1e-6))));
  o.scale.set(1, Math.max(len, 1e-4), 1);
}

const _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _sz = new THREE.Vector3(), _sm = new THREE.Matrix4();
/** a part laid by `span`, turned about its length until its x lies along `across` */
function square(o: THREE.Object3D, across: THREE.Vector3): void {
  _sy.copy(UP).applyQuaternion(o.quaternion);
  _sx.copy(across).addScaledVector(_sy, -across.dot(_sy)).normalize();
  o.quaternion.setFromRotationMatrix(_sm.makeBasis(_sx, _sy, _sz.crossVectors(_sx, _sy)));
}

// ---------------------------------------------------------------------------
// building
// ---------------------------------------------------------------------------

interface LegOptions {
  top: THREE.Vector3;
  axle: THREE.Vector3;
  r: number;
  w: number;
  /** wheel centres' x offsets from the axle point */
  wheelX: number[];
  /** strut bottom's x offset from the axle point (a main leg's axle stub runs out to the wheel) */
  strutX: number;
  rO: number;
  axis: THREE.Vector3;
  deg: number;
  /** where the brace and jack go to on the airframe (unit, body frame) */
  braceDir: THREE.Vector3;
  nose: boolean;
  /** +1 / -1: the side of the jet (mains), 0 the nose */
  side: number;
  lights: boolean;
  launchBar: boolean;
  door: { color: THREE.Material; inner?: THREE.Material } | null;
  trailing: boolean;
  /** the legs' paint */
  paint: THREE.Material;
  panel: { w: number; h: number } | null;
  halfFork: boolean;
  heavy: boolean;
  twist?: number;
  inboard?: number;
  lead?: boolean;
}

function buildLeg(v: AirframeVisual, o: LegOptions): void {
  const M = gearMats();
  const top = o.top;
  const pivot = new THREE.Group();
  pivot.position.copy(top);
  v.body.add(pivot);
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D) => {
    const x = new THREE.Mesh(g, m);
    x.castShadow = true;
    x.receiveShadow = true;
    parent.add(x);
    return x;
  };
  const P = o.paint;
  const A = o.axle.clone().sub(top);
  // the strut's bottom: just above the axle line (inboard of the wheel on a main leg); with a half
  // fork, the collar just above the tyre
  const S = A.clone().add(V(o.strutX, o.r * (o.halfFork ? 1.25 : 0.22), 0));
  const L = S.length();
  const dir = S.clone().normalize();
  const fwd = V(0, 0, -1).addScaledVector(dir, dir.z).normalize();
  const C = dir.clone().multiplyScalar(L * 0.56);
  const rO = o.rO;

  // --- fixed on the leg: trunnion, outer cylinder, gland nut, bands, brake line, lights, door
  const fixed: THREE.BufferGeometry[] = [];
  const ax = o.axis.clone().normalize();
  fixed.push(rod(ax.clone().multiplyScalar(-0.2), ax.clone().multiplyScalar(0.2), rO * 0.75, rO * 0.75, 12));
  fixed.push(rod(dir.clone().multiplyScalar(-0.04), C, rO, rO, 16));
  fixed.push(rod(C.clone().addScaledVector(dir, -0.05), C.clone().addScaledVector(dir, 0.02), rO * 1.22, rO * 1.22, 16));
  for (const t of [0.18, 0.34]) fixed.push(rod(dir.clone().multiplyScalar(L * t), dir.clone().multiplyScalar(L * t + 0.025), rO * 1.08, rO * 1.08, 16));
  // the brace and jack lugs on the cylinder
  const qBrace = dir.clone().multiplyScalar(L * 0.42).addScaledVector(o.braceDir, rO * 0.9);
  const qJack = dir.clone().multiplyScalar(L * 0.2).addScaledVector(o.braceDir, rO * 0.9).add(V(o.side ? -o.side * 0.1 : 0.1, 0, 0));
  for (const q of [qBrace, qJack]) fixed.push(strip(roundBox(0.06, 0.08, 0.06, 0.012).translate(q.x, q.y, q.z)));
  if (o.nose) {
    // the steering collar: a deeper ring with the steering actuators each side (behind the leg when a
    // panel covers its front)
    fixed.push(rod(C.clone().addScaledVector(dir, -0.16), C.clone().addScaledVector(dir, -0.06), rO * 1.35, rO * 1.35, 16));
    const az = o.panel ? 0.18 : -0.18;
    for (const sx of [-1, 1]) fixed.push(rod(C.clone().addScaledVector(dir, -0.11).add(V(sx * rO * 1.3, 0, 0)), C.clone().addScaledVector(dir, -0.11).add(V(sx * rO * 1.3, 0, az)), rO * 0.3, rO * 0.3, 8));
  }
  if (o.heavy) {
    // the yoke the leg hangs from: wider than the cylinder, its side-brace lug inboard
    const y = dir.clone().multiplyScalar(L * 0.12);
    fixed.push(strip(roundBox(rO * 2.7, L * 0.24, rO * 2.3, rO * 0.35).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir)).translate(y.x, y.y, y.z)));
    const q = dir.clone().multiplyScalar(L * 0.5).add(V(-o.side * rO * 1.05, 0, 0));
    fixed.push(strip(roundBox(0.07, 0.09, 0.07, 0.014).translate(q.x, q.y, q.z)));
  }
  mesh(join(fixed), P, pivot);
  // brake (or, on the nose, the light wiring) line down the back of the cylinder
  {
    const back = V(0, 0, 1).addScaledVector(dir, -dir.z).normalize().multiplyScalar(rO * 1.08);
    const pts = [dir.clone().multiplyScalar(0.02), dir.clone().multiplyScalar(L * 0.2), dir.clone().multiplyScalar(L * 0.4), C.clone().addScaledVector(dir, -0.02)].map((p) => p.add(back));
    pts[0].addScaledVector(back, 0.6);
    mesh(strip(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.009, 6, false)), M.hose, pivot);
  }
  if (o.panel) {
    // the panel down the front of the strut (F-15): built facing forward with the leg's line down -y,
    // then stood along the leg; two slots in its upper half, the round landing light below them and
    // the taxi light at its foot, tipped down
    const { w, h } = o.panel;
    const qLeg = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), dir);
    const c = dir.clone().multiplyScalar(0.03 + h / 2).addScaledVector(fwd, rO + 0.05);
    const put = (g: THREE.BufferGeometry) => g.applyQuaternion(qLeg).translate(c.x, c.y, c.z);
    const t = 0.024;
    mesh(put(strip(roundBox(w, h, t, 0.008))), P, pivot);
    const dark: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1]) dark.push(strip(roundBox(0.04, h * 0.32, 0.01, 0.004).translate(sx * w * 0.2, h * 0.14, -t / 2)));
    const lamps: THREE.BufferGeometry[] = [];
    const ring: THREE.BufferGeometry[] = [];
    const lamp = (y: number, r: number, tilt: number) => {
      const a = V(0, y, -t / 2);
      const n = V(0, -Math.sin(tilt), -Math.cos(tilt));
      // the can, its bezel and the glass
      dark.push(rod(a.clone().addScaledVector(n, -0.005), a.clone().addScaledVector(n, 0.05), r * 1.08, r * 1.08, 20));
      ring.push(rod(a.clone().addScaledVector(n, 0.045), a.clone().addScaledVector(n, 0.062), r * 1.2, r * 1.2, 20, false));
      const b = a.clone().addScaledVector(n, 0.062);
      ring.push(strip(new THREE.TorusGeometry(r * 1.1, 0.011, 6, 24).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n)).translate(b.x, b.y, b.z)));
      // the glass: a shallow dome
      const glass = new THREE.SphereGeometry(r * 2.2, 20, 4, 0, Math.PI * 2, 0, Math.asin(1 / 2.2));
      glass.translate(0, -Math.sqrt(4.84 - 1) * r, 0);
      glass.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, n));
      const g = a.clone().addScaledVector(n, 0.05);
      lamps.push(strip(glass.translate(g.x, g.y, g.z)));
    };
    lamp(-h * 0.18, Math.min(0.075, w * 0.2), 0);
    lamp(-h * 0.5 - 0.005, Math.min(0.055, w * 0.15), 0.5);
    mesh(put(join(dark)), M.dark, pivot);
    mesh(put(join(ring)), P, pivot);
    mesh(put(join(lamps)), M.lens, pivot);
  } else if (o.lights) {
    // the landing and taxi lights, side by side on a bracket on the front of the strut
    const at = C.clone().addScaledVector(dir, -0.24).addScaledVector(fwd, rO * 1.4);
    const housing: THREE.BufferGeometry[] = [strip(roundBox(0.2, 0.09, 0.08, 0.02).translate(at.x, at.y, at.z + 0.01))];
    mesh(join(housing), M.dark, pivot);
    for (const sx of [-1, 1]) {
      const lamp = lathe([[0.001, -0.005], [0.036, 0], [0.04, 0.035]], 14);
      lamp.rotateX(Math.PI / 2);
      lamp.translate(at.x + sx * 0.05, at.y, at.z - 0.03);
      mesh(lamp, M.lens, pivot);
    }
  }
  if (o.door) {
    // the door on the leg: a curved panel on the outboard (or, for the nose, front) side
    const n = o.nose ? fwd.clone() : V(o.side, 0, 0);
    const len = L * 0.82, wid = o.nose ? 0.26 : Math.max(0.4, o.r * 1.15);
    const d = strip(roundBox(0.016, len, wid, 0.01));
    // its inside, facing the strut
    const inSide = o.nose ? -1 : -o.side;
    const f = o.door.inner ? new THREE.PlaneGeometry(wid * 0.92, len * 0.94).rotateY((inSide * Math.PI) / 2).translate(inSide * 0.0085, 0, 0) : null;
    const place = (g: THREE.BufferGeometry) => {
      if (o.nose) g.rotateY(Math.PI / 2);
      // stand it along the leg
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), dir));
      const c = dir.clone().multiplyScalar(len * 0.5).addScaledVector(n, rO + (o.nose ? 0.05 : 0.07));
      g.translate(c.x, c.y, c.z);
      return g;
    };
    mesh(place(d), o.door.color, pivot);
    if (f && o.door.inner) mesh(place(f), o.door.inner, pivot);
  }

  // --- the oleo and below: slides along the leg
  const lower = new THREE.Group();
  pivot.add(lower);
  const steer = o.nose ? new THREE.Group() : null;
  if (steer) lower.add(steer);
  const low = steer ?? lower;
  mesh(rod(C.clone().addScaledVector(dir, -0.12), S.clone().addScaledVector(dir, -0.02), rO * 0.7, rO * 0.7, 16), M.chrome, low);
  // the axle fitting at the bottom of the oleo, the fork or axle stubs out to the wheels
  const fit: THREE.BufferGeometry[] = [];
  if (!o.halfFork) fit.push(strip(roundBox(rO * 2.2, rO * 1.6, rO * 2.0, rO * 0.4).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir)).translate(S.x, S.y, S.z)));
  const wheelC = o.wheelX.map((x) => A.clone().add(V(x, 0, 0)));
  if (o.halfFork) {
    // a half fork (F-15): a collar at the oleo's foot, one arm out and down round the tyre's shoulder
    // on the jet's left (-x), the axle held from its end only
    const ex = -(o.w / 2 + 0.045);
    const sg = Math.sign(ex);
    fit.push(rod(S.clone().addScaledVector(dir, -0.05), S.clone().addScaledVector(dir, 0.035), rO * 1.3, rO * 1.3, 16));
    fit.push(tube([S.clone().add(V(sg * rO * 0.8, -0.01, 0)), S.clone().add(V(ex * 0.9, -0.035, 0)), A.clone().add(V(ex + sg * 0.03, o.r * 0.7, 0)), A.clone().add(V(ex + sg * 0.02, o.r * 0.3, 0)), A.clone().add(V(ex, 0, 0))], 0.03, 8, 20));
    fit.push(rod(A.clone().add(V(ex + sg * 0.035, 0, 0)), A.clone().add(V(ex - sg * 0.03, 0, 0)), 0.048, 0.048, 14));
    fit.push(rod(A.clone().add(V(ex, 0, 0)), A.clone().add(V(-sg * (o.w / 2 - 0.03), 0, 0)), 0.026, 0.026, 10));
  } else if (o.nose && o.wheelX.length === 1) {
    // a single nose wheel in a fork: two arms either side of it from the fitting
    for (const sx of [-1, 1]) {
      const arm = V(sx * (o.w / 2 + 0.035), 0, 0);
      fit.push(rod(S.clone().add(V(sx * rO, 0, 0)), A.clone().add(arm).add(V(0, o.r * 0.55, 0)), 0.03, 0.03, 8));
      fit.push(rod(A.clone().add(arm).add(V(0, o.r * 0.55, 0)), A.clone().add(arm), 0.03, 0.028, 8));
    }
    fit.push(rod(A.clone().add(V(-o.w / 2 - 0.05, 0, 0)), A.clone().add(V(o.w / 2 + 0.05, 0, 0)), 0.025, 0.025, 8));
  } else if (o.trailing) {
    // a trailing-arm main (F/A-18): the arm runs back from the oleo to the axle
    fit.push(rod(S, A.clone().add(V(o.strutX * 0.5, 0, 0)), rO * 0.75, rO * 0.6, 12));
    fit.push(rod(A.clone().add(V(o.strutX, 0, 0)), A.clone().add(V(o.wheelX[0] * 0.6, 0, 0)), rO * 0.55, rO * 0.55, 10));
  } else {
    // the axle through the fitting out to the wheel(s)
    const xs = [...o.wheelX, o.strutX];
    fit.push(rod(A.clone().add(V(Math.min(...xs) - 0.02, 0, 0)), A.clone().add(V(Math.max(...xs) + 0.02, 0, 0)), 0.045, 0.045, 10));
    fit.push(rod(S, A.clone().add(V(o.strutX, 0, 0)), rO * 0.6, rO * 0.6, 10));
    if (o.heavy) {
      // the axle knuckle: the leg's foot carried on down beside the wheel past the axle
      const k = A.clone().add(V(o.strutX, 0, 0));
      fit.push(strip(roundBox(rO * 1.25, S.y - k.y + o.r * 0.3, rO * 1.6, rO * 0.4).translate(k.x, (S.y + k.y - o.r * 0.3) / 2, k.z)));
    }
  }
  if (o.launchBar) fit.push(rod(A.clone().add(V(0, o.r * 1.3, -0.12)), A.clone().add(V(0, o.r * 1.45, -0.8)), 0.03, 0.025, 6));
  mesh(join(fit), P, low);
  const wheels: THREE.Object3D[] = [];
  wheelC.forEach((c, i) => {
    // the brake faces the leg: inboard for a main wheel outside its leg, inward for twin nose wheels
    const side = o.wheelX.length === 2 ? (i === 0 ? 1 : -1) : o.side ? -o.side : o.halfFork ? -1 : 1;
    const wg = gearWheel(o.r, o.w, side);
    const g = new THREE.Group();
    g.position.copy(c);
    low.add(g);
    mesh(wg.tire, M.tire, g);
    mesh(wg.hub, M.hub, g);
    // (the brake stack doesn't turn: it sits on the axle, not in the spinning group)
    const b = mesh(wg.brake, M.dark, low);
    b.position.copy(c);
    wheels.push(g);
  });

  // --- torque links on the front of the strut (the back, behind a panel), from the gland nut to the
  // axle fitting
  const lf = o.panel ? fwd.clone().negate() : fwd;
  const la = C.clone().addScaledVector(dir, -0.03).addScaledVector(lf, rO * 1.15);
  const lb = S.clone().addScaledVector(dir, -rO * 0.6).addScaledVector(lf, rO * 1.15);
  const half = la.distanceTo(lb) / 2;
  const lu = mesh(unitLink(rO * 0.9, 0.025), P, pivot);
  const ll = mesh(unitLink(rO * 0.9, 0.025), P, pivot);
  const links = { upper: lu, lower: ll, a: la, b: lb, l1: half * 1.12, l2: half * 1.12, pole: lf.clone() };

  // --- the drag brace and the retraction jack: from the airframe to the leg
  const braces: LegRig['braces'] = [];
  const pB = top.clone().addScaledVector(o.braceDir, Math.max(0.5, L * 0.42)).add(V(0, 0.03, 0));
  const pJ = top.clone().addScaledVector(o.braceDir, Math.max(0.3, L * 0.26)).add(V(o.side ? -o.side * 0.1 : 0.1, 0.06, 0));
  {
    const qb = qBrace.clone().add(top);
    const d0 = pB.distanceTo(qb);
    const m1 = mesh(unitRod(rO * 0.42, 10), P, v.body);
    const m2 = mesh(unitRod(rO * 0.42, 10), P, v.body);
    // (dead straight with the gear down: the brace locks over centre; it folds up into the bay)
    braces.push({ kind: 'fold', m1, m2, p: pB, q: qBrace, l1: d0 * 0.5, l2: d0 * 0.5 + 0.002, pole: V(0, 1, 0).addScaledVector(o.braceDir, -0.3).normalize() });
  }
  if (o.heavy) {
    // the side brace: from the airframe inboard of the trunnion, on the hinge line (so it swings with
    // the leg without folding much), to the lug half way down the leg
    const q = dir.clone().multiplyScalar(L * 0.5).add(V(-o.side * rO * 1.05, 0, 0));
    const p = top.clone().add(V(-o.side * Math.max(0.4, L * 0.38), 0.02, 0));
    const d0 = p.distanceTo(q.clone().add(top));
    const m1 = mesh(unitRod(rO * 0.4, 10), P, v.body);
    const m2 = mesh(unitRod(rO * 0.4, 10), P, v.body);
    braces.push({ kind: 'fold', m1, m2, p, q, l1: d0 * 0.5, l2: d0 * 0.5 + 0.002, pole: V(0, 1, 0) });
  }
  {
    const qj = qJack.clone().add(top);
    const d0 = pJ.distanceTo(qj);
    const m1 = mesh(unitRod(rO * 0.48, 10), M.dark, v.body);
    const m2 = mesh(unitRod(rO * 0.28, 10), M.chrome, v.body);
    braces.push({ kind: 'jack', m1, m2, p: pJ, q: qJack, l1: d0 * 0.62, l2: d0 * 0.62, pole: V(0, 1, 0) });
  }

  // stowed: the wheels go up inside the fuselage (the trunnion sits up in the bay, above the skin
  // line the hinge is given at): how far the leg must tuck up for the wheels' lowest point to clear it
  let lowest = Infinity;
  const qs = new THREE.Quaternion().setFromAxisAngle(ax, (o.deg * Math.PI) / 180);
  const twist = ((o.twist ?? 0) * Math.PI) / 180;
  if (twist) qs.multiply(new THREE.Quaternion().setFromAxisAngle(dir, twist));
  // (a wheel lying flat reaches down by half its width, not its radius)
  const axleY = twist ? Math.min(1, Math.abs(V(1, 0, 0).applyQuaternion(qs).y)) : 0;
  const reach = o.r * Math.sqrt(1 - axleY * axleY) + (o.w / 2) * axleY;
  for (const c of wheelC) lowest = Math.min(lowest, c.clone().applyQuaternion(qs).y - reach);
  const rig: LegRig = {
    stow: Math.max(0, -lowest + 0.03),
    hinge: top.clone(),
    lower,
    dir,
    extend: Math.min(0.12, L * 0.09),
    ext: 0,
    steer,
    wheels,
    wheelR: o.r,
    links,
    braces,
  };
  const leg: GearLeg = { pivot, axis: ax, retractDeg: o.deg, hideWhenUp: braces.flatMap((b) => [b.m1, b.m2]), rig };
  if (twist) leg.twist = twist;
  if (o.inboard) leg.inboard = (o.inboard * Math.PI) / 180;
  if (o.lead) leg.lead = true;
  v.gear.push(leg);
}

/**
 * A single gear door of any outline, for a jet whose doors don't follow the usual pattern. It is drawn
 * hanging from its hinge: `outline` is [along the hinge, down] in metres from `hinge`, the hinge running
 * along z or x. `tip` tilts the open door about the hinge (deg), `shut` is how far it turns from there to
 * closed. `motion`: 'cycle' opens for the legs to pass and shuts again behind them, up or down; 'last'
 * stays open with the gear down and shuts after the legs; 'leg' swings with them. `well` is the dark bay
 * seen while the door is open, as [x, y, z, width, length].
 */
export function gearDoor(
  v: AirframeVisual,
  d: {
    hinge: THREE.Vector3; along: 'x' | 'z'; outline: P2[]; tip?: number; shut: number; motion: 'cycle' | 'last' | 'leg';
    mat: THREE.Material; inner?: { mat: THREE.Material; facing: number }; ribs?: THREE.Material; well?: [number, number, number, number, number];
  },
): void {
  const M = gearMats();
  const pivot = new THREE.Group();
  pivot.position.copy(d.hinge);
  v.body.add(pivot);
  const axis = d.along === 'z' ? V(0, 0, 1) : V(1, 0, 0);
  const T = 0.016;
  // drawn in x (along) / y, then turned so the hinge runs along its axis and tilted to the open pose
  const place = (g: THREE.BufferGeometry) => {
    if (d.along === 'z') g.rotateY(-Math.PI / 2);
    g.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axis, ((d.tip ?? 0) * Math.PI) / 180));
    return g;
  };
  const shape = new THREE.Shape(d.outline.map(([u, h]) => new THREE.Vector2(u, -h)));
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = true;
    pivot.add(mesh);
  };
  add(place(strip(new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false }).translate(0, 0, -T / 2))), d.mat);
  if (d.inner) {
    // the inner face, a hair off the plate, its picture filling the outline's box
    const us = d.outline.map((p) => p[0]), hs = d.outline.map((p) => p[1]);
    const u0 = Math.min(...us), u1 = Math.max(...us), h1 = Math.max(...hs);
    const cu = (u0 + u1) / 2;
    const f = new THREE.ShapeGeometry(new THREE.Shape(d.outline.map(([u, h]) => new THREE.Vector2(cu + (u - cu) * 0.94, -h1 / 2 + (h1 / 2 - h) * 0.94))));
    // (local +z faces -x once the hinge is turned to run along z)
    const s = d.along === 'z' ? -d.inner.facing : d.inner.facing;
    const uv = f.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const k = (uv.getX(i) - u0) / (u1 - u0);
      uv.setXY(i, s > 0 ? k : 1 - k, 1 + uv.getY(i) / h1);
    }
    if (s < 0) {
      const ix = f.getIndex()!;
      for (let i = 0; i < ix.count; i += 3) {
        const a = ix.getX(i);
        ix.setX(i, ix.getX(i + 1));
        ix.setX(i + 1, a);
      }
    }
    f.translate(0, 0, s * (T / 2 + 0.001));
    f.computeVertexNormals();
    add(place(f), d.inner.mat);
    if (d.ribs) {
      // the stiffeners on it: a spine along the door and ribs down from the hinge
      const r: THREE.BufferGeometry[] = [new THREE.BoxGeometry((u1 - u0) * 0.8, 0.02, 0.02).translate(cu, -h1 * 0.4, s * 0.018)];
      for (let k = 0; k < 4; k++) {
        const u = u0 + (u1 - u0) * (0.16 + k * 0.2);
        r.push(new THREE.BoxGeometry(0.018, h1 * 0.5, 0.018).translate(u, -h1 * 0.3, s * 0.017));
      }
      add(place(join(r.map((g) => strip(g)))), d.ribs);
    }
  }
  const hide: THREE.Object3D[] = [];
  if (d.well) {
    const [x, y, z, w, l] = d.well;
    const well = new THREE.Mesh(new THREE.PlaneGeometry(w, l), M.well);
    well.rotation.x = Math.PI / 2;
    well.position.set(x, y, z);
    v.body.add(well);
    hide.push(well);
  }
  const g: GearLeg = { pivot, axis, retractDeg: d.shut, hideWhenUp: hide };
  if (d.motion === 'cycle') g.cycle = true;
  else if (d.motion === 'last') g.door = true;
  else g.lead = true;
  v.gear.push(g);
}

/** A bay door (sequenced: open before the leg moves, shut after it) and the dark well behind it. */
function buildDoor(v: AirframeVisual, mat: THREE.Material, hinge: THREE.Vector3, axis: THREE.Vector3, deg: number, size: [number, number], centre: THREE.Vector3, along: 'x' | 'z', inner?: { mat: THREE.Material; facing: number }, wellAt?: { x: number; w: number; dy: number }): void {
  const M = gearMats();
  const pivot = new THREE.Group();
  pivot.position.copy(hinge);
  v.body.add(pivot);
  // built open: hanging straight down from its hinge
  const [len, wid] = size;
  const d = strip(along === 'z' ? roundBox(0.016, wid, len, 0.008) : roundBox(len, wid, 0.016, 0.008));
  const toCentre = centre.clone().sub(hinge);
  d.translate(along === 'z' ? 0 : toCentre.x, -wid / 2, along === 'z' ? toCentre.z : 0);
  const m = new THREE.Mesh(d, mat);
  m.castShadow = true;
  pivot.add(m);
  if (inner) {
    // its inside: a panel just off the plate on the side that faces the bay when shut
    const f = new THREE.PlaneGeometry(len * 0.96, wid * 0.92);
    if (along === 'z') f.rotateY((inner.facing * Math.PI) / 2).translate(inner.facing * 0.0085, -wid / 2, toCentre.z);
    else f.rotateY(inner.facing > 0 ? 0 : Math.PI).translate(toCentre.x, -wid / 2, inner.facing * 0.0085);
    pivot.add(new THREE.Mesh(f, inner.mat));
  }
  // the well: the open bay seen past the door
  const ww = wid * 1.9 * (wellAt?.w ?? 1);
  const well = new THREE.Mesh(new THREE.PlaneGeometry(along === 'z' ? ww : len, along === 'z' ? len : ww), M.well);
  well.rotation.x = Math.PI / 2;
  well.position.set(wellAt ? wellAt.x : centre.x, hinge.y + 0.012 + (wellAt?.dy ?? 0), centre.z);
  v.body.add(well);
  v.gear.push({ pivot, axis: axis.clone().normalize(), retractDeg: deg, hideWhenUp: [well], door: true });
}

/**
 * How far a leg swings to stow: from its own rake (a leg leaning back from its trunnion has less far to
 * go to lie forward, more to lie back) to 8 deg past level, so the wheel ends up in the fuselage.
 */
function swing(top: THREE.Vector3, axle: THREE.Vector3, dir: 'forward' | 'aft' | 'inward', sx: number): number {
  const A = axle.clone().sub(top);
  const R = 180 / Math.PI;
  if (dir === 'inward') {
    const lean = Math.atan2(A.x * sx, -A.y) * R;
    return -sx * (90 + lean + 8);
  }
  const lean = Math.atan2(A.z, -A.y) * R;
  return dir === 'forward' ? 90 + lean + 8 : -(90 - lean + 8);
}

/** Detailed tricycle gear: legs, wheels, braces, doors and wells, sequenced (see updateGear). */
export function buildGearSet(v: AirframeVisual, g: GearSpec): void {
  const doorMat = new THREE.MeshStandardMaterial({ color: g.doorColor, roughness: 0.6, metalness: 0.2 });
  const paint = g.strutColor ? new THREE.MeshStandardMaterial({ color: g.strutColor, roughness: 0.5, metalness: 0.3 }) : gearMats().strut;
  // --- nose
  {
    const n = g.nose;
    const twin = n.twin;
    const off = n.w / 2 + 0.05;
    const fwdRet = n.retract === 'forward';
    buildLeg(v, {
      top: n.top,
      axle: n.axle,
      twist: n.twist,
      r: n.r,
      w: n.w,
      wheelX: twin ? [-off, off] : [0],
      strutX: 0,
      rO: Math.max(0.055, n.r * 0.24),
      axis: V(1, 0, 0),
      deg: swing(n.top, n.axle, fwdRet ? 'forward' : 'aft', 0),
      braceDir: V(0, 0, fwdRet ? -1 : 1),
      nose: true,
      side: 0,
      lights: true,
      launchBar: !!n.launchBar,
      // (the bay doors close the nose bay: no door on the strut itself)
      door: null,
      trailing: false,
      paint,
      panel: n.panel ?? null,
      halfFork: n.fork === 'half' && !twin,
      heavy: false,
      lead: g.lead,
    });
    if (n.doors !== false) {
      // two long doors either side of the bay, along the leg's path, hinged at the bay's edges
      const L = n.top.distanceTo(n.axle) + n.r;
      const hw = Math.max(0.17, (twin ? n.w * 2 + 0.12 : n.w) / 2 + 0.06);
      const zc = n.top.z + (fwdRet ? -1 : 1) * L * 0.45;
      for (const sx of [-1, 1]) {
        const hinge = V(sx * hw, n.top.y + 0.01, zc);
        // open: hanging down a little outward; shut: swung up flat across half the bay
        buildDoor(v, doorMat, hinge, V(0, 0, 1), sx * -84, [L * 0.95, hw * 0.98], V(sx * hw, n.top.y, zc), 'z', g.inner?.noseDoor ? { mat: g.inner.noseDoor, facing: -sx } : undefined,
          n.well ? { x: sx * hw * 0.93 * (n.well.w ?? 1), w: n.well.w ?? 1, dy: n.well.dy ?? 0 } : undefined);
      }
    }
  }
  // --- mains
  for (const sx of g.mains ? [-1, 1] : []) {
    const m = g.mains!;
    const top = m.top.clone().setX(m.top.x * sx);
    const axle = m.axle.clone().setX(m.axle.x * sx);
    const inward = m.retract === 'inward';
    const axis = inward ? V(0, 0, 1) : V(1, 0, 0);
    const deg = swing(top, axle, m.retract, sx);
    const braceDir = inward ? V(-sx, 0, 0) : V(0, 0, m.retract === 'forward' ? -1 : 1);
    buildLeg(v, {
      top,
      axle,
      r: m.r,
      w: m.w,
      wheelX: [0],
      strutX: -sx * (m.outboard + m.w / 2 + 0.04),
      rO: Math.max(0.065, m.r * 0.2),
      axis,
      deg,
      braceDir,
      nose: false,
      side: sx,
      lights: false,
      launchBar: false,
      door: m.doors === false ? null : { color: doorMat, inner: g.inner?.legDoor },
      trailing: !!m.trailing,
      paint,
      panel: null,
      halfFork: false,
      heavy: !!m.heavy && !m.trailing,
      // (the wheel's outer face turns up into the bay)
      twist: m.twist ? -sx * m.twist : 0,
      inboard: m.inboard ? sx * m.inboard : 0,
      lead: g.lead,
    });
    if (m.doors === false) continue;
    // the bay door, beside the bay along the leg's path, and the well under it
    const L = top.distanceTo(axle) + m.r;
    const wellAt = (cx: number) => (m.well ? { x: cx - sx * (m.well.dx ?? 0), w: m.well.w ?? 1, dy: m.well.dy ?? 0 } : undefined);
    if (inward) {
      const dl = m.doorLen ?? 1;
      const xc = top.x - sx * L * 0.5 * dl;
      const zEdge = top.z - m.r * 1.0;
      const hinge = V(xc, top.y + 0.01, zEdge);
      buildDoor(v, doorMat, hinge, V(1, 0, 0), 84, [L * 0.95 * dl, m.r * 1.9], V(xc, top.y, zEdge + m.r * 0.95), 'x', g.inner?.mainDoor ? { mat: g.inner.mainDoor, facing: 1 } : undefined, wellAt(xc));
    } else {
      const zc = top.z + (m.retract === 'forward' ? -1 : 1) * L * 0.45;
      const hinge = V(top.x - sx * (m.w / 2 + 0.25), top.y + 0.01, zc);
      buildDoor(v, doorMat, hinge, V(0, 0, 1), 84 * sx, [L * 0.95, m.r * 1.05], V(top.x - sx * 0.05, top.y, zc), 'z', g.inner?.mainDoor ? { mat: g.inner.mainDoor, facing: sx } : undefined, wellAt(top.x - sx * 0.05));
    }
  }
}

// ---------------------------------------------------------------------------
// per frame
// ---------------------------------------------------------------------------

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _k = new THREE.Vector3();
const _qb = new THREE.Quaternion();
const _qt = new THREE.Quaternion();

/** a barrel from p toward q, `l1` long, and the ram from q back into it, `l2` long */
function layJack(m1: THREE.Object3D, m2: THREE.Object3D, p: THREE.Vector3, q: THREE.Vector3, l1: number, l2: number): void {
  _u.subVectors(q, p);
  const d = _u.length();
  _u.divideScalar(Math.max(d, 1e-6));
  span(m1, p, _w.copy(p).addScaledVector(_u, Math.min(l1, d)));
  span(m2, q, _w.copy(q).addScaledVector(_u, -Math.min(l2, d)));
}
const _u = new THREE.Vector3(), _w = new THREE.Vector3(), RIGHT = new THREE.Vector3(1, 0, 0);

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

/** After updateGear: a door cut from the skin is drawn shut and turned open, and it is the skin again once it is shut. */
export function updateSkinDoors(gear: GearLeg[], gearPos: number, brake = 0): void {
  const u = 1 - gearPos, open = gearPos > 0.02 ? 1 - smooth(0.8, 1, u) : 0; // (as doorK in updateGear)
  // (the Rafale's long doors: open only while the legs pass, as cycK there)
  const pass = gearPos > 0.02 ? (u < 0.5 ? smooth(0, 0.15, u) : 1 - smooth(0.83, 1, u)) : 0;
  // (and its plates, open as far as their leg is still down: leadK there)
  const down = gearPos > 0.02 ? 1 - smooth(0.14, 0.84, u) : 0;
  for (const g of gear) if (g.flush) {
    g.pivot.visible = true;
    if (g.along) {
      // (a plate under a leg's drag brace: it lies along the brace, whatever the leg does)
      const L = g.along.leg.pivot;
      if (gearPos > 0.02) _a.copy(g.along.at).applyQuaternion(L.quaternion).add(L.position).sub(g.pivot.position);
      g.pivot.quaternion.setFromAxisAngle(RIGHT, gearPos > 0.02 ? Math.min(0, Math.atan2(_a.y, -_a.z)) : 0);
    } else {
      const k = -(g.cycle ? pass : g.follow ? down : open) * g.retractDeg + (g.wide ?? 0) * pass;
      // (one that is an air brake too stands as far open as the one or the other wants it)
      g.pivot.quaternion.setFromAxisAngle(g.axis, (g.brake ? Math.max(k, g.brake * brake) : k) * (Math.PI / 180));
    }
    // (its rods too, as updateGear's were for the door's old turn)
    for (const c of g.pivot.children) if (c.userData.rodTo) doorRod(c, g.pivot, gear);
  }
}

export interface GearState {
  gearPos: number;
  onGround: boolean;
  /** ground speed (m/s) */
  gs: number;
  /** rudder pedals -1..1 */
  yaw: number;
  /** the jet's squat on its struts (m, + = body down onto the gear) and its pitch / roll on them (sines) */
  squat: number;
  sp: number;
  sr: number;
  dt: number;
  /** move the small parts (links, braces): off for distant jets */
  detail: boolean;
  /** the datum's height over the ground (m), the sine of the nose's pitch and the jet's standing height: a long oleo comes out no further than they leave room for */
  agl?: number;
  sinP?: number;
  stand?: number;
  /** how far the air brakes are out (0..1): what is behind those that are gear doors too is in sight then */
  brake?: number;
}

/** wheel roll distance (m) and steering angle, kept per visual */
export interface GearMotion {
  roll: number;
  rate: number;
  steer: number;
}

export function updateGear(gear: GearLeg[], st: GearState, mo: GearMotion): void {
  const u = 1 - st.gearPos;
  // (a leg whose collar turns folds its braces at any distance: left as they were, they would hang in the air)
  if (!st.detail && gear.some((g) => g.rig?.turner)) st = { ...st, detail: true };
  // the sequence: doors open (or stay open) while the legs travel, shut once they are home
  const legK = smooth(0, 0.82, u);
  const doorK = smooth(0.8, 1, u);
  // (jets whose bay doors shut again with the gear down: the doors open first, then the legs go)
  const leadK = smooth(0.14, 0.84, u);
  const cycK = u < 0.5 ? 1 - smooth(0, 0.15, u) : smooth(0.83, 1, u);
  // wheels: rolling on the ground; spinning down in the air, braked hard once the gear starts up
  if (st.onGround && st.gearPos > 0.98) mo.rate = st.gs;
  else mo.rate *= Math.exp(-st.dt * (u > 0.01 ? 4 : 0.35));
  mo.roll += mo.rate * st.dt;
  const steerT = st.onGround ? -st.yaw * 0.55 * (1 - smooth(8, 30, st.gs)) : 0;
  mo.steer += (steerT - mo.steer) * Math.min(1, st.dt * 5);
  // (a wheel that turns over on its way in, later than its leg swings)
  for (const g of gear) if (g.turn) {
    const t = g.turn.angle * smooth(g.turn.from, 1, legK);
    if (g.turn.o) g.turn.o.quaternion.setFromAxisAngle(g.turn.axis, t);
    else g.twist = legK > 0 ? t / legK : 0;
    if (g.turn.hide) g.turn.hide.visible = t < g.turn.angle * 0.8;
  }
  const vis = st.gearPos > 0.02;
  for (const g of gear) {
    // (a door that has shut flush is the painted skin again)
    const on = (vis || !!g.outside || (!!g.seen && (st.brake ?? 0) > 0.01)) && !(g.cycle && cycK > 0.997);
    g.pivot.visible = on;
    for (const h of g.hideWhenUp) h.visible = on;
    if (!on) continue;
    const k = g.cycle ? cycK : g.door ? doorK : g.lead ? leadK : legK;
    const swing = _qb.setFromAxisAngle(g.axis, k * g.retractDeg * (Math.PI / 180));
    g.pivot.quaternion.copy(swing);
    const r = g.rig;
    // (a leg that folds inboard as well: turned in early on, so its wheel passes between the bay's doors)
    if (g.inboard) g.pivot.quaternion.copy(swing.premultiply(_qt.setFromAxisAngle(UP, g.inboard * smooth(0, 0.2, k))));
    if (r?.turner) r.turner.quaternion.setFromAxisAngle(r.dir, (g.twist ?? 0) * k);
    else if (g.twist && r) g.pivot.quaternion.multiply(_qt.setFromAxisAngle(r.dir, g.twist * k));
    if (!r) {
      // a door's rods, from the bay to the door as it swings (see doorRod)
      // (always: a door swings at any distance, and its rod must stay on it)
      for (const c of g.pivot.children) if (c.userData.rodTo) doorRod(c, g.pivot, gear);
      continue;
    }
    // over the last part of its swing the leg rises into its bay
    g.pivot.position.copy(r.hinge);
    g.pivot.position.y += r.stow * smooth(0.55, 1, k);
    // the oleo: compressed on the ground by the jet's weight (and its squat, pitch and roll on the
    // struts), extended off it
    const base = g.pivot.position;
    const ground = st.onGround && st.gearPos > 0.98;
    let target = ground ? -(st.squat + base.z * st.sp + base.x * st.sr) : r.extend;
    // (a long oleo: the wheel stays on the ground until the jet has risen off it, and is pressed in as it settles;
    // the nose wheel's too as the nose comes up on the runway)
    const long = r.extend > 0.15 && st.agl !== undefined && st.stand !== undefined;
    const room = long ? Math.max(0, ((ground ? st.stand! : st.agl!) - base.z * (st.sinP ?? 0)) / Math.sqrt(Math.max(0.1, 1 - (st.sinP ?? 0) ** 2)) - st.stand!) : 0;
    if (long) target = ground ? Math.max(target, Math.min(r.extend, room)) : Math.min(target, room);
    r.ext += (target - r.ext) * Math.min(1, st.dt * (ground ? 30 : 4));
    if (long && !ground) r.ext = Math.min(r.ext, room);
    if (r.draw !== undefined && k > 0) r.ext = target + (r.draw - target) * Math.min(1, k / (r.drawBy ?? 1));
    if (r.arm) {
      const A = r.arm;
      A.o.quaternion.setFromAxisAngle(RIGHT, Math.asin(Math.max(-1, Math.min(1, (A.drop + r.ext) / A.reach))) - A.rest + A.fold * k);
      A.tip.o.quaternion.setFromAxisAngle(A.tip.axis, A.tip.angle * k);
      layJack(A.shock.m1, A.shock.m2, A.shock.a, _b.copy(A.shock.b).applyQuaternion(A.o.quaternion).add(A.o.position), A.shock.l1, A.shock.l2);
    } else r.lower.position.copy(r.dir).multiplyScalar(r.ext);
    if (r.steer) r.steer.quaternion.setFromAxisAngle(r.dir, mo.steer);
    for (const w of r.wheels) w.rotation.x = -mo.roll / r.wheelR;
    // (a leg whose wheel turns over folds its braces at any distance: left as they were, they would hang in the air)
    if (r.bogie && g.turn?.o) {
      const B = r.bogie, o = g.turn.o;
      layJack(B.m1, B.m2, _b.copy(B.b).applyQuaternion(o.quaternion).add(o.position), B.a, B.l1, B.l2);
    }
    if (!st.detail && !g.turn && !r.arm) continue;
    // torque links: from the cylinder to the oleo, the knee out front
    if (r.links) {
      const L = r.links;
      _b.copy(L.b).add(r.lower.position);
      knee(L.a, _b, L.l1, L.l2, L.pole, _k);
      span(L.upper, L.a, _k);
      span(L.lower, _k, _b);
      if (L.across) for (const o of [L.upper, L.lower]) square(o, L.across);
      if (L.end) {
        const { o, d, a } = L.end;
        o.position.copy(_k);
        o.rotation.x = a[0] + (a[1] - a[0]) * Math.min(1, Math.max(0, (L.a.distanceTo(_b) - d[0]) / (d[1] - d[0])));
      }
    }
    for (const h of r.loops ?? []) {
      span(h.o, h.a, _b.copy(h.b).add(r.lower.position));
      square(h.o, RIGHT);
    }
    // braces: the leg's end of each, in the body frame, as the leg swings
    for (const b of r.braces) {
      // (the leg turns inside the braces' collar: they only swing)
      _a.copy(b.q).applyQuaternion(swing).add(base);
      if (b.kind === 'fold') {
        knee(b.p, _a, b.l1, b.l2, b.pole, _k);
        span(b.m1, b.p, _k);
        span(b.m2, _k, _a);
        if (b.across) for (const o of [b.m1, b.m2]) square(o, b.across);
        const l = r.locks?.[r.braces.indexOf(b)];
        if (l) {
          _a.copy(l.a).applyQuaternion(swing).add(base);
          knee(_a, _k, l.l1, l.l2, l.pole, _b);
          span(l.m1, _a, _b);
          span(l.m2, _b, _k);
        }
      } else {
        // the jack: its barrel from the airframe toward the leg, the chrome ram from the leg back into it
        layJack(b.m1, b.m2, b.p, _a, b.l1, b.l2);
      }
    }
  }
}
