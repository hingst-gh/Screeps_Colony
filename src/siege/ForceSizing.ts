import { Tuning } from "../config/Tuning";
import { Arsenal } from "./Arsenal";

// How big a squad must be to stand at one wall tile and break it, and
// whether it can be done at all (docs/guide/siege-plan.md, section 4).
// Everything is worked out for the tile where the front creep stands.
export interface SizingInput {
  arsenal: Arsenal;
  damage: number; // raw damage a tick on the front tile, every tower and defender on one creep
  healerDamage: number; // the same on the tiles the healers stand on
  hits: number; // strength of the wall to break
  repair: number; // hits a tick the defender puts back
  frontSlots: number; // free tiles next to the wall (three wreckers at most)
  healSlots: number; // free tiles next to a front creep where a healer can stand
  workingTicks?: number; // life left on arrival, after travel
  spawns?: number; // the defender's spawns: one ranged fighter for each
  defenders?: number; // its creeps that can fight, as seen: one ranged fighter for every two
  sortie?: number; // hits of its two strongest melee creeps: shot down within SIEGE_SORTIE_TICKS when they come out at the healers
}

export interface Sizing {
  ok: boolean;
  reasons: string[]; // why not, in plain words
  wreckers: number;
  healers: number;
  ranged: number;
  taken: number; // hits a tick the front creep loses
  healing: number; // healing a tick that reaches it
  wrecking: number; // wall damage a tick, after repair
  ticks: number; // to break the wall
  waves: number;
  energy: number; // bodies of one wave, the two standby creeps included
  compounds: { tough: number; work: number; heal: number; ranged: number; move: number };
  labEnergy: number;
}

export class ForceSizing {
  // Healing a tick on one creep from `n` healers, of which no more than
  // `slots` stand next to it; the others reach it at a third.
  static healing(n: number, slots: number, each: number): number {
    const near = Math.max(0, Math.min(n, slots));
    return near * each + (Math.max(0, n) - near) * (each / 3);
  }

  static size(input: SizingInput): Sizing {
    const a = input.arsenal;
    const tier = a.tier;
    const reasons: string[] = [];
    const working = input.workingTicks ?? Tuning.SIEGE_WORKING_TICKS;
    const each = Arsenal.healing(a.healer, tier);

    const wreckers = Math.max(0, Math.min(3, input.frontSlots));
    if (wreckers === 0) reasons.push("no free tile next to the wall");
    if (a.wrecker.work === 0) reasons.push("spawn energy is too low for a wrecker");
    if (a.healer.heal === 0) reasons.push("spawn energy is too low for a healer");

    const taken = Arsenal.taken(input.damage, a.wrecker, tier);
    const takenHealer = Arsenal.taken(input.healerDamage, a.healer, tier);

    // Margin 3: a front creep lives through ticks with no healing.
    if (Arsenal.hits(a.wrecker) <= taken * Tuning.SIEGE_UNHEALED_TICKS && taken > 0)
      reasons.push(`a wrecker of ${Arsenal.hits(a.wrecker)} hits does not live through ${Tuning.SIEGE_UNHEALED_TICKS} unhealed ticks of ${Math.round(taken)} damage`);
    if (Arsenal.hits(a.healer) <= takenHealer * Tuning.SIEGE_UNHEALED_TICKS && takenHealer > 0)
      reasons.push(`a healer of ${Arsenal.hits(a.healer)} hits does not live through ${Tuning.SIEGE_UNHEALED_TICKS} unhealed ticks of ${Math.round(takenHealer)} damage`);

    // Margins 1 and 2: enough healing with room to spare, and still
    // enough with one healer gone. A healer under fire is healed by the
    // others, so it is checked with one fewer as well.
    let healers = 0;
    if (each > 0) {
      for (let n = 1; n <= Tuning.SIEGE_MAX_HEALERS; n++) {
        const full = ForceSizing.healing(n, input.healSlots, each);
        const oneLost = ForceSizing.healing(n - 1, Math.max(0, input.healSlots - 1), each);
        if (full >= taken * Tuning.SIEGE_HEAL_MARGIN && oneLost >= taken && oneLost >= takenHealer) {
          healers = n;
          break;
        }
      }
      if (healers === 0) reasons.push(`${Tuning.SIEGE_MAX_HEALERS} healers at ${Math.round(each)} each cannot cover ${Math.round(taken)} damage a tick with the margin`);
    }
    const healing = ForceSizing.healing(healers, input.healSlots, each);

    const wrecking = wreckers * Arsenal.wrecking(a.wrecker, tier) - input.repair;
    if (wrecking <= 0 && wreckers > 0 && a.wrecker.work > 0) reasons.push("the defender repairs the wall as fast as it is broken");
    const ticks = wrecking > 0 ? Math.ceil(input.hits / wrecking) : Infinity;
    const perWave = Math.max(1, Math.floor(working * Tuning.SIEGE_BREACH_SHARE));
    const waves = Number.isFinite(ticks) ? Math.max(1, Math.ceil(ticks / perWave)) : Infinity;

    // Melee creeps that come out at the healers do more than healers can
    // mend, so they must be shot down in the few ticks a healer lasts.
    // Played in the battle model: two creeps of 20 ATTACK send a squad
    // with fewer than four ranged fighters home.
    const shot = Arsenal.shooting(a.ranged, tier);
    const forSortie = (input.sortie ?? 0) > 0 && shot > 0 ? Math.ceil(input.sortie! / (Tuning.SIEGE_SORTIE_TICKS * shot)) : 0;
    if (forSortie > Tuning.SIEGE_MAX_RANGED) reasons.push(`its melee creeps (${input.sortie} hits) cannot be shot down in ${Tuning.SIEGE_SORTIE_TICKS} ticks by ${Tuning.SIEGE_MAX_RANGED} ranged fighters of ${Math.round(shot)} a tick each`);
    const ranged = Math.min(Tuning.SIEGE_MAX_RANGED, Math.max(1, input.spawns ?? 1, Math.ceil((input.defenders ?? 0) / 2), forSortie));
    // One spare healer and one spare wrecker wait next door.
    const crew: Array<[number, typeof a.healer]> = [
      [wreckers + 1, a.wrecker],
      [healers + 1, a.healer],
      [ranged, a.ranged],
    ];
    let energy = 0;
    let labEnergy = 0;
    const compounds = { tough: 0, work: 0, heal: 0, ranged: 0, move: 0 };
    for (const [n, body] of crew) {
      energy += n * Arsenal.cost(body);
      const boost = Arsenal.boostCost(body, tier);
      labEnergy += n * boost.energy;
      compounds.tough += n * boost.tough;
      compounds.work += n * boost.work;
      compounds.heal += n * boost.heal;
      compounds.ranged += n * boost.ranged;
      compounds.move += n * boost.move;
    }

    return { ok: reasons.length === 0, reasons, wreckers, healers, ranged, taken, healing, wrecking, ticks, waves, energy, compounds, labEnergy };
  }
}
