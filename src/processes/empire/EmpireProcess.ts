import { Tuning } from "../../config/Tuning";
import { Adoption } from "../../creeps/Adoption";
import { Process } from "../../kernel/Process";

// The top of the tree. Its only job for now is to keep exactly one Colony
// process for every room the player owns: start one when a room is gained,
// stop it when a room is lost.
//
// Later plans add the cross-room work here as more children: finding
// harvesting rooms, exchange between colonies, expansion, conduct.
export class EmpireProcess extends Process {
  static readonly TYPE = "empire";

  run(): void {
    const owned = Object.values(Game.rooms)
      .filter((room) => room.controller?.my)
      .map((room) => room.name);

    this.ensureChild("conduct", "Conduct", "low");
    this.ensureChild("intel", "Intel", "low");
    this.ensureChild("habits", "Habits", "low");
    this.ensureChild("expansion", "Expansion", "low");
    this.ensureChild("share", "Share", "low");
    // Only while the owner has a room on the siege list (siege/SiegeProcess.ts).
    const siege = this.kernel.table.findChild(this.pid, "siege", "Siege");
    if (Memory.siege) this.ensureChild("siege", "Siege", "normal");
    else if (siege) this.removeChild(siege.pid);

    // Only once the owner has created a power creep (power/PowerConsole.ts).
    if (Object.keys(Game.powerCreeps ?? {}).length > 0) this.ensureChild("operators", "Operators", "normal");

    for (const name of owned) {
      const label = `Colony ${name}`;
      if (!this.kernel.table.findChild(this.pid, "colony", label)) {
        this.ensureChild("colony", label, "critical", { room: name });
        this.decide(`Started ${label} because the room is ours`);
      }
    }

    for (const child of this.children()) {
      if (child.type !== "colony") continue;
      const room = child.state.room as string;
      if (!owned.includes(room)) {
        this.removeChild(child.pid);
        this.decide(`Stopped ${child.label} because the room is no longer ours`);
      }
    }
    // What Memory holds about a room that is no longer ours goes too.
    // Left behind, its last threat level kept pixels from being made for
    // ever, and the rooms it harvested still counted as our territory.
    // The last record is kept while we own nothing: it is how a respawn
    // is told from a first start (MemoryStore.respawned).
    if (owned.length > 0 && Memory.colonies) {
      for (const name of Object.keys(Memory.colonies)) {
        if (owned.includes(name)) continue;
        delete Memory.colonies[name];
        this.decide(`Cleared what was saved about ${name}: the room is no longer ours`);
      }
    }

    // Creeps with no colony that are outside every owned room (the old
    // bot's remote workers) go to the nearest colony. Colonies take in the
    // ones standing in their own room themselves.
    const adopted = Adoption.adoptOrphans(owned);
    if (adopted > 0) this.decide(`Adopted ${adopted} creeps that had no colony`);

    this.state.rooms = owned;
    this.sleep(Tuning.EMPIRE_ROOM_CHECK_INTERVAL);
  }

  override status(): string {
    const rooms = (this.state.rooms as string[] | undefined) ?? [];
    return `${rooms.length} ${rooms.length === 1 ? "colony" : "colonies"}`;
  }

  explain(): string[] {
    const rooms = (this.state.rooms as string[] | undefined) ?? [];
    return [
      rooms.length > 0 ? `Owns: ${rooms.join(", ")}.` : "Owns no rooms yet.",
      `Checks for gained or lost rooms every ${Tuning.EMPIRE_ROOM_CHECK_INTERVAL} ticks.`,
      "Keeps one Colony process per owned room, the Conduct process that keeps the record of other players, the Intel process that notes what is seen in other rooms, the Habits process that tallies how enemy fighters behave, the Expansion process that founds new colonies, and the Share process that sends minerals and energy between our rooms.",
    ];
  }
}
