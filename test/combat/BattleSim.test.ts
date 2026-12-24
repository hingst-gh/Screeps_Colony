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
