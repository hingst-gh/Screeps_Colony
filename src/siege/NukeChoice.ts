import { SiegeMap, Tile } from "./EntryScore";

// Nukes weighed against creeps (docs/guide/siege-plan.md, section 8).
// A nuke does 10 million on its tile and 5 million on the 24 tiles
// around it, 50,000 ticks after launch, and kills every creep in the
// room. It costs 300,000 energy and 5,000 ghodium. This works out the
// best tile, what would be left standing, and whether a siege is
// cheaper with it (NukeAdvice.ts). Nothing launches by itself: only the
// owner's command does, and only at a room on the siege list.
export const NUKE = { centre: 10_000_000, around: 5_000_000, energy: 300_000, ghodium: 5_000, reach: 10, flight: 50_000 } as const;

export interface NukeHit {
  x: number;
  y: number;
  towers: number; // towers destroyed
  spawns: number;
  others: number; // storage and terminal destroyed
  walls: number; // wall and rampart tiles removed
  after: SiegeMap; // the room as it would stand afterwards
}

export class NukeChoice {
  // What a nuke on this tile would leave. A rampart takes the damage
  // first; what is left over hits the building under it.
  static hit(map: SiegeMap, at: Tile): NukeHit {
    const damage = (t: Tile): number => {
      const r = Math.max(Math.abs(t.x - at.x), Math.abs(t.y - at.y));
      return r === 0 ? NUKE.centre : r <= 2 ? NUKE.around : 0;
    };
    const cover = new Map<number, number>();
    for (const b of map.barriers) cover.set(b.x * 50 + b.y, (cover.get(b.x * 50 + b.y) ?? 0) + b.hits);
    const gone = new Set<number>();
    const out: NukeHit = { x: at.x, y: at.y, towers: 0, spawns: 0, others: 0, walls: 0, after: map };
    for (const v of map.vital) {
      if (damage(v) - (cover.get(v.x * 50 + v.y) ?? 0) < v.hits) continue;
      gone.add(v.x * 50 + v.y);
      if (v.type === "tower") out.towers++;
      else if (v.type === "spawn") out.spawns++;
      else out.others++;
    }
    const spawnsHere = map.vital.filter((v) => v.type === "spawn").length;
    const barriers = map.barriers.map((b) => ({ ...b, hits: b.hits - damage(b) })).filter((b) => b.hits > 0);
    out.walls = new Set(map.barriers.map((b) => b.x * 50 + b.y)).size - new Set(barriers.map((b) => b.x * 50 + b.y)).size;
    out.after = {
      ...map,
      barriers,
      vital: map.vital.filter((v) => !gone.has(v.x * 50 + v.y)),
      towers: map.towers.filter((t) => !gone.has(t.x * 50 + t.y)),
      solid: map.solid.filter((s) => !gone.has(s.x * 50 + s.y)),
      spawns: spawnsHere > 0 ? (map.spawns / spawnsHere) * (spawnsHere - out.spawns) : map.spawns,
    };
    return out;
  }

  // The tile where one nuke removes most: towers first, then spawns,
  // then storage and terminal, then walls.
  static best(map: SiegeMap): NukeHit | undefined {
    let best: NukeHit | undefined;
    let bestScore = 0;
    const tried = new Set<number>();
    for (const v of map.vital) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -2; dy <= 2; dy++) {
          const at = { x: v.x + dx, y: v.y + dy };
          const k = at.x * 50 + at.y;
          if (at.x < 1 || at.y < 1 || at.x > 48 || at.y > 48 || tried.has(k)) continue;
          tried.add(k);
          const h = NukeChoice.hit(map, at);
          const score = h.towers * 1000 + h.spawns * 300 + h.others * 100 + h.walls;
          if (score > bestScore) {
            bestScore = score;
            best = h;
          }
        }
      }
    }
    return best;
  }

  // A loaded nuker of ours in reach of the room, if any.
  static nuker(roomName: string): StructureNuker | undefined {
    for (const room of Object.values(Game.rooms)) {
      if (!room.controller?.my || Game.map.getRoomLinearDistance(room.name, roomName) > NUKE.reach) continue;
      const nuker = room.find(FIND_MY_STRUCTURES).find((s) => s.structureType === STRUCTURE_NUKER) as StructureNuker | undefined;
      if (nuker && nuker.cooldown === 0 && nuker.store.getUsedCapacity(RESOURCE_ENERGY) >= NUKE.energy && nuker.store.getUsedCapacity(RESOURCE_GHODIUM) >= NUKE.ghodium) return nuker;
    }
    return undefined;
  }
}
