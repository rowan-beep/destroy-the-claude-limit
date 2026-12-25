// Auto-Fly: a complete autopilot, gate to gate.
//
// It flies like a fighter pilot in a hurry: hard turns, steep climbs and
// dives with the speedbrake out, a short final, and full power whenever it
// helps.
//
//  TAKEOFF    on the runway: brakes off, military power (afterburner when the
//             jet is heavy), nosewheel steering on the centreline, rotate at
//             the jet's rotation speed, gear up once climbing.
//  CLIMB      a steep pull-up straight ahead to 600 ft above the ground, then
//             onto course.
//  CRUISE     a straight track from where it started to the destination: it
//             corrects any drift back onto the line (so wind and the climb-out
//             turn never leave it off course), holds the chosen speed (any
//             speed up to the jet's top speed; afterburner when it takes it)
//             and height (climbing at up to 30 degrees), and climbs over any
//             terrain in its path.
//  DESCENT    to an airfield with auto-land on: arrival.ts plans the quickest way
//             from the jet to the runway (a turn, a straight, a turn, a short
//             final), clear of the hills. It dives for it at once, as steeply
//             as the jet's drag can hold the speed (up to 35 degrees), then
//             runs in low and fast.
//  APPROACH   it flies that route: hard turns, and the braking left as late as
//             it can be. A full circle is the last thing it tries.
//  FINAL      the last mile and a half or more, down the 3 degree glideslope,
//             slowing to the jet's landing speed with the gear down.
//  FLARE      a few metres up it rounds out and closes the throttle.
//  ROLLOUT    speedbrake, nose down, wheel brakes, steering on the centreline,
//             to a full stop. Then it hands the jet back.
//
// Only if it really cannot land (it would touch down too far along the runway,
// or beside it) it goes around: a climb straight ahead, then the quickest way
// back round. Without auto-land, or to
// a point that is not an airfield, it circles overhead on arrival. Any stick
// input hands control straight back to the pilot.

import * as THREE from 'three';
import type { Aircraft } from '../aircraft/aircraft';
import type { Steerpoint } from '../avionics/nav';
import type { AirfieldDef } from '../world/islands';
import { type SteerOptions, steerToward } from '../ai/steering';
import { SLEIGH_CRUISE } from '../aircraft/specs';
import { terrainHeight } from '../world/terrain';
import { FT, KT, NM, DEG } from '../core/constants';
import { clamp } from '../core/math';
import { wind } from '../core/weather';
import { GLIDESLOPE_DEG, GS_AIMPOINT } from '../avionics/nav';
import { type Arrival, DECK_FINAL, Descent, RUNWAY_FINAL, type Runway, planArrival, runwayEnds } from './arrival';
import { Carrier, carrierOf } from '../world/carriers';
import { DECK_HEIGHT, LANDING_AREA } from '../world/islands';
import { Tanker, aarKind, contactTarget, receiverPoint } from './tanker';

const CV_GS = 3.5 * DEG;
/** Carrier on-speed: knots over each jet's book approach speed (what it needs to hold the
 * 3.5 degree path at a comfortable angle of attack in this flight model). */
const CV_SPEED_ADD: Partial<Record<string, number>> = { RAFALE: 40, MIG31: 55, SR71: 45, X15: 40, GRIPEN: 30 };
/** how far behind the main wheels the hook point trails (m, beyond the gear) */
const HOOK_AFT = 4.6;

/** Top speed (kt, true) for a jet: its Mach limit at the tropopause. */
export function topSpeedKts(maxMach: number): number {
  return Math.round((maxMach * 573) / 10) * 10;
}

/** Afterburner use: never, only when the chosen speed needs it, or lit the whole way. */
export type AbMode = 'off' | 'auto' | 'max';

export type AfPhase = 'takeoff' | 'climb' | 'cruise' | 'descent' | 'approach' | 'final' | 'flare' | 'rollout' | 'stopped' | 'orbit' | 'tanker';

const ORBIT_MIN = 3 * NM;
const TAN_GS = Math.tan(GLIDESLOPE_DEG * DEG);

const _dir = new THREE.Vector3();
const _rad = new THREE.Vector3();
const _p = new THREE.Vector3();
const _vt = new THREE.Vector3();
const _bk = new THREE.Vector3();
const _pt = { x: 0, z: 0 };
const _q = { x: 0, z: 0 };

/** How hard each jet slows down at 300 kt, full of fuel, throttle closed and speedbrake out (m/s/s, measured). */
const BRAKE: Partial<Record<string, number>> = {
  F15EX: 3.2, FA18EF: 2.4, F16C: 2.3, TYPHOON: 3.5, SU35: 2.8, RAFALE: 3, F22: 2.8, MIG31: 2, SR71: 1.4, X15: 2, SU57: 3, GRIPEN: 3, J20: 2.8, F35A: 2.6, SLEIGH: 8,
};
export class AutoFly {
  engaged = false;
  /** null = hold the heading it was engaged on */
  dest: Steerpoint | null = null;
  speedKts = 600;
  altFt = 20000;
  /** land at the destination airfield */
  autoLand = true;
  abMode: AbMode = 'auto';
  arrived = false;
  phase: AfPhase = 'cruise';
  /** callouts for the HUD / radio */
  onCall: ((text: string, kind: 'info' | 'good' | 'warn') => void) | null = null;
  private holdDir = new THREE.Vector3(0, 0, -1);
  private origin = new THREE.Vector3();
  private rwy: Runway | null = null;
  /** the planned way to the runway, and when it was planned (s since engaging) */
  private arr: Arrival | null = null;
  private arrT = 0;
  private clock = 0;
  /** how far above its route it was when it last planned again for that (m) */
  private wasHigh = 0;
  /** its speed at the start of the route's first turn (m/s, calibrated) */
  private leadV = 0;
  private readonly sleighAim = new THREE.Vector3();
  /** how this jet comes down, at today's weight */
  private way: Descent = new Descent(2.6, 100, RUNWAY_FINAL);
  /** the height it holds until it is time to come down (m) */
  private holdY = 0;
  private goArounds = 0;
  private phaseT = 0;
  private locCap = false;
  private gsCap = false;
  private heavy = false;
  private takeoffHdg = 0;
  private gearUp = false;
  private rollCalled = false;
  private appBonus = 0;
  private flarePitch = 0;
  /** glideslope integrator (m s) */
  private gsI = 0;
  private lastGam = 0;
  /** throttle controller: integrator (the trim that holds the speed), burner latch */
  private thrI = 0.8;
  private abOn = false;
  private abTimer = 0;
  /** smoothed height command (m) */
  private altCmd = 0;
  /** auto-landing on a carrier: the ship, and the predicted time to touchdown (s) */
  private carrier: Carrier | null = null;
  private cvTd = -1;
  private cvBolters = 0;
  /** how late it is for the deck (s) */
  private cvLate = 0;
  private dtLast = 1 / 120;
  private ePrev = 0;
  private aoaGuard = 0;
  private eDotF = 0;
  /** why the last wave-off happened (diagnostics) */
  woWhy = '';
  /** the TANKER program: the KC-46 to join, and how far it is */
  tanker: Tanker | null = null;
  tankerDist = 0;
  /** the touchdown point and landing direction where the ship will be at touchdown */
  private cv = { x: 0, z: 0, y: 0, ux: 0, uz: -1, d: 0, e: 0 };

  /** Fly to the KC-46 and into its auto-connect envelope (from the runway too: it takes off first). */
  engageTanker(p: Aircraft, tanker: Tanker): void {
    this.engage(p, null, Math.round(tanker.speed / KT) + 40, Math.round(tanker.alt / FT), false, 'auto');
    this.tanker = tanker;
    this.tankerDist = p.fm.pos.distanceTo(tanker.pos);
    if (this.phase !== 'takeoff') this.phase = 'tanker';
  }

  engage(p: Aircraft, dest: Steerpoint | null, speedKts: number, altFt: number, autoLand = true, abMode: AbMode = 'auto'): void {
    this.tanker = null;
    this.abMode = abMode;
    this.thrI = clamp(p.controls.throttle, 0.4, 1);
    this.abOn = abMode === 'max' || p.fm.throttleLever > 1.001;
    this.abTimer = 0;
    this.altCmd = p.fm.pos.y;
    this.dest = dest;
    this.speedKts = speedKts;
    this.altFt = altFt;
    this.autoLand = autoLand;
    // a carrier: its own approach (the ship moves and turns), straight to the wires
    this.carrier = autoLand ? carrierOf(dest?.field) ?? null : null;
    this.cvTd = -1;
    this.cvBolters = 0;
    this.appBonus = 0;
    this.arrived = false;
    this.rwy = null;
    this.goArounds = 0;
    this.arr = null;
    this.clock = 0;
    this.wasHigh = 0;
    this.way = this.wayDown(p);
    this.locCap = this.gsCap = false;
    this.holdDir.set(p.fm.fwd.x, 0, p.fm.fwd.z);
    if (this.holdDir.lengthSq() < 1e-6) this.holdDir.set(0, 0, -1);
    this.holdDir.normalize();
    this.origin.copy(p.fm.pos);
    this.engaged = true;
    this.phaseT = 0;
    this.gearUp = !p.fm.onGround;
    this.rollCalled = false;
    // a carrier approach starts a little above the book speed (the deck is no place to learn it)
    this.appBonus = 0;
    this.aoaGuard = 0;
    if (p.fm.onGround) {
      this.phase = 'takeoff';
      this.takeoffHdg = p.fm.heading;
      this.heavy = p.fm.mass > p.spec.emptyMass + p.spec.internalFuel * 0.9 + 2500;
    } else this.phase = 'cruise';
    if (this.landing() && !this.carrier) this.rwy = this.pickRunway(dest!.field!);
    if (this.carrier && !p.fm.onGround) p.fm.hookDown = false;
  }

  disengage(): void {
    this.engaged = false;
  }

  private landing(): boolean {
    return !!this.autoLand && !!this.dest?.field;
  }

  private set(ph: AfPhase, call?: string, kind: 'info' | 'good' | 'warn' = 'info'): void {
    if (this.phase === ph) return;
    this.phase = ph;
    this.phaseT = 0;
    if (call) this.onCall?.(call, kind);
  }

  /** Distance (NM) to go, or null when holding a heading. */
  distanceNm(p: Aircraft): number | null {
    if (!this.dest) return null;
    return Math.hypot(this.dest.x - p.fm.pos.x, this.dest.z - p.fm.pos.z) / NM;
  }

  /** Short status for the HUD. */
  label(p: Aircraft): string {
    const d = this.distanceNm(p);
    const where = this.dest ? `${this.dest.short || this.dest.name}` : 'HDG HOLD';
    const spd = `${this.speedKts} KT · ${Math.round(this.altFt / 1000)}K FT${this.abMode === 'max' ? ' · AB MAX' : this.abMode === 'off' ? ' · NO AB' : this.abOn ? ' · AB' : ''}`;
    switch (this.phase) {
      case 'takeoff':
        return `AUTO-FLY TAKEOFF → ${where}`;
      case 'climb':
        return `AUTO-FLY CLIMB → ${where} · ${spd}`;
      case 'cruise':
        return `AUTO-FLY → ${where}${d !== null ? ` ${Math.round(d)} NM` : ''} · ${spd}`;
      case 'descent':
        return `AUTO-FLY DESCENT → ${where} ${Math.round(d ?? 0)} NM`;
      case 'approach':
        if (this.carrier) return `AUTO-LAND CARRIER APPROACH · ${this.carrier.name}`;
        return `AUTO-LAND APPROACH RWY ${this.rwy?.name ?? ''} · ${Math.round(d ?? 0)} NM`;
      case 'final':
        if (this.carrier) return `AUTO-LAND CARRIER FINAL · ON THE BALL · ${(this.cv.d / NM).toFixed(1)} NM`;
        return `AUTO-LAND FINAL RWY ${this.rwy?.name ?? ''}${this.locCap ? ' LOC' : ''}${this.gsCap ? ' GS' : ''} · ${(this.distToAim(p) / NM).toFixed(1)} NM`;
      case 'flare':
        return 'AUTO-LAND FLARE';
      case 'rollout':
        return 'AUTO-LAND ROLLOUT';
      case 'stopped':
        return 'AUTO-LAND STOPPED';
      case 'orbit':
        return `AUTO-FLY → ${where} ORBIT · ${spd}`;
      case 'tanker':
        return `AUTO-FLY → KC-46 TANKER · ${this.tankerDist < 1000 ? `${Math.round(this.tankerDist)} M` : `${(this.tankerDist / NM).toFixed(1)} NM`} · HANDS OFF, IT CONNECTS BY ITSELF`;
    }
  }

  // -------------------------------------------------------------------------
  // Runway and approach geometry
  // -------------------------------------------------------------------------

  /** The runway end into the wind, until the arrival is planned (the plan may choose the other one). */
  private pickRunway(f: AirfieldDef): Runway {
    const head = (r: Runway) => Math.cos((wind.fromDeg - r.hdg) * DEG);
    const [a, b] = runwayEnds(f);
    return head(a) >= head(b) ? a : b;
  }

  /** Along-track distance before the aim point (m, + = short of it) and cross-track (m, + = right). */
  private track(p: Aircraft): { s: number; e: number } {
    const r = this.rwy!;
    const dx = p.fm.pos.x - r.aim.x, dz = p.fm.pos.z - r.aim.z;
    const along = dx * r.ux + dz * r.uz;
    // right of the landing direction: (ux, uz) rotated clockwise seen from above = (-uz, ux)
    const e = dx * -r.uz + dz * r.ux;
    return { s: -along, e };
  }

  private distToAim(p: Aircraft): number {
    const r = this.rwy;
    if (!r) return 0;
    return Math.hypot(p.fm.pos.x - r.aim.x, p.fm.pos.z - r.aim.z);
  }

  /** Glide path height (world) at `s` metres before the aim point. */
  private glideY(s: number): number {
    return this.rwy!.f.elev + this.way.height(s);
  }

  // -------------------------------------------------------------------------
  // Flying
  // -------------------------------------------------------------------------

  /**
   * Limit how far the requested horizontal direction is from where the jet is
   * going now, so a big course change is flown as a steady, level turn
   * rather than one large (and, bank-limited, sagging) steering command.
   */
  private limitTurn(p: Aircraft, dir: THREE.Vector3, maxDeg = 25): void {
    const vx = p.fm.vel.x, vz = p.fm.vel.z;
    const vh = Math.hypot(vx, vz);
    if (vh < 20) return;
    const cur = Math.atan2(vx, -vz);
    const want = Math.atan2(dir.x, -dir.z);
    const d = ((want - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const lim = maxDeg * DEG;
    if (Math.abs(d) <= lim) return;
    const h = cur + Math.sign(d) * lim;
    dir.set(Math.sin(h), 0, -Math.cos(h));
  }

  /**
   * With the gear down and slow, the jets' flight controls switch to the
   * powered-approach law: the stick commands pitch RATE (7 deg/s at full
   * stick) and the jet holds its attitude hands-off, with angle of attack
   * capped at 16 degrees. Steering it like the normal G law gives almost no
   * response, so on final and in the flare the flight path is flown through
   * this law directly: pitch rate proportional to the flight-path-angle error,
   * damped by how fast the flight path is already changing. `rate`: how fast
   * the wanted path itself is changing (the round-out of the flare).
   */
  private pathPitch(p: Aircraft, gamCmd: number, dt: number, gain: number, rate = 0): void {
    const fm = p.fm;
    const V = Math.max(40, fm.vel.length());
    const gam = Math.asin(clamp(fm.vel.y / V, -1, 1));
    const gamRate = dt > 0 ? (gam - this.lastGam) / dt : 0;
    this.lastGam = gam;
    // (and in a turn the nose has to keep coming round as well)
    const b = clamp(fm.bank, -60, 60) * DEG;
    if (p.type === 'SLEIGH') {
      p.controls.aim = this.sleighAim.set(fm.fwd.x, 0, fm.fwd.z).normalize().multiplyScalar(Math.cos(gamCmd)).setY(Math.sin(gamCmd));
      return;
    }
    const q = clamp(gain * (gamCmd - gam) + ((9.81 / V) * Math.sin(b) * Math.sin(b)) / Math.cos(b) + rate + 0.7 * (rate - gamRate), -6.5 * DEG, 6.5 * DEG);
    p.controls.pitch = clamp(q / (7 * DEG), -1, 1);
  }

  /** Is the powered-approach (gear-down) control law in charge? */
  private gearLaw(p: Aircraft): boolean {
    return p.type !== 'SLEIGH' && p.fm.gearPos > 0.5 && p.fm.cas < 300 * KT;
  }

  /** Highest ground along a direction ahead. */
  private groundAhead(p: Aircraft, dx: number, dz: number, look: number): number {
    let g = 0;
    for (let k = 0; k <= 10; k++) {
      const s = (k / 10) * look;
      g = Math.max(g, terrainHeight(p.fm.pos.x + dx * s, p.fm.pos.z + dz * s));
    }
    return g;
  }

  /** True-airspeed target (kt) -> calibrated, within the jet's limits. */
  private casFor(p: Aircraft, kts: number): number {
    const fm = p.fm;
    const ratio = fm.tas > 30 ? fm.cas / fm.tas : 1;
    return Math.min(kts * KT * ratio, p.spec.maxIasKts * KT * 0.97);
  }

  /**
   * Smooth throttle to hold a calibrated airspeed. A PI controller with
   * acceleration damping: the integrator finds the steady throttle for this
   * speed and height and the lever only moves slowly around it, so the engines
   * stay spooled up (never below `floor`) instead of pumping between idle and
   * full power. The afterburner is latched: in AUTO it lights only after the
   * jet has sat below the chosen speed at full military power for a few
   * seconds, and goes out only after it has been well over for a few seconds;
   * MAX keeps it lit, OFF never lights it. `quick`: a fast, firm hand on the
   * throttle (the burner in and out within a second, the lever slammed), for
   * closing on a target or slowing hard onto final.
   */
  private thrust(p: Aircraft, cas: number, dt: number, floor: number, allowAb = true, sbKt = 30, quick = false): void {
    const fm = p.fm;
    const c = p.controls;
    if (p.type === 'SLEIGH') {
      // the lever is the speed itself
      c.throttle = clamp((cas * (fm.cas > 30 ? fm.tas / fm.cas : 1)) / SLEIGH_CRUISE, 0.05, 1);
      c.speedbrake = false;
      return;
    }
    const errKt = (cas - fm.cas) / KT;
    const v = Math.max(1, fm.vel.length());
    const along = (fm.accel.x * fm.vel.x + fm.accel.y * fm.vel.y + fm.accel.z * fm.vel.z) / v;
    // afterburner latch
    const mode = allowAb ? this.abMode : 'off';
    if (mode === 'max') this.abOn = true;
    else if (mode === 'off') this.abOn = false;
    else {
      const wantOn = !this.abOn && this.thrI > 0.985 && errKt > (quick ? 4 : 8);
      const wantOff = this.abOn && errKt < (quick ? -4 : -12);
      this.abTimer = wantOn || wantOff ? this.abTimer + dt : 0;
      if (this.abTimer > (quick ? 0.6 : 3)) {
        this.abOn = !this.abOn;
        this.abTimer = 0;
        this.thrI = this.abOn ? 1.03 : 0.97;
      }
    }
    const lo = this.abOn ? 1.02 : floor;
    const hi = this.abOn ? 1.1 : 1.0;
    const k = quick ? 4 : 1;
    this.thrI = clamp(this.thrI + errKt * 0.004 * k * dt, lo, hi);
    const thr = clamp(this.thrI + errKt * 0.008 * k - along * 0.04, lo, hi);
    c.throttle = clamp(c.throttle + clamp(thr - c.throttle, -0.4 * k * dt, 0.4 * k * dt), lo, hi);
    // the speedbrake only for a big overspeed (a steep descent), never to hold speed
    c.speedbrake = errKt < -sbKt;
  }

  /** Fly one physics step. */
  control(p: Aircraft, dt: number): void {
    const fm = p.fm;
    const c = p.controls;
    this.phaseT += dt;
    this.clock += dt;
    c.speedbrake = false;
    c.wheelBrake = 0;
    c.aim = null;

    // --- on the ground ---------------------------------------------------------
    if (this.phase === 'takeoff') return this.takeoff(p, dt);
    // --- the tanker join -------------------------------------------------------
    if (this.phase === 'tanker' && this.tanker) return this.flyTanker(p, dt);
    if (this.carrier && this.phase !== 'climb') {
      if (this.phase === 'rollout' || this.phase === 'stopped' || fm.trap) return this.carrierRollout(p);
      const dShip = Math.hypot(fm.pos.x - this.carrier.x, fm.pos.z - this.carrier.z);
      // start in time to get down from cruise height
      const startAt = this.way.distance(fm.pos.y) + 14000 + (fm.tas * fm.tas) / 9.81;
      if (this.phase === 'approach' || this.phase === 'final' || dShip < startAt) return this.carrierApproach(p, dt);
    }
    if (this.phase === 'rollout' || this.phase === 'stopped') return this.rollout(p, dt);
    if (fm.onGround && (this.phase === 'flare' || this.phase === 'final')) {
      this.set('rollout', 'TOUCHDOWN', 'good');
      return this.rollout(p, dt);
    }

    // a go-around that touches the runway: roll on and lift off again (touch and go)
    if (this.phase === 'climb' && fm.onGround) return this.takeoff(p, dt);

    // --- climb-out: wings level on the runway heading, pulling up steeply as the speed builds,
    // to 600 ft above the ground
    if (this.phase === 'climb') {
      if (!this.gearUp && fm.agl > 10 && fm.vs > 1) this.gearUp = true;
      c.gearDown = !this.gearUp;
      const h = this.takeoffHdg * DEG;
      const pull = (fm.cas > 210 * KT ? 22 : 12) * DEG;
      _dir.set(Math.sin(h), 0, -Math.cos(h)).multiplyScalar(Math.cos(pull)).setY(Math.sin(pull));
      this.steer(p, _dir, { gCap: 3.5, tau: 1.0, maxBank: 8 });
      c.throttle = this.takeoffPower(fm.cas < 250 * KT, p.type === 'SLEIGH');
      if (this.carrier && fm.agl > 250 && fm.cas > 170 * KT && this.phaseT > 6) {
        this.thrI = Math.min(1, c.throttle);
        this.set('approach', this.goArounds > 0 || this.cvBolters > 0 ? 'CLIMBING OUT — BACK AROUND FOR ANOTHER PASS' : 'TURNING BACK FOR THE CARRIER APPROACH');
        return;
      }
      if (fm.agl > 600 * FT && fm.cas > 200 * KT) {
        this.thrI = Math.min(1, c.throttle);
        this.abOn = this.abMode === 'max';
        c.gearDown = false;
        this.origin.copy(fm.pos);
        this.set(this.tanker ? 'tanker' : 'cruise', this.tanker ? 'CLIMB-OUT COMPLETE — JOINING THE TANKER' : 'CLIMB-OUT COMPLETE — ON COURSE');
      }
      return;
    }
    c.gearDown = false;

    // --- approach, final, flare -------------------------------------------------
    if (this.rwy && (this.phase === 'final' || this.phase === 'flare')) return this.final(p, dt);
    if (this.rwy && (this.arr || this.arrivalDue(p))) return this.arrive(p, dt);

    // --- cruise / descent / orbit -----------------------------------------------
    const d = this.dest;
    let wantAlt = this.altFt * FT;
    const wantKts = this.speedKts;
    if (d) {
      _rad.set(fm.pos.x - d.x, 0, fm.pos.z - d.z);
      const dist = _rad.length();
      if (this.rwy) {
        // cruise until it is time to come down (arrivalDue), straight for the field, and never
        // higher than there is still distance to come down from again
        wantAlt = Math.min(wantAlt, this.usefulHeight(p, dist));
        _dir.copy(_rad).multiplyScalar(-1).normalize();
        this.courseCorrect(p, d.x, d.z, _dir);
      } else {
        const ORBIT_R = Math.max(ORBIT_MIN, (fm.tas * fm.tas) / (9.81 * Math.tan(35 * DEG)));
        if (dist < ORBIT_R * 1.3 && !this.arrived) {
          this.arrived = true;
          this.set('orbit', `ARRIVED — ORBITING ${d.name}`, 'good');
        }
        if (this.arrived && dist > ORBIT_R * 2.5) {
          this.arrived = false;
          this.set('cruise');
        }
        if (this.carrier) wantAlt = Math.min(wantAlt, this.usefulHeight(p, dist));
        if (this.arrived) {
          _rad.divideScalar(Math.max(dist, 1));
          _dir.set(-_rad.z, 0, _rad.x).addScaledVector(_rad, -clamp((dist - ORBIT_R) / ORBIT_R, -1, 1) * 0.8);
        } else {
          _dir.copy(_rad).multiplyScalar(-1).normalize();
          this.courseCorrect(p, d.x, d.z, _dir);
        }
      }
    } else _dir.copy(this.holdDir);
    _dir.setY(0).normalize();
    this.limitTurn(p, _dir, 90);
    // always clear the terrain ahead (and a little to each side of the track)
    const look = Math.max(5000, fm.tas * 60);
    const ground = this.groundAhead(p, _dir.x, _dir.z, look);
    wantAlt = Math.max(wantAlt, ground + 330);
    // the height command moves smoothly (terrain ahead can't jerk it about);
    // climbs to clear high ground are never held back
    const up = wantAlt > this.altCmd;
    this.altCmd += clamp(wantAlt - this.altCmd, -90 * dt, (up && wantAlt - fm.pos.y > 200 ? 160 : 60) * dt);
    if (wantAlt > fm.pos.y + 150) this.altCmd = Math.max(this.altCmd, wantAlt);
    // vertical speed proportional to the height error (a firm capture, with a small dead band so
    // it doesn't chase every metre): steep climbs when there is speed for them, dives on the descent
    const err = this.altCmd - fm.pos.y;
    const e = Math.abs(err) < 8 ? 0 : err - Math.sign(err) * 8;
    const V = Math.max(60, fm.vel.length());
    const vsMax = err > 0 ? Math.min(160, V * Math.sin((fm.cas > 280 * KT ? 30 : 12) * DEG)) : 60;
    const vs = clamp(e * 0.08, -vsMax, vsMax);
    const climb = Math.asin(clamp(vs / V, -0.6, 0.6));
    // hard turns, as hard as it can hold its height in; the ground coming up ahead: wings nearly level and climb
    const near = this.groundComing(p);
    this.turnTo(p, fm.pos.x + _dir.x * V * 4, fm.pos.z + _dir.z * V * 4, near ? (near > 1 ? 40 : 25) * DEG : climb, near ? 30 : 80, near ? 7 : 6);
    if (near) {
      c.throttle = this.abMode === 'off' ? 1 : 1.1;
      return;
    }
    this.thrust(p, this.casFor(p, wantKts), dt, 0.45);
  }

  /**
   * The TANKER program: a rendezvous with the KC-46. The jet runs in at full
   * speed (up to 390 kt faster than the tanker), climbing or diving at up to
   * 30 degrees, and brakes hard at the last moment (idle and speedbrake, on a
   * steady-deceleration profile) to arrive at the pre-contact point, a little
   * behind and below the boom's nozzle (or the basket), still closing; the
   * tanker's auto-connect takes it from there. From ahead of the tanker it
   * swings round behind it first, so it never meets it head-on.
   */
  private flyTanker(p: Aircraft, dt: number): void {
    const tk = this.tanker!;
    const fm = p.fm;
    const c = p.controls;
    c.gearDown = false;
    const kind = aarKind(p.spec.type) === 'probe' ? 'probe' : 'boom';
    const goal = tk.toWorld(contactTarget(kind).add(new THREE.Vector3(0, -1.5, 12)));
    // (the goal is for the receptacle / probe: offset it to the jet's own reference point)
    _p.copy(receiverPoint(p, kind)).applyQuaternion(fm.quat);
    goal.sub(_p);
    _rad.copy(goal).sub(fm.pos);
    const dist = _rad.length();
    this.tankerDist = dist;
    // not behind the tanker yet: first to a point 3 km behind it, on this side, then in
    const back = _bk.copy(tk.vel).setY(0).normalize();
    const along = (fm.pos.x - tk.pos.x) * back.x + (fm.pos.z - tk.pos.z) * back.z; // + = ahead of it
    let target = dist;
    let rejoin = false;
    if (along > -600 && dist > 900) {
      rejoin = true;
      const side = (fm.pos.x - tk.pos.x) * -back.z + (fm.pos.z - tk.pos.z) * back.x >= 0 ? 1 : -1;
      _rad.set(tk.pos.x - back.x * 3000 - back.z * side * 1200, goal.y, tk.pos.z - back.z * 3000 + back.x * side * 1200).sub(fm.pos);
      target = _rad.length() + 3000;
    }
    // closing speed: as fast as the jet can go far out, then a steady 2.5 m/s/s deceleration
    // that arrives at the pre-contact point still closing at 8 m/s
    const closure = Math.min(200, Math.sqrt(64 + 2 * 2.5 * Math.max(0, target - 15)));
    _dir.copy(_rad).divideScalar(Math.max(_rad.length(), 1e-3));
    // far out, climbs and dives up to 30 degrees
    if (dist > 1500) {
      const lim = Math.sin(30 * DEG);
      if (Math.abs(_dir.y) > lim) {
        const h = Math.hypot(_dir.x, _dir.z);
        const s = Math.sqrt(1 - lim * lim) / Math.max(h, 1e-6);
        _dir.set(_dir.x * s, Math.sign(_dir.y) * lim, _dir.z * s);
      }
    }
    // (swinging round behind it: flat out for the point behind it, never held back by the
    // tanker coming the other way)
    if (rejoin) _vt.copy(_dir).multiplyScalar(tk.speed + 150);
    else _vt.copy(tk.vel).addScaledVector(_dir, closure);
    // far out never slower than 250 kt (a slow jet low down sinks into the hills)
    const want = dist > 3000 ? Math.max(_vt.length(), this.casFor(p, 250) * (fm.tas / Math.max(1, fm.cas))) : _vt.length();
    _dir.copy(_vt).normalize();
    // the straight line up to the tanker can run into high ground (a join from
    // low level near the hills): keep clear of the terrain ahead, as every other leg does
    if (dist > 400) {
      const hl = Math.hypot(_dir.x, _dir.z);
      if (hl > 1e-3) {
        const hx = _dir.x / hl, hz = _dir.z / hl;
        const ground = this.groundAhead(p, hx, hz, Math.max(5000, fm.tas * 45));
        const short = ground + 450 - fm.pos.y;
        if (short > 0) {
          const minClimb = Math.sin(Math.min(1, short / 800) * 20 * DEG);
          if (_dir.y < minClimb) {
            const k = Math.sqrt(1 - minClimb * minClimb);
            _dir.set(hx * k, minClimb, hz * k);
          }
        }
      }
    }
    const close = dist < 400;
    this.steer(p, _dir, { gCap: close ? 2.5 : 7, tau: close ? 1.2 : 0.6, maxBank: close ? 25 : 85, allowPush: false });
    this.thrust(p, this.casFor(p, want / KT), dt, close ? 0.25 : 0.0, dist > 2500, close ? 3 : 6, true);
  }

  /**
   * Hold the straight line from the start point to (tx, tz): turn the desired
   * course toward the line in proportion to the cross-track error.
   */
  private courseCorrect(p: Aircraft, tx: number, tz: number, out: THREE.Vector3): void {
    const o = this.origin;
    const lx = tx - o.x, lz = tz - o.z;
    const len = Math.hypot(lx, lz);
    if (len < 5000) return;
    const ux = lx / len, uz = lz / len;
    const dx = p.fm.pos.x - o.x, dz = p.fm.pos.z - o.z;
    const along = dx * ux + dz * uz;
    if (along < 0 || along > len - 8000) return;
    const cross = dx * -uz + dz * ux; // + = right of the line
    const corr = clamp(-cross / 6000, -1, 1) * 35 * DEG;
    const c = Math.cos(corr), s = Math.sin(corr);
    // rotate the line direction by corr (clockwise seen from above = right)
    out.set(ux * c - uz * s, 0, uz * c + ux * s);
  }

  /** Takeoff / climb-out power: full burner on MAX, burner to 250 kt on AUTO, military power on OFF. */
  private takeoffPower(early: boolean, sleigh = false): number {
    if (sleigh) return 0.7; // (its burner is Mach 11)
    if (this.abMode === 'max') return 1.1;
    if (this.abMode === 'off') return 1.0;
    return early ? 1.1 : 1.0;
  }

  private takeoff(p: Aircraft, dt: number): void {
    const fm = p.fm;
    const c = p.controls;
    c.gearDown = true;
    c.wheelBrake = 0;
    c.throttle = this.takeoffPower(true, p.type === 'SLEIGH');
    if (fm.onGround) {
      c.roll = 0;
      // hold the centreline with the nosewheel / rudder
      let herr = ((this.takeoffHdg - fm.heading + 540) % 360) - 180;
      const f = fm.surfaceField;
      if (f) {
        const s = Math.sign(Math.cos((fm.heading - f.heading) * DEG)) || 1;
        const dx = fm.pos.x - f.x, dz = fm.pos.z - f.z;
        const across = (dx * f.rxv + dz * f.rzv) * s;
        const rh = s > 0 ? f.heading : f.heading + 180;
        herr = ((rh - fm.heading + 540) % 360) - 180 - clamp(across * 0.6, -6, 6);
        this.takeoffHdg = rh;
      }
      c.yaw = clamp(herr * 0.1, -1, 1);
      const vr = p.spec.rotateKts * KT * (this.heavy ? 1.08 : 1);
      if (fm.cas > vr) c.pitch = clamp((11 - fm.pitchAngle) * 0.08, 0, 0.7);
      else c.pitch = 0;
      if (!this.rollCalled) {
        this.rollCalled = true;
        this.onCall?.(`TAKEOFF ROLL — ${this.takeoffPower(true, p.type === 'SLEIGH') > 1 ? 'AFTERBURNER' : 'MIL POWER'}`, 'info');
      }
      return;
    }
    this.set('climb', 'AIRBORNE — POSITIVE CLIMB, GEAR UP');
    void dt;
  }

  /** Steer at a direction. Santa's sleigh has no stick to speak of: it goes where it is pointed. */
  private steer(p: Aircraft, dir: THREE.Vector3, opt: SteerOptions): void {
    if (p.type === 'SLEIGH') p.controls.aim = this.sleighAim.copy(dir).normalize();
    else steerToward(p, dir, opt);
  }

  /**
   * A smooth coordinated turn: bank for the sideways acceleration that takes
   * the jet through the point (tx, tz), and pull just enough at the bank it
   * has to keep the flight path at `gam`. (The dogfight steering rolls and
   * pulls in pulses, which throws a jet off a curved approach.)
   */
  private turnTo(p: Aircraft, tx: number, tz: number, gam: number, maxBank: number, gCap: number): void {
    const fm = p.fm;
    const c = p.controls;
    const V = Math.max(50, fm.vel.length());
    const vh = Math.max(20, Math.hypot(fm.vel.x, fm.vel.z));
    const ux = fm.vel.x / vh, uz = fm.vel.z / vh;
    const dx = tx - fm.pos.x, dz = tz - fm.pos.z;
    const L = Math.max(100, Math.hypot(dx, dz));
    if (p.type === 'SLEIGH') {
      c.aim = this.sleighAim.set(dx, Math.tan(gam) * Math.hypot(dx, dz), dz).normalize();
      return;
    }
    const cross = (dx * -uz + dz * ux) / L; // + = to the right
    const ahead = (dx * ux + dz * uz) / L;
    const side = (2 * vh * vh * (ahead > 0 ? cross : Math.sign(cross || 1))) / L;
    const g0 = Math.asin(clamp(fm.vel.y / V, -1, 1));
    // a hard turn with height to lose: roll right over and pull, so the same G turns the jet and
    // brings the nose down (a slice), instead of hanging in the bank with nothing on the wings
    const most = Math.min(this.pull(p, fm.cas), gCap) * 9.81;
    // (only with plenty of air underneath)
    if (gam - g0 < -5 * DEG && Math.abs(side) > 6 && maxBank > 60 && fm.agl > 600) {
      const down = 9.81 * Math.cos(g0) + clamp((V * (gam - g0)) / 1.1, -22, 0);
      const across = clamp(side, -most, most);
      const over = fm.agl > 1400 ? 125 : 95;
      const bank = clamp(Math.atan2(across, down) / DEG, -over, over);
      c.roll = clamp((bank - fm.bank) * 0.035 - fm.rollRate * 0.006, -1, 1);
      c.yaw = 0;
      c.gOverride = false;
      const b = fm.bank * DEG;
      const n = clamp((across * Math.sin(b) + down * Math.cos(b)) / 9.81, 0, most / 9.81);
      const n0 = Math.cos(g0) * Math.cos(b);
      c.pitch = clamp(n >= n0 ? (n - n0) / Math.max(0.2, p.spec.gLimit - n0) : (n - n0) / Math.max(0.2, n0 - p.spec.gNeg), -1, 1);
      return;
    }
    // (low in a hard turn, the turn comes first: pushing the nose down would take the pull out of it)
    const lift = 9.81 * Math.cos(g0) + clamp((V * (gam - g0)) / 1.1, Math.abs(side) > 6 && maxBank > 60 ? -1.5 : gam - g0 < -6 * DEG ? -7.5 : -3.5, 9.81 * (gCap - 1));
    // (never banked further than it can hold itself up at this speed)
    const able = Math.acos(clamp(1 / Math.min(this.pull(p, fm.cas) * 1.15, gCap), 0.17, 0.95)) / DEG;
    const lim = Math.min(maxBank, able);
    const want = clamp(Math.atan2(side, Math.max(4, lift)) / DEG, -lim, lim);
    c.roll = clamp((want - fm.bank) * 0.035 - fm.rollRate * 0.006, -1, 1);
    c.yaw = 0;
    c.gOverride = false;
    const cb = Math.cos(fm.bank * DEG);
    const n = clamp(lift / 9.81 / Math.max(0.28, cb), -0.5, gCap);
    const n0 = Math.cos(g0) * cb;
    c.pitch = clamp(n >= n0 ? (n - n0) / Math.max(0.2, p.spec.gLimit - n0) : (n - n0) / Math.max(0.2, n0 - p.spec.gNeg), -1, 1);
  }

  /** The angle of attack it lands at (deg): five short of the gear-down limit, three for the stub-winged X-15. */
  private landAoa(p: Aircraft): number {
    return p.spec.rocket ? 11.5 : 10.5;
  }

  /** On-speed for the landing at today's weight (m/s, calibrated): about 10.5 degrees angle of attack. */
  private landingSpeed(p: Aircraft): number {
    const fm = p.fm;
    const flaps = (p.spec.flapCl0 ?? 0) * (1 - fm.flapPos);
    const cl = Math.max(0.3, fm.clOf(this.landAoa(p) * DEG, 0.25) + flaps * 0.85);
    const v = Math.sqrt((2 * fm.mass * 9.81) / (1.225 * p.spec.wingArea * cl));
    return clamp(v, p.spec.approachKts * KT, (p.spec.approachKts + (p.spec.rocket ? 170 : 90)) * KT);
  }

  /** The G it can pull and keep at a speed (m/s, calibrated), with some in hand. */
  private pull(p: Aircraft, cas: number): number {
    return clamp(1.1 * (cas / this.way.onSpeed) ** 2, 1.35, Math.min(4.2, p.spec.gLimit * 0.7));
  }

  /** Speed (m/s, calibrated) for the turn onto final: a hard fighter turn. */
  private lastTurn(): number {
    return Math.max(280 * KT, this.way.onSpeed * 1.45);
  }

  /** Radius (m) of the turn onto a final this long: at the end of it the jet is already slowing for the landing. */
  private lastRadius(p: Aircraft, final: number): number {
    const v = Math.min(this.lastTurn(), this.way.speed(final + 400));
    const n = Math.min(3, this.pull(p, v));
    return (1.15 * v * v) / (9.81 * Math.sqrt(n * n - 1));
  }

  /** Radius (m) of a hard turn at the speed it has now. */
  private radiusNow(p: Aircraft): number {
    const n = this.pull(p, p.fm.cas) * 0.9;
    const v = Math.hypot(p.fm.vel.x, p.fm.vel.z);
    return Math.max(700, (v * v) / (9.81 * Math.sqrt(Math.max(1.2, n) ** 2 - 1)));
  }

  /** Is the ground coming up straight ahead? 0 no, 1 within ten seconds, 2 within four. */
  private groundComing(p: Aircraft): number {
    const fm = p.fm;
    const out = clamp((Math.min(this.pull(p, fm.cas), 4) - 1) * 9.81 * 0.75, 7, 22);
    for (let t = 1; t <= 10; t++) {
      const tp = fm.vel.y < 0 ? Math.min(t, -fm.vel.y / out) : 0;
      const y = fm.pos.y + fm.vel.y * (tp || t) + 0.5 * out * tp * tp;
      if (y < terrainHeight(fm.pos.x + fm.vel.x * t, fm.pos.z + fm.vel.z * t) + 60) return t <= 4 ? 2 : 1;
    }
    return 0;
  }

  /** How this jet comes down, at the weight it has now. */
  private wayDown(p: Aircraft): Descent {
    const full = p.spec.emptyMass + p.spec.internalFuel;
    const brake = (BRAKE[p.type] ?? 2.6) * clamp(full / p.fm.mass, 0.7, 1.5);
    return this.carrier ? new Descent(brake, this.cvSpeed(p), DECK_FINAL) : new Descent(brake, this.landingSpeed(p), RUNWAY_FINAL);
  }

  /** Close enough to the field to start down? (With a margin: the arrival stays high until the last moment itself.) */
  private arrivalDue(p: Aircraft): boolean {
    const fm = p.fm;
    const r = this.rwy!;
    const dist = Math.hypot(fm.pos.x - r.f.x, fm.pos.z - r.f.z);
    const v = Math.hypot(fm.vel.x, fm.vel.z);
    // (and room for the turn at the speed it has, and to slow down from that)
    const slow = Math.max(0, fm.cas - 470 * KT) * 60;
    return dist < this.way.distance(fm.pos.y - r.f.elev) + slow + 7000 + (v * v) / 9.81;
  }

  /** The highest cruise worth climbing to with `dist` metres to go (world, m). */
  private usefulHeight(p: Aircraft, dist: number): number {
    const v = Math.hypot(p.fm.vel.x, p.fm.vel.z);
    // (half of what it could just get down from: on a short trip the climb costs more than it gives)
    const h = this.way.height(Math.max(0, dist - 12000 - (v * v) / 9.81)) * 0.5;
    return (this.rwy ? this.rwy.f.elev : 0) + Math.max(900, h);
  }

  /** Plan (or plan again) the way in from here. */
  private planNow(p: Aircraft, keepEnd: boolean): void {
    const fm = p.fm;
    const r = this.rwy!;
    this.way = this.wayDown(p);
    this.arr = planArrival(
      { x: fm.pos.x, y: fm.pos.y + Math.max(0, fm.vel.y) * 5, z: fm.pos.z, vx: fm.vel.x, vz: fm.vel.z, cas: fm.cas, way: this.way, steep: p.spec.rocket ? 1 : this.goArounds > 0 ? 1.1 : 1.52, radius: (f: number) => this.lastRadius(p, f), radiusNow: this.radiusNow(p) },
      keepEnd ? [r] : runwayEnds(r.f),
    );
    this.rwy = this.arr.rwy;
    this.arrT = this.clock;
    // stay at the height it has (never lower than a normal circuit) until it is time to come down
    this.holdY = Math.max(fm.pos.y, r.f.elev + 350);
  }

  /** Fly the planned route to the final. */
  private arrive(p: Aircraft, dt: number): void {
    const fm = p.fm;
    if (!this.arr) this.planNow(p, false);
    let arr = this.arr!;
    const r0 = this.rwy!;
    const off = arr.advance(fm.pos.x, fm.pos.z);
    // blown well off the route, or too high on it to get down in time: a new one from here
    const high = fm.pos.y - r0.f.elev - this.way.over(arr.left) * 1.25;
    if (this.clock - this.arrT > 8 && (off > 900 || (high > 300 && arr.left > 2500 && high > this.wasHigh * 0.8 + 100))) {
      this.wasHigh = high;
      this.planNow(p, arr.left < 6000);
      arr = this.arr!;
    }
    const r = this.rwy!;
    const left = arr.left;
    const { s, e } = this.track(p);
    const vh = Math.max(1, Math.hypot(fm.vel.x, fm.vel.z));
    const aligned = (fm.vel.x * r.ux + fm.vel.z * r.uz) / vh;
    if (left < 16000) this.set('approach', `APPROACH — RWY ${r.name}, ${r.f.name}. WIND ${String(Math.round(wind.fromDeg)).padStart(3, '0')}/${Math.round(wind.surfaceKts)}`);
    else if (this.phase !== 'approach') this.set('descent', `HEADING IN — ${r.f.name} RWY ${r.name}, ${Math.round(left / NM)} NM TO FLY`);
    // on the last straight and pointing down it: final
    if (left < Math.min(arr.final, 7500) + 150 && s > 0 && Math.abs(e) < 350 && aligned > 0.96) {
      this.gsI = 0;
      this.appBonus = Math.max(0, this.landingSpeed(p) / KT - p.spec.approachKts);
      this.set('final', `FINAL — RWY ${r.name}`);
      return this.final(p, dt);
    }
    // past the end of the route without ever getting onto final: plan again
    if (left < 1500) this.planNow(p, false);

    this.follow(p, dt, off, this.way.speed(left, fm.pos.y - r.f.elev));
  }

  /** Fly along the planned route, no faster than `fastest` (m/s, calibrated). */
  private follow(p: Aircraft, dt: number, off: number, fastest: number): void {
    const fm = p.fm;
    const c = p.controls;
    const arr = this.arr!;
    const left = arr.left;
    const V = Math.max(60, fm.vel.length());
    const vh = Math.max(1, Math.hypot(fm.vel.x, fm.vel.z));
    // --- along the route: steer at a point a few seconds ahead on it
    const L = clamp(V * 3.5, 500, 2500);
    arr.point(arr.at + L / arr.step, _pt);

    // --- the height: the slope of the route's profile just ahead, plus whatever closes the error
    const ahead = V * 2.5;
    const y0 = arr.height(arr.at, this.holdY), y1 = arr.height(arr.at + ahead / arr.step, this.holdY);
    const err = y0 - fm.pos.y;
    // (far above it: straight down at it, as steeply as the jet can without running away)
    let gam = Math.atan2(y1 - y0, ahead) + clamp(err / (V * (err < 0 ? 4.5 : 4)), -this.way.dive, 0.3);
    gam = clamp(gam, -Math.max(this.way.dive, 12 * DEG), (fm.cas > 250 * KT ? 22 : 12) * DEG);
    // too high to come in fast: a straight, steep, slower way down to the start of the glide path
    const y = fm.pos.y - arr.rwy.aim.y, len = this.way.fin.len;
    if (y > this.way.height(left) + 120 && left > len + 300) {
      const direct = Math.atan2(y - this.way.height(len), left - len - 200);
      if (fm.cas > this.way.speed(left, y) + 15) gam = Math.max(gam, -Math.min(0.45, direct * 1.12));
    }
    // the ground coming up in the next few seconds, wherever the route says it should be: climb
    let danger = false, hard = false;
    const out = clamp((Math.min(this.pull(p, fm.cas), 4) - 1) * 9.81 * 0.75, 7, 22);
    for (let t = 1; t <= 8 && left > 3000; t++) {
      let gx = fm.pos.x + fm.vel.x * t, gz = fm.pos.z + fm.vel.z * t;
      if (off < 250) {
        const q = arr.point(arr.at + (vh * t) / arr.step, _q);
        gx = q.x;
        gz = q.z;
      }
      // (where it would be if it started to pull out now)
      const tp = fm.vel.y < 0 ? Math.min(t, -fm.vel.y / out) : 0;
      const y = fm.pos.y + fm.vel.y * (tp || t) + 0.5 * out * tp * tp;
      if (y < terrainHeight(gx, gz) + (left > 9000 ? 80 : 45)) {
        danger = true;
        if (t <= 3) hard = true;
      }
    }
    if (danger) gam = (hard ? 40 : 22) * DEG;
    this.turnTo(p, _pt.x, _pt.z, gam, hard ? 25 : danger ? 45 : 78, hard || danger ? 7 : 5.5);
    if (this.gearLaw(p)) this.pathPitch(p, gam, dt, 1.3);
    else this.lastGam = Math.asin(clamp(fm.vel.y / V, -1, 1));

    // --- the speed: as fast as it was told to go, until it has to slow down for the landing
    // (never slower than 640 kt on the way in, burner and all, unless it has been told not to use it)
    const cruise = Math.max(this.casFor(p, this.speedKts), Math.min(this.abMode === 'off' ? 450 : 640, p.spec.maxIasKts * 0.87) * KT);
    // (and no faster round the turn onto final than its radius allows)
    const toBend = left - arr.final - arr.bend - 300;
    const bend = arr.bend > 400 && left > arr.final - 300 ? this.lastTurn() * 1.05 * Math.exp((0.8 * this.way.brake * Math.max(0, toBend)) / 23700) : Infinity;
    // (and it speeds up only once it is out of the first turn, which would grow wider and wider)
    if (arr.length - left < 150) this.leadV = Math.max(fm.cas, this.way.onSpeed * 1.5);
    const lead = arr.length - left < arr.lead - 400 && arr.lead > 900 ? this.leadV * 1.04 : Infinity;
    const want = Math.min(cruise, fastest, bend, lead);
    if (danger) {
      c.throttle = this.abMode === 'off' ? 1 : 1.1;
      c.speedbrake = false;
    } else this.thrust(p, want, dt, 0.0, left > 6000, 10, true);
    // (the gear comes down on the straight final: it changes how the stick works, no thing for a hard turn)
    c.gearDown = false;
  }

  private final(p: Aircraft, dt: number): void {
    const fm = p.fm;
    const c = p.controls;
    const r = this.rwy!;
    const { s, e } = this.track(p);
    const app = p.spec.approachKts;
    const hRwy = fm.pos.y - r.f.elev;
    // knocked right off it while still well out: plan the way in again from here
    if (this.phase === 'final' && s > 3000 && Math.abs(e) > 900) {
      this.locCap = this.gsCap = false;
      this.arr = null;
      this.set('approach', 'OFF THE CENTRELINE — COMING BACK ONTO IT', 'warn');
      return this.arrive(p, dt);
    }

    // --- final: ride the localizer and glideslope with a carrot on the path ------
    if (!this.locCap && Math.abs(e) < 150) {
      this.locCap = true;
      this.onCall?.('LOCALIZER CAPTURED', 'info');
    }
    const gsY = this.glideY(s);
    if (!this.gsCap && this.locCap && Math.abs(fm.pos.y - gsY) < 60) {
      this.gsCap = true;
      this.onCall?.('GLIDESLOPE CAPTURED', 'info');
    }
    // on-speed: fly the approach angle of attack, not a fixed number (a heavy jet needs more speed)
    const aoa = fm.alpha / DEG;
    // integrate: keep adding speed until the jet really flies at 10.5 deg (5 deg of margin to the
    // 16 deg gear-down limit for the flare), whatever its weight
    if (this.gearLaw(p)) this.appBonus = clamp(this.appBonus + (aoa - this.landAoa(p)) * 3.5 * dt, 0, p.spec.rocket ? 170 : 90);
    const onSpeed = app + this.appBonus;
    // go around only when it cannot land from here: it would touch down more than a kilometre
    // down the runway (diving at it at 5 degrees), or beside it. Speed never sends it round.
    const tooHigh = hRwy / Math.tan(5 * DEG) - s > 1100;
    const offLine = Math.abs(e) > Math.max(32, s * 0.14);
    if (s < 1000 && s > -300 && this.phase === 'final' && (offLine || tooHigh)) {
      this.goAround(p, `GO AROUND — ${offLine ? 'OFF THE CENTRELINE' : 'TOO HIGH'}`);
      return;
    }
    const V = Math.max(40, fm.vel.length());
    const L = clamp(V * 5, 450, 1400);
    const sc = s - L;
    const cx = r.aim.x - r.ux * sc, cz = r.aim.z - r.uz * sc;
    // flare: round out a few metres up, then settle on
    // flare height from the sink rate: about two and a half seconds before the wheels would
    // touch (a heavy jet coming down fast needs the room: up to 30 m)
    const hFlare = clamp(-fm.vs * (p.spec.rocket ? 4 : 3), 7, p.spec.rocket ? 46 : 32);
    if ((hRwy < (s < -50 ? 30 : hFlare) && s < 1100) || this.phase === 'flare') {
      if (this.phase !== 'flare') {
        this.set('flare', 'FLARE');
        this.flarePitch = 0.05;
      }
      // round out: the sink rate eases off with height (about 2.5 s to go at any height),
      // down to 0.6 m/s at the wheels; after 5 s it stops holding off and lets it settle
      let sink = -Math.max(0.6, hRwy / 2.6);
      if (this.phaseT > 5) sink = Math.min(sink, -1.3);
      // only a balloon, or running out of runway still in the air, sends it round
      const remaining = r.f.length - GS_AIMPOINT + s;
      if (hRwy > 48 || (remaining < 900 && hRwy > 2.5)) {
        this.goAround(p, `GO AROUND — ${hRwy > 48 ? 'BALLOONED' : 'RUNWAY TOO SHORT'}`);
        return;
      }
      const Vf = Math.max(40, fm.vel.length());
      this.pathPitch(p, Math.asin(clamp(sink / Vf, -0.2, 0.02)), dt, 2.2, hRwy > 1.6 ? clamp(-fm.vs, 0, 9) / 2.6 / Vf : 0);
      // never rotate far enough to drag the tail
      if (fm.pitchAngle > 14) c.pitch = Math.min(c.pitch, 0);
      // wings level, a touch of wing-low into any drift off the centreline
      const wantBank = clamp(-e * 0.4, -4, 4);
      c.roll = clamp((wantBank - fm.bank) * 0.04 - fm.rollRate * 0.01, -0.4, 0.4);
      const hdgErr = ((r.hdg - fm.heading + 540) % 360) - 180;
      c.yaw = clamp((hdgErr - clamp(e * 0.4, -4, 4)) * 0.08, -0.6, 0.6);
      // keep the engines spooled until just above the runway, then idle
      // throttle back through the flare, idle just above the runway
      const want = hRwy < 5 || this.phaseT > 4 || p.spec.rocket ? 0 : Math.min(0.3, c.throttle);
      c.throttle = p.type === 'SLEIGH' ? 0.12 : Math.max(want, c.throttle - dt * 0.5);
      c.speedbrake = p.type !== 'SLEIGH' && (this.phaseT > 3 || fm.cas > onSpeed * KT + 10);
      c.gearDown = true;
      return;
    }
    // vertical: fly the glideslope angle, corrected by how far off the path it is
    // (1 degree per 40 m); below the path before capture, hold the height
    const pathErr = this.glideY(s) - fm.pos.y;
    if (this.gsCap) this.gsI = clamp(this.gsI + pathErr * dt, -300, 300);
    const slope = Math.atan2(this.glideY(Math.max(s, 600)) - this.glideY(Math.max(s, 600) - 250), 250);
    let gam = -slope + clamp(pathErr / 25 + this.gsI * 0.004, -3, s > 1500 && pathErr > 40 ? 8 : 3) * DEG;
    if (!this.gsCap && pathErr < 0 && fm.pos.y - this.glideY(s) > 0) gam = Math.max(gam, -slope - 5 * DEG);
    if (!this.gsCap && pathErr > 0) gam = Math.max(gam, 0);
    // well above it: straight down to where the glide path starts
    const len = this.way.fin.len;
    if (pathErr < -120 && s > len * 0.6) gam = -clamp(Math.atan2(hRwy - this.way.height(len * 0.5), s - len * 0.5) * 1.05, slope, 0.4);
    // (never diving faster than it can still pull out of above the runway)
    const most = Math.sqrt(11 * Math.max(0, hRwy - 18 + Math.min(0, fm.vs) * 1.1) + (0.055 * V) ** 2);
    gam = Math.max(gam, -Math.asin(clamp(most / V, 0.05, 0.6)));
    this.turnTo(p, cx, cz, gam, s < 1500 ? 15 : s < 3000 ? 30 : 45, 3.5);
    if (this.gearLaw(p)) this.pathPitch(p, gam, dt, 1.3);
    else this.lastGam = Math.asin(clamp(fm.vel.y / Math.max(40, fm.vel.length()), -1, 1));
    // (the gear waits until it is slow enough: near 300 kt the stick is half in one control law and half
    // in the other, which makes a weak pull-out)
    c.gearDown = fm.gearPos > 0.02 || fm.cas < 272 * KT || s < 1700;
    // fast for as long as it can be, on-speed for the last mile
    const base = this.way.speed(s, hRwy, onSpeed * KT) / KT;
    // below the path: carry a little more energy (the throttle helps the climb back up)
    const target = base + clamp(pathErr * 0.4, -5, 15);
    this.thrust(p, target * KT, dt, s < 2500 && !p.spec.rocket ? 0.2 : 0, false, 5, true);
  }

  /**
   * Go around: full power, wings level, climb straight ahead on the runway
   * heading (the climb-out), gear up once climbing, then back round for
   * another approach.
   */
  private goAround(p: Aircraft, why: string): void {
    this.goArounds++;
    this.arr = null;
    this.locCap = this.gsCap = false;
    this.takeoffHdg = this.rwy ? this.rwy.hdg : p.fm.heading;
    this.gearUp = false;
    this.set('climb', why, 'warn');
    p.controls.throttle = this.takeoffPower(true, p.type === 'SLEIGH');
  }

  private rollout(p: Aircraft, dt: number): void {
    const fm = p.fm;
    const c = p.controls;
    const r = this.rwy;
    c.throttle = 0;
    c.gearDown = true;
    c.speedbrake = true;
    c.roll = 0;
    // skipped back into the air: hold it off and let it settle again, never push it down
    if (!fm.onGround) {
      const h = r ? fm.pos.y - r.f.elev : fm.agl;
      this.pathPitch(p, Math.asin(clamp(-Math.max(0.8, h / 2.6) / Math.max(40, fm.vel.length()), -0.2, 0)), dt, 2.2);
      c.roll = clamp(-fm.bank * 0.04 - fm.rollRate * 0.01, -0.4, 0.4);
      c.yaw = 0;
      this.phaseT = 0;
      return;
    }
    // derotate, then brakes
    c.pitch = p.type === 'SLEIGH' ? 0 : this.phaseT < 1.2 ? -0.1 : -0.25;
    c.wheelBrake = this.phaseT > 0.8 ? 1 : 0;
    if (r) {
      const hdgErr = ((r.hdg - fm.heading + 540) % 360) - 180;
      const { e } = this.track(p);
      c.yaw = clamp((hdgErr - clamp(e * 0.5, -5, 5)) * 0.1, -1, 1);
    } else c.yaw = 0;
    if (this.phase === 'rollout' && fm.gs < 2) this.set('stopped', `LANDED${r ? ` AT ${r.f.name}` : ''} — STOPPED. YOU HAVE CONTROL`, 'good');
  }

  // -------------------------------------------------------------------------
  // Carrier auto-land
  // -------------------------------------------------------------------------

  /**
   * Where the touchdown point will be when the jet gets there. The ship sails
   * a circle, so the deck is aimed at where it will be at touchdown, not where
   * it is now: that point and the landing direction then are fixed in the
   * world, and the jet flies a straight 3.5 degree path to them (like a
   * runway), arriving just as the deck does. The time to go is refined every
   * step, so the aim converges on the real deck as it closes.
   */
  private cvGeometry(p: Aircraft, tdTime: number): void {
    const c = this.carrier!;
    const fm = p.fm;
    const L = c.layout;
    const wires = L.wires;
    // the hook comes down onto the deck just short of the target wire (the 3-wire, or the
    // 2-wire with three): a little long still catches the last, a little short rolls the
    // hook across the first ones
    const back = p.spec.gear.main + HOOK_AFT;
    const target = wires[wires.length >= 4 ? 2 : 1];
    const sCg = wires[0] - 4 + back;
    const a = -LANDING_AREA.angleDeg * DEG;
    const au = L.rampU + Math.cos(a) * sCg, av = L.rampV + Math.sin(a) * sCg;
    const pp = { x: 0, z: 0, h: 0 };
    c.pathAt(tdTime, pp);
    const fx = Math.sin(pp.h), fz = -Math.cos(pp.h), rx = Math.cos(pp.h), rz = Math.sin(pp.h);
    const cv = this.cv;
    cv.x = pp.x + fx * au + rx * av;
    cv.z = pp.z + fz * au + rz * av;
    const hl = pp.h - LANDING_AREA.angleDeg * DEG;
    cv.ux = Math.sin(hl);
    cv.uz = -Math.cos(hl);
    cv.d = (cv.x - fm.pos.x) * cv.ux + (cv.z - fm.pos.z) * cv.uz;
    cv.e = (fm.pos.x - cv.x) * -cv.uz + (fm.pos.z - cv.z) * cv.ux;
    // the deck height there at that moment (its heave and pitch are predictable), wheels on it
    cv.y = c.deckYAt(au, av, tdTime) + p.spec.gear.height;
  }

  /** Time (s) to fly the last `d` metres to the deck, along the planned route or (on final) straight in, wind included. */
  private cvTimeNeeded(p: Aircraft, d: number, arr: Arrival | null): number {
    const fm = p.fm;
    const cv = this.cv;
    const on = this.cvSpeed(p);
    const cruise = Math.max(this.casFor(p, this.speedKts), Math.min(this.abMode === 'off' ? 450 : 640, p.spec.maxIasKts * 0.87) * KT);
    const tas = fm.cas > 30 ? clamp(fm.tas / fm.cas, 1, 1.6) : 1;
    const w = wind.surfaceKts * KT * 1.08;
    const wx = -Math.sin(wind.fromDeg * DEG) * w, wz = Math.cos(wind.fromDeg * DEG) * w;
    // the speed it has now runs into the planned one over the next few seconds
    const lag = fm.cas - Math.min(cruise, this.way.speed(d, fm.pos.y - cv.y, on));
    const n = arr ? 40 : 16;
    let t = 0;
    for (let i = 0; i < n; i++) {
      const left = (d * (i + 0.5)) / n;
      let ux = cv.ux, uz = cv.uz;
      if (arr && left > arr.final) {
        const k = (arr.length - left) / arr.step;
        const a = arr.point(k - 0.4, _pt), ax = a.x, az = a.z, q = arr.point(k + 0.4, _q);
        const l = Math.max(1, Math.hypot(q.x - ax, q.z - az));
        ux = (q.x - ax) / l;
        uz = (q.z - az) / l;
      }
      const cas = Math.min(cruise, this.way.speed(left, Infinity, on)) + lag * Math.exp(-(d - left) / (lag < 0 ? 3500 : 1200));
      t += d / n / Math.max(40, cas * (1 + (tas - 1) * (left / Math.max(1, d))) + wx * ux + wz * uz);
    }
    return t;
  }

  /** Where the ship will be at touchdown, and the way there: planned for the approach, refined on final. */
  private cvPlan(p: Aircraft): void {
    const now = this.carrier!.t;
    if (this.phase === 'final') {
      // refine the touchdown time smoothly (a jump would swing the final course about), and
      // less and less close in: a fixed aim point the jet can line up on exactly
      const want = now + this.cvTimeNeeded(p, Math.max(0, this.cv.d), null);
      const rate = this.cv.d < 250 ? 0 : this.cv.d < 1500 ? 0.4 : this.cv.d < 3000 ? 1 : 3;
      this.cvTd += clamp(want - this.cvTd, -rate * this.dtLast, rate * this.dtLast);
      this.cvGeometry(p, this.cvTd);
      return;
    }
    const arr = this.arr;
    // the plan holds as long as the jet is on time for it (a few seconds are made up on the way)
    if (arr && this.cvTd > 0) {
      this.cvLate = now + this.cvTimeNeeded(p, arr.left, arr) - this.cvTd;
      const redo = this.clock - this.arrT > 5 && ((Math.abs(this.cvLate) > 5 && arr.left > arr.final + 4500) || arr.left < 1500);
      if (!redo) {
        this.cvGeometry(p, this.cvTd);
        return;
      }
    }
    const fm = p.fm;
    const jet = { x: fm.pos.x, y: fm.pos.y + Math.max(0, fm.vel.y) * 5, z: fm.pos.z, vx: fm.vel.x, vz: fm.vel.z, cas: fm.cas, way: this.way, steep: 1, radius: (f: number) => this.lastRadius(p, f) * 1.1, radiusNow: this.radiusNow(p) };
    this.way = this.wayDown(p);
    // where the ship will be depends on how long the way there takes, and the other way round: try
    // one arrival time after another, soonest first, until there is a route that takes just that long
    const direct = Math.hypot(fm.pos.x - this.carrier!.x, fm.pos.z - this.carrier!.z) / 260;
    const cv = this.cv;
    const route = (td: number, slack: number, most: number): number => {
      this.cvGeometry(p, now + td);
      const hdg = (Math.atan2(cv.ux, -cv.uz) / DEG + 360) % 360;
      const arr = planArrival(jet, [{ f: this.dest!.field!, ux: cv.ux, uz: cv.uz, aim: { x: cv.x, y: cv.y, z: cv.z }, hdg, name: '' }], (l, round, high) => round < most && high < (most > 900 ? 400 : 1) && Math.abs(this.cvTimeNeeded(p, l, null) - td) < slack);
      if (!arr) return Infinity;
      const t = this.cvTimeNeeded(p, arr.length, arr);
      if (Math.abs(t - td) < miss) {
        miss = Math.abs(t - td);
        this.arr = arr;
        this.cvTd = now + td;
      }
      return t;
    };
    let miss = Infinity;
    for (const most of [270, 400, 999]) {
      for (let td = direct; td < direct + 260 && miss > 5; td += 6) {
        const t = route(td, 14, most);
        // near enough: home in on it
        if (Math.abs(t - td) < 9) for (let k = 0, x = t; k < 3 && miss > 1 && Number.isFinite(x); k++) x = route(x, 14, most);
      }
      if (miss < 5) break;
    }
    this.cvGeometry(p, this.cvTd);
    this.cvLate = 0;
    this.arrT = this.clock;
    this.holdY = Math.max(fm.pos.y, 380);
  }

  /** On-speed for this deck landing at today's weight (m/s, calibrated). */
  private cvSpeed(p: Aircraft): number {
    return Math.max(this.cvSpeedMin(p), this.landingSpeed(p) * 0.95);
  }

  /** On-speed (calibrated, m/s): the approach speed plus what this jet needs to fly the
   * path without too much angle of attack (learnt on final). */
  private cvSpeedMin(p: Aircraft): number {
    return (p.spec.approachKts + (CV_SPEED_ADD[p.type] ?? 28) + this.aoaGuard) * KT;
  }

  /** Glide path height (world) for the wheels, `d` metres short of touchdown. */
  private cvPathY(d: number): number {
    return this.cv.y + this.way.height(d);
  }

  private carrierApproach(p: Aircraft, dt: number): void {
    const fm = p.fm;
    const c = p.controls;
    this.dtLast = dt;
    this.cvPlan(p);
    const cv = this.cv;
    const { d, e } = cv;
    const vx = fm.vel.x, vz = fm.vel.z;
    const vh = Math.max(1, Math.hypot(vx, vz));
    const aligned = (vx * cv.ux + vz * cv.uz) / vh;
    // on the deck, hook down: keep going until a wire takes it; past the last wire it is a bolter
    // (the sleigh has no hook, and needs none: its runners hold on the deck)
    if (p.type === 'SLEIGH' && this.phase === 'final' && fm.onGround) return this.carrierRollout(p);
    if (this.phase === 'final' && fm.onGround && !fm.trap) {
      const L = this.carrier!.layout;
      const back = p.spec.gear.main + HOOK_AFT;
      const l = this.carrier!.toLocal(fm.pos.x - fm.fwd.x * back, fm.pos.z - fm.fwd.z * back, { u: 0, v: 0 });
      const ax = this.carrier!.landingAxis(l.u, l.v);
      if (ax.s < L.wires[L.wires.length - 1] + 3) {
        c.pitch = 0;
        c.roll = 0;
        fm.hookDown = true;
        return;
      }
    }
    // a bolter: the wheels touched but no wire caught - full power and go round
    if (this.phase === 'final' && fm.onGround && !fm.trap) {
      this.cvBolters++;
      this.takeoffHdg = fm.heading;
      this.gearUp = true;
      this.cvTd = -1;
      this.arr = null;
      this.rollCalled = true;
      this.set('climb', 'BOLTER, BOLTER — POWER UP, GOING AROUND', 'warn');
      c.throttle = 1;
      c.pitch = 0.3;
      return;
    }
    if (this.phase !== 'approach' && this.phase !== 'final') this.set('approach', `CARRIER APPROACH — ${this.carrier!.name}`);
    if (this.phase === 'approach' && this.arr && this.arr.left < Math.min(this.arr.final, 8000) + 150 && d > 1500 && Math.abs(e) < 350 && aligned > 0.96) {
      this.gsI = 0;
      this.ePrev = e;
      this.eDotF = 0;
      this.locCap = this.gsCap = false;
      this.set('final', 'FINAL — CALL THE BALL');
    }
    // knocked well off the final course while still well out: a new way in from here
    if (this.phase === 'final' && d > 3000 && (Math.abs(e) > 800 || aligned < 0.6)) {
      this.arr = null;
      this.cvTd = -1;
      this.set('approach', 'COMING BACK ONTO THE FINAL COURSE', 'warn');
      this.cvPlan(p);
    }
    // off the line: fixable well out (it banks back on), not close in
    const woLat = d < 1800 && Math.abs(e) > Math.max(13, d * 0.1);
    const woHigh = d < 1800 && fm.pos.y - this.cvPathY(d) > Math.max(9, d * 0.04);
    // low close in: never press on into the ramp
    // (only before the ramp: past the touchdown point the wheels are about to meet the deck)
    const woLow = d < 1800 && d > 60 && this.cvPathY(d) - fm.pos.y > Math.max(6, d * 0.025);
    if (this.phase === 'final' && (woLat || woHigh || woLow || d < -150 || (d <= 2500 && aligned < 0.6))) {
      this.woWhy = `${woLat ? 'LINE-UP' : woHigh ? 'HIGH' : woLow ? 'LOW' : d < -150 ? 'PASSED' : 'ALIGN'} d=${Math.round(d)} e=${Math.round(e)} dy=${Math.round(fm.pos.y - this.cvPathY(d))} al=${aligned.toFixed(2)}`;
      this.takeoffHdg = fm.heading;
      this.gearUp = false;
      this.cvTd = -1;
      this.arr = null;
      this.rollCalled = true;
      this.goArounds++;
      this.set('climb', 'WAVE OFF — GOING AROUND FOR ANOTHER PASS', 'warn');
      return;
    }
    if (this.phase === 'approach') {
      // clean and fast until final (gear down only on final, like the runway approach)
      c.gearDown = false;
      fm.hookDown = false;
      const off = this.arr!.advance(fm.pos.x, fm.pos.z);
      if (off > 900 && this.clock - this.arrT > 6) {
        this.arr = null;
        this.cvTd = -1;
        this.cvPlan(p);
      }
      // a touch faster when late for the deck, a touch slower when early
      this.follow(p, dt, off, this.way.speed(this.arr!.left, fm.pos.y - cv.y) * clamp(1 + this.cvLate * 0.015, 0.94, 1.06));
      return;
    }
    // --- final: the line to where the deck will be, on a 3.5 degree path --------
    const aoa = fm.alpha / DEG;
    // the speed is set per jet (a steady speed keeps the touchdown time, and so the aim
    // point, steady); a jet that still runs out of angle of attack gets more, slowly
    if (this.gearLaw(p)) this.aoaGuard = clamp(this.aoaGuard + (aoa > 15 ? (aoa - 15) * 2 : 0) * dt, 0, 30);
    const onSpeed = this.way.speed(d, fm.pos.y - cv.y, this.cvSpeed(p)) / KT;
    const V = Math.max(40, fm.vel.length());
    const Lc = d < 3000 ? clamp(V * 2.6, 150, 1400) : clamp(V * 4, 200, 1400);
    const sc = d - Lc;
    const cx = cv.x - cv.ux * sc, cz = cv.z - cv.uz * sc;
    const pathErr = this.cvPathY(d) - fm.pos.y;
    this.gsI = clamp(this.gsI + pathErr * dt, -200, 200);
    // no flare on a carrier: fly the path all the way into the deck
    const slope = d > 1000 ? Math.atan2(this.cvPathY(d) - this.cvPathY(d - 250), 250) : CV_GS;
    let gam = -slope + clamp(pathErr / (d < 1500 ? 10 : 18) + this.gsI * 0.006, -3, 3) * DEG;
    // close in: point the flight path at the touchdown point itself, so being a few metres
    // high or low is taken out before the deck rather than carried onto it (landing long)
    if (d < 1500) {
      // (a little below the deck: the cushion of air over it lifts the jet the last few metres)
      const aim = -Math.atan2(fm.pos.y - cv.y + clamp((400 - d) / 200, 0, 1) * 0.8, Math.max(d, 90));
      gam = clamp(aim + (pathErr / 10) * DEG * 0.5, -CV_GS - 2.5 * DEG, -CV_GS + (d < 400 ? 0.5 : 2) * DEG);
      // (and never faster down onto the deck than the gear likes)
      if (d < 300) gam = Math.max(gam, -Math.min(CV_GS + 0.3 * DEG, 5.9 / Math.max(50, V)));
    }
    this.turnTo(p, cx, cz, gam, d < 1500 ? 15 : 35, 3);
    if (this.gearLaw(p)) this.pathPitch(p, gam, dt, 1.4);
    else this.lastGam = Math.asin(clamp(fm.vel.y / V, -1, 1));
    // line-up: small corrections need real bank (the general steering only uses rudder for
    // the last few degrees, too weak to take out a few metres): bank from the error off the
    // centreline and how fast it is changing
    const eDot = this.dtLast > 0 ? (e - this.ePrev) / this.dtLast : 0;
    this.ePrev = e;
    this.eDotF += (eDot - this.eDotF) * Math.min(1, this.dtLast * 4);
    if (d > 120 && Math.abs(e) < 120) {
      const lim = d > 1000 ? 22 : 12;
      const wantBank = clamp(-(e * 0.25 + this.eDotF * 1.6), -lim, lim);
      c.roll = clamp((wantBank - fm.bank) * 0.06 - fm.rollRate * 0.012, -0.6, 0.6);
    }
    // the last moments: wings level, nose on the line
    if (d < 120) {
      c.roll = clamp((clamp(-e * 0.6, -5, 5) - fm.bank) * 0.05 - fm.rollRate * 0.01, -0.5, 0.5);
      const hdgErr = ((Math.atan2(cv.ux, -cv.uz) / DEG - fm.heading + 540) % 360) - 180;
      c.yaw = clamp((hdgErr - clamp(e * 0.5, -4, 4)) * 0.08, -0.6, 0.6);
    }
    c.gearDown = true;
    fm.hookDown = true;
    // slowing to on-speed by 4 km out, then on-speed all the way to the deck
    // (power stays up through the touchdown in case of a bolter)
    const target = onSpeed + clamp(pathErr * 0.4, -5, 12);
    this.thrust(p, target * KT, dt, d < 2800 ? 0.2 : 0, false, 6, true);
  }

  /** In the wire: idle, then stopped. */
  private carrierRollout(p: Aircraft): void {
    const fm = p.fm;
    const c = p.controls;
    c.throttle = 0;
    c.gearDown = true;
    c.pitch = 0;
    c.roll = 0;
    c.yaw = 0;
    c.speedbrake = p.type === 'SLEIGH';
    if (this.phase !== 'rollout' && this.phase !== 'stopped') this.set('rollout', p.type === 'SLEIGH' ? 'DOWN ON THE DECK' : `TRAPPED — ${fm.lastTrap.wire} WIRE`, 'good');
    if (this.phase === 'rollout' && !fm.trap && fm.gs < 2) {
      this.set('stopped', `ON DECK ${this.carrier!.name}. YOU HAVE CONTROL · H TO REARM`, 'good');
      this.engaged = false;
    }
  }
}
