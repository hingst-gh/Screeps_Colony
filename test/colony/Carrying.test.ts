import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { Sim, SimCreep } from "../helpers/sim";

// A level 6 room with a link at its far source, one beside storage and
// one at the controller, run as it would run. Haulers must not carry
// energy round in circles: into the link beside storage and out again.
describe("carrying at level 6 with links", () => {
  it("moves little more through the storage link than the room uses", () => {
    const sim = new Sim("W24S27");
    sim.fatigue = true;
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(8, 40);
    sim.addSource(38, 20);
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    const flow: Record<string, number> = {};
    const proto = SimCreep.prototype as unknown as Record<string, (...a: unknown[]) => number>;
    const olds: Record<string, (...a: unknown[]) => number> = {};
    for (const verb of ["transfer", "withdraw"]) {
      const old = (olds[verb] = proto[verb]);
      proto[verb] = function (this: SimCreep, ...a: unknown[]): number {
        const before = this.store.energy;
        const r = old.apply(this, a);
        const d = Math.abs(this.store.energy - before);
        const key = `${this.memory.role} ${verb} ${(a[0] as { structureType?: string }).structureType ?? "creep"}`;
        if (d > 0) flow[key] = (flow[key] ?? 0) + d;
        return r;
      };
    }
    try {
      // Build the base quickly up to level 6: every site finished at once.
      for (let level = 2; level <= 6; level++) {
        sim.controller.level = level;
        for (let i = 0; i < 1500; i++) {
          kernel.tick();
          expect(kernel.lastTick.crashed).toBe(0);
          sim.step();
          if (i % 5 === 0) {
            for (const s of [...sim.sites]) {
              sim.sites.splice(sim.sites.indexOf(s), 1);
              sim.addStructure(s.structureType, s.pos.x, s.pos.y, 0);
            }
          }
          const st = sim.structures.find((s) => s.structureType === "storage");
          if (st?.store) st.store.energy = Math.max(st.store.energy, 50000);
        }
      }
      expect(sim.structures.filter((s) => s.structureType === "link").length).toBe(3);
      for (const k of Object.keys(flow)) delete flow[k];
      const T = 4000;
      // What the standard upgraders could put in at most: their WORK
      // parts on every tick they stand in reach of the controller.
      let could = 0;
      const did0 = sim.spentBy.upgrader ?? 0;
      for (let i = 0; i < T; i++) {
        kernel.tick();
        expect(kernel.lastTick.crashed).toBe(0);
        // Storage is kept filled: this measures the carrying, not the income.
        const st = sim.structures.find((s) => s.structureType === "storage");
        if (st?.store) st.store.energy = Math.max(st.store.energy, 50000);
        for (const c of sim.creeps) if (c.memory.role === "upgrader" && !c.spawning && c.pos.getRangeTo(sim.controller) <= 3) could += c.body.filter((p) => p.type === "work").length;
        sim.step();
      }
      // They take energy and upgrade in the same tick, and there are no
      // more of them than the links can feed. Before, seven stood there
      // and used a third of their WORK parts' ticks.
      // (0.72 with a line round the base alone; 0.70 since the line
      // takes the sources in and is changed over during this run, which
      // costs the upgraders 1.5 % of what they spent.)
      expect(((sim.spentBy.upgrader ?? 0) - did0) / could).toBeGreaterThan(0.68);
      expect((sim.spentBy.upgrader ?? 0) - did0).toBeGreaterThan(80000);
      const f = (k: string): number => flow[k] ?? 0;
      // The upgraders are fed, through the link.
      expect(f("upgrader withdraw link")).toBeGreaterThan(30000);
      // Before the amounts were named, about 650,000 went into the link
      // and 630,000 came out again in this time.
      expect(f("hauler transfer link") + f("hauler withdraw link")).toBeLessThan(150000);
    } finally {
      for (const verb of Object.keys(olds)) proto[verb] = olds[verb];
    }
  }, 60000);
});
