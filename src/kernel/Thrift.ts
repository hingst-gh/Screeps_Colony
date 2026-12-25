import { Logger } from "./Logger";

// What the bot gives up when it has more to do than the account's CPU
// pays for.
//
// The scheduler already skips less important processes on a tick that
// runs long, but processes are the small part: most CPU goes to the
// orders creeps give the game (0.2 each), and those depend on how many
// creeps there are. So a lasting shortage is answered by keeping fewer
// optional creeps: every level of thrift takes one remote source off
// each colony (the worst first; its crew is not replaced, and the extra
// upgraders its energy fed go with it), and from level 1 no crews are
// sent to power banks or deposits.
//
// The sign of a shortage is a bucket that is low AND still falling. A
// low bucket that is filling up again (after a pixel was made, or after
// a burst of planning) is no reason to give anything up.
export class Thrift {
  static readonly CHECK_TICKS = 100;
  static readonly BUCKET = 4000; // below this and falling: one level up
  static readonly URGENT = 1500; // below this a level may follow the last at once
  static readonly RELIEF = 7000; // above this and not falling: one level down
  static readonly UP_TICKS = 500; // creeps are not replaced: give a step time to show
  static readonly DOWN_TICKS = 1000;
  static readonly MAX = 4;
  // A pixel takes 10,000 out of the bucket at once. For this long after
  // one, only a bucket that falls this much between two looks counts as
  // falling: a bucket that is being refilled wobbles by a few points.
  static readonly PIXEL_TICKS = 1000;
  static readonly PIXEL_DROP = 300;

  // 0: nothing given up. Read by the processes that order optional creeps.
  static level(): number {
    const bucket = Game.cpu?.bucket;
    if (typeof bucket !== "number") return 0;
    const memory = (Memory.thrift ??= { level: 0, at: Game.time, seen: Game.time, bucket });
    if (Game.time - memory.seen < Thrift.CHECK_TICKS) return memory.level;
    // RULE: making a pixel is not a shortage. A look with a pixel made
    // since the last one compares nothing (seen live: the drop from one
    // pixel went for two levels and both remote sources were given up).
    const pixel = Memory.pixels?.last;
    if (pixel !== undefined && pixel >= memory.seen) {
      memory.seen = Game.time;
      memory.bucket = bucket;
      return memory.level;
    }
    const afterPixel = pixel !== undefined && Game.time - pixel < Thrift.PIXEL_TICKS;
    const before = afterPixel ? memory.bucket - Thrift.PIXEL_DROP : memory.bucket;
    const next = Thrift.next(memory.level, bucket, before, Game.time - memory.at);
    if (next !== memory.level) {
      Logger.warn(
        "Thrift",
        next > memory.level
          ? `The CPU bucket is at ${bucket} and falling: thrift level ${next}. Each colony works ${next} remote source${next === 1 ? "" : "s"} fewer, and no crews go to power banks or deposits.`
          : `The CPU bucket is back at ${bucket}: thrift level ${next}.`,
      );
      memory.level = next;
      memory.at = Game.time;
    }
    memory.seen = Game.time;
    memory.bucket = bucket;
    return memory.level;
  }

  // The level to go to, from the bucket now and at the last look.
  //   since: ticks since the level last changed
  static next(level: number, bucket: number, before: number, since: number): number {
    const falling = bucket < before;
    if (bucket < Thrift.BUCKET && falling && level < Thrift.MAX && (since >= Thrift.UP_TICKS || level === 0 || bucket < Thrift.URGENT)) return level + 1;
    if (bucket >= Thrift.RELIEF && !falling && level > 0 && since >= Thrift.DOWN_TICKS) return level - 1;
    return level;
  }

  // How many remote sources a colony works, of those it would like.
  static remotes(wanted: number): number {
    return Math.max(0, wanted - Thrift.level());
  }

  // Why no optional crew is sent out, or nothing when one may be.
  static refusal(): string | undefined {
    return Thrift.level() > 0 ? `the account is short of CPU (thrift level ${Thrift.level()}, see thrift())` : undefined;
  }

  static describe(): string {
    const level = Thrift.level();
    const bucket = Game.cpu.bucket;
    const lines = [
      level === 0
        ? `Thrift: nothing is given up. The CPU bucket holds ${bucket}.`
        : `Thrift level ${level} since tick ${Memory.thrift?.at}: each colony works ${level} remote source${level === 1 ? "" : "s"} fewer than it would like, and no crews go to power banks or deposits. The CPU bucket holds ${bucket}.`,
      `A level is added when the bucket is under ${Thrift.BUCKET} and still falling at a look (every ${Thrift.CHECK_TICKS} ticks, at most one level in ${Thrift.UP_TICKS} ticks unless it is under ${Thrift.URGENT}), up to ${Thrift.MAX}. One is taken off when it is back over ${Thrift.RELIEF} and not falling, at most one in ${Thrift.DOWN_TICKS} ticks.`,
      `A low bucket that is filling up again changes nothing, and neither does the drop from making a pixel; for ${Thrift.PIXEL_TICKS} ticks after a pixel only a fall of ${Thrift.PIXEL_DROP} between two looks counts. cpu() shows what the CPU goes to.`,
    ];
    return lines.join("\n");
  }

  static install(): void {
    (globalThis as unknown as { thrift: () => string }).thrift = () => Thrift.describe();
  }
}
