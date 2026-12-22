import { describe, expect, it } from "vitest";
import { Bodies } from "../../src/creeps/Bodies";
import { Roles } from "../../src/creeps/Roles";
import { Attacker, ThreatModel } from "../../src/defense/ThreatModel";
import { TowerPlan } from "../../src/defense/TowerPlan";

const at = (id: string, x: number, y: number, parts: Partial<Attacker> = {}): Attacker => ({
  id, pos: { x, y }, attack: 0, ranged: 0, work: 0, heal: 0, ...parts,
});
const tower = { pos: { x: 25, y: 25 }, energy: 1000 };

describe("ThreatModel", () => {
  it("knows tower damage by distance", () => {
    expect(ThreatModel.towerDamage(3)).toBe(600);
    expect(ThreatModel.towerDamage(10)).toBe(450);
    expect(ThreatModel.towerDamage(30)).toBe(150);
  });
  it("rates nobody as 0 and harmless visitors as 1", () => {
    expect(ThreatModel.assess([], [tower]).level).toBe(0);
    expect(ThreatModel.assess([at("scout", 10, 10)], [tower]).level).toBe(1);
  });
  it("rates attackers the towers can out-damage as 2", () => {
    expect(ThreatModel.assess([at("a", 27, 25, { attack: 5 })], [tower]).level).toBe(2);
  });
  it("rates 3 when there is no working tower or healing wins", () => {
    expect(ThreatModel.assess([at("a", 27, 25, { attack: 5 })], []).level).toBe(3);
    expect(ThreatModel.assess([at("a", 27, 25, { attack: 5 })], [{ ...tower, energy: 0 }]).level).toBe(3);
    const healed = [at("a", 45, 45, { attack: 5, heal: 10 }), at("h", 45, 46, { heal: 10 })];
    expect(ThreatModel.assess(healed, [tower]).level).toBe(3);
  });
});

describe("TowerPlan with healers", () => {
  const towers = [{ id: "t1", pos: { x: 25, y: 25 }, energy: 1000 }];
  it("shoots the attacker it hurts most after healing, not simply the nearest", () => {
    const hostiles = [
      { id: "tank", pos: { x: 27, y: 25 }, attack: 5, heal: 0 },
      { id: "medic", pos: { x: 28, y: 25 }, heal: 40 },
      { id: "loner", pos: { x: 33, y: 25 }, attack: 5 },
    ];
    expect(TowerPlan.choose(towers, hostiles, [], [])[0].target).toBe("loner");
  });
  it("stops wasting shots that are healed straight away once down to the reserve", () => {
    const hostiles = [{ id: "tank", pos: { x: 45, y: 45 }, attack: 5, heal: 30 }];
    expect(TowerPlan.choose(towers, hostiles, [], [])).toHaveLength(1);
    expect(TowerPlan.choose([{ ...towers[0], energy: 400 }], hostiles, [], [])).toEqual([]);
  });
});

describe("defender bodies", () => {
  it("pairs each ATTACK with a MOVE, sized to the energy", () => {
    expect(Bodies.build("defender", 129)).toEqual([]);
    expect(Bodies.build("defender", 300)).toEqual(["attack", "attack", "move", "move"]);
    expect(Bodies.build("defender", 5000)).toHaveLength(20);
    expect(Roles.forBody(["attack", "move"])).toBe("defender");
  });
});
