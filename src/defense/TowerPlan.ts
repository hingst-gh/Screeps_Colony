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
  claim?: number; // CLAIM parts: it can block safe mode at the controller
  power?: boolean; // an enemy's power creep: it shuts down spawns, towers and terminals
  tough?: number; // hits held by boosted TOUGH parts
  soak?: number; // share of damage they let through
  hits?: number; // health left; with it, towers know whether a shot kills
}
export interface TowerOptions {
  // Safe mode is on: enemy creeps cannot heal, so every shot counts.
  shielded?: boolean;
  // Damage our own fighters add to a target this tick, by its id.
  support?: Record<string, number>;
  // The enemy the defenders have picked to kill together: the towers
  // join in on it when their shot counts, ahead of any other target.
  prefer?: string;
  // Heal only from energy above this: with an enemy present, what is
  // below is kept for shots that count.
  healAbove?: number;
  // Enemies seen to come back with more hit points than they left
  // with: somebody mends them where we cannot see.
  mended?: string[];
  // The enemy the towers shot last tick.
  last?: string;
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
  static choose(towers: TowerInfo[], hostiles: HostileMark[], wounded: Mark[], repairs: Mark[], options: TowerOptions = {}): TowerOrder[] {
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
    // those close to the towers and far from their healers.
    const attackers: Attacker[] = hostiles.map((h) => ({
      id: h.id,
      pos: h.pos,
      attack: h.attack ?? 0,
      ranged: h.ranged ?? 0,
      work: h.work ?? 0,
      heal: options.shielded ? 0 : h.heal ?? 0,
      hits: h.hits,
      claim: h.claim ?? 0,
      tough: h.tough,
      soak: h.soak,
    }));
    const posts = towers.map((t) => ({ pos: t.pos, energy: t.energy }));
    const margin = Tuning.TOWER_EDGE_MARGIN;
    let enemy: Mark | undefined;
    let bestNet = 0;
    let claimer = false;
    const operators = new Set(hostiles.filter((h) => h.power).map((h) => h.id));
    for (const candidate of attackers) {
      const net = ThreatModel.netTowerDamage(candidate, attackers, posts) + (options.support?.[candidate.id] ?? 0);
      // A shot that is healed straight away only burns energy, and that
      // is what an enemy stepping in and out of range is after. So no
      // shot unless it does damage after healing.
      if (net <= 0) continue;
      // One by the room's edge steps out and is healed there: only a
      // shot that kills it is worth firing.
      // RULE: that holds only for an enemy that can be healed: one
      // with HEAL parts, one with a healer in the room, or one seen to
      // come back mended. Any other is shot at the edge like anywhere.
      // (Seen live: an Invader with no HEAL stood on an exit tile and
      // broke at a rampart for 1,500 ticks until it died of age. The
      // towers would have killed it in 17 ticks, and held fire. The
      // room stood at threat 2 all that time: no upgrading, no remote
      // crews.)
      const { x, y } = candidate.pos;
      const atEdge = x < margin || y < margin || x > 49 - margin || y > 49 - margin;
      const healable = options.shielded || attackers.some((a) => a.heal > 0) || (options.mended ?? []).includes(candidate.id);
      if (atEdge && healable && net < (candidate.hits ?? Infinity)) continue;
      // Under safe mode they cannot heal here, but they can walk out,
      // heal outside and come back, and nothing they do in the meantime
      // hurts. So a shot is only worth its energy when the creep dies
      // before it can reach the edge.
      if (options.shielded) {
        const toEdge = Math.min(x, y, 49 - x, 49 - y);
        if (net <= 0 || (candidate.hits ?? Infinity) / net > toEdge) continue;
      }
      // RULE: an enemy with CLAIM parts dies first. One touch of our
      // controller blocks safe mode for 1,000 ticks, and such a creep
      // has few hits and nothing else to do here.
      // RULE: so does an enemy's power creep. It can switch off a
      // spawn, a tower or the terminal from 20 tiles away and shield
      // its own side; it has 1,000 hits a level and cannot heal, and
      // its owner waits 8 hours to bring it back.
      if ((candidate.claim ?? 0) > 0 || operators.has(candidate.id)) {
        enemy = candidate;
        claimer = true;
        bestNet = Infinity;
      } else if (claimer) {
        continue;
      } else if (candidate.id === options.prefer) {
        enemy = candidate;
        bestNet = Infinity;
      } else if (candidate.id === options.last && bestNet < Infinity) {
        // RULE: the towers finish what they started. While the enemy
        // they shot last tick still takes damage after its healing,
        // they stay on it, even when another now takes more: damage
        // left on a creep is mended while they look away. (Seen live:
        // a tower left an Invader at 1,760 hit points for its healer
        // for three ticks, and the Invader was back at 2,660.)
        enemy = candidate;
        bestNet = Number.MAX_VALUE;
      } else if (net > bestNet) {
        enemy = candidate;
        bestNet = net;
      }
    }
    for (const tower of towers) {
      if (tower.energy < 10) continue; // one action costs 10 energy
      if (enemy) {
        orders.push({ tower: tower.id, action: "attack", target: enemy.id });
        continue;
      }
      const friend = closest(wounded, [tower.pos]);
      if (friend && tower.energy > (options.healAbove ?? 0)) {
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
