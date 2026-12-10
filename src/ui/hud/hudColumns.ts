// The two columns of text on the cockpit HUD: the speed box with the flight data under it and the weapon lines
// at the foot of the glass on the left; the altitude box, the steerpoint and the target on the right.
// The flight data hangs from the nose (by), the weapon and target lines stand on the foot of the glass (bot).
// In a hard pull the head sinks and the glass that can be seen below the nose shrinks to almost nothing, so the
// two used to slide into each other (touching from 3 G, over the speed box by 8 G). Now, when there is no room:
//  1. the speed and altitude boxes, with what hangs under them, move up the glass, as far as the heading tape;
//  2. then the least needed lines are left out, one at a time (`keep`: the lowest goes first).
// With room (level flight on a normal window) everything is where it always was.

export interface HudLine {
  s: string;
  color: string;
  size: number;
  /** how much it is needed: the lowest is left out first */
  keep: number;
}

/** a line hanging under the box, `dy` px below the box's middle when there is room */
export interface HangingLine extends HudLine {
  dy: number;
}

export interface HudColumn {
  upper: HangingLine[];
  lower: HudLine[];
}

export interface PlacedLine {
  line: HudLine;
  y: number;
}

/** px from one line to the next at the foot of the glass (as before) */
const FOOT_STEP = 15;
/** px from the foot of the room to the middle of the last line (as before) */
const FOOT_MARGIN = 4;
/** px between the last hanging line and the first foot line (GUESS: an 11 to 12 px line and a little air) */
export const COLUMN_GAP = 14;
/** px of the first hanging line under the box, and from one to the next, once some are left out */
const HANG_FIRST = 22;
const HANG_STEP = 16;
/** ms there must be room, without a break, before a line left out comes back (GUESS: longer than one shake of the buffet) */
export const COMEBACK = 600;

/** How many lines a column leaves out: more at once, fewer only after COMEBACK of steady room, so nothing flickers in the buffet. */
export class DropHold {
  private held = 0;
  private since = 0;
  step(k: number, now: number): number {
    if (k >= this.held || now - this.since >= COMEBACK) {
      this.held = k;
      this.since = now;
    }
    return this.held;
  }
}

/** the column with its `drop` least needed lines left out, the rest closed up */
function without(col: HudColumn, drop: number): HudColumn {
  if (drop <= 0) return col;
  const out = new Set<HudLine>([...col.upper, ...col.lower].sort((a, b) => a.keep - b.keep).slice(0, drop));
  return {
    upper: col.upper.filter((l) => !out.has(l)).map((l, i) => ({ ...l, dy: Math.min(l.dy, HANG_FIRST + i * HANG_STEP) })),
    lower: col.lower.filter((l) => !out.has(l)),
  };
}

/** px needed from the middle of the box down to the foot of the room */
function need(col: HudColumn): number {
  const hang = col.upper.reduce((m, l) => Math.max(m, l.dy), 0);
  const foot = col.lower.length ? COLUMN_GAP + (col.lower.length - 1) * FOOT_STEP : 0;
  return hang + foot + FOOT_MARGIN;
}

/** how many lines to leave out for the column to fit in `room` px */
function toDrop(col: HudColumn, room: number): number {
  const all = col.upper.length + col.lower.length;
  for (let k = 0; k < all; k++) if (need(without(col, k)) <= room) return k;
  return all;
}

/**
 * Place both columns. `boxY`: the boxes' usual height; `minY`: the highest they may go (under the heading tape);
 * `bot`: the foot of the room; `settle`: steadies how many lines are left out, left (0) and right (1) (see DropHold).
 */
export function placeColumns(
  boxY: number,
  minY: number,
  bot: number,
  left: HudColumn,
  right: HudColumn,
  settle: (side: 0 | 1, k: number) => number = (_side, k) => k,
): { boxY: number; left: PlacedLine[]; right: PlacedLine[]; dropped: [number, number] } {
  const high = Math.min(boxY, minY);
  const dropped: [number, number] = [settle(0, toDrop(left, bot - high)), settle(1, toDrop(right, bot - high))];
  const cols = [without(left, dropped[0]), without(right, dropped[1])];
  // (both boxes stay level with each other)
  const y = Math.max(high, Math.min(boxY, bot - need(cols[0]), bot - need(cols[1])));
  const place = (col: HudColumn): PlacedLine[] => [
    ...col.upper.map((line) => ({ line, y: y + line.dy })),
    ...col.lower.map((line, i) => ({ line, y: bot - FOOT_MARGIN - (col.lower.length - 1 - i) * FOOT_STEP })),
  ];
  return { boxY: y, left: place(cols[0]), right: place(cols[1]), dropped };
}

/** The height of a centre cue (SHOOT, MIN RNG, IN RNG): `want` px under the nose, or above the nose when the glass ends too soon. */
export function cueHeight(by: number, want: number, bot: number): number {
  const y = Math.min(by + want, bot - 10);
  return y >= by + 32 ? y : by - 34;
}
