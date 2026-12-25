import { Tuning } from "../config/Tuning";
import { Bodies } from "../creeps/Bodies";
import { RemoteEstimate, RemotePlan } from "./RemotePlan";

export interface ReserveVerdict {
  ok: boolean;
  ratio: number; // extra energy home divided by extra cost, over one miner's life
  gain: number; // extra energy less extra cost, same life
  cycle: number; // ticks of reservation one reserver adds
  stand?: boolean; // one CLAIM part: the room stays reserved only while a reserver stands there
  why?: string; // when it cannot be done at all
}

// Whether to reserve a room the colony harvests in. A source in a room
// reserved by us holds twice what one in an unreserved room does. Against
// that stand the reserver, the bigger miner and the extra haulers.
export class ReservePlan {
  // Ticks of reservation one reserver adds in its life: one per CLAIM
  // part for every tick it stands at the controller.
  static cycle(reserver: BodyPartConstant[], distance: number): number {
    const claims = reserver.filter((p) => p === "claim").length;
    const stay = CREEP_CLAIM_LIFE_TIME - RemotePlan.walk(distance, reserver, false);
    return Math.max(0, claims * stay);
  }

  //   sources: for each source worked in the room, its estimate as it is
  //            now (unreserved) and as it would be reserved
  //   distance: tiles from the drop-off point to the room's controller
  static verdict(sources: Array<{ plain: RemoteEstimate; reserved: RemoteEstimate }>, reserver: BodyPartConstant[], distance: number): ReserveVerdict {
    const cycle = ReservePlan.cycle(reserver, distance);
    if (reserver.length === 0) return { ok: false, ratio: 0, gain: 0, cycle: 0, why: "the spawn cannot make a reserver yet (650 energy for one CLAIM and one MOVE)" };
    // A reservation runs down by one a tick. A reserver with two CLAIM
    // parts gets ahead of that and one is sent every so often. With one
    // CLAIM part it only holds level: the room stays reserved while one
    // stands at the controller, so the next has to arrive before this
    // one dies. That still pays where the walk is short.
    const stand = cycle <= CREEP_CLAIM_LIFE_TIME;
    const stay = CREEP_CLAIM_LIFE_TIME - RemotePlan.walk(distance, reserver, false) - reserver.length * CREEP_SPAWN_TIME;
    if (stand && stay <= 0) return { ok: false, ratio: 0, gain: 0, cycle, why: "too far for a reserver to stand there for any time" };
    if (sources.length === 0) return { ok: false, ratio: 0, gain: 0, cycle, why: "no source is worked there" };
    // One reserver per cycle (or per stay), counted over a miner's life like the rest.
    const reserving = (Bodies.cost(reserver) * CREEP_LIFE_TIME) / (stand ? stay : cycle);
    let income = 0;
    let cost = reserving;
    for (const s of sources) {
      income += s.reserved.income - s.plain.income;
      cost += s.reserved.cost - s.plain.cost;
    }
    const ratio = cost > 0 ? income / cost : 0;
    return { ok: ratio >= Tuning.REMOTE_MIN_RETURN, ratio, gain: income - cost, cycle, ...(stand ? { stand } : {}) };
  }

  // Whether to order a reserver now.
  //   left: ticks of our reservation left (0 when there is none)
  //   lead: ticks until a reserver ordered now stands at the controller
  static renew(left: number, lead: number): boolean {
    return left - lead <= Tuning.RESERVE_RENEW_BELOW;
  }
}
