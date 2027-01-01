// The game shell: owns the renderer, world, simulation, cameras, input,
// audio and HUD; runs the fixed-step loop and translates the player's
// inputs into flight controls and weapon actions.

import { activeMap } from '../world/islands';
import { RenderInterp } from './interp';
import { WeaponSelect, MISSILES, isIrMissile, launchCall, isBomb, weaponShort } from '../weapons/weaponSpecs';
import { BombComputer } from '../weapons/bombing';
import { predictBomb } from '../weapons/bomb';
import * as THREE from 'three';
import { GameRenderer, CameraLook } from '../render/renderer';
import { sunShadowBias } from '../render/shadowSide';
import { World, WORLD_QUALITY } from '../world/world';
import { Sim } from './sim';
import { TeamPicture } from './teamPicture';
import { CombatRenderer } from '../render/combatRenderer';
import { CameraRig } from '../render/cameraRig';
import { XrayView } from '../aircraft/models/xray';
import { Input, withGamepad } from '../core/input';
import { GameSettings, saveSettings } from '../core/settings';
import { audio, OtherJetSound, MissileSound } from '../audio/audio';
import { Aircraft } from '../aircraft/aircraft';
import { MissionConfig } from './mission';
import { GameMode, ModeHost, MissionResult, MsgKind, Briefing } from './modes/mode';
import { StrikeMode } from './modes/strike';
import { ReconMode } from './modes/recon';
import { CampaignMode } from './modes/campaign';
import { CAMPAIGN } from './campaign';
import type { Weather } from '../world/weather';
import { humidityOf } from '../render/vaporLight';

/** how finely the vapour on the wings is ray-marched for a graphics quality */
function vaporTier(q: string): 'low' | 'medium' | 'high' {
  return q === 'low' ? 'low' : q === 'medium' ? 'medium' : 'high';
}
import { GroundRenderer } from '../render/groundRenderer';
import { FreeFlightMode } from './modes/freeFlight';
import { WavesMode } from './modes/waves';
import { DuelMode } from './modes/duel';
import { TutorialMode } from './modes/tutorial';
import { TeamBattleMode } from './modes/team';
import { RankedMode } from './modes/ranked';
import { FreeForAllMode } from './modes/ffa';
import { OnlineMode } from './modes/online';
import type { NetLink } from '../net/link';
import { hostile, resetRules, RULES } from './rules';
import { ZoneWall } from '../render/zoneWall';
import { Spectator } from './spectator';
import type { SpectatorUi } from '../ui/spectatorUi';
import { PHYSICS_DT, DEG, FT, KT } from '../core/constants';
import { SleighWarp, WarpWorld, WARP_MAX_SPEED, WARP_IMPACT_SPEED } from '../aircraft/sleighWarp';
import { createWarpFx, WarpFx } from '../aircraft/models/warpFx';
import { groundSurface } from '../world/ground';
import { clamp, damp } from '../core/math';
import { noseAim } from '../ai/noseAim';
import { emptyVision } from '../render/vision';
import type { Hud } from '../ui/hud/hud';
import { CockpitView } from '../render/cockpitView';
import { seeThroughOn } from '../render/dasView';
import { Avionics } from '../avionics/avionics';
import { gradeLanding, setMissionObjective } from '../avionics/nav';
import type { TouchControls } from '../ui/touchControls';
import type { ReplayUi } from '../ui/replayUi';
import { ReplayRecorder, ReplayPlayer } from './replay';
import { SortieRecorder, LogbookData, MissionOutcome, loadLogbook, saveLogbook, commitSortie, medalName } from './logbook';
import { FLAP_BLOWUP_KTS } from '../aircraft/flightModel';
import { NM } from '../core/constants';
import { prewarmAirframesGently, setHeroDetail } from '../aircraft/models';
import { randomizeWind, wind } from '../core/weather';
import { AutoFly, topSpeedKts } from './autoFly';
import type { AutoFlyPanel, AutoFlyChoice } from '../ui/autoFlyPanel';
import { aarKind, type Tanker } from './tanker';
import type { Steerpoint } from '../avionics/nav';
import { enemyTypesFor, AIRCRAFT_TYPES, getSpec, AircraftType } from '../aircraft/specs';
import { CARRIERS, carrierOf, clearCatapults, nearestCarrier, updateCarriers } from '../world/carriers';
import { armCarriers } from './navy';
import { NIGHT } from '../render/night';
import { UNDERWATER } from '../render/underwaterPass';
import { warpPostParams } from '../render/warpPass';
import { SpotterMode } from './modes/spotter';
import { SpotterUi } from '../ui/spotterUi';

const _rel = new THREE.Vector3();
const _camInv = new THREE.Quaternion();

/** settling: the flight drawn behind the loading screen, held, until its frames run smoothly */
export type GameState = 'menu' | 'loading' | 'settling' | 'playing' | 'paused' | 'map' | 'results' | 'replay' | 'briefing';

const GUN_WEAPONS = new Set(['M61', 'BK-27', 'GSh-30', '30M791', 'GUN']);

/** Let the page draw a frame (and the music go on) before going on with a long job. */
function breathe(): Promise<void> {
  return new Promise((resolve) => {
    // (a hidden tab gets no animation frames: the timeout carries on regardless)
    const t = setTimeout(resolve, 50);
    requestAnimationFrame(() => {
      clearTimeout(t);
      setTimeout(resolve, 0);
    });
  });
}

export class Game implements ModeHost {
  readonly renderer: GameRenderer;
  readonly world: World;
  sim!: Sim;
  picture = new TeamPicture();
  combat!: CombatRenderer;
  /** the x-ray of the player's jet (the ` key) */
  readonly xray = new XrayView();
  ground: GroundRenderer | null = null;
  readonly cam: CameraRig;
  readonly input: Input;
  readonly cockpitView = new CockpitView();
  /** the player's avionics (displays, navigation) */
  avionics: Avionics | null = null;
  /** free mouse cursor in the cockpit for clicking displays */
  cockpitCursor = false;
  private touchdownsSeen = 0;
  /** career record and the sortie being flown */
  logbook: LogbookData = loadLogbook();
  sortie: SortieRecorder | null = null;
  /** on-screen controls (phones / tablets), created by the app shell */
  touch: TouchControls | null = null;
  /** track recording of the current mission and the replay viewer */
  recorder: ReplayRecorder | null = null;
  replay: ReplayPlayer | null = null;
  replayUi: ReplayUi | null = null;
  private lastResult: MissionResult | null = null;
  hud!: Hud;
  mode: GameMode | null = null;
  player: Aircraft | null = null;
  config!: MissionConfig;
  state: GameState = 'menu';
  private accumulator = 0;
  private readonly interp = new RenderInterp();
  private lastT = 0;
  private sunCheckAt = 0;
  /** the F-35A's see-through view (DAS on the helmet): on by default, the key turns it off and on */
  dasOn = true;
  private running = false;
  /** mouse-aim direction (world) */
  readonly aimDir = new THREE.Vector3(0, 0, -1);
  /** the mouse-aim point's own up: level the right way up, upside down once the aim has gone over the top (no limit) */
  readonly aimUp = new THREE.Vector3(0, 1, 0);
  throttleCmd = 0.85;
  /** Santa's sleigh's warp jump (free flight only) */
  readonly sleighWarp = new SleighWarp();
  private warpFx: WarpFx | null = null;
  /** the ground and sea the warp can run into */
  private readonly warpWorld: WarpWorld = {
    heightAt: (x, z) => groundSurface(x, z).h,
  };
  private throttleHoldAtMil = 0;
  /** the throttle when SHIFT went down (the nonstop warp puts it back: SHIFT is SPEED + too) */
  private throttleBeforeShift = 0;
  gOverride = false;
  /** heartbeats already played (G-LOC) */
  private heardBeats = 0;
  speedbrake = false;
  gearDown = false;
  /** the flap lever (F); the gear lever moves it too, so flaps still come down with the gear */
  flapsDown = false;
  /** Auto-Fly (U): flies to a chosen destination at a chosen speed and altitude */
  readonly autoFly = new AutoFly();
  /** bombing computer: ground target designation and the release cue */
  readonly bombComputer = new BombComputer();
  autoFlyPanel: AutoFlyPanel | null = null;
  /** team battle: watch other jets (or a free camera) after being shot down */
  readonly spectator = new Spectator();
  spectatorUi: SpectatorUi | null = null;
  private deadTime = 0;
  get autopilot(): boolean {
    return this.autoFly.engaged;
  }
  set autopilot(on: boolean) {
    if (!on) this.autoFly.disengage();
  }
  private ejectHold = 0;
  rearmTimer = -1;
  private prevRwr: string | null = null;
  /** last frame's own radar lock and master caution (their calls sound when they come on) */
  private prevOwnLock = false;
  private prevCaution = false;
  private lastWarn = '';
  private deathHandled = false;
  timeScale = 1;
  /** free-for-all battle-zone boundary */
  private zoneWall: ZoneWall;
  onStateChange: ((s: GameState) => void) | null = null;
  /** multiplayer: the connected server, handed over before startMission('online') */
  pendingNet: NetLink | null = null;
  /** multiplayer: the connection dropped (the mission has already ended) */
  onNetLost: ((reason: string) => void) | null = null;
  onResults: ((r: MissionResult) => void) | null = null;
  onMenuFrame: ((dt: number) => void) | null = null;
  onAfterFrame: ((dt: number) => void) | null = null;
  private frameCount = 0;
  fps = 60;
  private fpsAcc = 0;
  private fpsFrames = 0;

  constructor(
    container: HTMLElement,
    public settings: GameSettings,
  ) {
    this.renderer = new GameRenderer(container);
    this.world = new World(this.renderer.scene);
    // thunder from storm lightning (the audio delays it by the distance)
    this.world.onThunder = (d) => audio.explosion(d, 12);
    this.cam = new CameraRig(this.renderer.camera);
    this.zoneWall = new ZoneWall(this.renderer.scene);
    this.input = new Input(this.renderer.canvas, { ...settings.input, bindings: withGamepad(settings.input.bindings) });
    audio.levels = { ...settings.audio };
  }

  get scene(): THREE.Scene {
    return this.renderer.scene;
  }

  setState(s: GameState): void {
    this.state = s;
    if (s !== 'playing') this.autoFlyPanel?.hide();
    this.input.enabled = s === 'playing';
    // (a flight on hold is silenced; the menus are not: the jet's sounds are stopped there anyway,
    // and the space missions, which run over the menus, are heard)
    audio.setPaused(s !== 'playing' && s !== 'menu');
    if (s !== 'playing') this.input.exitPointerLock();
    this.onStateChange?.(s);
  }

  applySettings(): void {
    const s = this.settings;
    const g = s.graphics;
    this.renderer.applySettings(g);
    setHeroDetail(g.quality);
    // (the combat renderer is built per mission: applySettings also runs at boot, before it exists)
    if (this.combat) this.combat.vaporQuality = vaporTier(g.quality);
    this.cam.fovBase = g.fov;
    this.cam.followRoll = s.gameplay.cameraRoll;
    if (this.world.ready) {
      const w = this.world;
      this.renderer.shadowLight = w.env.sun;
      w.env.sun.shadow.bias = sunShadowBias(this.renderer.renderer.capabilities.reversedDepthBuffer);
      w.setQuality(WORLD_QUALITY[g.quality]);
      w.clouds.setQuality(g.cloudQuality);
      w.clouds.shadowStrength = g.cloudShadows ? 1 : 0;
      w.clouds.setScattering(g.lightScattering);
      w.env.scattering = g.lightScattering;
      w.env.sun.castShadow = g.shadows !== 'off';
      w.env.setShadowExtent(g.shadows === 'ultra' ? 90 : g.shadows === 'low' ? 50 : 70);
      w.lightBaker.setEnabled(g.terrainLighting);
      this.renderer.applySettings({});
    }
    this.input.settings = { ...s.input, bindings: withGamepad(s.input.bindings) };
    this.input.rebuildMap();
    audio.levels = { ...s.audio };
    audio.applyLevels();
    if (this.sim) this.sim.autoCm = s.gameplay.autoCountermeasures;
    saveSettings(s);
  }

  // ---------------------------------------------------------------------
  // Mission lifecycle
  // ---------------------------------------------------------------------

  /** called once the theater has been generated (the first launch) */
  onWorldBuilt: (() => void) | null = null;

  /**
   * Generate the theater: the height grid, the digital map and the render
   * objects. The menu never needs it, so this waits for the first launch.
   */
  private worldBuild: Promise<void> | null = null;
  private worldProgress: ((f: number, label: string) => void) | null = null;
  ensureWorld(onProgress: (f: number, label: string) => void): Promise<void> {
    if (this.world.ready) return Promise.resolve();
    // (one build at a time: a second caller, say a mission started while the
    // loading screen was still building it, waits for the same one)
    this.worldProgress = onProgress;
    return (this.worldBuild ??= this.buildWorld((f, l) => this.worldProgress?.(f, l)));
  }

  private async buildWorld(onProgress: (f: number, label: string) => void): Promise<void> {
    const t0 = performance.now();
    const name = `GENERATING ${activeMap.name} (${activeMap.sizeNm} × ${activeMap.sizeNm} NM)`;
    await this.world.buildGrid((f) => onProgress(f * 0.72, name));
    await this.world.buildShore((f) => onProgress(0.72 + f * 0.08, 'MAPPING THE REEFS AND SHALLOWS'));
    await this.world.buildMapData((f) => onProgress(0.8 + f * 0.15, 'BUILDING THE DIGITAL MAP'));
    onProgress(0.97, 'BUILDING WORLD');
    await breathe();
    await this.world.initGently(breathe);
    this.applySettings();
    this.onWorldBuilt?.();
    await breathe();
    console.info(`theater ready in ${Math.round(performance.now() - t0)} ms${this.world.pool.usingFallback ? ' (main-thread fallback)' : ''}`);
  }

  /**
   * The built theater made ready for a flight at the menu's time of day: its sky reflections
   * (rebuilt at LAUNCH only if the time or the weather changed). Called behind the launcher.
   */
  prepareTheater(): void {
    if (!this.world.ready) return;
    this.world.env.setTimeOfDay(this.settings.gameplay.timeOfDay);
    this.world.env.buildEnvMap(this.renderer.renderer);
    this.world.bakeLighting(this.renderer.renderer);
  }

  async startMission(cfg: MissionConfig, progress: (f: number, label: string) => void): Promise<void> {
    let onProgress = progress;
    // a campaign mission sets its own time of day
    if (cfg.mode === 'campaign') cfg = { ...cfg, timeOfDay: CAMPAIGN[Math.max(0, Math.min(CAMPAIGN.length - 1, cfg.campaignMission ?? 0))].time };
    // the game's own copy: a mode that fixes its rules (ranked plays ALL WEAPONS with
    // MIXED wingmen) must not rewrite the menu's settings for the next duel or team battle
    this.config = { ...cfg };
    this.briefing = null;
    setMissionObjective(null);
    this.setState('loading');
    // (every heavy step below lets the page breathe after it: the loading screen keeps drawing and the
    // music keeps playing, where doing it all in one go froze the screen and the sound for seconds)
    await breathe();
    if (!this.world.ready) {
      await this.ensureWorld((f, l) => progress(f * 0.6, l));
      onProgress = (f, l) => progress(0.6 + f * 0.4, l);
    }
    this.setXray(false);
    if (this.combat) this.combat.dispose();
    this.ground?.dispose();
    this.ground = null;
    this.sim = new Sim(this.world.grid);
    this.sim.autoCm = this.settings.gameplay.autoCountermeasures;
    // the carriers start their loops again (every catapult free)
    clearCatapults();
    updateCarriers(0);
    this.picture = new TeamPicture();
    this.combat = new CombatRenderer(this.renderer.scene, this.sim);
    this.combat.vaporQuality = vaporTier(this.settings.graphics.quality);
    this.ground = new GroundRenderer(this.renderer.scene, this.sim, this.combat);
    this.combat.onExplosion = (pos, size) => {
      const d = pos.distanceTo(this.renderer.camera.position);
      audio.explosion(d, size, this.relToCamera(pos));
      if (d < 1500) this.cam.addShake(Math.min(1.2, (size * 400) / Math.max(d, 50)));
    };
    await breathe();
    this.world.env.setTimeOfDay(cfg.timeOfDay);
    this.world.env.buildEnvMap(this.renderer.renderer);
    await breathe();
    this.world.bakeLighting(this.renderer.renderer);
    await breathe();
    this.sim.sunDir.copy(this.world.env.sunDir);
    // (heat seekers go for the sun, not for the moon: to them it is below the horizon)
    if (cfg.timeOfDay === 'night') this.sim.sunDir.set(0, -1, 0);
    this.sim.humidity = humidityOf(this.world.weather.kind);
    this.hookEvents();
    this.player = null;
    this.deathHandled = false;
    this.rearmTimer = -1;
    this.autopilot = false;
    this.gOverride = false;
    this.speedbrake = false;
    // build the airframes this mission can spawn before the first frame
    const pre = [new Aircraft(cfg.aircraft, 'blue', 'PRE')];
    if (cfg.mode === 'online') for (const t of AIRCRAFT_TYPES) pre.push(new Aircraft(t, 'red', 'PRE'));
    else if (cfg.mode !== 'free' && cfg.mode !== 'spotter') for (const t of enemyTypesFor(cfg.aircraft)) pre.push(new Aircraft(t, 'red', 'PRE'));
    if (cfg.mode === 'team' || cfg.mode === 'ranked' || cfg.mode === 'recon' || cfg.mode === 'campaign') for (const t of enemyTypesFor(cfg.aircraft)) pre.push(new Aircraft(t, 'blue', 'PRE'));
    if (cfg.mode === 'ffa') pre.push(new Aircraft(cfg.aircraft, 'red', 'PRE'));
    // (the airshow builds each act's jet as it rolls out of the hangar, not every jet up front)
    await prewarmAirframesGently(pre, breathe);
    this.stopSpectating();
    resetRules();
    this.timeScale = 1;
    if (cfg.mode === 'online' && !this.pendingNet) throw new Error('not connected to a server');
    this.mode =
      cfg.mode === 'online'
        ? this.makeOnline(this.pendingNet!)
        : cfg.mode === 'free'
        ? new FreeFlightMode(this)
        : cfg.mode === 'waves'
          ? new WavesMode(this)
          : cfg.mode === 'team'
            ? new TeamBattleMode(this)
            : cfg.mode === 'ranked'
            ? new RankedMode(this)
            : cfg.mode === 'ffa'
              ? new FreeForAllMode(this)
              : cfg.mode === 'tutorial'
                ? new TutorialMode(this)
                : cfg.mode === 'strike'
                    ? new StrikeMode(this)
                    : cfg.mode === 'recon'
                      ? new ReconMode(this)
                      : cfg.mode === 'campaign'
                        ? new CampaignMode(this)
                        : cfg.mode === 'spotter'
                          ? new SpotterMode(this)
                          : new DuelMode(this);
    randomizeWind();
    // every sortie starts with the goggles stowed (left on from a night flight they would
    // wash a daylight one out in green)
    NIGHT.nvg = false;
    this.mode.start();
    await breathe();
    this.spotterUi?.dispose();
    this.spotterUi = null;
    if (this.mode instanceof SpotterMode) {
      this.mode.attach(this.renderer.renderer.domElement);
      this.spotterUi = new SpotterUi(document.body, this.mode, () => this.endMission());
    }
    armCarriers(this.sim, cfg.difficulty);
    this.message(`WIND ${String(Math.round(wind.fromDeg)).padStart(3, '0')}° / ${Math.round(wind.surfaceKts)} KT${wind.turbulence > 1.1 ? ' — MODERATE TURBULENCE LOW LEVEL' : ''}`, 'info', 8);
    this.recorder = new ReplayRecorder(this.sim, cfg.mode.toUpperCase());
    this.syncPlayerControls();
    this.hud.reset(this);
    onProgress(0.2, 'GENERATING TERRAIN');
    const p = this.player!;
    this.cam.setMode(this.settings.input.mouseMode === 'mouseaim' ? 'chase' : 'chase');
    this.aimDir.copy(p.fm.fwd);
    this.cam.update(0.016, p, this.eyeWorld());
    await this.world.prewarm(p.fm.pos.clone(), this.renderer.camera, 12000);
    // the Dune Sea's ruins, cities and wrecks: every model built now (after LAUNCH they were built one a
    // frame, ~170 of them, and the first seconds of the flight stuttered)
    onProgress(0.9, 'RAISING THE RUINS');
    await this.world.desertProps?.buildGently(p.fm.pos, breathe);
    // build the 3D cockpit now so the first switch to it doesn't hitch
    const pv = this.combat.aircraftVis.get(p);
    const pit = pv && !pv.noCockpit ? pv.getCockpit() : null;
    // compile every shader the opening scene (and the cockpit) needs while the loading
    // screen is up, in parallel where the browser can. On a slow graphics driver this
    // can take several seconds: the loading screen waits for it (up to 25 s), rather than
    // going live and freezing the first seconds of the flight while it finishes.
    onProgress(0.98, 'PREPARING SHADERS');
    const r = this.renderer;
    // (what a kill draws is compiled with the scene, just ahead of the camera, and taken away again)
    const samples = this.combat.effectSamples();
    const ahead = r.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(40).add(r.camera.position);
    for (const s of samples) {
      s.position.copy(ahead);
      r.scene.add(s);
    }
    try {
      // first as seen from the cockpit (its lights, screens and the inside of the jet make shaders of
      // their own), then from outside with every screen effect: everything the first frames draw
      await this.compileFromCockpit(pit).catch(() => undefined);
      await Promise.all([
        r.compileFor(r.scene, r.scene, r.camera, 25000),
        pit ? r.compileFor(pit.root, this.cockpitView.scene, this.cockpitView.camera, 25000) : null,
        r.compilePasses(25000),
      ]).catch(() => undefined);
    } finally {
      for (const s of samples) r.scene.remove(s);
    }
    // a browser without background shader compiling finishes each shader the first time it is asked
    // about it: ask about them here, a few at a time with a frame in between, not all on the first frame
    await this.finishShaders(breathe);
    // the opening view's models go up to the graphics card a few at a time, a frame each (all at once,
    // on the first frame, held the page for seconds)
    await this.uploadGently(breathe);
    try {
      this.warmView();
    } catch (e) {
      // (only ever a head start: the flight goes on without it)
      console.warn('warm-up', e);
    }
    // the flight drawn for real behind the loading screen, the jet held, until the frames run smoothly
    // (at least 4 s): whatever the first frames still have to do (the driver finishing its work, the
    // terrain and trees streaming in round the jet) happens out of sight instead of as a freeze
    onProgress(0.99, 'FINAL CHECKS');
    await this.settle();
    onProgress(1, 'READY');
    this.goLive();
    this.lastT = performance.now();
    this.accumulator = 0;
  }

  /** Hold the flight behind the loading screen for at least `minMs`, until 30 frames in a row are smooth (at most `maxMs`). */
  private async settle(minMs = 4000, maxMs = 15000): Promise<void> {
    this.setState('settling');
    const t0 = performance.now();
    let last = t0, smooth = 0;
    while (true) {
      await new Promise<void>((r) => {
        const t = setTimeout(r, 100);
        requestAnimationFrame(() => {
          clearTimeout(t);
          r();
        });
      });
      const now = performance.now();
      smooth = now - last < 40 ? smooth + 1 : 0;
      last = now;
      if ((now - t0 >= minMs && smooth >= 30) || now - t0 >= maxMs) break;
    }
  }

  private makeOnline(net: NetLink): OnlineMode {
    this.pendingNet = null;
    const m = new OnlineMode(this, net);
    m.onLost = (reason) => {
      this.endMission();
      this.onNetLost?.(reason);
    };
    return m;
  }

  /** In a multiplayer match the world keeps going while the pause menu or map is up. */
  get online(): boolean {
    return this.mode instanceof OnlineMode;
  }

  /** the menu hangar, lent to the airshow for its roll-out between acts */
  rollStage: { prepare(t: AircraftType): void; render(t: number, dt: number, w: number, h: number): THREE.Vector3 | null; end(): void } | null = null;

  /** the airshow camera's exposure: n frames of the moment, averaged (see ModeHost) */
  private exposeCanvas: HTMLCanvasElement | null = null;
  exposeFrames(n: number, step: (i: number) => void, look: CameraLook): HTMLCanvasElement | null {
    const R = this.renderer;
    const src = R.canvas;
    const c = (this.exposeCanvas ??= document.createElement('canvas'));
    if (c.width !== src.width || c.height !== src.height) {
      c.width = src.width;
      c.height = src.height;
    }
    const g = c.getContext('2d');
    if (!g) return null;
    const cam = R.camera;
    R.setCameraLook(look);
    try {
      for (let i = 0; i < n; i++) {
        step(i);
        this.combat.update(0, cam);
        R.render();
        // (a running average: each frame weighs the same in the end)
        g.globalAlpha = 1 / (i + 1);
        g.drawImage(src, 0, 0);
      }
    } finally {
      step(-1);
      this.combat.update(0, cam);
      g.globalAlpha = 1;
    }
    return c;
  }
  /** the airshow's screen (while the spotter mode runs) */
  spotterUi: SpotterUi | null = null;

  /**
   * The x-ray on or off: the jet turns see-through with its insides in colour, and that is all (the camera and
   * the HUD stay exactly as they are, in any view).
   */
  setXray(on: boolean): void {
    const p = this.player;
    if (on) {
      const vis = p && this.combat ? this.combat.aircraftVis.get(p) : undefined;
      // (Santa's sleigh has no engines or tanks to see inside)
      if (!p || !p.alive || !vis || this.state !== 'playing' || p.type === 'SLEIGH') return;
      this.xray.enable(vis, p.spec);
    } else this.xray.disable();
  }

  /** every frame: the x-ray follows the jet's changes (stores after a rearm), and goes off if the jet is lost */
  private syncXray(): void {
    if (!this.xray.on) return;
    const p = this.player;
    const vis = p ? this.combat.aircraftVis.get(p) : undefined;
    if (!p || !p.alive || vis !== this.xray.visual) {
      this.setXray(false);
      return;
    }
    this.xray.update();
  }

  /**
   * The aim's up from its direction: the level "up" for that direction, on the same side as before (so after the
   * aim passes straight up or down it stays upside down, and never flips); held as it was while the aim points
   * straight up or down.
   */
  private syncAimUp(): void {
    const d = this.aimDir, u = this.aimUp;
    const h = Math.hypot(d.x, d.z);
    if (h > 1e-3) {
      const up = new THREE.Vector3(0, 1, 0).addScaledVector(d, -d.y).normalize();
      if (up.dot(u) < 0) up.negate();
      u.copy(up);
    } else u.addScaledVector(d, -u.dot(d)).normalize();
  }

  endMission(): void {
    this.setXray(false);
    if (this.player && !(this.mode instanceof SpotterMode)) this.finishSortie(this.player.alive ? (this.player.fm.onGround ? 'LANDED' : 'RTB') : 'LOST');
    this.spotterUi?.dispose();
    this.spotterUi = null;
    this.mode?.dispose();
    this.mode = null;
    if (this.sim) {
      for (const a of [...this.sim.aircraft]) this.sim.remove(a);
      this.sim.missiles.length = 0;
      this.sim.bombs.length = 0;
      this.sim.ground.length = 0;
      this.sim.defenses.length = 0;
      this.sim.bullets.clear();
      this.sim.cms.clear();
      this.sim.events.clear();
    }
    this.combat?.clearEffects();
    this.ground?.dispose();
    this.ground = null;
    this.player = null;
    this.stopSpectating();
    this.recorder?.stop();
    this.recorder = null;
    this.renderer.setOverlay(null, null);
    this.cockpitView.setSeeThrough(null);
    this.cockpitView.attach(null);
    this.avionics?.dispose();
    this.avionics = null;
    this.cockpitCursor = false;
    audio.silenceContinuous();
    this.briefing = null;
    this.setState('menu');
  }

  private hookEvents(): void {
    const ev = this.sim.events;
    ev.on('launch', (e) => {
      const d = this.player ? e.missile.pos.distanceTo(this.player.fm.pos) : 1e6;
      audio.missileLaunch(e.shooter === this.player, d, this.relToCamera(e.missile.pos));
      if (e.shooter === this.player) {
        // NATO brevity (FOX 3 / FOX 2) for the Western jets, "Пуск!" for the Su-35S
        const call = launchCall(e.missile.spec.type);
        this.hud.feed(`${e.shooter.callsign}: ${call.feed}${e.target ? ' → ' + e.target.callsign : ''}`, 'blue');
      }
    });
    ev.on('destroyed', (e) => {
      const v = e.victim;
      const k = e.killer;
      this.hud.feed(k ? `${k.groundLabel ? k.callsign : `${k.callsign} [${k.spec.shortName}]`} >> ${e.weapon} >> ${v.callsign} [${v.spec.shortName}]` : `${v.callsign} [${v.spec.shortName}] — ${e.cause}`, RULES.ffa ? (k === this.player ? 'blue' : 'red') : v.team === 'red' ? 'blue' : 'red');
      if (k && k === this.player && v !== this.player) {
        if (hostile(k, v)) {
          this.message(`SPLASH! ${v.spec.shortName} DESTROYED (${e.weapon})`, 'good', 4);
          this.voice('Splash one');
        } else this.message(`FRIENDLY FIRE: YOU SHOT DOWN ${v.callsign} [${v.spec.shortName}] (${e.weapon})`, 'warn', 6);
      }
      if (v === this.player) this.playerKilledBy(k, e.cause);
    });
    ev.on('hit', (e) => {
      if (e.victim === this.player) {
        audio.hitThud();
        this.cam.addShake(0.5);
        this.hud.damageFlash();
      } else if (e.shooter === this.player && GUN_WEAPONS.has(e.weapon)) {
        // hit markers are for gun hits (missile hits read 'AIM-..' or 'R-..')
        this.hud.hitMarker();
      }
    });
    ev.on('gloc', (e) => {
      if (e.aircraft === this.player) this.message('G-LOC — PILOT UNCONSCIOUS', 'bad', 10);
    });
    ev.on('decoy', (d) => {
      if (d.owner === this.player) audio.countermeasure();
    });
    ev.on('lockLost', (e) => {
      if (e.owner === this.player) {
        this.message(`LOCK LOST (${String(e.reason).toUpperCase()})`, 'warn', 2.5);
        if (this.avionics) this.avionics.lastLockLoss = { reason: String(e.reason), time: this.sim.time };
      }
    });
    ev.on('pitbull', (m) => {
      if (m.shooter === this.player) this.hud.feed(`${m.spec.short} PITBULL`, 'blue');
    });
    ev.on('missileLost', (e) => {
      if (e.missile.shooter === this.player) this.message(`${e.missile.spec.short} DEFEATED: ${e.reason}`, 'warn', 3);
      else if (e.missile.target === this.player) this.message(`MISSILE DEFEATED (${e.reason})`, 'good', 3);
    });
  }

  // --- ModeHost ---------------------------------------------------------

  createPlayer(): Aircraft {
    if (this.player) this.finishSortie(this.player.alive ? 'RECALLED' : 'LOST');
    const cfg = this.config;
    const p = new Aircraft(cfg.aircraft, 'blue', 'VIPER 1-1', cfg.loadoutId);
    p.isPlayer = true;
    this.player = p;
    this.deathHandled = false;
    // an air-launched rocket ship drops with its engine off: the pilot lights it
    this.throttleCmd = p.spec.airLaunch ? 0 : 0.85;
    this.sleighWarp.reset();
    this.gOverride = false;
    this.aimDir.set(0, 0, -1);
    this.combat.playerAircraft = p;
    this.avionics?.dispose();
    this.avionics = new Avionics(this, p);
    this.cockpitView.setSeeThrough(null);
    this.cockpitView.attach(null);
    this.touchdownsSeen = 0;
    this.sortie = new SortieRecorder(p, cfg.mode, this.sim);
    return p;
  }

  cameraMode(): string {
    return this.cam.mode;
  }

  throttle(): number {
    return this.throttleCmd;
  }

  message(text: string, kind: MsgKind = 'info', seconds = 5): void {
    this.hud?.message(text, kind, seconds);
  }

  order(title: string, body: string, seconds = 10): void {
    this.hud?.order(title, body, seconds);
  }

  showResults(r: MissionResult): void {
    const outcome: MissionOutcome = {};
    if (this.mode instanceof WavesMode) {
      outcome.wave = this.mode.wave;
      // only the waves flown count (from the start wave picked in the menu, not wave 1):
      // starting on wave 10 and clearing it is not "all ten waves"
      outcome.wavesCleared = Math.max(0, (this.mode.phase === 'victory' ? 10 : this.mode.wave - 1) - (this.mode.firstWave - 1));
    } else if (this.mode instanceof TeamBattleMode) {
      outcome.team = { won: this.mode.score.blue > this.mode.score.red, drawn: this.mode.score.blue === this.mode.score.red, roundsWon: this.mode.score.blue, roundsLost: this.mode.score.red };
    } else if (this.mode instanceof FreeForAllMode) {
      const me = this.mode.entries.find((e) => e.a.isPlayer);
      outcome.ffa = { place: this.mode.playerPlace || 12, of: this.mode.entries.length, bounties: me?.bounties ?? 0 };
    } else if (this.mode instanceof DuelMode) {
      outcome.duel = {
        difficulty: this.config.difficulty,
        outcome: r.title === 'VICTORY' ? 'win' : r.title === 'MUTUAL KILL' ? 'draw' : 'loss',
      };
    }
    const s = this.sortie;
    const earned = this.finishSortie(r.title, outcome);
    if (s) r.debrief = { sortie: s, earned };
    if (this.recorder && this.recorder.duration > 3 && !r.buttons.some((b) => b.action === 'replay')) {
      r.buttons.splice(Math.max(0, r.buttons.length - 1), 0, { label: 'WATCH REPLAY', action: 'replay' });
    }
    this.lastResult = r;
    this.setState('results');
    this.onResults?.(r);
  }

  // ---------------------------------------------------------------------
  // Track replay
  // ---------------------------------------------------------------------

  private startReplay(): void {
    if (!this.recorder) return;
    this.recorder.stop();
    this.combat.setVisible(false);
    this.replay = new ReplayPlayer(this.recorder.data, this.renderer.scene, this.world.grid);
    this.replayUi?.open(this.replay);
    this.cam.setMode('chase');
    this.cam.resetLook();
    this.cam.aimDir = null;
    this.renderer.setOverlay(null, null);
    this.setState('replay');
  }

  exitReplay(): void {
    this.replay?.dispose();
    this.replay = null;
    this.replayUi?.close();
    this.combat.setVisible(true);
    this.setState('results');
    if (this.lastResult) this.onResults?.(this.lastResult);
  }

  private replayFrame(dt: number): void {
    const rp = this.replay!;
    const ui = this.replayUi;
    rp.update(dt, this.renderer.camera);
    ui?.update();
    const focus = ui?.focus ?? rp.playerPuppet;
    if (focus) {
      const mode = ui?.camMode ?? 'chase';
      this.cam.target = ui?.target ?? null;
      if (this.cam.mode !== mode && !(mode === 'target' && !this.cam.target)) this.cam.setMode(mode);
      this.cam.aimDir = null;
      this.cam.update(dt, focus, null);
      this.renderer.camera.updateMatrixWorld();
      this.world.update(dt, this.renderer.camera, focus.fm.pos);
      this.renderer.updateDroplets(dt, this.world.precip.rainOnCamera, this.world.precip.camSpeed);
    }
    this.renderer.setVision(emptyVision());
    this.renderer.setHaze([]);
    this.renderer.render();
    this.onAfterFrame?.(dt);
  }

  /** Close the current sortie and fold it into the logbook (once). */
  finishSortie(result: string, outcome: MissionOutcome = {}): string[] {
    const s = this.sortie;
    if (!s || s.ended) return [];
    s.end(result);
    const earned = commitSortie(this.logbook, s, outcome);
    saveLogbook(this.logbook);
    if (earned.length) this.message(`DECORATION EARNED: ${earned.map(medalName).join(', ')}`, 'good', 8);
    return earned;
  }

  refreshStores(a: Aircraft): void {
    this.combat.refreshStores(a);
  }

  /** Free-for-all storm hurting the player: shake, red flash, crackle. */
  stormHit(exposure: number): void {
    this.cam.addShake(0.25 + exposure * 0.6);
    this.hud?.damageFlash();
    audio.hitThud();
  }

  playerKilledBy(killer: Aircraft | null, cause: string): void {
    if (this.deathHandled) return;
    this.deathHandled = true;
    this.hud.shotDown(killer ? killer.callsign : null, cause);
    this.cam.setMode('death');
  }

  /** A mode respawned the player (a new team-battle round). */
  onPlayerRespawn(): void {
    this.stopSpectating();
    this.syncPlayerControls();
    this.cam.setMode('chase');
    this.cam.resetLook();
    this.cam.deathFocus = null;
    this.hud?.reset(this);
    if (this.player) this.aimDir.copy(this.player.fm.fwd);
  }

  private startSpectating(): void {
    if (!this.mode || this.mode.roster().length === 0) return;
    this.spectator.start(this.mode.roster(), RULES.ffa ? 'red' : 'blue');
    this.cam.setMode('chase');
    this.cam.resetLook();
    this.cam.chaseDist = 1.4;
    this.hud?.setSpectating(true);
    this.spectatorUi?.show(true);
    this.message(this.online ? 'SPECTATING — [TAB] NEXT PILOT · [F] FREE CAMERA' : RULES.ffa ? 'YOU ARE OUT — SPECTATING TO THE END · [T] FAST-FORWARD' : 'YOU ARE DOWN — SPECTATING UNTIL THE ROUND ENDS', 'info', 4);
  }

  stopSpectating(): void {
    this.spectator.stop();
    this.timeScale = 1;
    this.deadTime = 0;
    this.spectatorUi?.show(false);
    this.hud?.setSpectating(false);
  }

  /** What the spectator bar needs. */
  spectatorView() {
    return {
      roster: () => this.mode?.roster() ?? [],
      kills: (a: Aircraft) => (this.mode instanceof FreeForAllMode || this.mode instanceof OnlineMode ? this.mode.killsOf(a) : a.kills),
      fastForward: () => this.timeScale > 1,
      watching: () => this.spectator.target,
      isFree: () => this.spectator.free,
      watch: (a: Aircraft) => {
        this.spectator.watch(a);
        this.cam.resetLook();
      },
      cycle: (dir: 1 | -1) => this.spectator.cycle(this.mode?.roster() ?? [], dir),
      toggleFree: () => {
        if (this.spectator.free) this.spectator.free = false;
        else this.spectator.enterFree(this.renderer.camera);
      },
    };
  }

  voice(text: string, key = text, cooldown = 6): void {
    audio.voice(text, key, cooldown);
  }

  /** Match the throttle / gear commands to however the player was spawned. */
  syncPlayerControls(): void {
    const p = this.player;
    if (!p) return;
    this.throttleCmd = p.fm.onGround ? 0 : Math.max(0.85, p.controls.throttle);
    this.gearDown = this.flapsDown = p.fm.onGround;
    this.speedbrake = false;
    this.gOverride = false;
    this.autopilot = false;
    this.aimDir.copy(p.fm.fwd);
  }

  /** the campaign's NEXT MISSION button (the app shell loads it) */
  onNextMission: ((cfg: MissionConfig) => void) | null = null;
  /** the player's own weather while a mission has made the night pitch black */
  private savedWeather: Weather | null = null;

  setDark(on: boolean): void {
    if (on) {
      if (!this.savedWeather) this.savedWeather = { ...this.world.weather };
      this.world.setWeather({ ...this.world.weather, dark: true });
    } else if (this.savedWeather) {
      this.world.setWeather(this.savedWeather);
      this.savedWeather = null;
    } else return;
    if (this.world.ready) this.world.env.buildEnvMap(this.renderer.renderer);
  }

  handleResult(action: string): void {
    if (action === 'next' && this.mode instanceof CampaignMode) {
      const cfg = { ...this.config, campaignMission: this.mode.idx + 1 };
      this.endMission();
      this.onNextMission?.(cfg);
      return;
    }
    if (action === 'replay') {
      this.startReplay();
      return;
    }
    if (action === 'menu') {
      this.endMission();
      return;
    }
    this.mode?.handle(action as never);
    this.recorder?.stop();
    this.recorder = new ReplayRecorder(this.sim, this.config.mode.toUpperCase());
    if (this.player) {
      this.syncPlayerControls();
      this.cam.setMode('chase');
      this.hud.reset(this);
    }
    this.goLive();
  }

  /** a mode's briefing waiting for the player's OKAY (the sim holds until then) */
  briefing: Briefing | null = null;

  brief(b: Briefing): void {
    this.briefing = b;
    if (this.state === 'playing') this.setState('briefing');
  }

  private goLive(): void {
    this.setState(this.briefing ? 'briefing' : 'playing');
  }

  /** OKAY on the briefing box: the mission starts. */
  /** A decision briefing: the player picked choice `i`. */
  chooseBriefing(i: number): void {
    if (this.state !== 'briefing') return;
    const c = this.briefing?.choices?.[i];
    if (!c) return;
    this.briefing = null;
    this.lastT = performance.now();
    this.accumulator = 0;
    this.setState('playing');
    c.pick();
  }

  acceptBriefing(): void {
    if (this.state !== 'briefing') return;
    if (this.briefing?.choices?.length) return;
    const b = this.briefing;
    this.briefing = null;
    this.lastT = performance.now();
    this.accumulator = 0;
    this.setState('playing');
    b?.onOk?.();
  }

  // ---------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------

  /** what the browser's animation frames deliver (Hz), measured */
  rafHz = 60;
  /** who runs the frames: the browser's animation frames, or the game's own timer when they can't keep up with the chosen rate */
  loopDriver: 'raf' | 'timer' = 'raf';
  private rafTimes: number[] = [];
  private lastRender = 0;
  private timerDue = 0;
  private timerArmed = false;
  private pacer: MessageChannel | null = null;

  startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.lastT = performance.now();
    this.lastRender = this.lastT;
    const loop = (t: number) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      this.noteRaf(t);
      if (this.loopDriver === 'raf') this.tick(t);
    };
    requestAnimationFrame(loop);
  }

  /** the chosen frame rate (frames per second), or 0 for the display's own */
  private get wantHz(): number {
    const f = this.settings.graphics.frameRate;
    return f === 'display' || !f ? 0 : f;
  }

  /** measure the animation-frame cadence and pick the loop's driver */
  private noteRaf(t: number): void {
    const r = this.rafTimes;
    r.push(t);
    if (r.length > 40) r.shift();
    if (r.length >= 12) {
      const iv: number[] = [];
      for (let i = 1; i < r.length; i++) iv.push(r[i] - r[i - 1]);
      iv.sort((a, b) => a - b);
      const med = iv[iv.length >> 1];
      if (med > 1) this.rafHz = 1000 / med;
    }
    const want = this.wantHz;
    // the game's own timer only when the browser's frames fall well short of the
    // chosen rate (an embedded page held at 60 Hz); back to animation frames
    // once they deliver it, with some slack so it never flaps
    const timer = want > 0 && r.length >= 12 && (this.loopDriver === 'timer' ? want > this.rafHz * 1.03 : want > this.rafHz * 1.12);
    if (timer && this.loopDriver !== 'timer') {
      this.loopDriver = 'timer';
      this.timerDue = performance.now();
      this.armTimer(0);
    } else if (!timer && this.loopDriver !== 'raf') this.loopDriver = 'raf';
  }

  /** one frame at time t (ms), honouring a cap below the display rate */
  private tick(t: number): void {
    const want = this.wantHz;
    if (this.loopDriver === 'raf' && want > 0 && want < this.rafHz * 0.97) {
      // capped under the display rate: draw only when a frame's worth has passed
      if (t - this.lastRender < 1000 / want - 500 / this.rafHz) return;
    }
    const dt = Math.min(0.1, (t - this.lastT) / 1000);
    this.lastT = t;
    this.lastRender = t;
    this.frame(dt);
  }

  /** the timer driver: frames on the game's own clock at the chosen rate */
  private armTimer(ms: number): void {
    if (this.timerArmed) return;
    this.timerArmed = true;
    if (ms >= 2) setTimeout(this.timerStep, Math.floor(ms) - 1);
    else {
      // the last fraction of a millisecond: a message round-trip, not a 4 ms timer clamp
      if (!this.pacer) {
        this.pacer = new MessageChannel();
        this.pacer.port1.onmessage = this.timerStep;
      }
      this.pacer.port2.postMessage(0);
    }
  }

  private timerStep = (): void => {
    this.timerArmed = false;
    if (!this.running || this.loopDriver !== 'timer') return;
    const want = this.wantHz;
    if (want <= 0) {
      this.loopDriver = 'raf';
      return;
    }
    const interval = 1000 / want;
    const now = performance.now();
    if (document.hidden) {
      // nothing to show: idle, and start fresh when the page is back
      this.timerDue = now + 250;
      this.armTimer(250);
      return;
    }
    if (now >= this.timerDue - 0.2) {
      this.tick(now);
      this.timerDue += interval;
      // after a stall, don't try to catch up: resume the cadence from now
      if (this.timerDue < now - interval) this.timerDue = now + interval;
    }
    this.armTimer(this.timerDue - performance.now());
  };

  private frame(dt: number): void {
    this.interp.restore();
    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc > 0.5) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }
    this.frameCount++;
    // (no fade to black unless a jet of ours is going into the Jade sea: set below)
    UNDERWATER.fade = 0;
    if (this.state === 'menu' || this.state === 'loading') {
      // (the airshow camera's look and depth of field stay with the airshow)
      this.renderer.setCameraLook(null);
      this.renderer.setDof(null);
      this.onMenuFrame?.(dt);
      this.input.endFrame();
      return;
    }
    if (this.state === 'replay' && this.replay) {
      this.replayFrame(dt);
      this.input.endFrame();
      return;
    }
    const playing = this.state === 'playing';
    this.input.update(dt);
    if (playing) this.handleInput(dt);
    else if (this.input.pressed('pause') && this.state === 'map') this.setState('playing');

    const simOn = playing || (this.online && (this.state === 'paused' || this.state === 'map'));
    if (simOn && this.player) {
      const simDt = dt * this.timeScale;
      this.accumulator += simDt;
      let steps = 0;
      const spotting = this.mode instanceof SpotterMode;
      while (this.accumulator >= PHYSICS_DT && steps < 30) {
        if (!spotting) this.controlPlayer(PHYSICS_DT);
        this.picture.update(PHYSICS_DT, this.sim);
        this.interp.beforeStep(this.sim);
        this.sim.step(PHYSICS_DT);
        this.stepWarp(PHYSICS_DT);
        this.recorder?.update();
        this.accumulator -= PHYSICS_DT;
        steps++;
      }
      if (steps >= 30) this.accumulator = 0;
      this.sortie?.update(steps * PHYSICS_DT);
      // the mission runs on simulated time: it speeds up with fast-forward
      // (the free-for-all zone used to ignore it)
      this.mode?.update(steps * PHYSICS_DT);
      if (!spotting) {
        this.updateRearm(dt);
        this.updateCarrierCalls();
        this.updateWarnings(dt);
      }
    }

    // night-vision goggles: the round tube view only from the cockpit
    NIGHT.tube = this.cam.mode === 'cockpit';
    // high-refresh displays: draw everything part-way to the next physics step
    if (this.player) {
      this.interp.apply(this.sim, this.accumulator / PHYSICS_DT);
      // (the tanker is not a sim body: drawn the same way, or the jet on its boom judders)
      this.tanker?.drawAt(this.accumulator / PHYSICS_DT);
    }
    const p = this.player;
    // the Jade sea: the view fades to black as the jet goes down, and comes back up above the water
    // (also behind the results screen, which stops the sim)
    const sunk = p?.fm.water;
    if (sunk && !simOn && this.state === 'results') sunk.advanceView(dt);
    UNDERWATER.fade = sunk && !p.ejected ? sunk.fade : 0;
    // the airshow: the spotter's camera on the crowd line
    if (p && this.mode instanceof SpotterMode) {
      this.spotterFrame(dt, simOn, this.mode);
      if (simOn) this.mode.stepTransition(dt);
      // (between acts: the hangar and the jet rolling out of it, instead of the airfield)
      if (this.mode.inHangar && this.rollStage) {
        const sz = this.renderer.size;
        this.rollStage.render(this.mode.rollT, dt, sz.w, sz.h);
      } else {
        this.renderer.render();
        this.mode.afterRender(this.renderer.renderer.domElement, this.renderer.camera);
      }
      this.interp.restore();
      this.onAfterFrame?.(dt);
      this.input.endFrame();
      return;
    }
    this.renderer.setCameraLook(null);
    this.renderer.setDof(null);
    // team battle: once shot down, spectate after a few seconds
    if (p && simOn && !p.alive && this.mode && !this.mode.over && this.mode.roster().length > 0) {
      this.deadTime += dt;
      if (!this.spectator.active && this.deadTime > 3.5) this.startSpectating();
    }
    if (p && this.spectator.active) {
      this.spectatorFrame(dt, simOn);
      this.renderer.render();
      this.interp.restore();
      this.onAfterFrame?.(dt);
      this.input.endFrame();
      return;
    }
    if (p) {
      // camera
      this.cam.aimDir = this.settings.input.mouseMode === 'mouseaim' && p.alive ? this.aimDir : null;
      this.syncAimUp();
      this.cam.aimUp = this.aimUp;
      this.cam.target = p.lockedTarget ?? p.seekerTarget ?? null;
      this.cam.deathFocus = p.ejected ? this.combat.eject.playerChute : this.seaFocus(p);
      this.cam.dive = p.ejected ? null : p.fm.water;
      const vis = this.combat.aircraftVis.get(p);
      const inCockpit = this.cam.mode === 'cockpit' && !!vis;
      vis?.setCockpitView(inCockpit);
      this.cam.autoCenter = p.alive;
      this.cam.fovKick = this.warpFovKick();
      this.cam.update(dt, p, this.eyeWorld());
      this.updateWarpFx(simOn ? dt : 0);
      // refresh the view matrices now: the HUD projects through this camera
      // before the frame is rendered, and a stale matrix lags a whole frame
      this.renderer.camera.updateMatrixWorld();
      this.updateCockpit(inCockpit);
      this.avionics?.update(dt, inCockpit);
      this.world.update(dt, this.renderer.camera, p.fm.pos);
      this.renderer.updateDroplets(dt, this.world.precip.rainOnCamera, this.world.precip.camSpeed);
      this.zoneWall.update(dt);
      this.combat.update(simOn ? dt : 0, this.renderer.camera);
      this.syncXray();
      this.ground?.update(simOn ? dt : 0, this.renderer.camera);
      this.renderer.setHaze(this.combat.haze);
      this.renderer.setSpeed(this.cam.mode === 'cockpit' || this.cam.mode === 'chase' ? p.fm.vel.length() : 0);
      // pilot vision (with the G limiter on G-LOC cannot happen: blur instead)
      p.pilot.limiter = !this.gOverride;
      this.renderer.setVision(p.alive || !p.fm.crashed ? p.pilot.vision : emptyVision());
      audio.setBlackedOut(p.alive && p.pilot.unconscious);
      if (p.pilot.beatCount !== this.heardBeats) {
        this.heardBeats = p.pilot.beatCount;
        if (p.alive && p.pilot.unconscious) audio.heartbeat(p.pilot.lastBeatStrong);
      }
      this.bombComputer.update(p, this.sim, dt);
      this.hud.update(dt, this);
      this.touch?.sync(this.throttleCmd);
      this.watchBarrier(p);
      this.updateAudio(p);
    }
    this.renderer.render();
    this.interp.restore();
    this.onAfterFrame?.(dt);
    this.input.endFrame();
  }

  /** Camera, world and the spotter's screen at the airshow. */
  private spotterFrame(dt: number, playing: boolean, m: SpotterMode): void {
    const cam = this.renderer.camera;
    this.renderer.setOverlay(null, null);
    // the light, for the camera's meter and white balance
    const env = this.world.env;
    m.light.tod = env.tod;
    m.light.gloom = env.weather.gloom;
    m.light.dark = NIGHT.dark;
    m.sunDir.copy(env.sunDir);
    const pv = this.player ? this.combat.aircraftVis.get(this.player) : undefined;
    pv?.setCockpitView(false);
    m.frameCamera(cam, dt, playing);
    // the viewfinder shows what the camera will take: its exposure, colour, noise, focus
    this.renderer.setCameraLook(m.pro.look());
    this.renderer.setDof(m.dofLens(this.renderer.renderSize.h));
    this.world.update(dt, cam, m.eye);
    this.renderer.updateDroplets(dt, this.world.precip.rainOnCamera, this.world.precip.camSpeed);
    this.combat.update(playing ? dt : 0, cam);
    this.ground?.update(playing ? dt : 0, cam);
    this.renderer.setHaze(this.combat.haze);
    this.renderer.setSpeed(0);
    this.renderer.setVision(emptyVision());
    const sz = this.renderer.size;
    // (the viewfinder hides under the pause menu)
    this.spotterUi?.show(this.state === 'playing');
    this.spotterUi?.update(dt, cam, sz.w, sz.h);
    if (playing) m.sound(cam);
    else audio.silenceContinuous();
  }

  /** Camera, world and HUD while spectating (the player's jet is down). */
  private spectatorFrame(dt: number, playing: boolean): void {
    const sp = this.spectator;
    const cam = this.renderer.camera;
    const roster = this.mode?.roster() ?? [];
    sp.maintain(dt, roster);
    const pv = this.player ? this.combat.aircraftVis.get(this.player) : undefined;
    pv?.setCockpitView(false);
    this.renderer.setOverlay(null, null);
    let focus: THREE.Vector3;
    if (sp.free || !sp.target) {
      if (!sp.free) sp.enterFree(cam);
      const inp = this.input;
      const look = inp.mouseHeld(2) || inp.mouseHeld(0) || inp.pointerLocked;
      sp.updateFree(dt, inp, cam, look ? inp.mouseDX : 0, look ? inp.mouseDY : 0);
      cam.fov = this.cam.fovBase;
      cam.updateProjectionMatrix();
      focus = cam.position;
    } else {
      if (this.cam.mode !== 'chase') this.cam.setMode('chase');
      this.cam.aimDir = null;
      this.cam.target = null;
      this.cam.deathFocus = null;
      this.cam.update(dt, sp.target, null);
      focus = sp.target.fm.pos;
    }
    cam.updateMatrixWorld();
    this.world.update(dt, cam, focus);
    this.renderer.updateDroplets(dt, this.world.precip.rainOnCamera, this.world.precip.camSpeed);
    this.zoneWall.update(dt);
    this.combat.update(playing ? dt : 0, cam);
    this.ground?.update(playing ? dt : 0, cam);
    this.renderer.setHaze(this.combat.haze);
    this.renderer.setVision(emptyVision());
    this.hud.update(dt, this);
    this.spectatorUi?.update();
    audio.silenceContinuous();
  }

  /**
   * Draw the opening view once behind the loading screen, with every screen effect
   * on, then once from the cockpit with its displays lit. Compiling a shader is not
   * the whole job: the driver finishes it on the first real draw, so the flight's
   * first frame used to freeze for seconds, and so did the first look from the
   * cockpit (its screens' textures make shaders of their own).
   */
  private warmView(): void {
    const p = this.player;
    if (!p) return;
    const R = this.renderer;
    const cam = R.camera;
    const update = () => {
      cam.updateMatrixWorld();
      this.world.update(0, cam, p.fm.pos);
      this.combat.update(0, cam);
      this.ground?.update(0, cam);
    };
    const vis = this.combat.aircraftVis.get(p);
    const mode = this.cam.mode;
    const prev = this.cam.prevMode;
    try {
      if (vis && this.avionics && mode !== 'cockpit') {
        this.cam.setMode('cockpit');
        vis.setCockpitView(true);
        this.cam.update(0.016, p, this.eyeWorld());
        update();
        this.updateCockpit(true);
        this.avionics.update(0, true);
        R.render();
      }
    } finally {
      if (this.cam.mode !== mode) {
        vis?.setCockpitView(false);
        this.cam.setMode(mode);
        this.updateCockpit(false);
      }
      this.cam.prevMode = prev;
    }
    this.cam.update(0.016, p, this.eyeWorld());
    update();
    // and what a kill draws (wreck, ejection seat, chute, blast), just ahead of the camera
    const ahead = cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(40).add(cam.position);
    const samples = this.combat.effectSamples();
    for (const s of samples) {
      s.position.copy(ahead);
      R.scene.add(s);
    }
    try {
      R.render(true);
    } finally {
      for (const s of samples) R.scene.remove(s);
    }
  }

  /** Wait for every shader made so far to finish linking, ~30 ms of waiting at a time with a frame between. */
  private async finishShaders(breathe: () => Promise<void>): Promise<void> {
    const r = this.renderer.renderer;
    const gl = r.getContext();
    let t = performance.now();
    for (const p of r.info.programs ?? []) {
      const prog = (p as unknown as { program?: WebGLProgram }).program;
      if (!prog) continue;
      gl.getProgramParameter(prog, gl.LINK_STATUS);
      if (performance.now() - t > 30) {
        await breathe();
        t = performance.now();
      }
    }
  }

  /** Put the view in the cockpit (as warmView does), compile what it draws in the background, and put it back. */
  private async compileFromCockpit(pit: { root: THREE.Object3D } | null | undefined): Promise<void> {
    const p = this.player;
    const vis = p ? this.combat.aircraftVis.get(p) : undefined;
    if (!p || !vis || !this.avionics || !pit || this.cam.mode === 'cockpit') return;
    const R = this.renderer;
    const mode = this.cam.mode;
    const prev = this.cam.prevMode;
    try {
      this.cam.setMode('cockpit');
      vis.setCockpitView(true);
      this.cam.update(0.016, p, this.eyeWorld());
      R.camera.updateMatrixWorld();
      this.world.update(0, R.camera, p.fm.pos);
      this.combat.update(0, R.camera);
      this.updateCockpit(true);
      this.avionics.update(0, true);
      await Promise.all([
        R.compileFor(R.scene, R.scene, R.camera, 25000),
        R.compileFor(pit.root, this.cockpitView.scene, this.cockpitView.camera, 25000),
        // the F-35A's see-through view: its mask, and the jet's outside model drawn in the cockpit's light
        this.cockpitView.seeThrough ? R.compileFor(this.cockpitView.scene, this.cockpitView.scene, this.cockpitView.camera, 25000) : null,
      ]);
    } finally {
      vis.setCockpitView(false);
      this.cam.setMode(mode);
      this.updateCockpit(false);
      this.cam.prevMode = prev;
      this.cam.update(0.016, p, this.eyeWorld());
    }
  }

  /**
   * Draw the opening view's meshes a batch at a time into a 1-pixel corner of the scene buffer, a
   * frame per batch, so each one's geometry is sent to the graphics card then, in small pieces,
   * instead of all of it on the first frame. Only meshes the camera can see (what that first frame
   * draws), and the 3D cockpit's.
   */
  private async uploadGently(breathe: () => Promise<void>): Promise<void> {
    const p = this.player;
    if (!p) return;
    const R = this.renderer;
    const gl = R.renderer;
    const cam = R.camera;
    this.cam.update(0.016, p, this.eyeWorld());
    cam.updateMatrixWorld();
    this.world.update(0, cam, p.fm.pos);
    this.combat.update(0, cam);
    this.ground?.update(0, cam);
    const passes: [THREE.Scene, THREE.Camera][] = [[R.scene, cam]];
    const pv2 = this.combat.aircraftVis.get(p);
    const pit = pv2 && !pv2.noCockpit ? pv2.getCockpit() : null;
    if (pit) passes.push([this.cockpitView.scene, this.cockpitView.camera]);
    const target = R.sceneTarget;
    // about this much vertex data a frame (bytes)
    const BUDGET = 8e6;
    const frustum = new THREE.Frustum();
    const sphere = new THREE.Sphere();
    for (const [scene, camera] of passes) {
      scene.updateMatrixWorld();
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const meshes: THREE.Mesh[] = [];
      scene.traverseVisible((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry?.attributes.position) return;
        if (m.frustumCulled) {
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          sphere.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld);
          if (!frustum.intersectsSphere(sphere)) return;
        }
        meshes.push(m);
      });
      const bytes = (m: THREE.Mesh) => {
        let b = m.geometry.index ? m.geometry.index.array.byteLength : 0;
        for (const a of Object.values(m.geometry.attributes)) b += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
        return b;
      };
      // the meshes hidden for a batch, and put back after it
      const all = new Set(meshes);
      let i = 0;
      while (i < meshes.length) {
        const batch = new Set<THREE.Mesh>();
        let sum = 0;
        while (i < meshes.length && (batch.size === 0 || sum + bytes(meshes[i]) < BUDGET)) {
          sum += bytes(meshes[i]);
          batch.add(meshes[i++]);
        }
        const hidden: THREE.Object3D[] = [];
        for (const m of all) if (!batch.has(m)) {
          m.visible = false;
          hidden.push(m);
        }
        const prevTarget = gl.getRenderTarget();
        const vp = new THREE.Vector4();
        gl.getViewport(vp);
        try {
          gl.setRenderTarget(target);
          gl.setViewport(0, 0, 1, 1);
          gl.render(scene, camera);
        } catch (e) {
          console.warn('upload', e);
        } finally {
          gl.setViewport(vp);
          gl.setRenderTarget(prevTarget);
          for (const h of hidden) h.visible = true;
        }
        await breathe();
      }
    }
  }

  /** Build / attach the 3D cockpit and keep its pass in sync with the world camera. */
  private updateCockpit(inCockpit: boolean): void {
    const p = this.player;
    const vis = p ? this.combat.aircraftVis.get(p) : undefined;
    if (p) {
      // helmet line of sight when looking off-boresight in the cockpit
      const cam = this.renderer.camera;
      const look = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
      p.headLos = inCockpit && p.alive && look.dot(p.fm.fwd) < Math.cos(4 * DEG) ? look : null;
    }
    // (Santa's sleigh has no cockpit interior: the view is from its open seat)
    if (!p || !vis || !inCockpit || !this.avionics || vis.noCockpit) {
      this.cockpitView.setSeeThrough(null);
      this.renderer.setOverlay(null, null);
      return;
    }
    const ck = vis.getCockpit();
    if (this.cockpitView.active !== ck) {
      this.cockpitView.attach(ck);
      const ds = this.avionics.bind(ck.layout.displays.map((d) => d.def));
      ck.setScreenTextures(ds.map((d) => d.texture));
    }
    const blink = Math.floor(performance.now() / 350) % 2 === 0;
    const d = p.damage;
    const fm = p.fm;
    const plan = this.avionics.nav.fuelPlan(p);
    const caution = p.alive && (d.fire > 0 || fm.engineOut.some((e) => e) || d.leak > 0 || d.hydraulics < 0.7 || plan.belowBingo || fm.overG > 0.2);
    ck.update({
      pitch: p.controls.pitch,
      roll: p.controls.roll,
      yaw: p.controls.yaw,
      throttle: this.throttleCmd,
      gearPos: fm.gearPos,
      gearHandleDown: this.gearDown,
      lock: p.alive && !!p.lockedTarget,
      shoot: p.alive && this.shootCue(),
      masterCaution: caution,
      fireL: d.fire > 0 && d.fireComponent === 'engineL',
      fireR: d.fire > 0 && (d.fireComponent === 'engineR' || (d.fireComponent !== 'engineL' && d.fireComponent !== null)),
      blink,
    });
    // is the sun in clear view (not behind a mountain)? checked a few times a second
    const now = performance.now();
    if (now - this.sunCheckAt > 250) {
      this.sunCheckAt = now;
      const sd = this.world.env.sunDir;
      const e = this.renderer.camera.position;
      this.cockpitView.sunVisible = sd.y > -0.05 && this.sim.grid.lineOfSight(e.x, e.y, e.z, e.x + sd.x * 30000, e.y + sd.y * 30000, e.z + sd.z * 30000) ? 1 : 0;
    }
    this.cam.head.strength = this.settings.gameplay.headMotion;
    // the F-35A's helmet shows the DAS cameras' picture: the middle of the view looks through the jet
    this.cockpitView.setSeeThrough(seeThroughOn(p.type, this.dasOn, p.alive) ? vis.root : null);
    this.cockpitView.sync(this.renderer.camera, p, this.world.env, this.renderer.scene);
    this.renderer.setOverlay(this.cockpitView.scene, this.cockpitView.camera);
  }

  /** The SHOOT cue: selected weapon has a valid target inside its launch zone. */
  shootCue(): boolean {
    const p = this.player;
    if (!p || !p.alive || p.fm.onGround) return false;
    const w = p.selectedWeapon;
    if (w === 'GUN') {
      const t = p.lockedTarget;
      return !!t && p.distanceTo(t) < 1300;
    }
    if (isBomb(w)) return this.bombComputer.cue.state === 'inRange' && p.countOf(w) > 0;
    if (p.countOf(w) === 0) return false;
    const t = w === p.irMissile ? p.seekerTarget : p.lockedTarget;
    if (!t) return false;
    const lz = p.launchZoneFor(w, t);
    const r = p.distanceTo(t);
    return r < lz.rmax && r > lz.rmin;
  }

  /** Mouse click on a cockpit display or bezel button. */
  private clickCockpit(): boolean {
    const av = this.avionics;
    if (!av) return false;
    const rect = this.renderer.canvas.getBoundingClientRect();
    const nx = ((this.input.mouseX - rect.left) / rect.width) * 2 - 1;
    const ny = -((this.input.mouseY - rect.top) / rect.height) * 2 + 1;
    const hit = this.cockpitView.pick(nx, ny);
    if (!hit) return false;
    const ud = hit.object.userData as { slot?: number; kind?: string };
    if (ud.slot === undefined) return false;
    const disp = av.displays[ud.slot];
    if (!disp) return false;
    if (ud.kind === 'osb' && hit.instanceId !== undefined) return av.press(disp, 0, hit.instanceId);
    if (ud.kind === 'screen' && hit.uv) return av.clickUv(disp, hit.uv.x, hit.uv.y);
    return false;
  }

  // ---------------------------------------------------------------------
  // Santa's sleigh: warp
  // ---------------------------------------------------------------------

  /** the warp key: engage (or cancel a warp under way) */
  private pressWarp(): void {
    const p = this.player;
    if (!p || p.type !== 'SLEIGH' || !p.alive) return;
    if (this.config.mode !== 'free') {
      this.message('WARP: FREE FLIGHT ONLY', 'warn', 2.5);
      return;
    }
    const w = this.sleighWarp;
    const was = w.state;
    const wasHold = w.hold && was === 'warping';
    // SHIFT held: the nonstop warp, which keeps going until SHIFT is let go
    const hold = this.shiftHeld();
    if (w.press(p.fm.pos, this.warpAim(p), p.fm.onGround ? 0 : p.fm.agl, hold)) {
      if (was === 'idle') {
        if (w.hold) {
          // (SHIFT is also SPEED +: the throttle goes back to where it was before SHIFT went down)
          this.throttleCmd = this.throttleBeforeShift;
          this.message('NONSTOP WARP: KEEP HOLDING SHIFT, LET GO TO STOP', 'info', 2.5);
        } else this.message('WARP CHARGING', 'info', 1.5);
        audio.warp(true, 1);
      } else if (wasHold) this.message('NONSTOP WARP: STOPPING', 'info', 1.5);
      else this.message('WARP CANCELLED', 'warn', 2);
    } else {
      const why = w.refused === 'COOLDOWN' ? 'COOLING DOWN' : w.refused === 'BUSY' ? 'ALREADY UNDER WAY' : 'NO DIRECTION TO GO';
      this.message(`WARP UNAVAILABLE: ${why}`, 'warn', 2.5);
    }
  }

  /** where the warp goes: the mouse-aim circle with mouse aim, else the nose (up into the sky too) */
  private warpAim(p: Aircraft): THREE.Vector3 {
    return this.settings.input.mouseMode === 'mouseaim' && !this.input.touch.active ? this.aimDir : p.fm.fwd;
  }

  private shiftHeld(): boolean {
    return this.input.codeHeld('ShiftLeft') || this.input.codeHeld('ShiftRight');
  }

  /**
   * One physics step of the warp. While warping it puts the sleigh on the warp's eased path; the
   * flight model keeps its ordinary velocity (never more than the boost speed), so the physics
   * never sees warp speeds, and the ground contact runs as usual once the warp ends.
   */
  private stepWarp(dt: number): void {
    const p = this.player;
    const w = this.sleighWarp;
    if (!p || p.type !== 'SLEIGH') return;
    if (!p.alive) {
      w.reset();
      return;
    }
    const before = w.state;
    const at = w.update(dt, this.warpWorld);
    if (at) {
      p.fm.pos.set(at.x, at.y, at.z);
      if (p.fm.vel.length() > WARP_MAX_SPEED) p.fm.vel.setLength(WARP_MAX_SPEED);
      p.fm.onGround = false;
      // it ran into the ground or the sea: it hits at speed along the warp (the next step crashes it)
      if (w.hit) p.fm.vel.set(w.dir.x, w.dir.y, w.dir.z).multiplyScalar(WARP_IMPACT_SPEED);
    }
    if (before === 'warping' && w.state === 'exiting') audio.warp(false, 1);
  }

  private reducedEffects(): boolean {
    return this.settings.gameplay.reducedEffects;
  }

  /** the warp on the screen: the post pass and the camera's kick (none with REDUCED EFFECTS) */
  private warpPost() {
    const w = this.sleighWarp;
    return warpPostParams(w.state, w.t, this.player?.type === 'SLEIGH' ? w.intensity : 0, this.reducedEffects());
  }

  private warpFovKick(): number {
    if (this.player?.type !== 'SLEIGH') return 0;
    return this.warpPost().fov;
  }

  private readonly seaFocusAt = new THREE.Vector3();
  /** the Jade sea: once the view is back above the water, the death camera looks at where the jet went in */
  private seaFocus(p: Aircraft): THREE.Vector3 | null {
    const w = p.fm.water;
    if (!w || w.cameraFollows) return null;
    return w.focus(this.seaFocusAt, 0);
  }

  /** the star-streak tunnel round the camera while warping, and the sleigh's bells */
  private updateWarpFx(dt: number): void {
    const p = this.player;
    const sleigh = !!p && p.type === 'SLEIGH';
    if (sleigh && !this.warpFx) {
      this.warpFx = createWarpFx();
      this.renderer.scene.add(this.warpFx.group);
    }
    if (this.warpFx) {
      const cam = this.renderer.camera;
      const i = sleigh && !this.reducedEffects() ? this.sleighWarp.intensity : 0;
      this.warpFx.update(dt, i, cam.position, cam.quaternion);
    }
    // the picture itself bends (with REDUCED EFFECTS only a soft vignette); skipped when the warp is off
    this.renderer.setWarp(sleigh ? this.warpPost() : null);
    // (the bells ring only on boost and through a warp: flying normally the sleigh is quiet)
    if (sleigh && p.alive && dt > 0 && (p.fm.magicBoost > 0.05 || this.sleighWarp.state === 'warping')) audio.sleighBells(dt, p.fm.tas / 250, p.fm.magicBoost, this.cam.mode === 'cockpit');
  }

  eyeWorld(): THREE.Vector3 | null {
    const p = this.player;
    if (!p) return null;
    const v = this.combat?.aircraftVis.get(p);
    if (!v) return null;
    return v.cockpitEye.clone().applyQuaternion(p.fm.quat).add(p.fm.pos);
  }

  // ---------------------------------------------------------------------
  // Player input
  // ---------------------------------------------------------------------

  private handleInput(dt: number): void {
    const inp = this.input;
    const p = this.player;
    // (the album open at the airshow: Escape closes it)
    if (this.mode instanceof SpotterMode && this.mode.albumOpen) {
      this.mode.handleInput(inp, dt);
      return;
    }
    if (inp.pressed('pause')) {
      this.setState('paused');
      return;
    }
    if (inp.pressed('map') && !(this.mode instanceof SpotterMode)) {
      this.setState('map');
      return;
    }
    if (!p) return;
    if (this.mode instanceof SpotterMode) {
      this.mode.handleInput(inp, dt);
      return;
    }
    if (this.spectator.active) {
      this.spectatorInput();
      return;
    }
    const ms = inp.touch.active ? 'keyboard' : this.settings.input.mouseMode;
    // touch: throttle slider and drag-to-look
    if (inp.touch.active) {
      if (inp.touch.throttle !== null) this.throttleCmd = inp.touch.throttle;
      if (inp.touch.lookX || inp.touch.lookY) this.cam.addLook(inp.touch.lookX * 0.004, inp.touch.lookY * 0.004);
    }
    // cockpit cursor: free the mouse to click display buttons
    if (inp.pressed('cockpitCursor')) {
      this.cockpitCursor = !this.cockpitCursor;
      if (this.cockpitCursor) {
        inp.exitPointerLock();
        if (this.cam.mode !== 'cockpit') this.cam.setMode('cockpit');
        this.message('COCKPIT CURSOR — CLICK DISPLAY BUTTONS · PRESS AGAIN TO FLY', 'info', 3);
      }
    }
    if (this.cam.mode !== 'cockpit') this.cockpitCursor = false;
    if (this.cam.mode === 'cockpit' && inp.mouseClicked(0) && !inp.pointerLocked && (this.cockpitCursor || ms === 'keyboard')) {
      if (this.clickCockpit()) inp.consumeClick(0);
    }
    // pointer lock for mouse flying
    if ((ms === 'joystick' || ms === 'mouseaim') && inp.mouseClicked(0) && !inp.pointerLocked && !this.cockpitCursor) inp.requestPointerLock();
    // displays and navigation
    if (this.avionics) {
      if (inp.pressed('mfdLeft')) this.avionics.cycle(0);
      if (inp.pressed('mfdCenter')) this.avionics.cycle(1);
      if (inp.pressed('mfdRight')) this.avionics.cycle(2);
      if (inp.pressed('stptNext')) {
        const sp = this.avionics.nav.next();
        this.message(`STEERPOINT ${sp.num}: ${sp.name}${sp.tacan ? ' (TCN ' + sp.tacan + ')' : ''}`, 'info', 2.5);
      }
      if (inp.pressed('navRtb')) {
        const sp = this.avionics.nav.selectNearestFriendly(p.fm.pos.x, p.fm.pos.z);
        const d = this.avionics.nav.rangeTo(p.fm.pos.x, p.fm.pos.z) / NM;
        this.message(`RTB: ${sp.name} — ${Math.round(this.avionics.nav.bearingTo(p.fm.pos.x, p.fm.pos.z))}° ${d.toFixed(0)} NM`, 'info', 3);
      }
    }

    // camera controls
    if (inp.pressed('camera')) this.cam.toggleCockpit();
    if (inp.pressed('camCockpit')) this.cam.setMode('cockpit');
    if (inp.pressed('camChase')) this.cam.setMode('chase');
    if (inp.pressed('camFlyby')) this.cam.setMode('flyby');
    if (inp.pressed('camTarget')) this.cam.setMode(this.cam.mode === 'target' ? 'chase' : 'target');
    if (inp.pressed('camWeapon') && p.lastLaunched && p.lastLaunched.alive) this.cam.followMissile(p.lastLaunched);
    if (inp.pressed('xray')) this.setXray(!this.xray.on);
    if (inp.pressed('lookReset')) this.cam.resetLook();
    if (inp.pressed('zoomIn')) this.cam.zoom = Math.min(4, this.cam.zoom * 1.25);
    if (inp.pressed('zoomOut')) this.cam.zoom = Math.max(0.8, this.cam.zoom / 1.25);
    const looking = inp.mouseHeld(2) || inp.mouseHeld(1);
    this.cam.lookHeld = looking || inp.touch.looking;
    const sens = 0.0025 * this.settings.input.sensitivity;
    if (looking) {
      this.cam.addLook(inp.mouseDX * sens, inp.mouseDY * sens);
    } else if (ms === 'keyboard' && inp.pointerLocked) {
      this.cam.addLook(inp.mouseDX * sens, inp.mouseDY * sens);
    }
    if (inp.wheel !== 0) {
      if (this.cam.mode === 'cockpit') this.cam.zoom = clamp(this.cam.zoom * (inp.wheel > 0 ? 0.9 : 1.1), 0.8, 4);
      else this.cam.chaseDist = clamp(this.cam.chaseDist * (inp.wheel > 0 ? 1.12 : 0.89), 0.45, 6);
    }
    if (inp.gp.active) this.cam.addLook(inp.gp.lookX * dt * 2.5, inp.gp.lookY * dt * 2.5);

    if (!p.alive) {
      // respawn through the same path as the results button, so the camera,
      // HUD, gear handle and throttle are reset along with the jet
      if (inp.pressed('fire') && this.mode instanceof FreeFlightMode) this.handleResult('respawn');
      return;
    }
    // G-LOC: the pilot is out cold. No stick, throttle, weapons or switches
    // until they come round (the camera, pause and map still work); the
    // mouse-aim point rides with the jet so waking up does not yank it round
    if (p.pilot.unconscious) {
      p.trigger = false;
      this.aimDir.copy(p.fm.fwd);
      return;
    }

    // mouse flying
    if (!looking && inp.pointerLocked) {
      if (ms === 'joystick') {
        inp.joyX = clamp(inp.joyX + inp.mouseDX * 0.004 * this.settings.input.sensitivity, -1, 1);
        inp.joyY = clamp(inp.joyY + inp.mouseDY * 0.004 * this.settings.input.sensitivity * (this.settings.input.invertPitch ? -1 : 1), -1, 1);
      } else if (ms === 'mouseaim') {
        const yaw = -inp.mouseDX * sens;
        const pitch = -inp.mouseDY * sens * (this.settings.input.invertPitch ? -1 : 1);
        // (moving the aim is input too: an upside-down view waits a second after it stops before turning upright)
        if (inp.mouseDX !== 0 || inp.mouseDY !== 0) this.cam.noteAimInput();
        // (a free aim: no limit up or down; past straight up it carries on over the top, upside down, and left
        // and right still turn the view left and right on the screen)
        this.syncAimUp();
        const flip = this.aimUp.y < 0 ? -1 : 1;
        this.aimDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw * flip);
        this.syncAimUp();
        const right = new THREE.Vector3().crossVectors(this.aimDir, this.aimUp).normalize();
        this.aimDir.applyAxisAngle(right, pitch).normalize();
        this.syncAimUp();
      }
    }
    if (ms === 'joystick') {
      const ret = this.settings.input.joystickReturn;
      if (ret > 0) {
        inp.joyX = damp(inp.joyX, 0, ret, dt);
        inp.joyY = damp(inp.joyY, 0, ret, dt);
      }
    }

    // throttle (SHIFT is SPEED + too: what it was when SHIFT went down, for the nonstop warp, which ignores it)
    if (inp.codePressed('ShiftLeft') || inp.codePressed('ShiftRight')) this.throttleBeforeShift = this.throttleCmd;
    const nonstop = this.sleighWarp.hold && (this.sleighWarp.state === 'charging' || this.sleighWarp.state === 'warping');
    const up = inp.held('throttleUp') && !nonstop, dn = inp.held('throttleDown');
    if (up) {
      if (this.throttleCmd < 1) {
        this.throttleCmd = Math.min(1, this.throttleCmd + dt * 0.55);
        this.throttleHoldAtMil = 0;
      } else {
        // detent at MIL: keep holding to push into afterburner
        this.throttleHoldAtMil += dt;
        if (this.throttleHoldAtMil > 0.35 || this.throttleCmd > 1) this.throttleCmd = Math.min(1.1, this.throttleCmd + dt * 0.3);
      }
    } else this.throttleHoldAtMil = 0;
    if (dn) {
      if (this.throttleCmd > 1) this.throttleCmd = Math.max(1, this.throttleCmd - dt * 0.4);
      else this.throttleCmd = Math.max(0, this.throttleCmd - dt * 0.55);
    }
    if (inp.pressed('afterburner')) this.throttleCmd = this.throttleCmd > 1.0 ? 1.0 : 1.1;
    if (inp.pressed('warp')) this.pressWarp();
    // the nonstop warp: going while SHIFT is held, steering toward where you aim
    if (this.sleighWarp.hold && this.player) this.sleighWarp.holdInput(this.shiftHeld(), this.warpAim(this.player));
    if (inp.gp.active && Math.abs(inp.gp.throttle) > 0.05) this.throttleCmd = clamp(this.throttleCmd + inp.gp.throttle * dt * 0.6, 0, 1.1);

    // weapons
    if (inp.pressed('weaponGun')) this.selectWeapon('GUN');
    if (inp.pressed('weapon9x') && this.player) this.selectWeapon(this.player.irMissile);
    if (inp.pressed('weapon120') && this.player) this.selectWeapon(this.player.radarMissile);
    if (inp.pressed('weaponBomb') && this.player) {
      const b = this.player.bombType;
      if (b) this.selectWeapon(b);
      else this.message('NO BOMBS ON THIS LOADOUT — PICK A STRIKE LOADOUT', 'warn', 2.5);
    }
    if (inp.pressed('cycleWeapon')) {
      p.cycleWeapon();
      audio.click();
    }
    const mouseFire = (inp.pointerLocked || ms === 'keyboard') && !this.cockpitCursor;
    const fireHeld = inp.held('fire') || (inp.mouseHeld(0) && mouseFire);
    const firePressed = inp.pressed('fire') || (inp.mouseClicked(0) && mouseFire);
    p.trigger = fireHeld && p.selectedWeapon === 'GUN';
    if (p.trigger && RULES.holdFire && inp.pressed('fire')) this.message('WEAPONS HOLD — WAIT FOR WEAPONS FREE', 'warn', 2);
    if (firePressed && p.selectedWeapon !== 'GUN') this.fireMissile();

    // sensors
    if (inp.pressed('lock') && isBomb(p.selectedWeapon)) {
      const t = BombComputer.cycle(p, this.sim);
      if (t) {
        audio.beep(1300, 0.06, 0.05);
        this.message(`DESIGNATED: ${t.label}`, 'info', 1.8);
      } else this.message('NO GROUND TARGETS IN RANGE', 'warn', 2);
    } else if (inp.pressed('lock') && p.headLos) {
      // helmet look-and-lock: radar if the antenna can reach, otherwise the 9X seeker
      const t = p.helmetTarget(this.sim, p.headLos);
      if (!t) this.message('HMD: NO TARGET IN THE HELMET CUE', 'warn', 2);
      else if (p.radar.setLock(t, this.sim)) {
        audio.beep(1500, 0.08, 0.05);
        this.message(`HMD LOCK — ${t.spec.shortName.toUpperCase()}`, 'good', 2);
      } else if (p.selectedWeapon === p.irMissile && p.countOf(p.irMissile) > 0) {
        p.seekerTarget = t;
        audio.beep(1800, 0.08, 0.05);
        this.message(`HMD: ${MISSILES[p.irMissile].short} SEEKER SLAVED`, 'good', 2);
      } else this.message(`HMD: TARGET OUTSIDE RADAR LIMITS — SELECT ${MISSILES[p.irMissile].short} [2]`, 'warn', 2.5);
    } else if (inp.pressed('lock')) {
      const t = p.radar.cycleLock(this.sim);
      if (t) audio.beep(1500, 0.08, 0.05);
      else this.message(p.radar.mode === 'OFF' ? 'RADAR OFF (SILENT) — [Y] TO TURN ON' : 'NO RADAR CONTACT TO LOCK', 'warn', 2);
    }
    if (inp.pressed('unlock')) {
      p.radar.setLock(null, this.sim);
      if (p.irst) p.irst.lock = null;
    }
    if (inp.pressed('radarMode')) {
      const m = p.radar.cycleMode();
      this.message(`RADAR ${m === 'ACM' ? 'ACM (AUTO-ACQUIRE)' : m === 'OFF' ? 'SILENT (EMCON)' : m}`, 'info', 2);
    }
    if (inp.pressed('scopeRange')) {
      const r = [10, 20, 40, 80, 160];
      p.radar.scopeRange = r[(r.indexOf(p.radar.scopeRange) + 1) % r.length];
    }
    if (inp.pressed('irst')) {
      if (!p.irst) this.message(`NO IRST ON THIS AIRCRAFT (${AIRCRAFT_TYPES.filter((t) => getSpec(t).irst).map((t) => getSpec(t).shortName.toUpperCase()).join(', ')} ONLY)`, 'warn', 2.5);
      else {
        let best: Aircraft | null = null;
        let bd = Infinity;
        for (const c of p.irst.contacts.values()) {
          if (!c.hostile) continue;
          const a = p.radar.anglesTo(c.pos);
          const s = Math.hypot(a.az, a.el);
          if (s < bd) {
            bd = s;
            best = c.target;
          }
        }
        const irst = p.type === 'SU35' ? 'OLS-35' : p.type === 'MIG31' ? '8TK' : p.type === 'RAFALE' ? 'OSF' : p.type === 'SU57' ? '101KS-V' : p.type === 'GRIPEN' ? 'SKYWARD-G' : p.type === 'J20' ? 'EOTS-86' : p.type === 'F35A' ? 'EOTS' : 'PIRATE';
        if (best && p.irst.setLock(best, this.sim)) this.message(`${irst} IRST LOCK (PASSIVE)`, 'good', 2);
        else this.message(`${irst}: NO IR TRACK`, 'warn', 2);
      }
    }
    // countermeasures
    if (inp.pressed('flare')) p.dispense('flare', p.cmBurst);
    if (inp.pressed('chaff')) p.dispense('chaff', p.cmBurst);
    // systems
    if (inp.pressed('gear')) {
      if (p.fm.onGround) this.message('WEIGHT ON WHEELS — GEAR LOCKED', 'warn', 2);
      else {
        this.gearDown = !this.gearDown;
        this.flapsDown = this.gearDown;
        audio.mechanical();
        this.message(this.gearDown ? 'GEAR DOWN' : 'GEAR UP', 'info', 2);
      }
    }
    if (inp.pressed('flaps')) {
      this.flapsDown = !this.flapsDown;
      audio.mechanical();
      const fast = !p.fm.onGround && p.fm.cas / 0.514444 > FLAP_BLOWUP_KTS;
      this.message(this.flapsDown ? (fast ? `FLAPS DOWN — HELD UP ABOVE ${FLAP_BLOWUP_KTS} KT` : 'FLAPS DOWN') : 'FLAPS UP', 'info', 2);
    }
    if (inp.pressed('speedbrake')) {
      this.speedbrake = !this.speedbrake;
      audio.mechanical();
    }
    if (inp.pressed('gOverride')) {
      this.gOverride = !this.gOverride;
      const tvc = p.spec.tvcDeg > 0;
      this.message(
        this.gOverride
          ? tvc
            ? `SUPERMANOEUVRE: ${p.spec.gOverride} G, THRUST VECTORING TO 70° AOA`
            : `G-LIMITER OVERRIDE: ${p.spec.gOverride} G AVAILABLE`
          : `G-LIMITER ON: ${p.spec.gLimit} G${tvc ? `, ${p.spec.alphaMaxDeg}° AOA` : ''}`,
        this.gOverride ? 'warn' : 'info',
        3,
      );
    }
    if (inp.pressed('dropTanks')) {
      if (p.dropTanks(this.sim)) this.message('FUEL TANKS JETTISONED', 'info', 2);
    }
    if (inp.pressed('autopilot')) this.toggleAutoFlyPanel();
    // a real mouse movement in mouse-aim flying takes control back
    if (this.autoFly.engaged && inp.pointerLocked && ms === 'mouseaim' && Math.abs(inp.mouseDX) + Math.abs(inp.mouseDY) > 40) {
      this.autoFly.disengage();
      this.message('AUTO-FLY DISENGAGED', 'warn', 2);
    }
    if (inp.pressed('das') && p.type === 'F35A') {
      this.dasOn = !this.dasOn;
      this.message(this.dasOn ? 'DAS SEE-THROUGH ON' : 'DAS SEE-THROUGH OFF', 'info', 2);
      audio.mechanical();
    }
    if (inp.pressed('nvg')) {
      NIGHT.nvg = !NIGHT.nvg;
      this.message(NIGHT.nvg ? 'NIGHT VISION ON' : 'NIGHT VISION OFF', 'info', 2);
      audio.mechanical();
    }
    if (inp.pressed('rearm')) {
      const tk = this.tanker;
      // hooked up to the tanker, the same key disconnects; in the air near carriers it works the tailhook
      if (tk?.held) tk.release('pilot');
      else if (!p.fm.onGround && CARRIERS.length) {
        p.fm.hookDown = !p.fm.hookDown;
        this.message(p.fm.hookDown ? 'HOOK DOWN' : 'HOOK UP', 'info', 2);
      } else this.tryRearm();
    }
    if (inp.held('eject')) {
      this.ejectHold += dt;
      if (this.ejectHold > 1) {
        p.eject(this.sim);
        this.ejectHold = 0;
      }
    } else this.ejectHold = 0;
    if (inp.pressed('labels')) {
      this.settings.gameplay.labels = this.settings.gameplay.labels === 'full' ? 'off' : 'full';
      this.message(`LABELS: ${this.settings.gameplay.labels.toUpperCase()}`, 'info', 1.5);
      saveSettings(this.settings);
    }
    if (inp.pressed('help')) this.hud.toggleHelp();
    if (inp.pressed('hud')) this.hud.toggleHidden();
  }

  private spectatorInput(): void {
    const inp = this.input;
    const v = this.spectatorView();
    if (inp.codePressed('Tab') || inp.codePressed('ArrowRight') || inp.codePressed('Period')) v.cycle(1);
    if (inp.codePressed('ArrowLeft') || inp.codePressed('Comma')) v.cycle(-1);
    if (inp.codePressed('KeyF')) v.toggleFree();
    // free-for-all: fast-forward the rest of the match
    // (never online: everyone shares one clock)
    if (RULES.ffa && !this.online && inp.codePressed('KeyT')) {
      this.timeScale = this.timeScale > 1 ? 1 : 4;
      this.message(this.timeScale > 1 ? 'FAST-FORWARD 4×' : 'NORMAL SPEED', 'info', 2);
    }
    if (!this.spectator.free) {
      if (inp.mouseHeld(2) || inp.mouseHeld(0)) this.cam.addLook(inp.mouseDX * 0.004, inp.mouseDY * 0.004);
      if (inp.wheel !== 0) this.cam.chaseDist = clamp(this.cam.chaseDist * (inp.wheel > 0 ? 1.12 : 0.89), 0.5, 8);
    }
  }

  toggleAutoFlyPanel(): void {
    const panel = this.autoFlyPanel;
    if (!panel || !this.avionics || !this.player) return;
    if (panel.open) {
      panel.hide();
      return;
    }
    this.input.exitPointerLock();
    const af = this.autoFly;
    const p = this.player;
    // the tanker, when there is one, heads the list: AUTO-FLY flies the whole join and hook-up
    // (not for a jet that can't take fuel in the air: it would chase the tanker for ever)
    const tk = this.tanker && aarKind(p.spec.type) !== 'none' ? this.tanker : null;
    const tankerPoint: Steerpoint | null = tk ? { num: 0, id: 'tanker', name: 'KC-46 TANKER · REFUEL (FLIES THE JOIN AND CONNECTS)', short: 'KC-46', kind: 'tanker', x: tk.pos.x, z: tk.pos.z, elev: tk.alt, field: null, tacan: '', friendly: true } : null;
    const points = tankerPoint ? [tankerPoint, ...this.avionics.nav.points] : this.avionics.nav.points;
    panel.show(points, af.engaged, { dest: af.tanker && tankerPoint ? tankerPoint : af.dest, speedKts: af.speedKts, altFt: af.altFt, autoLand: af.autoLand, ab: af.abMode }, { maxKts: topSpeedKts(p.spec.maxMach), ceilingFt: p.spec.ceilingFt, onGround: p.fm.onGround });
  }

  /** the KC-46, when the mode flies one (free flight) */
  get tanker(): Tanker | null {
    return this.mode instanceof FreeFlightMode ? this.mode.tanker : null;
  }

  engageAutoFly(ch: AutoFlyChoice): void {
    const p = this.player;
    this.autoFlyPanel?.hide();
    if (!p || !p.alive) return;
    this.autoFly.onCall = (t, k) => this.message(`AUTO-FLY: ${t}`, k, 3.5);
    const tk = this.tanker;
    if (ch.dest?.id === 'tanker' && tk && aarKind(p.spec.type) !== 'none') {
      this.autoFly.engageTanker(p, tk);
      this.gearDown = this.flapsDown = p.fm.onGround;
      this.message('AUTO-FLY ENGAGED → KC-46 TANKER · IT FLIES THE JOIN, AND THE JET CONNECTS BY ITSELF. HANDS OFF.', 'good', 5);
      return;
    }
    this.autoFly.engage(p, ch.dest, ch.speedKts, ch.altFt, ch.autoLand, ch.ab);
    if (ch.dest && this.avionics) this.avionics.nav.select(ch.dest.id);
    this.gearDown = this.flapsDown = p.fm.onGround;
    const land = (ch.autoLand && ch.dest?.field ? ' · AUTO-LAND' : '') + (ch.ab === 'max' ? ' · AB MAX' : ch.ab === 'off' ? ' · NO AB' : '');
    this.message(`AUTO-FLY ENGAGED → ${ch.dest ? ch.dest.name : 'HOLDING HEADING'} · ${ch.speedKts} KT · ${ch.altFt.toLocaleString('en-US')} FT${land}`, 'good', 4);
  }

  disengageAutoFly(): void {
    this.autoFlyPanel?.hide();
    if (this.autoFly.engaged) this.message('AUTO-FLY DISENGAGED — YOU HAVE CONTROL', 'info', 2.5);
    this.autoFly.disengage();
  }

  selectWeapon(w: WeaponSelect): void {
    const p = this.player;
    if (!p) return;
    if (p.selectWeapon(w)) audio.click();
    else this.message(isBomb(w) ? 'NO BOMBS ON THIS LOADOUT — PICK A STRIKE LOADOUT' : `NO ${weaponShort(w)} REMAINING`, 'warn', 2);
  }

  /** Release a guided bomb on the designated ground target. */
  private dropBomb(): void {
    const p = this.player!;
    if (p.fm.onGround) {
      this.message('WEIGHT ON WHEELS — WEAPONS SAFE', 'warn', 2);
      return;
    }
    if (RULES.holdFire) {
      this.message('WEAPONS HOLD — WAIT FOR WEAPONS FREE', 'warn', 2);
      return;
    }
    const t = BombComputer.autoDesignate(p, this.sim);
    if (!t) {
      this.message('NO GROUND TARGET TO DESIGNATE', 'warn', 2);
      return;
    }
    const type = p.bombType!;
    const aim = t.aimPoint();
    const pred = predictBomb(type, p.fm.pos.clone().addScaledVector(p.fm.up, -1.5), p.fm.vel, aim);
    // (from a weapons bay it leaves once the doors are fully open)
    p.releaseBomb(this.sim, t, aim, (b) => {
      b.tof = pred.tof;
      this.message(`${weaponShort(type)} AWAY → ${t.label} · IMPACT ${Math.round(pred.tof)} S${pred.hit ? '' : ' (OUTSIDE THE ZONE: IT WILL FALL SHORT)'}`, pred.hit ? 'good' : 'warn', 3);
      audio.launchCall('bomb');
      // the computer moves on to the next target nobody has a bomb on
      if (t.claimed > 0 && p.groundTarget === t) {
        p.groundTarget = null;
        BombComputer.autoDesignate(p, this.sim);
      }
    });
  }

  private fireMissile(): void {
    const p = this.player!;
    const w = p.selectedWeapon;
    if (w === 'GUN') return;
    if (isBomb(w)) {
      this.dropBomb();
      return;
    }
    if (p.fm.onGround) {
      this.message('WEIGHT ON WHEELS — WEAPONS SAFE', 'warn', 2);
      return;
    }
    if (RULES.holdFire) {
      this.message('WEAPONS HOLD — WAIT FOR WEAPONS FREE', 'warn', 2);
      return;
    }
    if (isIrMissile(w) && !p.seekerTarget) {
      this.message(`${MISSILES[w].short}: NO SEEKER LOCK (LISTEN FOR THE HIGH TONE)`, 'warn', 2);
      return;
    }
    const target = p.missileTarget(w, this.sim);
    // (from a weapons bay it leaves once the doors are fully open)
    p.fireMissile(this.sim, w, target, () => {
      if (!target) this.message('MADDOG LAUNCH — NO TARGET TRACK', 'warn', 2.5);
      audio.launchCall(isIrMissile(w) ? 'ir' : 'radar', launchCall(w).voice);
    });
  }

  private tryRearm(): void {
    const p = this.player;
    if (!p) return;
    if (RULES.ffa) {
      this.message('NO GROUND CREWS IN A FREE-FOR-ALL — KILLS REARM YOU', 'warn', 3);
      return;
    }
    if (!p.onRunwayStopped) {
      this.message('REARM: STOP ON A FRIENDLY AIRFIELD FIRST (THROTTLE IDLE, BRAKES)', 'warn', 3);
      return;
    }
    if (this.rearmTimer >= 0) return;
    this.rearmTimer = 15;
    this.message('GROUND CREW: REARMING & REFUELING — 15 S', 'info', 4);
  }

  /** What the flight deck tells you: catapult hook-up, the shot, the trap, a bolter. */
  private deckSeen = { ac: null as Aircraft | null, cat: false, salute: false, shots: 0, traps: 0, bolters: 0, hookCall: false, away: false };
  private updateCarrierCalls(): void {
    const p = this.player;
    if (!p || !CARRIERS.length) return;
    const fm = p.fm;
    const s = this.deckSeen;
    if (s.ac !== p) Object.assign(s, { ac: p, cat: false, salute: false, shots: fm.catShots, traps: fm.traps, bolters: fm.bolters, hookCall: false, away: false });
    const cat = fm.cat;
    if (cat && !s.cat) this.message(`ON CATAPULT ${cat.idx + 1}, ${cat.carrier.name}. FULL THROTTLE TO LAUNCH`, 'info', 7);
    s.cat = !!cat;
    if (cat && cat.phase === 'hold' && cat.t > 0.05 && !s.salute) {
      s.salute = true;
      this.message('SALUTE. HOLD FULL POWER…', 'info', 2);
    }
    if (!cat) s.salute = false;
    if (fm.catShots !== s.shots) {
      s.shots = fm.catShots;
      this.message('CAT SHOT. GEAR UP WHEN CLIMBING', 'good', 3);
    }
    if (fm.traps !== s.traps) {
      s.traps = fm.traps;
      const t = fm.lastTrap;
      this.message(`TRAPPED: ${t.wire} WIRE · ${t.grade}. THROTTLE IDLE · H TO REARM`, t.grade === 'OK' ? 'good' : 'info', 6);
    }
    if (fm.bolters !== s.bolters) {
      s.bolters = fm.bolters;
      this.message('BOLTER, BOLTER, BOLTER. FULL POWER, GO AROUND', 'warn', 4);
    }
    // a reminder on the way back in: gear down near a ship with the hook still up
    if (fm.onGround) {
      s.hookCall = false;
      s.away = false;
    } else {
      const n = nearestCarrier(fm.pos.x, fm.pos.z);
      if (n && n.d > 7000) s.away = true;
      if (s.away && !s.hookCall && fm.gearPos > 0.5 && !fm.hookDown && n && n.d < 4000 && n.c.f.team === p.team) {
        s.hookCall = true;
        this.message('HOOK IS UP. PRESS H TO LOWER IT FOR THE WIRES', 'warn', 4);
      }
    }
  }

  private updateRearm(dt: number): void {
    const p = this.player;
    if (this.rearmTimer < 0 || !p) return;
    if (!p.onRunwayStopped || !p.alive) {
      this.rearmTimer = -1;
      this.message('REARM ABORTED', 'warn', 2);
      return;
    }
    this.rearmTimer -= dt;
    if (this.rearmTimer <= 0) {
      this.rearmTimer = -1;
      p.rearm(true);
      this.combat.refreshStores(p);
      this.message('REARM & REFUEL COMPLETE — JET REPAIRED', 'good', 4);
      // on a carrier the deck crew taxis you onto a free catapult
      const cv = carrierOf(p.fm.surfaceKind === 'deck' ? p.fm.surfaceField : null);
      if (cv && !p.fm.cat) {
        const idx = cv.freeCat();
        if (idx >= 0) {
          p.fm.attachCat(cv, idx);
          p.controls.throttle = 0;
          p.fm.throttleLever = 0;
        }
      }
      audio.mechanical();
    }
  }

  /** Translate input state into the player's flight controls (every physics step). */
  private controlPlayer(dt: number): void {
    const p = this.player;
    if (!p || !p.alive) return;
    const c = p.controls;
    const inp = this.input;
    const ms = inp.touch.active ? 'keyboard' : this.settings.input.mouseMode;
    const inv = this.settings.input.invertPitch ? -1 : 1;
    let pitch = inp.kbPitch * inv;
    let roll = inp.kbRoll;
    let yaw = inp.kbYaw;
    if (inp.touch.active) {
      pitch += inp.touch.pitch * inv;
      roll += inp.touch.roll;
      yaw += inp.touch.yaw;
    }
    const kbActive = Math.abs(inp.kbPitch) > 0.02 || Math.abs(inp.kbRoll) > 0.02 || (inp.touch.active && (Math.abs(inp.touch.pitch) > 0.02 || Math.abs(inp.touch.roll) > 0.02));
    if (inp.gp.active) {
      pitch += inp.gp.pitch * inv;
      roll += inp.gp.roll;
      yaw += inp.gp.yaw;
    }
    c.throttle = this.throttleCmd;
    c.gOverride = this.gOverride;
    c.speedbrake = this.speedbrake;
    // Santa's sleigh: the climb / descend keys lift it straight up or down at any speed
    c.lift = p.type === 'SLEIGH' ? (inp.held('sleighUp') ? 1 : 0) - (inp.held('sleighDown') ? 1 : 0) : 0;
    if (p.fm.onGround) this.gearDown = true;
    c.gearDown = this.gearDown;
    c.flaps = this.flapsDown;
    c.wheelBrake = inp.held('wheelBrake') || (p.fm.onGround && this.speedbrake) ? 1 : 0;

    const tk = this.tanker;
    if (tk?.held) {
      // the tanker's auto-connect has the jet: the stick is parked, a firm input breaks away
      const firm =
        Math.abs(pitch) > 0.5 ||
        Math.abs(roll) > 0.5 ||
        (ms === 'joystick' && Math.abs(inp.joyX) + Math.abs(inp.joyY) > 0.6) ||
        (ms === 'mouseaim' && inp.pointerLocked && Math.abs(inp.mouseDX) + Math.abs(inp.mouseDY) > 60);
      tk.pilotInput(firm, dt);
      if (this.autoFly.engaged) this.autoFly.disengage();
      c.pitch = c.roll = c.yaw = 0;
      c.gOverride = false;
      this.aimDir.copy(p.fm.fwd);
      return;
    }

    if (this.autoFly.engaged) {
      const af = this.autoFly;
      const onGroundOk = af.phase === 'takeoff' || af.phase === 'rollout' || af.phase === 'stopped' || af.phase === 'flare' || af.phase === 'final' || af.phase === 'climb';
      if (kbActive || (inp.gp.active && (Math.abs(inp.gp.pitch) + Math.abs(inp.gp.roll) > 0.15)) || (p.fm.onGround && !onGroundOk)) {
        af.disengage();
        this.message('AUTO-FLY DISENGAGED — YOU HAVE CONTROL', 'warn', 2.5);
      } else {
        c.throttle = this.throttleCmd;
        // auto-fly works the gear lever, and the flaps follow it
        c.flaps = undefined;
        af.control(p, dt);
        this.throttleCmd = c.throttle;
        this.gearDown = this.flapsDown = c.gearDown;
        this.speedbrake = c.speedbrake;
        this.aimDir.copy(p.fm.fwd);
        c.gOverride = false;
        if (af.phase === 'stopped') {
          af.disengage();
          this.throttleCmd = 0;
        }
        return;
      }
    }

    c.aim = null;
    // Santa's sleigh with mouse aim: its own flight model turns the nose straight at the mouse (and hovers toward it)
    if (p.type === 'SLEIGH' && ms === 'mouseaim' && !kbActive && !inp.gp.active) {
      c.aim = this.aimDir;
      c.pitch = c.roll = 0;
      c.yaw = clamp(yaw, -1, 1);
      return;
    }
    if (ms === 'mouseaim' && !p.fm.onGround && !kbActive && !inp.gp.active) {
      // the nose goes where the mouse points, and only that (noseAim.ts): no lift added to hold the height
      noseAim(p, this.aimDir, { gOverride: this.gOverride, rudder: yaw, dt });
      c.gOverride = this.gOverride;
      return;
    }
    if (ms === 'mouseaim' && (kbActive || p.fm.onGround)) {
      // keyboard overrides; keep the aim point glued to the nose meanwhile
      this.aimDir.lerp(p.fm.fwd, 0.2).normalize();
    }
    if (ms === 'joystick') {
      pitch += -inp.joyY;
      roll += inp.joyX;
    }
    c.pitch = clamp(pitch, -1, 1);
    c.roll = clamp(roll, -1, 1);
    c.yaw = clamp(yaw, -1, 1);
  }

  // ---------------------------------------------------------------------
  // Warnings & audio
  // ---------------------------------------------------------------------

  private updateWarnings(dt: number): void {
    const p = this.player;
    if (!p || !p.alive) return;
    const fm = p.fm;
    // touchdown grading (a runway spawn is not a touchdown)
    if (fm.touchdowns !== this.touchdownsSeen) {
      this.touchdownsSeen = fm.touchdowns;
      // (the sleigh sets down on its runners anywhere: no runway to grade it against)
      if (p.type === 'SLEIGH') this.message('THE SLEIGH IS DOWN — LANDED', 'good', 4);
      const gl = gradeLanding(p);
      if (p.type !== 'SLEIGH') this.message(gl.text, gl.grade === 'HARD' || gl.grade === 'OFF RUNWAY' ? 'warn' : 'good', 7);
      this.sim.events.emit('landing', { aircraft: p, grade: gl });
    }
    // (each jet's own warning system: its tones, its voice's language and phrases; src/audio/warningSets.ts)
    audio.setWarningJet(p.type);
    // RWR tones
    const lvl = p.rwr.level;
    if (lvl !== this.prevRwr) {
      if (lvl === 'missile') audio.warn('missile');
      else if (lvl === 'lock') {
        audio.rwrNewThreat();
        audio.warn('rwrLock', 4);
      } else if (lvl === 'search' && !this.prevRwr) {
        audio.rwrSearch();
        audio.warn('rwrSearch', 8);
      }
      this.prevRwr = lvl;
    }
    // our own radar lock (the F-16's "Lock")
    const ownLock = !!p.lockedTarget;
    if (ownLock && !this.prevOwnLock) audio.warn('lock', 2);
    this.prevOwnLock = ownLock;
    // ground proximity
    const vs = fm.vel.y;
    if (!fm.onGround && fm.gearPos < 0.5) {
      const tti = vs < -5 ? fm.agl / -vs : Infinity;
      if (tti < 5 && fm.agl < 1500) {
        // upside down, a jet that says so calls the roll first (the shorter way to wings level)
        const inverted = fm.up.y < 0;
        if (!(inverted && audio.warn(fm.right.y < 0 ? 'rollLeft' : 'rollRight', 2.5, 'pullup'))) audio.warn('pullUp', 2.5);
      } else if (fm.agl < 150 && vs < -3) audio.warn('altitude', 4);
    }
    // low and slow with the gear up (Rita: "Выпусти шасси")
    if (!fm.onGround && fm.gearPos < 0.5 && fm.agl < 150 && fm.tas < 100 && vs < -2) audio.warn('gear', 8);
    // angle of attack at the limit: the stall tone, and the voice where the jet has one
    if (!fm.onGround && fm.stallWarning) audio.warn('aoa', 6);
    const plan = this.avionics?.nav.fuelPlan(p);
    if (plan && plan.belowBingo && fm.fuelTotal > 0) audio.warn('bingo', 60);
    if (fm.fuelTotal <= 0) audio.warn('fuelOut', 30);
    if (fm.overG > 0.5) audio.warn('overG', 8);
    const d = p.damage;
    if (d.fire > 0) {
      const side = d.fireComponent === 'engineL' ? 'fireL' : d.fireComponent === 'engineR' ? 'fireR' : null;
      if (!(side && audio.warn(side, 10, 'fire'))) audio.warn('fire', 10);
    }
    // master caution: its tone (and the voice where the jet has one) as it comes on
    const caution = d.fire > 0 || fm.engineOut.some((e) => e) || d.leak > 0 || d.hydraulics < 0.7 || !!plan?.belowBingo || fm.overG > 0.2;
    if (caution && !this.prevCaution) {
      audio.masterCaution();
      audio.warn('caution', 10);
    }
    this.prevCaution = caution;
    void dt;
  }

  /** A world position in the listener's (camera's) frame for the sound: +x right, +y up, +z behind. */
  relToCamera(pos: THREE.Vector3): [number, number, number] {
    const cam = this.renderer.camera;
    const r = _rel.copy(pos).sub(cam.position).applyQuaternion(_camInv.copy(cam.quaternion).invert());
    return [r.x, r.y, r.z];
  }

  private missileIds = new WeakMap<object, number>();
  private nextMissileId = 1;

  /** the jet whose Mach number is being watched, and whether it is supersonic now */
  private machOwner: Aircraft | null = null;
  private machSupersonic = false;

  /**
   * The moment the player's jet breaks the sound barrier (and, softer, drops back through it): the
   * boom, and a jolt through the airframe. Each way takes a few hundredths of a Mach of margin, so a
   * jet hovering round Mach 1 does not fire it over and over.
   */
  private watchBarrier(p: Aircraft): void {
    const m = p.fm.mach;
    if (this.machOwner !== p) {
      this.machOwner = p;
      this.machSupersonic = m >= 1.0;
      return;
    }
    if (!p.alive || p.fm.onGround) {
      this.machSupersonic = m >= 1.0;
      return;
    }
    if (!this.machSupersonic && m >= 1.0) {
      this.machSupersonic = true;
      audio.barrierBreak(1, this.cam.mode === 'cockpit');
      this.cam.addShake(0.32);
    } else if (this.machSupersonic && m < 0.995) {
      this.machSupersonic = false;
      audio.barrierBreak(0.45, this.cam.mode === 'cockpit');
      this.cam.addShake(0.12);
    }
  }

  private updateAudio(p: Aircraft): void {
    let rpm = 0;
    for (const r of p.fm.rpm) rpm += r;
    rpm /= p.fm.rpm.length;
    const cp = this.renderer.camera.position;
    // nearest other jet to the listener (Doppler flyby)
    let fb: Aircraft | null = null;
    let fbd = Infinity;
    for (const a of this.sim.aircraft) {
      if (a === p || !a.alive) continue;
      const d = a.fm.pos.distanceTo(cp);
      if (d < fbd) {
        fbd = d;
        fb = a;
      }
    }
    let closing = 0;
    if (fb) {
      const rx = fb.fm.pos.x - cp.x, ry = fb.fm.pos.y - cp.y, rz = fb.fm.pos.z - cp.z;
      const rl = Math.max(1, Math.hypot(rx, ry, rz));
      const vx = fb.fm.vel.x - p.fm.vel.x, vy = fb.fm.vel.y - p.fm.vel.y, vz = fb.fm.vel.z - p.fm.vel.z;
      closing = -(vx * rx + vy * ry + vz * rz) / rl;
    }
    // where the camera sits relative to the jet (behind = roar, ahead = turbine)
    const dx = cp.x - p.fm.pos.x, dy = cp.y - p.fm.pos.y, dz = cp.z - p.fm.pos.z;
    const camDist = Math.hypot(dx, dy, dz);
    const f = p.fm.fwd;
    const camAspect = camDist > 1 ? (f.x * dx + f.y * dy + f.z * dz) / camDist : 0;
    // the jets nearest the listener, each with its own sound at its place in space
    const camQ = this.renderer.camera.quaternion;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camQ);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camQ);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(camQ);
    const rel = (rx: number, ry: number, rz: number): [number, number, number] => [right.x * rx + right.y * ry + right.z * rz, up.x * rx + up.y * ry + up.z * rz, back.x * rx + back.y * ry + back.z * rz];
    const others: OtherJetSound[] = [];
    for (const a of this.sim.aircraft) {
      if (a === p || !a.alive) continue;
      const rx = a.fm.pos.x - cp.x, ry = a.fm.pos.y - cp.y, rz = a.fm.pos.z - cp.z;
      const d = Math.hypot(rx, ry, rz);
      if (d > 3500) continue;
      const rl = Math.max(1, d);
      const vx = a.fm.vel.x - p.fm.vel.x, vy = a.fm.vel.y - p.fm.vel.y, vz = a.fm.vel.z - p.fm.vel.z;
      const af = a.fm.fwd;
      let arpm = 0;
      for (const r of a.fm.rpm) arpm += r;
      others.push({
        id: a.id,
        dist: d,
        closing: -(vx * rx + vy * ry + vz * rz) / rl,
        pan: (right.x * rx + right.y * ry + right.z * rz) / rl,
        aspect: -(af.x * rx + af.y * ry + af.z * rz) / rl,
        ab: a.fm.afterburner,
        rpm: arpm / a.fm.rpm.length,
        type: a.type,
        rel: rel(rx, ry, rz),
        mach: a.fm.mach,
        firing: a.gunFiring && a.alive,
        gunRpm: a.spec.gun.rpm,
      });
    }
    others.sort((a, b) => a.dist - b.dist);
    // the missiles nearest the listener
    const missiles: MissileSound[] = [];
    for (const m of this.sim.missiles) {
      if (!m.alive) continue;
      const rx = m.pos.x - cp.x, ry = m.pos.y - cp.y, rz = m.pos.z - cp.z;
      const d = Math.hypot(rx, ry, rz);
      if (d > 2500) continue;
      const rl = Math.max(1, d);
      let id = this.missileIds.get(m);
      if (!id) this.missileIds.set(m, (id = this.nextMissileId++));
      const vx = m.vel.x - p.fm.vel.x, vy = m.vel.y - p.fm.vel.y, vz = m.vel.z - p.fm.vel.z;
      missiles.push({ id, dist: d, closing: -(vx * rx + vy * ry + vz * rz) / rl, rel: rel(rx, ry, rz), motor: m.motorOn, mach: m.vel.length() / 320 });
    }
    missiles.sort((a, b) => a.dist - b.dist);
    const lvl = p.rwr.level;
    audio.updateFlight({
      noEngine: p.type === 'SLEIGH',
      others: others.slice(0, 4),
      missiles: missiles.slice(0, 4),
      agl: p.fm.agl,
      onGround: p.fm.onGround,
      gs: p.fm.gs,
      vs: p.fm.vs,
      rpm: p.alive ? rpm : 0,
      ab: p.alive ? p.fm.afterburner : 0,
      qbar: p.fm.qbar,
      tas: p.fm.tas,
      inCockpit: this.cam.mode === 'cockpit',
      alive: p.alive && !p.ejected,
      gunFiring: p.gunFiring,
      gunRpm: p.spec.gun.rpm,
      tone: p.seekerTone,
      rwr: !p.alive ? 'none' : lvl === 'missile' ? 'missile' : lvl === 'lock' ? 'lock' : lvl === 'search' ? 'search' : 'none',
      nearbyJet: 0,
      stall: p.fm.stallWarning,
      type: p.type,
      camAspect,
      camDist,
      g: p.fm.nz,
      aoa: p.fm.alpha,
      buffet: p.fm.buffet,
      gear: p.fm.gearPos,
      speedbrake: this.speedbrake,
      mach: p.fm.mach,
      flybyDist: fbd,
      flybyClosing: closing,
      flybyAb: fb ? fb.fm.afterburner : 0,
    });
  }

  /** Speed / altitude text in the user's units. */
  fmtSpeed(ms: number): string {
    return this.settings.gameplay.units === 'metric' ? `${Math.round(ms * 3.6)}` : `${Math.round(ms / KT)}`;
  }

  fmtAlt(m: number): string {
    return this.settings.gameplay.units === 'metric' ? `${Math.round(m)}` : `${Math.round(m / FT)}`;
  }

  get unitsSpeed(): string {
    return this.settings.gameplay.units === 'metric' ? 'KM/H' : 'KT';
  }

  get unitsAlt(): string {
    return this.settings.gameplay.units === 'metric' ? 'M' : 'FT';
  }
}

export { DEG };
