import { Tuning } from "../config/Tuning";
import { CpuAccount } from "./CpuAccount";
import { Logger } from "./Logger";
import { MemoryStore } from "./MemoryStore";
import { KernelApi, Process } from "./Process";
import { ProcessRecord } from "./ProcessRecord";
import { ProcessRegistry } from "./ProcessRegistry";
import { ProcessTable } from "./ProcessTable";
import { Profiler } from "./Profiler";
import { Scheduler } from "./Scheduler";

export interface TickSummary {
  tick: number;
  ran: number;
  skipped: number;
  crashed: number;
  cpu: number;
}

// The heart of the bot. Once per tick it:
//   1. checks Memory is usable,
//   2. makes sure the root process exists,
//   3. runs processes in priority order until CPU gets tight,
//   4. runs the "act" work that must happen every tick no matter what,
//   5. tidies up.
//
// The kernel knows nothing about Screeps gameplay. Everything the bot
// actually does is a process.
export class Kernel implements KernelApi {
  readonly table = new ProcessTable();
  readonly profiler = new Profiler();
  lastTick: TickSummary = { tick: 0, ran: 0, skipped: 0, crashed: 0, cpu: 0 };

  // Process objects and decision notes live in the heap. Both are rebuilt or
  // relearned after a global reset; nothing here is needed for correctness.
  private readonly instances = new Map<number, Process>();
  private readonly decisionLog = new Map<number, string[]>();
  private readonly actHooks: Array<() => void> = [];

  constructor(
    private readonly registry: ProcessRegistry,
    private readonly rootType: string,
    private readonly rootLabel: string,
  ) {}

  // Register work that runs every tick after the processes, even when CPU
  // was too tight to run them. Creeps carrying out their orders goes here.
  onAct(hook: () => void): void {
    this.actHooks.push(hook);
  }

  tick(): void {
    // The first touch of Memory in a tick makes the game read all of it
    // from text; that cost grows with everything the bot remembers.
    const start = Game.cpu.getUsed();
    const wiped = MemoryStore.boot();
    CpuAccount.add("part", "reading Memory", Game.cpu.getUsed() - start);
    if (wiped || MemoryStore.respawned()) {
      this.instances.clear();
      this.decisionLog.clear();
    }
    this.dropUnknownTypes();
    this.ensureRoot();

    const summary: TickSummary = { tick: Game.time, ran: 0, skipped: 0, crashed: 0, cpu: 0 };
    const limit = Game.cpu.limit;
    const bucket = Game.cpu.bucket;

    for (const record of Scheduler.order(this.table.all(), Game.time)) {
      // A process run earlier this tick may have removed this one.
      if (!this.table.get(record.pid)) continue;
      const tier = Scheduler.effectiveTier(record, Game.time);
      const used = Game.cpu.getUsed() / limit;
      const predicted = this.profiler.average(record.pid) / limit;
      if (!Scheduler.shouldRun(tier, used, predicted, bucket)) {
        record.skipped++;
        summary.skipped++;
        this.profiler.fade(record.pid);
        continue;
      }
      if (this.runOne(record)) summary.ran++;
      else summary.crashed++;
    }

    for (const hook of this.actHooks) {
      try {
        hook();
      } catch (error) {
        Logger.error("Kernel", `Act hook failed: ${Kernel.describe(error)}`);
      }
    }

    if (Game.time % Tuning.MEMORY_GC_INTERVAL === 0) MemoryStore.collectGarbage();
    summary.cpu = Game.cpu.getUsed();
    CpuAccount.endTick(summary.cpu);
    this.lastTick = summary;
  }

  // The live object for a process, built from its record when needed.
  instance(pid: number): Process | undefined {
    const record = this.table.get(pid);
    if (!record || !this.registry.has(record.type)) return undefined;
    let instance = this.instances.get(pid);
    if (!instance) {
      instance = this.registry.create(record, this);
      this.instances.set(pid, instance);
    }
    return instance;
  }

  recordDecision(pid: number, text: string): void {
    const list = this.decisionLog.get(pid) ?? [];
    list.push(`tick ${Game.time}: ${text}`);
    while (list.length > Tuning.DECISIONS_KEPT) list.shift();
    this.decisionLog.set(pid, list);
    const record = this.table.get(pid);
    if (record) Logger.debug(record.label, text);
  }

  decisionsFor(pid: number): string[] {
    return [...(this.decisionLog.get(pid) ?? [])];
  }

  forget(pid: number): void {
    this.instances.delete(pid);
    this.decisionLog.delete(pid);
    this.profiler.forget(pid);
  }

  // Runs one process inside a safety net. Returns false if it crashed.
  private runOne(record: ProcessRecord): boolean {
    const before = Game.cpu.getUsed();
    let ok = true;
    try {
      const instance = this.instance(record.pid);
      if (!instance) return true;
      instance.run();
      record.crashes = 0;
    } catch (error) {
      ok = false;
      this.handleCrash(record, error);
    }
    record.lastRun = Game.time;
    record.skipped = 0;
    const cost = Game.cpu.getUsed() - before;
    this.profiler.record(record.pid, cost);
    // Booked to the colony the process belongs to, for cpu().
    CpuAccount.add("room", typeof record.state.room === "string" ? record.state.room : "empire", cost);
    CpuAccount.add("type", record.type, cost);
    return ok;
  }

  // One process failing must never stop the others. A process that keeps
  // failing is probably stuck on bad saved state, so after a few tries it is
  // restarted with a clean slate and the owner is told.
  private handleCrash(record: ProcessRecord, error: unknown): void {
    record.crashes++;
    Logger.error(record.label, `crashed (${record.crashes} in a row): ${Kernel.describe(error)}`);
    if (record.crashes < Tuning.CRASH_RESTART_AFTER) return;
    // Children are removed too: they were built on the state being discarded.
    for (const child of this.table.children(record.pid)) {
      for (const pid of this.table.remove(child.pid)) this.forget(pid);
    }
    const keep = Kernel.identityState(record);
    record.state = keep;
    record.crashes = 0;
    this.instances.delete(record.pid);
    Logger.notify(
      `Process "${record.label}" crashed ${Tuning.CRASH_RESTART_AFTER} times in a row and was restarted with clean state. Last error: ${Kernel.describe(error)}`,
    );
  }

  // The few facts that say what a process is for (its room) rather than what
  // it has learned. These survive a restart; everything else is discarded.
  private static identityState(record: ProcessRecord): Record<string, unknown> {
    const keep: Record<string, unknown> = {};
    if (typeof record.state.room === "string") keep.room = record.state.room;
    return keep;
  }

  private ensureRoot(): void {
    if (!this.table.root()) {
      this.table.add(this.rootType, this.rootLabel, "critical", null);
      Logger.info("Kernel", `Started root process "${this.rootLabel}"`);
    }
  }

  // After a code upload a saved record may name a process type that no
  // longer exists. It cannot be run, so it and its children are removed.
  private dropUnknownTypes(): void {
    for (const record of this.table.all()) {
      if (this.registry.has(record.type) || !this.table.get(record.pid)) continue;
      const removed = this.table.remove(record.pid);
      for (const pid of removed) this.forget(pid);
      Logger.warn(
        "Kernel",
        `Removed "${record.label}" and ${removed.length - 1} children: type "${record.type}" is not in this code`,
      );
    }
  }

  private static describe(error: unknown): string {
    if (error instanceof Error) return error.stack ?? error.message;
    return String(error);
  }
}
