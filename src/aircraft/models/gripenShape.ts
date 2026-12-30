// The Gripen E's shape: the body, the two intakes beside it, the wings, foreplanes and the fin, built from the numbers in gripenSkin.ts.
//
// Those were measured on a 3D model on Sketchfab, "JAS39E Gripen (War Thunder)" by KojfDiscord (CC Attribution), which comes out at the
// real jet's 15.2 m by 8.6 m. The production jets carry broader elevons with one straight trailing edge, which that model doesn't have yet:
// their edge was measured on a photograph of 396034 on Wikimedia Commons, as was everything about the landing gear when it is down.
//
// The body is a set of strips that run along the jet between two of its edges (the glass's foot, the spine's foot, the joint with the
// wing, the wheel bay's bulge), so the edges stay sharp and everything between them smooth. Strips share their border points.

import * as THREE from 'three';
import { P2, P3, join, mirror } from './kit';
import { creased } from './f16Shape';
import { through, fine, roughly, steps, sheet, zip, lid, clearView, push, heightAt, Point, Plane } from './f35aShape';
import { NOSE, SIDE, TOP, CUP, CLO, UPF, UPS, LOA, LOB, SPI, DOR, WING, WING_OUT, CANARD, FIN, FIN_TIP, DEPTH, Strip, Foil } from './gripenSkin';

export { creased } from './f16Shape';
export { sheet, zip, stretch, steps, through, push, mesh, lid } from './f35aShape';

type Fn = (t: number) => number;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u); };
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const put = (r: P2[], z: number): P3[] => r.map(([x, y]) => [x, y, z]);
const last = <T>(a: T[]): T => a[a.length - 1];
/** a smooth line through [t, value] pairs */
export const keys = (k: readonly P2[], on = false): Fn => through(k.map((p) => p[0]), k.map((p) => p[1]), on);
/** straight lines between [t, value] pairs */
export const poly = (k: readonly P2[]): Fn => (t) => { let i = 0; while (i < k.length - 2 && k[i + 1][0] < t) i++; return mix(k[i][1], k[i + 1][1], clamp((t - k[i][0]) / (k[i + 1][0] - k[i][0]))); };

// --- the strips -----------------------------------------------------------------------------------------------------------------------

type StripAt = (z: number) => P2[];
/** the curves through() would draw for a strip's numbers, all of them read at once; from the lower edge to the upper one, or the other way with `turn` */
export const strip = (o: Strip, turn = false): StripAt => {
  const zs = o.z.map((z) => z / 1000), n = zs.length, w = o.p[0].length, ys = o.p.map((r) => r.map((q) => q / 10000));
  const slope = ys.map((_, i) => {
    const j = Math.max(1, Math.min(n - 2, i)), h0 = zs[j] - zs[j - 1], h1 = zs[j + 1] - zs[j];
    return range(w, (c) => { const d0 = (ys[j][c] - ys[j - 1][c]) / h0, d1 = (ys[j + 1][c] - ys[j][c]) / h1; return i < j ? d0 - ((d1 - d0) * h0) / (h0 + h1) : i > j ? d1 + ((d1 - d0) * h1) / (h0 + h1) : (d0 * h1 + d1 * h0) / (h0 + h1); });
  });
  return (z) => {
    const out: P2[] = [];
    if (z <= zs[0] || z >= zs[n - 1]) { const y = ys[z <= zs[0] ? 0 : n - 1]; for (let c = 0; c < w; c += 2) out.push([y[c], y[c + 1]]); return turn ? out.reverse() : out; }
    let a = 0, b = n - 1;
    while (b - a > 1) { const k = (a + b) >> 1; if (zs[k] <= z) a = k; else b = k; }
    const h = zs[b] - zs[a], u = (z - zs[a]) / h, u2 = u * u, u3 = u2 * u, p = 2 * u3 - 3 * u2 + 1, q = (u3 - 2 * u2 + u) * h, r = 3 * u2 - 2 * u3, s = (u3 - u2) * h, ya = ys[a], yb = ys[b], ma = slope[a], mb = slope[b];
    for (let c = 0; c < w; c += 2) out.push([p * ya[c] + q * ma[c] + r * yb[c] + s * mb[c], p * ya[c + 1] + q * ma[c + 1] + r * yb[c + 1] + s * mb[c + 1]]);
    return turn ? out.reverse() : out;
  };
};
/** the last few thousand answers of a function of z, kept (they are shared: read them, don't write in them) */
export const lately = <T>(f: (z: number) => T): ((z: number) => T) => { const m = new Map<number, T>(); return (z) => { let r = m.get(z); if (r === undefined) { if (m.size > 6000) m.clear(); m.set(z, (r = f(z))); } return r; }; };
const nose = strip(NOSE), side = strip(SIDE), top = strip(TOP), cup = strip(CUP, true), clo = strip(CLO, true), upf = strip(UPF, true), ups = strip(UPS, true), loa = strip(LOA, true), lob = strip(LOB, true), spi = strip(SPI), dor = strip(DOR);

/** the places along the jet where one part of the body ends and the next begins: the nose, the glass (its front tip and its rear edge), the intake's joint with the deck and with the belly, the hump's open end, the wheel bays' bulge, the scoop at the fin's foot, the rudder, the engine's ring */
export const NOSE_Z = -6.66, GLASS_Z: P2 = [-4.475, -1.716], DECK_Z = -1.62, BELLY_Z = -0.95, HUMP_Z = -0.45, BULGE_Z = 0.4, SCOOP_Z = 3.32, STUB_Z = 6.2, END_Z = 7.17;
/** where the wing leaves the body, and the engine's middle at the tail */
export const WING_IN = 0.94, ENGINE = { y: 0.15, z: END_Z } as const;

/** `n` + 1 points evenly along a line of points */
export function along(p: P2[], n: number, from = 0, to = 1): P2[] {
  const L = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const T = last(L);
  let i = 0;
  return range(n + 1, (k) => { const s = T * mix(from, to, k / n); while (i < p.length - 2 && L[i + 1] < s) i++; const u = (s - L[i]) / (L[i + 1] - L[i] || 1); return [mix(p[i][0], p[i + 1][0], u), mix(p[i][1], p[i + 1][1], u)]; });
}
/** how far along a line of points each of them lies (0 to 1), and the points of a line at such places */
const shares = (p: P2[]): number[] => { const L = [0]; for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return L.map((l) => l / last(L)); };
const at = (p: P2[], s: number[]): P2[] => { const L = shares(p); let i = 0; return s.map((t) => { while (i < p.length - 2 && L[i + 1] < t) i++; const u = clamp((t - L[i]) / (L[i + 1] - L[i] || 1)); return [mix(p[i][0], p[i + 1][0], u), mix(p[i][1], p[i + 1][1], u)]; }); };
const length = (p: P2[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return l; };

// (the edges. The body's rear end is a true circle: everything runs into it over the last hand's breadths)
const RING = keys([[6.7, 0.53], [6.84, 0.521], [6.92, 0.5095], [7, 0.497], [7.08, 0.4845], [END_Z, 0.472]]);
const round = ([x, y]: P2, z: number): P2 => { const k = ease((z - 6.62) / 0.24); if (k <= 0) return [x, y]; const l = Math.hypot(x, y - ENGINE.y) || 1, s = mix(1, RING(Math.max(6.7, z)) / l, k); return [x * s, ENGINE.y + (y - ENGINE.y) * s]; };
/** (over its first 28 cm the glass keeps one shape and only grows: its tip runs out round) */
const TIP_END = -4.2, TIP_G = keys([[GLASS_Z[0], 0], [-4.467, 0.05], [-4.455, 0.081], [-4.43, 0.122], [-4.4, 0.158], [-4.35, 0.203], [-4.3, 0.234], [-4.25, 0.25], [TIP_END, top(TIP_END)[0][0]]]), TIP_GY = keys([[GLASS_Z[0], 0.372], [-4.46, 0.3695], [-4.42, 0.3705], [-4.35, 0.3735], [TIP_END, top(TIP_END)[0][1]]]), TIP_TOP = keys([[GLASS_Z[0], 0.373], [-4.4, 0.4155], [-4.3, 0.4725], [TIP_END, last(top(TIP_END))[1]]]);
const TIP_SHAPE = ((): P2[] => { const r = top(TIP_END), g = r[0], h = last(r)[1] - g[1]; return r.map(([x, y]): P2 => [x / g[0], (y - g[1]) / h]); })();
const canopy: StripAt = (z) => { if (z >= TIP_END) return top(z); const w = TIP_G(z), y = TIP_GY(z), h = TIP_TOP(z) - y; return TIP_SHAPE.map(([a, b]): P2 => [a * w, y + b * h]); };
/** the foot of the glass, and behind it of the hump */
const G: StripAt = (z) => [canopy(z)[0]];
/** the hump's flare on the deck */
const F = (z: number): P2 => last(upf(z));
/** the spine's foot, and behind it that of the fairing at the fin's foot */
export const S = (z: number): P2 => (z < SCOOP_Z ? spi(z)[0] : z <= STUB_Z ? dor(z)[0] : round(last(ups(z)), z));
/** the joint with the wing: where the upper and where the lower skin leaves the body */
export const Ju = (z: number): P2 => (z <= DECK_Z ? cup(z)[0] : z <= HUMP_Z ? upf(z)[0] : round(ups(z)[0], z));
export const Jl = (z: number): P2 => (z <= -0.55 ? Ju(z) : z < BULGE_Z ? last(lob(z)) : round(last(loa(z)), z));
/** the edge between the wheel bay's bulge (later the tail's shelf) and the belly */
const M = (z: number): P2 => round(loa(z)[0], z);
/** the intake box's inner corners, above and below */
const A = (z: number): P2 => last(cup(z)), B = (z: number): P2 => clo(z)[0];

/** (ahead of the first measured section the radome's tip runs out round into the probe) */
const TIP_R = keys([[-6.66, 0.2], [-6.63, 0.235], [-6.6, 0.33], [-6.56, 0.6], [-6.52, 0.88], [-6.5, 1]]), TIP_Y = keys([[-6.66, -0.2665], [-6.6, -0.2625], [-6.5, -0.261]]);
/** (the measured sections are flat between their shoulder and the middle; just ahead of the glass the real back is rounder) */
const CROWN = keys([[-4.95, 0], [-4.8, 0.0025], [-4.7, 0.005], [-4.6, 0.0098], [-4.55, 0.0115], [GLASS_Z[0], 0.0105], [-4.46, 0.004], [-4.42, 0.003], [-4.38, 0]]);
const crowned = (r: P2[], z: number): P2[] => { const c = z > -4.95 && z < -4.38 ? CROWN(z) : 0, x0 = last(r)[0]; return c ? r.map(([x, y]): P2 => [x, y > 0.2 && x < 0.31 ? y + c * Math.sin(Math.PI * clamp((x - x0) / (0.31 - x0))) ** 2 : y]) : r; };
const noseRow = (z: number): P2[] => { let r = nose(z); r[0][0] = 0; last(r)[0] = 0; if (z < -6.5) { const c = (r[0][1] + last(r)[1]) / 2, k = TIP_R(z); r = r.map(([x, y]): P2 => [x * k, TIP_Y(z) + (y - c) * k]); } return crowned(fine(r, 2), z); };
/** how far up a line of points it passes the shoulder below the glass */
const shoulder = (p: P2[]): number => { let l = 0; for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (p[i][1] > 0.2 && p[i][0] < 0.29) return l + (d * clamp((p[i - 1][0] - 0.29) / (p[i - 1][0] - p[i][0] || 1))); l += d; } return l; };
/** Beside the glass's round tip a section's upper end draws out fast. Its points take their new places over the next 90 cm: the skin would ripple if they all slid at once. */
const settled = (p: P2[], z: number, ref: () => P2[], close = p): P2[] => {
  if (z <= GLASS_Z[0] + 1e-6 || z > -3.575) return p;
  const r = ref(), k = ease((z - GLASS_Z[0]) / 0.9), T = length(close), T0 = length(r), l = shoulder(close), l0 = shoulder(r), s = shares(p);
  return at(close, shares(r).map((u, i) => { const v = u * T0; return mix((v < l0 ? (v * l) / l0 : l + ((v - l0) * (T - l)) / (T0 - l0)) / T, s[i], k); }));
};
/** the fuselage's side, from the keel to the foot of the glass */
const sideRaw = (z: number, n = 1): P2[] => { const r = side(z); r[0][0] = 0; r[r.length - 1] = G(z)[0]; return crowned(fine(r, n), z); };
const sideRow = (z: number): P2[] => (z < -3.575 ? settled(sideRaw(z), z, () => sideRaw(GLASS_Z[0]), sideRaw(z, 4)) : sideRaw(z));
/** cut a line of points in two where it passes the height y going up (the last time it does) */
function cutUp(r: P2[], at: P2): [P2[], P2[]] { let i = r.length - 1; while (i > 0 && r[i - 1][1] >= at[1]) i--; return [[...r.slice(0, i), at], [at, ...r.slice(i)]]; }
/** the same side behind the place where the intakes join it: what lies under the deck, and what shows above it */
const lowRow = (z: number): P2[] => along(cutUp(sideRow(z), F(z))[0], 22);
const neckRow = (z: number): P2[] => { const r = cutUp(sideRow(z), F(z))[1]; return along(r, 7); };
const topRow = (z: number): P2[] => { const r = canopy(z); last(r)[0] = 0; return fine(r, 1); };
const cupRow = (z: number): P2[] => fine(cup(z), 1);
const cloRow = (z: number): P2[] => { const r = clo(z); r[r.length - 1] = Ju(z); return fine(r, 1); };
const deckRow = (z: number): P2[] => fine(upf(z), 1);
const backRow = (z: number): P2[] => { const r = ups(z).map((p) => round(p, z)); r[r.length - 1] = S(z); return fine(r, 1); };
/** (it narrows toward the hump, between the walls of the trays there) */
const SPINE_IN = keys([[-0.5, 0.6], [-0.4, 0.68], [-0.3, 0.81], [-0.2, 0.92], [-0.1, 0.98], [0, 1], [0.1, 1]]);
const spineRow = (z: number): P2[] => { const r = spi(z); last(r)[0] = 0; const k = z < 0 ? SPINE_IN(z) : 1; return fine(k < 1 ? r.map((p, i): P2 => (i ? [p[0] * k, p[1]] : [p[0], p[1] - 0.012 * clamp(-z / 0.1)])) : r, 1); };
const footRow = (z: number): P2[] => { const r = dor(z); last(r)[0] = 0; return fine(r, 1); };
const loaRow = (z: number): P2[] => fine(loa(z).map((p) => round(p, z)), 1);
const lobRow = (z: number): P2[] => { const r = lob(z).map((p) => round(p, z)); r[0][0] = 0; r[r.length - 1] = z < BULGE_Z ? Jl(z) : M(z); return fine(r, 1); };
/** the body's edge between the wing's two sides */
const wallRow = (z: number): P2[] => { const a = Jl(z), b = Ju(z); return range(5, (i): P2 => [mix(a[0], b[0], i / 4), mix(a[1], b[1], i / 4)]); };

// --- the gun's trough -----------------------------------------------------------------------------------------------------------------

/** the gun under the left side: the trough's middle line and radius, and how far it reaches */
export const GUN = { x: -0.405, y: -0.465, r: 0.078, z0: -4.55, z1: -2.86 } as const;
/** the left side's section with the trough cut into it: from the keel to the trough, through it, on to the glass's foot */
const troughRow = (z: number): P2[] => { const r = troughRaw(z); return [...r.slice(0, 24), ...settled(r.slice(24), z, () => troughRaw(GLASS_Z[0]).slice(24))]; };
function troughRaw(z: number): P2[] {
  const r = along(sideRaw(z, z < -3.575 ? 4 : 1), 90), c: P2 = [-GUN.x, GUN.y], R = GUN.r * ease((z - GUN.z0) / 0.35 + 0.12), d = r.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
  let i0 = d.findIndex((v) => v < R), i1 = i0;
  if (i0 < 0 || z > GUN.z1 + 1e-6) { i0 = d.indexOf(Math.min(...d)); const p = r[i0]; return [...along(r.slice(0, i0 + 1), 14), ...range(9, (): P2 => [p[0], p[1]]), ...along(r.slice(i0), 26)]; }
  while (i1 < r.length - 1 && d[i1 + 1] < R) i1++;
  const hit = (a: P2, b: P2): P2 => { let u = 0, v = 1; for (let k = 0; k < 18; k++) { const m = (u + v) / 2; if (Math.hypot(mix(a[0], b[0], m) - c[0], mix(a[1], b[1], m) - c[1]) > R) u = m; else v = m; } return [mix(a[0], b[0], v), mix(a[1], b[1], v)]; };
  const p = hit(r[i0 - 1], r[i0]), q = hit(r[i1 + 1], r[i1]), a = Math.atan2(p[1] - c[1], p[0] - c[0]);
  let b = Math.atan2(q[1] - c[1], q[0] - c[0]);
  // (through the body's side of the circle: over the top and the inside)
  while (b > a) b -= 2 * Math.PI;
  return [...along([...r.slice(0, i0), p], 14), ...range(9, (i): P2 => { const w = mix(a, b, (i + 1) / 10); return [c[0] + Math.cos(w) * R, c[1] + Math.sin(w) * R]; }), ...along([q, ...r.slice(i1 + 1)], 26)];
}

// --- the glass ------------------------------------------------------------------------------------------------------------------------

/** (the first hand's breadth of its tip is metal) */
const GLASS_F = -4.44;
/** how wide the painted frame is at the glass's foot (measured up along the glass) */
const FRAME = keys([[-4.475, 0.0015], [-4.4, 0.003], [-4.2, 0.006], [-3.6, 0.008], [-3.4, 0.01], [-3.26, 0.02], [-3.1, 0.046], [-2.9, 0.05], [-2.5, 0.048], [-2.1, 0.048], [-1.8, 0.05], [-1.7, 0.05]]);
const border = (z: number, p: P2[]) => (z >= GLASS_Z[1] ? 1 : clamp(FRAME(z) / Math.max(1e-6, length(p))));
/** the frame below the glass's edge at z, from its foot up; and the glass over it to the top */
export const frameRow = (z: number, n = 3): P2[] => { const p = topRow(z); return along(p, n, 0, border(z, p)); };
export const glassRow = (z: number, n = 16): P2[] => { const p = topRow(z), b = border(z, p); return along(p, n, b, 1); };
/** the bow between the windscreen and the canopy: its front and its rear edge by height (it leans back towards its foot) */
export const BOW: [Fn, Fn] = [keys([[0.44, -3.205], [0.54, -3.252], [0.64, -3.307], [0.74, -3.357], [0.84, -3.409], [0.9, -3.44], [0.96, -3.475]], true), keys([[0.44, -3.152], [0.54, -3.203], [0.64, -3.258], [0.74, -3.308], [0.84, -3.358], [0.9, -3.388], [0.96, -3.42]], true)];
export const BOW_Z = -3.33;
/** where the glass is at height y on the right side at z */
export function glassX(y: number, z: number): number { const r = topRow(z); for (let i = 0; i + 1 < r.length; i++) if (r[i][1] <= y && r[i + 1][1] >= y) return mix(r[i][0], r[i + 1][0], (y - r[i][1]) / (r[i + 1][1] - r[i][1] || 1)); return y < r[0][1] ? r[0][0] : 0; }
/** The canopy's surface from foot to foot over the top between two leaning edges (z by height), `out` off it (one number for each row). */
export function hoop(a: Fn, b: Fn, out: number[], n = 40, ws: number[] = out.map((_, i) => i / (out.length - 1))): THREE.BufferGeometry {
  const rows = out.map((o, i): P3[] => {
    const w = ws[i], line: P3[] = [];
    // (each point: a share of the way up its own leaning section)
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * 2 - 1, s = 1 - Math.abs(t);
      let z = BOW_Z, p: P2 = [0, 0], q: P2 = [0, 1];
      for (let it = 0; it < 24; it++) { const r = topRow(z), m = r.length - 1, v = s * m, j = Math.min(m - 1, Math.floor(v)); p = [mix(r[j][0], r[j + 1][0], v - j), mix(r[j][1], r[j + 1][1], v - j)]; const c = r[Math.max(0, j - 2)], d = r[Math.min(m, j + 3)], l = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1; q = [(d[1] - c[1]) / l, -(d[0] - c[0]) / l]; z = mix(a(p[1]), b(p[1]), w); }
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

// --- the intakes ----------------------------------------------------------------------------------------------------------------------

/** the fan's face, the one both ducts lead to, on the jet's middle line */
export const FAN = { y: 0.08, z: 2.95, r: 0.405 } as const;
/** the plate between the intake and the fuselage: how far ahead it reaches at height y (a point in front, its top and bottom swept back) */
const plateZ = poly([[-0.4, -2.535], [-0.33, -2.565], [0.07, -2.815], [0.286, -2.635], [0.31, -2.62]]);
/** the outer walls' front edge: raked, the upper lip well ahead of the lower one */
const lipZ = (y: number) => mix(-2.42, -2.625, clamp((y + 0.36) / 0.65));
/** the wedge that fills the channel between the plate and the fuselage: its upper and its lower face (they part at its front edge) */
const WEDGE_UP = keys([[-2.46, 0.06], [-2.4, 0.095], [-2.2, 0.185], [-1.9, 0.325], [-1.7, 0.41], [DECK_Z, 0.436]]), WEDGE_DOWN = keys([[-2.46, 0.06], [-2.4, 0.04], [-2.2, -0.015], [-1.9, -0.155], [-1.7, -0.255], [-1.5, -0.36], [-1.3, -0.43], [-1.1, -0.476], [BELLY_Z, -0.4965]]);
const WALL_X = 0.562;

export interface Intake { skin: THREE.BufferGeometry; duct: THREE.BufferGeometry }
/** the intake, right side: box, plate, lip and wedge (skin), and the duct that runs in to its half of the fan */
function intake(Z: number[]): Intake {
  const g: THREE.BufferGeometry[] = [], R = 6, zs = [-2.82, -2.76, -2.7, ...steps(-2.625, -2.36, 0.045), ...Z.filter((z) => z > -2.34)];
  // one closed section: up the inner wall, over the top and down the outer one, back along the bottom
  const wall = (z: number): P2[] => { const a = B(z), b = A(z); return range(9, (i): P2 => [WALL_X, mix(a[1], b[1], i / 8)]); };
  const loopAt = (z: number): P2[] => { const up = cupRow(z).reverse().slice(1); up[up.length - 1] = Ju(z); return [...wall(z), ...up, ...cloRow(z).reverse().slice(1)]; };
  const L0 = loopAt(-2.6), n = L0.length, nw = 9, nc = nw + cupRow(-2.6).length - 1;
  const front = L0.map((p, i) => (i < nw ? plateZ(p[1]) : i === n - 1 ? plateZ(p[1]) : lipZ(p[1])));
  // (each point's line starts at the front edge and runs back over the stations behind it)
  const at = (i: number, z: number): P3 => { const q = Math.max(z, front[i]), p = loopAt2(q)[i]; return [p[0], p[1], q]; }, loopAt2 = lately(loopAt);
  const part = (i0: number, i1: number, z1: number) => { const q = zs.filter((z) => z <= z1 + 1e-6); g.push(sheet(q.map((z) => range(i1 - i0 + 1, (k) => at(i0 + k, z))), true)); };
  part(0, nw - 1, BELLY_Z); part(nw - 1, nc - 1, DECK_Z); part(nc - 1, n - 1, BELLY_Z);
  // inside: the same section pushed in by the walls' thickness, which grows from the edge back
  const box = (z: number) => { const a = A(z), b = B(z), j = Ju(z)[0]; return { x: (WALL_X + j) / 2, y: (a[1] + b[1]) / 2, w: (j - WALL_X) / 2, h: (a[1] - b[1]) / 2 }; };
  const thick = (d: number) => mix(0.012, 0.05, ease(d / 0.55)), inner = (i: number, z: number): P3 => { const q = Math.max(z, front[i]), p = loopAt2(q)[i], c = box(q), t = i < nw ? 0.012 + 0.03 * ease((q - front[i]) / 0.8) : thick(q - front[i]); return [c.x + (p[0] - c.x) * (1 - t / c.w), c.y + (p[1] - c.y) * (1 - t / c.h), q]; };
  // the lip: half round from the outside to the inside, facing ahead
  g.push(sheet(range(R + 1, (k) => { const w = (Math.PI * k) / R, u = (1 - Math.cos(w)) / 2, s = Math.sin(w); return range(n + 1, (j): P3 => { const i = j % n, a = at(i, -9), b = inner(i, -9), d = 0.25 * Math.hypot(a[0] - b[0], a[1] - b[1]); return [mix(a[0], b[0], u), mix(a[1], b[1], u), a[2] - d * s]; }); })));
  // the wedge in the channel
  const wz = steps(-2.46, DECK_Z, 0.09), join0 = (z: number) => { const k = ease((z + 1.8) / 0.18), f = F(DECK_Z), a = A(z); return range(5, (i): P2 => { const u = i / 4, x = mix(0.4, WALL_X + 0.004, u); return [x, mix(WEDGE_UP(z), mix(f[1], a[1], clamp((x - f[0]) / (a[0] - f[0]))), k)]; }); };
  g.push(sheet(wz.map((z) => put(join0(z), z)), true));
  // (its lower side starts inside the fuselage's, which draws in toward the belly)
  const root = (z: number) => { const y = WEDGE_DOWN(z), r = side(z), i = Math.max(1, r.findIndex((p) => p[1] > y)), [a, b] = [r[i - 1], r[i]]; return Math.min(0.4, mix(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1]))) - 0.006); };
  g.push(sheet([...steps(-2.46, BELLY_Z, 0.09)].map((z) => [root(z), 0.48, WALL_X + 0.004].map((x): P3 => [x, WEDGE_DOWN(z), z]))));
  // the duct: from the lip in, then turning from the box's shape to its half of the round fan
  const duct: THREE.BufferGeometry[] = [], z0 = -2.05, za = [-2.82, -2.76, -2.7, ...steps(-2.625, z0, 0.07)];
  duct.push(sheet(za.map((z) => range(n + 1, (j) => inner(j % n, z)))));
  const c0 = box(z0), ring0 = range(n, (i) => inner(i, z0)), th = ring0.map((p) => Math.atan2(p[1] - c0.y, p[0] - c0.x)), cx = 0.19;
  // (the half disc as seen from its middle: the round side out, the flat wall 12 mm from the jet's middle line)
  const half = (w: number): P2 => { const c = Math.cos(w), s = Math.sin(w), b = cx * c, k = -b + Math.sqrt(b * b + FAN.r * FAN.r - cx * cx), t = c < 0 ? Math.min(k, (0.012 - cx) / c) : k; return [cx + c * t, FAN.y + s * t]; };
  duct.push(sheet([...steps(z0, FAN.z - 0.02, 0.17)].map((z) => {
    // (it stays clear of the fuselage's side as far as the belly's joint, then passes inside the wheel bays)
    const w = clamp((z - z0) / 3.4), way = ease((z + 1.06) / 1.5), turn = ease((z + 0.9) / 3.2), x = mix(c0.x, cx, way), y = mix(c0.y, FAN.y, ease(w)), wide = 1;
    return range(n + 1, (j): P3 => { const p = ring0[j % n], q = half(th[j % n]); return [x + mix((p[0] - c0.x) * wide, q[0] - cx, turn), y + mix((p[1] - c0.y) * wide, q[1] - FAN.y, turn), z]; });
  })));
  return { skin: join(g), duct: join(duct.map((q) => creased(q))) };
}

// --- the wings, the foreplanes and the fin --------------------------------------------------------------------------------------------

export const plane = (f: Foil, le: Fn, te: Fn): Plane => {
  const xs = f.x.map((v) => v / 1000), half = (t: number[][]) => { const c = DEPTH.map((_, j) => through(xs, t.map((r) => r[j] / 1000), true)); return (x: number) => c.map((q) => q(x)); };
  return { le, te, lo: half(f.lo), hi: half(f.hi) };
};
const ROOTS = DEPTH.map(Math.sqrt), inDepth = (v: number[], c: number) => through(ROOTS, v)(Math.sqrt(Math.max(0, c)));
/** the lower and upper side at x out and a depth c (0 leading edge, 1 rear edge) */
export const foilAt = (p: Plane, x: number, c: number): P2 => [inDepth(p.lo(x), c), inDepth(p.hi(x), c)];
export const depthOf = (p: Plane, x: number, z: number) => (z - p.le(x)) / (p.te(x) - p.le(x));
/** the step in the leading edge (outboard of it the wing reaches further ahead), the split between the two elevons, and the tip inside the pod */
export const TOOTH = 3.03, SPLIT = 2.632, TIP = 4.17;
const IN_LE = keys([[0.94, -0.655], [1, -0.535], [1.1, -0.3], [1.2, -0.095], [1.3, 0.07], [1.4, 0.235], [1.5, 0.375], [1.6, 0.515], [1.7, 0.655], [1.9, 0.93], [2.1, 1.2], [2.5, 1.688], [TOOTH, 2.347]], true), OUT_LE = (x: number) => 2.058 + 1.413 * (x - TOOTH);
/** the elevons' hinge line (it steps back at the split) and the wing's straight rear edge */
export const elevonHinge = (x: number) => (x < SPLIT ? 4.155 + 0.0655 * (x - 1) : 4.33 + 0.059 * (x - 2.7));
export const wingRear = (x: number) => 4.745 + 0.163 * (4.1 - x);
const REAR_Y = keys([[0.94, -0.091], [1.55, -0.066], [2.1, -0.051], [2.6, -0.042], [4.1, -0.007]]);
const boxIn = plane(WING, IN_LE, elevonHinge), boxOut = plane(WING_OUT, OUT_LE, elevonHinge);
/** the wing, inboard and outboard of the step: the measured section as far as the elevons' hinge, the elevons a straight wedge behind it */
const wingOf = (p: Plane): { le: Fn; te: Fn; at: (x: number, z: number) => P2; point: Point } => {
  const at = (x: number, z: number): P2 => {
    const h = elevonHinge(x);
    if (z <= h) return foilAt(p, x, clamp(depthOf(p, x, z)));
    const [a, b] = foilAt(p, x, 1), t = clamp((z - h) / (wingRear(x) - h)), y = REAR_Y(x);
    return [mix(a, y - 0.0035, t), mix(b, y + 0.0035, t)];
  };
  return { le: p.le, te: wingRear, at, point: (x, c) => { const z = mix(p.le(x), wingRear(x), c), [a, b] = at(x, z); if (c <= 0) { const m = (a + b) / 2; return [[x, m, z], [x, m, z]]; } return [[x, a, z], [x, b, z]]; } };
};
export const wingIn = wingOf(boxIn), wingOut = wingOf(boxOut);
export const wingLe = (x: number) => (x <= TOOTH ? IN_LE(x) : OUT_LE(x));
/** the wing's lower and upper skin at x out and z along */
export const wingAt = (x: number, z: number): P2 => (x <= TOOTH ? wingIn : wingOut).at(x, z);
/** the leading-edge flaps: the inner and the outer one, and the line they turn about */
export const LEF: readonly P2[] = [[2.084, 2.998], [3.036, 4.018]];
export const lefHinge = (x: number) => 1.624 + 1.0675 * (x - 2.1);
export const ELEVONS: readonly P2[] = [[0.986, SPLIT - 0.005], [SPLIT + 0.005, 4.086]];

/** the foreplane; it turns whole about CANARD_PIVOT, beside a fairing on the intake's shoulder */
export const CANARD_X: P2 = [1.034, 2.305], CANARD_PIVOT: P3 = [1.02, 0.262, -1.2];
export const canard = plane(CANARD, (x) => -2.21 + 1.58 * (x - 1.03), (x) => (x < 1.3 ? -0.36 + (x - 1) * 0.03 : -0.351 + 0.597 * (x - 1.3)));
export const canardPoint: Point = (x, c) => { const z = mix(canard.le(x), canard.te(x), c), [a, b] = foilAt(canard, x, c), m = (a + b) / 2; return c <= 0 ? [[x, m, z], [x, m, z]] : [[x, a, z], [x, b, z]]; };

/** The fin by its height y: `c` runs from the leading edge to the rear one. The rudder turns behind `hinge`, between its two heights. The pod for the jammers sits across the fin at POD_Y; the tip stands on it. */
export const RUDDER = { y0: 0.785, y1: 2.08, hinge: (y: number) => 6.2 + 0.0923 * (y - 0.78) }, POD_Y: P2 = [2.21, 2.35], FIN_TOP = 2.808;
export const finRear = keys([[0.78, 6.91], [2.1, 6.8], [2.8, 6.765]]);
/** (its leading edge ends in a round hollow under the pod) */
export const finLe = (y: number) => (y < 2.12 ? 3.98 + 1.241 * (y - 1) : y < 2.3 ? 5.37 + 0.03 * Math.sin((Math.PI * (y - 2.12)) / 0.1) - 0.5 * Math.max(0, y - 2.17) : 5.716 + 1.241 * (y - 2.4));
const finLow = plane(FIN, (y) => 3.98 + 1.241 * (y - 1), RUDDER.hinge), finTip = plane(FIN_TIP, (y) => 5.716 + 1.241 * (y - 2.4), finRear);
/** the rudder's half thickness at its hinge: it flares out below to meet the fairing at the fin's foot */
const FLARE = keys([[0.78, 0.078], [0.83, 0.062], [0.9, 0.044], [0.96, 0.034], [1.02, 0.03], [1.3, 0.029], [2.1, 0.0265], [2.3, 0.0265]]);
const finHalf = (y: number, z: number): number => {
  if (y > 2.3) return foilAt(finTip, Math.min(2.79, Math.max(2.4, y)), clamp((z - finLe(y)) / (finRear(y) - finLe(y))))[1];
  const h = RUDDER.hinge(y), t = clamp((z - h) / (finRear(y) - h));
  if (z > h) return mix(FLARE(y), 0.004, y < 1 ? t ** 0.8 : t);
  return foilAt(finLow, Math.min(2.05, Math.max(1.02, y)), clamp((z - finLe(y)) / (h - finLe(y))))[1];
};
export const finPoint: Point = (y, c) => { const z = mix(finLe(y), finRear(y), c), t = c <= 0 ? 0 : finHalf(y, z) * (y > 2.79 ? Math.sqrt(Math.max(0, 1 - ((y - 2.79) / 0.018) ** 2)) : 1); return [[-t, y, z], [t, y, z]]; };
export const finDepth = (y: number, z: number) => (z - finLe(y)) / (finRear(y) - finLe(y));

/** the pod across the fin: half width, top and bottom by z */
const FIN_POD = { w: keys([[4.915, 0.004], [4.94, 0.022], [5, 0.034], [5.1, 0.045], [5.2, 0.05], [5.8, 0.048], [6.2, 0.048], [6.6, 0.053], [6.75, 0.048], [6.85, 0.036], [6.93, 0.016], [6.955, 0.003]]), hi: keys([[4.915, 2.292], [4.94, 2.325], [5, 2.343], [5.1, 2.353], [5.2, 2.358], [6.2, 2.35], [6.6, 2.34], [6.75, 2.331], [6.85, 2.315], [6.93, 2.288], [6.955, 2.258]]), lo: keys([[4.915, 2.268], [4.94, 2.246], [5, 2.227], [5.1, 2.208], [5.2, 2.2], [6.2, 2.188], [6.5, 2.182], [6.75, 2.192], [6.85, 2.21], [6.93, 2.232], [6.955, 2.25]]) };
/** where the pale caps at its ends begin */
export const FIN_POD_CAPS: P2 = [5.33, 6.62];
export function finPod(z0: number, z1: number): THREE.BufferGeometry {
  const zs = [4.915, 4.925, 4.94, 4.965, 5, 5.05, 5.1, 5.2, ...FIN_POD_CAPS, ...steps(5.5, 6.4, 0.3), 6.7, 6.75, 6.8, 6.85, 6.9, 6.93, 6.947, 6.955].filter((z) => z >= z0 - 1e-6 && z <= z1 + 1e-6).sort((a, b) => a - b), n = 24;
  const row = (z: number): P3[] => { const w = FIN_POD.w(z), a = FIN_POD.lo(z), b = FIN_POD.hi(z), e = 0.62; return range(n + 1, (i): P3 => { const t = (i / n) * 2 * Math.PI - Math.PI / 2, c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.abs(c) ** e * w, (a + b) / 2 + (Math.sign(s) * Math.abs(s) ** e * (b - a)) / 2, z]; }); };
  const rows = zs.map(row), g = [sheet(rows)];
  if (z0 < 5) g.push(lid(rows[0].slice(0, -1), true));
  if (z1 > 6.9) g.push(lid(last(rows).slice(0, -1), false));
  return join(g);
}

/** the pod at the wing's tip: a flat-sided box with the missile's rail outside, both its ends cut on the slant. `u` runs from its front to its rear face. */
export const POD = { x: 4.29, y: (z: number) => -0.095 + (z - 2.6) * 0.0269 } as const;
const POD_IN = keys([[2.1, 4.036], [2.5, 4.036], [2.8, 4.063], [3.1, 4.133], [3.3, 4.155], [4.2, 4.155], [4.6, 4.13], [4.8, 4.1], [5, 4.065], [5.2, 4.04], [5.4, 4.002], [5.6, 3.99]], true);
export function tipPod(u0: number, u1: number): THREE.BufferGeometry {
  // (a point's front and rear end by how far out it lies)
  const z0 = (x: number) => 2.12 + clamp((x - 4.09) / 0.19) * 0.18, z1 = (x: number) => 5.57 - clamp((x - 4.1) / 0.18) * 0.15;
  const us = [0, 0.004, 0.012, 0.025, 0.04, 0.06, 0.085, 0.115, ...steps(0.15, 0.85, 0.05), 0.885, 0.915, 0.94, 0.96, 0.975, 0.988, 0.996, 1].filter((u) => u >= u0 - 1e-6 && u <= u1 + 1e-6);
  const high = keys([[0, 0.05], [0.004, 0.06], [0.012, 0.071], [0.025, 0.08], [0.04, 0.087], [0.06, 0.094], [0.085, 0.099], [0.115, 0.1], [0.885, 0.1], [0.94, 0.093], [0.96, 0.087], [0.975, 0.08], [0.988, 0.07], [1, 0.05]]);
  const row = (u: number): P3[] => {
    const zi = mix(z0(4.09), z1(4.1), u), xi = POD_IN(zi), h = high(u), k = h / 0.1;
    const loop: P2[] = [[xi, 0], [xi, -0.62 * h], [xi + 0.008, -0.86 * h], [xi + 0.035, -h], [mix(xi, 4.24, 0.5), -h], [4.24, -h], [POD.x, -0.45 * h], [POD.x, 0], [POD.x, 0.45 * h], [4.24, h], [mix(xi, 4.24, 0.5), h], [xi + 0.035, h], [xi + 0.008, 0.86 * h], [xi, 0.62 * h], [xi, 0]];
    return loop.map(([x, y]): P3 => { const q = mix(mix(4.17, x, 0.6), x, Math.min(1, k)), z = mix(z0(q), z1(q), u); return [q, POD.y(z) + y, z]; });
  };
  const rows = us.map(row), g = [sheet(rows)], cap = (r: P3[], turn: boolean) => { const lo = r.slice(0, 8), hi = r.slice(7).reverse(); return sheet(turn ? [hi, lo] : [lo, hi]); };
  if (u0 <= 0) g.push(cap(rows[0], true));
  if (u1 >= 1) g.push(cap(last(rows), false));
  return join(g);
}

/**
 * The pylons' feet that stay under the wing: long flat rails, their tails tapering to a point over the elevons (that part turns with them).
 * `x` across, `w` half as wide, `k` the keel (z, y), `cut` where the elevon takes over.
 */
export const FEET = [
  { x: 1.93, w: 0.065, k: poly([[1.94, -0.055], [1.98, -0.074], [2.2, -0.116], [2.4, -0.135], [2.6, -0.148], [2.8, -0.16], [3, -0.167], [3.4, -0.168], [3.8, -0.176], [4.05, -0.177], [4.25, -0.167], [4.4, -0.151], [4.6, -0.123], [4.8, -0.086], [4.9, -0.058]]), z: [1.94, 4.9], cut: 4.225 },
  { x: 2.91, w: 0.0625, k: poly([[3.06, -0.05], [3.1, -0.09], [3.2, -0.132], [3.4, -0.176], [3.6, -0.2], [3.8, -0.209], [4, -0.21], [4.2, -0.203], [4.4, -0.178], [4.6, -0.144], [4.8, -0.08], [4.86, -0.05]]), z: [3.06, 4.86], cut: 4.335 },
] as const;
export function foot(i: 0 | 1, moving: boolean): THREE.BufferGeometry {
  const { x, w, k, z: [z0, z1], cut } = FEET[i], a = moving ? cut + 0.006 : z0, b = moving ? z1 : cut - 0.006, n = moving ? 12 : 22;
  // (its flanks run parallel, then close to the point)
  const half = (z: number) => w * (z < cut ? 1 : Math.sqrt(Math.max(0, 1 - ((z - cut) / (z1 - cut)) ** 1.5)) * 0.97 + 0.03);
  const row = (z: number): P3[] => { const h = half(z), top = wingAt(x, z)[0] + 0.012, y = Math.min(k(z), top - 0.014); return ([[x + h, top], [x + h, y], [x - h, y], [x - h, top]] as P2[]).map(([p, q]): P3 => [p, q, z]).reverse(); };
  const rows = range(n + 1, (j) => row(mix(a, b, j / n))), end = (r: P3[], turn: boolean) => { const lo = r.slice(0, 2), hi = r.slice(2).reverse(); return sheet(turn ? [lo, hi] : [hi, lo]); };
  return join([sheet(rows), end(rows[0], true), end(last(rows), false)]);
}

// --- the body -------------------------------------------------------------------------------------------------------------------------

export interface Hull { skin: THREE.BufferGeometry; glass: (out?: number) => THREE.BufferGeometry; duct: THREE.BufferGeometry; dark: THREE.BufferGeometry }
const pair = (g: THREE.BufferGeometry) => [g, mirror(g)];
/** stations along the jet between a and b that include every place in `at` */
const grid = (a: number, b: number, d: number, at: number[] = []): number[] => { const k = [a, ...at.filter((z) => z > a + 1e-6 && z < b - 1e-6).sort((p, q) => p - q), b]; return k.flatMap((z, i) => (i ? steps(k[i - 1], z, d).slice(1) : [z])); };
/** the rudder's fixed stub: how high it stands on the spine behind the hinge, and how wide it is there */
const STUB_TOP = poly([[STUB_Z, 0.774], [6.9, 0.774], [6.925, 0.735], [7.15, 0.628], [END_Z, 0.623]]), STUB_W = keys([[STUB_Z, 0.0815], [6.3, 0.073], [6.4, 0.0645], [6.5, 0.056], [6.6, 0.0475], [6.7, 0.038], [6.8, 0.027], [6.9, 0.0165], [END_Z, 0.01]]);
/** (its side runs on from the fairing's: how far out that ends at height y) */
const stepX = (y: number): number => { const r = footRow(STUB_Z), i = Math.max(1, r.findIndex((p) => p[1] > y)), [a, b] = [r[i - 1], r[i]]; return mix(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1]))); };
const stubRow = (z: number): P2[] => {
  const s = S(z), t = Math.max(s[1] + 0.001, STUB_TOP(z)), w = Math.min(s[0], STUB_W(z)), k = 1 - ease((z - STUB_Z) / 0.5), out = (u: number): P2 => { const y = mix(s[1], t, u), x = mix(s[0], w, u); return [k ? mix(x, stepX(y), k) : x, y]; };
  const c = out(1)[0]; return [s, out(0.36), out(0.72), [mix(c, out(0.95)[0], 0.8), t - 0.004], [c * 0.92, t], [0, t]];
};

export function hull(): Hull {
  // (`g` is mirrored; `gr` and `gl` are the right side's own and, before mirroring, the left side's, with the gun's trough)
  const g: THREE.BufferGeometry[] = [], gr: THREE.BufferGeometry[] = [], gl: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [], add = (zs: number[], f: (z: number) => P2[], to = g) => to.push(sheet(zs.map((z) => put(f(z), z))));
  // (one set of stations for every strip, so that they share their border points)
  const Z = [GLASS_Z[0], -4.46, -4.44, -4.42, -4.38, ...grid(-4.34, HUMP_Z, 0.088, [GUN.z1, GUN.z1 + 0.02, -2.625, DECK_Z, BELLY_Z, GLASS_Z[1], -0.55]), ...grid(HUMP_Z, END_Z, 0.095, [BULGE_Z, SCOOP_Z, 3.34, 3.36, 3.39, 3.44, 5.73, 5.81, STUB_Z, 6.78, 6.9, 6.925]).slice(1)];
  const between = (a: number, b: number) => Z.filter((z) => z >= a - 1e-6 && z <= b + 1e-6), before = (z: number) => last(Z.filter((q) => q < z - 1e-6)), upTo = (a: number, b: number) => between(a, before(b));
  /** where one set of strips ends and another begins: the last row of the one joined to the first of the other, a station on */
  const turnInto = (z: number, a: (z: number) => P2[], b: (z: number) => P2[], to = g) => to.push(zip(put(a(before(z)), before(z)), put(b(z), z))), row = (...f: ((z: number) => P2[])[]) => (z: number) => f.flatMap((q, i) => (i ? q(z).slice(1) : q(z)));
  // the nose, back to the tip of the glass
  // (each of its points lies as far round it as the side's own first row has it, and the last hand's breadths ease into that row)
  const zn = [NOSE_Z, -6.63, -6.6, -6.58, -6.56, -6.54, -6.52, ...steps(-6.5, GLASS_Z[0], 0.075)];
  for (const [to, end] of [[gr, sideRow(GLASS_Z[0])], [gl, troughRow(GLASS_Z[0])]] as const) {
    const ref = noseRow(GLASS_Z[0]), a = shares(end), was = at(ref, a);
    const rows = zn.map((z) => { const k = ease((z + 5.05) / 0.575), r = at(noseRow(z), a); return put(r.map(([x, y], i): P2 => [x + (end[i][0] - was[i][0]) * k, y + (end[i][1] - was[i][1]) * k]), z); }), mid = (rows[0][0][1] + last(rows[0])[1]) / 2;
    to.push(sheet([rows[0].map((): P3 => [0, mid, NOSE_Z - 0.01]), ...rows]));
  }
  // the fuselage's side as far as the intakes' joint, on inside between them
  const split = row(lowRow, neckRow);
  add(upTo(GLASS_Z[0], DECK_Z), sideRow, gr); add(upTo(GLASS_Z[0], DECK_Z), troughRow, gl);
  turnInto(DECK_Z, sideRow, split, gr); turnInto(DECK_Z, troughRow, split, gl);
  add(upTo(DECK_Z, BELLY_Z), lowRow);
  add(between(DECK_Z, HUMP_Z), neckRow);
  // the frame under the glass, and the hump behind it
  add(between(GLASS_Z[0], GLASS_F), topRow);
  const zt = between(GLASS_F, GLASS_Z[1]), zh = between(GLASS_Z[1], HUMP_Z);
  add(zt, (z) => frameRow(z));
  // (its first row lies on the glass's and the frame's last points: no crack between them)
  { const p = topRow(GLASS_Z[1]), b = clamp(FRAME(GLASS_Z[1]) / length(p)), cut = (q: P2[]) => [...along(q, 3, 0, b), ...along(q, 16, b, 1).slice(1)], row0 = cut(p); g.push(sheet(zh.map((z, i) => put(i ? cut(topRow(z)) : row0, z)))); }
  // the deck beside the hump, and the back behind it
  g.push(zip(put([...cupRow(DECK_Z), F(DECK_Z)], DECK_Z), put(deckRow(Z[Z.indexOf(before(DECK_Z)) + 2]), Z[Z.indexOf(before(DECK_Z)) + 2])));
  add(between(DECK_Z, HUMP_Z).slice(1, -1), deckRow);
  const f = F(HUMP_Z), back0 = ((): P2[] => { const r = backRow(HUMP_Z), i = r.findIndex((p) => p[0] < f[0] - 0.01); return [...r.slice(0, i).filter((p) => p[0] > f[0] + 0.01), f, ...r.slice(i)]; })(), fi = back0.indexOf(f), after = (z: number) => Z[Z.findIndex((q) => q > z + 1e-6)];
  g.push(zip(put(deckRow(before(HUMP_Z)), before(HUMP_Z)), put(back0.slice(0, fi + 1), HUMP_Z)), zip(put(back0, HUMP_Z), put(backRow(after(HUMP_Z)), after(HUMP_Z))));
  add(between(after(HUMP_Z), END_Z), backRow);
  // the hump's open end: its rim, the hollow inside it, the floor and the spine that run on into it
  {
    const t = topRow(HUMP_Z), c: P2 = [0, 0.7], in1 = t.map(([x, y]): P2 => [x * 0.93, c[1] + (y - c[1]) * 0.93]), n = neckRow(HUMP_Z), in2 = n.map(([x, y]): P2 => [x - 0.014, y - 0.003]), d = 0.3;
    const rim = [...n, ...t.slice(1)], inn = [...in2, ...in1.slice(1)], up = (z: number, k: number) => put(inn.map(([x, y]): P2 => [x * k, y]), z);
    g.push(sheet([put(rim, HUMP_Z), put(rim.map((p, i): P2 => [mix(p[0], inn[i][0], 0.5), mix(p[1], inn[i][1], 0.5)]), HUMP_Z + 0.003), put(inn, HUMP_Z)]));
    dark.push(sheet([up(HUMP_Z, 1), up(HUMP_Z - 0.1, 0.99), up(HUMP_Z - d, 0.95)]));
    // (the floor falls away forward, under the hump's flare)
    const floor = [...back0.slice(fi).filter((p) => p[0] < f[0] - 0.012), ...spineRow(HUMP_Z).slice(1)];
    dark.push(sheet([put(floor.map(([x, y], i): P2 => [x * 0.85, y - (i < floor.length - 8 ? 0.075 : 0.01)]), HUMP_Z - d), put(floor, HUMP_Z)]), sheet([up(HUMP_Z - d + 0.01, 0.96), inn.map((): P3 => [0, 0.62, HUMP_Z - d + 0.01])]));
  }
  // the spine, the fairing at the fin's foot with the scoop in its nose, the rudder's stub
  add(upTo(HUMP_Z, SCOOP_Z), spineRow);
  {
    const r = footRow(SCOOP_Z), k = r.findIndex((p, i) => i > 4 && p[0] < r[i + 1][0]), z = before(SCOOP_Z), z0 = SCOOP_Z;
    g.push(zip(put(spineRow(z), z), put([...r.slice(0, k + 1), [0, r[k][1]]], z0)));
    // (the mouth: a round lip, the dark tube behind it, and the neck it stands on)
    const lip: P2[] = [[0, r[k + 1][1]], ...r.slice(k + 1)], c: P2 = [0, (lip[0][1] + last(lip)[1]) / 2], into = (s: number) => lip.map(([x, y]): P2 => [x * s, c[1] + (y - c[1]) * s]);
    g.push(sheet([put([[0, r[k][1]], r[k]], z0), put([[0, r[k + 1][1]], r[k + 1]], z0)]));
    g.push(sheet([put(lip, z0), put(into(0.95), z0 - 0.004), put(into(0.88), z0)]));
    dark.push(sheet([put(into(0.88), z0), put(into(0.82), z0 + 0.12), put(into(0.7), z0 + 0.3), put(into(0.01), z0 + 0.31)]));
  }
  add(between(SCOOP_Z, STUB_Z), footRow);
  add(between(STUB_Z, END_Z), stubRow);
  { const r = footRow(STUB_Z), q = stubRow(STUB_Z), i = r.findIndex((p) => p[1] > last(q)[1]), t = last(q)[1], c: P2 = [stepX(t), t]; g.push(sheet([put([c, ...r.slice(i), last(r)].map(([x]): P2 => [x, t]), STUB_Z), put([c, ...r.slice(i), last(r)], STUB_Z)], true));
    // (and the hair's breadth beside the stub, down to its foot)
    g.push(zip(put([...r.slice(0, i), c], STUB_Z), put(q.slice(0, 5).map(([x, y]): P2 => [x - 0.0004, y]), STUB_Z))); }
  // the underside: the intakes' channel, the belly, the bulge of the wheel bays, the tail's shelf
  const channel = (z: number): P2[] => { const y = WEDGE_DOWN(z), a = cutUp(sideRow(z), [side(z).reduce((x, p) => (Math.abs(p[1] - y) < 0.02 ? p[0] : x), 0.4), y])[0], b = B(z); return [...a, [WALL_X, y], [WALL_X, mix(y, b[1], 0.5)], ...cloRow(z)]; };
  turnInto(BELLY_Z, channel, lobRow);
  // (a strip of skin lies a hair inside the joint of the belly's rows, so that no line shows along it)
  { const z = before(BELLY_Z); g.push(sheet([z - 0.03, z, z + 0.03].map((q) => put(along(cutUp(sideRow(q), [0.34, WEDGE_DOWN(q)])[0], 24).map(([x, y]): P2 => [x, y + 0.0012]), q)))); }
  add(upTo(BELLY_Z, BULGE_Z), lobRow);
  turnInto(BULGE_Z, lobRow, row(lobRow, loaRow));
  add(between(BULGE_Z, END_Z), lobRow); add(between(BULGE_Z, END_Z), loaRow);
  add(between(-0.55, END_Z), wallRow);
  // (turned in at the end, towards the nozzle)
  { const e = [...lobRow(END_Z), ...loaRow(END_Z).slice(1), ...wallRow(END_Z).slice(1), ...backRow(END_Z).slice(1), ...stubRow(END_Z).slice(1)], into = (k: number, z: number) => put(e.map(([x, y]): P2 => [x * k, mix(ENGINE.y, y, k)]), z); g.push(sheet([put(e, END_Z), into(0.994, END_Z + 0.003), into(0.985, END_Z), into(0.975, END_Z - 0.12)])); }
  const inn = intake(Z.filter((z) => z <= BELLY_Z + 1e-6));
  g.push(inn.skin);
  const skin = creased(join([...g.flatMap(pair), ...gr, ...gl.map(mirror)])), gz = zt;
  const glass = (out = 0) => { const q = clearView(gz.map((z) => put(glassRow(z, 16), z))); if (out) push(q, out); return q; };
  return { skin, glass, duct: join(pair(inn.duct)), dark: creased(join(dark.flatMap(pair))) };
}

// --- places on the skin, for the parts that sit on it --------------------------------------------------------------------------------------

/** the outline's right half at z, belly to top (the wing's root closed; beside the intakes' channel straight across it) */
export function outline(z: number): P2[] {
  const j = (...r: P2[][]) => r.flatMap((p, i) => (i ? p.slice(1) : p));
  if (z <= GLASS_Z[0]) return noseRow(Math.max(z, NOSE_Z));
  if (z <= -2.55) return j(sideRow(z), topRow(z));
  if (z <= BELLY_Z) {
    const s = sideRow(z), b = B(z), low = s.filter((p) => p[1] < b[1]);
    return z <= DECK_Z ? [...low, ...cloRow(z), ...cupRow(z).slice(1), ...s.filter((p) => p[1] > A(z)[1] + 0.02), ...topRow(z).slice(1)] : [...low, ...cloRow(z), ...j(deckRow(z), neckRow(z), topRow(z)).slice(1)];
  }
  if (z <= HUMP_Z) return j(lobRow(z), deckRow(z), neckRow(z), topRow(z));
  const up = z <= SCOOP_Z ? spineRow(z) : z <= STUB_Z ? footRow(z) : stubRow(z);
  return z <= BULGE_Z ? [...lobRow(z), ...j(backRow(z), up)] : [...j(lobRow(z), loaRow(z)), ...j(backRow(Math.min(z, END_Z)), up)];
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
  const q = z * 100, k = Math.floor(q + 1e-7), t = q - k, ax = Math.abs(x), a = heightAt(section(k), ax, up);
  if (t < 1e-6) return a;
  const b = heightAt(section(k + 1), ax, up);
  return Number.isFinite(a) && Number.isFinite(b) ? mix(a, b, t) : heightAt(outline(z), ax, up);
}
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
/** the fuselage's own side at height y (between the intakes too, where the outline runs round them) */
export function sideX(y: number, z: number): number {
  const r = sideRow(z);
  let best = 0;
  for (let i = 0; i + 1 < r.length; i++) if ((r[i][1] - y) * (r[i + 1][1] - y) <= 0 && r[i][1] !== r[i + 1][1]) best = Math.max(best, mix(r[i][0], r[i + 1][0], (y - r[i][1]) / (r[i + 1][1] - r[i][1])));
  return best;
}
