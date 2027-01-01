import { describe, expect, it } from "vitest";
import { Placement } from "../../src/layout/Placement";

describe("tiles beside storage", () => {
  const storage = { x: 20, y: 20 };
  const hubTile = { x: 21, y: 20 };
  it("are free tiles touching storage, those touching the old drop-off tile first", () => {
    const spots = Placement.coreSpots(storage, hubTile, () => true);
    expect(spots.length).toBe(7);
    expect(spots.every((s) => Math.max(Math.abs(s.x - 20), Math.abs(s.y - 20)) === 1)).toBe(true);
    expect(spots.some((s) => s.x === 21 && s.y === 20)).toBe(false);
    expect(Math.max(Math.abs(spots[0].x - 21), Math.abs(spots[0].y - 20))).toBe(1);
    expect(Math.max(Math.abs(spots[6].x - 21), Math.abs(spots[6].y - 20))).toBe(2);
  });
  it("skip tiles that are taken", () => {
    expect(Placement.coreSpots(storage, hubTile, (x) => x < 20).map((s) => s.x)).toEqual([19, 19, 19]);
    expect(Placement.coreSpots(storage, hubTile, () => false)).toEqual([]);
  });
});

describe("the controller's link", () => {
  const controller = { x: 25, y: 25 };
  const count = (spot: { x: number; y: number }, stand: (x: number, y: number) => boolean): number => {
    let n = 0;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const x = spot.x + dx;
        const y = spot.y + dy;
        const range = Math.max(Math.abs(x - 25), Math.abs(y - 25));
        if ((dx || dy) && range >= 1 && range <= 3 && stand(x, y)) n++;
      }
    return n;
  };
  it("goes where the most creeps can stand beside it and still reach the controller, on the storage side", () => {
    const spot = Placement.controllerLinkSpot(controller, { x: 10, y: 25 }, () => true, () => true)!;
    expect(count(spot, () => true)).toBe(8);
    expect(spot.x).toBeLessThan(25);
    expect(Math.max(Math.abs(spot.x - 25), Math.abs(spot.y - 25))).toBe(2);
  });
  it("works around walls, and gives up when fewer than two could stand there", () => {
    // Only a corridor east of the controller is open.
    const open = (x: number, y: number) => y === 25 && x > 25;
    const spot = Placement.controllerLinkSpot(controller, { x: 10, y: 25 }, open, open)!;
    expect(spot.y).toBe(25);
    expect(count(spot, open)).toBe(2);
    const cell = (x: number, y: number) => y === 25 && x >= 26 && x <= 27;
    expect(Placement.controllerLinkSpot(controller, { x: 10, y: 25 }, cell, cell)).toBeUndefined();
  });
});

describe("the controller's link while storage is low", () => {
  it("gets nothing while storage is under the saving line, unless the controller is close to losing its level", async () => {
    const { LinkProcess } = await import("../../src/processes/colony/LinkProcess");
    const { SiegePlan } = await import("../../src/defense/SiegePlan");
    const line = SiegePlan.savingLine(2500);
    expect(line).toBeGreaterThan(0);
    // Seen in the season room: storage at 0 with a reserve of 2,500 kept.
    expect(LinkProcess.saving(0, 2500, 100000, 6)).toBe(true);
    expect(LinkProcess.saving(line - 1, 2500, 100000, 6)).toBe(true);
    expect(LinkProcess.saving(line, 2500, 100000, 6)).toBe(false);
    expect(LinkProcess.saving(0, 2500, 1000, 6)).toBe(false);
    expect(LinkProcess.saving(undefined, 2500, 100000, 6)).toBe(false);
    expect(LinkProcess.saving(0, undefined, 100000, 6)).toBe(false);
  });
});
