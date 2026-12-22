import { Priority, ProcessRecord } from "./ProcessRecord";
import type { ProcessTable } from "./ProcessTable";

// What a process may ask of the kernel.
export interface KernelApi {
  readonly table: ProcessTable;
  recordDecision(pid: number, text: string): void;
  decisionsFor(pid: number): string[];
  forget(pid: number): void;
}

// The base class of everything the bot does. A process has one job, is run
// by the kernel when its turn comes, and keeps what it must remember in
// `state`, which is saved in Memory.
//
// Rules every process follows:
//   - Never keep anything important in ordinary class fields. The game can
//     throw the whole heap away between ticks; only `state` comes back.
//   - Always be able to say what it is doing: explain() is required.
export abstract class Process {
  readonly pid: number;
  private readonly firstRecord: ProcessRecord;

  constructor(
    record: ProcessRecord,
    protected readonly kernel: KernelApi,
  ) {
    this.pid = record.pid;
    this.firstRecord = record;
  }

  // This process's saved record, fetched from Memory every time it is
  // needed. The game rebuilds Memory from text at the start of every tick,
  // so a record object kept from an earlier tick is a dead copy: writing to
  // it changes nothing that is saved.
  protected get record(): ProcessRecord {
    return this.kernel.table.get(this.pid) ?? this.firstRecord;
  }

  get label(): string {
    return this.record.label;
  }

  // The process's saved facts. Subclasses narrow the type with their own getter.
  protected get state(): Record<string, unknown> {
    return this.record.state;
  }

  // The work. Called by the kernel when this process is scheduled.
  abstract run(): void;

  // What this process is doing and waiting for, in plain sentences.
  // Printed by explain("label") in the game console.
  abstract explain(): string[];

  // One short line shown next to the process in tree().
  status(): string {
    return "";
  }

  // The recent decisions this process recorded with decide().
  decisions(): string[] {
    return this.kernel.decisionsFor(this.pid);
  }

  // Do nothing for this many ticks. Sleeping costs no CPU at all.
  protected sleep(ticks: number): void {
    this.record.sleepUntil = Game.time + ticks;
  }

  // Start a child process unless one with this type and label already
  // exists. Safe to call every run: it never creates a duplicate.
  protected ensureChild(
    type: string,
    label: string,
    priority: Priority,
    state: Record<string, unknown> = {},
  ): ProcessRecord {
    return (
      this.kernel.table.findChild(this.pid, type, label) ??
      this.kernel.table.add(type, label, priority, this.pid, state)
    );
  }

  protected children(): ProcessRecord[] {
    return this.kernel.table.children(this.pid);
  }

  // Stop a child and everything it started.
  protected removeChild(pid: number): void {
    for (const removed of this.kernel.table.remove(pid)) this.kernel.forget(removed);
  }

  // Record a decision and its reason, so explain() can show why later.
  protected decide(reason: string): void {
    this.kernel.recordDecision(this.pid, reason);
  }
}
