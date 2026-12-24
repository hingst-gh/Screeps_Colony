import { Tuning } from "../config/Tuning";
import { RoomView } from "../world/RoomView";
import { LabDesk } from "./LabDesk";

export type BoostAnswer = "working" | "done" | "failed";

// Boosting creeps in a colony's labs. Whoever wants a creep boosted
// calls `boost` every tick while the creep stands in the room, until
// the answer is "done" or "failed". The request is written into the
// colony's memory; the labs are stocked by the keeper (LabPlan.jobs),
// and the creep is walked to each lab in turn.
//
// A request holds labs back from making compounds, so it is given up
// after LAB_BOOST_HOLD_TICKS: other work is delayed by that much at
// most.
export class LabBoosts {
  // Can this room boost creeps at all right now? Under attack only its
  // own defenders may (`underAttack`): a squad for elsewhere waits.
  static ready(roomName: string, underAttack = false): boolean {
    const room = Game.rooms[roomName];
    const colony = Memory.colonies?.[roomName];
    if (!room?.controller?.my || !colony || (colony.threat >= 2 && !underAttack)) return false;
    if (!room.storage?.my) return false;
    return RoomView.of(room).structures.some((s) => s.structureType === STRUCTURE_LAB && (s as StructureLab).my);
  }

  static boost(creep: Creep, compounds: { [compound: string]: number }, underAttack = false): BoostAnswer {
    const roomName = creep.room.name;
    const colony = Memory.colonies?.[roomName];
    if (!colony || !LabBoosts.ready(roomName, underAttack)) return "failed";
    const all = (colony.boosts ??= {});
    const entry = (all[creep.name] ??= { at: Game.time, need: { ...compounds } });
    const done = (entry.done ??= []);
    const pending = Object.keys(entry.need).filter((c) => entry.need[c] > 0 && !done.includes(c)).sort();
    const finish = (answer: BoostAnswer): BoostAnswer => {
      delete all[creep.name];
      if (Object.keys(all).length === 0) delete colony.boosts;
      return answer;
    };
    if (pending.length === 0) return finish("done");
    if (Game.time - entry.at > Tuning.LAB_BOOST_HOLD_TICKS) return finish("failed");
    const desk = LabDesk.look(RoomView.of(creep.room), colony);
    if (!desk) return finish("failed");
    // Everything it still needs must be in the room.
    if (pending.some((c) => (desk.stock[c] ?? 0) < entry.need[c])) return finish("failed");

    // The first lab that is stocked for one of its compounds.
    let waitAt: StructureLab | undefined;
    for (const compound of pending) {
      const state = desk.states.find((l) => desk.boosts[l.id]?.compound === compound);
      if (!state) continue;
      const lab = desk.labs.find((l) => l.id === state.id)!;
      waitAt ??= lab;
      const energy = Math.ceil(entry.need[compound] / LAB_BOOST_MINERAL) * LAB_BOOST_ENERGY;
      if (state.mineral !== compound || state.amount < entry.need[compound] || state.energy < energy) continue;
      if (creep.pos.isNearTo(lab)) {
        if (lab.boostCreep(creep) === OK) done.push(compound);
      } else {
        creep.moveTo(lab, { reusePath: 5, range: 1, maxRooms: 1 });
      }
      return "working";
    }
    // Nothing stocked yet: wait beside the labs, out of the keeper's lane.
    if (waitAt && creep.pos.getRangeTo(waitAt) > 2) creep.moveTo(waitAt, { reusePath: 5, range: 2, maxRooms: 1 });
    return "working";
  }

  // Take the boosts off again, which gives back half the compounds as
  // a pile under the creep. The keeper does not collect those yet.
  static unboost(creep: Creep): BoostAnswer {
    if (!creep.body.some((p) => p.boost !== undefined)) return "done";
    if ((creep.ticksToLive ?? CREEP_LIFE_TIME) < Tuning.LAB_UNBOOST_LAST_TICKS) return "failed";
    const labs = RoomView.of(creep.room).structures.filter((s): s is StructureLab => s.structureType === STRUCTURE_LAB && (s as StructureLab).my);
    if (labs.length === 0) return "failed";
    const lab = labs.filter((l) => l.cooldown === 0).sort((a, b) => creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b))[0];
    if (!lab) return "working";
    if (!creep.pos.isNearTo(lab)) {
      creep.moveTo(lab, { reusePath: 5, range: 1, maxRooms: 1 });
      return "working";
    }
    return lab.unboostCreep(creep) === OK ? "done" : "working";
  }

  // Drop one creep's request.
  static cancel(colony: ColonyMemory, creep: string): void {
    if (!colony.boosts) return;
    delete colony.boosts[creep];
    if (Object.keys(colony.boosts).length === 0) delete colony.boosts;
  }

  // Requests of creeps that are gone, or that have waited too long.
  static tidy(colony: ColonyMemory): void {
    const all = colony.boosts;
    if (!all) return;
    for (const [name, entry] of Object.entries(all)) {
      if (!Game.creeps[name] || Game.time - entry.at > Tuning.LAB_BOOST_HOLD_TICKS + 10) delete all[name];
    }
    if (Object.keys(all).length === 0) delete colony.boosts;
  }
}
