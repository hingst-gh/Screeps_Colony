import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Tuning } from "../../src/config/Tuning";
import { LabPlan } from "../../src/labs/LabPlan";
import { Sim, SimPos } from "../helpers/sim";

function newKernel(): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return kernel;
}
function run(sim: Sim, kernel: Kernel, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    kernel.tick();
    expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
    sim.step();
  }
}
type Row = { id: string; type: string; resourceType: string; price: number; amount: number; remainingAmount: number; roomName: string; created: number };

// A room with storage and a stand-in terminal, and a stand-in market.
function world(credits: number, held: Record<string, number>, book: Row[]) {
  const sim = new Sim("W24S27");
  sim.addStructure("spawn", 20, 32, 300);
  sim.addSource(12, 38);
  sim.addSource(28, 38);
  const kernel = newKernel();
  run(sim, kernel, 1200);
  const hub = Memory.colonies!.W24S27.hub!;
  sim.controller.level = 6;
  const storage = sim.addStructure("storage", hub.sx, hub.sy, 60000);
  const store: Record<string, unknown> = { energy: Tuning.TERMINAL_ENERGY, ...held, getFreeCapacity: () => 100000, getUsedCapacity: () => 0, getCapacity: () => 300000 };
  sim.room.terminal = { id: "terminal1", structureType: "terminal", my: true, cooldown: 0, pos: new SimPos(hub.sx + 1, hub.sy, "W24S27"), store };
  const g = globalThis as unknown as Record<string, unknown>;
  g.ORDER_SELL = "sell";
  g.ORDER_BUY = "buy";
  const calls: string[] = [];
  const mine: Record<string, Row> = {};
  const market = {
    credits,
    orders: mine,
    calcTransactionCost: (amount: number) => Math.ceil(amount * 0.1),
    getHistory: (resource: string) => (resource === "Z" || resource === "H" ? Array.from({ length: 14 }, () => ({ volume: 50000, avgPrice: resource === "Z" ? 100 : 40 })) : []),
    getAllOrders: (filter: { type: string; resourceType: string }) => book.filter((o) => o.type === filter.type && o.resourceType === filter.resourceType),
    deal: (id: string, amount: number) => {
      calls.push(`deal ${id} ${amount}`);
      return 0;
    },
    createOrder: (o: { resourceType: string; price: number; totalAmount: number; roomName: string }) => {
      calls.push(`order ${o.resourceType} ${o.totalAmount} at ${o.price}`);
      mine.own1 = { id: "own1", type: "sell", resourceType: o.resourceType, price: o.price, amount: o.totalAmount, remainingAmount: o.totalAmount, roomName: o.roomName, created: sim.time };
      return 0;
    },
    changeOrderPrice: (id: string, price: number) => {
      calls.push(`reprice ${id} ${price}`);
      mine[id].price = price;
      return 0;
    },
    cancelOrder: (id: string) => {
      calls.push(`cancel ${id}`);
      delete mine[id];
      return 0;
    },
  };
  (g.Game as Record<string, unknown>).market = market;
  return { sim, kernel, calls, storage, market };
}

describe("the trade process on the market", () => {
  it("sells surplus mineral to a buy order that pays the usual price, and records it", () => {
    const w = world(0, { Z: 30000 }, [{ id: "b1", type: "buy", resourceType: "Z", price: 95, amount: 2000, remainingAmount: 2000, roomName: "W20S20", created: 1 }]);
    run(w.sim, w.kernel, 2 * Tuning.TRADE_SELL_INTERVAL);
    expect(w.calls[0]).toBe("deal b1 2000");
    expect(Memory.market!.earned).toBeGreaterThanOrEqual(190000);
    expect(Explain.explain(w.kernel, "Trade W24S27")).toContain("Sold 2000 Z at 95");
    delete Memory.market;
  }, 60000);

  it("places a sell order when buy orders pay too little, and never deals under the floor once it has credits", () => {
    const w = world(50000, { Z: 30000 }, [{ id: "b1", type: "buy", resourceType: "Z", price: 60, amount: 2000, remainingAmount: 2000, roomName: "W20S20", created: 1 }]);
    run(w.sim, w.kernel, 3 * Tuning.TRADE_SELL_INTERVAL);
    expect(w.calls).toEqual(["order Z 2000 at 100"]);
    expect(Explain.explain(w.kernel, "Trade W24S27")).toContain("our sell order for 2000 Z stands at 100");
    delete Memory.market;
  }, 60000);

  it("keeps what it holds under the surplus mark, and buys nothing without labs or credits above the reserve", () => {
    const w = world(5000, { Z: 15000 }, [{ id: "s1", type: "sell", resourceType: "H", price: 30, amount: 5000, remainingAmount: 5000, roomName: "W20S20", created: 1 }]);
    run(w.sim, w.kernel, Tuning.MARKET_BUY_INTERVAL + 30);
    expect(w.calls).toEqual([]);
    delete Memory.market;
  }, 60000);

  it("buys a base mineral the labs are short of, under the ceiling and within a fifth of the credits above the reserve", () => {
    const book = [
      { id: "dear", type: "sell", resourceType: "H", price: 50, amount: 5000, remainingAmount: 5000, roomName: "W20S20", created: 1 },
      { id: "fair", type: "sell", resourceType: "H", price: 42, amount: 5000, remainingAmount: 5000, roomName: "W20S20", created: 1 },
    ];
    const w = world(60000, {}, book);
    run(w.sim, w.kernel, 30);
    const block = Memory.colonies!.W24S27.labs!;
    for (const p of LabPlan.STAMP.slice(0, 3)) w.sim.addStructure("lab", block.x + p.x, block.y + p.y, 0);
    run(w.sim, w.kernel, Tuning.MARKET_BUY_INTERVAL + 5);
    // Usual price 40, ceiling 46; 20% of the 50,000 above the reserve is 10,000 credits.
    expect(w.calls).toEqual([`deal fair ${Math.floor(10000 / 42)}`]);
    expect(Memory.market!.spent).toBeGreaterThan(9000);
    // Switched off by the owner: nothing more is bought.
    Memory.market!.noBuy = true;
    w.calls.length = 0;
    run(w.sim, w.kernel, Tuning.MARKET_BUY_INTERVAL + 5);
    expect(w.calls).toEqual([]);
    expect(Explain.explain(w.kernel, "Trade W24S27")).toContain("Buying is switched off");
    delete Memory.market;
  }, 60000);

  it("has the factory press bars from too much mineral and the keeper stock it", () => {
    const w = world(0, {}, []);
    const g = globalThis as unknown as Record<string, unknown>;
    g.PWR_OPERATE_FACTORY = 19;
    g.COMMODITIES = {
      zynthium_bar: { amount: 100, cooldown: 20, components: { Z: 500, energy: 200 } },
      Z: { amount: 500, cooldown: 20, components: { zynthium_bar: 100, energy: 200 } },
      battery: { amount: 50, cooldown: 10, components: { energy: 600 } },
      energy: { amount: 500, cooldown: 10, components: { battery: 50 } },
    };
    (w.storage.store as unknown as Record<string, number>).Z = Tuning.FACTORY_PRESS_ABOVE + 5000;
    const made: string[] = [];
    const factory = w.sim.addStructure("factory", w.storage.pos.x - 1, w.storage.pos.y, 0) as unknown as Record<string, unknown>;
    const store: Record<string, unknown> = { energy: 0, getFreeCapacity: () => 40000, getUsedCapacity: () => 1500, getCapacity: () => 50000 };
    factory.store = store;
    factory.produce = (product: string) => {
      made.push(product);
      return 0;
    };
    run(w.sim, w.kernel, 3);
    expect(made).toEqual([]);
    const text = Explain.explain(w.kernel, "Trade W24S27");
    expect(text).toContain("The factory is making zynthium_bar");
    expect(text).toContain("2500 Z from storage to factory: the factory needs it to make zynthium_bar");
    expect(Memory.colonies!.W24S27.spawn["keeper"]).toBeDefined();
    store.Z = 2500;
    store.energy = 1000;
    run(w.sim, w.kernel, 2);
    expect(made[0]).toBe("zynthium_bar");
    delete (g as Record<string, unknown>).COMMODITIES;
    delete Memory.market;
  }, 60000);
});
