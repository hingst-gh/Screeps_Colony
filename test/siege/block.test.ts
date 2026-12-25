import { describe, expect, it } from "vitest";
import { SiegeMap } from "../../src/siege/EntryScore";
import { SafeModeBlock } from "../../src/siege/SafeModeBlock";

function map(barriers: Array<{ x: number; y: number }>, towers: Array<{ x: number; y: number }> = []): SiegeMap {
  return { walkable: () => true, barriers: barriers.map((b) => ({ ...b, hits: 1000 })), solid: [{ x: 25, y: 25 }], towers, vital: [], spawns: 1 };
}

describe("SafeModeBlock", () => {
  it("finds a tile next to a controller that stands in the open, the one with least tower fire", () => {
    const t = SafeModeBlock.tile(map([], [{ x: 30, y: 25 }]), { x: 25, y: 25 });
    expect(t).toMatchObject({ x: 24 });
  });

  it("finds none when the controller is walled in", () => {
    const ring: Array<{ x: number; y: number }> = [];
    for (let x = 22; x <= 28; x++) for (let y = 22; y <= 28; y++) if (x === 22 || x === 28 || y === 22 || y === 28) ring.push({ x, y });
    expect(SafeModeBlock.tile(map(ring), { x: 25, y: 25 })).toBeUndefined();
  });

  it("is worth it only with a safe mode in hand that could start during the siege", () => {
    expect(SafeModeBlock.worth({ safeModeAvailable: 1 }, 1000)).toBe(true);
    expect(SafeModeBlock.worth({ safeModeAvailable: 0 }, 1000)).toBe(false);
    expect(SafeModeBlock.worth({ safeModeAvailable: 2, safeModeCooldown: 30000 }, 1000)).toBe(false);
    expect(SafeModeBlock.worth({ safeModeAvailable: 2, safeMode: 500 }, 1000)).toBe(false);
  });

  it("builds one CLAIM with TOUGH in front as energy allows", () => {
    expect(SafeModeBlock.body(600)).toEqual([]);
    expect(SafeModeBlock.body(650)).toEqual(["move", "claim"]);
    expect(SafeModeBlock.body(5600).filter((p) => p === "tough")).toHaveLength(5);
  });
});
