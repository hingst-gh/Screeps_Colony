import { describe, expect, it } from "vitest";
import { Sim } from "../helpers/sim";
import { SquadPlan } from "../../src/combat/SquadPlan";
import { Raider } from "../../src/combat/DefencePlan";

new Sim("W1N1");

// The group seen live in a remote room: four healers of 5 HEAL (one
// boosted to double), one creep with 1 ATTACK, one with 1 RANGED_ATTACK.
const healers: Raider[] = [
  { attack: 0, ranged: 0, work: 0, heal: 5, hits: 1000 },
  { attack: 0, ranged: 0, work: 0, heal: 5, hits: 1000 },
  { attack: 0, ranged: 0, work: 0, heal: 5, hits: 1000 },
  { attack: 0, ranged: 0, work: 0, heal: 10, hits: 1000 },
  { attack: 1, ranged: 0, work: 0, heal: 0, hits: 455 },
  { attack: 0, ranged: 1, work: 0, heal: 0, hits: 455 },
];
// Two close fighters, a ranged one and a healer.
const brawl: Raider[] = [
  { attack: 8, ranged: 0, work: 0, heal: 0, hits: 1600 },
  { attack: 8, ranged: 0, work: 0, heal: 0, hits: 1600 },
  { attack: 0, ranged: 6, work: 0, heal: 0, hits: 1200 },
  { attack: 0, ranged: 0, work: 0, heal: 6, hits: 1200 },
];

const small: Raider[] = [{ attack: 0, ranged: 2, work: 0, heal: 0, hits: 400 }];

describe("the cheapest squad that wins", () => {
  it("beats the healer group for no more than four full guards cost, with damage well above their healing", () => {
    for (const capacity of [800, 1300, 2300]) {
      const c = SquadPlan.choose(healers, capacity);
      expect(c.wins).toBe(true);
      expect(c.cost).toBeLessThanOrEqual(2360);
      // 25 HEAL beside one target mend 300 a tick.
      expect(SquadPlan.damage(c.mix, c.forms)).toBeGreaterThan(300 * 1.3);
      // What it settled on wins against the group as seen.
      expect(SquadPlan.play(healers, c.mix, c.forms, "chase").wins).toBe(true);
      expect(c.cost).toBe(SquadPlan.cost(c.mix, c.forms));
    }
  });

  it("never sends damage that cannot get through their healing", () => {
    expect(SquadPlan.choose(healers, 800, 1).wins).toBe(false);
  });

  it("cuts bodies down: a large room does not send its largest guard against one small Invader", () => {
    const c = SquadPlan.choose(small, 5600);
    expect(c.wins).toBe(true);
    expect(c.size).toBe(1);
    expect(c.cost).toBeLessThan(600); // a full guard there costs 3,540
    expect(c.text).toContain("at full size");
    expect(SquadPlan.play(small, c.mix, c.forms, "chase").wins).toBe(true);
  });

  it("keeps to the kinds it is held to", () => {
    const c = SquadPlan.choose(brawl.map((r) => ({ ...r, attack: 0 })), 800, 6, "chase", ["archer", "medic"]);
    expect(c.wins).toBe(true);
    expect(c.mix.guard + c.mix.defender).toBe(0);
    expect(c.mix.archer).toBeGreaterThan(0);
  });

  it("says so when nothing the room can make wins", () => {
    const army: Raider[] = Array.from({ length: 8 }, () => ({ attack: 0, ranged: 20, work: 0, heal: 10, hits: 5000 }));
    const c = SquadPlan.choose(army, 1300);
    expect(c.wins).toBe(false);
    expect(c.text).toContain("no mix of up to 6");
  });

  it("stays within its budget of model fights", () => {
    for (const capacity of [550, 1300, 5600]) {
      for (const group of [healers, brawl, small]) expect(SquadPlan.choose(group, capacity).tried).toBeLessThanOrEqual(40 + 30 + 16);
    }
  });
});

describe("squad bodies", () => {
  it("puts TOUGH in front, then MOVE, then the weapons", () => {
    const body = SquadPlan.body("guard", { sets: 3, tough: 4 });
    expect(body.slice(0, 4)).toEqual(["tough", "tough", "tough", "tough"]);
    expect(body.filter((p) => p === "attack").length).toBe(9);
    expect(body.filter((p) => p === "ranged_attack").length).toBe(3);
    expect(body.filter((p) => p === "move").length).toBe(16);
    expect(body.slice(4, 20).every((p) => p === "move")).toBe(true);
    expect(body[body.length - 1]).toBe("ranged_attack");
    expect(SquadPlan.price("guard", { sets: 3, tough: 4 })).toBe(3 * 590 + 4 * 60);
  });

  it("cuts a form to what the room can make and a creep can carry", () => {
    expect(SquadPlan.fit("guard", { sets: 50, tough: 24 }, 1300)).toEqual({ sets: 2, tough: 2 });
    expect(SquadPlan.fit("guard", { sets: 50, tough: 24 }, 5600)).toEqual({ sets: 6, tough: 1 });
    expect(SquadPlan.fit("medic", { sets: 2, tough: 0 }, 5600)).toEqual({ sets: 2, tough: 0 });
  });

  it("plays a squad set by hand and names its bodies", () => {
    const forms = { ...SquadPlan.full(2300), guard: { sets: 3, tough: 4 } };
    const c = SquadPlan.given(healers, SquadPlan.mix({ guard: 2, medic: 1 }), forms, "chase", SquadPlan.full(2300));
    expect(c.size).toBe(3);
    expect(c.cost).toBe(2 * (3 * 590 + 240) + 7 * 300);
    expect(c.text).toContain("set by hand: 2 guards (3 sets, 4 TOUGH), 1 healer");
  });
});
