import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { LeftoverPlan } from "../../src/layout/LeftoverPlan";
import { registerAll } from "../../src/processes/registerAll";
import { Sim } from "../helpers/sim";

const open = (): boolean => true;
const keys = (tiles: Array<[number, number]>): Set<number> => new Set(tiles.map(([x, y]) => x * 50 + y));

describe("which leftovers are in the way", () => {
  it("leaves a wall alone that a creep can walk round", () => {
    // A short stretch of wall between the spawn and the source.
    const wall = keys([[20, 9], [20, 10], [20, 11]]);
    expect(LeftoverPlan.inTheWay(open, wall, { x: 10, y: 10 }, [{ name: "source", tiles: [{ x: 30, y: 10 }], range: 1 }], 20)).toEqual([]);
  });
  it("opens one tile of a wall that shuts the goal in", () => {
    const ring: Array<[number, number]> = [];
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) ring.push([30 + dx, 10 + dy]);
    const out = LeftoverPlan.inTheWay(open, keys(ring), { x: 10, y: 10 }, [{ name: "source", tiles: [{ x: 30, y: 10 }], range: 1 }], 20);
    // One tile of the ring, on the side facing the spawn.
    expect(out.length).toBe(1);
    expect(Math.floor(out[0] / 50)).toBe(28);
  });
  it("opens a long wall across the room only where going round is too far", () => {
    // A wall from the top of the room down to row 40: round it is about
    // 60 tiles more, through it is 20.
    const line: Array<[number, number]> = [];
    for (let y = 0; y <= 40; y++) line.push([20, y]);
    const goal = [{ name: "source", tiles: [{ x: 30, y: 10 }], range: 1 }];
    expect(LeftoverPlan.inTheWay(open, keys(line), { x: 10, y: 10 }, goal, 20).length).toBe(1);
    // With more patience the creeps walk round.
    expect(LeftoverPlan.inTheWay(open, keys(line), { x: 10, y: 10 }, goal, 80)).toEqual([]);
  });
  it("never walks through what stays, and gives up a goal nothing reaches", () => {
    const fixed = keys([[29, 9], [30, 9], [31, 9], [29, 10], [31, 10], [29, 11], [30, 11], [31, 11]]);
    const walkable = (x: number, y: number): boolean => !fixed.has(x * 50 + y);
    const stray = keys([[15, 10]]);
    expect(LeftoverPlan.inTheWay(walkable, stray, { x: 10, y: 10 }, [{ name: "source", tiles: [{ x: 30, y: 10 }], range: 0 }], 20)).toEqual([]);
  });
});

describe("a room with walls left by an earlier owner", () => {
  it("keeps them, and removes only the one that shuts a source in", () => {
    const sim = new Sim("W1N1");
    sim.addStructure("spawn", 25, 25, 300);
    const source = sim.addSource(10, 20);
    sim.addSource(35, 40);
    // A ring round the first source, two tiles out, and a stray stretch
    // in open ground.
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) sim.addStructure("constructedWall", source.pos.x + dx, source.pos.y + dy);
      }
    }
    for (const y of [30, 31, 32, 33]) sim.addStructure("constructedWall", 25, y);
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    for (let i = 0; i < 60; i++) {
      kernel.tick();
      expect(kernel.lastTick.crashed).toBe(0);
      sim.step();
    }
    expect(sim.destroyed.length).toBe(1);
    // On the side facing the spawn.
    expect(sim.destroyed[0]).toMatch(/^constructedWall 12,(18|19|20|21|22)$/);
    expect(sim.structures.filter((s) => s.structureType === "constructedWall").length).toBe(16 + 4 - 1);
    // Looked at again later, nothing more goes.
    for (let i = 0; i < 600; i++) {
      kernel.tick();
      sim.step();
    }
    expect(sim.destroyed.length).toBe(1);
  });
});
