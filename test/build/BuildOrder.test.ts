import { describe, expect, it } from "vitest";
import { BuildOrder } from "../../src/build/BuildOrder";
import { LateBuilds } from "../../src/build/LateBuilds";

const site = (id: string, structureType: string, progress: number, progressTotal: number) => ({ id, structureType, progress, progressTotal });

describe("the order sites are built in", () => {
  it("builds a tower before extensions", () => {
    const next = BuildOrder.next([site("a", "extension", 1000, 3000), site("b", "tower", 0, 5000), site("c", "road", 100, 300)]);
    expect(next?.id).toBe("b");
  });

  it("in quiet times builds extensions before ramparts, and under threat the other way round", () => {
    const sites = [
      { id: "r", structureType: "rampart", progress: 0, progressTotal: 1 },
      { id: "e", structureType: "extension", progress: 0, progressTotal: 3000 },
      { id: "c", structureType: "container", progress: 0, progressTotal: 5000 },
    ];
    expect(BuildOrder.next(sites, true)?.id).toBe("e");
    expect(BuildOrder.next(sites)?.id).toBe("r");
    expect(BuildOrder.next(sites.slice(0, 1).concat(sites.slice(2)), true)?.id).toBe("r");
  });

  it("finishes a nearly done site first, whatever its kind", () => {
    const next = BuildOrder.next([site("a", "extension", 2920, 3000), site("b", "tower", 0, 5000)]);
    expect(next?.id).toBe("a");
  });

  it("within a kind takes the one closest to done", () => {
    const next = BuildOrder.next([site("a", "extension", 0, 3000), site("b", "extension", 1500, 3000)]);
    expect(next?.id).toBe("b");
  });

  it("counts spawn, tower and extension sites as coming before upgrading, not roads or containers", () => {
    const urgent = BuildOrder.urgent([site("a", "extension", 0, 3000), site("b", "tower", 0, 5000), site("c", "road", 0, 300), site("d", "container", 0, 5000)]);
    expect(urgent.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("holds upgrading back for such sites, unless the controller is at risk or storage covers them", () => {
    const sites = [site("a", "storage", 5000, 30000), site("c", "road", 0, 300)];
    expect(BuildOrder.holding(sites, undefined, 20000)).toBe(1);
    expect(BuildOrder.holding(sites, undefined, 4000)).toBe(0);
    expect(BuildOrder.holding([site("a", "extension", 0, 3000)], 2000, 20000)).toBe(1);
    expect(BuildOrder.holding([site("a", "extension", 0, 3000)], 3000, 20000)).toBe(0);
    expect(BuildOrder.holding([site("c", "road", 0, 300)], undefined, 20000)).toBe(0);
  });
});

describe("a large late building shares the income with upgrading", () => {
  const terminal = site("t", "terminal", 1000, 100000);
  const wait = (sites: ReturnType<typeof site>[], stored: number | undefined, line: number | undefined, now: number) => BuildOrder.waitsForUpgrading(sites, stored, line, now);

  it("has builders wait for half of each window while storage is under the upgraders' line", () => {
    expect(wait([terminal], 9000, 10250, 20)).toBe(false);
    expect(wait([terminal], 9000, 10250, 120)).toBe(true);
    expect(wait([terminal, site("r", "road", 0, 300)], 9000, 10250, 320)).toBe(true);
  });

  it("does not hold anything back above the line, without storage, or for other sites", () => {
    expect(wait([terminal], 12000, 10250, 120)).toBe(false);
    expect(wait([terminal], undefined, 10250, 120)).toBe(false);
    expect(wait([terminal], 9000, undefined, 120)).toBe(false);
    expect(wait([site("r", "road", 0, 300)], 9000, 10250, 120)).toBe(false);
    expect(wait([terminal, site("e", "extension", 0, 3000)], 9000, 10250, 120)).toBe(false);
    expect(wait([terminal, site("w", "rampart", 0, 1)], 9000, 10250, 120)).toBe(false);
  });
});

describe("late buildings across our rooms", () => {
  it("gives the terminal furthest along its turn", () => {
    expect(LateBuilds.turn([{ room: "W1N1", progress: 7000 }, { room: "W2N2", progress: 82000 }, { room: "W3N3", progress: 16000 }])).toBe("W2N2");
    expect(LateBuilds.turn([{ room: "W2N2", progress: 0 }, { room: "W1N1", progress: 0 }])).toBe("W1N1");
    expect(LateBuilds.turn([])).toBeUndefined();
  });

  it("has builders wait throughout in a room whose turn it is not", () => {
    const terminal = site("t", "terminal", 1000, 100000);
    expect(BuildOrder.waitsForUpgrading([terminal], 9000, 20000, 20, 0)).toBe(true);
    expect(BuildOrder.waitsForUpgrading([terminal], 9000, 20000, 120, 0)).toBe(true);
    expect(BuildOrder.waitsForUpgrading([terminal], 25000, 20000, 120, 0)).toBe(false);
    expect(BuildOrder.waitsForUpgrading([terminal], 9000, 20000, 120, 1)).toBe(false);
  });

  it("builds labs only with something for them to work on", () => {
    expect(LateBuilds.labs(0, false, 0)).toBe(false);
    expect(LateBuilds.labs(5000, false, 0)).toBe(true);
    expect(LateBuilds.labs(0, true, 0)).toBe(true);
    expect(LateBuilds.labs(0, false, 1)).toBe(true);
  });
});
