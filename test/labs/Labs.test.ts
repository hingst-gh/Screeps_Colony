import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { LabBoosts } from "../../src/labs/LabBoosts";
import { LabPlan } from "../../src/labs/LabPlan";
import { registerAll } from "../../src/processes/registerAll";
import { SiegeBoosts } from "../../src/siege/SiegeBoosts";
import { LabDesk } from "../../src/labs/LabDesk";
import { RoomView } from "../../src/world/RoomView";
import { Sim, SimPos, SimSite, SimStructure } from "../helpers/sim";

function newKernel(): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return kernel;
}
function run(sim: Sim, kernel: Kernel, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    kernel.tick();
    expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
    sim.step();
  }
}

// The simulator's stores hold energy only, so a lab is dressed by hand:
// what it holds, and the three calls the bot makes on it.
type FakeLab = SimStructure & { mineralType?: string; ran: number; boosted: string[]; runReaction: (a: FakeLab, b: FakeLab) => number; boostCreep: (c: { name: string }) => number };
function dress(lab: SimStructure, mineral?: string, amount = 0, energy = 0): FakeLab {
  const fake = lab as FakeLab;
  fake.mineralType = mineral;
  fake.store = { energy, getFreeCapacity: () => 0, getUsedCapacity: () => amount } as unknown as SimStructure["store"];
  if (mineral) (fake.store as unknown as Record<string, number>)[mineral] = amount;
  fake.ran = 0;
  fake.boosted = [];
  fake.runReaction = () => {
    fake.ran++;
    return 0;
  };
  fake.boostCreep = (c) => {
    fake.boosted.push(c.name);
    return 0;
  };
  return fake;
}

function colonyAtSix(minerals = true): { sim: Sim; kernel: Kernel; storage: SimStructure } {
  const sim = new Sim("W24S27");
  sim.addStructure("spawn", 20, 32, 300);
  sim.addSource(12, 38);
  sim.addSource(28, 38);
  const kernel = newKernel();
  run(sim, kernel, 3000);
  const hub = Memory.colonies!.W24S27.hub!;
  sim.controller.level = 6;
  const storage = sim.addStructure("storage", hub.sx, hub.sy, 60000);
  // Labs are built once the room holds something for them to work on.
  if (minerals) (storage.store as unknown as Record<string, number>).H = Tuning.LAB_START_MINERALS;
  run(sim, kernel, 60);
  return { sim, kernel, storage };
}

describe("labs", () => {
  it("waits with labs until the room holds minerals, and takes untouched lab sites back", () => {
    // Seen live: four rooms at level 6 placed three labs each, 600,000
    // energy in all, with no mineral anywhere to put in them.
    const { sim, kernel, storage } = colonyAtSix(false);
    expect(Memory.colonies!.W24S27.labs).toBeDefined();
    expect(sim.sites.filter((s) => s.structureType === "lab")).toEqual([]);
    expect(Explain.explain(kernel, "Build W24S27")).toContain("Labs wait");
    // A site left from before the rule is taken back.
    const block = Memory.colonies!.W24S27.labs!;
    sim.sites.push(new SimSite(sim, new SimPos(block.x + LabPlan.STAMP[0].x, block.y + LabPlan.STAMP[0].y, "W24S27"), "lab"));
    run(sim, kernel, 40);
    expect(sim.sites.filter((s) => s.structureType === "lab").map((s) => s.progress)).toEqual([]);
    (storage.store as unknown as Record<string, number>).H = Tuning.LAB_START_MINERALS;
    run(sim, kernel, 30);
    expect(sim.sites.filter((s) => s.structureType === "lab").length).toBeGreaterThan(0);
  });

  it("sets a block aside near storage, builds three labs there at level 6, and keeps other buildings off it", () => {
    const { sim, kernel } = colonyAtSix();
    const block = Memory.colonies!.W24S27.labs!;
    expect(block).toBeDefined();
    const sites = sim.sites.filter((s) => s.structureType === "lab");
    expect(sites.length).toBeGreaterThan(0);
    // Stand them up as they are placed, until the level's three are there.
    for (let i = 0; i < 6 && sim.structures.filter((s) => s.structureType === "lab").length < 3; i++) {
      for (const site of sim.sites.filter((s) => s.structureType === "lab")) sim.addStructure("lab", site.pos.x, site.pos.y, 0);
      sim.sites = sim.sites.filter((s) => s.structureType !== "lab");
      run(sim, kernel, 30);
    }
    const labs = sim.structures.filter((s) => s.structureType === "lab");
    expect(labs.map((l) => `${l.pos.x - block.x},${l.pos.y - block.y}`).sort()).toEqual(LabPlan.STAMP.slice(0, 3).map((p) => `${p.x},${p.y}`).sort());
    expect(sim.sites.filter((s) => s.structureType === "lab").length).toBe(0);
    run(sim, kernel, 55);
    // Nothing else stands on the block, lane included.
    const tiles = new Set(LabPlan.tiles(block).map((t) => `${t.x},${t.y}`));
    const others = [...sim.structures, ...sim.sites].filter((s) => s.structureType !== "lab" && s.pos.roomName === "W24S27" && tiles.has(`${s.pos.x},${s.pos.y}`));
    expect(others.map((s) => `${s.structureType} ${s.pos.x},${s.pos.y}`)).toEqual([]);
    expect(Explain.explain(kernel, "Labs W24S27")).toContain("3 labs");
  }, 240000);

  it("makes a compound from the minerals in storage, and boosts a creep through the siege code's door", () => {
    const { sim, kernel, storage } = colonyAtSix();
    const block = Memory.colonies!.W24S27.labs!;
    sim.sites = sim.sites.filter((s) => s.structureType !== "lab");
    const [a, b, out] = LabPlan.STAMP.slice(0, 3).map((p) => sim.addStructure("lab", block.x + p.x, block.y + p.y, 0));
    const stock = storage.store as unknown as Record<string, number>;
    stock.Z = 5000;
    stock.H = 5000;
    (globalThis as unknown as { REACTIONS: unknown }).REACTIONS = { Z: { H: "ZH" }, H: { Z: "ZH" } };
    try {
      run(sim, kernel, 55);
      const r = Memory.colonies!.W24S27.labs!.r!;
      expect(r[2]).toBe("ZH");
      expect(Explain.explain(kernel, "Trade W24S27")).toContain("to make ZH");
      // The keeper has loaded the feeders: the output lab reacts.
      dress(a, r[0], 500);
      dress(b, r[1], 500);
      const output = dress(out);
      run(sim, kernel, 2);
      expect(output.ran).toBeGreaterThan(0);
      expect(Explain.explain(kernel, "Labs W24S27")).toContain("Making ZH");

      // A boost, asked for the way the siege code asks.
      expect(SiegeBoosts.service.ready("W24S27")).toBe(true);
      const creep = Object.values(Game.creeps).find((c) => c.room.name === "W24S27" && !c.spawning)!;
      const ask = (): string => SiegeBoosts.service.boost(creep, { XZH2O: 300 });
      // None in the room: refused at once, and nothing is held back.
      expect(ask()).toBe("failed");
      expect(Memory.colonies!.W24S27.boosts).toBeUndefined();
      stock.XZH2O = 1000;
      expect(ask()).toBe("working");
      expect(Memory.colonies!.W24S27.boosts![creep.name].need).toEqual({ XZH2O: 300 });
      // The output lab is set aside, and the keeper is told what to bring.
      run(sim, kernel, 1);
      expect(Explain.explain(kernel, "Trade W24S27")).toContain("XZH2O");
      // The keeper has stocked it: the creep walks there and is boosted.
      const ready = dress(out, "XZH2O", 300, 2000);
      let answer = ask();
      for (let i = 0; i < 60 && answer === "working"; i++) {
        sim.step();
        answer = ask();
      }
      expect(answer).toBe("done");
      expect(ready.boosted).toEqual([creep.name]);
      expect(Memory.colonies!.W24S27.boosts).toBeUndefined();

      // A request that cannot be met in time is given up.
      dress(out);
      expect(ask()).toBe("working");
      Memory.colonies!.W24S27.boosts![creep.name].at = Game.time - Tuning.LAB_BOOST_HOLD_TICKS - 1;
      expect(ask()).toBe("failed");
      expect(Memory.colonies!.W24S27.boosts).toBeUndefined();
      expect(LabBoosts.unboost(creep)).toBe("done"); // nothing to take off

      // A squad's whole need, told ahead: the labs are loaded before
      // any creep asks, and what each creep takes comes off the hold.
      const service = SiegeBoosts.service;
      expect(service.prepare!("W24S27", { XZH2O: 5000 }, Game.time + 500)).toBe(false); // the room holds 1,000
      expect(Memory.colonies!.W24S27.prep).toBeUndefined();
      expect(service.prepare!("W24S27", { XZH2O: 600 }, Game.time + 500)).toBe(true);
      expect(Memory.colonies!.W24S27.prep!.need).toEqual({ XZH2O: 600 });
      expect(service.prepared!("W24S27")).toBe(false);
      run(sim, kernel, 1);
      expect(Explain.explain(kernel, "Trade W24S27")).toContain("XZH2O");
      const loaded = dress(out, "XZH2O", 600, 2000);
      expect(service.prepared!("W24S27")).toBe(true);
      answer = ask();
      for (let i = 0; i < 60 && answer === "working"; i++) {
        sim.step();
        answer = ask();
      }
      expect(answer).toBe("done");
      expect(loaded.boosted).toEqual([creep.name]);
      expect(Memory.colonies!.W24S27.prep!.need).toEqual({ XZH2O: 300 });
      // Never asked for in the end: let go when the hold lapses.
      Memory.colonies!.W24S27.prep!.until = Game.time - 1;
      run(sim, kernel, 1);
      expect(Memory.colonies!.W24S27.prep).toBeUndefined();
      expect(service.prepare!("W24S27", { XZH2O: 300 }, Game.time + 500)).toBe(true);
      service.release!("W24S27");
      expect(Memory.colonies!.W24S27.prep).toBeUndefined();
    } finally {
      delete (globalThis as unknown as { REACTIONS?: unknown }).REACTIONS;
    }
  }, 240000);
});

describe("a boosted upgrader", () => {
  it("goes past the labs when new and the room holds the compound, then upgrades as usual", () => {
    const { sim, kernel, storage } = colonyAtSix();
    const block = Memory.colonies!.W24S27.labs!;
    const labs = LabPlan.STAMP.slice(0, 3).map((p) => dress(sim.addStructure("lab", block.x + p.x, block.y + p.y, 0)));
    (storage.store as unknown as Record<string, number>).GH = 2000;
    // Wait for a new standard upgrader to be made.
    let fresh: string | undefined;
    for (let i = 0; i < 1600 && !fresh; i++) {
      run(sim, kernel, 1);
      storage.store!.energy = 60000;
      fresh = Object.keys(Memory.colonies!.W24S27.boosts ?? {}).find((name) => name.startsWith("upgrader"));
    }
    expect(fresh, "no upgrader asked for a boost").toBeDefined();
    const works = sim.creeps.find((c) => c.name === fresh)!.body.filter((p) => p.type === "work").length;
    expect(Memory.colonies!.W24S27.boosts![fresh!].need).toEqual({ GH: works * 30 });
    expect(Explain.explain(kernel, "Upgrade W24S27")).toContain("at the labs now: 1");
    // The keeper would stock a lab; do it by hand, and the creep is boosted.
    for (let i = 0; i < 250 && labs.every((l) => l.boosted.length === 0); i++) {
      const view = LabDesk.look(RoomView.of(sim.room as unknown as Room), Memory.colonies!.W24S27);
      const id = Object.keys(view?.boosts ?? {})[0];
      const lab = labs.find((l) => l.id === id);
      if (lab) dress(lab, "GH", 2000, 2000).boosted = lab.boosted;
      run(sim, kernel, 1);
      storage.store!.energy = 60000;
    }
    expect(labs.flatMap((l) => l.boosted)).toEqual([fresh]);
    run(sim, kernel, 3);
    expect(Memory.colonies!.W24S27.boosts?.[fresh!]).toBeUndefined();
    expect(sim.creeps.find((c) => c.name === fresh)!.memory.boosted).toBe(true);
    // It is not sent a second time.
    run(sim, kernel, 20);
    expect(labs.flatMap((l) => l.boosted)).toEqual([fresh]);
  }, 60000);
});
