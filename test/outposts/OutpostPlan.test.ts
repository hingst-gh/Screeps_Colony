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

describe("the arithmetic of a remote harvester", () => {
  it("has bodies that carry twice what they dig with", () => {
    expect(Bodies.build("remote", 250)).toEqual([]);
    expect(Bodies.build("remote", 300)).toEqual(["work", "carry", "carry", "move", "move"]);
    // 350 buys full speed when loaded: one MOVE per other part.
    expect(Bodies.build("remote", 350)).toEqual(["work", "carry", "carry", "move", "move", "move"]);
    expect(Bodies.build("remote", 550)).toEqual(["work", "carry", "carry", "carry", "move", "move", "move", "move"]);
    expect(Bodies.cost(Bodies.build("remote", 5000))).toBe(1500);
    expect(Bodies.build("scout", 300)).toEqual(["move"]);
  });

  it("walks slower when loaded unless it has a MOVE per part", () => {
    const small = Bodies.build("remote", 300);
    expect(RemotePlan.pace(small, false)).toBe(1);
    expect(RemotePlan.pace(small, true)).toBe(2);
    expect(RemotePlan.pace(Bodies.build("remote", 350), true)).toBe(1);
  });

  it("pays for a near source and not for a far one", () => {
    const body = Bodies.build("remote", 300);
    const near = RemotePlan.estimate(40, body);
    // 40 out, 80 back, 50 digging, 10 lost: 180 ticks for 100 energy.
    expect(near.cycle).toBe(180);
    expect(near.trips).toBe(8);
    expect(near.ratio).toBeCloseTo(800 / 300);
    expect(near.pays).toBe(true);
    expect(RemotePlan.estimate(100, body).pays).toBe(false);
  });

  it("sizes the crew to the source, its digging spots and the cap", () => {
    const estimate = RemotePlan.estimate(40, Bodies.build("remote", 300));
    expect(RemotePlan.crew(estimate, 1, 1500)).toBe(2);
    expect(RemotePlan.crew(estimate, 8, 1500)).toBe(Tuning.REMOTE_PER_SOURCE_MAX);
    expect(RemotePlan.crew(RemotePlan.estimate(100, Bodies.build("remote", 300)), 8, 1500)).toBe(0);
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
