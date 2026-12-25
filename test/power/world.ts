// A hand-made world for the power tests: one room of ours at level 8, a
// highway room with a power bank, and creeps that can hit, heal and carry
// power. The big simulator in helpers/sim.ts knows only energy.
import { Bodies, BodyKind } from "../../src/creeps/Bodies";
import { KernelApi } from "../../src/kernel/Process";
import { ProcessRecord } from "../../src/kernel/ProcessRecord";
import { RoomView } from "../../src/world/RoomView";
import { SafeRoute } from "../../src/world/SafeRoute";

const C: Record<string, unknown> = {
  OK: 0,
  ERR_NOT_ENOUGH_RESOURCES: -6,
  ERR_INVALID_TARGET: -7,
  ERR_FULL: -8,
  ERR_NOT_IN_RANGE: -9,
  ERR_TIRED: -11,
  FIND_MY_CREEPS: 102,
  FIND_HOSTILE_CREEPS: 103,
  FIND_SOURCES: 105,
  FIND_DROPPED_RESOURCES: 106,
  FIND_STRUCTURES: 107,
  FIND_CONSTRUCTION_SITES: 111,
  FIND_MINERALS: 116,
  FIND_TOMBSTONES: 118,
  FIND_DEPOSITS: 122,
  FIND_RUINS: 123,
  LOOK_CREEPS: "creep",
  RESOURCE_ENERGY: "energy",
  RESOURCE_POWER: "power",
  RESOURCE_OPS: "ops",
  TERRAIN_MASK_WALL: 1,
  STRUCTURE_SPAWN: "spawn",
  STRUCTURE_TOWER: "tower",
  STRUCTURE_STORAGE: "storage",
  STRUCTURE_TERMINAL: "terminal",
  STRUCTURE_KEEPER_LAIR: "keeperLair",
  STRUCTURE_INVADER_CORE: "invaderCore",
  STRUCTURE_RAMPART: "rampart",
  STRUCTURE_EXTENSION: "extension",
  STRUCTURE_LAB: "lab",
  ATTACK: "attack",
  RANGED_ATTACK: "ranged_attack",
  HEAL: "heal",
  WORK: "work",
  CARRY: "carry",
  CLAIM: "claim",
  CREEP_LIFE_TIME: 1500,
  EVENT_ATTACK: 1,
  EVENT_ATTACK_CONTROLLER: 3,
  EVENT_ATTACK_TYPE_HIT_BACK: 5,
  MOVE: "move",
  TOUGH: "tough",
};

export class Pos {
  constructor(public x: number, public y: number, public roomName: string) {}
  getRangeTo(a: number | { x: number; y: number; roomName?: string } | { pos: Pos }, b?: number): number {
    const p = typeof a === "number" ? { x: a, y: b as number, roomName: this.roomName } : "pos" in a ? a.pos : a;
    if (p.roomName !== undefined && p.roomName !== this.roomName) return Infinity;
    return Math.max(Math.abs(p.x - this.x), Math.abs(p.y - this.y));
  }
  lookFor(): unknown[] {
    return [];
  }
}

export class Store {
  [resource: string]: unknown;
  constructor(private cap: number, contents: Record<string, number> = {}) {
    Object.assign(this, contents);
  }
  private total(): number {
    return Object.entries(this).reduce((sum, [k, v]) => (k === "cap" || typeof v !== "number" ? sum : sum + v), 0);
  }
  getUsedCapacity(resource?: string): number {
    return resource ? ((this[resource] as number | undefined) ?? 0) : this.total();
  }
  getFreeCapacity(): number {
    return this.cap - this.total();
  }
  getCapacity(): number {
    return this.cap;
  }
  add(resource: string, amount: number): void {
    this[resource] = ((this[resource] as number | undefined) ?? 0) + amount;
    if (this[resource] === 0) delete this[resource];
  }
}

export class Thing {
  id: string;
  my = true;
  hits = 1000;
  hitsMax = 1000;
  store: Store;
  ticksToDecay = 0;
  effects: Array<{ effect: number; ticksRemaining: number; level?: number }> = [];
  constructor(public world: World, public structureType: string, public pos: Pos, capacity = 0, contents: Record<string, number> = {}) {
    this.id = `${structureType}${world.things.length}`;
    this.store = new Store(capacity, contents);
    world.things.push(this);
  }
  get power(): number {
    return this.store.getUsedCapacity("power");
  }
  get room(): unknown {
    return this.world.room(this.pos.roomName);
  }
  processPower(): number {
    if (this.store.getUsedCapacity("power") < 1 || this.store.getUsedCapacity("energy") < 50) return -6;
    this.store.add("power", -1);
    this.store.add("energy", -50);
    this.world.processed++;
    return 0;
  }
}

export class Pile {
  id: string;
  resourceType = "power";
  constructor(public world: World, public pos: Pos, public amount: number) {
    this.id = `pile${world.piles.length}`;
  }
}
export class Ruin {
  id = "ruin";
  store: Store;
  constructor(public pos: Pos, power: number, public ticksToDecay: number) {
    this.store = new Store(power, { power });
  }
}

export class FakeCreep {
  id: string;
  my = true;
  owner: { username: string };
  memory: CreepMemory;
  body: Array<{ type: string; hits: number }>;
  hits: number;
  hitsMax: number;
  ticksToLive = 1500;
  spawning = false;
  store: Store;
  walk = 0; // ticks left of a walk between rooms
  constructor(public world: World, public name: string, parts: string[], public pos: Pos, memory: CreepMemory = {}, owner = "me") {
    this.id = name;
    this.owner = { username: owner };
    this.memory = memory;
    this.body = parts.map((type) => ({ type, hits: 100 }));
    this.hits = this.hitsMax = parts.length * 100;
    this.store = new Store(parts.filter((p) => p === "carry").length * 50);
  }
  get room(): unknown {
    return this.world.room(this.pos.roomName);
  }
  private count(type: string): number {
    return this.body.filter((p) => p.type === type).length;
  }
  moveTo(target: Pos | { pos: Pos }, opts: { range?: number } = {}): number {
    const to = "pos" in target ? target.pos : target;
    if (to.roomName !== this.pos.roomName || this.pos.getRangeTo(to) <= (opts.range ?? 1)) return 0;
    this.pos = new Pos(this.pos.x + Math.sign(to.x - this.pos.x), this.pos.y + Math.sign(to.y - this.pos.y), this.pos.roomName);
    return 0;
  }
  attack(target: Thing): number {
    if (this.pos.getRangeTo(target) > 1) return -9;
    const damage = this.count("attack") * 30;
    target.hits -= damage;
    if (target.structureType === "powerBank") this.hits -= damage * 0.5;
    this.world.blows++;
    return 0;
  }
  heal(target: FakeCreep): number {
    if (this.pos.getRangeTo(target) > 1) return -9;
    target.hits = Math.min(target.hitsMax, target.hits + this.count("heal") * 12);
    return 0;
  }
  rangedHeal(target: FakeCreep): number {
    if (this.pos.getRangeTo(target) > 3) return -9;
    target.hits = Math.min(target.hitsMax, target.hits + this.count("heal") * 4);
    return 0;
  }
  withdraw(from: { pos: Pos; store: Store }, resource: string): number {
    if (this.pos.getRangeTo(from) > 1) return -9;
    const amount = Math.min(from.store.getUsedCapacity(resource), this.store.getFreeCapacity());
    if (amount <= 0) return -6;
    from.store.add(resource, -amount);
    this.store.add(resource, amount);
    return 0;
  }
  pickup(pile: Pile): number {
    if (this.pos.getRangeTo(pile) > 1) return -9;
    const amount = Math.min(pile.amount, this.store.getFreeCapacity());
    pile.amount -= amount;
    this.store.add(pile.resourceType, amount);
    return 0;
  }
  transfer(to: { pos: Pos; store: Store }, resource: string): number {
    if (this.pos.getRangeTo(to) > 1) return -9;
    const amount = this.store.getUsedCapacity(resource);
    if (amount <= 0) return -6;
    to.store.add(resource, amount);
    this.store.add(resource, -amount);
    return 0;
  }
  suicide(): number {
    this.world.creeps = this.world.creeps.filter((c) => c !== this);
    return 0;
  }
}

export class World {
  time = 1000;
  things: Thing[] = [];
  creeps: FakeCreep[] = [];
  piles: Pile[] = [];
  ruins: Ruin[] = [];
  processed = 0;
  blows = 0;
  walkTicks = 60; // a walk between the two rooms
  spawnEnergy = 12900;
  lowEnergy = false;
  private spawnBusy = 0;
  private made = 0;
  storage: Thing;
  terminal: Thing;
  decisions: string[] = [];
  controller: { my: boolean; level: number; pos: Pos; isPowerEnabled: boolean };
  sources: Array<{ id: string; pos: Pos; effects: Thing["effects"] }> = [];
  operators: Operator[] = [];
  gpl = { level: 0, progress: 0, progressTotal: 1000 };
  private records = new Map<number, ProcessRecord>();

  constructor(readonly home = "W29S22", readonly level = 8) {
    RoomView.forgetTerrain();
    SafeRoute.forget();
    const g = globalThis as unknown as Record<string, unknown>;
    Object.assign(g, C);
    g.RoomPosition = Pos;
    g.Memory = {};
    this.controller = { my: true, level, pos: new Pos(40, 10, home), isPowerEnabled: false };
    this.storage = new Thing(this, "storage", new Pos(25, 25, home), 1000000, { energy: 500000 });
    this.terminal = new Thing(this, "terminal", new Pos(27, 25, home), 300000, { energy: 20000 });
    this.publish();
  }

  room(name: string): unknown {
    const world = this;
    const mine = name === this.home;
    const here = <T extends { pos: Pos }>(list: T[]): T[] => list.filter((o) => o.pos.roomName === name);
    return {
      name,
      controller: mine ? this.controller : undefined,
      storage: mine ? this.storage : undefined,
      terminal: mine ? this.terminal : undefined,
      energyAvailable: this.lowEnergy ? Math.floor(this.spawnEnergy / 10) : this.spawnEnergy,
      energyCapacityAvailable: this.spawnEnergy,
      getTerrain: () => ({ get: () => 0 }),
      getEventLog: () => [],
      find(type: number): unknown[] {
        if (type === 107) return here(world.things);
        if (type === 102) return here(world.creeps).filter((c) => c.my);
        if (type === 103) return here(world.creeps).filter((c) => !c.my);
        if (type === 106) return here(world.piles).filter((p) => p.amount > 0);
        if (type === 123) return here(world.ruins);
        if (type === 105) return here(world.sources);
        return [];
      },
    };
  }

  // Put the world where the bot looks for it.
  publish(): void {
    const g = globalThis as unknown as Record<string, unknown>;
    const rooms: Record<string, unknown> = { [this.home]: this.room(this.home) };
    for (const creep of this.creeps) if (creep.my) rooms[creep.pos.roomName] ??= this.room(creep.pos.roomName);
    const creeps: Record<string, FakeCreep> = {};
    for (const creep of this.creeps) if (creep.my) creeps[creep.name] = creep;
    const byId = new Map<string, unknown>();
    for (const o of [...this.things, ...this.creeps, ...this.piles, ...this.sources]) byId.set(o.id, o);
    const powerCreeps: Record<string, Operator> = {};
    for (const op of this.operators) powerCreeps[op.name] = op;
    g.PowerCreep = {
      create: (name: string) => {
        if (this.operators.some((o) => o.name === name)) return -3;
        this.operators.push(new Operator(this, name));
        return 0;
      },
    };
    g.Game = {
      time: this.time,
      rooms,
      creeps,
      spawns: {},
      cpu: { bucket: 10000, limit: 100, getUsed: () => 0 },
      getObjectById: (id: string) => byId.get(id) ?? null,
      powerCreeps,
      gpl: this.gpl,
      map: { describeExits: () => ({}), getRoomStatus: () => ({ status: "normal" }), findRoute: () => [], getRoomLinearDistance: () => 1 },
      ...this.extra,
    };
  }
  extra: Record<string, unknown> = {};

  record(type: string, label: string, state: Record<string, unknown> = {}): ProcessRecord {
    const record: ProcessRecord = { pid: this.records.size + 1, type, parent: null, priority: "normal", label, state: { room: this.home, ...state }, sleepUntil: 0, lastRun: 0, crashes: 0, skipped: 0 };
    this.records.set(record.pid, record);
    return record;
  }
  get kernel(): KernelApi {
    return {
      table: { get: (pid: number) => this.records.get(pid) } as unknown as KernelApi["table"],
      recordDecision: (_pid, text) => this.decisions.push(text),
      decisionsFor: () => this.decisions,
      forget: () => undefined,
    };
  }

  addBank(room: string, x: number, y: number, power: number, decay = 5000): Thing {
    const bank = new Thing(this, "powerBank", new Pos(x, y, room), power, { power });
    bank.my = false;
    bank.hits = bank.hitsMax = 2000000;
    bank.ticksToDecay = decay;
    return bank;
  }
  addCreep(name: string, parts: string[], x: number, y: number, room: string, memory: CreepMemory = {}, owner = "me"): FakeCreep {
    const creep = new FakeCreep(this, name, parts, new Pos(x, y, room), memory, owner);
    creep.my = owner === "me";
    this.creeps.push(creep);
    return creep;
  }

  // One tick of the world, after the bot has given its orders.
  step(spawn = true): void {
    // The spawn makes what the colony asked for, one creep at a time.
    const wishes = Object.values((Memory.colonies?.[this.home]?.spawn ?? {}) as Record<string, SpawnRequest>).sort((a, b) => b.priority - a.priority);
    if (spawn && this.spawnBusy > 0) this.spawnBusy--;
    if (spawn && this.spawnBusy === 0) {
      for (const wish of wishes) {
        if (this.time - wish.tick > 5) continue;
        const alive = this.creeps.filter((c) => c.memory.role === wish.role && c.ticksToLive > (wish.lead ?? 0)).length;
        if (alive >= wish.want) continue;
        const body = Bodies.build(wish.kind as BodyKind, this.spawnEnergy);
        this.addCreep(`${wish.role}${++this.made}`, body, 24, 24, this.home, { colony: this.home, role: wish.role, req: wish.key });
        this.storage.store.add("energy", -Bodies.cost(body as BodyPartConstant[]));
        this.spawnBusy = body.length * 3;
        break;
      }
    }
    // Walks between rooms, as the creep runner would carry them out.
    for (const creep of this.creeps) {
      const task = creep.memory.task;
      if (task?.t !== "travel" || !task.room) continue;
      if (creep.pos.roomName === task.room) {
        delete creep.memory.task;
        continue;
      }
      if (creep.walk === 0) creep.walk = this.walkTicks;
      if (--creep.walk === 0) {
        creep.pos = new Pos(Math.min(46, (task.x ?? 25) + 3), task.y ?? 25, task.room);
        delete creep.memory.task;
      }
    }
    for (const creep of [...this.creeps]) if (--creep.ticksToLive <= 0) creep.suicide();
    for (const op of this.operators) op.age();
    for (const o of [...this.things, ...this.sources]) {
      for (const e of o.effects) e.ticksRemaining--;
      o.effects = o.effects.filter((e) => e.ticksRemaining > 0);
    }
    for (const bank of this.things.filter((t) => t.structureType === "powerBank")) {
      bank.ticksToDecay--;
      if (bank.hits <= 0) this.ruins.push(new Ruin(bank.pos, bank.power, 10));
      if (bank.hits <= 0 || bank.ticksToDecay <= 0) this.things = this.things.filter((t) => t !== bank);
    }
    for (const ruin of [...this.ruins]) {
      if (--ruin.ticksToDecay > 0) continue;
      this.ruins = this.ruins.filter((r) => r !== ruin);
      const left = ruin.store.getUsedCapacity("power");
      if (left > 0) this.piles.push(new Pile(this, ruin.pos, left));
    }
    this.time++;
    this.publish();
  }
}

const OPS_MADE = [1, 2, 4, 6, 8];
const COOLDOWN: Record<number, number> = { 1: 50, 2: 300, 3: 10, 4: 800, 5: 50, 6: 50, 13: 100, 16: 800, 17: 5 };
const DURATION: Record<number, number> = { 2: 1000, 3: 100, 4: 1000, 5: 1000, 13: 300, 16: 1000, 17: 1 };
const COST: Record<number, number> = { 2: 100, 3: 10, 4: 100, 5: 10, 6: 2, 16: 200, 17: 5 };

// A power creep of ours, as far as the bot uses one.
export class Operator {
  id: string;
  level = 0;
  powers: { [power: number]: { level: number; cooldown: number } } = {};
  ticksToLive: number | undefined;
  spawnCooldownTime: number | undefined;
  pos = new Pos(0, 0, "");
  store = new Store(100);
  used: Array<{ power: number; target?: string; tick: number }> = [];
  renewed = 0;
  constructor(public world: World, public name: string) {
    this.id = name;
  }
  get room(): unknown {
    return this.ticksToLive === undefined ? undefined : this.world.room(this.pos.roomName);
  }
  upgrade(power: number): number {
    const now = this.powers[power]?.level ?? 0;
    this.powers[power] = { level: now + 1, cooldown: 0 };
    this.level++;
    this.store = new Store(100 * (this.level + 1), { ops: this.store.getUsedCapacity("ops") });
    return 0;
  }
  spawn(at: Thing): number {
    this.pos = new Pos(at.pos.x + 1, at.pos.y, at.pos.roomName);
    this.ticksToLive = 5000;
    return 0;
  }
  renew(at: Thing): number {
    if (this.pos.getRangeTo(at) > 1) return -9;
    this.ticksToLive = 5000;
    this.renewed++;
    return 0;
  }
  enableRoom(controller: { pos: Pos; isPowerEnabled: boolean }): number {
    if (this.pos.getRangeTo(controller) > 1) return -9;
    controller.isPowerEnabled = true;
    return 0;
  }
  moveTo(target: Pos | { pos: Pos }, opts: { range?: number } = {}): number {
    const to = "pos" in target ? target.pos : target;
    if (this.pos.getRangeTo(to) <= (opts.range ?? 1)) return 0;
    this.pos = new Pos(this.pos.x + Math.sign(to.x - this.pos.x), this.pos.y + Math.sign(to.y - this.pos.y), this.pos.roomName);
    return 0;
  }
  usePower(power: number, target?: { id: string; pos: Pos; effects: Thing["effects"] }): number {
    const mine = this.powers[power];
    if (!mine || mine.level === 0) return -10;
    if (!this.world.controller.isPowerEnabled) return -10;
    if (mine.cooldown > 0) return -11;
    const cost = COST[power] ?? 0;
    if (this.store.getUsedCapacity("ops") < cost) return -6;
    if (target && this.pos.getRangeTo(target) > 3) return -9;
    this.store.add("ops", -cost);
    if (power === 1) this.store.add("ops", Math.min(OPS_MADE[mine.level - 1], this.store.getFreeCapacity()));
    if (target && DURATION[power]) target.effects.push({ effect: power, ticksRemaining: DURATION[power], level: mine.level });
    mine.cooldown = COOLDOWN[power] ?? 0;
    this.used.push({ power, target: target?.id, tick: this.world.time });
    return 0;
  }
  transfer(to: { pos: Pos; store: Store }, resource: string, amount: number): number {
    if (this.pos.getRangeTo(to) > 1) return -9;
    to.store.add(resource, amount);
    this.store.add(resource, -amount);
    return 0;
  }
  withdraw(from: { pos: Pos; store: Store }, resource: string, amount: number): number {
    if (this.pos.getRangeTo(from) > 1) return -9;
    from.store.add(resource, -amount);
    this.store.add(resource, amount);
    return 0;
  }
  age(): void {
    for (const p of Object.values(this.powers)) if (p.cooldown > 0) p.cooldown--;
    if (this.ticksToLive !== undefined && --this.ticksToLive <= 0) {
      this.ticksToLive = undefined;
      this.spawnCooldownTime = Date.now() + 8 * 3600 * 1000;
    }
  }
}
