import { beforeEach, describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { Mover } from "../../src/movement/Mover";
import { Grid, GridCreep, GridPos } from "../helpers/grid";

// Old against new on the same traffic: haulers going back and forth
// between a drop-off inside a wall with one gate and three pick-up
// points outside, along a road, past idle creeps and another player's
// creep standing about. Counted: loads delivered, move orders (0.2 CPU
// each in the game) and path search work (about 0.001 CPU an op).

interface Result {
  delivered: number;
  orders: number;
  searches: number;
  ops: number;
  cpu: number;
}

const ROOM = "W1N1";

function world(): Grid {
  const rows: string[] = [];
  for (let y = 0; y < 24; y++) {
    let row = "";
    for (let x = 0; x < 40; x++) {
      let ch = ".";
      if (x === 14 && y !== 12) ch = "#"; // the wall, with its gate at 14,12
      else if (y === 12 && x >= 4 && x <= 34) ch = "="; // the road through the gate
      else if (x > 20 && x < 30 && y > 13 && y < 20) ch = "~";
      row += ch;
    }
    rows.push(row);
  }
  return new Grid({ [ROOM]: rows });
}

function play(mode: "old" | "new", ticks: number, haulers: number, gateBlocked: boolean): Result {
  Mover.forget();
  Mover.solid = true;
  const grid = world();
  const dropOff = new GridPos(4, 12, ROOM);
  const pickUps = [new GridPos(34, 12, ROOM), new GridPos(30, 3, ROOM), new GridPos(32, 21, ROOM)];
  const crew: Array<{ creep: GridCreep; pick: GridPos; loaded: boolean }> = [];
  for (let i = 0; i < haulers; i++) {
    const creep = grid.add(`h${i}`, 6 + (i % 4), 9 + Math.floor(i / 4), ROOM, ["carry", "carry", "carry", "carry", "move", "move"], { role: "hauler" });
    crew.push({ creep, pick: pickUps[i % pickUps.length], loaded: false });
  }
  // Idle creeps: two by the gate, one on the road, one in the gate itself.
  grid.add("idle1", 13, 11, ROOM);
  grid.add("idle2", 15, 13, ROOM);
  grid.add("idle3", 20, 12, ROOM);
  if (gateBlocked) grid.add("idle4", 14, 12, ROOM);
  // Another player's creep standing on the road.
  grid.add("ally", 26, 12, ROOM, ["move"], { my: false });
  let delivered = 0;
  for (let t = 0; t < ticks; t++) {
    for (const h of crew) {
      const goal = h.loaded ? dropOff : h.pick;
      if (h.creep.pos.getRangeTo(goal) <= 1) {
        if (h.loaded) delivered++;
        h.loaded = !h.loaded;
        h.creep.carried = h.loaded ? 200 : 0;
        continue;
      }
      if (mode === "new") Mover.go(h.creep as unknown as Creep, goal as unknown as RoomPosition, 1);
      else h.creep.moveTo(goal, { reusePath: 10, range: 1 });
    }
    if (mode === "new") Mover.settle();
    grid.tick();
  }
  const searches = mode === "new" ? Mover.stats.searches : grid.stockSearches;
  const ops = mode === "new" ? Mover.stats.ops : grid.stockOps;
  return { delivered, orders: grid.orders, searches, ops, cpu: Math.round(grid.orders * 0.2 + ops * 0.001) };
}

beforeEach(() => Mover.forget());

describe("traffic, old against new", () => {
  it("delivers more for less CPU", { timeout: 120000 }, () => {
    const lines: string[] = [];
    for (const gateBlocked of [false, true]) {
      for (const haulers of [4, 16]) {
        const before = play("old", 400, haulers, gateBlocked);
        const after = play("new", 400, haulers, gateBlocked);
        lines.push(`${haulers} haulers, 400 ticks${gateBlocked ? ", an idle creep in the gate" : ""}: old ${JSON.stringify(before)} new ${JSON.stringify(after)}`);
        expect(after.delivered).toBeGreaterThanOrEqual(before.delivered);
        expect(after.cpu / Math.max(1, after.delivered)).toBeLessThan(before.cpu / Math.max(1, before.delivered));
        expect(after.searches).toBeLessThan(before.searches / 2);
        // The old way never gets through a gate with a creep standing in it.
        if (gateBlocked) expect(before.delivered).toBe(0);
      }
    }
    if (process.env.TRAFFIC_OUT) writeFileSync(process.env.TRAFFIC_OUT, lines.join("\n") + "\n");
  });
});
