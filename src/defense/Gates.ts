import { Logger } from "../kernel/Logger";

// The book of open gates, and the two sweeps that make sure a gate never
// stays open by accident.
//
// A rampart made public stays public until someone orders it shut. So
// the bot never "opens a gate for ten ticks": the Gates process of a
// room must say again, every single tick, that a gate may be open. A
// gate nobody spoke for is shut:
//   - at the end of the tick (settle), which also covers a process that
//     failed, was skipped for lack of CPU, or went to sleep;
//   - at the start of the next tick (sweep), in case the game cut the
//     tick short before its end was reached.
// What neither can cover is the bot not running at all for several
// ticks in a row; see the note in docs/guide/how-it-works.md.
export class Gates {
  static readonly WORD = "gate";

  private static store(): GateMemory {
    if (!Memory.gates) Memory.gates = { open: {} };
    if (!Memory.gates.open) Memory.gates.open = {};
    return Memory.gates;
  }

  static mode(): string | undefined {
    return Memory.gates?.mode;
  }

  static isOpen(id: string): boolean {
    return Memory.gates?.open?.[id] !== undefined;
  }

  // Say that this rampart may be open this tick.
  static open(rampart: StructureRampart): void {
    if (!rampart.isPublic) rampart.setPublic(true);
    Gates.store().open[rampart.id] = Game.time;
  }

  private static shut(id: string): void {
    const rampart = Game.getObjectById(id as Id<StructureRampart>);
    // Always ordered, whatever the rampart looks like right now: an
    // order to open it may have been given earlier this very tick.
    if (rampart && rampart.my) rampart.setPublic(false);
    delete Gates.store().open[id];
  }

  private static close(spokenSince: number): number {
    const open = Memory.gates?.open;
    if (!open) return 0;
    let shut = 0;
    for (const id of Object.keys(open)) {
      if (open[id] >= spokenSince) continue;
      Gates.shut(id);
      shut++;
    }
    return shut;
  }

  // First thing in a tick: a gate that was not spoken for in the last
  // tick is shut before anything else can go wrong.
  static sweep(): void {
    try {
      Gates.close(Game.time - 1);
    } catch (error) {
      Logger.error("Gates", `Start-of-tick sweep failed: ${String(error)}`);
    }
  }

  // Last thing in a tick: every gate nobody spoke for this tick is shut.
  static settle(): void {
    try {
      Gates.close(Game.time);
    } catch (error) {
      Logger.error("Gates", `End-of-tick sweep failed: ${String(error)}`);
    }
  }

  // The owner's switch.
  static set(mode?: string): string {
    const store = Gates.store();
    if (mode === "off" || mode === "unarmed") store.mode = mode;
    else if (mode === "on") delete store.mode;
    else if (mode !== undefined) return `Unknown setting "${mode}". Use gates("on"), gates("unarmed") or gates("off").`;
    const open = Object.keys(store.open).length;
    const now =
      store.mode === "off"
        ? "OFF: every rampart stays private; nobody but us passes."
        : store.mode === "unarmed"
          ? "ON for unarmed league creeps only."
          : "ON: league creeps pass the rampart line; armed ones only where our line shuts a road through the room.";
    return [
      `Ally gates are ${now}`,
      `${open} gate${open === 1 ? " is" : "s are"} open this tick.`,
      "A gate opens only while no creep of a player outside the league is in the room, and shuts the tick one appears.",
      `A league creep gets a gate by walking up to the line, or by saying "${Gates.WORD}" aloud (creep.say("${Gates.WORD}", true)).`,
      'explain("Gates ROOM") shows one room. gates("off") shuts them all for good; gates("unarmed") keeps armed league creeps out everywhere.',
    ].join("\n");
  }

  static install(): void {
    const g = global as unknown as Record<string, unknown>;
    g.gates = (mode?: string) => {
      const text = Gates.set(mode);
      console.log(text);
      return text;
    };
  }
}
