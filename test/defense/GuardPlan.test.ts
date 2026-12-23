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
