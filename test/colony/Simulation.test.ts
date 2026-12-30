import { describe, expect, it } from "vitest";
import { Lifecycle } from "../../src/creeps/Lifecycle";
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
    // Two pioneers first, then a miner comes before further pioneers.
    expect(roles(sim).pioneer).toBeGreaterThanOrEqual(2);
    expect((roles(sim).pioneer ?? 0) + (roles(sim).miner ?? 0)).toBeGreaterThanOrEqual(3);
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
    // Measured at level 2 with everything built: a new level brings new
    // sites, and building comes before upgrading.
    run(sim, kernel, 5500);
    const before = sim.upgraded;
    run(sim, kernel, 1500);
    // (Level 3 may be reached inside the window since haulers that only
    // wait are no longer kept; the rate below is what matters.)
    expect(sim.controller.level).toBeGreaterThanOrEqual(2);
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
    // One more tick, so the miner on the spot has been given its digging
    // task: a creep at work keeps its tile, one with no task yet does not.
    sim.step();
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

  it("asks for no more miners than remain once one has stepped aside", () => {
    // Seen live: the wish still counted the miner that stepped aside.
    // The spawn runs before mining, so on the next tick it read "2
    // wanted, 1 alive" and began another miner, which pushed out the
    // next in turn: a 550-energy miner thrown away every 95 ticks.
    for (const tiles of ["one", "open"]) {
      const sim = oneTileRoom();
      if (tiles === "open") sim.walls.clear();
      const kernel = newKernel();
      let handovers = 0;
      for (let i = 0; i < 400; i++) {
        kernel.tick();
        const stepping = sim.creeps.filter((c) => c.memory.gone === "made way");
        if (stepping.length > 0) {
          handovers++;
          const staying = sim.creeps.filter((c) => c.memory.role === "miner" && !stepping.includes(c)).length;
          const wish = Object.values(Memory.colonies!.W24S27.spawn).find((r) => r.role === "miner")!;
          expect(wish.want, `${tiles}, tick ${sim.time}`).toBeLessThanOrEqual(staying);
        }
        sim.step();
      }
      expect(handovers, tiles).toBe(1);
    }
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

describe("a miner whose successor waits its turn at the spawn", () => {
  it("gets one successor, not two", () => {
    // Seen live after replacements began to allow for the wait at a busy
    // spawn: the spawn stopped counting the old miner that much sooner,
    // the mining process did not. With the successor made early, mining
    // took old and new for the crew of two, the spawn counted one and
    // made a third miner, and the first successor stepped aside with
    // 1,400 ticks left.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 24, 22, 300);
    for (let i = 0; i < 20; i++) sim.addStructure("extension", 16 + (i % 10) * 2, 16 + Math.floor(i / 10) * 2, 50);
    sim.controller.level = 4;
    sim.addSource(34, 32);
    sim.addSource(14, 30);
    sim.collisions = true;
    sim.addCreep("p0", ["carry", "carry", "move", "move", "work"], 26, 24);
    const kernel = newKernel();
    run(sim, kernel, 1200);
    const miner = (c: { memory: CreepMemory }): boolean => c.memory.role === "miner";
    const old = sim.creeps.filter(miner);
    expect(old).toHaveLength(2);
    // Everyone else falls due just before the miner, so its successor
    // has a wait at the spawn.
    old[0].ticksToLive = 230;
    const wishes = Memory.colonies!.W24S27.spawn;
    for (const c of sim.creeps) if (!miner(c)) c.ticksToLive = (wishes[c.memory.req ?? c.memory.role ?? ""]?.lead ?? 60) + 140 + (sim.creeps.indexOf(c) % 5);
    const made = new Set<string>();
    let waited = 0;
    run(sim, kernel, 400, () => {
      for (const c of sim.creeps) if (miner(c) && c.memory.src === old[0].memory.src && c !== old[0]) made.add(c.name);
      waited = Math.max(waited, Lifecycle.wait(old[0].name));
    });
    expect(waited).toBeGreaterThan(30);
    expect([...made]).toHaveLength(1);
  });
});

describe("the only upgrader near its end", () => {
  it("has its successor ranked above builders, reservers and remote crews", () => {
    // Seen live: the successor stood at priority 40 behind a builder, a
    // reserver and remote crews; the room had no upgrader for 200 ticks.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 24, 22, 300);
    for (let i = 0; i < 20; i++) sim.addStructure("extension", 16 + (i % 10) * 2, 16 + Math.floor(i / 10) * 2, 50);
    sim.controller.level = 4;
    sim.addSource(34, 32);
    sim.addSource(14, 30);
    sim.collisions = true;
    sim.addCreep("p0", ["carry", "carry", "move", "move", "work"], 26, 24);
    const kernel = newKernel();
    for (let i = 0; i < 60 && !(Memory.colonies?.W24S27?.spawn.upgrader?.want && sim.creeps.some((c) => c.memory.role === "upgrader" && !c.spawning)); i++) run(sim, kernel, 100);
    run(sim, kernel, 3);
    const wish = () => Memory.colonies!.W24S27.spawn.upgrader;
    const mine = () => sim.creeps.filter((c) => c.memory.role === "upgrader");
    expect(mine().length).toBeGreaterThan(0);
    expect(wish().want).toBeGreaterThan(0);
    expect(wish().priority).toBe(Tuning.SPAWN_PRIORITY_UPGRADER);
    for (const c of mine()) c.ticksToLive = wish().lead! - 1;
    run(sim, kernel, 1);
    expect(wish().priority).toBe(Tuning.SPAWN_PRIORITY_FIRST_UPGRADER);
    expect(Tuning.SPAWN_PRIORITY_FIRST_UPGRADER).toBeGreaterThan(Tuning.SPAWN_PRIORITY_BUILDER);
    expect(Tuning.SPAWN_PRIORITY_FIRST_UPGRADER).toBeGreaterThan(Tuning.SPAWN_PRIORITY_REMOTE_MINER_MISSING);
    expect(Tuning.SPAWN_PRIORITY_FIRST_UPGRADER).toBeLessThan(Tuning.SPAWN_PRIORITY_PIONEER);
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
    // 600 dropped, a little of it gone already.
    expect(wish().want).toBe(normal + Math.floor(590 / Tuning.PIONEER_PER_SPARE_ENERGY));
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

// The owner, 2026-12-27: "We should fire on unknowns sooner if they are
// that large or are able to do significant damage to our base". Played
// against ourselves, eight siege creeps had walked up to the wall and
// stood there for 21 ticks without a shot.
describe("a large force of a player who has not attacked", () => {
  const body = (part: string, n: number): string[] => [...Array<string>(n).fill(part), ...Array<string>(n).fill("move")];
  function arrive(creeps: Array<[string, string[]]>, x: number, ally = false) {
    const sim = bareRoom();
    sim.controller.level = 3;
    const tower = sim.addStructure("tower", 27, 25, 1000);
    const kernel = newKernel();
    run(sim, kernel, 3);
    if (ally) {
      Explain.install(kernel);
      (globalThis as unknown as { ally: (n: string) => string }).ally("Neighbor");
    }
    const made = creeps.map(([name, parts], i) => {
      const c = sim.addCreep(name, parts, x, 20 + i, "Neighbor");
      c.hitsMax = c.hits = 1_000_000;
      return c;
    });
    return { sim, kernel, tower, made };
  }
  const squad: Array<[string, string[]]> = [
    ["w1", body("work", 20)], ["w2", body("work", 20)], ["w3", body("work", 20)],
    ["h1", body("heal", 15)], ["h2", body("heal", 15)], ["h3", body("heal", 15)], ["h4", body("heal", 15)],
    ["r1", body("ranged_attack", 10)],
  ];

  it("is left alone at the room's edge, and fired on as soon as it comes near the base", () => {
    const { sim, kernel, tower, made } = arrive(squad, 3);
    run(sim, kernel, 10);
    expect(tower.shots, "far from the base: still only watched").toEqual([]);
    made.forEach((c, i) => (c.pos = new SimPos(18, 20 + i, "W24S27")));
    run(sim, kernel, 3);
    expect(tower.shots.length).toBeGreaterThan(0);
    expect(sim.notifications.join("\n")).toMatch(/Neighbor is now treated as hostile: brought 8 fighting creeps with 130 fighting parts within 10 tiles of our base/);
  });

  it("still gives a small armed stranger beside the base the first shot", () => {
    const { sim, kernel, tower } = arrive([["raider", body("attack", 5)], ["medic", body("heal", 4)]], 24);
    run(sim, kernel, 15);
    expect(tower.shots).toEqual([]);
  });

  it("leaves a middling force alone when the tower could hold it, and not when its healing beats the tower", () => {
    // 24 ATTACK parts and no healing: the tower out-damages it.
    const weak = arrive([["a1", body("attack", 12)], ["a2", body("attack", 12)]], 20);
    run(weak.sim, weak.kernel, 15);
    expect(weak.tower.shots).toEqual([]);
    // 10 ATTACK and 45 HEAL: 540 healing a tick against one tower.
    const strong = arrive([["a1", body("attack", 10)], ["h1", body("heal", 15)], ["h2", body("heal", 15)], ["h3", body("heal", 15)]], 18);
    strong.made.forEach((c, i) => (c.pos = new SimPos(18 + (i % 2), 25 + Math.floor(i / 2), "W24S27")));
    run(strong.sim, strong.kernel, 3);
    // Hostile at once. (Whether the tower then fires is its own rule:
    // it does not waste energy on healing it cannot beat; defenders and
    // the rest of the defence start from here.)
    expect(strong.sim.notifications.join("\n")).toMatch(/Neighbor is now treated as hostile: brought 4 fighting creeps with 55 fighting parts.*more than the towers can hold alone/);
    expect(weak.sim.notifications.join("\n")).not.toMatch(/hostile/);
  });

  it("does not apply to a cooperative player, however large the force", () => {
    const { sim, kernel, tower } = arrive(squad, 18, true);
    run(sim, kernel, 20);
    expect(tower.shots).toEqual([]);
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
    // Long afterwards the hostility has faded and they have earned
    // cooperation by peaceful contact.
    Memory.players!.Neighbor.weight = 0;
    Memory.players!.Neighbor.earned = true;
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

describe("a league member", () => {
  it("may bring an army into our room: no shots, no defenders, no siege footing", () => {
    const sim = bareRoom();
    sim.controller.level = 3;
    const tower = sim.addStructure("tower", 27, 25, 1000);
    const kernel = newKernel();
    run(sim, kernel, 3);
    Conduct.record("Neighbor", "W24S27", "attacked a creep", "creep");
    Conduct.league("Neighbor");
    for (let i = 0; i < 4; i++) {
      const big = sim.addCreep(`brute${i}`, [...Array(25).fill("attack"), ...Array(25).fill("move")], 30 + i, 30, "Neighbor");
      big.hitsMax = big.hits = 5000;
    }
    run(sim, kernel, 80);
    expect(tower.shots).toEqual([]);
    expect(Conduct.stanceOf("Neighbor")).toBe("cooperative");
    expect(Memory.colonies!.W24S27.siege).toBeUndefined();
    expect(Memory.colonies!.W24S27.threat).toBe(0);
    expect(Object.values(Game.creeps).filter((c) => c.memory.role === "defender")).toEqual([]);
  });
  it("is reported, not attacked, when a large armed group parks in our room for long", () => {
    const sim = bareRoom();
    sim.controller.level = 3;
    sim.addStructure("tower", 27, 25, 1000);
    const kernel = newKernel();
    run(sim, kernel, 3);
    Conduct.league("Neighbor");
    for (let i = 0; i < 4; i++) {
      const big = sim.addCreep(`brute${i}`, [...Array(25).fill("attack"), ...Array(25).fill("move")], 30 + i, 30, "Neighbor");
      big.hitsMax = big.hits = 500000;
    }
    run(sim, kernel, Tuning.ALLY_PARK_TICKS + 20);
    expect(Conduct.stanceOf("Neighbor")).toBe("cooperative");
    expect(sim.notifications.join()).toContain("parked in W24S27");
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
    expect(sim.controller.sign?.text).toBe(Tuning.CONTROLLER_SIGN);
  }, 60000);
});
