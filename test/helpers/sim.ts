// A small stand-in for the Screeps world, enough to run the whole bot for
// thousands of ticks in a test. It models one owned room in full: terrain,
// sources, a controller, a spawn, structures, construction and creeps that
// dig, carry, build and upgrade. Neighbouring rooms can be added with
// addRoom(); they hold sources, creeps and structures, are only visible
// while one of our creeps is inside, and are reached by walking off the
// edge of a room. Movement is simplified (one tile per tick, straight at
// the target, no collisions, and no fatigue unless `fatigue` is switched
// on), so timings are optimistic, but the
// bot's decisions are exercised for real.

import { OBSTACLES, SimMatrix, defaultCosts, search as solidSearch, settle as solidSettle, shut as solidShut } from "./solid";
import { afterEach } from "vitest";
import { Mover } from "../../src/movement/Mover";

// Simulator tests run for seconds without ever giving the event loop a
// turn, and a file of them one after another holds its worker for over a
// minute on the deploy machine. The test runner then gives up waiting on
// the worker ("Timeout calling onTaskUpdate") and the deploy fails with
// every test passed. One real pause after each test lets it answer.
// Registered here so that every file that uses the simulator has it.
afterEach(() => new Promise<void>((resolve) => setImmediate(resolve)));
import { Routes } from "../../src/outposts/Routes";
import { RoomView } from "../../src/world/RoomView";
import { SafeRoute } from "../../src/world/SafeRoute";
import { ScoutProcess } from "../../src/processes/colony/ScoutProcess";
import { Bodies } from "../../src/creeps/Bodies";
import { ExpansionProcess } from "../../src/processes/empire/ExpansionProcess";
import { OutpostsProcess } from "../../src/processes/colony/OutpostsProcess";
import { DefenseProcess } from "../../src/processes/colony/DefenseProcess";
import { ObserverProcess } from "../../src/processes/colony/ObserverProcess";
import { Lifecycle } from "../../src/creeps/Lifecycle";
import { WallPace } from "../../src/defense/WallPace";
import { LateBuilds } from "../../src/build/LateBuilds";

const C = {
  OK: 0,
  ERR_NOT_OWNER: -1,
  ERR_NAME_EXISTS: -3,
  ERR_BUSY: -4,
  ERR_NOT_ENOUGH_ENERGY: -6,
  ERR_NOT_ENOUGH_RESOURCES: -6,
  ERR_INVALID_TARGET: -7,
  ERR_FULL: -8,
  ERR_NOT_IN_RANGE: -9,
  ERR_INVALID_ARGS: -10,
  ERR_TIRED: -11,
  ERR_RCL_NOT_ENOUGH: -14,
  ERR_GCL_NOT_ENOUGH: -15,
  FIND_SOURCES: 105,
  FIND_DROPPED_RESOURCES: 106,
  FIND_NUKES: 117,
  RAMPART_HITS_MAX: { 2: 300000, 3: 1000000, 4: 3000000, 5: 10000000, 6: 30000000, 7: 100000000, 8: 300000000 },
  FIND_STRUCTURES: 107,
  FIND_CONSTRUCTION_SITES: 111,
  FIND_MY_CONSTRUCTION_SITES: 114,
  FIND_HOSTILE_CREEPS: 103,
  FIND_MY_CREEPS: 102,
  FIND_EXIT_TOP: 1,
  FIND_EXIT_RIGHT: 3,
  FIND_EXIT_BOTTOM: 5,
  FIND_EXIT_LEFT: 7,
  FIND_MINERALS: 116,
  FIND_DEPOSITS: 122,
  FIND_TOMBSTONES: 118,
  FIND_RUINS: 123,
  LOOK_CREEPS: "creep",
  LOOK_STRUCTURES: "structure",
  LOOK_CONSTRUCTION_SITES: "constructionSite",
  TOP: 1, TOP_RIGHT: 2, RIGHT: 3, BOTTOM_RIGHT: 4, BOTTOM: 5, BOTTOM_LEFT: 6, LEFT: 7, TOP_LEFT: 8,
  RESOURCE_ENERGY: "energy",
  TERRAIN_MASK_WALL: 1,
  STRUCTURE_SPAWN: "spawn",
  STRUCTURE_EXTENSION: "extension",
  STRUCTURE_TOWER: "tower",
  STRUCTURE_CONTAINER: "container",
  STRUCTURE_ROAD: "road",
  STRUCTURE_RAMPART: "rampart",
  STRUCTURE_STORAGE: "storage",
  STRUCTURE_KEEPER_LAIR: "keeperLair",
  STRUCTURE_INVADER_CORE: "invaderCore",
  EVENT_ATTACK: 1,
  EVENT_ATTACK_CONTROLLER: 3,
  EVENT_ATTACK_TYPE_HIT_BACK: 5,
  CREEP_SPAWN_TIME: 3,
  ATTACK: "attack",
  RANGED_ATTACK: "ranged_attack",
  HEAL: "heal",
  MAX_CREEP_SIZE: 50,
  ATTACK_POWER: 30,
  RANGED_ATTACK_POWER: 10,
  HEAL_POWER: 12,
  STRUCTURE_LINK: "link",
  STRUCTURE_TERMINAL: "terminal",
  STRUCTURE_EXTRACTOR: "extractor",
  STRUCTURE_FACTORY: "factory",
  STRUCTURE_LAB: "lab",
  LAB_BOOST_MINERAL: 30,
  LAB_BOOST_ENERGY: 20,
  LAB_REACTION_AMOUNT: 5,
  LAB_MINERAL_CAPACITY: 3000,
  LINK_LOSS_RATIO: 0.03,
  WORK: "work",
  CLAIM: "claim",
  MOVE: "move",
  CARRY: "carry",
  TOUGH: "tough",
  FIND_CREEPS: 101,
  FIND_POWER_CREEPS: 121,
  CONTAINER_DECAY: 5000,
  CONTAINER_DECAY_TIME: 100,
  REPAIR_POWER: 100,
  RAMPART_DECAY_AMOUNT: 300,
  RAMPART_DECAY_TIME: 100,
  ROAD_DECAY_AMOUNT: 100,
  ROAD_DECAY_TIME: 1000,
  ROAD_WEAROUT: 1,
  CONSTRUCTION_COST: { road: 300, container: 5000 },
  CONSTRUCTION_COST_ROAD_SWAMP_RATIO: 5,
  TERRAIN_MASK_SWAMP: 2,
  CREEP_LIFE_TIME: 1500,
  CREEP_CLAIM_LIFE_TIME: 600,
  SOURCE_ENERGY_CAPACITY: 3000,
  SOURCE_ENERGY_NEUTRAL_CAPACITY: 1500,
  SOURCE_ENERGY_KEEPER_CAPACITY: 4000,
  ENERGY_REGEN_TIME: 300,
  HARVEST_POWER: 2,
  HARVEST_MINERAL_POWER: 1,
  EXTRACTOR_COOLDOWN: 5,
  CARRY_CAPACITY: 50,
  CONTROLLER_RESERVE_MAX: 5000,
  BODYPART_COST: { work: 100, carry: 50, move: 50, attack: 80, ranged_attack: 150, heal: 250, tough: 10, claim: 600 },
  CONTROLLER_STRUCTURES: {
    extension: { 0: 0, 1: 0, 2: 5, 3: 10, 4: 20, 5: 30, 6: 40, 7: 50, 8: 60 },
    tower: { 0: 0, 1: 0, 2: 0, 3: 1, 4: 1, 5: 2, 6: 2, 7: 3, 8: 6 },
    storage: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1 },
    link: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 2, 6: 3, 7: 4, 8: 6 },
    terminal: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 1, 7: 1, 8: 1 },
    extractor: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 1, 7: 1, 8: 1 },
    factory: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 1, 8: 1 },
    lab: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 3, 7: 6, 8: 10 },
    observer: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 1 },
    spawn: { 0: 0, 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 2, 8: 3 },
    powerSpawn: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 1 },
    nuker: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 1 },
  },
  STRUCTURE_POWER_SPAWN: "powerSpawn",
  STRUCTURE_NUKER: "nuker",
  RESOURCE_POWER: "power",
  RESOURCE_GHODIUM: "G",
  NUKER_ENERGY_CAPACITY: 300000,
  NUKER_GHODIUM_CAPACITY: 5000,
  CONTROLLER_MAX_UPGRADE_PER_TICK: 15,
};
const SOLID = ["spawn", "extension", "link", "storage", "tower", "observer", "powerSpawn", "lab", "terminal", "nuker", "factory", "constructedWall"];
const DOWNGRADE: Record<number, number> = { 1: 20000, 2: 10000, 3: 20000, 4: 40000, 5: 80000, 6: 120000, 7: 150000, 8: 200000 };
const LEVEL_PROGRESS: Record<number, number> = { 1: 200, 2: 45000, 3: 135000, 4: 405000 };
const SITE_COST: Record<string, number> = { extension: 3000, container: 5000, tower: 5000, spawn: 15000, road: 300, rampart: 1, storage: 30000, link: 5000, terminal: 100000, extractor: 5000, factory: 100000, lab: 50000, observer: 8000, powerSpawn: 100000, nuker: 100000 };
const STORE_CAPACITY: Record<string, number> = { spawn: 300, extension: 50, tower: 1000, container: 2000, storage: 1000000, link: 800, lab: 2000, powerSpawn: 5000, nuker: 300000, terminal: 300000, factory: 50000 };
const HITS: Record<string, number> = { spawn: 5000, extension: 1000, tower: 3000, container: 250000, road: 5000, storage: 10000, invaderCore: 100000, keeperLair: 1000000 };

export class SimPos {
  constructor(
    public x: number,
    public y: number,
    public roomName: string,
  ) {}
  rangeTo(other: { x: number; y: number } | { pos: SimPos }): number {
    const p = "pos" in other ? other.pos : other;
    const room = (p as { roomName?: string }).roomName;
    if (room !== undefined && room !== this.roomName) return Infinity;
    return Math.max(Math.abs(this.x - p.x), Math.abs(this.y - p.y));
  }
  getRangeTo(other: { x: number; y: number } | { pos: SimPos }): number {
    return this.rangeTo(other);
  }
  isNearTo(other: { x: number; y: number } | { pos: SimPos }): boolean {
    return this.rangeTo(other) <= 1;
  }
  // A straight line toward the target, stopping within the asked range.
  // For a target in another room: toward the middle of the edge leading there.
  findPathTo(target: SimPos | { pos: SimPos }, opts: { range?: number } = {}): Array<{ x: number; y: number }> {
    let p = "pos" in target ? target.pos : target;
    let range = opts.range ?? 0;
    if (p.roomName !== this.roomName) {
      const side = Sim.current!.sideToward(this.roomName, p.roomName);
      if (!side) return [];
      p = new SimPos(side.dx === 0 ? 25 : side.dx > 0 ? 49 : 0, side.dy === 0 ? 25 : side.dy > 0 ? 49 : 0, this.roomName);
      range = 0;
    }
    const steps: Array<{ x: number; y: number }> = [];
    let x = this.x;
    let y = this.y;
    while (Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) > range && steps.length < 100) {
      x += Math.sign(p.x - x);
      y += Math.sign(p.y - y);
      steps.push({ x, y });
    }
    return steps;
  }
  // The nearest tile of one edge of the room: here, its middle.
  findClosestByPath(side: number, opts: { filter?: (p: SimPos) => boolean } = {}): SimPos | null {
    const sim = Sim.current!;
    if (sim.solid && [1, 3, 5, 7].includes(side)) {
      // The nearest open tile of that edge by the walk to it, rock and
      // buildings in the way counted.
      const shut = new Set(sim.structures.filter((s) => s.pos.roomName === this.roomName && OBSTACLES.includes(s.structureType)).map((s) => `${s.pos.x},${s.pos.y}`));
      const on = (x: number, y: number): boolean => (side === 1 ? y === 0 : side === 3 ? x === 49 : side === 5 ? y === 49 : x === 0);
      const seen = new Set([`${this.x},${this.y}`]);
      let ring: Array<[number, number]> = [[this.x, this.y]];
      while (ring.length > 0) {
        const next: Array<[number, number]> = [];
        for (const [x, y] of ring) {
          if (on(x, y) && (!opts.filter || opts.filter(new SimPos(x, y, this.roomName)))) return new SimPos(x, y, this.roomName);
          // An exit tile leads out of the room, not along its edge.
          if (x === 0 || x === 49 || y === 0 || y === 49) continue;
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            const nx = x + dx;
            const ny = y + dy;
            const k = `${nx},${ny}`;
            if (nx < 0 || nx > 49 || ny < 0 || ny > 49 || seen.has(k) || shut.has(k) || sim.isWall(this.roomName, nx, ny)) continue;
            seen.add(k);
            next.push([nx, ny]);
          }
        }
        ring = next;
      }
      return null;
    }
    if (side === 1) return new SimPos(25, 0, this.roomName);
    if (side === 3) return new SimPos(49, 25, this.roomName);
    if (side === 5) return new SimPos(25, 49, this.roomName);
    if (side === 7) return new SimPos(0, 25, this.roomName);
    return null;
  }
  lookFor(type: string): unknown[] {
    const here = <T extends { pos: SimPos }>(list: T[]): T[] => list.filter((o) => o.pos.x === this.x && o.pos.y === this.y && o.pos.roomName === this.roomName);
    if (type === C.LOOK_STRUCTURES) return here(Sim.current!.structures);
    if (type === C.LOOK_CONSTRUCTION_SITES) return here(Sim.current!.sites);
    return here(Sim.current!.creeps);
  }
}

function makeStore(capacity: number, energy = 0) {
  // Energy, and any other resource under its own name (a mineral).
  const held = (): number => Object.values(store).reduce((sum: number, v) => sum + (typeof v === "number" ? v : 0), 0);
  const store = {
    energy,
    getCapacity: () => capacity,
    getFreeCapacity: () => capacity - held(),
    getUsedCapacity: () => held(),
  };
  return store;
}
type Store = ReturnType<typeof makeStore>;

interface SimObject {
  id: string;
  pos: SimPos;
}

export class SimCreep implements SimObject {
  id: string;
  store: Store;
  spawning = false;
  ticksToLive = 1500;
  hits: number;
  hitsMax: number;
  body: Array<{ type: string; hits: number }>;
  get room(): unknown {
    return this.sim.roomOf(this.pos.roomName);
  }
  constructor(
    private sim: Sim,
    public name: string,
    parts: string[],
    public pos: SimPos,
    public my = true,
    public owner = { username: "me" },
  ) {
    this.id = sim.nextId("creep");
    this.body = parts.map((type) => ({ type, hits: 100 }));
    this.hitsMax = this.hits = parts.length * 100;
    this.store = makeStore(parts.filter((p) => p === "carry").length * 50);
    if (parts.includes("claim")) this.ticksToLive = C.CREEP_CLAIM_LIFE_TIME;
  }
  // Takes a controller nobody owns, if the account may own another room.
  claimController(controller: SimController): number {
    if (this.count("claim") === 0) return C.ERR_INVALID_ARGS;
    if (!this.pos.isNearTo(controller)) return C.ERR_NOT_IN_RANGE;
    if (controller.owner || (controller.reservation && controller.reservation.username !== this.owner.username)) return C.ERR_INVALID_TARGET;
    const owned = 1 + [...this.sim.remoteControllers.values()].filter((c) => c.my).length;
    if (owned >= this.sim.gcl) return C.ERR_GCL_NOT_ENOUGH;
    // In a novice area the game stops at three rooms whatever the level.
    if (this.sim.noviceLimit !== undefined && owned >= this.sim.noviceLimit) return C.ERR_FULL;
    controller.my = true;
    controller.owner = { username: this.owner.username };
    controller.level = 1;
    controller.progress = 0;
    delete controller.reservation;
    return C.OK;
  }
  // Adds one tick of reservation per CLAIM part. Not while another holds it.
  reserveController(controller: { pos: SimPos; owner?: unknown; reservation?: { username: string; ticksToEnd: number } }): number {
    if (this.count("claim") === 0) return C.ERR_INVALID_ARGS;
    if (!this.pos.isNearTo(controller)) return C.ERR_NOT_IN_RANGE;
    if (controller.owner || (controller.reservation && controller.reservation.username !== this.owner.username)) return C.ERR_INVALID_TARGET;
    // As in the game's engine, a new reservation starts one tick ahead,
    // so a single CLAIM part holds it level for as long as it stands there.
    const held = controller.reservation?.ticksToEnd ?? 1;
    // The +1 stands for this tick's countdown, which the step applies after.
    controller.reservation = { username: this.owner.username, ticksToEnd: Math.min(C.CONTROLLER_RESERVE_MAX, held + this.count("claim")) };
    return C.OK;
  }
  private count(type: string): number {
    return this.body.filter((p) => p.type === type).length;
  }
  get memory(): CreepMemory {
    const all = (Memory as unknown as { creeps?: Record<string, CreepMemory> });
    if (!all.creeps) all.creeps = {};
    if (!all.creeps[this.name]) all.creeps[this.name] = {};
    return all.creeps[this.name];
  }
  set memory(value: CreepMemory) {
    const all = (Memory as unknown as { creeps?: Record<string, CreepMemory> });
    if (!all.creeps) all.creeps = {};
    all.creeps[this.name] = value;
  }
  fatigue = 0;
  // What one step onto the tile it now stands on costs.
  intent?: number; // with solid creeps: the direction ordered this tick
  tire(from: SimPos): void {
    if (!this.sim.fatigue) return;
    // A step from inside the room onto an exit tile costs nothing and
    // clears what tiredness there was (engine: processor/intents/
    // movement.js), so a creep arrives next door free to step on.
    const edge = (p: SimPos): boolean => p.x === 0 || p.x === 49 || p.y === 0 || p.y === 49;
    if (edge(this.pos) && !edge(from)) {
      this.fatigue = 0;
      return;
    }
    const loaded = Math.ceil(this.store.getUsedCapacity() / 50);
    const weight = this.body.filter((p) => p.type !== "move" && p.type !== "carry").length + loaded;
    const key = `${this.pos.x},${this.pos.y}`;
    const road = this.sim.structures.some((s) => s.structureType === "road" && s.pos.x === this.pos.x && s.pos.y === this.pos.y && s.pos.roomName === this.pos.roomName);
    this.fatigue += weight * (road ? 1 : this.sim.swamps.has(key) ? 10 : 2);
  }
  rest(): void {
    this.fatigue = Math.max(0, this.fatigue - 2 * this.count("move"));
  }
  move(direction: number): number {
    const d = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]][direction - 1];
    if (!d) return C.ERR_INVALID_ARGS;
    if (this.fatigue > 0) return C.ERR_TIRED;
    if (this.sim.solid) {
      // Only an order: Sim.step settles who really steps.
      this.intent = direction;
      return C.OK;
    }
    const from = this.pos;
    this.pos = new SimPos(this.pos.x + d[0], this.pos.y + d[1], this.pos.roomName);
    this.sim.moves++;
    this.tire(from);
    // A step onto the exit tile carries the creep into the next room, as
    // in the game: at the end of the tick, in Sim.step. Only with that
    // switched off is it carried here, through the middle of the edge.
    if (this.sim.carriesOverEdges) return C.OK;
    const p = this.pos;
    const side = p.y === 25 ? (p.x === 49 ? "3" : p.x === 0 ? "7" : undefined) : p.x === 25 ? (p.y === 0 ? "1" : p.y === 49 ? "5" : undefined) : undefined;
    const next = side ? this.sim.exitsOf(p.roomName)[side] : undefined;
    if (next) this.pos = new SimPos(p.x === 49 ? 0 : p.x === 0 ? 49 : p.x, p.y === 49 ? 0 : p.y === 0 ? 49 : p.y, next);
    return C.OK;
  }
  moveTo(target: SimPos | { pos: SimPos }, _opts?: unknown): number {
    let p = "pos" in target ? target.pos : target;
    if (this.fatigue > 0) return C.ERR_TIRED;
    if (this.sim.solid) {
      // The game's own moveTo: a search that counts other creeps as
      // shut tiles unless told to ignore them, then one step along it.
      const opts = (_opts ?? {}) as { range?: number; maxRooms?: number; ignoreCreeps?: boolean };
      const found = solidSearch(
        this.sim,
        this.pos,
        { pos: p, range: opts.range ?? 0 },
        { maxRooms: opts.maxRooms, swampCost: 5, plainCost: 1, roomCallback: (room) => defaultCosts(this.sim, room, this, opts.ignoreCreeps === true) },
        (x, y, room) => new SimPos(x, y, room),
      );
      const next = found.path[0];
      if (!next) return this.pos.roomName === p.roomName && this.pos.rangeTo(p) <= (opts.range ?? 0) ? C.OK : -2;
      if (next.roomName !== this.pos.roomName) return C.OK; // on the exit tile: carried over
      const dx = Math.sign(next.x - this.pos.x);
      const dy = Math.sign(next.y - this.pos.y);
      this.intent = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].findIndex((o) => o[0] === dx && o[1] === dy) + 1;
      return C.OK;
    }
    if (p.roomName !== this.pos.roomName) {
      // Another room: walk to the middle of the edge that leads there, and
      // step through to the matching edge of the next room.
      const side = this.sim.sideToward(this.pos.roomName, p.roomName);
      if (!side) return C.ERR_INVALID_TARGET;
      const edge = new SimPos(side.dx === 0 ? 25 : side.dx > 0 ? 49 : 0, side.dy === 0 ? 25 : side.dy > 0 ? 49 : 0, this.pos.roomName);
      if (this.pos.x === edge.x && this.pos.y === edge.y) {
        // Already on the exit tile: standing still is what carries it
        // over (see Sim.step).
        if (this.sim.carriesOverEdges) return C.OK;
        this.pos = new SimPos(side.dx === 0 ? 25 : side.dx > 0 ? 0 : 49, side.dy === 0 ? 25 : side.dy > 0 ? 0 : 49, side.room);
        this.sim.moves++;
        return C.OK;
      }
      p = edge;
    }
    const dx = Math.sign(p.x - this.pos.x);
    const dy = Math.sign(p.y - this.pos.y);
    if (!this.sim.collisions) {
      const from = this.pos;
      this.pos = new SimPos(this.pos.x + dx, this.pos.y + dy, this.pos.roomName);
      this.sim.moves++;
      this.tire(from);
      return C.OK;
    }
    // With collisions on: straight at the target, or a step to either side
    // of that, whichever is first free of walls and other creeps.
    const steps = dx !== 0 && dy !== 0 ? [[dx, dy], [dx, 0], [0, dy]] : dx !== 0 ? [[dx, 0], [dx, 1], [dx, -1]] : [[0, dy], [1, dy], [-1, dy]];
    for (const [sx, sy] of steps) {
      const x = this.pos.x + sx;
      const y = this.pos.y + sy;
      if (this.sim.isWall(this.pos.roomName, x, y)) continue;
      if (this.sim.creeps.some((c) => c !== this && !c.spawning && c.pos.x === x && c.pos.y === y && c.pos.roomName === this.pos.roomName)) continue;
      const from = this.pos;
      this.pos = new SimPos(x, y, this.pos.roomName);
      this.sim.moves++;
      this.tire(from);
      break;
    }
    return C.OK;
  }
  attack(target: SimCreep | SimStructure): number {
    if (this.count("attack") === 0) return C.ERR_INVALID_ARGS;
    if (!this.pos.isNearTo(target)) return C.ERR_NOT_IN_RANGE;
    target.hits -= this.count("attack") * 30;
    this.sim.attacks.push(`${this.name}>${target.name ?? "structure"}`);
    return C.OK;
  }
  rangedAttack(target: SimCreep | SimStructure): number {
    if (this.count("ranged_attack") === 0) return C.ERR_INVALID_ARGS;
    if (this.pos.getRangeTo(target) > 3) return C.ERR_NOT_IN_RANGE;
    target.hits -= this.count("ranged_attack") * 10;
    this.sim.attacks.push(`${this.name}>${target.name ?? "structure"}`);
    return C.OK;
  }
  // Every creep that is not ours within 3 tiles: 10, 4 or 1 a part by distance.
  rangedMassAttack(): number {
    const parts = this.count("ranged_attack");
    if (parts === 0) return C.ERR_INVALID_ARGS;
    for (const other of this.sim.creeps) {
      if (other.my === this.my || other.pos.roomName !== this.pos.roomName) continue;
      const range = this.pos.getRangeTo(other);
      if (range <= 3) other.hits -= parts * (range <= 1 ? 10 : range === 2 ? 4 : 1);
    }
    return C.OK;
  }
  // Heals 12 a HEAL part beside it, 4 from up to 3 tiles.
  heal(target: SimCreep): number {
    if (this.count("heal") === 0) return C.ERR_INVALID_ARGS;
    if (!this.pos.isNearTo(target) && target !== this) return C.ERR_NOT_IN_RANGE;
    target.hits = Math.min(target.hitsMax, target.hits + this.count("heal") * 12);
    return C.OK;
  }
  rangedHeal(target: SimCreep): number {
    if (this.count("heal") === 0) return C.ERR_INVALID_ARGS;
    if (this.pos.getRangeTo(target) > 3) return C.ERR_NOT_IN_RANGE;
    target.hits = Math.min(target.hitsMax, target.hits + this.count("heal") * 4);
    return C.OK;
  }
  signController(controller: SimController, text: string): number {
    if (!this.pos.isNearTo(controller)) return C.ERR_NOT_IN_RANGE;
    controller.sign = { username: "me", text };
    return C.OK;
  }
  suicide(): number {
    this.hits = 0;
    return C.OK;
  }
  harvest(source: SimSource): number {
    if (this.count("work") === 0) return C.ERR_INVALID_ARGS;
    if (!this.pos.isNearTo(source)) return C.ERR_NOT_IN_RANGE;
    // A mineral: one unit per WORK part, only through an extractor,
    // which then rests EXTRACTOR_COOLDOWN ticks.
    const mineral = source as unknown as { mineralType?: string; mineralAmount: number; pos: SimPos };
    if (mineral.mineralType !== undefined) {
      const extractor = this.sim.structures.find((s) => s.structureType === "extractor" && s.pos.x === mineral.pos.x && s.pos.y === mineral.pos.y && s.pos.roomName === mineral.pos.roomName) as (SimStructure & { restUntil?: number }) | undefined;
      if (!extractor) return C.ERR_INVALID_TARGET;
      if (mineral.mineralAmount <= 0) return C.ERR_NOT_ENOUGH_RESOURCES;
      if ((extractor.restUntil ?? 0) > this.sim.time) return C.ERR_TIRED;
      const dug = Math.min(mineral.mineralAmount, this.count("work"), this.store.getFreeCapacity());
      mineral.mineralAmount -= dug;
      const bag = this.store as unknown as Record<string, number>;
      bag[mineral.mineralType] = (bag[mineral.mineralType] ?? 0) + dug;
      extractor.restUntil = this.sim.time + C.EXTRACTOR_COOLDOWN + 1;
      return C.OK;
    }
    if (source.energy === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    const amount = Math.min(source.energy, this.count("work") * 2);
    source.energy -= amount;
    this.sim.harvested += amount;
    if (source.pos.roomName !== this.sim.roomName) this.sim.remoteHarvested += amount;
    const kept = Math.min(amount, this.store.getFreeCapacity());
    this.store.energy += kept;
    const spill = amount - kept;
    if (spill > 0) {
      const box = this.sim.structures.find((s) => s.structureType === "container" && s.pos.x === this.pos.x && s.pos.y === this.pos.y && s.pos.roomName === this.pos.roomName);
      if (box) box.store!.energy = Math.min(box.store!.getCapacity(), box.store!.energy + spill);
      else this.sim.drop(this.pos, spill);
    }
    return C.OK;
  }
  transfer(target: SimStructure, _resource: string, wanted?: number): number {
    if (_resource !== "energy") {
      const bag = this.store as unknown as Record<string, number>;
      const into = target.store as unknown as Record<string, number>;
      if (!bag[_resource]) return C.ERR_NOT_ENOUGH_RESOURCES;
      if (!this.pos.isNearTo(target)) return C.ERR_NOT_IN_RANGE;
      into[_resource] = (into[_resource] ?? 0) + bag[_resource];
      delete bag[_resource];
      return C.OK;
    }
    if (this.store.energy === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    if (!this.pos.isNearTo(target)) return C.ERR_NOT_IN_RANGE;
    if (wanted !== undefined && (wanted > this.store.energy || wanted > target.store!.getFreeCapacity())) return wanted > this.store.energy ? C.ERR_NOT_ENOUGH_RESOURCES : C.ERR_FULL;
    const amount = wanted ?? Math.min(this.store.energy, target.store!.getFreeCapacity());
    if (amount === 0) return C.ERR_FULL;
    target.store!.energy += amount;
    this.store.energy -= amount;
    this.sim.credit(this, amount);
    return C.OK;
  }
  withdraw(target: SimStructure, _resource: string, wanted?: number): number {
    if (!this.pos.isNearTo(target)) return C.ERR_NOT_IN_RANGE;
    if (wanted !== undefined && (wanted > target.store!.energy || wanted > this.store.getFreeCapacity())) return wanted > target.store!.energy ? C.ERR_NOT_ENOUGH_RESOURCES : C.ERR_FULL;
    const amount = wanted ?? Math.min(target.store!.energy, this.store.getFreeCapacity());
    if (amount === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    target.store!.energy -= amount;
    this.store.energy += amount;
    return C.OK;
  }
  drop(_resource: string): number {
    if (this.store.energy === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    this.sim.drop(this.pos, this.store.energy);
    this.sim.credit(this, this.store.energy);
    this.store.energy = 0;
    return C.OK;
  }
  pickup(pile: SimPile): number {
    if (!this.pos.isNearTo(pile)) return C.ERR_NOT_IN_RANGE;
    const amount = Math.min(pile.amount, this.store.getFreeCapacity());
    pile.amount -= amount;
    this.store.energy += amount;
    return C.OK;
  }
  build(site: SimSite): number {
    if (this.store.energy === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    if (this.pos.rangeTo(site) > 3) return C.ERR_NOT_IN_RANGE;
    // As in the game: nothing solid is built under a creep.
    if (SOLID.includes(site.structureType) && (site.pos.lookFor(C.LOOK_CREEPS) as SimCreep[]).some((c) => !c.spawning)) return C.ERR_INVALID_TARGET;
    const amount = Math.min(this.store.energy, this.count("work") * 5, site.progressTotal - site.progress);
    site.progress += amount;
    this.store.energy -= amount;
    this.sim.built += amount;
    this.sim.credit(this, amount);
    return C.OK;
  }
  repair(structure: SimStructure): number {
    if (this.store.energy === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    if (this.pos.rangeTo(structure) > 3) return C.ERR_NOT_IN_RANGE;
    const energy = Math.min(this.store.energy, this.count("work"));
    structure.hits = Math.min(structure.hitsMax, structure.hits + energy * 100);
    this.store.energy -= energy;
    return C.OK;
  }
  upgradeController(controller: SimController): number {
    if (this.store.energy === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    if (this.pos.rangeTo(controller) > 3) return C.ERR_NOT_IN_RANGE;
    const amount = Math.min(this.store.energy, this.count("work"));
    this.store.energy -= amount;
    controller.addProgress(amount);
    this.sim.upgraded += amount;
    this.sim.credit(this, amount);
    return C.OK;
  }
}

export class SimSource implements SimObject {
  id: string;
  energy = 3000;
  energyCapacity = 3000;
  constructor(sim: Sim, public pos: SimPos) {
    this.id = sim.nextId("source");
  }
}

export class SimPile implements SimObject {
  id: string;
  resourceType = "energy";
  constructor(sim: Sim, public pos: SimPos, public amount: number) {
    this.id = sim.nextId("pile");
  }
}

export class SimSite implements SimObject {
  id: string;
  progress = 0;
  progressTotal: number;
  my = true;
  private sim: Sim;
  constructor(sim: Sim, public pos: SimPos, public structureType: string) {
    this.sim = sim;
    this.id = sim.nextId("site");
    this.progressTotal = SITE_COST[structureType] ?? 3000;
  }
  remove(): number {
    this.sim.sites = this.sim.sites.filter((s) => s !== this);
    return 0;
  }
}

export class SimStructure implements SimObject {
  id: string;
  store?: Store;
  hits: number;
  hitsMax: number;
  my?: boolean;
  owner?: { username: string };
  name?: string;
  spawning: { name: string; remainingTime: number } | null = null;
  level?: number; // of an Invader core
  ticksToSpawn?: number; // of a keeper lair; a test plays the keepers
  // Give a spawn or extension the capacity it has at a higher level.
  enlarge(capacity: number, energy = capacity): void {
    this.store = makeStore(capacity);
    this.store.energy = energy;
  }
  cooldown = 0; // of a link
  nextDecay?: number; // of a rampart
  // A link sends energy to another, losing 3%, then rests one tick per tile of distance.
  transferEnergy(target: SimStructure, amount: number): number {
    if (this.cooldown > 0) return C.ERR_TIRED;
    if (amount > this.store!.energy) return C.ERR_NOT_ENOUGH_ENERGY;
    if (amount > target.store!.getFreeCapacity()) return C.ERR_FULL;
    this.store!.energy -= amount;
    target.store!.energy += amount - Math.ceil(amount * C.LINK_LOSS_RATIO);
    this.cooldown = this.pos.getRangeTo(target);
    return C.OK;
  }
  // An observer shows one room on the next tick. A name that is not on
  // the map is refused.
  observeRoom(name: string): number {
    if (!this.sim.rooms.has(name)) return -10;
    this.sim.observing.add(name);
    return C.OK;
  }
  shots: string[] = [];
  constructor(private sim: Sim, public pos: SimPos, public structureType: string) {
    this.id = sim.nextId(structureType);
    this.hitsMax = this.hits = HITS[structureType] ?? 1000;
    if (structureType === "rampart") {
      this.hits = 1;
      this.hitsMax = 300000;
    }
    if (STORE_CAPACITY[structureType]) this.store = makeStore(STORE_CAPACITY[structureType]);
    if (structureType !== "container" && structureType !== "road" && structureType !== "constructedWall") {
      this.my = sim.owns(pos.roomName);
      this.owner = { username: this.my ? "me" : structureType === "keeperLair" ? "Source Keeper" : "Invader" };
    }
    if (structureType === "spawn") this.name = `Spawn${sim.structures.filter((s) => s.structureType === "spawn").length + 1}`;
  }
  // The owner of a room may remove any structure in it.
  destroy(): number {
    this.hits = 0;
    this.sim.destroyed.push(`${this.structureType} ${this.pos.x},${this.pos.y}`);
    return C.OK;
  }
  // Take a creep apart beside the spawn: what its remaining life is
  // worth falls on its tile (engine: spawns.js recycleCreep, without the
  // cap for boosted parts).
  recycleCreep(creep: SimCreep): number {
    if (this.structureType !== "spawn") return C.ERR_INVALID_TARGET;
    if (Math.max(Math.abs(creep.pos.x - this.pos.x), Math.abs(creep.pos.y - this.pos.y)) > 1 || creep.pos.roomName !== this.pos.roomName) return C.ERR_NOT_IN_RANGE;
    const cost = creep.body.reduce((sum, p) => sum + (C.BODYPART_COST as Record<string, number>)[p.type], 0);
    const life = creep.body.some((p) => p.type === "claim") ? C.CREEP_CLAIM_LIFE_TIME : 1500;
    const back = Math.floor((cost * creep.ticksToLive) / life) + creep.store.energy;
    if (back > 0) this.sim.drop(creep.pos, back);
    this.sim.recycled.push(creep.name);
    creep.hits = 0;
    return C.OK;
  }
  spawnCreep(body: string[], name: string, opts: { memory: CreepMemory }): number {
    if (this.spawning) return C.ERR_BUSY;
    if (this.sim.creeps.some((c) => c.name === name)) return C.ERR_NAME_EXISTS;
    if (body.length === 0) return C.ERR_INVALID_ARGS;
    const cost = body.reduce((sum, p) => sum + (C.BODYPART_COST as Record<string, number>)[p], 0);
    const here = this.pos.roomName;
    if (cost > this.sim.energyHolders(here).reduce((sum, s) => sum + s.store!.energy, 0)) return C.ERR_NOT_ENOUGH_ENERGY;
    this.sim.spend(cost, here);
    // With solid creeps it is inside the spawn until done, as in the game.
    const creep = new SimCreep(this.sim, name, body, new SimPos(this.pos.x, this.pos.y + (this.sim.solid ? 0 : 1), this.pos.roomName));
    creep.spawning = true;
    creep.memory = opts.memory;
    this.sim.creeps.push(creep);
    this.spawning = { name, remainingTime: body.length * 3 };
    this.sim.spawned.push(name);
    return C.OK;
  }
  attack(target: SimCreep): number {
    this.store!.energy -= 10;
    this.shots.push(target.name);
    target.hits -= 300;
    return C.OK;
  }
  heal(target: SimCreep): number {
    this.store!.energy -= 10;
    target.hits = Math.min(target.hitsMax, target.hits + 200);
    return C.OK;
  }
  repair(target: SimStructure): number {
    this.store!.energy -= 10;
    target.hits = Math.min(target.hitsMax, target.hits + 400);
    return C.OK;
  }
}

export class SimController implements SimObject {
  id: string;
  my = true;
  level = 1;
  progress = 0;
  ticksToDowngrade = 20000;
  safeMode?: number;
  safeModeAvailable = 1;
  safeModeCooldown?: number;
  sign?: { username: string; text: string };
  owner?: { username: string };
  reservation?: { username: string; ticksToEnd: number };
  structureType = "controller";
  constructor(sim: Sim, public pos: SimPos) {
    this.id = sim.nextId("controller");
  }
  get progressTotal(): number {
    return LEVEL_PROGRESS[this.level] ?? 1000000;
  }
  addProgress(amount: number): void {
    this.progress += amount;
    // As in the game: upgrading adds 100 ticks, up to the level's full
    // timer, and a new level starts it at half.
    this.ticksToDowngrade = Math.min(DOWNGRADE[this.level] ?? 20000, this.ticksToDowngrade + 100);
    if (this.progress >= this.progressTotal) {
      this.progress -= this.progressTotal;
      this.level++;
      this.ticksToDowngrade = (DOWNGRADE[this.level] ?? 20000) / 2;
    }
  }
  // The game's refusals: none in stock, cooling down, or the downgrade
  // timer under half its length minus 5,000.
  activateSafeMode(): number {
    if (this.safeModeAvailable <= 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    if (this.safeModeCooldown || this.ticksToDowngrade < (DOWNGRADE[this.level] ?? 20000) / 2 - 5000) return C.ERR_TIRED;
    this.safeMode = 20000;
    this.safeModeAvailable--;
    return C.OK;
  }
}

export class Sim {
  static current: Sim | undefined;
  time = 1;
  cpuUsed = 0;
  creeps: SimCreep[] = [];
  structures: SimStructure[] = [];
  sites: SimSite[] = [];
  piles: SimPile[] = [];
  // Nukes on their way: where they land, and in how many ticks.
  nukes: Array<{ id: string; pos: SimPos; launchRoomName: string; timeToLand: number }> = [];
  sources: SimSource[] = [];
  minerals: Array<{ id: string; pos: SimPos; mineralType: string; mineralAmount: number }> = [];
  events: unknown[] = [];
  remoteEvents: Record<string, unknown[]> = {};
  rooms = new Map<string, unknown>();
  logs: string[] = [];
  notifications: string[] = [];
  spawned: string[] = [];
  destroyed: string[] = [];
  recycled: string[] = [];
  harvested = 0;
  upgraded = 0;
  built = 0;
  remoteHarvested = 0;
  spentBy: Record<string, number> = {}; // energy each role handed over, built or upgraded with
  credit(creep: SimCreep, amount: number): void {
    if (!creep.my) return;
    const role = creep.memory.role ?? "none";
    this.spentBy[role] = (this.spentBy[role] ?? 0) + amount;
  }
  moves = 0;
  walls = new Set<string>();
  attacks: string[] = [];
  // Our creeps on an exit tile are carried into the room beyond at the
  // end of the tick, as in the game. Off only for a test that needs the
  // old one-way crossing.
  carriesOverEdges = true;
  carried = 0; // how many times a creep has been carried over an edge
  bounces: string[] = []; // creeps carried out and straight back
  private lastCarry = new Map<string, { from: string; at: number }>();
  rampartsDecay = true;
  // The older name for `solid`.
  get collisions(): boolean {
    return this.solid;
  }
  set collisions(on: boolean) {
    this.solid = on;
  }
  // When true the world is as tight as the game's: creeps block each
  // other, move orders are settled together at the end of the tick the
  // way the engine does it, buildings, sources and controllers cannot be
  // walked through, the path search is a real one, and a new creep
  // leaves its spawn onto a free tile beside it or waits inside. The
  // bot's own walking code is told too (Mover.solid). See solid.ts.
  private tight = false;
  get solid(): boolean {
    return this.tight;
  }
  set solid(on: boolean) {
    this.tight = on;
    Mover.solid = on;
  }
  blockedSpawns = 0; // ticks a finished creep could not leave its spawn
  isSwamp(room: string, x: number, y: number): boolean {
    return room === this.roomName && this.swamps.has(`${x},${y}`);
  }
  // When true, creeps tire as in the game: every part that is not MOVE
  // (CARRY only while it holds something) adds 2 on plains, 10 on swamp
  // and 1 on a road for each step, and every MOVE part takes 2 off a
  // tick. Off by default, so older tests keep their timings.
  fatigue = false;
  swamps = new Set<string>();
  controller: SimController;
  room: {
    name: string;
    controller: SimController;
    energyAvailable: number;
    energyCapacityAvailable: number;
    storage?: unknown;
    terminal?: unknown;
    find(type: number): unknown[];
    getTerrain(): { get(x: number, y: number): number };
    createConstructionSite(x: number, y: number, type: string): number;
    getEventLog(): unknown[];
  };
  private ids = 0;

  constructor(readonly roomName = "W24S27", memory: object = {}) {
    Sim.current = this;
    RoomView.forgetTerrain();
    Routes.forget();
    // Creeps here share tiles, so nobody has to make way for anybody.
    Mover.forget();
    Mover.solid = false;
    SafeRoute.forget();
    ScoutProcess.forget();
    OutpostsProcess.forgetJudged();
    DefenseProcess.forgetMended();
    Lifecycle.forget();
    WallPace.reset();
    LateBuilds.forget();
    Bodies.forget();
    ExpansionProcess.forgetReach();
    ObserverProcess.forget();
    const sim = this;
    this.controller = new SimController(this, new SimPos(40, 10, roomName));
    this.room = this.makeRoom(roomName, this.controller) as Sim["room"];
    this.rooms.set(roomName, this.room);

    const g = globalThis as unknown as Record<string, unknown>;
    Object.assign(g, C);
    g.RoomPosition = SimPos;
    // A straight line, room by room through the middle of each edge: the
    // same way creeps walk here.
    g.PathFinder = {
      CostMatrix: SimMatrix,
      search: (from: SimPos, goal: { pos: SimPos; range: number }, opts?: unknown) => {
        if (sim.solid) return solidSearch(sim, from, goal, (opts ?? {}) as Parameters<typeof solidSearch>[3], (x, y, room) => new SimPos(x, y, room));
        const path: SimPos[] = [];
        let at = new SimPos(from.x, from.y, from.roomName);
        for (let guard = 0; guard < 400; guard++) {
          const same = at.roomName === goal.pos.roomName;
          if (same && at.rangeTo(goal.pos) <= goal.range) return { path, incomplete: false };
          let target = goal.pos;
          if (!same) {
            const side = sim.sideToward(at.roomName, goal.pos.roomName);
            if (!side) return { path, incomplete: true };
            const edge = new SimPos(side.dx === 0 ? 25 : side.dx > 0 ? 49 : 0, side.dy === 0 ? 25 : side.dy > 0 ? 49 : 0, at.roomName);
            if (at.x === edge.x && at.y === edge.y) {
              at = new SimPos(side.dx === 0 ? 25 : side.dx > 0 ? 0 : 49, side.dy === 0 ? 25 : side.dy > 0 ? 0 : 49, side.room);
              path.push(at);
              continue;
            }
            target = edge;
          }
          at = new SimPos(at.x + Math.sign(target.x - at.x), at.y + Math.sign(target.y - at.y), at.roomName);
          path.push(at);
        }
        return { path, incomplete: true };
      },
    };
    g.Memory = memory;
    g.global = g;
    g.console = { ...console, log: (...args: unknown[]) => sim.logs.push(args.join(" ")) };
    g.Game = {
      get time() { return sim.time; },
      cpu: { limit: 60, bucket: 8000, getUsed: () => sim.cpuUsed },
      get gcl() { return { level: sim.gcl }; },
      get spawns() {
        const map: Record<string, SimStructure> = {};
        for (const s of sim.structures) if (s.structureType === "spawn" && s.my) map[s.id] = s;
        return map;
      },
      get creeps() {
        const map: Record<string, SimCreep> = {};
        for (const c of sim.creeps) if (c.my) map[c.name] = c;
        return map;
      },
      get rooms() {
        const visible: Record<string, unknown> = {};
        for (const name of sim.visibleRooms()) visible[name] = sim.rooms.get(name);
        return visible;
      },
      map: {
        getRoomLinearDistance: () => 1,
        getRoomTerrain: (name: string) => ({ get: (x: number, y: number) => (sim.isWall(name, x, y) ? 1 : 0) }),
        describeExits: (name: string) => sim.exitsOf(name),
        // Fewest rooms, skipping any the callback prices at Infinity.
        findRoute: (from: string, to: string, opts: { routeCallback?: (room: string) => number } = {}) => {
          const before = new Map<string, string>([[from, ""]]);
          const queue = [from];
          while (queue.length > 0) {
            const room = queue.shift()!;
            if (room === to) break;
            for (const next of Object.values(sim.exitsOf(room))) {
              if (before.has(next) || (opts.routeCallback?.(next) ?? 1) === Infinity) continue;
              before.set(next, room);
              queue.push(next);
            }
          }
          if (!before.has(to)) return -2;
          const route: Array<{ room: string }> = [];
          for (let room = to; room !== from; room = before.get(room)!) route.unshift({ room });
          return route;
        },
      },
      notify: (message: string) => sim.notifications.push(message),
      // Like the real game: only objects in rooms we can see.
      getObjectById: (id: string) => {
        const visible = sim.visibleRooms();
        return sim.all().find((o) => o.id === id && visible.includes(o.pos.roomName)) ?? null;
      },
    };
  }

  // A room object as the bot sees it: its own finds, terrain and event log.
  private makeRoom(name: string, controller: unknown): unknown {
    const sim = this;
    const here = <T extends { pos: SimPos }>(list: T[]): T[] => list.filter((o) => o.pos.roomName === name);
    const first = name === this.roomName;
    return {
      name,
      controller,
      get storage() {
        return sim.owns(name) ? sim.structures.find((s) => s.structureType === "storage" && s.pos.roomName === name) : undefined;
      },
      get energyAvailable() {
        return sim.owns(name) ? sim.energyHolders(name).reduce((sum, s) => sum + s.store!.energy, 0) : 0;
      },
      get energyCapacityAvailable() {
        return sim.owns(name) ? sim.energyHolders(name).reduce((sum, s) => sum + s.store!.getCapacity(), 0) : 0;
      },
      find(type: number): unknown[] {
        switch (type) {
          case C.FIND_SOURCES: return here(sim.sources);
          case C.FIND_MINERALS: return here(sim.minerals);
          case C.FIND_STRUCTURES: return here(sim.structures);
          case C.FIND_CONSTRUCTION_SITES:
          case C.FIND_MY_CONSTRUCTION_SITES: return here(sim.sites);
          case C.FIND_DROPPED_RESOURCES: return here(sim.piles).filter((p) => p.amount > 0);
          case C.FIND_NUKES: return here(sim.nukes);
          case C.FIND_HOSTILE_CREEPS: return here(sim.creeps).filter((c) => !c.my);
          case C.FIND_MY_CREEPS: return here(sim.creeps).filter((c) => c.my);
          case C.FIND_CREEPS: return here(sim.creeps);
          case C.FIND_POWER_CREEPS: return [];
          default: return [];
        }
      },
      // Which edge leads to a room next door, numbered as its exit.
      findExitTo: (other: string): number => {
        const found = Object.entries(sim.exitsOf(name)).find(([, room]) => room === other);
        return found ? Number(found[0]) : -2;
      },
      getTerrain: () => ({ get: (x: number, y: number) => (sim.isWall(name, x, y) ? 1 : 0) }),
      createConstructionSite(x: number, y: number, type: string): number {
        // In a room nobody owns only roads and containers can be built.
        const home = sim.owns(name);
        if (!home && type !== "road" && type !== "container") return C.ERR_NOT_OWNER;
        if (x < 1 || x > 48 || y < 1 || y > 48) return C.ERR_INVALID_TARGET;
        const allowed = (C.CONTROLLER_STRUCTURES as Record<string, Record<number, number>>)[type];
        const have = here(sim.structures).filter((s) => s.structureType === type).length + here(sim.sites).filter((s) => s.structureType === type).length;
        const level = first ? sim.controller.level : sim.remoteControllers.get(name)?.level ?? 0;
        if (home && allowed && have >= allowed[level]) return C.ERR_RCL_NOT_ENOUGH;
        if (sim.isWall(name, x, y)) return C.ERR_INVALID_TARGET;
        const there = [...here(sim.structures), ...here(sim.sites)].filter((s) => s.pos.x === x && s.pos.y === y);
        // A rampart goes over another structure, and a road and a
        // container may share a tile; nothing else does.
        // A building may be begun under a rampart that already stands
        // (engine: utils.checkConstructionSite passes ramparts).
        const shares = (a: string, b: string): boolean => (a === "road" && b === "container") || (a === "container" && b === "road") || (b === "rampart" && !sim.sites.some((o) => o.pos.roomName === name && o.pos.x === x && o.pos.y === y));
        if (type === "rampart" ? there.some((s) => s.structureType === "rampart") : there.some((s) => !shares(type, s.structureType))) return C.ERR_INVALID_TARGET;
        sim.sites.push(new SimSite(sim, new SimPos(x, y, name), type));
        return C.OK;
      },
      getEventLog: () => (first ? sim.events : sim.remoteEvents[name] ?? []),
    };
  }

  // Add a neighbouring room. Its name places it on the map: "W23S27" lies
  // to the right of "W24S27". It has a controller nobody owns unless told
  // otherwise.
  addRoom(name: string, opts: { owner?: string; reserver?: string } = {}): void {
    const controller = new SimController(this, new SimPos(25, 5, name));
    controller.my = false;
    controller.level = opts.owner ? 3 : 0;
    controller.owner = opts.owner ? { username: opts.owner } : undefined;
    controller.reservation = opts.reserver ? { username: opts.reserver, ticksToEnd: 3000 } : undefined;
    this.rooms.set(name, this.makeRoom(name, controller));
    this.remoteControllers.set(name, controller);
  }
  remoteControllers = new Map<string, SimController>();
  // Whether we own a room: the home room, or one claimed since.
  owns(room: string): boolean {
    return room === this.roomName || this.remoteControllers.get(room)?.my === true;
  }
  gcl = 1;
  noviceLimit?: number; // rooms the zone allows; unset outside a novice area
  roomOf(name: string): unknown {
    return this.rooms.get(name);
  }
  isWall(room: string, x: number, y: number): boolean {
    if (this.solid) {
      // Sources, minerals and controllers stand in rock.
      const on = (o: { pos: SimPos }): boolean => o.pos.x === x && o.pos.y === y && o.pos.roomName === room;
      if (this.sources.some(on) || this.minerals.some(on) || on(this.controller) || [...this.remoteControllers.values()].some(on)) return true;
      // A border is rock in its corners and wherever no room lies beyond.
      const side = y === 0 ? "1" : x === 49 ? "3" : y === 49 ? "5" : x === 0 ? "7" : undefined;
      if (side && ((x === 0 || x === 49) && (y === 0 || y === 49) || !this.exitsOf(room)[side])) return true;
    }
    return this.walls.has(room === this.roomName ? `${x},${y}` : `${room}:${x},${y}`);
  }
  // Rooms the bot can see: its own, and any with one of its creeps inside.
  visibleRooms(): string[] {
    const names = new Set<string>([this.roomName]);
    for (const [name, controller] of this.remoteControllers) if (controller.my) names.add(name);
    for (const c of this.creeps) if (c.my && !c.spawning && this.rooms.has(c.pos.roomName)) names.add(c.pos.roomName);
    for (const name of this.observed) names.add(name);
    return [...names];
  }
  private static grid(name: string): { x: number; y: number } {
    const m = /^([WE])(\d+)([NS])(\d+)$/.exec(name)!;
    return { x: m[1] === "E" ? Number(m[2]) : -Number(m[2]) - 1, y: m[3] === "S" ? Number(m[4]) : -Number(m[4]) - 1 };
  }
  // Exits of a room, in the game's format: direction (1 top, 3 right,
  // 5 bottom, 7 left) to the neighbouring room's name.
  exitsOf(name: string): Record<string, string> {
    const at = Sim.grid(name);
    const exits: Record<string, string> = {};
    for (const other of this.rooms.keys()) {
      const o = Sim.grid(other);
      const dx = o.x - at.x;
      const dy = o.y - at.y;
      if (Math.abs(dx) + Math.abs(dy) !== 1) continue;
      exits[dy === -1 ? "1" : dx === 1 ? "3" : dy === 1 ? "5" : "7"] = other;
    }
    return exits;
  }
  // The first step from one room toward another: which edge to leave by.
  sideToward(from: string, to: string): { dx: number; dy: number; room: string } | undefined {
    const queue: Array<{ room: string; first?: string }> = [{ room: from }];
    const seen = new Set([from]);
    while (queue.length > 0) {
      const item = queue.shift()!;
      if (item.room === to && item.first) {
        const a = Sim.grid(from);
        const b = Sim.grid(item.first);
        return { dx: b.x - a.x, dy: b.y - a.y, room: item.first };
      }
      for (const next of Object.values(this.exitsOf(item.room))) {
        if (seen.has(next)) continue;
        seen.add(next);
        queue.push({ room: next, first: item.first ?? next });
      }
    }
    return undefined;
  }

  nextId(kind: string): string {
    return `${kind}${++this.ids}`;
  }
  all(): SimObject[] {
    return [...this.creeps, ...this.structures, ...this.sites, ...this.piles.filter((p) => p.amount > 0), ...this.sources, this.controller, ...([...this.remoteControllers.values()] as unknown as SimObject[])];
  }
  energyHolders(room = this.roomName): SimStructure[] {
    return this.structures.filter((s) => (s.structureType === "spawn" || s.structureType === "extension") && s.pos.roomName === room && s.my !== false);
  }
  spend(cost: number, room = this.roomName): void {
    for (const s of this.energyHolders(room)) {
      const take = Math.min(cost, s.store!.energy);
      s.store!.energy -= take;
      cost -= take;
    }
  }
  drop(pos: SimPos, amount: number): void {
    const pile = this.piles.find((p) => p.pos.x === pos.x && p.pos.y === pos.y && p.pos.roomName === pos.roomName && p.amount > 0);
    if (pile) pile.amount += amount;
    else this.piles.push(new SimPile(this, new SimPos(pos.x, pos.y, pos.roomName), amount));
  }
  addSource(x: number, y: number, room = this.roomName): SimSource {
    const source = new SimSource(this, new SimPos(x, y, room));
    if (room !== this.roomName) source.energy = source.energyCapacity = 1500;
    this.sources.push(source);
    this.walls.add(room === this.roomName ? `${x},${y}` : `${room}:${x},${y}`);
    return source;
  }
  addStructure(type: string, x: number, y: number, energy = 0, room = this.roomName): SimStructure {
    const s = new SimStructure(this, new SimPos(x, y, room), type);
    if (s.store) s.store.energy = energy;
    this.structures.push(s);
    return s;
  }
  addCreep(name: string, parts: string[], x: number, y: number, owner = "me", room = this.roomName): SimCreep {
    const creep = new SimCreep(this, name, parts, new SimPos(x, y, room), owner === "me", { username: owner });
    this.creeps.push(creep);
    return creep;
  }

  // Advance the world one tick, after the bot has run.
  // Rooms an observer was pointed at this tick, and those it shows now.
  observing = new Set<string>();
  observed = new Set<string>();
  step(): void {
    // A test that calls a piece of the bot by hand, outside the kernel:
    // the walks it asked for are settled here, as the creep runner does
    // at the end of every tick.
    Mover.settle();
    this.time++;
    this.observed = this.observing;
    this.observing = new Set<string>();
    // The real server turns Memory into text after every tick and parses it
    // afresh before the next, so no object taken from Memory survives a tick.
    (globalThis as unknown as { Memory: unknown }).Memory = JSON.parse(JSON.stringify((globalThis as unknown as { Memory: unknown }).Memory));
    this.events = [];
    this.remoteEvents = {};
    for (const spawn of this.structures.filter((s) => s.structureType === "spawn")) {
      if (spawn.spawning && --spawn.spawning.remainingTime <= 0) {
        const creep = this.creeps.find((c) => c.name === spawn.spawning!.name);
        if (creep && this.solid) {
          // Out onto a free tile beside the spawn; with none, it waits.
          const free = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]
            .map(([dx, dy]) => new SimPos(spawn.pos.x + dx, spawn.pos.y + dy, spawn.pos.roomName))
            .find((t) => !solidShut(this, t.roomName, t.x, t.y) && !this.creeps.some((c) => !c.spawning && c.pos.x === t.x && c.pos.y === t.y && c.pos.roomName === t.roomName));
          if (!free) {
            spawn.spawning.remainingTime = 1;
            this.blockedSpawns++;
            continue;
          }
          creep.pos = free;
        }
        if (creep) creep.spawning = false;
        spawn.spawning = null;
      }
      // A spawn slowly refills itself while the room is nearly empty.
      const held = this.energyHolders(spawn.pos.roomName).reduce((sum, s) => sum + s.store!.energy, 0);
      if (held < 300 && spawn.store!.getFreeCapacity() > 0) spawn.store!.energy++;
    }
    // As in the game's engine (processor/intents/creeps/tick.js): after
    // moving, a creep on an edge tile is put on the facing edge tile of
    // the room beyond. So one that steps onto an exit arrives next door
    // the next tick, and one that then stands still, tired or without
    // orders, is carried straight back.
    if (this.solid) {
      for (const [creep, from] of solidSettle(this, (x, y, room) => new SimPos(x, y, room))) {
        this.moves++;
        creep.tire(from);
      }
    }
    if (this.carriesOverEdges) {
      for (const creep of this.creeps) {
        if (creep.spawning || !creep.my) continue;
        const { x, y, roomName } = creep.pos;
        const side = y === 0 ? "1" : x === 49 ? "3" : y === 49 ? "5" : x === 0 ? "7" : undefined;
        const beyond = side ? this.exitsOf(roomName)[side] : undefined;
        if (!beyond) continue;
        creep.pos = new SimPos(x === 0 ? 49 : x === 49 ? 0 : x, y === 0 ? 49 : y === 49 ? 0 : y, beyond);
        this.carried++;
        // Carried back where it came from on the very next tick: it stood
        // still on the edge, which in the game goes on for good.
        const last = this.lastCarry.get(creep.name);
        if (last && last.from === beyond && this.time - last.at <= 1) this.bounces.push(`${creep.name} (${creep.memory.role ?? "?"}) ${roomName}>${beyond} t=${this.time}`);
        this.lastCarry.set(creep.name, { from: roomName, at: this.time });
      }
    }
    // A rampart loses 300 hits every 100 ticks from the tick it was built.
    for (const s of this.structures) {
      if (s.structureType !== "rampart" || !this.rampartsDecay) continue;
      if (s.nextDecay === undefined) s.nextDecay = this.time + C.RAMPART_DECAY_TIME - 1;
      else if (this.time >= s.nextDecay) {
        s.hits -= C.RAMPART_DECAY_AMOUNT;
        s.nextDecay = this.time + C.RAMPART_DECAY_TIME;
      }
    }
    for (const creep of this.creeps) if (!creep.spawning) creep.ticksToLive--;
    for (const creep of this.creeps) creep.rest();
    this.creeps = this.creeps.filter((c) => c.ticksToLive > 0 && c.hits > 0);
    // Containers in rooms nobody owns wear out fast.
    if (this.time % C.CONTAINER_DECAY_TIME === 0) {
      for (const box of this.structures) {
        if (box.structureType === "container" && !this.owns(box.pos.roomName)) box.hits -= C.CONTAINER_DECAY;
      }
      this.structures = this.structures.filter((s) => s.hits > 0);
    }
    this.structures = this.structures.filter((s) => s.hits > 0);
    for (const s of this.structures) if (s.cooldown > 0) s.cooldown--;
    for (const pile of this.piles) pile.amount -= Math.ceil(pile.amount / 1000);
    this.piles = this.piles.filter((p) => p.amount > 0);
    // A reservation runs down by one a tick; a source in a room reserved
    // by its harvester's owner refills to the full amount.
    for (const controller of this.remoteControllers.values()) {
      if (controller.reservation && --controller.reservation.ticksToEnd <= 0) delete controller.reservation;
    }
    if (this.time % 300 === 0) {
      for (const source of this.sources) {
        const remote = this.remoteControllers.get(source.pos.roomName);
        if (remote) source.energyCapacity = remote.my || remote.reservation?.username === "me" ? C.SOURCE_ENERGY_CAPACITY : C.SOURCE_ENERGY_NEUTRAL_CAPACITY;
        source.energy = source.energyCapacity;
      }
    }
    for (const site of this.sites.filter((s) => s.progress >= s.progressTotal)) {
      this.addStructure(site.structureType, site.pos.x, site.pos.y, 0, site.pos.roomName);
    }
    this.sites = this.sites.filter((s) => s.progress < s.progressTotal);
    this.controller.ticksToDowngrade--;
  }
}
