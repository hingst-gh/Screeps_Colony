import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ExpansionProcess } from "../../src/processes/empire/ExpansionProcess";
import { ScoutProcess } from "../../src/processes/colony/ScoutProcess";
import { Tuning } from "../../src/config/Tuning";
import { ExpansionPlan } from "../../src/expansion/ExpansionPlan";

// A row of rooms W1N1 .. W9N1, each open to the next; W5N1 is owned by
// another player.
const g = globalThis as unknown as { Game: unknown; Memory: unknown };
const kept = { Game: g.Game, Memory: g.Memory };

describe("rooms the owner named to claim", () => {
  beforeEach(() => {
    const exits = (room: string): Record<string, string> => {
      const n = Number(room.slice(1, 2));
      const out: Record<string, string> = {};
      if (n > 1) out["7"] = `W${n - 1}N1`;
      if (n < 9) out["3"] = `W${n + 1}N1`;
      return out;
    };
    g.Game = { time: 100000, rooms: {}, spawns: {}, creeps: {}, map: { describeExits: exits, getRoomStatus: () => ({ status: "normal" }) } };
    g.Memory = { schema: Tuning.SCHEMA_VERSION, designated: ["W5N1", "W7N1"], intel: { W5N1: { at: 99000, owner: "Someone", lvl: 3, tw: 1, sources: [], lairs: 0 } } };
  });
  afterEach(() => {
    g.Game = kept.Game;
    g.Memory = kept.Memory;
  });

  it("are in reach beyond the usual range, but nothing is reached through another player's room", () => {
    const reach = ExpansionProcess.reachOf("W1N1");
    expect(reach.get("W5N1")).toBe(4); // further than EXPAND_RANGE 2, and owned: still where we are going
    expect(reach.has("W7N1")).toBe(false); // only through W5N1
    expect(reach.has("W4N1")).toBe(false); // not named: the usual range holds
  });

  it("are reached through an owned room that was seen without tower and spawn", () => {
    delete (Memory.intel as Record<string, { tw?: number }>).W5N1.tw;
    (Game as { time: number }).time += 100; // past the kept list
    expect(ExpansionProcess.reachOf("W1N1").get("W7N1")).toBe(6);
    expect(ExpansionProcess.scoutRooms("W1N1").sort()).toEqual(["W5N1", "W7N1"]);
  });

  it("have their controller's end worked out: each downgrade is followed by half the next level's time", () => {
    // Level 3, next downgrade at 75,789,327 (the live case).
    expect(ExpansionPlan.neutralAt(3, 75789327)).toBe(75789327 + 5001 + 10001);
    expect(ExpansionPlan.neutralAt(1, 500)).toBe(500);
    // Four rooms away: 100 ticks early at the controller, 200 to walk, 9 to make.
    expect(ExpansionPlan.claimerLeaves(10000, 4)).toBe(10000 - 100 - 200 - 9);
    const intel = { at: 1000, owner: "Someone", lvl: 1, down: 1500, ctrl: { x: 20, y: 20 }, sources: [{ id: "a", x: 1, y: 1, spots: 3, capacity: 3000 }, { id: "b", x: 9, y: 9, spots: 3, capacity: 3000 }], lairs: 0, core: false, others: [] } as RoomIntelMemory;
    const context = { me: "me", now: 1200, distance: 4, worked: 0, designated: true };
    expect(ExpansionPlan.refusal(intel, context)).toBe("Someone owns it");
    expect(ExpansionPlan.refusal(intel, { ...context, vacant: true })).toBeUndefined();
  });

  it("are looked at by scouts often, but not through a room whose owner may shoot them", () => {
    expect(ExpansionProcess.scoutRooms("W1N1").sort()).toEqual(["W5N1"]);
    expect(ScoutProcess.patience("W7N1", undefined, false, [])).toBe(Tuning.SCOUT_NAMED_TICKS);
  });
});
