import { Conduct } from "../../conduct/Conduct";
import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Intel } from "../../world/Intel";
import { ExpansionProcess } from "../empire/ExpansionProcess";
import { ColonyChild } from "./ColonyChild";
import { DepositProcess } from "./DepositProcess";

// Keeps the colony's knowledge of the rooms next door fresh. While the
// colony is looking for sources to harvest, it sends one cheap creep (a
// single MOVE part, 50 energy) to look into each neighbouring room whose
// notes are missing or old.
export class ScoutProcess extends ColonyChild {
  static readonly TYPE = "scout";

  // Rooms that share an exit with the colony's room.
  static neighbours(home: string): string[] {
    const exits = Game.map.describeExits(home) as Record<string, string> | null;
    // Rooms walled off from ours (a novice or respawn zone border) have a
    // different status and cannot be entered.
    const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
    return Object.values(exits ?? {})
      .filter((name) => status(name) === status(home))
      .sort();
  }

  run(): void {
    if (!this.room) return;
    const home = this.roomName;
    // While the empire wants another room, scouts also look further out.
    // And, once the colony works deposits, into the highway rooms near it.
    const wider = [...ExpansionProcess.scoutRooms(home), ...DepositProcess.scoutRooms(home)];
    const looking = (this.colony.outposts?.wanted ?? 0) > 0 || wider.length > 0;
    const rooms = [...new Set([...ScoutProcess.neighbours(home), ...wider])].sort();
    const enemies = Conduct.atWar();
    const stale = rooms.filter((name) => {
      if (Game.rooms[name]) return false; // being watched right now
      const intel = Intel.of(name);
      if (!intel) return true;
      // A room another player owns is looked at far less often: walking
      // into someone's home again and again is neither polite nor safe.
      // The same goes for a room where a player's armed creeps were met,
      // or that a player at war with us holds: a scout sent there dies.
      if (Intel.unsafe(name)) return false;
      const holder = intel.owner ?? intel.reserver;
      const risky = intel.owner !== undefined || (intel.danger !== undefined && !intel.dnpc) || (holder !== undefined && enemies.includes(holder));
      const patience = risky ? Tuning.SCOUT_REFRESH_TICKS * Tuning.SCOUT_OWNED_ROOM_FACTOR : Tuning.SCOUT_REFRESH_TICKS;
      return Game.time - intel.at > patience;
    });
    this.state.looking = looking;
    this.state.stale = stale;

    if (looking && stale.length > 0) {
      ColonyStore.request(home, {
        key: "scout",
        role: "scout",
        kind: "scout",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_SCOUT,
        by: this.label,
        reason: `nothing recent is known about ${stale.join(", ")}`,
      });
    }

    for (const scout of ColonyStore.byRole(home, "scout")) {
      if (scout.spawning) continue;
      if (!scout.room.controller?.my) Intel.observe(scout.room);
      if (scout.memory.task) continue;
      // The room not seen for longest, never the one it is standing in.
      const next = stale
        .filter((name) => name !== scout.pos.roomName)
        .sort((a, b) => (Intel.of(a)?.at ?? 0) - (Intel.of(b)?.at ?? 0))[0];
      if (!next) continue;
      scout.memory.task = { t: "travel", id: "", room: next, by: this.label, why: `looking at ${next}, not seen recently` };
    }
  }

  override status(): string {
    const stale = (this.state.stale as string[] | undefined) ?? [];
    if (!this.state.looking) return "not needed";
    return stale.length > 0 ? `${stale.length} rooms to look at` : "neighbours known";
  }

  explain(): string[] {
    const stale = (this.state.stale as string[] | undefined) ?? [];
    if (!this.state.looking) return ["The colony is not looking for sources in other rooms, so no scout is kept."];
    return [
      `Looks into neighbouring rooms whose notes are missing or older than ${Tuning.SCOUT_REFRESH_TICKS} ticks, with one creep of a single MOVE part.`,
      stale.length > 0 ? `Still to look at: ${stale.join(", ")}.` : "Every neighbouring room has been seen recently.",
      'What is known about each room: explain("Intel").',
    ];
  }
}
