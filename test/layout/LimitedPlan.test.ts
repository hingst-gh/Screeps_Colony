import { describe, expect, it } from "vitest";
import { LimitedPlan, Standing } from "../../src/layout/LimitedPlan";

const box = (id: string, use: string, value: number, holds = 0, other = false): Standing => ({ id, x: 1, y: 1, use, value, holds, other });

describe("a building of a limited kind that blocks one we need", () => {
  const blocked = { what: "the upgraders' container", value: 8, cost: 5000 };

  it("is taken down when it serves nothing, and the ones in use stay", () => {
    const verdict = LimitedPlan.weigh([box("a", "a source", 10, 2000), box("b", "a source", 10, 2000), box("c", "the drop-off point", 20, 1900), box("d", "nothing", 0, 18), box("e", "nothing", 0, 0)], blocked, 3000, 1000);
    expect(verdict.remove?.id).toBe("e");
    expect(verdict.why).toContain("gains 24000");
  });

  it("stays when every standing one does as much as the blocked one would", () => {
    const verdict = LimitedPlan.weigh([box("a", "a source", 10), box("b", "a source", 10)], blocked, 3000, 1000);
    expect(verdict.remove).toBeUndefined();
    expect(verdict.why).toContain("Kept");
  });

  it("stays when the gain does not repay the building cost", () => {
    const verdict = LimitedPlan.weigh([box("a", "a mineral", 7)], blocked, 3000, 1000);
    expect(verdict.remove).toBeUndefined();
  });

  it("waits while the spare one is still full, and is never removed with other resources in it", () => {
    expect(LimitedPlan.weigh([box("a", "nothing", 0, 1500)], blocked, 3000, 1000).remove).toBeUndefined();
    expect(LimitedPlan.weigh([box("a", "nothing", 0, 1500)], blocked, 3000, 1000).why).toContain("once it holds at most 1000");
    expect(LimitedPlan.weigh([box("a", "nothing", 0, 0, true)], blocked, 3000, 1000).why).toContain("owner's word");
  });
});
