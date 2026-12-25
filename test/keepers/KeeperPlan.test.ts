import { describe, expect, it } from "vitest";
import "../helpers/sim";
import { Sim } from "../helpers/sim";
import { Bodies } from "../../src/creeps/Bodies";
import { Tuning } from "../../src/config/Tuning";
import { HunterPart, KeeperPlan } from "../../src/keepers/KeeperPlan";
import { RemotePlan } from "../../src/outposts/RemotePlan";

new Sim("W1N1");
const body = (move: number, attack: number, ranged: number, heal: number): HunterPart[] => [
  ...Array<HunterPart>(move - 1).fill("move"),
  ...Array<HunterPart>(attack).fill("attack"),
  ...Array<HunterPart>(ranged).fill("ranged_attack"),
  ...Array<HunterPart>(heal).fill("heal"),
  "move",
];
const count = (b: string[], part: string): number => b.filter((p) => p === part).length;

describe("a keeper's body", () => {
  it("loses its weapons last, ATTACK and RANGED in turn", () => {
    expect(KeeperPlan.keeperArms(5000)).toEqual({ attack: 10, ranged: 10 });
    // 17 TOUGH and 13 MOVE stand in front: 3,000 hits of armour.
    expect(KeeperPlan.keeperArms(2001)).toEqual({ attack: 10, ranged: 10 });
    expect(KeeperPlan.keeperArms(1900)).toEqual({ attack: 9, ranged: 10 });
    expect(KeeperPlan.keeperArms(1800)).toEqual({ attack: 9, ranged: 9 });
    expect(KeeperPlan.keeperArms(100)).toEqual({ attack: 0, ranged: 1 });
  });
});

describe("one hunter against one keeper", () => {
  it("hand to hand both sides are hurt twice a tick, so the fight is short", () => {
    // The body other bots use at level 7: 25 MOVE, 20 ATTACK, 5 HEAL.
    const duel = KeeperPlan.duel(body(25, 20, 0, 5), true);
    expect(duel.wins).toBe(true);
    // 600 from its blow and 600 more in answer to the keeper's.
    expect(duel.ticks).toBeLessThanOrEqual(Tuning.KEEPER_APPROACH_TICKS + 5);
    expect(duel.taken).toBeGreaterThan(2000);
    expect(duel.taken).toBeLessThan(3500);
    // 5 HEAL mend 60 a tick afterwards.
    expect(duel.mend).toBe(Math.ceil(duel.taken / 60));
  });

  it("a small fighter dies", () => {
    expect(KeeperPlan.duel(body(10, 10, 0, 0), true).wins).toBe(false);
    expect(KeeperPlan.duel(body(5, 0, 4, 1), false).wins).toBe(false);
  });

  it("from 3 tiles a hunter with 9 HEAL takes nothing, but needs far longer", () => {
    const duel = KeeperPlan.duel(body(23, 0, 14, 9), false);
    expect(duel.wins).toBe(true);
    expect(duel.taken).toBe(0);
    expect(duel.ticks).toBe(Math.ceil(5000 / 140));
  });
});

describe("the hunter the spawn makes", () => {
  it("cannot be made below level 6's energy", () => {
    expect(KeeperPlan.hunter(1300, 3)).toBeUndefined();
    expect(KeeperPlan.hunter(1800, 3)).toBeUndefined();
    expect(Bodies.build("hunter_3", 1800)).toEqual([]);
  });

  it("at level 6 it is a pair: neither wins alone, together they heal what the keeper deals", () => {
    const pair = KeeperPlan.hunter(2300, 3)!;
    expect(pair.count).toBe(2);
    expect(pair.cost).toBe(2000);
    expect(pair.body.filter((p) => p === "ranged_attack").length).toBe(4);
    expect(pair.body.filter((p) => p === "heal").length).toBe(4);
    expect(Bodies.build("hunter_3", 2300)).toEqual(pair.body);
    // One of them alone loses.
    expect(KeeperPlan.duel(pair.body, false).wins).toBe(false);
    // Two deal 80 a tick and heal 96 of the 100 the keeper shoots.
    const duel = KeeperPlan.pairDuel(pair.body);
    expect(duel.wins).toBe(true);
    expect(duel.ticks).toBe(63);
    expect(duel.left).toBeGreaterThanOrEqual(pair.body.length * 100 * Tuning.KEEPER_PAIR_MARGIN);
    expect(duel.ticks + duel.mend + Tuning.KEEPER_WALK_TICKS).toBeLessThanOrEqual(100);
    // A pair too weak to out-heal the keeper is not chosen: the weaker one dies.
    expect(KeeperPlan.pairDuel(["move", "move", "move", "ranged_attack", "ranged_attack", "heal", "move"]).wins).toBe(false);
    // One creep is preferred where the spawn can make it.
    expect(KeeperPlan.hunter(5600, 3)!.count).toBe(1);
    // The least a spawn needs for any hunter of three lairs.
    expect(KeeperPlan.least(3)).toBe(2000);
  });

  it("at level 7 it wins with health to spare and is ready for the next lair in time", () => {
    for (const lairs of [1, 2, 3, 4]) {
      const hunter = KeeperPlan.hunter(5600, lairs)!;
      expect(hunter, `lairs ${lairs}`).toBeDefined();
      expect(hunter.cost).toBeLessThanOrEqual(5600);
      expect(hunter.body.length).toBeLessThanOrEqual(50);
      expect(hunter.duel.wins).toBe(true);
      expect(hunter.duel.left).toBeGreaterThanOrEqual(Tuning.KEEPER_HITS_MARGIN);
      expect(hunter.duel.ticks + hunter.duel.mend + Tuning.KEEPER_WALK_TICKS).toBeLessThanOrEqual(300 / lairs);
      // Full speed off the roads: a MOVE for every other part.
      expect(count(hunter.body, "move") * 2).toBe(hunter.body.length);
      expect(Bodies.build(`hunter_${lairs}`, 5600)).toEqual(hunter.body);
      expect(Bodies.cost(hunter.body)).toBe(hunter.cost);
    }
    // More lairs to keep clear need a quicker, dearer hunter.
    expect(KeeperPlan.hunter(5600, 4)!.cost).toBeGreaterThanOrEqual(KeeperPlan.hunter(5600, 2)!.cost);
    // More energy does not buy a bigger one: the cheapest that does the job.
    expect(KeeperPlan.hunter(12900, 3)!.cost).toBe(KeeperPlan.hunter(5600, 3)!.cost);
  });

  it("a hurt hunter mends before the next fight", () => {
    const hunter = KeeperPlan.hunter(5600, 3)!;
    const full = hunter.body.length * 100;
    expect(KeeperPlan.fit(hunter.body, full, hunter.close)).toBe(true);
    expect(KeeperPlan.fit(hunter.body, full - 200, hunter.close)).toBe(true);
    expect(KeeperPlan.fit(hunter.body, full / 2, hunter.close)).toBe(false);
  });
});

describe("the miner for a keeper source", () => {
  it("digs 4,000 in the ticks it is not standing clear", () => {
    const miner = KeeperPlan.miner(5600, 30);
    // 4,000 in 270 ticks is 7.4 WORK: 8, and one to spare.
    expect(count(miner, "work")).toBe(9);
    expect(count(miner, "carry")).toBe(1);
    expect(KeeperPlan.yield(miner, 30)).toBe(4000);
    expect(Bodies.build("lairMiner_30", 5600)).toEqual(miner);
    // A long fight leaves less time, so more WORK.
    expect(count(KeeperPlan.miner(5600, 70), "work")).toBeGreaterThan(9);
    // A small one yields what it can dig.
    const small = KeeperPlan.miner(550, 30);
    expect(count(small, "work")).toBe(3);
    expect(KeeperPlan.yield(small, 30)).toBe(3 * 2 * 270);
    expect(KeeperPlan.miner(300, 30)).toEqual([]);
  });
});

describe("whether a keeper room pays", () => {
  const hauler = Bodies.build("hauler", 5600);
  const setup = { boxed: true, container: true };
  const hunter = KeeperPlan.hunter(5600, 3)!;
  const away = KeeperPlan.away(hunter.duel);
  const miner = KeeperPlan.miner(5600, away);
  const source = (distance: number) => RemotePlan.estimate(distance, KeeperPlan.yield(miner, away), miner, hauler, setup);
  const fighter = { cost: hunter.cost, parts: hunter.body.length };

  it("three sources close by carry the hunter", () => {
    const verdict = KeeperPlan.room([source(40), source(50), source(60)], fighter, 70);
    expect(verdict.ok).toBe(true);
    expect(verdict.hunting).toBeGreaterThan(hunter.cost);
    // Still well under the same sources without the hunter and the raids.
    const bare = [source(40), source(50), source(60)];
    const bareRatio = bare.reduce((s, e) => s + e.income, 0) / bare.reduce((s, e) => s + e.cost, 0);
    expect(verdict.ratio).toBeLessThan(bareRatio);
    expect(verdict.ratio).toBeGreaterThan(Tuning.REMOTE_MIN_RETURN);
  });

  it("far sources do not: the haulers eat the return before the hunter is counted", () => {
    expect(KeeperPlan.room([source(120), source(130), source(140)], fighter, 150).ok).toBe(false);
    expect(KeeperPlan.room([source(250)], fighter, 300).ok).toBe(false);
  });

  it("one source alone carries the whole hunter, so it needs to be nearer", () => {
    const three = KeeperPlan.room([source(40), source(50), source(60)], fighter, 70);
    const one = KeeperPlan.room([source(40)], fighter, 70);
    expect(one.ratio).toBeLessThan(three.ratio);
    expect(one.hunting).toBe(three.hunting);
  });

  it("says why when it cannot be done at all", () => {
    expect(KeeperPlan.room([source(70)], undefined, 100).why).toContain("beats a keeper");
    expect(KeeperPlan.room([], fighter, 100).why).toContain("no source");
    expect(KeeperPlan.room([source(70)], fighter, 1500).why).toContain("too far");
  });
});

describe("the hunter's round", () => {
  it("goes for a live keeper first, the nearest", () => {
    const lairs = [
      { id: "a", keeper: false, ticksToSpawn: 5, range: 3 },
      { id: "b", keeper: true, range: 30 },
      { id: "c", keeper: true, range: 12 },
    ];
    expect(KeeperPlan.next(lairs)?.id).toBe("c");
  });

  it("otherwise waits at the lair whose keeper comes soonest", () => {
    const lairs = [
      { id: "a", keeper: false, ticksToSpawn: 120, range: 3 },
      { id: "b", keeper: false, ticksToSpawn: 40, range: 30 },
    ];
    expect(KeeperPlan.next(lairs)?.id).toBe("b");
    expect(KeeperPlan.next([])).toBeUndefined();
  });
});

describe("keeping clear", () => {
  it("workers leave before the keeper appears and stay away while it lives", () => {
    expect(KeeperPlan.clear(true, undefined)).toBe(true);
    expect(KeeperPlan.clear(false, undefined)).toBe(false);
    expect(KeeperPlan.clear(false, 200)).toBe(false);
    expect(KeeperPlan.clear(false, Tuning.KEEPER_CLEAR_RANGE + Tuning.KEEPER_CLEAR_MARGIN_TICKS)).toBe(true);
    // A slow creep leaves earlier.
    expect(KeeperPlan.clear(false, 12, 1)).toBe(false);
    expect(KeeperPlan.clear(false, 12, 2)).toBe(true);
  });

  it("takes on a small Invader group and leaves a boosted one", () => {
    const hunter = KeeperPlan.hunter(5600, 3)!.body;
    // One shooter and one healer, as small as the game sends them.
    expect(KeeperPlan.repels(hunter, { attack: 0, ranged: 3, heal: 5, hits: 2000 })).toBe(true);
    // Four unboosted shooters and a healer: 120 a tick against 60 healed.
    expect(KeeperPlan.repels(hunter, { attack: 0, ranged: 12, heal: 5, hits: 5000 })).toBe(false);
    // A boosted healer mends more than the hunter shoots.
    expect(KeeperPlan.repels(hunter, { attack: 0, ranged: 3, heal: 20, hits: 2000 })).toBe(false);
    // Two boosted shooters: 240 a tick.
    expect(KeeperPlan.repels(hunter, { attack: 0, ranged: 24, heal: 0, hits: 2000 })).toBe(false);
    // A group it would beat when whole, but it is already down to its margin.
    expect(KeeperPlan.repels(hunter, { attack: 0, ranged: 9, heal: 0, hits: 3000 }, 1200)).toBe(false);
  });

  it("takes the share of time lost to raids from the count once enough is counted", () => {
    // Too little counted: the guess stands.
    expect(KeeperPlan.uptime(5000, 4000)).toBe(Tuning.KEEPER_RAID_UPTIME);
    expect(KeeperPlan.uptime(40000, 4000)).toBeCloseTo(0.9);
    // Never a full year of raids, never none at all.
    expect(KeeperPlan.uptime(40000, 39000)).toBe(Tuning.KEEPER_RAID_UPTIME_MIN);
    expect(KeeperPlan.uptime(40000, 0)).toBe(Tuning.KEEPER_RAID_UPTIME_MAX);
  });

  it("works out how many hunters together clear a group too strong for one", () => {
    const hunter = KeeperPlan.hunter(5600, 4)!.body; // 13 RANGED_ATTACK, 6 HEAL, 3,800 hits
    // A plain shooter and a healer: one does it.
    expect(KeeperPlan.sortie(hunter, { attack: 0, ranged: 3, heal: 5, hits: 2000 })).toBe(1);
    // One boosted shooter, a plain one and a healer: two.
    expect(KeeperPlan.sortie(hunter, { attack: 0, ranged: 15, heal: 5, hits: 3000 })).toBe(2);
    // A boosted healer mends 240 a tick: two hunters deal 260, and the
    // one shooter with it does less than a hunter heals.
    expect(KeeperPlan.sortie(hunter, { attack: 0, ranged: 3, heal: 20, hits: 2000 })).toBe(2);
    // Two boosted shooters and a boosted healer: nobody stands 240 a tick that long.
    expect(KeeperPlan.sortie(hunter, { attack: 0, ranged: 24, heal: 20, hits: 3000 })).toBe(0);
    // Two boosted healers out-heal three hunters.
    expect(KeeperPlan.sortie(hunter, { attack: 0, ranged: 3, heal: 40, hits: 3000 })).toBe(0);
  });
});
