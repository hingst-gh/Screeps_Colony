export interface RouteTile {
  x: number;
  y: number;
  roomName: string;
  swamp: boolean;
}

export interface Route {
  tiles: RouteTile[]; // from the first step after the start to the last before the goal
  at: number; // tick it was worked out
}

// The walking route from a colony's drop-off point to a remote source,
// worked out once and remembered for a while. A route is where a road
// would go, and its length is the real distance haulers walk.
export class Routes {
  private static cache = new Map<string, { route: Route | null; at: number }>();
  private static readonly KEEP_TICKS = 500;

  static forget(): void {
    Routes.cache.clear();
  }

  private static key(from: RoomPosition, to: RoomPosition): string {
    return `${from.roomName}:${from.x},${from.y}>${to.roomName}:${to.x},${to.y}`;
  }

  // Whether the route is remembered, so asking for it costs nothing.
  static known(from: RoomPosition, to: RoomPosition): boolean {
    const kept = Routes.cache.get(Routes.key(from, to));
    return kept !== undefined && Game.time - kept.at < Routes.KEEP_TICKS;
  }

  // Null when no route was found within the search limit.
  //   maxRooms: how many rooms the search may enter; more for a source
  //   further off than next door
  static between(from: RoomPosition, to: RoomPosition, maxRooms = 4): Route | null {
    const key = Routes.key(from, to);
    const known = Routes.cache.get(key);
    if (known && Game.time - known.at < Routes.KEEP_TICKS) return known.route;
    // Swamp costs little more than open ground: a road makes them equal,
    // so the route should take the short way through. Existing roads are
    // preferred, so that routes share tiles where they can.
    const result = PathFinder.search(
      from,
      { pos: to, range: 1 },
      {
        plainCost: 2,
        swampCost: 3,
        maxRooms,
        maxOps: maxRooms > 4 ? 16000 : 8000,
        roomCallback: (roomName) => {
          const room = Game.rooms[roomName];
          if (!room) return new PathFinder.CostMatrix();
          const costs = new PathFinder.CostMatrix();
          for (const s of room.find(FIND_STRUCTURES)) {
            if (s.structureType === STRUCTURE_ROAD) costs.set(s.pos.x, s.pos.y, 1);
            else if (s.structureType !== STRUCTURE_CONTAINER && (s.structureType !== STRUCTURE_RAMPART || !(s as StructureRampart).my)) {
              costs.set(s.pos.x, s.pos.y, 255);
            }
          }
          return costs;
        },
      },
    );
    const route: Route | null = result.incomplete
      ? null
      : {
          at: Game.time,
          tiles: result.path.map((p) => ({
            x: p.x,
            y: p.y,
            roomName: p.roomName,
            swamp: Game.map.getRoomTerrain(p.roomName).get(p.x, p.y) === TERRAIN_MASK_SWAMP,
          })),
        };
    Routes.cache.set(key, { route, at: Game.time });
    return route;
  }
}
