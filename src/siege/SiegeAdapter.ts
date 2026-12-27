import { Battle, Order, Orders, Part, Unit } from "../combat/BattleSim";
import { SiegeMap } from "./EntryScore";
import { SiegeTargets } from "./SiegeTargets";

// Between the game and the squad's mind. It turns the target room into
// the plain `Battle` that SquadBrain reads, and turns the orders that
// come back into game commands for our creeps.
const TOUGH_SHARE: Record<string, number> = { GO: 0.7, GHO2: 0.5, XGHO2: 0.3 };
const TIER: Record<string, number> = {
  UH: 2, UH2O: 3, XUH2O: 4, KO: 2, KHO2: 3, XKHO2: 4, LO: 2, LHO2: 3, XLHO2: 4, ZH: 2, ZH2O: 3, XZH2O: 4, ZO: 2, ZHO2: 3, XZHO2: 4,
};
const KIND: Record<string, Part> = { attack: "attack", ranged_attack: "ranged", heal: "heal", work: "work", move: "move", tough: "tough" };

const STEP_OF: Record<number, [number, number]> = { 1: [0, -1], 2: [1, -1], 3: [1, 0], 4: [1, 1], 5: [0, 1], 6: [-1, 1], 7: [-1, 0], 8: [-1, -1] };
// Directions as the game numbers them, from 1 at the top, clockwise.
const STEP: Record<string, DirectionConstant> = { "0,-1": 1, "1,-1": 2, "1,0": 3, "1,1": 4, "0,1": 5, "-1,1": 6, "-1,0": 7, "-1,-1": 8 };

// What a standing creep of the squad costs a path that could go round it.
const MATE_COST = 4;

interface Ctx {
  squad: Creep[];
  orders: Orders;
  swapped: Set<string>;
  costs?: CostMatrix; // the room for this tick's paths, built once
}

export class SiegeAdapter {
  // A creep as the battle model sees it. Boosts become a multiplier for
  // each kind of part (the average, where only some parts are boosted).
  static unit(creep: Creep, side: 0 | 1): Unit {
    const body: Part[] = [];
    const sum: Partial<Record<Part, number>> = {};
    const n: Partial<Record<Part, number>> = {};
    let tough: number | undefined;
    for (const p of creep.body) {
      const kind = KIND[p.type] ?? "other";
      body.push(kind);
      const boost = typeof p.boost === "string" ? p.boost : undefined;
      if (kind === "tough" && boost && TOUGH_SHARE[boost]) tough = Math.min(tough ?? 1, TOUGH_SHARE[boost]);
      n[kind] = (n[kind] ?? 0) + 1;
      sum[kind] = (sum[kind] ?? 0) + (boost ? (TIER[boost] ?? 1) : 1);
    }
    const unit: Unit = { id: creep.id, side, x: creep.pos.x, y: creep.pos.y, body, hits: creep.hits };
    const boost: Partial<Record<Part, number>> = {};
    for (const kind of ["attack", "ranged", "heal", "work", "move"] as Part[]) if (n[kind] && sum[kind]! > n[kind]!) boost[kind] = sum[kind]! / n[kind]!;
    if (Object.keys(boost).length > 0) unit.boost = boost;
    if (tough !== undefined) unit.tough = tough;
    if (creep.ticksToLive !== undefined) unit.life = creep.ticksToLive;
    return unit;
  }

  // The fight in the target room as plain data: our squad is side 1,
  // everything of the defender side 0. `extra` are buildings the squad
  // is to break that are not walls (a tower, a spawn); they are listed
  // with the walls so the same orders can be given for them.
  static battle(room: Room, squad: Creep[], hostiles: Creep[], map: SiegeMap, extra: Array<{ x: number; y: number; hits: number }> = []): Battle {
    const ramparts: Battle["ramparts"] = {};
    for (const b of map.barriers) {
      const k = b.x * 50 + b.y;
      ramparts[k] = { side: 0, hits: (ramparts[k]?.hits ?? 0) + b.hits };
    }
    for (const e of extra) if (!ramparts[e.x * 50 + e.y]) ramparts[e.x * 50 + e.y] = { side: 0, hits: e.hits };
    const solid = new Set<number>(map.solid.map((s) => s.x * 50 + s.y));
    for (const e of extra) solid.delete(e.x * 50 + e.y);
    const towers = room
      .find(FIND_STRUCTURES)
      .filter((s): s is StructureTower => s.structureType === STRUCTURE_TOWER && !s.my)
      .map((t) => ({ side: 0 as const, x: t.pos.x, y: t.pos.y, energy: t.store.getUsedCapacity(RESOURCE_ENERGY) }));
    // A defender's power creep is a target like any other, and a prize:
    // once killed it cannot return for 8 hours. It has no body parts.
    const powers: Unit[] = room
      .find(FIND_HOSTILE_POWER_CREEPS)
      .filter((p) => !SiegeTargets.friend(p.owner.username))
      .map((p) => ({ id: p.id, side: 0 as const, x: p.pos.x, y: p.pos.y, body: Array<Part>(Math.max(1, Math.ceil(p.hitsMax / 100))).fill("other"), hits: p.hits }));
    return {
      units: [...squad.map((c) => SiegeAdapter.unit(c, 1)), ...hostiles.map((c) => SiegeAdapter.unit(c, 0)), ...powers],
      towers,
      ramparts,
      blocked: (x, y) => !map.walkable(x, y) || solid.has(x * 50 + y),
    };
  }

  // Carries out one creep's order. Returns what it did, for the log.
  static apply(creep: Creep, order: Order | undefined, safe?: Set<number>, ctx?: Ctx): string[] {
    const did: string[] = [];
    if (!order) return did;
    const room = creep.room;
    const byId = (id: string | undefined): Creep | undefined => (id ? (Game.getObjectById(id as Id<Creep>) ?? undefined) : undefined);
    const patient = byId(order.heal);
    let healedFar = false;
    let struck = false;
    if (patient) {
      if (creep.pos.getRangeTo(patient) <= 1) {
        creep.heal(patient);
        did.push("heal");
        struck = true; // healing and a close attack or dismantling exclude each other
      } else if (creep.pos.getRangeTo(patient) <= 3) {
        creep.rangedHeal(patient);
        did.push("rangedHeal");
        healedFar = true;
        struck = true;
      }
    }
    const foe = byId(order.attack);
    if (foe && !struck && creep.pos.getRangeTo(foe) <= 1) {
      creep.attack(foe);
      did.push("attack");
      struck = true;
    }
    const shot = byId(order.ranged);
    let fired = false;
    if (shot && !healedFar && creep.pos.getRangeTo(shot) <= 3) {
      creep.rangedAttack(shot);
      did.push("rangedAttack");
      fired = true;
    }
    if (order.wreck !== undefined) {
      const x = Math.floor(order.wreck / 50);
      const y = order.wreck % 50;
      const here = room.find(FIND_STRUCTURES).filter((s) => s.pos.x === x && s.pos.y === y);
      // The cover first: nothing under a rampart can be hurt.
      const target = here.find((s) => s.structureType === STRUCTURE_RAMPART) ?? here.find((s) => s.structureType === STRUCTURE_WALL) ?? here.find((s) => s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_CONTAINER);
      if (target) {
        const range = creep.pos.getRangeTo(target);
        const has = (part: BodyPartConstant): boolean => creep.body.some((p) => p.type === part && p.hits > 0);
        if (range <= 1 && !struck && has(WORK)) {
          creep.dismantle(target);
          did.push("dismantle");
        } else if (range <= 1 && !struck && has(ATTACK)) {
          creep.attack(target);
          did.push("attack");
        } else if (range <= 3 && !fired && !healedFar && has(RANGED_ATTACK)) {
          creep.rangedAttack(target);
          did.push("rangedAttack");
        }
      }
    }
    if (order.move && (order.move.x !== creep.pos.x || order.move.y !== creep.pos.y)) {
      const x = Math.max(1, Math.min(48, order.move.x));
      const y = Math.max(1, Math.min(48, order.move.y));
      // A fresh path every tick near the goal, where others stand in the
      // way; a kept one on the long walk across the room, to save CPU.
      const far = Math.max(Math.abs(x - creep.pos.x), Math.abs(y - creep.pos.y)) > 6;
      const step = safe ? SiegeAdapter.safeStep(creep, { x, y }, safe) : undefined;
      if (step !== undefined && step <= 0) {
        // On safe ground with the way blocked for now. One of the squad
        // standing still on the next tile changes places with it: the
        // safe ground is often one tile wide. Else it waits.
        const dir = -step as DirectionConstant;
        const [dx, dy] = STEP_OF[dir] ?? [0, 0];
        const mate = dir && ctx ? ctx.squad.find((c) => c.id !== creep.id && c.pos.x === creep.pos.x + dx && c.pos.y === creep.pos.y + dy) : undefined;
        const still = mate && !ctx!.swapped.has(mate.id) && !ctx!.swapped.has(creep.id) && SiegeAdapter.rests(mate, ctx!.orders.units[mate.id]);
        if (mate && still) {
          creep.move(dir);
          mate.move((((dir + 3) % 8) + 1) as DirectionConstant);
          ctx!.swapped.add(mate.id);
          ctx!.swapped.add(creep.id);
          did.push("move");
        }
      } else if (step) creep.move(step as DirectionConstant);
      else if (!ctx || !SiegeAdapter.blockStep(creep, { x, y }, ctx)) creep.moveTo(new RoomPosition(x, y, room.name), { reusePath: far ? 3 : 0, range: 0, maxRooms: 1 });
      did.push("move");
    }
    return did;
  }

  // `safe`: the tiles a squad that shoots from a distance may walk on
  // (EntryScore.safeGround). Its creeps then keep to those tiles.
  static applyAll(squad: Creep[], orders: Orders, safe?: Set<number>): void {
    const ctx: Ctx = { squad, orders, swapped: new Set<string>() };
    for (const creep of squad) {
      // One that changed places this tick has moved already.
      if (ctx.swapped.has(creep.id)) SiegeAdapter.apply(creep, { ...orders.units[creep.id], move: undefined }, safe, ctx);
      else SiegeAdapter.apply(creep, orders.units[creep.id], safe, ctx);
    }
  }

  // One step toward a tile for a creep of a squad, the squad's own
  // creeps not counted as closed ground.
  //
  // WHY: the game's own moveTo treats every creep as a wall. In a
  // passage one tile wide (seen in self-play: the strip between the
  // room's edge and the defender's ramparts) a squad standing in line
  // then has no way past itself: wreckers waited for healers whose
  // tiles the wreckers stood on, and one creep set off on a way round
  // through the whole room, alone under the towers.
  //
  // RULE: the path is laid as if the squad were not there (a mate
  // standing still costs a little, so free ground is preferred). Where
  // the next tile holds a mate that stands still, the two change
  // places; where it holds one that is moving, the step is ordered and
  // succeeds if the mate gets away. The room's edge is never walked.
  // Returns false when no step could be found, for the caller to fall
  // back on moveTo.
  private static blockStep(creep: Creep, to: { x: number; y: number }, ctx: Ctx): boolean {
    const room = creep.room;
    if (!ctx.costs) {
      const costs = new PathFinder.CostMatrix();
      const closed: Array<{ x: number; y: number }> = [];
      for (const s of room.find(FIND_STRUCTURES)) {
        if (s.structureType === STRUCTURE_ROAD) costs.set(s.pos.x, s.pos.y, 1);
        else if (s.structureType === STRUCTURE_CONTAINER) continue;
        else if (s.structureType === STRUCTURE_RAMPART) {
          const rampart = s as StructureRampart;
          if (!rampart.my && !rampart.isPublic) closed.push(s.pos);
        } else closed.push(s.pos);
      }
      const ours = new Set(ctx.squad.map((c) => c.id));
      for (const c of room.find(FIND_CREEPS)) if (!ours.has(c.id)) closed.push(c.pos);
      for (const c of ctx.squad) {
        if (c.pos.roomName !== room.name || !SiegeAdapter.rests(c, ctx.orders.units[c.id])) continue;
        costs.set(c.pos.x, c.pos.y, MATE_COST);
      }
      for (const p of closed) costs.set(p.x, p.y, 255);
      for (let i = 0; i < 50; i++) {
        costs.set(i, 0, 255);
        costs.set(i, 49, 255);
        costs.set(0, i, 255);
        costs.set(49, i, 255);
      }
      ctx.costs = costs;
    }
    const costs = ctx.costs;
    const found = PathFinder.search(creep.pos, { pos: new RoomPosition(to.x, to.y, room.name), range: 0 }, { maxRooms: 1, plainCost: 1, swampCost: 5, maxOps: 2000, roomCallback: (name: string) => (name === room.name ? costs : false) });
    const next = found.path[0];
    if (!next || next.roomName !== room.name) return false;
    const dir = STEP[`${next.x - creep.pos.x},${next.y - creep.pos.y}`];
    if (!dir) return false;
    const mate = ctx.squad.find((c) => c.id !== creep.id && c.pos.roomName === room.name && c.pos.x === next.x && c.pos.y === next.y);
    if (mate && SiegeAdapter.rests(mate, ctx.orders.units[mate.id])) {
      // One change of places a tick for each creep.
      if (ctx.swapped.has(mate.id) || ctx.swapped.has(creep.id)) return true;
      mate.move((((dir + 3) % 8) + 1) as DirectionConstant);
      ctx.swapped.add(mate.id);
      ctx.swapped.add(creep.id);
    }
    creep.move(dir);
    return true;
  }

  // Whether a creep is told to stay where it is this tick.
  private static rests(creep: Creep, order: Order | undefined): boolean {
    return !order?.move || (order.move.x === creep.pos.x && order.move.y === creep.pos.y);
  }

  // The next step toward a tile over safe ground only, as a direction.
  // Other creeps are walked around where there is room; where one stands
  // in the only way, the direction comes back negative (wait, or change
  // places). 0: on safe ground with no way at all. Undefined: no safe
  // way and not on safe ground itself, so the caller walks as usual.
  static safeStep(creep: Creep, to: { x: number; y: number }, safe: Set<number>): number | undefined {
    const taken = new Set<number>();
    for (const c of creep.room.find(FIND_CREEPS)) if (c.id !== creep.id) taken.add(c.pos.x * 50 + c.pos.y);
    const goal = to.x * 50 + to.y;
    const here = creep.pos.x * 50 + creep.pos.y;
    const flood = (around: boolean): Map<number, number> => {
      const dist = new Map<number, number>([[goal, 0]]);
      const queue = [goal];
      for (let head = 0; head < queue.length && !dist.has(here); head++) {
        const k = queue[head];
        const x = Math.floor(k / 50);
        const y = k % 50;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const nx = x + dx;
            const ny = y + dy;
            const nk = nx * 50 + ny;
            if ((dx === 0 && dy === 0) || nx < 0 || ny < 0 || nx > 49 || ny > 49 || dist.has(nk)) continue;
            if (nk !== here && (!safe.has(nk) || (around && taken.has(nk)))) continue;
            dist.set(nk, dist.get(k)! + 1);
            queue.push(nk);
          }
        }
      }
      return dist;
    };
    for (const around of [true, false]) {
      const dist = flood(around);
      const mine = dist.get(here);
      if (mine === undefined) continue;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const nk = (creep.pos.x + dx) * 50 + creep.pos.y + dy;
          if ((dx === 0 && dy === 0) || dist.get(nk) !== mine - 1 || taken.has(nk)) continue;
          return STEP[`${dx},${dy}`];
        }
      }
      // A way exists, with another creep on its next tile.
      if (!around) {
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const nk = (creep.pos.x + dx) * 50 + creep.pos.y + dy;
            if ((dx !== 0 || dy !== 0) && dist.get(nk) === mine - 1) return -STEP[`${dx},${dy}`];
          }
        }
        return 0;
      }
    }
    return safe.has(here) ? 0 : undefined;
  }
}
