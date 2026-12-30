import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimPos } from "../helpers/sim";

// One room walked from level 2 to level 8 with a full storage, every
// building site finished at once. What a level allows must be placed,
// and no process may crash on the way: the late buildings (terminal,
// labs, factory, spawns, power spawn, nuker, observer) all stand
// together here, which no other test has.
describe("a room walked through every controller level", () => {
  it("places every building each level allows and no process crashes", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    sim.minerals.push({ id: "mineral1", pos: new SimPos(40, 12, "W24S27"), mineralType: "Z", mineralAmount: 50000 });
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    const out: string[] = [];
    const g = globalThis as unknown as Record<string, unknown>;
    g.COMMODITIES = { zynthium_bar: { amount: 100, cooldown: 20, components: { Z: 500, energy: 200 } }, Z: { amount: 500, cooldown: 20, components: { zynthium_bar: 100, energy: 200 } }, battery: { amount: 50, cooldown: 10, components: { energy: 600 } }, energy: { amount: 500, cooldown: 10, components: { battery: 50 } } };
    const finish = (): void => {
      for (const s of [...sim.sites]) {
        sim.sites.splice(sim.sites.indexOf(s), 1);
        sim.addStructure(s.structureType, s.pos.x, s.pos.y, 0);
      }
    };
    for (let level = 2; level <= 8; level++) {
      for (let i = 0; i < 1500; i++) {
        kernel.tick();
        if (kernel.lastTick.crashed) out.push(`crash: ${sim.logs.filter((l) => l.includes("ERROR")).slice(-1).join("|").replace(/\[\d+\]/, "").slice(0, 700)}`);
        sim.step();
        if (i % 5 === 0) finish();
        const st = sim.structures.find((s) => s.structureType === "storage");
        if (st && st.store) st.store.energy = 400000;
        // Something for the labs to work on: without it they wait.
        if (st && st.store) (st.store as unknown as Record<string, number>).H = 3000;
      }
      const count: Record<string, number> = {};
      for (const s of sim.structures) count[s.structureType] = (count[s.structureType] ?? 0) + 1;
      const allowed = (globalThis as unknown as { CONTROLLER_STRUCTURES: Record<string, Record<number, number>> }).CONTROLLER_STRUCTURES;
      // Links beyond the first two are for far sources, which this room does not have.
      const missing = Object.keys(allowed).filter((k) => k !== "link" && (count[k] ?? 0) < allowed[k][sim.controller.level]).map((k) => `${k} ${count[k] ?? 0}/${allowed[k][sim.controller.level]}`);
      if (missing.length > 0) out.push(`level ${sim.controller.level}: missing ${missing.join(", ")}`);
      if (sim.controller.level >= 5) expect(count.link ?? 0, `links at level ${sim.controller.level}`).toBeGreaterThanOrEqual(2);
      sim.controller.level = level + 1 > 8 ? 8 : level + 1;
    }
    delete g.COMMODITIES;
    expect([...new Set(out)]).toEqual([]);
  }, 60000);
});
