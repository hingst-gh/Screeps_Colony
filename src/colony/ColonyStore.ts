import { SpawnLedger } from "./SpawnLedger";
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

  // The colony's books on its spawn, with the running period kept current.
  static ledger(room: string): LedgerMemory {
    const colony = ColonyStore.of(room);
    const ledger = (colony.ledger ??= SpawnLedger.empty(Game.time));
    SpawnLedger.roll(ledger, Game.time);
    return ledger;
  }

  // Take a wish back at once, when its process no longer wants it.
  // Without this the wish would stay for SPAWN_REQUEST_TTL ticks and the
  // spawn would go on honouring it.
  static withdraw(room: string, key: string): void {
    delete ColonyStore.of(room).spawn[key];
  }

  static dropStaleRequests(room: string): void {
    const spawn = ColonyStore.of(room).spawn;
    for (const key of Object.keys(spawn)) {
      if (Game.time - spawn[key].tick > Tuning.SPAWN_REQUEST_TTL) delete spawn[key];
    }
  }

  // The colony's creeps.
  static creeps(room: string): Creep[] {
    return Object.values(Game.creeps).filter((c) => c.memory.colony === room);
  }

  static byRole(room: string, role: Role): Creep[] {
    return ColonyStore.creeps(room).filter((c) => c.memory.role === role);
  }
}
