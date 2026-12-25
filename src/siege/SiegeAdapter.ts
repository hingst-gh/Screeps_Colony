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
  static apply(creep: Creep, order: Order | undefined): string[] {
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
      creep.moveTo(new RoomPosition(x, y, room.name), { reusePath: far ? 3 : 0, range: 0, maxRooms: 1 });
      did.push("move");
    }
    return did;
  }

  static applyAll(squad: Creep[], orders: Orders): void {
    for (const creep of squad) SiegeAdapter.apply(creep, orders.units[creep.id]);
  }
}
