import { KeeperWatch } from "../keepers/KeeperWatch";
import { SafeRoute } from "../world/SafeRoute";
import { Tuning } from "../config/Tuning";
import { Logger } from "../kernel/Logger";

type Outcome = "done" | "busy";

// Carries out every creep's current task. Processes decide what a creep
// should do and write a task into its memory; this class does the doing.
//
// Every route it searches goes round the reach of a live Source Keeper
// where it can (KeeperWatch.costs); that only does anything in a room
// with lairs.
//
// It runs every tick after the processes, whatever the CPU situation, so
// creeps keep working on their last orders even on a tick when the deciding
// processes were skipped. When a task is finished, or its target no longer
// exists, the task is deleted and the creep's process gives it a new one.
export class CreepRunner {
  static runAll(): void {
    for (const creep of Object.values(Game.creeps)) {
      if (creep.spawning || !creep.memory.task) continue;
      try {
        if (CreepRunner.run(creep, creep.memory.task) === "done") delete creep.memory.task;
      } catch (error) {
        // One creep's bad task must not stop the others.
        Logger.error("Creeps", `${creep.name} failed its ${creep.memory.task?.t} task: ${String(error)}`);
        delete creep.memory.task;
      }
    }
  }

  static run(creep: Creep, task: TaskMemory): Outcome {
    if (task.t === "park") {
      // Walk to the waiting area and stand there. The process that parked
      // the creep replaces this task the moment it has real work.
      if (task.x === undefined || task.y === undefined) return "done";
      const spot = new RoomPosition(task.x, task.y, creep.memory.colony ?? creep.pos.roomName);
      if (creep.pos.roomName === spot.roomName && creep.pos.getRangeTo(spot) <= Tuning.PARKING_RANGE) return "done";
      creep.moveTo(spot, { costCallback: KeeperWatch.costsFor(creep.pos.roomName), reusePath: 20, range: Tuning.PARKING_RANGE });
      return "busy";
    }
    if (task.t === "travel") {
      // Walk to another room. Finished once inside it and off the edge
      // tiles, where a creep that stands still is carried back out.
      if (!task.room) return "done";
      const p = creep.pos;
      const inside = p.roomName === task.room && p.x > 0 && p.x < 49 && p.y > 0 && p.y < 49;
      const goal = new RoomPosition(task.x ?? 25, task.y ?? 25, task.room);
      // With a tile named, keep going until close to it.
      const close = task.x === undefined || task.y === undefined || (inside && p.getRangeTo(goal) <= Tuning.TRAVEL_ARRIVE_RANGE);
      if (inside && close) return "done";
      // Further than next door: room by room along a way that avoids
      // Source Keepers, other players' rooms and zone walls.
      const via = p.roomName === task.room ? undefined : SafeRoute.next(p.roomName, task.room, creep.memory.role === "scout");
      // The search is held to this room and the next one. Left free, it
      // can pick a way round through a third room, step out toward it,
      // and be sent straight back: a creep bouncing on the border.
      if (via && via !== task.room) creep.moveTo(new RoomPosition(25, 25, via), { costCallback: KeeperWatch.costsFor(p.roomName, via), reusePath: 20, range: 20, maxRooms: 2 });
      else creep.moveTo(goal, { costCallback: KeeperWatch.costsFor(p.roomName, task.room), reusePath: 20, range: 1, maxRooms: p.roomName === task.room ? 1 : 2 });
      return "busy";
    }
    if (task.t === "drop") {
      // Put the energy down on one tile, so it lies in a single pile. If
      // another creep is standing there, the tile beside it will do.
      if (creep.store[RESOURCE_ENERGY] === 0 || task.x === undefined || task.y === undefined) return "done";
      const spot = new RoomPosition(task.x, task.y, task.room ?? creep.pos.roomName);
      const range = creep.pos.roomName === spot.roomName ? creep.pos.getRangeTo(spot) : Infinity;
      if (range === 0 || (range === 1 && spot.lookFor(LOOK_CREEPS).length > 0)) {
        creep.drop(RESOURCE_ENERGY);
        return "done";
      }
      creep.moveTo(spot, { costCallback: KeeperWatch.costsFor(creep.pos.roomName), reusePath: 10, range: 0 });
      return "busy";
    }
    const target = Game.getObjectById(task.id as Id<_HasId>) as unknown;
    if (!target) return "done";
    const energy = creep.store[RESOURCE_ENERGY];

    switch (task.t) {
      case "harvest": {
        const source = target as Source;
        if (creep.store.getFreeCapacity() === 0) return "done";
        // A drained source refills on a timer. Leave with what we have
        // rather than stand around; with nothing, there is nothing better.
        if (source.energy === 0 && energy > 0) return "done";
        const result = creep.harvest(source);
        // Two tiles away and still not beside it: every digging spot is
        // taken. Give up after a few ticks so the creep is given other work
        // (usually collecting what the creep on the spot has dug).
        if (result === ERR_NOT_IN_RANGE && creep.pos.getRangeTo(source) <= 2) {
          task.n = (task.n ?? 0) + 1;
          if (task.n > Tuning.HARVEST_BLOCKED_TICKS) return "done";
        } else {
          delete task.n;
        }
        return CreepRunner.act(creep, result, source, 1, "busy");
      }
      case "mine": {
        const source = target as Source;
        const onSpot = creep.pos.roomName === source.pos.roomName && creep.pos.x === task.x && creep.pos.y === task.y;
        if (task.x !== undefined && task.y !== undefined && !onSpot) {
          const spot = new RoomPosition(task.x, task.y, source.pos.roomName);
          const blocked = spot.lookFor(LOOK_CREEPS).length > 0;
          // Stand on the container when it is free; otherwise dig from wherever fits.
          if (!blocked) {
            creep.moveTo(spot, { costCallback: KeeperWatch.costsFor(creep.pos.roomName), reusePath: 10 });
            if (creep.pos.isNearTo(source)) creep.harvest(source);
            return "busy";
          }
        }
        return CreepRunner.act(creep, creep.harvest(source), source, 1, "busy");
      }
      case "pickup": {
        const pile = target as Resource;
        if (creep.store.getFreeCapacity() === 0) return "done";
        return CreepRunner.act(creep, creep.pickup(pile), pile, 1, "done");
      }
      case "withdraw": {
        const from = target as StructureContainer;
        if (creep.store.getFreeCapacity() === 0 || from.store[RESOURCE_ENERGY] === 0) return "done";
        return CreepRunner.act(creep, creep.withdraw(from, RESOURCE_ENERGY), from, 1, "done");
      }
      case "transfer": {
        const to = target as StructureSpawn;
        if (energy === 0 || to.store.getFreeCapacity(RESOURCE_ENERGY) === 0) return "done";
        return CreepRunner.act(creep, creep.transfer(to, RESOURCE_ENERGY), to, 1, "done");
      }
      case "build": {
        if (energy === 0) return "done";
        const site = target as ConstructionSite;
        return CreepRunner.act(creep, creep.build(site), site, 3, "busy");
      }
      case "repair": {
        const structure = target as Structure;
        if (energy === 0 || structure.hits >= structure.hitsMax) return "done";
        return CreepRunner.act(creep, creep.repair(structure), structure, 3, "busy");
      }
      case "upgrade": {
        if (energy === 0) return "done";
        const controller = target as StructureController;
        // A standard upgrader has a tile of its own, in reach of both the
        // controller and its container. It goes there and stays.
        if (task.x !== undefined && task.y !== undefined) {
          if (creep.pos.x !== task.x || creep.pos.y !== task.y) {
            const spot = new RoomPosition(task.x, task.y, controller.pos.roomName);
            if (spot.lookFor(LOOK_CREEPS).length === 0) {
              creep.moveTo(spot, { costCallback: KeeperWatch.costsFor(creep.pos.roomName), reusePath: 10 });
              creep.upgradeController(controller);
              return "busy";
            }
          }
          return CreepRunner.act(creep, creep.upgradeController(controller), controller, 3, "busy");
        }
        // Keep the controller signed with the bot's statement of conduct.
        // Signing needs the creep right beside it, so walk the last steps.
        if (controller.sign?.text !== Tuning.CONTROLLER_SIGN && creep.signController(controller, Tuning.CONTROLLER_SIGN) === ERR_NOT_IN_RANGE) {
          creep.upgradeController(controller);
          creep.moveTo(controller.pos, { costCallback: KeeperWatch.costsFor(creep.pos.roomName), reusePath: 10, range: 1 });
          return "busy";
        }
        return CreepRunner.act(creep, creep.upgradeController(controller), controller, 3, "busy");
      }
      case "reserve": {
        // Stand by another room's controller and keep it reserved.
        return CreepRunner.act(creep, creep.reserveController(target as StructureController), target as StructureController, 1, "busy");
      }
      case "claim": {
        // Take a controller nobody owns. Done when it is ours or refused.
        const controller = target as StructureController;
        if (controller.my) return "done";
        return CreepRunner.act(creep, creep.claimController(controller), controller, 1, "done");
      }
      case "attack": {
        const enemy = target as Creep;
        return CreepRunner.act(creep, creep.attack(enemy), enemy, 1, "busy");
      }
      case "flee": {
        // Step directly away from the threat until well clear of it.
        const threat = target as Creep;
        const range = creep.pos.getRangeTo(threat);
        if (creep.pos.roomName !== threat.pos.roomName || range >= Tuning.FLEE_SAFE_RANGE) return "done";
        const clamp = (v: number): number => Math.max(2, Math.min(47, v));
        const away = new RoomPosition(
          clamp(creep.pos.x + Math.sign(creep.pos.x - threat.pos.x || 1) * 6),
          clamp(creep.pos.y + Math.sign(creep.pos.y - threat.pos.y || 1) * 6),
          creep.pos.roomName,
        );
        creep.moveTo(away, { costCallback: KeeperWatch.costsFor(creep.pos.roomName), reusePath: 0 });
        return "busy";
      }
      default:
        return "done";
    }
  }

  // Common ending for every action: walk closer when out of range, carry on
  // when it worked, give the task up when the game refused it.
  private static act(
    creep: Creep,
    result: number,
    target: { pos: RoomPosition },
    range: number,
    afterSuccess: Outcome,
  ): Outcome {
    if (result === ERR_NOT_IN_RANGE) {
      creep.moveTo(target.pos, { costCallback: KeeperWatch.costsFor(creep.pos.roomName), reusePath: 10, range });
      return "busy";
    }
    if (result === OK) return afterSuccess;
    // Tired, or the source is empty for a moment: try again next tick.
    if (result === ERR_TIRED || result === ERR_BUSY || result === ERR_NOT_ENOUGH_RESOURCES) return "busy";
    return "done";
  }
}
