import { describe, expect, it } from "vitest";
import { Priority, ProcessRecord } from "../../src/kernel/ProcessRecord";
import { Profiler } from "../../src/kernel/Profiler";
import { Scheduler } from "../../src/kernel/Scheduler";

let nextPid = 1;
function rec(priority: Priority, lastRun: number, sleepUntil = 0): ProcessRecord {
  return { pid: nextPid++, type: "t", parent: null, priority, label: `${priority}${nextPid}`, state: {}, sleepUntil, lastRun, crashes: 0, skipped: 0 };
}

describe("Scheduler.order", () => {
  it("runs critical first, then whoever waited longest inside a tier", () => {
    const low = rec("low", 990);
    const normalRecent = rec("normal", 999);
    const normalOld = rec("normal", 980);
    const critical = rec("critical", 999);
    const high = rec("high", 999);
    const order = Scheduler.order([low, normalRecent, normalOld, critical, high], 1000);
    expect(order).toEqual([critical, high, normalOld, normalRecent, low]);
  });

  it("leaves out sleeping processes and includes one waking this tick", () => {
    const asleep = rec("normal", 990, 1005);
    const waking = rec("normal", 990, 1000);
    expect(Scheduler.order([asleep, waking], 1000)).toEqual([waking]);
  });
});

describe("Scheduler.effectiveTier", () => {
  it("promotes a starved process one tier after 50 ticks, not before", () => {
    expect(Scheduler.effectiveTier(rec("low", 950), 1000)).toBe("low");
    expect(Scheduler.effectiveTier(rec("low", 949), 1000)).toBe("normal");
    expect(Scheduler.effectiveTier(rec("normal", 949), 1000)).toBe("high");
  });

  it("never promotes anything to critical", () => {
    expect(Scheduler.effectiveTier(rec("high", 0), 1000)).toBe("high");
  });

  it("does not count time spent asleep as waiting", () => {
    expect(Scheduler.effectiveTier(rec("low", 100, 990), 1000)).toBe("low");
  });
});

describe("Scheduler.thresholds", () => {
  it("uses 55 / 75 / 95 percent with a normal bucket", () => {
    expect(Scheduler.thresholds(5000)).toMatchObject({ low: 0.55, normal: 0.75, high: 0.95 });
  });

  it("is stricter when the bucket is nearly empty", () => {
    const t = Scheduler.thresholds(500);
    expect(t.low).toBeCloseTo(0.385);
    expect(t.normal).toBeCloseTo(0.525);
    expect(t.high).toBeCloseTo(0.665);
  });

  it("is more generous when the bucket is full, never past the high mark", () => {
    const t = Scheduler.thresholds(10000);
    expect(t.low).toBeCloseTo(0.7);
    expect(t.normal).toBeCloseTo(0.9);
    expect(t.high).toBe(0.95);
  });
});

describe("Scheduler.shouldRun", () => {
  it("always runs critical work, even far over the limit", () => {
    expect(Scheduler.shouldRun("critical", 2.0, 0.5, 0)).toBe(true);
  });

  it("sheds low first, then normal, then high", () => {
    expect(Scheduler.shouldRun("low", 0.6, 0, 5000)).toBe(false);
    expect(Scheduler.shouldRun("normal", 0.6, 0, 5000)).toBe(true);
    expect(Scheduler.shouldRun("normal", 0.8, 0, 5000)).toBe(false);
    expect(Scheduler.shouldRun("high", 0.8, 0, 5000)).toBe(true);
    expect(Scheduler.shouldRun("high", 0.96, 0, 5000)).toBe(false);
  });

  it("skips a process whose expected cost would cross the line", () => {
    expect(Scheduler.shouldRun("normal", 0.7, 0.04, 5000)).toBe(true);
    expect(Scheduler.shouldRun("normal", 0.7, 0.06, 5000)).toBe(false);
  });
});

describe("Profiler", () => {
  it("starts at the first sample and then moves 30 percent toward each new one", () => {
    const p = new Profiler();
    expect(p.average(1)).toBe(0);
    p.record(1, 10);
    expect(p.average(1)).toBe(10);
    p.record(1, 20);
    expect(p.average(1)).toBeCloseTo(13);
    expect(p.last(1)).toBe(20);
    p.forget(1);
    expect(p.average(1)).toBe(0);
  });
});
