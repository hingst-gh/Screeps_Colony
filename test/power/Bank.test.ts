import { beforeEach, describe, expect, it, vi } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { BankProcess } from "../../src/processes/colony/BankProcess";
import { DepositProcess } from "../../src/processes/colony/DepositProcess";
import { ObserverProcess } from "../../src/processes/colony/ObserverProcess";
import { PowerProcess } from "../../src/processes/colony/PowerProcess";
import { SpawnChoice } from "../../src/colony/SpawnChoice";
import { Thing, Pos, World } from "./world";

const HIGHWAY = "W30S22";

function note(world: World, bank: Thing, extra: object = {}): void {
  Memory.intel = { [HIGHWAY]: { at: world.time, sources: [], lairs: 0, core: false, others: [], pb: { x: bank.pos.x, y: bank.pos.y, p: bank.power, until: world.time + bank.ticksToDecay, h: bank.hits, s: 8, ...extra } } };
}

function setup(level = 8): { world: World; process: BankProcess } {
  const world = new World("W29S22", level);
  vi.spyOn(DepositProcess, "highways").mockReturnValue(new Map([[HIGHWAY, 1]]));
  const process = new BankProcess(world.record("bank", "Bank W29S22"), world.kernel);
  return { world, process };
}

function run(world: World, process: BankProcess, ticks: number, each?: () => void): void {
  for (let i = 0; i < ticks; i++) {
    process.run();
    each?.();
    world.step();
  }
}

beforeEach(() => vi.restoreAllMocks());

describe("breaking a power bank", () => {
  it("breaks a full bank next door and brings all its power home, then removes the crew", () => {
    const { world, process } = setup();
    const bank = world.addBank(HIGHWAY, 20, 20, 5000);
    note(world, bank);
    let lowest = Infinity;
    let early = 0; // power on the ground with no carrier in the room
    let most = 0;
    run(world, process, 4500, () => {
      for (const c of world.creeps) if (c.memory.role === "bankAttacker") lowest = Math.min(lowest, c.hits / c.hitsMax);
      most = Math.max(most, world.creeps.filter((c) => c.memory.role === "bankAttacker").length);
      const loose = world.ruins.length + world.piles.filter((p) => p.amount > 0).length;
      if (loose > 0 && !world.creeps.some((c) => c.memory.role === "bankHauler" && c.pos.roomName === HIGHWAY) && world.storage.store.getUsedCapacity("power") === 0) early++;
    });
    expect(world.things.some((t) => t.structureType === "powerBank")).toBe(false);
    expect(world.storage.store.getUsedCapacity("power")).toBe(5000);
    expect(early).toBe(0);
    // The attacker never fell under half its hits, and the crew is gone.
    expect(lowest).toBeGreaterThan(0.5);
    expect(most).toBeLessThanOrEqual(2);
    expect(world.creeps.length).toBe(0);
    expect(Memory.colonies!.W29S22.bank!.phase).toBe("over");
    expect(Object.keys(Memory.colonies!.W29S22.spawn).filter((k) => k.startsWith("bank"))).toEqual([]);
    expect(process.explain().join("\n")).toContain("brought home so far: 5000");
    // What it cost: under the limit for each power.
    expect((500000 - world.storage.store.getUsedCapacity("energy")) / 5000).toBeLessThan(Tuning.POWER_BANK_MAX_ENERGY_PER_POWER);
  });

  it("does nothing below level 8, or while storage is short of energy, and says why", () => {
    const young = setup(7);
    note(young.world, young.world.addBank(HIGHWAY, 20, 20, 5000));
    run(young.world, young.process, 3);
    expect(Memory.colonies!.W29S22.bank).toBeUndefined();
    expect(young.process.explain()[0]).toContain("level 8");

    const poor = setup();
    poor.world.storage.store.add("energy", -400000);
    note(poor.world, poor.world.addBank(HIGHWAY, 20, 20, 5000));
    run(poor.world, poor.process, 3);
    expect(Memory.colonies!.W29S22.bank).toBeUndefined();
    expect(poor.process.explain()[0]).toContain("energy");
    expect(Object.keys(Memory.colonies!.W29S22.spawn)).toEqual([]);
  });

  it("leaves a bank a league partner is working, and one that is too small", () => {
    const { world, process } = setup();
    const bank = world.addBank(HIGHWAY, 20, 20, 5000);
    note(world, bank, { by: "Psyche" });
    Memory.players = { Psyche: { league: true } } as unknown as Memory["players"];
    run(world, process, 3);
    expect(Memory.colonies!.W29S22.bank).toBeUndefined();
    expect(process.explain().join("\n")).toContain("league partner");
    note(world, bank, { p: 700 });
    run(world, process, 25);
    expect(Memory.colonies!.W29S22.bank).toBeUndefined();
    expect(process.explain().join("\n")).toContain("energy each");
  });

  it("gives the bank up when another crew is at it before ours arrives", () => {
    const { world, process } = setup();
    const bank = world.addBank(HIGHWAY, 20, 20, 5000);
    note(world, bank);
    run(world, process, 200);
    expect(Memory.colonies!.W29S22.bank!.phase).toBe("break");
    // A stranger's attacker stands at the bank; a scout of ours sees it.
    world.addCreep("theirs", ["attack", "move"], 21, 20, HIGHWAY, {}, "Stranger");
    world.addCreep("scout", ["move"], 5, 5, HIGHWAY, { colony: "W29S22", role: "scout" });
    run(world, process, 12);
    expect(Memory.colonies!.W29S22.bank!.phase).toBe("over");
    expect(Memory.colonies!.W29S22.bank!.why).toContain("Stranger");
    expect(world.creeps.filter((c) => c.memory.role?.startsWith("bank")).length).toBe(0);
  });

  it("has the observer look again before a crew is sent on an old note, and keeps the highway rooms looked at", () => {
    const { world, process } = setup();
    const asked: string[] = [];
    vi.spyOn(ObserverProcess, "ask").mockImplementation((room: string) => {
      asked.push(room);
      return true;
    });
    const bank = world.addBank(HIGHWAY, 20, 20, 5000);
    note(world, bank);
    Memory.intel![HIGHWAY].at = world.time - 1000;
    run(world, process, 5);
    expect(asked).toContain(HIGHWAY);
    expect(Memory.colonies!.W29S22.bank).toBeUndefined();
    expect(process.explain().join("\n")).toContain("the observer looks again");
    // The look comes back: now the crew is sent.
    note(world, bank);
    run(world, process, 5);
    expect(Memory.colonies!.W29S22.bank!.room).toBe(HIGHWAY);
  });

  it("is made by the spawn only at full size, and waits for the energy", () => {
    const wish = (kind: "bankHealer" | "bankAttacker"): SpawnRequest => ({ key: kind, role: kind, kind, want: 1, priority: Tuning.SPAWN_PRIORITY_BANK, fullOnly: true, by: "Bank", reason: "test", tick: 1000 });
    const waiting = SpawnChoice.pick([wish("bankHealer")], {}, 5000, 12900, 500);
    expect(waiting.action).toBe("wait");
    const made = SpawnChoice.pick([wish("bankHealer"), wish("bankAttacker")], { bankHealer: 1 }, 12900, 12900, 0);
    expect(made.action).toBe("spawn");
    if (made.action === "spawn") expect(made.body.filter((p) => p === "attack").length).toBe(20);
  });

  it("leaves a bank to another of our rooms that is nearer and able", () => {
    const { world, process } = setup();
    vi.spyOn(DepositProcess, "highways").mockImplementation((home: string) => new Map([[HIGHWAY, home === "W29S22" ? 2 : 1]]));
    note(world, world.addBank(HIGHWAY, 20, 20, 5000));
    Memory.colonies = { W31S22: { stage: 8, stageSince: 0, spawn: {}, threat: 0 } };
    (Game.rooms as unknown as Record<string, unknown>).W31S22 = { name: "W31S22", controller: { my: true, level: 8 }, find: () => [] };
    process.run();
    expect(Memory.colonies!.W29S22.bank).toBeUndefined();
    expect(process.explain().join("\n")).toContain("which is nearer");
    // A young neighbour cannot work it: then it is ours.
    (Game.rooms as unknown as Record<string, { controller: { level: number } }>).W31S22.controller.level = 6;
    Game.time += 25;
    process.run();
    expect(Memory.colonies!.W29S22.bank!.room).toBe(HIGHWAY);
  });

  it("counts other players' strong rooms near the bank, and names an enemy's room", () => {
    setup();
    const owned = (owner: string, lvl: number): RoomIntelMemory => ({ at: 1000, sources: [], lairs: 0, core: false, others: [], owner, lvl });
    Memory.intel = { W31S21: owned("Stranger", 8), W32S22: owned("Small", 4), W35S22: owned("Far", 8), W30S24: owned("Psyche", 8) };
    expect(BankProcess.neighbours(HIGHWAY)).toEqual({ rivals: 2 });
    Memory.players = { Raider: { weight: 5, at: Game.time, acts: [] } } as unknown as Memory["players"];
    Memory.intel.W33S22 = owned("Raider", 5);
    expect(BankProcess.neighbours(HIGHWAY)).toEqual({ rivals: 2, enemy: "Raider" });
  });

  it("ends the job when the bank decays unbroken", () => {
    const { world, process } = setup();
    const bank = world.addBank(HIGHWAY, 20, 20, 5000, 2600);
    note(world, bank);
    run(world, process, 2);
    expect(Memory.colonies!.W29S22.bank).toBeDefined();
    world.things = world.things.filter((t) => t !== bank); // it vanishes early
    run(world, process, 1200);
    expect(Memory.colonies!.W29S22.bank!.phase).toBe("over");
    expect(world.creeps.filter((c) => c.memory.role?.startsWith("bank")).length).toBe(0);
  });
});

describe("the power spawn", () => {
  function power(world: World): PowerProcess {
    return new PowerProcess(world.record("power", "Power W29S22"), world.kernel);
  }
  it("sleeps when the room has none", () => {
    const world = new World();
    const process = power(world);
    process.run();
    expect(process.status()).toContain("no power spawn");
    expect(world.processed).toBe(0);
  });
  it("processes one power a tick while it is loaded and storage is rich", () => {
    const world = new World();
    new Thing(world, "powerSpawn", new Pos(26, 26, "W29S22"), 5100, { power: 10, energy: 400 });
    const process = power(world);
    for (let i = 0; i < 20; i++) {
      process.run();
      world.step(false);
    }
    expect(world.processed).toBe(8); // 400 energy pays for 8
    expect(process.explain()[0]).toContain("so far: 8");
    expect(process.status()).toContain("under 50 energy");
  });
  it("stands still while storage is under its floor or the room is under attack", () => {
    const world = new World();
    new Thing(world, "powerSpawn", new Pos(26, 26, "W29S22"), 5100, { power: 10, energy: 400 });
    world.storage.store.add("energy", -(500000 - Tuning.POWER_PROCESS_MIN_ENERGY + 1));
    const process = power(world);
    process.run();
    expect(world.processed).toBe(0);
    expect(process.status()).toContain("storage holds under");
    world.storage.store.add("energy", 100000);
    Memory.colonies!.W29S22.threat = 2;
    process.run();
    expect(world.processed).toBe(0);
    expect(process.status()).toContain("under attack");
    expect(PowerProcess.refusal({ spawn: true, power: 10, energy: 400, stored: 500000, threat: 0, bucket: 500 })).toContain("bucket");
  });
});
