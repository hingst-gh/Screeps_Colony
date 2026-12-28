import { Bodies } from "../creeps/Bodies";
import { Battle, BattleSim, Part, Unit } from "./BattleSim";
import { Habit, Playbooks } from "./Playbooks";

// Chooses how many close-combat and ranged defenders to make against a
// force, by playing each choice in the battle model and taking the
// smallest one that wins: the attackers all dead before a rampart falls.
// Force size is searched, not fixed, because winning is a threshold:
// damage below the enemy's healing achieves nothing, however long it
// goes on, while a little above it kills.
export interface Raider {
  attack: number;
  ranged: number;
  work: number;
  heal: number;
  hits?: number;
  tough?: number; // hits held by boosted TOUGH parts
  soak?: number; // share of damage they let through
}

export interface DefenceChoice {
  melee: number;
  ranged: number;
  wins: boolean; // the model has the attackers dead before a breach
  ticks: number; // how long the modelled fight took
  text: string;
}

export class DefencePlan {
  private static readonly ROW = 25;
  private static readonly TICKS = 150;
  // Towers are counted at three quarters: they miss ticks while being
  // refilled, and the enemy will not stand as badly as the model has it.
  private static readonly TOWER_SHARE = 0.75;

  static body(parts: BodyPartConstant[]): Part[] {
    return parts.map((p) => (p === "ranged_attack" ? "ranged" : p === "attack" || p === "heal" || p === "work" || p === "move" || p === "tough" ? p : "other"));
  }

  // An enemy creep as seen: weapons in front, MOVE for every other part
  // (it loses no speed), HEAL last. With `weaponsLast` its MOVE parts
  // come before its weapons: it then keeps every weapon until it dies,
  // the stronger order in a fight in the open and the one to reckon
  // with where the battle counts fatigue.
  static raider(r: Raider, id: string, x: number, y: number, weaponsLast = false): Unit {
    // Counts come in at boosted worth, so they can be more than a body
    // holds: such a creep is modelled with fewer parts that each count
    // several times.
    const total = r.work + r.attack + r.ranged + r.heal;
    // Boosted TOUGH parts go in front, where they take the damage first.
    const shield: Part[] = (r.tough ?? 0) > 0 && (r.soak ?? 1) < 1 ? Array(Math.min(15, Math.ceil(r.tough! / 100))).fill("tough") : [];
    // RULE: the modelled body holds no more parts than the creep's hit
    // points stand for, with a MOVE for every other part. Boosted parts
    // that do not fit are folded into fewer, stronger ones. (Seen live:
    // 3 boosted RANGED_ATTACK came in as 6, the body got 16 parts for
    // 1,000 hit points, so the model started it with six parts dead,
    // four of them MOVE, and had a guard walk it down.)
    const budget = r.hits !== undefined ? Math.min(50, Math.max(2, Math.ceil(r.hits / 100))) : undefined;
    const room = budget !== undefined ? Math.max(1, Math.floor(budget / 2) - shield.length) : 25;
    const power = Math.max(1, Math.ceil(total / 25), Math.ceil(total / room));
    const n = (count: number): number => (count > 0 ? Math.max(1, Math.round(count / power)) : 0);
    const front: Part[] = [...shield, ...Array(n(r.work)).fill("work"), ...Array(n(r.attack)).fill("attack"), ...Array(n(r.ranged)).fill("ranged")];
    const heals: Part[] = Array(n(r.heal)).fill("heal");
    // RULE: an enemy is modelled at full speed on plain ground: a MOVE
    // for every other part, its shield included.
    // (Seen live: an Invader of 2 TOUGH, 3 boosted RANGED_ATTACK and 5
    // MOVE kept two to three tiles from a guard and shot it dead.)
    const carried = front.length + heals.length;
    const moves: Part[] = Array(Math.max(1, Math.min(carried, 50 - carried))).fill("move");
    // A creep seen with more hit points than these parts hold has other
    // parts too (WORK, CARRY, more MOVE). In the weapons-last body they
    // go in front, as on an Invader, so its weapons last as long as the
    // real creep's do.
    const known = carried + moves.length;
    const pad: Part[] = weaponsLast && budget !== undefined ? Array(Math.max(0, budget - known)).fill("other") : [];
    const body: Part[] = (weaponsLast ? [...shield, ...pad, ...moves, ...front.slice(shield.length), ...heals] : [...front, ...moves, ...heals]).slice(-50);
    return { id, side: 1, x, y, body, hits: Math.min(r.hits ?? Infinity, body.length * 100), power: power > 1 ? power : undefined, tough: shield.length > 0 ? r.soak : undefined };
  }

  // The modelled ground: a straight rampart line with the tower behind
  // it at its real distance, defenders on the ramparts in the middle,
  // attackers walking up from 5 tiles out.
  static battle(raiders: Raider[], melee: number, ranged: number, capacity: number, towerRanges: number[], rampartHits: number): Battle {
    const row = DefencePlan.ROW;
    const ramparts: Battle["ramparts"] = {};
    for (let x = 17; x <= 33; x++) ramparts[x * 50 + row] = { side: 0, hits: rampartHits };
    const units: Unit[] = [];
    const spots = [25, 24, 26, 23, 27, 22, 28, 21, 29];
    const meleeBody = DefencePlan.body(Bodies.build("defender", capacity));
    const rangedBody = DefencePlan.body(Bodies.build("archer", capacity));
    for (let i = 0; i < melee + ranged; i++) {
      const body = i < melee ? meleeBody : rangedBody;
      units.push({ id: `d${i}`, side: 0, x: spots[i % spots.length], y: row, body, hits: body.length * 100 });
    }
    // Wall-breakers and close fighters in front, the others right behind
    // them, so that the force arrives in formation: the worst case for us.
    const front = raiders.filter((r) => r.work + r.attack > 0);
    const back = raiders.filter((r) => r.work + r.attack === 0).sort((a, b) => b.heal - a.heal);
    front.forEach((r, i) => units.push(DefencePlan.raider(r, `r${i}`, spots[i % spots.length], row + 5 + 2 * Math.floor(i / spots.length))));
    // Those who only shoot and heal come two deep, as a squad stands:
    // each is then healed by three others, not by its two neighbours in
    // a row. (Sim Lab, level 8: a row had four ranged defenders killing
    // a squad that twelve could not hurt.)
    back.forEach((r, i) => units.push(DefencePlan.raider(r, `s${i}`, spots[Math.floor(i / 2) % spots.length], row + 6 + (i % 2) + 2 * Math.floor(i / (2 * spots.length)))));
    const towers = towerRanges.map((d) => ({ side: 0 as const, x: 25, y: Math.max(1, row - Math.max(1, d - 1)) }));
    return { units, towers, ramparts, towerShare: DefencePlan.TOWER_SHARE };
  }

  static choose(raiders: Raider[], most: number, capacity: number, towerRanges: number[], rampartHits: number, habit: Habit = "siege", retreatAt = 0): DefenceChoice {
    const armed = raiders.filter((r) => r.attack + r.ranged + r.work > 0);
    if (armed.length === 0) return { melee: 0, ranged: 0, wins: true, ticks: 0, text: "nothing that can do damage" };
    let best: DefenceChoice | undefined;
    let bestScore = -Infinity;
    for (let total = 0; total <= most; total++) {
      for (let ranged = 0; ranged <= total; ranged++) {
        const melee = total - ranged;
        if (capacity < 200 && ranged > 0) continue;
        const start = DefencePlan.battle(raiders, melee, ranged, capacity, towerRanges, rampartHits);
        const out = BattleSim.run(start, [Playbooks.garrison, Playbooks.enemy(habit, retreatAt)], DefencePlan.TICKS, true);
        const wins = out.winner === 0 || (out.left[1] === 0 && !out.breached);
        // Among winners the quickest; among the rest, the one that costs
        // the enemy most.
        const score = wins ? 1e9 - out.ticks : out.lost[1] - (out.breached ? 1e6 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = {
            melee,
            ranged,
            wins,
            ticks: out.ticks,
            text: wins
              ? `in the battle model ${melee} close-combat and ${ranged} ranged defenders with the towers kill the force in ${out.ticks} ticks, before a rampart falls`
              : `in the battle model no mix of up to ${most} defenders kills the force before a rampart falls; this one costs them most`,
          };
        }
      }
      // The smallest size that wins is enough: stop growing the force.
      if (best?.wins) break;
    }
    // A mix that neither wins nor kills anything only feeds them.
    if (!best!.wins && bestScore <= 0) {
      return { melee: 0, ranged: 0, wins: false, ticks: best!.ticks, text: `in the battle model no mix of up to ${most} defenders kills any of the force, so none are made to kill; any ordered below are only to stand beside wall-breakers and in a breach` };
    }
    return best!;
  }
}
