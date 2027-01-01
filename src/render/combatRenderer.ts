// Turns the simulation into pictures: airframes, missiles and their smoke,
// tracers, flares and chaff, explosions, burning wrecks, contrails, wingtip
// vortices and condensation vapour.

import type { HazeSource } from './heatHaze';
import * as THREE from 'three';
import { VaporFx, prepareVaporFit, vaporSamples } from './vapor';
import { VAPOR_PROFILES } from './vaporProfiles';
import { VortexRopes } from './vaporRopes';
import { newVaporLight, sampleVaporLight } from './vaporLight';
import { startVaporNoise } from './vaporNoise';
import { ROUND_LIFE } from '../weapons/gun';
import type { Sim } from '../game/sim';
import type { Aircraft } from '../aircraft/aircraft';
import type { Missile } from '../weapons/missile';
import type { Decoy } from '../weapons/countermeasures';
import { createAirframe, releaseAirframe, AirframeVisual, paintAirframe } from '../aircraft/models';
import { loadPaint } from '../aircraft/models/paint';
import { storeGeometry } from '../aircraft/models/stores';
import { shinyStores } from '../aircraft/models/missiles';
import { cloneMaterial } from '../aircraft/models/kit';
import { ParticleSystem } from './particles';
import { TrailRenderer, Trail } from './trails';
import { ContrailRenderer, contrailSample, wakePair, type Contrail } from './wake';
import { atmosphere } from '../core/atmosphere';
import { MotorPhase, smokeDensity, trailStyle } from './missileSmoke';
import { getSoftDotTexture } from './textures';
import { rand, randGauss } from '../core/rng';
import { tracerBurn, tracerMaterial, tracerTail, tracerView } from './tracers';
import { gunSmokePuffs, GUN_SMOKE_INTERVAL, GUN_SMOKE_LIFE } from './gunSmoke';
import { srgb, smoothstep } from '../core/math';
import { terrainHeight } from '../world/terrain';
import { EjectionEffects, ejectionSamples } from './ejection';
import { JetDeathFx, jetDeathSamples } from './jetDeath';
import { addImpact, seaHeight } from '../world/seaWaves';
import { xraySamples } from '../aircraft/models/xray';
import { darkness, FIRE_COLOR, FireLights } from './fireLights';
import { Flames } from './flames';
import { SkinGlow } from './skinGlow';
import { LandingLights } from './landingLights';
import { flareBurn, flareWind, gunShot, motorFlame } from './fireShapes';
import { isNight } from './night';

interface MissileVis {
  mesh: THREE.Mesh;
  trail: Trail | null;
  /** its motor is laying smoke */
  smoking: boolean;
  /** seconds its motor has burned */
  lit: number;
  /** its flame's own pattern */
  seed: number;
}

interface DecoyVis {
  trail: Trail | null;
}

interface Burn {
  pos: THREE.Vector3;
  t: number;
  life: number;
  size: number;
}

/** most ground fires burning at once (wrecks, fuel, targets) */
const MAX_BURNS = 40;
const WHITE_SMOKE = srgb(0.92, 0.92, 0.94);
const GREY_SMOKE = srgb(0.55, 0.55, 0.57);
const _nozzle = new THREE.Vector3();
const _right = new THREE.Vector3();
const _lift = new THREE.Vector3();
const _air = { T: 0, p: 0, rho: 0, a: 0, sigma: 0, delta: 0 };
/** a motor's smoke: white with a touch of tan (GUESS, from photos of Sparrows and Sidewinders) */
const MOTOR_SMOKE = srgb(0.93, 0.915, 0.89);
const DARK_SMOKE = srgb(0.12, 0.12, 0.13);
const FIRE_HOT = srgb(1.0, 0.85, 0.55);
const FIRE_ORANGE = srgb(1.0, 0.45, 0.1);
const FIRE_RED = srgb(0.5, 0.08, 0.02);
const SPARK_HOT = srgb(1.0, 0.82, 0.55);
const _dir = new THREE.Vector3();
const _at = new THREE.Vector3();
const DUST = srgb(0.55, 0.45, 0.38);

export class CombatRenderer {
  readonly aircraftVis = new Map<Aircraft, AirframeVisual>();
  private missileVis = new Map<Missile, MissileVis>();
  private decoyVis = new Map<Decoy, DecoyVis>();
  readonly smoke: ParticleSystem;
  readonly fire: ParticleSystem;
  readonly trails = new TrailRenderer();
  readonly eject: EjectionEffects;
  private tracerMesh: THREE.Mesh;
  private tracerGeo: THREE.InstancedBufferGeometry;
  private tracerStart: Float32Array;
  private tracerEnd: Float32Array;
  private tracerCol: Float32Array;
  private burns: Burn[] = [];
  private contrails = new Map<Aircraft, { trail: Contrail; load: number }>();
  /** the exhaust of jets up high, wound up by the wake of their wings */
  readonly wakes = new ContrailRenderer();
  /** the vapour on the wings and tail and the cone, made the first time a jet needs them */
  private vapors = new Map<Aircraft, VaporFx>();
  /** the vortex threads the jets leave in the air (all jets share one mesh) */
  private ropes = new VortexRopes();
  private vaporLight = newVaporLight();

  /** graphics tier (sets how finely the vapour is ray-marched) */
  vaporQuality: 'low' | 'medium' | 'high' = 'high';
  /** what burns lights up what is round it */
  readonly lights: FireLights;
  private flames = new Flames();
  private skin = new SkinGlow();
  /** the beams of the lamps on the landing gear */
  private beams: LandingLights;
  /** ground guns that fired since the last frame */
  private muzzles: { p: THREE.Vector3; dir: THREE.Vector3; size: number }[] = [];

  private death: JetDeathFx;
  private time = 0;
  /** hot exhaust columns this frame (for the heat haze) */
  readonly haze: HazeSource[] = [];
  private origin = new THREE.Vector3();
  private missileMat = shinyStores(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 }));
  private unsub: (() => void)[] = [];
  /** called when something big blows up near the camera (camera shake) */
  onExplosion: ((pos: THREE.Vector3, size: number) => void) | null = null;
  playerAircraft: Aircraft | null = null;
  /** wrecks going down in the Jade sea (the airframe stays in sight as it breaks the surface and sinks) */
  private sinking = new Map<Aircraft, number>();

  constructor(
    private scene: THREE.Scene,
    private sim: Sim,
  ) {
    this.smoke = new ParticleSystem(9000, null, false, 14);
    this.fire = new ParticleSystem(6000, getSoftDotTexture(), true, 16);
    scene.add(this.smoke.mesh, this.fire.mesh, this.trails.mesh, this.ropes.mesh, this.wakes.mesh);
    scene.add(this.flames.mesh, this.skin.mesh);
    this.lights = new FireLights(scene);
    this.beams = new LandingLights(scene);
    this.eject = new EjectionEffects(scene, this.smoke, this.fire, this.trails);

    const MAXT = 3000;
    const quad = new THREE.PlaneGeometry(1, 2, 1, 1);
    quad.translate(0.5, 0, 0);
    this.tracerGeo = new THREE.InstancedBufferGeometry();
    this.tracerGeo.index = quad.index;
    this.tracerGeo.setAttribute('position', quad.attributes.position);
    this.tracerStart = new Float32Array(MAXT * 3);
    this.tracerEnd = new Float32Array(MAXT * 3);
    this.tracerCol = new Float32Array(MAXT * 3);
    this.tracerGeo.setAttribute('iStart', new THREE.InstancedBufferAttribute(this.tracerStart, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerGeo.setAttribute('iEnd', new THREE.InstancedBufferAttribute(this.tracerEnd, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerGeo.setAttribute('iColor', new THREE.InstancedBufferAttribute(this.tracerCol, 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerMesh = new THREE.Mesh(this.tracerGeo, tracerMaterial());
    this.tracerMesh.onBeforeRender = tracerView;
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.renderOrder = 17;
    scene.add(this.tracerMesh);

    this.death = new JetDeathFx(
      scene,
      this.fire,
      this.smoke,
      (pos, size, life) => this.addFire(pos, size, life),
      // (a jet's fuel going up: 1.2e7 lights things a hundred metres off as the sun does, for an instant)
      (pos, intensity, dur) => this.lights.flash(pos, intensity * 0.0035, 14, dur * 3.6),
      (x, z) => terrainHeight(x, z),
    );

    const ev = sim.events;
    this.unsub.push(
      ev.on('aircraftAdded', (a) => this.addAircraft(a)),
      ev.on('aircraftRemoved', (a) => this.removeAircraft(a)),
      ev.on('launch', (e) => this.onLaunch(e.missile, e.station)),
      ev.on('detonate', (e) => this.explode(e.pos, e.hit ? 1.0 : 0.6, e.kind === 'water' ? 'water' : e.kind === 'ground' ? 'ground' : 'air')),
      ev.on('destroyed', (e) => this.onDestroyed(e.victim)),
      ev.on('crash', (e) => this.onCrash(e.aircraft, e.pos, e.water)),
      ev.on('hit', (e) => this.onHit(e.pos, e.weapon)),
      ev.on('decoy', (d) => this.onDecoy(d)),
      ev.on('bulletImpact', (e) => this.onBulletImpact(e.pos, e.water)),
      ev.on('storeDropped', (e) => this.aircraftVis.get(e.aircraft)?.removeStation(e.station)),
      ev.on('eject', (e) => this.onEject(e.aircraft)),
    );
    for (const a of sim.aircraft) this.addAircraft(a);
  }

  dispose(): void {
    for (const u of this.unsub) u();
    for (const a of [...this.aircraftVis.keys()]) this.removeAircraft(a);
    for (const m of [...this.missileVis.keys()]) this.removeMissile(m);
    this.eject.clear();
    this.death.clear();
    this.scene.remove(this.smoke.mesh, this.fire.mesh, this.trails.mesh, this.tracerMesh, this.flames.mesh, this.skin.mesh);
    this.lights.clear();
    this.beams.clear();
    this.flames.dispose();
    this.skin.dispose();
    this.wakes.dispose();
  }

  /** Show or hide everything this renderer draws (the replay borrows the scene). */
  setVisible(v: boolean): void {
    for (const vis of this.aircraftVis.values()) vis.root.visible = v && !vis.wreck;
    for (const mv of this.missileVis.values()) mv.mesh.visible = v;
    this.smoke.mesh.visible = v;
    this.fire.mesh.visible = v;
    this.trails.mesh.visible = v;
    this.tracerMesh.visible = v;
    this.flames.mesh.visible = v;
    this.skin.mesh.visible = v;
    if (!v) {
      this.lights.clear();
      this.beams.clear();
    }
    this.ropes.mesh.visible = v;
    this.wakes.mesh.visible = v;
    if (!v) for (const vf of this.vapors.values()) vf.setHidden(true);
    this.eject.setVisible(v);
  }

  /** what a kill draws (wreck, ejection, blast), for the loading screen to draw once (see Game.warmView) */
  effectSamples(): THREE.Object3D[] {
    // (the x-ray's shell and parts: compiled at load, not on the first press of `)
    return [ejectionSamples(), jetDeathSamples(), xraySamples(), contrailSample(), ...vaporSamples()];
  }

  clearEffects(): void {
    this.smoke.clear();
    this.fire.clear();
    this.trails.clear();
    this.burns.length = 0;
    this.muzzles.length = 0;
    this.lights.clear();
    this.beams.clear();
    this.contrails.clear();
    this.wakes.clear();
    this.ropes.clear();
    for (const vf of this.vapors.values()) vf.dispose();
    this.vapors.clear();
    for (const m of [...this.missileVis.keys()]) this.removeMissile(m);
    this.decoyVis.clear();
    this.eject.clear();
    this.sinking.clear();
  }

  private addAircraft(a: Aircraft): void {
    if (this.aircraftVis.has(a)) return;
    const v = createAirframe(a, a.isPlayer && !a.plainModel);
    if (a.isPlayer) paintAirframe(v, loadPaint(a.type));
    else if (a.paint) paintAirframe(v, a.paint);
    this.aircraftVis.set(a, v);
    this.scene.add(v.root);
    // (fit the wing vapour to the model now, not mid-fight on the jet's first hard pull)
    prepareVaporFit(a, v);
  }

  private removeAircraft(a: Aircraft): void {
    const v = this.aircraftVis.get(a);
    if (!v) return;
    this.scene.remove(v.root);
    releaseAirframe(v);
    this.aircraftVis.delete(a);
    this.gunSmokeAcc.delete(a);
    this.endContrail(a);
    this.vapors.get(a)?.dispose();
    this.vapors.delete(a);
  }

  /** Rebuild stores after a rearm. */
  refreshStores(a: Aircraft): void {
    this.aircraftVis.get(a)?.buildStores();
  }

  private onLaunch(m: Missile, station: number): void {
    const shooterVis = this.aircraftVis.get(m.shooter);
    shooterVis?.removeStation(station);
    const mesh = new THREE.Mesh(storeGeometry(m.spec.type, m.shooter.type, false, true), this.missileMat);
    mesh.castShadow = true;
    this.scene.add(mesh);
    // (its smoke starts at motor ignition: see missileSmoke)
    this.missileVis.set(m, { mesh, trail: null, smoking: false, lit: 0, seed: Math.random() });
  }

  /**
   * A burning motor's smoke (`k` how smoky it is now): a column of it along the nozzle's whole path.
   */
  private missileSmoke(m: Missile, mv: MissileVis, k: number): void {
    if (!mv.trail) mv.trail = this.trails.create(trailStyle(k, m.spec.seeker, MOTOR_SMOKE));
    mv.trail.add(_nozzle, this.time);
    mv.smoking = true;
  }

  private removeMissile(m: Missile): void {
    const v = this.missileVis.get(m);
    if (!v) return;
    this.scene.remove(v.mesh);
    if (v.trail) v.trail.emitting = false;
    this.missileVis.delete(m);
  }

  private onDecoy(d: Decoy): void {
    if (d.kind === 'flare') {
      const trail = this.trails.create({ width0: 0.35, width1: 3.8, life: 6.5, color: WHITE_SMOKE, alpha: 0.62, spacing: 3, fadeIn: 0.05 });
      this.decoyVis.set(d, { trail });
    } else {
      // chaff: a glittering cloud
      for (let i = 0; i < 24; i++) {
        this.smoke.spawn({
          x: d.pos.x,
          y: d.pos.y,
          z: d.pos.z,
          vx: d.vel.x * 0.3 + randGauss() * 8,
          vy: d.vel.y * 0.3 + randGauss() * 8,
          vz: d.vel.z * 0.3 + randGauss() * 8,
          life: rand(3, 5),
          size0: 0.8,
          size1: 4,
          c0: srgb(0.85, 0.86, 0.9),
          a0: 0.35,
          a1: 0,
          drag: 3,
          gravity: -0.5,
        });
      }
      this.decoyVis.set(d, { trail: null });
    }
  }

  private onHit(pos: THREE.Vector3, weapon: string): void {
    const n = weapon.startsWith('AIM') ? 0 : 4;
    for (let i = 0; i < n; i++) {
      this.fire.spawn({ x: pos.x, y: pos.y, z: pos.z, vx: randGauss() * 25, vy: randGauss() * 25, vz: randGauss() * 25, life: rand(0.2, 0.5), size0: 0.8, size1: 0.3, c0: FIRE_HOT, c1: FIRE_ORANGE, a0: 1, a1: 0, drag: 2 });
    }
    if (n) this.smoke.spawn({ x: pos.x, y: pos.y, z: pos.z, life: 1.5, size0: 1.5, size1: 5, c0: GREY_SMOKE, a0: 0.5, a1: 0 });
  }

  private onBulletImpact(pos: THREE.Vector3, water: boolean): void {
    if (Math.random() < 0.6) return;
    if (water) {
      for (let i = 0; i < 3; i++) this.smoke.spawn({ x: pos.x, y: 0.5, z: pos.z, vx: randGauss() * 2, vy: rand(8, 16), vz: randGauss() * 2, life: 1.4, size0: 1, size1: 4, c0: WHITE_SMOKE, a0: 0.7, a1: 0, gravity: -9.8, drag: 0.5 });
    } else {
      this.smoke.spawn({ x: pos.x, y: pos.y + 0.5, z: pos.z, vy: 3, life: 2.5, size0: 2, size1: 7, c0: DUST, a0: 0.6, a1: 0 });
    }
  }

  private onEject(a: Aircraft): void {
    const v = this.aircraftVis.get(a);
    this.eject.eject(a, v?.canopy ? v.canopy.geometry : null);
    if (v?.canopy) v.canopy.visible = false;
    for (const o of v?.hideInCockpit ?? []) o.visible = false;
  }

  explode(pos: THREE.Vector3, scale: number, kind: 'air' | 'ground' | 'water'): void {
    const s = scale;
    this.fire.spawn({ x: pos.x, y: pos.y, z: pos.z, life: 0.22, size0: 40 * s, size1: 70 * s, c0: FIRE_HOT, a0: 1, a1: 0 });
    for (let i = 0; i < 18 * s + 4; i++) {
      this.fire.spawn({
        x: pos.x, y: pos.y, z: pos.z,
        vx: randGauss() * 30 * s, vy: randGauss() * 30 * s + (kind === 'air' ? 0 : 15), vz: randGauss() * 30 * s,
        life: rand(0.6, 1.5), size0: rand(6, 12) * s, size1: rand(14, 28) * s,
        c0: FIRE_HOT, c1: FIRE_RED, a0: 0.95, a1: 0, drag: 2.5, gravity: 2,
      });
    }
    for (let i = 0; i < 14 * s + 3; i++) {
      this.smoke.spawn({
        x: pos.x + randGauss() * 5, y: pos.y + randGauss() * 5, z: pos.z + randGauss() * 5,
        vx: randGauss() * 12, vy: randGauss() * 8 + 4, vz: randGauss() * 12,
        life: rand(6, 12), size0: rand(8, 14) * s, size1: rand(35, 70) * s,
        c0: kind === 'water' ? WHITE_SMOKE : DARK_SMOKE, c1: GREY_SMOKE, a0: 0.75, a1: 0, drag: 1, gravity: 1.5,
      });
    }
    for (let i = 0; i < 16 * s; i++) {
      this.fire.spawn({
        x: pos.x, y: pos.y, z: pos.z,
        vx: randGauss() * 90, vy: randGauss() * 90 + 20, vz: randGauss() * 90,
        life: rand(0.8, 2.2), size0: 1.4, size1: 0.6, c0: FIRE_HOT, c1: FIRE_ORANGE, a0: 1, a1: 0, drag: 0.6, gravity: -9.8,
      });
    }
    if (kind === 'water') {
      for (let i = 0; i < 20; i++) {
        this.smoke.spawn({ x: pos.x + randGauss() * 6, y: 1, z: pos.z + randGauss() * 6, vx: randGauss() * 10, vy: rand(20, 60), vz: randGauss() * 10, life: rand(2, 4), size0: 4, size1: 16, c0: WHITE_SMOKE, a0: 0.8, a1: 0, gravity: -9.8, drag: 0.4 });
      }
    }
    this.lights.flash(pos, 2.5e4 * s, 10 * s, 1.1);
    this.onExplosion?.(pos, s);
  }

  /** A fire that burns on the ground for a while (a destroyed target, a wreck). */
  addFire(pos: THREE.Vector3, size: number, life: number): void {
    this.pushBurn({ pos: pos.clone(), t: 0, life, size });
  }

  /** Keep the number of fires burning bounded: a long furball leaves many wrecks. */
  private pushBurn(b: Burn): void {
    this.burns.push(b);
    if (this.burns.length > MAX_BURNS) {
      // the fire closest to burning out goes first
      let k = 0;
      for (let i = 1; i < this.burns.length; i++) if (this.burns[i].life - this.burns[i].t < this.burns[k].life - this.burns[k].t) k = i;
      this.burns.splice(k, 1);
    }
  }

  /** A gun muzzle flash (ground guns): the muzzle, and which way the barrel points. */
  muzzleFlash(pos: THREE.Vector3, dir: THREE.Vector3, size = 1): void {
    if (this.muzzles.length < 40) this.muzzles.push({ p: pos.clone(), dir: dir.clone(), size });
  }

  /** the lamps of a jet close by on its own skin, in the dark */
  private lamps(v: AirframeVisual, dist: number): void {
    if (!isNight() || dist > 400) return;
    v.lamps((p, reach, c) => this.skin.add(p, reach, c[0], c[1], c[2]));
  }

  /** the landing light: on once the gear is down */
  private landingLight(a: Aircraft, v: AirframeVisual): void {
    const on = a.alive ? Math.min(1, Math.max(0, (a.fm.gearPos - 0.9) * 10)) : 0;
    if (on <= 0) return;
    const p = new THREE.Vector3(), dir = new THREE.Vector3();
    if (v.landingLamp(p, dir)) this.beams.add({ who: a, player: a === this.playerAircraft, p, dir, on });
  }

  /** Dust thrown up around a ground blast. */
  dustRing(pos: THREE.Vector3, radius: number): void {
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const v = rand(20, 45) * Math.sqrt(radius / 20);
      this.smoke.spawn({ x: pos.x, y: pos.y + 1, z: pos.z, vx: Math.cos(a) * v, vy: rand(2, 10), vz: Math.sin(a) * v, life: rand(5, 9), size0: radius * 0.3, size1: radius * 1.4, c0: DUST, c1: GREY_SMOKE, a0: 0.55, a1: 0, drag: 1.4, gravity: 0.5 });
    }
  }

  private onDestroyed(a: Aircraft): void {
    const p = a.fm.pos;
    if (a.fm.crashed) return; // crash handler does the fireball
    if (a.ejected) return; // the jet flies on unmanned until it hits something
    this.explode(p, 1.3, 'air');
    this.death.airKill(p, a.fm.vel);
    this.eject.debris(a, new THREE.Color(a.spec.paint.top));
    const v = this.aircraftVis.get(a);
    if (v) darkenAirframe(v);
    // most crews get out of a stricken jet: a chute (or two) blossoms
    if (!a.isPlayer && !a.damage.pilotKilled && Math.random() < 0.65) {
      this.eject.eject(a, v?.canopy ? v.canopy.geometry : null);
      if (v?.canopy) v.canopy.visible = false;
    }
  }

  private onCrash(a: Aircraft, pos: THREE.Vector3, water: boolean): void {
    // the Jade sea: no instant blast, the jet goes into the water and down (updateSinking)
    if (water && a.fm.water) {
      const v = this.aircraftVis.get(a);
      // (a wreck: no heat haze or vapour; it stays visible while it sinks)
      if (v) v.wreck = true;
      this.sinking.set(a, 0);
      return;
    }
    const g = Math.max(0, terrainHeight(pos.x, pos.z));
    const p = new THREE.Vector3(pos.x, Math.max(pos.y, g + 1), pos.z);
    this.explode(p, 1.6, water ? 'water' : 'ground');
    this.death.impact(p, a.fm.vel, water);
    if (!water) this.pushBurn({ pos: p.clone(), t: 0, life: rand(60, 120), size: 1.4 });
    const v = this.aircraftVis.get(a);
    if (v) {
      v.root.visible = false;
      v.wreck = true;
    }
  }

  /** Jets going into the Jade sea: their splashes and craters, bubbles as they sink, and gone once sunk. */
  private updateSinking(dt: number, cam: THREE.Vector3): void {
    for (const [a, acc] of this.sinking) {
      const wi = a.fm.water;
      const v = this.aircraftVis.get(a);
      if (!wi || !v) {
        this.sinking.delete(a);
        continue;
      }
      while (wi.splashes.length) {
        const sp = wi.splashes.shift()!;
        const sea = seaHeight(sp.x, sp.z, 400, Math.hypot(sp.x - cam.x, sp.z - cam.z));
        const at = new THREE.Vector3(sp.x, sea, sp.z);
        const vel = new THREE.Vector3(wi.dirX * sp.speed, 0, wi.dirZ * sp.speed);
        if (sp.kind === 'plunge') {
          addImpact(sp.x, sp.z, sp.s);
          this.death.plunge(at, vel, sp.s, sea);
        } else {
          addImpact(sp.x, sp.z, sp.s * 0.45);
          this.death.skim(at, vel, sp.s, sea);
        }
      }
      // air streaming out of the wreck as it goes down
      let t = acc + dt;
      if (wi.submerged && wi.wreckVisible && t > 0.06) {
        t = 0;
        this.death.bubbles(a.fm.pos, a.spec.length * 0.25, wi.t < 1.5 ? 6 : 3);
      }
      this.sinking.set(a, t);
      v.root.visible = wi.wreckVisible;
      if (!wi.wreckVisible) this.sinking.delete(a);
    }
  }

  update(dt: number, camera: THREE.Camera): void {
    this.time += dt;
    const cam = camera.position;
    this.origin.set(Math.round(cam.x / 500) * 500, Math.round(cam.y / 500) * 500, Math.round(cam.z / 500) * 500);

    // aircraft visuals & per-aircraft effects
    const pc = camera as THREE.PerspectiveCamera;
    const tanHalf = Math.tan(((pc.fov ?? 70) * Math.PI) / 360) / Math.max(0.01, pc.zoom ?? 1);
    this.haze.length = 0;
    sampleVaporLight(this.scene, this.vaporLight, this.sim.sunDir);
    this.vaporLight.humidity = this.sim.humidity;
    this.lights.begin();
    this.beams.begin();
    this.flames.begin(cam);
    this.skin.begin(cam);
    for (const [a, v] of this.aircraftVis) {
      v.update(dt);
      if (v.root.visible && !v.wreck) {
        this.lamps(v, a.fm.pos.distanceTo(cam));
        this.landingLight(a, v);
      }
      if (!v.wreck && v.root.visible) v.hazeSources(this.haze);
      v.updateLod(v.root.position.distanceTo(cam), tanHalf);
      if (a.fm.crashed) {
        this.vapors.get(a)?.setHidden(true);
        continue;
      }
      this.aircraftEffects(a, v, dt);
      this.vapor(a, v, dt);
    }
    // the vortex threads, after every jet has laid its newest point this frame
    this.ropes.update(this.time, pc.position);

    // missiles

    for (const m of this.sim.missiles) {
      const mv = this.missileVis.get(m);
      if (!mv) continue;
      mv.mesh.position.copy(m.pos);
      const vl = m.vel.length();
      if (vl > 1) mv.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), m.vel.clone().divideScalar(vl));
      const sus = !m.boosting;
      const phase: MotorPhase = sus ? (m.spec.sustain?.ramjet ? 'ramjet' : 'sustain') : 'boost';
      const k = m.motorOn ? smokeDensity(m.spec.smoke, phase) : 0;
      // (the nozzle: the rear end of its model)
      const geo = mv.mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const back = vl > 1 ? m.vel.clone().multiplyScalar((0.03 - geo.boundingBox!.max.z) / vl) : new THREE.Vector3();
      _nozzle.copy(m.pos).add(back);
      if (m.motorOn) {
        // its flame, and the light of it on the jet that fired it, on the ground and in its own smoke
        const f = motorFlame(m.spec.smoke, m.spec.diameter, phase, mv.lit, m.pos.y);
        mv.lit += dt;
        _dir.copy(m.vel).multiplyScalar(vl > 1 ? -1 / vl : 0);
        const flick = 0.92 + 0.08 * Math.sin(this.time * 47 + m.spec.length * 9);
        this.flames.add('motor', _nozzle, _dir, f.len, f.r, f.heat, mv.seed, this.time * f.stream, f.clean);
        _at.copy(_nozzle).addScaledVector(_dir, f.len * 0.3);
        this.lights.add(_at.x, _at.y, _at.z, FIRE_COLOR.motor, f.power * flick, f.r * 1.5);
      }
      if (k > 0) this.missileSmoke(m, mv, k);
      else if (mv.smoking) {
        // burnout (or the ramjet takes over): the trail ends here and hangs on to fade
        if (mv.trail) mv.trail.emitting = false;
        mv.trail = null;
        mv.smoking = false;
      }
    }
    for (const [m] of this.missileVis) if (!m.alive) this.removeMissile(m);

    // decoys
    for (const d of this.sim.cms.decoys) {
      const dv = this.decoyVis.get(d);
      if (d.kind === 'flare') {
        const k = flareBurn(d.age, d.life, d.id), wind = flareWind(d.vel, _dir), far = d.pos.distanceToSquared(cam);
        this.flames.add('flare', d.pos, _dir, wind.len, wind.r, k, (d.id * 0.618) % 1, this.time * 2.6);
        this.lights.add(d.pos.x, d.pos.y, d.pos.z, FIRE_COLOR.flare, 18 * k, 0.5);
        // burning drops fall off it
        if (dt > 0 && far < 2.5e6 && Math.random() < dt * 26 * k) {
          this.fire.spawn({
            x: d.pos.x, y: d.pos.y, z: d.pos.z, vx: d.vel.x * 0.75 + randGauss() * 3.5, vy: d.vel.y * 0.75 + randGauss() * 3.5, vz: d.vel.z * 0.75 + randGauss() * 3.5,
            life: rand(0.25, 0.8), size0: rand(0.1, 0.2), size1: 0.05, c0: SPARK_HOT, c1: FIRE_ORANGE, a0: 1, a1: 0.3, drag: 2.4, gravity: -9.8,
          });
        }
        // (the lump tumbles as it burns, so its smoke is crinkled, not drawn with a ruler)
        const w = this.time * 17 + d.id * 2.4;
        _at.set(Math.sin(w) + 0.6 * Math.sin(w * 2.3), Math.cos(w * 1.2) + 0.6 * Math.sin(w * 1.9 + 1), Math.sin(w * 0.9 + 2)).multiplyScalar(0.17 * Math.min(1, d.age * 5));
        dv?.trail?.add(_at.add(d.pos), this.time);
      }
    }
    for (const [d, dv] of this.decoyVis) {
      if (d.age >= d.life || !this.sim.cms.decoys.includes(d)) {
        if (dv.trail) dv.trail.emitting = false;
        this.decoyVis.delete(d);
      }
    }

    // burning wrecks
    for (let i = this.burns.length - 1; i >= 0; i--) {
      const b = this.burns[i];
      b.t += dt;
      if (b.t > b.life) {
        this.burns.splice(i, 1);
        continue;
      }
      const k = 1 - b.t / b.life;
      const z = b.size;
      this.lights.add(b.pos.x, b.pos.y + 3 * z, b.pos.z, FIRE_COLOR.fuel, 45 * z * z * k * (0.85 + 0.15 * Math.sin(this.time * 13 + b.pos.x) * Math.sin(this.time * 7.7)), 3 * z);
      // far off (3 km+) the flames are a few pixels: fewer of them, the smoke column is what shows
      const far = b.pos.distanceToSquared(cam) > 9e6;
      if (Math.random() < (far ? 0.2 : 0.6)) this.fire.spawn({ x: b.pos.x + randGauss() * 3 * z, y: b.pos.y, z: b.pos.z + randGauss() * 3 * z, vy: rand(3, 8) * Math.sqrt(z), life: rand(0.5, 1.2), size0: (5 * k + 1) * z, size1: 3 * z, c0: FIRE_HOT, c1: FIRE_RED, a0: 0.9 * k, a1: 0 });
      if (Math.random() < 0.35) this.smoke.spawn({ x: b.pos.x + randGauss() * 3 * z, y: b.pos.y + 3 * z, z: b.pos.z + randGauss() * 3 * z, vx: 2, vy: rand(6, 12), vz: 1, life: rand(10, 18), size0: 6 * z, size1: 45 * z, c0: DARK_SMOKE, c1: GREY_SMOKE, a0: 0.6 * k + 0.1, a1: 0, drag: 0.2 });
    }

    if (this.sinking.size) this.updateSinking(dt, cam);
    this.death.update(dt, cam);
    this.eject.update(dt, this.time);
    this.updateTracers();
    this.smoke.update(dt, cam);
    this.fire.update(dt, cam);
    this.trails.update(this.time, cam);
    this.wakes.update(this.time, cam);

    for (const m of this.muzzles) {
      this.flames.add('gun', m.p, m.dir, 1.7 * m.size * rand(0.75, 1.2), 0.3 * m.size, rand(0.8, 1.1), Math.random(), 0);
      this.lights.add(m.p.x + m.dir.x, m.p.y + m.dir.y + 0.4, m.p.z + m.dir.z, FIRE_COLOR.gun, 5 * m.size, 0.6);
    }
    this.muzzles.length = 0;
    this.flames.finish();
    this.skin.finish();
    this.lights.finish(dt, cam, this.playerAircraft?.fm.pos ?? null);
    this.beams.finish(dt, cam, darkness());
  }

  /** the vapour on the wings and tail in a hard pull, the vortex threads, and the cone near Mach 1 (low, damp air) */
  private vapor(a: Aircraft, v: AirframeVisual, dt: number): void {
    // (Santa's sleigh flies on magic: no wings to wet; its own sparkle trail instead, see santaSleigh.ts)
    if (a.type === 'SLEIGH') return;
    const fm = a.fm;
    let vf = this.vapors.get(a);
    if (!vf) {
      // (the noise it is made of takes a moment to build: start it as a jet starts to pull)
      if (fm.nz > 1.7 || fm.mach > 0.85 || fm.alpha > 0.15) startVaporNoise();
      // (only made once a jet gets anywhere near: most never do)
      const near = fm.mach > 0.9 || fm.nz > VAPOR_PROFILES[a.type].g[0] || fm.alpha > 0.22;
      // (the barrier's cloud also shows high up, as a thinner veil, so the limit is the ceiling of where it forms)
      if (!near || fm.onGround || fm.pos.y > 14500) return;
      // (the vapour is fitted to the jet's own airframe, once per model: see prepareVaporFit in addAircraft)
      vf = new VaporFx(a, v, this.ropes, this.vaporQuality);
      this.vapors.set(a, vf);
      this.scene.add(vf.group);
    }
    vf.setHidden(!v.root.visible || v.wreck);
    vf.update(dt, this.vaporLight, this.time);
  }

  /** the jet lays no more of its contrail; what hangs in the sky lives on */
  private endContrail(a: Aircraft): void {
    const ct = this.contrails.get(a);
    if (!ct) return;
    ct.trail.emitting = false;
    this.contrails.delete(a);
  }

  /** each firing jet's firing time banked towards its next gun smoke puff (see gunSmokePuffs) */
  private gunSmokeAcc = new Map<Aircraft, number>();

  private aircraftEffects(a: Aircraft, v: AirframeVisual, dt: number): void {
    const fm = a.fm;
    const alt = fm.pos.y;
    const q = fm.quat;
    const tmp = new THREE.Vector3();
    // contrails at altitude
    // (only in the band where they really form: none in the thin air near space)
    const wantContrail = alt > 8200 && alt < 17000 && !fm.onGround;
    if (wantContrail && v.nozzles.length) {
      const n = v.nozzles[0].pos;
      let ct = this.contrails.get(a);
      if (!ct) this.contrails.set(a, (ct = { trail: this.wakes.create(Math.abs(n.x)), load: fm.nz }));
      // (the wing's load, without the shivers of the ride)
      ct.load += (fm.nz - ct.load) * Math.min(1, dt * 2.5);
      const speed = fm.vel.length();
      _right.set(1, 0, 0).applyQuaternion(q);
      _lift.crossVectors(_right, fm.vel).normalize().multiplyScalar(ct.load < 0 ? -1 : 1);
      if (ct.load < 0) _right.negate();
      tmp.set(0, n.y, n.z).applyQuaternion(q).add(fm.pos);
      // (it comes and goes at the edges of the band instead of being switched on)
      const air = smoothstep(8200, 9700, alt) * (1 - smoothstep(15200, 17000, alt));
      ct.trail.add(tmp, this.time, _right, _lift, wakePair(a.spec.span, a.spec.wingArea, fm.mass * 9.81 * Math.abs(ct.load), atmosphere(alt, _air).rho, speed), air);
    } else this.endContrail(a);

    // damage smoke / fire
    const burning = a.damage.fire > 0 || !a.alive;
    const hurt = a.damage.frac('engineL') < 0.6 || a.damage.frac('engineR') < 0.6 || a.damage.integrity < 0.55;
    // the afterburner's light on the tail, on the wingman and in the smoke it flies through
    const ab = fm.afterburner;
    if (ab > 0.05 && a.alive && v.nozzles.length) {
      const n = v.nozzles[0];
      tmp.set(0, n.pos.y, n.pos.z + 3.2).applyQuaternion(q).add(fm.pos);
      this.lights.add(tmp.x, tmp.y, tmp.z, v.bluePlume ? FIRE_COLOR.burnerBlue : FIRE_COLOR.burner, 3.6 * ab * v.nozzles.length * (0.95 + 0.05 * Math.sin(this.time * 61)), 1.2);
    }

    if (burning || hurt) {
      tmp.set(0, 0, a.spec.length * 0.45).applyQuaternion(q).add(fm.pos);
      if (burning) this.lights.add(tmp.x, tmp.y + 1.5, tmp.z, FIRE_COLOR.fuel, 28 * (0.8 + 0.2 * Math.sin(this.time * 17) * Math.sin(this.time * 9.3)), 2);
      if (burning && Math.random() < 0.9) {
        this.fire.spawn({ x: tmp.x, y: tmp.y, z: tmp.z, vx: fm.vel.x * 0.3, vy: fm.vel.y * 0.3, vz: fm.vel.z * 0.3, life: rand(0.25, 0.5), size0: 4, size1: 7, c0: FIRE_HOT, c1: FIRE_RED, a0: 1, a1: 0, drag: 3 });
      }
      if (Math.random() < 0.7) {
        this.smoke.spawn({ x: tmp.x, y: tmp.y, z: tmp.z, vx: fm.vel.x * 0.1, vy: fm.vel.y * 0.1, vz: fm.vel.z * 0.1, life: rand(5, 9), size0: 4, size1: 22, c0: burning ? DARK_SMOKE : GREY_SMOKE, c1: GREY_SMOKE, a0: 0.55, a1: 0, drag: 1 });
      }
    }

    // gun: muzzle flash
    if (a.gunFiring) {
      const g = a.spec.gun.port, cal = a.spec.gun.caliberMm / 20;
      const s = gunShot(this.time, a.spec.gun.rpm);

      tmp.set(g[0], g[1], g[2]).applyQuaternion(q).add(fm.pos);
      _dir.set(0, 0, -1).applyQuaternion(q);
      if (s.k > 0) {
        this.flames.add('gun', tmp, _dir, 1.7 * Math.sqrt(cal) * s.long, 0.3 * Math.sqrt(cal), s.k, s.seed, 0);
        // (the light stands a little off the skin, or it would only reach the rim of the port)
        const out = Math.sign(g[0]) * 0.45;
        tmp.set(g[0] + out, g[1] + (out ? 0.15 : 0.4), g[2] - 0.6 * cal).applyQuaternion(q).add(fm.pos);
        this.lights.add(tmp.x, tmp.y, tmp.z, FIRE_COLOR.gun, 1.2 * cal * s.k, 0.45);
      }
    }
    // gun: puffs of smoke from the gun port, one every GUN_SMOKE_INTERVAL of firing, each gone in GUN_SMOKE_LIFE
    if (a.gunFiring && a.alive && a.spec.gun.rounds > 0 && dt > 0) {
      const due = gunSmokePuffs(this.gunSmokeAcc.get(a) ?? GUN_SMOKE_INTERVAL, dt);
      this.gunSmokeAcc.set(a, due.acc);
      if (due.n > 0) {
        const g = a.spec.gun.port;
        const port = tmp.set(g[0], g[1], g[2]).applyQuaternion(q).add(fm.pos);
        for (let i = 0; i < due.n; i++) {
          // a puff: two or three overlapping blobs. GUESS (by eye): about 1.5 m across at the port, swelling to
          // about 5 m, faint (it is gas, not a cloud); they keep a little of the jet's speed and the air stops them
          const blobs = 2 + (Math.random() < 0.5 ? 1 : 0);
          for (let j = 0; j < blobs; j++) {
            this.smoke.spawn({
              x: port.x + randGauss() * 0.4,
              y: port.y + randGauss() * 0.4,
              z: port.z + randGauss() * 0.4,
              vx: fm.vel.x * 0.08 + randGauss() * 2,
              vy: fm.vel.y * 0.08 + rand(0.3, 1.5),
              vz: fm.vel.z * 0.08 + randGauss() * 2,
              life: GUN_SMOKE_LIFE * rand(0.85, 1),
              size0: rand(1.3, 1.8),
              size1: rand(4.5, 6),
              c0: GREY_SMOKE,
              c1: WHITE_SMOKE,
              a0: 0.28,
              a1: 0,
              drag: 1.6,
            });
          }
        }
      }
    } else this.gunSmokeAcc.delete(a);
    void dt;
  }

  private updateTracers(): void {
    const b = this.sim.bullets;
    let n = 0;
    const max = this.tracerStart.length / 3;
    for (let i = 0; i < b.count && n < max; i++) {
      if (!b.tracer[i]) continue;
      const x = b.px[i] - this.origin.x, y = b.py[i] - this.origin.y, z = b.pz[i] - this.origin.z;
      // the tail never reaches back past the muzzle (a fresh round's full tail
      // used to start behind the jet)
      const o = b.owner[i];
      const age = ROUND_LIFE - b.life[i];
      const sp = Math.hypot(b.vx[i], b.vy[i], b.vz[i]) || 1;
      const len = tracerTail(age, o ? o.spec.gun.muzzleVelocity : sp, sp);
      const burn = tracerBurn(b.life[i]);
      this.tracerEnd[n * 3] = x;
      this.tracerEnd[n * 3 + 1] = y;
      this.tracerEnd[n * 3 + 2] = z;
      this.tracerStart[n * 3] = x - b.vx[i] * len;
      this.tracerStart[n * 3 + 1] = y - b.vy[i] * len;
      this.tracerStart[n * 3 + 2] = z - b.vz[i] * len;
      const blue = b.owner[i]?.team === 'blue';
      this.tracerCol[n * 3] = burn;
      this.tracerCol[n * 3 + 1] = (blue ? 0.42 : 0.16) * burn;
      this.tracerCol[n * 3 + 2] = (blue ? 0.07 : 0.05) * burn;
      n++;
    }
    this.tracerGeo.instanceCount = n;
    this.tracerMesh.position.copy(this.origin);
    const at = this.tracerGeo.attributes;
    (at.iStart as THREE.InstancedBufferAttribute).needsUpdate = true;
    (at.iEnd as THREE.InstancedBufferAttribute).needsUpdate = true;
    (at.iColor as THREE.InstancedBufferAttribute).needsUpdate = true;
  }
}

function darkenAirframe(v: AirframeVisual): void {
  // one scorched copy per distinct material (many meshes share each one)
  const done = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  v.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material instanceof THREE.MeshStandardMaterial) {
      let mat = done.get(m.material);
      if (!mat) {
        mat = cloneMaterial(m.material);
        mat.color.multiplyScalar(0.35);
        done.set(m.material, mat);
      }
      m.material = mat;
    }
  });
}
