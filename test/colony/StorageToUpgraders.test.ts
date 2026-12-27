import { describe, expect, it } from "vitest";
import { EmpireRun } from "../helpers/empire";

// Seen live at tick 75797692 in a level 4 room: 36 WORK of standing
// upgraders, three haulers counted for the room's two sources alone,
// storage at 49,500 and rising, the spawn at 63 energy.
describe("energy the upgraders take out of storage", () => {
  it("is counted into the number of haulers", () => {
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 4);
    const sim = run.sim;
    const ctrl = sim.controller.pos;
    sim.addStructure("container", ctrl.x + (ctrl.x < 25 ? 2 : -2), ctrl.y + (ctrl.y < 25 ? 2 : -2));
    run.run(600);
    const hauling = (): Record<string, unknown> => Object.values(Memory.kernel!.processes).find((p) => p.label === "Hauling W21S27")!.state as Record<string, unknown>;
    const before = hauling().want as number;
    const storage = sim.structures.find((s) => s.structureType === "storage" && s.pos.roomName === "W21S27") as unknown as { store: Record<string, number> };
    expect(storage).toBeDefined();
    let most = 0;
    let flow = 0;
    for (let t = 0; t < 2500; t++) {
      // Remote crews keep bringing more than the room's sources give.
      if (t % 50 === 0) storage.store.energy = Math.max(storage.store.energy ?? 0, 50000);
      run.run(1);
      most = Math.max(most, hauling().want as number);
      flow = Math.max(flow, (hauling().boxFlow as number | undefined) ?? 0);
    }
    expect(flow).toBeGreaterThan(0);
    expect(most).toBeGreaterThan(before);
  }, 300000);
});
