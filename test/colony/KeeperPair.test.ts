import { describe, expect, it } from "vitest";
import { writeFileSync } from "fs";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Keepers } from "../helpers/keepers";
import { Sim, SimPos, SimStructure } from "../helpers/sim";

function newKernel(): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return kernel;
}

const KEEPER_ROOM = "W23S27";

describe("a Source Keeper room next door at level 6", () => {
  it("is worked with a pair of hunters, since one creep of that spawn cannot win", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 40, 25, 300);
    sim.addSource(30, 20);
    sim.addRoom(KEEPER_ROOM);
    sim.remoteControllers.delete(KEEPER_ROOM);
    (sim.rooms.get(KEEPER_ROOM) as { controller?: unknown }).controller = undefined;
    const spots: Array<[number, number, number, number]> = [
      [10, 20, 13, 17],
      [15, 35, 18, 38],
      [30, 25, 33, 22],
    ];
    const lairs: Array<{ lair: SimStructure; source: SimPos }> = spots.map(([sx, sy, lx, ly]) => {
      const source = sim.addSource(sx, sy, KEEPER_ROOM);
      source.energy = source.energyCapacity = 4000;
      return { lair: sim.addStructure("keeperLair", lx, ly, 0, KEEPER_ROOM), source: source.pos };
    });
    const keepers = new Keepers(sim, lairs, KEEPER_ROOM);
    const kernel = newKernel();
    const log: string[] = [];
    const run = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        kernel.tick();
        expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
        keepers.step();
        sim.step();
      }
    };
    run(2000);

    // Level 6: storage, and the 40 extensions of that level: 2,300 energy.
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    if (!sim.structures.some((s) => s.structureType === "storage")) sim.addStructure("storage", hub.sx, hub.sy, 300000);
    sim.sites = sim.sites.filter((s) => s.structureType !== "extension");
    for (let i = sim.energyHolders().length - 1; i < 40; i++) sim.addStructure("extension", 2 + (i % 20), 44 + Math.floor(i / 20), 0);
    expect(sim.room.energyCapacityAvailable).toBe(2300);

    let most = 0;
    let tooClose = 0;
    let lowest = 1;
    for (let i = 0; i < 4000; i++) {
      run(1);
      const mine = sim.creeps.filter((c) => c.my && !c.spawning && c.pos.roomName === KEEPER_ROOM);
      const hunters = mine.filter((c) => c.memory.role === "hunter");
      most = Math.max(most, hunters.length);
      // A hunter in its last 100 ticks, already replaced by a full pair,
      // is not one of the pair any more: it dies of age either way.
      for (const h of hunters) if (hunters.length <= 2 || (h.ticksToLive ?? 0) > 100) lowest = Math.min(lowest, h.hits / h.hitsMax);
      const live = sim.creeps.filter((c) => !c.my && c.name.startsWith("Keeper") && c.pos.roomName === KEEPER_ROOM);
      for (const c of mine) {
        if (c.memory.role !== "remoteMiner" && c.memory.role !== "remoteHauler") continue;
        if (live.some((k) => k.pos.getRangeTo(c) <= 3)) tooClose++;
      }
      if (i % 250 === 0) log.push(`tick ${sim.time}: ${mine.map((c) => `${c.memory.role}@${c.pos.x},${c.pos.y}:${c.hits}`).join(" ")} | keepers ${live.map((k) => `${k.pos.x},${k.pos.y}:${k.hits}`).join(" ")} | remote ${sim.remoteHarvested}`);
    }
    const told = Explain.explain(kernel, "Keepers W24S27");
    log.push(Explain.explain(kernel, "Outposts W24S27"), told, `too close ${tooClose} lowest ${lowest} most ${most}`, `shot ${JSON.stringify([...keepers.shotAt])}`);
    if (process.env.KEEPER_LOG) writeFileSync(process.env.KEEPER_LOG, log.join("\n\n"));
    expect(told).toContain("Two hunters of 16 parts for 2000 energy each");
    // Two at a time, and a third while one of them is being replaced.
    expect(most).toBeGreaterThanOrEqual(2);
    expect(Number(/(\d+) keepers killed/.exec(told)![1])).toBeGreaterThan(10);
    expect(sim.remoteHarvested).toBeGreaterThan(20000);
    expect(tooClose).toBe(0);
    // Neither of the pair came near dying.
    expect(lowest).toBeGreaterThanOrEqual(0.4);
    expect([...keepers.shotAt.keys()].every((name) => name.startsWith("hunter"))).toBe(true);
  }, 120000);
});
