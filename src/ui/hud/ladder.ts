// Where the cockpit HUD's horizon line and pitch ladder stand on the glass (drawCockpit in hudDraw.ts). They used to be
// centred on the jet's path through the air; in a hard turn that is far below the nose, and the ladder went off the
// glass with it. Now the ladder slides along the horizon to stay on the glass. It only ever moves level, so every rung
// still lies on its own true angle and the horizon line on the real horizon.
// No canvas and no DOM here: tests/air/ladder.test.ts.

import { clamp } from '../../core/math';

/** px of glass the ladder keeps either side of its middle: a rung's half length, and a little (hudDraw.ts draws them) */
export const RUNG_HALF = 70;
/** px the ghost horizon keeps from the edge of the glass (GUESS) */
export const GHOST_GAP = 4;

/**
 * The point the ladder is centred on: level with the flight path marker (x, y) as seen from the middle of the glass, moved
 * along the horizon as far as a rung needs to fit. `ang`: how the horizon leans on screen (rad); `glass`: its outline
 * [x, y, x, y, ...]. Too small a glass for a whole rung that way: the middle.
 */
export function ladderAnchor(x: number, y: number, ang: number, glass: readonly number[]): { x: number; y: number } {
  let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
  for (let i = 0; i < glass.length; i += 2) {
    l = Math.min(l, glass[i]);
    r = Math.max(r, glass[i]);
    t = Math.min(t, glass[i + 1]);
    b = Math.max(b, glass[i + 1]);
  }
  const mx = (l + r) / 2, my = (t + b) / 2;
  const ux = Math.cos(ang), uy = Math.sin(ang);
  const lo = RUNG_HALF - reach(mx, my, -ux, -uy, glass), hi = reach(mx, my, ux, uy, glass) - RUNG_HALF;
  const s = lo < hi ? clamp((x - mx) * ux + (y - my) * uy, lo, hi) : (lo + hi) / 2;
  return { x: mx + ux * s, y: my + uy * s };
}

/** How far from a point inside a convex outline [x, y, x, y, ...] its edge is, going along the unit vector (dx, dy). */
export function reach(x: number, y: number, dx: number, dy: number, outline: readonly number[]): number {
  const n = outline.length / 2;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = outline[i * 2] - x, ay = outline[i * 2 + 1] - y;
    const ex = outline[j * 2] - outline[i * 2], ey = outline[j * 2 + 1] - outline[i * 2 + 1];
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = (ax * ey - ay * ex) / det, u = (ax * dy - ay * dx) / det;
    if (t >= 0 && u >= 0 && u <= 1) best = Math.min(best, t);
  }
  return best;
}
