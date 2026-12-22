import { Tuning } from "../config/Tuning";

// Reads and writes one colony's section of Memory. Processes of a colony
// talk to each other only through this: the spawn process reads the wishes
// the others leave here, hauling reads the threat level defense leaves here.
export class ColonyStore {
  static of(room: string): ColonyMemory {
    if (!Memory.colonies) Memory.colonies = {};
    if (!Memory.colonies[room]) {
      Memory.colonies[room] = { stage: 1, stageSince: Game.time, spawn: {}, threat: 0 };
    }
    return Memory.colonies[room];
  }

  // Leave or renew a wish for creeps. Call every run; a wish that stops
  // being renewed fades away on its own.
  static request(room: string, request: Omit<SpawnRequest, "tick">): void {
    ColonyStore.of(room).spawn[request.key] = { ...request, tick: Game.time };
  }

  static dropStaleRequests(room: string): void {
    const spawn = ColonyStore.of(room).spawn;
    for (const key of Object.keys(spawn)) {
      if (Game.time - spawn[key].tick > Tuning.SPAWN_REQUEST_TTL) delete spawn[key];
    }
  }

  // The colony's creeps. A creep about to die of age is left out when
  // `countable` is set, so its replacement is ordered in time.
  static creeps(room: string, countable = false): Creep[] {
    return Object.values(Game.creeps).filter(
      (c) =>
        c.memory.colony === room &&
        (!countable || c.spawning || c.ticksToLive === undefined || c.ticksToLive > Tuning.REPLACE_BEFORE_DEATH),
    );
  }

  static byRole(room: string, role: Role): Creep[] {
    return ColonyStore.creeps(room).filter((c) => c.memory.role === role);
  }
}
