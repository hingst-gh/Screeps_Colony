import { Tuning } from "../config/Tuning";
import { Bodies } from "../creeps/Bodies";

export type JobGroup = "upkeep" | "growth" | "remote" | "defense";

// The colony's books on its spawn: how much spawn time and energy each job
// took, and what the job brought in. Kept in a few fixed-length periods so
// the figures always cover about one creep lifetime and old ones fall out.
// Plain data in, plain data out; nothing here touches the game.
export class SpawnLedger {
  // The job a wish serves. Each remote source is a job of its own, so its
  // cost can be set against what it brings home.
  static job(key: string, role: string): string {
    if (key.startsWith("rminer:") || key.startsWith("rhaul:") || key.startsWith("rroad:")) return `remote:${key.slice(key.indexOf(":") + 1)}`;
    // A reserver serves every source in its room.
    if (key.startsWith("rsv:")) return `remote:room ${key.slice(4)}`;
    return role;
  }

  // What kind of work a job is. Upkeep is what the room cannot run without.
  static group(job: string): JobGroup {
    if (job.startsWith("remote:") || job === "scout") return "remote";
    if (job === "defender") return "defense";
    if (job === "builder" || job === "upgrader" || job === "excessUpgrader") return "growth";
    return "upkeep";
  }

  static empty(now: number): LedgerMemory {
    return { now: { start: now, home: 0, jobs: {} }, past: [] };
  }

  // Close the running period when it is full, and forget the oldest.
  static roll(ledger: LedgerMemory, now: number): void {
    if (now - ledger.now.start < Tuning.LEDGER_PERIOD_TICKS) return;
    ledger.past.push({ ...ledger.now, end: now });
    while (ledger.past.length > Tuning.LEDGER_PERIODS) ledger.past.shift();
    ledger.now = { start: now, home: 0, jobs: {} };
  }

  private static entry(ledger: LedgerMemory, job: string): LedgerJob {
    return (ledger.now.jobs[job] ??= { n: 0, t: 0, e: 0, got: 0 });
  }

  // A creep was started for this job.
  static spawned(ledger: LedgerMemory, job: string, body: BodyPartConstant[]): void {
    const entry = SpawnLedger.entry(ledger, job);
    entry.n += 1;
    entry.t += body.length * CREEP_SPAWN_TIME;
    entry.e += Bodies.cost(body);
  }

  // Energy this job brought to the colony's room.
  static delivered(ledger: LedgerMemory, job: string, amount: number): void {
    SpawnLedger.entry(ledger, job).got += amount;
  }

  // Energy dug from the colony's own sources.
  static harvested(ledger: LedgerMemory, amount: number): void {
    ledger.now.home += amount;
  }

  // Everything on the books, added up.
  static totals(ledger: LedgerMemory, now: number): LedgerTotals {
    const periods = [...ledger.past, ledger.now];
    const jobs: Record<string, LedgerJob> = {};
    let home = 0;
    for (const period of periods) {
      home += period.home;
      for (const [job, entry] of Object.entries(period.jobs)) {
        const sum = (jobs[job] ??= { n: 0, t: 0, e: 0, got: 0 });
        sum.n += entry.n;
        sum.t += entry.t;
        sum.e += entry.e;
        sum.got += entry.got;
      }
    }
    return { ticks: Math.max(1, now - periods[0].start), home, jobs };
  }

  // The share of one spawn's time each job needs to keep its standing
  // wishes filled for good: every creep has to be made again once per
  // lifetime, and making it takes 3 ticks per body part.
  static planned(requests: PlannedWish[], capacity: number): Record<string, number> {
    const shares: Record<string, number> = {};
    for (const wish of requests) {
      const parts = Bodies.build(wish.kind, Math.min(capacity, wish.max ?? capacity)).length;
      const job = SpawnLedger.job(wish.key, wish.role);
      shares[job] = (shares[job] ?? 0) + (wish.want * parts * CREEP_SPAWN_TIME) / CREEP_LIFE_TIME;
    }
    return shares;
  }

  static byGroup(shares: Record<string, number>): Record<JobGroup, number> {
    const groups: Record<JobGroup, number> = { upkeep: 0, growth: 0, remote: 0, defense: 0 };
    for (const [job, share] of Object.entries(shares)) groups[SpawnLedger.group(job)] += share;
    return groups;
  }
}

export interface PlannedWish {
  key: string;
  role: string;
  kind: SpawnRequest["kind"];
  max?: number;
  want: number;
}

export interface LedgerTotals {
  ticks: number;
  home: number;
  jobs: Record<string, LedgerJob>;
}
