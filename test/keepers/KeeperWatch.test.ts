import { describe, expect, it } from "vitest";
import { KeeperWatch } from "../../src/keepers/KeeperWatch";
import { OutpostPlan } from "../../src/outposts/OutpostPlan";
import { Sim } from "../helpers/sim";

const ROOM = "W23S27";
const KEEPER_BODY = [...Array(17).fill("tough"), ...Array(13).fill("move"), ...Array(10).fill(["attack", "ranged_attack"]).flat()] as string[];

// A keeper room beside ours: one source at 20,20 with its lair at 23,17.
function keeperRoom() {
  const sim = new Sim("W24S27");
  sim.addStructure("spawn", 40, 25, 300);
  sim.addRoom(ROOM);
  const source = sim.addSource(20, 20, ROOM);
  const lair = sim.addStructure("keeperLair", 23, 17, 0, ROOM);
  const far = sim.addSource(40, 40, ROOM); // no lair near it
  KeeperWatch.forget();
  (globalThis as unknown as { Memory: Memory }).Memory.intel = { [ROOM]: { at: 0, sources: [], lairs: 1, core: false, others: [] } };
  const miner = sim.addCreep("miner", ["work", "work", "carry", "move"], 21, 21, "me", ROOM);
  const room = sim.rooms.get(ROOM) as unknown as Room;
  const keeper = () => sim.addCreep(`Keeper${lair.id}`, KEEPER_BODY, 21, 19, "Source Keeper", ROOM);
  return { sim, source, lair, far, miner: miner as unknown as Creep, room, keeper };
}
class Matrix {
  cells = new Map<string, number>();
  set(x: number, y: number, cost: number): void {
    this.cells.set(`${x},${y}`, cost);
  }
  get(x: number, y: number): number {
    return this.cells.get(`${x},${y}`) ?? 0;
  }
  clone(): Matrix {
    const copy = new Matrix();
    for (const [k, v] of this.cells) copy.cells.set(k, v);
    return copy;
  }
}

describe("what is seen of the lairs", () => {
  it("ties each lair to the source within 5 tiles and finds its keeper by name", () => {
    const { room, lair, keeper } = keeperRoom();
    let seen = KeeperWatch.lairs(room);
    expect(seen.length).toBe(1);
    expect(seen[0].guards).toEqual({ x: 20, y: 20 });
    expect(seen[0].keeper).toBeUndefined();
    keeper();
    KeeperWatch.forget();
    seen = KeeperWatch.lairs(room);
    expect(seen[0].keeper?.name).toBe(`Keeper${lair.id}`);
    expect(KeeperWatch.lairOf(room, { x: 40, y: 40 })).toBeUndefined();
  });
});

describe("when a worker keeps clear", () => {
  it("works while the keeper is dead and the next is far off", () => {
    const { miner, lair } = keeperRoom();
    lair.ticksToSpawn = 200;
    expect(KeeperWatch.threats(miner, { x: 20, y: 20 })).toBeUndefined();
  });

  it("leaves before the keeper appears, and steps away from lair and source", () => {
    const { sim, miner, lair } = keeperRoom();
    lair.ticksToSpawn = 10;
    const threats = KeeperWatch.threats(miner, { x: 20, y: 20 })!;
    expect(threats).toEqual([{ x: 23, y: 17 }, { x: 20, y: 20 }]);
    // Walk it out by the steps given: it ends 5 tiles from both.
    const creep = sim.creeps.find((c) => c.name === "miner")!;
    for (let i = 0; i < 10; i++) {
      const step = KeeperWatch.stepAway(miner, threats);
      if (!step) break;
      creep.move(step);
    }
    expect(KeeperWatch.stepAway(miner, threats)).toBeUndefined();
    expect(creep.pos.getRangeTo({ x: 20, y: 20 })).toBeGreaterThanOrEqual(5);
    expect(creep.pos.getRangeTo({ x: 23, y: 17 })).toBeGreaterThanOrEqual(5);
  });

  it("stays away while a keeper lives, whatever the lair's count", () => {
    const { miner, keeper } = keeperRoom();
    keeper();
    KeeperWatch.forget();
    const threats = KeeperWatch.threats(miner, { x: 20, y: 20 })!;
    expect(threats).toContainEqual({ x: 21, y: 19 });
  });

  it("a source with no lair near it is never left", () => {
    const { miner, keeper } = keeperRoom();
    keeper();
    KeeperWatch.forget();
    expect(KeeperWatch.threats(miner, { x: 40, y: 40 })).toBeUndefined();
  });

  it("does not step onto a wall, another creep or the room's edge", () => {
    const { sim, miner } = keeperRoom();
    const creep = sim.creeps.find((c) => c.name === "miner")!;
    creep.pos.x = 1;
    creep.pos.y = 20;
    // The threat is to its right; left is the edge.
    const step = KeeperWatch.stepAway(miner, [{ x: 3, y: 20 }]);
    expect(step === 1 || step === 5).toBe(true); // straight up or down
  });
});

describe("routes of working creeps", () => {
  it("price the tiles round a lair and its source, and a live keeper's reach much more", () => {
    const { keeper } = keeperRoom();
    const quiet = new Matrix();
    KeeperWatch.costs(ROOM, quiet as unknown as CostMatrix);
    // Round the lair at 23,17 and the source at 20,20; nothing further off.
    expect(quiet.get(23, 14)).toBe(10);
    expect(quiet.get(17, 23)).toBe(10);
    expect(quiet.get(30, 30)).toBe(0);
    // The source itself is a wall and stays one.
    expect(quiet.cells.has("20,20")).toBe(false);
    keeper(); // stands at 21,19
    KeeperWatch.forget();
    const matrix = new Matrix();
    KeeperWatch.costs(ROOM, matrix as unknown as CostMatrix);
    expect(matrix.get(21, 19)).toBe(30);
    expect(matrix.get(24, 22)).toBe(30);
    expect(matrix.get(17, 23)).toBe(10);
  });

  it("price the lair and its source as dear shortly before a keeper appears", () => {
    const { lair } = keeperRoom();
    lair.ticksToSpawn = 20;
    const matrix = new Matrix();
    KeeperWatch.costs(ROOM, matrix as unknown as CostMatrix);
    expect(matrix.get(23, 17)).toBe(30);
    expect(matrix.get(18, 22)).toBe(30);
  });

  it("never make a closed tile cheaper", () => {
    keeperRoom();
    const matrix = new Matrix();
    matrix.set(22, 18, 255);
    KeeperWatch.costs(ROOM, matrix as unknown as CostMatrix);
    expect(matrix.get(22, 18)).toBe(255);
  });

  it("leave a room without lairs on record untouched and uncopied", () => {
    keeperRoom();
    const matrix = new Matrix();
    expect(KeeperWatch.costs("W24S27", matrix as unknown as CostMatrix)).toBeUndefined();
    expect(KeeperWatch.priced("W24S27", matrix as unknown as CostMatrix)).toBe(matrix);
    expect(KeeperWatch.priced("W24S27", undefined)).toBeUndefined();
    expect(matrix.cells.size).toBe(0);
    // The keeper room gets a copy with the prices in.
    const priced = KeeperWatch.priced(ROOM, matrix as unknown as CostMatrix) as unknown as Matrix;
    expect(priced).not.toBe(matrix);
    expect(priced.get(23, 17)).toBe(10);
  });
});

describe("whether a keeper room may be harvested", () => {
  const intel = { at: 100, sources: [{ id: "s", x: 1, y: 1, spots: 1, capacity: 4000 }], lairs: 3, core: false, others: [] };
  it("not without a hunter, and the reason is passed on", () => {
    expect(OutpostPlan.refusal(intel, "me", 100, false)).toContain("Source Keeper room");
    expect(OutpostPlan.refusal(intel, "me", 100, false, [], undefined, "it is a Source Keeper room, and the spawn cannot")).toContain("the spawn cannot");
  });
  it("with one it is a room like any other", () => {
    expect(OutpostPlan.refusal(intel, "me", 100, false, [], undefined, true)).toBeUndefined();
    // An Invader stronghold there still shuts it.
    expect(OutpostPlan.refusal({ ...intel, core: true, coreLvl: 3 }, "me", 100, false, [], undefined, true)).toContain("stronghold");
  });
});
