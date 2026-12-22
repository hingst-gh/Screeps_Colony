import { beforeAll, describe, expect, it } from "vitest";
import { SpawnLedger } from "../../src/colony/SpawnLedger";
import { Tuning } from "../../src/config/Tuning";
import { OutpostPlan } from "../../src/outposts/OutpostPlan";
import { Sim } from "../helpers/sim";

beforeAll(() => {
  new Sim("W24S27"); // sets the game's constants
});

describe("SpawnLedger", () => {
  it("names the job a wish serves, one per remote source", () => {
    expect(SpawnLedger.job("miner:abc", "miner")).toBe("miner");
    expect(SpawnLedger.job("rminer:abc", "remoteMiner")).toBe("remote:abc");
    expect(SpawnLedger.job("rhaul:abc", "remoteHauler")).toBe("remote:abc");
    expect(SpawnLedger.group("remote:abc")).toBe("remote");
    expect(SpawnLedger.group("pioneer")).toBe("upkeep");
    expect(SpawnLedger.group("upgrader")).toBe("growth");
    expect(SpawnLedger.group("defender")).toBe("defense");
  });

  it("books spawn time, cost and what a job brings home", () => {
    const ledger = SpawnLedger.empty(1000);
    SpawnLedger.spawned(ledger, "remote:abc", ["work", "work", "move", "move"]);
    SpawnLedger.spawned(ledger, "remote:abc", ["carry", "carry", "move"]);
    SpawnLedger.delivered(ledger, "remote:abc", 400);
    SpawnLedger.harvested(ledger, 90);
    const totals = SpawnLedger.totals(ledger, 1100);
    expect(totals.ticks).toBe(100);
    expect(totals.home).toBe(90);
    expect(totals.jobs["remote:abc"]).toEqual({ n: 2, t: 21, e: 450, got: 400 });
  });

  it("keeps a fixed number of periods and forgets older figures", () => {
    const ledger = SpawnLedger.empty(0);
    for (let period = 0; period <= Tuning.LEDGER_PERIODS + 1; period++) {
      const now = period * Tuning.LEDGER_PERIOD_TICKS;
      SpawnLedger.roll(ledger, now);
      SpawnLedger.spawned(ledger, "pioneer", ["work", "carry", "move"]);
    }
    expect(ledger.past.length).toBe(Tuning.LEDGER_PERIODS);
    const now = (Tuning.LEDGER_PERIODS + 1) * Tuning.LEDGER_PERIOD_TICKS + 10;
    const totals = SpawnLedger.totals(ledger, now);
    expect(totals.jobs.pioneer.n).toBe(Tuning.LEDGER_PERIODS + 1);
    expect(totals.ticks).toBe(Tuning.LEDGER_PERIODS * Tuning.LEDGER_PERIOD_TICKS + 10);
  });

  it("works out the share of spawn time standing wishes need", () => {
    // Two 4-part pioneers at 300 capacity: 2 x 4 x 3 ticks every 1500.
    const shares = SpawnLedger.planned([{ key: "pioneer", role: "pioneer", kind: "worker", want: 2 }], 300);
    const parts = shares.pioneer * 1500 / 3 / 2;
    expect(Number.isInteger(Math.round(parts * 1000) / 1000)).toBe(true);
    expect(shares.pioneer).toBeGreaterThan(0);
    expect(shares.pioneer).toBeLessThan(0.05);
    expect(SpawnLedger.byGroup({ pioneer: 0.1, "remote:a": 0.2, builder: 0.05 })).toEqual({ upkeep: 0.1, growth: 0.05, remote: 0.2, defense: 0 });
  });
});

describe("OutpostPlan.staffing with a busy spawn", () => {
  const crew = (id: string, share: number) => ({ id, wanted: 3, miners: 0, haulers: 0, minerCost: 300, haulerCost: 150, share });

  it("does not crew a source the spawn has no time for, nearest first", () => {
    const result = OutpostPlan.staffing([crew("a", 0.2), crew("b", 0.2)], undefined, 0.3);
    expect(result[0].wait).toBeUndefined();
    expect(result[1].wait).toContain("no time left");
  });

  it("crews nothing when upkeep already fills the plan", () => {
    expect(OutpostPlan.staffing([crew("a", 0.05)], undefined, -0.1)[0].wait).toContain("no time left");
  });
});
