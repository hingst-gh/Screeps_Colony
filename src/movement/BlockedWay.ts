// Rooms where one of our travellers could not get on because another
// player's creep stood in the way: a one-tile gap with somebody's
// lookout on it, say. Creeps on a longer trip go round such a room, and
// a room that can only be reached through it waits. The mark goes when
// one of ours gets through again, or after WAY_BLOCKED_TICKS.
import { Tuning } from "../config/Tuning";

export class BlockedWay {
  static mark(room: string, by: string): void {
    (Memory.blockedWays ??= {})[room] = { t: Game.time, by };
  }

  static clear(room: string): void {
    if (Memory.blockedWays?.[room]) delete Memory.blockedWays[room];
  }

  static of(room: string): { t: number; by: string } | undefined {
    const mark = Memory.blockedWays?.[room];
    if (!mark) return undefined;
    if (Game.time - mark.t > Tuning.WAY_BLOCKED_TICKS) {
      delete Memory.blockedWays![room];
      return undefined;
    }
    return mark;
  }

  static all(): Array<{ room: string; t: number; by: string }> {
    return Object.keys(Memory.blockedWays ?? {})
      .sort()
      .map((room) => ({ room, mark: BlockedWay.of(room) }))
      .filter((e): e is { room: string; mark: { t: number; by: string } } => e.mark !== undefined)
      .map((e) => ({ room: e.room, ...e.mark }));
  }
}
