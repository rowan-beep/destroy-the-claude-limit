// The F-15EX's landing gear: legs, wheels, brakes and braces built the way the animated 3D model has them (War
// Thunder's F-15EX, looked at and measured, none of its mesh used), over the plain legs buildGearSet makes, which fold,
// steer, roll and stroke them.
//
// Pins, lengths, angles and joints were read off the model's animation part by part and turned into this jet's axes.
// GUESS: every thickness and small shape, by eye off close-up views of the model (good to about 1 cm).
//
// How long the oleos are: hanging in the air as long as the model's. On the ground they are pressed in 26 cm, against
// the model's 21 and 23.5, so that the jet stands as high as real ones do: on two side photos of F-15EXs taxiing at
// Kadena the main axles are 1.79 and 1.80 m below the body's datum and the nose axle 1.88 and 1.92 (the model: 1.83 and
// 1.99; here: 1.78 and 1.94, on level ground).
import * as THREE from 'three';
import type { AirframeVisual } from './visual';
import { P2, P3, join, strip, flip, lathe, rod, tube, roundBox, rrect, skinRings } from './kit';
import { partMaterials } from './parts';
import { band, brake, castWheel, coil, flange, hose as pipe, plate } from './gearDetails';
import { buildGearSet, span } from './gear';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;

/** the wheels, as big as the animated 3D model's: 34.5 x 9.75 in mains, 22 x 6.6 in nose */
export const MAIN_R = 0.438, NOSE_R = 0.279;
const MAIN_W = 0.249, NOSE_W = 0.167;

/** the pins the legs swing on, and the axles with the oleos right out (body frame, right side) */
export const MAIN_PIN = V(1.155, -0.687, 2.105), NOSE_PIN = V(0, -0.471, -3.399);
const MAIN_AXLE = V(1.441, -2.043, 2.099), NOSE_AXLE = V(0, -2.22, -3.32);
/** the main leg's own line, down and a little out: the wheel turns about it */
const MAIN_DIR = V(0.1043, -0.9945, 0).normalize();

/** a closed loft's faces turned outward */
function outward(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position, n = g.index ? g.index.count : p.count, ix = (i: number) => (g.index ? g.index.getX(i) : i);
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0);
  let vol = 0;
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, ix(i));
    b.fromBufferAttribute(p, ix(i + 1));
    c.fromBufferAttribute(p, ix(i + 2));
    vol += a.dot(b.cross(c));
  }
  return vol < 0 ? flip(g) : g;
}

/** A forging: rounded sections (middle, width along x, depth along z) one below the other. */
function forging(sec: { c: THREE.Vector3; w: number; d: number }[]): THREE.BufferGeometry {
  const rings: P3[][] = sec.map(({ c, w, d }) => rrect(c.x, c.z, w / 2, d / 2, Math.min(w, d) * 0.32, 4).map(([x, z]): P3 => [x, c.y, z]));
  return strip(outward(skinRings(rings, true, true, true)));
}

/** Stand a shape drawn along +y (its width along x) between a and b, its width turned toward `side`. */
function stand(g: THREE.BufferGeometry, a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3): THREE.BufferGeometry {
  const y = b.clone().sub(a).normalize(), x = side.clone().addScaledVector(y, -side.dot(y)).normalize(), z = x.clone().cross(y);
  return g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(a));
}

/** A flat bar from a to b, w wide toward `side`, t thick. */
function bar(a: THREE.Vector3, b: THREE.Vector3, w: number, t: number, side: THREE.Vector3): THREE.BufferGeometry {
  const l = a.distanceTo(b);
  return stand(strip(roundBox(w, l, t, Math.min(w, t) * 0.2).translate(0, l / 2, 0)), a, b, side);
}

/** A channel from a to b: a web with lightening holes between two flanges, a round eye at each end. */
function channel(a: THREE.Vector3, b: THREE.Vector3, w0: number, w1: number, t: number, holes: number, side: THREE.Vector3): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const s = new THREE.Shape();
  s.moveTo(-w0 / 2, 0); s.lineTo(w0 / 2, 0); s.lineTo(w1 / 2, len); s.lineTo(-w1 / 2, len); s.closePath();
  for (let k = 0; k < holes; k++) {
    const u = (k + 0.8) / (holes + 0.6), w = w0 + (w1 - w0) * u;
    s.holes.push(new THREE.Path().absellipse(0, len * u, w * 0.25, Math.min((len / (holes + 0.6)) * 0.34, w * 0.42), 0, Math.PI * 2, true));
  }
  const g = [strip(new THREE.ExtrudeGeometry(s, { depth: t * 0.22, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -t * 0.11))];
  for (const e of [-1, 1]) {
    const an = Math.atan2(((w1 - w0) / 2) * e, len);
    g.push(strip(new THREE.BoxGeometry(0.012, len, t).translate(0, len / 2, 0).rotateZ(-an).translate((e * w0) / 2, 0, 0)));
  }
  for (const [y, w] of [[0, w0], [len, w1]]) g.push(strip(new THREE.CylinderGeometry(t * 0.62, t * 0.62, w + 0.012, 14).rotateZ(Math.PI / 2).translate(0, y, 0)));
  return stand(join(g), a, b, side);
}

/** A torque link, one unit long up +y: two legs that run together at the waist, a pin's barrel at each end. */
function scissor(len: number, w0: number, w1: number): THREE.BufferGeometry {
  const t = 0.02, waist = 0.034, y = len * 0.52;
  const s = new THREE.Shape(([[-w0 / 2, 0], [w0 / 2, 0], [waist, y], [w1 / 2, len], [-w1 / 2, len], [-waist, y]] as P2[]).map(([a, b]) => new THREE.Vector2(a, b)));
  const tri = (p: P2[]) => s.holes.push(new THREE.Path(p.map(([a, b]) => new THREE.Vector2(a, b))));
  tri([[-w0 / 2 + 0.024, 0.02], [0, y - 0.022], [w0 / 2 - 0.024, 0.02]]);
  tri([[-w1 / 2 + 0.024, len - 0.02], [w1 / 2 - 0.024, len - 0.02], [0, y + 0.022]]);
  const g = [strip(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2))];
  for (const [v, w] of [[0, w0], [len, w1]]) g.push(strip(new THREE.CylinderGeometry(0.014, 0.014, w + 0.02, 12).rotateZ(Math.PI / 2).translate(0, v, 0)));
  return join(g).scale(1, 1 / len, 1);
}

/** A lamp at c facing n: its bowl, the bright rim and reflector, the glass. */
function lamp(c: THREE.Vector3, n: THREE.Vector3, r: number, deep: number): { can: THREE.BufferGeometry; glass: THREE.BufferGeometry } {
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n.clone().normalize());
  const at = (g: THREE.BufferGeometry) => strip(g.applyQuaternion(q).translate(c.x, c.y, c.z));
  return {
    can: join([
      at(outward(lathe([[0.001, -deep], [r * 0.42, -deep], [r * 0.55, -deep * 0.8], [r * 0.95, -0.012], [r * 1.04, -0.01], [r * 1.04, 0.006], [r * 0.95, 0.006], [r * 0.93, -0.004], [0.001, -0.006]], 28))),
      ...[0, 1, 2, 3].map((k) => at(new THREE.CylinderGeometry(0.007, 0.007, 0.02, 8).rotateX(Math.PI / 2).translate(Math.cos(k * 1.571 + 0.785) * r * 1.05, Math.sin(k * 1.571 + 0.785) * r * 1.05, -0.002))),
    ]),
    glass: at(outward(lathe([[0.001, 0.008], [r * 0.5, 0.006], [r * 0.92, 0], [r * 0.92, -0.003], [0.001, -0.003]], 24))),
  };
}

/** A wheel's looks added to it: its cast face, the bolts, what is dark behind the holes, and its cap. */
function face(w: THREE.Object3D, list: [THREE.BufferGeometry, THREE.Material][]): void {
  for (const [g, m] of list) {
    const o = new THREE.Mesh(strip(g), m);
    o.castShadow = o.receiveShadow = true;
    w.add(o);
  }
}

/** The main wheel, off photographs of the F-15EX itself: fourteen egg-shaped holes close to the plate's edge, a broad dished rim, a plain round cap held by a ring of small bolts. */
function mainHub(w: THREE.Object3D, s: number, white: THREE.Material): void {
  const R = MAIN_R * 0.6, hw = MAIN_W / 2;
  const std = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });
  const c = castWheel({ R, hw, s, holes: 14, at: 0.62, size: [0.062, 0.088], egg: 0.55, face: 0.56, edge: 0.78, bolts: 7, boltAt: 0.74 });
  const turn = (g: THREE.BufferGeometry) => strip(g.rotateY((s * Math.PI) / 2)), f = c.face;
  const cap = turn(lathe([[0.001, f + 0.024], [R * 0.25, f + 0.022], [R * 0.3, f + 0.016], [R * 0.315, f + 0.004], [R * 0.36, f + 0.003], [R * 0.37, f - 0.001]].reverse() as P2[], 40));
  const heads = Array.from({ length: 10 }, (_, k) => { const a = (k / 10) * Math.PI * 2; return turn(new THREE.CylinderGeometry(0.0045, 0.0045, 0.006, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * R * 0.338, Math.sin(a) * R * 0.338, f + 0.005)); });
  // (the valve, in a hole's place beside the rim)
  const valve = turn(rod(V(R * 0.68, R * 0.17, f), V(R * 0.7, R * 0.175, f + 0.022), 0.0055, 0.004, 8));
  face(w, [[join([c.cast, cap]), white], [join([c.bolts, ...heads]), std(0x8b8e91, 0.45, 0.5)], [valve, std(0x3a3c3e, 0.5, 0.4)], [c.well, std(0x161718, 0.9, 0)]]);
}

/** A tyre, axle along x: round-shouldered like the model's, four grooves round its crown. */
function tyre(r: number, w: number): THREE.BufferGeometry {
  const b = r * 0.6, h = r - b, half: P2[] = [[b, 0.36 * w], [b + 0.05 * h, 0.42 * w], [b + 0.18 * h, 0.483 * w], [b + 0.36 * h, 0.5 * w], [b + 0.55 * h, 0.476 * w], [b + 0.78 * h, 0.405 * w], [b + 0.9 * h, 0.32 * w]];
  const crown = (x: number) => b + h * (1 - 0.1 * Math.pow(x / 0.32, 2));
  for (const x of [0.24, 0.085]) half.push([crown(x + 0.018), (x + 0.018) * w], [crown(x) - 0.006, (x + 0.01) * w], [crown(x) - 0.006, (x - 0.01) * w], [crown(x - 0.018), (x - 0.018) * w]);
  const pts: P2[] = [...half, [r, 0] as P2, ...half.map(([q, x]): P2 => [q, -x]).reverse()];
  return outward(lathe(pts, 56).rotateY(Math.PI / 2));
}

/** The nose wheel, alike on both sides: a deep rim, nine small round holes, a boss with its nut. */
function noseHub(w: THREE.Object3D, white: THREE.Material, steel: THREE.Material): void {
  const R = NOSE_R * 0.6, hw = NOSE_W / 2;
  for (const s of [-1, 1]) {
    const c = castWheel({ R, hw, s, holes: 9, at: 0.56, size: [0.075, 0.075], face: 0.4, edge: 0.74, bolts: 9, boltAt: 0.56 + 0.13 }), f = c.face;
    const turn = (x: THREE.BufferGeometry) => strip(x.rotateY((s * Math.PI) / 2));
    const boss = turn(lathe([[0.001, f + 0.02], [R * 0.24, f + 0.02], [R * 0.3, f + 0.012], [R * 0.34, f - 0.001]].reverse() as P2[], 32));
    const nut = strip(new THREE.CylinderGeometry(R * 0.15, R * 0.15, 0.02, 6).rotateZ(Math.PI / 2).translate(s * (f + 0.028), 0, 0));
    face(w, [[join([c.cast, boss]), white], [join([c.bolts, nut]), steel], [c.well, new THREE.MeshStandardMaterial({ color: 0x161718, roughness: 0.9, metalness: 0 })]]);
  }
}

/** The legs. `height` is how high the body's datum stands over the ground (the flight model's gear height). */
export function buildLegs15(v: AirframeVisual, height: number, white: THREE.Material): void {
  const first = v.gear.length;
  buildGearSet(v, {
    nose: { top: NOSE_PIN, axle: V(0, NOSE_R - height, NOSE_AXLE.z), r: NOSE_R, w: NOSE_W, twin: false, retract: 'forward', doors: false, fork: 'half' },
    mains: { top: MAIN_PIN, axle: V(MAIN_AXLE.x, MAIN_R - height, MAIN_AXLE.z), r: MAIN_R, w: MAIN_W, retract: 'forward', outboard: 0.03, heavy: true, twist: 90, doors: false },
    lead: true,
    doorColor: '#7e8b96',
  });
  const std = (color: number, roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const pm = partMaterials();
  const paint = std(0xb1b4b2, 0.5, 0.2), dark = std(0x54585a, 0.55, 0.35), link = std(0x8d9193, 0.45, 0.45), steel = std(0xa9adaf, 0.35, 0.7);
  const chrome = std(0xe2e6e9, 0.14, 0.95), hose = std(0x17191a, 0.7, 0.1), can = std(0xb4b8b9, 0.35, 0.6);
  const copper = std(0x9a7f72, 0.45, 0.5), black = std(0x1f2122, 0.6, 0.15), ink = std(0xd9dbda, 0.6, 0.05), disc = std(0x33363a, 0.5, 0.45), red = std(0x9a2a22, 0.6, 0.1);

  for (const leg of v.gear.slice(first)) {
    const r = leg.rig!, s = Math.sign(r.hinge.x), H = r.hinge.clone();
    // --- off with buildLeg's own looks: only what moves the leg stays, and the wheel's tyre
    for (const c of [...leg.pivot.children]) if (c !== r.lower) leg.pivot.remove(c);
    const low = r.steer ?? r.lower, wheel = r.wheels[0];
    for (const c of [...low.children]) if (c !== wheel) low.remove(c);
    for (const c of [...wheel.children]) wheel.remove(c);
    const rubber = new THREE.Mesh(s ? tyre(MAIN_R, MAIN_W) : tyre(NOSE_R, NOSE_W), pm.tire);
    rubber.castShadow = rubber.receiveShadow = true;
    wheel.add(rubber);
    for (const b of r.braces) v.body.remove(b.m1, b.m2);
    r.braces = [];
    r.links = null;
    r.stow = 0;
    leg.hideWhenUp = [];
    leg.inboard = 0;

    // Everything below is drawn in the body frame, the leg down and its oleo right out, then handed to what carries it.
    const P = (x: number, y: number, z: number) => V((s || 1) * x, y, z);
    const dir = s ? P(MAIN_DIR.x, MAIN_DIR.y, 0) : V(0, -1, 0);
    const axle = s ? P(MAIN_AXLE.x, MAIN_AXLE.y, MAIN_AXLE.z) : NOSE_AXLE.clone();
    // how far the oleo comes out of where it stands on the ground
    r.extend = (axle.y - ((s ? MAIN_R : NOSE_R) - height)) / dir.y;
    r.dir.copy(dir);
    r.ext = 0;
    // the line the collar and wheel turn about (a centimetre outboard of the pin on the mains)
    const L0 = s ? P(1.1658, H.y, 2.101) : H.clone();
    const L = (y: number) => L0.clone().addScaledVector(dir, (y - L0.y) / dir.y);
    const put = (g: THREE.BufferGeometry[], m: THREE.Material, to: THREE.Object3D, off: THREE.Vector3) => {
      const o = new THREE.Mesh(join(g.map((x) => strip(x))).translate(-off.x, -off.y, -off.z), m);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    const onLeg = (m: THREE.Material, ...g: THREE.BufferGeometry[]) => put(g, m, leg.pivot, H);
    // (the sliding part: its frame's origin lies this far down the leg's line with the oleo out)
    const slid = L0.clone().addScaledVector(dir, r.extend);
    const onOleo = (m: THREE.Material, ...g: THREE.BufferGeometry[]) => put(g, m, low, slid);
    /** (small things, left out when the jet is far away) */
    const small = (o: THREE.Mesh) => { o.userData.detail = true; };
    if (s) {
      const turner = new THREE.Group();
      turner.position.copy(L0).sub(H);
      leg.pivot.add(turner);
      turner.add(r.lower);
      r.turner = turner;
    }
    wheel.position.copy(axle).sub(slid);

    // a part laid out between two points every frame (its frame: from a, one unit up +y to b), drawn in place
    const member = (a: THREE.Vector3, b: THREE.Vector3, ...parts: [THREE.Material, THREE.BufferGeometry[]][]) => {
      const o = new THREE.Group();
      span(o, a, b);
      o.updateMatrix();
      const inv = o.matrix.clone().invert();
      for (const [m, g] of parts) {
        const x = new THREE.Mesh(join(g.map((q) => strip(q))).applyMatrix4(inv), m);
        x.castShadow = x.receiveShadow = true;
        o.add(x);
      }
      v.body.add(o);
      leg.hideWhenUp.push(o);
      return o;
    };
    const X = V(1, 0, 0), along = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);
    /** two bars from the airframe (p) over a knee (k) to the leg (q), locked straight with the leg down */
    const fold = (p: THREE.Vector3, k: THREE.Vector3, q: THREE.Vector3, pole: THREE.Vector3, m1: THREE.Object3D, m2: THREE.Object3D) =>
      r.braces.push({ kind: 'fold', m1, m2, p, q: q.clone().sub(H), l1: p.distanceTo(k), l2: k.distanceTo(q) + 0.0005, pole: pole.normalize() });
    /** a jack from the airframe (p) to the leg (q): its barrel `f` of the way */
    const jack = (p: THREE.Vector3, q: THREE.Vector3, f: number, rr: number) => {
      const e = along(p, q, f), d = p.distanceTo(q);
      const m1 = member(p, e, [dark, [
        rod(along(p, e, 0.06), e, rr, rr, 18), rod(along(p, e, 0.93), along(p, e, 1), rr * 1.18, rr * 1.18, 18), rod(along(p, e, 0.12), along(p, e, 0.26), rr * 1.14, rr * 1.14, 18),
        rod(p.clone().addScaledVector(X, -rr * 1.2), p.clone().addScaledVector(X, rr * 1.2), rr * 0.8, rr * 0.8, 14),
      ]]);
      const m2 = member(q, p, [chrome, [rod(q, along(q, p, 0.62), rr * 0.34, rr * 0.34, 12)]], [dark, [rod(q.clone().addScaledVector(X, -rr * 0.8), q.clone().addScaledVector(X, rr * 0.8), rr * 0.55, rr * 0.55, 12)]]);
      r.braces.push({ kind: 'jack', m1, m2, p, q: q.clone().sub(H), l1: d * f, l2: d, pole: V(0, 1, 0) });
    };

    if (s) {
      mainHub(wheel, s, white);
      // The swing, off the model: 90.3 degrees about one pin whose outboard end sits 11 degrees higher and 12 degrees
      // further forward; the collar and the wheel turn a quarter turn on the leg in step with it, so the wheel lies flat
      // in its bay, its outer face up. (Here 0.8 degrees less high, which stows the tyre 1.5 cm further out: on the model it
      // touches the inner bay door's hinge.)
      leg.axis.set(0.9579, s * 0.177, -s * 0.2146).normalize();
      leg.retractDeg = 90.31;
      leg.twist = -s * 90 * D2R;
      const inb = V(-s * 0.9579, -0.1909, 0.2146).normalize(), pin = (t: number) => H.clone().addScaledVector(inb, t);

      // --- the head: the yoke with its cap and bands, the outboard bearing's lug, the thick trunnion running inboard
      const lug = new THREE.Shape(([[0.05, -0.605], [0.13, -0.622], [0.163, -0.65], [0.125, -0.7], [0.05, -0.74]] as P2[]).map(([x, y]) => new THREE.Vector2(L(y).x * s + x, y)));
      const lugG = new THREE.ExtrudeGeometry(lug, { depth: 0.07, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).translate(0, 0, L0.z - 0.035);
      onLeg(dark,
        rod(L(-0.6), L(-0.772), 0.072, 0.072, 24), rod(L(-0.592), L(-0.606), 0.066, 0.066, 24), rod(L(-0.7), L(-0.714), 0.077, 0.077, 24), rod(L(-0.756), L(-0.774), 0.078, 0.078, 24),
        s > 0 ? lugG : outward(lugG.scale(-1, 1, 1)),
        rod(pin(0), pin(0.3), 0.053, 0.053, 20), rod(pin(0.085), pin(0.105), 0.061, 0.061, 20), rod(pin(0.16), pin(0.235), 0.06, 0.06, 20), rod(pin(0.285), pin(0.305), 0.057, 0.057, 20),
        // the webs from the yoke to it, and the arm the jack pushes on
        bar(L(-0.63).addScaledVector(inb, 0.04), pin(0.15).add(V(0, 0.045, 0)), 0.03, 0.05, V(0, 0, 1)), bar(L(-0.76).addScaledVector(inb, 0.05), pin(0.15).add(V(0, -0.045, 0)), 0.03, 0.05, V(0, 0, 1)),
        bar(pin(0.13), P(0.991, -0.682, 2.05), 0.05, 0.04, V(0, 1, 0)),
      );
      // --- the cylinder, its foot, the side strut from the trunnion's end, bosses and lugs
      const n = P(0.9, 0, -0.44).normalize(), hub = L(-0.933);
      onLeg(paint,
        rod(L(-0.77), L(-1.172), 0.07, 0.07, 24), rod(L(-1.09), L(-1.168), 0.078, 0.078, 24), rod(L(-0.99), L(-1.0), 0.0725, 0.0725, 24),
        bar(pin(0.285).add(V(0, -0.02, 0)), L(-1.13).add(V(-s * 0.06, 0, 0)), 0.034, 0.055, X), rod(pin(0.285).add(V(0, -0.02, -0.03)), pin(0.285).add(V(0, -0.02, 0.03)), 0.034, 0.034, 14),
        // (what the drag brace holds on to)
        strip(roundBox(0.06, 0.075, 0.09, 0.014).translate(P(1.19, 0, 0).x, -1.1, 2.025)),
        rod(hub.clone().addScaledVector(n, 0.05), hub.clone().addScaledVector(n, 0.083), 0.03, 0.027, 16),
        rod(P(1.222, -1.092, 1.99), P(1.305, -1.1, 2.0), 0.018, 0.018, 12),
      );
      onLeg(steel, rod(hub.clone().addScaledVector(n, 0.08), hub.clone().addScaledVector(n, 0.096), 0.02, 0.02, 6));
      // the wheel-turning linkage: a slim rod down the leg's inner side to a crank at its foot
      onLeg(link,
        rod(P(1.095, -0.79, 2.05), P(1.108, -0.89, 2.045), 0.02, 0.02, 12), rod(P(1.108, -0.88, 2.045), P(1.12, -1.06, 2.03), 0.0095, 0.0095, 10), rod(P(1.107, -0.885, 2.045), P(1.11, -0.91, 2.044), 0.026, 0.026, 14),
        rod(P(1.08, -1.075, 2.03), P(1.17, -1.082, 1.985), 0.013, 0.013, 10), rod(P(1.222, -1.06, 1.975), P(1.222, -1.125, 1.975), 0.02, 0.02, 12),
      );
      {
        const run = [
          pipe([pin(0.2).add(V(0, 0.05, 0.02)), P(0.93, -0.8, 2.13), P(1.0, -0.95, 2.1), P(1.09, -1.07, 2.08), P(1.135, -1.15, 2.07)], 0.0085, 24),
          pipe([pin(0.24).add(V(0, 0.04, 0.03)), P(0.905, -0.83, 2.15), P(0.985, -0.98, 2.12), P(1.08, -1.09, 2.1), P(1.13, -1.16, 2.09)], 0.0075, 24),
          // two more down the cylinder's back, held by its bands
          ...[0, 1].map((i) => pipe([L(-0.74).add(P(0.02 - i * 0.03, 0, 0.09)), L(-0.86).add(P(0.012 - i * 0.026, 0, 0.082)), L(-1.0).add(P(0.012 - i * 0.026, 0, 0.082)), L(-1.12).add(P(0.012 - i * 0.026, 0, 0.09))], 0.0075, 20)),
        ];
        onLeg(hose, ...run.map((h) => h.hose));
        small(onLeg(steel, ...run.map((h) => h.ends)));
        // the bands that hold them, the plate with the leg's data, the valve block low on its inner side, the filler valve
        const tag = plate(L(-0.985), L(-0.84), 0.07, 1.15, P(0.75, 0, 0.66), 8);
        small(onLeg(copper, band(L(-0.77), L(-1.17), 0.14, 0.07, 0.016, P(-0.3, 0, 1)), band(L(-0.77), L(-1.17), 0.62, 0.07, 0.016, P(-0.3, 0, 1))));
        small(onLeg(black, tag.sheet));
        small(onLeg(ink, tag.print));
        const nut = flange(L(-1.168), L(-1.3), 0.0835, 0.006, 14);
        small(onLeg(steel, nut.heads, rod(L(-1.12).add(P(0.055, 0, -0.055)), L(-1.12).add(P(0.085, 0, -0.085)), 0.012, 0.009, 8)));
        onLeg(paint, nut.ring, strip(roundBox(0.045, 0.07, 0.05, 0.008).translate(L(-1.02).x - s * 0.088, -1.02, L0.z + 0.02)), strip(roundBox(0.03, 0.035, 0.065, 0.006).translate(L(-1.09).x - s * 0.09, -1.09, L0.z + 0.03)));
      }
      // --- the collar that turns with the wheel, and its torque links in front
      const onTurn = (m: THREE.Material, ...g: THREE.BufferGeometry[]) => put(g, m, r.turner!, L0);
      onTurn(paint, rod(L(-1.176), L(-1.224), 0.086, 0.086, 28), rod(L(-1.224), L(-1.25), 0.066, 0.062, 24), strip(roundBox(0.13, 0.034, 0.06, 0.008).translate(L(-1.21).x, -1.21, 2.02)));
      onTurn(link, rod(L(-1.193), L(-1.205), 0.0885, 0.0885, 28), rod(P(1.3, -1.165, 2.15), P(1.3, -1.205, 2.15), 0.013, 0.013, 10), bar(P(1.3, -1.19, 2.15), P(1.24, -1.19, 2.115), 0.03, 0.02, V(0, 1, 0)));
      const a = P(1.221, -1.21, 1.991).sub(L0), b = P(1.256, -1.563, 2.012).sub(slid);
      const half = (len: number, w0: number, w1: number) => {
        const o = new THREE.Mesh(scissor(len, w0, w1), paint);
        o.castShadow = o.receiveShadow = true;
        r.turner!.add(o);
        return o;
      };
      r.links = { upper: half(0.196, 0.145, 0.1), lower: half(0.184, 0.1, 0.115), a, b, l1: 0.196, l2: 0.184, pole: V(0, 0, -1) };
      // (a stop and a bright washer at each of the links' ends)
      small(onTurn(steel, ...[-1, 1].map((e) => rod(P(1.221 + e * 0.082, -1.21, 1.991), P(1.221 + e * 0.09, -1.21, 1.991), 0.012, 0.012, 6))));
      // --- the oleo and the white forging down the wheel's inner side
      onOleo(chrome, rod(L(-1.17), L(-1.55), 0.05, 0.05, 30));
      const f = (x: number, y: number, w: number, d: number) => ({ c: P(x, y, 2.1), w, d });
      onOleo(white,
        forging([f(1.253, -1.53, 0.118, 0.118), f(1.247, -1.585, 0.114, 0.128), f(1.238, -1.62, 0.1, 0.148), f(1.226, -1.72, 0.09, 0.136), f(1.22, -1.84, 0.08, 0.122), f(1.224, -1.98, 0.066, 0.098), f(1.23, -2.08, 0.054, 0.074), f(1.232, -2.112, 0.04, 0.056)]),
        forging([f(1.22, -1.832, 0.09, 0.132), f(1.22, -1.852, 0.09, 0.131)]),
        strip(roundBox(0.11, 0.036, 0.06, 0.01).translate(P(1.255, 0, 0).x, -1.563, 2.035)),
        rod(P(1.225, axle.y, axle.z), P(1.37, axle.y, axle.z), 0.04, 0.046, 18),
      );
      // --- the clamp round the forging, its two hoses to the brake
      small(onOleo(copper, forging([f(1.22, -1.829, 0.094, 0.136), f(1.22, -1.855, 0.094, 0.135)]), rod(P(1.2, -1.842, 2.168), P(1.2, -1.842, 2.186), 0.006, 0.006, 6)));
      {
        const lines = [0, 1].map((i) => pipe([P(1.262 - i * 0.03, -1.56, 2.166), P(1.25 - i * 0.03, -1.64, 2.186), P(1.238 - i * 0.03, -1.76, 2.182), P(1.236 - i * 0.03, -1.87, 2.176), P(1.262 - i * 0.02, -1.94 - i * 0.02, 2.206 + i * 0.012), P(1.294, axle.y + 0.085 - i * 0.05, axle.z + 0.145 + i * 0.012)], 0.0075, 28));
        onOleo(hose, ...lines.map((h) => h.hose));
        small(onOleo(steel, ...lines.map((h) => h.ends)));
        onOleo(white, strip(roundBox(0.075, 0.03, 0.03, 0.006).translate(P(1.247, 0, 0).x, -1.55, 2.166)));
        // the leg's own plate, on the forging's inner face
        small(onOleo(black, strip(new THREE.BoxGeometry(0.0015, 0.075, 0.055).translate(P(1.1785, 0, 0).x, -1.735, 2.1))));
        small(onOleo(ink, ...[0, 1, 2, 3, 4].map((i) => strip(new THREE.BoxGeometry(0.0015, 0.005, 0.042 - ((i * 3) % 4) * 0.007).translate(P(1.1775, 0, 0).x, -1.71 - i * 0.0125, 2.1)))));
      }
      // --- the brake in the wheel's inner side: the discs, the carrier with an arm to each of five pistons (open at the top,
      // where the leg comes down), and their pipe; small bolts round the axle
      {
        const b = brake({ c: axle, to: V(-s, 0, 0), x: 0.104, reach: 0.062, pistons: [-90, -18, 54, 126, 198], r: 0.15, q: 0.034, disc: 0.218 });
        onOleo(disc, b.discs);
        onOleo(white, b.cast);
        onOleo(steel, b.caps, b.pipe);
        const nuts = Array.from({ length: 8 }, (_, k) => { const a = (k * 45 + 22) * D2R, y = axle.y + Math.sin(a) * 0.056, z = axle.z + Math.cos(a) * 0.056; return rod(P(1.309, y, z), P(1.302, y, z), 0.0065, 0.0065, 6); });
        small(onOleo(steel, ...nuts));
      }

      // --- the drag brace from the bay's front: two channels, a big pin at the knee, folding up and back beside the leg
      const p = P(0.96, -0.547, 1.475), k = P(1.101, -0.91, 1.788), q = P(1.183, -1.1, 1.984);
      const m1 = member(p, k, [paint, [channel(p, k, 0.075, 0.07, 0.055, 5, X)]], [link, [rod(k.clone().addScaledVector(X, -0.05), k.clone().addScaledVector(X, 0.05), 0.033, 0.033, 18)]], [steel, [rod(k.clone().addScaledVector(X, -0.06), k.clone().addScaledVector(X, 0.06), 0.02, 0.02, 14)]]);
      fold(p, k, q, V(s * 0.12, 0.3, 1), m1, member(k, q, [paint, [channel(k, q, 0.055, 0.042, 0.045, 3, X)]]));
      // --- the jack that pulls it up
      jack(P(0.823, -0.54, 1.472), P(0.991, -0.682, 2.044), 0.64, 0.038);
    } else {
      noseHub(wheel, white, steel);
      // the model's swing: straight forward about a level pin, the wheel straight
      leg.axis.set(1, 0, 0);
      leg.retractDeg = 99.1;
      leg.twist = 0;
      const z = H.z;
      const both = (f: (e: number) => THREE.BufferGeometry[]) => [...f(-1), ...f(1)];
      // --- the trunnion's two stubs, the plates that carry them, the cylinder with its bands
      onLeg(dark, ...both((e) => [rod(V(e * 0.05, H.y, z), V(e * 0.138, H.y, z), 0.044, 0.044, 20), rod(V(e * 0.132, H.y, z), V(e * 0.142, H.y, z), 0.048, 0.048, 20)]));
      onLeg(paint,
        rod(V(0, -0.41, z), V(0, -1.405, z), 0.057, 0.057, 24), rod(V(0, -1.15, z), V(0, -1.405, z), 0.062, 0.062, 24),
        ...[-0.8, -0.985].map((y) => rod(V(0, y, z), V(0, y - 0.02, z), 0.0625, 0.0625, 24)), rod(V(0, -1.125, z), V(0, -1.16, z), 0.068, 0.068, 24),
        ...both((e) => [bar(V(e * 0.108, H.y, z), V(e * 0.052, -0.79, z), 0.026, 0.075, X)]),
        // the bracket ahead of the leg, and the steering motor's body hanging in it
        bar(V(0, -0.5, z - 0.04), V(0, -0.545, z - 0.235), 0.075, 0.09, X), bar(V(0, -0.62, z - 0.04), V(0, -0.56, z - 0.2), 0.045, 0.04, X),
        rod(V(0, -0.47, z - 0.227), V(0, -0.655, z - 0.227), 0.042, 0.042, 20), rod(V(0, -0.655, z - 0.227), V(0, -0.72, z - 0.227), 0.027, 0.027, 16),
      );
      onLeg(dark,
        rod(V(0, -0.4, z - 0.227), V(0, -0.48, z - 0.227), 0.046, 0.046, 20), strip(roundBox(0.17, 0.165, 0.11, 0.012).translate(0, -0.39, z - 0.125)), strip(roundBox(0.09, 0.05, 0.1, 0.01).translate(0.01, -0.33, z - 0.2)),
        rod(V(-0.03, -0.425, z - 0.24), V(-0.03, -0.425, z - 0.33), 0.018, 0.018, 12), bar(V(-0.03, -0.425, z - 0.325), V(-0.03, -0.48, z - 0.335), 0.022, 0.022, X), rod(V(-0.03, -0.48, z - 0.335), V(-0.03, -0.475, z - 0.24), 0.011, 0.011, 10),
      );
      // the wiring down its front, the tow rings either side of the clamp
      {
        const run = [
          pipe([V(0.03, -0.34, z - 0.24), V(0.05, -0.46, z - 0.27), V(0.035, -0.62, z - 0.16), V(0.02, -0.78, z - 0.068), V(0.015, -1.0, z - 0.07), V(0.02, -1.25, z - 0.075), V(0.01, -1.34, z - 0.09)], 0.007, 40),
          pipe([V(-0.01, -0.36, z - 0.27), V(-0.02, -0.5, z - 0.28), V(0, -0.64, z - 0.15), V(-0.005, -0.8, z - 0.066), V(-0.008, -1.0, z - 0.069), V(-0.01, -1.15, z - 0.09)], 0.006, 40),
          pipe([V(0.03, -0.6, z + 0.066), V(0.026, -0.8, z + 0.07), V(0.026, -1.0, z + 0.071), V(0.03, -1.2, z + 0.078), V(0.036, -1.36, z + 0.074)], 0.0065, 30),
        ];
        onLeg(hose, ...run.map((h) => h.hose));
        small(onLeg(steel, ...run.map((h) => h.ends)));
        // the bands, the data plate on its left, the gland nut at its foot
        const top = V(0, -0.5, z), foot = V(0, -1.4, z), tag = plate(V(0, -0.96, z), V(0, -0.82, z), 0.057, 1.2, V(-1, 0, 0.3), 8), nut = flange(V(0, -1.405, z), V(0, -2, z), 0.066, 0.016, 12);
        small(onLeg(copper, band(top, foot, 0.3, 0.057, 0.014, V(1, 0, 0.4)), band(top, foot, 0.58, 0.057, 0.014, V(1, 0, 0.4)), band(top, foot, 0.86, 0.062, 0.014, V(1, 0, 0.4))));
        small(onLeg(black, tag.sheet));
        small(onLeg(ink, tag.print));
        small(onLeg(steel, nut.heads));
        onLeg(paint, nut.ring);
      }
      onLeg(link, ...both((e) => [strip(new THREE.TorusGeometry(0.026, 0.009, 8, 20).rotateY(Math.PI / 2).translate(e * 0.076, -1.175, z - 0.01)), rod(V(e * 0.055, -1.135, z - 0.01), V(e * 0.092, -1.135, z - 0.01), 0.013, 0.013, 12)]));
      // the big landing light at the cylinder's foot, tipped a little down
      const big = lamp(V(0, -1.385, z - 0.165), V(0, -0.2, -1), 0.105, 0.085);
      onLeg(can, big.can, bar(V(0, -1.33, z - 0.05), V(0, -1.375, z - 0.12), 0.05, 0.03, X));
      onLeg(pm.lens, big.glass);

      // --- the oleo, the collar at its foot with the towing lug, the one arm down the wheel's left side
      onOleo(chrome, rod(V(0, -1.33, z), V(0, -1.83, z), 0.041, 0.041, 24));
      const ax = -(NOSE_W / 2 + 0.048);
      onOleo(white,
        rod(V(0, -1.82, z), V(0, -1.885, z), 0.05, 0.05, 24), rod(V(0, -1.885, z), V(0, -1.9, z), 0.05, 0.036, 24),
        tube([V(0.005, -1.878, z), V(-0.05, -1.888, z + 0.002), V(ax * 0.93, -1.95, z + 0.012), V(ax - 0.008, -2.06, z + 0.04), V(ax - 0.004, -2.15, z + 0.062), V(ax, axle.y + 0.005, axle.z)], 0.031, 14, 30),
        rod(V(ax - 0.034, axle.y, axle.z), V(ax + 0.034, axle.y, axle.z), 0.036, 0.036, 18), rod(V(ax, axle.y, axle.z), V(-0.02, axle.y, axle.z), 0.024, 0.024, 12),
      );
      // (the stub that reaches forward and down from the collar, with the bolt through its end: on every photograph of the jet)
      {
        const a = V(0, -1.855, z - 0.03), b = V(0, -1.955, z - 0.235), on = (k: number) => along(a, b, k);
        onOleo(white, rod(on(0), on(0.7), 0.03, 0.032, 20), rod(on(0.62), on(0.95), 0.037, 0.037, 22), rod(on(0.95), on(1), 0.037, 0.028, 22), ...both((e) => [bar(V(e * 0.024, -1.86, z - 0.02), on(0.4).add(V(e * 0.024, 0.02, 0)), 0.03, 0.01, V(0, 1, 0))]));
        small(onOleo(steel, rod(on(0.78).add(V(-0.045, 0, 0)), on(0.78).add(V(0.045, 0, 0)), 0.011, 0.011, 6), rod(on(1), on(1.03), 0.014, 0.014, 6), band(V(0, -1.82, z), V(0, -1.885, z), 0.5, 0.05, 0.014, V(0.6, 0, 1))));
      }
      onOleo(link, rod(V(ax - 0.044, axle.y, axle.z), V(ax - 0.03, axle.y, axle.z), 0.018, 0.018, 6));

      // --- the drag brace up to the bay's roof ahead: a bright tube in its housing, then a flat girder with the taxi
      // light on it; it breaks at the knee, held there by two links from the leg's head with their springs
      const p = V(0, -0.012, -4.6), k = V(0, -0.775, -3.905), q = V(0, -1.234, -3.505), up = k.clone().sub(p).normalize();
      const m1 = member(p, k,
        [chrome, [rod(along(p, k, 0.02), along(p, k, 0.7), 0.021, 0.021, 18)]],
        [paint, [rod(along(p, k, 0.62), along(p, k, 0.82), 0.029, 0.029, 18), bar(along(p, k, 0.8), k.clone().addScaledVector(up, 0.02), 0.075, 0.055, X), rod(V(-0.05, p.y, p.z), V(0.05, p.y, p.z), 0.024, 0.024, 14)]],
        [steel, [rod(V(-0.05, k.y, k.z), V(0.05, k.y, k.z), 0.02, 0.02, 14)]]);
      const taxi = lamp(V(0, -1.205, -3.685), V(0, -0.12, -1), 0.062, 0.07);
      const m2 = member(k, q, [paint, [channel(k, q, 0.066, 0.05, 0.048, 6, X), bar(V(0, -1.13, -3.6), V(0, -1.19, -3.64), 0.04, 0.02, X)]], [can, [taxi.can]], [pm.lens, [taxi.glass]]);
      fold(p, k, q, V(0, 0.67, 0.74), m1, m2);
      const A = V(0, -0.509, -3.46), M = V(0, -0.676, -3.697);
      const loop = (e: number) => tube([M.clone().add(V(e * 0.03, 0.01, 0.02)), M.clone().add(V(e * 0.034, 0.07, 0.035)), M.clone().add(V(e * 0.034, 0.085, -0.01)), M.clone().add(V(e * 0.034, 0.04, -0.045)), M.clone().add(V(e * 0.03, 0, -0.02))], 0.0055, 6, 24);
      const l1 = member(A, M, [link, [bar(A, M, 0.05, 0.022, X), rod(V(-0.04, M.y, M.z), V(0.04, M.y, M.z), 0.017, 0.017, 14)]], [chrome, both((e) => [loop(e)])]);
      const l2 = member(M, k, [link, [bar(M, k, 0.045, 0.026, X)]]);
      r.locks = [{ m1: l1, m2: l2, a: A.clone().sub(H), l1: A.distanceTo(M), l2: M.distanceTo(k) + 0.0005, pole: V(0, 0.4, 1).normalize() }];
      // --- the jack from the bay's roof behind it. GUESS: its top, 14 cm ahead of the model's, which is behind our bay
      jack(V(0.089, -0.015, -3.275), V(0.089, -0.49, -3.522), 0.6, 0.034);
    }
  }
}
