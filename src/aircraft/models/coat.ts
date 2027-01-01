// Paint laid on a jet's skin. The body's sides slope, so most of what is on them is seen from above (or below) and from the side at once, and
// the skin mixes the two pictures. Every line, patch and word is therefore laid on the skin first, and each view gets its own picture of it.
import { P2, Livery, stencil } from './kit';

export type G = CanvasRenderingContext2D;
export type Side = -1 | 1;
export type Sheet = 'T' | 'B' | 'S';
/** a place on one of the sheets: which sheet, where on it, and how much of it shows there (0 to 1) */
export interface Spot { on: Sheet; at: P2; k: number }
/** a place given in one view, in every view that shows it */
export type Spots = (view: string, s: Side, a: number, b: number) => Spot[];

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const range = <T>(n: number, f: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => f(i));

const E = 0.02;
/** the skin's heights and widths, from the outline of its right (or left) half at any place along it */
export function ground(ring: (z: number, left: boolean) => P2[]) {
  /** the skin's height over a place, its upper or its lower side */
  // (asked for hundreds of thousands of times: each outline's pieces are sorted once into centimetre wide columns)
  const columns = new WeakMap<P2[], number[][]>();
  const height = (x: number, z: number, top: boolean): number => {
    const r = ring(z, x < 0), ax = Math.abs(x);
    let cols = columns.get(r);
    if (!cols) {
      cols = [];
      for (let i = 0; i + 1 < r.length; i++) {
        const a = r[i][0], b = r[i + 1][0];
        if (a === b) continue;
        for (let c = Math.max(0, Math.floor(Math.min(a, b) * 100)), e = Math.floor(Math.max(a, b) * 100); c <= e; c++) (cols[c] ??= []).push(i);
      }
      columns.set(r, cols);
    }
    let best = top ? -Infinity : Infinity;
    for (const i of cols[Math.floor(ax * 100)] ?? []) {
      const p = r[i], q = r[i + 1];
      if ((p[0] - ax) * (q[0] - ax) > 0) continue;
      const y = mix(p[1], q[1], (ax - p[0]) / (q[0] - p[0]));
      if (top ? y > best : y < best) best = y;
    }
    return best;
  };
  /** how far out the skin is at a height */
  const reach = (y: number, z: number, left: boolean): number => {
    const r = ring(z, left);
    let best = -1;
    for (let i = 0; i + 1 < r.length; i++) {
      const [p, q] = [r[i], r[i + 1]];
      if ((p[1] - y) * (q[1] - y) > 0 || p[1] === q[1]) continue;
      best = Math.max(best, mix(p[0], q[0], (y - p[1]) / (q[1] - p[1])));
    }
    return best;
  };
  /** a place on the body's side, on the sheets that show it */
  const side = (s: Side, z: number, y: number): Spot[] => {
    const left = s < 0, x = reach(y, z, left), up = reach(y + E, z, left), lo = reach(y - E, z, left);
    if (x < 0 || up < 0 || lo < 0) return [{ on: 'S', at: [z, y], k: 1 }];
    const dy = (up - lo) / (2 * E), dz = (reach(y, z + E, left) - reach(y, z - E, left)) / (2 * E), [v, k] = share(1, -dy, -dz);
    return [{ on: 'S', at: [z, y], k }, { on: dy < 0 ? 'T' : 'B', at: [x * s, z], k: v }];
  };
  /** a place on its back or its belly */
  const flat = (on: 'T' | 'B', x: number, z: number): Spot[] => {
    const top = on === 'T', y = height(x, z, top), dx = (height(x + E, z, top) - height(x - E, z, top)) / (2 * E), dz = (height(x, z + E, top) - height(x, z - E, top)) / (2 * E);
    if (!Number.isFinite(y + dx + dz)) return [{ on, at: [x, z], k: 1 }];
    const [v, k] = share(-dx, 1, -dz);
    return [{ on, at: [x, z], k: v }, { on: 'S', at: [z, y], k }];
  };
  return { height, reach, side, flat };
}
/** the shares of the two sheets, by the skin's normal (as the skin's own shader mixes them) */
export const share = (nx: number, ny: number, nz: number): [number, number] => {
  const l = Math.hypot(nx, ny, nz), v = Math.abs(ny / l) ** 5, s = Math.abs(nx / l) ** 5 + 0.8 * Math.abs(nz / l) ** 5;
  return [v / (v + s), s / (v + s)];
};

export const pairs = (v: readonly number[]): P2[] => range(v.length / 2, (i) => [v[2 * i], v[2 * i + 1]]);
/** more points along a line, no two further apart than `d` */
export const fine = (p: P2[], close: boolean, d = 0.05): P2[] => p.flatMap((q, i): P2[] => {
  const r = p[(i + 1) % p.length];
  if (i === p.length - 1 && !close) return [q];
  const n = Math.max(1, Math.ceil(Math.hypot(r[0] - q[0], r[1] - q[1]) / d));
  return range(n, (k) => [mix(q[0], r[0], k / n), mix(q[1], r[1], k / n)]);
});
/** the line moved sideways by `d`, its corners kept sharp */
export const beside = (p: P2[], d: number, close: boolean): P2[] => p.map((q, i) => {
  const n = p.length, a = i || close ? p[(i + n - 1) % n] : null, b = i < n - 1 || close ? p[(i + 1) % n] : null;
  const dir = (u: P2, v: P2): P2 => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [(v[0] - u[0]) / l, (v[1] - u[1]) / l]; };
  const e = a ? dir(a, q) : dir(q, b!), f = b ? dir(q, b) : e, mx = -(e[1] + f[1]), my = e[0] + f[0], l2 = mx * mx + my * my, k = l2 < 0.35 ? 2 / Math.sqrt(Math.max(l2, 0.01)) / 1.2 : 2 / l2;
  return [q[0] + mx * k * d, q[1] + my * k * d];
});

export type Fill = (view: string, s: Side, ...outlines: P2[][]) => void;

/** the sheets of one jet, and what can be laid on them */
export class Coat {
  constructor(readonly L: Livery, readonly spots: Spots) {}
  ctx(on: Sheet, s: Side): G { return on === 'T' ? this.L.gt : on === 'B' ? this.L.gb : s < 0 ? this.L.gs : this.L.gr; }
  scale(on: Sheet): number { return on === 'T' ? this.L.pt : on === 'B' ? this.L.pb : this.L.ps; }
  px({ on, at }: Spot): P2 { return on === 'T' ? this.L.T(...at) : on === 'B' ? this.L.B(...at) : this.L.S(...at); }
  /** the pictures of a line on the sheets that show enough of it; where it steps from one part of the skin to another it is cut */
  runs(view: string, s: Side, p: P2[]): { on: Sheet; p: P2[] }[] {
    const out: { on: Sheet; p: P2[]; k: number; last: P2; i: number }[] = [], open = new Map<Sheet, (typeof out)[number]>();
    p.forEach(([a, b], i) => {
      for (const q of this.spots(view, s, a, b)) {
        let e = open.get(q.on);
        if (!e || e.i !== i - 1 || Math.hypot(q.at[0] - e.last[0], q.at[1] - e.last[1]) > 0.03 + 4 * Math.hypot(a - p[i - 1][0], b - p[i - 1][1])) {
          e = { on: q.on, p: [], k: 0, last: q.at, i };
          open.set(q.on, e);
          out.push(e);
        }
        e.p.push(this.px(q));
        e.k = Math.max(e.k, q.k);
        e.last = q.at;
        e.i = i;
      }
    });
    return out.filter((e) => e.k > 0.04 && e.p.length > 1);
  }
  /** the pictures of a closed outline, on the sheets that show all of it */
  views(view: string, s: Side, p: P2[]): { on: Sheet; p: P2[] }[] {
    return this.runs(view, s, [...p, p[0]]).filter((e) => e.p.length === p.length + 1);
  }
  /** fill outlines on every sheet: `lay` calls back with them, one even tone however many overlap; `rim` darkens the skin round their edge */
  coat(color: string, alpha: number, rim: number, lay: (fill: Fill, tape: (view: string, s: Side, p: P2[], w: number, close: boolean) => void) => void): void {
    // (what goes on each sheet is gathered first and drawn on a piece just large enough for it: most coats are a few small patches)
    type Page = { on: Sheet; s: Side; shapes: { ps: P2[][]; edge: boolean }[]; x0: number; y0: number; x1: number; y1: number };
    const pages = new Map<string, Page>();
    const fill: Fill = (view, s, ...outlines) => {
      const sets = outlines.map((o) => this.views(view, s, o));
      for (const on of ['T', 'B', 'S'] as const) {
        const ps = sets.map((v) => v.find((e) => e.on === on));
        if (ps.some((e) => !e)) continue;
        const key = on === 'S' ? `S${s}` : on;
        let g = pages.get(key);
        if (!g) pages.set(key, (g = { on, s, shapes: [], x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }));
        g.shapes.push({ ps: ps.map((e) => e!.p), edge: outlines.length === 1 }); // (edge: so that pieces side by side close up)
        for (const e of ps) for (const [x, y] of e!.p) { g.x0 = Math.min(g.x0, x); g.y0 = Math.min(g.y0, y); g.x1 = Math.max(g.x1, x); g.y1 = Math.max(g.y1, y); }
      }
    };
    // (a tape goes on in short pieces: each lies on the skin by itself)
    lay(fill, (view, s, p, w, close) => {
      const a = beside(p, w / 2, close), b = beside(p, -w / 2, close), n = p.length;
      for (let i = 0; i < (close ? n : n - 1); i++) {
        const j = (i + 1) % n, m = Math.max(1, Math.ceil(Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]) / 0.2));
        const at = (q: P2[], t: number): P2 => [mix(q[i][0], q[j][0], t), mix(q[i][1], q[j][1], t)];
        for (let k = 0; k < m; k++) fill(view, s, fine([at(a, k / m), at(a, (k + 1) / m), at(b, (k + 1) / m), at(b, k / m)], true));
      }
    });
    for (const o of pages.values()) {
      const g = this.ctx(o.on, o.s), M = 24;
      const x0 = Math.max(0, Math.floor(o.x0) - M), y0 = Math.max(0, Math.floor(o.y0) - M), w = Math.min(g.canvas.width, Math.ceil(o.x1) + M) - x0, h = Math.min(g.canvas.height, Math.ceil(o.y1) + M) - y0;
      if (!(w > 0 && h > 0)) continue;
      const piece = (): G => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d')!; };
      const m = piece();
      m.fillStyle = m.strokeStyle = color;
      m.translate(-x0, -y0);
      for (const { ps, edge } of o.shapes) {
        m.beginPath();
        for (const p of ps) { p.forEach((q, i) => (i ? m.lineTo(...q) : m.moveTo(...q))); m.closePath(); }
        m.fill('evenodd');
        if (edge) m.stroke();
      }
      if (rim) {
        const e = piece();
        for (const [x, y] of [[1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3]]) e.drawImage(m.canvas, x, y);
        e.globalCompositeOperation = 'destination-out';
        e.drawImage(m.canvas, 0, 0);
        e.globalCompositeOperation = 'source-in';
        e.fillStyle = '#15171a';
        e.fillRect(0, 0, w, h);
        g.globalAlpha = rim;
        g.drawImage(e.canvas, x0, y0);
      }
      g.globalAlpha = alpha;
      g.drawImage(m.canvas, x0, y0);
      g.globalAlpha = 1;
    }
  }
  line(view: string, s: Side, p: P2[], w: number, color: string, close = false): void {
    for (const e of this.runs(view, s, fine(close ? [...p, p[0]] : p, false))) {
      const g = this.ctx(e.on, s);
      g.strokeStyle = color;
      g.lineWidth = w * this.scale(e.on);
      g.lineJoin = 'round';
      g.beginPath();
      e.p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
      g.stroke();
    }
  }
  /** a row of rivets' heads along a line */
  rivets(view: string, s: Side, p: P2[], close = false, gap = 0.044): void {
    const n = p.length;
    for (let i = 0; i < (close ? n : n - 1); i++) {
      const a = p[i], b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(l / gap));
      for (let k = 0; k < m; k++) for (const q of this.spots(view, s, mix(a[0], b[0], (k + 0.5) / m), mix(a[1], b[1], (k + 0.5) / m))) {
        if (q.k < 0.2) continue;
        const g = this.ctx(q.on, s), [x, y] = this.px(q), r = 0.0062 * this.scale(q.on);
        g.fillStyle = 'rgba(176,184,188,0.12)';
        g.beginPath(); g.arc(x, y, r * 1.9, 0, 7); g.fill();
        g.fillStyle = 'rgba(12,14,16,0.5)';
        g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      }
    }
  }
  /** a picture `w` by `h` metres round a place, its first direction turned by `turn` from the view's own; drawn in pixels, `q` to the metre */
  picture(view: string, s: Side, a: number, b: number, w: number, h: number, turn: number, draw: (g: G, q: number) => void): void {
    const side = view === 'S' || view === 'F' || view === 'G' || view === 'N', q = 560, c = document.createElement('canvas');
    c.width = Math.ceil(w * q);
    c.height = Math.ceil(h * q);
    const p = c.getContext('2d')!;
    p.translate(c.width / 2, c.height / 2);
    draw(p, q);
    // (the picture's right and its up, in the view's metres; the right side is read with the nose to the right)
    const m = side ? s : 1, co = Math.cos(turn), si = Math.sin(turn);
    const at = (u: number, v: number): [number, number] => side ? [a - (u * co + v * si) * m, b + (-u * si + v * co)] : view === 'T' || view === 'U' ? [a * s + (u * co + v * si), b + (u * si - v * co)] : [a * s - (u * co + v * si), b + (u * si - v * co)];
    const N = Math.max(1, Math.round(w / 0.05)), M = Math.max(1, Math.round(h / 0.05));
    const spot = (u: number, v: number): Spot[] => { const [x, y] = at(u, v); return side ? this.spots(view, s, x, y) : this.spots(view, (x < 0 ? -1 : 1) as Side, Math.abs(x), y); };
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const u0 = -w / 2 + (w * i) / N, v0 = h / 2 - (h * j) / M, du = w / N, dv = h / M, o = spot(u0, v0), r = spot(u0 + du, v0), d = spot(u0, v0 - dv);
      for (const e of o) {
        const f = r.find((k) => k.on === e.on), t = d.find((k) => k.on === e.on);
        if (!f || !t || Math.max(e.k, f.k, t.k) < 0.04) continue;
        // (not where the skin falls away: the picture would smear across it)
        if (Math.max(Math.hypot(f.at[0] - e.at[0], f.at[1] - e.at[1]), Math.hypot(t.at[0] - e.at[0], t.at[1] - e.at[1])) > 0.2) continue;
        const g = this.ctx(e.on, s), [x0, y0] = this.px(e), [x1, y1] = this.px(f), [x2, y2] = this.px(t), W = c.width / N, H = c.height / M;
        g.save();
        g.setTransform((x1 - x0) / W, (y1 - y0) / W, (x2 - x0) / H, (y2 - y0) / H, x0, y0);
        g.imageSmoothingQuality = 'high';
        g.drawImage(c, i * W, j * H, W, H, 0, 0, W, H);
        g.restore();
      }
    }
  }
}

export const both = (side: number): Side[] => (side ? [side as Side] : [-1, 1]);
export const PALE = 'rgba(178,187,194,0.82)', FADED = 'rgba(170,179,186,0.6)', INK = 'rgba(30,33,37,0.92)';

/** letters `h` metres high and `w` wide */
export const word = (t: string, h: number, w: number, color = PALE, y = 0, x = 0) => (g: G, q: number): void => {
  g.save();
  g.translate(x * q, -y * q);
  g.font = `bold ${h * 1.38 * q}px "Arial Narrow", Arial, sans-serif`;
  g.scale((w * q) / g.measureText(t).width, 1);
  stencil(g, t, 0, h * 0.05 * q, h * 1.38 * q, color);
  g.restore();
};

/** the triangle that warns of the seat or the intake: words on it, and DANGER along each side; it points down */
export const danger = (lines: [string, string], r: number) => (g: G, q: number): void => {
  const t = 0.62 * r;
  g.fillStyle = PALE;
  g.beginPath();
  g.moveTo(-r * q, -t * q);
  g.lineTo(r * q, -t * q);
  g.lineTo(0, (r * 1.55 - t) * q);
  g.closePath();
  g.fill();
  word(lines[0], r * 0.26, r * 1.15, INK, t - r * 0.28)(g, q);
  word(lines[1], r * 0.26, r * 0.66, INK, t - r * 0.62)(g, q);
  word('DANGER', r * 0.24, r * 1.2, FADED, t + r * 0.22)(g, q);
  for (const s of [-1, 1]) {
    g.save();
    g.translate(s * r * 0.68 * q, (r * 0.32 - t + r * 0.5) * q);
    g.rotate(-s * Math.atan2(1.55, 1));
    word('DANGER', r * 0.24, r * 1.2, FADED)(g, q);
    g.restore();
  }
};

/** a fitting for tying the jet down or lifting it, in its box */
export const fitting = (g: G, q: number): void => {
  g.strokeStyle = PALE;
  g.lineWidth = 0.007 * q;
  g.strokeRect(-0.05 * q, -0.06 * q, 0.1 * q, 0.12 * q);
  g.fillStyle = INK;
  g.beginPath(); g.arc(0, 0, 0.019 * q, 0, 7); g.fill();
  g.strokeStyle = FADED;
  g.beginPath(); g.arc(0, 0, 0.012 * q, 0, 7); g.stroke();
  for (const y of [0.041, -0.041]) word('TIE DOWN', 0.011, 0.056, FADED, y)(g, q);
};

/** a latch's head with a half-round white mark beside it */
export const latch = (turn: number) => (g: G, q: number): void => {
  g.strokeStyle = PALE;
  g.lineWidth = 0.0065 * q;
  g.beginPath(); g.arc(0, 0, 0.0155 * q, turn - 1.7, turn + 1.7); g.stroke();
  g.fillStyle = 'rgba(14,16,18,0.85)';
  g.beginPath(); g.arc(0, 0, 0.0085 * q, 0, 7); g.fill();
};
