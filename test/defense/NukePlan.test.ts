import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { NukePlan } from "../../src/defense/NukePlan";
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
    expect(nuke.need[25 * 50 + 25]).toBe(5000000 + 200000);
    expect(sim.notifications.slice(before).filter((n) => n.includes("nuke")).length).toBe(1);
    const rampart = sim.structures.find((s) => s.structureType === "rampart" && s.pos.x === 25 && s.pos.y === 25);
    expect(rampart).toBeDefined();
    expect(rampart!.hits).toBeGreaterThan(20000);
    expect(Explain.explain(kernel, "Nukes W24S27")).toContain("spawn at 25,25");
    sim.nukes = [];
    run(60);
    expect(Memory.colonies!.W24S27.nuke).toBeUndefined();
  }, 240000);
});
