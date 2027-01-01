import { beforeEach, describe, expect, it } from "vitest";
import { Kernel } from "../../src/kernel/Kernel";
import { mockGame, MockGame } from "../helpers/mockGame";
import { runs, testRegistry } from "../helpers/testProcesses";

function boot(kids: Array<[string, string, string]>, game: MockGame): Kernel {
  const kernel = new Kernel(testRegistry(), "parent", "Root");
  kernel.tick(); // creates the root
  kernel.table.root()!.state.kids = kids;
  game.nextTick();
  kernel.tick(); // root starts its children
  game.nextTick();
  return kernel;
}

describe("Kernel", () => {
  let game: MockGame;
  beforeEach(() => {
    game = mockGame();
    runs.length = 0;
  });

  it("creates the root process on the first tick", () => {
    const kernel = new Kernel(testRegistry(), "parent", "Root");
    kernel.tick();
    expect(kernel.table.all().map((r) => r.label)).toEqual(["Root"]);
    expect(kernel.table.root()?.priority).toBe("critical");
  });

  it("wipes Memory left by the old bot without failing", () => {
    game = mockGame({ memory: { empire: { phase: "grow" }, missions: {}, creeps: {} } });
    new Kernel(testRegistry(), "parent", "Root").tick();
    expect((Memory as unknown as Record<string, unknown>).empire).toBeUndefined();
    expect(Memory.schema).toBe(1);
    expect(Memory.kernel?.processes[1].label).toBe("Root");
  });

  it("rebuilds the same tree after a global reset, with no duplicates", () => {
    const first = boot([["worker", "A", "normal"], ["worker", "B", "low"]], game);
    first.tick();
    const before = JSON.stringify(first.table.all().map((r) => [r.pid, r.label, r.parent]));
    const countA = first.table.findByLabel("A")!.state.count;

    // A global reset: every object is gone, only Memory remains.
    game.nextTick();
    const second = new Kernel(testRegistry(), "parent", "Root");
    second.tick();
    game.nextTick();
    second.tick();

    expect(JSON.stringify(second.table.all().map((r) => [r.pid, r.label, r.parent]))).toBe(before);
    expect(second.table.findByLabel("A")!.state.count).toBe((countA as number) + 2);
  });

  it("keeps running other processes when one crashes", () => {
    const kernel = boot([["crash", "Bad", "high"], ["worker", "Good", "normal"]], game);
    runs.length = 0;
    kernel.tick();
    expect(runs).toContain("Bad");
    expect(runs).toContain("Good");
    expect(kernel.lastTick.crashed).toBe(1);
    expect(kernel.table.findByLabel("Bad")!.crashes).toBe(1);
  });

  it("restarts a process with clean state after 3 crashes in a row and notifies once", () => {
    const kernel = boot([["crash", "Bad", "high"]], game);
    const bad = kernel.table.findByLabel("Bad")!;
    bad.state.room = "W1N1";
    for (let i = 0; i < 2; i++) {
      kernel.tick();
      game.nextTick();
    }
    expect(bad.crashes).toBe(2);
    expect(game.notifications).toHaveLength(0);
    kernel.tick();
    expect(bad.crashes).toBe(0);
    expect(bad.state).toEqual({ room: "W1N1" }); // identity kept, junk gone
    expect(game.notifications).toHaveLength(1);
    expect(game.notifications[0]).toContain('"Bad"');
  });

  it("resets the crash count after a successful run", () => {
    const kernel = boot([["worker", "Good", "normal"]], game);
    kernel.table.findByLabel("Good")!.crashes = 2;
    kernel.tick();
    expect(kernel.table.findByLabel("Good")!.crashes).toBe(0);
  });

  it("removes a process whose type is not in this code, with its children", () => {
    const kernel = boot([["worker", "Keep", "normal"]], game);
    const ghost = kernel.table.add("ghost", "Ghost", "normal", kernel.table.root()!.pid);
    kernel.table.add("worker", "Ghost child", "normal", ghost.pid);
    kernel.tick();
    expect(kernel.table.all().map((r) => r.label)).toEqual(["Root", "Keep"]);
    expect(game.logs.join("\n")).toContain('type "ghost" is not in this code');
  });

  it("replaces a root whose type no longer exists", () => {
    const table = new Kernel(testRegistry(), "parent", "Root").table;
    Memory.schema = 1;
    table.add("ghost", "Old root", "critical", null);
    const kernel = new Kernel(testRegistry(), "parent", "Root");
    kernel.tick();
    expect(kernel.table.all().map((r) => r.label)).toEqual(["Root"]);
  });

  it("runs only critical work when CPU is nearly used up, and counts the skips", () => {
    const kernel = boot([["worker", "High", "high"], ["worker", "Low", "low"]], game);
    runs.length = 0;
    game.setCpuUsed(59.4); // 99 percent of the 60 limit
    kernel.tick();
    expect(runs).toEqual(["Root"]);
    expect(kernel.lastTick.skipped).toBe(2);
    expect(kernel.table.findByLabel("Low")!.skipped).toBe(1);
    game.setCpuUsed(0);
    game.nextTick();
    kernel.tick();
    expect(kernel.table.findByLabel("Low")!.skipped).toBe(0);
  });

  it("eventually runs a low process that keeps being squeezed out", () => {
    const kernel = boot([["worker", "Low", "low"]], game);
    game.setCpuUsed(36); // 60 percent: low is shed, normal is not
    runs.length = 0;
    for (let i = 0; i < 50; i++) {
      kernel.tick();
      game.nextTick();
    }
    expect(runs).not.toContain("Low");
    for (let i = 0; i < 3; i++) {
      kernel.tick();
      game.nextTick();
    }
    expect(runs).toContain("Low");
  });

  it("does not run a sleeping process until it wakes", () => {
    const kernel = boot([["sleeper", "Zed", "normal"]], game);
    runs.length = 0;
    for (let i = 0; i < 11; i++) {
      kernel.tick();
      game.nextTick();
    }
    expect(runs.filter((r) => r === "Zed")).toHaveLength(2);
  });

  it("lets a process in again after one very long run, instead of refusing it for ever", () => {
    const kernel = boot([["worker", "Heavy", "normal"]], game);
    const pid = kernel.table.findByLabel("Heavy")!.pid;
    // Seen live: one run of 94 CPU against a limit of 60.
    kernel.profiler.record(pid, 94);
    let refused = 0;
    let ran = -1;
    for (let i = 0; i < 200 && ran < 0; i++) {
      game.nextTick();
      game.setCpuUsed(0);
      runs.length = 0;
      kernel.tick();
      if (runs.includes("Heavy")) ran = i;
      else refused++;
    }
    expect(refused).toBeGreaterThan(5);
    expect(ran).toBeGreaterThan(0);
    expect(ran).toBeLessThan(100);
  });

  it("always runs act hooks, even when every process is skipped or one hook fails", () => {
    const kernel = boot([["worker", "Low", "low"]], game);
    let acted = 0;
    kernel.onAct(() => {
      throw new Error("hook broke");
    });
    kernel.onAct(() => acted++);
    game.setCpuUsed(59.9);
    kernel.tick();
    expect(acted).toBe(1);
  });

  it("keeps only the last 5 decisions of a process", () => {
    const kernel = boot([["worker", "W", "normal"]], game);
    for (let i = 0; i < 8; i++) {
      kernel.tick();
      game.nextTick();
    }
    const pid = kernel.table.findByLabel("W")!.pid;
    expect(kernel.decisionsFor(pid)).toHaveLength(5);
    expect(kernel.decisionsFor(pid)[4]).toContain("ran 8 times");
  });

  it("cleans up dead creeps' memory on the collection tick", () => {
    game = mockGame({ tick: 1200, memory: { schema: 1, creeps: { gone: {} } } });
    new Kernel(testRegistry(), "parent", "Root").tick();
    expect((Memory as unknown as { creeps: object }).creeps).toEqual({});
  });
});

import { MemoryStore } from "../../src/kernel/MemoryStore";
describe("a respawn", () => {
  it("clears what Memory says about rooms that are no longer ours, and keeps the players", () => {
    mockGame();
    const g = Game as unknown as { rooms: Record<string, unknown> };
    Memory.schema = 1;
    Memory.colonies = { W1N1: { stage: 2, stageSince: 1, spawn: {}, threat: 0 } } as never;
    Memory.players = { Foe: { acts: [], war: 5 } } as never;
    Memory.intel = { W2N1: {} } as never;
    g.rooms = { W1N1: { name: "W1N1", controller: { my: true } } };
    expect(MemoryStore.respawned()).toBe(false);
    g.rooms = {};
    expect(MemoryStore.respawned()).toBe(false); // between rooms: nothing owned yet
    g.rooms = { W9N9: { name: "W9N9", controller: { my: true } } };
    expect(MemoryStore.respawned()).toBe(true);
    expect(Memory.colonies).toBeUndefined();
    expect(Memory.intel).toBeUndefined();
    expect((Memory.players as unknown as Record<string, { war?: number; acts: unknown[] }>).Foe).toEqual({ acts: [] });
    expect(Memory.schema).toBe(1);
  });
});
