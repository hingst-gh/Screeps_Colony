import { Conduct } from "../conduct/Conduct";
import { EventReader } from "../conduct/EventReader";
import { Rules } from "../conduct/Rules";
import { Tuning } from "../config/Tuning";
import { RoomView } from "./RoomView";

// What the bot remembers about rooms it does not own: their sources, who
// holds them, who else works there, and whether armed enemies were seen.
// Outposts are chosen from these notes, so a room nobody has looked at is
// never used.
export class Intel {
  static all(): { [room: string]: RoomIntelMemory } {
    if (!Memory.intel) Memory.intel = {};
    return Memory.intel;
  }

  static of(room: string): RoomIntelMemory | undefined {
    return Intel.all()[room];
  }

  // Note down what can be seen in a room right now. Safe to call more than
  // once a tick: the second call changes nothing.
  static observe(room: Room): RoomIntelMemory {
    const notes = Intel.all();
    const old = notes[room.name];
    if (old && old.at === Game.time) return old;

    const view = RoomView.of(room);
    const players = new Set<string>();
    let danger = false;
    for (const creep of view.hostiles) {
      const owner = creep.owner.username;
      if (Rules.isProtectedNpc(owner)) continue;
      const armed = Rules.offensiveParts(creep.body.map((p) => p.type)) > 0;
      if (Rules.isNpcEnemy(owner)) {
        if (armed) danger = true;
        continue;
      }
      players.add(owner);
      // An armed creep of a player who has attacked us before is a threat
      // to workers. A Neutral player's armed creep is not: workers carry on.
      if (armed && Conduct.isHostile(owner)) danger = true;
    }
    // An attack on our creeps here is a hostile act like any other.
    for (const act of EventReader.hostileActs(room, false)) {
      Conduct.record(act.player, room.name, act.what, act.kind);
      danger = true;
    }

    const controller = room.controller;
    const intel: RoomIntelMemory = {
      at: Game.time,
      sources: view.sources.map((s) => ({
        id: s.id,
        x: s.pos.x,
        y: s.pos.y,
        spots: view.spotsAt(s),
        capacity: s.energyCapacity,
      })),
      lairs: view.structures.filter((s) => s.structureType === STRUCTURE_KEEPER_LAIR).length,
      core: view.structures.some((s) => s.structureType === STRUCTURE_INVADER_CORE),
      others: [...players].sort(),
    };
    if (controller?.owner) intel.owner = controller.owner.username;
    if (controller?.reservation) {
      intel.reserver = controller.reservation.username;
      intel.resv = controller.reservation.ticksToEnd;
    }
    if (controller) intel.ctrl = { x: controller.pos.x, y: controller.pos.y };
    if (danger) intel.danger = Game.time + Tuning.REMOTE_AVOID_TICKS;
    else if (old?.danger !== undefined && old.danger > Game.time) intel.danger = old.danger;
    notes[room.name] = intel;
    return intel;
  }

  static unsafe(room: string): boolean {
    const danger = Intel.of(room)?.danger;
    return danger !== undefined && danger > Game.time;
  }
}
