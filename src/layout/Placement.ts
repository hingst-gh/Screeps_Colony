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
}
