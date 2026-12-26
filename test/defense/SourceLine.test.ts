import { describe, expect, it } from "vitest";
import { SourceLine, SourceSite } from "../../src/defense/SourceLine";
import { WallPlan } from "../../src/defense/WallPlan";

type P = { x: number; y: number };
const key = (p: P): number => p.x * 50 + p.y;
const limits = { each: 15, all: 25, range: 3 };

// The base: a 9 by 9 block round 25,25, ringed by the 40 tiles of its line.
const base = WallPlan.grow([{ x: 25, y: 25 }], 4);
const ring = (walkable: (x: number, y: number) => boolean): P[] => WallPlan.cut(walkable, base)!;
// A straight way east from the base along y = 25 to a miner's tile.
const site = (id: string, toX: number, y = 25): SourceSite => {
  const way: P[] = [];
  for (let x = 26; x <= toX; x++) way.push({ x, y });
  return { id, spot: { x: toX, y }, way };
};
// Can an enemy fire on this tile? It stands within range of ground that
// can be walked to from an exit, and has no rampart over it.
const underFire = (walkable: (x: number, y: number) => boolean, ramparts: P[], tile: P): boolean => {
  const shut = new Set(ramparts.map(key));
  if (shut.has(key(tile))) return false;
  const reached = WallPlan.reach(walkable, shut);
  return WallPlan.grow([tile], 3).some((q) => walkable(q.x, q.y) && reached[key(q)] === 1);
};

describe("the minimum cut with a line already standing", () => {
  it("adds nothing when the standing line already shuts the tiles in", () => {
    const open = () => true;
    expect(WallPlan.cut(open, base, 150, ring(open))).toEqual([]);
  });
  it("returns only the tiles that have to be added", () => {
    const open = () => true;
    const line = ring(open);
    // A block east of the base, touching its line.
    const more = WallPlan.cut(open, WallPlan.grow([{ x: 33, y: 25 }], 2), 150, line)!;
    expect(more.length).toBeGreaterThan(0);
    expect(more.some((p) => line.some((q) => key(q) === key(p)))).toBe(false);
    // Fewer than a ring of its own (5 by 5 block: 24 tiles), since the base's line serves as one side.
    expect(more.length).toBeLessThan(24);
    const reached = WallPlan.reach(open, new Set([...line, ...more].map(key)));
    expect(reached[33 * 50 + 25]).toBe(0);
    expect(reached[25 * 50 + 25]).toBe(0);
    expect(reached[45 * 50 + 25]).toBe(1);
  });
});

describe("bringing sources inside the ramparts", () => {
  it("covers the miner and the open part of a short way when that takes fewer ramparts than more line", () => {
    const open = () => true;
    const line = ring(open);
    const s = site("a", 35);
    const choice = SourceLine.choose(open, line, [s], limits);
    expect(choice.taken).toEqual(["a"]);
    const v = choice.verdicts[0];
    expect(v.how).toBe("cover");
    expect(v.extra).toBe(choice.tiles.length);
    expect(v.other).toBeGreaterThan(v.extra!);
    // Nothing of the base's line is counted again, and no tile of the miner's stand or way is left under fire.
    expect(choice.tiles.some((p) => line.some((q) => key(q) === key(p)))).toBe(false);
    for (const p of [s.spot, ...s.way]) expect(underFire(open, [...line, ...choice.tiles], p)).toBe(false);
    // The miner itself stands under a rampart.
    expect(choice.tiles.some((p) => key(p) === key(s.spot))).toBe(true);
  });

  it("draws more line instead when rock leaves only a small gap to shut", () => {
    // Rock north, south and east of the ground between the base's line and x = 45, with a gap of three tiles in the east.
    const walkable = (x: number, y: number): boolean => {
      if (x >= 31 && x <= 45 && (y === 20 || y === 30)) return false;
      if (x === 45 && y > 20 && y < 30) return y >= 24 && y <= 26;
      return true;
    };
    // The base's line as it would stand in open ground, so that it is the same in each case.
    const line = ring(() => true);
    const s = site("a", 40);
    const choice = SourceLine.choose(walkable, line, [s], limits);
    expect(choice.taken).toEqual(["a"]);
    expect(choice.verdicts[0].how).toBe("stretch");
    expect(choice.tiles.length).toBe(3);
    for (const p of [s.spot, ...s.way]) expect(underFire(walkable, [...line, ...choice.tiles], p)).toBe(false);
    // The miner needs no rampart of its own: no enemy comes within range.
    expect(choice.tiles.some((p) => key(p) === key(s.spot))).toBe(false);
  });

  it("counts a source as inside, at no cost, when it is out of reach and out of range already", () => {
    // The same pocket of rock without the gap.
    const walkable = (x: number, y: number): boolean => !(x >= 31 && x <= 45 && (y === 20 || y === 30)) && !(x === 45 && y > 20 && y < 30);
    const choice = SourceLine.choose(walkable, ring(() => true), [site("a", 40)], limits);
    expect(choice.tiles).toEqual([]);
    expect(choice.verdicts[0]).toMatchObject({ taken: true, how: "is", extra: 0 });
  });

  it("takes the cheaper source and leaves out one that costs more than a source may add", () => {
    const open = () => true;
    const line = ring(open);
    const near = site("near", 34);
    const far = site("far", 46, 27);
    const choice = SourceLine.choose(open, line, [far, near], limits);
    expect(choice.taken).toEqual(["near"]);
    const v = choice.verdicts.find((x) => x.id === "far")!;
    expect(v.taken).toBe(false);
    expect(v.extra).toBeGreaterThan(limits.each);
    expect(v.why).toContain("more than the 15 one source may add");
    // Both, when both are near: and never past the limit for all together.
    const second: SourceSite = { id: "west", spot: { x: 16, y: 25 }, way: [24, 23, 22, 21, 20, 19, 18, 17, 16].map((x) => ({ x, y: 25 })) };
    const both = SourceLine.choose(open, line, [near, second], limits);
    expect(both.taken.sort()).toEqual(["near", "west"]);
    expect(both.tiles.length).toBeLessThanOrEqual(limits.all);
    const tight = SourceLine.choose(open, line, [near, second], { ...limits, all: 8 });
    expect(tight.taken.length).toBe(1);
    expect(tight.verdicts.find((x) => !x.taken)!.why).toContain("allowed in all");
  });

  it("leaves out a source whose miner or way lies by the room's edge, where no rampart may stand", () => {
    const open = () => true;
    const choice = SourceLine.choose(open, ring(open), [site("edge", 48)], { each: 40, all: 40, range: 3 });
    expect(choice.taken).toEqual([]);
    expect(choice.verdicts[0].why).toContain("room's edge");
  });

  it("with a league, shuts no way through the room that the base's line leaves open", () => {
    // Rock from top to bottom at x = 40 with one gap, and the way to the source runs through that gap.
    const walkable = (x: number, y: number): boolean => x !== 40 || y === 25;
    const line = ring(walkable);
    const s = site("a", 43);
    expect(SourceLine.choose(walkable, line, [s], limits, true).taken).toEqual(["a"]);
    const kept = SourceLine.choose(walkable, line, [s], limits, false);
    expect(kept.taken).toEqual([]);
    expect(kept.verdicts[0].why).toContain("league");
  });
});
