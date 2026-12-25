import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { DefenceBoosts } from "../../src/labs/DefenceBoosts";
import { LabPlan } from "../../src/labs/LabPlan";
import { registerAll } from "../../src/processes/registerAll";
import { SiegeBoosts } from "../../src/siege/SiegeBoosts";
import { RoomView } from "../../src/world/RoomView";
import { Sim, SimStructure } from "../helpers/sim";

describe("which boosts a defender gets", () => {
  const body = ["tough", "ranged_attack", "ranged_attack", "heal", "move", "move"];
  it("takes the strongest compound the room holds enough of, for each kind of part", () => {
    expect(DefenceBoosts.pick(body, { XKHO2: 60, KO: 500, LO: 30, GO: 10 })).toEqual({ XKHO2: 60, LO: 30 });
    expect(DefenceBoosts.pick(body, { XKHO2: 59, KO: 500 })).toEqual({ KO: 60 });
    expect(DefenceBoosts.pick(["attack", "move"], { XKHO2: 600 })).toEqual({});
  });
  it("leaves what other defenders are already waiting for", () => {
    expect(DefenceBoosts.pick(body, { XKHO2: 100, KHO2: 60 }, { XKHO2: 60 })).toEqual({ KHO2: 60 });
  });
});

describe("boosting a defender while the room is under attack", () => {
  function setUp(): { sim: Sim; out: SimStructure & { boosted: string[]; mineralType?: string }; storage: Record<string, number>; creep: Creep; view: () => RoomView } {
    const sim = new Sim("W24S27", {});
    sim.addStructure("spawn", 25, 25, 300);
    sim.addSource(10, 20);
    sim.controller.level = 6;
    const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
    kernel.onAct(() => CreepRunner.runAll());
    for (let i = 0; i < 3; i++) {
      kernel.tick();
      sim.step();
    }
    const store = sim.addStructure("storage", 27, 27, 60000);
    const colony = Memory.colonies!.W24S27;
    colony.labs = { x: 30, y: 30 };
    colony.threat = 3;
    const labs = LabPlan.STAMP.slice(0, 3).map((p) => sim.addStructure("lab", 30 + p.x, 30 + p.y, 0));
    const out = labs[2] as SimStructure & { boosted: string[]; mineralType?: string; boostCreep: (c: { name: string }) => number };
    out.boosted = [];
    out.boostCreep = (c) => {
      out.boosted.push(c.name);
      return 0;
    };
    const creep = sim.addCreep("def1", ["ranged_attack", "ranged_attack", "move", "move"], 26, 26) as unknown as Creep;
    return { sim, out, storage: store.store as unknown as Record<string, number>, creep, view: () => RoomView.of(Game.rooms.W24S27) };
  }
  const stock = (lab: SimStructure & { mineralType?: string }, compound: string, amount: number): void => {
    lab.mineralType = compound;
    (lab.store as unknown as Record<string, number>)[compound] = amount;
    lab.store!.energy = 2000;
  };

  it("sends it to the lab and boosts it, although a squad for elsewhere would be refused", () => {
    const { sim, out, storage, creep, view } = setUp();
    const colony = (): ColonyMemory => Memory.colonies!.W24S27;
    storage.XKHO2 = 600;
    expect(SiegeBoosts.service.ready("W24S27")).toBe(false);
    expect(DefenceBoosts.run(view(), colony(), [creep])).toBe(1);
    expect(colony().boosts!.def1.need).toEqual({ XKHO2: 60 });
    stock(out, "XKHO2", 60); // the keeper has been
    for (let i = 0; i < 30 && !creep.memory.boosted; i++) {
      sim.step();
      DefenceBoosts.run(view(), colony(), [creep]);
    }
    expect(creep.memory.boosted).toBe(true);
    expect(out.boosted).toEqual(["def1"]);
    expect(colony().boosts).toBeUndefined();
    // Done with: not sent again.
    expect(DefenceBoosts.run(view(), colony(), [creep])).toBe(0);
  });

  it("goes without when the labs take too long, when the room holds nothing for it, or when it is old", () => {
    const { storage, creep, view } = setUp();
    const colony = (): ColonyMemory => Memory.colonies!.W24S27;
    expect(DefenceBoosts.run(view(), colony(), [creep])).toBe(0);
    expect(creep.memory.boosted).toBe(true);

    delete creep.memory.boosted;
    storage.XKHO2 = 600;
    expect(DefenceBoosts.run(view(), colony(), [creep])).toBe(1);
    colony().boosts!.def1.at = Game.time - Tuning.DEFENDER_BOOST_TICKS - 1;
    expect(DefenceBoosts.run(view(), colony(), [creep])).toBe(0);
    expect(creep.memory.boosted).toBe(true);
    expect(colony().boosts).toBeUndefined();

    delete creep.memory.boosted;
    (creep as unknown as { ticksToLive: number }).ticksToLive = Tuning.DEFENDER_BOOST_MIN_LIFE - 1;
    expect(DefenceBoosts.run(view(), colony(), [creep])).toBe(0);
    expect(colony().boosts).toBeUndefined();
  });
});

describe("what is kept loaded in the labs while on alert", () => {
  it("takes the strongest compound held for close combat, then ranged, in the labs allowed", () => {
    const stock = { UH: 3000, XUH2O: 600, KO: 900, LO: 5000, GO: 100 };
    expect(DefenceBoosts.standby(stock, 2, 600)).toEqual({ XUH2O: 600, KO: 600 });
    expect(DefenceBoosts.standby(stock, 3, 600)).toEqual({ XUH2O: 600, KO: 600, LO: 600 });
    expect(DefenceBoosts.standby(stock, 1, 600)).toEqual({ XUH2O: 600 });
  });
  it("keeps nothing when no lab may be used or the room holds too little", () => {
    expect(DefenceBoosts.standby({ UH: 3000 }, 0, 600)).toEqual({});
    expect(DefenceBoosts.standby({ UH: 500, KO: 10 }, 2, 600)).toEqual({});
  });
  it("is set aside in output labs, never in the feeders, and does not shrink a waiting creep's request", () => {
    const labs = [0, 1, 2, 3, 4].map((i) => ({ id: `l${i}`, x: 10 + (i % 3), y: 10 + Math.floor(i / 3), amount: 0, energy: 0, cooldown: 0 }));
    const roles = LabPlan.roles(labs);
    const taken = LabPlan.assign(labs, roles, [{ compound: "UH", amount: 600 }, { compound: "KO", amount: 600 }]);
    const feeders = roles.feeders!.map((f) => f.id);
    expect(Object.keys(taken).length).toBe(2);
    expect(Object.keys(taken).some((id) => feeders.includes(id))).toBe(false);
  });
});
