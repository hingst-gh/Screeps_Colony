import { Tuning } from "../config/Tuning";
import { Matcher, Point } from "../hauling/Matcher";
import { Attacker, ThreatLevel, ThreatModel } from "./ThreatModel";

// An enemy group added up: how many creeps and which parts.
export interface Force {
  n: number;
  dangerous: number; // creeps that can do damage
  attack: number;
  ranged: number;
  work: number;
  heal: number;
}

export interface SafeModeFacts {
  level: ThreatLevel; // the threat as rated this tick, waiting force included
  attackers: Attacker[]; // those in the room the bot may fire on
  vital: Array<{ pos: Point; type: string; health: number }>; // spawns, towers, storage; health as a share of full
  controller: Point;
}

// The rules for a room an enemy keeps coming back to. A raid that walks
// in is rated by ThreatModel from who stands in the room. A siege is
// different: the enemy waits one step over the border, steps in and out
// to draw tower fire, and brings in the wreckers when the towers are dry.
// So the room remembers the strongest force it saw, counts it as present
// for a while after it steps out, and prepares for it.
export class SiegePlan {
  static readonly NONE: Force = { n: 0, dangerous: 0, attack: 0, ranged: 0, work: 0, heal: 0 };

  static force(attackers: Attacker[]): Force {
    const f: Force = { ...SiegePlan.NONE };
    for (const a of attackers) {
      f.n++;
      if (ThreatModel.isDangerous(a)) f.dangerous++;
      f.attack += a.attack;
      f.ranged += a.ranged;
      f.work += a.work;
      f.heal += a.heal;
    }
    return f;
  }

  static weight(f: Force): number {
    return f.attack + f.ranged + f.work + f.heal;
  }

  static add(a: Force, b: Force): Force {
    return {
      n: a.n + b.n,
      dangerous: a.dangerous + b.dangerous,
      attack: a.attack + b.attack,
      ranged: a.ranged + b.ranged,
      work: a.work + b.work,
      heal: a.heal + b.heal,
    };
  }

  // How to rate a force that is not in the room this tick. Towers reach
  // the border at their weakest (150 damage); healers standing together
  // mend 12 a part. If that out-does the towers, the towers cannot hold.
  static waitingLevel(f: Force, armedTowers: number): ThreatLevel {
    if (f.dangerous === 0) return 0;
    return armedTowers > 0 && armedTowers * ThreatModel.towerDamage(20) > f.heal * 12 ? 2 : 3;
  }

  // Should safe mode be used now? Returns the reason, or nothing.
  // Waiting for a spawn to be half gone is too late against wreckers:
  // 36 WORK parts take 1,800 hits a tick. And a CLAIM creep that reaches
  // the controller blocks safe mode altogether. So it goes on when
  //   - a spawn, tower or storage is under half health with danger here;
  //   - the towers cannot hold and a dangerous creep is close to one;
  //   - an enemy CLAIM creep nears the controller during an attack.
  static safeMode(facts: SafeModeFacts): string | undefined {
    if (facts.level < 2) return undefined;
    const failing = facts.vital.find((v) => v.health < Tuning.SAFE_MODE_HEALTH);
    if (failing) return `a ${failing.type} is under half health with attackers present`;
    const claimer = facts.attackers.find((a) => (a.claim ?? 0) > 0 && Matcher.range(a.pos, facts.controller) <= Tuning.SAFE_MODE_CLAIM_RANGE);
    if (claimer) return "an enemy CLAIM creep is nearing the controller during an attack, and it would block safe mode";
    if (facts.level < 3) return undefined;
    for (const a of facts.attackers) {
      if (!ThreatModel.isDangerous(a)) continue;
      const near = facts.vital.find((v) => Matcher.range(a.pos, v.pos) <= Tuning.SAFE_MODE_CORE_RANGE);
      if (near) return `the towers cannot hold and an attacker is within ${Tuning.SAFE_MODE_CORE_RANGE} tiles of a ${near.type}`;
    }
    return undefined;
  }

  // Where a defender stands: on the free rampart nearest the enemy, so
  // it strikes whoever comes to break the wall and cannot be shot at
  // from a distance without the rampart taking the damage first.
  static post(from: Point, enemy: Point, ramparts: Point[], taken: Set<number>): Point | undefined {
    let best: Point | undefined;
    let bestScore = Infinity;
    for (const r of ramparts) {
      if (taken.has(r.x * 50 + r.y)) continue;
      const score = Matcher.range(r, enemy) * 100 + Matcher.range(r, from);
      if (score < bestScore) {
        best = r;
        bestScore = score;
      }
    }
    return best;
  }

  // Should upgrading wait for defence? Returns the reason, or nothing.
  // Energy sent to the controller is gone; under attack it is needed
  // for towers, defenders and walls. Upgrading waits while an enemy
  // force is about, and at war until storage holds the defence stock.
  // Never when the controller is close to losing a level.
  //   stored: energy in storage, or nothing when there is no storage
  static holdUpgrading(colony: { siege?: number; war?: number }, stored: number | undefined, downgrade: number | undefined, now: number): string | undefined {
    if (downgrade !== undefined && downgrade < Tuning.CONTROLLER_GUARD_TICKS) return undefined;
    if (colony.siege !== undefined && colony.siege > now) return "an enemy force is here or next door";
    if (colony.war !== undefined && stored !== undefined && stored < Tuning.WAR_STOCK_ENERGY) {
      return `at war, and storage holds ${stored} of the ${Tuning.WAR_STOCK_ENERGY} kept for defence`;
    }
    return undefined;
  }

  // How strong ramparts should be. At war the goal is higher: the wall
  // has to outlast wreckers long enough for towers and defenders to work.
  // The order at war is: walls to the usual goal, then the defence stock
  // in storage, then walls to the higher goal from what storage holds
  // above the stock. So the higher goal applies only while the stock is
  // there (or the room has no storage to keep one in).
  //   stored: energy in storage, or nothing when there is no storage
  static rampartGoal(level: number, war: boolean, stored?: number): number {
    const base = Tuning.RAMPART_HITS[level] ?? 0;
    if (!war) return base;
    if (stored !== undefined && stored < Tuning.WAR_STOCK_ENERGY) return base;
    return base * Tuning.WAR_RAMPART_FACTOR;
  }
}
