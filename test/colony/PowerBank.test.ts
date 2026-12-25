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

// The whole bot, in the big simulator: the power processes hang under a
// real colony, the real spawn process makes the crew, and the creep
// runner walks it out. The fight itself is tested in test/power.
describe("power in a whole colony", () => {
  it("stays asleep in a young room", () => {
    const sim = new Sim("W21S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    const kernel = newKernel();
    run(sim, kernel, 60);
    expect(Explain.explain(kernel, "Bank W21S27")).toContain("controller level 8");
    expect(Explain.explain(kernel, "Power W21S27")).toContain("no power spawn");
    expect(Explain.tree(kernel)).not.toContain("Operators");
    expect(Memory.colonies!.W21S27.bank).toBeUndefined();
  });

  it("at level 8 orders a healer and an attacker for a bank next door, and they set out", () => {
    const sim = new Sim("W21S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    sim.addRoom("W20S27");
    const kernel = newKernel();
    run(sim, kernel, 300);
    sim.controller.level = 8;
    const hub = Memory.colonies!.W21S27.hub!;
    sim.addStructure("storage", hub.sx, hub.sy, 600000);
    sim.addStructure("powerSpawn", hub.sx + 2, hub.sy, 0);
    // Spawn energy for a pair worth sending: 70 full extensions.
    for (let i = 0; i < 70; i++) sim.addStructure("extension", 2 + (i % 10), 2 + Math.floor(i / 10), 50);
    Memory.intel ??= {};
    Memory.intel.W20S27 = { at: sim.time + 250, sources: [], lairs: 0, core: false, others: [], pb: { x: 25, y: 25, p: 5000, until: sim.time + 4900, h: 2000000, s: 8 } };
    // The young room's own creeps come first; the crew follows once the
    // spawn is free and full.
    const crew = () => sim.creeps.filter((c) => c.memory.role === "bankHealer" || c.memory.role === "bankAttacker");
    for (let i = 0; i < 40 && crew().length === 0; i++) run(sim, kernel, 50);
    const job = Memory.colonies!.W21S27.bank;
    expect(job, Explain.explain(kernel, "Bank W21S27")).toBeDefined();
    expect(job!.room).toBe("W20S27");
    expect(crew().length, Explain.explain(kernel, "Spawn W21S27")).toBeGreaterThan(0);
    // The healer is made first, at full size for the room.
    expect(sim.spawned.find((n) => n.startsWith("bank"))).toContain("bankHealer");
    expect(crew()[0].body.length).toBeGreaterThan(10);
    expect(Explain.explain(kernel, "Bank W21S27")).toContain("breaking the bank in W20S27");
    // And it walks out to the highway room without a process falling over.
    let there = false;
    for (let i = 0; i < 200 && !there; i++) {
      run(sim, kernel, 1);
      there = crew().some((c) => c.pos.roomName === "W20S27");
    }
    expect(there).toBe(true);
  });
});
