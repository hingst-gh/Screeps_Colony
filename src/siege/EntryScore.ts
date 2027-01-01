import { Tuning } from "../config/Tuning";
import { Arsenal } from "./Arsenal";
import { ForceSizing, Sizing } from "./ForceSizing";

// Which way into a walled room, and which second way to keep ready
// (docs/guide/siege-plan.md, section 7). The room is plain data, so the
// same scoring runs on a scouted enemy room, on one of our own rooms to
// see it as an attacker would, and in tests.
export interface Tile {
  x: number;
  y: number;
}

export interface SiegeMap {
  walkable: (x: number, y: number) => boolean; // terrain a creep can stand on
  barriers: Array<Tile & { hits: number }>; // ramparts and built walls
  solid: Tile[]; // other things a creep cannot walk through
  towers: Tile[];
  vital: Array<Tile & { type: string; hits: number }>; // towers, spawns, storage, terminal
  spawns: number;
  towerFactor?: number; // above 1 when a power creep can strengthen the towers
  repair?: number; // wall hits a tick the defender's builders are seen to put back
  melee?: number; // damage a tick the defender's two strongest melee creeps do from the wall they hold
  shots?: number; // damage a tick of all its ranged creeps
  armed?: number; // how many of its creeps can fight
  sortie?: number; // hits of its two strongest melee creeps together: what must be shot down when they come out
}

export interface Entry extends Tile {
  open: boolean; // a vital building with no wall in front, not a wall
  hits: number;
  front: Tile; // where the worst-placed front creep stands
  stand: Tile[]; // tiles for the wreckers, next to the wall
  support: Tile[]; // tiles for healers and ranged fighters, next to the front creep
  frontSlots: number;
  healSlots: number;
  damage: number; // raw damage a tick on the front tile
  healerDamage: number;
  towerRepair: number; // what the towers could put back if they repaired instead of firing
  pathLength: number; // steps from the room's edge
  pathDamage: number; // raw damage summed over those steps
  behind: number; // tiles from this wall to the nearest vital building
  pair: boolean; // a neighbouring wall tile of about the same strength, for a two tile gap
  sizing: Sizing;
  cost: number;
}

const key = (x: number, y: number): number => x * 50 + y;
const range = (a: Tile, b: Tile): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const NEAR: Array<[number, number]> = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

export class EntryScore {
  // 600 at 5 tiles or nearer, falling evenly to 150 at 20 or more.
  static towerDamage(r: number): number {
    return EntryScore.falloff(600, r);
  }

  static towerRepair(r: number): number {
    return EntryScore.falloff(800, r);
  }

  private static falloff(full: number, r: number): number {
    if (r <= 5) return full;
    return Math.floor(full - (full * 0.75 * (Math.min(r, 20) - 5)) / 15);
  }

  static damageAt(map: SiegeMap, tile: Tile): number {
    let sum = 0;
    for (const t of map.towers) sum += EntryScore.towerDamage(range(t, tile));
    return sum * (map.towerFactor ?? 1);
  }

  // Tiles that can be walked to from the room's edge without breaking
  // anything: steps from the edge, and the tile each was reached from.
  static outside(map: SiegeMap): { steps: Map<number, number>; from: Map<number, number> } {
    const blocked = new Set<number>();
    for (const b of map.barriers) blocked.add(key(b.x, b.y));
    for (const s of map.solid) blocked.add(key(s.x, s.y));
    const free = (x: number, y: number): boolean => x >= 0 && y >= 0 && x <= 49 && y <= 49 && !blocked.has(key(x, y)) && map.walkable(x, y);
    const steps = new Map<number, number>();
    const from = new Map<number, number>();
    const queue: number[] = [];
    for (let i = 0; i <= 49; i++) {
      for (const [x, y] of [[i, 0], [i, 49], [0, i], [49, i]]) {
        if (!free(x, y) || steps.has(key(x, y))) continue;
        steps.set(key(x, y), 0);
        queue.push(key(x, y));
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const k = queue[head];
      const x = Math.floor(k / 50);
      const y = k % 50;
      for (const [dx, dy] of NEAR) {
        const nk = key(x + dx, y + dy);
        if (!free(x + dx, y + dy) || steps.has(nk)) continue;
        steps.set(nk, steps.get(k)! + 1);
        from.set(nk, k);
        queue.push(nk);
      }
    }
    return { steps, from };
  }

  // Every way in, best first: those a squad of this arsenal can carry
  // out before those it cannot, then by cost (ticks to break times the
  // damage taken there, plus the damage on the way in).
  // `passed` also lists walls of a ring that already has a hole (to widen it).
  static entries(map: SiegeMap, arsenal: Arsenal, workingTicks?: number, passed = false): Entry[] {
    const { steps, from } = EntryScore.outside(map);
    const walls = new Map<number, number>();
    for (const b of map.barriers) walls.set(key(b.x, b.y), (walls.get(key(b.x, b.y)) ?? 0) + b.hits);
    const damage = new Map<number, number>();
    const dmg = (k: number): number => {
      let d = damage.get(k);
      if (d === undefined) {
        d = EntryScore.damageAt(map, { x: Math.floor(k / 50), y: k % 50 });
        damage.set(k, d);
      }
      return d;
    };
    const outsideNear = (t: Tile): number[] => {
      const list: number[] = [];
      for (const [dx, dy] of NEAR) {
        const x = t.x + dx;
        const y = t.y + dy;
        if (x >= 0 && y >= 0 && x <= 49 && y <= 49 && steps.has(key(x, y))) list.push(key(x, y));
      }
      return list;
    };

    const candidates: Array<Tile & { hits: number; open: boolean }> = [];
    for (const [k, hits] of walls) candidates.push({ x: Math.floor(k / 50), y: k % 50, hits, open: false });
    for (const v of map.vital) if (!walls.has(key(v.x, v.y))) candidates.push({ x: v.x, y: v.y, hits: v.hits, open: true });

    const out: Entry[] = [];
    for (const c of candidates) {
      const stand = outsideNear(c).sort((p, q) => dmg(p) - dmg(q)).slice(0, 3);
      if (stand.length === 0) continue;
      const frontKey = stand[stand.length - 1]; // the worst placed of the front creeps
      const front = { x: Math.floor(frontKey / 50), y: frontKey % 50 };
      // Healers stand no nearer to a tower than the wreckers do. A tower
      // that fires at the nearest creep must find a wrecker, who has
      // healers next to it; a healer out in front is healed from a
      // distance only, at a third.
      const towerRange = (k: number): number => Math.min(99, ...map.towers.map((t) => range(t, { x: Math.floor(k / 50), y: k % 50 })));
      const frontRange = Math.min(...stand.map(towerRange));
      // Beside all the front creeps, not only the worst placed one: a
      // defender strikes the front creep with the fewest healers next to
      // it, and healing from two tiles off is a third. Tiles are taken
      // in the order that keeps the least covered front creep covered.
      const tileOf = (k: number): Tile => ({ x: Math.floor(k / 50), y: k % 50 });
      const pool = [...new Set(stand.flatMap((k) => outsideNear(tileOf(k))))].filter((k) => !stand.includes(k) && towerRange(k) >= frontRange);
      const cover = new Map<number, number>(stand.map((k) => [k, 0]));
      const touches = (k: number): number[] => stand.filter((st) => range(tileOf(st), tileOf(k)) === 1);
      const healTiles: number[] = [];
      while (pool.length > 0) {
        const least = Math.min(...cover.values());
        const score = (k: number): number => (touches(k).some((st) => cover.get(st) === least) ? 1e6 : 0) + touches(k).length * 1e4 - dmg(k);
        pool.sort((p, q) => score(q) - score(p));
        const pick = pool.shift()!;
        healTiles.push(pick);
        for (const st of touches(pick)) cover.set(st, cover.get(st)! + 1);
      }
      const used = healTiles.slice(0, 3);
      const healerDamage = used.length > 0 ? dmg(used[used.length - 1]) : dmg(frontKey);

      let pathDamage = 0;
      for (let k: number | undefined = frontKey; k !== undefined; k = from.get(k)) pathDamage += dmg(k);

      let towerRepair = 0;
      for (const t of map.towers) towerRepair += EntryScore.towerRepair(range(t, c));
      let behind = 99;
      for (const v of map.vital) if (v.x !== c.x || v.y !== c.y) behind = Math.min(behind, range(v, c));
      const pair = !c.open && NEAR.some(([dx, dy]) => {
        const other = walls.get(key(c.x + dx, c.y + dy));
        return other !== undefined && other <= c.hits * 1.5 && outsideNear({ x: c.x + dx, y: c.y + dy }).length > 0;
      });

      // Defenders seen: melee creeps reach the front creep from the wall
      // they stand on, ranged ones reach the healers behind it too.
      const fromCreeps = (map.melee ?? 0) + (map.shots ?? 0);
      const sizing = ForceSizing.size({
        arsenal,
        damage: dmg(frontKey) + fromCreeps,
        healerDamage: healerDamage + (map.shots ?? 0),
        defenders: map.armed ?? 0,
        sortie: map.sortie ?? 0,
        hits: c.hits,
        repair: map.repair ?? 0,
        frontSlots: stand.length,
        healSlots: healTiles.length,
        workingTicks,
        spawns: map.spawns,
      });
      // Towers that repair do not fire, so this is a second case, not
      // an addition: the wall must fall in that case too.
      if (sizing.ok && sizing.wreckers * Arsenal.wrecking(arsenal.wrecker, arsenal.tier) <= towerRepair) {
        sizing.ok = false;
        sizing.reasons.push(`the towers alone can repair this wall by ${towerRepair} a tick, as fast as it is broken`);
      }
      const cost = Number.isFinite(sizing.ticks) ? sizing.ticks * sizing.taken + pathDamage : Infinity;
      const tile = (k: number): Tile => ({ x: Math.floor(k / 50), y: k % 50 });
      out.push({ ...c, front, stand: stand.map(tile), support: healTiles.map(tile), frontSlots: stand.length, healSlots: healTiles.length, damage: dmg(frontKey) + fromCreeps, healerDamage: healerDamage + (map.shots ?? 0), towerRepair, pathLength: steps.get(frontKey)!, pathDamage, behind, pair, sizing, cost });
    }
    // Only walls that lead inward: with two rings, or once a hole is
    // made, a wall of a ring that is already passed is not a way in, even
    // where it is the cheapest to break.
    const depth = EntryScore.layers(map);
    const walled = out.filter((e) => !e.open && depth.has(key(e.x, e.y)));
    const least = Math.min(...walled.map((e) => depth.get(key(e.x, e.y))!));
    const inward = passed ? out : out.filter((e) => e.open || !depth.has(key(e.x, e.y)) || depth.get(key(e.x, e.y)) === least);
    return inward.sort((p, q) => Number(q.sizing.ok) - Number(p.sizing.ok) || p.cost - q.cost || p.hits - q.hits);
  }

  // For every tile, how many walls or ramparts lie between it and the
  // nearest tower or spawn (the tile's own wall counted), walking any
  // way the terrain allows. Empty when the room has neither.
  static layers(map: SiegeMap): Map<number, number> {
    const wall = new Set<number>();
    for (const b of map.barriers) wall.add(key(b.x, b.y));
    const goals = map.vital.filter((v) => v.type === "tower" || v.type === "spawn");
    const goal = new Set<number>(goals.map((v) => key(v.x, v.y)));
    const solid = new Set<number>();
    for (const t of map.solid) if (!goal.has(key(t.x, t.y))) solid.add(key(t.x, t.y));
    const depth = new Map<number, number>();
    // Breadth first, tiles of the same depth before deeper ones.
    let now: number[] = [...goal];
    for (const k of now) depth.set(k, 0);
    let later: number[] = [];
    while (now.length > 0 || later.length > 0) {
      if (now.length === 0) {
        now = later;
        later = [];
      }
      const k = now.pop()!;
      const d = depth.get(k)!;
      const x = Math.floor(k / 50);
      const y = k % 50;
      for (const [dx, dy] of NEAR) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx > 49 || ny > 49) continue;
        const nk = key(nx, ny);
        if (solid.has(nk) || (!map.walkable(nx, ny) && !wall.has(nk))) continue;
        const nd = d + (wall.has(nk) ? 1 : 0);
        if (depth.has(nk) && depth.get(nk)! <= nd) continue;
        depth.set(nk, nd);
        (nd === d ? now : later).push(nk);
      }
    }
    return depth;
  }

  // The first choice and the second, which lies well away from the first
  // when such a way in exists.
  // Ground a squad can walk and stand on without a fighter in a rampart
  // being able to strike it: reached from the room's edge over tiles
  // that are at least two tiles from every wall and rampart.
  static safeGround(map: SiegeMap): Set<number> {
    const blocked = new Set<number>();
    for (const b of map.barriers) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) blocked.add(key(b.x + dx, b.y + dy));
    for (const s of map.solid) blocked.add(key(s.x, s.y));
    const free = (x: number, y: number): boolean => x >= 0 && y >= 0 && x <= 49 && y <= 49 && !blocked.has(key(x, y)) && map.walkable(x, y);
    const safe = new Set<number>();
    const queue: number[] = [];
    for (let i = 0; i <= 49; i++) {
      for (const [x, y] of [[i, 0], [i, 49], [0, i], [49, i]]) {
        if (!free(x, y) || safe.has(key(x, y))) continue;
        safe.add(key(x, y));
        queue.push(key(x, y));
      }
    }
    for (let head = 0; head < queue.length; head++) {
      const x = Math.floor(queue[head] / 50);
      const y = queue[head] % 50;
      for (const [dx, dy] of NEAR) {
        const nk = key(x + dx, y + dy);
        if (!free(x + dx, y + dy) || safe.has(nk)) continue;
        safe.add(nk);
        queue.push(nk);
      }
    }
    return safe;
  }

  // What a squad that shoots from a distance takes down next, and from
  // where. A tower or spawn it can reach from safe ground comes first.
  // Else the wall or rampart nearest to one, and then its neighbours:
  // a gap three tiles wide can be walked through out of reach of the
  // ramparts on either side. `stand` is for the ranged fighters,
  // `support` for the healers beside them.
  static shootNext(map: SiegeMap, near: Tile, count: number): { target: Tile; hits: number; open: boolean; stand: Tile[]; support: Tile[]; damage: number } | undefined {
    const safe = EntryScore.safeGround(map);
    const from = (c: Tile): Tile[] => {
      const list: Tile[] = [];
      for (let dx = -3; dx <= 3; dx++) {
        for (let dy = -3; dy <= 3; dy++) {
          const t = { x: c.x + dx, y: c.y + dy };
          if (t.x > 0 && t.y > 0 && t.x < 49 && t.y < 49 && safe.has(key(t.x, t.y))) list.push(t);
        }
      }
      return list;
    };
    const walls = new Map<number, number>();
    for (const b of map.barriers) walls.set(key(b.x, b.y), (walls.get(key(b.x, b.y)) ?? 0) + b.hits);
    const main = map.vital.filter((v) => v.type === "tower" || v.type === "spawn");
    const goals = main.length > 0 ? main : map.vital;
    if (goals.length === 0) return undefined;
    let target: (Tile & { hits: number; open: boolean }) | undefined;
    const open = goals.filter((v) => !walls.has(key(v.x, v.y)) && from(v).length > 0).sort((p, q) => range(p, near) - range(q, near))[0];
    if (open) target = { x: open.x, y: open.y, hits: open.hits, open: true };
    else {
      let bestScore = Infinity;
      for (const [k, hits] of walls) {
        const t = { x: Math.floor(k / 50), y: k % 50 };
        if (from(t).length === 0) continue;
        const score = Math.min(...goals.map((v) => range(v, t))) * 1e9 + range(t, near) * 1e7 + hits;
        if (score < bestScore) {
          bestScore = score;
          target = { ...t, hits, open: false };
        }
      }
    }
    if (!target) return undefined;
    const dmg = (t: Tile): number => EntryScore.damageAt(map, t);
    const all = from(target).sort((p, q) => range(p, near) - range(q, near) || dmg(p) - dmg(q));
    const first = all[0];
    const stand = all.sort((p, q) => range(p, first) - range(q, first) || dmg(p) - dmg(q)).slice(0, count);
    const taken = new Set(stand.map((t) => key(t.x, t.y)));
    const touching = (t: Tile): number => stand.filter((o) => range(o, t) === 1).length;
    const support: Tile[] = [];
    const seen = new Set<number>();
    for (const st of stand) {
      for (const [dx, dy] of NEAR) {
        const t = { x: st.x + dx, y: st.y + dy };
        const k = key(t.x, t.y);
        if (taken.has(k) || seen.has(k) || !safe.has(k) || t.x <= 0 || t.y <= 0 || t.x >= 49 || t.y >= 49) continue;
        seen.add(k);
        support.push(t);
      }
    }
    // Healers behind the fighters: further from the target first.
    support.sort((p, q) => touching(q) - touching(p) || range(q, target!) - range(p, target!) || dmg(p) - dmg(q));
    return { target: { x: target.x, y: target.y }, hits: target.hits, open: target.open, stand, support, damage: Math.max(...stand.map(dmg)) };
  }

  // All of it played through on the map: how much there is to shoot
  // down before a tower or spawn has fallen, and the worst fire taken.
  static shootTotal(map: SiegeMap, near: Tile, count: number): { hits: number; damage: number; walls: number; first: NonNullable<ReturnType<typeof EntryScore.shootNext>> } | undefined {
    let barriers = map.barriers;
    let at = near;
    let hits = 0;
    let damage = 0;
    let first: ReturnType<typeof EntryScore.shootNext>;
    for (let n = 0; n < 12; n++) {
      const next = EntryScore.shootNext({ ...map, barriers }, at, count);
      if (!next || next.stand.length < count) return undefined;
      first ??= next;
      hits += next.hits;
      damage = Math.max(damage, next.damage);
      if (next.open) return { hits, damage, walls: n, first: first! };
      barriers = barriers.filter((b) => b.x !== next.target.x || b.y !== next.target.y);
      at = next.target;
    }
    return undefined;
  }

  // Where to cross each border so that the walk inside the room is the
  // shortest: for every side (the game's 1 top, 3 right, 5 bottom, 7
  // left) the tile just inside the exit nearest on foot to `to`.
  //
  // WHY: left to the path search toward the room's middle, a squad in
  // self-play crossed the border sixteen tiles from its wall and walked
  // them along a passage one tile wide under two towers. Five tiles
  // from that wall the border was open.
  static doors(map: SiegeMap, to: Tile[]): { [side: number]: Tile & { steps: number } } {
    const shut = new Set<number>([...map.barriers, ...map.solid].map((t) => t.x * 50 + t.y));
    const steps = new Int16Array(2500).fill(-1);
    let edge = to.filter((t) => map.walkable(t.x, t.y) && !shut.has(t.x * 50 + t.y));
    for (const t of edge) steps[t.x * 50 + t.y] = 0;
    const doors: { [side: number]: Tile & { steps: number } } = {};
    const sideOf = (t: Tile): Array<[number, Tile]> => {
      const out: Array<[number, Tile]> = [];
      if (t.y === 1) out.push([1, { x: t.x, y: 0 }]);
      if (t.x === 48) out.push([3, { x: 49, y: t.y }]);
      if (t.y === 48) out.push([5, { x: t.x, y: 49 }]);
      if (t.x === 1) out.push([7, { x: 0, y: t.y }]);
      return out;
    };
    const off = (t: Tile): number => Math.min(...to.map((g) => Math.abs(g.x - t.x) + Math.abs(g.y - t.y)));
    const room = (t: Tile): number => {
      let free = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if ((dx || dy) && t.x + dx >= 1 && t.x + dx <= 48 && t.y + dy >= 1 && t.y + dy <= 48 && map.walkable(t.x + dx, t.y + dy) && !shut.has((t.x + dx) * 50 + t.y + dy)) free++;
      return free;
    };
    while (edge.length > 0) {
      const next: Tile[] = [];
      for (const t of edge) {
        const n = steps[t.x * 50 + t.y];
        // Of the nearest (on open ground many are, since a diagonal
        // step counts as one), the straightest, then the one with the
        // most open ground around it.
        for (const [side, exit] of sideOf(t)) {
          if (!map.walkable(exit.x, exit.y)) continue;
          const had = doors[side];
          if (!had || (had.steps === n && (off(t) < off(had) || (off(t) === off(had) && room(t) > room(had))))) doors[side] = { x: t.x, y: t.y, steps: n };
        }
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const x = t.x + dx;
            const y = t.y + dy;
            if (x < 1 || x > 48 || y < 1 || y > 48 || steps[x * 50 + y] >= 0 || shut.has(x * 50 + y) || !map.walkable(x, y)) continue;
            steps[x * 50 + y] = n + 1;
            next.push({ x, y });
          }
        }
      }
      edge = next;
    }
    return doors;
  }

  // The tower fire on each tile of the shortest walk from `from` (a
  // border's door) to the nearest of `to`, in the order walked; empty
  // if there is no way.
  static walkIn(map: SiegeMap, to: Tile[], from: Tile): number[] {
    const shut = new Set<number>([...map.barriers, ...map.solid].map((t) => t.x * 50 + t.y));
    const steps = new Int16Array(2500).fill(-1);
    let edge = to.filter((t) => map.walkable(t.x, t.y) && !shut.has(t.x * 50 + t.y));
    for (const t of edge) steps[t.x * 50 + t.y] = 0;
    while (edge.length > 0 && steps[from.x * 50 + from.y] < 0) {
      const next: Tile[] = [];
      for (const t of edge) {
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const x = t.x + dx;
            const y = t.y + dy;
            if (x < 1 || x > 48 || y < 1 || y > 48 || steps[x * 50 + y] >= 0 || shut.has(x * 50 + y) || !map.walkable(x, y)) continue;
            steps[x * 50 + y] = steps[t.x * 50 + t.y] + 1;
            next.push({ x, y });
          }
        }
      }
      edge = next;
    }
    const fire: number[] = [];
    let at = from;
    let n = steps[at.x * 50 + at.y];
    if (n < 0) return fire;
    while (n > 0) {
      fire.push(EntryScore.damageAt(map, at));
      let moved = false;
      for (let dx = -1; dx <= 1 && !moved; dx++) {
        for (let dy = -1; dy <= 1 && !moved; dy++) {
          const x = at.x + dx;
          const y = at.y + dy;
          if (x < 1 || x > 48 || y < 1 || y > 48 || steps[x * 50 + y] !== n - 1) continue;
          at = { x, y };
          moved = true;
        }
      }
      if (!moved) break;
      n--;
    }
    fire.push(EntryScore.damageAt(map, at));
    return fire;
  }

  static choose(entries: Entry[]): { best?: Entry; alternative?: Entry } {
    const best = entries[0];
    if (!best) return {};
    const rest = entries.slice(1);
    const alternative = rest.find((e) => range(e, best) >= Tuning.SIEGE_ALTERNATIVE_APART) ?? rest.find((e) => range(e, best) > 1);
    return { best, alternative };
  }
}
