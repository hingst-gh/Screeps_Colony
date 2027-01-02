import { WallPlan } from "../../defense/WallPlan";
import { Bodies } from "../../creeps/Bodies";
import { LimitedPlan, Standing } from "../../layout/LimitedPlan";
import { RoomCosts } from "../../movement/RoomCosts";
import { LeftoverGoal, LeftoverPlan } from "../../layout/LeftoverPlan";
import { Mover } from "../../movement/Mover";
import { ColonyStore } from "../../colony/ColonyStore";
import { LabPlan } from "../../labs/LabPlan";
import { Tuning } from "../../config/Tuning";
import { ThreatModel } from "../../defense/ThreatModel";
import { SiegePlan } from "../../defense/SiegePlan";
import { WallPace } from "../../defense/WallPace";
import { BuildOrder } from "../../build/BuildOrder";
import { LateBuilds } from "../../build/LateBuilds";
import { Duty, WorkerDuties } from "../../creeps/WorkerDuties";
import { Placement } from "../../layout/Placement";
import { RoadPlan } from "../../layout/RoadPlan";
import { RoomView } from "../../world/RoomView";
import { Downgrade } from "../../upgrade/Downgrade";
import { ColonyChild } from "./ColonyChild";

// Another player's buildings that block the way and can be removed when
// they do. Storage and the like are left alone while they hold anything.
const LEFTOVER_TYPES: string[] = ["rampart", "spawn", "extension", "tower", "storage", "link", "lab", "terminal", "factory", "observer", "nuker", "powerSpawn"];

// Decides what gets built and where, and directs the builders.
//
// What it places today: a container beside each source and one by the
// controller (from stage 2), extensions up to what the controller level
// allows, and towers likewise.
// Structures the old bot or the player placed are counted, never moved.
export class BuildProcess extends ColonyChild {
  static readonly TYPE = "build";
  private static readonly DUTIES: Duty[] = ["guard", "fortify", "build", "repair", "upgrade"];

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = this.roomName;

    // Planning is the costly part and little changes tick to tick.
    // A new controller level allows new structures, so plan again at once.
    const level = view.room.controller?.level ?? 0;
    if (Game.time >= ((this.state.nextPlan as number | undefined) ?? 0) || this.state.level !== level) {
      this.plan(view);
      this.state.nextPlan = Game.time + 25;
      this.state.level = level;
    }

    const sites = view.sites;
    const builders = ColonyStore.byRole(room, "builder");
    const war = this.colony.war !== undefined;
    // At war: may the walls go past the usual goal, and are they there yet?
    if (war) {
      if (SiegePlan.raising(this.colony.raise === true, view.storage?.store[RESOURCE_ENERGY])) this.colony.raise = true;
      else delete this.colony.raise;
      const ctrl = view.room.controller;
      const exposed = (ctrl?.safeMode ?? 0) > 0 || (ctrl?.safeModeCooldown ?? 0) > 0;
      if (SiegePlan.spending(this.colony.spend === true, view.storage?.store[RESOURCE_ENERGY], exposed)) this.colony.spend = true;
      else delete this.colony.spend;
      const full = SiegePlan.rampartGoal(level, true);
      if (view.structures.some((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && !WallPlan.retired(this.colony, s.pos) && s.hits < 0.9 * full)) this.colony.wallLow = true;
      else delete this.colony.wallLow;
    } else {
      delete this.colony.raise;
      delete this.colony.spend;
      delete this.colony.wallLow;
    }
    // In peace, in a room open to every player (or soon): the higher
    // goal from spare energy. One builder does it; nothing else waits.
    const status = Game.map.getRoomStatus?.(room);
    if (!war && SiegePlan.bracing(this.colony.brace === true, view.storage?.store[RESOURCE_ENERGY], SiegePlan.open(status?.status, status?.timestamp, Date.now()))) this.colony.brace = true;
    else delete this.colony.brace;
    const rampartGoal = SiegePlan.rampartGoal(level, war || this.colony.brace === true, war ? this.colony.raise === true : true);
    const weakRamparts = view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART && !WallPlan.retired(this.colony, s.pos) && s.hits < (war ? 1 : Tuning.RAMPART_KEEP_SHARE) * rampartGoal).length;
    // The schedule for a line under its goal in a room that is open or
    // opens on a date (WallPace). Kept while a rampart is under the
    // goal; behind only counts with nothing left to build, so the
    // storage it opens goes to the line.
    if (!war && weakRamparts > 0 && view.storage) {
      const base = Tuning.RAMPART_HITS[level] ?? 0;
      const line = view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && !WallPlan.retired(this.colony, s.pos));
      const sum = line.reduce((all, s) => all + Math.min(s.hits, base), 0);
      const target = line.length * base * Tuning.RAMPART_KEEP_SHARE;
      // More ramparts to raise (nubs, one over a new building): the
      // schedule begins again from what stands, so the new ones are
      // not all owed at once.
      if (this.colony.pace && this.colony.pace.n !== line.length) delete this.colony.pace;
      if (!this.colony.pace) {
        const by = WallPace.due(status?.status, status?.timestamp, Game.time, Date.now(), WallPace.tickMs(Game.time, Date.now()));
        if (by !== undefined) this.colony.pace = { at: Game.time, sum, by, n: line.length };
      }
      if (this.colony.pace) {
        // RULE: sites of late buildings do not stop the schedule.
        // Builders leave those alone for part of their time and mend
        // (see `mend` below), and that is when the lower floor
        // applies. (Seen live: three lab sites that storage was too
        // low to build kept a line 181,000 hits behind its schedule
        // from being helped.)
        const waiting = sites.every((s) => BuildOrder.LATE.includes(s.structureType) || s.structureType === STRUCTURE_ROAD);
        if (sum < target && (sites.length === 0 || waiting) && WallPace.behind(this.colony.pace, target, sum, Game.time)) this.colony.pace.low = true;
        else delete this.colony.pace.low;
        this.state.pace = `${Math.round(sum / 1000)}k of ${Math.round(target / 1000)}k, due ${Math.round(WallPace.expected(this.colony.pace, target, Game.time) / 1000)}k`;
      }
    } else {
      WallPace.tickMs(Game.time, Date.now());
      delete this.colony.pace;
      delete this.state.pace;
    }
    // Roads and containers wear out; someone has to mend them.
    const worn = view.structures.filter(
      (s) =>
        (s.structureType === STRUCTURE_ROAD || s.structureType === STRUCTURE_CONTAINER) &&
        s.hits < s.hitsMax * Tuning.REPAIR_BELOW &&
        !view.isRetired(s.id),
    ).length;
    // An enemy force here or next door: builders mend the rampart under
    // attack from inside the wall. One WORK part mends 100 a tick, and
    // one of theirs takes down 50.
    const siege = this.colony.siege !== undefined && this.colony.siege > Game.time && view.structures.some((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my);
    if (this.stage >= 2 && (sites.length > 0 || weakRamparts > 0 || worn > 0 || siege || (this.colony.nuke?.left ?? 0) > 0)) {
      // More builders only once safe mode is over: until then nothing
      // can be damaged, and the spawn is making defenders.
      // Before storage: energy lying unused in the containers buys
      // more hands, so the sites are done sooner and the miners do not
      // dig into full containers.
      const unused = view.storage ? 0 : view.containers.reduce((sum, c) => sum + c.store[RESOURCE_ENERGY], 0);
      const extra = sites.length > 0 ? Math.min(Tuning.BUILDERS_SPARE_MAX - Tuning.BUILDERS, Math.floor(unused / Tuning.BUILDER_PER_SPARE)) : 0;
      this.state.extra = extra;
      // RULE: with nothing left to build, ramparts under their goal and
      // storage over the reserve kept for now, the usual two builders
      // stay: the energy is there and the line is what it is for.
      // (Seen live: no sites, 59,419 stored against a reserve of
      // 40,500, one builder, and the line rose 50 hits a tick where 87
      // were needed.)
      const spare = view.storage !== undefined && this.colony.reserveFrom?.now !== undefined && view.storage.store[RESOURCE_ENERGY] >= this.colony.reserveFrom.now;
      // RULE: the same two while the line is behind its schedule
      // (WallPace), whatever storage holds: one builder of five WORK
      // parts raises about 150 to 300 hits a tick with its walks, and
      // the schedule asks 220 to 300. (Seen live: a line 176,000 hits
      // behind and falling further with one builder allowed to draw
      // on storage; a room with two rose 417 a tick.)
      // Held for a builder's life once seen: each load puts the line
      // ahead for a few hundred ticks, and a builder taken apart and
      // made again each time would cost more than it mends.
      if (this.colony.pace?.low === true) this.state.behindUntil = Game.time + CREEP_LIFE_TIME;
      else if (!this.colony.pace || ((this.state.behindUntil as number | undefined) ?? 0) <= Game.time) delete this.state.behindUntil;
      const behind = this.state.behindUntil !== undefined;
      const raising = weakRamparts > 0 && (behind || (sites.length === 0 && spare)) && view.room.energyCapacityAvailable >= Tuning.SMALL_ROOM_CAPACITY;
      this.state.raising = raising ? true : undefined;
      const wanted = raising && !siege && !war ? Tuning.BUILDERS : siege && !((view.room.controller?.safeMode ?? 0) > 0)
        ? view.storage && view.storage.store[RESOURCE_ENERGY] < Tuning.SIEGE_STORAGE_FLOOR
          ? Tuning.SIEGE_BUILDERS_LOW
          : Tuning.SIEGE_BUILDERS
        : view.room.energyCapacityAvailable < Tuning.SMALL_ROOM_CAPACITY || (sites.length === 0 && !(war && weakRamparts > 0))
          ? 1
          : war && weakRamparts > 0
            ? Tuning.WAR_BUILDERS
            : Tuning.BUILDERS + extra;
      // Never more builders than the stock can feed, whatever the
      // threat: one, and one more for every BUILDER_PER_STORED in
      // storage. A builder without energy mends nothing.
      // RULE: the stock is read slowly upward: it counts as low as it
      // was a moment ago plus a little a tick. A nearly empty storage
      // jumps by a hauler's whole load and back within ticks. (Seen
      // live: storage swung across the line for a second builder and
      // the line for scrapping one; four builders were taken apart
      // and four made in 570 ticks, 1,000 energy and 45 spawn ticks
      // each, at a spawn 91% busy.)
      const stock = view.storage ? Math.min(view.storage.store[RESOURCE_ENERGY], ((this.state.stock as number | undefined) ?? view.storage.store[RESOURCE_ENERGY]) + Tuning.BUILDER_STOCK_RISE_PER_TICK) : undefined;
      this.state.stock = stock;
      const fed = stock !== undefined ? 1 + Math.floor(stock / Tuning.BUILDER_PER_STORED) : Infinity;
      // RULE: while the only open sites are late buildings and another
      // room has the turn to build its terminal, one builder is enough:
      // the sites here wait, and a second builder would stand by them.
      // (Seen live: two builders ahead of a reserver and three remote
      // haulers at a spawn 89% busy, in a room whose sites barely grew.)
      // Only while they really wait: with storage over the reserve the
      // builders build whoever's turn it is, and share their time with
      // the ramparts. (Seen live: a room with 45,000 stored against a
      // reserve of 40,500 kept one builder on its labs and its rampart
      // line rose 47 hits a tick where 87 were needed.)
      const under = view.storage !== undefined && this.colony.reserveFrom?.now !== undefined && view.storage.store[RESOURCE_ENERGY] < this.colony.reserveFrom.now;
      const waiting = !siege && !war && !behind && under && sites.length > 0 && sites.every((s) => BuildOrder.LATE.includes(s.structureType)) && LateBuilds.share(room) === 0;
      this.state.fewer = waiting && Math.min(wanted, fed) > 1 ? true : undefined;
      const want = waiting ? 1 : Math.min(wanted, fed);
      this.state.builderCap = fed < wanted ? fed : undefined;
      ColonyStore.request(room, {
        key: "builder",
        role: "builder",
        kind: "worker",
        want,
        priority: Tuning.SPAWN_PRIORITY_BUILDER,
        by: this.label,
        reason:
          siege
            ? "an enemy force is here or next door: mending the ramparts they attack"
            : sites.length > 0
            ? `${sites.length} construction sites to build` + (extra > 0 ? `, and ${extra} more builders because ${unused} energy lies unused in the containers` : "")
            : weakRamparts > 0
              ? `${weakRamparts} ramparts below their goal${war ? " (raised: at war)" : ""}${raising ? "; storage is over the reserve, so the usual number of builders raises them" : ""}`
              : `${worn} roads or containers need mending`,
      });
    }

    // RULE: a wall under fire is held by mending it faster than it is
    // broken, where that is cheaper than the attack. Masons are made
    // while an armed enemy is in the room, the spawn is large enough for
    // a body worth the name and storage holds more than the war stock.
    // (Sim Lab, level 8: a boosted squad nothing of ours could hurt took
    // 2,950 a tick off one rampart; six builders of 5 WORK, two of them
    // in reach, gave back 150.)
    const armedNow = view.hostiles.filter((h) => h.body.some((p) => p.type === ATTACK || p.type === RANGED_ATTACK || p.type === WORK));
    const armedHere = armedNow.length > 0 && view.structures.some((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && armedNow.some((h) => h.pos.getRangeTo(s) <= 3));
    // RULE: only once the enemy has pressed a rampart for some ticks.
    // A lone raider the towers kill in a dozen ticks breaks nothing,
    // and a mason takes about a hundred ticks to make. (Seen live: a
    // 33-part builder ordered on the last tick a boosted wrecker was
    // alive, 12 ticks after it came.)
    if (armedHere) this.state.pressedSince = (this.state.pressedSince as number | undefined) ?? Game.time;
    else delete this.state.pressedSince;
    const pressedLong = armedHere && Game.time - (this.state.pressedSince as number) >= Tuning.MASONS_AFTER_TICKS;
    if (siege && pressedLong && !((view.room.controller?.safeMode ?? 0) > 0) && view.room.energyCapacityAvailable >= Tuning.SIEGE_MASON_CAPACITY && (view.storage?.store[RESOURCE_ENERGY] ?? 0) > Tuning.WAR_STOCK_ENERGY) {
      ColonyStore.request(room, {
        key: "mason",
        role: "builder",
        kind: "mason",
        want: Tuning.SIEGE_MASONS,
        priority: Tuning.SPAWN_PRIORITY_BUILDER + 1,
        fullOnly: true,
        by: this.label,
        reason: "an armed enemy is breaking a rampart: large builders to mend it faster than it falls",
      });
      this.state.masons = true;
    } else delete this.state.masons;

    // Builders may dig their own energy only while nobody mines for them.
    const allowHarvest = ColonyStore.byRole(room, "miner").length === 0;
    // While energy is kept for defence, a builder with nothing to build
    // does not spend it on the controller either.
    const kept = SiegePlan.holdUpgrading(this.colony, view.storage?.store[RESOURCE_ENERGY], view.room.controller?.ticksToDowngrade, Game.time, Downgrade.guardBelow(view.room.controller?.level ?? 0));
    const duties = kept ? BuildProcess.DUTIES.filter((d) => d !== "upgrade") : BuildProcess.DUTIES;
    // More builders than the stock can feed, and the storage nearly
    // empty: the ones standing empty are taken apart at the spawn, the
    // one with the least life left first, one at a time. That returns
    // part of what they cost; standing about returns nothing, and they
    // crowd the defenders.
    const cap = this.state.builderCap as number | undefined;
    const spawn = view.spawns[0];
    let surplus: Creep | undefined;
    // Only after the stock has been that low for a while without a break.
    const over = cap !== undefined && builders.length > cap && (view.storage?.store[RESOURCE_ENERGY] ?? 0) < Tuning.RECYCLE_BUILDERS_BELOW;
    if (!over) delete this.state.overSince;
    else this.state.overSince ??= Game.time;
    if (over && spawn && Game.time - (this.state.overSince as number) >= Tuning.RECYCLE_BUILDERS_AFTER_TICKS) {
      surplus = builders
        .filter((c) => !c.spawning && c.store.getUsedCapacity() === 0)
        .sort((a, b) => (a.ticksToLive ?? 1500) - (b.ticksToLive ?? 1500))[0];
    }
    // A large late building shares the income with upgrading
    // (BuildOrder.waitsForUpgrading). Not while enemies are about:
    // builders mend the walls then.
    const reserveNow = this.colony.reserveFrom?.now;
    const hold =
      view.hostiles.length === 0 &&
      !(this.colony.siege !== undefined && this.colony.siege > Game.time) &&
      BuildOrder.waitsForUpgrading(view.sites, view.storage?.store[RESOURCE_ENERGY], reserveNow, Game.time, LateBuilds.share(room));
    this.state.turn = hold && LateBuilds.share(room) === 0;
    // RULE: builders that wait for a late building's turn raise the
    // ramparts for a part of each window. Waiting, they fetch nothing,
    // and with a late site open for days nobody mended the line. (Seen
    // live: from the evening the first terminal site was placed all
    // four rampart lines only decayed, 240,000 down to 181,000 in the
    // weakest room, goal 1,000,000, twelve days before the area's
    // walls come down.)
    // The same share holds while they are not waiting but only late
    // buildings are open: building goes before mending, and 150,000 of
    // labs is most of a day. (Seen live: with storage over the reserve
    // a room built labs without a break and its line lost 14 hits a
    // tick net.)
    const lateOnly = view.sites.some((s) => BuildOrder.LATE.includes(s.structureType)) && view.sites.every((s) => BuildOrder.LATE.includes(s.structureType) || s.structureType === STRUCTURE_ROAD);
    const quiet = view.hostiles.length === 0 && !(this.colony.siege !== undefined && this.colony.siege > Game.time);
    // A builder that waits throughout, for another room's terminal,
    // has nothing else to do: it mends the whole time. (Seen live: 46
    // hits a tick where 64 were needed, the builder idle 55 ticks in
    // 100.)
    const mend =
      (hold || (lateOnly && quiet)) &&
      weakRamparts > 0 &&
      // RULE: and the whole time while the line is behind its
      // schedule: late sites wait for it. (Seen live: a line 503,000
      // hits behind, its two builders put 3,400 energy into ramparts
      // and 4,800 into a lab in 1,200 ticks.)
      (this.state.turn === true || this.colony.pace?.low === true || Game.time % Tuning.LATE_SITE_WINDOW_TICKS >= Tuning.LATE_SITE_WINDOW_TICKS * (1 - Tuning.LATE_SITE_MEND_SHARE));
    for (const creep of builders) {
      if (creep === surplus && spawn) {
        delete creep.memory.task;
        if (creep.pos.getRangeTo(spawn) > 1) Mover.go(creep, spawn, 1);
        else if (spawn.recycleCreep?.(creep) === OK) this.decide(`Took ${creep.name} apart at the spawn: ${builders.length} builders but energy for ${cap}`);
        continue;
      }
      WorkerDuties.assign(creep, view, mend ? duties.filter((d) => d !== "build" && d !== "upgrade") : duties, { by: this.label, allowHarvest, hold: hold && !mend, floor: this.colony.pace?.low && (mend || sites.length === 0) ? WallPace.floor(this.colony.reserveFrom?.now !== undefined ? SiegePlan.savingLine(this.colony.reserveFrom.now) : undefined) : undefined });
    }
    this.state.shared = hold;
    this.state.mend = mend || undefined;

    this.state.builders = builders.length;
    this.state.sites = sites.map(
      (s) => `${s.structureType} at ${s.pos.x},${s.pos.y} (${Math.floor((100 * s.progress) / s.progressTotal)}%)`,
    );
  }

  // Place new construction sites, a few at a time.
  private plan(view: RoomView): void {
    const room = view.room;
    const level = room.controller!.level;
    const anchor = view.spawns[0];
    this.freeSlots(view);
    if (!anchor) {
      // A room just claimed: its first spawn, on the most open ground
      // near the sources and the controller. Settlers from the colony
      // that claimed it build it.
      const sites = room.find(FIND_CONSTRUCTION_SITES);
      const sited = sites.find((s) => s.structureType === STRUCTURE_SPAWN);
      if (!sited) {
        const land = room.getTerrain();
        // Not on a tile an earlier owner's building still stands on.
        const held = new Set(view.structures.filter((s) => s.structureType !== STRUCTURE_ROAD).map((s) => s.pos.x * 50 + s.pos.y));
        const spot = Placement.spawnSpot(
          (x, y) => land.get(x, y) !== TERRAIN_MASK_WALL && !held.has(x * 50 + y),
          [...view.sources.map((s) => s.pos), room.controller!.pos],
          Tuning.SPAWN_SPOT_CLEARANCE,
        );
        if (spot && room.createConstructionSite(spot.x, spot.y, STRUCTURE_SPAWN) === OK) {
          this.decide(`Placed the room's first spawn site at ${spot.x},${spot.y}: the most open ground near the sources and the controller`);
        }
      }
      this.state.note = sited
        ? `No spawn yet: its site at ${sited.pos.x},${sited.pos.y} is ${Math.floor((100 * sited.progress) / sited.progressTotal)}% built. Nothing else is planned until it stands.`
        : "No spawn in this room yet. A site for one is being placed.";
      return;
    }
    delete this.state.note;

    const allSites = room.find(FIND_CONSTRUCTION_SITES);
    // The cap is on extension sites only, so that energy is not spread
    // over many at once. Towers and containers are few and placed regardless,
    // and sites this process did not place (roads, or anything left by a
    // previous bot or the player) do not use the cap up.
    const capped = (type: string): boolean => type === STRUCTURE_EXTENSION;
    let budget = Tuning.MAX_CONSTRUCTION_SITES - allSites.filter((s) => capped(s.structureType)).length;

    const terrain = room.getTerrain();
    const taken = new Set<string>();
    for (const s of view.structures) taken.add(`${s.pos.x},${s.pos.y}`);
    for (const s of allSites) taken.add(`${s.pos.x},${s.pos.y}`);
    // Ground set aside for the labs.
    const labBlock = this.colony.labs;
    if (labBlock && labBlock.x >= 0) for (const t of LabPlan.tiles(labBlock)) taken.add(`${t.x},${t.y}`);
    const walkable = (x: number, y: number): boolean => terrain.get(x, y) !== TERRAIN_MASK_WALL;

    // Tiles kept clear so creeps can always reach sources, the controller
    // and the mineral, and so the spawn's exits stay open.
    const keepClear: RoomPosition[] = [
      ...view.sources.map((s) => s.pos),
      ...room.find(FIND_MINERALS).map((m) => m.pos),
    ];
    const isFree = (x: number, y: number): boolean => {
      if (!walkable(x, y) || taken.has(`${x},${y}`)) return false;
      if (keepClear.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= 2)) return false;
      const c = room.controller!.pos;
      return Math.max(Math.abs(c.x - x), Math.abs(c.y - y)) > 3;
    };

    const place = (px: number, py: number, type: BuildableStructureConstant, why: string): void => {
      if (capped(type) && budget <= 0) return;
      let x = px;
      let y = py;
      // RULE: a costly building that gets a rampart anyway gets it
      // first, and its site only once the rampart stands. The game
      // removes a construction site when another player's creep steps
      // on it, a league member's too; on our rampart only our creeps
      // can stand. (Seen live: a league guard crossing the base walked
      // over a terminal site three times in 800 ticks, at 9,355, 5,475
      // and 325 progress, about 15,000 energy.)
      if (Tuning.RAMPART_OVER_LATE.includes(type)) {
        // The tile its rampart was begun on is kept for it: the rampart
        // makes the tile look taken, and the next free one would get a
        // rampart in turn.
        const ahead = (this.state.ahead ??= {}) as Record<string, string>;
        const at = (ax: number, ay: number): { structureType: string; my?: boolean }[] =>
          [...view.structures, ...allSites].filter((o) => o.pos.x === ax && o.pos.y === ay) as { structureType: string; my?: boolean }[];
        const kept = ahead[type]?.split(",").map(Number);
        if (kept) {
          const there = at(kept[0], kept[1]);
          if (there.some((o) => o.structureType === STRUCTURE_RAMPART) && !there.some((o) => o.structureType !== STRUCTURE_RAMPART && o.structureType !== STRUCTURE_ROAD)) [x, y] = kept;
          else delete ahead[type];
        }
        if (!view.structures.some((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && s.pos.x === x && s.pos.y === y)) {
          taken.add(`${x},${y}`);
          if (ahead[type] === `${x},${y}`) return;
          if (room.createConstructionSite(x, y, STRUCTURE_RAMPART) === OK) {
            ahead[type] = `${x},${y}`;
            this.decide(`Placed a rampart site at ${x},${y} ahead of the ${type} that goes there: another player's creep stepping on a building site removes it, and on our rampart none can stand`);
          }
          return;
        }
      }
      if (room.createConstructionSite(x, y, type) === OK) {
        if (capped(type)) budget--;
        taken.add(`${x},${y}`);
        // Creeps cannot walk over this site: paths are told from next tick.
        if (type !== STRUCTURE_ROAD && type !== STRUCTURE_RAMPART && type !== STRUCTURE_CONTAINER) RoomCosts.expire(room.name);
        this.decide(`Placed a ${type} site at ${x},${y}: ${why}`);
      }
    };

    // The drop-off point is planned once, as soon as there is a spawn:
    // where storage will stand, and the container beside it.
    if (!this.colony.hub) {
      const standing = view.storage ? { x: view.storage.pos.x, y: view.storage.pos.y } : undefined;
      const spots = Placement.hubSpots(anchor.pos, isFree, standing);
      if (spots) {
        this.colony.hub = { x: spots.box.x, y: spots.box.y, sx: spots.storage.x, sy: spots.storage.y };
        this.decide(`Planned storage at ${spots.storage.x},${spots.storage.y} and the drop-off container beside it at ${spots.box.x},${spots.box.y}`);
      }
    }
    const hub = this.colony.hub;
    if (hub) {
      taken.add(`${hub.x},${hub.y}`);
      taken.add(`${hub.sx},${hub.sy}`);
    }

    // 1. A container beside each source, once miners are coming, and the
    //    drop-off container along with them.
    if (this.stage >= 2 && hub && !view.storage) {
      const has =
        view.hubContainer !== undefined ||
        allSites.some((s) => s.structureType === STRUCTURE_CONTAINER && s.pos.x === hub.x && s.pos.y === hub.y);
      if (!has && room.createConstructionSite(hub.x, hub.y, STRUCTURE_CONTAINER) === OK) {
        this.decide(`Placed a container site at ${hub.x},${hub.y}: the drop-off point until storage can be built`);
      }
    }
    if (this.stage >= 2) {
      for (const source of view.sources) {
        const has =
          view.containers.some((c) => c.pos.isNearTo(source)) ||
          allSites.some((s) => s.structureType === STRUCTURE_CONTAINER && s.pos.isNearTo(source));
        if (has) continue;
        const spot = Placement.containerSpot(source.pos, anchor.pos, (x, y) => walkable(x, y) && !taken.has(`${x},${y}`));
        if (spot) place(spot.x, spot.y, STRUCTURE_CONTAINER, "miners need a container to dig into");
      }
    }

    // 2. A container by the controller for upgraders, once the source
    //    containers exist (they matter more).
    delete this.state.boxNote;
    if (this.stage >= 2 && view.sourceContainers.length >= view.sources.length) {
      const controller = room.controller!;
      const has =
        view.controllerContainer !== undefined ||
        allSites.some(
          (s) =>
            s.structureType === STRUCTURE_CONTAINER &&
            s.pos.getRangeTo(controller) <= 3 &&
            !view.sources.some((src) => s.pos.isNearTo(src)) &&
            !(hub && s.pos.x === hub.x && s.pos.y === hub.y),
        );
      if (!has) {
        // It lets standing upgraders work; without it only small roaming
        // ones do. Worth what two standard upgraders spend.
        this.freeContainer(view, allSites, {
          what: "the upgraders' container by the controller",
          value: 2 * Bodies.build("upgrader", room.energyCapacityAvailable).filter((p) => p === WORK).length,
        });
        const free = (x: number, y: number): boolean =>
          walkable(x, y) && !taken.has(`${x},${y}`) && !keepClear.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= 1);
        const spot = Placement.controllerSpot(controller.pos, anchor.pos, free);
        if (spot) place(spot.x, spot.y, STRUCTURE_CONTAINER, "upgraders need energy delivered beside the controller");
      }
    }

    // A costly site standing without its rampart, with little built so
    // far, is taken back and begun again under one (see `place`). One
    // further along is finished as it stands: taking it back would lose
    // more than the risk is worth.
    for (const site of allSites) {
      if (!Tuning.RAMPART_OVER_LATE.includes(site.structureType) || site.progress >= site.progressTotal * Tuning.SITE_RESTART_BELOW_SHARE) continue;
      if (view.structures.some((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && s.pos.x === site.pos.x && s.pos.y === site.pos.y)) continue;
      if (site.remove() === OK) this.decide(`Took back the ${site.structureType} site at ${site.pos.x},${site.pos.y} (${site.progress} of ${site.progressTotal}) to begin it again under a rampart: another player's creep stepping on it would remove it`);
    }

    // Ramparts over the spawn and towers, from stage 2, one at a time. A
    // rampart keeps what is under it from being damaged until it is broken.
    // They are private: other players' creeps cannot walk through.
    if (this.stage >= 2 && !allSites.some((s) => s.structureType === STRUCTURE_RAMPART)) {
      const covered = new Set(
        view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART).map((s) => `${s.pos.x},${s.pos.y}`),
      );
      // The costly buildings of levels 6 to 8 come after those.
      const late = view.structures.filter((s) => Tuning.RAMPART_OVER_LATE.includes(s.structureType) && (s as OwnedStructure).my === true);
      const bare = [...view.spawns, ...view.towers, ...(view.storage ? [view.storage] : []), ...late].find(
        (s) => !covered.has(`${s.pos.x},${s.pos.y}`),
      );
      if (bare && room.createConstructionSite(bare.pos.x, bare.pos.y, STRUCTURE_RAMPART) === OK) {
        this.decide(`Placed a rampart site over the ${bare.structureType} at ${bare.pos.x},${bare.pos.y}`);
      }
      // Then the tiles beside the controller, once a tower stands. An
      // enemy CLAIM creep beside the controller can block safe mode for
      // 1,000 ticks; on our ramparts no enemy can stand there. Our own
      // creeps walk over them as before.
      if (!bare && level >= Tuning.CONTROLLER_RING_FROM_LEVEL && view.towers.length > 0) {
        const c = room.controller!.pos;
        const held = new Set(
          view.structures
            .filter((s) => s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_CONTAINER && s.structureType !== STRUCTURE_RAMPART)
            .map((s) => `${s.pos.x},${s.pos.y}`),
        );
        let open: { x: number; y: number } | undefined;
        let left = 0;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const x = c.x + dx;
            const y = c.y + dy;
            if ((dx === 0 && dy === 0) || x < 1 || y < 1 || x > 48 || y > 48) continue;
            if (!walkable(x, y) || covered.has(`${x},${y}`) || held.has(`${x},${y}`)) continue;
            left++;
            open ??= { x, y };
          }
        }
        this.state.ringOpen = left;
        if (open && room.createConstructionSite(open.x, open.y, STRUCTURE_RAMPART) === OK) {
          this.decide(`Placed a rampart site beside the controller at ${open.x},${open.y}: no enemy can stand there to block safe mode (${left - 1} more to come)`);
        }
      }
    }

    this.clearLeftovers(view);

    // Storage, on the tile planned for it, as soon as the level allows
    // one. The drop-off container beside it stays in use until then.
    if (this.stage >= 2 && hub && !view.storage && (CONTROLLER_STRUCTURES[STRUCTURE_STORAGE][level] ?? 0) > 0) {
      const sited = allSites.some((s) => s.structureType === STRUCTURE_STORAGE);
      if (!sited) place(hub.sx, hub.sy, STRUCTURE_STORAGE, `the colony's reserve; level ${level} allows it`);
    }

    // Links, once storage stands and the level allows two: one beside
    // storage, one by the controller. Their tiles, and one for the
    // terminal, are set aside first so extensions do not take them.
    if (view.storage && hub && (CONTROLLER_STRUCTURES[STRUCTURE_LINK][level] ?? 0) >= 2) {
      const controller = room.controller!;
      if (!this.colony.core) {
        // A link or terminal that already touches storage keeps its
        // tile: a base we did not lay out ourselves (taken over, or
        // rebuilt by hand) has them. Without this the plan was only made
        // once a nuke had removed the link, and put it on an extension's
        // tile (Sim Lab, level 8).
        const beside = (type: string): Structure | undefined => view.structures.find((x) => x.structureType === type && (x as OwnedStructure).my === true && x.pos.isNearTo(view.storage!));
        const oldLink = beside(STRUCTURE_LINK);
        const oldTerminal = beside(STRUCTURE_TERMINAL);
        const spots = Placement.coreSpots(view.storage.pos, hub, isFree);
        if (oldLink) {
          const tx = oldTerminal?.pos.x ?? spots[0]?.x;
          const ty = oldTerminal?.pos.y ?? spots[0]?.y;
          this.colony.core = { lx: oldLink.pos.x, ly: oldLink.pos.y, tx, ty };
          this.decide(`The link standing at ${oldLink.pos.x},${oldLink.pos.y} beside storage keeps that tile in the plan`);
        } else if (spots.length > 0) {
          this.colony.core = { lx: spots[0].x, ly: spots[0].y, tx: spots[1]?.x, ty: spots[1]?.y };
          this.decide(`Set aside ${spots[0].x},${spots[0].y} beside storage for its link${spots[1] ? ` and ${spots[1].x},${spots[1].y} for the terminal` : ""}`);
        }
      }
      const core = this.colony.core;
      if (core) {
        taken.add(`${core.lx},${core.ly}`);
        if (core.tx !== undefined) taken.add(`${core.tx},${core.ty}`);
      }
      if (core && !this.colony.clink) {
        const stand = (x: number, y: number): boolean =>
          walkable(x, y) && !view.structures.some((s) => s.pos.x === x && s.pos.y === y && s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_CONTAINER && s.structureType !== STRUCTURE_RAMPART);
        const free = (x: number, y: number): boolean => walkable(x, y) && !taken.has(`${x},${y}`) && !keepClear.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= 1);
        const spot = Placement.controllerLinkSpot(controller.pos, view.storage.pos, free, stand);
        if (spot) {
          const steps = view.storage.pos.findPathTo(new RoomPosition(spot.x, spot.y, room.name), { ignoreCreeps: true, range: 1 }).length;
          const ok = steps >= Tuning.LINK_MIN_DISTANCE;
          this.colony.clink = { x: spot.x, y: spot.y, d: steps, ok };
          this.decide(
            ok
              ? `Planned a link at ${spot.x},${spot.y} by the controller, ${steps} steps from storage: sending energy there loses less than carrying it costs`
              : `No link to the controller: it is ${steps} steps from storage, and under ${Tuning.LINK_MIN_DISTANCE} steps carrying costs less than the ${Math.round(LINK_LOSS_RATIO * 100)}% a link loses`,
          );
        }
      }
      const clink = this.colony.clink;
      if (clink) taken.add(`${clink.x},${clink.y}`);
      // A link beside each source's digging tile (its container), where
      // the source is far enough from storage for a link to beat carrying.
      const slinks = (this.colony.slinks ??= {});
      for (const source of view.sources) {
        if (!core || slinks[source.id]) continue;
        const box = [...view.containers, ...allSites.filter((s) => s.structureType === STRUCTURE_CONTAINER)].find((c) => c.pos.isNearTo(source) && !(c.pos.x === hub.x && c.pos.y === hub.y));
        if (!box) continue;
        // Never on the way in: the tiles the walk from storage to the
        // digging tile uses stay open, or the link would wall the miner
        // and the haulers off from the container.
        const way = view.storage.pos.findPathTo(box.pos, { ignoreCreeps: true, range: 0 });
        const onWay = new Set(way.map((t) => `${t.x},${t.y}`));
        const spot = Placement.sourceLinkSpot(
          box.pos,
          view.storage.pos,
          (x, y) => walkable(x, y) && !taken.has(`${x},${y}`) && !onWay.has(`${x},${y}`) && ![...view.structures, ...allSites].some((s) => s.pos.x === x && s.pos.y === y && s.structureType !== STRUCTURE_LINK),
        );
        if (!spot || way.length === 0) continue;
        const steps = Math.max(0, way.length - 1);
        const ok = steps >= Tuning.LINK_MIN_DISTANCE;
        slinks[source.id] = { x: spot.x, y: spot.y, d: steps, ok };
        this.decide(
          ok
            ? `Planned a link at ${spot.x},${spot.y} beside the digging tile of the source at ${source.pos.x},${source.pos.y}, ${steps} steps from storage`
            : `No link for the source at ${source.pos.x},${source.pos.y}: it is ${steps} steps from storage, and under ${Tuning.LINK_MIN_DISTANCE} steps carrying costs less`,
        );
      }
      for (const s of Object.values(slinks)) if (s.ok) taken.add(`${s.x},${s.y}`);
      // The link beside storage first; then the others, as many as the
      // level allows, by what each saves: distance times energy per tick.
      const wanted = [
        ...(clink?.ok ? [{ x: clink.x, y: clink.y, worth: clink.d * Tuning.LINK_CONTROLLER_FLOW, why: `the controller's link, ${clink.d} steps from storage` }] : []),
        ...Object.values(slinks).filter((s) => s.ok).map((s) => ({ x: s.x, y: s.y, worth: s.d * Tuning.LINK_SOURCE_FLOW, why: `a link beside a source's digging tile, ${s.d} steps from storage` })),
      ].sort((a, b) => b.worth - a.worth || a.x - b.x || a.y - b.y);
      if (core && wanted.length > 0) {
        const has = (x: number, y: number): boolean =>
          [...view.structures, ...allSites].some((s) => s.structureType === STRUCTURE_LINK && s.pos.x === x && s.pos.y === y);
        if (!has(core.lx, core.ly)) place(core.lx, core.ly, STRUCTURE_LINK, "the link beside storage, which sends energy to the controller and takes in what the sources' links send");
        const most = (CONTROLLER_STRUCTURES[STRUCTURE_LINK][level] ?? 0) - 1;
        for (const link of wanted.slice(0, most)) if (!has(link.x, link.y)) place(link.x, link.y, STRUCTURE_LINK, link.why);
      }
    }

    // The lab block (labs come at level 6): its ground is set aside as
    // soon as storage stands, so nothing else is built on it.
    if (view.storage && hub) {
      let block = this.colony.labs;
      if (!block || block.x < 0) {
        const at = LabPlan.block(view.storage.pos, isFree, Tuning.LAB_BLOCK_RANGE);
        if (at) {
          block = this.colony.labs = { ...(block ?? {}), x: at.x, y: at.y };
          this.decide(`Set aside the 4 by 4 block at ${at.x},${at.y} for the labs (from level 6), near storage`);
        }
      }
      if (block && block.x >= 0) {
        const allowed = (CONTROLLER_STRUCTURES as Record<string, Record<number, number>>)["lab"]?.[level] ?? 0;
        const have = [...view.structures, ...allSites].filter((s) => s.structureType === "lab").length;
        // Labs wait until there is something for them to work on.
        const stock = (store: object | undefined): number => Object.entries((store ?? {}) as Record<string, unknown>).reduce((sum, [k, v]) => sum + (k !== RESOURCE_ENERGY && typeof v === "number" ? v : 0), 0);
        const labsOn = LateBuilds.labs(
          stock(view.storage.store) + stock(room.terminal?.store),
          Object.keys(this.colony.boosts ?? {}).length > 0 || this.colony.prep !== undefined,
          view.structures.filter((s) => s.structureType === "lab").length,
        );
        this.state.labsWait = allowed > 0 && !labsOn;
        if (!labsOn) {
          for (const site of allSites) {
            if (site.structureType === "lab" && site.progress === 0 && site.remove() === OK) this.decide(`Took back the lab site at ${site.pos.x},${site.pos.y}: the room holds no minerals for labs to work on yet, so its 50,000 energy goes to the controller first`);
          }
        } else if (allowed > have) {
          const used = (x: number, y: number): boolean => [...view.structures, ...allSites].some((o) => o.pos.x === x && o.pos.y === y);
          const next = LabPlan.STAMP.map((p) => ({ x: block!.x + p.x, y: block!.y + p.y })).find((p) => !used(p.x, p.y));
          if (next) place(next.x, next.y, "lab" as BuildableStructureConstant, `lab ${have + 1} of ${allowed}: labs make the compounds that boost creeps`);
        }
        for (const t of LabPlan.tiles(block)) taken.add(`${t.x},${t.y}`);
      }
    }

    // Level 6: the terminal beside storage, on the tile set aside for
    // it, and an extractor on the mineral.
    if (view.storage && hub) {
      const built = (type: string): boolean => [...view.structures, ...allSites].some((s) => s.structureType === type);
      if ((CONTROLLER_STRUCTURES[STRUCTURE_TERMINAL][level] ?? 0) > 0 && !built(STRUCTURE_TERMINAL)) {
        const core = this.colony.core;
        // RULE: with no tile set aside and none free beside storage, the
        // terminal takes the old drop-off tile: it touches storage, it is
        // kept free of other buildings, and once storage stands and the
        // container there is gone nothing else uses it. (Seen live: the
        // tiles round storage are set aside at level 5; in two rooms
        // extensions and roads had left one by then, the link took it,
        // and at level 6 no terminal was placed and nothing was said.)
        const blocked = (x: number, y: number): boolean => !walkable(x, y) || [...view.structures, ...allSites].some((o) => o.pos.x === x && o.pos.y === y && o.structureType !== STRUCTURE_ROAD && o.structureType !== STRUCTURE_RAMPART);
        const spot =
          core?.tx !== undefined && core.ty !== undefined
            ? { x: core.tx, y: core.ty }
            : (Placement.coreSpots(view.storage.pos, hub, isFree)[0] ?? (blocked(hub.x, hub.y) ? undefined : { x: hub.x, y: hub.y }));
        // The old drop-off container is in the way: with storage beside
        // it it serves nobody, so it comes down and the site follows.
        const old = spot ? undefined : view.hubContainer;
        const alone = old !== undefined && ![...view.structures, ...allSites].some((o) => o !== old && o.pos.x === hub.x && o.pos.y === hub.y && o.structureType !== STRUCTURE_ROAD && o.structureType !== STRUCTURE_RAMPART);
        if (old && alone) {
          if (old.destroy() === OK) this.decide(`Took down the old drop-off container at ${hub.x},${hub.y}: storage stands beside it, and it is the only tile left beside storage for the terminal`);
        } else if (spot) {
          place(spot.x, spot.y, STRUCTURE_TERMINAL, "the terminal, beside storage: trade, and sending resources between our rooms");
          delete this.state.noTerminal;
        } else if (!this.state.noTerminal) {
          // Said once: a room without a terminal cannot trade or send.
          this.state.noTerminal = Game.time;
          this.decide(`No tile for the terminal: every tile beside storage at ${view.storage.pos.x},${view.storage.pos.y} is built on, the old drop-off tile too`);
        }
      }
      // Level 7: the factory, on the next free tile beside storage, so
      // one keeper reaches all three.
      if ((CONTROLLER_STRUCTURES[STRUCTURE_FACTORY][level] ?? 0) > 0 && !built(STRUCTURE_FACTORY)) {
        const spot = Placement.coreSpots(view.storage.pos, hub, isFree)[0] ?? Placement.extensionSpots(anchor.pos, isFree, 1)[0];
        if (spot) place(spot.x, spot.y, STRUCTURE_FACTORY, "the factory: turns the mineral and deposit resources into goods to sell");
      }
      // Level 8: the observer. It works from any tile, so it takes
      // the next free one by the base, inside the walls.
      const observers = (CONTROLLER_STRUCTURES as Record<string, Record<number, number>>)["observer"]?.[level] ?? 0;
      if (observers > 0 && !built("observer")) {
        const spot = Placement.extensionSpots(anchor.pos, isFree, 1)[0];
        if (spot) place(spot.x, spot.y, "observer" as BuildableStructureConstant, "the observer: looks into rooms up to ten away without sending a creep");
      }
      // Levels 7 and 8: a second and a third spawn, one site at a time,
      // on the free tile of the base nearest storage. More spawns make
      // more creeps at once; one spawn works 1,500 ticks in 1,500.
      const table = CONTROLLER_STRUCTURES as Record<string, Record<number, number>>;
      const count = (type: string): number => [...view.structures, ...allSites].filter((s) => s.structureType === type).length;
      const stored = view.storage.store[RESOURCE_ENERGY] ?? 0;
      const spawnsAllowed = table["spawn"]?.[level] ?? 1;
      if (level >= 7 && spawnsAllowed > count("spawn") && !allSites.some((s) => s.structureType === STRUCTURE_SPAWN)) {
        const spot = Placement.spotNear(anchor.pos, view.storage.pos, isFree);
        if (spot) place(spot.x, spot.y, STRUCTURE_SPAWN, `spawn ${count("spawn") + 1} of ${spawnsAllowed}: more creeps made at once`);
      }
      // Level 8: the power spawn and the nuker, 100,000 energy each, so
      // only once storage holds plenty, and one after the other. The
      // power spawn goes near storage, where the keeper loads it. The
      // nuker is stocked and never fired by this code.
      if (stored >= Tuning.LATE_BUILD_ENERGY) {
        if ((table["powerSpawn"]?.[level] ?? 0) > 0 && !built("powerSpawn")) {
          const spot = Placement.spotNear(anchor.pos, view.storage.pos, isFree);
          if (spot) place(spot.x, spot.y, "powerSpawn" as BuildableStructureConstant, "the power spawn, near storage: turns power into power levels");
        } else if ((table["nuker"]?.[level] ?? 0) > 0 && !built("nuker") && !allSites.some((s) => (s.structureType as string) === "powerSpawn")) {
          const spot = Placement.spotNear(anchor.pos, view.storage.pos, isFree, 3);
          if (spot) place(spot.x, spot.y, "nuker" as BuildableStructureConstant, "the nuker: kept loaded as a deterrent, fired only on the owner's command");
        }
      }
      const mineral = room.find(FIND_MINERALS)[0];
      if (mineral && (CONTROLLER_STRUCTURES[STRUCTURE_EXTRACTOR][level] ?? 0) > 0 && !built(STRUCTURE_EXTRACTOR)) {
        place(mineral.pos.x, mineral.pos.y, STRUCTURE_EXTRACTOR, `the mineral (${mineral.mineralType}) can be dug from level ${level}`);
      }
    }

    // 3. Towers, then extensions, up to what this controller level allows.
    //    A tower's site is placed as soon as the level allows it, even
    //    when the extension sites already fill the cap.
    const wanted: Array<[BuildableStructureConstant, string]> = [
      [STRUCTURE_TOWER, "defense"],
      [STRUCTURE_EXTENSION, "more spawn capacity"],
    ];
    // Everything still to build that is not a road or a rampart.
    let unfinished = allSites.filter((s) => s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_RAMPART).length;
    for (const [type, why] of wanted) {
      const allowed = CONTROLLER_STRUCTURES[type][level] ?? 0;
      const have =
        view.structures.filter((s) => s.structureType === type).length +
        allSites.filter((s) => s.structureType === type).length;
      unfinished += Math.max(0, allowed - have);
      const missing = capped(type) ? Math.min(allowed - have, budget) : allowed - have;
      if (missing <= 0) continue;
      let spots = Placement.extensionSpots(anchor.pos, isFree, missing);
      if (type === STRUCTURE_TOWER) {
        // Of the nearest free tiles, the ones that cover the rampart
        // line (or, before there is one, the room's exits) best.
        const wall = (this.colony.wall?.t ?? []).map((t) => ({ x: Math.floor(t / 50), y: t % 50 }));
        const terrain = room.getTerrain();
        const exits: Array<{ x: number; y: number }> = [];
        if (wall.length === 0) {
          for (let i = 0; i < 50; i++) {
            for (const [x, y] of [[i, 0], [i, 49], [0, i], [49, i]]) if (terrain.get(x, y) !== TERRAIN_MASK_WALL) exits.push({ x, y });
          }
        }
        const standing = [...view.structures, ...allSites].filter((s) => s.structureType === STRUCTURE_TOWER).map((s) => ({ x: s.pos.x, y: s.pos.y }));
        // Near the spawn when there is room there; further out when not.
        let pool = Placement.extensionSpots(anchor.pos, isFree, Tuning.TOWER_SPOT_CHOICES, Tuning.TOWER_SPOT_RANGE);
        if (pool.length < missing) pool = Placement.extensionSpots(anchor.pos, isFree, Math.max(Tuning.TOWER_SPOT_CHOICES, missing));
        spots = Placement.towerSpots(
          pool,
          standing,
          wall.length > 0 ? wall : exits,
          missing,
          (r) => ThreatModel.towerDamage(r),
        );
      }
      for (const spot of spots) {
        place(spot.x, spot.y, type, `${why}; level ${level} allows ${allowed}, have ${have}`);
      }
    }

    // 4. Roads, from stage 2, once everything else this level allows is
    //    standing: capacity and containers matter more than faster walking.
    if (this.stage >= 2 && unfinished === 0) this.planRoads(view, anchor, taken);
    else this.state.roads = this.stage < 2 ? "Roads start in stage 2." : "Roads wait until the containers, extensions and towers this level allows are built.";
  }

  // Roads run from the colony's drop-off point (or the spawn) to each
  // source and to the controller. A few sites at a time, growing outward
  // from the centre. Roads toward remote sources are decided and laid by
  // the Outposts process, on what they do to each source's return.
  // The road tiles behind each room's rampart line, worked out once per
  // line and kept in working memory only.
  private static readonly behind = new Map<string, { n: number; sum: number; tiles: Array<{ x: number; y: number }> }>();

  private planRoads(view: RoomView, anchor: StructureSpawn, taken: Set<string>): void {
    const room = view.room;
    const roadSites = room.find(FIND_CONSTRUCTION_SITES).filter((s) => s.structureType === STRUCTURE_ROAD);
    const open = Tuning.ROAD_SITES_MAX - roadSites.length;
    const hub = this.colony.hub;
    const centre = hub ? new RoomPosition(hub.x, hub.y, room.name) : anchor.pos;
    const goals: Array<{ pos: RoomPosition; range: number }> = [
      { pos: anchor.pos, range: 1 },
      ...view.sources.map((s) => ({ pos: s.pos, range: 1 })),
    ];
    if (room.controller) goals.push({ pos: room.controller.pos, range: 2 });
    // Swamp costs barely more than open ground here: a road makes them
    // equal, so the road should take the short way through.
    const routes = goals.map((goal) =>
      centre
        .findPathTo(goal.pos, { ignoreCreeps: true, range: goal.range, plainCost: 2, swampCost: 3 })
        .map((step) => ({ x: step.x, y: step.y })),
    );

    // Last of all, a road behind the rampart line, once storage stands:
    // defenders and menders then reach any stretch of the wall at full
    // speed. It comes after every other road and never before the line.
    const line = this.colony.wall?.t;
    if (line && line.length > 0 && view.storage && (room.controller?.level ?? 0) >= Tuning.WALL_ROAD_FROM_LEVEL) {
      const sum = line.reduce((a, b) => a + b, 0);
      let behind = BuildProcess.behind.get(room.name);
      if (!behind || behind.n !== line.length || behind.sum !== sum) {
        const terrain = room.getTerrain();
        const inside = SiegePlan.inside({ x: anchor.pos.x, y: anchor.pos.y }, new Set(line), (x, y) => terrain.get(x, y) !== TERRAIN_MASK_WALL);
        behind = { n: line.length, sum, tiles: RoadPlan.behindLine(line, inside, { x: centre.x, y: centre.y }) };
        BuildProcess.behind.set(room.name, behind);
      }
      routes.push(behind.tiles);
      this.state.wallRoad = behind.tiles.length;
    } else delete this.state.wallRoad;

    const have = new Set<string>();
    for (const s of view.structures) if (s.structureType === STRUCTURE_ROAD) have.add(`${s.pos.x},${s.pos.y}`);
    for (const s of roadSites) have.add(`${s.pos.x},${s.pos.y}`);
    const blocked = new Set([...taken].filter((key) => !have.has(key)));
    const missing = RoadPlan.missing(routes, have, blocked);
    let placed = 0;
    for (const tile of RoadPlan.next(routes, have, blocked, Math.max(0, open))) {
      if (room.createConstructionSite(tile.x, tile.y, STRUCTURE_ROAD) === OK) placed++;
    }
    if (placed > 0) this.decide(`Placed ${placed} road sites; ${missing - placed} tiles of the planned roads are still to come`);
    this.state.roads =
      missing === 0
        ? `All ${routes.length} planned roads are built or under construction${this.state.wallRoad ? `, the one behind the rampart line (${this.state.wallRoad} tiles) among them` : ""}.`
        : `${missing} road tiles still to build on ${routes.length} routes, at most ${Tuning.ROAD_SITES_MAX} sites at a time.`;
  }

  // The game counts every building of a kind in the room against our
  // limit for that kind, whoever built it, and we cannot use another
  // player's. So one that takes a slot we need is in the way of the
  // plan, and is removed: only then, only as many as needed for the
  // next one of ours, and only once it holds little (what it holds
  // falls into a ruin, which haulers empty). One that holds something
  // other than energy is never removed here; the owner decides.
  // A room may hold five containers, whoever built them, and they have
  // no owner: one left by an earlier owner counts like ours. When the
  // room is full and one we need cannot be placed, each standing one is
  // weighed against it (layout/LimitedPlan.ts): energy a tick that goes
  // through it now, against what the blocked one would do. (Seen live:
  // a room taken over with five containers never got one by its
  // controller, so one upgrader worked while 12,000 energy lay unused.
  // The two at its sources were right to keep; the two that served
  // nothing were not.)
  private freeContainer(view: RoomView, sites: ConstructionSite[], blocked: { what: string; value: number }): void {
    const limit = (CONTROLLER_STRUCTURES as Record<string, Record<number, number>>)[STRUCTURE_CONTAINER]?.[view.room.controller?.level ?? 0] ?? 5;
    const boxes = view.containers;
    if (boxes.length + sites.filter((s) => s.structureType === STRUCTURE_CONTAINER).length < limit) return;
    if (view.hostiles.length > 0) return;
    const hub = view.hub;
    const controller = view.room.controller;
    const mineral = view.room.find(FIND_MINERALS)[0];
    const extractor = view.structures.some((s) => s.structureType === STRUCTURE_EXTRACTOR && (s as StructureExtractor).my);
    const perSource = (SOURCE_ENERGY_CAPACITY as number) / (ENERGY_REGEN_TIME as number);
    const standing: Standing[] = boxes.map((c) => {
      const source = view.sources.find((src) => c.pos.isNearTo(src));
      const atHub = hub !== undefined && c.pos.x === hub.x && c.pos.y === hub.y;
      let use = "nothing";
      let value = 0;
      if (atHub) {
        // Everything the room takes in passes the drop-off point until storage stands.
        use = view.storage ? "the old drop-off point, with storage beside it" : "the drop-off point";
        value = view.storage ? 0 : perSource * Math.max(1, view.sources.length);
      } else if (source) {
        use = view.sourceLink(source.id) ? "a source that has a link" : "a source";
        value = view.sourceLink(source.id) ? 0 : perSource;
      } else if (controller !== undefined && c.pos.getRangeTo(controller) <= 3) {
        use = "the upgraders";
        value = blocked.value;
      } else if (mineral !== undefined && c.pos.isNearTo(mineral)) {
        use = extractor ? "the mineral" : "a mineral nobody digs yet";
        value = extractor ? 1 : 0;
      }
      return { id: c.id, x: c.pos.x, y: c.pos.y, use, value, holds: c.store[RESOURCE_ENERGY], other: c.store.getUsedCapacity() > c.store[RESOURCE_ENERGY] };
    });
    const verdict = LimitedPlan.weigh(standing, { ...blocked, cost: CONSTRUCTION_COST[STRUCTURE_CONTAINER] });
    const spare = verdict.remove ? boxes.find((c) => c.id === verdict.remove!.id) : undefined;
    if (!spare) {
      this.state.boxNote = `The room holds all ${limit} containers the game allows. ${verdict.why}`;
      return;
    }
    delete this.state.boxNote;
    if (spare.destroy() === OK) this.decide(`Took down the container at ${spare.pos.x},${spare.pos.y}; the room held all ${limit} the game allows: ${verdict.why}`);
  }

  private freeSlots(view: RoomView): void {
    if (Game.time < ((this.state.nextSlots as number | undefined) ?? 0)) return;
    this.state.nextSlots = Game.time + Tuning.LEFTOVER_SLOT_CHECK_TICKS;
    delete this.state.slots;
    const room = view.room;
    if (!room.controller?.my) return;
    const foreign = view.structures.filter((s) => (s as OwnedStructure).owner !== undefined && (s as OwnedStructure).my === false && s.structureType !== STRUCTURE_RAMPART);
    if (foreign.length === 0) return;
    const level = room.controller.level;
    const sites = room.find(FIND_CONSTRUCTION_SITES);
    const notes: string[] = [];
    for (const type of [...new Set(foreign.map((s) => s.structureType))]) {
      const allowed = (CONTROLLER_STRUCTURES as Record<string, Record<number, number>>)[type]?.[level] ?? 0;
      const theirs = foreign.filter((s) => s.structureType === type);
      const ours = view.structures.filter((s) => s.structureType === type && (s as OwnedStructure).my === true).length + sites.filter((s) => s.structureType === type).length;
      // No slot of ours is taken while we have all we may build, or
      // while one is still free.
      if (allowed === 0 || ours >= allowed || ours + theirs.length < allowed) continue;
      if (view.hostiles.length > 0) continue;
      const storeOf = (s: AnyStructure): StoreDefinition | undefined => (s as { store?: StoreDefinition }).store;
      const other = (s: AnyStructure): boolean => {
        const store = storeOf(s);
        return store !== undefined && (store.getUsedCapacity() ?? 0) > (store[RESOURCE_ENERGY] ?? 0);
      };
      const energy = (s: AnyStructure): number => storeOf(s)?.[RESOURCE_ENERGY] ?? 0;
      const ready = theirs.filter((s) => !other(s) && energy(s) <= Tuning.LEFTOVER_RUIN_ENERGY).sort((a, b) => energy(a) - energy(b));
      const s = ready[0];
      if (s && s.destroy() === OK) {
        this.decide(`Removed an earlier owner's ${type} at ${s.pos.x},${s.pos.y}: it took a slot we need (level ${level} allows ${allowed}, and the game counts theirs). ${theirs.length - 1} of theirs still stand.`);
      } else if (!s) {
        const mixed = theirs.filter(other).length;
        notes.push(
          mixed > 0
            ? `An earlier owner's ${type} takes the slot we need and holds resources other than energy. It is not removed without the owner's word: destroy it by hand, or empty it.`
            : `An earlier owner's ${type} takes the slot we need; it is being emptied first (over ${Tuning.LEFTOVER_RUIN_ENERGY} energy in it).`,
        );
      }
    }
    if (notes.length > 0) this.state.slots = notes;
  }

  // Built walls and other players' buildings in a room we own are kept:
  // a wall may help the defence. One is removed only when it is in the
  // way of the walk from the spawn to a source, the controller, the
  // mineral or an exit (layout/LeftoverPlan.ts). Looked at rarely, and
  // not at all in a room without leftovers.
  private clearLeftovers(view: RoomView): void {
    if (Game.time < ((this.state.nextLeftovers as number | undefined) ?? 0)) return;
    this.state.nextLeftovers = Game.time + Tuning.LEFTOVER_CHECK_TICKS;
    const room = view.room;
    const anchor = view.spawns[0];
    if (!anchor || !room.controller?.my) return;
    const edge = (p: { x: number; y: number }): boolean => p.x === 0 || p.y === 0 || p.x === 49 || p.y === 49;
    const removable = new Map<number, AnyStructure>();
    const fixed = new Set<number>();
    for (const s of view.structures) {
      const key = s.pos.x * 50 + s.pos.y;
      const mine = (s as OwnedStructure).my === true;
      const foreign = (s as OwnedStructure).owner !== undefined && !mine;
      if (s.structureType === STRUCTURE_ROAD || s.structureType === STRUCTURE_CONTAINER) continue;
      if (s.structureType === STRUCTURE_RAMPART && mine) continue;
      // Walls on the room's edge belong to the zone, not to a player, and
      // what still holds something is emptied first, not destroyed.
      const holds = ((s as AnyStoreStructure).store?.getUsedCapacity() ?? 0) > 0;
      const old = ((s.structureType as string) === "constructedWall" || (foreign && LEFTOVER_TYPES.includes(s.structureType))) && !edge(s.pos) && s.hits > 0 && !holds;
      if (old && !fixed.has(key)) removable.set(key, s);
      else {
        fixed.add(key);
        removable.delete(key);
      }
    }
    this.state.leftovers = removable.size;
    if (removable.size === 0 || view.hostiles.length > 0 || Game.cpu.bucket < Tuning.WALL_PLAN_MIN_BUCKET) return;
    const terrain = room.getTerrain();
    const walkable = (x: number, y: number): boolean => terrain.get(x, y) !== TERRAIN_MASK_WALL && !fixed.has(x * 50 + y);
    const goals: LeftoverGoal[] = [
      ...view.sources.map((s) => ({ name: "a source", tiles: [{ x: s.pos.x, y: s.pos.y }], range: 1 })),
      { name: "the controller", tiles: [{ x: room.controller.pos.x, y: room.controller.pos.y }], range: 1 },
      ...room.find(FIND_MINERALS).map((m) => ({ name: "the mineral", tiles: [{ x: m.pos.x, y: m.pos.y }], range: 1 })),
    ];
    // One goal per side of the room that has a way out.
    const sides: Array<[string, (i: number) => { x: number; y: number }]> = [
      ["the north exit", (i) => ({ x: i, y: 0 })],
      ["the south exit", (i) => ({ x: i, y: 49 })],
      ["the west exit", (i) => ({ x: 0, y: i })],
      ["the east exit", (i) => ({ x: 49, y: i })],
    ];
    for (const [name, at] of sides) {
      const tiles: Array<{ x: number; y: number }> = [];
      for (let i = 1; i < 49; i++) if (walkable(at(i).x, at(i).y)) tiles.push(at(i));
      if (tiles.length > 0) goals.push({ name, tiles, range: 0 });
    }
    const out = LeftoverPlan.inTheWay(walkable, new Set(removable.keys()), { x: anchor.pos.x, y: anchor.pos.y }, goals, Tuning.LEFTOVER_DETOUR);
    for (const key of out) {
      const s = removable.get(key)!;
      if (s.destroy() === OK) {
        this.decide(`Removed a leftover ${s.structureType} at ${s.pos.x},${s.pos.y}: it stood in the way from the spawn to a source, the controller, the mineral or an exit (going round would cost more than ${Tuning.LEFTOVER_DETOUR} tiles). ${removable.size - 1} other leftovers stay.`);
      }
    }
  }

  override status(): string {
    const sites = (this.state.sites as string[] | undefined) ?? [];
    return `${sites.length} sites, ${this.state.builders ?? 0} builders`;
  }

  explain(): string[] {
    const sites = (this.state.sites as string[] | undefined) ?? [];
    const lines = [`${this.state.builders ?? 0} builders, ${sites.length} construction sites (at most ${Tuning.MAX_CONSTRUCTION_SITES} extension sites are open at a time; a tower site is placed as soon as the level allows it and is built first).`];
    if (this.state.note) lines.push(this.state.note as string);
    if (this.state.pace) lines.push(`The rampart line rises on a schedule, to stand at its goal before the room is open to every player: it holds ${this.state.pace as string} by now.${this.colony.pace?.low ? " It is behind, so a builder may fetch from storage for it below the usual floor." : ""}`);
    if (this.state.turn) lines.push("Another of our rooms is building its terminal and is further along: terminals are built one room at a time, so the builders here leave the late buildings alone until storage is over the reserve, and the room upgrades meanwhile.");
    if (this.state.labsWait) lines.push(`Labs wait until storage and terminal hold ${Tuning.LAB_START_MINERALS} of some mineral or compound, or a creep waits for a boost: until then there is nothing for them to work on.`);
    if (this.state.fewer) lines.push("One builder only for now: the open sites are late buildings waiting for another room's terminal and storage is under the reserve, so a second builder would stand by them.");
    if (this.state.mend) lines.push("While they wait, the builders mend and raise ramparts below their goal for part of each 200 ticks.");
    if (this.state.shared && !this.state.turn) lines.push(`Only late buildings (terminal, labs and the like) are open and storage is under the reserve kept for now: builders fetch energy during ${Math.round(Tuning.LATE_SITE_BUILD_SHARE * 100)}% of every ${Tuning.LATE_SITE_WINDOW_TICKS} ticks and leave the rest of the income to storage and upgrading. They are waiting now.`);
    for (const site of sites) lines.push(`  ${site}`);
    lines.push(
      this.stage < 2
        ? "Stage 1: pioneers do the building, so no builders are ordered."
        : "Builders are ordered only while there is something to build. Order of work: save the controller if needed, build, repair containers and roads, upgrade.",
    );
    const hub = this.colony.hub;
    if (hub) lines.push(`Storage is planned at ${hub.sx},${hub.sy}. Until it can be built (controller level 4), a container beside it at ${hub.x},${hub.y} is the colony's drop-off point.`);
    if (this.state.masons) lines.push(`An armed enemy is breaking a rampart: ${Tuning.SIEGE_MASONS} masons (builders of up to 16 WORK) are wanted to mend it faster than it falls, while storage holds more than ${Tuning.WAR_STOCK_ENERGY}.`);
    lines.push("Places: source containers, the drop-off container and a controller container (stage 2), extensions, towers, ramparts over the spawn and towers (stage 2), then roads from the drop-off point to the sources, the controller and toward remote sources. Storage is built on its planned tile once the controller level allows one (level 4).");
    if (this.state.roads) lines.push(this.state.roads as string);
    if ((this.state.ringOpen as number) > 0) lines.push(`${this.state.ringOpen} tiles beside the controller still wait for a rampart, so that no enemy can stand there to block safe mode.`);
    for (const note of (this.state.slots as string[] | undefined) ?? []) lines.push(note);
    if (this.state.boxNote) lines.push(this.state.boxNote as string);
    if ((this.state.leftovers as number) > 0) {
      lines.push(`${this.state.leftovers} walls or buildings of an earlier owner stand in the room. They are kept; one is removed only when walking round it would cost more than ${Tuning.LEFTOVER_DETOUR} tiles. Nothing is spent on raising them.`);
    }
    return lines;
  }
}
