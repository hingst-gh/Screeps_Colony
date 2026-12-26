import { Tuning } from "../config/Tuning";
import { Bodies } from "../creeps/Bodies";
import { Battle, BattleSim, Unit } from "./BattleSim";
import { DefencePlan, Raider } from "./DefencePlan";
import { Habit, Playbooks } from "./Playbooks";

// The kinds of creep a squad is put together from (creeps/Bodies.ts):
//   guard: close combat with some ranged attack (3 ATTACK, 1 RANGED_ATTACK, 4 MOVE a set)
//   defender: close combat only, the most damage for the energy (1 ATTACK, 1 MOVE a set)
//   archer: ranged only, keeps its distance (1 RANGED_ATTACK, 1 MOVE a set)
//   medic: heals the others (1 HEAL, 1 MOVE a set)
export type SquadKind = "guard" | "defender" | "archer" | "medic";
export const SQUAD_KINDS: SquadKind[] = ["guard", "defender", "archer", "medic"];

export type SquadMix = Record<SquadKind, number>;

// The body of each kind in a squad: how many sets of its parts, and how
// many TOUGH parts in front (each with a MOVE of its own behind).
export interface SquadForm {
  sets: number;
  tough: number;
}
export type SquadForms = Record<SquadKind, SquadForm>;

export interface SquadChoice {
  mix: SquadMix;
  forms: SquadForms; // the body of each kind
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

  // Energy and most sets of one set of each kind's parts.
  static readonly SET: Record<SquadKind, { cost: number; most: number }> = {
    guard: { cost: 590, most: 6 },
    defender: { cost: 130, most: 10 },
    archer: { cost: 200, most: 10 },
    medic: { cost: 300, most: 10 },
  };
  // A TOUGH part and the MOVE that carries it.
  static readonly TOUGH_COST = 60;

  static none(): SquadMix {
    return { guard: 0, defender: 0, archer: 0, medic: 0 };
  }

  static mix(part: Partial<SquadMix>): SquadMix {
    return { ...SquadPlan.none(), ...part };
  }

  static size(mix: SquadMix): number {
    return SQUAD_KINDS.reduce((sum, kind) => sum + mix[kind], 0);
  }

  // The largest body of each kind the room can make.
  static full(capacity: number): SquadForms {
    const form = (kind: SquadKind): SquadForm => ({ sets: Math.min(SquadPlan.SET[kind].most, Math.floor(capacity / SquadPlan.SET[kind].cost)), tough: 0 });
    return { guard: form("guard"), defender: form("defender"), archer: form("archer"), medic: form("medic") };
  }

  // A form cut to what the room can make and a creep can carry.
  static fit(kind: SquadKind, form: SquadForm, capacity: number): SquadForm {
    const set = SquadPlan.SET[kind];
    const sets = Math.max(1, Math.min(set.most, Math.floor(form.sets), Math.floor(capacity / set.cost)));
    const parts = Bodies.build(kind, sets * set.cost).length;
    const tough = Math.max(0, Math.min(Math.floor(form.tough), Math.floor((MAX_CREEP_SIZE - parts) / 2), Math.floor((capacity - sets * set.cost) / SquadPlan.TOUGH_COST)));
    return { sets, tough };
  }

  // What one creep of the kind costs in that form.
  static price(kind: SquadKind, form: SquadForm): number {
    return form.sets * SquadPlan.SET[kind].cost + form.tough * SquadPlan.TOUGH_COST;
  }

  static body(kind: SquadKind, form: SquadForm): BodyPartConstant[] {
    return Bodies.build(kind, SquadPlan.price(kind, form), form.tough);
  }

  static cost(mix: SquadMix, forms: SquadForms): number {
    return SQUAD_KINDS.reduce((sum, kind) => sum + mix[kind] * SquadPlan.price(kind, forms[kind]), 0);
  }

  // What the mix is, in words. With forms, the bodies are named too
  // where they are not the largest the room makes.
  static words(mix: SquadMix, forms?: SquadForms, full?: SquadForms): string {
    const names: Record<SquadKind, [string, string]> = { guard: ["guard", "guards"], defender: ["close fighter", "close fighters"], archer: ["ranged guard", "ranged guards"], medic: ["healer", "healers"] };
    const said = SQUAD_KINDS.filter((k) => mix[k] > 0).map((k) => {
      const f = forms?.[k];
      const small = f && full && f.sets < full[k].sets;
      const body = f && (small || f.tough > 0) ? ` (${f.sets} ${f.sets === 1 ? "set" : "sets"}${f.tough > 0 ? `, ${f.tough} TOUGH` : ""})` : "";
      return `${mix[k]} ${names[k][mix[k] === 1 ? 0 : 1]}${body}`;
    });
    return said.length > 0 ? said.join(", ") : "nobody";
  }

  // The modelled ground: open, the two sides ten tiles apart, each in
  // rows with its close fighters in front and healers behind.
  static battle(enemies: Raider[], mix: SquadMix, forms: SquadForms): Battle {
    const row = SquadPlan.ROW;
    const spots = [25, 24, 26, 23, 27, 22, 28];
    const units: Unit[] = [];
    let i = 0;
    for (const kind of SQUAD_KINDS) {
      if (mix[kind] === 0) continue;
      const body = DefencePlan.body(SquadPlan.body(kind, forms[kind]));
      for (let n = 0; n < mix[kind]; n++, i++) {
        units.push({ id: `${kind}${n}`, side: 0, x: spots[i % spots.length], y: row - (kind === "guard" || kind === "defender" ? 0 : kind === "archer" ? 1 : 2) - 3 * Math.floor(i / spots.length), body, hits: body.length * 100 });
      }
    }
    const front = enemies.filter((r) => r.attack > 0);
    const back = enemies.filter((r) => r.attack === 0).sort((a, b) => a.heal - b.heal);
    front.forEach((r, n) => units.push(DefencePlan.raider(r, `e${n}`, spots[n % spots.length], row + 10, true)));
    back.forEach((r, n) => units.push(DefencePlan.raider(r, `f${n}`, spots[n % spots.length], row + 11 + Math.floor(n / spots.length), true)));
    // Plain ground: a step costs fatigue, so a hurt creep with its MOVE
    // parts gone slows down, on either side.
    return { units, towers: [], ramparts: {}, ground: 2 };
  }

  static play(enemies: Raider[], mix: SquadMix, forms: SquadForms, habit: Habit): { wins: boolean; ticks: number; lost: number } {
    const out = BattleSim.run(SquadPlan.battle(enemies, mix, forms), [Playbooks.enemy("chase", 0), Playbooks.enemy(habit, 0)], Tuning.SQUAD_FIGHT_TICKS);
    return { wins: out.winner === 0, ticks: out.ticks, lost: out.lost[0] };
  }

  // Every mix up to `most` creeps that this room can make, each kind
  // at its largest, cheapest first.
  static candidates(capacity: number, most: number, kinds: SquadKind[] = SQUAD_KINDS, least = 1): Array<{ mix: SquadMix; cost: number }> {
    const full = SquadPlan.full(capacity);
    const able = SQUAD_KINDS.filter((kind) => kinds.includes(kind) && full[kind].sets > 0);
    const list: Array<{ mix: SquadMix; cost: number }> = [];
    const fill = (i: number, left: number, mix: SquadMix): void => {
      if (i === able.length) {
        // Healers alone kill nothing.
        if (mix.guard + mix.defender + mix.archer > 0 && SquadPlan.size(mix) >= least) list.push({ mix: { ...mix }, cost: SquadPlan.cost(mix, full) });
        return;
      }
      for (let n = 0; n <= left; n++) {
        mix[able[i]] = n;
        fill(i + 1, left - n, mix);
      }
      mix[able[i]] = 0;
    };
    fill(0, most, SquadPlan.none());
    return list.sort((a, b) => a.cost - b.cost || SquadPlan.size(a.mix) - SquadPlan.size(b.mix));
  }

  // Damage a tick the mix does when every part strikes.
  static damage(mix: SquadMix, forms: SquadForms): number {
    return SQUAD_KINDS.reduce((sum, kind) => {
      if (mix[kind] === 0) return sum;
      const body = SquadPlan.body(kind, forms[kind]);
      return sum + mix[kind] * (body.filter((p) => p === "attack").length * ATTACK_POWER + body.filter((p) => p === "ranged_attack").length * RANGED_ATTACK_POWER);
    }, 0);
  }

  // The cheapest squad that wins, or the reason there is none.
  // `kinds` narrows what the squad may be made of. First the cheapest
  // mix with every kind at its largest; then its bodies are cut down
  // while the squad still wins (trim).
  static choose(enemies: Raider[], capacity: number, most: number = Tuning.GUARD_SQUAD_MAX, habit: Habit = "chase", kinds: SquadKind[] = SQUAD_KINDS, least = 1): SquadChoice {
    const none = SquadPlan.none();
    const full = SquadPlan.full(capacity);
    const armed = enemies.filter((r) => r.attack + r.ranged + r.heal > 0);
    if (armed.length === 0) return { mix: none, forms: full, size: 0, cost: 0, wins: true, ticks: 0, lost: 0, tried: 0, text: "nothing there that fights" };
    // Damage that cannot get through their healing kills nothing,
    // however long it goes on: not worth playing. Counted as if all
    // their healers stood beside the one we hit (12 a HEAL part), with a
    // margin: the model lets us pick them off one by one more easily
    // than a real group does.
    const needed = armed.reduce((sum, r) => sum + r.heal, 0) * 12 * Tuning.SQUAD_HEAL_MARGIN;
    let tried = 0;
    let more = 0;
    let best: SquadChoice | undefined;
    for (const c of SquadPlan.candidates(capacity, most, kinds, least)) {
      if (SquadPlan.damage(c.mix, full) <= needed) continue;
      if (best) {
        // A dearer mix at full size may still be the cheaper one once
        // its bodies are cut down: worth a look when it has no more
        // creeps and its smallest bodies would cost less.
        const lowest = SQUAD_KINDS.reduce((sum, kind) => sum + c.mix[kind] * SquadPlan.SET[kind].cost, 0);
        if (SquadPlan.size(c.mix) > best.size || lowest >= best.cost) continue;
        if (more >= Tuning.SQUAD_MORE_PLAYS) break;
      } else if (tried >= Tuning.SQUAD_PLAYS_MAX) break;
      tried++;
      if (best) more++;
      const first = SquadPlan.play(armed, c.mix, full, habit);
      if (!first.wins) continue;
      const cut = SquadPlan.trim(armed, c.mix, full, habit, needed, capacity);
      const out = cut.out ?? first;
      const cost = SquadPlan.cost(c.mix, cut.forms);
      tried += cut.tried;
      if (best) more += cut.tried;
      if (best && cost >= best.cost) continue;
      best = { mix: c.mix, forms: cut.forms, size: SquadPlan.size(c.mix), cost, wins: true, ticks: out.ticks, lost: out.lost, tried, text: "" };
      best.text = `in the battle model ${SquadPlan.words(c.mix, cut.forms, full)} (${cost} energy${cost < c.cost ? `, ${c.cost} at full size` : ""}) win in ${out.ticks} ticks and lose ${out.lost} energy worth of parts`;
    }
    if (best) return { ...best, tried, text: `${best.text}; the cheapest of ${tried} squads played that wins` };
    return { mix: none, forms: full, size: 0, cost: 0, wins: false, ticks: 0, lost: 0, tried, text: `in the battle model no mix of ${least > 1 ? `${least} to` : "up to"} ${most} ${kinds.includes("guard") ? "guards, close fighters, ranged guards and healers" : "ranged guards and healers"} this room can make wins (${tried} played)` };
  }

  // Cuts a winning squad's bodies down while it still wins. For each
  // kind, dearest first, the fewest sets that win are found by halving.
  // Then, for the close fighters, a set is swapped for TOUGH parts in
  // front where the squad still wins that way: hit points at a tenth
  // of the price, which take the first blows.
  static trim(enemies: Raider[], mix: SquadMix, start: SquadForms, habit: Habit, needed: number, capacity: number): { forms: SquadForms; tried: number; out?: { wins: boolean; ticks: number; lost: number } } {
    const forms: SquadForms = { guard: { ...start.guard }, defender: { ...start.defender }, archer: { ...start.archer }, medic: { ...start.medic } };
    let tried = 0;
    let out: { wins: boolean; ticks: number; lost: number } | undefined;
    // A smaller body has to win with room to spare: it is tried against
    // the same group with more hit points and more parts than were seen.
    const up = (n: number): number => Math.ceil(n * Tuning.SQUAD_TRIM_PARTS);
    const sturdy = enemies.map((r) => ({ ...r, attack: up(r.attack), ranged: up(r.ranged), heal: up(r.heal), hits: r.hits === undefined ? undefined : r.hits * Tuning.SQUAD_TRIM_SAFETY }));
    const wins = (kind: SquadKind, form: SquadForm): boolean => {
      if (tried >= Tuning.SQUAD_TRIM_PLAYS) return false;
      const next = { ...forms, [kind]: form };
      if (SquadPlan.damage(mix, next) <= needed) return false;
      tried++;
      const result = SquadPlan.play(sturdy, mix, next, habit);
      if (result.wins) out = result;
      return result.wins;
    };
    const used = SQUAD_KINDS.filter((k) => mix[k] > 0).sort((a, b) => mix[b] * SquadPlan.price(b, forms[b]) - mix[a] * SquadPlan.price(a, forms[a]));
    for (const kind of used) {
      // Fewest sets that win, between 1 and what it has now.
      let low = 1;
      let high = forms[kind].sets;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (wins(kind, { sets: mid, tough: 0 })) high = mid;
        else low = mid + 1;
      }
      forms[kind] = { sets: high, tough: 0 };
    }
    for (const kind of used) {
      if (kind !== "guard" && kind !== "defender") continue;
      const set = SquadPlan.SET[kind];
      if (forms[kind].sets < 2) continue;
      // As many TOUGH as cost less than the set they stand in for.
      const tough = Math.min(Tuning.SQUAD_TOUGH_MAX, Math.floor((set.cost - 1) / SquadPlan.TOUGH_COST));
      const form = SquadPlan.fit(kind, { sets: forms[kind].sets - 1, tough }, capacity);
      if (form.tough > 0 && form.sets === forms[kind].sets - 1 && wins(kind, form)) forms[kind] = form;
    }
    return { forms, tried, out };
  }

  // A squad set by hand, played once so the owner sees what to expect.
  static given(enemies: Raider[], mix: SquadMix, forms: SquadForms, habit: Habit = "chase", full?: SquadForms): SquadChoice {
    const armed = enemies.filter((r) => r.attack + r.ranged + r.heal > 0);
    const out = armed.length > 0 && SquadPlan.size(mix) > 0 ? SquadPlan.play(armed, mix, forms, habit) : { wins: armed.length === 0, ticks: 0, lost: 0 };
    const cost = SquadPlan.cost(mix, forms);
    return {
      mix,
      forms,
      size: SquadPlan.size(mix),
      cost,
      wins: out.wins,
      ticks: out.ticks,
      lost: out.lost,
      tried: 1,
      text: `set by hand: ${SquadPlan.words(mix, forms, full)} (${cost} energy); in the battle model it ${out.wins ? `wins in ${out.ticks} ticks` : "does not win"}`,
    };
  }
}
