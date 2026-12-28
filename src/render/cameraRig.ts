// Camera modes: cockpit (with head look), chase (full 360-degree orbit
// around the jet), mouse-aim chase, fly-by, padlock/target, missile cam and
// a death cam.

import * as THREE from 'three';
import type { Aircraft } from '../aircraft/aircraft';
import type { Missile } from '../weapons/missile';
import type { WaterImpact } from '../aircraft/waterImpact';
import { DEG } from '../core/constants';
import { clamp, damp, smoothstep } from '../core/math';

/** seconds without camera input before the chase view recenters */
const LOOK_IDLE = 1.8;
/**
 * seconds without camera input before an upside-down chase view (past straight up or down) starts back upright
 * to its normal place behind the jet (the player's call: 1 s)
 */
export const UPSIDE_DOWN_IDLE = 1.0;
import { surfaceHeight, terrainHeight } from '../world/terrain';
import { HeadModel } from './head';

export type CameraMode = 'cockpit' | 'chase' | 'flyby' | 'target' | 'weapon' | 'death';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
/** how long the roll upright takes (s) */
const ROLL_TIME = 0.7;
const _up = new THREE.Vector3();
const _Y = new THREE.Vector3(0, 1, 0);
const _X = new THREE.Vector3(1, 0, 0);

/**
 * The chase camera's turn: about the vertical by \`heading\`, then about its own sideways axis by \`pitch\`
 * (positive: looking down from above). There is no world "up" in it, so it has no limit: past 90 degrees it
 * carries on over the top (or under the belly) and round, upside down on the far side, and never flips.
 * Its camera looks along -Z of the result; +Y of the result is the camera's up.
 */
export function orbitTurn(heading: number, pitch: number, out = new THREE.Quaternion()): THREE.Quaternion {
  out.setFromAxisAngle(_Y, heading);
  return out.multiply(_q2.setFromAxisAngle(_X, -pitch));
}

const wrapPi = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/**
 * Mouse-aim: how far up the view looks with no up/down drag, from the aim's climb and how far round the look is.
 * Straight ahead it is the aim's own climb; by LEVEL_BY to either side it is level with the ground, so looking round
 * from a climbing jet shows the horizon and not the sky. (An aim within 30 degrees of straight up or down keeps more
 * and more of its climb: level is ahead on one side of the vertical and behind on the other, and nothing may jump.)
 */
function viewClimb(climb: number, yaw: number): number {
  const c = climb - Math.round(climb / Math.PI) * Math.PI;
  const level = Math.sign(c) * Math.min(Math.abs(c), 2 * (Math.PI / 2 - Math.abs(c)));
  return climb - level * smoothstep(0, LEVEL_BY, Math.abs(wrapPi(yaw)));
}
/** GUESS: 60 degrees to the side, picked by eye */
const LEVEL_BY = 60 * DEG;
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _m = new THREE.Matrix4();

export class CameraRig {
  mode: CameraMode = 'chase';
  prevMode: CameraMode = 'chase';
  /** head / orbit look angles (radians) */
  lookYaw = 0;
  lookPitch = 0;
  private lookYawSm = 0;
  private lookPitchSm = 0;
  /**
   * Chase auto-recenter: set for the frame by the player's flight update.
   * After LOOK_IDLE s with no look input (and the look button released) the
   * orbit eases smoothly back to the normal view behind the jet.
   */
  autoCenter = false;
  /** the look button (right mouse / touch drag) is being held */
  lookHeld = false;
  private lookIdle = 0;
  /** time with no input at all (look or mouse-aim): an upside-down view turns upright where it is after UPSIDE_DOWN_IDLE */
  private stillTime = 0;
  /** set for the frame when the view may turn upright (still long enough, look button up) */
  private mayRight = false;
  /** a view turned upright stays where it is (no glide home) until the next look input */
  private stayPut = false;
  /** the roll still to unwind after turning upright (radians, eased to 0 over ROLL_TIME) */
  private rollLeft = 0;
  private rollT = 0;
  /** mouse-aim: the aim's heading and climb last frame (the whole view is held still over the ground while you look around) */
  private aimHdg = 0;
  private aimClimb = 0;
  private aimSeen = false;
  /** -1 while the mouse-aim view is upside down: dragging right still turns the view right on the screen */
  private yawSide = 1;
  /** the camera-roll setting's share (1: rolls with the jet, 0: level with the ground, while looking around) */
  private rollShare = 1;
  /** the mouse-aim view's raised lift, eased (so turning upright does not jump it) */
  private liftSm = -1;
  chaseDist = 1;
  fovBase = 70;
  /** degrees added to the field of view (the sleigh's warp) */
  fovKick = 0;
  zoom = 1;
  private flybyPos = new THREE.Vector3();
  private flybyTimer = 0;
  private chasePos = new THREE.Vector3();
  private chaseInit = false;
  weaponMissile: Missile | null = null;
  private weaponLinger = 0;
  shake = 0;
  private shakeT = 0;
  followRoll = false;
  /** mouse-aim direction (world) when in mouse-aim mode */
  aimDir: THREE.Vector3 | null = null;
  /** the mouse-aim point's up (the game keeps it): the camera turns over the top with it */
  aimUp: THREE.Vector3 | null = null;
  target: Aircraft | null = null;
  /** what the death camera orbits instead of the wreck (the pilot's parachute) */
  deathFocus: THREE.Vector3 | null = null;
  /** the Jade sea: the player's jet going into the water; the death camera follows it in and under */
  dive: WaterImpact | null = null;
  private diving = false;
  private readonly diveDir = new THREE.Vector3();

  /** the pilot's sprung head in the cockpit view */
  readonly head = new HeadModel();

  constructor(readonly camera: THREE.PerspectiveCamera) {}

  setMode(m: CameraMode): void {
    if (m === this.mode) return;
    if (this.mode !== 'weapon' && this.mode !== 'death') this.prevMode = this.mode;
    this.mode = m;
    this.chaseInit = false;
    if (m === 'flyby') this.flybyTimer = 0;
    if (m === 'cockpit' || m === 'chase') {
      this.lookYaw = 0;
      this.lookPitch = 0;
    }
    if (m === 'cockpit') this.head.reset();
  }

  toggleCockpit(): void {
    this.setMode(this.mode === 'cockpit' ? 'chase' : 'cockpit');
  }

  resetLook(): void {
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.stayPut = false;
  }

  /** the mouse-aim point moved (the player is flying): an upside-down view waits for them to stop */
  noteAimInput(): void {
    this.stillTime = 0;
  }

  addLook(dx: number, dy: number): void {
    if (dx !== 0 || dy !== 0) {
      this.lookIdle = 0;
      this.stillTime = 0;
      this.stayPut = false;
    }
    this.lookYaw -= dx * this.yawSide;
    // (a free camera: no limit up, down or round, in the chase view (see orbitTurn) and in the cockpit alike;
    // past straight up the view carries on over the top, and whole turns come off in update())
    this.lookPitch -= dy;
  }

  private recenter(dt: number): void {
    if (this.lookHeld) {
      this.lookIdle = 0;
      this.stillTime = 0;
      this.stayPut = false;
      return;
    }
    this.lookIdle += dt;
    this.stillTime += dt;
    this.mayRight = this.stillTime >= UPSIDE_DOWN_IDLE;
    // (a view turned upright stays where the player left it: no glide back to the view behind the jet)
    if (this.stayPut) return;
    if (this.lookYaw === 0 && this.lookPitch === 0) return;
    // take the short way round after a full orbit (shift both so nothing jumps)
    const wrap = Math.round(this.lookYaw / (2 * Math.PI)) * 2 * Math.PI;
    if (wrap !== 0) {
      this.lookYaw -= wrap;
      this.lookYawSm -= wrap;
    }
    // ease in over half a second, then glide home and settle softly
    const k = smoothstep(LOOK_IDLE, LOOK_IDLE + 0.6, this.lookIdle);
    if (k <= 0) return;
    this.lookYaw = damp(this.lookYaw, 0, 2.6 * k, dt);
    this.lookPitch = damp(this.lookPitch, 0, 2.6 * k, dt);
    if (Math.abs(this.lookYaw) < 1e-4 && Math.abs(this.lookPitch) < 1e-4) {
      this.lookYaw = 0;
      this.lookPitch = 0;
    }
  }

  /** start the roll upright: the view is already turned over in its numbers, the roll unwinds what shows */
  private startRoll(): void {
    this.rollLeft = Math.PI;
    this.rollT = 0;
    this.stayPut = true;
    this.mayRight = false;
  }

  /** turn the camera's up by the roll still left, round the line of sight */
  private applyRoll(up: THREE.Vector3, sight: THREE.Vector3, dt: number): void {
    if (this.rollLeft === 0) return;
    this.rollT += dt;
    const k = smoothstep(0, ROLL_TIME, this.rollT);
    const left = Math.PI * (1 - k);
    if (k >= 1) this.rollLeft = 0;
    else this.rollLeft = left;
    if (left > 0) up.applyAxisAngle(_v3.copy(sight).normalize(), left);
  }

  addShake(amount: number): void {
    this.shake = Math.min(1.5, this.shake + amount);
  }

  update(dt: number, ac: Aircraft, eye: THREE.Vector3 | null): void {
    const cam = this.camera;
    const fm = ac.fm;
    this.shakeT += dt;
    this.shake = Math.max(0, this.shake - dt * 1.6);
    this.mayRight = false;
    if (this.autoCenter && this.mode === 'chase') this.recenter(dt);
    this.autoCenter = false;
    if (this.mode !== 'chase') this.rollLeft = 0;
    if (this.mode !== 'chase' || !this.aimDir) {
      this.aimSeen = false;
      this.yawSide = 1;
    }
    this.lookYawSm = damp(this.lookYawSm, this.lookYaw, 14, dt);
    this.lookPitchSm = damp(this.lookPitchSm, this.lookPitch, 14, dt);
    // a whole turn over the top comes off both the drag and its smoothed copy, so nothing jumps
    const turn = Math.round(this.lookPitch / (2 * Math.PI)) * 2 * Math.PI;
    if (turn !== 0) {
      this.lookPitch -= turn;
      this.lookPitchSm -= turn;
    }
    let fov = this.fovBase / this.zoom + this.fovKick;

    if (this.mode === 'weapon') {
      const m = this.weaponMissile;
      if (m && (m.alive || this.weaponLinger > 0)) {
        if (!m.alive) this.weaponLinger -= dt;
        else this.weaponLinger = 2.0;
        const vel = m.vel.lengthSq() > 1 ? _v.copy(m.vel).normalize() : _v.set(0, 0, -1);
        const back = _v2.copy(vel).multiplyScalar(-9).add(new THREE.Vector3(0, 2.2, 0));
        cam.position.copy(m.pos).add(back);
        if (m.target && m.target.alive) cam.lookAt(m.target.fm.pos);
        else cam.lookAt(_v2.copy(m.pos).addScaledVector(vel, 100));
        cam.fov = fov;
        cam.updateProjectionMatrix();
        return;
      }
      this.mode = this.prevMode;
    }

    if (this.mode === 'cockpit' && eye) {
      // the eyes ride on a sprung neck: G, turbulence, rolls and the engines move the head
      const freeLook = this.lookHeld || Math.abs(this.lookYaw) > 0.02 || Math.abs(this.lookPitch) > 0.02;
      const h = this.head.update(dt, fm, freeLook, ac.gunFiring);
      cam.position.copy(eye).addScaledVector(fm.right, h.right).addScaledVector(fm.up, h.up).addScaledVector(fm.fwd, h.fwd);
      // leaning toward the side of the canopy you look at (turning the head moves the eyes)
      const lean = Math.sin(this.lookYawSm) * 0.07;
      cam.position.addScaledVector(fm.right, -lean).addScaledVector(fm.up, Math.max(0, -Math.sin(this.lookPitchSm)) * -0.03);
      _e.set(this.lookPitchSm + h.pitch, this.lookYawSm + h.yaw, h.roll, 'YXZ');
      _q.setFromEuler(_e);
      cam.quaternion.copy(fm.quat).multiply(_q);
      // explosions and hits still jolt the view
      if (this.shake > 0.001) this.applyShake(cam, ac, true);
      cam.fov = fov;
      cam.updateProjectionMatrix();
      return;
    }

    if (this.mode === 'flyby') {
      this.flybyTimer -= dt;
      if (this.flybyTimer <= 0 || this.flybyPos.distanceTo(fm.pos) > 1600) {
        const speed = Math.max(80, fm.vel.length());
        _v.copy(fm.vel).normalize();
        this.flybyPos.copy(fm.pos).addScaledVector(_v, speed * 3).add(new THREE.Vector3(fm.right.x * 25, 8, fm.right.z * 25));
        const gh = surfaceHeight(this.flybyPos.x, this.flybyPos.z);
        if (this.flybyPos.y < gh + 3) this.flybyPos.y = gh + 3;
        this.flybyTimer = 7;
      }
      cam.position.copy(this.flybyPos);
      cam.up.set(0, 1, 0);
      cam.lookAt(fm.pos);
      cam.fov = clamp(fov * 0.8, 20, 90);
      cam.updateProjectionMatrix();
      return;
    }

    if (this.mode === 'target' && this.target && this.target.alive) {
      const tp = this.target.fm.pos;
      _v.subVectors(fm.pos, tp).normalize(); // from target toward us
      const dist = 26 * this.chaseDist + ac.spec.length;
      cam.position.copy(fm.pos).addScaledVector(_v, dist).add(new THREE.Vector3(0, 5, 0));
      cam.up.set(0, 1, 0);
      cam.lookAt(_v2.lerpVectors(fm.pos, tp, 0.5).lerp(tp, 0.3));
      cam.fov = fov;
      cam.updateProjectionMatrix();
      this.keepAboveGround(cam);
      return;
    }

    if (this.mode === 'death' && this.dive && this.dive.cameraFollows) {
      this.followDive(cam, ac, this.dive, dt);
      cam.fov = fov;
      cam.updateProjectionMatrix();
      return;
    }
    this.diving = false;

    if (this.mode === 'death') {
      this.lookYaw += dt * 0.15;
      const d = (this.deathFocus ? 22 : 60) * this.chaseDist;
      const p = this.deathFocus ?? fm.pos;
      cam.position.set(p.x + Math.sin(this.lookYaw) * d, p.y + 18, p.z + Math.cos(this.lookYaw) * d);
      this.keepAboveGround(cam);
      cam.up.set(0, 1, 0);
      cam.lookAt(p);
      cam.fov = fov;
      cam.updateProjectionMatrix();
      return;
    }

    // --- chase (orbit) ---
    const dist = (ac.spec.length * 1.25 + 8) * this.chaseDist;
    let desired: THREE.Vector3;
    if (this.aimDir) {
      // mouse-aim: sit behind the aim direction, free-look adds orbit (the
      // same directions as always: drag up to swing the camera down under
      // the jet, drag down to look from above). The orbit is measured from
      // the aim's own heading, so it works the same flying any direction
      const a = this.aimDir;
      // The aim as a heading and a climb angle (past 90 degrees: over the top, its up the game's aimUp), and the free
      // look added to those two. So the look always turns about the ground's vertical and the horizon stays level
      // whatever the jet or the aim does: turned in the aim's own frame it leaned as far as the aim was climbing.
      const au = _up.copy(this.aimUp ?? _Y).addScaledVector(a, -a.dot(this.aimUp ?? _Y)).normalize();
      const ar = _v3.crossVectors(a, au);
      let hdg = Math.atan2(-ar.z, ar.x);
      let climb = Math.atan2(a.y, au.y);
      const auY = au.y;
      // looking around while the aim follows the jet's nose (flying by keys, auto-fly): the view holds its direction
      // over the ground instead of pitching and turning with the jet
      if (this.aimSeen && this.lookHeld) {
        const dh = wrapPi(hdg - this.aimHdg);
        const was = viewClimb(this.aimClimb, this.lookYawSm);
        this.lookYaw -= dh;
        this.lookYawSm -= dh;
        const dc = wrapPi(viewClimb(climb, this.lookYawSm) - was);
        this.lookPitch -= dc;
        this.lookPitchSm -= dc;
      }
      // upside down and left alone for UPSIDE_DOWN_IDLE: turn upright right where it is (the jet keeps its course: the
      // aim itself does not move); the roll then unwinds on screen. Half a turn round with the climb mirrored about
      // straight up is the same line of sight from the same spot, the right way up
      const pitchNow = viewClimb(climb, this.lookYawSm) + this.lookPitchSm;
      if (this.mayRight && Math.cos(pitchNow) < 0) {
        if (this.aimUp && auY < 0) {
          // (the aim itself is over the top: its up turns over, which is that half turn)
          this.aimUp.negate();
          hdg += Math.PI;
          climb = Math.PI - climb;
        } else {
          // (only the look is: it turns over, and the aim stays the right way up)
          this.lookYaw += Math.PI;
          this.lookYawSm += Math.PI;
        }
        const drag = this.lookPitch - this.lookPitchSm;
        this.lookPitchSm = wrapPi(Math.PI - pitchNow - viewClimb(climb, this.lookYawSm));
        this.lookPitch = this.lookPitchSm - drag;
        this.startRoll();
      }
      this.aimHdg = hdg;
      this.aimClimb = climb;
      this.aimSeen = true;
      const pitch = viewClimb(climb, this.lookYawSm) + this.lookPitchSm;
      this.yawSide = Math.cos(pitch) < 0 ? -1 : 1;
      const q = orbitTurn(hdg + this.lookYawSm, -pitch, _q);
      const dir = _v3.set(0, 0, -1).applyQuaternion(q);
      // the usual raised view fades out as the camera swings underneath
      // (and out again past straight below, so it is gone where the look angle wraps round at 180 degrees: within
      // the old +-85 degrees it is the lift it always was)
      const liftTo = dist * 0.18 * clamp(1 - this.lookPitchSm / (20 * DEG), 0, 1) * clamp((Math.PI - Math.abs(this.lookPitchSm)) / (20 * DEG), 0, 1) * Math.max(0, auY);
      // (held where it was while a view just turned upright is left alone, so it stays put; back as soon as the player moves)
      const held = this.stayPut && this.stillTime >= UPSIDE_DOWN_IDLE;
      if (this.liftSm < 0) this.liftSm = liftTo;
      else if (!held) this.liftSm = damp(this.liftSm, liftTo, 6, dt);
      const lift = this.liftSm;
      const sight = dir.clone();
      desired = _v2.copy(fm.pos).addScaledVector(dir, -dist).add(new THREE.Vector3(0, lift, 0));
      cam.position.copy(desired);
      cam.up.copy(_up.set(0, 1, 0).applyQuaternion(q));
      this.applyRoll(cam.up, sight, dt);
      const lookTarget = fm.pos.clone().addScaledVector(dir, dist * 6);
      _m.lookAt(cam.position, lookTarget, cam.up);
      cam.quaternion.setFromRotationMatrix(_m);
    } else {
      // orbit around the aircraft, relative to its heading, horizon-stabilised
      const hdg = Math.atan2(fm.fwd.x, -fm.fwd.z);
      const pitchBase = this.followRoll ? Math.asin(clamp(fm.fwd.y, -1, 1)) : 0;
      // (the view turns the way you drag, as in the cockpit and the mouse-aim chase: right looks right, up looks up)
      const base = 10 * DEG - pitchBase * 0.85;
      // upside down (past straight up or down) and left alone for UPSIDE_DOWN_IDLE: turn upright right where it is.
      // Half a turn round and the pitch mirrored about straight up (or down) is the same spot, the right way up;
      // the roll then unwinds on screen
      if (this.mayRight) {
        const p = Math.atan2(Math.sin(base - this.lookPitch), Math.cos(base - this.lookPitch));
        if (Math.cos(p) < 0) {
          // (pitch p -> +-PI - p, so the drag mirrors: lookPitch -> 2 * base -+ PI - lookPitch)
          const m = 2 * base - (p > 0 ? Math.PI : -Math.PI);
          const mirror = (lp: number): number => m - lp;
          this.lookPitch = mirror(this.lookPitch);
          this.lookPitchSm = mirror(this.lookPitchSm);
          this.lookYaw += Math.PI;
          this.lookYawSm += Math.PI;
          this.startRoll();
        }
      }
      const yaw = hdg + Math.PI - this.lookYawSm;
      // (no limit up or down: over the top and under the belly, see orbitTurn)
      const pitch = base - this.lookPitchSm;
      const q = orbitTurn(Math.PI - yaw, pitch, _q);
      const offset = _v.set(0, 0, dist).applyQuaternion(q);
      desired = _v2.copy(fm.pos).add(offset);
      if (!this.chaseInit) {
        this.chasePos.copy(desired);
        this.chaseInit = true;
      }
      // a touch of lag sells the speed; stiff enough at Mach 2
      const rel = _v.subVectors(desired, fm.pos);
      this.chasePos.lerp(desired, 1 - Math.exp(-dt * 10));
      const cur = _v2.subVectors(this.chasePos, fm.pos);
      cur.setLength(rel.length());
      cam.position.copy(fm.pos).add(cur);
      // (the orbit's own up: level the right way up below 90 degrees, upside down on the far side, never a flip)
      const orbitUp = _up.set(0, 1, 0).applyQuaternion(q);
      const lookAt = _v.copy(fm.pos).add(new THREE.Vector3(0, ac.spec.height * 0.25, 0));
      // rolling with the jet (the camera-roll setting): the orbit's up turned by the jet's bank round the line of
      // sight (from behind, as the jet's own up was; and it stays smooth over the top, where that went vertical)
      // While you look around it is level with the ground instead, and rolls with the jet again once the view is back home
      const looking = this.lookHeld || Math.abs(this.lookYaw) > 0.02 || Math.abs(this.lookPitch) > 0.02;
      this.rollShare = damp(this.rollShare, looking ? 0 : 1, 6, dt);
      if (this.followRoll) {
        const bank = Math.atan2(-fm.right.y, fm.up.y);
        orbitUp.applyAxisAngle(_v3.subVectors(lookAt, cam.position).normalize(), bank * this.rollShare);
      }
      cam.up.copy(orbitUp);
      this.applyRoll(cam.up, _v3.subVectors(lookAt, cam.position), dt);
      cam.lookAt(lookAt);
    }
    // (the chase camera may go below the ground: no limit on how low it goes)
    this.applyShake(cam, ac);
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }

  /**
   * Into the water with the jet: from wherever the view was, the camera swings in behind the wreck
   * and follows it down through the surface (the jolt of the impact first), never through the bottom.
   */
  private followDive(cam: THREE.PerspectiveCamera, ac: Aircraft, w: WaterImpact, dt: number): void {
    const p = ac.fm.pos;
    if (!this.diving) {
      this.diving = true;
      this.diveDir.set(w.dirX, 0, w.dirZ);
      this.addShake(1.2);
    }
    // for the first moments it holds back above the water, outside the plume, looking at the crater and
    // the crown of spray; then it goes in after the jet (closer under the water: it is murky)
    const hold = w.t < 0.7;
    const under = w.depth > 1;
    const back = (ac.spec.length * 1.1 + 10) * this.chaseDist * (hold ? 2.2 : under ? 0.7 : 1);
    _v.copy(p).addScaledVector(this.diveDir, -back);
    _v.y = hold ? Math.max(p.y, w.sea) + 14 : p.y + (under ? 3 : 6);
    cam.position.lerp(_v, 1 - Math.exp(-dt * (hold ? 2.5 : 3.2)));
    if (hold) cam.position.y = Math.max(cam.position.y, w.sea + 6);
    // (under the sea, but never into the bottom)
    const floor = terrainHeight(cam.position.x, cam.position.z);
    if (cam.position.y < floor + 1.5) cam.position.y = floor + 1.5;
    cam.up.set(0, 1, 0);
    cam.lookAt(p);
    if (this.shake > 0.001) this.applyShake(cam, ac, true);
  }

  private keepAboveGround(cam: THREE.PerspectiveCamera): void {
    const gh = surfaceHeight(cam.position.x, cam.position.z);
    if (cam.position.y < gh + 1.5) cam.position.y = gh + 1.5;
  }

  private applyShake(cam: THREE.PerspectiveCamera, ac: Aircraft, impactsOnly = false): void {
    const fm = ac.fm;
    // the airframe's own buffet (the flight model shakes the jet; the camera rides with it)
    const buffet = impactsOnly ? 0 : fm.buffet * 0.45 + (fm.onGround ? clamp(fm.gs / 80, 0, 1) * 0.15 : 0);
    const gunShake = !impactsOnly && ac.gunFiring ? 0.25 : 0;
    const ab = impactsOnly ? 0 : fm.afterburner * 0.06;
    const s = this.shake + buffet + gunShake + ab;
    if (s <= 0.001) return;
    const t = this.shakeT;
    const a = s * 0.004;
    _e.set(Math.sin(t * 53) * a + Math.sin(t * 91) * a * 0.5, Math.sin(t * 47) * a, Math.sin(t * 71) * a * 0.3, 'YXZ');
    _q.setFromEuler(_e);
    cam.quaternion.multiply(_q);
  }

  followMissile(m: Missile): void {
    this.weaponMissile = m;
    this.weaponLinger = 2;
    this.setMode('weapon');
  }
}
