import { describe, expect, it } from "vitest";
import { BuildOrder } from "../../src/build/BuildOrder";

const site = (id: string, structureType: string, progress: number, progressTotal: number) => ({ id, structureType, progress, progressTotal });

describe("the order sites are built in", () => {
  it("builds a tower before extensions", () => {
    const next = BuildOrder.next([site("a", "extension", 1000, 3000), site("b", "tower", 0, 5000), site("c", "road", 100, 300)]);
    expect(next?.id).toBe("b");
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
