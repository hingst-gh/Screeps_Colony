import { Tuning } from "../config/Tuning";

export interface PaceMemory {
  at: number; // tick the schedule began
  sum: number; // hits the line held then
  by: number; // tick by which the line is to stand at its goal
  n?: number; // ramparts counted then: the schedule begins again when that changes
  low?: boolean; // the line is behind the schedule right now
}

// RULE: a rampart line under its goal, in a room open to every player
// or with a date on which it opens, rises on a schedule: a straight
// line from what it held when the schedule began to the goal, reached
// with time to spare. While the line is behind that, a builder may
// fetch from storage below the usual floor for it. (Seen live: four
// level 6 rooms nine days before their area's walls came down, lines
// at 400,000 to 630,000 hits a rampart, rising 80 to 160 hits a tick
// on what builders found in the source containers, because storage
// stood under the floor kept from workers. The whole shortfall was
// about 4 energy a tick in each room.)
export class WallPace {
  private static first?: { tick: number; at: number };

  // How long a tick takes, in ms: measured since this heap began, and
  // a guess until enough ticks have passed.
  static tickMs(tick: number, now: number): number {
    if (!WallPace.first || tick < WallPace.first.tick) WallPace.first = { tick, at: now };
    const ticks = tick - WallPace.first.tick;
    if (ticks < Tuning.WALL_PACE_CLOCK_MIN_TICKS) return Tuning.TICK_MS_GUESS;
    return Math.max(500, (now - WallPace.first.at) / ticks);
  }

  static reset(): void {
    WallPace.first = undefined;
  }

  // The tick by which the line should stand. `status` and `endsAt` are
  // what the game's map says of the room (see SiegePlan.open). A room
  // already open gets a fixed span; one that opens on a date gets the
  // time until then, less a share kept spare. Nothing for a room whose
  // status is unknown or whose opening is further off than the lead.
  static due(status: string | undefined, endsAt: number | null | undefined, tick: number, now: number, tickMs: number): number | undefined {
    if (status === undefined) return undefined;
    if (status === "normal") return tick + Tuning.WALL_PACE_OPEN_TICKS;
    if (typeof endsAt !== "number") return undefined;
    const left = endsAt - now;
    if (left > Tuning.WALL_BRACE_LEAD_DAYS * 86400000) return undefined;
    if (left <= 0) return tick + Tuning.WALL_PACE_OPEN_TICKS;
    return tick + Math.max(Tuning.WALL_PACE_MIN_TICKS, Math.floor((left / tickMs) * Tuning.WALL_PACE_TIME_SHARE));
  }

  // What the line should hold at this tick.
  static expected(pace: PaceMemory, target: number, tick: number): number {
    if (pace.by <= pace.at) return target;
    const share = Math.max(0, Math.min(1, (tick - pace.at) / (pace.by - pace.at)));
    return pace.sum + Math.max(0, target - pace.sum) * share;
  }

  static behind(pace: PaceMemory, target: number, sum: number, tick: number): boolean {
    return sum < WallPace.expected(pace, target, tick);
  }

  // Under how much stored energy a builder leaves storage alone while
  // the line is behind: a share of the line under which upgrading
  // waits, so the wall is paid from what would have been upgraded, and
  // never the last of the stock.
  static floor(savingLine: number | undefined): number {
    return Math.max(Tuning.SIEGE_STORAGE_FLOOR, Math.floor((savingLine ?? 0) * Tuning.WALL_PACE_FLOOR_SHARE));
  }
}
