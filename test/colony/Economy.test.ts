import { SpawnLedger } from "../../src/colony/SpawnLedger";
import { SpawnReport } from "../../src/colony/SpawnReport";
import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimPos } from "../helpers/sim";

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
// The second half of the simulator runs: remote sources, roads, the
// spawn's books, upgraders, towers, storage and reserving. Kept apart
// from Simulation.test.ts so that no one file holds the test runner
// for more than a minute.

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

describe("haulers that fall behind", () => {
  it("get one more while energy lies uncollected, somebody waits for it and no hauler is free", () => {
    // Room for one more: this small room's estimate is already at the usual most.
    const tuning = Tuning as unknown as Record<string, number>;
    const usual = tuning.HAULERS_MAX;
    tuning.HAULERS_MAX = 10;
    // No spare hauler left from an earlier backlog: this is about the
    // case where none is free.
    const keep = tuning.HAULER_SPARE_KEEP_TICKS;
    tuning.HAULER_SPARE_KEEP_TICKS = 0;
    const sim = bareRoom();
    const kernel = newKernel();
    run(sim, kernel, 4000);
    tuning.HAULER_SPARE_KEEP_TICKS = keep;
    const wish = (): { want: number; reason: string } => Memory.colonies!.W24S27.spawn.hauler as { want: number; reason: string };
    const before = wish().want;
    expect(wish().reason).not.toContain("uncollected");
    const spawn = sim.structures.find((x) => x.structureType === "spawn")!;
    let most = 0;
    let said = false;
    run(sim, kernel, 60, () => {
      // More than the crew can move: a pile by a source, and a spawn that stays empty.
      sim.drop(new SimPos(11, 21, "W24S27"), 3000);
      spawn.store!.energy = 0;
      most = Math.max(most, wish().want);
      if (wish().reason.includes("uncollected")) said = true;
    });
    tuning.HAULERS_MAX = usual;
    expect(before).toBeLessThan(10);
    expect(most).toBe(before + 1);
    expect(said).toBe(true);
  }, 120000);
});

describe("a home hauler about to die of age", () => {
  it("takes no new load, so it does not die with energy aboard", () => {
    const sim = bareRoom();
    const kernel = newKernel();
    let died = 0;
    let lost = 0;
    run(sim, kernel, 7500, () => {
      for (const c of sim.creeps) {
        if (c.my && c.memory.role === "hauler" && c.ticksToLive === 1) {
          died++;
          lost += c.store.energy;
        }
      }
    });
    expect(died).toBeGreaterThan(2);
    // Less than a tenth of a load each; without the rule most die full.
    expect(lost / died).toBeLessThan(30);
  }, 120000);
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
    let settledSeen = 0;
    let offTile = 0;
    run(sim, kernel, 5000, () => {
      const standard = sim.creeps.filter((c) => c.my && c.memory.role === "upgrader");
      mostStandard = Math.max(mostStandard, standard.length);
      if (sim.time % 500 === 0) {
        const settled = standard.filter((c) => !c.spawning && (c.ticksToLive ?? 1500) < 1200 && c.memory.at !== undefined);
        if (settled.length > 0) {
          settledSeen = settled.length;
          offTile = settled.filter((c) => c.pos.x !== c.memory.at!.x || c.pos.y !== c.memory.at!.y).length;
        }
      }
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
    // The last settled standard upgraders seen were each on their own
    // tile. (At the very end there may be none: a new level's building
    // comes before upgrading.)
    expect(settledSeen).toBeGreaterThanOrEqual(1);
    expect(offTile).toBe(0);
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
    // A hauler already on its way to the old container when the storage
    // appeared may finish that one trip.
    const settled = sim.time + 60;
    run(sim, kernel, 2500, () => {
      for (const creep of sim.creeps.filter((c) => c.my)) {
        const task = creep.memory.task;
        peak = Math.max(peak, storage.store!.energy);
        if (task?.t === "withdraw" && task.id === storage.id) drawn++;
        if (sim.time > settled && task?.t === "transfer" && oldBox && task.id === oldBox.id) refilledOld++;
      }
    });
    // Energy passed through it (builders spend it again on the new level's sites).
    expect(peak).toBeGreaterThan(0);
    // Creeps take from it, and nothing is put in the container it replaced.
    expect(drawn).toBeGreaterThan(0);
    expect(refilledOld).toBe(0);
    expect(Explain.explain(kernel, "Upgrade W24S27")).toMatch(new RegExp(`(${Tuning.EXCESS_RESERVE_ENERGY + Tuning.STORAGE_RESERVE_ENERGY} is kept as a reserve|rising by ${Tuning.RESERVE_FILL_PER_TICK} a tick to ${Tuning.EXCESS_RESERVE_ENERGY + Tuning.STORAGE_RESERVE_ENERGY})`));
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

  it("ranks the reserver before builders once a room it digs in is about to lose its reservation", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    sim.controller.level = 4;
    for (let i = 0; i < 20; i++) sim.addStructure("extension", 22 + (i % 10) * 2, 30 + Math.floor(i / 10) * 2, 50);
    const early: number[] = [];
    let cut = 0;
    let due = -1;
    run(sim, kernel, 6000, () => {
      if (due >= 0) return;
      const wish = Memory.colonies?.W24S27?.spawn?.["rsv:W23S27"];
      const reservation = sim.remoteControllers.get("W23S27")!.reservation;
      const digging = sim.creeps.some((c) => c.my && c.memory.role === "remoteMiner" && c.memory.out === "W23S27");
      const reserver = sim.creeps.some((c) => c.my && c.memory.role === "reserver");
      if (!cut) {
        // The usual renewal, ordered with the full margin to spare.
        if (wish && reservation?.username === "me" && reservation.ticksToEnd > 280) early.push(wish.priority);
        if (sim.time > 3000 && digging && !reserver && !wish && reservation?.username === "me" && reservation.ticksToEnd > 380) {
          // As after a long wait at a busy spawn: nearly run out.
          reservation.ticksToEnd = 40;
          cut = sim.time;
        }
        return;
      }
      if (wish && sim.time > cut + 1) due = wish.priority;
    });
    expect(cut).toBeGreaterThan(0);
    expect(early.length).toBeGreaterThan(0);
    expect(Math.max(...early)).toBe(Tuning.SPAWN_PRIORITY_RESERVER);
    expect(due).toBe(Tuning.SPAWN_PRIORITY_RESERVER_DUE);
    expect(Tuning.SPAWN_PRIORITY_RESERVER_DUE).toBeGreaterThan(Tuning.SPAWN_PRIORITY_BUILDER);
  }, 120000);

  it("leaves a room alone while the spawn is too small for two CLAIM parts", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 3000);
    expect(sim.spawned.some((n) => n.startsWith("reserver"))).toBe(false);
    expect(sim.remoteControllers.get("W23S27")!.reservation).toBeUndefined();
  }, 120000);
});
