import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim } from "../helpers/sim";

// The game builds a rampart with 1 hit and takes 300 off it every 100
// ticks (engine constants RAMPART_DECAY_AMOUNT and RAMPART_DECAY_TIME),
// so a new rampart nobody mends is gone 100 ticks after it was built.
describe("a rampart that has just been built", () => {
  it("is mended before its first decay, also while pioneers are the only builders", async () => {
    const sim = new Sim("W24S27");
    sim.fatigue = true;
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(10, 20);
    sim.addSource(35, 40);
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    let built = 0;
    let lost = 0;
    let before = 0;
    let byPioneers = false;
    for (let i = 0; i < 3000; i++) {
      if (i % 250 === 0) await new Promise((r) => setImmediate(r));
      kernel.tick();
      expect(kernel.lastTick.crashed).toBe(0);
      sim.step();
      const now = sim.structures.filter((s) => s.structureType === "rampart").length;
      if (now > before) {
        built += now - before;
        if (!sim.creeps.some((c) => c.my && c.memory.role === "builder")) byPioneers = true;
      }
      if (now < before) lost += before - now;
      before = now;
    }
    // The case this is about did come up: a rampart finished before the
    // colony had its first builder.
    expect(built).toBeGreaterThan(0);
    expect(byPioneers).toBe(true);
    expect(lost).toBe(0);
  }, 120000);
});
