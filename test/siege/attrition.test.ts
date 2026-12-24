import { describe, expect, it } from "vitest";
import { Attrition } from "../../src/siege/Attrition";

describe("Attrition: the trade at the border", () => {
  it("knows which side a neighbour lies on", () => {
    expect(Attrition.side("W22S27", "W23S27")).toBe("west");
    expect(Attrition.side("W22S27", "W21S27")).toBe("east");
    expect(Attrition.side("W22S27", "W22S26")).toBe("north");
    expect(Attrition.side("W0N0", "E0N0")).toBe("east");
    expect(Attrition.side("W22S27", "W24S27")).toBeUndefined();
    expect(Attrition.mirror({ x: 0, y: 17 })).toEqual({ x: 49, y: 17 });
  });

  it("a bare scout loses the trade against one tower: 50 energy for one 10-energy shot", () => {
    const scout = Attrition.judge(0, 0, 1, 150, 1, 100);
    expect(scout).toBeUndefined(); // 100 hits do not live through 150
    const tough = Attrition.judge(2, 0, 1, 150, 1, 100)!;
    expect(tough.passes).toBe(1);
    expect(tough.ratio).toBeLessThan(1);
  });

  it("TOUGH alone never pays at the border: 15 of ours for each 10 of theirs", () => {
    for (const t of [5, 10, 20, 40]) expect(Attrition.judge(t, 0, 1, 150, 1, 10)!.ratio).toBeLessThan(1);
  });

  it("healing that covers the fire turns the trade: about 3 of theirs for 1 of ours", () => {
    const b = Attrition.body(150, 1, 2300, 100)!;
    expect(b.sustained).toBe(true);
    expect(b.heal).toBe(7);
    expect(b.ratio).toBeGreaterThan(2.5);
    // TOUGH is used only as cheap hit points, never instead of healing.
    expect(b.tough * 10).toBeLessThan(b.cost / 10);
  });

  it("finds nothing that pays when the spawn cannot afford the healing", () => {
    const b = Attrition.body(150, 1, 1300, 100)!;
    expect(b.sustained).toBe(false);
    expect(b.ratio).toBeLessThan(1.5);
  });

  it("a long walk favours more MOVE, a short one fewer", () => {
    const near = Attrition.body(150, 1, 2300, 30)!;
    const far = Attrition.body(150, 1, 2300, 250)!;
    expect(far.move).toBeGreaterThan(near.move);
  });

  it("sizes the probe to live through one full volley", () => {
    const p = Attrition.probe(450, 3, 800)!;
    expect(p.hits).toBeGreaterThan(450);
    expect(p.heal).toBe(0);
    expect(p.cost).toBeLessThanOrEqual(110);
  });
});
