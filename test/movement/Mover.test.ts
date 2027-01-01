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

  it("gets past a guard that only waits in a corridor, but not one with an enemy in the room", () => {
    const grid = new Grid({ W1N1: corridor() });
    const guard = grid.add("guard", 6, 1, "W1N1", ["attack", "move"], { role: "guard" });
    const a = grid.add("a", 1, 1, "W1N1");
    expect(run(grid, NEW, [[a, new GridPos(12, 1, "W1N1"), 0]])).toBe(11);
    expect(guard.pos.x).toBe(5);
    // With an enemy in the room the guard's place is its own.
    grid.add("foe", 12, 1, "W1N1", ["attack", "move"], { my: false });
    const b = grid.add("b", 1, 1, "W1N1");
    expect(run(grid, NEW, [[b, new GridPos(11, 1, "W1N1"), 0]], 40)).toBe(Infinity);
    expect(guard.pos.x).toBe(5);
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

describe("idle creeps keep off the tiles others need", () => {
  const stand = (grid: Grid, ticks: number): void => {
    for (let t = 0; t < ticks; t++) {
      Mover.settle();
      grid.tick();
    }
  };

  it("steps off a road after a few ticks, and then stays put", () => {
    const grid = new Grid({ W1N1: ["........", "........", "..====..", "........", "........", "........"] });
    const idle = grid.add("idle", 3, 2, "W1N1");
    stand(grid, 3);
    expect(idle.pos.y).toBe(2); // not at once: it may only be pausing
    stand(grid, 3);
    expect(idle.pos.y).not.toBe(2);
    const settled = `${idle.pos.x},${idle.pos.y}`;
    stand(grid, 40);
    expect(`${idle.pos.x},${idle.pos.y}`).toBe(settled);
    expect(Mover.stats.yields).toBe(1);
  });

  it("leaves a gate in a wall and the tiles beside a spawn", () => {
    const grid = new Grid({ W1N1: ["..........", "....#.....", "....#.....", "..........", "....#.....", "....#.....", "..........", ".........."] });
    grid.build("spawn", 7, 5, "W1N1", { my: true });
    const inGate = grid.add("gate", 4, 3, "W1N1");
    const bySpawn = grid.add("spawn-side", 8, 6, "W1N1");
    stand(grid, 8);
    expect(inGate.pos.x).not.toBe(4);
    expect(Math.max(Math.abs(bySpawn.pos.x - 7), Math.abs(bySpawn.pos.y - 5))).toBeGreaterThan(1);
  });

  it("does not move a creep from its work, a miner from its spot, or a creep with nowhere better to go", () => {
    const grid = new Grid({ W1N1: ["........", "........", "..====..", "........", "........", "........", "........", "........"] });
    const site = grid.build("extension", 3, 6, "W1N1");
    // A builder on the road, in reach of its site from there and from off it: it steps off, toward the site's side.
    const builder = grid.add("builder", 3, 2, "W1N1", ["work", "carry", "move"]);
    builder.memory.task = { t: "build", id: site.id };
    // A miner on its spot on the road stays.
    const miner = grid.add("miner", 5, 2, "W1N1", ["work", "move"], { role: "miner" });
    miner.memory.task = { t: "mine", id: "x", x: 5, y: 2 };
    stand(grid, 8);
    expect(builder.pos.y).toBe(3);
    expect(builder.pos.getRangeTo(site.pos)).toBeLessThanOrEqual(3);
    expect([miner.pos.x, miner.pos.y]).toEqual([5, 2]);
    // In a corridor every tile is a passage: nowhere better, so it stays and is not asked every tick.
    Mover.forget();
    const narrow = new Grid({ W1N1: ["##############", "#............#", "##############"] });
    const stuck = narrow.add("stuck", 6, 1, "W1N1");
    stand(narrow, 30);
    expect(stuck.pos.x).toBe(6);
    expect(narrow.orders).toBe(0);
  });
});

describe("crossing a room border", () => {
  // The path search may plan a slanting step over the border, and the
  // game carries the creep straight across: it arrives one tile to the
  // side of its path. Live, creeps then stood on the exit tile and were
  // carried back and forth for hundreds of ticks.
  const rooms = (): Record<string, string[]> => {
    const row = ".".repeat(50);
    // One exit tile on the left room's side; across from it, swamp.
    const left = Array(12).fill(row).map((r: string, y: number) => (y === 5 ? r : `${r.slice(0, 49)}#`));
    const right = Array(12).fill(row).map((r: string, y: number) => (y === 5 ? `~${r.slice(1)}` : r));
    return { W2N1: left, W1N1: right };
  };

  it("walks on from where the game put it, without bouncing", () => {
    const grid = new Grid(rooms());
    // Heavy enough that the swamp exit tile opposite is worth avoiding.
    const a = grid.add("a", 44, 5, "W2N1", ["work", "work", "work", "move"]);
    const goal = new GridPos(8, 5, "W1N1");
    const seen: string[] = [];
    let ticks = 0;
    for (; ticks < 80 && !(a.pos.roomName === "W1N1" && a.pos.getRangeTo(goal) === 0); ticks++) {
      Mover.go(a as unknown as Creep, goal as unknown as RoomPosition, 0);
      Mover.settle();
      grid.tick();
      seen.push(`${a.pos.roomName}:${a.pos.x},${a.pos.y}`);
    }
    expect(ticks).toBeLessThanOrEqual(60);
    // Once across it never shows up in the first room again.
    const first = seen.findIndex((s) => s.startsWith("W1N1"));
    expect(first).toBeGreaterThan(-1);
    expect(seen.slice(first).some((s) => s.startsWith("W2N1"))).toBe(false);
  });

  it("crosses the border for work just inside the next room, and does not work from the exit tile", () => {
    const grid = new Grid(rooms());
    const a = grid.add("a", 48, 5, "W2N1", ["work", "carry", "move"]);
    const site = new GridPos(1, 5, "W1N1");
    const seen: string[] = [];
    let worked = 0;
    for (let t = 0; t < 30; t++) {
      // As the creep runner does it: work when the game allows, walk when not.
      const inRange = a.pos.roomName === site.roomName && a.pos.getRangeTo(site) <= 3;
      const onEdge = a.pos.x === 0 || a.pos.x === 49 || a.pos.y === 0 || a.pos.y === 49;
      if (inRange) worked++;
      if (!inRange || onEdge) Mover.go(a as unknown as Creep, site as unknown as RoomPosition, 3);
      Mover.settle();
      grid.tick();
      seen.push(`${a.pos.roomName}:${a.pos.x},${a.pos.y}`);
    }
    expect(a.pos.roomName).toBe("W1N1");
    expect(a.pos.x).toBeGreaterThan(0);
    expect(worked).toBeGreaterThan(20);
    const first = seen.findIndex((x) => x.startsWith("W1N1"));
    expect(seen.slice(first).some((x) => x.startsWith("W2N1"))).toBe(false);
  });

  it("a stream of haulers both ways over one border keeps flowing", () => {
    const grid = new Grid(rooms());
    const crew: Array<{ c: GridCreep; home: GridPos; away: GridPos; toAway: boolean; trips: number }> = [];
    for (let i = 0; i < 6; i++) {
      const c = grid.add(`h${i}`, 40 + (i % 3), 3 + Math.floor(i / 3) * 4, "W2N1", ["carry", "carry", "carry", "move"], { role: "remoteHauler" });
      crew.push({ c, home: new GridPos(35, 5, "W2N1"), away: new GridPos(12, 6, "W1N1"), toAway: true, trips: 0 });
    }
    let onEdge = 0;
    for (let t = 0; t < 400; t++) {
      for (const h of crew) {
        const goal = h.toAway ? h.away : h.home;
        if (h.c.pos.roomName === goal.roomName && h.c.pos.getRangeTo(goal) <= 1) {
          h.toAway = !h.toAway;
          h.c.carried = h.toAway ? 0 : 150;
          if (h.toAway) h.trips++;
          continue;
        }
        Mover.go(h.c as unknown as Creep, goal as unknown as RoomPosition, 1);
      }
      Mover.settle();
      grid.tick();
      for (const h of crew) if (h.c.pos.x === 0 || h.c.pos.x === 49) onEdge++;
    }
    const trips = crew.reduce((sum, h) => sum + h.trips, 0);
    // 54 tiles there and back at a tile a tick or two: each hauler makes several round trips.
    expect(trips).toBeGreaterThanOrEqual(20);
    // A crossing shows a creep on an edge tile for one tick. More than a few a crossing means bouncing.
    expect(onEdge).toBeLessThan(trips * 2 * 3);
  });
});

describe("two creeps after one digging spot", () => {
  it("do not trade places on it every tick", () => {
    // A source at 3,1 with one open tile beside it, 3,2, reached by a corridor.
    const grid = new Grid({ W1N1: ["#######", "###.###", "###.###", "###.###", "###.###", "#######"] });
    const source = grid.build("source", 3, 1, "W1N1");
    const miner = grid.add("miner", 3, 2, "W1N1", ["move", "work", "work"], { role: "miner" });
    miner.memory.task = { t: "mine", id: source.id };
    const pioneer = grid.add("pioneer", 3, 3, "W1N1", ["work", "carry", "move"], { role: "pioneer" });
    pioneer.memory.task = { t: "harvest", id: source.id };
    for (let t = 0; t < 40; t++) {
      Mover.go(pioneer as unknown as Creep, source.pos as unknown as RoomPosition, 1);
      Mover.settle();
      grid.tick();
      expect([miner.pos.x, miner.pos.y]).toEqual([3, 2]);
    }
    expect(Mover.stats.pushes).toBe(0);
    // It waits, and not at an order a tick.
    expect(grid.orders).toBeLessThan(10);
  });
});

describe("a tired creep moved off its path by something else", () => {
  it("walks on, and not back onto the tile it was moved off", () => {
    const row = ".".repeat(12);
    const grid = new Grid({ W1N1: Array(8).fill(row) });
    // Loaded and short of MOVE: it rests after every step.
    const a = grid.add("a", 9, 4, "W1N1", ["work", "carry", "carry", "move"], { carried: 100 });
    const goal = new GridPos(2, 4, "W1N1");
    const walk = (): void => {
      Mover.go(a as unknown as Creep, goal as unknown as RoomPosition, 0);
      Mover.settle();
      grid.tick();
    };
    while (a.pos.x > 7) walk();
    expect(a.fatigue).toBeGreaterThan(0);
    // Tired on 7,4. The planner asks it off that tile (a building site was put there).
    walk();
    const left = `${a.pos.x},${a.pos.y}`;
    a.pos = new GridPos(a.pos.x, a.pos.y - 1, "W1N1");
    const seen: string[] = [];
    for (let t = 0; t < 30 && a.pos.x > 2; t++) {
      walk();
      seen.push(`${a.pos.x},${a.pos.y}`);
    }
    expect(seen).not.toContain(left);
    expect(a.pos.x).toBe(2);
  });
});

describe("a walk to the room next door, begun beside another exit", () => {
  // Seen live: loaded haulers on their way home came into the room
  // between through its east side. The search looked at the east room
  // first, which used up the second of its two rooms, and the path
  // stopped on the north exit tile. Carried over, the creep got no
  // order, was carried back, and so on for hundreds of ticks.
  it("gets home without bouncing on the border", () => {
    const row = ".".repeat(50);
    const open = Array(50).fill(row);
    const grid = new Grid({ W2N2: open, W2N1: open, W1N1: open });
    const a = grid.add("a", 48, 7, "W2N1", ["carry", "carry", "move"], { carried: 100 });
    const goal = new GridPos(13, 19, "W2N2");
    const seen: string[] = [];
    for (let t = 0; t < 200 && !(a.pos.roomName === "W2N2" && a.pos.getRangeTo(goal) <= 1); t++) {
      Mover.go(a as unknown as Creep, goal as unknown as RoomPosition, 1, { maxRooms: a.pos.roomName === "W2N2" ? 1 : 2 });
      Mover.settle();
      grid.tick();
      seen.push(a.pos.roomName);
    }
    expect(a.pos.roomName).toBe("W2N2");
    expect(a.pos.getRangeTo(goal)).toBeLessThanOrEqual(1);
    const first = seen.indexOf("W2N2");
    expect(seen.slice(first).every((room) => room === "W2N2")).toBe(true);
    expect(seen).not.toContain("W1N1");
  });
});

describe("a walk through a room, along one of its borders", () => {
  // At even cost the search may take a step along the border over an
  // exit tile. The creep that takes it is carried out of the room.
  it("keeps off the exit tiles it does not mean to cross", () => {
    const row = ".".repeat(50);
    const open = Array(50).fill(row);
    const grid = new Grid({ W2N2: open, W2N1: open, W1N1: open });
    const a = grid.add("a", 34, 1, "W2N1", ["carry", "move"]);
    const goal = new GridPos(10, 1, "W1N1");
    const seen: string[] = [];
    for (let t = 0; t < 120 && !(a.pos.roomName === "W1N1" && a.pos.getRangeTo(goal) <= 1); t++) {
      Mover.go(a as unknown as Creep, goal as unknown as RoomPosition, 1);
      Mover.settle();
      grid.tick();
      seen.push(`${a.pos.roomName}:${a.pos.y}`);
    }
    expect(a.pos.roomName).toBe("W1N1");
    expect(seen.filter((s) => s.startsWith("W2N2") || s === "W2N1:0")).toEqual([]);
  });
});
