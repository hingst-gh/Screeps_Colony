import { describe, expect, it } from "vitest";
import { Battle, Unit } from "../../src/combat/BattleSim";
import { Arsenal } from "../../src/siege/Arsenal";
import { SiegeSim } from "../../src/siege/SiegeSim";
import { SquadPlan, WayIn } from "../../src/siege/SquadBrain";

// A wall along x = 25 with the defender to the east. Our squad comes
// from the west.
const key = (x: number, y: number): number => x * 50 + y;
function wallLine(hits: number): Battle["ramparts"] {
  const r: Battle["ramparts"] = {};
  for (let y = 1; y <= 48; y++) r[key(25, y)] = { side: 0, hits };
  return r;
}
const way = (y: number): WayIn => ({
  wall: key(25, y),
  stand: [{ x: 24, y: y - 1 }, { x: 24, y }, { x: 24, y: y + 1 }],
  support: [{ x: 23, y: y - 1 }, { x: 23, y }, { x: 23, y: y + 1 }, { x: 23, y: y - 2 }, { x: 23, y: y + 2 }],
});
const retreat = { x: 2, y: 25 };
const towers = (...at: Array<[number, number]>): Battle["towers"] => at.map(([x, y]) => ({ side: 0 as const, x, y }));
const fullHealth = (units: Unit[]): boolean => units.every((u) => u.hits === u.body.length * 100);

describe("siege squad in the battle model", () => {
  it("breaks a wall under one tower without losing a creep", () => {
    const arsenal = Arsenal.of(5600, 0);
    const battle: Battle = { units: SiegeSim.squad(arsenal, { wreckers: 3, healers: 4, ranged: 1 }, { x: 6, y: 25 }), towers: towers([35, 25]), ramparts: wallLine(300_000) };
    const plan: SquadPlan = { ways: [way(25)], retreat, minHealers: 2 };
    const { outcome, state } = SiegeSim.play(battle, plan, SiegeSim.defender(), 400);
    expect(state.done).toBe(true);
    expect(outcome.left[1]).toBe(8);
    expect(outcome.lost[1]).toBe(0);
    expect(outcome.ticks).toBeLessThan(150); // 300,000 at 3,750 a tick, plus the walk
  });

  it("withdraws from fire it cannot heal, with every creep alive", () => {
    const arsenal = Arsenal.of(5600, 0);
    const battle: Battle = { units: SiegeSim.squad(arsenal, { wreckers: 3, healers: 3, ranged: 1 }, { x: 6, y: 25 }), towers: towers([28, 24], [28, 25], [28, 26], [29, 25]), ramparts: wallLine(3_000_000) };
    const { outcome, state } = SiegeSim.play(battle, { ways: [way(25)], retreat, minHealers: 2 }, SiegeSim.defender(), 400);
    expect(state.done).toBeUndefined();
    expect(state.retreating).toMatch(/healing has been below/);
    expect(outcome.left[1]).toBe(7);
  });

  it("a boosted squad stands under six towers where the same squad without boosts leaves", () => {
    const six = towers([28, 23], [28, 24], [28, 25], [28, 26], [28, 27], [29, 25]);
    const count = { wreckers: 3, healers: 3, ranged: 1 };
    const plain = SiegeSim.play({ units: SiegeSim.squad(Arsenal.of(12900, 0), count, { x: 6, y: 25 }), towers: six, ramparts: wallLine(5_000_000) }, { ways: [way(25)], retreat }, SiegeSim.defender(), 600);
    expect(plain.state.done).toBeUndefined();
    const boosted = SiegeSim.play({ units: SiegeSim.squad(Arsenal.of(12900, 3), count, { x: 6, y: 25 }), towers: six, ramparts: wallLine(5_000_000) }, { ways: [way(25)], retreat }, SiegeSim.defender(), 600);
    expect(boosted.state.done).toBe(true);
    expect(boosted.outcome.left[1]).toBe(7);
  });

  it("changes to the other way in when the towers repair the first as fast as it breaks", () => {
    const arsenal = Arsenal.of(2300, 0); // three wreckers of 15 WORK: 2,250 a tick
    const battle: Battle = { units: SiegeSim.squad(arsenal, { wreckers: 3, healers: 3, ranged: 1 }, { x: 6, y: 10 }), towers: towers([27, 9], [27, 10], [27, 11]), ramparts: wallLine(200_000), rampartMax: 200_000 };
    const plan: SquadPlan = { ways: [way(10), way(40)], retreat: { x: 2, y: 25 } };
    // Towers that only repair: they mend the wall at y = 10 by 2,400 a
    // tick, and reach the one at y = 40 with far less.
    const { state } = SiegeSim.play(battle, plan, () => ({ units: {}, towers: [], repairs: [key(25, 10), key(25, 10), key(25, 10)] }), 600);
    expect(state.log.join("\n")).toMatch(/changing the way in/);
    expect(state.way).toBe(1);
    expect(state.done).toBe(true);
  });

  it("shoots a blocker that steps into the open, and keeps its healers in place when a decoy runs", () => {
    const arsenal = Arsenal.of(5600, 0);
    const blocker: Unit = { id: "blocker", side: 0, x: 26, y: 22, body: ["move"], hits: 100 };
    const battle: Battle = { units: [...SiegeSim.squad(arsenal, { wreckers: 3, healers: 3, ranged: 1 }, { x: 22, y: 25 }), blocker], towers: [], ramparts: wallLine(100_000) };
    // The wall at 25,22 is already open, and the blocker walks into it.
    delete battle.ramparts[key(25, 22)];
    const walkIn = (b: Battle): ReturnType<ReturnType<typeof SiegeSim.defender>> => ({ units: b.units.some((u) => u.id === "blocker") ? { blocker: { move: { x: 10, y: 22 } } } : {}, towers: [] });
    const { state, battle: end } = SiegeSim.play(battle, { ways: [way(25)], retreat }, walkIn, 60);
    expect(end.units.some((u) => u.id === "blocker")).toBe(false);
    expect(state.done).toBe(true);
    // Healers ended on their support tiles, not trailing after anyone.
    for (const h of end.units.filter((u) => u.id.startsWith("healer"))) expect(h.x).toBe(23);
    expect(fullHealth(end.units)).toBe(true);
  });

  it("holds against a defender who fires at one healer the whole time, boosted or not", () => {
    const stubborn = (id: string) => (b: Battle) => ({ units: {}, towers: b.towers.map(() => id) });
    const count = { wreckers: 3, healers: 4, ranged: 1 };
    const plain = SiegeSim.play({ units: SiegeSim.squad(Arsenal.of(5600, 0), count, { x: 6, y: 25 }), towers: towers([35, 25]), ramparts: wallLine(300_000) }, { ways: [way(25)], retreat }, stubborn("healer3"), 400);
    expect(plain.state.done).toBe(true);
    expect(plain.outcome.left[1]).toBe(8);
    const six = towers([28, 23], [28, 24], [28, 25], [28, 26], [28, 27], [29, 25]);
    const boosted = SiegeSim.play({ units: SiegeSim.squad(Arsenal.of(12900, 3), count, { x: 6, y: 25 }), towers: six, ramparts: wallLine(2_000_000) }, { ways: [way(25)], retreat }, stubborn("healer0"), 600);
    expect(boosted.outcome.left[1]).toBe(8); // it breaks the wall or leaves, but loses nobody
  });

  it("pulls a badly hurt front creep back to be healed and sends it forward again", () => {
    const arsenal = Arsenal.of(5600, 0);
    const units = SiegeSim.squad(arsenal, { wreckers: 3, healers: 4, ranged: 0 }, { x: 22, y: 25 });
    units[0].hits = Math.floor(units[0].body.length * 100 * 0.3);
    const { state, battle: end } = SiegeSim.play({ units, towers: [], ramparts: wallLine(400_000) }, { ways: [way(25)], retreat }, SiegeSim.defender(), 300);
    expect(state.done).toBe(true);
    expect(end.units.find((u) => u.id === "wrecker0")!.hits).toBe(units[0].body.length * 100);
  });
});
