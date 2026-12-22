import { describe, expect, it } from "vitest";
import { MemoryStore } from "../../src/kernel/MemoryStore";
import { mockGame } from "../helpers/mockGame";

describe("MemoryStore", () => {
  it("wipes the old bot's Memory and stamps the schema", () => {
    mockGame({ memory: { empire: { rooms: {} }, diplomacy: {}, creeps: { a: {} } } });
    expect(MemoryStore.boot()).toBe(true);
    expect(Object.keys(Memory).sort()).toEqual(["log", "schema"]);
    expect(Memory.schema).toBe(1);
  });

  it("leaves Memory alone when the schema matches", () => {
    mockGame({ memory: { schema: 1, kernel: { processes: {}, nextPid: 7 } } });
    expect(MemoryStore.boot()).toBe(false);
    expect(Memory.kernel?.nextPid).toBe(7);
  });

  it("wipes Memory when the schema is from another version", () => {
    mockGame({ memory: { schema: 99, kernel: { processes: {}, nextPid: 7 } } });
    expect(MemoryStore.boot()).toBe(true);
    expect(Memory.kernel).toBeUndefined();
  });

  it("drops memory of dead creeps only", () => {
    mockGame({ memory: { schema: 1, creeps: { alive: {}, dead: {} } } });
    (Game.creeps as Record<string, unknown>).alive = {};
    expect(MemoryStore.collectGarbage()).toBe(1);
    expect(Object.keys((Memory as unknown as { creeps: object }).creeps)).toEqual(["alive"]);
  });

  it("copes with no creep memory at all", () => {
    mockGame({ memory: { schema: 1 } });
    expect(MemoryStore.collectGarbage()).toBe(0);
  });
});
