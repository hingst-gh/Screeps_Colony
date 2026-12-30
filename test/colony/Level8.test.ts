import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Tuning } from "../../src/config/Tuning";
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

describe("controller levels 7 and 8", () => {
  it("places a second spawn at level 7, a third with power spawn and nuker at level 8, and keeps one upgrader", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 1500);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 7;
    const storage = sim.addStructure("storage", hub.sx, hub.sy, 400000);
    run(sim, kernel, 60);
    const sited = (type: string): Array<{ pos: { x: number; y: number; getRangeTo(p: unknown): number } }> => [...sim.sites, ...sim.structures].filter((s) => s.structureType === type) as never;
    expect(sited("spawn").length).toBe(2);
    expect(sited("powerSpawn").length).toBe(0);
    expect(sited("nuker").length).toBe(0);
    // The new spawn is not on the lab block, not touching storage.
    const second = sim.sites.find((s) => s.structureType === "spawn")!;
    expect(second.pos.getRangeTo(storage.pos)).toBeGreaterThanOrEqual(2);
    expect(second.pos.getRangeTo(storage.pos)).toBeLessThanOrEqual(6);

    // Level 8, with the second spawn standing.
    sim.sites = sim.sites.filter((s) => s.structureType !== "spawn");
    sim.addStructure("spawn", second.pos.x, second.pos.y, 300);
    sim.controller.level = 8;
    storage.store!.energy = 400000;
    // Each gets its rampart first; the site follows once it stands.
    for (let i = 0; i < 16 && sited("powerSpawn").length === 0; i++) run(sim, kernel, 50);
    expect(sited("spawn").length).toBe(3);
    expect(sited("powerSpawn").length).toBe(1);
    // One 100,000 building at a time: the nuker waits for the power spawn.
    expect(sited("nuker").length).toBe(0);
    const ps = sim.sites.find((s) => s.structureType === "powerSpawn")!;
    sim.sites = sim.sites.filter((s) => s.structureType !== "powerSpawn");
    sim.addStructure("powerSpawn", ps.pos.x, ps.pos.y, 0);
    storage.store!.energy = 400000;
    for (let i = 0; i < 16 && sited("nuker").length === 0; i++) run(sim, kernel, 50);
    expect(sited("nuker").length).toBe(1);
    const taken = new Set<string>();
    for (const s of [...sim.sites, ...sim.structures]) {
      if (s.structureType === "road" || s.structureType === "rampart" || s.structureType === "container") continue;
      const key = `${s.pos.x},${s.pos.y}`;
      expect(taken.has(key), `two buildings on ${key}`).toBe(false);
      taken.add(key);
    }

    // Upgrading: one standard upgrader wanted, no excess upgraders.
    const wishes = Memory.colonies!.W24S27.spawn;
    expect(wishes["upgrader"]?.want ?? 0).toBeLessThanOrEqual(1);
    expect(wishes["upgrader:excess"]).toBeUndefined();
    expect(Explain.explain(kernel, "Upgrade W24S27")).toContain("at most 15 energy a tick");
  }, 60000);

  it("does not start the 100,000 buildings from a storage that is not well filled", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 1500);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 8;
    const storage = sim.addStructure("storage", hub.sx, hub.sy, Tuning.LATE_BUILD_ENERGY - 60000);
    for (let i = 0; i < 6; i++) {
      storage.store!.energy = Tuning.LATE_BUILD_ENERGY - 60000;
      run(sim, kernel, 10);
    }
    expect(sim.sites.some((s) => s.structureType === "powerSpawn" || s.structureType === "nuker")).toBe(false);
  }, 60000);
});
