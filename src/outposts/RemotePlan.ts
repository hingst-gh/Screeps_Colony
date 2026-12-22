import { Tuning } from "../config/Tuning";
import { Bodies } from "../creeps/Bodies";

export interface RemoteEstimate {
  dug: number; // energy the miner digs per tick
  lost: number; // energy per tick that decays lying on the ground
  round: number; // ticks for one hauler round trip
  haulers: number; // haulers needed to carry the rest home
  delivered: number; // energy per tick that reaches the colony
  income: number; // energy home over one miner's life
  cost: number; // the miner plus its haulers, for that same life
  ratio: number; // income divided by cost
  pays: boolean; // ratio reaches REMOTE_MIN_RETURN
}

// The arithmetic of working a source in another room with one miner that
// stays there and haulers that carry what it digs to the colony's drop-off
// point. Plain numbers in, plain numbers out.
export class RemotePlan {
  // Ticks per tile on open ground. Every part that is not MOVE tires the
  // creep (CARRY only when it holds something); each MOVE takes two such
  // parts' worth away per tick.
  static pace(body: BodyPartConstant[], loaded: boolean): number {
    const moves = body.filter((p) => p === "move").length;
    const heavy = body.filter((p) => p !== "move" && (loaded || p !== "carry")).length;
    return moves === 0 ? Infinity : Math.max(1, Math.ceil(heavy / moves));
  }

  //   distance: tiles from the drop-off point to the source
  //   capacity: energy the source holds each 300-tick refill
  //   boxed: whether the drop-off point has a container or storage
  static estimate(
    distance: number,
    capacity: number,
    miner: BodyPartConstant[],
    hauler: BodyPartConstant[],
    boxed: boolean,
  ): RemoteEstimate {
    const works = miner.filter((p) => p === "work").length;
    const carry = hauler.filter((p) => p === "carry").length * 50;
    const none = { dug: 0, lost: 0, round: Infinity, haulers: 0, delivered: 0, income: 0, cost: 0, ratio: 0, pays: false };
    if (works === 0 || carry === 0) return none;

    const dug = Math.min(works * 2, capacity / 300);
    // What the miner digs lies on the ground until collected, and so does
    // what haulers bring while the drop-off point has no container.
    const lost = Math.min(dug, Tuning.PILE_DECAY * (boxed ? 1 : 2));
    const round = distance * (RemotePlan.pace(hauler, false) + RemotePlan.pace(hauler, true)) + Tuning.REMOTE_TURNAROUND_TICKS;
    const haulers = Math.max(1, Math.min(Tuning.REMOTE_HAULERS_PER_SOURCE_MAX, Math.ceil(((dug - lost) * round) / carry)));
    const delivered = Math.min(dug - lost, (haulers * carry) / round);
    // The miner digs for its life less the walk there.
    const working = Math.max(0, 1500 - distance * RemotePlan.pace(miner, false));
    const income = delivered * working;
    const cost = Bodies.cost(miner) + haulers * Bodies.cost(hauler);
    const ratio = income / cost;
    return { dug, lost, round, haulers, delivered, income, cost, ratio, pays: ratio >= Tuning.REMOTE_MIN_RETURN };
  }
}
