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
 * damping on the nose's pitch rate (s; 1.3 from 1: the nose stops sooner at the end of a hard pull) */
export const NOSE_AIM_KP = 1;
export const NOSE_AIM_KD = 1.3;
/** GUESS (tuned in the tests): the share of the available roll acceleration the roll's stop is planned with */
export const NOSE_AIM_BRAKE = 0.3;
/** GUESS (tuned in the tests): how soft the roll is near the aim (rad: an aim this far to the side of the nose asks
 * 45 degrees of roll) */
export const NOSE_AIM_BANK_SOFT = 3 * DEG;

// Low-speed stability: only while the jet is slow AND wobbling (its roll rate swinging one way and back), the roll is
// damped and the lean softened until the wobble dies down. Fast, or steady, it does nothing.
/** GUESS (tuned in the tests): a roll rate (deg/s) this big counts as a swing */
export const WOBBLE_RATE = 6;
/** GUESS: how much each swing from one way to the other adds to the wobble (0..1), and how fast it fades (s) */
export const WOBBLE_KICK = 0.6;
export const WOBBLE_FADE = 3;
/** GUESS: "slow": full help below the first speed (kt, calibrated), none above the second */
export const WOBBLE_SLOW: [number, number] = [220, 300];
/** GUESS (tuned in the tests): how far ahead (s) the roll looks at where the jet's turning is taking the aim */
export const NOSE_AIM_LEAD = 0.4;
/** GUESS (tuned in the tests): below this speed (kt, calibrated) the lead grows in proportion (150 kt: twice) ... */
export const LEAD_SLOW_KTS = 300;
/** GUESS: ... up to this many times NOSE_AIM_LEAD */
export const LEAD_SLOW_MAX = 3;
/** GUESS (tuned in the tests): the lead fades out between these errors (deg) */
export const LEAD_FADE: [number, number] = [45, 90];
/** GUESS (tuned in the tests): the share of the sideslip that would put the nose on the aim the rudder asks */
export const NOSE_AIM_RUDDER = 0.5;
/** GUESS: the rudder fades out between these errors (deg): a big turn is flown coordinated */
export const RUDDER_FADE: [number, number] = [8, 20];
/** GUESS: the most (rad/s) the aim is taken to cross the nose: a respawned jet's stale axes give no wild lead */
const LEAD_RATE_MAX = 2;
/** GUESS: axes older than this (ms, real time) are not last frame's: no lead from them */
const AXES_STALE_MS = 250;
/** each jet's axes last frame, and when (performance.now(), ms) */
const lastAxesOf = new WeakMap<object, { fwd: THREE.Vector3; up: THREE.Vector3; right: THREE.Vector3; at: number }>();
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** each jet's wobble: the last swing's direction and the level (0..1) */
const wobbleOf = new WeakMap<object, { sign: number; level: number }>();

/** the wobble after this frame: a swing from one way to the other adds WOBBLE_KICK, it fades over WOBBLE_FADE */
export function wobbleStep(w: { sign: number; level: number }, rollRateDeg: number, dt: number): void {
  const sg = Math.abs(rollRateDeg) > WOBBLE_RATE ? Math.sign(rollRateDeg) : 0;
  w.level *= Math.exp(-Math.max(0, dt) / WOBBLE_FADE);
  if (sg !== 0) {
    if (w.sign !== 0 && sg !== w.sign) w.level = Math.min(1, w.level + WOBBLE_KICK);
    w.sign = sg;
  }
}

/** how much low-speed help: the wobble's level, scaled by how slow (0 fast, 1 slow) */
export function stabilityHelp(level: number, casKts: number): number {
  return clamp(level, 0, 1) * (1 - smoothstep(WOBBLE_SLOW[0], WOBBLE_SLOW[1], casKts));
}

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
export function noseAim(ac: Aircraft, aim: THREE.Vector3, opt: { gOverride: boolean; rudder?: number; dt?: number }): void {
  const fm = ac.fm;
  const s = ac.spec;
  const c = ac.controls;
  const e = noseError(fm.fwd, fm.up, fm.right, aim);
  const V = Math.max(fm.vel.length(), 30);
  // (the low-speed stability help: 0 unless slow and wobbling)
  let wob = wobbleOf.get(ac);
  if (!wob) wobbleOf.set(ac, (wob = { sign: 0, level: 0 }));
  wobbleStep(wob, fm.rollRate, opt.dt ?? 1 / 60);
  const help = stabilityHelp(wob.level, fm.cas / 0.5144);
  const soft = NOSE_AIM_BANK_SOFT * (1 + 12 * help);

  // --- roll: lean the lift toward the aim, so the pull (below) moves the nose onto it. Measured from the nose (the
  // jet's own frame): roll the whole way that puts the aim's side above the nose -- banked right with the aim to the
  // left, it rolls left through level and on -- softened near the aim by NOSE_AIM_BANK_SOFT (it never flips side to
  // side as the nose passes the aim). Only an aim mostly BELOW the nose (a dive) gets no lean: there it pushes. Close
  // to the aim the wings ease level, so a bank left over does not keep turning the jet off it. The roll is asked no
  // faster than it can be stopped (stoppableRate).
  // Lead: lean toward where the aim WILL be, NOSE_AIM_LEAD seconds on at the rate the jet's own turning is moving it
  // across the nose (measured against last frame's axes, so a flick of the mouse adds no kick). Without it the jet
  // arrived still banked and kept turning past the aim, then rocked back: the wobble in turns and when slow.
  const dt = Math.max(opt.dt ?? 1 / 60, 1e-3);
  let prev = lastAxesOf.get(ac);
  let dYaw = 0, dPitch = 0;
  const now = performance.now();
  // (axes from more than a moment ago -- mouse aim just taken back from the keys, a pause, a respawn -- give no lead)
  if (prev && now - prev.at < AXES_STALE_MS) {
    const ep = noseError(prev.fwd, prev.up, prev.right, aim);
    dYaw = clamp(wrapPi(e.yaw - ep.yaw) / dt, -LEAD_RATE_MAX, LEAD_RATE_MAX);
    dPitch = clamp(wrapPi(e.pitch - ep.pitch) / dt, -LEAD_RATE_MAX, LEAD_RATE_MAX);
  }
  if (!prev) lastAxesOf.set(ac, (prev = { fwd: new THREE.Vector3(), up: new THREE.Vector3(), right: new THREE.Vector3(), at: 0 }));
  prev.at = now;
  prev.fwd.copy(fm.fwd);
  prev.up.copy(fm.up);
  prev.right.copy(fm.right);
  // Slow, the jet answers more slowly, so it looks further ahead: NOSE_AIM_LEAD at LEAD_SLOW_KTS and above, longer
  // in proportion below (up to LEAD_SLOW_MAX times). Far from the aim the lead fades out (LEAD_FADE): there the jet
  // should simply roll and pull.
  const leadT = NOSE_AIM_LEAD * clamp(LEAD_SLOW_KTS / Math.max(fm.cas / 0.5144, 1), 1, LEAD_SLOW_MAX);
  const lead = leadT * (1 - smoothstep(LEAD_FADE[0] * DEG, LEAD_FADE[1] * DEG, e.total));
  const eYaw = e.yaw + lead * dYaw, ePitch = e.pitch + lead * dPitch;
  const eTotal = Math.hypot(eYaw, ePitch);
  const mostlyBelow = smoothstep(1, 3, -ePitch / Math.max(Math.abs(eYaw), 1e-4));
  // (an aim a little BELOW the nose -- the nose slid past it at the end of a hard turn -- leans as gently as one the
  // same distance above: before, it leaned as if level with the nose, over-banked, and rocked the jet)
  const lean = Math.atan2(eYaw, Math.abs(ePitch) + soft) * (1 - mostlyBelow);
  const levelW = 1 - smoothstep(soft, 4 * soft, eTotal);
  const bankErr = clamp(lean + -fm.bank * DEG * levelW * (0.5 + 0.5 * help), -Math.PI, Math.PI);
  // (the FBW's stick-to-roll-rate scale: the stick asks a share of this)
  const pMax = s.rollRate * DEG * (1 - 0.55 * smoothstep(15 * DEG, 38 * DEG, Math.abs(fm.alpha)));
  // (wobbling slow: the roll is damped against its own rate as well)
  const pDes = stoppableRate(bankErr, NOSE_AIM_TAU_ROLL, fm.rollAccAvail * NOSE_AIM_BRAKE, pMax) - fm.rollRate * DEG * 1.5 * help;
  c.roll = clamp(pDes / Math.max(pMax, 1e-3), -1, 1);

  // --- pitch: the nose answers the angle of attack at once (the path follows slowly), so ask the FBW for the AoA
  // that puts the nose on the aim: today's AoA plus the nose's pitch error, damped by the nose's pitch rate. The
  // stick asks the FBW for G, and the FBW turns G into AoA through the lift curve: go back the same way. Nothing
  // holds the height: held on the aim, a slow jet sinks.
  // Never past the jet's AoA limit: the lift curve peaks there and falls beyond it (clOf), so an aim far off the
  // nose (a big turn) used to ask LESS G than a near one. Capped, a big error pulls as hard as the jet can.
  const q = fm.pitchRate * DEG;
  const aDes = Math.min(fm.alpha + NOSE_AIM_KP * e.pitch - NOSE_AIM_KD * q, s.alphaMaxDeg * DEG);
  const W = fm.mass * G0;
  const qS = fm.qbar * s.wingArea;
  const nDes = (fm.clOf(aDes, fm.mach) * qS) / Math.max(W, 1);
  const gamma = Math.asin(clamp(fm.vel.y / V, -1, 1));
  const nNeutral = Math.cos(gamma) * Math.cos(fm.bank * DEG);
  const gMax = opt.gOverride ? s.gOverride : s.gLimit;
  const pitch = nDes >= nNeutral ? (nDes - nNeutral) / Math.max(0.2, gMax - nNeutral) : -(nNeutral - nDes) / Math.max(0.2, nNeutral - s.gNeg);
  c.pitch = clamp(pitch, -1, 1);

  // --- yaw: the rudder takes the last few degrees sideways. The FBW reads the pedals as a sideslip to hold (full
  // pedal: 7 degrees slow, less fast; FlightModel.step's betaMax) and keeps a turn coordinated by itself, so ask the
  // sideslip that would put the nose on where the aim will be (the lead, above), a share of it only (the bank does
  // the turning), and none in a big turn. (v2 damped the rudder against the yaw rate instead: in a steady turn that
  // held the jet in a sideslip, and the sideslip rocked the wings.)
  const betaMax = 7 * DEG * clamp(14000 / Math.max(fm.qbar, 1), 0.2, 1);
  const rudW = 1 - smoothstep(RUDDER_FADE[0] * DEG, RUDDER_FADE[1] * DEG, e.total);
  c.yaw = clamp((opt.rudder ?? 0) + clamp(eYaw / betaMax, -1, 1) * NOSE_AIM_RUDDER * rudW, -1, 1);
}
