// The SR-71A's paint: black all over, worn a little greyer on the back; fine grooves along the wings' skin, the red outlines of the walkways, white
// letters along the spine, the coalition's mark in grey lines, the rescue box under the pilot's window.
//
// Every place was read off free photographs of SR-71As in flight, laid flat on our own body through the camera worked out for each of them
// ("SR-71 Over Snow Capped Mountains - GPN-2000-000162.jpg", "SR-71A in flight near Beale AFB 1981.JPEG", "26 0019097 Rohr Collection Image.jpg",
// all in the public domain or free of known rights); close ones of the jets in museums for the small lettering. Numbers only, no picture used. The
// serial is no real jet's.
// GUESS: the joints on the belly, where no photograph is sharp enough.
// All places here are metres from the tail cone's tip (ahead of it: less than 0), as in sr71Shape.ts.
import { P2, Livery, prng } from './kit';
import { type G, type Side, type Spot, Coat, both, fine, ground, mix, range, share, word } from './coat';
import { ELEVON2, FIN, TAIL, chineX, finLe, finTe, hinge, hinge2, nacelle, outline, wingLe, wingLe2, wingTe, wingTe2 } from './sr71Shape';
import { INNER, NOSE_DOOR, OUTER } from './sr71Gear';

export const SR71_TOP = '#1d1f21', SR71_BOTTOM = '#191b1d';
/** the fins' inner faces have a piece of the side sheets of their own, over the nose */
export const FIN_SHEET = { x: 1.9, z: 4, y: 1.3, dz: -17, dy: 0.2, inner: true };
const RED = '#a03227', WHITE = 'rgba(190,193,190,0.92)', GREY = 'rgba(138,144,148,0.9)', SEAM = 'rgba(4,5,6,0.75)', THIN = 'rgba(4,5,6,0.5)', PALE = 'rgba(120,125,128,0.12)';

const memo = new Map<number, P2[]>();
const { side, flat } = ground((t) => { const k = Math.round(t * 50); let r = memo.get(k); if (!r) memo.set(k, (r = outline(k / 50 + TAIL))); return r; });
/** a place given in one view, in every view that shows it: T, B and S the body's, U, D and G flat from above, below and the side, F and I the fins' outer and
 * inner faces, N a nacelle's round (along it, and round it from straight out over the top, in metres) */
function spots(view: string, s: Side, a: number, b: number): Spot[] {
  const at = (q: Spot[]): Spot[] => q.map((e) => ({ ...e, at: e.on === 'S' ? [e.at[0] + TAIL, e.at[1]] : [e.at[0], e.at[1] + TAIL] }));
  if (view === 'F' || view === 'G') return at([{ on: 'S', at: [a, b], k: 1 }]);
  if (view === 'I') return at([{ on: 'S', at: [a + FIN_SHEET.dz, b + FIN_SHEET.dy], k: 1 }]);
  if (view === 'U' || view === 'D') return at([{ on: view === 'U' ? 'T' : 'B', at: [a * s, b], k: 1 }]);
  if (view === 'S') return at(side(s, a, b));
  if (view === 'N') {
    const n = nacelle(a), t = b / n.r, c = Math.cos(t), q = Math.sin(t), [v, k] = share(c, q, 0), flatOne: Spot = { on: q > 0 ? 'T' : 'B', at: [(n.x + n.r * c) * s, a], k: v };
    return at(c > 0 ? [flatOne, { on: 'S', at: [a, n.y + n.r * q], k }] : [flatOne]);
  }
  const on = view === 'T' ? 'T' : 'B';
  return at(a < 0.03 ? [{ on, at: [a * s, b], k: 1 }] : flat(on, a * s, b));
}
const WING = ['U', 'D'] as const;
const across = (x0: number, x1: number, f: (x: number) => number, n = 24): P2[] => range(n + 1, (i): P2 => { const x = mix(x0, x1, i / n); return [x, f(x)]; });

/** the red outline on the inner wing: from the chine's end back beside the body, along the elevon, a little way forward beside the nacelle */
const WALK: P2[] = [[0.84, -14.95], [1.12, -14.92], [1.62, -14.05], [1.5, -12.5], [1.4, -11], [1.33, -9.5], [1.25, -8], [1.17, -6.5], [1.1, -5.1], [0.94, -4.0], [0.97, -3.66], [1.2, -3.39], [3.2, -3.88], [3.2, -6.45]];

/** the grooves along the wings' skin, which lets it grow in the heat: pairs of a dark and a pale hair line */
function grooves(C: Coat): void {
  const one = (x: number, t0: number, t1: number) => { if (t1 - t0 > 0.15) for (const s of both(0)) for (const v of WING) { C.line(v, s, [[x, t0], [x, t1]], 0.026, 'rgba(3,4,5,0.55)'); C.line(v, s, [[x + 0.024, t0], [x + 0.024, t1]], 0.014, 'rgba(112,116,118,0.15)'); } };
  for (let x = 1.45, i = 0; x < 3; x += 0.0837, i++) {
    const a = Math.max(-12.3, wingLe(x) + 1.5), edge = hinge(x) - 0.62 - (i % 6 < 3 ? 0 : 0.16);
    for (const [p, q] of [[a, -11.42], [Math.max(a, -11.3), -9.45], [-9.33, -6.62], [-6.5, edge]]) one(x, p, q);
  }
  for (let x = 5.5, i = 0; x < 6.9; x += 0.0837, i++) one(x, wingLe2(x) + 1.65, -4.5 - (i % 5 < 3 ? 0 : 0.14));
}

function joints(C: Coat): void {
  for (const s of both(0)) {
    // the nose comes off at a joint ahead of the cockpit; frames across the back; a joint along the foot of the hoods
    for (const [t, x] of [[-30.95, 0.44], [-28.26, 1.2], [-24.1, 1.7], [-22.5, 1.75], [-20.6, 1.75], [-18.7, 1.75], [-16.9, 1.75], [-15.0, 1.3], [-13.1, 1.3], [-11.2, 1.2], [-9.3, 1.1], [-7.4, 1.0], [-5.5, 0.9], [-3.75, 0.85]] as const) {
      C.line('T', s, across(0, x, () => t, 30), 0.011, SEAM);
      C.line('T', s, across(0, x, () => t + 0.014, 30), 0.005, PALE);
    }
    C.line('T', s, range(40, (i): P2 => { const t = mix(-28.2, -16.9, i / 39); return [chineX(t) * 0.56, t]; }), 0.008, THIN);
    C.line('T', s, [[0.3, -15], [0.3, -3.8]], 0.007, THIN);
    // the belly: the keel's pair of joints, the covers of the bays under the chines, the frames
    C.line('D', s, [[0.34, -27.4], [0.5, -24], [0.56, -16.9]], 0.009, SEAM);
    C.line('D', s, range(40, (i): P2 => { const t = mix(-27.4, -16.9, i / 39); return [chineX(t) * 0.86, t]; }), 0.009, SEAM);
    for (const t of [-30.95, -28.26, -27.4, -25.6, -23.8, -22.0, -20.2, -18.5, -16.9]) { C.line('B', s, across(0, chineX(t) * 0.97, () => t, 30), 0.01, SEAM); }
    for (const t of [-14.6, -12.4, -10.2, -8.0, -5.8]) C.line('B', s, across(0, 2.9, () => t, 30), 0.009, THIN);
    C.line('D', s, [[1.2, -14.8], [1.2, -3.3]], 0.008, THIN);
    // the doors of the gear. (No line along the middle)
    for (const p of [INNER, OUTER]) C.line('D', s, p.map(([x, z]): P2 => [Math.max(0.004, x), z - TAIL]), 0.012, SEAM, true);
    C.line('D', s, NOSE_DOOR.filter(([x]) => x > 0.01).map(([x, z]): P2 => [x, z - TAIL]), 0.012, SEAM);
    // --- the wings: along the hinges, behind the edges' wedges, the spars between the grooves
    for (const v of WING) {
      C.line(v, s, across(0.95, 3.1, (x) => hinge(x) - 0.03), 0.014, SEAM);
      C.line(v, s, across(ELEVON2[0], ELEVON2[1], (x) => hinge2(x) - 0.03), 0.014, SEAM);
      C.line(v, s, across(0.95, 3.1, (x) => hinge(x) - 0.24), 0.007, THIN);
      C.line(v, s, across(5.3, ELEVON2[1], (x) => hinge2(x) - 0.22), 0.007, THIN);
      for (const t of [-11.36, -9.39, -6.56]) C.line(v, s, [[1.35, t], [3, t]], 0.007, THIN);
      // the edges are built of wedges that soak up radar: a shallow saw's line
      const saw = (f: (x: number) => number, x0: number, x1: number, n: number, d0: number, d1: number): P2[] => range(n * 2 + 1, (i): P2 => { const x = mix(x0, x1, i / (2 * n)); return [x, f(x) + (i % 2 ? d1 : d0)]; });
      C.line(v, s, saw(wingLe, 1.95, 2.98, 7, 0.62, 1.05), 0.008, THIN);
      C.line(v, s, saw(wingLe2, 6.1, 7.9, 12, 0.5, 0.95), 0.008, THIN);
      C.line(v, s, saw(wingTe, 1.05, 2.6, 9, -0.2, -0.46), 0.008, THIN);
      C.line(v, s, saw(wingTe2, 5.55, 7.4, 10, -0.2, -0.46), 0.008, THIN);
      C.line(v, s, range(25, (i): P2 => { const t = mix(-28, -16, i / 24); return [chineX(t) - 0.05 - (i % 2) * 0.13, t]; }), 0.008, THIN);
      // GUESS: the elevons' ribs
      for (const x of [1.45, 2.05, 2.6]) C.line(v, s, [[x, hinge(x) + 0.05], [x + 0.05, wingTe(x) - 0.3]], 0.006, THIN);
      for (const x of [5.9, 6.5, 7.05]) C.line(v, s, [[x, hinge2(x) + 0.05], [x + 0.03, wingTe2(x) - 0.3]], 0.006, THIN);
    }
    // --- the nacelles: rings, and joints along them
    const ring = (t: number, a0 = -1.2, a1 = 3.6): P2[] => range(50, (i): P2 => [t, mix(a0, a1, i / 49) * nacelle(t).r]), along = (a: number, t0: number, t1: number): P2[] => range(20, (i): P2 => { const t = mix(t0, t1, i / 19); return [t, a * nacelle(t).r]; });
    for (const t of [-13.05, -12.12, -10.2, -8.3, -6.6, -5.47, -4.6]) C.line('N', s, ring(t), 0.01, SEAM);
    C.line('N', s, ring(-4.05), 0.008, THIN);
    for (const [a, t0, t1] of [[1.5, -13, -5.5], [0.32, -12.1, -5.5], [2.8, -12.1, -5.5], [-0.75, -13, -4.1]] as const) C.line('N', s, along(a, t0, t1), 0.008, THIN);
    // the plates' fittings behind the suck-in doors
    for (const a of [0.45, 0.82, 1.2, 2.41, 2.8]) for (const t of [-4.72, -5.53]) for (const d of [-0.03, 0, 0.03]) C.coat('#4a4c4d', 0.7, 0, (fill) => { const q = (i: number): P2 => [t + 0.011 * Math.cos((i / 4) * Math.PI), a * nacelle(t).r + d + 0.011 * Math.sin((i / 4) * Math.PI)]; fill('N', s, range(8, q)); });
    // --- the fins: the joint over the fixed foot, the wedges along the edges
    for (const f of ['F', 'I'] as const) {
      C.line(f, s, [[finLe(1.62), 1.62], [finTe(1.62), 1.62]], 0.014, SEAM);
      const n = 11, zig = (e: (y: number) => number, d0: number, d1: number): P2[] => range(n * 2 + 1, (i): P2 => { const y = mix(1.7, FIN.top - 0.1, i / (2 * n)); return [e(y) + (i % 2 ? d1 : d0), y]; });
      C.line(f, s, zig(finLe, 0.28, 0.55), 0.008, THIN);
      C.line(f, s, zig(finTe, -0.18, -0.4), 0.008, THIN);
      C.line(f, s, [[-5.18, 1.7], [-5.18, 2.85]], 0.006, PALE);
      for (const [z, y] of [[-5.25, 2.78], [-5.18, 2.78], [-5.18, 2.4], [-5.03, 2.4], [-4.87, 3.06], [-4.74, 3.06], [-4.0, 3.1], [-4.45, 1.8], [-5.42, 1.54], [-4.97, 1.55], [-4.71, 1.55], [-4.45, 1.55]]) C.coat('#7d8081', 0.75, 0, (fill) => fill(f, s, [[z - 0.012, y - 0.02], [z + 0.012, y - 0.02], [z + 0.012, y + 0.02], [z - 0.012, y + 0.02]]));
    }
  }
}

/** the coalition's mark in lines, for a black jet: a ring, the star (or the triangle) in it, a bar on each side */
const mark = (team: string, r: number) => (g: G, q: number): void => {
  const blue = team === 'blue', R = r * q, n = blue ? 8 : 3;
  g.strokeStyle = g.fillStyle = blue ? GREY : 'rgba(168,56,44,0.95)';
  g.lineWidth = 0.1 * R;
  g.lineJoin = 'miter';
  g.beginPath(); g.arc(0, 0, R * 0.95, 0, 7); g.stroke();
  g.beginPath();
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 - Math.PI / 2, k = R * (blue && i % 2 ? 0.27 : 0.78); if (i) g.lineTo(Math.cos(a) * k, Math.sin(a) * k); else g.moveTo(Math.cos(a) * k, Math.sin(a) * k); }
  g.closePath();
  g.fill();
  for (const m of [1, -1]) { g.beginPath(); g.moveTo(m * R * 0.97, -0.22 * R); g.lineTo(m * R * 1.9, -0.22 * R); g.lineTo(m * R * 1.9, 0.3 * R); g.lineTo(m * R * 0.97, 0.3 * R); g.stroke(); g.fillRect(Math.min(m * R * 1.08, m * R * 1.78), -0.02 * R, 0.7 * R, 0.12 * R); }
};

function marks(C: Coat, team: string): void {
  const no = team === 'blue' ? '17983' : '17991';
  const say = (view: string, s: Side, a: number, b: number, t: string, h: number, w: number, turn = 0, c = WHITE) => C.picture(view, s, a, b, w * 1.08 + 0.02, h * 1.8, turn, word(t, h, w, c));
  // --- the walkways' red outlines; "NO STEP" beside them
  C.coat(RED, 0.95, 0, (_fill, tape) => {
    for (const s of both(0)) {
      tape('U', s, WALK, 0.075, false);
      tape('U', s, [[5.37, -5.2], [5.37, -4.1]], 0.07, false);
    }
  });
  for (const s of both(0)) {
    for (const [x, t] of [[1.37, -12.75], [1.27, -11.5], [1.22, -10.2], [1.16, -9], [1.1, -7.6], [1.02, -6.1], [0.93, -4.95]]) say('U', s, x, t, 'NO STEP', 0.05, 0.32, s * 1.49, 'rgba(165,58,46,0.9)');
    for (const x of [1.6, 2.6]) say('U', s, x, hinge(x) + 0.16, 'NO STEP', 0.045, 0.26, -s * 0.27, 'rgba(165,58,46,0.8)');
    for (const x of [5.9, 6.9]) say('U', s, x, hinge2(x) + 0.16, 'NO STEP', 0.045, 0.26, -s * 0.07, 'rgba(165,58,46,0.8)');
    // --- along the spine
    say('S', s, -19.22, 0.945, 'U.S. AIR FORCE', 0.27, 2.95);
    C.picture('S', s, -15.53, 0.85, 1.12, 0.58, 0, mark(team, 0.262));
    say('F', s, -4.4, 2.68, no, 0.31, 1.2);
    C.picture('N', s, -10.9, 0.96, 0.78, 0.5, 0, word(no.slice(2), 0.34, 0.66, WHITE));
    // --- by the cockpits: the rescue box, the seat's warning, lines of small print
    C.picture('S', s, -26.52, 0.68, 0.74, 0.26, 0.05, (g, q) => {
      g.fillStyle = '#a8622a';
      g.fillRect(-0.34 * q, -0.095 * q, 0.68 * q, 0.19 * q);
      word('RESCUE', 0.072, 0.4, 'rgba(22,20,18,0.95)', 0.035)(g, q);
      for (const [t, y] of [['CANOPY JETTISON', -0.012], ['PUSH BUTTON TO OPEN DOOR', -0.041], ['PULL HANDLE OUT SIX FEET', -0.068]] as const) word(t, 0.018, 0.42, 'rgba(22,20,18,0.95)', y)(g, q);
    });
    C.picture('S', s, -25.83, 0.965, 0.34, 0.32, 0, (g, q) => {
      for (const [r, c] of [[0.13, 'rgba(198,200,196,0.95)'], [0.098, RED]] as const) { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + (i * 2 * Math.PI) / 3; if (i) g.lineTo(Math.cos(a) * r * q, Math.sin(a) * r * q); else g.moveTo(Math.cos(a) * r * q, Math.sin(a) * r * q); } g.closePath(); g.fill(); }
      word('DANGER', 0.017, 0.1, 'rgba(208,210,206,0.95)', 0.03)(g, q);
      word('EJECTION SEAT', 0.011, 0.1, 'rgba(208,210,206,0.95)', 0.008)(g, q);
    });
    C.picture('S', s, -26.2, 0.405, 0.16, 0.09, 0, (g, q) => { g.fillStyle = '#b59a2c'; g.beginPath(); g.ellipse(0, 0, 0.06 * q, 0.03 * q, 0, 0, 7); g.fill(); });
    for (const [t, y, n, w, h] of [[-26.55, 0.5, 3, 0.5, 0.02], [-25.05, 0.77, 3, 0.36, 0.02], [-24.35, 0.82, 2, 0.16, 0.018], [-22.35, 0.8, 4, 0.72, 0.026], [-21.5, 0.8, 3, 0.4, 0.026]] as const)
      C.picture('S', s, t, y, w + 0.06, n * h * 1.9 + 0.03, 0, (g, q) => { const T = ['THIS AIRCRAFT CONTAINS A SEAT', 'WITH AN EXPLOSIVE CHARGE', 'SEE MANUAL FOR INSTRUCTIONS', 'BEFORE TOWING OR SERVICING']; for (let i = 0; i < n; i++) word(T[i], h, w * (i % 2 ? 0.86 : 1), 'rgba(172,66,52,0.95)', (n / 2 - 0.5 - i) * h * 1.7)(g, q); });
  }
  // on the outer wings, across their front edge: the mark on the left one and under the right one, letters on the others
  C.picture('U', -1, 6.35, -4.95, 1.6, 0.85, -0.61, mark(team, 0.38));
  C.picture('D', 1, 6.35, -4.95, 1.6, 0.85, -0.61, mark(team, 0.38));
  say('U', 1, 6.16, -5.1, 'USAF', 0.42, 1.5, 0.7);
  say('D', -1, 6.16, -5.1, 'USAF', 0.42, 1.5, 0.7);
  // the refuelling door on the spine, outlined
  C.coat(RED, 0.9, 0, (_f, tape) => { for (const s of both(0)) { tape('T', s, [[0.002, -21.96], [0.22, -21.96], [0.22, -20.92], [0.002, -20.92]], 0.035, false); } });
  for (const s of both(0)) C.line('T', s, [[0.01, -21.9], [0.17, -21.9], [0.17, -20.98], [0.01, -20.98]], 0.01, SEAM);
}

export function liverySr71(team: string): Livery {
  const L = new Livery({ half: 8.6, z0: -21.4, len: 33, y0: -1.0, height: 4.64, deep: 33 }, 2048, 1536, 4096);
  const C = new Coat(L, spots), rnd = prng(71);
  // the fins' plates, the wings behind the hinges and the edges' wedges are of another stuff and have faded differently. GUESS: how much
  C.coat('#2c2e2e', 0.28, 0, (fill) => {
    for (const s of both(0)) for (const v of WING) {
      fill(v, s, fine([...across(0.6, 3.1, (x) => hinge(x), 10), ...across(3.1, 0.6, (x) => wingTe(x) + 0.06, 10)], true, 0.2));
      fill(v, s, fine([...across(5.1, 8.5, (x) => hinge2(x), 10), ...across(8.5, 5.1, (x) => wingTe2(x) + 0.06, 10)], true, 0.2));
    }
    for (const s of both(0)) for (const f of ['F', 'I'] as const) fill(f, s, [[finLe(1.62) - 0.05, 1.62], [finLe(FIN.top) - 0.05, FIN.top + 0.03], [finTe(FIN.top) + 0.05, FIN.top + 0.03], [finTe(1.62) + 0.05, 1.62]]);
  });
  grooves(C);
  joints(C);
  // the heat: the nacelles' rear ends have gone brown
  for (let i = 0; i < 16; i++) { const t0 = -6.2 + i * 0.155; C.coat('#3a3029', 0.03 + i * 0.011, 0, (fill) => { for (const s of both(0)) for (let a = -0.9; a < 3.5; a += 0.22) { const q = (t: number, d: number): P2 => [t, d * nacelle(t).r]; fill('N', s, fine([q(t0, a), q(t0 + 0.155, a), q(t0 + 0.155, a + 0.22), q(t0, a + 0.22)], true, 0.1)); } }); }
  // the back is rubbed and bleached in long streaks; fuel that seeps out of the joints runs back along the belly
  const streak = (g: G, a: P2, b: P2, w: number, k: number, c: string) => {
    const r = g.createLinearGradient(...a, ...b);
    r.addColorStop(0, `rgba(${c},0)`);
    r.addColorStop(0.25, `rgba(${c},${k})`);
    r.addColorStop(1, `rgba(${c},0)`);
    g.strokeStyle = r;
    g.lineWidth = w;
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
  };
  for (let i = 0; i < 240; i++) { const x = (rnd() - 0.5) * 15, z = -18 + rnd() * 26, l = 0.5 + rnd() * 2.4; streak(L.gt, L.T(x, z), L.T(x, z + l), (0.01 + rnd() * 0.06) * L.pt, 0.02 + rnd() * 0.05, '72,75,76'); }
  for (let i = 0; i < 160; i++) { const x = (rnd() - 0.5) * 6, z = -14 + rnd() * 20, l = 0.6 + rnd() * 2.2; streak(L.gb, L.B(x, z), L.B(x, z + l), (0.01 + rnd() * 0.05) * L.pb, 0.04 + rnd() * 0.08, rnd() < 0.5 ? '66,62,55' : '6,7,8'); }
  for (let i = 0; i < 150; i++) { const z = -20 + rnd() * 26, y = -0.3 + rnd() * 2, l = 0.4 + rnd() * 1.6; for (const g of [L.gs, L.gr]) streak(g, L.S(z, y), L.S(z + l, y - 0.02), (0.01 + rnd() * 0.04) * L.ps, 0.02 + rnd() * 0.04, '72,75,76'); }
  // (no soft clouds over it, as the others have: on black they end in rings)
  marks(C, team);
  return L;
}
