import { Tuning } from "../config/Tuning";

// When should a creep's replacement be ordered? Early enough that the new
// one is built and has walked to work by the time the old one dies of age,
// so the job is never left undone.
export class Lifecycle {
  // Ticks before death at which a creep stops counting as alive.
  //   body: the creep's parts (its successor is assumed to be alike)
  //   distance: tiles from the spawn to where it works
  static lead(body: BodyPartConstant[], distance: number): number {
    const moves = body.filter((p) => p === "move").length;
    // Each part that is not MOVE tires the creep; each MOVE recovers one
    // part's worth per tick on open ground. CARRY weighs nothing while
    // empty, which a new creep is.
    const heavy = body.filter((p) => p !== "move" && p !== "carry").length;
    const ticksPerTile = moves === 0 ? 1 : Math.max(1, Math.ceil(heavy / moves));
    return body.length * 3 + distance * ticksPerTile + Tuning.REPLACE_MARGIN_TICKS;
  }

  // RULE: a replacement is ordered early enough to wait its turn at
  // the spawn as well. Replacements are lined up by when each falls
  // due; one whose turn comes later than its due time, because the
  // spawn is still busy or others fall due just before it, is ordered
  // that much sooner (at most `cap` ticks). (Seen live: three remote
  // miners of one colony aged together. One spawn made them one after
  // the other, each started 15 ticks before the old one died, and the
  // sources stood idle 72, 86 and 111 ticks, every life.)
  //   items: ticks to live, lead and body size of each creep that has a wish
  //   busy: ticks the spawns are still held by what they are making, summed
  //   spawns: how many spawns share the work
  // Returns, for each item, the ticks to add to its lead.
  static queue(items: { ttl: number; lead: number; parts: number }[], busy: number, spawns: number, cap: number): number[] {
    const n = Math.max(1, spawns);
    const order = items.map((item, i) => ({ i, due: item.ttl - item.lead, time: (item.parts * 3) / n })).sort((a, b) => a.due - b.due);
    const extra: number[] = items.map(() => 0);
    let clock = busy / n;
    for (const job of order) {
      extra[job.i] = Math.max(0, Math.min(cap, Math.ceil(clock - Math.max(0, job.due))));
      clock = Math.max(clock, job.due) + job.time;
    }
    return extra;
  }

  // The wait at the spawn each creep's replacement has to allow for,
  // by creep name, as the colony's spawn process last worked it out
  // with `queue`. Kept on the heap: after a restart it is 0 until the
  // spawn process has run once.
  private static waits = new Map<string, number>();

  static setWait(name: string, ticks: number): void {
    if (ticks > 0) Lifecycle.waits.set(name, ticks);
    else Lifecycle.waits.delete(name);
  }

  static wait(name: string): number {
    return Lifecycle.waits.get(name) ?? 0;
  }

  // Drops the creeps that are gone (all of them with no argument).
  static forget(alive?: (name: string) => boolean): void {
    for (const name of [...Lifecycle.waits.keys()]) if (!alive || !alive(name)) Lifecycle.waits.delete(name);
  }

  // Does this creep still count as filling its job?
  // RULE: there is one answer to this for the spawn and for every
  // process that counts its own creeps: the creep's lead plus its wait
  // at the spawn. (Seen live: the spawn added the wait and the mining
  // process did not. The spawn made a miner's successor early; mining
  // still counted the old one, took two miners as the crew, and the
  // spawn, which counted one, made a third. Six miners in four rooms
  // were made and at once stepped aside, about 850 energy each.)
  static counts(creep: Creep, lead: number): boolean {
    return creep.spawning || creep.ticksToLive === undefined || creep.ticksToLive > lead + Lifecycle.wait(creep.name);
  }
}
