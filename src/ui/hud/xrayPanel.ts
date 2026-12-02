// The x-ray's spec sheet (a HUD panel on the right) and its callouts (lines from each system inside the
// jet to its name). The panel lists the jet's full spec from specs.ts plus what it carries now.

import * as THREE from 'three';
import type { Game } from '../../game/game';
import type { HudPainter } from './hudDraw';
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

  /** the panel and the callouts, while the x-ray is on */
  update(dt: number, g: Game, painter: HudPainter): void {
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
    this.callouts(g, painter);
  }

  /** a line from each system to its name, pushed out from the middle of the screen */
  private callouts(g: Game, painter: HudPainter): void {
    const v = g.xray.visual;
    if (!v) return;
    const cam = g.renderer.camera;
    const c = painter.ctx;
    const w = new THREE.Vector3();
    const BOLD = "bold 11px 'Share Tech Mono', Consolas, monospace";
    const SMALL = "10px 'Share Tech Mono', Consolas, monospace";
    c.save();
    const shown: { lab: (typeof g.xray.labels)[number]; x: number; y: number; width: number }[] = [];
    for (const lab of g.xray.labels) {
      w.copy(lab.at);
      v.body.localToWorld(w);
      const sp = painter.project(cam, w);
      if (!sp.on) continue;
      c.font = BOLD;
      let width = c.measureText(lab.title).width;
      c.font = SMALL;
      if (lab.detail) width = Math.max(width, c.measureText(lab.detail).width);
      shown.push({ lab, x: sp.x, y: sp.y, width });
    }
    const pos = layoutCallouts(shown, painter.w, painter.h);
    c.lineWidth = 1.2;
    c.shadowColor = 'rgba(0,0,0,0.9)';
    c.shadowBlur = 3;
    c.textBaseline = 'middle';
    shown.forEach(({ lab, x, y }, i) => {
      const { ex, ey, right } = pos[i];
      const col = hex(XRAY_COLORS[lab.kind]);
      c.strokeStyle = col;
      c.fillStyle = col;
      c.beginPath();
      c.arc(x, y, 2.5, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(ex, ey);
      c.lineTo(ex + (right ? 14 : -14), ey);
      c.stroke();
      c.textAlign = right ? 'left' : 'right';
      const tx = ex + (right ? 18 : -18);
      c.font = BOLD;
      c.fillText(lab.title, tx, ey - (lab.detail ? 6 : 0));
      if (lab.detail) {
        c.fillStyle = 'rgba(225,235,245,0.9)';
        c.font = SMALL;
        c.fillText(lab.detail, tx, ey + 7);
      }
    });
    c.restore();
  }
}

/** GUESS (by eye): how far a name sits from its point, and the least gap between two names on one side (px) */
export const CALLOUT_OUT = 70;
export const CALLOUT_GAP = 28;

/**
 * Where each callout's name goes: out to the side its point is on (the other side if the text would run off
 * the screen), names on one side kept CALLOUT_GAP apart, all of them on the screen.
 */
export function layoutCallouts(pts: { x: number; y: number; width: number }[], W: number, H: number): { ex: number; ey: number; right: boolean }[] {
  const cy = H / 2;
  const out = pts.map((p) => {
    let right = p.x >= W / 2;
    if (right && p.x + CALLOUT_OUT + 18 + p.width > W - 8) right = false;
    else if (!right && p.x - CALLOUT_OUT - 18 - p.width < 8) right = true;
    const ex = p.x + (right ? CALLOUT_OUT : -CALLOUT_OUT);
    const ey = p.y + Math.sign(p.y - cy || 1) * 36;
    return { ex, ey, right };
  });
  for (const side of [true, false]) {
    const idx = out.map((_, i) => i).filter((i) => out[i].right === side).sort((a, b) => out[a].ey - out[b].ey);
    for (let k = 1; k < idx.length; k++) {
      const prev = out[idx[k - 1]], cur = out[idx[k]];
      if (cur.ey - prev.ey < CALLOUT_GAP) cur.ey = prev.ey + CALLOUT_GAP;
    }
    // (pushed off the bottom: the whole column moves up)
    const last = idx.length ? out[idx[idx.length - 1]].ey : 0;
    const over = last - (H - 16);
    if (over > 0) for (const i of idx) out[i].ey -= over;
    for (const i of idx) out[i].ey = Math.max(16, out[i].ey);
  }
  return out;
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
