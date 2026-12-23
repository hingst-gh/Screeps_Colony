import { Tuning } from "../config/Tuning";

export interface DepositNote {
  id: string;
  x: number;
  y: number;
  type: string;
  cd: number; // the wait after the last dig
  until: number; // the tick it disappears
}
export interface DepositChoice {
  room: string;
  rooms: number; // distance in rooms
  note: DepositNote;
}

// Deposits appear in the highway rooms between sectors. Each dig makes
// the next wait longer, so a deposit is worth working while that wait is
// short, and then left for a fresh one.
export class DepositPlan {
  // Highway rooms have a coordinate that ends in 0 (W20S27, E3S20).
  static isHighway(room: string): boolean {
    const match = /^[WE](\d+)[NS](\d+)$/.exec(room);
    return match !== null && (Number(match[1]) % 10 === 0 || Number(match[2]) % 10 === 0);
  }

  // Ticks for a harvester to walk there or back.
  static walk(rooms: number): number {
    return rooms * Tuning.DEPOSIT_TICKS_PER_ROOM + Tuning.DEPOSIT_WALK_MARGIN;
  }

  // Why a deposit is left alone, or nothing when it is worth a trip.
  static refusal(choice: DepositChoice, now: number, guarded: boolean, unsafe: boolean): string | undefined {
    if (guarded) return "a keeper lair stands in that room, and its keeper kills what comes near";
    if (unsafe) return "armed enemies were seen in that room";
    if (choice.note.cd > Tuning.DEPOSIT_MAX_COOLDOWN) return `it has been dug so much that each dig waits ${choice.note.cd} ticks, over the ${Tuning.DEPOSIT_MAX_COOLDOWN} worth working`;
    const left = choice.note.until - now;
    if (left < 2 * DepositPlan.walk(choice.rooms) + Tuning.DEPOSIT_MIN_WORK_TICKS) return `it disappears in ${Math.max(0, left)} ticks, too soon for a trip`;
    return undefined;
  }

  // The freshest deposit first (shortest wait between digs), then the nearest.
  static best(choices: DepositChoice[]): DepositChoice | undefined {
    return [...choices].sort((a, b) => a.note.cd - b.note.cd || a.rooms - b.rooms || a.note.id.localeCompare(b.note.id))[0];
  }

  // What a deposit harvester does this tick.
  //   back: ticks it needs to walk home
  static step(creep: { used: number; free: number; work: number; ticksToLive: number; home: boolean }, back: number, target: boolean): "deliver" | "home" | "dig" | "retire" | "wait" {
    const full = creep.free < creep.work;
    const late = creep.ticksToLive < back;
    if (creep.home) {
      if (creep.used > 0) return "deliver";
      // Not enough life left to walk there, dig a while and walk back.
      if (creep.ticksToLive < 2 * back + Tuning.DEPOSIT_MIN_WORK_TICKS) return "retire";
      return target ? "dig" : "wait";
    }
    if (full || late || !target) return "home";
    return "dig";
  }
}
