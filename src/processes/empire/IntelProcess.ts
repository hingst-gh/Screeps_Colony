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
    // A note nobody has refreshed for a very long time says nothing
    // true any more, and Memory is not free.
    const notes = Intel.all();
    for (const name of Object.keys(notes)) if (Game.time - notes[name].at > Tuning.INTEL_FORGET_TICKS) delete notes[name];
    this.state.known = Object.keys(Intel.all()).length;
    this.sleep(Tuning.INTEL_INTERVAL);
  }

  override status(): string {
    return `${this.state.known ?? 0} rooms on record`;
  }

  explain(): string[] {
    const lines = [`Every ${Tuning.INTEL_INTERVAL} ticks, notes what is visible in rooms we do not own. Scouts and observers add to it. Outposts, new rooms and deposits are chosen from these notes.`];
    const notes = Intel.all();
    const players = Intel.players();
    const names = Object.keys(players).sort((a, b) => players[b].owned.length - players[a].owned.length || a.localeCompare(b));
    if (names.length > 0) lines.push("Players seen:");
    for (const name of names) {
      const p = players[name];
      const owned = p.owned.map((o) => `${o.room} (level ${o.lvl ?? "?"}${o.tw ? `, ${o.tw} towers` : ""})`).join(", ");
      const parts = [p.owned.length > 0 ? `owns ${owned}` : "", p.reserved.length > 0 ? `has reserved ${p.reserved.join(", ")}` : ""].filter((e) => e !== "");
      lines.push(`  ${name}: ${parts.join("; ")}`);
    }
    const log = Memory.intelLog ?? [];
    if (log.length > 0) lines.push("Latest changes, newest first:");
    for (const change of [...log].reverse().slice(0, 10)) lines.push(`  ${change.r}: ${change.w} (${Game.time - change.t} ticks ago)`);
    const rooms = Object.keys(notes).sort();
    if (rooms.length > 0) lines.push(`Rooms on record (${rooms.length}):`);
    for (const name of rooms) {
      const n = notes[name];
      const holder = n.owner ? `owned by ${n.owner}${n.lvl !== undefined ? `, level ${n.lvl}` : ""}` : n.reserver ? `reserved by ${n.reserver}` : "unclaimed";
      const extras = [
        n.tw ? `${n.tw} towers` : "",
        n.safe !== undefined && n.safe > Game.time ? `safe mode until tick ${n.safe}` : "",
        n.en ? `${n.en}k energy stored` : "",
        n.min ? `mineral ${n.min}` : "",
        n.lairs > 0 ? "Source Keepers" : "",
        n.core ? "Invader stronghold" : "",
        n.pb && n.pb.until > Game.time ? `power bank (${n.pb.p})` : "",
        n.dep && n.dep.some((d) => d.until > Game.time) ? "deposit" : "",
        n.port ? "portal" : "",
        n.others.length > 0 ? `creeps of ${n.others.join(", ")}` : "",
        n.danger !== undefined && n.danger > Game.time ? `unsafe until tick ${n.danger}` : "",
      ].filter((e) => e !== "");
      lines.push(`  ${name}: ${n.sources.length} sources, ${holder}${extras.length > 0 ? ", " + extras.join(", ") : ""} (seen ${Game.time - n.at} ticks ago)`);
    }
    if (rooms.length === 0) lines.push("No rooms on record yet.");
    return lines;
  }
}
