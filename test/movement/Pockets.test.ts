import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Mover } from "../../src/movement/Mover";
import { Pockets } from "../../src/movement/Pockets";
import { Sim } from "../helpers/sim";

describe("an opening that leads into a closed pocket", () => {
  it("names the run of open edge tiles around a tile", () => {
    const rock = (x: number, y: number): boolean => x === 0 && (y < 18 || y > 26);
    expect(Pockets.opening("7", 20, rock)).toEqual({ a: 18, b: 26 });
    expect(Pockets.opposite("3")).toBe("7");
  });

  it("a creep that walks into one backs out, takes the other opening, and the next creep avoids it from the start", () => {
    const sim = new Sim("W24S27");
    sim.solid = true;
    sim.addRoom("W23S27");
    sim.addRoom("W22S27");
    // The border between home and the room east of it has two openings:
    // y 18 to 26, and y 37 to 42.
    for (let y = 1; y <= 48; y++) {
      if ((y >= 18 && y <= 26) || (y >= 37 && y <= 42)) continue;
      sim.walls.add(`49,${y}`);
      sim.walls.add(`W23S27:0,${y}`);
    }
    // Behind the first one lies a pocket, shut by an earlier owner's walls.
    for (let x = 1; x <= 6; x++) {
      sim.walls.add(`W23S27:${x},16`);
      sim.walls.add(`W23S27:${x},28`);
    }
    for (let y = 16; y <= 28; y++) sim.walls.add(`W23S27:6,${y}`);

    const walk = (name: string): { rooms: string[]; entered: number[] } => {
      const creep = sim.addCreep(name, ["move"], 44, 22);
      creep.memory = { role: "pioneer", task: { t: "travel", id: "", room: "W22S27" } };
      const rooms: string[] = [];
      const entered: number[] = [];
      for (let i = 0; i < 400 && creep.memory.task; i++) {
        const before = creep.pos.roomName;
        if (CreepRunner.run(creep as unknown as Creep, creep.memory.task) === "done") delete creep.memory.task;
        Mover.settle();
        sim.step();
        if (before === "W24S27" && creep.pos.roomName === "W23S27") entered.push(creep.pos.y);
        rooms.push(creep.pos.roomName);
      }
      return { rooms, entered };
    };

    const first = walk("first");
    expect(first.rooms[first.rooms.length - 1]).toBe("W22S27");
    expect(first.entered.length).toBe(2);
    expect(first.entered[0]).toBeLessThanOrEqual(26);
    expect(first.entered[1]).toBeGreaterThanOrEqual(37);
    expect(Memory.pockets?.W23S27).toEqual([expect.objectContaining({ s: "7", a: 18, b: 26 })]);

    const second = walk("second");
    expect(second.rooms[second.rooms.length - 1]).toBe("W22S27");
    expect(second.entered.length).toBe(1);
    expect(second.entered[0]).toBeGreaterThanOrEqual(37);
  });
});
