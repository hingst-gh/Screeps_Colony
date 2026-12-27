import { Rules } from "../conduct/Rules";
import { Season } from "./Season";

// SEASON-ONLY CODE (Season 12), read through Season.on(). Listed in
// docs/seasons/season-12.md; removed at season end.
//
// Every highway room of the season has a keeper lair and usually one
// creep owned by "Source Keeper": the raider. It hunts the room's
// terminal node, stands beside the node or its ruin, and moves when the
// node regrows elsewhere. Seen December 23 and 27; it was not seen to
// attack a creep, so reach 3 is assumed. We never attack it or the node.
export interface Place {
  x: number;
  y: number;
}

export class Raiders {
  // A deposit is worked only while the raider and the node are both
  // further than this from its tile.
  static readonly CLEAR_OF_DEPOSIT = 5;
  // A creep with the raider this near steps away and waits.
  static readonly STEP_AWAY_WITHIN = 5;
  // Paths inside the room are closed this far round the raider.
  static readonly PATH_BLOCK = 4;
  // A deposit the raider or node stays beside this long is left for
  // SHUT_TICKS, so the harvester does not grow old waiting.
  static readonly GIVE_UP_TICKS = 300;
  static readonly SHUT_TICKS = 1500;
  // How the node is known among a room's structures and ruins: its
  // structureType holds this text. (Not checked against the season
  // server from here; correct it if the node is named otherwise.)
  static readonly NODE_TYPE_HOLDS = "node";

  private static seen: { tick: number; rooms: { [room: string]: { raiders: Place[]; nodes: Place[] } } } = { tick: -1, rooms: {} };

  static range(a: Place, b: Place): number {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }

  // The raiders and the node (or its ruin) in a room we see, looked up
  // once a tick. Nothing outside the season or without sight.
  static in(roomName: string): { raiders: Place[]; nodes: Place[] } | undefined {
    if (!Season.on()) return undefined;
    const room = Game.rooms[roomName];
    if (!room) return undefined;
    if (Raiders.seen.tick !== Game.time) Raiders.seen = { tick: Game.time, rooms: {} };
    const kept = Raiders.seen.rooms[roomName];
    if (kept) return kept;
    const isNode = (type: string | undefined): boolean => type !== undefined && type.toLowerCase().includes(Raiders.NODE_TYPE_HOLDS);
    const raiders = room.find(FIND_HOSTILE_CREEPS).filter((c) => c.owner.username === Rules.KEEPER).map((c) => ({ x: c.pos.x, y: c.pos.y }));
    const nodes = [
      ...room.find(FIND_STRUCTURES).filter((s) => isNode(s.structureType)).map((s) => ({ x: s.pos.x, y: s.pos.y })),
      ...room.find(FIND_RUINS).filter((r) => isNode(r.structure?.structureType)).map((r) => ({ x: r.pos.x, y: r.pos.y })),
    ];
    return (Raiders.seen.rooms[roomName] = { raiders, nodes });
  }

  // May a deposit at `at` be worked with these in the room?
  static workable(at: Place, raiders: Place[], nodes: Place[], clear: number = Raiders.CLEAR_OF_DEPOSIT): boolean {
    return [...raiders, ...nodes].every((p) => Raiders.range(p, at) > clear);
  }

  // The raiders a creep standing at `at` has to step away from.
  static near(at: Place, raiders: Place[], within: number = Raiders.STEP_AWAY_WITHIN): Place[] {
    return raiders.filter((p) => Raiders.range(p, at) <= within);
  }

  // The tiles a path may not cross: PATH_BLOCK round each raider.
  static blocked(raiders: Place[], radius: number = Raiders.PATH_BLOCK): Place[] {
    const out: Place[] = [];
    for (const r of raiders) {
      for (let x = Math.max(1, r.x - radius); x <= Math.min(48, r.x + radius); x++) {
        for (let y = Math.max(1, r.y - radius); y <= Math.min(48, r.y + radius); y++) out.push({ x, y });
      }
    }
    return out;
  }

  // A room's cost map with those tiles closed, for a path search. A
  // room with no raider in sight comes back untouched and uncopied.
  static priced(roomName: string, base: CostMatrix | undefined): CostMatrix | undefined {
    const found = Raiders.in(roomName);
    if (!found || found.raiders.length === 0) return base;
    const costs = base ? base.clone() : new PathFinder.CostMatrix();
    for (const p of Raiders.blocked(found.raiders)) costs.set(p.x, p.y, 255);
    return costs;
  }
}
