import { describe, expect, it, vi } from "vitest";
import { Conduct } from "../../src/conduct/Conduct";
import { Tuning } from "../../src/config/Tuning";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { OutpostPlan } from "../../src/outposts/OutpostPlan";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimCreep, SimPos } from "../helpers/sim";

function newKernel(): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return kernel;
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

describe("a colony whose room has one source", () => {
  it("scouts next door, harvests there and brings the energy home", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 500);
    // A scout went to look, and what it saw is on record.
    expect(sim.spawned.some((n) => n.startsWith("scout"))).toBe(true);
    expect(Memory.intel!.W23S27.sources.length).toBe(2);
    const outposts = Memory.colonies!.W24S27.outposts!;
    expect(outposts.wanted).toBe(2);
    expect(outposts.sources.map((s) => s.room)).toEqual(["W23S27", "W23S27"]);

    // One miner per source; a successor may overlap with one about to
    // die. Counted over the run: at one given tick a first crew may have
    // aged out while its successors wait for an extension.
    const mined = new Set<string | undefined>();
    let haulers = 0;
    run(sim, kernel, 1600, () => {
      for (const c of Object.values(Game.creeps)) if (c.memory.role === "remoteMiner") mined.add(c.memory.src);
      haulers = Math.max(haulers, roles(sim).remoteHauler ?? 0);
    });
    expect(mined.size).toBe(2);
    expect(roles(sim).remoteMiner).toBeLessThanOrEqual(3);
    expect(haulers).toBeGreaterThanOrEqual(2);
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

  it("judges the candidates afresh only every few ticks while nothing they rest on changes", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 600);
    expect(roles(sim).remoteMiner ?? 0).toBeGreaterThan(0);
    const spy = vi.spyOn(OutpostPlan, "refusal");
    const ticks = new Set<number>();
    run(sim, kernel, 40, () => {
      if (spy.mock.calls.length > 0) ticks.add(sim.time);
      spy.mockClear();
    });
    spy.mockRestore();
    // Every REMOTE_JUDGE_TICKS, and when the list worked or the count
    // wanted changes: far from every tick.
    expect(ticks.size).toBeGreaterThan(0);
    expect(ticks.size).toBeLessThanOrEqual(40 / Tuning.REMOTE_JUDGE_TICKS + 4);
  });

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
    // Closed for an Invader only: the source keeps its place on the list.
    expect(Explain.explain(kernel, "Outposts W24S27")).toContain("Closed for an Invader until tick");
    expect(Memory.colonies!.W24S27.outposts!.sources.some((x) => x.room === "W23S27")).toBe(true);
    // The invader leaves; after the waiting time the colony returns.
    invader.hits = 0;
    run(sim, kernel, Tuning.REMOTE_AVOID_TICKS + 400);
    expect(sim.creeps.some((c) => c.my && (c.memory.role === "remoteMiner" || c.memory.role === "remoteHauler") && c.pos.roomName === "W23S27")).toBe(true);
  }, 60000);

  it("only steps out for an Invader: the miner waits just inside the next room, not at the spawn, and is back at its source soon after", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    const miner = sim.creeps.find((c) => c.my && c.memory.role === "remoteMiner" && c.pos.roomName === "W23S27")!;
    expect(miner).toBeDefined();
    const spawn = sim.structures.find((b) => b.structureType === "spawn")!;
    const invader = sim.addCreep("invader1", ["attack", "move"], 25, 25, "Invader", "W23S27");
    invader.hitsMax = invader.hits = 100000;
    run(sim, kernel, 150);
    // Out of the room, a few tiles from the edge, and it stays there.
    expect(miner.pos.roomName).toBe("W24S27");
    const edge = Math.min(miner.pos.x, 49 - miner.pos.x, miner.pos.y, 49 - miner.pos.y);
    expect(edge).toBeGreaterThanOrEqual(Tuning.REMOTE_WAIT_FROM_EDGE);
    expect(edge).toBeLessThan(Tuning.REMOTE_WAIT_FROM_EDGE + 4);
    expect(miner.pos.getRangeTo(spawn.pos), "not walked home to the spawn").toBeGreaterThan(8);
    const at = { x: miner.pos.x, y: miner.pos.y };
    run(sim, kernel, 20);
    expect({ x: miner.pos.x, y: miner.pos.y }).toEqual(at);
    // The Invader dies with nobody there to see it. The scout's look
    // reopens the room, and the miner is digging again well inside the
    // time the walk home and back would have taken.
    invader.hits = 0;
    const from = sim.time;
    let back = 0;
    for (let i = 0; i < 400 && !back; i++) {
      run(sim, kernel, 1);
      if (miner.pos.roomName === "W23S27" && miner.memory.task?.t === "mine") back = sim.time;
    }
    expect(back).toBeGreaterThan(0);
    expect(back - from).toBeLessThan(Tuning.REMOTE_AVOID_TICKS / 2);
  }, 60000);

  it("stays out of a room another player owns or has reserved", () => {
    for (const setup of ["owned", "reserved"]) {
      const sim = new Sim("W24S27");
      sim.addStructure("spawn", 30, 25, 300);
      sim.addSource(20, 20);
      sim.addRoom("W23S27", setup === "owned" ? { owner: "Neighbor" } : { reserver: "Neighbor" });
      sim.addSource(10, 25, "W23S27");
      const kernel = newKernel();
      run(sim, kernel, 800);
      expect(Memory.intel!.W23S27, setup).toBeDefined();
      expect(Memory.colonies!.W24S27.outposts!.sources, setup).toEqual([]);
      expect(roles(sim).remoteMiner, setup).toBeUndefined();
      expect(Explain.explain(kernel, "Outposts W24S27"), setup).toContain("W23S27: not used, Neighbor");
    }
  }, 60000);

  it("shares a source a peaceful player digs at: counts our part, and keeps out if they attacked us", () => {
    const build = (): Sim => {
      const sim = new Sim("W24S27");
      sim.addStructure("spawn", 30, 25, 300);
      sim.addSource(20, 20);
      sim.addRoom("W23S27", {});
      sim.addSource(10, 25, "W23S27");
      sim.addCreep("theirs", ["work", "carry", "move"], 11, 25, "Neighbor", "W23S27");
      return sim;
    };
    const sim = build();
    const kernel = newKernel();
    run(sim, kernel, 800);
    const [source] = Memory.colonies!.W24S27.outposts!.sources;
    expect(source.shared).toBe("Neighbor");
    expect(source.capacity).toBeLessThan(1500);
    expect(Explain.explain(kernel, "Outposts W24S27")).toContain("Neighbor digs there too");

    const hostile = build();
    const kernel2 = newKernel();
    run(hostile, kernel2, 3);
    Conduct.record("Neighbor", "W24S27", "attacked a creep", "creep");
    run(hostile, kernel2, 800);
    expect(Memory.colonies!.W24S27.outposts!.sources).toEqual([]);
    expect(Explain.explain(kernel2, "Outposts W24S27")).toContain("Neighbor, who attacked us, works there");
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

describe("an Invader that hits a harvester and is then killed", () => {
  it("closes the room only while it is there: its attack is not a player's", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    const victim = sim.creeps.find((c) => c.my && c.memory.role === "remoteMiner" && c.pos.roomName === "W23S27")!;
    const invader = sim.addCreep("invader1", ["attack", "move"], victim.pos.x, victim.pos.y + 1, "Invader", "W23S27");
    sim.remoteEvents.W23S27 = [{ event: 1, objectId: invader.id, data: { targetId: victim.id } }];
    kernel.tick();
    sim.step();
    expect(Memory.intel!.W23S27.danger).toBeGreaterThan(sim.time);
    expect(Memory.intel!.W23S27.dnpc).toBe(true);
    expect(Memory.intel!.W23S27.danger! - sim.time).toBeLessThanOrEqual(Tuning.REMOTE_AVOID_TICKS);
    // Killed while one of ours still sees the room: open again at once.
    invader.hits = 0;
    sim.remoteEvents.W23S27 = [];
    // Well inside the waiting time: whoever of ours sees the room next
    // (the crew still there, or the scout sent to look) reopens it.
    let open = false;
    for (let i = 0; i < 150 && !open; i++) {
      run(sim, kernel, 1);
      open = Memory.intel!.W23S27.danger === undefined;
    }
    expect(open).toBe(true);
    expect(Conduct.stanceOf("Invader")).not.toBe("hostile");
  }, 60000);
});

describe("a closed remote room is looked at by a scout and reopened when clear", () => {
  const crewThere = (sim: Sim): boolean => sim.creeps.some((c) => c.my && (c.memory.role === "remoteMiner" || c.memory.role === "remoteHauler") && c.pos.roomName === "W23S27");

  it("goes back soon after an Invader that nobody saw die, without waiting the time out", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    const invader = sim.addCreep("invader1", ["attack", "move"], 25, 25, "Invader", "W23S27");
    invader.hitsMax = invader.hits = 100000;
    run(sim, kernel, 60);
    expect(Memory.intel!.W23S27.danger).toBeGreaterThan(sim.time);
    // It dies of age with none of ours there to see it.
    invader.hits = 0;
    const from = sim.time;
    let open = 0;
    for (let i = 0; i < 300 && !open; i++) {
      run(sim, kernel, 1);
      if (Memory.intel!.W23S27.danger === undefined) open = sim.time;
    }
    expect(sim.spawned.some((n) => n.startsWith("scout"))).toBe(true);
    expect(open).toBeGreaterThan(0);
    expect(open - from).toBeLessThan(Tuning.REMOTE_AVOID_TICKS / 2);
    expect(Explain.explain(kernel, "Scout W24S27")).toContain("W23S27 is open again");
    run(sim, kernel, 300);
    expect(crewThere(sim)).toBe(true);
  }, 60000);

  it("stays out while a hostile player's raider is seen, and reopens once the room and those next to it are clear", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    Conduct.record("Neighbor", "W24S27", "attacked a creep", "creep");
    const raider = sim.addCreep("raider", ["ranged_attack", "move"], 40, 40, "Neighbor", "W23S27");
    raider.hitsMax = raider.hits = 100000;
    run(sim, kernel, 250);
    // Seen by the scout: still closed, and the crew stays home.
    expect(Memory.intel!.W23S27.danger).toBeGreaterThan(sim.time);
    expect(crewThere(sim)).toBe(false);
    expect(Explain.explain(kernel, "Scout W24S27")).toContain("W23S27");
    raider.hits = 0;
    const from = sim.time;
    let open = 0;
    for (let i = 0; i < 700 && !open; i++) {
      run(sim, kernel, 1);
      if (Memory.intel!.W23S27.danger === undefined) open = sim.time;
    }
    expect(open).toBeGreaterThan(0);
    expect(open - from).toBeLessThan(Tuning.REMOTE_AVOID_PLAYER_TICKS);
    run(sim, kernel, 300);
    expect(crewThere(sim)).toBe(true);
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

describe("a remote miner whose source was given up", () => {
  it("leaves it and digs at the source it is moved to, so that source is not left without a miner", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    const miners = (): SimCreep[] => sim.creeps.filter((c) => c.my && c.memory.role === "remoteMiner" && !c.spawning);
    let moved: SimCreep | undefined;
    let arrived = false;
    run(sim, kernel, 6000, () => {
      const sources = Memory.colonies?.W24S27?.outposts?.sources ?? [];
      // Both containers stand: nothing but the move ends a digging task.
      const boxes = sim.structures.filter((x) => x.structureType === "container" && x.pos.roomName === "W23S27" && x.hits > x.hitsMax * 0.9).length;
      if (!moved && sources.length === 2 && boxes === 2) {
        const first = miners().find((c) => c.memory.src === sources[0].id && c.memory.task?.t === "mine");
        const second = miners().find((c) => c.memory.src === sources[1].id && c.memory.task?.t === "mine" && c.ticksToLive > 400);
        if (first && second) {
          // The first source loses its miner; the second miner's source
          // is no longer in the plan.
          first.ticksToLive = 1;
          second.memory.src = "given-up";
          moved = second;
        }
      }
      // Either planned source will do: both lost their miner at once.
      if (moved && moved.memory.src !== "given-up" && moved.memory.task?.t === "mine" && moved.memory.task.id === moved.memory.src) arrived = true;
    });
    expect(moved).toBeDefined();
    expect(arrived).toBe(true);
  }, 120000);
});

describe("remote haulers after sources changed", () => {
  it("moves a hauler from a source with too many to one with too few", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    let skewed = 0;
    let evened = 0;
    let alive: string[] = [];
    run(sim, kernel, 5000, () => {
      const sources = Memory.colonies?.W24S27?.outposts?.sources ?? [];
      const haulers = sim.creeps.filter((c) => c.my && c.memory.role === "remoteHauler" && c.memory.req?.startsWith("rhaul:"));
      const on = (id: string): SimCreep[] => haulers.filter((c) => c.memory.src === id);
      if (!skewed && sim.time > 2500 && sources.length === 2 && on(sources[0].id).length >= 1 && on(sources[1].id).length >= 1) {
        // As after a source left and rejoined the plan: all on one source.
        for (const c of on(sources[1].id)) {
          c.memory.src = sources[0].id;
          c.memory.out = sources[0].room;
          c.memory.req = `rhaul:${sources[0].id}`;
        }
        skewed = sim.time;
        alive = haulers.map((c) => c.name);
      }
      if (skewed && !evened && sim.time > skewed && sim.time < skewed + 300 && sources.length === 2 && on(sources[1].id).some((c) => alive.includes(c.name))) evened = sim.time;
    });
    expect(skewed).toBeGreaterThan(0);
    // One of the haulers that were alive then went over, not a new one.
    expect(evened).toBeGreaterThan(0);
  }, 120000);
});

describe("a remote source that is dug with no hauler left", () => {
  it("gets its first hauler before builders and reservers, and later ones at the usual rank", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    let usual = -1;
    let lost = "";
    let missing = -1;
    let road: number | undefined;
    run(sim, kernel, 5000, () => {
      if (missing >= 0) return;
      const colony = Memory.colonies?.W24S27;
      const sources = colony?.outposts?.sources ?? [];
      const crew = (role: string, id: string): SimCreep[] => sim.creeps.filter((c) => c.my && c.memory.role === role && c.memory.src === id);
      if (!lost && sim.time > 2500) {
        const source = sources.find((x) => crew("remoteMiner", x.id).some((c) => c.memory.task?.t === "mine" && c.ticksToLive > 600) && crew("remoteHauler", x.id).length > 0);
        if (!source) return;
        usual = colony!.spawn[`rhaul:${source.id}`]?.priority ?? -1;
        for (const c of crew("remoteHauler", source.id)) c.ticksToLive = 1;
        lost = source.id;
        return;
      }
      if (lost && crew("remoteHauler", lost).length === 0 && crew("remoteMiner", lost).length > 0) {
        missing = colony!.spawn[`rhaul:${lost}`]?.priority ?? -1;
        // The road hauler, where there is one, ranks the same: on a
        // paved source it is often the only hauler.
        road = colony!.spawn[`rroad:${lost}`]?.priority;
      }
    });
    expect(road).toBe(missing);
    expect(lost).not.toBe("");
    expect(usual).toBeGreaterThanOrEqual(Tuning.SPAWN_PRIORITY_REMOTE_HAULER);
    expect(usual).toBeLessThan(Tuning.SPAWN_PRIORITY_BUILDER);
    expect(missing).toBeGreaterThan(Tuning.SPAWN_PRIORITY_BUILDER);
    expect(missing).toBeLessThan(Tuning.SPAWN_PRIORITY_REMOTE_MINER_MISSING + 1);
  }, 120000);
});

describe("surplus remote crew", () => {
  it("is taken apart at the spawn instead of standing idle, and its energy comes back", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    let marked = "";
    run(sim, kernel, 3500, () => {
      const crew = sim.creeps.filter((c) => c.my && c.memory.role === "remoteHauler" && !c.spawning && c.ticksToLive > 900);
      if (!marked && sim.time > 2000 && crew.length > 0) {
        // As when its source was given up and no other source lacks a hauler.
        crew[0].memory.retired = true;
        marked = crew[0].name;
      }
    });
    expect(marked).not.toBe("");
    expect(sim.recycled).toContain(marked);
    expect(Explain.explain(kernel, "Outposts W24S27")).toMatch(/Took .* apart at the spawn \(surplus/);
  }, 120000);
});

describe("a room without storage where energy piles up unused", () => {
  it("winds its weakest remote source down and takes nobody apart for it", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    const young = sim.creeps.filter((c) => c.my && c.memory.role?.startsWith("remote") && c.ticksToLive > 600).map((c) => c.name);
    expect(young.length).toBeGreaterThan(0);
    let scrapped = 0;
    let said = false;
    run(sim, kernel, 300, () => {
      sim.drop(new SimPos(27, 27, "W24S27"), 9000);
      for (const c of sim.creeps) if (young.includes(c.name) && c.memory.retired) scrapped++;
      if (Explain.explain(kernel, "Outposts W24S27").includes("it is wound down while energy lies unused")) said = true;
    });
    expect(said).toBe(true);
    expect(scrapped).toBe(0);
    expect(Memory.colonies!.W24S27.outposts!.sources.length).toBe(2);
  });
});

describe("an old remote hauler away from home", () => {
  it("turns for home with what it has instead of waiting for a full load, and does not die loaded", () => {
    const sim = oneSourceRoom();
    const kernel = newKernel();
    let lost = 0;
    let turned = false;
    const last = new Map<string, number>();
    run(sim, kernel, 4500, () => {
      for (const c of sim.creeps) {
        if (!c.my || c.memory.role !== "remoteHauler") continue;
        // Its load on its last tick alive, unless the spawn takes it apart.
        last.set(c.name, c.ticksToLive === 1 ? c.store.energy : 0);
        if (c.memory.retired && c.pos.roomName !== "W24S27" && c.store.energy > 0) turned = true;
      }
      for (const [name, load] of last) {
        if (!sim.creeps.some((c) => c.name === name)) {
          lost += load;
          last.delete(name);
        }
      }
    });
    expect(lost).toBe(0);
    expect(turned).toBe(true);
  });
});

describe("a room a league member works, outside the agreed rooms", () => {
  it("is noted with their workers and left to them, also after their miner stepped away from the source", () => {
    const sim = new Sim("W24S27", { schema: Tuning.SCHEMA_VERSION, agreed: ["W24S27"] });
    sim.addStructure("spawn", 30, 25, 300);
    sim.addSource(20, 20);
    sim.addRoom("W23S27", {});
    sim.addSource(10, 25, "W23S27");
    // Their miner stands well away from the source, as when an Invader drove it off.
    sim.addCreep("theirs", ["work", "work", "move"], 30, 30, "Friend", "W23S27");
    const kernel = newKernel();
    run(sim, kernel, 3);
    Conduct.league("Friend");
    run(sim, kernel, 900);
    expect(Memory.intel!.W23S27.seen?.Friend).toBeGreaterThan(0);
    expect(Memory.colonies!.W24S27.outposts!.sources).toEqual([]);
    expect(Explain.explain(kernel, "Outposts W24S27")).toContain("masked for our ally Friend");
  }, 60000);
});
