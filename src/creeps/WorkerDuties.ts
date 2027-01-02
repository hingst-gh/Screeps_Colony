import { WallPlan } from "../defense/WallPlan";
import { BuildOrder } from "../build/BuildOrder";
import { Tuning } from "../config/Tuning";
import { SiegePlan } from "../defense/SiegePlan";
import { Matcher } from "../hauling/Matcher";
import { Downgrade } from "../upgrade/Downgrade";
import { RoomView } from "../world/RoomView";

// The jobs a creep with WORK and CARRY parts can be put to, in the order
// its process lists them:
//   fill    top up the spawn and extensions
//   guard   upgrade the controller, but only when it is close to downgrading
//   tower   top up towers
//   shore   mend a rampart that is about to decay away, and nothing more
//   fortify the same, then rebuild ramparts that are gone and raise the
//           line when at war or under siege
//   build   work on construction sites
//   repair  mend containers and roads
//   hub     hand energy in at the colony's drop-off point: storage, or the
//           container beside where storage will stand
//   ground  put energy down on the drop-off tile (when it has no container
//           yet, or the container is full)
//   upgrade upgrade the controller
export type Duty = "fill" | "guard" | "tower" | "shore" | "fortify" | "build" | "repair" | "hub" | "ground" | "upgrade";

export interface DutyOptions {
  by: string; // label of the process giving the orders
  allowHarvest: boolean; // may it dig energy itself when none is lying ready?
  topUp?: boolean; // may it stop for loose energy lying right beside it when partly full?
  only?: { x: number; y: number; range: number }; // fetch energy only from within this range of a point
  skip?: string; // id of a store it must not take from
  hold?: boolean; // take nothing from containers, storage or sources for now (loose energy only)
  floor?: number; // storage may be drawn on down to this much, in place of the usual floor for workers
}

// Gives a worker creep its next task. With an empty creep that means going
// to get energy; with a loaded one it means the first duty on its list that
// has work to do. Returns the reason given, or nothing when there is no work.
export class WorkerDuties {
  static assign(creep: Creep, view: RoomView, duties: Duty[], options: DutyOptions): string | undefined {
    if (creep.memory.task || creep.spawning) return undefined;
    const task =
      creep.store[RESOURCE_ENERGY] === 0
        ? WorkerDuties.fetch(creep, view, options.allowHarvest, options)
        : (options.topUp ? WorkerDuties.topUp(creep, view) : undefined) ?? WorkerDuties.deliver(creep, view, duties);
    if (!task) return undefined;
    task.by = options.by;
    creep.memory.task = task;
    return task.why;
  }

  // Where to get energy: the option that fills the creep best for the least
  // walking, among piles on the ground, tombstones, ruins, containers and
  // storage. Digging it out of a source is the fallback.
  private static fetch(creep: Creep, view: RoomView, allowHarvest: boolean, limits: Pick<DutyOptions, "only" | "skip" | "hold" | "floor"> = {}): TaskMemory | undefined {
    const free = creep.store.getFreeCapacity();
    let best: TaskMemory | undefined;
    let bestScore = 0;
    const consider = (id: string, pos: RoomPosition, amount: number, t: "pickup" | "withdraw", why: string): void => {
      if (id === limits.skip) return;
      if (limits.only && Matcher.range(pos, limits.only) > limits.only.range) return;
      const available = amount - view.reserved(id);
      if (available < Tuning.MIN_PICKUP) return;
      const score = Math.min(free, available) / (Matcher.range(creep.pos, pos) + 5);
      if (score > bestScore) {
        best = { t, id, why };
        bestScore = score;
      }
    };
    const shun = (pos: RoomPosition): boolean => SiegePlan.shunLoose(Memory.colonies?.[view.room.name], pos, view.hostiles, Game.time);
    for (const pile of view.dropped) if (!shun(pile.pos)) consider(pile.id, pile.pos, pile.amount, "pickup", "energy lying on the ground");
    for (const tomb of view.tombstones) if (!shun(tomb.pos)) consider(tomb.id, tomb.pos, tomb.store[RESOURCE_ENERGY], "withdraw", "energy in a tombstone");
    for (const ruin of view.ruins) if (!shun(ruin.pos)) consider(ruin.id, ruin.pos, ruin.store[RESOURCE_ENERGY], "withdraw", "energy in a ruin");
    if (!limits.hold) for (const box of view.containers) consider(box.id, box.pos, box.store[RESOURCE_ENERGY], "withdraw", "energy in a container");
    for (const left of view.loot) consider(left.id, left.pos, left.store[RESOURCE_ENERGY], "withdraw", `energy an earlier owner left in a ${left.structureType}`);
    // The defence reserve: below its floor workers leave the storage
    // alone, in peace too. What is left is for the tower and for
    // spawning defenders. The floor is lower while a force is about,
    // when mending the wall is part of the defence.
    const siegeUntil = Memory.colonies?.[view.room.name]?.siege;
    const usual = SiegePlan.workerFloor(view.room.controller?.level ?? 0, siegeUntil !== undefined && siegeUntil > Game.time);
    const kept = (view.storage?.store[RESOURCE_ENERGY] ?? 0) < (limits.floor !== undefined ? Math.min(usual, limits.floor) : usual);
    if (view.storage && !kept && !limits.hold) consider(view.storage.id, view.storage.pos, view.storage.store[RESOURCE_ENERGY], "withdraw", "energy in storage");
    // A link is only for those told to draw from that spot (upgraders).
    if (limits.only) for (const link of view.links) consider(link.id, link.pos, link.store[RESOURCE_ENERGY], "withdraw", "energy in the link");

    const chosen = best as TaskMemory | undefined;
    if (chosen) {
      view.claim(chosen.id, free);
      return chosen;
    }
    if (!allowHarvest || limits.hold) return undefined;

    // Dig: the nearest source that has energy and a free tile beside it.
    let source: Source | undefined;
    for (const candidate of view.sources) {
      if (candidate.energy === 0 || view.harvesters(candidate.id) >= view.spotsAt(candidate)) continue;
      if (!source || Matcher.range(creep.pos, candidate.pos) < Matcher.range(creep.pos, source.pos)) source = candidate;
    }
    if (!source) return undefined;
    view.addHarvester(source.id);
    return { t: "harvest", id: source.id, why: "no energy lying ready, so digging it" };
  }

  // A partly full creep between two jobs picks up loose energy lying within
  // a couple of tiles, if nobody else is coming for it. It never breaks off
  // a job for this, and never goes looking further away.
  private static topUp(creep: Creep, view: RoomView): TaskMemory | undefined {
    const free = creep.store.getFreeCapacity();
    if (free < Tuning.TOP_UP_MIN) return undefined;
    const near = (pos: RoomPosition): boolean => Matcher.range(creep.pos, pos) <= Tuning.TOP_UP_RANGE && !SiegePlan.shunLoose(Memory.colonies?.[view.room.name], pos, view.hostiles, Game.time);
    const pile = view.dropped.find((p) => near(p.pos) && p.amount - view.reserved(p.id) >= Tuning.TOP_UP_MIN);
    if (pile) {
      view.claim(pile.id, free);
      return { t: "pickup", id: pile.id, why: "topping up from energy lying beside it" };
    }
    const tomb = view.tombstones.find((t) => near(t.pos) && t.store[RESOURCE_ENERGY] - view.reserved(t.id) >= Tuning.TOP_UP_MIN);
    if (tomb) {
      view.claim(tomb.id, free);
      return { t: "withdraw", id: tomb.id, why: "topping up from a tombstone beside it" };
    }
    return undefined;
  }

  // The tiles behind each room's rampart line, kept until the line changes.
  private static insides: Record<string, { at: number; n: number; tiles: Set<number> }> = {};
  private static behindLine(view: RoomView): Set<number> | undefined {
    const wall = Memory.colonies?.[view.room.name]?.wall;
    const spawn = view.spawns[0];
    if (!wall || wall.t.length === 0 || !spawn) return undefined;
    const kept = WorkerDuties.insides[view.room.name];
    if (kept && kept.at === wall.at && kept.n === wall.t.length) return kept.tiles;
    const terrain = view.room.getTerrain();
    const line = new Set(wall.t);
    const tiles = SiegePlan.inside(spawn.pos, line, (x, y) => terrain.get(x, y) !== TERRAIN_MASK_WALL);
    for (const key of line) tiles.delete(key);
    WorkerDuties.insides[view.room.name] = { at: wall.at, n: wall.t.length, tiles };
    return tiles;
  }

  // Where to stand to mend a rampart an enemy is breaking: behind the
  // line, within 3 tiles of the rampart, more than 3 from every armed
  // enemy, on no building and no other creep. The nearest such tile.
  static mendSpot(creep: Creep, view: RoomView, rampart: RoomPosition, armed: Creep[]): { x: number; y: number } | undefined {
    const behind = WorkerDuties.behindLine(view);
    if (!behind) return undefined;
    const terrain = view.room.getTerrain();
    let best: { x: number; y: number } | undefined;
    let bestRange = Infinity;
    for (let x = Math.max(1, rampart.x - 3); x <= Math.min(48, rampart.x + 3); x++) {
      for (let y = Math.max(1, rampart.y - 3); y <= Math.min(48, rampart.y + 3); y++) {
        if (!behind.has(x * 50 + y) || terrain.get(x, y) === TERRAIN_MASK_WALL) continue;
        if (armed.some((h) => Math.max(Math.abs(h.pos.x - x), Math.abs(h.pos.y - y)) <= 3)) continue;
        const range = Math.max(Math.abs(creep.pos.x - x), Math.abs(creep.pos.y - y));
        if (range >= bestRange) continue;
        if (view.structures.some((st) => st.pos.x === x && st.pos.y === y && st.structureType !== STRUCTURE_ROAD && st.structureType !== STRUCTURE_RAMPART && st.structureType !== STRUCTURE_CONTAINER)) continue;
        if (range > 0 && view.myCreeps.some((c) => c.pos.x === x && c.pos.y === y)) continue;
        if (range > 0 && view.myCreeps.some((c) => c.name !== creep.name && c.memory.task?.t === "repair" && c.memory.task.x === x && c.memory.task.y === y)) continue;
        best = { x, y };
        bestRange = range;
      }
    }
    return best;
  }

  private static deliver(creep: Creep, view: RoomView, duties: Duty[]): TaskMemory | undefined {
    for (const duty of duties) {
      const task = WorkerDuties.duty(duty, creep, view);
      if (task) return task;
    }
    return undefined;
  }

  private static duty(duty: Duty, creep: Creep, view: RoomView): TaskMemory | undefined {
    const controller = view.room.controller;
    const carried = creep.store[RESOURCE_ENERGY];
    const nearest = <T extends { pos: RoomPosition }>(list: T[]): T | undefined => {
      let best: T | undefined;
      for (const item of list) {
        if (!best || Matcher.range(creep.pos, item.pos) < Matcher.range(creep.pos, best.pos)) best = item;
      }
      return best;
    };

    switch (duty) {
      case "fill": {
        const target = nearest(
          [...view.spawns, ...view.extensions].filter(
            (s) => s.store.getFreeCapacity(RESOURCE_ENERGY) - view.incoming(s.id) > 0,
          ),
        );
        if (!target) return undefined;
        view.promise(target.id, carried);
        return { t: "transfer", id: target.id, why: "the spawn or an extension needs energy" };
      }
      case "guard": {
        if (!controller?.my || controller.ticksToDowngrade >= Downgrade.guardBelow(controller.level)) return undefined;
        return { t: "upgrade", id: controller.id, why: controller.ticksToDowngrade < Tuning.CONTROLLER_GUARD_TICKS ? `controller downgrades in ${controller.ticksToDowngrade} ticks` : `keeping the downgrade timer (${controller.ticksToDowngrade}) above ${Downgrade.safeModeFloor(controller.level)}, under which the game refuses safe mode` };
      }
      case "tower": {
        const target = nearest(
          view.towers.filter(
            (t) =>
              t.store[RESOURCE_ENERGY] < Tuning.TOWER_REFILL_BELOW &&
              t.store.getFreeCapacity(RESOURCE_ENERGY) - view.incoming(t.id) > 0,
          ),
        );
        if (!target) return undefined;
        view.promise(target.id, carried);
        return { t: "transfer", id: target.id, why: "a tower is low on energy" };
      }
      case "shore": {
        // A rampart is built with 1 hit and loses 300 every 100 ticks
        // (engine: RAMPART_DECAY_AMOUNT, RAMPART_DECAY_TIME), so a new
        // one is gone within 100 ticks unless somebody mends it.
        const target = nearest(
          view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && !WallPlan.retired(Memory.colonies?.[view.room.name], s.pos) && s.hits < Tuning.RAMPART_URGENT_HITS),
        );
        if (!target) return undefined;
        return { t: "repair", id: target.id, why: "a rampart is about to decay away" };
      }
      case "fortify": {
        // A nuke on its way: the ramparts over the buildings to keep
        // come before everything else, in the order they are listed.
        const nuke = Memory.colonies?.[view.room.name]?.nuke;
        if (nuke && nuke.left > 0) {
          const site = view.sites.find((x) => x.structureType === STRUCTURE_RAMPART && nuke.need[x.pos.x * 50 + x.pos.y] !== undefined);
          if (site) return { t: "build", id: site.id, why: "a nuke is coming: a rampart over a building to keep" };
          const low = view.structures.find((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && !WallPlan.retired(Memory.colonies?.[view.room.name], s.pos) && s.hits < (nuke.need[s.pos.x * 50 + s.pos.y] ?? 0));
          if (low) return { t: "repair", id: low.id, why: "a nuke is coming: raising the rampart over a building to keep" };
        }
        const target = nearest(
          view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART && !WallPlan.retired(Memory.colonies?.[view.room.name], s.pos) && s.hits < Tuning.RAMPART_URGENT_HITS),
        );
        if (target) return { t: "repair", id: target.id, why: "a rampart is about to decay away" };
        // A rampart that is gone comes before raising those that stand:
        // with no enemy in the room, its site is built first. A hole in
        // the line is worth more than height on the rest of it.
        // Not ahead of a spawn, tower or extension in quiet times: those
        // come first then (layout/BuildOrder.ts, QUIET), and this rule
        // had builders on new ramparts while extension sites waited and
        // held the upgraders back (seen live).
        const colonyNow = Memory.colonies?.[view.room.name];
        const calm = colonyNow?.war === undefined && !(colonyNow?.siege !== undefined && colonyNow.siege > Game.time);
        // Only before storage stands: from then on the wall is due and
        // a room has most of its extensions.
        const first = calm && !view.storage && view.sites.some((x) => x.structureType === STRUCTURE_SPAWN || x.structureType === STRUCTURE_TOWER || x.structureType === STRUCTURE_EXTENSION);
        if (view.hostiles.length === 0 && !first) {
          const gap = nearest(view.sites.filter((x) => x.structureType === STRUCTURE_RAMPART));
          if (gap) return { t: "build", id: gap.id, why: "rebuilding a rampart that is gone, before raising the others" };
        }
        // At war the wall comes before other building: the weakest
        // rampart first, up to the higher goal.
        // An enemy force here or next door: the most damaged rampart,
        // whatever its goal. That is the one being taken down.
        const siege = Memory.colonies?.[view.room.name]?.siege;
        if (siege !== undefined && siege > Game.time) {
          // RULE: the rampart being taken down is one an armed enemy
          // can reach, not the lowest in the room. (Sim Lab, level 8:
          // six builders raised the young ramparts over the towers
          // while the line rampart beside the enemy lost 1,900 a tick
          // and fell; their 30 WORK mend 3,000 a tick.)
          const armed = view.hostiles.filter((h) => h.body.some((p) => p.type === ATTACK || p.type === RANGED_ATTACK || p.type === WORK));
          const mine = view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && !WallPlan.retired(Memory.colonies?.[view.room.name], s.pos) && s.hits < s.hitsMax);
          // It is mended from a tile behind the line that no armed
          // enemy reaches: more than 3 tiles from each of them. Where
          // there is no such tile, it cannot be mended by hand. (Second
          // replay: builders stood 3 tiles from a shooter, were shot,
          // stepped away, came back, and lost their WORK parts.)
          const under = mine.filter((s) => armed.some((h) => h.pos.getRangeTo(s) <= 3)).sort((a, b) => a.hits - b.hits || creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b));
          // The few safe tiles go to those with the most WORK: a
          // builder with under half the WORK of the largest one here
          // leaves them free.
          const works = (c: Creep): number => c.body.filter((p) => p.type === WORK && p.hits > 0).length;
          const most = Math.max(0, ...view.myCreeps.filter((c) => c.memory.role === "builder" && !c.spawning).map(works));
          for (const pressed of works(creep) * 2 >= most ? under.slice(0, 3) : []) {
            const spot = WorkerDuties.mendSpot(creep, view, pressed.pos, armed);
            if (spot) return { t: "repair", id: pressed.id, x: spot.x, y: spot.y, why: "under siege: mending the rampart the enemy is breaking" };
          }
          // A mason is for the rampart under fire only. With an armed
          // enemy in the room and nothing it can mend, it waits: three
          // of them raising other ramparts spent 50 energy a tick that
          // the wall under fire needed later (fifth replay).
          if (armed.length > 0 && creep.memory.req === "mason") return undefined;
          const hit = mine
            // With an enemy in the room, the one being taken down. In
            // a lull the line rises evenly: ramparts within one step
            // of each other count as equal and the nearest is taken,
            // so builders spread out instead of all raising the same.
            .sort((a, b) => {
              const lull = view.hostiles.length === 0 ? Tuning.RAMPART_RAISE_STEP : 1;
              return Math.floor(a.hits / lull) - Math.floor(b.hits / lull) || creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b);
            })[0];
          if (hit) return { t: "repair", id: hit.id, why: "under siege: mending the weakest rampart" };
        }
        if (Memory.colonies?.[view.room.name]?.war === undefined) return undefined;
        const goal = SiegePlan.rampartGoal(controller?.level ?? 0, true, Memory.colonies?.[view.room.name]?.raise === true);
        const step = Tuning.RAMPART_RAISE_STEP;
        const weak = view.structures
          .filter((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && !WallPlan.retired(Memory.colonies?.[view.room.name], s.pos) && s.hits < goal)
          .sort((a, b) => Math.floor(a.hits / step) - Math.floor(b.hits / step) || creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b))[0];
        if (!weak) return undefined;
        return { t: "repair", id: weak.id, why: "at war: raising the weakest rampart" };
      }
      case "build": {
        // The order is in BuildOrder: a nearly finished site, then the most
        // important kind, then the one closest to done.
        const colony = Memory.colonies?.[view.room.name];
        const quiet = view.hostiles.length === 0 && colony?.war === undefined && !(colony?.siege !== undefined && colony.siege > Game.time);
        const site = BuildOrder.next(view.sites, quiet);
        if (!site) return undefined;
        return { t: "build", id: site.id, why: `building a ${site.structureType}` };
      }
      case "repair": {
        // Worn roads and containers first, the nearest. Then ramparts
        // that have fallen a fifth below their goal: the weakest first,
        // so the whole line rises together and has no soft spot.
        const worn = nearest(
          view.structures.filter(
            (s) =>
              (s.structureType === STRUCTURE_CONTAINER || s.structureType === STRUCTURE_ROAD) &&
              s.hits < s.hitsMax * Tuning.REPAIR_BELOW &&
              // Once storage stands, the container it replaced is not mended.
              !view.isRetired(s.id),
          ),
        );
        // The higher goal in peace while the room is braced (BuildProcess).
        const goal = (Tuning.RAMPART_HITS[controller?.level ?? 0] ?? 0) * (Memory.colonies?.[view.room.name]?.brace === true ? Tuning.WAR_RAMPART_FACTOR : 1);
        const step = Tuning.RAMPART_RAISE_STEP;
        const weak = view.structures
          .filter((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && !WallPlan.retired(Memory.colonies?.[view.room.name], s.pos) && s.hits < Tuning.RAMPART_KEEP_SHARE * goal)
          .sort((a, b) => Math.floor(a.hits / step) - Math.floor(b.hits / step) || creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b))[0];
        const target = worn ?? weak;
        if (!target) return undefined;
        return {
          t: "repair",
          id: target.id,
          why: target.structureType === STRUCTURE_RAMPART ? "a rampart is below its goal" : `a ${target.structureType} is under half health`,
        };
      }
      case "hub": {
        const box = [view.storage, view.hubContainer].find(
          (s) => s !== undefined && s.store.getFreeCapacity(RESOURCE_ENERGY) - view.incoming(s.id) > 0,
        );
        if (!box) return undefined;
        view.promise(box.id, carried);
        return { t: "transfer", id: box.id, why: "handing energy in at the colony's drop-off point" };
      }
      case "ground": {
        const hub = view.hub;
        if (!hub) return undefined;
        return { t: "drop", id: "", room: view.room.name, x: hub.x, y: hub.y, why: "leaving energy at the colony's drop-off point; its container is not built yet or is full" };
      }
      case "upgrade": {
        if (!controller?.my) return undefined;
        return { t: "upgrade", id: controller.id, why: "nothing more urgent, so upgrading the controller" };
      }
    }
  }
}
