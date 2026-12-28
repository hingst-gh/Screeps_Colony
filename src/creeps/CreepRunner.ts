import { BlockedWay } from "../movement/BlockedWay";
import { Pockets, type Side } from "../movement/Pockets";
import { Mover } from "../movement/Mover";
import { RoomCosts } from "../movement/RoomCosts";
import { SafeRoute } from "../world/SafeRoute";
import { NukeShelter } from "../defense/NukeShelter";
import { Tuning } from "../config/Tuning";
import { CpuAccount } from "../kernel/CpuAccount";
import { Logger } from "../kernel/Logger";

type Outcome = "done" | "busy";

// Carries out every creep's current task. Processes decide what a creep
// should do and write a task into its memory; this class does the doing.
//
// It runs every tick after the processes, whatever the CPU situation, so
// creeps keep working on their last orders even on a tick when the deciding
// processes were skipped. When a task is finished, or its target no longer
// exists, the task is deleted and the creep's process gives it a new one.
export class CreepRunner {
  private static resume = 0; // where to start when the last tick ran out of CPU
  private static warned = -Infinity;
  static cutShort = 0; // ticks on which some creeps had to wait for CPU

  static runAll(): void {
    let before = Game.cpu.getUsed();
    // The game stops the bot dead when a tick uses more than it may
    // (the limit plus what is in the bucket, 500 at most), and what the
    // bot changed in Memory that tick is then lost. So with the end in
    // sight the remaining creeps keep their tasks for next tick, and
    // next tick starts with them.
    const hardLimit = Game.cpu.tickLimit;
    const creeps = Object.values(Game.creeps);
    const first = CreepRunner.resume > 0 && CreepRunner.resume < creeps.length ? CreepRunner.resume : 0;
    CreepRunner.resume = 0;
    for (let n = 0; n < creeps.length; n++) {
      const creep = creeps[(first + n) % creeps.length];
      const role = creep.memory.role ?? "idle";
      CpuAccount.head(role);
      // A nuke about to land on its room: out, and the task waits.
      if (!creep.spawning && NukeShelter.handle(creep)) continue;
      if (creep.spawning || !creep.memory.task) continue;
      if (hardLimit !== undefined && before > hardLimit - Tuning.CPU_TICK_RESERVE) {
        CreepRunner.resume = (first + n) % creeps.length;
        CreepRunner.cutShort++;
        if (Game.time - CreepRunner.warned >= Tuning.CPU_CUT_WARN_TICKS) {
          CreepRunner.warned = Game.time;
          Logger.warn("Creeps", `Out of CPU for this tick (${before.toFixed(0)} of ${hardLimit}): ${creeps.length - n} creeps wait a tick. cpu() shows where it goes.`);
        }
        break;
      }
      try {
        if (CreepRunner.run(creep, creep.memory.task) === "done") delete creep.memory.task;
      } catch (error) {
        // One creep's bad task must not stop the others.
        Logger.error("Creeps", `${creep.name} failed its ${creep.memory.task?.t} task: ${String(error)}`);
        delete creep.memory.task;
      }
      // What it cost, booked to its colony and its kind (see cpu()).
      const after = Game.cpu.getUsed();
      CpuAccount.add("room", creep.memory.colony ?? creep.pos.roomName, after - before);
      CpuAccount.add("role", role, after - before);
      before = after;
    }
    // Every creep has said where it wants to be; now they step, with
    // each other in view (see movement/Mover.ts).
    before = Game.cpu.getUsed();
    Mover.settle();
    CpuAccount.add("part", "walking", Game.cpu.getUsed() - before);
  }

  // Which edge of its room a position is on, as the game numbers exits
  // (1 top, 3 right, 5 bottom, 7 left), or nothing when it is inside.
  static edgeOf(p: { x: number; y: number }): "1" | "3" | "5" | "7" | undefined {
    return p.y === 0 ? "1" : p.x === 49 ? "3" : p.y === 49 ? "5" : p.x === 0 ? "7" : undefined;
  }

  // The tiles one step into the room from an edge tile, straight in first.
  static inward(p: { x: number; y: number }, side: "1" | "3" | "5" | "7"): Array<{ x: number; y: number; direction: number }> {
    const dx = side === "7" ? 1 : side === "3" ? -1 : 0;
    const dy = side === "1" ? 1 : side === "5" ? -1 : 0;
    const steps = dx === 0 ? [[0, dy], [-1, dy], [1, dy]] : [[dx, 0], [dx, -1], [dx, 1]];
    const direction = (x: number, y: number): number => (y < 0 ? (x < 0 ? 8 : x > 0 ? 2 : 1) : y > 0 ? (x < 0 ? 6 : x > 0 ? 4 : 5) : x < 0 ? 7 : 3);
    return steps
      .map(([sx, sy]) => ({ x: p.x + sx, y: p.y + sy, direction: direction(sx, sy) }))
      .filter((t) => t.x >= 1 && t.x <= 48 && t.y >= 1 && t.y <= 48);
  }

  // One step off an edge tile into the room: onto open ground, and
  // where possible onto a tile no creep stands on.
  private static stepIn(creep: Creep, side: "1" | "3" | "5" | "7"): void {
    const terrain = Game.map.getRoomTerrain(creep.pos.roomName);
    const open = CreepRunner.inward(creep.pos, side).filter((t) => terrain.get(t.x, t.y) !== TERRAIN_MASK_WALL);
    const free = open.find((t) => new RoomPosition(t.x, t.y, creep.pos.roomName).lookFor(LOOK_CREEPS).length === 0) ?? open[0];
    if (free) creep.move(free.direction as DirectionConstant);
  }

  // The edge of `via` a creep on this task leaves it by: the one toward
  // the room after it on its way. None when `via` is where it is going.
  private static onward(creep: Creep, task: TaskMemory, via: string): Side | undefined {
    if (!task.room || via === task.room || Memory.pockets?.[via] === undefined) return undefined;
    return Pockets.edgeTo(via, SafeRoute.next(via, task.room, creep.memory.role === "scout"));
  }

  // The tile of this room's edge to walk to on the way into `via`,
  // found once per room and kept with the task.
  private static exitToward(creep: Creep, task: TaskMemory, via: string): RoomPosition | undefined {
    const here = creep.pos.roomName;
    if (task.er !== here || task.ex === undefined || task.ey === undefined) {
      const side = creep.room.findExitTo(via);
      if (side !== FIND_EXIT_TOP && side !== FIND_EXIT_RIGHT && side !== FIND_EXIT_BOTTOM && side !== FIND_EXIT_LEFT) return undefined;
      // Not by an opening that is known to lead into a closed pocket
      // of the next room (movement/Pockets.ts).
      const out = String(side) as Side;
      const into = Pockets.opposite(out);
      const onward = CreepRunner.onward(creep, task, via);
      const last = Pockets.newest(via, into, onward);
      // RULE: when every opening into the next room is marked, the
      // marks are set aside, all but the one written last (so a creep
      // that has just backed out of a real pocket tries another opening
      // and not the same one). This room is not a pocket for that, and
      // nothing is written down about it. (Seen live: with all openings
      // ahead marked, the creep marked the opening behind it and walked
      // back; the room before did the same, and the marks spread room
      // by room until whole crews bounced on borders, 200 to 450
      // crossings each in 1,200 ticks.)
      const spot =
        creep.pos.findClosestByPath(side, { maxRooms: 1, ignoreCreeps: true, maxOps: Tuning.POCKET_SEARCH_OPS, filter: (p: RoomPosition) => !Pockets.shut(via, into, Pockets.along(out, p), onward) }) ??
        (last ? creep.pos.findClosestByPath(side, { maxRooms: 1, ignoreCreeps: true, maxOps: Tuning.POCKET_SEARCH_OPS, filter: (p: RoomPosition) => Pockets.along(out, p) < last.a || Pockets.along(out, p) > last.b }) : null) ??
        creep.pos.findClosestByPath(side, { maxRooms: 1, ignoreCreeps: true, maxOps: Tuning.POCKET_SEARCH_OPS });
      if (!spot) return undefined;
      task.er = here;
      task.ex = spot.x;
      task.ey = spot.y;
    }
    return new RoomPosition(task.ex, task.ey, here);
  }

  // A creep crossing a room found no way to the edge that leads on. If
  // it knows the tile it came in by, that opening is a pocket: write it
  // down and walk back out, to take another opening from the room before.
  private static backOut(creep: Creep, task: TaskMemory, want: string): boolean {
    const here = creep.pos.roomName;
    if (task.ir !== here || task.ix === undefined || task.iy === undefined) return false;
    const side = CreepRunner.edgeOf({ x: task.ix, y: task.iy });
    const onward = Pockets.edgeTo(here, want);
    // Never the edge it came in by: that one is plainly reachable.
    if (!side || !onward || onward === side) return false;
    const terrain = Game.map.getRoomTerrain(here);
    const opening = Pockets.opening(side, Pockets.along(side, { x: task.ix, y: task.iy }), (x, y) => terrain.get(x, y) === TERRAIN_MASK_WALL);
    Pockets.mark(here, side, opening, onward);
    delete task.er;
    Mover.go(creep, new RoomPosition(task.ix, task.iy, here), 0, { maxRooms: 1 });
    return true;
  }

  // In the goal room, but no walk inside it reaches the goal tile: the
  // part of the room it came into is cut off from the goal by rock or
  // walls, and the way leads out through a neighbouring room and back
  // in by another opening. (Seen live: a guard came into a corner whose
  // only way to the Invader ran through the room next door. Told to
  // walk to it, it stepped out, was sent back in, and bounced on the
  // border for 450 ticks.) The way round is laid once, and the creep
  // keeps to it until it is back inside. Returns true while it walks it.
  private static wayRound(creep: Creep, task: TaskMemory, goal: RoomPosition): boolean {
    const p = creep.pos;
    const clear = (): void => {
      delete task.dr;
      delete task.dx;
      delete task.dy;
      delete task.dl;
      delete task.dt;
    };
    if (task.dr !== undefined && task.dx !== undefined && task.dy !== undefined) {
      const out = new RoomPosition(task.dx, task.dy, task.dr);
      if (Game.time - (task.dt ?? 0) > Tuning.TRAVEL_ROUND_TICKS || (p.roomName !== task.room && p.roomName !== task.dr)) {
        clear();
        return false;
      }
      if (p.roomName === task.dr) {
        task.dl = true;
        // On the tile that carries it over it stands still.
        if (p.x !== out.x || p.y !== out.y) Mover.go(creep, out, 0, { maxRooms: 1 });
        return true;
      }
      if (task.dl) {
        // Back in the goal room, by the other opening.
        clear();
        return false;
      }
      Mover.go(creep, out, 0, { maxRooms: 2 });
      return true;
    }
    if (p.roomName !== task.room || task.ic === p.roomName) return false;
    task.ic = p.roomName;
    const range = Tuning.TRAVEL_ARRIVE_RANGE;
    const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
    const search = (rooms: number) =>
      PathFinder.search(
        p,
        { pos: goal, range },
        {
          maxRooms: rooms,
          maxOps: Tuning.MOVE_SEARCH_OPS * rooms,
          roomCallback: (name: string) => {
            if (name !== p.roomName && (rooms === 1 || !SafeRoute.passable(p.roomName, name) || status(name) !== status(p.roomName))) return false;
            return RoomCosts.of(name) ?? new PathFinder.CostMatrix();
          },
        },
      );
    if (!search(1).incomplete) return false;
    const wide = search(3);
    if (wide.incomplete) return false;
    // The last tile outside the goal room: stepping onto it carries
    // the creep back in.
    let last: RoomPosition | undefined;
    for (const step of wide.path) if (step.roomName !== task.room) last = step;
    if (!last) return false;
    task.dr = last.roomName;
    task.dx = last.x;
    task.dy = last.y;
    task.dt = Game.time;
    delete task.dl;
    Mover.go(creep, last, 0, { maxRooms: 2 });
    return true;
  }

  // A creep of the home room about to die of age takes no new load:
  // what it picks up now it dies with, and the energy is gone. (Seen
  // live: eleven home haulers died with 4,775 energy aboard in 1,800
  // ticks, nearly a full load each.) A hauler stops taking loads for
  // its last LAST_LOAD_TICKS; a worker only when it would first have
  // to walk to the energy. Remote crews have their own rule.
  private static readonly HOME_ROLES = ["hauler", "builder", "upgrader", "excessUpgrader", "pioneer"];
  private static lastLegs(creep: Creep, from: RoomPosition): boolean {
    if ((creep.ticksToLive ?? Infinity) >= Tuning.LAST_LOAD_TICKS) return false;
    const role = creep.memory.role;
    if (!role || !CreepRunner.HOME_ROLES.includes(role)) return false;
    return role === "hauler" || creep.pos.roomName !== from.roomName || creep.pos.getRangeTo(from) > 1;
  }

  static run(creep: Creep, task: TaskMemory): Outcome {
    if (task.t === "park") {
      // Walk to the waiting area and stand there. The process that parked
      // the creep replaces this task the moment it has real work.
      if (task.x === undefined || task.y === undefined) return "done";
      const spot = new RoomPosition(task.x, task.y, creep.memory.colony ?? creep.pos.roomName);
      if (creep.pos.roomName === spot.roomName && creep.pos.getRangeTo(spot) <= Tuning.PARKING_RANGE) return "done";
      Mover.go(creep, spot, Tuning.PARKING_RANGE);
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
      // On a way round through the room next door: nothing below may
      // turn it back at the border.
      if (task.dr !== undefined && CreepRunner.wayRound(creep, task, goal)) return "busy";
      // Further than next door: room by room along a way that avoids
      // Source Keepers, other players' rooms and zone walls.
      const via = p.roomName === task.room ? undefined : SafeRoute.next(p.roomName, task.room, creep.memory.role === "scout");
      // The search is held to this room and the next one. Left free, it
      // can pick a way round through a third room, step out toward it,
      // and be sent straight back: a creep bouncing on the border.
      // Arrived through a room it had entered from elsewhere: the way
      // through that room is open.
      if (p.roomName === task.room && task.ir !== undefined && task.ir !== p.roomName && task.ip !== undefined && task.ip !== p.roomName) {
        BlockedWay.clear(task.ir);
        delete task.ip;
      }
      if (p.roomName !== task.room) {
        const want = via ?? task.room;
        const side = CreepRunner.edgeOf(p);
        if (side) {
          // On an edge tile the creep has just been carried into this
          // room, or is about to be carried out of it. A path search
          // from here may open the room behind first and never reach
          // the one ahead, and a creep that then stands still is carried
          // back and forth for good. So: the room it wants lies beyond
          // this edge, and it lets itself be carried; any other edge,
          // and it steps into the room before anything else.
          const beyond = (Game.map.describeExits(p.roomName) as Record<string, string> | null)?.[side];
          // Unless that tile leads into a pocket of the room ahead:
          // then it steps in here too and takes another opening.
          if (beyond === want && !Pockets.shut(want, Pockets.opposite(side), Pockets.along(side, p), CreepRunner.onward(creep, task, want))) {
            creep.moveTo(new RoomPosition(25, 25, want), { range: 20, maxRooms: 2 });
          } else {
            if (beyond !== want) {
              // Came in from a room it had itself entered from elsewhere:
              // it got through that room, so the way there is open.
              if (beyond !== undefined && task.ir === beyond && task.ip !== undefined && task.ip !== p.roomName) BlockedWay.clear(beyond);
              if (task.ir !== p.roomName) task.ip = task.ir ?? beyond;
              task.ir = p.roomName;
              task.ix = p.x;
              task.iy = p.y;
            }
            CreepRunner.stepIn(creep, side);
          }
          return "busy";
        }
        // Held up: no further than two tiles for a while, and another
        // player's creep stands beside it. The room is written down as
        // shut, so that nothing more is sent this way for now.
        if (via) {
          const at = p.x * 50 + p.y;
          const far = task.sa === undefined || Math.max(Math.abs(Math.floor(task.sa / 50) - p.x), Math.abs((task.sa % 50) - p.y)) > 2;
          if (far || task.st === undefined) {
            task.sa = at;
            task.st = Game.time;
          } else if (Game.time - task.st >= Tuning.TRAVEL_BLOCKED_TICKS && Game.time % 10 === 0) {
            const blocker = (creep.room.find(FIND_HOSTILE_CREEPS) as Creep[]).find((c) => c.pos.getRangeTo(p) <= 2);
            if (blocker) BlockedWay.mark(p.roomName, blocker.owner.username);
          }
        }
        // Just carried into this room: is there a way from here to the
        // edge that leads on? Looked at once per room. If not, this is
        // a pocket, and the creep walks back out.
        if (task.ir === p.roomName && task.ic !== p.roomName) {
          const onward = creep.room.findExitTo(want);
          const open = onward === FIND_EXIT_TOP || onward === FIND_EXIT_RIGHT || onward === FIND_EXIT_BOTTOM || onward === FIND_EXIT_LEFT
            ? creep.pos.findClosestByPath(onward, { maxRooms: 1, ignoreCreeps: true, maxOps: Tuning.POCKET_SEARCH_OPS }) !== null
            : true;
          if (!open && CreepRunner.backOut(creep, task, want)) return "busy";
          task.ic = p.roomName;
        }
        // Next door to the goal the search below finds its own way over,
        // unless an opening into that room is known to be a pocket: the
        // search cannot see walls in a room nobody stands in.
        if (via && (via !== task.room || Memory.pockets?.[via] !== undefined)) {
          // Crossing a room on the way: straight to the nearest tile of
          // the edge that leads on, searched in this room alone.
          const exit = CreepRunner.exitToward(creep, task, via);
          if (exit) {
            // With a pocket known next door, the walk stays off the
            // edge until it is beside the chosen tile: a path along the
            // exit tiles would carry the creep over by the wrong opening.
            const out = CreepRunner.edgeOf(exit);
            const terrain = Game.map.getRoomTerrain(p.roomName);
            const inner = out && Memory.pockets?.[via] !== undefined && p.getRangeTo(exit) > 1
              ? CreepRunner.inward(exit, out).find((t) => terrain.get(t.x, t.y) !== TERRAIN_MASK_WALL)
              : undefined;
            if (inner) Mover.go(creep, new RoomPosition(inner.x, inner.y, p.roomName), 0, { maxRooms: 1 });
            else Mover.go(creep, exit, 0, { maxRooms: 1 });
          } else if (CreepRunner.backOut(creep, task, via)) return "busy";
          else Mover.go(creep, new RoomPosition(25, 25, via), 20, { maxRooms: 2 });
          return "busy";
        }
      }
      if (task.x !== undefined && task.y !== undefined && CreepRunner.wayRound(creep, task, goal)) return "busy";
      Mover.go(creep, goal, 1, { maxRooms: p.roomName === task.room ? 1 : 2 });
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
      Mover.go(creep, spot, 0);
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
            Mover.go(creep, spot, 0);
            if (creep.pos.isNearTo(source)) creep.harvest(source);
            return "busy";
          }
        }
        return CreepRunner.act(creep, creep.harvest(source), source, 1, "busy");
      }
      case "pickup": {
        const pile = target as Resource;
        if (creep.store.getFreeCapacity() === 0 || CreepRunner.lastLegs(creep, pile.pos)) return "done";
        return CreepRunner.act(creep, creep.pickup(pile), pile, 1, "done");
      }
      case "withdraw": {
        const from = target as StructureContainer;
        if (creep.store.getFreeCapacity() === 0 || from.store[RESOURCE_ENERGY] === 0 || CreepRunner.lastLegs(creep, from.pos)) return "done";
        // A task may name an amount (the link beside storage: only what
        // is beyond what goes on to the controller).
        if (task.n !== undefined) return CreepRunner.act(creep, creep.withdraw(from, RESOURCE_ENERGY, Math.max(1, Math.min(task.n, from.store[RESOURCE_ENERGY], creep.store.getFreeCapacity()))), from, 1, "done");
        return CreepRunner.act(creep, creep.withdraw(from, RESOURCE_ENERGY), from, 1, "done");
      }
      case "transfer": {
        const to = target as StructureSpawn;
        if (energy === 0 || to.store.getFreeCapacity(RESOURCE_ENERGY) === 0) return "done";
        if (task.n !== undefined) return CreepRunner.act(creep, creep.transfer(to, RESOURCE_ENERGY, Math.max(1, Math.min(task.n, energy, to.store.getFreeCapacity(RESOURCE_ENERGY)))), to, 1, "done");
        return CreepRunner.act(creep, creep.transfer(to, RESOURCE_ENERGY), to, 1, "done");
      }
      case "build": {
        if (energy === 0) return "done";
        const site = target as ConstructionSite;
        const result = creep.build(site);
        // The game refuses to build anything creeps cannot walk over
        // while a creep stands on its tile (engine: creeps.js build,
        // OBSTACLE_OBJECT_TYPES). Our own creep there, this one
        // included, steps off; the builder keeps the job.
        if (result === ERR_INVALID_TARGET && CreepRunner.SOLID.has(site.structureType)) {
          const standing = (site.pos.lookFor(LOOK_CREEPS) as Creep[]).filter((c) => c.my);
          if (standing.length === 0) return "done";
          for (const blocker of standing) CreepRunner.stepOff(blocker);
          return "busy";
        }
        return CreepRunner.act(creep, result, site, 3, "busy");
      }
      case "repair": {
        const structure = target as Structure;
        if (energy === 0 || structure.hits >= structure.hitsMax) return "done";
        // Mending a rampart under fire: from its own tile, out of the
        // enemy's reach, and from nowhere else.
        if (task.x !== undefined && task.y !== undefined && (creep.pos.x !== task.x || creep.pos.y !== task.y)) {
          Mover.go(creep, new RoomPosition(task.x, task.y, structure.pos.roomName), 0);
          return "busy";
        }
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
              Mover.go(creep, spot, 0);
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
          Mover.go(creep, controller.pos, 1);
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
        Mover.go(creep, away, 1);
        return "busy";
      }
      default:
        return "done";
    }
  }

  // Structures no creep can stand on. A site for one cannot be built
  // while a creep is on its tile.
  private static readonly SOLID = new Set<string>(["spawn", "extension", "link", "storage", "tower", "observer", "powerSpawn", "lab", "terminal", "nuker", "factory", "constructedWall"]);

  // One step onto a neighbouring tile that is open ground with nothing
  // solid on it, no site for something solid, and no creep.
  private static stepOff(creep: Creep): void {
    const terrain = Game.map.getRoomTerrain(creep.pos.roomName);
    const steps: Array<[number, number, DirectionConstant]> = [[0, -1, TOP], [1, -1, TOP_RIGHT], [1, 0, RIGHT], [1, 1, BOTTOM_RIGHT], [0, 1, BOTTOM], [-1, 1, BOTTOM_LEFT], [-1, 0, LEFT], [-1, -1, TOP_LEFT]];
    for (const [dx, dy, direction] of steps) {
      const x = creep.pos.x + dx;
      const y = creep.pos.y + dy;
      if (x < 1 || x > 48 || y < 1 || y > 48 || terrain.get(x, y) === TERRAIN_MASK_WALL) continue;
      const tile = new RoomPosition(x, y, creep.pos.roomName);
      if (tile.lookFor(LOOK_CREEPS).length > 0) continue;
      if (tile.lookFor(LOOK_STRUCTURES).some((s) => CreepRunner.SOLID.has(s.structureType) || (s.structureType === STRUCTURE_RAMPART && !(s as StructureRampart).my))) continue;
      if (tile.lookFor(LOOK_CONSTRUCTION_SITES).some((s) => CreepRunner.SOLID.has(s.structureType))) continue;
      creep.move(direction);
      return;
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
      Mover.go(creep, target.pos, range);
      return "busy";
    }
    if (result === OK) {
      // Working from an exit tile: the game carries the creep back over
      // the border next tick. It steps in while it works.
      const { x, y } = creep.pos;
      if (range > 1 && (x === 0 || y === 0 || x === 49 || y === 49)) Mover.go(creep, target.pos, range);
      return afterSuccess;
    }
    // Tired, or the source is empty for a moment: try again next tick.
    if (result === ERR_TIRED || result === ERR_BUSY || result === ERR_NOT_ENOUGH_RESOURCES) return "busy";
    return "done";
  }
}
