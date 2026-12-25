import { Tuning } from "../config/Tuning";
import { FactoryPlan, Recipe, Stock } from "./FactoryPlan";

export type Place = "storage" | "terminal" | "factory" | "powerSpawn" | "nuker" | "controller";
export interface StockJob {
  from: Place;
  to: Place;
  resource: string;
  amount: number;
  why: string;
}
export interface StockState {
  storage?: Stock;
  terminal?: Stock;
  factory?: Stock;
  // What the factory is making, with its recipe.
  making?: { product: string; recipe: Recipe };
  // Energy the terminal must hold for a send that is being prepared.
  holdEnergy?: number;
  // The controller holds fewer safe modes than the colony wants in
  // stock: 1,000 ghodium, carried to it, makes one more.
  safeMode?: boolean;
  // Things in the factory that a factory makes (not deposit resources).
  made?: string[];
  // What is sold rather than used: taken from the factory to the terminal.
  finished?: string[];
  // Surplus the market offers: it must stand in the terminal.
  selling?: Array<{ resource: string; amount: number }>;
  // Room left in the power spawn and the nuker, when they stand.
  powerSpawn?: { stock: Stock; power: number; energy: number };
  nuker?: { energy: number; ghodium: number };
}

// What the keeper carries between storage, the terminal and the factory.
// The most useful move first.
export class StockPlan {
  static jobs(state: StockState): StockJob[] {
    const jobs: StockJob[] = [];
    const { storage, terminal, factory, making } = state;
    const has = (stock: Stock | undefined, resource: string): number => stock?.[resource] ?? 0;

    // 0. A safe mode: 1,000 ghodium to the controller in one load. The
    //    best use ghodium has, so before everything else.
    if (state.safeMode && storage) {
      if (has(storage, "G") >= 1000) jobs.push({ from: "storage", to: "controller", resource: "G", amount: 1000, why: "1,000 ghodium at the controller makes one more safe mode" });
      else if (terminal && has(storage, "G") + has(terminal, "G") >= 1000) jobs.push({ from: "terminal", to: "storage", resource: "G", amount: has(terminal, "G"), why: "gathering 1,000 ghodium for a safe mode" });
    }
    // 1. Finished goods leave the factory for the terminal, to be sold.
    const finished = state.finished ?? FactoryPlan.GOODS;
    if (factory && terminal) {
      for (const good of finished) {
        if (has(factory, good) > 0) jobs.push({ from: "factory", to: "terminal", resource: good, amount: has(factory, good), why: "finished goods go to the terminal to be sold" });
      }
    }
    //    Other things it made go to storage once a load has gathered:
    //    bars, batteries, minerals out of bars, energy out of batteries.
    //    Not what it needs for what it makes now.
    if (factory && storage) {
      for (const resource of [...(state.made ?? [])].sort()) {
        if ((terminal && finished.includes(resource)) || making?.recipe.components[resource] !== undefined) continue;
        const amount = resource === "energy" ? has(factory, resource) - Tuning.FACTORY_ENERGY_KEEP : has(factory, resource);
        if (amount >= Tuning.FACTORY_CLEAR_AT) jobs.push({ from: "factory", to: "storage", resource, amount, why: "made in the factory, kept in storage" });
      }
    }
    // 2. What the factory needs for a few batches of what it is making.
    if (factory && making) {
      for (const [resource, perBatch] of Object.entries(making.recipe.components)) {
        const held = has(factory, resource);
        if (held >= perBatch) continue;
        const want = perBatch * Tuning.FACTORY_BATCHES - held;
        const from: Place | undefined = has(storage, resource) > 0 ? "storage" : has(terminal, resource) > 0 ? "terminal" : undefined;
        if (!from) continue;
        const amount = Math.min(want, has(from === "storage" ? storage : terminal, resource));
        jobs.push({ from, to: "factory", resource, amount, why: `the factory needs it to make ${making.product}` });
      }
    }
    // 3. Energy in the terminal: every deal and every transfer costs some.
    if (terminal && storage) {
      const short = Tuning.TERMINAL_ENERGY - has(terminal, "energy");
      const spare = has(storage, "energy") - Tuning.TERMINAL_MIN_RESERVE;
      if (short >= Tuning.TERMINAL_ENERGY_STEP && spare > 0) {
        jobs.push({ from: "storage", to: "terminal", resource: "energy", amount: Math.min(short, spare), why: "the terminal pays energy for every deal and transfer" });
      }
    }
    // 4. Goods lying in storage belong in the terminal too.
    if (terminal && storage) {
      for (const good of finished) {
        if (has(storage, good) > 0) jobs.push({ from: "storage", to: "terminal", resource: good, amount: has(storage, good), why: "goods are sold from the terminal" });
      }
    }
    //    So does surplus that is offered on the market.
    if (terminal && storage) {
      for (const offer of state.selling ?? []) {
        const short = offer.amount - has(terminal, offer.resource);
        if (short > 0 && has(storage, offer.resource) > 0 && !finished.includes(offer.resource)) {
          jobs.push({ from: "storage", to: "terminal", resource: offer.resource, amount: Math.min(short, has(storage, offer.resource)), why: "surplus is sold from the terminal" });
        }
      }
    }
    // 5. Energy that arrived from another of our rooms: what the
    //    terminal holds beyond its own needs goes into storage.
    if (terminal && storage) {
      const keep = Math.max(Tuning.TERMINAL_ENERGY, state.holdEnergy ?? 0);
      const extra = has(terminal, "energy") - keep;
      if (extra >= Tuning.TERMINAL_ENERGY_STEP) jobs.push({ from: "terminal", to: "storage", resource: "energy", amount: extra, why: "energy beyond what the terminal needs goes into storage" });
    }
    // 6. The power spawn: power, and the 50 energy each unit costs to
    //    process. Only from a storage that holds plenty.
    const ps = state.powerSpawn;
    if (ps && storage && has(storage, "energy") >= Tuning.POWER_SPAWN_ABOVE) {
      const from: Place | undefined = has(storage, "power") > 0 ? "storage" : has(terminal, "power") > 0 ? "terminal" : undefined;
      if (from && has(ps.stock, "power") < Tuning.POWER_SPAWN_POWER_LOW && ps.power > 0) {
        jobs.push({ from, to: "powerSpawn", resource: "power", amount: Math.min(ps.power, has(from === "storage" ? storage : terminal, "power")), why: "power for the power spawn to process" });
      }
      if ((from || has(ps.stock, "power") > 0) && has(ps.stock, "energy") < Tuning.POWER_SPAWN_ENERGY_LOW && ps.energy > 0) {
        jobs.push({ from: "storage", to: "powerSpawn", resource: "energy", amount: ps.energy, why: "processing a unit of power costs 50 energy" });
      }
    }
    // 7. The nuker, last of all: ghodium the labs do not need, and
    //    energy from what storage holds above a high mark. It is kept
    //    loaded; nothing here fires it. Safe modes get ghodium first.
    const nuker = state.nuker;
    if (nuker && storage && !state.safeMode) {
      const g = has(storage, "G") + has(terminal, "G") - Tuning.NUKER_GHODIUM_KEEP;
      if (nuker.ghodium > 0 && g > 0) {
        const from: Place = has(storage, "G") > 0 ? "storage" : "terminal";
        jobs.push({ from, to: "nuker", resource: "G", amount: Math.min(nuker.ghodium, g, has(from === "storage" ? storage : terminal, "G")), why: "ghodium for the nuker" });
      }
      const spare = has(storage, "energy") - Tuning.NUKER_FILL_ABOVE;
      if (nuker.energy > 0 && spare > 0) jobs.push({ from: "storage", to: "nuker", resource: "energy", amount: Math.min(nuker.energy, spare), why: "energy for the nuker, from what storage holds above its mark" });
    }
    return jobs;
  }
}
