import { describe, expect, it } from "vitest";
import { Battle, BattleSim, Orders } from "../../src/combat/BattleSim";
import { Arsenal } from "../../src/siege/Arsenal";
import { Drain } from "../../src/siege/Drain";
import { SiegeMap } from "../../src/siege/EntryScore";
import { SiegeFacts } from "../../src/siege/SiegeScan";
import { SiegeSim } from "../../src/siege/SiegeSim";
import { SquadBrain } from "../../src/siege/SquadBrain";

// An open room with towers near the middle and nothing else.
function facts(towers: number, stored: number, sources = 2): SiegeFacts {
  const at = [{ x: 25, y: 25 }, { x: 26, y: 25 }, { x: 25, y: 26 }, { x: 26, y: 26 }, { x: 24, y: 25 }, { x: 25, y: 24 }].slice(0, towers);
  const map: SiegeMap = { walkable: () => true, barriers: [], solid: at.map((t) => ({ ...t })), towers: at, vital: at.map((t) => ({ ...t, type: "tower", hits: 3000 })), spawns: 0 };
  return { room: "W1N1", owner: "Other", level: 7, map, towerEnergy: towers * 1000, stored, sources, safeMode: 0, safeModes: 0, safeModeCooldown: 0, controllerOpen: false, powerOn: false, powerCreeps: 0, defenders: [], builders: 0, strongest: 0, weakest: 0 };
}

describe("Drain.plan", () => {
  it("refuses when the towers spend no more than the sources bring in", () => {
    const p = Drain.plan(facts(1, 0), Arsenal.of(5600, 0));
    expect(p.ok).toBe(false);
    expect(p.why).toMatch(/never ends/);
  });

  it("plans a block at the edge, where each tower does its least", () => {
    const p = Drain.plan(facts(3, 5000), Arsenal.of(5600, 0));
    expect(p.ok, p.why).toBe(true);
    expect(p.damage).toBe(450);
    expect(p.tiles).toHaveLength(4);
    expect(p.healers).toBeGreaterThanOrEqual(2);
    expect(p.healers).toBeLessThanOrEqual(4);
    // 8,000 energy at 30 - 20 a tick.
    expect(p.ticks).toBe(800);
    expect(p.waves).toBe(1);
  });

  it("refuses when too much is stored", () => {
    const p = Drain.plan(facts(3, 500_000), Arsenal.of(5600, 0));
    expect(p.ok).toBe(false);
    expect(p.why).toMatch(/waves of healers/);
  });

  it("refuses when the healers are too small for the edge", () => {
    const p = Drain.plan(facts(6, 1000), Arsenal.of(1300, 0));
    expect(p.ok).toBe(false);
  });
});

describe("draining in the battle model", () => {
  it("empties three towers without losing a healer", () => {
    const f = facts(3, 0, 0);
    const arsenal = Arsenal.of(5600, 0);
    const p = Drain.plan(f, arsenal);
    expect(p.ok, p.why).toBe(true);
    const battle: Battle = {
      units: SiegeSim.squad(arsenal, { wreckers: 0, healers: p.healers!, ranged: 0 }, p.retreat!),
      towers: f.map.towers.map((t) => ({ side: 0 as const, x: t.x, y: t.y, energy: 1000 })),
      ramparts: {},
    };
    const state = SquadBrain.start();
    const brain = SquadBrain.policy({ ways: [], drain: p.tiles, retreat: p.retreat!, minHealers: 1 }, state);
    const defender = SiegeSim.defender();
    let ticks = 0;
    while (ticks < 400 && battle.towers.some((t) => (t.energy ?? 0) >= 10)) {
      BattleSim.step(battle, [defender, brain as (b: Battle, side: 0 | 1) => Orders]);
      ticks++;
    }
    expect(battle.towers.every((t) => (t.energy ?? 0) < 10)).toBe(true);
    expect(ticks).toBeLessThanOrEqual(110);
    expect(battle.units.filter((u) => u.side === 1)).toHaveLength(p.healers!);
    expect(state.retreating).toBeUndefined();
  });
});
