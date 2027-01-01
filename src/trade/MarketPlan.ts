export interface BuyOrder {
  id: string;
  price: number;
  amount: number;
  roomName?: string;
}
export interface Sale {
  id: string;
  amount: number;
  price: number;
  room: string;
  energy: number;
}
// One day of the game's price history for a resource.
export interface DayPrice {
  volume: number;
  avgPrice: number;
}
// What a resource has lately traded at.
export interface Guide {
  price: number; // the middle one of the daily averages
  days: number;
  volume: number;
}
export interface OwnOrder {
  id: string;
  price: number;
  remaining: number;
  created: number; // tick it was placed
}
export interface MarketSettings {
  floor: number; // sell to a buy order only at this share of the guide price or better
  bootFloor: number; // while credits are under the reserve and no order can be paid for
  ceiling: number; // buy only at this share of the guide price or less
  ask: number; // our sell orders start at this share of the guide price
  askStep: number; // and drop by this share
  askTicks: number; // every this many ticks unsold, down to the floor
  askMax?: number; // with rivals' sell orders known: start just under the cheapest, at most this share of the guide price
  rivalMin?: number; // a rival's sell order smaller than this is not counted
  fee: number; // the game's fee for placing an order, as a share of its value
  feeShare: number; // one order's fee may use this share of our credits
  reserve: number; // credits never spent on buying
  buyShare: number; // one purchase may use this share of the credits above the reserve
  minDays: number; // days of trade needed before a price is trusted
  minVolume: number; // and this much traded over them
}
export type SellStep =
  | { do: "deal"; sale: Sale; why: string }
  | { do: "order"; price: number; amount: number; fee: number; why: string }
  | { do: "reprice"; id: string; price: number; why: string }
  | { do: "cancel"; id: string; why: string }
  | { do: "wait"; why: string };
export interface SellFacts {
  resource: string;
  amount: number; // in the terminal, beyond what is kept and what our own order already offers
  good: boolean; // a finished factory good: sold even where no price history exists
  guide?: Guide;
  orders: BuyOrder[]; // buy orders in reach
  asks?: BuyOrder[]; // other players' sell orders for it
  mine?: OwnOrder; // our own sell order for it from this room
  credits: number;
  energy: number; // in the terminal
  energyPrice: number; // credits one energy is worth, 0 when unknown
  now: number;
  cost: (amount: number, room: string) => number;
}
export interface SurplusSettings {
  minerals: string[]; // base minerals
  mineralKeep: number; // a room sells only what it holds of a mineral above this
  barKeep: number; // and of a bar above this
  goods: string[]; // finished goods: all of it is for sale
  batch: number; // the most offered at a time
}
export interface Surplus {
  resource: string;
  amount: number;
  good: boolean;
}

// Trading with other players through the terminal. Plain data in, plain
// data out; the Trade process does what this decides.
//
// The safeguards, all of them here:
// - A fair price ("guide") is the middle one of the last days' average
//   prices, so one day of odd trades does not move it. With too few
//   days or too little traded there is no guide, and then nothing is
//   bought, and only finished goods are sold.
// - Selling to a buy order happens only at `floor` of the guide or
//   better, counted after the energy the send costs. Otherwise our own
//   sell order is placed at the guide price and lowered slowly, never
//   under the floor.
// - Buying happens only for a stated need, only at `ceiling` of the
//   guide or less (energy for the send counted in), never with credits
//   under the reserve, and one purchase uses only a share of what is
//   above the reserve.
export class MarketPlan {
  static guide(history: DayPrice[], minDays: number, minVolume: number): Guide | undefined {
    const days = history.filter((d) => d.volume > 0 && d.avgPrice > 0);
    const volume = days.reduce((sum, d) => sum + d.volume, 0);
    if (days.length < minDays || volume < minVolume) return undefined;
    const prices = days.map((d) => d.avgPrice).sort((a, b) => a - b);
    const mid = Math.floor(prices.length / 2);
    const price = prices.length % 2 === 1 ? prices[mid] : (prices[mid - 1] + prices[mid]) / 2;
    return { price, days: days.length, volume };
  }

  // The best deal for what the terminal holds: the most credits per
  // unit after the energy the send costs (at `energyPrice` credits an
  // energy), then the lowest energy cost. The amount is cut to what the
  // order takes and to what the terminal's energy can pay for sending.
  //   cost: energy to send that amount to that room
  //   minPrice: orders that do not come to more than this are left out
  static bestSale(orders: BuyOrder[], have: number, energy: number, cost: (amount: number, room: string) => number, minPrice = 0, energyPrice = 0): Sale | undefined {
    let best: Sale | undefined;
    let bestNet = -Infinity;
    for (const order of orders) {
      if (!order.roomName || order.amount <= 0 || order.price <= 0) continue;
      let amount = Math.min(have, order.amount);
      let fee = cost(amount, order.roomName);
      if (fee > energy && fee > 0) {
        // The cost grows in step with the amount.
        amount = Math.floor((amount * energy) / fee);
        fee = amount > 0 ? cost(amount, order.roomName) : 0;
      }
      if (amount <= 0 || fee > energy) continue;
      const net = order.price - (fee / amount) * energyPrice;
      if (net <= minPrice) continue;
      const sale = { id: order.id, amount, price: order.price, room: order.roomName, energy: fee };
      if (!best || net > bestNet || (net === bestNet && sale.energy / sale.amount < best.energy / best.amount)) {
        best = sale;
        bestNet = net;
      }
    }
    return best;
  }

  // Can the labs use this base mineral now? Yes when some reaction takes
  // it together with another base mineral, or with a compound the room
  // holds at least `least` of. Catalyst only goes into the last step, so
  // it is not wanted before a compound for it to finish is there.
  static usable(mineral: string, bases: string[], stock: Record<string, number>, recipes: Record<string, [string, string]>, least: number): boolean {
    for (const [a, b] of Object.values(recipes)) {
      const other = a === mineral ? b : b === mineral ? a : undefined;
      if (other === undefined) continue;
      if (bases.includes(other) || (stock[other] ?? 0) >= least) return true;
    }
    return false;
  }

  // The cheapest sell order to buy from: price plus the energy the send
  // costs us. Nothing above `maxPrice` a unit; no more than `budget`
  // credits; no more than the terminal's energy can fetch.
  //   sendMax: the most energy a unit may cost to fetch. With it the
  //     price cap is held against the order's price alone. Without it
  //     the send's energy at its market price counts against the cap,
  //     which shut out every seller more than a few rooms away: energy
  //     traded at 163 credits, so zynthium at 28.6 from a seller 0.35
  //     energy a unit away counted as 86 against a cap of 31 (seen
  //     live, nothing bought for the first labs).
  static bestBuy(orders: BuyOrder[], want: number, energy: number, cost: (amount: number, room: string) => number, maxPrice: number, energyPrice: number, budget: number, sendMax?: number): Sale | undefined {
    let best: Sale | undefined;
    let bestAll = Infinity;
    for (const order of orders) {
      if (!order.roomName || order.amount <= 0 || order.price <= 0) continue;
      let amount = Math.min(want, order.amount, Math.floor(budget / order.price));
      if (amount <= 0) continue;
      let fee = cost(amount, order.roomName);
      if (fee > energy && fee > 0) {
        amount = Math.floor((amount * energy) / fee);
        fee = amount > 0 ? cost(amount, order.roomName) : 0;
      }
      if (amount <= 0 || fee > energy) continue;
      const all = order.price + (fee / amount) * energyPrice;
      if (sendMax !== undefined ? order.price > maxPrice || fee / amount > sendMax : all > maxPrice) continue;
      if (all < bestAll) {
        best = { id: order.id, amount, price: order.price, room: order.roomName, energy: fee };
        bestAll = all;
      }
    }
    return best;
  }

  // The price of our own sell order: the guide price to begin with,
  // a step lower for every stretch it has stood unsold, never under
  // the floor.
  //   start: the price it starts from (MarketPlan.start), the guide price when left out
  static ask(guide: Guide, created: number, now: number, s: MarketSettings, start?: number): number {
    const steps = Math.max(0, Math.floor((now - created) / s.askTicks));
    const share = Math.max(s.floor, (start !== undefined ? start / guide.price : s.ask) - steps * s.askStep);
    return Math.round(guide.price * share * 1000) / 1000;
  }

  // RULE: our sell order starts just under the cheapest sell order of
  // another player, never under the usual price and never over
  // `askMax` of it. The usual price is what was paid lately, buy
  // orders included, and lies under what sellers ask. (Seen live: our
  // hydrogen stood at 395.658, the usual price, and sold within a few
  // hundred ticks; the cheapest other seller asked 433.423 and the
  // best buyer paid 392.344.) The cap keeps one absurd offer from
  // setting our price, and an order that does not sell still steps
  // down.
  static start(guide: Guide, asks: BuyOrder[] | undefined, s: MarketSettings): number {
    const base = guide.price * s.ask;
    if (s.askMax === undefined || !asks) return base;
    // The cheapest seller of a real amount; when none offers that much,
    // the cheapest of any size, still under the cap.
    const low = (list: BuyOrder[]): number => list.reduce((least, o) => Math.min(least, o.price), Infinity);
    const large = low(asks.filter((o) => o.amount >= (s.rivalMin ?? 0)));
    const rival = large === Infinity ? low(asks) : large;
    if (rival === Infinity) return base;
    return Math.round(Math.min(guide.price * s.askMax, Math.max(base, rival - 0.001)) * 1000) / 1000;
  }

  // What to do about one thing the room has to sell.
  static sell(f: SellFacts, s: MarketSettings): SellStep {
    const any = (min: number): Sale | undefined => MarketPlan.bestSale(f.orders, f.amount, f.energy, f.cost, min, f.energyPrice);
    if (f.mine && f.mine.remaining <= 0) return { do: "cancel", id: f.mine.id, why: `our sell order for ${f.resource} is sold out` };
    if (!f.guide) {
      if (!f.good) return { do: "wait", why: `too little ${f.resource} is traded to know a fair price, so none is sold` };
      const sale = f.amount > 0 ? any(0) : undefined;
      return sale ? { do: "deal", sale, why: "no price history; the best buy order in reach" } : { do: "wait", why: `no buy order for ${f.resource} in reach` };
    }
    const fair = f.guide.price;
    const floor = fair * s.floor;
    const start = MarketPlan.start(f.guide, f.asks, s);
    // A buy order is taken at once only when it pays what our own
    // sell order would bring after the fee: the order's price once it
    // stands (it steps down with time), else the price it would start
    // at. Without rivals' prices: the floor, as before.
    const own = s.askMax !== undefined && f.asks ? (f.mine?.price ?? start) * (1 - s.fee) : 0;
    const least = Math.max(floor, own);
    if (f.amount > 0) {
      const sale = any(least * 0.9999);
      if (sale)
        return {
          do: "deal",
          sale,
          why: least > floor ? `${sale.price} is at least what our own sell order would bring after the fee (${MarketPlan.round(least)})` : `${sale.price} is at least ${Math.round(s.floor * 100)}% of the usual ${MarketPlan.round(fair)}`,
        };
    }
    if (f.mine) {
      // A standing order is lowered only for the time it has stood
      // unsold, never because the other sellers in sight changed: the
      // price it would start at is worked out anew at every look, and
      // a rival selling out dropped our order by 9% fifty ticks after
      // it was placed (seen live at tick 75905525).
      const aged = f.now - f.mine.created >= s.askTicks;
      const target = MarketPlan.ask(f.guide, f.mine.created, f.now, s, start);
      if (aged && target < f.mine.price * 0.999) return { do: "reprice", id: f.mine.id, price: target, why: `unsold since tick ${f.mine.created}; the usual price is ${MarketPlan.round(fair)}` };
      return { do: "wait", why: `our sell order for ${f.mine.remaining} ${f.resource} stands at ${f.mine.price} (usual price ${MarketPlan.round(fair)})` };
    }
    if (f.amount <= 0) return { do: "wait", why: `nothing more of ${f.resource} to offer` };
    const price = MarketPlan.ask(f.guide, f.now, f.now, s, start);
    // As much as a share of our credits pays the fee for.
    const amount = Math.min(f.amount, Math.floor((f.credits * s.feeShare) / (price * s.fee)));
    const fee = price * Math.max(1, amount) * s.fee;
    if (amount >= 1)
      return {
        do: "order",
        price,
        amount,
        fee,
        why: start > fair * s.ask ? `just under the cheapest other sell order; no buy order pays ${MarketPlan.round(least)} (usual price ${MarketPlan.round(fair)})` : `no buy order pays ${Math.round(s.floor * 100)}% of the usual ${MarketPlan.round(fair)}`,
      };
    // No credits for the fee. Until the reserve is earned, a lower
    // price is taken to get started.
    if (f.credits < s.reserve) {
      const sale = any(fair * s.bootFloor * 0.9999);
      if (sale) return { do: "deal", sale, why: `under the usual ${MarketPlan.round(fair)}, taken to earn the first credits (${Math.floor(f.credits)} now, sell orders cost a fee)` };
    }
    return { do: "wait", why: `no buy order for ${f.resource} pays enough, and ${Math.floor(f.credits)} credits do not cover the ${MarketPlan.round(fee)} fee of a sell order` };
  }

  // Credits one purchase may use.
  static budget(credits: number, s: MarketSettings): number {
    return Math.max(0, (credits - s.reserve) * s.buyShare);
  }

  // What the room has too much of, the most valuable kind first: goods,
  // then bars, then minerals.
  //   stock: storage and terminal together
  static surplus(stock: Record<string, number>, s: SurplusSettings): Surplus[] {
    const out: Surplus[] = [];
    const has = (r: string): number => stock[r] ?? 0;
    for (const good of s.goods) if (has(good) > 0) out.push({ resource: good, amount: Math.min(s.batch, has(good)), good: true });
    for (const r of Object.keys(stock).sort()) {
      if (r.endsWith("_bar") && !s.goods.includes(r) && has(r) > s.barKeep) out.push({ resource: r, amount: Math.min(s.batch, has(r) - s.barKeep), good: false });
    }
    for (const r of s.minerals) if (has(r) > s.mineralKeep) out.push({ resource: r, amount: Math.min(s.batch, has(r) - s.mineralKeep), good: false });
    return out;
  }

  static round(n: number): number {
    return Math.round(n * 1000) / 1000;
  }
}
