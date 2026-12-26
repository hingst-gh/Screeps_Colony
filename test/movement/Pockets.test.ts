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

  it("turns away only creeps bound for the edge the pocket is shut off from, and old marks without one turn nobody away", () => {
    new Sim("W24S27");
    Pockets.mark("W23S27", "7", { a: 18, b: 26 }, "3");
    expect(Pockets.shut("W23S27", "7", 20, "3")).toBe(true);
    expect(Pockets.shut("W23S27", "7", 20, "5")).toBe(false);
    expect(Pockets.shut("W23S27", "7", 20, undefined)).toBe(false);
    Memory.pockets!.W23S27 = [{ s: "7", a: 18, b: 26, t: Game.time }];
    expect(Pockets.shut("W23S27", "7", 20, "3")).toBe(false);
  });

  it("with every opening ahead marked, a creep still goes through and writes nothing down about the room it stands in", () => {
    // Seen live: marks spread backwards room by room, and crews bounced on the borders.
    const sim = new Sim("W24S27");
    sim.solid = true;
    sim.addRoom("W23S27");
    sim.addRoom("W22S27");
    sim.addRoom("W25S27");
    for (let y = 1; y <= 48; y++) {
      if ((y >= 18 && y <= 26) || (y >= 37 && y <= 42)) continue;
      sim.walls.add(`49,${y}`);
      sim.walls.add(`W23S27:0,${y}`);
    }
    // Both openings are marked, wrongly: the room ahead is open.
    Pockets.mark("W23S27", "7", { a: 18, b: 26 }, "3");
    Pockets.mark("W23S27", "7", { a: 37, b: 42 }, "3");
    // The creep came into this room from the west, on its way east.
    const creep = sim.addCreep("crosser", ["move"], 1, 22);
    creep.memory = { role: "pioneer", task: { t: "travel", id: "", room: "W22S27", ir: "W24S27", ix: 0, iy: 22, ip: "W25S27" } };
    let crossings = 0;
    for (let i = 0; i < 300 && creep.memory.task; i++) {
      const before = creep.pos.roomName;
      if (CreepRunner.run(creep as unknown as Creep, creep.memory.task) === "done") delete creep.memory.task;
      Mover.settle();
      sim.step();
      if (before !== creep.pos.roomName) crossings++;
    }
    expect(creep.pos.roomName).toBe("W22S27");
    expect(crossings).toBe(2);
    expect(Memory.pockets?.W24S27).toBeUndefined();
  });
});
