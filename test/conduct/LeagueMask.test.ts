import { describe, expect, it } from "vitest";
import { LeagueMask } from "../../src/conduct/LeagueMask";
import { Tuning } from "../../src/config/Tuning";

const note = (extra: Partial<RoomIntelMemory>): RoomIntelMemory => ({ at: 1000, sources: [{ id: "s", x: 10, y: 10, spots: 2, capacity: 1500 }], lairs: 0, core: false, others: [], ...extra });

describe("the league mask", () => {
  it("masks a room where a league member's fighters were posted lately, and lifts by itself", () => {
    const intel = note({ post: { Friend: 1000 }, post0: { Friend: 800 } });
    const mask = LeagueMask.check(intel, ["Friend"], 1200);
    expect(mask?.who).toEqual(["Friend"]);
    expect(mask?.until).toBe(1000 + Tuning.LEAGUE_GUARD_MEMORY);
    expect(LeagueMask.check(intel, ["Friend"], 1001 + Tuning.LEAGUE_GUARD_MEMORY)).toBeUndefined();
  });

  it("does not mask for a fighter that only walked through", () => {
    expect(LeagueMask.check(note({ post: { Friend: 1000 }, post0: { Friend: 960 } }), ["Friend"], 1100)).toBeUndefined();
    expect(LeagueMask.check(note({ post: { Friend: 1000 } }), ["Friend"], 1100)).toBeUndefined();
  });

  it("does not mask for fighters of a player outside the league", () => {
    expect(LeagueMask.check(note({ post: { Stranger: 1000 }, post0: { Stranger: 800 } }), ["Friend"], 1100)).toBeUndefined();
  });

  it("names their workers first when both were seen", () => {
    expect(LeagueMask.check(note({ post: { Friend: 1000 }, post0: { Friend: 800 }, seen: { Friend: 900 } }), ["Friend"], 1100)?.why).toContain("worked there");
  });
});
