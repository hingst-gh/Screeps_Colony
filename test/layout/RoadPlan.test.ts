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
});
