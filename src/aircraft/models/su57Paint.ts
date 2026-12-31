// The Su-57's paint: the serial jets' two greys that meet in square steps like a picture's pixels, a mid blue-grey over the back and a slate grey
// under the belly, pale round the outside; pale lips along the front edges, a red and yellow warning band behind each intake, dark grids on the
// intakes' housings, and small marks. Where the steps and the joints lie, and off which photographs they were read: su57Lines.ts.
// No jet's own number, registration or badge is copied: the numbers are made up, and the star is the game's own.
import { P2, Livery, weather, prng } from './kit';
import { type G, type Side, type Spot, Coat, FADED, beside, both, danger, fine, fitting, ground, pairs, range, word } from './coat';
import { lowVis } from './f16';
import { BELLY, BELLY_DARK, BELLY_PALE, EDGE_L, EDGE_R, EDGE_WING, FIN_IN, FIN_IN_DARK, FIN_IN_PALE, FIN_OUT, FIN_OUT_DARK, FIN_OUT_PALE, STAB_UP, STING_DARK, STING_PALE, WING_DARK, WING_UP, WING_UP_PALE } from './su57Lines';
import { AILERON_OUT, CANT, FIN_FOOT, FIN_TOP, FLAPERON_IN, KINK, LEV, LEV_TIP, LIP, SLAT_OUT, SPLIT, STAB, TIP, WING_IN, aileronHinge, finPoint, flapHinge, levHinge, levPoint, outline, slatHinge, stabPoint, wingLe, wingTe } from './su57Shape';
import { NOSE_LONG, NOSE_SHORT, PLATE, SIDE } from './su57Gear';
import { COVER, FRONT, REAR } from './su57Bays';

export const SU57_TOP = '#a8afb4', SU57_BOTTOM = '#aeb0ae';
/** the fins' inner faces have a piece of the side sheets of their own, over the back */
export const FIN_SHEET = { x: 2.35, z: 4.0, y: 0.3, dz: -6.4, dy: 1.15, inner: true };
const DARK = '#586c7b', SLATE = '#5b6576', SEAM = 'rgba(20,23,28,0.62)', THIN = 'rgba(20,23,28,0.4)';

const { side, flat } = ground((z) => outline(Math.round(z * 100) / 100));
/** how far out the body reaches at z: its sharp edge */
const edgeX = (z: number): number => outline(Math.round(z * 100) / 100).reduce((m, p) => Math.max(m, p[0]), 0);
/** a place given in one view, in every view that shows it: T, B and S the body's, U, D and G flat from above, below and the side, F the fins' outer faces, I their inner ones */
function spots(view: string, s: Side, a: number, b: number): Spot[] {
  if (view === 'F' || view === 'G') return [{ on: 'S', at: [a, b], k: 1 }];
  if (view === 'I') return [{ on: 'S', at: [a + FIN_SHEET.dz, b + FIN_SHEET.dy], k: 1 }];
  if (view === 'U' || view === 'D') return [{ on: view === 'U' ? 'T' : 'B', at: [a * s, b], k: 1 }];
  if (view === 'S') return side(s, a, b);
  const on = view === 'T' ? 'T' : 'B';
  return a < 0.03 || a > edgeX(b) - 0.05 || b > 4.5 ? [{ on, at: [a * s, b], k: 1 }] : flat(on, a * s, b);
}
const across = (x0: number, x1: number, f: (x: number) => number, n = 24): P2[] => range(n + 1, (i): P2 => { const x = x0 + ((x1 - x0) * i) / n; return [x, f(x)]; });
const triples = (v: readonly number[]): [number, number, number][] => range(v.length / 3, (i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]]);
/** a place on a fin (h up along it, c from its front to its rear edge) as the side view has it */
const onFin = (h: number, c: number): P2 => { const p = finPoint(Math.max(0.012, Math.min(FIN_TOP, h)), c)[0]; return [p[2], FIN_FOOT[1] + h * Math.cos(CANT)]; };
const WING = ['U', 'D'] as const, FACES = ['F', 'I'] as const;
const FIN: P2[] = [onFin(-0.1, 0), onFin(FIN_TOP + 0.03, 0), onFin(FIN_TOP + 0.03, 1), onFin(-0.1, 1)];
const stabZ = (x: number, c: number) => stabPoint(x, c)[0][2];
const flapZ = (x: number) => (x < SPLIT ? flapHinge(x) : aileronHinge(x));

/** the two greys */
function camouflage(C: Coat): void {
  const wing = [...pairs(EDGE_WING), ...pairs(WING_UP)];
  C.coat(DARK, 1, 0, (fill) => {
    for (const s of both(0)) {
      // the back inside its steps: from above by their distance from the middle, from the side by their height
      const e = triples(s < 0 ? EDGE_L : EDGE_R), z0 = e[0][2], z1 = e[e.length - 1][2];
      fill('U', s, [[0, z0], ...e.map(([x, , z]): P2 => [x, z]), ...wing, [2.9, 5.98], [2.9, 7.32], [2, 7.32], [2, 8.2], [0.9, 8.2], [0.9, 8.89], [0.575, 8.89], [0.54, 8.67], [0.53, 8.39], [0.5, 8.11], [0.36, 8.04], [0, 8.1]]);
      fill('G', s, [[z0, 1.25], ...e.map(([, y, z]): P2 => [z, y]), [z1, 0.1], [4.3, 0.1], [4.3, 1.25]]);
      fill('G', s, [[4.3, -0.33], [7.3, -0.43], [8.1, -0.41], [8.89, -0.345], [8.67, -0.21], [8.39, -0.14], [8.11, -0.08], [8.04, 0], [7.3, 0.1], [7.3, 0.3], [4.3, 0.3]]);
      for (const p of WING_DARK) fill('U', s, pairs(p));
    }
  });
  C.coat(SU57_TOP, 1, 0, (fill) => { for (const s of both(0)) for (const p of WING_UP_PALE) fill('U', s, pairs(p)); });
  // below: the belly, and the flanks of the housings, the sting and the booms as the side shows them
  C.coat(SLATE, 1, 0, (fill) => {
    for (const s of both(0)) {
      fill('D', s, pairs(BELLY));
      fill('G', s, [[0.27, -1.3], [0.27, -0.6], [2.74, -0.6], [2.74, -0.36], [4.3, -0.36], [4.3, -0.33], [7.3, -0.43], ...(s < 0 ? [[8.1, -0.41], [8.89, -0.345], [8.87, -1.3]] : [[7.92, -0.415], [7.92, -1.3]]) as P2[]]);
    }
    for (const p of STING_DARK) fill('D', 1, pairs(p));
  });
  C.coat(SU57_BOTTOM, 1, 0, (fill) => { fill('D', 1, pairs(STING_PALE)); for (const s of both(0)) { for (const p of BELLY_PALE) fill('D', s, pairs(p)); fill('G', s, [[0.98, -0.8], [0.98, -0.88], [0.52, -0.88], [0.52, -1.02], [0.2, -1.02], [0.2, -0.8]]); } });
  C.coat(SLATE, 1, 0, (fill) => { for (const s of both(0)) for (const p of BELLY_DARK) fill('D', s, pairs(p)); });
  // the fins: pale, a cluster of dark steps on each face
  const faces = [['F', FIN_OUT, FIN_OUT_PALE, FIN_OUT_DARK], ['I', FIN_IN, FIN_IN_PALE, FIN_IN_DARK]] as const;
  C.coat(SU57_TOP, 1, 0, (fill) => { for (const s of both(0)) for (const f of FACES) fill(f, s, FIN); });
  C.coat('#5c6974', 1, 0, (fill) => { for (const s of both(0)) for (const [f, p, , d] of faces) { fill(f, s, pairs(p)); for (const q of d) fill(f, s, pairs(q)); } });
  C.coat(SU57_TOP, 1, 0, (fill) => { for (const s of both(0)) for (const [f, , h] of faces) for (const q of h) fill(f, s, pairs(q)); });
  // the tailplanes: pale, the dark reaching out over their fronts; the ridges' rear ends pale
  C.coat(SU57_TOP, 1, 0, (fill) => { for (const s of both(0)) fill('U', s, [[2, 7.36], [2.93, 7.36], ...across(2.93, STAB.x4, (x) => stabZ(x, 0) - 0.03), ...across(STAB.x4, 2, (x) => stabZ(x, 1) + 0.03)]); });
  C.coat(DARK, 1, 0, (fill) => { for (const s of both(0)) fill('U', s, pairs(STAB_UP)); });
}

/** the paler lips along the front edges, the radome, the side radars' panels */
function edges(C: Coat): void {
  const strip = (f: (x: number) => number, x0: number, x1: number, w: number): P2[] => [...across(x0, x1, (x) => f(x) - 0.05), ...across(x1, x0, (x) => f(x) + w)];
  C.coat('#d9dbd8', 0.62, 0, (fill) => {
    for (const s of both(0)) for (const v of WING) {
      fill(v, s, strip(wingLe, WING_IN, KINK, 0.13));
      fill(v, s, strip((x) => levPoint(Math.min(LEV_TIP - 0.01, Math.max(LEV.xr, x)), 0)[0][2], 0.98, LEV_TIP - 0.02, 0.14));
      fill(v, s, strip((x) => stabZ(x, 0), 3, STAB.x3, 0.09));
    }
    for (const s of both(0)) for (const f of FACES) fill(f, s, [onFin(0, 0), onFin(FIN_TOP, 0), onFin(FIN_TOP, 0.09), onFin(0, 0.035)]);
  });
  // the fins' caps and the wingtips: another material under the paint
  C.coat('#ccd3d3', 0.55, 0, (fill) => { for (const s of both(0)) { for (const f of FACES) fill(f, s, [onFin(FIN_TOP - 0.47, 0), onFin(FIN_TOP + 0.03, 0), onFin(FIN_TOP + 0.03, 1), onFin(FIN_TOP - 0.47, 1)]); for (const v of WING) fill(v, s, [[KINK - 0.05, 3.7], [TIP + 0.05, 4.4], [TIP + 0.05, 5.7], [KINK - 0.05, 6.1]]); } });
  C.coat('#cdd2d0', 0.6, 0, (fill) => {
    for (const s of both(0)) {
      for (const v of WING) { fill(v, s, [[0, -10.1], [0.9, -10.1], [0.9, -8.19], [0, -8.19]]); fill(v, s, [[0, 9.1], [0.8, 9.1], [0.8, 10.2], [0, 10.2]]); }
      fill('G', s, [[-10.1, -1], [-10.1, 0.6], [-8.19, 0.6], [-8.19, -1]]);
      fill('G', s, [[9.1, -1], [9.1, 0.4], [10.2, 0.4], [10.2, -1]]);
      // (the radars looking out to the sides, behind panels under the nose's edge)
      fill('D', s, [[0.86, -7.78], [0.84, -6.86], [0.56, -6.7], [0.38, -6.82], [0.26, -7.45], [0.26, -7.78]]);
      fill('G', s, [[-7.78, -0.23], [-6.9, -0.2], [-6.72, -0.6], [-7.78, -0.6]]);
    }
  });
}

function joints(C: Coat): void {
  const R = C.L, dots = (view: string, s: Side, p: P2[], gap = 0.055, r = 0.0055, c = 'rgba(24,27,32,0.42)') => {
    const q = fine(p, false, gap);
    q.forEach(([a, b]) => { for (const e of C.spots(view, s, a, b)) { if (e.k < 0.35) continue; const g = C.ctx(e.on, s), [u, v] = C.px(e); g.fillStyle = c; g.beginPath(); g.arc(u, v, r * C.scale(e.on), 0, 7); g.fill(); } });
  };
  /** a ring round the nose at z: over the top out to the edge, and down from there */
  const ring = (z: number, w: number, rivets: boolean) => {
    const x = edgeX(z);
    for (const s of both(0)) {
      const top = across(0, x * 0.97, () => z, 20), low = across(0, x * 0.97, () => z, 20);
      C.line('T', s, top, w, SEAM);
      C.line('B', s, low, w, SEAM);
      if (rivets) for (const d of [-0.035, 0.035]) { dots('T', s, across(0.02, x * 0.95, () => z + d, 20), 0.07); dots('B', s, across(0.02, x * 0.95, () => z + d, 20), 0.07); }
    }
  };
  ring(-8.19, 0.0085, false);
  ring(-7.86, 0.0085, true);
  for (const s of both(0)) {
    // the radome's lightning strips
    for (const [y0, y1, z1] of [[0.12, -0.08, -9.3], [0.0, -0.14, -9.2], [-0.5, -0.42, -9.2]] as const) C.line('S', s, [[-8.12, y0], [z1, y1]], 0.006, THIN);
    // panels on the nose's sides
    C.line('S', s, [[-6.75, 0.24], [-6.83, 0.02], [-7.8, 0.0]], 0.0065, THIN);
    dots('S', s, [[-6.72, 0.24], [-6.79, 0.05]]);
    dots('S', s, [[-6.86, -0.02], [-7.78, -0.04]], 0.06);
    C.line('S', s, [[-7.14, 0.17], [-7.2, 0.25], [-7.33, 0.25], [-7.38, 0.17], [-7.33, 0.07], [-7.22, 0.07]], 0.0065, THIN, true);
    C.line('S', s, [[-6.4, -0.26], [-5.35, -0.26], [-5.35, -0.55], [-6.4, -0.55]], 0.006, THIN, true);
    dots('S', s, [[-6.36, -0.29], [-5.39, -0.29], [-5.39, -0.52], [-6.36, -0.52], [-6.36, -0.29]], 0.06);
    C.line('S', s, [[-4.5, -0.22], [-4.05, -0.22], [-4.05, -0.42], [-4.42, -0.42]], 0.006, THIN, true);
    // the hood's rear end, down from the back to the sill
    C.line('S', s, [[-4.72, 0.9], [-5.05, 0.8], [-5.4, 0.62], [-5.7, 0.47]], 0.0085, SEAM);
    // over the back: hatches, the tanks' and bays' covers. GUESS: their places
    for (const [z, x] of [[-3.9, 0.82], [-2.95, 0.84], [-1.75, 0.86], [-0.87, 1.06], [0.9, 0.7], [2.2, 0.62], [3.5, 0.55]] as const) { C.line('T', s, across(0, x, () => z, 14), 0.0065, THIN); dots('T', s, across(0.04, x, () => z + 0.03, 14), 0.075, 0.005); }
    C.line('T', s, [[0.34, -4.5], [0.36, -2.95], [0.36, 3.5], [0.3, 6.6]], 0.0065, THIN);
    C.line('T', s, [[0.82, -3.9], [0.86, -1.75], [0.8, -0.45], [0.7, 0.9], [0.62, 2.2]], 0.004, THIN);
    // beside the hump, a patch of dark louvres (the photograph "Su-57 054@TYN")
    C.coat('#463d3b', 0.92, 0, (fill) => fill('T', s, [[0.89, -0.6], [0.875, -0.36], [1.05, -0.41], [1.24, -0.45], [1.275, -0.7], [1.0, -0.68]]));
    for (let i = 0; i < 6; i++) C.line('T', s, [[0.9 + (i > 4 ? 0.08 : 0), -0.4 - i * 0.045], [1.25, -0.475 - i * 0.04]], 0.008, 'rgba(20,16,16,0.7)');
    for (const [x0, z0, x1, z1] of [[0.06, -3.6, 0.28, -3.25], [0.42, -2.6, 0.74, -2.05], [0.08, -1.3, 0.3, -0.85], [0.42, 0.1, 0.66, 0.6], [0.06, 1.3, 0.3, 1.9], [0.06, 4.5, 0.26, 5.1]] as const) C.line('T', s, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 0.0055, THIN, true);
    // over the engines: their long covers, with a row of rivets each side
    for (const z of [0.6, 1.9, 3.2, 4.1]) { C.line('T', s, across(1.05, 1.85, () => z, 10), 0.0065, THIN); }
    for (const x of [1.05, 1.85]) { C.line('T', s, [[x, 0.6], [x, 4.4]], 0.0065, THIN); dots('T', s, [[x + 0.03, 0.62], [x + 0.03, 4.4]], 0.08, 0.005); }
    // the glove: joints from the LEVCON's hinge back to the wing, the rows of rivets as the photograph shows them
    for (const p of [[[1.25, -2.42], [1.75, -1.63], [2.45, -0.11], [3.02, 0.9]], [[2.02, -1.63], [2.62, -0.11], [3.07, 0.9]]] as P2[][]) dots('T', s, p, 0.065);
    C.line('T', s, [[1.18, -2.3], [2.3, -1.02], [2.95, 0.3]], 0.0065, THIN);
    C.line('T', s, [[1.32, -0.45], [2.55, -0.45]], 0.0065, THIN);
    C.line('T', s, [[1.9, 0.62], [3, 0.62]], 0.0065, THIN);
    C.line('T', s, [[1.95, 2.2], [3.1, 2.2]], 0.0065, THIN);
    // the LEVCON: rivets along its hinge and its spar
    for (const v of WING) { dots(v, s, across(1.2, 2.45, (x) => levHinge(x) - 0.13, 10), 0.06); dots(v, s, across(1.35, 2.3, (x) => levHinge(x) - 0.42 + 0.2 * (x - 1.35), 10), 0.05); }
    // the wing: spars, ribs, the covers over the actuators
    for (const v of WING) {
      C.line(v, s, across(WING_IN, SLAT_OUT, slatHinge), 0.009, SEAM);
      C.line(v, s, across(WING_IN, SLAT_OUT, (x) => slatHinge(x) + 0.17), 0.006, THIN);
      dots(v, s, across(WING_IN + 0.05, SLAT_OUT - 0.05, (x) => slatHinge(x) + 0.05), 0.07, 0.006);
      dots(v, s, across(WING_IN + 0.05, SLAT_OUT - 0.05, (x) => slatHinge(x) + 0.13), 0.07, 0.006);
      C.line(v, s, across(FLAPERON_IN, SPLIT, (x) => flapHinge(x) - 0.02), 0.009, SEAM);
      C.line(v, s, across(SPLIT, AILERON_OUT, (x) => aileronHinge(x) - 0.02), 0.009, SEAM);
      C.line(v, s, across(FLAPERON_IN, AILERON_OUT, (x) => flapZ(x) - 0.2), 0.006, THIN);
      C.line(v, s, [[KINK - 0.05, wingLe(KINK - 0.05)], [KINK - 0.05, wingTe(KINK - 0.05)]], 0.0085, SEAM);
      dots(v, s, [[KINK - 0.09, 4.0], [KINK - 0.09, 5.95]], 0.07, 0.006);
      for (const x of [3.75, 4.45, 5.2, 5.8]) C.line(v, s, [[x, slatHinge(x) + 0.17], [x, flapZ(x) - 0.2]], 0.0055, THIN);
      C.line(v, s, across(3.75, 5.8, (x) => (slatHinge(x) + flapZ(x)) / 2), 0.0055, THIN);
      // the tailplane: its box, the edges' own pieces
      C.line(v, s, across(2.95, STAB.x3, (x) => stabZ(x, 0) + 0.16), 0.0065, THIN);
      C.line(v, s, across(2.2, STAB.x3, (x) => stabZ(x, 1) - 0.17), 0.0065, THIN);
      C.line(v, s, [[3.62, stabZ(3.62, 0) + 0.16], [3.62, stabZ(3.62, 1) - 0.17]], 0.0055, THIN);
      C.line(v, s, [[STAB.x3, stabZ(STAB.x3, 0) + 0.02], [STAB.x3, stabZ(STAB.x3, 1)]], 0.0065, THIN);
    }
    // the fins: their caps' joint, the front edges' and the rear edges' own pieces, ribs
    for (const f of FACES) {
      C.line(f, s, [onFin(FIN_TOP - 0.47, 0), onFin(FIN_TOP - 0.47, 1)], 0.0085, SEAM);
      C.line(f, s, [onFin(0, 0.07), onFin(FIN_TOP - 0.47, 0.13)], 0.0065, THIN);
      C.line(f, s, [onFin(0, 0.93), onFin(FIN_TOP - 0.47, 0.86)], 0.0065, THIN);
      for (const h of [0.42, 0.95]) C.line(f, s, [onFin(h, 0.1), onFin(h, 0.9)], 0.0055, THIN);
      dots(f, s, [onFin(FIN_TOP - 0.5, 0.05), onFin(FIN_TOP - 0.5, 0.95)], 0.07, 0.006);
    }
    // below: every door and cover, the housings' rings, the engine's hatches
    for (const p of [FRONT, REAR, NOSE_LONG, NOSE_SHORT, PLATE]) C.line('D', s, p.filter(([x]) => x >= 0), 0.0095, 'rgba(10,12,15,0.78)');
    for (const p of [SIDE, COVER]) { C.line('B', s, p, 0.0095, 'rgba(10,12,15,0.78)', true); C.line('S', s, p.map(([x, z]): P2 => [z, x]).filter(() => false), 0.009, SEAM); }
    for (const z of [-0.35, 3.62, 4.35]) { C.line('B', s, across(0.82, 2.02, () => z, 24), 0.0065, THIN); dots('B', s, across(0.85, 2, () => z + 0.03, 24), 0.075, 0.005); }
    for (const [x0, z0, x1, z1] of [[1.0, 1.7, 1.5, 2.5], [0.98, 2.75, 1.55, 3.45], [1.05, 3.75, 1.75, 4.3], [1.1, -0.25, 1.5, 0.3]] as const) { C.line('B', s, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 0.006, THIN, true); dots('B', s, [[x0 + 0.03, z0 + 0.03], [x1 - 0.03, z0 + 0.03], [x1 - 0.03, z1 - 0.03], [x0 + 0.03, z1 - 0.03], [x0 + 0.03, z0 + 0.03]], 0.08, 0.005); }
    for (const z of [5, 6.1, 7.2]) C.line('D', s, across(2.08, 2.9, () => z, 6), 0.006, THIN);
    C.line('D', s, across(0, 0.66, () => 9.1, 6), 0.0085, SEAM);
    C.line('G', s, [[9.1, -0.75], [9.1, 0]], 0.0085, SEAM);
    C.line('U', s, across(0, 0.66, () => 9.1, 6), 0.0085, SEAM);
  }
  // the seams the doors share: down the middle
  for (const [a, b] of [[-5.42, -3.5], [-2.31, 2.49], [3.17, 8.01]] as const) C.line('D', 1, [[0, a], [0, b]], 0.0095, 'rgba(10,12,15,0.8)');
  // the sealing strip that shows pale along the rear bay's
  const g = R.gb, [u, v0] = R.B(0, 3.72), [, v1] = R.B(0, 7.95);
  g.fillStyle = 'rgba(200,200,194,0.75)';
  g.fillRect(u - 0.011 * R.pb, Math.min(v0, v1), 0.022 * R.pb, Math.abs(v1 - v0));
}

/** the warning bands behind the intakes' lips, the dark grids, the louvres on the bay doors, latches and small windows */
function marks(C: Coat, team: string): void {
  const L = C.L, half = Math.PI / 2, K = 'rgba(18,20,24,0.92)', blue = team === 'blue';
  // (along the lip's outer edge, from below its upper corner to its lower one: yellow with red bars, all red at the lower end)
  const [a, b] = [LIP[1], LIP[2]], along = (t: number, d: number): P2 => [a[2] + (b[2] - a[2]) * t + d, a[1] + (b[1] - a[1]) * t];
  for (const s of both(0)) {
    for (let i = 0; i < 17; i++) {
      const t0 = 0.24 + i * 0.046, t1 = t0 + 0.046;
      C.coat(i > 10 || i % 2 ? '#a02a27' : '#d9a72e', 0.95, 0, (fill) => fill('S', s, [along(t0, 0.13), along(t1, 0.13), along(t1, 0.215 + (i > 13 ? (i - 13) * 0.012 : 0)), along(t0, 0.215)]));
    }
    // the squares low on the housings' outer flanks, four by four; a second, darker field beside the belly
    C.coat('#646b73', 0.9, 0, (fill) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const z = -0.2 + i * 0.105, y = -0.5 - j * 0.115; fill('S', s, [[z, y], [z + 0.075, y], [z + 0.075, y - 0.08], [z, y - 0.08]]); } });
    C.coat('#2b3039', 0.85, 0, (fill) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) { const z = -0.1 + i * 0.098, x = 0.525 + j * 0.068; fill('D', s, [[x, z], [x + 0.05, z], [x + 0.05, z + 0.07], [x, z + 0.07]]); } });
    C.coat('#20252c', 0.3, 0, (fill) => fill('D', s, [[0.92, 0], [1.5, -0.06], [1.5, 0.58], [0.92, 0.64]]));
    for (let i = 0; i <= 13; i++) C.line('D', s, [[0.92, 0.01 + i * 0.048], [1.5, -0.05 + i * 0.048]], 0.011, 'rgba(14,17,21,0.62)');
    // the louvres in the front bay's doors: black, a row of bolts round them
    const slot = (d: number): P2[] => [[0.2 - d, 1.36 - d], [0.34 + d, 1.36 - d], [0.34 + d, 1.8 + d], [0.2 - d, 1.8 + d]];
    C.coat('#0b0c0e', 1, 0, (fill) => fill('D', s, slot(0)));
    for (const [u, v] of fine(slot(0.02), true, 0.035)) { const g = L.gb, q = L.B(u * s, v); g.fillStyle = 'rgba(150,152,150,0.75)'; g.beginPath(); g.arc(...q, 0.0055 * L.pb, 0, 7); g.fill(); }
    for (let i = 1; i < 11; i++) C.line('D', s, [[0.21, 1.36 + i * 0.04], [0.33, 1.36 + i * 0.04]], 0.007, 'rgba(86,90,94,0.8)');
    // latches along the doors' middle, drains, lamps' windows
    for (const z of [-1.6, 2.36, 3.88, 7.7]) C.line('D', s, [[0.1, z - 0.12], [0.16, z - 0.12], [0.16, z + 0.12], [0.1, z + 0.12]], 0.006, THIN, true);
    for (const [x, z, r] of [[0.3, -5.1, 0.045], [0.55, -0.85, 0.025], [1.35, 3.9, 0.02], [2.35, 3.5, 0.025], [2.35, 4.4, 0.02], [2.4, 6.4, 0.025]] as const) C.picture('D', s, x, z, r * 2.4, r * 2.4, 0, (g, q) => { g.fillStyle = K; g.beginPath(); g.arc(0, 0, r * q, 0, 7); g.fill(); });
    // (the oval hole ahead of the intake)
    C.picture('B', s, 0.79, -2.88, 0.22, 0.12, 0.6 * s + half, (g, q) => { g.fillStyle = K; g.beginPath(); g.ellipse(0, 0, 0.085 * q, 0.032 * q, 0, 0, 7); g.fill(); });
    // small round windows on the nose's belly, and the orange marks beside the radars' panels
    // (under the sting: an aerial's dark cover on the right, a fitting on the left, a slot in the right flank, two warning discs on the tip)
    if (s > 0) {
      C.coat('#3a4148', 0.95, 0, (fill) => fill('D', s, [[0.31, 8.16], [0.38, 8.16], [0.405, 8.2], [0.405, 8.44], [0.38, 8.48], [0.31, 8.48], [0.285, 8.44], [0.285, 8.2]]));
      C.coat('#14171b', 0.95, 0, (fill) => { fill('S', s, [[7.95, -0.515], [7.95, -0.55], [8.09, -0.545], [8.09, -0.51]]); fill('S', -1, range(8, (i): P2 => [8.46 + 0.045 * Math.cos((i + 0.5) * Math.PI / 4), -0.565 + 0.036 * Math.sin((i + 0.5) * Math.PI / 4)])); });
    }
    {
      const disc = (g: CanvasRenderingContext2D, q: number): void => { g.fillStyle = '#c9791f'; g.beginPath(); g.arc(0, 0, 0.036 * q, 0, 7); g.fill(); g.fillStyle = K; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 0.034 * q, i * 2.094, i * 2.094 + 1.047); g.fill(); } };
      if (s > 0) C.picture('D', s, -0.01, 9.48, 0.1, 0.1, 0, disc);
      C.picture('S', s, 9.47, -0.345, 0.1, 0.1, 0, disc);
      // (on top: a panel's edge, darker squares behind it)
      C.line('U', s, [[0, 8.75], [0.29, 8.75]], 0.012, 'rgba(18,21,26,0.75)');
      if (s > 0) C.coat('#7f8a92', 0.75, 0, (fill) => { fill('U', s, [[-0.2, 8.8], [0.08, 8.8], [0.08, 8.94], [0.2, 8.94], [0.2, 9.06], [-0.2, 9.06]]); });
    }
    for (const [x, z] of [[0.05, -6.83], [0.17, -5.55]] as const) if (s > 0) C.picture('D', s, x, z, 0.16, 0.16, 0, (g, q) => { g.fillStyle = 'rgba(196,202,203,0.95)'; g.beginPath(); g.arc(0, 0, 0.055 * q, 0, 7); g.fill(); });
    C.picture('S', s, -8.02, -0.32, 0.09, 0.09, 0, (g, q) => { g.fillStyle = '#c9791f'; g.beginPath(); g.arc(0, 0, 0.032 * q, 0, 7); g.fill(); g.fillStyle = K; g.beginPath(); g.moveTo(0, -0.024 * q); g.lineTo(0.02 * q, 0.014 * q); g.lineTo(-0.02 * q, 0.014 * q); g.fill(); });
    // warnings: the seat, the intake; boxes of small print
    C.picture('S', s, -5.9, 0.02, 0.24, 0.24, 0, (g, q) => { g.globalAlpha = 0.62; danger(['EJECTION', 'SEAT'], 0.085)(g, q); });
    C.picture('S', s, -3.55, -0.42, 0.3, 0.2, 0, (g, q) => { g.strokeStyle = g.fillStyle = 'rgba(158,52,46,0.8)'; g.lineWidth = 0.007 * q; g.strokeRect(-0.13 * q, -0.08 * q, 0.26 * q, 0.16 * q); for (let i = 0; i < 5; i++) g.fillRect(-0.11 * q, (-0.06 + i * 0.027) * q, (0.15 + 0.06 * ((i * 7) % 3) / 2) * q, 0.009 * q); });
    C.picture('S', s, -8.0, 0.02, 0.32, 0.12, 0, (g, q) => { g.strokeStyle = g.fillStyle = 'rgba(158,52,46,0.6)'; g.lineWidth = 0.005 * q; g.strokeRect(-0.14 * q, -0.045 * q, 0.28 * q, 0.09 * q); for (let i = 0; i < 3; i++) g.fillRect(-0.12 * q, (-0.026 + i * 0.023) * q, 0.24 * q, 0.007 * q); });
    for (const [x, z] of [[2.05, -1.95], [1.75, -2.6]] as const) C.picture('U', s, x, z, 0.16, 0.16, 0, (g, q) => { g.strokeStyle = 'rgba(166,46,42,0.75)'; g.lineWidth = 0.012 * q; g.beginPath(); g.moveTo(-0.05 * q, -0.05 * q); g.lineTo(0.05 * q, 0.05 * q); g.moveTo(0.05 * q, -0.05 * q); g.lineTo(-0.05 * q, 0.05 * q); g.stroke(); });
    for (const x of [3.9, 5.4]) C.picture('U', s, x, slatHinge(x) + 0.3, 0.42, 0.07, -0.85 * s, word('NO STEP', 0.036, 0.3, 'rgba(158,52,46,0.6)'));
    C.picture('D', s, 2.4, 3.6, 0.14, 0.16, 0, fitting);
  }
  // the jet's number: outlined, on both sides behind the cockpit
  const no = blue ? '57' : '75', ink = blue ? '#2c4a7c' : '#a3282a';
  for (const s of both(0)) C.picture('S', s, -3.95, 0.5, 0.95, 0.5, 0, (g: G, q: number) => {
    g.font = `italic 900 ${0.42 * q}px "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 0.05 * q;
    g.strokeStyle = 'rgba(232,234,232,0.96)';
    g.strokeText(no, 0, 0, 0.62 * q);
    g.fillStyle = ink;
    g.fillText(no, 0, 0, 0.62 * q);
  });
  // the coalition's insignia: on the fins' outer faces, over and under both wings
  const badge = (r: number) => (g: G, q: number) => lowVis(g, team, 0, 0, r * q);
  for (const s of both(0)) {
    C.picture('F', s, 6.12, 1.08, 0.66, 0.66, 0, (g, q) => { g.shadowColor = 'rgba(214,219,221,0.95)'; g.shadowBlur = 0.035 * q; for (let i = 0; i < 3; i++) badge(0.26)(g, q); g.shadowBlur = 0; }); // (edged pale, or it would be lost on the dark)
    C.picture('U', s, 5.62, 4.3, 0.76, 0.76, 0, badge(0.35));
    C.picture('D', s, 5.8, 4.68, 0.84, 0.84, 0, badge(0.39));
    C.picture('F', s, 6.35, 0.62, 0.62, 0.1, 0, word(blue ? 'BLUE 57' : 'RED 75', 0.085, 0.5, 'rgba(26,28,32,0.8)'));
    C.picture('D', s, 0.3, -5.9, 0.1, 0.4, -half * s, word(no, 0.07, 0.12, FADED));
  }
}

export function liverySu57(team: string): Livery {
  const L = new Livery({ half: 10.3, z0: -10.3, len: 21, y0: -2.4, height: 6.0 }, 3072, 2560, 3072);
  const C = new Coat(L, spots), rnd = prng(57);
  camouflage(C);
  edges(C);
  joints(C);
  marks(C, team);
  // soot and oil drawn aft along the belly, fine streaks over the wings
  const streak = (g: G, a: P2, b: P2, w: number, k: number) => {
    const r = g.createLinearGradient(...a, ...b);
    r.addColorStop(0, `rgba(22,23,26,${k})`);
    r.addColorStop(1, 'rgba(22,23,26,0)');
    g.strokeStyle = r;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  };
  for (let i = 0; i < 80; i++) { const x = (rnd() - 0.5) * 3.8, z = -0.4 + rnd() * 4.6; streak(L.gb, L.B(x, z), L.B(x, z + 0.3 + rnd()), (0.006 + rnd() * 0.02) * L.pb, 0.03 + rnd() * 0.07); }
  for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 12, z = Math.max(-2, wingLe(Math.max(3.2, Math.abs(x))) + 0.5) + rnd() * 2.6; streak(L.gt, L.T(x, z), L.T(x, z + 0.25 + rnd() * 0.7), (0.006 + rnd() * 0.02) * L.pt, 0.02 + rnd() * 0.05); }
  weather(L.gt, L.top.width, L.top.height, rnd, 0.6, [0, 1]);
  weather(L.gb, L.bot.width, L.bot.height, rnd, 0.7, [0, 1]);
  weather(L.gs, L.side.width, L.side.height, rnd, 0.45, [1, 0.1]);
  weather(L.gr, L.sideR.width, L.sideR.height, rnd, 0.45, [1, 0.1]);
  return L;
}
