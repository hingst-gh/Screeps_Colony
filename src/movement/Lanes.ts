import { RoomCosts } from "./RoomCosts";

const RING: Array<[number, number]> = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

// Tiles a creep with nothing to do should not stand on, because others
// need them to get by:
//   - a road;
//   - a passage: a tile that, when taken, cuts the open ground around
//     it in two (a corridor one tile wide, a gate in a wall);
//   - a tile beside one of our spawns (a spawn with every tile around
//     it taken cannot put out a creep);
//   - the two rows along each edge of the room, where creeps arrive.
//
// Our own creeps can ask each other to step aside; a league member's
// creep passing through cannot. So ours keep off these tiles unasked.
//
// Worked out tile by tile when asked and kept as long as the room's
// cost map is.
export class Lanes {
  private static kept = new Map<string, { flags: Uint8Array; costs: CostMatrix }>();

  static forget(): void {
    Lanes.kept.clear();
  }

  static is(roomName: string, x: number, y: number): boolean {
    const costs = RoomCosts.of(roomName);
    if (!costs) return false;
    let kept = Lanes.kept.get(roomName);
    // A new cost map: the room was looked at again, so start over.
    if (!kept || kept.costs !== costs) {
      kept = { flags: new Uint8Array(2500), costs };
      Lanes.kept.set(roomName, kept);
    }
    const i = x * 50 + y;
    if (kept.flags[i] === 0) kept.flags[i] = Lanes.work(roomName, costs, x, y) ? 1 : 2;
    return kept.flags[i] === 1;
  }

  private static work(roomName: string, costs: CostMatrix, x: number, y: number): boolean {
    if (x <= 1 || x >= 48 || y <= 1 || y >= 48) return true;
    if (costs.get(x, y) === 1) return true;
    if (RoomCosts.spawnsOf(roomName).some((s) => Math.abs(s.x - x) <= 1 && Math.abs(s.y - y) <= 1)) return true;
    return Lanes.passage(roomName, costs, x, y);
  }

  // Whether the open tiles around this one fall into two or more groups
  // that only this tile joins.
  static passage(roomName: string, costs: CostMatrix, x: number, y: number): boolean {
    const terrain = Game.map.getRoomTerrain(roomName);
    const open = RING.map(([dx, dy]) => terrain.get(x + dx, y + dy) !== TERRAIN_MASK_WALL && costs.get(x + dx, y + dy) !== 255);
    const group = [0, 1, 2, 3, 4, 5, 6, 7];
    const find = (a: number): number => (group[a] === a ? a : (group[a] = find(group[a])));
    for (let a = 0; a < 8; a++) {
      if (!open[a]) continue;
      for (let b = a + 1; b < 8; b++) {
        if (!open[b]) continue;
        // Two ring tiles touch when they are a step apart.
        if (Math.max(Math.abs(RING[a][0] - RING[b][0]), Math.abs(RING[a][1] - RING[b][1])) <= 1) group[find(a)] = find(b);
      }
    }
    const groups = new Set<number>();
    for (let a = 0; a < 8; a++) if (open[a]) groups.add(find(a));
    return groups.size >= 2;
  }
}
