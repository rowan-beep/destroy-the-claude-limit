// A jet (or the sleigh) going into the Jade sea: the water is a real thing it hits, not a
// wall. Pure logic: the flight model hands it the wreck's position, velocity and attitude
// every physics step once it has crashed into the water, and this moves them.
//
//  impact    it breaks the surface: the water's drag slams it from flying speed to a few
//            metres a second within a second or so, punching on and down under the surface
//  skip      a shallow, fast-ish arrival bounces once off the water first, then goes in
//  floating  a slow ditching sits on the water for a moment, bobbing, before it settles
//  sinking   under the water, slowing, nose going down, sinking toward the bottom
//  black     the player's view has faded to black (from ~0.6-1.3 s, over 1.3 s)
//  surfacing the view comes back up above the water where it went in (the normal death
//            camera, the results screen as always)
//  done      the end: the crash itself (crashed, 'IMPACTED THE SEA') was never undone

import * as THREE from 'three';

export type WaterStage = 'impact' | 'skip' | 'floating' | 'sinking' | 'black' | 'surfacing' | 'done';

export interface WaterWorld {
  /** sea surface height (m) at x, z */
  surface(x: number, z: number): number;
  /** sea floor height (m) at x, z */
  floor(x: number, z: number): number;
}

/** seconds from a clear view to black */
export const WATER_FADE_TIME = 1.3;
/** the fade starts by this time at the latest (s after the first contact) */
export const WATER_FADE_LATEST = 1.3;
/** when the view comes back up above the water (s after the first contact), and how long that takes */
export const WATER_SURFACE_AT = 3.4;
export const WATER_SURFACE_TIME = 1.2;
/** a ditching floats this long before it starts to go down (s) */
const FLOAT_TIME = 1.4;

const _f = new THREE.Vector3();
const _t = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q0 = new THREE.Quaternion();
const _ax = new THREE.Vector3();

export interface Splash {
  x: number;
  z: number;
  /** speed into the water (m/s) */
  speed: number;
  /** size 0.2 .. 1.6 */
  s: number;
  /** going in (a crater and a tall plume) or skimming off / sitting down on the water (a fan of spray) */
  kind: 'plunge' | 'skim';
}

export class WaterImpact {
  stage: WaterStage;
  /** seconds since the first contact */
  t = 0;
  /** where it first hit, and the sea's height there then */
  readonly x: number;
  readonly z: number;
  readonly sea: number;
  /** which way it was going (horizontal unit vector) */
  readonly dirX: number;
  readonly dirZ: number;
  /** speed at the first contact (m/s) */
  readonly speed: number;
  /** how big a hole it makes, 0.2 .. 1.6 */
  readonly strength: number;
  /** contacts with the surface the renderer has not splashed yet (the first one included) */
  readonly splashes: Splash[] = [];
  /** 0 clear .. 1 black: the player's view */
  fade = 0;
  /** how far under the surface the wreck is (m; negative above it) */
  depth = 0;
  /** the wreck lies on the bottom */
  resting = false;
  private underAt = -1;
  private fadeAt = -1;
  private floatAt = -1;
  private readonly roll: number;
  private readonly size: number;

  constructor(pos: THREE.Vector3, vel: THREE.Vector3, size: number, surface: number) {
    this.x = pos.x;
    this.z = pos.z;
    this.sea = surface;
    this.size = Math.max(4, size);
    const hv = Math.hypot(vel.x, vel.z);
    this.dirX = hv > 0.5 ? vel.x / hv : 1;
    this.dirZ = hv > 0.5 ? vel.z / hv : 0;
    const V = vel.length();
    this.speed = V;
    this.strength = Math.max(0.2, Math.min(1.6, (V / 140) * Math.sqrt(this.size / 19)));
    // a slow tumble as it goes down
    this.roll = (((pos.x * 7.13 + pos.z * 3.71) % 1) + 1) % 1 > 0.5 ? 0.35 : -0.35;
    const sink = -vel.y;
    const glide = Math.atan2(Math.max(0, sink), Math.max(hv, 1e-3));
    pos.y = Math.min(pos.y, surface + 0.5);
    if (V < 50 && sink < 10) {
      // ditched: it sits down on the water and slews to a stop
      this.stage = 'floating';
      this.floatAt = 0;
      vel.set(vel.x * 0.7, 0, vel.z * 0.7);
    } else if (glide < 7 * (Math.PI / 180) && V < 170) {
      // flat and not too fast: it bounces off the surface once
      this.stage = 'skip';
      vel.set(vel.x * 0.6, Math.abs(vel.y) * 0.4 + 2, vel.z * 0.6);
    } else this.stage = 'impact';
    this.splashes.push({ x: pos.x, z: pos.z, speed: V, s: this.strength, kind: this.stage === 'impact' ? 'plunge' : 'skim' });
  }

  /** the camera rides with the wreck (until the view comes back up) */
  get cameraFollows(): boolean {
    return this.stage !== 'surfacing' && this.stage !== 'done';
  }

  /** the wreck is out of sight (sunk) once the view has come back up */
  get wreckVisible(): boolean {
    return this.cameraFollows;
  }

  /** under the water (the bubbles rise) */
  get submerged(): boolean {
    return this.depth > 1;
  }

  step(dt: number, pos: THREE.Vector3, vel: THREE.Vector3, quat: THREE.Quaternion, w: WaterWorld): void {
    if (!(dt > 0)) return;
    this.t += dt;
    const surf = w.surface(pos.x, pos.z);
    if (this.stage === 'skip') {
      // in the air between the bounce and going in for good
      vel.y -= 9.81 * dt;
      vel.multiplyScalar(Math.exp(-0.2 * dt));
      pos.addScaledVector(vel, dt);
      this.turn(quat, vel, dt, 0.8);
      if (pos.y <= surf && vel.y < 0) {
        const V = vel.length();
        this.splashes.push({ x: pos.x, z: pos.z, speed: V, s: Math.max(0.2, this.strength * 0.8), kind: V < 50 ? 'skim' : 'plunge' });
        if (V < 50) {
          this.stage = 'floating';
          this.floatAt = this.t;
          vel.set(vel.x * 0.6, 0, vel.z * 0.6);
        } else this.stage = 'impact';
      }
    } else if (this.stage === 'floating' && this.t - this.floatAt < FLOAT_TIME) {
      // on the water: the hull drags it to a stop, the swell lifts it, the nose starts to go down
      const k = Math.exp(-1.8 * dt);
      vel.x *= k;
      vel.z *= k;
      vel.y = 0;
      pos.x += vel.x * dt;
      pos.z += vel.z * dt;
      pos.y += (surf - 0.6 - pos.y) * Math.min(1, 8 * dt);
      _t.set(vel.x, -0.15 * Math.hypot(vel.x, vel.z) - 0.4, vel.z);
      this.turn(quat, _t, dt, 1.2);
    } else {
      if (this.stage === 'floating') this.stage = 'sinking';
      // in the water: drag grows with the square of the speed (it stops a jet in a few lengths),
      // and with nothing to hold it up it sinks, a few metres a second at most
      const V = vel.length();
      vel.multiplyScalar(Math.exp(-(0.035 * V + 0.8) * dt));
      vel.y -= 1.8 * dt;
      if (!this.resting) pos.addScaledVector(vel, dt);
      const floor = w.floor(pos.x, pos.z);
      if (pos.y < floor + 1.5) {
        // on the bottom
        pos.y = floor + 1.5;
        vel.set(0, 0, 0);
        this.resting = true;
      }
      // the nose follows the way it moves while it is fast, then drops as it sinks, rolling slowly
      if (V > 3) this.turn(quat, vel, dt, 3);
      else if (!this.resting) this.turn(quat, _t.set(this.dirX * 0.6, -1, this.dirZ * 0.6), dt, 0.5);
      if (!this.resting) {
        _ax.set(0, 0, -1).applyQuaternion(quat);
        quat.premultiply(_q.setFromAxisAngle(_ax, this.roll * dt));
      }
    }
    this.depth = surf - pos.y;
    if (this.underAt < 0 && this.depth > Math.min(3, this.size * 0.15)) this.underAt = this.t;
    this.timeline();
  }

  /**
   * Only the view's timeline (the fade and the camera), not the wreck: the results screen stops
   * the sim, and the view must still come back up above the water behind it.
   */
  advanceView(dt: number): void {
    if (!(dt > 0) || this.stage === 'done') return;
    this.t += dt;
    this.timeline();
  }

  /** the stages the player sees: in, under, fading, black, and back up above the water */
  private timeline(): void {
    if (this.stage === 'impact' && this.t > 0.35 && this.underAt >= 0) this.stage = 'sinking';
    if (this.fadeAt < 0 && ((this.underAt >= 0 && this.t >= Math.max(0.6, this.underAt + 0.4)) || this.t >= WATER_FADE_LATEST)) this.fadeAt = this.t;
    if (this.t >= WATER_SURFACE_AT + WATER_SURFACE_TIME) {
      this.stage = 'done';
      this.fade = 0;
    } else if (this.t >= WATER_SURFACE_AT) {
      this.stage = 'surfacing';
      this.fade = 1 - (this.t - WATER_SURFACE_AT) / WATER_SURFACE_TIME;
    } else if (this.fadeAt >= 0) {
      this.fade = Math.min(1, (this.t - this.fadeAt) / WATER_FADE_TIME);
      if (this.fade >= 1 && this.stage !== 'skip' && this.stage !== 'floating') this.stage = 'black';
    }
  }

  /** where the death camera looks once the view is back up: the water where it went in */
  focus(out: THREE.Vector3, surface = 0): THREE.Vector3 {
    return out.set(this.x + this.dirX * Math.min(40, this.speed * 0.15), surface, this.z + this.dirZ * Math.min(40, this.speed * 0.15));
  }

  /** turn the nose toward `dir` at `rate` (1/s), keeping the roll */
  private turn(quat: THREE.Quaternion, dir: THREE.Vector3, dt: number, rate: number): void {
    const L = dir.length();
    if (L < 1e-6) return;
    _f.set(0, 0, -1).applyQuaternion(quat);
    _t.copy(dir).divideScalar(L);
    _q.setFromUnitVectors(_f, _t);
    _q0.identity().slerp(_q, Math.min(1, rate * dt));
    quat.premultiply(_q0).normalize();
  }
}
