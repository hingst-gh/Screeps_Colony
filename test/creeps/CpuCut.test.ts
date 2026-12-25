import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Sim } from "../helpers/sim";

describe("the creep runner when a tick runs out of CPU", () => {
  it("leaves the remaining creeps their tasks for next tick instead of being stopped by the game", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 25, 25, 300);
    const a = sim.addCreep("a", ["move"], 10, 10);
    const b = sim.addCreep("b", ["move"], 12, 10);
    a.memory = { task: { t: "park", id: "", x: 30, y: 10 } };
    b.memory = { task: { t: "park", id: "", x: 30, y: 12 } };
    const cpu = Game.cpu as unknown as { tickLimit?: number };
    // The game would stop the bot at 60; 55 are used already.
    cpu.tickLimit = 60;
    sim.cpuUsed = 55;
    const before = CreepRunner.cutShort;
    CreepRunner.runAll();
    sim.step();
    expect(CreepRunner.cutShort).toBe(before + 1);
    expect([a.pos.x, b.pos.x]).toEqual([10, 12]);
    expect(a.memory.task?.t).toBe("park");
    // With CPU to spare they walk.
    (Game.cpu as unknown as { tickLimit?: number }).tickLimit = 60;
    sim.cpuUsed = 5;
    CreepRunner.runAll();
    sim.step();
    expect([a.pos.x, b.pos.x]).toEqual([11, 13]);
  });
});
