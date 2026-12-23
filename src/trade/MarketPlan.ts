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

// Selling to the buy orders other players and the game itself have put
// up. Never places orders of its own and never buys.
export class MarketPlan {
  // The best deal for what the terminal holds: the highest price first,
  // then the lowest energy cost. The amount is cut to what the order
  // takes and to what the terminal's energy can pay for sending.
  //   cost: energy to send that amount to that room
  static bestSale(orders: BuyOrder[], have: number, energy: number, cost: (amount: number, room: string) => number, minPrice = 0): Sale | undefined {
    let best: Sale | undefined;
    for (const order of orders) {
      if (!order.roomName || order.amount <= 0 || order.price <= minPrice) continue;
      let amount = Math.min(have, order.amount);
      let fee = cost(amount, order.roomName);
      if (fee > energy && fee > 0) {
        // The cost grows in step with the amount.
        amount = Math.floor((amount * energy) / fee);
        fee = amount > 0 ? cost(amount, order.roomName) : 0;
      }
      if (amount <= 0 || fee > energy) continue;
      const sale = { id: order.id, amount, price: order.price, room: order.roomName, energy: fee };
      if (!best || sale.price > best.price || (sale.price === best.price && sale.energy / sale.amount < best.energy / best.amount)) best = sale;
    }
    return best;
  }
}
