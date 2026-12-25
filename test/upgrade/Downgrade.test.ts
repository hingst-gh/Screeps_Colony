import { describe, expect, it } from "vitest";
import { BuildOrder } from "../../src/build/BuildOrder";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { SiegePlan } from "../../src/defense/SiegePlan";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Downgrade } from "../../src/upgrade/Downgrade";
import { Sim } from "../helpers/sim";

describe("the controller's downgrade timer and safe mode", () => {
  it("knows the line under which the game refuses safe mode at each level", () => {
    // Half the full timer minus 5,000 (engine: StructureController.activateSafeMode).
    expect(Downgrade.safeModeFloor(2)).toBe(0);
    expect(Downgrade.safeModeFloor(3)).toBe(5000);
    expect(Downgrade.safeModeFloor(4)).toBe(15000);
    expect(Downgrade.safeModeFloor(8)).toBe(95000);
    // The guard sits above that line, and never under the plain 5,000.
    expect(Downgrade.guardBelow(2)).toBe(5000);
    expect(Downgrade.guardBelow(4)).toBeGreaterThan(15000);
  });

  it("lets nothing hold upgrading back once the timer is under the guard", () => {
    const site = { id: "a", structureType: "extension", progress: 0, progressTotal: 3000 };
    expect(BuildOrder.holding([site], undefined, 16000)).toBe(1);
    expect(BuildOrder.holding([site], undefined, 16000, Downgrade.guardBelow(4))).toBe(0);
    expect(SiegePlan.holdUpgrading({ siege: 200 }, undefined, 16000, 100)).toBeDefined();
    expect(SiegePlan.holdUpgrading({ siege: 200 }, undefined, 16000, 100, Downgrade.guardBelow(4))).toBeUndefined();
  });

  it("a level 4 room that builds for thousands of ticks keeps safe mode within reach", async () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 30, 25, 300);
    sim.addSource(20, 20);
    sim.addSource(35, 40);
    sim.controller.level = 4;
    // Just levelled up: the timer starts at half, 5,000 above the line.
    sim.controller.ticksToDowngrade = 20000;
    for (let i = 0; i < 10; i++) sim.addStructure("extension", 22 + i * 2, 30, 50);
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    let lowest = Infinity;
    let building = 0;
    for (let i = 0; i < 7000; i++) {
      // Let the test runner breathe: a test that holds its thread for a
      // minute makes the runner report an error although every test passed.
      if (i % 250 === 0) await new Promise((r) => setImmediate(r));
      kernel.tick();
      expect(kernel.lastTick.crashed).toBe(0);
      lowest = Math.min(lowest, sim.controller.ticksToDowngrade);
      if (sim.sites.some((s) => s.structureType === "extension" || s.structureType === "storage")) building++;
      sim.step();
    }
    // Extensions and storage were waiting most of that time, which holds
    // upgrading back; the timer still never came near the line.
    expect(building).toBeGreaterThan(3000);
    expect(lowest).toBeGreaterThanOrEqual(Downgrade.safeModeFloor(4) + 1000);
    expect(sim.controller.activateSafeMode()).toBe(0);
  }, 120000);
});
