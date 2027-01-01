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

  // A process that was refused for its cost: the cost it is expected to
  // have fades a little. Without this the average of a process that
  // once ran very long stood for ever, since it only moves on a run,
  // and the process was never let in again (seen live: one run of 94
  // CPU in a cold heap against a limit of 60 shut a rampart planner out
  // for 2,487 ticks with a full bucket).
  fade(pid: number): void {
    const previous = this.averages.get(pid);
    if (previous !== undefined) this.averages.set(pid, previous * (1 - Tuning.PROFILER_FADE));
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
