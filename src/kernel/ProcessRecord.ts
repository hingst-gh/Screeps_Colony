// How important a process is. When CPU runs short the scheduler drops "low"
// work first and "critical" work never.
export type Priority = "critical" | "high" | "normal" | "low";

export const PRIORITIES: Priority[] = ["critical", "high", "normal", "low"];

// What the bot remembers about one process between ticks. This is the only
// part of a process that survives a global reset, so it is kept small.
export interface ProcessRecord {
  pid: number; // unique number, never reused
  type: string; // which class runs it, e.g. "colony"
  parent: number | null; // pid of the process that started it
  priority: Priority;
  label: string; // human name shown in tree(), e.g. "Colony W24S27"
  state: Record<string, unknown>; // the process's own saved facts
  sleepUntil: number; // do not run before this tick
  lastRun: number; // tick of the last run
  crashes: number; // failures in a row
  skipped: number; // times in a row it wanted to run but CPU was short
}
