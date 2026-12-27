// How big, how bright and how long the fires in the air burn: flares, missile motors, gun flashes. Plain
// numbers, worked out here so they can be tested; drawn by flames.ts, their light handed out by fireLights.ts.
// Most are GUESSES by eye from videos (a Gripen's and an F-22's flares, F-16s and F-15s firing Sidewinders and
// AMRAAMs, a Vulcan on the range), as nobody publishes them.

import type * as THREE from 'three';
import { smoothstep } from '../core/math';
import type { MotorPhase } from './missileSmoke';

/** How hard a flare burns, 0..1: it flares up in a tenth of a second, burns unsteadily, and dies in its last half second. */
export function flareBurn(age: number, life: number, id: number): number {
  const up = smoothstep(0, 0.1, age + 0.02), down = 1 - smoothstep(life - 0.6, life, age);
  const flicker = 0.88 + 0.08 * Math.sin(age * 38 + id * 1.7) + 0.06 * Math.sin(age * 71 + id * 4.1);
  return Math.max(0, up * down * flicker);
}

const _wind = { len: 0, r: 0 };
/** The flame the wind tears off a flare: `dir` gets the way it points, the result how long it is (m) and its radius. */
export function flareWind(vel: THREE.Vector3, dir: THREE.Vector3): { len: number; r: number } {
  const v = vel.length();
  // (the slower it falls the more the flame stands up, as any fire does)
  dir.copy(vel).multiplyScalar(-1);
  dir.y += 3;
  dir.normalize();
  _wind.len = 1.3 + 2.6 * smoothstep(10, 180, v);
  _wind.r = 0.5 - 0.08 * smoothstep(10, 180, v);
  return _wind;
}

export interface MotorFlame {
  /** m */
  len: number;
  /** its widest radius, m */
  r: number;
  heat: number;
  /** suns at one metre (fireLights.ts) */
  power: number;
  /** 0 full of glowing alumina .. 1 a clean exhaust that shows its shocks */
  clean: number;
  /** how fast its lumps run down it */
  stream: number;
}
const _motor: MotorFlame = { len: 0, r: 0, heat: 1, power: 0, clean: 0, stream: 4 };

/**
 * The flame of a motor of this smokiness (spec `smoke`: a classic aluminised motor 1, a reduced-smoke one 0.4) and
 * missile diameter (m), `lit` seconds after it lit. At ignition it shoots out far longer; in thin air it spreads.
 */
export function motorFlame(smoke: number, diameter: number, phase: MotorPhase, lit: number, alt: number): MotorFlame {
  const k = Math.min(1, Math.max(0, (smoke - 0.35) / 0.65)), d = diameter / 0.15;
  const part = phase === 'boost' ? 1 : phase === 'sustain' ? 0.6 : 0.42;
  const burst = 1 + (0.7 + 0.9 * k) * Math.exp(-lit / 0.12) * (phase === 'boost' ? 1 : 0);
  const thin = 1 + 0.45 * smoothstep(3000, 14000, alt);
  _motor.len = (3.4 + 2.2 * k) * d * part * burst;
  _motor.r = (0.25 + 0.15 * k) * d * Math.sqrt(part) * thin * Math.sqrt(burst);
  _motor.heat = 0.95 + 0.15 * k;
  _motor.power = (10 + 13 * k) * d * d * part * (0.4 + 0.6 * burst);
  _motor.clean = 1 - k;
  _motor.stream = 3 + 2 * part;
  return _motor;
}

export interface GunShot {
  /** which shot it is */
  n: number;
  /** its own pattern, 0..1 */
  seed: number;
  /** how bright, 0: between two flashes */
  k: number;
  /** how far it reaches, about 1 */
  long: number;
}
/** no gun is seen to flash more often than this (a second): eyes and cameras do not follow a hundred rounds */
const SEEN_RATE = 45;
const _shot: GunShot = { n: 0, seed: 0, k: 0, long: 1 };
const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
/**
 * The flash a gun shows at a moment. Every one has its own shape, reach and brightness; about one round in five hardly
 * flashes at all (its powder has burned out inside the barrel), so the light on the skin flickers unevenly.
 */
export function gunShot(time: number, rpm: number): GunShot {
  const n = Math.floor(time * Math.min(SEEN_RATE, rpm / 60));
  const a = hash(n), b = hash(n + 0.37), c = hash(n + 0.71);
  _shot.n = n;
  _shot.seed = a;
  _shot.k = b < 0.2 ? 0.25 : 0.65 + 0.45 * c;
  _shot.long = 0.65 + 0.6 * c;
  return _shot;
}
