import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ExpansionProcess } from "../../src/processes/empire/ExpansionProcess";
import { ScoutProcess } from "../../src/processes/colony/ScoutProcess";
import { Tuning } from "../../src/config/Tuning";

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
    g.Memory = { schema: Tuning.SCHEMA_VERSION, designated: ["W5N1", "W7N1"], intel: { W5N1: { at: 99000, owner: "Someone", sources: [], lairs: 0 } } };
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

  it("are looked at by scouts often, but not through a room whose owner may shoot them", () => {
    expect(ExpansionProcess.scoutRooms("W1N1").sort()).toEqual(["W5N1"]);
    expect(ScoutProcess.patience("W7N1", undefined, false, [])).toBe(Tuning.SCOUT_NAMED_TICKS);
  });
});
