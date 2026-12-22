import { Tuning } from "../config/Tuning";

// Remembers roughly how much CPU each process costs, so the scheduler can
// tell whether a process will still fit in what is left of the tick.
// The numbers live in the heap only: after a reset they are simply relearned.
export class Profiler {
  private readonly averages = new Map<number, number>();
  private readonly lasts = new Map<number, number>();

  record(pid: number, cost: number): void {
    const previous = this.averages.get(pid);
    // A moving average: recent runs count more, one odd tick does not dominate.
    const average =
      previous === undefined ? cost : previous + Tuning.PROFILER_ALPHA * (cost - previous);
    this.averages.set(pid, average);
    this.lasts.set(pid, cost);
  }

  average(pid: number): number {
    return this.averages.get(pid) ?? 0;
  }

  last(pid: number): number {
    return this.lasts.get(pid) ?? 0;
  }

  forget(pid: number): void {
    this.averages.delete(pid);
    this.lasts.delete(pid);
  }
}
