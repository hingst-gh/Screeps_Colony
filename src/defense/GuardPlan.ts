import { Tuning } from "../config/Tuning";

export interface NpcGroup {
  n: number; // creeps
  attack: number; // working ATTACK parts
  ranged: number; // working RANGED_ATTACK parts
  heal: number; // working HEAL parts
  hits: number; // their health together
}

export interface GuardAnswer {
  want: number; // guards to send; 0 for none
  cost: number; // what they cost together
  gain: number; // what the room brings in the time won (0 where the sum was not needed)
  left: number; // that time, in ticks
  why: string; // why none are sent, when none are
}

// The arithmetic of sending guards against Invader creeps in a room next
// door. Plain numbers in and out.
export class GuardPlan {
  // How many guards of this body it takes to beat the group, or 0 when
  // even the most allowed would lose.
  static needed(group: NpcGroup, body: BodyPartConstant[], most: number = Tuning.GUARDS_MAX): number {
    const count = (type: BodyPartConstant): number => body.filter((p) => p === type).length;
    const damage = count("attack") * ATTACK_POWER + count("ranged_attack") * RANGED_ATTACK_POWER;
    const health = body.length * 100;
    if (damage === 0 || health === 0) return 0;
    for (let guards = 1; guards <= most; guards++) {
      // What gets through their healing each tick.
      const net = guards * damage - group.heal * HEAL_POWER;
      if (net <= 0) continue;
      const ticks = group.hits / net + Tuning.GUARD_APPROACH_TICKS;
      const taken = (group.attack * ATTACK_POWER + group.ranged * RANGED_ATTACK_POWER) * ticks;
      if (taken <= guards * health * Tuning.GUARD_MARGIN) return guards;
    }
    return 0;
  }

  // The one evaluation for defending a room we use, whoever holds it
  // against us (Invaders or a hostile player's force): the squad that
  // wins, what it costs, and what the room brings in the time won.
  // A few guards go without the sum, as they always did; a larger
  // squad only when it costs no more than it wins back.
  //   perTick: what the room's sources bring per tick while it is open
  //   ticks: how long the room stays shut if nobody fights
  //   lead: ticks to make one guard and walk there (taken off the time won)
  static answer(group: NpcGroup, body: BodyPartConstant[], cost: number, perTick: number, ticks: number, leadPerGuard: number, walk: number = Tuning.GUARD_SQUAD_WALK_TICKS): GuardAnswer {
    const few = GuardPlan.needed(group, body);
    if (few > 0) return { want: few, cost: few * cost, gain: 0, left: 0, why: "" };
    const squad = GuardPlan.needed(group, body, Tuning.GUARD_SQUAD_MAX);
    if (squad === 0) return { want: 0, cost: 0, gain: 0, left: 0, why: `Too strong for ${Tuning.GUARD_SQUAD_MAX} guards of ${body.length} parts` };
    const left = Math.max(0, Math.round(ticks - squad * leadPerGuard - walk));
    const gain = Math.round(perTick * left);
    const total = squad * cost;
    if (total > gain * Tuning.GUARD_SQUAD_WORTH) {
      return { want: 0, cost: total, gain, left, why: `${squad} guards of ${body.length} parts would win but cost ${total} energy, more than the ${gain} the room's sources bring in the ${left} ticks won` };
    }
    return { want: squad, cost: total, gain, left, why: "" };
  }

  // A room of ours that cannot defend itself: no tower, and a spawn (if
  // any) too small for a fighter worth making. Another colony's guards
  // answer for it, and it makes no defenders one by one.
  static helpless(towers: number, capacity: number): boolean {
    return towers === 0 && capacity < Tuning.STAGE2_CAPACITY;
  }

  // The group as the guards' arithmetic sees it, from the creeps in
  // sight. A boosted part counts for what its boost multiplies it by
  // (the game's BOOSTS table; 2 where that is not to be had), and
  // boosted TOUGH parts raise the hits to get through accordingly.
  static group(creeps: Array<{ hits: number; body: Array<{ type: BodyPartConstant; hits: number; boost?: string | number }> }>): NpcGroup {
    const group: NpcGroup = { n: 0, attack: 0, ranged: 0, heal: 0, hits: 0 };
    for (const creep of creeps) {
      const table = (typeof BOOSTS === "undefined" ? {} : BOOSTS) as Record<string, Record<string, Record<string, number>>>;
      const effect: Record<string, string> = { attack: "attack", ranged_attack: "rangedAttack", heal: "heal" };
      const parts = (type: BodyPartConstant): number =>
        creep.body.filter((p) => p.type === type && p.hits > 0).reduce((sum, p) => sum + (p.boost ? table[type]?.[String(p.boost)]?.[effect[type]] ?? 2 : 1), 0);
      // The share of damage the weakest boosted TOUGH part lets through.
      const soak = Math.min(1, ...creep.body.filter((p) => p.type === "tough" && p.boost && p.hits > 0).map((p) => table.tough?.[String(p.boost)]?.damage ?? 0.7));
      const armed = parts("attack") + parts("ranged_attack") + parts("heal");
      if (armed === 0) continue;
      group.n++;
      group.attack += parts("attack");
      group.ranged += parts("ranged_attack");
      group.heal += parts("heal");
      group.hits += Math.round(creep.hits / soak);
    }
    return group;
  }

  // Which enemy to go for: healers first (they undo the damage done to
  // the others), then the nearest.
  static pick<T extends { heal: number; range: number }>(enemies: T[]): T | undefined {
    return [...enemies].sort((a, b) => Number(b.heal > 0) - Number(a.heal > 0) || a.range - b.range)[0];
  }
}
