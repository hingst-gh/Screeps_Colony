import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim } from "../helpers/sim";

describe("the tiles beside the controller", () => {
  it("get ramparts at level 3 once the spawn and tower are covered, one at a time", () => {
    const sim = new Sim("W1N1");
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(10, 20);
    sim.addSource(35, 40);
    for (const [x, y] of [[24, 23], [26, 23], [24, 27], [26, 27], [28, 25]]) sim.addStructure("extension", x, y, 50);
    sim.controller.level = 2;
    // A wall of rock on one side of the controller.
    for (const dy of [-1, 0, 1]) sim.walls.add(`${sim.controller.pos.x + 1},${sim.controller.pos.y + dy}`);
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    const step = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        kernel.tick();
        expect(kernel.lastTick.crashed).toBe(0);
        sim.step();
      }
    };
    const beside = (p: { x: number; y: number }): boolean => Math.max(Math.abs(p.x - sim.controller.pos.x), Math.abs(p.y - sim.controller.pos.y)) === 1;
    const ring = (): number =>
      sim.structures.filter((s) => s.structureType === "rampart" && beside(s.pos)).length + sim.sites.filter((s) => s.structureType === "rampart" && beside(s.pos)).length;

    step(1500);
    // Level 2: the spawn is covered, the controller is not yet.
    expect(sim.structures.some((s) => s.structureType === "rampart" && s.pos.x === 25 && s.pos.y === 25)).toBe(true);
    expect(ring()).toBe(0);

    sim.controller.level = 3;
    step(3000);
    expect(sim.structures.some((s) => s.structureType === "tower")).toBe(true);
    // Five free tiles beside the controller, all covered, none on rock.
    expect(sim.structures.filter((s) => s.structureType === "rampart" && beside(s.pos)).length).toBe(5);
    expect(sim.sites.filter((s) => s.structureType === "rampart").length).toBeLessThanOrEqual(1);
  }, 60000);
});
