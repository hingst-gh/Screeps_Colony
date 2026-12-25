import { describe, expect, it } from "vitest";
import { OperatorFacts, OperatorPlan, POWER_RULES, PowerName, Pwr, UPGRADE_ORDER } from "../../src/power/OperatorPlan";
import { PowerConsole } from "../../src/power/PowerConsole";
import { PowerTuning } from "../../src/power/PowerTuning";
import { OperatorProcess } from "../../src/processes/empire/OperatorProcess";
import { Pos, Thing, World } from "./world";

const order = UPGRADE_ORDER.map(([power]) => power);

describe("the order an operator's levels are spent in", () => {
  it("is 25 steps the game allows, each power at most five times", () => {
    expect(order.length).toBe(25);
    expect(OperatorPlan.firstIllegal(order)).toBeUndefined();
  });
  it("is checked against the game's level rules: a power taken too early is caught", () => {
    expect(OperatorPlan.firstIllegal(["GENERATE_OPS", "GENERATE_OPS"])).toBe(1); // level 2 of a power needs a level 2 creep
    expect(OperatorPlan.firstIllegal(["REGEN_SOURCE"])).toBe(0); // needs a level 10 creep
    expect(POWER_RULES[Pwr.OPERATE_CONTROLLER].level[0]).toBe(20);
  });
  it("starts with ops, takes no power that attacks, and has the defence powers by level 7", () => {
    expect(order[0]).toBe("GENERATE_OPS");
    expect(order.some((p) => p.startsWith("DISRUPT"))).toBe(false);
    expect(order.slice(0, 7)).toEqual(expect.arrayContaining(["OPERATE_TOWER", "OPERATE_SPAWN", "FORTIFY", "OPERATE_EXTENSION"]));
  });
  it("gives each operator the next step it has not taken", () => {
    expect(OperatorPlan.nextPower({ name: "a", level: 0, powers: {} })!.power).toBe("GENERATE_OPS");
    expect(OperatorPlan.nextPower({ name: "a", level: 2, powers: { [Pwr.GENERATE_OPS]: 1, [Pwr.OPERATE_EXTENSION]: 1 } })!.power).toBe("GENERATE_OPS");
    // One the owner raised out of order still gets what it lacks, where allowed.
    expect(OperatorPlan.nextPower({ name: "a", level: 1, powers: { [Pwr.FORTIFY]: 1 } })!.power).toBe("GENERATE_OPS");
    expect(OperatorPlan.nextPower({ name: "a", level: 25, powers: {} })).toBeUndefined();
    // Walking the whole order from an empty creep ends at level 25.
    const op = { name: "a", level: 0, powers: {} as { [p: number]: number } };
    const taken: PowerName[] = [];
    for (let next = OperatorPlan.nextPower(op); next; next = OperatorPlan.nextPower(op)) {
      taken.push(next.power);
      op.powers[Pwr[next.power]] = (op.powers[Pwr[next.power]] ?? 0) + 1;
      op.level++;
    }
    expect(taken).toEqual(order);
  });
});

describe("what to do with an account power level", () => {
  const op = (name: string, level: number) => ({ name, level, powers: {} });
  it("spends nothing it does not have", () => {
    expect(OperatorPlan.advice(0, [], ["A"]).act).toBe("none");
    expect(OperatorPlan.advice(3, [op("Operator1", 2)], ["A"]).act).toBe("none"); // 1 to create + 2 levels
  });
  it("creates the first operator, then raises it before making a second", () => {
    expect(OperatorPlan.advice(1, [], ["A"])).toMatchObject({ act: "create", name: "Operator1", command: 'powerDo("create Operator1")' });
    expect(OperatorPlan.advice(5, [op("Operator1", 0)], ["A", "B"])).toMatchObject({ act: "upgrade", name: "Operator1", power: "GENERATE_OPS" });
    const grown = { name: "Operator1", level: PowerTuning.OPERATOR_SPREAD_LEVEL, powers: {} };
    expect(OperatorPlan.advice(20, [grown], ["A", "B"])).toMatchObject({ act: "create", name: "Operator2" });
    expect(OperatorPlan.advice(20, [grown], ["A"]).act).toBe("upgrade");
  });
});

const facts = (over: Partial<OperatorFacts> = {}): OperatorFacts => ({
  powers: { [Pwr.GENERATE_OPS]: { level: 1, cooldown: 10 }, [Pwr.OPERATE_EXTENSION]: { level: 1, cooldown: 0 }, [Pwr.OPERATE_TOWER]: { level: 1, cooldown: 0 }, [Pwr.OPERATE_SPAWN]: { level: 1, cooldown: 0 }, [Pwr.FORTIFY]: { level: 1, cooldown: 0 } },
  ops: 500,
  free: 100,
  threat: 0,
  sources: [{ id: "s1", ticks: 0 }],
  towers: [{ id: "t1", ticks: 0 }],
  spawns: [{ id: "sp1", ticks: 0, busy: true }],
  backlog: 0,
  fill: 1,
  storage: { id: "st", energy: 300000, share: 0.3, ticks: 0 },
  labs: [],
  ...over,
});

describe("which power an operator uses", () => {
  it("makes ops whenever it can hold them", () => {
    const f = facts();
    f.powers[Pwr.GENERATE_OPS].cooldown = 0;
    expect(OperatorPlan.choose(f)!.power).toBe(Pwr.GENERATE_OPS);
    expect(OperatorPlan.choose({ ...f, free: 0, fill: 1 })).toBeUndefined();
  });
  it("in peace fills the extensions when the spawn energy is low, and otherwise saves its ops", () => {
    expect(OperatorPlan.choose(facts())).toBeUndefined();
    expect(OperatorPlan.choose(facts({ fill: 0.2 }))).toMatchObject({ power: Pwr.OPERATE_EXTENSION, target: "st" });
    // Not into the reserve kept for an attack.
    expect(OperatorPlan.choose(facts({ fill: 0.2, ops: PowerTuning.OPS_DEFENCE_RESERVE + 1 }))).toBeUndefined();
    // A tower is not strengthened with nobody to shoot at.
    expect(OperatorPlan.choose(facts({ ops: 500 }))).toBeUndefined();
  });
  it("speeds the spawn in peace only with a queue, and never a power it does not have", () => {
    expect(OperatorPlan.choose(facts({ backlog: 5 }))).toMatchObject({ power: Pwr.OPERATE_SPAWN, target: "sp1" });
    expect(OperatorPlan.choose(facts({ backlog: 5, spawns: [{ id: "sp1", ticks: 500, busy: true }] }))).toBeUndefined();
    expect(OperatorPlan.choose(facts({ sources: [{ id: "s1", ticks: 0 }] }))).toBeUndefined(); // no REGEN_SOURCE yet
  });
  it("under attack spends on the rampart under fire, then towers, then the spawn, down to the last op", () => {
    const attack = facts({ threat: 2, ops: 30, rampart: { id: "r1", ticks: 0 } });
    expect(OperatorPlan.choose(attack)).toMatchObject({ power: Pwr.FORTIFY, target: "r1" });
    expect(OperatorPlan.choose({ ...attack, rampart: { id: "r1", ticks: 1 } })).toMatchObject({ power: Pwr.OPERATE_TOWER, target: "t1" });
    expect(OperatorPlan.choose({ ...attack, rampart: undefined, towers: [{ id: "t1", ticks: 90 }], ops: 100 })).toMatchObject({ power: Pwr.OPERATE_SPAWN });
    expect(OperatorPlan.choose({ ...attack, rampart: undefined, towers: [{ id: "t1", ticks: 90 }], ops: 5, fill: 0.1 })).toMatchObject({ power: Pwr.OPERATE_EXTENSION });
  });
  it("keeps the sources regenerating once it has that power, at no cost in ops", () => {
    const f = facts({ ops: 0 });
    f.powers[Pwr.REGEN_SOURCE] = { level: 1, cooldown: 0 };
    expect(OperatorPlan.choose(f)).toMatchObject({ power: Pwr.REGEN_SOURCE, target: "s1" });
    expect(OperatorPlan.choose({ ...f, sources: [{ id: "s1", ticks: 200 }] })).toBeUndefined();
  });
});

describe("the factory's level", () => {
  const withFactory = (factory: OperatorFacts["factory"]): OperatorFacts => {
    const f = facts({ factory });
    f.powers[Pwr.OPERATE_FACTORY] = { level: 1, cooldown: 0 };
    return f;
  };
  it("is never given without the owner's word, since a factory keeps it for good", () => {
    expect(OperatorPlan.choose(withFactory({ id: "f", ticks: 0, level: 0, wanted: true, allowed: false }))).toBeUndefined();
    expect(OperatorPlan.choose(withFactory({ id: "f", ticks: 0, level: 0, wanted: true, allowed: true }))).toMatchObject({ power: Pwr.OPERATE_FACTORY, target: "f" });
  });
  it("is kept running only while the room holds what a leveled good is made from, and only on a factory of the same level", () => {
    expect(OperatorPlan.choose(withFactory({ id: "f", ticks: 0, level: 1, wanted: true, allowed: false }))).toMatchObject({ power: Pwr.OPERATE_FACTORY });
    expect(OperatorPlan.choose(withFactory({ id: "f", ticks: 0, level: 1, wanted: false, allowed: true }))).toBeUndefined();
    expect(OperatorPlan.choose(withFactory({ id: "f", ticks: 500, level: 1, wanted: true, allowed: true }))).toBeUndefined();
    expect(OperatorPlan.choose(withFactory({ id: "f", ticks: 0, level: 2, wanted: true, allowed: true }))).toBeUndefined();
  });
  it("is in the order once and no more: a second level would leave the factory without an operator", () => {
    expect(order.filter((p) => p === "OPERATE_FACTORY").length).toBe(1);
  });
});

describe("the owner's power commands and the operator at work", () => {
  function setup(): { world: World; process: OperatorProcess; spawn: Thing } {
    const world = new World();
    const spawn = new Thing(world, "powerSpawn", new Pos(26, 26, "W29S22"), 5100, { power: 0, energy: 0 });
    new Thing(world, "tower", new Pos(22, 22, "W29S22"), 1000);
    world.publish();
    const process = new OperatorProcess(world.record("operators", "Operators"), world.kernel);
    return { world, process, spawn };
  }
  const run = (world: World, process: OperatorProcess, ticks: number): void => {
    for (let i = 0; i < ticks; i++) {
      process.run();
      world.step(false);
    }
  };

  it("spends no level on its own, says what it would do, and does it only when typed", () => {
    const { world, process } = setup();
    world.gpl.level = 3;
    world.publish();
    run(world, process, 5);
    expect(world.operators.length).toBe(0);
    const report = PowerConsole.report().join("\n");
    expect(report).toContain("Levels not yet spent: 3");
    expect(report).toContain('powerDo("create Operator1")');
    expect(report).toContain("24 hours");
    expect(PowerConsole.carry("please")).toContain("Type powerDo");
    expect(world.operators.length).toBe(0);
    expect(PowerConsole.carry("create Operator1")).toContain("Created the operator Operator1");
    world.publish();
    expect(PowerConsole.report().join("\n")).toContain('powerDo("upgrade Operator1 GENERATE_OPS")');
    expect(PowerConsole.carry("upgrade Operator1 REGEN_SOURCE")).toContain("needs a creep of level 10");
    expect(PowerConsole.carry("upgrade Nobody GENERATE_OPS")).toContain("no power creep called Nobody");
    expect(PowerConsole.carry("upgrade Operator1 GENERATE_OPS")).toContain("level 1");
    expect(PowerConsole.carry("upgrade Operator1 OPERATE_EXTENSION")).toContain("level 2");
    expect(PowerConsole.carry("upgrade Operator1 GENERATE_OPS")).toContain("Nothing done: no account power level is free");
    expect(world.operators[0].level).toBe(2);
  });

  it("keeps an operator out of the world until its room is opened, then spawns it, switches power on and makes ops", () => {
    const { world, process } = setup();
    world.gpl.level = 3;
    world.publish();
    PowerConsole.carry("create Operator1");
    world.publish();
    PowerConsole.carry("upgrade Operator1 GENERATE_OPS");
    PowerConsole.carry("upgrade Operator1 OPERATE_EXTENSION");
    const op = world.operators[0];
    run(world, process, 5);
    expect(op.ticksToLive).toBeUndefined();
    expect(world.controller.isPowerEnabled).toBe(false);
    expect(process.explain().join("\n")).toContain('powerRoom("W29S22")');
    expect(PowerConsole.open("W1N1")).toContain("a room of ours");
    expect(PowerConsole.open("W29S22")).toContain("cannot be switched off");
    run(world, process, 400);
    expect(op.ticksToLive).toBeDefined();
    expect(world.controller.isPowerEnabled).toBe(true);
    expect(op.store.getUsedCapacity("ops")).toBeGreaterThan(3);
    expect(Memory.operators!.Operator1.home).toBe("W29S22");
    // Low spawn energy: it fills the extensions from storage once it has the ops.
    world.spawnEnergy = 12900;
    const room = world.room("W29S22") as { energyAvailable: number };
    expect(room.energyAvailable).toBe(12900);
    op.store.add("ops", 200);
    world.lowEnergy = true;
    run(world, process, 60);
    expect(op.used.some((u) => u.power === Pwr.OPERATE_EXTENSION && u.target === world.storage.id)).toBe(true);
    // And it renews its life before it runs out.
    op.ticksToLive = PowerTuning.OPERATOR_RENEW_AT - 1;
    run(world, process, 60);
    expect(op.renewed).toBe(1);
    expect(op.ticksToLive!).toBeGreaterThan(4000);
  });

  it("gives the factory its level only after powerFactory, and will not raise that power past a factory it runs", () => {
    const { world, process } = setup();
    const factory = new Thing(world, "factory", new Pos(24, 26, "W29S22"), 50000, { alloy: 200 }) as Thing & { level?: number };
    world.gpl.level = 3;
    world.publish();
    PowerConsole.carry("create Operator1");
    world.publish();
    PowerConsole.carry("upgrade Operator1 GENERATE_OPS");
    PowerConsole.carry("upgrade Operator1 OPERATE_FACTORY");
    PowerConsole.open("W29S22");
    const op = world.operators[0];
    run(world, process, 60);
    op.store.add("ops", 100 - op.store.getUsedCapacity("ops"));
    run(world, process, 20);
    expect(op.used.some((u) => u.power === Pwr.OPERATE_FACTORY)).toBe(false);
    expect(PowerConsole.report().join("\n")).toContain('powerFactory("W29S22") allows it');
    expect(PowerConsole.factory("W29S22")).toContain("keeps that level for good");
    run(world, process, 20);
    expect(op.used.some((u) => u.power === Pwr.OPERATE_FACTORY && u.target === factory.id)).toBe(true);
    // The game sets the level at that first use.
    factory.level = 1;
    world.gpl.level = 9;
    op.level = 2;
    expect(PowerConsole.carry("upgrade Operator1 OPERATE_FACTORY")).toContain("has level 1 for good");
    expect(op.powers[Pwr.OPERATE_FACTORY].level).toBe(1);
  });

  it("under attack strengthens the towers", () => {
    const { world, process } = setup();
    world.gpl.level = 5;
    world.publish();
    PowerConsole.carry("create Operator1");
    world.publish();
    for (const power of ["GENERATE_OPS", "OPERATE_EXTENSION", "GENERATE_OPS", "OPERATE_TOWER"]) PowerConsole.carry(`upgrade Operator1 ${power}`);
    PowerConsole.open("W29S22");
    const op = world.operators[0];
    run(world, process, 100);
    op.store.add("ops", 50);
    Memory.colonies!.W29S22.threat = 2;
    run(world, process, 30);
    const tower = world.things.find((t) => t.structureType === "tower")!;
    expect(op.used.some((u) => u.power === Pwr.OPERATE_TOWER && u.target === tower.id)).toBe(true);
    expect(tower.effects.some((e) => e.effect === Pwr.OPERATE_TOWER)).toBe(true);
    // An armed enemy comes close: it steps back toward storage instead of walking to a target.
    op.pos = new Pos(35, 35, "W29S22");
    world.addCreep("raider", ["attack", "move"], 37, 35, "W29S22", {}, "Raider");
    world.publish();
    const before = op.pos.getRangeTo(world.storage);
    run(world, process, 3);
    expect(op.pos.getRangeTo(world.storage)).toBeLessThan(before);
    expect(process.explain().join("\n")).toContain("stepping back from Raider");
  });
});
