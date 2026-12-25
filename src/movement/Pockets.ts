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

  static mark(room: string, side: Side, opening: { a: number; b: number }): void {
    const all = (Memory.pockets ??= {});
    const list = (all[room] ??= []);
    const known = list.find((p) => p.s === side && p.a === opening.a && p.b === opening.b);
    if (known) known.t = Game.time;
    else list.push({ s: side, a: opening.a, b: opening.b, t: Game.time });
  }

  // Whether entering `room` by this tile of that edge leads into a
  // pocket somebody found not long ago.
  static shut(room: string, side: Side, at: number): boolean {
    const list = Memory.pockets?.[room];
    if (!list) return false;
    const fresh = list.filter((p) => Game.time - p.t <= Tuning.POCKET_MEMORY_TICKS);
    if (fresh.length !== list.length) {
      if (fresh.length > 0) Memory.pockets![room] = fresh;
      else delete Memory.pockets![room];
    }
    return fresh.some((p) => p.s === side && at >= p.a && at <= p.b);
  }
}
