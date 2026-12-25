import { Tuning } from "../config/Tuning";
import { RemotePlan } from "../outposts/RemotePlan";
import { KeeperPlan } from "./KeeperPlan";

export interface Spot {
  x: number;
  y: number;
}

export interface LairState {
  id: string;
  x: number;
  y: number;
  keeper?: Creep; // its keeper, when one is alive
  ticksToSpawn?: number; // the lair's count; nothing while its keeper lives unhurt
  guards?: Spot; // the source or mineral its keeper walks to
}

// What can be seen of the lairs and keepers in a room this tick: which
// lair guards which source, whether its keeper is alive, and when the
// next one comes. Worked out once a tick per room, kept on the heap.
export class KeeperWatch {
  private static seen = new Map<string, { at: number; lairs: LairState[] }>();
  // Colony -> the share of time its keeper room crews were not kept
  // home by Invaders, as the keeper process has counted it.
  static uptime = new Map<string, number>();

  static forget(): void {
    KeeperWatch.seen.clear();
  }

  // Every lair in a room we can see. A room without lairs gives none.
  static lairs(room: Room): LairState[] {
    const kept = KeeperWatch.seen.get(room.name);
    if (kept && kept.at === Game.time) return kept.lairs;
    const structures = room.find(FIND_STRUCTURES).filter((s) => s.structureType === STRUCTURE_KEEPER_LAIR) as StructureKeeperLair[];
    let lairs: LairState[] = [];
    if (structures.length > 0) {
      const hostiles = room.find(FIND_HOSTILE_CREEPS);
      const guarded: Spot[] = [...room.find(FIND_SOURCES), ...room.find(FIND_MINERALS)].map((o) => ({ x: o.pos.x, y: o.pos.y }));
      lairs = structures.map((lair) => {
        // The engine names each keeper after its lair.
        const keeper = hostiles.find((c) => c.name === `Keeper${lair.id}`);
        const near = guarded
          .map((g) => ({ g, range: KeeperWatch.range(g, lair.pos) }))
          .filter((n) => n.range <= Tuning.KEEPER_CLEAR_RANGE)
          .sort((a, b) => a.range - b.range)[0];
        return { id: lair.id, x: lair.pos.x, y: lair.pos.y, keeper, ticksToSpawn: lair.ticksToSpawn, guards: near?.g };
      });
    }
    KeeperWatch.seen.set(room.name, { at: Game.time, lairs });
    return lairs;
  }

  static range(a: Spot, b: Spot): number {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }

  // The lair whose keeper guards this source or mineral.
  static lairOf(room: Room, at: Spot): LairState | undefined {
    return KeeperWatch.lairs(room).find((l) => l.guards && l.guards.x === at.x && l.guards.y === at.y);
  }

  // What a worker bound for this source has to keep away from right now:
  // the keeper, its lair and the source itself. Nothing when it may work.
  static threats(creep: Creep, at: Spot): Spot[] | undefined {
    const lair = KeeperWatch.lairOf(creep.room, at);
    if (!lair) return undefined;
    const body = creep.body.map((p) => p.type);
    const pace = RemotePlan.pace(body, creep.store.getUsedCapacity() > 0);
    if (!KeeperPlan.clear(lair.keeper !== undefined, lair.ticksToSpawn, pace)) return undefined;
    const threats: Spot[] = [{ x: lair.x, y: lair.y }, { x: at.x, y: at.y }];
    if (lair.keeper) threats.push({ x: lair.keeper.pos.x, y: lair.keeper.pos.y });
    return threats;
  }

  // One step away from the threats, or nothing when the creep is clear
  // of all of them already. Greedy: the free tile beside it that is
  // furthest from the nearest threat.
  static stepAway(creep: Creep, threats: Spot[], clearRange: number = Tuning.KEEPER_CLEAR_RANGE): DirectionConstant | undefined {
    const nearest = (p: Spot): number => Math.min(...threats.map((t) => KeeperWatch.range(p, t)));
    if (threats.length === 0 || nearest(creep.pos) >= clearRange) return undefined;
    const terrain = Game.map.getRoomTerrain(creep.pos.roomName);
    const steps: Array<[number, number, DirectionConstant]> = [
      [0, -1, TOP], [1, -1, TOP_RIGHT], [1, 0, RIGHT], [1, 1, BOTTOM_RIGHT],
      [0, 1, BOTTOM], [-1, 1, BOTTOM_LEFT], [-1, 0, LEFT], [-1, -1, TOP_LEFT],
    ];
    const taken = new Set(creep.room.find(FIND_MY_CREEPS).map((c) => `${c.pos.x},${c.pos.y}`));
    let best: { score: number; direction: DirectionConstant } | undefined;
    for (const [dx, dy, direction] of steps) {
      const x = creep.pos.x + dx;
      const y = creep.pos.y + dy;
      // Not onto the room's edge: a creep standing there is carried out.
      if (x < 1 || x > 48 || y < 1 || y > 48) continue;
      const ground = terrain.get(x, y);
      if (ground === TERRAIN_MASK_WALL || taken.has(`${x},${y}`)) continue;
      // Swamp is slow to cross: a little worse than open ground.
      const score = nearest({ x, y }) * 10 + threats.reduce((sum, t) => sum + KeeperWatch.range({ x, y }, t), 0) - (ground === TERRAIN_MASK_SWAMP ? 3 : 0);
      if (!best || score > best.score) best = { score, direction };
    }
    return best?.direction;
  }

  // A room's cost map with the keepers' reach priced in, for a path
  // search. A room with no lairs on record, or one we cannot see, comes
  // back untouched and uncopied.
  static priced(roomName: string, base: CostMatrix | undefined): CostMatrix | undefined {
    if (!Memory.intel?.[roomName]?.lairs || !Game.rooms[roomName]) return base;
    const costs = base ? base.clone() : new PathFinder.CostMatrix();
    KeeperWatch.costs(roomName, costs);
    return costs;
  }

  // For path searches of working creeps: the tiles round every lair and
  // the source it guards cost more than open ground at all times, so a
  // route kept for a whole walk does not cross where a keeper will stand.
  // Tiles within a live keeper's reach, or round a lair about to release
  // one, cost much more. None is closed: a creep that works at the
  // source, or stands inside, must be able to walk there and leave.
  static costs(roomName: string, matrix: CostMatrix): CostMatrix | void {
    // Asked for every room a route is searched in: say no at once for
    // any room not on record as having lairs.
    if (!Memory.intel?.[roomName]?.lairs) return;
    const room = Game.rooms[roomName];
    if (!room) return;
    const lairs = KeeperWatch.lairs(room);
    if (lairs.length === 0) return;
    const terrain = Game.map.getRoomTerrain(roomName);
    const mark = (at: Spot, cost: number): void => {
      for (let x = Math.max(1, at.x - 3); x <= Math.min(48, at.x + 3); x++) {
        for (let y = Math.max(1, at.y - 3); y <= Math.min(48, at.y + 3); y++) {
          // Never cheaper than it was: a building stays closed.
          if (terrain.get(x, y) !== TERRAIN_MASK_WALL && matrix.get(x, y) < cost) matrix.set(x, y, cost);
        }
      }
    };
    for (const lair of lairs) {
      const soon = lair.ticksToSpawn !== undefined && lair.ticksToSpawn <= Tuning.KEEPER_PATH_LEAD_TICKS;
      const cost = soon ? Tuning.KEEPER_REACH_COST : Tuning.KEEPER_ZONE_COST;
      mark(lair, cost);
      if (lair.guards) mark(lair.guards, cost);
      if (lair.keeper) mark(lair.keeper.pos, Tuning.KEEPER_REACH_COST);
    }
    return matrix;
  }
}
