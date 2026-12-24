import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { FactoryPlan, Recipe, Stock } from "../../trade/FactoryPlan";
import { MarketPlan } from "../../trade/MarketPlan";
import { Place, StockPlan } from "../../trade/StockPlan";
import { LabDesk } from "../../labs/LabDesk";
import { ColonyChild } from "./ColonyChild";

type Holder = StructureStorage | StructureTerminal | StructureFactory | StructureLab;
// A move for the keeper. Places are "storage", "terminal", "factory" or "lab:<id>".
type Move = { from: string; to: string; resource: string; amount: number; why: string };

// Runs the terminal and the factory (controller levels 6 and 7).
//
// - Decides what the factory makes and has it made.
// - Keeps one keeper, a small carrier that moves resources between
//   storage, the terminal and the factory.
// - Sells finished goods from the terminal to the best buy order it can
//   reach. It never buys and never places orders.
export class TradeProcess extends ColonyChild {
  static readonly TYPE = "trade";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = this.roomName;
    const storage = view.storage;
    const terminal = view.room.terminal?.my ? view.room.terminal : undefined;
    const factory = view.structures.find((s): s is StructureFactory => s.structureType === STRUCTURE_FACTORY);
    // The labs' moves are worked out by the lab code; the keeper does them.
    const desk = LabDesk.look(view, this.colony);
    if (!terminal && !factory && !desk) {
      this.state.note = "No terminal, labs or factory yet (controller levels 6 and 7).";
      ColonyStore.withdraw(room, "keeper");
      return;
    }
    delete this.state.note;
    const stockOf = (holder: Holder | undefined): Stock | undefined => {
      if (!holder) return undefined;
      const stock: Stock = {};
      for (const resource of Object.keys(holder.store) as ResourceConstant[]) stock[resource] = holder.store[resource];
      return stock;
    };
    const stores = { storage: stockOf(storage), terminal: stockOf(terminal), factory: stockOf(factory) };

    // What to make, judged on everything the room holds.
    let making: { product: string; recipe: Recipe } | undefined;
    if (factory) {
      const recipes = COMMODITIES as unknown as Record<string, Recipe>;
      const all: Stock = {};
      for (const stock of Object.values(stores)) for (const [r, n] of Object.entries(stock ?? {})) all[r] = (all[r] ?? 0) + n;
      const product = FactoryPlan.pick(recipes, all);
      if (product) making = { product, recipe: recipes[product] };
      if (making && factory.cooldown === 0 && Object.entries(making.recipe.components).every(([r, n]) => (stores.factory?.[r] ?? 0) >= n)) {
        if (factory.produce(making.product as CommodityConstant) === OK) this.state.made = ((this.state.made as number | undefined) ?? 0) + making.recipe.amount;
      }
    }
    if (this.state.making !== (making?.product ?? "")) this.decide(making ? `The factory makes ${making.product} next` : "The factory has nothing to make");
    this.state.making = making?.product ?? "";

    // The keeper and its work.
    // Labs first: a creep may be waiting for its boost.
    const jobs: Move[] = [...(desk?.jobs ?? []), ...StockPlan.jobs({ ...stores, making })];
    const keepers = ColonyStore.byRole(room, "keeper");
    if (jobs.length > 0 && this.stage >= 2 && this.colony.threat < 2) {
      ColonyStore.request(room, {
        key: "keeper",
        role: "keeper",
        kind: "keeper",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_KEEPER,
        lead: 0,
        by: this.label,
        reason: `${jobs.length} moves waiting between storage, terminal, labs and factory; first: ${jobs[0].why}`,
      });
    } else {
      ColonyStore.withdraw(room, "keeper");
    }
    const fixed: Record<Place, Holder | undefined> = { storage, terminal, factory };
    const labs = new Map<string, StructureLab>((desk?.labs ?? []).map((lab) => [`lab:${lab.id}`, lab]));
    const places = (name: string): Holder | undefined => labs.get(name) ?? fixed[name as Place];
    for (const creep of keepers) if (!creep.spawning) this.keep(creep, jobs, places);
    this.state.jobs = jobs.map((j) => `${j.amount} ${j.resource} from ${j.from} to ${j.to}: ${j.why}`);

    if (terminal && terminal.cooldown === 0 && Game.time % Tuning.TRADE_SELL_INTERVAL === 0) this.sell(terminal);
  }

  // One keeper: finish the load in hand, then take the next move.
  private keep(creep: Creep, jobs: Move[], places: (name: string) => Holder | undefined): void {
    let job = creep.memory.job;
    const carried = (Object.keys(creep.store) as ResourceConstant[]).find((r) => creep.store[r] > 0);
    if (!job && carried) {
      // Something in hand with nowhere to go: back into storage.
      const home = places("storage") ?? places("terminal");
      if (home && creep.transfer(home, carried) === ERR_NOT_IN_RANGE) creep.moveTo(home, { reusePath: 10, range: 1, maxRooms: 1 });
      return;
    }
    if (!job) {
      const next = jobs[0];
      if (!next) return;
      job = creep.memory.job = { f: next.from, t: next.to, r: next.resource, n: next.amount };
    }
    const from = places(job.f);
    const to = places(job.t);
    const resource = job.r as ResourceConstant;
    if (!from || !to) {
      delete creep.memory.job;
      return;
    }
    if (creep.store[resource] > 0) {
      const result = creep.transfer(to, resource);
      if (result === ERR_NOT_IN_RANGE) creep.moveTo(to, { reusePath: 10, range: 1, maxRooms: 1 });
      else delete creep.memory.job;
      return;
    }
    if (carried) {
      delete creep.memory.job;
      return;
    }
    // Too old to finish a round: do not pick anything up.
    if ((creep.ticksToLive ?? CREEP_LIFE_TIME) < Tuning.KEEPER_LAST_TICKS) return;
    const amount = Math.min(job.n, creep.store.getFreeCapacity(), (from.store as StoreDefinition)[resource] ?? 0);
    if (amount <= 0) {
      delete creep.memory.job;
      return;
    }
    const result = creep.withdraw(from, resource, amount);
    if (result === ERR_NOT_IN_RANGE) creep.moveTo(from, { reusePath: 10, range: 1, maxRooms: 1 });
    else if (result !== OK) delete creep.memory.job;
  }

  // Sell one kind of finished goods to the best buy order in reach.
  private sell(terminal: StructureTerminal): void {
    const room = this.roomName;
    const energy = terminal.store[RESOURCE_ENERGY];
    for (const good of FactoryPlan.GOODS) {
      const have = terminal.store[good as ResourceConstant];
      if (have <= 0) continue;
      // With a room named, only orders this terminal can reach through
      // the terminal nodes are listed.
      const list = Game.market.getAllOrders as unknown as (filter: object, roomName?: string) => Order[];
      const orders = list({ type: ORDER_BUY, resourceType: good }, room);
      const sale = MarketPlan.bestSale(
        orders.map((o) => ({ id: o.id, price: o.price, amount: o.amount, roomName: o.roomName })),
        have,
        energy,
        (amount, to) => Game.market.calcTransactionCost(amount, room, to),
      );
      if (!sale) {
        this.state.sale = `No buy order for ${good} in reach at tick ${Game.time} (${orders.length} listed, ${energy} energy in the terminal).`;
        continue;
      }
      const result = Game.market.deal(sale.id, sale.amount, room);
      if (result === OK) {
        this.state.sold = ((this.state.sold as number | undefined) ?? 0) + sale.amount;
        this.state.credits = Math.round((((this.state.credits as number | undefined) ?? 0) + sale.amount * sale.price) * 1000) / 1000;
        this.state.sale = `Sold ${sale.amount} ${good} at ${sale.price} to an order in ${sale.room} at tick ${Game.time}, for ${sale.energy} energy.`;
        this.decide(this.state.sale as string);
      } else {
        this.state.sale = `A deal for ${sale.amount} ${good} with ${sale.room} was refused (code ${result}) at tick ${Game.time}.`;
      }
      return;
    }
  }

  override status(): string {
    if (this.state.note) return "waiting for a terminal";
    const jobs = (this.state.jobs as string[] | undefined) ?? [];
    return `${this.state.making ? `making ${this.state.making}` : "factory idle"}, ${jobs.length} moves waiting, ${this.state.sold ?? 0} sold`;
  }

  explain(): string[] {
    if (this.state.note) return [this.state.note as string];
    const jobs = (this.state.jobs as string[] | undefined) ?? [];
    const lines = [
      this.state.making
        ? `The factory is making ${this.state.making}. Made so far: ${this.state.made ?? 0}.`
        : `The factory has nothing to make. It makes ${FactoryPlan.GOODS.join(", ")}: each needs a bar pressed from a mineral and the resource of a highway deposit.`,
    ];
    lines.push(jobs.length > 0 ? `The keeper's moves, in order:` : "Nothing to move between storage, terminal, labs and factory, so no keeper is ordered.");
    for (const job of jobs) lines.push(`  ${job}`);
    lines.push(`Sold so far: ${this.state.sold ?? 0} goods for ${this.state.credits ?? 0} credits. ${this.state.sale ?? "No sale tried yet."}`);
    lines.push(`It only sells finished goods to buy orders it can reach, checked every ${Tuning.TRADE_SELL_INTERVAL} ticks. It never buys and places no orders.`);
    return lines;
  }
}
