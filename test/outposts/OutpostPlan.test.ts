import { beforeAll } from "vitest";
import { Sim } from "../helpers/sim";
import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { Candidate, OutpostPlan } from "../../src/outposts/OutpostPlan";
import { RemotePlan } from "../../src/outposts/RemotePlan";
import { WorldPos } from "../../src/world/WorldPos";

beforeAll(() => {
  new Sim("W24S27"); // sets the game's constants
});

const seen = (over: Partial<RoomIntelMemory> = {}): RoomIntelMemory => ({
  at: 1000,
  sources: [{ id: "s1", x: 10, y: 10, spots: 3, capacity: 1500 }],
  lairs: 0,
  core: false,
  others: [],
  ...over,
});

describe("how many remote sources a colony looks for", () => {
  it("fills the gap between its own sources and the income aimed for", () => {
    // Stage 1 aims for 2 full sources; a remote one counts half.
    expect(OutpostPlan.wanted(1, 1)).toBe(2);
    expect(OutpostPlan.wanted(1, 2)).toBe(0);
    // Stage 2 and later aim for 3.
    expect(OutpostPlan.wanted(2, 1)).toBe(4);
    expect(OutpostPlan.wanted(2, 2)).toBe(2);
    expect(OutpostPlan.wanted(5, 2)).toBe(2);
    expect(OutpostPlan.wanted(2, 3)).toBe(0);
  });
});

describe("which rooms may be harvested", () => {
  const ok = (intel: RoomIntelMemory | undefined, inUse = false) => OutpostPlan.refusal(intel, "me", 1100, inUse);

  it("keeps a room we work on the list while it is closed for Invaders only", () => {
    // Not worked: left alone, whoever the armed creeps are.
    expect(ok(seen({ danger: 1500, dnpc: true }))).toContain("armed enemies were seen there");
    // Worked and closed for Invaders: it keeps its place.
    expect(ok(seen({ danger: 1500, dnpc: true }), true)).toBeUndefined();
    // Worked and closed for a player's creeps: given up for the time.
    expect(ok(seen({ danger: 1500 }), true)).toContain("armed enemies were seen there");
  });

  it("accepts an unclaimed, quiet room that was seen recently", () => {
    expect(ok(seen())).toBeUndefined();
    expect(ok(seen({ reserver: "me" }))).toBeUndefined();
  });

  it("refuses a room nobody has seen, or seen too long ago", () => {
    expect(ok(undefined)).toContain("nobody has looked");
    expect(OutpostPlan.refusal(seen(), "me", 1000 + 2 * Tuning.SCOUT_REFRESH_TICKS + 1, false)).toContain("last seen");
  });

  it("refuses rooms other players own or have reserved", () => {
    expect(ok(seen({ owner: "Neighbor" }))).toBe("Neighbor owns it");
    expect(ok(seen({ reserver: "Neighbor" }))).toBe("Neighbor has reserved it");
    expect(ok(seen({ reserver: "Invader" }))).toBe("Invader has reserved it");
  });

  it("refuses Source Keeper rooms, strongholds and rooms without sources", () => {
    expect(ok(seen({ lairs: 3 }))).toContain("Source Keeper");
    expect(ok(seen({ core: true }))).toContain("stronghold");
    expect(ok(seen({ sources: [] }))).toContain("no sources");
  });

  it("leaves a room alone while armed enemies were recently seen there", () => {
    expect(ok(seen({ danger: 1500 }))).toContain("armed enemies");
    expect(ok(seen({ danger: 1050 }))).toBeUndefined();
  });

  it("leaves a room outside the agreed ones to a league member who worked there lately, also when its miner stands aside", () => {
    const league = { allies: ["Friend"], agreed: false };
    // Seen at work 500 ticks ago, nobody at the source now.
    expect(OutpostPlan.refusal(seen({ seen: { Friend: 600 } }), "me", 1100, false, [], league)).toContain("masked for our ally Friend: Friend worked there 500 ticks ago");
    // A room we already work beside them is kept.
    expect(OutpostPlan.refusal(seen({ seen: { Friend: 600 } }), "me", 1100, true, [], league)).toBeUndefined();
    // Long gone, or a room agreed as ours: not refused for that.
    expect(OutpostPlan.refusal(seen({ at: 600 + Tuning.LEAGUE_WORK_MEMORY + 1, seen: { Friend: 600 } }), "me", 600 + Tuning.LEAGUE_WORK_MEMORY + 1, false, [], league)).toBeUndefined();
    expect(OutpostPlan.refusal(seen({ seen: { Friend: 600 } }), "me", 1100, false, [], { allies: ["Friend"], agreed: true })).toBeUndefined();
  });

  it("shares a room a peaceful player works, and keeps out of one worked by a player who attacked us", () => {
    // A peaceful player at work there is shared with, not avoided.
    expect(ok(seen({ others: ["Neighbor"] }))).toBeUndefined();
    expect(OutpostPlan.refusal(seen({ others: ["Neighbor"] }), "me", 1100, false, ["Neighbor"])).toBe("Neighbor, who attacked us, works there");
    expect(OutpostPlan.refusal(seen({ others: ["Neighbor"] }), "me", 1100, true, ["Neighbor"])).toBeUndefined();
    // Our part of a shared source: by WORK parts, less the gift.
    expect(OutpostPlan.ourCapacity(1500, 3, 0)).toBe(1500);
    expect(OutpostPlan.ourCapacity(1500, 3, 3)).toBe(Math.floor(750 * (1 - Tuning.GIFT_SHARE)));
    expect(ok(seen({ others: ["Neighbor"] }), true)).toBeUndefined();
  });
});

describe("choosing among sources", () => {
  const c = (id: string, distance: number, pays = true): Candidate => ({ room: "W23S27", id, x: 1, y: 1, spots: 2, capacity: 1500, distance, pays });

  it("takes the nearest that pay", () => {
    const picked = OutpostPlan.choose([c("far", 70), c("near", 30), c("poor", 10, false)], 2, []);
    expect(picked.map((p) => p.id)).toEqual(["near", "far"]);
  });

  it("keeps a source already in use rather than swap to a nearer one", () => {
    const picked = OutpostPlan.choose([c("far", 70), c("near", 30)], 1, ["far"]);
    expect(picked.map((p) => p.id)).toEqual(["far"]);
  });

  it("drops a source that no longer qualifies", () => {
    expect(OutpostPlan.choose([c("near", 30)], 2, ["gone"]).map((p) => p.id)).toEqual(["near"]);
  });
});

describe("the arithmetic of a remote source", () => {
  const miner = Bodies.build("remoteMiner", 300);
  const hauler = Bodies.build("hauler", 300);
  const bare = { boxed: false, container: false };
  const usual = { boxed: true, container: true };

  it("has a miner body with one CARRY to build and mend its container", () => {
    expect(Bodies.build("remoteMiner", 150)).toEqual([]);
    expect(Bodies.build("remoteMiner", 200)).toEqual(["work", "carry", "move"]);
    expect(miner).toEqual(["work", "work", "carry", "move"]);
    expect(Bodies.build("remoteMiner", 350)).toEqual(["work", "work", "carry", "move", "move"]);
    expect(Bodies.build("remoteMiner", 5000)).toEqual(["work", "work", "work", "carry", "move", "move"]);
    expect(Bodies.build("scout", 300)).toEqual(["move"]);
    expect(Bodies.build("roadHauler", 300)).toEqual(["work", "carry", "carry", "move", "move"]);
    expect(Bodies.build("roadHauler", 250)).toEqual([]);
  });

  it("knows how fast bodies walk on open ground and on a road", () => {
    expect(RemotePlan.pace(hauler, false)).toBe(1);
    expect(RemotePlan.pace(hauler, true)).toBe(2);
    expect(RemotePlan.pace(hauler, true, true)).toBe(1);
    expect(RemotePlan.pace(miner, false)).toBe(2);
    expect(RemotePlan.pace(miner, false, true)).toBe(1);
  });

  it("counts the end of a hauler's life it cannot use: a far source costs more haulers than it has places", () => {
    // 91 tiles with 10 of swamp and no road, as W29S25 18,35 from W29S24.
    const far = RemotePlan.estimate(91, 3000, Bodies.build("remoteMiner", 1800), Bodies.build("hauler", 1800), { ...usual, swamp: 10 });
    const plain = Bodies.cost(Bodies.build("remoteMiner", 1800)) + far.haulers * Bodies.cost(Bodies.build("hauler", 1800));
    expect(far.crew / plain).toBeGreaterThan(1.15);
    expect(far.crew / plain).toBeLessThan(1.35);
    // Near home it hardly matters.
    const near = RemotePlan.estimate(20, 3000, Bodies.build("remoteMiner", 1800), Bodies.build("hauler", 1800), usual);
    const nearPlain = Bodies.cost(Bodies.build("remoteMiner", 1800)) + near.haulers * Bodies.cost(Bodies.build("hauler", 1800));
    expect(near.crew / nearPlain).toBeLessThan(1.06);
  });

  it("loses energy to decay where it lies on the ground", () => {
    // 40 tiles out. The miner digs 4 a tick; without containers one pile
    // decays at the source and one at the drop-off point.
    const e = RemotePlan.estimate(40, 1500, miner, hauler, bare);
    expect(e.dug).toBe(4);
    expect(e.lost).toBe(2);
    expect(e.round).toBe(130); // 40 out, 80 back loaded, 10 lost
    expect(e.haulers).toBe(2); // 2 a tick over 130 ticks is 260; a hauler carries 200
    expect(e.upkeep).toBe(0);
    // A hauler stops fetching 115 ticks before its end (half a round trip,
    // a quarter of the walk back, 30 to spare), so a place costs 1500/1385 haulers.
    expect(e.cost).toBeCloseTo(300 + 2 * 300 * (1500 / 1385));
    expect(e.income).toBe(2 * (1500 - 80)); // the miner walks 2 ticks a tile
    expect(RemotePlan.estimate(40, 1500, miner, hauler, { boxed: true, container: false }).lost).toBe(1);
  });

  it("judges a source with a container under the miner: nothing decays, and its upkeep is a cost", () => {
    const e = RemotePlan.estimate(40, 1500, miner, hauler, usual);
    expect(e.lost).toBe(0);
    expect(e.haulers).toBe(3); // 4 a tick over 130 ticks is 520
    expect(e.crew).toBeCloseTo(300 + 3 * 300 * (1500 / 1385));
    expect(e.upkeep).toBe(750); // 5000 hits every 100 ticks, 100 hits per energy
    const cost = 1050 + 900 * (1500 / 1385);
    expect(e.cost).toBeCloseTo(cost);
    expect(e.ratio).toBeCloseTo((4 * 1420) / cost);
    expect(e.net).toBeCloseTo(4 * 1420 - cost);
    expect(e.pays).toBe(true);
  });

  it("refuses a source too far away to pay for its crew and upkeep", () => {
    const far = RemotePlan.estimate(400, 1500, miner, hauler, usual);
    // Not the last one of the five: it would bring less than it costs.
    expect(far.haulers).toBe(Tuning.REMOTE_HAULERS_PER_SOURCE_MAX - 1);
    expect(far.ratio).toBeLessThan(Tuning.REMOTE_MIN_RETURN);
    expect(far.pays).toBe(false);
  });

  it("adds one small hauler where the measured round trip leaves part of what is dug behind", () => {
    // Seen live: one road hauler of 1,400, a round every 190 ticks, 7.3
    // of 10 a tick carried; the container full and a pile beside it.
    const full = Bodies.cost(Bodies.build("hauler", 2300));
    expect(RemotePlan.extraHauler(10, 1400, 190, full)).toBe(750);
    // At the planned pace one hauler carries nearly all of it: none more.
    expect(RemotePlan.extraHauler(10, 1400, 147, full)).toBe(0);
    // Never larger than a hauler of the room, and none without a measurement.
    expect(RemotePlan.extraHauler(10, 300, 300, 600)).toBe(600);
    expect(RemotePlan.extraHauler(10, 1400, 0, full)).toBe(0);
    // The measurement is smoothed, and a trip with a long wait in it is left out.
    expect(RemotePlan.lap(undefined, 190)).toBe(190);
    expect(RemotePlan.lap(150, 190)).toBe(162);
    expect(RemotePlan.lap(150, 900)).toBe(150);
    expect(RemotePlan.lap(150, 5)).toBe(150);
  });

  it("adds the last hauler only where it brings more than it costs", () => {
    const reserved = Bodies.build("reservedMiner", 2300);
    const road = Bodies.build("roadHauler", 2300);
    const paved = { ...usual, road: { plain: 69, swamp: 0 } };
    // 69 tiles on a road: one load of 1,400 every 148 ticks is 9.5 of
    // the 10 a tick dug. A second hauler for the last 0.5 is not made.
    const one = RemotePlan.estimate(69, 3000, reserved, road, paved);
    expect(one.haulers).toBe(1);
    expect(one.delivered).toBeGreaterThan(9.3);
    // At twice the distance one carries under half: the second pays.
    expect(RemotePlan.estimate(138, 3000, reserved, road, { ...usual, road: { plain: 138, swamp: 0 } }).haulers).toBe(2);
  });

  it("never digs more than the source refills", () => {
    const big = Bodies.build("remoteMiner", 5000);
    expect(RemotePlan.estimate(40, 1500, big, hauler, usual).dug).toBe(5);
  });
});

describe("swamp on the way to a remote source", () => {
  const hauler = Bodies.build("hauler", 450);
  const miner = Bodies.build("remoteMiner", 450);
  const setup = { boxed: true, container: true };

  it("slows a loaded hauler five times as much as open ground, and not at all on a road", () => {
    expect(RemotePlan.pace(hauler, true)).toBe(2);
    expect(RemotePlan.pace(hauler, true, "swamp")).toBe(10);
    expect(RemotePlan.pace(hauler, true, true)).toBe(1);
    // Empty CARRY parts weigh nothing, so an empty hauler is not slowed.
    expect(RemotePlan.pace(hauler, false, "swamp")).toBe(1);
  });

  it("adds the slow tiles to the round trip only while there is no road", () => {
    const dry = RemotePlan.round(50, hauler);
    expect(RemotePlan.round(50, hauler, false, 10)).toBe(dry + 10 * (10 - 2));
    expect(RemotePlan.round(50, hauler, true, 10)).toBe(RemotePlan.round(50, hauler, true));
    // Never more swamp than there are tiles.
    expect(RemotePlan.round(5, hauler, false, 99)).toBe(RemotePlan.round(5, hauler, false, 5));
  });

  it("lowers the return of a source, and can take it under what is needed", () => {
    const dry = RemotePlan.estimate(60, 1500, miner, hauler, setup);
    const wet = RemotePlan.estimate(60, 1500, miner, hauler, { ...setup, swamp: 15 });
    expect(wet.round).toBeGreaterThan(dry.round);
    expect(wet.haulers).toBeGreaterThanOrEqual(dry.haulers);
    expect(wet.ratio).toBeLessThan(dry.ratio);
    expect(dry.pays).toBe(true);
    expect(RemotePlan.estimate(60, 1500, miner, hauler, { ...setup, swamp: 60 }).pays).toBe(false);
  });

  it("makes a road worth more on a swampy route", () => {
    const road = { plain: 45, swamp: 15 };
    const withRoad = RemotePlan.estimate(60, 1500, miner, hauler, { ...setup, road });
    const gainDry = withRoad.net - RemotePlan.estimate(60, 1500, miner, hauler, setup).net;
    const gainWet = withRoad.net - RemotePlan.estimate(60, 1500, miner, hauler, { ...setup, swamp: 15 }).net;
    expect(gainWet).toBeGreaterThan(gainDry);
  });

  it("keeps an old hauler home sooner when the trip is slower", () => {
    const ticks = RemotePlan.round(50, hauler) + Math.ceil(RemotePlan.walk(50, hauler, true) * Tuning.REMOTE_RETURN_MARGIN) + Tuning.REMOTE_TRIP_MARGIN_TICKS;
    expect(RemotePlan.canFetch(ticks, 50, hauler)).toBe(true);
    expect(RemotePlan.canFetch(ticks, 50, hauler, false, 10)).toBe(false);
  });
});

describe("the order a road's tiles are laid in", () => {
  it("puts swamp tiles first and keeps the route's order within each kind", () => {
    const tiles = [
      { n: 1, swamp: false },
      { n: 2, swamp: true },
      { n: 3, swamp: false },
      { n: 4, swamp: true },
    ];
    expect(RemotePlan.tileOrder(tiles).map((t) => t.n)).toEqual([2, 4, 1, 3]);
    expect(RemotePlan.tileOrder([])).toEqual([]);
  });

  it("is worth it: a swamp tile saves more hauler time per energy than a plain one", () => {
    // The 450-energy hauler: 6 CARRY, 3 MOVE. Loaded it needs 2 ticks on
    // open ground and 1 on a road; swamp tires it five times as much.
    const body = Bodies.build("hauler", 450);
    const plain = RemotePlan.pace(body, true);
    const road = RemotePlan.pace(body, true, true);
    const swamp = plain * 5;
    const savedPerEnergyPlain = (plain - road) / CONSTRUCTION_COST.road;
    const savedPerEnergySwamp = (swamp - road) / (CONSTRUCTION_COST.road * CONSTRUCTION_COST_ROAD_SWAMP_RATIO);
    expect(savedPerEnergySwamp).toBeGreaterThan(savedPerEnergyPlain);
  });
});

describe("which road site is built next", () => {
  const site = (id: string, x: number, progress: number, progressTotal = 300) => ({ id, progress, progressTotal, pos: { x, y: 10 } });

  it("finishes the site closest to done before starting a nearer one", () => {
    const sites = [site("near", 12, 0), site("far", 40, 177), site("mid", 20, 98)];
    expect(RemotePlan.nextSite(sites, { x: 10, y: 10 })?.id).toBe("far");
  });

  it("takes the nearest among sites equally far along", () => {
    expect(RemotePlan.nextSite([site("b", 30, 0), site("a", 15, 0)], { x: 10, y: 10 })?.id).toBe("a");
    expect(RemotePlan.nextSite([], { x: 10, y: 10 })).toBeUndefined();
  });

  it("compares progress as a share, so a swamp tile is not favoured for its size", () => {
    expect(RemotePlan.nextSite([site("swamp", 12, 200, 1500), site("plain", 30, 100, 300)], { x: 10, y: 10 })?.id).toBe("plain");
  });
});

describe("a remote hauler's last trip", () => {
  const body: BodyPartConstant[] = ["carry", "carry", "move", "carry", "carry", "move"];

  it("only sets out with a whole round trip and a margin left to live", () => {
    // 50 tiles: 1 tick a tile out, 2 back, plus turning around.
    const round = RemotePlan.round(50, body);
    expect(round).toBe(50 * 3 + Tuning.REMOTE_TURNAROUND_TICKS);
    // The loaded way back counts a quarter longer than the tile count.
    const least = round + Math.ceil(100 * Tuning.REMOTE_RETURN_MARGIN) + Tuning.REMOTE_TRIP_MARGIN_TICKS;
    expect(RemotePlan.canFetch(least, 50, body)).toBe(true);
    expect(RemotePlan.canFetch(least - 1, 50, body)).toBe(false);
    // A creep still being made has no age yet.
    expect(RemotePlan.canFetch(undefined, 50, body)).toBe(true);
    // A road makes the trip shorter, so an older hauler can still go.
    expect(RemotePlan.canFetch(155, 50, body, true)).toBe(true);
    expect(RemotePlan.canFetch(155, 50, body)).toBe(false);
  });

  it("orders the successor early enough to be made before the old one stops fetching", () => {
    expect(RemotePlan.haulerLead(50, body)).toBe(body.length * 3 + RemotePlan.round(50, body) + Tuning.REMOTE_TRIP_MARGIN_TICKS);
  });
});

describe("whether a road is worth having", () => {
  const usual = { boxed: true, container: true };
  const at = (capacity: number, distance: number, energy = 1500, swamp = 0) => {
    const miner = Bodies.build("remoteMiner", capacity);
    const hauler = Bodies.build("hauler", capacity);
    const without = RemotePlan.estimate(distance, energy, miner, hauler, usual);
    const withRoad = RemotePlan.estimate(distance, energy, miner, hauler, { ...usual, road: { plain: distance - swamp, swamp } });
    return { without, withRoad };
  };

  it("counts faster trips, fewer haulers, a WORK part and the road's upkeep, but not its building", () => {
    const { without, withRoad } = at(300, 40);
    expect(withRoad.round).toBe(90); // one tick a tile both ways
    expect(without.haulers).toBe(3);
    expect(withRoad.haulers).toBe(2);
    expect(withRoad.crew).toBeCloseTo(300 + 2 * 300 * (1500 / 1415) + 150);
    expect(withRoad.upkeep).toBeGreaterThan(750 + 40 * 1.5); // decay plus wear from traffic
    expect(withRoad.upkeep).toBeLessThan(750 + 40 * 3);
    expect(withRoad.ratio).toBeGreaterThan(without.ratio);
  });

  it("wants the road when the return rises, with a payback from the building cost", () => {
    const { without, withRoad } = at(300, 40);
    const capital = RemotePlan.roadCapital(40, 0);
    expect(capital).toBe(12000);
    const verdict = RemotePlan.road(without, withRoad, capital);
    expect(verdict.keeps).toBe(true);
    expect(verdict.gain).toBeGreaterThan(0);
    expect(verdict.payback).toBeCloseTo(capital / verdict.gain);
    // Building cost does not change gate 1.
    expect(RemotePlan.road(without, withRoad, 10 * capital).keeps).toBe(true);
  });

  it("wants the road when the return is the same to the nearest tenth", () => {
    const base = at(300, 40).without;
    const same = { ...base, ratio: base.ratio - 0.04, net: base.net - 10 };
    const verdict = RemotePlan.road({ ...base, ratio: 2.33 }, { ...same, ratio: 2.25 }, 3000);
    expect(verdict.keeps).toBe(true);
    expect(verdict.payback).toBeUndefined(); // no gain, so nothing repays it
  });

  it("does not want the road when the return drops", () => {
    // A big hauler already does the trip alone; the road only adds cost.
    const { without, withRoad } = at(1300, 40);
    expect(withRoad.haulers).toBe(without.haulers);
    expect(RemotePlan.road(without, withRoad, 12000).keeps).toBe(false);
  });

  it("charges swamp tiles five times for building and upkeep", () => {
    expect(RemotePlan.roadCapital(30, 10)).toBe(300 * (30 + 50));
    expect(at(300, 40, 1500, 10).withRoad.upkeep).toBeGreaterThan(at(300, 40).withRoad.upkeep);
  });

  it("starts the quickest payback first, and leaves roads over the payback limit or with no gain waiting", () => {
    const order = RemotePlan.roadOrder([
      { id: "slow", keeps: true, payback: 90000, capital: 9000 },
      { id: "dear", keeps: true, capital: 8000 },
      { id: "fast", keeps: true, payback: 30000, capital: 12000 },
      { id: "cheap", keeps: true, capital: 2000 },
      { id: "done", keeps: true, payback: 100, capital: 0 },
      { id: "unwanted", keeps: false, payback: 10, capital: 500 },
      { id: "atLimit", keeps: true, payback: 100000, capital: 15000 },
      { id: "tooSlow", keeps: true, payback: 380000, capital: 15000 },
    ]);
    expect(order.map((r) => r.id)).toEqual(["fast", "slow", "atLimit"]);
    expect(RemotePlan.paysBack(undefined)).toBe(false);
    expect(RemotePlan.paysBack(100001)).toBe(false);
  });
});

describe("distances across rooms", () => {
  it("places rooms on one grid", () => {
    expect(WorldPos.roomXY("W24S27")).toEqual({ x: -25, y: 27 });
    expect(WorldPos.roomXY("E0N0")).toEqual({ x: 0, y: -1 });
    expect(WorldPos.roomXY("sim")).toBeUndefined();
  });

  it("measures between tiles of neighbouring rooms", () => {
    const a = { x: 40, y: 25, roomName: "W24S27" };
    expect(WorldPos.range(a, { x: 5, y: 25, roomName: "W23S27" })).toBe(15);
    expect(WorldPos.range(a, { x: 40, y: 5, roomName: "W24S28" })).toBe(30);
    expect(WorldPos.range(a, { x: 1, y: 1, roomName: "nowhere" })).toBe(Infinity);
  });
});

describe("OutpostPlan.staffing", () => {
  const crew = (id: string, miners: number, haulers: number) => ({ id, wanted: 3, miners, haulers, minerCost: 300, haulerCost: 150 });

  it("crews one source at a time, nearest first", () => {
    const first = OutpostPlan.staffing([crew("a", 0, 0), crew("b", 0, 0)]);
    expect(first[0].wait).toBeUndefined();
    expect(first[1].wait).toContain("source before it");
    const partly = OutpostPlan.staffing([crew("a", 1, 2), crew("b", 0, 0)]);
    expect(partly[1].wait).toContain("source before it");
    const full = OutpostPlan.staffing([crew("a", 1, 3), crew("b", 0, 0)]);
    expect(full[1].wait).toBeUndefined();
  });

  it("lets a source that is being worked replace what it lost, whatever the one before it lacks", () => {
    // Its miner is alive and waits for haulers.
    expect(OutpostPlan.staffing([crew("a", 1, 0), crew("b", 1, 0)])[1].wait).toBeUndefined();
    // Its haulers are alive and its miner died.
    expect(OutpostPlan.staffing([crew("a", 1, 2), crew("b", 0, 2)])[1].wait).toBeUndefined();
  });

  it("keeps replacing the crew of a source that has all its creeps", () => {
    const result = OutpostPlan.staffing([crew("a", 0, 0), crew("b", 1, 3)], 100);
    expect(result[0].wait).toContain("extension");
    expect(result[1].wait).toBeUndefined();
  });

  it("lets an extension go first when finishing it costs less than the missing creeps", () => {
    // A whole crew is missing, 750 energy; the extension needs 314.
    expect(OutpostPlan.staffing([crew("a", 0, 0)], 314)[0].wait).toContain("314");
    // Once the miner is digging its haulers are not held back.
    expect(OutpostPlan.staffing([crew("a", 1, 0)], 314)[0].wait).toBeUndefined();
    expect(OutpostPlan.staffing([crew("a", 0, 0)], 2500)[0].wait).toBeUndefined();
    expect(OutpostPlan.staffing([crew("a", 0, 0)], undefined)[0].wait).toBeUndefined();
  });
});

describe("ranking remote sources by forecast return", () => {
  const c = (id: string, distance: number, score: number): Candidate => ({ room: "W1N1", id, x: 1, y: 1, spots: 1, capacity: 1500, distance, pays: true, score });

  it("takes the best return first, even when it is farther away", () => {
    expect(OutpostPlan.choose([c("near", 30, 2.0), c("far", 60, 3.1)], 1, []).map((s) => s.id)).toEqual(["far"]);
  });

  it("keeps a source already worked, and falls back to distance on equal returns", () => {
    expect(OutpostPlan.choose([c("near", 30, 2.0), c("far", 60, 2.5)], 1, ["near"]).map((s) => s.id)).toEqual(["near"]);
    expect(OutpostPlan.choose([c("b", 50, 2), c("a", 40, 2)], 2, []).map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("treats energy as scarce until the books say spawn time is tighter", () => {
    expect(OutpostPlan.scarce(0.9, undefined)).toBe("energy");
    expect(OutpostPlan.scarce(0.2, 0.3)).toBe("energy");
    expect(OutpostPlan.scarce(0.8, 0.3)).toBe("time");
  });

  it("gives up a source in use for one that returns clearly more, unless its road was started", () => {
    const gain = Tuning.REMOTE_SWITCH_GAIN;
    // Clearly better: the worse of the two in use makes way.
    expect(OutpostPlan.choose([c("a", 30, 2.0), c("b", 40, 3.0), c("corner", 60, 2.0 * gain + 0.1)], 2, ["a", "b"]).map((s) => s.id)).toEqual(["b", "corner"]);
    // A little better is not worth moving a crew for.
    expect(OutpostPlan.choose([c("a", 30, 2.0), c("corner", 60, 2.0 * gain - 0.1)], 1, ["a"]).map((s) => s.id)).toEqual(["a"]);
    // A road to it has been started: it stays.
    expect(OutpostPlan.choose([c("a", 30, 2.0), c("corner", 60, 9)], 1, ["a"], ["a"]).map((s) => s.id)).toEqual(["a"]);
  });
});

describe("which of our colonies works a remote source", () => {
  const free = true;
  it("leaves a source to the colony that already works it", () => {
    expect(OutpostPlan.leaveTo("A", 40, false, false, [{ colony: "B", works: 45, free }])).toBe("B");
    expect(OutpostPlan.leaveTo("A", 40, false, false, [])).toBeUndefined();
  });
  it("takes it over only when clearly nearer, and never from a colony that built a road", () => {
    expect(OutpostPlan.leaveTo("A", 20, false, false, [{ colony: "B", works: 60, free }])).toBeUndefined();
    expect(OutpostPlan.leaveTo("A", 50, false, false, [{ colony: "B", works: 60, free }])).toBe("B");
    expect(OutpostPlan.leaveTo("A", 20, false, false, [{ colony: "B", works: 60, kept: true, free }])).toBe("B");
  });
  it("does not let an unfinished road hold a source against a colony that is far nearer", () => {
    // Seen live: 112 tiles from the holder with 11,700 of road to build, 66 from the sister.
    expect(OutpostPlan.leaveTo("A", 66, false, false, [{ colony: "B", works: 112, kept: true, left: 11700, free }])).toBeUndefined();
    expect(OutpostPlan.leaveTo("B", 112, true, true, [{ colony: "A", near: 66, free }], undefined, 11700)).toBe("A");
    expect(OutpostPlan.leaveTo("B", 112, true, true, [{ colony: "A", works: 66, free }], undefined, 11700)).toBe("A");
    // The sister has no room for it: the holder keeps it.
    expect(OutpostPlan.leaveTo("B", 112, true, true, [{ colony: "A", near: 66, free: false }], undefined, 11700)).toBeUndefined();
    // A finished road holds, and so does an unfinished one when the sister is only somewhat nearer.
    expect(OutpostPlan.leaveTo("A", 66, false, false, [{ colony: "B", works: 112, kept: true, left: 0, free }])).toBe("B");
    expect(OutpostPlan.leaveTo("B", 112, true, true, [{ colony: "A", near: 66, free }])).toBeUndefined();
    expect(OutpostPlan.leaveTo("A", 95, false, false, [{ colony: "B", works: 112, kept: true, left: 11700, free }])).toBe("B");
    expect(OutpostPlan.leaveTo("B", 112, true, true, [{ colony: "A", near: 95, free }], undefined, 11700)).toBeUndefined();
    // Seen live: 95 tiles from the holder with 7,200 of road to build, 69 from a sister with a free place.
    expect(OutpostPlan.leaveTo("A", 69, false, false, [{ colony: "B", works: 95, kept: true, left: 7200, free }])).toBeUndefined();
    expect(OutpostPlan.leaveTo("B", 95, true, true, [{ colony: "A", near: 69, free }], undefined, 7200)).toBe("A");
  });
  it("gives up its own when a sister colony took it, unless this one has the road", () => {
    expect(OutpostPlan.leaveTo("A", 60, true, false, [{ colony: "B", works: 20, free }])).toBe("B");
    expect(OutpostPlan.leaveTo("B", 20, true, false, [{ colony: "A", works: 60, free }])).toBeUndefined();
    expect(OutpostPlan.leaveTo("A", 60, true, true, [{ colony: "B", works: 20, free }])).toBeUndefined();
    // The same distance: exactly one of the two keeps it.
    expect(OutpostPlan.leaveTo("A", 30, true, false, [{ colony: "B", works: 30, free }])).toBeUndefined();
    expect(OutpostPlan.leaveTo("B", 30, true, false, [{ colony: "A", works: 30, free }])).toBe("A");
  });
  it("leaves an unworked source to a clearly nearer colony that is looking for one", () => {
    expect(OutpostPlan.leaveTo("A", 60, false, false, [{ colony: "B", near: 20, free }])).toBe("B");
    expect(OutpostPlan.leaveTo("A", 60, false, false, [{ colony: "B", near: 20, free: false }])).toBeUndefined();
    expect(OutpostPlan.leaveTo("A", 30, false, false, [{ colony: "B", near: 20, free }])).toBeUndefined();
    expect(OutpostPlan.leaveTo("A", 60, true, true, [{ colony: "B", near: 20, free }])).toBeUndefined();
  });
});

describe("how many remote sources a colony looks for from stage 2", () => {
  it("counts a crew at what the colony's crews really take of the spawn's time", () => {
    // W26S23 as seen: 37% free of its own creeps, two crews at 12% each, a usual crew 17.6%.
    expect(Math.floor(OutpostPlan.crewSlots(0.37, 0.24, 2, 0.176))).toBe(3);
    // Large crews (four haulers and a reserver, 22% each): no third.
    expect(Math.floor(OutpostPlan.crewSlots(0.5, 0.44, 2, 0.176))).toBe(2);
    // None held yet: the usual size.
    expect(Math.floor(OutpostPlan.crewSlots(0.37, 0, 0, 0.176))).toBe(2);
    // The crews' wishes missing for a tick: not counted at nothing.
    expect(OutpostPlan.crewSlots(0.37, 0, 2, 0.176)).toBeLessThan(5);
    expect(OutpostPlan.crewSlots(0, 0.24, 2, 0)).toBeLessThanOrEqual(2);
  });

  it("takes one more source only when the spawn's free time has carried it for a while without a break", () => {
    // Two held, the target asks for two, and for one tick the count says three.
    const first = OutpostPlan.wantedSteady(2, 2, 3.2, 9, undefined, 1000, 100);
    expect(first).toEqual({ wanted: 2, since: 1000, waited: 0 });
    // The next tick it says two again: the wait is dropped.
    expect(OutpostPlan.wantedSteady(2, 2, 2.4, 9, first.since, 1001, 100)).toEqual({ wanted: 2 });
    // Carried for the whole time: taken.
    expect(OutpostPlan.wantedSteady(2, 2, 3.2, 9, 1000, 1099, 100).wanted).toBe(2);
    expect(OutpostPlan.wantedSteady(2, 2, 3.2, 9, 1000, 1100, 100)).toEqual({ wanted: 3, since: 1000 });
    // What the income target asks for and what is held never wait.
    expect(OutpostPlan.wantedSteady(3, 1, 0, 9, undefined, 1000, 100)).toEqual({ wanted: 3 });
    expect(OutpostPlan.wantedSteady(2, 4, 1, 9, undefined, 1000, 100)).toEqual({ wanted: 4 });
  });

  it("takes what the spawn's free time carries, never less than the income target or what it works now", () => {
    expect(OutpostPlan.wantedBy(2, 2, 5.7, undefined)).toBe(5);
    expect(OutpostPlan.wantedBy(2, 0, 0.4, undefined)).toBe(2);
    expect(OutpostPlan.wantedBy(2, 4, 1, undefined)).toBe(4);
    expect(OutpostPlan.wantedBy(0, 0, -3, undefined)).toBe(0);
  });
  it("is held down by the CPU that is free, and by the most allowed", () => {
    expect(OutpostPlan.wantedBy(2, 4, 6, 3.9)).toBe(3);
    expect(OutpostPlan.wantedBy(2, 4, 6, 0)).toBe(2);
    expect(OutpostPlan.wantedBy(2, 2, 40, 40, 8)).toBe(8);
  });
});

describe("remote crews and the spawn's time", () => {
  const crew = (id: string, miners: number, haulers: number, share: number) => ({ id, wanted: 3, miners, haulers, minerCost: 300, haulerCost: 150, share });
  it("refuses a source nobody works yet when its crew does not fit", () => {
    const result = OutpostPlan.staffing([crew("a", 0, 0, 0.13)], undefined, 0.12);
    expect(result[0].wait).toContain("no time left");
  });
  it("keeps replacing the crew of a source that is being worked, even when time is short", () => {
    const result = OutpostPlan.staffing([crew("a", 1, 2, 0.13), crew("b", 0, 0, 0.05)], undefined, 0.12);
    expect(result[0].wait).toBeUndefined();
    // What it takes is gone for the next one.
    expect(result[1].wait).toContain("no time left");
  });
});

describe("more remote sources only once those worked have earned their keep", () => {
  it("counts a short or thin record as no proof either way", () => {
    expect(OutpostPlan.proven(5000, 0, 800)).toBe(true);
    expect(OutpostPlan.proven(500, 0, 2000)).toBe(true);
  });
  it("holds back when the crews cost more than they brought home", () => {
    expect(OutpostPlan.proven(6000, 4000, 2000)).toBe(false);
    expect(OutpostPlan.proven(6000, 6000, 2000)).toBe(true);
    expect(OutpostPlan.proven(6000, 15000, 2000)).toBe(true);
  });
});
