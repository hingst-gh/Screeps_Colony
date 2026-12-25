// What the big simulator (sim.ts) needs for creeps that block each
// other, switched on with `sim.solid = true`:
//   - a path search over terrain and cost maps, across rooms;
//   - move orders settled together at the end of the tick as the game's
//     engine does it (processor/intents/movement.js): one creep per
//     tile, a creep may follow one that leaves, two may trade places,
//     and a creep whose way is shut stays, with all that queue behind it.
import type { Sim, SimCreep, SimPos } from "./sim";

const OFFSETS: Array<[number, number]> = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];

// Buildings no creep can stand on.
export const OBSTACLES = ["spawn", "extension", "link", "storage", "tower", "observer", "powerSpawn", "lab", "terminal", "nuker", "factory", "constructedWall", "extractor", "invaderCore", "keeperLair", "powerBank"];

export class SimMatrix {
  bits = new Uint8Array(2500);
  set(x: number, y: number, v: number): void {
    this.bits[x * 50 + y] = v;
  }
  get(x: number, y: number): number {
    return this.bits[x * 50 + y];
  }
  clone(): SimMatrix {
    const copy = new SimMatrix();
    copy.bits.set(this.bits);
    return copy;
  }
}

export interface SearchOpts {
  plainCost?: number;
  swampCost?: number;
  maxOps?: number;
  maxRooms?: number;
  heuristicWeight?: number;
  roomCallback?: (room: string) => SimMatrix | false | undefined;
}

type Make = (x: number, y: number, room: string) => SimPos;

const key = (p: { x: number; y: number; roomName: string }): string => `${p.roomName}:${p.x}:${p.y}`;

// The tile a creep on an exit tile is carried to, if a room lies there.
export function across(sim: Sim, p: { x: number; y: number; roomName: string }, make: Make): SimPos | undefined {
  const side = p.y === 0 ? "1" : p.x === 49 ? "3" : p.y === 49 ? "5" : p.x === 0 ? "7" : undefined;
  const beyond = side ? sim.exitsOf(p.roomName)[side] : undefined;
  if (!beyond) return undefined;
  return make(p.x === 0 ? 49 : p.x === 49 ? 0 : p.x, p.y === 0 ? 49 : p.y === 49 ? 0 : p.y, beyond);
}

// Whether something other than a creep closes a tile.
export function shut(sim: Sim, room: string, x: number, y: number): boolean {
  if (x < 0 || x > 49 || y < 0 || y > 49 || sim.isWall(room, x, y)) return true;
  for (const s of sim.structures) {
    if (s.pos.x !== x || s.pos.y !== y || s.pos.roomName !== room) continue;
    if (OBSTACLES.includes(s.structureType)) return true;
    if (s.structureType === "rampart" && s.my === false) return true;
  }
  return sim.sites.some((s) => s.pos.x === x && s.pos.y === y && s.pos.roomName === room && OBSTACLES.includes(s.structureType));
}

// The cost map the game's own moveTo uses: roads cheap, buildings shut,
// and creeps shut unless told to ignore them.
export function defaultCosts(sim: Sim, room: string, self: SimCreep, ignoreCreeps: boolean): SimMatrix {
  const costs = new SimMatrix();
  for (const s of sim.structures) {
    if (s.pos.roomName !== room) continue;
    if (s.structureType === "road") costs.set(s.pos.x, s.pos.y, 1);
  }
  for (const s of sim.structures) {
    if (s.pos.roomName !== room) continue;
    if (OBSTACLES.includes(s.structureType) || (s.structureType === "rampart" && s.my === false)) costs.set(s.pos.x, s.pos.y, 255);
  }
  for (const s of sim.sites) if (s.pos.roomName === room && OBSTACLES.includes(s.structureType)) costs.set(s.pos.x, s.pos.y, 255);
  if (!ignoreCreeps) {
    for (const c of sim.creeps) if (c !== self && !c.spawning && c.pos.roomName === room) costs.set(c.pos.x, c.pos.y, 255);
  }
  return costs;
}

// A* over tiles, across rooms. Costs as in the game: a cost map value
// above 0 replaces the terrain cost, and 255 closes the tile.
export function search(sim: Sim, from: SimPos, goal: { pos: SimPos; range: number }, opts: SearchOpts, make: Make): { path: SimPos[]; ops: number; cost: number; incomplete: boolean } {
  const plain = opts.plainCost ?? 1;
  const swamp = opts.swampCost ?? 5;
  const maxOps = opts.maxOps ?? 2000;
  const maxRooms = opts.maxRooms ?? 16;
  const matrices = new Map<string, SimMatrix | false | undefined>();
  const matrix = (room: string): SimMatrix | false | undefined => {
    if (!matrices.has(room)) matrices.set(room, opts.roomCallback ? opts.roomCallback(room) : undefined);
    return matrices.get(room);
  };
  const world = (p: { x: number; y: number; roomName: string }): { x: number; y: number } => {
    const m = /^([WE])(\d+)([NS])(\d+)$/.exec(p.roomName)!;
    const rx = m[1] === "E" ? Number(m[2]) : -Number(m[2]) - 1;
    const ry = m[3] === "S" ? Number(m[4]) : -Number(m[4]) - 1;
    return { x: rx * 50 + p.x, y: ry * 50 + p.y };
  };
  const g0 = world(goal.pos);
  const estimate = (p: SimPos): number => {
    const w = world(p);
    // Weighted as in the game (1.2 unless told otherwise): it leans
    // toward the goal and breaks most ties that way.
    return Math.max(0, Math.max(Math.abs(w.x - g0.x), Math.abs(w.y - g0.y)) - goal.range) * Math.min(plain, 1) * (opts.heuristicWeight ?? 1.2);
  };
  const done = (p: SimPos): boolean => p.roomName === goal.pos.roomName && Math.max(Math.abs(p.x - goal.pos.x), Math.abs(p.y - goal.pos.y)) <= goal.range;
  const best = new Map<string, number>([[key(from), 0]]);
  const before = new Map<string, SimPos>();
  const open: Array<{ p: SimPos; g: number; f: number }> = [{ p: from, g: 0, f: estimate(from) }];
  const closed = new Set<string>();
  const rooms = new Set<string>([from.roomName]);
  let ops = 0;
  let nearest = from;
  let nearestH = estimate(from);
  const trace = (end: SimPos): SimPos[] => {
    const path: SimPos[] = [];
    for (let p: SimPos | undefined = end; p && key(p) !== key(from); p = before.get(key(p))) path.unshift(p);
    return path;
  };
  while (open.length > 0) {
    let lowest = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[lowest].f || (open[i].f === open[lowest].f && open[i].g > open[lowest].g)) lowest = i;
    const node = open.splice(lowest, 1)[0];
    const nk = key(node.p);
    if (closed.has(nk)) continue;
    closed.add(nk);
    if (done(node.p)) return { path: trace(node.p), ops, cost: node.g, incomplete: false };
    if (++ops > maxOps) break;
    const h = estimate(node.p);
    if (h < nearestH) {
      nearestH = h;
      nearest = node.p;
    }
    const nexts: SimPos[] = [];
    const over = across(sim, node.p, make);
    if (over && (rooms.has(over.roomName) || rooms.size < maxRooms)) nexts.push(over);
    for (const [dx, dy] of OFFSETS) {
      const x = node.p.x + dx;
      const y = node.p.y + dy;
      if (x < 0 || x > 49 || y < 0 || y > 49) continue;
      // No walking along a border: a creep on an exit tile is carried
      // over before it can take the next one (the game's own search
      // leaves these steps out too).
      const onEdge = node.p.x === 0 || node.p.x === 49 || node.p.y === 0 || node.p.y === 49;
      if (onEdge && (x === 0 || x === 49 || y === 0 || y === 49)) continue;
      nexts.push(make(x, y, node.p.roomName));
    }
    for (const n of nexts) {
      const k = key(n);
      if (closed.has(k)) continue;
      if (sim.isWall(n.roomName, n.x, n.y)) continue;
      const m = matrix(n.roomName);
      if (m === false) continue;
      const set = m ? m.get(n.x, n.y) : 0;
      if (set === 255) continue;
      const g = node.g + (set > 0 ? set : sim.isSwamp(n.roomName, n.x, n.y) ? swamp : plain);
      if (g >= (best.get(k) ?? Infinity)) continue;
      best.set(k, g);
      before.set(k, node.p);
      rooms.add(n.roomName);
      open.push({ p: n, g, f: g + estimate(n) });
    }
  }
  return { path: trace(nearest), ops, cost: 0, incomplete: true };
}

// End of the tick: who of those ordered to step really does.
// Returns the creeps that moved, with the tile each came from.
export function settle(sim: Sim, make: Make): Map<SimCreep, SimPos> {
  const wish = new Map<SimCreep, SimPos>();
  for (const c of sim.creeps) {
    const intent = c.intent;
    c.intent = undefined;
    if (intent === undefined || c.spawning || c.fatigue > 0 || !c.body.some((p) => p.type === "move")) continue;
    const [dx, dy] = OFFSETS[intent - 1];
    wish.set(c, make(Math.max(0, Math.min(49, c.pos.x + dx)), Math.max(0, Math.min(49, c.pos.y + dy)), c.pos.roomName));
  }
  // Several want one tile. First the one whose own tile the creep on
  // that tile wants (a trade), then the one with most creeps waiting for
  // its own tile, then the lightest on its feet.
  const wanted = new Map<string, SimCreep[]>();
  for (const [c, to] of wish) {
    const list = wanted.get(key(to)) ?? [];
    list.push(c);
    wanted.set(key(to), list);
  }
  const winner = new Map<string, SimCreep>(); // tile -> the creep that may step onto it
  for (const [tile, list] of wanted) {
    const rate = (c: SimCreep): [number, number] => {
      const mine = key(c.pos);
      const trade = (wanted.get(mine) ?? []).some((o) => key(o.pos) === tile);
      const weight = c.body.filter((p) => p.type !== "move" && p.type !== "carry").length + Math.min(c.body.filter((p) => p.type === "carry").length, Math.ceil(c.store.getUsedCapacity() / 50));
      return [trade ? 100 : (wanted.get(mine) ?? []).length, c.body.filter((p) => p.type === "move").length / (weight || 1)];
    };
    winner.set(tile, [...list].sort((a, b) => rate(b)[0] - rate(a)[0] || rate(b)[1] - rate(a)[1])[0]);
  }
  const moving = new Set<SimCreep>(winner.values());
  const at = new Map<string, SimCreep>();
  for (const c of sim.creeps) if (!c.spawning) at.set(key(c.pos), c);
  const drop = (tile: string): void => {
    const c = winner.get(tile);
    if (!c) return;
    winner.delete(tile);
    moving.delete(c);
    // It stays, so whoever wanted its tile stays too.
    drop(key(c.pos));
  };
  for (const [tile, c] of [...winner]) {
    if (!winner.has(tile)) continue;
    const to = wish.get(c)!;
    const occupant = at.get(tile);
    if (shut(sim, to.roomName, to.x, to.y) || (occupant !== undefined && occupant !== c && !moving.has(occupant))) drop(tile);
  }
  const moved = new Map<SimCreep, SimPos>();
  for (const c of moving) {
    moved.set(c, c.pos);
    c.pos = wish.get(c)!;
  }
  return moved;
}
