// Santa's sleigh warp: a cinematic jump of up to 144 km wherever the nose points, up into the sky too
// (as far as the map allows sideways). Pure logic: the
// caller passes the terrain height and map bounds. The physics never sees warp speeds:
// during the warp the position is driven directly along an eased path and the velocity
// stays the ordinary flight velocity (capped at the boost speed).

import { SLEIGH_BOOST } from './specs';

export type WarpState = 'idle' | 'charging' | 'warping' | 'exiting' | 'cooldown';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface WarpWorld {
  /** terrain or sea surface height (m) at x, z */
  heightAt(x: number, z: number): number;
  /** half the map's side (m): the map spans -half..half on x and z */
  mapHalf: number;
}

export const WARP_CHARGE = 1;
export const WARP_TIME = 6;
export const WARP_EXIT = 1;
export const WARP_COOLDOWN = 8;
/** it only needs to be off the ground (the owner: "allow me to warp wherever") */
export const WARP_MIN_AGL = 20;
export const WARP_SAFE_AGL = 300;
export const WARP_MARGIN = 2000;
/** the ordinary flight speed is never more than the sleigh's own top speed during a warp */
export const WARP_MAX_SPEED = SLEIGH_BOOST;
/** how far a warp goes (m): 12 times the first version's 12 km (240 km cut by 40 %), shortened to stay inside the map */
export const WARP_RANGE = 144000;
/** the highest a warp goes (m): the edge of space (the atmosphere model runs to 200 km) */
export const WARP_CEILING = 180000;

export function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * A safe destination ahead, or null if there is none. `aim` is where to go: the nose's direction
 * (a vector, so the warp goes up into the sky or down too) or a heading (deg, 0 = -z, 90 = +x)
 * for a level jump. WARP_RANGE along it, shortened to stay inside the map sideways and under
 * WARP_CEILING, and the end lifted to at least WARP_SAFE_AGL above the surface there.
 */
export function warpDestination(from: Vec3, aim: number | Vec3, w: WarpWorld): Vec3 | null {
  const lim = w.mapHalf - WARP_MARGIN;
  if (!(lim > 0)) return null;
  let fx: number, fy: number, fz: number;
  if (typeof aim === 'number') {
    const h = (aim * Math.PI) / 180;
    fx = Math.sin(h);
    fy = 0;
    fz = -Math.cos(h);
  } else {
    const l = Math.hypot(aim.x, aim.y, aim.z);
    if (!(l > 1e-6)) return null;
    fx = aim.x / l;
    fy = aim.y / l;
    fz = aim.z / l;
  }
  // the furthest along it that stays inside the bounds and under the ceiling
  let room = WARP_RANGE;
  if (Math.abs(fx) > 1e-9) room = Math.min(room, ((fx > 0 ? lim : -lim) - from.x) / fx);
  if (Math.abs(fz) > 1e-9) room = Math.min(room, ((fz > 0 ? lim : -lim) - from.z) / fz);
  if (fy > 1e-9) room = Math.min(room, (WARP_CEILING - from.y) / fy);
  // shorten the jump until it lands somewhere valid (and at least 1 km long)
  for (let d = room; d >= 1000; d *= 0.75) {
    const x = from.x + fx * d, z = from.z + fz * d;
    if (Math.abs(x) > lim || Math.abs(z) > lim) continue;
    const ground = w.heightAt(x, z);
    if (!Number.isFinite(ground)) continue;
    // (pointed at the ground, it stops a safe height above it)
    const y = Math.min(WARP_CEILING, Math.max(from.y + fy * d, ground + WARP_SAFE_AGL));
    return { x, y, z };
  }
  return null;
}

export class SleighWarp {
  state: WarpState = 'idle';
  /** seconds in the current state */
  t = 0;
  /** 0..1 visual intensity (for the star-streak tunnel and the fov kick) */
  intensity = 0;
  /** why the last request was refused ('' if it was not) */
  refused = '';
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
    this.cancelP = -1;
  }

  /** The warp key: engage, or cancel during charge and warp. Returns whether it acted. */
  press(pos: Vec3, aim: number | Vec3, agl: number, w: WarpWorld): boolean {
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
    if (!(agl >= WARP_MIN_AGL)) {
      this.refused = 'TOO LOW';
      return false;
    }
    const d = warpDestination(pos, aim, w);
    if (!d) {
      this.refused = 'NO SAFE DESTINATION';
      return false;
    }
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
   * (the caller keeps its ordinary velocity); otherwise null. `heightAt` validates the
   * final point: if it is under the surface the warp ends at the last safe point.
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
        const q = {
          x: this.from.x + (this.to.x - this.from.x) * p,
          y: this.from.y + (this.to.y - this.from.y) * p,
          z: this.from.z + (this.to.z - this.from.z) * p,
        };
        const ground = w.heightAt(q.x, q.z);
        if (Number.isFinite(ground) && q.y < ground + 50) q.y = ground + WARP_SAFE_AGL;
        const lim = w.mapHalf - WARP_MARGIN * 0.5;
        const ok = Number.isFinite(q.x + q.y + q.z) && Math.abs(q.x) <= lim && Math.abs(q.z) <= lim;
        if (!ok) {
          out = { ...this.last };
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

  /** HUD label */
  get label(): string {
    return this.state === 'idle' ? 'WARP READY' : this.state === 'charging' ? 'WARP CHARGING' : this.state === 'cooldown' ? 'WARP COOLDOWN' : 'WARPING';
  }
}
