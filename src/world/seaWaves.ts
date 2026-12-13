// The moving sea of the JADE ARCHIPELAGO (that map only: every other map keeps its own
// water, see ocean.ts and waves.ts).
//
// The surface is a sum of Gerstner waves: each one lifts the water in a sine and moves it
// back and forth along its direction of travel, so crests come out sharp and troughs broad,
// as real waves do. A long swell from one side, the wind sea built by the local wind (its
// height and length grow with the wind's square, as in the Pierson-Moskowitz spectrum) and
// short chop on top. The waves shrink over the shallows.
//
// The same sum runs in the water shader (GLSL below) and here on the CPU, so the jet's
// wheels, the sleigh's runners, splashes and a crashing jet all meet the water where it is
// drawn. Impacts (a jet going into the sea) add a crater, a crown ring and ripples on top.
//
// The shader reads the waves as uniform arrays the CPU fills each frame (seaUniforms); the
// wave phases are folded around an origin near the camera so the GPU's 32-bit floats keep
// their precision anywhere on the map.

import { activeMap } from './islands';

/** Does the active map have the Jade sea (moving Gerstner waves, physical water impacts)? */
export function jadeSea(): boolean {
  return activeMap.id === 'jade';
}

/** how many waves are summed */
export const SEA_N = 12;
/** impacts drawn at once (craters and rings) */
export const SEA_IMPACTS = 4;
/** short waves that only light the water (no height): the ripples close to the camera */
export const SEA_DETAIL = 16;
/** an impact's displacement is gone after this (s); its foam lingers until IMPACT_LIFE */
export const IMPACT_SHAPE_LIFE = 14;
export const IMPACT_LIFE = 40;
/** radius (m) of the dense, displaced patch of sea around the camera */
export const PATCH_R = 3000;

const G = 9.81;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export interface SeaWave {
  /** wavenumber along x and z (rad/m), and its size */
  kx: number;
  kz: number;
  k: number;
  /** angular speed (rad/s, deep water: sqrt(g k)) */
  w: number;
  /** phase at t = 0 */
  ph: number;
  /** height amplitude (m) */
  amp: number;
  /** horizontal (Gerstner) amplitude divided by k: dx = qk * kx * cos */
  qk: number;
  /** wavelength (m) */
  len: number;
  /** distance from the camera (m) over which its displacement fades out (the mesh is too coarse beyond) */
  dNear: number;
  dFar: number;
}

export interface SeaImpact {
  x: number;
  z: number;
  /** sea time it happened (s) */
  t0: number;
  /** size 0.3 .. 1.6 (speed and weight of what hit) */
  s: number;
}

/** The sea's state: its clock, the waves and the impacts. */
export const SEA = {
  /** seconds the sea has been running (the waves' clock; the water renderer advances it) */
  t: 0,
  /** wind speed (m/s) and the direction it blows TO (deg clockwise from north, -z) the waves were built for */
  U: -1,
  toDeg: 0,
  waves: [] as SeaWave[],
  impacts: [] as SeaImpact[],
  /** sum of the height amplitudes (m) */
  ampSum: 0,
  /** whitecaps 0..1 */
  foam: 0,
  /** how sharp the crests can get: the sum of every wave's k * horizontal swing (under 0.75) */
  steep: 0,
  /** the ripples (lighting only): wavenumber, angular speed, phase, amplitude */
  detail: [] as { kx: number; kz: number; w: number; ph: number; amp: number }[],
  /**
   * slope variance (mean square slope) of the ripples too small to model at all: always part of the
   * sun's glint roughness. The whole sea's follows Cox and Munk: 0.003 + 0.00512 U.
   */
  capVar: 0.005,
};

function smooth(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** a fixed pseudo-random phase per wave */
function phase(i: number): number {
  const s = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
  return (s - Math.floor(s)) * TAU;
}

/**
 * Build the waves for a wind of `U` m/s blowing toward `toDeg`. A storm's wind gives a
 * steep sea of 5-6 m waves, a light breeze a long low swell with ripples on it.
 */
export function buildSea(U: number, toDeg: number): void {
  U = Math.max(1.5, Math.min(22, U));
  // the wind sea's peak wavelength (Pierson-Moskowitz: grows with the wind's square)
  const lp = Math.max(10, Math.min(180, 0.8 * U * U));
  // how steep its waves are (height over length): a breeze ripples, a gale piles them up
  const s0 = 0.065 + 0.045 * smooth(4, 16, U);
  const swell = Math.min(1.1, 0.35 + 0.035 * U);
  // sharper crests as the wind rises (the horizontal swing of the water)
  const steep = 0.9 + 0.6 * smooth(5, 15, U);
  // [direction relative to the wind (deg), wavelength (m), amplitude (m)]
  const parts: [number, number, number][] = [
    // the swell, from far away: long, low and regular (a little off the wind), and a cross swell
    [25, 190, swell],
    [18, 128, swell * 0.6],
    [-55, 96, swell * 0.35],
  ];
  // the wind sea: from the peak down its short tail, spread across +-40 degrees of the wind; the
  // shorter waves a little steeper (they are what makes the sea look rough)
  const sea: [number, number, number][] = [
    [-6, 1.0, 1.0],
    [24, 0.72, 1.05],
    [-30, 0.52, 1.1],
    [12, 0.37, 1.15],
    [-40, 0.27, 1.1],
    [36, 0.19, 1.0],
    [-18, 0.13, 0.9],
  ];
  const wind: [number, number, number][] = sea.map(([d, f, e]) => [d, lp * f, (s0 * e * lp * f) / TAU]);
  // no higher than the open sea gets in that wind: significant height 4 sigma, sigma^2 = sum A^2 / 2
  const hs = 4 * Math.sqrt(wind.reduce((h, p) => h + p[2] * p[2], 0) / 2);
  const cap = Math.min(6, 0.03 * U * U + 0.3);
  const scale = hs > cap ? cap / hs : 1;
  for (const [d, len, amp] of wind) parts.push([d, len, amp * scale]);
  // short chop riding on everything (a breeze's ripples; in a gale, wavelets on the big waves)
  const chopK = Math.max(0.3, Math.min(1.2, U / 6));
  for (const [d, len] of [[-15, Math.min(6.5, lp * 0.09)], [40, Math.min(3.6, lp * 0.06)]] as [number, number][]) parts.push([d, len, ((0.06 * len) / TAU) * chopK]);
  const out: SeaWave[] = [];
  parts.forEach(([d, len, amp], i) => {
    const k = TAU / len;
    const dir = (toDeg + d) * DEG;
    // the horizontal swing; summed over all waves it stays under 0.75 / k, so no wave folds over itself
    const qa = Math.min(amp * steep, 0.75 / (k * SEA_N));
    // the mesh holds a wave up to ~5 wavelengths from the camera (its rings are 3-5 % of the radius apart)
    const dFar = Math.min(5 * len, PATCH_R * 0.85);
    const dNear = Math.min(2 * len, dFar * 0.6);
    out.push({ kx: Math.sin(dir) * k, kz: -Math.cos(dir) * k, k, w: Math.sqrt(G * k), ph: phase(i), amp, qk: qa / k, len, dNear, dFar });
  });
  SEA.waves = out;
  SEA.U = U;
  SEA.toDeg = toDeg;
  SEA.ampSum = out.reduce((s, w) => s + w.amp, 0);
  SEA.foam = smooth(6, 16, U);
  SEA.steep = out.reduce((s, w) => s + w.qk * w.k * w.k, 0);
  // the ripples: from a few metres down to a hand's width, spread all round the wind (golden-angle
  // directions and jittered lengths, so no two line up and nothing repeats). Their slopes and the
  // unmodelled capillaries make up the rest of the sea's real roughness (Cox-Munk)
  const cm = 0.003 + 0.00512 * U;
  const mainVar = out.reduce((v, w) => v + (w.k * w.amp) ** 2 / 2, 0);
  const budget = Math.max(0.002, 0.7 * cm - mainVar);
  const sd = Math.sqrt((2 * budget) / SEA_DETAIL);
  const lmax = Math.max(1.5, Math.min(7, lp * 0.11));
  const lmin = 0.22;
  SEA.detail = [];
  for (let j = 0; j < SEA_DETAIL; j++) {
    const len = lmax * Math.pow(lmin / lmax, j / (SEA_DETAIL - 1)) * (0.88 + 0.24 * ((phase(j + 40) / TAU) % 1));
    const k = TAU / len;
    const dir = (toDeg + 105 * Math.sin(j * 2.39996 + 0.7)) * DEG;
    SEA.detail.push({ kx: Math.sin(dir) * k, kz: -Math.cos(dir) * k, w: Math.sqrt(G * k), ph: phase(j + 20), amp: sd / k });
  }
  SEA.capVar = Math.max(0.002, cm - mainVar - SEA_DETAIL * (sd * sd) / 2);
}

/** Make sure the waves match this wind (rebuilt only when it has really changed). */
export function seaForWind(U: number, toDeg: number): void {
  const dDir = Math.abs(((toDeg - SEA.toDeg + 540) % 360) - 180);
  if (SEA.U < 0 || Math.abs(U - SEA.U) > 0.5 || dDir > 5) buildSea(U, toDeg);
}

/** How much of the waves' height survives over water this deep (m): they shrink over the shallows. */
export function seaShoal(depth: number): number {
  return 0.22 + 0.78 * smooth(0.5, 30, depth);
}

const _d = { x: 0, y: 0, z: 0 };

/**
 * Gerstner displacement of the water that rests at grid point (px, pz), at sea time t, for a
 * viewer `dist` m away (horizontally), over water whose waves keep `shoal` of their height.
 * Exactly what the shader's seaDisp() does.
 */
export function seaDisp(px: number, pz: number, t: number, dist = 0, shoal = 1, out = _d): { x: number; y: number; z: number } {
  let dx = 0, dy = 0, dz = 0;
  const ws = SEA.waves;
  for (let i = 0; i < ws.length; i++) {
    const s = ws[i];
    const f = (1 - smooth(s.dNear, s.dFar, dist)) * shoal;
    if (f <= 0) continue;
    const q = s.kx * px + s.kz * pz - s.w * t + s.ph;
    const c = Math.cos(q);
    dx += s.qk * f * s.kx * c;
    dz += s.qk * f * s.kz * c;
    dy += s.amp * f * Math.sin(q);
  }
  out.x = dx;
  out.y = dy;
  out.z = dz;
  return out;
}

/**
 * The shape of one impact at `r` m from where it hit, `a` s after, size `S`: a crater
 * punched in the water that collapses, the column that rebounds out of it, the crown
 * ring racing outward and the ripples behind it. The same as the shader's seaImpactShape().
 */
export function impactShape(r: number, a: number, S: number): number {
  if (a < 0 || a > IMPACT_SHAPE_LIFE) return 0;
  const R = 5 + 9 * S;
  const life = 1 - smooth(9, 14, a);
  const u = r / R;
  const crater = -(2 + 4 * S) * Math.exp(-u * u) * smooth(0, 0.12, a) * (1 - smooth(0.35, 1.4, a));
  const uj = r / (0.45 * R);
  const jet = (1.2 + 2.5 * S) * Math.exp(-uj * uj) * smooth(0.9, 1.3, a) * (1 - smooth(1.5, 3, a));
  const rr = 0.85 * R + ((11 + 9 * S) * a) / (1 + 0.12 * a);
  const w = 0.4 * R + 1.5 * a;
  const ur = (r - rr) / w;
  const ring = (1 + 1.8 * S) * Math.exp(-ur * ur) * smooth(0, 0.15, a) * Math.exp(-0.5 * a);
  const back = rr - r;
  const ub = back / (0.45 * rr + 4);
  const rip = (0.25 + 0.35 * S) * Math.sin((back * 6.2832) / (5 + 3 * S)) * Math.exp(-ub * ub) * (back < 0 ? 0 : 1) * Math.exp(-0.28 * a);
  return (crater + jet + ring + rip) * life;
}

/** The impacts' height at (x, z) now. */
export function impactHeight(x: number, z: number, t = SEA.t): number {
  let h = 0;
  for (const m of SEA.impacts) {
    const a = t - m.t0;
    if (a < 0 || a > IMPACT_SHAPE_LIFE) continue;
    h += impactShape(Math.hypot(x - m.x, z - m.z), a, m.s);
  }
  return h;
}

/** Something hit the water at (x, z): a crater and rings there (the oldest of SEA_IMPACTS makes way). */
export function addImpact(x: number, z: number, s: number, t = SEA.t): void {
  const list = SEA.impacts;
  for (let i = list.length - 1; i >= 0; i--) if (t - list[i].t0 > IMPACT_LIFE) list.splice(i, 1);
  if (list.length >= SEA_IMPACTS) {
    let k = 0;
    for (let i = 1; i < list.length; i++) if (list[i].t0 < list[k].t0) k = i;
    list.splice(k, 1);
  }
  list.push({ x, z, t0: t, s: Math.max(0.2, Math.min(1.6, s)) });
}

/**
 * Height of the sea surface (m) at the world point (x, z): the waves (the grid point whose
 * water is displaced onto (x, z) is found by four fixed-point steps) plus any impacts.
 * `depth`: the water's depth there (m), `dist`: the viewer's distance (0: every wave).
 * On any map but Jade the sea is flat at 0.
 */
export function seaHeight(x: number, z: number, depth = 400, dist = 0, t = SEA.t): number {
  if (!jadeSea()) return 0;
  if (!SEA.waves.length) buildSea(7, 70);
  const sh = seaShoal(depth);
  let px = x, pz = z;
  for (let it = 0; it < 4; it++) {
    const d = seaDisp(px, pz, t, dist, sh);
    px = x - d.x;
    pz = z - d.z;
  }
  return seaDisp(px, pz, t, dist, sh).y + (SEA.impacts.length ? impactHeight(x, z, t) : 0);
}

/**
 * The shader's uniforms for sea time t around origin (ox, oz): per wave
 * A = (kx, kz, phase now folded round the origin, amplitude) and B = (qk, dNear, dFar, k);
 * per impact (x - ox, z - oz, age, size), size 0 for none.
 */
export function seaUniforms(t: number, ox: number, oz: number, A: Float32Array, B: Float32Array, I: Float32Array, D?: Float32Array): void {
  A.fill(0);
  B.fill(0);
  I.fill(0);
  if (D) {
    D.fill(0);
    SEA.detail.forEach((s, i) => {
      let p = (s.ph - s.w * t + s.kx * ox + s.kz * oz) % TAU;
      if (p < 0) p += TAU;
      D.set([s.kx, s.kz, p, s.amp], i * 4);
    });
  }
  SEA.waves.forEach((s, i) => {
    let p = (s.ph - s.w * t + s.kx * ox + s.kz * oz) % TAU;
    if (p < 0) p += TAU;
    A.set([s.kx, s.kz, p, s.amp], i * 4);
    B.set([s.qk, s.dNear, s.dFar, s.k], i * 4);
  });
  let j = 0;
  for (const m of SEA.impacts) {
    const a = t - m.t0;
    if (a < 0 || a > IMPACT_LIFE || j >= SEA_IMPACTS) continue;
    I.set([m.x - ox, m.z - oz, a, m.s], j * 4);
    j++;
  }
}

/**
 * GLSL: the sea's displacement and impact shape (the CPU functions above, line for line;
 * written in plain scalar steps so a test can run this very text on the CPU and compare).
 */
export const SEA_KERNEL_GLSL = /* glsl */ `
float seaShoal( float depth ) {
  return 0.22 + 0.78 * smoothstep( 0.5, 30.0, depth );
}

vec3 seaDisp( float px, float pz, float dist, float shoal ) {
  float dx = 0.0;
  float dy = 0.0;
  float dz = 0.0;
  for ( int i = 0; i < SEA_N; i++ ) {
    float f = ( 1.0 - smoothstep( seaB[ i ].y, seaB[ i ].z, dist ) ) * shoal;
    if ( f <= 0.0 ) continue;
    float q = seaA[ i ].x * px + seaA[ i ].y * pz + seaA[ i ].z;
    float c = cos( q );
    dx += seaB[ i ].x * f * seaA[ i ].x * c;
    dz += seaB[ i ].x * f * seaA[ i ].y * c;
    dy += seaA[ i ].w * f * sin( q );
  }
  return vec3( dx, dy, dz );
}

float seaImpactShape( float r, float a, float S ) {
  if ( a < 0.0 || a > ${IMPACT_SHAPE_LIFE.toFixed(1)} ) return 0.0;
  float R = 5.0 + 9.0 * S;
  float life = 1.0 - smoothstep( 9.0, 14.0, a );
  float u = r / R;
  float crater = -( 2.0 + 4.0 * S ) * exp( -u * u ) * smoothstep( 0.0, 0.12, a ) * ( 1.0 - smoothstep( 0.35, 1.4, a ) );
  float uj = r / ( 0.45 * R );
  float jet = ( 1.2 + 2.5 * S ) * exp( -uj * uj ) * smoothstep( 0.9, 1.3, a ) * ( 1.0 - smoothstep( 1.5, 3.0, a ) );
  float rr = 0.85 * R + ( 11.0 + 9.0 * S ) * a / ( 1.0 + 0.12 * a );
  float w = 0.4 * R + 1.5 * a;
  float ur = ( r - rr ) / w;
  float ring = ( 1.0 + 1.8 * S ) * exp( -ur * ur ) * smoothstep( 0.0, 0.15, a ) * exp( -0.5 * a );
  float back = rr - r;
  float ub = back / ( 0.45 * rr + 4.0 );
  float rip = ( 0.25 + 0.35 * S ) * sin( back * 6.2832 / ( 5.0 + 3.0 * S ) ) * exp( -ub * ub ) * step( 0.0, back ) * exp( -0.28 * a );
  return ( crater + jet + ring + rip ) * life;
}

float seaImpactH( float px, float pz ) {
  float h = 0.0;
  for ( int i = 0; i < SEA_IMPACTS; i++ ) {
    if ( seaImp[ i ].w <= 0.0 ) continue;
    float ix = px - seaImp[ i ].x;
    float iz = pz - seaImp[ i ].y;
    h += seaImpactShape( sqrt( ix * ix + iz * iz ), seaImp[ i ].z, seaImp[ i ].w );
  }
  return h;
}
`;

/** GLSL: the uniforms the kernel reads (declare once per shader stage, before SEA_KERNEL_GLSL). */
export const SEA_UNIFORMS_GLSL = /* glsl */ `
#define SEA_N ${SEA_N}
#define SEA_IMPACTS ${SEA_IMPACTS}
#define SEA_DETAIL ${SEA_DETAIL}
uniform vec4 seaA[ SEA_N ];
uniform vec4 seaB[ SEA_N ];
uniform vec4 seaImp[ SEA_IMPACTS ];
uniform vec4 seaD[ SEA_DETAIL ];
`;
