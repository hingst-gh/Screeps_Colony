import { KeeperWatch } from "../../keepers/KeeperWatch";
import { Raiders } from "../../season/Raiders";
import { Season } from "../../season/Season";
import { Thrift } from "../../kernel/Thrift";
import { ColonyStore } from "../../colony/ColonyStore";
import { Mover } from "../../movement/Mover";
import { Tuning } from "../../config/Tuning";
import { DepositChoice, DepositPlan } from "../../deposits/DepositPlan";
import { ExpansionPlan } from "../../expansion/ExpansionPlan";
import { Intel } from "../../world/Intel";
import { ColonyChild } from "./ColonyChild";

// Harvests deposits in the highway rooms near the colony (metal, silicon,
// biomass, mist), the second ingredient of everything the factory makes.
// One harvester at a time: it walks to the freshest deposit in reach,
// digs until it is full and carries the load home to storage.
export class DepositProcess extends ColonyChild {
  static readonly TYPE = "deposits";

  private static exits(room: string): string[] {
    return Object.values((Game.map.describeExits(room) as Record<string, string> | null) ?? {});
  }

  // Highway rooms within reach of a colony that is ready for deposits,
  // with their distance in rooms. Scouts keep these looked at.
  static highways(home: string): Map<string, number> {
    const room = Game.rooms[home];
    const found = new Map<string, number>();
    if (!room?.controller?.my || room.controller.level < Tuning.DEPOSIT_FROM_LEVEL || !room.storage) return found;
    const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
    // Through any room the game lets us into: the notes on each room
    // decide later whether it is safe to go.
    const reach = ExpansionPlan.reach(home, Tuning.DEPOSIT_RANGE, DepositProcess.exits, (name) => status(name) === status(home) && !(Intel.of(name)?.owner));
    for (const [name, distance] of reach) if (DepositPlan.isHighway(name)) found.set(name, distance);
    return found;
  }

  static scoutRooms(home: string): string[] {
    return [...DepositProcess.highways(home).keys()].sort();
  }

  run(): void {
    const view = this.view;
    if (!view) return;
    const home = this.roomName;
    const storage = view.storage;
    const level = view.room.controller?.level ?? 0;
    const lines: string[] = [];
    let why: string | undefined;
    if (level < Tuning.DEPOSIT_FROM_LEVEL || !storage) why = `deposits are worked from controller level ${Tuning.DEPOSIT_FROM_LEVEL}, with storage standing`;
    else if (this.colony.threat >= 2) why = "the room is under attack";
    else if (storage.store[RESOURCE_ENERGY] < Tuning.DEPOSIT_MIN_ENERGY) why = `storage holds under ${Tuning.DEPOSIT_MIN_ENERGY} energy`;
    else why = Thrift.refusal();

    const choices: DepositChoice[] = [];
    if (!why) {
      for (const [room, rooms] of DepositProcess.highways(home)) {
        const intel = Intel.of(room);
        if (!intel) {
          lines.push(`${room}: not looked at yet.`);
          continue;
        }
        for (const note of intel.dep ?? []) {
          if (note.until <= Game.time) continue;
          const shutUntil = (this.state.shut as { [id: string]: number } | undefined)?.[note.id];
          if (shutUntil !== undefined && shutUntil > Game.time) {
            lines.push(`${room}: ${note.type} left alone until tick ${shutUntil}, the highway raider stood by it.`);
            continue;
          }
          const choice = { room, rooms, note };
          // (Season only: every highway room has a lair, and its raider is
          // kept away from instead; season/Raiders.ts.)
          const refusal = DepositPlan.refusal(choice, Game.time, intel.lairs > 0 && !Season.on(), Intel.unsafe(room));
          if (refusal) lines.push(`${room}: ${note.type} left alone, ${refusal}.`);
          else choices.push(choice);
        }
      }
    }
    const best = DepositPlan.best(choices);
    if (best) {
      lines.push(`${best.room}: ${best.note.type}, ${best.rooms} rooms away, ${best.note.cd} ticks between digs. This one is worked.`);
      ColonyStore.request(home, {
        key: "deposit",
        role: "depositMiner",
        kind: "depositMiner",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_DEPOSIT,
        lead: 0,
        by: this.label,
        reason: `${best.note.type} deposit in ${best.room}, ${best.rooms} rooms away`,
      });
    }
    const summary = why ?? (best ? `working ${best.note.type} in ${best.room}` : "no deposit worth a trip is known");
    if (this.state.summary !== summary) this.decide(`Deposits: ${summary}`);
    this.state.summary = summary;
    this.state.lines = lines;

    for (const creep of ColonyStore.byRole(home, "depositMiner")) {
      if (creep.spawning) continue;
      if (!creep.memory.dep && best) creep.memory.dep = { id: best.note.id, room: best.room, x: best.note.x, y: best.note.y, n: best.rooms };
      this.direct(creep, storage);
    }
  }

  private direct(creep: Creep, storage: StructureStorage | undefined): void {
    const home = this.roomName;
    const here = creep.pos.roomName;
    let target = creep.memory.dep;
    if (here !== home && !creep.room.controller?.my && Game.time % 10 === 0) Intel.observe(creep.room);
    // Give the deposit up when it is gone, worn out, or enemies came.
    if (target && here === target.room) {
      const deposit = Game.getObjectById(target.id as Id<Deposit>);
      if (!deposit || deposit.lastCooldown > Tuning.DEPOSIT_MAX_COOLDOWN || Intel.unsafe(here)) {
        delete creep.memory.dep;
        target = undefined;
      }
    }
    // Season only: a raider close by is stepped away from, wherever the
    // creep is and whatever it was doing; it goes on when clear again.
    const found = Raiders.in(here);
    if (found) {
      const close = Raiders.near(creep.pos, found.raiders);
      if (close.length > 0) {
        delete creep.memory.task;
        const step = KeeperWatch.stepAway(creep, close, Raiders.STEP_AWAY_WITHIN + 1);
        if (step) creep.move(step);
        return;
      }
    }
    const back = DepositPlan.walk(target?.n ?? Tuning.DEPOSIT_RANGE);
    const step = DepositPlan.step(
      {
        used: creep.store.getUsedCapacity(),
        free: creep.store.getFreeCapacity(),
        work: creep.body.filter((p) => p.type === WORK).length,
        ticksToLive: creep.ticksToLive ?? CREEP_LIFE_TIME,
        home: here === home,
      },
      back,
      target !== undefined,
    );
    if (step === "retire") {
      this.decide(`${creep.name} is too old for another trip`);
      creep.memory.gone = "too old for another trip";
      creep.suicide();
      return;
    }
    if (step === "wait") return;
    if (step === "deliver") {
      delete creep.memory.task;
      if (!storage) return;
      const resource = (Object.keys(creep.store) as ResourceConstant[]).find((r) => creep.store[r] > 0);
      if (!resource) return;
      const result = creep.transfer(storage, resource);
      if (result === ERR_NOT_IN_RANGE) Mover.go(creep, storage, 1);
      else if (result === OK) this.state.brought = ((this.state.brought as number | undefined) ?? 0) + creep.store[resource];
      return;
    }
    if (step === "home") {
      const task = creep.memory.task;
      if (task?.t === "travel" && task.room === home) return;
      creep.memory.task = { t: "travel", id: "", room: home, x: storage?.pos.x, y: storage?.pos.y, by: this.label, why: "carrying its load home" };
      return;
    }
    // Dig.
    if (!target) return;
    if (here !== target.room) {
      const task = creep.memory.task;
      if (task?.t === "travel" && task.room === target.room) return;
      creep.memory.task = { t: "travel", id: "", room: target.room, x: target.x, y: target.y, by: this.label, why: "walking to the deposit" };
      return;
    }
    delete creep.memory.task;
    // Season only: with the raider or the node near the deposit it waits
    // where it stands, clear of the raider, until they have moved on.
    // Not for ever: after GIVE_UP_TICKS the deposit is left for SHUT_TICKS.
    const held = this.state.held as { id: string; since: number } | undefined;
    if (found && !Raiders.workable(target, found.raiders, found.nodes)) {
      if (held?.id !== target.id) this.state.held = { id: target.id, since: Game.time };
      else if (Game.time - held.since > Raiders.GIVE_UP_TICKS) {
        ((this.state.shut ??= {}) as { [id: string]: number })[target.id] = Game.time + Raiders.SHUT_TICKS;
        this.decide(`The deposit in ${target.room} is left for ${Raiders.SHUT_TICKS} ticks: the highway raider or the node it hunts stayed within ${Raiders.CLEAR_OF_DEPOSIT} tiles of it for ${Raiders.GIVE_UP_TICKS} ticks`);
        delete this.state.held;
        delete creep.memory.dep;
      }
      return;
    }
    if (held) delete this.state.held;
    const deposit = Game.getObjectById(target.id as Id<Deposit>);
    if (deposit && creep.harvest(deposit) === ERR_NOT_IN_RANGE) Mover.go(creep, deposit, 1);
  }

  override status(): string {
    return (this.state.summary as string | undefined) ?? "starting";
  }

  explain(): string[] {
    const lines = [`Deposits near ${this.roomName}: ${this.state.summary ?? "not looked yet"}. Brought home so far: ${this.state.brought ?? 0}.`];
    for (const line of (this.state.lines as string[] | undefined) ?? []) lines.push(`  ${line}`);
    lines.push(`Looks at highway rooms within ${Tuning.DEPOSIT_RANGE} rooms. One harvester at a time; a deposit is dropped once each dig waits more than ${Tuning.DEPOSIT_MAX_COOLDOWN} ticks. ${Season.on() ? "Season: a highway raider is kept away from by 5 tiles, and a deposit waits while the raider or the node is within 5 of it." : "Rooms with a keeper lair are never entered."}`);
    return lines;
  }
}
