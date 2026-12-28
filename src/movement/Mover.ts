import { Raiders } from "../season/Raiders";
import { Tuning } from "../config/Tuning";
import { Logger } from "../kernel/Logger";
import { KeeperWatch } from "../keepers/KeeperWatch";
import { Footings } from "./Footing";
import { Lanes } from "./Lanes";
import { RoomCosts } from "./RoomCosts";
import { Standing } from "./Standing";
import { WorldPos } from "../world/WorldPos";

interface Want {
  creep: Creep;
  to: RoomPosition;
  range: number;
  priority: number;
  maxRooms?: number;
}

// One creep's walk in progress: the tiles still ahead of it.
interface Trip {
  key: string; // where to and how close
  path: RoomPosition[];
  i: number; // the next tile of the path to step on
  detour: boolean; // found with other creeps counted as closed tiles
  stuck: number; // ticks in a row it wanted to step and stayed put
  x?: number; // where it stood the last time it wanted to step
  y?: number;
  room?: string;
  tick?: number;
  rest?: number; // no way through was found: wait until this tick before looking again
}

// What settle() knows while it works through one tick.
interface Plan {
  want: Want;
  trip: Trip;
  next: RoomPosition;
  stuck: number;
}

interface Round {
  at: Map<string, Creep>; // tile -> the creep of ours standing on it
  claimed: Map<string, string>; // tile -> the creep that will be on it next tick
  pushed: Set<string>; // idle creeps already asked to step aside
  others: Map<string, Set<string>>; // room -> tiles holding other players' creeps
  plans: Map<string, Plan>;
  verdict: Map<string, "asking" | "yes" | "no">;
}

export interface MoveStats {
  searches: number; // path searches made
  ops: number; // the search work those took, as the game counts it
  steps: number; // move orders given
  pushes: number; // idle creeps asked to step aside or trade places
  waits: number; // steps not ordered because they could not succeed
  detours: number; // searches for a way round other creeps
  yields: number; // idle creeps that stepped off a road or out of a passage unasked
}

const OFFSETS: Array<[number, number]> = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

// How every creep of ours walks.
//
// A process (or the creep runner) says where a creep should be with
// go(). Nothing moves yet. When all have spoken, settle() works out each
// creep's next step with the others in view and gives the move orders.
//
// Compared with the game's own moveTo this:
//   - searches a path once per walk and keeps it in the heap, instead of
//     searching again every few ticks and storing the path in Memory;
//   - plans as though other creeps were not there, because by the time a
//     creep arrives they have moved, and settles meetings when they
//     happen: two creeps walking at each other trade places, and an idle
//     creep in the way steps aside (staying in reach of its work) or
//     trades places;
//   - gives no order that cannot succeed (each one costs CPU), and
//     looks for a way round only after being held up a few ticks;
//   - prices ground by the creep's own body (see Footing).
export class Mover {
  // Whether creeps block each other. True in the game. The big test
  // simulator lets creeps share tiles, and switches this off.
  static solid = true;

  static stats: MoveStats = { searches: 0, ops: 0, steps: 0, pushes: 0, waits: 0, detours: 0, yields: 0 };

  private static since = 0; // tick the counts above start from
  static faults = 0; // times a creep's step threw and the game's own moveTo was used instead
  private static faultSaid = -Infinity;
  private static wants = new Map<string, Want>();
  private static trips = new Map<string, Trip>();
  private static still = new Map<string, { x: number; y: number; room: string; since: number; yielded?: number }>(); // where each creep has stood, and since when

  static forget(): void {
    Mover.wants.clear();
    Mover.trips.clear();
    Mover.still.clear();
    RoomCosts.forget();
    Lanes.forget();
    Mover.stats = { searches: 0, ops: 0, steps: 0, pushes: 0, waits: 0, detours: 0, yields: 0 };
    Mover.since = typeof Game === "undefined" ? 0 : Game.time;
  }

  // The walking account, for the console (walking()).
  static describe(): string {
    const ticks = Math.max(1, Game.time - Mover.since);
    const st = Mover.stats;
    const per = (n: number): string => (n / ticks).toFixed(2);
    const cpu = (st.steps * 0.2 + st.ops * 0.001) / ticks;
    return [
      Memory.walk === "stock"
        ? "Walking: the game's own moveTo, by the owner's switch. walking(\"new\") goes back to the bot's own."
        : "Walking: the bot's own (paths kept in the heap, creeps trade places and step aside). walking(\"stock\") switches to the game's own moveTo.",
      `Over the last ${ticks} ticks, a tick: ${per(st.steps)} move orders, ${per(st.searches)} path searches (${per(st.detours)} of them for a way round other creeps), ${per(st.pushes)} idle creeps asked to step aside, ${per(st.yields)} that left a road or a passage unasked, ${per(st.waits)} steps held back because they could not succeed.`,
      `About ${cpu.toFixed(2)} CPU a tick goes on walking (0.2 for each move order, 0.001 for each unit of search work).`,
      ...(Mover.faults > 0 ? [`${Mover.faults} times since the code was loaded a creep's step failed and the game's own moveTo was used; the log has the error.`] : []),
    ].join("\n");
  }

  // Start the account afresh.
  static recount(): void {
    Mover.stats = { searches: 0, ops: 0, steps: 0, pushes: 0, waits: 0, detours: 0, yields: 0 };
    Mover.since = Game.time;
  }

  // Ask for a creep to be within `range` tiles of a position. Call it
  // every tick until the creep is there, as with moveTo.
  //   priority: higher is served first where two want the same tile
  //   maxRooms: how many rooms the path may touch (default: 1 inside a
  //             room, 2 to another room)
  static go(creep: Creep, target: RoomPosition | { pos: RoomPosition }, range = 1, opts: { priority?: number; maxRooms?: number } = {}): number {
    const to = "pos" in target ? target.pos : target;
    if (creep.spawning) return ERR_BUSY;
    // RULE: "within range" has to mean a tile inside the target's room
    // and off its exit tiles. A path search measures across the border,
    // so a creep one tile short of the room next door was already
    // "within 3" of a road site just inside it: the path came back
    // empty, the creep never crossed, and the game lets it build only
    // in its own room. (Seen live: remote haulers stood loaded on
    // W27S22 30,48 until they died, 888 and 1,311 ticks.) So from
    // another room, or from an exit tile, the range is cut to what
    // keeps the last tile inside: the target's distance from its
    // room's edge, less one.
    if (range > 0 && (creep.pos.roomName !== to.roomName || Mover.onEdge(creep.pos))) {
      const edge = Math.min(to.x, to.y, 49 - to.x, 49 - to.y);
      if (edge > 0) range = Math.max(0, Math.min(range, edge - 1));
    }
    if (creep.pos.roomName === to.roomName && creep.pos.getRangeTo(to) <= range) return OK;
    if (creep.fatigue > 0) {
      // A tired creep still arrived somewhere: tick that tile off now.
      // Should something else move it before it can walk again, the path
      // must not lead back onto the tile it was moved off.
      const trip = Mover.trips.get(creep.name);
      if (trip) Mover.passed(trip, creep.pos);
      return ERR_TIRED;
    }
    // The owner's switch back to the game's own walking: walking("stock").
    if (Memory.walk === "stock") return creep.moveTo(to, { reusePath: 10, range });
    Mover.wants.set(creep.name, { creep, to, range, priority: opts.priority ?? 0, maxRooms: opts.maxRooms });
    return OK;
  }

  // Give this tick's move orders. Runs once, after everything that
  // decides where creeps go.
  static settle(): void {
    if (Mover.since === 0 || Game.time - Mover.since > Tuning.MOVE_ACCOUNT_TICKS) Mover.recount();
    if (Mover.wants.size === 0 && !Mover.solid) return;
    const round: Round = { at: new Map(), claimed: new Map(), pushed: new Set(), others: new Map(), plans: new Map(), verdict: new Map() };
    if (Mover.solid) {
      for (const creep of Object.values(Game.creeps)) {
        if (!creep.spawning) round.at.set(Mover.tile(creep.pos), creep);
      }
    }
    // First every creep's next tile, then who gets to step: a creep can
    // only tell whether the one ahead will move once all are known.
    const wants = [...Mover.wants.values()].sort((a, b) => b.priority - a.priority);
    for (const want of wants) {
      try {
        const plan = Mover.prepare(want, round);
        if (plan) round.plans.set(want.creep.name, plan);
      } catch (error) {
        // One creep's bad path must not stop the others. Said out loud,
        // though: a fault here would otherwise hide behind the fallback.
        Mover.faults++;
        if (Game.time - Mover.faultSaid >= Tuning.MOVE_FAULT_SAY_TICKS) {
          Mover.faultSaid = Game.time;
          Logger.error("Walking", `${want.creep.name} fell back to the game's own moveTo (${Mover.faults} such faults so far): ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
        }
        Mover.trips.delete(want.creep.name);
        want.creep.moveTo(want.to, { reusePath: 5, range: want.range });
      }
    }
    for (const want of wants) {
      if (!round.plans.has(want.creep.name)) continue;
      if (!Mover.solid) Mover.order(want.creep, round.plans.get(want.creep.name)!.next);
      else if (!Mover.resolve(want.creep.name, round)) Mover.stats.waits++;
    }
    if (Mover.solid) Mover.clearLanes(round);
    Mover.wants.clear();
    if (Game.time % Tuning.MOVE_TIDY_TICKS === 0) {
      for (const name of Mover.trips.keys()) if (!Game.creeps[name]) Mover.trips.delete(name);
      for (const name of Mover.still.keys()) if (!Game.creeps[name]) Mover.still.delete(name);
    }
  }

  // Creeps standing still on a tile others need (see Lanes) step off
  // it without being asked: to a tile beside them that is no lane, free,
  // and still in reach of their work. One that has no such tile stays.
  private static clearLanes(round: Round): void {
    for (const creep of Object.values(Game.creeps)) {
      const name = creep.name;
      const here = creep.pos;
      const was = Mover.still.get(name);
      const moving = Mover.wants.has(name) || round.pushed.has(name);
      if (moving || !was || was.x !== here.x || was.y !== here.y || was.room !== here.roomName) {
        Mover.still.set(name, { x: here.x, y: here.y, room: here.roomName, since: Game.time, yielded: was?.yielded });
        continue;
      }
      if (Game.time - was.since < Tuning.MOVE_IDLE_TICKS) continue;
      if (was.yielded !== undefined && Game.time - was.yielded < Tuning.MOVE_YIELD_REST) continue;
      if (creep.spawning || creep.fatigue > 0 || !Standing.movable(creep)) continue;
      if (!Lanes.is(here.roomName, here.x, here.y)) continue;
      const reach = Standing.reach(creep);
      const terrain = Game.map.getRoomTerrain(here.roomName);
      const costs = RoomCosts.of(here.roomName);
      for (const [dx, dy] of OFFSETS) {
        const x = here.x + dx;
        const y = here.y + dy;
        if (x < 1 || x > 48 || y < 1 || y > 48 || terrain.get(x, y) === TERRAIN_MASK_WALL) continue;
        if (costs && costs.get(x, y) === 255) continue;
        const spot = `${here.roomName}:${x}:${y}`;
        if (round.at.has(spot) || round.claimed.has(spot)) continue;
        if (reach && Math.max(Math.abs(reach.pos.x - x), Math.abs(reach.pos.y - y)) > reach.range) continue;
        if (Lanes.is(here.roomName, x, y)) continue;
        round.claimed.set(spot, name);
        Mover.order(creep, new RoomPosition(x, y, here.roomName));
        Mover.stats.yields++;
        was.yielded = Game.time;
        break;
      }
      // Asked once; whether it stepped or had nowhere to go, it is left
      // alone for a while.
      was.yielded = Game.time;
    }
  }

  private static tile(p: { x: number; y: number; roomName: string }): string {
    return `${p.roomName}:${p.x}:${p.y}`;
  }

  // Work out the tile a creep steps to next, searching a path when it
  // has none or has been held up.
  private static prepare(want: Want, round: Round): Plan | undefined {
    const creep = want.creep;
    const here = creep.pos;
    const key = `${Mover.tile(want.to)}:${want.range}`;
    const kept = Mover.trips.get(creep.name);
    let trip: Trip;
    if (kept && kept.key === key) {
      trip = kept;
      const stayed = trip.tick === Game.time - 1 && trip.x === here.x && trip.y === here.y && trip.room === here.roomName;
      trip.stuck = stayed ? trip.stuck + 1 : 0;
      // Found no way through a moment ago: stand and wait a little
      // rather than search and order a step every tick.
      if (stayed && trip.rest !== undefined && trip.rest > Game.time && !Mover.onEdge(here)) {
        trip.tick = Game.time;
        Mover.stats.waits++;
        return undefined;
      }
    } else {
      trip = Mover.plan(want, false);
    }
    const planned = trip !== kept;
    let next = Mover.ahead(trip, here);
    // On an exit tile, with the path's next tile just across the border
    // and leading on from there: the game carries the creep over by
    // itself. (A path that comes straight back into this room is one
    // the creep has already been carried along; that is not this case.)
    const crossing = (): boolean => {
      const over = trip.path[trip.i];
      const after = trip.path[trip.i + 1];
      if (over === undefined || over.roomName === here.roomName || !Mover.onEdge(here) || WorldPos.range(here, over) > 1) return false;
      // A path that ENDS on the exit tile across is only a way on when
      // the goal is over there. Otherwise it is a path that fell short,
      // and the creep has just been carried off its last tile: waiting
      // here would carry it back and forth for good (seen live).
      if (after === undefined) return over.roomName === want.to.roomName;
      return after.roomName !== here.roomName;
    };
    if (!next && crossing()) {
      trip.stuck = 0;
      return undefined;
    }
    // Off the path for any other reason: search again from here.
    if (!next && !planned) {
      trip = Mover.plan(want, false);
      next = Mover.ahead(trip, here);
    }
    if (!next && crossing()) {
      trip.stuck = 0;
      return undefined;
    }
    // Held up for a few ticks. Behind a creep of ours that is walking
    // too, that is a queue, and it waits its turn much longer. Otherwise
    // the map may be out of date (something was built on the path) or
    // something that will not move is there: look for a way round.
    if (Mover.solid && next && trip.stuck >= Tuning.MOVE_STUCK_TICKS) {
      const ahead = round.at.get(Mover.tile(next));
      const queue = ahead !== undefined && Mover.wants.has(ahead.name);
      if (!queue || trip.stuck >= Tuning.MOVE_JAM_TICKS) {
        RoomCosts.refresh(here.roomName);
        trip = Mover.plan(want, true);
        next = Mover.ahead(trip, here);
      }
    }
    const stuck = trip.stuck;
    Mover.stamp(trip, here);
    if (!next && Mover.onEdge(here)) {
      // Never stand on an exit tile for want of a path.
      Mover.trips.delete(creep.name);
      Mover.stepIn(creep, round);
      return undefined;
    }
    if (!next) {
      if (trip.detour) {
        // No way round. Wait, then look again with fresh eyes.
        Mover.giveUp(creep, trip.key, here);
        Mover.stats.waits++;
        return undefined;
      }
      // No path found at all. The game's own way may still get closer.
      Mover.trips.delete(creep.name);
      creep.moveTo(want.to, { reusePath: 5, range: want.range });
      return undefined;
    }
    return { want, trip, next, stuck };
  }

  // Whether a creep steps this tick; gives the order when it does.
  private static resolve(name: string, round: Round): boolean {
    const known = round.verdict.get(name);
    if (known !== undefined) return known === "yes" || known === "asking"; // asked while being worked out: a ring of creeps each taking the next one's tile
    const plan = round.plans.get(name);
    if (!plan) return false;
    round.verdict.set(name, "asking");
    const creep = plan.want.creep;
    let moved = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      const spot = Mover.tile(plan.next);
      const taken = (): boolean => {
        const taker = round.claimed.get(spot);
        return taker !== undefined && taker !== name;
      };
      if (taken()) break; // someone else steps there this tick
      const other = round.at.get(spot);
      let free = true;
      let closed = false;
      if (other && other.name !== name) {
        if (round.pushed.has(other.name)) free = true;
        else if (round.plans.has(other.name)) free = Mover.resolve(other.name, round); // walking too: follow it, or trade places
        else if (other.fatigue > 0 || Mover.wants.has(other.name)) free = false; // resting or held up itself
        else if (Standing.movable(other) && Mover.push(other, creep, plan.trip, round)) {
          round.pushed.add(other.name);
        } else {
          free = false;
          closed = true;
        }
      } else if (plan.stuck > 0 && Mover.strangers(creep.pos.roomName, round.others).has(spot)) {
        // Another player's creep: it cannot be asked to move.
        free = false;
        closed = true;
      }
      if (free && !taken()) {
        round.claimed.set(spot, name);
        Mover.order(creep, plan.next);
        moved = true;
        break;
      }
      if (!closed) break;
      // A creep that stays where it is: go round it, starting now.
      const detour: Trip | undefined = attempt === 0 && !plan.trip.detour ? Mover.plan(plan.want, true) : undefined;
      const way = detour ? Mover.ahead(detour, creep.pos) : undefined;
      if (!detour || !way) {
        Mover.giveUp(creep, plan.trip.key, creep.pos);
        break;
      }
      Mover.stamp(detour, creep.pos);
      plan.trip = detour;
      plan.next = way;
    }
    round.verdict.set(name, moved ? "yes" : "no");
    return moved;
  }

  private static stamp(trip: Trip, here: RoomPosition): void {
    trip.x = here.x;
    trip.y = here.y;
    trip.room = here.roomName;
    trip.tick = Game.time;
  }

  // Nothing to do but wait: remember that, so the next few ticks cost
  // neither a search nor a move order.
  private static giveUp(creep: Creep, key: string, here: RoomPosition): void {
    const trip: Trip = { key, path: [], i: 0, detour: false, stuck: 0, rest: Game.time + Tuning.MOVE_BLOCKED_REST };
    Mover.stamp(trip, here);
    Mover.trips.set(creep.name, trip);
  }

  // Tiles of a room that hold creeps of other players. Looked up only
  // when a creep of ours has been held up there, once a tick at most.
  private static strangers(roomName: string, others: Map<string, Set<string>>): Set<string> {
    let tiles = others.get(roomName);
    if (!tiles) {
      tiles = new Set<string>();
      for (const c of Game.rooms[roomName]?.find(FIND_CREEPS) ?? []) if (!c.my) tiles.add(Mover.tile(c.pos));
      // Power creeps, ours included, walk by the game's own moveTo.
      for (const c of Game.rooms[roomName]?.find(FIND_POWER_CREEPS) ?? []) tiles.add(Mover.tile(c.pos));
      others.set(roomName, tiles);
    }
    return tiles;
  }

  private static order(creep: Creep, next: RoomPosition): void {
    const dx = Math.sign(next.x - creep.pos.x);
    const dy = Math.sign(next.y - creep.pos.y);
    const direction = OFFSETS.findIndex((o) => o[0] === dx && o[1] === dy) + 1;
    if (direction === 0) return;
    creep.move(direction as DirectionConstant);
    Mover.stats.steps++;
  }

  // The next tile of the trip to step on, or nothing when the creep is
  // no longer on its path (it was moved aside, or the path is used up).
  // Passed tiles are ticked off. Crossing into another room skips one:
  // the step onto the exit tile carries the creep to the far side.
  private static passed(trip: Trip, here: RoomPosition): void {
    for (let j = trip.i; j < Math.min(trip.i + 3, trip.path.length); j++) {
      const p = trip.path[j];
      if (p.x === here.x && p.y === here.y && p.roomName === here.roomName) {
        trip.i = j + 1;
        return;
      }
    }
  }

  private static ahead(trip: Trip, here: RoomPosition): RoomPosition | undefined {
    Mover.passed(trip, here);
    const next = trip.path[trip.i];
    if (next && next.roomName === here.roomName && Math.max(Math.abs(next.x - here.x), Math.abs(next.y - here.y)) === 1) return next;
    // Not where the path expected. The usual reason: the path crossed a
    // border on a slant, and the game carried the creep straight over,
    // one tile to the side. Pick the path up at its first tile inside
    // this room that is a step away.
    for (let j = trip.i; j < Math.min(trip.i + 4, trip.path.length); j++) {
      const p = trip.path[j];
      if (p.roomName !== here.roomName || Mover.onEdge(p)) continue;
      if (Math.max(Math.abs(p.x - here.x), Math.abs(p.y - here.y)) === 1) {
        trip.i = j;
        return p;
      }
    }
    return undefined;
  }

  private static onEdge(p: { x: number; y: number }): boolean {
    return p.x === 0 || p.x === 49 || p.y === 0 || p.y === 49;
  }

  // A creep on an exit tile with no path: one step into the room, so it
  // is not carried back and forth while it has nowhere to go.
  private static stepIn(creep: Creep, round: Round): void {
    const here = creep.pos;
    const terrain = Game.map.getRoomTerrain(here.roomName);
    const costs = RoomCosts.of(here.roomName);
    for (const [dx, dy] of OFFSETS) {
      const x = here.x + dx;
      const y = here.y + dy;
      if (x < 1 || x > 48 || y < 1 || y > 48 || terrain.get(x, y) === TERRAIN_MASK_WALL) continue;
      if (costs && costs.get(x, y) === 255) continue;
      const spot = `${here.roomName}:${x}:${y}`;
      if (round.at.has(spot) || round.claimed.has(spot)) continue;
      round.claimed.set(spot, creep.name);
      Mover.order(creep, new RoomPosition(x, y, here.roomName));
      return;
    }
  }

  private static plan(want: Want, detour: boolean): Trip {
    const creep = want.creep;
    const footing = Footings.of(creep);
    const sameRoom = creep.pos.roomName === want.to.roomName;
    // Rooms the search may touch. Kept tight: left free, it can pick a
    // way round through a third room, and the creep bounces on a border.
    const apart = sameRoom ? 0 : WorldPos.roomsApart(creep.pos.roomName, want.to.roomName);
    const maxRooms = want.maxRooms ?? (sameRoom ? 1 : apart <= 1 ? 2 : Math.min(16, apart + 2));
    // A walk that stays in the room keeps off the exit tiles, unless one
    // of them is where it is going.
    const edge = (n: number): boolean => n - want.range <= 0 || n + want.range >= 49;
    const inner = maxRooms === 1 && !edge(want.to.x) && !edge(want.to.y);
    // Through several rooms the exit tiles stay open but cost a lot.
    const edges: boolean | "dear" = inner ? true : maxRooms > 1 ? "dear" : false;
    // The game counts a room toward maxRooms the first time the search
    // looks at a tile in it, wanted or not. A creep beside another exit
    // would spend its second room on the wrong neighbour and get a path
    // that stops at the border. So for a walk to the room next door,
    // every other room is shut by name.
    const here = creep.pos.roomName;
    const nextDoor = !sameRoom && Object.values(Game.map.describeExits(here) ?? {}).includes(want.to.roomName);
    // A room of another zone (respawn, novice, normal) is never walked
    // through: the border between zones is walled, and a path laid
    // through such a room ends in front of that wall (seen live: miners
    // for the room two south went round through the zone to the west).
    const zone = (roomName: string): string | undefined => Game.map.getRoomStatus?.(roomName)?.status;
    const mine = zone(here);
    const shut = (roomName: string): boolean => {
      if (roomName === here || roomName === want.to.roomName) return false;
      if ((sameRoom && maxRooms === 1) || nextDoor) return true;
      return zone(roomName) !== mine;
    };
    const result = PathFinder.search(
      creep.pos,
      { pos: want.to, range: want.range },
      {
        plainCost: footing.plain,
        swampCost: footing.swamp,
        maxRooms,
        maxOps: Math.min(Tuning.MOVE_SEARCH_OPS * maxRooms, Tuning.MOVE_SEARCH_OPS_MAX),
        roomCallback: (roomName: string) => {
          if (shut(roomName)) return false;
          const costs = detour && roomName === creep.pos.roomName ? RoomCosts.withCreeps(roomName, creep, edges) : RoomCosts.of(roomName, edges);
          // In a Source Keeper room the tiles a keeper reaches cost more
          // (keepers/KeeperWatch.ts); any other room comes back as it is.
          // (Season only: the tiles round a highway raider are closed.)
          return Raiders.priced(roomName, KeeperWatch.priced(roomName, costs)) ?? new PathFinder.CostMatrix();
        },
      },
    );
    Mover.stats.searches++;
    Mover.stats.ops += result.ops ?? 0;
    if (detour) Mover.stats.detours++;
    const trip: Trip = { key: `${Mover.tile(want.to)}:${want.range}`, path: result.path, i: 0, detour, stuck: 0 };
    Mover.trips.set(creep.name, trip);
    return trip;
  }

  // Ask an idle creep to make room. It steps to a free tile beside it,
  // by choice one where it can go on working and off the road, and never
  // onto the walker's own path. With no such tile the two trade places.
  private static push(idle: Creep, walker: Creep, trip: Trip, round: Round): boolean {
    const room = idle.pos.roomName;
    const terrain = Game.map.getRoomTerrain(room);
    const costs = RoomCosts.of(room);
    const reach = Standing.reach(idle);
    const path = new Set<string>();
    for (let j = trip.i; j < Math.min(trip.i + 4, trip.path.length); j++) path.add(Mover.tile(trip.path[j]));
    let best: RoomPosition | undefined;
    let bestScore = -1;
    for (const [dx, dy] of OFFSETS) {
      const x = idle.pos.x + dx;
      const y = idle.pos.y + dy;
      if (x < 1 || x > 48 || y < 1 || y > 48) continue;
      if (terrain.get(x, y) === TERRAIN_MASK_WALL) continue;
      const cost = costs ? costs.get(x, y) : 0;
      if (cost === 255) continue;
      const spot = `${room}:${x}:${y}`;
      if (round.at.has(spot) || round.claimed.has(spot) || path.has(spot)) continue;
      let score = cost === 1 ? 0 : 1; // off the road is better
      if (reach && Math.max(Math.abs(reach.pos.x - x), Math.abs(reach.pos.y - y)) <= reach.range) score += 2;
      if (score > bestScore) {
        bestScore = score;
        best = new RoomPosition(x, y, room);
      }
    }
    // Stepping aside would take it from its work, and trading places
    // would not: trade.
    const tradeKeeps = reach !== undefined && Math.max(Math.abs(reach.pos.x - walker.pos.x), Math.abs(reach.pos.y - walker.pos.y)) <= reach.range;
    // A creep at work is only ever moved to a tile from which it can go
    // on working. Without one it stays, and the walker goes round or
    // waits. (Two creeps after the same digging spot would otherwise
    // trade places on it every tick, each working every other tick.)
    if (reach && bestScore < 2 && !tradeKeeps) return false;
    if (!best || (bestScore < 2 && tradeKeeps)) best = walker.pos;
    round.claimed.set(Mover.tile(best), idle.name);
    Mover.order(idle, best);
    Mover.stats.pushes++;
    Mover.trips.delete(idle.name);
    return true;
  }
}
