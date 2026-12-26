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

// How well miners and haulers are shielded from fire over the wall:
//   "range"  no enemy comes within range of a miner or its way home
//   "miner"  the miner stands under a rampart where it is within range;
//            the way home may be fired on
//   "none"   walled in, and nothing more
export type SourceShield = "range" | "miner" | "none";

export interface SourceLimits {
  // The most ramparts one more source may add to the wall as it would
  // be without it, and all sources together.
  each: number;
  all: number;
  // How far an enemy's fire carries.
  range: number;
  shield: SourceShield;
  // The longest line worth planning at all.
  most: number;
}

export interface SourceVerdict {
  id: string;
  taken: boolean;
  // Ramparts this source adds to the wall in the end, counting what it
  // makes needless. Nothing when it cannot be walled in at all.
  extra?: number;
  why: string;
}

export interface SourceChoice {
  // The rampart line: round the base and the sources taken.
  line: Point[];
  // Ramparts besides the line: over a miner or a tile of its way that
  // stays within range of fire.
  cover: Point[];
  taken: string[];
  verdicts: SourceVerdict[];
}

// Decides which sources the rampart line takes in, so a besieged room
// goes on harvesting.
//
// There is one line. It is the shortest that shuts the base, the
// miners' tiles and their ways home off from every exit (a minimum cut,
// WallPlan.cut), so a stretch that a wider line makes needless is not
// kept. What counts is the wall in the end: a room pays for every
// rampart it raises and mends, whichever stretch came first.
//
// Being walled in is not being safe. Ranged attacks carry 3 tiles over
// rock and ramparts. With the shield "range" two lines are compared and
// the shorter wall taken: the line drawn wide enough that no enemy
// comes within range of a miner or its way, or the tight line with a
// rampart over every tile of theirs that stays within range (a creep
// on a rampart cannot be hurt until the rampart is gone). By the room's
// edge, where no line can be drawn that wide, such ramparts make up the
// difference.
//
// Sources are taken one at a time, the cheapest first. Each has to stay
// under the limit by itself, so a dear one never rides in on a cheap one.
export class SourceLine {
  //   base: the tiles the line must hold whatever else it does
  //   baseLine: the line round those alone
  //   standing: the line as it stands, kept where that costs nothing
  //   mayShut: false when no way through the room may be shut that the
  //     line round the base leaves open (a league walks there)
  static choose(
    walkable: (x: number, y: number) => boolean,
    base: Point[],
    baseLine: Point[],
    sources: SourceSite[],
    limits: SourceLimits,
    standing: Point[] = [],
    mayShut = true,
  ): SourceChoice {
    const key = (p: Point): number => p.x * 50 + p.y;
    const shutBefore = mayShut ? 0 : WallPlan.shuts(walkable, baseLine).length;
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
    type Plan = { line: Point[]; cover: Point[] } | { fail: string };
    const size = (plan: Plan): number => ("line" in plan ? plan.line.length + plan.cover.length : Infinity);

    // One wall for a set of sources: the line round the base and the
    // given tiles, and the ramparts still needed over tiles within range.
    const wall = (set: SourceSite[], wide: boolean): Plan => {
      const tiles = set.flatMap((s) => [s.spot, ...s.way]);
      const line = WallPlan.cut(walkable, [...base, ...(wide ? WallPlan.grow(tiles, limits.range) : tiles)], limits.most, standing);
      if (!line) return { fail: "no line can shut it off from the exits" };
      const blocked = new Set(line.map(key));
      const reached = WallPlan.reach(walkable, blocked);
      const cover: Point[] = [];
      const seen = new Set<number>();
      for (const s of set) {
        if (reached[key(s.spot)]) return { fail: "its miner stands by the room's edge, where no rampart may stand" };
        if (s.way.some((p) => reached[key(p)])) return { fail: "its way home runs along the room's edge, where no rampart may stand" };
        if (limits.shield === "none") continue;
        for (const p of limits.shield === "miner" ? [s.spot] : [s.spot, ...s.way]) {
          if (seen.has(key(p)) || blocked.has(key(p))) continue;
          seen.add(key(p));
          if (!WallPlan.grow([p], limits.range).some((q) => walkable(q.x, q.y) && reached[key(q)])) continue;
          if (!buildable(p)) return { fail: "it lies by the room's edge, within range of ground where no rampart may stand" };
          cover.push(p);
        }
      }
      if (!mayShut && WallPlan.shuts(walkable, line).length > shutBefore) return { fail: "walling it in would shut a way through the room that the league uses" };
      return { line, cover };
    };
    const best = (set: SourceSite[]): Plan => {
      const tight = wall(set, false);
      if (limits.shield !== "range") return tight;
      const wide = wall(set, true);
      // Equal: the wide line, which keeps the enemy at a distance.
      return size(wide) <= size(tight) ? wide : tight;
    };

    const taken: SourceSite[] = [];
    let now: { line: Point[]; cover: Point[] } = { line: baseLine, cover: [] };
    const verdicts = new Map<string, SourceVerdict>();
    const left = [...sources];
    while (left.length > 0) {
      let pick: { site: SourceSite; plan: { line: Point[]; cover: Point[] } } | undefined;
      for (const site of left) {
        const plan = best([...taken, site]);
        if (!("line" in plan)) {
          verdicts.set(site.id, { id: site.id, taken: false, why: plan.fail });
          continue;
        }
        const extra = size(plan) - size(now);
        if (extra > limits.each || size(plan) - baseLine.length > limits.all) {
          const over = extra > limits.each ? `more than the ${limits.each} one source may add` : `which would take the wall more than ${limits.all} past the line round the base alone`;
          verdicts.set(site.id, { id: site.id, taken: false, extra, why: `it would take ${extra} more ramparts in the end, ${over}` });
          continue;
        }
        verdicts.set(site.id, { id: site.id, taken: false, extra, why: "" });
        if (!pick || size(plan) < size(pick.plan)) pick = { site, plan };
      }
      if (!pick) break;
      const extra = size(pick.plan) - size(now);
      verdicts.set(pick.site.id, {
        id: pick.site.id,
        taken: true,
        extra,
        why: extra <= 0 ? "the wall needs no more ramparts for it" : `the wall needs ${extra} more ramparts for it in the end`,
      });
      taken.push(pick.site);
      now = pick.plan;
      left.splice(left.indexOf(pick.site), 1);
    }
    return { line: now.line, cover: now.cover, taken: taken.map((s) => s.id), verdicts: sources.map((s) => verdicts.get(s.id)!) };
  }
}
