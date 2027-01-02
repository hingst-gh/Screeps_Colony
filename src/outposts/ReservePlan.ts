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
  //   need: the return asked for (see `need` below)
  static verdict(sources: Array<{ plain: RemoteEstimate; reserved: RemoteEstimate }>, reserver: BodyPartConstant[], distance: number, need: number = Tuning.REMOTE_MIN_RETURN): ReserveVerdict {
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
    return { ok: ratio >= need, ratio, gain: income - cost, cycle, ...(stand ? { stand } : {}) };
  }

  // RULE: the return asked of a reservation is lower while the spawn
  // has time to spare, and a room already reserved is kept a little
  // under the bar. The usual bar leaves a margin for what the sums
  // leave out, above all spawn time; an idle spawn has that to give,
  // and at 1.2 the extra energy still pays the extra creeps with a
  // fifth over. (Seen live: a room dropped from reserved to not at
  // "1.4 times the extra cost, under the 1.5 needed" when the colony's
  // bodies changed, with the spawn 47% busy; remote income there fell
  // from 14.3 to 8.3 a tick.)
  //   idle: share of the spawns' time no standing wish needs
  //   reserved: is the room reserved by this plan already?
  // RULE: a room reserved already is judged by the lower bar for as
  // long as the spawn is not overbooked, not only while a fifth of its
  // time is free. The reserver and the larger crew the decision orders
  // use up that free time themselves, so the decision undid itself:
  // reserve at 1.3 with time to spare, then "under the 1.5 needed"
  // once the crew was counted, then reserve again. (Seen in a season
  // room: five reservers made in 1,700 ticks for one room, each sent
  // home with life left; the room was reserved in 1 of 16 samples.)
  static need(idle: number, reserved: boolean): number {
    // Nor does a busy spawn end it. (Seen in the same room once the
    // hold had run out: spawn 91% busy, the room dropped at "1.3, under
    // the 1.5 needed", while what came home measured 1.9 times its
    // cost reserved and the remote income had gone from 14.6 to 25.8
    // a tick.) A spawn short of time drops its weakest source; it does
    // not halve the ones it keeps.
    // RULE: nor does it keep a room from being reserved in the first
    // place. (Seen in the same rooms: once dropped they stayed
    // unreserved at "1.3, under the 1.5 needed" with the spawn 60%
    // busy, and remote income fell from 25.8 back to 16.7 a tick.)
    // The sums run low against what was measured, 1.3 for 1.9, so the
    // lower bar on them still leaves a wide margin. `idle` is kept
    // for the explanation only.
    void idle;
    const bar = Tuning.RESERVE_MIN_RETURN_IDLE;
    return reserved ? bar * Tuning.RESERVE_KEEP_FACTOR : bar;
  }

  // RULE: a decision to reserve stands for a reserver's life and the
  // walk, whatever the sums say in between: the reserver is paid for
  // by then. Only a reason other than the return ends it sooner.
  //   at: the tick the room was decided to be reserved
  static held(at: number | undefined, now: number): boolean {
    return at !== undefined && now - at < Tuning.RESERVE_DECISION_HOLD_TICKS;
  }

  // Whether to order a reserver now.
  //   left: ticks of our reservation left (0 when there is none)
  //   lead: ticks until a reserver ordered now stands at the controller
  static renew(left: number, lead: number): boolean {
    return left - lead <= Tuning.RESERVE_RENEW_BELOW;
  }
}
