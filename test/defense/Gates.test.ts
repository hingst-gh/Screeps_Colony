import { beforeEach, describe, expect, it } from "vitest";
import { Tuning } from "../../src/config/Tuning";
import { GatePlan, GateVisitor } from "../../src/defense/GatePlan";
import { Gates } from "../../src/defense/Gates";
import { WallPlan } from "../../src/defense/WallPlan";
import { GateProcess } from "../../src/processes/colony/GateProcess";
import type { KernelApi } from "../../src/kernel/Process";
import type { ProcessRecord } from "../../src/kernel/ProcessRecord";

// A small world that keeps the two engine rules the gate depends on
// (screeps/engine, processor.js and intents/movement.js):
//   1. an order to open or shut a rampart takes effect before the same
//      tick's moves are decided;
//   2. a creep cannot step onto a rampart that is private and not its
//      owner's; a public one lets anybody on.
const ROOM = "W1N1";
const at = (x: number, y: number): number => x * 50 + y;

interface FakeRampart {
  id: string;
  structureType: string;
  my: boolean;
  isPublic: boolean;
  pos: { x: number; y: number };
  order?: boolean;
  orders: number;
  setPublic(open: boolean): number;
}
interface FakeCreep {
  id: string;
  name: string;
  owner: { username: string };
  pos: { x: number; y: number };
  body: Array<{ type: string }>;
  saying?: string;
  want?: { x: number; y: number };
}

// Every world starts at its own tick: the bot keeps one view of a room
// per tick, and must not be handed the view of an earlier test's world.
let clock = 1000;

class World {
  ramparts: FakeRampart[] = [];
  others: Array<{ id: string; structureType: string; pos: { x: number; y: number } }> = [];
  creeps: FakeCreep[] = [];
  decisions: string[] = [];
  record: ProcessRecord;
  process: GateProcess;
  failNext = false;

  constructor(line: number[], opts: { bucket?: number } = {}) {
    const g = globalThis as unknown as Record<string, unknown>;
    Object.assign(g, { FIND_STRUCTURES: 107, FIND_HOSTILE_CREEPS: 103, FIND_HOSTILE_POWER_CREEPS: undefined, STRUCTURE_RAMPART: "rampart", STRUCTURE_ROAD: "road", TERRAIN_MASK_WALL: 1 });
    for (const t of line) this.addRampart(Math.floor(t / 50), t % 50);
    const room = {
      name: ROOM,
      controller: { my: true, level: 4 },
      find: (type: number) => (type === 107 ? [...this.ramparts, ...this.others] : type === 103 ? this.creeps : []),
      getTerrain: () => ({ get: () => 0 }),
    };
    g.Game = {
      time: (clock += 10000),
      cpu: { bucket: opts.bucket ?? 10000, limit: 60, getUsed: () => 0 },
      rooms: { [ROOM]: room },
      map: { describeExits: () => ({ "1": "W1N2" }) },
      getObjectById: (id: string) => this.ramparts.find((r) => r.id === id) ?? null,
      notify: () => undefined,
    };
    g.Memory = {
      players: { Friend: { acts: [], ally: true, league: true }, Other: { acts: [] } },
      colonies: { [ROOM]: { stage: 3, stageSince: 0, spawn: {}, threat: 0, wall: { t: line, at: clock - 100, level: 4 } } },
    };
    this.record = { pid: 7, type: "gates", parent: 1, priority: "normal", label: `Gates ${ROOM}`, state: { room: ROOM }, sleepUntil: 0, lastRun: 0, crashes: 0, skipped: 0 };
    const kernel = {
      table: { get: () => this.record },
      recordDecision: (_pid: number, text: string) => this.decisions.push(text),
      decisionsFor: () => this.decisions,
      forget: () => undefined,
    } as unknown as KernelApi;
    this.process = new GateProcess(this.record, kernel);
  }

  addRampart(x: number, y: number, isPublic = false): FakeRampart {
    const rampart: FakeRampart = {
      id: `r${x}_${y}`,
      structureType: "rampart",
      my: true,
      isPublic,
      pos: { x, y },
      orders: 0,
      setPublic(open: boolean): number {
        rampart.order = open;
        rampart.orders++;
        return 0;
      },
    };
    this.ramparts.push(rampart);
    return rampart;
  }

  addCreep(owner: string, x: number, y: number, parts: string[] = ["move", "carry"]): FakeCreep {
    const creep: FakeCreep = { id: `c${this.creeps.length}`, name: `${owner}${this.creeps.length}`, owner: { username: owner }, pos: { x, y }, body: parts.map((type) => ({ type })) };
    this.creeps.push(creep);
    return creep;
  }

  get open(): string[] {
    return this.ramparts.filter((r) => r.isPublic).map((r) => `${r.pos.x},${r.pos.y}`).sort();
  }

  // One tick. `bot`: does our code run at all this tick?
  tick(bot = true): void {
    if (bot) {
      // The loop of main.ts.
      Gates.sweep();
      try {
        if (this.failNext) throw new Error("some process failed");
        if (this.record.sleepUntil <= Game.time) this.process.run();
      } catch {
        // the kernel catches a failing process
      } finally {
        Gates.settle();
      }
    }
    this.failNext = false;
    // The engine: orders first, then moves.
    for (const r of this.ramparts) {
      if (r.order !== undefined) r.isPublic = r.order;
      delete r.order;
    }
    for (const c of this.creeps) {
      if (!c.want) continue;
      const rampart = this.ramparts.find((r) => r.pos.x === c.want!.x && r.pos.y === c.want!.y);
      const taken = this.creeps.some((o) => o !== c && o.pos.x === c.want!.x && o.pos.y === c.want!.y);
      if (!taken && (!rampart || rampart.isPublic)) c.pos = { ...c.want };
      delete c.want;
    }
    (Game as unknown as { time: number }).time++;
  }
}

// A ring of ramparts around a base in the middle of an open room: the
// 11 by 11 square from 20,20 to 30,30. It shuts no road through.
const ring = (): number[] => WallPlan.cut(() => true, WallPlan.grow([{ x: 25, y: 25 }], 4))!.map((p) => at(p.x, p.y));
// A line right across the room, two tiles under the top edge: as close
// to an exit as a rampart can stand. It shuts the top off.
const bar = (): number[] => Array.from({ length: 50 }, (_, x) => at(x, 2));

describe("gate rules", () => {
  const quiet = { bucket: 10000, strangers: 0, threat: 0, war: false, siege: false, nextDoor: false };
  const visitor = (over: Partial<GateVisitor> = {}): GateVisitor => ({ id: "a", owner: "Friend", x: 25, y: 19, armed: false, asks: false, ...over });

  it("stay shut for a stranger, a threat, war, a force next door, a low bucket or the owner's switch", () => {
    expect(GatePlan.shutReason(quiet)).toBeUndefined();
    expect(GatePlan.shutReason({ ...quiet, strangers: 1 })).toContain("outside the league");
    expect(GatePlan.shutReason({ ...quiet, threat: 1 })).toContain("threat");
    expect(GatePlan.shutReason({ ...quiet, war: true })).toContain("war");
    expect(GatePlan.shutReason({ ...quiet, siege: true })).toContain("enemy force");
    expect(GatePlan.shutReason({ ...quiet, nextDoor: true })).toContain("next door");
    expect(GatePlan.shutReason({ ...quiet, bucket: Tuning.GATE_MIN_BUCKET - 1 })).toContain("bucket");
    expect(GatePlan.shutReason({ ...quiet, mode: "off" })).toContain("switched");
  });

  it("give a creep near the line the nearest gates only", () => {
    const line = ring();
    // Two tiles above the middle of the top side: the one straight ahead.
    expect(GatePlan.nearest(line, 25, 18, Tuning.GATE_NEAR)).toEqual([at(25, 20)]);
    // Beside the line: the tiles it could step on.
    expect(GatePlan.nearest(line, 25, 19, Tuning.GATE_NEAR).sort()).toEqual([at(24, 20), at(25, 20), at(26, 20)].sort());
    expect(GatePlan.nearest(line, 25, 10, Tuning.GATE_NEAR)).toEqual([]);
  });

  it("refuse an armed creep where the line shuts no road, and one parked beside the line", () => {
    const line = ring();
    const armed = GatePlan.wanted(line, [], [visitor({ armed: true })], {}, 1000);
    expect(armed.tiles.size).toBe(0);
    expect(armed.refused[0]).toContain("armed");
    const fresh = GatePlan.wanted(line, [], [visitor()], {}, 1000);
    expect(fresh.tiles.size).toBe(3);
    const parked = GatePlan.wanted(line, [], [visitor()], fresh.stays, 1000 + Tuning.GATE_HOLD_TICKS + 1);
    expect(parked.tiles.size).toBe(0);
    // Once it has been away from the line, the count starts again.
    const away = GatePlan.wanted(line, [], [visitor({ y: 5 })], parked.stays, 1100);
    const back = GatePlan.wanted(line, [], [visitor()], away.stays, 1101);
    expect(back.tiles.size).toBe(3);
  });

  it("open the way across for armed creeps too, unless the owner chose unarmed, and not for a creep that lives in the room", () => {
    const through = [at(25, 20), at(25, 30)];
    const far = visitor({ y: 5, armed: true });
    const plan = GatePlan.wanted(ring(), through, [far], {}, 1000);
    expect([...plan.tiles.keys()].sort()).toEqual([...through].sort());
    expect(GatePlan.wanted(ring(), through, [far], {}, 1000, "unarmed").tiles.size).toBe(0);
    expect(GatePlan.wanted(ring(), through, [far], plan.stays, 1001 + Tuning.GATE_THROUGH_TICKS).tiles.size).toBe(0);
  });

  it("find one way across a ring: one gate in, one gate out", () => {
    const line = ring();
    // A wall of natural rock left and right of the ring, so the ring shuts top from bottom.
    const passable = (x: number, y: number): boolean => !(y === 25 && (x <= 20 || x >= 30));
    const shut = WallPlan.shuts(passable, line.map((t) => ({ x: Math.floor(t / 50), y: t % 50 })));
    expect(shut).toContain("top-bottom");
    const gates = GatePlan.through(passable, line, line, ["top-bottom"]);
    expect(gates.length).toBe(2);
    expect(gates.some((t) => t % 50 < 25)).toBe(true);
    expect(gates.some((t) => t % 50 > 25)).toBe(true);
    // A rampart over a building is never a gate: with one tile of the
    // top half left to be a gate, the way in runs through that one.
    const noGate = line.filter((t) => t % 50 > 25 || t === at(22, 20));
    expect(GatePlan.through(passable, line, noGate, ["top-bottom"]).filter((t) => t % 50 < 25)).toEqual([at(22, 20)]);
  });
});

describe("the gate in the rampart line", () => {
  let world: World;
  beforeEach(() => {
    world = new World(ring());
  });

  it("opens for a league creep that walks up, lets it through, and shuts behind it", () => {
    const ally = world.addCreep("Friend", 25, 15);
    world.tick();
    expect(world.open).toEqual([]);
    // It walks down to the line and through, one tile a tick. Its own
    // bot would only step on a rampart it has seen open.
    for (let i = 0; i < 12 && ally.pos.y < 24; i++) {
      const next = { x: 25, y: ally.pos.y + 1 };
      const rampart = world.ramparts.find((r) => r.pos.x === next.x && r.pos.y === next.y);
      if (!rampart || rampart.isPublic) ally.want = next;
      world.tick();
    }
    expect(ally.pos.y).toBe(24); // inside the line
    for (let i = 0; i < Tuning.GATE_LINGER_TICKS + 2; i++) world.tick();
    expect(world.open).toEqual([]);
    expect(world.decisions.some((d) => d.startsWith("Opened"))).toBe(true);
  });

  it("opens only the ramparts next to the creep, never one over a building", () => {
    world.others.push({ id: "ext", structureType: "extension", pos: { x: 24, y: 20 } });
    world.addCreep("Friend", 25, 19);
    world.tick();
    expect(world.open).toEqual(["25,20", "26,20"]);
  });

  it("stays shut for a neutral player's creep and for an Invader", () => {
    world.addCreep("Other", 25, 19);
    world.addCreep("Invader", 19, 25);
    for (let i = 0; i < 5; i++) world.tick();
    expect(world.open).toEqual([]);
    expect(world.ramparts.every((r) => r.orders === 0)).toBe(true);
  });

  it("stays shut for a league creep while any stranger is in the room, wherever it stands", () => {
    world.addCreep("Friend", 25, 19);
    world.addCreep("Other", 48, 48);
    for (let i = 0; i < 5; i++) world.tick();
    expect(world.open).toEqual([]);
  });

  it("stays shut for an armed league creep, and for a member who shot at us lately", () => {
    world.addCreep("Friend", 25, 19, ["move", "attack"]);
    world.tick();
    expect(world.open).toEqual([]);
    world.creeps = [];
    world.addCreep("Friend", 25, 19);
    Memory.players!.Friend.slipAt = Game.time - 5;
    world.tick();
    expect(world.open).toEqual([]);
    Memory.players!.Friend.slipAt = Game.time - Tuning.ALLY_BREAK_TICKS - 1;
    world.tick();
    expect(world.open.length).toBe(3);
  });

  it("stays shut for a player who is no longer in the league", () => {
    world.addCreep("Friend", 25, 19);
    world.tick();
    expect(world.open.length).toBe(3);
    delete Memory.players!.Friend.league;
    world.tick();
    expect(world.open).toEqual([]);
  });

  it("stays shut at threat, at war, with the bucket low, and when switched off", () => {
    world.addCreep("Friend", 25, 19);
    const colony = Memory.colonies![ROOM];
    colony.threat = 2;
    world.tick();
    expect(world.open).toEqual([]);
    colony.threat = 0;
    colony.war = Game.time;
    world.tick();
    expect(world.open).toEqual([]);
    delete colony.war;
    Memory.intel = { W1N2: { arm: { at: Game.time, n: 2, d: 2, a: 10, r: 0, w: 0, h: 0 } } } as unknown as Memory["intel"];
    world.tick();
    expect(world.open).toEqual([]);
    delete Memory.intel;
    (Game.cpu as { bucket: number }).bucket = 500;
    world.tick();
    expect(world.open).toEqual([]);
    (Game.cpu as { bucket: number }).bucket = 10000;
    expect(Gates.set("off")).toContain("OFF");
    world.tick();
    expect(world.open).toEqual([]);
    Gates.set("on");
    world.tick();
    expect(world.open.length).toBe(3);
  });

  it("opens for a creep that asks aloud from further off", () => {
    const ally = world.addCreep("Friend", 25, 12);
    world.tick();
    expect(world.open).toEqual([]);
    ally.saying = "gate";
    world.tick();
    expect(world.open).toEqual(["25,20"]);
  });

  it("stops opening for a creep that parks beside the line", () => {
    world.addCreep("Friend", 25, 19);
    for (let i = 0; i < Tuning.GATE_HOLD_TICKS + Tuning.GATE_LINGER_TICKS + 3; i++) world.tick();
    expect(world.open).toEqual([]);
    expect(world.process.explain().join("\n")).toContain("without moving on");
  });

  it("gives one order to open and one to shut, not one a tick", () => {
    const ally = world.addCreep("Friend", 25, 19);
    for (let i = 0; i < 10; i++) world.tick();
    world.creeps = world.creeps.filter((c) => c !== ally);
    for (let i = 0; i < 10; i++) world.tick();
    expect(world.open).toEqual([]);
    const gate = world.ramparts.find((r) => r.pos.x === 25 && r.pos.y === 20)!;
    expect(gate.orders).toBe(2);
  });

  it("shuts a rampart someone opened by hand", () => {
    world.ramparts.find((r) => r.pos.x === 20 && r.pos.y === 25)!.isPublic = true;
    world.tick();
    expect(world.open).toEqual([]);
    expect(world.decisions.join("\n")).toContain("not a gate of mine");
  });

  it("shuts the gate when the process fails or is not run", () => {
    world.addCreep("Friend", 25, 19);
    world.tick();
    expect(world.open.length).toBe(3);
    world.failNext = true;
    world.tick();
    expect(world.open).toEqual([]);
    world.tick();
    expect(world.open.length).toBe(3);
    // The scheduler leaves the process out for lack of CPU.
    world.record.sleepUntil = Game.time + 100;
    world.tick();
    expect(world.open).toEqual([]);
  });
});

describe("a stranger racing for an open gate", () => {
  // The worst case: the line stands two tiles from the room's edge, an
  // ally holds the gate open, and a stranger comes in right there.
  const race = (lost: number): { world: World; stranger: FakeCreep; entered: boolean } => {
    const world = new World(bar());
    world.addCreep("Friend", 25, 1);
    world.tick();
    world.tick();
    expect(world.open).toContain("24,2");
    // It arrives on the exit tile; our code sees it at the start of the next tick.
    const stranger = world.addCreep("Other", 23, 0);
    let entered = false;
    for (let i = 0; i < 8; i++) {
      const y = stranger.pos.y;
      stranger.want = y === 0 ? { x: 23, y: 1 } : { x: 24, y: y + 1 };
      world.tick(i >= lost);
      if (stranger.pos.y >= 2) entered = true;
    }
    return { world, stranger, entered };
  };

  it("never gets on the gate: it shuts the tick the stranger is seen", () => {
    const { world, entered } = race(0);
    expect(entered).toBe(false);
    expect(world.open).toEqual([]);
  });

  it("still does not get in when the bot loses the whole tick it arrives in", () => {
    const { world, entered } = race(1);
    expect(entered).toBe(false);
    expect(world.open).toEqual([]);
  });

  it("KNOWN LIMIT: gets in when the bot does not run for two ticks in a row, with the line two tiles from the edge", () => {
    expect(race(2).entered).toBe(true);
  });

  it("is why the way across opens only while the room is clear", () => {
    const world = new World(bar());
    const ally = world.addCreep("Friend", 10, 0, ["move", "attack"]);
    world.tick();
    // The line shuts the top off, so even an armed league creep far
    // from the line gets the way across.
    expect(world.open.length).toBeGreaterThan(0);
    world.addCreep("Other", 40, 40);
    world.tick();
    expect(world.open).toEqual([]);
    expect(ally.pos.y).toBe(0);
  });
});
