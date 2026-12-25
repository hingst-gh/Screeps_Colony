import { describe, expect, it } from "vitest";
import { writeFileSync } from "fs";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Keepers } from "../helpers/keepers";
import { Sim, SimCreep, SimPos } from "../helpers/sim";

function newKernel(): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return kernel;
}

const KEEPER_ROOM = "W23S27";
describe("a Source Keeper room next door", () => {
  it("is refused while the spawn cannot make a hunter, and worked with one at level 7", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 40, 25, 300);
    sim.addSource(30, 20);
    sim.addRoom(KEEPER_ROOM);
    // A keeper room has no controller and sources of 4,000.
    sim.remoteControllers.delete(KEEPER_ROOM);
    (sim.rooms.get(KEEPER_ROOM) as { controller?: unknown }).controller = undefined;
    const spots: Array<[number, number, number, number]> = [
      [10, 20, 13, 17],
      [15, 35, 18, 38],
      [30, 25, 33, 22],
    ];
    const lairs = spots.map(([sx, sy, lx, ly]) => {
      const source = sim.addSource(sx, sy, KEEPER_ROOM);
      source.energy = source.energyCapacity = 4000;
      return { lair: sim.addStructure("keeperLair", lx, ly, 0, KEEPER_ROOM), source: source.pos };
    });
    // Its mineral, with the extractor the game puts on it and a lair of its own.
    sim.minerals.push({ id: "mineralK", pos: new SimPos(40, 40, KEEPER_ROOM), mineralType: "O", mineralAmount: 60000 });
    sim.addStructure("extractor", 40, 40, 0, KEEPER_ROOM);
    lairs.push({ lair: sim.addStructure("keeperLair", 43, 43, 0, KEEPER_ROOM), source: new SimPos(40, 40, KEEPER_ROOM) });
    const keepers = new Keepers(sim, lairs, KEEPER_ROOM);
    const kernel = newKernel();
    const log: string[] = [];
    const run = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        kernel.tick();
        expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
        keepers.step();
        sim.step();
      }
    };

    run(2500);
    // Seen by the scout, and refused: no hunter can be made yet.
    expect(Memory.intel![KEEPER_ROOM].lairs).toBe(4);
    expect(Memory.intel![KEEPER_ROOM].sources[0].capacity).toBe(4000);
    // Keepers alone do not mark the room as unsafe.
    expect(Memory.intel![KEEPER_ROOM].danger ?? 0).toBeLessThanOrEqual(sim.time);
    const early = Explain.explain(kernel, "Outposts W24S27");
    log.push(early);
    expect(early).toContain("Source Keeper room");
    expect(early).toContain("cannot make a creep that beats a keeper");
    expect((Memory.colonies!.W24S27.outposts?.sources ?? []).some((s) => s.room === KEEPER_ROOM)).toBe(false);
    expect(Explain.explain(kernel, "Keepers W24S27")).toContain("No keeper room is worked");

    // Level 7: storage, and extensions that hold what they do then.
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 7;
    if (!sim.structures.some((s) => s.structureType === "storage")) sim.addStructure("storage", hub.sx, hub.sy, 300000);
    // All 50 extensions of level 7 stand, 100 energy each, so the room
    // is not busy building them (remote crews wait for extensions).
    sim.sites = sim.sites.filter((s) => s.structureType !== "extension");
    for (let i = sim.energyHolders().length - 1; i < 50; i++) sim.addStructure("extension", 2 + (i % 20), 44 + Math.floor(i / 20), 0);
    for (const s of sim.energyHolders()) if (s.structureType === "extension") s.enlarge(106);
    expect(sim.room.energyCapacityAvailable).toBeGreaterThanOrEqual(5600);

    let hunterSeen = false;
    let tooClose = 0;
    let lowest = Infinity;
    for (let i = 0; i < 6000; i++) {
      run(1);
      const mine = sim.creeps.filter((c) => c.my && !c.spawning && c.pos.roomName === KEEPER_ROOM);
      if (mine.some((c) => c.memory.role === "hunter")) hunterSeen = true;
      for (const c of mine) if (c.memory.role === "hunter") lowest = Math.min(lowest, c.hits);
      const live = sim.creeps.filter((c) => !c.my && c.name.startsWith("Keeper") && c.pos.roomName === KEEPER_ROOM);
      for (const c of mine) {
        if (c.memory.role !== "remoteMiner" && c.memory.role !== "remoteHauler" && c.memory.role !== "lairDigger") continue;
        if (live.some((k) => k.pos.getRangeTo(c) <= 3)) {
          tooClose++;
          const k = live.find((k) => k.pos.getRangeTo(c) <= 3)!;
          log.push(`TOO CLOSE tick ${sim.time}: ${c.name} ${c.memory.role} at ${c.pos.x},${c.pos.y} keeper ${k.name} at ${k.pos.x},${k.pos.y} hits ${k.hits} task ${JSON.stringify(c.memory.task)} lairs ${JSON.stringify(lairs.map((l) => [l.lair.pos.x, l.lair.pos.y, l.lair.ticksToSpawn]))}`);
        }
      }
      if (i % 500 === 0 && process.env.KEEPER_LOG) log.push(Explain.explain(kernel, "Outposts W24S27").split("\n").filter((l) => l.includes("No creeps") || l.includes("Has ")).join("\n") + ` energy ${sim.room.energyAvailable} roles ${JSON.stringify(sim.creeps.filter((c) => c.my).reduce((m: Record<string, number>, c) => ((m[c.memory.role ?? "?"] = (m[c.memory.role ?? "?"] ?? 0) + 1), m), {}))}`);
      if (i % 500 === 0) log.push(`tick ${sim.time}: ${mine.map((c) => `${c.memory.role}@${c.pos.x},${c.pos.y}:${c.hits}`).join(" ")} | keepers ${live.map((k) => `${k.pos.x},${k.pos.y}:${k.hits}`).join(" ")} | remote ${sim.remoteHarvested}`);
    }
    const told = Explain.explain(kernel, "Outposts W24S27");
    log.push(told, Explain.explain(kernel, "Keepers W24S27"), `too close ${tooClose} lowest ${lowest}`, `shot ${JSON.stringify([...keepers.shotAt])}`, sim.logs.filter((l) => l.includes("eeper") || l.includes("hunter")).slice(-40).join("\n"));
    if (process.env.KEEPER_LOG) writeFileSync(process.env.KEEPER_LOG, log.join("\n\n"));
    expect(hunterSeen).toBe(true);
    // The miners dug, and what they dug came home.
    expect(sim.remoteHarvested).toBeGreaterThan(20000);
    const keepersTold = Explain.explain(kernel, "Keepers W24S27");
    expect(keepersTold).toContain("4 lairs to keep clear for 3 sources");
    // The mineral is dug as well, and loads of it are in storage.
    expect(keepersTold).toContain("mineral O at 40,40");
    expect(keepersTold).toContain("dug by one miner");
    const storage = sim.structures.find((s) => s.structureType === "storage")!;
    expect((storage.store as unknown as Record<string, number>).O ?? 0).toBeGreaterThanOrEqual(1000);
    expect(Number(/(\d+) keepers killed/.exec(keepersTold)![1])).toBeGreaterThan(10);
    // No miner or hauler ever stood within a live keeper's reach, and
    // none was hurt by one: only hunters were.
    expect(tooClose).toBe(0);
    // The hunter never came near dying: the fight went as planned for.
    expect(lowest).toBeGreaterThanOrEqual(1000);
    expect([...keepers.shotAt.keys()].every((name) => name.startsWith("hunter"))).toBe(true);
    // The miner is the keeper room's kind, and the room competes as a whole.
    expect(sim.creeps.some((c) => c.my && c.memory.role === "remoteMiner" && c.body.filter((p) => p.type === "work").length >= 9)).toBe(true);
    expect(told).toContain("is a Source Keeper room: its 3 best sources with a hunter");

    // A small Invader group walks in: a shooter and a healer, as the
    // game sends them to a keeper room. The hunter clears them itself.
    const invaders = (): SimCreep[] => sim.creeps.filter((c) => c.owner.username === "Invader" && c.hits > 0);
    const raid = (ticks: number): void => {
      for (let i = 0; i < ticks && invaders().length > 0; i++) {
        run(1);
        const ours = sim.creeps.filter((c) => c.my && !c.spawning && c.pos.roomName === KEEPER_ROOM);
        for (const inv of invaders()) {
          const count = (type: string): number => inv.body.filter((p) => p.type === type && p.hits > 0).reduce((n, p) => n + ((p as { boost?: string }).boost ? 4 : 1), 0);
          const prey = [...ours].sort((x, y) => inv.pos.getRangeTo(x) - inv.pos.getRangeTo(y))[0];
          if (count("heal") > 0) {
            const hurt = invaders().filter((o) => o.hits < o.hitsMax && inv.pos.getRangeTo(o) <= 3).sort((x, y) => x.hits - y.hits)[0];
            if (hurt) hurt.hits = Math.min(hurt.hitsMax, hurt.hits + count("heal") * (inv.pos.getRangeTo(hurt) <= 1 ? 12 : 4));
            const lead = invaders().find((o) => o !== inv);
            if (lead && inv.pos.getRangeTo(lead) > 1) inv.pos = new SimPos(inv.pos.x + Math.sign(lead.pos.x - inv.pos.x), inv.pos.y + Math.sign(lead.pos.y - inv.pos.y), KEEPER_ROOM);
            continue;
          }
          if (!prey) continue;
          if (inv.pos.getRangeTo(prey) <= 3) prey.hits -= count("ranged_attack") * 10;
          else inv.pos = new SimPos(inv.pos.x + Math.sign(prey.pos.x - inv.pos.x), inv.pos.y + Math.sign(prey.pos.y - inv.pos.y), KEEPER_ROOM);
        }
        sim.creeps = sim.creeps.filter((c) => c.owner.username !== "Invader" || c.hits > 0);
      }
    };
    const small = { ranged: ["tough", "tough", "move", "move", "move", "move", "ranged_attack", "ranged_attack", "ranged_attack", "move"], healer: ["move", "move", "move", "move", "heal", "heal", "heal", "heal", "heal", "move"] };
    const hunterNow = (): SimCreep | undefined => sim.creeps.find((c) => c.my && c.memory.role === "hunter" && c.pos.roomName === KEEPER_ROOM && c.hits > 0);
    expect(hunterNow()).toBeDefined();
    sim.addCreep("invader_a", small.ranged, 25, 2, "Invader", KEEPER_ROOM);
    sim.addCreep("invader_b", small.healer, 26, 2, "Invader", KEEPER_ROOM);
    raid(400);
    run(3);
    expect(invaders().length).toBe(0);
    expect(Explain.explain(kernel, "Keepers W24S27")).toContain("takes on 2 Invader creeps");
    expect(Explain.explain(kernel, "Keepers W24S27")).toContain("has cleared the Invader creeps");
    expect(hunterNow()).toBeDefined();

    // A boosted group is too much for one hunter: it leaves alive.
    run(100);
    const before = hunterNow();
    expect(before).toBeDefined();
    for (const [name, parts, x] of [["invader_c", small.ranged, 24], ["invader_d", small.ranged, 25], ["invader_e", small.healer, 26]] as Array<[string, string[], number]>) {
      const inv = sim.addCreep(name, parts, x, 2, "Invader", KEEPER_ROOM);
      for (const part of inv.body) if (part.type === "ranged_attack" || part.type === "heal") (part as { boost?: string }).boost = part.type === "heal" ? "XLHO2" : "XKHO2";
    }
    // Until it is out of the room: a hunter near the end of its life
    // would otherwise die of age inside a fixed wait and fail the check.
    for (let k = 0; k < 150 && sim.creeps.some((c) => c.name === before!.name && c.pos.roomName === KEEPER_ROOM); k++) raid(1);
    expect(Explain.explain(kernel, "Keepers W24S27")).toContain("leaves 3 Invader creeps");
    expect(sim.creeps.some((c) => c.name === before!.name && c.hits > 0)).toBe(true);
    expect(sim.creeps.some((c) => c.name === before!.name && c.pos.roomName === KEEPER_ROOM)).toBe(false);

    // That group dies of age, and a weaker one comes that is still too
    // much for one hunter: one boosted shooter, a plain one and a healer.
    // Two hunters go in together and clear it.
    sim.creeps = sim.creeps.filter((c) => c.owner.username !== "Invader");
    for (const [name, parts, x] of [["invader_f", small.ranged, 24], ["invader_g", small.ranged, 25], ["invader_h", small.healer, 26]] as Array<[string, string[], number]>) {
      const inv = sim.addCreep(name, parts, x, 2, "Invader", KEEPER_ROOM);
      if (name === "invader_f") for (const part of inv.body) if (part.type === "ranged_attack") (part as { boost?: string }).boost = "XKHO2";
    }
    // More hunters are only made from a full storage.
    (storage.store as unknown as Record<string, number>).energy = Math.max((storage.store as unknown as Record<string, number>).energy, 200000);
    let together = false;
    for (let i = 0; i < 1500 && invaders().length > 0; i++) {
      raid(1);
      if (!together && Explain.explain(kernel, "Keepers W24S27").includes("go in together against 3 Invader creeps")) together = true;
    }
    log.push(Explain.explain(kernel, "Keepers W24S27"), `third raid over at tick ${sim.time}, invaders left ${invaders().length}`);
    if (process.env.KEEPER_LOG) writeFileSync(process.env.KEEPER_LOG, log.join("\n\n"));
    expect(together).toBe(true);
    expect(invaders().length).toBe(0);
    expect(sim.creeps.filter((c) => c.my && c.memory.role === "hunter" && c.hits > 0).length).toBeGreaterThanOrEqual(2);

    // An Invader stronghold appears in the room: towers are nothing for
    // hunters. Everyone leaves, alive, and no hunter goes back in.
    run(100);
    const core = sim.addStructure("invaderCore", 25, 25, 0, KEEPER_ROOM);
    (core as unknown as { level: number }).level = 2;
    run(150);
    // A scout looking in from the edge is not part of the crew (no room
    // is off limits to scouts), and when one passes depends on spawn timing.
    const inside = (): number => sim.creeps.filter((c) => c.my && c.pos.roomName === KEEPER_ROOM && c.memory.role !== "scout").length;
    expect(inside()).toBe(0);
    expect(Explain.explain(kernel, "Keepers W24S27")).toContain("An Invader stronghold stands in W23S27");
    const alive = sim.creeps.filter((c) => c.my && c.memory.role === "hunter").length;
    expect(alive).toBeGreaterThanOrEqual(1);
    run(200);
    expect(inside()).toBe(0);
  }, 120000);
});
