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
  boost?: SquadBoosts; // compounds its parts are boosted with at the labs
  order?: "split"; // half the weapons in front of the MOVE parts, half behind
  heal?: number; // HEAL parts of its own at the back, each with a MOVE
}

// A compound the home room can spare for one kind of part: which, its
// tier (1 to 3: the part does 2, 3 or 4 times its work; boosted TOUGH
// lets 0.7, 0.5 or 0.3 of the damage through), and how much there is.
export interface SquadBoost {
  compound: string;
  tier: number;
  have: number;
}
export type BoostedPart = "attack" | "ranged_attack" | "heal" | "tough";
export type SquadBoosts = Partial<Record<BoostedPart, SquadBoost>>;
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

  // The parts of each kind that a boost can go on.
  static readonly BOOSTED: Record<SquadKind, BoostedPart[]> = { guard: ["attack", "ranged_attack", "tough"], defender: ["attack", "tough"], archer: ["ranged_attack", "tough"], medic: ["heal", "tough"] };
  static readonly TOUGH_SHARE = [1, 0.7, 0.5, 0.3];
  // A HEAL part of a fighter's own with the MOVE that carries it, and
  // the most of them the chooser gives one creep.
  static readonly HEAL_COST = 300;
  static readonly HEAL_MAX = 3;

  // The largest body of each kind the room can make, boosted with what
  // the room can spare when `boosts` is given.
  static full(capacity: number, boosts?: SquadBoosts): SquadForms {
    const form = (kind: SquadKind): SquadForm => {
      const plain: SquadForm = { sets: Math.min(SquadPlan.SET[kind].most, Math.floor(capacity / SquadPlan.SET[kind].cost)), tough: 0 };
      if (!boosts) return plain;
      const mine: SquadBoosts = {};
      for (const part of SquadPlan.BOOSTED[kind]) if (boosts[part]) mine[part] = boosts[part];
      return Object.keys(mine).length > 0 ? { ...plain, boost: mine } : plain;
    };
    return { guard: form("guard"), defender: form("defender"), archer: form("archer"), medic: form("medic") };
  }

  // A form cut to what the room can make and a creep can carry.
  static fit(kind: SquadKind, form: SquadForm, capacity: number): SquadForm {
    const set = SquadPlan.SET[kind];
    // HEAL parts of its own come first out of the room's capacity and
    // the 50 parts, then the sets, then TOUGH.
    const size = (n: number): number => Bodies.build(kind, n * set.cost).length;
    const heal = kind === "medic" ? 0 : Math.max(0, Math.min(Math.floor(form.heal ?? 0), SquadPlan.HEAL_MAX, Math.floor((capacity - set.cost) / SquadPlan.HEAL_COST), Math.floor((MAX_CREEP_SIZE - size(1)) / 2)));
    let sets = Math.max(1, Math.min(set.most, Math.floor(form.sets), Math.floor((capacity - heal * SquadPlan.HEAL_COST) / set.cost)));
    while (sets > 1 && size(sets) + 2 * heal > MAX_CREEP_SIZE) sets--;
    const parts = size(sets) + 2 * heal;
    const tough = Math.max(0, Math.min(Math.floor(form.tough), Math.floor((MAX_CREEP_SIZE - parts) / 2), Math.floor((capacity - sets * set.cost - heal * SquadPlan.HEAL_COST) / SquadPlan.TOUGH_COST)));
    return { sets, tough, ...(form.boost ? { boost: form.boost } : {}), ...(form.order ? { order: form.order } : {}), ...(heal > 0 ? { heal } : {}) };
  }

  // What one creep of the kind costs the spawn in that form.
  static price(kind: SquadKind, form: SquadForm): number {
    return form.sets * SquadPlan.SET[kind].cost + form.tough * SquadPlan.TOUGH_COST + (form.heal ?? 0) * SquadPlan.HEAL_COST;
  }

  // The compounds one creep of the kind takes at the labs: 30 a part.
  static compounds(kind: SquadKind, form: SquadForm): { [compound: string]: number } {
    const need: { [compound: string]: number } = {};
    if (!form.boost) return need;
    const body = SquadPlan.body(kind, form);
    for (const part of SquadPlan.BOOSTED[kind]) {
      const boost = form.boost[part];
      const parts = body.filter((p) => p === part).length;
      if (boost && parts > 0) need[boost.compound] = parts * LAB_BOOST_MINERAL;
    }
    return need;
  }

  // All the compounds a squad takes.
  static compoundsOf(mix: SquadMix, forms: SquadForms): { [compound: string]: number } {
    const need: { [compound: string]: number } = {};
    for (const kind of SQUAD_KINDS) {
      if (mix[kind] === 0) continue;
      for (const [compound, amount] of Object.entries(SquadPlan.compounds(kind, forms[kind]))) need[compound] = (need[compound] ?? 0) + amount * mix[kind];
    }
    return need;
  }

  // Does the room hold what the squad's boosts take?
  static stocked(mix: SquadMix, forms: SquadForms): boolean {
    const need = SquadPlan.compoundsOf(mix, forms);
    for (const kind of SQUAD_KINDS) {
      for (const boost of Object.values(forms[kind].boost ?? {})) if ((need[boost.compound] ?? 0) > boost.have) return false;
    }
    return true;
  }

  // What one creep is worth in energy: its body, and its compounds at
  // what they are reckoned to be worth, with the labs' energy.
  static worth(kind: SquadKind, form: SquadForm): number {
    let sum = SquadPlan.price(kind, form);
    if (!form.boost) return sum;
    const need = SquadPlan.compounds(kind, form);
    for (const boost of Object.values(form.boost)) {
      const amount = need[boost.compound] ?? 0;
      sum += amount * Tuning.SQUAD_BOOST_WORTH[boost.tier - 1] + (amount / LAB_BOOST_MINERAL) * LAB_BOOST_ENERGY;
    }
    return Math.round(sum);
  }

  static body(kind: SquadKind, form: SquadForm): BodyPartConstant[] {
    return Bodies.build(kind, SquadPlan.price(kind, form), form.tough, form.order, form.heal);
  }

  static cost(mix: SquadMix, forms: SquadForms): number {
    return SQUAD_KINDS.reduce((sum, kind) => sum + mix[kind] * SquadPlan.worth(kind, forms[kind]), 0);
  }

  // The battle model's unit for one creep of a kind.
  static unit(kind: SquadKind, form: SquadForm, id: string, x: number, y: number): Unit {
    const body = DefencePlan.body(SquadPlan.body(kind, form));
    const b = form.boost;
    const unit: Unit = { id, side: 0, x, y, body, hits: body.length * 100 };
    if (b) {
      unit.boost = {};
      if (b.attack) unit.boost.attack = b.attack.tier + 1;
      if (b.ranged_attack) unit.boost.ranged = b.ranged_attack.tier + 1;
      if (b.heal) unit.boost.heal = b.heal.tier + 1;
      if (b.tough && form.tough > 0) unit.tough = SquadPlan.TOUGH_SHARE[b.tough.tier];
    }
    return unit;
  }

  // What the mix is, in words. With forms, the bodies are named too
  // where they are not the largest the room makes.
  static words(mix: SquadMix, forms?: SquadForms, full?: SquadForms): string {
    const names: Record<SquadKind, [string, string]> = { guard: ["guard", "guards"], defender: ["close fighter", "close fighters"], archer: ["ranged guard", "ranged guards"], medic: ["healer", "healers"] };
    const said = SQUAD_KINDS.filter((k) => mix[k] > 0).map((k) => {
      const f = forms?.[k];
      const small = f && full && f.sets < full[k].sets;
      const lab = f?.boost ? Object.keys(SquadPlan.compounds(k, f)) : [];
      const notes = [...(f && (small || f.tough > 0) ? [`${f.sets} ${f.sets === 1 ? "set" : "sets"}`] : []), ...(f && f.tough > 0 ? [`${f.tough} TOUGH`] : []), ...(lab.length > 0 ? [`boosted with ${lab.join(" and ")}`] : []), ...(f?.heal ? [`${f.heal} HEAL of its own`] : []), ...(f?.order === "split" ? ["weapons on both sides of MOVE"] : [])];
      const body = notes.length > 0 ? ` (${notes.join(", ")})` : "";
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
      for (let n = 0; n < mix[kind]; n++, i++) {
        units.push(SquadPlan.unit(kind, forms[kind], `${kind}${n}`, spots[i % spots.length], row - (kind === "guard" || kind === "defender" ? 0 : kind === "archer" ? 1 : 2) - 3 * Math.floor(i / spots.length)));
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

  static play(enemies: Raider[], mix: SquadMix, forms: SquadForms, habit: Habit): { wins: boolean; ticks: number; lost: number; hurt: number } {
    const once = (h: Habit): { wins: boolean; ticks: number; lost: number; hurt: number } => {
      const out = BattleSim.run(SquadPlan.battle(enemies, mix, forms), [Playbooks.enemy("chase", 0), Playbooks.enemy(h, 0)], Tuning.SQUAD_FIGHT_TICKS);
      return { wins: out.winner === 0, ticks: out.ticks, lost: out.lost[0], hurt: out.hurt?.[0] ?? 0 };
    };
    const first = once(habit);
    // RULE: a creep that only shoots can back off from a close fighter
    // whose MOVE parts are going, and keep shooting. So against a group
    // with such a creep a win only counts when it is also won against
    // an enemy that does that. (Seen live: a guard of 8 ATTACK killed
    // the close fighter of two boosted Invaders, was down to 5 of 11
    // MOVE, and the other one shot it dead from three tiles away with
    // its ATTACK parts unused. The model had it winning.)
    // Only squads that lean on close fighters: one of ranged guards and
    // healers has nothing a shooter can step away from.
    // A guard carries ATTACK as well and is stepped away from just the
    // same. (Seen live: a guard of 6 ATTACK and 2 RANGED_ATTACK.)
    if (!first.wins || habit === "dodge" || mix.defender + mix.guard === 0 || !enemies.some((r) => r.ranged > 0 && r.attack === 0)) return first;
    const second = once("dodge");
    // A shooter that only gets away costs nothing; one that kills does.
    if (!second.wins && second.lost > first.lost) return second;
    return { wins: true, ticks: Math.max(first.ticks, second.ticks), lost: Math.max(first.lost, second.lost), hurt: Math.max(first.hurt, second.hurt) };
  }

  // Every mix up to `most` creeps that this room can make, each kind
  // at its largest, cheapest first.
  static candidates(capacity: number, most: number, kinds: SquadKind[] = SQUAD_KINDS, least = 1, boosts?: SquadBoosts): Array<{ mix: SquadMix; cost: number }> {
    const full = SquadPlan.full(capacity, boosts);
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
      const b = forms[kind].boost;
      return sum + mix[kind] * (body.filter((p) => p === "attack").length * ATTACK_POWER * ((b?.attack?.tier ?? 0) + 1) + body.filter((p) => p === "ranged_attack").length * RANGED_ATTACK_POWER * ((b?.ranged_attack?.tier ?? 0) + 1));
    }, 0);
  }

  // The cheapest squad that wins, or the reason there is none.
  // `kinds` narrows what the squad may be made of. First the cheapest
  // mix with every kind at its largest; then its bodies are cut down
  // while the squad still wins (trim).
  // With `boosts` (what the room's labs can spare) the same search is
  // made once more with boosted bodies, and the cheaper winner goes,
  // the compounds counted at what they are reckoned to be worth.
  static choose(enemies: Raider[], capacity: number, most: number = Tuning.GUARD_SQUAD_MAX, habit: Habit = "chase", kinds: SquadKind[] = SQUAD_KINDS, least = 1, boosts?: SquadBoosts): SquadChoice {
    const plain = SquadPlan.search(enemies, capacity, most, habit, kinds, least);
    if (!boosts || Object.keys(boosts).length === 0 || plain.size === 0 && plain.wins) return plain;
    const strong = SquadPlan.search(enemies, capacity, most, habit, kinds, least, boosts);
    return strong.wins && (!plain.wins || strong.cost < plain.cost) ? strong : plain;
  }

  private static search(enemies: Raider[], capacity: number, most: number, habit: Habit, kinds: SquadKind[], least: number, boosts?: SquadBoosts): SquadChoice {
    const none = SquadPlan.none();
    const full = SquadPlan.full(capacity, boosts);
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
    for (const c of SquadPlan.candidates(capacity, most, kinds, least, boosts)) {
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
      // The labs must hold what the squad's boosts take, once cut down.
      if (boosts && !SquadPlan.stocked(c.mix, cut.forms)) continue;
      const out = cut.out ?? first;
      const cost = SquadPlan.cost(c.mix, cut.forms);
      tried += cut.tried;
      if (best) more += cut.tried;
      if (best && cost >= best.cost) continue;
      best = { mix: c.mix, forms: cut.forms, size: SquadPlan.size(c.mix), cost, wins: true, ticks: out.ticks, lost: out.lost, tried, text: "" };
      best.text = `in the battle model ${SquadPlan.words(c.mix, cut.forms, full)} (${cost} energy${cost < c.cost ? `, ${c.cost} at full size` : ""}) win in ${out.ticks} ticks and lose ${out.lost} energy worth of parts`;
    }
    if (best) {
      // The same squad with HEAL parts of the fighters' own, where
      // that lets smaller bodies win for less.
      const mended = SquadPlan.mend(armed, best.mix, best.forms, habit, needed, capacity);
      tried += mended.tried;
      if (mended.forms && mended.out) {
        const before = best.cost;
        best.forms = mended.forms;
        best.cost = SquadPlan.cost(best.mix, mended.forms);
        best.ticks = mended.out.ticks;
        best.lost = mended.out.lost;
        best.text = `in the battle model ${SquadPlan.words(best.mix, best.forms, full)} (${best.cost} energy; ${before} without HEAL of their own, which would cost ${mended.saved} more in the end, in creeps lost and parts left broken) win in ${best.ticks} ticks and lose ${best.lost} energy worth of parts`;
      }
      const ordered = SquadPlan.order(armed, best.mix, best.forms, habit);
      tried += ordered.tried;
      if (ordered.changed) {
        best.forms = ordered.forms;
        best.text = best.text.replace(SquadPlan.words(best.mix, ordered.before, full), SquadPlan.words(best.mix, ordered.forms, full));
      }
      return { ...best, tried, text: `${best.text}; the cheapest of ${tried} squads played that wins` };
    }
    return { mix: none, forms: full, size: 0, cost: 0, wins: false, ticks: 0, lost: 0, tried, text: `in the battle model no mix of ${least > 1 ? `${least} to` : "up to"} ${most} ${kinds.includes("guard") ? "guards, close fighters, ranged guards and healers" : "ranged guards and healers"} this room can make wins (${tried} played)` };
  }

  // HEAL parts of their own for the squad's close fighters and guards,
  // where no healer goes with them. A creep out of reach of its enemy
  // does no damage; healing costs it nothing then (in reach the game
  // lets it strike or heal, not both), and what it mends are the MOVE
  // parts that bring it back into the fight. After the fight it mends
  // the rest, where a creep without healing stays as broken as the
  // fight left it. So a squad is weighed by what it costs to make plus
  // what the fight uses up: the creeps that die, and, with no HEAL in
  // the squad, the parts its survivors are short of. One and two HEAL
  // parts are tried, at the size chosen and cut down again; taken
  // where that sum is lower and the squad still beats the harder group.
  static mend(enemies: Raider[], mix: SquadMix, forms: SquadForms, habit: Habit, needed: number, capacity: number): { forms?: SquadForms; out?: { wins: boolean; ticks: number; lost: number }; tried: number; saved: number } {
    const kinds = (["defender", "guard"] as SquadKind[]).filter((k) => mix[k] > 0);
    // A healer already there, or nothing that hurts them: nothing to gain.
    if (mix.medic > 0 || kinds.length === 0 || !enemies.some((r) => r.attack + r.ranged > 0)) return { tried: 0, saved: 0 };
    const hard = SquadPlan.sturdy(enemies);
    const plain = SquadPlan.play(hard, mix, forms, habit);
    let tried = 1;
    const sum = (f: SquadForms, out: { lost: number; hurt: number }, heals: boolean): number => SquadPlan.cost(mix, f) + out.lost + (heals ? 0 : out.hurt);
    const before = sum(forms, plain, false);
    if (plain.lost + plain.hurt === 0) return { tried, saved: 0 };
    let best: { forms: SquadForms; out: { wins: boolean; ticks: number; lost: number }; sum: number } | undefined;
    for (let heal = 1; heal <= Tuning.SQUAD_MEND_HEAL_MAX; heal++) {
      const start: SquadForms = { ...forms };
      for (const kind of kinds) start[kind] = SquadPlan.fit(kind, { ...forms[kind], heal }, capacity);
      if (kinds.every((k) => (start[k].heal ?? 0) < heal)) break;
      const cut = SquadPlan.trim(enemies, mix, start, habit, needed, capacity, Tuning.SQUAD_MEND_PLAYS);
      tried += cut.tried;
      for (const f of cut.tried > 0 ? [start, cut.forms] : [start]) {
        tried++;
        const out = SquadPlan.play(hard, mix, f, habit);
        const total = sum(f, out, true);
        if (out.wins && total < (best?.sum ?? before)) best = { forms: f, out, sum: total };
      }
    }
    return { forms: best?.forms, out: best?.out, tried, saved: best ? before - best.sum : 0 };
  }

  // The same group with more hit points and more parts than were seen:
  // what a squad is tried against once it is no longer at full size.
  static sturdy(enemies: Raider[]): Raider[] {
    const up = (n: number): number => Math.ceil(n * Tuning.SQUAD_TRIM_PARTS);
    return enemies.map((r) => ({ ...r, attack: up(r.attack), ranged: up(r.ranged), heal: up(r.heal), hits: r.hits === undefined ? undefined : r.hits * Tuning.SQUAD_TRIM_SAFETY }));
  }

  // The part order of the squad's close fighters and guards. The usual
  // order (MOVE in front) keeps the weapons longest, but a creep that
  // has lost its MOVE parts can be left standing out of reach; with
  // nobody to heal the MOVE back, weapons on both sides of the MOVE
  // parts can do better. Which is so here is played: both orders
  // against the harder group, once with the enemy acting as expected
  // and once stepping away from whoever is slowed. The split order
  // goes only where it does better over the two and still wins the
  // expected fight.
  static order(enemies: Raider[], mix: SquadMix, forms: SquadForms, habit: Habit): { forms: SquadForms; before: SquadForms; changed: boolean; tried: number } {
    const kinds = (["defender", "guard"] as SquadKind[]).filter((k) => mix[k] > 0 && SquadPlan.body(k, forms[k]).length >= 4);
    if (kinds.length === 0) return { forms, before: forms, changed: false, tried: 0 };
    const split: SquadForms = { ...forms };
    for (const kind of kinds) split[kind] = { ...forms[kind], order: "split" };
    const hard = SquadPlan.sturdy(enemies);
    const habits: Habit[] = habit === "dodge" ? ["dodge"] : [habit, "dodge"];
    const score = (f: SquadForms): { sum: number; first: boolean } => {
      let sum = 0;
      let first = false;
      habits.forEach((h, i) => {
        const out = BattleSim.run(SquadPlan.battle(hard, mix, f), [Playbooks.enemy("chase", 0), Playbooks.enemy(h, 0)], Tuning.SQUAD_FIGHT_TICKS);
        if (i === 0) first = out.winner === 0;
        sum += (out.winner === 0 ? 100000 : out.winner === 1 ? -100000 : 0) + out.lost[1] - out.lost[0];
      });
      return { sum, first };
    };
    const usual = score(forms);
    const other = score(split);
    // Not for a hair's breadth: by a twentieth of the squad's price.
    const changed = other.sum > usual.sum + SquadPlan.cost(mix, forms) / 20 && (other.first || !usual.first);
    return { forms: changed ? split : forms, before: forms, changed, tried: habits.length * 2 };
  }

  // Cuts a winning squad's bodies down while it still wins. For each
  // kind, dearest first, the fewest sets that win are found by halving.
  // Then, for the close fighters, a set is swapped for TOUGH parts in
  // front where the squad still wins that way: hit points at a tenth
  // of the price, which take the first blows.
  static trim(enemies: Raider[], mix: SquadMix, start: SquadForms, habit: Habit, needed: number, capacity: number, plays: number = Tuning.SQUAD_TRIM_PLAYS): { forms: SquadForms; tried: number; out?: { wins: boolean; ticks: number; lost: number } } {
    const forms: SquadForms = { guard: { ...start.guard }, defender: { ...start.defender }, archer: { ...start.archer }, medic: { ...start.medic } };
    let tried = 0;
    let out: { wins: boolean; ticks: number; lost: number } | undefined;
    // A smaller body has to win with room to spare: it is tried against
    // the same group with more hit points and more parts than were seen.
    const sturdy = SquadPlan.sturdy(enemies);
    const wins = (kind: SquadKind, form: SquadForm): boolean => {
      if (tried >= plays) return false;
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
        if (wins(kind, { ...forms[kind], sets: mid, tough: 0 })) high = mid;
        else low = mid + 1;
      }
      forms[kind] = { ...forms[kind], sets: high, tough: 0 };
    }
    for (const kind of used) {
      if (kind !== "guard" && kind !== "defender") continue;
      const set = SquadPlan.SET[kind];
      if (forms[kind].sets < 2) continue;
      // As many TOUGH as cost less than the set they stand in for.
      const tough = Math.min(Tuning.SQUAD_TOUGH_MAX, Math.floor((set.cost - 1) / SquadPlan.TOUGH_COST));
      const form = SquadPlan.fit(kind, { ...forms[kind], sets: forms[kind].sets - 1, tough }, capacity);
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
