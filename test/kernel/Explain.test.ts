import { beforeEach, describe, expect, it } from "vitest";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { mockGame, MockGame } from "../helpers/mockGame";
import { testRegistry } from "../helpers/testProcesses";

describe("Explain", () => {
  let game: MockGame;
  let kernel: Kernel;
  beforeEach(() => {
    game = mockGame();
    kernel = new Kernel(testRegistry(), "parent", "Root");
    kernel.tick();
    kernel.table.root()!.state.kids = [["parent", "Colony A", "critical"], ["worker", "Conduct", "normal"]];
    game.nextTick();
    kernel.tick();
    kernel.table.findByLabel("Colony A")!.state.kids = [["worker", "Mining 1", "high"], ["sleeper", "Spawn", "high"]];
    for (let i = 0; i < 2; i++) {
      game.nextTick();
      kernel.tick();
    }
  });

  it("draws children indented under their parents", () => {
    const lines = Explain.tree(kernel).split("\n");
    expect(lines[0]).toMatch(/^Root/);
    expect(lines[1]).toMatch(/^├─ Colony A/);
    expect(lines[2]).toMatch(/^│ {2}├─ Mining 1 .*count 1/);
    expect(lines[3]).toMatch(/^│ {2}└─ Spawn .*sleeping \d+/);
    expect(lines[4]).toMatch(/^└─ Conduct .*count 2/);
    expect(lines[5]).toMatch(/^Last tick 1003: ran 5, skipped 0, crashed 0/);
  });

  it("can show a single branch", () => {
    const lines = Explain.tree(kernel, "colony a").split("\n");
    expect(lines[0]).toMatch(/^Colony A/);
    expect(lines).toHaveLength(4);
    expect(Explain.tree(kernel, "nowhere")).toBe('No process label contains "nowhere".');
  });

  it("explains a process by name, with its own words and recent decisions", () => {
    const text = Explain.explain(kernel, "mining 1");
    expect(text).toContain("Mining 1  (pid 4, type worker, priority high)");
    expect(text).toContain("Started by: Colony A");
    expect(text).toContain("Has run 1 times.");
    expect(text).toContain("tick 1003: ran 1 times");
  });

  it("explains by pid and reports sleep, skips and crashes", () => {
    const spawn = kernel.table.findByLabel("Spawn")!;
    spawn.skipped = 2;
    spawn.crashes = 1;
    const text = Explain.explain(kernel, spawn.pid);
    expect(text).toContain("Sleeping until tick");
    expect(text).toContain("Skipped 2 times in a row because CPU was short");
    expect(text).toContain("Crashed 1 times in a row");
  });

  it("suggests names when the target is unknown", () => {
    expect(Explain.explain(kernel, "mining")).toBe('Nothing is called "mining". Did you mean: "Mining 1"?');
    expect(Explain.explain(kernel, "zzz")).toContain("Run tree() to see every name.");
  });

  it("installs console commands that print and return their text", () => {
    Explain.install(kernel);
    const g = globalThis as unknown as { tree: () => string; explain: (t: string) => string; log: { level: (l: string, t?: string) => string } };
    game.logs.length = 0;
    expect(g.tree()).toContain("Root");
    expect(g.explain("Conduct")).toContain("Conduct");
    expect(g.log.level("debug", "Mining")).toBe('Log level for "Mining" is now debug');
    expect(game.logs).toHaveLength(3);
    expect(Memory.log?.tags.Mining).toBe("debug");
  });
});

describe("the explain contract", () => {
  it("every real process type can explain itself", () => {
    mockGame();
    const registry = registerAll(new ProcessRegistry());
    const kernel = new Kernel(registry, "empire", "Empire");
    expect(registry.types().length).toBeGreaterThan(0);
    for (const type of registry.types()) {
      const record = kernel.table.add(type, `Test ${type}`, "normal", null, { room: "W1N1" });
      const lines = registry.create(record, kernel).explain();
      expect(lines.length, `${type} must explain itself`).toBeGreaterThan(0);
      expect(lines.every((l) => l.trim().length > 0)).toBe(true);
    }
  });
});
