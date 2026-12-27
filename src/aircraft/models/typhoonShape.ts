// The Eurofighter Typhoon's shape: the body, the intake under it, the fin's housing, and the wings', foreplanes' and fin's own sections,
// built from the numbers in typhoonSkin.ts.
//
// Those were measured on a 3D model on Sketchfab, "Typhoon FGR.4 (War Thunder)" by KojfDiscord (CC Attribution), which comes out at the
// real jet's 15.96 m by 11.09 m; the wheels, the bays and the cockpit were measured on "Eurofighter Typhoon" by timonfreud there. What the
// real parts look like was checked on photographs on Wikimedia Commons.
//
// The body is a set of strips that run along the jet between two of its edges (the glass's foot, the missile bays in the lower corners, the
// wing's root), so the edges stay sharp and everything between them smooth. Strips share their border points.

import * as THREE from 'three';
import { P2, P3, join, mirror } from './kit';
import { creased } from './f16Shape';
import { through, fine, roughly, steps, mesh, sheet, zip, clearView, push, heightAt, stretch, Point, Plane } from './f35aShape';
import { FORE, TOP, BOT, TRO, LOW, FIL, SIDE, HOUS, AFT, WING, CANARD, FIN, DEPTH, Strip, Foil } from './typhoonSkin';

export { creased } from './f16Shape';
export { sheet, zip, stretch, steps, through, push } from './f35aShape';

type Fn = (t: number) => number;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const put = (r: P2[], z: number): P3[] => r.map(([x, y]) => [x, y, z]);
/** a smooth line through [t, value] pairs */
export const keys = (k: readonly P2[], on = false): Fn => through(k.map((p) => p[0]), k.map((p) => p[1]), on);

// --- the strips -----------------------------------------------------------------------------------------------------------------------

type StripAt = (z: number) => P2[];
const strip = (o: Strip): StripAt => {
  const zs = o.z.map((z) => z / 1000), f = range(o.p[0].length, (i) => through(zs, o.p.map((r) => r[i] / 10000)));
  return (z) => range(f.length / 2, (i): P2 => [f[i * 2](z), f[i * 2 + 1](z)]);
};
const fore = strip(FORE), top = strip(TOP), bot = strip(BOT), tro = strip(TRO), low = strip(LOW), fil = strip(FIL), side = strip(SIDE), hous = strip(HOUS), aft = strip(AFT);
const meet = (a: P2[], b: P2[]) => { const p: P2 = [(a[a.length - 1][0] + b[0][0]) / 2, (a[a.length - 1][1] + b[0][1]) / 2]; a[a.length - 1] = p; b[0] = [p[0], p[1]]; };
const last = <T>(a: T[]): T => a[a.length - 1];

/** the places along the jet where one part of the body ends and the next begins */
export const NOSE_Z = -7.965, GLASS_Z: P2 = [-5.73, -1.87], LIP_Z = -3.145, BODY_Z = -2.5, SPINE_Z = 3.2, SHELF_Z = 5.7, END_Z = 6.33;
/** sections just behind the tip of the glass, where its foot swings round: the table's own */
const TIP_Z = FORE.z.map((z) => z / 1000).filter((z) => z > GLASS_Z[0] + 1e-6 && z <= -5.5 + 1e-6);
/** points to each step of a strip's own control points */
const SUB = { fore: 2, top: 2, bot: 1, tro: 1, low: 1, fil: 1, side: 1, aft: 1 };

/** the forebody: the keel round to the glass's foot (ahead of the glass, to the top) */
const foreRow = (z: number): P2[] => { const r = fore(z); r[0][0] = 0; if (z <= GLASS_Z[0] + 1e-6) last(r)[0] = 0; else meet(r, top(z)); return fine(r, SUB.fore); };
/** the glass, the spine behind it and the fin's root: from the foot to the top */
const topRow = (z: number): P2[] => {
  const r = (z <= SPINE_Z ? top : hous)(z), f = z < BODY_Z ? last(fore(z)) : last(side(Math.min(z, SHELF_Z)));
  if (z < SHELF_Z) r[0] = [(r[0][0] + f[0]) / 2, (r[0][1] + f[1]) / 2];
  last(r)[0] = 0;
  return fine(r, SUB.top);
};
/** the lower half of the body behind the intake's lips: belly, missile bay, side wall up to the wing */
function lowStrips(z: number): P2[][] { const s = [bot(z), tro(z), low(z)]; s[0][0][0] = 0; meet(s[0], s[1]); meet(s[1], s[2]); return s; }
const lowRow = (z: number): P2[] => { const [a, b, c] = lowStrips(z); return [...fine(a, SUB.bot), ...fine(b, SUB.tro).slice(1), ...fine(c, SUB.low).slice(1)]; };
/** the fillet over the wing's root */
const filRow = (z: number): P2[] => { const f = fil(z); if (z >= BODY_Z) meet(f, side(z)); return fine(f, SUB.fil); };
/** the upper side: wall, shoulder, deck */
const sideRow = (z: number): P2[] => { const s = side(z); meet(fil(z), s); const t = (z <= SPINE_Z ? top : hous)(z)[0]; s[s.length - 1] = [(last(s)[0] + t[0]) / 2, (last(s)[1] + t[1]) / 2]; return fine(s, SUB.side); };
const aftRow = (z: number): P2[] => { const r = aft(z); r[0][0] = 0; if (z >= SHELF_Z) { const h = hous(z)[0]; r[r.length - 1] = [h[0], h[1]]; } return fine(r, SUB.aft); };

/** `n` + 1 points evenly along a line of points */
function along(p: P2[], n: number, from = 0, to = 1): P2[] {
  const L = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const T = last(L);
  let i = 0;
  return range(n + 1, (k) => { const s = T * mix(from, to, k / n); while (i < p.length - 2 && L[i + 1] < s) i++; const u = (s - L[i]) / (L[i + 1] - L[i] || 1); return [mix(p[i][0], p[i + 1][0], u), mix(p[i][1], p[i + 1][1], u)]; });
}
const length = (p: P2[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return l; };

// --- the glass ------------------------------------------------------------------------------------------------------------------------

/** how wide the painted frame is at the glass's foot (measured up along the glass) */
const FRAME = keys([[-5.73, 0], [-5.68, 0.018], [-5.6, 0.06], [-5.5, 0.09], [-5.4, 0.108], [-5.3, 0.121], [-5.2, 0.126], [-5.1, 0.115], [-5, 0.104], [-4.8, 0.09], [-4.6, 0.07], [-4.45, 0.064], [-4.25, 0.046], [-4, 0.041], [-3.8, 0.048], [-3.6, 0.057], [-3.4, 0.069], [-3.2, 0.09], [-3, 0.108], [-2.8, 0.13], [-2.6, 0.154], [-2.4, 0.18], [-2.2, 0.212], [-2.1, 0.244], [-2, 0.308], [-1.95, 0.366], [-1.9, 0.455], [GLASS_Z[1], 0.57]]);
/** the frame's upper edge as a share of the way from the foot to the top */
const border = (z: number, p: P2[]) => (z >= GLASS_Z[1] ? 1 : clamp(FRAME(z) / Math.max(1e-6, length(p))));
/** the glass over its frame at z: from the frame's edge to the top */
/** the frame below the glass's edge at z, from its foot up */
export const frameRow = (z: number, n = 10): P2[] => { const p = topRow(z); return along(p, n, 0, border(z, p)); };
export const glassRow = (z: number, n = 16): P2[] => { const p = topRow(z), b = border(z, p); return along(p, n, b, 1); };
/** the bow between the windscreen and the canopy: its front and its rear edge by height (it leans forward) */
export const BOW: [Fn, Fn] = [keys([[0.7, -4.345], [0.8, -4.362], [0.9, -4.38], [1, -4.4], [1.1, -4.424], [1.2, -4.447], [1.36, -4.475]], true), keys([[0.7, -4.235], [0.8, -4.255], [0.9, -4.276], [1, -4.299], [1.1, -4.324], [1.2, -4.35], [1.36, -4.385]], true)];
export const BOW_Z = -4.36;
/** where the glass is at height y on the right side at z */
export function glassX(y: number, z: number): number { const r = topRow(z); for (let i = 0; i + 1 < r.length; i++) if (r[i][1] <= y && r[i + 1][1] >= y) return mix(r[i][0], r[i + 1][0], (y - r[i][1]) / (r[i + 1][1] - r[i][1] || 1)); return y < r[0][1] ? r[0][0] : 0; }
/** The canopy's surface from foot to foot over the top between two leaning edges (z by height), `out` off it (one number for each row). `from` = where up the glass it starts. */
export function hoop(a: Fn, b: Fn, out: number[], n = 40, inset = 0): THREE.BufferGeometry {
  const rows = out.map((o, i): P3[] => {
    const w = i / (out.length - 1), line: P3[] = [];
    // (each point: a share of the way up its own leaning section)
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * 2 - 1, s = 1 - Math.abs(t);
      let z = -4.35, p: P2 = [0, 0], q: P2 = [0, 1];
      for (let it = 0; it < 5; it++) { const r = topRow(z), m = r.length - 1, u = inset + (1 - inset) * s, v = u * m, j = Math.min(m - 1, Math.floor(v)); p = [mix(r[j][0], r[j + 1][0], v - j), mix(r[j][1], r[j + 1][1], v - j)]; const c = r[Math.max(0, j)], d = r[j + 1]; const l = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1; q = [(d[1] - c[1]) / l, -(d[0] - c[0]) / l]; z = mix(a(p[1]), b(p[1]), w); }
      if (s > 0.999) q = [0, 1];
      const g = Math.sign(t) || 1;
      line.push([(p[0] + q[0] * o) * g, p[1] + q[1] * o, z]);
    }
    return line;
  });
  return sheet(rows, true);
}
export const glassFoot = (z: number): { w: number; y: number } => { const p = topRow(z)[0]; return { w: p[0], y: p[1] }; };
export const glassTop = (z: number): number => last(topRow(z))[1];

// --- the intake -----------------------------------------------------------------------------------------------------------------------

/** The ramp that carries the intake forward under the body: a plate whose upper side runs level and whose lower side falls away aft, both hollow across like a smile. Its front edge, and its half width by z. */
export const RAMP_Z = -3.825;
const rampTop = (x: number) => -0.297 + 0.222 * x * x, rampUnder = (x: number, z: number) => -0.2985 - 0.1433 * (z - RAMP_Z) + 0.222 * x * x;
const RAMP_X = keys([[RAMP_Z, 0.706], [-3.7, 0.7245], [-3.5, 0.7585], [-3.3, 0.79], [LIP_Z, 0.8285]]);
/** the wall that keeps the body's own slow air out: it grows out of the middle between ramp and body */
const WEDGE = keys([[-3.6, 0], [-3.5, 0.12], [-3.4, 0.21], [-3.3, 0.285], [-3.2, 0.348], [LIP_Z, 0.371]]);
/** the strut in the middle: its leading edge by height, and its half width by how far behind that */
const STRUT = keys([[-0.96, -3.2], [-0.92, -3.2], [-0.885, -3.27], [-0.84, -3.325], [-0.78, -3.352], [-0.66, -3.416], [-0.54, -3.482], [-0.42, -3.538], [-0.3, -3.6]]), STRUT_W = keys([[0, 0.004], [0.012, 0.012], [0.05, 0.022], [0.15, 0.04], [0.3, 0.053], [0.45, 0.058], [0.8, 0.06]]);
/** the wall's thickness at the lip */
const WALL = 0.034;

/** a line of points pushed `d` to its left */
function inset(p: P2[], d: number): P2[] {
  return p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - ((b[1] - a[1]) / l) * d, q[1] + ((b[0] - a[0]) / l) * d]; });
}
/** the box's outside from the keel round and up the side, and where on it the lip ends under the ramp */
const LIP_TOP = -0.247;
function boxLow(z: number): P2[] { const l = lowRow(z), f = filRow(z), r = [...l, ...f.filter((p) => p[1] > last(l)[1] + 0.004 && p[1] < LIP_TOP - 0.004 && p[0] > 0.7)]; const e = f.findIndex((p) => p[1] >= LIP_TOP), a = f[Math.max(0, e - 1)], b = f[e], t = clamp((LIP_TOP - a[1]) / (b[1] - a[1] || 1)); r.push([mix(a[0], b[0], t), LIP_TOP]); return r; }
function boxTop(z: number): P2[] { const f = filRow(z), e = f.findIndex((p) => p[1] >= LIP_TOP), a = f[Math.max(0, e - 1)], b = f[e], t = clamp((LIP_TOP - a[1]) / (b[1] - a[1] || 1)); return [[mix(a[0], b[0], t), LIP_TOP], ...f.slice(e)]; }

export interface Intake { skin: THREE.BufferGeometry; duct: THREE.BufferGeometry; fan: { x: number; y: number; z: number; r: number } }
/** the intake, right half: the ramp, the lip and the strut (skin), and the duct inside */
function intake(): Intake {
  const parts: THREE.BufferGeometry[] = [];
  // the ramp: over its top from the wall (or the middle) out to its edge, and round that to its underside
  const edge = boxTop(LIP_Z), iC = edge.reduce((k, p, i) => (p[1] > edge[k][1] - 0.001 && i <= k + 1 ? i : k), 0), cor = edge.slice(0, iC + 1), roof = edge.slice(iC), c0 = last(cor), nr = 10;
  const zs = steps(RAMP_Z, LIP_Z, 0.055), xe = RAMP_X(LIP_Z), b0 = last(roof);
  const topAt = (z: number): P2[] => {
    const w = clamp((z - RAMP_Z) / (LIP_Z - RAMP_Z)), k = RAMP_X(z) / xe, cx = c0[0] * k, bx = Math.max(0, WEDGE(z));
    const e = cor.map(([x, y]): P2 => { const X = x * k; return [X, mix(rampTop(X), y, w)]; });
    const r = range(nr + 1, (i): P2 => { const u = i / nr, X = mix(cx, bx, u), q = along(roof, 1, 0, 1), x0 = mix(q[0][0], b0[0], u), at = roof.findIndex((p) => p[0] <= x0 + 1e-6), a = roof[Math.max(0, at - 1)], b = roof[at < 0 ? roof.length - 1 : at], y0 = a[0] === b[0] ? b[1] : mix(a[1], b[1], clamp((x0 - a[0]) / (b[0] - a[0]))); return [X, rampTop(X) + (y0 - rampTop(x0)) * w]; });
    return [...e, ...r.slice(1)];
  };
  parts.push(sheet(zs.map((z) => put(topAt(z), z))));
  // (the wall between ramp and body, and on behind the lip beside the box's roof)
  parts.push(sheet([...steps(-3.6, LIP_Z, 0.055)].map((z) => { const p = last(topAt(z)); return [[p[0], p[1] - 0.004, z], [Math.max(0, p[0] - 0.004), -0.15, z]] as P3[]; })));
  const under = (z: number): P2[] => range(15, (i) => { const x = mix(0, topAt(z)[0][0], i / 14); return [x, i === 14 ? topAt(z)[0][1] : Math.min(rampUnder(x, z), rampTop(x) - 0.0005)]; });
  parts.push(sheet(zs.map((z) => put(under(z), z))));
  // the lip: from the skin's edge half round to the inside
  const out = boxLow(LIP_Z), inn = inset(out, WALL), n = out.length, R = 6;
  inn.forEach((p) => { p[1] = Math.min(p[1], rampUnder(p[0], LIP_Z) + 0.002); });
  inn[0][0] = 0;
  inn[n - 1] = [out[n - 1][0] - WALL, rampUnder(out[n - 1][0] - WALL, LIP_Z) + 0.004];
  parts.push(sheet(range(R + 1, (k) => { const a = (Math.PI * k) / R, u = (1 - Math.cos(a)) / 2; return out.map((p, i): P3 => [mix(p[0], inn[i][0], u), mix(p[1], inn[i][1], u), LIP_Z - WALL * 0.62 * Math.sin(a)]); }), true));
  // the strut
  const hy = steps(-0.9, -0.33, 0.045), hs = [0, 0.004, 0.012, 0.03, 0.06, 0.1, 0.16, 0.24, 0.34, 0.5, 0.75];
  parts.push(sheet(hy.map((y) => hs.map((d): P3 => [d ? STRUT_W(d) : 0, y, STRUT(y) + d])), true));
  // (its foot stands a little ahead of the lip: closed underneath)
  parts.push(sheet([hs.map((d): P3 => [0, hy[0], STRUT(hy[0]) + d]), hs.map((d): P3 => [d ? STRUT_W(d) : 0, hy[0], STRUT(hy[0]) + d])], true));
  // the duct: from the lip's inner edge back, its inner wall moving outboard round the wheel bay, to the engine
  const N = 44, first = inn.filter((p) => p[0] > 0.09), yb = through(inn.map((p) => p[0]).slice(0, 8), inn.map((p) => p[1]).slice(0, 8))(0.058);
  // (the strut is slimmer here than the wall the duct starts with: its sides run out to meet that)
  const flare = [yb - 0.004, ...hy.slice(1)].map((y): P3[] => [-0.06, 0, 0.012].map((d, i): P3 => [i ? 0.0585 : STRUT_W(Math.max(0.004, LIP_Z + d - STRUT(y))) - 0.0015, y, LIP_Z + d]));
  parts.push(sheet(flare, true), sheet([flare[0].map(([, y, z]): P3 => [0, y, z]), flare[0]], true));
  const rimAt = (z: number): P2[] => { const s = 0.058, e = last(first), d: P2[] = [[s, yb], ...first]; for (let i = 1; i <= 12; i++) { const x = mix(e[0], s, i / 12); d.push([x, rampUnder(x, Math.min(z, -2.95)) + 0.002]); } d.push([s, yb]); return d; }, loopAt = (z: number) => along(rimAt(z), N);
  const start = loopAt(LIP_Z), TOP = start.reduce((k, p, i) => (i > N / 2 && p[0] + p[1] * -0.35 < start[k][0] + start[k][1] * -0.35 ? i : k), Math.round(N / 2)), FAN = { x: 0.51, y: -0.05, z: 0.9, r: 0.38 };
  // (the round section is taken up in the same order as the lip's: from the inner lower corner outward)
  const c: P2 = [0.46, -0.6], th = start.map(([x, y]) => Math.atan2(y - c[1], x - c[0])), dz = [LIP_Z, -3.05, -2.9, -2.7, -2.5, -2.25, -2, -1.7, -1.4, -1.1, -0.7, -0.3, 0.2, FAN.z];
  for (let i = 1; i < th.length; i++) while (th[i] < th[i - 1] - Math.PI) th[i] += 2 * Math.PI;
  const floor = (x: number, z: number) => { const l = lowRow(z), y = heightAt([...l, [0, last(l)[1]]], x, false); return Number.isFinite(y) ? y + 0.03 : -9; };
  const rows = dz.map((z) => {
    const w = clamp((z - LIP_Z) / 2.2), e = w * w * (3 - 2 * w), q = clamp((z + 2.2) / (FAN.z + 2.2)), m = q * q * (3 - 2 * q), cx = mix(0.5, FAN.x, m), cy = mix(-0.56, FAN.y, m), r = mix(0.35, FAN.r, m), s = keys([[LIP_Z, 0.058], [-2.9, 0.1], [-2.7, 0.165], [-2.5, 0.205], [-0.9, 0.205], [-0.5, 0.125]])(z), l = z < -2.95 ? loopAt(z) : loopAt(-2.95);
    const p = l.map(([x, y], i): P2 => { const X = Math.max(x, s), o: P2 = [cx + Math.cos(th[i]) * r, cy + Math.sin(th[i]) * r]; const p: P2 = [mix(X, o[0], e), mix(y, o[1], e)]; if (z > -2.9) p[0] = Math.max(p[0], s); if (z > LIP_Z + 0.02) p[1] = Math.max(p[1], floor(p[0], z)); return p; });
    if (z < -2.95) return put(p, z);
    // (floor, outer wall and roof from corner to corner, then the inner wall back down)
    const a = p.slice(0, TOP + 1);
    while (a.length > 2 && a[1][0] <= s + 1e-4) a.shift();
    while (a.length > 2 && a[a.length - 2][0] <= s + 1e-4) a.pop();
    const wall: P2[] = [last(a), ...p.slice(TOP + 1, N).filter((q) => q[0] > s + 1e-3), a[0]];
    return put([...along(a, TOP), ...along(wall, N - TOP).slice(1)], z);
  });
  // (evenly spaced points cut the lip's corners: what is left between its own line and the duct's first ring is filled)
  const rim = creased(zip(put(rimAt(LIP_Z), LIP_Z), rows[0]));
  // (the lip's own line carried on a little way behind the duct's first edge, whose points stand elsewhere on it: no slit between them)
  const collar = creased(sheet([put(inn, LIP_Z), put(inset(inn, -0.002), LIP_Z + 0.06)], true));
  // (and the ramp's underside likewise, over the duct's roof)
  const brow = creased(sheet([0, 0.1].map((d) => range(13, (i): P3 => { const x = (i / 12) * (last(out)[0] - WALL); return [x, rampUnder(x, LIP_Z + d) + d * 0.04, LIP_Z + d]; })), true));
  return { skin: join(parts), duct: join([creased(sheet(rows, true)), rim, collar, brow]), fan: FAN };
}

// --- the body -------------------------------------------------------------------------------------------------------------------------

export interface Hull { skin: THREE.BufferGeometry; glass: (out?: number) => THREE.BufferGeometry; duct: THREE.BufferGeometry; lining: THREE.BufferGeometry; fan: Intake['fan'] }
const pair = (g: THREE.BufferGeometry) => [g, mirror(g)];
/** the wing's root as the body closes it: a little inside the wing's own skin, so that nothing shows between them; bare behind the hinge line, where the flap moves beside it */
const tuck = (z: number) => 0.03 * clamp((z + 2.1) / 0.25) * clamp((4.12 - z) / 0.1);
/** the round scoop at the fin's foot: its outline by z (half width, bottom, top) */
export const SCOOP = { z0: 3.215, z1: 4.425 } as const;

export function hull(): Hull {
  const g: THREE.BufferGeometry[] = [];
  // the nose and the forebody, back over the intake
  const cut = -2.75, zs = [-7.93, -7.9, -7.86, -7.81, -7.75, ...steps(-7.68, -5.78, 0.07), GLASS_Z[0], ...TIP_Z, ...steps(-5.5, cut, 0.06).slice(1)];
  const nose = zs.map((z) => put(foreRow(z), z)), a = foreRow(zs[0]), tip: P3 = [0, (a[0][1] + last(a)[1]) / 2, NOSE_Z];
  g.push(sheet([a.map(() => tip), ...nose]));
  // (from there the shoulder goes on above the box: its first row starts at the box's roof)
  {
    const wall = sideRow(BODY_Z), at = (z: number): P2[] => {
      const b = last(filRow(z)), r = foreRow(z), k = r.findIndex((p) => p[1] > b[1] + 0.004 && p[0] > 0.5);
      // (the trunk's wall runs on forward here, falling away under the body: whichever stands further out)
      return [b, ...r.slice(k).map(([x, y]): P2 => { const j = wall.findIndex((p) => p[1] >= y), a = wall[Math.max(0, j - 1)], c = wall[j]; return y < 0.25 && j >= 0 && z > cut + 1e-6 ? [Math.max(x, mix(a[0], c[0], clamp((y - a[1]) / (c[1] - a[1] || 1))) + b[0] - wall[0][0]), y] : [x, y]; })];
    };
    const p0 = at(cut), l0 = length(p0), share = p0.map((_, i) => length(p0.slice(0, i + 1)) / l0), row = (z: number) => { const p = at(z); return put(share.map((u) => along(p, 1, u, 1)[0]), z); }, zw = steps(cut, BODY_Z - 0.025, 0.03);
    g.push(sheet(zw.map(row)), zip(row(last(zw)), put(wall, BODY_Z)));
  }
  // the intake's box and the body behind it, underneath and on top of the wing
  const zb = [LIP_Z, -3.08, ...steps(-3, cut, 0.055), ...steps(cut, BODY_Z, 0.05).slice(1), ...steps(BODY_Z, -1.9, 0.045).slice(1), ...steps(-1.9, 0.9, 0.07).slice(1), ...steps(0.9, 1.25, 0.03).slice(1), ...steps(1.25, 1.88, 0.07).slice(1), ...steps(1.88, 2.3, 0.035).slice(1), ...steps(2.3, 4.1, 0.07).slice(1), ...steps(4.1, 5.4, 0.06).slice(1), ...steps(5.4, SHELF_Z, 0.025).slice(1)];
  g.push(sheet(zb.map((z) => put(lowRow(z), z))));
  g.push(sheet(zb.map((z) => put(filRow(z), z))), sheet(zb.filter((z) => z >= BODY_Z - 1e-6).map((z) => put(sideRow(z), z))));
  g.push(sheet(zb.map((z) => { const e = last(lowRow(z)), f = filRow(z)[0], t = tuck(z); return range(5, (i): P3 => { const u = i / 4, m = Math.min(i, 4 - i) ? 1 : 0; return [mix(e[0], f[0], u) - t * m * 0.7, mix(e[1], f[1], u), z]; }); })));
  // the box's roof ends at a low wall under the body
  g.push(sheet(zb.filter((z) => z <= BODY_Z + 1e-6).map((z) => { const p = last(filRow(z)), k = clamp((BODY_Z - z) / 0.1); return [[p[0], p[1], z], [p[0] - 0.004, p[1] + 0.07 * k, z]] as P3[]; })));
  // the frame under the glass, the spine behind it, and the fin's root
  const zt = [GLASS_Z[0], ...TIP_Z, ...steps(-5.5, -2.15, 0.06).slice(1), ...steps(-2.15, GLASS_Z[1], 0.02).slice(1)];
  g.push(sheet(zt.map((z) => { const p = topRow(z); return put(along(p, 10, 0, border(z, p)), z); })));
  // (its first row lies on the frame's last one, chord for chord: no crack between them)
  g.push(sheet([...steps(GLASS_Z[1], SPINE_Z, 0.08)].map((z, i) => put(along(i ? topRow(z) : along(topRow(z), 10), 20), z))));
  g.push(sheet(steps(SPINE_Z, FAIR_Z, 0.11).map((z) => put(along(topRow(z), 20), z))));
  // behind the wing: round both engines
  const za = [SHELF_Z + 0.035, ...steps(5.78, END_Z, 0.06)], full = [...put(lowRow(SHELF_Z), SHELF_Z), ...put(filRow(SHELF_Z), SHELF_Z), ...put(sideRow(SHELF_Z), SHELF_Z).slice(1)];
  g.push(zip(full, put(aftRow(za[0]), za[0])), sheet(za.map((z) => put(aftRow(z), z))));
  const inn = intake(), tl = tailPiece();
  g.push(inn.skin, tl.skin);
  const skin = creased(join(g.flatMap(pair)));
  const gz = zt.filter((z) => z < GLASS_Z[1] - 0.004), glass = (out = 0) => { const q = clearView(gz.map((z) => put(glassRow(z, 18), z))); if (out) push(q, out); return q; };
  return { skin, glass, duct: join(pair(inn.duct)), lining: join(pair(tl.lining)), fan: inn.fan };
}

/** the middle of each engine, and where its nozzle's ring starts */
export const ENGINE = { x: 0.51, y: -0.04, r: 0.447 } as const;
/** the end of the fin's housing */
export const FAIR_Z = 6.72;
/** What stands between the two nozzles: the deck runs on aft to a blunt end beside the housing, hollow beside each nozzle. And the dark wall that closes the body round them. */
function tailPiece(): { skin: THREE.BufferGeometry; lining: THREE.BufferGeometry } {
  const R = keys([[END_Z, 0.462], [6.45, 0.474], [6.6, 0.492], [6.75, 0.52]]), DECK_Y = (z: number) => hous(Math.min(z, FAIR_Z))[0];
  // (from the housing's foot out over the deck, down beside the nozzle, and in under it to the middle)
  const row = (z: number): P3[] => {
    const h = DECK_Y(z), r = R(z), y0 = h[1], a0 = Math.asin(clamp((y0 - ENGINE.y) / r)), p: P2[] = [[h[0], y0]], xk = ENGINE.x - Math.cos(a0) * r, bottom = -0.33;
    const a1 = Math.asin(Math.max(-1, (bottom - ENGINE.y) / r));
    for (let i = 1; i <= 3; i++) p.push([mix(h[0], xk, i / 3), y0]);
    for (let i = 1; i <= 14; i++) { const a = mix(a0, a1, i / 14); p.push([ENGINE.x - Math.cos(a) * r, ENGINE.y + Math.sin(a) * r]); }
    p.push([0, bottom - 0.004]);
    return put(p, z).map(([x, y, q]): P3 => [Math.max(0, x), y, q]);
  };
  const zs = steps(END_Z - 0.02, 6.72, 0.1), rows = zs.map((z) => row(z).reverse()), e = last(rows);
  // (the flat plate that closes it, and the housing above it)
  const shut = [...e, ...put(topRow(FAIR_Z), FAIR_Z)], cap = zip(shut, shut.map((p): P3 => [0, p[1], p[2]]));
  // (round the nozzles, just inside the skin's end)
  const round = aftRow(END_Z - 0.03).filter((p) => p[0] > 0.02), foot = last(round)[1], ring: P2[] = [...round, ...[1, 0.75, 0.5, 0.25, 0].map((t): P2 => [0, mix(round[0][1], foot, t)]), round[0]], wall = sheet(ring.map(([x, y]): P3[] => { const a = Math.atan2(y - ENGINE.y, x - ENGINE.x); return [[x, y, END_Z - 0.03], [ENGINE.x + Math.cos(a) * 0.4, ENGINE.y + Math.sin(a) * 0.4, END_Z - 0.06]]; }));
  return { skin: join([sheet(rows, false), cap]), lining: join([wall]) };
}

// --- the wings, the foreplanes and the fin -------------------------------------------------------------------------------------------------

const plane = (f: Foil, le: Fn, te: Fn): Plane => {
  const xs = f.x.map((v) => v / 1000), half = (t: number[][]) => { const c = DEPTH.map((_, j) => through(xs, t.map((r) => r[j] / 1000), true)); return (x: number) => c.map((q) => q(x)); };
  return { le, te, lo: half(f.lo), hi: half(f.hi) };
};
const ROOTS = DEPTH.map(Math.sqrt), inDepth = (v: number[], c: number) => through(ROOTS, v)(Math.sqrt(Math.max(0, c)));
/** the lower and upper side at x out and a depth c (0 leading edge, 1 trailing edge) */
export const foilAt = (p: Plane, x: number, c: number): P2 => [inDepth(p.lo(x), c), inDepth(p.hi(x), c)];
export const depthOf = (p: Plane, x: number, z: number) => (z - p.le(x)) / (p.te(x) - p.le(x));
/** the wing: one straight 53-degree leading edge from the body out to the pod at its tip */
export const WING_IN = 0.88, TIP = 5.27, ROOT = 1.243;
export const wing = plane(WING, (x) => -1.03 + 1.345 * (x - 1.75), (x) => 5.08 - 0.0488 * (x - 1.3));
export const canard = plane(CANARD, (x) => -5.154 + 1.022 * (x - 0.98), (x) => -4.06 + 0.277 * (x - 0.98));
export const CANARD_IN = 0.5, CANARD_TIP = 1.915;
export const fin = plane(FIN, (y) => 3.864 + 1.387 * (y - 1.18), (y) => 6.865 + 0.4886 * (y - 1.18));
const pointOf = (p: Plane): Point => (x, c) => { const z = mix(p.le(x), p.te(x), c), [a, b] = foilAt(p, x, c); if (c <= 0) { const m = (a + b) / 2; return [[x, m, z], [x, m, z]]; } return [[x, a, z], [x, b, z]]; };
export const wingPoint = pointOf(wing), canardPoint = pointOf(canard);
/** the hinge lines: the slats' (from SLAT[0] out to SLAT[1]) and the flaperons' (split at FLAPS[1]) */
export const SLAT: P2 = [1.77, 5.08], FLAPS = [1.256, 3.205, 5.215] as const;
export const slatHinge = (x: number) => wing.le(x) + 0.63 - 0.1235 * (x - 1.8), flapHinge = (x: number) => 4.2 + 0.0688 * (x - 1.27);

/** the fin by height; its top is cut to the round cap's line */
export const FIN_TOP = 3.61, CAP_Y = 3.275;
export const RUDDER = { y0: 0.79, y1: 3.125, hinge: (y: number) => 5.755 + 0.672 * (y - 0.86) };
/** the top's outline over the last hand's breadth: how high it is at z */
const CAP = keys([[6.7, 3.354], [6.877, 3.354], [7, 3.443], [7.07, 3.496], [7.2, 3.572], [7.3, 3.602], [7.42, 3.609], [7.6, 3.6], [7.75, 3.57], [7.87, 3.535], [8, 3.494]], true);
export const finPoint: Point = (y, c) => {
  // (above CAP_Y every station's points lie as far up to the cap's outline as the station is)
  const h = Math.min(y, CAP_Y), z0 = fin.le(h), z = mix(z0, fin.te(h), c), k = clamp((y - CAP_Y) / (FIN_TOP - CAP_Y));
  const t = foilAt(fin, h, c)[1];
  if (!k) return c <= 0 ? [[0, y, z], [0, y, z]] : [[-t, y, z], [t, y, z]];
  const zt = z + k * 0.107, up = mix(h, CAP(zt), k), w = c <= 0 ? 0 : t * Math.sqrt(Math.max(0, 1 - k ** 3));
  return [[-w, up, zt], [w, up, zt]];
};
export const finDepth = (y: number, z: number) => (z - fin.le(y)) / (fin.te(y) - fin.le(y));

// --- places on the skin, for the parts that sit on it --------------------------------------------------------------------------------------

/** the outline's right half at z, belly to top (the wing's root closed) */
export function outline(z: number): P2[] {
  if (z <= GLASS_Z[0]) return foreRow(Math.max(z, -7.93));
  if (z < LIP_Z) return [...foreRow(z), ...topRow(z).slice(1)];
  if (z < BODY_Z) { const f = foreRow(z), b = last(filRow(z)), k = f.findIndex((p) => p[1] > b[1] + 0.004 && p[0] > b[0] - 0.02); return [...lowRow(z), ...filRow(z), ...f.slice(k), ...topRow(z).slice(1)]; }
  if (z <= SHELF_Z) return [...lowRow(z), ...filRow(z), ...sideRow(z).slice(1), ...topRow(z).slice(1)];
  return [...aftRow(Math.min(z, END_Z)), ...topRow(Math.min(z, FAIR_Z)).slice(1)];
}
const kept = new Map<number, P2[]>();
/** the outline at a whole centimetre, kept */
export function section(cm: number): P2[] {
  let r = kept.get(cm);
  if (!r) kept.set(cm, (r = roughly(2, () => outline(cm / 100))));
  return r;
}
/** the body's height at x across and z along: its upper or its lower skin (from the two sections beside it) */
export function skinY(x: number, z: number, up: boolean): number {
  const q = z * 100, k = Math.floor(q + 1e-7), f = q - k, ax = Math.abs(x), a = heightAt(section(k), ax, up);
  if (f < 1e-6) return a;
  const b = heightAt(section(k + 1), ax, up);
  return Number.isFinite(a) && Number.isFinite(b) ? mix(a, b, f) : heightAt(outline(z), ax, up);
}
/** the ramp's and the forebody's own underside, which the outline leaves out where the box hides it */
export const chinY = (x: number, z: number) => heightAt(foreRow(z), Math.abs(x), false);
/** how far out the body's side is at height y (the outermost skin) */
export function skinX(y: number, z: number): number {
  const r = section(Math.round(z * 100));
  let best = 0;
  for (let i = 0; i + 1 < r.length; i++) {
    const [a, b] = [r[i], r[i + 1]];
    if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue;
    best = Math.max(best, mix(a[0], b[0], (y - a[1]) / (b[1] - a[1])));
  }
  return best;
}
export { mesh };
