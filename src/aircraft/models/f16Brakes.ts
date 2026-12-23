// The F-16's speedbrakes: either side of the nozzle the shelf ends in a thick root, and behind it two hollow
// wedges split open like a clamshell. One jack between each pair pulls a fork forward, and the fork's two links push the
// petals apart.
//
// Shape, openings and movement read by eye off pictures of War Thunder's F-16C Block 50 (no mesh of it is used)
// and checked on photographs of real jets: "Royal Military Museum Brussels 2007 122" and "123" (an F-16A, whose
// brakes look the same) and "Speicher council visit Saber Nation (5095051)" (Wikimedia Commons).
import * as THREE from 'three';
import { AirframeVisual, BrakeLink } from './visual';
import { P2, loftProfile, stations, mergeStations, join, stamp, strip, lathe, rod, roundBox, sstep } from './kit';

// Everything below is built for the right-hand pair in its own frame: x outboard, y up, z aft of the hinge,
// the plane between the petals at y 0. Then it is tilted like the tailplane beside it and put in place.
const TILT = (10 * Math.PI) / 180;
// (how far back: the trailing edge 3.32 m behind the wing's, as ruled on a photograph taken from straight above, "Indonesian Air
// Force F-16AM, 30 Years Peace Bimasena I, Top view", Wikimedia Commons, to within 5 cm, and as on War Thunder's model)
const AT = new THREE.Vector3(0.88, 0.041, 5.53);
/** half the petals' width */
const W = 0.18;
/** the petals' front and back ends, aft of the hinge */
const FRONT = 0.064, BACK = 0.945;
/** the hinge line's height off the middle */
const HINGE_Y = 0.041;
/** how far a petal's outer face stands off the middle: a straight wedge to a thin trailing edge */
const face = (z: number) => 0.098 - ((z - FRONT) / (BACK - FRONT)) * 0.092;
const OPEN = 60;
/** with the gear down they stop short, or the lower ones come very near the runway (the real jet's limit) */
const OPEN_GEAR = 43;

/** the jack: across, its fork's two pins off the middle, where a link holds its petal (shut), and the link's length */
const JACK_X = 0.04, PIN_Y = 0.03, HOLD = [0.0514, 0.1406] as const, LINK = 0.238;

/** mirrored left to right, or top to bottom (winding fixed; kit's mirror() does that for indexed geometry only) */
function reflect(src: THREE.BufferGeometry, x: 1 | -1, y: 1 | -1): THREE.BufferGeometry {
  const g = src.index ? src.toNonIndexed() : src.clone();
  g.scale(x, y, 1);
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const n = a.itemSize, d = a.array;
    for (let i = 0; i < a.count; i += 3) for (let c = 0; c < n; c++) [d[(i + 1) * n + c], d[(i + 2) * n + c]] = [d[(i + 2) * n + c], d[(i + 1) * n + c]];
  }
  return g;
}
/** flat facets, so the sharp corners of sheet metal stay sharp */
function flat(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g;
  f.computeVertexNormals();
  return f;
}
/** a straight-sided solid along z: its left and right side and its bottom and top at z */
function bar(z0: number, z1: number, n: number, at: (z: number) => [number, number, number, number]): THREE.BufferGeometry {
  return flat(loftProfile({
    stations: stations(z0, z1, n),
    profile: (z) => { const [a, b, c, d] = at(z); return [[a, c], [b, c], [b, d], [a, d]] as P2[]; },
    sub: 1, full: true, capStart: true, capEnd: true,
  }));
}

/** the upper petal's shell: the outer face with its rounded edges, and the two side walls */
function shell(): THREE.BufferGeometry {
  return flat(loftProfile({
    stations: mergeStations(stations(FRONT, BACK, 10), [0.09]),
    profile: (z) => {
      const h = face(z), t = Math.min(0.006, h * 0.35), ro = Math.min(0.005, h * 0.4), ri = Math.min(0.036, h * 0.55), b = 0.002;
      const out: P2[] = [[W, b], [W, h - ro], [W - ro * 0.3, h - ro * 0.3], [W - ro, h], [-W + ri, h], [-W + ri * 0.5, h - ri * 0.134], [-W + ri * 0.134, h - ri * 0.5], [-W, h - ri], [-W, b]];
      const back: P2[] = [[-W + t, b], [-W + t, h - ri], [-W + ri * 0.134 + t * 0.87, h - ri * 0.5 - t * 0.3], [-W + ri * 0.5 + t * 0.3, h - ri * 0.134 - t * 0.87], [-W + ri, h - t], [W - ro, h - t], [W - ro * 0.3 - t * 0.7, h - ro * 0.3 - t * 0.7], [W - t, h - ro], [W - t, b]];
      return [...out, ...back];
    },
    sub: 1, full: true,
  }));
}

/** the long blister under each pair, over the hinge: the part of it from z0 to z1 (drawn on the upper side; the lower petal's is
 * its mirror image). Place and size off War Thunder's model */
function blister(z0: number, z1: number): THREE.BufferGeometry {
  const A = -0.49, B = 0.38;
  return loftProfile({
    stations: stations(Math.max(z0, A + 0.002), Math.min(z1, B - 0.002), 9),
    profile: (z) => {
      const u = (2 * z - A - B) / (B - A), r = Math.sqrt(Math.max(0, 1 - u * u)), h = z > FRONT ? face(z) : 0.092;
      return Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * Math.PI * 2; return [0.062 + Math.cos(a) * 0.072 * r, h - 0.012 + Math.sin(a) * 0.108 * r] as P2; });
    },
    sub: 1, full: true, capStart: true, capEnd: true,
  });
}

/** the inner frame's outline with its openings, seen from inside the brake; x outboard, y aft */
function framePlate(holes: boolean): THREE.Shape {
  const s = new THREE.Shape();
  const x1 = W - 0.004, x0 = -W + 0.004, a = FRONT + 0.004, b = 0.538;
  // (open at the hinge for the jack's pocket; the corner beside the nozzle is cut away)
  const p0 = JACK_X - 0.057, p1 = JACK_X + 0.057, pe = 0.39;
  s.moveTo(x1, a);
  s.lineTo(x1, b);
  s.lineTo(x0, b);
  if (holes) {
    s.lineTo(x0, 0.235);
    s.lineTo(x0 + 0.012, 0.222);
    s.lineTo(-0.085, 0.088);
    s.lineTo(-0.078, a);
  } else s.lineTo(x0, a);
  s.lineTo(p0, a);
  s.lineTo(p0, pe);
  s.lineTo(p1, pe);
  s.lineTo(p1, a);
  s.closePath();
  if (holes) {
    const round = (x: number, y: number, r: number) => s.holes.push(new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, true));
    round(0.025, 0.463, 0.033);
    round(-0.128, 0.472, 0.032);
    round(-0.126, 0.3, 0.037);
    round(0.143, 0.285, 0.02);
    round(0.142, 0.212, 0.02);
    // the two longer ones along the outer edge
    const drop = (x: number, y0: number, r0: number, y1: number, r1: number) => {
      const h = new THREE.Path();
      h.absarc(x, y1, r1, Math.PI, 0, true);
      h.absarc(x + r0 - r1, y0, r0, 0, -Math.PI, true);
      h.closePath();
      s.holes.push(h);
    };
    drop(0.139, 0.135, 0.012, 0.152, 0.02);
    drop(0.142, 0.41, 0.01, 0.48, 0.021);
  }
  return s;
}
/** a flat sheet of that outline, t thick, its near face y off the middle */
function sheet(s: THREE.Shape, y: number, t: number): THREE.BufferGeometry {
  // (the shape's y becomes z)
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, curveSegments: 10 });
  return flat(g.rotateX(Math.PI / 2).translate(0, y + t, 0));
}

/** what shows only when the brake is open, upper petal: the light frame, the skin's inside in the bays, and the dark depth behind the holes */
function insides(): { frame: THREE.BufferGeometry; bays: THREE.BufferGeometry; deep: THREE.BufferGeometry } {
  const top = (z: number) => face(z) - 0.005;
  const p0 = JACK_X - 0.057, p1 = JACK_X + 0.057;
  const frame = [
    sheet(framePlate(true), 0.004, 0.006),
    // walls round the jack's pocket and across the frame's end, down to the skin
    bar(FRONT + 0.004, 0.393, 4, (z) => [p1, p1 + 0.004, 0.005, top(z)]),
    bar(FRONT + 0.004, 0.393, 4, (z) => [p0 - 0.004, p0, 0.005, top(z)]),
    bar(0.39, 0.394, 2, (z) => [p0, p1, 0.005, top(z)]),
    bar(0.534, 0.538, 2, (z) => [-W + 0.006, W - 0.006, 0.005, top(z)]),
    // two ribs and the outer wall's flange run on to the trailing edge, each thinning to nothing
    ...[[0.074, 0.03], [-0.064, -0.118]].map(([a, b]) => bar(0.53, 0.925, 8, (z) => {
      const k = (z - 0.53) / 0.395, c = a + (b - a) * k, w = 0.003 + 0.018 * (1 - k) ** 2 + 0.004 * (1 - k);
      return [c - w, c + w, 0.004, Math.max(0.0045, top(z))];
    })),
    bar(0.53, 0.86, 6, (z) => [W - 0.008 - 0.034 * (1 - (z - 0.53) / 0.33) ** 2, W - 0.004, 0.004, Math.max(0.0045, top(z))]),
    // hinge lugs, and the lugs that hold the jack's link
    ...[-0.11, 0.135].map((x) => roundBox(0.03, 0.026, 0.09, 0.008).translate(x, HINGE_Y, 0.035)),
    ...[-0.044, 0.044].map((x) => roundBox(0.012, 0.045, 0.06, 0.005).translate(JACK_X + x, HOLD[0], HOLD[1])),
  ];
  const bays = [
    bar(0.09, 0.39, 4, (z) => [p0, p1, top(z) - 0.004, top(z) - 0.002]),
    bar(0.538, 0.93, 6, (z) => [-W + 0.007, W - 0.007, Math.max(0.003, top(z) - 0.004), Math.max(0.0035, top(z) - 0.002)]),
  ];
  return { frame: join(frame.map(strip)), bays: join(bays.map(strip)), deep: strip(sheet(framePlate(false), 0.022, 0.001)) };
}

/** one link: two rails and a web with two holes, from the fork's pin (the origin) forward to the petal */
function link(): THREE.BufferGeometry {
  const web = new THREE.Shape();
  web.moveTo(-0.03, 0.03); web.lineTo(0.03, 0.03); web.lineTo(0.03, 0.2); web.lineTo(-0.03, 0.2); web.closePath();
  for (const y of [0.085, 0.145]) web.holes.push(new THREE.Path().absellipse(0, y, 0.021, 0.019, 0, Math.PI * 2, true));
  const eye = (x: number, z: number, r: number) => new THREE.CylinderGeometry(r, r, 0.011, 18).rotateZ(Math.PI / 2).translate(x, 0, z);
  return join([
    flat(new THREE.ExtrudeGeometry(web, { depth: 0.005, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, -0.0025, 0)),
    ...[-0.033, 0.033].flatMap((x) => [roundBox(0.009, 0.024, LINK, 0.003).translate(x, 0, -LINK / 2), eye(x, 0, 0.019), eye(x, -LINK, 0.017)]),
    rod(new THREE.Vector3(-0.042, 0, 0), new THREE.Vector3(0.042, 0, 0), 0.008),
    rod(new THREE.Vector3(-0.048, 0, -LINK), new THREE.Vector3(0.048, 0, -LINK), 0.008),
  ].map(strip));
}

/** The four petals with their roots, jacks and links. `paint` is the jet's own; sets v.speedbrake and v.splitBrake. */
export function buildBrakes16(v: AirframeVisual, paint: THREE.Material, inner: THREE.Material): void {
  const deepMat = new THREE.MeshStandardMaterial({ color: 0x44494b, roughness: 0.8, metalness: 0.1 });
  const bayMat = new THREE.MeshStandardMaterial({ color: 0x6b7072, roughness: 0.75, metalness: 0.1 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8f9392, roughness: 0.55, metalness: 0.4 });
  const show: THREE.Object3D[] = [];
  const petals: { pivot: THREE.Object3D; axis: THREE.Vector3 }[] = [];
  const links: BrakeLink[] = [];
  // (with the round cap over the hinge's outer end)
  const cap = new THREE.CylinderGeometry(0.015, 0.016, 0.004, 18).rotateZ(-Math.PI / 2).translate(W + 0.001, 0.06, 0.105);
  const up = { shell: join([shell(), cap].map(strip)), ...insides() };
  for (const s of [-1, 1] as const) {
    const put = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
      const r = g.clone().rotateZ(-TILT).translate(AT.x, AT.y, AT.z);
      return s > 0 ? r : reflect(r, -1, 1);
    };
    const pos = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 0, 1), -TILT).add(AT).multiply(new THREE.Vector3(s, 1, 1));
    // the root: it carries the shelf straight on (flush with its cut end) down to the petals' own depth, and ends in a hollow rim
    const root = loftProfile({
      stations: mergeStations(stations(-0.21, FRONT - 0.0004, 7), [-0.0002]),
      profile: (z) => {
        const k = sstep(-0.21, 0.02, z), h = 0.097, w = W - 0.002, m = (a: number, b: number) => a + (b - a) * k;
        // (the shelf's corners as they lie in this tilted frame, then the petals')
        const il = -w, ol = m(0.2, w), oh = m(0.188, w), lo = m(-0.112, -h), li = m(-0.13, -h), hi = m(0.1105, h);
        return [[il, li + 0.02], [il + 0.02, li], [ol - 0.005, lo], [ol, lo + 0.005], [oh, hi - 0.005], [oh - 0.005, hi], [il + 0.03, hi], [il, hi - 0.03]] as P2[];
      },
      sub: 1, full: true, capStart: true, capEnd: true,
    });
    v.addMesh(stamp(put(join([flat(root), flat(reflect(blister(-1, FRONT - 0.001), 1, -1))]))), paint);
    // its open end: dark inside, the jack's barrel coming out of it, and the cup beside that
    const hollow = v.addMesh(strip(put(roundBox(2 * W - 0.022, 0.17, 0.004, 0.0018).translate(0, 0, FRONT - 0.0015))), deepMat);
    const still = v.addMesh(join([
      lathe([[0.001, 0.05], [0.066, 0.055], [0.07, 0.1], [0.062, 0.135], [0.036, 0.195], [0.032, 0.215], [0.018, 0.215]], 24).translate(JACK_X, 0, 0),
      lathe([[0.001, 0.058], [0.03, 0.06], [0.05, 0.075], [0.062, 0.115], [0.067, 0.115], [0.068, 0.05]], 24).scale(0.85, 1, 1).translate(-0.085, 0, 0),
    ].map((g) => strip(put(g)))), steel);
    const { shell: sh, frame, bays, deep } = up;
    for (const o of [hollow, still]) { o.userData.detail = true; o.visible = false; show.push(o); }
    const arms: BrakeLink['arms'] = [];
    for (const k of [1, -1] as const) {
      const turn = (g: THREE.BufferGeometry) => put(k > 0 ? g : reflect(g, 1, -1));
      const hinge = pos(0, k * HINGE_Y, 0);
      const axis = new THREE.Vector3(-k * Math.cos(TILT), k * s * Math.sin(TILT), 0);
      const p = v.addSurface(stamp(turn(k > 0 ? sh : join([sh, flat(blister(FRONT + 0.001, 1))]))), paint, hinge, axis, 'rudder', 0, 0);
      v.surfaces.splice(v.surfaces.indexOf(p), 1);
      petals.push({ pivot: p.pivot, axis });
      for (const [g, m] of [[frame, inner], [bays, bayMat], [deep, deepMat]] as const) {
        const o = v.addMesh(strip(turn(g)).translate(-hinge.x, -hinge.y, -hinge.z), m, p.pivot);
        o.userData.detail = true;
        o.visible = false;
        show.push(o);
      }
      // (built round the pin, pointing forward)
      const a = link().rotateZ(-TILT);
      const o = v.addMesh(strip(s > 0 ? a : reflect(a, -1, 1)), steel);
      o.userData.detail = true;
      o.visible = false;
      show.push(o);
      const pin = pos(JACK_X, k * PIN_Y, 0);
      arms.push({ o, petal: petals.length - 1, at: pos(JACK_X, k * HOLD[0], HOLD[1]).sub(hinge), pin, out: new THREE.Vector3(k * s * Math.sin(TILT), k * Math.cos(TILT), 0), len: LINK });
    }
    // the fork, with the jack's bright rod running into the barrel; its pins at the hinge's z, from where it slides aft
    const block = join([
      roundBox(0.068, 0.12, 0.052, 0.01).translate(0, 0, 0.006),
      ...[-0.046, 0.046].flatMap((x) => [-PIN_Y, PIN_Y].map((y) => new THREE.CylinderGeometry(0.02, 0.02, 0.012, 18).rotateZ(Math.PI / 2).translate(x, y, 0))),
      rod(new THREE.Vector3(0, 0, -0.02), new THREE.Vector3(0, 0, -0.3), 0.017),
    ].map(strip)).translate(JACK_X, 0, 0);
    const fork = v.addMesh(strip(put(block)), steel);
    fork.userData.detail = true;
    fork.visible = false;
    show.push(fork);
    links.push({ fork, arms });
  }
  v.speedbrake = { ...petals[0], maxDeg: OPEN, more: petals.slice(1), show };
  v.splitBrake = { gearDeg: OPEN_GEAR, links };
}
