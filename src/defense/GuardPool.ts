import { Tuning } from "../config/Tuning";
import { SQUAD_KINDS, SquadPlan, type SquadForms, type SquadKind, type SquadMix } from "../combat/SquadPlan";

// One squad made by two of our colonies. The colony that answers a
// group plans the squad; a sister colony near the place makes part of
// it at her own spawn, so the squad stands in about half the time and
// neither room pays for all of it. Both parts set out so as to arrive
// together.
export class GuardPool {
  // Shares the squad's creeps out, dearest first and turn about, the
  // planning colony first. The sister only gets bodies her spawn can
  // make. With one creep there is nothing to share.
  static split(mix: SquadMix, forms: SquadForms, sisterCapacity: number): { mine: SquadMix; theirs: SquadMix } {
    const mine = SquadPlan.none();
    const theirs = SquadPlan.none();
    const creeps: SquadKind[] = [];
    for (const kind of SQUAD_KINDS) for (let i = 0; i < mix[kind]; i++) creeps.push(kind);
    creeps.sort((a, b) => SquadPlan.price(b, forms[b]) - SquadPlan.price(a, forms[a]));
    let turn = 0;
    for (const kind of creeps) {
      const hers = turn % 2 === 1 && SquadPlan.price(kind, forms[kind]) <= sisterCapacity;
      if (hers) theirs[kind]++;
      else mine[kind]++;
      // A creep she cannot make does not use up her turn.
      if (hers || turn % 2 === 0) turn++;
    }
    return { mine, theirs };
  }

  // How long after the squad is complete a colony's part waits before
  // it leaves: the part with the longer way goes first.
  static delay(rooms: number, farthest: number): number {
    return Math.max(0, farthest - rooms) * Tuning.GUARD_POOL_ROOM_TICKS;
  }
}
