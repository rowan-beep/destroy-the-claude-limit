// The x-ray's spec sheet: a compact HUD panel on the right, above the controls panel, shown while the x-ray is
// on. It lists the jet's full spec from specs.ts plus what it carries now, and the x-ray's colour key. It hides
// nothing and moves nothing (the player's rule for the x-ray).

import type { Game } from '../../game/game';
import type { AircraftSpec } from '../../aircraft/specs';
import type { Aircraft } from '../../aircraft/aircraft';
import { XRAY_COLORS, XRAY_ENGINE, type XrayKind } from '../../aircraft/models/xray';
import { el, clearEl, setClass, setText } from '../dom';
import { FT, LB, LBF, NM } from '../../core/constants';

const LEGEND: [XrayKind, string][] = [
  ['engine', 'ENGINES'],
  ['fuel', 'FUEL'],
  ['radar', 'RADAR'],
  ['gun', 'GUN & AMMO'],
  ['crew', 'CREW'],
  ['gear', 'LANDING GEAR'],
  ['weapons', 'WEAPONS'],
  ['bay', 'WEAPONS BAYS'],
];

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const n0 = (v: number) => Math.round(v).toLocaleString('en-US');

/** the spec sheet's rows: [label, value] under section titles (a row with no value is a title) */
export function specRows(s: AircraftSpec, metric: boolean): [string, string?][] {
  const len = (m: number, ft: number) => (metric ? `${m.toFixed(1)} m` : `${ft.toFixed(1)} ft`);
  const mass = (kg: number) => (metric ? `${n0(kg)} kg` : `${n0(kg / LB)} lb`);
  const force = (lbf: number) => (metric ? `${(lbf * LBF / 1000).toFixed(1)} kN` : `${n0(lbf)} lbf`);
  const rows: [string, string?][] = [
    ['AIRFRAME'],
    ['Role', s.role],
    ['Crew', String(s.crew)],
    ['Length · span · height', `${len(s.length, s.lengthFt)} · ${len(s.span, s.wingspanFt)} · ${len(s.height, s.heightFt)}`],
    ['Empty · max take-off', `${mass(s.emptyMass)} · ${mass(s.maxTakeoff)}`],
    ['Wing area', metric ? `${s.wingArea.toFixed(1)} m²` : `${n0(s.wingArea / (FT * FT))} ft²`],
    ['Flight controls', s.flightControl],
    [s.rocket ? 'ROCKET' : 'ENGINES'],
    ['Engine', s.engineName],
    [s.rocket ? 'Thrust (sea level · vacuum)' : 'Thrust each (dry · afterburner)', s.rocket ? `${force(s.thrustMilLbf)} · ${force(s.rocket.vacLbf)}` : `${force(s.thrustMilLbf)} · ${force(s.thrustAbLbf)}`],
    ['Size each', `${XRAY_ENGINE[s.type].length.toFixed(2)} m long · ${XRAY_ENGINE[s.type].dia.toFixed(2)} m across`],
    ...(s.tvcDeg > 0 ? [['Thrust vectoring', `${s.tvcDeg}°${s.tvcPitchOnly ? ' (pitch)' : ' (3D)'}`] as [string, string]] : []),
    ['PERFORMANCE'],
    ['Top speed', `Mach ${s.maxMach.toFixed(2)}`],
    ['Ceiling', metric ? `${n0(s.ceilingFt * FT)} m` : `${n0(s.ceilingFt)} ft`],
    ['G limit', `+${s.gLimit} / ${s.gNeg} (override +${s.gOverride})`],
    ['Roll rate', `${s.rollRate}°/s`],
    ['Combat radius', metric ? `${n0(s.combatRangeNm * NM / 1000)} km` : `${n0(s.combatRangeNm)} NM`],
    ['FUEL'],
    ['Internal', mass(s.internalFuel)],
    ['SENSORS'],
    ['Radar', `${s.radar.name} · ${s.radar.rangeNm} NM`],
    ['IRST', s.irst ? `${s.irst.name} · ${s.irst.rangeNm} NM` : 'none'],
    ['Defensive', `${s.ew.name} · ${s.chaff} chaff · ${s.flares} flares`],
    ['WEAPONS'],
    ['Gun', s.gun.rounds > 0 ? `${s.gun.name} · ${s.gun.rounds} rounds` : s.gun.name],
    ['Hardpoints', `${s.hardpoints} · up to ${s.maxAAM} air-to-air missiles`],
  ];
  return rows;
}

export class XrayPanel {
  private root: HTMLElement;
  private title: HTMLElement;
  private rows: HTMLElement;
  private live: HTMLElement;
  private built = '';
  private timer = 0;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'panel xray-panel hidden', parent);
    this.title = el('div', 'xray-title', this.root);
    this.live = el('div', 'xray-live', this.root);
    this.rows = el('div', 'xray-rows', this.root);
    const lg = el('div', 'xray-legend', this.root);
    for (const [k, name] of LEGEND) {
      const it = el('span', 'xray-key', lg, name);
      it.style.setProperty('--c', hex(XRAY_COLORS[k]));
    }
  }

  /** the panel, while the x-ray is on */
  update(dt: number, g: Game): void {
    const on = g.xray.on && !!g.player;
    setClass(this.root, 'hidden', !on);
    if (!on) {
      this.built = '';
      return;
    }
    const p = g.player!;
    const metric = g.settings.gameplay.units === 'metric';
    const key = `${p.type}:${metric}`;
    if (key !== this.built) {
      this.built = key;
      setText(this.title, `X-RAY · ${p.spec.name.toUpperCase()}`);
      clearEl(this.rows);
      for (const [label, value] of specRows(p.spec, metric)) {
        if (value === undefined) el('div', 'xray-sec', this.rows, label);
        else {
          const r = el('div', 'xray-row', this.rows);
          el('span', 'k', r, label);
          el('span', 'v', r, value);
        }
      }
      this.timer = 0;
    }
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.25;
      setText(this.live, liveLine(p, metric));
    }
  }
}

/** what the jet has on board right now */
function liveLine(p: Aircraft, metric: boolean): string {
  const fuel = p.fm.fuelTotal;
  const pct = Math.round((100 * fuel) / Math.max(1, p.spec.internalFuel));
  const f = metric ? `${n0(fuel)} kg` : `${n0(fuel / LB)} lb`;
  const counts = new Map<string, number>();
  for (const st of p.stations) if (st.store) counts.set(st.store, (counts.get(st.store) ?? 0) + 1);
  const stores = [...counts].map(([t, n]) => `${n}× ${t}`).join(' · ') || 'nothing';
  const gun = p.spec.gun.rounds > 0 ? ` · GUN ${p.gunAmmo}` : '';
  return `NOW: FUEL ${f} (${pct}% of internal) · ${stores}${gun}`;
}
