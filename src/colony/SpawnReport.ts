import { Tuning } from "../config/Tuning";
import { ColonyStore } from "./ColonyStore";
import { SpawnLedger } from "./SpawnLedger";

// Turns the spawn's books into text for the owner: what the spawn's time
// and the room's energy go to, and what each remote source gives back.
export class SpawnReport {
  static all(): string[] {
    const rooms = Object.keys(Memory.colonies ?? {});
    if (rooms.length === 0) return ["No colonies yet."];
    return rooms.flatMap((room) => SpawnReport.lines(room));
  }

  static lines(roomName: string): string[] {
    const colony = Memory.colonies?.[roomName];
    const room = Game.rooms[roomName];
    if (!colony || !room) return [`No colony in ${roomName}.`];
    const spawns = Math.max(1, room.find(FIND_STRUCTURES).filter((s) => s.structureType === STRUCTURE_SPAWN).length);
    const pct = (share: number): string => `${Math.round(share * 100)}%`;
    const jobName = (job: string): string => {
      if (!job.startsWith("remote:")) return job;
      const id = job.slice(7);
      if (id.startsWith("room ")) return `reservers for ${id.slice(5)}`;
      const source = colony.outposts?.sources.find((s) => s.id === id);
      return source ? `remote source at ${source.x},${source.y} in ${source.room}` : "a remote source no longer used";
    };
    const lines: string[] = [];

    // 1. The plan: what the standing wishes need for good.
    const planned = SpawnLedger.planned(Object.values(colony.spawn), room.energyCapacityAvailable);
    const groups = SpawnLedger.byGroup(planned);
    const total = Object.values(planned).reduce((a, b) => a + b, 0) / spawns;
    lines.push(`Spawn use in ${roomName} (${spawns} spawn${spawns > 1 ? "s" : ""}, bodies for ${room.energyCapacityAvailable} energy)`);
    lines.push(
      `Planned: keeping every standing wish filled takes ${pct(total)} of the spawn's time. ` +
        `Upkeep (pioneers, miners, haulers) ${pct(groups.upkeep / spawns)}, growth (builders, upgraders) ${pct(groups.growth / spawns)}, ` +
        `remote work ${pct(groups.remote / spawns)}, defense ${pct(groups.defense / spawns)}. ` +
        `The plan may reach ${pct(Tuning.SPAWN_BUSY_MAX)}; the rest is margin.`,
    );
    for (const [job, share] of Object.entries(planned).sort((a, b) => b[1] - a[1])) {
      lines.push(`  ${jobName(job)}: ${pct(share / spawns)}`);
    }

    // 2. What really happened.
    const ledger = colony.ledger;
    if (!ledger) return [...lines, "Nothing measured yet."];
    const totals = SpawnLedger.totals(ledger, Game.time);
    const ticks = totals.ticks;
    const jobs = Object.entries(totals.jobs);
    const spawnTicks = jobs.reduce((sum, [, j]) => sum + j.t, 0);
    const spent = jobs.reduce((sum, [, j]) => sum + j.e, 0);
    const remoteIn = jobs.reduce((sum, [, j]) => sum + j.got, 0);
    const income = totals.home + remoteIn;
    const rate = (amount: number): string => (amount / ticks).toFixed(1);
    lines.push(
      `Measured over the last ${ticks} ticks: the spawn was busy ${pct(spawnTicks / (ticks * spawns))} of the time and idle or waiting the rest.`,
    );
    lines.push(
      `Energy in: ${totals.home} from this room's sources (${rate(totals.home)} per tick) and ${remoteIn} brought home from other rooms (${rate(remoteIn)} per tick). ` +
        `Creeps cost ${spent} (${rate(spent)} per tick)` +
        (income > 0 ? `, ${pct(spent / income)} of what came in.` : "."),
    );
    for (const [job, j] of jobs.sort((a, b) => b[1].t - a[1].t)) {
      let line = `  ${jobName(job)}: ${j.n} made, ${pct(j.t / (ticks * spawns))} of spawn time, ${j.e} energy`;
      if (job.startsWith("remote:")) {
        const net = j.got - j.e;
        line += `; brought home ${j.got}, net ${net >= 0 ? "+" : ""}${net}`;
        if (j.t > 0) line += `, ${(net / j.t).toFixed(1)} energy per spawn tick`;
        if (j.e > 0) line += `, ${(j.got / j.e).toFixed(1)} times its cost so far`;
        const source = colony.outposts?.sources.find((s) => s.id === job.slice(7));
        if (source) line += ` (forecast ${source.ratio})`;
      }
      lines.push(line);
    }
    const upkeep = jobs.filter(([job]) => SpawnLedger.group(job) === "upkeep");
    const upkeepTicks = upkeep.reduce((sum, [, j]) => sum + j.t, 0);
    const upkeepEnergy = upkeep.reduce((sum, [, j]) => sum + j.e, 0);
    lines.push(
      `Keeping the room running took ${pct(upkeepTicks / (ticks * spawns))} of spawn time and ${rate(upkeepEnergy)} energy per tick. ` +
        "A remote source's figures start low: its creeps are paid for at once and earn over their whole life.",
    );
    return lines;
  }

  // The share of the spawns' time the colony's wishes plan for, leaving
  // out the remote sources (their crews are weighed one by one) and the
  // creeps that only spend energy nobody else is using. Income comes
  // before optional spending: if those counted here, a colony with
  // unused energy would give up the remote sources that bring it in,
  // and less income never frees the time again.
  static readonly OPTIONAL: string[] = ["excessUpgrader"];

  static plannedWithoutRemotes(roomName: string, capacity: number, spawns: number): number {
    const planned = SpawnLedger.planned(Object.values(ColonyStore.of(roomName).spawn), capacity);
    let sum = 0;
    for (const [job, share] of Object.entries(planned)) if (!job.startsWith("remote:") && !SpawnReport.OPTIONAL.includes(job)) sum += share;
    return sum / Math.max(1, spawns);
  }

  // The share of the spawns' time the remote crews standing now really
  // take: miners, haulers and reservers as they are wished for.
  static plannedRemotes(roomName: string, capacity: number, spawns: number): number {
    const planned = SpawnLedger.planned(Object.values(ColonyStore.of(roomName).spawn), capacity);
    let sum = 0;
    for (const [job, share] of Object.entries(planned)) if (job.startsWith("remote:")) sum += share;
    return sum / Math.max(1, spawns);
  }
}
