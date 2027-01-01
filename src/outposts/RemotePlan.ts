import { Tuning } from "../config/Tuning";
import { Bodies } from "../creeps/Bodies";

export interface RemoteEstimate {
  dug: number; // energy the miner digs per tick
  lost: number; // energy per tick that decays lying on the ground
  round: number; // ticks for one hauler round trip
  haulers: number; // haulers needed to carry the rest home
  delivered: number; // energy per tick that reaches the colony
  income: number; // energy home over one miner's life
  crew: number; // the miner plus its haulers, for that same life
  upkeep: number; // energy to keep the container and road in repair, same life
  cost: number; // crew plus upkeep. Building costs are not in here.
  ratio: number; // income divided by cost: the ongoing return
  net: number; // income less cost
  pays: boolean; // ratio reaches REMOTE_MIN_RETURN
}

// How a remote source is set up when its return is worked out.
export interface RemoteSetup {
  boxed: boolean; // the drop-off point at home has a container or storage
  container: boolean; // a container under the miner
  // A road the whole way, with the number of its tiles on plain ground
  // and on swamp. Left out: no road.
  road?: { plain: number; swamp: number };
  // How many tiles of the route are swamp with no road on them. They
  // slow every trip while there is no road the whole way.
  swamp?: number;
}

export interface RoadVerdict {
  keeps: boolean; // the ongoing return does not drop with the road
  gain: number; // net energy per tick the road adds (can be 0 or less)
  payback?: number; // ticks for that gain to repay the building cost; none without a gain
}

export interface RoadChoice {
  id: string;
  keeps: boolean;
  payback?: number;
  capital: number; // energy still needed to finish building it
}

// The arithmetic of working a source in another room with one miner that
// stays there and haulers that carry what it digs to the colony's drop-off
// point. Plain numbers in, plain numbers out.
export class RemotePlan {
  // Ticks per tile. Every part that is not MOVE tires the creep (CARRY
  // only when it holds something): one unit per step on a road, two on
  // open ground and ten on swamp. Each MOVE takes two units away per tick.
  //   ground: true for a road, false for open ground, "swamp" for swamp
  static pace(body: BodyPartConstant[], loaded: boolean, ground: boolean | "swamp" = false): number {
    const moves = body.filter((p) => p === "move").length;
    const heavy = body.filter((p) => p !== "move" && (loaded || p !== "carry")).length;
    if (moves === 0) return Infinity;
    const tiring = ground === "swamp" ? 10 : ground ? 1 : 2;
    return Math.max(1, Math.ceil((heavy * tiring) / (moves * 2)));
  }

  // Ticks to walk a route one way.
  //   swamp: how many of its tiles are swamp with no road on them
  static walk(distance: number, body: BodyPartConstant[], loaded: boolean, road = false, swamp = 0): number {
    if (road) return distance * RemotePlan.pace(body, loaded, true);
    const wet = Math.min(distance, Math.max(0, swamp));
    return (distance - wet) * RemotePlan.pace(body, loaded) + wet * RemotePlan.pace(body, loaded, "swamp");
  }

  // Ticks for one hauler round trip: out empty, back loaded, and the
  // turning around.
  static round(distance: number, hauler: BodyPartConstant[], road = false, swamp = 0): number {
    return RemotePlan.walk(distance, hauler, false, road, swamp) + RemotePlan.walk(distance, hauler, true, road, swamp) + Tuning.REMOTE_TURNAROUND_TICKS;
  }

  // RULE: what a source's haulers really carry is measured, and where
  // that leaves part of what is dug behind, one small hauler sized to
  // the rest is added. The plan counts a round trip as the walk both
  // ways plus a few ticks; a real one has the loading, the hand-over at
  // home, the border and the road mended on the way. (Seen live: a
  // paved source 70 tiles off, one hauler of 1,400 planned to carry 9.5
  // of the 10 a tick dug. It made a round every 190 ticks, 7.3 a tick,
  // and the rest filled the container and lay on the ground.)
  //   dug: energy a tick the miner digs
  //   carried: energy the haulers it has hold between them
  //   round: ticks one of them really takes for a round trip
  //   most: the most energy a hauler body may cost here
  // Returns the energy of the extra hauler's body, or 0 for none.
  static extraHauler(dug: number, carried: number, round: number, most: number): number {
    if (!(round > 0)) return 0;
    const rest = dug - carried / round;
    if (rest < Tuning.REMOTE_EXTRA_HAULER_MIN) return 0;
    // Sets of two CARRY and a MOVE: 100 carried for 150 energy.
    const sets = Math.min(Math.max(1, Math.round((rest * round) / 100)), Math.floor(most / 150));
    if (sets < 1) return 0;
    const gain = Math.min(rest, (sets * 100) / round) * CREEP_LIFE_TIME;
    return gain >= sets * 150 * Tuning.REMOTE_HAULER_MORE_RETURN * Tuning.REMOTE_EXTRA_HAULER_PLACE ? sets * 150 : 0;
  }

  // The measured round trip, smoothed: a trip with a long wait in it
  // (a closed room, a fight) is left out.
  static lap(before: number | undefined, ticks: number): number | undefined {
    if (ticks < Tuning.REMOTE_LAP_MIN_TICKS || ticks > Tuning.REMOTE_LAP_MAX_TICKS) return before;
    return before === undefined ? ticks : Math.round(before * 0.7 + ticks * 0.3);
  }

  // Whether a hauler standing at home has enough life left to fetch one
  // more load. One that has not would die on the way and leave its load
  // on the ground in another room.
  static canFetch(ticksToLive: number | undefined, distance: number, hauler: BodyPartConstant[], road = false, swamp = 0): boolean {
    const back = RemotePlan.walk(distance, hauler, true, road, swamp);
    return ticksToLive === undefined || ticksToLive >= RemotePlan.round(distance, hauler, road, swamp) + Math.ceil(back * Tuning.REMOTE_RETURN_MARGIN) + Tuning.REMOTE_TRIP_MARGIN_TICKS;
  }

  // How long before its death a hauler's successor must be ordered: the
  // old one stops fetching when it cannot finish a trip, and the new one
  // takes its spawn time to appear.
  static haulerLead(distance: number, hauler: BodyPartConstant[], road = false, swamp = 0): number {
    return hauler.length * CREEP_SPAWN_TIME + RemotePlan.round(distance, hauler, road, swamp) + Tuning.REMOTE_TRIP_MARGIN_TICKS;
  }

  //   distance: tiles from the drop-off point to the source
  //   capacity: energy the source holds each 300-tick refill
  static estimate(
    distance: number,
    capacity: number,
    miner: BodyPartConstant[],
    hauler: BodyPartConstant[],
    setup: RemoteSetup,
  ): RemoteEstimate {
    const works = miner.filter((p) => p === "work").length;
    const carry = hauler.filter((p) => p === "carry").length * 50;
    const none = { dug: 0, lost: 0, round: Infinity, haulers: 0, delivered: 0, income: 0, crew: 0, upkeep: 0, cost: 0, ratio: 0, net: 0, pays: false };
    if (works === 0 || carry === 0) return none;
    const road = setup.road !== undefined;
    const life = CREEP_LIFE_TIME;

    const dug = Math.min(works * 2, capacity / 300);
    // Energy on the ground decays: beside the miner when it has no
    // container, and at home while the drop-off point has none.
    const lost = Math.min(dug, Tuning.PILE_DECAY * ((setup.container ? 0 : 1) + (setup.boxed ? 0 : 1)));
    const round = RemotePlan.round(distance, hauler, road, setup.swamp);
    // The miner digs for its life less the walk there.
    const working = Math.max(0, life - RemotePlan.walk(distance, miner, false, road, setup.swamp));
    const idleFor = round / 2 + Math.ceil(RemotePlan.walk(distance, hauler, true, road, setup.swamp) * Tuning.REMOTE_RETURN_MARGIN) + Tuning.REMOTE_TRIP_MARGIN_TICKS;
    const placeCost = (life / Math.max(life / 2, life - idleFor)) * Bodies.cost(hauler);
    let haulers = Math.max(1, Math.min(Tuning.REMOTE_HAULERS_PER_SOURCE_MAX, Math.ceil(((dug - lost) * round) / carry)));
    // RULE: the last hauler is added only if what it brings is worth
    // more than it costs. Rounding up gave a whole hauler for a small
    // remainder. (Seen live: at 69 tiles on a road one hauler carried
    // 9.5 of the 10 a tick dug; the second cost 1.5 a tick and brought
    // 0.5.)
    if (haulers > 1) {
      const gain = (Math.min(dug - lost, (haulers * carry) / round) - ((haulers - 1) * carry) / round) * working;
      if (gain < placeCost * Tuning.REMOTE_HAULER_MORE_RETURN) haulers--;
    }
    const delivered = Math.min(dug - lost, (haulers * carry) / round);
    const income = delivered * working;

    // One hauler on a road carries a WORK part to build and mend it.
    // A hauler does not carry for its whole life: it stops when it has
    // too little left for another trip (canFetch), on average half a
    // round trip before that limit, and its successor is made to take
    // over then. So each hauler place costs more than one hauler a
    // life, and the further the source the more. (Seen live: a source
    // 91 tiles off, forecast at 1.6 times its cost, cost 30% more than
    // forecast and only broke even.)
    const crew = Bodies.cost(miner) + haulers * placeCost + (road ? Bodies.cost(["work", "move"]) : 0);
    // A container in a room nobody owns loses CONTAINER_DECAY hits every
    // CONTAINER_DECAY_TIME ticks, and one energy mends REPAIR_POWER hits.
    let upkeep = setup.container ? (CONTAINER_DECAY / CONTAINER_DECAY_TIME / REPAIR_POWER) * life : 0;
    if (setup.road) {
      // A road tile loses ROAD_DECAY_AMOUNT hits every ROAD_DECAY_TIME
      // ticks, five times that on swamp, and every body part that steps on
      // it brings the next loss ROAD_WEAROUT ticks nearer.
      const tiles = setup.road.plain + setup.road.swamp * CONSTRUCTION_COST_ROAD_SWAMP_RATIO;
      const perTick = ROAD_DECAY_AMOUNT / ROAD_DECAY_TIME / REPAIR_POWER;
      const steps = ((haulers * 2) / round) * hauler.length * ROAD_WEAROUT;
      upkeep += tiles * perTick * (1 + steps) * life;
    }
    const cost = crew + upkeep;
    const ratio = income / cost;
    return { dug, lost, round, haulers, delivered, income, crew, upkeep, cost, ratio, net: income - cost, pays: ratio >= Tuning.REMOTE_MIN_RETURN };
  }

  // Energy to build a road over tiles that have none yet.
  static roadCapital(plain: number, swamp: number): number {
    return CONSTRUCTION_COST.road * (plain + swamp * CONSTRUCTION_COST_ROAD_SWAMP_RATIO);
  }

  // Gate 1: a road is wanted unless the ongoing return drops with it.
  // The two returns are compared rounded to RETURN_DECIMALS places, and
  // the same is good enough: a faster route also delivers more evenly.
  // Building cost plays no part here; it only gives the payback time.
  static road(without: RemoteEstimate, withRoad: RemoteEstimate, capital: number): RoadVerdict {
    const rounded = (ratio: number): number => Math.round(ratio * 10 ** Tuning.RETURN_DECIMALS);
    const keeps = rounded(withRoad.ratio) >= rounded(without.ratio);
    const gain = (withRoad.net - without.net) / CREEP_LIFE_TIME;
    return { keeps, gain, payback: gain > 0 ? capital / gain : undefined };
  }

  // The order to lay a road's tiles in: swamp first, then the rest, each
  // from the drop-off point outward. A loaded hauler needs five times as
  // long for a swamp tile as for open ground, so a road tile on swamp
  // saves the most walking for what it costs, though it costs five times
  // as much to build.
  static tileOrder<T extends { swamp: boolean }>(tiles: T[]): T[] {
    return [...tiles.filter((t) => t.swamp), ...tiles.filter((t) => !t.swamp)];
  }

  // Which road site a hauler with a WORK part builds next: the one
  // closest to done, so sites are finished one after another, and among
  // equals the nearest.
  static nextSite<T extends { progress: number; progressTotal: number; pos: { x: number; y: number }; id: string }>(sites: T[], from: { x: number; y: number }): T | undefined {
    const range = (s: T): number => Math.max(Math.abs(s.pos.x - from.x), Math.abs(s.pos.y - from.y));
    return [...sites].sort((a, b) => b.progress / b.progressTotal - a.progress / a.progressTotal || range(a) - range(b) || a.id.localeCompare(b.id))[0];
  }

  // Whether a road's payback lets it be started: its energy gain must
  // repay what is left to build within the limit. No gain, no payback.
  static paysBack(payback: number | undefined): boolean {
    return payback !== undefined && payback <= Tuning.ROAD_PAYBACK_MAX_TICKS;
  }

  // Gate 2: the order to start wanted roads in, quickest payback first.
  // Left out: finished roads, roads that fail gate 1, and roads whose
  // payback is over the limit or that have none; those wait and are
  // worked out again as the room grows.
  static roadOrder(roads: RoadChoice[]): RoadChoice[] {
    return roads
      .filter((r) => r.keeps && r.capital > 0 && RemotePlan.paysBack(r.payback))
      .sort((a, b) => a.payback! - b.payback! || a.id.localeCompare(b.id));
  }
}
