import { Tuning } from "../config/Tuning";
import { SiegeMap } from "./EntryScore";

interface Tile {
  x: number;
  y: number;
}

export interface Form {
  since: number;
  tiles: Tile[];
  who: { [creep: string]: number };
}

// Where a squad stands while it gathers just inside the target room.
//
// WHY: creeps cross a border in single file. If the first ones stop on
// the tiles inside the crossing, the next arrive on the exit tile with
// no free tile to step to, and the game carries them out and in again
// every tick. And a spot picked by offset from the crossing can lie on
// the defender's wall line, where the squad then queues under fire.
//
// RULE: every creep gets a tile of its own, reached on foot from the
// crossing without passing a wall, at least FORM_UP_DOOR tiles from the
// crossing and never beside a wall or rampart. The tiles are listed
// nearest first; the first creep in takes the farthest, so nobody has
// to squeeze past in a passage one tile wide.
export class FormUp {
  // The game's direction numbers by step (x right, y down).
  private static readonly DIRECTION: Record<string, DirectionConstant> = { "0,-1": 1, "1,-1": 2, "1,0": 3, "1,1": 4, "0,1": 5, "-1,1": 6, "-1,0": 7, "-1,-1": 8 };
  static tiles(map: SiegeMap, entry: Tile, n: number): Tile[] {
    const key = (t: Tile): number => t.x * 50 + t.y;
    const closed = new Set<number>([...map.barriers, ...map.solid].map(key));
    const fromWall = (t: Tile): number => map.barriers.reduce((min, b) => Math.min(min, Math.max(Math.abs(b.x - t.x), Math.abs(b.y - t.y))), 99);
    const fromDoor = (t: Tile): number => Math.max(Math.abs(entry.x - t.x), Math.abs(entry.y - t.y));
    // All ground in walking reach of the crossing, nearest first.
    const reach: Array<Tile & { d: number }> = [];
    const seen = new Set<number>([key(entry)]);
    let ring: Tile[] = [entry];
    for (let d = 1; d <= Tuning.SIEGE_FORM_UP_REACH && ring.length > 0; d++) {
      const next: Tile[] = [];
      for (const from of ring) {
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const t = { x: from.x + dx, y: from.y + dy };
            if (t.x < 1 || t.y < 1 || t.x > 48 || t.y > 48 || seen.has(key(t))) continue;
            seen.add(key(t));
            if (!map.walkable(t.x, t.y) || closed.has(key(t))) continue;
            next.push(t);
            reach.push({ ...t, d });
          }
        }
      }
      ring = next;
    }
    // Strict first; where the ground is too tight for the whole squad,
    // the door rule gives way before the wall rule does.
    for (const [door, wall] of [
      [Tuning.SIEGE_FORM_UP_DOOR, 2],
      [2, 2],
      [1, 2],
      [1, 1],
    ]) {
      const fit = reach.filter((t) => fromDoor(t) >= door && fromWall(t) >= wall);
      if (fit.length >= n || (door === 1 && wall === 1)) return fit.slice(0, n).map((t) => ({ x: t.x, y: t.y }));
    }
    return [];
  }

  // One tick of forming up. The tiles are handed out afresh every tick,
  // farthest first, each to the creep nearest to it: so the creep in
  // front goes deepest and nobody has to pass in a passage one tile
  // wide. A creep on an exit tile steps straight in; nobody's path runs
  // along the border. Returns whether everybody stands on or beside its
  // tile.
  static step(form: Form, creeps: Creep[], entry: Tile, room: string, map: SiegeMap): boolean {
    const range = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    const left = new Set(creeps);
    form.who = {};
    for (let i = form.tiles.length - 1; i >= 0 && left.size > 0; i--) {
      let pick: Creep | undefined;
      for (const c of left) if (!pick || range(c.pos, form.tiles[i]) < range(pick.pos, form.tiles[i])) pick = c;
      if (!pick) break;
      form.who[pick.name] = i;
      left.delete(pick);
    }
    const taken = new Set(creeps.map((c) => c.pos.x * 50 + c.pos.y));
    const noEdge = (name: string, costs: CostMatrix): void => {
      if (name !== room) return;
      for (let i = 0; i < 50; i++) {
        costs.set(i, 0, 255);
        costs.set(i, 49, 255);
        costs.set(0, i, 255);
        costs.set(49, i, 255);
      }
    };
    let placed = true;
    for (const c of creeps) {
      const to = form.tiles[form.who[c.name] ?? -1] ?? { x: 25, y: 25 };
      const mine = form.who[c.name] !== undefined;
      const off = range(c.pos, to);
      if (mine && off > 1) placed = false;
      if (c.pos.x === 0 || c.pos.x === 49 || c.pos.y === 0 || c.pos.y === 49) {
        // Straight in, onto the free tile nearest to where it is going.
        let best: Tile | undefined;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const t = { x: c.pos.x + dx, y: c.pos.y + dy };
            if (t.x < 1 || t.y < 1 || t.x > 48 || t.y > 48 || !map.walkable(t.x, t.y) || taken.has(t.x * 50 + t.y)) continue;
            if (!best || range(t, to) < range(best, to)) best = t;
          }
        }
        if (best) {
          taken.add(best.x * 50 + best.y);
          c.move(FormUp.DIRECTION[`${best.x - c.pos.x},${best.y - c.pos.y}`]);
          continue;
        }
      }
      if (mine ? off > 0 : range(c.pos, entry) < Tuning.SIEGE_FORM_UP_DOOR) c.moveTo(new RoomPosition(to.x, to.y, room), { range: mine ? 0 : 20, maxRooms: 1, reusePath: 0, costCallback: noEdge });
    }
    return placed;
  }
}
