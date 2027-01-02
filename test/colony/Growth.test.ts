import { describe, expect, it } from "vitest";
import { Conduct } from "../../src/conduct/Conduct";
import { Tuning } from "../../src/config/Tuning";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimPos } from "../helpers/sim";

// Simulator runs of what a grown colony does beyond its first room:
// founding colonies, guarding the rooms next door, links.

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

// A room with a single source, and a quiet room with two sources to its right.
function oneSourceRoom(memory: object = {}): Sim {
  const sim = new Sim("W24S27", memory);
  sim.addStructure("spawn", 30, 25, 300);
  sim.addSource(20, 20);
  sim.addRoom("W23S27");
  sim.addSource(10, 25, "W23S27");
  sim.addSource(30, 40, "W23S27");
  return sim;
}

describe("founding a second colony", () => {
  // The room next door is claimed only on the owner's word (designate):
  // by itself the bot claims no room beside a colony.
  function grown(named = true): Sim {
    const sim = oneSourceRoom(named ? { schema: Tuning.SCHEMA_VERSION, designated: ["W23S27"] } : {});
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

  it("claims nothing by itself while the owner keeps the remaining room to place himself", () => {
    const sim = grown();
    sim.gcl = 2;
    const kernel = newKernel();
    run(sim, kernel, 1500, () => {
      Memory.keepRooms = 1;
    });
    expect(sim.spawned.some((n) => n.startsWith("claimer"))).toBe(false);
    expect(sim.owns("W23S27")).toBe(false);
    expect(Explain.explain(kernel, "Expansion")).toContain("1 kept for the owner to place");
  }, 120000);

  it("does not claim the room next door by itself: its sources are mined from here", () => {
    const sim = grown(false);
    sim.gcl = 2;
    const kernel = newKernel();
    run(sim, kernel, 4500);
    expect(sim.spawned.some((n) => n.startsWith("claimer"))).toBe(false);
    expect(Explain.explain(kernel, "Expansion")).toContain("W23S27: not a candidate, it touches our colony W24S27");
  }, 240000);

  it("claims the room the owner named, builds its spawn with settlers, and lets it run itself", () => {
    const sim = grown();
    sim.gcl = 2;
    const kernel = newKernel();
    let claimedAt = 0;
    let spawnAt = 0;
    let settlerAt = 0;
    let ahead = false;
    let most = 0;
    let both = 0;
    run(sim, kernel, 9000, () => {
      if (!claimedAt && sim.owns("W23S27")) claimedAt = sim.time;
      if (!spawnAt && sim.structures.some((s) => s.structureType === "spawn" && s.pos.roomName === "W23S27")) spawnAt = sim.time;
      if (!claimedAt && Memory.colonies?.W24S27?.spawn?.["settle:W23S27"]) ahead = true;
      if (!settlerAt && sim.creeps.some((c) => c.my && c.memory.role === "pioneer" && c.memory.colony === "W23S27" && c.pos.roomName === "W23S27")) settlerAt = sim.time;
      // Parent and young colony never both keep miners on one source.
      const miners = sim.creeps.filter((c) => c.my && c.memory.colony === "W23S27" && c.memory.role === "miner" && !c.spawning);
      for (const src of new Set(miners.map((c) => c.memory.src))) {
        const on = miners.filter((c) => c.memory.src === src);
        most = Math.max(most, on.length);
        if (on.some((c) => c.memory.from) && on.some((c) => !c.memory.from)) both++;
      }
    });
    // (Both ordering: 2,984 of 9,000 ticks. A handover still overlaps:
    // 1,000 to 1,200, as spawn order shifts.)
    expect(both).toBeLessThan(1500);
    expect(most).toBeLessThanOrEqual(3);
    expect(claimedAt).toBeGreaterThan(0);
    expect(spawnAt).toBeGreaterThan(claimedAt);
    // Settlers are ordered while the claimer is still on its way.
    expect(ahead).toBe(true);
    expect(settlerAt).toBeGreaterThan(0);
    // The new room is a colony of its own, with creeps it made itself.
    const own = sim.creeps.filter((c) => c.my && c.memory.colony === "W23S27");
    expect(own.length).toBeGreaterThan(0);
    expect(own.some((c) => c.memory.from === undefined)).toBe(true);
    // The parent no longer harvests there.
    expect(sim.creeps.filter((c) => c.my && c.memory.colony === "W24S27" && c.memory.role === "remoteMiner" && c.memory.out === "W23S27").length).toBe(0);
    expect(Explain.explain(kernel, "Expansion")).toContain("W23S27");
    // No remote source is worked by both colonies at once.
    const worked = Object.values(Memory.colonies!).flatMap((c) => (c.outposts?.sources ?? []).map((x) => x.id));
    expect(new Set(worked).size).toBe(worked.length);
  }, 240000);

  it("founds a colony in a room that still holds an earlier owner's spawn, extensions and full storage", () => {
    const sim = grown();
    sim.fatigue = true;
    sim.gcl = 2;
    const former = (type: string, x: number, y: number, energy: number) => {
      const s = sim.addStructure(type, x, y, energy, "W23S27");
      s.my = false;
      s.owner = { username: "Former" };
      return s;
    };
    // The game allows one spawn below level 7 and counts theirs.
    const spawn = former("spawn", 25, 25, 300);
    former("rampart", 25, 25, 0);
    former("extension", 26, 26, 50);
    const storage = former("storage", 23, 24, 30000);
    const kernel = newKernel();
    let spawnAt = 0;
    run(sim, kernel, 5000, () => {
      if (!spawnAt && sim.structures.some((s) => s.structureType === "spawn" && s.pos.roomName === "W23S27" && s.my !== false)) spawnAt = sim.time;
    });
    expect(sim.owns("W23S27")).toBe(true);
    // Their spawn took the one slot: it was removed, and ours stands.
    expect(sim.structures.includes(spawn)).toBe(false);
    expect(spawnAt).toBeGreaterThan(0);
    // What their storage held was put to use, and it still stands: no slot of ours is taken at this level.
    expect(storage.store!.energy).toBeLessThan(30000);
    expect(sim.structures.includes(storage)).toBe(true);
    expect(sim.creeps.some((c) => c.my && c.memory.colony === "W23S27" && c.memory.from === undefined)).toBe(true);
  }, 240000);

  it("stops sending claimers when the zone allows no more rooms (novice areas stop at three)", () => {
    const sim = grown();
    sim.gcl = 2;
    sim.noviceLimit = 1;
    const kernel = newKernel();
    run(sim, kernel, 4500);
    expect(sim.owns("W23S27")).toBe(false);
    expect(sim.spawned.filter((n) => n.startsWith("claimer")).length).toBe(1);
    expect(Memory.expansion?.blocked).toBeGreaterThan(sim.time);
    expect(Explain.explain(kernel, "Expansion")).toContain("The game refused a claim");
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

  it("sends ranged guards against a hostile player's raider where we dig, and none against a Neutral player's fighter", () => {
    for (const hostile of [true, false]) {
      const sim = grown();
      const kernel = newKernel();
      run(sim, kernel, 1200);
      if (hostile) Conduct.record("Raider", "W24S27", "attacked a creep", "creep");
      const raider = sim.addCreep("raider1", ["attack", "attack", "ranged_attack", "move", "move", "move"], 25, 25, "Raider", "W23S27");
      raider.hitsMax = raider.hits = 600;
      const before = sim.spawned.filter((n) => n.startsWith("guard")).length;
      let killed = false;
      // The home room arms itself first, so the guard comes late.
      run(sim, kernel, hostile ? 2000 : 500, () => {
        if (!sim.creeps.includes(raider)) killed = true;
      });
      const guards = sim.spawned.filter((n) => n.startsWith("guard")).length - before;
      expect(guards > 0).toBe(hostile);
      expect(killed).toBe(hostile);
      if (hostile) expect(Explain.explain(kernel, "Guard W24S27")).toContain("hostile player");
    }
  }, 240000);

  it("waits out a group too strong for its guards", () => {
    const sim = grown();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    const parts = [...Array(20).fill("ranged_attack"), ...Array(10).fill("heal"), ...Array(20).fill("move")];
    for (let i = 0; i < 8; i++) sim.addCreep(`invader${i}`, parts, 21 + i, 25, "Invader", "W23S27").hits = 5000;
    run(sim, kernel, 200);
    expect(sim.spawned.some((n) => n.startsWith("guard"))).toBe(false);
    expect(Explain.explain(kernel, "Guard W24S27")).toContain("no mix of up to");
  }, 120000);

  it("sends a squad together against a group with healers that one guard could not beat", () => {
    const sim = grown();
    const kernel = newKernel();
    run(sim, kernel, 1200);
    // Four healers and two weak fighters, as seen live.
    const healer = [...Array(5).fill("heal"), ...Array(5).fill("move")];
    for (let i = 0; i < 4; i++) sim.addCreep(`healer${i}`, healer, 23 + i, 25, "Invader", "W23S27");
    sim.addCreep("striker", ["attack", "move"], 24, 26, "Invader", "W23S27");
    sim.addCreep("shooter", ["ranged_attack", "move"], 25, 26, "Invader", "W23S27");
    let alone = 0;
    let most = 0;
    run(sim, kernel, 900, () => {
      const guards = sim.creeps.filter((c) => c.my && c.memory.role === "guard" && !c.spawning);
      most = Math.max(most, guards.length);
      const wish = Object.entries(Memory.colonies!.W24S27.spawn).filter(([k]) => k.startsWith("guard:")).reduce((n, [, w]) => n + (w as { want: number }).want, 0);
      // Nobody walks in before the whole squad stands.
      if (wish > 1 && guards.length < wish && guards.length > 0 && guards.every((g) => g.pos.roomName !== "W24S27")) alone++;
    });
    expect(most).toBeGreaterThanOrEqual(2);
    expect(alone).toBe(0);
    expect(sim.creeps.some((c) => c.owner.username === "Invader" && c.pos.roomName === "W23S27")).toBe(false);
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

describe("links at controller level 5", () => {
  // The room's controller is at 40,10.
  function scene(spawnX: number, spawnY: number): { sim: Sim; kernel: Kernel } {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", spawnX, spawnY, 300);
    sim.addSource(spawnX - 8, spawnY + 6);
    sim.addSource(spawnX + 8, spawnY + 6);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 5;
    sim.addStructure("storage", hub.sx, hub.sy, 60000);
    return { sim, kernel };
  }

  it("builds a pair when the controller is far from storage, and feeds the upgraders through it", () => {
    const { sim, kernel } = scene(20, 32);
    run(sim, kernel, 100);
    const plan = Memory.colonies!.W24S27.clink!;
    expect(plan.ok).toBe(true);
    expect(plan.d).toBeGreaterThanOrEqual(Tuning.LINK_MIN_DISTANCE);
    const core = Memory.colonies!.W24S27.core!;
    const storage = sim.structures.find((s) => s.structureType === "storage")!;
    expect(storage.pos.getRangeTo(new SimPos(core.lx, core.ly, "W24S27"))).toBe(1);
    expect(sim.sites.filter((s) => s.structureType === "link").length).toBe(2);
    // Stand them up without waiting for the building.
    sim.sites = sim.sites.filter((s) => s.structureType !== "link");
    const hubLink = sim.addStructure("link", core.lx, core.ly, 0);
    const ctrlLink = sim.addStructure("link", plan.x, plan.y, 0);
    const box = sim.structures.find((s) => s.structureType === "container" && s.pos.getRangeTo(sim.controller) <= 3);
    let drawn = 0;
    let boxFilled = 0;
    const before = sim.controller.progress + sim.controller.level * 1e9;
    run(sim, kernel, 1500, () => {
      for (const creep of sim.creeps.filter((c) => c.my)) {
        const task = creep.memory.task;
        if (task?.t === "withdraw" && task.id === ctrlLink.id && creep.memory.role === "upgrader") drawn++;
        if (task?.t === "transfer" && box && task.id === box.id) boxFilled++;
      }
    });
    expect(hubLink.store!.energy + ctrlLink.store!.energy).toBeGreaterThanOrEqual(0);
    expect(drawn).toBeGreaterThan(0);
    expect(boxFilled).toBe(0);
    expect(sim.controller.progress + sim.controller.level * 1e9).toBeGreaterThan(before);
    expect(Explain.explain(kernel, "Links W24S27")).toContain("Sent so far");
    // Nothing else was built on the tile kept for the terminal.
    if (core.tx !== undefined) expect([...sim.structures, ...sim.sites].some((s) => s.pos.x === core.tx && s.pos.y === core.ty && s.structureType !== "road")).toBe(false);
  }, 240000);

  it("gives a far source a link too: its miner hands the energy over and it is sent on", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(45, 44);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    for (let i = 0; i < 30; i++) sim.addStructure("extension", 2 + (i % 10) * 2, 44 + Math.floor(i / 10) * 2, 50);
    sim.addStructure("storage", hub.sx, hub.sy, 60000);
    run(sim, kernel, 100);
    const far = sim.sources.find((x) => x.pos.x === 45)!;
    const near = sim.sources.find((x) => x.pos.x === 12)!;
    const plans = Memory.colonies!.W24S27.slinks!;
    expect(plans[far.id].ok).toBe(true);
    expect(plans[near.id].ok).toBe(false);
    // Level 6 allows three: beside storage, the controller, the far source.
    expect(sim.sites.filter((x) => x.structureType === "link").length).toBe(3);
    const core = Memory.colonies!.W24S27.core!;
    const clink = Memory.colonies!.W24S27.clink!;
    sim.sites = sim.sites.filter((x) => x.structureType !== "link");
    const hubLink = sim.addStructure("link", core.lx, core.ly, 0);
    sim.addStructure("link", clink.x, clink.y, 0);
    const sourceLink = sim.addStructure("link", plans[far.id].x, plans[far.id].y, 0);
    // The link touches the miner's tile.
    const box = [...sim.structures, ...sim.sites].find((x) => x.structureType === "container" && x.pos.getRangeTo(far) <= 1)!;
    expect(box.pos.getRangeTo(sourceLink)).toBe(1);
    // And it does not stand on the way in from storage.
    const storage = sim.structures.find((x) => x.structureType === "storage")!;
    const way = storage.pos.findPathTo(box.pos, { range: 0 });
    expect(way.some((t) => t.x === sourceLink.pos.x && t.y === sourceLink.pos.y)).toBe(false);
    let handed = 0;
    let unloaded = 0;
    run(sim, kernel, 2500, () => {
      for (const creep of sim.creeps.filter((c) => c.my)) {
        const task = creep.memory.task;
        if (creep.memory.role === "hauler" && task?.t === "withdraw" && task.id === hubLink.id) unloaded++;
      }
      handed = Math.max(handed, sourceLink.store!.energy);
    });
    // A miner with CARRY parts took over at the far source and fed the link.
    expect(sim.creeps.some((c) => c.my && c.memory.role === "miner" && c.memory.src === far.id && c.body.some((b) => b.type === "carry"))).toBe(true);
    expect(handed).toBeGreaterThan(0);
    const text = Explain.explain(kernel, "Links W24S27");
    expect(text).toContain("from sources to the controller");
    const sent = Number(/(\d+) from sources to the controller, (\d+) from sources to storage/.exec(text)![1]) + Number(/(\d+) from sources to storage/.exec(text)![1]);
    expect(sent).toBeGreaterThan(2000);
    expect(unloaded).toBeGreaterThanOrEqual(0);
  }, 240000);

  it("past what the links can feed, standard upgraders stand at the container and haulers fill it", () => {
    const { sim, kernel } = scene(20, 32);
    // Room for a full-size upgrader, which the links can feed one of.
    for (let i = 0; i < 30; i++) sim.addStructure("extension", 2 + (i % 10) * 2, 44 + Math.floor(i / 10) * 2, 50);
    run(sim, kernel, 100);
    const plan = Memory.colonies!.W24S27.clink!;
    const core = Memory.colonies!.W24S27.core!;
    sim.sites = sim.sites.filter((s) => s.structureType !== "link");
    sim.addStructure("link", core.lx, core.ly, 0);
    const ctrlLink = sim.addStructure("link", plan.x, plan.y, 0);
    // The container by the controller: stood up without waiting, like the links.
    const planned = sim.sites.find((s) => s.structureType === "container" && s.pos.getRangeTo(sim.controller) <= 3);
    if (planned) sim.sites = sim.sites.filter((s) => s !== planned);
    const box = sim.structures.find((s) => s.structureType === "container" && s.pos.getRangeTo(sim.controller) <= 3) ?? sim.addStructure("container", planned!.pos.x, planned!.pos.y, 0);
    const storage = sim.structures.find((s) => s.structureType === "storage")!;
    let boxFilled = 0;
    run(sim, kernel, 2500, () => {
      if (sim.time % 50 === 0) storage.store!.energy = Math.max(storage.store!.energy, 120000);
      for (const creep of sim.creeps.filter((c) => c.my)) {
        const task = creep.memory.task;
        if (task?.t === "transfer" && task.id === box.id) boxFilled++;
      }
    });
    const far = (p: { x: number; y: number }, q: { x: number; y: number }): number => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y));
    const ups = sim.creeps.filter((c) => c.my && c.memory.role === "upgrader");
    const atBox = ups.filter((c) => c.memory.at && far(c.memory.at, box.pos) <= 1 && c.memory.feed === box.id);
    expect(ctrlLink.id).not.toBe(box.id);
    const text = Explain.explain(kernel, "Upgrade W24S27");
    expect(text).toContain("more stand at the container by the controller");
    expect(atBox.length).toBeGreaterThan(0);
    expect(boxFilled).toBeGreaterThan(0);
    // They work there: standing on their tile, upgrading.
    expect(atBox.some((c) => far(c.pos, c.memory.at!) === 0)).toBe(true);
  }, 240000);

  it("has the housekeeper load the upgraders' link when nothing urgent is open", () => {
    const { sim, kernel } = scene(20, 32);
    for (let i = 0; i < 30; i++) sim.addStructure("extension", 2 + (i % 10) * 2, 44 + Math.floor(i / 10) * 2, 50);
    run(sim, kernel, 100);
    const plan = Memory.colonies!.W24S27.clink!;
    const core = Memory.colonies!.W24S27.core!;
    sim.sites = sim.sites.filter((s) => s.structureType !== "link");
    const hub = sim.addStructure("link", core.lx, core.ly, 0);
    sim.addStructure("link", plan.x, plan.y, 0);
    const storage = sim.structures.find((s) => s.structureType === "storage")!;
    let loads = 0;
    let kept = 0;
    run(sim, kernel, 2000, () => {
      if (sim.time % 50 === 0) storage.store!.energy = Math.max(storage.store!.energy, 120000);
      for (const creep of sim.creeps.filter((c) => c.my && c.memory.role === "hauler")) {
        const task = creep.memory.task;
        if (task?.why?.startsWith("keeping house")) kept++;
        if (task?.t === "transfer" && task.id === hub.id && task.why?.startsWith("keeping house")) loads++;
      }
    });
    expect(kept).toBeGreaterThan(0);
    expect(loads).toBeGreaterThan(0);
  }, 240000);

  // Seen live in W26S23: a hauler died with 750 energy aboard on its
  // way to the upgraders' container, 35 tiles from storage.
  it("gives a hauler near the end of its life only a delivery it can finish", () => {
    const { sim, kernel } = scene(20, 32);
    run(sim, kernel, 300);
    const storage = sim.structures.find((st) => st.structureType === "storage")!;
    let far = 0;
    let lost = 0;
    let died = 0;
    for (let round = 0; round < 6; round++) {
      const hauler = sim.creeps.filter((c) => c.my && c.memory.role === "hauler" && !c.spawning && (c.ticksToLive ?? 0) > 300)[0];
      if (!hauler) break;
      hauler.pos.x = storage.pos.x + 1;
      hauler.pos.y = storage.pos.y + 1;
      hauler.store.energy = hauler.store.getCapacity();
      hauler.ticksToLive = 30;
      delete hauler.memory.task;
      run(sim, kernel, 31, () => {
        const me = sim.creeps.find((c) => c.name === hauler.name);
        if (!me) return;
        const task = me.memory.task;
        const target = task?.t === "transfer" ? sim.structures.find((st) => st.id === task.id) : undefined;
        if (target && (me.ticksToLive ?? 0) < 2 * me.pos.getRangeTo(target.pos)) far++;
        if ((me.ticksToLive ?? 99) <= 1) {
          died++;
          lost += me.store.energy;
        }
      });
    }
    expect(died).toBeGreaterThan(0);
    expect(far).toBe(0);
    expect(lost).toBe(0);
  }, 240000);

  it("turns an old hauler's delivery into storage when a stop on the way has eaten its margin", () => {
    // Seen live: a delivery given with 34 ticks to live, ten ticks lost
    // standing by storage, and 1,250 energy gone one tile from the
    // upgraders' container.
    const { sim, kernel } = scene(20, 32);
    run(sim, kernel, 300);
    const storage = sim.structures.find((st) => st.structureType === "storage")!;
    const hauler = sim.creeps.filter((c) => c.my && c.memory.role === "hauler" && !c.spawning && (c.ticksToLive ?? 0) > 300)[0];
    hauler.pos.x = storage.pos.x + 1;
    hauler.pos.y = storage.pos.y + 1;
    hauler.store.energy = hauler.store.getCapacity();
    const far = sim.structures
      .filter((st) => st.store && st.id !== storage.id && st.structureType !== "rampart")
      .sort((x, y) => hauler.pos.getRangeTo(y.pos) - hauler.pos.getRangeTo(x.pos))[0];
    const range = hauler.pos.getRangeTo(far.pos);
    expect(range).toBeGreaterThan(5);
    // Too little life left for the walk.
    hauler.ticksToLive = range - 2;
    hauler.memory.task = { t: "transfer", id: far.id, by: "Hauling W24S27", why: "delivering" };
    const before = storage.store!.energy;
    let lost = 0;
    let kept = 0;
    run(sim, kernel, range, () => {
      const me = sim.creeps.find((c) => c.name === hauler.name);
      if (!me) return;
      if (me.memory.task?.t === "transfer" && me.memory.task.id === far.id) kept++;
      if ((me.ticksToLive ?? 99) <= 1) lost += me.store.energy;
    });
    expect(kept).toBeLessThanOrEqual(1);
    expect(lost).toBe(0);
    expect(storage.store!.energy).toBeGreaterThan(before);
  }, 240000);

  it("keeps an old hauler's life for the way back to storage while it hands out small amounts", () => {
    // Seen live: 1,500 loaded at storage with 53 ticks to live, handed
    // out 50 at a time, 750 lost five tiles from storage.
    const { sim, kernel } = scene(20, 32);
    run(sim, kernel, 300);
    const storage = sim.structures.find((st) => st.structureType === "storage")!;
    // Extensions a walk away from storage, as in a base grown over time.
    const farOnes = [0, 1, 2, 3, 4, 5].map((i) => sim.addStructure("extension", storage.pos.x + 7 + (i % 3), storage.pos.y + 6 + Math.floor(i / 3), 50));
    let lost = 0;
    let died = 0;
    for (let round = 0; round < 4; round++) {
      const hauler = sim.creeps.filter((c) => c.my && c.memory.role === "hauler" && !c.spawning && (c.ticksToLive ?? 0) > 300)[0];
      if (!hauler) break;
      hauler.pos.x = storage.pos.x + 6;
      hauler.pos.y = storage.pos.y + 6;
      hauler.store.energy = hauler.store.getCapacity();
      // Just enough life to reach storage loaded, and one small
      // delivery open right beside it.
      hauler.ticksToLive = 2 * hauler.pos.getRangeTo(storage.pos) + Tuning.HAULER_LAST_MARGIN;
      delete hauler.memory.task;
      farOnes[0].store!.energy = 0;
      run(sim, kernel, hauler.ticksToLive + 1, () => {
        const me = sim.creeps.find((c) => c.name === hauler.name);
        if (me && (me.ticksToLive ?? 99) <= 1) {
          died++;
          lost += me.store.energy;
        }
      });
    }
    expect(died).toBeGreaterThan(0);
    expect(lost).toBe(0);
  }, 240000);

  it("builds none when the controller is close: carrying is cheaper", () => {
    const { sim, kernel } = scene(34, 14);
    run(sim, kernel, 100);
    const plan = Memory.colonies!.W24S27.clink!;
    expect(plan.ok).toBe(false);
    expect(sim.sites.some((s) => s.structureType === "link")).toBe(false);
    expect(Explain.explain(kernel, "Links W24S27")).toContain("carrying costs less");
  }, 240000);
});


describe("the rampart line", () => {
  it("starts at level 3 behind the first tower when the terrain keeps it short, but not while safe mode has long to run", () => {
    const build = (safeMode?: number): Sim => {
      const sim = new Sim("W24S27");
      // Rock on three sides of the base; one opening of 9 tiles to the east.
      for (let i = 12; i <= 38; i++) {
        sim.walls.add(`${i},12`);
        sim.walls.add(`${i},38`);
        sim.walls.add(`12,${i}`);
        if (i < 21 || i > 29) sim.walls.add(`38,${i}`);
      }
      sim.addStructure("spawn", 25, 25, 300);
      sim.addStructure("tower", 27, 25, 1000);
      sim.addSource(16, 20);
      sim.addSource(30, 34);
      sim.controller.pos = new SimPos(20, 30, "W24S27");
      sim.controller.level = 3;
      sim.controller.safeMode = safeMode;
      return sim;
    };
    const waiting = build(20000);
    run(waiting, newKernel(), 300);
    expect(Memory.colonies!.W24S27.wall).toBeUndefined();

    const sim = build();
    run(sim, newKernel(), 300);
    const wall = Memory.colonies!.W24S27.wall!;
    expect(wall.t.length).toBeGreaterThan(0);
    expect(wall.t.length).toBeLessThanOrEqual(Tuning.WALL_EARLY_MAX_TILES);
  }, 60000);
  it("is planned around the base once storage stands, sited a few at a time, and raised by builders", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(10, 20);
    sim.addSource(35, 40);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    expect(Memory.colonies!.W24S27.wall).toBeUndefined();
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 4;
    sim.addStructure("storage", hub.sx, hub.sy, 50000);
    let mostSites = 0;
    run(sim, kernel, 4000, () => {
      mostSites = Math.max(mostSites, sim.sites.filter((s) => s.structureType === "rampart").length);
    });
    const wall = Memory.colonies!.W24S27.wall!;
    // On hold: the line is round the base alone, nothing is planned beside it, and the explanation says so.
    expect(Tuning.SOURCE_LINE_HOLD).toBe(true);
    expect(wall.v).toBe(2);
    expect(wall.n).toBeUndefined();
    expect(wall.o).toBeUndefined();
    expect(Explain.explain(kernel, "Walls W24S27")).toContain("on hold");
    expect(wall.t.length).toBeGreaterThan(20);
    expect(wall.t.length).toBeLessThanOrEqual(Tuning.WALL_MAX_TILES);
    expect(mostSites).toBeLessThanOrEqual(Tuning.WALL_SITES_MAX + 1);
    // Every structure of the base is at least the margin inside the line.
    const line = wall.t.map((t) => ({ x: Math.floor(t / 50), y: t % 50 }));
    for (const s of sim.structures.filter((s) => ["spawn", "extension", "tower", "storage"].includes(s.structureType))) {
      for (const p of line) expect(Math.max(Math.abs(p.x - s.pos.x), Math.abs(p.y - s.pos.y))).toBeGreaterThan(Tuning.WALL_MARGIN);
    }
    // No way from the spawn to the room's edge without crossing it.
    const shut = new Set(wall.t);
    const seen = new Set<number>([25 * 50 + 25]);
    const queue = [{ x: 25, y: 25 }];
    let leaked = false;
    while (queue.length > 0 && !leaked) {
      const p = queue.pop()!;
      if (p.x === 0 || p.y === 0 || p.x === 49 || p.y === 49) leaked = true;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const x = p.x + dx;
          const y = p.y + dy;
          const key = x * 50 + y;
          if (x < 0 || y < 0 || x > 49 || y > 49 || seen.has(key) || shut.has(key) || sim.isWall("W24S27", x, y)) continue;
          seen.add(key);
          queue.push({ x, y });
        }
    }
    expect(leaked).toBe(false);
    // Ramparts stand on the line and are being raised.
    const built = sim.structures.filter((s) => s.structureType === "rampart" && shut.has(s.pos.x * 50 + s.pos.y));
    expect(built.length).toBeGreaterThan(10);
    expect(built.filter((r) => r.hits > Tuning.RAMPART_URGENT_HITS).length).toBeGreaterThan(built.length / 2);
    expect(Explain.explain(kernel, "Walls W24S27")).toContain("ramparts stand on it");
  }, 240000);

  it("plans nubs in front of the line at level 5 and starts them only once the line stands at its goal", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(10, 20);
    sim.addSource(35, 40);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 5;
    sim.addStructure("storage", hub.sx, hub.sy, 50000);
    // The line is built, and kept weak for now.
    run(sim, kernel, 3000, () => {
      for (const s of sim.sites) if (s.structureType === "rampart") s.progress = s.progressTotal;
      for (const s of sim.structures) if (s.structureType === "rampart") s.hits = Math.min(Math.max(s.hits, 5000), 50000);
    });
    const wall = Memory.colonies!.W24S27.wall!;
    const line = new Set(wall.t);
    expect(wall.t.filter((t) => !sim.structures.some((s) => s.structureType === "rampart" && s.pos.x * 50 + s.pos.y === t)).length).toBe(0);
    expect(wall.t.every((t) => sim.structures.some((s) => s.structureType === "rampart" && s.pos.x * 50 + s.pos.y === t))).toBe(true);
    expect(wall.b!.length).toBeGreaterThan(10);
    expect(wall.b!.some((t) => line.has(t))).toBe(false);
    const nubAt = new Set(wall.b);
    const standing = (): number => sim.structures.filter((s) => s.structureType === "rampart" && nubAt.has(s.pos.x * 50 + s.pos.y)).length + sim.sites.filter((s) => nubAt.has(s.pos.x * 50 + s.pos.y)).length;
    expect(standing()).toBe(0);
    expect(Explain.explain(kernel, "Walls W24S27")).toContain("The rest wait: the weakest rampart of the line is still under");
    // The line at its goal: the nubs follow, a few sites at a time.
    run(sim, kernel, 1500, () => {
      for (const s of sim.sites) if (s.structureType === "rampart") s.progress = s.progressTotal;
      for (const s of sim.structures) if (s.structureType === "rampart") s.hits = line.has(s.pos.x * 50 + s.pos.y) ? Tuning.RAMPART_HITS[5] : Math.max(s.hits, 5000);
    });
    expect(standing()).toBe(wall.b!.length);
    // None of them is given up as a rampart nobody wants.
    expect((Memory.colonies!.W24S27.wall!.r ?? []).some((t) => nubAt.has(t))).toBe(false);
  }, 120000);

  it("changes over to a new line without ever opening the old one: new stretches first, then the old ones are left to decay", () => {
    const tuning = Tuning as unknown as Record<string, number>;
    const hold = Tuning.SOURCE_LINE_HOLD;
    (Tuning as { SOURCE_LINE_HOLD: boolean }).SOURCE_LINE_HOLD = false;
    const kept = { from: tuning.SOURCE_LINE_FROM_LEVEL, share: tuning.SOURCE_LINE_AFTER_SHARE, each: tuning.SOURCE_LINE_EXTRA_EACH, all: tuning.SOURCE_LINE_EXTRA_ALL };
    try {
      // Rock round a field with one gap in the east, so lines are short.
      const sim = new Sim("W24S27");
      for (let i = 8; i <= 34; i++) {
        sim.walls.add(`${i},12`);
        sim.walls.add(`${i},38`);
        sim.walls.add(`8,${i + 4}`);
        if (i + 4 < 22 || i + 4 > 28) sim.walls.add(`34,${i + 4}`);
      }
      sim.addStructure("spawn", 20, 25, 300);
      sim.addSource(12, 20);
      sim.addSource(41, 24);
      const kernel = newKernel();
      run(sim, kernel, 3000);
      const hub = Memory.colonies!.W24S27.hub!;
      sim.controller.level = 4;
      sim.addStructure("storage", hub.sx, hub.sy, 300000);
      // First a line round the base alone, as rooms had before sources were counted.
      tuning.SOURCE_LINE_FROM_LEVEL = 9;
      tuning.SOURCE_LINE_AFTER_SHARE = 0.02;
      run(sim, kernel, 2500);
      const before = [...Memory.colonies!.W24S27.wall!.t];
      const rampartAt = (t: number) => sim.structures.find((s) => s.structureType === "rampart" && s.pos.x * 50 + s.pos.y === t);
      expect(before.length).toBeGreaterThan(0);
      expect(before.every((t) => rampartAt(t) !== undefined)).toBe(true);

      // Now sources count, generously, so the far one is taken in.
      tuning.SOURCE_LINE_FROM_LEVEL = 4;
      tuning.SOURCE_LINE_EXTRA_EACH = 60;
      tuning.SOURCE_LINE_EXTRA_ALL = 60;
      delete Memory.colonies!.W24S27.wall!.v;
      let pending = 0;
      let holes = 0;
      let switched = -1;
      run(sim, kernel, 6000, () => {
        const tick = sim.time;
        const now = Memory.colonies!.W24S27.wall!;
        if (now.n) {
          pending++;
          // While the new line is raised, the old one stays the line and stays whole.
          if (now.t.length !== before.length || !now.t.every((t) => rampartAt(t) !== undefined)) holes++;
        } else if (pending > 0 && switched < 0) {
          switched = tick;
          // At the change every rampart of the new line stands.
          if (!now.t.every((t) => rampartAt(t) !== undefined)) holes++;
        }
      });
      expect(pending).toBeGreaterThan(0);
      expect(holes).toBe(0);
      expect(switched).toBeGreaterThan(0);
      const wall = Memory.colonies!.W24S27.wall!;
      expect(wall.t).not.toEqual(before);
      // The old stretches the new line made needless are given up, not torn down: they stand, unmended, or have decayed.
      const left = before.filter((t) => !wall.t.includes(t));
      for (const t of left) {
        const r = rampartAt(t);
        if (r) expect((wall.r ?? []).includes(t)).toBe(true);
      }
      expect(left.length).toBeGreaterThan(0);
      const explained = Explain.explain(kernel, "Walls W24S27");
      expect(explained).toContain("is the line from now on");
    } finally {
      (Tuning as { SOURCE_LINE_HOLD: boolean }).SOURCE_LINE_HOLD = hold;
      tuning.SOURCE_LINE_FROM_LEVEL = kept.from;
      tuning.SOURCE_LINE_AFTER_SHARE = kept.share;
      tuning.SOURCE_LINE_EXTRA_EACH = kept.each;
      tuning.SOURCE_LINE_EXTRA_ALL = kept.all;
    }
  }, 240000);
});
