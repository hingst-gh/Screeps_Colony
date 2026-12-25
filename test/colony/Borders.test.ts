import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim } from "../helpers/sim";

// The game moves every creep that ends a tick on an exit tile to the
// facing tile of the room beyond (engine: processor/intents/creeps/tick.js).
// One that then stands still is carried straight back, tick after tick.
describe("creeps crossing between rooms", () => {
  it("the simulator carries a creep on an exit tile over, and back again if it stands still", () => {
    const sim = new Sim("W24S27");
    sim.addRoom("W23S27");
    const creep = sim.addCreep("idler", ["move"], 49, 25);
    sim.step();
    expect(`${creep.pos.roomName}:${creep.pos.x},${creep.pos.y}`).toBe("W23S27:0,25");
    sim.step();
    expect(`${creep.pos.roomName}:${creep.pos.x},${creep.pos.y}`).toBe("W24S27:49,25");
    expect(sim.carried).toBe(2);
    expect(sim.bounces.length).toBe(1);
  });

  it("a loaded hauler steps onto the exit without tiring, and walks on at once next door", () => {
    const sim = new Sim("W24S27");
    sim.fatigue = true;
    sim.addStructure("spawn", 40, 25, 300);
    sim.addRoom("W23S27");
    const creep = sim.addCreep("carrier", ["carry", "carry", "carry", "carry", "move", "move"], 46, 25);
    creep.store.energy = 200;
    creep.memory = { role: "remoteHauler", task: { t: "travel", id: "", room: "W23S27", x: 10, y: 25 } };
    const rooms: string[] = [];
    for (let i = 0; i < 60 && creep.memory.task; i++) {
      if (CreepRunner.run(creep as unknown as Creep, creep.memory.task) === "done") delete creep.memory.task;
      sim.step();
      rooms.push(creep.pos.roomName);
    }
    expect(creep.pos.roomName).toBe("W23S27");
    expect(creep.pos.x).toBeGreaterThan(0);
    // The game clears tiredness on the step onto an exit tile (engine:
    // processor/intents/movement.js), so it is never carried back.
    expect(rooms.filter((r, i) => i > 0 && r === "W24S27" && rooms[i - 1] === "W23S27").length).toBe(0);
    expect(sim.bounces).toEqual([]);
  });

  it("remote miners, haulers, reservers, scouts and settlers never stand on a border while free to move", async () => {
    const sim = new Sim("W24S27");
    sim.fatigue = true;
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(10, 20);
    sim.addSource(35, 40);
    for (const [name, x, y] of [["W23S27", 10, 25], ["W25S27", 40, 20], ["W24S26", 25, 40], ["W23S26", 15, 15]] as Array<[string, number, number]>) {
      sim.addRoom(name);
      sim.addSource(x, y, name);
    }
    sim.gcl = 2;
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    const abroad = new Set<string>();
    for (let i = 0; i < 9000; i++) {
      if (i % 250 === 0) await new Promise((r) => setImmediate(r));
      kernel.tick();
      expect(kernel.lastTick.crashed).toBe(0);
      for (const c of sim.creeps) if (c.my && c.pos.roomName !== "W24S27" && c.memory.role) abroad.add(c.memory.role);
      sim.step();
    }
    expect(sim.carried).toBeGreaterThan(500);
    for (const role of ["remoteMiner", "remoteHauler", "reserver", "scout"]) expect([...abroad]).toContain(role);
    expect(sim.bounces).toEqual([]);
  }, 600000);
});
