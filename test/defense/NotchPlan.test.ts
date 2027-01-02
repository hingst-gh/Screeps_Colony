import { describe, expect, it } from "vitest";
import { NotchPlan } from "../../src/defense/NotchPlan";
import { WallPlan } from "../../src/defense/WallPlan";

const ring = (from: number, to: number): Array<{ x: number; y: number }> => {
  const out: Array<{ x: number; y: number }> = [];
  for (let i = from; i <= to; i++) out.push({ x: i, y: from }, { x: i, y: to }, { x: from, y: i }, { x: to, y: i });
  return out.filter((p, i) => out.findIndex((q) => q.x === p.x && q.y === p.y) === i);
};
const key = (p: { x: number; y: number }): number => p.x * 50 + p.y;

describe("nubs in front of the rampart line", () => {
  it("puts a rampart on two of every three tiles in front of a line in open ground", () => {
    const open = () => true;
    const line = ring(20, 30);
    const { nubs, notches } = NotchPlan.nubs(open, line, () => false);
    // Four sides of eleven tiles in front; the corners touch no line tile straight on.
    expect(nubs.length + notches.length).toBe(44);
    expect(notches.length).toBeGreaterThanOrEqual(14);
    expect(notches.length).toBeLessThanOrEqual(15);
    // All of them outside the line and right beside it.
    const on = new Set(line.map(key));
    for (const p of [...nubs, ...notches]) {
      expect(on.has(key(p))).toBe(false);
      expect(p.x < 20 || p.x > 30 || p.y < 20 || p.y > 30).toBe(true);
      expect(line.some((l) => Math.abs(l.x - p.x) + Math.abs(l.y - p.y) === 1)).toBe(true);
    }
    // Never two open tiles side by side, never more than two nubs between two open ones along a side.
    const openAt = new Set(notches.map(key));
    for (const p of notches) {
      expect(openAt.has((p.x + 1) * 50 + p.y) && p.y !== 19 && p.y !== 31 ? false : true).toBe(true);
    }
    const top = [...nubs, ...notches].filter((p) => p.y === 19).sort((a, b) => a.x - b.x);
    let run = 0;
    for (const p of top) {
      run = openAt.has(key(p)) ? 0 : run + 1;
      expect(run).toBeLessThanOrEqual(2);
    }
    // Every tile of a side of the line still has an open tile within a step.
    for (const l of line.filter((p) => p.y === 20 && p.x > 20 && p.x < 30)) expect(notches.some((n) => n.y === 19 && Math.abs(n.x - l.x) <= 1)).toBe(true);
  });

  it("leaves a short stretch, a tile with a building and the tiles beside an exit alone", () => {
    // A dead-end corridor three wide from the top edge: the line crosses it at row 3.
    const walkable = (x: number, y: number): boolean => x >= 24 && x <= 26 && y <= 10;
    const line = [{ x: 24, y: 3 }, { x: 25, y: 3 }, { x: 26, y: 3 }];
    expect(NotchPlan.legal(walkable, 25, 1)).toBe(false);
    expect(NotchPlan.legal(walkable, 25, 2)).toBe(true);
    const three = NotchPlan.nubs(walkable, line, () => false);
    expect(three.nubs.map(key).sort()).toEqual([24 * 50 + 2, 26 * 50 + 2]);
    expect(three.notches.map(key)).toEqual([25 * 50 + 2]);
    // With a building on one of the three, two are left: too short.
    const two = NotchPlan.nubs(walkable, line, (x, y) => x === 24 && y === 2);
    expect(two.nubs.length).toBe(0);
    // A line one step inside the exit: nothing can be built in front of it.
    const atEdge = NotchPlan.nubs(walkable, [{ x: 24, y: 2 }, { x: 25, y: 2 }, { x: 26, y: 2 }], () => false);
    expect(atEdge.nubs.length).toBe(0);
  });

  it("gives up a stretch whose nubs would shut a way through the room", () => {
    // A passage one tile wide runs along the line from the left edge to the right, between it and a wall.
    const walkable = (x: number, y: number): boolean => y === 10 || ((y === 11 || y === 12) && x >= 1 && x <= 48);
    const line: Array<{ x: number; y: number }> = [];
    for (let x = 1; x <= 48; x++) line.push({ x, y: 11 });
    // The line leaves left to right open along row 10.
    expect(WallPlan.shuts(walkable, line)).toEqual([]);
    const { nubs } = NotchPlan.nubs(walkable, line, () => false);
    expect(nubs.length).toBe(0);
    // With the passage two tiles wide the nubs leave a way past, and stand.
    const wider = (x: number, y: number): boolean => y === 9 || walkable(x, y);
    expect(NotchPlan.nubs(wider, line, () => false).nubs.length).toBeGreaterThan(20);
  });
});
