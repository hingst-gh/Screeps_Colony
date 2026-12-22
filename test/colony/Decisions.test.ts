import { beforeEach, describe, expect, it } from "vitest";
import { SpawnChoice } from "../../src/colony/SpawnChoice";
import { Conduct } from "../../src/conduct/Conduct";
import { HostileActs, Party } from "../../src/conduct/HostileActs";
import { Stages } from "../../src/config/Stages";
import { TowerPlan } from "../../src/defense/TowerPlan";
import { Matcher } from "../../src/hauling/Matcher";
import { Placement } from "../../src/layout/Placement";
import { mockGame, MockGame } from "../helpers/mockGame";

function req(key: string, kind: SpawnRequest["kind"], want: number, priority: number): SpawnRequest {
  return { key, role: "hauler", kind, want, priority, by: "Test", reason: "test", tick: 0 };
}

describe("Stages.compute", () => {
  const base = { level: 1, energyCapacity: 300, hasStorage: false, hasTerminal: false };
  it("follows what the colony has built", () => {
    expect(Stages.compute(base)).toBe(1);
    expect(Stages.compute({ ...base, level: 2, energyCapacity: 500 })).toBe(1);
    expect(Stages.compute({ ...base, level: 2, energyCapacity: 550 })).toBe(2);
    expect(Stages.compute({ ...base, level: 4, energyCapacity: 1300, hasStorage: true })).toBe(3);
    expect(Stages.compute({ ...base, level: 6, energyCapacity: 2300, hasStorage: true, hasTerminal: true })).toBe(4);
    expect(Stages.compute({ ...base, level: 8, energyCapacity: 12900, hasStorage: true, hasTerminal: true })).toBe(5);
  });
  it("drops a damaged colony back", () => {
    // Level 4 but its extensions were destroyed: back to pioneers.
    expect(Stages.compute({ ...base, level: 4, energyCapacity: 300 })).toBe(1);
  });
});

describe("SpawnChoice.pick", () => {
  it("does nothing when every wish is filled", () => {
    expect(SpawnChoice.pick([req("hauler", "hauler", 2, 70)], { hauler: 2 }, 550, 550, 0).action).toBe("none");
  });

  it("serves the highest priority shortfall first", () => {
    const d = SpawnChoice.pick(
      [req("upgrader", "worker", 1, 40), req("miner:a", "miner", 1, 80), req("hauler", "hauler", 2, 70)],
      { hauler: 1 },
      550,
      550,
      0,
    );
    expect(d.action).toBe("spawn");
    if (d.action === "spawn") expect(d.request.key).toBe("miner:a");
  });

  it("waits for a full-size body when the wish is not urgent", () => {
    const d = SpawnChoice.pick([req("hauler", "hauler", 1, 70)], {}, 300, 550, 0);
    expect(d.action).toBe("wait");
    if (d.action === "wait") expect(d.reason).toBe("saving for a full-size body: 300 of 450 energy");
  });

  it("spawns a smaller body at once when urgent", () => {
    const d = SpawnChoice.pick([req("hauler", "hauler", 1, 90)], {}, 300, 550, 0);
    expect(d.action).toBe("spawn");
    if (d.action === "spawn") expect(d.body).toHaveLength(6);
  });

  it("gives up waiting after 150 ticks", () => {
    expect(SpawnChoice.pick([req("hauler", "hauler", 1, 70)], {}, 300, 550, 149).action).toBe("wait");
    expect(SpawnChoice.pick([req("hauler", "hauler", 1, 70)], {}, 300, 550, 150).action).toBe("spawn");
  });

  it("waits, and says for what, when even the smallest body is unaffordable", () => {
    const d = SpawnChoice.pick([req("pioneer", "worker", 1, 100)], {}, 120, 300, 0);
    expect(d.action).toBe("wait");
    if (d.action === "wait") expect(d.reason).toBe("needs 200 energy, has 120");
  });
});

describe("Matcher", () => {
  const here = { x: 10, y: 10 };
  it("picks the pickup that fills the hauler best for the least walking", () => {
    const near = { id: "near", pos: { x: 12, y: 10 }, available: 100, decays: false };
    const farBig = { id: "far", pos: { x: 40, y: 10 }, available: 2000, decays: false };
    expect(Matcher.pickSupply(here, 100, [near, farBig], 50)?.id).toBe("near");
    expect(Matcher.pickSupply(here, 800, [near, farBig], 50)?.id).toBe("far");
  });
  it("ignores amounts too small to be worth a trip, including fully reserved ones", () => {
    const crumbs = { id: "c", pos: { x: 11, y: 10 }, available: 49, decays: true };
    const reserved = { id: "r", pos: { x: 11, y: 10 }, available: -200, decays: false };
    expect(Matcher.pickSupply(here, 100, [crumbs, reserved], 50)).toBeUndefined();
  });
  it("delivers to the most important recipient, nearest among equals, skipping the satisfied", () => {
    const tower = { id: "tower", pos: { x: 11, y: 10 }, need: 500, priority: 7, what: "tower" };
    const farExt = { id: "extFar", pos: { x: 30, y: 10 }, need: 50, priority: 9, what: "ext" };
    const nearExt = { id: "extNear", pos: { x: 14, y: 10 }, need: 50, priority: 9, what: "ext" };
    const fullExt = { id: "extFull", pos: { x: 10, y: 11 }, need: 0, priority: 9, what: "ext" };
    expect(Matcher.pickDemand(here, [tower, farExt, nearExt, fullExt])?.id).toBe("extNear");
    expect(Matcher.pickDemand(here, [fullExt])).toBeUndefined();
  });
});

describe("Placement", () => {
  it("lays extensions on a checkerboard, nearest ring first, never beside the spawn", () => {
    const spots = Placement.extensionSpots({ x: 25, y: 25 }, () => true, 12);
    expect(spots).toHaveLength(12);
    for (const s of spots) {
      expect(Math.max(Math.abs(s.x - 25), Math.abs(s.y - 25))).toBeGreaterThanOrEqual(2);
      expect((s.x + s.y) % 2).toBe(0);
    }
    // The first 8 all come from the ring two tiles out.
    expect(spots.slice(0, 8).every((s) => Math.max(Math.abs(s.x - 25), Math.abs(s.y - 25)) === 2)).toBe(true);
  });
  it("skips tiles that are not free and stays off the room edge", () => {
    const spots = Placement.extensionSpots({ x: 4, y: 4 }, (x, y) => !(x === 6 && y === 6), 20);
    expect(spots.some((s) => s.x === 6 && s.y === 6)).toBe(false);
    expect(spots.every((s) => s.x >= 3 && s.y >= 3)).toBe(true);
  });
  it("puts a source's container on the walkable side nearest the spawn", () => {
    const spot = Placement.containerSpot({ x: 10, y: 20 }, { x: 25, y: 25 }, (x, y) => !(x === 11 && y === 21));
    expect(spot).toEqual({ x: 11, y: 20 });
    expect(Placement.containerSpot({ x: 10, y: 20 }, { x: 25, y: 25 }, () => false)).toBeUndefined();
  });
  it("puts the upgraders' container two tiles from the controller, toward the spawn", () => {
    expect(Placement.controllerSpot({ x: 40, y: 10 }, { x: 25, y: 25 }, () => true)).toEqual({ x: 38, y: 12 });
  });
});

describe("HostileActs.fromEvents", () => {
  const codes = { attack: 1, attackController: 3, hitBack: 5 };
  const parties: Record<string, Party> = {
    theirs: { mine: false, owner: "Neighbor", kind: "creep" },
    ours: { mine: true, owner: "me", kind: "creep" },
    spawn: { mine: true, owner: "me", kind: "spawn" },
    other: { mine: false, owner: "Third", kind: "creep" },
  };
  const resolve = (id: string): Party | null => parties[id] ?? null;

  it("counts an attack by another player on our property", () => {
    const acts = HostileActs.fromEvents([{ event: 1, objectId: "theirs", data: { targetId: "spawn", attackType: 1 } }], resolve, codes, true);
    expect(acts).toEqual([{ player: "Neighbor", what: "attacked our spawn" }]);
  });
  it("does not count our own attacks, fights between others, or vanished attackers", () => {
    const events = [
      { event: 1, objectId: "ours", data: { targetId: "theirs", attackType: 1 } },
      { event: 1, objectId: "theirs", data: { targetId: "other", attackType: 1 } },
      { event: 1, objectId: "gone", data: { targetId: "spawn", attackType: 1 } },
    ];
    expect(HostileActs.fromEvents(events, resolve, codes, true)).toEqual([]);
  });
  it("does not count the automatic hit-back when we struck first", () => {
    expect(HostileActs.fromEvents([{ event: 1, objectId: "theirs", data: { targetId: "ours", attackType: 5 } }], resolve, codes, true)).toEqual([]);
  });
  it("counts an attack on our controller, but not on someone else's", () => {
    const event = [{ event: 3, objectId: "theirs" }];
    expect(HostileActs.fromEvents(event, resolve, codes, true)).toEqual([{ player: "Neighbor", what: "attacked our controller" }]);
    expect(HostileActs.fromEvents(event, resolve, codes, false)).toEqual([]);
  });
});

describe("Conduct", () => {
  let game: MockGame;
  beforeEach(() => (game = mockGame({ memory: { schema: 1 } })));

  it("treats everyone as neutral until they act", () => {
    expect(Conduct.mayTarget("Neighbor")).toBe(false);
    expect(Conduct.describe()).toEqual(["No player has ever acted hostile. Everyone is neutral."]);
  });
  it("always allows firing on Invaders and Source Keepers, never on the Screeps NPC", () => {
    expect(Conduct.mayTarget("Invader")).toBe(true);
    expect(Conduct.mayTarget("Source Keeper")).toBe(true);
    expect(Conduct.mayTarget("Screeps")).toBe(false);
    Conduct.record("Screeps", "W1N1", "something");
    expect(Memory.players ?? {}).toEqual({});
  });
  it("makes a player hostile for 1,500 ticks after their latest act, then neutral again", () => {
    Conduct.record("Neighbor", "W24S27", "attacked our spawn");
    expect(Conduct.mayTarget("Neighbor")).toBe(true);
    game.setTick(1000 + 1499);
    expect(Conduct.mayTarget("Neighbor")).toBe(true);
    Conduct.record("Neighbor", "W24S27", "attacked our tower");
    game.setTick(1000 + 1499 + 1499);
    expect(Conduct.mayTarget("Neighbor")).toBe(true);
    game.setTick(1000 + 1499 + 1500);
    expect(Conduct.mayTarget("Neighbor")).toBe(false);
  });
  it("emails the owner when a player turns hostile, not for every act after", () => {
    Conduct.record("Neighbor", "W24S27", "attacked our spawn");
    Conduct.record("Neighbor", "W24S27", "attacked our spawn");
    expect(game.notifications).toHaveLength(1);
  });
  it("keeps only the last 5 acts and can forgive", () => {
    for (let i = 0; i < 7; i++) Conduct.record("Neighbor", "W24S27", `act ${i}`);
    expect(Memory.players!.Neighbor.acts.map((a) => a.what)).toEqual(["act 2", "act 3", "act 4", "act 5", "act 6"]);
    expect(Conduct.forgive("Neighbor")).toBe(true);
    expect(Conduct.mayTarget("Neighbor")).toBe(false);
    expect(Conduct.forgive("Nobody")).toBe(false);
  });
});

describe("TowerPlan.choose", () => {
  const towers = [
    { id: "t1", pos: { x: 25, y: 25 }, energy: 1000 },
    { id: "t2", pos: { x: 30, y: 25 }, energy: 400 },
  ];
  it("focuses every tower on the hostile nearest any tower", () => {
    const orders = TowerPlan.choose(towers, [{ id: "far", pos: { x: 5, y: 5 } }, { id: "near", pos: { x: 32, y: 25 } }], [{ id: "hurt", pos: { x: 25, y: 26 } }], []);
    expect(orders).toEqual([
      { tower: "t1", action: "attack", target: "near" },
      { tower: "t2", action: "attack", target: "near" },
    ]);
  });
  it("heals when nobody may be attacked, then repairs only above the reserve", () => {
    expect(TowerPlan.choose(towers, [], [{ id: "hurt", pos: { x: 25, y: 26 } }], [{ id: "road", pos: { x: 1, y: 1 } }])[0]).toEqual({ tower: "t1", action: "heal", target: "hurt" });
    const repairs = TowerPlan.choose(towers, [], [], [{ id: "road", pos: { x: 1, y: 1 } }]);
    expect(repairs).toEqual([{ tower: "t1", action: "repair", target: "road" }]);
  });
  it("gives no order to a tower that cannot afford one", () => {
    expect(TowerPlan.choose([{ id: "t", pos: { x: 1, y: 1 }, energy: 5 }], [{ id: "h", pos: { x: 2, y: 2 } }], [], [])).toEqual([]);
  });
});
