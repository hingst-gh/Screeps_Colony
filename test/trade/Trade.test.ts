import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { FactoryPlan, Recipe } from "../../src/trade/FactoryPlan";
import { MarketPlan } from "../../src/trade/MarketPlan";
import { StockPlan } from "../../src/trade/StockPlan";

// The game's own recipes for the things used here.
const recipes: Record<string, Recipe> = {
  zynthium_bar: { amount: 100, cooldown: 20, components: { Z: 500, energy: 200 } },
  utrium_bar: { amount: 100, cooldown: 20, components: { U: 500, energy: 200 } },
  Z: { amount: 500, cooldown: 20, components: { zynthium_bar: 100, energy: 200 } },
  alloy: { amount: 2, cooldown: 8, components: { zynthium_bar: 20, metal: 100, energy: 40 } },
  wire: { amount: 20, cooldown: 8, components: { utrium_bar: 20, silicon: 100, energy: 40 } },
  composite: { amount: 20, cooldown: 50, level: 1, components: { utrium_bar: 20, zynthium_bar: 20, energy: 20 } },
};

describe("what the factory makes", () => {
  it("makes nothing from the mineral alone", () => {
    expect(FactoryPlan.pick(recipes, { Z: 50000, energy: 100000 })).toBeUndefined();
  });
  it("presses a bar once the deposit resource for a good is in store", () => {
    expect(FactoryPlan.pick(recipes, { Z: 50000, energy: 100000, metal: 300 })).toBe("zynthium_bar");
  });
  it("makes the good once the bar is there", () => {
    expect(FactoryPlan.pick(recipes, { Z: 50000, energy: 100000, metal: 300, zynthium_bar: 100 })).toBe("alloy");
  });
  it("makes nothing when the mineral for the bar is missing, or the deposit resource is short", () => {
    expect(FactoryPlan.pick(recipes, { energy: 100000, metal: 300 })).toBeUndefined();
    expect(FactoryPlan.pick(recipes, { Z: 50000, energy: 100000, metal: 99, zynthium_bar: 100 })).toBeUndefined();
  });
  it("never picks a good that needs a factory level", () => {
    expect(FactoryPlan.pick(recipes, { utrium_bar: 500, zynthium_bar: 500, energy: 100000 })).toBeUndefined();
  });
});

describe("the keeper's moves", () => {
  const making = { product: "alloy", recipe: recipes.alloy };
  it("takes finished goods to the terminal first", () => {
    const jobs = StockPlan.jobs({ storage: { energy: 100000 }, terminal: { energy: 10000 }, factory: { alloy: 6 } });
    expect(jobs[0]).toMatchObject({ from: "factory", to: "terminal", resource: "alloy", amount: 6 });
  });
  it("stocks the factory for a few batches of what it makes, from storage", () => {
    const jobs = StockPlan.jobs({ storage: { energy: 100000, metal: 1000 }, terminal: { energy: 10000 }, factory: { zynthium_bar: 100 }, making });
    expect(jobs.map((j) => [j.resource, j.amount, j.from, j.to])).toEqual([
      ["metal", 100 * Tuning.FACTORY_BATCHES, "storage", "factory"],
      ["energy", 40 * Tuning.FACTORY_BATCHES, "storage", "factory"],
    ]);
  });
  it("leaves the factory alone while it still holds a batch", () => {
    const jobs = StockPlan.jobs({ storage: { energy: 100000, metal: 1000 }, terminal: { energy: 10000 }, factory: { zynthium_bar: 100, metal: 100, energy: 40 }, making });
    expect(jobs).toEqual([]);
  });
  it("keeps energy in the terminal, but only from what storage can spare", () => {
    const want = { from: "storage", to: "terminal", resource: "energy" };
    expect(StockPlan.jobs({ storage: { energy: 100000 }, terminal: {} })[0]).toMatchObject({ ...want, amount: Tuning.TERMINAL_ENERGY });
    expect(StockPlan.jobs({ storage: { energy: Tuning.TERMINAL_MIN_RESERVE + 500 }, terminal: {} })[0]).toMatchObject({ ...want, amount: 500 });
    expect(StockPlan.jobs({ storage: { energy: Tuning.TERMINAL_MIN_RESERVE }, terminal: {} })).toEqual([]);
    expect(StockPlan.jobs({ storage: { energy: 100000 }, terminal: { energy: Tuning.TERMINAL_ENERGY - 100 } })).toEqual([]);
  });
  it("has nothing to do without a terminal or factory", () => {
    expect(StockPlan.jobs({ storage: { energy: 100000, alloy: 5 } })).toEqual([]);
  });
});

describe("the keeper's moves at level 8", () => {
  const full = Tuning.POWER_SPAWN_ABOVE;
  it("loads the power spawn with power and energy while storage holds plenty", () => {
    const jobs = StockPlan.jobs({ storage: { energy: full, power: 500 }, powerSpawn: { stock: {}, power: 100, energy: 5000 } });
    expect(jobs.map((j) => [j.resource, j.amount, j.from, j.to])).toEqual([
      ["power", 100, "storage", "powerSpawn"],
      ["energy", 5000, "storage", "powerSpawn"],
    ]);
  });
  it("takes power from the terminal when storage has none, and leaves a stocked power spawn alone", () => {
    const fromTerminal = StockPlan.jobs({ storage: { energy: full }, terminal: { energy: Tuning.TERMINAL_ENERGY, power: 40 }, powerSpawn: { stock: { energy: 5000 }, power: 100, energy: 0 } });
    expect(fromTerminal).toEqual([expect.objectContaining({ from: "terminal", to: "powerSpawn", resource: "power", amount: 40 })]);
    expect(StockPlan.jobs({ storage: { energy: full, power: 500 }, powerSpawn: { stock: { power: 60, energy: 4000 }, power: 40, energy: 1000 } })).toEqual([]);
  });
  it("does not load the power spawn from a storage that is not well filled, or with no power in the room", () => {
    expect(StockPlan.jobs({ storage: { energy: full - 1, power: 500 }, powerSpawn: { stock: {}, power: 100, energy: 5000 } })).toEqual([]);
    expect(StockPlan.jobs({ storage: { energy: full }, powerSpawn: { stock: {}, power: 100, energy: 5000 } })).toEqual([]);
  });
  it("fills the nuker with energy above storage's mark and with ghodium the labs do not need", () => {
    const jobs = StockPlan.jobs({ storage: { energy: Tuning.NUKER_FILL_ABOVE + 7000, G: Tuning.NUKER_GHODIUM_KEEP + 300 }, nuker: { energy: 300000, ghodium: 5000 } });
    expect(jobs.map((j) => [j.resource, j.amount, j.from, j.to])).toEqual([
      ["G", 300, "storage", "nuker"],
      ["energy", 7000, "storage", "nuker"],
    ]);
  });
  it("leaves the nuker alone when storage is at its mark, ghodium is short, or it is full", () => {
    expect(StockPlan.jobs({ storage: { energy: Tuning.NUKER_FILL_ABOVE, G: Tuning.NUKER_GHODIUM_KEEP }, nuker: { energy: 300000, ghodium: 5000 } })).toEqual([]);
    expect(StockPlan.jobs({ storage: { energy: 900000, G: 9000 }, nuker: { energy: 0, ghodium: 0 } })).toEqual([]);
  });
});

describe("selling", () => {
  const cost = (amount: number, room: string): number => Math.ceil(amount * (room === "far" ? 0.5 : 0.1));
  it("takes the highest price, cut to what the order wants", () => {
    const sale = MarketPlan.bestSale(
      [
        { id: "a", price: 400, amount: 1000, roomName: "near" },
        { id: "b", price: 419, amount: 30, roomName: "far" },
      ],
      100,
      5000,
      cost,
    )!;
    expect(sale).toMatchObject({ id: "b", amount: 30, room: "far", energy: 15 });
  });
  it("on equal prices takes the one that costs less energy to reach", () => {
    const sale = MarketPlan.bestSale(
      [
        { id: "a", price: 419, amount: 1000, roomName: "far" },
        { id: "b", price: 419, amount: 1000, roomName: "near" },
      ],
      100,
      5000,
      cost,
    )!;
    expect(sale.id).toBe("b");
  });
  it("sells only as much as the terminal's energy can send, and nothing with none", () => {
    const orders = [{ id: "a", price: 419, amount: 1000, roomName: "far" }];
    expect(MarketPlan.bestSale(orders, 100, 20, cost)).toMatchObject({ amount: 40, energy: 20 });
    expect(MarketPlan.bestSale(orders, 100, 0, cost)).toBeUndefined();
  });
  it("ignores empty orders and orders with no room", () => {
    expect(MarketPlan.bestSale([{ id: "a", price: 419, amount: 0, roomName: "near" }, { id: "b", price: 419, amount: 50 }], 100, 5000, cost)).toBeUndefined();
  });
});

describe("the keeper's body", () => {
  it("is two CARRY per MOVE, up to 800 capacity", () => {
    expect(Bodies.build("keeper", 100)).toEqual([]);
    expect(Bodies.build("keeper", 300).filter((p) => p === "carry").length).toBe(4);
    expect(Bodies.build("keeper", 5000).length).toBe(24);
  });
});
