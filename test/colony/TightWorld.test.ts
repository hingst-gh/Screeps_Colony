import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { Mover } from "../../src/movement/Mover";
import { registerAll } from "../../src/processes/registerAll";
import { Sim } from "../helpers/sim";

// A whole colony in a world as tight as the game's (sim.solid): creeps
// block each other, moves are settled as the engine settles them, the
// path search is a real one, and nothing walks through buildings,
// sources or rock.
function colony(solid: boolean): { sim: Sim; kernel: Kernel } {
  const sim = new Sim("W24S27");
  sim.fatigue = true;
  sim.solid = solid;
  sim.addStructure("spawn", 25, 25, 300);
  sim.addSource(10, 20);
  sim.addSource(35, 40);
  // Rock round each source, three digging tiles left open.
  for (const [sx, sy, open] of [[10, 20, [[11, 19], [11, 20], [11, 21]]], [35, 40, [[34, 39], [35, 39], [36, 39]]]] as Array<[number, number, number[][]]>) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if ((dx !== 0 || dy !== 0) && !open.some(([x, y]) => x === sx + dx && y === sy + dy)) sim.walls.add(`${sx + dx},${sy + dy}`);
      }
    }
  }
  // A wall between the spawn and the first source, with one gate.
  for (let y = 3; y <= 46; y++) if (y !== 20) sim.walls.add(`17,${y}`);
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return { sim, kernel };
}

describe("a colony in a world where creeps block each other", () => {
  it("the bot's own walking code is what moves creeps in the simulator, not its fallback", () => {
    const { sim, kernel } = colony(false);
    for (let i = 0; i < 300; i++) {
      kernel.tick();
      sim.step();
    }
    // A search and a move order are counted only when the walking code
    // itself ran. (A missing game constant once made it throw on every
    // creep, and its safety net fell back to the game's moveTo unseen.)
    expect(Mover.stats.searches).toBeGreaterThan(10);
    expect(Mover.stats.steps).toBeGreaterThan(100);
  });

  it("grows through a one-tile gate without a jam, two creeps on a tile or a blocked spawn", async () => {
    const { sim, kernel } = colony(true);
    let doubled = 0;
    let pushes = 0;
    for (let i = 0; i < 4000; i++) {
      if (i % 250 === 0) await new Promise((r) => setImmediate(r));
      kernel.tick();
      expect(kernel.lastTick.crashed).toBe(0);
      sim.step();
      const seen = new Set<string>();
      for (const c of sim.creeps) {
        if (c.spawning) continue;
        const at = `${c.pos.roomName}:${c.pos.x},${c.pos.y}`;
        if (seen.has(at) || sim.isWall(c.pos.roomName, c.pos.x, c.pos.y)) doubled++;
        seen.add(at);
      }
      if (sim.time === 2900) pushes = Mover.stats.pushes;
    }
    expect(doubled).toBe(0);
    expect(sim.blockedSpawns).toBe(0);
    // Creeps did meet and were asked to make way.
    expect(pushes).toBeGreaterThan(50);
    // The economy came through: both sources dug close to what a world
    // without collisions gives (about 70,000 by now), five extensions up.
    expect(sim.harvested).toBeGreaterThan(60000);
    expect(sim.structures.filter((s) => s.structureType === "extension").length).toBe(5);
    expect(sim.controller.level).toBe(2);
    expect(sim.upgraded).toBeGreaterThan(5000);
  }, 600000);
});
