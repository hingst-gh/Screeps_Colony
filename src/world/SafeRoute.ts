import { Tuning } from "../config/Tuning";
import { Conduct } from "../conduct/Conduct";
import { Intel } from "./Intel";
import { BlockedWay } from "../movement/BlockedWay";

// Which rooms creeps walk through on the way to a room further off than
// next door. The game's own choice of rooms knows nothing of Source
// Keepers, other players' rooms or zone walls; this does.
export class SafeRoute {
  private static cache = new Map<string, { next: string | undefined; at: number }>();
  private static readonly KEEP_TICKS = 100;

  // Ways chosen by whoever planned a trip: a remote source's crew walks
  // through the rooms its route was measured through, not through
  // whichever the game's own choice of rooms would pick.
  private static pins = new Map<string, { next: string; at: number }>();

  static forget(): void {
    SafeRoute.cache.clear();
    SafeRoute.pins.clear();
  }

  // Say which room to walk into first on the way from one room to
  // another. Holds for a few ticks; whoever wants it kept says it again.
  static pin(from: string, to: string, next: string): void {
    SafeRoute.pins.set(`${from}>${to}`, { next, at: Game.time });
  }

  private static me(): string {
    return Object.values(Game.spawns)[0]?.owner.username ?? "";
  }

  // Whether creeps may walk through a room on the way elsewhere.
  //   from: a room of ours, to compare zones with
  static passable(from: string, room: string): boolean {
    // A room walled off by the game (a novice or respawn zone border)
    // has a different status from ours.
    const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
    if (status(from) !== status(room)) return false;
    // One of ours was held up there by another player's creep.
    if (BlockedWay.of(room)) return false;
    const intel = Intel.of(room);
    if (!intel) return true;
    if (intel.lairs > 0) return false; // Source Keepers kill what walks by
    // RULE: do not walk through a room another player owns, unless it
    // is a dead one: seen lately with no tower and no spawn, so nothing
    // there shoots and nothing new is made.
    if (intel.owner && intel.owner !== SafeRoute.me()) return SafeRoute.dead(intel);
    return true;
  }

  // An owned room nobody defends or rebuilds, by a note fresh enough to
  // trust. Its owner's controller may still stand for days.
  static dead(intel: RoomIntelMemory): boolean {
    return intel.owner !== undefined && intel.lvl !== undefined && !intel.tw && !intel.sp && Game.time - intel.at <= Tuning.DEAD_ROOM_NOTE_AGE && !(intel.danger !== undefined && intel.danger > Game.time);
  }

  // What it costs a scout to cross a room, next to 1 for an empty one.
  // No room is closed to a creep of one MOVE part that is there to look:
  // it loses 50 energy at worst. It still goes round where it can: far
  // round a room whose towers or keepers may shoot it, a little round
  // a friend's room, where it is safe but adds to their traffic.
  static scoutCost(from: string, room: string): number {
    const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
    if (status(from) !== status(room)) return Infinity;
    const intel = Intel.of(room);
    if (!intel) return 1;
    if (Intel.unsafe(room)) return 12;
    if (intel.owner && intel.owner !== SafeRoute.me()) return Conduct.stanceOf(intel.owner) === "cooperative" ? 2 : 8;
    if (intel.lairs > 0) return 8;
    return 1;
  }

  // The next room to walk into on the way from one room to another, or
  // nothing when there is no safe way (the caller then walks straight).
  //   scout: an unarmed scout is walking; see scoutCost
  static next(from: string, to: string, scout = false): string | undefined {
    if (from === to) return undefined;
    const pin = scout ? undefined : SafeRoute.pins.get(`${from}>${to}`);
    if (pin && Game.time - pin.at < 20 && SafeRoute.passable(from, pin.next)) return pin.next;
    const key = `${from}>${to}${scout ? "s" : ""}`;
    const kept = SafeRoute.cache.get(key);
    if (kept && Game.time - kept.at < SafeRoute.KEEP_TICKS) return kept.next;
    const route = Game.map.findRoute(from, to, {
      routeCallback: (room: string) => (room === to ? 1 : scout ? SafeRoute.scoutCost(from, room) : SafeRoute.passable(from, room) ? (Intel.unsafe(room) ? 5 : 1) : Infinity),
    });
    const next = Array.isArray(route) && route.length > 0 ? route[0].room : undefined;
    SafeRoute.cache.set(key, { next, at: Game.time });
    return next;
  }
}
