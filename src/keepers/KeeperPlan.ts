import { Tuning } from "../config/Tuning";
import { RemoteEstimate } from "../outposts/RemotePlan";

// The arithmetic of harvesting a Source Keeper room. Plain numbers in,
// plain numbers out; nothing here touches the Game object.
//
// The rules, read from the game's engine (keeper-lairs/tick.js,
// creeps/keepers/pretick.js, _damage.js):
// - A keeper is 17 TOUGH, 13 MOVE, then 10 ATTACK and 10 RANGED_ATTACK
//   in turn: 5,000 hits, never boosted, never healed.
// - It walks from its lair to the source or mineral within 5 tiles and
//   stays beside it. It never chases.
// - Each tick it strikes the weakest creep beside it (30 a live ATTACK
//   part) and shoots the weakest within 3 tiles (10 a live RANGED part).
// - A creep struck hand to hand strikes back with all its ATTACK parts.
//   That works both ways: a fighter with ATTACK parts hurts the keeper
//   twice a tick, once with its own blow and once in answer to the
//   keeper's, and is itself hurt by the keeper's blow and its answer.
// - ATTACK and HEAL exclude each other in one tick; RANGED_ATTACK and
//   HEAL do not.
// - Damage kills body parts from the front, 100 hits each.
// - A lair starts counting when its keeper is first hurt (or missing):
//   300 ticks later a fresh keeper appears on the lair, and the old
//   one, if still alive, is removed.
// - A keeper room's sources hold 4,000. It has no controller, so
//   nothing but roads and containers can be built there.

export type HunterPart = "move" | "attack" | "ranged_attack" | "heal";

export interface Duel {
  wins: boolean; // the keeper dies and the hunter lives
  ticks: number; // ticks of fighting, the approach included
  taken: number; // damage the hunter takes, net of its own healing
  left: number; // the hunter's lowest hits during the fight
  mend: number; // ticks to heal back to full afterwards (Infinity when it cannot)
}

export interface HunterChoice {
  body: HunterPart[]; // one hunter's body
  cost: number; // one hunter's cost
  count: number; // 1, or 2 for a pair of this body that fights side by side
  duel: Duel;
  close: boolean; // fights hand to hand; otherwise it stands off at 3 tiles
}

export interface KeeperRoomVerdict {
  ok: boolean;
  ratio: number; // energy home divided by everything spent, over one miner's life
  net: number; // energy home less everything spent, same life
  income: number;
  cost: number; // crews, upkeep and the hunter's share
  hunting: number; // the hunter's part of that cost
  why?: string; // when it cannot be done at all
}

const PART_COST: Record<HunterPart, number> = { move: 50, attack: 80, ranged_attack: 150, heal: 250 };
const KEEPER_HITS = 5000;
// Parts ahead of the keeper's first weapon: 17 TOUGH and 13 MOVE.
const KEEPER_ARMOUR = 30;

export class KeeperPlan {
  private static chosen = new Map<string, HunterChoice | null>();
  private static leasts = new Map<number, number>();

  static cost(body: HunterPart[]): number {
    return body.reduce((sum, p) => sum + PART_COST[p], 0);
  }

  // A keeper's live ATTACK and RANGED_ATTACK parts once it has lost so
  // many hits. Its weapons come last, ATTACK and RANGED in turn.
  static keeperArms(hits: number): { attack: number; ranged: number } {
    const dead = Math.floor(Math.max(0, KEEPER_HITS - hits) / 100);
    const lost = Math.max(0, dead - KEEPER_ARMOUR);
    return { attack: 10 - Math.min(10, Math.ceil(lost / 2)), ranged: 10 - Math.min(10, Math.floor(lost / 2)) };
  }

  // How many parts of one kind still work in a body that has lost hits.
  static live(body: HunterPart[], hits: number, part: HunterPart): number {
    const dead = Math.floor(Math.max(0, body.length * 100 - hits) / 100);
    return body.slice(dead).filter((p) => p === part).length;
  }

  // One hunter against one keeper, played tick by tick.
  //   close: walk up and fight hand to hand, healing afterwards. If not,
  //   stand 3 tiles off, shoot and heal in the same tick.
  static duel(body: HunterPart[], close: boolean): Duel {
    const full = body.length * 100;
    let hits = full;
    let keeper = KEEPER_HITS;
    let ticks = 0;
    let low = hits;
    const heal = (h: number): number => KeeperPlan.live(body, h, "heal") * HEAL_POWER;
    const lost = (): Duel => ({ wins: false, ticks, taken: full - Math.max(0, hits), left: Math.max(0, low), mend: Infinity });
    // Walking up to a keeper costs a few ticks inside its reach, healing
    // but not yet hitting.
    if (close) {
      for (let i = 0; i < Tuning.KEEPER_APPROACH_TICKS; i++) {
        ticks++;
        hits = Math.min(full, hits - KeeperPlan.keeperArms(keeper).ranged * RANGED_ATTACK_POWER + heal(hits));
        low = Math.min(low, hits);
        if (hits <= 0) return lost();
      }
    }
    while (keeper > 0 && hits > 0 && ticks < Tuning.KEEPER_DUEL_MAX_TICKS) {
      ticks++;
      const arms = KeeperPlan.keeperArms(keeper);
      const attack = KeeperPlan.live(body, hits, "attack") * ATTACK_POWER;
      const ranged = KeeperPlan.live(body, hits, "ranged_attack") * RANGED_ATTACK_POWER;
      let dealt = ranged;
      let got = arms.ranged * RANGED_ATTACK_POWER;
      let healed = 0;
      if (close) {
        const theirs = arms.attack * ATTACK_POWER;
        // Our blow and our answer to its blow; its blow and its answer to ours.
        dealt += attack + (theirs > 0 ? attack : 0);
        got += theirs + (attack > 0 ? theirs : 0);
        // A body with no ATTACK left heals instead of striking.
        if (attack === 0) healed = heal(hits);
      } else healed = heal(hits);
      keeper -= dealt;
      hits = Math.min(full, hits - got + healed);
      low = Math.min(low, hits);
      if (dealt === 0 && healed < got) break;
    }
    if (keeper > 0 || hits <= 0) return lost();
    const rate = heal(hits);
    const mend = hits >= full ? 0 : rate > 0 ? Math.ceil((full - hits) / rate) : Infinity;
    return { wins: true, ticks, taken: full - hits, left: low, mend };
  }

  // The cheapest body that beats a keeper with health to spare and is
  // ready for the next one in time. One MOVE for every other part, so
  // it keeps full speed where there is no road. MOVE parts stand in
  // front and take the first damage, HEAL parts last so it can always
  // mend itself, with one MOVE behind them.
  //   energy: what the spawn may spend
  //   lairs: how many lairs the one hunter has to keep clear
  static hunter(energy: number, lairs = 4): HunterChoice | undefined {
    const key = `${energy}:${lairs}`;
    const known = KeeperPlan.chosen.get(key);
    if (known !== undefined) return known ?? undefined;
    // Each lair makes a keeper every 300 ticks. The hunter has to fight,
    // mend and walk on within its share of that.
    const share = Math.floor(ENERGY_REGEN_TIME / Math.max(1, lairs));
    let best: HunterChoice | undefined;
    for (let attack = 0; attack <= 24; attack++) {
      for (let ranged = 0; ranged + attack <= 24; ranged++) {
        if (attack + ranged === 0) continue;
        for (let heals = 1; heals + ranged + attack <= 25; heals++) {
          const others = attack + ranged + heals;
          const cost = others * PART_COST.move + attack * PART_COST.attack + ranged * PART_COST.ranged_attack + heals * PART_COST.heal;
          if (cost > energy || (best && cost >= best.cost)) continue;
          const body: HunterPart[] = [
            ...Array<HunterPart>(others - 1).fill("move"),
            ...Array<HunterPart>(attack).fill("attack"),
            ...Array<HunterPart>(ranged).fill("ranged_attack"),
            ...Array<HunterPart>(heals).fill("heal"),
            "move",
          ];
          const close = attack > 0;
          const duel = KeeperPlan.duel(body, close);
          if (!duel.wins || duel.left < Tuning.KEEPER_HITS_MARGIN) continue;
          // Its MOVE parts take the first damage and are the last to mend, so
          // it mends where it stands and only then walks on.
          if (duel.ticks + duel.mend + Tuning.KEEPER_WALK_TICKS > share) continue;
          best = { body, cost, count: 1, duel, close };
        }
      }
    }
    // No single creep does it with this spawn: a pair may.
    best ??= KeeperPlan.pair(energy, share);
    KeeperPlan.chosen.set(key, best ?? null);
    return best;
  }

  // Two hunters of one body against one keeper, side by side 3 tiles
  // off. The keeper shoots the weaker of the two, and both heal that
  // one, so a pair stands what neither would alone: at level 6 the
  // spawn cannot make one creep that wins, but two of 5 RANGED_ATTACK
  // and 4 HEAL together deal the keeper 100 a tick and heal 96 of the
  // 100 it deals.
  static pairDuel(body: HunterPart[]): Duel {
    const full = body.length * 100;
    const hits = [full, full];
    let keeper = KEEPER_HITS;
    let ticks = 0;
    let low = full;
    const live = (i: number, part: HunterPart): number => KeeperPlan.live(body, hits[i], part);
    while (keeper > 0 && hits[0] > 0 && hits[1] > 0 && ticks < Tuning.KEEPER_DUEL_MAX_TICKS) {
      ticks++;
      const got = KeeperPlan.keeperArms(keeper).ranged * RANGED_ATTACK_POWER;
      const dealt = (live(0, "ranged_attack") + live(1, "ranged_attack")) * RANGED_ATTACK_POWER;
      const healed = (live(0, "heal") + live(1, "heal")) * HEAL_POWER;
      // The keeper shoots the weaker one; both heal whoever is hurt more.
      const weak = hits[1] < hits[0] ? 1 : 0;
      keeper -= dealt;
      hits[weak] = Math.min(full, hits[weak] - got + healed);
      low = Math.min(low, hits[0], hits[1]);
      if (dealt === 0 && healed < got) break;
    }
    const missing = 2 * full - hits[0] - hits[1];
    if (keeper > 0 || hits[0] <= 0 || hits[1] <= 0) return { wins: false, ticks, taken: missing, left: Math.max(0, low), mend: Infinity };
    const rate = (live(0, "heal") + live(1, "heal")) * HEAL_POWER;
    return { wins: true, ticks, taken: missing, left: low, mend: missing <= 0 ? 0 : rate > 0 ? Math.ceil(missing / rate) : Infinity };
  }

  // The cheapest body of which two keep the lairs clear together.
  //   share: ticks they have for each keeper
  private static pair(energy: number, share: number): HunterChoice | undefined {
    let best: HunterChoice | undefined;
    for (let ranged = 1; ranged <= 23; ranged++) {
      for (let heals = 1; heals + ranged <= 24; heals++) {
        const others = ranged + heals;
        const cost = others * PART_COST.move + ranged * PART_COST.ranged_attack + heals * PART_COST.heal;
        if (cost > energy || (best && cost >= best.cost)) continue;
        const body: HunterPart[] = [
          ...Array<HunterPart>(others - 1).fill("move"),
          ...Array<HunterPart>(ranged).fill("ranged_attack"),
          ...Array<HunterPart>(heals).fill("heal"),
          "move",
        ];
        const duel = KeeperPlan.pairDuel(body);
        // Each of the two keeps a margin in proportion to its size.
        if (!duel.wins || duel.left < Math.min(Tuning.KEEPER_HITS_MARGIN, body.length * 100 * Tuning.KEEPER_PAIR_MARGIN)) continue;
        if (duel.ticks + duel.mend + Tuning.KEEPER_WALK_TICKS > share) continue;
        best = { body, cost, count: 2, duel, close: false };
      }
    }
    return best;
  }

  // The least spawn energy with which hunters for so many lairs can be
  // made at all: one creep's cost, of the single hunter or of a pair.
  static least(lairs: number): number {
    let known = KeeperPlan.leasts.get(lairs);
    if (known === undefined) {
      const share = Math.floor(ENERGY_REGEN_TIME / Math.max(1, lairs));
      known = Math.min(KeeperPlan.hunter(Infinity, lairs)?.cost ?? Infinity, KeeperPlan.pair(Infinity, share)?.cost ?? Infinity);
      KeeperPlan.leasts.set(lairs, known);
    }
    return known;
  }

  // The miner for a keeper source: it has to dig 4,000 in the part of
  // each 300 ticks it is not standing clear of the keeper, with one
  // CARRY for its container and a MOVE for every two other parts.
  //   away: ticks of each refill it spends standing clear
  static miner(energy: number, away: number): BodyPartConstant[] {
    const need = Math.ceil(SOURCE_ENERGY_KEEPER_CAPACITY / HARVEST_POWER / Math.max(1, ENERGY_REGEN_TIME - away));
    for (let works = Math.min(need + 1, 16); works >= 3; works--) {
      const moves = Math.ceil((works + 1) / 2);
      if (works * 100 + 50 + moves * 50 <= energy) {
        return [...Array<BodyPartConstant>(works).fill("work"), "carry", ...Array<BodyPartConstant>(moves).fill("move")];
      }
    }
    return [];
  }

  // What a keeper source yields each refill with a miner that stands
  // clear for part of it: the lesser of what it holds and what the miner
  // can dig in the ticks it has.
  static yield(miner: BodyPartConstant[], away: number): number {
    const works = miner.filter((p) => p === "work").length;
    return Math.min(SOURCE_ENERGY_KEEPER_CAPACITY, works * HARVEST_POWER * Math.max(0, ENERGY_REGEN_TIME - away));
  }

  // Ticks of each refill a miner is kept from its source: the fight,
  // and the walk clear and back.
  static away(duel: Duel): number {
    return duel.ticks + 2 * Tuning.KEEPER_STEP_AWAY_TICKS;
  }

  // Whether a keeper room pays: its sources' crews by the same sum as
  // any remote source, plus the hunter that keeps the lairs clear.
  //   sources: the estimate of each source that would be worked there
  //   hunter: the hunter's cost
  //   walk: ticks the hunter needs from its spawn to the room
  //   parts: the hunter's size, for the time it takes to make
  //   uptime: the share of time the crews are not kept home by Invaders
  static room(sources: RemoteEstimate[], hunter: { cost: number; parts: number } | undefined, walk: number, uptime: number = Tuning.KEEPER_RAID_UPTIME): KeeperRoomVerdict {
    const none = { ok: false, ratio: 0, net: 0, income: 0, cost: 0, hunting: 0 };
    if (!hunter) return { ...none, why: "the spawn cannot make a creep that beats a keeper yet" };
    if (sources.length === 0) return { ...none, why: "no source there would be worked" };
    // One hunter has to be there the whole time: the next is made and
    // walks over while the last still lives, so each serves its life
    // less that overlap.
    const serving = CREEP_LIFE_TIME - walk - hunter.parts * CREEP_SPAWN_TIME - Tuning.KEEPER_HUNTER_LEAD_EXTRA;
    if (serving <= 0) return { ...none, why: "too far for a hunter to arrive with any life left" };
    const hunting = (hunter.cost * CREEP_LIFE_TIME) / serving;
    // Invaders come to a room after about 100,000 energy is dug there,
    // in a keeper room in strong groups, and the crews go home until
    // they are gone. That time earns nothing.
    const income = sources.reduce((sum, s) => sum + s.income, 0) * uptime;
    const cost = sources.reduce((sum, s) => sum + s.cost, 0) + hunting;
    const ratio = income / cost;
    return { ok: ratio >= Tuning.REMOTE_MIN_RETURN, ratio, net: income - cost, income, cost, hunting };
  }

  // The share of time keeper room crews were not kept home by Invaders,
  // from what was counted. Until enough ticks are counted the guess
  // stands; after that the count, kept within sensible bounds.
  //   worked: ticks a keeper room was worked or would have been
  //   raided: those of them it was unsafe
  static uptime(worked: number, raided: number): number {
    if (worked < Tuning.KEEPER_RAID_MEASURE_TICKS) return Tuning.KEEPER_RAID_UPTIME;
    return Math.max(Tuning.KEEPER_RAID_UPTIME_MIN, Math.min(Tuning.KEEPER_RAID_UPTIME_MAX, 1 - raided / worked));
  }

  // Whether a hunter can clear a group of Invader creeps by itself. In
  // a keeper room they come two to five at a time, small ones, half of
  // them boosted: a shooter does 30 a tick (120 boosted) and a healer
  // mends 60 (240 boosted). The hunter has to out-shoot their healing,
  // and what they do to it beyond its own healing has to leave it its
  // margin when the last one falls.
  //   group: their working parts, boosted ones counted at their worth
  //   hits: the hunter's health now
  static repels(body: BodyPartConstant[], group: { attack: number; ranged: number; heal: number; hits: number }, hits: number = body.length * 100): boolean {
    const count = (type: BodyPartConstant): number => body.filter((p) => p === type).length;
    const close = count("attack") > 0;
    const net = count("attack") * ATTACK_POWER + count("ranged_attack") * RANGED_ATTACK_POWER - group.heal * HEAL_POWER;
    if (net <= 0) return false;
    const ticks = group.hits / net + Tuning.KEEPER_RAID_APPROACH_TICKS;
    // A hunter that strikes cannot heal in the same tick.
    const taken = group.attack * ATTACK_POWER + group.ranged * RANGED_ATTACK_POWER - (close ? 0 : count("heal") * HEAL_POWER);
    return taken <= 0 || taken * ticks <= hits - Tuning.KEEPER_HITS_MARGIN;
  }

  // How many hunters of one body it takes to clear an Invader group
  // too strong for one, or 0 when even the most allowed would not do.
  // Counted cautiously: together they have to out-shoot the group's
  // healing, and any one of them has to stand the whole group shooting
  // at it alone, with only its own healing, until the last one falls.
  static sortie(body: BodyPartConstant[], group: { attack: number; ranged: number; heal: number; hits: number }, most: number = Tuning.KEEPER_SORTIE_MAX): number {
    const count = (type: BodyPartConstant): number => body.filter((p) => p === type).length;
    const damage = count("attack") * ATTACK_POWER + count("ranged_attack") * RANGED_ATTACK_POWER;
    const taken = group.attack * ATTACK_POWER + group.ranged * RANGED_ATTACK_POWER - (count("attack") > 0 ? 0 : count("heal") * HEAL_POWER);
    for (let hunters = 1; hunters <= most; hunters++) {
      const net = hunters * damage - group.heal * HEAL_POWER;
      if (net <= 0) continue;
      const ticks = group.hits / net + Tuning.KEEPER_RAID_APPROACH_TICKS;
      if (taken <= 0 || taken * ticks <= body.length * 100 - Tuning.KEEPER_HITS_MARGIN) return hunters;
    }
    return 0;
  }

  // Which lair the hunter goes to next: one whose keeper is alive, the
  // nearest first; otherwise the one whose keeper comes soonest, to be
  // waiting when it appears.
  static next<T extends { id: string; keeper: boolean; ticksToSpawn?: number; range: number }>(lairs: T[]): T | undefined {
    const alive = lairs.filter((l) => l.keeper).sort((a, b) => a.range - b.range || a.id.localeCompare(b.id));
    if (alive.length > 0) return alive[0];
    return [...lairs].sort((a, b) => (a.ticksToSpawn ?? 0) - (b.ticksToSpawn ?? 0) || a.range - b.range || a.id.localeCompare(b.id))[0];
  }

  // Whether a miner or hauler has to keep clear of a source or mineral.
  //   keeper: a keeper stands within reach of it
  //   ticksToSpawn: the lair's count (nothing while its keeper lives unhurt)
  //   pace: the worker's ticks per tile
  // A keeper appears on the lair and walks up to 5 tiles, shooting at 3,
  // so the worker leaves early enough to be out of reach on foot.
  static clear(keeper: boolean, ticksToSpawn: number | undefined, pace = 1): boolean {
    if (keeper) return true;
    if (ticksToSpawn === undefined) return false;
    return ticksToSpawn <= Tuning.KEEPER_CLEAR_RANGE * pace + Tuning.KEEPER_CLEAR_MARGIN_TICKS;
  }

  // Whether a hunter still counts for the next fight: enough hits to
  // win it with the margin kept. A hurt hunter mends first.
  static fit(body: HunterPart[], hits: number, close: boolean): boolean {
    const full = body.length * 100;
    if (hits >= full) return true;
    const duel = KeeperPlan.duel(body, close);
    return duel.wins && duel.left - (full - hits) >= Tuning.KEEPER_HITS_MARGIN;
  }
}
