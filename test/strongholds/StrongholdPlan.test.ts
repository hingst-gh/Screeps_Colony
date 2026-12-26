import { describe, expect, it } from "vitest";
import { StrongholdInput, StrongholdPlan } from "../../src/strongholds/StrongholdPlan";
import { StrongholdRules } from "../../src/strongholds/StrongholdRules";

const base: StrongholdInput = { level: 2, deployIn: 0, collapseIn: 60000, energyCapacity: 12900, spawns: 3, rcl: 8, walk: 150, tiers: [], roomIncome: 0, terminal: true, stored: 500000, reserve: 60000, calm: true };

describe("the game's stronghold rules", () => {
  it("has the towers, ramparts and loot of each level as the game's source gives them", () => {
    expect([1, 2, 3, 4, 5].map((l) => StrongholdRules.of(l)!.towers.length)).toEqual([1, 2, 3, 4, 6]);
    expect([1, 2, 3, 4, 5].map((l) => StrongholdRules.of(l)!.rampartHits)).toEqual([100000, 200000, 500000, 1000000, 2000000]);
    expect([1, 2, 3, 4, 5].map((l) => StrongholdRules.of(l)!.corePoints)).toEqual([1000, 16000, 60000, 400000, 3000000]);
    expect([1, 2, 3, 4, 5].map((l) => StrongholdRules.of(l)!.containers.length)).toEqual([1, 2, 3, 4, 4]);
    expect(StrongholdRules.of(0)).toBeUndefined();
    expect(StrongholdRules.of(6)).toBeUndefined();
  });

  it("counts tower damage by distance: 600 to 5 tiles, 150 from 20", () => {
    expect(StrongholdRules.towerDamage(1)).toBe(600);
    expect(StrongholdRules.towerDamage(5)).toBe(600);
    expect(StrongholdRules.towerDamage(20)).toBe(150);
    expect(StrongholdRules.towerDamage(40)).toBe(150);
    expect(StrongholdRules.fire(StrongholdRules.of(3)!, 3, 0)).toBe(1800);
  });

  it("knows a level 1 tower is out of energy half the time and a level 4 tower never", () => {
    expect(StrongholdRules.towerUptime(StrongholdRules.of(1)!)).toBeCloseTo(0.505, 2);
    expect(StrongholdRules.towerUptime(StrongholdRules.of(2)!)).toBeGreaterThan(0.9);
    expect(StrongholdRules.towerUptime(StrongholdRules.of(4)!)).toBe(1);
  });
});

describe("where a squad can stand", () => {
  it("finds rows three tiles from the core and two from every rampart at levels 1 to 3", () => {
    for (const level of [1, 2, 3]) {
      const kind = StrongholdRules.of(level)!;
      const rows = StrongholdPlan.formations(kind, 2, 3);
      expect(rows.length, `level ${level}`).toBeGreaterThan(0);
      for (const row of rows) {
        for (const [x, y] of row.shooters) {
          expect(Math.max(Math.abs(x), Math.abs(y))).toBe(3);
          expect(StrongholdRules.gap(kind, x, y)).toBeGreaterThanOrEqual(2);
        }
        // Every shooter has three healers beside it, none nearer the core.
        for (const [sx, sy] of row.shooters) expect(row.healers.filter(([hx, hy]) => Math.max(Math.abs(hx - sx), Math.abs(hy - sy)) === 1).length).toBe(3);
        for (const [x, y] of row.healers) expect(Math.max(Math.abs(x), Math.abs(y))).toBe(4);
      }
    }
  });

  it("finds none at levels 4 and 5, where every such tile is beside a rampart", () => {
    expect(StrongholdPlan.formations(StrongholdRules.of(4)!, 1, 1)).toEqual([]);
    expect(StrongholdPlan.formations(StrongholdRules.of(5)!, 1, 1)).toEqual([]);
  });

  it("puts one healer where it touches up to three shooters", () => {
    for (const s of [1, 2, 3]) {
      const row = StrongholdPlan.formations(StrongholdRules.of(2)!, s, 1)[0];
      expect(row.healers.length).toBe(1);
      for (const [sx, sy] of row.shooters) expect(Math.max(Math.abs(row.healers[0][0] - sx), Math.abs(row.healers[0][1] - sy))).toBe(1);
    }
  });
});

describe("the squad for a stronghold", () => {
  it("needs level 8 bodies for level 1 without boosts, and cannot do level 2 without them", () => {
    expect(StrongholdPlan.size(1, 5600, 0, { spawns: 2, walk: 150 }).ok).toBe(false);
    const one = StrongholdPlan.size(1, 12900, 0, { spawns: 3, walk: 150 });
    expect(one.ok, one.why).toBe(true);
    expect(one.mended).toBeGreaterThanOrEqual(one.taken * 1.25);
    expect(one.ticks).toBeLessThanOrEqual(one.working);
    const two = StrongholdPlan.size(2, 12900, 0, { spawns: 3, walk: 150 });
    expect(two.ok).toBe(false);
    expect(two.why).toContain("short of");
  });

  it("does levels 2 and 3 with boosts, with fewer creeps the higher the tier", () => {
    const t1 = StrongholdPlan.size(2, 12900, 1, { spawns: 3, walk: 150 });
    const t3 = StrongholdPlan.size(2, 12900, 3, { spawns: 3, walk: 150 });
    expect(t1.ok && t3.ok).toBe(true);
    expect(t3.shooters + t3.healers).toBeLessThanOrEqual(t1.shooters + t1.healers);
    expect(Object.keys(t3.compounds)).toContain("XGHO2");
    expect(StrongholdPlan.size(3, 12900, 1, { spawns: 3, walk: 150 }).ok).toBe(false);
    expect(StrongholdPlan.size(3, 12900, 3, { spawns: 3, walk: 150 }).ok).toBe(true);
    expect(StrongholdPlan.size(3, 5600, 3, { spawns: 2, walk: 150 }).ok).toBe(true);
  });

  it("refuses when one spawn makes the squad too slowly to finish", () => {
    const slow = StrongholdPlan.size(1, 12900, 0, { spawns: 1, walk: 150 });
    expect(slow.ok).toBe(false);
    expect(slow.why).toContain("ticks");
  });

  it("says plainly that levels 4 and 5 are beyond it", () => {
    for (const tier of [0, 3] as const) {
      expect(StrongholdPlan.size(4, 12900, tier).ok).toBe(false);
      expect(StrongholdPlan.size(4, 12900, tier).why).toContain("does not steer");
      expect(StrongholdPlan.size(5, 12900, tier).why).toContain("out of reach");
    }
  });
});

describe("choosing what to do about a stronghold", () => {
  it("ignores one whose loot does not pay and whose room we do not work", () => {
    const v = StrongholdPlan.choose({ ...base, level: 1 });
    expect(v.option).toBe("ignore");
    expect(v.why).toContain("under the");
  });

  it("waits for one in a room we work when no squad can be made", () => {
    const v = StrongholdPlan.choose({ ...base, level: 3, roomIncome: 20 });
    expect(v.option).toBe("wait");
    expect(v.lines.join("\n")).toContain("wait: it vanishes by itself");
  });

  it("attacks one in a room we work when it pays and storage carries it", () => {
    const v = StrongholdPlan.choose({ ...base, level: 1, roomIncome: 20 });
    expect(v.option, v.why).toBe("attack");
    expect(v.gain).toBeGreaterThan(v.cost * 1.5);
    expect(v.sizing!.tier).toBe(0);
  });

  it("leaves a level 3 whose core loot alone does not cover boosts, and attacks once a worked room adds to it", () => {
    const v = StrongholdPlan.choose({ ...base, level: 3, tiers: [3] });
    expect(v.option, v.lines.join("\n")).toBe("ignore");
    // 60,000 of core loot against a squad and compounds worth 136,000.
    const paid = StrongholdPlan.choose({ ...base, level: 3, tiers: [3], roomIncome: 5 });
    expect(paid.option, paid.why).toBe("attack");
    expect(paid.sizing!.tier).toBe(3);
  });

  it("holds back below level 6, under attack, while it deploys, near its end and with thin storage", () => {
    const pays = { ...base, level: 1, roomIncome: 20 };
    expect(StrongholdPlan.choose({ ...pays, rcl: 5 }).why).toContain("controller level 6");
    expect(StrongholdPlan.choose({ ...pays, calm: false }).why).toContain("under attack");
    expect(StrongholdPlan.choose({ ...pays, deployIn: 3000 }).why).toContain("deploys");
    expect(StrongholdPlan.choose({ ...pays, stored: 90000 }).why).toContain("storage holds");
    const late = StrongholdPlan.choose({ ...pays, collapseIn: 900 });
    expect(late.option).toBe("wait");
    for (const v of [{ ...pays, rcl: 5 }, { ...pays, calm: false }, { ...pays, deployIn: 3000 }, { ...pays, stored: 90000 }]) expect(StrongholdPlan.choose(v).option).toBe("wait");
  });

  it("never picks a nuke: it lands late, leaves no loot and costs more than it frees", () => {
    const n = StrongholdPlan.nuke({ ...base, roomIncome: 20, collapseIn: 60000 });
    expect(n.gain).toBeLessThan(n.cost);
    expect(StrongholdPlan.nuke({ ...base, roomIncome: 20, collapseIn: 40000 }).gain).toBe(0);
    expect(StrongholdPlan.nuke({ ...base, level: 5, roomIncome: 50 }).why).toContain("raises its ramparts");
    expect(StrongholdPlan.choose({ ...base, level: 5, roomIncome: 50 }).option).toBe("wait");
  });

  it("gives the reason and every way it weighed", () => {
    const v = StrongholdPlan.choose({ ...base, level: 2, tiers: [1, 2, 3], roomIncome: 20 });
    const text = v.lines.join("\n");
    for (const word of ["wait:", "drain:", "nuke: no", "attack:", "attack with tier 3 boosts:"]) expect(text).toContain(word);
  });
});
