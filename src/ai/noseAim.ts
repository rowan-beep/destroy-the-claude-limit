// Mouse aim: the jet's NOSE points where the mouse points, and that is all it does. Nothing adds lift to hold the
// height: slow, with the nose held on the aim point, the jet sinks (the flight path drops below the nose), and
// the pilot raises the aim to climb back. (The old mouse aim, steerToward, steered the flight path onto the aim
// and pulled whatever G that took against gravity; slow, that pull overshot and rocked.)
//
// No overshoot: each turn is asked for no faster than the jet can still stop it in time with the control power
// it has at this airspeed (FlightModel.pitchAccAvail / rollAccAvail), so the nose arrives and stays.

import * as THREE from 'three';
import type { Aircraft } from '../aircraft/aircraft';
import { DEG, G0 } from '../core/constants';
import { clamp, smoothstep } from '../core/math';

/** GUESS (tuned in tests/air/noseAim.test.ts): seconds to close a bank error when there is roll power to spare */
export const NOSE_AIM_TAU_ROLL = 0.4;
/** GUESS (tuned in the tests): the share of the nose's pitch error put into the angle of attack each frame, and the
 * damping on the nose's pitch rate (s) */
export const NOSE_AIM_KP = 1;
export const NOSE_AIM_KD = 1;
/** GUESS (tuned in the tests): the share of the available roll acceleration the roll's stop is planned with */
export const NOSE_AIM_BRAKE = 0.3;
/** GUESS (tuned in the tests): how soft the roll is near the aim (rad: an aim this far to the side of the nose asks
 * 45 degrees of roll) */
export const NOSE_AIM_BANK_SOFT = 3 * DEG;

/** the nose's error to the aim (rad): up / right of the nose, the whole angle, and the bank that would put the aim overhead */
export function noseError(fwd: THREE.Vector3, up: THREE.Vector3, right: THREE.Vector3, aim: THREE.Vector3): { pitch: number; yaw: number; total: number; bank: number } {
  const ax = aim.dot(fwd), ay = aim.dot(up), az = aim.dot(right);
  return { pitch: Math.atan2(ay, ax), yaw: Math.atan2(az, ax), total: Math.acos(clamp(ax, -1, 1)), bank: Math.atan2(az, ay) };
}

/**
 * The rate (rad/s) to turn at with `err` (rad) still to go: err / tau, but never faster than a stop with `acc`
 * (rad/s^2, the share of the control power planned with) can still take out in the remaining angle, nor `max`.
 */
export function stoppableRate(err: number, tau: number, acc: number, max: number): number {
  const a = Math.abs(err);
  const v = Math.min(a / tau, Math.sqrt(2 * Math.max(acc, 1e-4) * a), max);
  return Math.sign(err) * v;
}

/** the mouse-aim stick: point the nose along `aim` (world, unit). Sets ac.controls.pitch, roll, yaw. */
export function noseAim(ac: Aircraft, aim: THREE.Vector3, opt: { gOverride: boolean; rudder?: number }): void {
  const fm = ac.fm;
  const s = ac.spec;
  const c = ac.controls;
  const e = noseError(fm.fwd, fm.up, fm.right, aim);
  const V = Math.max(fm.vel.length(), 30);

  // --- roll: lean the lift toward the aim, so the pull (below) moves the nose onto it. Measured from the nose (the
  // jet's own frame): roll by the angle that puts the aim above the nose, softened near it by NOSE_AIM_BANK_SOFT
  // (it never flips side to side as the nose passes the aim), and none while the aim is below the nose (a push in a
  // bank would swing the nose sideways). Close to the aim the wings ease level, so a bank left over does not keep
  // turning the jet off it. The roll is asked no faster than it can be stopped (stoppableRate).
  const lean = Math.atan2(e.yaw, Math.max(e.pitch, 0) + NOSE_AIM_BANK_SOFT) * clamp(1 + e.pitch / NOSE_AIM_BANK_SOFT, 0, 1);
  const levelW = 1 - smoothstep(NOSE_AIM_BANK_SOFT, 4 * NOSE_AIM_BANK_SOFT, e.total);
  const bankErr = clamp(lean + -fm.bank * DEG * levelW * 0.5, -Math.PI, Math.PI);
  // (the FBW's stick-to-roll-rate scale: the stick asks a share of this)
  const pMax = s.rollRate * DEG * (1 - 0.55 * smoothstep(15 * DEG, 38 * DEG, Math.abs(fm.alpha)));
  const pDes = stoppableRate(bankErr, NOSE_AIM_TAU_ROLL, fm.rollAccAvail * NOSE_AIM_BRAKE, pMax);
  c.roll = clamp(pDes / Math.max(pMax, 1e-3), -1, 1);

  // --- pitch: the nose answers the angle of attack at once (the path follows slowly), so ask the FBW for the AoA
  // that puts the nose on the aim: today's AoA plus the nose's pitch error, damped by the nose's pitch rate. The
  // stick asks the FBW for G, and the FBW turns G into AoA through the lift curve: go back the same way. Nothing
  // holds the height: held on the aim, a slow jet sinks.
  const q = fm.pitchRate * DEG;
  const aDes = fm.alpha + NOSE_AIM_KP * e.pitch - NOSE_AIM_KD * q;
  const W = fm.mass * G0;
  const qS = fm.qbar * s.wingArea;
  const nDes = (fm.clOf(aDes, fm.mach) * qS) / Math.max(W, 1);
  const gamma = Math.asin(clamp(fm.vel.y / V, -1, 1));
  const nNeutral = Math.cos(gamma) * Math.cos(fm.bank * DEG);
  const gMax = opt.gOverride ? s.gOverride : s.gLimit;
  const pitch = nDes >= nNeutral ? (nDes - nNeutral) / Math.max(0.2, gMax - nNeutral) : -(nNeutral - nDes) / Math.max(0.2, nNeutral - s.gNeg);
  c.pitch = clamp(pitch, -1, 1);

  // --- yaw: the rudder takes the last few degrees sideways (wings steady), damped by the yaw rate
  const r = fm.yawRate * DEG;
  // GUESS (tuned in the tests): full rudder at 5 degrees off, damped by the yaw rate
  const yawCmd = e.yaw / (5 * DEG) - r * 1.5;
  // (a touch only: the bank does the turning; the rudder steadies the last degree or two)
  c.yaw = clamp((opt.rudder ?? 0) + clamp(yawCmd, -1, 1) * 0.3, -1, 1);
}
