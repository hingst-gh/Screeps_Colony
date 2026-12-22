import { Tuning } from "../config/Tuning";
import { Logger } from "./Logger";

// Looks after Memory as a whole: makes sure it has the shape this version of
// the code expects, and clears out records of creeps that have died.
export class MemoryStore {
  // Called first thing every tick. Returns true when Memory was wiped.
  //
  // Memory carries a schema number. If it is missing (the old bot's Memory,
  // or a brand new account) or different (this code changed the layout), the
  // safe move is to start clean: the bot can rebuild everything it knows from
  // the game world, but it cannot safely read data in an unknown layout.
  static boot(): boolean {
    if (Memory.schema === Tuning.SCHEMA_VERSION) return false;
    const previous = Memory.schema;
    const store = Memory as unknown as Record<string, unknown>;
    for (const key of Object.keys(store)) delete store[key];
    Memory.schema = Tuning.SCHEMA_VERSION;
    Logger.warn(
      "Memory",
      `Memory reset: found schema ${previous === undefined ? "none" : previous}, need ${Tuning.SCHEMA_VERSION}`,
    );
    return true;
  }

  // Screeps never removes Memory.creeps entries itself, so dead creeps would
  // pile up until Memory hit its 2 MB limit.
  static collectGarbage(): number {
    const creeps = (Memory as unknown as { creeps?: Record<string, unknown> }).creeps;
    if (!creeps) return 0;
    let removed = 0;
    for (const name of Object.keys(creeps)) {
      if (!Game.creeps[name]) {
        delete creeps[name];
        removed++;
      }
    }
    if (removed > 0) Logger.debug("Memory", `Removed memory of ${removed} dead creeps`);
    return removed;
  }
}
