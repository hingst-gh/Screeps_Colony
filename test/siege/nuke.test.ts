import { beforeEach, describe, expect, it, vi } from "vitest";
import { SiegeMap } from "../../src/siege/EntryScore";
import { NukeAdvice } from "../../src/siege/NukeAdvice";
import { NukeChoice } from "../../src/siege/NukeChoice";
import { SiegeFacts } from "../../src/siege/SiegeScan";
import { SiegeTargets } from "../../src/siege/SiegeTargets";
import { Sim } from "../helpers/sim";

// Towers in a tight cluster, each under a rampart of the given strength,
// and a spawn further off behind a ring of walls.
function facts(cover: number, towers = 6): SiegeFacts {
  const at = [{ x: 25, y: 25 }, { x: 26, y: 25 }, { x: 25, y: 26 }, { x: 26, y: 26 }, { x: 27, y: 25 }, { x: 27, y: 26 }].slice(0, towers);
  const spawn = { x: 35, y: 25 };
  const map: SiegeMap = {
    walkable: () => true,
    barriers: [...at.map((t) => ({ ...t, hits: cover })), { ...spawn, hits: Math.max(300_000, cover >= 10_000_000 ? cover : 0) }],
    solid: [...at, spawn],
    towers: at,
    vital: [...at.map((t) => ({ ...t, type: "tower", hits: 3000 })), { ...spawn, type: "spawn", hits: 5000 }],
    spawns: 1,
  };
  return { room: "W1N1", owner: "Other", level: 8, map, towerEnergy: towers * 1000, stored: 50_000, sources: 2, safeMode: 0, safeModes: 0, safeModeCooldown: 0, controllerOpen: false, powerOn: false, powerCreeps: 0, defenders: [], builders: 0, strongest: cover, weakest: 300_000 };
}

describe("NukeChoice", () => {
  it("destroys what stands under less than 5 million, and under less than 10 million on its own tile", () => {
    const map = facts(6_000_000).map;
    const h = NukeChoice.hit(map, { x: 25, y: 25 });
    expect(h.towers).toBe(1); // only the tower on the tile aimed at
    expect(h.after.towers).toHaveLength(5);
    expect(NukeChoice.hit(facts(3_000_000).map, { x: 26, y: 25 }).towers).toBe(6);
    expect(NukeChoice.hit(facts(12_000_000).map, { x: 25, y: 25 }).towers).toBe(0);
  });

  it("leaves a rampart with what the nuke did not take", () => {
    const h = NukeChoice.hit(facts(6_000_000).map, { x: 25, y: 25 });
    expect(h.after.barriers.find((b) => b.x === 26 && b.y === 25)?.hits).toBe(1_000_000);
    expect(h.after.barriers.find((b) => b.x === 25 && b.y === 25)).toBeUndefined();
  });

  it("aims where most towers go", () => {
    const best = NukeChoice.best(facts(3_000_000).map)!;
    expect(best.towers).toBe(6);
    expect(best.spawns).toBe(0);
  });
});

describe("NukeAdvice.weigh", () => {
  beforeEach(() => void new Sim("W9N9"));
  it("says a nuke is the only way when six towers stop every squad", () => {
    const w = NukeAdvice.weigh(facts(3_000_000), 5600, 1000, 2);
    expect(w.worth, w.lines.join("\n")).toBe(true);
    expect(w.lines.join("\n")).toMatch(/yours to decide/);
  });

  it("says no when nothing vital would go", () => {
    const w = NukeAdvice.weigh(facts(12_000_000), 5600, 1000, 2);
    expect(w.worth).toBe(false);
    expect(w.lines[0]).toMatch(/nothing vital/);
  });

  it("says creeps are cheaper where they can do it", () => {
    const w = NukeAdvice.weigh(facts(3_000_000, 1), 12900, 1000, 3);
    expect(w.worth, w.lines.join("\n")).toBe(false);
    expect(w.lines.join("\n")).toMatch(/Not worth it/);
  });
});

describe("the owner's nuke command", () => {
  const TARGET = "W22S27";
  let sim: Sim;
  let launch: ReturnType<typeof vi.fn>;
  let status: string;
  beforeEach(() => {
    sim = new Sim("W24S27");
    const g = globalThis as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries({ STRUCTURE_WALL: "constructedWall", STRUCTURE_TERMINAL: "terminal", STRUCTURE_NUKER: "nuker", FIND_POWER_CREEPS: 121, FIND_MY_STRUCTURES: 9108, FIND_MINERALS: 116, RESOURCE_GHODIUM: "G" })) g[k] ??= v;
    sim.controller.level = 8;
    sim.addStructure("spawn", 25, 25, 300);
    sim.addRoom("W23S27");
    sim.addRoom(TARGET, { owner: "Foe" });
    sim.addStructure("spawn", 30, 30, 300, TARGET);
    sim.addStructure("tower", 31, 30, 1000, TARGET);
    sim.addCreep("eye", ["move"], 5, 5, "me", TARGET); // the room must be seen
    launch = vi.fn(() => 0);
    const nuker = { structureType: "nuker", pos: { roomName: "W24S27" }, cooldown: 0, store: { getUsedCapacity: () => 300_000 }, launchNuke: launch };
    const home = sim.roomOf("W24S27") as { find: (type: number) => unknown[] };
    const find = home.find.bind(home);
    home.find = (type: number) => (type === 9108 ? [nuker] : find(type));
    status = "normal";
    (Game.map as unknown as Record<string, unknown>).getRoomStatus = () => ({ status });
  });

  it("refuses a room that is not on the siege list", () => {
    expect(NukeAdvice.command(TARGET, "launch")).toMatch(/not on the siege list/);
    expect(launch).not.toHaveBeenCalled();
  });

  it("only describes the launch until the word is given", () => {
    SiegeTargets.add(TARGET);
    const text = NukeAdvice.command(TARGET);
    expect(text).toMatch(/Would launch/);
    expect(text).toMatch(/cannot be taken back/);
    expect(launch).not.toHaveBeenCalled();
  });

  it("launches on the word, and notes when and where it lands", () => {
    SiegeTargets.add(TARGET);
    const text = NukeAdvice.command(TARGET, "launch");
    expect(text).toMatch(/^Launched/);
    expect(launch).toHaveBeenCalledTimes(1);
    expect(Memory.siege!.targets[TARGET].nuke?.at).toBe(Game.time + 50_000);
    expect(sim.notifications.join("\n")).toMatch(/Launched a nuke/);
  });

  it("refuses a room inside a respawn area", () => {
    SiegeTargets.add(TARGET);
    status = "respawn";
    expect(NukeAdvice.command(TARGET, "launch")).toMatch(/novice or respawn area/);
    expect(launch).not.toHaveBeenCalled();
  });

  it("refuses a league member's room", () => {
    SiegeTargets.add(TARGET);
    Memory.players = { ...(Memory.players ?? {}) };
    (sim.roomOf(TARGET) as { controller: { owner: { username: string } } }).controller.owner.username = "Friend";
    (Memory.players as Record<string, unknown>).Friend = { acts: [], league: true };
    expect(NukeAdvice.command(TARGET, "launch")).toMatch(/Refused/);
    expect(launch).not.toHaveBeenCalled();
  });
});
