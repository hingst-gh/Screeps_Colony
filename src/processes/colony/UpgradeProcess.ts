import { BuildOrder } from "../../build/BuildOrder";
import { ColonyStore } from "../../colony/ColonyStore";
import { SiegePlan } from "../../defense/SiegePlan";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { Lifecycle } from "../../creeps/Lifecycle";
import { WorkerDuties } from "../../creeps/WorkerDuties";
import { Matcher } from "../../hauling/Matcher";
import { UpgradePlan } from "../../upgrade/UpgradePlan";
import { UpgradeBoost } from "../../upgrade/UpgradeBoost";
import { LabBoosts } from "../../labs/LabBoosts";
import { LabDesk } from "../../labs/LabDesk";
import { Downgrade } from "../../upgrade/Downgrade";
import { ColonyChild } from "./ColonyChild";

// Keeps the controller upgrading, with two kinds of creep.
//
// The standard upgrader works like a miner: nearly all WORK, one MOVE. It
// walks to the container by the controller once and stays there, fed by
// haulers.
//
// Excess upgraders are for energy that piles up unused elsewhere. They
// have a balanced body, fetch energy wherever it lies in the room, and
// are no bigger and no more numerous than the excess calls for.
export class UpgradeProcess extends ColonyChild {
  static readonly TYPE = "upgrade";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = this.roomName;
    const upgraders = ColonyStore.byRole(room, "upgrader");
    const roamers = ColonyStore.byRole(room, "excessUpgrader");
    // Upgraders draw from the controller's link once it works, and from
    // the container there until then.
    const box: StructureLink | StructureContainer | undefined = view.controllerLink ?? view.controllerContainer;
    const capacity = view.room.energyCapacityAvailable;

    // Unused energy anywhere in the room's stores.
    const spare = view.containers.reduce((sum, c) => sum + c.store[RESOURCE_ENERGY], 0) + (view.storage?.store[RESOURCE_ENERGY] ?? 0);
    // The heavy body only pays off once energy is delivered beside the
    // controller. Until then, a general worker.
    const kind = box ? "upgrader" : "worker";
    // At level 8 the game takes at most 15 energy a tick from a room, so
    // the standing upgrader is held to the body that does exactly that.
    const capped = (view.room.controller?.level ?? 0) >= 8;
    const most = capped && kind === "upgrader" ? Math.min(capacity, Tuning.UPGRADER_CAPPED_ENERGY) : capacity;
    const body = Bodies.build(kind, most);
    const works = body.filter((p) => p === "work").length;
    // Where standard upgraders can stand and never need to move: in reach
    // of the container and of the controller. The tile nearest the spawn
    // is left free so haulers can still get to the container.
    const spawn = view.spawns[0];
    const controller = view.room.controller!;
    let spots: { x: number; y: number }[] = [];
    // Fed through links, the standard upgraders at the link are no more
    // than the links can keep working.
    const fedBy = view.controllerLink && view.hubLink ? UpgradePlan.linkFed(view.hubLink.pos.getRangeTo(view.controllerLink), works, Tuning.LINK_LOAD_TICKS) : undefined;
    // RULE: what the links cannot carry, haulers carry. Past the links'
    // limit a standard upgrader stands at the container by the
    // controller and haulers fill that. (Seen live at W26S23: a budget
    // of 36 WORK, the links 41 tiles apart feed one upgrader of 16, and
    // the rest went to five small upgraders that walk for their own
    // energy and added 5 points a tick between them.)
    const second = fedBy !== undefined ? view.secondFeed : undefined;
    let secondSpots: { x: number; y: number }[] = [];
    if (box) {
      const terrain = view.room.getTerrain();
      const from = spawn?.pos ?? box.pos;
      spots = UpgradePlan.spots(box.pos, controller.pos, (x, y) => x > 0 && x < 49 && y > 0 && y < 49 && terrain.get(x, y) !== TERRAIN_MASK_WALL)
        .sort((a, b) => Matcher.range(b, from) - Matcher.range(a, from) || a.x - b.x || a.y - b.y);
      spots = spots.slice(0, Math.max(1, spots.length - Tuning.UPGRADE_SPOTS_KEPT_FREE));
      if (second && fedBy !== undefined) {
        spots = spots.slice(0, fedBy);
        const free = (x: number, y: number): boolean =>
          x > 0 && x < 49 && y > 0 && y < 49 && terrain.get(x, y) !== TERRAIN_MASK_WALL && !(x === box.pos.x && y === box.pos.y) && !spots.some((s) => s.x === x && s.y === y);
        secondSpots = UpgradePlan.spots(second.pos, controller.pos, free).sort((a, b) => Matcher.range(b, from) - Matcher.range(a, from) || a.x - b.x || a.y - b.y);
        secondSpots = secondSpots.slice(0, Math.max(1, secondSpots.length - Tuning.UPGRADE_SPOTS_KEPT_FREE));
        spots = [...spots, ...secondSpots];
      }
    }
    // With storage the colony keeps a reserve in it; only what is above
    // that is spent on extra upgrading.
    const full = Tuning.EXCESS_RESERVE_ENERGY + (view.storage ? Math.max(Tuning.STORAGE_RESERVE_ENERGY, SiegePlan.reserve(controller.level)) : 0);
    // In quiet times the reserve is filled with part of the income, not
    // all of it: the level kept back starts at what storage holds and
    // rises a little each tick until it is the whole reserve. An enemy
    // here, a war or a siege asks for all of it at once.
    const memory = Memory.colonies?.[room];
    const quiet = !!view.storage && view.hostiles.length === 0 && memory?.war === undefined && !(memory?.siege !== undefined && memory.siege > Game.time);
    let reserve = full;
    if (memory) {
      if (!quiet) delete memory.reserveFrom;
      else {
        const stored = view.storage!.store[RESOURCE_ENERGY];
        if (!memory.reserveFrom) memory.reserveFrom = { v: Math.min(full, Math.max(stored, Tuning.RESERVE_QUIET_LEAST)), t: Game.time };
        // The level only rises while storage keeps up with it. When
        // storage falls behind, the clock stops: otherwise the level
        // runs away from a room with little to spare and its upgraders
        // get nothing for hours. (Seen live: storage gained 1.5 a tick
        // against a level rising 3, and upgrading stopped.)
        const from = memory.reserveFrom;
        const last = from.at ?? Game.time;
        if (from.now !== undefined && stored < from.now - Tuning.EXCESS_RESERVE_ENERGY) from.t += Game.time - last;
        from.at = Game.time;
        reserve = Math.min(full, Math.max(Tuning.RESERVE_QUIET_LEAST, memory.reserveFrom.v + Math.floor((Game.time - memory.reserveFrom.t) * Tuning.RESERVE_FILL_PER_TICK)));
        if (reserve >= full) memory.reserveFrom = { v: full, t: Game.time };
        memory.reserveFrom.now = reserve;
      }
    }
    this.state.reserve = reserve;
    this.state.reserveFull = full;
    this.state.capped = capped;
    this.state.linkFed = fedBy ?? 0;
    this.state.boxFed = secondSpots.length;
    // The reserve is a level in storage, so with storage standing only
    // what storage holds is weighed against it. Energy waiting in the
    // source containers and in the upgraders' own container is on its
    // way, not saved. (Seen live: storage at 0, 3,000 in containers,
    // and two more large upgraders ordered "over the reserve".)
    const weighed = view.storage ? view.storage.store[RESOURCE_ENERGY] : spare;
    const crew = UpgradePlan.crew(weighed, capacity, works, box ? Math.min(spots.length, (fedBy ?? spots.length) + secondSpots.length) : 1, reserve, capped, typeof CONTROLLER_MAX_UPGRADE_PER_TICK === "number" ? CONTROLLER_MAX_UPGRADE_PER_TICK : 15, view.storage ? Tuning.STORAGE_SPEND_TICKS : Tuning.EXCESS_SPEND_TICKS, !!view.storage);
    // While building holds upgrading back, the upgraders' container gets
    // no energy, so no upgrader is ordered either: one would stand idle.
    // Those alive stay and use what is left.
    const kept = SiegePlan.holdUpgrading(this.colony, view.storage?.store[RESOURCE_ENERGY], controller.ticksToDowngrade, Game.time, Downgrade.guardBelow(controller.level));
    this.state.kept = kept ?? "";
    const loose =
      view.dropped.reduce((sum, r) => sum + (r.resourceType === RESOURCE_ENERGY ? r.amount : 0), 0) +
      view.structures.reduce((sum, x) => sum + (x.structureType === STRUCTURE_CONTAINER ? (x as StructureContainer).store[RESOURCE_ENERGY] : 0), 0);
    const held = kept ? 1 : BuildOrder.holding(view.sites, view.storage?.store[RESOURCE_ENERGY], controller.ticksToDowngrade, Downgrade.guardBelow(controller.level), loose);
    this.state.held = held;
    const excess = held > 0 ? { count: 0, works: 0, energy: 0 } : crew.excess;
    let want = 0;
    if (this.stage >= 2) {
      want = held > 0 ? 0 : crew.standard;
      // With one MOVE it walks slowly, so its successor is ordered early
      // enough to be made and to walk there before the old one dies.
      const walk = box && spawn ? Math.ceil(Matcher.range(spawn.pos, box.pos) * Tuning.HAUL_DETOUR) : Tuning.REPLACE_DEFAULT_DISTANCE;
      const lead = Lifecycle.lead(body, walk);
      ColonyStore.request(room, {
        key: "upgrader",
        role: "upgrader",
        kind,
        want,
        max: most,
        // RULE: with no standard upgrader that still counts (none
        // alive, or the only ones so near their end that a successor
        // is due) and one wanted, the first comes before builders,
        // reservers and remote crews: the energy they bring is worth
        // nothing while nobody spends it. (Seen live: 0 upgraders, 8
        // wanted, 5,200 unused, the spawn busy with remote haulers.
        // Later: the one upgrader's successor stood at priority 40
        // behind a builder, a reserver and remote crews, the room had
        // no upgrader for 200 ticks and made 300 points per 100 ticks
        // instead of 2,100.)
        priority: want > 0 && !upgraders.some((c) => Lifecycle.counts(c, lead)) ? Tuning.SPAWN_PRIORITY_FIRST_UPGRADER : Tuning.SPAWN_PRIORITY_UPGRADER,
        lead,
        by: this.label,
        reason: held > 0
          ? `none ordered while ${held} spawn, tower, extension or storage sites wait to be built`
          : capped
          ? "level 8: the game takes at most 15 energy a tick from a room, which one upgrader does"
          : box
          ? `a budget of ${crew.budget} WORK parts (${view.storage ? `${weighed} energy in storage against a reserve of ${reserve}` : `${spare} energy unused`}), ${works} on each standard upgrader, with room for ${spots.length} to stand at the controller`
          : "upgrading until the container by the controller is built",
      });
      if (excess.count > 0) {
        ColonyStore.request(room, {
          key: "upgrader:excess",
          role: "excessUpgrader",
          kind: "worker",
          want: excess.count,
          max: excess.energy,
          priority: Tuning.SPAWN_PRIORITY_EXCESS_UPGRADER,
          by: this.label,
          reason: `the budget of ${crew.budget} WORK parts is ${crew.budget - crew.standard * works} more than ${crew.standard} standard upgraders hold, and there is no room for another at the controller`,
        });
      } else {
        ColonyStore.withdraw(room, "upgrader:excess");
      }
    }

    // Each standard upgrader has a tile of its own.
    const key = (p: { x: number; y: number }): string => `${p.x},${p.y}`;
    const taken = new Set<string>();
    for (const creep of upgraders) {
      const at = creep.memory.at;
      if (at && spots.some((s) => key(s) === key(at)) && !taken.has(key(at))) taken.add(key(at));
      else delete creep.memory.at;
    }
    for (const creep of upgraders) {
      if (creep.memory.at) continue;
      const free = spots.find((s) => !taken.has(key(s)));
      if (!free) continue;
      creep.memory.at = { x: free.x, y: free.y };
      taken.add(key(free));
    }

    const allowHarvest = ColonyStore.byRole(room, "miner").length === 0;
    // The room has no spawn and one is being built: nothing matters more,
    // because no creep here can be replaced until it stands. Every
    // upgrader leaves the controller and builds it, fetching energy
    // wherever it lies. The controller is still saved from losing a level.
    const rebuilding = view.spawns.length === 0 && view.sites.some((s) => s.structureType === STRUCTURE_SPAWN);
    this.state.rebuilding = rebuilding;
    if (rebuilding) {
      const site = view.sites.find((s) => s.structureType === STRUCTURE_SPAWN)!;
      // With one MOVE and one CARRY an upgrader would spend its life
      // walking to the container and back. Once in reach of the site it
      // stays, and haulers hand it energy there (HaulingProcess).
      const fed = ColonyStore.byRole(room, "hauler").length > 0;
      for (const creep of [...upgraders, ...roamers]) {
        if (creep.memory.task?.t === "upgrade" && controller.ticksToDowngrade >= Downgrade.guardBelow(controller.level)) delete creep.memory.task;
        const stays = fed && creep.pos.getRangeTo(site) <= 3;
        WorkerDuties.assign(creep, view, ["guard", "build"], { by: this.label, allowHarvest, topUp: true, only: stays ? { x: creep.pos.x, y: creep.pos.y, range: 1 } : undefined });
      }
    }
    let boosting = 0;
    for (const creep of rebuilding ? [] : upgraders) {
      // A new standard upgrader goes past the labs first when the room
      // holds a compound that makes its WORK parts count for more.
      if (this.colony.labs && this.boost(creep, view, controller.level)) {
        boosting++;
        continue;
      }
      // At the end of its life a boosted one hands the boost back in.
      if (this.colony.labs && this.giveBack(creep)) continue;
      // Once its container stands, the standard upgrader takes energy
      // only from it, or from what lies right beside it. It does not go
      // looking elsewhere.
      // One that stands at the container past the links' limit takes
      // from the container.
      const at = creep.memory.at;
      const mine = second && at && secondSpots.some((s) => s.x === at.x && s.y === at.y) ? second : box;
      // Haulers fill the container for those marked so (HaulingProcess).
      if (mine === second && second) creep.memory.feed = second.id;
      else delete creep.memory.feed;
      const only = mine ? { x: mine.pos.x, y: mine.pos.y, range: 1 } : undefined;
      WorkerDuties.assign(creep, view, ["upgrade"], { by: this.label, allowHarvest: allowHarvest && !box, only });
      const task = creep.memory.task;
      if (task?.t === "upgrade" && creep.memory.at && task.x === undefined) {
        task.x = creep.memory.at.x;
        task.y = creep.memory.at.y;
      }
      // Top up while it works. The game lets a creep take energy and
      // upgrade in the same tick; fetching as a task of its own costs a
      // 15 WORK upgrader with one CARRY every fourth tick.
      if (task?.t === "upgrade") {
        const works = creep.body.filter((p) => p.type === WORK).length;
        // From its own store first; one that also touches the link takes
        // from that while the container is empty.
        const feed = mine && (mine.store[RESOURCE_ENERGY] > 0 || !view.controllerLink || !creep.pos.isNearTo(view.controllerLink)) ? mine : (view.controllerLink ?? box);
        if (feed && creep.store[RESOURCE_ENERGY] < 2 * works && feed.store[RESOURCE_ENERGY] > 0 && creep.pos.isNearTo(feed)) {
          if (creep.withdraw(feed, RESOURCE_ENERGY) === OK) this.state.topUps = ((this.state.topUps as number | undefined) ?? 0) + 1;
        }
      }
    }
    for (const creep of rebuilding ? [] : roamers) {
      WorkerDuties.assign(creep, view, ["upgrade"], { by: this.label, allowHarvest: false, topUp: true, skip: box?.id });
    }

    this.state.boosting = boosting;
    this.state.spots = spots.length;
    this.state.budget = crew.budget;
    this.state.have = upgraders.length;
    this.state.want = want;
    this.state.spare = spare;
    this.state.roamers = roamers.length;
    this.state.wantRoamers = this.stage >= 2 ? excess.count : 0;
    this.state.roamerWorks = excess.works;
    this.state.level = controller.level;
    this.state.progress = controller.progressTotal
      ? Math.floor((100 * controller.progress) / controller.progressTotal)
      : 100;
    this.state.downgrade = controller.ticksToDowngrade;
  }

  // True while a boosted creep near the end of its life walks to the
  // labs to have the boost taken off: half the compound comes back as
  // a pile there, which the keeper carries to storage.
  private giveBack(creep: Creep): boolean {
    const block = this.colony.labs;
    if (!block || block.x < 0 || !creep.memory.boosted) return false;
    const parts = creep.body.filter((p) => p.boost !== undefined).length;
    if (!UpgradeBoost.giveBack(parts, creep.ticksToLive ?? CREEP_LIFE_TIME, Math.max(Math.abs(creep.pos.x - block.x), Math.abs(creep.pos.y - block.y)), Tuning.UPGRADE_UNBOOST_MARGIN)) return false;
    if (this.colony.threat >= 2) return false;
    const answer = LabBoosts.unboost(creep);
    if (answer === "working") {
      delete creep.memory.task;
      return true;
    }
    if (answer === "done") {
      this.state.returned = ((this.state.returned as number | undefined) ?? 0) + 1;
      this.decide(`${creep.name} handed its boost back at the labs before dying: half the compound returns`);
    }
    return false;
  }

  // True while the creep is on its way to, or waiting at, the labs.
  // Decided once, when it is new; given up when the labs cannot do it.
  private boost(creep: Creep, view: NonNullable<UpgradeProcess["view"]>, level: number): boolean {
    if (creep.memory.boosted || creep.spawning) return false;
    const colony = this.colony;
    const waiting = colony.boosts?.[creep.name];
    let need: { [compound: string]: number } | undefined = waiting?.need;
    if (!need) {
      if ((creep.ticksToLive ?? CREEP_LIFE_TIME) >= Tuning.UPGRADE_BOOST_MIN_LIFE && LabBoosts.ready(view.room.name)) {
        const promised: Record<string, number> = {};
        for (const entry of Object.values(colony.boosts ?? {})) for (const [c, n] of Object.entries(entry.need)) promised[c] = (promised[c] ?? 0) + n;
        need = UpgradeBoost.pick(creep.body.filter((p) => p.type === WORK).length, LabDesk.look(view, colony)?.stock ?? {}, level, 0, promised);
      }
      if (!need) {
        creep.memory.boosted = true;
        return false;
      }
      this.decide(`${creep.name} goes to the labs for ${Object.entries(need).map(([c, n]) => `${n} ${c}`).join(", ")}: its WORK parts then put ${UpgradeBoost.GAIN[Object.keys(need)[0]] ?? 1} times as much into the controller for the same energy`);
    }
    const answer = LabBoosts.boost(creep, need);
    if (answer === "working") {
      delete creep.memory.task;
      return true;
    }
    creep.memory.boosted = true;
    if (answer === "done") this.state.boosted = ((this.state.boosted as number | undefined) ?? 0) + 1;
    return false;
  }

  override status(): string {
    return `level ${this.state.level ?? "?"} (${this.state.progress ?? 0}%), ${this.state.have ?? 0} of ${this.state.want ?? 0} standard upgraders, ${this.state.roamers ?? 0} of ${this.state.wantRoamers ?? 0} for excess`;
  }

  explain(): string[] {
    const lines = [
      `Controller level ${this.state.level ?? "?"}, ${this.state.progress ?? 0}% of the way to the next. Downgrades in ${this.state.downgrade ?? "?"} ticks if left alone.`,
      `Has ${this.state.have ?? 0} standard upgraders, wants ${this.state.want ?? 0}. Has ${this.state.roamers ?? 0} excess upgraders, wants ${this.state.wantRoamers ?? 0}${this.state.wantRoamers ? ` with ${this.state.roamerWorks} WORK each` : ""}. Unused energy in the room: ${this.state.spare ?? 0}, of which ${this.state.reserve ?? Tuning.EXCESS_RESERVE_ENERGY} is kept as a reserve before extra upgrading spends any${this.state.reserveFull && this.state.reserveFull > (this.state.reserve ?? 0) ? ` (rising by ${Tuning.RESERVE_FILL_PER_TICK} a tick to ${this.state.reserveFull} while it is quiet)` : ""}.`,
    ];
    if (this.state.rebuilding) lines.push("The room has no spawn: every upgrader is building the new one, and the controller is only kept from losing a level.");
    if (this.state.kept) {
      lines.push(`No upgraders are ordered for now and none are fed: ${this.state.kept}. The energy is kept for towers, defenders and walls.`);
    } else if ((this.state.held as number) > 0) {
      lines.push(`No upgraders are ordered for now: ${this.state.held} spawn, tower, extension or storage sites are waiting, and builders get the energy first. Upgraders already alive use what is left.`);
    }
    if (this.colony.labs && this.colony.labs.x >= 0) lines.push(`New standard upgraders are boosted when the room holds 30 of a compound per WORK part: GH (1.5 times the progress), GH2O (1.8), and at level 8 XGH2O (2). Boosted so far: ${this.state.boosted ?? 0}; at the labs now: ${this.state.boosting ?? 0}. A boosted one walks back to the labs at the end of its life and gets half the compound back (so far: ${this.state.returned ?? 0}).`);
    if ((this.state.linkFed as number) > 0) lines.push(
        (this.state.boxFed as number) > 0
          ? `Fed through links: they can keep ${this.state.linkFed} standard upgraders working. Up to ${this.state.boxFed} more stand at the container by the controller, which haulers fill. A standard upgrader takes energy and upgrades in the same tick.`
          : `Fed through links: they can keep ${this.state.linkFed} standard upgraders working, so no more than that are made. A standard upgrader takes energy and upgrades in the same tick.`,
      );
    if (this.state.capped) lines.push("Level 8: the game lets a room put at most 15 energy a tick into its controller, so one standard upgrader is kept and no excess upgraders. That still counts toward the account's level, and it waits while the room holds less than its reserve. Unused energy goes to walls, the nuker, the power spawn, other rooms and the market.");
    lines.push(
      this.stage < 2
        ? "Stage 1: pioneers upgrade when nothing else needs doing, so no upgraders are ordered."
        : `Rule: the budget is one standard upgrader's WORK parts plus one part per energy per tick needed to spend unused energy over ${Tuning.EXCESS_RESERVE_ENERGY} within ${Tuning.EXCESS_SPEND_TICKS} ticks (with storage: what storage holds over the reserve, within ${Tuning.STORAGE_SPEND_TICKS} ticks, and a further standard upgrader only for a whole one's worth); now ${this.state.budget ?? 0} parts. Standard upgraders, which stand still at the controller's container, take it first, up to the ${this.state.spots ?? 0} tiles in reach of both the container and the controller (one more is left free for haulers). What is left goes to excess upgraders that fetch energy themselves, up to ${Tuning.EXCESS_UPGRADERS_MAX}.`,
    );
    return lines;
  }
}
