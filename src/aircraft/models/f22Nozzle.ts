// The F-22A's tail end: the two flat nozzles of its F119 engines, the beam between them and the arresting hook's fairing under it.
//
// Each nozzle is two hollow wedges, one above and one below, hinged under the saw-toothed edge of the skin: painted plates outside with a
// ridge down the middle, one bare plate inside, both running out to a point aft. They open and close with the engine and swing up and down
// together. The walls beside them stand still: punched plates up to a notched edge, then the smooth flanks of the beam and the booms.
//
// Heights and outlines: the measured model (f22Shape.ts); the flaps' points: "F22 Raptor underside", from straight below; what is what, the
// punched walls, the streaks and the frames in the flaps' sides: "F-22 thrust vectoring nozzles at SIAF-2022" (both Wikimedia Commons).
// GUESS: how far the flaps open (9 degrees each); everything ahead of the throat.

import * as THREE from 'three';
import { P2, P3, colorize, join, lathe, strip } from './kit';
import { ENGINE, TEETH, creased, grid, keys, poly, sheet, steps, upY, lowY } from './f22Shape';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => { const u = clamp(t); return u * u * (3 - 2 * u); };
const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));
type Geo = THREE.BufferGeometry;

/** what the nozzles swing about, and the way out: how far aft, half as wide and half as high with the flaps open */
export const SWING: P3 = [0, -0.12, 6.15];
const HALF = 0.482, X = ENGINE.x, OPEN = (9 * Math.PI) / 180, HINGE = 0.36, THROAT = 6.42, FRONT = 5.98;
export const EXIT = { z: 7.2, r: 0.355, aspect: 1.24, area: [0.7, 1.05] as [number, number], deep: 4.75 };

// --- the beam and the hook's fairing --------------------------------------------------------------------------------------------------

const BEAM = 0.166, BEAM_END = 8.14;
const beamMid = keys([[6.35, 0.082], [6.5, 0.068], [6.8, 0.047], [7.1, 0.019], [7.4, -0.011], [7.7, -0.044], [8.0, -0.08], [8.14, -0.108]]), beamRim = keys([[6.35, 0.139], [6.5, 0.113], [6.8, 0.068], [7.1, 0.03], [7.4, -0.004], [7.7, -0.042], [8.0, -0.083], [8.14, -0.112]]);
const beamLow = keys([[6.35, -0.356], [6.5, -0.344], [6.8, -0.32], [7.1, -0.29], [7.4, -0.257], [7.7, -0.216], [8.0, -0.162], [8.14, -0.12]]);
/** the beam's flank: its upper and its lower edge */
export const flank = (z: number): P2 => { const k = ease((z - 6.02) / 0.33); return [mix(upY(BEAM, Math.min(z, 6.1)) - 0.012, beamRim(Math.max(6.35, z)), k), mix(lowY(BEAM, Math.min(z, 6.1)) + 0.012, beamLow(Math.max(6.35, z)), k)]; };
/** half of the beam, from the skin's edge to its tail */
export function beam(): Geo {
  const zs = grid(5.9, 8.0, 0.1, [6.35]), wide = (z: number) => (z <= 8 ? BEAM : mix(BEAM, 0.05, (z - 8) / (BEAM_END - 8)));
  const row = (z: number): P3[] => {
    const w = wide(z), [a, b] = flank(z), k = ease((z - 6.02) / 0.33), c = mix(upY(0, Math.min(z, 6.1)) - 0.012, beamMid(Math.max(6.35, z)), k), d = mix(lowY(0, Math.min(z, 6.1)) + 0.012, b, k), r = Math.min(0.03, (a - b) * 0.2);
    return ([[0, d], [w * 0.5, mix(d, b, 0.6)], [w - r * 0.8, b], [w, b + r], [w, mix(a, b, 0.5)], [w, a - r * 0.4], [w - r * 0.4, a], [w * 0.75, mix(a, c, 0.3)], [w * 0.4, mix(a, c, 0.8)], [0, c]] as P2[]).map(([x, y]): P3 => [x, y, z]);
  };
  const rows = [...zs, 8.07, BEAM_END].map(row), end = rows[rows.length - 1], y = (end[0][1] + end[end.length - 1][1]) / 2;
  return creased(join([sheet(rows), sheet([end, end.map((): P3 => [0, y, BEAM_END + 0.012])])]), 24);
}
const HOOK_Y = keys([[4.86, -0.69], [4.95, -0.75], [5.1, -0.795], [5.25, -0.79], [5.6, -0.738], [6.05, -0.66], [6.5, -0.581], [6.8, -0.517], [6.95, -0.471], [7.1, -0.417], [7.2, -0.352], [7.28, -0.284]]), HOOK_W = keys([[4.86, 0.004], [4.95, 0.062], [5.08, 0.093], [5.25, 0.1], [6.7, 0.1], [7.0, 0.094], [7.28, 0.074]]);
/** half of the fairing over the arresting hook */
export function hookFairing(): Geo {
  const rows = [4.86, 4.88, 4.91, 4.95, 5.0, 5.08, 5.16, ...grid(5.25, 6.8, 0.15), 6.88, 6.95, 7.02, 7.1, 7.15, 7.2, 7.25, 7.28].map((z): P3[] => { const y = HOOK_Y(z), w = HOOK_W(z), top = -0.18 - 0.35 * clamp((6.6 - z) / 1), h = top - y; return ([[0, y], [w * 0.55, y + 0.004], [w * 0.8, y + 0.016 * Math.min(1, h * 5)], [w * 0.94, y + 0.045 * Math.min(1, h * 4)], [w, y + 0.09 * Math.min(1, h * 3)], [w, mix(y, top, 0.6)], [w, top]] as P2[]).map(([a, b]): P3 => [a, b, z]); });
  const end = rows[rows.length - 1];
  return creased(join([sheet(rows), sheet([end, end.map(([, b, z]): P3 => [0, b, z + 0.012])])]), 32);
}

// --- the flaps ------------------------------------------------------------------------------------------------------------------------

/** the ridge down the middle of the upper and the lower flap, shut */
const RIDGE: Record<1 | -1, (z: number) => number> = { 1: keys([[5.95, 0.268], [6.1, 0.264], [6.35, 0.247], [6.5, 0.22], [6.8, 0.17], [7.1, 0.119], [7.25, 0.087], [7.4, 0.048], [7.48, 0.026]]), [-1]: keys([[5.95, -0.565], [6.1, -0.55], [6.35, -0.504], [6.5, -0.473], [6.8, -0.409], [7.1, -0.348], [7.25, -0.31], [7.4, -0.272], [7.48, -0.25]]) };
export const flapEnd = (x: number) => 7.47 - 0.95 * Math.abs(x);
/** the outside of a flap at \`x\` across from its middle */
export const flapOut = (up: 1 | -1, x: number, z: number): number => { const a = Math.abs(x) / 0.486, d = mix(0.1 * Math.max(0, (a - 0.35) / 0.65), 0.085 * a, ease((z - 6.3) / 0.8)); return RIDGE[up](z) - up * (d + 0.012 * (1 - ease((z - 6.2) / 0.3))); };
const flapIn = (up: 1 | -1, x: number, z: number): number => { const y = flapFlat(up, x, z), o = flapOut(up, x, z) - up * 0.01; return up > 0 ? Math.min(y, o) : Math.max(y, o); };
const flapFlat = (up: 1 | -1, x: number, z: number): number => { const e = flapEnd(x), y1 = flapOut(up, x, e) - up * 0.012, t = SWING[1] + up * 0.16; return z >= THROAT ? mix(t, y1, (z - THROAT) / (e - THROAT)) : mix(t, SWING[1] + up * 0.335, 1 - Math.sqrt(Math.max(0, 1 - ((THROAT - z) / (THROAT - FRONT + 0.02)) ** 2.2))); };
/** turned open about its hinge */
export function opened(g: Geo, up: 1 | -1): Geo {
  const y = SWING[1] + up * HINGE, z = SWING[2];
  return g.clone().translate(0, -y, -z).rotateX(-up * OPEN).translate(0, y, z);
}
const across = (n: number) => range(n + 1, (i) => HALF * (-1 + (2 * i) / n));
/** a flap's painted outside with its two rear edges */
export function flapSkin(up: 1 | -1): Geo {
  const xs = [-HALF, -0.44, -0.33, -0.22, -0.11, 0, 0.11, 0.22, 0.33, 0.44, HALF], n = 16;
  const top = xs.map((x) => range(n + 1, (i): P3 => { const z = mix(FRONT, flapEnd(x), i / n); return [X + x, flapOut(up, x, z), z]; }));
  // (over the edge and a hand's breadth in)
  const rim = xs.map((x): P3[] => { const z = flapEnd(x); return [[X + x, flapOut(up, x, z), z], [X + x, flapOut(up, x, z) - up * 0.006, z + 0.002], [X + x, flapIn(up, x, z), z - 0.002], [X + x, flapIn(up, x, z - 0.025), z - 0.025]]; });
  const g = [sheet(top, up < 0), sheet(rim, up < 0)];
  for (const s of [1, -1]) {
    const x = s * HALF, e = flapEnd(x), side = range(n + 1, (i): P3[] => { const z = mix(FRONT, e, i / n), a = flapOut(up, x, z), b = flapIn(up, x, z), d = Math.min(0.018, Math.abs(a - b) / 2); return [[X + x, a, z], [X + x, a - up * d, z]]; });
    g.push(sheet(side, s * up > 0));
  }
  return creased(join(g), 14);
}
/** its bare inside, streaked by the exhaust, from the throat's front edge back */
export function flapLiner(up: 1 | -1): Geo {
  const n = 64, zs = [0, 0.05, 0.1, 0.16, 0.22, 0.27, 0.32, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], g = creased(sheet(across(n).map((x) => zs.map((t): P3 => { const z = mix(FRONT, flapEnd(x) - 0.025, t); return [X + x, flapIn(up, x, z), z]; })), up > 0), 30);
  return colorize(g, (p, c) => {
    const x = p.x - X, w = Math.abs(((x + 0.5) / 0.0965) % 1 - 0.5), k = clamp((p.z - 6.1) / 0.5), streak = Math.exp(-((w / 0.09) ** 2)) * (0.6 + 0.4 * Math.sin(x * 37 + up)), soot = 0.5 + 0.5 * Math.sin(x * 11 + p.z * 2.3 + up * 2);
    const v = mix(0.03, 0.1 + 0.02 * soot, k);
    c.setRGB(v * (1 + 0.42 * streak), v * (0.93 + 0.2 * streak), v * (0.85 + 0.03 * streak));
  });
}
/** the open sides between the two plates: dark, with a drilled bracket and a pale frame */
export function flapSides(up: 1 | -1): Geo {
  const g: Geo[] = [], tone = (q: Geo, r: number, gr = r, b = r) => colorize(strip(q), (_p, c) => c.setRGB(r, gr, b));
  for (const s of [1, -1]) {
    const x = s * (HALF - 0.014), z1 = flapEnd(HALF) - 0.03, face = (d: number, za: number, zb: number, a: number, b: number, n = 8) => sheet(range(n + 1, (i): P3[] => { const z = mix(za, zb, i / n), o = flapOut(up, HALF, z), q = flapIn(up, HALF, z); return [[X + x + s * d, mix(o, q, a), z], [X + x + s * d, mix(o, q, b), z]]; }), s * up > 0);
    g.push(tone(face(0, FRONT, z1, 0, 1, 14), 0.012));
    g.push(tone(face(0.005, 6.42, 6.76, 0.12, 0.8), 0.2, 0.19, 0.17));
    g.push(tone(face(0.008, 6.38, 6.42, 0, 1, 1), 0.42, 0.41, 0.38), tone(face(0.008, 6.42, z1 - 0.05, 0.84, 1), 0.36, 0.34, 0.31));
    for (const z of [6.49, 6.56, 6.63]) { const o = flapOut(up, HALF, z), q = flapIn(up, HALF, z), r = Math.abs(o - q) * 0.17; g.push(tone(new THREE.CircleGeometry(r, 12).rotateY((s * Math.PI) / 2).translate(X + x + s * 0.007, mix(o, q, 0.46), z), 0.006)); }
  }
  return join(g);
}

// --- what stands still ----------------------------------------------------------------------------------------------------------------

/** the punched walls' notched rear edge: their middle ends ahead of their corners */
const notch = (t: number) => 6.44 + 0.17 * Math.abs(2 * t - 1);
/** the flank's edges on the beam's side and on the boom's */
const wallAt = (side: 1 | -1, z: number): P2 => (side < 0 ? flank(z) : [upY(ENGINE.x1, z), lowY(ENGINE.x1, z)]);
/** the punched plates on both sides, and the dark seal along their notch */
export function walls(): { plates: Geo; seals: Geo } {
  const plates: Geo[] = [], seals: Geo[] = [], ts = [0, 0.1, 0.25, 0.4, 0.47, 0.5, 0.53, 0.6, 0.75, 0.9, 1];
  for (const side of [-1, 1] as const) {
    const x = side < 0 ? BEAM : ENGINE.x1, y = (t: number, z: number) => { const [a, b] = wallAt(side, Math.max(6.02, z)); return mix(Math.min(a - 0.004, 0.21), Math.max(b + 0.004, -0.46), t); };
    // (they stand out a finger's breadth along the crease in their middle)
    const out = (t: number, z: number) => 0.007 + 0.012 * (1 - Math.abs(2 * t - 1)) * clamp((notch(t) - z) / 0.1);
    const g = sheet(range(9, (i) => ts.map((t): P3 => { const z = mix(5.96, notch(t), i / 8); return [x - side * out(t, z), y(t, z), z]; })), side < 0);
    plates.push(colorize(creased(g, 8), (v, k) => { const f = clamp((v.z - 5.96) / 0.5), m = (0.8 + 0.2 * Math.sin(v.y * 23 + v.z * 11 + side)) * mix(0.25, 1, f); k.setRGB(0.33 * m, 0.29 * m, 0.24 * m); }));
    seals.push(sheet(ts.map((t) => [-0.004, 0.028].map((d): P3 => { const z = notch(t) + d; return [x - side * 0.0085, y(t, z), z]; })), side > 0));
  }
  return { plates: join(plates), seals: creased(join(seals)) };
}

const PIPE = { r: 0.47, y: -0.1 } as const;
/** the pipe's outline at z: round at the burner, flat ahead of the flaps */
const round = (z: number, n: number): P3[] => range(n + 1, (i) => {
  const w = (i / n) * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w), k = ease((z - 5.35) / 0.55), m = Math.min(0.487 / Math.max(1e-6, Math.abs(c)), 0.345 / Math.max(1e-6, Math.abs(s)));
  // (inside the skin, which slopes down towards the booms)
  const x = X + c * mix(PIPE.r, m, k), y = mix(PIPE.y, SWING[1], k) + s * mix(PIPE.r, m, k);
  return [x, z < 5.3 ? y : Math.min(upY(x, z) - 0.02, Math.max(lowY(x, z) + 0.02, y)), z];
});
/** the wall across the bay round the pipe's mouth: nothing shows past the flaps */
export function bulkhead(): Geo {
  const z = 5.92, xs = steps(ENGINE.x0 - 0.02, ENGINE.x1 + 0.004, 0.08), at = (x: number, up: boolean) => new THREE.Vector2(x, up ? upY(x, z) - 0.004 : lowY(x, z) + 0.004);
  const sh = new THREE.Shape([...xs.map((x) => at(x, false)), ...xs.slice().reverse().map((x) => at(x, true))]);
  sh.holes.push(new THREE.Path(round(z, 32).slice(0, -1).reverse().map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ShapeGeometry(sh).translate(0, 0, z);
}
/** the pipe; at its end the turbine's cone and the flame holders */
export function pipe(): Geo {
  const n = 64, ring = (z: number) => round(z, n);
  const zs = [EXIT.deep, 4.9, 5.05, 5.2, 5.35, 5.44, 5.53, 5.62, 5.71, 5.8, 5.9, 6.0, 6.03];
  const wall = colorize(creased(sheet(zs.map(ring), true), 50), (p, c) => { const band = 0.8 + 0.2 * Math.cos(p.z * 42), k = mix(0.016, 0.03, clamp((p.z - EXIT.deep) / 1.2)) * band; c.setRGB(k, k * 0.95, k * 0.88); });
  const tone = (g: Geo, k: number) => colorize(strip(g), (_p, c) => c.setRGB(k, k * 0.96, k * 0.9)), z = EXIT.deep + 0.02;
  const g = [wall, tone(new THREE.CircleGeometry(PIPE.r + 0.01, 48).translate(X, PIPE.y, z), 0.007)];
  g.push(tone(lathe(([[0.21, 0.02], [0.2, 0.1], [0.16, 0.2], [0.1, 0.28], [0.04, 0.33], [0.001, 0.34]] as P2[]), 32).translate(X, PIPE.y, z), 0.03));
  // (three rings of gutters and the spokes that hold them)
  for (const [r, w] of [[0.29, 0.016], [0.385, 0.018]] as const) g.push(tone(lathe(([[r - w, 0.13], [r, 0.09], [r + w, 0.13], [r, 0.115], [r - w, 0.13]] as P2[]), 48).translate(X, PIPE.y, z), 0.07));
  for (let i = 0; i < 12; i++) g.push(tone(new THREE.BoxGeometry(0.24, 0.016, 0.03).translate(0.335, 0, 0.1).rotateZ((i / 12) * 2 * Math.PI).translate(X, PIPE.y, z), 0.05));
  return join(g);
}

/** the skin's saw-toothed edge turned in: its thickness, above and below; and the dark roof behind it over the flaps' hinges */
export function shroudLip(): { edge: Geo; roof: Geo } {
  const teeth = poly(TEETH), xs = [...new Set([...steps(ENGINE.x0, TEETH[1][0], 0.06), ...steps(TEETH[1][0], TEETH[2][0], 0.06), ...steps(TEETH[2][0], TEETH[3][0], 0.06), ...steps(TEETH[3][0], ENGINE.x1, 0.06)])], edge: Geo[] = [], roof: Geo[] = [];
  for (const up of [1, -1] as const) {
    const y = up > 0 ? upY : lowY, at = (x: number, d: number, back: number): P3 => { const z = teeth(x) - back; return [x, y(x, z) - up * d, z]; };
    edge.push(sheet(xs.map((x) => [at(x, 0, 0), at(x, 0.012, 0)]), up < 0));
    roof.push(sheet(xs.map((x) => [at(x, 0.012, 0), at(x, 0.014, 0.1), at(x, 0.03, 0.4)]), up < 0));
  }
  return { edge: creased(join(edge)), roof: creased(join(roof)) };
}

/** where on the tile of holes each point of the plates lies */
export function holed(g: Geo): Geo {
  const p = g.getAttribute('position'), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getZ(i) / 0.036; uv[i * 2 + 1] = p.getY(i) / 0.036; }
  return g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
/** a small tile of holes for the punched plates */
export function punched(): THREE.DataTexture {
  const n = 32, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const near = Math.min(...[[8, 8], [24, 24]].map(([a, b]) => Math.hypot(((i - a + 48) % 32) - 16, ((j - b + 48) % 32) - 16))), v = Math.round(255 * mix(0.28, 1, clamp((near - 2.6) / 2.2))), k = (j * n + i) * 4;
    d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
