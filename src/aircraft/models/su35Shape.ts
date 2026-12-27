// The Su-35S's shape: the body, the two intakes under it, the tail with its sting, and the wings', tailplanes' and fins' own sections,
// built from the numbers in su35Skin.ts.
//
// Those were measured on a 3D model on Sketchfab, "Su-35S (War Thunder)" by 610member (CC Attribution), which comes out at the real
// jet's 21.9 m by 15.3 m. What the real parts look like was checked on photographs of "07 red" at Le Bourget on Wikimedia Commons.
//
// The body is a set of strips that run along the jet between two of its edges (the chine, the glass's foot, the corners of the engines'
// boxes, the spine's foot), so the edges stay sharp and everything between them smooth. Strips share their border points.

import * as THREE from 'three';
import { P2, P3, join, mirror } from './kit';
import { creased } from './f16Shape';
import { through, fine, roughly, steps, sheet, zip, lid, clearView, push, heightAt, stretch, Point, Plane } from './f35aShape';
import { NOSE, BEL, SIDE, TOP, BACK, BAK2, SPINE, SHELF, HUMP, DECK, TUN, UND, NAC, GLO, BOOM, STB, STD, CONE, WING, STAB, FIN, VENTRAL, DEPTH, Strip, Foil } from './su35Skin';

export { creased } from './f16Shape';
export { sheet, zip, stretch, steps, through, push, mesh } from './f35aShape';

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
const poly = (k: readonly P2[]): Fn => (t) => { let i = 0; while (i < k.length - 2 && k[i + 1][0] < t) i++; return mix(k[i][1], k[i + 1][1], clamp((t - k[i][0]) / (k[i + 1][0] - k[i][0]))); };

// --- the strips -----------------------------------------------------------------------------------------------------------------------

type StripAt = (z: number) => P2[];
/** the curves through() would draw for a strip's numbers, all of them read at once (thousands of sections are asked for: each would search the stations again) */
const strip = (o: Strip): StripAt => {
  const zs = o.z.map((z) => z / 1000), n = zs.length, w = o.p[0].length, ys = o.p.map((r) => r.map((q) => q / 10000));
  const slope = ys.map((_, i) => {
    const j = Math.max(1, Math.min(n - 2, i)), h0 = zs[j] - zs[j - 1], h1 = zs[j + 1] - zs[j];
    return range(w, (c) => { const d0 = (ys[j][c] - ys[j - 1][c]) / h0, d1 = (ys[j + 1][c] - ys[j][c]) / h1; return i < j ? d0 - ((d1 - d0) * h0) / (h0 + h1) : i > j ? d1 + ((d1 - d0) * h1) / (h0 + h1) : (d0 * h1 + d1 * h0) / (h0 + h1); });
  });
  return (z) => {
    const out: P2[] = [];
    if (z <= zs[0] || z >= zs[n - 1]) { const y = ys[z <= zs[0] ? 0 : n - 1]; for (let c = 0; c < w; c += 2) out.push([y[c], y[c + 1]]); return out; }
    let a = 0, b = n - 1;
    while (b - a > 1) { const k = (a + b) >> 1; if (zs[k] <= z) a = k; else b = k; }
    const h = zs[b] - zs[a], u = (z - zs[a]) / h, u2 = u * u, u3 = u2 * u, p = 2 * u3 - 3 * u2 + 1, q = (u3 - 2 * u2 + u) * h, r = 3 * u2 - 2 * u3, s = (u3 - u2) * h, ya = ys[a], yb = ys[b], ma = slope[a], mb = slope[b];
    for (let c = 0; c < w; c += 2) out.push([p * ya[c] + q * ma[c] + r * yb[c] + s * mb[c], p * ya[c + 1] + q * ma[c + 1] + r * yb[c + 1] + s * mb[c + 1]]);
    return out;
  };
};
/** the last few thousand answers of a function of z, kept (they are shared: read them, don't write in them) */
const lately = <T>(f: (z: number) => T): ((z: number) => T) => { const m = new Map<number, T>(); return (z) => { let r = m.get(z); if (r === undefined) { if (m.size > 6000) m.clear(); m.set(z, (r = f(z))); } return r; }; };
const nose = strip(NOSE), bel = strip(BEL), side = strip(SIDE), top = strip(TOP), back = strip(BACK), bak2 = strip(BAK2), spine = strip(SPINE), shelf = strip(SHELF), hump = strip(HUMP), deck = strip(DECK);
/** the same, run smooth along the jet: each section the mean of those up to `w(z)` ahead of it and behind it */
const eased = (f: StripAt, w: Fn): StripAt => (z) => {
  const d = w(z);
  if (d < 1e-3) return f(z);
  const S = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((u): [P2[], number] => [f(z + u * d), 1 + Math.cos(u * Math.PI * 0.95)]), W = S.reduce((s, q) => s + q[1], 0);
  return S[0][0].map((_, i): P2 => [S.reduce((s, [r, k]) => s + r[i][0] * k, 0) / W, S.reduce((s, [r, k]) => s + r[i][1] * k, 0) / W]);
};
// (the engines' boxes: the measured sections ripple by a few millimetres along the lower corner)
const nac = lately(eased(strip(NAC), (z) => 0.38 * ease((z + 2.12) / 0.55) * ease((1.9 - z) / 0.6)));
const tun = strip(TUN), und = strip(UND), glo = strip(GLO), boom = strip(BOOM), stb = strip(STB), std = strip(STD), cone = strip(CONE);

/** the places along the jet where one part of the body ends and the next begins */
export const NOSE_Z = -12.38, GLASS_Z: P2 = [-8.93, -5.845], CHINE_Z = -8.6, HUMP_Z = -5.1, RAMP_Z = -3.7, LIP_Z = -2.155, SPINE_Z = 1, FIN_Z = 2, BOOM_Z = 2.6, TAIL_Z = 5.6, CONE_Z = 7.7, END_Z = 9.45;
/** where the strake ends in its blunt face and the wing begins; the wing runs out into the pod at its tip */
export const STRAKE_Z: P2 = [-2.45, -1.86], WING_IN = 2.1, WING_OUT = 7.31;

/** `n` + 1 points evenly along a line of points */
export function along(p: P2[], n: number, from = 0, to = 1): P2[] {
  const L = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const T = last(L);
  let i = 0;
  return range(n + 1, (k) => { const s = T * mix(from, to, k / n); while (i < p.length - 2 && L[i + 1] < s) i++; const u = (s - L[i]) / (L[i + 1] - L[i] || 1); return [mix(p[i][0], p[i + 1][0], u), mix(p[i][1], p[i + 1][1], u)]; });
}
const length = (p: P2[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return l; };

/** the foot of the glass, and behind it of the hump that runs on from it: the end of the side */
const footAt = (z: number): P2 => { const p = last((z < CHINE_Z ? nose : side)(z)); return z >= HUMP_Z - 1e-6 ? [0, p[1]] : p; };
/** the nose: from the keel round to the top, or to the glass's foot */
const noseRow = (z: number): P2[] => { const r = nose(z); r[0][0] = 0; if (z <= GLASS_Z[0] + 1e-6) last(r)[0] = 0; return fine(r, 2); };
/** the chine: the edge between underside and upper side, on into the strake's */
const chine = (z: number): P2 => { const a = last(z <= RAMP_Z + 1e-6 ? bel(z) : und(z)), b = (z <= HUMP_Z + 1e-6 ? side : back)(z)[0]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
const belRow = (z: number): P2[] => { const r = bel(z); r[0][0] = 0; r[r.length - 1] = chine(z); return fine(r, 1); };
const sideRow = (z: number): P2[] => { const r = side(z); r[0] = chine(z); r[r.length - 1] = footAt(z); return fine(r, 2); };
/** the glass's section and the hump's behind it: from the foot to the top. The hump runs out in a small round end. */
const topRow = (z: number): P2[] => {
  const cut = -5.4, f = footAt(z);
  let r = top(Math.min(z, cut));
  if (z > cut) {
    const g = footAt(cut), h = last(r)[1] - g[1], k = f[0] / g[0], up = h * keys([[cut, 1], [-5.3, 0.84], [-5.2, 0.6], [-5.14, 0.38], [-5.11, 0.2], [HUMP_Z, 0]])(z);
    r = r.map(([x, y]): P2 => [x * k, f[1] + ((y - g[1]) / h) * up]);
  }
  r[0] = f;
  last(r)[0] = 0;
  return fine(r, 1);
};
/** how far out the strake's blunt edge stands, from where it parts from the chine to the wing's leading edge */
const EDGE_X = keys([[STRAKE_Z[0], 1.968], [-2.4, 1.985], [-2.3, 2.012], [-2.2, 2.034], [-2.1, 2.05], [-2, 2.058], [-1.9, 2.062], [STRAKE_Z[1], 2.066], [-1.82, 2.092], [-1.78, WING_IN]]);
/** a line that runs inwards from its first point, cut off at x: its first point and the cut */
const cutBack = (r: P2[], x: number): P2[] => { if (x >= r[0][0]) return [r[0]]; const i = r.findIndex((p) => p[0] <= x), a = r[i - 1], b = r[i]; return [r[0], [x, mix(a[1], b[1], (x - a[0]) / (b[0] - a[0]))]]; };
/** where the skin leaves the body for the wing (and, behind it, the boom's upper edge): on the upper side */
const upper = (z: number): P2 => { const p = z <= SPINE_Z ? last(cutBack(back(z), z < -1.78 ? EDGE_X(z) : back(z)[0][0])) : z <= FIN_Z ? bak2(z)[0] : z < BOOM_Z ? shelf(z)[0] : last(boom(z)); return z > FIN_Z && z < BOOM_Z ? [mix(shelf(FIN_Z)[0][0], last(boom(BOOM_Z))[0], (z - FIN_Z) / (BOOM_Z - FIN_Z)), p[1]] : p; };
const backRow = (z: number): P2[] => { let r = back(z); if (z < STRAKE_Z[0]) r[0] = chine(z); else { const u = upper(z), k = r.findIndex((p) => p[0] < u[0] - 0.012); r = [u, ...range(k - 1, (i): P2 => { const q = r[k], t = (i + 1) / k; return [mix(u[0], q[0], t), mix(u[1], q[1], t)]; }), ...r.slice(k)]; } last(r)[0] = 0; return fine(r, 1); };
const bak2Row = (z: number): P2[] => { const r = bak2(z); r[0] = upper(z); r[r.length - 1] = [...spine(z)[0]]; return fine(r, 2); };
const spineRow = (z: number): P2[] => { const r = spine(z); if (z >= FIN_Z && z < TAIL_Z) r[0] = last(deck(z)); else if (z >= TAIL_Z) r[0] = last(std(z)); last(r)[0] = 0; return fine(r, 2); };
/** between the spine's foot and the boom's edge, over the engine: shelf (with the fin on it), hump, deck */
const shelfRow = (z: number): P2[] => { const r = shelf(z); r[0] = upper(z); r[r.length - 1] = [...hump(z)[0]]; return fine(r, 1); };
const humpRow = (z: number): P2[] => fine(hump(z), 1);
const deckRow = (z: number): P2[] => { const r = deck(z); r[0] = [...last(hump(z))]; return fine(r, 1); };

/** the corner where the tunnel meets the engine's box: the box's inner top edge */
const T = (z: number): P2 => { const p = last(tun(z)); return z >= -2.2 ? [...nac(z)[0]] : p; };
const tunRow = (z: number): P2[] => { const r = tun(z); r[0][0] = 0; r[r.length - 1] = T(z); return fine(r, 1); };
/** the box's outer top edge: ahead of the lip the top of the outer wall, which rises to the underside of the strake and closes the slot over the ramp */
export const SLOT_END = -2.6;
const D = (z: number): P2 => [...(z <= BOOM_Z ? und(z)[0] : last(boom(z)))];
const C_X = keys([[RAMP_Z, 1.383], [-3.2, 1.384], [-2.8, 1.387], [-2.6, 1.391], [-2.4, 1.396], [-2.2, 1.407]]), C_Y = keys([[RAMP_Z, 0.05], [-3.5, 0.06], [-3.2, 0.067], [-3, 0.07], [-2.8, 0.082], [-2.68, 0.1], [SLOT_END, 0.1125], [-2.4, 0.096], [-2.2, 0.0575]]);
const C = (z: number): P2 => (z >= -2.2 ? [...last(nac(z))] : [C_X(z), C_Y(z)]);
export const nacRow = (z: number): P2[] => fine(nac(z), 1);
/** the fillet between the box's outer wall and the strake or the wing */
const gloRow = (z: number): P2[] => {
  const a = C(z), b = D(z);
  if (z >= -2.2) { const r = glo(z); r[0] = a; r[r.length - 1] = b; return fine(r, 1); }
  const f = glo(-2.2), g0 = f[0], g1 = last(f);
  // (ahead of the lip it runs out to nothing, the same section getting smaller)
  return fine(f.map(([x, y]): P2 => [mix(a[0], b[0], (x - g0[0]) / (g1[0] - g0[0])), mix(a[1], b[1], (y - g0[1]) / (g1[1] - g0[1]))]), 1);
};
/** cut a line of points off at x, or run it on straight to there */
const cutAt = (r: P2[], x: number): P2[] => { const i = Math.max(1, r.findIndex((p) => p[0] >= x) < 0 ? r.length - 1 : r.findIndex((p) => p[0] >= x)), a = r[i - 1], b = r[i], y = mix(a[1], b[1], (x - a[0]) / (b[0] - a[0] || 1)); return [...r.slice(0, i), [x, y]]; };
const undRow = (z: number): P2[] => { const r = und(z); r[0] = D(z); if (z < STRAKE_Z[0]) { r[r.length - 1] = chine(z); return along(r, 7); } return along(cutAt(r, Math.max(r[0][0] + 1e-4, upper(z)[0])), 7); };
/** the belly over the ramp, from the tunnel's corner to the strake */
const BELLY = bel(RAMP_Z);
const gapRow = (z: number): P2[] => {
  const a = T(z), b = D(z), a0 = T(RAMP_Z), b0 = D(RAMP_Z), at = (x: number) => { const i = BELLY.findIndex((p) => p[0] >= x), p = BELLY[i - 1], q = BELLY[i]; return mix(p[1], q[1], (x - p[0]) / (q[0] - p[0])); };
  return range(9, (i): P2 => { const u = i / 8, x = mix(a0[0], b0[0], u), off = i && i < 8 ? at(x) - mix(a0[1], b0[1], u) : 0; return [mix(a[0], b[0], u), mix(a[1], b[1], u) + off]; });
};
const boomRow = (z: number): P2[] => { const r = boom(z); r[0] = C(z); return fine(r, 1); };
const stbRow = (z: number): P2[] => { const r = stb(z); r[0][0] = 0; return fine(r, 1); };
const stdRow = (z: number): P2[] => fine(std(z), 1);
/** the edge of the shelf beside the sting */
const lipRow = (z: number): P2[] => { const a = last(stb(z)), b = std(z)[0]; return range(5, (i): P2 => { const u = i / 4, s = Math.sin(Math.PI * u) * 0.12 * Math.abs(b[1] - a[1]); return [mix(a[0], b[0], u) + (z > 5.9 ? s : 0), mix(a[1], b[1], u)]; }); };
const coneRow = (z: number): P2[] => { const r = cone(z); r[0][0] = 0; last(r)[0] = 0; return fine(r, 1); };

// --- the engines' tail rings ----------------------------------------------------------------------------------------------------------

/** the middle of each engine at the tail and its nozzle's ring */
export const ENGINE = { x: 1.205, y: -0.203, r: 0.619, z: 6.36 } as const;
const RING = { w: keys([[TAIL_Z, 0.6355], [6, 0.6345], [6.1, 0.633], [6.2, 0.63], [6.3, 0.623], [6.36, 0.619]]), h: keys([[TAIL_Z, 0.672], [5.8, 0.664], [6, 0.65], [6.1, 0.64], [6.2, 0.633], [6.3, 0.624], [6.36, 0.619]]) };
/** the skin round the engine where it stands clear of the body, from its inner upper corner down, round outside and back over the top */
function ringStart(): P2[] {
  const n = nacRow(TAIL_Z), h = humpRow(TAIL_Z), t = n[0], c = last(n), a = h[0], b = last(h), ang = (p: P2) => Math.atan2(p[1] - ENGINE.y, p[0] - ENGINE.x), rad = (p: P2) => Math.hypot(p[0] - ENGINE.x, p[1] - ENGINE.y);
  const arc = (p: P2, q: P2, k: number, by: number): P2[] => range(k - 1, (i): P2 => { const u = (i + 1) / k, w = ang(p) + by * u, r = mix(rad(p), rad(q), u); return [ENGINE.x + Math.cos(w) * r, ENGINE.y + Math.sin(w) * r]; });
  const turn = (p: P2, q: P2) => { let d = ang(q) - ang(p); while (d < 0) d += 2 * Math.PI; return d; };
  return [...n, ...arc(c, a, 5, turn(c, a)), ...h, ...arc(b, t, 6, turn(b, t)), [...t]];
}
const RING0 = ringStart();
export const ringRow = (z: number): P2[] => {
  const k = ease((z - TAIL_Z) / 0.3), w = RING.w(z), h = RING.h(z);
  return RING0.map(([x, y]): P2 => { const u = (x - ENGINE.x) / w, v = (y - ENGINE.y) / h, l = Math.hypot(u, v), s = mix(1, 1 / l, k); return [ENGINE.x + u * s * w, ENGINE.y + v * s * h]; });
};

// --- the glass ------------------------------------------------------------------------------------------------------------------------

/** how wide the painted frame is at the glass's foot (measured up along the glass) */
const FRAME = keys([[-8.93, 0.0015], [-8.9, 0.004], [-8.85, 0.012], [-8.8, 0.02], [-8.6, 0.024], [-8.3, 0.026], [-8, 0.028], [-7.8, 0.034], [-7.6, 0.046], [-7.4, 0.052], [-7, 0.05], [-6.5, 0.054], [-6, 0.05], [-5.84, 0.05]]);
/** the frame's upper edge as a share of the way from the foot to the top */
const border = (z: number, p: P2[]) => (z >= GLASS_Z[1] ? 1 : clamp(FRAME(z) / Math.max(1e-6, length(p))));
/** the frame below the glass's edge at z, from its foot up; and the glass over it to the top */
export const frameRow = (z: number, n = 4): P2[] => { const p = topRow(z); return along(p, n, 0, border(z, p)); };
export const glassRow = (z: number, n = 16): P2[] => { const p = topRow(z), b = border(z, p); return along(p, n, b, 1); };
/** the bow between the windscreen and the canopy: its front and its rear edge by height (it leans back towards its foot) */
export const BOW: [Fn, Fn] = [keys([[1, -7.735], [1.1, -7.72], [1.2, -7.735], [1.3, -7.783], [1.4, -7.842], [1.5, -7.935], [1.62, -8.04]], true), keys([[1, -7.545], [1.1, -7.55], [1.2, -7.592], [1.3, -7.65], [1.4, -7.701], [1.5, -7.753], [1.62, -7.82]], true)];
export const BOW_Z = -7.68;
/** where the glass is at height y on the right side at z */
export function glassX(y: number, z: number): number { const r = topRow(z); for (let i = 0; i + 1 < r.length; i++) if (r[i][1] <= y && r[i + 1][1] >= y) return mix(r[i][0], r[i + 1][0], (y - r[i][1]) / (r[i + 1][1] - r[i][1] || 1)); return y < r[0][1] ? r[0][0] : 0; }
/** The canopy's surface from foot to foot over the top between two leaning edges (z by height), `out` off it (one number for each row). `inset` = where up the glass it starts. */
export function hoop(a: Fn, b: Fn, out: number[], n = 40, inset = 0, ws: number[] = out.map((_, i) => i / (out.length - 1))): THREE.BufferGeometry {
  const rows = out.map((o, i): P3[] => {
    const w = ws[i], line: P3[] = [];
    // (each point: a share of the way up its own leaning section)
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * 2 - 1, s = 1 - Math.abs(t);
      let z = BOW_Z, p: P2 = [0, 0], q: P2 = [0, 1];
      for (let it = 0; it < 24; it++) { const r = topRow(z), m = r.length - 1, u = inset + (1 - inset) * s, v = u * m, j = Math.min(m - 1, Math.floor(v)); p = [mix(r[j][0], r[j + 1][0], v - j), mix(r[j][1], r[j + 1][1], v - j)]; const c = r[Math.max(0, j - 2)], d = r[Math.min(m, j + 3)], l = Math.hypot(d[0] - c[0], d[1] - c[1]) || 1; q = [(d[1] - c[1]) / l, -(d[0] - c[0]) / l]; z = mix(a(p[1]), b(p[1]), w); }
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

/** the ramp's underside: it falls away aft and rises a little outboard */
export const rampUnder = (x: number, z: number): number => RAMP_A(z) + RAMP_TILT(z) * (x - 0.66);
const RAMP_TILT = keys([[RAMP_Z, 0.095], [-3.1, 0.112], [-2.25, 0.124], [-1, 0.12]]), RAMP_A = keys([[RAMP_Z, -0.024], [-3.6, -0.034], [-3.3, -0.06], [-3, -0.078], [-2.7, -0.097], [-2.4, -0.112], [-2.1, -0.128], [-1.65, -0.148], [-1.2, -0.176], [-0.6, -0.215]]);
/** how far the walls' front edges lie ahead of the lower lip: they slope back from the ramp's edge, then stand upright at the black lip */
const edgeZ = (y: number, inner: boolean) => Math.min(LIP_Z - 1e-4, Math.max(RAMP_Z, (inner ? -3.597 : -3.415) + (-0.04 - y) * 2.21));
/** the walls' thickness, by z */
const WALL = keys([[RAMP_Z, 0.062], [-3, 0.06], [-2.6, 0.056], [LIP_Z, 0.045]]);
export const FAN = { x: 1.17, y: -0.505, z: 0.75, r: 0.462 } as const;

/** a line of points pushed `d` to its left */
function inset(p: P2[], d: number): P2[] {
  return p.map((q, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] - ((b[1] - a[1]) / l) * d, q[1] + ((b[0] - a[0]) / l) * d]; });
}
export interface Intake { skin: THREE.BufferGeometry; slot: THREE.BufferGeometry; duct: THREE.BufferGeometry }
/** the box's section at the lip, and which of its points lie on the inner wall */
const LIPROW = nacRow(LIP_Z), CORNER = LIPROW.reduce((k, p, i) => (p[1] - p[0] * 0.6 < LIPROW[k][1] - LIPROW[k][0] * 0.6 && p[0] < 1 ? i : k), 0);
/** the outside of the box ahead of the lip: the point `i` of its section at z */
function wallPoint(i: number, z: number): P2 {
  const [x, y] = LIPROW[i], inner = i <= CORNER, t = inner ? T(z) : C(z), t0 = inner ? LIPROW[0] : last(LIPROW), w = ease(1 - (t0[1] - y) / 0.35), near = ease(1 - (t0[1] - y) / 0.07), lean = inner ? poly([[RAMP_Z, -0.036], [-3.2, -0.026], [-2.6, -0.013], [LIP_Z, 0]])(z) : poly([[RAMP_Z, -0.042], [-3.2, -0.031], [-2.6, -0.01], [LIP_Z, 0]])(z);
  return [mix(x + lean, t[0], near), y + (t[1] - t0[1]) * w];
}
/** the intake, right half: ramp, walls and lip (skin), the slot over the ramp, and the duct inside with its engine's face at FAN */
function intake(): Intake {
  const parts: THREE.BufferGeometry[] = [], n = LIPROW.length, R = 6;
  // the walls ahead of the lower lip, outside: each point's line runs from the sloping front edge back to the box
  const front = LIPROW.map((p, i) => { let z = edgeZ(p[1], i <= CORNER); for (let k = 0; k < 4; k++) z = edgeZ(wallPoint(i, z)[1], i <= CORNER); return z; });
  const outer = (i: number, u: number): P3 => { const z = mix(front[i], LIP_Z, u), p = wallPoint(i, z); return [p[0], p[1], z]; };
  // (the same section inside: pushed in by the wall's thickness)
  const inn0 = inset(LIPROW, 1);
  const inner = (i: number, u: number): P3 => { const z = mix(front[i], LIP_Z, u), p = wallPoint(i, z), d = WALL(z), g: P2 = [inn0[i][0] - LIPROW[i][0], inn0[i][1] - LIPROW[i][1]], up = i === 0 || i === n - 1 ? [Math.sign(g[0]), 0] : g; return [p[0] + up[0] * d, p[1] + up[1] * d, z]; };
  const us = [0, 0.04, 0.12, 0.24, 0.38, 0.54, 0.7, 0.86, 1];
  const wall = (f: (i: number, u: number) => P3, turn: boolean) => sheet(us.map((u) => range(n, (i) => f(i, u))), turn);
  parts.push(wall(outer, false));
  // the edge: half round from the outside to the inside, facing ahead and down
  {
    const a = range(n, (i) => outer(i, 0)), b = range(n, (i) => inner(i, 0)), nrm = range(n, (i) => {
      const p = a[Math.max(0, i - 1)], q = a[Math.min(n - 1, i + 1)], t = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), s = new THREE.Vector3(b[i][0] - a[i][0], b[i][1] - a[i][1], b[i][2] - a[i][2]), v = t.cross(s).normalize();
      return v.z > 0 ? v.negate() : v;
    });
    parts.push(sheet(range(R + 1, (k) => { const w = (Math.PI * k) / R, u = (1 - Math.cos(w)) / 2, s = Math.sin(w); return range(n, (i): P3 => { const d = WALL(front[i]) * 0.25 * s; return [mix(a[i][0], b[i][0], u) + nrm[i].x * d, mix(a[i][1], b[i][1], u) + nrm[i].y * d, mix(a[i][2], b[i][2], u) + nrm[i].z * d]; }); }), true));
  }
  // the ramp: a plate from wall to wall, its front edge round, level with the walls' tops outboard
  const zr = steps(RAMP_Z, SLOT_END, 0.09), roof = (z: number) => { const a = T(z), c = C(z); return range(9, (i): P2 => { const u = i / 8, x = mix(a[0] + 0.004, c[0], u); return [x, Math.min(c[1] - 0.1 * (c[0] - x) * (1 - clamp((z + 2.9) / 0.3) * 0.2), mix(a[1], c[1], u) + 0.004)]; }); };
  parts.push(sheet(zr.map((z) => put(roof(z), z)), true));
  {
    const a = roof(RAMP_Z), b = a.map(([x]): P2 => [x, rampUnder(x, RAMP_Z)]);
    parts.push(sheet(range(R + 1, (k) => { const w = (Math.PI * k) / R, u = (1 - Math.cos(w)) / 2; return a.map((p, i): P3 => [p[0], mix(p[1], b[i][1], u), RAMP_Z - 0.026 * Math.sin(w)]); }).reverse(), true));
  }
  // the slot over the ramp: the belly above it and the wall that ends it
  const slot = [sheet(zr.map((z) => put(gapRow(z), z)))], e = gapRow(SLOT_END), f = roof(SLOT_END);
  slot.push(sheet([put(f, SLOT_END - 0.02), put(e, SLOT_END - 0.02)], true));
  slot.push(sheet(zr.map((z) => { const a = gapRow(z)[0], b = roof(z)[0]; return [[b[0] + 0.004, b[1] - 0.01, z], [a[0] + 0.004, a[1], z]] as P3[]; })));

  // the duct. Ahead of the lip: the walls' inner faces and the ramp's underside
  const lipIn = range(n, (i) => inner(i, 1)), dz = steps(RAMP_Z, LIP_Z, 0.13);
  const duct: THREE.BufferGeometry[] = [wall(inner, true), sheet(dz.map((z) => range(9, (i): P3 => { const x = mix(T(z)[0] + 0.012, C(z)[0] - 0.012, i / 8); return [x, rampUnder(x, z), z]; })))];
  // behind it: one closed section, floor and walls from the lip's inner edge, its roof the ramp's underside, turning round towards the engine
  const loop0 = ((): P2[] => {
    const under = (p: P3) => p[1] < rampUnder(p[0], LIP_Z) - 0.004, i0 = lipIn.findIndex(under), run = lipIn.slice(i0).filter(under).map((p): P2 => [p[0], p[1]]), a: P2 = [lipIn[i0][0] - 0.004, rampUnder(lipIn[i0][0], LIP_Z)], b: P2 = [last(run)[0] - 0.006, 0];
    b[1] = rampUnder(b[0], LIP_Z);
    // (its corners kept as sharp as the lip's)
    return [a, ...run, ...range(9, (i): P2 => { const x = mix(b[0], a[0], i / 8); return [x, rampUnder(x, LIP_Z)]; })];
  })();
  const c0: P2 = [1.09, -0.5], th = loop0.map(([x, y]) => Math.atan2(y - c0[1], x - c0[0]));
  for (let i = 1; i < th.length; i++) while (th[i] < th[i - 1] - Math.PI) th[i] += 2 * Math.PI;
  const rows = [...steps(LIP_Z, FAN.z, 0.17)].map((z) => {
    const w = clamp((z - LIP_Z) / (FAN.z - LIP_Z)), e2 = ease((w - 0.12) / 0.88), cx = mix(c0[0], FAN.x, ease(w)), cy = mix(c0[1], FAN.y, ease(w)), drop = rampUnder(1, z) - rampUnder(1, LIP_Z);
    return loop0.map(([x, y], i): P3 => { const o: P2 = [cx + Math.cos(th[i]) * FAN.r, cy + Math.sin(th[i]) * FAN.r], h = clamp((y + 0.93) / 0.8), wide = (x > 1.1 ? 0.045 : 0.03) * ease(w * 1.6); return [mix(x + wide, o[0], e2), mix(y + drop * h, o[1], e2), z]; });
  });
  // (it starts a finger's width ahead, inside the walls' thickness: no light at the joint)
  rows.unshift(loop0.map(([x, y]): P3 => { const l = Math.hypot(x - c0[0], y - c0[1]); return [x + ((x - c0[0]) / l) * 0.014, y + ((y - c0[1]) / l) * 0.014, LIP_Z - 0.02]; }));
  duct.push(sheet(rows, true));
  return { skin: join(parts), slot: join(slot), duct: join(duct.map((g) => creased(g))) };
}

// --- the wings, the tailplanes and the fins -------------------------------------------------------------------------------------------

const plane = (f: Foil, le: Fn, te: Fn): Plane => {
  const xs = f.x.map((v) => v / 1000), half = (t: number[][]) => { const c = DEPTH.map((_, j) => through(xs, t.map((r) => r[j] / 1000), true)); return (x: number) => c.map((q) => q(x)); };
  return { le, te, lo: half(f.lo), hi: half(f.hi) };
};
const ROOTS = DEPTH.map(Math.sqrt), inDepth = (v: number[], c: number) => through(ROOTS, v)(Math.sqrt(Math.max(0, c)));
/** the lower and upper side at x out and a depth c (0 leading edge, 1 trailing edge) */
export const foilAt = (p: Plane, x: number, c: number): P2 => [inDepth(p.lo(x), c), inDepth(p.hi(x), c)];
export const depthOf = (p: Plane, x: number, z: number) => (z - p.le(x)) / (p.te(x) - p.le(x));
const wing0 = plane(WING, (x) => -1.567 + 0.899 * (x - 2.45), (x) => 3.428 + 0.2643 * (x - 2.45));
/** underneath, a fillet runs down to the engine's box over the first half metre */
const FILLET = keys([[2.08, 0.041], [2.12, 0.035], [2.24, 0.0195], [2.32, 0.0145], [2.4, 0.011], [2.46, 0.007], [2.52, 0.002], [2.56, 0]]);
export const wing: Plane = { ...wing0, lo: (x) => { const r = wing0.lo(x); return x < 2.56 ? r.map((y, j) => y - FILLET(x) * ease((DEPTH[j] - 0.01) / 0.19) * (DEPTH[j] > 0.79 ? 0 : 1)) : r; } };
export const stab = plane(STAB, (x) => 4.454 + (x - 2.55), (x) => 7.544 + 0.109 * (x - 2.55));
export const fin = plane(FIN, (y) => 2.814 + 0.842 * (y - 0.9), (y) => 5.898 + 0.028 * (y - 0.9));
export const ventral = plane(VENTRAL, (y) => 3.589 + 0.806 * (y - 0.5), () => 5.41);
const pointOf = (p: Plane): Point => (x, c) => { const z = mix(p.le(x), p.te(x), c), [a, b] = foilAt(p, x, c); if (c <= 0) { const m = (a + b) / 2; return [[x, m, z], [x, m, z]]; } return [[x, a, z], [x, b, z]]; };
export const wingPoint = pointOf(wing);
/** the hinge lines: the leading-edge flap's (LEF[0] out to LEF[1]) and the flaperon's */
export const LEF: P2 = [2.106, 6.8], FLAPERON: P2 = [2.246, 5.32];
export const lefHinge = (x: number) => -0.943 + 0.8285 * (x - 2.45), flapHinge = (x: number) => 2.434 + 0.3889 * (x - 2.45);

/** the tailplane: its tip is cut off on the slant, so its last stations end short */
export const STAB_X: P2 = [2.252, 4.955];
export const stabPoint: Point = (x, c) => {
  const z0 = stab.le(x), z1 = Math.min(stab.te(x), 6.8 + (4.9 + 0.055 - x) / 0.585), z = mix(z0, Math.max(z0 + 0.02, z1), c), [a, b] = foilAt(stab, x, clamp(depthOf(stab, x, z))), m = (a + b) / 2, k = z1 < stab.te(x) - 1e-6 ? Math.sqrt(clamp((z1 - z) / 0.03)) : 1;
  return c <= 0 ? [[x, m, z], [x, m, z]] : [[x, mix(m, a, k), z], [x, mix(m, b, k), z]];
};
/** what belongs to the tailplane inboard of the boom's side: the rib its root runs aft on beside the engine, and the pointed fairing on top of it that ends the fin's foot */
export function stabRoot(fixed = false): THREE.BufferGeometry {
  // (`fixed`: the last hand's breadth of the boom itself, ahead of it)
  const zs = fixed ? steps(TAIL_Z - 0.012, BOOM_END - 0.012, 0.09) : steps(BOOM_END, 7.5, 0.09), X1 = fixed ? 2.24 : 2.262;
  const inn = keys([[5.6, 1.856], [6.5, 1.853], [6.6, 1.866], [6.75, 1.912], [6.95, 1.968], [7.25, 2.069], [7.5, 2.15]]);
  const lo0 = keys([[5.6, -0.392], [5.85, -0.376], [6.05, -0.352], [6.25, -0.323], [6.45, -0.314], [6.65, -0.296], [7, -0.296], [7.5, -0.301]]), hi0 = keys([[5.6, -0.108], [5.75, -0.136], [5.95, -0.178], [6.15, -0.22], [6.35, -0.247], [6.55, -0.262], [6.65, -0.28], [7, -0.285], [7.5, -0.295]]);
  const lo1 = keys([[5.6, -0.391], [6.05, -0.385], [6.45, -0.374], [6.85, -0.357], [7.05, -0.346], [7.25, -0.331], [7.5, -0.312]]), hi1 = keys([[5.6, -0.108], [5.75, -0.133], [5.95, -0.154], [6.15, -0.169], [6.45, -0.193], [6.85, -0.223], [7.05, -0.24], [7.25, -0.261], [7.5, -0.288]]);
  const us = [0, 0.12, 0.3, 0.55, 0.8, 1], bow = (u: number) => Math.sin((Math.PI / 2) * u);
  const ring = (z: number): P3[] => { const x = inn(z); return [...us.map((u): P3 => [mix(x, X1, u), mix(lo0(z), lo1(z), bow(u)), z]), ...us.slice().reverse().map((u): P3 => [mix(x, X1, u), mix(hi0(z), hi1(z), bow(u)), z])]; };
  const rows = zs.map((z) => { const r = ring(z); return [...r, r[0]]; }), g = [sheet(rows), lid(rows[0].slice(0, -1), true), lid(last(rows).slice(0, -1), false)];
  if (fixed) return join(g);
  // (the fairing: an upright half cone)
  const top = keys([[5.6, 0.25], [5.75, 0.247], [5.85, 0.217], [5.95, 0.179], [6.05, 0.124], [6.15, 0.059], [6.25, -0.004], [6.35, -0.069], [6.45, -0.129], [6.54, -0.2]]), wid = keys([[5.6, 0.0845], [5.9, 0.084], [6.1, 0.077], [6.25, 0.066], [6.38, 0.05], [6.48, 0.03], [6.54, 0.003]]), n = 14;
  const shell = (z: number): P3[] => range(n + 1, (i) => { const a = (Math.PI * i) / n, c = Math.cos(a), s = Math.sin(a), b = hi1(z) - 0.02, e = mix(0.3, 0.75, clamp((z - 5.75) / 0.3)); return [FIN_X + wid(z) * Math.sign(c) * Math.abs(c) ** e, b + Math.max(0.001, top(z) - b) * s ** e, z]; });
  const zc = [BOOM_END, 5.75, 5.82, ...steps(5.88, 6.4, 0.07), 6.45, 6.5, 6.54], first = shell(zc[0]);
  g.push(sheet(zc.map(shell)), lid(first, true));
  return join(g);
}
/** the boom's flat end, a finger ahead of what turns behind it */
const BOOM_END = 5.812;
/** the pod at the wing's tip: a round tube, a little flat on its shoulders, with a low rib along its top, its bottom and its outer side; round grey ends */
export const POD = { x: 7.46, y: (z: number) => 0.194 + (z - 1.2) * 0.0347, z0: 0.385, z1: 5.165, cap: [0.72, 4.82] } as const;
export function tipPod(part: 'tube' | 'ends'): THREE.BufferGeometry {
  const r = keys([[0, 0.185], [20, 0.173], [40, 0.164], [60, 0.166], [76, 0.18], [84, 0.199], [96, 0.199], [104, 0.183], [120, 0.181], [140, 0.186], [180, 0.189], [220, 0.187], [240, 0.182], [252, 0.183], [257, 0.2], [264, 0.2], [270, 0.183], [290, 0.171], [320, 0.163], [340, 0.174], [360, 0.185]]);
  const f = keys([[0.385, 0], [0.39, 0.14], [0.4, 0.26], [0.42, 0.42], [0.45, 0.58], [0.5, 0.75], [0.56, 0.87], [0.63, 0.95], [0.72, 1], [4.82, 1], [4.9, 0.95], [4.97, 0.88], [5.03, 0.78], [5.09, 0.63], [5.13, 0.47], [5.155, 0.28], [5.162, 0.15], [5.165, 0]]);
  const angs = [0, 14, 28, 42, 56, 70, 78, 83, 87, 93, 97, 102, 112, 126, 140, 158, 180, 200, 220, 238, 251, 256, 260, 264, 269, 280, 294, 308, 322, 336, 350, 360].map((a) => (a * Math.PI) / 180);
  const row = (z: number, round: number): P3[] => angs.map((a) => { const q = mix(r((a * 180) / Math.PI), 0.179, round) * (z > 0.72 && z < 4.82 ? 1 : f(z)); return [POD.x + Math.cos(a) * q, POD.y(z) + Math.sin(a) * q, z]; });
  if (part === 'tube') return sheet([row(0.72, 1), row(0.721, 0.6), row(0.76, 0), ...steps(0.9, 4.65, 0.55).map((z) => row(z, 0)), row(4.78, 0), row(4.819, 0.6), row(4.82, 1)]);
  return join([sheet([0.385, 0.39, 0.4, 0.42, 0.45, 0.5, 0.56, 0.63, 0.72].map((z) => row(z, 1))), sheet([4.82, 4.9, 4.97, 5.03, 5.09, 5.13, 5.155, 5.162, 5.165].map((z) => row(z, 1)))]);
}
/** the plate that fills the corner between the wing's leading edge and the pod, hollow in front */
export function tipCorner(): THREE.BufferGeometry {
  const X = steps(6.86, 7.3, 0.044), zf = (x: number) => wing.le(x) - 0.62 * (1 - Math.sqrt(Math.max(0, 1 - clamp((x - 6.86) / 0.44) ** 2))), lo = X.map((x): P3[] => { const z0 = zf(x) - 0.002, a = foilAt(wing, x, 0.09); return [[x, mix(a[0], a[1], 0.5) - 0.004, z0], [x, a[0] - 0.003, wing.le(x) + 0.09 * (wing.te(x) - wing.le(x))]]; }), hi = X.map((x): P3[] => { const z0 = zf(x) - 0.002, a = foilAt(wing, x, 0.09); return [[x, mix(a[0], a[1], 0.5) + 0.004, z0], [x, a[1] + 0.003, wing.le(x) + 0.09 * (wing.te(x) - wing.le(x))]]; });
  return join([sheet(lo, true), sheet(hi), sheet(lo.map((p, i) => [hi[i][0], p[0]]))]);
}
/** the fin stands upright at FIN_X; its top edge falls away aft. `y` is the station; behind the hinge the rudder. */
export const FIN_X = 2.156, FIN_FOOT = 0.25, FIN_TOP: Fn = (z) => 3.675 - 0.2184 * (z - 5.15);
export const RUDDER = { y0: 0.256, y1: 2.545, hinge: (y: number) => 4.918 + 0.2889 * (y - 0.79), front: (y: number) => (y < 0.79 ? 4.918 : 4.918 + 0.2889 * (y - 0.79)) };
/** how high the shelf beside the fin lies at z: the fin's foot follows it */
const FOOT_Y = keys(steps(2, TAIL_Z, 0.3).map((z): P2 => { const s = shelf(z); return [z, s[1][1]]; }), true);
const FIN_TE = (y: number) => (y < FIN_FOOT - 1e-6 ? BOOM_END : fin.te(y));
const finThick = (y: number, z: number): number => { const h = Math.max(FIN_FOOT, y), [a, b] = foilAt(fin, h, clamp(depthOf(fin, h, z))); return (b - a) / 2; };
export const finPoint: Point = (y, c) => {
  // (over the last hand's breadth the stations lean to the top edge's slant)
  const k = clamp((y - 3.2) / 0.42), z0 = fin.le(y), z = mix(z0, FIN_TE(y), c), h = y >= 3.2 ? mix(3.2, FIN_TOP(z), k) : y, zz = y >= 3.2 ? mix(fin.le(h), fin.te(h), c) : z, t = c <= 0 ? 0 : finThick(Math.min(h, 3.6), zz) * Math.sqrt(Math.max(0, 1 - Math.max(0, (k - 0.93) / 0.07) ** 2));
  return [[FIN_X - t, h, zz], [FIN_X + t, h, zz]];
};
export const finDepth = (y: number, z: number) => (z - fin.le(y)) / (FIN_TE(y) - fin.le(y));
/** the foot's half width: it stays as wide as the boom under it to its flat rear end */
const FOOT_W = keys([[2, 0], [3.2, 0.03], [3.8, 0.074], [4.3, 0.0845], [5.8, 0.0845]]);
/** the fin's foot between the shelf and the rudder's lower edge, right side: from its leading edge to z = 5.8 */
export function finFoot(): THREE.BufferGeometry {
  const zs = [...steps(fin.le(FIN_FOOT), BOOM_END - 0.012, 0.09)], z0 = zs[0], ys = (z: number) => Math.min(FIN_FOOT, FOOT_Y(z) - 0.02);
  const row = (z: number, s: number): P3[] => { const t = Math.max(0, z <= z0 + 1e-6 ? 0 : finThick(FIN_FOOT, z)), b = Math.max(t, FOOT_W(z)), a = ys(z); return [[FIN_X + s * b, a, z], [FIN_X + s * b, mix(a, 0.19, 0.5), z], [FIN_X + s * b, 0.19, z], [FIN_X + s * mix(t, b, 0.8), 0.228, z], [FIN_X + s * t, FIN_FOOT, z]]; };
  const lidRow = (z: number): P3[] => [last(row(z, -1)), last(row(z, 1))], zr = zs.filter((z) => z > 4.8);
  return join([sheet(zs.map((z) => row(z, 1))), sheet(zs.map((z) => row(z, -1)), true), sheet(zr.map(lidRow), true), sheet([row(last(zs), -1), row(last(zs), 1)], true)]);
}
/** the ventral fin, by its station down from the axis; its lower edge rises aft */
export const VENTRAL_X = 2.19;
export const ventralPoint: Point = (y, c) => {
  const k = clamp((y - 0.95) / 0.35), z = mix(ventral.le(y), 5.41, c), h = y > 0.95 ? mix(0.95, 1.283 - 0.17 * clamp(z - 4.38), k) : y, z1 = y > 0.95 ? mix(ventral.le(h), 5.41, c) : z, [a, b] = foilAt(ventral, Math.min(h, 1.25), clamp(depthOf(ventral, h, z1))), t = c <= 0 ? 0 : ((b - a) / 2) * Math.sqrt(Math.max(0, 1 - Math.max(0, (k - 0.93) / 0.07) ** 2));
  return [[VENTRAL_X - t, -h, z1], [VENTRAL_X + t, -h, z1]];
};

// --- the body -------------------------------------------------------------------------------------------------------------------------

export interface Hull { skin: THREE.BufferGeometry; tail: THREE.BufferGeometry; glass: (out?: number) => THREE.BufferGeometry; duct: THREE.BufferGeometry; slot: THREE.BufferGeometry }
const pair = (g: THREE.BufferGeometry) => [g, mirror(g)];
/** stations along the jet between a and b that include every place in `at` */
const grid = (a: number, b: number, d: number, at: number[] = []): number[] => { const k = [a, ...at.filter((z) => z > a + 1e-6 && z < b - 1e-6).sort((p, q) => p - q), b]; return k.flatMap((z, i) => (i ? steps(k[i - 1], z, d).slice(1) : [z])); };

/** the fixed part of the wing, right side: a box between the hinge lines that grows out of the body, the outer end whole */
function wingBox(zs: number[]): THREE.BufferGeometry[] {
  const X0 = 2.32, n = { n: 26 }, c0 = (x: number) => depthOf(wing, x, lefHinge(x)), c1 = (x: number) => depthOf(wing, x, flapHinge(x)), g: THREE.BufferGeometry[] = [];
  g.push(stretch(wingPoint, [X0, ...grid(X0, FLAPERON[1], 0.2).slice(1)], c0, c1, { ...n, nose: 0.035, ends: [false, true] }));
  g.push(stretch(wingPoint, grid(FLAPERON[1], LEF[1], 0.2), c0, () => 1, { ...n, nose: 0.035, ends: [true, false] }));
  g.push(stretch(wingPoint, grid(LEF[1], WING_OUT, 0.13), () => 0, () => 1, { ...n, ends: [true, false] }));
  // (from the body's edge out to its first station: the same points as that station's own)
  const N = Math.round(stretchCount(26)), cs = range(N + 1, (i) => mix(c0(X0), c1(X0), i / N)), a = zs.filter((z) => z >= WING_BOX[0] - 1e-6 && z <= WING_BOX[1] + 1e-6);
  const lo = a.map((z): P3 => { const p = last(undRow(z)); return [p[0], p[1], z]; }), hi = a.map((z): P3 => { const p = upper(z); return [p[0], p[1], z]; });
  g.push(zip(cs.map((c) => wingPoint(X0, c)[0]), lo, false), zip(cs.map((c) => wingPoint(X0, c)[1]), hi, true));
  // (closed ahead and behind, between the hinge lines' ends)
  const e = (k: number, c: number, turn: boolean) => { const [l, h] = wingPoint(X0, c); g.push(sheet([[lo[k], hi[k]], [l, h]], turn)); };
  e(0, cs[0], false); e(lo.length - 1, cs[N], true);
  return g;
}
/** where the wing's box meets the body, along the jet: from one hinge to the other */
const WING_BOX: P2 = [lefHinge(WING_IN), flapHinge(2.2)];
/** how many steps stretch() makes across a surface asked for `n` */
const stretchCount = (n: number) => (stretch(wingPoint, [3, 3.1], () => 0.3, () => 0.6, { n, ends: [false, false] }).getAttribute('position').count / 2 - 6) / 2 - 1;

export function hull(): Hull {
  const g: THREE.BufferGeometry[] = [], tail: THREE.BufferGeometry[] = [], add = (zs: number[], f: (z: number) => P2[], turn = false) => g.push(sheet(zs.map((z) => put(f(z), z)), turn));
  // (one set of stations for every strip, so that they share their border points)
  const Z = [GLASS_Z[0], -8.925, -8.915, -8.9, -8.88, -8.85, -8.81, ...grid(-8.76, -5.2, 0.06, [CHINE_Z, GLASS_Z[1]]), -5.17, -5.14, -5.12, -5.108, ...grid(HUMP_Z, CONE_Z, 0.088, [RAMP_Z, SLOT_END, ...STRAKE_Z, LIP_Z, ...WING_BOX, SPINE_Z, FIN_Z, BOOM_Z, TAIL_Z])];
  const between = (a: number, b: number) => Z.filter((z) => z >= a - 1e-6 && z <= b + 1e-6), before = (z: number) => last(Z.filter((q) => q < z - 1e-6)), upTo = (a: number, b: number) => between(a, before(b));
  /** where one set of strips ends and another begins: the last row of the one joined to the first of the other, a station on */
  const turnInto = (z: number, a: (z: number) => P2[], b: (z: number) => P2[]) => g.push(zip(put(a(before(z)), before(z)), put(b(z), z))), row = (...f: ((z: number) => P2[])[]) => (z: number) => f.flatMap((q, i) => (i ? q(z).slice(1) : q(z)));
  // the nose, back to where the chines begin
  const zn = [-12.36, -12.33, -12.28, ...steps(-12.2, -9.4, 0.1), ...steps(-9.4, GLASS_Z[0], 0.055).slice(1), ...upTo(GLASS_Z[0], CHINE_Z).slice(1)];
  const first = noseRow(-12.33), my = (first[0][1] + last(first)[1]) / 2, tipRow = first.map(([x, y]): P2 => [x * 0.66, my + (y - my) * 0.66]);
  g.push(sheet([first.map((): P3 => [0, my, NOSE_Z]), ...zn.map((z, i) => put(i ? noseRow(z) : tipRow, z))]));
  // the forebody: belly and side
  turnInto(CHINE_Z, noseRow, row(belRow, sideRow));
  add(upTo(CHINE_Z, RAMP_Z), belRow);
  add(upTo(CHINE_Z, HUMP_Z), sideRow);
  // the frame under the glass, and the hump behind it
  const zt = between(GLASS_Z[0], GLASS_Z[1]);
  add(zt, (z) => frameRow(z));
  // (its first row lies on the glass's and the frame's last points: no crack between them)
  const zh = between(GLASS_Z[1], HUMP_Z);
  { const p = topRow(GLASS_Z[1]), b = clamp(FRAME(GLASS_Z[1]) / length(p)), row0 = [...along(p, 4, 0, b), ...along(p, 16, b, 1).slice(1)]; g.push(sheet(zh.map((z, i) => put(i ? ((q) => [...along(q, 4, 0, b), ...along(q, 16, b, 1).slice(1)])(topRow(z)) : row0, z)))); }
  // the upper side over the engines
  const zd = between(FIN_Z, TAIL_Z);
  turnInto(HUMP_Z, sideRow, backRow);
  add(upTo(HUMP_Z, SPINE_Z), backRow);
  turnInto(SPINE_Z, backRow, row(bak2Row, spineRow));
  add(upTo(SPINE_Z, FIN_Z), bak2Row);
  add(upTo(SPINE_Z, CONE_Z), spineRow);
  turnInto(FIN_Z, bak2Row, row(shelfRow, humpRow, deckRow));
  add(zd, shelfRow); add(zd, humpRow); add(upTo(FIN_Z, TAIL_Z), deckRow);
  // the underside: tunnel, strake, boxes, fillets, booms
  const zu = between(RAMP_Z, BOOM_Z), ze = between(BOOM_Z, TAIL_Z), zv = upTo(RAMP_Z, BOOM_Z);
  turnInto(RAMP_Z, belRow, row(tunRow, gapRow, undRow));
  add(upTo(RAMP_Z, TAIL_Z), tunRow);
  add(zv, undRow);
  add(zv.filter((z) => z >= SLOT_END - 1e-6), gloRow);
  add([...zu.filter((z) => z >= LIP_Z - 1e-6), ...ze.slice(1)], nacRow);
  // (the strake's blunt end, on beside the leading-edge flap's root; and beside the flaperon's)
  const blunt = (z: number): P2[] => { const a = last(undRow(z)), b = upper(z), k = 0.02 * clamp((STRAKE_Z[1] - z) / 0.1); return range(5, (i): P2 => [mix(a[0], b[0], i / 4) + Math.sin((Math.PI * i) / 4) * Math.min(k, 0.3 * (b[1] - a[1])), mix(a[1], b[1], i / 4)]); };
  add(zu.filter((z) => z >= STRAKE_Z[0] - 1e-6 && z <= WING_BOX[0] + 0.1), blunt);
  add(zv.filter((z) => z >= WING_BOX[1] - 0.1), blunt);
  g.push(...wingBox(zu));
  turnInto(BOOM_Z, row(gloRow, undRow, blunt), boomRow);
  add(ze, boomRow);
  // the tail: the boom's flat end, the sting and its shelf
  { const b = put(boomRow(TAIL_Z), TAIL_Z), s = put(shelfRow(TAIL_Z), TAIL_Z), n = nacRow(TAIL_Z).length; g.push(lid([...b, ...s.slice(1), ...put(RING0.slice(n, n + 4).reverse(), TAIL_Z)], false)); }
  g.push(stabRoot(true));
  turnInto(TAIL_Z, tunRow, stbRow); turnInto(TAIL_Z, deckRow, stdRow);
  { const q = upTo(TAIL_Z, CONE_Z); add(q, stbRow); add(q, lipRow); add(q, stdRow); }
  turnInto(CONE_Z, row(stbRow, lipRow, stdRow, spineRow), coneRow);
  const zc = [...grid(CONE_Z, 9.3, 0.09), 9.36, 9.4, 9.43], ce = coneRow(9.43);
  g.push(sheet([...zc.map((z) => put(coneRow(z), z)), ce.map((): P3 => [0, 0.002, END_Z])]));
  // the engines' rings behind the booms
  const zg = [TAIL_Z, ...grid(5.64, ENGINE.z, 0.075)];
  tail.push(sheet(zg.map((z) => put(ringRow(z), z))));
  // (turned in at the end, towards the nozzle)
  { const e = ringRow(ENGINE.z), into = (k: number, z: number) => put(e.map(([x, y]): P2 => [mix(ENGINE.x, x, k), mix(ENGINE.y, y, k)]), z); tail.push(sheet([put(e, ENGINE.z), into(0.9965, ENGINE.z + 0.002), into(0.9935, ENGINE.z - 0.001), into(0.992, ENGINE.z - 0.1)])); }
  const inn = intake();
  g.push(inn.skin);
  const skin = creased(join(g.flatMap(pair))), gz = zt.filter((z) => z < GLASS_Z[1] - 0.004).concat(GLASS_Z[1]);
  const glass = (out = 0) => { const q = clearView(gz.map((z) => put(glassRow(z, 16), z))); if (out) push(q, out); return q; };
  return { skin, tail: creased(join(tail.flatMap(pair))), glass, duct: join(pair(inn.duct)), slot: creased(join(pair(inn.slot))) };
}

// --- places on the skin, for the parts that sit on it --------------------------------------------------------------------------------------

/** the outline's right half at z, belly to top (the wing's root closed; the engines' rings behind the booms left out) */
export function outline(z: number): P2[] {
  const j = (...r: P2[][]) => r.flatMap((p, i) => (i ? p.slice(1) : p));
  if (z <= GLASS_Z[0]) return noseRow(Math.max(z, -12.33));
  if (z <= CHINE_Z) return j(noseRow(z), topRow(z));
  if (z <= HUMP_Z) return j(belRow(z), sideRow(z), topRow(z));
  if (z <= RAMP_Z) return j(belRow(z), backRow(z));
  const up = z <= SPINE_Z ? backRow(z) : z <= FIN_Z ? j(bak2Row(z), spineRow(z)) : z <= TAIL_Z ? j(shelfRow(z), humpRow(z), deckRow(z), spineRow(z)) : [];
  if (z <= SLOT_END) return j(tunRow(z), gapRow(z), undRow(z), up);
  if (z <= LIP_Z) return [...tunRow(z), ...gloRow(z), ...undRow(z).slice(1), ...up];
  if (z <= BOOM_Z) return [...j(tunRow(z), nacRow(z), gloRow(z), undRow(z)), ...up];
  if (z <= TAIL_Z) return j(tunRow(z), nacRow(z), boomRow(z), up);
  if (z <= CONE_Z) return j(stbRow(z), lipRow(z), stdRow(z), spineRow(z));
  return coneRow(Math.min(z, 9.43));
}
const kept = new Map<number, P2[]>();
/** the outline at a whole centimetre, kept */
export function section(cm: number): P2[] {
  let r = kept.get(cm);
  if (!r) kept.set(cm, (r = roughly(2, () => outline(cm / 100))));
  return r;
}
/** the fairing between the engine's box and the wing (the skin of the main gear's doors): its two edges, and the height of it and of the wing's underside beyond it */
const rootRows = lately((z) => ({ d: D(z), glo: gloRow(z), und: undRow(z) }));
export const wingRoot = {
  crease: C,
  edge: D,
  under(x: number, z: number): number {
    // (its rows every half millimetre along the jet)
    const e = rootRows(Math.round(z * 2000) / 2000), r = x <= e.d[0] ? e.glo : e.und;
    if (x > last(r)[0]) return foilAt(wing, x, Math.min(1, Math.max(0, depthOf(wing, x, z))))[0];
    let i = 1;
    while (i < r.length - 1 && r[i][0] < x) i++;
    const a = r[i - 1], b = r[i];
    return mix(a[1], b[1], Math.min(1, Math.max(0, (x - a[0]) / (b[0] - a[0] || 1))));
  },
};
/** the body's height at x across and z along: its upper or its lower skin (from the two sections beside it) */
export function skinY(x: number, z: number, up: boolean): number {
  const q = z * 100, k = Math.floor(q + 1e-7), f = q - k, ax = Math.abs(x), a = heightAt(section(k), ax, up);
  if (f < 1e-6) return a;
  const b = heightAt(section(k + 1), ax, up);
  return Number.isFinite(a) && Number.isFinite(b) ? mix(a, b, f) : heightAt(outline(z), ax, up);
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

/** The corner between the boom and the flaperon's inner end. The flaperon runs on inwards to the boom's side, its front corner cut off; the
 * wing's skin fills that corner. `moving` belongs to the flaperon, `fixed` to the wing, `seal` lies in the slit between it and the boom. */
export function flaperonRoot(): { moving: THREE.BufferGeometry; fixed: THREE.BufferGeometry; seal: THREE.BufferGeometry } {
  const X = FLAPERON[0], te = wing.te(X), cut = (z: number) => mix(X - 0.003, 2.19, clamp((z - 2.4) / 0.14)), boom = (z: number) => skinX(0.24, z), inner = (z: number) => Math.min(X, Math.max(cut(z) + 0.004, boom(z) + 0.006));
  const thick = (x: number, z: number) => foilAt(wing, x, clamp(depthOf(wing, x, z))), zm = [2.46, 2.5, 2.545, ...steps(2.62, te - 0.05, 0.12), te - 0.02, te];
  const slab = (zs: number[], a: (z: number) => number, b: (z: number) => number, y: (x: number, z: number) => P2, side: 1 | -1): THREE.BufferGeometry[] => [
    sheet(zs.map((z): P3[] => [a(z), b(z)].map((x): P3 => [x, y(x, z)[1], z])), true),
    sheet(zs.map((z): P3[] => [b(z), a(z)].map((x): P3 => [x, y(x, z)[0], z])), true),
    sheet(zs.map((z): P3[] => { const x = (side > 0 ? b : a)(z), q = y(x, z), p: P3[] = [[x, q[0], z], [x, q[1], z]]; return side > 0 ? p.reverse() : p; }), true),
  ];
  const q0 = thick(X, zm[0]), xi = inner(zm[0]), moving = join([...slab(zm, inner, () => X + 0.0005, (_x, z) => thick(X, z), -1), sheet([[[xi, q0[0], zm[0]], [X, q0[0], zm[0]]], [[xi, q0[1], zm[0]], [X, q0[1], zm[0]]]], true)]);
  const edge = (z: number) => Math.min(2.45 + (z - 2.434) / 0.3889, cut(z)), zf = [2.327, 2.334, 2.345, ...steps(2.355, 2.4, 0.015), ...steps(2.4, 2.545, 0.024).slice(1)], fixed = join(slab(zf, (z) => boom(z) - 0.004, (z) => Math.max(boom(z) - 0.003, edge(z)), thick, 1));
  return { moving, fixed, seal: sheet(zm.map((z): P3[] => { const [a, b] = thick(X, z), y = (a + b) / 2; return [[boom(z) - 0.01, y, z], [inner(z) + 0.003, y, z]]; })) };
}
