import { ColonyStore } from "../../colony/ColonyStore";
import { SpawnLedger } from "../../colony/SpawnLedger";
import { SpawnReport } from "../../colony/SpawnReport";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { Lifecycle } from "../../creeps/Lifecycle";
import { Duty, WorkerDuties } from "../../creeps/WorkerDuties";
import { Matcher } from "../../hauling/Matcher";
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
// Each remote source gets one miner, which walks there and digs for the
// rest of its life, and haulers that carry what it digs to the colony's
// drop-off point: storage, or until that is built the container beside
// where storage will stand. Reserving a room, guarding it and roads are
// later additions to this same arrangement.
export class OutpostsProcess extends ColonyChild {
  static readonly TYPE = "outposts";
  // With a container or storage at the drop-off point everything goes in
  // there. Without one, energy on the ground decays, so the spawn and
  // extensions are topped up on the way and only the rest is put down.
  private static readonly BOXED: Duty[] = ["hub", "fill", "ground"];
  private static readonly UNBOXED: Duty[] = ["fill", "ground"];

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

    const capacity = view.room.energyCapacityAvailable;
    const minerBody = Bodies.build("remoteMiner", capacity);
    const haulerBody = Bodies.build("hauler", capacity);
    const boxed = view.storage !== undefined || view.hubContainer !== undefined;
    const hub = view.hub;
    const dropOff = hub && spawn ? { x: hub.x, y: hub.y, roomName: home } : spawn?.pos;
    const verdicts: string[] = [];
    const candidates: Candidate[] = [];
    // Remote sources compete on what is scarce: energy while making
    // creeps eats more of the income than the spawn's plan is full, spawn
    // time otherwise.
    const spawnCount = Math.max(1, view.spawns.length);
    const timeUse = SpawnReport.plannedWithoutRemotes(home, capacity, spawnCount) / Tuning.SPAWN_BUSY_MAX;
    const books = this.colony.ledger ? SpawnLedger.totals(this.colony.ledger, Game.time) : undefined;
    const spent = books ? Object.values(books.jobs).reduce((sum, j) => sum + j.e, 0) : 0;
    const cameIn = books ? books.home + Object.values(books.jobs).reduce((sum, j) => sum + j.got, 0) : 0;
    const scarce = OutpostPlan.scarce(timeUse, cameIn > 0 ? spent / cameIn : undefined);
    this.state.scarce = scarce;
    if (wanted > 0 && spawn && dropOff) {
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
            WorldPos.range(dropOff, { x: source.x, y: source.y, roomName: room }) * Tuning.HAUL_DETOUR,
          );
          const estimate = RemotePlan.estimate(distance, source.capacity, minerBody, haulerBody, boxed);
          const spawnTicks = (minerBody.length + estimate.haulers * haulerBody.length) * CREEP_SPAWN_TIME;
          const perSpawnTick = spawnTicks > 0 ? (estimate.income - estimate.cost) / spawnTicks : 0;
          const score = scarce === "time" ? perSpawnTick : estimate.ratio;
          candidates.push({ room, ...source, distance, pays: estimate.pays, score });
          verdicts.push(
            `${room} source at ${source.x},${source.y}: about ${distance} tiles from the drop-off point. A miner and ${estimate.haulers} haulers cost ${estimate.cost} and should bring home about ${Math.round(estimate.income)} in the miner's life, ${estimate.ratio.toFixed(1)} times their cost, a net ${perSpawnTick.toFixed(1)} energy per tick of spawn time` +
              (estimate.pays ? "" : `, under the ${Tuning.REMOTE_MIN_RETURN} needed`),
          );
        }
      }
    }

    const chosen = OutpostPlan.choose(candidates, wanted, current.map((s) => s.id));
    const sources: RemoteSourceMemory[] = chosen.map((c) => {
      const estimate = RemotePlan.estimate(c.distance, c.capacity, minerBody, haulerBody, boxed);
      return {
        room: c.room,
        id: c.id,
        x: c.x,
        y: c.y,
        spots: c.spots,
        capacity: c.capacity,
        distance: c.distance,
        haulers: estimate.haulers,
        ratio: Math.round(estimate.ratio * 10) / 10,
      };
    });
    for (const source of sources) {
      if (!current.some((s) => s.id === source.id)) {
        this.decide(`Started harvesting the source at ${source.x},${source.y} in ${source.room}, about ${source.distance} tiles from the drop-off point, with a miner and ${source.haulers} haulers`);
      }
    }
    for (const old of current) {
      if (sources.some((s) => s.id === old.id)) continue;
      const refusal = OutpostPlan.refusal(Intel.of(old.room), spawn?.owner.username ?? "", Game.time, true);
      this.decide(`Stopped harvesting the source at ${old.x},${old.y} in ${old.room}: ${refusal ?? "the colony no longer needs it or it no longer pays"}`);
    }
    this.colony.outposts = { wanted, sources };

    // Wishes: a miner and its haulers per source, unless the home room
    // itself is under attack. The miner comes first: haulers without one
    // have nothing to carry.
    const calm = this.colony.threat < 2;
    const crewOf = (role: "remoteMiner" | "remoteHauler", id: string): number =>
      ColonyStore.byRole(home, role).filter((c) => c.memory.src === id).length;
    const unfinished = view.room
      .find(FIND_CONSTRUCTION_SITES)
      .filter((s) => s.structureType === STRUCTURE_EXTENSION)
      .map((s) => s.progressTotal - s.progress);
    const staffing = OutpostPlan.staffing(
      sources.map((s) => ({
        id: s.id,
        wanted: s.haulers,
        miners: crewOf("remoteMiner", s.id),
        haulers: crewOf("remoteHauler", s.id),
        minerCost: Bodies.cost(minerBody),
        haulerCost: Bodies.cost(haulerBody),
        share:
          ((minerBody.length + s.haulers * haulerBody.length) * CREEP_SPAWN_TIME) /
          CREEP_LIFE_TIME /
          Math.max(1, view.spawns.length),
      })),
      unfinished.length > 0 ? Math.min(...unfinished) : undefined,
      Tuning.SPAWN_BUSY_MAX - SpawnReport.plannedWithoutRemotes(home, capacity, view.spawns.length),
    );
    this.state.waiting = staffing
      .filter((s) => s.wait)
      .map((s) => {
        const source = sources.find((x) => x.id === s.id);
        return `No creeps are being ordered for the source at ${source?.x},${source?.y} in ${source?.room}: ${s.wait}.`;
      });
    for (const source of sources) {
      if (!calm) {
        ColonyStore.withdraw(home, `rminer:${source.id}`);
        ColonyStore.withdraw(home, `rhaul:${source.id}`);
        continue;
      }
      if (staffing.find((s) => s.id === source.id)?.wait) {
        ColonyStore.withdraw(home, `rminer:${source.id}`);
        ColonyStore.withdraw(home, `rhaul:${source.id}`);
        continue;
      }
      const where = `the source at ${source.x},${source.y} in ${source.room}, about ${source.distance} tiles away`;
      ColonyStore.request(home, {
        key: `rminer:${source.id}`,
        role: "remoteMiner",
        kind: "remoteMiner",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_REMOTE_MINER,
        memory: { src: source.id, out: source.room },
        lead: Lifecycle.lead(minerBody, source.distance),
        by: this.label,
        reason: `digging ${where}`,
      });
      ColonyStore.request(home, {
        key: `rhaul:${source.id}`,
        role: "remoteHauler",
        kind: "hauler",
        want: source.haulers,
        priority: Tuning.SPAWN_PRIORITY_REMOTE_HAULER,
        memory: { src: source.id, out: source.room },
        lead: Lifecycle.lead(haulerBody, source.distance),
        by: this.label,
        reason: `carrying home what is dug at ${where}`,
      });
    }

    const miners = ColonyStore.byRole(home, "remoteMiner");
    const haulers = ColonyStore.byRole(home, "remoteHauler");
    // The books: whatever a remote hauler carried last tick and no longer
    // carries, while it stands in the home room, was handed in.
    for (const creep of haulers) {
      const carried = creep.store.getUsedCapacity(RESOURCE_ENERGY);
      const handedIn = (creep.memory.had ?? 0) - carried;
      if (handedIn > 0 && creep.room.name === home && creep.memory.src) {
        SpawnLedger.delivered(ColonyStore.ledger(home), `remote:${creep.memory.src}`, handedIn);
      }
      creep.memory.had = carried;
    }
    for (const creep of [...miners, ...haulers]) this.direct(creep, view, sources, boxed);

    this.state.wanted = wanted;
    this.state.own = view.sources.length;
    this.state.verdicts = verdicts;
    this.state.miners = miners.length;
    this.state.haulers = haulers.length;
    this.state.boxed = boxed;
  }

  // Give one remote miner or hauler its next task.
  private direct(creep: Creep, view: RoomView, sources: RemoteSourceMemory[], boxed: boolean): void {
    if (creep.spawning) return;
    const home = this.roomName;
    const role = creep.memory.role as "remoteMiner" | "remoteHauler";
    let source = sources.find((s) => s.id === creep.memory.src);
    if (!source && sources.length > 0) {
      // Its source was given up. Move it to the one with the fewest like it.
      const count = (s: RemoteSourceMemory): number =>
        ColonyStore.byRole(home, role).filter((c) => c.memory.src === s.id).length;
      source = [...sources].sort((a, b) => count(a) - count(b))[0];
      creep.memory.src = source.id;
      creep.memory.out = source.room;
      creep.memory.req = `${role === "remoteMiner" ? "rminer" : "rhaul"}:${source.id}`;
    }
    const unsafe = !source || Intel.unsafe(source.room);
    const here = creep.pos.roomName;
    const energy = creep.store[RESOURCE_ENERGY];
    const task = (t: TaskMemory): void => {
      creep.memory.task = { ...t, by: this.label };
    };
    const goHome = (why: string): void => {
      const hub = view.hub ?? view.spawns[0]?.pos;
      task({ t: "travel", id: "", room: home, x: hub?.x, y: hub?.y, why });
    };
    const goOut = (s: RemoteSourceMemory): void => {
      task({ t: "travel", id: "", room: s.room, x: s.x, y: s.y, why: `going to the source in ${s.room}` });
    };

    // Danger overrides whatever it was doing out there.
    if (unsafe && here !== home) {
      if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== home) {
        goHome(source ? `armed enemies were seen in ${source.room}` : "its source was given up");
      }
      return;
    }
    if (creep.memory.task) return;

    if (role === "remoteMiner") {
      if (!source || unsafe) return; // waits at home
      if (here !== source.room) goOut(source);
      else task({ t: "mine", id: source.id, why: `digging in ${source.room}; haulers collect what falls` });
      return;
    }

    // Haulers.
    if (here === home) {
      if (energy > 0) {
        WorkerDuties.assign(creep, view, boxed ? OutpostsProcess.BOXED : OutpostsProcess.UNBOXED, { by: this.label, allowHarvest: false });
      } else if (source && !unsafe) {
        goOut(source);
      }
      return;
    }
    if (!source) return;
    if (here !== source.room) {
      if (energy > 0) goHome("carrying energy home");
      else goOut(source);
      return;
    }
    const free = creep.store.getFreeCapacity();
    const remote = RoomView.of(creep.room);
    const at = { x: source.x, y: source.y };
    const pile =
      free > 0
        ? remote.dropped
            .filter((p) => Matcher.range(p.pos, at) <= Tuning.TRAVEL_ARRIVE_RANGE && p.amount - remote.reserved(p.id) >= Tuning.MIN_PICKUP)
            .sort((a, b) => b.amount - a.amount)[0]
        : undefined;
    if (pile) {
      remote.claim(pile.id, free);
      task({ t: "pickup", id: pile.id, why: `collecting what the miner dug in ${source.room}` });
    } else if (free === 0 || energy >= creep.store.getCapacity() * Tuning.REMOTE_HAULER_LEAVE_AT) {
      goHome("carrying energy home");
    } else if (Matcher.range(creep.pos, at) > Tuning.TRAVEL_ARRIVE_RANGE) {
      goOut(source);
    }
    // Otherwise it waits beside the source for the pile to grow.
  }

  override status(): string {
    const sources = this.colony.outposts?.sources ?? [];
    if ((this.state.wanted ?? 0) === 0) return "not needed";
    return `${sources.length} of ${this.state.wanted} remote sources, ${this.state.miners ?? 0} miners, ${this.state.haulers ?? 0} haulers`;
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
      lines.push(`Working ${s.room}, source at ${s.x},${s.y}: about ${s.distance} tiles from the drop-off point, 1 miner and ${s.haulers} haulers, expected to bring home ${s.ratio} times their cost.`);
    }
    if (sources.length === 0) lines.push("No remote source is in use yet.");
    lines.push(`Has ${this.state.miners ?? 0} remote miners and ${this.state.haulers ?? 0} remote haulers. A source is only used when it should bring home at least ${Tuning.REMOTE_MIN_RETURN} times the cost of its miner plus its haulers.`);
    const hub = this.colony.hub;
    lines.push(
      this.state.boxed
        ? "Haulers hand everything in at the drop-off point (storage, or the container beside where storage will stand)."
        : `The drop-off container${hub ? ` at ${hub.x},${hub.y}` : ""} is not built yet, so haulers top up the spawn and extensions first and put the rest on the ground there. Energy on the ground decays, and that loss is counted.`,
    );
    lines.push("While a room is unsafe its miner and haulers come home and wait.");
    lines.push("What it found in the neighbouring rooms:");
    for (const verdict of (this.state.verdicts as string[] | undefined) ?? []) lines.push(`  ${verdict}`);
    lines.push(
      this.state.scarce === "time"
        ? "Spawn time is the scarcer thing now, so sources are ranked by net energy per tick of spawn time."
        : "Energy is the scarcer thing now, so sources are ranked by energy brought home per energy spent on their crew.",
    );
    lines.push("Sources are crewed one at a time, best first, and a source short of creeps waits while an extension could be finished for less than its missing creeps cost.");
    for (const line of (this.state.waiting as string[] | undefined) ?? []) lines.push(line);
    if (this.colony.threat >= 2) lines.push("The home room is under attack, so no new remote creeps are ordered.");
    return lines;
  }
}
