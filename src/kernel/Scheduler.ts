import { Tuning } from "../config/Tuning";
import { PRIORITIES, Priority, ProcessRecord } from "./ProcessRecord";

// Decides which processes run this tick and in what order. It holds no
// state: every answer is worked out from the records and the CPU numbers,
// which makes its behaviour easy to test and to reason about.
export class Scheduler {
  // The tier a process is treated as right now. A process that has waited
  // too long is bumped up one tier so it cannot be starved forever, but
  // nothing is ever bumped into "critical".
  static effectiveTier(record: ProcessRecord, tick: number): Priority {
    if (record.priority === "critical" || record.priority === "high") return record.priority;
    const wantedSince = Math.max(record.lastRun, record.sleepUntil);
    if (tick - wantedSince <= Tuning.AGING_TICKS) return record.priority;
    return record.priority === "low" ? "normal" : "high";
  }

  // Processes that want to run this tick: most important tier first, and
  // inside a tier whoever has waited longest.
  static order(records: ProcessRecord[], tick: number): ProcessRecord[] {
    const rank = (r: ProcessRecord): number => PRIORITIES.indexOf(Scheduler.effectiveTier(r, tick));
    return records
      .filter((r) => r.sleepUntil <= tick)
      .sort((a, b) => rank(a) - rank(b) || a.lastRun - b.lastRun || a.pid - b.pid);
  }

  // The share of the CPU limit at which each tier stops running, adjusted
  // for the bucket: stricter when savings are low, more generous when full.
  static thresholds(bucket: number): Record<Priority, number> {
    let low: number = Tuning.CPU_SHED_LOW;
    let normal: number = Tuning.CPU_SHED_NORMAL;
    let high: number = Tuning.CPU_SHED_HIGH;
    if (bucket < Tuning.BUCKET_TIGHT) {
      low *= Tuning.TIGHT_FACTOR;
      normal *= Tuning.TIGHT_FACTOR;
      high *= Tuning.TIGHT_FACTOR;
    } else if (bucket >= Tuning.BUCKET_FULL) {
      low = Math.min(high, low + Tuning.FULL_BONUS);
      normal = Math.min(high, normal + Tuning.FULL_BONUS);
    }
    return { critical: Infinity, high, normal, low };
  }

  // Should a process of this tier run, given how much of the limit is used
  // and how much it is expected to cost (both as a share of the limit)?
  static shouldRun(tier: Priority, usedRatio: number, predictedRatio: number, bucket: number): boolean {
    if (tier === "critical") return true;
    return usedRatio + predictedRatio < Scheduler.thresholds(bucket)[tier];
  }
}
