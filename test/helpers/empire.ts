import { CreepRunner } from "../../src/creeps/CreepRunner";
import { CpuAccount } from "../../src/kernel/CpuAccount";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimCreep } from "./sim";

// Several colonies of ours in one simulated world, with counters for
// the things that cost CPU in the game: orders given to the game, room
// searches, path searches. See test/empire.
const INTENTS = ["harvest", "transfer", "withdraw", "pickup", "drop", "build", "repair", "upgradeController", "attack", "rangedAttack", "heal", "reserveController", "claimController"] as const;

export interface Reading {
  colonies: number;
  creeps: number;
  processes: number;
  memory: number;
  searches: number;
  moves: number;
  intents: number;
  ms: number;
  skipped: number;
  parts: string;
}

export class EmpireRun {
  sim: Sim;
  kernel: Kernel;
  counts = { searches: 0, intents: 0, finds: 0 };
  private tickStart = 0;
  // Set to stand in for the game's CPU: every order to the game that
  // succeeds costs 0.2 as in the game; the rest is a rough guess that
  // only has to grow with the work done.
  model?: { limit: number; bucket: number };
  private mark = { searches: 0, intents: 0, finds: 0, moves: 0 };
  used(): number {
    const c = this.counts;
    const m = this.mark;
    return 1 + 0.2 * (c.intents - m.intents + this.sim.moves - m.moves) + 0.02 * (c.finds - m.finds) + 0.5 * (c.searches - m.searches);
  }
  skippedBy: Record<string, number> = {};
  private watchRooms(): void {
    for (const r of this.sim.rooms.values()) {
      const room = r as { find: (...a: unknown[]) => unknown[]; __counted?: boolean };
      if (room.__counted) continue;
      room.__counted = true;
      const find = room.find.bind(room);
      room.find = (...a: unknown[]) => {
        this.counts.finds++;
        return find(...a);
      };
    }
  }
  constructor(home: string) {
    this.sim = new Sim(home);
    this.kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    this.kernel.onAct(() => CreepRunner.runAll());
    const g = globalThis as unknown as { PathFinder: { search: (...a: unknown[]) => unknown }; Game: { cpu: { getUsed: () => number } } };
    const search = g.PathFinder.search;
    g.PathFinder.search = (...a: unknown[]) => {
      this.counts.searches++;
      return search(...a);
    };
    const proto = SimCreep.prototype as unknown as Record<string, (...a: unknown[]) => number>;
    const counts = this.counts;
    for (const name of INTENTS) {
      const key = `__plain_${name}`;
      if (!proto[key]) proto[key] = proto[name];
      const plain = proto[key];
      proto[name] = function (this: unknown, ...a: unknown[]): number {
        const result = plain.apply(this, a);
        if (result === 0) counts.intents++;
        return result;
      };
    }
    // CPU is counted from what the bot did this tick (used()), never
    // read off this machine's clock. With the clock, a tick that took
    // long on a busy test machine looked like a tick over the CPU
    // limit, the kernel put processes off, and tests of what those
    // processes do failed now and then. (Seen: a guard test failed in
    // one deploy run and one full local run, and passed alone.) The
    // reading's ms is still wall-clock time.
    g.Game.cpu.getUsed = () => this.used();
  }

  // A room of ours at a given level: spawn, two sources, storage from
  // level 4 and the extensions the level allows.
  colony(room: string, level: number): void {
    const sim = this.sim;
    const home = room === sim.roomName;
    if (!home) {
      sim.addRoom(room);
      const c = sim.remoteControllers.get(room)!;
      c.my = true;
      c.level = level;
    } else sim.controller.level = level;
    sim.addStructure("spawn", 20, 32, 300, room);
    sim.addSource(12, 38, room);
    sim.addSource(30, 40, room);
    if (level >= 4) sim.addStructure("storage", 22, 30, level >= 6 ? 300000 : 50000, room);
    const extensions = [0, 0, 5, 10, 20, 30, 40, 50, 60][level];
    const size = level >= 8 ? 200 : level === 7 ? 100 : 50;
    for (let i = 0; i < extensions; i++) sim.addStructure("extension", 5 + (i % 10), 5 + Math.floor(i / 10), size, room).enlarge?.(size, size);
  }

  // A room nobody owns with sources: somewhere to mine from.
  outland(room: string, sources = 2): void {
    this.sim.addRoom(room);
    this.sim.addSource(10, 10, room);
    if (sources > 1) this.sim.addSource(40, 35, room);
  }

  run(ticks: number): Reading {
    const sim = this.sim;
    const before = { ...this.counts, moves: sim.moves };
    let ms = 0;
    let skipped = 0;
    const cpu = (globalThis as unknown as { Game: { cpu: { limit: number; bucket: number } } }).Game.cpu;
    for (let i = 0; i < ticks; i++) {
      this.watchRooms();
      this.tickStart = performance.now();
      this.mark = { ...this.counts, moves: sim.moves };
      if (this.model) {
        cpu.limit = this.model.limit;
        cpu.bucket = Math.round(this.model.bucket);
      }
      const skippedBefore = new Map(this.kernel.table.all().map((r) => [r.pid, r.skipped]));
      this.kernel.tick();
      if (this.model) {
        this.model.bucket = Math.max(0, Math.min(10000, this.model.bucket + this.model.limit - this.used()));
        for (const r of this.kernel.table.all()) {
          const n = r.skipped - (skippedBefore.get(r.pid) ?? 0);
          const kind = r.label.split(" ")[0];
          if (n > 0) this.skippedBy[kind] = (this.skippedBy[kind] ?? 0) + n;
        }
      }
      ms += performance.now() - this.tickStart;
      skipped += this.kernel.lastTick.skipped;
      if (this.kernel.lastTick.crashed > 0) throw new Error(`a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).slice(-5).join("\n")}`);
      sim.step();
    }
    return {
      colonies: Object.keys(Memory.colonies ?? {}).length,
      creeps: sim.creeps.filter((c) => c.my).length,
      processes: this.kernel.table.all().length,
      memory: JSON.stringify(Memory).length,
      searches: (this.counts.searches - before.searches) / ticks,
      moves: (sim.moves - before.moves) / ticks,
      intents: (this.counts.intents - before.intents) / ticks,
      ms: ms / ticks,
      skipped: skipped / ticks,
      parts: CpuAccount.describe(Object.keys(Memory.colonies ?? {}).length),
    };
  }
}

