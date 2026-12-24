import { Tuning } from "../config/Tuning";
import { Arsenal } from "./Arsenal";
import { EntryScore, Tile } from "./EntryScore";
import { SiegeFacts } from "./SiegeScan";

// Draining: a block of healers stands where the towers hurt least and
// lets them fire. Every shot costs the defender 10 energy; a tower that
// is empty does nothing. It pays only when the towers spend faster than
// the room earns and little is stored, which this works out before a
// creep is made (docs/guide/siege-plan.md, "drain, then break").
export interface DrainPlan {
  ok: boolean;
  why: string;
  tiles?: Tile[]; // the block of four the healers stand on
  retreat?: Tile; // the edge tile nearest the block
  damage?: number; // raw damage a tick on the worst tile of the block
  healers?: number;
  ticks?: number; // until the towers are empty
  waves?: number;
  energy?: number; // what the healers cost, all waves
}

export class Drain {
  // What a room earns a tick, at most: 10 a source.
  static income(sources: number): number {
    return sources * (3000 / 300);
  }

  static plan(facts: SiegeFacts, arsenal: Arsenal, workingTicks: number = Tuning.SIEGE_WORKING_TICKS): DrainPlan {
    const map = facts.map;
    const towers = map.towers.length;
    if (towers === 0) return { ok: false, why: "there is no tower to drain" };
    const spend = towers * 10 - Drain.income(facts.sources ?? 2);
    if (spend <= 0) return { ok: false, why: `${towers} tower${towers === 1 ? "" : "s"} spend${towers === 1 ? "s" : ""} no more than the room's sources bring in, so draining never ends` };

    // The block of four tiles, within 3 steps of the edge, where the
    // worst tile is hurt least.
    const { steps } = EntryScore.outside(map);
    const free = (t: Tile): boolean => t.x >= 1 && t.y >= 1 && t.x <= 48 && t.y <= 48 && steps.has(t.x * 50 + t.y) && steps.get(t.x * 50 + t.y)! <= 4;
    let best: Tile[] | undefined;
    let bestDamage = Infinity;
    for (const k of steps.keys()) {
      const at = { x: Math.floor(k / 50), y: k % 50 };
      const block = [at, { x: at.x + 1, y: at.y }, { x: at.x, y: at.y + 1 }, { x: at.x + 1, y: at.y + 1 }];
      if (!block.every(free)) continue;
      const damage = Math.max(...block.map((t) => EntryScore.damageAt(map, t)));
      if (damage < bestDamage) {
        bestDamage = damage;
        best = block;
      }
    }
    if (!best) return { ok: false, why: "there is no room for a block of four near the room's edge" };

    const each = Arsenal.healing(arsenal.healer, arsenal.tier);
    const taken = Arsenal.taken(bestDamage, arsenal.healer, arsenal.tier);
    if (Arsenal.hits(arsenal.healer) < taken * Tuning.SIEGE_UNHEALED_TICKS) return { ok: false, why: `a healer of ${Arsenal.hits(arsenal.healer)} hits does not live through ${Tuning.SIEGE_UNHEALED_TICKS} unhealed ticks of ${Math.round(taken)} at the edge` };
    const healers = Math.max(2, Math.ceil((taken * Tuning.SIEGE_HEAL_MARGIN) / Math.max(1, each)));
    if (healers > 4) return { ok: false, why: `${healers} healers at ${each} each would be needed against ${Math.round(taken)} a tick at the edge, and only four can all stand next to each other` };

    const ticks = Math.ceil((facts.towerEnergy + facts.stored) / spend);
    const waves = Math.max(1, Math.ceil(ticks / Math.max(1, workingTicks)));
    const energy = waves * healers * Arsenal.cost(arsenal.healer);
    if (waves > Tuning.SIEGE_DRAIN_WAVES) return { ok: false, why: `emptying ${facts.towerEnergy + facts.stored} energy at ${spend} a tick would take ${waves} waves of healers, more than the ${Tuning.SIEGE_DRAIN_WAVES} allowed` };

    // The edge tile nearest the block.
    const first = best[0];
    const retreat = { x: first.x <= 4 ? 1 : first.x >= 44 ? 48 : first.x, y: first.y <= 4 ? 1 : first.y >= 44 ? 48 : first.y };
    return { ok: true, why: `draining ${towers} tower${towers === 1 ? "" : "s"} from ${first.x},${first.y}: ${healers} healers against ${Math.round(taken)} a tick, about ${ticks} ticks in ${waves} wave${waves === 1 ? "" : "s"}`, tiles: best, retreat, damage: bestDamage, healers, ticks, waves, energy };
  }
}
