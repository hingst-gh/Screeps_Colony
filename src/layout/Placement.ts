import { Matcher, Point } from "../hauling/Matcher";

// Chooses where new structures go. Plain data in, tiles out.
export class Placement {
  // Tiles for extensions and towers: a checkerboard around the spawn,
  // nearest first. On a checkerboard every other tile stays empty, so
  // creeps can always walk between the structures and reach each one.
  //
  // isFree answers "may something be built on this tile?" and is where
  // walls, existing structures and no-build zones are ruled out.
  static extensionSpots(
    anchor: Point,
    isFree: (x: number, y: number) => boolean,
    count: number,
    maxRange = 10,
  ): Point[] {
    const spots: Point[] = [];
    for (let range = 2; range <= maxRange && spots.length < count; range++) {
      const ring: Point[] = [];
      for (let dx = -range; dx <= range; dx++) {
        for (let dy = -range; dy <= range; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== range) continue;
          if ((dx + dy) % 2 !== 0) continue; // checkerboard
          const x = anchor.x + dx;
          const y = anchor.y + dy;
          // Keep clear of the room edge, where nothing may be built.
          if (x < 3 || x > 46 || y < 3 || y > 46) continue;
          if (isFree(x, y)) ring.push({ x, y });
        }
      }
      ring.sort((a, b) => a.y - b.y || a.x - b.x);
      for (const spot of ring) if (spots.length < count) spots.push(spot);
    }
    return spots;
  }

  // Where the next towers go: of the candidate tiles, those that leave
  // the weakest point of the line to defend (the rampart line, or the
  // room's exits before there is one) best covered by all towers
  // together. A tower does 600 damage up to 5 tiles away and 150 from
  // 20, so where it stands decides what the line is worth. With equal
  // weakest points the better average wins, then the earlier candidate.
  static towerSpots(candidates: Point[], towers: Point[], line: Point[], count: number, damage: (range: number) => number): Point[] {
    const chosen: Point[] = [];
    const left = [...candidates];
    const range = (a: Point, b: Point): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    while (chosen.length < count && left.length > 0) {
      if (line.length === 0) {
        chosen.push(left.shift()!);
        continue;
      }
      const standing = [...towers, ...chosen];
      const base = line.map((tile) => standing.reduce((sum, t) => sum + damage(range(t, tile)), 0));
      let best = 0;
      let bestLow = -1;
      let bestSum = -1;
      left.forEach((spot, i) => {
        let low = Infinity;
        let sum = 0;
        line.forEach((tile, k) => {
          const total = base[k] + damage(range(spot, tile));
          if (total < low) low = total;
          sum += total;
        });
        if (low > bestLow || (low === bestLow && sum > bestSum)) {
          best = i;
          bestLow = low;
          bestSum = sum;
        }
      });
      chosen.push(left.splice(best, 1)[0]);
    }
    return chosen;
  }

  // Of the free checkerboard tiles around the spawn, the one nearest to
  // another point (storage, say). The checkerboard keeps the lanes open,
  // which a tile picked by distance alone would not.
  static spotNear(anchor: Point, to: Point, isFree: (x: number, y: number) => boolean, least = 2): Point | undefined {
    return Placement.extensionSpots(anchor, isFree, 200)
      .filter((p) => Matcher.range(p, to) >= least)
      .sort((a, b) => Matcher.range(a, to) - Matcher.range(b, to) || a.y - b.y || a.x - b.x)[0];
  }

  // The colony's drop-off point: the tile where storage will stand, and a
  // tile touching it for the container that takes deliveries until then.
  // Both lie on the tiles the extension checkerboard leaves empty, two to
  // four steps from the spawn. If a storage already stands, pass its tile.
  static hubSpots(
    anchor: Point,
    isFree: (x: number, y: number) => boolean,
    storage?: Point,
  ): { storage: Point; box: Point } | undefined {
    const candidates: Point[] = [];
    if (storage) candidates.push(storage);
    else {
      for (let range = 2; range <= 4; range++) {
        const ring: Point[] = [];
        for (let dx = -range; dx <= range; dx++) {
          for (let dy = -range; dy <= range; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== range || (dx + dy) % 2 === 0) continue;
            const x = anchor.x + dx;
            const y = anchor.y + dy;
            if (x < 4 || x > 45 || y < 4 || y > 45) continue;
            if (isFree(x, y)) ring.push({ x, y });
          }
        }
        ring.sort((a, b) => a.y - b.y || a.x - b.x);
        candidates.push(...ring);
      }
    }
    for (const s of candidates) {
      // Diagonal neighbours stay off the checkerboard too.
      const boxes = [
        { x: s.x - 1, y: s.y - 1 },
        { x: s.x + 1, y: s.y - 1 },
        { x: s.x - 1, y: s.y + 1 },
        { x: s.x + 1, y: s.y + 1 },
      ]
        .filter((b) => Matcher.range(b, anchor) >= 2 && isFree(b.x, b.y))
        .sort((a, b) => Matcher.range(a, anchor) - Matcher.range(b, anchor) || a.y - b.y || a.x - b.x);
      if (boxes[0]) return { storage: s, box: boxes[0] };
    }
    return undefined;
  }

  // The tile for the upgraders' container: two steps from the controller,
  // so a creep beside it can still reach the controller, and on the side
  // nearest the spawn so haulers walk less.
  static controllerSpot(
    controller: Point,
    anchor: Point,
    isFree: (x: number, y: number) => boolean,
  ): Point | undefined {
    let best: Point | undefined;
    let bestDistance = Infinity;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== 2) continue;
        const spot = { x: controller.x + dx, y: controller.y + dy };
        if (spot.x < 2 || spot.x > 47 || spot.y < 2 || spot.y > 47 || !isFree(spot.x, spot.y)) continue;
        const distance = Matcher.range(spot, anchor) + Math.hypot(spot.x - anchor.x, spot.y - anchor.y) / 100;
        if (distance < bestDistance) {
          best = spot;
          bestDistance = distance;
        }
      }
    }
    return best;
  }

  // The tile beside a source where its container goes: walkable, and as
  // close to the spawn as possible so haulers walk less.
  static containerSpot(
    source: Point,
    anchor: Point,
    isWalkable: (x: number, y: number) => boolean,
  ): Point | undefined {
    let best: Point | undefined;
    let bestDistance = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const spot = { x: source.x + dx, y: source.y + dy };
        if (!isWalkable(spot.x, spot.y)) continue;
        // Straight-line distance breaks ties between equally many steps.
        const distance = Matcher.range(spot, anchor) + Math.hypot(spot.x - anchor.x, spot.y - anchor.y) / 100;
        if (distance < bestDistance) {
          best = spot;
          bestDistance = distance;
        }
      }
    }
    return best;
  }

  // Where a new room's first spawn goes: the tile with the most open
  // ground around it (up to a point), and among those the one nearest
  // the sources and the controller. Open ground is what the rest of the
  // base is laid out on.
  //   walkable: false for walls
  //   points: the sources and the controller
  static spawnSpot(walkable: (x: number, y: number) => boolean, points: Point[], clearance = 3): Point | undefined {
    // Steps to the nearest wall or room edge, for every tile.
    const size = 50;
    const open: number[][] = [];
    for (let x = 0; x < size; x++) {
      open.push([]);
      for (let y = 0; y < size; y++) open[x].push(x === 0 || y === 0 || x === size - 1 || y === size - 1 || !walkable(x, y) ? 0 : 99);
    }
    const least = (x: number, y: number, around: Array<[number, number]>): void => {
      for (const [dx, dy] of around) open[x][y] = Math.min(open[x][y], (open[x + dx]?.[y + dy] ?? 0) + 1);
    };
    for (let x = 1; x < size - 1; x++) for (let y = 1; y < size - 1; y++) least(x, y, [[-1, -1], [-1, 0], [-1, 1], [0, -1]]);
    for (let x = size - 2; x > 0; x--) for (let y = size - 2; y > 0; y--) least(x, y, [[1, 1], [1, 0], [1, -1], [0, 1]]);

    const pick = (needed: number): Point | undefined => {
      let best: Point | undefined;
      let bestScore = -Infinity;
      for (let x = 6; x <= 43; x++) {
        for (let y = 6; y <= 43; y++) {
          if (open[x][y] < needed) continue;
          const at = { x, y };
          // Not on top of a source or the controller: they need room.
          if (points.some((p) => Matcher.range(p, at) < 4)) continue;
          const far = points.reduce((sum, p) => sum + Matcher.range(p, at), 0);
          const score = Math.min(open[x][y], 5) * 8 - far;
          if (score > bestScore) {
            best = at;
            bestScore = score;
          }
        }
      }
      return best;
    };
    // Settle for tighter ground when the room has nothing better.
    for (let needed = clearance; needed >= 1; needed--) {
      const spot = pick(needed);
      if (spot) return spot;
    }
    return undefined;
  }

  // Free tiles touching storage, for the structures that work with it
  // (its link, the terminal). Those that also touch the old drop-off
  // tile come first: a creep standing there later reaches them all.
  static coreSpots(storage: Point, hubTile: Point, isFree: (x: number, y: number) => boolean): Point[] {
    const spots: Point[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const at = { x: storage.x + dx, y: storage.y + dy };
        if ((dx === 0 && dy === 0) || (at.x === hubTile.x && at.y === hubTile.y)) continue;
        if (isFree(at.x, at.y)) spots.push(at);
      }
    }
    return spots.sort((a, b) => Matcher.range(a, hubTile) - Matcher.range(b, hubTile) || a.y - b.y || a.x - b.x);
  }

  // The tile for a source's link: a free tile touching the miner's
  // tile (the source's container), the one nearest storage.
  static sourceLinkSpot(box: Point, storage: Point, isFree: (x: number, y: number) => boolean): Point | undefined {
    let best: Point | undefined;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const at = { x: box.x + dx, y: box.y + dy };
        if ((dx === 0 && dy === 0) || at.x < 2 || at.x > 47 || at.y < 2 || at.y > 47 || !isFree(at.x, at.y)) continue;
        if (!best || Matcher.range(at, storage) < Matcher.range(best, storage)) best = at;
      }
    }
    return best;
  }

  // The tile for the controller's link: the free tile with the most
  // standing room around it from which the controller can be upgraded
  // (within 1 of the link, within 3 of the controller). On a tie, the
  // one nearest storage.
  //   stand: may a creep stand on this tile?
  static controllerLinkSpot(
    controller: Point,
    storage: Point,
    isFree: (x: number, y: number) => boolean,
    stand: (x: number, y: number) => boolean,
  ): Point | undefined {
    let best: Point | undefined;
    let bestRoom = 1; // at least two tiles to stand on
    for (let dx = -4; dx <= 4; dx++) {
      for (let dy = -4; dy <= 4; dy++) {
        const at = { x: controller.x + dx, y: controller.y + dy };
        if (Matcher.range(at, controller) < 2 || at.x < 2 || at.x > 47 || at.y < 2 || at.y > 47 || !isFree(at.x, at.y)) continue;
        let room = 0;
        for (let ex = -1; ex <= 1; ex++) {
          for (let ey = -1; ey <= 1; ey++) {
            const tile = { x: at.x + ex, y: at.y + ey };
            if ((ex !== 0 || ey !== 0) && Matcher.range(tile, controller) <= 3 && Matcher.range(tile, controller) >= 1 && stand(tile.x, tile.y)) room++;
          }
        }
        const better = room > bestRoom || (room === bestRoom && best !== undefined && Matcher.range(at, storage) < Matcher.range(best, storage));
        if (better) {
          best = at;
          bestRoom = room;
        }
      }
    }
    return best;
  }
}
