import { Intel } from "./Intel";

// Which rooms creeps walk through on the way to a room further off than
// next door. The game's own choice of rooms knows nothing of Source
// Keepers, other players' rooms or zone walls; this does.
export class SafeRoute {
  private static cache = new Map<string, { next: string | undefined; at: number }>();
  private static readonly KEEP_TICKS = 100;

  static forget(): void {
    SafeRoute.cache.clear();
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
    const intel = Intel.of(room);
    if (!intel) return true;
    if (intel.lairs > 0) return false; // Source Keepers kill what walks by
    // RULE: do not walk through a room another player owns.
    if (intel.owner && intel.owner !== SafeRoute.me()) return false;
    return true;
  }

  // The next room to walk into on the way from one room to another, or
  // nothing when there is no safe way (the caller then walks straight).
  static next(from: string, to: string): string | undefined {
    if (from === to) return undefined;
    const key = `${from}>${to}`;
    const kept = SafeRoute.cache.get(key);
    if (kept && Game.time - kept.at < SafeRoute.KEEP_TICKS) return kept.next;
    const route = Game.map.findRoute(from, to, {
      routeCallback: (room: string) => (room === to || SafeRoute.passable(from, room) ? (Intel.unsafe(room) ? 5 : 1) : Infinity),
    });
    const next = Array.isArray(route) && route.length > 0 ? route[0].room : undefined;
    SafeRoute.cache.set(key, { next, at: Game.time });
    return next;
  }
}
