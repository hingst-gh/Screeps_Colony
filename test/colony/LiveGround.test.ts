import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { LIVE_ROOM } from "../fixtures/liveRoom";
import { Sim, SimPos } from "../helpers/sim";

// The colony's real ground, in the world where creeps block each other:
// rock and swamp as in the game, one way out (south), and the remote
// sources one and two rooms beyond it.
function liveColony(): { sim: Sim; kernel: Kernel } {
  const home = "W24S27";
  const sim = new Sim(home, {});
  sim.fatigue = true;
  sim.solid = true;
  LIVE_ROOM.terrain.forEach((row, y) => {
    for (let x = 0; x < 50; x++) {
      const v = Number(row[x]);
      if (v & 1) sim.walls.add(`${x},${y}`);
      else if (v & 2) sim.swamps.add(`${x},${y}`);
    }
  });
  sim.controller.pos = new SimPos(LIVE_ROOM.controller.x, LIVE_ROOM.controller.y, home);
  sim.addStructure("spawn", LIVE_ROOM.spawn.x, LIVE_ROOM.spawn.y, 300);
  for (const s of LIVE_ROOM.sources) sim.addSource(s.x, s.y);
  // South, and the two rooms diagonal to home that are reached through it.
  for (const [name, x, y] of [["W24S28", 20, 10], ["W23S28", 10, 25], ["W25S28", 40, 20]] as Array<[string, number, number]>) {
    sim.addRoom(name);
    sim.addSource(x, y, name);
  }
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return { sim, kernel };
}

describe("the colony's real ground", () => {
  it("is worked without a jam, and its remote miners reach rooms two away", async () => {
    const { sim, kernel } = liveColony();
    let doubled = 0;
    for (let i = 0; i < 4000; i++) {
      if (i % 250 === 0) await new Promise((r) => setImmediate(r));
      kernel.tick();
      expect(kernel.lastTick.crashed, sim.logs.filter((l) => l.includes("ERROR")).join("\n")).toBe(0);
      sim.step();
      const seen = new Set<string>();
      for (const c of sim.creeps) {
        if (c.spawning) continue;
        const k = `${c.pos.roomName}:${c.pos.x},${c.pos.y}`;
        if (seen.has(k)) doubled++;
        seen.add(k);
      }
    }
    expect(doubled).toBe(0);
    expect(sim.blockedSpawns).toBe(0);
    expect(sim.controller.level).toBe(2);
    expect(sim.structures.filter((s) => s.structureType === "extension").length).toBe(5);
    // Both home sources dug close to their full yield from tick 1,000.
    expect(sim.harvested).toBeGreaterThan(85000);
    // Remote miners got where they were sent and stayed: before the
    // walking code shut the room behind them out of its search, they
    // were carried back and forth over a border for good.
    expect(sim.bounces.filter((b) => b.includes("(remoteMiner)")).length).toBeLessThan(10);
    expect(sim.remoteHarvested).toBeGreaterThan(18000);
  }, 120000);
});
