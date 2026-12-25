import { Tuning } from "../config/Tuning";
import { Bodies } from "../creeps/Bodies";
import { PowerTuning } from "./PowerTuning";

// What the notes say about a power bank (world/Intel.ts).
export interface BankNote {
  x: number;
  y: number;
  p: number; // power inside
  until: number; // the tick it decays
  h?: number; // hits left at the last look
  s?: number; // free tiles beside it
  by?: string; // another player whose fighters stood beside it
}
export interface BankOffer {
  room: string;
  rooms: number; // distance in rooms
  note: BankNote;
}
// The creeps a room can make for a bank with its spawn energy.
export interface BankCrew {
  attack: number; // ATTACK parts on one attacker
  heal: number; // HEAL parts on one healer
  pairCost: number; // energy for one attacker and its healer
  carry: number; // what one carrier holds
  haulerCost: number;
}
export interface BankVerdict {
  refusal?: string; // why the bank is left alone
  pairs: number; // pairs hitting at once
  lives: number; // pairs made in all, counting replacements
  haulers: number;
  ticks: number; // from the decision until the bank breaks
  cost: number; // energy for every creep
  perPower: number; // energy spent for each power
}

const BANK_HITS = 2000000;
const HIT_BACK = 0.5;
const ATTACK = 30;
const HEAL = 12;
const LIFE = 1500;

// Power banks appear in the highway rooms, hold 500 to 5,000 power behind
// 2,000,000 hits, hit back with half of every blow, and decay after
// 5,000 ticks. This works out what breaking one takes and whether the
// power is worth it. Nothing here touches the game: it only does sums.
export class PowerBankPlan {
  // The crew the room's spawn energy allows, or nothing when it is too
  // small to make a pair that can stand the bank's blows.
  static crew(energyCapacity: number): BankCrew | undefined {
    const attacker = Bodies.build("bankAttacker", energyCapacity);
    const healer = Bodies.build("bankHealer", energyCapacity);
    const hauler = Bodies.build("bankHauler", energyCapacity);
    const attack = attacker.filter((p) => p === "attack").length;
    const heal = healer.filter((p) => p === "heal").length;
    const carry = hauler.filter((p) => p === "carry").length * 50;
    if (attack === 0 || heal === 0 || carry === 0) return undefined;
    if (heal * HEAL < attack * ATTACK * HIT_BACK) return undefined;
    return { attack, heal, pairCost: Bodies.cost(attacker) + Bodies.cost(healer), carry, haulerCost: Bodies.cost(hauler) };
  }

  // Ticks to walk there or back.
  static walk(rooms: number): number {
    return rooms * Tuning.POWER_BANK_TICKS_PER_ROOM + Tuning.POWER_BANK_WALK_MARGIN;
  }

  // What breaking this bank takes, and whether to do it.
  //   rivals: other players' strong rooms near the bank
  //   enemy: a player who has attacked us and owns a room near it
  static judge(offer: BankOffer, crew: BankCrew, now: number, facts: { unsafe?: boolean; nogo?: boolean; league?: boolean; taken?: boolean; rivals?: number; enemy?: string } = {}): BankVerdict {
    const note = offer.note;
    const hits = note.h ?? BANK_HITS;
    const walk = PowerBankPlan.walk(offer.rooms);
    const perTick = crew.attack * ATTACK;
    // One pair's work in its life: what is left after the walk and the
    // wait for its partner.
    const working = LIFE - walk - Tuning.POWER_BANK_PAIR_WAIT;
    const haulers = Math.ceil(note.p / crew.carry);
    const verdict: BankVerdict = { pairs: 0, lives: 0, haulers, ticks: 0, cost: 0, perPower: 0 };
    const refuse = (why: string): BankVerdict => ({ ...verdict, refusal: why });
    if (facts.nogo) return refuse("the room is on the league's no-go list");
    if (facts.taken) return refuse("another of our rooms is already breaking it");
    if (note.by) return refuse(facts.league ? `${note.by}, a league partner, is already working it` : `${note.by} is already working it, and a fight over a bank is not ours to start`);
    if (facts.unsafe) return refuse("armed enemies were seen in that room");
    if (facts.enemy) return refuse(`${facts.enemy}, who has attacked us, owns a room within ${PowerTuning.BANK_ENEMY_RANGE} rooms of it`);
    if (working <= 0) return refuse("it is too far: a pair would have no time left to hit it");
    const left = note.until - now;
    const most = Math.min(Tuning.POWER_BANK_MAX_PAIRS, note.s ?? Tuning.POWER_BANK_MAX_PAIRS);
    if (most < 1) return refuse("no free tile beside it");
    // The fewest pairs at once that still break it before it decays.
    for (let pairs = 1; pairs <= most; pairs++) {
      const ticks = pairs * Tuning.POWER_BANK_PAIR_SPAWN_TICKS + walk + Math.ceil(hits / (pairs * perTick));
      if (ticks + Tuning.POWER_BANK_DECAY_MARGIN > left) continue;
      const lives = Math.max(pairs, Math.ceil(hits / (perTick * working)));
      const cost = lives * crew.pairCost + haulers * crew.haulerCost;
      const perPower = Math.round((cost / Math.max(1, note.p)) * 10) / 10;
      const full: BankVerdict = { pairs, lives, haulers, ticks, cost, perPower };
      // Each strong room of another player nearby makes a wasted trip
      // more likely, so less is paid.
      const rivals = facts.rivals ?? 0;
      const limit = Math.round((Tuning.POWER_BANK_MAX_ENERGY_PER_POWER / (1 + PowerTuning.BANK_RIVAL_PRICE * rivals)) * 10) / 10;
      if (perPower > limit) {
        return { ...full, refusal: `its ${note.p} power would cost ${perPower} energy each in creeps, over the ${limit} worth paying${rivals > 0 ? ` with ${rivals} strong room${rivals === 1 ? "" : "s"} of other players near it` : ""}` };
      }
      return full;
    }
    return refuse(`it decays in ${Math.max(0, left)} ticks, too soon to break it with ${most} pair${most === 1 ? "" : "s"}`);
  }

  // The cheapest power first, then the nearest.
  static best<T extends { offer: BankOffer; verdict: BankVerdict }>(choices: T[]): T | undefined {
    return choices
      .filter((c) => !c.verdict.refusal)
      .sort((a, b) => a.verdict.perPower - b.verdict.perPower || a.offer.rooms - b.offer.rooms || a.offer.room.localeCompare(b.offer.room))[0];
  }

  // How many attackers (and as many healers) should be alive now.
  //   hits: what the bank has left
  //   lives: ticks each living attacker still has at the bank
  static pairsWanted(hits: number, lives: number[], pairs: number, crew: BankCrew): number {
    const perTick = crew.attack * ATTACK;
    // What those alive can still do before they die of age.
    const inHand = lives.reduce((sum, ticks) => sum + Math.max(0, ticks) * perTick, 0);
    // No replacements when the living finish it with a tenth to spare.
    if (inHand * 0.9 >= hits) return 0;
    return pairs;
  }

  // Is it time to send the carriers? They should arrive as it breaks.
  //   perTick: damage dealt each tick now
  static haulersDue(hits: number, perTick: number, rooms: number, haulers: number): boolean {
    if (perTick <= 0) return false;
    const lead = PowerBankPlan.walk(rooms) + haulers * Tuning.POWER_BANK_HAULER_SPAWN_TICKS + Tuning.POWER_BANK_HAULER_MARGIN;
    return hits / perTick <= lead;
  }

  // Should the attackers stop a few blows short and wait for the
  // carriers? Power lies on the ground only briefly once the bank breaks.
  //   perTick: damage all attackers at the bank deal each tick
  //   room: what the carriers standing by can take
  static hold(hits: number, perTick: number, room: number, power: number, decayIn: number, attackerLife: number): boolean {
    if (hits > perTick * 3) return false; // not close yet
    if (room >= power * 0.9) return false; // carriers are here
    if (decayIn <= 30 || attackerLife <= 30) return false; // now or never
    return true;
  }

  // May an attacker strike this tick? Only with its healer in reach and
  // most of its hits, since every blow costs it half as much.
  static strike(hits: number, hitsMax: number, healerRange: number): boolean {
    return healerRange <= 3 && hits >= hitsMax * Tuning.POWER_BANK_ATTACK_HEALTH;
  }
}
