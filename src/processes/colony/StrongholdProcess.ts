import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { KeeperWatch } from "../../keepers/KeeperWatch";
import { Mover } from "../../movement/Mover";
import { Arsenal, Tier } from "../../siege/Arsenal";
import { SiegeBoosts } from "../../siege/SiegeBoosts";
import { StrongholdInput, StrongholdPlan, StrongholdSizing } from "../../strongholds/StrongholdPlan";
import { StrongholdRules } from "../../strongholds/StrongholdRules";
import { Intel } from "../../world/Intel";
import { SafeRoute } from "../../world/SafeRoute";
import { ColonyChild } from "./ColonyChild";

type Job = FortJobMemory;
type Part = "shooter" | "healer" | "breaker" | "hauler";

// Deals with Invader strongholds near the colony: an Invader core of
// level 1 to 5 with towers, ramparts and creeps of its own, which the
// game puts into one Source Keeper room of every sector for about
// 75,000 ticks at a time (strongholds/StrongholdRules.ts has the rules).
//
// Most of the time the right thing is nothing: the keeper process
// already takes its hunters out of such a room, nothing walks through
// keeper rooms, and the stronghold vanishes by itself. This process
// adds the sums (StrongholdPlan.choose) and, when they say an attack
// pays, the attack:
//
//   gather  the squad is made, below every other wish, and boosted
//   march   it walks to the room next door and meets there
//   fight   shooters stand three tiles from the core, out of its melee
//           defenders' reach, healers behind them; they break the
//           core's rampart and the core. Hurt badly, all step back next
//           door, mend and return; after a loss the attack is called off
//   loot    with the core gone its towers and creeps stand still. The
//           shooters open the containers' ramparts, a carrier brings
//           the core's ruin and the containers home
//
// Levels 1 to 3 only. Levels 4 and 5 are described and left alone. It
// does nothing at all below controller level 6.
export class StrongholdProcess extends ColonyChild {
  static readonly TYPE = "strongholds";

  run(): void {
    const view = this.view;
    if (!view) return;
    const job = this.colony.fort;
    if (job) this.remember(job);
    if (job && job.phase !== "over") this.work(job);
    else if (Game.time % 25 === 0 || this.state.lines === undefined) this.look();
    // With no attack in hand nothing of this process's is alive, bar a
    // creep left over from one that ended: looked for now and then.
    if (job || Game.time % 25 === 0) this.retire();
  }

  // What the colony earns a tick in each keeper room it works, kept for
  // when a stronghold takes the room off the list.
  private incomes(): Record<string, { e: number; at: number }> {
    const incomes = (this.state.income ??= {}) as Record<string, { e: number; at: number }>;
    const now: Record<string, number> = {};
    for (const s of this.colony.outposts?.sources ?? []) {
      if ((Intel.of(s.room)?.lairs ?? 0) === 0) continue;
      now[s.room] = (now[s.room] ?? 0) + (s.capacity / 300) * Math.max(0, 1 - 1 / Math.max(1, s.ratio));
    }
    for (const [room, e] of Object.entries(now)) incomes[room] = { e, at: Game.time };
    for (const room of Object.keys(incomes)) if (Game.time - incomes[room].at > 2 * StrongholdRules.LIFE_TICKS) delete incomes[room];
    return incomes;
  }

  // Rooms to walk through to a stronghold, by ways our creeps may take.
  private static route(home: string, room: string): string[] | undefined {
    const route = Game.map.findRoute(home, room, { routeCallback: (name: string) => (name === room || SafeRoute.passable(home, name) ? 1 : Infinity) });
    if (!Array.isArray(route) || route.length === 0) return undefined;
    return route.map((r) => r.room);
  }

  // The strongholds in reach, and what to do about each.
  private look(): void {
    const home = this.roomName;
    const view = this.view!;
    const lines: string[] = [];
    const incomes = this.incomes();
    const rcl = view.room.controller?.level ?? 0;
    const failed = (this.state.failed ??= {}) as Record<string, number>;
    for (const room of Object.keys(failed)) if (failed[room] < Game.time) delete failed[room];
    let pick: { room: string; input: StrongholdInput; sizing: StrongholdSizing; why: string; route: string[]; net: number } | undefined;
    for (const [room, intel] of Object.entries(Intel.all())) {
      if (!intel.core || (intel.coreLvl ?? 0) <= 0) continue;
      if (Game.map.getRoomLinearDistance(home, room) > Tuning.STRONGHOLD_RANGE) continue;
      if (intel.coreUntil !== undefined && intel.coreUntil <= Game.time) continue;
      const level = intel.coreLvl ?? 0;
      const head = `${room}: stronghold of level ${level}` + (intel.coreDeploy && intel.coreDeploy > Game.time ? `, deploying for ${intel.coreDeploy - Game.time} more ticks` : "") + (intel.coreUntil ? `, collapses by itself at tick ${intel.coreUntil}` : "") + ".";
      // Nearer to another of our colonies: theirs to deal with.
      const nearer = Object.keys(Memory.colonies ?? {}).some((other) => other !== home && Game.rooms[other]?.controller?.my === true && Game.map.getRoomLinearDistance(other, room) < Game.map.getRoomLinearDistance(home, room));
      if (nearer) {
        lines.push(`${head} Left to another of our rooms, which is nearer.`);
        continue;
      }
      if (rcl < Tuning.STRONGHOLD_FROM_LEVEL) {
        lines.push(`${head} Left alone: strongholds are looked at from controller level ${Tuning.STRONGHOLD_FROM_LEVEL}.`);
        continue;
      }
      const route = StrongholdProcess.route(home, room);
      if (!route) {
        lines.push(`${head} Left alone: no way there that keeps out of other keeper rooms and other players' rooms.`);
        continue;
      }
      const walk = route.length * Tuning.SIEGE_TICKS_PER_ROOM;
      const capacity = view.room.energyCapacityAvailable;
      const spawns = Math.max(1, view.spawns.length);
      const stock = SiegeBoosts.service.ready(home) ? SiegeBoosts.stock(view.room) : undefined;
      const tiers = ([1, 2, 3] as Tier[]).filter((t) => {
        if (!stock) return false;
        const sized = StrongholdPlan.size(level, capacity, t, { spawns, walk });
        return sized.ok && SiegeBoosts.missing(stock, sized.compounds, 1).length === 0;
      });
      const input: StrongholdInput = {
        level,
        deployIn: Math.max(0, (intel.coreDeploy ?? 0) - Game.time),
        collapseIn: intel.coreUntil !== undefined ? intel.coreUntil - Game.time : undefined,
        energyCapacity: capacity,
        spawns,
        rcl,
        walk,
        tiers,
        roomIncome: incomes[room]?.e ?? 0,
        terminal: view.room.terminal !== undefined,
        stored: view.storage?.store[RESOURCE_ENERGY] ?? 0,
        reserve: Tuning.DEFENCE_RESERVE[rcl] ?? 0,
        calm: this.colony.threat < 2,
      };
      const verdict = StrongholdPlan.choose(input);
      const tried = failed[room] !== undefined;
      lines.push(`${head} ${tried ? "An attack on it was called off; it is not tried again" : verdict.option === "attack" ? "Attack" : verdict.option === "wait" ? "Wait for it to go" : "Leave it alone"}: ${verdict.why}.`);
      for (const line of verdict.lines) lines.push(`    ${line}`);
      if (verdict.option === "attack" && !tried && verdict.sizing && (!pick || verdict.gain - verdict.cost > pick.net)) pick = { room, input, sizing: verdict.sizing, why: verdict.why, route, net: verdict.gain - verdict.cost };
    }
    this.state.lines = lines;
    this.state.summary = lines.length === 0 ? "no stronghold known nearby" : `${lines.filter((l) => !l.startsWith("    ")).length} known nearby`;
    if (!pick) return;
    const intel = Intel.of(pick.room)!;
    if (!intel.coreAt) return;
    const s = pick.sizing;
    this.colony.fort = {
      room: pick.room,
      x: intel.coreAt.x,
      y: intel.coreAt.y,
      level: pick.input.level,
      until: intel.coreUntil,
      phase: "gather",
      since: Game.time,
      tier: s.tier,
      shooters: s.shooters,
      healers: s.healers,
      stage: pick.route.length > 1 ? pick.route[pick.route.length - 2] : home,
      walk: pick.input.walk,
      retreats: 0,
      cost: Math.round(s.cost),
      why: pick.why,
    };
    this.decide(`Attacking the level ${pick.input.level} Invader stronghold in ${pick.room}: ${pick.why}`);
  }

  private remember(job: Job): void {
    this.state.summary = job.phase === "over" ? `last stronghold (${job.room}): ${job.why}` : `${job.phase}: stronghold of level ${job.level} in ${job.room}`;
  }

  private crew(part: Part): Creep[] {
    return ColonyStore.byRole(this.roomName, "fort").filter((c) => c.memory.req === `fort:${part}`);
  }

  private end(job: Job, why: string, failed = false): void {
    job.phase = "over";
    job.why = why;
    job.since = Game.time;
    if (failed) ((this.state.failed ??= {}) as Record<string, number>)[job.room] = job.until ?? Game.time + StrongholdRules.LIFE_TICKS;
    for (const part of ["shooter", "healer", "breaker", "hauler"] as Part[]) ColonyStore.withdraw(this.roomName, `fort:${part}`);
    this.decide(`Stronghold in ${job.room}: ${why}`);
    this.remember(job);
  }

  private work(job: Job): void {
    const home = this.roomName;
    const shooters = this.crew("shooter");
    const healers = this.crew("healer");
    const squad = [...shooters, ...healers];
    const there = Game.rooms[job.room];
    if (there && Game.time % 10 === 0) Intel.observe(there);
    if (job.until !== undefined && Game.time >= job.until) return this.end(job, "it collapsed by itself");
    const core = there?.find(FIND_STRUCTURES).find((s) => s.structureType === STRUCTURE_INVADER_CORE) as StructureInvaderCore | undefined;

    if (job.phase === "gather") {
      if (this.colony.threat >= 2) return this.end(job, "our own room came under attack before the squad left");
      if (Game.time - job.since > Tuning.SIEGE_GATHER_TICKS * 2) return this.end(job, "the squad could not be made in time", true);
      const tier = job.tier as Tier;
      for (const [part, kind, want, what] of [
        ["healer", `siegeHealer${tier || ""}`, job.healers, "to heal the shooters at"],
        ["shooter", `siegeRanged${tier || ""}`, job.shooters, "to shoot down the core of"],
      ] as Array<[Part, string, number, string]>) {
        ColonyStore.request(home, {
          key: `fort:${part}`,
          role: "fort",
          kind: kind as SpawnRequest["kind"],
          want,
          priority: Tuning.SPAWN_PRIORITY_STRONGHOLD,
          memory: { out: job.room },
          lead: 0,
          fullOnly: true,
          by: this.label,
          reason: `${what} the Invader stronghold in ${job.room}`,
        });
      }
      // Each new creep goes through the labs, then waits by the spawn.
      let ready = squad.length >= job.shooters + job.healers && squad.every((c) => !c.spawning);
      for (const creep of squad) {
        if (creep.spawning || tier === 0 || creep.memory.boosted) continue;
        const body = Arsenal.of(capacityOf(creep), tier);
        const answer = SiegeBoosts.service.boost(creep, SiegeBoosts.forBody(creep.memory.req === "fort:shooter" ? body.ranged : body.healer, tier));
        if (answer === "done") creep.memory.boosted = true;
        else if (answer === "failed") return this.end(job, "the labs could not boost the squad", true);
        else ready = false;
      }
      if (!ready) return;
      ColonyStore.withdraw(home, "fort:shooter");
      ColonyStore.withdraw(home, "fort:healer");
      job.phase = "march";
      job.since = Game.time;
      this.decide(`The squad for the stronghold in ${job.room} is made and sets out for ${job.stage}`);
      return;
    }

    if (job.phase === "march") {
      if (squad.length < job.shooters + job.healers) return this.end(job, "a creep of the squad was lost on the way", true);
      let met = true;
      for (const creep of squad) {
        this.mend(creep, squad);
        if (creep.pos.roomName !== job.stage || StrongholdProcess.onEdge(creep.pos)) {
          met = false;
          this.travel(creep, job.stage, "meeting the squad beside the stronghold's room");
        } else if (creep.memory.task?.t === "travel") delete creep.memory.task;
      }
      if (job.stage === home) met = squad.every((c) => c.pos.roomName === home);
      if (met && squad.every((c) => c.hits === c.hitsMax)) {
        job.phase = "fight";
        job.since = Game.time;
        this.decide(`The squad goes into ${job.room}`);
      }
      return;
    }

    if (job.phase === "fight") {
      if (shooters.length < job.shooters || healers.length < job.healers) return this.end(job, "a creep of the squad was lost: the attack is called off", true);
      if (there && !core) {
        this.decide(`The core of the stronghold in ${job.room} is destroyed after ${Game.time - job.since} ticks; its towers and creeps stand still now`);
        job.phase = "loot";
        job.since = Game.time;
        delete job.back;
        return;
      }
      // Pull back together when one of the squad is badly hurt, return
      // when all are whole.
      const worst = Math.min(...squad.map((c) => c.hits / c.hitsMax));
      if (!job.back && worst < Tuning.STRONGHOLD_RETREAT_BELOW) {
        job.back = true;
        job.retreats++;
        if (job.retreats > Tuning.STRONGHOLD_MAX_RETREATS) return this.end(job, `the squad was driven back ${job.retreats} times: the attack is called off`, true);
        this.decide(`The squad pulls back to ${job.stage} to mend (${job.retreats} of ${Tuning.STRONGHOLD_MAX_RETREATS})`);
      } else if (job.back && worst >= Tuning.STRONGHOLD_RETURN_ABOVE && squad.every((c) => c.pos.roomName === job.stage && !StrongholdProcess.onEdge(c.pos))) delete job.back;
      if (job.back) {
        for (const creep of squad) {
          this.mend(creep, squad);
          if (creep.pos.roomName !== job.stage || StrongholdProcess.onEdge(creep.pos)) this.travel(creep, job.stage, "pulling back to mend");
          else if (creep.memory.task?.t === "travel") delete creep.memory.task;
        }
        return;
      }
      if (there && !job.form) {
        job.form = this.form(there, job);
        if (!job.form) return this.end(job, "no row of free tiles three from the core is out of reach of its defenders and the keepers", true);
      }
      const target = core ? (core.pos.lookFor(LOOK_STRUCTURES).find((s) => s.structureType === STRUCTURE_RAMPART) ?? core) : undefined;
      shooters.sort((a, b) => a.name.localeCompare(b.name));
      healers.sort((a, b) => a.name.localeCompare(b.name));
      shooters.forEach((creep, i) => {
        this.mend(creep, squad);
        if (creep.pos.roomName !== job.room || !job.form) return this.travel(creep, job.room, "going in to shoot down the core", job.x, job.y);
        if (creep.memory.task?.t === "travel") delete creep.memory.task;
        const [x, y] = job.form.s[i % job.form.s.length];
        if (target && creep.pos.getRangeTo(target) <= 3) creep.rangedAttack(target);
        if (creep.pos.x === x && creep.pos.y === y) return;
        // It walks no faster than its healers: alone under the towers
        // it would not last.
        const covered = healers.every((h) => h.pos.roomName === job.room && h.pos.getRangeTo(creep) <= 3);
        if (covered) Mover.go(creep, new RoomPosition(x, y, job.room), 0, { maxRooms: 1 });
      });
      healers.forEach((creep, i) => {
        this.mend(creep, squad);
        if (creep.pos.roomName !== job.room || !job.form) return this.travel(creep, job.room, "going in to heal the shooters", job.x, job.y);
        if (creep.memory.task?.t === "travel") delete creep.memory.task;
        const [x, y] = job.form.h[i % job.form.h.length];
        // Until the shooters stand, it keeps beside the nearest of them.
        const lead = shooters.filter((s) => s.pos.roomName === job.room).sort((a, b) => creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b))[0];
        const settled = shooters.every((s, n) => s.pos.roomName === job.room && s.pos.x === job.form!.s[n % job.form!.s.length][0] && s.pos.y === job.form!.s[n % job.form!.s.length][1]);
        if (settled || !lead) {
          if (creep.pos.x !== x || creep.pos.y !== y) Mover.go(creep, new RoomPosition(x, y, job.room), 0, { maxRooms: 1 });
        } else if (creep.pos.getRangeTo(lead) > 1) Mover.go(creep, lead, 1, { maxRooms: 1 });
      });
      return;
    }

    // Loot. Nothing there fights any more.
    this.loot(job, there, squad);
  }

  private loot(job: Job, there: Room | undefined, squad: Creep[]): void {
    const home = this.roomName;
    const breakers = this.crew("breaker");
    const haulers = this.crew("hauler");
    const kind = StrongholdRules.of(job.level);
    let shut: Array<{ rampart: Structure; amount: number }> = [];
    let open = 0;
    if (there) {
      const structures = there.find(FIND_STRUCTURES);
      for (const s of structures) {
        if (s.structureType !== STRUCTURE_CONTAINER || StrongholdProcess.range(s.pos, job) > 4) continue;
        const amount = (s as StructureContainer).store.getUsedCapacity();
        if (amount === 0) continue;
        const rampart = structures.find((r) => r.structureType === STRUCTURE_RAMPART && r.pos.x === s.pos.x && r.pos.y === s.pos.y);
        if (rampart) shut.push({ rampart, amount });
        else open += amount;
      }
      for (const ruin of there.find(FIND_RUINS)) if (StrongholdProcess.range(ruin.pos, job) <= 4) open += ruin.store.getUsedCapacity();
      for (const pile of there.find(FIND_DROPPED_RESOURCES)) if (StrongholdProcess.range(pile.pos, job) <= 4 && pile.resourceType !== RESOURCE_ENERGY) open += pile.amount;
      shut = shut.sort((a, b) => a.rampart.hits - b.rampart.hits);
      this.state.loot = { shut: shut.length, open, at: Game.time };
    }
    const seen = this.state.loot as { shut: number; open: number; at: number } | undefined;
    const carrying = haulers.some((h) => h.store.getUsedCapacity() > 0);
    if (seen && seen.shut === 0 && seen.open === 0 && !carrying && (there !== undefined || Game.time - seen.at > 200)) {
      return this.end(job, `its core was destroyed and its loot is home (${(this.state.brought as number | undefined) ?? 0} units carried in all)`);
    }
    if (Game.time - job.since > 2 * 1500) return this.end(job, "its core was destroyed; what loot is left is not worth more creeps");

    // The squad's shooters, with what life they have left, open the
    // containers: weakest rampart first. A cheap creep with ATTACK
    // follows when they cannot finish, if the container pays for it.
    const first = shut[0];
    const shooters = squad.filter((c) => c.memory.req === "fort:shooter");
    for (const creep of squad) {
      this.mend(creep, squad);
      if (creep.pos.roomName !== job.room) {
        this.travel(creep, job.room, "opening the stronghold's containers", job.x, job.y);
        continue;
      }
      if (creep.memory.task?.t === "travel") delete creep.memory.task;
      if (!first || creep.memory.req !== "fort:shooter") continue;
      if (creep.pos.getRangeTo(first.rampart) <= 3) creep.rangedAttack(first.rampart);
      else Mover.go(creep, first.rampart, 3, { maxRooms: 1 });
    }
    const body = Bodies.build("bankAttacker", this.view?.room.energyCapacityAvailable ?? 0);
    const strike = body.filter((p) => p === "attack").length * 30;
    const left = shut.reduce((sum, s) => sum + s.rampart.hits, 0);
    const squadCan = shooters.reduce((sum, c) => sum + (c.ticksToLive ?? 0) * c.body.filter((p) => p.type === RANGED_ATTACK && p.hits > 0).length * 10, 0);
    const worth = shut.length * (kind?.containerPoints ?? 0) * Tuning.STRONGHOLD_CONTAINER_POINT_VALUE;
    const wantBreaker = shut.length > 0 && strike > 0 && left > squadCan && worth >= Bodies.cost(body) * Tuning.STRONGHOLD_MIN_RETURN && this.colony.threat < 2;
    if (wantBreaker) {
      ColonyStore.request(home, { key: "fort:breaker", role: "fort", kind: "bankAttacker", want: 1, priority: Tuning.SPAWN_PRIORITY_STRONGHOLD, memory: { out: job.room }, lead: 0, by: this.label, reason: `to break the ramparts over the containers of the destroyed stronghold in ${job.room}` });
    } else ColonyStore.withdraw(home, "fort:breaker");
    for (const creep of breakers) {
      if (creep.spawning) continue;
      if (creep.pos.roomName !== job.room) {
        this.travel(creep, job.room, "breaking open the stronghold's containers", job.x, job.y);
        continue;
      }
      if (creep.memory.task?.t === "travel") delete creep.memory.task;
      if (!first) continue;
      if (creep.pos.getRangeTo(first.rampart) <= 1) creep.attack(first.rampart);
      else Mover.go(creep, first.rampart, 1, { maxRooms: 1 });
    }

    // One carrier while something lies open or soon will.
    if ((seen?.open ?? 0) > 0 || shut.length > 0) {
      ColonyStore.request(home, { key: "fort:hauler", role: "fort", kind: "bankHauler", want: 1, priority: Tuning.SPAWN_PRIORITY_STRONGHOLD, memory: { out: job.room }, lead: 0, by: this.label, reason: `to carry the loot of the destroyed stronghold in ${job.room} home` });
    } else ColonyStore.withdraw(home, "fort:hauler");
    for (const creep of haulers) if (!creep.spawning) this.carry(creep, job, there, shut.length > 0);
  }

  private carry(creep: Creep, job: Job, there: Room | undefined, more: boolean): void {
    const home = this.roomName;
    const here = creep.pos.roomName;
    const carried = creep.store.getUsedCapacity();
    let from: Ruin | StructureContainer | Resource | undefined;
    if (there && here === job.room) {
      const structures = there.find(FIND_STRUCTURES);
      from =
        there.find(FIND_RUINS).find((r) => StrongholdProcess.range(r.pos, job) <= 4 && r.store.getUsedCapacity() > 0) ??
        (structures.find((s) => s.structureType === STRUCTURE_CONTAINER && StrongholdProcess.range(s.pos, job) <= 4 && (s as StructureContainer).store.getUsedCapacity() > 0 && !structures.some((r) => r.structureType === STRUCTURE_RAMPART && r.pos.x === s.pos.x && r.pos.y === s.pos.y)) as StructureContainer | undefined) ??
        there.find(FIND_DROPPED_RESOURCES).find((p) => StrongholdProcess.range(p.pos, job) <= 4 && p.resourceType !== RESOURCE_ENERGY);
    }
    const leave = carried > 0 && (creep.store.getFreeCapacity() === 0 || (here === job.room && !from && !more) || (creep.ticksToLive ?? 1500) < job.walk + 50);
    if (leave || creep.memory.retired) {
      creep.memory.retired = true;
      if (here !== home) return this.travel(creep, home, "carrying the stronghold's loot home");
      delete creep.memory.task;
      const store = Game.rooms[home]?.terminal ?? Game.rooms[home]?.storage;
      if (!store) return;
      if (carried === 0) {
        // Emptied: out again while it has the life for a round trip.
        if ((creep.ticksToLive ?? 0) > 2 * job.walk + 100) delete creep.memory.retired;
        return;
      }
      const resource = (Object.keys(creep.store) as ResourceConstant[]).find((r) => (creep.store[r] ?? 0) > 0);
      if (!resource) return;
      const amount = creep.store[resource] ?? 0;
      const result = creep.transfer(store, resource);
      if (result === ERR_NOT_IN_RANGE) Mover.go(creep, store, 1, { maxRooms: 1 });
      else if (result === OK) this.state.brought = ((this.state.brought as number | undefined) ?? 0) + amount;
      return;
    }
    if (here !== job.room) return this.travel(creep, job.room, "fetching the stronghold's loot", job.x, job.y);
    if (creep.memory.task?.t === "travel") delete creep.memory.task;
    if (!from) {
      if (StrongholdProcess.range(creep.pos, job) > 5) Mover.go(creep, new RoomPosition(job.x, job.y, job.room), 5, { maxRooms: 1 });
      return;
    }
    if (creep.pos.getRangeTo(from) > 1) {
      Mover.go(creep, from, 1, { maxRooms: 1 });
      return;
    }
    if ("resourceType" in from) creep.pickup(from);
    else {
      const resource = (Object.keys(from.store) as ResourceConstant[]).find((r) => (from.store[r] ?? 0) > 0);
      if (resource) creep.withdraw(from, resource);
    }
  }

  // The row the squad stands in: the first of the plan's rows whose
  // tiles are all free ground and out of every keeper's reach.
  private form(room: Room, job: Job): Job["form"] {
    const kind = StrongholdRules.of(job.level);
    if (!kind) return undefined;
    const beside = job.healers >= job.shooters + 2 ? 3 : job.healers >= Math.max(2, job.shooters) ? 2 : 1;
    const terrain = room.getTerrain();
    const blocked = new Set(room.find(FIND_STRUCTURES).filter((s) => s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_CONTAINER && s.structureType !== STRUCTURE_RAMPART).map((s) => s.pos.x * 50 + s.pos.y));
    const lairs = KeeperWatch.lairs(room);
    const danger: Array<{ x: number; y: number }> = [];
    for (const lair of lairs) {
      danger.push({ x: lair.x, y: lair.y });
      if (lair.guards) danger.push(lair.guards);
    }
    const free = (x: number, y: number): boolean => x > 1 && x < 48 && y > 1 && y < 48 && terrain.get(x, y) !== TERRAIN_MASK_WALL && !blocked.has(x * 50 + y) && danger.every((d) => Math.max(Math.abs(d.x - x), Math.abs(d.y - y)) > Tuning.KEEPER_CLEAR_RANGE);
    for (const f of StrongholdPlan.formations(kind, job.shooters, beside)) {
      const s = f.shooters.map(([dx, dy]) => [job.x + dx, job.y + dy] as [number, number]);
      const h = f.healers.map(([dx, dy]) => [job.x + dx, job.y + dy] as [number, number]);
      if ([...s, ...h].every(([x, y]) => free(x, y))) return { s, h };
    }
    return undefined;
  }

  // Heal the most hurt of the squad in reach: beside it in full, up to
  // three tiles away a third. A shooter heals and shoots in one tick.
  private mend(creep: Creep, squad: Creep[]): void {
    if (!creep.body.some((p) => p.type === HEAL && p.hits > 0)) return;
    const hurt = squad.filter((c) => c.hits < c.hitsMax && c.pos.roomName === creep.pos.roomName && c.pos.getRangeTo(creep) <= 3).sort((a, b) => a.hits / a.hitsMax - b.hits / b.hitsMax);
    const near = hurt.find((c) => c.pos.getRangeTo(creep) <= 1);
    if (near) creep.heal(near);
    else if (hurt[0] && creep.memory.req === "fort:healer") creep.rangedHeal(hurt[0]);
  }

  private travel(creep: Creep, room: string, why: string, x?: number, y?: number): void {
    const task = creep.memory.task;
    if (!(task?.t === "travel" && task.room === room)) creep.memory.task = { t: "travel", id: "", room, x, y, by: this.label, why };
  }

  private static range(p: { x: number; y: number }, to: { x: number; y: number }): number {
    return Math.max(Math.abs(p.x - to.x), Math.abs(p.y - to.y));
  }

  private static onEdge(p: { x: number; y: number }): boolean {
    return p.x <= 1 || p.x >= 48 || p.y <= 1 || p.y >= 48;
  }

  // Creeps with nothing left to do walk home and are taken apart; a
  // boosted one hands its compounds back to the labs first.
  private retire(): void {
    const home = this.roomName;
    const job = this.colony.fort;
    const crew = ColonyStore.byRole(home, "fort");
    if (crew.length === 0) {
      // Forgotten a while after it ended, so explain() can still tell.
      if (job?.phase === "over" && Game.time - job.since > 3000) delete this.colony.fort;
      return;
    }
    const over = !job || job.phase === "over";
    for (const creep of crew) {
      if (creep.spawning) continue;
      const hauler = creep.memory.req === "fort:hauler";
      const done = over || (job?.phase === "loot" && hauler && creep.memory.retired === true && creep.store.getUsedCapacity() === 0 && (creep.ticksToLive ?? 0) <= 2 * job.walk + 100 && creep.pos.roomName === home);
      if (!done) continue;
      if (hauler && creep.store.getUsedCapacity() > 0 && job) {
        creep.memory.retired = true;
        this.carry(creep, job, undefined, false);
        continue;
      }
      if (creep.pos.roomName !== home) {
        this.travel(creep, home, "its stronghold is finished");
        continue;
      }
      delete creep.memory.task;
      if (creep.memory.boosted && SiegeBoosts.service.ready(home) && SiegeBoosts.service.unboost(creep) === "working") continue;
      creep.memory.gone = "its stronghold is finished";
      creep.suicide();
    }
  }

  override status(): string {
    return (this.state.summary as string | undefined) ?? "starting";
  }

  explain(): string[] {
    const job = this.colony.fort;
    const lines = [
      `Invader strongholds near ${this.roomName}: ${this.state.summary ?? "not looked yet"}.`,
      "A stronghold is an Invader core with towers, ramparts and creeps of its own; one stands in a Source Keeper room of each sector for about 75,000 ticks at a time, then another appears. It is left alone unless an attack pays: its loot, and the income of a keeper room it frees, against the squad's cost. Hunters and miners leave its room meanwhile, and nothing walks through.",
    ];
    if (job && job.phase !== "over") lines.push(`  Attacking ${job.room} (level ${job.level}): ${job.phase} since tick ${job.since}; ${job.shooters} shooters and ${job.healers} healers${job.tier > 0 ? `, boosted at tier ${job.tier}` : ""}, meeting in ${job.stage}; pulled back ${job.retreats} times. ${job.why}`);
    for (const line of (this.state.lines as string[] | undefined) ?? []) lines.push(`  ${line}`);
    lines.push(`Looked at from controller level ${Tuning.STRONGHOLD_FROM_LEVEL}, within ${Tuning.STRONGHOLD_RANGE} rooms; attacked only at levels 1 to 3, when it brings ${Tuning.STRONGHOLD_MIN_RETURN} times its cost and storage holds the defence reserve, the squad and ${Tuning.STRONGHOLD_SPARE_ENERGY} more. Not seen live yet.`);
    return lines;
  }
}

// The spawn energy a creep's body was made for: the room's capacity now.
function capacityOf(creep: Creep): number {
  return Game.rooms[creep.memory.colony ?? creep.pos.roomName]?.energyCapacityAvailable ?? 0;
}
