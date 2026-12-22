import { Tuning } from "../config/Tuning";
import { Bodies } from "../creeps/Bodies";

export interface RemoteEstimate {
  cycle: number; // ticks for one round trip, digging included
  perTrip: number; // energy brought home each trip
  trips: number; // trips in one creep's life
  ratio: number; // energy brought home in a life, divided by the creep's cost
  pays: boolean; // ratio reaches REMOTE_MIN_RETURN
}

// The arithmetic of harvesting a source in another room: how long a round
// trip takes, whether a harvester earns back its cost, and how many
// harvesters a source can keep busy. Plain numbers in, plain numbers out.
export class RemotePlan {
  // Ticks per tile on open ground. Every part that is not MOVE tires the
  // creep (CARRY only when it holds something); each MOVE takes two such
  // parts' worth away per tick.
  static pace(body: BodyPartConstant[], loaded: boolean): number {
    const moves = body.filter((p) => p === "move").length;
    const heavy = body.filter((p) => p !== "move" && (loaded || p !== "carry")).length;
    return moves === 0 ? Infinity : Math.max(1, Math.ceil(heavy / moves));
  }

  static estimate(distance: number, body: BodyPartConstant[]): RemoteEstimate {
    const works = body.filter((p) => p === "work").length;
    const perTrip = body.filter((p) => p === "carry").length * 50;
    if (works === 0 || perTrip === 0) return { cycle: Infinity, perTrip: 0, trips: 0, ratio: 0, pays: false };
    const out = distance * RemotePlan.pace(body, false);
    const back = distance * RemotePlan.pace(body, true);
    const dig = Math.ceil(perTrip / (works * 2));
    const cycle = out + back + dig + Tuning.REMOTE_TURNAROUND_TICKS;
    const trips = Math.max(0, Math.floor((1500 - out) / cycle));
    const ratio = (trips * perTrip) / Bodies.cost(body);
    return { cycle, perTrip, trips, ratio, pays: ratio >= Tuning.REMOTE_MIN_RETURN };
  }

  // Harvesters for one source: enough to take everything it refills, with
  // the usual margin, but never more than can dig at once plus one walking,
  // nor more than the cap.
  static crew(estimate: RemoteEstimate, spots: number, capacity: number): number {
    if (!estimate.pays) return 0;
    const refill = capacity / 300; // energy per tick the source gives
    const needed = Math.ceil((refill * Tuning.MINING_OVERSHOOT * estimate.cycle) / estimate.perTrip);
    return Math.max(1, Math.min(needed, spots + 1, Tuning.REMOTE_PER_SOURCE_MAX));
  }
}
