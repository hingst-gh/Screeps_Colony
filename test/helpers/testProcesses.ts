import { Process } from "../../src/kernel/Process";
import { Priority } from "../../src/kernel/ProcessRecord";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";

// Small processes used only by tests.
export const runs: string[] = [];

export class ParentProcess extends Process {
  run(): void {
    runs.push(this.label);
    const kids = (this.state.kids as Array<[string, string, Priority]> | undefined) ?? [];
    for (const [type, label, priority] of kids) this.ensureChild(type, label, priority);
  }
  explain(): string[] {
    return ["Starts the children listed in its state."];
  }
}

export class WorkerProcess extends Process {
  run(): void {
    runs.push(this.label);
    this.state.count = ((this.state.count as number | undefined) ?? 0) + 1;
    this.decide(`ran ${this.state.count} times`);
  }
  override status(): string {
    return `count ${this.state.count ?? 0}`;
  }
  explain(): string[] {
    return [`Has run ${this.state.count ?? 0} times.`];
  }
}

export class CrashProcess extends Process {
  run(): void {
    runs.push(this.label);
    this.state.junk = "bad";
    throw new Error("boom");
  }
  explain(): string[] {
    return ["Always fails."];
  }
}

export class SleeperProcess extends Process {
  run(): void {
    runs.push(this.label);
    this.sleep(10);
  }
  explain(): string[] {
    return ["Sleeps 10 ticks after each run."];
  }
}

export function testRegistry(): ProcessRegistry {
  const registry = new ProcessRegistry();
  registry.register("parent", ParentProcess);
  registry.register("worker", WorkerProcess);
  registry.register("crash", CrashProcess);
  registry.register("sleeper", SleeperProcess);
  return registry;
}
