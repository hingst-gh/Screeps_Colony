import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim } from "../helpers/sim";

function newKernel(): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return kernel;
}
function run(sim: Sim, kernel: Kernel, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    kernel.tick();
    expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
    sim.step();
  }
}

// A room with one source. The room to its right has a source in its far
// corner; the corner room below that one has a source right by the way in.
function cornerMap(): Sim {
  const sim = new Sim("W24S27");
  sim.fatigue = true;
  sim.addStructure("spawn", 40, 25, 300);
  sim.addSource(30, 20);
  sim.addRoom("W23S27");
  sim.addSource(45, 3, "W23S27");
  sim.addRoom("W23S28");
  sim.addSource(24, 4, "W23S28");
  return sim;
}

describe("remote sources beyond the rooms next door", () => {
  it("scouts the corner room, scores its source by return and digs there", () => {
    const sim = cornerMap();
    const kernel = newKernel();
    run(sim, kernel, 900);
    // The corner room was looked at though it shares no exit with ours.
    expect(Memory.intel!.W23S28.sources.length).toBe(1);
    const told = Explain.explain(kernel, "Outposts W24S27");
    expect(told).toContain("W23S28 source at 24,4");
    expect(told).toContain("through W23S27");
    const outposts = Memory.colonies!.W24S27.outposts!;
    const corner = outposts.sources.find((s) => s.room === "W23S28")!;
    expect(corner).toBeDefined();
    expect(corner.via).toEqual(["W23S27"]);

    let dug = false;
    for (let i = 0; i < 1500 && !dug; i++) {
      run(sim, kernel, 1);
      dug = sim.creeps.some((c) => c.my && c.memory.role === "remoteMiner" && c.memory.src === corner.id && c.pos.roomName === "W23S28");
    }
    expect(dug).toBe(true);
    const before = sim.remoteHarvested;
    run(sim, kernel, 300);
    expect(sim.remoteHarvested).toBeGreaterThan(before);
  });
});

describe("a creep on the edge of a room it is only crossing", () => {
  it("knows which edge it is on and which tiles lead into the room", () => {
    expect(CreepRunner.edgeOf({ x: 37, y: 0 })).toBe("1");
    expect(CreepRunner.edgeOf({ x: 49, y: 20 })).toBe("3");
    expect(CreepRunner.edgeOf({ x: 12, y: 49 })).toBe("5");
    expect(CreepRunner.edgeOf({ x: 0, y: 20 })).toBe("7");
    expect(CreepRunner.edgeOf({ x: 10, y: 10 })).toBeUndefined();
    // Straight in first, then the tile to either side; directions as the game numbers them.
    expect(CreepRunner.inward({ x: 37, y: 0 }, "1")).toEqual([
      { x: 37, y: 1, direction: 5 },
      { x: 36, y: 1, direction: 6 },
      { x: 38, y: 1, direction: 4 },
    ]);
    expect(CreepRunner.inward({ x: 49, y: 20 }, "3").map((t) => t.direction)).toEqual([7, 8, 6]);
    expect(CreepRunner.inward({ x: 12, y: 49 }, "5").map((t) => t.direction)).toEqual([1, 8, 2]);
    expect(CreepRunner.inward({ x: 0, y: 20 }, "7").map((t) => t.direction)).toEqual([3, 2, 4]);
    // Never onto another edge tile.
    expect(CreepRunner.inward({ x: 1, y: 0 }, "1").map((t) => t.x)).toEqual([1, 2]);
  });

  it("steps into the room it crosses instead of standing on its edge, and walks on to the far side", () => {
    const sim = new Sim("W24S27");
    sim.fatigue = true;
    sim.addStructure("spawn", 40, 25, 300);
    sim.addRoom("W23S27");
    sim.addRoom("W23S28");
    const creep = sim.addCreep("walker", ["move"], 48, 25);
    creep.memory = { role: "hauler", task: { t: "travel", id: "", room: "W23S28" } };
    const seen: string[] = [];
    for (let i = 0; i < 120; i++) {
      // Where the tick finds it, and where its own step leaves it: the
      // simulator carries a creep over the border between ticks.
      seen.push(`${creep.pos.roomName}:${creep.pos.x},${creep.pos.y}`);
      if (CreepRunner.run(creep as unknown as Creep, creep.memory.task!) === "done") break;
      seen.push(`${creep.pos.roomName}:${creep.pos.x},${creep.pos.y}`);
      sim.step();
    }
    // Carried into the room between, one step in from its edge, then on.
    expect(seen).toContain("W23S27:0,25");
    expect(seen).toContain("W23S27:1,25");
    expect(creep.pos.roomName).toBe("W23S28");
    // It never went back into the room it came from.
    const firstOut = seen.findIndex((s) => s.startsWith("W23S27"));
    expect(seen.slice(firstOut).some((s) => s.startsWith("W24S27"))).toBe(false);
    // The way out of the room between was found once and kept. A step
    // onto an exit tile carries the creep across in the same tick (as in
    // the game), so it is next seen on the far side.
    expect(seen.some((s) => s === "W23S28:25,0")).toBe(true);
  });
});
