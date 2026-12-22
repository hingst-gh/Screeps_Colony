import { Tuning } from "../config/Tuning";
import { Logger } from "../kernel/Logger";

// Computer-run owners. Invaders and Source Keepers always attack, so they
// are always fair targets. "Screeps" owns neutral things such as caravans
// and is never a target.
const ALWAYS_HOSTILE = ["Invader", "Source Keeper"];
const NEVER_HOSTILE = ["Screeps"];

// The rules for how other players are treated. Every part of the bot that
// could harm someone asks here first; nothing else decides who is hostile.
//
// This is the minimal version: a player is Neutral until they commit a
// hostile act, then Hostile for a while, then Neutral again. Cooperative
// players, gifts and territory rules come in a later change.
export class Conduct {
  private static players(): { [name: string]: PlayerMemory } {
    if (!Memory.players) Memory.players = {};
    return Memory.players;
  }

  // May the bot fire on a creep belonging to this owner?
  static mayTarget(owner: string): boolean {
    if (ALWAYS_HOSTILE.includes(owner)) return true;
    if (NEVER_HOSTILE.includes(owner)) return false;
    return Conduct.isHostile(owner);
  }

  static isHostile(player: string): boolean {
    const record = Conduct.players()[player];
    return record !== undefined && record.hostileUntil > Game.time;
  }

  // Note a hostile act. The player is hostile from now until
  // HOSTILE_TICKS after their most recent act.
  static record(player: string, room: string, what: string): void {
    if (ALWAYS_HOSTILE.includes(player) || NEVER_HOSTILE.includes(player)) return;
    const players = Conduct.players();
    const wasHostile = Conduct.isHostile(player);
    const record = players[player] ?? (players[player] = { hostileUntil: 0, acts: [] });
    record.hostileUntil = Game.time + Tuning.HOSTILE_TICKS;
    record.acts.push({ tick: Game.time, room, what });
    while (record.acts.length > Tuning.ACTS_KEPT) record.acts.shift();
    if (!wasHostile) {
      Logger.notify(`Player ${player} is now treated as hostile: ${what} in ${room} at tick ${Game.time}.`);
    }
  }

  // Owner override: treat the player as neutral again from now.
  static forgive(player: string): boolean {
    const record = Conduct.players()[player];
    if (!record) return false;
    record.hostileUntil = 0;
    return true;
  }

  static describe(): string[] {
    const players = Conduct.players();
    const names = Object.keys(players).sort();
    if (names.length === 0) return ["No player has ever acted hostile. Everyone is neutral."];
    const lines: string[] = [];
    for (const name of names) {
      const record = players[name];
      const left = record.hostileUntil - Game.time;
      lines.push(`${name}: ${left > 0 ? `HOSTILE for ${left} more ticks` : "neutral (forgiven or expired)"}`);
      for (const act of record.acts) lines.push(`  tick ${act.tick} in ${act.room}: ${act.what}`);
    }
    return lines;
  }
}
