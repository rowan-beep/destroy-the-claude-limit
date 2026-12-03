// Gun smoke (drawn in combatRenderer.ts, aircraftEffects): while a jet's gun fires, its gun port puts out a puff
// of smoke every GUN_SMOKE_INTERVAL seconds -- the longer the burst, the more puffs -- and each puff fades out
// after GUN_SMOKE_LIFE seconds, so only the last few hang behind the jet (no long trail).

/** GUESS (by eye): one puff every this many seconds of firing (the first as the gun starts) */
export const GUN_SMOKE_INTERVAL = 0.06;
/** each puff is gone this many seconds after it leaves the port (the player's call: 0.3 s) */
export const GUN_SMOKE_LIFE = 0.3;
/** at most this many puffs in one frame (a long frame does not dump a burst's worth at once) */
export const GUN_SMOKE_MAX_FRAME = 3;

/**
 * The puffs due this frame. `acc` is the firing time banked since the last puff (start a burst at
 * GUN_SMOKE_INTERVAL so the first puff comes at once); returns how many to put out and the time banked after.
 */
export function gunSmokePuffs(acc: number, dt: number): { n: number; acc: number } {
  let a = acc + Math.max(0, dt);
  let n = 0;
  while (a >= GUN_SMOKE_INTERVAL && n < GUN_SMOKE_MAX_FRAME) {
    a -= GUN_SMOKE_INTERVAL;
    n++;
  }
  // (what a capped long frame could not put out is dropped, not saved up)
  if (n === GUN_SMOKE_MAX_FRAME) a = Math.min(a, GUN_SMOKE_INTERVAL);
  return { n, acc: a };
}
