// How often each cockpit display is redrawn. They used to go at 8 to 20 a second, and in a fast roll the attitude ball and
// the needles visibly jumped. What moves with the jet now goes faster, as long as the game itself runs fast enough.
// No canvas here: tests/air/redraw.test.ts.

import type { DisplayDef } from './avionics';

/** redraws a second for the attitude displays (they turn with the jet) */
export const ATTITUDE_HZ = 60;
/** ... for the big screens and the needles that move as the jet manoeuvres (GUESS: smooth to the eye) */
export const MOVING_HZ = 30;
/** ... for a screen with the moving map up: the dearest page to draw, and it only turns with the heading */
export const MAP_HZ = 20;

/** the round instruments that move as the jet manoeuvres (not the engine, fuel and clock ones) */
const MOVING_GAUGES = new Set(['kias', 'alt', 'vvi', 'hdg', 'g', 'mach', 'alpha']);

/** The rate the cockpit layouts give: what a slow computer keeps. */
export function plainHz(d: DisplayDef): number {
  return d.hz ?? 8;
}

/** `map`: the display is showing the moving map. */
export function smoothHz(d: DisplayDef, map = false): number {
  const base = plainHz(d);
  if (d.kind === 'standby' || (d.kind === 'gauge' && (d.gauge ?? 'adi') === 'adi')) return Math.max(base, ATTITUDE_HZ);
  if (d.kind === 'mfd' || d.kind === 'lad') return Math.max(base, map ? MAP_HZ : MOVING_HZ);
  if (d.kind === 'gauge' && MOVING_GAUGES.has(d.gauge!)) return Math.max(base, MOVING_HZ);
  return base;
}

/** When one display is next due. */
export class RedrawTimer {
  constructor(private left = 0) {}

  soon(): void {
    this.left = 0;
  }

  /** `dt`: s since the last frame. True on the frame nearest to when it is due, so the rate asked for is the rate it gets. */
  due(dt: number, hz: number): boolean {
    this.left -= dt;
    if (this.left > dt / 2) return false;
    this.left = Math.max(0, this.left + 1 / hz);
    return true;
  }
}

/** Is the game running fast enough for the smooth rates? Off under 40 frames a second, on again from 50 (GUESS). */
export class FrameWatch {
  fast = true;
  private avg = 1 / 60;

  step(dt: number): boolean {
    // (over about 3 s, long frames cut short: a pause or a loading hitch is not a slow computer)
    const t = Math.min(dt, 0.1);
    this.avg += (t - this.avg) * (t / 3);
    if (this.avg > 1 / 40) this.fast = false;
    else if (this.avg < 1 / 50) this.fast = true;
    return this.fast;
  }
}
