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

  // A respawn: the account owns a room, and not one of the colonies in
  // Memory is a room it owns. Everything Memory says about rooms,
  // creeps, walls and plans describes a world that is gone, so it is
  // cleared. What was learned about other players is kept, and so are
  // the owner's settings in the log. Returns true when it cleared.
  static respawned(): boolean {
    const colonies = Object.keys(Memory.colonies ?? {});
    if (colonies.length === 0) return false;
    const owned = Object.values(Game.rooms).filter((room) => room.controller?.my);
    if (owned.length === 0 || colonies.some((name) => Game.rooms[name]?.controller?.my)) return false;
    const store = Memory as unknown as Record<string, unknown>;
    const keep = new Set(["schema", "players", "log", "agreed", "nogo"]);
    for (const key of Object.keys(store)) if (!keep.has(key)) delete store[key];
    // A war was about rooms that are gone. Who was hostile is kept;
    // the war footing starts again only if they attack the new rooms.
    for (const record of Object.values(Memory.players ?? {})) delete record.war;
    Logger.warn("Memory", `Respawn: none of ${colonies.join(", ")} is ours any more and ${owned.map((r) => r.name).join(", ")} is. Memory of the old rooms cleared; what is known about players kept.`);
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
