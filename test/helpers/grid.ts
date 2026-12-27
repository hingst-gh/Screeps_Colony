// A small world for testing how creeps walk. Unlike the big simulator
// (sim.ts) it has what movement depends on in the game: a real path
// search over terrain and cost maps, creeps that block each other, move
// orders settled together at the end of the tick the way the game does
// it (two creeps may trade places, a creep may follow one that leaves),
// fatigue by body and ground, and exits that carry a creep to the next
// room. It has no economy: tests drive the creeps themselves.
//
// Rooms are drawn as text, one character a tile:
//   #  wall     ~  swamp     =  road     .  plain
// A drawing smaller than 50 by 50 sits in the top-left corner; the rest
// of the room is wall. Rooms with names side by side on the world map
// (W2N1, W1N1) are joined along their shared edge.

import { WorldPos } from "../../src/world/WorldPos";

const C = {
  OK: 0, ERR_NOT_OWNER: -1, ERR_NO_PATH: -2, ERR_BUSY: -4, ERR_NOT_FOUND: -5, ERR_INVALID_TARGET: -7, ERR_NOT_IN_RANGE: -9, ERR_INVALID_ARGS: -10, ERR_TIRED: -11,
  MOVE: "move", WORK: "work", CARRY: "carry", ATTACK: "attack", RANGED_ATTACK: "ranged_attack", HEAL: "heal", CLAIM: "claim", TOUGH: "tough",
  TERRAIN_MASK_WALL: 1, TERRAIN_MASK_SWAMP: 2,
  FIND_CREEPS: 101, FIND_POWER_CREEPS: 121, FIND_MY_CREEPS: 102, FIND_HOSTILE_CREEPS: 103, FIND_STRUCTURES: 107, FIND_MY_CONSTRUCTION_SITES: 114, FIND_CONSTRUCTION_SITES: 111,
  STRUCTURE_ROAD: "road", STRUCTURE_SPAWN: "spawn", STRUCTURE_CONTAINER: "container", STRUCTURE_RAMPART: "rampart", STRUCTURE_WALL: "constructedWall", STRUCTURE_EXTENSION: "extension",
  RESOURCE_ENERGY: "energy",
  TOP: 1, TOP_RIGHT: 2, RIGHT: 3, BOTTOM_RIGHT: 4, BOTTOM: 5, BOTTOM_LEFT: 6, LEFT: 7, TOP_LEFT: 8,
};

const OFFSETS: Array<[number, number]> = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

export class GridPos {
  constructor(public x: number, public y: number, public roomName: string) {}
  getRangeTo(other: GridPos | { pos: GridPos }): number {
    const p = "pos" in other ? other.pos : other;
    if (p.roomName !== this.roomName) return Infinity;
    return Math.max(Math.abs(p.x - this.x), Math.abs(p.y - this.y));
  }
  isNearTo(other: GridPos | { pos: GridPos }): boolean {
    return this.getRangeTo(other) <= 1;
  }
  isEqualTo(other: GridPos): boolean {
    return other.x === this.x && other.y === this.y && other.roomName === this.roomName;
  }
  get key(): string {
    return `${this.roomName}:${this.x}:${this.y}`;
  }
}

class GridMatrix {
  bits = new Uint8Array(2500);
  set(x: number, y: number, v: number): void {
    this.bits[x * 50 + y] = v;
  }
  get(x: number, y: number): number {
    return this.bits[x * 50 + y];
  }
  clone(): GridMatrix {
    const copy = new GridMatrix();
    copy.bits.set(this.bits);
    return copy;
  }
}

export interface GridStructure {
  id: string;
  structureType: string;
  pos: GridPos;
  my?: boolean;
  isPublic?: boolean;
}

export class GridCreep {
  id: string;
  my = true;
  spawning = false;
  fatigue = 0;
  carried = 0; // energy held
  intent?: number; // direction ordered this tick
  owner = { username: "me" };
  store = {
    getUsedCapacity: (): number => this.carried,
    getFreeCapacity: (): number => this.count("carry") * 50 - this.carried,
    getCapacity: (): number => this.count("carry") * 50,
  };
  body: Array<{ type: string; hits: number }>;

  constructor(private world: Grid, public name: string, public pos: GridPos, parts: string[]) {
    this.id = `id-${name}`;
    this.body = parts.map((type) => ({ type, hits: 100 }));
  }
  count(type: string): number {
    return this.body.filter((p) => p.type === type).length;
  }
  get room(): unknown {
    return (this.world as unknown as { room(name: string): unknown }).room(this.pos.roomName);
  }
  get memory(): CreepMemory {
    const all = Memory as unknown as { creeps?: Record<string, CreepMemory> };
    if (!all.creeps) all.creeps = {};
    if (!all.creeps[this.name]) all.creeps[this.name] = {};
    return all.creeps[this.name];
  }
  move(direction: number): number {
    if (!this.my) return C.ERR_NOT_OWNER;
    if (this.fatigue > 0) return C.ERR_TIRED;
    if (!OFFSETS[direction - 1]) return C.ERR_INVALID_ARGS;
    this.intent = direction;
    this.world.orders++;
    return C.OK;
  }
  // The game's own moveTo, as its engine does it: a path that treats
  // every creep as a closed tile, kept for `reusePath` ticks and followed
  // step by step. A creep whose step fails orders the same step again
  // until the kept path runs out of time.
  moveTo(target: GridPos | { pos: GridPos }, opts: { reusePath?: number; range?: number; ignoreCreeps?: boolean; maxRooms?: number; costCallback?: (room: string, costs: GridMatrix) => GridMatrix | void } = {}): number {
    const to = "pos" in target ? target.pos : target;
    if (this.fatigue > 0) return C.ERR_TIRED;
    const range = opts.range ?? 1;
    if (this.pos.roomName === to.roomName && this.pos.getRangeTo(to) <= range) return C.OK;
    const reuse = opts.reusePath ?? 5;
    const kept = this.world.stock.get(this.name);
    const dest = `${to.key}:${range}`;
    if (kept && kept.dest === dest && Game.time - kept.at <= reuse) {
      const k = kept.tiles.findIndex((t) => t.isEqualTo(this.pos));
      if (k !== -1 && k + 1 < kept.tiles.length) return this.toward(kept.tiles[k + 1]);
    }
    const costs = this.world.matrixOf(this.pos.roomName);
    if (!opts.ignoreCreeps) {
      for (const other of this.world.creeps) if (other !== this && other.pos.roomName === this.pos.roomName) costs.set(other.pos.x, other.pos.y, 255);
    }
    opts.costCallback?.(this.pos.roomName, costs);
    const result = this.world.search(this.pos, { pos: to, range }, { plainCost: 1, swampCost: 5, maxOps: 2000, maxRooms: opts.maxRooms ?? 2, roomCallback: (name: string) => (name === this.pos.roomName ? costs : this.world.matrixOf(name)) });
    this.world.stockSearches++;
    this.world.stockOps += result.ops;
    if (result.path.length === 0) return C.ERR_NO_PATH;
    this.world.stock.set(this.name, { dest, at: Game.time, tiles: [this.pos, ...result.path] });
    return this.toward(result.path[0]);
  }
  private toward(next: GridPos): number {
    if (next.roomName !== this.pos.roomName) return C.ERR_NOT_FOUND;
    const dx = Math.sign(next.x - this.pos.x);
    const dy = Math.sign(next.y - this.pos.y);
    return this.move(OFFSETS.findIndex((o) => o[0] === dx && o[1] === dy) + 1);
  }
}

interface SearchOpts {
  plainCost?: number;
  swampCost?: number;
  maxOps?: number;
  maxRooms?: number;
  roomCallback?: (room: string) => GridMatrix | false | undefined;
}

export class Grid {
  time = 1;
  creeps: GridCreep[] = [];
  structures: GridStructure[] = [];
  sites: GridStructure[] = [];
  orders = 0; // move orders given (each costs 0.2 CPU in the game)
  stock = new Map<string, { dest: string; at: number; tiles: GridPos[] }>();
  stockSearches = 0;
  stockOps = 0;
  private terrain = new Map<string, Uint8Array>();
  private ids = 0;

  constructor(rooms: Record<string, string[]>) {
    for (const [name, rows] of Object.entries(rooms)) {
      const cells = new Uint8Array(2500).fill(1);
      rows.forEach((row, y) => {
        [...row].forEach((ch, x) => {
          cells[x * 50 + y] = ch === "#" ? 1 : ch === "~" ? 2 : 0;
          if (ch === "=") this.structures.push({ id: `s${this.ids++}`, structureType: "road", pos: new GridPos(x, y, name) });
        });
      });
      this.terrain.set(name, cells);
    }
    const world = this;
    const g = globalThis as unknown as Record<string, unknown>;
    Object.assign(g, C);
    g.RoomPosition = GridPos;
    g.Memory = { creeps: {} };
    g.PathFinder = { CostMatrix: GridMatrix, search: (from: GridPos, goal: { pos: GridPos; range: number }, opts: SearchOpts) => world.search(from, goal, opts) };
    g.Game = {
      get time() { return world.time; },
      cpu: { limit: 100, bucket: 10000, getUsed: () => 0 },
      get creeps() {
        const map: Record<string, GridCreep> = {};
        for (const c of world.creeps) if (c.my) map[c.name] = c;
        return map;
      },
      get rooms() {
        const map: Record<string, unknown> = {};
        for (const name of world.terrain.keys()) map[name] = world.room(name);
        return map;
      },
      map: {
        getRoomTerrain: (name: string) => ({ get: (x: number, y: number) => world.cell(name, x, y) }),
        // Rooms of this world that lie beside the named one, by side (1 top, 3 right, 5 bottom, 7 left).
        describeExits: (name: string) => {
          const at = WorldPos.roomXY(name);
          const exits: Record<string, string> = {};
          if (!at) return exits;
          for (const [side, dx, dy] of [["1", 0, -1], ["3", 1, 0], ["5", 0, 1], ["7", -1, 0]] as Array<[string, number, number]>) {
            const next = WorldPos.roomName(at.x + dx, at.y + dy);
            if (world.terrain.has(next)) exits[side] = next;
          }
          return exits;
        },
      },
      getObjectById: (id: string) => [...world.creeps, ...world.structures, ...world.sites].find((o) => o.id === id) ?? null,
    };
  }

  cell(room: string, x: number, y: number): number {
    if (x < 0 || x > 49 || y < 0 || y > 49) return 1;
    return this.terrain.get(room)?.[x * 50 + y] ?? 1;
  }

  private room(name: string): unknown {
    const here = <T extends { pos: GridPos }>(list: T[]): T[] => list.filter((o) => o.pos.roomName === name);
    return {
      name,
      find: (type: number): unknown[] => {
        if (type === C.FIND_CREEPS) return here(this.creeps);
        if (type === C.FIND_MY_CREEPS) return here(this.creeps).filter((c) => c.my);
        if (type === C.FIND_HOSTILE_CREEPS) return here(this.creeps).filter((c) => !c.my);
        if (type === C.FIND_STRUCTURES) return here(this.structures);
        if (type === C.FIND_MY_CONSTRUCTION_SITES || type === C.FIND_CONSTRUCTION_SITES) return here(this.sites);
        return [];
      },
      getTerrain: () => ({ get: (x: number, y: number) => this.cell(name, x, y) }),
    };
  }

  add(name: string, x: number, y: number, room: string, parts: string[] = ["move"], opts: { my?: boolean; carried?: number; role?: Role } = {}): GridCreep {
    const creep = new GridCreep(this, name, new GridPos(x, y, room), parts);
    creep.my = opts.my ?? true;
    creep.carried = opts.carried ?? 0;
    this.creeps.push(creep);
    if (creep.my && opts.role) creep.memory.role = opts.role;
    return creep;
  }

  build(type: string, x: number, y: number, room: string, extra: Partial<GridStructure> = {}): GridStructure {
    const s = { id: `s${this.ids++}`, structureType: type, pos: new GridPos(x, y, room), ...extra };
    this.structures.push(s);
    return s;
  }

  // The cost map the game's own moveTo starts from: roads, and closed tiles.
  matrixOf(room: string): GridMatrix {
    const costs = new GridMatrix();
    for (const s of this.structures) {
      if (s.pos.roomName !== room) continue;
      if (s.structureType === "road") costs.set(s.pos.x, s.pos.y, 1);
      else if (s.structureType !== "container" && !(s.structureType === "rampart" && s.my)) costs.set(s.pos.x, s.pos.y, 255);
    }
    return costs;
  }

  // The tile across the edge from an exit tile, when there is a room there.
  private across(p: GridPos): GridPos | undefined {
    const at = WorldPos.roomXY(p.roomName);
    if (!at) return undefined;
    let next: GridPos | undefined;
    if (p.x === 49) next = new GridPos(0, p.y, WorldPos.roomName(at.x + 1, at.y));
    else if (p.x === 0) next = new GridPos(49, p.y, WorldPos.roomName(at.x - 1, at.y));
    else if (p.y === 49) next = new GridPos(p.x, 0, WorldPos.roomName(at.x, at.y + 1));
    else if (p.y === 0) next = new GridPos(p.x, 49, WorldPos.roomName(at.x, at.y - 1));
    if (!next || !this.terrain.has(next.roomName) || this.cell(next.roomName, next.x, next.y) === 1) return undefined;
    return next;
  }

  // A* over tiles, across rooms. Costs as in the game: a cost map value
  // above 0 replaces the terrain cost, and 255 closes the tile.
  search(from: GridPos, goal: { pos: GridPos; range: number }, opts: SearchOpts = {}): { path: GridPos[]; ops: number; cost: number; incomplete: boolean } {
    const plain = opts.plainCost ?? 1;
    const swamp = opts.swampCost ?? 5;
    const maxOps = opts.maxOps ?? 2000;
    // As in the game: a room counts toward maxRooms the first time the
    // search looks at a tile in it, whether or not it is on the way.
    const allowed = new Set<string>([from.roomName]);
    const maxRooms = opts.maxRooms ?? 16;
    const matrices = new Map<string, GridMatrix | false | undefined>();
    const matrix = (room: string): GridMatrix | false | undefined => {
      if (!matrices.has(room)) matrices.set(room, opts.roomCallback ? opts.roomCallback(room) : undefined);
      return matrices.get(room);
    };
    const gxy = WorldPos.roomXY(goal.pos.roomName)!;
    const estimate = (p: GridPos): number => {
      const r = WorldPos.roomXY(p.roomName)!;
      return Math.max(0, Math.max(Math.abs(r.x * 50 + p.x - (gxy.x * 50 + goal.pos.x)), Math.abs(r.y * 50 + p.y - (gxy.y * 50 + goal.pos.y))) - goal.range);
    };
    const done = (p: GridPos): boolean => p.roomName === goal.pos.roomName && p.getRangeTo(goal.pos) <= goal.range;
    const best = new Map<string, number>([[from.key, 0]]);
    const before = new Map<string, GridPos>();
    const open: Array<{ p: GridPos; g: number; f: number }> = [{ p: from, g: 0, f: estimate(from) }];
    const closed = new Set<string>();
    let ops = 0;
    let nearest = from;
    let nearestH = estimate(from);
    const trace = (end: GridPos): GridPos[] => {
      const path: GridPos[] = [];
      for (let p: GridPos | undefined = end; p && !p.isEqualTo(from); p = before.get(p.key)) path.unshift(p);
      return path;
    };
    while (open.length > 0) {
      let lowest = 0;
      for (let i = 1; i < open.length; i++) if (open[i].f < open[lowest].f || (open[i].f === open[lowest].f && open[i].g > open[lowest].g)) lowest = i;
      const node = open.splice(lowest, 1)[0];
      if (closed.has(node.p.key)) continue;
      closed.add(node.p.key);
      if (done(node.p)) return { path: trace(node.p), ops, cost: node.g, incomplete: false };
      if (++ops > maxOps) break;
      const h = estimate(node.p);
      if (h < nearestH) {
        nearestH = h;
        nearest = node.p;
      }
      const nexts: GridPos[] = [];
      const over = this.across(node.p);
      // From an exit tile the way on is across. The game's search works on
      // one big map, so it may plan a slanting step over the border; the
      // creep is carried straight across all the same (see tick()).
      if (over) {
        nexts.push(over);
        const alongX = over.x === 0 || over.x === 49;
        for (const d of [-1, 1]) nexts.push(alongX ? new GridPos(over.x, over.y + d, over.roomName) : new GridPos(over.x + d, over.y, over.roomName));
      }
      for (const [dx, dy] of OFFSETS) {
        const x = node.p.x + dx;
        const y = node.p.y + dy;
        if (x < 0 || x > 49 || y < 0 || y > 49) continue;
        nexts.push(new GridPos(x, y, node.p.roomName));
      }
      for (const n of nexts) {
        if (closed.has(n.key)) continue;
        const cell = this.cell(n.roomName, n.x, n.y);
        if (cell === 1) continue;
        const m = matrix(n.roomName);
        if (m === false) continue;
        if (!allowed.has(n.roomName)) {
          if (allowed.size >= maxRooms) continue;
          allowed.add(n.roomName);
        }
        const set = m ? m.get(n.x, n.y) : 0;
        if (set === 255) continue;
        const g = node.g + (set > 0 ? set : cell === 2 ? swamp : plain);
        if (g >= (best.get(n.key) ?? Infinity)) continue;
        best.set(n.key, g);
        before.set(n.key, node.p);
        open.push({ p: n, g, f: g + estimate(n) });
      }
    }
    return { path: trace(nearest), ops, cost: 0, incomplete: true };
  }

  // End of the tick: settle the move orders as the game does.
  tick(): void {
    const byName = new Map(this.creeps.map((c) => [c.name, c]));
    const at = new Map<string, GridCreep>(this.creeps.map((c) => [c.pos.key, c]));
    const wish = new Map<string, GridPos>(); // creep -> tile it ordered a step to
    for (const c of this.creeps) {
      if (c.intent === undefined) continue;
      const [dx, dy] = OFFSETS[c.intent - 1];
      const to = new GridPos(c.pos.x + dx, c.pos.y + dy, c.pos.roomName);
      c.intent = undefined;
      if (this.cell(to.roomName, to.x, to.y) === 1) continue;
      if (this.structures.some((s) => s.pos.isEqualTo(to) && s.structureType !== "road" && s.structureType !== "container" && !(s.structureType === "rampart" && (s.my || s.isPublic)))) continue;
      wish.set(c.name, to);
    }
    // Several creeps want one tile: the one someone else is waiting
    // behind goes first, then the first to have asked.
    const wantedTiles = new Set([...wish.values()].map((p) => p.key));
    const winner = new Map<string, string>();
    for (const [name, to] of wish) {
      const current = winner.get(to.key);
      if (current === undefined) winner.set(to.key, name);
      else if (!wantedTiles.has(byName.get(current)!.pos.key) && wantedTiles.has(byName.get(name)!.pos.key)) winner.set(to.key, name);
    }
    const verdict = new Map<string, boolean>();
    const visiting = new Set<string>();
    const succeeds = (name: string): boolean => {
      const known = verdict.get(name);
      if (known !== undefined) return known;
      const to = wish.get(name);
      if (!to || winner.get(to.key) !== name) {
        verdict.set(name, false);
        return false;
      }
      if (visiting.has(name)) return true; // a ring of creeps each taking the next one's tile
      visiting.add(name);
      const occupant = at.get(to.key);
      const ok = !occupant || occupant.name === name || succeeds(occupant.name);
      visiting.delete(name);
      verdict.set(name, ok);
      return ok;
    };
    for (const name of wish.keys()) succeeds(name);
    for (const c of this.creeps) {
      if (verdict.get(c.name)) {
        const from = c.pos;
        c.pos = wish.get(c.name)!;
        const weight = c.body.filter((p) => p.type !== "move" && p.type !== "carry").length + Math.min(c.count("carry"), Math.ceil(c.carried / 50));
        const road = this.structures.some((s) => s.structureType === "road" && s.pos.isEqualTo(c.pos));
        const edge = (p: GridPos): boolean => p.x === 0 || p.x === 49 || p.y === 0 || p.y === 49;
        // As in the game: a step onto an exit tile tires nobody, so a
        // creep arrives in the next room able to walk on.
        if (edge(c.pos) && !edge(from)) c.fatigue = 0;
        else c.fatigue += weight * (road ? 1 : this.cell(c.pos.roomName, c.pos.x, c.pos.y) === 2 ? 10 : 2);
      }
      c.fatigue = Math.max(0, c.fatigue - 2 * c.count("move"));
      // A creep on an exit tile is carried across, moved or not.
      const over = this.across(c.pos);
      if (over && !this.creeps.some((o) => o !== c && o.pos.isEqualTo(over))) c.pos = over;
    }
    this.time++;
  }
}
