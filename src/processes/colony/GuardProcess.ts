import { ColonyStore } from "../../colony/ColonyStore";
import { Rules } from "../../conduct/Rules";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { GuardPlan } from "../../defense/GuardPlan";
import { Intel } from "../../world/Intel";
import { RoomView } from "../../world/RoomView";
import { ColonyChild } from "./ColonyChild";
import { ScoutProcess } from "./ScoutProcess";

interface GuardJob {
  room: string;
  want: number;
  why: string;
}

// Keeps the rooms next door workable. When armed Invader creeps or a weak
// Invader core (level 0, the kind that only reserves the controller) are
// seen in a neighbouring room with sources, it orders guards, sends them
// there and has them fight. Without this, harvesters wait at home until
// the Invaders die of age, and a core shuts a room for good.
//
// Guards only ever fight the game's own Invaders. Other players are
// Conduct's and Defense's business.
export class GuardProcess extends ColonyChild {
  static readonly TYPE = "guard";

  run(): void {
    const view = this.view;
    if (!view) return;
    const home = this.roomName;
    const body = Bodies.build("guard", view.room.energyCapacityAvailable);
    const lines: string[] = [];
    const jobs: GuardJob[] = [];

    // The rooms next door, and any room further off where we dig.
    const worked = (this.colony.outposts?.sources ?? []).map((s) => s.room);
    for (const room of [...new Set([...ScoutProcess.neighbours(home), ...worked])]) {
      const intel = Intel.of(room);
      if (!intel || intel.owner || intel.lairs > 0 || intel.sources.length === 0) continue;
      const group = intel.npc && Intel.unsafe(room) ? intel.npc : undefined;
      const core = intel.core && intel.coreLvl === 0;
      if (group) {
        const want = GuardPlan.needed(group, body);
        const what = `${group.n} armed Invader ${group.n === 1 ? "creep" : "creeps"} (${group.attack} ATTACK, ${group.ranged} RANGED_ATTACK, ${group.heal} HEAL parts)`;
        if (want > 0) jobs.push({ room, want, why: `${what} in ${room}` });
        else lines.push(`${room}: ${what}. Too strong for ${Tuning.GUARDS_MAX} guards of ${body.length} parts, so harvesters wait at home until they are gone.`);
      } else if (core) {
        jobs.push({ room, want: 1, why: `an Invader core in ${room} holds its controller` });
      }
    }

    // Home comes first: no guards are made while the room itself is under attack.
    const calm = this.colony.threat < 2;
    const able = body.length > 0 && this.stage >= 2;
    for (const key of Object.keys(ColonyStore.of(home).spawn)) {
      if (key.startsWith("guard:") && !(calm && able && jobs.some((j) => `guard:${j.room}` === key))) ColonyStore.withdraw(home, key);
    }
    for (const job of jobs) {
      if (!calm || !able) {
        lines.push(`${job.room}: ${job.why}. No guard is made ${calm ? "until the spawn can make one" : "while the home room is under attack"}.`);
        continue;
      }
      ColonyStore.request(home, {
        key: `guard:${job.room}`,
        role: "guard",
        kind: "guard",
        want: job.want,
        priority: Tuning.SPAWN_PRIORITY_GUARD,
        memory: { out: job.room },
        by: this.label,
        reason: job.why,
      });
      lines.push(`${job.room}: ${job.why}. ${job.want} ${job.want === 1 ? "guard" : "guards"} of ${body.length} parts wanted.`);
      if (this.state[`told:${job.room}`] !== job.why) this.decide(`Ordered ${job.want} ${job.want === 1 ? "guard" : "guards"}: ${job.why}`);
    }
    for (const key of Object.keys(this.state)) if (key.startsWith("told:")) delete this.state[key];
    for (const job of jobs) this.state[`told:${job.room}`] = job.why;

    const guards = ColonyStore.byRole(home, "guard");
    for (const creep of guards) {
      if (creep.spawning) continue;
      // A guard whose room is clear moves on to one that is not.
      if (!jobs.some((j) => j.room === creep.memory.out) && jobs.length > 0) creep.memory.out = jobs[0].room;
      const goal = creep.memory.out;
      if (!goal) continue;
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
      .filter((h) => Rules.isNpcEnemy(h.owner.username))
      .map((h) => ({ creep: h, heal: parts(h, HEAL), range: creep.pos.getRangeTo(h) }));
    const enemy = GuardPlan.pick(enemies)?.creep;
    const core = enemy
      ? undefined
      : (view.structures.find((s) => s.structureType === STRUCTURE_INVADER_CORE && (s as StructureInvaderCore).level === 0) as StructureInvaderCore | undefined);
    const target = enemy ?? core;
    if (!target) return; // the travel task walks it to the controller, where it waits
    delete creep.memory.task;
    const range = creep.pos.getRangeTo(target);
    if (range <= 3 && parts(creep, RANGED_ATTACK) > 0) creep.rangedAttack(target);
    if (range <= 1) creep.attack(target);
    else creep.moveTo(target, { reusePath: 3, range: 1 });
  }

  override status(): string {
    const jobs = (this.state.jobs as number) ?? 0;
    const guards = (this.state.guards as number) ?? 0;
    return jobs > 0 ? `${jobs} ${jobs === 1 ? "room" : "rooms"} to clear, ${guards} guards` : guards > 0 ? `${guards} guards standing by` : "rooms next door are clear";
  }

  explain(): string[] {
    const lines = (this.state.lines as string[] | undefined) ?? [];
    return [
      "Clears the game's Invader creeps and weak Invader cores out of neighbouring rooms with sources, so harvesting there can go on. Never fights other players.",
      ...(lines.length > 0 ? lines : ["No Invaders are known in the rooms next door."]),
    ];
  }
}
