import { Point } from "../hauling/Matcher";
import { WallPlan } from "./WallPlan";

// RULE: once the line stands, two of every three tiles right in front
// of it get a rampart of their own (a "nub"); the third is left open
// (a "notch"). Whoever wants to break the line has to stand in a notch
// or break a nub first. A notch touches three tiles of the line, so
// three defenders strike the one wrecker in it, and each rampart of
// the line can be reached by one wrecker where three stood before.
// (Tested in the Sim Lab at equal energy against a squad of three
// wreckers, five healers and a ranged creep: inside after 264 and 223
// ticks with notches against 210 and 165 with the same line made
// thicker, and never inside at level 7. In a third room the nubs could
// not be built beside the exit the squad came in by, and the thinner
// line fell sooner, 155 against 243. So nubs never take energy from
// the line: they are started only when it stands at its goal.)
export class NotchPlan {
  // May a rampart be built here? Not on the room's edge, and beside it
  // only where the three edge tiles next to it are walls (the game's
  // rule for every building but roads and containers).
  static legal(walkable: (x: number, y: number) => boolean, x: number, y: number): boolean {
    if (x < 1 || y < 1 || x > 48 || y > 48 || !walkable(x, y)) return false;
    const edge: Point[] = [];
    if (x === 1) edge.push({ x: 0, y: y - 1 }, { x: 0, y }, { x: 0, y: y + 1 });
    if (x === 48) edge.push({ x: 49, y: y - 1 }, { x: 49, y }, { x: 49, y: y + 1 });
    if (y === 1) edge.push({ x: x - 1, y: 0 }, { x, y: 0 }, { x: x + 1, y: 0 });
    if (y === 48) edge.push({ x: x - 1, y: 49 }, { x, y: 49 }, { x: x + 1, y: 49 });
    return edge.every((p) => p.x < 0 || p.y < 0 || p.x > 49 || p.y > 49 || !walkable(p.x, p.y));
  }

  // A stretch of front in the order one walks along it: from an end,
  // each time to a tile beside the last (straight before slanting),
  // and where that ends, on from the nearest tile left.
  static walk(stretch: Point[]): Point[] {
    const left = new Map<number, Point>(stretch.map((p) => [p.x * WallPlan.SIZE + p.y, p]));
    const beside = (p: Point): number => stretch.filter((q) => q !== p && Math.abs(q.x - p.x) <= 1 && Math.abs(q.y - p.y) <= 1).length;
    let at = [...stretch].sort((a, b) => beside(a) - beside(b) || a.x - b.x || a.y - b.y)[0];
    const out: Point[] = [];
    while (at) {
      out.push(at);
      left.delete(at.x * WallPlan.SIZE + at.y);
      let next: Point | undefined;
      let best = Infinity;
      for (const q of left.values()) {
        const dx = Math.abs(q.x - at.x);
        const dy = Math.abs(q.y - at.y);
        const score = Math.max(dx, dy) * 10 + (dx + dy);
        if (score < best) {
          best = score;
          next = q;
        }
      }
      at = next as Point;
    }
    return out;
  }

  // The nubs for a line.
  //   taken: tiles that cannot take one (a building stands there, or a
  //     rampart of another kind)
  //   least: a stretch of front shorter than this gets none. A short
  //     stretch is a passage, and a nub in it shuts more than it guards.
  // A stretch whose nubs would shut a way through the room that the
  // line leaves open gets none either: other players cannot cross our
  // ramparts.
  static nubs(walkable: (x: number, y: number) => boolean, line: Point[], taken: (x: number, y: number) => boolean, least = 3): { nubs: Point[]; notches: Point[] } {
    const size = WallPlan.SIZE;
    const lineSet = new Set(line.map((p) => p.x * size + p.y));
    const outside = WallPlan.reach(walkable, lineSet);
    const front = new Set<number>();
    for (const p of line) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = x * size + y;
        if (lineSet.has(key) || front.has(key) || !NotchPlan.legal(walkable, x, y) || !outside[key] || taken(x, y)) continue;
        front.add(key);
      }
    }
    const nubs: Point[] = [];
    const notches: Point[] = [];
    const seen = new Set<number>();
    const shutBefore = WallPlan.shuts(walkable, line).length;
    for (const start of [...front].sort((a, b) => a - b)) {
      if (seen.has(start)) continue;
      const stretch: Point[] = [];
      const stack = [start];
      seen.add(start);
      while (stack.length > 0) {
        const key = stack.pop()!;
        const x = Math.floor(key / size);
        const y = key % size;
        stretch.push({ x, y });
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const next = (x + dx) * size + (y + dy);
            if (!front.has(next) || seen.has(next)) continue;
            seen.add(next);
            stack.push(next);
          }
        }
      }
      if (stretch.length < least) continue;
      const walked = NotchPlan.walk(stretch);
      const own = walked.filter((_, i) => i % 3 !== 1);
      if (WallPlan.shuts(walkable, [...line, ...nubs, ...own]).length > shutBefore) continue;
      nubs.push(...own);
      notches.push(...walked.filter((_, i) => i % 3 === 1));
    }
    return { nubs, notches };
  }
}
