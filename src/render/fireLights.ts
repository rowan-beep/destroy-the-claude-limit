// The light of burning things: flares, missile motors, gun flashes, blasts, afterburners, wrecks. Every
// frame each of them says where it is and how strongly it burns; the ones that matter most from here
// are then turned into real light, on the jets, the ground and the trees (a few point lights), and on
// the sea, smoke, vapour and clouds (VOLUME's fires: volume.ts, ocean.ts).
//
// Strength is counted in "suns at one metre": a fire of strength 9 lights what is 3 m away as brightly
// as the noon sun does, and what is 30 m away a hundred times less.

import * as THREE from 'three';
import { VOL_FIRES, VOLUME } from './volume';
import { srgb } from '../core/math';

/** real lights in the scene. A fixed number: a scene with one light more needs all its shaders built anew */
export const REAL_FIRES = 3;
/** a point light's intensity for a fire of strength 1 (the noon sun's is 3.3) */
export const SUN_UNIT = 3.3;
/**
 * How the real lights fall off with distance: by a little less than its square, and the same as that at `EVEN` metres.
 * A true point would burn out all it is within a metre of, but a flame is as long as a man
 */
export const FIRE_DECAY = 1.5;
const EVEN = 6;
/** how the landing lights' beams fall off (landingLights.ts): slowly, see there */
export const BEAM_DECAY = 0.5;

export const FIRE_COLOR = {
  /** magnesium: warm white (from a video of a Gripen's flares at night) */
  flare: srgb(1.0, 0.86, 0.66),
  /** aluminised rocket propellant: yellow-white, orange on what it lights */
  motor: srgb(1.0, 0.8, 0.52),
  /** burning powder gas */
  gun: srgb(1.0, 0.74, 0.42),
  blast: srgb(1.0, 0.72, 0.4),
  /** burning fuel */
  fuel: srgb(1.0, 0.56, 0.22),
  burner: srgb(1.0, 0.6, 0.36),
  burnerBlue: srgb(0.82, 0.84, 1.0),
};

export interface Fire {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  /** suns at one metre */
  power: number;
  /** how big the fire itself is (m): nearer than this its light grows no more */
  size: number;
}

/**
 * Which fires matter most to somebody at `eye` and to the jet at `jet`: the `n` with the most light there.
 * Each one's strength is less by what the strongest one left out has, so a fire that drops off the list has
 * already faded to nothing: no light ever pops on or off.
 */
export function pickFires(all: readonly Fire[], n: number, eye: THREE.Vector3, jet: THREE.Vector3 | null, out: { fire: Fire; k: number }[] = []): { fire: Fire; k: number }[] {
  out.length = 0;
  const near = (f: Fire, p: THREE.Vector3): number => (f.x - p.x) ** 2 + (f.y - p.y) ** 2 + (f.z - p.z) ** 2;
  const score = (f: Fire): number => f.power / (Math.min(near(f, eye), jet ? near(f, jet) : Infinity) + 36 + f.size * f.size);
  const s = all.filter((f) => f.power > 0).map((f) => ({ f, s: score(f) }));
  s.sort((a, b) => b.s - a.s);
  const rest = s[n]?.s ?? 0;
  for (let i = 0; i < Math.min(n, s.length); i++) {
    const k = 1 - rest / s[i].s;
    if (k > 1e-3) out.push({ fire: s[i].f, k });
  }
  return out;
}

/**
 * How much brighter a fire looks than by day: the eye (and the camera) opens up in the dark. `ambient` is how bright
 * sun and sky are together (about 1.3 at noon). GUESS (by eye): up to four and a half times on a moonless night
 */
export const nightGain = (ambient: number): number => 1 + 3.5 * (1 - Math.min(1, Math.max(0, ambient) / 0.7)) ** 2;

interface Flash {
  p: THREE.Vector3;
  v: THREE.Vector3 | null;
  c: THREE.Color;
  power: number;
  size: number;
  t: number;
  life: number;
}

/** (the replay plays into the same scene as the flight: both use the same lights) */
const POOLS = new WeakMap<THREE.Scene, THREE.PointLight[]>();
const lum = (c: THREE.Color): number => 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;

/** how dark it is on the ground now: 0 at noon, about 0.7 with the sun just up, 1 on a moonless night */
export function darkness(): number {
  const ground = lum(VOLUME.volSunCol.value) * Math.max(0, VOLUME.volSunDir.value.y) + lum(VOLUME.volAmbCol.value);
  return (1 - Math.min(1, ground)) ** 1.3;
}

export class FireLights {
  readonly lights: THREE.PointLight[];
  private fires: Fire[] = [];
  private n = 0;
  private flashes: Flash[] = [];
  private picked: { fire: Fire; k: number }[] = [];
  /** by day 1, more in the dark (see nightGain) */
  gain = 1;

  constructor(scene: THREE.Scene) {
    let pool = POOLS.get(scene);
    if (!pool) {
      pool = [];
      for (let i = 0; i < REAL_FIRES; i++) {
        const l = new THREE.PointLight(0xffffff, 0, 0, FIRE_DECAY);
        l.name = 'fire-light';
        scene.add(l);
        pool.push(l);
      }
      POOLS.set(scene, pool);
    }
    this.lights = pool;
  }

  /** a new frame: nothing burns yet */
  begin(): void {
    this.gain = nightGain(lum(VOLUME.volSunCol.value) + lum(VOLUME.volAmbCol.value));
    this.n = 0;
  }

  /** something burns here in this frame */
  add(x: number, y: number, z: number, c: THREE.Color, power: number, size: number): void {
    if (power <= 0) return;
    const f = (this.fires[this.n] ??= { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, power: 0, size: 0 });
    this.n++;
    f.x = x;
    f.y = y;
    f.z = z;
    f.r = c.r;
    f.g = c.g;
    f.b = c.b;
    f.power = power * this.gain;
    f.size = size;
  }

  /** a burst of light that dies away by itself in `life` seconds: a sharp flash, then the glow of the fireball */
  flash(p: THREE.Vector3, power: number, size: number, life: number, c = FIRE_COLOR.blast, v: THREE.Vector3 | null = null): void {
    if (this.flashes.length > 24) this.flashes.shift();
    this.flashes.push({ p: p.clone(), v: v ? v.clone() : null, c, power, size, t: 0, life });
  }

  /** everything is in: hand the light out. `eye` the camera, `jet` the player's jet */
  finish(dt: number, eye: THREE.Vector3, jet: THREE.Vector3 | null): void {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      const u = f.t / f.life;
      if (u >= 1) {
        this.flashes.splice(i, 1);
        continue;
      }
      if (f.v) f.p.addScaledVector(f.v, dt);
      this.add(f.p.x, f.p.y, f.p.z, f.c, f.power * flashCurve(u), f.size);
      f.t += dt;
    }
    this.fires.length = Math.max(this.fires.length, this.n);
    const burning = this.fires.slice(0, this.n);
    pickFires(burning, REAL_FIRES, eye, jet, this.picked);
    for (let i = 0; i < REAL_FIRES; i++) {
      const l = this.lights[i], p = this.picked[i];
      if (!p) {
        l.intensity = 0;
        continue;
      }
      l.position.set(p.fire.x, p.fire.y, p.fire.z);
      l.color.setRGB(p.fire.r, p.fire.g, p.fire.b);
      l.intensity = p.fire.power * p.k * SUN_UNIT * EVEN ** (FIRE_DECAY - 2);
    }
    pickFires(burning, VOL_FIRES, eye, null, this.picked);
    VOLUME.volFireN.value = this.picked.length;
    this.picked.forEach(({ fire: f, k }, i) => {
      VOLUME.volFire.value[i].set(f.x - eye.x, f.y - eye.y, f.z - eye.z, f.size * f.size);
      VOLUME.volFireCol.value[i].setRGB(f.r, f.g, f.b).multiplyScalar(f.power * k);
    });
  }

  /** all out */
  clear(): void {
    this.flashes.length = 0;
    this.n = 0;
    for (const l of this.lights) l.intensity = 0;
    VOLUME.volFireN.value = 0;
  }
}

/**
 * Sets the cockpit's one fire light to the strongest of the real ones, as seen from the jet at `at` (`up`: its up).
 * The cockpit is drawn on its own, without the jet round it: what burns below the sills only shows as a faint
 * reflection in the canopy. GUESS (by eye): a tenth
 */
export function cockpitFire(scene: THREE.Scene, at: THREE.Vector3, up: THREE.Vector3, out: THREE.PointLight): void {
  let best = 0;
  out.intensity = 0;
  for (const l of POOLS.get(scene) ?? []) {
    if (l.intensity <= 0) continue;
    const d = Math.max(1, l.position.distanceTo(at));
    const high = ((l.position.x - at.x) * up.x + (l.position.y - at.y) * up.y + (l.position.z - at.z) * up.z) / d;
    const seen = l.intensity * (0.1 + 0.9 * Math.min(1, Math.max(0, (high + 0.15) / 0.35)));
    const here = seen / d ** FIRE_DECAY;
    if (here <= best) continue;
    best = here;
    out.position.copy(l.position);
    out.color.copy(l.color);
    out.intensity = seen;
  }
}

/** a blast's light over its life (0..1): the flash is over in a twentieth of it, the fireball glows on and cools */
export function flashCurve(u: number): number {
  return Math.exp(-u * 40) + 0.3 * Math.exp(-u * 3.2) * (1 - u);
}

/**
 * What a fire lights never gets brighter than white: a blast's light is thousands of suns, and thin edges and rivets
 * turned to it, smaller than a pixel, became strings of white dots along the jet. Only for the lights above (nothing
 * else has their fall-off): the space game and the menus keep three.js's own light.
 */
export function tameFireLight(): void {
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  const at = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )';
  const own = 'fireShoulder';
  if (C.lights_fragment_begin.includes(own) || !C.lights_fragment_begin.includes(at)) return;
  // (and the same for the landing lights' beams, known by their fall-off: only what they add)
  const spots = C.lights_fragment_begin.indexOf(at), next = C.lights_fragment_begin.indexOf('#if ( NUM_', spots + at.length + 1);
  const mine = `#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )`;
  if (next > 0)
    C.lights_fragment_begin = `${C.lights_fragment_begin.slice(0, next)}${mine}
  if ( abs( spotLights[ 0 ].decay - ${BEAM_DECAY.toFixed(1)} ) < 0.01 ) {
    vec3 bd = reflectedLight.directDiffuse - beam0, bs = reflectedLight.directSpecular - beam1;
    reflectedLight.directDiffuse = beam0 + bd / ( 1.0 + max( bd.r, max( bd.g, bd.b ) ) * 0.9 );
    reflectedLight.directSpecular = beam1 + bs / ( 1.0 + max( bs.r, max( bs.g, bs.b ) ) * 1.6 );
  }
#endif
${C.lights_fragment_begin.slice(next)}`;
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    at,
    `#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
  if ( abs( pointLights[ 0 ].decay - ${FIRE_DECAY.toFixed(1)} ) < 0.01 ) { // ${own}: (so far only the point lights are in)
    vec3 fd = reflectedLight.directDiffuse, fs = reflectedLight.directSpecular;
    reflectedLight.directDiffuse = fd / ( 1.0 + max( fd.r, max( fd.g, fd.b ) ) * 0.6 );
    reflectedLight.directSpecular = fs / ( 1.0 + max( fs.r, max( fs.g, fs.b ) ) * 1.6 );
  }
#endif
${mine}
  vec3 beam0 = reflectedLight.directDiffuse, beam1 = reflectedLight.directSpecular;
#endif
${at}`,
  );
}

tameFireLight();
