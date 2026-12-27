import { afterEach, describe, expect, it } from "vitest";
import { DepositPlan } from "../../src/deposits/DepositPlan";
import { Raiders } from "../../src/season/Raiders";
import { Season } from "../../src/season/Season";
import { Sim } from "../helpers/sim";

const shard = (name: string | undefined): void => {
  (Game as unknown as { shard?: { name: string } }).shard = name ? { name } : undefined;
};

describe("the season's highway raiders", () => {
  afterEach(() => shard(undefined));

  it("are a season rule only: off on the main world, on on the season shard", () => {
    new Sim("W1N1");
    shard("shard1");
    expect(Season.on()).toBe(false);
    expect(Season.usefulMinerals()).toBeUndefined();
    expect(Raiders.in("W1N1")).toBeUndefined();
    shard("shardSeason");
    expect(Season.on()).toBe(true);
    expect(Season.usefulMinerals()).toEqual(["Z", "L", "U", "K"]);
  });

  it("let a deposit be worked only while raider and node are both more than five tiles from it", () => {
    const deposit = { x: 20, y: 20 };
    expect(Raiders.workable(deposit, [], [])).toBe(true);
    expect(Raiders.workable(deposit, [{ x: 26, y: 20 }], [{ x: 20, y: 30 }])).toBe(true);
    expect(Raiders.workable(deposit, [{ x: 25, y: 20 }], [])).toBe(false);
    expect(Raiders.workable(deposit, [{ x: 40, y: 40 }], [{ x: 17, y: 24 }])).toBe(false);
  });

  it("make a creep step away within five tiles, and close four tiles round the raider to paths", () => {
    const raider = { x: 10, y: 10 };
    expect(Raiders.near({ x: 15, y: 12 }, [raider])).toEqual([raider]);
    expect(Raiders.near({ x: 16, y: 10 }, [raider])).toEqual([]);
    const shut = Raiders.blocked([raider]);
    expect(shut.length).toBe(81);
    expect(shut.some((p) => p.x === 14 && p.y === 6)).toBe(true);
    expect(shut.some((p) => p.x === 15)).toBe(false);
    // At the room's edge the border tiles stay open.
    expect(Raiders.blocked([{ x: 1, y: 1 }]).every((p) => p.x >= 1 && p.y >= 1)).toBe(true);
  });

  it("see the raider and the node's ruin in a highway room, and close the raider's tiles in the room's cost map", () => {
    const sim = new Sim("W1N1");
    sim.addRoom("W0N1");
    sim.addCreep("Keeper1", ["attack", "move"], 30, 30, "Source Keeper", "W0N1");
    sim.addCreep("watcher", ["move"], 5, 5, "me", "W0N1");
    shard("shardSeason");
    const found = Raiders.in("W0N1");
    expect(found?.raiders).toEqual([{ x: 30, y: 30 }]);
    const costs = Raiders.priced("W0N1", undefined)!;
    expect(costs.get(30, 30)).toBe(255);
    expect(costs.get(34, 26)).toBe(255);
    expect(costs.get(35, 30)).toBe(0);
    // A room with no raider in sight comes back as it was.
    expect(Raiders.priced("W1N1", undefined)).toBeUndefined();
  });

  it("do not make a highway room's lair a reason to leave its deposit", () => {
    const choice = { room: "E0S23", rooms: 3, note: { id: "d", x: 10, y: 10, type: "metal", cd: 5, until: 60000 } };
    // DepositProcess passes "guarded" as false in the season.
    expect(DepositPlan.refusal(choice, 1000, false, false)).toBeUndefined();
  });
});
