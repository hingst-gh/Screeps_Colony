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

  // The colony's creeps. All creeps are sorted by colony once a tick, so
  // that a colony asking for its own does not walk through every creep of
  // the empire each time: with many rooms that walk was the bot's one
  // piece of work growing with rooms times creeps.
  private static sortedFor: unknown;
  private static sortedAt = -1;
  private static sorted = new Map<string, Creep[]>();
  private static lent = new Map<string, Creep[]>(); // made by a colony for another one

  private static sort(): void {
    if (ColonyStore.sortedAt === Game.time && ColonyStore.sortedFor === Game) return;
    ColonyStore.sortedAt = Game.time;
    ColonyStore.sortedFor = Game;
    ColonyStore.sorted = new Map();
    ColonyStore.lent = new Map();
    const put = (map: Map<string, Creep[]>, key: string, creep: Creep): void => {
      const list = map.get(key);
      if (list) list.push(creep);
      else map.set(key, [creep]);
    };
    for (const creep of Object.values(Game.creeps)) {
      const colony = creep.memory.colony;
      const from = creep.memory.from;
      if (colony !== undefined) put(ColonyStore.sorted, colony, creep);
      if (from !== undefined && from !== colony) put(ColonyStore.lent, from, creep);
    }
  }

  static creeps(room: string): Creep[] {
    ColonyStore.sort();
    // A creep handed to another colony since the sorting no longer counts
    // here; one handed to this colony is seen from the next tick on.
    return (ColonyStore.sorted.get(room) ?? []).filter((c) => c.memory.colony === room);
  }

  // The colony's creeps and those its spawn made for another colony
  // (settlers), which fill wishes here although they work elsewhere.
  static made(room: string): Creep[] {
    const own = ColonyStore.creeps(room);
    const lent = (ColonyStore.lent.get(room) ?? []).filter((c) => c.memory.from === room && c.memory.colony !== room);
    return lent.length > 0 ? own.concat(lent) : own;
  }

  static byRole(room: string, role: Role): Creep[] {
    return ColonyStore.creeps(room).filter((c) => c.memory.role === role);
  }
}
