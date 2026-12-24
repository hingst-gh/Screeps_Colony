export interface Spot {
  x: number;
  y: number;
}

export interface LeftoverGoal {
  name: string;
  tiles: Spot[]; // any of these will do
  range: number; // how near a creep has to get
}

// What a previous owner left standing in a room we own: built walls and
// another player's buildings. They are kept. A wall may help the
// defence, and taking one down gives nothing back. The one exception is
// a leftover that is in the way: a creep walking from the spawn to a
// source, the controller, the mineral or an exit would have to go
// through it, or walk a long way round it.
//
// Plain data in, the tiles to clear out. The walk is costed tile by
// tile; stepping onto a leftover costs `detour` tiles more, so a route
// crosses one only where going round is longer than that, or impossible.
export class LeftoverPlan {
  static inTheWay(
    walkable: (x: number, y: number) => boolean, // by terrain, and not held by something that stays
    leftovers: Set<number>, // x*50+y of each leftover that could be removed
    from: Spot,
    goals: LeftoverGoal[],
    detour: number,
  ): number[] {
    if (leftovers.size === 0) return [];
    const cost = new Int32Array(2500).fill(-1);
    const before = new Int32Array(2500).fill(-1);
    // Costs are small whole numbers, so tiles wait in one list per cost.
    const waiting: number[][] = [[from.x * 50 + from.y]];
    cost[from.x * 50 + from.y] = 0;
    for (let c = 0; c < waiting.length; c++) {
      const list = waiting[c];
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const at = list[i];
        if (cost[at] !== c) continue;
        const x = Math.floor(at / 50);
        const y = at % 50;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const nx = x + dx;
            const ny = y + dy;
            if ((dx === 0 && dy === 0) || nx < 0 || ny < 0 || nx > 49 || ny > 49) continue;
            const to = nx * 50 + ny;
            const old = leftovers.has(to);
            if (!old && !walkable(nx, ny)) continue;
            const next = c + 1 + (old ? detour : 0);
            if (cost[to] !== -1 && cost[to] <= next) continue;
            cost[to] = next;
            before[to] = at;
            (waiting[next] ??= []).push(to);
          }
        }
      }
    }
    const out = new Set<number>();
    for (const goal of goals) {
      let best = -1;
      for (const tile of goal.tiles) {
        for (let dx = -goal.range; dx <= goal.range; dx++) {
          for (let dy = -goal.range; dy <= goal.range; dy++) {
            const x = tile.x + dx;
            const y = tile.y + dy;
            if (x < 0 || y < 0 || x > 49 || y > 49) continue;
            const key = x * 50 + y;
            // A creep cannot stay on a leftover, so the walk ends beside it.
            if (cost[key] === -1 || leftovers.has(key)) continue;
            if (best === -1 || cost[key] < cost[best]) best = key;
          }
        }
      }
      for (let at = best; at !== -1; at = before[at]) if (leftovers.has(at)) out.add(at);
    }
    return [...out];
  }
}
