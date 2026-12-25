import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim } from "../helpers/sim";

function world(): Sim {
  const sim = new Sim("W24S27");
  sim.addStructure("spawn", 25, 25, 300);
  sim.addSource(10, 20);
  return sim;
}

function advance(kernel: Kernel, sim: Sim, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    kernel.tick();
    sim.step();
  }
}

describe("EmpireProcess and ColonyProcess", () => {
  it("starts one colony for the owned room, with its child processes", () => {
    const sim = world();
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    advance(kernel, sim, 3);
    const labels = kernel.table.all().map((r) => r.label);
    expect(labels.filter((l) => l.startsWith("Colony"))).toEqual(["Colony W24S27"]);
    expect(labels).toContain("Spawn W24S27");
    expect(labels).toContain("Mining W24S27 A");
    expect(Explain.tree(kernel)).toContain("stage 1 Bootstrap, level 1, energy");
  });

  it("does not create duplicates on later checks", () => {
    const sim = world();
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    advance(kernel, sim, 3);
    const count = kernel.table.all().length;
    advance(kernel, sim, 40);
    expect(kernel.table.all()).toHaveLength(count);
  });

  it("stops the colony and everything under it when the room is lost", () => {
    const sim = world();
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    advance(kernel, sim, 3);
    sim.controller.my = false;
    advance(kernel, sim, 12);
    expect(kernel.lastTick.crashed).toBe(0);
    expect(kernel.table.all().map((r) => r.label)).toEqual(["Empire", "Conduct", "Intel", "Habits", "Expansion", "Share"]);
    expect(Explain.explain(kernel, "Empire")).toContain("Stopped Colony W24S27 because the room is no longer ours");
  });

  it("clears what Memory held about a lost room, but keeps the last one for respawn detection", () => {
    const sim = world();
    sim.addRoom("W23S27");
    const second = sim.remoteControllers.get("W23S27")!;
    second.my = true;
    second.level = 1;
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    advance(kernel, sim, 12);
    expect(Object.keys(Memory.colonies!).sort()).toEqual(["W23S27", "W24S27"]);
    // The second room falls while under attack.
    Memory.colonies!.W23S27.threat = 3;
    second.my = false;
    second.level = 0;
    advance(kernel, sim, 12);
    expect(kernel.lastTick.crashed).toBe(0);
    expect(Object.keys(Memory.colonies!)).toEqual(["W24S27"]);
    // The last room falls too: its record stays.
    sim.controller.my = false;
    advance(kernel, sim, 12);
    expect(Object.keys(Memory.colonies!)).toEqual(["W24S27"]);
  });

  it("a colony runs with no empire process above it", () => {
    const sim = world();
    const alone = new Kernel(registerAll(new ProcessRegistry()), "colony", "Colony W24S27");
    alone.onAct(() => CreepRunner.runAll());
    alone.tick();
    alone.table.root()!.state.room = "W24S27";
    sim.step();
    for (let i = 0; i < 400; i++) {
      alone.tick();
      expect(alone.lastTick.crashed).toBe(0);
      sim.step();
    }
    // It spawned pioneers and they are digging, with nobody above it.
    expect(sim.spawned.length).toBeGreaterThan(0);
    expect(sim.harvested).toBeGreaterThan(0);
    expect(alone.table.all().some((r) => r.type === "empire")).toBe(false);
  });
});
