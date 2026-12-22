import { describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { Bodies } from "../../src/creeps/Bodies";
import { Candidate, OutpostPlan } from "../../src/outposts/OutpostPlan";
import { RemotePlan } from "../../src/outposts/RemotePlan";
import { WorldPos } from "../../src/world/WorldPos";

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

  it("does not move in where another player already works, but stays where it already is", () => {
    expect(ok(seen({ others: ["Neighbor"] }))).toBe("Neighbor already works there");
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

  it("has a miner body of WORK and MOVE in pairs, up to three", () => {
    expect(Bodies.build("remoteMiner", 100)).toEqual([]);
    expect(miner).toEqual(["work", "work", "move", "move"]);
    expect(Bodies.build("remoteMiner", 5000)).toEqual(["work", "work", "work", "move", "move", "move"]);
    expect(Bodies.build("scout", 300)).toEqual(["move"]);
  });

  it("knows a loaded hauler walks at half speed on open ground", () => {
    expect(RemotePlan.pace(hauler, false)).toBe(1);
    expect(RemotePlan.pace(hauler, true)).toBe(2);
    expect(RemotePlan.pace(miner, false)).toBe(1);
  });

  it("counts the miner and its haulers in the cost, and decay in the income", () => {
    // 40 tiles out. The miner digs 4 a tick; 2 decay (one pile at the
    // source, one at a drop-off point with no container), 2 come home.
    const e = RemotePlan.estimate(40, 1500, miner, hauler, false);
    expect(e.dug).toBe(4);
    expect(e.lost).toBe(2);
    expect(e.round).toBe(130); // 40 out, 80 back loaded, 10 lost
    expect(e.haulers).toBe(2); // 2 a tick over 130 ticks is 260; a hauler carries 200
    expect(e.delivered).toBe(2);
    expect(e.cost).toBe(300 + 2 * 300);
    expect(e.income).toBe(2 * (1500 - 40));
    expect(e.ratio).toBeCloseTo(2920 / 900);
    expect(e.pays).toBe(true);
  });

  it("does better once the drop-off point has a container", () => {
    const bare = RemotePlan.estimate(40, 1500, miner, hauler, false);
    const boxed = RemotePlan.estimate(40, 1500, miner, hauler, true);
    expect(boxed.lost).toBe(1);
    expect(boxed.delivered).toBeGreaterThan(bare.delivered);
  });

  it("refuses a source too far away to pay for its miner and haulers", () => {
    const far = RemotePlan.estimate(400, 1500, miner, hauler, false);
    expect(far.haulers).toBe(Tuning.REMOTE_HAULERS_PER_SOURCE_MAX);
    expect(far.ratio).toBeLessThan(Tuning.REMOTE_MIN_RETURN);
    expect(far.pays).toBe(false);
  });

  it("never digs more than the source refills", () => {
    const big = Bodies.build("remoteMiner", 5000);
    expect(RemotePlan.estimate(40, 1500, big, hauler, true).dug).toBe(5);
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

  it("holds the haulers of a second source that already has its miner", () => {
    const result = OutpostPlan.staffing([crew("a", 1, 0), crew("b", 1, 0)]);
    expect(result[0].wait).toBeUndefined();
    expect(result[1].wait).toContain("source before it");
  });

  it("keeps replacing the crew of a source that has all its creeps", () => {
    const result = OutpostPlan.staffing([crew("a", 1, 0), crew("b", 1, 3)], 100);
    expect(result[0].wait).toContain("extension");
    expect(result[1].wait).toBeUndefined();
  });

  it("lets an extension go first when finishing it costs less than the missing creeps", () => {
    // Three haulers are missing, 450 energy; the extension needs 314.
    expect(OutpostPlan.staffing([crew("a", 1, 0)], 314)[0].wait).toContain("314");
    // One hauler is missing, 150 energy: cheaper than the extension.
    expect(OutpostPlan.staffing([crew("a", 1, 2)], 314)[0].wait).toBeUndefined();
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
    expect(OutpostPlan.choose([c("near", 30, 2.0), c("far", 60, 3.1)], 1, ["near"]).map((s) => s.id)).toEqual(["near"]);
    expect(OutpostPlan.choose([c("b", 50, 2), c("a", 40, 2)], 2, []).map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("treats energy as scarce until the books say spawn time is tighter", () => {
    expect(OutpostPlan.scarce(0.9, undefined)).toBe("energy");
    expect(OutpostPlan.scarce(0.2, 0.3)).toBe("energy");
    expect(OutpostPlan.scarce(0.8, 0.3)).toBe("time");
  });
});
