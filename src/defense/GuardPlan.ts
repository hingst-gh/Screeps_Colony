import { Tuning } from "../config/Tuning";

export interface NpcGroup {
  n: number; // creeps
  attack: number; // working ATTACK parts
  ranged: number; // working RANGED_ATTACK parts
  heal: number; // working HEAL parts
  hits: number; // their health together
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

  // Which enemy to go for: healers first (they undo the damage done to
  // the others), then the nearest.
  static pick<T extends { heal: number; range: number }>(enemies: T[]): T | undefined {
    return [...enemies].sort((a, b) => Number(b.heal > 0) - Number(a.heal > 0) || a.range - b.range)[0];
  }
}
