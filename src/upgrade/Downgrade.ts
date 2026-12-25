import { Tuning } from "../config/Tuning";

// The controller's downgrade timer, and why it must not run low.
//
// A controller loses a level when the timer reaches zero. Long before
// that, the game refuses safe mode: activateSafeMode() fails once the
// timer is under half its full length minus 5,000 ticks (engine:
// game/structures.js, CONTROLLER_DOWNGRADE_SAFEMODE_THRESHOLD). A new
// level starts the timer at exactly half, so a room that then builds
// for 5,000 ticks without upgrading has no safe mode left to call on.
// Any tick with upgrading in it adds 100 ticks, so keeping the timer up
// costs next to nothing.
export class Downgrade {
  // The game's full timer for each controller level (CONTROLLER_DOWNGRADE).
  static readonly FULL: Record<number, number> = { 1: 20000, 2: 10000, 3: 20000, 4: 40000, 5: 80000, 6: 120000, 7: 150000, 8: 200000 };
  // CONTROLLER_DOWNGRADE_SAFEMODE_THRESHOLD.
  static readonly SAFE_MODE_THRESHOLD = 5000;

  // Below this the game refuses safe mode at this level.
  static safeModeFloor(level: number): number {
    return Math.max(0, (Downgrade.FULL[level] ?? 0) / 2 - Downgrade.SAFE_MODE_THRESHOLD);
  }

  // Below this the timer is topped up before anything else gets energy:
  // the safe mode floor with a margin, and never less than the plain
  // guard against losing the level.
  static guardBelow(level: number): number {
    return Math.max(Tuning.CONTROLLER_GUARD_TICKS, Downgrade.safeModeFloor(level) + Tuning.SAFE_MODE_DOWNGRADE_MARGIN);
  }
}
