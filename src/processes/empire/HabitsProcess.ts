import { Habits, Sight } from "../../combat/Habits";
import { Conduct } from "../../conduct/Conduct";
import { Rules } from "../../conduct/Rules";
import { Process } from "../../kernel/Process";

// Watches the fighting creeps, healers and wall-breakers of players who
// have attacked us, wherever
// our creeps can see them, and keeps a tally of how they behave. The
// battle model plays those players by it.
export class HabitsProcess extends Process {
  static readonly TYPE = "habits";
  // Last tick's sights, by room. Kept outside Memory: it is only good
  // for one tick.
  private static last: Record<string, { at: number; theirs: Record<string, Sight & { owner: string }>; ours: Array<{ x: number; y: number }> }> = {};

  run(): void {
    const players = Memory.players ?? {};
    let watched = 0;
    for (const room of Object.values(Game.rooms)) {
      const ours = room.find(FIND_MY_CREEPS).map((c) => ({ x: c.pos.x, y: c.pos.y }));
      const theirs: Record<string, Sight & { owner: string }> = {};
      if (ours.length > 0) {
        for (const creep of room.find(FIND_HOSTILE_CREEPS)) {
          const owner = creep.owner.username;
          if (Rules.isProtectedNpc(owner) || Rules.isNpcEnemy(owner) || !Conduct.wasHostile(owner)) continue;
          const parts = creep.body.map((p) => p.type);
          // Fighters, healers and wall-breakers (WORK with nothing to
          // carry): how the last two move told most in the first siege.
          const wrecker = parts.filter((p) => p === "work").length >= 5 && !parts.includes("carry");
          if (Rules.offensiveParts(parts) === 0 && !parts.includes("heal") && !wrecker) continue;
          theirs[creep.id] = { id: creep.id, owner, x: creep.pos.x, y: creep.pos.y, hits: creep.hits / creep.hitsMax, reach: parts.includes("ranged_attack") ? 3 : 1 };
        }
      }
      const before = HabitsProcess.last[room.name];
      if (before && before.at === Game.time - 1) {
        for (const now of Object.values(theirs)) {
          const was = before.theirs[now.id];
          const record = players[now.owner];
          if (!was || !record) continue;
          if (!record.habit) record.habit = {};
          Habits.tally(record.habit, was, now, before.ours);
          watched++;
        }
      }
      if (Object.keys(theirs).length > 0) HabitsProcess.last[room.name] = { at: Game.time, theirs, ours };
      else delete HabitsProcess.last[room.name];
    }
    this.state.watched = watched;
  }

  override status(): string {
    return `${this.state.watched ?? 0} enemy fighters watched this tick`;
  }

  explain(): string[] {
    const lines = ["Watches the fighting creeps of players who have attacked us, where our creeps can see them, and tallies each tick: stood still, came closer, backed off, or ran when hurt. Fights are played ahead with that habit."];
    for (const [name, record] of Object.entries(Memory.players ?? {})) {
      if (record.habit) lines.push(`  ${name}: ${Habits.read(record.habit).text}.`);
    }
    if (lines.length === 1) lines.push("Nothing on record yet.");
    return lines;
  }
}
