import { ColonyStore } from "../../colony/ColonyStore";
import { Process } from "../../kernel/Process";
import { OperatorFacts, OperatorPlan, POWER_RULES, Pwr } from "../../power/OperatorPlan";
import { PowerTuning } from "../../power/PowerTuning";

const OPS: RESOURCE_OPS = "ops";
const POWER: RESOURCE_POWER = "power";

// Directs our own power creeps (operators). Each has a home room with a
// power spawn: it is spawned there, renews its life there, makes ops and
// uses its powers on that room. It only works in rooms the owner has
// opened with powerRoom(), because switching power on in a room cannot
// be undone. Creating and upgrading operators is the owner's step too:
// see power() in the console.
export class OperatorProcess extends Process {
  static readonly TYPE = "operators";

  // Our rooms that have a power spawn, highest level and oldest first.
  static rooms(): string[] {
    return Object.values(Game.rooms)
      .filter((room) => room.controller?.my && OperatorProcess.powerSpawn(room) !== undefined)
      .map((room) => room.name)
      .sort();
  }

  static powerSpawn(room: Room): StructurePowerSpawn | undefined {
    return room.find(FIND_STRUCTURES).find((s) => s.structureType === "powerSpawn" && (s as StructurePowerSpawn).my) as StructurePowerSpawn | undefined;
  }

  // Armed creeps of players outside the league.
  private static foes(room: Room): Creep[] {
    return room.find(FIND_HOSTILE_CREEPS).filter((c) => Memory.players?.[c.owner.username]?.league !== true && c.body.some((p) => p.type === "attack" || p.type === "ranged_attack"));
  }

  private static ticks(thing: { effects?: RoomObjectEffect[] }, power: number): number {
    return thing.effects?.find((e) => e.effect === power)?.ticksRemaining ?? 0;
  }

  run(): void {
    const creeps = Object.values(Game.powerCreeps ?? {});
    const said: { [name: string]: string } = {};
    if (creeps.length === 0) {
      this.state.said = said;
      this.sleep(100);
      return;
    }
    const notes = (Memory.operators ??= {});
    const open = Memory.powerRooms ?? [];
    const rooms = OperatorProcess.rooms();
    for (const pc of creeps) {
      const note = (notes[pc.name] ??= {});
      // A home that is no longer ours, or lost its power spawn, is given up.
      if (note.home && !rooms.includes(note.home)) delete note.home;
      if (!note.home) {
        const taken = new Set(Object.values(notes).map((n) => n.home));
        note.home = rooms.find((r) => !taken.has(r));
      }
      said[pc.name] = this.direct(pc, note.home, open);
    }
    for (const name of Object.keys(notes)) if (!Game.powerCreeps[name]) delete notes[name];
    this.state.said = said;
  }

  // One operator's tick. Returns what it is doing, for explain().
  private direct(pc: PowerCreep, home: string | undefined, open: string[]): string {
    if (!home) return "waiting: no room of ours with a power spawn is without an operator";
    const room = Game.rooms[home];
    const spawn = room ? OperatorProcess.powerSpawn(room) : undefined;
    if (!room || !spawn) return `waiting: ${home} cannot be seen or has no power spawn`;
    if (!open.includes(home)) return `waiting for powerRoom("${home}"): it will not switch power on in a room without your word`;
    if (pc.ticksToLive === undefined) {
      // Not in the world. After a death the game makes it wait 8 hours.
      if (pc.spawnCooldownTime !== undefined && pc.spawnCooldownTime > Date.now()) return `waiting to be spawned again after its death (${Math.ceil((pc.spawnCooldownTime - Date.now()) / 60000)} minutes)`;
      const result = pc.spawn(spawn);
      if (result === OK) this.decide(`${pc.name} spawned at the power spawn of ${home}`);
      return result === OK ? `spawning in ${home}` : `could not be spawned in ${home} (code ${result})`;
    }
    if (!pc.room || pc.room.name !== home) {
      pc.moveTo(spawn, { reusePath: 20, range: 1 });
      return `walking home to ${home}`;
    }
    // Life first: an operator that dies is gone for 8 hours.
    if (pc.ticksToLive < PowerTuning.OPERATOR_RENEW_AT) {
      if (pc.renew(spawn) === ERR_NOT_IN_RANGE) pc.moveTo(spawn, { reusePath: 10, range: 1 });
      return "renewing its life at the power spawn";
    }
    const controller = room.controller;
    if (controller && !controller.isPowerEnabled) {
      if (pc.enableRoom(controller) === ERR_NOT_IN_RANGE) pc.moveTo(controller, { reusePath: 10, range: 1 });
      return `switching power on in ${home}`;
    }
    const storage = room.storage?.my ? room.storage : undefined;
    // An operator that dies is gone for 8 hours. Under attack it keeps
    // away from armed enemies: it steps back toward storage, and uses
    // only what it can reach without walking toward them.
    const foe = ColonyStore.of(home).threat >= 2 ? OperatorProcess.foes(room).find((f) => pc.pos.getRangeTo(f) <= PowerTuning.OPERATOR_SAFE_RANGE) : undefined;
    if (foe && storage) pc.moveTo(storage, { reusePath: 0, range: 1 });
    const choice = OperatorPlan.choose(this.facts(pc, room, spawn, storage));
    if (choice) {
      const target = choice.target ? (Game.getObjectById(choice.target as Id<Structure>) as RoomObject | null) : undefined;
      if (choice.target && !target) return "its target is gone";
      const range = POWER_RULES[choice.power].range;
      const far = target !== undefined && target !== null && range !== undefined && pc.pos.getRangeTo(target) > range;
      if (far && foe) return `stepping back from ${foe.owner.username}'s creep`;
      if (far && target) pc.moveTo(target, { reusePath: 10, range });
      else {
        const result = pc.usePower(choice.power as PowerConstant, target ?? undefined);
        if (result === OK) this.state.used = ((this.state.used as number | undefined) ?? 0) + 1;
      }
      return choice.why;
    }
    if (foe) return `stepping back from ${foe.owner.username}'s creep`;
    // Nothing to use: keep the ops at a sensible number and wait by storage.
    if (storage) {
      const ops = pc.store[OPS] ?? 0;
      const near = pc.pos.getRangeTo(storage) <= 1;
      if (ops > PowerTuning.OPS_CARRY_MAX || (pc.store.getFreeCapacity() === 0 && ops > PowerTuning.OPS_CARRY_MIN)) {
        const spare = ops - Math.min(PowerTuning.OPS_CARRY_MAX, Math.floor(pc.store.getCapacity() / 2));
        if (!near) pc.moveTo(storage, { reusePath: 10, range: 1 });
        else if (spare > 0) pc.transfer(storage, OPS, spare);
        return "putting spare ops into storage";
      }
      if (ops < PowerTuning.OPS_CARRY_MIN && (storage.store[OPS] ?? 0) > 0) {
        if (!near) pc.moveTo(storage, { reusePath: 10, range: 1 });
        else pc.withdraw(storage, OPS, Math.min(PowerTuning.OPS_FETCH, storage.store[OPS] ?? 0, pc.store.getFreeCapacity()));
        return "fetching ops from storage";
      }
      if (pc.pos.getRangeTo(storage) > 3) pc.moveTo(storage, { reusePath: 20, range: 2 });
    }
    return "waiting for a power to come off its cooldown or for something to need one";
  }

  private facts(pc: PowerCreep, room: Room, powerSpawn: StructurePowerSpawn, storage: StructureStorage | undefined): OperatorFacts {
    const colony = ColonyStore.of(room.name);
    const structures = room.find(FIND_STRUCTURES);
    const ticks = OperatorProcess.ticks;
    const powers: OperatorFacts["powers"] = {};
    for (const [id, p] of Object.entries(pc.powers)) powers[Number(id)] = { level: p.level, cooldown: p.cooldown ?? 0 };
    const spawns = structures.filter((s) => s.structureType === "spawn" && (s as StructureSpawn).my) as StructureSpawn[];
    const waiting = Object.values(colony.spawn).filter((w) => Game.time - w.tick <= 5).reduce((sum, w) => sum + Math.max(0, w.want - ColonyStore.creeps(room.name).filter((c) => c.memory.req === w.key).length), 0);
    // The weakest of our ramparts with an attacker in reach of it.
    let rampart: OperatorFacts["rampart"];
    if (colony.threat >= 2 && (powers[Pwr.FORTIFY]?.level ?? 0) > 0) {
      const foes = room.find(FIND_HOSTILE_CREEPS).filter((c) => Memory.players?.[c.owner.username]?.league !== true);
      const hit = (structures.filter((s) => s.structureType === "rampart" && (s as StructureRampart).my) as StructureRampart[])
        .filter((r) => foes.some((f) => f.pos.getRangeTo(r) <= 3))
        .sort((a, b) => a.hits - b.hits)[0];
      if (hit) rampart = { id: hit.id, ticks: ticks(hit, Pwr.FORTIFY) };
    }
    // The factory, and whether the room holds what a level 1 good needs.
    const works = structures.find((s) => s.structureType === "factory" && (s as StructureFactory).my) as StructureFactory | undefined;
    const held = (resource: string): number => [storage, room.terminal, works].reduce((sum, s) => sum + ((s?.store as unknown as Record<string, number> | undefined)?.[resource] ?? 0), 0);
    const factory: OperatorFacts["factory"] = works
      ? {
          id: works.id,
          ticks: ticks(works, Pwr.OPERATE_FACTORY),
          level: works.level ?? 0,
          wanted: PowerTuning.FACTORY_INPUTS.some((r) => held(r) >= PowerTuning.FACTORY_INPUT_MIN),
          allowed: (Memory.powerFactories ?? []).includes(room.name),
        }
      : undefined;
    return {
      factory,
      powers,
      ops: pc.store[OPS] ?? 0,
      free: pc.store.getFreeCapacity(),
      threat: colony.threat,
      sources: room.find(FIND_SOURCES).map((s) => ({ id: s.id, ticks: ticks(s, Pwr.REGEN_SOURCE) })),
      towers: structures.filter((s) => s.structureType === "tower" && (s as StructureTower).my).map((s) => ({ id: s.id, ticks: ticks(s, Pwr.OPERATE_TOWER) })),
      spawns: spawns.map((s) => ({ id: s.id, ticks: ticks(s, Pwr.OPERATE_SPAWN), busy: s.spawning !== null && s.spawning !== undefined })),
      backlog: waiting,
      fill: room.energyCapacityAvailable > 0 ? room.energyAvailable / room.energyCapacityAvailable : 1,
      storage: storage ? { id: storage.id, energy: storage.store[RESOURCE_ENERGY] ?? 0, share: storage.store.getUsedCapacity() / Math.max(1, storage.store.getCapacity()), ticks: ticks(storage, Pwr.OPERATE_STORAGE) } : undefined,
      labs: (structures.filter((s) => s.structureType === "lab" && (s as StructureLab).my) as StructureLab[]).map((l) => ({ id: l.id, ticks: ticks(l, Pwr.OPERATE_LAB), busy: (l.cooldown ?? 0) > 0 })),
      rampart,
      powerSpawn: { id: powerSpawn.id, ticks: ticks(powerSpawn, Pwr.OPERATE_POWER), power: powerSpawn.store[POWER] ?? 0 },
    };
  }

  override status(): string {
    const said = (this.state.said as { [name: string]: string } | undefined) ?? {};
    const names = Object.keys(said);
    return names.length === 0 ? "no power creeps" : `${names.length} operator${names.length === 1 ? "" : "s"}`;
  }

  explain(): string[] {
    const said = (this.state.said as { [name: string]: string } | undefined) ?? {};
    const lines = [`Operators (our power creeps): ${Object.keys(said).length}. Powers used so far: ${this.state.used ?? 0}.`];
    for (const name of Object.keys(said).sort()) {
      const pc = Game.powerCreeps?.[name];
      lines.push(`  ${name}, level ${pc?.level ?? "?"}, home ${Memory.operators?.[name]?.home ?? "none"}: ${said[name]}.`);
    }
    lines.push('Creating and upgrading operators spends account power levels for good, so the bot never does it: power() in the console shows the next step and the command for it. An operator works only in a room opened with powerRoom("ROOM").');
    return lines;
  }
}
