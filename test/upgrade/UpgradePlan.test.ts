import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { Lifecycle } from "../../src/creeps/Lifecycle";
import { SpawnChoice } from "../../src/colony/SpawnChoice";
import { UpgradePlan } from "../../src/upgrade/UpgradePlan";
import { UpgradeBoost } from "../../src/upgrade/UpgradeBoost";

const R = Tuning.EXCESS_RESERVE_ENERGY;
const T = Tuning.EXCESS_SPEND_TICKS;

describe("where standard upgraders can stand", () => {
  const open = (): boolean => true;

  it("counts the tiles beside or on the container that are within 3 of the controller", () => {
    // Container two tiles from the controller: all nine tiles are in reach.
    expect(UpgradePlan.spots({ x: 12, y: 10 }, { x: 10, y: 10 }, open).length).toBe(9);
    // Container three tiles away: the far column is out of reach.
    expect(UpgradePlan.spots({ x: 13, y: 10 }, { x: 10, y: 10 }, open).length).toBe(6);
    // Container beside the controller: the controller's own tile is not a spot.
    expect(UpgradePlan.spots({ x: 11, y: 10 }, { x: 10, y: 10 }, open).length).toBe(8);
  });

  it("leaves out walls", () => {
    expect(UpgradePlan.spots({ x: 12, y: 10 }, { x: 10, y: 10 }, (x) => x !== 13).length).toBe(6);
  });
});

describe("boosting an upgrader", () => {
  it("takes the strongest compound the room holds 30 a WORK part of", () => {
    expect(UpgradeBoost.pick(15, { GH: 2000, GH2O: 500 }, 6)).toEqual({ GH2O: 450 });
    expect(UpgradeBoost.pick(15, { GH: 2000, GH2O: 449 }, 6)).toEqual({ GH: 450 });
    expect(UpgradeBoost.pick(15, { GH: 100 }, 6)).toBeUndefined();
  });
  it("uses the catalysed compound only at level 8", () => {
    expect(UpgradeBoost.pick(15, { XGH2O: 5000, GH: 2000 }, 7)).toEqual({ GH: 450 });
    expect(UpgradeBoost.pick(15, { XGH2O: 5000, GH: 2000 }, 8)).toEqual({ XGH2O: 450 });
    expect(UpgradeBoost.pick(15, { XGH2O: 5000 }, 7)).toBeUndefined();
  });
  it("leaves what other creeps wait for, and what is to be kept", () => {
    expect(UpgradeBoost.pick(15, { GH: 800 }, 6, 0, { GH: 450 })).toBeUndefined();
    expect(UpgradeBoost.pick(15, { GH: 800 }, 6, 400)).toBeUndefined();
    expect(UpgradeBoost.pick(15, { GH: 850 }, 6, 400)).toEqual({ GH: 450 });
  });
});

describe("upgrading at the last controller level", () => {
  it("keeps one standard upgrader and no excess upgraders, however much energy lies unused", () => {
    const crew = UpgradePlan.crew(900000, 12900, 15, 8, R, true, 15);
    expect(crew).toMatchObject({ budget: 15, standard: 1 });
    expect(crew.excess.count).toBe(0);
  });
  it("makes no upgrader at the last level while the room is under its reserve", () => {
    expect(UpgradePlan.crew(R - 1, 12900, 15, 8, R, true, 15).standard).toBe(0);
    expect(UpgradePlan.crew(R, 12900, 15, 8, R, true, 15).standard).toBe(1);
    // Below the last level one standard upgrader always works.
    expect(UpgradePlan.crew(0, 12900, 15, 8, R, false, 15).standard).toBe(1);
  });
  it("is not capped below the last level", () => {
    expect(UpgradePlan.crew(900000, 5600, 15, 8, R, false).standard).toBeGreaterThan(1);
  });
});

describe("the upgrading budget", () => {
  it("is one standard upgrader while unused energy is within the reserve", () => {
    const crew = UpgradePlan.crew(R, 550, 4, 8);
    expect(crew).toMatchObject({ budget: 4, standard: 1 });
    expect(crew.excess.count).toBe(0);
  });

  it("goes to standard upgraders first, up to the standing spots", () => {
    // 11 energy per tick of unused energy on top of the first upgrader.
    const crew = UpgradePlan.crew(R + 11 * T, 550, 4, 8);
    expect(crew.budget).toBe(15);
    expect(crew.standard).toBe(4);
    expect(crew.excess.count).toBe(0);
  });

  it("with storage orders a further standard upgrader only for a whole one's worth, spread over the longer time", () => {
    const S = Tuning.STORAGE_SPEND_TICKS;
    // Seen live: 12 WORK on each, 500 over the reserve. Rounded up that was a second upgrader.
    const little = UpgradePlan.crew(3000, 1300, 12, 6, 2500, false, 15, S, true);
    expect(little.standard).toBe(1);
    expect(little.excess.count).toBe(0);
    // Seen live later: 12,200 in storage against a reserve of 5,400 ordered a second one
    // when the surplus was spread over 500 ticks, and storage ran to 0.
    expect(UpgradePlan.crew(12200, 1300, 12, 6, 5400, false, 15, S, true).standard).toBe(1);
    expect(S).toBe(1500);
    expect(UpgradePlan.crew(2500 + 11 * S, 1300, 12, 6, 2500, false, 15, S, true).standard).toBe(1);
    expect(UpgradePlan.crew(2500 + 12 * S, 1300, 12, 6, 2500, false, 15, S, true).standard).toBe(2);
    // Under the reserve: the one standing upgrader, nothing more.
    const none = UpgradePlan.crew(0, 1300, 12, 6, 2500, false, 15, S, true);
    expect(none.standard).toBe(1);
    expect(none.excess.count).toBe(0);
  });

  it("gives what the spots cannot hold to excess upgraders", () => {
    const crew = UpgradePlan.crew(R + 11 * T, 550, 4, 2);
    expect(crew.standard).toBe(2);
    // 15 parts wanted, 8 on standard upgraders, 7 left: at 550 capacity
    // the balanced body holds 2 WORK, so 4 creeps.
    expect(crew.excess).toEqual({ count: 4, works: 2, energy: 400 });
  });

  it("makes fewer, bigger excess upgraders when the spawn can", () => {
    expect(UpgradePlan.excess(7, 1300)).toEqual({ count: 2, works: 4, energy: 800 });
  });

  it("makes an excess body no bigger than its share needs", () => {
    const plan = UpgradePlan.excess(2, 1300);
    expect(plan).toEqual({ count: 1, works: 2, energy: 400 });
    const wish = { key: "upgrader:excess", role: "excessUpgrader", kind: "worker", want: 1, max: plan.energy, priority: 30, by: "t", reason: "", tick: 0 } as SpawnRequest;
    const decision = SpawnChoice.pick([wish], {}, 1300, 1300, 0);
    expect(decision.action).toBe("spawn");
    const body = decision.action === "spawn" ? decision.body : [];
    expect(body.filter((p) => p === "work").length).toBe(2);
  });

  it("never asks for more excess upgraders than allowed", () => {
    // A spawn too small for full-size ones gets more, small ones.
    expect(UpgradePlan.crew(1000000, 300, 2, 1).excess.count).toBe(Tuning.EXCESS_UPGRADERS_SMALL_MAX);
    expect(UpgradePlan.crew(1000000, 1300, 2, 1).excess.count).toBe(Tuning.EXCESS_UPGRADERS_MAX);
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

describe("the reserve kept once storage stands", () => {
  it("spends nothing extra on upgrading until the reserve is full", () => {
    expect(UpgradePlan.crew(10000, 800, 7, 5, 10500).budget).toBe(7);
    expect(UpgradePlan.crew(13500, 800, 7, 5, 10500).budget).toBe(7 + Math.ceil(3000 / Tuning.EXCESS_SPEND_TICKS));
  });
});

describe("handing a boost back", () => {
  it("sets out when the life left just covers the walk to the labs", () => {
    expect(UpgradeBoost.giveBack(15, 1000, 12, 40)).toBe(false);
    expect(UpgradeBoost.giveBack(15, 64, 12, 40)).toBe(true);
    expect(UpgradeBoost.giveBack(15, 65, 12, 40)).toBe(false);
    // Nothing boosted: nothing to hand back.
    expect(UpgradeBoost.giveBack(0, 10, 12, 40)).toBe(false);
  });
});

describe("how many upgraders a pair of links can feed", () => {
  it("is what the link delivers each tick over one upgrader's WORK parts, at least one", () => {
    // 776 arrive once every 21 + 2 ticks: 33 a tick, two upgraders of 15.
    expect(UpgradePlan.linkFed(21, 15, 2)).toBe(2);
    // Close by, the link sends often.
    expect(UpgradePlan.linkFed(8, 15, 2)).toBe(5);
    // Far away, still one.
    expect(UpgradePlan.linkFed(60, 15, 2)).toBe(1);
    // Small upgraders early on: more of them.
    expect(UpgradePlan.linkFed(21, 5, 2)).toBe(7);
  });
});

