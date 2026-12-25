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

describe("the factory beyond the first goods", () => {
  const full: Record<string, Recipe> = {
    ...recipes,
    battery: { amount: 50, cooldown: 10, components: { energy: 600 } },
    energy: { amount: 500, cooldown: 10, components: { battery: 50 } },
    oxidant: { amount: 100, cooldown: 20, components: { O: 500, energy: 200 } },
    switch: { amount: 5, cooldown: 70, level: 1, components: { wire: 40, oxidant: 95, utrium_bar: 35, energy: 20 } },
    transistor: { amount: 1, cooldown: 59, level: 2, components: { switch: 4, wire: 15, reductant: 85, energy: 8 } },
  };
  it("finds the bar a mineral is pressed into", () => {
    expect(FactoryPlan.barOf(full, "Z")).toBe("zynthium_bar");
    expect(FactoryPlan.barOf(full, "O")).toBe("oxidant");
    expect(FactoryPlan.barOf(full, "metal")).toBeUndefined();
  });
  it("presses a mineral the room has too much of, after any goods", () => {
    expect(FactoryPlan.pick(full, { Z: 70000, energy: 100000 }, { press: ["Z"] })).toBe("zynthium_bar");
    expect(FactoryPlan.pick(full, { Z: 70000, energy: 100000, zynthium_bar: 100, metal: 300 }, { press: ["Z"] })).toBe("alloy");
    expect(FactoryPlan.pick(full, { Z: 70000, energy: 100000 })).toBeUndefined();
  });
  it("opens bars again when the labs are short of the mineral, before anything else", () => {
    expect(FactoryPlan.pick(full, { zynthium_bar: 300, energy: 100000, metal: 300 }, { unpack: ["Z"] })).toBe("Z");
    expect(FactoryPlan.pick(full, { zynthium_bar: 50, energy: 100000 }, { unpack: ["Z"] })).toBeUndefined();
  });
  it("makes batteries from too much energy and opens them when energy is low", () => {
    expect(FactoryPlan.pick(full, { energy: 700000 }, { batteries: "make" })).toBe("battery");
    expect(FactoryPlan.pick(full, { energy: 10, battery: 400 }, { batteries: "open" })).toBe("energy");
    expect(FactoryPlan.pick(full, { energy: 700000 })).toBeUndefined();
  });
  it("makes the goods of its level only while a power creep runs it, and what they wait for", () => {
    const stock = { wire: 100, oxidant: 100, utrium_bar: 100, energy: 100000 };
    expect(FactoryPlan.pick(full, stock, { level: 1, powered: true })).toBe("switch");
    expect(FactoryPlan.pick(full, stock, { level: 1, powered: false })).toBeUndefined();
    expect(FactoryPlan.pick(full, stock, { level: 2, powered: true })).toBeUndefined();
    // Oxidant is missing: it is pressed from oxygen first.
    expect(FactoryPlan.pick(full, { wire: 100, O: 3000, utrium_bar: 100, energy: 100000 }, { level: 1, powered: true })).toBe("oxidant");
    // Wire is missing and so is the silicon for it: nothing toward the switch.
    expect(FactoryPlan.pick(full, { oxidant: 100, utrium_bar: 100, energy: 100000 }, { level: 1, powered: true })).toBeUndefined();
    // Composite is kept up to a small stock, after the chain goods.
    expect(FactoryPlan.pick(full, { utrium_bar: 100, zynthium_bar: 100, energy: 100000 }, { level: 1, powered: true, commonsKeep: 1000 })).toBe("composite");
    expect(FactoryPlan.pick(full, { utrium_bar: 100, zynthium_bar: 100, composite: 1000, energy: 100000 }, { level: 1, powered: true, commonsKeep: 1000 })).toBeUndefined();
  });
  it("asks for pressing above the high mark, or above the market's keep when bars pay more", () => {
    const facts = { energy: 100000, labs: 3, minerals: ["Z", "U", "O"], unpackBelow: 1000, pressAbove: 60000, sellAbove: 20000, barPays: () => false, batteryAbove: 600000, batteryBelow: 50000 };
    expect(FactoryPlan.wishes(full, { Z: 61000, U: 30000, O: 5000 }, facts)).toEqual({ unpack: [], press: ["Z"], batteries: undefined });
    expect(FactoryPlan.wishes(full, { Z: 61000, U: 30000, O: 5000 }, { ...facts, barPays: (m) => m === "U" }).press).toEqual(["Z", "U"]);
    expect(FactoryPlan.wishes(full, { Z: 100 }, facts).unpack).toEqual(["Z"]);
    expect(FactoryPlan.wishes(full, { Z: 100 }, { ...facts, labs: 0 }).unpack).toEqual([]);
    expect(FactoryPlan.wishes(full, {}, { ...facts, energy: 700000 }).batteries).toBe("make");
    expect(FactoryPlan.wishes(full, {}, { ...facts, energy: 20000 }).batteries).toBe("open");
  });
  it("sells the first goods unless a factory of ours takes them further, and then what that factory makes", () => {
    expect(FactoryPlan.finished(full, [])).toEqual(["alloy", "wire", "cell", "condensate"]);
    expect(FactoryPlan.finished(full, [1])).toEqual(["alloy", "cell", "condensate", "composite", "switch"]);
    expect(FactoryPlan.finished(full, [1, 2])).toEqual(["alloy", "cell", "condensate", "composite", "transistor"]);
  });
});

describe("the keeper's moves", () => {
  it("fetches what the factory made for storage once a load has gathered, but not what it is using", () => {
    const state = { storage: { energy: 100000 }, terminal: { energy: Tuning.TERMINAL_ENERGY }, made: ["zynthium_bar", "battery", "energy"] };
    expect(StockPlan.jobs({ ...state, factory: { zynthium_bar: 400, battery: 600, energy: 4000, metal: 900 } }).map((j) => [j.resource, j.amount, j.to])).toEqual([["battery", 600, "storage"]]);
    const alloy = { product: "alloy", recipe: recipes.alloy };
    expect(StockPlan.jobs({ ...state, making: alloy, factory: { zynthium_bar: 900, metal: 900, energy: 9000 } })).toEqual([]);
    expect(StockPlan.jobs({ ...state, factory: { energy: 9000 } })[0]).toMatchObject({ resource: "energy", amount: 4000, from: "factory", to: "storage" });
  });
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
  it("carries 1,000 ghodium to the controller for a safe mode, before the nuker gets any", () => {
    const jobs = StockPlan.jobs({ storage: { energy: 50000, G: 2500 }, nuker: { energy: 0, ghodium: 5000 }, safeMode: true });
    expect(jobs.map((j) => [j.resource, j.amount, j.from, j.to])).toEqual([["G", 1000, "storage", "controller"]]);
    // Split between storage and terminal: gathered in storage first.
    const split = StockPlan.jobs({ storage: { energy: 50000, G: 400 }, terminal: { energy: 10000, G: 700 }, safeMode: true });
    expect(split.map((j) => [j.resource, j.amount, j.from, j.to])).toContainEqual(["G", 700, "terminal", "storage"]);
    // Too little in the room: nothing moves for it.
    expect(StockPlan.jobs({ storage: { energy: 50000, G: 400 }, terminal: { energy: 10000, G: 100 }, safeMode: true }).filter((j) => j.resource === "G")).toEqual([]);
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
    expect(Bodies.build("keeper", 5000).length).toBe(30);
    // 1,000 capacity: the ghodium of one safe mode in a single load.
    expect(Bodies.build("keeper", 5000).filter((p) => p === "carry").length * 50).toBe(1000);
  });
});
