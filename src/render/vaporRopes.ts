// Vortex ropes: the thin white threads of cloud that a wing pulling hard spins off its
// tips, its leading-edge extensions and its tailplane tips. Unlike the vapour that
// lies on the metal, a rope is part of the AIR: it is born at the jet and then stays
// where it was born, so in a turn it is left behind as a curve along the flight path,
// widening, meandering (the vortex pair wanders and the cores kink) and breaking into
// segments as it ages, until it has gone. Each rope can also have an "attached head":
// the stretch of vortex that still lies on the airframe (a strake vortex running back
// over the wing) before it lifts off and joins the trail.
//
// Drawn as tubes of cloud (the pieces trails.ts draws smoke with), wound round their core.

import * as THREE from 'three';
import { Tubes } from './trails';
import { startVaporNoise } from './vaporNoise';

export interface RopeStyle {
  /** width of the core when it forms (m) and when it has spread at the end of its life */
  w0: number;
  w1: number;
  /** seconds it lasts */
  life: number;
  /** most opaque it gets */
  alpha: number;
  /** how far (m) it has meandered sideways by the end of its life */
  wander: number;
}

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const wob = (x: number, ph: number) => (Math.sin(x * 0.19 + ph) + 0.6 * Math.sin(x * 0.47 + ph * 2.3) + 0.35 * Math.sin(x * 1.13 + ph * 4.1)) / 1.95;

export class Rope {
  xs: number[] = [];
  ys: number[] = [];
  zs: number[] = [];
  ts: number[] = [];
  ss: number[] = [];
  /** the stretch still on the airframe, from where the rope leaves it toward its apex (world) */
  head: THREE.Vector3[] = [];
  headStrength = 0;
  emitting = true;
  dead = false;
  readonly seed = Math.random() * 100;
  constructor(readonly style: RopeStyle) {}

  /** add the emitter's position; while it is within `spacing` of the last fixed point the newest point just rides with it */
  add(p: THREE.Vector3, t: number, strength: number, spacing: number): void {
    const n = this.xs.length;
    if (n >= 2) {
      const dx = p.x - this.xs[n - 2], dy = p.y - this.ys[n - 2], dz = p.z - this.zs[n - 2];
      if (dx * dx + dy * dy + dz * dz < spacing * spacing) {
        this.xs[n - 1] = p.x;
        this.ys[n - 1] = p.y;
        this.zs[n - 1] = p.z;
        this.ts[n - 1] = t;
        this.ss[n - 1] = strength;
        return;
      }
    }
    this.xs.push(p.x);
    this.ys.push(p.y);
    this.zs.push(p.z);
    this.ts.push(t);
    this.ss.push(strength);
  }

  prune(now: number): void {
    let k = 0;
    while (k < this.ts.length && now - this.ts[k] > this.style.life) k++;
    if (k > 0) {
      this.xs.splice(0, k);
      this.ys.splice(0, k);
      this.zs.splice(0, k);
      this.ts.splice(0, k);
      this.ss.splice(0, k);
    }
    if (!this.emitting && this.xs.length < 2) this.dead = true;
  }
}

const WHITE = new THREE.Color(0.98, 0.985, 1);

export class VortexRopes {
  readonly mesh: THREE.Mesh;
  ropes: Rope[] = [];
  private tubes: Tubes;

  constructor(maxPieces = 12000) {
    this.tubes = new Tubes(maxPieces, 'vortex-ropes', 16, { STEPS: 6, TWIST: 1 });
    this.mesh = this.tubes.mesh;
  }

  create(style: RopeStyle): Rope {
    startVaporNoise();
    const r = new Rope(style);
    this.ropes.push(r);
    return r;
  }

  clear(): void {
    this.ropes.length = 0;
  }

  update(now: number, cam: THREE.Vector3): void {
    this.tubes.begin(cam);
    const tan = new THREE.Vector3(), b1 = new THREE.Vector3(), b2 = new THREE.Vector3();
    const P: THREE.Vector3[] = [];
    for (let k = this.ropes.length - 1; k >= 0; k--) {
      const r = this.ropes[k];
      r.prune(now);
      if (r.dead) {
        this.ropes.splice(k, 1);
        continue;
      }
      const nh = r.xs.length;
      const nHead = r.head.length;
      if (nh + nHead < 2) continue;
      const st = r.style;
      // the whole polyline: oldest first, ending at the apex of the head (age 0)
      P.length = 0;
      const ages: number[] = [], strs: number[] = [];
      for (let i = 0; i < nh; i++) {
        P.push(new THREE.Vector3(r.xs[i], r.ys[i], r.zs[i]));
        ages.push(Math.min(1, (now - r.ts[i]) / st.life));
        strs.push(r.ss[i]);
      }
      for (let i = 0; i < nHead; i++) {
        P.push(r.head[i].clone());
        ages.push(0);
        strs.push(r.headStrength);
      }
      // smooth it: a Catmull-Rom curve through the points, so a turn is a curve and not a polygon
      const m = P.length;
      const Pd: THREE.Vector3[] = [], agesD: number[] = [], strsD: number[] = [];
      for (let i = 0; i < m - 1; i++) {
        const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(m - 1, i + 2)];
        const S = Math.min(5, Math.max(1, Math.round(p1.distanceTo(p2) / 2.5)));
        for (let k = 0; k < S; k++) {
          const t = k / S, t2 = t * t, t3 = t2 * t;
          const cr = (a0: number, a1: number, a2: number, a3: number) => 0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t2 + (-a0 + 3 * a1 - 3 * a2 + a3) * t3);
          Pd.push(new THREE.Vector3(cr(p0.x, p1.x, p2.x, p3.x), cr(p0.y, p1.y, p2.y, p3.y), cr(p0.z, p1.z, p2.z, p3.z)));
          agesD.push(ages[i] + (ages[i + 1] - ages[i]) * t);
          strsD.push(strs[i] + (strs[i + 1] - strs[i]) * t);
        }
      }
      Pd.push(P[m - 1].clone());
      agesD.push(ages[m - 1]);
      strsD.push(strs[m - 1]);
      const n = Pd.length;
      if (!this.tubes.room(n)) break;
      // distance from the apex end, for the noise along the rope
      const along = new Array<number>(n).fill(0);
      for (let i = n - 2; i >= 0; i--) along[i] = along[i + 1] + Pd[i].distanceTo(Pd[i + 1]);
      for (let i = 0; i < n; i++) {
        tan.subVectors(Pd[Math.min(n - 1, i + 1)], Pd[Math.max(0, i - 1)]);
        if (tan.lengthSq() < 1e-10) tan.set(0, 0, 1);
        tan.normalize();
        const age = agesD[i];
        // the meander: the cores kink and the pair drifts, more with age
        const amp = st.wander * Math.pow(age, 1.35);
        let px = Pd[i].x, py = Pd[i].y, pz = Pd[i].z;
        if (amp > 1e-4) {
          b1.set(0, 1, 0).cross(tan);
          if (b1.lengthSq() < 1e-6) b1.set(1, 0, 0);
          b1.normalize();
          b2.crossVectors(tan, b1);
          const o1 = wob(along[i], r.seed) * amp, o2 = wob(along[i], r.seed + 7.7) * amp * 0.8;
          px += b1.x * o1 + b2.x * o2;
          py += b1.y * o1 + b2.y * o2;
          pz += b1.z * o1 + b2.z * o2;
        }
        // (a hard thin core that spreads: fast at first, then slower)
        const w = (st.w0 + (st.w1 - st.w0) * Math.sqrt(age)) * 0.5 * (0.45 + 0.55 * sstep(0, 5, along[i]));
        // it forms out of nothing at the airframe, breaks up as it ages and is gone before its oldest point
        const lump = 1 - 0.75 * sstep(0.25, 0.85, age) * (0.5 + 0.5 * wob(along[i] * 1.7, r.seed + 3.1));
        const a = st.alpha * strsD[i] * Math.pow(1 - age, 1.5) * sstep(0, nHead ? 9 : 1.6, along[i]) * lump * (i === 0 ? 0 : 1);
        this.tubes.point(i === 0, i === n - 1, px, py, pz, tan.x, tan.y, tan.z, w * 1.3, Math.min(0.96, a), (along[i] + r.seed * 7) * 0.55, WHITE, r.seed / 100);
      }
    }
    this.tubes.end();
  }

  dispose(): void {
    this.tubes.dispose();
  }
}
