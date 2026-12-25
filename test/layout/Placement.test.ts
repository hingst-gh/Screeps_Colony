import { describe, expect, it } from "vitest";
import { Placement } from "../../src/layout/Placement";


describe("where a tower goes", () => {
  const damage = (r: number): number => (r <= 5 ? 600 : r >= 20 ? 150 : 600 - ((r - 5) * 450) / 15);
  const candidates = [{ x: 25, y: 23 }, { x: 21, y: 25 }, { x: 29, y: 25 }];
  it("takes the tile that covers the weakest point of the line best", () => {
    const line = [{ x: 12, y: 24 }, { x: 12, y: 25 }, { x: 12, y: 26 }];
    expect(Placement.towerSpots(candidates, [], line, 1, damage)).toEqual([{ x: 21, y: 25 }]);
  });
  it("puts a second tower toward the side the first one covers least", () => {
    const line = [{ x: 12, y: 25 }, { x: 38, y: 25 }];
    const first = Placement.towerSpots(candidates, [], line, 1, damage);
    expect(first).toEqual([{ x: 25, y: 23 }]);
    expect(Placement.towerSpots(candidates, [{ x: 21, y: 25 }], line, 1, damage)).toEqual([{ x: 29, y: 25 }]);
    expect(Placement.towerSpots(candidates, [], line, 2, damage).length).toBe(2);
  });
  it("takes the nearest tiles when there is nothing to cover, and never more than there are", () => {
    expect(Placement.towerSpots(candidates, [], [], 2, damage)).toEqual(candidates.slice(0, 2));
    expect(Placement.towerSpots(candidates, [], [{ x: 1, y: 1 }], 5, damage).length).toBe(3);
  });
});
