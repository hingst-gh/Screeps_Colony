import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { MarketPlan, MarketSettings, SellFacts } from "../../src/trade/MarketPlan";
import { StockPlan } from "../../src/trade/StockPlan";

const s: MarketSettings = { floor: 0.85, bootFloor: 0.5, ceiling: 1.15, ask: 1, askStep: 0.05, askTicks: 5000, fee: 0.05, feeShare: 0.2, reserve: 10000, buyShare: 0.2, minDays: 5, minVolume: 1000 };
const cost = (amount: number, room: string): number => Math.ceil(amount * (room === "far" ? 0.5 : 0.1));
const day = (avgPrice: number, volume = 5000): { avgPrice: number; volume: number } => ({ avgPrice, volume });

describe("the usual price", () => {
  it("is the middle one of the daily averages, so one odd day does not move it", () => {
    expect(MarketPlan.guide([day(100), day(102), day(98), day(5000), day(101)], 5, 1000)!.price).toBe(101);
    expect(MarketPlan.guide([day(100), day(102), day(98), day(104)], 4, 1000)!.price).toBe(101);
  });
  it("is unknown with too few days or too little traded", () => {
    expect(MarketPlan.guide([day(100), day(102), day(98)], 5, 1000)).toBeUndefined();
    expect(MarketPlan.guide([day(100, 10), day(102, 10), day(98, 10), day(99, 10), day(97, 10)], 5, 1000)).toBeUndefined();
    expect(MarketPlan.guide([day(100), day(102), day(98), day(0), day(99, 0), day(101)], 5, 1000)).toBeUndefined();
  });
});

describe("selling by what is left after the energy for the send", () => {
  it("prefers the nearer order when the far one's higher price is eaten by energy", () => {
    const orders = [
      { id: "far", price: 10, amount: 1000, roomName: "far" },
      { id: "near", price: 9.5, amount: 1000, roomName: "near" },
    ];
    // Energy at 2 credits: far nets 10 - 0.5*2 = 9, near 9.5 - 0.1*2 = 9.3.
    expect(MarketPlan.bestSale(orders, 100, 5000, cost, 0, 2)!.id).toBe("near");
    expect(MarketPlan.bestSale(orders, 100, 5000, cost, 0, 0)!.id).toBe("far");
  });
});

describe("what to do with a surplus", () => {
  const guide = { price: 100, days: 14, volume: 100000 };
  const facts = (over: Partial<SellFacts>): SellFacts => ({ resource: "Z", amount: 5000, good: false, guide, orders: [], credits: 50000, energy: 10000, energyPrice: 0, now: 20000, cost, ...over });

  describe("with other players' sell orders in sight", () => {
    const live: MarketSettings = { ...s, askMax: 1.15, rivalMin: 500 };
    const rivals = [
      { id: "dust", price: 101, amount: 20, roomName: "far" },
      { id: "r1", price: 109.7, amount: 3000, roomName: "far" },
      { id: "r2", price: 112, amount: 3000, roomName: "far" },
    ];
    it("asks just under the cheapest real offer, and leaves a buy order that pays less than that brings", () => {
      // Seen live: we asked the usual 395.658 with the cheapest seller at
      // 433.423 and the best buyer at 392.344.
      const buyers = [{ id: "b", price: 99, amount: 3000, roomName: "near" }];
      expect(MarketPlan.sell(facts({ orders: buyers, asks: rivals }), live)).toMatchObject({ do: "order", price: 109.699 });
      // Without the rivals' prices the old rule holds: the buyer is taken.
      expect(MarketPlan.sell(facts({ orders: buyers }), live)).toMatchObject({ do: "deal", sale: { id: "b" } });
      // A buyer who pays more than our order would bring after the 5% fee is taken.
      expect(MarketPlan.sell(facts({ orders: [{ id: "b", price: 105, amount: 3000, roomName: "near" }], asks: rivals }), live)).toMatchObject({ do: "deal", sale: { id: "b" } });
    });
    it("does not lower a fresh order when the rival it stood under sells out", () => {
      // Seen live: placed at 426.493, lowered to 389.789 fifty ticks later.
      const mine = { id: "o", price: 109.699, remaining: 5000, created: 20000 };
      expect(MarketPlan.sell(facts({ mine, asks: [], now: 20050 }), live).do).toBe("wait");
      expect(MarketPlan.sell(facts({ mine, asks: [{ id: "dust", price: 101, amount: 20, roomName: "far" }], now: 20050 }), live).do).toBe("wait");
      // With only small offers in sight a new order stands under the cheapest of them.
      expect(MarketPlan.start(guide, [{ id: "d1", price: 108, amount: 20 }, { id: "d2", price: 111, amount: 90 }], live)).toBe(107.999);
    });
    it("never starts under the usual price nor over the cap, and still steps down unsold", () => {
      expect(MarketPlan.start(guide, [{ id: "r", price: 90, amount: 3000 }], live)).toBe(100);
      expect(MarketPlan.start(guide, [{ id: "r", price: 900, amount: 3000 }], live)).toBe(115);
      expect(MarketPlan.start(guide, [], live)).toBe(100);
      const mine = { id: "o", price: 109.699, remaining: 5000, created: 20000 };
      expect(MarketPlan.sell(facts({ mine, asks: rivals, now: 24000 }), live).do).toBe("wait");
      expect(MarketPlan.sell(facts({ mine, asks: rivals, now: 25000 }), live)).toMatchObject({ do: "reprice", price: 104.699 });
      // Once it has stepped down, the buyer it now matches is taken.
      const lower = { ...mine, price: 104.699 };
      expect(MarketPlan.sell(facts({ mine: lower, asks: rivals, now: 25100, orders: [{ id: "b", price: 99.5, amount: 3000, roomName: "near" }] }), live)).toMatchObject({ do: "deal" });
    });
  });

  it("takes a buy order at 85% of the usual price or better", () => {
    const step = MarketPlan.sell(facts({ orders: [{ id: "a", price: 86, amount: 3000, roomName: "near" }] }), s);
    expect(step).toMatchObject({ do: "deal", sale: { id: "a", amount: 3000 } });
  });
  it("counts the energy of the send against the price", () => {
    // 86 less 0.5 energy at 10 credits each is 81: under the floor.
    const step = MarketPlan.sell(facts({ energyPrice: 10, orders: [{ id: "a", price: 86, amount: 3000, roomName: "far" }] }), s);
    expect(step.do).toBe("order");
  });
  it("places its own sell order at the usual price when no buy order pays enough, for as much as a fifth of the credits pays the fee for", () => {
    const step = MarketPlan.sell(facts({ orders: [{ id: "a", price: 60, amount: 3000, roomName: "near" }] }), s);
    // Fee 5 a unit; 20% of 50,000 credits pays for 2,000 units.
    expect(step).toMatchObject({ do: "order", price: 100, amount: 2000, fee: 10000 });
  });
  it("lowers the order a step for every 5,000 ticks unsold, never under the floor", () => {
    const mine = { id: "o", price: 100, remaining: 2000, created: 20000 };
    expect(MarketPlan.sell(facts({ mine, now: 24000 }), s).do).toBe("wait");
    expect(MarketPlan.sell(facts({ mine, now: 25000 }), s)).toMatchObject({ do: "reprice", id: "o", price: 95 });
    expect(MarketPlan.sell(facts({ mine: { ...mine, price: 85 }, now: 900000 }), s).do).toBe("wait");
    expect(MarketPlan.ask(guide, 0, 900000, s)).toBe(85);
  });
  it("removes an order that is sold out", () => {
    expect(MarketPlan.sell(facts({ mine: { id: "o", price: 100, remaining: 0, created: 1 } }), s)).toMatchObject({ do: "cancel", id: "o" });
  });
  it("with no credits for a fee, takes half the usual price to get started, but not less", () => {
    const low = [{ id: "a", price: 55, amount: 3000, roomName: "near" }];
    expect(MarketPlan.sell(facts({ credits: 0, orders: low }), s)).toMatchObject({ do: "deal", sale: { id: "a" } });
    expect(MarketPlan.sell(facts({ credits: 0, orders: [{ id: "a", price: 45, amount: 3000, roomName: "near" }] }), s).do).toBe("wait");
  });
  it("without a price history sells finished goods to the best order, and nothing else", () => {
    const orders = [{ id: "npc", price: 419, amount: 100, roomName: "near" }];
    expect(MarketPlan.sell(facts({ guide: undefined, orders }), s).do).toBe("wait");
    expect(MarketPlan.sell(facts({ guide: undefined, orders, good: true, resource: "cell" }), s)).toMatchObject({ do: "deal", sale: { id: "npc" } });
  });
});

describe("buying", () => {
  const orders = [
    { id: "dear", price: 120, amount: 5000, roomName: "near" },
    { id: "fair", price: 105, amount: 5000, roomName: "near" },
    { id: "farCheap", price: 100, amount: 5000, roomName: "far" },
  ];
  it("takes the cheapest offer all told, within the ceiling", () => {
    // Energy at 20 credits: far costs 100 + 10 = 110, near 105 + 2 = 107.
    expect(MarketPlan.bestBuy(orders, 2000, 10000, cost, 115, 20, 1e9)).toMatchObject({ id: "fair", amount: 2000 });
    expect(MarketPlan.bestBuy(orders, 2000, 10000, cost, 115, 0, 1e9)).toMatchObject({ id: "farCheap" });
  });
  it("wants catalyst only once a compound for it to finish is in the room", () => {
    const bases = ["H", "O", "U", "L", "K", "Z", "X"];
    const recipes = { OH: ["H", "O"], LO: ["L", "O"], LHO2: ["LO", "OH"], XLHO2: ["X", "LHO2"] } as Record<string, [string, string]>;
    expect(MarketPlan.usable("L", bases, {}, recipes, 100)).toBe(true);
    expect(MarketPlan.usable("X", bases, { LO: 3000 }, recipes, 100)).toBe(false);
    expect(MarketPlan.usable("X", bases, { LHO2: 50 }, recipes, 100)).toBe(false);
    expect(MarketPlan.usable("X", bases, { LHO2: 100 }, recipes, 100)).toBe(true);
  });

  it("buys nothing above the ceiling", () => {
    expect(MarketPlan.bestBuy(orders, 2000, 10000, cost, 99, 0, 1e9)).toBeUndefined();
  });
  it("buys no more than the budget pays for", () => {
    expect(MarketPlan.bestBuy(orders, 2000, 10000, cost, 115, 20, 10500)).toMatchObject({ id: "fair", amount: 100 });
    // Seen live: energy at 163 credits shut out every seller but the
    // nearest. With a limit on the send the cap is on the price alone.
    const z = [
      { id: "near", price: 33, amount: 5000, roomName: "near" },
      { id: "mid", price: 28.6, amount: 5000, roomName: "mid" },
      { id: "far", price: 27.8, amount: 5000, roomName: "far" },
    ];
    const send = (amount: number, room: string): number => Math.ceil(amount * (room === "near" ? 0.05 : room === "mid" ? 0.35 : 1.2));
    expect(MarketPlan.bestBuy(z, 3000, 10000, send, 31.4, 163, 1e9)).toBeUndefined();
    expect(MarketPlan.bestBuy(z, 3000, 10000, send, 31.4, 163, 1e9, 1)).toMatchObject({ id: "mid", amount: 3000, energy: 1050 });
  });
  it("has no budget at or under the credit reserve, and a fifth of what is above it", () => {
    expect(MarketPlan.budget(10000, s)).toBe(0);
    expect(MarketPlan.budget(500, s)).toBe(0);
    expect(MarketPlan.budget(60000, s)).toBe(10000);
  });
});

describe("what a room offers for sale", () => {
  const settings = { minerals: ["H", "O", "Z"], mineralKeep: 20000, barKeep: 2000, goods: ["alloy", "cell"], batch: 5000 };
  it("is goods entirely, bars and minerals above what is kept, a batch at a time", () => {
    const list = MarketPlan.surplus({ Z: 90000, H: 20000, O: 21000, zynthium_bar: 2500, cell: 7, XGH2O: 9000, power: 500, energy: 900000 }, settings);
    expect(list).toEqual([
      { resource: "cell", amount: 7, good: true },
      { resource: "zynthium_bar", amount: 500, good: false },
      { resource: "O", amount: 1000, good: false },
      { resource: "Z", amount: 5000, good: false },
    ]);
  });
  it("has the keeper bring it to the terminal", () => {
    const jobs = StockPlan.jobs({ storage: { energy: 50000, Z: 90000 }, terminal: { energy: Tuning.TERMINAL_ENERGY, Z: 1000 }, selling: [{ resource: "Z", amount: 5000 }] });
    expect(jobs).toEqual([expect.objectContaining({ from: "storage", to: "terminal", resource: "Z", amount: 4000 })]);
  });
});
