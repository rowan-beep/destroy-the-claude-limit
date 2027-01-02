// How the engines' fans, at the ends of the intakes, and their turbines, up the exhaust pipes, turn: the blades
// themselves go round, always in plain sight.
//
// The real ones turn a hundred times a second and more. Drawn at that speed on a screen with 60 pictures a second the
// blades would flicker and seem to stand or run backwards. So they are turned slower than that, and never by so much from
// one picture to the next that the eye could take one blade for its neighbour.

export const TAU = Math.PI * 2;

/** GUESS: full speed, turns a second (an F100 or F110 fan does about 10,000 a minute) */
const FULL = 165;
/** GUESS (by eye): the turns a second shown at full power, and the share of them left at the lowest speed of a running engine */
const SHOWN = 1.2, LOW = 0.3;
/** how far it may turn from one picture to the next, in gaps between two blades (at 0.5 one could no longer tell which way) */
const STEP = 0.4;
/** the turbine's vanes are finer than the fan's: it is shown turning half as fast */
export const TURBINE = 0.5;

export interface FanSpin {
  /** speed, 0..1 of full */
  n: number;
  /** how far round it is (rad; starts again after two turns, one of the turbine's) */
  turn: number;
}

export const fanSpin = (): FanSpin => ({ n: -1, turn: 0 });

/** The speed an engine's fan goes for: `power` 0 (idle) to 1 when it runs; out, the wind turns it a little (`tas`, m/s). */
export const fanGoal = (running: boolean, power: number, tas: number): number =>
  running ? 0.32 + 0.68 * Math.min(1, Math.max(0, power)) : Math.min(0.22, Math.max(0, tas - 25) / 1100);

/**
 * One step of time. `count`: how many blades the fan has; `way`: 1 clockwise seen from behind, -1 the other way.
 * GUESS: how long a fan takes to run down (it is heavy, and only the air slows it).
 */
export function stepFan(f: FanSpin, goal: number, dt: number, count: number, way: number): void {
  // (the first time it is looked at it is already at its speed)
  if (f.n < 0) f.n = goal;
  f.n += (goal - f.n) * (1 - Math.exp(-dt / (goal > f.n ? 0.7 : 3)));
  if (f.n < 0.0005) f.n = 0;
  const turns = Math.min(f.n * FULL, SHOWN * (LOW + (1 - LOW) * f.n));
  f.turn = (f.turn - way * Math.min(TAU * turns * dt, (STEP * TAU) / count)) % (2 * TAU);
}

export interface Fan<M> {
  mesh: M;
  /** which engine turns it */
  e: number;
}
