import { Point } from "../hauling/Matcher";

// Chooses where creeps with nothing to do should wait, so that they do not
// stand on the tiles working creeps need: beside a source, the spawn or the
// controller. Plain data in, a tile out.
export class Parking {
  // anchor: the spawn. avoid: the busy places (sources, controller, mineral).
  // The spot is 7 to 10 tiles from the spawn, as far from every busy place
  // as possible, with open ground around it so a crowd fits.
  static spot(anchor: Point, avoid: Point[], walkable: (x: number, y: number) => boolean): Point | undefined {
    const far = (a: Point, b: Point): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    let best: Point | undefined;
    let bestScore = -Infinity;
    for (let x = anchor.x - 10; x <= anchor.x + 10; x++) {
      for (let y = anchor.y - 10; y <= anchor.y + 10; y++) {
        if (x < 5 || x > 44 || y < 5 || y > 44) continue;
        const here = { x, y };
        const fromAnchor = far(here, anchor);
        if (fromAnchor < 7 || !walkable(x, y)) continue;
        let open = 0;
        for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) if (walkable(x + dx, y + dy)) open++;
        const clearance = Math.min(8, ...avoid.map((p) => far(here, p)));
        // Clearance from busy places matters most, then room for a crowd,
        // then a short walk back to work.
        const score = clearance * 10 + open - fromAnchor;
        if (score > bestScore) {
          best = here;
          bestScore = score;
        }
      }
    }
    return best;
  }
}
