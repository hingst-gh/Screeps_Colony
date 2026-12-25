import { describe, expect, it } from "vitest";
import { Conduct } from "../../src/conduct/Conduct";
import { Tuning } from "../../src/config/Tuning";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { ObserverProcess } from "../../src/processes/colony/ObserverProcess";
import { ScoutProcess } from "../../src/processes/colony/ScoutProcess";
import { registerAll } from "../../src/processes/registerAll";
import { SafeRoute } from "../../src/world/SafeRoute";
import { WorldPos } from "../../src/world/WorldPos";
import { Sim } from "../helpers/sim";

function newKernel(): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  return kernel;
}
function run(sim: Sim, kernel: Kernel, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks; i++) {
    kernel.tick();
    expect(kernel.lastTick.crashed, `a process crashed on tick ${sim.time}:\n${sim.logs.filter((l) => l.includes("ERROR")).join("\n")}`).toBe(0);
    each?.();
    sim.step();
  }
}

// A room with two sources of its own, and a row of rooms to its right:
// a free one, one Bob owns, and one behind Bob's.
function row(): Sim {
  const sim = new Sim("W24S27");
  sim.addStructure("spawn", 30, 25, 300);
  sim.addSource(20, 20);
  sim.addSource(35, 35);
  sim.addRoom("W23S27");
  sim.addSource(10, 25, "W23S27");
  sim.addRoom("W22S27", { owner: "Bob" });
  sim.addStructure("tower", 20, 20, 0, "W22S27");
  sim.addRoom("W21S27");
  sim.addSource(40, 40, "W21S27");
  return sim;
}

describe("the wide sweep", () => {
  it("waits for controller level 2, then walks the rooms within reach and notes who owns what", () => {
    const sim = row();
    const kernel = newKernel();
    run(sim, kernel, 50);
    expect(Object.keys(Memory.colonies!.W24S27.spawn)).not.toContain("sweep");

    sim.controller.level = 2;
    let most = 0;
    run(sim, kernel, 900, () => {
      most = Math.max(most, sim.creeps.filter((c) => c.my && c.memory.role === "scout").length);
    });
    // One scout does it all.
    expect(most).toBe(1);
    const intel = Memory.intel!;
    expect(intel.W23S27.sources.length).toBe(1);
    // Another player's room is not off limits: it is looked at, and what
    // stands there is on record.
    expect(intel.W22S27.owner).toBe("Bob");
    expect(intel.W22S27.lvl).toBe(3);
    expect(intel.W22S27.tw).toBe(1);
    expect(Memory.intelLog!.some((c) => c.r === "W22S27" && c.w.includes("Bob owns it"))).toBe(true);
    const told = Explain.explain(kernel, "Intel");
    expect(told).toContain("Bob: owns W22S27 (level 3, 1 towers)");
    expect(Explain.explain(kernel, "Scout W24S27")).toContain("wide sweep");
    // The room behind Bob's can only be reached through it. A creep of
    // one MOVE part goes anyway: no room is closed to a look.
    expect(intel.W21S27.sources.length).toBe(1);
    // With nothing left to see it does not stay standing in Bob's room.
    expect(sim.creeps.filter((c) => c.my && c.memory.role === "scout").every((c) => c.pos.roomName !== "W22S27")).toBe(true);
  });

  it("goes far round a stranger's room, a little round a friend's, and never over a zone wall", () => {
    const sim = row();
    newKernel();
    const note = (extra: Partial<RoomIntelMemory>): RoomIntelMemory => ({ at: sim.time, sources: [], lairs: 0, core: false, others: [], ...extra });
    Memory.intel = { A: note({}), B: note({ owner: "Bob" }), C: note({ owner: "Ann" }), D: note({ lairs: 4 }), E: note({ danger: sim.time + 100 }) };
    Conduct.league("Ann");
    expect(SafeRoute.scoutCost("W24S27", "unknown")).toBe(1);
    expect(SafeRoute.scoutCost("W24S27", "A")).toBe(1);
    expect(SafeRoute.scoutCost("W24S27", "B")).toBe(8);
    expect(SafeRoute.scoutCost("W24S27", "C")).toBe(2);
    expect(SafeRoute.scoutCost("W24S27", "D")).toBe(8);
    expect(SafeRoute.scoutCost("W24S27", "E")).toBe(12);
    // Other creeps still keep out of rooms a player owns.
    expect(SafeRoute.passable("W24S27", "C")).toBe(false);
    (Game.map as unknown as { getRoomStatus: (n: string) => { status: string } }).getRoomStatus = (n) => ({ status: n === "A" ? "respawn" : "normal" });
    expect(SafeRoute.scoutCost("W24S27", "A")).toBe(Infinity);
  });

  it("lists every room within reach, whoever owns it", () => {
    row();
    newKernel();
    expect(ScoutProcess.sweepRooms("W24S27")).toEqual(["W21S27", "W22S27", "W23S27"]);
  });

  it("looks at a risky room seldom and a friend's room often, and leaves none out", () => {
    const sim = row();
    newKernel();
    const note = (extra: Partial<RoomIntelMemory>): RoomIntelMemory => ({ at: 0, sources: [], lairs: 0, core: false, others: [], ...extra });
    const sweep = Tuning.SWEEP_REFRESH_TICKS;
    expect(ScoutProcess.patience("W1N1", undefined, false, [])).toBe(sweep);
    expect(ScoutProcess.patience("W1N1", note({}), true, [])).toBe(Tuning.SCOUT_REFRESH_TICKS);
    // A stranger's room, or one where a player's armed creeps were met.
    expect(ScoutProcess.patience("W1N1", note({ owner: "Bob" }), true, [])).toBe(Tuning.SCOUT_OWNED_ROOM_FACTOR * Tuning.SCOUT_REFRESH_TICKS);
    expect(ScoutProcess.patience("W1N1", note({ danger: sim.time + 500 }), false, [])).toBe(Math.max(sweep, Tuning.SCOUT_OWNED_ROOM_FACTOR * Tuning.SCOUT_REFRESH_TICKS));
    Conduct.league("Ann");
    expect(ScoutProcess.patience("W1N1", note({ owner: "Ann" }), true, [])).toBe(Tuning.SCOUT_ALLY_ROOM_FACTOR * Tuning.SCOUT_REFRESH_TICKS);
  });
});

describe("the observer", () => {
  it("is placed at level 8 and then looks at rooms no scout could reach", () => {
    const sim = new Sim("W24S27");
    sim.addStructure("spawn", 20, 32, 300);
    sim.addSource(12, 38);
    sim.addSource(28, 38);
    // Three rooms away with nothing between: no creep can walk there.
    sim.addRoom("W21S27", { owner: "Bob" });
    sim.addSource(10, 10, "W21S27");
    const kernel = newKernel();
    run(sim, kernel, 3000);
    const hub = Memory.colonies!.W24S27.hub!;
    sim.controller.level = 8;
    sim.addStructure("storage", hub.sx, hub.sy, 60000);
    run(sim, kernel, 150);
    const site = sim.sites.find((s) => s.structureType === "observer")!;
    expect(site).toBeDefined();
    expect(Explain.explain(kernel, "Observer W24S27")).toContain("no observer");

    sim.sites = sim.sites.filter((s) => s.structureType !== "observer");
    sim.addStructure("observer", site.pos.x, site.pos.y, 0);
    run(sim, kernel, 150);
    expect(Memory.intel!.W21S27.owner).toBe("Bob");
    expect(Memory.intel!.W21S27.sources.length).toBe(1);
    expect(ObserverProcess.covers("W21S27")).toBe(true);
    expect(ObserverProcess.covers("W10S27")).toBe(false);
    expect(Explain.explain(kernel, "Observer W24S27")).toContain("looks at one room every");
  });

  it("looks first at a room that was asked for, else at the one unseen longest", () => {
    const seen: Record<string, number> = { W23S27: 500, W25S27: 100 };
    const none = (): boolean => false;
    // Never seen beats seen long ago.
    const first = ObserverProcess.choose("W24S27", 1, [], (r) => seen[r], none)!;
    expect(seen[first]).toBeUndefined();
    const all = ObserverProcess.around("W24S27", 1);
    expect(all.length).toBe(8);
    for (const r of all) seen[r] ??= 900;
    expect(ObserverProcess.choose("W24S27", 1, [], (r) => seen[r], none)).toBe("W25S27");
    expect(ObserverProcess.choose("W24S27", 1, [], (r) => seen[r], (r) => r === "W25S27")).toBe("W23S27");
    expect(ObserverProcess.choose("W24S27", 1, ["W20S20"], (r) => seen[r], none)).toBe("W20S20");
    // Too far for any observer: the request is passed over.
    expect(ObserverProcess.choose("W24S27", 1, ["W1S1"], (r) => seen[r], none)).toBe("W25S27");
  });

  it("names rooms across the middle of the map", () => {
    expect(WorldPos.roomName(-1, 0)).toBe("W0S0");
    expect(WorldPos.roomName(0, -1)).toBe("E0N0");
    for (const name of ["W24S27", "E3S22", "W0N0", "E10N5"]) {
      const at = WorldPos.roomXY(name)!;
      expect(WorldPos.roomName(at.x, at.y)).toBe(name);
    }
    expect(WorldPos.roomsApart("W1S1", "E1S3")).toBe(3);
  });
});
