import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { Lifecycle } from "../../src/creeps/Lifecycle";
import { SpawnChoice } from "../../src/colony/SpawnChoice";
import { UpgradePlan } from "../../src/upgrade/UpgradePlan";

describe("upgraders for excess energy", () => {
  it("wants none while unused energy is within the reserve", () => {
    expect(UpgradePlan.excess(0, 550).count).toBe(0);
    expect(UpgradePlan.excess(Tuning.EXCESS_RESERVE_ENERGY, 550).count).toBe(0);
    // Less than one energy per tick of excess is not worth a creep.
    expect(UpgradePlan.excess(Tuning.EXCESS_RESERVE_ENERGY + Tuning.EXCESS_SPEND_TICKS - 1, 550).count).toBe(0);
  });

  it("counts one WORK part per energy per tick, as if each creep never paused", () => {
    // 3,500 over the reserve, spent in 300 ticks: 11 energy per tick.
    const plan = UpgradePlan.excess(Tuning.EXCESS_RESERVE_ENERGY + 3500, 550);
    expect(Math.floor(plan.rate)).toBe(11);
    // At 550 capacity the balanced body holds 2 WORK, so 6 creeps.
    expect(plan.works).toBe(2);
    expect(plan.count).toBe(6);
  });

  it("makes fewer, bigger creeps when the spawn can", () => {
    const plan = UpgradePlan.excess(Tuning.EXCESS_RESERVE_ENERGY + 3500, 1300);
    expect(plan.count).toBe(3);
    expect(plan.works).toBe(4);
  });

  it("makes the body no bigger than the excess needs", () => {
    // 2 energy per tick of excess in a room that could make 5 WORK.
    const plan = UpgradePlan.excess(Tuning.EXCESS_RESERVE_ENERGY + 2 * Tuning.EXCESS_SPEND_TICKS, 1300);
    expect(plan).toMatchObject({ count: 1, works: 2, energy: 400 });
    const wish = { key: "upgrader:excess", role: "excessUpgrader", kind: "worker", want: 1, max: plan.energy, priority: 30, by: "t", reason: "", tick: 0 } as SpawnRequest;
    const decision = SpawnChoice.pick([wish], {}, 1300, 1300, 0);
    expect(decision.action).toBe("spawn");
    const body = decision.action === "spawn" ? decision.body : [];
    expect(body.filter((p) => p === "work").length).toBe(2);
  });

  it("never asks for more than the allowed number", () => {
    expect(UpgradePlan.excess(1000000, 300).count).toBe(Tuning.EXCESS_UPGRADERS_MAX);
  });
});

describe("the standard upgrader", () => {
  it("has one MOVE and is replaced early enough for its slow walk", () => {
    const body = Bodies.build("upgrader", 550);
    expect(body.filter((p) => p === "move").length).toBe(1);
    expect(body.filter((p) => p === "work").length).toBe(4);
    // 6 parts to make, 4 ticks a tile for 20 tiles, plus the margin.
    expect(Lifecycle.lead(body, 20)).toBe(6 * 3 + 20 * 4 + Tuning.REPLACE_MARGIN_TICKS);
  });
});
