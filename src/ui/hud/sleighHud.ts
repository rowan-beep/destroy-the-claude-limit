// Santa's sleigh's head-up readout: airspeed, altitude, heading, throttle, flight mode
// (HOVER / FLIGHT), boost and warp. The sleigh has no HUD glass: the readout floats low in the
// view in the cockpit and in the chase camera alike.

import { FT, KT } from '../../core/constants';

export interface SleighReadoutIn {
  /** true airspeed (m/s) */
  tas: number;
  /** altitude (m) */
  alt: number;
  /** heading (deg) */
  heading: number;
  /** the throttle lever, 0..1.1 (above 1: boost) */
  throttle: number;
  mode: 'HOVER' | 'FLIGHT';
  /** 0..1 how much of the boost is lit */
  boost: number;
  onGround: boolean;
  /** the warp's own label (WARP READY / WARP CHARGING / WARPING / WARP COOLDOWN), or '' */
  warp: string;
  units: 'imperial' | 'metric';
}

export interface SleighReadout {
  speed: string;
  alt: string;
  heading: string;
  throttle: string;
  /** 0..1 for the throttle bar (the boost detent at 1) */
  throttleBar: number;
  mode: string;
  boost: string;
  warp: string;
}

export function sleighReadout(s: SleighReadoutIn): SleighReadout {
  const ms = Math.max(0, s.tas);
  const spd = s.units === 'metric' ? `${Math.round(ms * 3.6)} KM/H` : `${Math.round(ms / KT)} KT`;
  const alt = s.units === 'metric' ? `${Math.round(s.alt)} M` : `${Math.round(s.alt / FT)} FT`;
  const h = Math.round((((s.heading % 360) + 360) % 360)) % 360;
  const boostOn = s.throttle > 1.001 || s.boost > 0.05;
  return {
    speed: `${spd}  ${Math.round(ms)} M/S`,
    alt,
    heading: `HDG ${String(h).padStart(3, '0')}`,
    throttle: boostOn ? 'THR BOOST' : `THR ${Math.round(Math.min(1, Math.max(0, s.throttle)) * 100)}%`,
    throttleBar: Math.min(1.1, Math.max(0, s.throttle)) / 1.1,
    mode: s.onGround ? 'LANDED' : s.mode,
    boost: boostOn ? (s.boost > 0.95 ? 'BOOST ON' : 'BOOST ...') : 'BOOST READY',
    warp: s.warp,
  };
}
