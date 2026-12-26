import { describe, expect, it } from "vitest";
import { Explain } from "../../src/kernel/Explain";
import { LabDesk } from "../../src/labs/LabDesk";
import { LabPlan } from "../../src/labs/LabPlan";
import { RoomView } from "../../src/world/RoomView";
import { EmpireRun } from "../helpers/empire";
import { SimStructure } from "../helpers/sim";

// The simulator's stores hold energy only, so a lab is dressed by hand.
type FakeLab = SimStructure & { mineralType?: string; boosted: string[]; boostCreep: (c: { name: string }) => number };

describe("a boosted squad for a room outside", () => {
  it("is chosen when the labs can spare the compound, and its creep is boosted before it leaves", () => {
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 6);
    run.outland("W22S27");
    run.run(1500);
    const sim = run.sim;
    const colony = (): ColonyMemory => Memory.colonies!.W21S27;
    colony().labs ??= { x: 30, y: 24 };
    const block = colony().labs!;
    const labs = LabPlan.STAMP.slice(0, 3).map((p) => {
      const lab = sim.addStructure("lab", block.x + p.x, block.y + p.y, 0) as FakeLab;
      lab.boosted = [];
      lab.boostCreep = (c) => {
        lab.boosted.push(c.name);
        return 0;
      };
      return lab;
    });
    const storage = sim.structures.find((s) => s.structureType === "storage" && s.pos.roomName === "W21S27")!;
    (storage.store as unknown as Record<string, number>).XUH2O = 3000;

    const healer = [...Array(5).fill("heal"), ...Array(5).fill("move")];
    for (let i = 0; i < 4; i++) sim.addCreep(`healer${i}`, healer, 23 + i, 25, "Invader", "W22S27");
    sim.addCreep("striker", ["attack", "move"], 24, 26, "Invader", "W22S27");
    sim.addCreep("shooter", ["ranged_attack", "move"], 25, 26, "Invader", "W22S27");

    let asked = 0;
    let leftPlain = 0;
    for (let t = 0; t < 900; t++) {
      run.run(1);
      const guards = sim.creeps.filter((c) => c.my && c.memory.role === "guard" && c.memory.out === "W22S27");
      if (Object.keys(colony().boosts ?? {}).some((name) => guards.some((g) => g.name === name))) asked++;
      // The keeper would stock the lab the desk names; do it by hand.
      const view = LabDesk.look(RoomView.of(Game.rooms.W21S27), colony());
      const lab = labs.find((l) => l.id === Object.keys(view?.boosts ?? {})[0]);
      if (lab) {
        lab.mineralType = "XUH2O";
        (lab.store as unknown as Record<string, number>).XUH2O = 2000;
        lab.store!.energy = 2000;
      }
      if (guards.some((g) => !g.spawning && g.pos.roomName !== "W21S27" && !labs.some((l) => l.boosted.includes(g.name)))) leftPlain++;
      if (!sim.creeps.some((c) => c.owner.username === "Invader")) break;
    }
    expect(Explain.explain(run.kernel, "Guard W21S27")).toContain("boosted with XUH2O");
    expect(asked).toBeGreaterThan(0);
    expect(labs.flatMap((l) => l.boosted).length).toBeGreaterThan(0);
    expect(leftPlain).toBe(0);
    expect(sim.creeps.some((c) => c.owner.username === "Invader" && c.pos.roomName === "W22S27")).toBe(false);
  }, 240000);
});
