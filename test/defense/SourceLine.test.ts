import { describe, expect, it } from "vitest";
import { SourceLine, SourceLimits, SourceSite } from "../../src/defense/SourceLine";
import { WallPlan } from "../../src/defense/WallPlan";

type P = { x: number; y: number };
const key = (p: P): number => p.x * 50 + p.y;
const limits: SourceLimits = { each: 10, all: 15, range: 3, shield: "range", most: 150 };

// The base: a 9 by 9 block round 25,25, ringed by the 40 tiles of its line.
const base = WallPlan.grow([{ x: 25, y: 25 }], 4);
const ring = (walkable: (x: number, y: number) => boolean): P[] => WallPlan.cut(walkable, base)!;
// A straight way east from the base along y = 25 to a miner's tile.
const site = (id: string, toX: number, y = 25): SourceSite => {
  const way: P[] = [];
  for (let x = 26; x <= toX; x++) way.push({ x, y });
  return { id, spot: { x: toX, y }, way };
};
const reachable = (walkable: (x: number, y: number) => boolean, ramparts: P[]): Uint8Array => WallPlan.reach(walkable, new Set(ramparts.map(key)));
// Can an enemy fire on this tile? It stands within range of ground that
// can be walked to from an exit, and has no rampart over it.
const underFire = (walkable: (x: number, y: number) => boolean, ramparts: P[], tile: P): boolean => {
  if (ramparts.some((r) => key(r) === key(tile))) return false;
  const reached = reachable(walkable, ramparts);
  return WallPlan.grow([tile], 3).some((q) => walkable(q.x, q.y) && reached[key(q)] === 1);
};

describe("the minimum cut with a line already standing", () => {
  it("keeps the standing line where another of the same length would do as well", () => {
    const open = () => true;
    // Rock down x = 35 with two gaps of three tiles: either shuts the base's east side equally.
    const walkable = (x: number, y: number): boolean => x !== 35 || (y >= 10 && y <= 12) || (y >= 30 && y <= 32);
    const first = WallPlan.cut(walkable, base)!;
    expect(first.length).toBeLessThanOrEqual(ring(open).length);
    // A line shifted one tile out is as short. Planned again with that one standing, it is kept.
    const shifted = WallPlan.cut(walkable, WallPlan.grow(base, 1))!;
    const again = WallPlan.cut(walkable, base, 150, shifted)!;
    expect(again.length).toBe(first.length);
    const kept = again.filter((p) => shifted.some((q) => key(q) === key(p))).length;
    const before = first.filter((p) => shifted.some((q) => key(q) === key(p))).length;
    expect(kept).toBeGreaterThanOrEqual(before);
  });
  it("never takes a longer line to keep standing tiles", () => {
    const open = () => true;
    const far = WallPlan.cut(open, WallPlan.grow([{ x: 25, y: 25 }], 8))!;
    expect(WallPlan.cut(open, base, 150, far)!.length).toBe(40);
  });
  it("tells which tiles an enemy can walk to", () => {
    const open = () => true;
    const reached = reachable(open, ring(open));
    expect(reached[25 * 50 + 25]).toBe(0);
    expect(reached[45 * 50 + 25]).toBe(1);
  });
});

describe("taking sources inside the rampart line", () => {
  it("takes a source in with no more ramparts where rock already shuts it in with the base", () => {
    // Rock on every side of a large field, with one gap of five tiles in the east.
    // The base's line is that gap; a source anywhere in the field is behind it too.
    const walkable = (x: number, y: number): boolean => {
      const onBox = (x === 8 || x === 42 || y === 8 || y === 42) && x >= 8 && x <= 42 && y >= 8 && y <= 42;
      return !onBox || (x === 42 && y >= 23 && y <= 27);
    };
    const baseLine = ring(walkable);
    expect(baseLine.length).toBe(5);
    const s: SourceSite = { id: "a", spot: { x: 12, y: 12 }, way: [20, 19, 18, 17, 16, 15, 14, 13, 12].map((v) => ({ x: v, y: v })) };
    const choice = SourceLine.choose(walkable, base, baseLine, [s], limits);
    expect(choice.taken).toEqual(["a"]);
    expect(choice.line.length).toBe(5);
    expect(choice.cover).toEqual([]);
    expect(choice.verdicts[0]).toMatchObject({ taken: true, extra: 0 });
  });

  it("draws one line round base and source, and gives up the stretch between them", () => {
    const open = () => true;
    const baseLine = ring(open);
    const s = site("a", 33);
    const choice = SourceLine.choose(open, base, baseLine, [s], { ...limits, each: 30, all: 30 });
    expect(choice.taken).toEqual(["a"]);
    // One closed line: the base cannot be walked to, nor the miner, nor its way.
    const reached = reachable(open, choice.line);
    for (const p of [{ x: 25, y: 25 }, s.spot, ...s.way]) expect(reached[key(p)]).toBe(0);
    // Out of range: no tile of the miner's stand or way can be fired on.
    for (const p of [s.spot, ...s.way]) expect(underFire(open, [...choice.line, ...choice.cover], p)).toBe(false);
    // The base's east side is no longer on the line: the wall grew by less than a ring of its own would take.
    expect(choice.line.some((p) => p.x === 30 && p.y === 25)).toBe(false);
    expect(choice.verdicts[0].extra).toBe(choice.line.length + choice.cover.length - baseLine.length);
    expect(choice.verdicts[0].extra!).toBeLessThan(24);
  });

  it("shields less when told to: a rampart over the miner only, or nothing", () => {
    const open = () => true;
    const baseLine = ring(open);
    const s = site("a", 33);
    const wide = { ...limits, each: 30, all: 30 };
    const full = SourceLine.choose(open, base, baseLine, [s], wide);
    const miner = SourceLine.choose(open, base, baseLine, [s], { ...wide, shield: "miner" });
    const none = SourceLine.choose(open, base, baseLine, [s], { ...wide, shield: "none" });
    expect(none.cover).toEqual([]);
    expect(reachable(open, none.line)[key(s.spot)]).toBe(0);
    expect(underFire(open, none.line, s.spot)).toBe(true);
    expect(miner.cover).toEqual([s.spot]);
    expect(miner.line.length).toBe(none.line.length);
    expect(underFire(open, [...miner.line, ...miner.cover], s.spot)).toBe(false);
    const size = (c: { line: P[]; cover: P[] }): number => c.line.length + c.cover.length;
    expect(size(none)).toBeLessThan(size(miner));
    expect(size(miner)).toBeLessThanOrEqual(size(full));
  });

  it("takes the cheaper source and leaves out one that costs more than a source may add", () => {
    const open = () => true;
    const baseLine = ring(open);
    const near = site("near", 31);
    const far = site("far", 44, 27);
    const choice = SourceLine.choose(open, base, baseLine, [far, near], { ...limits, each: 14, all: 20 });
    expect(choice.taken).toEqual(["near"]);
    const v = choice.verdicts.find((x) => x.id === "far")!;
    expect(v.taken).toBe(false);
    expect(v.why).toContain("one source may add");
    // With nothing affordable, the line round the base alone comes back.
    const neither = SourceLine.choose(open, base, baseLine, [far, near], { ...limits, each: 2, all: 2 });
    expect(neither.taken).toEqual([]);
    expect(neither.line).toBe(baseLine);
    // The limit for all sources together holds too.
    const west: SourceSite = { id: "west", spot: { x: 19, y: 25 }, way: [24, 23, 22, 21, 20, 19].map((x) => ({ x, y: 25 })) };
    const both = SourceLine.choose(open, base, baseLine, [near, west], { ...limits, each: 14, all: 40 });
    expect(both.taken.sort()).toEqual(["near", "west"]);
    const cheapest = Math.min(...both.verdicts.map((v) => v.extra!));
    const tight = SourceLine.choose(open, base, baseLine, [near, west], { ...limits, each: 14, all: cheapest });
    expect(tight.taken.length).toBe(1);
    expect(tight.verdicts.find((x) => !x.taken)!.why).toContain("past the line round the base alone");
  });

  it("leaves out a source whose miner or way lies by the room's edge, where no rampart may stand", () => {
    const open = () => true;
    const choice = SourceLine.choose(open, base, ring(open), [site("edge", 48)], { ...limits, each: 80, all: 80 });
    expect(choice.taken).toEqual([]);
    expect(choice.verdicts[0].why).toContain("room's edge");
  });

  it("with a league, shuts no way through the room that the base's line leaves open", () => {
    // Rock from top to bottom at x = 40 with one gap; the source lies beyond the gap.
    const walkable = (x: number, y: number): boolean => x !== 40 || (y >= 24 && y <= 26);
    const baseLine = ring(walkable);
    const s = site("a", 43);
    const wide = { ...limits, each: 60, all: 60 };
    const free = SourceLine.choose(walkable, base, baseLine, [s], wide, [], true);
    expect(free.taken).toEqual(["a"]);
    expect(WallPlan.shuts(walkable, free.line)).toContain("right-left");
    const kept = SourceLine.choose(walkable, base, baseLine, [s], wide, [], false);
    expect(kept.taken).toEqual([]);
    expect(kept.verdicts[0].why).toContain("league");
    expect(kept.line).toBe(baseLine);
  });
});
