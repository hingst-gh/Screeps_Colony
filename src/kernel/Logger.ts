import { Tuning } from "../config/Tuning";

const RANK: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };
const COLOUR: Record<LogLevel, string> = {
  debug: "#888888",
  info: "#dddddd",
  warn: "#ffcc00",
  error: "#ff5555",
};

// Console logging with a level per message and a tag naming who is speaking
// (usually a process label). The owner can turn detail up for one tag without
// drowning in everything else: log.level("debug", "Hauling").
//
// Levels are kept in Memory so they survive code uploads and global resets.
export class Logger {
  private static config(): LogMemory {
    if (!Memory.log) Memory.log = { level: "info", tags: {} };
    return Memory.log;
  }

  // Set the default level, or the level for one tag when a tag is given.
  static setLevel(level: LogLevel, tag?: string): void {
    const config = Logger.config();
    if (tag === undefined) config.level = level;
    else config.tags[tag] = level;
  }

  // A tag's own level wins over the default. Tags match by prefix, so
  // "Hauling" also covers "Hauling W24S27".
  static levelFor(tag: string): LogLevel {
    const config = Logger.config();
    let best: string | undefined;
    for (const key in config.tags) {
      if (tag.startsWith(key) && (best === undefined || key.length > best.length)) best = key;
    }
    return best === undefined ? config.level : config.tags[best];
  }

  static debug(tag: string, message: string): void {
    Logger.write("debug", tag, message);
  }
  static info(tag: string, message: string): void {
    Logger.write("info", tag, message);
  }
  static warn(tag: string, message: string): void {
    Logger.write("warn", tag, message);
  }
  static error(tag: string, message: string): void {
    Logger.write("error", tag, message);
  }

  // Email the owner about something serious. Screeps groups identical
  // messages, so the interval stops one problem sending a flood.
  static notify(message: string): void {
    Logger.warn("Notify", message);
    Game.notify(message, Tuning.NOTIFY_INTERVAL_MINUTES);
  }

  private static write(level: LogLevel, tag: string, message: string): void {
    if (RANK[level] < RANK[Logger.levelFor(tag)]) return;
    console.log(`<span style="color:${COLOUR[level]}">[${Game.time}] ${level.toUpperCase()} ${tag}: ${message}</span>`);
  }
}
