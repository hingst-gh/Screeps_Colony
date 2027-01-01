import { Matcher, Point } from "../hauling/Matcher";

// One hostile creep, reduced to what matters in a fight.
export interface Attacker {
  id: string;
  pos: Point;
  attack: number; // ATTACK parts
  ranged: number; // RANGED_ATTACK parts
  work: number; // WORK parts (they dismantle structures)
  heal: number; // HEAL parts
  claim?: number; // CLAIM parts
  hits?: number; // health left
  tough?: number; // hits held by its boosted TOUGH parts
  soak?: number; // share of damage those parts let through: 0.7, 0.5 or 0.3
}

export interface TowerPost {
  pos: Point;
  energy: number;
}

// 0 nobody the bot may attack is here
// 1 they are here but cannot hurt anything (scouts, unarmed)
// 2 dangerous, and the towers out-damage their healing
// 3 dangerous, and the towers cannot hold alone (or there are none)
export type ThreatLevel = 0 | 1 | 2 | 3;

export interface ThreatReport {
  level: ThreatLevel;
  dangerous: number; // how many of them can do damage
  text: string;
}

// Weighs attackers against the room's towers. Plain data in, a verdict out.
export class ThreatModel {
  // A tower does 600 damage up to 5 tiles away, falling evenly to 150 at 20.
  static towerDamage(range: number): number {
    if (range <= 5) return 600;
    if (range >= 20) return 150;
    return 600 - (range - 5) * 30;
  }

  // What one tower heals at that range: 400 up close, 100 far off, the
  // same fall-off as its damage.
  static towerHeal(range: number): number {
    return (ThreatModel.towerDamage(range) * 2) / 3;
  }

  static isDangerous(a: Attacker): boolean {
    return a.attack + a.ranged + a.work > 0;
  }

  // Healing an attacker can count on each tick: its own, and that of
  // healers next to it (12 a part) or within 3 tiles (4 a part).
  static healingOn(target: Attacker, all: Attacker[]): number {
    let heal = 0;
    for (const other of all) {
      if (other.heal === 0) continue;
      const range = Matcher.range(other.pos, target.pos);
      if (range <= 1) heal += other.heal * 12;
      else if (range <= 3) heal += other.heal * 4;
    }
    return heal;
  }

  // Damage that gets through a target's boosted TOUGH parts in one
  // tick. They are in front, so damage lands on them first, cut to
  // `soak`; what is left once they are gone lands in full. Healing
  // restores them each tick, so damage that cannot beat the healing
  // after this cut achieves nothing.
  static through(damage: number, target: { tough?: number; soak?: number }): number {
    const tough = target.tough ?? 0;
    const soak = target.soak ?? 1;
    if (tough <= 0 || soak >= 1) return damage;
    return damage * soak <= tough ? damage * soak : tough + (damage - tough / soak);
  }

  // What all towers with energy would do to this target, after its healing.
  static netTowerDamage(target: Attacker, all: Attacker[], towers: TowerPost[]): number {
    const damage = towers
      .filter((t) => t.energy >= 10)
      .reduce((sum, t) => sum + ThreatModel.towerDamage(Matcher.range(t.pos, target.pos)), 0);
    return ThreatModel.through(damage, target) - ThreatModel.healingOn(target, all);
  }

  static assess(attackers: Attacker[], towers: TowerPost[]): ThreatReport {
    if (attackers.length === 0) return { level: 0, dangerous: 0, text: "no attackers" };
    const dangerous = attackers.filter(ThreatModel.isDangerous).length;
    if (dangerous === 0) {
      return { level: 1, dangerous, text: `${attackers.length} here, none able to do damage` };
    }
    const best = Math.max(...attackers.map((a) => ThreatModel.netTowerDamage(a, attackers, towers)));
    if (best > 0) {
      return { level: 2, dangerous, text: `${dangerous} dangerous; towers do ${best} damage a tick after their healing` };
    }
    const armedTowers = towers.filter((t) => t.energy >= 10).length;
    return {
      level: 3,
      dangerous,
      text:
        armedTowers === 0
          ? `${dangerous} dangerous and no tower with energy`
          : `${dangerous} dangerous and their healing out-does the towers`,
    };
  }
}
