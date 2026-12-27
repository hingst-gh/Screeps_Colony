import { describe, expect, it } from "vitest";
import { Sim } from "../helpers/sim";
import { Tuning } from "../../src/config/Tuning";
import { ExpansionPlan } from "../../src/expansion/ExpansionPlan";
import { Placement } from "../../src/layout/Placement";

new Sim("W1N1");

const intel = (over: Partial<RoomIntelMemory> = {}): RoomIntelMemory => ({
  at: 1000,
  sources: [
    { id: "a", x: 10, y: 10, spots: 3, capacity: 1500 },
    { id: "b", x: 40, y: 40, spots: 2, capacity: 1500 },
  ],
  lairs: 0,
  core: false,
  others: [],
  ctrl: { x: 25, y: 5 },
  ...over,
});
const context = (over: object = {}) => ({ me: "me", now: 1100, distance: 1, worked: 0, ...over });

describe("which colonies can found another", () => {
  const colony = { name: "A", level: 4, capacity: 1300, spawns: 1, threat: 0 };
  it("needs the level, the spawn capacity and peace at home", () => {
    expect(ExpansionPlan.ready(colony)).toBe(true);
    // A claimer costs 650: level 3 with its ten extensions is enough.
    expect(ExpansionPlan.ready({ ...colony, level: 3, capacity: 800 })).toBe(true);
    expect(ExpansionPlan.ready({ ...colony, level: 2 })).toBe(false);
    expect(ExpansionPlan.ready({ ...colony, capacity: 550 })).toBe(false);
    expect(ExpansionPlan.ready({ ...colony, threat: 2 })).toBe(false);
    expect(ExpansionPlan.ready({ ...colony, spawns: 0 })).toBe(false);
  });
  it("counts a colony as young until it has a spawn and stage-2 capacity", () => {
    expect(ExpansionPlan.young({ ...colony, spawns: 0 })).toBe(true);
    expect(ExpansionPlan.young({ ...colony, capacity: 300 })).toBe(true);
    expect(ExpansionPlan.young({ ...colony, capacity: Tuning.STAGE2_CAPACITY })).toBe(false);
  });
});

describe("rooms within reach", () => {
  // A row of rooms: A - B - C - D, and E off B behind a zone wall.
  const exits: Record<string, string[]> = { A: ["B"], B: ["A", "C", "E"], C: ["B", "D"], D: ["C"], E: ["B"] };
  it("counts rooms by steps, up to the range, leaving out walled-off zones", () => {
    const reach = ExpansionPlan.reach("A", 2, (r) => exits[r] ?? [], (r) => r !== "E");
    expect([...reach.entries()].sort()).toEqual([
      ["B", 1],
      ["C", 2],
    ]);
  });
  it("does not reach through a walled-off room", () => {
    const reach = ExpansionPlan.reach("A", 3, (r) => exits[r] ?? [], (r) => r !== "B");
    expect(reach.size).toBe(0);
  });
});

describe("rooms that may not be claimed", () => {
  it("allows a free room with sources and a controller", () => {
    expect(ExpansionPlan.refusal(intel(), context())).toBeUndefined();
  });
  it.each([
    [undefined, {}, "nobody has looked"],
    [intel({ at: 1 }), { now: 1 + Tuning.EXPAND_INTEL_MAX_AGE + 1 }, "last seen"],
    [intel({ owner: "Neighbor" }), {}, "Neighbor owns it"],
    [intel({ owner: "me" }), {}, "already ours"],
    [intel({ reserver: "Neighbor" }), {}, "Neighbor has reserved it"],
    [intel({ seen: { Neighbor: 900 } }), {}, "Neighbor has worked there"],
    [intel(), { foreignNeighbour: "Neighbor" }, "touches a room Neighbor owns"],
    [intel({ ctrl: undefined }), {}, "no controller"],
    [intel({ lairs: 3 }), {}, "Source Keeper"],
    [intel({ core: true }), {}, "stronghold"],
    [intel({ sources: [] }), {}, "no sources"],
    [intel({ danger: 5000 }), {}, "armed enemies"],
    [intel(), { avoidUntil: 5000 }, "failed"],
  ])("refuses %#", (notes, over, why) => {
    expect(ExpansionPlan.refusal(notes as RoomIntelMemory | undefined, context(over))).toContain(why);
  });
  it("allows a room another player's scout or passing creep is in", () => {
    expect(ExpansionPlan.refusal(intel({ others: ["Neighbor"] }), context())).toBeUndefined();
  });
  it("allows a room where another player last worked long ago", () => {
    expect(ExpansionPlan.refusal(intel({ at: 40000, seen: { Neighbor: 900 } }), context({ now: 40100 }))).toBeUndefined();
  });
  it("allows a room we have reserved ourselves", () => {
    expect(ExpansionPlan.refusal(intel({ reserver: "me" }), context())).toBeUndefined();
  });
});

describe("choosing between rooms", () => {
  it("prefers more sources and nearer rooms, but not at the price of a colony's remote mining room", () => {
    const beside = ExpansionPlan.score(intel(), context());
    const one = ExpansionPlan.score(intel({ sources: intel().sources.slice(0, 1) }), context({ distance: 2 }));
    const near = ExpansionPlan.score(intel(), context({ distance: 2 }));
    const far = ExpansionPlan.score(intel(), context({ distance: 4 }));
    expect(near).toBeGreaterThan(one);
    // Close is slightly better by itself...
    expect(beside).toBeGreaterThan(near);
    expect(near).toBeGreaterThan(far);
    // ...but taking a remote mining room from a colony costs more, and
    // most where that colony has few remote sources left.
    expect(ExpansionPlan.taken(2, 6)).toBe(2 * Tuning.EXPAND_SCORE_TAKEN_SOURCE);
    expect(ExpansionPlan.taken(2, 3)).toBeGreaterThan(ExpansionPlan.taken(2, 6));
    expect(ExpansionPlan.taken(2, 0)).toBe(8 * Tuning.EXPAND_SCORE_TAKEN_SOURCE);
    expect(ExpansionPlan.score(intel(), context({ taken: ExpansionPlan.taken(2, 6) }))).toBeLessThan(near);
    expect(ExpansionPlan.score(intel(), context({ taken: ExpansionPlan.taken(2, 0) }))).toBeLessThan(0);
    // A source we already harvest there, and a room next door that a
    // colony of ours also has next door, both count against a claim.
    expect(ExpansionPlan.score(intel(), context({ distance: 2, worked: 1 }))).toBe(near - Tuning.EXPAND_SCORE_WORKED_SOURCE);
    expect(ExpansionPlan.score(intel(), context({ distance: 2, shared: 2 }))).toBe(near - 2 * Tuning.EXPAND_SCORE_SHARED_REMOTE);
  });

  it("claims no one-source room while the empire is small, and none beside a colony, unless the owner names it", () => {
    const single = intel({ sources: intel().sources.slice(0, 1) });
    expect(ExpansionPlan.refusal(single, context({ rooms: 2 }))).toContain("one source");
    expect(ExpansionPlan.refusal(single, context({ rooms: Tuning.EXPAND_ONE_SOURCE_FROM_ROOMS }))).toBeUndefined();
    expect(ExpansionPlan.refusal(single, context({ rooms: 2, designated: true }))).toBeUndefined();
    expect(ExpansionPlan.refusal(intel(), context({ rooms: 2, beside: "W1N1" }))).toContain("touches our colony W1N1");
    expect(ExpansionPlan.refusal(intel(), context({ rooms: 2, beside: "W1N1", designated: true }))).toBeUndefined();
    expect(ExpansionPlan.refusal(intel(), context({ rooms: 2, beside: "W1N1", strongPair: true }))).toBeUndefined();
    // A room the owner names needs no place on the league's agreed list.
    expect(ExpansionPlan.refusal(intel(), context({ agreed: false }))).toContain("agreed");
    expect(ExpansionPlan.refusal(intel(), context({ agreed: false, designated: true }))).toBeUndefined();
  });

  it("lets two colonies stand side by side only when both are very strong", () => {
    const rich = intel({ min: "H" });
    const ctx = context({ minerals: ["Z"] });
    expect(ExpansionPlan.strongPair(rich, ctx, 2, 4)).toBe(true);
    expect(ExpansionPlan.strongPair(rich, ctx, 1, 4)).toBe(false); // the colony beside it has one source
    expect(ExpansionPlan.strongPair(rich, ctx, 2, 3)).toBe(false); // too few remote sources of its own
    expect(ExpansionPlan.strongPair(intel({ min: "Z" }), ctx, 2, 4)).toBe(false); // no new mineral
    expect(ExpansionPlan.strongPair(intel({ min: "H", sources: intel().sources.slice(0, 1) }), ctx, 2, 4)).toBe(false);
  });
  it("adds for a mineral we do not dig yet and for free sources next door, and takes off for a room our terminals cannot reach", () => {
    const plain = ExpansionPlan.score(intel(), context());
    expect(ExpansionPlan.score(intel({ min: "H" }), context({ minerals: ["Z"] }))).toBeGreaterThan(plain);
    expect(ExpansionPlan.score(intel({ min: "Z" }), context({ minerals: ["Z"] }))).toBe(plain);
    expect(ExpansionPlan.score(intel(), context({ remotes: 3 }))).toBeGreaterThan(plain);
    // No more than four are counted: a colony cannot work them all early on.
    expect(ExpansionPlan.score(intel(), context({ remotes: 9 }))).toBe(ExpansionPlan.score(intel(), context({ remotes: 4 })));
    expect(ExpansionPlan.score(intel(), context({ connected: false }))).toBeLessThan(plain);
    // Where only some minerals are worth having (a season's rule), a new
    // mineral outside that list adds nothing; one on it does.
    expect(ExpansionPlan.score(intel({ min: "X" }), context({ minerals: ["Z"], useful: ["Z", "L", "U", "K"] }))).toBe(plain);
    expect(ExpansionPlan.score(intel({ min: "L" }), context({ minerals: ["Z"], useful: ["Z", "L", "U", "K"] }))).toBeGreaterThan(plain);
    expect(ExpansionPlan.score(intel({ min: "Z" }), context({ minerals: ["Z"], useful: ["Z", "L", "U", "K"] }))).toBe(plain);
    // A second source still outweighs a new mineral.
    expect(ExpansionPlan.score(intel(), context())).toBeGreaterThan(ExpansionPlan.score(intel({ sources: intel().sources.slice(0, 1), min: "H" }), context({ minerals: [] })));
  });
  it("counts as free only sources in unowned, unreserved rooms that no other player digs", () => {
    const room = (over: Partial<RoomIntelMemory> = {}): RoomIntelMemory => ({ ...intel(), ...over });
    expect(ExpansionPlan.freeRemotes([room(), undefined], "me")).toBe(room().sources.length);
    expect(ExpansionPlan.freeRemotes([room({ owner: "X" }), room({ reserver: "X" }), room({ lairs: 4 })], "me")).toBe(0);
    expect(ExpansionPlan.freeRemotes([room({ reserver: "me" })], "me")).toBe(room().sources.length);
    expect(ExpansionPlan.freeRemotes([room({ sources: room().sources.map((s, i) => (i === 0 ? { ...s, p: "X" } : s)) })], "me")).toBe(room().sources.length - 1);
  });
  it("takes the best score, the nearer room on a tie", () => {
    const best = ExpansionPlan.best([
      { room: "B", parent: "A", score: 30, distance: 2 },
      { room: "C", parent: "A", score: 30, distance: 1 },
      { room: "D", parent: "A", score: 10, distance: 1 },
    ]);
    expect(best?.room).toBe("C");
    expect(ExpansionPlan.best([])).toBeUndefined();
  });
});

describe("where a new room's first spawn goes", () => {
  it("picks open ground near the sources and the controller, not beside any of them or a wall", () => {
    // Open room with a wall block in the middle.
    const walkable = (x: number, y: number) => !(x >= 20 && x <= 30 && y >= 20 && y <= 30);
    const points = [
      { x: 10, y: 10 },
      { x: 40, y: 12 },
      { x: 25, y: 5 },
    ];
    const spot = Placement.spawnSpot(walkable, points, 3)!;
    expect(spot).toBeDefined();
    for (const p of points) expect(Math.max(Math.abs(p.x - spot.x), Math.abs(p.y - spot.y))).toBeGreaterThanOrEqual(4);
    // Three open tiles every way.
    for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) expect(walkable(spot.x + dx, spot.y + dy)).toBe(true);
    expect(spot.y).toBeLessThan(20);
  });
  it("settles for tight ground rather than nothing, and gives up only when there is none", () => {
    const corridor = (x: number, y: number) => y === 25;
    expect(Placement.spawnSpot(corridor, [{ x: 2, y: 25 }], 3)).toBeDefined();
    expect(Placement.spawnSpot(() => false, [], 3)).toBeUndefined();
  });
});

describe("what lies near a room, from its name", () => {
  it("tells highways, Source Keeper rooms and the centre room from ordinary rooms", () => {
    expect(ExpansionPlan.kind("W30S22")).toBe("highway");
    expect(ExpansionPlan.kind("W27S20")).toBe("highway");
    expect(ExpansionPlan.kind("W26S24")).toBe("keeper");
    expect(ExpansionPlan.kind("W25S25")).toBe("centre");
    expect(ExpansionPlan.kind("W29S22")).toBe("normal");
    expect(ExpansionPlan.kind("sim")).toBe("normal");
  });
  it("counts the rooms to the nearest highway", () => {
    expect(ExpansionPlan.toHighway("W29S22")).toBe(1);
    expect(ExpansionPlan.toHighway("W26S23")).toBe(3);
    expect(ExpansionPlan.toHighway("W25S25")).toBe(5);
    expect(ExpansionPlan.toHighway("W30S25")).toBe(0);
  });
  it("scores a Source Keeper room next door and a highway within two rooms", () => {
    const plain = ExpansionPlan.score(intel(), context());
    expect(ExpansionPlan.score(intel(), context({ keepers: 2 }))).toBe(plain + Tuning.EXPAND_SCORE_KEEPER);
    expect(ExpansionPlan.score(intel(), context({ highway: 2 }))).toBe(plain + Tuning.EXPAND_SCORE_HIGHWAY);
    expect(ExpansionPlan.score(intel(), context({ highway: 3, keepers: 0 }))).toBe(plain);
  });
});
