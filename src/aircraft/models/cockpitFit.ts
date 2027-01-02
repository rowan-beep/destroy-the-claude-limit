// The small fittings of every cockpit, as shapes: switch plates with real switches, knobs, lights, gauges and breakers,
// gloved hands, hoses, belts, wiring. What each jet has where is written down in cockpitPlates.ts; cockpit.ts puts it together.
//
// All plates of a jet share one picture (the atlas): paint, legends, scales, the faces of buttons and dials. Every shape
// that stands on a plate either has a plain material or takes its picture from the spot of the plate it stands on.

import * as THREE from 'three';
import { roundBox } from './kit';

/** the plain materials a fitting may ask for, by name */
export type Mat = 'dark' | 'metal' | 'white' | 'rubber' | 'red' | 'yellow' | 'atlas' | 'stripe' | 'suit' | 'glove' | 'strap' | 'brass' | 'tub' | 'seat' | 'green' | 'pad';
export type Put = (g: THREE.BufferGeometry, m: Mat) => void;
type V3 = THREE.Vector3;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A tube through points. */
export function tube(pts: V3[], r: number, sides = 8, per = 5): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), (pts.length - 1) * per, r, sides, false);
}

/** A ribbed hose through points: the rings of its wire show. */
export function hose(pts: V3[], r: number, pitch = 0.009): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(pts), n = Math.max(6, Math.round(c.getLength() / pitch)) * 2, g = new THREE.TubeGeometry(c, n, r, 8, false);
  const p = g.attributes.position, q = new THREE.Vector3(), at = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    c.getPointAt(i / n, at);
    for (let j = 0; j <= 8; j++) { const k = i * 9 + j; q.fromBufferAttribute(p, k).sub(at).multiplyScalar(i % 2 ? 1 : 0.84).add(at); p.setXYZ(k, q.x, q.y, q.z); }
  }
  g.computeVertexNormals();
  return g;
}

/** A flat strap through points, `w` wide across `side`. */
export function strap(pts: V3[], w: number, side: V3, th = 0.004): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(pts), n = (pts.length - 1) * 5, pos: number[] = [], ix: number[] = [], s = side.clone().normalize();
  for (let i = 0; i <= n; i++) {
    const p = c.getPoint(i / n), t = c.getTangent(i / n), o = s.clone().cross(t).normalize().multiplyScalar(th / 2);
    for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { const q = p.clone().addScaledVector(s, (a * w) / 2).addScaledVector(o, b); pos.push(q.x, q.y, q.z); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const a = i * 4 + j, b = i * 4 + ((j + 1) % 4); ix.push(a, b, a + 4, b, b + 4, a + 4); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(ix);
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  return f;
}

/** A buckle: a metal frame with a bar. */
export function buckle(w: number, h: number): THREE.BufferGeometry[] {
  const t = 0.006;
  return [[0, h / 2, w, t], [0, -h / 2, w, t], [w / 2, 0, t, h], [-w / 2, 0, t, h], [0, 0, w, t * 0.8]].map(([x, y, a, b]) => new THREE.BoxGeometry(a, b, 0.006).translate(x, y, 0));
}

// ---------------------------------------------------------------------------
// switch plates
// ---------------------------------------------------------------------------

/** A plate's place in space: its top left corner, the way across, the way down, and out of it. */
export interface Frame { o: V3; u: V3; v: V3; n: V3 }

/** The picture all plates of one cockpit share: pixels a metre, and where the next strip goes. */
export class Atlas {
  readonly canvas = document.createElement('canvas');
  readonly g: CanvasRenderingContext2D;
  private x = 0;
  /** the picture's columns: where, how wide, filled down to */
  private cols: { x: number; w: number; y: number }[] = [];
  constructor(readonly size = 2048, readonly ppm = 2350, private base = 0x2c3034, private ink = '#e9e7de', readonly ru = false) {
    this.canvas.width = this.canvas.height = size;
    this.g = this.canvas.getContext('2d')!;
  }
  /** room for a strip `w` by `h` m, stood on its end if `turn`; gives the way from metres on the strip to picture (0..1) */
  strip(w: number, h: number, turn: boolean): (a: number, b: number) => [number, number] {
    const P = this.ppm, S = this.size, wide = Math.ceil((turn ? h : w) * P) + 6, high = Math.ceil((turn ? w : h) * P) + 6;
    // (under a shorter strip if it fits there, or in a new column)
    let c = this.cols.filter((q) => q.w >= wide && q.y + high <= S).sort((q, r) => q.w - r.w)[0];
    if (!c) { c = { x: this.x, w: wide, y: 0 }; this.cols.push(c); this.x += wide; }
    const x0 = c.x + 3, y0 = c.y + 3;
    c.y += high;
    if (turn) this.g.setTransform(0, 1, -1, 0, x0 + h * P, y0); else this.g.setTransform(1, 0, 0, 1, x0, y0);
    return (a, b) => (turn ? [(x0 + (h - b) * P) / S, 1 - (y0 + a * P) / S] : [(x0 + a * P) / S, 1 - (y0 + b * P) / S]);
  }
  get used(): number { return this.x; }
  color(k: number, c = this.base): string {
    const q = new THREE.Color(c).multiplyScalar(k);
    return `#${q.getHexString()}`;
  }
  text(s: string, x: number, y: number, mm: number, max: number, color = this.ink, bold = true): void {
    const g = this.g, P = this.ppm;
    g.fillStyle = color;
    // (a third larger than on the real plates, to be read from the seat on a screen)
    g.font = `${bold ? 'bold ' : ''}${Math.round((mm / 1000) * P * 1.85)}px Arial, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s, x * P, y * P, max * P);
  }
  rect(x: number, y: number, w: number, h: number, c: string, line?: string, lw = 2): void {
    const g = this.g, P = this.ppm;
    g.fillStyle = c;
    g.fillRect(x * P, y * P, w * P, h * P);
    if (line) { g.strokeStyle = line; g.lineWidth = lw; g.strokeRect(x * P + lw / 2, y * P + lw / 2, w * P - lw, h * P - lw); }
  }
  ring(x: number, y: number, r0: number, r1: number, a0: number, a1: number, n: number, c: string, lw = 2): void {
    const g = this.g, P = this.ppm;
    g.strokeStyle = c;
    g.lineWidth = lw;
    g.beginPath();
    for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / (n - 1), s = Math.sin(a), k = -Math.cos(a); g.moveTo((x + s * r0) * P, (y + k * r0) * P); g.lineTo((x + s * r1) * P, (y + k * r1) * P); }
    g.stroke();
  }
  disc(x: number, y: number, r: number, c: string): void {
    const g = this.g, P = this.ppm;
    g.fillStyle = c;
    g.beginPath();
    g.arc(x * P, y * P, r * P, 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * One plate as written in cockpitPlates.ts: `TITLE|LEGEND:kind LEGEND:kind;next row`. `_` in a legend is a space. Kinds:
 * t toggle, g toggle under a red guard, y under a yellow striped one, r rotary switch, k small knob, K big knob, b lit
 * button (bR red, bG green, bA amber), l lamp (lR, lG, lA), L lever, w thumbwheel, d window with figures, i round gauge,
 * p keypad, c jack, C6 six circuit breakers, h striped pull handle, v air outlet.
 */
export interface Item { label: string; kind: string; arg: string }
export function readPlate(s: string): { title: string; rows: Item[][] } {
  const [title, body = ''] = s.split('|');
  const rows = body.split(';').map((r) => r.trim().split(/\s+/).filter(Boolean).map((w): Item => {
    const k = w.lastIndexOf(':'), q = w.slice(k + 1);
    return { label: w.slice(0, k).replace(/_/g, ' '), kind: q[0], arg: q.slice(1) };
  })).filter((r) => r.length);
  return { title, rows };
}

const ROW = 0.043, HEAD = 0.0135, GAP = 0.0035;
/** how long a plate is, from its title to its foot */
export const plateLength = (s: string): number => { const { rows } = readPlate(s); return HEAD + rows.reduce((a, r) => a + (r.some((i) => i.kind === 'i' || i.kind === 'p') ? ROW * 1.35 : ROW), 0) + GAP; };

const LAMP: Record<string, [string, Mat]> = { R: ['#7a1c16', 'red'], G: ['#1f5a34', 'green'], A: ['#8a6318', 'yellow'] };

/**
 * A strip `w` by `h` m at `F`, filled with plates one below the other (`down`) or side by side. Shapes go to `put`.
 * Returns how many controls stand on it.
 */
export function plateStrip(A: Atlas, F: Frame, w: number, h: number, plates: string[], put: Put, down: boolean, seed = 1): number {
  const uv = A.strip(w, h, w > h);
  let n = 0;
  const rnd = () => { const s = Math.sin(seed * 91.7 + ++n * 12.9898) * 43758.5453; return s - Math.floor(s); };
  const world = (a: number, b: number, c = 0) => F.o.clone().addScaledVector(F.u, a).addScaledVector(F.v, b).addScaledVector(F.n, c);
  const basis = new THREE.Matrix4().makeBasis(F.u, F.v.clone().negate(), F.n);
  /** a shape made lying on the plate (x across, y up the plate, z out of it), its middle at (a, b) */
  const stand = (g: THREE.BufferGeometry, a: number, b: number, m: Mat) => {
    const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position;
    if (m === 'atlas') { const t = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) t.set(uv(a + p.getX(i), b - p.getY(i)), i * 2); q.setAttribute('uv', new THREE.BufferAttribute(t, 2)); }
    const o = world(a, b);
    put(q.applyMatrix4(basis).translate(o.x, o.y, o.z), m);
  };
  const cyl = (r0: number, r1: number, l: number, s: number, z = 0) => new THREE.CylinderGeometry(r0, r1, l, s).rotateX(Math.PI / 2).translate(0, 0, z + l / 2);
  // the strip itself, dark between the plates
  A.rect(0, 0, w, h, A.color(0.42));
  stand(new THREE.PlaneGeometry(w, h), w / 2, h / 2, 'atlas');
  let count = 0;
  const INK = '#e9e7de';
  const plate = (x0: number, y0: number, pw: number, ph: number, s: string) => {
    const { title, rows } = readPlate(s), T = 0.0022;
    A.rect(x0, y0, pw, ph, A.color(0.94 + rnd() * 0.12), A.color(0.5), 3);
    // worn edges, scuffs where hands go
    for (let i = 0; i < 7; i++) A.rect(x0 + rnd() * (pw - 0.012), y0 + rnd() * (ph - 0.004), 0.002 + rnd() * 0.01, 0.0004 + rnd() * 0.0006, `rgba(255,255,255,${(0.04 + rnd() * 0.08).toFixed(3)})`);
    stand(new THREE.BoxGeometry(pw - 0.0012, ph - 0.0012, T).translate(0, 0, T / 2), x0 + pw / 2, y0 + ph / 2, 'atlas');
    const lift = (g: THREE.BufferGeometry) => g.translate(0, 0, T);
    // quarter-turn fasteners
    for (const [fx, fy] of [[0.006, 0.006], [pw - 0.006, 0.006], [0.006, ph - 0.006], [pw - 0.006, ph - 0.006]]) {
      stand(lift(cyl(0.0024, 0.0026, 0.0011, 8)), x0 + fx, y0 + fy, 'metal');
      stand(lift(new THREE.BoxGeometry(0.0035, 0.0006, 0.0003).rotateZ(rnd() * 3).translate(0, 0, 0.0012)), x0 + fx, y0 + fy, 'dark');
    }
    if (title) {
      A.text(title, x0 + pw / 2, y0 + 0.0068, 3.1, pw - 0.028);
      A.rect(x0 + 0.012, y0 + 0.0108, pw - 0.024, 0.0004, 'rgba(233,231,222,0.55)');
    }
    const need = rows.map((r) => (r.some((i) => i.kind === 'i' || i.kind === 'p') ? 1.35 : 1)), sum = need.reduce((a, b) => a + b, 0) || 1, room = ph - (title ? HEAD : 0.006) - GAP;
    let y = y0 + (title ? HEAD : 0.006);
    rows.forEach((r, ri) => {
      const RH = (room * need[ri]) / sum, CW = (pw - 0.012) / r.length;
      // (where there is room the controls and their lettering are larger; a thin line between the groups)
      const q0 = Math.min(1.4, Math.max(1, Math.min(CW / 0.034, RH / (need[ri] > 1 ? ROW * 1.35 : ROW)))), rh = RH / q0, cw = CW / q0;
      if (ri) A.rect(x0 + 0.01, y, pw - 0.02, 0.0005, 'rgba(233,231,222,0.35)');
      r.forEach((it, i) => {
        count++;
        const x = x0 + 0.006 + CW * (i + 0.5), c = y + RH / 2 + 0.0025 * q0, on = (g: THREE.BufferGeometry, a: number, b: number, m: Mat) => stand(g.scale(q0, q0, q0).translate(0, 0, T * (1 - q0)), x + (a - x) * q0, c + (b - c) * q0, m);
        A.g.save();
        A.g.translate(x * A.ppm, c * A.ppm);
        A.g.scale(q0, q0);
        A.g.translate(-x * A.ppm, -c * A.ppm);
        const big = Math.min(cw * 0.46, rh * 0.36), lab = (dy: number, mm = 2.5) => A.text(it.label, x, c - dy, mm, cw - 0.003);
        const arg = it.arg;
        if (it.kind === 't' || it.kind === 'g' || it.kind === 'y') {
          lab(0.0165);
          const [a, b] = A.ru ? ['ВКЛ', 'ОТКЛ'] : arg === 'a' ? ['AUTO', 'MAN'] : ['ON', 'OFF'];
          if (it.kind === 't') A.text(a, x + 0.0105, c - 0.0065, 1.7, 0.012, INK, false);
          A.text(b, x + (it.kind === 't' ? 0.0105 : 0), c + (it.kind === 't' ? 0.0065 : 0.0165), 1.7, 0.014, INK, false);
          on(lift(cyl(0.0052, 0.0054, 0.0024, 6)), x, c, 'metal');
          on(lift(cyl(0.0036, 0.0036, 0.005, 8)), x, c, 'metal');
          const up = rnd() < 0.62 ? 1 : -1;
          if (it.kind === 't') {
            on(lift(new THREE.CylinderGeometry(0.0026, 0.0016, 0.015, 7).translate(0, 0.0075, 0).rotateX(Math.PI / 2 - up * 0.42).translate(0, 0, 0.004)), x, c, 'metal');
            on(lift(new THREE.SphereGeometry(0.0027, 7, 5).translate(0, up * 0.0061, 0.0178)), x, c, 'metal');
          } else {
            // the guard: a bent cover hinged at its upper edge
            const col: Mat = it.kind === 'g' ? 'red' : 'yellow';
            for (const sx of [-1, 1]) on(lift(new THREE.BoxGeometry(0.0012, 0.023, 0.011).translate(sx * 0.0068, 0, 0.0055)), x, c, col);
            on(lift(new THREE.BoxGeometry(0.0148, 0.0236, 0.0012).rotateX(-0.12).translate(0, 0, 0.0122)), x, c, col);
            on(lift(new THREE.BoxGeometry(0.0148, 0.0012, 0.0102).translate(0, -0.0116, 0.0052)), x, c, col);
            on(lift(new THREE.CylinderGeometry(0.0013, 0.0013, 0.017, 6).rotateZ(Math.PI / 2).translate(0, 0.0118, 0.002)), x, c, 'metal');
          }
        } else if (it.kind === 'r' || it.kind === 'k' || it.kind === 'K') {
          const R = it.kind === 'k' ? Math.min(0.0068, big * 0.62) : it.kind === 'r' ? Math.min(0.0092, big * 0.72) : Math.min(0.0125, big * 0.82), H = it.kind === 'k' ? 0.011 : 0.0135, a = -2 + rnd() * 4;
          lab(R + 0.0085);
          const N = it.kind === 'r' ? 5 : 9;
          A.ring(x, c + 0.002, R + 0.0016, R + (it.kind === 'r' ? 0.0042 : 0.0032), -2.2, 2.2, N, INK, 2);
          on(lift(cyl(R * 1.06, R * 1.16, 0.0024, 18)), x, c + 0.002, 'dark');
          // a fluted barrel, a pointer on its top
          const b = new THREE.CylinderGeometry(R * 0.86, R * 0.96, H, 24), p = b.attributes.position;
          for (let j = 0; j < p.count; j++) { const e = Math.hypot(p.getX(j), p.getZ(j)); if (e > R * 0.5) { const k = Math.round(Math.atan2(p.getZ(j), p.getX(j)) / (Math.PI / 12)) % 2 ? 0.92 : 1; p.setX(j, p.getX(j) * k); p.setZ(j, p.getZ(j) * k); } }
          b.computeVertexNormals();
          on(lift(b.rotateX(Math.PI / 2).translate(0, 0, H / 2 + 0.002)), x, c + 0.002, 'dark');
          if (it.kind === 'r') on(lift(new THREE.BoxGeometry(R * 0.5, R * 1.9, 0.0045).translate(0, 0, H + 0.0035).rotateZ(-a)), x, c + 0.002, 'dark');
          on(lift(new THREE.BoxGeometry(0.0012, R * 0.72, 0.0005).translate(0, R * 0.5, H + (it.kind === 'r' ? 0.006 : 0.0023)).rotateZ(-a)), x, c + 0.002, 'white');
        } else if (it.kind === 'b') {
          const s = Math.min(0.0195, cw * 0.84), q = Math.min(0.0165, rh * 0.5), lit = LAMP[arg];
          A.rect(x - s / 2, c - q / 2, s, q, lit ? lit[0] : '#191b1d', '#070708', 3);
          A.text(it.label, x, c, 2.3, s - 0.003, lit ? '#fff3cf' : INK);
          on(lift(new THREE.BoxGeometry(s + 0.0028, q + 0.0028, 0.003).translate(0, 0, 0.0015)), x, c, 'dark');
          on(lift(roundBox(s, q, 0.006, 0.0012, 1).translate(0, 0, 0.005)), x, c, 'atlas');
        } else if (it.kind === 'l') {
          lab(0.0105);
          on(lift(cyl(0.005, 0.0054, 0.003, 12)), x, c + 0.002, 'metal');
          on(lift(new THREE.SphereGeometry(0.0038, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 0, 0.003)), x, c + 0.002, (LAMP[arg] ?? LAMP.G)[1]);
        } else if (it.kind === 'L') {
          lab(0.0165);
          A.rect(x - 0.0022, c - 0.012, 0.0044, 0.026, '#050506', A.color(0.6), 2);
          const e = (rnd() - 0.5) * 0.014, col: Mat = (LAMP[arg] ?? ['', 'white'])[1] as Mat;
          on(lift(new THREE.BoxGeometry(0.0026, 0.005, 0.014).translate(0, e, 0.007)), x, c + 0.001, 'metal');
          on(lift(roundBox(0.0105, 0.0125, 0.0075, 0.002, 1).translate(0, e, 0.0165)), x, c + 0.001, col);
        } else if (it.kind === 'w') {
          lab(0.0135);
          on(lift(new THREE.BoxGeometry(0.0115, 0.0195, 0.0022).translate(0, 0, 0.0011)), x, c + 0.001, 'dark');
          const t = new THREE.CylinderGeometry(0.0092, 0.0092, 0.0062, 22, 1).rotateZ(Math.PI / 2);
          on(lift(t.translate(0, 0, -0.0015)), x, c + 0.001, 'rubber');
          for (let j = -3; j <= 3; j++) on(lift(new THREE.BoxGeometry(0.0064, 0.0007, 0.0008).translate(0, 0, 0.0092).rotateX(j * 0.3).translate(0, 0, -0.0015)), x, c + 0.001, 'metal');
        } else if (it.kind === 'd') {
          const s = cw * 0.8, q = 0.0125;
          lab(0.0118);
          A.rect(x - s / 2, c - q / 2 + 0.002, s, q, '#07120a', '#000000', 3);
          A.text(arg || '243.00', x, c + 0.0022, 5.2, s - 0.005, '#8dff9a');
          on(lift(new THREE.BoxGeometry(s + 0.003, q + 0.003, 0.0022).translate(0, 0, 0.0011)), x, c + 0.002, 'dark');
          on(lift(new THREE.PlaneGeometry(s, q).translate(0, 0, 0.0024)), x, c + 0.002, 'atlas');
        } else if (it.kind === 'i') {
          const R = Math.min(cw * 0.42, rh * 0.38, 0.024), a = -1.6 + rnd() * 2.6;
          A.disc(x, c, R, '#08090a');
          A.ring(x, c, R * 0.7, R * 0.93, -2.3, 2.3, 11, INK, 3);
          A.ring(x, c, R * 0.82, R * 0.93, -2.3, 2.3, 51, INK, 1.5);
          A.text(it.label, x, c + R * 0.42, Math.min(2.6, R * 130), R * 1.25);
          on(lift(cyl(R, R, 0.0008, 28)), x, c, 'atlas');
          on(lift(new THREE.TorusGeometry(R + 0.0006, 0.0022, 7, 28).translate(0, 0, 0.0018)), x, c, 'dark');
          on(lift(new THREE.BoxGeometry(0.0011, R * 0.98, 0.0005).translate(0, R * 0.3, 0.0016).rotateZ(-a)), x, c, 'white');
          on(lift(cyl(0.0024, 0.0024, 0.0018, 10, 0.0005)), x, c, 'dark');
        } else if (it.kind === 'p') {
          const s = Math.min(0.0115, (cw - 0.006) / 3.6, rh / 5);
          '123456789C0E'.split('').forEach((k, j) => {
            const px = x + ((j % 3) - 1) * s * 1.18, py = c + (Math.floor(j / 3) - 1.5) * s * 1.18;
            A.rect(px - s / 2, py - s / 2, s, s, '#1d1f21', '#050505', 2);
            A.text(k, px, py, s * 420, s);
            on(lift(roundBox(s * 0.94, s * 0.94, 0.0045, 0.001, 1).translate(0, 0, 0.0022)), px, py, 'atlas');
          });
        } else if (it.kind === 'c') {
          lab(0.0145);
          on(lift(cyl(0.0088, 0.0092, 0.005, 16)), x, c + 0.002, 'metal');
          A.disc(x, c + 0.002, 0.007, '#050505');
          on(lift(cyl(0.0068, 0.0068, 0.0052, 14)), x, c + 0.002, 'rubber');
          for (let j = 0; j < 5; j++) on(lift(cyl(0.0008, 0.0008, 0.006, 5).translate(Math.cos(j * 1.257) * 0.004, Math.sin(j * 1.257) * 0.004, 0)), x, c + 0.002, 'brass');
        } else if (it.kind === 'C') {
          const k = Number(arg) || 6, step = (cw - 0.004) / k;
          lab(0.0118, 2.1);
          for (let j = 0; j < k; j++) {
            const px = x + (j - (k - 1) / 2) * step, a = ['5', '10', '15', '7½'][(j * 7 + ri) % 4];
            on(lift(cyl(Math.min(0.0046, step * 0.4), Math.min(0.0048, step * 0.42), 0.002, 10)), px, c + 0.001, 'metal');
            on(lift(cyl(Math.min(0.0031, step * 0.27), Math.min(0.0031, step * 0.27), rnd() < 0.06 ? 0.0115 : 0.0072, 10)), px, c + 0.001, 'dark');
            A.text(a, px, c + 0.0105, 1.7, step, INK, false);
          }
        } else if (it.kind === 'h') {
          lab(0.0165);
          on(lift(cyl(0.0035, 0.0035, 0.016, 8)), x, c + 0.002, 'metal');
          on(lift(new THREE.CapsuleGeometry(0.0062, Math.min(0.026, cw * 0.55), 4, 10).rotateZ(Math.PI / 2).translate(0, 0, 0.019)), x, c + 0.002, arg === 'R' ? 'red' : 'stripe');
        } else if (it.kind === 'v') {
          const R = Math.min(0.0165, big);
          on(lift(new THREE.TorusGeometry(R, 0.003, 8, 22).translate(0, 0, 0.003)), x, c, 'dark');
          on(lift(new THREE.SphereGeometry(R * 0.93, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1).rotateX(Math.PI / 2)), x, c, 'rubber');
          for (let j = -2; j <= 2; j++) on(lift(new THREE.BoxGeometry(R * 1.5, 0.0012, 0.0012).translate(0, j * R * 0.27, R * 0.5)), x, c, 'metal');
        }
        A.g.restore();
      });
      y += RH;
    });
  };
  const gap = 0.002, want = plates.map((p) => (down ? plateLength(p) : Math.max(1, ...readPlate(p).rows.map((r) => r.reduce((a, i) => a + (i.kind === 'C' ? (Number(i.arg) || 6) * 0.3 : 1), 0))) + 0.25)), total = want.reduce((a, b) => a + b, 0);
  let at = gap;
  const room = (down ? h : w) - gap * (plates.length + 1);
  plates.forEach((p, i) => {
    const l = (room * want[i]) / total;
    if (down) plate(gap, at, w - 2 * gap, l, p); else plate(at, gap, l, h - 2 * gap, p);
    at += l + gap;
  });
  return count;
}
