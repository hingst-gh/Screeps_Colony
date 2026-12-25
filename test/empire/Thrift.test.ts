import { beforeEach, describe, expect, it } from "vitest";
import { Thrift } from "../../src/kernel/Thrift";
import { OutpostPlan } from "../../src/outposts/OutpostPlan";
import { EmpireRun } from "../helpers/empire";

describe("Thrift: what is given up while CPU is short", () => {
  it("adds a level only while the bucket is low and still falling", () => {
    expect(Thrift.next(0, 9000, 9500, 5000)).toBe(0); // falling, but plenty left
    expect(Thrift.next(0, 3900, 4200, 5000)).toBe(1);
    expect(Thrift.next(1, 3500, 3900, 100)).toBe(1); // a step needs time to show
    expect(Thrift.next(1, 3000, 3500, 500)).toBe(2);
    expect(Thrift.next(1, 1400, 1900, 100)).toBe(2); // nearly empty: at once
    expect(Thrift.next(Thrift.MAX, 100, 200, 5000)).toBe(Thrift.MAX);
  });

  it("gives nothing up for a low bucket that is filling again, as after a pixel", () => {
    expect(Thrift.next(0, 40, 0, 5000)).toBe(0);
    expect(Thrift.next(0, 3000, 2600, 5000)).toBe(0);
    expect(Thrift.next(2, 3000, 2600, 5000)).toBe(2);
  });

  it("takes a level off slowly once the bucket is well filled", () => {
    expect(Thrift.next(2, 7200, 7000, 400)).toBe(2);
    expect(Thrift.next(2, 7200, 7000, 1000)).toBe(1);
    expect(Thrift.next(2, 7200, 7400, 1000)).toBe(2); // falling again
    expect(Thrift.next(2, 6000, 5500, 1000)).toBe(2); // not yet enough
  });

  describe("in the bot", () => {
    let run: EmpireRun;
    const cpu = (): { bucket: number } => (globalThis as unknown as { Game: { cpu: { bucket: number } } }).Game.cpu;
    beforeEach(() => {
      run = new EmpireRun("W21S27");
    });

    it("reads the bucket every 100 ticks and keeps the level in Memory", () => {
      expect(Thrift.level()).toBe(0);
      expect(Thrift.remotes(3)).toBe(3);
      expect(Thrift.refusal()).toBeUndefined();
      cpu().bucket = 3000;
      expect(Thrift.level()).toBe(0); // looked a moment ago
      run.sim.time += 100;
      expect(Thrift.level()).toBe(1);
      expect(Thrift.remotes(3)).toBe(2);
      expect(Thrift.remotes(0)).toBe(0);
      expect(Thrift.refusal()).toContain("short of CPU");
      expect(Memory.thrift?.level).toBe(1);
      expect(Thrift.describe()).toContain("Thrift level 1");
      expect(run.sim.logs.join("\n")).toContain("thrift level 1");
    });

    it("does not take the drop from making a pixel for a shortage", () => {
      cpu().bucket = 10000;
      expect(Thrift.level()).toBe(0);
      // A pixel is made: 10,000 leave the bucket at once.
      run.sim.time += 60;
      Memory.pixels = { made: 1, last: Game.time };
      cpu().bucket = 0;
      run.sim.time += 40;
      cpu().bucket = 600;
      expect(Thrift.level()).toBe(0);
      // The bucket refills and wobbles by a few points: still nothing.
      run.sim.time += 100;
      cpu().bucket = 580;
      expect(Thrift.level()).toBe(0);
      // A real drain soon after a pixel still counts.
      run.sim.time += 100;
      cpu().bucket = 200;
      expect(Thrift.level()).toBe(1);
      // And long after a pixel any fall under the mark counts again.
      Memory.thrift = { level: 0, at: Game.time, seen: Game.time, bucket: 3000 };
      run.sim.time += 2000;
      cpu().bucket = 2950;
      expect(Thrift.level()).toBe(1);
    });

    it("a colony works fewer remote sources, and takes them up again", () => {
      run.colony("W21S27", 6);
      for (const o of ["W20S27", "W21S26", "W22S27", "W21S28"]) run.outland(o);
      run.run(700);
      const worked = (): number => Memory.colonies!.W21S27.outposts?.sources.length ?? 0;
      const full = worked();
      expect(full).toBeGreaterThan(1);
      expect(Memory.colonies!.W21S27.outposts?.wanted).toBe(OutpostPlan.wanted(Memory.colonies!.W21S27.stage, 2));
      Memory.thrift = { level: 2, at: run.sim.time, seen: run.sim.time, bucket: 8000 };
      run.run(60);
      expect(worked()).toBe(Math.max(0, full - 2));
      // The bucket (8,000 here) is fine: after a while the levels come off.
      run.run(2200);
      expect(Memory.thrift?.level).toBe(0);
      expect(worked()).toBe(full);
    }, 120000);
  });
});

describe("the bot with several colonies", () => {
  it("runs three colonies without a crash, and does not walk the whole creep list for each of them", () => {
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 8);
    for (const o of ["W20S27", "W21S26", "W22S27", "W21S28"]) run.outland(o);
    run.colony("W23S27", 6);
    for (const o of ["W23S26", "W24S27", "W23S28"]) run.outland(o);
    run.colony("W21S29", 4);
    for (const o of ["W20S29", "W22S29", "W21S30"]) run.outland(o);
    run.run(500);
    const g = (globalThis as unknown as { Game: object }).Game;
    const plain = Object.getOwnPropertyDescriptor(g, "creeps")!;
    let reads = 0;
    Object.defineProperty(g, "creeps", { configurable: true, get() { reads++; return plain.get!.call(g); } });
    const r = run.run(100);
    expect(r.colonies).toBe(3);
    expect(r.creeps).toBeGreaterThan(20);
    // Before the creeps were sorted by colony once a tick this was about
    // 32 for each colony.
    expect(reads / 100).toBeLessThan(5 * r.colonies);
    // Memory for each colony: about 19,000 characters before the remote
    // verdict texts left it.
    expect(r.memory / r.colonies).toBeLessThan(18000);
  }, 120000);
});
