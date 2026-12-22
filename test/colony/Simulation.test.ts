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

// A room like W24S27: one spawn, two sources, a controller.
function bareRoom(memory: object = {}): Sim {
  const sim = new Sim("W24S27", memory);
  sim.addStructure("spawn", 25, 25, 300);
  sim.addSource(10, 20);
  sim.addSource(35, 40);
  return sim;
}

function run(sim: Sim, kernel: Kernel, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks; i++) {
    kernel.tick();
    expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
    each?.();
    sim.step();
  }
}

function roles(sim: Sim): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of sim.creeps.filter((c) => c.my)) counts[c.memory.role ?? "none"] = (counts[c.memory.role ?? "none"] ?? 0) + 1;
  return counts;
}

describe("a colony grown from a bare spawn", () => {
  it("bootstraps with pioneers, reaches stage 2, then runs on miners and haulers", () => {
    const sim = bareRoom();
    const kernel = newKernel();

    run(sim, kernel, 300);
    expect(roles(sim).pioneer).toBeGreaterThanOrEqual(3);
    expect(sim.harvested).toBeGreaterThan(0);
    expect(Memory.colonies!.W24S27.stage).toBe(1);

    run(sim, kernel, 2700);
    expect(sim.controller.level).toBeGreaterThanOrEqual(2);
    expect(sim.structures.filter((s) => s.structureType === "extension").length).toBe(5);
    expect(Memory.colonies!.W24S27.stage).toBe(2);

    run(sim, kernel, 3000);
    const counts = roles(sim);
    // Two, or three for the moment a replacement overlaps a dying miner.
    expect(counts.miner).toBeGreaterThanOrEqual(2);
    expect(counts.miner).toBeLessThanOrEqual(3);
    expect(counts.hauler).toBeGreaterThanOrEqual(2);
    expect(counts.upgrader).toBeGreaterThanOrEqual(1);
    // One container per source and one by the controller.
    expect(sim.structures.filter((s) => s.structureType === "container").length).toBe(3);
    // The old pioneers have died of age and were not replaced.
    expect(counts.pioneer ?? 0).toBe(0);
    expect(sim.notifications).toEqual([]);

    const tree = Explain.tree(kernel);
    expect(tree).toContain("Colony W24S27");
    expect(tree).toContain("Mining W24S27 A");
    expect(tree).toContain("Mining W24S27 B");
    for (const name of ["Stage", "Defense", "Spawn", "Pioneers", "Hauling", "Build", "Upgrade"]) {
      expect(tree).toContain(`${name} W24S27`);
    }
  }, 60000);

  it("keeps upgrading steadily once established", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    run(sim, kernel, 7000);
    const before = sim.upgraded;
    run(sim, kernel, 1500);
    // Two sources give 20 energy a tick; a healthy colony turns a good share into upgrades.
    expect((sim.upgraded - before) / 1500).toBeGreaterThan(8);
  }, 60000);

  it("carries on after a global reset in the middle", () => {
    const sim = bareRoom();
    run(sim, newKernel(), 800);
    const before = roles(sim);
    const tasks = sim.creeps.filter((c) => c.memory.task).length;
    expect(tasks).toBeGreaterThan(0);
    // Everything in the heap is gone; only Memory and the world remain.
    const kernel = newKernel();
    run(sim, kernel, 400);
    expect(roles(sim).pioneer).toBeGreaterThanOrEqual(before.pioneer);
    expect(kernel.table.all().filter((r) => r.type === "colony")).toHaveLength(1);
    expect(kernel.table.all().filter((r) => r.type === "mining")).toHaveLength(2);
  }, 60000);
});

describe("taking over from the old bot", () => {
  it("wipes its Memory, adopts its creeps by body, and uses its structures", () => {
    const sim = bareRoom({ empire: { phase: "grow" }, creeps: { oldMiner: { role: "miner", junk: 1 } }, missions: {} });
    sim.controller.level = 2;
    for (let i = 0; i < 5; i++) sim.addStructure("extension", 20 + i * 2, 22, 50);
    sim.addCreep("oldMiner", ["work", "work", "move"], 11, 21);
    sim.addCreep("oldHauler", ["carry", "carry", "move"], 24, 24);
    sim.addCreep("oldWorker", ["work", "carry", "move"], 26, 26);
    const kernel = newKernel();

    run(sim, kernel, 3);
    expect((Memory as unknown as Record<string, unknown>).empire).toBeUndefined();
    expect(sim.creeps.find((c) => c.name === "oldMiner")!.memory.role).toBe("miner");
    expect(sim.creeps.find((c) => c.name === "oldHauler")!.memory.role).toBe("hauler");
    expect(sim.creeps.find((c) => c.name === "oldWorker")!.memory.role).toBe("pioneer");
    expect(Memory.colonies!.W24S27.stage).toBe(2);

    run(sim, kernel, 30);
    // The adopted miner was given a source and is digging it.
    const miner = sim.creeps.find((c) => c.name === "oldMiner")!;
    expect(miner.memory.src).toBeDefined();
    expect(miner.memory.task?.t).toBe("mine");
    expect(sim.harvested).toBeGreaterThan(0);
    // No extensions beyond the 5 already there were planned.
    expect(sim.sites.filter((s) => s.structureType === "extension")).toHaveLength(0);
    expect(Explain.why("oldMiner")).toContain("Given by: Mining W24S27");
  });
});

describe("disaster recovery", () => {
  it("makes a pioneer from whatever energy is left when every creep is gone", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    run(sim, kernel, 6000);
    expect(Memory.colonies!.W24S27.stage).toBe(2);
    sim.creeps = [];
    for (const s of sim.energyHolders()) s.store!.energy = 0;
    sim.spawned.length = 0;
    run(sim, kernel, 320);
    expect(sim.spawned[0]).toMatch(/^pioneer_/);
    run(sim, kernel, 3000);
    const counts = roles(sim);
    expect(counts.miner).toBeGreaterThanOrEqual(2);
    expect(counts.hauler).toBeGreaterThanOrEqual(1);
  }, 60000);
});

describe("the conduct gate", () => {
  function fortified(): { sim: Sim; kernel: Kernel; tower: ReturnType<Sim["addStructure"]> } {
    const sim = bareRoom();
    sim.controller.level = 3;
    const tower = sim.addStructure("tower", 27, 25, 1000);
    const kernel = newKernel();
    run(sim, kernel, 5);
    return { sim, kernel, tower };
  }

  it("holds fire on an armed stranger who has done nothing", () => {
    const { sim, kernel, tower } = fortified();
    sim.addCreep("stranger", ["attack", "attack", "move", "move"], 30, 30, "Neighbor");
    run(sim, kernel, 20);
    expect(tower.shots).toEqual([]);
    expect(Memory.colonies!.W24S27.threat).toBe(0);
    expect(Explain.explain(kernel, "Defense W24S27")).toContain("Watching but not firing on: Neighbor's stranger");
    expect(sim.notifications).toEqual([]);
  });

  it("fires once the stranger attacks, tells the owner once, and forgives on command", () => {
    const { sim, kernel, tower } = fortified();
    const stranger = sim.addCreep("stranger", ["attack", "attack", "move", "move"], 30, 30, "Neighbor");
    stranger.hitsMax = stranger.hits = 100000;
    run(sim, kernel, 3);
    const spawn = sim.structures.find((s) => s.structureType === "spawn")!;
    sim.events = [{ event: 1, objectId: stranger.id, data: { targetId: spawn.id, attackType: 1 } }];
    run(sim, kernel, 3);
    expect(tower.shots.length).toBeGreaterThan(0);
    expect(tower.shots.every((name) => name === "stranger")).toBe(true);
    expect(Memory.colonies!.W24S27.threat).toBe(1);
    expect(sim.notifications).toHaveLength(1);
    expect(sim.notifications[0]).toContain("Neighbor is now treated as hostile: attacked our spawn");
    expect(Explain.explain(kernel, "Defense W24S27")).toContain("Neighbor attacked our spawn");

    const g = globalThis as unknown as { forgive: (n: string) => string; players: () => string };
    Explain.install(kernel);
    expect(g.players()).toContain("Neighbor: HOSTILE");
    g.forgive("Neighbor");
    const shots = tower.shots.length;
    run(sim, kernel, 3);
    expect(tower.shots.length).toBe(shots);
  });

  it("always fires on NPC invaders", () => {
    const { sim, kernel, tower } = fortified();
    sim.addCreep("invader1", ["attack", "move"], 30, 30, "Invader");
    run(sim, kernel, 2);
    expect(tower.shots).toContain("invader1");
  });

  it("ignores the hit-back the game logs when our own creep strikes first", () => {
    const { sim, kernel, tower } = fortified();
    const stranger = sim.addCreep("stranger", ["attack", "move"], 30, 30, "Neighbor");
    const mine = sim.creeps.find((c) => c.my)!;
    sim.events = [{ event: 1, objectId: stranger.id, data: { targetId: mine.id, attackType: 5 } }];
    run(sim, kernel, 2);
    expect(tower.shots).toEqual([]);
  });

  it("uses safe mode only when attackers are present and the spawn is badly hurt", () => {
    const { sim, kernel } = fortified();
    const spawn = sim.structures.find((s) => s.structureType === "spawn")!;
    spawn.hits = 1000;
    run(sim, kernel, 2);
    expect(sim.controller.safeMode).toBeUndefined();
    const raider = sim.addCreep("invader1", ["attack", "move"], 30, 30, "Invader");
    raider.hitsMax = raider.hits = 100000;
    run(sim, kernel, 2);
    expect(sim.controller.safeMode).toBeDefined();
    expect(sim.notifications.join("\n")).toContain("Safe mode activated in W24S27");
  });
});
