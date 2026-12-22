import { beforeEach, describe, expect, it } from "vitest";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { ProcessTable } from "../../src/kernel/ProcessTable";
import { mockGame } from "../helpers/mockGame";

describe("ProcessTable", () => {
  let table: ProcessTable;
  beforeEach(() => {
    mockGame({ memory: { schema: 1 } });
    table = new ProcessTable();
  });

  it("gives increasing pids and never reuses one", () => {
    const a = table.add("worker", "A", "normal", null);
    const b = table.add("worker", "B", "normal", a.pid);
    table.remove(b.pid);
    const c = table.add("worker", "C", "normal", a.pid);
    expect([a.pid, b.pid, c.pid]).toEqual([1, 2, 3]);
  });

  it("removes a process together with everything it started", () => {
    const root = table.add("parent", "Root", "critical", null);
    const mid = table.add("parent", "Mid", "normal", root.pid);
    const leaf = table.add("worker", "Leaf", "low", mid.pid);
    const other = table.add("worker", "Other", "low", root.pid);
    expect(table.remove(mid.pid).sort()).toEqual([mid.pid, leaf.pid].sort());
    expect(table.all().map((r) => r.label)).toEqual(["Root", "Other"]);
    expect(table.get(other.pid)).toBeDefined();
  });

  it("finds a process by label whatever the letter case", () => {
    table.add("worker", "Mining B", "normal", null);
    expect(table.findByLabel("mining b")?.label).toBe("Mining B");
    expect(table.findByLabel("mining c")).toBeUndefined();
  });

  it("starts a new process as if it had just run, so it is not seen as starved", () => {
    expect(table.add("worker", "A", "low", null).lastRun).toBe(Game.time);
  });

  it("keeps its records in Memory", () => {
    table.add("worker", "A", "normal", null);
    expect(Object.keys(Memory.kernel!.processes)).toEqual(["1"]);
    expect(new ProcessTable().all()).toHaveLength(1);
  });
});

describe("ProcessRegistry", () => {
  it("says clearly when a type is unknown", () => {
    mockGame();
    const record = new ProcessTable().add("ghost", "Ghost", "low", null);
    expect(() => new ProcessRegistry().create(record, {} as never)).toThrow('No process class registered for type "ghost"');
  });
});
