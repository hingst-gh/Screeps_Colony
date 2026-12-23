import { SpawnLedger } from "../../src/colony/SpawnLedger";
import { SpawnReport } from "../../src/colony/SpawnReport";
import { describe, expect, it } from "vitest";
import { Conduct } from "../../src/conduct/Conduct";
import { Tuning } from "../../src/config/Tuning";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimPos, SimSite } from "../helpers/sim";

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
    expect(sim.structures.filter((s) => s.structureType === "container").length).toBe(4);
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
    // The owner is told once that armed creeps are here; nothing is done to them.
    expect(sim.notifications).toHaveLength(1);
    expect(sim.notifications[0]).toContain("Neighbor has 1 armed creep in W24S27");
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
    expect(Memory.colonies!.W24S27.threat).toBe(2);
    expect(sim.notifications).toHaveLength(2);
    expect(sim.notifications[1]).toContain("Neighbor is now treated as hostile: attacked our spawn");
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

// The live room as the old bot left it on the evening of the takeover:
// controller level 1, a single source, a crowd of haulers, one miner, three
// small workers, and container and road sites already placed.
describe("taking over the live room from the old bot", () => {
  function liveRoom(): Sim {
    const sim = new Sim("W24S27", { creeps: { old: { role: "x" } }, oldBotStuff: true });
    sim.addStructure("spawn", 24, 22, 101);
    sim.addSource(34, 32);
    // Like the real source: walled in, with a single tile to dig from.
    for (let x = 33; x <= 35; x++) for (let y = 31; y <= 33; y++) if (!(x === 33 && y === 31)) sim.walls.add(`${x},${y}`);
    sim.collisions = true;
    for (const [x, y, type] of [[33, 31, "container"], [22, 20, "container"], [25, 23, "road"], [26, 24, "road"], [27, 25, "road"]] as const) {
      sim.sites.push(new SimSite(sim, new SimPos(x, y, "W24S27"), type));
    }
    for (let i = 0; i < 19; i++) {
      const c = sim.addCreep(`h${i}`, ["carry", "carry", "move", "move"], 30 + (i % 5), 29 + (i % 4));
      c.ticksToLive = 900 + i * 20;
    }
    sim.addCreep("m0", ["move", "work", "work"], 33, 31).ticksToLive = 1200;
    for (let i = 0; i < 3; i++) sim.addCreep(`p${i}`, ["carry", "carry", "move", "move", "work"], 26 + i, 24).ticksToLive = 1000;
    return sim;
  }
  const haulers = (sim: Sim) => sim.creeps.filter((c) => c.memory.role === "hauler");

  it("reaches level 2 quickly instead of building the old sites first", () => {
    const sim = liveRoom();
    const kernel = newKernel();
    run(sim, kernel, 400);
    expect(sim.controller.level).toBe(2);
    // One digging spot: a miner digs, and two pioneers are enough to carry.
    expect(roles(sim).pioneer).toBeGreaterThanOrEqual(2);
    // Nothing was spent on the containers and roads while at level 1.
    expect(Explain.explain(kernel, "Pioneers W24S27")).not.toContain("still level 1");
  }, 60000);

  it("places extensions at level 2 although five old sites are open", () => {
    const sim = liveRoom();
    const kernel = newKernel();
    run(sim, kernel, 400);
    const extensions = () =>
      sim.sites.filter((s) => s.structureType === "extension").length + sim.structures.filter((s) => s.structureType === "extension").length;
    expect(extensions()).toBeGreaterThanOrEqual(3);
    let t = 400;
    while (t < 6000 && Memory.colonies!.W24S27.stage < 2) {
      run(sim, kernel, 200);
      t += 200;
    }
    expect(sim.structures.filter((s) => s.structureType === "extension").length).toBe(5);
    expect(Memory.colonies!.W24S27.stage).toBe(2);
  }, 60000);

  it("keeps the surplus haulers from hoarding energy or crowding the source", () => {
    const sim = liveRoom();
    const kernel = newKernel();
    const source = sim.sources[0];
    const spawn = sim.structures[0];
    let worstHoard = 0;
    let crowding = 0;
    run(sim, kernel, 300, () => {
      if (sim.time < 60) return;
      worstHoard = Math.max(worstHoard, haulers(sim).reduce((sum, c) => sum + c.store.energy, 0));
      crowding += haulers(sim).filter((c) => !c.memory.task && (c.pos.getRangeTo(source) <= 2 || c.pos.getRangeTo(spawn) <= 2)).length;
    });
    // The spawn holds 300, so a little over that in transit is the most that is useful.
    expect(worstHoard).toBeLessThanOrEqual(500);
    // A hauler is task-free beside the spawn for the one tick after a delivery;
    // standing there tick after tick would count in the thousands.
    expect(crowding).toBeLessThan(20);
    expect(Explain.explain(kernel, "Hauling W24S27")).toContain("waiting near");
  }, 60000);
});

describe("on a server that rebuilds Memory every tick", () => {
  it("keeps what processes save: sleep, plans and progress notes", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    run(sim, kernel, 60);
    const records = Object.values(Memory.kernel!.processes);
    const build = records.find((r) => r.type === "build")!;
    expect(build.state.nextPlan as number).toBeGreaterThan(sim.time - 26);
    const pioneers = records.find((r) => r.type === "pioneers")!;
    expect(pioneers.state.lastAssigned as number).toBeGreaterThan(1);
    const empire = records.find((r) => r.type === "empire")!;
    expect(empire.sleepUntil).toBeGreaterThan(sim.time - 11);
  });
});

describe("a source with a single digging spot", () => {
  it("does not leave a pioneer waiting forever behind the miner", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 24, 22, 300);
    sim.addSource(34, 32);
    for (let x = 33; x <= 35; x++) for (let y = 31; y <= 33; y++) if (!(x === 33 && y === 31)) sim.walls.add(`${x},${y}`);
    sim.collisions = true;
    sim.addCreep("m0", ["move", "work", "work"], 33, 31);
    const stuck = sim.addCreep("p0", ["carry", "carry", "move", "move", "work"], 32, 31);
    const kernel = newKernel();
    kernel.tick();
    // The takeover tick, as seen live: told to dig a source it cannot reach.
    stuck.memory.task = { t: "harvest", id: sim.sources[0].id };
    sim.step();
    let carriedSomething = false;
    run(sim, kernel, 40, () => {
      if (stuck.store.energy > 0) carriedSomething = true;
    });
    expect(stuck.memory.task?.t).not.toBe("harvest");
    expect(carriedSomething).toBe(true);
    // A cramped source gets its miner already in stage 1.
    expect(Explain.explain(kernel, "Spawn W24S27")).toContain("digging spots");
  });
});

describe("one miner per source, sized above break-even", () => {
  function oneTileRoom(): Sim {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 24, 22, 300);
    for (let i = 0; i < 5; i++) sim.addStructure("extension", 20 + i * 2, 18, 50);
    sim.controller.level = 2;
    sim.addSource(34, 32);
    for (let x = 33; x <= 35; x++) for (let y = 31; y <= 33; y++) if (!(x === 33 && y === 31)) sim.walls.add(`${x},${y}`);
    sim.collisions = true;
    sim.addCreep("small", ["move", "work", "work"], 33, 31);
    sim.addCreep("p0", ["carry", "carry", "move", "move", "work"], 26, 24);
    return sim;
  }
  const miners = (sim: Sim) => sim.creeps.filter((c) => c.memory.role === "miner" && !c.spawning);
  const workOf = (c: { body: Array<{ type: string }> }) => c.body.filter((p) => p.type === "work").length;

  it("replaces a small miner with the biggest the room can build, on a single tile", () => {
    const sim = oneTileRoom();
    const kernel = newKernel();
    run(sim, kernel, 400);
    expect(miners(sim)).toHaveLength(1);
    expect(workOf(miners(sim)[0])).toBe(5);
    expect(sim.creeps.some((c) => c.name === "small")).toBe(false);
    expect(Explain.explain(kernel, "Mining W24S27 A")).toContain("made way for");
  });

  it("has the successor on the tile when the old miner dies of age", () => {
    const sim = oneTileRoom();
    const kernel = newKernel();
    run(sim, kernel, 400);
    const old = miners(sim)[0];
    old.ticksToLive = 200;
    let empty = 0;
    run(sim, kernel, 260, () => {
      if (!miners(sim).some((c) => c.pos.isNearTo(sim.sources[0]))) empty++;
    });
    expect(miners(sim)).toHaveLength(1);
    expect(miners(sim)[0].name).not.toBe(old.name);
    // The tile is never left without a miner for more than a step or two.
    expect(empty).toBeLessThanOrEqual(3);
  });
});

describe("energy piling up in stage 1", () => {
  it("orders extra pioneers to spend it, and stops when it is gone", () => {
    // One source with a single digging tile, so the normal wish is small.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(10, 20);
    for (let x = 9; x <= 11; x++) for (let y = 19; y <= 21; y++) if (!(x === 11 && y === 21)) sim.walls.add(`${x},${y}`);
    const kernel = newKernel();
    run(sim, kernel, 5);
    const wish = () => Memory.colonies!.W24S27.spawn.pioneer;
    const normal = wish().want;
    sim.drop(new SimPos(20, 20, "W24S27"), 600);
    run(sim, kernel, 2);
    expect(wish().want).toBe(normal + 2);
    expect(wish().reason).toContain("lying unused");
    expect(Explain.explain(kernel, "Pioneers W24S27")).toContain("are extra");
    run(sim, kernel, 300);
    expect(wish().want).toBe(normal);
  });
});

describe("staging by a player who has not attacked", () => {
  function staged(ally: boolean) {
    const sim = bareRoom();
    sim.controller.level = 3;
    const tower = sim.addStructure("tower", 27, 25, 1000);
    const kernel = newKernel();
    run(sim, kernel, 3);
    if (ally) {
      Explain.install(kernel);
      (globalThis as unknown as { ally: (n: string) => string }).ally("Neighbor");
    }
    const a = sim.addCreep("fighter", ["attack", "attack", "move", "move"], 30, 30, "Neighbor");
    const h = sim.addCreep("medic", ["heal", "move"], 31, 30, "Neighbor");
    a.hitsMax = a.hits = 100000;
    h.hitsMax = h.hits = 100000;
    return { sim, kernel, tower, a, h };
  }

  it("turns them hostile once several combat roles have waited in one place", () => {
    const { sim, kernel, tower } = staged(false);
    run(sim, kernel, 20);
    expect(tower.shots).toEqual([]);
    run(sim, kernel, 12);
    expect(tower.shots.length).toBeGreaterThan(0);
    expect(sim.notifications.join("\n")).toContain("Neighbor is now treated as hostile: staged 2 combat creeps in our room");
  });

  it("does not count a group that keeps moving through", () => {
    const { sim, kernel, tower, a, h } = staged(false);
    let x = 5;
    run(sim, kernel, 40, () => {
      x++;
      a.pos = new SimPos(x, 30, "W24S27");
      h.pos = new SimPos(x + 1, 30, "W24S27");
    });
    expect(tower.shots).toEqual([]);
  });

  it("does not apply to a cooperative player", () => {
    const { sim, kernel, tower } = staged(true);
    run(sim, kernel, 60);
    expect(tower.shots).toEqual([]);
    expect(sim.notifications).toEqual([]);
  });
});

describe("a cooperative player who was hostile before", () => {
  function room(parts: number) {
    const sim = bareRoom();
    sim.controller.level = 3;
    const tower = sim.addStructure("tower", 27, 25, 1000);
    const kernel = newKernel();
    run(sim, kernel, 3);
    Conduct.record("Neighbor", "W24S27", "attacked a creep", "creep");
    // Long afterwards the hostility has faded and you have named them an ally.
    Memory.players!.Neighbor.weight = 0;
    Conduct.ally("Neighbor");
    expect(Conduct.stanceOf("Neighbor")).toBe("cooperative");
    const body = [...Array(parts).fill("attack"), "move"];
    const big = sim.addCreep("brute", body, 30, 30, "Neighbor");
    big.hitsMax = big.hits = 100000;
    return { sim, kernel, tower };
  }

  it("may keep offensive parts waiting up to the limit", () => {
    const { sim, kernel, tower } = room(Tuning.STAGING_PARTS_ONCE_HOSTILE);
    run(sim, kernel, 60);
    expect(tower.shots).toEqual([]);
  });

  it("is treated as hostile when more than the limit waits", () => {
    const { sim, kernel, tower } = room(Tuning.STAGING_PARTS_ONCE_HOSTILE + 1);
    run(sim, kernel, 40);
    expect(tower.shots.length).toBeGreaterThan(0);
    expect(Conduct.stanceOf("Neighbor")).toBe("hostile");
  });
});

describe("defending a room that has no tower", () => {
  it("moves workers away from a raider, makes defenders, and they attack it", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    run(sim, kernel, 200);
    const worker = sim.creeps.find((c) => c.my && !c.spawning)!;
    const raider = sim.addCreep("invader1", ["attack", "attack", "move", "move"], worker.pos.x + 1, worker.pos.y, "Invader");
    raider.hitsMax = raider.hits = 600;
    run(sim, kernel, 3);
    expect(Memory.colonies!.W24S27.threat).toBe(3);
    expect(worker.memory.task?.t).toBe("flee");
    run(sim, kernel, 12);
    expect(worker.pos.getRangeTo(raider)).toBeGreaterThan(4);
    expect(Explain.explain(kernel, "Spawn W24S27")).toContain("defender");
    run(sim, kernel, 150);
    expect(sim.spawned.some((n) => n.startsWith("defender"))).toBe(true);
    expect(sim.attacks.some((a) => a.endsWith(">invader1"))).toBe(true);
    expect(sim.creeps.some((c) => c.name === "invader1")).toBe(false);
    // With the raider gone, no more defenders are wanted.
    run(sim, kernel, 60);
    expect(Memory.colonies!.W24S27.spawn.defender).toBeUndefined();
    expect(Memory.colonies!.W24S27.threat).toBe(0);
  }, 60000);

  it("leaves an unarmed visitor's presence alone: nobody flees, nobody is made", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    run(sim, kernel, 100);
    sim.addCreep("visitor", ["work", "carry", "move"], 20, 20, "Neighbor");
    run(sim, kernel, 100);
    expect(sim.spawned.some((n) => n.startsWith("defender"))).toBe(false);
    expect(sim.creeps.some((c) => c.memory.task?.t === "flee")).toBe(false);
    expect(sim.notifications).toEqual([]);
  });
});

describe("ramparts and the controller sign", () => {
  it("covers the spawn with a rampart in stage 2, keeps it up, and signs the controller", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    run(sim, kernel, 7000);
    const ramparts = sim.structures.filter((s) => s.structureType === "rampart");
    expect(ramparts.length).toBeGreaterThanOrEqual(1);
    const spawn = sim.structures.find((s) => s.structureType === "spawn")!;
    expect(ramparts.some((r) => r.pos.x === spawn.pos.x && r.pos.y === spawn.pos.y)).toBe(true);
    expect(ramparts.every((r) => r.hits >= 2000)).toBe(true);
    expect(sim.controller.sign?.text).toContain("Peaceful colony");
  }, 60000);
});

// A room with a single source, and a quiet room with two sources to its right.
function oneSourceRoom(): Sim {
  const sim = new Sim("W24S27");
  sim.addStructure("spawn", 30, 25, 300);
  sim.addSource(20, 20);
  sim.addRoom("W23S27");
  sim.addSource(10, 25, "W23S27");
  sim.addSource(30, 40, "W23S27");
  return sim;
}

describe("a colony whose room has one source", () => {
  it("scouts next door, harvests there and brings the energy home", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 400);
    // A scout went to look, and what it saw is on record.
    expect(sim.spawned.some((n) => n.startsWith("scout"))).toBe(true);
    expect(Memory.intel!.W23S27.sources.length).toBe(2);
    const outposts = Memory.colonies!.W24S27.outposts!;
    expect(outposts.wanted).toBe(2);
    expect(outposts.sources.map((s) => s.room)).toEqual(["W23S27", "W23S27"]);

    run(sim, kernel, 1600);
    // One miner per source; a successor may overlap with one about to die.
    const mined = new Set(Object.values(Game.creeps).filter((c) => c.memory.role === "remoteMiner").map((c) => c.memory.src));
    expect(mined.size).toBe(2);
    expect(roles(sim).remoteMiner).toBeLessThanOrEqual(3);
    expect(roles(sim).remoteHauler).toBeGreaterThanOrEqual(2);
    // The drop-off point was planned, and energy was put down or handed in there.
    const hub = Memory.colonies!.W24S27.hub!;
    expect(new SimPos(hub.x, hub.y, "W24S27").getRangeTo(new SimPos(hub.sx, hub.sy, "W24S27"))).toBe(1);
    const remote = sim.sources.filter((s) => s.pos.roomName === "W23S27");
    expect(sim.remoteHarvested).toBeGreaterThan(500);
    expect(remote.some((s) => s.energy < s.energyCapacity)).toBe(true);
    // The energy came home: remote haulers handed it over in our room.
    expect(sim.spentBy.remoteHauler ?? 0).toBeGreaterThan(300);
    const text = Explain.explain(kernel, "Outposts W24S27");
    expect(text).toContain("it looks for 2 remote sources");
    expect(text).toContain("Working W23S27");
    expect(text).toContain("1 miner and");
  }, 60000);

  it("grows faster than the same room without a neighbour", () => {
    const alone = new Sim("W24S27");
    alone.addStructure("spawn", 30, 25, 300);
    alone.addSource(20, 20);
    const k1 = newKernel();
    run(alone, k1, 3000);
    const without = alone.upgraded + alone.built;

    const sim = oneSourceRoom();
    const k2 = newKernel();
    run(sim, k2, 3000);
    // Measured when written: 22,589 against 11,001 energy put to use in 3,000 ticks.
    expect(sim.upgraded + sim.built).toBeGreaterThan(without * 1.2);
  }, 60000);

  it("pulls harvesters home when an invader appears, and goes back later", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    expect(sim.creeps.some((c) => c.my && (c.memory.role === "remoteMiner" || c.memory.role === "remoteHauler") && c.pos.roomName === "W23S27")).toBe(true);
    const invader = sim.addCreep("invader1", ["attack", "move"], 25, 25, "Invader", "W23S27");
    invader.hitsMax = invader.hits = 100000;
    run(sim, kernel, 120);
    expect(Memory.intel!.W23S27.danger).toBeGreaterThan(sim.time);
    expect(sim.creeps.filter((c) => c.my && (c.memory.role === "remoteMiner" || c.memory.role === "remoteHauler") && c.pos.roomName === "W23S27")).toEqual([]);
    expect(Explain.explain(kernel, "Outposts W24S27")).toContain("W23S27: not used, armed enemies were seen there");
    // The invader leaves; after the waiting time the colony returns.
    invader.hits = 0;
    run(sim, kernel, Tuning.REMOTE_AVOID_TICKS + 400);
    expect(sim.creeps.some((c) => c.my && (c.memory.role === "remoteMiner" || c.memory.role === "remoteHauler") && c.pos.roomName === "W23S27")).toBe(true);
  }, 60000);

  it("stays out of a room another player owns, has reserved or already works", () => {
    for (const setup of ["owned", "reserved", "worked"]) {
      const sim = new Sim("W24S27");
      sim.addStructure("spawn", 30, 25, 300);
      sim.addSource(20, 20);
      sim.addRoom("W23S27", setup === "owned" ? { owner: "Neighbor" } : setup === "reserved" ? { reserver: "Neighbor" } : {});
      sim.addSource(10, 25, "W23S27");
      if (setup === "worked") sim.addCreep("theirs", ["work", "carry", "move"], 11, 25, "Neighbor", "W23S27");
      const kernel = newKernel();
      run(sim, kernel, 800);
      expect(Memory.intel!.W23S27, setup).toBeDefined();
      expect(Memory.colonies!.W24S27.outposts!.sources, setup).toEqual([]);
      expect(roles(sim).remoteMiner, setup).toBeUndefined();
      expect(Explain.explain(kernel, "Outposts W24S27"), setup).toContain("W23S27: not used, Neighbor");
    }
  }, 60000);

  it("treats an attack on a harvester next door as a hostile act", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    const victim = sim.creeps.find((c) => c.my && c.memory.role === "remoteMiner" && c.pos.roomName === "W23S27")!;
    const raider = sim.addCreep("raider", ["attack", "move"], victim.pos.x, victim.pos.y + 1, "Neighbor", "W23S27");
    sim.remoteEvents.W23S27 = [{ event: 1, objectId: raider.id, data: { targetId: victim.id } }];
    kernel.tick();
    expect(Conduct.stanceOf("Neighbor")).toBe("hostile");
    expect(Memory.intel!.W23S27.danger).toBeGreaterThan(sim.time);
  }, 60000);
});

describe("a remote source's container and road", () => {
  it("has the miner build and mend a container under it, and haulers collect from it", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    let fewestHits = Infinity;
    let firstSite = 0;
    let bothBuilt = 0;
    let idleBuilds = 0;
    run(sim, kernel, 9000, () => {
      let boxes = 0;
      for (const box of sim.structures) {
        if (box.structureType !== "container" || box.pos.roomName !== "W23S27") continue;
        boxes++;
        fewestHits = Math.min(fewestHits, box.hits);
      }
      if (!firstSite && sim.sites.some((s) => s.structureType === "container" && s.pos.roomName === "W23S27")) firstSite = sim.time;
      if (!bothBuilt && boxes === 2) bothBuilt = sim.time;
      for (const creep of sim.creeps) {
        if (creep.my && creep.memory.role === "remoteMiner" && creep.memory.task?.why?.includes("dug out")) idleBuilds++;
      }
    });
    // A miner whose source is dug out spends the wait on its container.
    expect(idleBuilds).toBeGreaterThan(0);
    expect(bothBuilt).toBeGreaterThan(firstSite);
    const boxes = sim.structures.filter((s) => s.structureType === "container" && s.pos.roomName === "W23S27");
    expect(boxes.length).toBe(2);
    // Each stands beside its source, with the miner on it.
    for (const box of boxes) {
      const source = sim.sources.find((s) => s.pos.roomName === "W23S27" && s.pos.rangeTo(box.pos) <= 1);
      expect(source).toBeDefined();
    }
    // They lose 5000 hits every 100 ticks and were never left to rot.
    expect(fewestHits).toBeGreaterThan(200000);
    // The colony kept its income while they were built.
    expect(sim.spentBy.remoteHauler ?? 0).toBeGreaterThan(20000);
  }, 120000);

  it("builds a road only where it does not lower the return, one road at a time", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    let mostRemoteSites = 0;
    let roadInStage1 = false;
    const started = new Set<string>();
    const verdicts = new Set<string>();
    run(sim, kernel, 9000, () => {
      const colony = Memory.colonies?.W24S27;
      const remoteSites = sim.sites.filter((s) => s.structureType === "road" && s.pos.roomName === "W23S27").length;
      mostRemoteSites = Math.max(mostRemoteSites, remoteSites);
      if (colony && colony.stage < 2 && sim.sites.some((s) => s.structureType === "road")) roadInStage1 = true;
      const building = (colony?.outposts?.sources ?? []).filter((s) => s.road?.build);
      expect(building.length).toBeLessThanOrEqual(1);
      for (const s of colony?.outposts?.sources ?? []) {
        if (!s.road) continue;
        // Gate 1 as the owner set it: the return with the road, to the
        // nearest tenth, is not below the return without.
        expect(s.road.ok).toBe(Math.round(s.road.with * 10) >= Math.round(s.ratio * 10) || (s.road.left === 0 && s.road.ok) || !!s.road.kept);
        // A started road is never given up while its source is worked.
        if (started.has(s.id)) expect(s.road.ok).toBe(true);
        if (s.road.build) started.add(s.id);
        verdicts.add(s.road.ok ? "wanted" : "not wanted");
        if (s.road.build) expect(s.road.ok).toBe(true);
      }
    });
    expect(roadInStage1).toBe(false);
    expect(mostRemoteSites).toBeLessThanOrEqual(3);
    expect(verdicts.has("wanted")).toBe(true);
    // Road tiles were laid in the other room, by the hauler with a WORK part.
    expect(sim.structures.filter((s) => s.structureType === "road" && s.pos.roomName === "W23S27").length).toBeGreaterThan(3);
    const text = Explain.explain(kernel, "Outposts W24S27");
    expect(text).toContain("Return with a container and no road");
    expect(text).toMatch(/Road: (wanted|not wanted|built|kept)/);
  }, 120000);
});

describe("the spawn's books", () => {
  it("record spawn time and cost per job, home income, and what each remote source brings home", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 2500);
    const colony = Memory.colonies!.W24S27;
    const totals = SpawnLedger.totals(colony.ledger!, Game.time);
    expect(totals.home).toBeGreaterThan(1000);
    expect(totals.jobs.pioneer.n).toBeGreaterThan(0);
    const remote = Object.entries(totals.jobs).filter(([job]) => job.startsWith("remote:"));
    expect(remote.length).toBe(2);
    for (const [, job] of remote) {
      expect(job.t).toBeGreaterThan(0);
      expect(job.e).toBeGreaterThan(0);
    }
    expect(remote.some(([, job]) => job.got > 0)).toBe(true);
    // Everything the spawn made is on the books: 3 ticks per body part.
    const booked = Object.values(totals.jobs).reduce((sum, j) => sum + j.t, 0);
    expect(booked).toBeLessThanOrEqual(totals.ticks);
    const text = SpawnReport.lines("W24S27").join("\n");
    expect(text).toContain("Planned:");
    expect(text).toContain("remote source at");
    expect(text).toContain("times its cost so far");
    expect(colony.ledger!.past.length).toBeLessThanOrEqual(3);
  }, 60000);
});

describe("ordering remote crews", () => {
  it("never keeps wishes for two under-crewed sources at once", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    let checked = 0;
    run(sim, kernel, 1500, () => {
      const colony = Memory.colonies?.W24S27;
      if (!colony) return;
      const short = (colony.outposts?.sources ?? []).filter((source) => {
        const crew = Object.values(Game.creeps).filter((c) => c.memory.src === source.id);
        const miners = crew.filter((c) => c.memory.role === "remoteMiner").length;
        const haulers = crew.filter((c) => c.memory.role === "remoteHauler").length;
        return miners < 1 || haulers < source.haulers;
      });
      const wished = short.filter((source) => colony.spawn[`rminer:${source.id}`] || colony.spawn[`rhaul:${source.id}`]);
      if (short.length > 1) checked++;
      expect(wished.length, `tick ${sim.time}`).toBeLessThanOrEqual(1);
    });
    expect(checked).toBeGreaterThan(0);
  }, 60000);
});

describe("a colony with two sources of its own", () => {
  it("does not look next door in stage 1", () => {
    const sim = bareRoom();
    sim.addRoom("W23S27");
    sim.addSource(10, 25, "W23S27");
    const kernel = newKernel();
    run(sim, kernel, 300);
    expect(Memory.colonies!.W24S27.outposts!.wanted).toBe(0);
    expect(sim.spawned.some((n) => n.startsWith("scout"))).toBe(false);
    expect(Explain.explain(kernel, "Scout W24S27")).toContain("not looking for sources");
  });
});

describe("a partly full pioneer between jobs", () => {
  // Returns the reasons the pioneer was given for its tasks.
  function scene(distance: number, amount: number): string[] {
    const sim = bareRoom();
    sim.controller.level = 2;
    const kernel = newKernel();
    const p = sim.addCreep("p1", ["work", "carry", "carry", "move"], 25, 30);
    p.memory = { colony: "W24S27", role: "pioneer" };
    p.store.energy = 50;
    sim.drop(new SimPos(25 + distance, 30, "W24S27"), amount);
    const reasons: string[] = [];
    run(sim, kernel, 4, () => {
      if (p.memory.task?.why) reasons.push(p.memory.task.why);
    });
    return reasons;
  }

  it("tops up from loose energy lying beside it", () => {
    expect(scene(2, 100).join("; ")).toContain("topping up");
  });

  it("does not go out of its way, or stop for crumbs", () => {
    expect(scene(4, 100).join("; ")).not.toContain("topping up");
    expect(scene(1, 10).join("; ")).not.toContain("topping up");
  });
});

describe("roads in a colony's own room", () => {
  it("come after extensions and containers, a few sites at a time, from the drop-off point outward", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    let mostRoadSites = 0;
    let roadBeforeExtensions = false;
    run(sim, kernel, 9000, () => {
      const roadSites = sim.sites.filter((s) => s.structureType === "road").length;
      mostRoadSites = Math.max(mostRoadSites, roadSites);
      const extensions = sim.structures.filter((s) => s.structureType === "extension").length;
      if (roadSites > 0 && extensions < 5) roadBeforeExtensions = true;
    });
    const roads = sim.structures.filter((s) => s.structureType === "road");
    expect(roads.length).toBeGreaterThan(5);
    expect(mostRoadSites).toBeLessThanOrEqual(3);
    expect(roadBeforeExtensions).toBe(false);
    // The first tiles laid touch the drop-off point.
    const hub = Memory.colonies!.W24S27.hub!;
    expect(roads.some((r) => Math.max(Math.abs(r.pos.x - hub.x), Math.abs(r.pos.y - hub.y)) <= 1)).toBe(true);
    // Nothing is built on top of another structure.
    const tiles = sim.structures.filter((s) => s.structureType !== "rampart").map((s) => `${s.pos.x},${s.pos.y}`);
    expect(new Set(tiles).size).toBe(tiles.length);
  }, 90000);
});

describe("upgraders in a room with energy to spare", () => {
  it("stands standard upgraders on their own tiles by the controller, fed only from its container", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    run(sim, kernel, 4000);
    let mostStandard = 0;
    let strayed = 0;
    let shared = 0;
    const range = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    run(sim, kernel, 5000, () => {
      const standard = sim.creeps.filter((c) => c.my && c.memory.role === "upgrader");
      mostStandard = Math.max(mostStandard, standard.length);
      const box = sim.structures.find((s) => s.structureType === "container" && range(s.pos, sim.controller.pos) <= 3);
      if (!box) return;
      const tiles = standard.map((c) => c.memory.at).filter((at) => at !== undefined);
      if (new Set(tiles.map((at) => `${at!.x},${at!.y}`)).size !== tiles.length) shared++;
      for (const at of tiles) {
        // In reach of both, so the creep never has to move.
        expect(range(at!, box.pos)).toBeLessThanOrEqual(1);
        expect(range(at!, sim.controller.pos)).toBeLessThanOrEqual(3);
      }
      for (const creep of standard) {
        const task = creep.memory.task;
        if (creep.body.filter((p) => p.type === "move").length !== 1 || !task || (task.t !== "withdraw" && task.t !== "pickup")) continue;
        const target = [...sim.structures, ...sim.piles].find((s) => s.id === task.id);
        if (target && range(target.pos, box.pos) > 1) strayed++;
      }
    });
    // Two sources give more than one upgrader uses, so more were made,
    // but never more than there are tiles to stand on.
    expect(mostStandard).toBeGreaterThanOrEqual(2);
    expect(mostStandard).toBeLessThanOrEqual(9);
    expect(strayed).toBe(0);
    expect(shared).toBe(0);
    // At the end every settled standard upgrader is on its own tile.
    const settled = sim.creeps.filter((c) => c.my && c.memory.role === "upgrader" && !c.spawning && (c.ticksToLive ?? 1500) < 1300);
    expect(settled.length).toBeGreaterThanOrEqual(1);
    for (const creep of settled) expect({ x: creep.pos.x, y: creep.pos.y }).toEqual(creep.memory.at);
    expect(sim.spentBy.upgrader ?? 0).toBeGreaterThan(5000);
    const text = Explain.explain(kernel, "Upgrade W24S27");
    expect(text).toContain("tiles in reach of both the container and the controller");
  }, 120000);
});

describe("a room that reaches the level for its first tower", () => {
  it("sites the tower at once, builds it before the new extensions, and feeds builders before upgraders meanwhile", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    let guard = 0;
    while (sim.controller.level < 3 && guard++ < 400) run(sim, kernel, 50);
    expect(sim.controller.level).toBe(3);
    run(sim, kernel, 60);
    // Placed although extension sites already fill the cap on open sites.
    expect(sim.sites.some((s) => s.structureType === "tower") || sim.structures.some((s) => s.structureType === "tower")).toBe(true);
    expect(Explain.explain(kernel, "Hauling W24S27")).toContain("upgraders' container is filled last");
    let extensionsAtTower = -1;
    guard = 0;
    while (extensionsAtTower < 0 && guard++ < 400) {
      run(sim, kernel, 25);
      if (sim.structures.some((s) => s.structureType === "tower")) {
        extensionsAtTower = sim.structures.filter((s) => s.structureType === "extension").length;
      }
    }
    // The tower stands before the ten extensions this level allows do.
    expect(extensionsAtTower).toBeGreaterThanOrEqual(0);
    expect(extensionsAtTower).toBeLessThan(10);
  }, 120000);
});

describe("storage at controller level 4", () => {
  it("is sited on the planned tile, becomes the drop-off point, feeds the room and holds a reserve", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = (Memory as unknown as { colonies: Record<string, { hub?: { x: number; y: number; sx: number; sy: number } }> }).colonies.W24S27.hub!;
    expect(hub).toBeDefined();
    expect(sim.sites.some((s) => s.structureType === "storage")).toBe(false);
    sim.controller.level = 4;
    run(sim, kernel, 60);
    const site = sim.sites.find((s) => s.structureType === "storage");
    expect(site && { x: site.pos.x, y: site.pos.y }).toEqual({ x: hub.sx, y: hub.sy });

    // Stand it up without waiting for 30,000 energy of building.
    sim.sites = sim.sites.filter((s) => s !== site);
    const storage = sim.addStructure("storage", hub.sx, hub.sy, 0);
    let drawn = 0;
    let refilledOld = 0;
    let peak = 0;
    const oldBox = sim.structures.find((s) => s.structureType === "container" && s.pos.x === hub.x && s.pos.y === hub.y);
    run(sim, kernel, 2500, () => {
      for (const creep of sim.creeps.filter((c) => c.my)) {
        const task = creep.memory.task;
        peak = Math.max(peak, storage.store!.energy);
        if (task?.t === "withdraw" && task.id === storage.id) drawn++;
        if (task?.t === "transfer" && oldBox && task.id === oldBox.id) refilledOld++;
      }
    });
    // Energy passed through it (builders spend it again on the new level's sites).
    expect(peak).toBeGreaterThan(0);
    // Creeps take from it, and nothing is put in the container it replaced.
    expect(drawn).toBeGreaterThan(0);
    expect(refilledOld).toBe(0);
    expect(Explain.explain(kernel, "Upgrade W24S27")).toContain(`${Tuning.EXCESS_RESERVE_ENERGY + Tuning.STORAGE_RESERVE_ENERGY} is kept as a reserve`);
    expect(Explain.explain(kernel, "Stage W24S27")).toContain("Developing");
  }, 120000);
});

describe("reserving a room the colony harvests in", () => {
  it("sends a reserver when it pays, gets the sources to hold double, and does not keep one there all the time", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    // A grown room: level 4 with 1,300 spawn capacity, enough for two CLAIM parts.
    sim.controller.level = 4;
    for (let i = 0; i < 20; i++) sim.addStructure("extension", 22 + (i % 10) * 2, 30 + Math.floor(i / 10) * 2, 50);
    let reserverTicks = 0;
    let most = 0;
    const ticks = 6000;
    run(sim, kernel, ticks, () => {
      const alive = sim.creeps.filter((c) => c.my && c.memory.role === "reserver").length;
      most = Math.max(most, alive);
      if (alive > 0) reserverTicks++;
    });
    const plan = Memory.colonies!.W24S27.outposts!.reserve!.W23S27;
    expect(plan.ok).toBe(true);
    expect(plan.ratio).toBeGreaterThanOrEqual(Tuning.REMOTE_MIN_RETURN);
    expect(sim.remoteControllers.get("W23S27")!.reservation?.username).toBe("me");
    // Sources there now hold the full amount, and the bigger miner digs them.
    const remote = sim.sources.filter((s) => s.pos.roomName === "W23S27");
    expect(remote.every((s) => s.energyCapacity === 3000)).toBe(true);
    const miners = sim.creeps.filter((c) => c.my && c.memory.role === "remoteMiner");
    expect(miners.some((c) => c.body.filter((p) => p.type === "work").length === 6)).toBe(true);
    // One at a time, and not standing there the whole time.
    expect(most).toBe(1);
    expect(reserverTicks).toBeLessThan(ticks * 0.75);
    expect(Explain.explain(kernel, "Reserve W24S27")).toContain("W23S27: reserved for another");
  }, 120000);

  it("leaves a room alone while the spawn is too small for two CLAIM parts", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 3000);
    expect(sim.spawned.some((n) => n.startsWith("reserver"))).toBe(false);
    expect(sim.remoteControllers.get("W23S27")!.reservation).toBeUndefined();
  }, 120000);
});

describe("founding a second colony", () => {
  function grown(): Sim {
    const sim = oneSourceRoom();
    sim.controller.level = 4;
    for (let i = 0; i < 20; i++) sim.addStructure("extension", 22 + (i % 10) * 2, 30 + Math.floor(i / 10) * 2, 50);
    return sim;
  }

  it("does nothing while the account may own only the rooms it has", () => {
    const sim = grown();
    const kernel = newKernel();
    run(sim, kernel, 1500);
    expect(sim.spawned.some((n) => n.startsWith("claimer"))).toBe(false);
    expect(Explain.explain(kernel, "Expansion")).toContain("no new room is sought");
  }, 120000);

  it("claims the best room in reach, builds its spawn with settlers, and lets it run itself", () => {
    const sim = grown();
    sim.gcl = 2;
    const kernel = newKernel();
    let claimedAt = 0;
    let spawnAt = 0;
    run(sim, kernel, 9000, () => {
      if (!claimedAt && sim.owns("W23S27")) claimedAt = sim.time;
      if (!spawnAt && sim.structures.some((s) => s.structureType === "spawn" && s.pos.roomName === "W23S27")) spawnAt = sim.time;
    });
    expect(claimedAt).toBeGreaterThan(0);
    expect(spawnAt).toBeGreaterThan(claimedAt);
    // The new room is a colony of its own, with creeps it made itself.
    const own = sim.creeps.filter((c) => c.my && c.memory.colony === "W23S27");
    expect(own.length).toBeGreaterThan(0);
    expect(own.some((c) => c.memory.from === undefined)).toBe(true);
    // The parent no longer harvests there.
    expect(sim.creeps.filter((c) => c.my && c.memory.colony === "W24S27" && c.memory.role === "remoteMiner" && c.memory.out === "W23S27").length).toBe(0);
    expect(Explain.explain(kernel, "Expansion")).toContain("W23S27");
  }, 240000);

  it("looks two rooms out and takes the better room there, leaving alone one a neighbour owns", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 30, 25, 300);
    sim.addSource(20, 20);
    sim.addSource(40, 40);
    sim.controller.level = 4;
    for (let i = 0; i < 20; i++) sim.addStructure("extension", 22 + (i % 10) * 2, 30 + Math.floor(i / 10) * 2, 50);
    sim.gcl = 3;
    // East: a one-source room, then a two-source room. West: a neighbour's room.
    sim.addRoom("W23S27");
    sim.addSource(10, 25, "W23S27");
    sim.addRoom("W22S27");
    sim.addSource(10, 25, "W22S27");
    sim.addSource(30, 40, "W22S27");
    sim.addRoom("W25S27", { owner: "Neighbor" });
    sim.addSource(10, 25, "W25S27");
    const kernel = newKernel();
    let first = "";
    let together = 0;
    run(sim, kernel, 3500, () => {
      if (!first) first = ["W23S27", "W22S27", "W25S27"].find((r) => sim.owns(r)) ?? "";
      // Never two rooms without a spawn at once.
      const bare = ["W23S27", "W22S27"].filter((r) => sim.owns(r) && !sim.structures.some((s) => s.structureType === "spawn" && s.pos.roomName === r));
      together = Math.max(together, bare.length);
    });
    expect(first).toBe("W22S27");
    expect(sim.owns("W25S27")).toBe(false);
    expect(together).toBe(1);
  }, 240000);
});

describe("Invaders in a room the colony harvests", () => {
  function grown(): Sim {
    const sim = oneSourceRoom();
    sim.controller.level = 4;
    for (let i = 0; i < 20; i++) sim.addStructure("extension", 22 + (i % 10) * 2, 30 + Math.floor(i / 10) * 2, 50);
    return sim;
  }

  it("sends a guard that kills an Invader creep, so harvesting resumes without the long wait", () => {
    const sim = grown();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    const invader = sim.addCreep("invader1", ["ranged_attack", "ranged_attack", "move", "move"], 25, 25, "Invader", "W23S27");
    invader.hitsMax = invader.hits = 1000;
    let killedAt = 0;
    const from = sim.time;
    run(sim, kernel, 400, () => {
      if (!killedAt && !sim.creeps.includes(invader)) killedAt = sim.time;
    });
    expect(sim.spawned.some((n) => n.startsWith("guard"))).toBe(true);
    expect(killedAt).toBeGreaterThan(0);
    expect(killedAt - from).toBeLessThan(Tuning.REMOTE_AVOID_TICKS);
    // The room is safe again at once, and the wish for guards is gone.
    expect(Memory.intel!.W23S27.danger).toBeUndefined();
    expect(Object.keys(Memory.colonies!.W24S27.spawn).some((k) => k.startsWith("guard:"))).toBe(false);
    expect(sim.creeps.some((c) => c.my && c.memory.role === "remoteMiner" && c.pos.roomName === "W23S27")).toBe(true);
  }, 120000);

  it("waits out a group too strong for its guards", () => {
    const sim = grown();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    const parts = [...Array(20).fill("ranged_attack"), ...Array(10).fill("heal"), ...Array(20).fill("move")];
    for (let i = 0; i < 3; i++) sim.addCreep(`invader${i}`, parts, 24 + i, 25, "Invader", "W23S27").hits = 5000;
    run(sim, kernel, 200);
    expect(sim.spawned.some((n) => n.startsWith("guard"))).toBe(false);
    expect(Explain.explain(kernel, "Guard W24S27")).toContain("Too strong");
  }, 120000);

  it("destroys a weak Invader core, and never goes near a stronghold", () => {
    for (const level of [0, 3]) {
      const sim = grown();
      const kernel = newKernel();
      run(sim, kernel, 600);
      const core = sim.addStructure("invaderCore", 20, 20, 0, "W23S27");
      core.level = level;
      core.hits = core.hitsMax = 20000;
      run(sim, kernel, 900);
      expect(sim.structures.includes(core)).toBe(level !== 0);
      expect(sim.spawned.some((n) => n.startsWith("guard"))).toBe(level === 0);
    }
  }, 240000);
});
