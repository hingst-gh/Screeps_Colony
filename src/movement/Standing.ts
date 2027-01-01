import { Tuning } from "../config/Tuning";

// What a creep that is standing still is standing there for: whether it
// may be asked to step aside for one walking past, and how far from its
// work it may go and still carry on.
export class Standing {
  // Creeps whose place matters more than anyone's walk: a miner on its
  // container, an upgrader on its own tile, and anything that fights,
  // whose position is chosen tick by tick by its own process.
  static movable(creep: Creep): boolean {
    if (!creep.my || creep.spawning) return false;
    const role = creep.memory.role;
    // A guard or defender with no enemy in its room is only waiting. It
    // gives way like anyone: one waiting on a one-tile passage by the
    // border turned a miner and its hauler back for 420 ticks, and the
    // source stood full (seen live at tick 75905600).
    if ((role === "guard" || role === "defender") && creep.room !== undefined && creep.room.find(FIND_HOSTILE_CREEPS).length === 0) {
      // Not a defender of a room under siege: the enemy that stepped
      // over the border is back in a moment, and its post is its own.
      const siege = role === "defender" ? Memory.colonies?.[creep.pos.roomName]?.siege : undefined;
      return creep.memory.task?.t !== "attack" && !(siege !== undefined && siege > Game.time);
    }
    if (role === "defender" || role === "guard" || role === "siege" || role === "hunter" || role === "fort" || role === "mineralMiner" || (role !== undefined && role.startsWith("bank"))) return false;
    const task = creep.memory.task;
    if (task && (task.t === "mine" || task.t === "upgrade") && task.x === creep.pos.x && task.y === creep.pos.y) return false;
    if (task && (task.t === "attack" || task.t === "flee")) return false;
    return true;
  }

  // The thing it works on and how close it must stay, when it has one.
  static reach(creep: Creep): { pos: RoomPosition; range: number } | undefined {
    const task = creep.memory.task;
    if (!task) return undefined;
    if (task.t === "park" && task.x !== undefined && task.y !== undefined) {
      return { pos: new RoomPosition(task.x, task.y, creep.pos.roomName), range: Tuning.PARKING_RANGE };
    }
    if (!task.id) return undefined;
    const target = Game.getObjectById(task.id as Id<_HasId>) as unknown as { pos?: RoomPosition } | null;
    if (!target?.pos || target.pos.roomName !== creep.pos.roomName) return undefined;
    const far = task.t === "build" || task.t === "repair" || task.t === "upgrade";
    return { pos: target.pos, range: far ? 3 : 1 };
  }
}
