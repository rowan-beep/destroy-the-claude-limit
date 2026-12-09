// The custom loadout ("CUSTOM BUILD" in the hangar): the player chooses what hangs on each hardpoint of
// their jet. Each station keeps the list of stores its real pylon, rail or bay carries (StationDef.allowed);
// the builder offers the ones this jet can use, and keeps the build to what fits together:
//  - a jet fires only its own radar and IR missiles (spec.missiles), so other missiles a station could
//    carry are not offered (they could never be fired); its tanks and bombs all are;
//  - a pylon store (a fuel tank or a bomb, hung from the pylon's centre) may not run into another store,
//    unless the jet's own presets already carry that pair together (their tandem missiles and the like are
//    drawn as they are);
//  - a lower rail (a quad rack's second tier) needs a missile on the rail above it, and no pylon store on
//    its rack (the lower rails hang from the pylon blade where a tank or bomb would go);
//  - a tank on a dual rack (the Super Hornet's) takes the whole pylon;
//  - one kind of bomb per build (the jet drops one kind: Aircraft.bombType, the bomb sight and the strike modes).
// Loading something that does not fit with what is already there takes the other store off (place()).
// The presets stay as they are; the AI never flies a custom build.

import type { AircraftSpec, AircraftType, LoadoutPreset, StationDef, StoreType } from './specs';
import { STORES } from './specs';
import { storeCenterX, storeCenterY, storeRadius, hungOnRack } from './models/stores';
import { isBomb, MISSILES, BOMBS } from '../weapons/weaponSpecs';

/** the custom build's loadout id (the AI's restricted stores use 'custom', see Aircraft.setStores) */
export const BUILD_ID = 'build';
export const BUILD_NAME = 'CUSTOM BUILD';

/** station id -> store */
export type Build = Record<number, StoreType>;

/** GUESS (picked so no preset store pair is flagged): stores closer than this (m, surface to surface) run into each other */
export const CLASH_GAP = 0.02;

// ---------------------------------------------------------------------------
// Where the saved builds live (the player's settings; see useBuilds in main.ts)
// ---------------------------------------------------------------------------

let saved: Partial<Record<string, Record<string, StoreType>>> = {};
let persist: () => void = () => {};

/** Keep the builds in this object (the settings' customLoadouts) and call `save` after each change. */
export function useBuilds(store: Partial<Record<string, Record<string, StoreType>>>, save: () => void): void {
  saved = store;
  persist = save;
}

/** the player's saved build for this jet, as saved (null: none yet) */
export function savedBuild(type: AircraftType): Build | null {
  const s = saved[type];
  if (!s || typeof s !== 'object') return null;
  const out: Build = {};
  for (const [k, v] of Object.entries(s)) out[Number(k)] = v;
  return out;
}

/** Save the player's build for this jet (cleaned up first: see sanitize). */
export function saveBuild(spec: AircraftSpec, build: Build): Build {
  const clean = sanitize(spec, build);
  const out: Record<string, StoreType> = {};
  for (const [k, v] of Object.entries(clean)) out[k] = v;
  saved[spec.type] = out;
  persist();
  return clean;
}

/** can this jet have a custom build (it has somewhere to hang a store) */
export function canBuild(spec: AircraftSpec): boolean {
  return spec.stations.some((d) => offered(spec, d).length > 0);
}

/**
 * The loadout with this id: one of the jet's presets, or the player's custom build (BUILD_ID; with no
 * build saved yet, the jet's first preset to start from). undefined: no such loadout.
 */
export function findLoadout(spec: AircraftSpec, id: string | undefined): LoadoutPreset | undefined {
  if (id === BUILD_ID && canBuild(spec)) {
    const b = savedBuild(spec.type);
    const stores = sanitize(spec, b ?? spec.loadouts[0]?.stores ?? {});
    return { id: BUILD_ID, name: `${BUILD_NAME} — ${summary(stores)}`, stores };
  }
  return spec.loadouts.find((l) => l.id === id);
}

// ---------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------

/** the stores this jet can use from a station's list: its own missiles, tanks and bombs */
export function offered(spec: AircraftSpec, def: StationDef): StoreType[] {
  return def.allowed.filter((s) => s === 'TANK' || isBomb(s) || s === spec.missiles.radar || s === spec.missiles.ir);
}

const isMissile = (s: StoreType) => s !== 'TANK' && !isBomb(s);

/** the rail above a lower-tier station: the same rack, the same x and z, not itself a lower rail */
export function railAbove(spec: AircraftSpec, def: StationDef): StationDef | null {
  if (!def.rackLow || def.rack === undefined) return null;
  return spec.stations.find((d) => d !== def && !d.rackLow && d.rack === def.rack && Math.abs(d.pos[0] - def.pos[0]) < 1e-6 && Math.abs(d.pos[2] - def.pos[2]) < 1e-6) ?? null;
}

/** the store pairs a preset carries together (`id:store|id:store`), which are never a clash */
const presetPairs = new WeakMap<AircraftSpec, Set<string>>();
function pairsOf(spec: AircraftSpec): Set<string> {
  let p = presetPairs.get(spec);
  if (!p) {
    p = new Set();
    for (const l of spec.loadouts)
      for (const [a, sa] of Object.entries(l.stores)) for (const [b, sb] of Object.entries(l.stores)) if (a !== b) p.add(`${a}:${sa}|${b}:${sb}`);
    presetPairs.set(spec, p);
  }
  return p;
}

/** do these two loaded stations get in each other's way (see the rules at the top) */
export function clash(spec: AircraftSpec, da: StationDef, sa: StoreType, db: StationDef, sb: StoreType): boolean {
  if (da.id === db.id) return true;
  // one kind of bomb at a time (a preset that mixes them is kept as it is)
  if (isBomb(sa) && isBomb(sb) && sa !== sb && !pairsOf(spec).has(`${da.id}:${sa}|${db.id}:${sb}`)) return true;
  // a dual rack's tank hangs alone
  if (da.dual && db.dual && da.rack !== undefined && da.rack === db.rack && (sa === 'TANK' || sb === 'TANK')) return true;
  // the lower rails and a pylon store share the pylon's blade
  if (da.rack !== undefined && da.rack === db.rack && ((da.rackLow && hungOnRack(sb)) || (db.rackLow && hungOnRack(sa)))) return true;
  // only a tank or a bomb is big enough to run into its neighbours
  if (!hungOnRack(sa) && !hungOnRack(sb)) return false;
  if (pairsOf(spec).has(`${da.id}:${sa}|${db.id}:${sb}`)) return false;
  const az = da.pos[2], bz = db.pos[2];
  if (Math.abs(az - bz) >= (STORES[sa].length + STORES[sb].length) / 2) return false;
  const gap = Math.hypot(storeCenterX(da, sa) - storeCenterX(db, sb), storeCenterY(da, sa) - storeCenterY(db, sb)) - storeRadius(sa) - storeRadius(sb);
  return gap < CLASH_GAP;
}

/** why this store cannot go on this station with the rest of the build as it is (null: it can) */
export function blocker(spec: AircraftSpec, build: Build, id: number, store: StoreType): string | null {
  const def = spec.stations.find((d) => d.id === id);
  if (!def) return 'no such station';
  if (!offered(spec, def).includes(store)) return `${storeName(store)} does not go here`;
  const above = railAbove(spec, def);
  if (above && !(build[above.id] && isMissile(build[above.id]))) return 'needs a missile on the rail above';
  for (const d of spec.stations) {
    const s = build[d.id];
    if (!s || d.id === id) continue;
    if (clash(spec, def, store, d, s)) return `in the way of the ${storeName(s)} on ${hardpointName(d)}`;
  }
  return null;
}

/** The build with everything that does not fit taken off (stations in order; the first one keeps its store). */
export function sanitize(spec: AircraftSpec, build: Build): Build {
  const out: Build = {};
  // upper rails and pylons first, so a lower rail sees the rail above it
  const order = [...spec.stations].sort((a, b) => (a.rackLow ? 1 : 0) - (b.rackLow ? 1 : 0) || a.id - b.id);
  for (const d of order) {
    const s = build[d.id];
    if (s && blocker(spec, out, d.id, s) === null) out[d.id] = s;
  }
  return out;
}

/**
 * Put a store on a station (null: empty it), and on its mirror image too when `mirror` (if the store goes
 * there). Whatever the new store is in the way of comes off, and a lower rail with nothing above it.
 * Returns the new build and the stations that were emptied to make room.
 */
export function place(spec: AircraftSpec, build: Build, id: number, store: StoreType | null, mirror = false): { build: Build; removed: number[] } {
  const next: Build = { ...build };
  const targets = [id];
  const def = spec.stations.find((d) => d.id === id);
  const m = def && mirror ? mirrorOf(spec, def) : null;
  if (m && (store === null || offered(spec, m).includes(store))) targets.push(m.id);
  for (const t of targets) {
    delete next[t];
    if (!store) continue;
    const td = spec.stations.find((d) => d.id === t)!;
    for (const d of spec.stations) {
      const s = next[d.id];
      if (s && !targets.includes(d.id) && clash(spec, td, store, d, s)) delete next[d.id];
    }
    next[t] = store;
  }
  // a store that still cannot go (a lower rail with no missile above) is not loaded
  const clean = sanitize(spec, next);
  const removed = Object.keys(build).map(Number).filter((k) => !clean[k] && !targets.includes(k));
  return { build: clean, removed };
}

/** the station on the other side: x mirrored, the same height and z, the same kind of rail */
export function mirrorOf(spec: AircraftSpec, def: StationDef): StationDef | null {
  if (Math.abs(def.pos[0]) < 1e-3) return null;
  return (
    spec.stations.find(
      (d) => d !== def && Math.abs(d.pos[0] + def.pos[0]) < 1e-3 && Math.abs(d.pos[1] - def.pos[1]) < 1e-3 && Math.abs(d.pos[2] - def.pos[2]) < 1e-3 && !!d.rackLow === !!def.rackLow,
    ) ?? null
  );
}

// ---------------------------------------------------------------------------
// Names for the hangar
// ---------------------------------------------------------------------------

/** a hardpoint as the player sees it: one pylon (with its rails), one rail, or one bay station */
export interface Hardpoint {
  key: string;
  name: string;
  /** -1 left, 0 centre, 1 right */
  side: -1 | 0 | 1;
  stations: StationDef[];
}

const WORDS: Record<string, string> = {
  LW: 'LEFT WING', RW: 'RIGHT WING', LWT: 'LEFT WINGTIP', RWT: 'RIGHT WINGTIP', L: 'LEFT', R: 'RIGHT', OB: 'OUTBOARD', IB: 'INBOARD',
  MID: 'MIDDLE', CFT: 'CONFORMAL', CL: 'CENTRELINE', FUS: 'FUSELAGE', NAC: 'NACELLE', TUN: 'TUNNEL', F: 'FRONT', A: 'REAR',
  LF: 'LEFT FRONT', LA: 'LEFT REAR', RF: 'RIGHT FRONT', RA: 'RIGHT REAR', 'F-L': 'FRONT LEFT', 'F-R': 'FRONT RIGHT', 'A-L': 'REAR LEFT', 'A-R': 'REAR RIGHT',
};

/** a station label in words: 'LW IB' -> 'LEFT WING INBOARD', 'L CFT-F' -> 'LEFT CONFORMAL FRONT' */
export function inWords(label: string): string {
  return label
    .split(' ')
    .map((w) => WORDS[w] ?? w.split('-').map((p) => WORDS[p] ?? p).join(' '))
    .join(' ');
}

/** the hardpoint's name: a rack's label without its rail suffix ('LW IB-O' -> 'LEFT WING INBOARD') */
function hardpointLabel(def: StationDef): string {
  return def.rack !== undefined ? def.label.replace(/-[A-Z]+$/, '') : def.label;
}

export function hardpointName(def: StationDef): string {
  return inWords(hardpointLabel(def));
}

/** the jet's hardpoints, left wingtip to right wingtip (a rack's rails together) */
export function hardpoints(spec: AircraftSpec): Hardpoint[] {
  const out: Hardpoint[] = [];
  const byRack = new Map<number, Hardpoint>();
  for (const d of spec.stations) {
    if (offered(spec, d).length === 0) continue;
    if (d.rack !== undefined) {
      let h = byRack.get(d.rack);
      if (!h) {
        h = { key: `rack${d.rack}`, name: hardpointName(d), side: d.rack < 0 ? -1 : 1, stations: [] };
        byRack.set(d.rack, h);
        out.push(h);
      }
      h.stations.push(d);
    } else out.push({ key: `st${d.id}`, name: hardpointName(d), side: Math.abs(d.pos[0]) < 0.05 ? 0 : d.pos[0] < 0 ? -1 : 1, stations: [d] });
  }
  const x = (h: Hardpoint) => (h.stations[0].rack ?? h.stations[0].pos[0]);
  out.sort((a, b) => x(a) - x(b) || a.stations[0].pos[2] - b.stations[0].pos[2]);
  // a rack's rails: upper before lower, outer before inner
  for (const h of out) h.stations.sort((a, b) => (a.rackLow ? 1 : 0) - (b.rackLow ? 1 : 0) || Math.abs(b.pos[0]) - Math.abs(a.pos[0]));
  return out;
}

/** one station's place on its hardpoint: 'OUTER RAIL', 'LOWER INNER RAIL' ('' for a hardpoint of one) */
export function railName(spec: AircraftSpec, def: StationDef): string {
  if (def.rack === undefined) return '';
  const outer = Math.abs(def.pos[0]) > Math.abs(def.rack);
  const pylon = offered(spec, def).some(hungOnRack);
  return `${def.rackLow ? 'LOWER ' : ''}${def.dual ? (outer ? 'OUTER' : 'INNER') : outer ? 'OUTER RAIL' : 'INNER RAIL'}${pylon && !def.dual ? ' / PYLON' : ''}`;
}

/** a store's short name: 'AIM-120D', 'GBU-31', 'FUEL TANK' */
export function storeName(s: StoreType): string {
  if (s === 'TANK') return 'FUEL TANK';
  if (isBomb(s)) return BOMBS[s].short;
  return MISSILES[s].short;
}

/** '8× AIM-120D · 4× AIM-9X · FUEL TANK' ('CLEAN' when empty) */
export function summary(build: Build): string {
  const counts = new Map<StoreType, number>();
  for (const s of Object.values(build)) counts.set(s, (counts.get(s) ?? 0) + 1);
  if (!counts.size) return 'CLEAN';
  return [...counts].map(([s, n]) => (n > 1 ? `${n}× ${storeName(s)}` : storeName(s))).join(' · ');
}

/** the stores' total mass (kg) */
export function buildMass(build: Build): number {
  let m = 0;
  for (const s of Object.values(build)) m += STORES[s].mass;
  return m;
}
