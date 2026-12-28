// Contrails that move the way a wing makes the air move. Lift leaves two counter-rotating vortices behind a wing,
// closer together than its tips. They catch the engines' exhaust, wind it up into two ropes, and push each other
// down (away from the lift: in a hard turn, out of the turn). Soon the pair starts to weave (the Crow instability):
// the ropes swing together in waves some eight times as long as they are apart, touch, and break up into arcs and
// curls. What the vortices do not catch stays behind above them as a thin ragged curtain, and outlives them.
//
// Every point of a trail stays with the air it was laid in; all it does afterwards follows from its age, its place
// along the trail and the wing that made it. No WebGL state here except the tubes it is drawn with (trails.ts).

import * as THREE from 'three';
import { Tubes } from './trails';
import { startVaporNoise } from './vaporNoise';

/** seconds a stretch of contrail lasts at most (GUESS: far longer in real air, but the sky must not fill up) */
export const CONTRAIL_LIFE = 45;
/** metres between two points of a trail */
const SPACING = 11;
const _wing = new THREE.Color();

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** numbers 0..1 that are always the same (looked up: a long trail asks for tens of thousands a frame) */
const HASH = new Float32Array(8192).map((_, n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
});
/** smooth uneven noise along a line, -1..1, that never repeats (sines would) */
export function noise1(x: number): number {
  const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10);
  const a = HASH[i & 8191];
  return (a + (HASH[(i + 1) & 8191] - a) * u) * 2 - 1;
}

export interface WakePair {
  /** how far apart the two vortices end up (m) */
  gap: number;
  /** how fast they push each other away from the lift (m/s) */
  sink: number;
  /** the time in which they sink by their own distance (s): everything a wake does goes by this clock */
  clock: number;
}

/**
 * The vortex pair of a wing. The distance is pi/4 of the span for an evenly loaded wing; a delta or a strongly swept
 * one carries more of its lift inboard. The strength follows from the lift it must have left in the air.
 */
export function wakePair(span: number, area: number, lift: number, rho: number, speed: number): WakePair {
  const aspect = (span * span) / Math.max(1, area);
  const gap = span * (0.62 + 0.165 * smooth(1.6, 5, aspect)); // GUESS: how much less than pi/4 for a stubby wing
  const swirl = Math.max(0, lift) / (Math.max(0.05, rho) * Math.max(60, speed) * gap);
  const sink = clamp(swirl / (2 * Math.PI * gap), 0.35, 14);
  return { gap, sink, clock: gap / sink };
}

export interface WakePoint {
  /** to the wing's right and along the lift, from the line the jet flew (m) */
  side: number;
  up: number;
  /** radius (m) */
  r: number;
  /** 0..1 */
  a: number;
}

/**
 * Where one rope (side -1 or 1; 0: the curtain left behind) is `age` seconds after the jet passed, at `s` metres along
 * the trail: engines `out` metres from the middle, and the trail's own `seed`.
 */
export function wakeAt(w: WakePair, side: -1 | 0 | 1, out: number, age: number, s: number, seed: number, o: WakePoint): WakePoint {
  const T = age / w.clock, half = w.gap / 2, L = w.gap;
  // the pair slows down as it wears out; no stretch sinks quite like the next
  const wear = 5.5 * w.clock;
  const fall = w.sink * wear * (1 - Math.exp(-age / wear)) * (1 + 0.16 * noise1(s / (5 * L) + seed + 40));
  // each stretch dissolves in its own time
  const life = CONTRAIL_LIFE * (0.8 + 0.24 * noise1(s / (9 * L) + seed + 90) + 0.08 * noise1(s / (3.4 * L) + seed + 17));
  const gone = 1 - smooth(0.4, 1, age / life);
  if (side === 0) {
    // the curtain: from where the exhaust was laid down to the ropes, thin and torn
    const drag = 0.4 + 0.2 * noise1(s / (6 * L) + seed + 7) + 0.07 * noise1(s / (2.7 * L) + seed + 47);
    o.side = L * 0.12 * noise1(s / (4.3 * L) + seed + 3) * Math.min(3, T);
    o.up = -fall * drag;
    o.r = 0.9 + L * 0.2 * Math.min(4, Math.sqrt(T)) * (1 + 0.35 * noise1(s / (3.1 * L) + seed + 61));
    const torn = smooth(-0.7, 0.6, noise1(s / (5.2 * L) + seed + 23) + 0.4 * noise1(s / (2.3 * L) + seed + 5));
    o.a = 0.36 * smooth(0.4, 2, T) * torn * gone;
    return o;
  }
  // the exhaust is drawn in and winds round the core, tighter and faster the closer it gets
  const r0 = half - out, wind = r0 * Math.exp(-0.85 * T), turn = 2.1 * T * (1 + 0.55 * T) + 0.5 * noise1(s / (4.2 * L) + seed + 31) * T;
  const roll = Math.min(T, 6);
  let x = half - wind * Math.cos(turn), y = -wind * Math.sin(turn) * 0.8;
  // the weave: uneven waves about eight gaps long, growing on themselves; the ropes swing together and down, apart and up
  const k = 0.8 * noise1(s / (3.4 * L) + seed) + 0.4 * noise1(s / (2.4 * L) + seed + 11) + 0.12;
  const grow = Math.min(0.03 * Math.exp(0.86 * T), 1.05) * (0.75 + 0.5 * noise1(s / (11 * L) + seed + 71));
  const swing = clamp(k * grow, -0.75, 1) * half;
  x -= swing;
  y -= swing * 0.85;
  // (each rope also shivers by itself: short kinks, different left and right)
  const own = seed + 200 * (side + 2), kink = L * 0.06 * (0.25 + roll * 0.5);
  x += kink * noise1(s / (2.7 * L) + own);
  y += kink * noise1(s / (2.3 * L) + own + 13);
  // where they have met, the rope lets go: arcs with open ends stay
  const met = smooth(0.74, 0.98, swing / half) * smooth(3, 4.6, T);
  o.side = side * Math.max(0, x);
  o.up = y - fall;
  const lump = 1 + (0.12 + 0.2 * smooth(0.5, 4, T)) * noise1(s / (1.9 * L) + own + 57) + 0.2 * noise1(s / (4.6 * L) + own + 29);
  o.r = Math.max(0.35, (0.75 + L * 0.115 * (1 - Math.exp(-1.6 * T)) + L * 0.11 * Math.sqrt(Math.max(0, T - 2)) * smooth(2, 5, T)) * lump);
  // thinner as it spreads
  o.a = 0.9 * (1 - 0.35 * smooth(2, 9, T)) * (1 - 0.9 * met) * gone;
  return o;
}

/** the numbers kept for each point of a trail */
const N = 14; // x y z, time, metres along, right xyz, lift xyz, gap, sink, strength

export class Contrail {
  d: number[] = [];
  /** how many points have already been dropped at the old end (so a point keeps its number) */
  dropped = 0;
  emitting = true;
  dead = false;
  readonly seed = Math.random() * 1000;
  /** `out`: how far the engines are from the jet's middle (m) */
  constructor(readonly out: number) {}
  get length(): number {
    return this.d.length / N;
  }

  /** the jet is here now: `right` and `lift` are its wing's axes, `strength` how much of a trail the air allows */
  add(p: THREE.Vector3, now: number, right: THREE.Vector3, lift: THREE.Vector3, w: WakePair, strength: number): void {
    const d = this.d, n = this.length;
    let s = 0, at = n;
    if (n > 0) {
      // (the newest point rides with the jet until it is a full step past the last one laid)
      const f = (n > 1 ? n - 2 : 0) * N;
      const gone = Math.hypot(p.x - d[f], p.y - d[f + 1], p.z - d[f + 2]);
      if (n > 1 && d[(n - 1) * N + 4] - d[f + 4] < SPACING && gone < SPACING) at = n - 1;
      s = at === n ? d[(n - 1) * N + 4] + Math.hypot(p.x - d[(n - 1) * N], p.y - d[(n - 1) * N + 1], p.z - d[(n - 1) * N + 2]) : d[f + 4] + gone;
    }
    const v = [p.x, p.y, p.z, now, s, right.x, right.y, right.z, lift.x, lift.y, lift.z, w.gap, w.sink, strength];
    for (let i = 0; i < N; i++) d[at * N + i] = v[i];
  }

  prune(now: number): void {
    const n = this.length;
    let k = 0;
    while (k < n && now - this.d[k * N + 3] > CONTRAIL_LIFE * 1.1) k++;
    if (k > 0) {
      this.d.splice(0, k * N);
      this.dropped += k;
    }
    if (!this.emitting && this.length < 2) this.dead = true;
  }
}

export class ContrailRenderer {
  readonly mesh: THREE.Mesh;
  trails: Contrail[] = [];
  private tubes: Tubes;

  constructor(maxPieces = 16000) {
    this.tubes = new Tubes(maxPieces, 'contrails', 12, { STEPS: 7, WAKE: 1, SPIN: 1 });
    this.mesh = this.tubes.mesh;
  }

  create(out: number): Contrail {
    startVaporNoise();
    const t = new Contrail(out);
    this.trails.push(t);
    return t;
  }

  clear(): void {
    this.trails.length = 0;
  }

  update(now: number, cam: THREE.Vector3): void {
    const T = this.tubes;
    T.begin(cam);
    for (let k = this.trails.length - 1; k >= 0; k--) {
      const c = this.trails[k];
      c.prune(now);
      if (c.dead) this.trails.splice(k, 1);
      else if (c.length > 1) this.lay(c, now, cam);
    }
    T.end();
  }

  /** the points of one trail that are drawn: fewer where it is far away, and always the same ones, or it would crawl */
  private pick(c: Contrail, cam: THREE.Vector3): number[] {
    const d = c.d, n = c.length, out: number[] = [];
    let step = 1;
    for (let i = 0; i < n; i++) {
      const id = i + c.dropped;
      if (id % 8 === 0) {
        const far = Math.hypot(d[i * N] - cam.x, d[i * N + 1] - cam.y, d[i * N + 2] - cam.z);
        step = far < 900 ? 1 : far < 2600 ? 2 : far < 7000 ? 4 : 8;
      }
      if (i === 0 || i === n - 1 || id % step === 0) out.push(i);
    }
    return out;
  }

  private lay(c: Contrail, now: number, cam: THREE.Vector3): void {
    const d = c.d, ids = this.pick(c, cam), m = ids.length, P = new Float64Array(m * 3), R = new Float32Array(m), A = new Float32Array(m);
    const o: WakePoint = { side: 0, up: 0, r: 0, a: 0 }, w: WakePair = { gap: 1, sink: 1, clock: 1 };
    for (const side of [-1, 1, 0] as const) {
      if (!this.tubes.room(m)) return;
      for (let j = 0; j < m; j++) {
        const q = ids[j] * N, age = now - d[q + 3];
        w.gap = d[q + 11];
        w.sink = d[q + 12];
        w.clock = w.gap / w.sink;
        wakeAt(w, side, c.out, age, d[q + 4], c.seed, o);
        P[j * 3] = d[q] + d[q + 5] * o.side + d[q + 8] * o.up;
        P[j * 3 + 1] = d[q + 1] + d[q + 6] * o.side + d[q + 9] * o.up;
        P[j * 3 + 2] = d[q + 2] + d[q + 7] * o.side + d[q + 10] * o.up;
        R[j] = o.r;
        // (the exhaust is clear air for a few metres behind the nozzle, then turns white)
        A[j] = o.a * d[q + 13] * smooth(0.03, 0.22, age) * (j === 0 ? 0 : 1);
      }
      for (let j = 0; j < m; j++) {
        const a = Math.max(0, j - 1) * 3, b = Math.min(m - 1, j + 1) * 3, q = ids[j] * N, age = now - d[q + 3];
        this.tubes.point(j === 0, j === m - 1, P[j * 3], P[j * 3 + 1], P[j * 3 + 2], P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2], R[j] * 1.5, Math.min(0.96, A[j]), d[q + 4] / 4.5, _wing.setRGB(d[q + 5], d[q + 6], d[q + 7]), ((c.seed + side * 31) % 97) / 97, age * (side || 0.1));
      }
    }
  }

  dispose(): void {
    this.tubes.dispose();
  }
}

/** a tiny contrail for the loading screen, so its shader is compiled before the first one is flown */
export function contrailSample(): THREE.Object3D {
  const r = new ContrailRenderer(64), c = r.create(0.5), w = wakePair(10, 40, 2e5, 0.4, 250);
  for (let i = 0; i < 6; i++) c.add(new THREE.Vector3(i * 12 - 30, 0, -40), i * 0.05, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), w, 1);
  r.update(4, new THREE.Vector3());
  return r.mesh;
}
