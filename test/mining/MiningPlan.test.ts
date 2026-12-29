import { describe, expect, it } from "vitest";
import { Lifecycle } from "../../src/creeps/Lifecycle";
import { MiningPlan } from "../../src/mining/MiningPlan";

const base = { spots: 3, stage: 2, works: [] as number[], bestWork: 5 };

describe("MiningPlan", () => {
  it("aims above break-even", () => {
    expect(MiningPlan.targetWork()).toBe(6);
  });
  it("wants one miner per source from stage 2", () => {
    expect(MiningPlan.decide(base).want).toBe(1);
    expect(MiningPlan.decide({ ...base, works: [5] }).want).toBe(1);
    expect(MiningPlan.decide({ ...base, works: [6], bestWork: 6 }).want).toBe(1);
  });
  it("puts a second small miner beside the first while one cannot dig what the source refills", () => {
    expect(MiningPlan.decide({ ...base, spots: 8, works: [2], bestWork: 2 }).want).toBe(2);
    // Never a third, and never more than there are tiles.
    expect(MiningPlan.decide({ ...base, spots: 8, works: [2, 2], bestWork: 2 }).want).toBe(2);
    expect(MiningPlan.decide({ ...base, spots: 1, works: [2], bestWork: 2 }).want).toBe(1);
    // One miner that digs it all stays alone.
    expect(MiningPlan.decide({ ...base, spots: 8, works: [6], bestWork: 6 }).want).toBe(1);
  });
  it("orders a successor when the room can build and pay for a bigger miner", () => {
    expect(MiningPlan.decide({ ...base, works: [2], bestWork: 5 }).want).toBe(2);
    expect(MiningPlan.decide({ ...base, works: [5], bestWork: 6 }).want).toBe(2);
    // While the two overlap, no third is ordered.
    expect(MiningPlan.decide({ ...base, works: [2, 5], bestWork: 5 }).want).toBe(2);
  });
  it("mines every source from stage 1 on, roomy or cramped", () => {
    expect(MiningPlan.decide({ ...base, stage: 1, spots: 5, bestWork: 2 }).want).toBe(1);
    expect(MiningPlan.decide({ ...base, stage: 1, spots: 1, bestWork: 2 }).want).toBe(1);
    expect(MiningPlan.decide({ ...base, stage: 1, spots: 2, works: [2], bestWork: 2 }).want).toBe(2);
  });
});

describe("Lifecycle.lead", () => {
  it("adds build time, the walk at the creep's own speed, and a margin", () => {
    // 6 parts take 18 ticks; 5 WORK on 1 MOVE walk a tile in 5 ticks.
    expect(Lifecycle.lead(["work", "work", "work", "work", "work", "move"], 10)).toBe(18 + 50 + 15);
    // An empty hauler walks a tile a tick.
    expect(Lifecycle.lead(["carry", "carry", "move"], 20)).toBe(9 + 20 + 15);
  });

  it("counts a source as fed by its link only with a receiving link and a miner that carries", () => {
    // The link was just finished; the old miner has no CARRY.
    expect(MiningPlan.linkFed(true, true, [0])).toBe(false);
    // Nobody at the source for the moment.
    expect(MiningPlan.linkFed(true, true, [])).toBe(false);
    // No link beside storage yet: nothing can be sent.
    expect(MiningPlan.linkFed(true, false, [2])).toBe(false);
    expect(MiningPlan.linkFed(false, true, [2])).toBe(false);
    // The new miner has arrived beside the old one.
    expect(MiningPlan.linkFed(true, true, [0, 2])).toBe(true);
  });
});

// Seen live in W26S23: three remote miners aged together, one spawn
// made them one after the other and each source stood idle.
describe("Lifecycle.queue", () => {
  it("orders replacements sooner when they fall due together at one spawn", () => {
    const miner = { lead: 90, parts: 10 };
    // Due in 10, 40 and 70 ticks; each takes 30 ticks to make: no waiting.
    expect(Lifecycle.queue([{ ...miner, ttl: 100 }, { ...miner, ttl: 130 }, { ...miner, ttl: 160 }], 0, 1, 150)).toEqual([0, 0, 0]);
    // All due in 10 ticks: the second waits 30, the third 60.
    expect(Lifecycle.queue([{ ...miner, ttl: 100 }, { ...miner, ttl: 100 }, { ...miner, ttl: 100 }], 0, 1, 150)).toEqual([0, 30, 60]);
    // The spawn is held for 75 ticks by what it is making: all three move up.
    expect(Lifecycle.queue([{ ...miner, ttl: 100 }, { ...miner, ttl: 130 }, { ...miner, ttl: 160 }], 75, 1, 150)).toEqual([65, 65, 65]);
    // Two spawns share the work: half the wait. Never more than the cap.
    expect(Lifecycle.queue([{ ...miner, ttl: 100 }, { ...miner, ttl: 100 }], 0, 2, 150)).toEqual([0, 15]);
    expect(Lifecycle.queue([{ ...miner, ttl: 100 }], 900, 1, 150)).toEqual([150]);
    // One far from its end is not touched.
    expect(Lifecycle.queue([{ ...miner, ttl: 1400 }, { ...miner, ttl: 100 }], 40, 1, 150)).toEqual([0, 30]);
  });
});
