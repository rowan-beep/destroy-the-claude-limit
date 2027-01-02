// Each jet's own missile racks: the pylons, launchers and ejectors of the real aircraft, drawn from
// photographs of each one and fitted to the airframe's skin (the pylon's top follows the wing or
// fuselage underside it hangs from, measured from the models; see SKIN at the end).
//
// A jet with an entry in RACKS has every loaded external station drawn here; anything else (a new
// jet, a station with no skin data) falls back to the generic pylons in stores.ts.

import * as THREE from 'three';
import { join, colorize, roundBox, rod, tube, P2, loftProfile, stations } from './kit';
import { own, box, along, facets, fin, fittings, ejectorRack, usRail, akuRail, p72Rail, euRail, adu552, beamRack, braceArms, bru47, BEAM, RAIL_GAP, Fin, Fittings, UsKind } from './launchers';
import type { AircraftSpec, StationDef, StoreType } from '../specs';
import { storeCenterX, storeCenterY, storeCenterZ, storeRadius, storeRoll, hungOnRack, onShoulder, PYLON_DROP, STORM_TANK_R } from './stores';

type V3 = THREE.Vector3;
const v3 = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);
// (rounded boxes with one bevel step: the small fittings need no more, and the racks stay as light as the old pylons)
// (kit's roundBox bevels outward by 0.9 r on every side, so the shape is shrunk by that much here: the
// box comes out exactly w x h, the size measured from the photographs, and a launcher's nose meets it flush)
const rb = (w: number, h: number, d: number, r: number, seg = 1) => roundBox(Math.max(0.002, w - 1.8 * r), Math.max(0.002, h - 1.8 * r), d, r, seg);

// ---------------------------------------------------------------------------
// The skin above a station
// ---------------------------------------------------------------------------

/** skin height (body y) above a station: 9 samples 0.35 m apart, centred on z (null: no skin there) */
export interface Skin {
  x: number;
  z: number;
  y: (number | null)[];
}
const SKIN_STEP = 0.35;

/** The skin under the jet at a station's x, as a function of z (held flat past the measured ends). */
function skinFn(s: Skin): (z: number) => number {
  const n = s.y.length;
  const ys = s.y.slice();
  // fill gaps from the nearest measured sample (ahead of a leading edge the pylon keeps the edge's height)
  for (let i = 0; i < n; i++)
    if (ys[i] === null) {
      let best: number | null = null;
      for (let d = 1; d < n && best === null; d++) best = ys[i + d] ?? ys[i - d] ?? null;
      ys[i] = best ?? 0;
    }
  const z0 = s.z - ((n - 1) / 2) * SKIN_STEP;
  return (z: number) => {
    const u = Math.min(n - 1, Math.max(0, (z - z0) / SKIN_STEP));
    const i = Math.min(n - 2, Math.floor(u));
    const f = u - i;
    return (ys[i] as number) * (1 - f) + (ys[i + 1] as number) * f;
  };
}

/** The first and last z with skin above (for a pylon that must stay under the wing; open-ended where the skin runs past the samples). */
function skinSpan(s: Skin): [number, number] {
  const n = s.y.length;
  const z0 = s.z - ((n - 1) / 2) * SKIN_STEP;
  let a = -1, b = -1;
  for (let i = 0; i < n; i++) if (s.y[i] !== null) { if (a < 0) a = i; b = i; }
  return [a <= 0 ? -Infinity : z0 + a * SKIN_STEP, b < 0 || b === n - 1 ? Infinity : z0 + b * SKIN_STEP];
}

/** The measured skin height above (x, z) on a jet, or null where nothing was measured (for tests/air/racks.test.ts). */
export function skinHeight(type: string, x: number, z: number, at = z): number | null {
  const s = skinFor(type, x, z);
  return s ? skinFn(s)(at) : null;
}

function skinFor(type: string, x: number, z: number): Skin | null {
  const t = SKIN[type];
  if (!t) return null;
  let best: Skin | null = null, bd = 0.08;
  for (const s of Object.values(t)) {
    const d = Math.abs(s.x - x) + Math.abs(s.z - z);
    if (d < bd) (bd = d), (best = s);
  }
  return best;
}

// ---------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------

const C = (hex: string, k = 1) => new THREE.Color(hex).multiplyScalar(k);
// (a fitting that came with its own colour keeps it: launchers.ts)
const paint = (g: THREE.BufferGeometry, c: THREE.Color) => (g.userData.own ? g : colorize(g, (_p, o) => o.copy(c)));

/**
 * A pylon: a slab between the skin and its keel, from z0 (front) to z1 (rear). Its top follows the
 * skin (sunk a little into it), its nose is rounded down from the top to the keel over `nose`, its
 * tail tapers over `tail`. `noseCut` sweeps the nose's lower edge back (0 a blunt round nose, 1 a
 * long raked edge from the top at z0 to the keel at z0 + nose).
 */
interface SlabOpts {
  x: number;
  z0: number;
  z1: number;
  top: (z: number) => number;
  bot: (z: number) => number;
  half: number;
  nose: number;
  tail: number;
  noseCut?: number;
  /** tail: how far up its lower edge rises at the very end (0..1 of the depth) */
  tailRise?: number;
  /** narrow the slab's lower part (an airfoil-like section): keel half-width as a fraction */
  keel?: number;
  /** roll the whole section about the pylon's top line (radians; + leans the keel to +x) */
  cant?: number;
  /** the keel's corner radius as a fraction of the depth (0.25 a rounded keel; small for a boxy pylon) */
  round?: number;
}

function slab(o: SlabOpts): THREE.BufferGeometry {
  const zs = stations(o.z0, o.z1, 18, 0.35, 0.2);
  const cut = o.noseCut ?? 0;
  const rise = o.tailRise ?? 0.55;
  const keel = o.keel ?? 0.85;
  const g = loftProfile({
    stations: zs,
    profile: (z) => {
      const yt = o.top(z);
      const yb0 = Math.min(o.bot(z), yt - 0.02);
      const h = yt - yb0;
      let w = o.half;
      let yb = yb0;
      const u0 = Math.min(1, Math.max(0, (z - o.z0) / Math.max(1e-3, o.nose)));
      const u1 = Math.min(1, Math.max(0, (o.z1 - z) / Math.max(1e-3, o.tail)));
      if (u0 < 1) {
        const e = Math.sqrt(1 - (1 - u0) * (1 - u0));
        const k = e * (1 - cut) + u0 * cut;
        yb = yt - h * Math.max(0.06, k);
        w *= 0.3 + 0.7 * e;
      }
      if (u1 < 1) {
        const e = Math.sqrt(1 - (1 - u1) * (1 - u1));
        yb = Math.max(yb, yb0 + h * rise * (1 - e));
        w *= 0.25 + 0.75 * e;
      }
      const hh = yt - yb;
      const r = Math.min(w * 0.9, hh * (o.round ?? 0.25));
      const pts: P2[] = [
        [0, yb],
        [w * keel - r * 0.3, yb],
        [w * keel, yb + r],
        [w, yb + Math.max(r, hh * 0.4)],
        [w, yt - Math.min(0.006, hh * 0.4)], // (never below the keel, or the thin tip of the nose turns inside out)
        [w * 0.5, yt],
        [0, yt],
      ];
      return pts;
    },
    sub: [2, 2, 2, 2, 2, 2],
    capStart: true,
    capEnd: true,
  });
  if (o.cant) {
    const yt = o.top((o.z0 + o.z1) / 2);
    g.translate(0, -yt, 0).rotateZ(o.cant).translate(0, yt, 0);
  }
  return g.translate(o.x, 0, 0);
}

/**
 * An ejector launcher hugging the airframe (the LAU-116 in the corner of the Hornet's trunks, the ones on the F-15E's and EX's
 * conformal tanks): a shallow sharp-ended foot on the skin, and two claws round the missile's back, each with its piston, as on the
 * photographs of a Super Hornet's empty station. `top(z)` is the skin above.
 */
function ejector(parts: THREE.BufferGeometry[], x: number, y: number, z: number, r: number, len: number, top: (z: number) => number, c: THREE.Color, half = 0.075): void {
  const yb = y + r + 0.05, metal = C('#9da2a4'), dark = C('#3f4447');
  const f: Fin = { foot: [z - len / 2, z + len / 2], wing: [z - len / 2 + 0.16, z + len / 2 - 0.1], half, edge: [0.26, 0.18], rows: 1, cols: 7 };
  parts.push(fin(x, f, (q) => Math.min(yb, top(q) - 0.012), (q) => top(q) + 0.02));
  parts.push(own(box(half * 1.3, 0.006, len * 0.62, 0.002).translate(x, yb - 0.002, z), dark));
  for (const dz of [-len * 0.23, len * 0.23]) {
    parts.push(own(rod(v3(x, yb + 0.01, z + dz), v3(x, y + r - 0.004, z + dz), 0.024, 0.024, 12), metal));
    // (the claw: an arm down each side of the missile's back with a pad at its end)
    const a = 1.15, g = new THREE.TorusGeometry(r + 0.014, 0.0095, 6, 16, 2 * a).rotateZ(Math.PI / 2 - a).translate(x, y, z + dz + 0.1);
    parts.push(own(g, metal), own(box(0.045, 0.05, 0.05, 0.005).translate(x, y + r + 0.03, z + dz + 0.1), metal));
    for (const s of [-1, 1]) parts.push(own(box(0.016, 0.034, 0.05, 0.004).rotateZ(-s * (Math.PI / 2 - a)).translate(x + s * Math.sin(a) * (r + 0.009), y + Math.cos(a) * (r + 0.009), z + dz + 0.1), dark));
  }
  fittings(parts, x, half, z - len / 2, yb, { rows: [[0.3, 0.02, len - 0.24, 0.02, 9]] }, c);
}

/** A bomb rack's (BRU / MER) ejector feet and four sway-brace arms on a hung store, below a pylon keel at `yk`. */
function swayBraces(parts: THREE.BufferGeometry[], x: number, yk: number, y: number, z: number, r: number, span: number): void {
  const yt = y + r;
  for (const dz of [-span / 2, span / 2]) {
    parts.push(rod(v3(x, yk + 0.01, z + dz), v3(x, yt + 0.004, z + dz), 0.022, 0.022, 6));
    for (const s of [-1, 1]) {
      const a = v3(x + s * 0.06, yk + 0.005, z + dz + 0.1);
      const b = v3(x + s * r * 0.62, y + r * 0.8, z + dz + 0.1);
      parts.push(rod(a, b, 0.014, 0.014, 6));
      const pad = rb(0.05, 0.016, 0.06, 0.005);
      pad.translate(b.x, b.y, b.z);
      parts.push(pad);
    }
  }
}

// ---------------------------------------------------------------------------
// Each jet
// ---------------------------------------------------------------------------

type LauKind = 'us' | 'ru' | 'eu';
interface RackStyle {
  /** pylon length (m) for a missile, and how far its front sits ahead of the store's centre */
  len: number;
  front: number;
  /** the keel's corner radius, a fraction of the depth (default 0.25) */
  round?: number;
  /** how far a pylon may reach past the leading / trailing edge (m; not for a raked pylon) */
  over?: number;
  /**
   * a leading-edge flap that droops over the pylon: its hinge line's z at the jet's middle and at |x| = 1 m further out, and
   * its droop (rad): the pylon's top is cut away ahead of the hinge so the drooped flap clears it
   */
  flap?: [number, number, number];
  /** a tank's / bomb's pylon */
  heavyLen?: number;
  heavyFront?: number;
  /** how far over a tank or bomb the pylon ends (0.1 m) */
  heavyGap?: number;
  half: number;
  nose: number;
  tail: number;
  noseCut?: number;
  keel?: number;
  launcher: LauKind;
  /** launcher length for a radar / an IR missile */
  lauLen: [number, number];
  /** launcher centre aft of the store centre (m) */
  lauAft: number;
  /** launcher cross-section (m), measured against the missile in the photographs */
  lauW?: number;
  lauH?: number;
  /**
   * A pylon reaching ahead of the leading edge with its front edge raked forward and down (the Super
   * Hornet's): the top line drops from the wing at the leading edge to this fraction of the depth at the nose.
   */
  rake?: number;
  /**
   * Stations that differ from the rest (each rack is its own part on the real jet: the F-15EX's outer pylon
   * is short with a rounded leading edge, its inner one long): the first entry whose range holds the
   * station's |x| (or its rack's) overrides these fields.
   */
  by?: { min: number; max?: number; s: Partial<RackStyle> }[];
  pylon: string;
  rail: string;
  /** which US rail launcher */
  us?: UsKind;
}

/** one pylon's outline and what its flanks wear. Fin's z is the jet's own, or (rel) measured from the store's middle; `keel` its lower edge where that is fixed, else just over what hangs there; `deep` the depth its fittings were measured at */
interface Plate {
  /** the stations it stands at: |x| from, to */
  at: [number, number];
  fin: Fin;
  rel?: boolean;
  keel?: number;
  deep?: number;
  /** its launchers are bolted to a beam under it, not to its flanks */
  beam?: boolean;
  fit?: Fittings;
}
// (the F-15's: the middle of the BRU-47's braces in the inner pylon; from a missile's middle back to its beam's and its adapter's; how
// far the launchers on a beam droop; the beam's colour: all measured on the photographs named at RACKS.F15EX)
const F15_BRU = 1.56, F15_BEAM_AFT = 0.61, F15_ADU_AFT = 0.855, F15_DROOP = (8 * Math.PI) / 180, F15_BEAM = new THREE.Color('#4a4e52');
const plateOf = (type: string, x: number): Plate | undefined => PLATES[type]?.find((p) => Math.abs(x) >= p.at[0] && Math.abs(x) <= p.at[1]);

/** a jet's rack style at a station (|x| of the station, or of its rack line) */
function styleAt(st: RackStyle, x: number): RackStyle {
  const ax = Math.abs(x);
  const o = st.by?.find((b) => ax >= b.min - 1e-3 && ax <= (b.max ?? Infinity) + 1e-3);
  return o ? { ...st, ...o.s } : st;
}

const IR = new Set<StoreType>(['AIM9X', 'R74M', 'MICAIR', 'IRIST']);
const isIr = (s: StoreType) => IR.has(s) || (s as string) === 'PL10';
const RU_STORE = new Set<StoreType>(['R77M', 'R74M', 'R37M']);

/** what each jet's pylons and launchers look like (from the photographs; see each entry) */
const RACKS: Partial<Record<string, RackStyle>> = {
  // F-15E / EX (photos: the station 2 pylon with its LAU-128s from the front, a bare pylon on a cart from the
  // side, the EX with twelve, and an EX on the ramp with both wing pylons loaded, TWZ, 2024): the inner
  // (station 2 / 8) pylon a long, deep, flat-sided slab, square-ended aft, its BRU-47's hooks along the keel;
  // the EX's outer (station 1 / 9) pylon a SHORT one, its front a rounded vertical edge about level with the
  // missiles' middle; on both, LAU-128s lying on their sides. On the inner one each is held out from the pylon's flank by
  // a long ADU-552 fairing; on the outer one they are bolted to a dark beam under the pylon, and so is the second pair of the
  // four-missile rack (an F-15C testing it, from ahead and from the side, 2017; F-15EX from ahead, F-15QA from below, 2025).
  F15EX: {
    len: 3.5, front: 1.25, half: 0.075, nose: 0.55, tail: 0.25, noseCut: 0.15, keel: 0.92, launcher: 'us', us: '128', lauLen: [2.61, 2.61], lauAft: 0.355, pylon: '#7f8488', rail: '#767b7f',
    by: [{ min: 4.2, s: { len: 1.9, front: 0.45, nose: 0.28, noseCut: 0, tail: 0.18, half: 0.07 } }],
  },
  // F/A-18E (photos: a RAAF Rhino from below, a VX-9 jet's pylon and LAU-127 from the side): the SUU-79
  // pylons, deep, reaching well ahead of the leading edge with the front edge raked forward and down to a
  // low nose; the LAU-127 along the keel with its pointed fairing; the AIM-9X under the wingtip's own rail;
  // the AMRAAMs on the nacelles' LAU-116s; light grey. One store to a pylon, three pylons a side (the photo of a VFA-115
  // jet from ahead, Wikimedia); their tops are cut away under the leading-edge flap that droops ahead of its hinge.
  FA18EF: { flap: [-0.01, 0.375, 0.36], len: 3.4, front: 1.3, heavyLen: 3.6, heavyFront: 1.6, half: 0.066, nose: 0.3, tail: 0.3, noseCut: 0.5, keel: 0.9, launcher: 'us', us: '127', lauLen: [2.87, 2.87], lauAft: 0.1, pylon: '#a6acb0', rail: '#989ea2' },
  // F-16C (photos: a Ukrainian jet's wing from the front, AIM-120 on the tip, AIM-9X at station 2 on its short
  // adapter, an empty LAU-129 under station 3's pylon, a 370 gal tank at 4): slim pylons kept under the wing,
  // a rounded nose, the LAU-129 under them; station 2's launcher almost straight under the wing.
  // Each station its own: station 2 / 8 only the short missile adapter (16S210) under the wing, station 3 / 7
  // the weapons pylon, 4 / 6 the long tank pylons. The leading-edge flap droops 25 degrees ahead of its hinge, so the
  // pylons' tops are cut away under it (GUESS: how far; the real ones clear the flap too).
  F16C: { len: 2.2, front: 0.85, heavyLen: 2.7, heavyFront: 1.25, heavyGap: 0.03, half: 0.06, nose: 0.45, tail: 0.3, noseCut: 0.35, keel: 0.9, launcher: 'us', lauLen: [2.88, 2.88], lauAft: 0.1, over: 0.25, flap: [-0.8515, 0.6891, 0.44], by: [{ min: 3.8, max: 4.1, s: { len: 1.5, front: 0.55, half: 0.05, nose: 0.28, tail: 0.2, over: 0 } }], pylon: '#7d8286', rail: '#787d81' },
  // Typhoon (drawn by storm() above, to the reference model's own pylons)
  TYPHOON: { len: 2.86, front: 0.71, half: 0.073, nose: 0.4, tail: 0.1, launcher: 'eu', lauLen: [2.75, 2.5], lauAft: 0.035, lauW: 0.09, lauH: 0.11, pylon: '#8b9695', rail: '#848f8e' },
  // Su-35S (photos: a fully armed jet from below with each store named, an R-77M close-up under the wing):
  // short, thick wing pylons with rounded noses; long APU-170 rails for the R-77s (a long pointed front
  // fairing reaching forward), shorter P-72s for the R-73 / R-74; the R-77s under the intakes on their
  // launchers right against the duct; R-74s under the wingtips' own rails; the underside's pale blue.
  // Each station its own (the labelled photo from below): the outer pylon small (R-73), the inner the biggest,
  // long pylons between the engines in the tunnel.
  SU35: { len: 2.0, front: 0.75, heavyLen: 2.7, heavyFront: 1.2, half: 0.075, nose: 0.45, tail: 0.3, noseCut: 0.4, keel: 0.9, launcher: 'ru', lauLen: [1.92, 2.53], lauAft: 0.4, over: 0.3, by: [{ min: 6.0, max: 6.5, s: { len: 1.8, front: 0.66, half: 0.065, nose: 0.35 } }, { min: 4.5, max: 5.0, s: { len: 2.5, front: 0.95 } }, { min: 3.4, max: 3.8, s: { len: 2.45, front: 0.6 } }, { min: 1.2, max: 1.4, s: { len: 1.92, front: 0.88 } }, { min: 0, max: 0.2, s: { len: 2.4, front: 0.9, half: 0.09 } }], pylon: '#a5bac4', rail: '#c2c8cb' },
  // MiG-31BM (drawn by mikoyan() above): thin pylons with a forward-raked front edge, the deep P-72 rail under them,
  // the belly's R-37Ms on ejectors sunk into it; grey.
  MIG31: { len: 2.35, front: 0.65, half: 0.062, nose: 0.3, tail: 0.15, launcher: 'ru', lauLen: [3.4, 2.53], lauAft: 0.295, pylon: '#a3abb0', rail: '#6e777c' },
  // Rafale (photos: a Rafale M's Meteor wing pylon and its MICA fuselage stations at a show): flat-sided
  // pylons, not deep, with a long launcher beam along the bottom and a tapered front; light grey MICA rails
  // tight against the fuselage; the MICAs under the wingtips' own rails; the jet's grey.
  // Each station its own: the outer wing pylon a small MICA pylon; the fuselage pylons short (1.9 m) with their
  // front edge leaning back from a low nose, starting just ahead of the missile's middle (a Greek Rafale's
  // Meteor station close up; an empty one after a Meteor launch, omnirole-rafale.com).
  // F-35A (drawn by lightning() above; its rails and pylons wear the jet's own dark grey)
  F35A: { len: 2.97, front: 0.93, half: 0.07, nose: 0.2, tail: 0.3, launcher: 'us', lauLen: [2.85, 2.5], lauAft: 0.1, lauW: 0.1, lauH: 0.1, pylon: '#5b6063', rail: '#64696c' },
  RAFALE: { len: 2.15, front: 0.92, heavyLen: 2.2, heavyFront: 0.92, heavyGap: 0.045, half: 0.075, nose: 0.5, tail: 0.25, noseCut: 0.55, keel: 0.92, round: 0.12, launcher: 'eu', lauLen: [2.6, 2.4], lauAft: 0.15, lauW: 0.1, lauH: 0.1, over: 0.3, by: [{ min: 4.0, max: 4.5, s: { len: 1.75, front: 0.75, half: 0.06 } }, { min: 1.9, max: 2.3, s: { front: 1.35, heavyLen: 2.9, heavyFront: 1.45 } }, { min: 1.3, max: 1.4, s: { len: 2.4, front: 1.03, half: 0.07, nose: 0.45, noseCut: 0.92, tail: 0.12, keel: 0.92, round: 0.08 } }, { min: 0.9, max: 1.2, s: { len: 1.68, front: 0.84, half: 0.06, rake: 0.2, nose: 0.2, noseCut: 0 } }], pylon: '#8b9398', rail: '#a7adb1' },
  // Gripen E: its own pylons (saab, below), a bulky launcher right under them and the missile tucked close; IRIS-Ts on the
  // outer face of the wingtips' own rails; the jet's grey. The right intake's station has a short pylon of the common kind.
  GRIPEN: { len: 1.6, front: 0.5, half: 0.07, nose: 0.4, tail: 0.25, noseCut: 0.3, keel: 0.95, round: 0.12, launcher: 'eu', lauLen: [2.7, 2.5], lauAft: 0.1, lauW: 0.13, lauH: 0.13, over: 0.3, pylon: '#8b9296', rail: '#868d92' },
  // Su-57 (photos: the jet showing its loaded bays with the R-74Ms out on their side-bay rails, its clean
  // underside): short, slim, sharp-nosed pylons on the wings with APU-170 / P-72 rails under them; the bays'
  // ejectors and swing-out rails (bayLauncher); the underside's blue-grey.
  // The outer pylon the smallest, the inner the longest.
  // (long slim pale rails, pointed at both ends, 2.35 m each: a photograph of an armed jet from below, Air Data News, July 2026)
  SU57: { len: 2.35, front: 1.2, heavyLen: 2.35, heavyFront: 1.2, half: 0.075, nose: 0.35, tail: 0.35, noseCut: 0.5, keel: 0.8, launcher: 'ru', lauLen: [2.75, 2.5], lauAft: 0.05, lauH: 0.13, over: 0.3, pylon: '#b3bab8', rail: '#c3c8c4' },
  // J-20 (photos: a jet with four tanks and one with eight missiles, both from below, late 2025): two pylons a wing.
  // The photographs give their places; the pylons themselves hide behind what hangs on them (GUESS: their outline,
  // kept behind the leading edge and cut away under the slat that droops 25 degrees ahead of its hinge).
  J20: { flap: [-1.7139, 1.1422, 0.4363], len: 2.95, front: 0.3, heavyLen: 2.95, heavyFront: 0.3, half: 0.065, nose: 0.4, tail: 0.45, noseCut: 0.4, keel: 0.85, launcher: 'us', lauLen: [3.0, 2.5], lauAft: 0.1, lauW: 0.11, lauH: 0.11, rake: 0.3, by: [{ min: 4.4, max: 4.7, s: { len: 2.75, front: 0.05, heavyLen: 2.75, heavyFront: 0.05 } }], pylon: '#4f5861', rail: '#5d666e' },
  // X-15A-2 (photo: the jet under the B-52's wing with its tanks fitted, Air Force museum archive): the two
  // drop tanks right under the side fairings, almost touching them, on short attachments; black like the jet.
  X15: { len: 2.2, front: 1.0, heavyLen: 2.4, heavyFront: 1.2, half: 0.06, nose: 0.4, tail: 0.3, noseCut: 0.3, keel: 0.9, launcher: 'us', lauLen: [2.6, 2.4], lauAft: 0, over: 0.3, pylon: '#1d1e21', rail: '#2a2c30' },
};

/**
 * The pylons drawn as plates (launchers.ts, fin), where the photographs give their outline: [front, rear] of the foot and of the
 * upper edge, along the jet.
 */
const PLATES: Partial<Record<string, Plate[]>> = {
  // The SUU-59 under the inner wing (F-15EX from straight ahead, F-15QA from below, 2025): 4.2 m along its keel, 0.52 deep and 0.12
  // wide, its front a long wedge raked forward and down, its tail nearly upright; the short one outboard only 0.21 deep, over its beam.
  F15EX: [
    {
      at: [2.9, 3.1], keel: -0.25, deep: 0.52, fin: { foot: [0.16, 4.36], wing: [1.12, 4.46], half: 0.06, edge: [0.66, 0.3] },
      fit: {
        rows: [[0.72, 0.03, 3.85, 0.03, 27], [1.62, 0.46, 3.95, 0.46, 20], [3.88, 0.09, 3.94, 0.4, 4]],
        seams: [[1.62, 0.06, 1.62, 0.47], [2.72, 0.06, 2.72, 0.47], [0.84, 0.06, 3.84, 0.06], [3.3, 0.06, 3.3, 0.47]],
        holes: [[1.5, 0.43, 0.018], [1.94, 0.43, 0.018], [2.34, 0.42, 0.016], [2.52, 0.1, 0.014], [3.12, 0.12, 0.012]],
        covers: [[3.02, 0.34, 0.3, 0.13], [3.58, 0.22, 0.26, 0.17], [2.5, 0.27, 0.16, 0.1]],
      },
    },
    {
      at: [4.4, 4.7], keel: 0.07, deep: 0.22, beam: true, fin: { foot: [2.36, 4.8], wing: [2.56, 4.84], half: 0.052, edge: [0.3, 0.3] },
      fit: {
        rows: [[0.45, 0.03, 2.1, 0.03, 15], [0.5, 0.18, 2.1, 0.18, 14]], seams: [[0.85, 0.02, 0.85, 0.2], [1.75, 0.02, 1.75, 0.2]],
        holes: [[1.05, 0.1, 0.014], [1.45, 0.1, 0.014]], covers: [[1.96, 0.105, 0.2, 0.09]],
      },
    },
  ],
  // The SUU-79 and SUU-80 (a VFA-195 and a VFA-115 jet, Iwakuni, 2016): a parallelogram 2.3 m along the keel and 0.49 deep, its front
  // raked forward and down to a low point, its tail sloping the same way the other way round; the long blisters over the braces.
  FA18EF: [[2.3, 0.15], [3.45, 0.8], [4.3, 1.3]].map(([x, le]) => ({
    at: [x - 0.1, x + 0.1] as [number, number], deep: 0.49, fin: { foot: [le - 0.27, le + 2.05] as [number, number], wing: [le + 0.43, le + 1.86] as [number, number], half: 0.066, edge: [0.3, 0.22] as [number, number] },
    fit: {
      pills: [[0.82, 0.085, 0.34, 0.07], [1.4, 0.085, 0.34, 0.07]], covers: [[1.1, 0.26, 0.17, 0.1]], holes: [[1.065, 0.26, 0.02], [1.135, 0.26, 0.02], [0.72, 0.24, 0.011], [1.5, 0.2, 0.011], [1.62, 0.3, 0.011]],
      seams: [[1.78, 0.03, 1.72, 0.42], [0.5, 0.17, 1.76, 0.17]], rows: [[0.45, 0.025, 1.95, 0.025, 13], [0.85, 0.42, 1.7, 0.42, 8]],
    } as Fittings,
  })),
  // The weapons pylon at the F-16's stations 3 and 7 (16S1700; Turku 2015): under the wing behind the drooping flap, its front edge
  // leaning forward and down, the blister over the rack's braces low on the flank.
  // The short missile adapter (16S210) at 2 and 8 holds the launcher just low enough to clear that flap. (GUESS: its depth, from the flap's own travel)
  F16C: [{
    at: [3.8, 4.1], deep: 0.15, fin: { foot: [1.7, 2.85], wing: [1.96, 2.92], half: 0.05, edge: [0.24, 0.2], tip: 0.012 },
    fit: { rows: [[0.3, 0.02, 1, 0.02, 6], [0.42, 0.12, 1, 0.12, 5]], holes: [[0.55, 0.07, 0.013], [0.8, 0.07, 0.013]] },
  }, {
    at: [2.9, 3.1], deep: 0.24, fin: { foot: [0.7, 2.75], wing: [1.1, 2.9], half: 0.06, edge: [0.34, 0.26], tip: 0.014 },
    fit: { pills: [[0.5, 0.07, 0.26, 0.055], [1.15, 0.07, 0.26, 0.055]], covers: [[1.56, 0.12, 0.2, 0.1]], holes: [[0.82, 0.12, 0.016], [0.92, 0.12, 0.016]], rows: [[0.45, 0.02, 1.75, 0.02, 11], [0.65, 0.2, 1.75, 0.2, 10]] },
  }],
  // The Su-35S' wing pylons (jets loaded with R-77s from below and close up, 2019 to 2024): short, a little longer at the foot.
  SU35: [[3.4, 3.8], [4.5, 5], [6, 6.5]].map((at) => ({
    at: at as [number, number], rel: true, deep: 0.25, fin: { foot: [-0.52, 1.2] as [number, number], wing: [-0.28, 1.14] as [number, number], half: 0.07, edge: [0.3, 0.22] as [number, number], tip: 0.012 },
    fit: { rows: [[0.35, 0.025, 1.45, 0.025, 9], [0.45, 0.2, 1.42, 0.2, 8]], seams: [[0.72, 0.03, 0.72, 0.22], [1.18, 0.03, 1.18, 0.22]], covers: [[0.95, 0.12, 0.18, 0.1]], holes: [[0.52, 0.1, 0.016], [0.62, 0.1, 0.011]] } as Fittings,
  })),
  // Rafale (the three-view and a Meteor just let go, omnirole-rafale.com): plates a little longer at the wing than at the foot,
  // starting just behind the leading edge. (GUESS: their rear ends, half hidden behind the missiles' tails)
  RAFALE: [
    { at: [4.1, 4.4], deep: 0.32, fin: { foot: [2.3, 3.55], wing: [2.16, 3.66], half: 0.055, edge: [0.26, 0.22], tip: 0.008 }, fit: { rows: [[0.3, 0.03, 1.02, 0.03, 7], [0.26, 0.27, 1.05, 0.27, 7]], holes: [[0.48, 0.1, 0.014], [0.86, 0.1, 0.014], [0.66, 0.18, 0.01]], seams: [[0.6, 0.04, 0.6, 0.28]] } },
    { at: [3.1, 3.3], deep: 0.32, fin: { foot: [0.98, 3.05], wing: [0.84, 3.2], half: 0.07, edge: [0.34, 0.26], tip: 0.008 }, fit: { rows: [[0.4, 0.03, 1.8, 0.03, 12], [0.36, 0.28, 1.84, 0.28, 12]], holes: [[0.62, 0.11, 0.016], [1.38, 0.11, 0.016], [1, 0.1, 0.011]], seams: [[0.78, 0.04, 0.78, 0.29], [1.52, 0.04, 1.52, 0.29]], covers: [[1.15, 0.2, 0.26, 0.1]] } },
    { at: [2, 2.2], deep: 0.32, fin: { foot: [-0.08, 2.75], wing: [-0.22, 2.92], half: 0.07, edge: [0.4, 0.3], tip: 0.008 }, fit: { rows: [[0.46, 0.03, 2.5, 0.03, 16], [0.42, 0.28, 2.54, 0.28, 16]], holes: [[0.62, 0.11, 0.016], [1.38, 0.11, 0.016], [1, 0.1, 0.011]], seams: [[0.9, 0.04, 0.9, 0.29], [1.9, 0.04, 1.9, 0.29]], covers: [[1.5, 0.2, 0.3, 0.1]] } },
  ],
};

/**
 * The F-16's tank pylon (stations 4 and 6): 3 m long on the tank's back, its nose low and round ahead of the wing and its top climbing
 * in a hollow curve to the leading edge, the tail slanting down and back.
 */
function viper(parts: THREE.BufferGeometry[], x: number, keel: number, top: (z: number) => number, c: THREE.Color): void {
  const z0 = -0.5, z1 = 2.34, le = -0.02, half = 0.062, hl = Math.max(0.05, top(le) - keel);
  const up = (z: number) => {
    if (z < le) return keel + 0.05 + (hl - 0.05) * Math.pow((z - z0) / (le - z0), 2.2);
    if (z > z1 - 0.3) return keel + 0.07 + (top(z) - keel - 0.07) * Math.max(0, Math.min(1, (z1 - z) / 0.3));
    return top(z);
  };
  const hw = (z: number) => half * Math.min(1, Math.sqrt(Math.max(0.01, (z - z0) / 0.34)), Math.sqrt(Math.max(0.03, (z1 - z) / 0.4)));
  parts.push(loftProfile({
    stations: [...stations(z0, z0 + 0.12, 4), ...stations(z0 + 0.2, le, 6), ...stations(le + 0.12, z1 - 0.32, 13), ...stations(z1 - 0.3, z1, 5)],
    profile: (z) => {
      const w = hw(z), y1 = Math.max(keel + 0.03, up(z)), r = Math.min(w * 0.6, (y1 - keel) * 0.35), open = z < le ? r : 0;
      return [[0, keel], [w - r, keel], [w - r * 0.3, keel + r * 0.3], [w, keel + r], [w, y1 - Math.max(0.004, open)], [w - open * 0.3 - 0.001, y1 - open * 0.3 - 0.001], [w - open - 0.002, y1], [0, y1]] as P2[];
    },
    sub: 1, capStart: true, capEnd: true,
  }).translate(x, 0, 0));
  fittings(parts, x, half, z0, keel, {
    pills: [[0.68, 0.08, 0.26, 0.055], [1.42, 0.08, 0.26, 0.055]], covers: [[1.93, 0.22, 0.24, 0.14], [1.06, 0.2, 0.2, 0.1]], holes: [[0.83, 0.2, 0.017], [1.26, 0.2, 0.017], [0.52, 0.08, 0.011]],
    rows: [[0.42, 0.022, 2.33, 0.022, 16], [1.28, 0.34, 2.38, 0.34, 10]], seams: [[1.62, 0.03, 1.62, 0.38]],
  }, c, Math.min(1, (top(1) - keel) / 0.42));
}

/**
 * The launcher a weapons-bay store rides down on, in the store's own frame (it moves with it): the F-22's
 * LAU-142 AVEL and the Su-57's UVKU ejectors in the main bays (a beam on the missile's back and two arms
 * straight up into the bay), the LAU-141 trapeze and the Su-57's swing-out rails in the side bays (a rail
 * on its back and two arms swinging back in and up to the bay's hinge). The arms reach back to where the
 * store sits stowed, so they always meet the bay roof; shut, the whole thing is hidden with the store.
 */
export function bayLauncher(spec: AircraftSpec, def: StationDef, store: StoreType): THREE.BufferGeometry | null {
  const o = def.bayOut;
  if (!o || !def.bay) return null;
  const r = storeRadius(store);
  const parts: THREE.BufferGeometry[] = [];
  const side = def.bay !== 'main';
  if (def.baySwing !== undefined) return swingRail(parts, def, r);
  const ru = RU_STORE.has(store) || spec.type === 'SU57';
  let ytop: number;
  const c = C(spec.type === 'SU57' ? '#9aa3a8' : '#8a8f93');
  if (side) ytop = ru ? p72Rail(parts, r, 0.16, c, 0.5) : usRail(parts, '127', r, 0.05, c, { len: 2.3, w: 0.09, h: 0.075 });
  else {
    // the ejector's beam: a pale block at each end with the ram in it, the claw and its two pads on the missile's back, a channel between the blocks
    // (the LAU-142 in an open F-22 bay, photographed close up)
    const pale = C(spec.type === 'SU57' ? '#b4bbbd' : '#c6c9c9'), metal = C('#8f9497'), dark = C('#2b2f32');
    parts.push(box(0.07, 0.042, 1.72, 0.01).translate(0, r + 0.044, 0.05));
    parts.push(own(box(0.03, 0.006, 0.62, 0.002).translate(0, r + 0.0215, 0.05), dark));
    for (const dz of [-0.45, 0.45]) {
      parts.push(own(box(0.105, 0.05, 0.24, 0.012).translate(0, r + 0.041, 0.05 + dz), pale));
      parts.push(own(box(0.05, 0.024, 0.1, 0.005).translate(0, r + 0.008, 0.05 + dz), metal));
      for (const s of [-1, 1]) {
        parts.push(own(rod(v3(s * 0.046, r + 0.03, 0.05 + dz + 0.085), v3(s * r * 0.74, r * 0.72, 0.05 + dz + 0.085), 0.009, 0.008, 8), metal));
        for (const q of [-0.085, 0.085]) parts.push(own(rod(v3(s * 0.052, r + 0.042, 0.05 + dz + q), v3(s * 0.056, r + 0.042, 0.05 + dz + q), 0.008, 0.008, 8), dark));
      }
    }
    ytop = r + 0.065;
  }
  const d = v3(def.pos[0] - o[0], def.pos[1] - o[1], def.pos[2] - o[2]);
  const L = d.length() + 0.25;
  d.normalize();
  // (the main bay's AVEL lowers it on two slanted parallel arms from a beam at the bay roof, like the
  // YF-22's launcher picture; the side bays' trapeze swings it out on two straight ones)
  const lean = side ? 0 : L * 0.4;
  // (arms that end on the jet itself are drawn on their own: bayArms)
  if (def.armX === undefined) for (const dz of [-0.45, 0.45]) {
    const a = v3(0, ytop - 0.012, 0.05 + dz);
    const b = a.clone().addScaledVector(d, L).add(v3(0, 0, lean));
    parts.push(rod(a, b, side ? 0.024 : 0.026, 0.024, 6));
  }
  if (!side && def.armX === undefined) {
    const beam = rb(0.1, 0.055, 1.35, 0.02);
    beam.translate(d.x * L, ytop - 0.012 + d.y * L + 0.02, 0.05 + lean);
    parts.push(beam);
  }
  for (const g of parts) paint(g, c);
  return join(parts);
}

/** where the arms of a rail that swings out go through the skin, along the jet (the J-20's three small flaps under its side bays) */
export const SWING_ARMS = [-2.07, -1.265, -0.515];
/**
 * The J-20's side launcher: a rail on three bent arms that turn about a line low in the bay (`armX`, `armY`). Out, they reach over the bay's
 * lower edge and down to the rail, so that the door can shut behind them. Drawn in the store's own frame, the rail on top.
 */
function swingRail(parts: THREE.BufferGeometry[], def: StationDef, r: number): THREE.BufferGeometry {
  const o = def.bayOut!, s = Math.sign(o[0]), px = def.armX! * s, py = def.armY!, ox = o[0] * s, turn = Math.atan2(ox - px, py - o[1]);
  const rail = C('#8f9699'), arm = C('#c3c7c8'), top = usRail(parts, '129', r, 0.2, rail, { len: 2.35, w: 0.085, h: 0.07 });
  for (const g of parts) paint(g, rail);
  // (a place on the jet, right side, with the store out)
  const own = (x: number, y: number, z: number) => { const dx = x - ox, dy = y - o[1], c = Math.cos(turn), q = Math.sin(turn); return v3(s * (dx * c + dy * q), dy * c - dx * q, z - o[2]); };
  for (const z of SWING_ARMS) {
    parts.push(paint(tube([own(px, py, z), own(1.435, -0.57, z), own(1.49, -0.53, z), own(1.535, -0.54, z), own(1.59, -0.59, z), own(1.615, -0.665, z), v3(0, top - 0.005, z - o[2])], 0.016, 10, 28), arm));
    parts.push(paint(rod(own(px, py, z - 0.032), own(px, py, z + 0.032), 0.019, 0.019, 14), arm), paint(rb(0.05, 0.034, 0.11, 0.008).translate(0, top + 0.012, z - o[2]), arm));
  }
  return join(parts);
}

/**
 * The arms of a launcher whose bay is too shallow for arms of one length: each runs from the launcher's back (store's frame) to a fixed place in the
 * bay (body frame), a sleeve with a ram in it, drawn one metre long and laid out anew as the launcher moves (gear.ts, doorRod).
 */
export function bayArms(def: StationDef, store: StoreType): { g: THREE.BufferGeometry; at: [number, number, number]; to: [number, number, number] }[] {
  if (def.armX === undefined || def.armY === undefined || !def.bay || def.baySwing !== undefined) return [];
  const y = storeRadius(store) + (def.bay === 'main' ? 0.05 : 0.09), lean = def.bay === 'main' ? 0.24 : 0;
  return [-0.45, 0.45].map((dz) => ({
    g: join([paint(rod(v3(0, 0, 0), v3(0, 0.52, 0), 0.017, 0.017, 12), C('#c9cccd')), paint(rod(v3(0, 0.5, 0), v3(0, 1, 0), 0.026, 0.026, 12), C('#aeb2b2'))]),
    at: [0, y, 0.05 + dz], to: [def.armX as number, def.armY as number, def.pos[2] + 0.05 + dz + lean],
  }));
}

/** a pylon standing out at a slant from its foot on the body to the store, with the ejector's arms round the store's back */
function slanted(parts: THREE.BufferGeometry[], ss: RackStyle, d: StationDef, cx: number, cy: number, r: number, sk: Skin | null, colour: THREE.Color, metal: THREE.Color): void {
  const fx = d.footX as number, fy = d.footY as number, z = d.pos[2], h = Math.hypot(fx - cx, fy - cy), keel = r + 0.022, z0 = z - ss.front;
  // (drawn upright over the store, then turned; the skin climbs away from it toward the tail, and the pylon's top follows)
  const top = sk ? skinFn(sk) : () => fy, up = (fy - cy) / h;
  const own: THREE.BufferGeometry[] = [paint(slab({ x: 0, z0, z1: z0 + ss.len, top: (q) => h + 0.035 + (top(q) - fy) * up, bot: () => keel, half: ss.half, nose: ss.nose, tail: ss.tail, noseCut: ss.noseCut, keel: ss.keel, round: ss.round, tailRise: 0.2 }), colour)];
  for (const q of [-0.42, 0.42]) for (const s of [-1, 1]) own.push(paint(rod(v3(s * ss.half * 0.8, keel + 0.012, z + q), v3(s * r * 0.93, r * 0.45, z + q), 0.011, 0.008, 8), metal), paint(rb(0.018, 0.045, 0.05, 0.004).translate(s * r * 0.98, r * 0.42, z + q), metal));
  for (const g of own) parts.push(g.rotateZ(storeRoll(d)).translate(cx, cy, 0));
}

/** A swept blade between the wing and what hangs under it: sharp-edged fore and aft, its upper end following the skin. z: [front, rear] at the foot and at the wing. */
function blade(x: number, half: number, foot: [number, number], wing: [number, number], bot: (z: number) => number, top: (z: number) => number, edge: [number, number]): THREE.BufferGeometry {
  const rings: V3[][] = [];
  for (let k = 0; k <= 4; k++) {
    const h = k / 4, a = foot[0] + (wing[0] - foot[0]) * h, b = foot[1] + (wing[1] - foot[1]) * h, m = (a + b) / 2;
    const at = (w: number, z: number) => v3(x + w, bot(z) + h * (top(z) - bot(z)), z);
    rings.push([at(0, a), at(half, a + edge[0]), at(half, m), at(half, b - edge[1]), at(0, b), at(-half, b - edge[1]), at(-half, m), at(-half, a + edge[0])]);
  }
  return facets(rings);
}

/** the two side braces that steady an F-35 pylon under the wing, and the pin at the end of each */
function braces(x: number, half: number, out: number, z: number, deep: number, long: number, top: (z: number) => number): THREE.BufferGeometry[] {
  const gs: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const ring = (w: number, d: number, l: number) => [v3(x + s * w, top(z - l) - d, z - l), v3(x + s * w, top(z + l) - d, z + l), v3(x + s * w, top(z + l) + 0.008, z + l), v3(x + s * w, top(z - l) + 0.008, z - l)];
    gs.push(facets([ring(half * 0.6, deep, long), ring(half + (out - half) * 0.3, deep * 0.52, long * 0.72), ring(half + (out - half) * 0.62, deep * 0.28, long * 0.55), ring(out, deep * 0.2, long * 0.48)]));
    gs.push(rod(v3(x + s * (out - 0.035), top(z) - deep * 0.2 - 0.007, z), v3(x + s * (out - 0.035), top(z) + 0.01, z), 0.02, 0.02, 10));
  }
  return gs;
}

/**
 * The F-35A's own wing pylons. The two inner ones (the bomb pylon both share: a long low beam with the ejector in its wider front half,
 * a pointed dark nose and a tail tapering to a round end, held under the wing by a short swept blade and two side braces) from the
 * programme office's stores drawing (where, and how long) and a photograph from below (the shape). The outer one, a swept blade with
 * its rail tilted 45 degrees outward and the missile on the rail's outer side, is measured on the reference model.
 */
function lightning(parts: THREE.BufferGeometry[], ss: RackStyle, d: StationDef, store: StoreType, sk: Skin): void {
  const top = skinFn(sk), s = Math.sign(sk.x), x = sk.x, sunk = (z: number) => top(z) + 0.03;
  const pylonC = C(ss.pylon), railC = C(ss.rail), metal = C('#a4aaad'), dark = C('#1f2326');
  const cx = storeCenterX(d, store), cy = storeCenterY(d, store), r = storeRadius(store), z = d.pos[2];
  const put = (c: THREE.Color, ...gs: THREE.BufferGeometry[]) => parts.push(...gs.map((g) => paint(g, c)));
  if (d.cant !== undefined) {
    const line = (q: number) => -0.39 + 0.1 * (q - 1.79);
    put(pylonC, blade(x, 0.061, [1.79, 3.14], [2.25, 2.88], line, sunk, [0.16, 0.12]), ...braces(x, 0.061, 0.126, 2.4, 0.075, 0.11, top));
    // the fairing between the blade's foot and the rail, bulging toward the body
    const sec = (q: number, k: number) => ([[0.05, 0.12], [-0.055, 0.11], [-0.078, 0.06], [-0.078, -0.045], [-0.01, -0.125], [0.06, -0.06]] as P2[]).map(([a, b]) => v3(x + s * a * k, line(q) + b * k + 0.02 * (1 - k), q));
    put(pylonC, facets([sec(1.7, 0.45), sec(1.84, 1), sec(3.02, 1), sec(3.18, 0.6)]));
    const lp: THREE.BufferGeometry[] = [];
    usRail(lp, '127', r, 0.225, railC, { len: 2.82, w: 0.09, h: 0.122 });
    put(railC, ...lp.map((g) => g.rotateZ(d.cant as number).rotateX(-(d.noseDown ?? 0)).translate(cx, cy, z)));
    return;
  }
  // b: where the side braces stand (the drawing and the reference model's covers agree on both); k: the keel
  const b = Math.abs(x) < 3.7 ? 1.27 : 2.11, k = (d.attach ?? d.hang ?? 0) - PYLON_DROP;
  put(pylonC, blade(x, 0.07, [b - 0.62, b + 2.0], [b - 0.2, b + 0.98], () => k + 0.12, sunk, [0.2, 0.3]), ...braces(x, 0.07, 0.24, b, 0.27, 0.17, top));
  const ring = (q: number, w: number, y0: number, y1: number, c: number) => ([[-w + c, y0], [w - c, y0], [w, y0 + c], [w, y1 - c], [w - c, y1], [-w + c, y1], [-w, y1 - c], [-w, y0 + c]] as P2[]).map(([a, y]) => v3(x + a, k + y, b + q));
  put(pylonC, facets([ring(-0.73, 0.085, 0.015, 0.15, 0.03), ring(-0.56, 0.13, 0, 0.19, 0.03), ring(0.16, 0.13, 0, 0.2, 0.03), ring(0.33, 0.08, 0, 0.2, 0.025), ring(1.5, 0.075, 0, 0.17, 0.025), ring(1.94, 0.07, 0.004, 0.15, 0.025), ring(2.02, 0.055, 0.03, 0.125, 0.025), ring(2.05, 0.03, 0.055, 0.1, 0.015)]));
  put(dark, facets([ring(-0.93, 0.008, 0.055, 0.07, 0.003), ring(-0.85, 0.045, 0.035, 0.11, 0.015), ring(-0.725, 0.08, 0.02, 0.145, 0.03)]));
  // under the keel: the ejector's well with its bright beam, and the three openings behind it
  put(dark, rb(0.17, 0.006, 0.66, 0.002).translate(x, k - 0.002, b - 0.2), ...([[0.5, 0.17], [0.73, 0.16], [0.94, 0.06]] as P2[]).map(([q, l]) => rb(0.07, 0.006, l, 0.002).translate(x, k - 0.002, b + q)));
  put(metal, rb(0.07, 0.008, 0.46, 0.002).translate(x, k - 0.004, b - 0.2));
  const p0 = parts.length;
  if (hungOnRack(store)) swayBraces(parts, x, k, cy, b - 0.2, r, 0.5);
  else {
    const lp: THREE.BufferGeometry[] = [];
    const yt = usRail(lp, '127', r, 0.1, railC, { h: ss.lauH });
    for (const q of [-0.45, 0.05]) lp.push(rb(0.09, Math.max(0.01, k + 0.02 - cy - yt), 0.14, 0.006).translate(0, (yt + k + 0.02 - cy) / 2, b - 0.2 + q + 0.2 - z));
    put(railC, ...lp.map((g) => g.translate(cx, cy, z)));
    return;
  }
  for (let i = p0; i < parts.length; i++) paint(parts[i], metal);
}

/** one Typhoon pylon, measured: its keel, its front edge up to the skin (both z, y) and its half width (z, x) */
interface StormPylon {
  keel: P2[];
  front: P2[];
  half: P2[];
  /** from here back its top stays under the skin, clear of the flap's hinge (z) */
  tail?: number;
  /** the ejector's two feet (z) */
  feet: [number, number];
}
const STORM: Record<'mid' | 'inner' | 'centre' | 'outer', StormPylon> = {
  // measured on the reference model (its head is cut back up to the slat's hinge, so that the drooped slat clears it)
  mid: {
    keel: [[1.53, -0.785], [2.1, -0.73], [2.5, -0.702], [3.2, -0.66], [4.1, -0.572], [4.31, -0.55], [4.335, -0.53]],
    front: [[1.53, -0.755], [1.55, -0.725], [1.6, -0.697], [1.7, -0.67], [1.83, -0.64], [1.88, -0.585], [1.9, -0.555], [1.92, -0.52], [2.115, -0.474], [2.13, -0.43]],
    half: [[1.53, 0.006], [1.56, 0.02], [1.63, 0.032], [1.78, 0.043], [1.95, 0.05], [2.58, 0.05], [2.68, 0.073], [4.335, 0.073]],
    tail: 4.3,
    feet: [2.0, 2.5],
  },
  // GUESS: the reference has no tank pylon. The mid one's shape, set as far behind the leading edge as that one, and longer (photographs: it reaches further back)
  inner: {
    keel: [[0.45, -0.815], [1.0, -0.773], [1.5, -0.745], [2.3, -0.7], [3.2, -0.628], [3.9, -0.555], [3.95, -0.53]],
    front: [[0.45, -0.785], [0.47, -0.755], [0.52, -0.727], [0.62, -0.7], [0.75, -0.67], [0.8, -0.615], [0.82, -0.565], [0.84, -0.53], [1.105, -0.48], [1.12, -0.44]],
    half: [[0.45, 0.006], [0.48, 0.02], [0.55, 0.032], [0.7, 0.043], [0.87, 0.05], [1.9, 0.05], [2.0, 0.073], [3.95, 0.073]],
    feet: [1.22, 1.78],
  },
  // measured on the reference model (its keel slopes down toward the nose)
  centre: {
    keel: [[0.76, -1.0], [2.86, -0.862]],
    front: [[0.76, -0.992], [0.8, -0.95], [0.9, -0.885], [1.0, -0.83], [1.1, -0.785], [1.14, -0.74]],
    half: [[0.76, 0.004], [0.82, 0.033], [0.9, 0.055], [1.0, 0.066], [2.62, 0.066], [2.72, 0.052], [2.8, 0.03], [2.86, 0.004]],
    feet: [1.29, 1.86],
  },
  // the wingtip station's pylon and rail in one piece, measured on the reference model
  outer: {
    keel: [[1.73, -0.87], [3.95, -0.722], [4.05, -0.7], [4.08, -0.56], [4.38, -0.54]],
    front: [[1.73, -0.86], [1.76, -0.812], [1.85, -0.762], [1.95, -0.737], [2.1, -0.712], [2.55, -0.682], [2.65, -0.657], [2.75, -0.62], [2.9, -0.557], [3.0, -0.502], [3.06, -0.465], [3.125, -0.45], [3.14, -0.39]],
    half: [[1.73, 0.005], [1.8, 0.022], [1.9, 0.037], [2.05, 0.046], [3.1, 0.048], [3.6, 0.055], [4.38, 0.057]],
    feet: [0, 0],
  },
};

/**
 * The Typhoon's own pylons (the reference model's, measured): the outer station's pylon and missile rail in one long piece with the
 * chaff dispenser's box at its back, the mid and tank pylons with a low nose reaching out ahead of the wing and a multi-missile rail
 * on their feet, and the centreline tank's. The four body missiles lie in the hollows of the airframe itself.
 */
function storm(parts: THREE.BufferGeometry[], ss: RackStyle, d: StationDef, store: StoreType, sk: Skin): void {
  if (d.mount === 'semi-recessed') return;
  const x = d.pos[0], z = d.pos[2], ax = Math.abs(x), k = ax < 0.1 ? 'centre' : ax < 3.3 ? 'inner' : ax < 4.1 ? 'mid' : 'outer', P = STORM[k];
  const skin = skinFn(sk), keel = along(P.keel), front = along(P.front), half = along(P.half), z0 = P.keel[0][0], z1 = P.keel[P.keel.length - 1][0], zf = P.front[P.front.length - 1][0];
  const pylonC = C(ss.pylon), railC = C(ss.rail), metal = C('#3b3f42'), dark = C('#202427');
  const put = (c: THREE.Color, ...gs: THREE.BufferGeometry[]) => parts.push(...gs.map((g) => paint(g, c)));
  const zs = [...new Set([...stations(z0, z1, 26), ...[P.keel, P.front, P.half].flatMap((t) => t.map((p) => p[0])), ...(P.tail ? [P.tail, P.tail + 0.005] : [])].map((q) => +q.toFixed(4)))].filter((q) => q >= z0 && q <= z1).sort((a, b) => a - b).filter((q, i, l) => !i || q - l[i - 1] > 0.004);
  put(pylonC, loftProfile({
    stations: zs,
    profile: (q) => {
      const yb = keel(q), yt = Math.max(yb + 0.006, q >= zf ? skin(q) + (P.tail && q > P.tail ? -0.012 : 0.03) : Math.min(front(q), skin(q) + 0.03)), w = half(q), c = Math.min(0.014, w * 0.5, (yt - yb) * 0.4), e = q >= zf ? 0.001 : Math.min(0.018, w * 0.5, (yt - yb) * 0.45);
      return [[0, yb], [w - c, yb], [w, yb + c], [w, yt - e], [w - e, yt], [0, yt]] as P2[];
    },
    sub: 1,
    capStart: true,
    capEnd: true,
  }).translate(x, 0, 0));
  const cx = storeCenterX(d, store), cy = storeCenterY(d, store), r = storeRadius(store), tilt = d.noseDown ?? 0, slope = Math.tan(tilt);
  const disc = (c: THREE.Color, s: number, rr: number, y: number, q: number) => put(c, new THREE.CylinderGeometry(rr, rr, 0.004, 14).rotateZ(Math.PI / 2).translate(x + s * (half(q) + 0.001), y, q));
  if (k === 'outer') {
    // the seam between pylon and rail, the long blister, the rail's gold edge, the vent holes; the dispenser's box with its open mouth
    for (const s of [-1, 1]) {
      put(railC, rb(0.008, 0.022, 1.5, 0.003).rotateX(-tilt).translate(x + s * 0.053, -0.63, 3.3));
      put(pylonC, new THREE.SphereGeometry(1, 20, 12).scale(0.02, 0.045, 0.36).rotateX(-tilt * 0.6).translate(x + s * 0.054, -0.452, 3.66));
      put(C('#8d7a45'), rb(0.004, 0.012, 1.9, 0.001).rotateX(-tilt).translate(x + s * 0.048, keel(3.0) + 0.016, 3.0));
      for (const [y, q] of [[-0.738, 2.56], [-0.73, 2.64], [-0.722, 2.72], [-0.745, 2.72]] as P2[]) disc(dark, s, 0.011, y, q);
    }
    put(railC, rb(0.166, 0.15, 0.5, 0.012).translate(x, -0.595, 4.37));
    put(dark, rb(0.11, 0.1, 0.012, 0.003).translate(x, -0.6, 4.618));
    put(railC, ...[-0.03, 0.03].map((w) => rb(0.008, 0.1, 0.012, 0.002).translate(x + w, -0.6, 4.622)));
    for (const f of [-0.55, 0.05, 0.55]) put(metal, rb(0.05, 0.03, 0.09, 0.004).translate(x, cy + r + 0.004 + slope * f, z + f));
    return;
  }
  // the covers on its flanks and the two round openings under it
  for (const s of [-1, 1]) for (const q of k === 'centre' ? [1.3, 1.87] : [P.feet[0] + 0.19, P.feet[0] + 0.25]) disc(dark, s, k === 'centre' ? 0.02 : 0.018, keel(q) + (k === 'centre' ? 0.12 : 0.12), q);
  const m = P.feet[1] + (k === 'centre' ? 0.2 : 0.25);
  if (k !== 'inner') for (const q of [m, m + 0.11]) put(dark, new THREE.CylinderGeometry(0.036, 0.036, 0.006, 18).rotateX(Math.atan(0.066)).translate(x, keel(q) - 0.001, q));
  const mid = (P.feet[0] + P.feet[1]) / 2;
  if (hungOnRack(store)) {
    // (a Typhoon's own tank is slimmer than the shared one its place is worked out for)
    const rr = store === 'TANK' ? STORM_TANK_R : r, at = cy + slope * (mid - z), n = parts.length;
    swayBraces(parts, x, keel(mid), at, mid, rr, P.feet[1] - P.feet[0]);
    for (const q of P.feet) parts.push(rod(v3(x, keel(q) + 0.02, q), v3(x, cy + slope * (q - z) + rr - 0.006, q), 0.028, 0.028, 12));
    for (let i = n; i < parts.length; i++) paint(parts[i], metal);
    return;
  }
  const lp: THREE.BufferGeometry[] = [], L = ss.lauLen[isIr(store) ? 1 : 0], top = euRail(lp, r, L + 0.24, ss.lauAft - 0.12, railC, ss.lauW, ss.lauH);
  put(railC, ...lp.map((g) => g.rotateX(-tilt).translate(cx, cy, z)));
  for (const q of P.feet) {
    const a = cy + slope * (q - z) + top - 0.012, b = keel(q) + 0.012;
    if (b > a) put(metal, rb(0.07, b - a, 0.13, 0.006).translate(x, (a + b) / 2, q));
  }
}

/** The MiG-31BM's two wing pylons, measured on photographs (from the side: RF-92369; from below: "bn99 2020"): keel, front edge up to the skin (z, y), half width (z, x), the two hangers */
const FOXHOUND: Record<'inner' | 'outer', StormPylon> = {
  inner: {
    keel: [[1.6, 0.052], [1.63, 0.042], [3.4, 0.042], [3.49, 0.075], [3.56, 0.13], [3.88, 0.142], [3.95, 0.2]],
    front: [[1.6, 0.062], [1.64, 0.092], [1.74, 0.16], [1.9, 0.33]],
    half: [[1.6, 0.01], [1.68, 0.03], [1.85, 0.055], [2.05, 0.062], [3.45, 0.062], [3.7, 0.05], [3.88, 0.03], [3.95, 0.014]],
    feet: [2.0, 3.14],
  },
  outer: {
    keel: [[2.38, -0.092], [2.41, -0.102], [4.12, -0.102], [4.32, -0.075], [4.43, -0.02], [4.48, 0.06]],
    front: [[2.38, -0.082], [2.42, -0.055], [2.52, 0.04], [2.68, 0.22]],
    half: [[2.38, 0.01], [2.46, 0.028], [2.62, 0.05], [2.8, 0.056], [4.05, 0.056], [4.28, 0.045], [4.42, 0.026], [4.48, 0.014]],
    feet: [2.7, 3.84],
  },
};
/** The MiG-31BM's wing stations: a thin pylon with its front edge raked forward, and under it the deep P-72 rail of an R-74, or an ejector beam for something heavy. Its belly stations: the claws that hold an R-37M (the mechanisms in the belly belong to the jet: mig31Belly.ts). */
function mikoyan(parts: THREE.BufferGeometry[], ss: RackStyle, d: StationDef, store: StoreType, sk: Skin): void {
  const x = d.pos[0], z = d.pos[2], skin = skinFn(sk), pylonC = C(ss.pylon), railC = C(ss.rail), metal = C('#4d5356'), dark = C('#1d2022');
  const put = (c: THREE.Color, ...gs: THREE.BufferGeometry[]) => parts.push(...gs.map((g) => paint(g, c)));
  const cx = storeCenterX(d, store), cy = storeCenterY(d, store), r = storeRadius(store);
  if (d.mount === 'conformal') {
    // (four claws on its shoulders and the two pistons that push it away)
    for (const f of [-0.52, 0.5]) {
      const top = skin(z + f) + 0.05;
      put(metal, rod(v3(x, cy + r - 0.006, z + f), v3(x, top, z + f), 0.026, 0.03, 12), rb(0.09, 0.016, 0.12, 0.004).translate(x, cy + r + 0.004, z + f));
      for (const s of [-1, 1]) put(metal, rod(v3(x + s * 0.05, top, z + f + 0.1), v3(x + s * r * 0.62, cy + r * 0.8, z + f + 0.1), 0.012, 0.01, 8), rb(0.05, 0.014, 0.05, 0.004).rotateZ(-s * 0.68).translate(x + s * r * 0.635, cy + r * 0.79, z + f + 0.1));
    }
    return;
  }
  const P = FOXHOUND[Math.abs(x) < 4 ? 'inner' : 'outer'], keel = along(P.keel), front = along(P.front), half = along(P.half), z0 = P.keel[0][0], z1 = P.keel[P.keel.length - 1][0], zf = P.front[P.front.length - 1][0];
  const at = (a: number, b: number, n: number, ts: readonly (readonly (readonly number[])[])[]) => [...new Set([...stations(a, b, n), ...ts.flatMap((t) => t.map((p) => p[0]))].map((q) => +q.toFixed(4)))].filter((q) => q >= a && q <= b).sort((p, q) => p - q);
  put(pylonC, loftProfile({
    stations: at(z0, z1, 26, [P.keel, P.front, P.half]),
    profile: (q) => {
      const yb = keel(q), yt = Math.max(yb + 0.006, q >= zf ? skin(q) + 0.025 : Math.min(front(q), skin(q) + 0.025)), w = half(q), c = Math.min(0.012, w * 0.5, (yt - yb) * 0.4), e = q >= zf ? 0.001 : Math.min(0.016, w * 0.6, (yt - yb) * 0.45);
      return [[0, yb], [w - c, yb], [w, yb + c], [w, yt - e], [w - e, yt], [0, yt]] as P2[];
    },
    sub: 1,
    capStart: true,
    capEnd: true,
  }).translate(x, 0, 0));
  // two round holes and a screwed cover on each flank
  const m = (P.feet[0] + P.feet[1]) / 2;
  for (const s of [-1, 1]) {
    for (const q of [m - 0.24, m + 0.06]) put(dark, new THREE.CylinderGeometry(0.013, 0.013, 0.004, 14).rotateZ(Math.PI / 2).translate(x + s * (half(q) + 0.001), keel(q) + 0.085, q));
    put(ss.pylon === ss.rail ? pylonC : C(ss.pylon, 0.86), rb(0.005, 0.09, 0.17, 0.002).translate(x + s * (half(m + 0.35) + 0.0005), keel(m + 0.35) + 0.09, m + 0.35));
  }
  if (isIr(store)) {
    const lp: THREE.BufferGeometry[] = [], yt = cy + p72Rail(lp, r, ss.lauAft, railC);
    put(railC, ...lp.map((g) => g.translate(x, cy, z)));
    // the hangers with their bolts, the sockets
    for (const q of P.feet) for (const s of [-1, 1]) {
      put(pylonC, rb(0.012, 0.14, 0.085, 0.004).translate(x + s * 0.062, yt + 0.015, q));
      put(dark, new THREE.CylinderGeometry(0.02, 0.02, 0.012, 16).rotateZ(Math.PI / 2).translate(x + s * 0.0665, yt - 0.022, q));
    }
    return;
  }
  const n = parts.length;
  if (hungOnRack(store)) swayBraces(parts, x, keel(m), cy, m, r, P.feet[1] - P.feet[0]);
  else {
    // (an R-37M: the ejector's beam under the pylon)
    const yb = cy + r + 0.03;
    parts.push(slab({ x, z0: m - 0.85, z1: m + 0.85, top: () => keel(m) + 0.012, bot: () => yb, half: 0.07, nose: 0.2, tail: 0.18, noseCut: 0.5, keel: 0.92, round: 0.12 }));
    paint(parts[n], railC);
    for (const q of [-0.45, 0.45]) {
      parts.push(rod(v3(x, yb + 0.01, m + q), v3(x, cy + r - 0.004, m + q), 0.028, 0.028, 12));
      for (const s of [-1, 1]) parts.push(rod(v3(x + s * 0.055, yb + 0.012, m + q + 0.12), v3(x + s * r * 0.66, cy + r * 0.76, m + q + 0.12), 0.012, 0.01, 8));
    }
  }
  if (hungOnRack(store)) for (const q of P.feet) parts.push(rod(v3(x, keel(q) + 0.02, q), v3(x, cy + r - 0.012, q), 0.028, 0.028, 12));
  for (let i = hungOnRack(store) ? n : n + 1; i < parts.length; i++) paint(parts[i], metal);
}

export interface JetRacks {
  /** stations drawn here (the generic pylon is not built for them) */
  handled: Set<number>;
  geo: THREE.BufferGeometry | null;
}

interface Loaded {
  def: StationDef;
  store: StoreType;
}

/** The Gripen E's pylons, measured on the reference model of gripenShape.ts: keel, front edge up to the skin (z, y), half width (z, x), the ejector's feet */
const SAAB: Record<'inner' | 'outer' | 'centre', StormPylon> = {
  inner: {
    keel: [[1.02, -0.352], [1.045, -0.362], [1.5, -0.38], [2.7, -0.392], [3.4, -0.352], [3.52, -0.2]],
    front: [[1.02, -0.348], [1.05, -0.29], [1.1, -0.21], [1.16, -0.168], [1.3, -0.142], [1.5, -0.112], [1.62, -0.088], [1.68, -0.05]],
    half: [[1.02, 0.012], [1.06, 0.035], [1.14, 0.06], [1.3, 0.079], [1.5, 0.084], [2.85, 0.084], [3.2, 0.064], [3.45, 0.036], [3.52, 0.024]],
    feet: [1.75, 2.35],
  },
  // GUESS: the reference shows no outer pylon; the inner one's shape, shorter
  outer: {
    keel: [[2.5, -0.348], [2.525, -0.358], [2.9, -0.372], [3.75, -0.38], [4.12, -0.35], [4.2, -0.23]],
    front: [[2.5, -0.344], [2.53, -0.29], [2.58, -0.215], [2.64, -0.172], [2.76, -0.146], [2.9, -0.118], [3.0, -0.094], [3.06, -0.05]],
    half: [[2.5, 0.012], [2.54, 0.033], [2.62, 0.054], [2.76, 0.068], [2.95, 0.072], [3.75, 0.072], [4.0, 0.056], [4.16, 0.034], [4.2, 0.024]],
    feet: [3.05, 3.55],
  },
  centre: {
    keel: [[0.55, -0.562], [0.72, -0.744], [2.77, -0.712], [2.87, -0.56]],
    front: [[0.55, -0.53]],
    half: [[0.55, 0.012], [0.62, 0.04], [0.75, 0.062], [0.95, 0.07], [2.45, 0.07], [2.65, 0.058], [2.8, 0.03], [2.87, 0.014]],
    feet: [1.25, 1.85],
  },
};

/** The Gripen E's racks: a pylon on each wing station and on the middle line, the missile's rail or the bomb's braces under it; under the belly the two rails belong to the jet, and only the ejector's feet show. */
function saab(parts: THREE.BufferGeometry[], ss: RackStyle, d: StationDef, store: StoreType, sk: Skin): void {
  const x = d.pos[0], z = d.pos[2], ax = Math.abs(x), skin = skinFn(sk), pylonC = C(ss.pylon), railC = C(ss.rail), metal = C('#3b3f42'), dark = C('#202427');
  const put = (c: THREE.Color, ...gs: THREE.BufferGeometry[]) => parts.push(...gs.map((g) => paint(g, c)));
  const cx = storeCenterX(d, store), cy = storeCenterY(d, store), r = storeRadius(store);
  if (d.mount === 'conformal') {
    // (two flat shoes on the rail, a pair of braces at each)
    for (const f of [-0.36, 0.36]) {
      const y0 = cy + r - 0.004, y1 = skin(z + f) + 0.012;
      put(metal, rb(0.05, Math.max(0.01, y1 - y0), 0.11, 0.004).translate(x, (y0 + y1) / 2, z + f));
      for (const s of [-1, 1]) put(metal, rod(v3(x + s * 0.042, y1 - 0.012, z + f + 0.13), v3(x + s * r * 0.72, cy + r * 0.7, z + f + 0.13), 0.01, 0.01, 8));
    }
    return;
  }
  const P = SAAB[ax < 0.1 ? 'centre' : ax < 2.4 ? 'inner' : 'outer'], keel = along(P.keel), front = along(P.front), half = along(P.half), z0 = P.keel[0][0], z1 = P.keel[P.keel.length - 1][0], zf = P.front[P.front.length - 1][0];
  const zs = [...new Set([...stations(z0, z1, 26), ...[P.keel, P.front, P.half].flatMap((t) => t.map((p) => p[0]))].map((q) => +q.toFixed(4)))].filter((q) => q >= z0 && q <= z1).sort((a, b) => a - b);
  put(pylonC, loftProfile({
    stations: zs,
    profile: (q) => {
      const yb = keel(q), yt = Math.max(yb + 0.006, q >= zf ? skin(q) + 0.02 : Math.min(front(q), skin(q) + 0.02)), w = half(q), c = Math.min(0.014, w * 0.5, (yt - yb) * 0.4), e = q >= zf ? 0.001 : Math.min(0.02, w * 0.6, (yt - yb) * 0.45);
      return [[0, yb], [w - c, yb], [w, yb + c], [w, yt - e], [w - e, yt], [0, yt]] as P2[];
    },
    sub: 1,
    capStart: true,
    capEnd: true,
  }).translate(x, 0, 0));
  // the two round covers on its flanks, over the ejector
  const m = (P.feet[0] + P.feet[1]) / 2;
  for (const s of [-1, 1]) for (const q of [m - 0.06, m + 0.06]) put(dark, new THREE.CylinderGeometry(0.021, 0.021, 0.004, 16).rotateZ(Math.PI / 2).translate(x + s * (half(q) + 0.001), keel(q) + 0.07, q));
  if (hungOnRack(store)) {
    const k = parts.length;
    if (store === 'TANK') { for (const q of P.feet) parts.push(rod(v3(x, keel(q) + 0.02, q), v3(x, cy + r - 0.012, q), 0.028, 0.028, 12)); }
    else swayBraces(parts, x, keel(m), cy, m, r, P.feet[1] - P.feet[0]);
    for (let i = k; i < parts.length; i++) paint(parts[i], metal);
    return;
  }
  const lp: THREE.BufferGeometry[] = [], top = euRail(lp, r, ss.lauLen[isIr(store) ? 1 : 0] + 0.24, ss.lauAft - 0.12, railC, ss.lauW, ss.lauH);
  put(railC, ...lp.map((g) => g.translate(cx, cy, z)));
  for (const q of P.feet) {
    const a = cy + top - 0.012, b = keel(q) + 0.012;
    if (b > a) put(metal, rb(0.07, b - a, 0.13, 0.006).translate(x, (a + b) / 2, q));
  }
}

/** The jet's racks for its loaded stations, in the body frame (one geometry, vertex-coloured). */
export function jetRacks(spec: AircraftSpec, loaded: Loaded[]): JetRacks {
  const handled = new Set<number>();
  const st = RACKS[spec.type];
  if (!st) return { handled, geo: null };
  const parts: THREE.BufferGeometry[] = [];
  const pylonC = C(st.pylon), railC = C(st.rail), metal = C('#3b3f42');
  const tint = (from: number, c: THREE.Color) => {
    for (let i = from; i < parts.length; i++) paint(parts[i], c);
  };

  // the pylon's top line: the skin (sunk a little into it), or, for a raked pylon reaching ahead of the
  // leading edge, dropping from the edge forward and down to its nose
  const pylonTop = (ss: RackStyle, sk: Skin, z0: number, keel: number, x: number): ((z: number) => number) => {
    const top = skinFn(sk);
    const rake = ss.rake;
    if (ss.flap) {
      const zh = ss.flap[0] + ss.flap[1] * (Math.abs(x) + ss.half), yh = top(zh) - 0.012, k = Math.tan(ss.flap[2]);
      return (z) => (z >= zh + 0.02 ? top(z) + 0.03 : yh - Math.max(0, zh - z) * k);
    }
    if (rake === undefined) return (z) => top(z) + 0.03;
    const zr = Math.max(skinSpan(sk)[0] + 0.05, z0 + 0.6);
    const yr = top(zr) + 0.03;
    return (z) => (z >= zr ? top(z) + 0.03 : keel + (yr - keel) * (rake + (1 - rake) * Math.pow(Math.max(0, (z - z0) / (zr - z0)), 0.85)));
  };
  const pylon = (ss: RackStyle, x: number, z0: number, len: number, sk: Skin, keel: number) => {
    let z1 = z0 + len;
    if (ss.rake === undefined) {
      // kept under the wing: no pylon hanging in the air ahead of the leading edge
      const [a, b] = skinSpan(sk);
      const over = ss.over ?? 0.15;
      z0 = Math.max(z0, a - over);
      z1 = Math.min(z1, b + over);
      if (z1 - z0 < 0.7) {
        const m = (z0 + z1) / 2;
        (z0 = m - 0.35), (z1 = m + 0.35);
      }
    }
    return slab({ x, z0, z1, top: pylonTop(ss, sk, z0, keel, x), bot: () => keel, half: ss.half, nose: Math.min(ss.nose, (z1 - z0) * 0.35), tail: Math.min(ss.tail, (z1 - z0) * 0.3), noseCut: ss.noseCut, keel: ss.keel, round: ss.round });
  };

  /** the pylon's own plate at x (with a store's middle at z), its fittings and its edges from the photographs */
  const plateAt = (ss: RackStyle, pl: Plate, x: number, z: number, sk: Skin, keel: number) => {
    const o = pl.rel ? z : 0, f: Fin = { ...pl.fin, foot: [pl.fin.foot[0] + o, pl.fin.foot[1] + o], wing: [pl.fin.wing[0] + o, pl.fin.wing[1] + o] };
    const top = pylonTop(ss, sk, f.foot[0], keel, x);
    parts.push(paint(fin(x, f, () => keel, top), pylonC));
    if (pl.fit) fittings(parts, x, f.half, f.foot[0], keel, pl.fit, pylonC, pl.deep ? (skinFn(sk)((f.wing[0] + f.wing[1]) / 2) - keel) / pl.deep : 1);
  };

  // the F-15's racks: one pylon per rack line, a LAU-128 lying on its flank for every missile, the missile outside it; the lower pair of
  // four, and both on the outer pylon, on a beam under the keel
  const racks = new Map<number, Loaded[]>();
  for (const l of loaded) {
    if (l.def.mount === 'internal') continue;
    if (l.def.rack !== undefined && l.def.hang !== undefined) {
      const k = Math.round(l.def.rack * 100);
      racks.set(k, [...(racks.get(k) ?? []), l]);
    }
  }
  for (const [, group] of racks) {
    const d0 = group[0].def, x = d0.rack as number, ss = styleAt(st, x), zc = d0.pos[2], sk = skinFor(spec.type, x, zc), pl = plateOf(spec.type, x);
    if (!sk || !pl || pl.keel === undefined) continue;
    const keel = pl.keel, half = pl.fin.half;
    plateAt(ss, pl, x, zc, sk, keel);
    // what is under the keel: a store on the pylon's own hooks, or the beam of the lower pair, or the hooks and their braces alone
    // (the outer pylon has its beam there, with both missiles on it)
    const shoulder = group.filter((l) => onShoulder(l.def, l.store)), onBeam = pl.beam ? shoulder : shoulder.filter((l) => l.def.rackLow), hung = group.some((l) => hungOnRack(l.store));
    if (hung) ejectorRack(parts, x, keel, zc, half, 0.76, pylonC, false);
    else if (!pl.beam) bru47(parts, x, keel, F15_BRU, half, pylonC);
    if (onBeam.length) beamRack(parts, x, keel, storeCenterZ(onBeam[0].def, onBeam[0].store) + F15_BEAM_AFT, F15_BEAM, pl.beam ? 0.118 : 0.14);
    else if (!hung && !pl.beam) braceArms(parts, x, keel, F15_BRU, 0.118, -0.075);
    for (const l of group) {
      const cx = storeCenterX(l.def, l.store), cy = storeCenterY(l.def, l.store), z = storeCenterZ(l.def, l.store), r = storeRadius(l.store);
      handled.add(l.def.id);
      if (!onShoulder(l.def, l.store)) {
        const p0 = parts.length;
        swayBraces(parts, cx, keel, cy, zc, r, 0.76);
        tint(p0, metal);
        continue;
      }
      // (drawn with the missile under its rail, then the whole rail turned over onto the pylon's flank)
      // (the launchers on a beam droop a little outward, and have no adapter)
      const dx = x - cx, low = onBeam.includes(l), lp: THREE.BufferGeometry[] = [], yt = usRail(lp, ss.us ?? '128', r, ss.lauAft, railC);
      if (!low) adu552(lp, yt, Math.abs(dx) - half, F15_ADU_AFT, railC);
      for (const g of lp) parts.push(paint(g.rotateZ(-Math.sign(dx) * (Math.PI / 2 - (low ? F15_DROOP : 0))).translate(cx, cy, z), railC));
    }
  }

  // single stations
  for (const l of loaded) {
    const d = l.def;
    if (d.mount === 'internal' || handled.has(d.id) || (d.rack !== undefined && d.hang !== undefined)) continue;
    const ss = styleAt(st, d.pos[0]);
    if (spec.type === 'F35A') {
      // (the outer missile hangs beside its pylon: the skin over the pylon, not over the missile)
      const own = SKIN.F35A?.[d.id];
      if (!own) continue;
      lightning(parts, ss, d, l.store, own);
      handled.add(d.id);
      continue;
    }
    if (spec.type === 'TYPHOON') {
      // (measured along the whole pylon, not centred on the store)
      const own = SKIN.TYPHOON?.[d.id];
      if (!own) continue;
      storm(parts, ss, d, l.store, own);
      handled.add(d.id);
      continue;
    }
    if (spec.type === 'MIG31') {
      const own = SKIN.MIG31?.[d.id];
      if (!own) continue;
      mikoyan(parts, ss, d, l.store, own);
      handled.add(d.id);
      continue;
    }
    if (spec.type === 'GRIPEN' && d.mount !== 'rail' && d.id !== 6) {
      const own = SKIN.GRIPEN?.[d.id];
      if (!own) continue;
      saab(parts, ss, d, l.store, own);
      handled.add(d.id);
      continue;
    }
    const cx = storeCenterX(d, l.store), cy = storeCenterY(d, l.store), r = storeRadius(l.store);
    const z = storeCenterZ(d, l.store);
    if (d.mount === 'rail' && d.attachX !== undefined) {
      // on the outer side of the airframe's own wingtip launcher: the shoes reach in to its rail
      const s = Math.sign(d.attachX - d.pos[0]), reach = Math.abs(d.attachX - d.pos[0]) - r, p0 = parts.length;
      for (const f of [-0.42, 0, 0.42]) {
        const sh = rb(Math.max(0.01, reach + 0.012), 0.05, 0.1, 0.004);
        sh.translate(cx - s * (r + reach / 2), cy, z + 0.1 + f);
        parts.push(sh);
      }
      tint(p0, railC);
      handled.add(d.id);
      continue;
    }
    if (d.footX !== undefined && d.footY !== undefined) {
      slanted(parts, ss, d, cx, cy, r, skinFor(spec.type, d.footX, d.pos[2]), pylonC, metal);
      handled.add(d.id);
      continue;
    }
    const sk = skinFor(spec.type, d.pos[0], d.pos[2]);
    if (!sk) continue;
    const top = skinFn(sk), pl = plateOf(spec.type, d.pos[0]);
    const lp: THREE.BufferGeometry[] = [];
    const heavy = hungOnRack(l.store);
    const p0 = parts.length;
    const gap0 = top(z) - (cy + r);
    if (d.mount === 'rail' && gap0 < 0.08) {
      // under the airframe's own wingtip rail: only the hooks' shoes between the rail and the missile
      for (const f of [-0.42, 0, 0.42]) {
        const sh = rb(0.05, Math.max(0.008, gap0 + 0.012), 0.1, 0.004);
        sh.translate(cx, cy + r + gap0 / 2, z + 0.1 + f);
        parts.push(sh);
      }
      tint(p0, railC);
    } else if (d.mount === 'conformal' || d.mount === 'semi-recessed') {
      if (spec.type === 'FA18EF') {
        // (the LAU-116 lies in the slot in the trunk's lower corner, above the missile's inner shoulder: turned in toward it)
        ejector(parts, 0, 0, 0.24, r, 0.94, () => 0.27, pylonC, 0.07);
        for (const g of parts.slice(p0)) g.rotateZ(Math.sign(cx) * 0.66).translate(cx, cy, z);
      } else ejector(parts, cx, cy, z, r, 1.3, top, pylonC);
      tint(p0, pylonC);
    } else if (heavy) {
      // (a store hung close under the skin gets a shallow rack, not a pylon reaching up inside the airframe)
      const keel = cy + r + Math.min(ss.heavyGap ?? 0.1, Math.max(0.012, gap0 * 0.55));
      const z0 = z - (ss.heavyFront ?? ss.front);
      if (pl) plateAt(ss, pl, cx, z, sk, keel), ejectorRack(parts, cx, keel, z, pl.fin.half, 0.76, pylonC, false);
      else if (spec.type === 'F16C' && Math.abs(cx) > 1) viper(parts, cx, keel, pylonTop(ss, sk, 0, keel, cx), pylonC);
      else parts.push(pylon(ss, cx, z0, ss.heavyLen ?? ss.len, sk, keel));
      tint(p0, pylonC);
      const p1 = parts.length;
      swayBraces(parts, cx, keel, cy, z, r, 0.76);
      tint(p1, metal);
    } else {
      const ir = isIr(l.store), ru = ss.launcher === 'ru' || RU_STORE.has(l.store), L = ss.lauLen[ir ? 1 : 0];
      const ytop = ru ? (ir ? p72Rail(lp, r, 0.25, railC) : akuRail(lp, r, 0.4, railC)) : ss.launcher === 'eu' ? euRail(lp, r, L, ss.lauAft, railC, ss.lauW, ss.lauH) : usRail(lp, ss.us ?? '129', r, ir ? 0 : ss.lauAft, railC, { h: ss.lauH, w: ss.lauW });
      for (const g of lp) g.translate(cx, cy, z);
      const keel = cy + ytop + 0.014;
      if (top(z) - keel > 0.03) {
        if (pl) plateAt(ss, pl, cx, z, sk, keel);
        else parts.push(pylon(ss, cx, z - ss.front, ss.len, sk, keel));
        tint(p0, pylonC);
      }
      // (the two lugs the launcher hangs from)
      for (const q of [-0.1, 0.5]) parts.push(own(box(0.05, 0.05, 0.12, 0.004).translate(cx, keel - 0.008, z + q), metal));
      const p1 = parts.length;
      parts.push(...lp);
      tint(p1, railC);
    }
    handled.add(d.id);
  }
  return { handled, geo: parts.length ? join(parts) : null };
}

// ---------------------------------------------------------------------------
// Measured skin
// ---------------------------------------------------------------------------

// The skin's height straight above each station (body frame), measured once by casting rays up from
// below the station through the hero airframe with the gear up: 9 samples 0.35 m apart, centred on
// the station's z. null: nothing above there (ahead of a leading edge, past a trailing edge).
const SKIN: Partial<Record<string, Record<number, Skin>>> = {
  FA18EF: {
    2: { x: -4.3, z: 2, y: [null, null, 0.239, 0.226, 0.211, 0.211, 0.223, 0.241, 0.263] },
    3: { x: -3.45, z: 1.6, y: [null, null, 0.255, 0.233, 0.216, 0.212, 0.22, 0.235, 0.255] },
    4: { x: -2.3, z: 1.25, y: [null, 0.292, 0.262, 0.239, 0.226, 0.224, 0.231, 0.244, 0.261] },
    // (5 and 7: the trunk's lower corner beside the missile, where its launcher's foot sits)
    5: { x: -1.26, z: 2.2, y: [-0.66, -0.66, -0.66, -0.66, -0.66, -0.66, -0.66, -0.66, -0.66] },
    6: { x: 0, z: 0.6, y: [-0.492, -0.494, -0.503, -0.527, -0.562, -0.589, -0.603, -0.625, -0.641] },
    7: { x: 1.26, z: 2.2, y: [-0.66, -0.66, -0.66, -0.66, -0.66, -0.66, -0.66, -0.66, -0.66] },
    8: { x: 2.3, z: 1.25, y: [null, 0.292, 0.262, 0.239, 0.226, 0.224, 0.231, 0.244, 0.261] },
    9: { x: 3.45, z: 1.6, y: [null, null, 0.255, 0.233, 0.216, 0.212, 0.22, 0.235, 0.255] },
    10: { x: 4.3, z: 2, y: [null, null, 0.239, 0.226, 0.211, 0.211, 0.223, 0.241, 0.263] },
  },
  F35A: {
    // (1 and 10: over the pylons, which stand inboard of their missiles)
    1: { x: -4.914, z: 2.4, y: [null, null, -0.021, 0.006, 0.023, 0.058, 0.087, 0.109, null] },
    2: { x: -4.2545, z: 2.3, y: [null, -0.01, -0.008, -0.012, -0.001, 0.023, 0.048, 0.067, 0.087] },
    3: { x: -3.073, z: 1.45, y: [null, null, -0.019, -0.037, -0.045, -0.051, -0.046, -0.041, -0.032] },
    8: { x: 3.073, z: 1.45, y: [null, null, -0.019, -0.037, -0.045, -0.051, -0.046, -0.041, -0.032] },
    9: { x: 4.2545, z: 2.3, y: [null, -0.01, -0.008, -0.012, -0.001, 0.023, 0.048, 0.067, 0.087] },
    10: { x: 4.914, z: 2.4, y: [null, null, -0.021, 0.006, 0.023, 0.058, 0.087, 0.109, null] },
  },
  F15EX: {
    // (the wing's 17 samples long: the pylons run nearly the whole chord)
    1: { x: -4.55, z: 3.45, y: [null, null, null, null, null, 0.275, 0.28, 0.281, 0.281, 0.285, 0.293, 0.305, 0.32, 0.339, null, null, null] },
    3: { x: -3, z: 2.45, y: [null, null, null, 0.287, 0.278, 0.269, 0.261, 0.254, 0.248, 0.248, 0.251, 0.259, 0.269, 0.283, 0.3, 0.32, null] },
    5: { x: -1.98, z: -0.5, y: [null, null, -0.467, -0.603, -0.659, -0.693, -0.715, -0.729, -0.733] },
    6: { x: -1.98, z: 3.35, y: [-0.732, -0.728, -0.719, -0.707, -0.696, -0.683, -0.665, -0.65, -0.628] },
    7: { x: 0, z: 0.4, y: [-0.597, -0.593, -0.589, -0.588, -0.587, -0.586, -0.586, -0.586, -0.586] },
    8: { x: 1.98, z: 3.35, y: [-0.732, -0.728, -0.719, -0.707, -0.696, -0.683, -0.665, -0.65, -0.628] },
    9: { x: 1.98, z: -0.5, y: [null, null, -0.467, -0.603, -0.659, -0.693, -0.715, -0.729, -0.733] },
    10: { x: 3, z: 2.45, y: [null, null, null, 0.287, 0.278, 0.269, 0.261, 0.254, 0.248, 0.248, 0.251, 0.259, 0.269, 0.283, 0.3, 0.32, null] },
    12: { x: 4.55, z: 3.45, y: [null, null, null, null, null, 0.275, 0.28, 0.281, 0.281, 0.285, 0.293, 0.305, 0.32, 0.339, null, null, null] },
  },
  F16C: {
    // (1 and 9: the missiles ride on the tip launchers' outer side, with nothing above them; the skin beside the
    // warning antenna on the leading edge at 2 and 8 and beside the belly light at 5)
    2: { x: -3.95, z: 1.45, y: [null, null, null, null, 0.012, 0.007, 0.015, 0.033, 0.052] },
    3: { x: -3, z: 1.2, y: [null, null, null, null, null, null, null, 0, -0.005, -0.002, 0.008, 0.02, 0.032, 0.044, null, null, null] },
    4: { x: -2.05, z: 0.5, y: [null, null, null, null, null, null, null, -0.007, -0.012, -0.013, -0.007, 0.001, 0.01, 0.019, 0.027, 0.035, null] },
    5: { x: 0, z: 0.45, y: [-0.89, -0.882, -0.878, -0.867, -0.857, -0.846, -0.835, -0.822, -0.816] },
    6: { x: 2.05, z: 0.5, y: [null, null, null, null, null, null, null, -0.007, -0.012, -0.013, -0.007, 0.001, 0.01, 0.019, 0.027, 0.035, null] },
    7: { x: 3, z: 1.2, y: [null, null, null, null, null, null, null, 0, -0.005, -0.002, 0.008, 0.02, 0.032, 0.044, null, null, null] },
    8: { x: 3.95, z: 1.45, y: [null, null, null, null, 0.012, 0.007, 0.015, 0.033, 0.052] },
  },
  TYPHOON: {
    // (1 and 11, 2 and 10, 3 and 9: the wing over the pylons, beside the flap fairings; 4, 5, 7 and 8: the roof of the missile hollows)
    1: { x: -4.555, z: 3.35, y: [null, null, null, -0.425, -0.426, -0.42, -0.398, -0.375, -0.349] },
    2: { x: -3.725, z: 2.9, y: [-0.44, -0.445, -0.449, -0.458, -0.461, -0.454, -0.438, -0.422, -0.403] },
    3: { x: -2.9, z: 2.2, y: [-0.45, -0.456, -0.466, -0.482, -0.49, -0.488, -0.48, -0.467, -0.455] },
    4: { x: -0.96, z: -1.07, y: [-0.722, -0.712, -0.697, -0.683, -0.67, -0.659, -0.649, -0.641, -0.634] },
    5: { x: -1.047, z: 3.62, y: [-0.612, -0.59, -0.571, -0.554, -0.525, -0.506, -0.485, -0.462, -0.43] },
    6: { x: 0, z: 1.8, y: [-0.831, -0.817, -0.802, -0.787, -0.771, -0.751, -0.729, -0.706, -0.68] },
    7: { x: 1.047, z: 3.62, y: [-0.612, -0.59, -0.571, -0.554, -0.525, -0.506, -0.485, -0.462, -0.43] },
    8: { x: 0.96, z: -1.07, y: [-0.722, -0.712, -0.697, -0.683, -0.67, -0.659, -0.649, -0.641, -0.634] },
    9: { x: 2.9, z: 2.2, y: [-0.45, -0.456, -0.466, -0.482, -0.49, -0.488, -0.48, -0.467, -0.455] },
    10: { x: 3.725, z: 2.9, y: [-0.44, -0.445, -0.449, -0.458, -0.461, -0.454, -0.438, -0.422, -0.403] },
    11: { x: 4.555, z: 3.35, y: [null, null, null, -0.425, -0.426, -0.42, -0.398, -0.375, -0.349] },
  },
  SU35: {
    // (1 and 12: the launch rail that the wingtip wears with a missile)
    1: { x: -7.369, z: 3.2, y: [null, 0.162, 0.162, 0.162, 0.162, 0.162, 0.162, 0.162, 0.198] },
    2: { x: -6.24, z: 2.8, y: [null, null, 0.24, 0.239, 0.244, 0.248, 0.252, 0.258, 0.265] },
    3: { x: -4.72, z: 1.7, y: [null, 0.257, 0.249, 0.244, 0.245, 0.247, 0.247, 0.249, 0.25] },
    4: { x: -3.58, z: 1.2, y: [0.263, 0.254, 0.248, 0.247, 0.248, 0.247, 0.247, 0.246, 0.247] },
    5: { x: -1.285, z: 0.4, y: [-0.991, -0.998, -0.997, -0.992, -0.986, -0.98, -0.974, -0.967, -0.96] },
    6: { x: 0, z: -0.3, y: [-0.049, -0.049, -0.049, -0.049, -0.049, -0.049, -0.049, -0.048, -0.048] },
    7: { x: 0, z: 4.55, y: [-0.063, -0.102, -0.14, -0.163, -0.177, -0.189, -0.2, -0.195, -0.209] },
    8: { x: 1.285, z: 0.4, y: [-0.991, -0.997, -0.996, -0.992, -0.986, -0.98, -0.974, -0.967, -0.96] },
    9: { x: 3.58, z: 1.2, y: [0.263, 0.254, 0.248, 0.247, 0.248, 0.247, 0.247, 0.246, 0.247] },
    10: { x: 4.72, z: 1.7, y: [null, 0.257, 0.249, 0.244, 0.245, 0.247, 0.247, 0.249, 0.25] },
    11: { x: 6.24, z: 2.8, y: [null, null, 0.24, 0.239, 0.243, 0.248, 0.252, 0.258, 0.265] },
    12: { x: 7.369, z: 3.2, y: [null, 0.162, 0.162, 0.162, 0.162, 0.162, 0.162, 0.162, 0.198] },
  },
  RAFALE: {
    // (1 and 13: the missiles ride on the tip rails' outer side, nothing above them; 5 and 9: under the intakes' lips; 6 and 8: the
    // engines' lower corner, where the slanting pylons have their feet)
    2: { x: -4.25, z: 2.6, y: [null, null, null, null, null, null, null, -0.264, -0.27, -0.262, -0.247, -0.223, -0.194, -0.16, null, null, null] },
    3: { x: -3.2, z: 1.55, y: [null, null, null, null, null, null, -0.188, -0.219, -0.231, -0.235, -0.231, -0.223, -0.21, -0.195, -0.176, -0.154, -0.13] },
    4: { x: -2.1, z: 0.9, y: [null, null, null, null, null, -0.16, -0.181, -0.192, -0.198, -0.199, -0.197, -0.192, -0.184, -0.173, -0.16, -0.145, -0.128] },
    5: { x: -1.07, z: -1.89, y: [-0.6, -0.6, -0.604, -0.59, -0.588, -0.592, -0.603, -0.603, -0.597] },
    6: { x: -1.13, z: 1.9, y: [-0.525, -0.51, -0.495, -0.474, -0.447, -0.417, -0.383, -0.349, -0.311] },
    7: { x: 0, z: -0.1, y: [-0.625, -0.623, -0.62, -0.616, -0.614, -0.61, -0.604, -0.598, -0.591] },
    8: { x: 1.13, z: 1.9, y: [-0.525, -0.51, -0.495, -0.474, -0.447, -0.417, -0.383, -0.349, -0.311] },
    9: { x: 1.07, z: -1.89, y: [-0.6, -0.6, -0.604, -0.59, -0.588, -0.592, -0.603, -0.603, -0.597] },
    10: { x: 2.1, z: 0.9, y: [null, null, null, null, null, -0.16, -0.181, -0.192, -0.198, -0.199, -0.197, -0.192, -0.184, -0.173, -0.16, -0.145, -0.128] },
    11: { x: 3.2, z: 1.55, y: [null, null, null, null, null, null, -0.188, -0.219, -0.231, -0.235, -0.231, -0.223, -0.21, -0.195, -0.176, -0.154, -0.13] },
    12: { x: 4.25, z: 2.6, y: [null, null, null, null, null, null, null, -0.264, -0.27, -0.262, -0.247, -0.223, -0.194, -0.16, null, null, null] },
  },
  MIG31: {
    // (3 to 6: the belly beside the ejectors' recesses, mig31Shape.ts)
    1: { x: -4.65, z: 2.95, y: [null, null, 0.197, 0.16, 0.163, 0.164, 0.167, 0.173, 0.168] },
    2: { x: -3.42, z: 2.25, y: [null, 0.352, 0.303, 0.291, 0.288, 0.285, 0.286, 0.287, 0.288] },
    3: { x: -0.46, z: -2.16, y: [-0.713, -0.707, -0.729, -0.749, -0.768, -0.797, -0.819, -0.841, -0.862] },
    4: { x: -0.46, z: 2.28, y: [-0.943, -0.955, -0.966, -0.976, -0.988, -1.005, -1.013, -1.021, -1.032] },
    5: { x: 0.46, z: 2.28, y: [-0.943, -0.955, -0.966, -0.976, -0.988, -1.005, -1.013, -1.021, -1.032] },
    6: { x: 0.46, z: -2.16, y: [-0.713, -0.707, -0.729, -0.749, -0.768, -0.797, -0.819, -0.841, -0.862] },
    7: { x: 3.42, z: 2.25, y: [null, 0.352, 0.303, 0.291, 0.288, 0.285, 0.286, 0.287, 0.288] },
    8: { x: 4.65, z: 2.95, y: [null, null, 0.197, 0.16, 0.163, 0.164, 0.167, 0.173, 0.168] },
  },
  // (the J-20's from j20Shape.ts's own wing, 17 samples: its pylons start under the leading edge)
  J20: {
    1: { x: -4.55, z: 3.05, y: [null, null, null, null, null, null, null, null, 0.195, 0.173, 0.157, 0.147, 0.143, 0.145, 0.151, 0.158, 0.168] },
    2: { x: -3.1, z: 1.6, y: [null, null, null, null, null, null, null, null, 0.24, 0.194, 0.149, 0.121, 0.112, 0.106, 0.105, 0.108, 0.113] },
    9: { x: 3.1, z: 1.6, y: [null, null, null, null, null, null, null, null, 0.24, 0.194, 0.149, 0.121, 0.112, 0.106, 0.105, 0.108, 0.113] },
    10: { x: 4.55, z: 3.05, y: [null, null, null, null, null, null, null, null, 0.195, 0.173, 0.157, 0.147, 0.143, 0.145, 0.151, 0.158, 0.168] },
  },
  X15: {
    1: { x: -0.95, z: 0.6, y: [-0.439, -0.439, -0.44, -0.44, -0.44, -0.44, -0.44, -0.44, -0.44] },
    2: { x: 0.95, z: 0.6, y: [-0.439, -0.439, -0.44, -0.44, -0.44, -0.44, -0.44, -0.44, -0.44] },
  },
  SU57: {
    1: { x: -5.1, z: 3.45, y: [null, null, -0.283, -0.307, -0.327, -0.338, -0.335, -0.324, -0.309] },
    2: { x: -3.95, z: 2.85, y: [-0.306, -0.322, -0.337, -0.349, -0.351, -0.343, -0.326, -0.308, -0.289] },
    3: { x: -1.32, z: 1.4, y: [-1.101, -1.109, -1.107, -1.097, -1.082, -1.07, -1.063, -1.063, -1.067] },
    10: { x: 1.32, z: 1.4, y: [-1.101, -1.109, -1.107, -1.097, -1.082, -1.07, -1.063, -1.063, -1.067] },
    11: { x: 3.95, z: 2.85, y: [-0.306, -0.322, -0.337, -0.349, -0.351, -0.343, -0.326, -0.308, -0.289] },
    12: { x: 5.1, z: 3.45, y: [null, null, -0.283, -0.307, -0.327, -0.338, -0.335, -0.324, -0.309] },
  },
  GRIPEN: {
    // (1 and 10: the pods at the wingtips; 2, 3, 8 and 9: along the pylons' feet; 4 and 7: the belly's own rails)
    1: { x: -4.275, z: 3.35, y: [null, null, -0.156, -0.149, -0.143, -0.136, -0.128, -0.118, -0.105] },
    2: { x: -2.91, z: 3.3, y: [null, -0.037, -0.051, -0.059, -0.154, -0.202, -0.21, -0.184, -0.112] },
    3: { x: -1.93, z: 2, y: [null, null, -0.043, -0.058, -0.079, -0.13, -0.154, -0.167, -0.168] },
    4: { x: -0.472, z: 2.4, y: [-0.551, -0.548, -0.544, -0.54, -0.537, -0.533, -0.409, -0.408, -0.407] },
    5: { x: 0, z: 1.5, y: [-0.555, -0.557, -0.554, -0.551, -0.546, -0.541, -0.537, -0.535, -0.535] },
    6: { x: 0.8, z: -1, y: [-0.362, -0.399, -0.432, -0.459, -0.483, -0.498, -0.507, -0.508, -0.508] },
    7: { x: 0.472, z: 2.4, y: [-0.551, -0.548, -0.544, -0.54, -0.537, -0.533, -0.408, -0.407, -0.406] },
    8: { x: 1.93, z: 2, y: [null, null, -0.043, -0.058, -0.079, -0.13, -0.154, -0.167, -0.168] },
    9: { x: 2.91, z: 3.3, y: [null, -0.037, -0.051, -0.059, -0.154, -0.202, -0.21, -0.184, -0.112] },
    10: { x: 4.275, z: 3.35, y: [null, null, -0.154, -0.148, -0.141, -0.134, -0.126, -0.116, -0.104] },
  },
};
