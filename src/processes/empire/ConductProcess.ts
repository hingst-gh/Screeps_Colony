import { Conduct } from "../../conduct/Conduct";
import { Rules } from "../../conduct/Rules";
import { Tuning } from "../../config/Tuning";
import { Process } from "../../kernel/Process";

// Keeps the long view of other players, across all rooms. Defense reports
// hostile acts the moment they happen; this process does the slow
// bookkeeping: it notes which players' creeps are in the bot's rooms
// without causing trouble, which is how a Neutral player earns
// Cooperative standing.
export class ConductProcess extends Process {
  static readonly TYPE = "conduct";
  private static readonly INTERVAL = 10;

  run(): void {
    const seen = new Set<string>();
    // Players with armed creeps in our rooms. Waiting there with weapons
    // is tolerated, but it is not the peaceful contact that earns trust.
    const armed = new Set<string>();
    for (const room of Object.values(Game.rooms)) {
      if (!room.controller?.my) continue;
      for (const creep of room.find(FIND_HOSTILE_CREEPS)) {
        seen.add(creep.owner.username);
        if (Rules.offensiveParts(creep.body.map((p) => p.type)) > 0) armed.add(creep.owner.username);
      }
    }
    for (const player of seen) if (!armed.has(player)) Conduct.notePeace(player, ConductProcess.INTERVAL);
    this.state.visitors = [...seen].sort();
    this.state.summary = Conduct.describe();
    this.sleep(ConductProcess.INTERVAL);
  }

  override status(): string {
    const lines = (this.state.summary as string[] | undefined) ?? [];
    const hostile = lines.filter((l) => l.includes("HOSTILE")).length;
    const cooperative = lines.filter((l) => l.includes(": cooperative")).length;
    return `${hostile} hostile, ${cooperative} cooperative`;
  }

  explain(): string[] {
    const visitors = (this.state.visitors as string[] | undefined) ?? [];
    return [
      `Everyone starts Neutral. Only a player's own hostile act makes them Hostile, and it wears off with time: ${Tuning.HOSTILITY_TO_PEACE_RATIO * Tuning.COOPERATIVE_AFTER_PEACE_TICKS} ticks for one attack on a creep, longer for worse or repeated acts.`,
      `A Neutral player becomes Cooperative when you run ally("name"), or after ${Tuning.COOPERATIVE_AFTER_PEACE_TICKS} ticks of their creeps being in our rooms without a hostile act.`,
      "The bot attacks Hostile players only inside its own rooms. It never attacks Neutral or Cooperative players.",
      visitors.length > 0 ? `In our rooms now: ${visitors.join(", ")}.` : "No other player's creeps are in our rooms.",
      ...Conduct.describe(),
      'Commands: players(), ally("name"), unally("name"), forgive("name").',
    ];
  }
}
