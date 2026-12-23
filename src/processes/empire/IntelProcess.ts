import { Tuning } from "../../config/Tuning";
import { Process } from "../../kernel/Process";
import { Intel } from "../../world/Intel";

// Notes down what the bot can see in every room it does not own: through a
// scout, a harvester or anything else of ours that happens to be there.
export class IntelProcess extends Process {
  static readonly TYPE = "intel";

  run(): void {
    for (const room of Object.values(Game.rooms)) {
      if (!room.controller?.my) {
        Intel.observe(room);
        continue;
      }
      // A room that became ours: its old note says so, which stops other
      // colonies treating it as a place to harvest.
      const note = Intel.of(room.name);
      if (note) {
        note.owner = room.controller.owner?.username;
        note.at = Game.time;
        delete note.reserver;
        delete note.resv;
      }
    }
    this.state.known = Object.keys(Intel.all()).length;
    this.sleep(Tuning.INTEL_INTERVAL);
  }

  override status(): string {
    return `${this.state.known ?? 0} rooms on record`;
  }

  explain(): string[] {
    const lines = [`Every ${Tuning.INTEL_INTERVAL} ticks, notes what is visible in rooms we do not own. Outposts are chosen from these notes.`];
    const notes = Intel.all();
    for (const name of Object.keys(notes).sort()) {
      const n = notes[name];
      const holder = n.owner ? `owned by ${n.owner}` : n.reserver ? `reserved by ${n.reserver}` : "unclaimed";
      const extras = [
        n.lairs > 0 ? "Source Keepers" : "",
        n.core ? "Invader stronghold" : "",
        n.others.length > 0 ? `creeps of ${n.others.join(", ")}` : "",
        n.danger !== undefined && n.danger > Game.time ? `unsafe until tick ${n.danger}` : "",
      ].filter((e) => e !== "");
      lines.push(`  ${name}: ${n.sources.length} sources, ${holder}${extras.length > 0 ? ", " + extras.join(", ") : ""} (seen ${Game.time - n.at} ticks ago)`);
    }
    if (lines.length === 1) lines.push("No rooms on record yet.");
    return lines;
  }
}
