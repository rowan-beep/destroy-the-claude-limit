// The Su-57's shape: the body with its two raked intakes, the LEVCONs over them, the wings, tailplanes and fins, built from the numbers in su57Skin.ts.
//
// The outlines from below were read off a photograph of a serial jet flying straight over the camera (Wikimedia Commons, "Su-57.jpg" in Cyrillic
// letters: the camera was solved from it, and every corner then lies within 2 cm on both sides): 20.1 m by 14.1 m, the leading edges swept 49 degrees.
// The cross-sections were measured on "SU-57" by apirozkov1988 (CC Attribution) and the fins and cockpit's outline on 'Sukhoi Su-57 "Felon"' by
// andertan (CC Attribution), both on Sketchfab. Where they differ, the photographs are right.
//
// The body is a set of strips that run along the jet between two of its edges, as on the F-22. From PART_Z back it is three bodies side by side: the
// sting in the middle, the engines' round sleeves, and outside them the flat booms that carry the tail.

import * as THREE from 'three';
import { P2, P3, join, mirror, dense } from './kit';
import { creased } from './f16Shape';
import { fine, steps, sheet, zip, clearView, push, heightAt, Point } from './f35aShape';
import { strip, lately, plane, foilAt, depthOf, poly, keys, along } from './gripenShape';
import type { Strip } from './gripenSkin';
import { TOP, OUT, LOW, GLOVE, UNDER, HOUSING, STING, STING_END, SLEEVE, BOOM_UP, BOOM_LOW, WING, LEVCON } from './su57Skin';

export { creased } from './f16Shape';
export { sheet, zip, stretch, steps, through, push, mesh, lid, outward } from './f35aShape';
export { foilAt, depthOf, poly, keys, along } from './gripenShape';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u); };
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
const last = <T>(a: T[]): T => a[a.length - 1];
const put = (r: P2[], z: number): P3[] => r.map(([x, y]) => [x, y, z]);
const pair = (g: THREE.BufferGeometry) => [g, mirror(g)];
/** stations along the jet between a and b, about `d` apart, that include every place in `at` */
export const grid = (a: number, b: number, d: number, at: readonly number[] = []): number[] => { const k = [a, ...at.filter((z) => z > a + 1e-6 && z < b - 1e-6).sort((p, q) => p - q), b]; return k.flatMap((z, i) => (i ? steps(k[i - 1], z, d).slice(1) : [z])); };

// --- the edges ------------------------------------------------------------------------------------------------------------------------

/** the nose's tip; where the LEVCONs' front edge leaves the nose's edge; where the slits beside the intakes close; where sting, sleeves and booms part; the booms' and the sleeves' ends; the sting's tip */
export const NOSE_Z = -10, ROOT_Z = -3.95, SLIT_Z = 0.12, PART_Z = 4.6, BOOM_Z = 7.3, SLEEVE_Z = 7.3, TAIL_Z = 10.1;
/** the engine's middle; at the nozzle it stands a little further out: the engines point outward by a degree */
export const SLEEVE_R = 0.664, ENGINE = { x: 1.42, y: -0.36 } as const, NACELLE: P2 = [1.45, -0.5], STING_Y = -0.37;
export const engineX = (z: number) => ENGINE.x + 0.06 * ease((z - PART_Z) / 5.2) * 1.05;
/** where the wing leaves the body */
export const WING_IN = 3.12;
/** the LEVCON from above: its front edge, the corner at its tip, the hinge at its rear, the cut beside the body */
export const LEV = { x0: 1.0, z0: -3.91, x1: 2.463, z1: -2.23, z2: -1.73, xr: 1.13, zr: -2.46 } as const;
export const LEV_TIP = 2.594;
export const levLe = (x: number) => LEV.z0 + ((LEV.z1 - LEV.z0) * (x - LEV.x0)) / (LEV.x1 - LEV.x0);
/** its front edge with the slanting edge of its tip; its rear one with the cut beside the body */
export const levFront = (x: number) => (x < LEV.x1 ? levLe(x) : LEV.z1 + ((LEV.z2 - LEV.z1) * (x - LEV.x1)) / (LEV_TIP - LEV.x1));
export const levRear = (x: number) => (x < LEV.xr ? -3.62 + ((LEV.zr + 3.62) * (x - LEV.x0)) / (LEV.xr - LEV.x0) : levHinge(x)) - 0.012;
export const levHinge = (x: number) => LEV.zr + ((LEV.z2 - LEV.zr) * (x - LEV.xr)) / (gloveX(LEV.z2) - LEV.xr);
/** the body's edge from above, the LEVCONs with it: the nose's sharp edge, the LEVCON, the glove over the intake, the wing's foot */
const GLOVE_X = poly([[-2.23, 2.463], [-1.4, 2.68], [-0.8, 2.835], [-0.3, 2.985], [0.139, WING_IN], [9, WING_IN]]);
export function gloveX(z: number): number { return GLOVE_X(z); }
/** the edge of the fixed body: beside the LEVCON it steps in to its root and runs out along its hinge */
export const rimX = (z: number): number => (z < -3.6 ? mix(0.95, 1.0, clamp((z - ROOT_Z) / 0.35)) : z < LEV.zr ? mix(1.0, LEV.xr, (z + 3.6) / (LEV.zr + 3.6)) : z < LEV.z2 ? LEV.xr + ((gloveX(LEV.z2) - LEV.xr) * (z - LEV.zr)) / (LEV.z2 - LEV.zr) : gloveX(z));

/** a strip's row at z with points between its numbers, kept; to look heights up in (`plain`) without them */
let plain = false;
const keep = (f: (z: number) => P2[]): ((z: number) => P2[]) => { const kept = new Map<number, (z: number) => P2[]>(); return (z) => { const k = plain ? 0 : dense(1); let g = kept.get(k); if (!g) kept.set(k, (g = lately(f))); return g(z); }; };
const rowOf = (o: Strip): ((z: number) => P2[]) => { const raw = strip(o); return keep((z) => (plain ? raw(z) : fine(raw(z), 1))); };
/** a strip of distances round a middle */
const round = (o: Strip, c: (z: number) => P2): ((z: number) => P2[]) => { const raw = strip(o); return keep((z) => { const [cx, cy] = c(z), r = raw(z).map(([a, d]): P2 => { const t = (a * Math.PI) / 1.8; return [cx + d * Math.cos(t), cy + d * Math.sin(t)]; }); return plain ? r : fine(r, 1); }); };
/**
 * How far the canopy's hump is let down from the measured model's, in the middle: worked out from four photographs together (two from the side; Wikimedia
 * Commons), 4 to 5 cm over the pilot, 9 cm behind the seat. It runs out towards the sides.
 */
const DROP = keys([[-7.95, 0], [-7.8, 0.006], [-7.6, 0.02], [-7.4, 0.035], [-7.2, 0.046], [-7, 0.05], [-6.6, 0.05], [-6.2, 0.045], [-6, 0.042], [-5.8, 0.042], [-5.6, 0.048], [-5.4, 0.06], [-5.2, 0.076], [-5, 0.089], [-4.8, 0.093], [-4.6, 0.087], [-4.4, 0.07], [-4.2, 0.05], [-4, 0.033], [-3.8, 0.019], [-3.6, 0.008], [-3.4, 0]]);
const topRaw = strip(TOP), lower = (z: number): P2[] => { const r = topRaw(z); if (z <= -7.95 || z >= -3.4) return r; const d = DROP(z), w = mix(0.95, 0.75, ease((z + 6.2) / 1.0)); return r.map(([x, y]): P2 => [x, y - d * Math.max(0, 1 - (x / w) ** 2) ** 2]); };
const topR = keep((z) => (plain ? lower(z) : fine(lower(z), 1))), outAll = rowOf(OUT), lowR = rowOf(LOW), gloveAll = rowOf(GLOVE), underR = rowOf(UNDER), bUpR = rowOf(BOOM_UP), bLowR = rowOf(BOOM_LOW);
const houseR = round(HOUSING, () => NACELLE), stingFore = round(STING, () => [0, STING_Y]), stingEnd = rowOf(STING_END), stingR = (z: number): P2[] => (z < 6.7 ? stingFore(z) : stingEnd(z)), sleeveNarrow = round(SLEEVE, (z) => [engineX(z), ENGINE.y]);
/** an engine's sleeve; aft it keeps its width up to the nozzle, as the overhead photograph shows (the measured model draws in too early there) */
const sleeveR = keep((z: number): P2[] => { const k = ease((z - 5.6) / 0.9); return z < PART_Z + 0.5 ? sleeveNarrow(z).map(([x, y]): P2 => { const q = 1 - ease((z - PART_Z) / 0.5), at = PART_Z - 0.002; return [x, mix(y, Math.max(lowY(x, at), Math.min(upY(x, at), y)), q)]; }) : k <= 0 ? sleeveNarrow(z) : sleeveNarrow(z).map(([x, y]): P2 => { const c = engineX(z), r = Math.hypot(x - c, y - ENGINE.y), q = 1 + (Math.max(0, SLEEVE_R - r) / r) * k; return [c + (x - c) * q, ENGINE.y + (y - ENGINE.y) * q]; }); });

const lineY = (r: P2[], x: number): number => { let i = 1, h = r.length - 1; while (i < h) { const m = (i + h) >> 1; if (r[m][0] < x) i = m + 1; else h = m; } const [a, b] = [r[i - 1], r[i]]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1))); };
/** `n` places across a row from x0 to x1, its own points kept between them */
const across = (r: P2[], x0: number, x1: number): P2[] => { const a = r[0][0], b = last(r)[0]; return r.map(([x], i): P2 => { const q = i === 0 ? x0 : i === r.length - 1 ? x1 : x0 + ((x - a) / (b - a)) * (x1 - x0); return [q, lineY(r, q)]; }); };
/** the crease between the back and the glove */
export const creaseX = (z: number) => last(topR(z))[0];
const HEM = 0.035;
const hem = (z: number) => HEM * ease((z - ROOT_Z - 0.02) / 0.2) * (1 - ease((z + 0.06) / 0.19));
/** the glove above, from the crease to the rounded edge */
const gloveUp = keep((z: number): P2[] => { const r = outAll(Math.max(-3.9, z)), c = last(topR(z)), e = Math.max(c[0], rimX(z) - hem(z)), q = across(r, Math.max(c[0], r[0][0]), Math.max(e, c[0])); q[0] = [...c]; if (z > PART_Z - 1e-6) return q; return q; });
/** and below, from the body's side */
const foot = (z: number): P2 => (z < -1.6 ? last(lowR(z)) : [0.955, lineY(gloveAll(Math.min(z, 0.5)), 0.955)]);
const gloveLow = keep((z: number): P2[] => { const r = gloveAll(Math.max(-3.7, z)), f = foot(z), q = across(r, f[0], Math.max(f[0], rimX(z) - hem(z))); q[0] = [...f]; return q; });

/** the skin outside the housing, from their joint to the wing's root: the glove's underside turns into the wing's between z 0.4 and 0.6 */
const MEET: P2 = [0.4, 0.6];
const outer = keep((z: number): P2[] => { const xj = last(houseR(z))[0], r = underR(Math.max(z, MEET[0])), q = across(r, xj, last(r)[0]), k = ease((z - MEET[0]) / (MEET[1] - MEET[0])); if (k >= 1) return q; const g = gloveAll(Math.min(z, MEET[1])); return q.map(([x, y]): P2 => [x, mix(lineY(g, x), y, k)]); });

// --- heights ---------------------------------------------------------------------------------------------------------------------------

/** where along z the skin under the jet is put together from other pieces */
export const LOW_JOINTS = [ROOT_Z, -1.6, -0.4, MEET[0], MEET[1], PART_Z, 6.7, SLEEVE_Z];
/** the underside across the jet at z as one line from the middle out, for looking up many heights on it */
export const lowLine = (z: number): P2[] => {
  const rows = z < PART_Z ? [lowR(z), z > -0.4 ? houseRow(z) : [], z < ROOT_Z ? [] : z < MEET[0] ? gloveAll(Math.max(-3.7, z)) : outer(z)] : [stingR(z), z <= SLEEVE_Z ? sleeveR(z) : [], z <= BOOM_Z ? bLowR(z) : []];
  // (at the ends of a piece the height may step: a point close by on either side)
  const xs = rows.flatMap((r) => (r.length ? [r[0][0] - 0.0004, r[0][0] + 0.0004, last(r)[0] - 0.0004, last(r)[0] + 0.0004, ...r.map((p) => p[0])] : [])).filter((x) => x >= 0.002).concat(0.002).sort((a, b) => a - b);
  return xs.filter((x, i) => !i || x > xs[i - 1] + 1e-5).map((x): P2 => [x, lowY(x, z)]);
};
export { lineY };
/** the highest and the lowest skin at x out and z along, the wings, tail and nozzles left out */
export const upY = (x: number, z: number): number => {
  x = Math.max(x, 0.002);
  if (z < PART_Z) return x <= creaseX(z) || z < ROOT_Z ? lineY(topR(z), x) : lineY(outAll(Math.max(-3.9, z)), x);
  let y = -9;
  const ring = (r: P2[]) => { for (let i = 0; i + 1 < r.length; i++) { const [a, b] = [r[i], r[i + 1]]; if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue; y = Math.max(y, mix(a[1], b[1], (x - a[0]) / (b[0] - a[0]))); } };
  if (x < 0.8) ring(stingR(z));
  if (x > 0.7 && x < 2.2 && z <= SLEEVE_Z) ring(sleeveR(z));
  if (x > 2.02 && z <= BOOM_Z) y = Math.max(y, lineY(bUpR(z), x));
  return y;
};
export const lowY = (x: number, z: number): number => {
  x = Math.max(x, 0.002);
  let y = 9;
  const ring = (r: P2[]) => { for (let i = 0; i + 1 < r.length; i++) { const [a, b] = [r[i], r[i + 1]]; if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue; y = Math.min(y, mix(a[1], b[1], (x - a[0]) / (b[0] - a[0]))); } };
  if (z < PART_Z) {
    const l = lowR(z);
    if (x <= last(l)[0]) y = lineY(l, x);
    if (z < ROOT_Z) return y;
    // (behind the intake the housing's skin bends at its ends to meet its neighbours: houseRow)
    if (z > -0.4) ring(z < MEET[0] ? houseR(z) : houseRow(z));
    if (x > last(l)[0]) y = Math.min(y, z < MEET[0] ? lineY(gloveAll(Math.max(-3.7, z)), x) : x > outer(z)[0][0] ? lineY(outer(z), x) : 9);
    if (y > 8) y = houseR(z)[x > NACELLE[0] ? houseR(z).length - 1 : 0][1];
    return y;
  }
  if (x < 0.8) ring(stingR(z));
  if (x > 0.7 && x < 2.2 && z <= SLEEVE_Z) ring(sleeveR(z));
  if (x > 2.02 && z <= BOOM_Z) y = Math.min(y, lineY(bLowR(z), x));
  return y;
};

// --- the wings, LEVCONs, tailplanes and fins ----------------------------------------------------------------------------------------------

/** the wing's planform: the leading edge to the slat's end, the two slanting corners of the tip piece, the trailing edge; and the slit ahead of the tailplane */
export const TIP = 7.05, KINK = 6.374, CORNER = 6.624;
export const wingLe = (x: number) => (x <= KINK ? 0.139 + 1.1676 * (x - 3.163) : 3.888 + 1.031 * (x - KINK));
export const wingTe = (x: number) => (x <= CORNER ? 5.99 + 0.172 * (CORNER - x) : 5.99 - 1.0097 * (x - CORNER));
/** the flaperon's inner end is cut slantwise, beside the tailplane's front edge */
export const NOTCH: P2 = [2.93, 5.55];
export const notchZ = (x: number) => NOTCH[1] + 1.165 * (x - NOTCH[0]);
export const wingEnd = (x: number) => Math.min(wingTe(x), notchZ(x));
export const wing = plane(WING, wingLe, wingTe);
/** thickness closes to the sharp front edge and to the thin rear one */
const closed = ([a, b]: P2, c: number, rear = 0.006): P2 => { const m = (a + b) / 2, k = Math.min(1, Math.sqrt(Math.max(0, c) / 0.02)), t = clamp((1 - c) / 0.12), h = ((b - a) / 2) * k, r = Math.min(h, rear / 2); return [m - mix(r, h, t), m + mix(r, h, t)]; };
const foilW = (x: number, z: number): P2 => { const c = clamp(depthOf(wing, x, z)), y = closed(foilAt(wing, x, c), c), m = (y[0] + y[1]) / 2, h = Math.min((y[1] - y[0]) / 2, 0.003 + 0.4 * Math.max(0, wingEnd(x) - z) + (x > 3.8 ? 1 : 0)); return [m - h, m + h]; };
/** the body's two sides where the wing begins */
const seat = (z: number): P2 => { const q = Math.max(-0.05, Math.min(z, 5.6)); return [q < MEET[0] ? last(gloveAll(q))[1] : q < PART_Z ? last(outer(q))[1] : last(bLowR(q))[1], q < PART_Z ? last(outAll(q))[1] : last(bUpR(q))[1]]; };
/** the wing's lower and upper side at x out and z along; beside the body it runs into the body's own skin */
export function wingAt(x: number, z: number): P2 {
  const y = foilW(x, z), k = 1 - ease((x - WING_IN) / 0.55);
  if (k <= 0) return y;
  const r = foilW(WING_IN, z), s = seat(z), lo = (s[0] - r[0]) * k, hi = (s[1] - r[1]) * k, m = (lo + hi) / 2, front = Math.min(1, Math.sqrt(Math.max(0, z - wingLe(x)) / 0.12)), h = ((hi - lo) / 2) * front;
  return [y[0] + m - h, y[1] + m + h];
}
export const wingPoint: Point = (x, c) => { const z = mix(wingLe(x), wingTe(x), c), [a, b] = wingAt(x, z); if (c <= 0) { const m = (a + b) / 2; return [[x, m, z], [x, m, z]]; } return [[x, a, z], [x, b, z]]; };
/** the hinge lines: slat, flaperon and aileron; the split between the last two; where the tip piece begins */
export const SPLIT = 4.92, SLAT_OUT = 6.28, AILERON_OUT = 6.28, FLAPERON_IN = 3.16;
export const slatHinge = (x: number) => 0.87 + 1.157 * (x - WING_IN);
export const flapHinge = (x: number) => 5.42 + 0.1665 * (4.91 - x);
export const aileronHinge = (x: number) => 5.41 + 0.1875 * (x - 4.93);

const lev = plane(LEVCON, levLe, () => -1.7);
/** the LEVCON's lower and upper side: the glove's own ahead of it, closing to the sharp front edge */
export const levAt = (x: number, z: number): P2 => { const c = clamp(depthOf(lev, x, z)); return closed(foilAt(lev, clamp((x - 1.05) / 1.4) * 1.4 + 1.05, c), c); };
export const levPoint: Point = (x, c) => { const z = mix(levFront(x), Math.max(levFront(x), levRear(x)), c), [a0, b0] = levAt(x, z), k = x > LEV.x1 ? Math.min(1, Math.sqrt(Math.max(0, z - levFront(x)) / 0.12)) : 1, h = ((b0 - a0) / 2) * k, a = (a0 + b0) / 2 - h, b = a + 2 * h; if (c <= 0) { const m = (a + b) / 2; return [[x, m, z], [x, m, z]]; } return [[x, a, z], [x, b, z]]; };

/** the tailplane from above: beside the boom's ridge it reaches forward to the notch in the wing, inboard it starts behind the boom */
export const STAB = { x0: 2.0, x1: 2.92, x2: 2.49, x3: 4.735, x4: 5.03, y: -0.13 } as const, STAB_PIVOT: P3 = [2.4, STAB.y, 7.45];
export const stabLe = (x: number) => (x < STAB.x1 ? BOOM_Z + 0.012 : 5.6 + 1.15 * (x - 2.9));
export const stabTe = (x: number) => (x <= STAB.x2 ? 7.98 + 2.6 * (x - STAB.x0) : x <= STAB.x3 ? 9.27 - 0.189 * (x - STAB.x2) : 8.846 - 2.83 * (x - STAB.x3));
export const stabAt = (x: number, z: number): P2 => {
  const h0 = 0.078 - 0.05 * clamp((x - STAB.x1) / (STAB.x4 - STAB.x1)), f = 5.6 + 1.15 * (x - 2.9), a = x > STAB.x1 ? Math.min(1, Math.sqrt(Math.max(0, z - f) / 0.5)) : 1, b = Math.min(1, (stabTe(x) - z) / mix(0.4, 1.2, clamp((x - 2.05) / 0.7)));
  return [STAB.y - Math.max(0.003, h0 * a * b) * (z - f < 1e-6 && x > STAB.x1 ? 0 : 1), STAB.y + Math.max(0.003, h0 * a * b) * (z - f < 1e-6 && x > STAB.x1 ? 0 : 1)];
};
export const stabPoint: Point = (x, c) => { const z = mix(stabLe(x), stabTe(x), c), [a, b] = stabAt(x, z); return [[x, a, z], [x, b, z]]; };

/** the ridge that carries the fin, from the scoop at its front to its point on the tailplane's rear corner: inner foot, inner and outer crest, outer foot, height */
export const RIDGE = {
  z0: 3.62, zp: 9.22,
  xi: keys([[3.5, 2.47], [4.5, 2.41], [6.5, 2.41], [7.3, 2.42], [8.2, 2.44], [9.22, 2.49]]), ci: keys([[3.5, 2.56], [4.5, 2.62], [6.5, 2.63], [7.3, 2.63], [8.2, 2.58], [9.22, 2.5]]),
  co: keys([[3.5, 2.71], [4.5, 2.79], [6.5, 2.8], [7.3, 2.79], [8.2, 2.68], [9.22, 2.5]]), xo: keys([[3.5, 2.8], [4.5, 2.91], [6.5, 2.92], [7.3, 2.915], [8.2, 2.82], [9.22, 2.51]]),
  top: keys([[3.5, 0.255], [4.5, 0.285], [6.6, 0.285], [7.3, 0.272], [8.0, 0.19], [8.6, 0.055], [9.22, -0.122]]),
} as const;
/** the ridge's section: over the boom, or over the moving tailplane */
export const ridgeRow = (z: number, on: (x: number) => number): P2[] => { const [a, b, c, d] = [RIDGE.xi(z), RIDGE.ci(z), RIDGE.co(z), RIDGE.xo(z)], t = RIDGE.top(z), q = Math.min(0.018, (c - b) / 2); return [[d, on(d) - 0.012], [mix(d, c, 0.94), mix(on(d), t, 0.94)], [c - q, t], [b + q, t], [mix(a, b, 0.94), mix(on(a), t, 0.94)], [a, on(a) - 0.012]]; };

/** the fin, in its own plane: `h` runs up its slant from the foot on the ridge; it leans out 26 degrees and moves whole */
export const CANT = (26 * Math.PI) / 180, FIN_FOOT: P2 = [2.71, 0.285], FIN_TOP = 2.019, FIN_PIVOT_Z = 6.25;
export const finLe = (h: number) => 4.15 + 0.941 * h, finTe = (h: number) => 7.5 - 0.297 * h;
export const finAt = (h: number, t: number, z: number): P3 => [FIN_FOOT[0] + h * Math.sin(CANT) + t * Math.cos(CANT), FIN_FOOT[1] + h * Math.cos(CANT) - t * Math.sin(CANT), z];
const FIN_C = poly([[0, 0.5], [0.1, 0.62], [0.3, 0.78], [0.5, 0.92], [0.7, 1], [0.82, 0.78], [0.92, 0.4], [1, 0.1]]);
export const finHalf = (h: number, c: number) => { const u = clamp(h / FIN_TOP), k = Math.min(1, Math.sqrt(Math.max(0, c) / 0.05)), e = h > FIN_TOP - 0.02 ? Math.sqrt(Math.max(0, 1 - ((h - FIN_TOP + 0.02) / 0.0205) ** 2)) : 1; return mix(0.082, 0.021, u ** 0.8) * FIN_C(clamp(c)) * k * e; };
export const finPoint: Point = (h, c) => { const z = mix(finLe(h), finTe(h), c), t = c <= 0 ? 0 : finHalf(h, c); return [finAt(h, -t, z), finAt(h, t, z)]; };
export const finDepth = (h: number, z: number) => (z - finLe(h)) / (finTe(h) - finLe(h));

// --- the glass ------------------------------------------------------------------------------------------------------------------------

/** the glass from above: the windscreen's point, its sides, and the hood's slanting rear edge */
const GLASS_SIDE = keys([[-7.44, 0], [-7.41, 0.1], [-7.33, 0.2], [-7.175, 0.3], [-6.94, 0.4], [-6.6, 0.49], [-6.27, 0.533], [-6.01, 0.546], [-5.82, 0.54], [-5.65, 0.52], [-5.45, 0.488], [-5.25, 0.45], [-5.13, 0.42]]);
export const GLASS_Z: P2 = [-7.44, -5.02], GLASS_REAR = -5.13;
/** the hood's rear edge stands almost square across, its two lower corners rounded */
const rearX = (z: number, x0: number, z0: number, z1: number) => { const t = clamp((z - z0) / (z1 - z0)); return x0 * Math.max(0, 1 - t ** 2.6) ** (1 / 1.5); };
export const glassX = (z: number) => (z <= GLASS_Z[0] || z >= GLASS_Z[1] ? 0 : z <= GLASS_REAR ? Math.max(0, GLASS_SIDE(z)) : rearX(z, GLASS_SIDE(GLASS_REAR), GLASS_REAR, GLASS_Z[1]));
/** the frame round it */
export const FRAME_Z: P2 = [-7.5, -4.95];
export const frameX = (z: number) => (z <= FRAME_Z[0] || z >= FRAME_Z[1] ? 0 : z <= GLASS_REAR ? (z < -7.3 ? 0.265 * ((z - FRAME_Z[0]) / 0.2) ** 0.55 : Math.max(0, GLASS_SIDE(z)) + 0.042 * Math.min(1, 0.83 + (z + 7.3))) : rearX(z, GLASS_SIDE(GLASS_REAR) + 0.042, GLASS_REAR, FRAME_Z[1]));
export const glassY = (x: number, z: number) => lineY(topR(z), x);
/** the bow between windscreen and hood: how far back it stands at x out */
export const bowZ = (x: number) => -6.13 + 0.25 * (x / 0.56) ** 2;
export const BOW = 0.064;
/** a band over the glass along the bow: rows of [how far aft of its middle, how far out of the glass]; from the left foot to the right one */
export const hoop = (rows: readonly P2[], n = 56): P3[][] => rows.map(([d, h]) => range(n + 1, (i): P3 => { const u = (2 * i) / n - 1; let x = 0.55 * Math.abs(u); for (let k = 0; k < 4; k++) x = Math.abs(u) * (glassX(bowZ(x) + d) + 0.012); const z = bowZ(x) + d, e = 0.01, sx = (glassY(x + e, z) - glassY(Math.max(0, x - e), z)) / (x > e ? 2 * e : e + x), sz = (glassY(x, z + e) - glassY(x, z - e)) / (2 * e), l = Math.hypot(sx, 1, sz); return [Math.sign(u) * (x - (h * sx) / l), glassY(x, z) + h / l, z - (h * sz) / l]; }));
/** how far out the skin (or the glass) over the cockpit is at height y */
export const glassAt = (y: number, z: number): number => { const r = topR(z); let i = 1; while (i < r.length - 1 && r[i][1] > y) i++; const [a, b] = [r[i - 1], r[i]]; return mix(a[0], b[0], clamp((a[1] - y) / (a[1] - b[1] || 1))); };

// --- the body -------------------------------------------------------------------------------------------------------------------------

/** the intake's lip, corner by corner as seen from the front: inner top, outer top, outer bottom (cut off), inner bottom (cut off) */
export const LIP: readonly P3[] = [[1.0, -0.205, -2.12], [2.0, -0.29, -1.44], [1.8, -0.9, -0.57], [1.6, -1.085, -0.5], [0.88, -1.045, -1.08], [0.785, -0.88, -1.27]];
/**
 * Where the mouth's pale lining bends and where it ends, corner by corner like LIP. The roof is a panel hinged along the first line and sloping down
 * from it into the duct, the inner wall leans out under it. Measured through the camera of the photograph "Su-57.jpg" (named in Cyrillic letters).
 */
export const HINGE: readonly P3[] = [[1.0, -0.28, -1.6], [1.88, -0.34, -1.26], [1.765, -0.9, -0.34], [1.575, -1.055, -0.28], [0.915, -1.02, -0.82], [0.845, -0.86, -1.0]];
export const THROAT: readonly P3[] = [[1.15, -0.5, -0.54], [1.8, -0.5, -0.4], [1.68, -0.88, 0.05], [1.53, -0.99, 0.08], [0.985, -0.97, -0.3], [0.98, -0.82, -0.4]];
/** the plane nearest to that line: z = a + b x + c y */
export const THROAT_AT = [-1.652, 0.467, -0.989] as const;
/** the blocker of vanes in front of the engine, at the end of the duct */
export const BLOCKER = { x: ENGINE.x, y: ENGINE.y, z: 3.3, r: 0.5 } as const;
/**
 * The duct's bends, [z, x, y, half width, half height, squareness]: back and down under the wheel's bay, then up to the engine.
 * GUESS: how deep the bend is and where; the drawings show the wheel lying over the duct there, which leaves it this much room. The blocker of vanes
 * ahead of the fan is reported from photographs into the intake (The Aviationist, December 2020), but no picture shows it clearly.
 */
export const BENDS = [[0.7, 1.17, -0.758, 0.335, 0.26, 2.4], [1.72, 1.15, -0.748, 0.31, 0.25, 2.4], [BLOCKER.z, BLOCKER.x, BLOCKER.y, BLOCKER.r, BLOCKER.r, 2]] as const;

const oval = ([, x, y, w, h, n]: (typeof BENDS)[number], a: number, out = 0): P2 => { const c = Math.cos(a), s = Math.sin(a), r = (Math.abs(c) ** n + Math.abs(s) ** n) ** (-1 / n); return [x + c * r * (w + out), y + s * r * (h + out)]; };
/** the duct's outside at `z` behind its first bend, `out` from its skin, at `a` radians from outboard up */
export const ductAt = (z: number, a: number, out = 0): P2 => { const j = z < BENDS[1][0] ? 0 : 1, k = ease(Math.min(1, Math.max(0, (z - BENDS[j][0]) / (BENDS[j + 1][0] - BENDS[j][0])))), p = oval(BENDS[j], a, out), q = oval(BENDS[j + 1], a, out); return [mix(p[0], q[0], k), mix(p[1], q[1], k)]; };

const TIP_P: P2 = [0, -0.297];
/** the upper skin from the sharp edge or the crease in to the middle, or to the glass */
const roofRow = keep((z: number): P2[] => { if (z <= NOSE_Z + 1e-6) return topR(z).map((): P2 => [...TIP_P]); const w = glassX(z), r = topR(z), R = last(r)[0]; return r.map(([x]): P2 => { const q = w + (x / (R || 1)) * (R - w); return [q, lineY(r, q)]; }).reverse(); });

/** the housing's skin from the belly round to the wing's root; its ends lie on theirs */
const jointLow = (z: number): P2 => last(lowR(z)), jointOut = (z: number): P2 => { if (z >= MEET[0]) return outer(z)[0]; const x = last(houseR(z))[0]; return [x, lineY(gloveAll(z), x)]; };
const houseRow = keep((z: number): P2[] => { const r = houseR(z), n = r.length, a = jointLow(z), b = jointOut(z), da: P2 = [a[0] - r[0][0], a[1] - r[0][1]], db: P2 = [b[0] - r[n - 1][0], b[1] - r[n - 1][1]]; return r.map(([x, y], i): P2 => { const t = i / (n - 1), p = (1 - clamp(t / 0.12)) ** 2, q = (1 - clamp((1 - t) / 0.16)) ** 2; return [x + da[0] * p + db[0] * q, y + da[1] * p + db[1] * q]; }); });

/** the side weapon bays' covers under the glove: inner and outer edge, and how low they hang */
export const POD_Z: P2 = [-1.66, 3.12];
const podIn = keys([[-1.66, 2.565], [-1.62, 2.52], [-1.5, 2.46], [-1.2, 2.42], [-0.5, 2.41], [0.4, 2.41], [1.2, 2.43], [2, 2.49], [2.6, 2.57], [3.12, 2.68]]), podOut = keys([[-1.66, 2.575], [-1.62, 2.6], [-1.5, 2.632], [-1.2, 2.71], [-0.5, 2.87], [0, 2.97], [0.5, 3.02], [1.2, 3.03], [2, 3.0], [2.6, 2.95], [3.12, 2.86]]);
const podLow = keys([[-1.66, 0.004], [-1.62, 0.045], [-1.5, 0.092], [-1.2, 0.153], [-0.5, 0.225], [0, 0.243], [0.6, 0.25], [1.4, 0.228], [2, 0.188], [2.6, 0.108], [3.12, 0.012]]);
export const podX = (z: number): P2 => [podIn(z), podOut(z)];
/** the cover's skin at z, from its inner edge to its outer one */
export const podRow = (z: number, n = 20): P2[] => { const [a, b] = podX(z), d = podLow(z); return range(n + 1, (i): P2 => { const u = -Math.cos((Math.PI * i) / n), x = mix(a, b, (u + 1) / 2); return [x, underY(x, z) + (i % n ? 0 : 0.004) - d * (1 - Math.abs(u) ** 1.8)]; }); };
const underY = (x: number, z: number) => lineY(z < MEET[0] ? gloveAll(Math.max(-3.7, z)) : outer(z), x);

export interface Hull { lining: THREE.BufferGeometry; marks: THREE.BufferGeometry; skin: THREE.BufferGeometry; glass: (out?: number) => THREE.BufferGeometry; duct: THREE.BufferGeometry; metal: THREE.BufferGeometry; dark: THREE.BufferGeometry }

/** where the bare metal round the engine begins: below at PART_Z, above it further back (angle in hundreds of degrees) */
export const metalZ = (a: number) => 4.63 + 0.4 * ease((Math.sin((a * Math.PI) / 1.8) + 0.45) / 0.9);

export function hull(): Hull {
  const g: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  const corners = [...GLASS_Z, -7.437, -7.43, -7.42, -7.4, -7.37, ...[0, 0.25, 0.45, 0.62, 0.75, 0.85, 0.92, 0.97, 0.992].map((t) => mix(GLASS_REAR, GLASS_Z[1], t))];
  const zn = [NOSE_Z, -9.9993, -9.998, -9.996, -9.993, -9.989, -9.983, -9.975, -9.963, -9.945, -9.92, -9.89, -9.84, -9.78, ...grid(-9.7, ROOT_Z, 0.09, corners)], zm = grid(ROOT_Z, PART_Z, 0.1, [-3.6, LEV.zr, LEV.z2, -1.6, SLIT_Z, 0.139, ...MEET]);
  // the nose: its upper side out to the sharp edge, its lower side from the keel to it
  g.push(sheet(zn.map((z) => put(roofRow(z), z))), sheet(zn.map((z) => put(z <= NOSE_Z + 1e-6 ? lowR(z).map((): P2 => [...TIP_P]) : lowR(z), z))));
  // the back, the glove beside it, the belly
  g.push(sheet(zm.map((z) => put(roofRow(z), z))), sheet(zm.map((z) => put(gloveUp(z).slice().reverse(), z))), sheet(zm.map((z) => put(lowR(z), z))));
  // the glove's underside, on over the intake; the body's side in the slit beside the intake
  const zg = zm.filter((z) => z <= MEET[0] + 1e-6);
  g.push(sheet(zg.map((z) => put(gloveLow(z), z))), sheet(zm.filter((z) => z >= -1.6 - 1e-6 && z <= 0.3).map((z) => { const a = last(lowR(z)), b = foot(z); return range(5, (i): P3 => [mix(a[0], b[0], i / 4), mix(a[1], b[1], i / 4), z]); })));
  // the rounded edge: beside the LEVCON's root, along its hinge, and out along the glove to the wing
  g.push(sheet(zm.filter((z) => z <= 0.139 + 1e-6).map((z) => { const a = last(gloveLow(z)), b = last(gloveUp(z)), d = hem(z); return range(9, (i): P3 => { const t = (Math.PI * i) / 8, u = (1 - Math.cos(t)) / 2; return [mix(a[0], b[0], u) + d * Math.sin(t), mix(a[1], b[1], u), z]; }); })));
  // the wing's root behind the glove, from below
  const zu = zm.filter((z) => z >= MEET[0] - 1e-6);
  g.push(sheet(zu.map((z) => put(outer(z), z))));

  // the side weapon bays' covers
  g.push(sheet([POD_Z[0], -1.655, -1.645, -1.63, -1.6, -1.55, ...grid(-1.48, POD_Z[1], 0.1)].map((z) => put(podRow(z), z))));

  // the intake: its lip runs from corner to corner; the housing's skin starts at it and becomes the engine's round housing
  const N = LIP.length, seg = 7, contour: P3[] = LIP.flatMap((a, k) => { const b = LIP[(k + 1) % N]; return range(seg, (i): P3 => [mix(a[0], b[0], i / seg), mix(a[1], b[1], i / seg), mix(a[2], b[2], i / seg)]); });
  /** the lip as seen from NACELLE's middle in a direction */
  const lipAt = (t: number): P3 => { const dx = Math.cos(t), dy = Math.sin(t); for (let k = 0; k < N; k++) { const a = LIP[k], b = LIP[(k + 1) % N], ax = a[0] - NACELLE[0], ay = a[1] - NACELLE[1], bx = b[0] - NACELLE[0], by = b[1] - NACELLE[1], d0 = ax * dy - ay * dx, d1 = bx * dy - by * dx; if (d0 * d1 > 0 || d0 === d1) continue; const u = d0 / (d0 - d1); if ((ax + (bx - ax) * u) * dx + (ay + (by - ay) * u) * dy > 0) return [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u)]; } return [...LIP[0]]; };
  const JOIN = MEET[0], h0 = houseRow(JOIN), hn = h0.length, angle = (p: P2) => { const t = Math.atan2(p[1] - NACELLE[1], p[0] - NACELLE[0]); return t > 2 ? t - 2 * Math.PI : t; }, a0 = angle(h0[0]), a1 = angle(h0[hn - 1]);
  // (each line of the housing runs to its own place on the lip: from the inner wall round to the outer wall's top)
  const T0 = Math.atan2(-0.6 - NACELLE[1], 0.87 - NACELLE[0]), T1 = Math.atan2(LIP[1][1] - 0.012 - NACELLE[1], LIP[1][0] - NACELLE[0]);
  const corner = [5, 4, 3, 2].map((k) => { const t = Math.atan2(LIP[k][1] - NACELLE[1], LIP[k][0] - NACELLE[0]); return t > 2 ? t - 2 * Math.PI : t; });
  const lipT = range(hn, (i) => mix(T0, T1, (angle(h0[i]) - a0) / (a1 - a0)));
  // (one line runs to each corner of the lip)
  for (const c of corner) { let m = 1; for (let i = 1; i < hn - 1; i++) if (Math.abs(lipT[i] - c) < Math.abs(lipT[m] - c)) m = i; lipT[m] = c; }
  const lips = lipT.map(lipAt), housePt = (i: number, s: number): P3 => { const l = lips[i], z = mix(l[2], JOIN, s), r = houseRow(Math.max(-0.4, z))[i], k = 1 - (1 - s) ** 1.8; return [mix(l[0], r[0], k), mix(l[1], r[1], k), z]; };
  g.push(sheet([...[0, 0.012, 0.03, 0.06, 0.1, ...range(17, (i) => 0.15 + (0.85 * i) / 16)].map((s) => range(hn, (i) => housePt(i, s))), ...zu.slice(1).map((z) => put(houseRow(z), z))]));
  // its inner wall, in the slit beside the nose, up to the glove; and its roof in the slit under the glove
  const top0 = LIP[0], inn = (u: number, s: number): P3 => { const a = lips[0], p: P3 = [mix(a[0], top0[0], u), mix(a[1], top0[1], u), mix(a[2], top0[2], u)], z = mix(p[2], SLIT_Z, s), q = housePt(0, clamp((z - lips[0][2]) / (JOIN - lips[0][2]))), f = foot(z), k = ease(s); return [mix(p[0], mix(q[0], f[0] + 0.03, u), k), mix(p[1], mix(q[1], f[1] + 0.01, u), k), z]; };
  g.push(sheet(range(13, (j) => range(9, (i) => inn(i / 8, (j / 12) ** 1.4))), true));
  g.push(sheet(range(8, (j) => range(13, (i): P3 => { const u = i / 12, s = j / 7, p: P3 = [mix(LIP[0][0], LIP[1][0], u), mix(LIP[0][1], LIP[1][1], u), mix(LIP[0][2], LIP[1][2], u)], z = p[2] + 0.75 * s, x = p[0] + 0.05 * s * u; return [x, mix(p[1], lineY(gloveAll(z), x) + 0.012, s ** 1.6), z]; })), true));

  // the lip itself and the duct
  const way = LIP.map((a, k): P2 => { const b = LIP[(k + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
  const miter = LIP.map((_, k): P2 => { const a = way[(k + N - 1) % N], b = way[k], d = 1 + a[0] * b[0] + a[1] * b[1]; return [(a[0] + b[0]) / d, (a[1] + b[1]) / d]; });
  /** the mouth's outline moved in by `d` and back by `dz` */
  const ring = (d: number, dz: number): P3[] => contour.map((p, n): P3 => { const k = Math.floor(n / seg), t = (n % seg) / seg, a = miter[k], b = miter[(k + 1) % N]; return [p[0] + d * mix(a[0], b[0], t), p[1] + d * mix(a[1], b[1], t), p[2] + dz]; });
  const shut = (r: P3[]) => [...r, r[0]];
  g.push(sheet([ring(0, 0), ring(0.003, -0.005), ring(0.008, -0.008), ring(0.014, -0.006)].map(shut)));
  const mouth = ring(0.05, 0.2), [hinge, throat] = [HINGE, THROAT].map((c) => c.flatMap((a, k) => { const b = c[(k + 1) % N]; return range(seg, (i): P3 => { const t = i / seg; return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }); }));
  /** the lining: `s` from the mouth to the hinge (at 0.4) and on to the throat */
  const lined = (i: number, s: number): P3 => { const j = i % mouth.length, [p, q, k] = s <= 0.4 ? [mouth[j], hinge[j], s / 0.4] : [hinge[j], throat[j], (s - 0.4) / 0.6]; return [mix(p[0], q[0], k), mix(p[1], q[1], k), mix(p[2], q[2], k)]; };
  const lining = creased(sheet([ring(0.014, -0.006), ring(0.019, 0.004), ring(0.03, 0.05), ring(0.042, 0.12), ...range(11, (j) => mouth.map((_, i) => lined(i, j / 10)))].map(shut)), 24); // (from the lip's edge in it is plain, not painted)
  // on it: the roof's hinge line, two rows of slots behind it with a bar between, a mark, some patches on the inner wall (the same photograph)
  const marks: THREE.BufferGeometry[] = [], spot = (i: number, s: number, di: number, ds: number) => { const at = (u: number, w: number): THREE.Vector3 => { const a = lined(Math.floor(u), w), b = lined(Math.floor(u) + 1, w), t = u - Math.floor(u); return new THREE.Vector3(mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)); }, q = [at(i - di, s - ds), at(i + di, s - ds), at(i + di, s + ds), at(i - di, s + ds)], n = q[1].clone().sub(q[0]).cross(q[3].clone().sub(q[0])).normalize(), c = lined(Math.floor(i), s), to = new THREE.Vector3(1.4 - c[0], -0.6 - c[1], 0); const turned = n.dot(to) < 0; if (turned) n.negate(); q.forEach((p) => p.addScaledVector(n, 0.003)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q.flatMap((p) => p.toArray()), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(q.flatMap(() => n.toArray()), 3)); g.setIndex(turned ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]); marks.push(g); };
  for (let j = 0; j < 8; j++) for (const [s, h] of [[0.555, 0.05], [0.77, 0.1]] as const) spot(seg * (0.09 + j * 0.119), s, seg * 0.041, h);
  for (let j = 0; j < 14; j++) spot((seg * (j + 0.5)) / 14, 0.404, seg * 0.0355, 0.0032);
  spot(seg * 0.17, 0.452, seg * 0.02, 0.008);
  for (const [t, s] of [[0.5, 0.52], [0.62, 0.5], [0.52, 0.62], [0.66, 0.61], [0.8, 0.66]] as const) spot((N - 1 + 1 - t) * seg, s, seg * 0.045, 0.028);
  const c0 = throat.reduce((m, p) => [m[0] + p[0] / mouth.length, m[1] + p[1] / mouth.length], [0, 0]), ang = throat.map((p) => Math.atan2(p[1] - c0[1], p[0] - c0[0]));
  const rows = [0, 0.015, 0.035, ...range(31, (i) => 0.06 + (0.94 * i) / 30)].map((t) => throat.map((p, i): P3 => {
    const z = mix(p[2], BLOCKER.z, t), j = z < BENDS[0][0] ? 0 : z < BENDS[1][0] ? 1 : 2, from = j ? oval(BENDS[j - 1], ang[i]) : p, z0 = j ? BENDS[j - 1][0] : p[2], to = oval(BENDS[j], ang[i]), k = ease((z - z0) / (BENDS[j][0] - z0));
    return [mix(from[0], to[0], k), mix(from[1], to[1], k), z];
  }));
  const duct = creased(sheet(rows.map(shut)), 50);

  // behind PART_Z: the sting, the sleeves, the booms
  const tail: P2 = [0, -0.27];
  g.push(sheet([...grid(PART_Z, 9.9, 0.12), 9.95, 10].map((z) => put(stingR(z), z)).concat([[10.03, 0.76], [10.06, 0.5], [10.08, 0.3], [10.093, 0.14], [TAIL_Z, 0]].map(([z, k]) => stingR(10).map(([x, y]): P3 => [x * k, mix(tail[1], y, k), z])))));
  const metal: THREE.BufferGeometry[] = [], angles = (() => { const raw = SLEEVE.p[0].filter((_, i) => i % 2 === 0).map((v) => v / 10000); return plain ? raw : fine(raw.map((a): P2 => [a, 0]), 1).map((p) => p[0]); })(), zj = angles.map(metalZ);
  const onSleeve = (i: number, z: number): P3 => { const p = sleeveR(z)[i]; return [p[0], p[1], z]; };
  g.push(sheet(range(5, (k) => angles.map((_, i) => onSleeve(i, mix(PART_Z, zj[i], k / 4))))));
  metal.push(sheet([...range(9, (k) => angles.map((_, i) => onSleeve(i, mix(zj[i], 5.6, k / 8)))), ...grid(5.6, SLEEVE_Z, 0.12).slice(1).map((z) => put(sleeveR(z), z)),
    // (its rear edge turns in round the nozzle's ball)
    ...[[-0.004, 0.008], [-0.012, 0.01], [-0.017, 0.002], [-0.017, -0.2]].map(([d, dz]) => sleeveR(SLEEVE_Z).map(([x, y]): P3 => { const c = engineX(SLEEVE_Z), r = Math.hypot(x - c, y - ENGINE.y), q = (r + d) / r; return [c + (x - c) * q, ENGINE.y + (y - ENGINE.y) * q, SLEEVE_Z + dz]; }))]));
  // (inside, all that shows through the gap round the ball: black, closed behind the engine's pipe)
  dark.push(sheet([[-0.017, 7.12], [-0.018, 6.7], [-0.02, 6.2], [-0.35, 6.19], [-1, 6.18]].map(([d, z]) => sleeveR(SLEEVE_Z).map(([x, y]): P3 => { const c = engineX(SLEEVE_Z), r = Math.hypot(x - c, y - ENGINE.y), q = Math.max(0.001, (r + d) / r); return [engineX(z) + (x - c) * q, ENGINE.y + (y - ENGINE.y) * q, z]; }))));
  // (behind the humps' and the housings' last frame the gaps between the three are closed)
  // (between the walls of the rear weapon bay only above its roof)
  { const xs = grid(0.45, WING_IN - 0.02, 0.04, [0.585, 0.588]), rear = xs.filter((x) => x > 2.03);
    g.push(sheet(rear.map((x) => range(4, (i): P3 => [x, mix(lineY(bLowR(PART_Z), x) + 0.001, lineY(bUpR(PART_Z), x) - 0.001, i / 3), PART_Z + 0.004]))));
    g.push(sheet(xs.map((x) => range(9, (i): P3 => [x, mix(x < 0.586 ? -0.125 : Math.min(x < 2.3 ? -0.3 : 9, lowY(x, PART_Z - 0.01)) + 0.001, upY(x, PART_Z - 0.01) - 0.001, i / 8), PART_Z - 0.004])), true)); }
  // (the booms: their skins end at the tailplane inboard, at the slit ahead of it outboard; walls close them)
  const xb = [...grid(2.02, 2.92, 0.09, [2.42]), ...grid(2.92, WING_IN, 0.07).slice(1)], end = (x: number) => (x <= 2.92 + 1e-6 ? BOOM_Z : Math.min(5.73, NOTCH[1] + 0.9 * (x - NOTCH[0])));
  const lane = (r: (z: number) => P2[], xs: number[], up: boolean) => { const n = Math.max(3, Math.round((end(xs[0]) - PART_Z) / 0.11)), rs = range(n + 1, (i) => xs.map((x): P3 => { const z = mix(PART_Z, end(x), i / n); return [x, lineY(r(z), x), z]; })); g.push(sheet(up ? rs.map((q) => q.reverse()) : rs)); };
  const xi = xb.filter((x) => x <= 2.92 + 1e-6), xo = xb.filter((x) => x >= 2.92 - 1e-6);
  for (const xs of [xi, xo]) { lane(bUpR, xs, true); lane(bLowR, xs, false); }
  // the skin that runs from the back, the belly and the booms into the engines' sleeves: whole where the three part, then a hollow that narrows aft to
  // where they touch (the photographs show no step and no slot there)
  for (const up of [true, false]) for (const inner of [true, false]) {
    const Z1 = 7.12, ringY = (r: P2[], x: number) => { let y = up ? -9 : 9; for (let i = 0; i + 1 < r.length; i++) { const [a, b] = [r[i], r[i + 1]]; if ((a[0] - x) * (b[0] - x) > 0 || a[0] === b[0]) continue; const q = mix(a[1], b[1], (x - a[0]) / (b[0] - a[0])); y = up ? Math.max(y, q) : Math.min(y, q); } return y; };
    const skinY = (x: number) => (up ? upY(x, PART_Z - 0.002) : lowY(x, PART_Z - 0.002));
    const row = (z: number): P3[] => {
      const t = (z - PART_Z) / (Z1 - PART_Z), k = ease(t), w = ease(t / 0.45);
      const xa = inner ? mix(up ? 0.5 : 0.52, 0.735, k) : mix(2.3, 2.13, k), xb = inner ? mix(up ? 0.98 : 0.95, 0.835, ease(t / 0.4)) : mix(up ? 1.93 : 2.03, 2.075, k);
      const ya = inner ? ringY(stingR(z), xa) : lineY((up ? bUpR : bLowR)(z), xa), yb = ringY(sleeveR(z), xb);
      // (it leaves both along their own slopes and bends where those two lines meet: so it lies over the two everywhere and crosses neither)
      const on = (x: number) => (inner ? ringY(stingR(z), x) : lineY((up ? bUpR : bLowR)(z), x)), D = 0.006, ma = (on(xa + D) - on(xa - D)) / (2 * D), mb = (ringY(sleeveR(z), xb + D) - ringY(sleeveR(z), xb - D)) / (2 * D);
      const q = (yb - ya + ma * xa - mb * xb) / (ma - mb), xc = Number.isFinite(q) ? clamp((q - Math.min(xa, xb)) / Math.abs(xb - xa)) * Math.abs(xb - xa) + Math.min(xa, xb) : (xa + xb) / 2, yc = ya + ma * (xc - xa);
      const da = ya - skinY(xa), db = yb - skinY(xb);
      const c0 = range(17, (i): P2 => { const u = i / 16, a = (1 - u) ** 2, b = 2 * u * (1 - u), c = u * u, x0 = mix(xa, xb, u); return [mix(x0, a * xa + b * xc + c * xb, w), mix(skinY(x0) + mix(da, db, u), a * ya + b * yc + c * yb, w)]; });
      // (a few millimetres proud of what it covers, square to its own surface)
      return c0.map(([x, y], i): P3 => { const [p, n] = [c0[Math.max(0, i - 1)], c0[Math.min(16, i + 1)]], l = Math.hypot(n[0] - p[0], n[1] - p[1]), h = 0.005 * Math.min(1, t * 60) * (i ? 1 : 0.2) * (up ? 1 : -1) * Math.sign(xb - xa); return [x - ((n[1] - p[1]) / l) * h, y + ((n[0] - p[0]) / l) * h, z]; });
    };
    const rows = grid(PART_Z, Z1, 0.06).map(row), e = last(rows), deep = (d: number, q: number) => e.map(([x, y]): P3 => [mix(x, inner ? 0.768 : 2.105, q), mix(y, inner ? -0.37 : -0.13, q), Z1 + d]);
    g.push(sheet([...rows, deep(0.03, 0.35), deep(0.045, 0.8), deep(0.05, 0.98)], up === inner));
  }
  const wall = (p: P2[], turn: boolean) => g.push(sheet(p.map(([x, z]) => range(4, (i): P3 => [x, mix(lineY(bLowR(z), x), lineY(bUpR(z), x), i / 3), z])), turn));
  wall(grid(PART_Z, BOOM_Z, 0.14).map((z): P2 => [2.02, z]), true);
  wall(grid(end(2.921), BOOM_Z, 0.14).map((z): P2 => [2.92, z]), false);
  wall(xi.map((x): P2 => [x, BOOM_Z]), true);
  wall(xo.map((x): P2 => [x, x < 2.921 ? end(2.921) : end(x)]), true);

  const skin = creased(join(g.flatMap(pair)));
  const gz = [GLASS_Z[0], -7.437, -7.43, -7.42, -7.4, -7.37, ...grid(-7.33, GLASS_REAR, 0.06), ...[0.25, 0.45, 0.62, 0.75, 0.85, 0.92, 0.97, 0.992].map((t) => mix(GLASS_REAR, GLASS_Z[1], t)), GLASS_Z[1]];
  const glass = (out = 0) => { const q = clearView(gz.map((z) => { const w = glassX(z); return put(range(17, (i): P2 => { const x = w * (1 - i / 16); return [x, lineY(topR(z), x)]; }), z); })); if (out) push(q, out); return q; };
  return { lining: join(pair(lining)), marks: join(marks.flatMap(pair)), skin, glass, duct: join(pair(duct)), metal: creased(join(metal.flatMap(pair))), dark: dark.length ? creased(join(dark.flatMap(pair))) : new THREE.BufferGeometry() };
}

// --- places on the skin, for the parts that sit on it --------------------------------------------------------------------------------------

/** the outline's right half at z, belly to top (the wing's root closed; straight across the intake's mouth) */
export function outline(z: number): P2[] {
  const q = Math.min(TAIL_Z, Math.max(NOSE_Z, z));
  if (q <= ROOT_Z) return [...lowR(q), ...topR(q).slice().reverse().slice(1)];
  if (q < PART_Z) {
    const low = lowR(q), up = [...gloveUp(q).slice().reverse(), ...topR(q).slice().reverse().slice(1)];
    if (q < -0.4) return [...low, ...gloveLow(q), ...up];
    return [...low, ...houseRow(q).slice(1), ...(q < MEET[0] ? gloveLow(q).filter((p) => p[0] > last(houseRow(q))[0] + 0.01) : outer(q).slice(1)), ...up];
  }
  if (q > BOOM_Z) return stingR(q);
  const e = q < 5.55 ? WING_IN : 2.92, xs = steps(0, e, 0.06);
  return [...xs.map((x): P2 => [x, lowY(x, q)]), ...xs.slice().reverse().map((x): P2 => [x, upY(x, q)])];
}
const kept = new Map<number, P2[]>();
/** the outline at a whole centimetre, kept */
export function section(cm: number): P2[] {
  let r = kept.get(cm);
  if (!r) { const was = plain; plain = true; try { r = outline(cm / 100); } finally { plain = was; } kept.set(cm, r); }
  return r;
}
/** the body's height at x across and z along: its upper or its lower skin */
export function skinY(x: number, z: number, up: boolean): number { return heightAt(outline(z), Math.abs(x), up); }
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
export { lineY as rowY, along as spaced, zip as stitch };
