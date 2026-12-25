import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { PowerBankPlan } from "../../src/power/PowerBankPlan";

const crew = PowerBankPlan.crew(12900)!;
const bank = (p: number, left = 5000, extra: object = {}) => ({ room: "W30S22", rooms: 1, note: { x: 20, y: 20, p, until: 1000 + left, h: 2000000, s: 8, ...extra } });

describe("the crew for a power bank", () => {
  it("gives the attacker only the ATTACK its healer can heal away", () => {
    const attacker = Bodies.build("bankAttacker", 12900);
    const healer = Bodies.build("bankHealer", 12900);
    expect(attacker.filter((p) => p === "attack").length).toBe(20);
    expect(attacker.filter((p) => p === "move").length).toBe(20);
    expect(healer.filter((p) => p === "heal").length).toBe(25);
    expect(healer.length).toBe(50);
    // The bank returns half of 20 x 30; the healer mends 25 x 12.
    expect(crew.heal * 12).toBeGreaterThanOrEqual(crew.attack * 30 * 0.5);
    expect(crew.pairCost).toBe(20 * 130 + 25 * 300);
    expect(crew.carry).toBe(1250);
  });
  it("keeps that balance at every spawn size, and makes nothing too small", () => {
    for (const energy of [1300, 1800, 2300, 5600, 12900]) {
      const c = PowerBankPlan.crew(energy)!;
      expect(c.heal * 12, `at ${energy}`).toBeGreaterThanOrEqual(c.attack * 30 * 0.5);
      expect(Bodies.cost(Bodies.build("bankAttacker", energy)), `at ${energy}`).toBeLessThanOrEqual(energy);
      expect(Bodies.cost(Bodies.build("bankHealer", energy))).toBeLessThanOrEqual(energy);
    }
    expect(PowerBankPlan.crew(500)).toBeUndefined();
  });
});

describe("whether a power bank is worth breaking", () => {
  it("takes a full bank next door with one pair at a time, three in all", () => {
    const v = PowerBankPlan.judge(bank(5000), crew, 1000);
    expect(v.refusal).toBeUndefined();
    expect(v.pairs).toBe(1);
    expect(v.lives).toBe(3);
    expect(v.haulers).toBe(4);
    expect(v.cost).toBe(3 * crew.pairCost + 4 * 2500);
    expect(v.perPower).toBeLessThan(Tuning.POWER_BANK_MAX_ENERGY_PER_POWER);
  });
  it("leaves a small bank: its power would cost too much each", () => {
    const v = PowerBankPlan.judge(bank(800), crew, 1000);
    expect(v.refusal).toContain("energy each");
  });
  it("sends more pairs at once when the bank has little time left", () => {
    const v = PowerBankPlan.judge(bank(5000, 2500), crew, 1000);
    expect(v.refusal).toBeUndefined();
    expect(v.pairs).toBeGreaterThan(1);
    expect(v.ticks + Tuning.POWER_BANK_DECAY_MARGIN).toBeLessThanOrEqual(2500);
  });
  it("gives up when it cannot be broken before it decays, or has too few free tiles to do so", () => {
    expect(PowerBankPlan.judge(bank(5000, 1200), crew, 1000).refusal).toContain("too soon");
    expect(PowerBankPlan.judge(bank(5000, 2500, { s: 1 }), crew, 1000).refusal).toContain("too soon");
  });
  it("leaves a bank another player is working, a league partner or not, and never starts a fight for it", () => {
    expect(PowerBankPlan.judge(bank(5000, 5000, { by: "Psyche" }), crew, 1000, { league: true }).refusal).toContain("league partner");
    expect(PowerBankPlan.judge(bank(5000, 5000, { by: "Stranger" }), crew, 1000).refusal).toContain("not ours to start");
  });
  it("leaves a bank in a no-go room, an unsafe room, or one another of our rooms has", () => {
    expect(PowerBankPlan.judge(bank(5000), crew, 1000, { nogo: true }).refusal).toContain("no-go");
    expect(PowerBankPlan.judge(bank(5000), crew, 1000, { unsafe: true }).refusal).toContain("armed enemies");
    expect(PowerBankPlan.judge(bank(5000), crew, 1000, { taken: true }).refusal).toContain("another of our rooms");
  });
  it("pays less with other players' strong rooms near the bank, and leaves one near an enemy's room", () => {
    // 3,000 power next door costs about 12.6 each: fine alone, too dear with two rivals near.
    expect(PowerBankPlan.judge(bank(3000), crew, 1000).refusal).toBeUndefined();
    const crowded = PowerBankPlan.judge(bank(3000), crew, 1000, { rivals: 2 });
    expect(crowded.refusal).toContain("2 strong rooms of other players near it");
    expect(PowerBankPlan.judge(bank(5000), crew, 1000, { rivals: 2 }).refusal).toBeUndefined();
    expect(PowerBankPlan.judge(bank(5000), crew, 1000, { enemy: "Raider" }).refusal).toContain("Raider, who has attacked us");
  });
  it("costs more for each power the further away it is, and picks the cheapest", () => {
    const near = { offer: bank(4000), verdict: PowerBankPlan.judge(bank(4000), crew, 1000) };
    const farOffer = { ...bank(4000), room: "W30S25", rooms: 3 };
    const far = { offer: farOffer, verdict: PowerBankPlan.judge(farOffer, crew, 1000) };
    expect(far.verdict.cost).toBeGreaterThanOrEqual(near.verdict.cost);
    expect(PowerBankPlan.best([far, near])).toBe(near);
    const refused = { offer: bank(600), verdict: PowerBankPlan.judge(bank(600), crew, 1000) };
    expect(PowerBankPlan.best([refused])).toBeUndefined();
  });
});

describe("while the bank is being broken", () => {
  it("orders no replacement when the living attackers can finish it", () => {
    expect(PowerBankPlan.pairsWanted(2000000, [], 1, crew)).toBe(1);
    expect(PowerBankPlan.pairsWanted(2000000, [1400], 1, crew)).toBe(1);
    expect(PowerBankPlan.pairsWanted(300000, [900], 1, crew)).toBe(0);
  });
  it("calls the carriers when the time left to break it equals their way there", () => {
    expect(PowerBankPlan.haulersDue(1500000, 600, 1, 4)).toBe(false);
    expect(PowerBankPlan.haulersDue(400000, 600, 1, 4)).toBe(true);
    expect(PowerBankPlan.haulersDue(400000, 0, 1, 4)).toBe(false);
  });
  it("holds the last blows until carriers stand by, unless the bank or the attacker is about to go", () => {
    expect(PowerBankPlan.hold(500000, 600, 0, 5000, 2000, 800)).toBe(false);
    expect(PowerBankPlan.hold(1500, 600, 0, 5000, 2000, 800)).toBe(true);
    expect(PowerBankPlan.hold(1500, 600, 5000, 5000, 2000, 800)).toBe(false);
    expect(PowerBankPlan.hold(1500, 600, 0, 5000, 20, 800)).toBe(false);
    expect(PowerBankPlan.hold(1500, 600, 0, 5000, 2000, 10)).toBe(false);
  });
  it("lets an attacker strike only with its healer in reach and most of its hits", () => {
    expect(PowerBankPlan.strike(4000, 4000, 1)).toBe(true);
    expect(PowerBankPlan.strike(4000, 4000, Infinity)).toBe(false);
    expect(PowerBankPlan.strike(2000, 4000, 1)).toBe(false);
  });
});
