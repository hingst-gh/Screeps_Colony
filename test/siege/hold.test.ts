import { describe, expect, it } from "vitest";
import { Hold } from "../../src/siege/Hold";

const g = globalThis as unknown as Record<string, unknown>;
g.CONTROLLER_DOWNGRADE ??= { 1: 20000, 2: 10000, 3: 20000, 4: 40000, 5: 80000, 6: 120000, 7: 150000, 8: 200000 };
g.BODYPART_COST ??= { move: 50, claim: 600 };
g.CLAIM ??= "claim";
g.MOVE ??= "move";

describe("Hold", () => {
  it("adds half of every lower level's time to what is left at this one", () => {
    expect(Hold.ticksToFree(1, 5000)).toBe(5000);
    expect(Hold.ticksToFree(4, 40000)).toBe(40000 + 10000 + 5000 + 10000);
    expect(Hold.ticksToFree(8, 200000)).toBe(200000 + (150000 + 120000 + 80000 + 40000 + 20000 + 10000 + 20000) / 2);
  });

  it("prices hastening with CLAIM at over two energy a tick", () => {
    expect(Hold.hastenCost(5)).toEqual({ ticks: 1500, energy: 3250, each: 2.17 });
  });
});
