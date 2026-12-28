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

// Seen live at tick 75800124: the same room's spawn at 18 of 1,300
// energy with 51,600 in storage, while four of five haulers were away
// on the long round to the upgraders' container.
describe("a room with stocked storage and several haulers", () => {
  it("keeps one hauler between storage and the spawn, so the spawn is rarely empty", () => {
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 4);
    const sim = run.sim;
    const ctrl = sim.controller.pos;
    sim.addStructure("container", ctrl.x + (ctrl.x < 25 ? 2 : -2), ctrl.y + (ctrl.y < 25 ? 2 : -2));
    run.outland("W22S27");
    run.outland("W20S27");
    run.run(600);
    const storage = sim.structures.find((s) => s.structureType === "storage" && s.pos.roomName === "W21S27") as unknown as { store: Record<string, number> };
    const hauling = (): Record<string, unknown> => Object.values(Memory.kernel!.processes).find((p) => p.label === "Hauling W21S27")!.state as Record<string, unknown>;
    let low = 0;
    let kept = 0;
    for (let t = 0; t < 3000; t++) {
      if (t % 50 === 0) storage.store.energy = Math.max(storage.store.energy ?? 0, 50000);
      run.run(1);
      if ((globalThis as unknown as { Game: { rooms: Record<string, { energyAvailable: number }> } }).Game.rooms.W21S27.energyAvailable < 300) low++;
      if (hauling().keeper !== undefined) kept++;
    }
    expect(kept).toBeGreaterThan(2000);
    // Without the housekeeper: 281 of 3,000 ticks under 300 energy.
    // With small creeps made while the spawn waits (change 0197) the
    // room spends a little more: 176 alone, 203 in a whole run (was 158).
    expect(low).toBeLessThan(240);
  }, 300000);
});
