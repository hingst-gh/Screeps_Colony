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

describe("the cheapest squad that wins", () => {
  it("beats the healer group with four small guards at 800 capacity, or two large ones at 1,300", () => {
    const small = SquadPlan.choose(healers, 800);
    expect(small.wins).toBe(true);
    expect(small.mix).toEqual({ guard: 4, archer: 0, medic: 0 });
    expect(small.cost).toBe(2360);
    const large = SquadPlan.choose(healers, 1300);
    expect(large.mix).toEqual({ guard: 2, archer: 0, medic: 0 });
  });

  it("never sends damage that cannot get through their healing", () => {
    // 25 HEAL beside one target mend 300 a tick; three small guards do 300.
    expect(SquadPlan.choose(healers, 800, 3).wins).toBe(false);
  });

  it("mixes kinds when a mix is cheaper: ranged guards with a healer against a force held to ranged guards and healers", () => {
    const c = SquadPlan.choose(brawl.map((r) => ({ ...r, attack: 0 })), 800, 6, "chase", ["archer", "medic"]);
    expect(c.wins).toBe(true);
    expect(c.mix.guard).toBe(0);
    expect(c.mix.archer).toBeGreaterThan(0);
  });

  it("takes the cheaper of two winning squads, not the smaller", () => {
    const c = SquadPlan.choose(brawl, 1300);
    expect(c.wins).toBe(true);
    for (const other of SquadPlan.candidates(1300, 6)) {
      if (other.cost >= c.cost) break;
      // Everything cheaper was either not worth playing or lost.
      expect(SquadPlan.play(brawl, other.mix, 1300, "chase").wins && SquadPlan.cost(other.mix, 1300) < c.cost && other.mix.guard * 200 + other.mix.archer * 60 > 6 * 12 * 1.1).toBe(false);
    }
  });

  it("says so when nothing the room can make wins", () => {
    const army: Raider[] = Array.from({ length: 8 }, () => ({ attack: 0, ranged: 20, work: 0, heal: 10, hits: 5000 }));
    const c = SquadPlan.choose(army, 1300);
    expect(c.wins).toBe(false);
    expect(c.text).toContain("no mix of up to 6");
  });

  it("plays a mix set by hand and says what to expect", () => {
    const c = SquadPlan.given(healers, { guard: 2, archer: 1, medic: 1 }, 1300);
    expect(c.size).toBe(4);
    expect(c.text).toContain("set by hand: 2 guards, 1 ranged guard, 1 healer");
  });
});
