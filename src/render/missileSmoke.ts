// Missile motor smoke (laid in combatRenderer.ts): while the motor burns it leaves a column of smoke from
// its nozzle along its whole path (trails.ts: a real volume, whole at any speed and from any angle, lit
// by the sun and sky).

import type * as THREE from 'three';
import type { TrailStyle } from './trails';

/** how the motor is burning: its booster, a rocket sustainer, or a clean-burning ramjet */
export type MotorPhase = 'boost' | 'sustain' | 'ramjet';

/** how much smoke the motor puts out now, from its spec's `smoke` (1 a classic smoky motor) */
export function smokeDensity(smoke: number, phase: MotorPhase): number {
  // (a ramjet burns clean; a rocket sustainer smokes a little less than the boost)
  return smoke * (phase === 'ramjet' ? 0 : phase === 'sustain' ? 0.75 : 1);
}

/** The column of smoke left by a motor of this smokiness (`k` 0.4 reduced-smoke .. 1 classic). */
export function trailStyle(k: number, seeker: 'ARH' | 'IR', color: THREE.Color): TrailStyle {
  // a reduced-smoke motor leaves a thin trail that soon thins out; a classic aluminised motor a
  // thick white one that hangs (radar missiles' bigger motors leave longer trails) -- GUESS
  return seeker === 'ARH'
    ? { fadeIn: 0.03, width0: 0.35 + 0.45 * k, width1: 4 + 7 * k, life: 8 + 12 * k, color, alpha: 0.62 + 0.3 * k, spacing: 12 }
    : { fadeIn: 0.03, width0: 0.3 + 0.35 * k, width1: 3 + 5 * k, life: 6 + 9 * k, color, alpha: 0.62 + 0.3 * k, spacing: 10 };
}
