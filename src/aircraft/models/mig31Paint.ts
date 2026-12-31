// The MiG-31BM's paint: one light blue-grey all over, a darker grey radome, black round the windscreen and under the nose, grey dielectric panels.
// Where the panels, joints and hatches lie was read off the photograph "RF-92369 - 86 blue" (Alan Wilson, Wikimedia Commons: every corner thrown back
// on to our own body through its fitted camera) for the sides and the fin, and off the 3D model named in mig31Shape.ts for the back and the belly.
// No jet's own number, registration or badge is copied: the numbers are made up, and the star is the game's own.
import { P2, Livery, weather, prng } from './kit';
import { type G, type Side, type Spot, Coat, FADED, both, danger, fine, ground, range, word } from './coat';
import { lowVis } from './f16';
import { AILERON, FLAP, sideX, SLAT, STAB, TIP, flapHinge, finLe, finTe, lipZ, outline, slatHinge, stabLe, stabTe, wingLe, wingTe } from './mig31Shape';

export const MIG31_TOP = '#a2adb4', MIG31_BOTTOM = '#a7b0b6';
/** the fins' inner faces have a piece of the side sheets of their own, over the nose */
export const FIN_SHEET = { x: 1.3, z: 2.9, y: 0.64, dz: -6.2, dy: 0.72, inner: true };
const BLACK = '#303337', RADOME = '#767e84', DIELECTRIC = '#80878a', SEAM = 'rgba(22,26,31,0.6)', THIN = 'rgba(22,26,31,0.38)', DOT = 'rgba(24,28,33,0.42)';

const { side, flat } = ground((z) => outline(Math.round(z * 100) / 100));
const edgeX = (z: number): number => outline(Math.round(z * 100) / 100).reduce((m, p) => Math.max(m, p[0]), 0);
/** a place given in one view, in every view that shows it: T, B and S the body's, U, D and G flat from above, below and the side, F the fins' outer faces, I their inner ones */
function spots(view: string, s: Side, a: number, b: number): Spot[] {
  if (view === 'F' || view === 'G') return [{ on: 'S', at: [a, b], k: 1 }];
  if (view === 'I') return [{ on: 'S', at: [a + FIN_SHEET.dz, b + FIN_SHEET.dy], k: 1 }];
  if (view === 'U' || view === 'D') return [{ on: view === 'U' ? 'T' : 'B', at: [a * s, b], k: 1 }];
  if (view === 'S') return side(s, a, b);
  const on = view === 'T' ? 'T' : 'B';
  return a < 0.03 || a > edgeX(b) - 0.05 || b > 8.8 ? [{ on, at: [a * s, b], k: 1 }] : flat(on, a * s, b);
}
const across = (x0: number, x1: number, f: (x: number) => number, n = 24): P2[] => range(n + 1, (i): P2 => { const x = x0 + ((x1 - x0) * i) / n; return [x, f(x)]; });
const box = (a0: number, b0: number, a1: number, b1: number): P2[] => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
const WING = ['U', 'D'] as const, FACES = ['F', 'I'] as const;
/** a place on the fin by its height and its share of the depth there */
const onFin = (y: number, c: number): P2 => [finLe(y) + (finTe(y) - finLe(y)) * c, y];
const RADOME_Z = -8.6;
/** the edges of the black panels over and under the nose, [z, y] on the skin's side: off the photograph */
const OVER: readonly P2[] = [[RADOME_Z, 0.39], [-8.25, 0.47], [-7.96, 0.555], [-7.74, 0.62], [-7.45, 0.7], [-7.1, 0.79], [-6.9, 0.84], [-6.7, 0.9], [-6.55, 0.95]], UNDER: readonly P2[] = [[RADOME_Z, -0.41], [-8.27, -0.435], [-7.9, -0.45], [-7.48, -0.465], [-7.1, -0.49], [-6.85, -0.51]];
const seen = (p: readonly P2[]): P2[] => p.map(([z, y]) => [sideX(y, z), z]);

function colours(C: Coat): void {
  C.coat(RADOME, 1, 0, (fill) => { for (const s of both(0)) { fill('G', s, box(-12.5, -1.2, RADOME_Z, 1)); for (const v of WING) fill(v, s, box(0, -12.5, 0.9, RADOME_Z)); } });
  C.coat(BLACK, 0.96, 0, (fill) => {
    for (const s of both(0)) {
      // over the nose, up to the windscreen and round its quarter panes
      fill('G', s, [...OVER, [-6.62, 1.05], [-6.66, 1.5], [RADOME_Z, 1.5]]);
      fill('U', s, [[0, RADOME_Z], ...seen(OVER), [0.3, -6.62], [0, -6.66]]);
      // and under it
      fill('G', s, [...UNDER, [-6.85, -1.1], [RADOME_Z, -1.1]]);
      fill('D', s, [[0, RADOME_Z], ...seen(UNDER), [0, -6.85]]);
    }
  });
  C.coat(DIELECTRIC, 0.95, 0, (fill) => {
    for (const s of both(0)) {
      fill('S', s, [[-6.87, 0.61], [-6.6, 0.6], [-6.58, 0.29], [-6.81, 0.29]]);
      fill('S', s, [[-7.44, 0.71], [-7.25, 0.71], [-7.2, 0.54], [-7.4, 0.54]]);
      fill('S', s, [[-7.48, -0.38], [-7.28, -0.39], [-7.25, -0.56], [-7.46, -0.56]]);
      fill('S', s, box(-4.6, 0.55, -4.5, 0.61));
      for (const f of FACES) {
        fill(f, s, [[8.15, 2.59], [8.33, 2.59], [8.34, 2.3], [8.16, 2.3]]);
        // the fin's cap: its front corner is dark
        fill(f, s, [onFin(3.2, 0), onFin(3.3, 0.2), onFin(3.5, 0.6), onFin(3.5, -0.6)]);
      }
      fill('G', s, [[6.31, -1.02], [4.86, -1.1], [5.44, -1.56], [6.29, -1.4]]);
      // the front edges of the tailplanes, bare
      for (const v of WING) fill(v, s, [...across(1.7, 4.0, (x) => stabLe(x) - 0.05, 12), ...across(4.0, 1.7, (x) => stabLe(x) + 0.075, 12)]);
    }
  });
}

function joints(C: Coat): void {
  const dots = (view: string, s: Side, p: P2[], gap = 0.06, r = 0.0052, c = DOT) => {
    fine(p, false, gap).forEach(([a, b]) => { for (const e of C.spots(view, s, a, b)) { if (e.k < 0.35) continue; const g = C.ctx(e.on, s), [u, v] = C.px(e); g.fillStyle = c; g.beginPath(); g.arc(u, v, r * C.scale(e.on), 0, 7); g.fill(); } });
  };
  const line = (view: string, s: Side, p: P2[], w = 0.0065, c = THIN) => C.line(view, s, p, w, c);
  /** a joint with rivets along one side of it (or both) */
  const seam = (view: string, s: Side, p: P2[], d: number, w = 0.0065) => { line(view, s, p, w); for (const e of [d, -d].slice(0, Math.abs(d) > 0.05 ? 1 : 2)) dots(view, s, p.map(([a, b], i): P2 => { const q = p[Math.min(p.length - 1, i + 1)], o = p[Math.max(0, i - 1)], l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1; return [a - ((q[1] - o[1]) / l) * e, b + ((q[0] - o[0]) / l) * e]; }), 0.07); };
  const hatch = (view: string, s: Side, p: P2[], w = 0.0065) => { C.line(view, s, p, w, THIN, true); const m: P2 = [p.reduce((t, q) => t + q[0], 0) / p.length, p.reduce((t, q) => t + q[1], 0) / p.length]; dots(view, s, [...p, p[0]].map(([a, b]): P2 => [a + Math.sign(m[0] - a) * 0.025, b + Math.sign(m[1] - b) * 0.025]), 0.07); };
  /** a ring round the body at z, its whole way round or over the back or the side only */
  const ring = (z: number, parts: string, y0 = -0.8, y1 = 0.9, x1 = edgeX(z) * 0.97) => {
    for (const s of both(0)) for (const v of parts) {
      const p: P2[] = v === 'S' ? range(25, (i): P2 => [z, y0 + ((y1 - y0) * i) / 24]) : across(0, x1, () => z);
      line(v, s, p);
      for (const d of [-0.03, 0.03]) dots(v, s, p.map(([a, b]): P2 => (v === 'S' ? [a + d, b] : [a, b + d])), 0.075, 0.0045);
    }
  };
  for (const s of both(0)) {
    C.line('G', s, [[RADOME_Z, -0.8], [RADOME_Z, 0.8]], 0.012, SEAM);
    for (const v of WING) C.line(v, s, [[0, RADOME_Z], [0.6, RADOME_Z]], 0.012, SEAM);
    // the nose: the equipment bay's door, the long joint down the side
    seam('S', s, [[-8.39, 0.18], [-7.21, 0.18], [-7.11, 0.48]], 0.03);
    line('S', s, [[-8.39, 0.18], [-8.39, -0.41]]);
    line('S', s, [[-8.27, 0.02], [-8.27, -0.24], [-8.24, -0.42]]);
    seam('S', s, [[-8.27, 0.02], [-7.21, 0.03]], 0.03);
    seam('S', s, [[-7.21, 0.03], [-7.25, -0.51]], 0.03);
    seam('S', s, [[-7.21, 0.03], [-7.02, 0.12], [-3.6, 0.13]], 0.025);
    seam('S', s, [[-7.2, -0.49], [-3.6, -0.55]], 0.028);
    for (const z of [-6.53, -5.64, -4.66]) seam('S', s, [[z, 0.12], [z, -0.5]], 0.028);
    // the canopy's sill, the lines between hoods and frames; the panel behind the rear hood
    seam('S', s, [[-6.5, 0.93], [-3.4, 0.925]], 0.02);
    C.line('G', s, [[-5.42, 0.95], [-5.52, 1.12], [-5.4, 1.36], [-5.3, 1.45]], 0.011, SEAM);
    C.line('G', s, [[-3.4, 0.9], [-3.72, 1.08], [-3.95, 1.35], [-4.0, 1.4]], 0.011, SEAM);
    C.line('G', s, [[-4.9, 0.96], [-4.98, 1.38]], 0.009, SEAM);
    C.line('U', s, [[0, -5.33], [0.12, -5.33], [0.12, -5.28], [0.17, -5.28]], 0.011, SEAM);
    C.line('U', s, [[0, -3.98], [0.13, -3.98], [0.16, -4.02], [0.16, -4.95]], 0.009, SEAM);
    // spine: rings and the toothed joints along its shoulders
    for (const z of [-2.8, -1.6, 0.6, 1.8, 3.05, 4.3, 5.55, 6.8, 7.6, 8.2]) { C.line('U', s, [[0, z], [0.3, z]], 0.0065, THIN); if (z < 2.8) seam('S', s, [[z, 0.9], [z, 1.18]], 0.028); }
    for (let z = -3.75; z < -0.55; z += 0.055) C.line('U', s, [[0.165, z], [0.165, z + 0.027], [0.18, z + 0.027], [0.18, z + 0.055]], 0.005, THIN);
    // the intake's side: its box's end, the hatches, the strake's foot, the little fastener covers
    line('S', s, [[-3.17, 0.66], [-3.15, -0.6]]);
    for (let y = -0.55; y < 0.66; y += 0.07) dots('S', s, [[-3.13, y], [-3.13, y + 0.001]], 0.1, 0.0045);
    line('S', s, across(-0.66, 0.44, (y) => y).map(([y]): P2 => [lipZ(y) + 0.2, y]), 0.006);
    line('S', s, [[-4.75, 0.655], [-1.95, 0.6]]);
    hatch('S', s, [[-1.63, 0.17], [-0.89, 0.17], [-0.89, -0.26], [-1.72, -0.27], [-1.73, -0.05]]);
    hatch('S', s, box(-1.17, 0.3, -0.65, 0.5));
    hatch('S', s, box(-1.72, -0.63, -1.52, -0.43));
    line('S', s, [[-1.91, 0.58], [-1.87, -0.29]]);
    line('S', s, [[-3.7, -0.68], [-2.8, -0.63], [-1.9, -0.6]]);
    // the flank behind the wheel, the row of oval vents, the rear doors
    for (const z of [2.0, 3.67, 4.6]) ring(z, 'S', -0.85, 0.3);
    line('S', s, [[1.9, -0.28], [4.6, -0.32]]);
    hatch('S', s, box(6.83, -0.28, 7.25, 0.55));
    hatch('S', s, box(5.45, -0.2, 6.25, 0.55));
    hatch('S', s, box(5.4, -0.78, 6.22, -0.43));
    line('S', s, [[5.45, 0.02], [6.27, 0.0]]);
    ring(8.01, 'S', -0.75, 0.55);
    ring(8.55, 'S', -0.72, 0.5);
    // the back: the roofs of the intakes, long joints, hatches
    hatch('U', s, box(0.82, -5.72, 1.5, -3.62));
    for (const z of [-5.35, -4.98, -4.6, -4.24]) dots('U', s, across(0.86, 1.47, () => z, 8), 0.1, 0.0045);
    seam('U', s, [[0.93, -3.0], [0.93, 0.05], [1.5, 0.05]], 0.03);
    dots('U', s, [[1.51, -3.0], [1.51, 0.02]], 0.075, 0.0048);
    for (let z = -2.95; z < 0; z += 0.055) C.line('U', s, [[0.93, z], [0.93, z + 0.027], [0.948, z + 0.027], [0.948, z + 0.055]], 0.005, THIN);
    for (const z of [-3.0, -1.72, 0.05, 1.42, 2.6, 3.64]) seam('U', s, [[z < 0 ? 0.35 : 0.22, z], [1.5, z]], 0.028);
    for (const z of [5.05, 6.43, 7.25, 8.02]) { line('U', s, [[0.2, z], [1.42, z]]); dots('U', s, across(0.22, 1.4, () => z - 0.03, 12), 0.07); }
    for (const [a, b, c, d] of [[0.63, 5.09, 0.95, 5.8], [0.43, 5.93, 0.6, 6.1], [0.45, 7.6, 0.68, 7.99], [0.6, 3.88, 1.0, 4.4], [0.22, 5.1, 0.5, 5.78]] as const) hatch('U', s, box(a, b, c, d));
    line('U', s, [[0.75, 5.8], [0.75, 8.7]]);
    line('U', s, [[1.2, 6.43], [1.2, 8.0]]);
    // the joint of body and wing, with its strip of fasteners
    for (const x of [1.64, 1.82]) line('U', s, [[x, -0.7], [x, 4.9]]);
    dots('U', s, [[1.66, -0.6], [1.66, 4.8]], 0.12);
    dots('U', s, [[1.8, -0.6], [1.8, 4.8]], 0.12);
    // the wing: hinges, spars, ribs
    for (const v of WING) {
      C.line(v, s, across(...SLAT, slatHinge), 0.0095, SEAM);
      line(v, s, across(...SLAT, (x) => slatHinge(x) + 0.16));
      dots(v, s, across(2.45, 6.4, (x) => slatHinge(x) + 0.05), 0.07);
      dots(v, s, across(2.45, 6.4, (x) => slatHinge(x) - 0.3), 0.07);
      for (const x of [3.42, 4.45, 5.45]) line(v, s, [[x, wingLe(x)], [x, slatHinge(x)]], 0.008, SEAM);
      C.line(v, s, across(FLAP[0], AILERON[1], (x) => flapHinge(x) - 0.012), 0.0095, SEAM);
      line(v, s, across(1.9, 6.2, (x) => flapHinge(x) - 0.22));
      dots(v, s, across(1.95, 6.15, (x) => flapHinge(x) - 0.05), 0.07);
      for (const k of [0.32, 0.62]) line(v, s, across(1.86, 6.45, (x) => slatHinge(x) * (1 - k) + (flapHinge(x) - 0.2) * k));
      for (const [x, d] of [[2.6, 0.9], [3.95, 0.5], [5.3, 0.4]] as const) line(v, s, [[x, slatHinge(x) + 0.16], [x + d * 0.35, flapHinge(x + d * 0.35) - 0.22]]);
      line(v, s, [[6.48, wingLe(6.48)], [6.48, wingTe(6.48)]], 0.0085, SEAM);
      dots(v, s, [[6.45, 3.7], [6.45, 5.9]], 0.07);
      hatch(v, s, [[2.86, 1.62], [3.06, 1.8], [2.93, 2.1], [2.72, 1.94]]);
      hatch(v, s, [[4.9, 3.5], [5.12, 3.66], [5.02, 3.95], [4.8, 3.82]]);
      // the tailplane: its box and the rear edge's own piece
      line(v, s, [[1.72, 6.75], [2.1, 7.35], [2.45, 7.5], [3.7, 9.0], [3.86, 8.95], [4.05, 9.3]]);
      dots(v, s, [[1.75, 6.78], [2.12, 7.38], [2.45, 7.53], [3.68, 9.0]], 0.06);
      line(v, s, across(1.75, 3.95, (x) => stabLe(x) + 0.28));
      line(v, s, [[2.35, 7.1], [1.75, 7.4]]);
      line(v, s, across(1.6, STAB.x1, (x) => stabTe(x) - 0.12));
    }
    // the fins: rudder, spars, the caps' joint, the round aerials' cover
    for (const f of FACES) {
      seam(f, s, [[9.0, 2.27], [6.95, 2.29]], 0.03);
      seam(f, s, [[6.55, 2.05], [7.92, 2.92]], 0.03);
      seam(f, s, [onFin(1.25, 0.045), onFin(2.9, 0.09)], 0.03);
      line(f, s, [[5.45, 0.75], [5.05, 1.2]]);
      dots(f, s, [[5.5, 0.77], [5.1, 1.22]], 0.06);
      for (let i = 0; i < 9; i++) dots(f, s, [[5.75 + i * 0.23, 0.82], [6.6 + i * 0.185, 2.22]], 0.085, 0.0045);
      line(f, s, [onFin(3.02, 0.02), onFin(3.02, 0.98)], 0.0085, SEAM);
      hatch(f, s, box(7.86, 2.36, 8.0, 2.55));
      C.picture(f, s, 7.42, 2.3, 1.3, 1.3, 0, (g, q) => { g.strokeStyle = 'rgba(150,84,78,0.5)'; g.lineWidth = 0.008 * q; g.setLineDash([0.12 * q, 0.05 * q]); g.beginPath(); g.arc(0, 0, 0.56 * q, 0, 7); g.stroke(); });
    }
    line('G', s, [[6.31, -0.95], [6.29, -1.42]]);
    line('G', s, [[7.95, -0.83], [6.31, -0.98], [4.9, -1.06]]);
    dots('G', s, [[7.9, -0.88], [6.35, -1.02]], 0.07);
    dots('G', s, [[6.35, -1.05], [6.34, -1.38]], 0.07);
    // the belly: the keel's frames, the panels between the troughs, the flanks
    line('D', s, [[0.27, -6.8], [0.27, -4.9]]);
    for (const z of [-6.0, -5.2]) line('D', s, [[0, z], [0.6, z]]);
    for (const z of [-3.44, -2.6]) { line('D', s, [[0, z], [0.26, z]]); dots('D', s, across(0, 0.25, () => z + 0.03, 6), 0.06); }
    for (const z of [0.06, 0.24, 1.02, 1.67, 2.06]) { line('D', s, [[0, z], [z < 0.2 || z > 2 ? 0.72 : 1.02, z]]); dots('D', s, across(0, 1, () => z + 0.03, 14), 0.075); }
    for (const x of [0.29, 0.63, 0.98]) { line('D', s, [[x, -0.02], [x, 1.68]]); dots('D', s, [[x + 0.03, 0], [x + 0.03, 1.66]], 0.075); }
    for (const z of [2.9, 4.1, 5.35, 6.12, 6.72, 7.92]) { line('B', s, across(z < 5.3 ? 0.75 : 0.3, 1.45, () => z, 14)); dots('B', s, across(z < 5.3 ? 0.78 : 0.32, 1.42, () => z + 0.03, 14), 0.075); }
    line('D', s, [[1.12, 2.1], [1.02, 3.6], [0.95, 5.3]]);
    for (const [a, b, c, d] of [[0.9, 6.78, 1.12, 7.1], [0.92, 6.15, 1.1, 6.68], [0.82, 4.45, 1.05, 4.72], [0.88, 5.42, 1.02, 5.6], [1.15, 3.05, 1.45, 3.5]] as const) hatch('D', s, box(a, b, c, d));
    line('D', s, [[0.84, -3.0], [0.84, -1.9], [1.0, -1.9]]);
    line('D', s, [[1.02, -3.1], [1.02, -1.75]]);
    line('D', s, across(0.77, 1.5, () => -2.95, 8));
  }
}

function marks(C: Coat, team: string): void {
  const L = C.L, half = Math.PI / 2, K = 'rgba(18,20,24,0.92)', RED = 'rgba(158,58,50,0.72)', blue = team === 'blue';
  const print = (w: number, h: number, n: number, c = 'rgba(28,32,38,0.6)') => (g: G, q: number) => { g.fillStyle = c; for (let i = 0; i < n; i++) g.fillRect((-w / 2) * q, (-h / 2 + (i * h) / n) * q, w * (0.6 + 0.4 * (((i * 7) % 5) / 4)) * q, (h / n) * 0.45 * q); };
  for (const s of both(0)) {
    // small print and warnings, where the photograph shows them
    for (const [z, y, w, h, n] of [[-1.32, 0.1, 0.26, 0.07, 2], [-1.32, -0.02, 0.2, 0.07, 2], [-1.1, -0.16, 0.24, 0.07, 2], [-1.62, -0.46, 0.14, 0.03, 1], [-7.42, 0.45, 0.2, 0.05, 2], [-5.95, -0.18, 0.12, 0.02, 1], [-4.85, -0.33, 0.24, 0.025, 1], [-4.2, -0.36, 0.2, 0.025, 1], [6.95, 0.12, 0.26, 0.025, 1], [5.6, 0.3, 0.22, 0.05, 2], [5.95, -0.6, 0.2, 0.05, 2], [5.55, -0.35, 0.18, 0.025, 1], [4.9, -0.33, 0.16, 0.025, 1], [2.5, -0.28, 0.18, 0.025, 1], [-2.6, 1.0, 0.26, 0.05, 2], [-3.1, 1.02, 0.2, 0.05, 2], [-0.8, 1.0, 0.2, 0.025, 1]] as const) C.picture('S', s, z, y, w + 0.04, h + 0.04, 0, print(w, h, n));
    C.picture('S', s, -7.08, -0.09, 0.24, 0.12, 0, print(0.18, 0.09, 4, RED));
    C.picture('S', s, -8.02, 0.3, 0.14, 0.05, 0, print(0.1, 0.02, 1, RED));
    C.picture('S', s, -5.95, 0.66, 0.2, 0.2, 0, (g, q) => { g.globalAlpha = 0.7; danger(['EJECTION', 'SEAT'], 0.07)(g, q); });
    C.picture('S', s, -4.35, 0.18, 0.4, 0.3, 0, (g, q) => { g.strokeStyle = g.fillStyle = RED; g.lineWidth = 0.008 * q; g.strokeRect(-0.15 * q, -0.09 * q, 0.3 * q, 0.18 * q); word('DANGER', 0.05, 0.22, RED, 0.035)(g, q); word('INTAKE', 0.045, 0.18, RED, -0.035)(g, q); });
    // the yellow marks at the fuelling and the earthing points
    for (const [z, y] of [[-1.6, -0.58], [-1.0, -0.2], [6.55, 0.66], [5.6, -0.8]] as const) C.picture('S', s, z, y, 0.1, 0.1, 0, (g, q) => { g.fillStyle = 'rgba(196,158,52,0.9)'; g.beginPath(); g.moveTo(0, -0.032 * q); g.lineTo(0.03 * q, 0.022 * q); g.lineTo(-0.03 * q, 0.022 * q); g.fill(); });
    // openings: the slits by the engine, drains and lamps' windows; the row of oval vents under the flank
    C.coat('#101215', 0.95, 0, (fill) => {
      for (const y of [0.19, 0.11, -0.1, -0.18]) fill('S', s, box(6.18, y - 0.012, 6.27, y + 0.014));
      for (let i = 0; i < 6; i++) fill('S', s, range(10, (k): P2 => [2.93 + i * 0.13 + 0.042 * Math.cos((k * Math.PI) / 5), -0.84 + 0.03 * Math.sin((k * Math.PI) / 5)]));
      for (const [z, y, r] of [[5.54, -0.07, 0.034], [5.89, 0.46, 0.028], [5.79, -0.7, 0.03]] as const) fill('S', s, range(12, (k): P2 => [z + r * Math.cos((k * Math.PI) / 6), y + r * Math.sin((k * Math.PI) / 6)]));
      for (const [x, z, r] of [[0, -3.42 + 0.0, 0], [0.05, -2.2, 0.03], [0.04, 1.4, 0.03], [0.05, 4.05, 0.022], [0.35, -3.3, 0.02], [0.13, 0.62, 0.026]] as const) if (r) fill('D', s, range(12, (k): P2 => [x + r * Math.cos((k * Math.PI) / 6), z + r * Math.sin((k * Math.PI) / 6)]));
      for (const [x, z, a, b] of [[1.0, 3.76, 0.034, 0.062], [1.02, 4.42, 0.05, 0.078], [0.95, 4.7, 0.032, 0.05]] as const) fill('D', s, range(16, (k): P2 => [x + a * Math.cos((k * Math.PI) / 8), z + b * Math.sin((k * Math.PI) / 8)]));
    });
    // the deep grooves for the missiles' fins stay in shade
    C.coat('#1d2023', 0.34, 0, (fill) => { for (const p of [[[0.2, 2.24], [0.24, 2.24], [0.3, 2.5], [0.3, 3.6], [0.28, 5.2], [0.2, 5.9], [0.14, 5.9], [0.12, 5], [0.12, 2.5]], [[0.615, 2.4], [0.72, 2.4], [0.72, 3.4], [0.66, 3.7], [0.615, 3.4]], [[0.24, -2.0], [0.275, -1.5], [0.27, -0.7], [0.2, -0.25], [0.15, -0.7], [0.155, -1.5]], [[0.68, -2.0], [0.712, -1.5], [0.712, -0.7], [0.68, -0.25], [0.63, -0.7], [0.63, -1.5]]] as P2[][]) fill('D', s, p); });
    // where not to step
    for (const [x, z, a] of [[1.2, -0.75, 0], [1.2, -2.35, 0], [2.75, 1.15, -0.72], [3.95, 2.35, -0.72], [5.1, 3.3, -0.72], [2.6, 5.05, 0.18], [4.9, 5.4, 0.18]] as const) C.picture('U', s, x, z, 0.44, 0.09, a * s, (g, q) => { word('NO STEP', 0.04, 0.24, RED, 0, 0.05)(g, q); g.strokeStyle = RED; g.lineWidth = 0.01 * q; g.beginPath(); g.moveTo(-0.17 * q, -0.03 * q); g.lineTo(-0.11 * q, 0.03 * q); g.moveTo(-0.11 * q, -0.03 * q); g.lineTo(-0.17 * q, 0.03 * q); g.stroke(); });
    for (const [x, z] of [[1.25, 4.95], [0.62, 6.02], [0.85, 7.82]] as const) C.picture('U', s, x, z, 0.12, 0.2, half * s, print(0.16, 0.08, 4, RED));
    for (const [x, z] of [[0.5, 0.4], [0.5, 1.2], [0.8, 0.6], [0.85, 1.35], [1.3, 2.4], [1.2, 3.9], [0.8, 5.9]] as const) C.picture('D', s, x, z, 0.2, 0.1, 0, print(0.15, 0.06, 3));
  }
  // the jet's number beside the cockpit: outlined, half behind the intake's edge on the real ones; here where all of it shows
  const no = blue ? '31' : '13', ink = blue ? '#28508f' : '#a3282a';
  for (const s of both(0)) C.picture('S', s, -6.13, 0.22, 0.66, 0.6, 0, (g: G, q: number) => {
    g.font = `900 ${0.56 * q}px "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 0.035 * q;
    g.strokeStyle = 'rgba(232,234,232,0.96)';
    g.strokeText(no, 0, 0.02 * q, 0.56 * q);
    g.fillStyle = ink;
    g.fillText(no, 0, 0.02 * q, 0.56 * q);
  });
  // the coalition's insignia: on the fins' outer faces, over and under both wings
  const badge = (r: number) => (g: G, q: number) => lowVis(g, team, 0, 0, r * q);
  for (const s of both(0)) {
    C.picture('F', s, 7.15, 1.75, 1.0, 1.0, 0, badge(0.44));
    C.picture('U', s, 5.4, 4.35, 0.94, 0.94, 0, badge(0.42));
    C.picture('D', s, 5.55, 4.15, 0.94, 0.94, 0, badge(0.42));
    C.picture('F', s, 7.05, 1.215, 0.75, 0.12, 0, word(blue ? 'BLUE 31' : 'RED 13', 0.075, 0.5, 'rgba(26,28,32,0.8)'));
    C.picture('D', s, 0.13, -4.4, 0.1, 0.3, -half * s, word(no, 0.07, 0.12, FADED));
  }
  // under the nose: the landing lamps' and the seeker's round windows behind their red rims
  for (const [x, z, r, c] of [[0, -7.45, 0.105, '#4c5054'], [0, -7.81, 0.036, '#d6dad9'], [0, -8.1, 0.07, '#5b2f2c']] as const) C.picture('D', 1, x, z, r * 3, r * 3, 0, (g, q) => { g.fillStyle = r < 0.05 ? K : '#8d5b4e'; g.beginPath(); g.arc(0, 0, r * 1.28 * q, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.arc(0, 0, r * q, 0, 7); g.fill(); });
  void L;
}

export function liveryMig31(team: string): Livery {
  const L = new Livery({ half: 11.15, z0: -12.6, len: 22.6, y0: -1.75, height: 6.15 }, 3072, 3072, 3584);
  const C = new Coat(L, spots), rnd = prng(31);
  colours(C);
  joints(C);
  marks(C, team);
  // soot and oil drawn aft along the belly, fine streaks over the wings
  const streak = (g: G, a: P2, b: P2, w: number, k: number) => {
    const r = g.createLinearGradient(...a, ...b);
    r.addColorStop(0, `rgba(30,28,27,${k})`);
    r.addColorStop(1, 'rgba(30,28,27,0)');
    g.strokeStyle = r;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  };
  for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 3, z = -0.4 + rnd() * 7.6; streak(L.gb, L.B(x, z), L.B(x, z + 0.3 + rnd()), (0.006 + rnd() * 0.02) * L.pb, 0.03 + rnd() * 0.07); }
  for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 12, z = wingLe(Math.max(2.3, Math.min(TIP - 0.3, Math.abs(x)))) + 0.4 + rnd() * 2.4; streak(L.gt, L.T(x, z), L.T(x, z + 0.25 + rnd() * 0.7), (0.006 + rnd() * 0.02) * L.pt, 0.02 + rnd() * 0.05); }
  weather(L.gt, L.top.width, L.top.height, rnd, 0.6, [0, 1]);
  weather(L.gb, L.bot.width, L.bot.height, rnd, 0.75, [0, 1]);
  weather(L.gs, L.side.width, L.side.height, rnd, 0.5, [1, 0.1]);
  weather(L.gr, L.sideR.width, L.sideR.height, rnd, 0.5, [1, 0.1]);
  return L;
}
