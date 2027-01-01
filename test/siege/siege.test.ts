import { SiegeAdapter } from "../../src/siege/SiegeAdapter";
import { beforeEach, describe, expect, it } from "vitest";
import { mockGame } from "../helpers/mockGame";
import { Arsenal } from "../../src/siege/Arsenal";
import { EntryScore, SiegeMap } from "../../src/siege/EntryScore";
import { ForceSizing } from "../../src/siege/ForceSizing";
import { SiegeTargets } from "../../src/siege/SiegeTargets";
import { SiegeProcess } from "../../src/siege/SiegeProcess";

describe("siege arsenal", () => {
  it("builds the unboosted bodies of the plan", () => {
    const l7 = Arsenal.of(5600, 0);
    expect(l7.healer).toMatchObject({ heal: 18, move: 18 });
    expect(l7.wrecker).toMatchObject({ work: 25, move: 25 });
    expect(Arsenal.healing(l7.healer, 0)).toBe(216);
    expect(Arsenal.wrecking(l7.wrecker, 0)).toBe(1250);
    const l8 = Arsenal.of(12900, 0);
    expect(l8.healer).toMatchObject({ heal: 25, move: 25 });
    expect(Arsenal.cost(l8.healer)).toBe(7500);
  });
  it("never builds a body over the energy or over 50 parts", () => {
    for (const energy of [300, 800, 2300, 5600, 12900]) {
      for (const tier of [0, 1, 2, 3] as const) {
        const a = Arsenal.of(energy, tier);
        for (const body of [a.healer, a.wrecker, a.ranged]) {
          expect(Arsenal.cost(body)).toBeLessThanOrEqual(energy);
          expect(Arsenal.parts(body)).toBeLessThanOrEqual(50);
        }
      }
    }
  });
  it("gives a boosted body TOUGH in front and fewer MOVE parts", () => {
    const a = Arsenal.of(12900, 3);
    expect(a.wrecker).toMatchObject({ tough: 10, work: 30, move: 10 });
    expect(Arsenal.wrecking(a.wrecker, 3)).toBe(6000);
    expect(Arsenal.healing(a.healer, 3)).toBe(1440);
  });
  it("cuts damage on boosted TOUGH parts only as far as they reach", () => {
    const body = { tough: 10, work: 30, heal: 0, ranged: 0, move: 10 };
    expect(Arsenal.taken(1000, body, 3)).toBeCloseTo(300);
    expect(Math.round(Arsenal.taken(3600, body, 3))).toBe(1267); // six towers at close range
    expect(Arsenal.taken(1000, body, 0)).toBe(1000);
  });
});

describe("siege force sizing", () => {
  const base = { hits: 1_000_000, repair: 0, frontSlots: 3, healSlots: 3 };
  it("needs no more than one healer where nothing fires", () => {
    const s = ForceSizing.size({ ...base, arsenal: Arsenal.of(5600, 0), damage: 0, healerDamage: 0 });
    expect(s.ok).toBe(true);
    expect(s.healers).toBe(1);
    expect(s.wreckers).toBe(3);
    expect(s.ticks).toBe(Math.ceil(1_000_000 / 3750));
  });
  it("keeps the margin: 1.25 times the damage, and enough with one healer lost", () => {
    const s = ForceSizing.size({ ...base, arsenal: Arsenal.of(5600, 0), damage: 600, healerDamage: 600 });
    expect(s.ok).toBe(true);
    expect(s.healing).toBeGreaterThanOrEqual(600 * 1.25);
    expect(ForceSizing.healing(s.healers - 1, 2, 216)).toBeGreaterThanOrEqual(600);
  });
  it("brings a ranged fighter for every two fighting defenders seen, five at most", () => {
    const size = (defenders: number): number => ForceSizing.size({ ...base, arsenal: Arsenal.of(5600, 0), damage: 0, healerDamage: 0, defenders }).ranged;
    expect(size(0)).toBe(1);
    expect(size(5)).toBe(3);
    expect(size(20)).toBe(5);
  });
  it("brings the ranged fighters to shoot down the two strongest melee defenders in 12 ticks, or does not go", () => {
    const size = (sortie: number) => ForceSizing.size({ ...base, arsenal: Arsenal.of(5600, 0), damage: 0, healerDamage: 0, defenders: 2, sortie });
    // Two creeps of 20 ATTACK and 20 MOVE: 8,000 hits, against 200 a tick a fighter.
    expect(size(8000).ranged).toBe(4);
    expect(size(8000).ok).toBe(true);
    const big = size(20000);
    expect(big.ok).toBe(false);
    expect(big.reasons.join(" ")).toMatch(/cannot be shot down/);
  });
  it("refuses a fed level 8 room without boosts and accepts it with them", () => {
    const plain = ForceSizing.size({ ...base, arsenal: Arsenal.of(12900, 0), damage: 3600, healerDamage: 3000 });
    expect(plain.ok).toBe(false);
    expect(plain.reasons.join(" ")).toMatch(/unhealed|cannot cover/);
    const boosted = ForceSizing.size({ ...base, arsenal: Arsenal.of(12900, 3), damage: 3600, healerDamage: 3000 });
    expect(boosted.ok).toBe(true);
    expect(boosted.compounds.heal).toBeGreaterThan(0);
  });
  it("counts healers beyond the free tiles at a third", () => {
    expect(ForceSizing.healing(5, 3, 300)).toBe(1100);
  });
  it("plans more waves for a wall one wave cannot break, and none when repair wins", () => {
    const long = ForceSizing.size({ ...base, hits: 10_000_000, arsenal: Arsenal.of(5600, 0), damage: 0, healerDamage: 0 });
    expect(long.waves).toBe(Math.ceil(Math.ceil(10_000_000 / 3750) / 600));
    const stuck = ForceSizing.size({ ...base, repair: 4000, arsenal: Arsenal.of(5600, 0), damage: 0, healerDamage: 0 });
    expect(stuck.ok).toBe(false);
    expect(stuck.reasons.join(" ")).toMatch(/repairs/);
  });
});

// A walled box in the middle of an open room: walls on the square from
// 20,20 to 30,30, one tower inside near the west wall.
function box(hits: (x: number, y: number) => number): SiegeMap {
  const barriers: SiegeMap["barriers"] = [];
  for (let i = 20; i <= 30; i++) {
    for (const [x, y] of [[i, 20], [i, 30], [20, i], [30, i]]) {
      if (!barriers.some((b) => b.x === x && b.y === y)) barriers.push({ x, y, hits: hits(x, y) });
    }
  }
  return { walkable: () => true, barriers, solid: [{ x: 22, y: 25 }], towers: [{ x: 22, y: 25 }], vital: [{ x: 22, y: 25, type: "tower", hits: 3000 }], spawns: 1 };
}

describe("siege entry scoring", () => {
  it("knows tower damage and repair by range", () => {
    expect(EntryScore.towerDamage(5)).toBe(600);
    expect(EntryScore.towerDamage(10)).toBe(450);
    expect(EntryScore.towerDamage(30)).toBe(150);
    expect(EntryScore.towerRepair(3)).toBe(800);
    expect(EntryScore.towerRepair(20)).toBe(200);
  });
  it("finds only what can be reached from the edge", () => {
    const map = box(() => 1_000_000);
    const { steps } = EntryScore.outside(map);
    expect(steps.has(25 * 50 + 25)).toBe(false); // inside the box
    expect(steps.has(19 * 50 + 25)).toBe(true);
    const entries = EntryScore.entries(map, Arsenal.of(5600, 0));
    expect(entries.length).toBe(40);
    expect(entries.every((e) => !e.open)).toBe(true); // the tower is behind the wall
  });
  it("prefers the wall far from the tower when strengths are equal", () => {
    const { best, alternative } = EntryScore.choose(EntryScore.entries(box(() => 1_000_000), Arsenal.of(5600, 0)));
    expect(best!.x).toBe(30); // the east wall, 8 tiles from the tower
    expect(best!.sizing.ok).toBe(true);
    expect(alternative).toBeDefined();
    expect(Math.max(Math.abs(alternative!.x - best!.x), Math.abs(alternative!.y - best!.y))).toBeGreaterThanOrEqual(8);
  });
  it("takes a much weaker wall even nearer the tower", () => {
    const { best } = EntryScore.choose(EntryScore.entries(box((x, y) => (x === 25 && y === 20 ? 10_000 : 3_000_000)), Arsenal.of(5600, 0)));
    expect([best!.x, best!.y]).toEqual([25, 20]);
  });
  it("reports an unwalled tower as an open way in", () => {
    const map = box(() => 1_000_000);
    map.barriers = map.barriers.filter((b) => !(b.x === 20 && b.y === 25));
    const entries = EntryScore.entries(map, Arsenal.of(5600, 0));
    expect(entries.some((e) => e.open && e.x === 22 && e.y === 25)).toBe(true);
  });
  it("counts stronger towers where a power creep can work", () => {
    const map = box(() => 1_000_000);
    const plain = EntryScore.damageAt(map, { x: 31, y: 25 });
    map.towerFactor = 1.5;
    expect(EntryScore.damageAt(map, { x: 31, y: 25 })).toBe(plain * 1.5);
  });
});

describe("siege: shooting a wall from out of reach", () => {
  // A ring of ramparts from 26,26 to 38,34 with a spawn in the middle.
  const ring = (hits: number): SiegeMap => {
    const barriers: SiegeMap["barriers"] = [];
    for (let x = 26; x <= 38; x++) for (let y = 26; y <= 34; y++) if (x === 26 || x === 38 || y === 26 || y === 34) barriers.push({ x, y, hits });
    return { walkable: () => true, barriers, solid: [], towers: [], vital: [{ x: 32, y: 30, type: "spawn", hits: 5000 }], spawns: 1 } as SiegeMap;
  };
  const range = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const k = (x: number, y: number): number => x * 50 + y;

  it("safe ground stops two tiles short of every rampart, and the inside is not reached", () => {
    const safe = EntryScore.safeGround(ring(60_000));
    expect(safe.has(k(24, 30))).toBe(true);
    expect(safe.has(k(25, 30))).toBe(false); // next to the ring
    expect(safe.has(k(32, 29))).toBe(false); // inside, behind it
  });

  it("opens a gap wide enough to walk through out of reach, tile beside tile, before it turns to the spawn", () => {
    let map = ring(60_000);
    const near = { x: 1, y: 30 };
    const targets: Array<{ x: number; y: number; open: boolean }> = [];
    let at = near;
    for (let n = 0; n < 8; n++) {
      const next = EntryScore.shootNext(map, at, 3)!;
      expect(next, `step ${n}`).toBeDefined();
      // Every tile to shoot from is out of the ramparts' reach and in range.
      expect(next.stand.length).toBe(3);
      for (const t of next.stand) {
        expect(range(t, next.target)).toBeLessThanOrEqual(3);
        for (const b of map.barriers) expect(range(b, t), `${t.x},${t.y} against ${b.x},${b.y}`).toBeGreaterThanOrEqual(2);
      }
      for (const t of next.support) for (const b of map.barriers) expect(range(b, t)).toBeGreaterThanOrEqual(2);
      targets.push({ ...next.target, open: next.open });
      if (next.open) break;
      map = { ...map, barriers: map.barriers.filter((b) => b.x !== next.target.x || b.y !== next.target.y) };
      at = next.target;
    }
    const walls = targets.filter((t) => !t.open);
    expect(targets[targets.length - 1]).toMatchObject({ x: 32, y: 30, open: true });
    expect(walls.length).toBeGreaterThanOrEqual(3);
    // One gap, not holes here and there.
    for (let i = 1; i < walls.length; i++) expect(Math.min(...walls.slice(0, i).map((w) => range(w, walls[i])))).toBe(1);
    // Through it, safe ground now reaches the inside.
    expect(EntryScore.safeGround(map).has(k(30, 30))).toBe(true);
  });

  it("adds it all up beforehand", () => {
    const all = EntryScore.shootTotal(ring(60_000), { x: 1, y: 30 }, 3)!;
    expect(all.walls).toBeGreaterThanOrEqual(3);
    expect(all.hits).toBe(all.walls * 60_000 + 5000);
    expect(all.damage).toBe(0);
  });

  it("finds nothing where no ground is out of reach", () => {
    const map = ring(60_000);
    // Walls all over the room except a strip at the edge.
    for (let x = 2; x <= 47; x += 2) for (let y = 2; y <= 47; y += 2) map.barriers.push({ x, y, hits: 1000 });
    expect(EntryScore.shootTotal({ ...map, vital: [{ x: 32, y: 30, type: "spawn", hits: 5000 }] }, { x: 1, y: 30 }, 3)).toBeUndefined();
  });
});

describe("siege target list", () => {
  beforeEach(() => {
    mockGame({ memory: { players: { Friend: { acts: [], ally: true, league: true }, Other: { acts: [] } }, intel: { W5N5: { at: 1, sources: [], lairs: 0, core: false, others: [], owner: "Friend" }, W6N6: { at: 1, sources: [], lairs: 0, core: false, others: [], owner: "Other" } } } }).setRooms([{ name: "W1N1", my: true }]);
  });
  it("is empty until the owner names a room", () => {
    expect(SiegeTargets.all()).toEqual({});
    expect(Memory.siege).toBeUndefined();
  });
  it("refuses our own rooms, league members' rooms and bad names", () => {
    expect(SiegeTargets.add("W1N1")).toMatch(/Refused.*own room/);
    expect(SiegeTargets.add("W5N5")).toMatch(/Refused.*ally/);
    expect(SiegeTargets.add("nowhere")).toMatch(/Refused/);
    expect(Memory.siege).toBeUndefined();
  });
  it("accepts another room with a goal, and removes it again", () => {
    expect(SiegeTargets.add("W6N6", "claim")).toMatch(/on the siege list/);
    expect(SiegeTargets.all().W6N6.goal).toBe("claim");
    expect(SiegeTargets.describe()).toMatch(/W6N6: claim/);
    expect(SiegeTargets.remove("W6N6")).toMatch(/off the siege list/);
    expect(Memory.siege).toBeUndefined();
  });
  it("puts a listed room on hold when its owner becomes an ally", () => {
    SiegeTargets.add("W6N6");
    Memory.players!.Other.league = true;
    expect(SiegeTargets.refusal("W6N6")).toMatch(/ally/);
    expect(SiegeTargets.describe()).toMatch(/ON HOLD/);
  });
  it("takes the ally goal only with a real ally's name", () => {
    expect(SiegeTargets.add("W6N6", "ally", "Stranger")).toMatch(/Refused/);
    expect(SiegeTargets.add("W6N6", "ally", "Friend")).toMatch(/on the siege list/);
    expect(SiegeTargets.all().W6N6.ally).toBe("Friend");
  });
});

// A hand-made room for the scan and the report: the box above, as game
// objects.
import { SiegeReport } from "../../src/siege/SiegeReport";
import { SiegeScan } from "../../src/siege/SiegeScan";

function fakeRoom(name: string, my: boolean, owner: string): Room {
  const g = globalThis as unknown as Record<string, unknown>;
  Object.assign(g, { TERRAIN_MASK_WALL: 1, FIND_STRUCTURES: 107, FIND_SOURCES: 105, FIND_MINERALS: 116, FIND_POWER_CREEPS: 121, FIND_HOSTILE_CREEPS: 103, CARRY: "carry", RESOURCE_ENERGY: "energy", STRUCTURE_RAMPART: "rampart", STRUCTURE_WALL: "constructedWall", STRUCTURE_ROAD: "road", STRUCTURE_CONTAINER: "container", STRUCTURE_TOWER: "tower", STRUCTURE_SPAWN: "spawn", STRUCTURE_STORAGE: "storage", STRUCTURE_TERMINAL: "terminal" });
  const structures: unknown[] = box(() => 2_000_000).barriers.map((b) => ({ structureType: "rampart", pos: { x: b.x, y: b.y }, hits: b.hits, isPublic: false, my }));
  structures.push({ structureType: "tower", pos: { x: 22, y: 25 }, hits: 3000, store: { getUsedCapacity: () => 700 } });
  structures.push({ structureType: "spawn", pos: { x: 25, y: 25 }, hits: 5000 });
  structures.push({ structureType: "road", pos: { x: 10, y: 10 }, hits: 5000 });
  return {
    name,
    energyCapacityAvailable: 800,
    controller: { my, level: 4, pos: { x: 27, y: 27 }, owner: { username: owner }, safeModeAvailable: 1, isPowerEnabled: false },
    getTerrain: () => ({ get: (x: number, y: number) => (x === 0 && y === 0 ? 1 : 0) }),
    find: (type: number) => (type === 107 ? structures : []),
  } as unknown as Room;
}

describe("siege report", () => {
  beforeEach(() => {
    mockGame({ memory: { players: { Friend: { acts: [], league: true } } } });
    (Game as unknown as { map: unknown }).map = { getRoomLinearDistance: () => 2 };
  });
  it("scans a room into plain facts", () => {
    const facts = SiegeScan.scan(fakeRoom("W6N6", false, "Other"));
    expect(facts.map.barriers.length).toBe(40);
    expect(facts.map.towers).toEqual([{ x: 22, y: 25 }]);
    expect(facts.map.spawns).toBe(1);
    expect(facts.towerEnergy).toBe(700);
    expect(facts.weakest).toBe(2_000_000);
    expect(facts.map.walkable(0, 0)).toBe(false);
  });
  it("reads a tower's power and a held wall from what is seen", () => {
    Object.assign(globalThis, { PWR_OPERATE_TOWER: 3, PWR_FORTIFY: 17 });
    const room = fakeRoom("W6N6", false, "Other");
    const all = room.find(107 as FindConstant) as unknown as Array<{ structureType: string; effects?: unknown[] }>;
    all.find((x) => x.structureType === "tower")!.effects = [{ effect: 3, level: 3, ticksRemaining: 50 }];
    all.find((x) => x.structureType === "rampart")!.effects = [{ effect: 17, level: 1, ticksRemaining: 3 }];
    const facts = SiegeScan.scan(room);
    expect(facts.map.towerFactor).toBeCloseTo(1.3);
    expect(facts.fortified).toHaveLength(1);
  });
  it("makes a defender's power creep a target, but never a league member's", () => {
    Object.assign(globalThis, { FIND_HOSTILE_CREEPS: 103, FIND_HOSTILE_POWER_CREEPS: 9121 });
    const room = fakeRoom("W6N6", false, "Other");
    const power = (name: string) => ({ id: name, owner: { username: name }, pos: { x: 20, y: 20 }, hits: 3000, hitsMax: 3000 });
    const find = room.find.bind(room);
    (room as unknown as { find: (t: number) => unknown[] }).find = (t: number) => (t === 9121 ? [power("Other"), power("Friend")] : (find(t as FindConstant) as unknown[]));
    const battle = SiegeAdapter.battle(room, [], [], SiegeScan.scan(room).map);
    expect(battle.units.map((u) => u.id)).toEqual(["Other"]);
    expect(battle.units[0].hits).toBe(3000);
  });
  it("says what a foreign room would take, and that only the owner can list it", () => {
    const room = fakeRoom("W6N6", false, "Other");
    (Game.rooms as Record<string, unknown>) = { W6N6: room, W1N1: { name: "W1N1", controller: { my: true }, energyCapacityAvailable: 800 } };
    const text = SiegeReport.forRoom("W6N6");
    expect(text).toMatch(/owner Other, level 4/);
    expect(text).toMatch(/Not on the siege list/);
    expect(text).toMatch(/our bodies today \(800 energy\)/);
    expect(text).toMatch(/Controller is walled in/);
    expect(text).toMatch(/a level 7 room, no boosts:\n\s+Best way in: wall at 30,/);
  });
  it("marks a league member's room as not allowed", () => {
    (Game.rooms as Record<string, unknown>) = { W5N5: fakeRoom("W5N5", false, "Friend") };
    expect(SiegeReport.forRoom("W5N5")).toMatch(/NOT ALLOWED/);
  });
  it("reads our own room as an attacker would", () => {
    Object.assign(globalThis, { CREEP_SPAWN_TIME: 3, CREEP_LIFE_TIME: 1500 });
    (Game.rooms as Record<string, unknown>) = { W1N1: fakeRoom("W1N1", true, "me") };
    const text = SiegeReport.forRoom("W1N1");
    expect(text).toMatch(/\(ours\), seen as an attacker would see it/);
    expect(text).toMatch(/first place to strengthen/);
    expect(text).not.toMatch(/our bodies today/);
  });
  it("says so when the room cannot be seen", () => {
    expect(SiegeReport.forRoom("W9N9")).toMatch(/cannot be seen/);
  });
});

// Seen in self-play: the rampart at 8,3 fell, the next wall stood at
// 15,20, and the squad walked there through the one-tile gap with two
// towers at short range doing 900 to 1,140 a tick. Eight of nine died.
describe("siege: walking on after a wall has fallen", () => {
  const map = (towers: Array<{ x: number; y: number }>): SiegeMap => ({ walkable: () => true, barriers: [], solid: [], towers, vital: [], spawns: 1 });
  const creep = (x: number, y: number, ...parts: string[]): { pos: { x: number; y: number }; body: Array<{ type: string }> } => ({ pos: { x, y }, body: parts.map((type) => ({ type })) });
  const full = (part: string): string[] => [...Array<string>(25).fill(part), ...Array<string>(25).fill("move")];
  const squad = [creep(7, 2, ...full("work")), creep(8, 2, ...full("work")), creep(9, 2, ...full("work")), creep(10, 2, ...full("ranged_attack")), ...[6, 7, 8, 9, 10].map((x) => creep(x, 1, ...full("heal")))];
  const entry = (x: number, y: number): Parameters<typeof SiegeProcess.walkOn>[2] => ({ x, y, front: { x, y: y - 1 } }) as Parameters<typeof SiegeProcess.walkOn>[2];

  it("goes home when the walk in file is under more fire than two healers beside and three at range mend", () => {
    // Two towers near the way: 600 each at five tiles or less.
    const why = SiegeProcess.walkOn(map([{ x: 14, y: 12 }, { x: 16, y: 14 }]), squad, entry(15, 20), 300);
    expect(why).toMatch(/15,20 is 17 tiles further in/);
    expect(why).toMatch(/in file the 5 healers mend 900/);
    expect(why).toMatch(/of its 5000 hits/);
  });
  it("judges a gathered squad as a block: three healers beside the creep that is hit, so the same walk can be made", () => {
    // One tower at short range and one further off: 1,110 a tick.
    const two = [{ x: 14, y: 12 }, { x: 22, y: 20 }];
    expect(SiegeProcess.walkOn(map(two), squad, entry(15, 20), 300)).toMatch(/in file the 5 healers mend 900/);
    expect(SiegeProcess.walkOn(map(two), squad, entry(15, 20), 300, true)).toBeUndefined();
    // Three at short range, 1,800 a tick: not even as a block.
    const three = [{ x: 14, y: 12 }, { x: 16, y: 14 }, { x: 15, y: 16 }];
    expect(SiegeProcess.walkOn(map(three), squad, entry(15, 20), 300, true)).toMatch(/even gathered inside the gap and walking as a block, under up to 1800 damage a tick; as a block the 5 healers mend 1100/);
  });
  it("widens a gap it cannot pass in file: the wall beside it, or the gap itself where it was built back", () => {
    type E = Parameters<typeof SiegeProcess.widen>[1][number];
    const wall = (x: number, y: number, hits: number): E => ({ x, y, hits, front: { x, y: y - 1 } }) as E;
    const walls = (list: E[]): SiegeMap => ({ ...map([]), barriers: list.map((e) => ({ x: e.x, y: e.y, hits: e.hits })) });
    const gaps = { tiles: [{ x: 8, y: 3 }] };
    // One tile open: the cheaper of the two walls beside it; a wall further along is not touched.
    const row = [wall(6, 3, 100_000), wall(7, 3, 300_000), wall(9, 3, 250_000)];
    expect(SiegeProcess.widen({ gaps, fallen: 1 }, row, walls(row))).toMatchObject({ x: 9, y: 3 });
    // The second tile fell, the first was built back meanwhile: break that again, it is the cheapest.
    const back = [wall(7, 3, 300_000), wall(8, 3, 40_000)];
    const two = { tiles: [{ x: 8, y: 3 }, { x: 9, y: 3 }] };
    expect(SiegeProcess.widen({ gaps: two, fallen: 2 }, back, walls(back))).toMatchObject({ x: 8, y: 3 });
    // Both open: through, side by side.
    expect(SiegeProcess.widen({ gaps: two, fallen: 3 }, [wall(7, 3, 300_000)], walls([wall(7, 3, 300_000)]))).toBe("open");
    // The defender keeps building back: after six walls in one fight it is given up.
    expect(SiegeProcess.widen({ gaps: two, fallen: 6 }, back, walls(back))).toBeUndefined();
    // Nothing beside the gap to break.
    expect(SiegeProcess.widen({ gaps, fallen: 1 }, [wall(20, 20, 1000)], walls([wall(20, 20, 1000)]))).toBeUndefined();
  });
  it("holds everybody at the wall while the gap is widened: a move after a creep far inside is dropped, moves to the posts are kept", () => {
    const plan = { ways: [{ wall: 9 * 50 + 3, stand: [{ x: 8, y: 2 }, { x: 9, y: 2 }, { x: 10, y: 2 }], support: [{ x: 9, y: 1 }, { x: 8, y: 1 }] }], retreat: { x: 7, y: 0 } };
    const orders: { units: { [id: string]: { move?: { x: number; y: number }; ranged?: string; heal?: string } } } = { units: { fighter: { move: { x: 13, y: 8 }, ranged: "foe" }, wrecker: { move: { x: 9, y: 2 } }, beside: { move: { x: 11, y: 1 } }, healer: { heal: "wrecker" } } };
    SiegeProcess.holdAtWall(orders, plan);
    expect(orders.units.fighter).toEqual({ ranged: "foe" });
    expect(orders.units.wrecker.move).toEqual({ x: 9, y: 2 });
    expect(orders.units.beside.move).toEqual({ x: 11, y: 1 });
  });
  it("counts boosts: the walk bare bodies cannot make under two towers, tier 1 bodies can", () => {
    const towers = [{ x: 14, y: 12 }, { x: 16, y: 14 }]; // 1,200 a tick on the way
    const judge = (tier: 0 | 1): string | undefined => {
      const arsenal = Arsenal.of(12_900, tier);
      const soak = (raw: number): number => Math.max(Arsenal.taken(raw, arsenal.wrecker, tier), Arsenal.taken(raw, arsenal.healer, tier));
      return SiegeProcess.walkOn(map(towers), squad, entry(15, 20), Arsenal.healing(arsenal.healer, tier), false, soak);
    };
    expect(judge(0)).toMatch(/single file under up to 1200 damage a tick/);
    expect(judge(1)).toBeUndefined();
    // Defenders seen shooting are counted on the walk.
    expect(SiegeProcess.walkOn({ ...map([{ x: 14, y: 12 }]), shots: 600 }, squad, entry(15, 20), 300)).toMatch(/under up to 1200 damage a tick/);
  });
  it("walks on where the towers are far, or empty and gone from the map", () => {
    expect(SiegeProcess.walkOn(map([{ x: 45, y: 45 }]), squad, entry(15, 20), 300)).toBeUndefined();
    expect(SiegeProcess.walkOn(map([]), squad, entry(15, 20), 300)).toBeUndefined();
  });
  // Twelve practice sieges: the gate was thick, so a wall behind the
  // base was chosen, thirty tiles from the border past both towers.
  it("judges the walk from each border to a wall, and passes only the border it can be walked from", () => {
    const arsenal = Arsenal.of(12900, 0);
    const behind = { x: 25, y: 41, stand: [{ x: 25, y: 42 }], front: { x: 25, y: 42 } } as unknown as Parameters<typeof SiegeProcess.approach>[3];
    const walks = SiegeProcess.approach(map([{ x: 24, y: 25 }, { x: 26, y: 25 }, { x: 25, y: 24 }]), arsenal, 3, behind);
    expect(walks[1]).toMatch(/the walk to the wall at 25,41 is 42 tiles under tower fire of up to \d+ a tick, \d+ summed over the way; a squad has not yet held together through more than 11000/);
    expect(walks[5]).toBeUndefined();
    expect(EntryScore.walkIn(map([]), behind.stand, { x: 25, y: 1 })).toHaveLength(42);
    // No towers, no objection from anywhere.
    expect(Object.values(SiegeProcess.approach(map([]), arsenal, 3, behind)).every((w) => w === undefined)).toBe(true);
  });
  // A practice room's north entrance is a pocket closed by ramparts.
  // The planner chose a wall in the far corner; the squad came in from
  // the north and stood in the pocket for 700 ticks.
  it("knows which borders a wall can be walked to from at all", () => {
    const arsenal = Arsenal.of(12900, 0);
    const line = Array.from({ length: 50 }, (_, x) => ({ x, y: 5, hits: 300_000 }));
    const pocket: SiegeMap = { ...map([]), barriers: line };
    const far = { x: 25, y: 41, stand: [{ x: 25, y: 42 }], front: { x: 25, y: 42 } } as unknown as Parameters<typeof SiegeProcess.approach>[3];
    const near = { x: 25, y: 5, stand: [{ x: 25, y: 4 }], front: { x: 25, y: 4 } } as unknown as Parameters<typeof SiegeProcess.approach>[3];
    expect(Object.keys(SiegeProcess.approach(pocket, arsenal, 3, far)).map(Number).sort()).toEqual([3, 5, 7]);
    expect(1 in SiegeProcess.approach(pocket, arsenal, 3, near)).toBe(true);
    expect(EntryScore.walkIn(pocket, far.stand, { x: 25, y: 2 })).toEqual([]);
  });
  it("does not judge a wall a few tiles away: that is the same stand, not a walk", () => {
    expect(SiegeProcess.walkOn(map([{ x: 9, y: 6 }, { x: 10, y: 7 }]), squad, entry(9, 5), 300)).toBeUndefined();
  });
});
