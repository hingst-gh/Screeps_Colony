import { Habit } from "./Playbooks";

// What has been seen of how a player's fighting creeps behave near ours.
// It is a tally of single ticks: did the creep stand, come closer, keep
// its distance, or run when hurt. The battle model plays that player by
// the habit seen most; with too little seen it plays the worst case.
export interface Sight {
  id: string;
  x: number;
  y: number;
  hits: number; // as a share of full health, 0 to 1
  reach: number; // 1 for close fighters, 3 for ranged
}

export interface Reading {
  habit: Habit | undefined; // undefined: not enough seen
  retreatAt: number; // share of health under which they run; 0 if never seen
  seen: number; // ticks on record
  text: string;
}

const range = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

export class Habits {
  static readonly ENOUGH = 20; // ticks on record before a habit is believed
  static readonly MOST = 400; // the tally is halved above this, so old habits fade
  static readonly NEAR = 8; // only creeps this near one of ours tell us anything

  // One tick of one creep, compared with the tick before.
  //   ours: where our creeps stood last tick
  static tally(record: HabitMemory, before: Sight, now: Sight, ours: Array<{ x: number; y: number }>): void {
    let was = Infinity;
    let is = Infinity;
    for (const o of ours) {
      was = Math.min(was, range(before, o));
      is = Math.min(is, range(now, o));
    }
    if (was > Habits.NEAR) return;
    const moved = before.x !== now.x || before.y !== now.y;
    if (moved && is > was && before.hits < 0.95) {
      // Ran while hurt: remember at what health, as a running average.
      record.f = (record.f ?? 0) + 1;
      record.fa = ((record.fa ?? before.hits) * (record.f - 1) + before.hits) / record.f;
    } else if (!moved) record.h = (record.h ?? 0) + 1;
    else if (is < was) record.c = (record.c ?? 0) + 1;
    else if (was <= now.reach + 1) record.k = (record.k ?? 0) + 1;
    else record.h = (record.h ?? 0) + 1;
    if ((record.h ?? 0) + (record.c ?? 0) + (record.k ?? 0) > Habits.MOST) {
      for (const key of ["h", "c", "k", "f"] as const) if (record[key] !== undefined) record[key] = Math.floor(record[key]! / 2);
    }
  }

  static read(record: HabitMemory | undefined): Reading {
    const h = record?.h ?? 0;
    const c = record?.c ?? 0;
    const k = record?.k ?? 0;
    const seen = h + c + k;
    const retreatAt = record?.f && record.f >= 3 ? Math.round((record.fa ?? 0) * 100) / 100 : 0;
    if (seen < Habits.ENOUGH) return { habit: undefined, retreatAt, seen, text: `too little seen (${seen} ticks), so the worst case is assumed` };
    const habit: Habit = c >= h && c >= k ? "chase" : k >= h ? "kite" : "hold";
    const share = (n: number): string => `${Math.round((n / seen) * 100)}%`;
    const words = habit === "chase" ? "come at our creeps" : habit === "kite" ? "keep their distance and shoot" : "hold their ground";
    return {
      habit,
      retreatAt,
      seen,
      text: `their fighters mostly ${words} (held ${share(h)}, closed in ${share(c)}, backed off ${share(k)} of ${seen} ticks)${retreatAt > 0 ? `, and run when under ${Math.round(retreatAt * 100)}% health` : ""}`,
    };
  }
}
