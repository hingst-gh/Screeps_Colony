import { Point } from "../hauling/Matcher";

// Finds the shortest line of ramparts that shuts a set of tiles off from
// every exit of the room: no walkable way leads from an exit to a
// protected tile without crossing the line. Natural walls are used
// wherever they help, which is what keeps the line short.
//
// This is a minimum cut. The room is turned into a network in which
// every open tile lets one unit through, and the most that can flow from
// the protected tiles to the exits is worked out (Dinic's method). The
// tiles that end up full are the line.
export class WallPlan {
  private static readonly SIZE = 50;
  private static readonly BIG = 1e9;
  // What a tile costs to cut, and what one that already stands costs:
  // a little less, never enough to make a longer line the cheaper one.
  private static readonly TILE = 1000;

  //   walkable: false for natural walls
  //   protect: tiles that must end up inside
  //   most: give up when the line would be longer than this
  //   standing: tiles of the line as it stands. Among lines of the same
  //     length the one that keeps most of these is taken, so a plan made
  //     again does not move ramparts for nothing.
  static cut(walkable: (x: number, y: number) => boolean, protect: Point[], most = 150, standing: Point[] = []): Point[] | undefined {
    const size = WallPlan.SIZE;
    const tiles = size * size;
    const at = (x: number, y: number): number => x * size + y;
    const open = new Uint8Array(tiles);
    for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) if (walkable(x, y)) open[at(x, y)] = 1;

    // Nothing may be built on an exit tile or beside one, so those are
    // where the flow has to arrive.
    const outside = new Uint8Array(tiles);
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        if (!(x === 0 || y === 0 || x === size - 1 || y === size - 1) || !open[at(x, y)]) continue;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < size && ny < size && open[at(nx, ny)]) outside[at(nx, ny)] = 1;
          }
        }
      }
    }
    const inside = new Uint8Array(tiles);
    let any = false;
    for (const p of protect) {
      if (p.x < 0 || p.y < 0 || p.x >= size || p.y >= size) continue;
      const i = at(p.x, p.y);
      if (!open[i] || outside[i]) continue; // cannot be shut in
      // A tile right at the edge of the buildable ground cannot have a
      // rampart beyond it; it may become part of the line itself.
      let atEdge = false;
      for (let dx = -1; dx <= 1 && !atEdge; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const nx = p.x + dx;
          const ny = p.y + dy;
          if (nx >= 0 && ny >= 0 && nx < size && ny < size && outside[at(nx, ny)]) atEdge = true;
        }
      }
      if (atEdge) continue;
      inside[i] = 1;
      any = true;
    }
    if (!any) return undefined;
    const given = new Uint8Array(tiles);
    for (const p of standing) if (!inside[at(p.x, p.y)] && !outside[at(p.x, p.y)]) given[at(p.x, p.y)] = 1;

    // The network: every tile is an "in" and an "out" node joined by an
    // edge of 1 (unlimited for protected and exit tiles).
    const source = 2 * tiles;
    const sink = source + 1;
    const head = new Int32Array(sink + 1).fill(-1);
    const to: number[] = [];
    const cap: number[] = [];
    const next: number[] = [];
    const edge = (a: number, b: number, c: number): void => {
      to.push(b); cap.push(c); next.push(head[a]); head[a] = to.length - 1;
      to.push(a); cap.push(0); next.push(head[b]); head[b] = to.length - 1;
    };
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        const i = at(x, y);
        if (!open[i]) continue;
        edge(2 * i, 2 * i + 1, inside[i] || outside[i] ? WallPlan.BIG : given[i] ? WallPlan.TILE - 1 : WallPlan.TILE);
        if (inside[i]) edge(source, 2 * i, WallPlan.BIG);
        if (outside[i]) {
          edge(2 * i + 1, sink, WallPlan.BIG);
          continue;
        }
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= size || ny >= size || !open[at(nx, ny)]) continue;
            edge(2 * i + 1, 2 * at(nx, ny), WallPlan.BIG);
          }
        }
      }
    }

    const level = new Int32Array(sink + 1);
    const cursor = new Int32Array(sink + 1);
    const queue = new Int32Array(sink + 1);
    const layers = (): boolean => {
      level.fill(-1);
      level[source] = 0;
      let first = 0;
      let last = 0;
      queue[last++] = source;
      while (first < last) {
        const a = queue[first++];
        for (let e = head[a]; e !== -1; e = next[e]) {
          if (cap[e] > 0 && level[to[e]] === -1) {
            level[to[e]] = level[a] + 1;
            queue[last++] = to[e];
          }
        }
      }
      return level[sink] !== -1;
    };
    const push = (a: number, limit: number): number => {
      if (a === sink) return limit;
      for (; cursor[a] !== -1; cursor[a] = next[cursor[a]]) {
        const e = cursor[a];
        if (cap[e] <= 0 || level[to[e]] !== level[a] + 1) continue;
        const sent = push(to[e], Math.min(limit, cap[e]));
        if (sent > 0) {
          cap[e] -= sent;
          cap[e ^ 1] += sent;
          return sent;
        }
      }
      return 0;
    };
    let flow = 0;
    while (layers()) {
      cursor.set(head);
      for (let sent = push(source, WallPlan.BIG); sent > 0; sent = push(source, WallPlan.BIG)) {
        flow += sent;
        // A protected tile touches the exits, or the line would be absurdly long.
        if (flow > most * WallPlan.TILE) return undefined;
      }
    }

    // The line: tiles the flow can enter but not leave.
    layers();
    const line: Point[] = [];
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        const i = at(x, y);
        if (open[i] && !inside[i] && !outside[i] && level[2 * i] !== -1 && level[2 * i + 1] === -1) line.push({ x, y });
      }
    }
    return line;
  }

  // Is this one of the ramparts the colony has given up? A new line made
  // it needless; it is no longer mended and decays by itself.
  static retired(colony: { wall?: { r?: number[] } } | undefined, pos: { x: number; y: number }): boolean {
    const r = colony?.wall?.r;
    return r !== undefined && r.length > 0 && r.includes(pos.x * 50 + pos.y);
  }

  // Every tile that can be walked to from an exit of the room without
  // stepping on a blocked tile: 1 where an enemy can get to.
  static reach(walkable: (x: number, y: number) => boolean, blocked: Set<number>): Uint8Array {
    const size = WallPlan.SIZE;
    const reached = new Uint8Array(size * size);
    const queue: number[] = [];
    for (let i = 0; i < size; i++) {
      for (const [x, y] of [[i, 0], [i, size - 1], [0, i], [size - 1, i]]) {
        const n = x * size + y;
        if (reached[n] || blocked.has(n) || !walkable(x, y)) continue;
        reached[n] = 1;
        queue.push(n);
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const cx = Math.floor(queue[head] / size);
      const cy = queue[head] % size;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const n = nx * size + ny;
          if (reached[n] || blocked.has(n) || !walkable(nx, ny)) continue;
          reached[n] = 1;
          queue.push(n);
        }
      }
    }
    return reached;
  }

  // Tiles within `range` of any of the given tiles.
  static grow(tiles: Point[], range: number): Point[] {
    const seen = new Set<number>();
    const grown: Point[] = [];
    for (const t of tiles) {
      for (let dx = -range; dx <= range; dx++) {
        for (let dy = -range; dy <= range; dy++) {
          const x = t.x + dx;
          const y = t.y + dy;
          if (x < 0 || y < 0 || x > 49 || y > 49 || seen.has(x * 50 + y)) continue;
          seen.add(x * 50 + y);
          grown.push({ x, y });
        }
      }
    }
    return grown;
  }

  // Which sides of the room a traveller can no longer walk between once
  // the line stands. Only pairs that were joined before count: sides the
  // terrain already keeps apart are nobody's loss. Sides are named
  // "top", "right", "bottom" and "left"; a pair is returned as
  // "top-right". Other players cannot cross our ramparts, so a line that
  // returns anything here has shut a road through the room.
  static shuts(walkable: (x: number, y: number) => boolean, line: Point[]): string[] {
    const size = WallPlan.SIZE;
    const names = ["top", "right", "bottom", "left"];
    const side = (x: number, y: number): number => (y === 0 ? 0 : x === size - 1 ? 1 : y === size - 1 ? 2 : x === 0 ? 3 : -1);
    const reach = (blocked: Set<number>): boolean[][] => {
      const joined = names.map(() => names.map(() => false));
      const seen = new Int8Array(size * size).fill(-1);
      for (let x = 0; x < size; x++) {
        for (let y = 0; y < size; y++) {
          const from = side(x, y);
          if (from < 0 || !walkable(x, y) || seen[x * size + y] >= 0) continue;
          // One flood for each stretch of exit not reached yet.
          const found = new Set<number>([from]);
          const queue = [x * size + y];
          seen[x * size + y] = from;
          for (let head = 0; head < queue.length; head++) {
            const cx = Math.floor(queue[head] / size);
            const cy = queue[head] % size;
            for (let dx = -1; dx <= 1; dx++) {
              for (let dy = -1; dy <= 1; dy++) {
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
                const n = nx * size + ny;
                if (seen[n] >= 0 || blocked.has(n) || !walkable(nx, ny)) continue;
                seen[n] = from;
                const s = side(nx, ny);
                if (s >= 0) found.add(s);
                queue.push(n);
              }
            }
          }
          for (const a of found) for (const b of found) joined[a][b] = true;
        }
      }
      return joined;
    };
    const before = reach(new Set());
    const after = reach(new Set(line.map((p) => p.x * size + p.y)));
    const shut: string[] = [];
    for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) if (before[a][b] && !after[a][b]) shut.push(`${names[a]}-${names[b]}`);
    return shut;
  }
}
