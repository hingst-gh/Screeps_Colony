import { WallPace } from "../../src/defense/WallPace";
import { HaulingProcess } from "../../src/processes/colony/HaulingProcess";
import { SiegePlan } from "../../src/defense/SiegePlan";
import { Tuning } from "../../src/config/Tuning";
import { describe, expect, it, vi } from "vitest";
import { LateBuilds } from "../../src/build/LateBuilds";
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

function run(sim: Sim, kernel: Kernel, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    kernel.tick();
    expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
    sim.step();
  }
}

describe("controller level 6", () => {
  it("keeps the tile of a link that already stands beside storage", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    sim.addStructure("storage", hub.sx, hub.sy, 60000);
    // The tile touching storage that is furthest from the drop-off tile:
    // not the one the plan would pick by itself.
    const spots: Array<[number, number]> = [];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx !== 0 || dy !== 0) spots.push([hub.sx + dx, hub.sy + dy]);
    const empty = spots.filter(([x, y]) => (x !== hub.x || y !== hub.y) && ![...sim.structures, ...sim.sites].some((st) => st.pos.x === x && st.pos.y === y));
    const [lx, ly] = empty.sort((a, b) => Math.max(Math.abs(b[0] - hub.x), Math.abs(b[1] - hub.y)) - Math.max(Math.abs(a[0] - hub.x), Math.abs(a[1] - hub.y)))[0];
    sim.addStructure("link", lx, ly, 0);
    run(sim, kernel, 100);
    const core = Memory.colonies!.W24S27.core!;
    expect([core.lx, core.ly]).toEqual([lx, ly]);
    expect(sim.sites.filter((st) => st.structureType === "link" && Math.max(Math.abs(st.pos.x - hub.sx), Math.abs(st.pos.y - hub.sy)) <= 1)).toEqual([]);
  });
  it("puts the terminal on the old drop-off tile when every other tile beside storage is built on", () => {
    // Seen live in two rooms: extensions and roads round storage left
    // one tile, the link took it, and level 6 placed no terminal.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    sim.addStructure("storage", hub.sx, hub.sy, 60000);
    const built = (x: number, y: number): boolean => [...sim.structures, ...sim.sites].some((st) => st.pos.x === x && st.pos.y === y && st.structureType !== "road");
    let left = 1;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const [x, y] = [hub.sx + dx, hub.sy + dy];
        if ((dx === 0 && dy === 0) || (x === hub.x && y === hub.y) || built(x, y)) continue;
        if (left-- > 0) continue; // the one tile the link takes
        sim.addStructure("extension", x, y, 50);
      }
    }
    run(sim, kernel, 300);
    const core = Memory.colonies!.W24S27.core!;
    expect(core.tx).toBeUndefined();
    const terminal = sim.sites.find((s) => s.structureType === "terminal")!;
    expect(terminal, Explain.explain(kernel, "Build W24S27")).toBeDefined();
    expect([terminal.pos.x, terminal.pos.y]).toEqual([hub.x, hub.y]);
  });
  it("leaves the income to storage and upgrading for part of the time while only the terminal is open", () => {
    // Seen live: the terminal site took the sources' energy at the
    // containers, storage stayed under the line at which upgraders are
    // fed, and the room upgraded at a third of its rate.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    const storage = sim.addStructure("storage", hub.sx, hub.sy, 3000);
    let waited = 0;
    let fetchedWhileWaiting = 0;
    let fetched = 0;
    let fetchedToMend = 0;
    let mended = 0;
    const had = new Map<string, string | undefined>();
    for (let i = 0; i < 1600; i++) {
      // Only the terminal stays open, and storage stays low: first well
      // under the level at which upgraders are fed, then just over it
      // (seen live: the wait ended there and the builders took it all).
      for (const s of sim.sites) if (s.structureType !== "terminal" && s.structureType !== "road") s.progress = s.progressTotal;
      const kept = Memory.colonies!.W24S27.reserveFrom?.now ?? 0;
      const cap = i < 800 ? 3000 : SiegePlan.savingLine(kept) + 500;
      if (i === 800) {
        expect(waited).toBeGreaterThan(200);
        expect(cap).toBeLessThan(kept);
        waited = 0;
      }
      storage.store!.energy = i >= 800 ? cap : Math.min(storage.store!.energy, cap);
      const waitingHalf = Game.time % Tuning.LATE_SITE_WINDOW_TICKS >= Tuning.LATE_SITE_WINDOW_TICKS * Tuning.LATE_SITE_BUILD_SHARE;
      // In the last part of each window the waiting builders mend ramparts.
      const mending = Game.time % Tuning.LATE_SITE_WINDOW_TICKS >= Tuning.LATE_SITE_WINDOW_TICKS * (1 - Tuning.LATE_SITE_MEND_SHARE);
      kernel.tick();
      const shared = Explain.explain(kernel, "Build W24S27").includes("They are waiting now");
      if (shared) waited++;
      for (const c of sim.creeps.filter((x) => x.memory.role === "builder")) {
        const t = c.memory.task;
        const key = t ? `${t.t}:${t.id}` : undefined;
        if (key !== had.get(c.name) && t && (t.t === "withdraw" || t.t === "harvest")) {
          fetched++;
          if (!mending && (shared || (i >= 800 && waitingHalf))) fetchedWhileWaiting++;
          if (mending && shared) fetchedToMend++;
        }
        if (shared && t?.t === "repair" && Game.getObjectById<Structure>(t.id as Id<Structure>)?.structureType === "rampart") mended++;
        had.set(c.name, key);
      }
      sim.step();
    }
    expect(sim.sites.some((s) => s.structureType === "terminal")).toBe(true);
    expect(waited).toBeGreaterThan(200);
    expect(fetched).toBeGreaterThan(0);
    expect(fetchedWhileWaiting).toBe(0);
    // Waiting for a late building does not stop the ramparts being
    // raised (seen live: four lines only decayed for two days).
    expect(fetchedToMend).toBeGreaterThan(0);
    expect(mended).toBeGreaterThan(0);
  }, 60000);
  it("while another room's terminal has the turn: one builder mending throughout under the reserve, the usual two over it", () => {
    // Seen live: a room with 45,000 stored against a reserve of 40,500
    // kept one builder on its labs, and a waiting builder stood idle
    // 55 ticks in 100; both rampart lines rose too slowly.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    const storage = sim.addStructure("storage", hub.sx, hub.sy, 3000);
    const turn = vi.spyOn(LateBuilds, "share").mockReturnValue(0);
    let mendedOutside = 0;
    let mendingOutside = 0;
    let wantUnder = 0;
    let wantOver = 0;
    for (let i = 0; i < 1200; i++) {
      for (const s of sim.sites) if (s.structureType !== "terminal") s.progress = s.progressTotal;
      const kept = Memory.colonies!.W24S27.reserveFrom?.now ?? 0;
      storage.store!.energy = i < 800 ? Math.min(storage.store!.energy, 3000) : kept + 5000;
      const window = Game.time % Tuning.LATE_SITE_WINDOW_TICKS >= Tuning.LATE_SITE_WINDOW_TICKS * (1 - Tuning.LATE_SITE_MEND_SHARE);
      kernel.tick();
      const want = Memory.colonies!.W24S27.spawn?.builder?.want ?? 0;
      const terminal = sim.sites.some((s) => s.structureType === "terminal");
      if (terminal && i >= 400 && i < 800) wantUnder = Math.max(wantUnder, want);
      if (terminal && i >= 1000) wantOver = Math.max(wantOver, want);
      if (i < 800 && !window && Explain.explain(kernel, "Build W24S27").includes("mend and raise ramparts")) mendingOutside++;
      if (i < 800 && !window)
        for (const c of sim.creeps.filter((x) => x.memory.role === "builder")) {
          const t = c.memory.task;
          // Ticks spent on a rampart outside the usual mending part of the window.
          if (t?.t === "repair" && Game.getObjectById<Structure>(t.id as Id<Structure>)?.structureType === "rampart") mendedOutside++;
        }
      sim.step();
    }
    turn.mockRestore();
    expect(sim.sites.some((s) => s.structureType === "terminal")).toBe(true);
    expect(wantUnder).toBe(1);
    // 95 such ticks without the rule (a load left over from the window), 191 with it.
    expect(mendingOutside).toBeGreaterThan(300);
    expect(mendedOutside).toBeGreaterThan(140);
    expect(wantOver).toBe(2);
  }, 60000);

  it("with nothing left to build and ramparts under their goal: one builder under the reserve, the usual two over it", () => {
    // Seen live: no sites, 59,419 stored against a reserve of 40,500,
    // one builder, and the line rose 50 hits a tick where 87 were needed.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    const storage = sim.addStructure("storage", hub.sx, hub.sy, 3000);
    let wantUnder = 0;
    let wantOver = 0;
    let low = 0;
    for (let i = 0; i < 1200; i++) {
      for (const s of sim.sites) s.progress = s.progressTotal;
      // The line stays under its goal throughout.
      for (const s of sim.structures) if (s.structureType === "rampart") s.hits = Math.min(s.hits, 5000);
      const kept = Memory.colonies!.W24S27.reserveFrom?.now ?? 0;
      storage.store!.energy = i < 800 ? Math.min(storage.store!.energy, Math.max(0, kept - 1000)) : kept + 5000;
      kernel.tick();
      const want = Memory.colonies!.W24S27.spawn?.builder?.want ?? 0;
      const quiet = sim.sites.length === 0 && sim.structures.some((s) => s.structureType === "rampart");
      if (quiet) low++;
      if (quiet && kept > 0 && i >= 400 && i < 800) wantUnder = Math.max(wantUnder, want);
      if (quiet && i >= 1000) wantOver = Math.max(wantOver, want);
      sim.step();
    }
    expect(low).toBeGreaterThan(300);
    expect(wantUnder).toBe(1);
    expect(wantOver).toBe(2);
  }, 60000);

  it("a line behind its schedule in a room that opens on a date: a builder fetches from storage under the usual floor", () => {
    // Seen live: four level 6 rooms nine days before their area opened,
    // storage at 11,000 to 15,000 (workers leave it alone under 20,000),
    // lines rising 80 to 160 hits a tick.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    const storage = sim.addStructure("storage", hub.sx, hub.sy, 3000);
    const fromStorage = (): number => sim.creeps.filter((c) => c.my && c.memory.role === "builder" && c.memory.task?.t === "withdraw" && c.memory.task.id === storage.id).length;
    let before = 0;
    let after = 0;
    let paced = 0;
    let wantBefore = 0;
    let wantAfter = 9;
    for (let i = 0; i < 1600; i++) {
      for (const s of sim.sites) s.progress = s.progressTotal;
      for (const s of sim.structures) if (s.structureType === "rampart") s.hits = Math.min(s.hits, 5000);
      if (i === 800) (Game.map as unknown as Record<string, unknown>).getRoomStatus = () => ({ status: "respawn", timestamp: Date.now() + 5 * 86400000 });
      const colony = Memory.colonies!.W24S27;
      // Under the usual floor for workers, over the one for a line behind.
      storage.store!.energy = WallPace.floor(colony.reserveFrom?.now !== undefined ? SiegePlan.savingLine(colony.reserveFrom.now) : undefined) + 3000;
      expect(storage.store!.energy).toBeLessThan(SiegePlan.workerFloor(6, false));
      kernel.tick();
      if (i < 800) before += fromStorage();
      else after += fromStorage();
      if (colony.pace?.low) paced++;
      if (i >= 500 && i < 800 && sim.sites.length === 0) wantBefore = Math.max(wantBefore, colony.spawn?.builder?.want ?? 0);
      else if (i >= 1200) wantAfter = Math.min(wantAfter, colony.spawn?.builder?.want ?? 0);
      sim.step();
    }
    // One builder while nothing is known of a date; two, steadily, once the line is behind.
    expect(wantBefore).toBe(1);
    expect(wantAfter).toBe(2);
    expect(before).toBe(0);
    expect(paced).toBeGreaterThan(300);
    expect(after).toBeGreaterThan(0);
  }, 60000);

  it("ranks home haulers beyond two after a missing remote miner, and keeps its builders while a nearly empty storage jumps about", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    const storage = sim.addStructure("storage", hub.sx, hub.sy, 60000);
    const haulers = () => sim.creeps.filter((c) => c.my && c.memory.role === "hauler" && !c.spawning);
    const wish = () => Memory.colonies!.W24S27.spawn.hauler;
    for (let i = 0; i < 600 && haulers().length < 2; i++) run(sim, kernel, 1);
    expect(haulers().length).toBeGreaterThanOrEqual(2);
    for (const c of haulers()) c.ticksToLive = 1200;
    run(sim, kernel, 2);
    expect(wish().priority).toBe(Tuning.SPAWN_PRIORITY_HAULER_MORE);
    expect(Tuning.SPAWN_PRIORITY_HAULER_MORE).toBeLessThan(Tuning.SPAWN_PRIORITY_REMOTE_MINER_MISSING);
    expect(Tuning.SPAWN_PRIORITY_HAULER_MORE).toBeGreaterThan(Tuning.SPAWN_PRIORITY_BUILDER);
    // A dug remote source without a hauler loses its energy for good: its first hauler comes before a third home hauler.
    expect(Tuning.SPAWN_PRIORITY_HAULER_MORE).toBeLessThan(Tuning.SPAWN_PRIORITY_REMOTE_HAULER_MISSING);
    expect(Tuning.SPAWN_PRIORITY_HAULER_MORE).toBeLessThan(Tuning.SPAWN_PRIORITY_RESERVER_DUE);
    // Down to one that still counts: the next goes ahead of everything remote.
    for (const c of haulers().slice(1)) c.ticksToLive = 5;
    run(sim, kernel, 2);
    expect(wish().priority).toBe(Tuning.SPAWN_PRIORITY_HAULER);

    // Builders: storage jumping between nearly empty and a hauler's
    // load (seen live) neither takes one apart nor orders one more.
    const builders = () => sim.creeps.filter((c) => c.my && c.memory.role === "builder");
    storage.store!.energy = 300;
    run(sim, kernel, 450);
    const names = new Set(builders().map((c) => c.name));
    for (const c of builders()) c.ticksToLive = 1400;
    let apart = 0;
    let most = 0;
    for (let i = 0; i < 300; i++) {
      storage.store!.energy = Math.floor(i / 5) % 2 === 0 ? 300 : 2600;
      run(sim, kernel, 1);
      if (Explain.explain(kernel, "Build W24S27").includes("apart at the spawn")) apart++;
      most = Math.max(most, Memory.colonies!.W24S27.spawn.builder?.want ?? 0);
    }
    expect(most).toBeLessThanOrEqual(1);
    expect(builders().filter((c) => !names.has(c.name)).length).toBe(0);
  });

  it("makes the hauler that keeps house small, and gives it the job", () => {
    // Seen live: the housekeeper, as large as the others, stood 64% of
    // its time at a spawn 97% busy.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    const storage = sim.addStructure("storage", hub.sx, hub.sy, 60000);
    // The 40 extensions of level 6: 2,300 energy, the large haulers.
    sim.sites = sim.sites.filter((x) => x.structureType !== "extension");
    for (let i = sim.energyHolders().length - 1; i < 40; i++) sim.addStructure("extension", 2 + (i % 20), 44 + Math.floor(i / 20), 0);
    expect(sim.room.energyCapacityAvailable).toBe(2300);
    // A long walk to the sources asks for three haulers or more.
    vi.spyOn(HaulingProcess.prototype as unknown as { haulersNeeded: () => number }, "haulersNeeded").mockReturnValue(4);
    let named = "";
    for (let i = 0; i < 900 && !named; i++) {
      storage.store!.energy = 60000;
      run(sim, kernel, 1);
      const small = sim.creeps.find((c) => c.my && c.memory.req === "housekeeper" && !c.spawning);
      if (small && Explain.explain(kernel, "Hauling W24S27").includes(`${small.name} keeps house`)) named = small.name;
    }
    vi.restoreAllMocks();
    const wishes = Memory.colonies!.W24S27.spawn;
    expect(wishes.housekeeper?.want).toBe(1);
    expect(wishes.housekeeper?.max).toBe(Tuning.HOUSEKEEPER_ENERGY);
    expect(wishes.hauler?.want).toBe(3);
    expect(named).not.toBe("");
    const keeper = sim.creeps.find((c) => c.name === named)!;
    expect(keeper.body.length).toBeLessThanOrEqual(18);
  }, 60000);

  it("orders extra haulers for a room under attack only once the attack has lasted", () => {
    // Seen live: a 2,250-energy hauler was begun 18 ticks after a lone
    // Invader walked in, which the towers killed within 30.
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    sim.addStructure("storage", hub.sx, hub.sy, 60000);
    run(sim, kernel, 50);
    const shooter = sim.addCreep("shooter", [...Array(5).fill("ranged_attack"), ...Array(30).fill("heal"), "move"], 2, 2, "Invader");
    shooter.hitsMax = shooter.hits = 100000;
    const extra = (): boolean => (Memory.colonies!.W24S27.spawn.hauler?.reason ?? "").includes("extra while an enemy force");
    let early = false;
    for (let i = 0; i < Tuning.HAULER_SIEGE_AFTER_TICKS - 5; i++) {
      run(sim, kernel, 1);
      shooter.hits = 100000;
      early ||= extra();
    }
    expect(Memory.colonies!.W24S27.siege).toBeGreaterThan(Game.time - 1);
    expect(early).toBe(false);
    let late = false;
    for (let i = 0; i < 15; i++) {
      run(sim, kernel, 1);
      shooter.hits = 100000;
      late ||= extra();
    }
    expect(late).toBe(true);
  });

  it("builds the terminal's rampart first, takes back a bare site with little built and keeps one far along", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    sim.addStructure("storage", hub.sx, hub.sy, 60000);
    const covered = (x: number, y: number): boolean => sim.structures.some((s) => s.structureType === "rampart" && s.pos.x === x && s.pos.y === y);
    const terminal = () => sim.sites.find((s) => s.structureType === "terminal");
    // Never a terminal site on a tile another player's creep could step on.
    for (let i = 0; i < 800 && !terminal(); i++) {
      run(sim, kernel, 1);
      const site = terminal();
      if (site) expect(covered(site.pos.x, site.pos.y), "the rampart stands before the site").toBe(true);
    }
    const site = terminal()!;
    expect(site).toBeDefined();
    const { x, y } = site.pos;

    // As in the rooms that began theirs before this rule: the rampart is
    // not there. With little built the site is begun again under one.
    const bare = (): void => {
      for (const r of sim.structures.filter((s) => s.structureType === "rampart" && s.pos.x === x && s.pos.y === y)) sim.structures.splice(sim.structures.indexOf(r), 1);
    };
    bare();
    site.progress = 5000;
    run(sim, kernel, 60);
    expect(sim.sites.includes(site)).toBe(false);
    expect(Explain.explain(kernel, "Build W24S27")).toContain("to begin it again under a rampart");
    for (let i = 0; i < 800 && !terminal(); i++) run(sim, kernel, 1);
    const again = terminal()!;
    expect(again).toBeDefined();
    expect(covered(again.pos.x, again.pos.y)).toBe(true);

    // One far along is finished as it stands.
    const [ax, ay] = [again.pos.x, again.pos.y];
    for (const r of sim.structures.filter((s) => s.structureType === "rampart" && s.pos.x === ax && s.pos.y === ay)) sim.structures.splice(sim.structures.indexOf(r), 1);
    again.progress = 40000;
    run(sim, kernel, 60);
    expect(sim.sites.includes(again)).toBe(true);
  });

  it("places the terminal beside storage and an extractor on the mineral, orders a miner for it, and at level 7 places the factory", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    sim.minerals.push({ id: "mineral1", pos: new SimPos(8, 8, "W24S27"), mineralType: "Z", mineralAmount: 30000 });
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 6;
    sim.addStructure("storage", hub.sx, hub.sy, 60000);
    // The terminal's tile gets its rampart first (so that no other
    // player's creep can step on the costly site); the site follows.
    for (let i = 0; i < 12 && !sim.sites.some((s) => s.structureType === "terminal"); i++) run(sim, kernel, 50);

    const core = Memory.colonies!.W24S27.core!;
    const terminal = sim.sites.find((s) => s.structureType === "terminal")!;
    expect(terminal).toBeDefined();
    expect([terminal.pos.x, terminal.pos.y]).toEqual([core.tx, core.ty]);
    const extractor = sim.sites.find((s) => s.structureType === "extractor")!;
    expect([extractor.pos.x, extractor.pos.y]).toEqual([8, 8]);
    expect(Explain.explain(kernel, "Minerals W24S27")).toContain("no extractor");
    expect(Object.keys(Memory.colonies!.W24S27.spawn).some((k) => k.startsWith("mineral:"))).toBe(false);

    // Stand the extractor up without waiting for the building.
    sim.sites = sim.sites.filter((s) => s.structureType !== "extractor");
    sim.addStructure("extractor", 8, 8, 0);
    run(sim, kernel, 25);
    const wish = Memory.colonies!.W24S27.spawn["mineral:mineral1"];
    expect(wish).toBeDefined();
    expect(wish.kind).toBe("mineralMiner");
    expect(Explain.explain(kernel, "Minerals W24S27")).toContain("Z");

    // Level 7: the factory goes on another tile touching storage.
    expect(Explain.explain(kernel, "Trade W24S27")).toContain("No terminal, labs or factory yet");
    sim.controller.level = 7;
    for (let i = 0; i < 12 && !sim.sites.some((s) => s.structureType === "factory"); i++) run(sim, kernel, 50);
    const factory = sim.sites.find((s) => s.structureType === "factory")!;
    expect(factory).toBeDefined();
    const storage = sim.structures.find((s) => s.structureType === "storage")!;
    expect(storage.pos.getRangeTo(factory.pos)).toBe(1);
    expect([factory.pos.x, factory.pos.y]).not.toEqual([terminal.pos.x, terminal.pos.y]);
  }, 240000);
});
