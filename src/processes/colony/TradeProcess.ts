import { LabPlan } from "../../labs/LabPlan";
import { ColonyStore } from "../../colony/ColonyStore";
import { Mover } from "../../movement/Mover";
import { Tuning } from "../../config/Tuning";
import { FactoryPlan, Recipe, Stock } from "../../trade/FactoryPlan";
import { Guide, MarketPlan, MarketSettings, Surplus } from "../../trade/MarketPlan";
import { SharePlan } from "../../trade/SharePlan";
import { Place, StockPlan } from "../../trade/StockPlan";
import { LabDesk } from "../../labs/LabDesk";
import { RoomView } from "../../world/RoomView";
import { ColonyChild } from "./ColonyChild";

type Holder = StructureStorage | StructureTerminal | StructureFactory | StructureLab | StructurePowerSpawn | StructureNuker;
// A move for the keeper. Places are "storage", "terminal", "factory" or "lab:<id>".
type Move = { from: string; to: string; resource: string; amount: number; why: string };

// Runs the terminal and the factory (controller levels 6 and 7).
//
// - Decides what the factory makes and has it made.
// - Keeps one keeper, a small carrier that moves resources between
//   storage, the terminal and the factory.
// - Sells finished goods from the terminal to the best buy order it can
//   reach, and surplus minerals and bars at a fair price or better.
// - Buys base minerals the labs are short of, within the limits in
//   trade/MarketPlan.ts.
export class TradeProcess extends ColonyChild {
  static readonly TYPE = "trade";
  private static guides = new Map<string, { at: number; guide?: Guide }>();

  static settings(): MarketSettings {
    return {
      floor: Tuning.MARKET_SELL_FLOOR,
      bootFloor: Tuning.MARKET_BOOT_FLOOR,
      ceiling: Tuning.MARKET_BUY_CEILING,
      ask: Tuning.MARKET_ASK,
      askStep: Tuning.MARKET_ASK_STEP,
      askTicks: Tuning.MARKET_ASK_TICKS,
      askMax: Tuning.MARKET_ASK_MAX,
      rivalMin: Tuning.MARKET_RIVAL_MIN,
      fee: Tuning.MARKET_ORDER_FEE,
      feeShare: Tuning.MARKET_FEE_SHARE,
      reserve: Memory.market?.reserve ?? Tuning.MARKET_CREDIT_RESERVE,
      buyShare: Tuning.MARKET_BUY_SHARE,
      minDays: Tuning.MARKET_MIN_DAYS,
      minVolume: Tuning.MARKET_MIN_VOLUME,
    };
  }

  // The usual price of a resource, from the game's history of the last
  // two weeks. Read rarely: it changes once a day.
  static guideFor(resource: string): Guide | undefined {
    const cached = TradeProcess.guides.get(resource);
    if (cached && Game.time - cached.at < Tuning.MARKET_GUIDE_TICKS && Game.time >= cached.at) return cached.guide;
    const read = (Game.market as unknown as { getHistory?: (r: string) => unknown }).getHistory;
    const history = typeof read === "function" ? read.call(Game.market, resource) : undefined;
    const guide = Array.isArray(history) ? MarketPlan.guide(history as Array<{ volume: number; avgPrice: number }>, Tuning.MARKET_MIN_DAYS, Tuning.MARKET_MIN_VOLUME) : undefined;
    TradeProcess.guides.set(resource, { at: Game.time, guide });
    return guide;
  }

  // The levels our factories have, in all our rooms. Looked up rarely.
  private static levelsAt = -1000;
  private static levelsList: number[] = [];
  static levels(): number[] {
    if (Game.time - TradeProcess.levelsAt < 100 && Game.time >= TradeProcess.levelsAt) return TradeProcess.levelsList;
    const levels = new Set<number>();
    for (const room of Object.values(Game.rooms)) {
      if (!room.controller?.my || room.controller.level < 7) continue;
      for (const s of RoomView.of(room).structures) if (s.structureType === STRUCTURE_FACTORY && (s as StructureFactory).my && (s as StructureFactory).level) levels.add((s as StructureFactory).level as number);
    }
    TradeProcess.levelsAt = Game.time;
    TradeProcess.levelsList = [...levels].sort();
    return TradeProcess.levelsList;
  }

  // For the console: the market settings and totals.
  static describe(): string {
    const m = Memory.market ?? {};
    const credits = Math.floor(Game.market?.credits ?? 0);
    const s = TradeProcess.settings();
    return [
      `Credits: ${credits}. Earned by the bot's sales: ${Math.round(m.earned ?? 0)}; spent on purchases: ${Math.round(m.spent ?? 0)}; order fees: ${Math.round(m.fees ?? 0)}.`,
      `Buying is ${m.noBuy ? "off" : "on"}: only base minerals the labs are short of and ops for a power creep, at no more than ${Math.round(s.ceiling * 100)}% of the usual price, never with credits under the reserve of ${s.reserve}, and one purchase uses at most ${Math.round(s.buyShare * 100)}% of the credits above it.`,
      `Selling: surplus goes to a buy order at ${Math.round(s.floor * 100)}% of the usual price or better; otherwise a sell order at the usual price, lowered ${Math.round(s.askStep * 100)}% every ${s.askTicks} ticks, never under ${Math.round(s.floor * 100)}%.`,
      'market("buy off") and market("buy on") switch buying; market("reserve", 50000) sets the reserve. explain("Trade ROOM") shows each room\'s trades.',
    ].join("\n");
  }
  static command(word?: string, value?: number): string {
    const m = (Memory.market ??= {});
    if (word === "buy off") m.noBuy = true;
    else if (word === "buy on") delete m.noBuy;
    else if (word === "reserve" && typeof value === "number" && value >= 0) m.reserve = value;
    return TradeProcess.describe();
  }

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = this.roomName;
    const storage = view.storage;
    const terminal = view.room.terminal?.my ? view.room.terminal : undefined;
    const factory = view.structures.find((s): s is StructureFactory => s.structureType === STRUCTURE_FACTORY);
    // The labs' moves are worked out by the lab code; the keeper does them.
    const desk = LabDesk.look(view, this.colony);
    const powerSpawn = view.structures.find((s): s is StructurePowerSpawn => s.structureType === STRUCTURE_POWER_SPAWN && s.my);
    const nuker = view.structures.find((s): s is StructureNuker => s.structureType === STRUCTURE_NUKER && s.my);
    if (!terminal && !factory && !desk && !powerSpawn && !nuker) {
      this.state.note = "No terminal, labs or factory yet (controller levels 6 and 7).";
      delete this.state.nuker;
      ColonyStore.withdraw(room, "keeper");
      return;
    }
    delete this.state.note;
    const stockOf = (holder: Holder | undefined): Stock | undefined => {
      return LabDesk.stockOf(holder as { store: StoreDefinition } | undefined);
    };
    const stores = { storage: stockOf(storage), terminal: stockOf(terminal), factory: stockOf(factory) };

    // What to make, judged on everything the room holds.
    let making: { product: string; recipe: Recipe } | undefined;
    let pressed: string[] = [];
    const finished = factory ? FactoryPlan.finished(COMMODITIES as unknown as Record<string, Recipe>, TradeProcess.levels()) : FactoryPlan.GOODS;
    if (factory) {
      const recipes = COMMODITIES as unknown as Record<string, Recipe>;
      const all: Stock = {};
      for (const stock of Object.values(stores)) for (const [r, n] of Object.entries(stock ?? {})) all[r] = (all[r] ?? 0) + n;
      // What the room's state asks for besides goods: bars from too much
      // mineral, minerals back for the labs, batteries from too much energy.
      const pays = (mineral: string, bar: string): boolean => {
        const a = TradeProcess.guideFor(mineral);
        const b = TradeProcess.guideFor(bar);
        const e = TradeProcess.guideFor("energy")?.price ?? 0;
        return a !== undefined && b !== undefined && b.price * 100 >= Tuning.FACTORY_BAR_GAIN * (a.price * 500 + 200 * e);
      };
      const wishes = FactoryPlan.wishes(recipes, all, {
        energy: stores.storage?.energy ?? 0,
        labs: desk?.labs.length ?? 0,
        minerals: Tuning.SHARE_MINERALS,
        unpackBelow: Tuning.FACTORY_UNPACK_BELOW,
        pressAbove: Tuning.FACTORY_PRESS_ABOVE,
        sellAbove: Tuning.MARKET_MINERAL_KEEP,
        barPays: pays,
        batteryAbove: Tuning.FACTORY_BATTERY_ABOVE,
        batteryBelow: Tuning.FACTORY_BATTERY_BELOW,
      });
      pressed = wishes.press ?? [];
      const powered = (factory.effects ?? []).some((e) => e.effect === PWR_OPERATE_FACTORY && e.ticksRemaining > 0);
      const product = FactoryPlan.pick(recipes, all, { ...wishes, level: factory.level, powered, commonsKeep: Tuning.FACTORY_COMMONS_KEEP });
      if (product) making = { product, recipe: recipes[product] };
      if (making && factory.cooldown === 0 && Object.entries(making.recipe.components).every(([r, n]) => (stores.factory?.[r] ?? 0) >= n)) {
        if (factory.produce(making.product as CommodityConstant) === OK) this.state.made = ((this.state.made as number | undefined) ?? 0) + making.recipe.amount;
      }
    }
    if (this.state.making !== (making?.product ?? "")) this.decide(making ? `The factory makes ${making.product} next` : "The factory has nothing to make");
    this.state.making = making?.product ?? "";

    // The keeper and its work.
    // A send to another of our rooms, ordered by the Share process.
    const order = this.share(terminal, stores.terminal, stores.storage);
    // Labs first: a creep may be waiting for its boost.
    // Safe modes in stock: made from ghodium, in peace.
    const ctrl = view.room.controller;
    const safeMode = ctrl !== undefined && (ctrl.safeModeAvailable ?? 0) < Tuning.SAFE_MODE_STOCK && this.colony.threat < 2;
    this.state.safe = ctrl ? `Safe modes in stock: ${ctrl.safeModeAvailable ?? 0} of the ${Tuning.SAFE_MODE_STOCK} wanted. 1,000 ghodium carried to the controller makes one; the room holds ${(stores.storage?.G ?? 0) + (stores.terminal?.G ?? 0)}.` : "";
    const late = {
      safeMode,
      powerSpawn: powerSpawn ? { stock: stockOf(powerSpawn) ?? {}, power: powerSpawn.store.getFreeCapacity(RESOURCE_POWER) ?? 0, energy: powerSpawn.store.getFreeCapacity(RESOURCE_ENERGY) ?? 0 } : undefined,
      nuker: nuker ? { energy: nuker.store.getFreeCapacity(RESOURCE_ENERGY) ?? 0, ghodium: nuker.store.getFreeCapacity(RESOURCE_GHODIUM) ?? 0 } : undefined,
    };
    this.state.nuker = nuker ? `The nuker holds ${nuker.store[RESOURCE_ENERGY] ?? 0} of ${NUKER_ENERGY_CAPACITY} energy and ${nuker.store[RESOURCE_GHODIUM] ?? 0} of ${NUKER_GHODIUM_CAPACITY} ghodium. It is kept loaded and fired only on the owner's command.` : "";
    // What the room has too much of, to be sold.
    const held: Stock = {};
    for (const part of [stores.storage, stores.terminal]) for (const [r, n] of Object.entries(part ?? {})) held[r] = (held[r] ?? 0) + n;
    // A mineral the factory is pressing because bars pay better is not
    // also sold as it is.
    const surplus = terminal
      ? MarketPlan.surplus(held, { minerals: Tuning.SHARE_MINERALS.filter((m) => !pressed.includes(m)), mineralKeep: Tuning.MARKET_MINERAL_KEEP, barKeep: Tuning.MARKET_BAR_KEEP, goods: finished, batch: Tuning.MARKET_BATCH })
      : [];
    const jobs: Move[] = [...(desk?.jobs ?? []), ...(order.job ? [order.job] : []), ...StockPlan.jobs({ ...stores, making, holdEnergy: order.hold, selling: surplus, finished, made: factory ? Object.keys(stores.factory ?? {}).filter((r) => (COMMODITIES as unknown as Record<string, Recipe>)[r] !== undefined) : undefined, ...late })];
    // Energy sent to a room under attack must reach storage, and its
    // defenders wait at the labs: the keeper works then too.
    const relief = this.colony.threat >= 2 && (this.colony.boosts !== undefined || jobs.some((j) => j.from === "terminal" && j.to === "storage" && j.resource === "energy"));
    const keepers = ColonyStore.byRole(room, "keeper");
    // Compounds lying by the labs (an unboosted creep leaves half of
    // its boost there). Worth a keeper's walk; it fades by the tick.
    const block = this.colony.labs;
    const piles = block && block.x >= 0 && desk ? view.room.find(FIND_DROPPED_RESOURCES).filter((r) => r.resourceType !== RESOURCE_ENERGY && r.amount >= Tuning.KEEPER_PILE_MIN && Math.max(Math.abs(r.pos.x - block.x), Math.abs(r.pos.y - block.y)) <= 6) : [];
    for (const creep of keepers) {
      if (piles.length === 0 || creep.spawning || creep.memory.job || creep.store.getUsedCapacity() > 0 || (creep.ticksToLive ?? CREEP_LIFE_TIME) < Tuning.KEEPER_LAST_TICKS) continue;
      if (creep.pickup(piles[0]) === ERR_NOT_IN_RANGE) Mover.go(creep, piles[0], 1);
      // Marks the keeper as busy this tick; with the pile in hand the
      // keeper's own rule carries it to storage.
      creep.memory.job = { f: "pile", t: "storage", r: piles[0].resourceType, n: piles[0].amount };
    }
    if (jobs.length > 0 && this.stage >= 2 && (this.colony.threat < 2 || relief)) {
      ColonyStore.request(room, {
        key: "keeper",
        role: "keeper",
        kind: "keeper",
        want: 1,
        // RULE: with boosts waiting the keeper is not left at the back of
        // the queue. (Seen in a practice siege: a busy level 8 home made
        // its keeper 570 ticks after the labs were asked for.)
        priority:
          this.colony.threat >= 2 && this.colony.boosts !== undefined
            ? Tuning.SPAWN_PRIORITY_KEEPER_DEFENCE
            : this.colony.boosts !== undefined || this.colony.prep !== undefined
              ? Tuning.SPAWN_PRIORITY_KEEPER_BOOST
              : Tuning.SPAWN_PRIORITY_KEEPER,
        lead: 0,
        by: this.label,
        reason: `${jobs.length} moves waiting between storage, terminal, labs and factory; first: ${jobs[0].why}`,
      });
    } else {
      ColonyStore.withdraw(room, "keeper");
    }
    const fixed: Record<Place, Holder | undefined> = { storage, terminal, factory, powerSpawn, nuker, controller: undefined };
    const labs = new Map<string, StructureLab>((desk?.labs ?? []).map((lab) => [`lab:${lab.id}`, lab]));
    const places = (name: string): Holder | undefined => labs.get(name) ?? fixed[name as Place];
    for (const creep of keepers) if (!creep.spawning) this.keep(creep, jobs, places);
    this.state.jobs = jobs.map((j) => `${j.amount} ${j.resource} from ${j.from} to ${j.to}: ${j.why}`);

    if (terminal && terminal.cooldown === 0 && typeof Game.market !== "undefined") {
      if (Game.time % Tuning.TRADE_SELL_INTERVAL === 0) this.sell(terminal, surplus);
      else if (Game.time % Tuning.MARKET_BUY_INTERVAL === 1) this.buy(terminal, desk?.stock ?? held, desk?.labs.length ?? 0);
    }
  }

  // Carry 1,000 ghodium to the controller and turn it into a safe mode.
  private makeSafeMode(creep: Creep, from: Holder | undefined): void {
    const controller = creep.room.controller;
    const held = creep.store[RESOURCE_GHODIUM] ?? 0;
    if (!controller?.my) {
      delete creep.memory.job;
      return;
    }
    if (held >= 1000) {
      const result = creep.generateSafeMode(controller);
      if (result === ERR_NOT_IN_RANGE) Mover.go(creep, controller, 1);
      else {
        if (result === OK) this.decide(`Made a safe mode from 1,000 ghodium: ${(controller.safeModeAvailable ?? 0) + 1} now in stock`);
        delete creep.memory.job;
      }
      return;
    }
    // Empty-handed and young enough for the walk there.
    if (!from || creep.store.getUsedCapacity() > 0 || (creep.ticksToLive ?? CREEP_LIFE_TIME) < Tuning.KEEPER_SAFE_MODE_TICKS || ((from.store as StoreDefinition)[RESOURCE_GHODIUM] ?? 0) < 1000) {
      delete creep.memory.job;
      return;
    }
    const result = creep.withdraw(from, RESOURCE_GHODIUM, 1000);
    if (result === ERR_NOT_IN_RANGE) Mover.go(creep, from, 1);
    else if (result !== OK) delete creep.memory.job;
  }

  // The orders other players have up for a resource, of one kind, that
  // this terminal can reach through the terminal nodes. Ours left out.
  private orders(type: string, resource: string): Array<{ id: string; price: number; amount: number; roomName?: string }> {
    const list = Game.market.getAllOrders as unknown as (filter: object, roomName?: string) => Order[];
    const ours = Game.market.orders ?? {};
    return list({ type, resourceType: resource }, this.roomName)
      .filter((o) => !ours[o.id])
      .map((o) => ({ id: o.id, price: o.price, amount: o.amount, roomName: o.roomName }));
  }

  private tally(field: "earned" | "spent" | "fees", credits: number): void {
    const m = (Memory.market ??= {});
    m[field] = Math.round(((m[field] ?? 0) + credits) * 1000) / 1000;
  }

  // Buy one base mineral the labs are short of, if the price is right.
  private buy(terminal: StructureTerminal, stock: Stock, labs: number): void {
    const room = this.roomName;
    const s = TradeProcess.settings();
    const credits = Game.market.credits ?? 0;
    const note = (text: string): void => {
      this.state.buying = text;
    };
    if (Memory.market?.noBuy) return note('Buying is switched off (market("buy on") switches it on).');
    if (this.colony.threat >= 2) return note("Nothing is bought while the room is under attack.");
    const budget = MarketPlan.budget(credits, s);
    if (budget <= 0) return note(`Nothing is bought: ${Math.floor(credits)} credits, and ${s.reserve} are kept as a reserve.`);
    const dug = this.view?.room.find(FIND_MINERALS)[0]?.mineralType as string | undefined;
    // Another of our rooms can spare it: sharing brings it for nothing.
    const spare = (mineral: string): boolean =>
      Object.values(Game.rooms).some((r) => r.name !== room && r.controller?.my && ((r.storage?.store[mineral as ResourceConstant] ?? 0) + (r.terminal?.store[mineral as ResourceConstant] ?? 0)) > Tuning.SHARE_MINERAL_KEEP);
    // What is wanted, each with the use it is for.
    const wants: Array<{ resource: string; have: number; to: number; use: string }> = [];
    if (labs >= 3) {
      const recipes = LabPlan.recipes(typeof REACTIONS === "undefined" ? {} : (REACTIONS as unknown as Record<string, Record<string, string>>));
      const known = Object.keys(recipes).length > 0;
      for (const m of Tuning.SHARE_MINERALS) {
        if (m !== dug && (stock[m] ?? 0) < Tuning.MARKET_BUY_BELOW && !spare(m) && (!known || MarketPlan.usable(m, Tuning.SHARE_MINERALS, stock, recipes, Tuning.LAB_MIN_REAGENT))) wants.push({ resource: m, have: stock[m] ?? 0, to: Tuning.MARKET_BUY_TO, use: "the labs" });
      }
    }
    // Ops for a power creep that works in this room: every power it
    // uses is paid in them, and it makes few itself.
    const operator = Object.values(Memory.operators ?? {}).some((o) => o.home === room);
    if (operator && (stock["ops"] ?? 0) < Tuning.MARKET_OPS_BELOW) wants.push({ resource: "ops", have: stock["ops"] ?? 0, to: Tuning.MARKET_OPS_TO, use: "the power creep here" });
    if (wants.length === 0) return note("Nothing to buy: the labs hold enough of every base mineral (or have no working set, or another of our rooms can send it), and no power creep here is short of ops.");
    wants.sort((x, y) => x.have / x.to - y.have / y.to);
    const turn = ((this.state.buyTurn as number | undefined) ?? 0) % wants.length;
    this.state.buyTurn = turn + 1;
    const want = wants[turn];
    const mineral = want.resource;
    const guide = TradeProcess.guideFor(mineral);
    if (!guide) return note(`${mineral} is wanted by ${want.use}, but too little of it is traded to know a fair price, so none is bought.`);
    const energyPrice = TradeProcess.guideFor("energy")?.price ?? 0;
    const most = guide.price * s.ceiling;
    const deal = MarketPlan.bestBuy(this.orders(ORDER_SELL, mineral), want.to - want.have, terminal.store[RESOURCE_ENERGY], (amount, to) => Game.market.calcTransactionCost(amount, room, to), most, energyPrice, budget, Tuning.MARKET_BUY_SEND_MAX);
    if (!deal) return note(`${mineral} is wanted by ${want.use} (${want.have} held), but nothing is offered at ${MarketPlan.round(most)} or less within ${Tuning.MARKET_BUY_SEND_MAX} energy a unit to fetch (usual price ${MarketPlan.round(guide.price)}), within ${Math.floor(budget)} credits.`);
    const result = Game.market.deal(deal.id, deal.amount, room);
    if (result === OK) {
      this.tally("spent", deal.amount * deal.price);
      this.decide(`Bought ${deal.amount} ${mineral} at ${deal.price} from ${deal.room} for ${want.use} (usual price ${MarketPlan.round(guide.price)}; ${deal.energy} energy to fetch it)`);
      note(`Bought ${deal.amount} ${mineral} at ${deal.price} at tick ${Game.time}.`);
    } else note(`A purchase of ${deal.amount} ${mineral} from ${deal.room} was refused (code ${result}) at tick ${Game.time}.`);
  }

  // Carry out the order to send something to another of our rooms: have
  // the keeper bring what is missing to the terminal, then send.
  private share(terminal: StructureTerminal | undefined, inTerminal: Stock | undefined, inStorage: Stock | undefined): { job?: Move; hold?: number } {
    const colony = this.colony;
    const order = colony.share;
    if (!order) {
      delete this.state.share;
      return {};
    }
    if (!terminal || Game.time - order.at > Tuning.SHARE_ORDER_TICKS) {
      this.decide(`Gave up sending ${order.n} ${order.r} to ${order.to}: ${terminal ? `not sent within ${Tuning.SHARE_ORDER_TICKS} ticks` : "no terminal"}`);
      delete colony.share;
      return {};
    }
    const cost = Game.market.calcTransactionCost(order.n, this.roomName, order.to);
    const hold = order.r === "energy" ? order.n + cost : cost;
    const step = SharePlan.step({ resource: order.r, amount: order.n }, inTerminal ?? {}, inStorage ?? {}, cost, terminal.cooldown);
    const what = `${order.n} ${order.r} to ${order.to} (${order.why}; costs ${cost} energy)`;
    if (step.do === "stage") {
      this.state.share = `Preparing to send ${what}: the keeper brings ${step.amount} ${step.resource} to the terminal.`;
      return { hold, job: { from: "storage", to: "terminal", resource: step.resource, amount: step.amount, why: `to send ${order.n} ${order.r} to ${order.to}` } };
    }
    if (step.do === "wait") {
      this.state.share = `Waiting to send ${what}: ${step.why}.`;
      return { hold };
    }
    const result = terminal.send(order.r as ResourceConstant, order.n, order.to, "between our rooms");
    if (result === OK) {
      this.decide(`Sent ${what}`);
      this.state.share = `Sent ${what} at tick ${Game.time}.`;
      delete colony.share;
      return {};
    }
    this.state.share = `Sending ${what} was refused (code ${result}) at tick ${Game.time}.`;
    if (result === ERR_NO_PATH || result === ERR_INVALID_ARGS) delete colony.share;
    return { hold };
  }

  // One keeper: finish the load in hand, then take the next move.
  private keep(creep: Creep, jobs: Move[], places: (name: string) => Holder | undefined): void {
    let job = creep.memory.job;
    const carried = (Object.keys(creep.store) as ResourceConstant[]).find((r) => creep.store[r] > 0);
    if (!job && carried) {
      // Something in hand with nowhere to go: back into storage.
      const home = places("storage") ?? places("terminal");
      if (home && creep.transfer(home, carried) === ERR_NOT_IN_RANGE) Mover.go(creep, home, 1);
      return;
    }
    if (!job) {
      // A safe mode's ghodium goes in one load; a small keeper leaves it.
      const next = jobs.find((j) => j.to !== "controller" || creep.store.getCapacity() >= 1000);
      if (!next) return;
      job = creep.memory.job = { f: next.from, t: next.to, r: next.resource, n: next.amount };
    }
    if (job.t === "controller") return this.makeSafeMode(creep, places(job.f));
    const from = places(job.f);
    const to = places(job.t);
    const resource = job.r as ResourceConstant;
    if (!from || !to) {
      delete creep.memory.job;
      return;
    }
    if (creep.store[resource] > 0) {
      const result = creep.transfer(to, resource);
      if (result === ERR_NOT_IN_RANGE) Mover.go(creep, to, 1);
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
    if (result === ERR_NOT_IN_RANGE) Mover.go(creep, from, 1);
    else if (result !== OK) delete creep.memory.job;
  }

  // Look at one thing the room has to sell, in turn: take a buy order
  // that pays enough, or keep our own sell order for it.
  private sell(terminal: StructureTerminal, surplus: Surplus[]): void {
    const room = this.roomName;
    const mine = Object.values(Game.market.orders ?? {}).filter((o) => o.roomName === room && o.type === ORDER_SELL);
    const names = [...new Set([...surplus.map((x) => x.resource), ...mine.map((o) => o.resourceType as string)])];
    const notes: Record<string, string> = {};
    const before = (this.state.market as Record<string, string> | undefined) ?? {};
    for (const name of names) if (before[name]) notes[name] = before[name];
    this.state.market = notes;
    if (names.length === 0) return;
    const turn = ((this.state.turn as number | undefined) ?? 0) % names.length;
    this.state.turn = turn + 1;
    const resource = names[turn];
    const item = surplus.find((x) => x.resource === resource);
    const own = mine.find((o) => o.resourceType === resource);
    const s = TradeProcess.settings();
    const amount = Math.min(item?.amount ?? 0, terminal.store[resource as ResourceConstant] ?? 0);
    const step = MarketPlan.sell(
      {
        resource,
        amount,
        good: item?.good ?? false,
        guide: TradeProcess.guideFor(resource),
        orders: amount > 0 ? this.orders(ORDER_BUY, resource) : [],
        asks: amount > 0 || own ? this.orders(ORDER_SELL, resource) : [],
        mine: own ? { id: own.id, price: own.price, remaining: own.remainingAmount, created: own.created } : undefined,
        credits: Game.market.credits ?? 0,
        energy: terminal.store[RESOURCE_ENERGY],
        energyPrice: TradeProcess.guideFor("energy")?.price ?? 0,
        now: Game.time,
        cost: (n, to) => Game.market.calcTransactionCost(n, room, to),
      },
      s,
    );
    if (step.do === "deal") {
      const sale = step.sale;
      const result = Game.market.deal(sale.id, sale.amount, room);
      if (result === OK) {
        this.state.sold = ((this.state.sold as number | undefined) ?? 0) + sale.amount;
        this.state.credits = Math.round((((this.state.credits as number | undefined) ?? 0) + sale.amount * sale.price) * 1000) / 1000;
        this.tally("earned", sale.amount * sale.price);
        notes[resource] = `Sold ${sale.amount} ${resource} at ${sale.price} to an order in ${sale.room} at tick ${Game.time}, for ${sale.energy} energy (${step.why}).`;
        this.decide(notes[resource]);
      } else notes[resource] = `A deal for ${sale.amount} ${resource} with ${sale.room} was refused (code ${result}) at tick ${Game.time}.`;
    } else if (step.do === "order") {
      const result = Game.market.createOrder({ type: ORDER_SELL, resourceType: resource as MarketResourceConstant, price: step.price, totalAmount: step.amount, roomName: room });
      if (result === OK) {
        this.tally("fees", step.fee);
        notes[resource] = `Placed a sell order for ${step.amount} ${resource} at ${step.price} at tick ${Game.time} (${step.why}; fee ${MarketPlan.round(step.fee)}).`;
        this.decide(notes[resource]);
      } else notes[resource] = `A sell order for ${step.amount} ${resource} was refused (code ${result}) at tick ${Game.time}.`;
    } else if (step.do === "reprice") {
      if (Game.market.changeOrderPrice(step.id, step.price) === OK) {
        notes[resource] = `Lowered our sell order for ${resource} to ${step.price} at tick ${Game.time} (${step.why}).`;
        this.decide(notes[resource]);
      }
    } else if (step.do === "cancel") {
      Game.market.cancelOrder(step.id);
      notes[resource] = `Removed our sell order for ${resource}: sold out.`;
    } else {
      notes[resource] = `${resource}: ${step.why} (tick ${Game.time}).`;
    }
    this.state.sale = notes[resource];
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
        : `The factory has nothing to make. It makes ${FactoryPlan.GOODS.join(", ")} (each needs a bar pressed from a mineral and the resource of a highway deposit), bars from a mineral above ${Tuning.FACTORY_PRESS_ABOVE}, batteries from energy above ${Tuning.FACTORY_BATTERY_ABOVE}, and the goods of its own level while a power creep runs it.`,
    ];
    lines.push(jobs.length > 0 ? `The keeper's moves, in order:` : "Nothing to move between storage, terminal, labs and factory, so no keeper is ordered.");
    for (const job of jobs) lines.push(`  ${job}`);
    if (this.state.share) lines.push(this.state.share as string);
    if (this.state.nuker) lines.push(this.state.nuker as string);
    if (this.state.safe) lines.push(this.state.safe as string);
    lines.push(`Sold so far: ${this.state.sold ?? 0} units for ${this.state.credits ?? 0} credits.`);
    const notes = Object.values((this.state.market as Record<string, string> | undefined) ?? {});
    for (const note of notes) lines.push(`  ${note}`);
    if (notes.length === 0) lines.push("  Nothing for sale: finished goods, bars above " + Tuning.MARKET_BAR_KEEP + " and base minerals above " + Tuning.MARKET_MINERAL_KEEP + " would be.");
    if (this.state.buying) lines.push(this.state.buying as string);
    lines.push('One thing is looked at every ' + Tuning.TRADE_SELL_INTERVAL + ' ticks. The limits on prices and credits: market().');
    return lines;
  }
}
