import { describe, expect, it } from "vitest";
import { Conduct } from "../../src/conduct/Conduct";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { DefenseProcess } from "../../src/processes/colony/DefenseProcess";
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

// A level 3 room with one tower, and a neighbour who has attacked it.
function room(): { sim: Sim; kernel: Kernel; tower: ReturnType<Sim["addStructure"]> } {
  const sim = new Sim("W24S27", {});
  sim.addStructure("spawn", 25, 25, 300);
  sim.addSource(10, 20);
  sim.addSource(35, 40);
  sim.controller.level = 3;
  const tower = sim.addStructure("tower", 27, 25, 1000);
  const kernel = newKernel();
  run(sim, kernel, 3);
  Conduct.record("Raider", "W24S27", "attacked a creep", "creep");
  return { sim, kernel, tower };
}

describe("a force that hops over the border", () => {
  it("draws no tower fire at the edge, and still counts after it steps out", () => {
    const { sim, kernel, tower } = room();
    const hopper = sim.addCreep("hopper", ["ranged_attack", "ranged_attack", "heal", "heal", "move"], 48, 25, "Raider");
    hopper.hitsMax = hopper.hits = 5000;
    const medic = sim.addCreep("medic", [...Array(12).fill("heal"), "move"], 48, 26, "Raider");
    medic.hitsMax = medic.hits = 5000;
    run(sim, kernel, 5);
    expect(tower.shots).toEqual([]);
    expect(Memory.colonies!.W24S27.threat).toBe(3);
    // They step out. The room still counts them and keeps its energy.
    sim.creeps = sim.creeps.filter((c) => c !== hopper && c !== medic);
    run(sim, kernel, 20);
    expect(Memory.colonies!.W24S27.threat).toBe(3);
    expect(Memory.colonies!.W24S27.siege).toBeGreaterThan(sim.time);
    const spawn = Memory.colonies!.W24S27.spawn;
    expect((spawn.defender?.want ?? 0) + (spawn.archer?.want ?? 0)).toBeGreaterThan(0);
    expect(Explain.explain(kernel, "Defense W24S27")).toContain("counted as still present");
    expect(Explain.explain(kernel, "Upgrade W24S27")).toContain("enemy force");
    // Long after, with nobody back, the room stands down.
    run(sim, kernel, Tuning.SIEGE_MEMORY_TICKS + 5);
    expect(Memory.colonies!.W24S27.threat).toBe(0);
    expect(Memory.colonies!.W24S27.siege).toBeUndefined();
  }, 60000);

  it("forgets one that died inside the room", () => {
    const { sim, kernel } = room();
    const brute = sim.addCreep("brute", ["attack", "move"], 30, 25, "Raider");
    brute.hitsMax = brute.hits = 100000;
    run(sim, kernel, 3);
    expect(Memory.colonies!.W24S27.threat).toBeGreaterThanOrEqual(2);
    sim.creeps = sim.creeps.filter((c) => c !== brute);
    run(sim, kernel, 3);
    expect(Memory.colonies!.W24S27.threat).toBe(0);
  });
});

describe("safe mode before it is too late", () => {
  it("goes on when wreckers the tower cannot stop come close to the spawn", () => {
    const { sim, kernel } = room();
    const wrecker = sim.addCreep("wrecker", [...Array(12).fill("work"), "move"], 20, 25, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    for (const [i, y] of [24, 26].entries()) {
      const medic = sim.addCreep(`medic${i}`, [...Array(25).fill("heal"), "move"], 20, y, "Raider");
      medic.hitsMax = medic.hits = 100000;
    }
    run(sim, kernel, 2);
    expect(sim.controller.safeMode).toBeUndefined();
    wrecker.pos.x = 22;
    run(sim, kernel, 2);
    expect(sim.controller.safeMode).toBeGreaterThan(0);
  });

  it("goes on before the rampart line falls, when nothing stands that could stop the wreckers", () => {
    const { sim, kernel } = room();
    const line = [24, 25, 26].map((y) => sim.addStructure("rampart", 33, y, 0));
    for (const r of line) r.hits = 30000;
    run(sim, kernel, 1);
    Memory.colonies!.W24S27.wall = { at: 1, level: 3, t: [33 * 50 + 24, 33 * 50 + 25, 33 * 50 + 26] };
    // Far from the spawn and the tower: the old rule would wait.
    const wrecker = sim.addCreep("wrecker", [...Array(12).fill("work"), "move"], 34, 25, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    for (const [i, y] of [24, 26].entries()) {
      const medic = sim.addCreep(`medic${i}`, [...Array(25).fill("heal"), "move"], 35, y, "Raider");
      medic.hitsMax = medic.hits = 100000;
    }
    // The wall loses 600 hits a tick: 50 ticks left at first.
    for (let i = 0; i < 10; i++) {
      Memory.colonies!.W24S27.wall = { at: 1, level: 3, t: [33 * 50 + 24, 33 * 50 + 25, 33 * 50 + 26] };
      line[1].hits -= 600;
      run(sim, kernel, 1);
    }
    expect(sim.controller.safeMode).toBeUndefined();
    // Nearly through: under 15 ticks left.
    line[1].hits = 6000;
    for (let i = 0; i < 3 && !sim.controller.safeMode; i++) {
      Memory.colonies!.W24S27.wall = { at: 1, level: 3, t: [33 * 50 + 24, 33 * 50 + 25, 33 * 50 + 26] };
      line[1].hits -= 600;
      run(sim, kernel, 1);
    }
    expect(sim.controller.safeMode).toBeGreaterThan(0);
    expect(Explain.explain(kernel, "Defense W24S27")).toContain("a rampart of the line falls in about");
  });

  it("goes on when an enemy claimer nears the controller during an attack", () => {
    const { sim, kernel } = room();
    const brute = sim.addCreep("brute", ["attack", "move"], 45, 45, "Raider");
    brute.hitsMax = brute.hits = 100000;
    const c = sim.controller.pos;
    const claimer = sim.addCreep("claimer", ["claim", "move"], Math.min(48, c.x + 3), c.y, "Raider");
    claimer.hitsMax = claimer.hits = 100000;
    run(sim, kernel, 2);
    expect(sim.controller.safeMode).toBeGreaterThan(0);
  });
});

// Seen live in W26S21, ticks 75836771 to 75838270.
describe("an Invader on the room's edge with nobody to heal it", () => {
  it("is shot by the towers, and the alert ends when it has died", () => {
    const { sim, kernel } = room();
    // (A second tower close by: the test world's towers do full damage at any range.)
    sim.addStructure("tower", 8, 6, 1000);
    sim.addCreep("edge", [...Array(4).fill("work"), ...Array(3).fill("ranged_attack"), "attack", "attack", ...Array(9).fill("move")], 8, 1, "Invader").hits = 1800;
    const hits = (): number => sim.creeps.find((c) => c.name === "edge")?.hits ?? 0;
    run(sim, kernel, 1);
    const first = hits();
    expect(Memory.colonies!.W24S27.threat).toBeGreaterThan(0);
    run(sim, kernel, 2);
    expect(hits()).toBeLessThan(first);
    // It dies on its exit tile: nothing of it is remembered.
    run(sim, kernel, 30);
    expect(sim.creeps.some((c) => c.name === "edge")).toBe(false);
    expect(Memory.colonies!.W24S27.threat).toBe(0);
  });
});

describe("defenders on the ramparts", () => {
  it("makes a ranged defender against a force that stands back, and it shoots from a rampart", () => {
    const { sim, kernel } = room();
    sim.structures = sim.structures.filter((s) => s.structureType !== "tower");
    for (const y of [24, 25, 26]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    const hunter = sim.addCreep("hunter", ["ranged_attack", "ranged_attack", "heal", "move"], 35, 25, "Raider");
    hunter.hitsMax = hunter.hits = 100000;
    run(sim, kernel, 3);
    expect(Memory.colonies!.W24S27.spawn.archer?.want).toBeGreaterThan(0);
    expect(Memory.colonies!.W24S27.spawn.defender).toBeUndefined();
    const archer = sim.addCreep("archer1", ["ranged_attack", "ranged_attack", "move"], 26, 25);
    archer.memory = { role: "defender", colony: "W24S27", req: "archer" };
    run(sim, kernel, 15);
    expect(archer.pos.x).toBe(32);
    expect(sim.attacks.some((a) => a === "archer1>hunter")).toBe(true);
  });
});

describe("block and outlast", () => {
  it("stands a one-MOVE creep in a breach when the enemy cannot hurt creeps", () => {
    const { sim, kernel } = room();
    for (const y of [24, 26]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: [32 * 50 + 24, 32 * 50 + 25, 32 * 50 + 26], at: Game.time, level: 4 };
    const wrecker = sim.addCreep("wrecker", ["work", "work", "work", "work", "work", "move"], 35, 25, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    run(sim, kernel, 2);
    expect(Memory.colonies!.W24S27.spawn.plug?.want).toBe(1);
    const plug = sim.addCreep("plug1", ["move"], 27, 25);
    plug.memory = { role: "defender", colony: "W24S27", req: "plug" };
    run(sim, kernel, 12);
    expect([plug.pos.x, plug.pos.y]).toEqual([32, 25]);
  });

  it("brings a ranged defender behind the line when its rampart is out of reach of the fight", () => {
    const { sim, kernel } = room();
    sim.structures = sim.structures.filter((s) => s.structureType !== "tower");
    for (const y of [24, 26, 40]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: Array.from({ length: 50 }, (_, y) => 32 * 50 + y), at: Game.time, level: 4 };
    const wrecker = sim.addCreep("wrecker", ["work", "work", "work", "work", "work", "move"], 33, 25, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    for (const [i, y] of [24, 25, 26].entries()) {
      const d = sim.addCreep(`d${i}`, ["attack", "move"], 32, y);
      d.memory = { role: "defender", colony: "W24S27" };
    }
    const archer = sim.addCreep("archer1", ["ranged_attack", "ranged_attack", "move"], 31, 40);
    archer.memory = { role: "defender", colony: "W24S27", req: "archer" };
    run(sim, kernel, 25);
    expect(Math.max(Math.abs(archer.pos.x - 33), Math.abs(archer.pos.y - 25))).toBeLessThanOrEqual(3);
    expect(archer.pos.x).toBeLessThanOrEqual(32);
    expect(sim.attacks.some((a) => a === "archer1>wrecker")).toBe(true);
  });

  it("takes the fighters off the line when armed enemies are behind it, to strike at the building under attack", () => {
    const { sim, kernel } = room();
    for (let y = 0; y < 50; y++) if (y !== 25) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: Array.from({ length: 50 }, (_, y) => 32 * 50 + y), at: Game.time, level: 4 };
    // Through the breach and at the spawn, with healing no tower beats.
    const wrecker = sim.addCreep("wrecker", [...Array(5).fill("work"), "ranged_attack", ...Array(20).fill("heal"), "move"], 24, 26, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    const fighter = sim.addCreep("fighter", ["attack", "attack", "move", "move"], 32, 10);
    fighter.memory = { role: "defender", colony: "W24S27" };
    run(sim, kernel, 30);
    expect(Math.max(Math.abs(fighter.pos.x - wrecker.pos.x), Math.abs(fighter.pos.y - wrecker.pos.y))).toBe(1);
    expect(sim.attacks.some((a) => a === "fighter>wrecker")).toBe(true);
    expect(Explain.explain(kernel, "Defense W24S27")).toContain("behind the rampart line");
  });

  it("keeps workers at work beside a shooter the towers cannot kill but can out-heal, and sends them off from a stronger one", () => {
    const { sim, kernel } = room();
    sim.controller.safeModeAvailable = 0;
    // Two RANGED parts deal 20 a tick; its healing is more than the tower deals.
    const sniper = sim.addCreep("sniper", ["ranged_attack", "ranged_attack", ...Array(60).fill("heal"), "move"], 25, 22, "Raider");
    sniper.hitsMax = sniper.hits = 100000;
    const worker = sim.addCreep("w1", ["carry", "carry", "move", "move"], 26, 24);
    worker.memory = { role: "hauler", colony: "W24S27" };
    let said = false;
    for (let i = 0; i < 6; i++) {
      run(sim, kernel, 1);
      expect(worker.memory.task?.t).not.toBe("flee");
      said ||= Explain.explain(kernel, "Defense W24S27").includes("stay at work beside an armed enemy");
      worker.pos.x = 26;
      worker.pos.y = 24;
    }
    expect(said).toBe(true);
    // Fifty RANGED parts deal 500: more than one tower heals.
    const second = sim.addCreep("sniper2", [...Array(50).fill("ranged_attack"), ...Array(60).fill("heal"), "move"], 24, 22, "Raider");
    second.hitsMax = second.hits = 100000;
    run(sim, kernel, 1);
    expect(worker.memory.task?.t).toBe("flee");
  });

  it("steps past a healer to strike the wall-breaker that is at the building", () => {
    const { sim, kernel } = room();
    for (let y = 0; y < 50; y++) if (y !== 25) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: Array.from({ length: 50 }, (_, y) => 32 * 50 + y), at: Game.time, level: 4 };
    // The wrecker works on the spawn from 24,24; its healer stands two
    // tiles off, beside our fighter.
    const wrecker = sim.addCreep("wrecker", [...Array(5).fill("work"), "ranged_attack", "move"], 24, 24, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    const healer = sim.addCreep("healer", [...Array(20).fill("heal"), "move"], 26, 26, "Raider");
    healer.hitsMax = healer.hits = 100000;
    const fighter = sim.addCreep("fighter", ["attack", "attack", "move", "move"], 27, 26);
    fighter.memory = { role: "defender", colony: "W24S27" };
    run(sim, kernel, 8);
    expect(Math.max(Math.abs(fighter.pos.x - wrecker.pos.x), Math.abs(fighter.pos.y - wrecker.pos.y))).toBe(1);
    expect(sim.attacks[sim.attacks.length - 1]).toBe("fighter>wrecker");
  });

  it("keeps the fighter on a gap while an enemy stands next to it, with the plug waiting behind", () => {
    const { sim, kernel } = room();
    for (const y of [24, 26]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: [32 * 50 + 24, 32 * 50 + 25, 32 * 50 + 26], at: Game.time, level: 4 };
    const wrecker = sim.addCreep("wrecker", ["work", "work", "work", "work", "work", "move"], 33, 25, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    const holder = sim.addCreep("holder", ["attack", "move"], 32, 25);
    holder.memory = { role: "defender", colony: "W24S27" };
    const plug = sim.addCreep("plug1", ["move"], 27, 25);
    plug.memory = { role: "defender", colony: "W24S27", req: "plug" };
    for (let i = 0; i < 12; i++) {
      run(sim, kernel, 1);
      expect([holder.pos.x, holder.pos.y]).toEqual([32, 25]);
    }
    expect(plug.pos.x).toBe(31);
  });

  it("trades a fighter into a gap a plug holds with an enemy beside it, and the plug back in before the fighter dies", () => {
    const { sim, kernel } = room();
    sim.structures = sim.structures.filter((s) => s.structureType !== "tower");
    for (const y of [24, 26]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    for (let y = 0; y < 50; y++) if (y < 24 || y > 26) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    Memory.colonies!.W24S27.wall = { t: Array.from({ length: 50 }, (_, y) => 32 * 50 + y), at: Game.time, level: 4 };
    const wrecker = sim.addCreep("wrecker", ["work", "work", "work", "work", "work", "move"], 33, 25, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    const plug = sim.addCreep("plug1", ["move"], 32, 25);
    plug.memory = { role: "defender", colony: "W24S27", req: "plug" };
    const fighter = sim.addCreep("fighter", ["attack", "move"], 27, 25);
    fighter.memory = { role: "defender", colony: "W24S27" };
    sim.collisions = true;
    let open = false;
    for (let i = 0; i < 12; i++) {
      run(sim, kernel, 1);
      if (![plug, fighter].some((c) => c.pos.x === 32 && c.pos.y === 25)) open = true;
    }
    expect(open).toBe(false);
    expect([fighter.pos.x, fighter.pos.y]).toEqual([32, 25]);
    expect(Math.max(Math.abs(plug.pos.x - 32), Math.abs(plug.pos.y - 25))).toBe(1);
    expect(sim.attacks.some((a) => a === "fighter>wrecker")).toBe(true);
    fighter.ticksToLive = 3;
    run(sim, kernel, 2);
    expect([plug.pos.x, plug.pos.y]).toEqual([32, 25]);
  });

  it("keeps a plug in its gap when something armed arrives", () => {
    const { sim, kernel } = room();
    for (const y of [24, 26]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: [32 * 50 + 24, 32 * 50 + 25, 32 * 50 + 26], at: Game.time, level: 4 };
    const wrecker = sim.addCreep("wrecker", ["work", "work", "work", "work", "work", "move"], 33, 25, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    const plug = sim.addCreep("plug1", ["move"], 32, 25);
    plug.memory = { role: "defender", colony: "W24S27", req: "plug" };
    run(sim, kernel, 2);
    const brute = sim.addCreep("brute", ["attack", "move"], 40, 25, "Raider");
    brute.hitsMax = brute.hits = 100000;
    run(sim, kernel, 4);
    expect([plug.pos.x, plug.pos.y]).toEqual([32, 25]);
  });

  it("sends every fighter at one enemy that got behind the line", () => {
    const { sim, kernel } = room();
    sim.structures = sim.structures.filter((s) => s.structureType !== "tower");
    for (const y of [22, 23, 24, 25, 26, 27, 28]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: Array.from({ length: 50 }, (_, y) => 32 * 50 + y), at: Game.time, level: 4 };
    const wrecker = sim.addCreep("wrecker", ["work", "work", "work", "work", "work", "move"], 28, 25, "Raider");
    const healer = sim.addCreep("healer", ["heal", "heal", "move"], 29, 26, "Raider");
    wrecker.hitsMax = wrecker.hits = 100000;
    healer.hitsMax = healer.hits = 100000;
    for (const [i, y] of [22, 25, 28].entries()) {
      const d = sim.addCreep(`d${i}`, ["attack", "move"], 32, y);
      d.memory = { role: "defender", colony: "W24S27" };
    }
    run(sim, kernel, 12);
    for (const i of [0, 1, 2]) expect(sim.attacks.some((a) => a === `d${i}>healer`)).toBe(true);
    expect(sim.attacks.some((a) => a.endsWith(">wrecker"))).toBe(false);
  });

  it("makes no plugs when the enemy has anything that shoots", () => {
    const { sim, kernel } = room();
    for (const y of [24, 26]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: [32 * 50 + 24, 32 * 50 + 25, 32 * 50 + 26], at: Game.time, level: 4 };
    const hunter = sim.addCreep("hunter", ["ranged_attack", "work", "work", "work", "work", "work", "move"], 35, 25, "Raider");
    hunter.hitsMax = hunter.hits = 100000;
    run(sim, kernel, 2);
    expect(Memory.colonies!.W24S27.spawn.plug).toBeUndefined();
  });
});

describe("an enemy that heals through the model's answer", () => {
  it("orders one more ranged defender after a while with nothing worth firing on, up to the limit for its spawns", () => {
    // The played fight is kept per room name between tests: start clean.
    (DefenseProcess as unknown as { choices: Record<string, unknown> }).choices = {};
    const { sim, kernel } = room();
    sim.structures = sim.structures.filter((s) => s.structureType !== "tower");
    sim.addStructure("spawn", 23, 25, 300);
    for (const y of [23, 24, 25, 26, 27]) sim.addStructure("rampart", 32, y, 0).hits = 5000000;
    // Four in a block heal each other four times over; the model has
    // them in a row, where each is healed three times.
    [[34, 24], [34, 25], [35, 24], [35, 25]].forEach(([x, y], i) => {
      const h = sim.addCreep(`h${i}`, ["ranged_attack", "heal", "heal", "move"], x, y, "Raider");
      h.hitsMax = h.hits = 100000;
    });
    // Nothing is made meanwhile: the count is the test's own.
    const drain = (): void => {
      for (const st of sim.structures) if (st.structureType === "spawn" && st.store) st.store.energy = 0;
    };
    drain();
    run(sim, kernel, 3);
    const asked = Memory.colonies!.W24S27.spawn.archer!.want;
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThan(8);
    for (let i = 0; i < asked; i++) {
      const a = sim.addCreep(`a${i}`, Bodies.build("archer", Game.rooms.W24S27.energyCapacityAvailable), 32, 23 + i);
      a.memory = { role: "defender", colony: "W24S27", req: "archer" };
    }
    for (let i = 0; i < 50; i++) {
      drain();
      run(sim, kernel, 1);
    }
    expect(Memory.colonies!.W24S27.spawn.archer!.want).toBe(asked);
    for (let i = 0; i < Tuning.DEFENDERS_MORE_AFTER_TICKS; i++) {
      drain();
      run(sim, kernel, 1);
    }
    expect(Memory.colonies!.W24S27.spawn.archer!.want).toBe(asked + 1);
    expect(Explain.explain(kernel, "Defense W24S27")).toContain("ranged defenders more than the battle model asked for");
    // Not for an enemy that has gone out of reach.
    for (const c of sim.creeps.filter((c) => c.name.startsWith("h"))) c.pos.x += 8;
    for (let i = 0; i < 3 * Tuning.DEFENDERS_MORE_AFTER_TICKS; i++) {
      drain();
      run(sim, kernel, 1);
    }
    expect(Memory.colonies!.W24S27.spawn.archer!.want).toBeLessThanOrEqual(asked + 1);
  });
});

describe("mending the wall under fire", () => {
  it("has a builder mend the rampart the enemy is breaking, from behind the closed line, not the lowest rampart in the room", () => {
    const { sim, kernel } = room();
    for (let y = 0; y < 50; y++) sim.addStructure("rampart", 32, y, 0).hits = 200000;
    // A young rampart over the spawn: the lowest in the room by far.
    sim.addStructure("rampart", 25, 25, 0).hits = 10000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: Array.from({ length: 50 }, (_, y) => 32 * 50 + y), at: Game.time, level: 4 };
    const shooter = sim.addCreep("shooter", [...Array(5).fill("ranged_attack"), ...Array(20).fill("heal"), "move"], 33, 25, "Raider");
    shooter.hitsMax = shooter.hits = 100000;
    const builder = sim.addCreep("builder1", ["work", "work", "carry", "carry", "move", "move"], 29, 25);
    builder.memory = { role: "builder", colony: "W24S27" };
    builder.store.energy = 100;
    run(sim, kernel, 12);
    const target = sim.structures.find((s) => s.id === builder.memory.task?.id);
    expect(builder.memory.task?.t).toBe("repair");
    expect(target?.pos.x).toBe(32);
    expect(Math.max(Math.abs(target!.pos.x - shooter.pos.x), Math.abs(target!.pos.y - shooter.pos.y))).toBeLessThanOrEqual(3);
    // It stands on a tile of its own behind the wall, out of the shooter's reach.
    expect([builder.pos.x, builder.pos.y]).toEqual([builder.memory.task!.x, builder.memory.task!.y]);
    expect(builder.pos.x).toBeLessThan(32);
    expect(Math.max(Math.abs(builder.pos.x - shooter.pos.x), Math.abs(builder.pos.y - shooter.pos.y))).toBeGreaterThan(3);
    expect(Math.max(Math.abs(builder.pos.x - target!.pos.x), Math.abs(builder.pos.y - target!.pos.y))).toBeLessThanOrEqual(3);
  });
  it("makes masons and has an idle tower mend the rampart under fire, while storage is well stocked", () => {
    const { sim, kernel, tower } = room();
    for (let i = 0; i < 30; i++) sim.addStructure("extension", 15 + (i % 6), 15 + Math.floor(i / 6), 50);
    const storage = sim.addStructure("storage", 24, 23, 0);
    storage.store!.energy = 100000;
    for (let y = 0; y < 50; y++) sim.addStructure("rampart", 32, y, 0).hits = 200000;
    run(sim, kernel, 2);
    Memory.colonies!.W24S27.wall = { t: Array.from({ length: 50 }, (_, y) => 32 * 50 + y), at: Game.time, level: 4 };
    // Two that heal each other through anything the tower does.
    for (const [i, y] of [25, 26].entries()) {
      const shooter = sim.addCreep(`shooter${i}`, [...Array(5).fill("ranged_attack"), ...Array(30).fill("heal"), "move"], 33, y, "Raider");
      shooter.hitsMax = shooter.hits = 100000;
    }
    const near = (): number => sim.structures.filter((st) => st.structureType === "rampart" && st.pos.x === 32 && Math.abs(st.pos.y - 25) <= 3).reduce((sum, st) => sum + st.hits, 0);
    const before = near();
    run(sim, kernel, 4);
    // Not for an enemy that has only just arrived: a lone raider is
    // dead before a mason is made.
    expect(Memory.colonies!.W24S27.spawn.mason).toBeUndefined();
    run(sim, kernel, Tuning.MASONS_AFTER_TICKS);
    const wish = Memory.colonies!.W24S27.spawn.mason;
    expect(wish?.want).toBe(Tuning.SIEGE_MASONS);
    expect(wish?.kind).toBe("mason");
    // The tower has nothing worth a shot, so it mends.
    expect(tower.shots).toHaveLength(0);
    expect(near()).toBeGreaterThan(before);
    // A mason with nothing under fire in its reach raises no other rampart.
    const mason = sim.addCreep("mason1", Array(4).fill(["work", "carry", "move"]).flat(), 20, 30);
    mason.memory = { role: "builder", colony: "W24S27", req: "mason" };
    mason.store.energy = 200;
    for (const c of sim.creeps.filter((c) => c.name.startsWith("shooter"))) c.pos.x = 45;
    run(sim, kernel, 3);
    expect(sim.structures.find((st) => st.id === mason.memory.task?.id)?.structureType).not.toBe("rampart");
    for (const c of sim.creeps.filter((c) => c.name.startsWith("shooter"))) c.pos.x = 33;
    run(sim, kernel, 1);
    // With little in storage neither happens.
    storage.store!.energy = 1000;
    const low = near();
    const asked = Memory.colonies!.W24S27.spawn.mason!.tick;
    run(sim, kernel, 3);
    expect(near()).toBe(low);
    // (A wish that is no longer asked for keeps its last tick until it lapses.)
    expect(Memory.colonies!.W24S27.spawn.mason?.tick ?? asked).toBeLessThanOrEqual(asked + 1);
  });
});

describe("energy inside a besieged base", () => {
  it("fills the spawn before a tower above its fighting reserve, and a tower below it first", () => {
    const first = (towerEnergy: number): string | undefined => {
      const { sim, kernel, tower } = room();
      for (let y = 0; y < 50; y++) sim.addStructure("rampart", 32, y, 0).hits = 200000;
      for (const [i, y] of [25, 26].entries()) {
        const shooter = sim.addCreep(`shooter${i}`, [...Array(5).fill("ranged_attack"), ...Array(30).fill("heal"), "move"], 33, y, "Raider");
        shooter.hitsMax = shooter.hits = 100000;
      }
      run(sim, kernel, 2);
      tower.store!.energy = towerEnergy;
      for (const st of sim.structures) if (st.structureType === "spawn") st.store!.energy = 0;
      const hauler = sim.addCreep("hauler1", ["carry", "carry", "move", "move"], 26, 18);
      hauler.memory = { role: "hauler", colony: "W24S27" };
      hauler.store.energy = 100;
      run(sim, kernel, 1);
      return sim.structures.find((st) => st.id === hauler.memory.task?.id)?.structureType;
    };
    expect(first(800)).toBe("spawn");
    expect(first(300)).toBe("tower");
  });
});

describe("the kill of the tick", () => {
  it("puts ranged defenders and the tower on the one enemy they can kill, not the one that heals most", () => {
    const { sim, kernel, tower } = room();
    for (const y of [24, 25, 26]) sim.addStructure("rampart", 29, y, 0).hits = 50000;
    // A healer with a friend healing it, and a wrecker out of its healers' reach.
    const healer = sim.addCreep("healer", [...Array(10).fill("heal"), "move"], 31, 22, "Raider");
    const second = sim.addCreep("second", [...Array(10).fill("heal"), "move"], 31, 21, "Raider");
    const wrecker = sim.addCreep("wrecker", ["work", "work", "work", "work", "work", "move"], 32, 26, "Raider");
    for (const c of [healer, second, wrecker]) c.hitsMax = c.hits = 100000;
    for (const [i, y] of [24, 25, 26].entries()) {
      const a = sim.addCreep(`a${i}`, ["ranged_attack", "ranged_attack", "move"], 29, y);
      a.memory = { role: "defender", colony: "W24S27", req: "archer" };
    }
    void tower;
    run(sim, kernel, 3);
    const shots = sim.attacks.filter((a) => a.startsWith("a"));
    expect(shots.length).toBeGreaterThan(0);
    expect(shots.every((a) => a.endsWith(">wrecker"))).toBe(true);
  });
});

describe("falling back to the core", () => {
  it("gives up the line when the armed enemy outmatches our fighters and nothing can be killed", () => {
    const { sim, kernel, tower } = room();
    for (const y of [24, 25, 26]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    const brute = sim.addCreep("brute", [...Array(25).fill("attack"), "move"], 34, 25, "Raider");
    brute.hitsMax = brute.hits = 100000;
    for (const [i, y] of [24, 25, 26].entries()) {
      const h = sim.addCreep(`heal${i}`, [...Array(20).fill("heal"), "move"], 35, y, "Raider");
      h.hitsMax = h.hits = 100000;
    }
    const d = sim.addCreep("d0", ["attack", "attack", "move", "move"], 32, 25);
    d.memory = { role: "defender", colony: "W24S27" };
    run(sim, kernel, 15);
    expect(Math.max(Math.abs(d.pos.x - tower.pos.x), Math.abs(d.pos.y - tower.pos.y))).toBeLessThanOrEqual(2);
  });

  it("puts the close fighters beside one wall-breaker together, not one on each", () => {
    const { sim, kernel } = room();
    for (let y = 12; y <= 38; y++) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    const wreckers = [18, 25, 32].map((y, i) => {
      const w = sim.addCreep(`wrecker${i}`, ["work", "work", "work", "work", "work", "move"], 33, y, "Raider");
      w.hitsMax = w.hits = 100000;
      return w;
    });
    const ours = [18, 25, 32].map((y, i) => {
      const d = sim.addCreep(`d${i}`, ["attack", "attack", "move", "move"], 31, y);
      d.memory = { role: "defender", colony: "W24S27" };
      return d;
    });
    run(sim, kernel, 25);
    const beside = wreckers.map((w) => ours.filter((d) => Math.max(Math.abs(d.pos.x - w.pos.x), Math.abs(d.pos.y - w.pos.y)) <= 1).length);
    expect(Math.max(...beside)).toBe(3);
    for (const d of ours) expect(d.pos.x).toBe(32);
  });

  it("stays on the line against a force our fighters can match", () => {
    const { sim, kernel } = room();
    for (const y of [24, 25, 26]) sim.addStructure("rampart", 32, y, 0).hits = 50000;
    run(sim, kernel, 2);
    const brute = sim.addCreep("brute", ["attack", "attack", "move"], 33, 25, "Raider");
    brute.hitsMax = brute.hits = 100000;
    const d = sim.addCreep("d0", ["attack", "attack", "move", "move"], 32, 25);
    d.memory = { role: "defender", colony: "W24S27" };
    run(sim, kernel, 10);
    expect([d.pos.x, d.pos.y]).toEqual([32, 25]);
  });
});

describe("lookouts at war", () => {
  it("keeps a one-MOVE creep in the neighbouring room the enemy has reserved", () => {
    const { sim, kernel } = room();
    sim.addRoom("W23S27", { reserver: "Raider" });
    Memory.intel = { W23S27: { at: Game.time, sources: [], lairs: 0, core: false, others: [], reserver: "Raider" } };
    run(sim, kernel, 3);
    expect(Memory.colonies!.W24S27.spawn["lookout:W23S27"]?.want).toBe(1);
    const lookout = sim.addCreep("lookout1", ["move"], 40, 25);
    lookout.memory = { role: "scout", colony: "W24S27", req: "lookout:W23S27" };
    run(sim, kernel, 40);
    expect(lookout.pos.roomName).toBe("W23S27");
    expect(Memory.intel!.W23S27.at).toBeGreaterThan(Game.time - 3);
  });
});

describe("war footing", () => {
  it("lasts after hostility has faded, and holds energy back for the defence stock", () => {
    const { sim, kernel } = room();
    Memory.players!.Raider.weight = 0;
    expect(Conduct.stanceOf("Raider")).not.toBe("hostile");
    expect(Conduct.atWar()).toEqual(["Raider"]);
    // The mark stays with the player even when the acts are pushed out
    // of the record or the room is lost.
    Memory.players!.Raider.acts = [];
    expect(Conduct.atWar()).toEqual(["Raider"]);
    sim.addStructure("storage", 23, 23, 100);
    run(sim, kernel, 3);
    expect(Memory.colonies!.W24S27.war).toBeDefined();
    expect(Explain.explain(kernel, "Defense W24S27")).toContain("At war with Raider");
    expect(Explain.explain(kernel, "Upgrade W24S27")).toContain("kept for defence");
  });
});
