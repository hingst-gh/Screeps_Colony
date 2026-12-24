import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimPos } from "../helpers/sim";

// A room whose sources are 15 tiles from the spawn, one with 4 free
// tiles and one with 2. Pioneers alone left such sources half full.
describe("a new room with distant sources", () => {
  it("puts small miners on both sources early and has five extensions by tick 2,000", () => {
    const sim = new Sim("W1N1");
    sim.controller.pos = new SimPos(13, 10, "W1N1");
    sim.addStructure("spawn", 15, 20, 300);
    sim.addSource(20, 5);
    sim.addSource(30, 27);
    for (const [x, y] of [[19, 4], [20, 4], [21, 4], [19, 5]]) sim.walls.add(`${x},${y}`);
    for (const [x, y] of [[29, 26], [30, 26], [31, 26], [29, 27], [31, 27], [29, 28]]) sim.walls.add(`${x},${y}`);
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    const step = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        kernel.tick();
        expect(kernel.lastTick.crashed).toBe(0);
        sim.step();
      }
    };
    const count = (role: string): number => sim.creeps.filter((c) => c.my && c.memory.role === role).length;

    step(150);
    // The first pioneers come before any miner.
    expect(count("pioneer")).toBeGreaterThanOrEqual(1);
    expect(count("miner")).toBe(0);

    step(650);
    // Two small miners on each source, and never more.
    expect(count("miner")).toBeGreaterThanOrEqual(3);
    expect(count("miner")).toBeLessThanOrEqual(5);
    expect(count("pioneer")).toBeGreaterThanOrEqual(3);

    step(700);
    // The sources are dug at more than twice the old 6 to 8 a tick.
    expect(sim.harvested).toBeGreaterThan(18000);

    step(500);
    expect(sim.structures.filter((s) => s.structureType === "extension").length).toBe(5);
    expect(Memory.colonies!.W1N1.stage).toBe(2);
  }, 60000);

  // Loaded pioneers walk at half speed, slower still through swamp. With
  // too few of them the energy lies beside the miners while the spawn
  // stands idle, which is what the live room showed.
  it("carries off what the miners dig when creeps tire as in the game", () => {
    const sim = new Sim("W1N1");
    sim.fatigue = true;
    sim.controller.pos = new SimPos(13, 10, "W1N1");
    sim.addStructure("spawn", 15, 20, 300);
    sim.addSource(20, 5);
    sim.addSource(30, 27);
    for (const [x, y] of [[19, 4], [20, 4], [21, 4], [19, 5]]) sim.walls.add(`${x},${y}`);
    for (const [x, y] of [[29, 26], [30, 26], [31, 26], [29, 27], [31, 27], [29, 28]]) sim.walls.add(`${x},${y}`);
    // A band of swamp between the spawn and the second source.
    for (let y = 15; y <= 30; y++) for (let x = 21; x <= 23; x++) sim.swamps.add(`${x},${y}`);
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    let lying = 0;
    let samples = 0;
    for (let i = 0; i < 2200; i++) {
      kernel.tick();
      expect(kernel.lastTick.crashed).toBe(0);
      sim.step();
      if (sim.time >= 1200 && sim.time % 100 === 0) {
        lying += sim.piles.reduce((sum, pile) => sum + pile.amount, 0);
        samples++;
      }
    }
    // Eight pioneers left over 2,500 lying there on average.
    expect(lying / samples).toBeLessThan(900);
    expect(sim.structures.filter((s) => s.structureType === "extension").length).toBe(5);
  }, 60000);
});
