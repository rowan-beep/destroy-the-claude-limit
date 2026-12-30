// The F-22A's paint: two greys with soft edges, darker patches over a middle grey; paler, warmer edges all round the wings, the tail and the
// intakes' lips; a pale frame round the canopy; saw-toothed joints, dark grids and small low marks. Where the lines lie: f22Lines.ts.
//
// The patches' places follow photographs on Wikimedia Commons ("F-22 Raptor flies during a refueling mission during Sentry Savannah.jpg",
// "F-22 Rolling (52091176718).jpg", both US Air Force work or freely licensed); no jet's own numbers, codes or badges are copied.
// GUESS: the patches are good to about 0.2 m; how strong they are is judged by eye against those photographs.
import { P2, Livery, weather, prng } from './kit';
import { type Fill, type G, type Side, type Spot, Coat, FADED, INK, PALE, beside, both, danger, fine, fitting, ground, pairs, range, word } from './coat';
import { lowVis } from './f16';
import { type Row } from './f35aLines';
import { TOP, WINGS, SIDES, BELLY } from './f22Lines';
import { CANT, CORNER, FIN_FOOT, FIN_TOP, FRAME_Z, GLASS_Z, LEF_IN, NOSE_Z, SPLIT, STAB_BACK, STAB_IN, STAB_TIP, TEETH, TIP, aileronHinge, edgeX, finLe, finTe, flapHinge, frameX, glassX, lefHinge, rudderHinge, section, stabPoint, wingLe, wingTe } from './f22Shape';
import { INNER, NOSE_R, OUTER } from './f22Gear';
import { MAIN_IN, MAIN_OUT, SIDE_LOW, SIDE_UP } from './f22Bays';
import { flapEnd } from './f22Nozzle';

export const F22_TOP = '#76787b', F22_BOTTOM = '#7e8083';
/** the fins' inner faces carry no code: they have a piece of the side sheets of their own, over the back */
export const FIN_SHEET = { x: 0.95, z: 3.4, y: 0.16, dz: -6.9, dy: 0.95, inner: true };
/** the gun's door from above, as cut into the shoulder */
export const GUN_DOOR: P2[] = [[1.53, -0.9], [1.65, -0.96], [1.8, -0.85], [1.8, 0], [1.74, 0.05], [1.53, 0.05]];

const { height, side, flat } = ground((z) => section(Math.round(z * 100)));
/** a place given in one view, in every view that shows it: T, B and S the body's, U and D flat from above and below, F the fins' outer faces, I their inner ones */
function spots(view: string, s: Side, a: number, b: number): Spot[] {
  if (view === 'F' || view === 'G') return [{ on: 'S', at: [a, b], k: 1 }];
  if (view === 'I') return [{ on: 'S', at: [a + FIN_SHEET.dz, b + FIN_SHEET.dy], k: 1 }];
  if (view === 'U' || view === 'D') return [{ on: view === 'U' ? 'T' : 'B', at: [a * s, b], k: 1 }];
  if (view === 'S') return side(s, a, b);
  const on = view === 'T' ? 'T' : 'B';
  return a < 0.03 || a > edgeX(b) - 0.04 ? [{ on, at: [a * s, b], k: 1 }] : flat(on, a * s, b);
}

/** a place on a fin (h up along it, z along the jet) as the side view has it */
const onFin = (h: number, z: number): P2 => [z, FIN_FOOT[1] + h * Math.cos(CANT)];
const FACES = ['F', 'I'] as const, WING = ['U', 'D'] as const;

// --- outlines
const across = (x0: number, x1: number, f: (x: number) => number, n = 24): P2[] => range(n + 1, (i): P2 => { const x = x0 + ((x1 - x0) * i) / n; return [x, f(x)]; });
const finOutline: P2[] = [onFin(-0.2, finLe(-0.2)), onFin(FIN_TOP + 0.04, finLe(FIN_TOP + 0.04)), onFin(FIN_TOP + 0.04, finTe(FIN_TOP + 0.04)), onFin(-0.2, finTe(-0.2))];
const finInside: P2[] = [onFin(-0.2, finLe(-0.2) + 0.2), onFin(FIN_TOP - 0.19, finLe(FIN_TOP - 0.19) + 0.2), onFin(FIN_TOP - 0.19, finTe(FIN_TOP - 0.19) - 0.24), onFin(-0.2, finTe(-0.2) - 0.24)];
const stabEnd = (x: number, c: number) => stabPoint(x, c)[0][2];
const STAB: P2[] = [[STAB_IN, stabEnd(STAB_IN, 0)], [STAB_TIP, stabEnd(STAB_TIP, 0)], [STAB_TIP, stabEnd(STAB_TIP, 1)], [STAB_BACK, stabEnd(STAB_BACK, 1)], [STAB_IN, stabEnd(STAB_IN, 1)]];
/** a joint with teeth, 3 cm to each side of its line: the same teeth wherever it is asked */
const TOOTH = 0.08;
const saw = (z: number, x0: number, x1: number): P2[] => {
  const at = (x: number): P2 => { const k = Math.floor(x / TOOTH), t = x / TOOTH - k, h = (k % 2 ? 1 : -1) * (1 - 2 * t); return [x, z + 0.03 * h]; }, [a, b] = x0 < x1 ? [x0, x1] : [x1, x0];
  const xs = [a, ...range(Math.ceil(b / TOOTH) + 1, (i) => i * TOOTH).filter((x) => x > a + 1e-6 && x < b - 1e-6), b];
  return (x0 < x1 ? xs : xs.reverse()).map(at);
};
const path = ([, , kind, , v]: Row): P2[] => (kind === 'Z' ? saw(v[1], v[0], v[2]) : pairs(v));
/** a soft round outline through a few points */
const round = (p: P2[], n = 8): P2[] => p.flatMap((b, i) => {
  const m = p.length, a = p[(i + m - 1) % m], c = p[(i + 1) % m], d = p[(i + 2) % m];
  return range(n, (j): P2 => { const t = j / n, q = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); return [q(0), q(1)]; });
});

/** an outline filled with an edge that fades over `soft` metres to each side */
function patch(C: Coat, view: string, s: Side, p: P2[], color: string, alpha: number, soft: number): void {
  const n = 14;
  for (const e of C.views(view, s, p)) {
    const g = C.ctx(e.on, s), k = C.scale(e.on);
    const o = e.p.slice(0, -1), turn = Math.sign(o.reduce((a, q, i) => { const r = o[(i + 1) % o.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0));
    g.save();
    g.fillStyle = color;
    // (each round one step narrower and one step denser: smooth from nothing to `alpha`)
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

/** the darker grey: over the wings, the tailplanes, the fins and here and there on the shoulders */
function camouflage(C: Coat): void {
  const dark = '#3d3f43', wing = round([[2.45, 1.45], [2.8, 0.95], [3.3, 1.1], [3.75, 1.6], [4.25, 1.75], [4.85, 2.05], [5.35, 2.6], [5.75, 3.15], [5.7, 3.72], [5.15, 3.92], [4.6, 3.72], [4.05, 3.72], [3.5, 4.2], [2.95, 4.42], [2.5, 4.15], [2.32, 3.2], [2.3, 2.2]]);
  const stab = round([[2.55, 6.75], [2.95, 6.95], [3.45, 7.45], [3.95, 7.9], [4.1, 8.4], [3.75, 8.75], [3.2, 8.7], [2.85, 8.95], [2.5, 8.6], [2.45, 7.7]]);
  const fin = round([onFin(0.8, 4.7), onFin(1.3, 4.85), onFin(1.9, 5.2), onFin(2.4, 5.45), onFin(2.45, 5.75), onFin(1.9, 5.85), onFin(1.25, 6.05), onFin(0.8, 5.95), onFin(0.68, 5.3)]);
  for (const s of both(0)) {
    patch(C, 'U', s, wing, dark, 0.5, 0.07);
    patch(C, 'U', s, stab, dark, 0.44, 0.06);
    for (const f of FACES) patch(C, f, s, fin, dark, 0.46, 0.05);
    // on the back: behind the intakes, at the gun, beside the outlets, and a long one over each engine
    for (const [p, a, soft] of [
      [[[1.3, -2.75], [1.44, -3.02], [1.66, -3.1], [1.9, -2.82], [1.93, -2.35], [1.88, -1.9], [1.7, -1.68], [1.5, -1.78], [1.44, -2.1], [1.4, -2.5]], 0.46, 0.03],
      [[[0.82, -2.76], [1.05, -2.79], [1.3, -2.74], [1.36, -2.45], [1.35, -2.12], [1.1, -2.09], [0.83, -2.12], [0.8, -2.45]], 0.4, 0.025],
      [[[1.46, -1.25], [1.68, -1.42], [1.9, -1.1], [1.95, -0.7], [1.86, -0.35], [1.62, -0.3], [1.45, -0.6]], 0.32, 0.05],
      [[[0.62, -1.1], [0.78, -1.5], [0.95, -1.92], [1.1, -1.6], [1.24, -1.1], [0.95, -1.04]], 0.34, 0.03],
      [[[1.46, -0.1], [1.66, -0.18], [1.9, 0.1], [1.93, 0.6], [1.82, 0.98], [1.58, 0.9], [1.45, 0.45]], 0.36, 0.07],
      [[[0.34, 1.95], [0.5, 1.5], [0.85, 1.38], [1.2, 1.55], [1.42, 1.95], [1.44, 2.7], [1.3, 3.4], [1.38, 4.1], [1.15, 4.5], [0.75, 4.35], [0.55, 3.75], [0.6, 3.1], [0.42, 2.55]], 0.28, 0.12],
    ] as [P2[], number, number][]) patch(C, 'T', s, round(p), dark, a, soft);
    // behind the canopy, and low on the flanks behind the intakes
    patch(C, 'T', s, round([[0.32, -3.6], [0.62, -3.75], [0.72, -3.2], [0.6, -2.95], [0.3, -3.0]]), dark, 0.26, 0.08);
    patch(C, 'S', s, round([[-2.9, -0.35], [-1.9, -0.32], [-0.6, -0.36], [-0.3, -0.62], [-1.2, -0.75], [-2.6, -0.72]]), dark, 0.22, 0.1);
  }
}

function lines(C: Coat): void {
  const tapes: Row[] = [...TOP, ...WINGS, ...SIDES, ...BELLY], inside = beside(STAB, 0.2, true), LE = (x: number) => wingLe(x), G1: P2 = [1.0, -4.693];
  const doors: [string, P2[]][] = [['B', OUTER], ['B', INNER], ['B', SIDE_LOW], ['B', SIDE_UP], ['T', GUN_DOOR]], halves: [string, P2[]][] = [['B', NOSE_R], ['B', MAIN_OUT], ['B', MAIN_IN]];
  // panels a shade apart from their neighbours, between the back's joints
  const cell = (fill: Fill, x0: number, x1: number, z0: number, z1: number) => { for (const s of both(0)) fill('T', s, fine([...saw(z0, x0, x1), ...saw(z1, x1, x0)], true)); };
  C.coat('#a3a59f', 0.16, 0, (fill) => { cell(fill, 0.287, 0.8, -2.81, -2.068); cell(fill, 0.8, 1.42, -2.068, -1.2); cell(fill, 0.287, 1.43, -0.17, 0.1); cell(fill, 0.287, 1.3, 1.029, 1.3); cell(fill, 0.287, 1.45, 2.383, 3.3); });
  C.coat('#a7abab', 0.2, 0, (fill) => { cell(fill, 0, 0.287, -2.81, -0.17); cell(fill, 0, 0.287, 1.029, 1.826); });
  C.coat('#2c2e31', 0.14, 0, (fill) => { cell(fill, 0.287, 0.72, -2.068, -0.17); cell(fill, 0, 0.287, 2.383, 5.377); });

  // the radome, a shade plainer than the rest; behind it a darker saddle, up to the canopy and down both sides
  const tip = path(TOP[0]), chin = path(SIDES[0]), heel = path(SIDES[3]).reverse(), back: P2[] = [[0.7, -7.55], [0.62, -7.3], [0.41, -6.68], [0, FRAME_Z[0]]];
  // (an outline on the back as the side has it)
  const profile = (p: P2[]): P2[] => fine(p, false).map(([x, z]): P2 => [z, height(Math.max(0.001, x), z, true)]).filter(([, y]) => Number.isFinite(y));
  const nose = (color: string, alpha: number, top: P2[], low: P2[], under: P2[]) => C.coat(color, alpha, 0, (fill) => { for (const s of both(0)) { fill('U', s, top); fill('G', s, profile(top)); fill('G', s, low); fill('D', s, under); } });
  const front = NOSE_Z - 0.1;
  nose('#9a9c9c', 0.16, [[0, front], [0.7, front], [0.7, tip[0][1]], ...fine(tip, false)], [[front, 0], [chin[0][0], 0], ...fine(chin, false), [chin.at(-1)![0], -0.9], [front, -0.9]], [[0, front], [0.7, front], [0.7, -8.3], [0, -8.35]]);
  nose('#3d3f43', 0.34, [...fine(tip, false).reverse(), ...back], [...fine(chin, false), ...fine(heel, false)], [[0, -8.35], [0.52, -8.3], [0.66, -7.55], [0.42, -7.45], [0, -7.45]]);

  // the edges' paler, warmer coat
  C.coat('#b3b2a6', 0.4, 0.14, (fill) => {
    for (const s of both(0)) {
      for (const v of WING) {
        fill(v, s, [...across(2.2, TIP + 0.05, (x) => LE(x) - 0.04), ...across(TIP + 0.05, LEF_IN, (x) => lefHinge(x) - 0.15), ...across(LEF_IN, 2.2, (x) => LE(x) + 0.3, 4)]);
        fill(v, s, [...across(2.0, TIP + 0.05, (x) => wingTe(x) - (x > CORNER ? 0.2 : 0.36)), ...across(TIP + 0.05, 2.0, (x) => wingTe(x) + 0.04)]);
        fill(v, s, beside(STAB, -0.03, true), inside);
      }
      for (const f of FACES) fill(f, s, [...finOutline, ...finInside.slice().reverse()]);
      // the intake's lips: above, on the flank and below
      fill('T', s, fine([[0.9, -4.83], G1, [1.92, -3.84], [1.94, -3.52], [0.78, -4.49], [0.8, -4.7]], true));
      fill('S', s, fine([[-3.84, -0.19], [-3.31, -1.04], [-3.03, -1.04], [-3.52, -0.19]], true));
      fill('D', s, [[0.5, -3.95], [1.42, -3.36], [1.42, -3.06], [1.12, -2.84], [0.98, -2.9], [0.45, -3.42]]);
    }
  });
  // the canopy's frame, a cooler and paler grey
  const n = 60, foot = range(n + 1, (i): P2 => { const z = FRAME_Z[0] + ((FRAME_Z[1] - FRAME_Z[0]) * i) / n; return [Math.max(0.0001, frameX(z)), z]; }), glass = range(n + 1, (i): P2 => { const z = GLASS_Z[0] + ((GLASS_Z[1] - GLASS_Z[0]) * i) / n; return [Math.max(0, glassX(z) - 0.012), z]; });
  C.coat('#b7c0c5', 0.4, 0.3, (fill) => { for (const s of both(0)) fill('T', s, [...foot, ...glass.slice().reverse()]); });
  for (const s of both(0)) {
    C.line('T', s, foot.slice(1, -1), 0.009, 'rgba(12,14,17,0.6)');
    for (const z of [-6.02, -4.72]) C.line('T', s, [[glassX(z) - 0.01, z], [frameX(z + 0.03), z + 0.03]], 0.008, 'rgba(12,14,17,0.55)');
  }
  // the nozzles' flaps: bare hot metal, browner than the paint, with a pale strip across
  C.coat('#4b4641', 0.62, 0.2, (fill) => { for (const s of both(0)) for (const v of WING) fill(v, s, fine([...TEETH, [1.168, flapEnd(0.486) + 0.02], [0.676, flapEnd(0) + 0.02], [0.18, flapEnd(0.486) + 0.02]], true)); });
  C.coat('#b9b6ad', 0.55, 0.2, (fill) => { for (const s of both(0)) for (const v of WING) { const z = [6.7, 6.78, 6.72, 6.78, 6.7], x = [0.18, 0.43, 0.676, 0.922, 1.168]; fill(v, s, fine([...x.map((q, i): P2 => [q, z[i]]), ...x.map((q, i): P2 => [q, z[i] + 0.085]).reverse()], true)); } });

  // the tapes over the joints, all of one tone
  C.coat('#a9aca8', 0.2, 0.22, (_fill, tape) => {
    for (const r of tapes) if (r[3] > 0) for (const s of both(r[1])) tape(r[0], s, path(r), r[3], r[2].endsWith('c'));
    for (const s of both(0)) { for (const [v, d] of doors) tape(v, s, d, 0.07, true); tape('B', s, MAIN_IN.slice(3).reverse().concat(MAIN_OUT.slice(8, 12).reverse()), 0.08, false); tape('B', s, MAIN_IN.slice(0, 2).concat(MAIN_OUT.slice(1, 8)), 0.08, false); }
  });
  // the joints
  const seam = 'rgba(14,16,19,0.5)', thin = 'rgba(14,16,19,0.34)';
  for (const r of tapes) if ('JLZ'.includes(r[2][0])) for (const s of both(r[1])) C.line(r[0], s, path(r), 0.0075, r[2][0] === 'L' || !r[3] ? thin : seam, r[2].endsWith('c'));
  for (const s of both(0)) {
    for (const [v, d] of doors) if (v === 'B' || s > 0) C.line(v, s, d, 0.0095, 'rgba(8,9,11,0.72)', true);
    // (doors that meet in the middle: no line along it but the one where they part)
    for (const [v, d] of halves) C.line(v, s, d.filter(([x], i) => x > 0 || (d[(i + 1) % d.length][0] > 0 || d[(i + d.length - 1) % d.length][0] > 0)), 0.0095, 'rgba(8,9,11,0.72)', d === MAIN_OUT);
    for (const v of WING) {
      for (const p of [across(LEF_IN, TIP, (x) => lefHinge(x) - 0.15), across(LEF_IN, TIP - 0.05, (x) => lefHinge(x) + 0.045), across(2.05, CORNER, (x) => wingTe(x) - 0.36), across(2.05, 6.5, (x) => (x < SPLIT ? flapHinge(x) - 0.15 : aileronHinge(x) - 0.52 + 0.1 * Math.max(0, x - 5.95)))]) C.line(v, s, p, 0.0075, thin);
      C.line(v, s, beside(STAB, 0.06, true), 0.0075, thin, true);
      C.line(v, s, inside, 0.0075, thin, true);
    }
    for (const f of FACES) {
      C.line(f, s, finInside, 0.0075, thin);
      C.line(f, s, [onFin(0.13, rudderHinge(0.236) - 0.07), onFin(FIN_TOP - 0.19, rudderHinge(FIN_TOP - 0.19) - 0.07)], 0.0075, thin);
    }
  }
  // (the wedge-ended plugs in the wings' two stations for drop tanks and pylons, as the photograph from below shows them)
  for (const [x, zs] of [[3.19, [1.15, 2.03, 2.63, 3.31]], [4.43, [2.2, 3.05, 3.68]]] as const) for (const z of zs) for (const s of both(0)) {
    const plug = (g: number): P2[] => [[x, z - 0.17 - g], [x + 0.095 + g * 0.7, z], [x, z + 0.17 + g], [x - 0.095 - g * 0.7, z]];
    C.coat('#a5a59d', 0.16, 0, (fill) => fill('D', s, plug(0.035)));
    C.line('D', s, plug(0), 0.0065, thin, true);
  }
  C.line('D', 1, [[0, -2.69], [0, 1.49]], 0.0095, 'rgba(8,9,11,0.72)');
  C.line('D', 1, [[0, -5.02], [0, -3.43]], 0.0095, 'rgba(8,9,11,0.72)');
}

/** the dark grids over the air's inlets and outlets, the louvres, and the small dark windows on the belly */
function grids(C: Coat): void {
  const rhomb = (x: number, z: number, a: number, b: number): P2[] => [[x, z - b], [x + a, z], [x, z + b], [x - a, z]];
  const all: [string, Side[], 'K' | 'H', P2[]][] = [];
  for (const r of [...TOP, ...BELLY]) if (r[2][0] === 'K' || r[2][0] === 'H') all.push([r[0], both(r[1]), r[2][0] as 'K' | 'H', pairs(r[4])]);
  for (const [x, z, a, b] of [[0.64, 1.99, 0.1, 0.12], [0.56, 2.67, 0.1, 0.12], [0.72, 3.19, 0.05, 0.07], [0.55, 3.19, 0.05, 0.07], [0.62, -3.13, 0.06, 0.07]]) all.push(['B', both(0), 'K', rhomb(x, z, a, b)]);
  // (the missile warner's window ahead of the canopy, the air-data system's holes beside it)
  all.push(['U', [1], 'K', rhomb(0, -7.32, 0.032, 0.05)]);
  all.push(['T', both(0), 'K', [[0.4, -7.86], [0.44, -7.88], [0.46, -7.78], [0.42, -7.76]]]);
  for (const [view, sides, kind, p] of all) for (const s of sides) for (const e of C.views(view, s, fine(p, true))) {
    const g = C.ctx(e.on, s), k = C.scale(e.on);
    g.save();
    g.beginPath();
    e.p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath();
    g.fillStyle = kind === 'K' ? 'rgba(24,23,22,0.94)' : 'rgba(34,33,31,0.42)';
    g.fill();
    g.clip();
    g.strokeStyle = kind === 'K' ? 'rgba(96,94,88,0.3)' : 'rgba(18,18,18,0.3)';
    g.lineWidth = 0.005 * k;
    const xs = e.p.map((q) => q[0]), ys = e.p.map((q) => q[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], h = y1 - y0;
    g.beginPath();
    for (let x = x0 - h; x < x1 + h; x += 0.024 * k) { g.moveTo(x, y0); g.lineTo(x + h, y1); g.moveTo(x, y1); g.lineTo(x + h, y0); }
    g.stroke();
    g.restore();
  }
}

/** the marks: the wedges to the refuelling door, warnings, codes (made up) and the coalition's insignia */
function marks(C: Coat, team: string): void {
  const blue = team === 'blue', L = C.L, R = Math.PI / 2;
  const say = (view: string, s: Side, a: number, b: number, t: string, h: number, w: number, turn = 0, c = PALE) => C.picture(view, s, a, b, w * 1.08 + 0.02, h * 1.8, turn, word(t, h, w, c));
  const faint = (draw: (g: G, q: number) => void) => (g: G, q: number) => { g.globalAlpha = 0.5; draw(g, q); };
  const plain = (p: P2[], c: string) => { const g = L.gt; g.fillStyle = c; for (const s of [1, -1]) { g.beginPath(); p.forEach(([x, z], i) => { const q = L.T(x * s, z); if (i) g.lineTo(...q); else g.moveTo(...q); }); g.closePath(); g.fill(); } };
  // the refuelling door, and ahead of it the wedges that lead the tanker's boom there
  const W = 'rgba(178,181,180,0.55)', K = 'rgba(26,27,29,0.94)';
  plain([[0, -0.011], [0.22, 0.202], [0.22, 0.64], [0, 0.853]], 'rgba(48,50,53,0.4)');
  plain([[0, -0.97], [0.33, -0.97], [0.2, 0.0], [0.13, -0.06], [0, -0.06]], W);
  plain([[0.21, -0.97], [0.32, -0.97], [0.2, 0.0], [0.14, 0.0]], K);
  for (const [w, z, d] of [[0.115, -0.8, 0.026], [0.09, -0.5, 0.026], [0.065, -0.2, 0.026]]) plain([[0, z - d], [w, z - d], [w, z + d], [0, z + d]], K);

  for (const s of [1, -1] as Side[]) {
    // along the wing's leading edge, on the flaps and the tailplane
    for (const x of [3.3, 4.6, 5.8]) say('U', s, x, lefHinge(x) + 0.13, 'NO STEP', 0.036, 0.17, 0.731 * s);
    say('U', s, 3.4, wingTe(3.4) - 0.6, 'NO STEP', 0.034, 0.16, -0.31 * s);
    say('U', s, 5.3, wingTe(5.3) - 0.48, 'NO STEP', 0.034, 0.16, -0.31 * s);
    say('U', s, 2.75, 6.55, 'NO STEP', 0.03, 0.15, 0.73 * s);
    say('T', s, 1.0, -0.55, 'NO STEP', 0.034, 0.16, -R * s);
    say('S', s, -5.46, 0.36, 'WARNING - DO NOT CUT CANOPY', 0.026, 0.5, 0, FADED);
    C.picture('S', s, -5.05, 0.2, 0.3, 0.3, 0, faint(danger(['EJECTION', 'SEAT'], 0.1)));
    C.picture('S', s, -5.2, -0.42, 0.32, 0.32, 0, faint(danger(['JET', 'INTAKE'], 0.115)));
    C.picture('D', s, 2.95, 2.35, 0.14, 0.16, 0, fitting);
  }
  // the canopy's handle, on the left
  C.picture('S', -1, -5.75, -0.18, 0.62, 0.24, 0, (g, q) => {
    g.strokeStyle = PALE;
    g.lineWidth = 0.009 * q;
    g.beginPath();
    ([[-0.28, 0], [-0.17, 0.09], [-0.16, 0.045], [0.28, 0.045], [0.28, -0.045], [-0.16, -0.045], [-0.17, -0.09]] as P2[]).forEach(([x, y], i) => (i ? g.lineTo(x * q, -y * q) : g.moveTo(x * q, -y * q)));
    g.closePath();
    g.stroke();
    word('RESCUE', 0.055, 0.3, PALE, 0, 0.07)(g, q);
  });
  for (const s of [1, -1] as Side[]) say('B', s, 0.2, 5.35, 'ARRESTING HOOK', 0.034, 0.5, -R * s);

  // the coalition's insignia: over the left wing, under the right one, small on both flanks behind
  const badge = (r: number) => (g: G, q: number) => lowVis(g, team, 0, 0, r * q);
  C.picture('U', -1, 4.85, 2.95, 0.72, 0.72, 0, badge(0.34));
  C.picture('D', 1, 4.85, 2.95, 0.72, 0.72, 0, badge(0.34));
  for (const s of [1, -1] as Side[]) C.picture('S', s, 3.9, -0.5, 0.42, 0.42, 0, badge(0.185));

  // the fins' outer faces: the code, the number; a band in the side's colour at the top of both
  const code = blue ? 'SK' : 'CP', no = blue ? '0122' : '0222', y = (h: number) => onFin(h, 0)[1];
  for (const s of [1, -1] as Side[]) {
    say('F', s, 5.5, y(1.42), code, 0.4, 0.6, 0, 'rgba(176,180,182,0.8)');
    say('F', s, 5.66, y(0.82), no, 0.17, 0.5, 0, 'rgba(176,180,182,0.8)');
    say('F', s, 5.3, y(0.86), 'AF', 0.07, 0.11, 0, 'rgba(176,180,182,0.8)');
    say('F', s, 5.3, y(0.75), '22', 0.07, 0.11, 0, 'rgba(176,180,182,0.8)');
    say('D', s, 0.3, -6.7, no, 0.1, 0.32, -R * s, FADED);
  }
  C.coat(blue ? '#4a6a9c' : '#96423a', 0.55, 0, (fill) => { for (const s of both(0)) for (const f of FACES) { const h0 = FIN_TOP - 0.36, h1 = FIN_TOP - 0.22; fill(f, s, [onFin(h0, finLe(h0) + 0.2), onFin(h1, finLe(h1) + 0.2), onFin(h1, finTe(h1) - 0.24), onFin(h0, finTe(h0) - 0.24)]); } });
}

export function liveryF22(team: string): Livery {
  const L = new Livery({ half: 9.5, z0: -9.5, len: 19, y0: -2.0, height: 6.0 }, 3072, 2560, 3072); // (fine enough for the marks)
  const C = new Coat(L, spots), rnd = prng(22);
  camouflage(C);
  lines(C);
  // soot and oil drawn aft along the belly and behind the outlets, fine streaks over the wings
  const streak = (g: G, a: P2, b: P2, w: number, k: number) => {
    const r = g.createLinearGradient(...a, ...b);
    r.addColorStop(0, `rgba(24,22,20,${k})`);
    r.addColorStop(1, 'rgba(24,22,20,0)');
    g.strokeStyle = r;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  };
  for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 2.6, z = 1.4 + rnd() * 3.6; streak(L.gb, L.B(x, z), L.B(x, z + 0.3 + rnd()), (0.006 + rnd() * 0.02) * L.pb, 0.03 + rnd() * 0.07); }
  for (let i = 0; i < 80; i++) { const x = (rnd() - 0.5) * 11, z = Math.max(-1.5, wingLe(Math.max(2.2, Math.abs(x))) + 0.4) + rnd() * 3; streak(L.gt, L.T(x, z), L.T(x, z + 0.25 + rnd() * 0.7), (0.006 + rnd() * 0.022) * L.pt, 0.02 + rnd() * 0.05); }
  grids(C);
  marks(C, team);
  weather(L.gt, L.top.width, L.top.height, rnd, 0.7, [0, 1]);
  weather(L.gb, L.bot.width, L.bot.height, rnd, 0.8, [0, 1]);
  weather(L.gs, L.side.width, L.side.height, rnd, 0.5, [1, 0.1]);
  weather(L.gr, L.sideR.width, L.sideR.height, rnd, 0.5, [1, 0.1]);
  return L;
}
