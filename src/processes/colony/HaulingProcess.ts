import { CpuAccount } from "../../kernel/CpuAccount";
import { Mover } from "../../movement/Mover";
import { BuildOrder } from "../../build/BuildOrder";
import { LateBuilds } from "../../build/LateBuilds";
import { ColonyStore } from "../../colony/ColonyStore";
import { MiningPlan } from "../../mining/MiningPlan";
import { SiegePlan } from "../../defense/SiegePlan";
import { Tuning } from "../../config/Tuning";
import { Demand, Matcher, Supply } from "../../hauling/Matcher";
import { Bodies } from "../../creeps/Bodies";
import { Lifecycle } from "../../creeps/Lifecycle";
import { Parking } from "../../layout/Parking";
import { RoomView } from "../../world/RoomView";
import { Downgrade } from "../../upgrade/Downgrade";
import { ColonyChild } from "./ColonyChild";

// Moves energy from where it piles up to where it is needed. Each trip is a
// small contract: this hauler takes energy from here to there for this
// reason. Supply is source containers, piles on the ground, tombstones and
// ruins. Demand is the spawn and extensions, towers, the container by the
// controller, then storage.
export class HaulingProcess extends ColonyChild {
  static readonly TYPE = "hauling";

  run(): void {
    const view = this.view;
    if (!view) return;
    const lap = CpuAccount.laps("hauling");
    const room = this.roomName;
    const haulers = ColonyStore.byRole(room, "hauler");

    if (this.stage >= 2) {
      // With an enemy force here or next door one more is kept: the
      // tower and the extensions for defenders must stay full, and a
      // single hauler is a single point of failure.
      const siege = this.colony.siege !== undefined && this.colony.siege > Game.time;
      const needed = this.haulersNeeded(view);
      // A room that needs the second hauler only as a spare gets a small one.
      // RULE: a room with storage never stands on one hauler. The count
      // covers the sources and the upgraders, not the refilling of the
      // spawn, extensions and towers, and one creep cannot be at both
      // ends of the room. (Seen live: a level 5 room counted one hauler;
      // for 325 ticks the source container stood full at 2,000, the
      // upgraders' container at 0 and upgrading fell from 21 points a
      // tick to between 1 and 10, until the backlog rule added one.)
      const small = Tuning.HAULER_SMALL_SETS > 0 && needed === 1 && (view.room.energyCapacityAvailable >= Tuning.HAULER_LARGE_FROM_CAPACITY || view.storage !== undefined) && !siege;
      this.state.small = small ? 1 : 0;
      if (small) {
        ColonyStore.request(room, {
          key: "smallHauler",
          role: "hauler",
          kind: "smallHauler",
          want: 1,
          priority: Tuning.SPAWN_PRIORITY_HAULER,
          by: this.label,
          reason: "one large hauler carries what the sources produce; a small one beside it keeps the spawn and towers full",
        });
      }
      // The count is an estimate. When it is too low it shows: energy
      // lies on the ground though somebody needs it and no hauler is
      // free. One more is kept while that lasts (seen live: 2,000 beside
      // a full source container, the spawn empty, two haulers).
      const loose = view.dropped.reduce((sum, r) => sum + r.amount, 0);
      // (Not when haulers have mostly been waiting: one busy tick among
      // idle ones is no backlog. Seen live: six idle haulers, a seventh ordered.)
      // A source container full to the brim is the same sign, sooner:
      // what the miner digs from then on falls beside it.
      const brimful = view.sourceContainers.some((box) => box.store.getFreeCapacity(RESOURCE_ENERGY) === 0);
      const behind = (loose >= Tuning.HAULER_BACKLOG || brimful) && ((this.state.open as number) ?? 0) > 0 && ((this.state.parked as number) ?? 0) === 0 && ((this.state.idle as number | undefined) ?? 0) < 0.5;
      if (behind) this.state.behind = Game.time;
      // It can be too high as well: the count assumes every source is
      // dug in full and all of it has to be carried, but workers load
      // at the sources and a room without storage only moves what
      // somebody needs. That shows as haulers waiting with nothing to
      // move. While on average a whole hauler waits, one fewer is kept;
      // a backlog brings it back. (Seen live: six haulers in a level 2
      // room, four of them empty.)
      // Only before storage stands: with storage, haulers bank what
      // nobody needs, and waiting ones are a reserve for refilling.
      if (view.storage) this.state.trim = 0;
      const waiting = ((this.state.idle as number | undefined) ?? 0) * (1 - 1 / Tuning.HAULER_IDLE_TICKS) + (((this.state.parked as number) ?? 0) / Tuning.HAULER_IDLE_TICKS);
      this.state.idle = waiting;
      let trim = (this.state.trim as number | undefined) ?? 0;
      const settled = Game.time - ((this.state.trimAt as number | undefined) ?? 0) >= Tuning.HAULER_IDLE_TICKS;
      // A backlog first brings the one extra hauler below; a dropped
      // hauler comes back when the backlog outlasts that.
      if (!behind && Game.time - ((this.state.behind as number | undefined) ?? -Infinity) > Tuning.HAULER_BACKLOG_TICKS) delete this.state.behind0;
      else if (behind) this.state.behind0 ??= Game.time;
      const lasting = behind && Game.time - ((this.state.behind0 as number | undefined) ?? Game.time) >= Tuning.HAULER_UNTRIM_TICKS;
      if (trim > 0 && (siege || (lasting && Game.time - ((this.state.trimAt as number | undefined) ?? 0) >= Tuning.HAULER_UNTRIM_TICKS))) {
        trim = siege ? 0 : trim - 1;
        this.state.trimAt = Game.time;
        this.state.idle = 0;
      } else if (!siege && !behind && !view.storage && settled && waiting >= 1 && needed - trim > 1 && haulers.length <= needed - trim) {
        trim++;
        this.state.trimAt = Game.time;
        this.state.idle = 0;
      }
      trim = Math.min(trim, needed - 1);
      this.state.trim = trim;
      const extra = Game.time - ((this.state.behind as number | undefined) ?? -Infinity) <= Tuning.HAULER_BACKLOG_TICKS && needed < Tuning.HAULERS_MAX ? 1 : 0;
      // Under siege with a stocked storage two more, not one: towers
      // and masons mending the wall draw on storage every tick, on top
      // of what the sources give.
      // RULE: only for an attack that has lasted. (Seen live: a lone
      // Invader walked in, a 2,250-energy hauler was begun 18 ticks
      // later and took 132 ticks to make; such raiders die to the
      // towers in 11 to 29 ticks.)
      if (!siege) delete this.state.siegeSince;
      else this.state.siegeSince ??= Game.time;
      const attacked = siege && Game.time - (this.state.siegeSince as number) >= Tuning.HAULER_SIEGE_AFTER_TICKS;
      const besieged = attacked ? ((view.storage?.store[RESOURCE_ENERGY] ?? 0) > Tuning.WAR_STOCK_ENERGY ? 2 : 1) : 0;
      const want = needed - trim + besieged + extra;
      this.state.want = want;
      // RULE: the hauler that keeps house is made small. It carries a
      // few tiles between storage and the spawn, extensions and towers,
      // and a body sized for the walk to the sources is wasted on it.
      // (Seen live: the housekeeper, 2,250 energy and 132 ticks to
      // make like the others, stood 64% of its time, at a spawn 97%
      // busy whose ramparts fell behind for want of builders.)
      // Only where the standing count asks for three: a hauler added
      // for a passing backlog or an attack does not make the room one.
      // And only where haulers are the large kind: below that a
      // hauler costs little more than the housekeeper would.
      const house = view.storage !== undefined && needed - trim >= Tuning.HOUSEKEEPER_FROM_HAULERS && view.room.energyCapacityAvailable >= Tuning.HAULER_LARGE_FROM_CAPACITY ? 1 : 0;
      if (house > 0) {
        ColonyStore.request(room, {
          key: "housekeeper",
          role: "hauler",
          kind: "hauler",
          want: 1,
          max: Tuning.HOUSEKEEPER_ENERGY,
          priority: Tuning.SPAWN_PRIORITY_HAULER_MORE,
          by: this.label,
          reason: "a small hauler that keeps house: storage to the spawn, extensions and towers",
        });
      } else ColonyStore.withdraw(room, "housekeeper");
      ColonyStore.request(room, {
        key: "hauler",
        role: "hauler",
        kind: "hauler",
        want: want - house,
        // The first hauler matters most: without one, miners fill
        // containers that nobody empties.
        // RULE: once two haulers that still count are at work, further
        // ones wait for a remote miner whose haulers stand idle. (Seen
        // live: four large haulers fell due together and were made in
        // a row, 540 ticks of spawn time, while all three remote
        // miners aged out; three sources stood idle 330 to 500 ticks
        // and a reservation lapsed.)
        priority:
          haulers.length === 0
            ? Tuning.SPAWN_PRIORITY_FIRST_HAULER
            : haulers.filter((c) => c.memory.req !== "housekeeper" && Lifecycle.counts(c, Lifecycle.lead(c.body.map((p) => p.type), 0))).length >= Tuning.HAULERS_BEFORE_REMOTE_MINERS
              ? Tuning.SPAWN_PRIORITY_HAULER_MORE
              : Tuning.SPAWN_PRIORITY_HAULER,
        by: this.label,
        reason:
          haulers.length === 0
            ? "no hauler alive"
            : `${want} haulers can carry what the sources produce${trim ? ` (${trim} fewer than the walk asks for, since haulers stood waiting with nothing to move)` : ""}${besieged > 0 ? `, ${besieged} of them extra while an enemy force is near` : ""}${extra ? `, one of them extra because ${brimful && loose < Tuning.HAULER_BACKLOG ? "a source container stood full" : `${loose} energy lay uncollected`} while recipients waited` : ""}`,
      });
    }

    const underThreat = this.colony.threat >= 2;
    lap("hauler count and wish");
    const demands: Demand[] = [];
    for (const target of [...view.spawns, ...view.extensions]) {
      demands.push({
        id: target.id,
        pos: target.pos,
        need: target.store.getFreeCapacity(RESOURCE_ENERGY) - view.incoming(target.id),
        priority: 9,
        what: "spawn and extensions",
      });
    }
    for (const tower of view.towers) {
      // At war towers are kept full, not merely above the refill mark.
      if (tower.store[RESOURCE_ENERGY] >= (this.colony.war !== undefined ? Tuning.TOWER_WAR_FULL : Tuning.TOWER_REFILL_BELOW) && !underThreat) continue;
      demands.push({
        id: tower.id,
        pos: tower.pos,
        need: tower.store.getFreeCapacity(RESOURCE_ENERGY) - view.incoming(tower.id),
        // A tower in a fight outranks everything while it is under its
        // fighting reserve: it is what keeps the spawn alive. Above
        // that it comes after the spawn and extensions. (Sim Lab, level
        // 8: towers mending a wall under fire drew energy every tick,
        // were served first every time, and the extensions stood at 300
        // of 12,900 beside 400,000 in storage: no hauler or mason could
        // be made any more.)
        priority: underThreat && tower.store[RESOURCE_ENERGY] < Tuning.TOWER_REPAIR_RESERVE ? 10 : 7,
        what: underThreat && tower.store[RESOURCE_ENERGY] < Tuning.TOWER_REPAIR_RESERVE ? "tower, under threat" : "tower",
      });
    }
    // Upgraders are fed through a link once the pair stands: haulers then
    // only load the link beside storage.
    const upgradeBox: StructureContainer | StructureLink | undefined = view.controllerLink ? view.hubLink : view.controllerContainer;
    const viaLink = view.controllerLink !== undefined;
    // While a spawn, tower or extension waits to be built, the upgraders'
    // container is filled last: the drop-off container, where builders
    // load, comes first. Not when the controller is close to losing a
    // level, and storage, once there is one, serves builders regardless.
    const waiting = BuildOrder.holding(view.sites, view.storage?.store[RESOURCE_ENERGY], view.room.controller?.ticksToDowngrade, Downgrade.guardBelow(view.room.controller?.level ?? 0));
    const held = waiting > 0;
    this.state.held = waiting;
    // Under attack, or at war with too little in store, the upgraders
    // get nothing: the energy is kept for defence.
    const kept = SiegePlan.holdUpgrading(this.colony, view.storage?.store[RESOURCE_ENERGY], view.room.controller?.ticksToDowngrade, Game.time, Downgrade.guardBelow(view.room.controller?.level ?? 0));
    this.state.kept = kept ?? "";
    // A room rebuilding its only spawn feeds no upgrading at all: every
    // load goes to the creeps building it, handed over where they stand,
    // and after that to where builders fetch it.
    const spawnSite = view.spawns.length === 0 ? view.sites.find((s) => s.structureType === STRUCTURE_SPAWN) : undefined;
    if (spawnSite) {
      for (const creep of ColonyStore.creeps(room)) {
        if (creep.memory.role === "hauler" || creep.spawning || creep.pos.roomName !== room || creep.pos.getRangeTo(spawnSite) > 3) continue;
        if (!creep.body.some((p) => p.type === WORK) || creep.store.getCapacity() === 0) continue;
        demands.push({ id: creep.id, pos: creep.pos, need: creep.store.getFreeCapacity(RESOURCE_ENERGY) - view.incoming(creep.id), priority: 8, what: "a creep building the new spawn" });
      }
    }
    const rebuilding = spawnSite !== undefined && (view.room.controller?.ticksToDowngrade ?? 0) >= Downgrade.guardBelow(view.room.controller?.level ?? 0);
    // In quiet times the storage reserve fills from part of the income
    // (see UpgradeProcess). While storage is under the level kept back
    // for now, it comes before the upgraders' container; otherwise the
    // container takes everything and storage stays empty. (Seen live.)
    const floor = this.colony.reserveFrom?.now;
    const lateShare = LateBuilds.share(room);
    const lateWait = lateShare > 0 && view.hostiles.length === 0 && BuildOrder.waitsForUpgrading(view.sites, view.storage?.store[RESOURCE_ENERGY], floor, Game.time, lateShare);
    const saving =
      view.storage !== undefined &&
      floor !== undefined &&
      // Only for a first cushion: below it the spawn and tower have
      // nothing to fall back on. Above it the upgraders come first
      // again and the reserve grows by fewer upgraders being ordered,
      // not by letting the ones alive stand idle. (Seen live: three
      // upgraders with nothing to do while storage crept up.)
      // RULE: nor is the bottom half of the reserve the upgraders'.
      // Under it storage is filled first, and the upgraders alive get
      // what comes in once it is back. (Seen live: with a reserve of
      // 5,400 kept, two standing upgraders ordered in a full spell
      // drew storage from 12,200 to 0 in 765 ticks.)
      // While the builders of a late building wait their half of the
      // window, the upgraders are fed from a lower level: that half is
      // theirs. (Seen live: storage began each waiting half near 9,000
      // and passed the usual 10,250 only at its end, so the upgrader
      // still stood empty half the time.)
      view.storage.store[RESOURCE_ENERGY] < SiegePlan.savingLine(floor) * (lateWait ? Tuning.LATE_SITE_FEED_SHARE : 1) &&
      (view.room.controller?.ticksToDowngrade ?? 0) >= Downgrade.guardBelow(view.room.controller?.level ?? 0);
    this.state.saving = saving;
    if (upgradeBox && !kept && !rebuilding && !saving) {
      demands.push({
        id: upgradeBox.id,
        pos: upgradeBox.pos,
        // Through links, the link beside storage is loaded only with what
        // the controller's link has room for beyond what it holds: links
        // at the sources send there too.
        need:
          (viaLink
            ? Math.min(upgradeBox.store.getFreeCapacity(RESOURCE_ENERGY), Math.max(0, view.controllerLink!.store.getFreeCapacity(RESOURCE_ENERGY) - upgradeBox.store[RESOURCE_ENERGY]))
            : upgradeBox.store.getFreeCapacity(RESOURCE_ENERGY)) - view.incoming(upgradeBox.id),
        priority: held ? 0 : 3,
        what: viaLink
          ? "the link that feeds the upgraders"
          : held
            ? "the upgraders' container, last while building waits"
            : "the upgraders' container",
      });
    }
    // Past what the links can feed, standard upgraders stand at the
    // container by the controller (UpgradeProcess), and haulers fill it.
    const second = view.secondFeed;
    const atSecond = second ? ColonyStore.byRole(this.roomName, "upgrader").filter((c) => c.memory.feed === second.id) : [];
    if (second && atSecond.length > 0 && !kept && !rebuilding && !saving) {
      demands.push({
        id: second.id,
        pos: second.pos,
        need: second.store.getFreeCapacity(RESOURCE_ENERGY) - view.incoming(second.id),
        priority: held ? 0 : 3,
        what: "the upgraders' container, for those the links cannot feed",
      });
    }
    // The drop-off container takes what nobody else needs, so that source
    // containers are emptied toward the spawn.
    // The drop-off point is storage once it stands, and the container
    // beside its tile until then. The old container is then only emptied.
    const hubBox: StructureStorage | StructureContainer | undefined = view.storage ?? view.hubContainer;
    const oldBox = view.retiredBox;
    if (hubBox && !view.storage) {
      demands.push({
        id: hubBox.id,
        pos: hubBox.pos,
        need: hubBox.store.getFreeCapacity(RESOURCE_ENERGY) - view.incoming(hubBox.id),
        priority: 1,
        what: "the drop-off container",
      });
    }
    if (view.storage) {
      demands.push({
        id: view.storage.id,
        pos: view.storage.pos,
        need: view.storage.store.getFreeCapacity(RESOURCE_ENERGY) - view.incoming(view.storage.id),
        priority: 1,
        what: "storage",
      });
    }
    lap("listing demands");
    // Energy still wanted that no hauler is bringing or about to fetch.
    // Collecting more than this would only leave haulers standing around
    // with full loads, and take the piles pioneers and builders live on.
    let unmet = demands.reduce((sum, d) => sum + Math.max(0, d.need), 0);
    // RULE: with energy in storage, a load being fetched from a source
    // or a pile is on its way to storage, not to the spawn. It is not
    // counted as an answer to what the spawn, towers and upgraders
    // wait for; storage beside them answers that now. (Seen live: a
    // spawn at 18 of 1,300 energy and 84% busy, 23 recipients waiting
    // and 51,600 in storage. Three haulers were out at the sources,
    // their empty space counted as energy already coming, and the
    // fourth stood by with "nothing to move".)
    const stocked = view.storage !== undefined && view.storage.store[RESOURCE_ENERGY] >= Tuning.MIN_PICKUP;
    let afar = 0;
    // (The housekeeper's load answers the spawn, extensions and towers
    // only, so it counts for no more than they still want.)
    const urgentNeed = demands.reduce((sum, d) => sum + (d.priority >= 7 ? Math.max(0, d.need) : 0), 0);
    lap("open needs");
    for (const creep of haulers) {
      const t = creep.memory.task?.t;
      if (creep.name === this.state.keeper && t !== "transfer") {
        unmet -= Math.min(urgentNeed, t === "withdraw" ? creep.store.getCapacity() : creep.store[RESOURCE_ENERGY]);
        continue;
      }
      if (t === "pickup" || t === "withdraw") {
        const taking = Math.min(creep.store.getFreeCapacity(), creep.memory.task?.n ?? Infinity);
        unmet -= taking;
        if (stocked && creep.memory.task?.id !== view.storage?.id) afar += taking;
      } else if (t !== "transfer") unmet -= creep.store[RESOURCE_ENERGY];
    }
    // The same, leaving the drop-off container out: energy is taken from
    // it only for someone else, never to be carried straight back.
    const hubNeed = Math.max(0, demands.find((d) => d.id === hubBox?.id)?.need ?? 0);
    let unmetElsewhere = unmet - hubNeed + afar;
    // While building waits, the upgraders' container is no reason to empty
    // the drop-off container either, unless that one is full.
    if (held && hubNeed > 0) unmetElsewhere -= Math.max(0, demands.find((d) => d.id === upgradeBox?.id)?.need ?? 0);

    const supplies: Supply[] = [];
    const shun = (pos: RoomPosition): boolean => SiegePlan.shunLoose(this.colony, pos, view.hostiles, Game.time);
    for (const pile of view.dropped) {
      if (shun(pile.pos)) continue;
      supplies.push({ id: pile.id, pos: pile.pos, available: pile.amount - view.reserved(pile.id), decays: true });
    }
    for (const tomb of view.tombstones) {
      if (shun(tomb.pos)) continue;
      supplies.push({ id: tomb.id, pos: tomb.pos, available: tomb.store[RESOURCE_ENERGY] - view.reserved(tomb.id), decays: true });
    }
    for (const ruin of view.ruins) {
      if (shun(ruin.pos)) continue;
      supplies.push({ id: ruin.id, pos: ruin.pos, available: ruin.store[RESOURCE_ENERGY] - view.reserved(ruin.id), decays: true });
    }
    for (const box of view.sourceContainers) {
      supplies.push({ id: box.id, pos: box.pos, available: box.store[RESOURCE_ENERGY] - view.reserved(box.id), decays: false });
    }
    // What an earlier owner left in buildings we cannot use.
    for (const left of view.loot) {
      supplies.push({ id: left.id, pos: left.pos, available: left.store[RESOURCE_ENERGY] - view.reserved(left.id), decays: false });
    }
    if (oldBox) {
      supplies.push({ id: oldBox.id, pos: oldBox.pos, available: oldBox.store[RESOURCE_ENERGY] - view.reserved(oldBox.id), decays: false });
    }
    // What links at the sources sent to the link beside storage, beyond
    // what the controller's link will take from it: into storage.
    const hubLink = view.storage && view.sourceLinks.length > 0 ? view.hubLink : undefined;
    if (hubLink && view.storage) {
      const onward = view.controllerLink && !kept && !saving ? view.controllerLink.store.getFreeCapacity(RESOURCE_ENERGY) : 0;
      const surplus = hubLink.store[RESOURCE_ENERGY] - onward - view.reserved(hubLink.id);
      if (surplus >= Tuning.LINK_UNLOAD_MIN) {
        supplies.push({ id: hubLink.id, pos: hubLink.pos, available: surplus, decays: false });
      }
    }
    if (hubBox) {
      supplies.push({ id: hubBox.id, pos: hubBox.pos, available: hubBox.store[RESOURCE_ENERGY] - view.reserved(hubBox.id), decays: false });
    }

    const park = this.parkingSpot(view);
    let parked = 0;
    // RULE: with storage stocked and three or more haulers, one of them
    // keeps house. It carries only between storage and the spawn,
    // extensions and towers, and waits loaded beside storage in
    // between. (Seen live: the upgraders' container lay 35 tiles from
    // storage; four of five haulers were on that 70-tick round at once,
    // and the spawn, which is served first by whoever is free, waited
    // for one to come back: 84% busy, mostly waiting for energy, with
    // remote miners and upgraders made hundreds of ticks late.)
    const able = haulers.filter((c) => !c.spawning);
    let keeper = able.find((c) => c.name === this.state.keeper);
    // The one made for it takes the job over as soon as it stands.
    const made = able.find((c) => c.memory.req === "housekeeper" && (c.ticksToLive ?? CREEP_LIFE_TIME) >= Tuning.LAST_LOAD_TICKS);
    if (made && stocked && able.length >= Tuning.HOUSEKEEPER_FROM_HAULERS) keeper = made;
    if (!stocked || able.length < Tuning.HOUSEKEEPER_FROM_HAULERS || (keeper && (keeper.ticksToLive ?? CREEP_LIFE_TIME) < Tuning.LAST_LOAD_TICKS)) keeper = undefined;
    if (!keeper && stocked && able.length >= Tuning.HOUSEKEEPER_FROM_HAULERS) {
      const at = view.storage!.pos;
      keeper = able
        .filter((c) => (c.ticksToLive ?? CREEP_LIFE_TIME) >= Tuning.LAST_LOAD_TICKS && (!c.memory.task || c.memory.task.t === "park"))
        .sort((a, b) => Matcher.range(a.pos, at) - Matcher.range(b.pos, at))[0];
    }
    if (keeper) this.state.keeper = keeper.name;
    else delete this.state.keeper;
    lap("first pass over haulers");
    for (const creep of haulers) {
      // RULE: an old hauler's delivery is checked again on every tick
      // of the trip, not only when it is given. A stop on the way eats
      // the margin, and a load that no longer fits its life goes into
      // storage instead. (Seen live: a hauler got a 12-tile delivery
      // with 34 ticks to live, stood ten ticks beside storage, set off
      // with 18 and died with 1,250 aboard on the tile beside the
      // upgraders' container.)
      const due = creep.memory.task;
      if (!creep.spawning && due?.t === "transfer" && due.id !== view.storage?.id && (creep.ticksToLive ?? CREEP_LIFE_TIME) < Tuning.HAULER_OLD_TICKS) {
        const to = Game.getObjectById<Structure>(due.id as Id<Structure>);
        const room = (to as unknown as { store?: StoreDefinition }).store?.getFreeCapacity(RESOURCE_ENERGY) ?? Infinity;
        const on = view.storage && creep.store[RESOURCE_ENERGY] > room ? Matcher.range(to?.pos ?? creep.pos, view.storage.pos) : 0;
        if (to && 2 * (Matcher.range(creep.pos, to.pos) + on) + Tuning.HAULER_LAST_MARGIN > (creep.ticksToLive ?? CREEP_LIFE_TIME)) delete creep.memory.task;
      }
      // A parked hauler is only waiting, so it can be given work at any time.
      if (creep.spawning || (creep.memory.task && creep.memory.task.t !== "park")) continue;
      const carried = creep.store[RESOURCE_ENERGY];
      const free = creep.store.getFreeCapacity();
      if (keeper && creep.name === keeper.name && view.storage) {
        const urgent = demands.filter((d) => d.priority >= 7);
        const to = carried > 0 ? Matcher.pickDemand(creep.pos, urgent) : undefined;
        // RULE: with nothing urgent open, the housekeeper loads the link
        // beside storage for the upgraders. It stands there anyway, and
        // the other haulers are away at the sources. (Seen live: two
        // 16-WORK upgraders stood empty half their lives beside an empty
        // link, with 59,000 in storage and the housekeeper waiting two
        // tiles from the link.)
        const feed = view.hubLink && view.hubLink.pos.getRangeTo(view.storage) <= 2 ? demands.find((d) => d.id === view.hubLink!.id && d.priority > 0 && d.need > 0) : undefined;
        if (to) {
          creep.memory.task = { t: "transfer", id: to.id, by: this.label, why: `keeping house: delivering to ${to.what}` };
          to.need -= carried;
          view.promise(to.id, carried);
        } else if (feed && carried > 0 && !urgent.some((d) => d.need > 0)) {
          const load = Math.min(carried, feed.need);
          creep.memory.task = { t: "transfer", id: feed.id, n: load, by: this.label, why: "keeping house: nothing urgent is open, so loading the link that feeds the upgraders" };
          feed.need -= load;
          view.promise(feed.id, load);
        } else if (free > 0 && (carried === 0 || urgent.some((d) => d.need > 0)) && view.storage.store[RESOURCE_ENERGY] - view.reserved(view.storage.id) >= free) {
          creep.memory.task = { t: "withdraw", id: view.storage.id, by: this.label, why: "keeping house: loading at storage for the spawn, extensions and towers" };
          view.claim(view.storage.id, free);
        } else if (creep.pos.getRangeTo(view.storage) > Tuning.PARKING_RANGE) {
          creep.memory.task = { t: "park", id: "", x: view.storage.pos.x, y: view.storage.pos.y, by: this.label, why: "keeping house: waiting loaded beside storage" };
        } else delete creep.memory.task;
        continue;
      }
      // Energy is only collected when somebody actually needs it.
      // RULE: a hauler near the end of its life takes only what it
      // can finish. No pickup it could not carry on from, and no
      // delivery it would die on the way to (a loaded hauler is counted
      // at two ticks a tile); what it holds then goes to the nearest
      // recipient it can reach, or into storage. (Seen live: a hauler
      // died at 36,36 with 750 energy aboard on its way to the
      // upgraders' container 35 tiles from storage. The container
      // stood at 5 for 400 ticks, the load was promised to it, and
      // upgrading fell from 22 points a tick to 9.)
      const life = creep.ticksToLive ?? CREEP_LIFE_TIME;
      const old = life < Tuning.HAULER_OLD_TICKS;
      const inLife = (pos: { x: number; y: number }, perTile: number): boolean => perTile * Matcher.range(creep.pos, pos) + Tuning.HAULER_LAST_MARGIN <= life;
      const usable = (unmetElsewhere > 0 ? supplies : supplies.filter((s) => s.id !== hubBox?.id)).filter((s) => !old || inLife(s.pos, 1) && life - Matcher.range(creep.pos, s.pos) >= Tuning.LAST_LOAD_TICKS);
      const supply =
        free > 0 && unmet > 0 ? Matcher.pickSupply(creep.pos, free, usable, Tuning.MIN_PICKUP) : undefined;
      // RULE: an old hauler that would have energy left after a
      // delivery must also have the life to carry the rest on to
      // storage from there. (Seen live: a hauler loaded 1,500 at
      // storage with 53 ticks to live and handed it out 50 at a time
      // to extensions; each short hop fitted its life, and it died
      // five tiles from storage with 750 aboard.)
      const store = view.storage;
      const andBack = (d: { pos: { x: number; y: number }; need: number }): boolean =>
        inLife(d.pos, 2) && (!store || carried <= d.need || 2 * (Matcher.range(creep.pos, d.pos) + Matcher.range(d.pos, store.pos)) + Tuning.HAULER_LAST_MARGIN <= life);
      let demand = carried > 0 ? Matcher.pickDemand(creep.pos, old ? demands.filter(andBack) : demands) : undefined;
      if (old && carried > 0 && !demand && view.storage && view.storage.store.getFreeCapacity(RESOURCE_ENERGY) >= carried && inLife(view.storage.pos, 2)) {
        creep.memory.task = { t: "transfer", id: view.storage.id, by: this.label, why: "near the end of its life: what it holds goes into storage, since it would die on the way to anyone waiting" };
        continue;
      }
      if (old && !demand && !supply && carried > 0) demand = Matcher.pickDemand(creep.pos, demands);

      // Deliver when at least half full, or when there is nothing to pick up.
      if (demand && (carried >= creep.store.getCapacity() / 2 || !supply)) {
        creep.memory.task = { t: "transfer", id: demand.id, by: this.label, why: `delivering to ${demand.what}` };
        // The link beside storage gets only what the controller's link
        // will take: more would have to be carried back out of it.
        if (viaLink && demand.id === upgradeBox?.id) creep.memory.task.n = Math.max(1, Math.min(carried, demand.need));
        demand.need -= carried;
        view.promise(demand.id, carried);
      } else if (supply) {
        const isPile = view.dropped.some((p) => p.id === supply.id);
        creep.memory.task = {
          t: isPile ? "pickup" : "withdraw",
          id: supply.id,
          by: this.label,
          why: supply.decays ? "collecting loose energy for a recipient" : "collecting from a container",
        };
        // From the link beside storage only the surplus, not what it
        // is about to send on to the controller.
        if (hubLink && supply.id === hubLink.id) creep.memory.task.n = Math.max(1, Math.min(free, supply.available));
        const taking = Math.min(free, creep.memory.task.n ?? free);
        supply.available -= taking;
        view.claim(supply.id, taking);
        unmet -= taking;
        if (!stocked || supply.id === view.storage?.id) unmetElsewhere -= taking;
      } else {
        // Nothing to do: wait away from the source, spawn and controller.
        // (An old hauler held back from work it could not finish is
        // not counted as waiting: the count of haulers must not fall
        // for it.)
        if (!old || (usable.length === 0 && !demands.some((d) => d.need > 0))) parked++;
        if (park && creep.pos.getRangeTo(new RoomPosition(park.x, park.y, room)) > Tuning.PARKING_RANGE) {
          creep.memory.task = { t: "park", id: "", x: park.x, y: park.y, by: this.label, why: "no energy needs moving, so waiting out of the way" };
        } else {
          delete creep.memory.task;
        }
      }
    }

    lap("giving tasks");
    // More haulers alive than wanted: one that waits empty is taken
    // apart at the spawn, the one with the least life left first. Its
    // CPU and part of its cost come back.
    const surplus = haulers.filter((c) => !c.spawning).length - ((this.state.want as number | undefined) ?? Infinity) - ((this.state.small as number | undefined) ?? 0);
    const spawn = view.spawns[0];
    // Not while a backlog was seen within a hauler's lifetime: the
    // extra hauler a backlog brings was taken apart when its 500 ticks
    // ran out and made anew at the next backlog (seen live: ten
    // haulers made in 2,000 ticks, a quarter of the spawn's time).
    // A spare one that is already paid for waits instead.
    const calm = Game.time - ((this.state.behind as number | undefined) ?? -Infinity) > Tuning.HAULER_SPARE_KEEP_TICKS;
    if (surplus > 0 && calm && spawn && !view.storage && (this.colony.siege === undefined || this.colony.siege <= Game.time)) {
      const spare = haulers
        .filter((c) => !c.spawning && c.store.getUsedCapacity() === 0 && (!c.memory.task || c.memory.task.t === "park"))
        .sort((a, b) => (a.ticksToLive ?? 0) - (b.ticksToLive ?? 0) || (a.name < b.name ? -1 : 1))[0];
      if (spare && parked > 0) {
        delete spare.memory.task;
        if (spare.pos.getRangeTo(spawn) > 1) Mover.go(spare, spawn, 1);
        else if (spawn.recycleCreep?.(spare) === OK) this.decide(`Took ${spare.name} apart at the spawn: ${surplus} more haulers than the ${this.state.want} wanted, and it had nothing to move`);
      }
    }

    this.state.haulers = haulers.length;
    this.state.open = demands.filter((d) => d.need > 0).length;
    this.state.parked = parked;
    this.state.contracts = haulers
      .filter((c) => c.memory.task && c.memory.task.t !== "park")
      .map((c) => `${c.name}: ${c.memory.task!.why} (${c.store[RESOURCE_ENERGY]} energy aboard)`);
    this.state.waitingEnergy = supplies.reduce((sum, s) => sum + Math.max(0, s.available), 0);
  }

  // Where idle haulers wait. Terrain never changes, so this is worked out once.
  private parkingSpot(view: RoomView): { x: number; y: number } | undefined {
    const saved = this.state.park as { x: number; y: number } | undefined;
    if (saved) return saved;
    const anchor = view.spawns[0];
    if (!anchor) return undefined;
    const terrain = view.room.getTerrain();
    const avoid = [...view.sources.map((s) => s.pos), ...view.room.find(FIND_MINERALS).map((m) => m.pos)];
    if (view.room.controller) avoid.push(view.room.controller.pos);
    const spot = Parking.spot(anchor.pos, avoid, (x, y) => x > 0 && x < 49 && y > 0 && y < 49 && terrain.get(x, y) !== TERRAIN_MASK_WALL);
    if (spot) {
      this.state.park = spot;
      this.decide(`Idle haulers wait near ${spot.x},${spot.y}, clear of the sources, spawn and controller`);
    }
    return spot;
  }

  // How many haulers it takes to carry away what the sources produce.
  // Each source makes 10 energy a tick; a hauler moves its capacity once
  // per round trip. The trip is measured to whichever of the spawn or the
  // controller is farther, since that is where the energy ends up.
  private haulersNeeded(view: RoomView): number {
    const capacity = Bodies.build("hauler", view.room.energyCapacityAvailable).filter((p) => p === "carry").length * 50;
    if (capacity === 0) return 1;
    const ends = [view.spawns[0]?.pos, view.room.controller?.pos].filter((p): p is RoomPosition => p !== undefined);
    let carryNeeded = 0;
    // The walk is measured along the real path, not as the crow flies:
    // round a wall the two differ by far more than a fixed allowance.
    // Measured once and kept, since pathfinding costs CPU.
    let walks = this.state.walks as { at: number; d: Record<string, number> } | undefined;
    if (!walks || Game.time - walks.at > Tuning.HAUL_PATH_TICKS || view.sources.some((s) => walks!.d[s.id] === undefined)) {
      walks = { at: Game.time, d: {} };
      for (const source of view.sources) {
        // A loaded hauler (two CARRY to a MOVE) takes 1 tick a tile on
        // a road, 2 on plain ground and 10 in a swamp; empty it takes 1
        // anywhere. So the way back is counted tile by tile: without
        // roads a round trip is three times the path, not twice.
        const terrain = view.room.getTerrain();
        const roads = new Set(view.structures.filter((s) => s.structureType === STRUCTURE_ROAD).map((s) => s.pos.x * 50 + s.pos.y));
        const trips = ends.map((p) => {
          const path = p.findPathTo(source.pos, { ignoreCreeps: true, range: 1 });
          const loaded = path.reduce((sum, step) => sum + (roads.has(step.x * 50 + step.y) ? 1 : terrain.get(step.x, step.y) === TERRAIN_MASK_SWAMP ? 10 : 2), 0);
          return { steps: path.length, half: (path.length + loaded) / 2 };
        });
        const steps = trips.map((t) => t.steps);
        const straight = Math.max(...ends.map((p) => Matcher.range(source.pos, p)), 1);
        // No path found (the simulator, or a source walled in): the old estimate.
        walks.d[source.id] = Math.max(...steps, 0) >= straight ? Math.max(...trips.map((t) => t.half)) + Tuning.REMOTE_TURNAROUND_TICKS / 2 : straight * Tuning.HAUL_DETOUR;
      }
      this.state.walks = walks;
    }
    const miners = ColonyStore.byRole(this.roomName, "miner");
    const linkFed = (sourceId: string): boolean =>
      MiningPlan.linkFed(
        view.sourceLink(sourceId) !== undefined,
        view.hubLink !== undefined,
        miners.filter((c) => c.memory.src === sourceId && !c.spawning).map((c) => c.body.filter((b) => b.type === CARRY).length),
      );
    this.state.linkWait = view.sources.filter((src) => view.sourceLink(src.id) !== undefined && !linkFed(src.id)).length;
    for (const source of view.sources) {
      // A source whose link takes what its miner digs needs no hauler.
      if (linkFed(source.id)) continue;
      carryNeeded += 10 * 2 * walks.d[source.id];
    }
    // RULE: what the standing upgraders use beyond what this room's own
    // sources give comes out of storage (remote crews bring it there),
    // and has to be carried from storage to their container as well.
    // (Seen live: a level 4 room with 36 WORK at the controller and
    // three haulers counted for its two sources alone. Storage rose
    // from 8,800 to 49,500, the spawn stood at 63 energy with 22
    // recipients waiting, and new upgraders came hundreds of ticks
    // late.) Excess upgraders fetch their own and are not counted.
    const fedAtBox = view.secondFeed ? ColonyStore.byRole(this.roomName, "upgrader").filter((c) => c.memory.feed === view.secondFeed!.id) : undefined;
    const box = view.controllerLink ? (fedAtBox && fedAtBox.length > 0 ? view.secondFeed : undefined) : view.controllerContainer;
    if (view.storage && box) {
      if (walks.d.box === undefined) {
        const path = view.storage.pos.findPathTo(box.pos, { ignoreCreeps: true, range: 1 });
        const straight = Math.max(Matcher.range(view.storage.pos, box.pos), 1);
        const terrain = view.room.getTerrain();
        const roads = new Set(view.structures.filter((s) => s.structureType === STRUCTURE_ROAD).map((s) => s.pos.x * 50 + s.pos.y));
        const loaded = path.reduce((sum, step) => sum + (roads.has(step.x * 50 + step.y) ? 1 : terrain.get(step.x, step.y) === TERRAIN_MASK_SWAMP ? 10 : 2), 0);
        walks.d.box = path.length >= straight ? (path.length + loaded) / 2 + Tuning.REMOTE_TURNAROUND_TICKS / 2 : straight * Tuning.HAUL_DETOUR;
      }
      const works = (fedAtBox ?? ColonyStore.byRole(this.roomName, "upgrader")).reduce((sum, c) => sum + c.body.filter((b) => b.type === WORK).length, 0);
      // Through links the first upgraders are fed already; what stands
      // at the container is carried from storage in full.
      const own = fedAtBox ? 0 : view.sources.reduce((sum, src) => sum + (linkFed(src.id) ? 0 : 10), 0);
      const fromStorage = Math.max(0, works - own);
      this.state.boxFlow = fromStorage;
      carryNeeded += fromStorage * 2 * walks.d.box;
    } else delete this.state.boxFlow;
    const least = view.room.energyCapacityAvailable >= Tuning.HAULER_LARGE_FROM_CAPACITY && Tuning.HAULER_SMALL_SETS === 0 ? Tuning.HAULERS_MIN_LARGE : 1;
    return Math.max(least, Math.min(Tuning.HAULERS_MAX, Math.ceil(carryNeeded / capacity)));
  }

  override status(): string {
    const contracts = (this.state.contracts as string[] | undefined) ?? [];
    return `${this.state.haulers ?? 0} haulers, ${contracts.length} contracts under way, ${this.state.open ?? 0} recipients waiting`;
  }

  explain(): string[] {
    const contracts = (this.state.contracts as string[] | undefined) ?? [];
    const lines = [
      `${this.state.haulers ?? 0} haulers. ${this.state.open ?? 0} recipients still need energy. ${this.state.waitingEnergy ?? 0} energy is waiting to be collected.`,
    ];
    if (this.stage < 2) lines.push("Stage 1: no haulers are ordered. Pioneers carry what they and the miners dig.");
    if ((this.state.linkWait as number) > 0) lines.push(`${this.state.linkWait} sources have a link that is not in use yet (no link beside storage to receive, or no miner with CARRY there yet): haulers are still counted for them.`);
    if (this.state.keeper) lines.push(`${this.state.keeper} keeps house: it carries only between storage and the spawn, extensions and towers, so those are filled while the others are away at the sources or the controller. With nothing urgent open it loads the link beside storage for the upgraders.`);
    if (this.state.boxFlow) lines.push(`The standing upgraders use ${this.state.boxFlow} energy a tick more than this room's own sources give; that comes out of storage, and the hauler count allows for carrying it to their container.`);
    lines.push("Delivery order: towers under their fighting reserve while under threat, spawn and extensions, towers, the upgraders' container, then the drop-off container or storage.");
    if (this.state.saving) lines.push("The upgraders' container gets no energy for now: storage is under the reserve kept back in quiet times, and is filled first.");
    if (this.state.kept) lines.push(`The upgraders get no energy for now: ${this.state.kept}.`);
    if ((this.state.held as number) > 0) {
      lines.push(`${this.state.held} spawn, tower or extension sites are waiting to be built, so the upgraders' container is filled last, after the drop-off container where builders load.`);
    }
    const park = this.state.park as { x: number; y: number } | undefined;
    if ((this.state.parked as number) > 0) {
      lines.push(`${this.state.parked} haulers have nothing to move and are waiting${park ? ` near ${park.x},${park.y}` : ""}. Energy is collected only when a recipient needs it.`);
    }
    lines.push(contracts.length > 0 ? "Contracts under way:" : "No contracts under way.");
    for (const contract of contracts) lines.push(`  ${contract}`);
    return lines;
  }
}
