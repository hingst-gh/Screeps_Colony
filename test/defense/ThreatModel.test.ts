import { OutpostPlan } from "../../src/outposts/OutpostPlan";
import { describe, expect, it } from "vitest";
import { Bodies } from "../../src/creeps/Bodies";
import { Roles } from "../../src/creeps/Roles";
import { Attacker, ThreatModel } from "../../src/defense/ThreatModel";
import { TowerPlan } from "../../src/defense/TowerPlan";
import { SiegePlan } from "../../src/defense/SiegePlan";
import { Tuning } from "../../src/config/Tuning";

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
  it("never fires a shot that is healed straight away, however full the tower", () => {
    const hostiles = [{ id: "tank", pos: { x: 45, y: 45 }, attack: 5, heal: 30 }];
    expect(TowerPlan.choose(towers, hostiles, [], [])).toEqual([]);
    expect(TowerPlan.choose([{ ...towers[0], energy: 400 }], hostiles, [], [])).toEqual([]);
  });
  it("fires through healing when our defenders add enough damage, or under safe mode when the creep cannot get out in time", () => {
    const hostiles = [{ id: "tank", pos: { x: 45, y: 45 }, attack: 5, heal: 30 }];
    expect(TowerPlan.choose(towers, hostiles, [], [], { support: { tank: 300 } })[0]).toEqual({ tower: "t1", action: "attack", target: "tank" });
    // Under safe mode it cannot heal here, but it can walk out: the
    // tower fires only when it dies before reaching the edge.
    expect(TowerPlan.choose(towers, hostiles, [], [], { shielded: true })).toHaveLength(0);
    const deep = [{ id: "tank", pos: { x: 25, y: 25 }, attack: 5, heal: 30, hits: 3500 }];
    expect(TowerPlan.choose(towers, deep, [], [], { shielded: true })).toHaveLength(1);
  });
  it("heals a hurt creep of ours when the enemy present is not worth a shot, from energy above the reserve", () => {
    const hostiles = [{ id: "tank", pos: { x: 45, y: 45 }, attack: 5, heal: 30 }];
    const hurt = [{ id: "builder", pos: { x: 26, y: 26 } }];
    expect(TowerPlan.choose(towers, hostiles, hurt, [], { healAbove: 500 })[0]).toEqual({ tower: "t1", action: "heal", target: "builder" });
    expect(TowerPlan.choose([{ ...towers[0], energy: 400 }], hostiles, hurt, [], { healAbove: 500 })).toEqual([]);
  });
  it("leaves a creep at the room's edge alone unless the shot kills it", () => {
    const hopper = { id: "hop", pos: { x: 48, y: 25 }, ranged: 6, hits: 2000 };
    // Once it has come back mended: it has a healer over the border.
    expect(TowerPlan.choose(towers, [hopper], [], [], { mended: ["hop"] })).toEqual([]);
    expect(TowerPlan.choose(towers, [{ ...hopper, hits: 100 }], [], [], { mended: ["hop"] })).toHaveLength(1);
    // Until then nobody is known to heal it, and it is shot.
    expect(TowerPlan.choose(towers, [hopper], [], [])).toHaveLength(1);
    expect(TowerPlan.choose(towers, [{ ...hopper, pos: { x: 40, y: 25 } }], [], [])).toHaveLength(1);
  });
});

describe("SiegePlan", () => {
  const force = (parts: Partial<Attacker>[]): ReturnType<typeof SiegePlan.force> => SiegePlan.force(parts.map((p, i) => at(`c${i}`, 48, 20 + i, p)));
  it("rates a waiting force by whether its healing out-does the towers at the border", () => {
    expect(SiegePlan.waitingLevel(SiegePlan.NONE, 1)).toBe(0);
    expect(SiegePlan.waitingLevel(force([{ heal: 6 }, { heal: 6 }]), 1)).toBe(0);
    expect(SiegePlan.waitingLevel(force([{ ranged: 6, heal: 2 }]), 1)).toBe(2);
    expect(SiegePlan.waitingLevel(force([{ ranged: 6, heal: 2 }, { heal: 6 }, { heal: 6 }, { work: 12 }]), 1)).toBe(3);
    expect(SiegePlan.waitingLevel(force([{ attack: 1 }]), 0)).toBe(3);
  });
  const vital = [{ pos: { x: 25, y: 25 }, type: "spawn", health: 1 }];
  const controller = { x: 40, y: 10 };
  it("asks for safe mode when the towers cannot hold and an attacker is close to the core", () => {
    const far = [at("w", 10, 10, { work: 12 })];
    const near = [at("w", 28, 25, { work: 12 })];
    expect(SiegePlan.safeMode({ level: 3, attackers: far, vital, controller })).toBeUndefined();
    expect(SiegePlan.safeMode({ level: 3, attackers: near, vital, controller })).toContain("within");
    expect(SiegePlan.safeMode({ level: 2, attackers: near, vital, controller })).toBeUndefined();
    expect(SiegePlan.safeMode({ level: 1, attackers: near, vital, controller })).toBeUndefined();
  });
  it("raises the walls in peace from spare energy once the room is open to all, or soon will be", () => {
    const now = 1_800_000_000_000;
    const day = 86400000;
    expect(SiegePlan.open(undefined, undefined, now)).toBe(false);
    expect(SiegePlan.open("normal", null, now)).toBe(true);
    expect(SiegePlan.open("respawn", now + 17 * day, now)).toBe(true);
    expect(SiegePlan.open("novice", now + 60 * day, now)).toBe(false);
    expect(SiegePlan.bracing(false, 50000, true)).toBe(true);
    expect(SiegePlan.bracing(false, 30000, true)).toBe(false);
    // Once started it goes on down to the floor, so one builder's load does not stop it.
    expect(SiegePlan.bracing(true, 30000, true)).toBe(true);
    expect(SiegePlan.bracing(true, 20000, true)).toBe(false);
    expect(SiegePlan.bracing(true, 50000, false)).toBe(false);
    expect(SiegePlan.bracing(false, undefined, true)).toBe(false);
  });
  it("asks for safe mode before the line is broken, when nothing of ours can kill the force", () => {
    const far = [at("w", 10, 10, { work: 12 })];
    expect(SiegePlan.safeMode({ level: 3, attackers: far, vital, controller, breach: { ticks: 12, held: false } })).toContain("falls in about 12 ticks");
    // A force the model has us beat is fought, and a wall with time left is repaired.
    expect(SiegePlan.safeMode({ level: 3, attackers: far, vital, controller, breach: { ticks: 12, held: true } })).toBeUndefined();
    expect(SiegePlan.safeMode({ level: 3, attackers: far, vital, controller, breach: { ticks: 200, held: false } })).toBeUndefined();
    expect(SiegePlan.safeMode({ level: 2, attackers: far, vital, controller, breach: { ticks: 12, held: false } })).toBeUndefined();
  });
  it("asks for safe mode when a structure is half gone, or an enemy claimer nears the controller during an attack", () => {
    expect(SiegePlan.safeMode({ level: 2, attackers: [], vital: [{ ...vital[0], health: 0.4 }], controller })).toContain("half health");
    const claimer = [at("c", 37, 12, { claim: 4 })];
    expect(SiegePlan.safeMode({ level: 2, attackers: claimer, vital, controller })).toContain("CLAIM");
    expect(SiegePlan.safeMode({ level: 1, attackers: claimer, vital, controller })).toBeUndefined();
    expect(SiegePlan.safeMode({ level: 2, attackers: [at("c", 20, 30, { claim: 4 })], vital, controller })).toBeUndefined();
  });
  it("mixes close-combat and ranged defenders by what the force is made of", () => {
    expect(SiegePlan.mix(SiegePlan.NONE, 4)).toEqual({ melee: 0, ranged: 0 });
    // Wreckers alone: all close combat.
    expect(SiegePlan.mix(force([{ work: 12 }, { work: 12 }]), 4)).toEqual({ melee: 3, ranged: 0 });
    // Wreckers with healers and ranged creeps: one ranged among them.
    expect(SiegePlan.mix(force([{ work: 12 }, { work: 12 }, { ranged: 6, heal: 2 }, { heal: 6 }]), 4)).toEqual({ melee: 3, ranged: 1 });
    // Only creeps that stand off: all ranged.
    expect(SiegePlan.mix(force([{ ranged: 6, heal: 2 }]), 4)).toEqual({ melee: 0, ranged: 2 });
  });
  it("knows which tiles lie behind the rampart line", () => {
    // A wall of rock at x=20 with one gap at y=25, closed by a rampart.
    const walkable = (x: number, y: number): boolean => x !== 20 || y === 25;
    const inside = SiegePlan.inside({ x: 10, y: 25 }, new Set([20 * 50 + 25]), walkable);
    expect(inside.has(10 * 50 + 10)).toBe(true);
    expect(inside.has(20 * 50 + 25)).toBe(true); // the rampart itself
    expect(inside.has(21 * 50 + 25)).toBe(false); // the tile beyond it
    expect(inside.has(30 * 50 + 25)).toBe(false);
  });
  it("posts a defender on the free rampart nearest the enemy", () => {
    const ramparts = [{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 31, y: 10 }];
    expect(SiegePlan.post({ x: 20, y: 20 }, { x: 33, y: 10 }, ramparts, new Set())).toEqual({ x: 31, y: 10 });
    expect(SiegePlan.post({ x: 20, y: 20 }, { x: 33, y: 10 }, ramparts, new Set([31 * 50 + 10]))).toEqual({ x: 30, y: 10 });
    expect(SiegePlan.post({ x: 20, y: 20 }, { x: 33, y: 10 }, [], new Set())).toBeUndefined();
  });
  it("holds upgrading while a force is about, and at war until the stock is there, but never near a downgrade", () => {
    expect(SiegePlan.holdUpgrading({}, 0, 20000, 100)).toBeUndefined();
    expect(SiegePlan.holdUpgrading({ siege: 300 }, 50000, 20000, 100)).toContain("enemy force");
    expect(SiegePlan.holdUpgrading({ siege: 90 }, 50000, 20000, 100)).toBeUndefined();
    expect(SiegePlan.holdUpgrading({ war: 100 }, 373, 20000, 100)).toContain("373");
    expect(SiegePlan.holdUpgrading({ war: 100, spend: true }, 20000, 20000, 100)).toBeUndefined();
    expect(SiegePlan.spending(false, Tuning.WAR_UPGRADE_ABOVE - 1)).toBe(false);
    expect(SiegePlan.spending(false, Tuning.WAR_UPGRADE_ABOVE)).toBe(true);
    expect(SiegePlan.spending(true, Tuning.WAR_STOCK_ENERGY)).toBe(true);
    expect(SiegePlan.spending(true, Tuning.WAR_STOCK_ENERGY - 1)).toBe(false);
    expect(SiegePlan.spending(false, undefined)).toBe(true);
    expect(SiegePlan.spending(true, 35000, true)).toBe(false);
    expect(SiegePlan.spending(false, 59999, true)).toBe(false);
    expect(SiegePlan.spending(false, 60000, true)).toBe(true);
    expect(SiegePlan.spending(true, 40000, true)).toBe(true);
    expect(SiegePlan.holdUpgrading({ war: 100 }, undefined, 20000, 100)).toBeUndefined();
    expect(SiegePlan.holdUpgrading({ siege: 300, war: 100 }, 0, Tuning.CONTROLLER_GUARD_TICKS - 1, 100)).toBeUndefined();
  });
  it("raises the rampart goal at war, once the defence stock is in storage", () => {
    expect(SiegePlan.rampartGoal(4, false)).toBe(Tuning.RAMPART_HITS[4]);
    expect(SiegePlan.rampartGoal(4, true)).toBe(Tuning.RAMPART_HITS[4] * Tuning.WAR_RAMPART_FACTOR);
    expect(SiegePlan.rampartGoal(4, true, false)).toBe(Tuning.RAMPART_HITS[4]);
    expect(SiegePlan.raising(false, undefined)).toBe(true);
    expect(SiegePlan.raising(false, Tuning.WAR_STOCK_ENERGY - 1)).toBe(false);
    expect(SiegePlan.raising(false, Tuning.WAR_STOCK_ENERGY)).toBe(true);
    expect(SiegePlan.raising(true, Tuning.WAR_STOCK_FLOOR)).toBe(true);
    expect(SiegePlan.raising(true, Tuning.WAR_STOCK_FLOOR - 1)).toBe(false);
  });
  it("keeps upgrading waiting at war until the walls are at their war goal", () => {
    expect(SiegePlan.holdUpgrading({ war: 100, wallLow: true, spend: true }, 20000, 20000, 100)).toContain("ramparts");
    expect(SiegePlan.holdUpgrading({ war: 100, spend: true }, 20000, 20000, 100)).toBeUndefined();
    expect(SiegePlan.holdUpgrading({ wallLow: true }, 20000, 20000, 100)).toBeUndefined();
  });
});

describe("defender bodies", () => {
  it("builds a ranged defender with two RANGED_ATTACK per MOVE", () => {
    expect(Bodies.build("archer", 1300)).toEqual([...Array(6).fill("move"), ...Array(6).fill("ranged_attack")]);
    expect(Bodies.cost(Bodies.build("archer", 1300))).toBe(1200);
    expect(Bodies.build("archer", 350)).toEqual(["move", "ranged_attack"]);
    expect(Bodies.build("archer", 200)).toEqual(["move", "ranged_attack"]);
    expect(Bodies.build("archer", 150)).toEqual([]);
    // Up to the whole body since change 0186 (10 sets before).
    expect(Bodies.build("archer", 2300).filter((p) => p === "ranged_attack")).toHaveLength(11);
    expect(Bodies.build("archer", 12900).filter((p) => p === "ranged_attack")).toHaveLength(25);
  });
  it("builds a mason of up to 16 WORK, CARRY and MOVE for a wall under fire", () => {
    expect(Bodies.build("mason", 12900)).toHaveLength(48);
    expect(Bodies.build("mason", 12900).filter((p) => p === "work")).toHaveLength(16);
    expect(Bodies.cost(Bodies.build("mason", 1800))).toBe(1800);
  });
  it("pairs each ATTACK with a MOVE, sized to the energy", () => {
    expect(Bodies.build("defender", 129)).toEqual([]);
    // MOVE in front, weapons behind: see test/combat/PartOrder.test.ts.
    expect(Bodies.build("defender", 300)).toEqual(["move", "move", "attack", "attack"]);
    expect(Bodies.build("defender", 1800)).toHaveLength(26);
    expect(Bodies.build("defender", 5000)).toHaveLength(50);
    expect(Roles.forBody(["attack", "move"])).toBe("defender");
  });
});

describe("SiegePlan.shunLoose", () => {
  const wall = { t: [32 * 50 + 25] };
  it("leaves loose energy alone near an enemy or the line, only under siege", () => {
    const foe = [{ pos: { x: 40, y: 25 } }];
    expect(SiegePlan.shunLoose({ siege: 200, wall }, { x: 37, y: 25 }, foe, 100)).toBe(true);
    expect(SiegePlan.shunLoose({ siege: 200, wall }, { x: 31, y: 24 }, foe, 100)).toBe(true);
    expect(SiegePlan.shunLoose({ siege: 200, wall }, { x: 31, y: 24 }, [], 100)).toBe(false);
    expect(SiegePlan.shunLoose({ siege: 200, wall }, { x: 20, y: 25 }, foe, 100)).toBe(false);
    expect(SiegePlan.shunLoose({ siege: 50, wall }, { x: 37, y: 25 }, foe, 100)).toBe(false);
    expect(SiegePlan.shunLoose({ wall }, { x: 37, y: 25 }, foe, 100)).toBe(false);
  });
});

import { ExpansionPlan } from "../../src/expansion/ExpansionPlan";
describe("rooms near an enemy", () => {
  it("counts rooms between two room names, across the W/E line too", () => {
    expect(ExpansionPlan.apart("W24S27", "W22S27")).toBe(2);
    expect(ExpansionPlan.apart("W0S1", "E0S3")).toBe(2);
    expect(ExpansionPlan.nearestEnemy("W25S27", ["W22S27", "W29S26"])).toBe(3);
  });
  it("scores a room nearer to an enemy's home lower", () => {
    const intel = { at: 0, sources: [{ id: "a", x: 1, y: 1, spots: 1, capacity: 3000 }], lairs: 0, core: false, others: [] } as unknown as RoomIntelMemory;
    const base = { me: "me", now: 0, distance: 2, worked: 0 };
    expect(ExpansionPlan.score(intel, { ...base, enemy: 2 })).toBeLessThan(ExpansionPlan.score(intel, { ...base, enemy: 4 }));
    expect(ExpansionPlan.score(intel, { ...base, enemy: 9 })).toBe(ExpansionPlan.score(intel, base));
  });
  it("claims only agreed rooms while the owner has allies", () => {
    const intel = { at: 0, sources: [{ id: "a", x: 1, y: 1, spots: 1, capacity: 3000 }], ctrl: { x: 5, y: 5 }, lairs: 0, core: false, others: [] } as unknown as RoomIntelMemory;
    const base = { me: "me", now: 0, distance: 2, worked: 0 };
    expect(ExpansionPlan.refusal(intel, base)).toBeUndefined();
    expect(ExpansionPlan.refusal(intel, { ...base, agreed: false })).toContain("agreed");
    expect(ExpansionPlan.refusal(intel, { ...base, agreed: true, foreignNeighbour: "Ally" })).toBeUndefined();
  });
  it("claims an agreed room once its former owner's creeps are gone, but not past a league partner's workers", () => {
    const room = (seen: Record<string, number>): RoomIntelMemory =>
      ({ at: 5000, sources: [{ id: "a", x: 1, y: 1, spots: 1, capacity: 3000 }], ctrl: { x: 5, y: 5 }, lairs: 0, core: false, others: [], seen }) as unknown as RoomIntelMemory;
    const base = { me: "me", now: 5000, distance: 3, worked: 0, league: ["Partner"] };
    // Outside an agreement a player seen working there counts for a long time.
    expect(ExpansionPlan.refusal(room({ Former: 3000 }), base)).toContain("Former has worked there");
    // In an agreed room only while their creeps can still be alive.
    expect(ExpansionPlan.refusal(room({ Former: 3000 }), { ...base, agreed: true })).toBeUndefined();
    expect(ExpansionPlan.refusal(room({ Former: 4000 }), { ...base, agreed: true })).toContain("Former has worked there");
    // A league partner's workers keep the room, and the reason says so.
    expect(ExpansionPlan.refusal(room({ Partner: 100 }), { ...base, agreed: true })).toBe("our league partner Partner works there");
  });
  it("leaves a room an ally works to them unless it is agreed as ours, and backs off where an ally fought", () => {
    const intel = { at: 0, sources: [{ id: "a", x: 1, y: 1, spots: 1, capacity: 3000, o: 5, p: "Ally" }], lairs: 0, core: false, others: ["Ally"] } as unknown as RoomIntelMemory;
    expect(OutpostPlan.refusal(intel, "me", 0, true, [], { allies: ["Ally"], agreed: false })).toContain("masked for our ally Ally: Ally digs there");
    expect(OutpostPlan.refusal(intel, "me", 0, false, [], { allies: ["Ally"], agreed: true })).toBeUndefined();
    expect(OutpostPlan.refusal(intel, "me", 0, false, [])).toBeUndefined();
    expect(OutpostPlan.refusal({ ...intel, back: 100 } as RoomIntelMemory, "me", 0, true, [], { allies: ["Ally"], agreed: true })).toContain("stay out");
  });
  it("keeps a defence reserve that grows with the room", () => {
    expect(SiegePlan.reserve(3)).toBe(0);
    expect(SiegePlan.reserve(4)).toBe(10000);
    expect(SiegePlan.workerFloor(4, false)).toBe(5000);
    expect(SiegePlan.workerFloor(4, true)).toBe(2500);
    expect(SiegePlan.workerFloor(2, true)).toBe(Tuning.SIEGE_STORAGE_FLOOR);
    expect(SiegePlan.reserve(8)).toBe(60000);
  });
});

describe("boosted TOUGH parts", () => {
  it("cut the damage that lands on them, and let the rest through in full once they are gone", () => {
    // 5 parts with the best boost: 500 hits that take 1,667 damage to remove.
    const target = { tough: 500, soak: 0.3 };
    expect(ThreatModel.through(600, target)).toBeCloseTo(180);
    expect(ThreatModel.through(3000, target)).toBeCloseTo(500 + (3000 - 500 / 0.3));
    expect(ThreatModel.through(600, {})).toBe(600);
  });

  it("make a tower hold fire on a healed creep it could otherwise hurt", () => {
    const tower = [{ pos: { x: 25, y: 25 }, energy: 1000 }];
    const plain = { id: "a", pos: { x: 27, y: 25 }, attack: 10, ranged: 0, work: 0, heal: 20, hits: 5000 };
    expect(ThreatModel.netTowerDamage(plain, [plain], tower)).toBeGreaterThan(0);
    const shielded = { ...plain, tough: 1000, soak: 0.3 };
    expect(ThreatModel.netTowerDamage(shielded, [shielded], tower)).toBeLessThan(0);
  });
});
