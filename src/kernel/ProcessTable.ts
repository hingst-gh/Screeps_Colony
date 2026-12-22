import { Priority, ProcessRecord } from "./ProcessRecord";

// The list of every process that exists, kept in Memory.kernel. Think of it
// as the bot's task manager: who is running, who started whom.
export class ProcessTable {
  private get store(): KernelMemory {
    if (!Memory.kernel) Memory.kernel = { processes: {}, nextPid: 1 };
    return Memory.kernel;
  }

  add(
    type: string,
    label: string,
    priority: Priority,
    parent: number | null,
    state: Record<string, unknown> = {},
  ): ProcessRecord {
    const store = this.store;
    const record: ProcessRecord = {
      pid: store.nextPid++,
      type,
      parent,
      priority,
      label,
      state,
      sleepUntil: 0,
      // Starting at the current tick stops a brand new process looking as if
      // it had been waiting since the beginning of time.
      lastRun: Game.time,
      crashes: 0,
      skipped: 0,
    };
    store.processes[record.pid] = record;
    return record;
  }

  get(pid: number): ProcessRecord | undefined {
    return this.store.processes[pid];
  }

  // Every record, oldest first.
  all(): ProcessRecord[] {
    return Object.values(this.store.processes).sort((a, b) => a.pid - b.pid);
  }

  children(pid: number): ProcessRecord[] {
    return this.all().filter((r) => r.parent === pid);
  }

  findChild(parent: number, type: string, label: string): ProcessRecord | undefined {
    return this.children(parent).find((r) => r.type === type && r.label === label);
  }

  findByLabel(label: string): ProcessRecord | undefined {
    const wanted = label.toLowerCase();
    return this.all().find((r) => r.label.toLowerCase() === wanted);
  }

  // The process with no parent. There is exactly one.
  root(): ProcessRecord | undefined {
    return this.all().find((r) => r.parent === null);
  }

  // Removes a process and everything it started. Returns the pids removed.
  remove(pid: number): number[] {
    const removed: number[] = [];
    const visit = (id: number): void => {
      for (const child of this.children(id)) visit(child.pid);
      if (this.store.processes[id]) {
        delete this.store.processes[id];
        removed.push(id);
      }
    };
    visit(pid);
    return removed;
  }
}
