import { Tuning } from "../config/Tuning";
import { Matcher, Point } from "../hauling/Matcher";
import { Attacker, ThreatModel } from "./ThreatModel";

export interface TowerInfo {
  id: string;
  pos: Point;
  energy: number;
}
export interface Mark {
  id: string;
  pos: Point;
}
// A hostile the towers may shoot. The fighting details are optional: with
// them, towers pick the target they can hurt most after its healing.
export interface HostileMark extends Mark {
  attack?: number;
  ranged?: number;
  work?: number;
  heal?: number;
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
  static choose(towers: TowerInfo[], hostiles: HostileMark[], wounded: Mark[], repairs: Mark[]): TowerOrder[] {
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
    // All towers shoot the same enemy, because split fire gets healed
    // through: the one they hurt most after its healing, which favours
    // those close to the towers and far from their healers. With equal
    // damage, the nearest.
    const attackers: Attacker[] = hostiles.map((h) => ({
      id: h.id,
      pos: h.pos,
      attack: h.attack ?? 0,
      ranged: h.ranged ?? 0,
      work: h.work ?? 0,
      heal: h.heal ?? 0,
    }));
    const posts = towers.map((t) => ({ pos: t.pos, energy: t.energy }));
    let enemy: Mark | undefined;
    let bestNet = -Infinity;
    for (const candidate of attackers) {
      const net = ThreatModel.netTowerDamage(candidate, attackers, posts);
      if (net > bestNet) {
        enemy = candidate;
        bestNet = net;
      }
    }
    // Shots that are healed straight away only burn energy. Keep firing
    // through healing only from energy above the reserve.
    const futile = enemy !== undefined && bestNet <= 0;
    for (const tower of towers) {
      if (tower.energy < 10) continue; // one action costs 10 energy
      if (enemy && (!futile || tower.energy > Tuning.TOWER_REPAIR_RESERVE)) {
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
