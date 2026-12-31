// SMS / STORES / WEAPONS page: a planform of the jet with every station and
// what hangs on it, the next round up, weapon selection, gun rate, master
// arm state and tank jettison.

import { MfdPage, PageEnv, bottomRow, pageTitle } from './page';
import { C, OsbButton } from '../draw';
import type { AircraftType, StoreType } from '../../aircraft/specs';
import { LB } from '../../core/constants';
import { TANK_FUEL } from '../../aircraft/specs';
import { MISSILES } from '../../weapons/weaponSpecs';

/** Right-half planform outlines, body metres (x right, z aft positive, nose at the smallest z). */
export const PLANFORMS: Record<AircraftType, [number, number][]> = {
  F35A: [
    [0, -8.0], [0.27, -7.4], [0.6, -6.2], [0.98, -4.7], [1.6, -3.5], [1.62, -2.4], [1.7, -1.0], [1.8, -0.5], [2.45, 0.255],
    [5.32, 2.19], [5.32, 3.6], [1.62, 4.33], [1.45, 4.48], [3.36, 5.79], [3.36, 7.23], [1.05, 7.64], [0.55, 6.18], [0, 6.18],
  ],
  J20: [
    [0, -11.24], [0.38, -9.6], [0.75, -8], [0.93, -6.5], [1.1, -5.06], [1.68, -5.55], [2.0, -4.78], [3.85, -2.53], [3.85, -1.75], [2.04, -2.04],
    [2.32, -0.63], [2.7, 0.93], [6.0, 4.7], [6.5, 5.25], [6.5, 6.74], [2.57, 7.45], [2.47, 9.26], [1.93, 9.84], [1.36, 8.5], [0, 8.5],
  ],
  F15EX: [
    [0, -9.85], [0.45, -8.5], [0.66, -6.4], [0.84, -4.6], [1.9, -4.5], [1.95, -1.9], [6.5, 3.17], [6.5, 4.77],
    [1.95, 4.5], [1.75, 5.2], [4.3, 7.8], [4.3, 9.0], [1.5, 9.2], [0.9, 9.6], [0, 9.6],
  ],
  FA18EF: [
    [0, -9.32], [0.3, -8.2], [0.46, -7.0], [0.53, -4.55], [1.14, -3.17], [1.6, -2.05], [1.8, -0.9], [1.88, -0.1], [4.62, 1.44],
    [4.63, 1.27], [6.36, 2.24], [6.36, 4.11], [1.16, 4.35], [1.17, 5.2], [3.58, 7.75], [3.58, 8.8], [3.1, 9.03], [0.93, 7.88], [0.81, 8.22], [0, 8.22],
  ],
  F16C: [
    [0, -7.75], [0.3, -6.4], [0.5, -5.2], [0.56, -4.5], [0.72, -3.0], [0.88, -2.0], [1.0, -0.95], [4.72, 2.17], [4.95, 2.2],
    [4.95, 3.25], [1.05, 3.45], [0.85, 4.6], [2.79, 6.23], [2.79, 6.95], [0.85, 6.9], [0.62, 7.15], [0, 7.15],
  ],
  TYPHOON: [
    [0, -8.0], [0.3, -7.0], [0.48, -6.0], [0.56, -5.6], [1.91, -4.2], [1.91, -3.8], [0.77, -4.05], [0.92, -3.0], [1.05, -1.97],
    [5.2, 3.6], [5.5, 3.3], [5.5, 5.3], [5.2, 4.9], [1.25, 5.08], [0.97, 5.9], [0.93, 6.7], [0.85, 7.6], [0, 7.6],
  ],
  F22: [
    [0, -9.2], [0.45, -7.6], [0.8, -4.9], [1.65, -4.4], [1.7, -1.8], [6.8, 2.79], [6.8, 3.94], [1.9, 5.44],
    [4.45, 7.65], [4.45, 8.8], [1.25, 8.45], [1.0, 8.35], [0, 8.35],
  ],
  RAFALE: [
    [0, -8.0], [0.29, -7.0], [0.5, -5.8], [0.65, -4.8], [0.88, -4.0], [1.1, -3.3], [2.26, -1.9], [2.26, -1.2], [1.45, -1.3],
    [4.85, 2.62], [4.85, 4.3], [1.2, 4.6], [1.17, 5.6], [0.9, 6.0], [0.17, 6.1], [0.1, 7.2], [0, 7.2],
  ],
  X15: [
    [0, -7.66], [0.35, -6.6], [0.6, -5.2], [0.75, -3.8], [1.1, -3.0], [1.1, -0.6], [3.4, 1.45], [3.4, 2.1], [1.1, 2.3],
    [1.1, 4.6], [2.75, 6.6], [2.75, 7.2], [1.0, 7.0], [0.75, 7.66], [0, 7.66],
  ],
  // (Santa's sleigh has no cockpit displays: only satisfies the type)
  SLEIGH: [
    [0, -7.66], [0.35, -6.6], [0.6, -5.2], [0.75, -3.8], [1.1, -3.0], [1.1, -0.6], [3.4, 1.45], [3.4, 2.1], [1.1, 2.3],
    [1.1, 4.6], [2.75, 6.6], [2.75, 7.2], [1.0, 7.0], [0.75, 7.66], [0, 7.66],
  ],
  SR71: [
    [0, -18.6], [0.45, -15.5], [1.0, -12.0], [1.6, -8.5], [2.6, -5.0], [3.2, -3.4], [4.8, -1.0], [8.47, 6.8], [8.47, 9.0],
    [5.0, 10.0], [4.6, 13.6], [3.0, 13.6], [2.6, 10.6], [1.2, 12.6], [0.6, 14.1], [0, 14.1],
  ],
  MIG31: [
    [0, -10.75], [0.35, -9.6], [0.62, -8.2], [0.72, -6.5], [0.78, -5.4], [2.05, -5.3], [2.1, -2.2], [2.15, -1.1],
    [6.73, 3.7], [6.73, 5.2], [2.1, 5.3], [2.0, 7.6], [4.4, 9.9], [4.4, 10.8], [1.7, 10.9], [1.45, 10.9], [0, 10.9],
  ],
  SU57: [
    [0, -10.0], [0.13, -9.9], [0.33, -9.3], [0.5, -8.7], [0.67, -7.9], [0.8, -6.9], [0.9, -5.5], [0.95, -4.0], [2.41, -2.3], [2.55, -1.9], [3.05, -0.1], [6.4, 3.9], [7.05, 4.6], [7.05, 5.55],
    [6.45, 6.05], [3.65, 6.5], [5.03, 8.05], [4.78, 8.7], [2.1, 9.25], [0.45, 9.25], [0.27, 9.7], [0.12, 9.95], [0, 10.1],
  ],
  GRIPEN: [
    [0, -7.36], [0.03, -6.65], [0.2, -6.0], [0.32, -5.5], [0.44, -4.5], [0.47, -2.65], [0.9, -2.42], [1.03, -2.2], [2.3, -0.2], [2.3, 0.25], [1.03, -0.36],
    [1.1, -0.3], [2.2, 1.33], [3.03, 2.35], [3.03, 2.06], [4.17, 3.65], [4.17, 2.3], [4.29, 2.3], [4.29, 5.4], [4.1, 5.5], [4.1, 4.76],
    [0.95, 5.26], [0.89, 5.6], [0.75, 6.0], [0.64, 6.5], [0.47, 7.17], [0.4, 7.85], [0, 7.85],
  ],
  SU35: [
    [0, -11.2], [0.5, -9.6], [0.78, -7.6], [0.9, -6.0], [2.3, -1.2], [7.0, 3.0], [7.0, 4.4], [2.5, 4.9],
    [2.4, 6.2], [5.0, 8.8], [5.0, 9.8], [2.3, 9.9], [1.8, 10.0], [0.6, 10.0], [0.35, 10.8], [0, 10.8],
  ],
};

const STORE_SHORT: Record<StoreType, string> = { AIM120D: '120D', AIM9X: '9X', R77M: 'R77M', R74M: 'R74M', METEOR: 'MTR', MICAIR: 'MICA', TANK: 'TK', GBU31: 'GBU31', GBU32: 'GBU32', GBU39: 'SDB', PAVEWAY4: 'PWIV', AASM: 'AASM', KAB500: 'KAB', R37M: 'R37M', IRIST: 'IRIS', PL15: 'PL15', PL10: 'PL10' };

export const smsPage: MfdPage = {
  id: 'SMS',

  buttons(e: PageEnv): OsbButton[] {
    const p = e.p;
    const b: OsbButton[] = [
      { osb: 0, label: 'GUN', sel: p.selectedWeapon === 'GUN', act: () => e.g.selectWeapon('GUN') },
      { osb: 1, label: STORE_SHORT[p.irMissile], sel: p.selectedWeapon === p.irMissile, color: p.countOf(p.irMissile) ? undefined : C.grey, act: () => e.g.selectWeapon(p.irMissile) },
      { osb: 2, label: STORE_SHORT[p.radarMissile], sel: p.selectedWeapon === p.radarMissile, color: p.countOf(p.radarMissile) ? undefined : C.grey, act: () => e.g.selectWeapon(p.radarMissile) },
      { osb: 5, label: `RATE\n${p.gunRateLow ? 'LOW' : 'HIGH'}`, act: () => (p.gunRateLow = !p.gunRateLow) },
    ];
    if (p.countOf('TANK') > 0) {
      b.push({
        osb: 9,
        label: 'JETT\nTANKS',
        color: C.amber,
        act: () => {
          if (p.dropTanks(e.g.sim)) e.g.message('FUEL TANKS JETTISONED', 'info', 2);
        },
      });
    }
    return [...b, ...bottomRow(e, 'SMS')];
  },

  draw(e: PageEnv): void {
    const { pen, p, w, h } = e;
    pageTitle(e, e.names.sms);
    const spec = p.spec;
    const outline = PLANFORMS[p.type];
    let zMin = Infinity, zMax = -Infinity, xMax = 0;
    for (const [x, z] of outline) {
      zMin = Math.min(zMin, z);
      zMax = Math.max(zMax, z);
      xMax = Math.max(xMax, x);
    }
    const areaW = w - 150, areaH = h - 230;
    const k = Math.min(areaW / (xMax * 2 + 2), areaH / (zMax - zMin));
    const cx = w / 2;
    const top = 92;
    const P = (x: number, z: number): [number, number] => [cx + x * k, top + (z - zMin) * k];

    // airframe outline (mirrored)
    const pts: number[] = [];
    for (const [x, z] of outline) pts.push(...P(x, z));
    for (let i = outline.length - 1; i >= 0; i--) pts.push(...P(-outline[i][0], outline[i][1]));
    pen.color = 'rgba(120,150,170,0.18)';
    pen.poly(pts, true, true);
    pen.color = C.greenDim;
    pen.width(2);
    pen.poly(pts, true);

    // stations
    const sel = p.selectedWeapon;
    const nextUp = sel !== 'GUN' ? p.pickStation(sel) : null;
    for (const st of p.stations) {
      const [x, y0] = P(st.def.pos[0], st.def.pos[2]);
      // a quad rack's lower pair sits under the upper one: drawn just aft of it so both show
      const y = st.def.rackLow ? y0 + 16 : y0;
      const store = st.store;
      if (!store) {
        pen.color = C.grey;
        pen.width(1.5);
        pen.rect(x - 5, y - 5, 10, 10);
        continue;
      }
      const isSel = store === sel;
      const col = store === 'TANK' ? C.cyan : isSel ? C.white : C.green;
      pen.color = col;
      pen.width(2);
      if (store === 'TANK') {
        pen.ctx.beginPath();
        pen.ctx.ellipse(x, y, 7, 22, 0, 0, Math.PI * 2);
        pen.ctx.stroke();
      } else {
        const len = store === p.radarMissile ? 30 : 24;
        pen.line(x, y - len / 2, x, y + len / 2);
        pen.line(x - 6, y + len / 2 - 4, x + 6, y + len / 2 - 4);
        pen.line(x - 4, y - len / 2 + 7, x + 4, y - len / 2 + 7);
      }
      pen.text(STORE_SHORT[store], x, y + (store === 'TANK' ? 36 : 28), { size: 15, color: col, align: 'center', inverse: st === nextUp });
    }

    // gun
    const gunPort = spec.gun.port;
    const [gx, gy] = P(gunPort[0], gunPort[2]);
    pen.color = sel === 'GUN' ? C.white : C.green;
    pen.circle(gx, gy, 5, sel === 'GUN');

    // inventory block
    const lines: [string, string, string?][] = [
      [MISSILES[p.radarMissile].short, String(p.countOf(p.radarMissile)), sel === p.radarMissile ? C.white : undefined],
      [MISSILES[p.irMissile].short, String(p.countOf(p.irMissile)), sel === p.irMissile ? C.white : undefined],
      [spec.gun.name.split(' ').slice(0, 2).join(' '), `${p.gunAmmo}`, sel === 'GUN' ? C.white : undefined],
      ['FLR / CHF', `${p.flares} / ${p.chaff}`],
    ];
    const tanks = p.countOf('TANK');
    if (tanks > 0) lines.push([`TANK x${tanks}`, `${Math.round(p.fm.fuelExternal / LB)} LB`]);
    else lines.push(['TANKS', 'NONE']);
    const bx = 60, by = h - 190;
    pen.ctx.fillStyle = 'rgba(0,0,0,0.5)';
    pen.ctx.fillRect(bx - 6, by - 16, 250, lines.length * 24 + 8);
    lines.forEach(([a, b, col], i) => {
      pen.text(a, bx, by + i * 24, { size: 18, color: col ?? C.green });
      pen.text(b, bx + 236, by + i * 24, { size: 18, color: col ?? C.white, align: 'right' });
    });
    void TANK_FUEL;

    // master arm (weight on wheels safes the weapons)
    const wow = p.fm.onGround;
    pen.text(wow ? 'SAFE (WOW)' : 'ARM', w - 64, h - 78, { size: 20, color: wow ? C.amber : C.green, align: 'right', box: true });
    pen.text(`${spec.gun.rpm * (p.gunRateLow ? 0.66 : 1) | 0} SPM`, w - 64, h - 110, { size: 16, color: C.greenDim, align: 'right' });
  },
};
