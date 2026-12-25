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

const CENTER = "W23S27";

describe("a room in the middle of a sector next door", () => {
  it("gets a miner big enough to empty a source of 4,000", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 40, 25, 300);
    sim.addSource(30, 20);
    sim.addRoom(CENTER);
    // No controller, no lairs, and sources as rich as a keeper's.
    sim.remoteControllers.delete(CENTER);
    (sim.rooms.get(CENTER) as { controller?: unknown }).controller = undefined;
    for (const [x, y] of [[10, 20], [15, 35]]) {
      const source = sim.addSource(x, y, CENTER);
      source.energy = source.energyCapacity = 4000;
    }
    const kernel = newKernel();
    const run = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        kernel.tick();
        expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}`).toBe(0);
        sim.step();
      }
    };
    run(1500);
    expect(Memory.intel![CENTER].sources[0].capacity).toBe(4000);

    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 7;
    if (!sim.structures.some((s) => s.structureType === "storage")) sim.addStructure("storage", hub.sx, hub.sy, 300000);
    sim.sites = sim.sites.filter((s) => s.structureType !== "extension");
    for (let i = sim.energyHolders().length - 1; i < 50; i++) sim.addStructure("extension", 2 + (i % 20), 44 + Math.floor(i / 20), 0);
    for (const s of sim.energyHolders()) if (s.structureType === "extension") s.enlarge(106);

    let works = 0;
    for (let i = 0; i < 3000 && works < 7; i++) {
      run(1);
      for (const c of sim.creeps) {
        if (c.my && c.memory.role === "remoteMiner" && c.memory.out === CENTER) works = Math.max(works, c.body.filter((p) => p.type === "work").length);
      }
    }
    // 4,000 in 300 ticks is 13.3 a tick: seven WORK parts, and one to spare.
    expect(works).toBeGreaterThanOrEqual(7);
  }, 30000);
});
