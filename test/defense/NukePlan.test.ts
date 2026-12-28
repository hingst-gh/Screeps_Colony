import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Tuning } from "../../src/config/Tuning";
import { NukePlan } from "../../src/defense/NukePlan";
import { NukeShelter } from "../../src/defense/NukeShelter";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimPos } from "../helpers/sim";

describe("what a nuke does and what to raise against it", () => {
  const nukes = [{ x: 25, y: 25 }, { x: 27, y: 25 }];
  it("adds up the blasts on a tile: 10 million on the landing tile, 5 million within two tiles", () => {
    expect(NukePlan.damageAt(25, 25, nukes)).toBe(15000000);
    expect(NukePlan.damageAt(23, 23, nukes)).toBe(5000000);
    expect(NukePlan.damageAt(22, 25, nukes)).toBe(0);
    expect(NukePlan.damageAt(29, 27, nukes)).toBe(5000000);
  });
  it("lists the ramparts to raise, the spawn and storage before labs, and leaves out what is out of reach", () => {
    const structures = [
      { x: 26, y: 26, type: "lab" },
      { x: 23, y: 24, type: "storage" },
      { x: 25, y: 23, type: "spawn" },
      { x: 10, y: 10, type: "tower" },
      { x: 24, y: 24, type: "extension" },
    ];
    const { needs, lost } = NukePlan.needs(nukes, structures, [{ x: 25, y: 23, hits: 2000000 }], 200000, 300000000);
    expect(needs.map((n) => n.type)).toEqual(["spawn", "storage", "lab"]);
    expect(needs[0]).toEqual({ x: 25, y: 23, type: "spawn", need: 10200000, have: 2000000 });
    expect(needs[1].need).toBe(5200000);
    expect(lost).toEqual([]);
    expect(NukePlan.left(needs)).toBe(8200000 + 5200000 + 10200000);
  });
  it("says which buildings cannot be saved at this controller level", () => {
    const { needs, lost } = NukePlan.needs([{ x: 25, y: 25 }], [{ x: 25, y: 25, type: "spawn" }, { x: 26, y: 26, type: "tower" }], [], 200000, 10000000);
    expect(needs.map((n) => n.type)).toEqual(["tower"]);
    expect(lost).toEqual([{ x: 25, y: 25, type: "spawn" }]);
  });
  it("raises as much of the margin as the level's limit leaves room for", () => {
    const { needs, lost } = NukePlan.needs([{ x: 25, y: 25 }], [{ x: 26, y: 26, type: "tower" }], [], 1000000, 5500000);
    expect(needs[0].need).toBe(5500000);
    expect(lost).toEqual([]);
  });
});

describe("leaving the room before a nuke lands", () => {
  const body = (work: number, carry: number, move: number): Array<{ type: string }> => [...Array(work).fill({ type: "work" }), ...Array(carry).fill({ type: "carry" }), ...Array(move).fill({ type: "move" })];
  it("starts a slow creep earlier: a room's width at its pace on plain ground", () => {
    new Sim("W24S27"); // the game's constants
    expect(NukeShelter.lead(body(5, 5, 5))).toBe(Tuning.NUKE_LEAVE_TICKS);
    expect(NukeShelter.lead(body(15, 1, 1))).toBe(750);
    const colony = { nuke: { land: 1000, need: {}, left: 0 } } as unknown as ColonyMemory;
    expect(NukeShelter.due(colony, 400)).toBe(false);
    expect(NukeShelter.due(colony, 400, 750)).toBe(true);
    expect(NukeShelter.due(colony, 200, 750)).toBe(false);
    expect(NukeShelter.due(colony, 1006, 750)).toBe(false);
  });
});

describe("a nuke on its way to a colony", () => {
  it("tells the owner once, puts a rampart over the spawn and has builders raise it; nothing happens without one", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(12, 38);
    sim.addSource(30, 38);
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    const run = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        kernel.tick();
        expect(kernel.lastTick.crashed).toBe(0);
        sim.step();
      }
    };
    run(1500);
    sim.controller.level = 6;
    run(100);
    expect(Memory.colonies!.W24S27.nuke).toBeUndefined();
    expect(Explain.explain(kernel, "Nukes W24S27")).toContain("No nuke is on its way");
    const before = sim.notifications.length;
    sim.nukes.push({ id: "nuke1", pos: new SimPos(26, 26, "W24S27"), launchRoomName: "W20S20", timeToLand: 40000 });
    run(1500);
    const nuke = Memory.colonies!.W24S27.nuke!;
    expect(nuke.need[25 * 50 + 25]).toBe(5000000 + Tuning.NUKE_RAMPART_MARGIN);
    expect(sim.notifications.slice(before).filter((n) => n.includes("nuke")).length).toBe(1);
    const rampart = sim.structures.find((s) => s.structureType === "rampart" && s.pos.x === 25 && s.pos.y === 25);
    expect(rampart).toBeDefined();
    expect(rampart!.hits).toBeGreaterThan(20000);
    expect(Explain.explain(kernel, "Nukes W24S27")).toContain("spawn at 25,25");
    sim.nukes = [];
    run(60);
    expect(Memory.colonies!.W24S27.nuke).toBeUndefined();
  }, 240000);

  it("walks every creep out of the room before the landing, makes none meanwhile, and brings them back after", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(12, 38);
    sim.addSource(30, 38);
    sim.addRoom("W23S27");
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    const run = (ticks: number): void => {
      for (let i = 0; i < ticks; i++) {
        kernel.tick();
        expect(kernel.lastTick.crashed).toBe(0);
        sim.step();
      }
    };
    run(1500);
    const mine = (): typeof sim.creeps => sim.creeps.filter((c) => c.my && c.memory.colony === "W24S27");
    expect(mine().length).toBeGreaterThan(3);
    // Far off: everybody stays and works.
    sim.nukes.push({ id: "nuke1", pos: new SimPos(40, 10, "W24S27"), launchRoomName: "W20S20", timeToLand: 5000 });
    run(120);
    expect(mine().filter((c) => c.pos.roomName === "W24S27").length).toBeGreaterThan(3);
    // Close: out, and the spawn starts nothing.
    sim.nukes[0].timeToLand = 250;
    const made = sim.spawned.length;
    run(200);
    expect(mine().filter((c) => c.pos.roomName === "W24S27" && !c.spawning).map((c) => c.name)).toEqual([]);
    expect(mine().length).toBeGreaterThan(3);
    expect(sim.spawned.length).toBeLessThanOrEqual(made + 1);
    expect(Explain.explain(kernel, "Spawn W24S27")).toContain("a nuke lands here");
    // Landed: back to work.
    sim.nukes = [];
    run(150);
    expect(mine().filter((c) => c.pos.roomName === "W24S27").length).toBeGreaterThan(3);
  }, 240000);
});
