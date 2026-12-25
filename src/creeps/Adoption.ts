import { Logger } from "../kernel/Logger";
import { Roles } from "./Roles";

// Takes in creeps the bot has no notes on. That happens on takeover from
// the old bot (its creeps are alive but their memory was wiped) and after
// any Memory reset. Rather than let them stand idle until they die, each is
// given a colony and a role that suits its body.
export class Adoption {
  // ownedRooms: every room the bot owns. onlyIn: when given, adopt only
  // orphans standing in that room (a colony looking after its own doorstep).
  static adoptOrphans(ownedRooms: string[], onlyIn?: string): number {
    if (ownedRooms.length === 0) return 0;
    let adopted = 0;
    for (const creep of Object.values(Game.creeps)) {
      if (creep.memory.colony && Game.rooms[creep.memory.colony]?.controller?.my) continue;
      // Settlers sent ahead to a room whose claimer is on its way belong
      // to that room already (processes/empire/ExpansionProcess.ts).
      if (creep.memory.colony !== undefined && creep.memory.colony === Memory.expansion?.target?.room) continue;
      if (onlyIn && creep.room.name !== onlyIn) continue;
      // Its own room if we own it, otherwise the nearest room we do own.
      const home = ownedRooms.includes(creep.room.name)
        ? creep.room.name
        : [...ownedRooms].sort(
            (a, b) =>
              Game.map.getRoomLinearDistance(creep.room.name, a) - Game.map.getRoomLinearDistance(creep.room.name, b),
          )[0];
      const role = Roles.forBody(creep.body.map((part) => part.type));
      creep.memory = { colony: home, role };
      adopted++;
      Logger.info("Adoption", `${creep.name} joins ${home} as ${role}`);
    }
    return adopted;
  }
}
