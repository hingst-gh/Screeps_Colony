import { Point } from "../hauling/Matcher";

// Chooses which road tiles to build next. Plain data in, tiles out.
export class RoadPlan {
  // routes: the paths roads should follow, most important first, each
  //   listed from the colony's centre outward.
  // have: tiles that already hold a road or a road site.
  // blocked: tiles where no road may go (other structures, planned ones).
  // Roads grow outward from the centre along the first unfinished route, so
  // a half-built road is useful from its first tile.
  static next(routes: Point[][], have: Set<string>, blocked: Set<string>, limit: number): Point[] {
    const chosen: Point[] = [];
    const seen = new Set<string>();
    for (const route of routes) {
      for (const tile of route) {
        if (chosen.length >= limit) return chosen;
        const key = `${tile.x},${tile.y}`;
        if (seen.has(key) || have.has(key) || blocked.has(key)) continue;
        // Nothing can be built on a room's edge tiles.
        if (tile.x < 1 || tile.x > 48 || tile.y < 1 || tile.y > 48) continue;
        seen.add(key);
        chosen.push(tile);
      }
    }
    return chosen;
  }

  // How many tiles of these routes still lack a road.
  static missing(routes: Point[][], have: Set<string>, blocked: Set<string>): number {
    return RoadPlan.next(routes, have, blocked, Infinity).length;
  }
}
