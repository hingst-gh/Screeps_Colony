import { describe, expect, it } from "vitest";
import "../helpers/sim";
import { Battle, BattleSim, Order, Policy, Unit } from "../../src/combat/BattleSim";
import { DefencePlan } from "../../src/combat/DefencePlan";
import { Playbooks } from "../../src/combat/Playbooks";

const unit = (id: string, side: 0 | 1, x: number, y: number, body: Unit["body"]): Unit => ({ id, side, x, y, body, hits: body.length * 100 });
const idle: Policy = () => ({ units: {}, towers: [] });

describe("battle model", () => {
  it("loses body parts from the front", () => {
    const u = unit("a", 0, 10, 10, ["tough", "attack", "attack", "move"]);
    u.hits = 150;
    expect(BattleSim.parts(u, "attack")).toBe(1);
    expect(BattleSim.parts(u, "move")).toBe(1);
  });
  it("lets a creep move, shoot and heal in one tick, but not strike and heal", () => {
    const hybrid = unit("h", 0, 10, 10, ["tough", "ranged", "attack", "move", "heal"]);
    hybrid.hits = 400;
    const foe = unit("f", 1, 11, 10, ["tough", "tough", "tough", "tough", "tough", "move"]);
    const battle: Battle = { units: [hybrid, foe], towers: [], ramparts: {} };
    const all: Policy = (_b, side) => ({ units: (side === 0 ? { h: { move: { x: 10, y: 5 }, ranged: "f", attack: "f", heal: "h" } } : {}) as Record<string, Order>, towers: [] });
    BattleSim.step(battle, [all, idle]);
    expect(hybrid.y).toBe(9);
    expect(hybrid.hits).toBe(412);
    expect(foe.hits).toBe(590); // the shot landed, the strike gave way to healing
  });
  it("lands damage and healing together, and a rampart shields who stands on it", () => {
    const a = unit("a", 0, 10, 10, ["ranged", "ranged", "move"]);
    const b = unit("b", 1, 12, 10, ["ranged", "move", "heal"]);
    const battle: Battle = { units: [a, b], towers: [], ramparts: { [10 * 50 + 10]: { side: 0, hits: 1000 } } };
    const p: Policy = (_x, side) => ({ units: (side === 0 ? { a: { ranged: "b" } } : { b: { ranged: "a", heal: "b" } }) as Record<string, Order>, towers: [] });
    BattleSim.step(battle, [p, p]);
    expect(a.hits).toBe(300);
    expect(battle.ramparts[510].hits).toBe(990);
    expect(b.hits).toBe(292); // 20 damage, 12 healed
  });
  it("gives towers 600 up close and 150 far away", () => {
    expect(BattleSim.towerDamage(3)).toBe(600);
    expect(BattleSim.towerDamage(12)).toBe(390);
    expect(BattleSim.towerDamage(30)).toBe(150);
  });
  it("holds fire when healing outdoes everything that can reach", () => {
    const d = unit("d", 0, 10, 10, ["ranged", "move"]);
    const tank = unit("t", 1, 12, 10, ["tough", "move", "heal", "heal"]);
    expect(Playbooks.focus({ units: [d, tank], towers: [], ramparts: {} }, 0)).toBeUndefined();
    expect(Playbooks.focus({ units: [d, tank], towers: [{ side: 0, x: 10, y: 8 }], ramparts: {} }, 0)?.id).toBe("t");
  });
});

describe("choosing defenders by playing the fight", () => {
  const wrecker = { work: 12, attack: 0, ranged: 0, heal: 0 };
  it("needs nobody against a lone wall-breaker the tower can kill", () => {
    const c = DefencePlan.choose([wrecker], 4, 1300, [8], 300000);
    expect(c.wins).toBe(true);
    expect(c.melee + c.ranged).toBe(0);
  });
  it("adds defenders until the healed force dies before the wall does", () => {
    const raid = [wrecker, wrecker, wrecker, { work: 0, attack: 0, ranged: 0, heal: 17 }, { work: 0, attack: 0, ranged: 0, heal: 6 }, { work: 0, attack: 0, ranged: 0, heal: 6 }];
    const alone = BattleSim.run(DefencePlan.battle(raid, 0, 0, 1300, [20], 150000), [Playbooks.garrison, Playbooks.enemy("siege")], 150, true);
    expect(alone.breached).toBe(true);
    const c = DefencePlan.choose(raid, 4, 1300, [20], 150000);
    expect(c.melee + c.ranged).toBeGreaterThan(0);
    expect(c.wins).toBe(true);
  });
  it("stands a squad that only shoots and heals two deep, so that full-size defenders kill four of them and none are wasted on eight", () => {
    // Sim Lab, level 8: creeps of 15 RANGED_ATTACK, 15 HEAL and 10 TOUGH, all tier 3.
    const one = { attack: 0, ranged: 60, work: 0, heal: 60, hits: 5000, tough: 1000, soak: 0.3 };
    const towers = [10, 11, 12, 13, 14, 21];
    const play = (n: number, ranged: number) => BattleSim.run(DefencePlan.battle(Array(n).fill(one), 0, ranged, 12900, towers, 10_000_000), [Playbooks.garrison, Playbooks.enemy("siege")], 150, true);
    expect(play(4, 12).winner).toBe(0);
    // Seen: twelve could not hurt eight, and 173,300 energy of defenders killed nobody.
    expect(play(8, 12).lost[1]).toBe(0);
    const c = DefencePlan.choose(Array(8).fill(one), 4, 12900, towers, 10_000_000);
    expect(c.wins).toBe(false);
    expect(c.melee + c.ranged).toBe(0);
  });
  it("says so when no mix can win", () => {
    const raid = Array(6).fill({ work: 20, attack: 0, ranged: 0, heal: 0 }).concat(Array(4).fill({ work: 0, attack: 0, ranged: 0, heal: 25 }));
    const c = DefencePlan.choose(raid, 2, 550, [18], 20000);
    expect(c.wins).toBe(false);
    expect(c.text).toContain("no mix");
  });
});

import { Habits } from "../../src/combat/Habits";

describe("the record of how a player's fighters behave", () => {
  const at = (x: number, hits = 1) => ({ id: "e", x, y: 10, hits, reach: 3 });
  it("believes nothing before enough is seen, then names the habit", () => {
    const record: HabitMemory = {};
    for (let i = 0; i < 10; i++) Habits.tally(record, at(20), at(20), [{ x: 15, y: 10 }]);
    expect(Habits.read(record).habit).toBeUndefined();
    for (let i = 0; i < 15; i++) Habits.tally(record, at(20), at(20), [{ x: 15, y: 10 }]);
    expect(Habits.read(record).habit).toBe("hold");
    for (let i = 0; i < 40; i++) Habits.tally(record, at(20), at(19), [{ x: 15, y: 10 }]);
    expect(Habits.read(record).habit).toBe("chase");
  });
  it("tells backing off in reach from running when hurt, and ignores far creeps", () => {
    const record: HabitMemory = {};
    Habits.tally(record, at(18), at(19), [{ x: 15, y: 10 }]);
    expect(record.k).toBe(1);
    for (let i = 0; i < 3; i++) Habits.tally(record, at(18, 0.4), at(19, 0.4), [{ x: 15, y: 10 }]);
    expect(Habits.read(record).retreatAt).toBe(0.4);
    Habits.tally(record, at(40), at(41), [{ x: 15, y: 10 }]);
    expect((record.h ?? 0) + (record.c ?? 0) + (record.k ?? 0)).toBe(1);
  });
});

import { Boosts } from "../../src/combat/Boosts";

describe("boosted parts", () => {
  it("counts a boosted part at its worth", () => {
    const body = [
      { type: "heal", hits: 100, boost: "XLHO2" },
      { type: "heal", hits: 100 },
      { type: "heal", hits: 0, boost: "XLHO2" },
      { type: "work", hits: 100, boost: "ZH2O" },
      { type: "work", hits: 100, boost: "XGH2O" },
    ];
    expect(Boosts.parts(body, "heal")).toBe(5);
    expect(Boosts.parts(body, "work")).toBe(4);
    expect(Boosts.any(body)).toBe(true);
  });
  it("models a creep worth more parts than a body holds", () => {
    const u = DefencePlan.raider({ work: 75, attack: 0, ranged: 0, heal: 0, hits: 5000 }, "w", 10, 10);
    expect(BattleSim.parts(u, "work")).toBe(75);
    expect(u.body.length).toBe(50);
  });
});
describe("battle model: boosts, tower energy, repair and age", () => {
  it("lets a boosted TOUGH part take only its share of the damage", () => {
    // Ten TOUGH at 0.3 soak 3,333 damage for 1,000 health.
    const body: Unit["body"] = [...Array(10).fill("tough"), ...Array(10).fill("heal"), ...Array(5).fill("move")];
    const u = unit("a", 1, 10, 10, body);
    u.tough = 0.3;
    expect(BattleSim.taken(u, 1000)).toBeCloseTo(300);
    expect(BattleSim.taken(u, 3600)).toBeCloseTo(1000 + (3600 - 1000 / 0.3));
    // Once the TOUGH parts are gone, damage lands in full.
    u.hits = 1500;
    expect(BattleSim.taken(u, 400)).toBe(400);
    // A half-broken front part soaks only what it has left.
    u.hits = 2450;
    expect(BattleSim.taken(u, 100)).toBeCloseTo(30);
    // Unboosted creeps are untouched by all this.
    expect(BattleSim.taken(unit("b", 1, 1, 1, ["tough", "move"]), 150)).toBe(150);
  });
  it("counts a boost for one kind of part only", () => {
    const u = unit("a", 1, 10, 10, ["work", "heal", "move"]);
    u.boost = { work: 4 };
    expect(BattleSim.parts(u, "work")).toBe(4);
    expect(BattleSim.parts(u, "heal")).toBe(1);
    expect(BattleSim.parts(u, "move")).toBe(1);
  });
  it("silences a tower that runs out of energy, and lets haulers keep it going", () => {
    const foe = unit("f", 1, 10, 15, Array(40).fill("tough") as Unit["body"]);
    const shoot: Policy = (_b, side) => ({ units: {}, towers: side === 0 ? ["f"] : [] });
    const dry: Battle = { units: [{ ...foe }], towers: [{ side: 0, x: 10, y: 10, energy: 30 }], ramparts: {} };
    for (let i = 0; i < 6; i++) BattleSim.step(dry, [shoot, idle]);
    expect(dry.units[0].hits).toBe(4000 - 3 * 600);
    expect(dry.towers[0].energy).toBe(0);
    // Five energy a tick pays for a shot every other tick.
    const fed: Battle = { units: [{ ...foe }], towers: [{ side: 0, x: 10, y: 10, energy: 0, refill: 5 }], ramparts: {} };
    for (let i = 0; i < 6; i++) BattleSim.step(fed, [shoot, idle]);
    expect(fed.units[0].hits).toBe(4000 - 3 * 600);
    // The caller's towers are not changed by a run.
    const start: Battle = { units: [{ ...foe }], towers: [{ side: 0, x: 10, y: 10, energy: 30 }], ramparts: {} };
    BattleSim.run(start, [shoot, idle], 6);
    expect(start.towers[0].energy).toBe(30);
  });
  it("repairs a rampart with towers and WORK parts, up to its limit", () => {
    expect(BattleSim.towerRepair(4)).toBe(800);
    expect(BattleSim.towerRepair(20)).toBe(200);
    const key = 10 * 50 + 10;
    const builder = unit("b", 0, 10, 8, ["work", "work", "work", "move"]);
    const wrecker = unit("w", 1, 10, 11, [...Array(10).fill("work"), "move"] as Unit["body"]);
    const battle: Battle = { units: [builder, wrecker], towers: [{ side: 0, x: 10, y: 6, energy: 1000 }], ramparts: { [key]: { side: 0, hits: 10000 } }, rampartMax: 10500 };
    const theirs: Policy = () => ({ units: { w: { wreck: key } }, towers: [] });
    const p: Policy = () => ({ units: { b: { mend: key } }, towers: [undefined], repairs: [key] });
    BattleSim.step(battle, [p, theirs]);
    // 500 wrecked, 800 from the tower and 300 from the builder, capped.
    expect(battle.ramparts[key].hits).toBe(10500);
    expect(battle.towers[0].energy).toBe(990);
    // Without the tower the builder alone falls behind.
    const alone: Policy = () => ({ units: { b: { mend: key } }, towers: [] });
    BattleSim.step(battle, [alone, theirs]);
    expect(battle.ramparts[key].hits).toBe(10500 - 500 + 300);
  });
  it("removes a creep whose life has run out", () => {
    const old = unit("o", 1, 10, 10, ["work", "move"]);
    old.life = 3;
    const out = BattleSim.run({ units: [old, unit("d", 0, 30, 30, ["move"])], towers: [], ramparts: {} }, [idle, idle], 10);
    expect(out.ticks).toBe(3);
    expect(out.winner).toBe(0);
  });
  it("strikes back when struck hand to hand, but not from or onto a rampart", () => {
    const a = unit("a", 0, 10, 10, ["attack", "attack", "move", "move"]);
    const b = unit("b", 1, 11, 10, ["attack", "attack", "attack", "move"]);
    const strike: Policy = (_b, side) => ({ units: (side === 0 ? { a: { attack: "b" } } : {}) as Record<string, Order>, towers: [] });
    const open: Battle = { units: [{ ...a }, { ...b }], towers: [], ramparts: {} };
    BattleSim.step(open, [strike, idle]);
    expect(open.units[1].hits).toBe(400 - 60);
    expect(open.units[0].hits).toBe(400 - 90); // b did not attack, and still hit back
    const onRampart: Battle = { units: [{ ...a }, { ...b }], towers: [], ramparts: { [10 * 50 + 10]: { side: 0, hits: 1000 } } };
    BattleSim.step(onRampart, [strike, idle]);
    expect(onRampart.units[0].hits).toBe(400);
    expect(onRampart.units[1].hits).toBe(340);
  });
  it("mass attacks everything in reach by distance, sparing who stands on a rampart", () => {
    const m = unit("m", 1, 10, 10, [...Array(10).fill("ranged"), "move"] as Unit["body"]);
    const near = unit("n", 0, 11, 10, ["move"]);
    const mid = unit("d", 0, 12, 10, ["move", "move"]);
    const far = unit("f", 0, 13, 10, ["move", "move"]);
    const covered = unit("c", 0, 10, 12, ["move", "move"]);
    const key = 10 * 50 + 12;
    const battle: Battle = { units: [m, near, mid, far, covered], towers: [], ramparts: { [key]: { side: 0, hits: 1000 } } };
    const mass: Policy = (_b, side) => ({ units: (side === 1 ? { m: { mass: true, ranged: "f" } } : {}) as Record<string, Order>, towers: [] });
    BattleSim.step(battle, [idle, mass]);
    // 100 beside it kills a one-part blocker in a tick.
    expect(battle.units.some((u) => u.id === "n")).toBe(false);
    expect(mid.hits).toBe(200 - 40);
    expect(far.hits).toBe(200 - 10); // no single shot on top
    expect(covered.hits).toBe(200);
    expect(battle.ramparts[key].hits).toBe(1000 - 40);
  });
});
