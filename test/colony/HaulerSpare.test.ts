import { describe, expect, it } from "vitest";
import { EmpireRun } from "../helpers/empire";

// Seen live in W29S22 (level 5, 1,800 energy capacity): the count came
// to one hauler, and for 325 ticks the source container stood full, the
// upgraders' container empty and upgrading fell to a few points a tick.
describe("haulers in a room with storage", () => {
  it("are never one alone: where the carrying needs one, a small second is kept", () => {
    for (const level of [4, 5]) {
      const run = new EmpireRun("W21S27");
      run.colony("W21S27", level);
      // Both sources and the controller a few tiles from the spawn: the
      // carrying itself then needs one hauler.
      const at = run.sim.structures.find((st) => st.structureType === "spawn")!.pos;
      run.sim.controller.pos.x = at.x;
      run.sim.controller.pos.y = at.y - 4;
      run.sim.sources.forEach((src, i) => {
        src.pos.x = at.x + (i === 0 ? -2 : 2);
        src.pos.y = at.y + 2;
      });
      run.run(20);
      const spawn = Memory.colonies!.W21S27.spawn;
      const large = spawn.hauler?.want ?? 0;
      expect(large).toBe(1);
      expect(large + (spawn.smallHauler?.want ?? 0), `level ${level}`).toBeGreaterThanOrEqual(2);
    }
  }, 120000);
});
