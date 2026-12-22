import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { Lifecycle } from "../../creeps/Lifecycle";
import { Duty, WorkerDuties } from "../../creeps/WorkerDuties";
import { Candidate, OutpostPlan } from "../../outposts/OutpostPlan";
import { RemotePlan } from "../../outposts/RemotePlan";
import { Intel } from "../../world/Intel";
import { RoomView } from "../../world/RoomView";
import { WorldPos } from "../../world/WorldPos";
import { ColonyChild } from "./ColonyChild";
import { ScoutProcess } from "./ScoutProcess";

// Harvests sources in neighbouring rooms for a colony whose own room has
// too few. It decides how many remote sources the colony should have,
// picks them from what the scout has seen, keeps harvesters on each, and
// pulls them home when armed enemies show up there.
//
// A remote harvester digs next door and carries the energy home itself. At
// home it works like a pioneer with what it carries, then goes out again.
export class OutpostsProcess extends ColonyChild {
  static readonly TYPE = "outposts";
  private static readonly EARLY_DUTIES: Duty[] = ["fill", "guard", "tower", "build", "upgrade"];
  private static readonly LEVEL_ONE_DUTIES: Duty[] = ["fill", "upgrade"];
  private static readonly LATER_DUTIES: Duty[] = ["fill", "tower", "stock", "build", "upgrade"];

  run(): void {
    const view = this.view;
    if (!view) return;
    const home = this.roomName;
    const spawn = view.spawns[0];
    const wanted = spawn ? OutpostPlan.wanted(this.stage, view.sources.length) : 0;
    const current = this.colony.outposts?.sources ?? [];

    // Keep the notes on rooms we work in fresh every tick: this is also
    // what notices armed enemies arriving.
    for (const room of new Set(current.map((s) => s.room))) {
      const visible = Game.rooms[room];
      if (visible) Intel.observe(visible);
    }

    const body = Bodies.build("remote", view.room.energyCapacityAvailable);
    const verdicts: string[] = [];
    const candidates: Candidate[] = [];
    if (wanted > 0 && spawn) {
      const me = spawn.owner.username;
      for (const room of ScoutProcess.neighbours(home)) {
        const intel = Intel.of(room);
        const inUse = current.some((s) => s.room === room);
        const refusal = OutpostPlan.refusal(intel, me, Game.time, inUse);
        if (refusal || !intel) {
          verdicts.push(`${room}: not used, ${refusal}`);
          continue;
        }
        for (const source of intel.sources) {
          const distance = Math.ceil(
            WorldPos.range(spawn.pos, { x: source.x, y: source.y, roomName: room }) * Tuning.HAUL_DETOUR,
          );
          const estimate = RemotePlan.estimate(distance, body);
          candidates.push({ room, ...source, distance, pays: estimate.pays });
          verdicts.push(
            `${room} source at ${source.x},${source.y}: about ${distance} tiles away, a harvester would bring home ${estimate.ratio.toFixed(1)} times its cost` +
              (estimate.pays ? "" : `, under the ${Tuning.REMOTE_MIN_RETURN} needed`),
          );
        }
      }
    }

    const chosen = OutpostPlan.choose(candidates, wanted, current.map((s) => s.id));
    const sources: RemoteSourceMemory[] = chosen.map((c) => ({
      room: c.room,
      id: c.id,
      x: c.x,
      y: c.y,
      spots: c.spots,
      capacity: c.capacity,
      distance: c.distance,
      crew: RemotePlan.crew(RemotePlan.estimate(c.distance, body), c.spots, c.capacity),
    }));
    for (const source of sources) {
      if (!current.some((s) => s.id === source.id)) {
        this.decide(`Started harvesting the source at ${source.x},${source.y} in ${source.room}, about ${source.distance} tiles from the spawn, with ${source.crew} harvesters`);
      }
    }
    for (const old of current) {
      if (sources.some((s) => s.id === old.id)) continue;
      const refusal = OutpostPlan.refusal(Intel.of(old.room), spawn?.owner.username ?? "", Game.time, true);
      this.decide(`Stopped harvesting the source at ${old.x},${old.y} in ${old.room}: ${refusal ?? "the colony no longer needs it or it no longer pays"}`);
    }
    this.colony.outposts = { wanted, sources };

    // Wishes: one per source, unless the home room itself is under attack.
    const calm = this.colony.threat < 2;
    for (const source of sources) {
      if (!calm || source.crew === 0) continue;
      ColonyStore.request(home, {
        key: `remote:${source.id}`,
        role: "remote",
        kind: "remote",
        want: source.crew,
        priority: Tuning.SPAWN_PRIORITY_REMOTE,
        memory: { src: source.id, out: source.room },
        lead: Lifecycle.lead(body, source.distance),
        by: this.label,
        reason: `harvesting the source at ${source.x},${source.y} in ${source.room}, about ${source.distance} tiles away`,
      });
    }

    const harvesters = ColonyStore.byRole(home, "remote");
    for (const creep of harvesters) this.direct(creep, view, sources);

    this.state.wanted = wanted;
    this.state.own = view.sources.length;
    this.state.verdicts = verdicts;
    this.state.have = harvesters.length;
  }

  // Give one harvester its next task.
  private direct(creep: Creep, view: RoomView, sources: RemoteSourceMemory[]): void {
    if (creep.spawning) return;
    const home = this.roomName;
    let source = sources.find((s) => s.id === creep.memory.src);
    if (!source && sources.length > 0) {
      // Its source was given up. Move it to the one with the fewest hands.
      const count = (s: RemoteSourceMemory): number =>
        ColonyStore.byRole(home, "remote").filter((c) => c.memory.src === s.id).length;
      source = [...sources].sort((a, b) => count(a) - count(b))[0];
      creep.memory.src = source.id;
      creep.memory.out = source.room;
      creep.memory.req = `remote:${source.id}`;
    }
    const unsafe = !source || Intel.unsafe(source.room);
    const here = creep.pos.roomName;
    const energy = creep.store[RESOURCE_ENERGY];
    const task = (t: TaskMemory): void => {
      creep.memory.task = { ...t, by: this.label };
    };
    const goHome = (why: string): void => {
      const spawn = view.spawns[0];
      task({ t: "travel", id: "", room: home, x: spawn?.pos.x, y: spawn?.pos.y, why });
    };

    // Danger overrides whatever it was doing out there.
    if (unsafe && here !== home) {
      if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== home) {
        goHome(source ? `armed enemies were seen in ${source.room}` : "its source was given up");
      }
      return;
    }
    if (creep.memory.task) return;

    if (here === home) {
      if (energy > 0 || !source || unsafe) {
        const level = view.room.controller?.level ?? 0;
        const duties =
          level < 2 ? OutpostsProcess.LEVEL_ONE_DUTIES : this.stage < 2 ? OutpostsProcess.EARLY_DUTIES : OutpostsProcess.LATER_DUTIES;
        WorkerDuties.assign(creep, view, duties, { by: this.label, allowHarvest: false });
        return;
      }
      task({ t: "travel", id: "", room: source.room, x: source.x, y: source.y, why: `going to dig in ${source.room}` });
      return;
    }
    if (!source) return;
    if (here === source.room) {
      const target = Game.getObjectById(source.id as Id<Source>);
      if (target && creep.store.getFreeCapacity() > 0 && (target.energy > 0 || energy === 0)) {
        task({ t: "harvest", id: source.id, why: `digging in ${source.room} to carry home` });
        return;
      }
    }
    if (energy > 0) goHome("carrying energy home");
    else task({ t: "travel", id: "", room: source.room, x: source.x, y: source.y, why: `going to dig in ${source.room}` });
  }

  override status(): string {
    const sources = this.colony.outposts?.sources ?? [];
    if ((this.state.wanted ?? 0) === 0) return "not needed";
    return `${sources.length} of ${this.state.wanted} remote sources, ${this.state.have ?? 0} harvesters`;
  }

  explain(): string[] {
    const sources = this.colony.outposts?.sources ?? [];
    const wanted = (this.state.wanted as number | undefined) ?? 0;
    const targets = Tuning.INCOME_TARGET_SOURCES;
    const target = targets[Math.min(this.stage, targets.length - 1)];
    const lines = [
      `In stage ${this.stage} a colony aims for the income of ${target} full sources. This room has ${this.state.own ?? "?"}, and a remote source counts as ${Tuning.REMOTE_SOURCE_WORTH}, so it looks for ${wanted} remote sources (at most ${Tuning.OUTPOST_SOURCES_MAX}).`,
    ];
    if (wanted === 0) return lines;
    for (const s of sources) {
      lines.push(`Harvesting ${s.room}, source at ${s.x},${s.y}: about ${s.distance} tiles from the spawn, ${s.crew} harvesters wanted.`);
    }
    if (sources.length === 0) lines.push("No remote source is in use yet.");
    lines.push(`Has ${this.state.have ?? 0} remote harvesters. A source is only used when a harvester brings home at least ${Tuning.REMOTE_MIN_RETURN} times its own cost.`);
    lines.push("While a room is unsafe its harvesters come home and work there like pioneers.");
    lines.push("What it found in the neighbouring rooms:");
    for (const verdict of (this.state.verdicts as string[] | undefined) ?? []) lines.push(`  ${verdict}`);
    if (this.colony.threat >= 2) lines.push("The home room is under attack, so no new harvesters are ordered.");
    return lines;
  }
}
