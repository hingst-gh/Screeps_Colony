import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Conduct } from "../../src/conduct/Conduct";
import { ColonyStore } from "../../src/colony/ColonyStore";
import { Tuning } from "../../src/config/Tuning";
import { CreepRunner } from "../../src/creeps/CreepRunner";
import { Explain } from "../../src/kernel/Explain";
import { Kernel } from "../../src/kernel/Kernel";
import { ProcessRegistry } from "../../src/kernel/ProcessRegistry";
import { registerAll } from "../../src/processes/registerAll";
import { SiegeBoosts } from "../../src/siege/SiegeBoosts";
import { SiegeProcess } from "../../src/siege/SiegeProcess";
import { SiegeScan } from "../../src/siege/SiegeScan";
import { SiegeTargets } from "../../src/siege/SiegeTargets";
import { Sim, SimCreep, SimPos, SimStructure } from "../helpers/sim";

// These tests play whole sieges, thousands of ticks each. Some take
// several seconds, more on a busy machine: the default limit of five
// seconds made one of them fail a deploy.
vi.setConfig({ testTimeout: 60_000 });

// The test world has no dismantling, healing or recycling: added here,
// with the game's numbers.
const creepProto = SimCreep.prototype as unknown as Record<string, unknown>;
// A part counts 2, 3 or 4 times when boosted, as in the game.
const WORTH: Record<string, number> = { LO: 2, LHO2: 3, XLHO2: 4, ZH: 2, ZH2O: 3, XZH2O: 4, KO: 2, KHO2: 3, XKHO2: 4 };
const SHARE: Record<string, number> = { GO: 0.7, GHO2: 0.5, XGHO2: 0.3 };
type Part = { type: string; hits: number; boost?: string };
const count = (c: SimCreep, part: string): number => (c.body as Part[]).filter((p) => p.type === part).reduce((sum, p) => sum + (p.boost ? (WORTH[p.boost] ?? 1) : 1), 0);
// Tower fire on a creep: boosted TOUGH parts in front take less from each hit.
function hurt(c: SimCreep, raw: number): void {
  const tough = (c.body as Part[]).filter((p) => p.type === "tough" && p.boost && SHARE[p.boost]);
  if (tough.length === 0) {
    c.hits -= raw;
    return;
  }
  const share = SHARE[tough[0].boost!];
  const left = Math.max(0, tough.length * 100 - (c.hitsMax - c.hits));
  const absorbed = Math.min(raw, left / share);
  c.hits -= Math.round(absorbed * share + (raw - absorbed));
}
creepProto.dismantle = function (this: SimCreep, target: SimStructure): number {
  if (!this.pos.isNearTo(target)) return -9;
  target.hits -= count(this, "work") * 50;
  return 0;
};
// Healing and tower fire of one tick land together, as in the game.
const healed = new Map<SimCreep, number>();
creepProto.heal = function (this: SimCreep, target: SimCreep): number {
  if (!this.pos.isNearTo(target)) return -9;
  healed.set(target, (healed.get(target) ?? 0) + count(this, "heal") * 12);
  return 0;
};
creepProto.rangedHeal = function (this: SimCreep, target: SimCreep): number {
  if (this.pos.getRangeTo(target) > 3) return -9;
  healed.set(target, (healed.get(target) ?? 0) + count(this, "heal") * 4);
  return 0;
};
// Attacking an owned controller with CLAIM: no upgrade, and so no safe
// mode, for 1,000 ticks. Counted down in tick().
const blockedAt: Array<{ controller: { upgradeBlocked?: number }; by: string; tick: number }> = [];
creepProto.attackController = function (this: SimCreep, c: { pos: SimPos; owner?: unknown; upgradeBlocked?: number; safeMode?: number }): number {
  if (!(this.body as Part[]).some((p) => p.type === "claim")) return -12;
  if (!this.pos.isNearTo(c as never)) return -9;
  if (!c.owner) return -7;
  if ((c.upgradeBlocked ?? 0) > 0) return -11;
  if (c.safeMode) return -12;
  c.upgradeBlocked = 1000;
  blockedAt.push({ controller: c, by: this.name, tick: Game.time });
  return 0;
};
(SimStructure.prototype as unknown as Record<string, unknown>).recycleCreep = function (this: SimStructure, creep: SimCreep): number {
  if (!this.pos.isNearTo(creep)) return -9;
  creep.hits = 0;
  return 0;
};

// Whom the target's towers shoot: the nearest of our creeps, or, for a
// defender who knows what ends a siege, healers first, weakest first.
// "exposed" is what our own defence does, and what beat the squad in the
// practice matches: every tower at the creep that loses most, its
// damage there less the healing the squad has in reach of that creep.
let aimAt = (process.env.AIM ?? "nearest") as "nearest" | "healers" | "weakest" | "exposed";
let field: SimCreep[] = [];
const HEALS: Record<string, number> = { LO: 2, LHO2: 3, XLHO2: 4 };
const mended = (c: SimCreep): number =>
  field.reduce((sum, m) => {
    const range = m.pos.getRangeTo(c);
    if (range > 3) return sum;
    return sum + (m.body as Part[]).filter((p) => p.type === "heal" && p.hits > 0).reduce((n, p) => n + (range <= 1 ? 12 : 4) * (HEALS[p.boost ?? ""] ?? 1), 0);
  }, 0);
const fire = (tower: SimStructure, c: SimCreep): number => {
  const range = tower.pos.getRangeTo(c);
  return range <= 5 ? 600 : range >= 20 ? 150 : Math.round(600 - (450 * (range - 5)) / 15);
};
const aim = (tower: SimStructure) => (a: SimCreep, b: SimCreep): number => {
  const near = tower.pos.getRangeTo(a) - tower.pos.getRangeTo(b);
  if (aimAt === "exposed") {
    const all = Sim.current!.structures.filter((t) => t.structureType === "tower" && t.pos.roomName === TARGET && t.store!.energy >= 10);
    const loss = (c: SimCreep): number => all.reduce((n, t) => n + fire(t, c), 0) - mended(c);
    return loss(b) - loss(a) || near;
  }
  if (aimAt === "healers") return count(b, "heal") - count(a, "heal") || near;
  if (aimAt === "weakest") return a.hits - b.hits || near;
  return near;
};
const shots: unknown[] = [];
let holdFire = false; // a defender who will not be drained
let refill = false; // a defender whose haulers keep the tower fed
// The game's border: a creep left standing on an exit tile changes rooms
// every tick. On for every test here.
let border = !process.env.NOBORDER;
const HOME = "W24S27";
const TARGET = "W22S27";

// Home with a spawn, extensions and a full storage; one room between it
// and the target, which has a spawn under a rampart and, if asked, a
// tower with a little energy.
function world(opts: { tower?: boolean; stored?: number; owner?: string; extensions?: number; spawns?: number; sources?: number } = {}): Sim {
  const sim = new Sim(HOME);
  const g = globalThis as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries({ STRUCTURE_WALL: "constructedWall", STRUCTURE_TERMINAL: "terminal", STRUCTURE_NUKER: "nuker", STRUCTURE_LAB: "lab", FIND_POWER_CREEPS: 121, FIND_HOSTILE_POWER_CREEPS: 9121, FIND_MY_STRUCTURES: 9108, FIND_MINERALS: 116, FIND_NUKES: 117, FIND_HOSTILE_CONSTRUCTION_SITES: 9115, CONTROLLER_DOWNGRADE: { 1: 20000, 2: 10000, 3: 20000, 4: 40000, 5: 80000, 6: 120000, 7: 150000, 8: 200000 }, RESOURCE_GHODIUM: "G" })) g[k] ??= v;
  sim.controller.level = 4;
  sim.addStructure("spawn", 25, 25, 300);
  for (let i = 0; i < (opts.extensions ?? 20); i++) sim.addStructure("extension", 15 + (i % 10), 30 + Math.floor(i / 10), 50);
  for (let i = 1; i < (opts.spawns ?? 1); i++) sim.addStructure("spawn", 25 + 3 * i, 22, 300);
  sim.addStructure("storage", 27, 25, opts.stored ?? 200_000);
  sim.addSource(10, 20);
  sim.addRoom("W23S27");
  sim.addRoom(TARGET, { owner: opts.owner ?? "Foe" });
  sim.addStructure("spawn", 30, 30, 300, TARGET);
  sim.addStructure("rampart", 30, 30, 0, TARGET).hits = 20_000;
  if (opts.tower) sim.addStructure("tower", 34, 30, 1000, TARGET);
  for (let i = 0; i < (opts.sources ?? 0); i++) sim.addSource(40, 10 + 5 * i, TARGET);
  return sim;
}

function boot(sim: Sim): Kernel {
  const kernel = new Kernel(registerAll(new ProcessRegistry()), "empire", "Empire");
  kernel.onAct(() => CreepRunner.runAll());
  void sim;
  return kernel;
}

// One tick of the world. The target's tower fires at the nearest of
// our creeps, with the game's falloff; the home room's energy is kept
// topped up, since the economy is not what these tests are about.
function tick(kernel: Kernel, sim: Sim): void {
  const before = new Map(sim.creeps.map((c) => [c, `${c.pos.roomName}:${c.pos.x}:${c.pos.y}`]));
  // A tower's owner sees a creep one tick after it steps in.
  const present = new Set(sim.creeps.filter((c) => c.my && c.pos.roomName === TARGET).map((c) => c.name));
  kernel.tick();
  for (const tower of sim.structures.filter((s) => !holdFire && s.structureType === "tower" && s.pos.roomName === TARGET && s.store!.energy >= 10)) {
    field = sim.creeps.filter((c) => c.my && c.pos.roomName === TARGET);
    const ours = sim.creeps.filter((c) => c.my && c.pos.roomName === TARGET && present.has(c.name)).sort(aim(tower))[0];
    if (!ours) continue;
    tower.store!.energy -= 10;
    const range = tower.pos.getRangeTo(ours);
    hurt(ours, range <= 5 ? 600 : range >= 20 ? 150 : Math.round(600 - (450 * (range - 5)) / 15));
    shots.push({ event: 1, objectId: tower.id, data: { targetId: ours.id } });
  }

  for (const b of blockedAt) if ((b.controller.upgradeBlocked ?? 0) > 0) b.controller.upgradeBlocked!--;
  for (const [creep, amount] of healed) creep.hits = Math.min(creep.hitsMax, creep.hits + amount);
  healed.clear();
  if (refill) for (const t of sim.structures) if (t.structureType === "tower" && t.pos.roomName === TARGET) t.store!.energy = Math.max(t.store!.energy, 500);
  for (const s of sim.energyHolders(HOME)) s.store!.energy = s.store!.getCapacity();
  sim.step();
  // The room's event log of this tick, as the game gives it next tick.
  (sim.remoteEvents as Record<string, unknown[]>)[TARGET] = shots.splice(0);
  // The border between the target and the room before it, as in the
  // game: a creep left standing on an exit tile changes rooms every tick.
  for (const c of border ? sim.creeps : []) {
    if (before.get(c) !== `${c.pos.roomName}:${c.pos.x}:${c.pos.y}`) continue;
    if (c.pos.roomName === TARGET && c.pos.x === 0) c.pos = new SimPos(49, c.pos.y, "W23S27");
    else if (c.pos.roomName === "W23S27" && c.pos.x === 49) c.pos = new SimPos(0, c.pos.y, TARGET);
  }
}

function run(kernel: Kernel, sim: Sim, ticks: number, until?: () => boolean): number {
  for (let i = 0; i < ticks; i++) {
    tick(kernel, sim);
    if (until?.()) return i + 1;
  }
  return ticks;
}

const op = (): SiegeOpMemory | undefined => Memory.siege?.ops?.[TARGET];
const labels = (kernel: Kernel): string[] => kernel.table.all().map((r) => r.label);
const siegeCreeps = (sim: Sim): SimCreep[] => sim.creeps.filter((c) => c.my && (c.memory as CreepMemory).role === "siege");

describe("SiegeProcess: off until a target is named", () => {
  it("does not exist, wishes for nothing and writes no memory without a target", () => {
    const sim = world();
    const kernel = boot(sim);
    run(kernel, sim, 60);
    expect(labels(kernel)).not.toContain("Siege");
    expect(Memory.siege).toBeUndefined();
    expect(siegeCreeps(sim)).toHaveLength(0);
  });

  it("refuses a league member's room and starts nothing for it", () => {
    const sim = world({ owner: "Friend" });
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Conduct.league("Friend");
    // Not seen yet, so the name is taken; the owner is checked on sight.
    SiegeTargets.add(TARGET);
    run(kernel, sim, 1500, () => op()?.state === "leave");
    expect(op()?.state).toBe("leave");
    expect(op()?.why).toMatch(/never besieged/);
    run(kernel, sim, 300);
    expect(siegeCreeps(sim).filter((c) => c.body.length > 1)).toHaveLength(0);
    expect(sim.notifications.join("\n")).toMatch(/called off/);
  });

  it("stops and tidies up when the target is taken off the list", () => {
    const sim = world();
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    run(kernel, sim, 30);
    expect(labels(kernel)).toContain("Siege");
    expect(op()?.state).toBe("scout");
    SiegeTargets.remove(TARGET);
    run(kernel, sim, 400, () => Memory.siege === undefined && !labels(kernel).includes("Siege"));
    expect(Memory.siege).toBeUndefined();
    expect(labels(kernel)).not.toContain("Siege");
    expect(kernel.lastTick.crashed).toBe(0);
  });
});

describe("SiegeProcess: a siege from start to finish", () => {
  it("scouts, gathers from spare energy, goes in together, breaks the spawn and comes home", () => {
    const sim = world();
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const states: string[] = [];
    const seen = (): boolean => {
      const s = op()?.state;
      if (s && states[states.length - 1] !== s) states.push(s);
      return !sim.structures.some((x) => x.structureType === "spawn" && x.pos.roomName === TARGET);
    };
    const took = run(kernel, sim, 3000, seen);
    expect(states.slice(0, 4), Explain.explain(kernel, "Siege")).toEqual(["scout", "gather", "march", "fight"]);
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(3000);
    // The goal is met: the room comes off the list and the squad goes home.
    run(kernel, sim, 400, () => Memory.siege === undefined);
    expect(Memory.siege, Explain.explain(kernel, "Siege")).toBeUndefined();
    expect(siegeCreeps(sim)).toHaveLength(0);
    expect(sim.notifications.join("\n")).toContain("towers and spawns are gone");
    expect(kernel.lastTick.crashed).toBe(0);
  });

  // Against a tower that shoots the nearest creep, one that shoots
  // healers first, and one that shoots whoever is weakest.
  it.each(["nearest", "healers", "weakest"] as const)("stands under one tower that aims at the %s, breaks it and the spawn, and loses nobody", (how) => {
    aimAt = how;
    const sim = world({ tower: true, extensions: 100, spawns: 2 }); // 5,600 energy and two spawns, as at level 7
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let most = 0;
    let fought = false;
    let lost = 0;
    let before: string[] = [];
    const took = run(kernel, sim, 4000, () => {
      if (op()?.state === "fight") fought = true;
      const now = siegeCreeps(sim).filter((c) => c.body.length > 1);
      most = Math.max(most, now.length);
      if (fought) lost += before.filter((n) => !now.some((c) => c.name === n) && sim.creeps.every((c) => c.name !== n) && op()?.state === "fight").length;
      before = now.map((c) => c.name);
      return Memory.siege === undefined;
    });
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(4000);
    expect(most).toBeGreaterThanOrEqual(3);
    expect(fought).toBe(true);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
    aimAt = "nearest";
    expect(lost).toBe(0);
    expect(kernel.lastTick.crashed).toBe(0);
  });

  // Seen in self-play: the only way from the door to the wall was a
  // passage two tiles wide, then one. Wreckers and healers each waited
  // for the other's rear, the squad stood 25 ticks under two towers six
  // tiles from the wall, and left without a blow struck.
  it("walks a passage one tile wide to the wall as a column, and works at it", () => {
    const sim = world({ tower: true, extensions: 100, spawns: 2 });
    sim.solid = true;
    const rock = (x: number, y: number): void => void sim.walls.add(`${TARGET}:${x},${y}`);
    for (let y = 1; y <= 48; y++) {
      if (y !== 24 && y !== 25) rock(0, y);
      for (let x = 1; x <= 18; x++) if (!(y === 25 || (y === 24 && x <= 9))) rock(x, y);
    }
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let inAt = 0;
    let workAt = 0;
    let pulledBack = false;
    let wonAt = 0;
    let was = 0;
    const took = run(kernel, sim, 4000, () => {
      const inside = siegeCreeps(sim).filter((c) => c.body.length > 1 && c.pos.roomName === TARGET);
      if (!inAt && inside.length > 0) inAt = Game.time;
      const wall = sim.structures.find((x) => x.structureType === "rampart" && x.pos.roomName === TARGET);
      if (inAt && !was) was = wall?.hits ?? 0;
      if (inAt && !workAt && (!wall || wall.hits < was - 500)) workAt = Game.time;
      if (inAt && op()?.state === "march") pulledBack = true;
      if (inAt && !wonAt && !sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))) wonAt = Game.time;
      return Memory.siege === undefined || (inAt > 0 && Game.time - inAt > 400);
    });
    expect(inAt, Explain.explain(kernel, "Siege")).toBeGreaterThan(0);
    // 18 tiles of passage and 12 more to the wall: a column of ten is
    // there and at work well inside 70 ticks.
    expect(workAt, Explain.explain(kernel, "Siege")).toBeGreaterThan(0);
    expect(workAt - inAt).toBeLessThan(70);
    expect(pulledBack, "it did not pull back from the passage").toBe(false);
    // Won: the tower and the spawn are gone, within 100 ticks of going in.
    expect(wonAt, Explain.explain(kernel, "Siege")).toBeGreaterThan(0);
    expect(wonAt - inAt).toBeLessThan(100);
    expect(took).toBeLessThan(4000);
  });

  // Seen in self-play: the squad crossed the border where the path to
  // the room's middle took it, sixteen tiles from its wall, and walked
  // them under two towers. It crosses where the walk to the wall is
  // shortest.
  it("crosses the border at the exit nearest on foot to the wall it will break", () => {
    const sim = world({ tower: true, extensions: 100, spawns: 2 });
    // The defender's base lies in the south of its room, far from the
    // middle of the border.
    for (const x of sim.structures.filter((b) => b.pos.roomName === TARGET)) x.pos = new SimPos(x.pos.x, x.pos.y + 12, TARGET);
    // The world with a real path search, as the game has.
    sim.solid = true;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const first: SimPos[] = [];
    run(kernel, sim, 4000, () => {
      for (const c of siegeCreeps(sim)) if (c.body.length > 1 && c.pos.roomName === TARGET && first.length < 3 && !first.some((p) => p.x === c.pos.x && p.y === c.pos.y)) first.push(c.pos);
      return first.length >= 3 || Memory.siege === undefined;
    });
    const door = op()?.doors?.[7];
    expect(door, Explain.explain(kernel, "Siege")).toBeDefined();
    expect(door!.x).toBe(1);
    // The wall stands at y 42; the middle of the border is y 25.
    expect(door!.y).toBeGreaterThanOrEqual(38);
    expect(first.length).toBeGreaterThan(0);
    for (const p of first) expect(Math.abs(p.y - door!.y), `came in at ${p.x},${p.y}`).toBeLessThanOrEqual(3);
    // And the wall it then breaks first is the one that door was chosen for.
    run(kernel, sim, 100, () => op()?.plan?.ways?.[0] !== undefined || Memory.siege === undefined);
    const aim = op()?.aim;
    expect(aim).toBeDefined();
    expect(op()?.plan?.ways?.[0]?.wall, op()?.why).toBe(aim!.x * 50 + aim!.y);
  });

  // Seen in self-play with a route that could not be walked: squad after
  // squad was made until the budget was gone, and nobody ever arrived.
  // Seen in self-play: the waiting squad stood between the spawn and the
  // storage, the haulers could not pass, and the room made nothing more.
  it("gathers its squad on open ground clear of the spawn, the storage and every other building", () => {
    const sim = world();
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const waiting = (): SimCreep[] => siegeCreeps(sim).filter((c) => c.body.length > 1 && !c.spawning && c.pos.roomName === HOME && !(c.memory as CreepMemory).task);
    run(kernel, sim, 3000, () => op()?.state === "gather" && waiting().length >= 3);
    expect(waiting().length, Explain.explain(kernel, "Siege")).toBeGreaterThanOrEqual(3);
    const spot = SiegeProcess.waitingSpot(HOME)!;
    const built = sim.structures.filter((b) => b.pos.roomName === HOME && b.structureType !== "rampart");
    expect(built.length).toBeGreaterThan(1);
    for (const b of built) expect(b.pos.getRangeTo(new SimPos(spot.x, spot.y, HOME)), `${b.structureType} at ${b.pos.x},${b.pos.y}`).toBeGreaterThan(Tuning.PARKING_RANGE + 1);
    let there = 0;
    for (const c of waiting()) {
      // One with no task yet has just left its spawn.
      if (c.pos.getRangeTo(new SimPos(spot.x, spot.y, HOME)) > Tuning.PARKING_RANGE) {
        expect(built.some((b) => b.structureType === "spawn" && c.pos.getRangeTo(b.pos) <= 1), `${c.name} at ${c.pos.x},${c.pos.y}`).toBe(true);
        continue;
      }
      there++;
      for (const b of built) expect(c.pos.getRangeTo(b.pos), `${c.name} beside ${b.structureType}`).toBeGreaterThan(1);
    }
    expect(there).toBeGreaterThanOrEqual(2);
  });

  // Seen in self-play: ten of eleven creeps stood at home until the
  // first were too old, twice, for 130,000 energy and no march.
  it("does not wait at home for a squad that stops growing: one wrecker short it goes, short of a healer it rests", () => {
    const hasPart = (c: SimCreep, part: string): boolean => c.body.some((p) => ((p as { type?: string }).type ?? p) === part);
    for (const missing of ["work", "heal", "work, with the first creeps old"]) {
      const sim = world();
      const kernel = boot(sim);
      run(kernel, sim, 5);
      Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
      // The spawn never gets to the last creep of one kind.
      const starve = (): boolean => {
        const want = op()?.squad;
        if (!want || op()?.state !== "gather") return false;
        const part = missing.startsWith("work") ? "work" : "heal";
        const kind = siegeCreeps(sim).filter((c) => hasPart(c, part) && (part === "work" || !hasPart(c, "ranged_attack")));
        const most = (part === "work" ? want.w : want.h) - 1;
        for (const c of kind.slice(most)) sim.creeps.splice(sim.creeps.indexOf(c), 1);
        const stand = siegeCreeps(sim).filter((c) => c.body.length > 1 && !c.spawning);
        const all = want.w + want.h + want.r;
        // Never ahead of anything else the room makes (the owner's rule).
        const asked = Memory.colonies![HOME].spawn[`siege:${TARGET}:w`]?.priority;
        if (asked !== undefined) expect(asked, `${stand.length} of ${all}`).toBe(Tuning.SIEGE_SPAWN_PRIORITY);
        // The third case: all but the last wrecker stand, and the first
        // creep has little life to spare.
        if (missing.endsWith("old") && stand.length === all - 1 && !aged) {
          aged = Game.time;
          stand[0].ticksToLive = 800;
        }
        return false;
      };
      let aged = 0;
      run(kernel, sim, 4000, () => starve() || (op()?.state !== undefined && !["scout", "gather"].includes(op()!.state)));
      const text = `${missing}: ${Explain.explain(kernel, "Siege")}`;
      if (missing.startsWith("work")) {
        expect(op()?.squad?.w, text).toBe(3);
        expect(op()?.state, text).toBe("march");
        expect(op()?.why).toMatch(/goes 1 wrecker\(s\) short/);
        expect(sim.notifications.join("\n")).toMatch(/goes 1 wrecker\(s\) short, with 2 of 3/);
        expect(Game.time - op()!.since).toBeLessThan(5);
        // Old creeps: it goes at once, not after the 300 quiet ticks.
        if (aged) {
          expect(op()!.since - aged, text).toBeLessThan(Tuning.SIEGE_GATHER_STALL / 2);
          expect(sim.notifications.join("\n")).toMatch(/its first creeps cannot wait for another to be made/);
        } else expect(sim.notifications.join("\n")).toMatch(/no further creep could be made for \d+ ticks/);
      } else {
        expect(op()?.state, text).toBe("leave");
        expect(op()?.why, text).toMatch(/only \d+ of \d+ creeps could be made/);
        const spent = op()!.spent;
        run(kernel, sim, 1500, () => op()?.state === "wait");
        expect(op()?.why).toMatch(/resting until called again/);
        expect(sim.notifications.join("\n")).toMatch(/call besiege\("W22S27"\) again when the spawns have time to spare/);
        run(kernel, sim, 3000);
        expect(op()?.state).toBe("wait");
        expect(op()!.spent).toBe(spent);
        SiegeTargets.add(TARGET);
        run(kernel, sim, 50, () => op()?.state === "scout");
        expect(op()?.state).toBe("scout");
      }
    }
  });

  it("sizes a squad on the spawn time the room's own crews leave free, and asks for it below everything else", () => {
    const sim = world({ extensions: 60, spawns: 2 });
    const kernel = boot(sim);
    run(kernel, sim, 50);
    // What the room's own standing wishes take is taken off its spawns.
    const before = SiegeProcess.freeSpawns(HOME);
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(2);
    // Remote crews that keep one more spawn busy leave that much less.
    ColonyStore.request(HOME, { key: "test:remote", role: "remoteHauler", kind: "hauler", want: 10, priority: 45, by: "test", reason: "test" });
    const after = SiegeProcess.freeSpawns(HOME);
    expect(after).toBeLessThan(before - 0.5);
    // The siege's own wishes are not counted against it.
    ColonyStore.request(HOME, { key: `siege:${TARGET}:w`, role: "siege", kind: "siegeWrecker", want: 5, priority: Tuning.SIEGE_SPAWN_PRIORITY, by: "test", reason: "test" });
    expect(SiegeProcess.freeSpawns(HOME)).toBe(after);
    // A squad of 500 parts: 938 ticks from two idle spawns and 1,875 from
    // one (the rule of thumb, a quarter lost), 985 from 1.6 spawns of
    // spare time and 15,750 from a tenth of one (measured, 5% lost).
    expect(SiegeProcess.making(500, 2)).toBe(938);
    expect(SiegeProcess.making(500, 1)).toBe(1875);
    expect(SiegeProcess.making(500, 1.6)).toBe(985);
    expect(SiegeProcess.making(500, 0.1)).toBe(15750);
  });

  it("calls a squad that never reaches its meeting room home, and makes no third one", () => {
    const sim = world();
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    // The way out of the home room is shut: whoever leaves it is put back.
    const pinned = (): boolean => {
      for (const c of siegeCreeps(sim)) if (c.body.length > 1 && c.pos.roomName !== HOME) c.pos = new SimPos(40, 25, HOME);
      return false;
    };
    const until = (done: () => boolean) => () => pinned() || done();
    run(kernel, sim, 3000, until(() => op()?.state === "march"));
    expect(op()?.state, Explain.explain(kernel, "Siege")).toBe("march");
    const marched = Game.time;
    run(kernel, sim, 3000, until(() => op()?.state !== "march"));
    expect(op()?.state).toBe("leave");
    expect(op()?.why).toMatch(/did not meet/);
    expect(op()?.unmet).toBe(1);
    expect(Game.time - marched).toBeLessThan(1200);
    expect(sim.notifications.join("\n")).toMatch(/cannot be walked/);
    run(kernel, sim, 1500, until(() => op()?.state === "wait"));
    expect(op()?.state).toBe("wait");
    // Four times the usual wait after one such failure.
    expect(op()!.retry! - Game.time).toBeGreaterThan(Tuning.SIEGE_RETRY_TICKS * 3);
    const spentOnce = op()!.spent;
    // The second try, brought forward for the test, ends the same way.
    op()!.retry = Game.time;
    run(kernel, sim, 3000, until(() => op()?.state === "march"));
    run(kernel, sim, 3000, until(() => op()?.state === "wait"));
    expect(op()?.unmet).toBe(2);
    expect(op()?.why).toMatch(/resting until called again/);
    expect(sim.notifications.join("\n")).toMatch(/No more are made/);
    const spentTwice = op()!.spent;
    expect(spentTwice).toBeLessThanOrEqual(spentOnce * 2);
    run(kernel, sim, 3000, pinned);
    expect(op()?.state).toBe("wait");
    expect(op()!.spent).toBe(spentTwice);
    // Named again by the owner, it looks again at once.
    SiegeTargets.add(TARGET);
    expect(op()?.unmet).toBeUndefined();
    run(kernel, sim, 50, until(() => op()?.state === "scout"));
    expect(op()?.state).toBe("scout");
    expect(kernel.lastTick.crashed).toBe(0);
  });

  it("sends a CLAIM creep to the controller once the squad is in, and blocks the safe mode", () => {
    const sim = world({ tower: true, extensions: 100, spawns: 2 });
    const kernel = boot(sim);
    run(kernel, sim, 5);
    blockedAt.length = 0;
    sim.structures.find((x) => x.structureType === "rampart" && x.pos.roomName === TARGET)!.hits = 300_000;
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let early = 0;
    run(kernel, sim, 3000, () => {
      // Never made before the squad is complete: CLAIM lives 600 ticks.
      if (op()?.state !== "fight" && op()?.state !== "march") early += siegeCreeps(sim).filter((c) => c.body.some((p) => p.type === "claim")).length;
      return blockedAt.length > 0 || Memory.siege === undefined;
    });
    expect(blockedAt, Explain.explain(kernel, "Siege")).toHaveLength(1);
    expect(early).toBe(0);
    expect(op()!.block!.until).toBe(blockedAt[0].tick + 1000);
    expect(sim.notifications.join("\n")).toMatch(/its safe mode is blocked for 1000 ticks/);
    // No second one while the block holds.
    run(kernel, sim, 150);
    expect(siegeCreeps(sim).filter((c) => c.body.some((p) => p.type === "claim")).length).toBeLessThanOrEqual(1);
    expect(blockedAt).toHaveLength(1);
  });

  it("sends no CLAIM creep when the room has no safe mode in hand", () => {
    const sim = world();
    (sim.remoteControllers.get(TARGET)! as unknown as { safeModeAvailable: number }).safeModeAvailable = 0;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let claims = 0;
    run(kernel, sim, 3000, () => {
      claims += siegeCreeps(sim).filter((c) => c.body.some((p) => p.type === "claim")).length;
      return Memory.siege === undefined;
    });
    expect(claims).toBe(0);
    expect(op()?.block?.no ?? true).toBe(true);
  });

  it("sends an old creep home and brings its replacement in while the fight goes on", () => {
    const sim = world();
    sim.structures.find((x) => x.structureType === "rampart" && x.pos.roomName === TARGET)!.hits = 700_000;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    run(kernel, sim, 3000, () => op()?.state === "fight" && siegeCreeps(sim).some((c) => c.pos.roomName === TARGET && c.body.some((b) => b.type === "work")));
    expect(op()?.state, Explain.explain(kernel, "Siege")).toBe("fight");
    const old = siegeCreeps(sim).find((c) => c.pos.roomName === TARGET && c.body.some((b) => b.type === "work"))!;
    const first = siegeCreeps(sim).map((c) => c.name);
    old.ticksToLive = 120;
    run(kernel, sim, 10);
    expect(old.pos.roomName === TARGET && (old.memory as CreepMemory).task?.t !== "travel").toBe(false);
    // A creep made after the squad left joins the fight.
    run(kernel, sim, 1500, () => siegeCreeps(sim).some((c) => !first.includes(c.name) && c.pos.roomName === TARGET) || Memory.siege === undefined);
    expect(siegeCreeps(sim).some((c) => !first.includes(c.name) && c.pos.roomName === TARGET), Explain.explain(kernel, "Siege")).toBe(true);
    expect(op()?.spent ?? 0).toBeLessThanOrEqual((op()?.cost ?? 0) * Tuning.SIEGE_BUDGET_SQUADS + 6000);
    expect(kernel.lastTick.crashed).toBe(0);
  });

  it("waits, without making a creep, while storage is below the reserve", () => {
    const sim = world({ stored: Tuning.SIEGE_SPARE_ENERGY });
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    run(kernel, sim, 1500, () => op()?.state === "gather");
    expect(op()?.state).toBe("gather");
    run(kernel, sim, 200);
    expect(siegeCreeps(sim).filter((c) => c.body.length > 1)).toHaveLength(0);
    expect(op()?.why).toMatch(/a siege is fed only above/);
  });

  it("does not start against a tower its bodies cannot stand under", () => {
    const sim = world({ tower: true });
    for (let i = 0; i < 5; i++) sim.addStructure("tower", 32 + i, 32, 1000, TARGET);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    run(kernel, sim, 1500, () => op()?.state === "wait");
    expect(op()?.state, Explain.explain(kernel, "Siege")).toBe("wait");
    expect(sim.notifications.join("\n")).toMatch(/not started/);
    expect(siegeCreeps(sim).filter((c) => c.body.length > 1)).toHaveLength(0);
  });
});

describe("SiegeProcess: drain, then break", () => {
  it("empties three towers from the edge, then brings the wreckers in", () => {
    const sim = world({ tower: true, extensions: 100, spawns: 2 });
    sim.addStructure("tower", 34, 32, 1000, TARGET);
    sim.addStructure("tower", 36, 30, 1000, TARGET);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const modes: string[] = [];
    let healersLost = 0;
    let before: string[] = [];
    const took = run(kernel, sim, 6000, () => {
      const m = `${op()?.state}/${op()?.mode ?? "-"}`;
      if (modes[modes.length - 1] !== m) modes.push(m);
      const now = siegeCreeps(sim).filter((c) => c.body.length > 1);
      if (op()?.state === "fight") healersLost += before.filter((n) => sim.creeps.every((c) => c.name !== n)).length;
      before = now.filter((c) => c.pos.roomName === TARGET).map((c) => c.name);
      return Memory.siege === undefined;
    });
    expect(took).toBeLessThan(2500);
    expect(healersLost).toBe(0);
    expect(modes).toContain("fight/drain");
    expect(modes).toContain("fight/break");
    expect(sim.notifications.join("\n")).toContain("its towers are empty");
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
    expect(kernel.lastTick.crashed).toBe(0);
  });
});

describe("SiegeProcess: a defender who holds fire", () => {
  it("gives the drain up and says why", () => {
    const sim = world({ tower: true, extensions: 100, spawns: 2 });
    sim.addStructure("tower", 34, 32, 1000, TARGET);
    sim.addStructure("tower", 36, 30, 1000, TARGET);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    holdFire = true;
    try {
      run(kernel, sim, 3000, () => op()?.state === "leave" || op()?.state === "wait" && op()?.mode === "drain");
    } finally {
      holdFire = false;
    }
    expect(op()?.why, Explain.explain(kernel, "Siege")).toMatch(/hold their fire/);
    expect(sim.notifications.join("\n")).toMatch(/cannot be drained/);
    expect(sim.structures.filter((x) => x.pos.roomName === TARGET && x.structureType === "tower")).toHaveLength(3);
  });
});

describe("SiegeProcess: a room behind a ring of walls", () => {
  afterEach(() => {
    refill = false;
  });
  it("breaks one wall, goes through the hole to the tower and the spawn, and never has to pull back", () => {
    const sim = world({ extensions: 100, spawns: 2 });
    for (let x = 26; x <= 38; x++) for (let y = 26; y <= 34; y++) if (x === 26 || x === 38 || y === 26 || y === 34) sim.addStructure("constructedWall", x, y, 0, TARGET).hits = 300_000;
    sim.addStructure("tower", 34, 30, 1000, TARGET);
    refill = true; // the tower is kept fed
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const walls = (): number => sim.structures.filter((x) => x.pos.roomName === TARGET && x.structureType === "constructedWall").length;
    const before = walls();
    const names = new Set<string>();
    let alive = 0;
    const took = run(kernel, sim, 6000, () => {
      for (const c of siegeCreeps(sim)) if (c.body.length > 1) names.add(c.name);
      if (op()?.state === "fight") alive = siegeCreeps(sim).filter((c) => c.body.length > 1).length;
      return Memory.siege === undefined;
    });
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(6000);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
    // One hole is enough: the second wall of the first plan is left alone.
    expect(before - walls()).toBe(1);
    expect(sim.notifications.join("\n")).not.toMatch(/pulled back|withdrew/);
    expect(alive, "nobody was lost").toBe(names.size);
  });
});

describe("SiegeProcess: a room behind two rings of wall", () => {
  afterEach(() => {
    refill = false;
  });
  it("breaks one tile of each ring, walks through both holes, and never has to pull back", () => {
    const sim = world({ extensions: 100, spawns: 2 });
    const ring = (x0: number, y0: number, x1: number, y1: number, type: string): void => {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (x === x0 || x === x1 || y === y0 || y === y1) sim.addStructure(type, x, y, 0, TARGET).hits = 300_000;
    };
    ring(27, 27, 37, 33, "rampart");
    ring(24, 24, 40, 36, "constructedWall");
    sim.addStructure("tower", 34, 30, 1000, TARGET);
    refill = true; // the tower is kept fed
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const count = (type: string): number => sim.structures.filter((x) => x.pos.roomName === TARGET && x.structureType === type).length;
    const before = { outer: count("constructedWall"), inner: count("rampart") };
    const names = new Set<string>();
    let alive = 0;
    const took = run(kernel, sim, 6000, () => {
      for (const c of siegeCreeps(sim)) if (c.body.length > 1) names.add(c.name);
      if (op()?.state === "fight") alive = siegeCreeps(sim).filter((c) => c.body.length > 1).length;
      return Memory.siege === undefined;
    });
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(6000);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
    expect(before.outer - count("constructedWall"), "one tile of the outer ring").toBe(1);
    // The spawn's own rampart is the second one that goes.
    expect(before.inner - count("rampart"), "one tile of the inner ring, and the spawn's cover").toBe(2);
    expect(sim.notifications.join("\n")).not.toMatch(/pulled back|withdrew/);
    expect(alive, "nobody was lost").toBe(names.size);
  });
});

// Seen in self-play: the first wall fell, the next stood 19 tiles
// further in, and the squad either walked there in single file and
// died, or (since the walk is judged) went home. The owner's rule is
// that no squad goes in one at a time: it gathers inside the gap first.
describe("SiegeProcess: a second wall far behind the first", () => {
  afterEach(() => {
    refill = false;
    (Tuning as { SIEGE_WIDEN_GAPS: boolean }).SIEGE_WIDEN_GAPS = false;
  });
  it("gathers the whole squad inside the gap before it walks on, and loses nobody", () => {
    const sim = world({ extensions: 100, spawns: 2 });
    const ring = (x0: number, y0: number, x1: number, y1: number, type: string): void => {
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (x === x0 || x === x1 || y === y0 || y === y1) sim.addStructure(type, x, y, 0, TARGET).hits = 300_000;
    };
    ring(28, 27, 37, 33, "rampart");
    ring(10, 12, 46, 44, "constructedWall");
    sim.addStructure("tower", 34, 30, 1000, TARGET);
    refill = true; // the tower is kept fed
    // No safe mode in hand, so no lone creep with CLAIM walks to the
    // controller: this test is about the squad.
    (sim.remoteControllers.get(TARGET)! as unknown as { safeModeAvailable: number }).safeModeAvailable = 0;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const names = new Set<string>();
    let alive = 0;
    let gathered: { gap: { x: number; y: number }; spread: number; inside: number; size: number } | undefined;
    let mustering = false;
    const took = run(kernel, sim, 6000, () => {
      const mine = siegeCreeps(sim).filter((c) => c.body.length > 1);
      for (const c of mine) names.add(c.name);
      const o = op();
      if (o?.state === "fight") alive = mine.length;
      // The tick the gathering ends: where does everybody stand?
      if (mustering && o && !o.muster && o.mustered !== undefined && !gathered && o.gap) {
        const there = mine.filter((c) => c.pos.roomName === TARGET && !c.body.some((p) => ((p as { type?: string }).type ?? p) === "claim"));
        const gap = o.gap;
        const tower = { x: 34, y: 30 };
        const far = (t: { x: number; y: number }): number => Math.max(Math.abs(t.x - tower.x), Math.abs(t.y - tower.y));
        gathered = {
          gap,
          spread: Math.max(...there.flatMap((a) => there.map((b) => Math.max(Math.abs(a.pos.x - b.pos.x), Math.abs(a.pos.y - b.pos.y))))),
          inside: there.filter((c) => far(c.pos) < far(gap)).length,
          size: there.length,
        };
      }
      mustering = o?.muster !== undefined;
      return Memory.siege === undefined;
    });
    expect(gathered, "the squad gathered inside the gap").toBeDefined();
    expect(gathered!.inside, "everybody stood on the far side of the gap").toBe(gathered!.size);
    expect(gathered!.spread, "and close together").toBeLessThanOrEqual(5);
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(6000);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
    expect(sim.notifications.join("\n")).not.toMatch(/comes home/);
    expect(alive, "nobody was lost").toBe(names.size);
  });
  // Seen in a practice match: the gathering ground lay under 750 to 990
  // a tick, the squad filed through the one-tile gap to it, and the
  // first wrecker through died four tiles in with its healers outside.
  it("does not go in to gather where the towers do more inside the gap than healers mend from outside", () => {
    const sim = world({ extensions: 100, spawns: 2 });
    for (let x = 24; x <= 44; x++) for (let y = 20; y <= 40; y++) if (x === 24 || x === 44 || y === 20 || y === 40) sim.addStructure("constructedWall", x, y, 0, TARGET).hits = 300_000;
    sim.addStructure("tower", 34, 30, 1000, TARGET);
    refill = true;
    (sim.remoteControllers.get(TARGET)! as unknown as { safeModeAvailable: number }).safeModeAvailable = 0;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const names = new Set<string>();
    let alive = 0;
    let gathering = 0;
    let said = "";
    const took = run(kernel, sim, 6000, () => {
      const mine = siegeCreeps(sim).filter((c) => c.body.length > 1);
      for (const c of mine) names.add(c.name);
      if (op()?.state === "fight") alive = mine.length;
      if (op()?.muster?.safe) gathering++;
      const text = Explain.explain(kernel, "Siege");
      if (/no gathering inside the gap/.test(text)) said = text;
      return Memory.siege === undefined;
    });
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(6000);
    expect(said, "it said why it did not gather").toMatch(/no gathering inside the gap at \d+,\d+: the towers do \d+ a tick there and the \d+ healers mend \d+ from outside/);
    expect(gathering).toBe(0);
    expect(alive, "nobody was lost").toBe(names.size);
  });
  // The practice match against our own level 5 room: the first wall
  // fell, the next target lay far inside under two towers, the gap was
  // one tile wide. In file that walk cannot be healed, as a block it can.
  // The practice matches spent 54,000 energy a try on a first wall with
  // nothing reachable behind it. The planner now looks past that wall.
  it("makes no squad for a wall it can break when the walk to what lies behind cannot be healed", () => {
    const sim = world({ extensions: 240, spawns: 3 });
    for (let x = 16; x <= 44; x++) for (let y = 16; y <= 44; y++) if (x === 16 || x === 44 || y === 16 || y === 44) sim.addStructure("constructedWall", x, y, 0, TARGET).hits = 100_000;
    sim.addStructure("tower", 31, 30, 1000, TARGET);
    sim.addStructure("tower", 41, 30, 1000, TARGET);
    refill = true;
    (sim.remoteControllers.get(TARGET)! as unknown as { safeModeAvailable: number }).safeModeAvailable = 0;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let big = 0;
    let why = "";
    run(kernel, sim, 1500, () => {
      big = Math.max(big, siegeCreeps(sim).filter((c) => c.body.some((p) => ((p as { type?: string }).type ?? p) === "work")).length);
      if (/not what lies behind it/.test(op()?.why ?? "")) why = op()!.why!;
      return false;
    });
    expect(why).toMatch(/the wall at \d+,\d+ can be broken, but not what lies behind it: the next wall at \d+,\d+ is \d+ tiles further in, through the gap in single file/);
    expect(big, "no wrecker was made").toBe(0);
  });
  it("breaks the wall beside a gap it cannot pass in file, then goes through side by side", () => {
    (Tuning as { SIEGE_WIDEN_GAPS: boolean }).SIEGE_WIDEN_GAPS = true; // off by default, see Tuning.ts
    const sim = world({ extensions: 240, spawns: 3 });
    for (let x = 16; x <= 44; x++) for (let y = 16; y <= 44; y++) if (x === 16 || x === 44 || y === 16 || y === 44) sim.addStructure("constructedWall", x, y, 0, TARGET).hits = 100_000;
    sim.addStructure("tower", 31, 30, 1000, TARGET);
    sim.addStructure("tower", 41, 30, 1000, TARGET);
    refill = true;
    (sim.remoteControllers.get(TARGET)! as unknown as { safeModeAvailable: number }).safeModeAvailable = 0;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const names = new Set<string>();
    let alive = 0;
    const said: string[] = [];
    const walls = (): number => sim.structures.filter((x) => x.pos.roomName === TARGET && x.structureType === "constructedWall").length;
    const before = walls();
    let gaps: Array<{ x: number; y: number }> = [];
    const took = run(kernel, sim, 6000, () => {
      const mine = siegeCreeps(sim).filter((c) => c.body.length > 1);
      for (const c of mine) names.add(c.name);
      const o = op();
      if (o?.state === "fight") alive = mine.length;
      if (o?.gaps) gaps = o.gaps.tiles;
      for (const line of Explain.explain(kernel, "Siege").split("\n")) if (/too narrow|tiles wide|no gathering|comes home|leave,/.test(line) && !said.includes(line.trim())) said.push(line.trim());
      return Memory.siege === undefined;
    });
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(6000);
    expect(said.join("\n")).toMatch(/too narrow to pass together; next to break is the wall beside it/);
    expect(said.join("\n")).toMatch(/is 2 tiles wide; the squad goes through side by side/);
    expect(before - walls(), "two tiles of the wall, no more").toBe(2);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
    expect(Math.abs(gaps[0].x - gaps[1].x) + Math.abs(gaps[0].y - gaps[1].y), "the two broken tiles lie side by side").toBe(1);
    expect(alive, "nobody was lost").toBe(names.size);
  });
});

describe("SiegeProcess: going in again after pulling back", () => {
  afterEach(() => {
    refill = false;
  });
  // Found by a stress run: the second time in, a wrecker waited for a
  // healer that stood ahead of it, the healers waited for the wrecker,
  // and the squad stood inside the room until it grew old.
  it("does not stand still inside: with a fighter in the ramparts and a fed tower it wins in at most two tries, losing nobody", () => {
    const sim = world({ extensions: 100, spawns: 2 });
    const ring: [number, number][] = [];
    for (let x = 26; x <= 38; x++) for (let y = 26; y <= 34; y++) if (x === 26 || x === 38 || y === 26 || y === 34) ring.push([x, y]);
    for (const [x, y] of ring) sim.addStructure("rampart", x, y, 0, TARGET).hits = 300_000;
    sim.addStructure("tower", 34, 30, 1000, TARGET);
    refill = true;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const body = [...Array<string>(10).fill("attack"), ...Array<string>(10).fill("move")];
    let foe: SimCreep | undefined;
    let fights = 0;
    let state = "";
    let killed = 0;
    const seen = new Map<string, { room: string; life: number }>();
    const took = run(kernel, sim, 4000, () => {
      const mine = siegeCreeps(sim).filter((c) => c.body.length > 1);
      for (const [name, was] of seen) {
        if (mine.some((c) => c.name === name)) continue;
        // Gone inside the target room with life left: killed.
        if (was.room === TARGET && was.life > 2) killed++;
        seen.delete(name);
      }
      for (const c of mine) seen.set(c.name, { room: c.pos.roomName, life: c.ticksToLive ?? 1500 });
      const o = op();
      if (o && o.state !== state) {
        state = o.state;
        if (state === "fight") fights++;
      }
      const inside = mine.filter((c) => c.pos.roomName === TARGET);
      const tiles = ring.filter(([x, y]) => sim.structures.some((st) => st.structureType === "rampart" && st.pos.roomName === TARGET && st.pos.x === x && st.pos.y === y));
      const atWall = inside.some((w) => w.body.some((p) => p.type === "work") && tiles.some(([x, y]) => Math.max(Math.abs(w.pos.x - x), Math.abs(w.pos.y - y)) <= 1));
      // The fighter comes out of hiding when the wreckers reach the wall.
      if (!foe && Game.time > 100 && atWall) foe = sim.addCreep("foeGuard", body, 30, 28, "Foe", TARGET);
      if (foe && sim.creeps.includes(foe)) {
        foe.ticksToLive = 1000;
        const near = tiles.map(([x, y]) => ({ x, y, d: Math.min(99, ...inside.map((c) => Math.max(Math.abs(c.pos.x - x), Math.abs(c.pos.y - y)))) })).sort((p, q) => p.d - q.d)[0];
        if (near && near.d <= 6) foe.pos = new SimPos(near.x, near.y, TARGET);
        const hit = inside.filter((c) => c.pos.getRangeTo(foe!) <= 1).sort((p, q) => p.hits - q.hits)[0];
        if (hit) hurt(hit, 300);
      } else if (foe) foe = undefined;
      return Memory.siege === undefined;
    });
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(4000);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
    // Since the healers stand beside every front creep it wins at the
    // first try here; a second try stays allowed.
    expect(fights, "it went in at most twice").toBeLessThanOrEqual(2);
    expect(killed, "nobody was killed").toBe(0);
  });
});

describe("SiegeProcess: a strong fighter in the ramparts", () => {
  afterEach(() => {
    refill = false;
  });
  const play = (tower: boolean): { took: number; won: boolean; killed: number; struck: number; made: string[]; why: string; notes: string } => {
    const sim = world({ extensions: 100, spawns: 2 });
    const ring: [number, number][] = [];
    for (let x = 26; x <= 38; x++) for (let y = 26; y <= 34; y++) if (x === 26 || x === 38 || y === 26 || y === 34) ring.push([x, y]);
    for (const [x, y] of ring) sim.addStructure("rampart", x, y, 0, TARGET).hits = 60_000;
    if (tower) sim.addStructure("tower", 34, 30, 1000, TARGET);
    refill = true;
    // Seen by the scout: 25 ATTACK, 750 a tick on whoever stands at the wall.
    const foe = sim.addCreep("foeGuard", [...Array<string>(25).fill("attack"), ...Array<string>(25).fill("move")], 26, 30, "Foe", TARGET);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let killed = 0;
    let struck = 0;
    let why = "";
    const made = new Set<string>();
    const seen = new Map<string, { room: string; life: number }>();
    const took = run(kernel, sim, 5000, () => {
      const mine = siegeCreeps(sim).filter((c) => c.body.length > 1);
      for (const [name, was] of seen) {
        if (mine.some((c) => c.name === name)) continue;
        if (was.room === TARGET && was.life > 2) killed++;
        seen.delete(name);
      }
      for (const c of mine) {
        seen.set(c.name, { room: c.pos.roomName, life: c.ticksToLive ?? 1500 });
        if (c.body.length > 20) made.add(`${c.name}:${c.body.some((p) => p.type === "work") ? "W" : c.body.some((p) => p.type === "ranged_attack") ? "R" : "H"}`);
      }
      if (op()?.state === "gather") why = op()!.why;
      const inside = mine.filter((c) => c.pos.roomName === TARGET);
      const tiles = ring.filter(([x, y]) => sim.structures.some((st) => st.structureType === "rampart" && st.pos.roomName === TARGET && st.pos.x === x && st.pos.y === y));
      if (sim.creeps.includes(foe)) {
        foe.ticksToLive = 1000;
        // It stands in the rampart nearest to one of ours and strikes.
        const near = tiles.map(([x, y]) => ({ x, y, d: Math.min(99, ...inside.map((c) => Math.max(Math.abs(c.pos.x - x), Math.abs(c.pos.y - y)))) })).sort((p, q) => p.d - q.d)[0];
        if (near && near.d <= 6) foe.pos = new SimPos(near.x, near.y, TARGET);
        const hit = inside.filter((c) => c.pos.getRangeTo(foe) <= 1).sort((p, q) => p.hits - q.hits)[0];
        if (hit) {
          hurt(hit, 750);
          struck++;
        }
      }
      return Memory.siege === undefined || op()?.state === "wait";
    });
    const won = !sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"));
    return { took, won, killed, struck, made: [...made].map((m) => m.split(":")[1]).sort(), why, notes: sim.notifications.join("\n") };
  };

  it("shoots the wall down from out of its reach: a gap wide enough to walk through, then the spawn, and the fighter never lands a blow", () => {
    const r = play(false);
    expect(r.why).toMatch(/shot down from out of the defenders' reach/);
    expect(r.made.includes("W"), "no wreckers are made").toBe(false);
    expect(r.won, r.notes).toBe(true);
    expect(r.struck).toBe(0);
    expect(r.killed).toBe(0);
  });

  it("is not tried under a working tower: filing through the gap under its fire does not work yet", () => {
    const sim = world({ extensions: 100, spawns: 2 });
    for (let x = 26; x <= 38; x++) for (let y = 26; y <= 34; y++) if (x === 26 || x === 38 || y === 26 || y === 34) sim.addStructure("rampart", x, y, 0, TARGET).hits = 60_000;
    sim.addStructure("tower", 34, 30, 1000, TARGET);
    sim.addCreep("foeGuard", [...Array<string>(25).fill("attack"), ...Array<string>(25).fill("move")], 26, 30, "Foe", TARGET);
    const facts = SiegeScan.scan(sim.roomOf(TARGET) as Room);
    const d = SiegeProcess.decide(facts, 5600, 1000, 2);
    expect(d.go).toBe(false);
    expect(d.why).toMatch(/towers would fire on the squad as it files through the gap/);
    // The same room with its towers empty is taken on.
    const silent = SiegeProcess.decide({ ...facts, map: { ...facts.map, towers: [] } }, 5600, 1000, 2);
    expect(silent.go, silent.why).toBe(true);
    expect(silent.shoot).toBe(true);
    expect(silent.squad).toMatchObject({ w: 0 });
  });

  it("says no where the walls are more than ranged fighters shoot down in time", () => {
    const sim = world({ extensions: 100, spawns: 2 });
    for (let x = 26; x <= 38; x++) for (let y = 26; y <= 34; y++) if (x === 26 || x === 38 || y === 26 || y === 34) sim.addStructure("rampart", x, y, 0, TARGET).hits = 300_000;
    sim.addCreep("foeGuard", [...Array<string>(25).fill("attack"), ...Array<string>(25).fill("move")], 26, 30, "Foe", TARGET);
    const d = SiegeProcess.decide(SiegeScan.scan(sim.roomOf(TARGET) as Room), 5600, 1000, 2);
    expect(d.go).toBe(false);
    expect(d.why).toMatch(/Shooting the wall from a distance: .* hits of wall/);
  });
});

describe("SiegeProcess: a defender who shows its fighter only at the wall", () => {
  it("is met once: the next look counts the fighter though it is out of sight, and sends no second squad into it", () => {
    const sim = world({ extensions: 100, spawns: 2 });
    const ring: [number, number][] = [];
    for (let x = 26; x <= 38; x++) for (let y = 26; y <= 34; y++) if (x === 26 || x === 38 || y === 26 || y === 34) ring.push([x, y]);
    for (const [x, y] of ring) sim.addStructure("rampart", x, y, 0, TARGET).hits = 300_000;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const body = [...Array<string>(25).fill("attack"), ...Array<string>(25).fill("move")];
    let foe: SimCreep | undefined;
    let shown = 0;
    let fights = 0;
    let state = "";
    const names = new Set<string>();
    const looks = new Set<number>();
    run(kernel, sim, 9000, () => {
      const o = op();
      if (o && o.state !== state) {
        state = o.state;
        if (state === "fight") fights++;
        if (state === "wait") looks.add(o.since);
      }
      const inside = siegeCreeps(sim).filter((c) => c.body.length > 1 && c.pos.roomName === TARGET);
      for (const c of siegeCreeps(sim)) if (c.body.length > 1) names.add(c.name);
      const atWall = inside.some((c) => c.body.some((p) => p.type === "work") && ring.some(([x, y]) => Math.max(Math.abs(c.pos.x - x), Math.abs(c.pos.y - y)) <= 1));
      // Made when the wall is touched; gone again once nobody of ours is there.
      if (!foe && atWall) {
        foe = sim.addCreep(`foeGuard${++shown}`, body, 30, 28, "Foe", TARGET);
      } else if (foe && inside.length === 0) {
        sim.creeps.splice(sim.creeps.indexOf(foe), 1);
        foe = undefined;
      }
      if (foe) {
        foe.ticksToLive = 1000;
        const near = ring.map(([x, y]) => ({ x, y, d: Math.min(99, ...inside.map((c) => Math.max(Math.abs(c.pos.x - x), Math.abs(c.pos.y - y)))) })).sort((a, b) => a.d - b.d)[0];
        if (near && near.d <= 6) foe.pos = new SimPos(near.x, near.y, TARGET);
        const hit = inside.filter((c) => c.pos.getRangeTo(foe!) <= 1).sort((a, b) => a.hits - b.hits)[0];
        if (hit) hurt(hit, 750);
      }
      return looks.size >= 2 || Memory.siege === undefined;
    });
    expect(shown, "the fighter came out once").toBe(1);
    expect(fights, "one assault, not two").toBe(1);
    expect(op()?.met?.melee).toBe(750);
    expect(Explain.explain(kernel, "Siege")).toMatch(/counting the defenders met there at tick \d+: 750 a tick from the wall, 0 at range; none of that in sight now/);
  });
});

describe("SiegeProcess: a defender who feeds the towers", () => {
  afterEach(() => {
    refill = false;
  });
  it("does not mistake healed hits for held fire, and gives the drain up once the towers stay full", () => {
    const sim = world({ tower: true, extensions: 100, spawns: 2 });
    sim.addStructure("tower", 34, 32, 1000, TARGET);
    sim.addStructure("tower", 36, 30, 1000, TARGET);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    // Haulers the scout could not count fill each tower up every 25 ticks.
    let posted = 0;
    run(kernel, sim, 4000, () => {
      if (Game.time % 25 === 0) for (const t of sim.structures) if (t.structureType === "tower" && t.pos.roomName === TARGET) t.store!.energy = 1000;
      if (op()?.state === "fight" && op()?.fed) posted++;
      return op()?.state === "leave" || (op()?.state === "wait" && op()?.mode === "drain");
    });
    const notes = sim.notifications.join("\n");
    expect(notes).not.toMatch(/hold their fire/);
    expect(notes, Explain.explain(kernel, "Siege")).toMatch(/refilled about as fast as they fire \(\d+ energy in them \d+ ticks ago, \d+ now\)/);
    expect(posted).toBeGreaterThanOrEqual(300);
    expect(posted).toBeLessThan(400);
    // It is not tried again at the next look: no second set of healers.
    const made = new Set(sim.notifications.filter((n) => /refilled about as fast/.test(n))).size;
    run(kernel, sim, 2200, () => Memory.siege === undefined || /Draining was tried/.test(op()?.why ?? ""));
    expect(new Set(sim.notifications.filter((n) => /refilled about as fast/.test(n))).size).toBe(made);
    expect(Explain.explain(kernel, "Siege")).toMatch(/Draining was tried and given up at tick \d+: the towers were refilled as fast as they fired/);
    expect(sim.structures.filter((x) => x.pos.roomName === TARGET && x.structureType === "tower")).toHaveLength(3);
  });
});

describe("SiegeProcess: boosted", () => {
  const none = SiegeBoosts.service;
  // These are about boosts alone: wearing down from the border is off.
  // These are about boosts alone: wearing down and raiding are off.
  const tuning = Tuning as unknown as Record<string, number | boolean>;
  const ratio = tuning.SIEGE_ATTRITION_RATIO;
  beforeEach(() => {
    tuning.SIEGE_ATTRITION_RATIO = 99;
    tuning.SIEGE_RAID_FALLBACK = false;
  });
  afterEach(() => {
    tuning.SIEGE_ATTRITION_RATIO = ratio;
    tuning.SIEGE_RAID_FALLBACK = true;
    SiegeBoosts.service = none;
    vi.restoreAllMocks();
  });
  // Labs that boost a creep on the third tick it asks, and take boosts off at once.
  function labs(): { boosted: string[]; unboosted: string[]; asked: Record<string, Record<string, number>> } {
    const log = { boosted: [] as string[], unboosted: [] as string[], asked: {} as Record<string, Record<string, number>> };
    const calls: Record<string, number> = {};
    const kindOf: Record<string, string> = { GO: "tough", GHO2: "tough", XGHO2: "tough", ZH: "work", ZH2O: "work", XZH2O: "work", LO: "heal", LHO2: "heal", XLHO2: "heal", KO: "ranged_attack", KHO2: "ranged_attack", XKHO2: "ranged_attack", ZO: "move", ZHO2: "move", XZHO2: "move" };
    SiegeBoosts.service = {
      ready: () => true,
      boost: (creep, compounds) => {
        calls[creep.name] = (calls[creep.name] ?? 0) + 1;
        if (calls[creep.name] < 3) return "working";
        for (const [compound] of Object.entries(compounds)) for (const p of creep.body as unknown as Part[]) if (p.type === kindOf[compound]) p.boost = compound;
        log.boosted.push(creep.name);
        log.asked[creep.name] = compounds;
        return "done";
      },
      unboost: (creep) => {
        for (const p of creep.body as unknown as Part[]) delete p.boost;
        log.unboosted.push(creep.name);
        return "done";
      },
    };
    return log;
  }

  it("stays unboosted while the labs are not ready", () => {
    const sim = world({ tower: true, extensions: 40 }); // 2,300 energy, as at level 6 where labs begin
    sim.addSource(45, 44, TARGET); // two sources: one tower cannot be drained
    sim.addSource(44, 6, TARGET);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    run(kernel, sim, 1500, () => op()?.state === "wait");
    expect(op()?.state).toBe("wait");
    expect(op()?.tier).toBeUndefined();
  });

  it("says which compounds are missing when boosts would do it", () => {
    const sim = world({ tower: true, extensions: 40 }); // 2,300 energy, as at level 6 where labs begin
    sim.addSource(45, 44, TARGET); // two sources: one tower cannot be drained
    sim.addSource(44, 6, TARGET);
    labs();
    vi.spyOn(SiegeBoosts, "stock").mockReturnValue({ XGHO2: 30 });
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    run(kernel, sim, 1500, () => op()?.state === "wait");
    expect(op()?.state).toBe("wait");
    expect(op()?.why, op()?.why).toMatch(/short of/);
  });

  it("boosts the squad at home, wins where bare bodies cannot, and takes the boosts off afterwards", () => {
    const sim = world({ tower: true, extensions: 40 }); // 2,300 energy, as at level 6 where labs begin
    sim.addSource(45, 44, TARGET); // two sources: one tower cannot be drained
    sim.addSource(44, 6, TARGET);
    const log = labs();
    vi.spyOn(SiegeBoosts, "stock").mockReturnValue(new Proxy({}, { get: () => 100_000, ownKeys: () => [], getOwnPropertyDescriptor: () => undefined }) as Record<string, number>);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let tier = 0;
    let unboostedIn = 0;
    let lost = 0;
    let before: string[] = [];
    const took = run(kernel, sim, 5000, () => {
      tier = Math.max(tier, op()?.tier ?? 0);
      const inside = siegeCreeps(sim).filter((c) => c.body.length > 1 && c.pos.roomName === TARGET);
      // The creep that blocks the safe mode is no part of the boosted squad.
      unboostedIn += inside.filter((c) => !(c.body as unknown as Part[]).some((p) => p.boost || p.type === "claim")).length;
      if (op()?.state === "fight") lost += before.filter((n) => sim.creeps.every((c) => c.name !== n)).length;
      before = inside.map((c) => c.name);
      return Memory.siege === undefined;
    });
    expect(tier).toBeGreaterThanOrEqual(1);
    expect(took).toBeLessThan(5000);
    expect(unboostedIn).toBe(0);
    expect(lost).toBe(0);
    expect(log.boosted.length).toBeGreaterThanOrEqual(3);
    expect(log.unboosted.length).toBe(log.boosted.length);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
  });

  it("tells the labs the whole squad's need when it starts to gather, sends no creep to them before they are set, and lets them go at the march", () => {
    const sim = world({ tower: true, extensions: 40 });
    sim.addSource(45, 44, TARGET);
    sim.addSource(44, 6, TARGET);
    const log = labs();
    const told: Array<{ at: number; compounds: Record<string, number>; until: number }> = [];
    const released: number[] = [];
    const asked: number[] = [];
    let setAt = 0;
    const boost = SiegeBoosts.service.boost;
    SiegeBoosts.service.prepare = (_room, compounds, until) => {
      told.push({ at: Game.time, compounds: { ...compounds }, until });
      return true;
    };
    // The labs need 400 ticks from the first word to have it all loaded.
    SiegeBoosts.service.prepared = () => {
      if (told.length > 0 && Game.time >= told[0].at + 400 && !setAt) setAt = Game.time;
      return setAt > 0;
    };
    SiegeBoosts.service.release = () => void released.push(Game.time);
    SiegeBoosts.service.boost = (creep, compounds) => {
      asked.push(Game.time);
      return boost(creep, compounds);
    };
    vi.spyOn(SiegeBoosts, "stock").mockReturnValue(new Proxy({}, { get: () => 100_000, ownKeys: () => [], getOwnPropertyDescriptor: () => undefined }) as Record<string, number>);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let gatherAt = 0;
    let marchAt = 0;
    run(kernel, sim, 3000, () => {
      if (!gatherAt && op()?.state === "gather") gatherAt = Game.time;
      if (!marchAt && op()?.state === "march") marchAt = Game.time;
      return marchAt > 0;
    });
    expect(gatherAt).toBeGreaterThan(0);
    expect(marchAt).toBeGreaterThan(0);
    // Told at once, before the first creep is made.
    expect(told[0].at - gatherAt).toBeLessThanOrEqual(1);
    // The sum of what the creeps were then given one by one.
    const sum: Record<string, number> = {};
    for (const each of Object.values(log.asked)) for (const [c, n] of Object.entries(each)) sum[c] = (sum[c] ?? 0) + n;
    expect(told[0].compounds).toEqual(sum);
    expect(setAt).toBeGreaterThan(0);
    expect(Math.min(...asked)).toBeGreaterThanOrEqual(setAt);
    expect(released).toHaveLength(1);
    expect(marchAt - released[0]).toBeLessThanOrEqual(1);
    expect(op()?.prep).toBeUndefined();
  });

  // The level 5 room of the practice matches, as recorded there, turned
  // so that its north border is the side our squad comes in by.
  function practiceRoom(): Sim {
    const sim = world({ extensions: 240, spawns: 3 });
    sim.structures = sim.structures.filter((x) => x.pos.roomName !== TARGET);
    const room = JSON.parse(readFileSync(new URL("./fixtures/practice-room-level5.json", import.meta.url), "utf8")) as { terrain: string[]; structures: Array<[string, number, number, number, number]>; sources: Array<[number, number]> };
    room.terrain.forEach((row, y) => [...row].forEach((c, x) => c === "1" && sim.walls.add(`${TARGET}:${x},${y}`)));
    for (const [x, y] of room.sources) sim.addSource(x, y, TARGET);
    const controller = sim.remoteControllers.get(TARGET)!;
    controller.level = 5;
    (controller as unknown as { safeModeAvailable: number }).safeModeAvailable = 0;
    for (const [type, x, y, hits, energy] of room.structures) {
      if (type === "controller") {
        controller.pos = new SimPos(x, y, TARGET);
        continue;
      }
      const made = sim.addStructure(type, x, y, energy, TARGET);
      made.hits = hits;
    }
    sim.solid = true;
    return sim;
  }

  // "placed as in the match": where the creeps stood in a practice match
  // six ticks after the wall fell, the ranged fighter on the far side of
  // the gap. It went through last, two tiles behind the nearest healer,
  // and fell to 57% here as it did there before it died.
  it.each(["as they come", "placed as in the match"])("walks on from the first wall of the practice room as one body, %s: under towers that aim at the least healed creep nobody falls below 45%, the ranged fighter not below 80%", (how) => {
    const sim = practiceRoom();
    refill = true;
    aimAt = "exposed";
    labs();
    vi.spyOn(SiegeBoosts, "stock").mockReturnValue(new Proxy({}, { get: () => 100_000, ownKeys: () => [], getOwnPropertyDescriptor: () => undefined }) as Record<string, number>);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const firstWall = (): boolean => sim.structures.some((x) => x.pos.roomName === TARGET && x.structureType === "rampart" && x.pos.x === 3 && x.pos.y === 8);
    let dead = 0;
    let lowest = 1;
    let before: string[] = [];
    let placed = false;
    let fighter = 1;
    const took = run(kernel, sim, 6000, () => {
      const inside = siegeCreeps(sim).filter((c) => c.body.length > 1 && c.pos.roomName === TARGET);
      dead += before.filter((n) => sim.creeps.every((c) => c.name !== n)).length;
      before = inside.map((c) => c.name);
      // From the fall of the first wall on: the walk through the gap,
      // one tile wide, and on to the towers.
      if (how === "placed as in the match" && !firstWall() && !placed) {
        placed = true;
        // Match tick 1,443 of the practice run on b6929d1, turned as the room is.
        const at: Record<string, Array<[number, number]>> = { W: [[2, 7], [4, 9], [2, 9]], H: [[2, 8], [3, 8], [1, 7]], R: [[2, 10]] };
        for (const c of inside) {
          const parts = c.body as unknown as Part[];
          const k = parts.some((q) => q.type === "work") ? "W" : parts.some((q) => q.type === "ranged_attack") ? "R" : "H";
          const t = at[k].shift();
          if (t) c.pos = new SimPos(t[0], t[1], TARGET);
        }
      }
      if (!firstWall()) for (const c of inside) lowest = Math.min(lowest, c.hits / c.hitsMax);
      if (!firstWall() && placed !== (how === "as they come")) for (const c of inside) if ((c.body as unknown as Part[]).some((q) => q.type === "ranged_attack")) fighter = Math.min(fighter, c.hits / c.hitsMax);
      return Memory.siege === undefined;
    });
    aimAt = "nearest";
    refill = false;
    expect(dead).toBe(0);
    expect(took).toBeLessThan(6000);
    // Walking as a string the tail fell to 53% (2,671 of 5,000); held
    // together only after a jam, to 68%.
    // With the set order through the gap (change 0221) this world's
    // figures are lower than without it, 71% and 50% against 78% and
    // 71%: a wrecker strays to the side on the open ground past the gap.
    // The practice matches, which have defenders, rate the order better
    // (the walk in clean in three runs of four against none), and they
    // decide. These bounds only guard against a collapse.
    expect(lowest).toBeGreaterThan(how === "as they come" ? 0.65 : 0.45);
    expect(fighter, "the ranged fighter").toBeGreaterThan(0.8);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
  });

  // The way out. In eleven deaths of four practice runs five were the
  // last creep to leave: the healers reached the way out first and went
  // home, and whoever was last walked out alone under the towers.
  it("pulls back from deep inside the practice room without losing the last creep to leave", () => {
    const sim = practiceRoom();
    refill = true;
    aimAt = "exposed";
    labs();
    vi.spyOn(SiegeBoosts, "stock").mockReturnValue(new Proxy({}, { get: () => 100_000, ownKeys: () => [], getOwnPropertyDescriptor: () => undefined }) as Record<string, number>);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let called = 0;
    let dead = 0;
    let lowest = 1;
    let before: string[] = [];
    let out = 0;
    run(kernel, sim, 6000, () => {
      const mine = siegeCreeps(sim).filter((c) => c.body.length > 1 && !c.body.some((p) => ((p as { type?: string }).type ?? p) === "claim"));
      const inside = mine.filter((c) => c.pos.roomName === TARGET);
      const o = op();
      // Called back once every creep is deep inside, at the first tower.
      if (!called && o?.brain && inside.length >= 7 && inside.length === mine.length && inside.every((c) => c.pos.x >= 12)) {
        o.brain.retreating = "called back for the test";
        called = Game.time;
      }
      if (called) {
        dead += before.filter((n) => sim.creeps.every((c) => c.name !== n)).length;
        for (const c of inside) lowest = Math.min(lowest, c.hits / c.hitsMax);
        if (inside.length === 0 && !out) out = Game.time;
      }
      before = mine.map((c) => c.name);
      return Memory.siege === undefined || (called > 0 && (out > 0 || Game.time - called > 150));
    });
    aimAt = "nearest";
    refill = false;
    expect(called, "the squad got deep inside").toBeGreaterThan(0);
    expect(out, "and everybody came out").toBeGreaterThan(0);
    expect(dead, "nobody died on the way out").toBe(0);
    // 36% before the healers went last, 56% while a wrecker could still
    // get ahead of them, 71% now.
    expect(lowest).toBeGreaterThan(0.6);
  });

  // Where practice matches had the squad a few ticks into the work, each
  // time with one wrecker of three at the wall for a hundred ticks or
  // more. Match tiles turned as the room is.
  const SPOTS: Record<string, Record<string, Array<[number, number]>>> = {
    // One wrecker at the wall, one a step along it, one in the strip by
    // the border behind the ranged fighter, a healer behind that.
    "one a step along the wall, one in the strip behind the fighter": { W: [[1, 5], [2, 9], [2, 10]], H: [[1, 4], [1, 9], [1, 8]], R: [[1, 6]] },
    // Two wreckers in the strip changing places every tick, the healer
    // behind them: 216 ticks for the wall.
    "two in the strip with a healer behind them": { W: [[1, 6], [2, 9], [1, 5]], H: [[1, 8], [1, 9], [1, 4]], R: [[1, 10]] },
    // A second entry further along the border: a file in the strip,
    // wreckers first, every healer behind. Nobody worked for 320 ticks.
    "a file in the strip, wreckers first and every healer behind": { W: [[1, 14], [1, 15], [1, 16]], H: [[1, 17], [1, 18], [1, 19]], R: [[1, 20]] },
  };
  it.each(Object.keys(SPOTS))("sets all three wreckers to work in the practice room, placed as in a match where one of three worked (%s), and takes it without loss", (which) => {
    const sim = practiceRoom();
    refill = true;
    labs();
    vi.spyOn(SiegeBoosts, "stock").mockReturnValue(new Proxy({}, { get: () => 100_000, ownKeys: () => [], getOwnPropertyDescriptor: () => undefined }) as Record<string, number>);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const kind = (c: SimCreep): string => ((c.body as unknown as Part[]).some((q) => q.type === "work") ? "W" : (c.body as unknown as Part[]).some((q) => q.type === "ranged_attack") ? "R" : "H");
    const firstWall = (): SimStructure | undefined => sim.structures.find((x) => x.pos.roomName === TARGET && x.structureType === "rampart" && x.pos.x === 3 && x.pos.y === 8);
    let dead = 0;
    let placed = 0;
    let fell = 0;
    let changed = false;
    let before: string[] = [];
    const took = run(kernel, sim, 6000, () => {
      const inside = siegeCreeps(sim).filter((c) => c.body.length > 1 && c.pos.roomName === TARGET);
      if (!placed && (firstWall()?.hits ?? 300_000) < 290_000) {
        placed = Game.time;
        const spots: Record<string, Array<[number, number]>> = JSON.parse(JSON.stringify(SPOTS[which])) as Record<string, Array<[number, number]>>;
        for (const c of inside) {
          const at = spots[kind(c)].shift();
          if (at) c.pos = new SimPos(at[0], at[1], TARGET);
        }
      }
      if (placed && !fell && !firstWall()) fell = Game.time;
      if (!fell && (op()?.brain?.log ?? []).some((t) => /changing the way in/.test(t))) changed = true;
      dead += before.filter((n) => sim.creeps.every((c) => c.name !== n)).length;
      before = inside.map((c) => c.name);
      return Memory.siege === undefined;
    });
    refill = false;
    expect(placed).toBeGreaterThan(0);
    expect(changed).toBe(false);
    // 300,000 hits against three boosted wreckers and a ranged fighter:
    // about 40 ticks, and up to 20 to walk there. One wrecker alone
    // needs over 100.
    expect(fell - placed).toBeLessThan(70);
    expect(dead).toBe(0);
    expect(took).toBeLessThan(6000);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
  });
});

describe("SiegeProcess: a nuke of ours in flight", () => {
  it("keeps every creep out of the room at landing, then walks in and finishes", () => {
    const sim = world();
    const kernel = boot(sim);
    run(kernel, sim, 5);
    const at = Game.time + 1750;
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time, nuke: { at, x: 20, y: 20 } } } };
    run(kernel, sim, 60);
    expect(op()?.state).toBe("wait");
    expect(op()?.why).toMatch(/our nuke lands/);
    let inside = -1;
    let who = "";
    let early = false;
    const took = run(kernel, sim, 4000, () => {
      const there = sim.creeps.filter((c) => c.my && c.pos.roomName === TARGET);
      if (Game.time <= at && there.some((c) => c.body.length > 1)) early = true;
      if (Game.time === at) {
        inside = there.length;
        who = there.map((c) => `${c.name} ${c.body.length} ${JSON.stringify(c.memory)} ${c.pos.x},${c.pos.y} ${op()?.state} ${op()?.why}`).join("; ");
        for (const c of there) c.hits = 0; // the landing kills every creep in the room
      }
      return Memory.siege === undefined;
    });
    expect(inside, who).toBe(0);
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(4000);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && x.structureType === "spawn")).toBe(false);
    expect(Game.time).toBeGreaterThan(at);
    expect(early).toBe(false);
  });
});

describe("SiegeProcess: pulling back and going in again", () => {
  it("heals next door after a defender it had not seen, comes back with more ranged fighters and wins", () => {
    const sim = world({ tower: true, extensions: 100, spawns: 2 });
    sim.structures.find((x) => x.structureType === "rampart" && x.pos.roomName === TARGET)!.hits = 400_000;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    // Once the wreckers are at the wall a big melee creep steps out
    // beside them and hits whoever of ours is next to it.
    let foe: SimCreep | undefined;
    let first = { w: 0, h: 0, r: 0 };
    let most = 0;
    const states: string[] = [];
    const took = run(kernel, sim, 6000, () => {
      const o = op();
      if (o && states[states.length - 1] !== o.state) states.push(o.state);
      most = Math.max(most, o?.squad?.r ?? 0);
      const wreckers = sim.creeps.filter((c) => c.my && c.pos.roomName === TARGET && c.body.some((p) => p.type === "work"));
      if (!foe && o?.state === "fight" && wreckers.some((c) => c.pos.getRangeTo(new SimPos(30, 30, TARGET)) <= 1)) {
        foe = sim.addCreep("foeBrute", [...Array<string>(25).fill("attack"), ...Array<string>(25).fill("move")], 30, 31, "Foe", TARGET);
        first = { ...o.squad! };
      }
      if (foe && sim.creeps.includes(foe)) {
        foe.ticksToLive = 1000;
        // Healed from behind its wall by something the scout cannot count:
        // one ranged fighter cannot kill it, three can.
        foe.hits = Math.min(foe.hitsMax, foe.hits + 190);
        const near = sim.creeps.filter((c) => c.my && c.pos.roomName === TARGET && c.pos.getRangeTo(foe!) <= 1).sort((a, b) => a.hits - b.hits)[0];
        if (near) hurt(near, 25 * 30);
      }
      return Memory.siege === undefined;
    });
    expect(sim.notifications.join("\n"), Explain.explain(kernel, "Siege")).toMatch(/the squad pulled back: .* goes in again/);
    expect(most, JSON.stringify(first)).toBeGreaterThan(first.r);
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(6000);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"))).toBe(false);
    expect(states.filter((x) => x === "fight").length).toBeGreaterThanOrEqual(2);
    // The squad walks through the border; it does not stand on it.
    expect(sim.bounces.length, sim.bounces.slice(0, 5).join("; ")).toBeLessThan(20);
  });
});

describe("SiegeProcess: a joint siege, two walls", () => {
  it("leaves the wall the ally stands at to the ally and breaks the other first", () => {
    const sim = world();
    const near = sim.structures.find((x) => x.structureType === "rampart" && x.pos.roomName === TARGET)!;
    near.hits = 60_000;
    sim.addStructure("spawn", 30, 40, 300, TARGET);
    const far = sim.addStructure("rampart", 30, 40, 0, TARGET);
    far.hits = 60_000;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Conduct.league("Friend");
    SiegeTargets.add(TARGET, "ally", "Friend");
    const guest = sim.addCreep("friendWrecker", ["work", "move"], 29, 31, "Friend", TARGET);
    let first = "";
    run(kernel, sim, 4000, () => {
      guest.ticksToLive = 1000;
      if (!first && far.hits < 60_000) first = "far";
      if (!first && near.hits < 60_000) first = "near";
      return first !== "";
    });
    expect(first, Explain.explain(kernel, "Siege")).toBe("far");
  });
});

describe("SiegeProcess: the goal claim, after the room is beaten", () => {
  const tuning = Tuning as unknown as Record<string, number>;
  const saved = { look: tuning.SIEGE_HOLD_LOOK_TICKS, retry: tuning.SIEGE_RETRY_TICKS };
  beforeEach(() => {
    tuning.SIEGE_HOLD_LOOK_TICKS = 200;
    tuning.SIEGE_RETRY_TICKS = 200;
  });
  afterEach(() => {
    tuning.SIEGE_HOLD_LOOK_TICKS = saved.look;
    tuning.SIEGE_RETRY_TICKS = saved.retry;
  });

  it("keeps watch, stops a rebuilder with a pair, and says when the controller is free", () => {
    const sim = world();
    const kernel = boot(sim);
    run(kernel, sim, 5);
    SiegeTargets.add(TARGET, "claim");
    const gone = (): boolean => !sim.structures.some((x) => x.structureType === "spawn" && x.pos.roomName === TARGET);
    expect(run(kernel, sim, 3000, gone)).toBeLessThan(3000);
    // Beaten, but still on the list: the squad goes home and the room is watched.
    run(kernel, sim, 1500, () => op()?.state === "wait" && /beaten/.test(op()!.why));
    expect(op()?.why, Explain.explain(kernel, "Siege")).toMatch(/beaten: no tower or spawn. Level 3; .* free in about 35000 ticks/);
    expect(SiegeTargets.has(TARGET)).toBe(true);
    expect(siegeCreeps(sim).filter((c) => c.body.length > 1)).toHaveLength(0);
    // The owner sends a builder: a pair comes and kills it, and goes home.
    const builder = sim.addCreep("foeBuilder", ["work", "carry", "move", "move"], 30, 31, "Foe", TARGET);
    run(kernel, sim, 1500, () => {
      builder.ticksToLive = 1000;
      return builder.hits <= 0 || !sim.creeps.includes(builder);
    });
    expect(sim.attacks.some((x) => x.endsWith(">foeBuilder")), Explain.explain(kernel, "Siege")).toBe(true);
    expect(sim.notifications.join("\n")).toMatch(/Foe is rebuilding there/);
    run(kernel, sim, 1500, () => op()?.state === "wait" && siegeCreeps(sim).filter((c) => c.body.length > 1).length === 0);
    expect(op()?.state).toBe("wait");
    // The controller falls to level 0: told, and off the list.
    const c = sim.remoteControllers.get(TARGET)!;
    c.owner = undefined;
    c.level = 0;
    run(kernel, sim, 1500, () => Memory.siege === undefined);
    expect(Memory.siege).toBeUndefined();
    expect(sim.notifications.join("\n")).toMatch(/its controller is free/);
    expect(kernel.lastTick.crashed).toBe(0);
  });
});

describe("SiegeProcess: somebody else's nuke in flight", () => {
  it("fights on while it is far off, is out of the room when it lands, and goes back in", () => {
    const sim = world();
    sim.structures.find((x) => x.structureType === "rampart" && x.pos.roomName === TARGET)!.hits = 700_000;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const room = sim.roomOf(TARGET) as { find: (t: number) => unknown[] };
    const find = room.find.bind(room);
    let lands = 0;
    room.find = (t: number) => (t === FIND_NUKES ? (lands >= Game.time ? [{ timeToLand: lands - Game.time, pos: new SimPos(20, 20, TARGET) }] : []) : find(t));
    const inRoom = (): SimCreep[] => sim.creeps.filter((c) => c.my && c.pos.roomName === TARGET);
    // Seen once the squad is at the wall, 300 ticks before it lands.
    run(kernel, sim, 3000, () => op()?.state === "fight" && inRoom().some((c) => c.body.some((p) => p.type === "work") && c.pos.getRangeTo(new SimPos(30, 30, TARGET)) <= 1));
    lands = Game.time + 300;
    run(kernel, sim, 150);
    expect(inRoom().length, "still fighting with 150 ticks to go").toBeGreaterThan(0);
    let inside = -1;
    const took = run(kernel, sim, 4000, () => {
      if (Game.time === lands) {
        inside = inRoom().length;
        for (const c of inRoom()) c.hits = 0;
      }
      return Memory.siege === undefined;
    });
    expect(inside, Explain.explain(kernel, "Siege")).toBe(0);
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(4000);
    expect(sim.structures.some((x) => x.pos.roomName === TARGET && x.structureType === "spawn")).toBe(false);
    expect(sim.notifications.join("\n")).toMatch(/a nuke lands there at tick/);
  });
});

describe("SiegeProcess: a joint siege with an ally", () => {
  it("walks in at the agreed tick, not before, and heals the ally's creep", () => {
    const sim = world();
    sim.structures.find((x) => x.structureType === "rampart" && x.pos.roomName === TARGET)!.hits = 60_000;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Conduct.league("Friend");
    const start = Game.time + 1600;
    expect(SiegeTargets.add(TARGET, "ally", "Friend", start)).toMatch(/Start agreed for tick/);
    expect(SiegeTargets.add("W20S20", "ally", "Friend", Game.time - 5)).toMatch(/Refused/);
    const guest = sim.addCreep("friendWrecker", ["work", "work", "tough", "tough", "tough", "tough", "move", "move"], 29, 31, "Friend", TARGET);
    guest.hits = 300;
    run(kernel, sim, 60, () => {
      guest.ticksToLive = 1000;
      return false;
    });
    expect(op()?.why).toMatch(/joint siege with Friend starts at tick/);
    let note = "";
    let early = false;
    let mended = false;
    let best = guest.hits;
    const took = run(kernel, sim, 5000, () => {
      if (Game.time < start && sim.creeps.some((c) => c.my && c.body.length > 1 && c.pos.roomName === TARGET)) early = true;
      // Hurt while waiting next door: mended there by the squad's healers.
      const waiting = siegeCreeps(sim).filter((c) => c.pos.roomName === "W23S27" && c.body.some((p) => p.type === "work"));
      if (Game.time === start - 100 && waiting[0]) waiting[0].hits -= 200;
      if (Game.time === start - 40) mended = waiting.length > 0 && waiting.every((c) => c.hits === c.hitsMax);
      guest.ticksToLive = 1000; // the ally keeps its creep there
      if (op()?.brought) note = op()!.brought!;
      best = Math.max(best, guest.hits);
      return Memory.siege === undefined;
    });
    expect(early).toBe(false);
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(5000);
    expect(Game.time).toBeGreaterThan(start);
    expect(mended, "a creep hurt while waiting next door was healed there").toBe(true);
    expect(best, "the ally's creep was healed").toBeGreaterThan(300);
    // The ally's one creep has no ranged part; no tower fires there.
    expect(note).toBe("the ally has no ranged fighter there, so the squad brings 0 more healer(s) and 1 more ranged fighter(s)");
    expect(sim.notifications.join("\n")).toContain(note);
    expect(sim.attacks.filter((x) => x.includes("friendWrecker"))).toHaveLength(0);
  });
});

describe("SiegeProcess: an error in the siege code", () => {
  it("calls the squad home, recycles it, tells the owner and takes the room off the list", () => {
    const sim = world({ tower: true });
    sim.structures.find((x) => x.structureType === "rampart" && x.pos.roomName === TARGET)!.hits = 900_000;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const real = SiegeScan.scan;
    let broke = 0;
    let inside = 0;
    try {
      const took = run(kernel, sim, 6000, () => {
        const there = sim.creeps.filter((c) => c.my && c.memory.siege === TARGET && c.pos.roomName === TARGET && c.body.length > 1).length;
        if (!broke && op()?.state === "fight" && there >= 3) {
          broke = Game.time;
          inside = there;
          (SiegeScan as unknown as { scan: () => never }).scan = () => {
            throw new Error("made up for the test");
          };
        }
        return Memory.siege === undefined;
      });
      expect(broke).toBeGreaterThan(0);
      expect(inside).toBeGreaterThanOrEqual(3);
      expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(6000);
    } finally {
      (SiegeScan as unknown as { scan: typeof real }).scan = real;
    }
    const notes = sim.notifications.filter((n) => /stopped by an error in the siege code/.test(n));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/made up for the test/);
    expect(siegeCreeps(sim)).toHaveLength(0);
    expect(Memory.siege).toBeUndefined();
    // The rest of the colony went on: the kernel did not lose the process.
    expect(Explain.explain(kernel, "Siege")).toMatch(/No siege is running/);
  });
});

describe("SiegeProcess: a joint siege the ally leaves", () => {
  it("comes home whole and takes the room off the list once the ally's creeps are gone", () => {
    const sim = world({ tower: true });
    sim.structures.find((x) => x.structureType === "rampart" && x.pos.roomName === TARGET)!.hits = 900_000;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Conduct.league("Friend");
    expect(SiegeTargets.add(TARGET, "ally", "Friend")).not.toMatch(/Refused/);
    const guest = sim.addCreep("friendWrecker", ["work", "work", "tough", "tough", "move", "move"], 29, 31, "Friend", TARGET);
    let fought = 0;
    let made = 0;
    let home = -1;
    const took = run(kernel, sim, 6000, () => {
      if (sim.creeps.includes(guest)) guest.ticksToLive = 1000;
      if (op()?.mate && op()?.state === "fight") fought++; // fighting ticks since our squad first saw the ally there
      made = Math.max(made, siegeCreeps(sim).filter((c) => c.body.length > 1).length);
      // The ally pulls out a while into the fight.
      if (fought === 30 && sim.creeps.includes(guest)) sim.creeps.splice(sim.creeps.indexOf(guest), 1);
      if (op()?.state === "leave" && home < 0) home = siegeCreeps(sim).filter((c) => c.body.length > 1).length;
      return Memory.siege === undefined;
    });
    expect(took, Explain.explain(kernel, "Siege")).toBeLessThan(6000);
    expect(fought).toBeGreaterThanOrEqual(30 + 195);
    expect(fought).toBeLessThan(30 + 200 + 30);
    expect(sim.notifications.join("\n")).toMatch(/no creep of Friend has been in the room for 200 ticks/);
    expect(made).toBeGreaterThan(0);
    expect(home, "nobody was lost").toBe(made);
    expect(Memory.siege).toBeUndefined();
  });
});

describe("SiegeProcess: war of attrition", () => {
  afterEach(() => {
    holdFire = false;
    refill = false;
  });
  // A level 6 home cannot stand at the tower, and two sources feed it,
  // so it cannot be drained by standing there either.
  const setup = (): { sim: Sim; kernel: Kernel } => {
    const sim = world({ tower: true, extensions: 40, sources: 2 });
    const kernel = boot(sim);
    run(kernel, sim, 5);
    SiegeTargets.add(TARGET);
    return { sim, kernel };
  };

  it("probes with TOUGH, then bounces a self-healing creep that the tower cannot kill", () => {
    refill = true;
    const { sim, kernel } = setup();
    run(kernel, sim, 1500, () => op()?.attr?.phase === "run");
    expect(op()?.state, op()?.why).toBe("attrit");
    expect(op()?.attr?.towers).toBe(1);
    expect(siegeCreeps(sim).some((c) => c.body.some((p) => p.type === "tough") && !c.body.some((p) => p.type === "heal")) || sim.notifications.join("\n").includes("wearing down started")).toBe(true);
    const [tough, heal, move] = op()!.attr!.body;
    expect(heal * 24).toBeGreaterThanOrEqual(150 * 1.1);
    expect((tough + heal + move) * 100).toBeGreaterThanOrEqual(250);
    let inside = 0;
    let both = 0;
    run(kernel, sim, 2500, () => {
      const b = siegeCreeps(sim).filter((c) => c.body.some((p) => p.type === "heal"));
      if (b.some((c) => c.pos.roomName === TARGET)) inside++;
      if (b.length > 0) both++;
      return false;
    });
    const a = op()!.attr!;
    expect(a.theirs, op()?.why).toBeGreaterThan(3000);
    // What the defender spent against what we did.
    expect(a.theirs / op()!.spent).toBeGreaterThan(0.5);
    expect(inside).toBeGreaterThan(500);
    expect(sim.notifications.join("\n")).not.toMatch(/wearing down ended/);
    expect(kernel.lastTick.crashed).toBe(0);
    void both;
  });

  it("ends for the price of a probe when the defender does not fire at the border", () => {
    holdFire = true;
    const { sim, kernel } = setup();
    run(kernel, sim, 2500, () => sim.notifications.join("\n").includes("wearing down ended"));
    expect(sim.notifications.join("\n")).toMatch(/does not fire at a creep on its border/);
    expect(op()!.spent).toBeLessThan(100);
    expect(siegeCreeps(sim).some((c) => c.body.some((p) => p.type === "heal"))).toBe(false);
  });

  // Seen in self-play: the bouncers died eight times sooner than planned
  // and the bounce ran on at 6 of our energy for 1 of the defender's.
  it("stops when it costs more than it takes, and does not start again", () => {
    refill = true;
    const { sim, kernel } = setup();
    run(kernel, sim, 1500, () => op()?.attr?.phase === "run");
    expect(op()?.state, op()?.why).toBe("attrit");
    // Something the plan did not count kills every bouncer on arrival.
    const made = new Set<string>();
    run(kernel, sim, 6000, () => {
      for (const c of siegeCreeps(sim).filter((b) => b.body.some((p) => p.type === "heal"))) {
        made.add(c.name);
        if (c.pos.roomName === TARGET) hurt(c, 100_000);
      }
      return sim.notifications.join("\n").includes("wearing down ended");
    });
    expect(sim.notifications.join("\n"), op()?.why).toMatch(/wearing down costs more than it takes/);
    expect(made.size).toBeLessThanOrEqual(4);
    // The siege goes on by other means, but not by this one.
    let again = false;
    run(kernel, sim, 3000, () => {
      if (op()?.state === "attrit") again = true;
      return false;
    });
    expect(again, op()?.why).toBe(false);
    expect(op()?.noAttrit?.until).toBeGreaterThan(Game.time);
  });

  it("stops when the defender stops paying", () => {
    refill = true;
    const { sim, kernel } = setup();
    run(kernel, sim, 3000, () => (op()?.attr?.theirs ?? 0) > 500);
    holdFire = true;
    run(kernel, sim, 2000, () => sim.notifications.join("\n").includes("wearing down ended"));
    expect(sim.notifications.join("\n")).toMatch(/stopped paying/);
  });
});

describe("SiegeProcess: raiding a named player's outposts", () => {
  const OUTPOST = "W23S26";
  const setup = (guard?: "melee" | "ranged"): { sim: Sim; kernel: Kernel } => {
    const sim = world({ tower: true, extensions: 20 });
    sim.addRoom(OUTPOST);
    sim.addCreep("foeMiner", ["work", "work", "work", "work", "work", "move"], 30, 30, "Foe", OUTPOST);
    sim.addCreep("foeHauler", ["carry", "carry", "move", "move"], 32, 30, "Foe", OUTPOST);
    sim.addCreep("friendMiner", ["work", "work", "move"], 31, 31, "Friend", OUTPOST);
    sim.addCreep("strangerHauler", ["carry", "move"], 31, 29, "Stranger", OUTPOST);
    if (guard) sim.addCreep("foeGuard", guard === "ranged" ? [...Array<string>(14).fill("ranged_attack"), ...Array<string>(14).fill("move")] : [...Array<string>(10).fill("attack"), ...Array<string>(10).fill("move")], 29, 30, "Foe", OUTPOST);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Conduct.league("Friend");
    SiegeTargets.add(TARGET, "outposts");
    return { sim, kernel };
  };
  const alive = (sim: Sim, name: string): boolean => sim.creeps.some((c) => c.name === name && c.hits > 0);

  it("kills the named player's miner and hauler, and touches nobody else", () => {
    const { sim, kernel } = setup();
    let inTarget = 0;
    run(kernel, sim, 4000, () => {
      inTarget += siegeCreeps(sim).filter((c) => c.body.length > 1 && c.pos.roomName === TARGET).length;
      return !alive(sim, "foeMiner") && !alive(sim, "foeHauler") && (op()?.raid?.theirs ?? 0) >= 750;
    });
    expect(alive(sim, "foeMiner"), `${op()?.state} ${op()?.why}`).toBe(false);
    expect(alive(sim, "foeHauler")).toBe(false);
    // Killed by the raiders, not by old age; and the others outlive them.
    expect(Game.time).toBeLessThan(1400);
    expect(sim.attacks.filter((a) => />foeMiner/.test(a)).length).toBeGreaterThan(0);
    expect(alive(sim, "friendMiner")).toBe(true);
    expect(alive(sim, "strangerHauler")).toBe(true);
    expect(sim.attacks.filter((a) => /friendMiner|strangerHauler/.test(a))).toHaveLength(0);
    expect(op()!.raid!.theirs).toBe(750); // 550 for the miner, 200 for the hauler, each counted once
    // Never more than the pair, and never into the towered room itself.
    expect(siegeCreeps(sim).filter((c) => c.body.length > 1).length).toBeLessThanOrEqual(2);
    expect(inTarget).toBe(0);
    // With nothing left to hit, they go home and the raid rests.
    run(kernel, sim, 1500, () => op()?.state === "wait");
    expect(op()?.state, op()?.why).toBe("wait");
    expect(sim.notifications.join("\n")).toMatch(/raid on the outposts ended/);
    expect(kernel.lastTick.crashed).toBe(0);
  });

  it("acts only as a pair: a raider left alone walks home and does not go out again alone", () => {
    const { sim, kernel } = setup();
    // The second raider is lost as the pair first arrives.
    let lost = "";
    let alone = 0; // ticks one raider stood in the outpost without the other
    let wentHome = false;
    let pairAgain = false;
    run(kernel, sim, 4000, () => {
      const raiders = siegeCreeps(sim).filter((c) => c.body.length > 1);
      const out = raiders.filter((c) => c.pos.roomName === OUTPOST);
      if (!lost && out.length === 2) {
        lost = out[1].name;
        out[1].hits = 0;
        sim.creeps.splice(sim.creeps.indexOf(out[1]), 1);
        return false;
      }
      if (lost) {
        // Two ticks to turn around are allowed.
        if (raiders.length === 1 && out.length === 1 && Game.time > 0) alone++;
        if (raiders.length === 1 && raiders[0].pos.roomName === HOME) wentHome = true;
        if (wentHome && out.length === 2) pairAgain = true;
      }
      // It ends with the pair out again, or with the raid called off as
      // not worth a third raider.
      return pairAgain || (wentHome && op()?.state === "wait");
    });
    expect(lost, `${op()?.state} ${op()?.why}`).not.toBe("");
    expect(wentHome, `${op()?.state} ${op()?.why}`).toBe(true);
    expect(pairAgain || op()?.state === "wait", `${op()?.state} ${op()?.why}`).toBe(true);
    expect(alone).toBeLessThan(60); // the walk out of the room, no more
  });

  it("raids the outposts by itself when the named room cannot be taken", () => {
    const sim = world({ tower: true, extensions: 20, sources: 2 });
    sim.addRoom(OUTPOST);
    sim.addCreep("foeMiner", ["work", "work", "work", "work", "work", "move"], 30, 30, "Foe", OUTPOST);
    const kernel = boot(sim);
    run(kernel, sim, 5);
    SiegeTargets.add(TARGET); // goal "threat"
    let inTarget = 0;
    run(kernel, sim, 3000, () => {
      inTarget += siegeCreeps(sim).filter((c) => c.body.length > 1 && c.pos.roomName === TARGET).length;
      return (op()?.raid?.theirs ?? 0) >= 550;
    });
    expect(op()?.raid?.theirs, `${op()?.state} ${op()?.why}`).toBe(550);
    expect(inTarget).toBe(0);
    expect(sim.notifications.join("\n")).toMatch(/A pair of raiders goes for its outposts meanwhile/);
  });

  it("leaves a room where another player's creep hits them, and hits nobody back", () => {
    const { sim, kernel } = setup();
    sim.addCreep("strangerGuard", ["attack", "attack", "move", "move"], 29, 34, "Stranger", OUTPOST);
    run(kernel, sim, 4000, () => {
      // The stranger's guard strikes any raider that comes within 3.
      const guard = sim.creeps.find((c) => c.name === "strangerGuard");
      for (const c of siegeCreeps(sim)) if (guard && c.pos.roomName === OUTPOST && c.pos.getRangeTo(guard) <= 3) c.hits -= 60;
      return op()?.raid?.avoid[OUTPOST] !== undefined;
    });
    expect(op()?.raid?.avoid[OUTPOST], `${op()?.state} ${op()?.why}`).toBeGreaterThan(Game.time + 4000);
    expect(sim.attacks.filter((a) => /stranger|friend/.test(a))).toHaveLength(0);
    expect(sim.notifications.join("\n")).toMatch(/a creep that is not Foe's hit them/);
  });

  it("keeps a guard that can only strike from close at arm's length, and shoots it first", () => {
    const { sim, kernel } = setup("melee");
    let closest = 99;
    let order = "";
    run(kernel, sim, 4000, () => {
      const guard = sim.creeps.find((c) => c.name === "foeGuard" && c.hits > 0);
      if (guard) for (const c of siegeCreeps(sim)) if (c.pos.roomName === OUTPOST) closest = Math.min(closest, c.pos.getRangeTo(guard));
      if (!order && !alive(sim, "foeGuard")) order = alive(sim, "foeMiner") ? "guard first" : "miner first";
      return !alive(sim, "foeGuard") && !alive(sim, "foeMiner");
    });
    expect(order).toBe("guard first");
    expect(closest).toBe(3);
    expect(Game.time).toBeLessThan(1400);
  });

  it("leaves a room whose guard shoots further and harder than the pair, without a shot", () => {
    const { sim, kernel } = setup("ranged");
    run(kernel, sim, 4000, () => op()?.state === "wait");
    expect(op()?.state, op()?.why).toBe("wait");
    expect(sim.attacks.filter((a) => />foe/.test(a))).toHaveLength(0);
    expect(op()!.raid!.theirs).toBe(2800); // the guard the defender had to pay for
  });
});

describe("SiegeProcess.lacks", () => {
  const map = { towers: [{ x: 25, y: 25 }] } as unknown as Parameters<typeof SiegeProcess.lacks>[1];
  it("asks for nothing when the ally is not there, or has ranged fighters and enough healing", () => {
    expect(SiegeProcess.lacks([], map, 300)).toEqual({ h: 0, r: 0, why: "" });
    expect(SiegeProcess.lacks([{ x: 25, y: 30, heal: 50, ranged: 5 }], map, 300)).toEqual({ h: 0, r: 0, why: "" });
  });
  it("brings one ranged fighter when the ally has none", () => {
    expect(SiegeProcess.lacks([{ x: 25, y: 30, heal: 50, ranged: 0 }], map, 300)).toMatchObject({ h: 0, r: 1 });
  });
  it("brings healers for the gap between tower fire and the ally's healing, two at most", () => {
    // 600 from one tower at range 5; 25 HEAL mend 300.
    expect(SiegeProcess.lacks([{ x: 25, y: 30, heal: 25, ranged: 1 }], map, 300)).toMatchObject({ h: 1, r: 0 });
    expect(SiegeProcess.lacks([{ x: 25, y: 30, heal: 0, ranged: 1 }], map, 100)).toMatchObject({ h: 2, r: 0 });
  });
});

describe("SiegeProcess.decide", () => {
  it("says no during safe mode and names the ticks left", () => {
    const sim = world();
    const room = sim.roomOf(TARGET) as Room;
    const facts = { ...SiegeScan.scan(room), safeMode: 5000 };
    const d = SiegeProcess.decide(facts, 1300, 1000);
    expect(d.go).toBe(false);
    expect(d.why).toContain("5000");
  });

  it("takes one spare healer along", () => {
    const sim = world();
    const d = SiegeProcess.decide(SiegeScan.scan(sim.roomOf(TARGET) as Room), 1300, 1000);
    expect(d.go, d.why).toBe(true);
    expect(d.squad!.h).toBeGreaterThanOrEqual(1);
    expect(d.cost).toBeGreaterThan(0);
  });

  // Seen in self-play: mates resting on the first tiles inside the
  // meeting room shut the door on the last two for 900 ticks.
  it("has creeps resting in the doorway of the meeting room walk on when a mate keeps arriving on its border", () => {
    const sim = world();
    const moved: string[] = [];
    const creep = (name: string, x: number, y: number, roomName: string, task?: object): Creep =>
      ({ name, pos: { x, y, roomName }, memory: { task }, moveTo: (_: unknown, o: { range: number; maxRooms: number }) => moved.push(`${name}:${o.range}:${o.maxRooms}`) }) as unknown as Creep;
    (globalThis as unknown as { RoomPosition: unknown }).RoomPosition ??= class { constructor(public x: number, public y: number, public roomName: string) {} };
    const squad = (shutOut: [number, number, string]): Creep[] => [creep("shutOut", ...shutOut, { t: "travel" }), creep("inDoor", 8, 48, "W1N1"), creep("deep", 8, 40, "W1N1"), creep("farAlong", 30, 48, "W1N1"), creep("walking", 9, 48, "W1N1", { t: "travel" })];
    // Walking in: on the border tile once. Nobody moves for that.
    SiegeProcess.clearDoor(squad([7, 49, "W1N1"]), "W1N1");
    expect(moved).toEqual([]);
    // Carried out and back: on the border tile again three ticks later.
    sim.time += 1;
    SiegeProcess.clearDoor(squad([7, 0, "W1N2"]), "W1N1");
    sim.time += 2;
    SiegeProcess.clearDoor(squad([7, 49, "W1N1"]), "W1N1");
    // Only the mate resting in the doorway: not one deep in the room, far
    // along the border, or still walking.
    expect(moved).toEqual([`inDoor:${24 - Tuning.SIEGE_MEET_DEPTH}:1`]);
  });

  it("counts the defenders the scout saw: their blows at the wall, their shots, their mending", () => {
    const sim = world({ tower: true, sources: 1 });
    sim.addCreep("foeMelee", [...Array<string>(10).fill("attack"), ...Array<string>(10).fill("move")], 31, 31, "Foe", TARGET);
    sim.addCreep("foeArcher", [...Array<string>(5).fill("ranged_attack"), ...Array<string>(5).fill("move")], 32, 31, "Foe", TARGET);
    sim.addCreep("foeBuilder", ["work", "work", "work", "carry", "move"], 31, 32, "Foe", TARGET);
    sim.addCreep("passerby", [...Array<string>(10).fill("attack"), ...Array<string>(10).fill("move")], 10, 10, "Stranger", TARGET);
    const facts = SiegeScan.scan(sim.roomOf(TARGET) as Room);
    expect(facts.defenders.map((u) => u.id).length).toBe(2);
    expect(facts.builders).toBe(1);
    expect(facts.map).toMatchObject({ melee: 300, shots: 50, repair: 300, armed: 2 });
    // Mending is limited by energy: 100 hits for each, and a room with
    // one source and nothing stored earns 10 a tick.
    for (let i = 0; i < 6; i++) sim.addCreep(`foeWorker${i}`, ["work", "work", "work", "work", "work", "carry", "move"], 20 + i, 40, "Foe", TARGET);
    const counted = SiegeScan.scan(sim.roomOf(TARGET) as Room);
    expect(counted.map.repair).toBe(1000);
    // A squad that stood at the wall knows what it really got back, and
    // that is believed over the count for as long as the defenders met are.
    const measured = (op: object): number | undefined => (SiegeProcess.prototype as unknown as { measured(op: object, f: typeof counted): typeof counted }).measured(op, counted).map.repair;
    expect(measured({})).toBe(1000);
    expect(measured({ mended: { at: sim.time, hits: 0 } })).toBeUndefined();
    expect(measured({ mended: { at: sim.time, hits: 250 } })).toBe(250);
    expect(measured({ mended: { at: sim.time - Tuning.SIEGE_MET_TICKS, hits: 0 } })).toBe(1000);
    for (let i = 0; i < 6; i++) sim.creeps.splice(sim.creeps.findIndex((c) => c.name === `foeWorker${i}`), 1);
    // The same room with and without them: more damage to heal, so more healers.
    const bare = SiegeProcess.decide({ ...facts, defenders: [], map: { ...facts.map, melee: 0, shots: 0, armed: 0, repair: 0 } }, 5600, 1000, 2);
    const held = SiegeProcess.decide(facts, 5600, 1000, 2);
    expect(bare.go, bare.why).toBe(true);
    expect(held.go ? held.squad!.h : 99, held.why).toBeGreaterThan(bare.squad!.h);
  });

  it("does not go where the defenders' blows are more than the squad can heal", () => {
    const sim = world({ tower: true });
    for (let i = 0; i < 2; i++) sim.addCreep(`foeMelee${i}`, [...Array<string>(25).fill("attack"), ...Array<string>(25).fill("move")], 31, 31 + i, "Foe", TARGET);
    const d = SiegeProcess.decide(SiegeScan.scan(sim.roomOf(TARGET) as Room), 5600, 1000, 2);
    expect(d.go).toBe(false);
    expect(d.why).toMatch(/not possible|played ahead/);
  });
});

// STRESS: not a test of behaviour; prints how sieges of walled rooms go.
describe.runIf(!!process.env.STRESS)("stress", () => {
  afterEach(() => { refill = false; aimAt = "nearest"; });
  const cases: { name: string; ring: "wall" | "rampart"; hits: number; towers: number; ext: number; aim: "nearest" | "healers" | "weakest"; refill: boolean }[] = [];
  for (const ring of ["wall", "rampart"] as const) for (const towers of [1, 2, 3]) for (const ext of [60, 100]) for (const aim of ["nearest", "weakest"] as const) cases.push({ name: `${ring} t${towers} e${ext} ${aim}`, ring, hits: 300_000, towers, ext, aim, refill: true });
  it.each(cases)("$name", (k) => {
    const sim = world({ extensions: k.ext, spawns: 2 });
    for (let x = 26; x <= 38; x++) for (let y = 26; y <= 34; y++) if (x === 26 || x === 38 || y === 26 || y === 34) sim.addStructure(k.ring === "wall" ? "constructedWall" : "rampart", x, y, 0, TARGET).hits = k.hits;
    const spots = [[34, 30], [32, 28], [32, 32]];
    for (let i = 0; i < k.towers; i++) sim.addStructure("tower", spots[i][0], spots[i][1], 1000, TARGET);
    refill = k.refill; aimAt = k.aim;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    let made = 0; const names = new Set<string>(); const states: string[] = []; let whyWait = "";
    const took = run(kernel, sim, 9000, () => {
      for (const c of siegeCreeps(sim)) if (c.body.length > 1) names.add(c.name);
      const o = op(); if (o && states[states.length - 1] !== `${o.state}${o.mode ? ":" + o.mode : ""}`) states.push(`${o.state}${o.mode ? ":" + o.mode : ""}`);
      if (o?.state === "wait") whyWait = o.why;
      made = names.size;
      return Memory.siege === undefined || (o?.state === "wait" && Game.time > 600);
    });
    const won = !sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"));
    console.error(`STRESS ${k.name}: ${won ? "WON" : "no"} in ${took} made ${made} spent ${op()?.spent ?? "-"} states ${states.join(">").slice(0, 160)} ${won ? "" : whyWait.slice(0, 200)} | ${sim.notifications.filter((n) => /withdrew|pulled back|error/.test(n)).join(" | ").slice(0, 300)}`);
  });
});

// STRESS 2: a melee defender who stands in the ring of ramparts wherever
// our wreckers are, seen by the scout ("early") or coming out of hiding
// once they are at the wall ("late"). Prints; asserts nothing.
describe.runIf(!!process.env.STRESS2)("stress2", () => {
  afterEach(() => { refill = false; });
  const cases: { name: string; when: "early" | "late"; attack: number; towers: number }[] = [];
  for (const when of ["early", "late"] as const) for (const attack of [10, 25]) for (const towers of [0, 1]) cases.push({ name: `${when} a${attack} t${towers}`, when, attack, towers });
  it.each(cases)("$name", (k) => {
    const sim = world({ extensions: Number(process.env.EXT ?? 100), spawns: Number(process.env.SPAWNS ?? 2) });
    const ring: [number, number][] = [];
    for (let x = 26; x <= 38; x++) for (let y = 26; y <= 34; y++) if (x === 26 || x === 38 || y === 26 || y === 34) ring.push([x, y]);
    for (const [x, y] of ring) sim.addStructure("rampart", x, y, 0, TARGET).hits = 300_000;
    if (k.towers) sim.addStructure("tower", 34, 30, 1000, TARGET);
    refill = true;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const body = [...Array<string>(k.attack).fill("attack"), ...Array<string>(k.attack).fill("move")];
    let foe: SimCreep | undefined = k.when === "early" ? sim.addCreep("foeGuard", body, 26, 30, "Foe", TARGET) : undefined;
    const names = new Set<string>(); const states: string[] = []; let lost = 0; let last = "";
    const where = new Map<string, string>(); const waits = new Set<number>();
    const took = run(kernel, sim, 12000, () => {
      const mine = siegeCreeps(sim).filter((c) => c.body.length > 1);
      for (const c of mine) names.add(c.name);
      const o = op(); if (o && states[states.length - 1] !== o.state) states.push(o.state);
      if (o) last = o.why;
      const inside = mine.filter((c) => c.pos.roomName === TARGET);
      const wreckers = inside.filter((c) => c.body.some((p) => p.type === "work"));
      const tiles = ring.filter(([x, y]) => sim.structures.some((st) => st.structureType === "rampart" && st.pos.roomName === TARGET && st.pos.x === x && st.pos.y === y));
      if (!foe && k.when === "late" && Game.time > 100 && wreckers.some((w) => tiles.some(([x, y]) => Math.max(Math.abs(w.pos.x - x), Math.abs(w.pos.y - y)) <= 1))) foe = sim.addCreep("foeGuard", body, 30, 28, "Foe", TARGET);
      if (foe && sim.creeps.includes(foe)) {
        foe.ticksToLive = 1000;
        // It stands in the rampart nearest to one of ours and strikes.
        const near = tiles.map(([x, y]) => ({ x, y, d: Math.min(99, ...inside.map((c) => Math.max(Math.abs(c.pos.x - x), Math.abs(c.pos.y - y)))) })).sort((a, b) => a.d - b.d)[0];
        if (near && near.d <= 6) foe.pos = new SimPos(near.x, near.y, TARGET);
        const hit = inside.filter((c) => c.pos.getRangeTo(foe!) <= 1).sort((a, b) => a.hits - b.hits)[0];
        if (hit) hurt(hit, k.attack * 30);
      }
      for (const c of mine) where.set(c.name, c.pos.roomName);
      if (foe && !sim.creeps.includes(foe) && k.when === "late") { foe = undefined; } // it comes out again next time
      if (o?.state === "wait") waits.add(o.since);
      return Memory.siege === undefined || waits.size >= Number(process.env.WAITS ?? 1);
    });
    const won = !sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"));
    console.error(`STRESS2 ${k.name}: ${won ? "WON" : "no"} in ${took} made ${names.size} LOST ${lost} spent ${op()?.spent ?? "-"} states ${states.join(">").slice(0, 120)} | ${won ? "" : last.slice(0, 260)} | ${sim.notifications.filter((n) => /withdrew|pulled back|error/.test(n)).map((n) => n.slice(16, 200)).join(" | ").slice(0, 420)}`);
  });
});

// STRESS 3: two rings of wall, the tower aiming at healers, a ranged
// defender in the inner ring. Prints; asserts nothing.
describe.runIf(!!process.env.STRESS3)("stress3", () => {
  afterEach(() => { refill = false; aimAt = "nearest"; });
  const cases: { name: string; rings: number; aim: "nearest" | "healers" | "weakest"; ranged: number; towers: number }[] = [];
  for (const rings of [1, 2]) for (const aim of ["nearest", "healers"] as const) for (const ranged of [0, 10]) for (const towers of [0, 1]) cases.push({ name: `r${rings} ${aim} ra${ranged} t${towers}`, rings, aim, ranged, towers });
  it.each(cases)("$name", (k) => {
    const sim = world({ extensions: Number(process.env.EXT ?? 100), spawns: Number(process.env.SPAWNS ?? 2) });
    const ring = (x0: number, y0: number, x1: number, y1: number, type: string): [number, number][] => {
      const out: [number, number][] = [];
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (x === x0 || x === x1 || y === y0 || y === y1) { out.push([x, y]); sim.addStructure(type, x, y, 0, TARGET).hits = 300_000; }
      return out;
    };
    const inner = ring(27, 27, 37, 33, "rampart");
    if (k.rings === 2) ring(24, 24, 40, 36, "constructedWall");
    if (k.towers) sim.addStructure("tower", 34, 30, 1000, TARGET);
    refill = true; aimAt = k.aim;
    const kernel = boot(sim);
    run(kernel, sim, 5);
    Memory.siege = { targets: { [TARGET]: { goal: "threat", at: Game.time } } };
    const foe = k.ranged ? sim.addCreep("foeArcher", [...Array<string>(k.ranged).fill("ranged_attack"), ...Array<string>(k.ranged).fill("move")], 27, 30, "Foe", TARGET) : undefined;
    const names = new Set<string>(); const states: string[] = []; let lost = 0; let last = "";
    const where = new Map<string, string>(); const waits = new Set<number>();
    const took = run(kernel, sim, 12000, () => {
      const mine = siegeCreeps(sim).filter((c) => c.body.length > 1);
      for (const c of mine) names.add(c.name);
      const o = op(); if (o && states[states.length - 1] !== o.state) states.push(o.state);
      if (o) last = o.why;
      const inside = mine.filter((c) => c.pos.roomName === TARGET);
      if (foe && sim.creeps.includes(foe)) {
        foe.ticksToLive = 1000;
        const tiles = inner.filter(([x, y]) => sim.structures.some((st) => st.structureType === "rampart" && st.pos.roomName === TARGET && st.pos.x === x && st.pos.y === y));
        const near = tiles.map(([x, y]) => ({ x, y, d: Math.min(99, ...inside.map((c) => Math.max(Math.abs(c.pos.x - x), Math.abs(c.pos.y - y)))) })).sort((a, b) => a.d - b.d)[0];
        if (near && near.d <= 8) foe.pos = new SimPos(near.x, near.y, TARGET);
        const hit = inside.filter((c) => c.pos.getRangeTo(foe) <= 3).sort((a, b) => a.hits - b.hits)[0];
        if (hit) hurt(hit, k.ranged * 10);
      }
      for (const c of mine) where.set(c.name, c.pos.roomName);
      if (o?.state === "wait") waits.add(o.since);
      return Memory.siege === undefined || waits.size >= 1;
    });
    const won = !sim.structures.some((x) => x.pos.roomName === TARGET && (x.structureType === "tower" || x.structureType === "spawn"));
    console.error(`STRESS3 ${k.name}: ${won ? "WON" : "no"} in ${took} made ${names.size} LOST ${lost} spent ${op()?.spent ?? "-"} states ${states.join(">").slice(0, 120)} | ${won ? "" : last.slice(0, 230)} | ${sim.notifications.filter((n) => /withdrew|pulled back|error/.test(n)).map((n) => n.slice(16, 170)).join(" | ").slice(0, 380)}`);
  });
});
