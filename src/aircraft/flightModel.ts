// Flight dynamics for the three fighters.
//
// Translational motion is fully force based (lift, drag, thrust, side force,
// gravity) so energy management is real: pulling G bleeds speed, climbing
// trades speed for height, and top speed / ceiling emerge from thrust vs.
// drag at altitude. Rotation follows the fly-by-wire control laws of these
// jets: the stick commands load factor (limited by the G limiter and the AoA
// limiter), roll rate about the velocity vector, and sideslip via rudder.
// The FBW holds 1G-corrected flight path with the stick released.
// The aircraft flies through the air mass: wind and turbulence (and on the
// runway the headwind), plus the wake and jet wash of other aircraft.

import * as THREE from 'three';
import { AircraftSpec, STORES, StoreType, SLEIGH_CRUISE, SLEIGH_MACH, SLEIGH_TURN_G, SLEIGH_BOOST_TURN_G, SLEIGH_CLIMB, SLEIGH_MIN_TURN } from './specs';
import { atmosphere, AtmoState, casFromTas } from '../core/atmosphere';
import { G0, DEG, FT, LBF } from '../core/constants';
import { clamp, smoothstep, lerp } from '../core/math';
import { groundSurface, Surface } from '../world/ground';
import { Carrier, CARRIERS } from '../world/carriers';
import { KT } from '../core/constants';
import { windAt } from '../core/weather';
import { WaterImpact, WaterWorld } from './waterImpact';
import { jadeSea, seaHeight } from '../world/seaWaves';
import { terrainHeight } from '../world/terrain';

export interface FlightControls {
  /** +1 = full aft stick (nose up) */
  pitch: number;
  /** +1 = full right */
  roll: number;
  /** +1 = right rudder */
  yaw: number;
  /** throttle lever 0..1 idle..MIL, 1..1.1 afterburner */
  throttle: number;
  speedbrake: boolean;
  gearDown: boolean;
  /**
   * Flap lever (down = true). Left out, the flaps follow the gear lever as they always have
   * (AI pilots, auto-fly, the airshow); the player's own lever sets it.
   */
  flaps?: boolean;
  /** 0..1 wheel brakes */
  wheelBrake: number;
  /** G-limiter override (paddle switch) */
  gOverride: boolean;
  /** Santa's sleigh only: vertical lift, +1 climb .. -1 descend (the climb / descend keys) */
  lift?: number;
  /** Santa's sleigh only: the mouse-aim direction (world, unit) to point the nose at; null: the stick flies it */
  aim?: THREE.Vector3 | null;
}

/** calibrated airspeed (kt) above which lowered flaps retract by themselves */
export const FLAP_BLOWUP_KTS = 250;

export function neutralControls(): FlightControls {
  return { pitch: 0, roll: 0, yaw: 0, throttle: 0.75, speedbrake: false, gearDown: false, wheelBrake: 0, gOverride: false };
}

export interface FmDamage {
  pitchBias?: number;
  thrust: [number, number];
  lift: number;
  rollBias: number;
  control: number;
  drag: number;
}

const _atm: AtmoState = { T: 0, p: 0, rho: 0, a: 0, sigma: 0, delta: 0 };
const _vb = new THREE.Vector3();
const _vhat = new THREE.Vector3();
const _lift = new THREE.Vector3();
const _side = new THREE.Vector3();
const _acc = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _tmp2 = new THREE.Vector3();
const _qInv = new THREE.Quaternion();
const _dq = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _surf: Surface = { h: 0, kind: 'terrain', field: null };
const _air = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _yUp = new THREE.Vector3(0, 1, 0);
const _nrm = new THREE.Vector3();
const _qTilt = new THREE.Quaternion();
const _cw = { x: 0, z: 0 };
const _cl = { u: 0, v: 0 };
/** the Jade sea for a wreck going into it: the moving surface and the bottom */
const SEA_WORLD: WaterWorld = {
  surface: (x, z) => seaHeight(x, z, Math.max(0, -terrainHeight(x, z))),
  floor: (x, z) => terrainHeight(x, z),
};

/** half-width of the landing area in which the hook can take a wire (m) */
const LANDING_HALF_WIDTH = 14;
/** Catapult runout: rolling out after the trap (m), and how far behind the main gear the hook point trails (m). */
const TRAP_RUNOUT = 92;
const HOOK_AFT = 4.6;
/** salute: how long full power is held on the catapult before the shot (s) */
const CAT_SALUTE = 1.6;

/** A jet on a catapult: hooked up and holding, or being thrown down the stroke. */
export interface CatState {
  carrier: Carrier;
  idx: number;
  phase: 'hold' | 'stroke';
  /** full power held (s) */
  t: number;
  /** stroke: distance run (m), speed relative to the deck (m/s), the catapult's push (m/s²) */
  s: number;
  v: number;
  a: number;
}

/** A jet caught by an arresting wire. */
export interface TrapState {
  carrier: Carrier;
  wire: number;
  phase: 'arrest' | 'rollback';
  decel: number;
  t: number;
}

/**
 * Rotational data per airframe: moments of inertia (kg m^2) at a reference
 * mass, and non-dimensional stability / control derivatives (per radian;
 * control powers are the coefficient at full deflection).
 */
interface AeroData {
  refMass: number;
  ixx: number;
  iyy: number;
  izz: number;
  cyB: number;
  cm0: number;
  /** static pitch stability (negative = stable; the Typhoon is unstable) */
  cmA: number;
  cmQ: number;
  cmD: number;
  clP: number;
  clB: number;
  clR: number;
  clD: number;
  cnB: number;
  cnR: number;
  cnP: number;
  cnD: number;
  /** adverse yaw from the roll surfaces */
  cnDa: number;
  /** engine lateral offset (m) */
  engineArm: number;
  /** actuator rates (full travel per second) */
  rateE: number;
  rateA: number;
  rateR: number;
}

const AERO: Record<string, AeroData> = {
  F15EX: { refMass: 21000, ixx: 36000, iyy: 200000, izz: 225000, cyB: -1.0, cm0: 0, cmA: -0.22, cmQ: -5, cmD: 0.34, clP: -0.35, clB: -0.09, clR: 0.07, clD: 0.056, cnB: 0.13, cnR: -0.33, cnP: -0.03, cnD: 0.036, cnDa: -0.006, engineArm: 0.64, rateE: 2.6, rateA: 4, rateR: 3 },
  FA18EF: { refMass: 19000, ixx: 40000, iyy: 230000, izz: 260000, cyB: -1.0, cm0: 0, cmA: -0.12, cmQ: -5, cmD: 0.37, clP: -0.33, clB: -0.08, clR: 0.07, clD: 0.058, cnB: 0.12, cnR: -0.32, cnP: -0.03, cnD: 0.04, cnDa: -0.006, engineArm: 0.56, rateE: 2.6, rateA: 4, rateR: 3 },
  SU35: { refMass: 24000, ixx: 42000, iyy: 235000, izz: 265000, cyB: -1.0, cm0: 0, cmA: 0.03, cmQ: -5, cmD: 0.34, clP: -0.33, clB: -0.08, clR: 0.07, clD: 0.055, cnB: 0.12, cnR: -0.32, cnP: -0.03, cnD: 0.038, cnDa: -0.006, engineArm: 1.1, rateE: 2.8, rateA: 4, rateR: 3 },
  RAFALE: { refMass: 14000, ixx: 16000, iyy: 115000, izz: 128000, cyB: -0.95, cm0: 0, cmA: 0.09, cmQ: -4.6, cmD: 0.34, clP: -0.3, clB: -0.07, clR: 0.06, clD: 0.052, cnB: 0.11, cnR: -0.3, cnP: -0.03, cnD: 0.032, cnDa: -0.005, engineArm: 0.45, rateE: 3.1, rateA: 4.6, rateR: 3 },
  F22: { refMass: 27000, ixx: 42000, iyy: 250000, izz: 280000, cyB: -1.0, cm0: 0, cmA: -0.04, cmQ: -5, cmD: 0.34, clP: -0.33, clB: -0.08, clR: 0.07, clD: 0.055, cnB: 0.12, cnR: -0.32, cnP: -0.03, cnD: 0.036, cnDa: -0.006, engineArm: 0.5, rateE: 2.8, rateA: 4, rateR: 3 },
  MIG31: { refMass: 36000, ixx: 55000, iyy: 360000, izz: 400000, cyB: -1.05, cm0: 0, cmA: -0.3, cmQ: -6, cmD: 0.3, clP: -0.38, clB: -0.1, clR: 0.07, clD: 0.045, cnB: 0.15, cnR: -0.36, cnP: -0.03, cnD: 0.034, cnDa: -0.006, engineArm: 0.85, rateE: 2.2, rateA: 3.2, rateR: 2.6 },
  SR71: { refMass: 50000, ixx: 160000, iyy: 1500000, izz: 1650000, cyB: -0.9, cm0: 0, cmA: -0.18, cmQ: -7, cmD: 0.5, clP: -0.3, clB: -0.06, clR: 0.06, clD: 0.04, cnB: 0.12, cnR: -0.34, cnP: -0.02, cnD: 0.03, cnDa: -0.004, engineArm: 3.8, rateE: 1.8, rateA: 2.2, rateR: 2 },
  // short wings and big wedge tails: little roll inertia, strong weathercock stability
  X15: { refMass: 12000, ixx: 6000, iyy: 95000, izz: 98000, cyB: -1.1, cm0: 0, cmA: -0.16, cmQ: -6, cmD: 0.42, clP: -0.3, clB: -0.05, clR: 0.05, clD: 0.05, cnB: 0.16, cnR: -0.42, cnP: -0.02, cnD: 0.045, cnDa: -0.004, engineArm: 0, rateE: 2.4, rateA: 3, rateR: 3 },
  // relaxed static stability (unstable in pitch, the FBW holds it), light and low inertia: the fastest roll here
  F16C: { refMass: 11500, ixx: 12900, iyy: 75700, izz: 85600, cyB: -0.95, cm0: 0, cmA: 0.06, cmQ: -4.4, cmD: 0.33, clP: -0.29, clB: -0.07, clR: 0.06, clD: 0.056, cnB: 0.12, cnR: -0.3, cnP: -0.03, cnD: 0.034, cnDa: -0.005, engineArm: 0, rateE: 3.1, rateA: 5.2, rateR: 3 },
  // one big engine on the centre line; a deep body with lots of pitch inertia, a little slower to roll
  // Su-35 heritage, a little lighter; all-moving fins
  SU57: { refMass: 25000, ixx: 40000, iyy: 230000, izz: 260000, cyB: -1.0, cm0: 0, cmA: 0.05, cmQ: -5, cmD: 0.35, clP: -0.33, clB: -0.08, clR: 0.07, clD: 0.056, cnB: 0.12, cnR: -0.32, cnP: -0.03, cnD: 0.042, cnDa: -0.006, engineArm: 0.95, rateE: 2.9, rateA: 4.2, rateR: 3.2 },
  // light and small: lowest inertia of the deltas, close-coupled canards
  GRIPEN: { refMass: 11000, ixx: 9000, iyy: 70000, izz: 78000, cyB: -0.95, cm0: 0, cmA: 0.08, cmQ: -4.4, cmD: 0.34, clP: -0.29, clB: -0.07, clR: 0.06, clD: 0.054, cnB: 0.11, cnR: -0.3, cnP: -0.03, cnD: 0.032, cnDa: -0.005, engineArm: 0, rateE: 3.1, rateA: 5, rateR: 3 },
  // a long canard delta: big pitch inertia, close-coupled canards for pitch authority, 3D vectoring
  J20: { refMass: 26000, ixx: 38000, iyy: 245000, izz: 275000, cyB: -1.0, cm0: 0, cmA: 0.06, cmQ: -5, cmD: 0.36, clP: -0.32, clB: -0.08, clR: 0.07, clD: 0.054, cnB: 0.12, cnR: -0.32, cnP: -0.03, cnD: 0.04, cnDa: -0.006, engineArm: 0.95, rateE: 2.9, rateA: 4.0, rateR: 3.0 },
  // one big engine on the centre line in a deep, wide body: a little more inertia than the Viper, and strong
  // high-AoA stability (the FBW lets it fly at 50 degrees) -- GUESS
  F35A: { refMass: 18000, ixx: 21000, iyy: 150000, izz: 165000, cyB: -1.0, cm0: 0, cmA: -0.05, cmQ: -4.8, cmD: 0.34, clP: -0.31, clB: -0.08, clR: 0.06, clD: 0.052, cnB: 0.12, cnR: -0.31, cnP: -0.03, cnD: 0.036, cnDa: -0.005, engineArm: 0, rateE: 2.9, rateA: 4.4, rateR: 3 },
  TYPHOON: { refMass: 15000, ixx: 18000, iyy: 130000, izz: 145000, cyB: -0.95, cm0: 0, cmA: 0.08, cmQ: -4.5, cmD: 0.33, clP: -0.3, clB: -0.07, clR: 0.06, clD: 0.05, cnB: 0.11, cnR: -0.3, cnP: -0.03, cnD: 0.032, cnDa: -0.005, engineArm: 0.5, rateE: 3.0, rateA: 4.5, rateR: 3 },
};

/** (the reaction-control jets fly above the air, where nothing stalls) */
function space0(qbar: number): boolean {
  return qbar > 600;
}

export class FlightModel {
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  readonly quat = new THREE.Quaternion();
  readonly fwd = new THREE.Vector3(0, 0, -1);
  readonly up = new THREE.Vector3(0, 1, 0);
  readonly right = new THREE.Vector3(1, 0, 0);
  readonly accel = new THREE.Vector3();

  // air data
  alpha = 0;
  beta = 0;
  mach = 0;
  tas = 0;
  cas = 0;
  qbar = 0;
  rho = 1.225;
  soundSpeed = 340;
  /** pilot-felt normal load factor */
  nz = 1;
  ny = 0;
  gamma = 0;
  bank = 0;
  pitchAngle = 0;
  heading = 0;
  vs = 0;
  agl = 1000;
  cl = 0;
  cd = 0;
  /** ground speed (m/s, horizontal) */
  gs = 0;
  // rates (deg/s)
  rollRate = 0;
  pitchRate = 0;
  /** the pitch and roll acceleration the controls can make right now (rad/s^2; falls with airspeed): for the mouse aim */
  pitchAccAvail = 0;
  rollAccAvail = 0;
  yawRate = 0;
  /** body angular rates (rad/s): roll right, pitch up, yaw right */
  pRate = 0;
  qRate = 0;
  rRate = 0;
  /** control-surface deflections the FBW is using (-1..1): stabilator, roll, rudder */
  readonly defl = { e: 0, a: 0, r: 0 };
  private dCmd = { e: 0, a: 0, r: 0 };
  /**
   * Thrust-vectoring nozzle deflection (radians; Su-35S only): pitch (+ nose
   * up) and yaw (+ nose right), plus the differential that rolls the jet.
   */
  readonly nozzle = { p: 0, y: 0, roll: 0 };
  private nCmdF = 1;
  /** true when the jet is out of controlled flight (stalled / spinning) */
  departed = false;
  /**
   * Buffet (0..1): the airflow breaking up over the airframe. It builds from
   * well short of the AoA limit, in the transonic band where shocks dance on
   * the wing, and with the speedbrake or gear out at speed. It shakes the jet
   * for real: small random pitch, roll and yaw moments and a jittery load factor.
   */
  buffet = 0;
  /** filtered noise driving the buffet (pitch, roll, yaw, lift) */
  private bn = [0, 0, 0, 0];
  /** the wing that drops past the stall (+1 right, -1 left) and how far it has gone (0..1) */
  private dropSign = 0;
  private dropK = 0;
  private dropT = 0;
  /** wind + turbulence at the aircraft (world m/s) */
  readonly windVel = new THREE.Vector3();
  private t = Math.random() * 100;
  private rockPhase = Math.random() * 6;
  private lastGustY = 0;
  /** per-engine thrust (N), for asymmetric-thrust yaw */
  readonly engThrust: number[] = [0, 0];
  /** extra roll/yaw inertia from stores far out on the wings */
  storeRollInertia = 0;
  /** gun recoil while firing (N, acts aft along the gun line) */
  gunRecoil = 0;
  /**
   * Another jet's wake / jet wash at this aircraft, set every step by the
   * simulation: vertical gust (m/s) and rolling acceleration (rad/s^2).
   */
  wakeGust = 0;
  wakeRoll = 0;

  // propulsion
  readonly rpm: number[];
  readonly ab: number[];
  private abDelay: number[];
  thrust = 0;
  fuelFlow = 0;
  fuelInternal: number;
  fuelExternal = 0;
  fuelExternalCap = 0;
  readonly engineOut: boolean[];
  throttleLever = 0.75;

  // configuration
  storeMass = 0;
  storeCd = 0;
  ammoMass = 0;
  gearPos = 0;
  /** landing flaps 0 up .. 1 down */
  flapPos = 0;
  /** set once step() has run: a puppet (replay, airshow, online) never steps, and shows its flaps with its gear */
  flapLive = false;
  speedbrakePos = 0;
  gOverrideActive = false;

  // carrier operations
  /** on a catapult (null when not) */
  cat: CatState | null = null;
  /** in the wire (null when not) */
  trap: TrapState | null = null;
  /** the tailhook is down */
  hookDown = false;
  /** where the hook point was last step along the landing axis of the nearest carrier */
  private hookPrev: { c: Carrier; s: number } | null = null;
  /** counters the game watches for calls: catapult shots, traps, bolters */
  catShots = 0;
  traps = 0;
  bolters = 0;
  /** the last trap: which wire (1-4), sink rate (m/s) at touchdown and a landing grade */
  lastTrap = { wire: 0, sink: 0, grade: '' };
  /** the hook touched down on the landing area and has not caught a wire yet */
  private boltering = false;
  /** the deck's surface normal while on a deck (for the jet's attitude) */
  private deckN: { x: number; z: number } | null = null;
  /** the kind of surface under the wheels on the previous ground step */
  private prevKind: Surface['kind'] = 'terrain';

  // ground
  onGround = false;
  /** 1 while the takeoff / landing law flies the jet, fading to 0 after it hands over */
  private gearLawFade = 0;
  groundPitch = 0;
  /**
   * Landing-gear suspension: the oleo struts as springs and dampers. Heave is how far
   * the jet sits down on them (m), pitch and roll how it rocks on them (deg). They
   * squash on touchdown, the nose dips under the brakes and squats back under power,
   * the jet leans out of a fast turn, and runway joints and rough ground jolt it.
   */
  readonly sus = { h: 0, hv: 0, p: 0, pv: 0, r: 0, rv: 0 };
  private susDist = 0;
  private susV = 0;
  surfaceKind: Surface['kind'] = 'terrain';
  surfaceField: Surface['field'] = null;
  groundHeight = 0;

  // status
  crashed = false;
  crashCause = '';
  /** the Jade sea only: a crash into the water, the wreck breaking the surface and sinking (null otherwise) */
  water: WaterImpact | null = null;
  hardLanding = 0;
  /** incremented on every touchdown; details of the last one */
  touchdowns = 0;
  lastTouchdown = { sink: 0, tas: 0, bank: 0, pitch: 0, x: 0, z: 0, heading: 0 };
  overG = 0;
  structuralFailure = false;
  stallWarning = false;
  readonly damage: FmDamage = { thrust: [1, 1], lift: 1, rollBias: 0, control: 1, drag: 0, pitchBias: 0 };

  constructor(readonly spec: AircraftSpec) {
    this.fuelInternal = spec.internalFuel;
    this.rpm = new Array(spec.engines).fill(0.75);
    this.ab = new Array(spec.engines).fill(0);
    this.abDelay = new Array(spec.engines).fill(0);
    this.engineOut = new Array(spec.engines).fill(false);
  }

  get mass(): number {
    return this.spec.emptyMass + this.fuelInternal + this.fuelExternal + this.storeMass + this.ammoMass + 180 * this.spec.crew;
  }

  get fuelTotal(): number {
    return this.fuelInternal + this.fuelExternal;
  }

  get afterburner(): number {
    let s = 0;
    for (const a of this.ab) s += a;
    return s / this.ab.length;
  }

  get altitudeFt(): number {
    return this.pos.y / FT;
  }

  setStores(stores: StoreType[], externalFuel: number): void {
    let m = 0,
      cd = 0;
    for (const s of stores) {
      m += STORES[s].mass;
      cd += STORES[s].dragCd;
    }
    this.storeMass = m;
    this.storeCd = cd;
    this.fuelExternalCap = externalFuel;
  }

  /** Place the aircraft in flight. */
  setAirborne(pos: THREE.Vector3, headingDeg: number, speed: number, pitchDeg = 0): void {
    this.pos.copy(pos);
    _euler.set(pitchDeg * DEG, -headingDeg * DEG, 0, 'YXZ');
    this.quat.setFromEuler(_euler);
    this.updateAxes();
    this.vel.copy(this.fwd).multiplyScalar(speed);
    this.onGround = false;
    this.resetSus();
    this.releaseCat();
    this.trap = null;
    this.hookDown = false;
    this.deckN = null;
    this.gearPos = 0;
    this.flapPos = 0;
    this.crashed = false;
    this.water = null;
    for (let i = 0; i < this.rpm.length; i++) this.rpm[i] = 0.85;
    this.throttleLever = 0.85;
    this.alpha = 0;
    this.resetRates(1);
  }

  /** Park on the ground (runway start). */
  setOnGround(pos: THREE.Vector3, headingDeg: number): void {
    groundSurface(pos.x, pos.z, _surf);
    this.pos.set(pos.x, _surf.h + this.spec.gear.height, pos.z);
    this.heading = headingDeg;
    this.groundPitch = 0;
    this.resetSus();
    this.susV = 0;
    this.releaseCat();
    this.trap = null;
    this.hookDown = false;
    this.surfaceKind = this.prevKind = _surf.kind;
    this.surfaceField = _surf.field;
    this.deckN = _surf.kind === 'deck' ? { x: _surf.nx ?? 0, z: _surf.nz ?? 0 } : null;
    this.buildGroundQuat();
    this.vel.set(_surf.vx ?? 0, _surf.vy ?? 0, _surf.vz ?? 0);
    this.onGround = true;
    this.gearPos = 1;
    this.flapPos = 1;
    this.crashed = false;
    this.water = null;
    for (let i = 0; i < this.rpm.length; i++) this.rpm[i] = 0.2;
    this.throttleLever = 0;
  }

  private resetSus(): void {
    const u = this.sus;
    u.h = u.hv = u.p = u.pv = u.r = u.rv = 0;
    this.susDist = 0;
  }

  private resetRates(n: number): void {
    this.pRate = 0;
    this.qRate = 0;
    this.rRate = 0;
    this.defl.e = this.defl.a = this.defl.r = 0;
    this.dCmd.e = this.dCmd.a = this.dCmd.r = 0;
    this.nCmdF = n;
    this.departed = false;
  }

  private buildGroundQuat(): void {
    _euler.set((this.groundPitch + this.sus.p) * DEG, -this.heading * DEG, -this.sus.r * DEG, 'YXZ');
    this.quat.setFromEuler(_euler);
    // on a carrier the jet sits on the pitching, rolling deck
    if (this.deckN) {
      _nrm.set(this.deckN.x, 1, this.deckN.z).normalize();
      _qTilt.setFromUnitVectors(_yUp, _nrm);
      this.quat.premultiply(_qTilt);
    }
    this.updateAxes();
  }

  /** Hook up to catapult `idx` of a carrier: the jet sits on the shuttle, holding. */
  attachCat(c: Carrier, idx: number): void {
    this.releaseCat();
    this.cat = { carrier: c, idx, phase: 'hold', t: 0, s: 0, v: 0, a: 0 };
    c.catBusy[idx] = this;
    this.trap = null;
    this.hookDown = false;
    this.placeOnCat(0);
    this.onGround = true;
    this.gearPos = 1;
    this.flapPos = 1;
    this.crashed = false;
    this.water = null;
  }

  /** Let go of the catapult (launched, or moved off it). */
  releaseCat(): void {
    const k = this.cat;
    if (!k) return;
    if (k.carrier.catBusy[k.idx] === this) k.carrier.catBusy[k.idx] = null;
    this.cat = null;
  }

  /** Put the jet on its catapult, `s` metres down the stroke, nose wheel on the shuttle. */
  private placeOnCat(s: number): void {
    const k = this.cat!;
    const cv = k.carrier;
    const cat = cv.layout.cats[k.idx];
    const off = cat.off * DEG;
    const su = cat.u + Math.cos(off) * s, sv = cat.v + Math.sin(off) * s;
    this.heading = cv.catHeading(k.idx);
    const hr = this.heading * DEG;
    const nose = Math.abs(this.spec.gear.nose);
    cv.toWorld(su, sv, _cw);
    const x = _cw.x - Math.sin(hr) * nose, z = _cw.z + Math.cos(hr) * nose;
    groundSurface(x, z, _surf);
    const h = _surf.kind === 'deck' ? _surf.h : cv.deckY(su, sv);
    this.pos.set(x, h + this.spec.gear.height, z);
    this.surfaceKind = this.prevKind = 'deck';
    this.surfaceField = cv.f;
    this.groundHeight = h;
    this.deckN = { x: _surf.nx ?? 0, z: _surf.nz ?? 0 };
    this.buildGroundQuat();
  }

  updateAxes(): void {
    this.fwd.set(0, 0, -1).applyQuaternion(this.quat);
    this.up.set(0, 1, 0).applyQuaternion(this.quat);
    this.right.set(1, 0, 0).applyQuaternion(this.quat);
  }

  // -------------------------------------------------------------------------
  // Aerodynamic model
  // -------------------------------------------------------------------------

  private clAlphaAt(M: number): number {
    const s = this.spec;
    if (M < 1.05) return s.clAlpha * (1 + 0.25 * smoothstep(0.3, 0.95, M));
    const sup = Math.min(1, 1.2 / Math.sqrt(M * M - 1));
    return s.clAlpha * 1.25 * sup;
  }

  private clMaxEff(M: number): number {
    const s = this.spec;
    let c = s.clMax * this.damage.lift;
    c *= 1 + 0.12 * this.flapPos;
    c *= 1 - 0.28 * smoothstep(0.85, 1.35, M);
    return c;
  }

  /** Lift the landing flaps add at zero angle of attack, slow. */
  private flapCl0(M: number): number {
    const f = this.spec.flapCl0;
    return f ? f * this.flapPos * (1 - smoothstep(0.35, 0.5, M)) : 0;
  }

  clOf(alpha: number, M: number): number {
    const a = this.clAlphaAt(M);
    const cmax = this.clMaxEff(M);
    const x = a * alpha + this.flapCl0(M);
    if (x >= 0) {
      const lin = cmax * Math.tanh(x / cmax);
      // mild post-stall loss beyond the AoA limit
      const post = smoothstep(this.spec.alphaMaxDeg * DEG + 0.08, this.spec.alphaMaxDeg * DEG + 0.5, alpha);
      return lin * (1 - 0.45 * post);
    }
    const nmax = cmax * 0.75;
    return -nmax * Math.tanh(-x / nmax);
  }

  alphaForCl(cl: number, M: number): number {
    const a = this.clAlphaAt(M);
    const cmax = this.clMaxEff(M);
    const d0 = this.flapCl0(M);
    if (cl >= 0) {
      const r = Math.min(cl / cmax, 0.995);
      return (Math.atanh(r) * cmax - d0) / a;
    }
    const nmax = cmax * 0.75;
    const r = Math.min(-cl / nmax, 0.995);
    return (-Math.atanh(r) * nmax - d0) / a;
  }

  /** The speed-limit drag: past the top Mach or the max airspeed the jet is held back hard. */
  private barrierCd(M: number): number {
    const s = this.spec;
    let cd = 0;
    // limit-Mach barrier (inlet / structural limit) so the jet tops out at its spec
    const over = M - (s.maxMach - 0.04);
    if (over > 0) cd += 0.9 * over * over + 0.05 * over;
    // past the rated top speed the inlets and structure say no, whatever the thrust
    const beyond = M - s.maxMach;
    if (beyond > 0) cd += 6 * beyond * beyond + 0.3 * beyond;
    // max-IAS (dynamic pressure) limit: keeps sea-level dashes realistic
    const casKts = this.cas / 0.514444;
    const iasOver = casKts - (s.maxIasKts - 25);
    if (iasOver > 0) cd += 0.00004 * iasOver * iasOver;
    return cd;
  }

  cdOf(cl: number, M: number): number {
    const s = this.spec;
    let wave = 1;
    if (M > 0.78) {
      if (M < 1.1) wave = 1 + (s.waveDragPeak - 1) * smoothstep(0.78, 1.1, M);
      else wave = s.waveDragPeak + (s.waveDragHigh - s.waveDragPeak) * smoothstep(1.1, s.maxMach, M);
    }
    let cd0 = s.cd0 * wave + this.barrierCd(M);
    // stores (pylons, fins, tanks) add their own drag rise through the transonic
    cd0 += this.storeCd * (1 + 0.4 * smoothstep(0.85, 1.15, M));
    // (gear and flaps together: the 0.028 the gear alone used to carry when the flaps were tied to it)
    cd0 += 0.02 * this.gearPos + 0.008 * this.flapPos + s.speedbrakeCd * this.speedbrakePos + this.damage.drag;
    const k = s.kInduced * (M > 1 ? 1 + 0.9 * (M - 1) : 1);
    return cd0 + k * cl * cl;
  }

  // -------------------------------------------------------------------------
  // Propulsion
  // -------------------------------------------------------------------------

  private engineThrust(i: number, alt: number, M: number, atm: AtmoState): { t: number; ff: number } {
    const s = this.spec;
    if (this.engineOut[i]) return { t: 0, ff: 0 };
    if (s.rocket) {
      // a rocket carries its own oxygen: full thrust at any height, a little more in a vacuum
      // (less air pushing back on the nozzle exit); rpm is the chamber pressure, 0 = shut down
      const pc = this.rpm[i];
      if (pc < 0.3) return { t: 0, ff: 0 };
      const vac = s.rocket.vacLbf * LBF;
      // the engine control holds the record envelope: it throttles back as the jet nears
      // its top speed (Mach 6.72, about 2,020 m/s) and as the top of its climb (where it
      // would coast to now) nears the ceiling, so long burns stay at the edge of space
      const vMax = s.maxMach * 301;
      const capV = 1 - smoothstep(vMax * 0.96, vMax, this.vel.length());
      const vy = Math.max(0, this.vel.y);
      const apex = alt + (vy * vy) / (2 * G0);
      const ceil = s.ceilingFt * FT;
      const capH = 1 - smoothstep(ceil - 6000, ceil, apex);
      const k = pc * Math.min(capV, capH);
      const t = k * (vac - (vac - s.thrustMil) * atm.delta) * this.damage.thrust[i];
      // propellant flow is set by the chamber pressure alone (tsfc is the vacuum figure)
      return { t, ff: k * vac * s.tsfcMil * 2.8325e-5 };
    }
    const sig = atm.sigma;
    let lapse: number;
    if (alt <= 11000) lapse = Math.pow(sig, 0.75);
    else {
      const s11 = 0.2971;
      lapse = Math.pow(s11, 0.75) * Math.pow(sig / s11, 1.1);
    }
    const ceil = s.ceilingFt * FT;
    lapse *= 1 - 0.75 * smoothstep(ceil - 2500, ceil + 1500, alt);
    const machCut = 1 - smoothstep(s.maxMach + 0.05, s.maxMach + 0.4, M);
    const mil = s.thrustMil * lapse * Math.max(0.3, 1 + 0.18 * M - 0.12 * M * M) * machCut;
    const abT = s.thrustAb * lapse * (1 + s.ramFactor * Math.min(M, s.maxMach)) * (1 + (s.ramjetGain ?? 0) * smoothstep(1.0, 3.1, M)) * machCut;
    const idle = 0.05 * mil;
    const rpm = this.rpm[i];
    const dry = idle + (mil - idle) * Math.pow(rpm, 1.6);
    const ab = this.ab[i];
    const t = (dry + ab * Math.max(0, abT - dry)) * this.damage.thrust[i];
    const tsfc = lerp(s.tsfcMil * (1 + 0.25 * (1 - rpm)), s.tsfcAb, ab);
    const ff = t * tsfc * 2.8325e-5;
    return { t, ff };
  }

  // -------------------------------------------------------------------------
  // Step
  // -------------------------------------------------------------------------

  step(dt: number, c: FlightControls): void {
    if (this.crashed) {
      // (in the Jade sea the wreck goes on: through the surface and down)
      if (this.water) {
        this.water.step(dt, this.pos, this.vel, this.quat, SEA_WORLD);
        this.updateAxes();
      }
      return;
    }
    if (this.spec.type === 'SLEIGH') {
      this.stepMagic(dt, c);
      return;
    }
    const s = this.spec;
    const alt = this.pos.y;
    atmosphere(alt, _atm);
    this.rho = _atm.rho;
    this.soundSpeed = _atm.a;

    // --- engines ---
    const lever = clamp(c.throttle, 0, 1.1);
    this.throttleLever = lever;
    const fuelOk = this.fuelTotal > 0;
    let thrust = 0,
      ff = 0;
    const M0 = this.tas / _atm.a;
    for (let i = 0; i < this.rpm.length; i++) {
      if (s.rocket) {
        // the throttle runs the chamber from its minimum to full; pulled right back it shuts down
        const on = fuelOk && !this.engineOut[i] && lever >= 0.12;
        const target = on ? lerp(s.rocket.minThrottle, 1, clamp((lever - 0.12) / 0.88, 0, 1)) : 0;
        this.rpm[i] += (target - this.rpm[i]) * Math.min(1, s.spool * dt);
        // (the 'afterburner' a rocket shows: its flame is lit whenever it burns)
        this.ab[i] = this.rpm[i] > 0.3 ? 1 : 0;
        const e = this.engineThrust(i, alt, 0, _atm);
        this.engThrust[i] = e.t;
        thrust += e.t;
        ff += e.ff;
        continue;
      }
      const target = fuelOk && !this.engineOut[i] ? Math.min(lever, 1) : 0;
      // thin air: less mass flow through the core, so the engines spool more slowly up high
      const thin = 0.55 + 0.45 * Math.sqrt(_atm.sigma);
      const k = (target > this.rpm[i] ? s.spool * (0.55 + 0.45 * this.rpm[i]) : s.spool * 1.3) * thin;
      this.rpm[i] += (target - this.rpm[i]) * Math.min(1, k * dt);
      const abTarget = lever > 1.001 && fuelOk && !this.engineOut[i] && this.rpm[i] > 0.9 ? clamp((lever - 1) / 0.1, 0.2, 1) : 0;
      if (abTarget > 0 && this.ab[i] === 0) {
        this.abDelay[i] += dt;
        if (this.abDelay[i] > 0.35) this.ab[i] = 0.05;
      } else if (abTarget === 0) {
        this.abDelay[i] = 0;
        this.ab[i] = Math.max(0, this.ab[i] - dt * 3);
      } else {
        this.ab[i] += (abTarget - this.ab[i]) * Math.min(1, 3 * dt);
      }
      const e = this.engineThrust(i, alt, M0, _atm);
      this.engThrust[i] = e.t;
      thrust += e.t;
      ff += e.ff;
    }
    this.thrust = thrust;
    this.fuelFlow = ff;
    let burn = ff * dt;
    if (this.fuelExternal > 0) {
      const b = Math.min(this.fuelExternal, burn);
      this.fuelExternal -= b;
      burn -= b;
    }
    this.fuelInternal = Math.max(0, this.fuelInternal - burn);

    // --- config surfaces ---
    const gearTarget = c.gearDown || this.onGround ? 1 : 0;
    this.gearPos += clamp(gearTarget - this.gearPos, -dt / 5, dt / 5);
    // the flaps follow their own lever, or the gear's when there is none; above 250 kt they blow
    // back up by themselves (the flap overspeed protection) and come down again once slower
    const flapCmd = c.flaps ?? (c.gearDown || this.onGround);
    const flapTarget = flapCmd && (this.onGround || this.cas < FLAP_BLOWUP_KTS * 0.514444) ? 1 : 0;
    this.flapPos += clamp(flapTarget - this.flapPos, -dt / 5, dt / 5);
    this.flapLive = true;
    const sbTarget = c.speedbrake ? 1 : 0;
    this.speedbrakePos += clamp(sbTarget - this.speedbrakePos, -dt / 1.5, dt / 1.5);
    this.gOverrideActive = c.gOverride;

    if (this.onGround) this.stepGround(dt, c);
    else this.stepAir(dt, c);
    this.carrierChecks();
    this.computeAttitude();
  }

  private stepAir(dt: number, c: FlightControls): void {
    const s = this.spec;
    const A = AERO[s.type];
    const m = this.mass;
    const W = m * G0;
    this.t += dt;

    // --- air mass: the aircraft flies through the wind, not the ground ---
    windAt(this.pos.x, this.pos.y, this.pos.z, this.t, this.agl, this.groundHeight, this.windVel);
    // another jet's wake: the downwash between its trailing vortices and its jet wash
    this.windVel.y += this.wakeGust;
    _air.copy(this.vel).sub(this.windVel);
    this.gs = Math.sqrt(this.vel.x * this.vel.x + this.vel.z * this.vel.z);
    const V = _air.length();
    this.tas = V;
    const M = V / this.soundSpeed;
    this.mach = M;
    this.qbar = 0.5 * this.rho * V * V;
    this.cas = casFromTas(V, this.pos.y);
    const qS = this.qbar * s.wingArea;
    const b = s.span;
    const cbar = s.wingArea / s.span;

    // aero angles from the relative wind in body axes
    _qInv.copy(this.quat).invert();
    _vb.copy(_air).applyQuaternion(_qInv);
    this.alpha = Math.atan2(-_vb.y, -_vb.z);
    this.beta = V > 1 ? Math.asin(clamp(_vb.x / V, -1, 1)) : 0;
    const alpha = this.alpha;
    const beta = this.beta;
    if (V > 1) _vhat.copy(_air).divideScalar(V);
    else _vhat.copy(this.fwd);

    // lift & side directions (perpendicular to the relative wind)
    _lift.crossVectors(this.right, _vhat);
    if (_lift.lengthSq() < 1e-8) _lift.copy(this.up);
    _lift.normalize();
    _side.crossVectors(_tmp.copy(this.up).negate(), _vhat);
    if (_side.lengthSq() < 1e-8) _side.copy(this.right);
    _side.normalize();

    // ground effect: more lift, less induced drag within a span of the ground
    const ge = Math.pow(1 - clamp(this.agl / b, 0, 1), 2);
    // --- buffet ---
    const aMaxB = s.alphaMaxDeg * DEG;
    const supB = smoothstep(0.88, 1.3, M);
    // separation creeps forward from the trailing edge well before the limit
    const aoaBuf = smoothstep(aMaxB * (0.65 + 0.08 * supB), aMaxB + 4 * DEG, Math.abs(alpha));
    // transonic: shocks on the wing, worse the harder it is loaded
    const shock = smoothstep(0.82, 0.94, M) * (1 - smoothstep(1.02, 1.15, M)) * (0.25 + 0.75 * smoothstep(2 * DEG, 10 * DEG, Math.abs(alpha)));
    // the speedbrake and the gear doors in a fast airflow
    const casB = this.cas / 0.5144;
    const draggy = this.speedbrakePos * smoothstep(200, 450, casB) * 0.45 + this.gearPos * smoothstep(180, 280, casB) * 0.3;
    // it takes an airload to shake the airframe: little buffet slow, a lot fast
    const qk = 0.3 + 0.7 * smoothstep(1500, 16000, this.qbar);
    const buf = clamp(aoaBuf * 0.95 + shock * 0.7 + draggy, 0, 1) * qk;
    this.buffet += (buf - this.buffet) * Math.min(1, dt * 8);
    // band-limited noise: a few to fifteen hertz
    for (let k = 0; k < 4; k++) this.bn[k] += (Math.random() * 2 - 1 - this.bn[k]) * Math.min(1, dt * (k === 3 ? 22 : 16));
    const bf = this.buffet;
    const cl = this.clOf(alpha, M) * (1 + 0.14 * ge) + 0.07 * bf * this.bn[3];
    const cdi = this.cdOf(cl, M) - this.cdOf(0, M);
    // flying sideways costs energy: sideslip drag grows with the square of beta
    const cd = this.cdOf(0, M) + cdi * (1 - 0.45 * ge) + 0.35 * Math.abs(Math.sin(alpha)) * smoothstep(0.35, 0.9, Math.abs(alpha)) + 0.55 * beta * beta;
    this.cl = cl;
    this.cd = cd;
    const L = qS * cl;
    // the speed-limit drag brakes hard but never more than a few G: diving fast from
    // high up into thick air used to stop the jet so violently it broke up
    const cdB = this.barrierCd(M);
    const D = qS * (cd - cdB) + Math.min(qS * cdB, m * 3.5 * G0);
    const Y = qS * A.cyB * beta;

    _acc.set(0, 0, 0);
    _acc.addScaledVector(_lift, L);
    _acc.addScaledVector(_vhat, -D);
    _acc.addScaledVector(this.right, Y);
    _acc.addScaledVector(this.fwd, this.thrust - this.gunRecoil);
    _acc.divideScalar(m);
    _acc.y -= G0;
    this.accel.copy(_acc);

    // pilot-felt load factor
    _tmp.copy(_acc);
    _tmp.y += G0;
    this.nz = _tmp.dot(this.up) / G0;
    this.ny = _tmp.dot(this.right) / G0;
    // what the wings carry (the structure's load): lift and thrust, not the drag
    const nzWing = (L * _lift.dot(this.up) + this.thrust * this.fwd.dot(this.up)) / (m * G0);

    // --- moments of inertia: fuel and wing stores change them ---
    const mScale = m / A.refMass;
    const Ixx = A.ixx * mScale + this.storeRollInertia;
    const Iyy = A.iyy * mScale;
    const Izz = A.izz * mScale + this.storeRollInertia;

    // --- natural aerodynamic moments (coefficients) ---
    const Veff = Math.max(V, 30);
    const P = this.pRate, Q = this.qRate, R = this.rRate;
    const phat = (P * b) / (2 * Veff), qhat = (Q * cbar) / (2 * Veff), rhat = (R * b) / (2 * Veff);
    const sup = smoothstep(0.88, 1.3, M);
    const aMax = s.alphaMaxDeg * DEG;
    // pitch: static stability (aerodynamic centre moves aft when supersonic), damping, pitch-up past the stall
    const cmA = A.cmA - 0.85 * sup;
    const aPu = aMax + 6 * DEG;
    // the Flanker's lifting body pitches up far more gently past the stall
    const kPu = s.tvcDeg > 0 ? 0.45 : 1.6;
    const pitchUp = kPu * Math.max(0, alpha - aPu) * Math.max(0, alpha - aPu);
    const cmNat = A.cm0 + cmA * alpha + A.cmQ * qhat + pitchUp + (this.damage.pitchBias ?? 0) + 0.012 * bf * this.bn[0];
    // roll: damping, dihedral effect (grows with AoA), yaw-rate roll, wing rock past the stall
    const over = smoothstep(aMax, aMax + 14 * DEG, alpha);
    const rock = over * 0.018 * Math.sin(this.t * 2.6 + this.rockPhase) * (0.6 + 0.4 * Math.sin(this.t * 0.7));
    // past the stall one wing lets go first: the jet rolls off toward it (a thrust-vectoring
    // jet, flying there on purpose, holds it far better)
    const stalled = Math.abs(alpha) > aMax + 3 * DEG && space0(s.reaction ? this.qbar : 1e9);
    // It comes as a lurch: the wing lets go, the jet snaps toward it, the flow settles,
    // and held deep in the stall a wing (either one) lets go again every few seconds.
    if (stalled) {
      if (this.dropSign === 0) { this.dropSign = Math.random() < 0.5 ? -1 : 1; this.dropT = 0; }
      this.dropT += dt;
      this.dropK = Math.min(1, this.dropT / 0.6) * Math.exp(-Math.max(0, this.dropT - 0.6) / 0.9);
      if (this.dropT > 3 + Math.random() * 0.02) { this.dropT = 0; this.dropSign = Math.random() < 0.5 ? -1 : 1; }
    } else {
      this.dropK = Math.max(0, this.dropK - dt * 2);
      if (this.dropK === 0) this.dropSign = 0;
    }
    const drop = this.dropSign * this.dropK * (s.tvcDeg > 0 ? 0.0012 : 0.011) * smoothstep(aMax, aMax + 10 * DEG, Math.abs(alpha));
    const clNat = A.clP * phat + (A.clB - 0.25 * Math.max(0, alpha)) * beta + A.clR * rhat + rock + this.damage.rollBias * 0.02 + drop + 0.006 * bf * this.bn[1];
    // yaw: weathercock stability fades at high AoA and when supersonic (it can go unstable deep in the stall)
    const cnB = A.cnB * (1 - 0.45 * sup) * (1 - 1.45 * over);
    // asymmetric thrust (an engine out, or damage) yaws toward the dead engine
    let asym = 0;
    if (s.engines === 2) asym = (this.engThrust[0] - this.engThrust[1]) * A.engineArm;
    const cnNat = cnB * beta + A.cnR * rhat + A.cnP * phat + asym / Math.max(qS * b, 1) + 0.0025 * bf * this.bn[2] + drop * 0.3;

    // --- control effectiveness (dynamic pressure is applied through qS) ---
    const ctl = this.damage.control;
    const eEff = A.cmD * (1 - 0.3 * smoothstep(0.85, 1.05, M) * (1 - smoothstep(1.05, 1.4, M))) * (1 - 0.35 * sup) * ctl;
    const aEff = A.clD * (1 - 0.35 * sup) * (1 - 0.5 * smoothstep(20 * DEG, 40 * DEG, Math.abs(alpha))) * ctl;
    const rEff = A.cnD * (1 - 0.3 * sup) * (1 - 0.6 * smoothstep(25 * DEG, 45 * DEG, Math.abs(alpha))) * ctl;
    const kPitch = qS * cbar, kRoll = qS * b, kYaw = qS * b;
    // thrust vectoring: the nozzles move with the tail surfaces, so their
    // moment adds straight to the control power, and it does not fade with
    // airspeed. That is what lets the Su-35S point its nose at 60-70 deg AoA
    // or turn at near-zero speed.
    const tvc = s.tvcDeg * DEG;
    const T = Math.max(0, this.thrust) * ctl;
    const tvcPitch = T * Math.sin(tvc) * 7.0;
    // 2D nozzles (F-22) cannot yaw, but they deflect differentially (one up,
    // one down) to roll the jet, which is what keeps it controllable post-stall
    const tvcYaw = s.tvcPitchOnly ? 0 : T * Math.sin(tvc) * 7.0 * 0.8;
    const tvcRoll = T * Math.sin(tvc) * A.engineArm * (s.tvcPitchOnly ? 0.8 : 0.5);
    // reaction controls (X-15): small thrusters in the nose and wingtips point the jet where the
    // air is too thin for the tail surfaces; they work the same at any speed
    const rc = s.reaction;
    const rcsPitch = rc ? rc.pitch * Iyy * ctl : 0;
    const rcsRoll = rc ? rc.roll * Ixx * ctl : 0;
    const rcsYaw = rc ? rc.yaw * Izz * ctl : 0;
    const powE = eEff * kPitch + tvcPitch + rcsPitch;
    const powA = aEff * kRoll + tvcRoll + rcsRoll;
    const powR = rEff * kYaw + tvcYaw + rcsYaw;
    this.pitchAccAvail = powE / Iyy;
    this.rollAccAvail = powA / Ixx;
    // 0 in the lower air, 1 above it (dynamic pressure under ~20 psf): there the stick flies
    // attitude rates directly instead of G, since there is no air to make G with
    const space = rc ? 1 - smoothstep(600, 4000, this.qbar) : 0;

    // --- fly-by-wire: commands in, surface deflections out (dynamic inversion) ---
    const gMax = c.gOverride ? s.gOverride : s.gLimit;
    const gamma = Math.asin(clamp(_vhat.y, -1, 1));
    const nNeutral = Math.cos(gamma) * Math.cos(this.bank * DEG);
    const stick = clamp(c.pitch, -1, 1);
    let nCmd = stick >= 0 ? lerp(nNeutral, gMax, stick) : lerp(nNeutral, s.gNeg, -stick);
    nCmd = clamp(nCmd, s.gNeg, gMax);
    // G onset is rate-limited by the control laws (about 12 G/s pulling)
    const onset = nCmd > this.nCmdF ? 12 * (1 - 0.8 * this.gearLawFade) : 20;
    this.nCmdF += clamp(nCmd - this.nCmdF, -onset * dt, onset * dt);
    const clReq = (this.nCmdF * W) / Math.max(qS, 1);
    // TVC jets: the paddle switch opens the post-stall manoeuvring envelope
    const aLim = c.gOverride ? (tvc > 0 ? (s.tvcAlphaMaxDeg ?? 70) * DEG : aMax * 1.12) : aMax;
    const alphaCmd = clamp(this.alphaForCl(clReq, M), -12 * DEG, aLim);
    this.stallWarning = (alphaCmd >= aLim * 0.97 && stick > 0.3) || alpha > aLim;

    // pitch: rate needed to follow the flight path plus to close the AoA error
    const wPath = _acc.dot(_lift) / Veff;
    // the laws only know a nominal airframe (no damage, gusts, stall pitch-up
    // or engine asymmetry): those are corrected through feedback, with lag
    // (the Su-35S's KSU-35 does model the post-stall pitch-up: it flies there on purpose)
    const cmModel = A.cm0 + cmA * alpha + A.cmQ * qhat + (tvc > 0 ? pitchUp : 0);
    // gain schedule: loop bandwidth follows the pitch acceleration available
    const qAccMax = powE / Iyy;
    const wn = clamp(Math.sqrt(qAccMax / 0.35), 0.9, 5.5);
    const kQ = 1.6 * wn;
    const kA = wn / 1.6;
    const qMax = s.pitchRate * DEG * 1.6 * (tvc > 0 && c.gOverride ? 1.25 : 1);
    let qDes = wPath + clamp((alphaCmd - alpha) * kA, -qMax, qMax);
    // takeoff & landing law (gear down, slow): like the real jets' powered-approach
    // mode, the stick commands a gentle pitch rate and the jet holds its attitude
    // hands-off, with a soft AoA limit. Lifting off with the stick still held back
    // no longer snaps the nose up to the AoA limit.
    const casKts = this.cas / 0.5144;
    const wGear = this.gearPos > 0.5 ? 1 - smoothstep(280, 320, casKts) : 0;
    if (wGear > 0) {
      const aLimG = Math.min(aLim, 16 * DEG);
      let qG = stick * 7 * DEG;
      qG = Math.min(qG, wPath + (aLimG - alpha) * kA);
      qG = Math.max(qG, wPath + (-6 * DEG - alpha) * kA);
      // a climb-out attitude of about 20 degrees at most while the gear is down
      const pitchNow = Math.asin(clamp(this.fwd.y, -1, 1));
      qG = Math.min(qG, (20 * DEG - pitchNow) * 0.9);
      qDes = lerp(qDes, qG, wGear);
      // keep the G command in step so handing back to the normal law is seamless
      this.nCmdF = lerp(this.nCmdF, clamp(this.nz, s.gNeg, gMax), wGear);
      if (wGear > 0.5) this.stallWarning = alpha > aLimG + 3 * DEG;
    }
    // for a few seconds after the takeoff law hands over, G builds gently
    this.gearLawFade = wGear > 0.5 ? 1 : Math.max(0, this.gearLawFade - dt / 3);
    if (space > 0) {
      qDes = lerp(qDes, stick * 8 * DEG, space);
      this.nCmdF = lerp(this.nCmdF, this.nz, space);
    }
    const qDotDes = (qDes - Q) * kQ;
    const cmReq = (qDotDes * Iyy - (Izz - Ixx) * P * R) / Math.max(kPitch, 1);
    this.dCmd.e = clamp(((cmReq - cmModel) * kPitch) / Math.max(powE, 1), -1, 1);

    // roll: stick commands roll rate about the velocity vector
    let pMax = s.rollRate * DEG * (1 - (tvc > 0 ? 0.3 : 0.55) * smoothstep(15 * DEG, 38 * DEG, Math.abs(alpha)));
    if (M > 1.3) pMax *= 0.8;
    const pStab = clamp(c.roll, -1, 1) * pMax;
    const pDes = pStab * Math.cos(alpha);
    const pAccMax = powA / Ixx;
    const pDotDes = (pDes - P) * clamp(pAccMax / 1.2, 1.5, 9);
    const clModel = A.clP * phat + (A.clB - 0.25 * Math.max(0, alpha)) * beta + A.clR * rhat;
    const clReqR = (pDotDes * Ixx - (Iyy - Izz) * Q * R) / Math.max(kRoll, 1);
    this.dCmd.a = clamp(((clReqR - clModel) * kRoll) / Math.max(powA, 1), -1, 1);

    // yaw: pedals command sideslip; otherwise the laws coordinate the turn (beta -> 0)
    const betaMax = 7 * DEG * clamp(14000 / Math.max(this.qbar, 1), 0.2, 1);
    // right pedal yaws the nose right: the relative wind then comes from the left (beta < 0)
    const betaCmd = -clamp(c.yaw, -1, 1) * betaMax;
    const aSide = _acc.dot(this.right);
    const rAccMax = powR / Izz;
    const kR = clamp(rAccMax / 0.5, 1, 6);
    const betaDotDes = (betaCmd - beta) * Math.min(2.4, kR * 0.4);
    const cosA = Math.max(0.2, Math.cos(alpha));
    let rDes = (P * Math.sin(alpha) + aSide / Veff - betaDotDes) / cosA;
    if (space > 0) rDes = lerp(rDes, clamp(c.yaw, -1, 1) * 5 * DEG, space);
    const rDotDes = (rDes - R) * kR;
    const cnReq = (rDotDes * Izz - (Ixx - Iyy) * P * Q) / Math.max(kYaw, 1);
    // aileron adverse yaw is modelled; asymmetric thrust is not (the pilot / feedback trims it)
    const cnModel = cnB * beta + A.cnR * rhat + A.cnP * phat + A.cnDa * this.defl.a;
    this.dCmd.r = clamp(((cnReq - cnModel) * kYaw) / Math.max(powR, 1), -1, 1);

    // actuators: rate limited
    this.defl.e += clamp(this.dCmd.e - this.defl.e, -A.rateE * dt, A.rateE * dt);
    this.defl.a += clamp(this.dCmd.a - this.defl.a, -A.rateA * dt, A.rateA * dt);
    this.defl.r += clamp(this.dCmd.r - this.defl.r, -A.rateR * dt, A.rateR * dt);

    // --- rigid-body rotation (Euler's equations, body axes) ---
    const Mp = (cmNat + eEff * this.defl.e) * kPitch + (tvcPitch + rcsPitch) * this.defl.e;
    const Lr = (clNat + aEff * this.defl.a) * kRoll + (tvcRoll + rcsRoll) * this.defl.a;
    const Ny = (cnNat + rEff * this.defl.r + A.cnDa * this.defl.a) * kYaw + (tvcYaw + rcsYaw) * this.defl.r;
    this.nozzle.p = tvc * this.defl.e;
    this.nozzle.y = s.tvcPitchOnly ? 0 : tvc * this.defl.r;
    this.nozzle.roll = tvc * this.defl.a;
    // turbulence: a gust gradient across the span rolls the wings
    const gustRoll = clamp((this.windVel.y - this.lastGustY) / Math.max(dt, 1e-4), -40, 40) * 0.025;
    this.lastGustY = this.windVel.y;
    const Pdot = (Lr + (Iyy - Izz) * Q * R) / Ixx + gustRoll + this.wakeRoll;
    const Qdot = (Mp + (Izz - Ixx) * P * R) / Iyy;
    const Rdot = (Ny + (Ixx - Iyy) * P * Q) / Izz;
    this.pRate += Pdot * dt;
    this.qRate += Qdot * dt;
    this.rRate += Rdot * dt;
    // sanity clamp (departed tumbling still stays bounded)
    this.pRate = clamp(this.pRate, -8, 8);
    this.qRate = clamp(this.qRate, -3, 3);
    this.rRate = clamp(this.rRate, -3, 3);

    // integrate translation
    this.vel.addScaledVector(_acc, dt);
    this.pos.addScaledVector(this.vel, dt);

    // integrate rotation: world angular velocity = P fwd + Q right + R down
    const wx = this.fwd.x * this.pRate + this.right.x * this.qRate - this.up.x * this.rRate;
    const wy = this.fwd.y * this.pRate + this.right.y * this.qRate - this.up.y * this.rRate;
    const wz = this.fwd.z * this.pRate + this.right.z * this.qRate - this.up.z * this.rRate;
    const wl = Math.sqrt(wx * wx + wy * wy + wz * wz);
    if (wl > 1e-9) {
      _tmp.set(wx / wl, wy / wl, wz / wl);
      _dq.setFromAxisAngle(_tmp, wl * dt);
      this.quat.premultiply(_dq).normalize();
    }
    this.updateAxes();

    this.pitchRate = this.qRate / DEG;
    this.yawRate = this.rRate / DEG;
    this.rollRate = this.pRate / DEG;
    this.vs = this.vel.y;
    // (above the air the nose can point anywhere: that is not a departure)
    this.departed = space < 0.5 && (alpha > (tvc > 0 && c.gOverride ? 75 * DEG : aMax + 12 * DEG) || Math.abs(beta) > 20 * DEG);
    if (space > 0.5) this.stallWarning = false;

    // --- structure ---
    // over-stress both ways: past the override limit pulling, or well past the
    // negative limit pushing (the structure is much weaker in negative G)
    const nz = nzWing;
    if (nz > s.gOverride + 0.4) this.overG += (nz - s.gOverride) * dt;
    const negLim = s.gNeg - 1.5;
    if (nz < negLim) this.overG += (negLim - nz) * dt;
    if (nz > s.gStructural || nz < s.gNeg * 2) this.structuralFailure = true;

    // --- ground contact ---
    groundSurface(this.pos.x, this.pos.z, _surf);
    this.groundHeight = _surf.h;
    this.surfaceKind = _surf.kind;
    this.surfaceField = _surf.field;
    this.agl = this.pos.y - _surf.h;
    this.checkContact(c);
  }

  private checkContact(c: FlightControls): void {
    const s = this.spec;
    const gh = s.gear.height;
    // wingtips (banked low-level turns) and the fuselage belly
    const halfSpan = s.span / 2;
    const tipDrop = Math.abs(this.right.y) * halfSpan;
    const bellyClear = this.agl - gh * 0.55 * Math.max(0.2, this.up.y);
    const tipClear = this.agl - tipDrop - 0.4;
    const gearClear = this.agl - gh * Math.max(0.3, this.up.y);
    if (gearClear > 0 && tipClear > 0 && bellyClear > 0) return;

    const pitchDeg = this.pitchAngle;
    const bankDeg = Math.abs(this.bank);
    const deck = this.surfaceKind === 'deck';
    // on a deck the sink rate counts against the deck rising and falling
    const sink = -(this.vel.y - (deck ? _surf.vy ?? 0 : 0));
    const solid = this.surfaceKind !== 'water';
    const gearDown = this.gearPos > 0.95;
    // flying into the ship below deck level: the round-down at the stern, or the hull
    if (deck && this.agl < -1.6) {
      this.crashed = true;
      this.crashCause = 'RAMP STRIKE';
      return;
    }
    // carrier landing gear takes a firm, no-flare arrival (up to about 1,600 fpm)
    const maxSink = deck ? 8.5 : 6;
    if (gearDown && solid && sink < maxSink && bankDeg < 18 && pitchDeg > -6 && pitchDeg < 20 && tipClear > -0.5) {
      // touchdown
      this.onGround = true;
      if (sink > 3.5) this.hardLanding = sink;
      this.touchdowns++;
      const td = this.lastTouchdown;
      td.sink = sink;
      td.tas = this.tas; // airspeed over the threshold, not ground speed
      td.bank = bankDeg;
      td.pitch = pitchDeg;
      td.x = this.pos.x;
      td.z = this.pos.z;
      td.heading = this.headingFromFwd();
      this.heading = this.headingFromFwd();
      this.groundPitch = Math.max(0, pitchDeg);
      // the struts take the sink rate: the jet squashes down onto them and rebounds; a
      // flat arrival puts the nose wheel down at the same time and pitches it forward
      this.resetSus();
      this.sus.hv = sink * 0.9;
      this.sus.pv = -sink * 3 * (1 - smoothstep(1, 4, pitchDeg));
      this.sus.rv = (this.bank > 0 ? 1 : -1) * Math.min(bankDeg, 10) * 1.2;
      const hRad = this.heading * DEG;
      const fx = Math.sin(hRad), fz = -Math.cos(hRad);
      // keep the speed along the heading, relative to whatever we landed on
      const svx = deck ? _surf.vx ?? 0 : 0, svz = deck ? _surf.vz ?? 0 : 0;
      const V = (this.vel.x - svx) * fx + (this.vel.z - svz) * fz;
      this.vel.set(fx * V + svx, deck ? _surf.vy ?? 0 : 0, fz * V + svz);
      this.pos.y = this.groundHeight + gh;
      this.deckN = deck ? { x: _surf.nx ?? 0, z: _surf.nz ?? 0 } : null;
      this.prevKind = this.surfaceKind;
      // a hook down on the landing area: it is looking for a wire
      this.boltering = deck && this.hookDown;
      this.lastTrap.sink = sink;
      this.buildGroundQuat();
      return;
    }
    this.crashed = true;
    if (this.surfaceKind === 'water') {
      this.crashCause = 'IMPACTED THE SEA';
      this.intoWater();
    } else if (!gearDown && sink < 6 && bankDeg < 20) this.crashCause = 'GEAR-UP LANDING';
    else if (tipClear <= 0 && bankDeg > 25) this.crashCause = 'WINGTIP STRIKE';
    else this.crashCause = 'CONTROLLED FLIGHT INTO TERRAIN';
  }

  /**
   * Crashed into the water: on the Jade sea the wreck breaks the surface and sinks
   * (waterImpact.ts); on every other map nothing more happens, as before.
   */
  private intoWater(): void {
    if (!jadeSea() || this.water) return;
    this.water = new WaterImpact(this.pos, this.vel, this.spec.length, _surf.h);
    this.onGround = false;
  }

  private headingFromFwd(): number {
    const h = (Math.atan2(this.fwd.x, -this.fwd.z) * 180) / Math.PI;
    return h < 0 ? h + 360 : h;
  }

  private stepGround(dt: number, c: FlightControls): void {
    this.buffet = Math.max(0, this.buffet - dt * 4);
    const s = this.spec;
    const m = this.mass;
    const W = m * G0;
    if (this.cat) {
      this.resetSus();
      this.stepCatapult(dt, c);
      return;
    }
    groundSurface(this.pos.x, this.pos.z, _surf);
    const wasDeck = this.prevKind === 'deck';
    this.groundHeight = _surf.h;
    this.surfaceKind = _surf.kind;
    this.surfaceField = _surf.field;
    this.prevKind = _surf.kind;
    this.deckN = _surf.kind === 'deck' ? { x: _surf.nx ?? 0, z: _surf.nz ?? 0 } : null;
    // what we stand on may move (a carrier deck): work relative to it
    const svx = _surf.vx ?? 0, svz = _surf.vz ?? 0, svy = _surf.vy ?? 0;

    const hRad = this.heading * DEG;
    const fx = Math.sin(hRad), fz = -Math.cos(hRad);
    let V = (this.vel.x - svx) * fx + (this.vel.z - svz) * fz; // speed along heading over the surface (can be slightly negative)
    // the wings feel the air, not the runway: a headwind gives lift and drag
    // before the wheels roll, so into the wind you lift off and stop shorter
    // (on a carrier the ship's own 30 knots is wind over the deck too)
    this.t += dt;
    windAt(this.pos.x, this.pos.y, this.pos.z, this.t, s.gear.height, _surf.h, this.windVel);
    const head = -(this.windVel.x * fx + this.windVel.z * fz);
    const surfAlong = svx * fx + svz * fz;
    const Va = V + surfAlong + head;
    this.gs = Math.abs(V);
    this.tas = Math.abs(Va);
    this.mach = this.tas / this.soundSpeed;
    this.qbar = 0.5 * this.rho * Va * Va;
    this.cas = casFromTas(this.tas, this.pos.y);
    const qS = this.qbar * s.wingArea;
    this.alpha = this.groundPitch * DEG;
    this.beta = 0;
    const cl = this.clOf(this.alpha + 1.5 * DEG, this.mach);
    const L = qS * cl;
    const D = qS * this.cdOf(cl, this.mach);
    this.cl = cl;

    if (_surf.kind === 'water') {
      // off the edge of a flight deck: fast enough, and the jet flies away
      // (a catapult shot, a bolter, a touch-and-go); too slow, and it falls
      if (wasDeck && Va > s.rotateKts * KT * 0.72) {
        this.onGround = false;
        this.deckN = null;
        this.vel.set(fx * V + svx, Math.max(0, svy) + 0.6, fz * V + svz);
        this.groundPitch = Math.max(this.groundPitch, 4);
        this.buildGroundQuat();
        this.qRate = 4 * DEG;
        this.nCmdF = 1.2;
        this.trap = null;
        if (this.boltering) {
          this.boltering = false;
          this.bolters++;
        }
        return;
      }
      this.crashed = true;
      this.crashCause = wasDeck ? 'WENT OVER THE SIDE OF THE CARRIER' : 'RAN OFF INTO THE SEA';
      this.intoWater();
      return;
    }

    const normal = Math.max(0, W - L);
    const rough = _surf.kind === 'terrain';
    const muRoll = rough ? 0.09 : 0.022;
    // on a carrier deck at idle the plane captain has you on the brakes (no rolling about a pitching deck)
    const deckHold = _surf.kind === 'deck' && !this.trap && this.throttleLever < 0.25 && Math.abs(V) < 12 ? 1 : 0;
    const brake = clamp(Math.max(c.wheelBrake, deckHold), 0, 1) * (rough ? 0.35 : 0.55);
    const fric = (muRoll + brake) * normal;
    const thrustH = this.thrust * Math.cos(this.alpha);
    // drag acts along the relative wind (a tailwind pushes, a headwind holds back)
    let a = (thrustH - Math.sign(Va) * D) / m;
    const fdec = fric / m;
    const tr = this.trap;
    if (tr) {
      // in the wire: the arresting engine stops the jet whatever the throttle, and the
      // cable pulling on the hook straightens it out along the landing area
      const dh = ((tr.carrier.f.heading - this.heading + 540) % 360) - 180;
      this.heading = (this.heading + clamp(dh, -6 * dt, 6 * dt) + 360) % 360;
      if (tr.phase === 'arrest') {
        V = Math.max(0, V - tr.decel * dt);
        if (V <= 0) {
          tr.phase = 'rollback';
          tr.t = 0;
        }
      } else {
        // the wire pulls the jet back a little, then drops off the hook
        tr.t += dt;
        V = -1.4 * Math.max(0, 1 - tr.t / 0.8);
        // the wire keeps hold of the hook until the engines are back at idle
        let rpm = 0;
        for (const r of this.rpm) rpm += r;
        rpm /= this.rpm.length;
        if (tr.t > 0.8 && this.throttleLever < 0.3 && rpm < 0.55) {
          V = 0;
          this.trap = null;
          this.hookDown = false;
        }
      }
    } else {
      if (Math.abs(V) < fdec * dt && Math.abs(a) < fdec) {
        V = 0;
        a = 0;
      } else {
        a -= Math.sign(V || a) * fdec;
      }
      V += a * dt;
      if (V < -3) V = -3;
    }

    // nose-wheel steering (tiller at taxi speed, rudder-pedal authority at speed)
    const steerMax = lerp(55, 6, smoothstep(5, 45, Math.abs(V))) * DEG;
    const steer = -clamp(c.yaw, -1, 1) * steerMax * (this.groundPitch > 3 ? 0.1 : 1);
    const wheelbase = Math.abs(s.gear.main - s.gear.nose);
    const yawRate = tr ? 0 : (V * Math.tan(-steer)) / wheelbase; // rad/s, right positive
    // rudder aerodynamic yaw at speed
    const rudderYaw = tr ? 0 : clamp(c.yaw, -1, 1) * 0.08 * smoothstep(20, 60, Math.abs(Va));
    // a parked jet turns with the ship under it
    this.heading = (this.heading + (yawRate + rudderYaw + (_surf.yawRate ?? 0)) * dt / DEG + 360) % 360;

    // rotation: elevator authority builds with speed
    const vr = s.rotateKts * 0.5144;
    const auth = smoothstep(0.62 * vr, 0.95 * vr, Math.abs(Va));
    const pitchTarget = c.pitch > 0 && !tr ? c.pitch * 12 * auth : 0;
    const gp0 = this.groundPitch;
    // the nose comes up smoothly: the rotation eases in and out rather than stepping
    const rotRate = clamp((pitchTarget - this.groundPitch) * 1.6, -5, 3.5);
    this.groundPitch += rotRate * dt;
    if (this.groundPitch < 0) this.groundPitch = 0;
    const groundQ = ((this.groundPitch - gp0) / Math.max(dt, 1e-4)) * DEG;

    const h2 = this.heading * DEG;
    const nfx = Math.sin(h2), nfz = -Math.cos(h2);
    this.vel.set(nfx * V + svx, svy, nfz * V + svz);
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.stepSus(dt, V, (V - this.susV) / Math.max(dt, 1e-4), yawRate + rudderYaw, L / Math.max(W, 1), _surf.kind, gp0);
    this.susV = V;
    this.pos.y = _surf.h + s.gear.height - this.sus.h;
    this.buildGroundQuat();
    this.agl = s.gear.height;
    this.nz = 1;
    this.vs = 0;
    this.resetRates(1);
    this.rollRate = 0;
    this.pitchRate = 0;
    this.stallWarning = false;

    // lift-off
    if (L > W * 1.02 && this.groundPitch > 2 && !tr) {
      this.onGround = false;
      this.deckN = null;
      const climb = 1.2;
      const f = this.fwd;
      this.vel.set(f.x * V + svx, climb + Math.max(0, svy), f.z * V + svz);
      this.pos.y += 0.05;
      // carry the rotation into the air (no jump in pitch rate at the moment of lift-off)
      this.qRate = Math.max(0, groundQ);
      this.nCmdF = 1;
      if (this.boltering) {
        // touched down hook-down, missed every wire and flew off: a bolter
        this.boltering = false;
        this.bolters++;
      }
    }
    // collapsing the gear by retracting on the ground is prevented; rough terrain at speed damages
    if (rough && Math.abs(V) > 70) {
      this.crashed = true;
      this.crashCause = 'RAN OFF THE RUNWAY AT SPEED';
    }
  }

  /**
   * The oleo struts: three spring-damper modes (heave, pitch, roll) driven by what the
   * jet is doing on its wheels. `along` is the acceleration along the runway (m/s^2),
   * `yawRate` the turn rate (rad/s), `lift` the fraction of the weight the wing carries.
   */
  private stepSus(dt: number, V: number, along: number, yawRate: number, lift: number, kind: Surface['kind'], gp0: number): void {
    const u = this.sus;
    const sp = Math.abs(V);
    // the nose wheel is down unless the jet is rotated
    const noseOn = 1 - smoothstep(0.4, 1.6, this.groundPitch);
    // the nose wheel slamming down at the end of the derotation
    if (gp0 > 0.3 && this.groundPitch <= 0.3) u.pv -= Math.min(6, (gp0 - this.groundPitch) / Math.max(dt, 1e-4)) * 0.8;
    // where each mode wants to sit
    const hEq = -0.14 * clamp(lift, 0, 1); // the wing takes the weight: the struts extend
    const pEq = (along < 0 ? Math.max(along, -9) * 0.28 : Math.min(along, 8) * 0.1) * noseOn; // brakes dip the nose, power lifts it a little
    const rEq = clamp(-V * yawRate, -6, 6) * 0.3; // lean out of the turn
    // jolts: concrete slab joints on a runway, ruts and stones off it, the deck's plating
    const rough = kind === 'terrain' ? 1 : kind === 'deck' ? 0.12 : 0.22;
    const pitch = kind === 'terrain' ? 2.2 : 5;
    this.susDist += sp * dt;
    if (this.susDist > pitch) {
      this.susDist -= pitch;
      const k = rough * Math.min(sp, 90) / 90;
      u.hv += (Math.random() - 0.4) * k * 0.55;
      u.pv += (Math.random() - 0.5) * k * 6 * noseOn;
      u.rv += (Math.random() - 0.5) * k * 7;
    }
    // integrate (semi-implicit; a few sub-steps keep the stiff springs stable)
    // heave ~1.5 Hz, pitch ~1.1 Hz, roll ~1.3 Hz, all well damped like a real oleo
    const wH = 2 * Math.PI * 1.5, wP = 2 * Math.PI * 1.1, wR = 2 * Math.PI * 1.3;
    const n = 3, h = dt / n;
    for (let i = 0; i < n; i++) {
      u.hv += (-wH * wH * (u.h - hEq) - 2 * 0.45 * wH * u.hv) * h;
      u.pv += (-wP * wP * (u.p - pEq) - 2 * 0.5 * wP * u.pv) * h;
      u.rv += (-wR * wR * (u.r - rEq) - 2 * 0.45 * wR * u.rv) * h;
      u.h += u.hv * h;
      u.p += u.pv * h;
      u.r += u.rv * h;
    }
    // the struts bottom out and top out
    u.h = clamp(u.h, -0.22, 0.32);
    u.p = clamp(u.p, -3.5, 2.5);
    u.r = clamp(u.r, -3, 3);
  }

  /** On the catapult: hold at full power for the salute, then the shot down the stroke. */
  private stepCatapult(dt: number, c: FlightControls): void {
    const k = this.cat!;
    const cv = k.carrier;
    const cat = cv.layout.cats[k.idx];
    const s = this.spec;
    const m = this.mass;
    this.t += dt;
    if (k.phase === 'hold') {
      // run up to full power (MIL or burner), salute, and the shooter fires
      let rpm = 0;
      for (const r of this.rpm) rpm += r;
      rpm /= this.rpm.length;
      if (c.throttle >= 0.99 && rpm > 0.93) k.t += dt;
      else k.t = Math.max(0, k.t - dt * 2);
      if (k.t >= CAT_SALUTE) {
        k.phase = 'stroke';
        k.s = 0;
        k.v = 0;
        // the shooter sets the shot for the jet: end speed through the air of
        // about 15% over its rotation speed (wind over the deck helps)
        const hr = cv.catHeading(k.idx) * DEG;
        windAt(this.pos.x, this.pos.y, this.pos.z, this.t, s.gear.height, this.groundHeight, this.windVel);
        const wod = cv.vx * Math.sin(hr) - cv.vz * Math.cos(hr) - (this.windVel.x * Math.sin(hr) - this.windVel.z * Math.cos(hr));
        const endAir = Math.max(s.rotateKts * 1.22 + 15, 140) * KT;
        const endDeck = clamp(endAir - wod, 45, 88);
        k.a = (endDeck * endDeck) / (2 * cat.stroke);
        this.catShots++;
      }
      this.placeOnCat(0);
    } else {
      // down the stroke: the catapult plus the engines
      k.v += (k.a + (this.thrust - 0.022 * m * G0) / m) * dt;
      k.s += k.v * dt;
      // the jet's own trim brings the nose up over the last stretch
      this.groundPitch = smoothstep(cat.stroke * 0.6, cat.stroke, k.s) * 10;
      this.placeOnCat(Math.min(k.s, cat.stroke));
      if (k.s >= cat.stroke) {
        this.releaseCat();
        // off the bow: flying (the next step finds open water under the wheels)
        this.prevKind = 'deck';
      }
    }
    // speed: along the catapult relative to the deck, plus the deck's own motion
    groundSurface(this.pos.x, this.pos.z, _surf);
    const V = k.phase === 'stroke' ? k.v : 0;
    const hr = this.heading * DEG;
    this.vel.set(Math.sin(hr) * V + (_surf.vx ?? cv.vx), _surf.vy ?? 0, -Math.cos(hr) * V + (_surf.vz ?? cv.vz));
    windAt(this.pos.x, this.pos.y, this.pos.z, this.t, s.gear.height, this.groundHeight, this.windVel);
    _air.copy(this.vel).sub(this.windVel);
    this.tas = _air.length();
    this.gs = Math.abs(V);
    this.mach = this.tas / this.soundSpeed;
    this.qbar = 0.5 * this.rho * this.tas * this.tas;
    this.cas = casFromTas(this.tas, this.pos.y);
    this.alpha = this.groundPitch * DEG;
    this.agl = s.gear.height;
    this.nz = k.phase === 'stroke' ? 1 + k.a / G0 : 1;
    this.vs = 0;
    this.resetRates(1);
    this.rollRate = this.pitchRate = 0;
    this.stallWarning = false;
  }

  /**
   * Near a carrier: the tailhook (catches a wire as it crosses it on the
   * landing area) and the island (fly into it and that is that).
   */
  private carrierChecks(): void {
    if (!CARRIERS.length || this.crashed) return;
    let near: Carrier | null = null;
    for (const cv of CARRIERS) {
      const dx = this.pos.x - cv.x, dz = this.pos.z - cv.z;
      if (dx * dx + dz * dz < 420 * 420) {
        near = cv;
        break;
      }
    }
    if (!near) {
      this.hookPrev = null;
      return;
    }
    near.toLocal(this.pos.x, this.pos.z, _cl);
    // the island
    const isl = near.layout.island;
    if (near.onIsland(_cl.u, _cl.v) && this.pos.y < near.deckY(_cl.u, _cl.v) + isl[4]) {
      this.crashed = true;
      this.crashCause = 'FLEW INTO THE CARRIER\'S ISLAND';
      return;
    }
    // the hook point trails behind the main gear
    const back = this.spec.gear.main + HOOK_AFT;
    const hx = this.pos.x - this.fwd.x * back, hz = this.pos.z - this.fwd.z * back;
    near.toLocal(hx, hz, _cl);
    const ax = near.landingAxis(_cl.u, _cl.v);
    const prev = this.hookPrev && this.hookPrev.c === near ? this.hookPrev.s : null;
    this.hookPrev = { c: near, s: ax.s };
    if (!this.hookDown || this.trap || prev === null) return;
    // only with the wheels on the deck, or the hook all but touching it
    const hookAgl = this.pos.y - this.spec.gear.height - near.deckY(_cl.u, _cl.v);
    if (!this.onGround && hookAgl > 1.2) return;
    if (Math.abs(ax.lat) > LANDING_HALF_WIDTH) return;
    const wires = near.layout.wires;
    for (let i = 0; i < wires.length; i++) {
      if (prev < wires[i] && ax.s >= wires[i]) {
        // caught: the arresting engine runs the jet out in about 90 m
        if (!this.onGround) {
          this.onGround = true;
          groundSurface(this.pos.x, this.pos.z, _surf);
          this.pos.y = _surf.h + this.spec.gear.height;
          this.prevKind = 'deck';
        }
        const hr = this.heading * DEG;
        const V = (this.vel.x - (_surf.vx ?? near.vx)) * Math.sin(hr) - (this.vel.z - (_surf.vz ?? near.vz)) * Math.cos(hr);
        this.trap = { carrier: near, wire: i + 1, phase: 'arrest', decel: clamp((V * V) / (2 * TRAP_RUNOUT), 15, 45), t: 0 };
        this.boltering = false;
        this.traps++;
        const sink = this.lastTrap.sink;
        const target = wires.length >= 4 ? 3 : 2;
        this.lastTrap.wire = i + 1;
        this.lastTrap.grade = sink > 7 ? 'HARD' : i + 1 === target ? (sink < 5 ? 'OK' : 'FAIR') : Math.abs(i + 1 - target) === 1 ? 'FAIR' : 'NO GRADE';
        return;
      }
    }
  }

  /** 'HOVER' below about 40 m/s, 'FLIGHT' above (Santa's sleigh) */
  magicMode: 'HOVER' | 'FLIGHT' = 'HOVER';
  /** 0..1 how much of the sleigh's boost is lit */
  magicBoost = 0;
  /** the sleigh's level turn rate round the vertical (rad/s, + = right) */
  private magicTurn = 0;
  /** the sleigh's mouse-aim pitch rate round a level axis (rad/s, + = nose up) */
  private magicPitch = 0;

  /**
   * Santa's sleigh: magical thrust and lift, not jet aerodynamics. Magic holds it up, so it never
   * sags or slips: its path follows the nose. The throttle sets the speed (0 = hover, MIL = 250 m/s
   * cruise, afterburner = boost up to Mach 11.2); the speed changes at a capped rate. The nose turns
   * no faster than the path can follow (a turn of at most SLEIGH_TURN_G, more on boost), so where
   * the nose points is where the sleigh goes. Banked, it turns level by itself (a coordinated turn
   * that keeps its height); the stick pulls it round tighter. Slow, it hovers: the stick climbs and
   * descends, rolling or the rudder turns it on the spot, and it rights itself. With mouse aim
   * (c.aim) the nose goes straight to the mouse and the sleigh banks into the turn.
   */
  private stepMagic(dt: number, c: FlightControls): void {
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.t += dt;
    atmosphere(Math.max(0, this.pos.y), _atm);
    this.rho = _atm.rho;
    this.soundSpeed = _atm.a;
    const lever = clamp(Number.isFinite(c.throttle) ? c.throttle : 0, 0, 1.1);
    this.throttleLever = lever;
    const boost = lever > 1.001 ? 1 : 0;
    this.magicBoost += (boost - this.magicBoost) * Math.min(1, 1.5 * dt);
    for (let i = 0; i < this.rpm.length; i++) {
      this.rpm[i] = Math.min(lever, 1);
      this.ab[i] = this.magicBoost;
    }
    this.fuelInternal = this.spec.internalFuel; // unlimited range
    this.fuelFlow = 0;
    this.gearPos = 1;
    this.flapPos = 0;
    this.speedbrakePos += clamp((c.speedbrake ? 1 : 0) - this.speedbrakePos, -dt / 0.5, dt / 0.5);

    // --- the speed asked for ---
    const vMax = SLEIGH_MACH * _atm.a;
    const braking = this.speedbrakePos > 0.5 || c.wheelBrake > 0.5;
    let targetV = boost ? lerp(SLEIGH_CRUISE, vMax, this.magicBoost) : Math.min(lever, 1) * SLEIGH_CRUISE;
    if (braking) targetV = 0;

    const s0 = this.vel.length();
    const V = Math.max(s0, 1);
    // 0 flying .. 1 hovering
    const hoverish = 1 - smoothstep(25, 60, s0);
    const fly = 1 - hoverish;
    // the sharpest turn the path can follow (m/s^2): magic, but not instant
    const aLat = G0 * (SLEIGH_TURN_G + SLEIGH_BOOST_TURN_G * this.magicBoost);
    // (and never slower than SLEIGH_MIN_TURN, however fast: at Mach 11 that is magic, but it can turn)
    const qMax = Math.min(1.3, Math.max(aLat / V, SLEIGH_MIN_TURN));
    const pMax = 2.6;
    const rMax = Math.min(0.45, Math.max(aLat / V, 0.3));
    const bankR = this.bank * DEG;
    const pitchR = Math.asin(clamp(this.fwd.y, -1, 1));
    const onG = this.onGround;
    const aim = c.aim && Number.isFinite(c.aim.x + c.aim.y + c.aim.z) && c.aim.lengthSq() > 0.5 ? c.aim : null;

    // --- the turn rates asked for (rad/s: p roll right, q nose up, r nose right, turn = level turn right) ---
    let pF: number, qF: number, rF: number, turnF: number;
    let pH: number, rH: number, climb: number;
    const qH = -pitchR * 3; // hovering, the nose levels itself
    let pitchW = 0;
    if (aim) {
      // flying: turn the heading round the vertical and the nose up or down round a level axis, each
      // straight onto the aim (so a turn keeps its height, whatever the bank), as fast as the path follows
      const fh = Math.hypot(this.fwd.x, this.fwd.z), ah = Math.hypot(aim.x, aim.z);
      const herrF = fh > 1e-4 && ah > 1e-4 ? Math.atan2(this.fwd.x * aim.z - this.fwd.z * aim.x, this.fwd.x * aim.x + this.fwd.z * aim.z) : 0;
      const pitchErr = Math.asin(clamp(aim.y, -1, 1)) - pitchR;
      const rate = qMax * 1.15;
      turnF = clamp(herrF * 3, -rate, rate);
      pitchW = clamp(pitchErr * 3, -rate, rate);
      qF = 0;
      rF = 0;
      // bank into the turn as a real sleigh-pilot would (for the look and the feel), up to 75 degrees
      const bankWant = clamp(Math.atan2(turnF * V, G0), -75 * DEG, 75 * DEG);
      pF = clamp((bankWant - bankR) * 4, -pMax, pMax);
      // hovering: turn to face the aim, climb or sink toward it
      _tmp2.set(this.fwd.x, 0, this.fwd.z);
      const hx = aim.x, hz = aim.z;
      const herr = _tmp2.lengthSq() > 1e-6 && hx * hx + hz * hz > 1e-6 ? Math.atan2(_tmp2.x * hz - _tmp2.z * hx, _tmp2.x * hx + _tmp2.z * hz) : 0;
      rH = clamp(herr * 2, -1, 1) * 0.9;
      pH = (clamp(rH / 0.9, -1, 1) * 15 * DEG - bankR) * 4;
      climb = clamp(Math.asin(clamp(aim.y, -1, 1)) / (20 * DEG), -1, 1);
    } else {
      const sp = clamp(c.pitch, -1, 1), sr = clamp(c.roll, -1, 1), sy = clamp(c.yaw, -1, 1);
      qF = sp * qMax;
      pF = sr * pMax;
      rF = sy * rMax;
      // banked, it turns by itself, keeping its height (a coordinated level turn)
      // (a real turn rate g tan(bank) / V, but at least the sleigh's own brisk rate for that bank)
      const bk = clamp(bankR, -80 * DEG, 80 * DEG);
      turnF = Math.sign(bk) * Math.min(qMax, Math.max((G0 * Math.tan(Math.abs(bk))) / V, SLEIGH_MIN_TURN * Math.sin(Math.abs(bk))));
      // hovering: the stick climbs and descends, roll or rudder turn it on the spot
      climb = sp;
      rH = clamp(sr + sy, -1, 1) * 0.9;
      pH = (sr * 15 * DEG - bankR) * 4;
    }
    climb = clamp(climb + clamp(c.lift ?? 0, -1, 1), -1, 1);
    let p = fly * pF + hoverish * pH;
    let q = fly * qF + hoverish * qH;
    const r = fly * rF + hoverish * rH;
    const turn = fly * turnF;
    if (onG) {
      // the runners sit on the snow: it can only turn
      p = 0;
      q = 0;
    }
    const k = 1 - Math.exp(-10 * dt);
    this.pRate += (p - this.pRate) * k;
    this.qRate += (q - this.qRate) * k;
    this.rRate += (r - this.rRate) * k;
    this.magicTurn += (turn - this.magicTurn) * k;
    this.magicPitch += (fly * pitchW * (onG ? 0 : 1) - this.magicPitch) * k;

    // --- rotate: body rates, plus the level turn round the vertical ---
    // (mouse aim's pitch turns round the level axis across the heading)
    const fhl = Math.hypot(this.fwd.x, this.fwd.z);
    const lx = fhl > 1e-4 ? -this.fwd.z / fhl : this.right.x, lz = fhl > 1e-4 ? this.fwd.x / fhl : this.right.z;
    const wx = this.fwd.x * this.pRate + this.right.x * this.qRate - this.up.x * this.rRate + lx * this.magicPitch;
    const wy = this.fwd.y * this.pRate + this.right.y * this.qRate - this.up.y * this.rRate - this.magicTurn;
    const wz = this.fwd.z * this.pRate + this.right.z * this.qRate - this.up.z * this.rRate + lz * this.magicPitch;
    const wl = Math.sqrt(wx * wx + wy * wy + wz * wz);
    if (wl > 1e-9 && Number.isFinite(wl)) {
      _tmp.set(wx / wl, wy / wl, wz / wl);
      _dq.setFromAxisAngle(_tmp, wl * dt);
      this.quat.premultiply(_dq).normalize();
    }
    this.updateAxes();
    this.pitchRate = this.qRate / DEG;
    this.rollRate = this.pRate / DEG;
    this.pitchRate = (this.qRate + this.magicPitch) / DEG;
    this.yawRate = (this.rRate + this.magicTurn) / DEG;

    // --- the path: along the nose flying, level along the heading hovering, plus the lift ---
    // (on the snow it slides along at a sleigh's pace until it lifts off)
    if (onG && !(climb > 0.05)) targetV = Math.min(targetV, 30);
    const vClimb = climb * SLEIGH_CLIMB;
    _tmp.copy(this.fwd).multiplyScalar(targetV);
    _tmp2.set(this.fwd.x, 0, this.fwd.z);
    if (_tmp2.lengthSq() > 1e-6) _tmp2.normalize();
    _tmp2.multiplyScalar(targetV);
    _tmp.lerp(_tmp2, hoverish);
    // (the climb / descend keys lift it at any speed; the stick does in a hover)
    _tmp.y += hoverish * vClimb + fly * clamp(c.lift ?? 0, -1, 1) * SLEIGH_CLIMB;
    const sT = _tmp.length();
    // the speed: up at 30 m/s^2 (boost: 250); down at 45 m/s^2 or a third of the speed a second,
    // whichever is more (from Mach 11 back to cruise in about ten seconds), twice that on the brakes
    const aUp = 30 + 220 * this.magicBoost;
    const aDown = braking ? Math.max(60, 0.6 * s0) : Math.max(45, 0.3 * s0);
    const s1 = Math.max(0, s0 + clamp(sT - s0, -aDown * dt, aUp * dt));
    // the direction: swings onto the target path quickly (the nose never turns faster than it can follow)
    if (sT > 1e-3) _tmp.multiplyScalar(1 / sT);
    if (s0 > 0.5) {
      _tmp2.copy(this.vel).multiplyScalar(1 / s0);
      if (sT > 1e-3) _tmp2.lerp(_tmp, 1 - Math.exp(-10 * dt));
      if (_tmp2.lengthSq() > 1e-9) _tmp2.normalize();
    } else _tmp2.copy(sT > 1e-3 ? _tmp : this.fwd);
    _acc.copy(this.vel);
    this.vel.copy(_tmp2).multiplyScalar(s1);
    if (!Number.isFinite(this.vel.x + this.vel.y + this.vel.z)) this.vel.set(0, 0, 0);
    if (this.vel.length() > vMax) this.vel.setLength(vMax);
    this.accel.subVectors(this.vel, _acc).multiplyScalar(dt > 0 ? 1 / dt : 0);
    this.pos.addScaledVector(this.vel, dt);

    // air data (no wind: magic)
    const Vn = this.vel.length();
    this.tas = Vn;
    this.cas = casFromTas(Vn, Math.max(0, this.pos.y));
    this.mach = Vn / _atm.a;
    this.qbar = 0.5 * _atm.rho * Vn * Vn;
    this.alpha = 0;
    this.beta = 0;
    this.nz = 1;
    this.vs = this.vel.y;
    this.gs = Math.hypot(this.vel.x, this.vel.z);
    this.thrust = (this.mass * G0) * (1 + this.magicBoost);
    this.stallWarning = false;
    this.departed = false;
    this.magicMode = Vn < 40 ? 'HOVER' : 'FLIGHT';

    // ground contact stays active: runners on the ground, or a crash if flown in too fast
    groundSurface(this.pos.x, this.pos.z, _surf);
    this.groundHeight = _surf.h;
    this.surfaceKind = _surf.kind;
    this.surfaceField = _surf.field;
    this.agl = this.pos.y - _surf.h;
    if (this.agl <= 0) {
      const sink = -this.vel.y;
      // (already sliding on the runners it just follows the ground)
      if (!this.onGround && (sink > 25 || this.gs > 120)) {
        this.crashed = true;
        this.crashCause = _surf.kind === 'water' ? 'IMPACTED THE SEA' : 'CONTROLLED FLIGHT INTO TERRAIN';
        if (_surf.kind === 'water') this.intoWater();
        return;
      }
      this.pos.y = _surf.h;
      this.agl = 0;
      if (this.vel.y < 0) this.vel.y = 0;
      if (!this.onGround) this.touchdowns++;
      this.onGround = true;
      // the runners drag: the sleigh stops on the snow
      const f = Math.max(0, 1 - 1.5 * dt);
      if (targetV < 1) this.vel.x *= f, this.vel.z *= f;
      // runners sit level
      _euler.set(0, -this.headingFromFwd() * DEG, 0, 'YXZ');
      this.quat.slerp(_q2.setFromEuler(_euler), Math.min(1, 6 * dt));
      this.updateAxes();
    } else if (this.agl > 0.3) this.onGround = false;
    this.computeAttitude();
  }

  private computeAttitude(): void {
    const f = this.fwd;
    this.pitchAngle = Math.asin(clamp(f.y, -1, 1)) / DEG;
    // on the ground the heading is the wheels' own (the attitude is built from it, tilted
    // with a pitching, rolling deck); reading it back from the tilted nose would creep
    if (!this.onGround) this.heading = this.headingFromFwd();
    // bank: angle of right wing below horizon around the forward axis
    const horizRight = _tmp.set(-f.z, 0, f.x);
    if (horizRight.lengthSq() < 1e-9) horizRight.set(1, 0, 0);
    horizRight.normalize();
    const upH = _tmp2.crossVectors(horizRight, f).normalize();
    this.bank = Math.atan2(-this.right.y, this.up.dot(upH)) / DEG;
    const V = this.vel.length();
    this.gamma = V > 1 ? Math.asin(clamp(this.vel.y / V, -1, 1)) / DEG : 0;
  }

  /** Current weight / thrust ratio etc. for the HUD. */
  get thrustToWeight(): number {
    return this.thrust / (this.mass * G0);
  }
}
