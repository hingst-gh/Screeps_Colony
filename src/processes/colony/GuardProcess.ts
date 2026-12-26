import { RoomCosts } from "../../movement/RoomCosts";
import { Mover } from "../../movement/Mover";
import { ColonyStore } from "../../colony/ColonyStore";
import { Rules } from "../../conduct/Rules";
import { Conduct } from "../../conduct/Conduct";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { GuardPlan, type GuardAnswer, type NpcGroup } from "../../defense/GuardPlan";
import { Intel } from "../../world/Intel";
import { RoomView } from "../../world/RoomView";
import { ColonyChild } from "./ColonyChild";
import { ScoutProcess } from "./ScoutProcess";

interface GuardJob {
  room: string;
  want: number;
  why: string;
  kind: "guard" | "archer";
}

// Keeps the rooms next door workable. When armed Invader creeps or a weak
// Invader core (level 0, the kind that only reserves the controller) are
// seen in a neighbouring room with sources, it orders guards, sends them
// there and has them fight. Without this, harvesters wait at home until
// the Invaders die of age, and a core shuts a room for good.
//
// Guards fight the game's own Invaders, and in a room where we dig also
// the fighting creeps of a player who has attacked us before (Conduct
// calls them Hostile). They never fire on anyone else: a Neutral
// player's army, an ally's or a league partner's is left alone. Against
// players the guards are ranged and keep their distance, because raiders
// do the same and a close fighter never reaches them.
export class GuardProcess extends ColonyChild {
  static readonly TYPE = "guard";

  run(): void {
    const view = this.view;
    if (!view) return;
    const home = this.roomName;
    const body = Bodies.build("guard", view.room.energyCapacityAvailable);
    const archer = Bodies.build("archer", view.room.energyCapacityAvailable);
    const lines: string[] = [];
    const jobs: GuardJob[] = [];

    // The rooms next door, and any room further off where we dig.
    const worked = (this.colony.outposts?.sources ?? []).map((s) => s.room);
    // Raiders make the colony give up a source at once, so the rooms it
    // dug in until lately count as well.
    const dug = (this.state.dug as { [room: string]: number } | undefined) ?? {};
    for (const room of worked) dug[room] = Game.time;
    for (const room of Object.keys(dug)) if (Game.time - dug[room] > Tuning.GUARD_DUG_MEMORY) delete dug[room];
    this.state.dug = dug;
    // What a room's sources bring per tick while it is open, for all
    // our colonies: the sources in it and those reached through it.
    const income = (room: string): number =>
      Object.values(Memory.colonies ?? {}).reduce(
        (sum, c) => sum + (c.outposts?.sources ?? []).filter((x) => x.room === room || (x.via ?? []).includes(room)).reduce((n, x) => n + x.capacity / ENERGY_REGEN_TIME, 0),
        0,
      );
    // One evaluation for Invaders and a hostile player's force alike
    // (GuardPlan.answer): the squad that wins, against what the room
    // brings in the time won.
    const answerFor = (group: NpcGroup, unit: BodyPartConstant[], room: string, until: number): GuardAnswer =>
      GuardPlan.answer(group, unit, Bodies.cost(unit), income(room), until - Game.time, (unit.length * CREEP_SPAWN_TIME) / Math.max(1, view.spawns.length));
    // Rooms a sister colony cannot clear by itself and asked help for.
    const asked: string[] = [];
    for (const [name, c] of Object.entries(Memory.colonies ?? {})) {
      if (name === home) continue;
      for (const [room, at] of Object.entries(c.guardHelp ?? {})) {
        if (Game.time - at <= Tuning.GUARD_HELP_TICKS && Game.map.getRoomLinearDistance(home, room) <= Tuning.GUARD_HELP_RANGE) asked.push(room);
      }
    }
    const help: { [room: string]: number } = {};
    for (const room of [...new Set([...ScoutProcess.neighbours(home), ...Object.keys(dug), ...asked])]) {
      const intel = Intel.of(room);
      if (!intel || intel.owner || intel.lairs > 0 || intel.sources.length === 0) continue;
      const group = intel.npc && Intel.unsafe(room) ? intel.npc : undefined;
      const core = intel.core && intel.coreLvl === 0;
      // A Hostile player's fighters where we dig, seen lately.
      const arm = dug[room] !== undefined && intel.arm && Game.time - intel.arm.at <= Tuning.GUARD_RAID_MEMORY ? intel.arm : undefined;
      if (arm && !group) {
        const raid = { n: arm.n, attack: arm.a, ranged: arm.r, heal: arm.h, hits: arm.hp ?? arm.n * 1000 };
        // Close fighters cannot reach a guard that keeps its distance.
        // A player's force comes back: the time won is a creep's life.
        const reply = answerFor({ ...raid, attack: 0 }, archer, room, Game.time + CREEP_LIFE_TIME);
        const what = `${arm.n} fighting ${arm.n === 1 ? "creep" : "creeps"} of a hostile player (${arm.a} ATTACK, ${arm.r} RANGED_ATTACK, ${arm.h} HEAL parts) seen where we dig`;
        if (reply.want > 0) jobs.push({ room, want: reply.want, why: `${what} in ${room}`, kind: "archer" });
        else lines.push(`${room}: ${what}. ${reply.why.replace(" guards of", " ranged guards of")}, so harvesters stay away until they are gone.`);
        continue;
      }
      if (group) {
        const reply = answerFor(group, body, room, group.until ?? intel.danger ?? Game.time);
        const want = reply.want;
        const whyNot = reply.why;
        const what = `${group.n} armed Invader ${group.n === 1 ? "creep" : "creeps"} (${group.attack} ATTACK, ${group.ranged} RANGED_ATTACK, ${group.heal} HEAL parts)`;
        if (want > 0) jobs.push({ room, want, why: `${what} in ${room}`, kind: "guard" });
        else {
          // Another colony of ours nearby may have the bigger spawn.
          if (!asked.includes(room)) help[room] = Game.time;
          lines.push(`${room}: ${what}. ${whyNot}, so harvesters wait at home until they are gone${asked.includes(room) ? "" : "; a colony of ours nearby may answer instead"}.`);
        }
      } else if (core) {
        jobs.push({ room, want: 1, why: `an Invader core in ${room} holds its controller`, kind: "guard" });
      }
    }

    if (Object.keys(help).length > 0) this.colony.guardHelp = help;
    else delete this.colony.guardHelp;

    // RULE: a room of ours that cannot defend itself (a new colony with
    // no tower and a 300-energy spawn) is guarded from here. Seen live:
    // one Invader outlived nine such defenders made one after another.
    for (const ours of Object.values(Game.rooms)) {
      if (!ours.controller?.my || ours.name === home) continue;
      if (Game.map.getRoomLinearDistance(home, ours.name) > Tuning.EXPAND_RANGE_AGREED) continue;
      const there = RoomView.of(ours);
      if (!GuardPlan.helpless(there.towers.length, ours.energyCapacityAvailable)) continue;
      const group = GuardPlan.group(there.hostiles.filter((h) => Rules.isNpcEnemy(h.owner.username)));
      if (group.n === 0) continue;
      // A room we own is worth any squad that wins.
      const want = GuardPlan.needed(group, body, Tuning.GUARD_SQUAD_MAX);
      const what = `${group.n} armed Invader ${group.n === 1 ? "creep" : "creeps"} in our young colony ${ours.name}, which cannot defend itself`;
      if (want > 0) jobs.push({ room: ours.name, want, why: what, kind: "guard" });
      else lines.push(`${ours.name}: ${what}. Too strong for ${Tuning.GUARD_SQUAD_MAX} guards of ${body.length} parts.`);
    }

    // One colony answers a room. When two of ours see the same Invader,
    // the one that already has a guard for it keeps the job; with none
    // yet, the one whose name sorts first. (Seen live: four guards from
    // two colonies for one Invader.)
    for (let i = jobs.length - 1; i >= 0; i--) {
      const room = jobs[i].room;
      if (room === home) continue;
      const mine = Object.values(Game.creeps).some((c) => c.memory.role === "guard" && c.memory.colony === home && c.memory.out === room);
      const sister = Object.keys(Memory.colonies ?? {}).find(
        (name) =>
          name !== home &&
          (Object.values(Game.creeps).some((c) => c.memory.role === "guard" && c.memory.colony === name && c.memory.out === room) ||
            (!mine && name < home && Memory.colonies![name].spawn?.[`guard:${room}`] !== undefined)),
      );
      if (sister && !mine) {
        lines.push(`${room}: ${jobs[i].why}. Left to our colony ${sister}, which answers it.`);
        jobs.splice(i, 1);
      }
    }

    // Home comes first: no guards are made while the room itself is under attack.
    // A hostile player's fighters next door raise the home room's alarm
    // by themselves, so for them "under attack" means enemies inside it.
    const quiet = this.colony.threat < 2;
    const empty = !view.hostiles.some((h) => Rules.isNpcEnemy(h.owner.username) || Conduct.isHostile(h.owner.username));
    const calmFor = (job: GuardJob): boolean => quiet || (job.kind === "archer" && empty);
    const able = body.length > 0 && this.stage >= 2;
    for (const key of Object.keys(ColonyStore.of(home).spawn)) {
      if (key.startsWith("guard:") && !(able && jobs.some((j) => `guard:${j.room}` === key && calmFor(j)))) ColonyStore.withdraw(home, key);
    }
    for (const job of jobs) {
      const calm = calmFor(job);
      if (!calm || !able) {
        lines.push(`${job.room}: ${job.why}. No guard is made ${calm ? "until the spawn can make one" : "while the home room is under attack"}.`);
        continue;
      }
      ColonyStore.request(home, {
        key: `guard:${job.room}`,
        role: "guard",
        kind: job.kind,
        want: job.want,
        priority: Tuning.SPAWN_PRIORITY_GUARD,
        memory: { out: job.room },
        by: this.label,
        reason: job.why,
      });
      lines.push(`${job.room}: ${job.why}. ${job.want} ${job.kind === "archer" ? "ranged " : ""}${job.want === 1 ? "guard" : "guards"} of ${(job.kind === "archer" ? archer : body).length} parts wanted.`);
      if (this.state[`told:${job.room}`] !== job.why) this.decide(`Ordered ${job.want} ${job.want === 1 ? "guard" : "guards"}: ${job.why}`);
    }
    for (const key of Object.keys(this.state)) if (key.startsWith("told:")) delete this.state[key];
    for (const job of jobs) this.state[`told:${job.room}`] = job.why;

    const guards = ColonyStore.byRole(home, "guard");
    // Nothing to guard against for a while: the guards walk home and
    // are taken apart at the spawn, which gives back part of their cost.
    if (jobs.length > 0 || guards.length === 0) delete this.state.idleSince;
    else this.state.idleSince ??= Game.time;
    const standDown = this.state.idleSince !== undefined && Game.time - (this.state.idleSince as number) >= Tuning.DEFENDERS_STAND_DOWN_TICKS && view.spawns.length > 0;
    for (const creep of guards) {
      if (creep.spawning) continue;
      if (standDown) {
        const spawn = view.spawns[0];
        if (creep.pos.roomName !== home) {
          if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== home) {
            creep.memory.task = { t: "travel", id: "", room: home, x: spawn.pos.x, y: spawn.pos.y, by: this.label, why: "nothing left to guard against, so going home" };
          }
        } else {
          delete creep.memory.task;
          if (creep.pos.getRangeTo(spawn) > 1) Mover.go(creep, spawn, 1);
          else if (spawn.recycleCreep?.(creep) === OK) this.decide(`Took ${creep.name} apart at the spawn: no Invader or raider has been known next door for ${Tuning.DEFENDERS_STAND_DOWN_TICKS} ticks`);
        }
        continue;
      }
      // A guard whose room is clear moves on to one that is not.
      if (!jobs.some((j) => j.room === creep.memory.out) && jobs.length > 0) creep.memory.out = jobs[0].room;
      const goal = creep.memory.out;
      if (!goal) continue;
      // A squad goes in together: sent one by one, each would meet the
      // whole group alone. (Seen live: a neighbour lost eleven guards
      // that way.) They wait at home until all are made; once one has
      // left, the others follow.
      const squadWant = jobs.find((j) => j.room === goal)?.want ?? 1;
      if (squadWant > 1 && creep.pos.roomName === home) {
        const mates = guards.filter((g) => g.memory.out === goal);
        const ready = mates.filter((g) => !g.spawning).length;
        const gone = mates.some((g) => !g.spawning && g.pos.roomName !== home);
        if (ready < squadWant && !gone) {
          delete creep.memory.task;
          continue;
        }
      }
      if (creep.pos.roomName !== goal) {
        if (!creep.memory.task) {
          const ctrl = Intel.of(goal)?.ctrl;
          creep.memory.task = { t: "travel", id: "", room: goal, x: ctrl?.x, y: ctrl?.y, by: this.label, why: `going to clear ${goal} of Invaders` };
        }
        continue;
      }
      this.fight(creep);
    }

    this.state.lines = lines;
    this.state.guards = guards.length;
    this.state.jobs = jobs.length;
  }

  // One guard, one tick, in its room: go for the Invader creeps, then a
  // weak core; with neither left, wait there.
  private fight(creep: Creep): void {
    // Keep the notes current, so harvesters come back as soon as it is safe.
    if (!creep.room.controller?.my) Intel.observe(creep.room);
    const view = RoomView.of(creep.room);
    const parts = (c: Creep, type: BodyPartConstant): number => c.body.filter((p) => p.type === type && p.hits > 0).length;
    const enemies = view.hostiles
      .filter((h) => Rules.isNpcEnemy(h.owner.username) || (Conduct.isHostile(h.owner.username) && (parts(h, ATTACK) + parts(h, RANGED_ATTACK) + parts(h, HEAL) > 0 || (parts(h, WORK) >= 5 && parts(h, CARRY) === 0))))
      .map((h) => ({ creep: h, heal: parts(h, HEAL), range: creep.pos.getRangeTo(h) }));
    const enemy = GuardPlan.pick(enemies)?.creep;
    const core = enemy
      ? undefined
      : (view.structures.find((s) => s.structureType === STRUCTURE_INVADER_CORE && (s as StructureInvaderCore).level === 0) as StructureInvaderCore | undefined);
    const target = enemy ?? core;
    if (!target) return; // the travel task walks it to the controller, where it waits
    const range = creep.pos.getRangeTo(target);
    if (range <= 3 && parts(creep, RANGED_ATTACK) > 0) creep.rangedAttack(target);
    // A target no walk inside this room reaches: the guard stands in a
    // part of the room cut off from it. Walking straight at it leads
    // out over the border and back in, for good. The travel task takes
    // it round through the room next door (CreepRunner.wayRound).
    const task = creep.memory.task;
    if (task?.t === "travel" && task.dr !== undefined) return;
    let reach = creep.memory.reach;
    if (!reach || reach.id !== target.id || Game.time - reach.t >= Tuning.GUARD_REACH_TICKS) {
      const found = PathFinder.search(
        creep.pos,
        { pos: target.pos, range: 1 },
        { maxRooms: 1, roomCallback: (name: string) => (name === creep.pos.roomName ? (RoomCosts.of(name) ?? new PathFinder.CostMatrix()) : false) },
      );
      reach = creep.memory.reach = { id: target.id, ok: !found.incomplete, t: Game.time };
      if (!reach.ok) {
        creep.memory.task = { t: "travel", id: "", room: creep.pos.roomName, x: target.pos.x, y: target.pos.y, by: this.label, why: `no way inside ${creep.pos.roomName} leads to its target from here, so walking round through the room next door` };
        this.decide(`${creep.name} cannot reach ${target.id} at ${target.pos.x},${target.pos.y} from ${creep.pos.x},${creep.pos.y} inside ${creep.pos.roomName}; it walks round through a neighbouring room`);
      }
    }
    if (!reach.ok) return;
    delete creep.memory.task;
    if (parts(creep, ATTACK) > 0) {
      if (range <= 1) creep.attack(target);
      else creep.moveTo(target, { reusePath: 3, range: 1 });
      return;
    }
    // Ranged only: shoot from three tiles, and step back from anything
    // that can strike in close combat before it is beside us.
    const striker = enemies
      .filter((e) => parts(e.creep, ATTACK) > 0 && e.range < Tuning.GUARD_KITE_RANGE)
      .sort((a, b) => a.range - b.range)[0]?.creep;
    if (striker) {
      const clamp = (v: number): number => Math.max(2, Math.min(47, v));
      const away = new RoomPosition(
        clamp(creep.pos.x + Math.sign(creep.pos.x - striker.pos.x || 1) * 5),
        clamp(creep.pos.y + Math.sign(creep.pos.y - striker.pos.y || 1) * 5),
        creep.pos.roomName,
      );
      creep.moveTo(away, { reusePath: 0, range: 1 });
    } else if (range > 3) creep.moveTo(target, { reusePath: 3, range: 3 });
  }

  override status(): string {
    const jobs = (this.state.jobs as number) ?? 0;
    const guards = (this.state.guards as number) ?? 0;
    return jobs > 0 ? `${jobs} ${jobs === 1 ? "room" : "rooms"} to clear, ${guards} guards` : guards > 0 ? `${guards} guards standing by` : "rooms next door are clear";
  }

  explain(): string[] {
    const lines = (this.state.lines as string[] | undefined) ?? [];
    return [
      "Clears the game's Invader creeps and weak Invader cores out of neighbouring rooms with sources, and answers raiders of a player who has attacked us in rooms where we dig. Never fires on a Neutral player, an ally or a league partner.",
      ...(lines.length > 0 ? lines : ["No Invaders or raiders are known in the rooms next door."]),
    ];
  }
}
