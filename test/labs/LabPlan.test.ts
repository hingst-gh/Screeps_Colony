import { describe, expect, it } from "vitest";
import { LabPlan, LabState, Reactions } from "../../src/labs/LabPlan";

// A cut of the game's table: enough for the dismantle and heal chains.
const pair = (table: Reactions, a: string, b: string, product: string): void => {
  (table[a] ??= {})[b] = product;
  (table[b] ??= {})[a] = product;
};
const TABLE: Reactions = {};
pair(TABLE, "Z", "H", "ZH");
pair(TABLE, "O", "H", "OH");
pair(TABLE, "ZH", "OH", "ZH2O");
pair(TABLE, "ZH2O", "X", "XZH2O");
pair(TABLE, "L", "O", "LO");
const RECIPES = LabPlan.recipes(TABLE);

const lab = (id: string, x: number, y: number, mineral?: string, amount = 0, energy = 0): LabState => ({ id, x, y, mineral, amount, energy, cooldown: 0 });
const stamp = (n: number, at = { x: 10, y: 10 }): LabState[] => LabPlan.STAMP.slice(0, n).map((p, i) => lab(`l${i}`, at.x + p.x, at.y + p.y));

describe("the lab block", () => {
  it("keeps every lab within two tiles of the two feeders, and beside the open lane", () => {
    const [a, b] = LabPlan.STAMP;
    for (const p of LabPlan.STAMP) {
      expect(Math.max(Math.abs(p.x - a.x), Math.abs(p.y - a.y))).toBeLessThanOrEqual(2);
      expect(Math.max(Math.abs(p.x - b.x), Math.abs(p.y - b.y))).toBeLessThanOrEqual(2);
      expect(LabPlan.LANE.some((l) => Math.max(Math.abs(p.x - l.x), Math.abs(p.y - l.y)) === 1)).toBe(true);
    }
    expect(new Set([...LabPlan.STAMP, ...LabPlan.LANE].map((p) => `${p.x},${p.y}`)).size).toBe(14);
  });
  it("goes on the free ground nearest to storage without touching it", () => {
    const storage = { x: 25, y: 25 };
    const rock = (x: number, y: number): boolean => x < 20; // everything west of 20 is rock
    const at = LabPlan.block(storage, (x, y) => !rock(x, y) && !(x === storage.x && y === storage.y))!;
    expect(at).toBeDefined();
    const tiles = LabPlan.tiles(at);
    for (const t of tiles) {
      expect(t.x).toBeGreaterThanOrEqual(20);
      expect(Math.max(Math.abs(t.x - storage.x), Math.abs(t.y - storage.y))).toBeGreaterThanOrEqual(2);
      expect(Math.max(Math.abs(t.x - storage.x), Math.abs(t.y - storage.y))).toBeLessThanOrEqual(5);
    }
    expect(LabPlan.block(storage, () => false)).toBeUndefined();
  });
});

describe("which labs feed and which receive", () => {
  it("needs three labs, and uses the first two of the block as feeders", () => {
    expect(LabPlan.roles(stamp(2)).feeders).toBeUndefined();
    const three = LabPlan.roles(stamp(3));
    expect(three.feeders!.map((l) => l.id)).toEqual(["l0", "l1"]);
    expect(three.outputs.map((l) => l.id)).toEqual(["l2"]);
    const ten = LabPlan.roles(stamp(10));
    expect(ten.feeders!.map((l) => l.id)).toEqual(["l0", "l1"]);
    expect(ten.outputs.length).toBe(8);
  });
});

describe("what the labs make next", () => {
  const goals = ["XZH2O", "ZH2O", "ZH", "LO"];
  it("makes the first step of the highest goal it has the minerals for", () => {
    // Only Z and H: the first tier is all it can do.
    expect(LabPlan.next(goals, 3000, 100, { Z: 5000, H: 5000 }, RECIPES)).toEqual({ a: "Z", b: "H", product: "ZH" });
    // With O as well, it makes OH for the second tier once it has ZH.
    expect(LabPlan.next(goals, 3000, 100, { Z: 5000, H: 5000, O: 5000, ZH: 3000 }, RECIPES)).toEqual({ a: "H", b: "O", product: "OH" });
    expect(LabPlan.next(goals, 3000, 100, { ZH: 3000, OH: 500 }, RECIPES)).toEqual({ a: "ZH", b: "OH", product: "ZH2O" });
  });
  it("stops when every goal is met or nothing can be made", () => {
    expect(LabPlan.next(["ZH"], 3000, 100, { Z: 5000, H: 5000, ZH: 3000 }, RECIPES)).toBeUndefined();
    expect(LabPlan.next(goals, 3000, 100, { Z: 5000 }, RECIPES)).toBeUndefined();
    expect(LabPlan.next(goals, 3000, 100, { Z: 5000, H: 50 }, RECIPES)).toBeUndefined();
  });
});

describe("the keeper's moves for the labs", () => {
  const base = { batch: 1000, low: 100, unloadAt: 1000, boosts: {} };
  it("loads the feeders, and empties an output lab when it is full enough", () => {
    const labs = stamp(3);
    labs[2].mineral = "ZH";
    labs[2].amount = 1200;
    const jobs = LabPlan.jobs({ ...base, labs, roles: LabPlan.roles(labs), reaction: { a: "Z", b: "H", product: "ZH" }, storage: { Z: 5000, H: 400, energy: 50000 } });
    expect(jobs).toEqual([
      { from: "storage", to: "lab:l0", resource: "Z", amount: 1000, why: "to make ZH" },
      { from: "storage", to: "lab:l1", resource: "H", amount: 400, why: "to make ZH" },
      { from: "lab:l2", to: "storage", resource: "ZH", amount: 1200, why: "ZH made in the labs goes to storage" },
    ]);
  });
  it("clears out what does not belong before loading", () => {
    const labs = stamp(3);
    labs[0].mineral = "L";
    labs[0].amount = 300;
    labs[2].mineral = "LO";
    labs[2].amount = 20;
    const jobs = LabPlan.jobs({ ...base, labs, roles: LabPlan.roles(labs), reaction: { a: "Z", b: "H", product: "ZH" }, storage: { Z: 5000, H: 5000 } });
    expect(jobs.map((j) => `${j.from}>${j.to} ${j.amount} ${j.resource}`)).toEqual(["lab:l0>storage 300 L", "storage>lab:l1 1000 H", "lab:l2>storage 20 LO"]);
  });
  it("stocks a lab set aside for boosting first, with the compound and the energy", () => {
    const labs = stamp(3);
    labs[2].mineral = "ZH";
    labs[2].amount = 500;
    const roles = LabPlan.roles(labs);
    const boosts = LabPlan.assign(labs, roles, [{ compound: "XZH2O", amount: 750 }]);
    expect(boosts).toEqual({ l2: { compound: "XZH2O", amount: 750 } });
    const jobs = LabPlan.jobs({ ...base, labs, roles, boosts, storage: { XZH2O: 2000, energy: 50000 } });
    expect(jobs[0]).toMatchObject({ from: "lab:l2", to: "storage", resource: "ZH", amount: 500 });
    labs[2].mineral = undefined;
    labs[2].amount = 0;
    const next = LabPlan.jobs({ ...base, labs, roles, boosts, storage: { XZH2O: 2000, energy: 50000 } });
    expect(next[0]).toMatchObject({ from: "storage", to: "lab:l2", resource: "XZH2O", amount: 750 });
    expect(next[1]).toMatchObject({ from: "storage", to: "lab:l2", resource: "energy", amount: 2000 });
  });
  it("gives every compound a first load and its energy before topping any lab up", () => {
    const labs = stamp(6);
    const roles = LabPlan.roles(labs);
    const boosts = LabPlan.assign(labs, roles, [{ compound: "GO", amount: 1700 }, { compound: "LO", amount: 2500 }, { compound: "ZO", amount: 3000 }]);
    // One lab already holds part of its compound; the others are empty.
    const part = labs.find((l) => boosts[l.id]?.compound === "ZO")!;
    part.mineral = "ZO";
    part.amount = 1000;
    part.energy = 2000;
    const jobs = LabPlan.jobs({ ...base, labs, roles, boosts, storage: { GO: 9000, LO: 9000, ZO: 9000, energy: 50000 } });
    const order = jobs.filter((j) => j.to.startsWith("lab:")).map((j) => j.resource);
    expect(order.slice(0, 2).sort()).toEqual(["GO", "LO"]);
    expect(order.slice(2)).toEqual(["energy", "energy", "ZO"]);
  });
  it("gives the feeders up for boosting only when there are more compounds than output labs", () => {
    const labs = stamp(3);
    const roles = LabPlan.roles(labs);
    const boosts = LabPlan.assign(labs, roles, [{ compound: "B", amount: 300 }, { compound: "A", amount: 300 }]);
    expect(Object.keys(boosts)).toEqual(["l2", "l1"]);
    expect(boosts.l2.compound).toBe("A");
    // A lab already holding the compound keeps the job.
    labs[1].mineral = "A";
    expect(LabPlan.assign(labs, roles, [{ compound: "A", amount: 300 }])).toEqual({ l1: { compound: "A", amount: 300 } });
  });
});
