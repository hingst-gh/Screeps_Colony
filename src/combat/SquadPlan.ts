import { Tuning } from "../config/Tuning";
import { Bodies } from "../creeps/Bodies";
import { Battle, BattleSim, Unit } from "./BattleSim";
import { DefencePlan, Raider } from "./DefencePlan";
import { Habit, Playbooks } from "./Playbooks";

// The kinds of creep a squad is put together from. Each is built as
// large as the room's spawn allows (creeps/Bodies.ts):
//   guard: close combat with some ranged attack (3 ATTACK, 1 RANGED_ATTACK, 4 MOVE a set)
//   archer: ranged only, keeps its distance (1 RANGED_ATTACK, 1 MOVE a set)
//   medic: heals the others (1 HEAL, 1 MOVE a set)
export type SquadKind = "guard" | "archer" | "medic";
export const SQUAD_KINDS: SquadKind[] = ["guard", "archer", "medic"];

export type SquadMix = Record<SquadKind, number>;

export interface SquadChoice {
  mix: SquadMix;
  size: number; // creeps in it
  cost: number; // energy to make it
  wins: boolean; // the battle model has every enemy dead and some of ours alive
  ticks: number; // how long the modelled fight took
  lost: number; // energy worth of our body parts lost in it
  tried: number; // mixes played before this one was found
  text: string;
}

// Puts a squad together for a fight in the open, away from our walls
// and towers: against Invaders in a room where we dig, or a hostile
// player's raiders there. Every mix of the three kinds up to the most
// allowed is a candidate. They are played in the battle model from the
// cheapest up, and the first that wins is taken: the cheapest squad
// that wins. Numbers alone miss what a mix does: a healer keeps close
// fighters alive against a group that out-heals them one by one, and
// ranged creeps beat close fighters they can keep away from.
export class SquadPlan {
  private static readonly ROW = 25;

  static size(mix: SquadMix): number {
    return mix.guard + mix.archer + mix.medic;
  }

  static cost(mix: SquadMix, capacity: number): number {
    return SQUAD_KINDS.reduce((sum, kind) => sum + mix[kind] * Bodies.cost(Bodies.build(kind, capacity)), 0);
  }

  // What the mix is, in words.
  static words(mix: SquadMix): string {
    const names: Record<SquadKind, [string, string]> = { guard: ["guard", "guards"], archer: ["ranged guard", "ranged guards"], medic: ["healer", "healers"] };
    const said = SQUAD_KINDS.filter((k) => mix[k] > 0).map((k) => `${mix[k]} ${names[k][mix[k] === 1 ? 0 : 1]}`);
    return said.length > 0 ? said.join(", ") : "nobody";
  }

  // The modelled ground: open, the two sides ten tiles apart, each in
  // rows with its close fighters in front and healers behind.
  static battle(enemies: Raider[], mix: SquadMix, capacity: number): Battle {
    const row = SquadPlan.ROW;
    const spots = [25, 24, 26, 23, 27, 22, 28];
    const units: Unit[] = [];
    let i = 0;
    for (const kind of SQUAD_KINDS) {
      const body = DefencePlan.body(Bodies.build(kind, capacity));
      for (let n = 0; n < mix[kind]; n++, i++) {
        units.push({ id: `${kind}${n}`, side: 0, x: spots[i % spots.length], y: row - (kind === "guard" ? 0 : kind === "archer" ? 1 : 2) - 3 * Math.floor(i / spots.length), body, hits: body.length * 100 });
      }
    }
    const front = enemies.filter((r) => r.attack > 0);
    const back = enemies.filter((r) => r.attack === 0).sort((a, b) => a.heal - b.heal);
    front.forEach((r, n) => units.push(DefencePlan.raider(r, `e${n}`, spots[n % spots.length], row + 10)));
    back.forEach((r, n) => units.push(DefencePlan.raider(r, `f${n}`, spots[n % spots.length], row + 11 + Math.floor(n / spots.length))));
    return { units, towers: [], ramparts: {} };
  }

  static play(enemies: Raider[], mix: SquadMix, capacity: number, habit: Habit): { wins: boolean; ticks: number; lost: number } {
    const out = BattleSim.run(SquadPlan.battle(enemies, mix, capacity), [Playbooks.enemy("chase", 0), Playbooks.enemy(habit, 0)], Tuning.SQUAD_FIGHT_TICKS);
    return { wins: out.winner === 0, ticks: out.ticks, lost: out.lost[0] };
  }

  // Every mix up to `most` creeps that this room can make, cheapest first.
  static candidates(capacity: number, most: number, kinds: SquadKind[] = SQUAD_KINDS): Array<{ mix: SquadMix; cost: number }> {
    const able = (kind: SquadKind): boolean => kinds.includes(kind) && Bodies.build(kind, capacity).length > 0;
    const list: Array<{ mix: SquadMix; cost: number }> = [];
    for (let guard = 0; guard <= (able("guard") ? most : 0); guard++) {
      for (let archer = 0; guard + archer <= (able("archer") ? most : guard); archer++) {
        for (let medic = 0; guard + archer + medic <= (able("medic") ? most : guard + archer); medic++) {
          if (guard + archer === 0) continue; // healers alone kill nothing
          const mix = { guard, archer, medic };
          list.push({ mix, cost: SquadPlan.cost(mix, capacity) });
        }
      }
    }
    return list.sort((a, b) => a.cost - b.cost || SquadPlan.size(a.mix) - SquadPlan.size(b.mix));
  }

  // The cheapest mix that wins, or the reason there is none.
  // `kinds` narrows what the squad may be made of.
  static choose(enemies: Raider[], capacity: number, most: number = Tuning.GUARD_SQUAD_MAX, habit: Habit = "chase", kinds: SquadKind[] = SQUAD_KINDS): SquadChoice {
    const none: SquadMix = { guard: 0, archer: 0, medic: 0 };
    const armed = enemies.filter((r) => r.attack + r.ranged + r.heal > 0);
    if (armed.length === 0) return { mix: none, size: 0, cost: 0, wins: true, ticks: 0, lost: 0, tried: 0, text: "nothing there that fights" };
    const heal = armed.reduce((sum, r) => sum + r.heal, 0);
    let tried = 0;
    for (const c of SquadPlan.candidates(capacity, most, kinds)) {
      // Damage that cannot get through their healing kills nothing,
      // however long it goes on: not worth playing.
      const hit = (kind: SquadKind, part: BodyPartConstant): number => c.mix[kind] * Bodies.build(kind, capacity).filter((p) => p === part).length;
      const damage = (hit("guard", "attack") + hit("archer", "attack")) * ATTACK_POWER + (hit("guard", "ranged_attack") + hit("archer", "ranged_attack")) * RANGED_ATTACK_POWER;
      // Counted as if all their healers stood beside the one we hit
      // (12 a HEAL part), with a margin: the model lets us pick them
      // off one by one more easily than a real group does.
      if (damage <= heal * 12 * Tuning.SQUAD_HEAL_MARGIN) continue;
      if (tried >= Tuning.SQUAD_PLAYS_MAX) break;
      tried++;
      const out = SquadPlan.play(armed, c.mix, capacity, habit);
      if (!out.wins) continue;
      return {
        mix: c.mix,
        size: SquadPlan.size(c.mix),
        cost: c.cost,
        wins: true,
        ticks: out.ticks,
        lost: out.lost,
        tried,
        text: `in the battle model ${SquadPlan.words(c.mix)} (${c.cost} energy) win in ${out.ticks} ticks and lose ${out.lost} energy worth of parts; it is the cheapest of ${tried} mixes played that wins`,
      };
    }
    return { mix: none, size: 0, cost: 0, wins: false, ticks: 0, lost: 0, tried, text: `in the battle model no mix of up to ${most} ${kinds.includes("guard") ? "guards, ranged guards and healers" : "ranged guards and healers"} this room can make wins (${tried} played)` };
  }

  // A mix set by hand, played once so the owner sees what to expect.
  static given(enemies: Raider[], mix: SquadMix, capacity: number, habit: Habit = "chase"): SquadChoice {
    const armed = enemies.filter((r) => r.attack + r.ranged + r.heal > 0);
    const out = armed.length > 0 && SquadPlan.size(mix) > 0 ? SquadPlan.play(armed, mix, capacity, habit) : { wins: armed.length === 0, ticks: 0, lost: 0 };
    const cost = SquadPlan.cost(mix, capacity);
    return {
      mix,
      size: SquadPlan.size(mix),
      cost,
      wins: out.wins,
      ticks: out.ticks,
      lost: out.lost,
      tried: 1,
      text: `set by hand: ${SquadPlan.words(mix)} (${cost} energy); in the battle model it ${out.wins ? `wins in ${out.ticks} ticks` : "does not win"}`,
    };
  }
}
