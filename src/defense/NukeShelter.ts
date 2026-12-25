import { Tuning } from "../config/Tuning";
import { Mover } from "../movement/Mover";
import { Intel } from "../world/Intel";

// A nuke kills every creep in the room it lands in. In the last
// NUKE_LEAVE_TICKS before a landing the colony's creeps walk to a room
// next door and wait there; those already outside do not go back in.
// They take up their work again by themselves once the nuke has landed.
export class NukeShelter {
  // Is the room's first landing close enough that creeps should be out?
  static due(colony: ColonyMemory | undefined, now: number): boolean {
    const nuke = colony?.nuke;
    if (!nuke) return false;
    const left = nuke.land - now;
    return left <= Tuning.NUKE_LEAVE_TICKS && left >= -Tuning.NUKE_RETURN_TICKS;
  }

  // The room next door to wait in: one nobody else owns, if there is one.
  static room(home: string): string | undefined {
    const exits = Object.values(Game.map.describeExits(home) ?? {}) as string[];
    const free = exits.filter((name) => {
      const owner = Intel.of(name)?.owner;
      return owner === undefined || Game.rooms[name]?.controller?.my === true;
    });
    return (free.length > 0 ? free : exits).sort()[0];
  }

  // Called for every creep before its task. True when the creep was
  // given its orders here and its task must wait.
  static handle(creep: Creep): boolean {
    const home = creep.memory.colony;
    if (!home || !NukeShelter.due(Memory.colonies?.[home], Game.time)) return false;
    if (creep.pos.roomName === home) {
      const to = NukeShelter.room(home);
      if (!to) return false;
      Mover.go(creep, new RoomPosition(25, 25, to), 20);
      return true;
    }
    // Outside: carry on, unless the task leads back into the room.
    const task = creep.memory.task;
    if (!task) return false;
    const target = task.id ? (Game.getObjectById(task.id as Id<_HasId>) as { pos?: RoomPosition } | null) : null;
    if (task.room !== home && target?.pos?.roomName !== home) return false;
    // Off the border tiles, so it is not carried back in.
    const { x, y } = creep.pos;
    if (x < 2 || y < 2 || x > 47 || y > 47) Mover.go(creep, new RoomPosition(25, 25, creep.pos.roomName), 20);
    return true;
  }
}
