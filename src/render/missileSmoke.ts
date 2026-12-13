// Missile motor smoke (drawn in combatRenderer.ts): while the motor burns it lays a ribbon of smoke
// from its nozzle (trails.ts) and puffs of smoke spaced evenly along its path, so the trail is
// unbroken at any speed and from any angle (the ribbon thins out seen end-on, the puffs don't).
// The smoke is lit by the sun and sky: white by day, grey at dusk, dim at night.

import * as THREE from 'three';
import type { TrailStyle } from './trails';
import type { VaporLight } from './vaporLight';
import { srgb } from '../core/math';

/** how the motor is burning: its booster, a rocket sustainer, or a clean-burning ramjet */
export type MotorPhase = 'boost' | 'sustain' | 'ramjet';

/** how much smoke the motor puts out now, from its spec's `smoke` (1 a classic smoky motor) */
export function smokeDensity(smoke: number, phase: MotorPhase): number {
  // (a ramjet burns clean; a rocket sustainer smokes a little less than the boost)
  return smoke * (phase === 'ramjet' ? 0 : phase === 'sustain' ? 0.75 : 1);
}

/** The ribbon of smoke left by a motor of this smokiness (`k` 0.4 reduced-smoke .. 1 classic). */
export function trailStyle(k: number, seeker: 'ARH' | 'IR', color: THREE.Color): TrailStyle {
  // a reduced-smoke motor leaves a thin trail that soon thins out; a classic aluminised motor a
  // thick white one that hangs (radar missiles' bigger motors leave longer trails) -- GUESS
  return seeker === 'ARH'
    ? { width0: 0.6 + 0.5 * k, width1: 4 + 7 * k, life: 8 + 12 * k, color, alpha: 0.34 + 0.34 * k, spacing: 12 }
    : { width0: 0.5 + 0.4 * k, width1: 3 + 5 * k, life: 6 + 9 * k, color, alpha: 0.36 + 0.34 * k, spacing: 10 };
}

/** metres between puffs along the path: closer for a smoky motor, further apart far from the eye */
export function puffGap(k: number, camDist: number): number {
  // (puffs grow to several metres wide, so 8..14 m apart they overlap into one column) -- GUESS
  const near = 8 + 6 * (1 - Math.min(1, k));
  return near * Math.min(4, Math.max(1, camDist / 2000));
}

/** the most puffs one missile lays in a frame (a long frame at Mach 4 mustn't flood the particles) */
export const MAX_PUFFS_PER_FRAME = 24;

export interface PuffSpot {
  x: number;
  y: number;
  z: number;
  /** how far back in this frame it was laid (0 at the start of the segment, 1 at its end) */
  f: number;
}

/**
 * Spots every `gap` metres along the nozzle's path this frame, from `a` to `b`. `carry` is how far
 * past the last puff the nozzle had already gone; returns the new carry. At most `max` spots (the
 * rest of the path is skipped, not bunched up).
 */
export function puffSpots(a: THREE.Vector3, b: THREE.Vector3, carry: number, gap: number, out: PuffSpot[], max = MAX_PUFFS_PER_FRAME): number {
  out.length = 0;
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len < 1e-6 || gap <= 0) return carry;
  let s = gap - carry;
  while (s <= len && out.length < max) {
    const f = s / len;
    out.push({ x: a.x + dx * f, y: a.y + dy * f, z: a.z + dz * f, f });
    s += gap;
  }
  if (s <= len) return 0; // hit the cap: start afresh from here
  return len - (s - gap);
}

/** How the puffs from a motor of smokiness `k` look -- GUESS */
export function puffLook(k: number): { life: number; size0: number; size1: number; alpha: number } {
  return { life: 3 + 5 * k, size0: 0.7 + 0.6 * k, size1: 4 + 7 * k, alpha: 0.16 + 0.3 * k };
}

const WHITE = srgb(0.92, 0.92, 0.94);

/**
 * The colour of sunlit smoke under this light: the sky fills it and the sun brightens it, never
 * brighter than plain white smoke (so it glows at noon no more than it did before) -- GUESS
 */
export function smokeColour(light: VaporLight, out: THREE.Color): THREE.Color {
  const up = Math.max(0, light.sunDir.y);
  const sun = 0.45 + 0.25 * Math.min(1, up * 3);
  out.r = Math.min(WHITE.r, light.ambCol.r * 0.85 + light.sunCol.r * sun);
  out.g = Math.min(WHITE.g, light.ambCol.g * 0.85 + light.sunCol.g * sun);
  out.b = Math.min(WHITE.b, light.ambCol.b * 0.85 + light.sunCol.b * sun);
  return out;
}
