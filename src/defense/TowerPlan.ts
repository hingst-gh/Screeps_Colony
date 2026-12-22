import { Tuning } from "../config/Tuning";
import { Matcher, Point } from "../hauling/Matcher";

export interface TowerInfo {
  id: string;
  pos: Point;
  energy: number;
}
export interface Mark {
  id: string;
  pos: Point;
}
export interface TowerOrder {
  tower: string;
  action: "attack" | "heal" | "repair";
  target: string;
}

// Decides what each tower does this tick. The hostiles passed in have
// already been through the conduct rules; this class never judges who may
// be attacked.
export class TowerPlan {
  static choose(towers: TowerInfo[], hostiles: Mark[], wounded: Mark[], repairs: Mark[]): TowerOrder[] {
    const closest = (marks: Mark[], from: Point[]): Mark | undefined => {
      let best: Mark | undefined;
      let bestRange = Infinity;
      for (const mark of marks) {
        const range = Math.min(...from.map((p) => Matcher.range(p, mark.pos)));
        if (range < bestRange) {
          best = mark;
          bestRange = range;
        }
      }
      return best;
    };

    const orders: TowerOrder[] = [];
    const positions = towers.map((t) => t.pos);
    // All towers shoot the same enemy: the one closest to any tower, where
    // tower damage is highest. Split fire gets healed through.
    const enemy = closest(hostiles, positions);
    for (const tower of towers) {
      if (tower.energy < 10) continue; // one action costs 10 energy
      if (enemy) {
        orders.push({ tower: tower.id, action: "attack", target: enemy.id });
        continue;
      }
      const friend = closest(wounded, [tower.pos]);
      if (friend) {
        orders.push({ tower: tower.id, action: "heal", target: friend.id });
        continue;
      }
      // Repairs only from energy above the fighting reserve.
      const repair = closest(repairs, [tower.pos]);
      if (repair && tower.energy > Tuning.TOWER_REPAIR_RESERVE) {
        orders.push({ tower: tower.id, action: "repair", target: repair.id });
      }
    }
    return orders;
  }
}
