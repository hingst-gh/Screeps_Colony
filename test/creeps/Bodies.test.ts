import { describe, expect, it } from "vitest";
import { Bodies } from "../../src/creeps/Bodies";
import { Roles } from "../../src/creeps/Roles";

const count = (body: string[], part: string): number => body.filter((p) => p === part).length;

describe("Bodies", () => {
  it("returns nothing when even the smallest body is unaffordable", () => {
    expect(Bodies.build("worker", 199)).toEqual([]);
    expect(Bodies.build("miner", 249)).toEqual([]);
    expect(Bodies.build("hauler", 149)).toEqual([]);
    expect(Bodies.build("upgrader", 299)).toEqual([]);
  });

  it("never costs more than the energy given", () => {
    for (const kind of ["worker", "miner", "hauler", "upgrader"] as const) {
      for (const energy of [150, 200, 250, 300, 350, 400, 550, 650, 800, 1300, 2300, 5600]) {
        expect(Bodies.cost(Bodies.build(kind, energy)), `${kind} at ${energy}`).toBeLessThanOrEqual(energy);
      }
    }
  });

  it("builds workers in WORK, CARRY, MOVE sets and spends the remainder on carrying", () => {
    expect(Bodies.build("worker", 200)).toEqual(["work", "carry", "move"]);
    expect(Bodies.build("worker", 300)).toEqual(["work", "carry", "carry", "move", "move"]);
    expect(Bodies.build("worker", 550)).toEqual(["work", "work", "carry", "carry", "carry", "move", "move", "move"]);
    expect(count(Bodies.build("worker", 5000), "work")).toBe(5);
  });

  it("gives a miner up to 6 WORK and no CARRY", () => {
    expect(Bodies.build("miner", 250)).toEqual(["work", "work", "move"]);
    expect(count(Bodies.build("miner", 550), "work")).toBe(5);
    expect(count(Bodies.build("miner", 550), "move")).toBe(1);
    expect(count(Bodies.build("miner", 650), "work")).toBe(6);
    expect(count(Bodies.build("miner", 650), "move")).toBe(1);
    expect(count(Bodies.build("miner", 750), "move")).toBe(3);
    expect(count(Bodies.build("miner", 3000), "work")).toBe(6);
    expect(Bodies.build("miner", 3000)).not.toContain("carry");
  });

  it("gives a hauler two CARRY per MOVE, up to 800 capacity, and up to 1,600 from the spawn capacity of level 6", () => {
    expect(Bodies.build("hauler", 300)).toEqual(["carry", "carry", "carry", "carry", "move", "move"]);
    expect(count(Bodies.build("hauler", 1800), "carry")).toBe(16);
    // The small second hauler of a room with links: 4 sets whatever the spawn holds.
    expect(Bodies.build("smallHauler", 2300).length).toBe(12);
    expect(count(Bodies.build("smallHauler", 2300), "carry")).toBe(8);
    expect(count(Bodies.build("hauler", 2300), "carry")).toBe(30);
    expect(count(Bodies.build("hauler", 5000), "carry")).toBe(32);
  });

  it("makes the road hauler as large as the room's other haulers, less its WORK and MOVE", () => {
    const carry = (body: string[]): number => body.filter((p) => p === "carry").length;
    // Level 6 capacity: the plain hauler has 30 CARRY. The road hauler
    // once fell under the line for large haulers and had 16.
    expect(carry(Bodies.build("hauler", 2300))).toBe(30);
    const road = Bodies.build("roadHauler", 2300);
    expect(carry(road)).toBe(28);
    expect(road.filter((p) => p === "work").length).toBe(1);
    expect(Bodies.cost(road)).toBeLessThanOrEqual(2300);
    // Smaller rooms are as before.
    expect(carry(Bodies.build("roadHauler", 1800))).toBe(16);
  });

  it("puts nearly all of an upgrader's cost into WORK", () => {
    expect(Bodies.build("upgrader", 550)).toEqual(["work", "work", "work", "work", "carry", "move"]);
    expect(count(Bodies.build("upgrader", 1600), "work")).toBe(15);
    expect(Bodies.build("upgrader", 1700).length).toBe(17);
  });

  it("grows the upgrader past 15 WORK once the spawn can pay, with a second CARRY and MOVE", () => {
    // Level 6 capacity: 21 WORK, 2 CARRY, 2 MOVE.
    const six = Bodies.build("upgrader", 2300);
    expect(count(six, "work")).toBe(21);
    expect(count(six, "carry")).toBe(2);
    expect(count(six, "move")).toBe(2);
    // Level 7 capacity: the most, 30 WORK, and no more parts than that.
    const seven = Bodies.build("upgrader", 5600);
    expect(count(seven, "work")).toBe(30);
    expect(seven.length).toBe(34);
    // No slower than the small one: 16 other parts per MOVE at most.
    expect((seven.length - 2) / 2).toBeLessThanOrEqual(16);
  });
});

describe("Roles.forBody", () => {
  it("reads a role from the parts", () => {
    expect(Roles.forBody(["work", "carry", "move"])).toBe("pioneer");
    expect(Roles.forBody(["work", "work", "move"])).toBe("miner");
    expect(Roles.forBody(["carry", "carry", "move"])).toBe("hauler");
    expect(Roles.forBody(["attack", "move"])).toBe("defender");
    expect(Roles.forBody(["work", "carry"])).toBe("idle");
  });
});
