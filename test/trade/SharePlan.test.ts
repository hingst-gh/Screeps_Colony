import { describe, expect, it } from "vitest";
import { SharePlan, ShareRoom, ShareSettings } from "../../src/trade/SharePlan";

const S: ShareSettings = { minerals: ["H", "O", "Z", "K", "U", "L", "X"], mineralWant: 3000, mineralKeep: 6000, mineralKeepNoLabs: 1000, mineralBatch: 3000, energyLow: 20000, energyHigh: 150000, energyBatch: 10000 };
const room = (name: string, over: Partial<ShareRoom> = {}): ShareRoom => ({ room: name, stock: {}, energy: 60000, labs: 0, busy: false, attacked: false, ...over });
const all = (): boolean => true;
const full = { H: 9000, O: 9000, Z: 9000, K: 9000, U: 9000, L: 9000, X: 9000 };

describe("sharing boost compounds", () => {
  const C: ShareSettings = { ...S, compounds: ["XUH2O", "XLHO2"], compoundWant: 1500, compoundKeep: 3000, compoundBatch: 1500 };
  it("sends a compound to a room with a lab that holds too little, from what the giver holds above its own stock", () => {
    const sends = SharePlan.sends([room("A", { labs: 1, stock: { XLHO2: 1500 } }), room("B", { labs: 10, stock: { XUH2O: 5000, XLHO2: 3200 } })], all, C);
    expect(sends.map((x) => `${x.from}>${x.to} ${x.amount} ${x.resource}`)).toEqual(["B>A 1500 XUH2O"]);
  });
  it("sends nothing to a room without a lab, nothing under ten parts' worth, and nothing by default", () => {
    expect(SharePlan.sends([room("A", { stock: {} }), room("B", { labs: 10, stock: { XUH2O: 9000 } })], all, C)).toEqual([]);
    expect(SharePlan.sends([room("A", { labs: 3, stock: full }), room("B", { labs: 10, stock: { ...full, XUH2O: 3200, XLHO2: 3000 } })], all, C)).toEqual([]);
    expect(SharePlan.sends([room("A", { labs: 3, stock: full }), room("B", { labs: 10, stock: { ...full, XUH2O: 9000 } })], all, S)).toEqual([]);
  });
  it("serves a room under attack first, with twice the stock, and the giver goes down to its own want", () => {
    const rooms = [
      room("A", { labs: 3, attacked: true, stock: { ...full, XUH2O: 2000, XLHO2: 3000 } }),
      room("B", { labs: 10, stock: { ...full, XUH2O: 2500, XLHO2: 9000 } }),
      room("C", { labs: 3, stock: { ...full, XUH2O: 0, XLHO2: 3000 } }),
    ];
    // B's one send goes to A, although C holds less; 2,500 less the 1,500 it wants leaves 1,000.
    expect(SharePlan.sends(rooms, all, C).map((x) => `${x.from}>${x.to} ${x.amount} ${x.resource}`)).toEqual(["B>A 1000 XUH2O"]);
  });
  it("does not send back and forth: the receiver ends under what a giver must hold", () => {
    const after = [room("A", { labs: 1, stock: { XUH2O: 1500, XLHO2: 1500 } }), room("B", { labs: 10, stock: { XUH2O: 3500, XLHO2: 3000 } })];
    expect(SharePlan.sends(after, all, C)).toEqual([]);
  });
});

describe("sharing between our rooms", () => {
  it("sends a base mineral to a room whose labs are short of it, from the room that can best spare it", () => {
    const sends = SharePlan.sends(
      [room("A", { labs: 3, stock: { ...full, H: 200 } }), room("B", { stock: { H: 20000 } }), room("C", { labs: 3, stock: { ...full, H: 7000 } })],
      all,
      S,
    );
    expect(sends).toEqual([{ from: "B", to: "A", resource: "H", amount: 3000, why: "A's labs hold 200 H; B can spare 19000" }]);
  });
  it("gives only what is above what the giver keeps, and nothing to rooms without labs", () => {
    // C has labs and keeps 6,000: it can spare 1,000. B has no labs and wants nothing.
    const sends = SharePlan.sends([room("A", { labs: 3, stock: { ...full, H: 0 } }), room("B", { stock: {} }), room("C", { labs: 6, stock: { ...full, H: 7000 } })], all, S);
    expect(sends.map((x) => `${x.from}>${x.to} ${x.amount} ${x.resource}`)).toEqual(["C>A 1000 H"]);
    expect(SharePlan.sends([room("A", { labs: 3, stock: { ...full, H: 0 } }), room("C", { labs: 3, stock: { ...full, H: 6050 } })], all, S)).toEqual([]);
  });
  it("uses each sending room once, skips a busy one, and needs a terminal connection", () => {
    const rooms = [room("A", { labs: 3, stock: { ...full, H: 0, O: 0 } }), room("B", { stock: { H: 20000, O: 20000 } }), room("D", { stock: { O: 5000 } })];
    expect(SharePlan.sends(rooms, all, S).map((x) => `${x.from}>${x.to} ${x.resource}`)).toEqual(["B>A H", "D>A O"]);
    rooms[1].busy = true;
    expect(SharePlan.sends(rooms, all, S).map((x) => `${x.from}>${x.to} ${x.resource}`)).toEqual(["D>A O"]);
    expect(SharePlan.sends(rooms, () => false, S)).toEqual([]);
  });
  it("sends energy to a room that has run dry, sooner when it is under attack, before any mineral", () => {
    const rooms = [room("A", { energy: 5000, labs: 3, stock: { ...full, H: 0 } }), room("B", { energy: 400000, stock: { H: 20000 } })];
    const sends = SharePlan.sends(rooms, all, S);
    expect(sends.map((x) => `${x.from}>${x.to} ${x.amount} ${x.resource}`)).toEqual(["B>A 10000 energy"]);
    // 30,000 is enough in peace, not under attack.
    expect(SharePlan.sends([room("A", { energy: 30000 }), room("B", { energy: 400000 })], all, S)).toEqual([]);
    expect(SharePlan.sends([room("A", { energy: 30000, attacked: true }), room("B", { energy: 400000 })], all, S).length).toBe(1);
    // A room under attack gives none, and neither does one that is not rich.
    expect(SharePlan.sends([room("A", { energy: 0 }), room("B", { energy: 400000, attacked: true }), room("C", { energy: 100000 })], all, S)).toEqual([]);
  });
});

describe("carrying out a send", () => {
  const order = { resource: "H", amount: 3000 };
  it("has a level 8 room feed its spare energy to a room still growing", () => {
    const F = { ...S, feedAbove: 300000, feedBelow: 300000, feedBatch: 20000 };
    const sends = SharePlan.sends([room("Old", { energy: 500000, level: 8 }), room("Young", { energy: 120000, level: 6 }), room("Baby", { energy: 80000, level: 4 })], all, F);
    expect(sends.map((x) => [x.from, x.to, x.resource, x.amount])).toEqual([["Old", "Baby", "energy", 20000]]);
    // Not from a room that is not at level 8, not to an attacked room, not to a rich one, not when the giver is at its mark.
    expect(SharePlan.sends([room("Old", { energy: 500000, level: 7 }), room("Young", { energy: 120000, level: 6 })], all, F)).toEqual([]);
    expect(SharePlan.sends([room("Old", { energy: 500000, level: 8 }), room("Young", { energy: 120000, level: 6, attacked: true })], all, F).filter((x) => x.amount === 20000)).toEqual([]);
    expect(SharePlan.sends([room("Old", { energy: 500000, level: 8 }), room("Young", { energy: 350000, level: 6 })], all, F)).toEqual([]);
    expect(SharePlan.sends([room("Old", { energy: 250000, level: 8 }), room("Young", { energy: 120000, level: 6 })], all, F)).toEqual([]);
    // Without the settings nothing changes.
    expect(SharePlan.sends([room("Old", { energy: 500000, level: 8 }), room("Young", { energy: 120000, level: 6 })], all, S)).toEqual([]);
  });
  it("stocks a factory with a level with the bars and lower goods its recipes need", () => {
    const recipes = {
      composite: { level: 1, components: { utrium_bar: 20, zynthium_bar: 20, energy: 20 } },
      tube: { level: 1, components: { alloy: 40, zynthium_bar: 16, energy: 8 } },
      fixtures: { level: 2, components: { composite: 20, alloy: 41, oxidant: 161, energy: 8 } },
      alloy: { components: { zynthium_bar: 20, metal: 100, energy: 40 } },
    };
    const G = { ...S, recipes, goodsBatches: 5, barKeep: 2000 };
    const rooms = [
      room("One", { factory: 1, stock: { zynthium_bar: 500, alloy: 10 } }),
      room("Zero", { factory: 0, stock: { alloy: 300, utrium_bar: 2300 } }),
      room("Two", { factory: 2, stock: { alloy: 900 } }),
    ];
    const sends = SharePlan.sends(rooms, all, G);
    // Alloy from the room that can best spare it (Two keeps ten batches for itself);
    // utrium bars from above what their room keeps. One send per giver.
    expect(sends.map((x) => [x.from, x.to, x.resource, x.amount])).toEqual([
      ["Two", "One", "alloy", 190],
      ["Zero", "One", "utrium_bar", 100],
    ]);
    // A room that needs the part itself gives none of its ten batches.
    rooms[2].stock.alloy = 400;
    expect(SharePlan.sends(rooms, all, G).map((x) => [x.from, x.resource])).toEqual([["Zero", "alloy"]]);
    // No factory level, no recipes given, or stocked already: nothing.
    expect(SharePlan.sends([room("A", { factory: 0, stock: {} }), room("B", { stock: { alloy: 900, utrium_bar: 9000 } })], all, G)).toEqual([]);
    expect(SharePlan.sends(rooms, all, S)).toEqual([]);
  });
  it("has the keeper bring the goods, then the energy, then sends", () => {
    expect(SharePlan.step(order, { energy: 10000 }, { H: 20000, energy: 50000 }, 300, 0)).toEqual({ do: "stage", resource: "H", amount: 3000 });
    expect(SharePlan.step(order, { H: 3000, energy: 100 }, { energy: 50000 }, 300, 0)).toEqual({ do: "stage", resource: "energy", amount: 200 });
    expect(SharePlan.step(order, { H: 3000, energy: 300 }, {}, 300, 0)).toEqual({ do: "send" });
    expect(SharePlan.step(order, { H: 3000, energy: 300 }, {}, 300, 4).do).toBe("wait");
    expect(SharePlan.step(order, { H: 1000 }, {}, 300, 0).do).toBe("wait");
  });
  it("counts the energy sent and its cost together", () => {
    expect(SharePlan.step({ resource: "energy", amount: 10000 }, { energy: 10000 }, { energy: 200000 }, 1000, 0)).toEqual({ do: "stage", resource: "energy", amount: 1000 });
    expect(SharePlan.step({ resource: "energy", amount: 10000 }, { energy: 11000 }, {}, 1000, 0)).toEqual({ do: "send" });
  });
});

import { StockPlan } from "../../src/trade/StockPlan";
import { Tuning } from "../../src/config/Tuning";

describe("energy that arrived by terminal", () => {
  it("goes into storage beyond what the terminal needs, but not while a send is being prepared", () => {
    const extra = 8000;
    const jobs = StockPlan.jobs({ storage: { energy: 1000 }, terminal: { energy: Tuning.TERMINAL_ENERGY + extra } });
    expect(jobs).toEqual([{ from: "terminal", to: "storage", resource: "energy", amount: extra, why: "energy beyond what the terminal needs goes into storage" }]);
    expect(StockPlan.jobs({ storage: { energy: 1000 }, terminal: { energy: Tuning.TERMINAL_ENERGY + extra }, holdEnergy: Tuning.TERMINAL_ENERGY + extra })).toEqual([]);
    expect(StockPlan.jobs({ storage: { energy: 500000 }, terminal: { energy: Tuning.TERMINAL_ENERGY + 500 } })).toEqual([]);
  });
});
