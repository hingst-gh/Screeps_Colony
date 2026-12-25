import { Tuning } from "../config/Tuning";

// The cost map of each room: where roads are, and which tiles a building
// closes. Worked out from what the room holds, remembered in the heap
// and looked at again every so often, so a path search does not walk
// through every structure of a room each time it is asked.
//
// A room we cannot see keeps the map from when we last could. A room
// never seen has none, and the search uses bare terrain.
export class RoomCosts {
  private static kept = new Map<string, { costs: CostMatrix; inner: CostMatrix; dear: CostMatrix; at: number; spawns: Array<{ x: number; y: number }> }>();
  static built = 0; // how many maps were worked out, for the CPU account

  static forget(roomName?: string): void {
    if (roomName) RoomCosts.kept.delete(roomName);
    else RoomCosts.kept.clear();
  }

  //   inner: for a walk that stays in the room. The exit tiles are
  //   closed, so no path runs along the edge, where a creep that steps
  //   on an exit is carried out of the room.
  //   "dear": for a walk through several rooms. The exit tiles cost a
  //   lot, so a path touches one only to cross. At even cost the search
  //   may route a step along the border over an exit tile, and the creep
  //   that takes it is carried out of the room it meant to stay in.
  static of(roomName: string, inner: boolean | "dear" = false): CostMatrix | undefined {
    if (inner === "dear" && !Game.rooms[roomName] && !RoomCosts.kept.has(roomName)) return RoomCosts.unseen(roomName);
    let kept = RoomCosts.kept.get(roomName);
    const room = Game.rooms[roomName];
    if (room && (!kept || Game.time - kept.at >= Tuning.MOVE_COSTS_KEEP_TICKS)) {
      const costs = RoomCosts.build(room);
      const closed = costs.clone();
      for (let i = 0; i < 50; i++) {
        closed.set(i, 0, 255);
        closed.set(i, 49, 255);
        closed.set(0, i, 255);
        closed.set(49, i, 255);
      }
      const spawns = room.find(FIND_STRUCTURES).filter((s) => s.structureType === STRUCTURE_SPAWN && (s as StructureSpawn).my).map((s) => ({ x: s.pos.x, y: s.pos.y }));
      const dear = costs.clone();
      RoomCosts.priceEdges(roomName, dear);
      kept = { costs, inner: closed, dear, at: Game.time, spawns };
      RoomCosts.kept.set(roomName, kept);
    }
    return inner === "dear" ? kept?.dear : inner ? kept?.inner : kept?.costs;
  }

  // Exit tiles that can be walked get the edge price. (A price on a
  // wall tile would open it to the search, so walls are left alone.)
  private static priceEdges(roomName: string, costs: CostMatrix): void {
    const terrain = Game.map.getRoomTerrain(roomName);
    const price = (x: number, y: number): void => {
      if (terrain.get(x, y) !== TERRAIN_MASK_WALL && costs.get(x, y) !== 255) costs.set(x, y, Tuning.MOVE_EDGE_COST);
    };
    for (let i = 0; i < 50; i++) {
      price(i, 0);
      price(i, 49);
      price(0, i);
      price(49, i);
    }
  }

  // A room we cannot see: nothing known but its terrain.
  private static blind = new Map<string, CostMatrix>();
  private static unseen(roomName: string): CostMatrix {
    let costs = RoomCosts.blind.get(roomName);
    if (!costs) {
      costs = new PathFinder.CostMatrix();
      RoomCosts.priceEdges(roomName, costs);
      if (RoomCosts.blind.size > 200) RoomCosts.blind.clear();
      RoomCosts.blind.set(roomName, costs);
    }
    return costs;
  }

  // Where our spawns stand in a room, as of its cost map.
  static spawnsOf(roomName: string): Array<{ x: number; y: number }> {
    return RoomCosts.kept.get(roomName)?.spawns ?? [];
  }

  // Something solid was just ordered built here. The site exists from
  // next tick, so the map is worked out afresh then.
  static expire(roomName: string): void {
    const kept = RoomCosts.kept.get(roomName);
    if (kept) kept.at = Math.min(kept.at, Game.time + 1 - Tuning.MOVE_COSTS_KEEP_TICKS);
  }

  // Look at the room again now, unless that was done moments ago.
  static refresh(roomName: string): void {
    const kept = RoomCosts.kept.get(roomName);
    if (kept && Game.time - kept.at >= Tuning.MOVE_COSTS_RECHECK_TICKS) RoomCosts.kept.delete(roomName);
  }

  // The same map with every creep in the room as a closed tile, for a
  // creep that has to find a way round others. Not remembered.
  static withCreeps(roomName: string, except: Creep, inner: boolean | "dear" = false): CostMatrix | undefined {
    const base = RoomCosts.of(roomName, inner);
    const room = Game.rooms[roomName];
    if (!room) return base;
    const costs = base ? base.clone() : new PathFinder.CostMatrix();
    for (const other of room.find(FIND_CREEPS)) {
      if (other.id !== except.id) costs.set(other.pos.x, other.pos.y, 255);
    }
    for (const other of room.find(FIND_POWER_CREEPS)) costs.set(other.pos.x, other.pos.y, 255);
    return costs;
  }

  private static build(room: Room): CostMatrix {
    RoomCosts.built++;
    const costs = new PathFinder.CostMatrix();
    const closed: Array<{ x: number; y: number }> = [];
    for (const s of room.find(FIND_STRUCTURES)) {
      if (s.structureType === STRUCTURE_ROAD) costs.set(s.pos.x, s.pos.y, 1);
      else if (s.structureType === STRUCTURE_CONTAINER) continue;
      else if (s.structureType === STRUCTURE_RAMPART) {
        const rampart = s as StructureRampart;
        if (!rampart.my && !rampart.isPublic) closed.push(s.pos);
      } else closed.push(s.pos);
    }
    // A creep standing on the site of a building stops it being finished.
    for (const site of room.find(FIND_MY_CONSTRUCTION_SITES)) {
      const type = site.structureType;
      if (type !== STRUCTURE_ROAD && type !== STRUCTURE_CONTAINER && type !== STRUCTURE_RAMPART) closed.push(site.pos);
    }
    // Closed tiles last: a road under a building does not open it.
    for (const p of closed) costs.set(p.x, p.y, 255);
    return costs;
  }
}
