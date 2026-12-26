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

describe("whether a room is worth fighting for", () => {
  // The group seen live in a remote room: four healers of 5 HEAL (one
  // boosted, so 25 counted), one creep with 1 ATTACK, one with 1
  // RANGED_ATTACK, 4,910 hits together.
  const group = { n: 6, attack: 1, ranged: 1, heal: 25, hits: 4910 };
  const body: BodyPartConstant[] = ["attack", "attack", "attack", "ranged_attack", "move", "move", "move", "move"];
  const cost = 590;

  it("sends the larger squad that wins when the room brings in more than it costs", () => {
    expect(GuardPlan.needed(group, body)).toBe(0);
    // A reserved source: 10 energy a tick, with 1,400 ticks of Invaders left.
    const reply = GuardPlan.answer(group, body, cost, 10, 1400, 24);
    expect(reply.want).toBe(4);
    expect(reply.cost).toBe(4 * cost);
    expect(reply.gain).toBeGreaterThan(reply.cost);
  });

  it("stays away when the Invaders are nearly gone, and says what it would have cost", () => {
    const reply = GuardPlan.answer(group, body, cost, 10, 300, 24);
    expect(reply.want).toBe(0);
    expect(reply.why).toContain("would win but cost 2360 energy");
  });

  it("stays away from a force no squad beats", () => {
    const reply = GuardPlan.answer({ ...group, heal: 200 }, body, cost, 10, 1400, 24);
    expect(reply.want).toBe(0);
    expect(reply.why).toContain("Too strong for");
  });

  it("sends a few guards against a small group without the sum, as before", () => {
    const reply = GuardPlan.answer({ n: 1, attack: 2, ranged: 0, heal: 0, hits: 800 }, body, cost, 0, 0, 24);
    expect(reply.want).toBeGreaterThan(0);
    expect(reply.want).toBeLessThanOrEqual(2);
  });
});
