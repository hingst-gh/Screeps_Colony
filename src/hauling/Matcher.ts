export interface Point {
  x: number;
  y: number;
}

export interface Supply {
  id: string;
  pos: Point;
  available: number; // energy there that nobody has claimed yet
  decays: boolean; // piles, tombstones and ruins vanish if left
}

export interface Demand {
  id: string;
  pos: Point;
  need: number; // energy still wanted after what is already on its way
  priority: number;
  what: string; // for explanations: "spawn and extensions", "tower"
}

// Pairs haulers with pickups and deliveries. Plain data in, a choice out,
// so the rules can be tested without the game.
export class Matcher {
  static range(a: Point, b: Point): number {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }

  // Where should an empty hauler go? The pickup that fills the most of its
  // free space for the least walking. Too-small amounts are ignored.
  static pickSupply(from: Point, free: number, supplies: Supply[], minimum: number): Supply | undefined {
    let best: Supply | undefined;
    let bestScore = 0;
    for (const supply of supplies) {
      if (supply.available < minimum) continue;
      const score = Math.min(free, supply.available) / (Matcher.range(from, supply.pos) + 5);
      if (score > bestScore) {
        best = supply;
        bestScore = score;
      }
    }
    return best;
  }

  // Where should a loaded hauler deliver? The most important recipient
  // that still needs energy; the nearest among equals.
  static pickDemand(from: Point, demands: Demand[]): Demand | undefined {
    let best: Demand | undefined;
    for (const demand of demands) {
      if (demand.need <= 0) continue;
      if (
        !best ||
        demand.priority > best.priority ||
        (demand.priority === best.priority && Matcher.range(from, demand.pos) < Matcher.range(from, best.pos))
      ) {
        best = demand;
      }
    }
    return best;
  }
}
