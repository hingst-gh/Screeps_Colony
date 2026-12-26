// Openings in a room's edge that lead nowhere: a creep that walks in
// there stands in a closed pocket, shut off from the rest of the room
// by rock or by somebody's walls. A creep that finds itself in one
// writes it down here, walks back out, and every creep after it picks
// another opening.
import { Tuning } from "../config/Tuning";

export type Side = "1" | "3" | "5" | "7";

export class Pockets {
  // The opposite edge: leaving a room by its right edge enters the next
  // one by its left.
  static opposite(side: Side): Side {
    return side === "1" ? "5" : side === "5" ? "1" : side === "3" ? "7" : "3";
  }

  // Where along its edge a tile lies: x on the top and bottom, y on the sides.
  static along(side: Side, p: { x: number; y: number }): number {
    return side === "1" || side === "5" ? p.x : p.y;
  }

  // The run of open edge tiles around one tile of that edge.
  static opening(side: Side, at: number, rock: (x: number, y: number) => boolean): { a: number; b: number } {
    const tile = (i: number): boolean => (side === "1" ? rock(i, 0) : side === "5" ? rock(i, 49) : side === "7" ? rock(0, i) : rock(49, i));
    let a = at;
    let b = at;
    while (a > 1 && !tile(a - 1)) a--;
    while (b < 48 && !tile(b + 1)) b++;
    return { a, b };
  }

  // RULE: a pocket is written down for the edge the creep wanted to
  // reach from it. A part of a room shut off from its north edge may
  // lie open to its south one, so the mark turns away only creeps bound
  // the same way.
  static mark(room: string, side: Side, opening: { a: number; b: number }, onward: Side): void {
    const all = (Memory.pockets ??= {});
    const list = (all[room] ??= []);
    const known = list.find((p) => p.s === side && p.a === opening.a && p.b === opening.b && p.o === onward);
    if (known) known.t = Game.time;
    else list.push({ s: side, a: opening.a, b: opening.b, t: Game.time, o: onward });
  }

  // The opening on that edge marked last for a creep bound for `onward`.
  static newest(room: string, side: Side, onward: Side | undefined): { a: number; b: number } | undefined {
    const marks = (Memory.pockets?.[room] ?? []).filter((p) => p.s === side && p.o === onward && onward !== undefined);
    return marks.sort((x, y) => y.t - x.t)[0];
  }

  // The edge of `room` that `next` lies beyond.
  static edgeTo(room: string, next: string | undefined): Side | undefined {
    if (!next) return undefined;
    const exits = (Game.map.describeExits(room) as Record<string, string> | null) ?? {};
    return (Object.keys(exits) as Side[]).find((k) => exits[k] === next);
  }

  // Whether entering `room` by this tile of that edge leads into a
  // pocket somebody found not long ago, for a creep that goes on to
  // the edge `onward`. A mark with no edge noted (written before marks
  // carried one) turns nobody away.
  static shut(room: string, side: Side, at: number, onward: Side | undefined): boolean {
    const list = Memory.pockets?.[room];
    if (!list) return false;
    const fresh = list.filter((p) => Game.time - p.t <= Tuning.POCKET_MEMORY_TICKS);
    if (fresh.length !== list.length) {
      if (fresh.length > 0) Memory.pockets![room] = fresh;
      else delete Memory.pockets![room];
    }
    return onward !== undefined && fresh.some((p) => p.o === onward && p.s === side && at >= p.a && at <= p.b);
  }
}
