// Where the helmet display may draw (drawHmd in hudDraw.ts). The real ones (JHMCS, Striker) blank their symbols while
// the pilot looks down into the cockpit, so they never cover the instruments. Here: looking in below the cockpit's rim
// the whole display fades out, and looking out just over it any symbol that would lie on a screen is left out.
// No canvas and no DOM here: tests/air/helmet.test.ts.

import * as THREE from 'three';
import type { CockpitLayout } from '../../aircraft/models/cockpitLayouts';
import { Section, sectionAt, sectionHalfWidthAt } from '../../aircraft/models/builder';
import { DEG } from '../../core/constants';

/** how far below the rim the pilot must look before the display blanks (rad): the worked-out rim is up to 5 degrees
 *  higher than the lowest clear view out (F-16, F-22), and it must never blank while looking outside */
export const BELOW_RIM = 6 * DEG;
/** px a symbol keeps from a screen (GUESS) */
export const SCREEN_GAP = 4;
/** px and rad of extra room before something blanked comes back, so it does not flicker as the head shakes (GUESS) */
export const COMEBACK_PX = 12;
export const COMEBACK_RAD = 1.5 * DEG;
/** ms to fade out or in (GUESS) */
export const FADE_MS = 120;

/** The cockpit's rim, in metres from the pilot's design eye point: the glare shield ahead, the canopy rails either side. */
export interface Rim {
  front: number;
  frontHalfW: number;
  frontY: number;
  side: number;
  sideY: number;
  /** the rail's height `z` m from the eye (ahead is negative), where the canopy's sill is not level */
  sideYAt?: (z: number) => number;
}

/** The rim as cockpit.ts builds it (buildGlareShield, and the canopy rails in buildTub). */
export function cockpitRim(L: CockpitLayout, eye: THREE.Vector3, canopy: Section[]): Rim {
  const sec = canopy.length ? sectionAt(canopy, eye.z) : null;
  const sill = sec?.y ?? eye.y - 0.37;
  return {
    front: L.panelDist - L.glareLip,
    frontHalfW: L.panelHalfWidth - 0.04,
    frontY: -L.glareDrop,
    side: sec ? sectionHalfWidthAt(sec, sill + 0.02) : 0.45,
    sideY: sill + 0.028 - eye.y,
    sideYAt: sec ? (z) => (sectionAt(canopy, eye.z + z).y ?? sill) + 0.028 - eye.y : undefined,
  };
}

/**
 * How far (rad) below the rim a line of sight points; negative: out over it. `at`: the eyes, from the design eye point;
 * `dir`: the line of sight. Both in the jet's axes (x right, y up, -z ahead).
 */
export function belowRim(rim: Rim, at: THREE.Vector3, dir: THREE.Vector3): number {
  const flat = Math.hypot(dir.x, dir.z);
  const el = Math.atan2(dir.y, flat);
  if (flat < 1e-6) return dir.y < 0 ? Math.PI / 2 : -Math.PI / 2;
  // over the glare shield, or else over the rail on that side
  if (dir.z < 0) {
    const t = (rim.front + at.z) / -dir.z;
    if (t > 0 && Math.abs(at.x + dir.x * t) < rim.frontHalfW) return Math.atan2(rim.frontY - at.y, t * flat) - el;
  }
  const t = Math.abs(dir.x) > 1e-6 ? (rim.side - Math.sign(dir.x) * at.x) / Math.abs(dir.x) : Infinity;
  // where the sight crosses the rail ahead, a rail that has dropped there lets the pilot look lower
  const z = at.z + dir.z * t;
  const y = z < 0 && rim.sideYAt && Number.isFinite(z) ? Math.min(rim.sideY, rim.sideYAt(z)) : rim.sideY;
  return Math.atan2(y - at.y, t * flat) - el;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Does a box, grown by `gap` px, touch a convex outline [x, y, x, y, ...]? */
export function boxTouches(b: Box, outline: readonly number[], gap = 0): boolean {
  const n = outline.length / 2;
  const box = [b.x0 - gap, b.y0 - gap, b.x1 + gap, b.y0 - gap, b.x1 + gap, b.y1 + gap, b.x0 - gap, b.y1 + gap];
  const apart = (ax: number, ay: number): boolean => {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let i = 0; i < 8; i += 2) {
      const d = box[i] * ax + box[i + 1] * ay;
      a0 = Math.min(a0, d);
      a1 = Math.max(a1, d);
    }
    for (let i = 0; i < n * 2; i += 2) {
      const d = outline[i] * ax + outline[i + 1] * ay;
      b0 = Math.min(b0, d);
      b1 = Math.max(b1, d);
    }
    return a1 < b0 || b1 < a0;
  };
  if (apart(1, 0) || apart(0, 1)) return false;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (apart(outline[j * 2 + 1] - outline[i * 2 + 1], outline[i * 2] - outline[j * 2])) return false;
  }
  return true;
}

/** The box a line of text fills (the HUD's font is fixed width, 0.54 of its size). */
export function textBox(s: string, x: number, y: number, size: number, align: 'left' | 'right' | 'center'): Box {
  const w = s.length * size * 0.54;
  const x0 = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  return { x0, y0: y - size / 2, x1: x0 + w, y1: y + size / 2 };
}

/** Fades each symbol out where it may not be, and back once there is room to spare. */
export class Blanking {
  private s = new Map<string, { on: boolean; a: number; t: number }>();

  /** `hide`: it may not be here; `clear`: it has room to spare (neither: it stays as it was). Returns its opacity. */
  step(key: string, hide: boolean, clear: boolean, now: number): number {
    let e = this.s.get(key);
    if (!e) this.s.set(key, (e = { on: !hide, a: hide ? 0 : 1, t: now }));
    if (hide) e.on = false;
    else if (clear) e.on = true;
    const d = Math.max(0, now - e.t) / FADE_MS;
    e.a = e.on ? Math.min(1, e.a + d) : Math.max(0, e.a - d);
    e.t = now;
    return e.a;
  }
}
