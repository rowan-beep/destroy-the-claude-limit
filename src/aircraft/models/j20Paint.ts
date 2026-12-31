// The J-20A's paint: a silvery grey back with paler patches, dark blue-grey flanks and belly, pale blue-grey bands along every edge, a paler radome; thin
// pale outlines round the bays' and hatches' covers low on the flanks.
//
// Read off photographs of the jets with the raised back at Zhuhai in 2026 and of earlier ones (Wikimedia Commons: "J-20 at Airshow China 2016.jpg",
// "J-20 (cropped).jpg", "J-20 fighter (44040541250) (cropped).jpg"), each picture's camera fitted to our own body; numbers only, no picture used.
// GUESS: the pale patches on the back and on the fins' inner faces are only roughly in place; the joints on the back between the ones that show.
import { P2, Livery, weather, prng } from './kit';
import { type G, type Side, type Spot, Coat, PALE, beside, both, fine, fitting, ground, mix, range, word } from './coat';
import { lowVis } from './f16';
import { AILERON_OUT, CANARD, FIN, FRAME_Z, GLASS_Z, KINK, LIP, NOSE_Z, TIP, VENTRAL, WING_IN, canardLe, canardTe, edgeX, finLe, finTe, flapHinge, frameX, glassX, section, slatHinge, ventralPoint, wingLe, wingTe } from './j20Shape';
import { NOSE_DOOR, PLATE, SIDE } from './j20Gear';
import { BAY_IN, BAY_OUT, WALL, FLAPS } from './j20Bays';

export const J20_TOP = '#82878c', J20_BOTTOM = '#4e5764';
/** the fins' inner faces have a piece of the side sheets of their own, over the nose */
export const FIN_SHEET = { x: 1.9, z: 5.6, y: 0.5, dz: -9, dy: 0.95, inner: true };
const EDGE = '#9caab4', DARK = '#38404b', LINE = 'rgba(143,152,158,0.62)', SEAM = 'rgba(20,23,28,0.42)', THIN = 'rgba(20,23,28,0.26)';

const { side, flat } = ground((z) => section(Math.round(z * 100)));
/** a place given in one view, in every view that shows it: T, B and S the body's, U, D and G flat from above, below and the side, F the fins' outer faces, I their inner ones */
function spots(view: string, s: Side, a: number, b: number): Spot[] {
  if (view === 'F' || view === 'G') return [{ on: 'S', at: [a, b], k: 1 }];
  if (view === 'I') return [{ on: 'S', at: [a + FIN_SHEET.dz, b + FIN_SHEET.dy], k: 1 }];
  if (view === 'U' || view === 'D') return [{ on: view === 'U' ? 'T' : 'B', at: [a * s, b], k: 1 }];
  if (view === 'S') return side(s, a, b);
  const on = view === 'T' ? 'T' : 'B';
  return a < 0.03 || a > edgeX(b) - 0.05 ? [{ on, at: [a * s, b], k: 1 }] : flat(on, a * s, b);
}
const WING = ['U', 'D'] as const, FACES = ['F', 'I'] as const;
const across = (x0: number, x1: number, f: (x: number) => number, n = 24): P2[] => range(n + 1, (i): P2 => { const x = mix(x0, x1, i / n); return [x, f(x)]; });
const strip = (f: (x: number) => number, x0: number, x1: number, d0: number, d1: number): P2[] => [...across(x0, x1, (x) => f(x) + d0), ...across(x1, x0, (x) => f(x) + d1)];
/** a place on a ventral fin (h down along it, c from its front edge to the rear one) as the side view has it */
const onVentral = (h: number, c: number): P2 => { const p = ventralPoint(h, c)[0]; return [p[2], p[1]]; };

const FIN_ALL: P2[] = [[finLe(0.3) - 0.05, 0.3], [finLe(FIN.top) - 0.05, FIN.top + 0.04], [finTe(FIN.top) + 0.05, FIN.top + 0.04], [finTe(FIN.back) + 0.05, FIN.back], [finTe(0.3) + 0.05, 0.3]];
/** the dark field inside the pale border of a fin's outer face, and the pale edge of its fixed foot */
const FIELD: P2[] = [[6.37, 0.77], [8.06, 2.22], [8.98, 2.21], [7.98, 0.47], [7.04, 0.44]], FOOT: P2[] = [[6.21, 0.81], [6.59, 0.63], [7.03, 0.455]];
const canard = (d: number): P2[] => [[CANARD.x0 - 0.1, canardLe(CANARD.x0 - 0.1) + d], [CANARD.x1 - d, canardLe(CANARD.x1 - d) + d * 1.2], [CANARD.x1 - d, canardTe(CANARD.x1) - d], [CANARD.x0 - 0.1, canardTe(CANARD.x0) - d]];

/** an outline filled with an edge that fades over `soft` metres */
function patch(C: Coat, view: string, s: Side, p: P2[], color: string, alpha: number, soft: number): void {
  const n = 10;
  for (const e of C.views(view, s, fine(p, true, 0.12))) {
    const g = C.ctx(e.on, s), k = C.scale(e.on), o = e.p.slice(0, -1), turn = Math.sign(o.reduce((a, q, i) => { const r = o[(i + 1) % o.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0));
    g.save();
    g.fillStyle = color;
    g.lineJoin = 'round';
    const dense = (i: number) => { const t = i / n; return alpha * t * t * (3 - 2 * t); };
    for (let i = 1; i <= n; i++) {
      g.globalAlpha = (dense(i) - dense(i - 1)) / (1 - dense(i - 1));
      g.beginPath();
      beside(o, -turn * soft * (1 - (2 * i) / (n + 1)) * k, true).forEach((q, j) => (j ? g.lineTo(...q) : g.moveTo(...q)));
      g.fill();
    }
    g.restore();
  }
}

function base(C: Coat): void {
  // the back's paler patches: big, soft, and not the same on both sides
  const pale = '#a7afb5', smoke = '#70757a';
  for (const [s, c, soft, a, p] of [
    [1, pale, 0.2, 0.20, [[-0.5, -5.0], [0.35, -4.7], [0.95, -3.9], [0.5, -3.0], [-0.35, -3.25], [-0.75, -4.1]]],
    [1, pale, 0.2, 0.23, [[0.55, -2.75], [1.4, -3.0], [1.75, -1.7], [1.35, -0.7], [0.5, -1.2]]],
    [-1, pale, 0.2, 0.23, [[0.3, -2.4], [1.3, -2.75], [1.65, -1.95], [1.55, -1.15], [0.75, -0.9], [0.2, -1.5]]],
    [1, pale, 0.2, 0.18, [[-0.6, 0.15], [0.4, -0.15], [0.85, 0.8], [0.45, 2.1], [-0.35, 2.35], [-0.8, 1.2]]],
    [1, pale, 0.2, 0.22, [[1.1, 0.9], [1.95, 0.55], [2.45, 1.9], [2.05, 3.2], [1.3, 2.9]]],
    [-1, pale, 0.2, 0.22, [[0.95, 1.7], [1.75, 1.2], [2.4, 2.5], [2.15, 3.9], [1.35, 3.7]]],
    [1, pale, 0.2, 0.20, [[0.3, 3.7], [1.25, 3.35], [1.7, 4.6], [1.35, 5.9], [0.55, 5.6]]],
    [-1, pale, 0.2, 0.20, [[0.2, 4.4], [0.95, 4.1], [1.55, 5.1], [1.2, 6.2], [0.4, 5.9]]],
    [1, smoke, 0.2, 0.26, [[-0.4, -0.8], [0.35, -0.9], [0.7, 0], [0.2, 0.5], [-0.5, 0.2]]],
    [1, smoke, 0.2, 0.24, [[-0.45, 3.2], [0.3, 3.0], [0.45, 4.6], [0, 5.3], [-0.5, 4.6]]],
    ...([1, -1] as const).flatMap((s) => [[s, smoke, 0.2, 0.22, [[2.9, 2.6], [3.6, 2.9], [4.3, 4.0], [3.7, 4.35], [2.9, 3.6]]], [s, pale, 0.12, 0.26, [[3.0, 1.95], [3.8, 2.8], [4.7, 3.85], [4.2, 4.1], [3.1, 2.8]]], [s, pale, 0.12, 0.24, [[4.4, 4.75], [5.3, 4.75], [5.6, 5.4], [4.6, 5.6]]]] as const),
  ] as unknown as [Side, string, number, number, P2[]][]) patch(C, 'U', s, p, c, a, soft);
  // the fins: a pale outer border round a dark field; the inner faces pale all over, with paler patches
  C.coat(J20_TOP, 1, 0, (fill) => { for (const s of both(0)) for (const f of FACES) fill(f, s, FIN_ALL); });
  C.coat(EDGE, 0.92, 0, (fill) => { for (const s of both(0)) fill('F', s, FIN_ALL); });
  C.coat(DARK, 1, 0, (fill) => { for (const s of both(0)) fill('F', s, FIELD); });
  C.coat('#949ba0', 1, 0, (fill) => { for (const s of both(0)) fill('F', s, [[5.6, 0.36], [finLe(0.79) - 0.05, 0.79], ...FOOT, [7.1, 0.36]]); });
  for (const s of both(0)) for (const p of [[[6.7, 0.95], [7.5, 1.2], [7.75, 1.75], [7.2, 1.85], [6.75, 1.4]], [[7.9, 0.95], [8.45, 1.15], [8.85, 1.95], [8.4, 2.2], [8.0, 1.55]]] as P2[][]) patch(C, 'I', s, p, '#b4bdc2', 0.24, 0.1);
  // the ventral fins: their outer faces pale
  C.coat(EDGE, 0.8, 0, (fill) => { for (const s of both(0)) fill('U', s, range(2, (i) => ventralPoint(i, 0)[1]).concat(range(2, (i) => ventralPoint(1 - i, 1)[1])).map(([x, , z]): P2 => [x + (x > VENTRAL.x + 0.1 ? 0.04 : 0), z])); });
}

/** the pale bands along the edges, the radome, the canopy's surround */
function edges(C: Coat): void {
  C.coat(EDGE, 0.86, 0, (fill) => {
    for (const s of both(0)) {
      for (const v of WING) {
        if (v === 'D') continue;
        fill(v, s, strip(wingLe, WING_IN - 0.05, KINK, -0.06, 0.24));
        fill(v, s, [[KINK, wingLe(KINK) - 0.06], [TIP + 0.05, wingLe(TIP) - 0.06], [TIP + 0.05, wingTe(TIP) + 0.05], [KINK + 0.27, wingTe(KINK + 0.27) + 0.05], [KINK + 0.27, wingLe(KINK) + 0.68], [KINK, wingLe(KINK) + 0.24]]);
        fill(v, s, strip(wingTe, 2.43, KINK + 0.28, -0.29, 0.05));
        fill(v, s, beside(canard(0), -0.06, true), canard(0.2));
      }
      // the root's extension, from behind the canard out to the wing
      fill('U', s, [...range(13, (i): P2 => { const z = -2.1 + (3.03 * i) / 12; return [edgeX(z) + 0.05, z]; }), ...range(13, (i): P2 => { const z = 0.93 - (3.03 * i) / 12; return [edgeX(z) - 0.17 - 0.1 * Math.min(1, Math.max(0, (z + 1) / 1.6)), z]; })]);
      // the intakes' lips: the upper one from above, the outer one from the side
      fill('U', s, [[LIP.xi - 0.02, LIP.zi - 0.02], [LIP.xo + 0.05, LIP.zo - 0.05], [LIP.xo + 0.05, LIP.zo + 0.4], [LIP.xi + 0.05, LIP.zi + 0.26]]);
      fill('G', s, [[LIP.zo - 0.06, 0.34], [LIP.zo + 0.19, 0.34], [LIP.zl + 0.2, -0.79], [LIP.zl - 0.08, -0.79]]);
      fill('D', s, [[LIP.xl + 0.04, LIP.zl - 0.05], [LIP.xl + 0.04, LIP.zl + 0.19], [LIP.xn, LIP.zn + 0.17], [LIP.xn, LIP.zn - 0.06]]);
      // the booms' tips
      fill('U', s, [[1.2, 8.75], [1.72, 8.5], [2.6, 8.72], [2.6, 10], [1.2, 10]]);
    }
  });
  // below, the bands are only a shade paler than the dark
  C.coat('#78838b', 0.8, 0, (fill) => { for (const s of both(0)) {
    fill('D', s, strip(wingLe, WING_IN - 0.05, KINK, -0.06, 0.2));
    fill('D', s, [[KINK, wingLe(KINK) - 0.06], [TIP + 0.05, wingLe(TIP) - 0.06], [TIP + 0.05, wingTe(TIP) + 0.05], [KINK + 0.27, wingTe(KINK + 0.27) + 0.05], [KINK + 0.27, wingLe(KINK) + 0.64], [KINK, wingLe(KINK) + 0.2]]);
    fill('D', s, strip(wingTe, 2.43, KINK + 0.28, -0.24, 0.05));
    fill('D', s, beside(canard(0), -0.06, true), canard(0.17));
    fill('D', s, [[1.2, 8.9], [2.6, 8.7], [2.6, 10], [1.2, 10]]);
  } });
  // the radome: paler and plainer; its joint is notched along the sides
  const top: P2[] = [[0, -9.4], [0.12, -9.46], [0.22, -9.44], [0.34, -9.54], [0.46, -9.52], [0.8, -9.62]], sideP: P2[] = [[-9.4, 0.62], [-9.46, 0.46], [-9.55, 0.12], [-9.62, 0.05], [-9.52, -0.1], [-9.6, -0.2], [-9.71, -0.45], [-9.66, -0.9]];
  C.coat('#929ca3', 1, 0, (fill) => { for (const s of both(0)) { fill('U', s, [[0, NOSE_Z - 0.1], [0.9, NOSE_Z - 0.1], ...top.slice().reverse()]); fill('G', s, [[NOSE_Z - 0.1, 0.62], ...sideP, [NOSE_Z - 0.1, -0.9]]); } });
  C.coat('#7e8890', 1, 0, (fill) => { for (const s of both(0)) fill('D', s, [[0, NOSE_Z - 0.1], [0.9, NOSE_Z - 0.1], [0.9, -9.62], [0.45, -9.66], [0.3, -9.76], [0.15, -9.68], [0, -9.76]]); });
  // (thin strips along it carry lightning to the body)
  for (const s of both(0)) { C.line('U', s, [[0.42, -9.62], [0.17, -10.68]], 0.009, SEAM); C.line('G', s, [[-9.72, -0.4], [-10.52, -0.29]], 0.009, SEAM); C.line('U', s, [[0.002, -9.42], [0.002, -10.88]], 0.009, SEAM); C.line('D', s, [[0.002, -9.72], [0.002, -10.44]], 0.009, SEAM); }
  for (const s of both(0)) { C.line('U', s, top, 0.009, SEAM); C.line('S', s, sideP.slice(1, 7), 0.009, SEAM); }
}

function joints(C: Coat): void {
  // round the covers on the flanks: thin pale tapes
  const wall = WALL.map(([z, y]): P2 => [z, y]), main = SIDE.map(([z, y]): P2 => [z, y]);
  const ZIG: P2[] = [[-0.19, 0.17], [-0.12, 0.12], [-0.17, 0.05], [-0.1, 0], [-0.1, -0.02], [-0.07, -0.1], [-0.13, -0.16], [-0.07, -0.25], [-0.15, -0.34], [-0.09, -0.43], [-0.13, -0.48], [-0.08, -0.56]];
  for (const s of both(0)) {
    C.line('S', s, wall, 0.03, LINE, true);
    for (const h of FLAPS) C.line('S', s, h, 0.026, LINE, true);
    C.line('S', s, ZIG, 0.024, LINE);
    C.line('S', s, [[-0.05, -0.68], [0.94, -0.69]], 0.02, LINE);
    C.line('S', s, beside(main, 0, true), 0.02, 'rgba(143,152,158,0.42)', true);
    // the hatch under the canard: a dark hexagon
    C.coat('#2a3036', 0.5, 0, (fill) => { fill('S', s, fine([[-4.27, -0.08], [-4.16, 0.12], [-3.94, 0.12], [-3.82, -0.08], [-3.94, -0.28], [-4.16, -0.28]], true)); });
    // two round spots low on the nose
    C.coat('#6f7982', 0.8, 0, (fill) => { for (const z of [-7.12, -6.7]) fill('S', s, range(16, (i): P2 => [z + 0.045 * Math.cos((i / 8) * Math.PI), -0.52 + 0.05 * Math.sin((i / 8) * Math.PI)])); });
    // the belly's covers
    for (const p of [BAY_OUT, BAY_IN]) C.line('D', s, p, 0.02, 'rgba(143,152,158,0.34)', p === BAY_OUT);
  }
  // (doors across the middle: their right halves, drawn on both sides; no line along the middle)
  const half = (p: P2[]): P2[] => p.filter(([x]) => x >= 0);
  for (const p of [NOSE_DOOR, PLATE]) for (const s of [1, -1] as Side[]) C.line('D', s, half(p), 0.018, 'rgba(143,152,158,0.42)');
  {
    // the canopy's frame: its foot, a row of screws inside it; the joint of the skin under it, down to the nose's edge
    const n = 70, foot = (d: number) => range(n + 1, (i): P2 => { const z = mix(FRAME_Z[0] + 0.004, FRAME_Z[1] - 0.004, i / n); return [Math.max(0.0001, frameX(z) - d), z]; });
    C.coat('#9aa3a9', 0.35, 0, (fill) => { for (const s of both(0)) fill('T', s, [...foot(0), ...range(n + 1, (i): P2 => { const z = mix(GLASS_Z[1] - 0.004, GLASS_Z[0] + 0.004, i / n); return [Math.max(0, glassX(z) - 0.02), z]; })]); });
    for (const s of both(0)) {
      C.line('T', s, foot(0), 0.009, SEAM);
      C.rivets('T', s, foot(0.028).filter((_, i) => i > 4 && i < n - 4), false, 0.05);
      C.line('S', s, [[-6.9, 0.7], [-6.97, 0.62], [-6.91, 0.55], [-6.99, 0.47], [-6.94, 0.4], [-7.0, 0.32]], 0.007, SEAM);
      C.rivets('S', s, [[-6.86, 0.7], [-6.9, 0.32]], false, 0.05);
    }
  }
  for (const s of both(0)) {
    // over the back: the joints across it, a pair along it. GUESS: their places, as the photograph of 2016 has them
    for (const [z, x] of [[-3.75, 1.2], [-2.62, 1.45], [-1.5, 1.5], [-0.35, 1.7], [0.85, 2.2], [2.05, 2.4], [3.25, 2.4], [4.45, 2.3], [5.55, 2.2]] as const) C.line('T', s, across(0, x, () => z, 20), 0.007, THIN);
    C.line('T', s, [[0.46, -5.3], [0.5, -3.75], [0.5, 5.55]], 0.007, THIN);
    C.line('T', s, [[1.22, -3.75], [1.22, 6.2]], 0.007, THIN);
    C.line('T', s, [[2.42, 1.6], [2.42, 6.4]], 0.0075, SEAM);
    // the wing and the canard: hinges, spars, ribs
    for (const v of WING) {
      C.line(v, s, across(WING_IN, KINK, (x) => slatHinge(x) + 0.06), 0.012, SEAM);
      C.line(v, s, across(2.48, AILERON_OUT, (x) => flapHinge(x) - 0.05), 0.012, SEAM);
      C.line(v, s, across(2.48, AILERON_OUT, (x) => flapHinge(x) - 0.3), 0.006, THIN);
      C.line(v, s, across(WING_IN, KINK, (x) => slatHinge(x) + 0.32), 0.006, THIN);
      for (const x of [3.2, 3.85, 4.5, 5.15, 5.7]) C.line(v, s, [[x, slatHinge(x) + 0.32], [x, flapHinge(x) - 0.3]], 0.0055, THIN);
      C.line(v, s, [[KINK + 0.01, wingLe(KINK)], [KINK + 0.01, flapHinge(KINK)]], 0.008, SEAM);
      C.line(v, s, [[KINK + 0.27, wingLe(KINK) + 0.68], [KINK + 0.27, wingTe(KINK + 0.27)]], 0.006, THIN);
      C.line(v, s, canard(0.2), 0.007, THIN, true);
      C.rivets(v, s, across(2.9, KINK - 0.1, (x) => slatHinge(x) + 0.14, 10));
      C.rivets(v, s, across(2.6, AILERON_OUT - 0.05, (x) => flapHinge(x) - 0.12, 10));
    }
    for (const f of FACES) { C.line(f, s, FIELD, 0.007, THIN, true); C.line(f, s, [[finLe(0.82) - 0.02, 0.82], ...FOOT, [7.98, 0.47]], 0.01, SEAM); }
    C.line('F', s, FOOT, 0.018, 'rgba(196,204,208,0.8)');
    // the white covers of the aerials on the back, the vents beside it
    if (s > 0) C.coat('#cdd0c8', 0.85, 0.1, (fill) => { for (const [x, z, a] of [[0.02, -2.34, 0.1], [0, 2.54, 0.1], [0.1, 3.17, 0.06]]) fill('U', 1, [[x - a * 0.7, z - a], [x + a * 0.5, z - a], [x + a * 0.8, z], [x + a * 0.6, z + a], [x - a * 0.6, z + a], [x - a * 0.8, z]]); fill('U', 1, [[-0.14, -4.42], [0.16, -4.38], [0.2, -4.12], [-0.1, -4.08]]); });
    C.coat('#2e3236', 0.92, 0.1, (fill) => { for (const [z0, z1, x0, x1] of [[-1.0, -0.74, 1.63, 1.74], [-0.5, -0.17, 1.56, 1.73]]) fill('U', s, [[x0 + 0.03, z0], [x1 + 0.03, z0 + 0.03], [x1, z1], [x0, z1 - 0.03]]); });
  }
}

function marks(C: Coat, team: string): void {
  const blue = team === 'blue', R = Math.PI / 2, dull = 'rgba(150,159,165,0.72)';
  const say = (view: string, s: Side, a: number, b: number, t: string, h: number, w: number, turn = 0, c = PALE) => C.picture(view, s, a, b, w * 1.08 + 0.02, h * 1.8, turn, word(t, h, w, c));
  // the coalition's mark: grey over the left wing; in thin pale lines, with bars, on the dark flanks and under the wing
  const badge = (r: number) => (g: G, q: number) => lowVis(g, team, 0, 0, r * q);
  const outlined = (r: number, w: number) => (g: G, q: number) => {
    g.strokeStyle = blue ? 'rgba(158,167,172,0.85)' : 'rgba(176,84,74,0.9)';
    g.lineWidth = 0.02 * q;
    g.lineJoin = 'miter';
    const n = blue ? 8 : 3;
    g.beginPath();
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - R, k = r * q * (blue && i % 2 ? 0.34 : 1); if (i) g.lineTo(Math.cos(a) * k, Math.sin(a) * k); else g.moveTo(Math.cos(a) * k, Math.sin(a) * k); }
    g.closePath();
    g.stroke();
    for (const m of [1, -1]) { g.beginPath(); ([[1.05, 0.02], [1.35, 0.36], [w / r, 0.36], [w / r, -0.32], [1.35, -0.32]] as P2[]).forEach(([x, y], i) => (i ? g.lineTo(x * m * r * q, -y * r * q) : g.moveTo(x * m * r * q, -y * r * q))); g.closePath(); g.stroke(); }
  };
  C.picture('U', -1, 3.9, 4.45, 0.9, 0.9, 0, badge(0.42));
  for (const s of [1, -1] as Side[]) C.picture('S', s, 5.42, -0.45, 1.42, 0.52, 0, outlined(0.24, 0.68));
  C.picture('D', 1, 3.95, 4.75, 1.5, 0.7, 0, outlined(0.28, 0.72));
  const no = blue ? '0520' : '0620';
  for (const s of [1, -1] as Side[]) {
    say('F', s, 7.44, 0.85, no, 0.27, 0.86, 0, 'rgba(178,186,190,0.92)');
    // the arrows by the intake and the words on the moving parts
    C.picture('S', s, -3.65, -0.675, 0.34, 0.1, 0, (g, q) => { const m = s > 0 ? 1 : -1; g.strokeStyle = dull; g.lineWidth = 0.008 * q; g.beginPath(); ([[0.15, 0], [0.07, 0.036], [0.07, 0.02], [-0.14, 0.02], [-0.14, -0.02], [0.07, -0.02], [0.07, -0.036]] as P2[]).forEach(([x, y], i) => (i ? g.lineTo(x * m * q, -y * q) : g.moveTo(x * m * q, -y * q))); g.closePath(); g.stroke(); word('LIFT', 0.022, 0.07, dull)(g, q); });
    for (const x of [3.2, 4.6]) say('U', s, x, slatHinge(x) + 0.17, 'NO STEP', 0.034, 0.17, 0.85 * s, 'rgba(60,66,71,0.7)');
    for (const x of [3.4, 5.3]) say('U', s, x, flapHinge(x) - 0.16, 'NO STEP', 0.034, 0.17, -0.245 * s, 'rgba(60,66,71,0.7)');
    say('U', s, 2.5, -3.2, 'NO PUSH', 0.032, 0.17, 0, 'rgba(60,66,71,0.7)');
    say('S', s, -7.45, 0.36, 'RESCUE', 0.03, 0.17, 0, 'rgba(60,66,71,0.7)');
    say('S', s, 3.6, -0.6, 'OIL', 0.03, 0.09, 0, dull);
    say('S', s, 3.9, -0.6, 'HYD', 0.03, 0.09, 0, dull);
    for (const [x, z] of [[1.0, 3.2], [0.72, -5.6]]) C.picture('D', s, x, z, 0.14, 0.16, 0, fitting);
  }
}

export function liveryJ20(team: string): Livery {
  const L = new Livery({ half: 10.7, z0: -11.4, len: 21.4, y0: -2.0, height: 5.0 }, 3072, 2560, 3072);
  const C = new Coat(L, spots), rnd = prng(20);
  base(C);
  edges(C);
  joints(C);
  // soot and oil drawn aft along the belly, fine streaks over the back and the wings
  const streak = (g: G, a: P2, b: P2, w: number, k: number, c = '24,24,24') => {
    const r = g.createLinearGradient(...a, ...b);
    r.addColorStop(0, `rgba(${c},${k})`);
    r.addColorStop(1, `rgba(${c},0)`);
    g.strokeStyle = r;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  };
  for (let i = 0; i < 80; i++) { const x = (rnd() - 0.5) * 2.6, z = 1.6 + rnd() * 3.6; streak(L.gb, L.B(x, z), L.B(x, z + 0.3 + rnd()), (0.006 + rnd() * 0.02) * L.pb, 0.03 + rnd() * 0.07); }
  for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 11, z = Math.max(-1.5, wingLe(Math.max(2.2, Math.abs(x))) + 0.4) + rnd() * 3; streak(L.gt, L.T(x, z), L.T(x, z + 0.25 + rnd() * 0.7), (0.006 + rnd() * 0.022) * L.pt, 0.02 + rnd() * 0.05); }
  // (the back is rubbed bright in long streaks)
  for (let i = 0; i < 130; i++) { const x = (rnd() - 0.5) * 3.6, z = -4.6 + rnd() * 9; streak(L.gt, L.T(x, z), L.T(x, z + 0.4 + rnd() * 1.6), (0.01 + rnd() * 0.05) * L.pt, 0.03 + rnd() * 0.07, '196,202,204'); }
  marks(C, team);
  weather(L.gt, L.top.width, L.top.height, rnd, 0.7, [0, 1]);
  weather(L.gb, L.bot.width, L.bot.height, rnd, 0.7, [0, 1]);
  weather(L.gs, L.side.width, L.side.height, rnd, 0.5, [1, 0.1]);
  weather(L.gr, L.sideR.width, L.sideR.height, rnd, 0.5, [1, 0.1]);
  return L;
}
