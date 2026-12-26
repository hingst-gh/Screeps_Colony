import { describe, expect, it } from "vitest";
import { EmpireRun } from "../helpers/empire";

describe("the crew of a remote source handed to another colony of ours", () => {
  it("goes over to that colony with the source instead of idling at home", () => {
    // Seen live at tick 75792594: four haulers and a miner of W29S22 stood
    // at home with no task after W26S23 took their source.
    const run = new EmpireRun("W21S27");
    run.colony("W21S27", 4);
    run.colony("W23S27", 4);
    run.outland("W22S27");
    run.outland("W24S27");
    run.run(600);
    // A source only the sister has on its list.
    const list = Memory.colonies!.W23S27.outposts!.sources;
    const source = { ...(list[0] ?? { room: "W24S27", x: 10, y: 10, spots: 1, capacity: 1500, distance: 60, swamp: 0, haulers: 2, ratio: 2 }), id: "handedOver" };
    list.push(source as (typeof list)[number]);
    const sim = run.sim;
    const hauler = sim.addCreep("oldHauler", ["carry", "carry", "move", "move"], 20, 20, undefined, "W21S27");
    hauler.memory = { role: "remoteHauler", colony: "W21S27", src: source.id, out: source.room, req: `rhaul:${source.id}` };
    const miner = sim.addCreep("oldMiner", ["work", "work", "move"], 21, 20, undefined, "W21S27");
    miner.memory = { role: "remoteMiner", colony: "W21S27", src: source.id, out: source.room, req: `rminer:${source.id}` };
    run.run(1);
    expect(hauler.memory.colony).toBe("W23S27");
    expect(miner.memory.colony).toBe("W23S27");
    expect(hauler.memory.req).toBe(`rhaul:${source.id}`);
  });
});

describe("which of two miners at one source is surplus", () => {
  it("is judged by the life each still has for digging there, not by ticks left alone", async () => {
    const { OutpostsProcess } = await import("../../src/processes/colony/OutpostsProcess");
    const { Sim } = await import("../helpers/sim");
    new Sim("W1N1");
    const body = [...Array(5).fill({ type: "work" }), ...Array(3).fill({ type: "move" })];
    const source = { room: "W27S23", distance: 100 };
    // Seen live at tick 75792791: 696 ticks left at the source against 738 in a room 100 tiles away.
    const digging = OutpostsProcess.usefulLife({ ticksToLive: 696, pos: { roomName: "W27S23" }, body }, source);
    const coming = OutpostsProcess.usefulLife({ ticksToLive: 738, pos: { roomName: "W29S22" }, body }, source);
    expect(digging).toBe(696);
    expect(coming).toBeLessThan(digging);
  });
});
