import { beforeEach, describe, expect, it } from "vitest";
import { Conduct } from "../../src/conduct/Conduct";
import { Rules } from "../../src/conduct/Rules";
import { Tuning } from "../../src/config/Tuning";
import { mockGame, MockGame } from "../helpers/mockGame";

const PEACE = Tuning.COOPERATIVE_AFTER_PEACE_TICKS;
const ONE_ACT = Tuning.HOSTILITY_TO_PEACE_RATIO * PEACE;

describe("Rules", () => {
  it("fades one ordinary act in three times the time cooperation takes to earn", () => {
    expect(ONE_ACT).toBe(3 * PEACE);
    expect(Rules.fadeTicksPerPoint() * Rules.weightOf("creep")).toBe(ONE_ACT);
    const record: PlayerMemory = { weight: Rules.weightOf("creep"), at: 1000, acts: [] };
    expect(Rules.stance(record, 1000 + ONE_ACT - 1)).toBe("hostile");
    expect(Rules.stance(record, 1000 + ONE_ACT)).toBe("neutral");
  });
  it("weighs buildings above creeps, the controller above both, unseen deaths least", () => {
    expect(Rules.weightOf("structure")).toBeGreaterThan(Rules.weightOf("creep"));
    expect(Rules.weightOf("controller")).toBeGreaterThan(Rules.weightOf("structure"));
    expect(Rules.weightOf("inferred")).toBeLessThan(Rules.weightOf("creep"));
  });
  it("keeps repeat offenders hostile longer, up to a cap", () => {
    const record: PlayerMemory = { weight: 0, at: 0, acts: [] };
    record.weight = Rules.weightAfterAct(record, "creep", 0);
    record.weight = Rules.weightAfterAct(record, "creep", 0);
    expect(Rules.hostileTicksLeft(record, 0)).toBe(2 * ONE_ACT);
    for (let i = 0; i < 50; i++) record.weight = Rules.weightAfterAct(record, "controller", 0);
    expect(record.weight).toBe(Tuning.HOSTILITY_MAX_WEIGHT);
  });
  it("lets the bot attack NPC enemies anywhere, hostile players only in its territory, others never", () => {
    expect(Rules.mayTarget("Invader", "neutral", false)).toBe(true);
    expect(Rules.mayTarget("Source Keeper", "neutral", true)).toBe(true);
    expect(Rules.mayTarget("Screeps", "hostile", true)).toBe(false);
    expect(Rules.mayTarget("Neighbor", "hostile", true)).toBe(true);
    expect(Rules.mayTarget("Neighbor", "hostile", false)).toBe(false);
    expect(Rules.mayTarget("Neighbor", "neutral", true)).toBe(false);
    expect(Rules.mayTarget("Neighbor", "cooperative", true)).toBe(false);
  });
  it("does not call a harvester armed", () => {
    expect(Rules.isArmed(["work", "carry", "move"])).toBe(false);
    expect(Rules.isArmed(["ranged_attack", "move"])).toBe(true);
    expect(Rules.isArmed(["claim", "move"])).toBe(true);
  });
  it("calls it staging only when several combat roles wait in one place", () => {
    const T = Tuning.STAGING_TICKS;
    expect(Rules.isStaging([{ roles: ["attack"], stayed: T }, { roles: ["heal"], stayed: T }])).toBe(true);
    // Walking through: nobody has stayed long enough.
    expect(Rules.isStaging([{ roles: ["attack"], stayed: 3 }, { roles: ["heal"], stayed: 3 }])).toBe(false);
    // One creep, or several of a single role, is not staging.
    expect(Rules.isStaging([{ roles: ["attack", "heal"], stayed: T }])).toBe(false);
    expect(Rules.isStaging([{ roles: ["attack"], stayed: T }, { roles: ["attack"], stayed: T }])).toBe(false);
    // Unarmed creeps never count.
    expect(Rules.isStaging([{ roles: [], stayed: T }, { roles: [], stayed: T }, { roles: ["attack"], stayed: T }])).toBe(false);
  });
  it("limits the offensive parts a once-hostile player may keep waiting", () => {
    const T = Tuning.STAGING_TICKS;
    const limit = Tuning.STAGING_PARTS_ONCE_HOSTILE;
    expect(Rules.offensiveParts(["attack", "ranged_attack", "heal", "move", "work"])).toBe(2);
    expect(Rules.overStagingLimit([{ roles: ["attack"], stayed: T, parts: limit }])).toBe(false);
    expect(Rules.overStagingLimit([{ roles: ["attack"], stayed: T, parts: limit + 1 }])).toBe(true);
    // Parts of several waiting creeps add up; creeps still moving do not count.
    expect(Rules.overStagingLimit([{ roles: ["attack"], stayed: T, parts: limit }, { roles: ["attack"], stayed: T, parts: 1 }])).toBe(true);
    expect(Rules.overStagingLimit([{ roles: ["attack"], stayed: 3, parts: limit + 5 }])).toBe(false);
  });

  it("gives a large or dangerous force of a neutral player no first shot", () => {
    // Small: never, whether or not the towers could hold it.
    expect(Rules.isOverwhelming("neutral", Tuning.FORCE_MIN_PARTS - 1, false)).toBe(false);
    // Middling: only when the towers cannot hold it alone.
    expect(Rules.isOverwhelming("neutral", Tuning.FORCE_MIN_PARTS, true)).toBe(false);
    expect(Rules.isOverwhelming("neutral", Tuning.FORCE_MIN_PARTS, false)).toBe(true);
    // Large: always.
    expect(Rules.isOverwhelming("neutral", Tuning.FORCE_LARGE_PARTS, true)).toBe(true);
    // Only neutral players.
    expect(Rules.isOverwhelming("cooperative", 500, false)).toBe(false);
  });

  it("holds staging against neutral players only", () => {
    expect(Rules.stagingApplies("neutral")).toBe(true);
    expect(Rules.stagingApplies("cooperative")).toBe(false);
  });
});

describe("Conduct", () => {
  let game: MockGame;
  beforeEach(() => {
    game = mockGame({ memory: { schema: 1 } });
    game.setRooms([{ name: "W1N1", my: true }]);
  });

  it("treats everyone as neutral until they act", () => {
    expect(Conduct.stanceOf("Neighbor")).toBe("neutral");
    expect(Conduct.mayTarget("Neighbor", "W1N1")).toBe(false);
    expect(Conduct.describe()).toEqual(["No other player is on record. Everyone is neutral."]);
  });
  it("keeps no record of NPC owners", () => {
    expect(Conduct.mayTarget("Invader", "W9N9")).toBe(true);
    Conduct.record("Screeps", "W1N1", "something");
    Conduct.record("Invader", "W1N1", "attacked our spawn");
    expect(Memory.players ?? {}).toEqual({});
  });
  it("makes a player hostile after an act, in our rooms only, and neutral again when it fades", () => {
    Conduct.record("Neighbor", "W1N1", "attacked our creep", "creep");
    expect(Conduct.mayTarget("Neighbor", "W1N1")).toBe(true);
    expect(Conduct.mayTarget("Neighbor", "W5N5")).toBe(false);
    game.setTick(1000 + ONE_ACT);
    expect(Conduct.stanceOf("Neighbor")).toBe("neutral");
  });
  it("emails the owner when a player turns hostile, not for every act after", () => {
    Conduct.record("Neighbor", "W1N1", "attacked our spawn", "structure");
    Conduct.record("Neighbor", "W1N1", "attacked our spawn", "structure");
    expect(game.notifications).toHaveLength(1);
    expect(game.notifications[0]).toContain("Neighbor is now treated as hostile: attacked our spawn");
  });
  it("keeps only the last 5 acts and can forgive", () => {
    for (let i = 0; i < 7; i++) Conduct.record("Neighbor", "W1N1", `act ${i}`);
    expect(Memory.players!.Neighbor.acts).toHaveLength(5);
    expect(Conduct.forgive("Neighbor")).toBe(true);
    expect(Conduct.stanceOf("Neighbor")).toBe("neutral");
    expect(Conduct.forgive("Nobody")).toBe(false);
  });
  it("makes a peaceful visitor cooperative over time, and tells the owner", () => {
    for (let t = 0; t < PEACE - 10; t += 10) Conduct.notePeace("Neighbor", 10);
    expect(Conduct.stanceOf("Neighbor")).toBe("neutral");
    Conduct.notePeace("Neighbor", 10);
    expect(Conduct.stanceOf("Neighbor")).toBe("cooperative");
    expect(game.notifications.join()).toContain("Neighbor is now treated as cooperative");
  });
  it("ends cooperation at once on a hostile act, and starts the peace count again", () => {
    Conduct.ally("Friend");
    expect(Conduct.stanceOf("Friend")).toBe("cooperative");
    Conduct.record("Friend", "W1N1", "attacked our creep", "creep");
    expect(Conduct.stanceOf("Friend")).toBe("hostile");
    expect(game.notifications[0]).toContain("They were cooperative until now");
    game.setTick(1000 + ONE_ACT);
    expect(Conduct.stanceOf("Friend")).toBe("neutral");
    expect(Memory.players!.Friend.peace).toBe(0);
  });
  it("does not count time toward cooperation while a player is hostile", () => {
    Conduct.record("Neighbor", "W1N1", "attacked our creep", "creep");
    Conduct.notePeace("Neighbor", PEACE);
    expect(Memory.players!.Neighbor.peace).toBe(0);
  });
  it("lets the owner make and unmake allies", () => {
    Conduct.ally("Friend");
    expect(Conduct.describe()[0]).toBe("Friend: cooperative (set by you)");
    expect(Conduct.unally("Friend")).toBe(true);
    expect(Conduct.stanceOf("Friend")).toBe("neutral");
  });
  it("converts a record from the first version of the rules", () => {
    Memory.players = { Old: { hostileUntil: 1000 + 600, acts: [] } };
    expect(Conduct.isHostile("Old")).toBe(false); // read-only check sees no weight yet
    Conduct.describe();
    expect(Conduct.isHostile("Old")).toBe(true);
    game.setTick(1000 + 601);
    expect(Conduct.isHostile("Old")).toBe(false);
  });
  it("alerts about armed strangers once per cooldown", () => {
    expect(Conduct.alertDue("Neighbor")).toBe(true);
    expect(Conduct.alertDue("Neighbor")).toBe(false);
    game.setTick(1000 + Tuning.ALERT_COOLDOWN_TICKS);
    expect(Conduct.alertDue("Neighbor")).toBe(true);
  });

  it("an ally is no longer at war, declared enemy or not", () => {
    Conduct.sworn("Foe");
    expect(Conduct.atWar()).toContain("Foe");
    Conduct.ally("Foe");
    expect(Conduct.atWar()).not.toContain("Foe");
    expect(Conduct.stanceOf("Foe")).toBe("cooperative");
    Conduct.unally("Foe");
    expect(Conduct.atWar()).not.toContain("Foe");
  });

  it("a league member survives a stray shot, not a sustained attack", () => {
    Conduct.league("Friend2");
    for (let i = 0; i < Tuning.ALLY_BREAK_ACTS - 1; i++) Conduct.record("Friend2", "W1N1", "attacked a creep");
    expect(Conduct.stanceOf("Friend2")).toBe("cooperative");
    expect(Conduct.atWar()).not.toContain("Friend2");
    Conduct.record("Friend2", "W1N1", "attacked a creep");
    expect(Conduct.stanceOf("Friend2")).toBe("hostile");
  });

  it("a league member who attacks our controller is out at once", () => {
    Conduct.league("Friend3");
    Conduct.record("Friend3", "W1N1", "attacked our controller", "controller");
    expect(Conduct.stanceOf("Friend3")).toBe("hostile");
    expect(Conduct.inLeague("Friend3")).toBe(false);
  });
});
