import { Point } from "../hauling/Matcher";
import { WallPlan } from "./WallPlan";

// A source the room would like to keep harvesting while it is besieged.
export interface SourceSite {
  id: string;
  // Where its miner stands (the container beside the source).
  spot: Point;
  // The way from there to storage, as the road runs.
  way: Point[];
}

export interface SourceLimits {
  // The most ramparts one more source may add, and all of them together.
  each: number;
  all: number;
  // How far an enemy's fire carries: ground this near the miner or the
  // way home must be shut off, or the tile gets a rampart of its own.
  range: number;
}

export interface SourceVerdict {
  id: string;
  taken: boolean;
  // How it is brought inside: "stretch" (more line round it), "cover"
  // (ramparts over the miner and the open part of the way) or "is"
  // (inside already).
  how?: "is" | "stretch" | "cover";
  // Ramparts this source adds on top of what was already chosen;
  // nothing when it cannot be done at all.
  extra?: number;
  // What the way not taken would have cost.
  other?: number;
  why: string;
}

export interface SourceChoice {
  // The ramparts to add to the base's line.
  tiles: Point[];
  taken: string[];
  verdicts: SourceVerdict[];
}

// Decides which sources are brought inside the ramparts, and with which
// extra tiles, so a besieged room goes on harvesting.
//
// The base's own line stays exactly as it is; what is planned here is
// added to it. Keeping the two apart has three uses. Nothing has to be
// taken down to change over. A source far from the towers does not make
// the base's own wall longer or weaker: an enemy who breaks the outer
// ramparts has taken the source, not the base. And everything that
// works on the base's line (defenders' posts, safe mode before a
// breach, gates for the league) goes on unchanged.
//
// Two ways are compared for every source and the one with fewer
// ramparts is taken:
//
//   stretch  More line round the source: the fewest further ramparts
//            that shut the miner's tile and its way home off from every
//            exit, counting the base's line as standing (a minimum cut,
//            WallPlan.cut). Ranged attacks carry 3 tiles over a wall,
//            so the ground within 3 tiles is shut in as well.
//   cover    A rampart over the miner and over every tile of the way
//            home that an enemy could fire on. A creep on a rampart
//            cannot be hurt until the rampart is gone, and nobody else
//            can step onto it. Cheaper where the way is short; it also
//            works by the room's edge, where no line can be drawn.
//
// A source already out of reach and out of range costs nothing and is
// counted as inside.
export class SourceLine {
  //   mayShut: false when the new ramparts must not close a way through
  //     the room that the base's line leaves open (a league walks there)
  static choose(walkable: (x: number, y: number) => boolean, line: Point[], sources: SourceSite[], limits: SourceLimits, mayShut = true): SourceChoice {
    const key = (p: Point): number => p.x * 50 + p.y;
    const shutBefore = mayShut ? 0 : WallPlan.shuts(walkable, line).length;
    const shuts = (tiles: Point[]): boolean => !mayShut && WallPlan.shuts(walkable, [...line, ...tiles]).length > shutBefore;
    // Nothing may be built on an exit tile or beside one.
    const buildable = (p: Point): boolean => {
      if (p.x < 1 || p.y < 1 || p.x > 48 || p.y > 48) return false;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const x = p.x + dx;
          const y = p.y + dy;
          if ((x === 0 || y === 0 || x === 49 || y === 49) && walkable(x, y)) return false;
        }
      }
      return true;
    };
    type Plan = { tiles: Point[] } | { fail: string };
    // Tiles of the miner's stand and way that an enemy could fire on
    // with these ramparts standing.
    const exposed = (site: SourceSite, standing: Point[]): Point[] => {
      const blocked = new Set(standing.map(key));
      const reached = WallPlan.reach(walkable, blocked);
      const seen = new Set<number>();
      const out: Point[] = [];
      for (const p of [site.spot, ...site.way]) {
        if (seen.has(key(p)) || blocked.has(key(p))) continue;
        seen.add(key(p));
        if (WallPlan.grow([p], limits.range).some((q) => walkable(q.x, q.y) && reached[key(q)])) out.push(p);
      }
      return out;
    };
    const stretch = (site: SourceSite, standing: Point[]): Plan => {
      const cut = WallPlan.cut(walkable, WallPlan.grow([site.spot, ...site.way], limits.range), limits.all + limits.each, standing);
      if (!cut) return { fail: "no line can shut it off from the exits" };
      // By the room's edge the line cannot keep every enemy out of
      // range. What is still exposed then gets a rampart of its own.
      const open = exposed(site, [...standing, ...cut]);
      if (open.some((p) => !buildable(p))) return { fail: "it lies by the room's edge, where no rampart may stand" };
      const tiles = [...cut, ...open];
      if (shuts(tiles)) return { fail: "it would shut a way through the room that the league uses" };
      return { tiles };
    };
    const cover = (site: SourceSite, standing: Point[]): Plan => {
      const tiles = exposed(site, standing);
      if (tiles.some((p) => !buildable(p))) return { fail: buildable(site.spot) ? "its way home runs along the room's edge, where no rampart may stand" : "its miner stands by the room's edge, where no rampart may stand" };
      if (shuts(tiles)) return { fail: "it would shut a way through the room that the league uses" };
      return { tiles };
    };

    // One source at a time, the cheapest first: each has to pay for
    // itself, and a dear one never rides in on a cheap one.
    const taken: string[] = [];
    const added: Point[] = [];
    const verdicts = new Map<string, SourceVerdict>();
    const left = [...sources];
    while (left.length > 0) {
      let pick: { site: SourceSite; tiles: Point[]; how: "is" | "stretch" | "cover"; other?: number } | undefined;
      for (const site of left) {
        const standing = [...line, ...added];
        const a = stretch(site, standing);
        const b = cover(site, standing);
        const an = "tiles" in a ? a.tiles.length : Infinity;
        const bn = "tiles" in b ? b.tiles.length : Infinity;
        if (an === Infinity && bn === Infinity) {
          verdicts.set(site.id, { id: site.id, taken: false, why: (b as { fail: string }).fail });
          continue;
        }
        // Equal cost: the stretch, which keeps the enemy at a distance.
        const how = an <= bn ? "stretch" : "cover";
        const tiles = (how === "stretch" ? a : b) as { tiles: Point[] };
        const extra = tiles.tiles.length;
        const other = how === "stretch" ? bn : an;
        if (extra > limits.each || added.length + extra > limits.all) {
          const over = extra > limits.each ? `more than the ${limits.each} one source may add` : `which would take the added ramparts past the ${limits.all} allowed in all`;
          verdicts.set(site.id, { id: site.id, taken: false, extra, why: `it would take ${extra} more ramparts, ${over}` });
          continue;
        }
        verdicts.set(site.id, { id: site.id, taken: false, extra, why: "" });
        if (!pick || extra < pick.tiles.length) pick = { site, tiles: tiles.tiles, how: extra === 0 ? "is" : how, other: Number.isFinite(other) ? other : undefined };
      }
      if (!pick) break;
      const extra = pick.tiles.length;
      verdicts.set(pick.site.id, {
        id: pick.site.id,
        taken: true,
        how: pick.how,
        extra,
        other: pick.other,
        why:
          pick.how === "is"
            ? "it is inside the ramparts as they are, out of reach and out of range"
            : pick.how === "stretch"
              ? `${extra} more ramparts of line round it keep every enemy ${limits.range} tiles off`
              : `${extra} ramparts over the miner and the open part of its way home`,
      });
      taken.push(pick.site.id);
      added.push(...pick.tiles);
      left.splice(left.indexOf(pick.site), 1);
    }
    return { tiles: added, taken, verdicts: sources.map((s) => verdicts.get(s.id)!) };
  }
}
