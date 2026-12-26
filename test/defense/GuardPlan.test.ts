import { describe, expect, it } from "vitest";
import { Sim } from "../helpers/sim";
import { Bodies } from "../../src/creeps/Bodies";
import { GuardPlan } from "../../src/defense/GuardPlan";

new Sim("W1N1");
const guard = Bodies.build("guard", 1300);

describe("the guard's body", () => {
  it("is mostly close combat with some ranged attack, one MOVE per other part", () => {
    expect(guard.filter((p) => p === "attack").length).toBe(6);
    expect(guard.filter((p) => p === "ranged_attack").length).toBe(2);
    expect(guard.filter((p) => p === "move").length).toBe(8);
    expect(Bodies.build("guard", 300)).toEqual(["attack", "attack", "move", "move"]);
    expect(Bodies.build("guard", 100)).toEqual([]);
  });
});

describe("how many guards a group of Invaders takes", () => {
  it("sends one against a single small Invader", () => {
    expect(GuardPlan.needed({ n: 1, attack: 0, ranged: 3, heal: 0, hits: 1000 }, guard)).toBe(1);
    expect(GuardPlan.needed({ n: 1, attack: 2, ranged: 1, heal: 0, hits: 1000 }, guard)).toBe(1);
  });
  it("sends two when one would be worn down", () => {
    expect(GuardPlan.needed({ n: 2, attack: 2, ranged: 3, heal: 5, hits: 2000 }, guard)).toBe(2);
  });
  it("sends none against a group that out-heals or out-lasts them", () => {
    expect(GuardPlan.needed({ n: 2, attack: 0, ranged: 0, heal: 40, hits: 5000 }, guard)).toBe(0);
    expect(GuardPlan.needed({ n: 5, attack: 30, ranged: 30, heal: 0, hits: 25000 }, guard)).toBe(0);
    expect(GuardPlan.needed({ n: 1, attack: 1, ranged: 0, heal: 0, hits: 100 }, [])).toBe(0);
  });
  it("goes for healers first, then the nearest", () => {
    const pick = GuardPlan.pick([
      { id: "near", heal: 0, range: 2 },
      { id: "healer", heal: 5, range: 6 },
      { id: "far", heal: 0, range: 9 },
    ]);
    expect(pick?.id).toBe("healer");
    expect(GuardPlan.pick([{ id: "b", heal: 0, range: 5 }, { id: "a", heal: 0, range: 2 }])?.id).toBe("a");
    expect(GuardPlan.pick([])).toBeUndefined();
  });
});

describe("a young colony that cannot defend itself", () => {
  it("is one with no tower and a spawn too small for a real fighter", () => {
    expect(GuardPlan.helpless(0, 300)).toBe(true);
    expect(GuardPlan.helpless(0, 500)).toBe(true);
    expect(GuardPlan.helpless(0, 550)).toBe(false);
    expect(GuardPlan.helpless(1, 300)).toBe(false);
  });

  it("gets guards sized for the Invader seen there, boosts counted", () => {
    const part = (type: BodyPartConstant, boost?: string) => ({ type, hits: 100, boost });
    // The one seen live: 1 ATTACK, 1 RANGED_ATTACK, 1 WORK, 2 TOUGH, 5 MOVE, boosted.
    const invader = { hits: 1000, body: [part("tough", "GO"), part("tough", "GO"), part("attack", "UH"), part("ranged_attack", "KO"), part("work", "ZH"), ...Array.from({ length: 5 }, () => part("move"))] };
    const group = GuardPlan.group([invader, { hits: 100, body: [part("move")] }]);
    expect(group).toEqual({ n: 1, attack: 2, ranged: 2, heal: 0, hits: 1429 });
    // A level 3 parent's guard (800 energy) can take it.
    const want = GuardPlan.needed(group, Bodies.build("guard", 800));
    expect(want).toBeGreaterThan(0);
    expect(want).toBeLessThanOrEqual(2);
    // A 300-energy defender cannot, however many come one by one.
    expect(GuardPlan.needed(group, Bodies.build("guard", 300), 1)).toBe(0);
  });
});
