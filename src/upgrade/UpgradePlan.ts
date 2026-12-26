import { Tuning } from "../config/Tuning";

interface Point {
  x: number;
  y: number;
}

export interface ExcessPlan {
  count: number; // how many excess upgraders
  works: number; // WORK parts on each
  energy: number; // the most each may cost, so its body fits what is left to spend
}

export interface UpgradeCrew {
  budget: number; // WORK parts the colony wants upgrading, one per energy per tick
  standard: number; // standard upgraders, standing by the controller
  excess: ExcessPlan; // roaming upgraders for what the standard ones cannot take
}

// How many upgraders the colony wants, of which kind and how big. Plain
// numbers in, plain numbers out.
//
// The budget is counted in WORK parts, since one WORK part puts one
// energy per tick into the controller. It is one standard upgrader's
// worth to begin with, plus one part for every energy per tick needed to
// spend the unused energy over the reserve within the set time.
//
// Standard upgraders take the budget first, up to the number of standing
// spots. What is left goes to excess upgraders, counted as if each could
// upgrade without pause; that is the most it could do, so their number
// errs on the low side.
export class UpgradePlan {
  // The tiles a standard upgrader can work from without ever moving:
  // beside or on the container, and within upgrading range of the
  // controller.
  static spots(container: Point, controller: Point, walkable: (x: number, y: number) => boolean): Point[] {
    const spots: Point[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const x = container.x + dx;
        const y = container.y + dy;
        if (Math.max(Math.abs(x - controller.x), Math.abs(y - controller.y)) > 3) continue;
        if (x === controller.x && y === controller.y) continue;
        if (walkable(x, y)) spots.push({ x, y });
      }
    }
    return spots;
  }

  //   spare: energy lying unused in the room's containers and storage
  //   capacity: the spawn's energy capacity
  //   standardWorks: WORK parts on one standard upgrader
  //   spots: how many standard upgraders have room to stand
  //   reserve: energy to leave unspent
  //   capped: the controller is at its last level, where the game lets
  //     a room put in only `cap` energy a tick however many upgrade
  static crew(spare: number, capacity: number, standardWorks: number, spots: number, reserve: number = Tuning.EXCESS_RESERVE_ENERGY, capped = false, cap = 15, within: number = Tuning.EXCESS_SPEND_TICKS, whole = false): UpgradeCrew {
    const none = { count: 0, works: 0, energy: 0 };
    if (standardWorks <= 0) return { budget: 0, standard: 0, excess: none };
    // At the last level one standard upgrader does all the game allows.
    // More WORK parts there would be paid for and do nothing.
    // Upgrading there only raises the account's level, so it waits
    // while the room holds less than its reserve: no new upgrader is
    // made until the stores are above it again. The controller's timer
    // (200,000 ticks at level 8) is kept up by the guard duty.
    if (capped) return spare >= reserve ? { budget: Math.min(cap, standardWorks), standard: 1, excess: none } : { budget: 0, standard: 0, excess: none };
    const budget = standardWorks + Math.floor(Math.max(0, spare - reserve) / within);
    // `whole` (a room with storage): a further standard upgrader only
    // for a whole one's worth of budget. It works for 1,500 ticks
    // whatever happens to the surplus that called for it; what is left
    // over goes to excess upgraders, which are made no bigger than it
    // needs. (Seen live: 500 energy over the reserve rounded up to a
    // second and third 12-WORK upgrader, which then emptied storage
    // for a creep's lifetime.) Without storage unused energy lies in
    // containers that fill up, so there the count is rounded up.
    const standard = Math.max(1, Math.min(spots, whole ? Math.floor(budget / standardWorks) : Math.ceil(budget / standardWorks)));
    return { budget, standard, excess: UpgradePlan.excess(budget - standard * standardWorks, capacity) };
  }

  // How many standard upgraders a pair of links can keep working. A
  // link sends at most its 800 (less the 3% lost) once per cooldown,
  // which is one tick per tile between the two, plus the ticks a
  // hauler takes to load it again. More WORK parts than that at the
  // controller would stand idle.
  static linkFed(distance: number, standardWorks: number, loadTicks: number, capacity = 800, loss = 0.03): number {
    if (standardWorks <= 0) return 1;
    const rate = (capacity * (1 - loss)) / (Math.max(1, distance) + loadTicks);
    return Math.max(1, Math.round(rate / standardWorks));
  }

  // Excess upgraders for a number of WORK parts: as few creeps as the
  // spawn's capacity allows, each no bigger than its share needs.
  static excess(works: number, capacity: number): ExcessPlan {
    // The balanced body is WORK, CARRY, MOVE in equal numbers, 200 a set.
    const most = Math.min(Tuning.EXCESS_UPGRADER_WORK_MAX, Math.floor(capacity / 200));
    if (most <= 0 || works <= 0) return { count: 0, works: 0, energy: 0 };
    // The limit is on WORK parts, not on creeps: a small spawn makes
    // small upgraders and needs more of them for the same work. (Seen
    // live: six of 2 WORK each while 12,000 energy lay unused.)
    const limit = Math.min(Tuning.EXCESS_UPGRADERS_SMALL_MAX, Math.max(Tuning.EXCESS_UPGRADERS_MAX, Math.ceil((Tuning.EXCESS_UPGRADERS_MAX * Tuning.EXCESS_UPGRADER_WORK_MAX) / most)));
    const count = Math.min(limit, Math.ceil(works / most));
    const each = Math.min(most, Math.ceil(works / count));
    return { count, works: each, energy: each * 200 };
  }
}
