import { describe, expect, it } from "vitest";
import { EmpireRun } from "../helpers/empire";

// Seen live at tick 75796927, on the border between home and the room
// south of it: a guard and a scout went back and forth over the border
// every tick while an Invader stood four tiles inside. The ground is
// the top of that room: two openings in the border, x 34 to 39 and
// x 42 to 46, with rock between them that reaches nine tiles down.
const GROUND = [
  "##################################......##.....###",
  "##.......###.....###........####........##......##",
  "#............................###.......####......#",
  "#............................###......#####......#",
  "#.............................##......#####......#",
  "#................##....###....##.....#####.......#",
  "#........##......###..####...........#####........",
  ".........##......###...###............######......",
  ".........##................###..........####......",
  "........###................#######................",
  "........####................######................",
  ".........####.......##.......#####................",
  ".........####......####........##.................",
  "..........###......####................#..........",
];

const setUp = (): EmpireRun => {
  const run = new EmpireRun("W29S22");
  run.colony("W29S22", 4);
  run.outland("W29S23");
  const sim = run.sim;
  sim.solid = true;
  GROUND.forEach((row, y) => [...row].forEach((c, x) => c === "#" && sim.walls.add(`W29S23:${x},${y}`)));
  [...GROUND[0]].forEach((c, x) => c === "#" && sim.walls.add(`${x},49`));
  run.run(1500);
  sim.addCreep("raider", ["tough", "tough", "move", "move", "move", "move", "ranged_attack", "work", "attack", "move"], 35, 4, "Invader", "W29S23");
  return run;
};

describe("an Invader just inside the border, behind rock from one of two openings", () => {
  it("is reached by a guard that came in by the far opening, without going back out", () => {
    const run = setUp();
    const sim = run.sim;
    let guard = undefined as (typeof sim.creeps)[number] | undefined;
    for (let t = 0; t < 600 && !guard; t++) {
      run.run(1);
      guard = sim.creeps.find((c) => c.my && c.memory.role === "guard" && !c.spawning && c.pos.roomName === "W29S22" && c.pos.y > 36);
    }
    expect(guard, "no guard set out").toBeDefined();
    // It comes in by the eastern opening, as the live one did on its
    // way to the controller in the south-east.
    guard!.pos.x = 43;
    guard!.pos.y = 0;
    guard!.pos.roomName = "W29S23";
    let crossings = 0;
    let near = false;
    for (let t = 0; t < 80; t++) {
      const before = guard!.pos.roomName;
      run.run(1);
      if (guard!.pos.roomName !== before) crossings++;
      if (guard!.pos.roomName === "W29S23" && Math.max(Math.abs(guard!.pos.x - 35), Math.abs(guard!.pos.y - 4)) <= 1) near = true;
    }
    expect(crossings).toBe(0);
    expect(near).toBe(true);
  }, 120000);

  it("is not looked at again and again by the scout that stepped back from it", () => {
    const run = setUp();
    const sim = run.sim;
    const crossings: Record<string, number> = {};
    const rooms: Record<string, string> = {};
    for (let t = 0; t < 320; t++) {
      run.run(1);
      for (const c of sim.creeps.filter((c) => c.my && c.memory.role === "scout" && c.memory.req?.startsWith("check:"))) {
        if (rooms[c.name] !== undefined && rooms[c.name] !== c.pos.roomName) crossings[c.name] = (crossings[c.name] ?? 0) + 1;
        rooms[c.name] = c.pos.roomName;
      }
    }
    expect(Object.keys(crossings).length).toBeGreaterThan(0);
    // In and out once per look, a look at most every 100 ticks. It was 300.
    for (const n of Object.values(crossings)) expect(n).toBeLessThanOrEqual(8);
  }, 120000);
});
