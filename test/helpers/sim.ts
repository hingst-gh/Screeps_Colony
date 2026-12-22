// A small stand-in for the Screeps world, enough to run the whole bot for
// thousands of ticks in a test. It models one room: terrain, sources, a
// controller, a spawn, structures, construction and creeps that dig, carry,
// build and upgrade. Movement is simplified (one tile per tick, straight at
// the target, no collisions or fatigue), so timings are optimistic, but the
// bot's decisions are exercised for real.

import { RoomView } from "../../src/world/RoomView";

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
  FIND_SOURCES: 105,
  FIND_DROPPED_RESOURCES: 106,
  FIND_STRUCTURES: 107,
  FIND_CONSTRUCTION_SITES: 111,
  FIND_MY_CONSTRUCTION_SITES: 114,
  FIND_HOSTILE_CREEPS: 103,
  FIND_MY_CREEPS: 102,
  FIND_MINERALS: 116,
  FIND_TOMBSTONES: 118,
  FIND_RUINS: 123,
  LOOK_CREEPS: "creep",
  RESOURCE_ENERGY: "energy",
  TERRAIN_MASK_WALL: 1,
  STRUCTURE_SPAWN: "spawn",
  STRUCTURE_EXTENSION: "extension",
  STRUCTURE_TOWER: "tower",
  STRUCTURE_CONTAINER: "container",
  STRUCTURE_ROAD: "road",
  STRUCTURE_RAMPART: "rampart",
  STRUCTURE_STORAGE: "storage",
  EVENT_ATTACK: 1,
  EVENT_ATTACK_CONTROLLER: 3,
  EVENT_ATTACK_TYPE_HIT_BACK: 5,
  BODYPART_COST: { work: 100, carry: 50, move: 50, attack: 80, ranged_attack: 150, heal: 250, tough: 10, claim: 600 },
  CONTROLLER_STRUCTURES: {
    extension: { 0: 0, 1: 0, 2: 5, 3: 10, 4: 20, 5: 30, 6: 40, 7: 50, 8: 60 },
    tower: { 0: 0, 1: 0, 2: 0, 3: 1, 4: 1, 5: 2, 6: 2, 7: 3, 8: 6 },
  },
};
const LEVEL_PROGRESS: Record<number, number> = { 1: 200, 2: 45000, 3: 135000, 4: 405000 };
const SITE_COST: Record<string, number> = { extension: 3000, container: 5000, tower: 5000, spawn: 15000, road: 300, rampart: 1 };
const STORE_CAPACITY: Record<string, number> = { spawn: 300, extension: 50, tower: 1000, container: 2000 };
const HITS: Record<string, number> = { spawn: 5000, extension: 1000, tower: 3000, container: 250000, road: 5000 };

export class SimPos {
  constructor(
    public x: number,
    public y: number,
    public roomName: string,
  ) {}
  rangeTo(other: { x: number; y: number } | { pos: SimPos }): number {
    const p = "pos" in other ? other.pos : other;
    return Math.max(Math.abs(this.x - p.x), Math.abs(this.y - p.y));
  }
  getRangeTo(other: { x: number; y: number } | { pos: SimPos }): number {
    return this.rangeTo(other);
  }
  isNearTo(other: { x: number; y: number } | { pos: SimPos }): boolean {
    return this.rangeTo(other) <= 1;
  }
  lookFor(_type: string): unknown[] {
    return Sim.current!.creeps.filter((c) => c.pos.x === this.x && c.pos.y === this.y);
  }
}

function makeStore(capacity: number, energy = 0) {
  const store = {
    energy,
    getCapacity: () => capacity,
    getFreeCapacity: () => capacity - store.energy,
    getUsedCapacity: () => store.energy,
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
  room: unknown;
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
    this.room = sim.room;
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
  moveTo(target: SimPos | { pos: SimPos }, _opts?: unknown): number {
    const p = "pos" in target ? target.pos : target;
    const dx = Math.sign(p.x - this.pos.x);
    const dy = Math.sign(p.y - this.pos.y);
    if (!this.sim.collisions) {
      this.pos = new SimPos(this.pos.x + dx, this.pos.y + dy, this.pos.roomName);
      this.sim.moves++;
      return C.OK;
    }
    // With collisions on: straight at the target, or a step to either side
    // of that, whichever is first free of walls and other creeps.
    const steps = dx !== 0 && dy !== 0 ? [[dx, dy], [dx, 0], [0, dy]] : dx !== 0 ? [[dx, 0], [dx, 1], [dx, -1]] : [[0, dy], [1, dy], [-1, dy]];
    for (const [sx, sy] of steps) {
      const x = this.pos.x + sx;
      const y = this.pos.y + sy;
      if (this.sim.walls.has(`${x},${y}`)) continue;
      if (this.sim.creeps.some((c) => c !== this && !c.spawning && c.pos.x === x && c.pos.y === y)) continue;
      this.pos = new SimPos(x, y, this.pos.roomName);
      this.sim.moves++;
      break;
    }
    return C.OK;
  }
  attack(target: SimCreep): number {
    if (this.count("attack") === 0) return C.ERR_INVALID_ARGS;
    if (!this.pos.isNearTo(target)) return C.ERR_NOT_IN_RANGE;
    target.hits -= this.count("attack") * 30;
    this.sim.attacks.push(`${this.name}>${target.name}`);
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
    if (source.energy === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    const amount = Math.min(source.energy, this.count("work") * 2);
    source.energy -= amount;
    this.sim.harvested += amount;
    const kept = Math.min(amount, this.store.getFreeCapacity());
    this.store.energy += kept;
    const spill = amount - kept;
    if (spill > 0) {
      const box = this.sim.structures.find((s) => s.structureType === "container" && s.pos.x === this.pos.x && s.pos.y === this.pos.y);
      if (box) box.store!.energy = Math.min(box.store!.getCapacity(), box.store!.energy + spill);
      else this.sim.drop(this.pos, spill);
    }
    return C.OK;
  }
  transfer(target: SimStructure, _resource: string): number {
    if (this.store.energy === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    if (!this.pos.isNearTo(target)) return C.ERR_NOT_IN_RANGE;
    const amount = Math.min(this.store.energy, target.store!.getFreeCapacity());
    if (amount === 0) return C.ERR_FULL;
    target.store!.energy += amount;
    this.store.energy -= amount;
    return C.OK;
  }
  withdraw(target: SimStructure, _resource: string): number {
    if (!this.pos.isNearTo(target)) return C.ERR_NOT_IN_RANGE;
    const amount = Math.min(target.store!.energy, this.store.getFreeCapacity());
    if (amount === 0) return C.ERR_NOT_ENOUGH_RESOURCES;
    target.store!.energy -= amount;
    this.store.energy += amount;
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
    const amount = Math.min(this.store.energy, this.count("work") * 5, site.progressTotal - site.progress);
    site.progress += amount;
    this.store.energy -= amount;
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
  constructor(sim: Sim, public pos: SimPos, public structureType: string) {
    this.id = sim.nextId("site");
    this.progressTotal = SITE_COST[structureType] ?? 3000;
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
  shots: string[] = [];
  constructor(private sim: Sim, public pos: SimPos, public structureType: string) {
    this.id = sim.nextId(structureType);
    this.hitsMax = this.hits = HITS[structureType] ?? 1000;
    if (structureType === "rampart") {
      this.hits = 1;
      this.hitsMax = 300000;
    }
    if (STORE_CAPACITY[structureType]) this.store = makeStore(STORE_CAPACITY[structureType]);
    if (structureType !== "container" && structureType !== "road") {
      this.my = true;
      this.owner = { username: "me" };
    }
    if (structureType === "spawn") this.name = `Spawn${sim.structures.filter((s) => s.structureType === "spawn").length + 1}`;
  }
  spawnCreep(body: string[], name: string, opts: { memory: CreepMemory }): number {
    if (this.spawning) return C.ERR_BUSY;
    if (this.sim.creeps.some((c) => c.name === name)) return C.ERR_NAME_EXISTS;
    if (body.length === 0) return C.ERR_INVALID_ARGS;
    const cost = body.reduce((sum, p) => sum + (C.BODYPART_COST as Record<string, number>)[p], 0);
    if (cost > this.sim.room.energyAvailable) return C.ERR_NOT_ENOUGH_ENERGY;
    this.sim.spend(cost);
    const creep = new SimCreep(this.sim, name, body, new SimPos(this.pos.x, this.pos.y + 1, this.pos.roomName));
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
  structureType = "controller";
  constructor(sim: Sim, public pos: SimPos) {
    this.id = sim.nextId("controller");
  }
  get progressTotal(): number {
    return LEVEL_PROGRESS[this.level] ?? 1000000;
  }
  addProgress(amount: number): void {
    this.progress += amount;
    this.ticksToDowngrade = Math.min(20000, this.ticksToDowngrade + 100);
    if (this.progress >= this.progressTotal) {
      this.progress -= this.progressTotal;
      this.level++;
    }
  }
  activateSafeMode(): number {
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
  sources: SimSource[] = [];
  events: unknown[] = [];
  logs: string[] = [];
  notifications: string[] = [];
  spawned: string[] = [];
  harvested = 0;
  upgraded = 0;
  moves = 0;
  walls = new Set<string>();
  attacks: string[] = [];
  collisions = false; // when true, creeps cannot share a tile or enter walls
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
    const sim = this;
    this.controller = new SimController(this, new SimPos(40, 10, roomName));
    this.room = {
      name: roomName,
      controller: this.controller,
      get energyAvailable() {
        return sim.energyHolders().reduce((sum, s) => sum + s.store!.energy, 0);
      },
      get energyCapacityAvailable() {
        return sim.energyHolders().reduce((sum, s) => sum + s.store!.getCapacity(), 0);
      },
      find(type: number): unknown[] {
        switch (type) {
          case C.FIND_SOURCES: return [...sim.sources];
          case C.FIND_STRUCTURES: return [...sim.structures];
          case C.FIND_CONSTRUCTION_SITES:
          case C.FIND_MY_CONSTRUCTION_SITES: return [...sim.sites];
          case C.FIND_DROPPED_RESOURCES: return sim.piles.filter((p) => p.amount > 0);
          case C.FIND_HOSTILE_CREEPS: return sim.creeps.filter((c) => !c.my);
          case C.FIND_MY_CREEPS: return sim.creeps.filter((c) => c.my);
          default: return [];
        }
      },
      getTerrain: () => ({ get: (x: number, y: number) => (sim.walls.has(`${x},${y}`) ? 1 : 0) }),
      createConstructionSite(x: number, y: number, type: string): number {
        const allowed = (C.CONTROLLER_STRUCTURES as Record<string, Record<number, number>>)[type];
        const have = sim.structures.filter((s) => s.structureType === type).length + sim.sites.filter((s) => s.structureType === type).length;
        if (allowed && have >= allowed[sim.controller.level]) return C.ERR_RCL_NOT_ENOUGH;
        if (sim.walls.has(`${x},${y}`)) return C.ERR_INVALID_TARGET;
        const here = [...sim.structures, ...sim.sites].filter((s) => s.pos.x === x && s.pos.y === y);
        // A rampart goes over another structure; nothing else shares a tile.
        if (type === "rampart" ? here.some((s) => s.structureType === "rampart") : here.length > 0) return C.ERR_INVALID_TARGET;
        sim.sites.push(new SimSite(sim, new SimPos(x, y, roomName), type));
        return C.OK;
      },
      getEventLog: () => sim.events,
    };

    const g = globalThis as unknown as Record<string, unknown>;
    Object.assign(g, C);
    g.RoomPosition = SimPos;
    g.Memory = memory;
    g.global = g;
    g.console = { ...console, log: (...args: unknown[]) => sim.logs.push(args.join(" ")) };
    g.Game = {
      get time() { return sim.time; },
      cpu: { limit: 60, bucket: 8000, getUsed: () => sim.cpuUsed },
      get creeps() {
        const map: Record<string, SimCreep> = {};
        for (const c of sim.creeps) if (c.my) map[c.name] = c;
        return map;
      },
      get rooms() { return { [roomName]: sim.room }; },
      map: { getRoomLinearDistance: () => 1 },
      notify: (message: string) => sim.notifications.push(message),
      getObjectById: (id: string) => sim.all().find((o) => o.id === id) ?? null,
    };
  }

  nextId(kind: string): string {
    return `${kind}${++this.ids}`;
  }
  all(): SimObject[] {
    return [...this.creeps, ...this.structures, ...this.sites, ...this.piles.filter((p) => p.amount > 0), ...this.sources, this.controller];
  }
  energyHolders(): SimStructure[] {
    return this.structures.filter((s) => s.structureType === "spawn" || s.structureType === "extension");
  }
  spend(cost: number): void {
    for (const s of this.energyHolders()) {
      const take = Math.min(cost, s.store!.energy);
      s.store!.energy -= take;
      cost -= take;
    }
  }
  drop(pos: SimPos, amount: number): void {
    const pile = this.piles.find((p) => p.pos.x === pos.x && p.pos.y === pos.y && p.amount > 0);
    if (pile) pile.amount += amount;
    else this.piles.push(new SimPile(this, new SimPos(pos.x, pos.y, pos.roomName), amount));
  }
  addSource(x: number, y: number): SimSource {
    const source = new SimSource(this, new SimPos(x, y, this.roomName));
    this.sources.push(source);
    this.walls.add(`${x},${y}`);
    return source;
  }
  addStructure(type: string, x: number, y: number, energy = 0): SimStructure {
    const s = new SimStructure(this, new SimPos(x, y, this.roomName), type);
    if (s.store) s.store.energy = energy;
    this.structures.push(s);
    return s;
  }
  addCreep(name: string, parts: string[], x: number, y: number, owner = "me"): SimCreep {
    const creep = new SimCreep(this, name, parts, new SimPos(x, y, this.roomName), owner === "me", { username: owner });
    this.creeps.push(creep);
    return creep;
  }

  // Advance the world one tick, after the bot has run.
  step(): void {
    this.time++;
    // The real server turns Memory into text after every tick and parses it
    // afresh before the next, so no object taken from Memory survives a tick.
    (globalThis as unknown as { Memory: unknown }).Memory = JSON.parse(JSON.stringify((globalThis as unknown as { Memory: unknown }).Memory));
    this.events = [];
    for (const spawn of this.structures.filter((s) => s.structureType === "spawn")) {
      if (spawn.spawning && --spawn.spawning.remainingTime <= 0) {
        const creep = this.creeps.find((c) => c.name === spawn.spawning!.name);
        if (creep) creep.spawning = false;
        spawn.spawning = null;
      }
      // A spawn slowly refills itself while the room is nearly empty.
      if (this.room.energyAvailable < 300 && spawn.store!.getFreeCapacity() > 0) spawn.store!.energy++;
    }
    for (const creep of this.creeps) if (!creep.spawning) creep.ticksToLive--;
    this.creeps = this.creeps.filter((c) => c.ticksToLive > 0 && c.hits > 0);
    for (const pile of this.piles) pile.amount -= Math.ceil(pile.amount / 1000);
    this.piles = this.piles.filter((p) => p.amount > 0);
    if (this.time % 300 === 0) for (const source of this.sources) source.energy = source.energyCapacity;
    for (const site of this.sites.filter((s) => s.progress >= s.progressTotal)) {
      this.addStructure(site.structureType, site.pos.x, site.pos.y);
    }
    this.sites = this.sites.filter((s) => s.progress < s.progressTotal);
    this.controller.ticksToDowngrade--;
  }
}
