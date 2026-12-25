import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim } from "../helpers/sim";

function newKernel(): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return kernel;
}

function run(sim: Sim, kernel: Kernel, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks; i++) {
    kernel.tick();
    expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
    each?.();
    sim.step();
  }
}

describe("a room that loses its only spawn", () => {
  it("puts every creep that can build onto the new spawn, feeds no upgrading, and tells the owner", () => {
    const sim = new Sim("W24S27", {});
    sim.fatigue = true;
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(10, 20);
    sim.addSource(35, 40);
    const kernel = newKernel();
    run(sim, kernel, 6000);
    expect(Memory.colonies!.W24S27.stage).toBe(2);
    expect(sim.creeps.filter((c) => c.memory.role === "upgrader").length).toBeGreaterThanOrEqual(2);

    // The spawn is destroyed. The builders happen to be old; the miners,
    // haulers and upgraders have most of their lives left.
    sim.structures = sim.structures.filter((s) => s.structureType !== "spawn");
    for (const creep of sim.creeps) creep.ticksToLive = creep.memory.role === "builder" ? 60 : 1300;
    const upgradedBefore = sim.upgraded;

    let rebuilt = 0;
    let upgradedMeanwhile = 0;
    run(sim, kernel, 1250, () => {
      if (rebuilt) return;
      if (sim.structures.some((s) => s.structureType === "spawn")) rebuilt = sim.time;
      else upgradedMeanwhile = sim.upgraded - upgradedBefore;
    });
    expect(rebuilt, "the spawn was not rebuilt before the last creeps died").toBeGreaterThan(0);
    // The owner hears of it once.
    expect(sim.notifications.filter((n) => n.includes("lost its spawn")).length).toBe(1);
    // Energy went into the spawn, not the controller: a few loads at most
    // were already aboard when it fell.
    expect(upgradedMeanwhile).toBeLessThan(500);
    // And the colony lives on.
    run(sim, kernel, 600);
    expect(sim.creeps.filter((c) => c.my).length).toBeGreaterThanOrEqual(3);
  }, 120000);
});
