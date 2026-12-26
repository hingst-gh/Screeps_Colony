import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Mover } from "../../src/movement/Mover";
import { Sim } from "../helpers/sim";

describe("a goal tile cut off from where the creep came into the room", () => {
  it("is reached round through the room next door, without bouncing on the border", () => {
    const sim = new Sim("W24S27");
    sim.solid = true;
    sim.addRoom("W23S27");
    // Home is cut in two by a wall from west to east; the border to the
    // room east of it is open on both sides of that wall.
    for (let x = 1; x <= 48; x++) sim.walls.add(`${x},25`);
    sim.walls.add("49,25");
    sim.walls.add("0,25");
    sim.walls.add("W23S27:0,25");
    const creep = sim.addCreep("guard", ["move"], 30, 10);
    creep.memory = { role: "guard", task: { t: "travel", id: "", room: "W24S27", x: 30, y: 40 } };
    let crossings = 0;
    let done = false;
    for (let i = 0; i < 300 && !done; i++) {
      const before = creep.pos.roomName;
      if (CreepRunner.run(creep as unknown as Creep, creep.memory.task!) === "done") done = true;
      Mover.settle();
      sim.step();
      if (before !== creep.pos.roomName) crossings++;
    }
    expect(done).toBe(true);
    expect(creep.pos.roomName).toBe("W24S27");
    expect(creep.pos.y).toBeGreaterThan(25);
    // Out once and in once.
    expect(crossings).toBe(2);
  });
});
