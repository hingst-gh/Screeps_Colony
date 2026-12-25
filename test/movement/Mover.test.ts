import { beforeEach, describe, expect, it } from "vitest";
import { Footings } from "../../src/movement/Footing";
import { Mover } from "../../src/movement/Mover";
import { Grid, GridCreep, GridPos } from "../helpers/grid";

// Walk a creep to a tile the new way, or the game's own way.
type Walk = (creep: GridCreep, to: GridPos, range: number) => void;
const NEW: Walk = (creep, to, range) => void Mover.go(creep as unknown as Creep, to as unknown as RoomPosition, range);
const OLD: Walk = (creep, to, range) => void creep.moveTo(to, { reusePath: 10, range });

// Run until every creep is within range of its goal; the ticks it took.
function run(grid: Grid, walk: Walk, goals: Array<[GridCreep, GridPos, number]>, limit = 300): number {
  for (let t = 0; t < limit; t++) {
    if (goals.every(([c, to, range]) => c.pos.roomName === to.roomName && c.pos.getRangeTo(to) <= range)) return t;
    for (const [c, to, range] of goals) walk(c, to, range);
    if (walk === NEW) Mover.settle();
    grid.tick();
  }
  return Infinity;
}

const corridor = (): string[] => ["##############", "#............#", "##############"];

beforeEach(() => {
  Mover.forget();
  Mover.solid = true;
});

describe("Mover", () => {
  it("walks a creep to its goal with one search", () => {
    const grid = new Grid({ W1N1: ["..........", "..........", ".........."] });
    const a = grid.add("a", 0, 1, "W1N1");
    const ticks = run(grid, NEW, [[a, new GridPos(9, 1, "W1N1"), 0]]);
    expect(ticks).toBe(9);
    expect(Mover.stats.searches).toBe(1);
    expect(grid.orders).toBe(9);
  });

  it("lets two creeps meeting in a one-tile corridor trade places", () => {
    const grid = new Grid({ W1N1: corridor() });
    const a = grid.add("a", 1, 1, "W1N1");
    const b = grid.add("b", 12, 1, "W1N1");
    const ticks = run(grid, NEW, [[a, new GridPos(12, 1, "W1N1"), 0], [b, new GridPos(1, 1, "W1N1"), 0]]);
    expect(ticks).toBe(11);
    expect(Mover.stats.searches).toBe(2);
  });

  it("asks an idle creep in a doorway to step aside", () => {
    const grid = new Grid({ W1N1: ["..#...", "......", "..#..."] });
    const idle = grid.add("idle", 2, 1, "W1N1");
    const a = grid.add("a", 0, 1, "W1N1");
    const ticks = run(grid, NEW, [[a, new GridPos(5, 1, "W1N1"), 0]]);
    expect(ticks).toBe(5);
    expect(Mover.stats.pushes).toBe(1);
    expect(idle.pos.x).not.toBe(2); // out of the doorway
  });

  it("the game's own moveTo never gets past an idle creep in a corridor", () => {
    const grid = new Grid({ W1N1: corridor() });
    grid.add("idle", 6, 1, "W1N1");
    const a = grid.add("a", 1, 1, "W1N1");
    expect(run(grid, OLD, [[a, new GridPos(12, 1, "W1N1"), 0]])).toBe(Infinity);
  });

  it("trades places with an idle creep that has nowhere to step", () => {
    const grid = new Grid({ W1N1: corridor() });
    const idle = grid.add("idle", 6, 1, "W1N1");
    const a = grid.add("a", 1, 1, "W1N1");
    const ticks = run(grid, NEW, [[a, new GridPos(12, 1, "W1N1"), 0]]);
    expect(ticks).toBe(11);
    expect(idle.pos.x).toBe(5);
  });

  it("keeps a pushed worker in reach of what it works on", () => {
    const grid = new Grid({ W1N1: ["~~~~~~~", ".......", "~~~~~~~", ".......", "......."] });
    const site = grid.build("extension", 3, 4, "W1N1");
    const builder = grid.add("builder", 3, 1, "W1N1", ["work", "carry", "move"]);
    builder.memory.task = { t: "build", id: site.id };
    const a = grid.add("a", 0, 1, "W1N1", ["work", "move"]);
    expect(run(grid, NEW, [[a, new GridPos(6, 1, "W1N1"), 0]])).toBe(6);
    expect(Mover.stats.pushes).toBe(1);
    expect(builder.pos.getRangeTo(site.pos)).toBeLessThanOrEqual(3);
  });

  it("goes round a miner on its spot instead of moving it", () => {
    const grid = new Grid({ W1N1: [".......", ".......", "......."] });
    const miner = grid.add("miner", 3, 1, "W1N1", ["work", "work", "move"], { role: "miner" });
    miner.memory.task = { t: "mine", id: "x", x: 3, y: 1 };
    const a = grid.add("a", 0, 1, "W1N1");
    const ticks = run(grid, NEW, [[a, new GridPos(6, 1, "W1N1"), 0]]);
    expect(ticks).toBe(6);
    expect(miner.pos.x).toBe(3);
    expect(miner.pos.y).toBe(1);
    expect(Mover.stats.pushes).toBe(0);
  });

  it("goes round another player's creep, which it cannot ask to move", () => {
    const grid = new Grid({ W1N1: ["~~~~~~~", ".......", "~~~~~~~"] });
    grid.add("ally", 3, 1, "W1N1", ["move"], { my: false });
    const a = grid.add("a", 0, 1, "W1N1", ["work", "move"]);
    const ticks = run(grid, NEW, [[a, new GridPos(6, 1, "W1N1"), 0]]);
    expect(ticks).toBeLessThanOrEqual(6 + 1 + 5); // one tick to notice, one swamp tile
    expect(Mover.stats.detours).toBe(1);
  });

  it("gives no order while the tile ahead cannot be entered", () => {
    const grid = new Grid({ W1N1: corridor() });
    grid.add("ally", 6, 1, "W1N1", ["move"], { my: false });
    const a = grid.add("a", 1, 1, "W1N1");
    run(grid, NEW, [[a, new GridPos(12, 1, "W1N1"), 0]], 60);
    // Four steps up to the other creep, then a few tries, then it waits
    // without spending an order a tick.
    expect(a.pos.x).toBe(5);
    expect(grid.orders).toBeLessThan(30);
  });

  it("crosses into the next room on one path", () => {
    const row = ".".repeat(50);
    const grid = new Grid({ W2N1: Array(3).fill(row), W1N1: Array(3).fill(row) });
    const a = grid.add("a", 45, 1, "W2N1");
    const ticks = run(grid, NEW, [[a, new GridPos(5, 1, "W1N1"), 0]]);
    expect(ticks).toBe(9); // 4 steps to the edge, carried across, 5 more
    expect(Mover.stats.searches).toBe(1);
  });

  it("sends a creep short of MOVE parts along the road, and an empty hauler straight across", () => {
    const rows = [
      "................",
      ".==============.",
      ".=~~~~~~~~~~~~=.",
      ".=~~~~~~~~~~~~=.",
      "..~~~~~~~~~~~~..",
      "................",
    ];
    const goal = new GridPos(14, 4, "W1N1");
    const first = new Grid({ W1N1: rows });
    const loaded = first.add("loaded", 1, 4, "W1N1", ["carry", "carry", "move"], { carried: 100 });
    // 19 road tiles at a tile a tick; the swamp would have taken 130 ticks.
    expect(run(first, NEW, [[loaded, goal, 0]])).toBeLessThanOrEqual(20);
    Mover.forget();
    const second = new Grid({ W1N1: rows });
    const empty = second.add("empty", 1, 4, "W1N1", ["carry", "carry", "move"]);
    // Straight through the swamp, which costs it nothing.
    expect(run(second, NEW, [[empty, goal, 0]])).toBe(13);
  });
});

describe("Footings", () => {
  it("prices ground in road steps", () => {
    expect(Footings.from(0, 1)).toEqual({ road: 1, plain: 1, swamp: 1 });
    expect(Footings.from(5, 5)).toEqual({ road: 1, plain: 1, swamp: 5 });
    expect(Footings.from(10, 5)).toEqual({ road: 1, plain: 2, swamp: 10 });
    // A miner: 5 WORK on 1 MOVE. Road 3 ticks, plain 5, swamp 25.
    expect(Footings.from(5, 1)).toEqual({ road: 1, plain: 2, swamp: 8 });
  });
});
