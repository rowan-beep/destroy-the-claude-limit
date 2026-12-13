// Sound engine (WebAudio, fully synthesised -- no audio assets are shipped).
//
// Every sound is built from sample buffers rendered once at start-up with
// real acoustics in mind, then shaped live:
//   * jet exhaust: broadband mixing noise with the hump of a real jet
//     spectrum, breathing with the large turbulent eddies, and CRACKLE -- the
//     skewed N-wave shocks that make a fighter at high power sound torn and
//     ripping rather than like a waterfall;
//   * afterburner: a lower, heavier, fluttering roar with the combustion
//     throb, deep sub-bass pressure and irregular reheat pops; staged
//     light-off thumps and a pop when it is cancelled;
//   * turbomachinery: the fan's blade-passing tone and its "buzz-saw" shaft
//     orders once the fan tips go supersonic, and the high-pressure
//     compressor whine -- per engine (F110, F414, EJ200, M88, F119, AL-41F1S),
//     with real spool speeds and blade counts;
//   * directivity: the roar and crackle beam aft, the tones forward, air
//     absorption takes the top off with distance, Doppler and stereo for the
//     jets around you;
//   * cockpit: the canopy takes the roar down to a felt rumble, the airflow
//     over the canopy dominates at speed, plus the air conditioning, the
//     G-suit inflating and the oxygen regulator;
//   * ground: tyre rumble, runway seams, the chirp and thump of touchdown;
//   * guns rendered shot by shot, rocket motors, explosions with echoes, hits
//     on the airframe, flares and chaff, hydraulics;
//   * in three dimensions: every jet and missile around the listener sits in
//     an HRTF panner at its true direction (left / right, ahead / behind, above /
//     below), as do explosions and launches; their guns fire where they are,
//     rounds aimed your way crack past, and a supersonic jet's shock cone
//     arrives as a sonic boom when it sweeps over you;
//   * the airframe: the vortex howl off the strakes at high angle of attack,
//     the creaks under G, the zone of silence ahead of your own jet past Mach 1,
//     and the body's low resonance felt through the seat;
//   * the mix: warnings and the voice duck the engine, the outdoor reverb grows
//     toward the ground.
// The warning tones and speech are unchanged.

import { Biquad, brown, crackleInto, hash, mixInto, modulate, normalize, normRms, nwave, onePole, pink, rng, Rng, seamless, slow, white } from './dsp';
import { activeMap } from '../world/islands';
import { Bank, synthBank, CRACKLE } from './synthBank';
import SynthWorker from './synthWorker?worker&inline';
import { WEATHER_NOW } from '../world/weather';
import { toneAt, warningPhrase, warningSetFor, type WarnEvent, type WarningSet } from './warningSets';

export interface AudioLevels {
  master: number;
  engine: number;
  effects: number;
  warnings: number;
  voice: boolean;
  /** the sonic boom: breaking the barrier yourself, and a supersonic jet passing close (0 = silent) */
  sonicBoom: number;
}

/** Another jet near the listener (for its own sound). */
export interface OtherJetSound {
  id: number;
  /** distance from the listener (m) */
  dist: number;
  /** closing speed (m/s, + = approaching) */
  closing: number;
  /** -1 (left) .. +1 (right) */
  pan: number;
  /** cosine of the angle between its nose and the direction to the listener (1 = listener ahead) */
  aspect: number;
  ab: number;
  rpm: number;
  type: string;
  /** position relative to the listener (m): +x right, +y up, +z behind (the WebAudio listener frame) */
  rel?: [number, number, number];
  mach?: number;
  /** its gun is firing (at `gunRpm`) */
  firing?: boolean;
  gunRpm?: number;
}

/** A missile in flight near the listener. */
export interface MissileSound {
  id: number;
  dist: number;
  closing: number;
  rel: [number, number, number];
  /** the motor is burning */
  motor: boolean;
  mach: number;
}

/** Continuous state for the player's jet, sent every frame. */
export interface FlightSound {
  /** no engine at all (Santa's sleigh): the engine voices stay silent */
  noEngine?: boolean;
  rpm: number;
  ab: number;
  qbar: number;
  tas: number;
  inCockpit: boolean;
  alive: boolean;
  gunFiring: boolean;
  gunRpm: number;
  tone: 'off' | 'search' | 'lock';
  rwr: 'none' | 'search' | 'lock' | 'missile';
  /** legacy: loudness of the nearest other jet (0..1) */
  nearbyJet: number;
  stall: boolean;
  /** aircraft type (engine voice) */
  type?: string;
  /** cosine of the angle between the jet's nose and the direction to the camera (1 = camera ahead) */
  camAspect?: number;
  /** camera distance from the jet (m) */
  camDist?: number;
  /** load factor, angle of attack (rad), gear 0..1, speedbrake */
  g?: number;
  aoa?: number;
  /** the airframe's buffet (0..1), from the flight model */
  buffet?: number;
  gear?: number;
  speedbrake?: boolean;
  mach?: number;
  /** legacy single flyby (used when `others` is absent) */
  flybyDist?: number;
  flybyClosing?: number;
  flybyAb?: number;
  /** the jets nearest the listener */
  others?: OtherJetSound[];
  /** the missiles nearest the listener */
  missiles?: MissileSound[];
  /** height above the ground (m): the reverb grows toward it */
  agl?: number;
  /** on the ground, ground speed (m/s), vertical speed (m/s, + up) */
  onGround?: boolean;
  gs?: number;
  vs?: number;
}


interface EngineVoice {
  /** low-pressure (fan) and high-pressure spool speeds at 100 % (Hz) */
  n1: number;
  n2: number;
  /** first-stage fan and compressor blade counts */
  fanBlades: number;
  compBlades: number;
  /** exhaust playback scale: bigger engines sound lower */
  roar: number;
  crackle: number;
  ab: number;
  /** weight of the tonal (fan / compressor) sound */
  whine: number;
}

const VOICES: Record<string, EngineVoice> = {
  // GE F110-GE-129: big, broad roar, heavy crackle in reheat
  F15EX: { n1: 135, n2: 245, fanBlades: 32, compBlades: 36, roar: 0.95, crackle: 1.0, ab: 1.0, whine: 1.0 },
  // GE F414: smaller and faster, the Hornet's howl
  FA18EF: { n1: 190, n2: 290, fanBlades: 28, compBlades: 30, roar: 1.02, crackle: 0.9, ab: 0.95, whine: 1.25 },
  // GE F110-GE-129 in the Viper: one big engine, a deep roar and a heavy burner
  F16C: { n1: 135, n2: 245, fanBlades: 32, compBlades: 36, roar: 0.92, crackle: 1.05, ab: 1.05, whine: 0.95 },
  // EJ200: the Typhoon's famous high turbine song
  TYPHOON: { n1: 178, n2: 275, fanBlades: 26, compBlades: 34, roar: 1.06, crackle: 0.85, ab: 0.9, whine: 1.55 },
  // Safran M88-2: small, fast-spooling, bright and snarling
  RAFALE: { n1: 215, n2: 330, fanBlades: 24, compBlades: 30, roar: 1.1, crackle: 0.8, ab: 0.85, whine: 1.4 },
  // P&W F119: huge mass flow, deep and violent crackle
  F22: { n1: 165, n2: 250, fanBlades: 30, compBlades: 34, roar: 0.9, crackle: 1.15, ab: 1.1, whine: 1.0 },
  // Aviadvigatel D-30F6: a big low-bypass turbofan, deep and booming
  MIG31: { n1: 128, n2: 205, fanBlades: 28, compBlades: 36, roar: 0.8, crackle: 1.3, ab: 1.35, whine: 0.75 },
  // J58: a big single-spool turbojet, a deep howl and a huge burner
  SR71: { n1: 118, n2: 118, fanBlades: 22, compBlades: 30, roar: 0.72, crackle: 1.45, ab: 1.5, whine: 0.6 },
  // XLR99 rocket: no turbine at all, just a 57,000 lb ripping, crackling roar
  X15: { n1: 60, n2: 60, fanBlades: 8, compBlades: 8, roar: 0.55, crackle: 1.9, ab: 1.9, whine: 0.05 },
  // P&W F135: the biggest fighter engine there is, one of it: a deep, heavy rumble and a hard crackle
  F35A: { n1: 140, n2: 235, fanBlades: 26, compBlades: 34, roar: 0.86, crackle: 1.2, ab: 1.2, whine: 0.95 },
  // Saturn AL-41F1 (izdeliye 117): the Flanker family's thunder, a little brighter
  SU57: { n1: 155, n2: 230, fanBlades: 30, compBlades: 38, roar: 0.86, crackle: 1.22, ab: 1.22, whine: 0.9 },
  // GE F414G: the Hornet's engine, alone in a light jet: a bright howl
  GRIPEN: { n1: 195, n2: 295, fanBlades: 28, compBlades: 30, roar: 1.04, crackle: 0.88, ab: 0.92, whine: 1.3 },
  J20: { n1: 158, n2: 232, fanBlades: 30, compBlades: 36, roar: 0.9, crackle: 1.15, ab: 1.18, whine: 0.95 },
  // Saturn AL-41F1S: the Flanker's thunder
  SU35: { n1: 150, n2: 222, fanBlades: 30, compBlades: 38, roar: 0.85, crackle: 1.25, ab: 1.25, whine: 0.85 },
};

// ---------------------------------------------------------------------------
// Buffer rendering
// ---------------------------------------------------------------------------

function buf1(ctx: BaseAudioContext, d: Float32Array): AudioBuffer {
  const b = ctx.createBuffer(1, Math.max(1, d.length), ctx.sampleRate);
  b.getChannelData(0).set(d);
  return b;
}

function buf2(ctx: BaseAudioContext, l: Float32Array, r: Float32Array): AudioBuffer {
  const n = Math.min(l.length, r.length);
  const b = ctx.createBuffer(2, Math.max(1, n), ctx.sampleRate);
  b.getChannelData(0).set(l.subarray(0, n));
  b.getChannelData(1).set(r.subarray(0, n));
  return b;
}


function gunLoop(ctx: BaseAudioContext, rpm: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const heavy = rpm < 3000;
  const interval = 60 / rpm;
  const shots = Math.max(6, Math.round(0.6 / interval));
  const n = Math.floor(shots * interval * sr);
  const r = rng(Math.round(rpm));
  const d = new Float32Array(n);
  const body0 = heavy ? 72 : 118, body1 = heavy ? 36 : 62;
  const tau = heavy ? 0.05 : 0.016;
  for (let s = 0; s < shots; s++) {
    const t0 = Math.floor((s + (r() - 0.5) * 0.06) * interval * sr);
    const g = 0.85 + r() * 0.3;
    nwave(d, t0, 0.9 * g, sr * (heavy ? 0.0012 : 0.0006));
    const len = Math.floor(sr * tau * 5);
    for (let k = 0; k < len; k++) {
      const i = (t0 + k) % n;
      const tt = k / sr;
      const f = body1 + (body0 - body1) * Math.exp(-tt / (tau * 0.6));
      let v = Math.sin(2 * Math.PI * f * tt) * Math.exp(-tt / tau) * 0.8;
      v += Math.sin(2 * Math.PI * (heavy ? 190 : 260) * tt) * Math.exp(-tt / (heavy ? 0.04 : 0.02)) * 0.28;
      v += Math.sin(2 * Math.PI * (heavy ? 470 : 610) * tt) * Math.exp(-tt / 0.012) * 0.1;
      if (k < sr * 0.004) v += (r() * 2 - 1) * 0.35 * Math.exp(-k / (sr * 0.0012));
      d[i] += v * g;
    }
    // feed and link clatter half-way between rounds
    const tc = (t0 + Math.floor(interval * sr * 0.5)) % n;
    for (let k = 0; k < sr * 0.002; k++) d[(tc + k) % n] += (r() * 2 - 1) * 0.08 * Math.exp(-k / (sr * 0.0006));
  }
  onePole(d, sr, heavy ? 7000 : 9000);
  normalize(d, 0.9);
  return buf1(ctx, d);
}


/** Fan and compressor tones: PeriodicWaves at the spool frequency. */
function spoolWaves(ctx: BaseAudioContext, v: EngineVoice, type: string): { bpf: PeriodicWave; buzz: PeriodicWave; whine: PeriodicWave } {
  const r = rng(hash(type));
  const N = 96;
  const bpfRe = new Float32Array(N + 1), bpfIm = new Float32Array(N + 1);
  const buzRe = new Float32Array(N + 1), buzIm = new Float32Array(N + 1);
  const B = v.fanBlades;
  for (let k = 1; k <= N; k++) {
    // subsonic fan: the blade-passing tone and its harmonic, a little low-order unbalance
    const bp = Math.exp(-Math.pow((k - B) / 1.2, 2)) + 0.45 * Math.exp(-Math.pow((k - 2 * B) / 1.4, 2)) + 0.04 / k;
    bpfIm[k] = bp * (r() < 0.5 ? -1 : 1);
    // supersonic tips: "buzz-saw" -- every shaft order, uneven, strongest a few octaves below the BPF
    const hump = Math.exp(-Math.pow((k - 0.35 * B) / (0.3 * B), 2));
    const bz = (0.15 + 0.85 * Math.pow(r(), 1.5)) * (0.25 + hump) * (k <= B * 1.3 ? 1 : 0.2) + 0.8 * Math.exp(-Math.pow((k - B) / 1.2, 2));
    buzIm[k] = bz * (r() < 0.5 ? -1 : 1);
  }
  const C = v.compBlades;
  const wRe = new Float32Array(N + 1), wIm = new Float32Array(N + 1);
  for (let k = 1; k <= N; k++) {
    // HP compressor: narrow tone at its blade passing, with sidebands from the neighbouring stages
    wIm[k] = Math.exp(-Math.pow((k - C) / 0.7, 2)) + 0.35 * Math.exp(-Math.pow((k - C - 3) / 0.6, 2)) + 0.25 * Math.exp(-Math.pow((k - C + 4) / 0.6, 2));
  }
  return {
    bpf: ctx.createPeriodicWave(bpfRe, bpfIm),
    buzz: ctx.createPeriodicWave(buzRe, buzIm),
    whine: ctx.createPeriodicWave(wRe, wIm),
  };
}

// ---------------------------------------------------------------------------

interface Loop {
  src: AudioBufferSourceNode;
  f: BiquadFilterNode[];
  gain: GainNode;
}

/** a sound at a place around the listener: an HRTF panner for its direction (the level is ours) */
interface Spot {
  pan: PannerNode;
  /** the slot's own bus into the panner */
  bus: GainNode;
}

interface Slot extends Spot {
  id: number;
  roar: Loop;
  crack: Loop;
  ab: Loop;
  fan: OscillatorNode;
  fanGain: GainNode;
  type: string;
  /** its gun, fired where it is */
  gun: { src: AudioBufferSourceNode | null; gain: GainNode; filter: BiquadFilterNode; rpm: number; firing: boolean };
  lastClosing: number;
  boomAt: number;
  crackAt: number;
}

interface MissileSlot extends Spot {
  id: number;
  motor: Loop;
  coast: Loop;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, x: number) => a + (b - a) * x;

export class AudioEngine {
  ctx: BaseAudioContext | null = null;
  levels: AudioLevels = { master: 0.8, engine: 0.8, effects: 0.9, warnings: 0.9, voice: true, sonicBoom: 0.9 };
  muted = false;

  private master!: GainNode;
  private limiter!: DynamicsCompressorNode;
  private engineBus!: GainNode;
  private cabin!: BiquadFilterNode;
  private cabinBus!: GainNode;
  private fxBus!: GainNode;
  private warnBus!: GainNode;
  private uiBus!: GainNode;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;

  private whiteB!: AudioBuffer;
  private pinkB!: AudioBuffer;
  private brownB!: AudioBuffer;
  private brown2B!: AudioBuffer;
  private turbSlow!: AudioBuffer;
  private turbFast!: AudioBuffer;
  private jetB!: AudioBuffer;
  private crackB!: AudioBuffer;
  private abB!: AudioBuffer;
  private windB!: AudioBuffer;
  private rocketB!: AudioBuffer;
  private boomB!: AudioBuffer;
  private gunBufs = new Map<number, AudioBuffer>();
  private waves = new Map<string, ReturnType<typeof spoolWaves>>();

  // own jet: exhaust
  private roar!: Loop;
  private body!: Loop;
  private crack!: Loop;
  private abRoar!: Loop;
  private abSub!: Loop;
  // own jet: turbomachinery
  private fanBpf!: OscillatorNode;
  private fanBuzz!: OscillatorNode;
  private fanBpfG!: GainNode;
  private fanBuzzG!: GainNode;
  private fanLp!: BiquadFilterNode;
  private fanGain!: GainNode;
  private whine!: OscillatorNode;
  private whineLp!: BiquadFilterNode;
  private whineGain!: GainNode;
  private spoolJitter: GainNode[] = [];
  private intake!: Loop;
  // airflow and airframe
  private wind!: Loop;
  private whistle!: Loop;
  private buffet!: Loop;
  private buffetMod!: GainNode;
  private gearRumble!: Loop;
  private ecs!: Loop;
  private gsuit!: Loop;
  private roll!: Loop;
  // other jets and missiles, in three dimensions
  private slots: Slot[] = [];
  private mslots: MissileSlot[] = [];
  private sonicB!: AudioBuffer;
  /** breaking the sound barrier (the jet's own) */
  private barrierB!: AudioBuffer;
  /** the sonic boom's own bus: the SONIC BOOM volume in the settings, apart from the other effects */
  private boomBus!: GainNode;
  private crackSB!: AudioBuffer;
  private boomBufs: AudioBuffer[] = [];
  // the cockpit: the airframe's low resonance, the warning duck
  private cabinRes!: BiquadFilterNode;
  private duck!: GainNode;
  private howl!: Loop;
  private creakT = 0;
  /** the Dune Sea: seconds to the next creak of metal from a wreck somewhere out in the sand */
  private desertCreakT = 14;
  // gun
  private gun: { src: AudioBufferSourceNode | null; gain: GainNode; filter: BiquadFilterNode; rpm: number; firing: boolean };
  // warning tones (unchanged)
  private growl!: { osc: OscillatorNode; fm: GainNode; filter: BiquadFilterNode; gain: GainNode };
  private rwr!: { osc: OscillatorNode; filter: BiquadFilterNode; gain: GainNode };

  private voiceName = '';
  private lastAb = 0;
  private lastRpm = 0;
  private lastT = 0;
  private lastG = 1;
  private gRise = 0;
  private breathT = 0;
  private breathPhase = 0;
  private wasOnGround = true;
  private lastVs = 0;
  private seamDist = 0;
  private lastVoice = new Map<string, number>();
  /** the player's jet's warning system (tones, voice language, phrases) */
  private warnSet: WarningSet = warningSetFor('F15EX');

  constructor() {
    this.gun = { src: null, gain: null as unknown as GainNode, filter: null as unknown as BiquadFilterNode, rpm: 0, firing: false };
  }

  /** Must be called from a user gesture. */
  init(): void {
    if (this.ctx) {
      const c = this.ctx as AudioContext;
      if (c.state === 'suspended' && c.resume) void c.resume();
      return;
    }
    let ctx: AudioContext;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new Ctx();
    } catch {
      this.ctx = null;
      return;
    }
    this.initWith(ctx);
  }

  /** Build the whole graph on a context (an OfflineAudioContext for tests). */
  initWith(ctx: BaseAudioContext): void {
    this.ctx = ctx;
    const sr = ctx.sampleRate;

    // --- buffers: the bank the worker made while the menu was up, or (if it is not ready
    // yet, or in a test) made here and now ---
    const ready = takeBank();
    const bank = ready?.bank ?? synthBank(sr);
    const rate = ready?.sr ?? sr;
    const B = (k: string): AudioBuffer => {
      const chs = bank[k];
      const b = ctx.createBuffer(chs.length, Math.max(1, chs[0].length), rate);
      chs.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
      return b;
    };
    this.whiteB = B('white');
    this.pinkB = B('pink');
    this.brownB = B('brown');
    this.brown2B = B('brown2');
    this.turbSlow = B('turbSlow');
    this.turbFast = B('turbFast');
    this.jetB = B('jet');
    this.crackB = B('crack');
    this.abB = B('ab');
    this.windB = B('wind');
    this.rocketB = B('rocket');
    for (let i = 0; i < 3; i++) this.boomBufs.push(B('boom' + i));
    this.boomB = this.boomBufs[0];
    this.sonicB = B('sonic');
    this.crackSB = B('crackS');
    this.barrierB = B('barrier');

    // --- buses ---
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -9;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.22;
    this.limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(this.limiter);
    // everything heard from outside the canopy goes through the cabin filter
    this.cabin = ctx.createBiquadFilter();
    this.cabin.type = 'lowpass';
    this.cabin.frequency.value = 20000;
    this.cabin.Q.value = 0.5;
    // the airframe's own resonance: the roar felt through the seat and the floor
    this.cabinRes = ctx.createBiquadFilter();
    this.cabinRes.type = 'peaking';
    this.cabinRes.frequency.value = 85;
    this.cabinRes.Q.value = 1.1;
    this.cabinRes.gain.value = 0;
    // warnings and the voice duck the jet
    this.duck = ctx.createGain();
    this.cabin.connect(this.cabinRes).connect(this.duck).connect(this.master);
    this.engineBus = ctx.createGain();
    this.engineBus.connect(this.cabin);
    this.cabinBus = ctx.createGain();
    this.cabinBus.connect(this.duck);
    this.fxBus = ctx.createGain();
    this.fxBus.connect(this.master);
    this.boomBus = ctx.createGain();
    this.boomBus.gain.value = this.levels.sonicBoom;
    this.boomBus.connect(this.master);
    this.warnBus = ctx.createGain();
    this.warnBus.connect(this.master);
    this.uiBus = ctx.createGain();
    this.uiBus.connect(this.master);
    this.reverb = ctx.createConvolver();
    // (a convolver takes only a buffer at the context's own rate: resample the impulse to it if needed)
    if (rate === sr) this.reverb.buffer = B('reverb');
    else {
      const src = bank.reverb;
      const n = Math.floor((src[0].length * sr) / rate);
      const rb = ctx.createBuffer(src.length, Math.max(1, n), sr);
      src.forEach((c, ch) => {
        const d = rb.getChannelData(ch);
        const k = rate / sr;
        for (let i = 0; i < n; i++) {
          const x = i * k, i0 = Math.floor(x), f = x - i0;
          d[i] = (c[i0] ?? 0) * (1 - f) + (c[i0 + 1] ?? 0) * f;
        }
      });
      this.reverb.buffer = rb;
    }
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.5;
    this.reverbSend.connect(this.reverb).connect(this.fxBus);

    const loop = (buf: AudioBuffer, filters: [BiquadFilterType, number, number][], bus: AudioNode, rate = 1): Loop => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = rate;
      const f: BiquadFilterNode[] = [];
      let node: AudioNode = src;
      for (const [type, freq, q] of filters) {
        const b = ctx.createBiquadFilter();
        b.type = type;
        b.frequency.value = freq;
        b.Q.value = q;
        node.connect(b);
        node = b;
        f.push(b);
      }
      const gain = ctx.createGain();
      gain.gain.value = 0;
      node.connect(gain).connect(bus);
      src.start(ctx.currentTime + 0.01, Math.random() * buf.duration * 0.9);
      return { src, f, gain };
    };
    /** slow random modulation into an AudioParam (adds to its value) */
    const modulate = (buf: AudioBuffer, param: AudioParam, depth: number, rate = 1): GainNode => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = rate;
      const g = ctx.createGain();
      g.gain.value = depth;
      src.connect(g).connect(param);
      src.start(ctx.currentTime, Math.random() * buf.duration * 0.9);
      return g;
    };

    // --- own jet: exhaust ---
    this.roar = loop(this.jetB, [['lowpass', 8000, 0.6]], this.engineBus);
    this.body = loop(this.jetB, [['lowpass', 220, 0.8]], this.engineBus, 0.5);
    this.crack = loop(this.crackB, [['highpass', 300, 0.7], ['lowpass', 12000, 0.5]], this.engineBus);
    this.abRoar = loop(this.abB, [['lowpass', 1600, 0.6]], this.engineBus);
    this.abSub = loop(this.abB, [['lowpass', 95, 0.9]], this.engineBus, 0.5);

    // --- own jet: fan and compressor tones ---
    this.fanLp = ctx.createBiquadFilter();
    this.fanLp.type = 'lowpass';
    this.fanLp.frequency.value = 9000;
    const fanHp = ctx.createBiquadFilter();
    fanHp.type = 'highpass';
    fanHp.frequency.value = 220;
    this.fanGain = ctx.createGain();
    this.fanGain.gain.value = 0;
    fanHp.connect(this.fanLp).connect(this.fanGain).connect(this.engineBus);
    this.fanBpf = ctx.createOscillator();
    this.fanBuzz = ctx.createOscillator();
    this.fanBpfG = ctx.createGain();
    this.fanBuzzG = ctx.createGain();
    this.fanBpf.connect(this.fanBpfG).connect(fanHp);
    this.fanBuzz.connect(this.fanBuzzG).connect(fanHp);
    this.whine = ctx.createOscillator();
    this.whineLp = ctx.createBiquadFilter();
    this.whineLp.type = 'lowpass';
    this.whineLp.frequency.value = 16000;
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whine.connect(this.whineLp).connect(this.whineGain).connect(this.engineBus);
    for (const o of [this.fanBpf, this.fanBuzz, this.whine]) {
      this.spoolJitter.push(modulate(this.turbFast, o.frequency, 0, 0.5 + Math.random() * 0.3));
      o.start();
    }
    this.setVoice('F15EX');
    this.intake = loop(this.pinkB, [['bandpass', 1700, 0.9]], this.engineBus, 0.9);

    // --- airflow and airframe ---
    this.wind = loop(this.windB, [['bandpass', 600, 0.5]], this.engineBus);
    modulate(this.turbSlow, this.wind.f[0].frequency, 140, 0.5);
    this.whistle = loop(this.whiteB, [['bandpass', 3200, 7]], this.engineBus, 0.93);
    this.buffet = loop(this.brownB, [['lowpass', 70, 1.2]], this.engineBus, 1.3);
    this.buffetMod = modulate(this.turbFast, this.buffet.gain.gain, 0, 2.5);
    this.gearRumble = loop(this.brown2B, [['bandpass', 140, 0.8]], this.engineBus, 1.1);
    this.ecs = loop(this.whiteB, [['bandpass', 5200, 0.9]], this.cabinBus, 0.8);
    this.gsuit = loop(this.whiteB, [['bandpass', 2600, 0.6]], this.cabinBus, 0.7);
    this.roll = loop(this.brown2B, [['bandpass', 95, 0.9]], this.engineBus, 1.2);
    // the vortices off the strakes and leading edges howling at high angle of attack
    this.howl = loop(this.whiteB, [['bandpass', 1500, 14], ['bandpass', 1500, 6]], this.engineBus, 0.97);
    modulate(this.turbFast, this.howl.f[0].frequency, 60, 1.6);

    // --- the jets around you: four voices, each at its place in space ---
    for (let i = 0; i < 4; i++) {
      const sp = this.spot();
      const roar = loop(this.jetB, [['lowpass', 6000, 0.6]], sp.bus);
      const crack = loop(this.crackB, [['highpass', 300, 0.7], ['lowpass', 9000, 0.5]], sp.bus);
      const ab = loop(this.abB, [['lowpass', 1200, 0.6]], sp.bus);
      const fan = ctx.createOscillator();
      const fanGain = ctx.createGain();
      fanGain.gain.value = 0;
      const fhp = ctx.createBiquadFilter();
      fhp.type = 'highpass';
      fhp.frequency.value = 300;
      fan.connect(fhp).connect(fanGain).connect(sp.bus);
      fan.setPeriodicWave(this.wavesFor('F15EX').buzz);
      fan.start();
      const gg = ctx.createGain();
      gg.gain.value = 0;
      const gf = ctx.createBiquadFilter();
      gf.type = 'lowpass';
      gf.frequency.value = 6000;
      gg.connect(gf).connect(sp.bus);
      this.slots.push({ ...sp, id: -1, roar, crack, ab, fan, fanGain, type: 'F15EX', gun: { src: null, gain: gg, filter: gf, rpm: 0, firing: false }, lastClosing: 0, boomAt: -10, crackAt: 0 });
    }
    // --- the missiles around you ---
    for (let i = 0; i < 4; i++) {
      const sp = this.spot();
      const motor = loop(this.rocketB, [['lowpass', 8000, 0.6]], sp.bus);
      const coast = loop(this.whiteB, [['bandpass', 2600, 4]], sp.bus, 0.95);
      this.mslots.push({ ...sp, id: -1, motor, coast });
    }

    // --- gun ---
    const gg = ctx.createGain();
    gg.gain.value = 0;
    const gf = ctx.createBiquadFilter();
    gf.type = 'lowpass';
    gf.frequency.value = 8000;
    gg.connect(gf).connect(this.fxBus);
    const gs = ctx.createGain();
    gs.gain.value = 0.25;
    gg.connect(gs).connect(this.reverbSend);
    this.gun = { src: null, gain: gg, filter: gf, rpm: 0, firing: false };

    // --- Sidewinder growl: a triangle wave frequency-modulated by fast noise ---
    const go = ctx.createOscillator();
    go.type = 'triangle';
    go.frequency.value = 400;
    const fm = modulate(this.turbFast, go.frequency, 0, 6);
    const gfl = ctx.createBiquadFilter();
    gfl.type = 'lowpass';
    gfl.frequency.value = 2400;
    const ggn = ctx.createGain();
    ggn.gain.value = 0;
    go.connect(gfl).connect(ggn).connect(this.warnBus);
    go.start();
    this.growl = { osc: go, fm, filter: gfl, gain: ggn };

    // --- RWR / stall tone ---
    const ro = ctx.createOscillator();
    ro.type = this.warnSet.tones.wave;
    const rf = ctx.createBiquadFilter();
    rf.type = 'lowpass';
    rf.frequency.value = 2600;
    const rg = ctx.createGain();
    rg.gain.value = 0;
    ro.connect(rf).connect(rg).connect(this.warnBus);
    ro.start();
    this.rwr = { osc: ro, filter: rf, gain: rg };

    this.applyLevels();
  }

  /** An HRTF panner for a sound at a place around the listener; the level and the air are handled by hand. */
  private spot(): Spot {
    const ctx = this.ctx!;
    const pan = ctx.createPanner();
    pan.panningModel = 'HRTF';
    pan.distanceModel = 'inverse';
    pan.refDistance = 1;
    pan.rolloffFactor = 0;
    pan.positionX.value = 0;
    pan.positionY.value = 0;
    pan.positionZ.value = -50;
    pan.connect(this.fxBus);
    const bus = ctx.createGain();
    bus.connect(pan);
    return { pan, bus };
  }

  /** Move a spot to a listener-frame position (smoothly). */
  private place(sp: Spot, rel: [number, number, number], t: number, tc = 0.05): void {
    // the panner only needs the direction: keep it at a steady radius so the HRTF stays stable
    const d = Math.max(1, Math.hypot(rel[0], rel[1], rel[2]));
    const k = 50 / d;
    sp.pan.positionX.setTargetAtTime(rel[0] * k, t, tc);
    sp.pan.positionY.setTargetAtTime(rel[1] * k, t, tc);
    sp.pan.positionZ.setTargetAtTime(rel[2] * k, t, tc);
  }

  private wavesFor(type: string): ReturnType<typeof spoolWaves> {
    let w = this.waves.get(type);
    if (!w) {
      w = spoolWaves(this.ctx!, VOICES[type] ?? VOICES.F15EX, type);
      this.waves.set(type, w);
    }
    return w;
  }

  /** the player's jet's warning system: its tones' wave shape changes with it */
  private setWarningSet(type: string): void {
    const ws = warningSetFor(type);
    if (ws === this.warnSet) return;
    this.warnSet = ws;
    if (this.rwr) this.rwr.osc.type = ws.tones.wave;
  }

  private setVoice(type: string): void {
    if (type === this.voiceName || !this.ctx) return;
    this.voiceName = type;
    const w = this.wavesFor(type);
    this.fanBpf.setPeriodicWave(w.bpf);
    this.fanBuzz.setPeriodicWave(w.buzz);
    this.whine.setPeriodicWave(w.whine);
  }

  /** a flight on hold: the master is held at zero until it goes on */
  private paused = false;

  applyLevels(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // (new levels from the settings must not bring the sound back while the game is paused)
    this.master.gain.setTargetAtTime(this.muted || this.paused ? 0 : this.levels.master, t, 0.05);
    // blacked out: the jet drops to 10 % so the heartbeat comes through
    // (coming round it eases back up to exactly the set level, not with a jolt)
    const jet = this.levels.engine * (this.blackedOut ? 0.1 : 1);
    const tc = this.blackedOut ? 0.4 : this.waking ? 0.6 : 0.05;
    this.waking = false;
    this.engineBus.gain.cancelScheduledValues(t);
    this.cabinBus.gain.cancelScheduledValues(t);
    this.engineBus.gain.setTargetAtTime(jet, t, tc);
    this.cabinBus.gain.setTargetAtTime(jet, t, tc);
    this.fxBus.gain.setTargetAtTime(this.levels.effects, t, 0.05);
    this.boomBus.gain.setTargetAtTime(this.levels.sonicBoom ?? 0.9, t, 0.05);
    this.warnBus.gain.setTargetAtTime(this.levels.warnings, t, 0.05);
    this.uiBus.gain.setTargetAtTime(Math.max(0.3, this.levels.effects), t, 0.05);
  }

  private blackedOut = false;
  private waking = false;

  /** The pilot is out cold (G-LOC): duck the jet by 90 %; back to the set level on waking. */
  setBlackedOut(b: boolean): void {
    if (b === this.blackedOut) return;
    this.waking = !b;
    this.blackedOut = b;
    this.applyLevels();
  }

  /** the tab put away: everything stops (the frames stop, so nothing would move the sound on) */
  private hiddenStop = false;
  setHidden(h: boolean): void {
    const c = this.ctx as AudioContext | null;
    if (!c || typeof c.suspend !== 'function') return;
    if (h && c.state === 'running') {
      this.hiddenStop = true;
      void c.suspend().catch(() => undefined);
    } else if (!h && this.hiddenStop) {
      this.hiddenStop = false;
      void c.resume().catch(() => undefined);
    }
  }

  setPaused(p: boolean): void {
    this.paused = p;
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(p || this.muted ? 0 : this.levels.master, this.ctx.currentTime, 0.08);
  }

  // -------------------------------------------------------------------------
  // Continuous flight sound
  // -------------------------------------------------------------------------

  updateFlight(s: FlightSound): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dt = Math.min(0.1, Math.max(0, t - this.lastT)) || 1 / 60;
    this.lastT = t;
    const type = s.type && VOICES[s.type] ? s.type : this.voiceName || 'F15EX';
    this.setVoice(type);
    this.setWarningSet(type);
    const v = VOICES[type];
    const on = s.alive ? 1 : 0;
    // (Santa's sleigh has no engine: only the air and the bells)
    const eon = s.noEngine ? 0 : on;
    const rpm = clamp01(s.rpm);
    const ab = clamp01(s.ab);
    const cockpit = s.inCockpit;
    const P = (p: AudioParam, val: number, tc = 0.09) => p.setTargetAtTime(val, t, tc);

    // where the listener is: the roar and crackle beam aft (loudest ~140 deg off the nose), the tones forward
    const aspect = cockpit ? 0 : s.camAspect ?? -0.8;
    const rear = clamp01((0.25 - aspect) / 1.1);
    const front = clamp01((aspect + 0.2) / 1.0);
    const dist = cockpit ? 0 : s.camDist ?? 30;
    const dk = 1 / (1 + Math.max(0, dist - 18) / 60);
    const absorb = Math.max(500, 20000 / (1 + dist / 350));
    const n1 = 0.3 + 0.7 * rpm;
    const n2 = 0.62 + 0.38 * rpm;
    const mach = s.mach ?? s.tas / 300;
    const r2 = rpm * rpm;

    // the canopy, and the airframe's resonance felt through the seat
    P(this.cabin.frequency, cockpit ? 2600 : 20000, 0.12);
    P(this.cabinRes.gain, cockpit ? 7 : 0, 0.12);
    // past Mach 1 a camera ahead of the shock cone hears nothing of the jet
    const cone = mach > 1 ? Math.sqrt(1 - 1 / (mach * mach)) : 2;
    const zone = cockpit || aspect < cone + 0.03 ? 1 : 0;
    // the outdoor reverb grows toward the ground
    P(this.reverbSend.gain, 0.3 + 0.45 * clamp01(1 - (s.agl ?? 1000) / 500), 0.3);

    // --- exhaust ---
    const rate = v.roar * (0.82 + 0.26 * rpm) * (1 - 0.08 * ab);
    P(this.roar.src.playbackRate, rate, 0.25);
    P(this.body.src.playbackRate, rate * 0.5, 0.25);
    if (cockpit) {
      // through the airframe: a deep, felt roar (quieter once the jet outruns its own noise)
      const sup = mach > 1 ? 0.7 : 1;
      P(this.roar.gain.gain, eon * (0.03 + 0.16 * r2) * (1 + 0.5 * ab) * sup);
      P(this.roar.f[0].frequency, 480, 0.2);
      P(this.body.gain.gain, eon * (0.07 + 0.22 * r2) * (1 + 0.4 * ab));
      P(this.crack.gain.gain, eon * v.crackle * CRACKLE * 0.05 * ab);
      P(this.crack.f[1].frequency, 1400, 0.2);
    } else {
      const roarG = eon * zone * (0.05 + 0.55 * r2) * (0.25 + 0.75 * rear) * dk * (1 + 0.3 * ab);
      P(this.roar.gain.gain, roarG);
      P(this.roar.f[0].frequency, Math.min(absorb, 1300 + 7000 * Math.pow(rpm, 1.5) + 3000 * ab), 0.2);
      P(this.body.gain.gain, eon * zone * (0.08 + 0.35 * r2) * (0.5 + 0.5 * rear) * dk);
      // crackle: only near full power, violently in reheat, beamed aft
      P(this.crack.gain.gain, eon * zone * v.crackle * CRACKLE * (0.35 * Math.pow(rpm, 4) + 0.8 * ab) * Math.pow(0.15 + 0.85 * rear, 1.3) * dk);
      P(this.crack.f[1].frequency, Math.min(absorb, 12000), 0.2);
    }

    // --- afterburner ---
    const abW = eon * ab * v.ab;
    P(this.abRoar.gain.gain, abW * (cockpit ? 0.42 : 0.9 * zone * (0.5 + 0.5 * rear) * dk), 0.12);
    P(this.abRoar.f[0].frequency, cockpit ? 340 : Math.min(absorb, 900 + 900 * ab), 0.2);
    P(this.abSub.gain.gain, abW * (cockpit ? 0.6 : 0.6 * zone * dk), 0.12);
    if (eon && ab > 0.08 && this.lastAb <= 0.08) this.abLight(cockpit ? 0.45 : dk * (0.5 + 0.5 * rear));
    if (eon && ab <= 0.04 && this.lastAb > 0.04) this.abOff(cockpit ? 0.4 : dk * (0.4 + 0.6 * rear));
    this.lastAb = ab;

    // --- fan and compressor: the tones ride on the spool speeds ---
    const f1 = v.n1 * n1;
    const f2 = v.n2 * n2;
    P(this.fanBpf.frequency, f1, 0.35);
    P(this.fanBuzz.frequency, f1, 0.35);
    P(this.whine.frequency, f2, 0.4);
    this.spoolJitter[0].gain.setTargetAtTime(f1 * 0.003, t, 0.2);
    this.spoolJitter[1].gain.setTargetAtTime(f1 * 0.003, t, 0.2);
    this.spoolJitter[2].gain.setTargetAtTime(f2 * 0.002, t, 0.2);
    // the fan tips go supersonic above ~85 % N1: the clean tone turns into the buzz-saw
    const buzz = clamp01((n1 - 0.78) / 0.18);
    P(this.fanBpfG.gain, 1 - 0.7 * buzz, 0.2);
    P(this.fanBuzzG.gain, 0.2 + 0.9 * buzz, 0.2);
    if (cockpit) {
      P(this.fanGain.gain, eon * v.whine * 0.011 * (0.4 + 0.6 * n1), 0.2);
      P(this.fanLp.frequency, 2400, 0.2);
      P(this.whineGain.gain, eon * v.whine * 0.006, 0.2);
      P(this.whineLp.frequency, 6000, 0.2);
      P(this.intake.gain.gain, eon * 0.02 * r2, 0.2);
    } else {
      P(this.fanGain.gain, eon * zone * v.whine * (0.02 + 0.05 * n1) * (0.15 + 0.85 * front) * dk, 0.2);
      P(this.fanLp.frequency, Math.min(absorb, 11000), 0.2);
      // the compressor whine stands out at idle, drowned by the roar at power
      P(this.whineGain.gain, eon * zone * v.whine * 0.02 * (0.2 + 0.8 * front) * dk * (1.25 - 0.55 * rpm), 0.2);
      P(this.whineLp.frequency, Math.min(absorb, 16000), 0.2);
      P(this.intake.gain.gain, eon * zone * 0.07 * r2 * front * dk, 0.2);
    }
    // spool-up swell of the roar
    if (eon && rpm - this.lastRpm > 0.012) this.roar.gain.gain.setTargetAtTime((0.05 + 0.55 * r2) * (cockpit ? 0.25 : dk), t, 0.05);
    this.lastRpm = rpm;

    // --- airflow ---
    const q = Math.min(1.4, s.qbar / 55000);
    // the Dune Sea: a quiet wind over the sand always there under it, louder in a sandstorm and
    // near the ground (outside; in the cockpit only a whisper of it gets through)
    const desert = activeMap.id === 'dune' ? (0.035 + 0.12 * WEATHER_NOW.dust) * (0.4 + 0.6 * clamp01(1 - (s.agl ?? 1000) / 1500)) * (cockpit ? 0.25 : 1) : 0;
    if (cockpit) {
      // the air tearing past the canopy dominates the cockpit at speed
      P(this.wind.gain.gain, Math.max(on * Math.min(1.2, q) * 0.42, desert), 0.15);
      P(this.wind.f[0].frequency, 350 + Math.min(2600, s.tas * 3.6), 0.2);
    } else {
      const flow = on * q * (0.06 + 0.08 * front);
      P(this.wind.gain.gain, Math.max(flow, desert), 0.15);
      P(this.wind.f[0].frequency, flow > desert ? 300 + Math.min(3000, s.tas * 4.2) : 420, 0.2);
    }
    // and now and then, low and slow or on the ground, the creak of sun-hot metal in a wreck
    if (desert > 0 && (s.onGround || ((s.agl ?? 1000) < 300 && s.tas < 90))) {
      this.desertCreakT -= dt;
      if (this.desertCreakT <= 0) {
        this.desertCreakT = 10 + Math.random() * 16;
        this.creak(0.12 + 0.1 * Math.random());
      }
    }
    P(this.whistle.gain.gain, on * (cockpit ? 0.018 : 0.005) * clamp01((mach - 0.6) * 2) * q, 0.3);
    P(this.whistle.f[0].frequency, 2400 + mach * 1400, 0.3);
    const aoaDeg = ((s.aoa ?? 0) * 180) / Math.PI;
    const g = s.g ?? 1;
    const buff = s.buffet !== undefined ? s.buffet * 1.25 + clamp01((g - 7) / 3) * 0.2 : clamp01((aoaDeg - 14) / 12) * 0.8 + clamp01((g - 6) / 4) * 0.5 + (s.speedbrake ? 0.25 : 0);
    const buffG = on * Math.min(1, buff) * Math.min(1, q * 1.5) * (cockpit ? 0.85 : 0.35);
    P(this.buffet.gain.gain, buffG * 0.6, 0.08);
    P(this.buffetMod.gain, buffG * 0.55, 0.08);
    P(this.gearRumble.gain.gain, on * (s.gear ?? 0) * Math.min(1, q * 3) * (cockpit ? 0.32 : 0.14), 0.2);
    P(this.ecs.gain.gain, cockpit && on ? 0.007 : 0, 0.3);
    // the vortex howl: the strakes' and leading edges' vortices sing above ~14 deg, rising with speed
    const strakes = type === 'F16C' || type === 'FA18EF' || type === 'TYPHOON' || type === 'SU35' || type === 'SU57' || type === 'MIG31' || type === 'RAFALE' || type === 'J20' ? 1 : 0.55;
    const howlK = on * strakes * clamp01((aoaDeg - 13) / 9) * Math.min(1, q * 1.4) * (cockpit ? 0.045 : 0.02 * (0.3 + 0.7 * front) * dk * zone);
    P(this.howl.gain.gain, howlK, 0.12);
    const howlF = 900 + Math.min(2200, s.tas * 3.2) + aoaDeg * 25;
    P(this.howl.f[0].frequency, howlF, 0.15);
    P(this.howl.f[1].frequency, howlF, 0.15);
    // the airframe creaking under G
    if (cockpit && on && g > 5) {
      this.creakT -= dt * (g - 4.5) * 0.9;
      if (this.creakT <= 0) {
        this.creakT = 0.3 + Math.random() * 1.1;
        this.creak(clamp01((g - 5) / 4));
      }
    }

    // --- G-suit: the bladders inflate as the G comes on, then meter a steady hiss ---
    const rise = Math.max(0, (g - this.lastG) / dt);
    this.lastG = g;
    this.gRise += (rise - this.gRise) * Math.min(1, dt * 8);
    const gs = cockpit && on && g > 1.6 ? clamp01(this.gRise / 4) * 0.05 + clamp01((g - 3.5) / 4) * 0.008 : 0;
    P(this.gsuit.gain.gain, gs, 0.05);

    // --- oxygen regulator: breathing in the mask, faster under G ---
    if (cockpit && on) {
      this.breathT += dt;
      const period = Math.max(1.7, Math.min(4.4, 4.4 - 0.4 * (g - 1)));
      if (this.breathPhase === 0 && this.breathT >= period) {
        this.breathT = 0;
        this.breathPhase = 1;
        this.breath(true, g);
      } else if (this.breathPhase === 1 && this.breathT >= period * 0.42) {
        this.breathPhase = 0;
        this.breath(false, g);
      }
    }

    // --- on the ground: tyres, runway seams, touchdown ---
    const ground = !!s.onGround;
    const gsp = s.gs ?? 0;
    if (!ground) this.lastVs = s.vs ?? this.lastVs;
    P(this.roll.gain.gain, on && ground ? Math.min(1, gsp / 80) * (cockpit ? 0.3 : 0.18) : 0, 0.1);
    if (on && ground && gsp > 4) {
      this.seamDist += gsp * dt;
      if (this.seamDist > 22) {
        this.seamDist = 0;
        this.seam(Math.min(1, gsp / 80) * (cockpit ? 1 : 0.6));
      }
    }
    if (on && ground && !this.wasOnGround && gsp > 25) this.touchdown(Math.min(1, Math.max(0, -this.lastVs) / 4), Math.min(1, gsp / 80), cockpit);
    this.wasOnGround = ground;

    // --- the jets and missiles around you ---
    this.updateOthers(s);
    this.updateMissiles(s);

    // --- gun ---
    this.updateGun(s.gunFiring && s.alive, s.gunRpm, cockpit);

    // --- Sidewinder growl ---
    const gw = this.growl;
    if (s.tone === 'lock') {
      gw.osc.frequency.setTargetAtTime(1180, t, 0.03);
      gw.fm.gain.setTargetAtTime(35, t, 0.03);
      gw.filter.frequency.setTargetAtTime(3200, t, 0.05);
      gw.gain.gain.setTargetAtTime(0.075, t, 0.03);
    } else if (s.tone === 'search') {
      gw.osc.frequency.setTargetAtTime(390, t, 0.05);
      gw.fm.gain.setTargetAtTime(140, t, 0.05);
      gw.filter.frequency.setTargetAtTime(1300, t, 0.05);
      gw.gain.gain.setTargetAtTime(0.05, t, 0.05);
    } else gw.gain.gain.setTargetAtTime(0, t, 0.03);

    // --- RWR / stall ---
    // (each jet's own tones: warningSets.ts)
    const tones = this.warnSet.tones;
    let rOn = false;
    let rf = 1000;
    if (s.rwr === 'missile' || s.rwr === 'lock') {
      const st = toneAt(s.rwr === 'missile' ? tones.missile : tones.lock, t);
      rOn = st.on;
      rf = st.f;
    }
    if (s.stall && !rOn && s.alive) {
      const st = toneAt(tones.stall, t);
      rOn = st.on;
      rf = st.f;
    }
    this.rwr.osc.frequency.setTargetAtTime(rf, t, 0.004);
    this.rwr.gain.gain.setTargetAtTime(rOn ? 0.045 : 0, t, 0.006);

    // --- the warnings and the voice take the jet down while they speak ---
    let speaking = false;
    try {
      speaking = !!window.speechSynthesis?.speaking;
    } catch {
      speaking = false;
    }
    const duck = rOn || s.tone === 'lock' || s.rwr === 'missile' || speaking ? 0.55 : 1;
    this.duck.gain.setTargetAtTime(duck, t, duck < 1 ? 0.05 : 0.25);
  }

  /** A creak of the airframe under G: a thin groan of metal and a tick of a panel. */
  private creak(k: number): void {
    const f = 380 + Math.random() * 500;
    this.tone(f, f * (0.75 + Math.random() * 0.4), 0.05 + Math.random() * 0.09, 0.006 + 0.012 * k, 'sawtooth', 0, this.cabinBus, 2200);
    this.burst(this.whiteB, { type: 'bandpass', f0: 1600 + Math.random() * 1500, f1: 1200, q: 7, dur: 0.03, vol: 0.02 + 0.03 * k, bus: this.cabinBus });
  }

  /** Up to four jets near the listener, each at its place in space with its own Doppler-shifted, beamed sound, its gun and its sonic boom. */
  private updateOthers(s: FlightSound): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    let list = s.others;
    if (!list && s.flybyDist !== undefined && s.flybyDist < 3500)
      list = [{ id: 0, dist: s.flybyDist, closing: s.flybyClosing ?? 0, pan: 0, aspect: (s.flybyClosing ?? 0) > 0 ? 0.8 : -0.8, ab: s.flybyAb ?? 0, rpm: 0.9, type: 'F15EX' }];
    list = (list ?? []).filter((o) => o.dist < 3500).slice(0, this.slots.length);
    // keep each jet in the slot it already has, so nothing jumps
    const free = this.slots.filter((sl) => !list!.some((o) => o.id === sl.id));
    for (const o of list) {
      let sl = this.slots.find((x) => x.id === o.id);
      let fresh = false;
      if (!sl) {
        sl = free.shift();
        if (!sl) continue;
        sl.id = o.id;
        sl.lastClosing = o.closing;
        sl.boomAt = t;
        fresh = true;
      }
      if (sl.type !== o.type && VOICES[o.type]) {
        sl.type = o.type;
        sl.fan.setPeriodicWave(this.wavesFor(o.type).buzz);
      }
      const v = VOICES[sl.type] ?? VOICES.F15EX;
      const rel = o.rel ?? ([o.pan * o.dist, 0, -Math.sqrt(Math.max(0, 1 - o.pan * o.pan)) * o.dist] as [number, number, number]);
      this.place(sl, rel, t, fresh ? 0.001 : 0.05);
      const dop = Math.max(0.5, Math.min(2, 343 / Math.max(120, 343 - o.closing)));
      const rear = clamp01((0.25 - o.aspect) / 1.1);
      const front = clamp01((o.aspect + 0.2) / 1.0);
      const dk = (1 / (1 + o.dist / 40)) * clamp01((3500 - o.dist) / 800);
      const absorb = Math.max(250, 16000 / (1 + o.dist / 300));
      const rpm = clamp01(o.rpm);
      const mach = o.mach ?? 0;
      // ahead of a supersonic jet's shock cone there is nothing to hear yet
      const cone = mach > 1 ? Math.sqrt(1 - 1 / (mach * mach)) : 2;
      const zone = o.aspect > cone + 0.03 ? 0 : 1;
      const rate = v.roar * (0.84 + 0.22 * rpm) * dop;
      sl.roar.src.playbackRate.setTargetAtTime(rate, t, 0.06);
      sl.crack.src.playbackRate.setTargetAtTime(dop, t, 0.06);
      sl.ab.src.playbackRate.setTargetAtTime(dop, t, 0.06);
      sl.roar.gain.gain.setTargetAtTime(zone * dk * (0.1 + 0.6 * rpm * rpm) * (0.3 + 0.7 * rear) * (1 + 0.4 * o.ab), t, 0.06);
      sl.roar.f[0].frequency.setTargetAtTime(absorb, t, 0.08);
      sl.crack.gain.gain.setTargetAtTime(zone * dk * v.crackle * CRACKLE * (0.3 * Math.pow(rpm, 4) + 0.9 * o.ab) * Math.pow(0.1 + 0.9 * rear, 1.3), t, 0.06);
      sl.crack.f[1].frequency.setTargetAtTime(Math.min(absorb, 10000), t, 0.08);
      sl.ab.gain.gain.setTargetAtTime(zone * dk * o.ab * v.ab * 0.8 * (0.5 + 0.5 * rear), t, 0.06);
      sl.ab.f[0].frequency.setTargetAtTime(Math.min(absorb, 1400), t, 0.08);
      sl.fan.frequency.setTargetAtTime(v.n1 * (0.3 + 0.7 * rpm) * dop, t, 0.06);
      sl.fanGain.gain.setTargetAtTime(zone * dk * v.whine * 0.05 * front * (0.3 + 0.7 * rpm) * clamp01(absorb / 3000), t, 0.06);
      // the sonic boom: the shock cone sweeps over the listener as the jet passes
      if (!fresh && mach > 1.02 && sl.lastClosing > 0 && o.closing <= 0 && o.dist < 3000 && t - sl.boomAt > 3) {
        sl.boomAt = t;
        this.sonicBoom(o.dist, rel, mach);
      }
      sl.lastClosing = o.closing;
      // its gun, and the rounds that come past when it is aimed this way
      this.slotGun(sl, !!o.firing, o.gunRpm ?? 6000, dk, absorb);
      if (o.firing && o.aspect > 0.965 && o.dist < 900 && t > sl.crackAt) {
        sl.crackAt = t + 0.08 + Math.random() * 0.25;
        this.roundCrack(o.dist);
      }
    }
    for (const sl of free) {
      sl.id = -1;
      for (const l of [sl.roar, sl.crack, sl.ab]) l.gain.gain.setTargetAtTime(0, t, 0.15);
      sl.fanGain.gain.setTargetAtTime(0, t, 0.15);
      this.slotGun(sl, false, 6000, 0, 1000);
    }
  }

  /** Another jet's gun, heard from where it is. */
  private slotGun(sl: Slot, firing: boolean, rpm: number, dk: number, absorb: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const g = sl.gun;
    g.filter.frequency.setTargetAtTime(Math.min(absorb, 7000), t, 0.05);
    if (firing) g.gain.gain.setTargetAtTime(0.9 * dk, t, 0.03);
    if (firing && (!g.firing || g.rpm !== rpm)) {
      const key = Math.round(rpm / 50) * 50;
      let buf = this.gunBufs.get(key);
      if (!buf) {
        buf = gunLoop(ctx, key);
        this.gunBufs.set(key, buf);
      }
      g.src?.stop();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(g.gain);
      src.start(t, Math.random() * buf.duration * 0.9);
      g.src = src;
      g.rpm = rpm;
    } else if (!firing && g.firing) {
      g.gain.gain.setTargetAtTime(0, t, 0.03);
      g.src?.stop(t + 0.2);
      g.src = null;
    }
    g.firing = firing;
  }

  /** A round aimed this way snapping past: a supersonic crack, somewhere close by. */
  private roundCrack(dist: number): void {
    const v = 0.35 / (1 + dist / 400);
    const rel: [number, number, number] = [(Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 6];
    this.play(this.crackSB, { vol: v, rate: 0.9 + Math.random() * 0.25, rel, reverb: 0.2 });
  }

  /** The shock cone of a supersonic jet passing: the double crack, deepened and muffled with distance. */
  sonicBoom(dist: number, rel?: [number, number, number], mach = 1.3): void {
    if (!this.ctx || this.levels.sonicBoom < 0.01) return;
    const v = Math.min(1, 1.6 / (1 + dist / 300)) * Math.min(1, 0.7 + 0.3 * (mach - 1));
    if (v < 0.01) return;
    const lp = Math.max(200, 12000 / (1 + dist / 300));
    // (on the boom bus: the SONIC BOOM volume sets it; its reverb tail follows that level)
    this.play(this.sonicB, { vol: v, delay: Math.min(4, dist / 343), rate: Math.max(0.7, 1.05 - dist / 6000), lp, rel, reverb: 0.5 * Math.min(1, this.levels.sonicBoom), bus: this.boomBus });
  }

  /**
   * The player's jet breaks the sound barrier (k 1: speeding up through Mach 1; less on the way back
   * down): a thunderclap, the crack and blast and then the thunder rolling away. In the cockpit the canopy
   * takes only the top off; from outside it is all there. The SONIC BOOM volume sets its level; 0 is silent.
   */
  barrierBreak(k = 1, cockpit = true): void {
    if (!this.ctx || this.levels.sonicBoom < 0.01) return;
    const v = Math.min(1.35, 0.55 + 0.8 * k);
    this.play(this.barrierB, { vol: v, lp: cockpit ? 7000 : 16000, bus: this.boomBus });
  }

  /** Up to four missiles near the listener: the motor tearing past, then the coasting airframe's whistle. */
  private updateMissiles(s: FlightSound): void {
    const t = this.ctx!.currentTime;
    const list = (s.missiles ?? []).filter((m) => m.dist < 2500).slice(0, this.mslots.length);
    const free = this.mslots.filter((sl) => !list.some((m) => m.id === sl.id));
    for (const m of list) {
      let sl = this.mslots.find((x) => x.id === m.id);
      let fresh = false;
      if (!sl) {
        sl = free.shift();
        if (!sl) continue;
        sl.id = m.id;
        fresh = true;
      }
      this.place(sl, m.rel, t, fresh ? 0.001 : 0.04);
      const dop = Math.max(0.4, Math.min(2.5, 343 / Math.max(100, 343 - m.closing)));
      const dk = (1 / (1 + m.dist / 25)) * clamp01((2500 - m.dist) / 600);
      const absorb = Math.max(300, 14000 / (1 + m.dist / 250));
      sl.motor.src.playbackRate.setTargetAtTime(dop * 1.05, t, 0.04);
      sl.motor.gain.gain.setTargetAtTime(m.motor ? dk * 0.9 : 0, t, m.motor ? 0.04 : 0.12);
      sl.motor.f[0].frequency.setTargetAtTime(absorb, t, 0.06);
      // the coasting missile: a thin shriek of its fins and body at Mach 2 and more
      sl.coast.gain.gain.setTargetAtTime(dk * 0.12 * clamp01((m.mach - 0.8) / 1.5), t, 0.05);
      sl.coast.f[0].frequency.setTargetAtTime(Math.min(absorb, 2000 + 900 * m.mach) * dop, t, 0.05);
    }
    for (const sl of free) {
      sl.id = -1;
      sl.motor.gain.gain.setTargetAtTime(0, t, 0.1);
      sl.coast.gain.gain.setTargetAtTime(0, t, 0.1);
    }
  }

  private updateGun(firing: boolean, rpm: number, cockpit: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const g = this.gun;
    // in the cockpit the gun is felt through the airframe as much as heard
    g.filter.frequency.setTargetAtTime(cockpit ? 2400 : 8500, t, 0.05);
    const rotary = rpm > 3000;
    if (firing && !g.firing) {
      const key = Math.round(rpm / 50) * 50;
      let buf = this.gunBufs.get(key);
      if (!buf) {
        buf = gunLoop(ctx, key);
        this.gunBufs.set(key, buf);
      }
      g.src?.stop();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      // the M61 spins up to its full rate in about a third of a second
      if (rotary) {
        src.playbackRate.setValueAtTime(0.6, t);
        src.playbackRate.linearRampToValueAtTime(1, t + 0.32);
        this.tone(160, 420, 0.32, 0.018, 'sawtooth', 0, this.fxBus, 1200);
      }
      src.connect(g.gain);
      src.start(t);
      g.src = src;
      g.gain.gain.cancelScheduledValues(t);
      g.gain.gain.setTargetAtTime(cockpit ? 0.55 : 0.75, t, 0.01);
    } else if (!firing && g.firing) {
      g.gain.gain.cancelScheduledValues(t);
      g.gain.gain.setTargetAtTime(0, t + 0.02, 0.03);
      const src = g.src;
      if (src) {
        if (rotary) src.playbackRate.linearRampToValueAtTime(0.55, t + 0.15);
        src.stop(t + 0.3);
      }
      g.src = null;
      // spin-down: the barrels and drive whirring to a stop
      if (rotary) this.tone(420, 150, 0.45, 0.022, 'sawtooth', 0, this.fxBus, 900);
    }
    g.firing = firing;
  }

  // -------------------------------------------------------------------------
  // One-shot building blocks
  // -------------------------------------------------------------------------

  /** Filtered noise burst with an attack / exponential decay and a sweeping filter. */
  private burst(
    buf: AudioBuffer,
    o: { type: BiquadFilterType; f0: number; f1: number; q?: number; dur: number; vol: number; attack?: number; delay?: number; rate?: number; rate1?: number; bus?: AudioNode; reverb?: number },
  ): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + (o.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = buf.duration < o.dur + 0.1;
    src.playbackRate.setValueAtTime(o.rate ?? 1, t);
    if (o.rate1 !== undefined) src.playbackRate.exponentialRampToValueAtTime(o.rate1, t + o.dur);
    const f = ctx.createBiquadFilter();
    f.type = o.type;
    f.Q.value = o.q ?? 0.7;
    f.frequency.setValueAtTime(o.f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
    const g = ctx.createGain();
    const a = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.dur);
    src.connect(f).connect(g).connect(o.bus ?? this.fxBus);
    if (o.reverb) {
      const s = ctx.createGain();
      s.gain.value = o.reverb;
      g.connect(s).connect(this.reverbSend);
    }
    src.start(t, Math.random() * Math.max(0, buf.duration - o.dur - a - 0.05));
    src.stop(t + a + o.dur + 0.05);
  }

  /** Play a rendered one-shot buffer: rate glide, lowpass glide, fade-out, stereo position, reverb. */
  private play(
    buf: AudioBuffer,
    o: { vol: number; delay?: number; rate?: number; rate1?: number; lp?: number; lp1?: number; dur?: number; fade?: number; pan?: number; rel?: [number, number, number]; reverb?: number; bus?: AudioNode; offset?: number },
  ): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + (o.delay ?? 0);
    const dur = o.dur ?? buf.duration;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = dur > buf.duration - (o.offset ?? 0);
    src.playbackRate.setValueAtTime(o.rate ?? 1, t);
    if (o.rate1 !== undefined) src.playbackRate.exponentialRampToValueAtTime(o.rate1, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 0.6;
    f.frequency.setValueAtTime(o.lp ?? 20000, t);
    if (o.lp1 !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(40, o.lp1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0001, o.vol), t);
    if (o.fade !== undefined) {
      g.gain.setValueAtTime(Math.max(0.0001, o.vol), t + Math.max(0, dur - o.fade));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    let node: AudioNode = src.connect(f).connect(g);
    if (o.rel) {
      // at its place around the listener (the direction only: the level is in `vol`)
      const p = ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 1;
      p.rolloffFactor = 0;
      const d = Math.max(1, Math.hypot(o.rel[0], o.rel[1], o.rel[2]));
      const k = 50 / d;
      p.positionX.value = o.rel[0] * k;
      p.positionY.value = o.rel[1] * k;
      p.positionZ.value = o.rel[2] * k;
      node = node.connect(p);
    } else if (o.pan !== undefined && o.pan !== 0) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      node = node.connect(p);
    }
    node.connect(o.bus ?? this.fxBus);
    if (o.reverb) {
      const s = ctx.createGain();
      s.gain.value = o.reverb;
      node.connect(s).connect(this.reverbSend);
    }
    src.start(t, o.offset ?? 0);
    src.stop(t + dur + 0.05);
  }

  /** A pitched tone with a glide and decay. */
  private tone(f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', delay = 0, bus?: AudioNode, lp?: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node: AudioNode = o;
    if (lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lp;
      node = o.connect(f);
    }
    node.connect(g).connect(bus ?? this.fxBus);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  /** Reheat light-off: a deep thump as the fuel catches, then the stages lighting one after another. */
  private abLight(vol: number): void {
    this.tone(62, 30, 0.55, 0.5 * vol, 'sine', 0, this.engineBus);
    this.burst(this.brown2B, { type: 'lowpass', f0: 650, f1: 90, dur: 0.65, vol: 0.55 * vol, attack: 0.015, bus: this.engineBus });
    for (const [d, k] of [
      [0.09, 0.45],
      [0.19, 0.35],
      [0.3, 0.25],
    ]) {
      this.burst(this.brownB, { type: 'lowpass', f0: 420, f1: 110, dur: 0.22, vol: k * vol, attack: 0.01, delay: d, bus: this.engineBus });
    }
  }

  /** Reheat cancelled: a soft pop and the roar dropping away. */
  private abOff(vol: number): void {
    this.burst(this.brownB, { type: 'lowpass', f0: 380, f1: 90, dur: 0.2, vol: 0.28 * vol, attack: 0.006, bus: this.engineBus });
  }

  /** One breath through the oxygen regulator: the demand valve's hiss on the way in, the exhalation valve on the way out. */
  private breath(inhale: boolean, g: number): void {
    const k = 1 + clamp01((g - 3) / 5) * 0.8;
    if (inhale) {
      this.tone(2400, 2200, 0.02, 0.004, 'square', 0, this.cabinBus, 4000);
      this.burst(this.pinkB, { type: 'bandpass', f0: 1500, f1: 2300, q: 0.8, dur: 0.8, vol: 0.02 * k, attack: 0.3, bus: this.cabinBus });
    } else {
      this.burst(this.pinkB, { type: 'bandpass', f0: 900, f1: 520, q: 0.9, dur: 0.65, vol: 0.013 * k, attack: 0.08, bus: this.cabinBus });
      this.tone(1700, 1500, 0.015, 0.003, 'square', 0.05, this.cabinBus, 3000);
    }
  }

  /** A runway expansion joint under the wheels. */
  private seam(vol: number): void {
    this.tone(75, 45, 0.09, 0.22 * vol, 'sine', 0, this.engineBus);
    this.burst(this.brownB, { type: 'lowpass', f0: 500, f1: 120, dur: 0.08, vol: 0.18 * vol, bus: this.engineBus });
  }

  /** Main wheels touching down: tyre chirps and the thump into the struts. */
  private touchdown(sink: number, speed: number, cockpit: boolean): void {
    const v = cockpit ? 0.6 : 1;
    for (const d of [0, 0.045]) {
      this.burst(this.whiteB, { type: 'bandpass', f0: 1900, f1: 1100, q: 2.2, dur: 0.16, vol: 0.12 * speed * v, delay: d, bus: this.engineBus });
      this.tone(1150, 780, 0.14, 0.03 * speed * v, 'sawtooth', d, this.engineBus, 2600);
    }
    this.tone(70, 35, 0.35, (0.2 + 0.5 * sink) * (cockpit ? 1 : 0.7), 'sine', 0.02, this.engineBus);
    this.burst(this.brown2B, { type: 'lowpass', f0: 600, f1: 90, dur: 0.35, vol: (0.2 + 0.4 * sink) * v, bus: this.engineBus });
  }

  // -------------------------------------------------------------------------
  // Public one-shots (same API the game has always used)
  // -------------------------------------------------------------------------

  /** Beep on the warning bus, with a soft envelope. */
  beep(freq: number, dur: number, vol = 0.08, type: OscillatorType = 'sine', delay = 0): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = Math.min(9000, freq * 3.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.setValueAtTime(vol, t + Math.max(0.007, dur - 0.015));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.warnBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** Missile off the rail: the launcher's clunk, the motor lighting with a crack, then the rocket tearing away. */
  missileLaunch(own: boolean, distance: number, rel?: [number, number, number]): void {
    if (!this.ctx) return;
    const v = own ? 1 : Math.max(0.02, 0.7 / (1 + distance / 250));
    const d = own ? 0 : Math.min(3, distance / 343);
    const absorb = own ? 16000 : Math.max(300, 16000 / (1 + distance / 300));
    if (own) {
      this.tone(120, 55, 0.12, 0.35, 'sine');
      this.burst(this.whiteB, { type: 'bandpass', f0: 2600, f1: 1200, q: 2, dur: 0.04, vol: 0.35 });
    }
    // ignition crack and the thump of the motor catching
    this.burst(this.whiteB, { type: 'highpass', f0: 1500, f1: 700, q: 0.7, dur: 0.07, vol: 0.5 * v * Math.min(1, absorb / 4000), delay: d + 0.03 });
    this.burst(this.brownB, { type: 'lowpass', f0: 500, f1: 70, dur: 0.5, vol: 0.5 * v, attack: 0.01, delay: d + 0.03 });
    // the motor: a harsh crackling roar, pitch and brightness falling away as it pulls away
    this.play(this.rocketB, { vol: 0.85 * v, delay: d + 0.03, rate: 1.1, rate1: 0.72, lp: Math.min(absorb, 11000), lp1: Math.min(absorb, 2200), dur: 3.2, fade: 2.2, reverb: 0.35, offset: Math.random() * 1.5, rel: own ? undefined : rel });
  }

  /** Explosion: blast wave, fireball, rolling rumble, debris and echoes -- delayed, deepened and muffled with distance. */
  explosion(distance: number, size = 1, rel?: [number, number, number]): void {
    if (!this.ctx) return;
    const d = Math.min(5, distance / 343);
    const v = Math.min(1, (size * 1.6) / (1 + distance / 350));
    if (v < 0.008) return;
    const lp = Math.max(160, 14000 / (1 + distance / 250));
    const rate = Math.max(0.6, 1.05 - size * 0.08 - Math.min(0.3, distance / 8000)) * (0.95 + Math.random() * 0.1);
    const buf = this.boomBufs[Math.floor(Math.random() * this.boomBufs.length)] ?? this.boomB;
    this.play(buf, { vol: v, delay: d, rate, lp, reverb: 0.55, rel });
    // a close one cracks as well as booms, and its shrapnel whizzes past
    if (distance < 600) this.burst(this.whiteB, { type: 'highpass', f0: 1600, f1: 700, dur: 0.05, vol: 0.5 * v * (1 - distance / 600), delay: d });
    if (distance < 250) {
      for (let i = 0; i < 3; i++) {
        const whiz: [number, number, number] = [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 8];
        this.play(this.crackSB, { vol: 0.2 * v, delay: d + 0.05 + Math.random() * 0.4, rate: 0.6 + Math.random() * 0.3, rel: whiz });
      }
    }
  }

  /** Something struck the airframe: a sharp metallic bang, the skin ringing, a thump and rattling debris. */
  hitThud(): void {
    if (!this.ctx) return;
    this.burst(this.whiteB, { type: 'bandpass', f0: 3200, f1: 1100, q: 2.5, dur: 0.07, vol: 0.55 });
    for (const [f, dur, vol] of [
      [523, 0.28, 0.04],
      [861, 0.2, 0.03],
      [1307, 0.14, 0.022],
      [2140, 0.09, 0.015],
    ])
      this.tone(f, f * 0.97, dur, vol, 'triangle');
    this.tone(95, 45, 0.22, 0.5, 'sine');
    this.burst(this.brownB, { type: 'lowpass', f0: 450, f1: 70, dur: 0.3, vol: 0.45 });
    for (let i = 0; i < 4; i++) this.burst(this.whiteB, { type: 'bandpass', f0: 4200, f1: 3000, q: 3, dur: 0.012, vol: 0.08, delay: 0.03 + Math.random() * 0.15 });
  }

  /** One heartbeat while blacked out: the strong "lub", then a softer "dub". */
  heartbeat(strong: boolean): void {
    if (!this.ctx) return;
    // a soft, low thump: about as loud as the cockpit tones, never a blast
    const v = strong ? 0.354 : 0.221;
    this.tone(strong ? 64 : 56, 38, 0.16, v, 'sine');
    this.burst(this.brownB, { type: 'lowpass', f0: 150, f1: 55, dur: 0.12, vol: v * 0.3 });
  }

  /** Flare / chaff cartridge: the squib's pop, the crack of the cartridge and the flare burning away. */
  countermeasure(): void {
    if (!this.ctx) return;
    this.tone(170, 60, 0.07, 0.3, 'sine');
    this.burst(this.whiteB, { type: 'highpass', f0: 3200, f1: 1800, dur: 0.03, vol: 0.28 });
    this.burst(this.pinkB, { type: 'bandpass', f0: 2600, f1: 1400, q: 0.8, dur: 0.55, vol: 0.06, attack: 0.02, delay: 0.02 });
  }

  /** Gear, speedbrake, ground crew: the uplock releasing, the hydraulic pump's whine and the leg locking. */
  mechanical(): void {
    if (!this.ctx) return;
    this.tone(140, 90, 0.08, 0.2, 'sine', 0, this.uiBus);
    this.tone(360, 540, 0.85, 0.016, 'sawtooth', 0.04, this.uiBus, 1300);
    this.burst(this.pinkB, { type: 'bandpass', f0: 800, f1: 1150, q: 4, dur: 0.85, vol: 0.1, attack: 0.08, bus: this.uiBus });
    this.burst(this.brownB, { type: 'lowpass', f0: 600, f1: 120, dur: 0.16, vol: 0.42, delay: 0.88, bus: this.uiBus });
    this.tone(130, 60, 0.14, 0.38, 'sine', 0.89, this.uiBus);
    this.burst(this.whiteB, { type: 'bandpass', f0: 3000, f1: 2200, q: 3, dur: 0.02, vol: 0.12, delay: 0.9, bus: this.uiBus });
  }

  private bellT = 0;
  /**
   * Santa's sleigh: the harness bells jingle with the reindeer's gallop (more often the faster
   * they go), a little brighter on boost. Called every frame while the sleigh is flown.
   */
  sleighBells(dt: number, speed01: number, boost01: number, cockpit: boolean): void {
    if (!this.ctx || this.paused) return;
    this.bellT -= dt;
    if (this.bellT > 0) return;
    const sp = clamp01(speed01);
    this.bellT = (0.32 + Math.random() * 0.25) / (0.6 + 0.9 * sp);
    const vol = (cockpit ? 0.02 : 0.012) * (0.6 + 0.4 * sp) * (1 + 0.4 * clamp01(boost01));
    // a shake of the harness: a few small bells, each a bright fundamental and two inharmonic partials
    const hits = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < hits; i++) {
      const f = 2200 + Math.random() * 900 + 300 * clamp01(boost01);
      const d = i * (0.035 + Math.random() * 0.04);
      const dur = 0.25 + Math.random() * 0.2;
      this.tone(f, f * 0.995, dur, vol, 'sine', d, this.fxBus);
      this.tone(f * 2.76, f * 2.75, dur * 0.6, vol * 0.45, 'sine', d, this.fxBus);
      this.tone(f * 5.4, f * 5.38, dur * 0.35, vol * 0.25, 'sine', d, this.fxBus);
    }
  }

  /** Time warp: a rising whoosh and shimmer going in; a falling one and a soft thump coming out. */
  warp(up: boolean, k: number): void {
    if (!this.ctx) return;
    const v = 0.5 + 0.5 * Math.max(0, Math.min(1, k));
    if (up) {
      this.burst(this.pinkB, { type: 'bandpass', f0: 320, f1: 3400, q: 1.3, dur: 0.6, vol: 0.14 * v, attack: 0.2, bus: this.uiBus, reverb: 0.35 });
      this.tone(220, 880, 0.55, 0.028 * v, 'triangle', 0.05, this.uiBus, 2600);
      this.tone(330, 1320, 0.5, 0.016 * v, 'sine', 0.12, this.uiBus);
    } else {
      this.burst(this.pinkB, { type: 'bandpass', f0: 3000, f1: 240, q: 1.3, dur: 0.5, vol: 0.13 * v, attack: 0.02, bus: this.uiBus, reverb: 0.35 });
      this.tone(760, 170, 0.45, 0.026 * v, 'triangle', 0, this.uiBus, 2200);
      this.tone(92, 48, 0.32, 0.1 * v, 'sine', 0.04, this.uiBus);
    }
  }

  /** A rover arm joint motor: a thin geared whine, rising and settling (Mars's thin air keeps it quiet). */
  servo(dur = 0.8, pitch = 1): void {
    if (!this.ctx) return;
    this.tone(420 * pitch, 610 * pitch, dur, 0.012, 'sawtooth', 0, this.uiBus, 1500);
    this.tone(840 * pitch, 1220 * pitch, dur * 0.9, 0.004, 'square', 0.02, this.uiBus, 2400);
    this.burst(this.pinkB, { type: 'bandpass', f0: 900 * pitch, f1: 1300 * pitch, q: 5, dur, vol: 0.03, attack: 0.08, bus: this.uiBus });
  }

  /** The coring drill: one blow of its percussive hammer as the bit turns. */
  drillKnock(depth = 0): void {
    if (!this.ctx) return;
    const f = 160 + Math.random() * 30 - depth * 300;
    this.tone(f, f * 0.6, 0.05, 0.05, 'triangle', 0, this.uiBus);
    this.burst(this.brownB, { type: 'lowpass', f0: 700, f1: 200, dur: 0.06, vol: 0.12, bus: this.uiBus });
    this.burst(this.whiteB, { type: 'bandpass', f0: 2600, f1: 1800, q: 2.5, dur: 0.025, vol: 0.03, bus: this.uiBus });
  }

  /** Time warp passing a power of ten: a small glassy tick, higher each time. */
  warpTick(level: number): void {
    if (!this.ctx) return;
    const f = 700 * Math.pow(1.18, Math.max(0, Math.min(8, level)));
    this.tone(f, f * 1.5, 0.16, 0.016, 'sine', 0, this.uiBus);
    this.tone(f * 2, f * 3, 0.1, 0.006, 'sine', 0.02, this.uiBus);
  }

  /** Soft switch tick. */
  click(): void {
    if (!this.ctx) return;
    this.burst(this.whiteB, { type: 'bandpass', f0: 3800, f1: 2400, q: 1.5, dur: 0.012, vol: 0.18, attack: 0.001, bus: this.uiBus });
    this.tone(2300, 1900, 0.025, 0.02, 'sine', 0, this.uiBus);
  }

  /** New radar lock on us: the RWR's chirps (the player's jet's own). */
  rwrNewThreat(): void {
    const w = this.warnSet.tones;
    for (const [f, at] of w.newThreat) this.beep(f, 0.05, 0.05, w.wave, at);
  }

  /** A new radar searching: the RWR's blip (the player's jet's own). */
  rwrSearch(): void {
    const w = this.warnSet.tones;
    this.beep(w.search[0], w.search[1], 0.04, w.wave);
  }

  /** Master caution: the player's jet's caution tone. */
  masterCaution(): void {
    const w = this.warnSet.tones;
    for (const [f, dur, at] of w.caution) this.beep(f, dur, 0.07, w.wave, at);
  }

  /** the player's jet's warning system (for the HUD / tests) */
  get warningSet(): WarningSet {
    return this.warnSet;
  }

  /** the player's jet changed: its warning system with it (before its first flight frame) */
  setWarningJet(type: string | undefined): void {
    this.setWarningSet(type ?? 'F15EX');
  }

  /**
   * A cockpit warning in the player's jet's own warning voice: its phrase in its language when the device has a
   * voice for that language, in English otherwise. Nothing when the jet's system has no such call (an SR-71 or
   * X-15 has no voice at all). Returns whether a call was made.
   */
  warn(ev: WarnEvent, cooldown = 6, key: string = ev): boolean {
    const ws = this.warnSet;
    if (!ws.say[ev] && !ws.en[ev]) return false;
    const native = this.voiceFor(ws.lang, ws.voiceHint);
    const text = warningPhrase(ws, ev, !!native);
    if (!text) return false;
    if (!this.canSpeak(key, cooldown, true)) return false;
    const att = ws.tones.attention;
    if (att) {
      // the attention-getter first, then the voice
      for (const [f, dur, at] of att) this.beep(f, dur, 0.06, ws.tones.wave, at);
      const lead = Math.max(...att.map(([, d, a]) => a + d)) + 0.05;
      setTimeout(() => this.speak(text, native, ws.rate), lead * 1000);
    } else this.speak(text, native, ws.rate);
    return true;
  }

  /** The pilot's launch / release call in the jet's language (English jets: the given English call). */
  launchCall(kind: 'radar' | 'ir' | 'bomb', english?: string): void {
    const ws = this.warnSet;
    const native = this.voiceFor(ws.lang, ws.voiceHint);
    const l = ws.launch;
    const en = /^en/i.test(ws.lang);
    const text = en && english ? english : native ? (kind === 'bomb' ? l.bomb : kind === 'ir' ? l.ir : l.radar) : kind === 'bomb' ? l.enBomb : kind === 'ir' ? l.enIr : l.enRadar;
    if (!this.canSpeak('launch', kind === 'bomb' ? 1.2 : 1.5, true)) return;
    this.speak(text, native, ws.rate);
  }

  /** the cooldown: whether `key` may speak now (and, with `mark`, start its cooldown) */
  private canSpeak(key: string, cooldown: number, mark: boolean): boolean {
    if (!this.levels.voice || this.muted) return false;
    const now = performance.now() / 1000;
    if (now - (this.lastVoice.get(key) ?? -1e9) < cooldown) return false;
    if (mark) this.lastVoice.set(key, now);
    return true;
  }

  /** the device's voice for a language (BCP-47): the region's own first, a name matching `hint` preferred; null when it has none */
  private voiceFor(lang: string, hint: string): SpeechSynthesisVoice | null {
    try {
      const voices = window.speechSynthesis?.getVoices() ?? [];
      const base = lang.split('-')[0].toLowerCase();
      const norm = (l: string) => l.replace('_', '-').toLowerCase();
      const same = voices.filter((v) => norm(v.lang).split('-')[0] === base);
      if (!same.length) return null;
      const re = new RegExp(hint, 'i');
      const female = /female|zira|samantha|victoria|karen|serena|aria|jenny|hazel|irina|xiaoxiao|huihui|julie|hortense|hedvig/i;
      const region = same.filter((v) => norm(v.lang) === lang.toLowerCase());
      // (every one of these systems speaks with a woman's voice: a female voice of the language before a male one)
      return region.find((v) => re.test(v.name)) ?? same.find((v) => re.test(v.name)) ?? same.find((v) => female.test(v.name)) ?? region[0] ?? same[0];
    } catch {
      return null;
    }
  }

  /** speak a warning: in `v` (the jet's language), or in an English female voice when there is none */
  private speak(text: string, v: SpeechSynthesisVoice | null, rate: number): void {
    try {
      const synth = window.speechSynthesis;
      if (!synth || !this.levels.voice || this.muted) return;
      const u = new SpeechSynthesisUtterance(text);
      u.rate = rate;
      u.pitch = 1.0;
      u.volume = Math.min(1, this.levels.master * this.levels.warnings);
      const voice = v ?? synth.getVoices().find((vv) => /female|zira|samantha|victoria|karen|serena|aria|jenny/i.test(vv.name) && /en/i.test(vv.lang));
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }
      synth.speak(u);
    } catch {
      /* speech unavailable */
    }
  }

  /** Voice warnings ("Bitching Betty") via speech synthesis where available. */
  voice(text: string, key = text, cooldown = 6, russian?: string): void {
    if (!this.levels.voice || this.muted) return;
    const now = performance.now() / 1000;
    const last = this.lastVoice.get(key) ?? -1e9;
    if (now - last < cooldown) return;
    this.lastVoice.set(key, now);
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      const voices = synth.getVoices();
      // Russian calls in a Russian voice where the device has one
      const ru = russian ? voices.find((vv) => /^ru/i.test(vv.lang)) : undefined;
      const u = new SpeechSynthesisUtterance(ru ? russian! : text);
      u.rate = 1.08;
      u.pitch = 1.0;
      u.volume = Math.min(1, this.levels.master * this.levels.warnings);
      if (ru) {
        u.voice = ru;
        u.lang = ru.lang;
        synth.speak(u);
        return;
      }
      const female = voices.find((vv) => /female|zira|samantha|victoria|karen|serena|aria|jenny/i.test(vv.name) && /en/i.test(vv.lang));
      if (female) u.voice = female;
      synth.speak(u);
    } catch {
      /* speech unavailable */
    }
  }

  silenceContinuous(): void {
    this.setBlackedOut(false);
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const loops = [this.roar, this.body, this.crack, this.abRoar, this.abSub, this.intake, this.wind, this.whistle, this.buffet, this.gearRumble, this.ecs, this.gsuit, this.roll, this.howl];
    for (const l of loops) l.gain.gain.setTargetAtTime(0, t, 0.05);
    for (const g of [this.buffetMod, this.fanGain, this.whineGain, this.growl.gain, this.rwr.gain, this.gun.gain]) g.gain.setTargetAtTime(0, t, 0.05);
    for (const sl of this.slots) {
      sl.id = -1;
      for (const l of [sl.roar, sl.crack, sl.ab]) l.gain.gain.setTargetAtTime(0, t, 0.05);
      sl.fanGain.gain.setTargetAtTime(0, t, 0.05);
      this.slotGun(sl, false, 6000, 0, 1000);
    }
    for (const sl of this.mslots) {
      sl.id = -1;
      sl.motor.gain.gain.setTargetAtTime(0, t, 0.05);
      sl.coast.gain.gain.setTargetAtTime(0, t, 0.05);
    }
    this.duck.gain.setTargetAtTime(1, t, 0.05);
    this.gun.src?.stop(t + 0.1);
    this.gun.src = null;
    this.gun.firing = false;
    this.lastAb = 0;
    this.wasOnGround = true;
  }
}

export const audio = new AudioEngine();

// The sound bank, made in a worker as soon as the page starts (prepareAudio), so the first
// click (which starts the audio) no longer stops everything while it is synthesised.
const BANK_RATE = 48000;
let readyBank: { sr: number; bank: Bank } | null = null;
let preparing = false;

/** Start making the sound bank in the background (once). */
export function prepareAudio(): void {
  if (preparing) return;
  preparing = true;
  try {
    const w = new SynthWorker();
    w.onmessage = (e: MessageEvent<{ sr: number; bank: Bank }>) => {
      readyBank = e.data;
      w.terminate();
    };
    w.onerror = () => w.terminate();
    w.postMessage({ sr: BANK_RATE });
  } catch {
    // (no workers: the bank is made on the first click, as before)
  }
}

function takeBank(): { sr: number; bank: Bank } | null {
  const b = readyBank;
  readyBank = null;
  return b;
}
