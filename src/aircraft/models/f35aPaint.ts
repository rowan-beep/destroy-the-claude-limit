// The F-35A's paint: one dark grey coat; over every joint of its skin a tape of the same coat a shade lighter, the edges of wings, tail
// and intakes in a browner one, and the marks. Where the lines lie: f35aLines.ts.
import { P2, Livery, weather, prng } from './kit';
import { type Fill, type G, type Side, type Spot, Coat, FADED, INK, PALE, beside, both, danger, fine, fitting, ground, latch, mix, pairs, range, word } from './coat';
import { lowVis } from './f16';
import { INNER, OUTER } from './f35aBays';
import { type Row, TOP, BELLY, SIDES, WINGS, FINS, MESH, EDGES, FRAME, RIMS } from './f35aLines';
import { GLASS_Z, ROOT, glassFoot, section } from './f35aShape';

/** the fins stand beside the engine, at the same length and height: they have a piece of the side sheets of their own, over the back */
export const FIN_SHEET = { x: 0.85, z: 3.3, y: 0.302, dz: -6.1, dy: 0.9 };

// --- the skin under the paint
const ring = (z: number, left: boolean): P2[] => section(Math.round(z * 100), left);
const { height, side, flat } = ground(ring);
/** a place given in one view, in every view that shows it */
function spots(view: string, s: Side, a: number, b: number): Spot[] {
  if (view === 'F') return [{ on: 'S', at: [a + FIN_SHEET.dz, b + FIN_SHEET.dy], k: 1 }];
  if (view === 'G') return [{ on: 'S', at: [a, b], k: 1 }];
  if (view === 'U' || view === 'D') return [{ on: view === 'U' ? 'T' : 'B', at: [a * s, b], k: 1 }];
  if (view === 'S') return side(s, a, b);
  const top = view === 'T', on = top ? 'T' : 'B', x = a * s;
  // (outside the body's root the wing, which only this view sees; and the fins stand on the rear of the back)
  if (a > ROOT - 0.05 || (top && b > 3.35) || a < 0.03) return [{ on, at: [x, b], k: 1 }];
  return flat(on, x, b);
}

function lines(C: Coat): void {
  const tapes: Row[] = [...TOP, ...BELLY, ...SIDES, ...WINGS, ...FINS, ...EDGES], all: Row[] = [...tapes, ...MESH, ...RIMS];
  const doors: P2[][] = [INNER, OUTER];
  const patches = (fill: Fill, rows: readonly Row[], kind: string) => {
    for (const [view, side, k, , v] of rows) if (k === kind) for (const s of both(side)) fill(view, s, fine(pairs(v), true));
  };
  // the edges' coat, browner and paler than the rest: the canopy's frame, the wings', tail's and intakes' edges; the radome a little of it
  const foot = range(33, (i): P2 => { const z = mix(GLASS_Z[0], GLASS_Z[1], i / 32); return [Math.max(0, glassFoot(z).w - 0.004), z]; });
  const frame = FRAME.flatMap(([, , , , v]) => pairs(v)), hoop: P2[] = [...frame, ...foot.reverse()];
  const front = pairs(TOP[0][4]), chin = pairs(BELLY[0][4]);
  C.coat('#94988a', 0.17, 0, (fill) => {
    for (const s of both(0)) {
      fill('U', s, [[0, -8.2], [1.2, -8.2], [1.2, front[0][1]], ...fine(front, false)]);
      fill('D', s, [[0, -8.2], [1.2, -8.2], [1.2, chin[0][1]], ...fine(chin, false)]);
      const side = (view: string, p: P2[]) => fine(p, false).map(([a, b]): P2 => [b, height(a * s, b, view === 'T')]).filter(([, y]) => Number.isFinite(y));
      fill('G', s, [[-8.2, 0.9], ...side('T', front).reverse(), ...side('B', chin), [-8.2, -0.9]]);
    }
    patches(fill, EDGES, 'o');
  });
  C.coat('#979b8d', 0.34, 0.16, (fill) => { patches(fill, all, 'O'); for (const s of both(0)) fill('T', s, fine(hoop, true)); });
  C.coat('#8f938a', 0.3, 0.12, (fill) => patches(fill, all, 'N'));
  C.coat('#9da3a6', 0.45, 0.2, (fill) => patches(fill, all, 'M'));
  C.coat('#1d2024', 0.34, 0, (fill) => patches(fill, all, 'D'));

  // the tapes, all of one tone
  C.coat('#a3abb0', 0.2, 0.3, (fill, tape) => {
    for (const [view, side, kind, w, v] of tapes) if (w > 0) for (const s of both(side)) tape(view, s, pairs(v), w, kind.endsWith('c'));
    for (const s of both(0)) for (const d of doors) tape('B', s, d, 0.09, true);
    patches(fill, all, 'P');
  });
  // the joints and the rivets
  const seam = 'rgba(12,14,17,0.62)';
  for (const [view, side, kind, w, v] of tapes) for (const s of both(side)) {
    const p = pairs(v), close = kind.endsWith('c');
    if (kind[0] === 'J') C.line(view, s, p, 0.0075, seam, close);
    if (kind[0] === 'L') C.line(view, s, p, 0.006, 'rgba(12,14,17,0.42)', close);
    if (kind[0] === 'R') C.rivets(view, s, p);
    if (kind[1] === 'R') for (const d of [-1, 1]) C.rivets(view, s, beside(p, d * w * 0.25, close), close);
    if (kind[1] === 'r') C.rivets(view, s, p, close);
  }
  for (const s of both(0)) {
    for (const d of doors) C.line('B', s, d, 0.0085, 'rgba(8,9,11,0.8)', true);
    C.line('T', s, frame, 0.0065, seam);
  }

  // the tooth-edged band round the end of the body, behind it the nozzle
  const r = 0.697, cy = -0.06, N = 60;
  C.coat('#b4bcc0', 0.6, 0, (fill) => {
    for (const s of both(0)) for (let k = 0; k < N; k++) for (const [on, sign] of [['U', 1], ['D', -1]] as const) {
      const a = (i: number) => (i / N) * Math.PI, put = (view: string, f: (t: number) => number, turn: boolean) => {
        // (alternate halves of the teeth: forward at the valley, aft at the point)
        const o: P2[] = k % 2 ? [[a(k), 5.278], [a(k + 1), 5.204], [a(k + 1), 5.278], [a(k), 5.355]] : [[a(k), 5.204], [a(k + 1), 5.278], [a(k + 1), 5.355], [a(k), 5.278]];
        fill(view, s, o.map(([t, z]): P2 => (turn ? [z, f(t)] : [f(t), z])));
      };
      if (a(k) > 1.12) continue; // (the booms join it there)
      put(on, (t) => r * Math.sin(t), false);
      if (Math.cos(a(k)) * r > 0.44) put('G', (t) => cy + sign * r * Math.cos(t), true);
    }
  });
}

/** the wire mesh over the air inlets and outlets, and the flat dark aerials on the nose */
function windows(C: Coat): void {
  for (const [view, side, kind, , v] of MESH) for (const s of both(side)) for (const e of C.views(view, s, fine(pairs(v), true))) {
    const g = C.ctx(e.on, s), k = C.scale(e.on);
    g.save();
    g.beginPath();
    e.p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath();
    g.fillStyle = kind === 'K' ? 'rgba(19,20,22,0.97)' : 'rgba(24,25,28,0.9)';
    g.fill();
    if (kind === 'K') {
      g.clip();
      g.strokeStyle = 'rgba(92,97,101,0.34)';
      g.lineWidth = 0.004 * k;
      const xs = e.p.map((q) => q[0]), ys = e.p.map((q) => q[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], h = y1 - y0;
      g.beginPath();
      for (let x = x0 - h; x < x1 + h; x += 0.018 * k) { g.moveTo(x, y0); g.lineTo(x + h, y1); g.moveTo(x, y1); g.lineTo(x + h, y0); }
      g.stroke();
    }
    g.restore();
  }
}

/** the marks: warnings, the rescue signs, the refuelling door's wedges, the codes (made up) and the coalition's insignia */
function marks(C: Coat, team: string): void {
  const blue = team === 'blue', L = C.L, R = Math.PI / 2;
  const say = (view: string, s: Side, a: number, b: number, t: string, h: number, w: number, turn = 0, c = PALE) => C.picture(view, s, a, b, w * 1.08 + 0.02, h * 1.8, turn, word(t, h, w, c));
  const flat = (p: P2[], c: string) => { const g = L.gt; g.fillStyle = c; for (const s of [1, -1]) { g.beginPath(); p.forEach(([x, z], i) => { const q = L.T(x * s, z); if (i) g.lineTo(...q); else g.moveTo(...q); }); g.closePath(); g.fill(); } };
  // the wedges that lead the tanker's boom to the refuelling door
  const W = 'rgba(222,227,228,0.9)', K = 'rgba(24,26,28,0.95)';
  flat([[0, -1.4975], [0.3925, -1.4975], [0.2125, -0.7575], [0.145, -0.79], [0.12, -0.815], [0, -0.77]], W);
  flat([[0.1675, -1.4975], [0.2825, -1.4975], [0.1675, -0.8], [0.1325, -0.8]], K);
  flat([[0, 0.0875], [0.1425, 0.025], [0.3, 0.375], [0, 0.375]], W);
  for (const [w, z, d] of [[0.0975, -1.3725, 0.0225], [0.07, -1.121, 0.021], [0.054, -0.869, 0.021]]) flat([[0, z - d], [w, z - d], [w, z + d], [0, z + d]], K);

  // from above
  for (const [z, w, h] of [[1.25, 0.215, 0.032], [1.831, 0.45, 0.066], [2.384, 0.24, 0.036], [-2.459, 0.19, 0.032], [5.15, 0.14, 0.024]]) say('U', 1, 0, z, 'NO STEP', h, w);
  say('U', 1, 0, 4.8625, 'NO STEP', 0.024, 0.14, Math.PI);
  say('U', 1, 0, -1.835, 'NO STEP', 0.026, 0.13, R);
  say('U', 1, 0.22, 0.63, 'NO STEP', 0.026, 0.145, -R);
  for (const s of [1, -1] as Side[]) {
    say('T', s, 0.34, -1.606, '2', 0.045, 0.026, -R * s);
    say('U', s, 0.62, 5.04, 'NO STEP', 0.024, 0.13, -R * s);
    // (along the wing's leading edge, on the flaperon and the tailplane)
    for (const [x, z] of [[4.698, 1.74], [3.928, 1.266], [2.953, 0.662]]) say('U', s, x, z, 'NO STEP', 0.036, 0.165, 0.583 * s);
    say('U', s, 4.695, 3.24, 'NO STEP', 0.03, 0.15, -0.247 * s);
    say('U', s, 3.37, 6.149, 'NO STEP', 0.026, 0.14, R * s);
    say('U', s, 2.466, 5.214, 'NO STEP', 0.026, 0.14, 0.58 * s);
    say('U', s, 2.18, 7.33, 'NO STEP', 0.026, 0.14, -0.24 * s);
  }
  say('U', 1, 1.419, -2.235, 'NO STEP', 0.03, 0.14, R);
  say('U', 1, 1.3375, -1.806, 'NO STEP', 0.03, 0.14, R);
  for (const [z, y] of [[-1.394, 0.15], [-2.3125, 0.169]]) say('G', 1, z, y, 'NO STEP', 0.03, 0.15);
  say('T', -1, 1.321, -0.656, 'NO STEP', 0.028, 0.14, -R);
  say('T', -1, 1.4625, -2.7375, 'NO STEP', 0.03, 0.14, R + 0.3);
  say('S', -1, -0.795, 0.2575, 'NO STEP', 0.03, 0.15);

  // beside the cockpit
  const rescue = (g: G, q: number) => {
    // (left: an arrow to the handle, with what to do)
    g.strokeStyle = PALE;
    g.lineWidth = 0.009 * q;
    g.beginPath();
    ([[-0.3, -0.005], [-0.175, 0.095], [-0.165, 0.05], [0.3, 0.05], [0.3, -0.035], [-0.135, -0.035], [-0.125, -0.075]] as P2[]).forEach(([x, y], i) => (i ? g.lineTo(x * q, -y * q) : g.moveTo(x * q, -y * q)));
    g.closePath();
    g.stroke();
    word('RESCUE', 0.055, 0.3, PALE, 0.0075, 0.085)(g, q);
    word('TURN FWD MASTER LATCH', 0.022, 0.42, FADED, -0.062, 0.1)(g, q);
    word('AND AFT MASTER LATCH', 0.022, 0.4, FADED, -0.099, 0.1)(g, q);
    word('TO OPEN DOOR', 0.022, 0.25, FADED, -0.136, 0.12)(g, q);
  };
  C.picture('S', -1, -4.1, 0.13, 0.68, 0.32, -0.17, rescue);
  C.picture('S', 1, -4.6125, -0.005, 0.5, 0.2, 0, (g, q) => {
    g.strokeStyle = PALE;
    g.lineWidth = 0.008 * q;
    g.strokeRect(-0.2 * q, -0.065 * q, 0.4 * q, 0.083 * q);
    word('RESCUE', 0.05, 0.33, PALE, 0.0235)(g, q);
    word('EMERGENCY CANOPY', 0.021, 0.34, FADED, -0.037)(g, q);
    word('RELEASE ON OTHER SIDE', 0.021, 0.44, FADED, -0.071)(g, q);
  });
  for (const s of [1, -1] as Side[]) {
    say('S', s, -5.53, 0.45, 'WARNING - DO NOT CUT CANOPY', 0.024, 0.52, 0, FADED);
    say('S', s, -5.525, 0.408, 'WITHIN 3 INCHES OF CANOPY FRAME', 0.024, 0.59, 0, FADED);
    C.picture('S', s, -4.305, 0.35, 0.3, 0.3, 0, danger(['EJECTION', 'SEAT'], 0.105));
    C.picture('S', s, -3.8675, -0.4625, 0.3, 0.3, 0, danger(['EJECTION', 'SEAT'], 0.105));
    C.picture('S', s, 3.994, -0.5, 0.3, 0.3, 0, danger(['JET', 'INTAKE'], 0.11));
  }
  C.coat('#b2bbc2', 0.82, 0, (fill) => fill('S', -1, fine([[-4.5525, 0.5075], [-4.5225, 0.5075], [-4.525, 0.1825], [-4.555, 0.1825]], true)));
  // the latches of the panels under the cockpit (left) and behind the intakes' lips
  const mark = (s: Side, z: number, y: number, turn: number) => C.picture('S', s, z, y, 0.05, 0.05, 0, latch(turn));
  for (const [z, y, t] of [[-4.645, -0.0125, 0], [-4.4475, -0.0825, 0.6], [-4.645, -0.305, 0], [-4.645, -0.5175, 0], [-4.4475, -0.5, 0]]) mark(-1, z, y, t);
  for (const [t, z, y] of [['FWD LATCH', -4.645, -0.45], ['AFT LATCH', -4.45, -0.43]] as const) say('S', -1, z, y, t, 0.02, 0.15, 0, FADED);
  for (const [z, y, t] of [[-2.3875, -0.445, 0], [-2.2375, -0.3875, 1.57], [-2.095, -0.396, 1.57], [-1.96, -0.495, 3.1], [-1.9, -0.574, 3.6], [-2, -0.584, -1.57], [-2.115, -0.576, -1.57], [-2.22, -0.576, -1.57], [-2.31, -0.548, -0.8]]) mark(-1, z, y, t);
  for (const [z, y, t] of [[-1.69, -0.384, 0], [-1.815, -0.338, 1.57], [-1.9925, -0.336, 1.57], [-2.19, -0.327, 1.57], [-2.286, -0.371, 3.1], [-2.256, -0.429, 3.1], [-1.632, -0.499, 0], [-1.671, -0.576, -1.57], [-1.839, -0.578, -1.57], [-2.008, -0.574, -1.57], [-2.153, -0.571, -1.57]]) mark(1, z, y, t);

  // from below
  const no = blue ? '0116' : '0216';
  for (const s of [1, -1] as Side[]) {
    const t = -R * s;
    say('D', s, 0.16, -5.63, no, 0.105, 0.33, t);
    say('B', s, 0.277, 3.2875, 'DANGER', 0.042, 0.245, t);
    say('B', s, 0.21, 3.2875, 'ARRESTING HOOK', 0.036, 0.56, t);
    C.picture('D', s, 2.657, 2.41, 0.14, 0.16, 0, fitting);
  }
  C.picture('B', -1, 1.3375, 2.856, 0.32, 0.32, R, danger(['JET', 'INTAKE'], 0.115));
  for (const z of [2.4125, 2.68]) C.picture('B', 1, 0.655, z, 0.32, 0.32, -R, danger(['JET', 'INTAKE'], 0.115));
  C.picture('B', -1, 1.131, 4.8, 0.14, 0.16, 0.45, fitting);
  C.picture('B', 1, 0.8525, 3.925, 0.14, 0.16, 0.5, fitting);

  // the coalition's insignia: over the left wing, under the right one, and low on both booms
  const badge = (r: number) => (g: G, q: number) => lowVis(g, team, 0, 0, r * q);
  C.picture('U', -1, 4.08, 2.45, 0.66, 0.66, 0, badge(0.31));
  C.picture('D', 1, 4.08, 2.45, 0.66, 0.66, 0, badge(0.31));
  for (const s of [1, -1] as Side[]) C.picture('S', s, 4.7375, -0.33, 0.4, 0.4, 0, badge(0.175));

  // the fins: the code, the number and a band in the side's colour; on the intakes a badge of our own, two deltas climbing out of a gust
  const code = blue ? 'SK' : 'CP';
  for (const s of [1, -1] as Side[]) {
    say('F', s, 5.3, 1.11, code, 0.3, 0.46);
    say('F', s, 4.985, 0.447, no, 0.165, 0.5);
    say('F', s, 4.62, 0.49, 'AF', 0.066, 0.1);
    say('F', s, 4.62, 0.4, '35', 0.066, 0.1);
    C.picture('S', s, -2.895, -0.4375, 0.32, 0.32, 0, (g, q) => {
      const p = (x: number, y: number): P2 => [x * q, -y * q];
      g.strokeStyle = FADED;
      g.lineWidth = 0.008 * q;
      g.beginPath(); g.arc(0, 0, 0.115 * q, 0, 7); g.stroke();
      for (const k of [0.03, -0.055]) {
        g.fillStyle = FADED;
        g.beginPath();
        [p(0, k + 0.06), p(0.062, k - 0.03), p(0, k - 0.008), p(-0.062, k - 0.03)].forEach((e, i) => (i ? g.lineTo(...e) : g.moveTo(...e)));
        g.closePath();
        g.fill();
      }
    });
  }
  C.coat(blue ? '#4a6a9c' : '#96423a', 0.55, 0, (fill) => { for (const s of both(0)) fill('F', s, [[5.62, 1.925], [6.27, 1.925], [6.2, 1.8], [5.505, 1.8]]); });
}

export function livery35(team: string): Livery {
  const L = new Livery({ half: 7.9, z0: -8.1, len: 16, y0: -1.3, height: 4.5 }, 3072, 2560, 3072); // (fine enough for the rivets)
  const C = new Coat(L, spots), rnd = prng(35);
  // the coat's own unevenness: squares patched a shade lighter or darker over the wings and the back
  for (const s of both(0)) for (const [g, M, k] of [[L.gt, (x: number, z: number) => L.T(x, z), L.pt], [L.gb, (x: number, z: number) => L.B(x, z), L.pb]] as const) for (let i = 0; i < 60; i++) {
    const x = 0.3 + rnd() * 4.8, z = Math.max(-2.6, -1.4 + x * 0.66) + rnd() * 3.6, w = 0.15 + rnd() * 0.45, d = 0.12 + rnd() * 0.5, [a, b] = M(x * s, z), up = rnd() < 0.5;
    g.fillStyle = up ? `rgba(150,156,160,${0.02 + rnd() * 0.035})` : `rgba(10,11,13,${0.03 + rnd() * 0.05})`;
    g.fillRect(a - (w * k) / 2, b, w * k, d * k);
  }
  lines(C);
  // exhaust and oil drawn aft along the belly and round the nozzle, fine streaks over the wings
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
  for (let i = 0; i < 110; i++) { const x = (rnd() - 0.5) * 2.6, z = 1.9 + rnd() * 3; streak(L.gb, L.B(x, z), L.B(x, z + 0.3 + rnd()), (0.006 + rnd() * 0.02) * L.pb, 0.04 + rnd() * 0.09); }
  for (let i = 0; i < 90; i++) { const x = (rnd() - 0.5) * 9.6, z = Math.max(-1.5, -1.2 + Math.abs(x) * 0.66) + rnd() * 3.4; streak(L.gt, L.T(x, z), L.T(x, z + 0.25 + rnd() * 0.7), (0.006 + rnd() * 0.022) * L.pt, 0.03 + rnd() * 0.06); }
  windows(C);
  marks(C, team);
  weather(L.gt, L.top.width, L.top.height, rnd, 0.8, [0, 1]);
  weather(L.gb, L.bot.width, L.bot.height, rnd, 1, [0, 1]);
  weather(L.gs, L.side.width, L.side.height, rnd, 0.7, [1, 0.1]);
  weather(L.gr, L.sideR.width, L.sideR.height, rnd, 0.7, [1, 0.1]);
  return L;
}
