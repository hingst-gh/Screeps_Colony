import { describe, expect, it } from "vitest";
import { Raid } from "../../src/siege/Raid";

const creep = (parts: string[], x = 10, y = 10): Creep =>
  ({ body: parts.map((type) => ({ type, hits: 100 })), pos: { x, y, getRangeTo: (o: { pos: { x: number; y: number } }) => Math.max(Math.abs(o.pos.x - x), Math.abs(o.pos.y - y)) } }) as unknown as Creep;

describe("Raid: rooms, targets and when to move on", () => {
  it("skips crossroads lanes and the middle of a sector", () => {
    expect(Raid.barren("W20S27")).toBe(true);
    expect(Raid.barren("W25S25")).toBe(true);
    expect(Raid.barren("W23S26")).toBe(false);
  });

  it("lists the rooms within two of the target, without the target, owned rooms or our own", () => {
    const exits = (room: string): Record<string, string> => ({ W22S27: { "1": "W22S26", "7": "W23S27" }, W23S27: { "3": "W22S27", "7": "W24S27", "1": "W23S26" }, W22S26: { "5": "W22S27" } })[room] ?? {};
    const rooms = Raid.candidates("W22S27", exits, (r) => r === "W24S27");
    expect(rooms.sort()).toEqual(["W22S26", "W23S26", "W23S27"]);
  });

  it("hits what can hurt first, then the reserver, the miner, the hauler", () => {
    const me = creep(["ranged_attack", "move"]);
    const hauler = creep(["carry", "move"], 11, 10);
    const miner = creep(["work", "move"], 13, 10);
    const reserver = creep(["claim", "move"], 15, 10);
    const guard = creep(["attack", "move"], 17, 10);
    expect(Raid.pick(me, [hauler, miner, reserver, guard])).toBe(guard);
    expect(Raid.pick(me, [hauler, miner, reserver])).toBe(reserver);
    expect(Raid.pick(me, [hauler, miner])).toBe(miner);
  });

  it("goes next to the room looked at longest ago, and nowhere when all were seen lately", () => {
    expect(Raid.next(["A", "B"], { A: 100 }, {}, 200)).toBe("B");
    expect(Raid.next(["A", "B"], { A: 100, B: 150 }, {}, 500)).toBe("A");
    expect(Raid.next(["A", "B"], { A: 100, B: 150 }, {}, 200)).toBeUndefined();
    expect(Raid.next(["A", "B"], {}, { A: 900 }, 200)).toBe("B");
  });
});

describe("Raid.away", () => {
  it("steps away from a striker, never into a wall or onto the edge", () => {
    expect([6, 7, 8]).toContain(Raid.away({ x: 10, y: 10 }, [{ x: 12, y: 10 }], () => false)); // to the left
    expect([6, 8]).toContain(Raid.away({ x: 10, y: 10 }, [{ x: 12, y: 10 }], (x, y) => x === 9 && y === 10));
    expect(Raid.away({ x: 1, y: 10 }, [{ x: 3, y: 10 }], () => false)).toBeUndefined();
  });
});
