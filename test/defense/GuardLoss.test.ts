import { describe, expect, it } from "vitest";
import { DefencePlan, Raider } from "../../src/combat/DefencePlan";
import { SquadPlan } from "../../src/combat/SquadPlan";
import { Tuning } from "../../src/config/Tuning";
import { Explain } from "../../src/kernel/Explain";
import { EmpireRun } from "../helpers/empire";
import { Sim } from "../helpers/sim";

// Seen live at tick 75789524: one Invader with 2 TOUGH (GO), 5 MOVE,
// RANGED_ATTACK (KO), WORK (ZH) and ATTACK (UH), 1,000 hits, killed two
// guards sent one after the other.
const boosted: Raider = { attack: 2, ranged: 2, work: 0, heal: 0, hits: 1000, tough: 200, soak: 0.7 };

describe("an Invader with more to it than its weapons", () => {
  it("is modelled with all its hit points, its weapons last and its boosted TOUGH in front", () => {
    const unit = DefencePlan.raider(boosted, "e", 1, 1, true);
    expect(unit.hits).toBe(1000);
    expect(unit.body.slice(0, 2)).toEqual(["tough", "tough"]);
    expect(unit.tough).toBe(0.7);
    // Ten parts for 1,000 hit points: the boosted weapons are folded
    // into one part each, with a MOVE for every other part.
    expect(unit.body.slice(-2)).toEqual(["attack", "ranged"]);
    expect(unit.body.length).toBe(10);
    expect(unit.body.filter((p) => p === "move").length).toBe(4);
    // Without the padding it had 800 hits, or 600 with no TOUGH noted.
    expect(DefencePlan.raider({ ...boosted, tough: undefined, soak: undefined }, "e", 1, 1, true).hits).toBe(1000);
  });

  it("gets a squad that beats it as it really is", () => {
    new Sim("W1N1");
    for (const capacity of [800, 1300]) {
      const c = SquadPlan.choose([boosted], capacity);
      expect(c.wins).toBe(true);
      expect(SquadPlan.play([boosted], c.mix, c.forms, "chase").wins).toBe(true);
      // The guards that lost: 590 and 510 energy, one at a time.
      expect(c.cost).toBeGreaterThan(590);
    }
  });
});

describe("guards in the simulator", () => {
  it("come home and are taken apart when no weapon is left working, and the group that killed one is counted stronger", () => {
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 4);
    run.outland("W22S27");
    run.run(1500);
    const sim = run.sim;
    sim.addCreep("raider", ["ranged_attack", "move"], 24, 26, "Invader", "W22S27");
    let guard = undefined as (typeof sim.creeps)[number] | undefined;
    for (let t = 0; t < 600 && !guard; t++) {
      run.run(1);
      guard = sim.creeps.find((c) => c.my && c.memory.role === "guard" && c.pos.roomName === "W22S27");
    }
    expect(guard, "no guard reached the room").toBeDefined();
    const name = guard!.name;
    // Its weapons are shot away.
    for (const p of guard!.body) if (p.type !== "move") p.hits = 0;
    let home = false;
    for (let t = 0; t < 300 && sim.creeps.some((c) => c.name === name); t++) {
      run.run(1);
      for (const p of sim.creeps.find((c) => c.name === name)?.body ?? []) if (p.type !== "move") p.hits = 0;
      if (sim.creeps.find((c) => c.name === name)?.pos.roomName === "W21S27") home = true;
    }
    expect(home).toBe(true);
    expect(sim.recycled).toContain(name);

    // The next one is killed there.
    let next = undefined as (typeof sim.creeps)[number] | undefined;
    for (let t = 0; t < 900 && !next; t++) {
      run.run(1);
      next = sim.creeps.find((c) => c.my && c.memory.role === "guard" && c.pos.roomName === "W22S27" && c.name !== name);
      if (!sim.creeps.some((c) => c.owner.username === "Invader")) sim.addCreep("raider2", ["ranged_attack", "move"], 24, 26, "Invader", "W22S27");
    }
    expect(next, "no second guard reached the room").toBeDefined();
    sim.addCreep("raider3", [...Array(30).fill("move"), "ranged_attack"], 40, 40, "Invader", "W22S27");
    run.run(2);
    sim.creeps.splice(sim.creeps.indexOf(next!), 1);
    let said = "";
    for (let t = 0; t < 60 && !said.includes("has killed 1 of our guards"); t++) {
      run.run(1);
      said = Explain.explain(run.kernel, "Guard W21S27");
    }
    expect(said).toContain("has killed 1 of our guards and is counted 50% stronger");
  }, 240000);

  it("keeps the squad it chose while the Invader only gets weaker, however long the fight lasts", () => {
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 4);
    run.outland("W22S27");
    run.run(1500);
    const sim = run.sim;
    const raider = sim.addCreep("raider", ["tough", "tough", "tough", "tough", "attack", "attack", "move", "move"], 24, 26, "Invader", "W22S27");
    const wishes = (): string =>
      JSON.stringify(
        Object.entries(Memory.colonies!.W21S27.spawn)
          .filter(([, w]) => w.role === "guard")
          .map(([key, w]) => [key, w.kind, w.want])
          .sort(),
      );
    let first = "";
    let since = 0;
    for (let t = 0; t < 400 && !first; t++) {
      run.run(1);
      raider.hits = raider.hitsMax;
      if (wishes() !== "[]") {
        first = wishes();
        since = sim.time;
      }
    }
    expect(first, "no guard was asked for").not.toBe("");
    // The fight drags on past the time a choice is usually kept, and the
    // Invader is down to a few hits: nothing new is asked for.
    while (sim.time - since < Tuning.SQUAD_CHOICE_TICKS + 20) {
      run.run(1);
      raider.hits = raider.hitsMax;
    }
    const made = sim.spawned.filter((n) => n.startsWith("guard")).length;
    for (let t = 0; t < 30; t++) {
      for (const p of raider.body) p.hits = 0;
      raider.body[raider.body.length - 1].hits = 20;
      raider.hits = 20;
      run.run(1);
      if (!sim.creeps.includes(raider)) break;
      expect(wishes(), `tick ${sim.time}`).toBe(first);
    }
    expect(sim.spawned.filter((n) => n.startsWith("guard")).length - made).toBeLessThanOrEqual(JSON.parse(first).reduce((n: number, w: [string, string, number]) => n + w[2], 0));
  });

  it("stages: after a loss the rest of the squad pulls back and goes in again only when complete", () => {
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 4);
    run.outland("W22S27");
    run.run(1500);
    const sim = run.sim;
    // Hard to kill, so the fight lasts: the simulator's Invaders do not fight back.
    const big = [...Array(20).fill("move"), ...Array(5).fill("heal")];
    const group = (): void => {
      for (let i = 0; i < 4; i++) if (!sim.creeps.some((c) => c.name === `healer${i}`)) sim.addCreep(`healer${i}`, big, 40 + i, 40, "Invader", "W22S27");
      if (!sim.creeps.some((c) => c.name === "striker")) sim.addCreep("striker", [...Array(10).fill("move"), "attack"], 41, 41, "Invader", "W22S27");
    };
    group();
    const inside = (): Array<(typeof sim.creeps)[number]> => sim.creeps.filter((c) => c.my && c.memory.role === "guard" && c.pos.roomName === "W22S27");
    let t = 0;
    for (; t < 900 && inside().length < 2; t++) {
      run.run(1);
      group();
    }
    const want = inside().length;
    expect(want).toBeGreaterThanOrEqual(2);
    // One of them is killed.
    const dead = inside()[0];
    sim.creeps.splice(sim.creeps.indexOf(dead), 1);
    let pulledBack = false;
    let aloneAfter = 0;
    let together = false;
    for (t = 0; t < 900 && !together; t++) {
      run.run(1);
      group();
      const n = inside().length;
      if (n === 0) pulledBack = true;
      // Alone and in the fight, not waiting inside the door.
      if (pulledBack && n === 1 && sim.creeps.some((c) => c.owner.username === "Invader" && c.pos.getRangeTo(inside()[0].pos) <= 3)) aloneAfter++;
      if (pulledBack && n >= 2) together = true;
    }
    expect(pulledBack).toBe(true);
    expect(together).toBe(true);
    // The first one in waits inside the door; nobody fights alone.
    expect(aloneAfter).toBe(0);
  }, 240000);

  // Seen live in W25S21: a guard chased an Invader that only shoots for
  // 60 ticks, lost 48 hit points a tick and never turned back.
  it("count a fight as lost when a close fighter cannot get beside its target and is being worn down", () => {
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 4);
    run.outland("W22S27");
    run.run(1500);
    const sim = run.sim;
    sim.addCreep("raider", ["attack", "move"], 24, 26, "Invader", "W22S27");
    let guard = undefined as (typeof sim.creeps)[number] | undefined;
    for (let t = 0; t < 600 && !guard; t++) {
      run.run(1);
      guard = sim.creeps.find((c) => c.my && c.memory.role === "guard" && c.pos.roomName === "W22S27" && c.pos.x > 2 && c.pos.x < 47 && c.body.some((p) => p.type === "attack"));
    }
    expect(guard, "no close fighter reached the room").toBeDefined();
    const raider = sim.creeps.find((c) => c.name === "raider")!;
    let said = "";
    // The walk up to it is no chase: far off, or with the gap closing
    // each tick, nothing is counted however long it takes.
    for (let t = 0; t < 2 * Tuning.GUARD_CHASE_TICKS; t++) {
      raider.pos.x = guard!.pos.x < 25 ? guard!.pos.x + 8 : guard!.pos.x - 8;
      raider.pos.y = guard!.pos.y;
      guard!.hits = Math.max(100, guard!.hits - 30);
      run.run(1);
    }
    expect(Explain.explain(run.kernel, "Guard W21S27")).not.toContain("cannot get beside its target");
    guard!.hits = guard!.hitsMax;
    for (let t = 0; t < 3 * Tuning.GUARD_CHASE_TICKS && !said.includes("cannot get beside its target"); t++) {
      // The Invader keeps three tiles off, and the guard is hit each tick.
      raider.pos.x = guard!.pos.x < 25 ? guard!.pos.x + 3 : guard!.pos.x - 3;
      raider.pos.y = guard!.pos.y;
      guard!.hits = Math.max(100, guard!.hits - 30);
      run.run(1);
      said = Explain.explain(run.kernel, "Guard W21S27");
    }
    expect(said).toContain("cannot get beside its target in W22S27");
    expect(said).toContain("counted as a fight lost there");
  }, 240000);
});
