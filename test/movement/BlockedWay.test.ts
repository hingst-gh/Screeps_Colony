import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { BlockedWay } from "../../src/movement/BlockedWay";
import { Mover } from "../../src/movement/Mover";
import { SafeRoute } from "../../src/world/SafeRoute";
import { Sim } from "../helpers/sim";

describe("a way shut by another player's standing creep", () => {
  it("is written down when a traveller is held up, keeps longer trips out, and opens when one of ours gets through", () => {
    const sim = new Sim("W24S27");
    sim.solid = true;
    sim.addRoom("W23S27");
    sim.addRoom("W22S27");
    // The room between has a wall across it with a single gap, and
    // somebody's lookout stands on the gap.
    for (let y = 1; y <= 48; y++) if (y !== 25) sim.walls.add(`W23S27:25,${y}`);
    const lookout = sim.addCreep("lookout", ["move"], 25, 25, "Other", "W23S27");

    const walk = (name: string, role: "pioneer" | "scout", ticks: number): string => {
      const creep = sim.addCreep(name, ["move"], 44, 25);
      creep.memory = { role, task: { t: "travel", id: "", room: "W22S27" } };
      for (let i = 0; i < ticks && creep.memory.task; i++) {
        if (CreepRunner.run(creep as unknown as Creep, creep.memory.task) === "done") delete creep.memory.task;
        Mover.settle();
        sim.step();
      }
      return creep.pos.roomName;
    };

    expect(walk("first", "pioneer", 120)).toBe("W23S27");
    expect(BlockedWay.of("W23S27")?.by).toBe("Other");
    expect(SafeRoute.passable("W24S27", "W23S27")).toBe(false);

    sim.creeps.splice(sim.creeps.indexOf(lookout), 1);
    expect(walk("second", "scout", 200)).toBe("W22S27");
    expect(BlockedWay.of("W23S27")).toBeUndefined();
    expect(SafeRoute.passable("W24S27", "W23S27")).toBe(true);
  });
});
