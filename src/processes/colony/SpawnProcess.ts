import { ColonyStore } from "../../colony/ColonyStore";
import { SpawnChoice } from "../../colony/SpawnChoice";
import { SpawnLedger } from "../../colony/SpawnLedger";
import { Tuning } from "../../config/Tuning";
import { Logger } from "../../kernel/Logger";
import { Lifecycle } from "../../creeps/Lifecycle";
import { ColonyChild } from "./ColonyChild";

// Runs the colony's spawns. Other processes leave standing wishes ("keep 2
// haulers alive"); this process compares wishes with the creeps that exist
// and builds whatever is most important and missing.
export class SpawnProcess extends ColonyChild {
  static readonly TYPE = "spawn";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = this.roomName;
    ColonyStore.dropStaleRequests(room);

    // The books: what this room's own sources gave this tick. A source's
    // energy only goes down by being dug; going up is its refill.
    const ledger = ColonyStore.ledger(room);
    const before = (this.state.sources as Record<string, number> | undefined) ?? {};
    const after: Record<string, number> = {};
    for (const source of view.sources) {
      after[source.id] = source.energy;
      const dug = (before[source.id] ?? source.energy) - source.energy;
      if (dug > 0) SpawnLedger.harvested(ledger, dug);
    }
    this.state.sources = after;

    // This colony's creeps, and those its spawn made for another colony
    // (settlers): they fill wishes here although they work elsewhere.
    const creeps = ColonyStore.made(room);
    // Emergency: nobody left who can bring energy to the spawn. Without
    // this wish the colony would wait forever for energy that never comes.
    // (Counted among all living creeps, including ones about to die of age.)
    const carriers = ColonyStore.creeps(room).filter(
      (c) => c.memory.role === "pioneer" || c.memory.role === "hauler",
    ).length;
    if (carriers === 0) {
      ColonyStore.request(room, {
        key: "pioneer",
        role: "pioneer",
        kind: "worker",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_EMERGENCY,
        by: this.label,
        reason: "nobody is left who can carry energy to the spawn",
      });
    }

    const requests = Object.values(this.colony.spawn);
    const alive: Record<string, number> = {};
    const keyOf = (creep: Creep): string => creep.memory.req ?? creep.memory.role ?? "idle";
    const leadOf = (creep: Creep): number => this.colony.spawn[keyOf(creep)]?.lead ?? Lifecycle.lead(creep.body.map((p) => p.type), Tuning.REPLACE_DEFAULT_DISTANCE);
    // Those that will be replaced wait their turn at the spawn too.
    const lined = creeps.filter((c) => !c.spawning && c.ticksToLive !== undefined && this.colony.spawn[keyOf(c)] !== undefined);
    const held = view.spawns.reduce((sum, s) => sum + (s.spawning?.remainingTime ?? 0), 0);
    const turns = Lifecycle.queue(lined.map((c) => ({ ttl: c.ticksToLive!, lead: leadOf(c), parts: c.body.length })), held, view.spawns.length, Tuning.REPLACE_QUEUE_MAX_TICKS);
    // Kept where every process reads it (Lifecycle.counts), so that a
    // process counting its own crew agrees with this count.
    const turn = new Map(lined.map((c, i) => [c.name, turns[i]]));
    for (const creep of creeps) Lifecycle.setWait(creep.name, turn.get(creep.name) ?? 0);
    if (Game.time % Tuning.REPLACE_WAIT_PRUNE_TICKS === 0) Lifecycle.forget((name) => Game.creeps[name] !== undefined);
    for (const creep of creeps) {
      const key = keyOf(creep);
      // A creep close to dying of age no longer counts, so that its
      // replacement is built and on its way before the job falls vacant.
      if (Lifecycle.counts(creep, leadOf(creep))) alive[key] = (alive[key] ?? 0) + 1;
    }

    const waiting = this.state.waiting as { key: string; since: number; filled?: boolean } | undefined;
    const lines: string[] = [];
    let energy = view.room.energyAvailable;

    // A creep in the making when a nuke lands is lost, and one made just
    // before has to walk straight out. Nothing new is started then.
    const nuke = this.colony.nuke;
    const holding = nuke !== undefined && nuke.land - Game.time <= Tuning.NUKE_LEAVE_TICKS + Tuning.NUKE_SPAWN_HOLD && nuke.land >= Game.time;
    for (const spawn of view.spawns) {
      if (holding && !spawn.spawning) {
        lines.push(`${spawn.name} makes nothing: a nuke lands here in ${nuke!.land - Game.time} ticks`);
        continue;
      }
      if (spawn.spawning) {
        lines.push(`${spawn.name} is making ${spawn.spawning.name} (${spawn.spawning.remainingTime} ticks left)`);
        continue;
      }
      const top = requests.filter((r) => (alive[r.key] ?? 0) < r.want).sort((a, b) => b.priority - a.priority)[0];
      const waited = top && waiting?.key === top.key ? Game.time - waiting.since : 0;
      const decision = SpawnChoice.pick(requests, alive, energy, view.room.energyCapacityAvailable, waited, waiting?.key === top?.key && waited > 0 && !waiting?.filled);

      if (decision.action === "none") {
        lines.push(`${spawn.name} is idle: every wish is filled`);
        delete this.state.waiting;
        continue;
      }
      const request = decision.request;
      if (decision.action === "wait") {
        if (waiting?.key !== request.key) this.state.waiting = { key: request.key, since: Game.time };
        lines.push(`${spawn.name} is waiting to make a ${request.role}: ${decision.reason}`);
        continue;
      }

      const name = `${request.role}_${Game.time}_${spawn.name.slice(-1)}`;
      const memory: CreepMemory = { ...request.memory, colony: request.for ?? room, role: request.role, req: request.key };
      if (request.for && request.for !== room) memory.from = room;
      const result = spawn.spawnCreep(decision.body, name, { memory });
      if (result === OK) {
        alive[request.key] = (alive[request.key] ?? 0) + 1;
        energy -= decision.body.length > 0 ? this.costOf(decision.body) : 0;
        // A small creep made while the top wish waits: that wish goes on
        // waiting, and gets no second one.
        if (decision.fill && waiting?.key === decision.fill.key) waiting.filled = true;
        else delete this.state.waiting;
        SpawnLedger.spawned(ledger, SpawnLedger.job(request.key, request.role), decision.body);
        this.decide(
          `Made ${name} (${decision.body.length} parts, ${decision.reason}) for ${request.by}: ${request.reason}`,
        );
        lines.push(`${spawn.name} started ${name}`);
      } else {
        lines.push(`${spawn.name} could not make a ${request.role}: game error ${result}`);
      }
    }

    // A room that had a spawn and has none: the owner is told, once.
    // (A newly claimed room has not had one yet.)
    if (view.spawns.length > 0) {
      this.state.had = true;
      delete this.state.told;
    } else {
      lines.push("This room has no spawn.");
      if (this.state.had && !this.state.told) {
        this.state.told = Game.time;
        const others = Object.values(Game.spawns).length;
        Logger.notify(
          `${room} has lost its spawn. ${creeps.length} of its creeps are alive; those that can build are rebuilding it${others > 0 ? ", and another of our rooms sends settlers" : ". It is our only spawn: if they die first, the colony cannot recover by itself"}.`,
        );
      }
    }
    this.state.lines = lines;
    this.state.queue = requests
      .filter((r) => (alive[r.key] ?? 0) < r.want)
      .sort((a, b) => b.priority - a.priority)
      .map((r) => `${r.role} x${r.want - (alive[r.key] ?? 0)} (priority ${r.priority}, for ${r.by}: ${r.reason})`);
  }

  private costOf(body: BodyPartConstant[]): number {
    return body.reduce((sum, part) => sum + BODYPART_COST[part], 0);
  }

  override status(): string {
    const queue = (this.state.queue as string[] | undefined) ?? [];
    const first = ((this.state.lines as string[] | undefined) ?? [])[0] ?? "";
    return `${queue.length} waiting. ${first}`;
  }

  explain(): string[] {
    const lines = [...((this.state.lines as string[] | undefined) ?? ["Has not run yet."])];
    const queue = (this.state.queue as string[] | undefined) ?? [];
    lines.push(queue.length > 0 ? "Still wanted, most important first:" : "Nothing else is wanted.");
    queue.forEach((entry, i) => lines.push(`  ${i + 1}. ${entry}`));
    lines.push('usage() shows what the spawn\'s time and energy go to, and what each remote source gives back.');
    return lines;
  }
}
