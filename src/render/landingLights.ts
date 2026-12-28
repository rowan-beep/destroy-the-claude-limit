// The landing and taxi lights on the landing gear: a real beam that lights the runway, the grass, the deck and the jets
// ahead. Two in the scene: the player's own jet and the one other jet nearest to the camera with its gear down.

import * as THREE from 'three';
import { BEAM_DECAY, SUN_UNIT } from './fireLights';
import { srgb } from '../core/math';

/** real beams in the scene. A fixed number: a scene with one light more needs all its shaders built anew */
export const BEAMS = 2;
/**
 * GUESS (by eye): suns at one metre at noon, and how much more on a moonless night (the eye opens up). The beam falls off far more
 * slowly than real light: paving throws light that comes in flat back the way it came, and the shading here has none of that.
 * Instead it ends at RANGE (m)
 */
const POWER_DAY = 6;
const POWER_DARK = 130;
const RANGE = 450;
/** GUESS: half the cone's angle, and how far it points down (radians) */
const HALF = 0.4;
export const BEAM_DOWN = 0.085;
const COLOR = srgb(1.0, 0.95, 0.86);
/** another jet's beam is used up to this far from the camera (m), faded out towards it */
const FAR = 2500;

interface Beam {
  light: THREE.SpotLight;
  who: object | null;
  /** 0..1, eased: a beam never pops on, off or over to another jet */
  k: number;
}
export interface BeamSource {
  who: object;
  player: boolean;
  p: THREE.Vector3;
  dir: THREE.Vector3;
  /** how far on it is: 0 with the gear up, 1 down and locked */
  on: number;
}

const POOLS = new WeakMap<THREE.Scene, THREE.SpotLight[]>();

export class LandingLights {
  readonly beams: Beam[];
  private src: BeamSource[] = [];

  constructor(scene: THREE.Scene) {
    let pool = POOLS.get(scene);
    if (!pool) {
      pool = [];
      for (let i = 0; i < BEAMS; i++) {
        const l = new THREE.SpotLight(COLOR, 0, RANGE, HALF, 1, BEAM_DECAY);
        l.name = 'landing-light';
        scene.add(l, l.target);
        pool.push(l);
      }
      POOLS.set(scene, pool);
    }
    this.beams = pool.map((light) => ({ light, who: null, k: 0 }));
  }

  begin(): void {
    this.src.length = 0;
  }

  add(s: BeamSource): void {
    if (s.on > 0) this.src.push(s);
  }

  /** `dark`: 0 at noon, 1 on a moonless night (darkness) */
  finish(dt: number, eye: THREE.Vector3, dark: number): void {
    const other = this.src.filter((s) => !s.player && s.p.distanceTo(eye) < FAR).sort((a, b) => a.p.distanceToSquared(eye) - b.p.distanceToSquared(eye));
    this.beams.forEach((b, i) => {
      const now = this.src.find((s) => s.who === b.who);
      let want = i === 0 ? this.src.find((s) => s.player) : other[0];
      // (stay with a jet until another is clearly nearer)
      if (i > 0 && want && now && now.who !== want.who && now.p.distanceTo(eye) < want.p.distanceTo(eye) * 1.3) want = now;
      const same = !!want && want.who === b.who;
      b.k = same ? Math.min(1, b.k + dt * 2.5) : Math.max(0, b.k - dt * 4);
      if (!same && (b.k === 0 || !now)) {
        b.who = want?.who ?? null;
        b.k = 0;
      }
      const s = this.src.find((q) => q.who === b.who);
      if (!s) {
        b.light.intensity = 0;
        return;
      }
      const far = i === 0 ? 1 : Math.min(1, Math.max(0, 2 - (2 * s.p.distanceTo(eye)) / FAR));
      b.light.position.copy(s.p);
      b.light.target.position.copy(s.p).addScaledVector(s.dir, 10);
      b.light.target.updateMatrixWorld();
      b.light.intensity = (POWER_DAY + POWER_DARK * dark) * SUN_UNIT * s.on * b.k * far;
    });
  }

  /** all out */
  clear(): void {
    this.src.length = 0;
    for (const b of this.beams) {
      b.who = null;
      b.k = 0;
      b.light.intensity = 0;
    }
  }
}
