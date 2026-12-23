import { Tuning } from "../config/Tuning";
import { Logger } from "./Logger";

export interface PixelFacts {
  bucket: number;
  limit: number;
  average: number; // CPU per tick lately
  peak: number; // the most CPU one tick used lately
  sinceReset: number; // ticks since the bot's code was last loaded
  skipped: number; // processes left out this tick for lack of CPU
  crashed: number;
  threat: number; // the highest threat level in any colony
}

// Turns CPU the colony has no use for into pixels.
//
// A pixel costs the whole bucket (10,000 saved CPU), so right after one
// is made the bot can spend no more than its per-tick limit until the
// bucket refills. That is only harmless when the bot runs far below the
// limit and nothing is going on that could need a burst. Nothing in the
// bot depends on pixels: they belong to the owner.
export class Pixels {
  private static average = 0;
  private static peaks: number[] = [];
  private static sinceReset = 0;

  // Why no pixel is made now, or nothing when one may be.
  static refusal(facts: PixelFacts): string | undefined {
    if (facts.bucket < Tuning.PIXEL_BUCKET) return `the bucket holds ${facts.bucket} of the ${Tuning.PIXEL_BUCKET} a pixel costs`;
    if (facts.sinceReset < Tuning.PIXEL_SETTLE_TICKS) return `the code was loaded ${facts.sinceReset} ticks ago; waiting ${Tuning.PIXEL_SETTLE_TICKS} to know what it uses`;
    if (facts.threat > 0) return "a colony is under threat";
    if (facts.skipped > 0 || facts.crashed > 0) return "a process was skipped or crashed this tick";
    if (facts.average > facts.limit * Tuning.PIXEL_MAX_AVERAGE) return `the bot uses ${facts.average.toFixed(1)} CPU per tick, over ${Math.round(Tuning.PIXEL_MAX_AVERAGE * 100)}% of its limit`;
    if (facts.peak > facts.limit * Tuning.PIXEL_MAX_PEAK) return `a recent tick used ${facts.peak.toFixed(1)} CPU, over ${Math.round(Tuning.PIXEL_MAX_PEAK * 100)}% of its limit`;
    return undefined;
  }

  // Called once at the end of every tick.
  static tick(summary: { skipped: number; crashed: number }): void {
    const cpu = Game.cpu;
    if (typeof cpu?.generatePixel !== "function" || typeof cpu.getUsed !== "function") return;
    const used = cpu.getUsed();
    Pixels.sinceReset++;
    Pixels.average = Pixels.sinceReset === 1 ? used : Pixels.average + (used - Pixels.average) / Tuning.PIXEL_AVERAGE_TICKS;
    Pixels.peaks.push(used);
    if (Pixels.peaks.length > Tuning.PIXEL_SETTLE_TICKS) Pixels.peaks.shift();
    // The cheap test first: nothing else matters while the bucket is not full.
    if (cpu.bucket < Tuning.PIXEL_BUCKET) return;
    let threat = 0;
    for (const colony of Object.values(Memory.colonies ?? {})) threat = Math.max(threat, colony.threat ?? 0);
    const why = Pixels.refusal({
      bucket: cpu.bucket,
      limit: cpu.limit,
      average: Pixels.average,
      peak: Math.max(...Pixels.peaks),
      sinceReset: Pixels.sinceReset,
      skipped: summary.skipped,
      crashed: summary.crashed,
      threat,
    });
    const memory = (Memory.pixels ??= { made: 0 });
    if (why) {
      memory.why = why;
      return;
    }
    if (cpu.generatePixel() === OK) {
      memory.made++;
      memory.last = Game.time;
      delete memory.why;
      Logger.info("Pixels", `Made a pixel from a full bucket (${memory.made} so far); the bot was using ${Pixels.average.toFixed(1)} of ${cpu.limit} CPU per tick`);
    }
  }

  static describe(): string {
    const memory = Memory.pixels;
    if (!memory) return "No pixel made yet. One is made whenever the CPU bucket is full and the bot has no use for it.";
    return `Pixels made by the bot: ${memory.made}${memory.last ? `, the last at tick ${memory.last}` : ""}. ${memory.why ? `Not making one now: ${memory.why}.` : "The next is made when the bucket is full again."}`;
  }
}
