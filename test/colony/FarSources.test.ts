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
