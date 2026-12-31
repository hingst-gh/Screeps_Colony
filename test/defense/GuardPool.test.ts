import { describe, expect, it } from "vitest";
import { EmpireRun } from "../helpers/empire";
import { GuardPool } from "../../src/defense/GuardPool";
import { SquadPlan } from "../../src/combat/SquadPlan";
import { Explain } from "../../src/kernel/Explain";

describe("a squad shared between two colonies", () => {
  it("shares the creeps out turn about, dearest first, and gives the sister only what she can make", () => {
    const forms = SquadPlan.full(1300);
    const even = GuardPool.split(SquadPlan.mix({ guard: 2, medic: 2 }), forms, 1300);
    expect(even.mine).toEqual(SquadPlan.mix({ guard: 1, medic: 1 }));
    expect(even.theirs).toEqual(SquadPlan.mix({ guard: 1, medic: 1 }));
    // A sister with a 550 spawn cannot make the 1,180 guards or the 1,200 healers.
    const small = GuardPool.split(SquadPlan.mix({ guard: 2, medic: 1, defender: 2 }), { ...forms, defender: { sets: 4, tough: 0 } }, 550);
    expect(small.theirs).toEqual(SquadPlan.mix({ defender: 1 }));
    expect(SquadPlan.size(small.mine)).toBe(4);
    expect(SquadPlan.size(GuardPool.split(SquadPlan.mix({ guard: 1 }), forms, 1300).theirs)).toBe(0);
  });

  it("lets the part with the longer way leave first", () => {
    expect(GuardPool.delay(1, 3)).toBe(100);
    expect(GuardPool.delay(3, 3)).toBe(0);
  });

  it("is made by both colonies and goes in together", () => {
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 4);
    run.colony("W23S27", 4);
    run.outland("W22S27");
    run.run(1500);
    const sim = run.sim;
    const healer = [...Array(5).fill("heal"), ...Array(5).fill("move")];
    for (let i = 0; i < 4; i++) sim.addCreep(`healer${i}`, healer, 23 + i, 25, "Invader", "W22S27");
    sim.addCreep("striker", ["attack", "move"], 24, 26, "Invader", "W22S27");
    sim.addCreep("shooter", ["ranged_attack", "move"], 25, 26, "Invader", "W22S27");
    const makers = new Set<string>();
    let early = 0;
    let most = 0;
    let together = 0;
    for (let t = 0; t < 1200; t++) {
      run.run(1);
      const guards = sim.creeps.filter((c) => c.my && c.memory.role === "guard" && c.memory.out === "W22S27");
      for (const g of guards) makers.add(g.memory.colony!);
      most = Math.max(most, guards.length);
      const share = Object.values(Memory.colonies ?? {}).map((c) => c.guardShare?.W22S27).find((x) => x);
      if (share && share.go === undefined && guards.some((g) => !g.spawning && g.pos.roomName !== g.memory.colony)) early++;
      if (new Set(guards.filter((g) => g.pos.roomName === "W22S27").map((g) => g.memory.colony)).size === 2) together++;
    }
    expect(Explain.explain(run.kernel, "Guard W21S27") + Explain.explain(run.kernel, "Guard W23S27")).toContain("this colony makes part of it");
    expect(most).toBe(2);
    expect(together).toBeGreaterThan(0);
    expect([...makers].sort()).toEqual(["W21S27", "W23S27"]);
    expect(early).toBe(0);
    expect(sim.creeps.some((c) => c.owner.username === "Invader" && c.pos.roomName === "W22S27")).toBe(false);
  }, 240000);

  it("sets off from a shared staging room only when both stand together", () => {
    // Seen live: the second guard had just stepped into the staging
    // room, 15 tiles behind, when the first set off.
    const run = new EmpireRun("W21S27");
    run.colony("W20S27", 4);
    run.colony("W21S27", 4);
    run.outland("W22S27");
    run.run(1500);
    const sim = run.sim;
    const healer = [...Array(5).fill("heal"), ...Array(5).fill("move")];
    for (let i = 0; i < 4; i++) sim.addCreep(`healer${i}`, healer, 23 + i, 25, "Invader", "W22S27");
    sim.addCreep("striker", ["attack", "move"], 24, 26, "Invader", "W22S27");
    sim.addCreep("shooter", ["ranged_attack", "move"], 25, 26, "Invader", "W22S27");
    const makers = new Set<string>();
    const entered: Record<string, number> = {};
    let apart = -1;
    let rooms = "";
    for (let t = 0; t < 1500; t++) {
      run.run(1);
      const guards = sim.creeps.filter((c) => c.my && c.memory.role === "guard" && c.memory.out === "W22S27" && !c.spawning);
      for (const g of guards) makers.add(g.memory.colony!);
      for (const g of guards) {
        if (g.pos.roomName !== "W22S27" || entered[g.name] !== undefined) continue;
        entered[g.name] = sim.time;
        if (apart < 0 && guards.length === 2) {
          const other = guards.find((o) => o !== g)!;
          rooms = other.pos.roomName;
          // Just through the door (W22 lies west of W21): the other is on the last tiles before it.
          apart = other.pos.roomName === "W22S27" ? g.pos.getRangeTo(other) : other.pos.roomName === "W21S27" ? Math.max(other.pos.x + 1, Math.abs(other.pos.y - g.pos.y)) : 99;
        }
      }
    }
    expect([...makers].sort()).toEqual(["W20S27", "W21S27"]);
    const ticks = Object.values(entered);
    expect(ticks.length).toBe(2);
    expect(rooms === "W21S27" || rooms === "W22S27").toBe(true);
    expect(apart).toBeGreaterThanOrEqual(0);
    expect(apart).toBeLessThanOrEqual(6);
    expect(Math.abs(ticks[0] - ticks[1])).toBeLessThanOrEqual(6);
  }, 240000);
});
