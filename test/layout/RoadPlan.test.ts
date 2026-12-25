import { describe, expect, it } from "vitest";
import { RoadPlan } from "../../src/layout/RoadPlan";

const line = (y: number, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y }));

describe("RoadPlan.next", () => {
  it("grows the first route outward from the centre before starting the second", () => {
    const routes = [line(10, 5, 9), line(20, 5, 9)];
    expect(RoadPlan.next(routes, new Set(), new Set(), 3)).toEqual([
      { x: 5, y: 10 },
      { x: 6, y: 10 },
      { x: 7, y: 10 },
    ]);
    const have = new Set(["5,10", "6,10", "7,10", "8,10"]);
    expect(RoadPlan.next(routes, have, new Set(), 3)).toEqual([
      { x: 9, y: 10 },
      { x: 5, y: 20 },
      { x: 6, y: 20 },
    ]);
  });

  it("skips tiles that hold something else, edge tiles, and tiles two routes share", () => {
    const routes = [line(10, 0, 3), line(10, 2, 4)];
    const tiles = RoadPlan.next(routes, new Set(), new Set(["1,10"]), 10);
    expect(tiles).toEqual([
      { x: 2, y: 10 },
      { x: 3, y: 10 },
      { x: 4, y: 10 },
    ]);
  });

  it("asks for nothing when no site may be opened, and counts what is missing", () => {
    const routes = [line(10, 5, 9)];
    expect(RoadPlan.next(routes, new Set(), new Set(), 0)).toEqual([]);
    expect(RoadPlan.missing(routes, new Set(["5,10"]), new Set())).toBe(4);
  });

  it("lists the tiles just behind a rampart line, nearest the centre first", () => {
    // A straight line at x = 20 from y = 10 to 14; the base lies west.
    const line = [10, 11, 12, 13, 14].map((y) => 20 * 50 + y);
    const inside = new Set<number>(line);
    for (let x = 1; x < 20; x++) for (let y = 1; y < 49; y++) inside.add(x * 50 + y);
    const tiles = RoadPlan.behindLine(line, inside, { x: 10, y: 12 });
    // Only the column beside the line, one tile past each end, none on
    // the line and none outside it.
    expect(tiles.length).toBe(7);
    expect(tiles.every((t) => t.x === 19 && t.y >= 9 && t.y <= 15)).toBe(true);
    expect(tiles[0]).toEqual({ x: 19, y: 9 });
    expect(tiles.some((t) => t.x >= 20)).toBe(false);
  });

  it("finds nothing behind a line with no inside", () => {
    expect(RoadPlan.behindLine([20 * 50 + 10], new Set([20 * 50 + 10]), { x: 10, y: 10 })).toEqual([]);
  });
});
