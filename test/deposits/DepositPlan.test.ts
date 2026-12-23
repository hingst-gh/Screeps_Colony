import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { DepositChoice, DepositPlan } from "../../src/deposits/DepositPlan";

const choice = (over: Partial<DepositChoice["note"]> = {}, rooms = 2, room = "W20S27"): DepositChoice => ({
  room,
  rooms,
  note: { id: "d1", x: 10, y: 10, type: "metal", cd: 5, until: 60000, ...over },
});

describe("highway rooms", () => {
  it("are the rooms with a coordinate ending in 0", () => {
    expect(DepositPlan.isHighway("W20S27")).toBe(true);
    expect(DepositPlan.isHighway("E3S20")).toBe(true);
    expect(DepositPlan.isHighway("E0S0")).toBe(true);
    expect(DepositPlan.isHighway("W24S27")).toBe(false);
    expect(DepositPlan.isHighway("sim")).toBe(false);
  });
});

describe("whether a deposit is worth a trip", () => {
  it("is when it is fresh, lasting and the room is quiet", () => {
    expect(DepositPlan.refusal(choice(), 1000, false, false)).toBeUndefined();
  });
  it("is not in a room with a keeper lair, or where armed enemies were seen", () => {
    expect(DepositPlan.refusal(choice(), 1000, true, false)).toContain("keeper lair");
    expect(DepositPlan.refusal(choice(), 1000, false, true)).toContain("armed enemies");
  });
  it("is not once each dig waits too long", () => {
    expect(DepositPlan.refusal(choice({ cd: Tuning.DEPOSIT_MAX_COOLDOWN + 1 }), 1000, false, false)).toContain("waits");
  });
  it("is not when it disappears before a harvester could get there, dig and return", () => {
    const soon = 1000 + 2 * DepositPlan.walk(2) + Tuning.DEPOSIT_MIN_WORK_TICKS - 1;
    expect(DepositPlan.refusal(choice({ until: soon }), 1000, false, false)).toContain("disappears");
    expect(DepositPlan.refusal(choice({ until: soon + 1 }), 1000, false, false)).toBeUndefined();
  });
  it("prefers the freshest, then the nearest", () => {
    const worn = choice({ id: "a", cd: 40 }, 1);
    const fresh = choice({ id: "b", cd: 2 }, 3);
    const freshNear = choice({ id: "c", cd: 2 }, 2);
    expect(DepositPlan.best([worn, fresh, freshNear])!.note.id).toBe("c");
    expect(DepositPlan.best([])).toBeUndefined();
  });
});

describe("what a deposit harvester does", () => {
  const back = DepositPlan.walk(2);
  const creep = { used: 0, free: 300, work: 9, ticksToLive: 1400, home: true };
  it("sets out from home when it has a deposit and the life for a trip", () => {
    expect(DepositPlan.step(creep, back, true)).toBe("dig");
    expect(DepositPlan.step(creep, back, false)).toBe("wait");
    expect(DepositPlan.step({ ...creep, ticksToLive: 2 * back + Tuning.DEPOSIT_MIN_WORK_TICKS - 1 }, back, true)).toBe("retire");
  });
  it("digs until full, then goes home and hands the load in", () => {
    const away = { ...creep, home: false };
    expect(DepositPlan.step({ ...away, used: 100, free: 200 }, back, true)).toBe("dig");
    expect(DepositPlan.step({ ...away, used: 295, free: 5 }, back, true)).toBe("home");
    expect(DepositPlan.step({ ...creep, used: 295, free: 5 }, back, true)).toBe("deliver");
  });
  it("turns for home in time to get there alive, and when the deposit is gone", () => {
    const away = { ...creep, home: false, used: 100, free: 200 };
    expect(DepositPlan.step({ ...away, ticksToLive: back - 1 }, back, true)).toBe("home");
    expect(DepositPlan.step(away, back, false)).toBe("home");
  });
  it("has a body that keeps full speed off the roads", () => {
    expect(Bodies.build("depositMiner", 600)).toEqual([]);
    const body = Bodies.build("depositMiner", 2300);
    expect(body.length).toBe(30);
    expect(body.filter((p) => p === "move").length).toBe(15);
    expect(Bodies.build("depositMiner", 12900).length).toBe(50);
  });
});
