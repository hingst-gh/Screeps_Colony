import { beforeEach, describe, expect, it } from "vitest";
import { CpuAccount } from "../../src/kernel/CpuAccount";

beforeEach(() => {
  CpuAccount.forget();
  (globalThis as unknown as { Game: unknown }).Game = { cpu: { limit: 60, bucket: 9000 } };
});

describe("CpuAccount", () => {
  it("averages per tick, so work done every tenth tick shows a tenth of its cost", () => {
    for (let t = 0; t < 400; t++) {
      CpuAccount.add("room", "W1N1", 2);
      if (t % 10 === 0) CpuAccount.add("room", "empire", 5);
      CpuAccount.add("part", "reading Memory", 0.5);
      CpuAccount.endTick(t % 10 === 0 ? 7.5 : 2.5);
    }
    expect(CpuAccount.of("room", "W1N1")).toBeCloseTo(2, 1);
    expect(CpuAccount.of("room", "empire")).toBeCloseTo(0.5, 0);
    expect(CpuAccount.perTick()).toBeCloseTo(3, 0);
  });

  it("says how many more colonies fit under the limit, once it has something to go by", () => {
    CpuAccount.add("room", "W1N1", 10);
    CpuAccount.endTick(10);
    expect(CpuAccount.roomFor(1)).toBeUndefined();
    for (let t = 0; t < 300; t++) {
      CpuAccount.add("room", "W1N1", 9);
      CpuAccount.add("part", "reading Memory", 1);
      CpuAccount.endTick(10);
    }
    // 60 CPU, a fifth kept free: 48. One colony costs 9 on top of 1 for Memory: (48 - 10) / 9.
    expect(CpuAccount.roomFor(1)).toBe(4);
    const text = CpuAccount.describe(1);
    expect(text).toContain("W1N1: 9.0");
    expect(text).toContain("about 4 more colonies like this one");
  });

  it("lists creeps by kind with the cost of each", () => {
    for (let t = 0; t < 200; t++) {
      for (let i = 0; i < 4; i++) CpuAccount.head("hauler");
      CpuAccount.add("role", "hauler", 0.8);
      CpuAccount.endTick(1);
    }
    expect(CpuAccount.describe(1)).toContain("hauler: 0.80 for 4, 0.200 each");
  });

  it("shows what each kind of process costs, and the timed steps inside one", () => {
    let used = 0;
    const game = (globalThis as unknown as { Game: { cpu: { getUsed?: () => number } } }).Game;
    game.cpu.getUsed = () => used;
    const lap = CpuAccount.laps("outposts");
    used = 1.5;
    lap("judging candidates");
    used = 1.75;
    lap("directing creeps");
    CpuAccount.add("type", "outposts", 1.75);
    CpuAccount.add("type", "towers", 0.01);
    CpuAccount.endTick(2);
    const text = CpuAccount.describe(1);
    expect(text).toContain("outposts: 1.75");
    expect(text).not.toContain("towers");
    expect(text).toContain("outposts: judging candidates: 1.50");
    expect(text).toContain("outposts: directing creeps: 0.25");
  });
});
