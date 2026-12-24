import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim } from "../helpers/sim";

// A room that was another player's: their extensions, tower and storage
// still stand. The game counts them against our limits, and we cannot
// fill or fire them.
describe("an earlier owner's buildings in a room that is now ours", () => {
  const former = (sim: Sim, type: string, x: number, y: number, energy: number) => {
    const s = sim.addStructure(type, x, y, energy);
    s.my = false;
    s.owner = { username: "Former" };
    return s;
  };
  const start = (sim: Sim): { kernel: Kernel; step: (ticks: number) => void } => {
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    return {
      kernel,
      step: (ticks: number): void => {
        for (let i = 0; i < ticks; i++) {
          kernel.tick();
          expect(kernel.lastTick.crashed).toBe(0);
          sim.step();
        }
      },
    };
  };

  it("are emptied, removed only where they take a slot we need, and otherwise left standing", () => {
    const sim = new Sim("W1N1");
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(18, 22);
    sim.addSource(32, 30);
    sim.controller.level = 2;
    // Five extensions (all that level 2 allows) and a tower (none allowed yet).
    const theirs = [0, 1, 2, 3, 4].map((i) => former(sim, "extension", 40 + i, 40, 50));
    const tower = former(sim, "tower", 40, 42, 400);
    const { kernel, step } = start(sim);
    step(1500);
    // Their energy was taken, and their extensions made way for ours.
    expect(tower.store!.energy).toBe(0);
    expect(sim.structures.filter((s) => s.structureType === "extension" && s.my === false).length).toBeLessThan(5);
    expect(sim.structures.filter((s) => s.structureType === "extension" && s.my !== false).length).toBeGreaterThan(0);
    expect(theirs.some((s) => !sim.structures.includes(s))).toBe(true);
    expect(sim.destroyed.length).toBeGreaterThan(0);
    // The tower takes no slot of ours at this level: it stands.
    expect(sim.structures.includes(tower)).toBe(true);
    expect(Explain.explain(kernel, "Build W1N1")).toBeDefined();
    step(2500);
    expect(sim.structures.filter((s) => s.structureType === "extension" && s.my !== false).length).toBe(5);
  }, 60000);

  it("never removes one that holds more than it could carry off in time", () => {
    const sim = new Sim("W1N1");
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(18, 22);
    sim.controller.level = 4;
    const storage = former(sim, "storage", 30, 30, 400000);
    const { kernel, step } = start(sim);
    step(600);
    expect(sim.structures.includes(storage)).toBe(true);
    expect(storage.store!.energy).toBeLessThan(400000);
    expect(Explain.explain(kernel, "Build W1N1")).toContain("being emptied first");
  }, 60000);
});
