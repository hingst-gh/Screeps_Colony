import { describe, expect, it } from "vitest";
import { WallPlan } from "../../src/defense/WallPlan";

// Can an exit tile be reached from `from` without stepping on the line?
function leaks(walkable: (x: number, y: number) => boolean, line: Array<{ x: number; y: number }>, from: { x: number; y: number }): boolean {
  const shut = new Set(line.map((p) => p.x * 50 + p.y));
  const seen = new Set<number>([from.x * 50 + from.y]);
  const queue = [from];
  while (queue.length > 0) {
    const p = queue.pop()!;
    if (p.x === 0 || p.y === 0 || p.x === 49 || p.y === 49) return true;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = x * 50 + y;
        if (x < 0 || y < 0 || x > 49 || y > 49 || seen.has(key) || shut.has(key) || !walkable(x, y)) continue;
        seen.add(key);
        queue.push({ x, y });
      }
  }
  return false;
}

const base = WallPlan.grow([{ x: 25, y: 25 }], 4);

describe("the rampart line", () => {
  it("is a closed ring around the base in an open room", () => {
    const open = () => true;
    const line = WallPlan.cut(open, base)!;
    expect(leaks(open, line, { x: 25, y: 25 })).toBe(false);
    // A 9 by 9 base is ringed by the 11 by 11 square around it: 40 tiles.
    expect(line.length).toBe(40);
    expect(line.every((p) => !base.some((b) => b.x === p.x && b.y === p.y))).toBe(true);
  });

  it("uses natural walls: a walled-in base with one gap needs only the gap", () => {
    // A box of wall around the base with a 3-tile opening on its east side.
    const walkable = (x: number, y: number) => {
      const onBox = (x === 15 || x === 35 || y === 15 || y === 35) && x >= 15 && x <= 35 && y >= 15 && y <= 35;
      return !onBox || (x === 35 && y >= 24 && y <= 26);
    };
    const line = WallPlan.cut(walkable, base)!;
    expect(line.length).toBe(3);
    expect(leaks(walkable, line, { x: 25, y: 25 })).toBe(false);
  });

  it("needs nothing when no exit can be reached at all", () => {
    const walkable = (x: number, y: number) => x > 10 && x < 40 && y > 10 && y < 40;
    expect(WallPlan.cut(walkable, base)).toEqual([]);
  });

  it("gives up when the base touches the exits or there is nothing to protect", () => {
    expect(WallPlan.cut(() => true, WallPlan.grow([{ x: 25, y: 3 }], 4), 150)).toBeDefined();
    expect(WallPlan.cut(() => true, [])).toBeUndefined();
    expect(WallPlan.cut(() => true, [{ x: 1, y: 25 }])).toBeUndefined();
    // Too long a line for the limit given.
    expect(WallPlan.cut(() => true, base, 10)).toBeUndefined();
  });

  it("is quick enough to run in one tick", () => {
    const started = Date.now();
    WallPlan.cut((x, y) => (x * 7 + y * 13) % 11 !== 0, WallPlan.grow([{ x: 20, y: 30 }], 8));
    expect(Date.now() - started).toBeLessThan(500);
  });
  it("tells when a line shuts the way between two sides of the room", () => {
    // An open room with a rock wall down the middle and one gap in it.
    const walkable = (x: number, y: number): boolean => x !== 25 || (y >= 20 && y <= 22);
    expect(WallPlan.shuts(walkable, [])).toEqual([]);
    const gap = [20, 21, 22].map((y) => ({ x: 25, y }));
    // The gap is the only way from the left half to the right half.
    expect(WallPlan.shuts(walkable, gap)).toEqual(["right-left"]);
    // With a second gap elsewhere the way stays open.
    const two = (x: number, y: number): boolean => walkable(x, y) || (x === 25 && y === 40);
    expect(WallPlan.shuts(two, gap)).toEqual([]);
    // Sides the rock already keeps apart are not counted.
    const apart = (x: number, y: number): boolean => x !== 25;
    expect(WallPlan.shuts(apart, gap)).toEqual([]);
  });
});
