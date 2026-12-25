import { Tuning } from "../config/Tuning";

// Raids on a named player's outposts: which rooms to look at, whom to
// hit, and when to leave. Only that player's creeps are ever targets
// (docs/guide/siege-plan.md, "cutting off the outposts").
const COST: Record<string, number> = { work: 100, carry: 50, move: 50, attack: 80, ranged_attack: 150, heal: 250, tough: 10, claim: 600 };

export class Raid {
  // Rooms with no controller to reserve and no miner of a player: the
  // crossroads lanes, and the nine rooms in the middle of a sector.
  static barren(room: string): boolean {
    const m = /^[WE](\d+)[NS](\d+)$/.exec(room);
    if (!m) return true;
    const x = Number(m[1]) % 10;
    const y = Number(m[2]) % 10;
    return x === 0 || y === 0 || (x >= 4 && x <= 6 && y >= 4 && y <= 6);
  }

  // The rooms within reach of the target that could be its outposts.
  static candidates(target: string, exits: (room: string) => Record<string, string> | null | undefined, skip: (room: string) => boolean): string[] {
    const found: string[] = [];
    const seen = new Set([target]);
    let ring = [target];
    for (let step = 0; step < Tuning.SIEGE_RAID_RANGE; step++) {
      const next: string[] = [];
      for (const room of ring) {
        for (const other of Object.values(exits(room) ?? {})) {
          if (seen.has(other)) continue;
          seen.add(other);
          if (Raid.barren(other)) continue;
          next.push(other);
          if (!skip(other)) found.push(other);
        }
      }
      ring = next;
    }
    return found;
  }

  static cost(creep: Creep): number {
    return creep.body.reduce((sum, p) => sum + (COST[p.type] ?? 0), 0);
  }

  static parts(creep: Creep, type: string): number {
    return creep.body.filter((p) => p.type === type && p.hits > 0).length;
  }

  // What a creep can do to another in a tick, healing included.
  static strength(creep: Creep): number {
    return Raid.parts(creep, "attack") * 30 + Raid.parts(creep, "ranged_attack") * 10 + Raid.parts(creep, "heal") * 12;
  }

  static armed(creep: Creep): boolean {
    return Raid.parts(creep, "attack") + Raid.parts(creep, "ranged_attack") > 0;
  }

  // One tile a tick on plain ground: as many MOVE as other parts.
  static quick(creep: Creep): boolean {
    const moves = Raid.parts(creep, "move");
    return moves * 2 >= creep.body.length;
  }

  // The step that takes a creep furthest from those who would strike
  // it, not into a wall and not onto the room's edge. Nothing when no
  // step is better than standing.
  static away(from: { x: number; y: number }, threats: Array<{ x: number; y: number }>, wall: (x: number, y: number) => boolean): number | undefined {
    const near = (x: number, y: number): number => Math.min(...threats.map((t) => Math.max(Math.abs(t.x - x), Math.abs(t.y - y))));
    const steps = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
    let best: number | undefined;
    let bestRange = near(from.x, from.y);
    steps.forEach(([dx, dy], i) => {
      const x = from.x + dx;
      const y = from.y + dy;
      if (x < 1 || y < 1 || x > 48 || y > 48 || wall(x, y)) return;
      const range = near(x, y);
      if (range > bestRange) {
        bestRange = range;
        best = i + 1;
      }
    });
    return best;
  }

  // Whom to hit first: what can hurt us, then the reserver, the miners,
  // the haulers. Nearest within a kind.
  static pick(from: Creep, foes: Creep[]): Creep | undefined {
    const rank = (c: Creep): number => (Raid.armed(c) ? 0 : Raid.parts(c, "claim") > 0 ? 1 : Raid.parts(c, "work") > 0 ? 2 : 3);
    return [...foes].sort((a, b) => rank(a) - rank(b) || from.pos.getRangeTo(a) - from.pos.getRangeTo(b))[0];
  }

  // The next room to visit: not one to avoid, and the one looked at
  // longest ago. Nothing when every room was looked at lately.
  static next(rooms: string[], quiet: Record<string, number>, avoid: Record<string, number>, now: number, from?: string): string | undefined {
    const open = rooms.filter((r) => r !== from && (avoid[r] ?? 0) <= now && (quiet[r] === undefined || now - quiet[r] >= Tuning.SIEGE_RAID_REVISIT));
    return open.sort((a, b) => (quiet[a] ?? 0) - (quiet[b] ?? 0))[0];
  }
}
