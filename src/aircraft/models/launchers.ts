// The missile launchers and the pylons of racks.ts, drawn from photographs of the real ones, each in its own frame.
//
// A launcher is drawn over a missile whose centre is the origin (nose to -z): its rail faces down onto the missile's
// back, `r` is the missile's radius, `zc` the middle of the launcher along the missile. The body parts come out
// without a colour (racks.ts paints them in the jet's own); the small fittings are painted here and keep their colour.

import * as THREE from 'three';
import { colorize, loftProfile, roundBox, rod, stations, P2 } from './kit';

type Geo = THREE.BufferGeometry;
type V3 = THREE.Vector3;
const v3 = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);

/** a part that already has its colour: racks.ts leaves it alone */
export const own = (g: Geo, c: THREE.Color): Geo => {
  colorize(g, (_p, o) => o.copy(c));
  g.userData.own = true;
  return g;
};

/** the colours of a part's fittings, from the part's own: its seams and bolts, its open holes, bare metal, the rail, a label plate */
export interface Hues { seam: THREE.Color; hole: THREE.Color; metal: THREE.Color; rail: THREE.Color; plate: THREE.Color }
export const hues = (c: THREE.Color): Hues => ({
  seam: c.clone().multiplyScalar(0.62), hole: new THREE.Color('#1c1f22'), metal: new THREE.Color('#7f8588'),
  rail: c.clone().lerp(new THREE.Color('#3f4447'), 0.72), plate: c.clone().lerp(new THREE.Color('#ffffff'), 0.5),
});

/** a small box with one bevel, exactly w x h x d */
export const box = (w: number, h: number, d: number, r = 0.004): Geo => roundBox(Math.max(0.002, w - 1.8 * r), Math.max(0.002, h - 1.8 * r), d, r, 1);

/** a line through a few measured points [z, y], held flat past its ends */
export const along = (t: readonly (readonly number[])[]) => (z: number): number => {
  if (z <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (z <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (z - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
  return t[t.length - 1][1];
};

/** every z where a table has a point, and a few between, from a to b */
const steps = (a: number, b: number, n: number, ...ts: (readonly (readonly number[])[])[]): number[] =>
  [...new Set([...stations(a, b, n), ...ts.flatMap((t) => t.map((p) => p[0]))].map((q) => +q.toFixed(4)))].filter((q) => q >= a && q <= b).sort((p, q) => p - q).filter((q, i, l) => !i || q - l[i - 1] > 0.0015);

/** a long body from its side view (upper and lower edge, half width; [z, y] / [z, x] from its front end), its corners cut by `c`; `taper`: how much narrower the top is than the foot */
export interface Spar { len: number; top: P2[]; bot: P2[]; half: P2[]; c: number; taper?: number }
export function spar(s: Spar): Geo {
  const top = along(s.top), bot = along(s.bot), half = along(s.half), k = s.taper ?? 1;
  return loftProfile({
    stations: steps(0, s.len, 8, s.top, s.bot, s.half),
    profile: (q) => {
      const y0 = bot(q), y1 = Math.max(y0 + 0.004, top(q)), w = half(q), c = Math.min(s.c, w * 0.45, (y1 - y0) * 0.4), at = (y: number) => w * (1 + ((k - 1) * (y - y0)) / (y1 - y0));
      return [[0, y0], [w - c, y0], [at(y0 + c), y0 + c], [at(y1 - c), y1 - c], [at(y1) - c, y1], [0, y1]] as P2[];
    },
    sub: 1,
    capStart: true,
    capEnd: true,
  });
}

/** a flat disc on a flank (x = s * at, facing s) */
const disc = (s: number, at: number, y: number, z: number, r: number, n = 8): Geo => new THREE.CircleGeometry(r, n).rotateY((s * Math.PI) / 2).translate(s * at, y, z);
/** a thin plate lying on a flank */
const plate = (s: number, at: number, y: number, z: number, h: number, l: number, t = 0.003): Geo => new THREE.BoxGeometry(t, h, l).translate(s * at, y, z);

export type UsKind = '127' | '128' | '129';
const US: Record<UsKind, Spar> = {
  // (the LAU-127E/A under a Super Hornet's pylon, Iwakuni 2016: 2.87 m long, 0.15 deep, its nose cut down to a low point over the
  // first 0.3 m, its last 0.42 m a little shallower)
  '127': { len: 2.87, top: [[0, 0.05], [0.02, 0.066], [0.3, 0.15], [2.445, 0.15], [2.45, 0.143], [2.87, 0.143]], bot: [[0, 0.03], [0.035, 0.004], [0.06, 0]], half: [[0, 0.012], [0.05, 0.03], [0.27, 0.052], [2.87, 0.052]], c: 0.012 },
  // (the LAU-129 under an F-16's wing, Turku 2015 and Tour de Sky 2014: the same rail with a round nose and a plain square end)
  '129': { len: 2.88, top: [[0, 0.055], [0.015, 0.078], [0.06, 0.102], [0.14, 0.122], [0.26, 0.138], [0.36, 0.142], [2.88, 0.142]], bot: [[0, 0.048], [0.015, 0.026], [0.05, 0.008], [0.1, 0]], half: [[0, 0.008], [0.015, 0.022], [0.06, 0.038], [0.16, 0.05], [0.3, 0.054], [2.88, 0.054]], c: 0.012 },
  // (the LAU-128 on an F-15's pylon: lying on its side, 2.61 m long, 0.135 from rail to back and 0.118 high, the back of its nose
  // rounded off; an F-15QA straight from below and an F-15EX from straight ahead, 2025; drawn here at 2.95, see LONG)
  '128': { len: 2.95, top: [[0, 0.03], [0.012, 0.055], [0.045, 0.082], [0.1, 0.106], [0.18, 0.126], [0.28, 0.135], [2.95, 0.135]], bot: [[0, 0.014], [0.012, 0.005], [0.04, 0]], half: [[0, 0.02], [0.012, 0.034], [0.05, 0.048], [0.12, 0.059], [2.95, 0.059]], c: 0.016 },
};
/** how long each launcher is */
const LONG: Record<UsKind, number> = { '127': 2.87, '128': 2.61, '129': 2.88 };
/** the air between a missile's back and its rail: the hooks stand in it */
export const RAIL_GAP = 0.022;

/**
 * A US rail launcher (LAU-127 / 128 / 129). `h` and `w` stretch its depth and width, `len` its length. Returns its top height.
 * The dark rail along its foot, the three hooks between rail and missile, the bolts under its upper edge, the screws round the
 * detent and the two label plates are where the photographs have them.
 */
export function usRail(parts: Geo[], kind: UsKind, r: number, zc: number, c: THREE.Color, o: { h?: number; w?: number; len?: number; hooks?: number[] } = {}): number {
  const S = US[kind], H = S.top[S.top.length - 1][1], full = S.top.reduce((m, p) => Math.max(m, p[1]), 0), ky = (o.h ?? full) / full, kx = (o.w ?? 2 * S.half[S.half.length - 1][1]) / (2 * S.half[S.half.length - 1][1]), L = o.len ?? LONG[kind], kz = L / S.len;
  const y0 = r + RAIL_GAP, z0 = zc - L / 2, hue = hues(c), y = (t: number) => y0 + t * ky, z = (t: number) => z0 + t * kz, w = S.half[S.half.length - 1][1] * kx;
  parts.push(spar(S).scale(kx, ky, kz).translate(0, y0, z0));
  // the rail: two dark lips and the groove the hooks run in
  for (const s of [-1, 1]) parts.push(own(box(0.014, 0.02, L * 0.9, 0.003).translate(s * 0.026, y0 - 0.004, z(S.len * 0.54)), hue.rail));
  parts.push(own(box(0.04, 0.004, L * 0.9, 0.001).translate(0, y0 - 0.001, z(S.len * 0.54)), hue.hole));
  for (const f of o.hooks ?? [-0.82, 0.18, 0.72]) parts.push(own(box(0.03, RAIL_GAP + 0.014, 0.075, 0.004).translate(0, y0 - RAIL_GAP / 2, f + zc), hue.metal));
  for (const s of [-1, 1]) {
    const e = w + 0.0015, bolts: Geo[] = [], holes: Geo[] = [];
    for (let i = 0; i < 20; i++) bolts.push(disc(s, e, y(full * 0.84), z(0.42 + i * 0.123), 0.0065, 6));
    for (const q of [0.42, 2.44]) bolts.push(plate(s, e - 0.001, y(H * 0.5), z(q), full * ky * 0.8, 0.005));
    for (const [q, t] of [[0.5, 0.74], [0.62, 0.55], [0.68, 0.36], [0.82, 0.62], [0.95, 0.45], [1.02, 0.45], [2.3, 0.5]]) holes.push(disc(s, e + 0.0005, y(full * t), z(q), 0.011, 10));
    for (const g of bolts) parts.push(own(g, hue.seam));
    for (const g of holes) parts.push(own(g, hue.hole));
    // the detent's box behind the nose; the label plates
    parts.push(own(plate(s, e - 0.002, y(full * 0.42), z(0.4), 0.026, 0.11, 0.008), hue.rail));
    parts.push(own(plate(s, e, y(full * 0.55), z(1.5), 0.045, 0.075), hue.plate), own(plate(s, e, y(full * 0.6), z(1.66), 0.034, 0.06), hue.hole));
  }
  return y0 + full * ky;
}

// (the AKU-170's launcher body under the Su-35S' wings: a deep block half as long as the R-77, its flanks leaning in toward the top,
// its front cut back, a pressure bottle's round end standing out of its foot)
const AKU: Spar = { len: 1.92, top: [[0, 0.085], [0.17, 0.185], [1.92, 0.185]], bot: [[0, 0.012], [0.03, 0]], half: [[0, 0.046], [0.06, 0.062], [0.16, 0.07], [1.92, 0.07]], c: 0.012, taper: 0.7 };

/** The Russian ejector launcher of the R-77 (AKU-170). Returns its top height. */
export function akuRail(parts: Geo[], r: number, zc: number, c: THREE.Color, len = AKU.len): number {
  const kz = len / AKU.len, y0 = r + 0.03, z0 = zc - len / 2, hue = hues(c), H = 0.185;
  parts.push(spar(AKU).scale(1, 1, kz).translate(0, y0, z0));
  parts.push(rod(v3(0, y0 + 0.045, z0 - 0.055), v3(0, y0 + 0.045, z0 + 0.06), 0.036, 0.036, 16), new THREE.SphereGeometry(0.036, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).translate(0, y0 + 0.045, z0 - 0.055));
  // (the two ejector feet with their braces on the missile's shoulders)
  for (const q of [-0.36, 0.5]) {
    parts.push(own(box(0.05, 0.05, 0.13, 0.006).translate(0, r + 0.014, zc + q), hue.metal));
    for (const s of [-1, 1]) parts.push(own(rod(v3(s * 0.052, y0 + 0.012, zc + q + 0.12), v3(s * r * 0.72, r * 0.72, zc + q + 0.12), 0.011, 0.009, 8), hue.metal));
  }
  for (const s of [-1, 1]) {
    const e = (t: number) => 0.07 * (1 + (-0.3 * t) / H) + 0.0015, lean = (g: Geo, y: number, q: number) => g.rotateZ(s * Math.atan(0.3 * 0.07 / H)).translate(s * e(y), y0 + y, z0 + q * kz);
    const d = (y: number, q: number, rr: number, n: number) => lean(new THREE.CircleGeometry(rr, n).rotateY((s * Math.PI) / 2), y, q);
    for (let i = 0; i < 13; i++) parts.push(own(d(0.166, 0.26 + i * 0.13, 0.006, 6), hue.seam), own(d(0.02, 0.12 + i * 0.14, 0.006, 6), hue.seam));
    for (const q of [0.3, 0.44, 0.86, 1.3, 1.42]) parts.push(own(d(0.11, q, 0.015, 12), hue.hole));
    for (const q of [0.56, 1.14, 1.56]) parts.push(own(lean(new THREE.BoxGeometry(0.003, H * 0.86, 0.006), H * 0.5, q), hue.seam));
    parts.push(own(lean(new THREE.BoxGeometry(0.003, 0.05, 0.12), 0.06, 1.72), hue.plate));
  }
  return y0 + H;
}

/** The MiG-31BM's P-72 launch rail, the R-73's and R-74's on every Russian jet: from the tip of the pale nose cap back; upper edge, lower edge (z, y from the rail's top), half width (z, x), measured on photographs */
export const P72 = {
  len: 2.53,
  top: [[0, -0.15], [0.04, -0.112], [0.1, -0.07], [0.18, -0.03], [0.27, 0], [2.2, 0], [2.28, -0.025], [2.33, -0.075], [2.35, -0.095], [2.44, -0.1], [2.5, -0.115], [2.53, -0.132]] as P2[],
  bot: [[0, -0.158], [0.27, -0.215], [2.17, -0.215], [2.2, -0.193], [2.42, -0.187], [2.5, -0.165], [2.53, -0.14]] as P2[],
  half: [[0, 0.004], [0.05, 0.022], [0.13, 0.04], [0.27, 0.06], [2.15, 0.06], [2.3, 0.048], [2.44, 0.036], [2.53, 0.008]] as P2[],
};

/** The P-72 rail over an R-73 / R-74, its deep body shrunk by `k` where a jet has less room. Returns its top height. */
export function p72Rail(parts: Geo[], r: number, zc: number, c: THREE.Color, k = 1, cap = new THREE.Color('#d3d4cc')): number {
  const top = along(P72.top), bot = along(P72.bot), hw = along(P72.half), yt = r + 0.012 + 0.215 * k, tip = zc - P72.len / 2, hue = hues(c);
  const beam = (a: number, b: number, front: boolean) => loftProfile({
    stations: steps(a, b, 12, P72.top, P72.bot, P72.half),
    profile: (q) => {
      const y1 = top(q) * k, y0 = Math.min(bot(q) * k, y1 - 0.004), w = hw(q), e = Math.min(0.016, w * 0.45, (y1 - y0) * 0.35);
      return [[0, y0], [w * 0.8 - e, y0], [w * 0.8, y0 + e * 0.6], [w, y0 + Math.min(0.05, (y1 - y0) * 0.35)], [w, y1 - e], [w - e, y1], [0, y1]] as P2[];
    },
    sub: 1, capStart: front, capEnd: !front,
  }).translate(0, yt, tip);
  parts.push(own(beam(0, 0.27, true), cap), beam(0.27, P72.len, false));
  for (const s of [-1, 1]) {
    for (const q of [0.95, 1.12]) parts.push(own(plate(s, 0.0605, yt - 0.085 * k, tip + q, 0.024, 0.045, 0.004), hue.plate));
    for (const q of [0.62, 1.55]) parts.push(own(disc(s, 0.0615, yt - 0.04 * k, tip + q, 0.014, 12), hue.hole));
    for (let i = 0; i < 12; i++) parts.push(own(disc(s, 0.0612, yt - 0.016, tip + 0.36 + i * 0.155, 0.006, 6), hue.seam));
    for (const q of [0.5, 1.34, 1.98]) parts.push(own(plate(s, 0.0602, yt - 0.11 * k, tip + q, 0.14 * k, 0.005), hue.seam));
  }
  parts.push(own(box(0.032, 0.006, 1.72, 0.002).translate(0, yt - 0.216 * k, tip + 1.25), hue.hole));
  for (const q of [-0.5, 0.2, 0.62]) parts.push(own(box(0.028, 0.026, 0.07, 0.004).translate(0, r + 0.006, zc + q), hue.metal));
  return yt;
}

/** A European missile rail (Rafale, Typhoon, Gripen): slim, its nose rounded in side view and from above. Returns its top height. */
export function euRail(parts: Geo[], r: number, len: number, zc: number, c: THREE.Color, w = 0.11, h = 0.1): number {
  const y0 = r + 0.014, z0 = zc - len / 2, hue = hues(c), hw = w / 2;
  parts.push(spar({
    len, c: 0.014, top: [[0, h * 0.5], [0.012, h * 0.62], [0.05, h * 0.78], [0.13, h * 0.92], [0.26, h], [len - 0.16, h], [len, h * 0.86]],
    bot: [[0, h * 0.44], [0.012, h * 0.28], [0.05, h * 0.1], [0.11, 0]], half: [[0, hw * 0.1], [0.012, hw * 0.36], [0.05, hw * 0.64], [0.13, hw * 0.88], [0.26, hw], [len - 0.12, hw], [len, hw * 0.82]],
  }).translate(0, y0, z0));
  parts.push(own(box(0.042, 0.014, len * 0.86, 0.003).translate(0, r + 0.008, zc + len * 0.04), hue.rail));
  for (const q of [-0.3, 0.06, 0.34]) parts.push(own(box(0.032, 0.018, 0.07, 0.003).translate(0, r + 0.005, zc + q * len), hue.metal));
  for (const s of [-1, 1]) {
    const e = hw + 0.0015, n = Math.round((len - 0.6) / 0.15);
    for (let i = 0; i <= n; i++) parts.push(own(disc(s, e, y0 + h * 0.82, z0 + 0.32 + (i * (len - 0.54)) / n, 0.006, 6), hue.seam));
    for (const q of [0.34, 0.62, len - 0.36]) parts.push(own(plate(s, e - 0.001, y0 + h * 0.5, z0 + q, h * 0.74, 0.005), hue.seam));
    for (const q of [0.44, 0.52, len * 0.5]) parts.push(own(disc(s, e + 0.0004, y0 + h * 0.42, z0 + q, 0.011, 10), hue.hole));
    parts.push(own(plate(s, e, y0 + h * 0.45, z0 + len * 0.58, 0.032, 0.07), hue.plate));
  }
  return y0 + h;
}

/** a body through outlines seen from above, one over the other: each [y, its points (x, z) going round] */
const layers = (l: [number, P2[]][]): Geo => facets(l.map(([y, o]) => o.map(([x, z]) => v3(x, y, z))));
/** a boat's outline, pointed at the front (-z) and nearly square aft: half width, where it starts and ends, how long its two ends are */
const boat = (w: number, a: number, b: number, bow: number, stern: number, tip = 0.3): P2[] =>
  [[w * tip, a], [w * (0.45 + tip * 0.55), a + bow * 0.45], [w, a + bow], [w, b - stern], [w * 0.6, b], [-w * 0.6, b], [-w, b - stern], [-w, a + bow], [-w * (0.45 + tip * 0.55), a + bow * 0.45], [-w * tip, a]];

/**
 * The F-15's ADU-552: what holds a LAU-128 on the pylon's flank, a long fairing (1.87 m at the pylon) that grows wider and longer from
 * the launcher to the pylon. In the launcher's own frame: its back at height `yb`, the pylon's flank at `ytop` above it.
 */
export function adu552(parts: Geo[], yb: number, ytop: number, zc: number, c: THREE.Color): void {
  const hue = hues(c), L = 0.935, at = (w: number, l: number, e: number) => boat(w, zc - l, zc + l, e, e * 0.8, 0.25);
  parts.push(layers([[yb - 0.01, at(0.046, L - 0.2, 0.16)], [yb + (ytop - yb) * 0.45, at(0.055, L - 0.1, 0.24)], [ytop + 0.004, at(0.07, L, 0.34)]]));
  for (const q of [-0.285, 0.285]) for (const s of [-1, 1]) parts.push(own(rod(v3(s * 0.046, yb + (ytop - yb) * 0.4, zc + q), v3(s * 0.062, yb + (ytop - yb) * 0.4, zc + q), 0.015, 0.015, 8), hue.hole));
}

/** how deep the beam under an F-15's pylon is, half its width at the top, and its length */
export const BEAM = { deep: 0.15, half: 0.066, len: 1.43 };
/**
 * The dark beam two LAU-128s are bolted straight to: under the F-15EX's outer pylons, and the lower half of the four-missile rack
 * (F-15C with the AMBER rack; F-15EX and F-15QA from ahead and from below). Its top at y, its middle at z; a pointed bow, narrower toward
 * its foot, a bare plate under it. The pylon's black brace arms reach out over it, their ends turned up.
 */
export function beamRack(parts: Geo[], x: number, y: number, z: number, c: THREE.Color, reach: number): void {
  const a = z - BEAM.len / 2, b = z + BEAM.len / 2, hue = hues(c), w = BEAM.half, at = (k: number, cut: number) => boat(w * k, a + cut, b - cut * 0.5, 0.22, 0.05, 0.16).map(([p, q]) => [p + x, q] as P2);
  parts.push(own(layers([[y - BEAM.deep, at(0.84, 0.05)], [y - BEAM.deep * 0.35, at(1, 0)], [y, at(1, 0)]]), c));
  parts.push(own(box(w * 1.3, 0.008, BEAM.len - 0.36, 0.002).translate(x, y - BEAM.deep - 0.001, z + 0.05), hue.metal));
  for (const q of [-0.46, -0.16, 0.16, 0.46]) parts.push(own(new THREE.CircleGeometry(0.011, 8).rotateX(Math.PI / 2).translate(x, y - BEAM.deep - 0.0062, z + 0.05 + q), hue.hole));
  parts.push(own(rod(v3(x - w * 0.3, y - BEAM.deep * 0.55, b - 0.004), v3(x - w * 0.3, y - BEAM.deep * 0.55, b + 0.03), 0.016, 0.016, 10), hue.rail));
  braceArms(parts, x, y + 0.006, z + 0.05, reach, 0.055);
}

/** The BRU-47's two pairs of brace arms, black, 0.52 m apart: out to `reach` from the middle, their ends `rise` above (or, with nothing under them, below) where they leave the pylon */
export function braceArms(parts: Geo[], x: number, y: number, z: number, reach: number, rise: number): void {
  const c = new THREE.Color('#202326'), up = Math.sign(rise);
  for (const q of [-0.26, 0.26]) for (const s of [-1, 1]) {
    const e = v3(x + s * reach, y + rise, z + q), m = up > 0 ? v3(x + s * (reach - 0.022), y + 0.004, z + q) : v3(x + s * (reach - 0.05), y + rise * 0.45, z + q);
    parts.push(own(rod(v3(x + s * 0.02, y, z + q), m, 0.017, 0.015, 8), c), own(rod(m, e, 0.015, 0.011, 8), c));
    parts.push(own(rod(e.clone().add(v3(0, -0.008, 0)), e.clone().add(v3(0, 0.008, 0)), 0.018, 0.018, 8), c));
  }
}

/** The BRU-47 in the F-15's inner pylon: the dark well it lies in, 1.45 m long, with its two hooks; z the middle of its braces */
export function bru47(parts: Geo[], x: number, yk: number, z: number, half: number, c: THREE.Color): void {
  const hue = hues(c);
  parts.push(own(layers([[yk - 0.006, boat(half * 0.62, z - 0.5, z + 0.95, 0.07, 0.01, 0.5).map(([p, q]) => [p + x, q] as P2)], [yk + 0.004, boat(half * 0.62, z - 0.5, z + 0.95, 0.07, 0.01, 0.5).map(([p, q]) => [p + x, q] as P2)]]), hue.hole));
  for (const q of [-0.19, 0.19]) parts.push(own(box(0.028, 0.036, 0.07, 0.005).translate(x, yk - 0.016, z + q), hue.metal));
  parts.push(own(box(0.05, 0.02, 0.07, 0.004).translate(x, yk - 0.01, z), hue.plate));
}

/** a pylon with sharp edges fore and aft, seen from the side as a four-cornered plate: z of its ends at the keel and at the wing, the height of both, how far each edge is ground back */
export interface Fin {
  foot: [number, number];
  wing: [number, number];
  half: number;
  edge: [number, number];
  /** half width of the edges themselves */
  tip?: number;
  /** rows up, and points along each flank */
  rows?: number;
  cols?: number;
}

/** The plate itself: `keel` its lower edge, `top` its upper one (the skin over it). Flat-shaded, closed, both flanks the same. */
export function fin(x: number, f: Fin, keel: (z: number) => number, top: (z: number) => number): Geo {
  const R = f.rows ?? 4, N = f.cols ?? 9, tip = f.tip ?? 0.004, rings: V3[][] = [];
  for (let k = 0; k <= R; k++) {
    const h = k / R, a = f.foot[0] + (f.wing[0] - f.foot[0]) * h, b = f.foot[1] + (f.wing[1] - f.foot[1]) * h;
    const zs = [a, ...Array.from({ length: N }, (_, i) => a + f.edge[0] + ((b - f.edge[1] - a - f.edge[0]) * i) / (N - 1)), b];
    const at = (w: number, z: number) => { const y0 = keel(z), y1 = Math.max(y0 + 0.004, top(z)); return v3(x + w, y0 + h * (y1 - y0), z); };
    const w = (i: number) => (i === 0 || i === zs.length - 1 ? tip : f.half);
    rings.push([...zs.map((z, i) => at(w(i), z)), ...zs.map((z, i) => at(-w(i), z)).reverse()]);
  }
  return facets(rings);
}

/**
 * A flat-sided body through rings of points (every ring the same count, going round the same way): each face has its own corners,
 * so its edges stay sharp. The first and last ring are closed.
 */
export function facets(rings: V3[][]): Geo {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], n = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3();
  const face = (p: V3[]) => {
    n.set(0, 0, 0);
    for (let i = 1; i + 1 < p.length; i++) n.add(e.subVectors(p[i], p[0]).cross(f.subVectors(p[i + 1], p[0])));
    if (n.lengthSq() < 1e-14) return;
    n.normalize();
    const at = pos.length / 3;
    for (const q of p) pos.push(q.x, q.y, q.z), nor.push(n.x, n.y, n.z);
    for (let i = 1; i + 1 < p.length; i++) idx.push(at, at + i, at + i + 1);
  };
  const m = rings[0].length;
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < m; j++) face([rings[i][j], rings[i][(j + 1) % m], rings[i + 1][(j + 1) % m], rings[i + 1][j]]);
  face(rings[0].slice().reverse());
  face(rings[rings.length - 1]);
  // (whichever way round the rings were given, the faces look outward)
  let vol = 0;
  const a = v3(0, 0, 0), b = v3(0, 0, 0), c = v3(0, 0, 0);
  for (let i = 0; i < idx.length; i += 3) vol += a.fromArray(pos, idx[i] * 3).dot(b.fromArray(pos, idx[i + 1] * 3).cross(c.fromArray(pos, idx[i + 2] * 3)));
  if (vol < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** What a pylon's flanks wear, the same on both sides; every place is [z, y] from the pylon's own corner (z from its foot's front, y up from its keel) */
export interface Fittings {
  /** rows of rivets: from, to, how many */
  rows?: [number, number, number, number, number][];
  /** panel lines: from, to */
  seams?: [number, number, number, number][];
  /** open holes: z, y, radius */
  holes?: [number, number, number][];
  /** the long round-ended blisters over a bomb rack's braces: z, y, length, height */
  pills?: [number, number, number, number][];
  /** cover plates: z, y, length, height */
  covers?: [number, number, number, number][];
}

/** The fittings on a pylon at x whose flanks stand `half` from its middle */
export function fittings(parts: Geo[], x: number, half: number, z0: number, y0: number, f: Fittings, c: THREE.Color, k = 1): void {
  const hue = hues(c), on = (g: Geo, col: THREE.Color) => parts.push(own(g.translate(x, 0, 0), col));
  for (const s of [-1, 1]) {
    const e = half + 0.0015;
    for (const [a, b, p, q, n] of f.rows ?? []) for (let i = 0; i < n; i++) on(disc(s, e, y0 + k * (b + ((q - b) * i) / (n - 1)), z0 + a + ((p - a) * i) / (n - 1), 0.0062, 6), hue.seam);
    for (const [a, b, p, q] of f.seams ?? []) {
      const l = Math.hypot(p - a, (q - b) * k);
      on(new THREE.BoxGeometry(0.003, 0.005, l).rotateX(-Math.atan2((q - b) * k, p - a)).translate(s * (half + 0.0002), y0 + (k * (b + q)) / 2, z0 + (a + p) / 2), hue.seam);
    }
    for (const [z, y, r] of f.holes ?? []) on(disc(s, e + 0.0005, y0 + k * y, z0 + z, r, 12), hue.hole);
    for (const [z, y, l, h] of f.covers ?? []) on(box(0.008, h, l, 0.002).translate(s * half, y0 + k * y, z0 + z), c.clone().multiplyScalar(0.9));
    for (const [z, y, l, h] of f.pills ?? []) {
      const r = h / 2, g = new THREE.CapsuleGeometry(r, l - h, 4, 12).rotateX(Math.PI / 2).scale(0.72, 1, 1).translate(s * half, y0 + k * y, z0 + z);
      on(g, c);
      on(new THREE.BoxGeometry(0.003, h * 0.8, 0.005).translate(s * (half + r * 0.72 - 0.001), y0 + k * y, z0 + z + l * 0.12), hue.seam);
    }
  }
}

/** The ejector rack in a pylon's foot (BRU-32 / BRU-47 / MAU-12): its dark well, the two hooks, and on each side of each hook a brace with its foot */
export function ejectorRack(parts: Geo[], x: number, yk: number, zc: number, half: number, span: number, c: THREE.Color, braces = true): void {
  const hue = hues(c);
  parts.push(own(box(half * 1.5, 0.008, span + 0.5, 0.002).translate(x, yk - 0.002, zc), hue.hole));
  for (const q of [-span / 2, span / 2]) {
    parts.push(own(box(0.03, 0.036, 0.07, 0.005).translate(x, yk - 0.016, zc + q), hue.metal));
    if (braces) for (const s of [-1, 1]) parts.push(own(box(0.022, 0.05, 0.085, 0.006).rotateZ(s * 0.35).translate(x + s * (half + 0.004), yk - 0.004, zc + q + 0.1), hue.metal));
  }
}
