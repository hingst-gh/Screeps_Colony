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

  // The tiles just behind a rampart line: on the base's side, not on the
  // line itself, and touching a line tile. A road on them is the
  // defenders' way round: whoever holds the inside can bring fighters and
  // menders to any stretch of wall faster than the attacker can walk
  // round the outside (what soldiers call interior lines). Listed nearest
  // the centre first, so the road grows from the base outward.
  //   line: the line's tiles as x*50+y.
  //   inside: every tile on the base's side, line tiles included.
  static behindLine(line: number[], inside: Set<number>, centre: Point): Point[] {
    const on = new Set(line);
    const found = new Map<number, Point>();
    for (const key of line) {
      const lx = Math.floor(key / 50);
      const ly = key % 50;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const x = lx + dx;
          const y = ly + dy;
          const k = x * 50 + y;
          if (x < 1 || y < 1 || x > 48 || y > 48 || on.has(k) || !inside.has(k)) continue;
          found.set(k, { x, y });
        }
      }
    }
    const far = (p: Point): number => Math.max(Math.abs(p.x - centre.x), Math.abs(p.y - centre.y));
    return [...found.values()].sort((a, b) => far(a) - far(b) || a.x - b.x || a.y - b.y);
  }
}
