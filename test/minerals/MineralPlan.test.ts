import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { MineralPlan, MineralState } from "../../src/minerals/MineralPlan";

const state = (over: Partial<MineralState> = {}): MineralState => ({
  extractor: true,
  amount: 30000,
  stock: 0,
  reserve: 50000,
  store: true,
  stage: 2,
  threat: 0,
  ...over,
});

describe("whether the mineral is dug", () => {
  it("is dug when an extractor stands, there is somewhere to put it and energy to spare", () => {
    expect(MineralPlan.refusal(state())).toBeUndefined();
  });
  it.each<[Partial<MineralState>, string]>([
    [{ extractor: false }, "no extractor"],
    [{ store: false }, "no storage or terminal"],
    [{ amount: 0 }, "dug out"],
    [{ stage: 1 }, "stage 1"],
    [{ threat: 2 }, "under attack"],
    [{ reserve: Tuning.MINERAL_MIN_ENERGY - 1 }, "energy"],
    [{ stock: Tuning.MINERAL_STOCK_MAX }, "is enough"],
  ])("is not dug when %j", (over, why) => {
    expect(MineralPlan.refusal(state(over))).toContain(why);
  });
});

describe("what a mineral miner does", () => {
  const creep = { used: 0, free: 300, work: 12, ticksToLive: 1000 };
  it("digs until one more dig would spill, then carries the load home", () => {
    expect(MineralPlan.step(creep, 30000)).toBe("dig");
    expect(MineralPlan.step({ ...creep, used: 288, free: 12 }, 30000)).toBe("dig");
    expect(MineralPlan.step({ ...creep, used: 290, free: 10 }, 30000)).toBe("deliver");
  });
  it("brings home what it has when the mineral runs out or it is about to die, and then retires", () => {
    expect(MineralPlan.step({ ...creep, used: 40, free: 260 }, 0)).toBe("deliver");
    expect(MineralPlan.step(creep, 0)).toBe("retire");
    expect(MineralPlan.step({ ...creep, used: 40, free: 260, ticksToLive: 50 }, 30000)).toBe("deliver");
    expect(MineralPlan.step({ ...creep, ticksToLive: 50 }, 30000)).toBe("retire");
  });
  it("has two WORK and two MOVE for each CARRY, as big as the room affords up to 50 parts", () => {
    expect(Bodies.build("mineralMiner", 300)).toEqual([]);
    expect(Bodies.build("mineralMiner", 2300).length).toBe(30);
    const big = Bodies.build("mineralMiner", 12900);
    expect(big.length).toBe(50);
    expect(big.filter((p) => p === "work").length).toBe(20);
  });
});
