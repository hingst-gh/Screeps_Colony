import { Tuning } from "../config/Tuning";

export interface ExcessPlan {
  rate: number; // energy per tick the colony wants to get rid of
  count: number; // how many excess upgraders that takes
  works: number; // WORK parts on each
  energy: number; // the most each may cost, so its body fits the excess
}

// How many roaming upgraders the colony's unused energy calls for, and
// how big each should be. Plain numbers in, plain numbers out.
//
// The standard upgrader stands by the controller and is fed there. What
// piles up elsewhere beyond a small reserve is excess. It is to be spent
// within a set time, which gives a rate in energy per tick. One WORK part
// puts one energy per tick into the controller, so the rate is also the
// number of WORK parts wanted, counted as if each creep upgraded without
// pause. That is the most it could do, so the count errs on the low side.
export class UpgradePlan {
  //   spare: energy lying unused, not counting the controller's container
  //   capacity: the spawn's energy capacity
  static excess(spare: number, capacity: number): ExcessPlan {
    const none = { rate: 0, count: 0, works: 0, energy: 0 };
    // The balanced body is WORK, CARRY, MOVE in equal numbers, 200 a set.
    const most = Math.min(Tuning.EXCESS_UPGRADER_WORK_MAX, Math.floor(capacity / 200));
    if (most <= 0) return none;
    const rate = Math.max(0, spare - Tuning.EXCESS_RESERVE_ENERGY) / Tuning.EXCESS_SPEND_TICKS;
    const wanted = Math.floor(rate);
    if (wanted <= 0) return none;
    const count = Math.min(Tuning.EXCESS_UPGRADERS_MAX, Math.ceil(wanted / most));
    // No bigger than the excess needs: the parts are shared out evenly.
    const works = Math.min(most, Math.ceil(wanted / count));
    return { rate, count, works, energy: works * 200 };
  }
}
