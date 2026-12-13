// Player settings, persisted per browser (best effort: storage may be blocked).

import { detectTier } from './gpuTier';
import { defaultInputSettings, InputSettings, DEFAULT_BINDINGS, Action } from './input';
import type { TimeOfDay } from '../render/environment';
import type { StoreType } from '../aircraft/specs';

export interface GameSettings {
  graphics: GraphicsOptions;
  audio: { master: number; engine: number; effects: number; warnings: number; voice: boolean; sonicBoom: number };
  gameplay: {
    /** aircraft labels: off, or full (type and range). 'dots' (a dark spotting dot) was taken out; a saved 'dots' loads as 'off' */
    labels: 'off' | 'dots' | 'full';
    units: 'imperial' | 'metric';
    autoCountermeasures: boolean;
    timeOfDay: TimeOfDay;
    showHelp: boolean;
    realisticFuel: boolean;
    cameraRoll: boolean;
    touchControls: 'auto' | 'on' | 'off';
    /** show the 2D info panels in the cockpit view (off: the 3D HUD and displays only) */
    cockpitPanels: boolean;
    /** how much G, turbulence and the engines move the pilot's head, 0..1 */
    headMotion: number;
    /** fewer particles and no warp tunnel, screen distortion or camera kick (the sleigh's sparkle trail, boost and warp effects) */
    reducedEffects: boolean;
  };
  input: InputSettings;
  lastAircraft: string;
  lastLoadout: Record<string, string>;
  /** the player's custom loadout for each jet: station id -> store (see aircraft/loadoutBuilder.ts) */
  customLoadouts: Record<string, Record<string, StoreType>>;
}

export type Tier = 'low' | 'medium' | 'high' | 'ultra';
export type GraphicsPreset = Tier | 'ultra4k' | 'custom';

export interface GraphicsOptions {
  /** overall preset; becomes 'custom' as soon as a preset-driven option is changed */
  preset: GraphicsPreset;
  /** world detail: terrain LOD, tree distance */
  quality: Tier;
  /** render resolution target: native screen pixels or a fixed height (2160 = 4K) */
  resolution: 'native' | '1080' | '1440' | '2160';
  /** extra scale on top of the resolution (0.5 - 1) */
  resolutionScale: number;
  /** MSAA samples */
  antialias: 0 | 2 | 4 | 8;
  shadows: 'off' | Tier;
  /** mountains cast sun shadows and darken the sky light in valleys */
  terrainLighting: boolean;
  /** bloom strength, 0 = off */
  bloom: number;
  /** sun glow through the haze, silver-lined clouds */
  lightScattering: boolean;
  toneMapping: 'neutral' | 'aces' | 'agx';
  /** brightness (tone-mapping exposure) */
  exposure: number;
  contrast: number;
  saturation: number;
  vignette: boolean;
  fov: number;
  clouds: 'clear' | 'scattered' | 'broken' | 'overcast';
  cloudQuality: Tier;
  cloudShadows: boolean;
  /**
   * frames per second: 'display' draws every frame the screen refreshes (the
   * browser's animation frames); a number caps the game at that rate, or, when
   * the browser hands the page fewer animation frames than that (an embedded
   * page held at 60), paces the game's own frames to it
   */
  frameRate: 'display' | 60 | 120 | 144 | 165 | 240;
  /** the starting preset has been chosen for this device */
  autoTier?: boolean;
}

/** What each overall preset sets (personal picture options are left alone). */
export const GRAPHICS_PRESETS: Record<Exclude<GraphicsPreset, 'custom'>, Partial<GraphicsOptions>> = {
  low: { quality: 'low', resolution: 'native', resolutionScale: 0.75, antialias: 0, shadows: 'off', terrainLighting: false, bloom: 0, lightScattering: false, cloudQuality: 'low', cloudShadows: false },
  medium: { quality: 'medium', resolution: 'native', resolutionScale: 1, antialias: 2, shadows: 'medium', terrainLighting: true, bloom: 0.35, lightScattering: true, cloudQuality: 'medium', cloudShadows: false },
  high: { quality: 'high', resolution: 'native', resolutionScale: 1, antialias: 4, shadows: 'high', terrainLighting: true, bloom: 0.55, lightScattering: true, cloudQuality: 'high', cloudShadows: true },
  ultra: { quality: 'ultra', resolution: 'native', resolutionScale: 1, antialias: 8, shadows: 'ultra', terrainLighting: true, bloom: 0.65, lightScattering: true, cloudQuality: 'ultra', cloudShadows: true },
  ultra4k: { quality: 'ultra', resolution: '2160', resolutionScale: 1, antialias: 4, shadows: 'ultra', terrainLighting: true, bloom: 0.65, lightScattering: true, cloudQuality: 'ultra', cloudShadows: true },
};

export function defaultGraphics(): GraphicsOptions {
  return {
    preset: 'high',
    quality: 'high',
    resolution: 'native',
    resolutionScale: 1,
    antialias: 4,
    shadows: 'high',
    terrainLighting: true,
    bloom: 0.55,
    lightScattering: true,
    toneMapping: 'neutral',
    exposure: 1,
    contrast: 1,
    saturation: 1,
    vignette: true,
    fov: 70,
    clouds: 'scattered',
    cloudQuality: 'high',
    cloudShadows: true,
    frameRate: 'display',
    autoTier: false,
  };
}

const KEY = 'triad-air-combat-settings-v1';
/** set once the remembered F-15EX loadout has moved to the everyday load (7.12.3) */
const F15_EVERYDAY = 'triad.f15everyday';

export function defaultSettings(): GameSettings {
  return {
    graphics: defaultGraphics(),
    audio: { master: 0.8, engine: 0.8, effects: 0.9, warnings: 0.9, voice: true, sonicBoom: 0.9 },
    gameplay: {
      labels: 'off',
      units: 'imperial',
      autoCountermeasures: true,
      timeOfDay: 'morning',
      showHelp: true,
      realisticFuel: true,
      cameraRoll: false,
      touchControls: 'auto',
      cockpitPanels: false,
      headMotion: 1,
      reducedEffects: false,
    },
    input: defaultInputSettings(),
    lastAircraft: 'F15EX',
    lastLoadout: {},
    customLoadouts: {},
  };
}

function merge<T>(base: T, over: unknown): T {
  if (!over || typeof over !== 'object') return base;
  const out: Record<string, unknown> = Array.isArray(base) ? ([...(base as unknown[])] as never) : { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    const b = (base as Record<string, unknown>)[k];
    if (b && typeof b === 'object' && !Array.isArray(b) && v && typeof v === 'object') out[k] = merge(b, v);
    else if (v !== undefined && typeof v === typeof b) out[k] = v;
  }
  return out as T;
}

/** a saved map keyed by jet type, with only the entries that pass `ok` (a missing or broken map: empty) */
export function perJet<T>(m: unknown, ok: (v: unknown) => v is T): Record<string, T> {
  const out: Record<string, T> = {};
  if (!m || typeof m !== 'object' || Array.isArray(m)) return out;
  for (const [k, v] of Object.entries(m as Record<string, unknown>)) if (ok(v)) out[k] = v;
  return out;
}

/** Pick the starting preset for this device (once). */
function fitToDevice(s: GameSettings, firstRun: boolean): void {
  const g = s.graphics;
  if (g.autoTier) return;
  g.autoTier = true;
  const tier = detectTier();
  // a new player, or one still on the untouched default: start on what this device can run
  if ((firstRun || g.preset === 'high') && (tier === 'low' || tier === 'medium')) {
    Object.assign(g, GRAPHICS_PRESETS[tier]);
    g.preset = tier;
  }
}

/** the aircraft-labels setting as it is now: the spotting dots were taken out, so a saved 'dots' (or anything unknown) is 'off' */
export function labelsSetting(v: unknown): 'off' | 'full' {
  return v === 'full' ? 'full' : 'off';
}

/**
 * Keys saved before the x-ray existed: ` leaves the weapon cycle for the x-ray. The weapon cycle
 * moves to 5 if that leaves it without a key and nothing else is on 5. If the player had put ` on
 * some other action themselves, they keep it and the x-ray starts with no key (set it in the menu).
 */
export function moveKeyToXray(b: Record<Action, string[]>): void {
  const has = (k: string, except: Action) => (Object.keys(b) as Action[]).some((a) => a !== except && Array.isArray(b[a]) && b[a].includes(k));
  if (Array.isArray(b.cycleWeapon) && b.cycleWeapon.includes('Backquote')) {
    b.cycleWeapon = b.cycleWeapon.filter((k) => k !== 'Backquote');
    if (!b.cycleWeapon.length && !has('Digit5', 'cycleWeapon')) b.cycleWeapon = ['Digit5'];
  }
  b.xray = has('Backquote', 'xray') ? [] : ['Backquote'];
}

export function loadSettings(): GameSettings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      fitToDevice(d, true);
      return d;
    }
    const saved = JSON.parse(raw);
    const s = merge(d, saved);
    // (merge keeps only the keys the defaults have, so the per-jet maps came back empty: copied over as they are)
    s.lastLoadout = perJet(saved?.lastLoadout, (v): v is string => typeof v === 'string');
    s.customLoadouts = perJet(saved?.customLoadouts, (v): v is Record<string, StoreType> => !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'string'));
    fitToDevice(s, false);
    s.gameplay.labels = labelsSetting(s.gameplay.labels);
    // the flaps took F from the cockpit / chase toggle: keys saved before the flaps existed
    // (no flaps entry of their own; the merge above has already filled in the default) lose F
    // from the camera toggle, and the flaps keep F unless the player put something else on it
    const savedKeys = saved?.input?.bindings as Partial<Record<Action, unknown>> | undefined;
    if (savedKeys && !Array.isArray(savedKeys.flaps)) {
      const b = s.input.bindings;
      if (Array.isArray(b.camera)) b.camera = b.camera.filter((k) => k !== 'KeyF');
      const taken = (Object.keys(b) as Action[]).some((a) => a !== 'flaps' && Array.isArray(b[a]) && b[a].includes('KeyF'));
      b.flaps = taken ? [] : [...DEFAULT_BINDINGS.flaps];
    }
    // the x-ray took ` from the weapon cycle (see moveKeyToXray)
    if (savedKeys && !Array.isArray(savedKeys.xray)) moveKeyToXray(s.input.bindings);
    // make sure every action has a binding list (new actions after updates)
    for (const a of Object.keys(DEFAULT_BINDINGS) as Action[]) {
      if (!Array.isArray(s.input.bindings[a])) s.input.bindings[a] = [...DEFAULT_BINDINGS[a]];
    }
    // 7.12.3: the F-15EX's default became the everyday eight missiles. The twelve-missile
    // load was the default before, so nearly everyone has it remembered without having
    // picked it: it moves over once (it is still in the hangar to pick again)
    try {
      if (!localStorage.getItem(F15_EVERYDAY)) {
        if (s.lastLoadout.F15EX === 'eagle-12') {
          s.lastLoadout.F15EX = 'eagle-8';
          localStorage.setItem(KEY, JSON.stringify(s));
        }
        localStorage.setItem(F15_EVERYDAY, '1');
      }
    } catch {
      /* storage full or blocked: the remembered load stays as it was */
    }
    return s;
  } catch {
    return d;
  }
}

export function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable: settings live for this session only */
  }
}
