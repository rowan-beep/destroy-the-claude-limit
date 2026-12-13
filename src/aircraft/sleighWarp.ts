// Santa's sleigh warp: a cinematic jump of 144 km wherever you aim, with no limits (the owner: "i
// want to be able to warp anywhere, no limitation, i dont care if i crash or go to the end of the
// map"): straight up into space, past the edge of the map, from the ground, and into the ground or
// the sea if that is where it points (the warp ends there, in a crash). Pure logic: the caller
// passes the terrain height. The physics never sees warp speeds: during the warp the position is
// driven directly along an eased path and the velocity stays the ordinary flight velocity (capped
// at the boost speed).

import { SLEIGH_BOOST } from './specs';

export type WarpState = 'idle' | 'charging' | 'warping' | 'exiting' | 'cooldown';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface WarpWorld {
  /** terrain or sea surface height (m) at x, z (anywhere: past the map's edge too) */
  heightAt(x: number, z: number): number;
}

export const WARP_CHARGE = 1;
export const WARP_TIME = 6;
export const WARP_EXIT = 1;
export const WARP_COOLDOWN = 8;
/** starting on the ground, the first stretch of the path slides along it instead of hitting a bump */
export const WARP_GROUND_GRACE = 200;
/** the speed it hits the ground or the sea at when the warp runs into it (a crash, whatever the sleigh was doing) */
export const WARP_IMPACT_SPEED = 900;
/** the ordinary flight speed is never more than the sleigh's own top speed during a warp */
export const WARP_MAX_SPEED = SLEIGH_BOOST;
/** how far a warp goes (m): 12 times the first version's 12 km (240 km cut by 40 %), always the whole way */
export const WARP_RANGE = 144000;

export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Where the warp goes: WARP_RANGE along `aim`, the way you look (a vector, so up into the sky or
 * down too) or a heading (deg, 0 = -z, 90 = +x) for a level jump. No limits: past the map's edge,
 * as high as it goes, and under the ground if that is where it points (the warp then stops where
 * it hits). Null only for an aim that is no direction at all.
 */
export function warpDestination(from: Vec3, aim: number | Vec3): Vec3 | null {
  let fx: number, fy: number, fz: number;
  if (typeof aim === 'number') {
    if (!Number.isFinite(aim)) return null;
    const h = (aim * Math.PI) / 180;
    fx = Math.sin(h);
    fy = 0;
    fz = -Math.cos(h);
  } else {
    const l = Math.hypot(aim.x, aim.y, aim.z);
    if (!(l > 1e-6) || !Number.isFinite(l)) return null;
    fx = aim.x / l;
    fy = aim.y / l;
    fz = aim.z / l;
  }
  if (!Number.isFinite(from.x + from.y + from.z)) return null;
  return { x: from.x + fx * WARP_RANGE, y: from.y + fy * WARP_RANGE, z: from.z + fz * WARP_RANGE };
}

export class SleighWarp {
  state: WarpState = 'idle';
  /** seconds in the current state */
  t = 0;
  /** 0..1 visual intensity (for the star-streak tunnel and the fov kick) */
  intensity = 0;
  /** why the last request was refused ('' if it was not) */
  refused = '';
  /** the warp ran into the ground or the sea (set the step it hits; cleared by the next warp) */
  hit = false;
  /** the warp's direction (unit), for the speed it hits at */
  readonly dir: Vec3 = { x: 0, y: 0, z: 0 };
  /** it started on the ground (the first stretch slides along it) */
  private fromGround = false;
  private from: Vec3 = { x: 0, y: 0, z: 0 };
  private to: Vec3 = { x: 0, y: 0, z: 0 };
  private last: Vec3 = { x: 0, y: 0, z: 0 };
  /** progress along the path (0..1) where a cancel froze it */
  private cancelP = -1;
  private cancelAt = 0;

  /** back to ready (a new sortie, or the sleigh lost) */
  reset(): void {
    this.state = 'idle';
    this.t = 0;
    this.intensity = 0;
    this.refused = '';
    this.hit = false;
    this.cancelP = -1;
  }

  /** The warp key: engage, or cancel during charge and warp. Returns whether it acted. */
  press(pos: Vec3, aim: number | Vec3, agl: number): boolean {
    this.refused = '';
    if (this.state === 'charging') {
      this.state = 'cooldown';
      this.t = 0;
      return true;
    }
    if (this.state === 'warping') {
      // ease to a stop where it is
      this.cancelP = this.progress();
      this.cancelAt = this.t;
      return true;
    }
    if (this.state !== 'idle') {
      this.refused = this.state === 'cooldown' ? 'COOLDOWN' : 'BUSY';
      return false;
    }
    const d = warpDestination(pos, aim);
    if (!d) {
      this.refused = 'NO DIRECTION';
      return false;
    }
    this.fromGround = !(agl > 20);
    this.hit = false;
    this.dir.x = (d.x - pos.x) / WARP_RANGE;
    this.dir.y = (d.y - pos.y) / WARP_RANGE;
    this.dir.z = (d.z - pos.z) / WARP_RANGE;
    this.from = { ...pos };
    this.last = { ...pos };
    this.to = d;
    this.cancelP = -1;
    this.state = 'charging';
    this.t = 0;
    return true;
  }

  private progress(): number {
    if (this.state !== 'warping') return this.state === 'exiting' ? 1 : 0;
    if (this.cancelP >= 0) {
      // a short ease-out from the cancel point
      const k = Math.min(1, (this.t - this.cancelAt) / 0.6);
      // (a short glide on: a twentieth of what was left, never more than 800 m)
      const len = Math.hypot(this.to.x - this.from.x, this.to.y - this.from.y, this.to.z - this.from.z);
      const over = Math.min((1 - this.cancelP) * 0.05, len > 0 ? 800 / len : 0);
      return this.cancelP + over * Math.sin((k * Math.PI) / 2);
    }
    return easeInOut(this.t / WARP_TIME);
  }

  /**
   * Advance the warp. While warping, returns the position the sleigh must be put at
   * (the caller keeps its ordinary velocity); otherwise null. If the path runs into the ground
   * or the sea, the warp ends right there (`hit`): the caller crashes the sleigh into it.
   */
  update(dt: number, w: WarpWorld): Vec3 | null {
    if (!(dt > 0)) dt = 0;
    this.t += dt;
    let out: Vec3 | null = null;
    switch (this.state) {
      case 'idle':
        this.intensity = 0;
        break;
      case 'charging':
        this.intensity = Math.min(1, this.t / WARP_CHARGE) * 0.5;
        if (this.t >= WARP_CHARGE) {
          this.state = 'warping';
          this.t = 0;
        }
        break;
      case 'warping': {
        const p = this.progress();
        this.intensity = 0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, p));
        const q = this.at(p);
        if (!Number.isFinite(q.x + q.y + q.z)) {
          out = { ...this.last };
          this.state = 'exiting';
          this.t = 0;
          break;
        }
        // into the ground or the sea on the way (checked every 50 m along this step's stretch, so
        // a thin ridge is not skipped): the warp ends where it hits
        const strike = this.strike(this.last, q, w);
        if (strike) {
          this.last = strike;
          out = strike;
          this.hit = true;
          this.state = 'exiting';
          this.t = 0;
          break;
        }
        this.last = q;
        out = q;
        const done = this.cancelP >= 0 ? this.t - this.cancelAt >= 0.6 : this.t >= WARP_TIME;
        if (done) {
          this.state = 'exiting';
          this.t = 0;
        }
        break;
      }
      case 'exiting':
        this.intensity = Math.max(0, 1 - this.t / WARP_EXIT) * 0.5;
        if (this.t >= WARP_EXIT) {
          this.state = 'cooldown';
          this.t = 0;
        }
        break;
      case 'cooldown':
        this.intensity = 0;
        if (this.t >= WARP_COOLDOWN) {
          this.state = 'idle';
          this.t = 0;
        }
        break;
    }
    return out;
  }

  /** the point at progress p along the path */
  private at(p: number): Vec3 {
    return {
      x: this.from.x + (this.to.x - this.from.x) * p,
      y: this.from.y + (this.to.y - this.from.y) * p,
      z: this.from.z + (this.to.z - this.from.z) * p,
    };
  }

  /**
   * The first point between a and b that is under the surface, put just under it, or null. Starting
   * on the ground, the first WARP_GROUND_GRACE m only slide along it (b is lifted onto the surface).
   */
  private strike(a: Vec3, b: Vec3, w: WarpWorld): Vec3 | null {
    const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const n = Math.max(1, Math.min(400, Math.ceil(len / 50)));
    for (let i = 1; i <= n; i++) {
      const f = i / n;
      const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f, z = a.z + (b.z - a.z) * f;
      const g = w.heightAt(x, z);
      if (!Number.isFinite(g) || y >= g) continue;
      if (this.fromGround && Math.hypot(x - this.from.x, y - this.from.y, z - this.from.z) < WARP_GROUND_GRACE) {
        if (i === n) b.y = g;
        continue;
      }
      return { x, y: g - 0.5, z };
    }
    return null;
  }

  /** HUD label */
  get label(): string {
    return this.state === 'idle' ? 'WARP READY' : this.state === 'charging' ? 'WARP CHARGING' : this.state === 'cooldown' ? 'WARP COOLDOWN' : 'WARPING';
  }
}
