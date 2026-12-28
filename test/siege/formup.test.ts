import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { Orders } from "../../src/combat/BattleSim";
import { FormUp, Form } from "../../src/siege/FormUp";
import { SiegeAdapter } from "../../src/siege/SiegeAdapter";
import { EntryScore, SiegeMap } from "../../src/siege/EntryScore";
import { Grid, GridCreep, GridPos } from "../helpers/grid";

// A squad files into a defended room through the edge of an opening and
// forms up inside. Played in the world where creeps block each other
// and a creep left on an exit tile is carried out again, on the ground
// of a self-play run (level 8 squad against a level 4 room, Dec 27):
// a passage one tile deep under the top edge, the defender's rampart
// line two tiles below it.
//
// There the old rule (everybody walks to within one tile of a point two
// tiles in from the crossing) put that point on the wall line: the first
// creeps filled the two tiles beside it and the tiles inside the
// crossing, and the rest were thrown back and forth over the border.

const NORTH = "W2N3";
const TARGET = "W2N2";
const TOP = [
  "####......................................########",
  "####........................................######",
  "#######.......########.......................#####",
  "########.....##########.......................####",
  "########......###..####.............##.........###",
  "##..####............##..........................##",
];

function world(): { grid: Grid; map: SiegeMap } {
  const target = [...TOP];
  while (target.length < 50) target.push("#" + ".".repeat(48) + "#");
  target[49] = "#".repeat(50);
  const north: string[] = [];
  for (let y = 0; y < 49; y++) north.push(y === 0 ? "#".repeat(50) : "#" + ".".repeat(48) + "#");
  north.push(TOP[0]);
  const grid = new Grid({ [NORTH]: north, [TARGET]: target });
  const barriers = [8, 9, 10, 11, 12].map((x) => ({ x, y: 3, hits: 100_000 }));
  for (const b of barriers) grid.build("rampart", b.x, b.y, TARGET, { my: false });
  const map: SiegeMap = { walkable: (x, y) => grid.cell(TARGET, x, y) !== 1, barriers, solid: [], towers: [], vital: [], spawns: 1 };
  return { grid, map };
}

interface Result {
  flips: number; // room changes after a creep was first inside
  worst: number; // the most by one creep
  placedAt: number; // tick everybody stood on or beside its tile, or -1
  nearWall: number; // creeps standing beside a rampart at the end
}

function play(rule: "old" | "new", squad: number, ticks: number): Result {
  const { grid, map } = world();
  const creeps: GridCreep[] = [];
  // Heavy bodies with a MOVE for every other part, as siege creeps have.
  for (let i = 0; i < squad; i++) creeps.push(grid.add(`s${i}`, 5, 40 + i, NORTH, ["work", "work", "move", "move"]));
  const entered = new Set<string>();
  const flipsOf: Record<string, number> = {};
  let entry: { x: number; y: number } | undefined;
  let form: Form | undefined;
  let placedAt = -1;
  for (let t = 0; t < ticks; t++) {
    const before = new Map(creeps.map((c) => [c.name, c.pos.roomName]));
    const inside = creeps.filter((c) => c.pos.roomName === TARGET);
    for (const c of inside) entered.add(c.name);
    for (const c of creeps) if (c.pos.roomName !== TARGET) c.moveTo(new GridPos(5, 1, TARGET), { range: 0, reusePath: 0 });
    if (inside.length > 0) {
      entry ??= { x: Math.max(1, Math.min(48, inside[0].pos.x)), y: Math.max(1, Math.min(48, inside[0].pos.y)) };
      if (rule === "new") {
        form ??= { since: 0, tiles: FormUp.tiles(map, entry, squad), who: {} };
        const placed = FormUp.step(form, inside as unknown as Creep[], entry, TARGET, map);
        if (placed && inside.length === squad && placedAt < 0) placedAt = t;
      } else {
        const at = new GridPos(entry.x + Math.sign(25 - entry.x) * 2, entry.y + (entry.x > 3 && entry.x < 46 ? Math.sign(25 - entry.y) * 2 : 0), TARGET);
        for (const c of inside) if (c.pos.getRangeTo(at) > 1) c.moveTo(at, { range: 1, maxRooms: 1 });
        if (inside.length === squad && inside.every((c) => c.pos.getRangeTo(at) <= 1) && placedAt < 0) placedAt = t;
      }
    }
    grid.tick();
    for (const c of creeps) if (entered.has(c.name) && before.get(c.name) !== c.pos.roomName) flipsOf[c.name] = (flipsOf[c.name] ?? 0) + 1;
  }
  const nearWall = creeps.filter((c) => c.pos.roomName === TARGET && map.barriers.some((b) => Math.max(Math.abs(b.x - c.pos.x), Math.abs(b.y - c.pos.y)) <= 1)).length;
  const all = Object.values(flipsOf);
  return { flips: all.reduce((a, b) => a + b, 0), worst: Math.max(0, ...all), placedAt, nearWall };
}

describe("a siege squad forming up inside the target room", () => {
  it("gives every creep a tile of its own, off the crossing and off the wall line", () => {
    const { map } = world();
    const tiles = FormUp.tiles(map, { x: 5, y: 1 }, 8);
    expect(tiles).toHaveLength(8);
    expect(new Set(tiles.map((t) => `${t.x},${t.y}`)).size).toBe(8);
    for (const t of tiles) {
      expect(map.walkable(t.x, t.y)).toBe(true);
      expect(t.x > 0 && t.x < 49 && t.y > 0 && t.y < 49).toBe(true);
      expect(Math.max(Math.abs(t.x - 5), Math.abs(t.y - 1))).toBeGreaterThanOrEqual(3);
      expect(Math.min(...map.barriers.map((b) => Math.max(Math.abs(b.x - t.x), Math.abs(b.y - t.y))))).toBeGreaterThanOrEqual(2);
    }
  });

  it("gets eight creeps in and placed without throwing them over the border, where the old rule did", () => {
    const old = play("old", 8, 60);
    const now = play("new", 8, 60);
    if (process.env.FORMUP_OUT) writeFileSync(process.env.FORMUP_OUT, JSON.stringify({ old, now }, null, 1));
    expect(now.placedAt).toBeGreaterThanOrEqual(0);
    expect(now.placedAt).toBeLessThanOrEqual(25);
    expect(now.worst).toBeLessThanOrEqual(1);
    expect(old.flips).toBeGreaterThan(20);
    expect(now.nearWall).toBe(0);
    expect(now.flips).toBeLessThan(old.flips);
  });

  it("still places a squad on tight ground, giving up the door rule before the wall rule", () => {
    const { map } = world();
    // Only the passage itself: nothing east of x 12.
    const tight: SiegeMap = { ...map, walkable: (x, y) => map.walkable(x, y) && x <= 12 };
    const tiles = FormUp.tiles(tight, { x: 5, y: 1 }, 8);
    expect(tiles.length).toBeGreaterThan(0);
    for (const t of tiles) expect(Math.min(...map.barriers.map((b) => Math.max(Math.abs(b.x - t.x), Math.abs(b.y - t.y))))).toBeGreaterThanOrEqual(1);
  });
});

// The next step, from the rerun of that self-play match: formed up in a
// line along the passage, the squad never advanced. Wreckers stood on
// the healers' tiles and waited for the healers; the game's moveTo
// counts every creep as a wall, so nobody could pass, and one wrecker
// set off round the whole room alone.
describe("a siege squad advancing from its line to the wall", () => {
  // As it stood in the rerun: w wrecker, h healer, r ranged, x 8 to 15.
  const LINE = ["w", "h", "w", "h", "h", "h", "r", "w"];
  const GOAL: Record<string, Array<{ x: number; y: number }>> = {
    w: [{ x: 8, y: 2 }, { x: 9, y: 2 }, { x: 7, y: 2 }],
    h: [{ x: 8, y: 1 }, { x: 9, y: 1 }, { x: 7, y: 1 }, { x: 10, y: 1 }],
    r: [{ x: 6, y: 1 }],
  };
  function advance(how: "stock" | "squad", ticks: number): { arrivedAt: number; strayed: number } {
    const { grid } = world();
    const creeps = LINE.map((kind, i) => grid.add(`${kind}${i}`, 8 + i, 1, TARGET, ["work", "work", "move", "move"]));
    const left = { w: [...GOAL.w], h: [...GOAL.h], r: [...GOAL.r] } as Record<string, Array<{ x: number; y: number }>>;
    const goal = new Map(creeps.map((c) => [c.id, left[c.name[0]].shift()!]));
    let arrivedAt = -1;
    let strayed = 0;
    for (let t = 0; t < ticks; t++) {
      if (how === "squad") {
        const orders: Orders = { units: Object.fromEntries(creeps.map((c) => [c.id, { move: goal.get(c.id) }])), towers: [] };
        SiegeAdapter.applyAll(creeps as unknown as Creep[], orders);
      } else {
        for (const c of creeps) {
          const to = goal.get(c.id)!;
          if (c.pos.x !== to.x || c.pos.y !== to.y) c.moveTo(new GridPos(to.x, to.y, TARGET), { range: 0, reusePath: 0, maxRooms: 1 });
        }
      }
      grid.tick();
      strayed = Math.max(strayed, ...creeps.map((c) => (c.pos.roomName === TARGET ? c.pos.x - 15 : 99)));
      if (arrivedAt < 0 && creeps.every((c) => c.pos.x === goal.get(c.id)!.x && c.pos.y === goal.get(c.id)!.y)) arrivedAt = t + 1;
    }
    return { arrivedAt, strayed };
  }

  it("gets every creep to its place by changing places in the passage, where the game's own moveTo leaves them stuck", () => {
    const stock = advance("stock", 40);
    const squad = advance("squad", 40);
    if (process.env.FORMUP_OUT) writeFileSync(`${process.env.FORMUP_OUT}.advance`, JSON.stringify({ stock, squad }));
    expect(stock.arrivedAt, "the old way never gets there").toBe(-1);
    expect(squad.arrivedAt).toBeGreaterThan(0);
    expect(squad.arrivedAt).toBeLessThanOrEqual(20);
    expect(squad.strayed, "nobody leaves the passage").toBeLessThanOrEqual(0);
  });
});

// The same ground. In self-play the squad crossed the border around
// x 6 to 10 and walked along y 1 to the wall at 21,6: the stretch from
// x 14 to 21 is one tile wide (rock below, the border above), and two
// towers fired into it. The border is open right above that wall.
describe("EntryScore.doors: where to cross the border", () => {
  it("names the tile just inside the exit nearest on foot to the wall, not the one nearest the room's middle", () => {
    const { map } = world();
    const doors = EntryScore.doors(map, [{ x: 22, y: 5 }]);
    const top = doors[1];
    expect(top).toBeDefined();
    expect(top.y).toBe(1);
    expect(top.steps).toBeLessThanOrEqual(4);
    expect(top.x).toBeGreaterThanOrEqual(22);
    // The passage one tile wide is not on the way from there.
    expect(top.x).toBeLessThanOrEqual(26);
    // A side with no exit has no door.
    expect(doors[5]).toBeUndefined();
    expect(doors[7]).toBeUndefined();
  });

  it("does not count a way through the defender's walls", () => {
    const { map } = world();
    // Inside the rampart line there is no walk to the border at all.
    const ring = [];
    for (let x = 19; x <= 25; x++) for (let y = 19; y <= 25; y++) if (x === 19 || x === 25 || y === 19 || y === 25) ring.push({ x, y, hits: 1000 });
    const doors = EntryScore.doors({ ...map, barriers: ring }, [{ x: 22, y: 22 }]);
    expect(Object.keys(doors)).toEqual([]);
  });
});
