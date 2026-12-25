import { describe, expect, it } from "vitest";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Sim, SimPos, SimSite } from "../helpers/sim";

// The game builds nothing a creep cannot walk over while a creep stands
// on the tile: build() answers ERR_INVALID_TARGET (engine: creeps.js).
function world(type: string): { sim: Sim; site: SimSite } {
  const sim = new Sim("W24S27", {});
  sim.addStructure("spawn", 25, 25, 300);
  const site = new SimSite(sim, new SimPos(20, 20, "W24S27"), type);
  sim.sites.push(site);
  return { sim, site };
}

function tick(sim: Sim, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    CreepRunner.runAll();
    sim.step();
  }
}

describe("building where a creep stands", () => {
  it("a builder standing on an extension site steps off and builds it", () => {
    const { sim, site } = world("extension");
    const builder = sim.addCreep("b", ["work", "carry", "move"], 20, 20);
    builder.store.energy = 50;
    builder.memory = { role: "builder", task: { t: "build", id: site.id } };
    tick(sim, 4);
    expect(builder.pos.x !== 20 || builder.pos.y !== 20).toBe(true);
    expect(site.progress).toBeGreaterThan(0);
  });

  it("an idle creep of ours on the tile is moved off, and the builder keeps the job", () => {
    const { sim, site } = world("tower");
    const idle = sim.addCreep("idle", ["carry", "move"], 20, 20);
    idle.memory = { role: "hauler" };
    const builder = sim.addCreep("b", ["work", "carry", "move"], 22, 20);
    builder.store.energy = 50;
    builder.memory = { role: "builder", task: { t: "build", id: site.id } };
    tick(sim, 1);
    expect(builder.memory.task?.t).toBe("build");
    tick(sim, 3);
    expect(idle.pos.x !== 20 || idle.pos.y !== 20).toBe(true);
    expect(site.progress).toBeGreaterThan(0);
  });

  it("does not step onto a wall, another creep or another solid site", () => {
    const { sim, site } = world("extension");
    // Everything around 20,20 is shut except the tile to the left.
    for (const [x, y] of [[20, 19], [21, 19], [21, 20]]) sim.walls.add(`${x},${y}`);
    sim.sites.push(new SimSite(sim, new SimPos(21, 21, "W24S27"), "extension"));
    sim.addStructure("extension", 20, 21);
    sim.addCreep("other", ["move"], 19, 21).memory = {};
    sim.addCreep("other2", ["move"], 19, 19).memory = {};
    const builder = sim.addCreep("b", ["work", "carry", "move"], 20, 20);
    builder.store.energy = 50;
    builder.memory = { role: "builder", task: { t: "build", id: site.id } };
    tick(sim, 1);
    expect([builder.pos.x, builder.pos.y]).toEqual([19, 20]);
  });

  it("a road or rampart site is built with a creep on it, as the game allows", () => {
    const { sim, site } = world("road");
    const builder = sim.addCreep("b", ["work", "carry", "move"], 20, 20);
    builder.store.energy = 50;
    builder.memory = { role: "builder", task: { t: "build", id: site.id } };
    tick(sim, 1);
    expect([builder.pos.x, builder.pos.y]).toEqual([20, 20]);
    expect(site.progress).toBeGreaterThan(0);
  });
});
