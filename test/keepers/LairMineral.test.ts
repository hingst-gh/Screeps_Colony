import { describe, expect, it } from "vitest";
import { Sim } from "../helpers/sim";
import { Bodies } from "../../src/creeps/Bodies";
import { LairMineral } from "../../src/keepers/LairMineral";

new Sim("W1N1");
const state = { extractor: true, amount: 50000, stock: 0, reserve: 100000, store: true, stage: 3, threat: 0, hunter: true, loads: 3 };

describe("the mineral in a keeper room", () => {
  const body = Bodies.build("mineralMiner", 5600);

  it("takes a round of walking out, filling up and walking back", () => {
    // 20 WORK, 10 CARRY, 20 MOVE: one tile a tick empty, two loaded.
    expect(body.filter((p) => p === "work").length).toBe(20);
    // 500 units at 20 every 6 ticks is 150 ticks at the mineral.
    expect(LairMineral.round(body, 60, 0)).toBe(60 + 150 + 120);
    // A sixth of the time standing clear of the keeper stretches the filling.
    expect(LairMineral.round(body, 60, 50)).toBe(60 + 180 + 120);
    expect(LairMineral.loads(body, 60, 50)).toBe(4);
    expect(LairMineral.loads(body, 250, 50)).toBe(1);
  });

  it("is dug only with an extractor, a hunter for one more lair and enough loads", () => {
    expect(LairMineral.refusal(state)).toBeUndefined();
    expect(LairMineral.refusal({ ...state, extractor: false })).toContain("no extractor");
    expect(LairMineral.refusal({ ...state, hunter: false })).toContain("one more lair");
    expect(LairMineral.refusal({ ...state, loads: 1 })).toContain("1 load");
    expect(LairMineral.refusal({ ...state, amount: 0 })).toContain("dug out");
    expect(LairMineral.refusal({ ...state, stock: 100000 })).toContain("already holds");
    expect(LairMineral.refusal({ ...state, reserve: 0 })).toContain("energy");
  });

  it("goes home when full, when the mineral is out, or in time to arrive alive", () => {
    const creep = { used: 0, free: 500, work: 20, ticksToLive: 1000 };
    expect(LairMineral.step(creep, 50000, 120)).toBe("dig");
    expect(LairMineral.step({ ...creep, used: 490, free: 10 }, 50000, 120)).toBe("deliver");
    expect(LairMineral.step({ ...creep, used: 100, free: 400 }, 0, 120)).toBe("deliver");
    expect(LairMineral.step({ ...creep, used: 100, free: 400, ticksToLive: 200 }, 50000, 120)).toBe("deliver");
    expect(LairMineral.step({ ...creep, ticksToLive: 200 }, 50000, 120)).toBe("retire");
    expect(LairMineral.step(creep, 0, 120)).toBe("retire");
  });
});
