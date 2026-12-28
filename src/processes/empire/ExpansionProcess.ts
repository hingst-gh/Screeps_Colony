import { Season } from "../../season/Season";
import { MiningPlan } from "../../mining/MiningPlan";
import { ColonyStore } from "../../colony/ColonyStore";
import { Mover } from "../../movement/Mover";
import { Bodies } from "../../creeps/Bodies";
import { Lifecycle } from "../../creeps/Lifecycle";
import { Conduct } from "../../conduct/Conduct";
import { CpuAccount } from "../../kernel/CpuAccount";
import { BlockedWay } from "../../movement/BlockedWay";
import { Tuning } from "../../config/Tuning";
import { ClaimChoice, ColonyFacts, ExpansionPlan } from "../../expansion/ExpansionPlan";
import { Process } from "../../kernel/Process";
import { Intel } from "../../world/Intel";
import { SafeRoute } from "../../world/SafeRoute";
import { RoomView } from "../../world/RoomView";

// Founds new colonies. While the account may own more rooms than it does
// (its Global Control Level), this picks the best room that scouts have
// seen near a colony strong enough to found one, sends a claimer, and
// then has that colony keep settlers in the new room until it has a spawn
// and can make its own miners and haulers.
//
// The new room runs as a colony of its own from the moment it is ours:
// its Build process places the first spawn, and its Pioneer process
// directs the settlers.
export class ExpansionProcess extends Process {
  // How many rooms away a colony founds another. With a league the
  // rooms we may take are few and fixed, and the good ones can lie
  // further off than a free choice would go: a claim is not spent on a
  // poor room just because it is near.
  static range(): number {
    return Conduct.leaguers().length > 0 && (Memory.agreed ?? []).length > 0 ? Tuning.EXPAND_RANGE_AGREED : Tuning.EXPAND_RANGE;
  }

  private rescue?: unknown;
  static readonly TYPE = "expansion";

  private static exits(room: string): string[] {
    return Object.values((Game.map.describeExits(room) as Record<string, string> | null) ?? {});
  }

  // Rooms the owner named that are not ours yet.
  static named(): string[] {
    return (Memory.designated ?? []).filter((room) => !Game.rooms[room]?.controller?.my);
  }

  private static kept = new Map<string, { at: number; key: string; reach: Map<string, number> }>();
  static forgetReach(): void {
    ExpansionProcess.kept.clear();
  }

  // The rooms a colony can found a colony in, with their distance:
  // those within the usual range, and the rooms the owner named up to
  // EXPAND_RANGE_NAMED away. A named room counts even while another
  // player owns it (it is where we are going), but nothing is reached
  // through it.
  // Rooms walked from one room to another by a way creeps may take,
  // kept for a while. Nothing when there is no such way.
  private static walks = new Map<string, { at: number; rooms: number | undefined }>();
  static walk(from: string, to: string): number | undefined {
    const key = `${from}>${to}`;
    const kept = ExpansionProcess.walks.get(key);
    if (kept && Game.time >= kept.at && Game.time - kept.at < Tuning.SCOUT_NAMED_LEAST_TICKS) return kept.rooms;
    const route = Game.map.findRoute(from, to, { routeCallback: (room: string) => (room === to || SafeRoute.passable(from, room) ? 1 : Infinity) });
    const rooms = Array.isArray(route) && route.length > 0 ? route.length : undefined;
    ExpansionProcess.walks.set(key, { at: Game.time, rooms });
    return rooms;
  }

  //   look: for a scout, which may cross a room another player owns.
  static reachOf(home: string, look = false): Map<string, number> {
    const named = ExpansionProcess.named();
    const zone = (room: string): string | undefined => Game.map.getRoomStatus?.(room)?.status;
    // A scout crosses a friend's room, never one whose owner may shoot
    // it: sent through such a room to a named room behind it, a scout
    // died at the first tower every time (seen live).
    const shoots = (room: string): boolean => {
      const owner = Intel.of(room)?.owner;
      return owner !== undefined && !Game.rooms[room]?.controller?.my && Conduct.stanceOf(owner) !== "cooperative" && !SafeRoute.dead(Intel.of(room)!);
    };
    const open = (room: string): boolean => (look ? zone(room) === zone(home) && !shoots(room) : SafeRoute.passable(home, room));
    const key = `${ExpansionProcess.range()}|${named.join(",")}|${BlockedWay.all().map((b) => b.room).join(",")}`;
    const kept = ExpansionProcess.kept.get(`${home}|${look}`);
    if (kept && kept.key === key && Game.time >= kept.at && Game.time - kept.at < Tuning.EXPAND_REACH_TICKS) return kept.reach;
    // With no room named the reach is kept just the same: it was worked
    // out afresh for every colony by every scout process every tick.
    if (named.length === 0) {
      const plain = ExpansionPlan.reach(home, ExpansionProcess.range(), ExpansionProcess.exits, open);
      ExpansionProcess.kept.set(`${home}|${look}`, { at: Game.time, key, reach: plain });
      return plain;
    }
    const far = ExpansionPlan.reach(home, Tuning.EXPAND_RANGE_NAMED, ExpansionProcess.exits, open);
    const reach = new Map([...far].filter(([, distance]) => distance <= ExpansionProcess.range()));
    for (const room of named) {
      let distance = far.get(room);
      if (distance === undefined && zone(room) === zone(home)) {
        for (const next of ExpansionProcess.exits(room)) {
          const via = far.get(next);
          if (via !== undefined && via + 1 <= Tuning.EXPAND_RANGE_NAMED && (distance === undefined || via + 1 < distance)) distance = via + 1;
        }
      }
      if (distance !== undefined) reach.set(room, distance);
    }
    ExpansionProcess.kept.set(`${home}|${look}`, { at: Game.time, key, reach });
    return reach;
  }

  // Rooms a colony's scouts should look at: the rooms the owner named,
  // always, and while a new room is wanted the others it could take.
  static scoutRooms(home: string): string[] {
    // A named room is looked at from the colony nearest to it only.
    const seen = ExpansionProcess.reachOf(home, true);
    const others = Object.values(Game.rooms).filter((room) => room.controller?.my && room.name !== home && (room.controller.level ?? 0) >= 2).map((room) => ({ name: room.name, reach: ExpansionProcess.reachOf(room.name, true) }));
    const named = ExpansionProcess.named().filter((room) => {
      const mine = seen.get(room);
      return mine !== undefined && !others.some((o) => { const d = o.reach.get(room); return d !== undefined && (d < mine || (d === mine && o.name < home)); });
    });
    if (!Memory.expansion?.looking) return named;
    const reach = ExpansionProcess.reachOf(home);
    const all = [...reach.keys()].sort();
    // With a league only the agreed rooms can be claimed, so scouts
    // look at those and not at everything four rooms out.
    return ExpansionProcess.range() === Tuning.EXPAND_RANGE_AGREED ? all.filter((room) => (Memory.agreed ?? []).includes(room)).concat(named) : all.concat(named);
  }

  run(): void {
    const memory = (Memory.expansion ??= { looking: false });
    const owned = Object.values(Game.rooms).filter((room) => room.controller?.my);
    const me = Object.values(Game.spawns)[0]?.owner.username ?? owned[0]?.controller?.owner?.username ?? "";
    const facts: ColonyFacts[] = owned.map((room) => ({
      name: room.name,
      level: room.controller!.level,
      capacity: room.energyCapacityAvailable,
      spawns: RoomView.of(room).spawns.length,
      threat: ColonyStore.of(room.name).threat,
    }));
    const ready = facts.filter((c) => ExpansionPlan.ready(c));
    // RULE: the owner keeps some of the account's rooms to place himself.
    const kept = Math.max(0, Memory.keepRooms ?? Tuning.EXPAND_ROOMS_KEPT);
    const limit = Math.max(1, (Game.gcl?.level ?? 1) - kept);
    const lines: string[] = [];
    const reaches = new Map(ready.map((c) => [c.name, ExpansionProcess.reachOf(c.name)]));
    // Settlers may also come from a colony that is itself under threat.
    const senders = facts.filter((c) => ExpansionPlan.canSend(c));
    const sendReaches = new Map(senders.map((c) => [c.name, reaches.get(c.name) ?? ExpansionProcess.reachOf(c.name)]));
    const nearest = (room: string): { parent: string; distance: number } | undefined => {
      let best: { parent: string; distance: number } | undefined;
      for (const [parent, reach] of sendReaches) {
        const distance = reach.get(room);
        if (distance !== undefined && (!best || distance < best.distance)) best = { parent, distance };
      }
      return best;
    };

    // A room that has no spawn at all (new, or lost in a fight) is
    // helped by any room of ours that has one, however small: a few
    // small workers rebuild a spawn, nobody rebuilds it from nothing.
    const rescuers = (): Map<string, Map<string, number>> =>
      ((this.rescue as Map<string, Map<string, number>> | undefined) ??= new Map(
        facts.filter((c) => c.spawns > 0 && !sendReaches.has(c.name)).map((c) => [c.name, ExpansionProcess.reachOf(c.name)]),
      ));
    this.rescue = undefined;
    const rescuer = (room: string): { parent: string; distance: number } | undefined => {
      let best: { parent: string; distance: number } | undefined;
      for (const [parent, reach] of rescuers()) {
        const distance = reach.get(room);
        if (parent !== room && distance !== undefined && (!best || distance < best.distance)) best = { parent, distance };
      }
      return best;
    };

    const strongest = (room: string): { parent: string; distance: number } | undefined => {
      let top: { parent: string; distance: number; worth: number } | undefined;
      for (const colony of facts) {
        const parent = colony.name;
        // By the rooms actually walked, as far as a named room may be:
        // the usual reach for claiming is too short for this.
        const distance = parent === room || colony.spawns === 0 || colony.threat >= 2 ? undefined : ExpansionProcess.walk(parent, room);
        if (distance === undefined || distance > Tuning.EXPAND_RANGE_NAMED) continue;
        const work = Bodies.build("worker", colony.capacity).filter((p) => p === "work").length;
        const worth = work * Math.max(0, CREEP_LIFE_TIME - distance * 60);
        if (worth > 0 && (!top || worth > top.worth)) top = { parent, distance, worth };
      }
      return top;
    };
    // 1. Settlers for young colonies, from the nearest colony able to send them.
    const settling = new Map<string, string>(); // parent wish key -> parent
    // A young colony under attack gets nobody sent: it has no tower and
    // often no spawn, so whoever walks in is killed for nothing. It is
    // held until it has been quiet for a while.
    const hold = (memory.hold ??= {});
    for (const colony of facts) {
      if (ExpansionPlan.young(colony) && colony.threat >= 2) {
        if (!(hold[colony.name] > Game.time)) this.decide(`${colony.name} is under attack and cannot defend itself: no settlers are sent until it has been quiet for ${Tuning.SETTLE_QUIET_TICKS} ticks`);
        hold[colony.name] = Game.time + Tuning.SETTLE_QUIET_TICKS;
        (memory.holdSince ??= {})[colony.name] ??= Game.time;
      }
    }
    for (const name of Object.keys(hold)) if (hold[name] <= Game.time || !facts.some((c) => c.name === name)) delete hold[name];
    for (const name of Object.keys(memory.holdSince ?? {})) if (hold[name] === undefined) delete memory.holdSince![name];
    const held = (name: string): boolean => hold[name] > Game.time;
    // One young colony is built up at a time, the one claimed first:
    // settlers for two would drain the parent. A room claimed after it
    // (the owner's named rooms are claimed as soon as they can be, to
    // secure them) waits its turn, but not until its controller runs down.
    const claimedAt = (memory.claimed ??= {});
    for (const name of Object.keys(claimedAt)) if (!facts.some((c) => c.name === name && ExpansionPlan.young(c))) delete claimedAt[name];
    const inTurn = facts
      // Only a room without a spawn takes a turn: one that has its
      // spawn makes most of its own creeps and holds nobody up.
      .filter((c) => ExpansionPlan.young(c) && !held(c.name) && c.spawns === 0)
      .sort((a, b) => (claimedAt[a.name] ?? 0) - (claimedAt[b.name] ?? 0) || a.name.localeCompare(b.name))[0]?.name;
    for (const young of facts.filter((c) => ExpansionPlan.young(c))) {
      if (!held(young.name) && inTurn !== undefined && young.name !== inTurn && young.spawns === 0 && Game.time - (claimedAt[young.name] ?? 0) < Tuning.SETTLE_WAIT_MAX) {
        lines.push(`${young.name} is claimed and waits for its settlers until ${inTurn} stands on its own, at the latest until tick ${(claimedAt[young.name] ?? 0) + Tuning.SETTLE_WAIT_MAX}.`);
        continue;
      }
      if (held(young.name)) {
        lines.push(`${young.name} is under attack and cannot defend itself. No settlers or miners are sent until tick ${hold[young.name]} at the earliest (${Tuning.SETTLE_QUIET_TICKS} quiet ticks).`);
        // Without a spawn there is nothing there to save: its creeps
        // fall back to the nearest colony and work for it instead.
        // Only to a colony that is quiet itself: falling back into a
        // siege saves nobody.
        const back = nearest(young.name)?.parent;
        const refuge = young.spawns === 0 ? (back && ready.some((c) => c.name === back) ? back : ready[0]?.name) : undefined;
        if (refuge) {
          let moved = 0;
          for (const creep of Object.values(Game.creeps)) {
            if (creep.memory.colony !== young.name || creep.spawning) continue;
            creep.memory.colony = refuge;
            delete creep.memory.req;
            delete creep.memory.src;
            delete creep.memory.from;
            creep.memory.task = { t: "travel", id: "", room: refuge, by: this.label, why: `falling back from ${young.name}, which is under attack` };
            moved++;
          }
          if (moved > 0) this.decide(`${moved} creeps fall back from ${young.name} to ${refuge} and work there until the room is quiet`);
        }
        continue;
      }
      const from = nearest(young.name) ?? (young.spawns === 0 ? rescuer(young.name) : undefined);
      if (!from) {
        // A first room with its own spawn grows by itself.
        if (young.spawns > 0) continue;
        lines.push(`${young.name} needs settlers, but no colony within ${ExpansionProcess.range()} rooms can send them.`);
        continue;
      }
      // A settler fills up at the parent's storage before it leaves:
      // energy carried in gets the new controller to level 2, and with
      // it a safe mode, much sooner than digging there would.
      // Settlers for a room without a spawn come from the colony that
      // gets the most work there, not simply the nearest: WORK parts of
      // its workers times the life they have left after the walk. (Seen
      // live: a parent two rooms away with 550 capacity sent workers of
      // one WORK while a spawn of 1,300 six rooms away stood idle.)
      // Miners still come from the nearest.
      const best = young.spawns === 0 ? (strongest(young.name) ?? from) : from;
      const store = Game.rooms[best.parent]?.storage;
      for (const creep of Object.values(Game.creeps)) {
        if (creep.memory.colony !== young.name || creep.memory.loaded || creep.spawning || creep.pos.roomName !== best.parent) continue;
        creep.memory.loaded = true;
        if (!store || store.store[RESOURCE_ENERGY] < Tuning.SETTLER_LOAD_ABOVE || creep.store.getFreeCapacity(RESOURCE_ENERGY) === 0 || !creep.body.some((p) => p.type === "carry")) continue;
        creep.memory.task = { t: "withdraw", id: store.id, by: this.label, why: `filling up at storage before leaving for ${young.name}` };
      }
      // A young colony without a spawn is fed from the parent's storage:
      // a settler that has stood empty and without work for a few ticks
      // (its one source is taken) walks back, fills up and returns.
      if (young.spawns === 0 && best.distance <= 2 && store && store.store[RESOURCE_ENERGY] >= Tuning.SETTLER_LOAD_ABOVE) {
        const idle = ((this.state.idle as Record<string, number> | undefined) ??= {});
        this.state.idle = idle;
        for (const creep of Object.values(Game.creeps)) {
          if (creep.memory.colony !== young.name || creep.memory.role !== "pioneer" || creep.spawning) continue;
          if (creep.memory.task || creep.store[RESOURCE_ENERGY] > 0 || creep.pos.roomName !== young.name) {
            delete idle[creep.name];
            continue;
          }
          idle[creep.name] = (idle[creep.name] ?? 0) + 1;
          if (idle[creep.name] < Tuning.SETTLER_IDLE_TICKS) continue;
          delete idle[creep.name];
          creep.memory.task = { t: "withdraw", id: store.id, by: this.label, why: `nothing to carry in ${young.name}: fetching energy from ${best.parent}'s storage` };
        }
        for (const name of Object.keys(idle)) if (!Game.creeps[name]) delete idle[name];
      }
      const key = `settle:${young.name}`;
      settling.set(`${best.parent}|${key}`, best.parent);
      // A besieged parent with an empty storage keeps its energy: a
      // young colony that has its own spawn can wait for settlers.
      const strapped = (ColonyStore.of(best.parent).siege ?? 0) > Game.time && young.spawns > 0 && (store?.store[RESOURCE_ENERGY] ?? 0) < Tuning.SIEGE_STORAGE_FLOOR;
      if (strapped) {
        lines.push(`${best.parent} is under siege with little in storage, so it sends ${young.name} no settlers or miners for now.`);
        continue;
      }
      const far = Math.max(1, Game.map.getRoomLinearDistance(best.parent, young.name)) * 50;
      const settlerLead = Lifecycle.lead(Bodies.build("worker", Game.rooms[best.parent]?.energyCapacityAvailable ?? 300), far);
      // Without a spawn the room lives on what the settlers build: as
      // many as carry SETTLER_WORK_PARTS between them.
      const settlerWork = Math.max(1, Bodies.build("worker", Game.rooms[best.parent]?.energyCapacityAvailable ?? 300).filter((p) => p === "work").length);
      const settlers = young.spawns === 0 ? Math.max(Tuning.SETTLERS, Math.min(Tuning.SETTLERS_MAX, Math.ceil(Tuning.SETTLER_WORK_PARTS / settlerWork))) : Tuning.SETTLERS;
      // While fewer than the base number are alive there, they come
      // before the parent's own pioneers and builders: a room whose
      // crew dies out before its spawn stands loses everything built.
      const alive = Object.values(Game.creeps).filter((c) => c.memory.colony === young.name && c.memory.role === "pioneer" && (c.ticksToLive ?? 1500) > settlerLead).length;
      const urgent = young.spawns === 0 && alive < Tuning.SETTLERS;
      ColonyStore.request(best.parent, {
        key,
        role: "pioneer",
        kind: "worker",
        want: settlers,
        for: young.name,
        // Replaced ahead of the walk to the new room, not of a short one.
        lead: settlerLead,
        // A parent with an enemy force at its door settles its refuge
        // before it makes more defenders or builders: the new room
        // matters more than a wall that force may take down anyway.
        priority: (ColonyStore.of(best.parent).siege ?? 0) > Game.time ? Tuning.SPAWN_PRIORITY_DEFENDER + 1 : urgent ? Tuning.SPAWN_PRIORITY_PIONEER + 1 : young.spawns === 0 ? Tuning.SPAWN_PRIORITY_BUILDER + 1 : Tuning.SPAWN_PRIORITY_SETTLER,
        by: this.label,
        reason: `${young.name} is a new colony ${young.spawns === 0 ? `without a spawn; ${settlers} settlers of ${settlerWork} WORK each build it${urgent ? `, and only ${alive} are there` : ""}` : "that cannot make its own miners yet; settlers build it up"}`,
      });
      // A miner for each source as well. Settlers alone take turns on
      // the digging spots and leave most of a source in the ground; a
      // miner stays on the spot and they carry what it digs.
      const there = Game.rooms[young.name];
      const sent: Record<string, number> = {};
      const ownWork = Bodies.build("miner", young.capacity).filter((p) => p === "work").length;
      for (const source of there ? RoomView.of(there).sources : []) {
        // One of the two orders a source's miners, never both: the young
        // colony itself where its own small miners on the free tiles
        // dig all the source refills, the parent everywhere else. Both
        // ordering put six miners on two sources (seen live), and the
        // ones crowded out wandered over the border.
        if (young.spawns > 0 && RoomView.of(there).spotsAt(source) * ownWork >= MiningPlan.BREAK_EVEN_WORK) continue;
        sent[source.id] = Game.time;
        const minerKey = `miner:${source.id}`;
        settling.set(`${from.parent}|${minerKey}`, from.parent);
        ColonyStore.request(from.parent, {
          key: minerKey,
          role: "miner",
          kind: "remoteMiner",
          want: 1,
          for: young.name,
          lead: settlerLead,
          memory: { src: source.id },
          priority: (ColonyStore.of(from.parent).siege ?? 0) > Game.time ? Tuning.SPAWN_PRIORITY_DEFENDER + 1 : Tuning.SPAWN_PRIORITY_BUILDER + 1,
          by: this.label,
          reason: `${young.name} cannot make a full miner yet; one on each source lets the settlers carry instead of taking turns digging`,
        });
      }
      ColonyStore.of(young.name).minersSent = sent;
      lines.push(`${best.parent === from.parent ? `${from.parent} keeps ${settlers} settlers and a miner per source` : `${best.parent} keeps ${settlers} settlers and ${from.parent} a miner per source`} in ${young.name} until it has a spawn and ${Tuning.STAGE2_CAPACITY} spawn capacity.`);
    }

    // 2. A room to claim, while the account may own another.
    let target = memory.target;
    if (target && Game.rooms[target.room]?.controller?.my) {
      (memory.claimed ??= {})[target.room] = Game.time;
      this.decide(`Claimed ${target.room}. It now runs as a colony of its own, with settlers from ${target.parent}`);
      target = undefined;
    }
    if (target && Game.time - target.since > Tuning.EXPAND_CLAIM_TIMEOUT) {
      (memory.avoid ??= {})[target.room] = Game.time + Tuning.EXPAND_CLAIM_TIMEOUT;
      this.decide(`Gave up claiming ${target.room}: not ours after ${Tuning.EXPAND_CLAIM_TIMEOUT} ticks. Left alone for as long again`);
      target = undefined;
    }
    // The way there is shut: a creep of ours was held up by another
    // player's creep in a room that has to be crossed. No second
    // claimer is sent after the first.
    const shutWays = BlockedWay.all();
    for (const way of shutWays) {
      lines.push(`The way through ${way.room} is shut: ${way.by}'s creep held up one of ours there ${Game.time - way.t} ticks ago. Rooms that can only be reached through it wait until one of ours gets through, at the latest until tick ${way.t + Tuning.WAY_BLOCKED_TICKS}.`);
    }
    if (target && shutWays.length > 0 && !ExpansionProcess.reachOf(target.parent).has(target.room)) {
      this.decide(`Held the claim of ${target.room}: the way through ${shutWays.map((w) => w.room).join(" and ")} is shut by another player's creep. No further claimer is sent until it is open`);
      target = undefined;
    }
    // CPU is the other limit: no new room is sought while the measured
    // CPU leaves no room for one more colony like the ones we have. A
    // claim already under way is finished.
    const cpuRoom = CpuAccount.roomFor(owned.length);
    const cpuFull = cpuRoom === 0 && !target && owned.length < limit;
    const room = owned.length < limit && !cpuFull;
    // One new colony at a time: settlers for two would drain the parent.
    // A colony held for an attack does not keep the next room waiting.
    // (Seen live: an Invader in the first young colony set the second
    // claim free, and the parent then fed two at once. So only a hold
    // that has lasted, which is a siege and not a passing Invader.)
    const besieged = (name: string): boolean => held(name) && Game.time - (memory.holdSince?.[name] ?? Game.time) >= Tuning.EXPAND_HOLD_FREES_AFTER;
    const raising = facts.filter((c) => ExpansionPlan.young(c) && !besieged(c.name)).map((c) => c.name);
    // A room the owner named is claimed while another is still being
    // built up: the claim costs one creep and secures the room.
    const namedOpen = (Memory.designated ?? []).some((name) => !Game.rooms[name]?.controller?.my);
    if (room && raising.length > 0 && !target && !namedOpen) {
      lines.push(`The account may own ${limit} rooms and owns ${owned.length}. The next is chosen once ${raising.join(" and ")} ${raising.length === 1 ? "stands" : "stand"} on ${raising.length === 1 ? "its" : "their"} own.`);
    }
    if (cpuFull) {
      lines.push(`The account may own ${limit} rooms and owns ${owned.length}, but the CPU measured leaves no room for another colony (${CpuAccount.perTick().toFixed(1)} of ${Game.cpu.limit} a tick used, a share kept free), so no new room is sought.`);
    } else if (!room) {
      target = undefined;
      lines.push(`The account owns ${owned.length} rooms and the bot may claim up to ${limit} (Global Control Level ${Game.gcl?.level ?? 1}${kept > 0 ? `, ${kept} kept for the owner to place: keepRooms(0) releases it` : ""}), so no new room is sought.`);
    } else if (ready.length === 0) {
      target = undefined;
      lines.push(`The account may own ${limit} rooms and owns ${owned.length}, but no colony has controller level ${Tuning.EXPAND_PARENT_LEVEL} and ${Tuning.EXPAND_PARENT_CAPACITY} spawn capacity yet to found another.`);
    }
    const blocked = memory.blocked !== undefined && memory.blocked > Game.time;
    if (blocked) {
      target = undefined;
      lines.push(`The game refused a claim; no room is sought before tick ${memory.blocked}.`);
    }
    memory.looking = room && !blocked && ready.length > 0 && (raising.length === 0 || target !== undefined || namedOpen);
    if (!memory.looking) delete memory.since;

    if (memory.looking) {
      const worked = (name: string): number =>
        owned.reduce((sum, o) => sum + (ColonyStore.of(o.name).outposts?.sources ?? []).filter((s) => s.room === name).length, 0);
      const choices: ClaimChoice[] = [];
      const candidates = new Set<string>();
      const enemyRooms = Conduct.enemyRooms();
      const leaguers = Conduct.leaguers();
      const league = leaguers.length > 0;
      const ours = new Set(owned.map((o) => o.name));
      const minerals = owned.map((o) => Intel.of(o.name)?.min ?? Game.rooms[o.name]?.find(FIND_MINERALS)[0]?.mineralType).filter((m): m is MineralConstant => m !== undefined);
      const linked = (name: string): boolean | undefined => {
        const test = (Game.map as { hasTerminalConnection?: (a: string, b: string) => boolean }).hasTerminalConnection;
        return test ? owned.some((o) => test.call(Game.map, name, o.name)) : undefined;
      };
      for (const reach of reaches.values()) for (const name of reach.keys()) if (!ours.has(name)) candidates.add(name);
      // RULE (the owner's): rooms he has named come first, and a slot
      // is kept for each of them that is not ours yet, even one that
      // cannot be claimed now. The bot picks for itself only with
      // what is left.
      const designated = (Memory.designated ?? []).filter((name) => !ours.has(name));
      const ownPick = limit - owned.length > designated.length;
      if (designated.length > 0) {
        const out = designated.filter((name) => !candidates.has(name));
        lines.push(`Rooms you named to claim: ${designated.join(", ")}. ${ownPick ? "A slot is kept for each" : "The remaining slots are kept for them, so the bot picks no room of its own"}.${out.length > 0 ? ` No way of at most ${Tuning.EXPAND_RANGE_NAMED} rooms leads to ${out.join(", ")} yet that does not cross another player's room: ${out.length > 1 ? "they come" : "it comes"} into reach when the rooms on the way are free or ours.` : ""}`);
      }
      const colonyExits = new Map(owned.map((o) => [o.name, ExpansionProcess.exits(o.name)]));
      for (const name of [...candidates].sort()) {
        const from = nearest(name)!;
        const intel = Intel.of(name);
        const named = designated.includes(name);
        if (!named && !ownPick) {
          lines.push(`  ${name}: not a candidate, the remaining slots are kept for the rooms you named.`);
          continue;
        }
        const around = ExpansionProcess.exits(name);
        const beside = owned.find((o) => around.includes(o.name))?.name;
        // Rooms next door that a colony of ours has next door too.
        const shared = around.filter((n) => !ours.has(n) && [...colonyExits.values()].some((list) => list.includes(n)));
        // What the claim takes from each colony it touches: that
        // colony's remote sources elsewhere decide how much it hurts.
        const sourcesIn = (n: string): number => {
          const note = Intel.of(n);
          return !note || note.owner || note.lairs > 0 ? 0 : note.sources.length;
        };
        let taken = 0;
        for (const list of colonyExits.values()) {
          if (!list.includes(name)) continue;
          const left = list.filter((n) => n !== name && !ours.has(n)).reduce((sum, n) => sum + sourcesIn(n), 0);
          taken += ExpansionPlan.taken(intel?.sources.length ?? 0, left);
        }
        const ownRemotes = ExpansionPlan.freeRemotes(around.filter((n) => !ours.has(n) && !shared.includes(n)).map((n) => Intel.of(n)), me);
        const foreign = ExpansionProcess.exits(name)
          .map((n) => Intel.of(n)?.owner)
          .find((o) => o !== undefined && o !== me);
        // A named room another player still owns: the timers on its
        // controller, kept at every look, and whether a claimer sent
        // now would arrive as it goes neutral.
        let vacant = false;
        if (named && intel?.owner && intel.owner !== me && intel.lvl !== undefined && intel.down !== undefined) {
          const neutral = ExpansionPlan.neutralAt(intel.lvl, intel.down);
          const leaves = ExpansionPlan.claimerLeaves(neutral, from.distance);
          const watch = ((this.state.watch as Record<string, { lvl: number; neutral: number }> | undefined) ??= {});
          const before = watch[name];
          if (before && (intel.lvl > before.lvl || neutral > before.neutral + Tuning.CLAIM_WAIT_AT_CONTROLLER)) {
            this.decide(`${intel.owner} upgraded ${name}: level ${intel.lvl}, neutral about tick ${neutral} now (was ${before.neutral})`);
          }
          watch[name] = { lvl: intel.lvl, neutral };
          const fresh = Game.time - intel.at <= Tuning.CLAIM_VACANT_NOTE_AGE;
          vacant = Game.time >= leaves && fresh && Game.time < neutral + CREEP_CLAIM_LIFE_TIME;
          lines.push(
            `  ${name} timers (seen ${Game.time - intel.at} ticks ago): ${intel.owner}, level ${intel.lvl}, ${intel.sp ?? 0} spawns, ${intel.tw ?? 0} towers. ` +
              `${intel.safe !== undefined && intel.safe > Game.time ? `Safe mode until tick ${intel.safe}. ` : "No safe mode. "}` +
              `Next downgrade at tick ${intel.down}; with no upgrading it has no owner from about tick ${neutral} (in ${Math.max(0, neutral - Game.time)} ticks). ` +
              `The claimer is ordered at tick ${leaves}, to stand at the controller ${Tuning.CLAIM_WAIT_AT_CONTROLLER} ticks before. Nothing there is attacked.` +
              `${Game.time >= leaves && !fresh ? " Waiting for a fresh look before it is sent." : ""}`,
          );
        }
        const context = { me, now: Game.time, distance: from.distance, worked: worked(name), rooms: owned.length, designated: named, vacant, beside, shared: shared.length, taken, strongPair: false as boolean, foreignNeighbour: foreign, avoidUntil: memory.avoid?.[name], enemy: ExpansionPlan.nearestEnemy(name, enemyRooms), agreed: league ? (Memory.agreed ?? []).includes(name) : undefined, league: leaguers, minerals, useful: Season.usefulMinerals(), remotes: ExpansionPlan.freeRemotes(ExpansionProcess.exits(name).filter((n) => !ours.has(n)).map((n) => Intel.of(n)), me), connected: linked(name), keepers: ExpansionProcess.exits(name).filter((n) => ExpansionPlan.kind(n) === "keeper").length, highway: ExpansionPlan.toHighway(name) };
        if (beside && intel) context.strongPair = ExpansionPlan.strongPair(intel, context, Game.rooms[beside]?.find(FIND_SOURCES).length ?? 0, ownRemotes);
        const refusal = (Memory.nogo ?? []).includes(name) ? "it is on the league's no-go list" : ExpansionPlan.refusal(intel, context);
        if (refusal || !intel) {
          lines.push(`  ${name}: not a candidate, ${refusal}.`);
          // Only the agreement stands in the way: keep it as a wish for
          // the owner to ask the league about.
          if (intel && context.agreed === false && !(Memory.nogo ?? []).includes(name) && !ExpansionPlan.refusal(intel, { ...context, agreed: undefined })) {
            const score = ExpansionPlan.score(intel, context);
            (Memory.wanted ??= {})[name] = { at: Game.time, why: `to claim: ${intel.sources.length} source${intel.sources.length === 1 ? "" : "s"}, ${from.distance} room${from.distance === 1 ? "" : "s"} from ${from.parent}, score ${score}, nobody owns, reserves or works it` };
          }
          // An agreed room that only a league partner's workers keep
          // us out of: the owner said they would ask for it when we
          // need it, so say when that is.
          if (intel && context.agreed === true && refusal?.startsWith("our league partner") && !ExpansionPlan.refusal({ ...intel, seen: undefined }, context)) {
            (Memory.wanted ??= {})[name] = { at: Game.time, why: `agreed room we would claim now, but ${refusal}: ${intel.sources.length} source${intel.sources.length === 1 ? "" : "s"}, ${from.distance} room${from.distance === 1 ? "" : "s"} from ${from.parent}` };
          }
          continue;
        }
        const score = ExpansionPlan.score(intel, context);
        choices.push({ room: name, parent: from.parent, score, distance: from.distance });
        lines.push(`  ${name}: ${intel.sources.length} sources, ${from.distance} rooms from ${from.parent}${context.worked > 0 ? `, ${context.worked} of its sources harvested by us now` : ""}${intel.min ? `, mineral ${intel.min}${ExpansionPlan.newMineral(intel, context) ? " (new to us)" : ""}` : ""}, ${context.remotes} free sources next door${context.connected === false ? ", out of our terminals' reach" : ""}${context.keepers > 0 ? ", a Source Keeper room next door" : ""}${context.highway <= Tuning.EXPAND_HIGHWAY_REACH ? `, ${context.highway} ${context.highway === 1 ? "room" : "rooms"} from a highway` : ""}. Score ${score}.`);
      }
      // A target once chosen is kept while it stays claimable, so the
      // claimer is not sent back and forth.
      if (target && !choices.some((c) => c.room === target!.room)) {
        this.decide(`Dropped the plan to claim ${target.room}: it no longer qualifies`);
        target = undefined;
      }
      // Every room in reach has to be seen before one is picked, so the
      // first room looked at is not taken for the best.
      // ...but not for ever: a room no scout can get to must not hold
      // up the choice.
      memory.since ??= Game.time;
      // A note too old to trust counts as not seen: such a room would
      // only be refused, and the choice made without it.
      const fresh = (name: string): boolean => {
        const note = Intel.of(name);
        return note !== undefined && Game.time - note.at <= Tuning.EXPAND_INTEL_MAX_AGE;
      };
      const unseen = [...candidates].filter((name) => !fresh(name) && !(Memory.nogo ?? []).includes(name)).sort();
      const waited = Game.time - memory.since;
      // With a league the rooms we may take are few: each of them is
      // seen before one is chosen, for much longer.
      const unseenAgreed = league ? unseen.filter((name) => (Memory.agreed ?? []).includes(name)) : [];
      const wait = (unseen.length > 0 && waited < Tuning.EXPAND_SCOUT_WAIT) || (unseenAgreed.length > 0 && waited < Tuning.EXPAND_SCOUT_WAIT_AGREED);
      if (!target && wait) {
        const named = waited < Tuning.EXPAND_SCOUT_WAIT ? unseen : unseenAgreed;
        lines.push(`Waiting for scouts to look at ${named.join(", ")} before choosing (${waited} of at most ${waited < Tuning.EXPAND_SCOUT_WAIT ? Tuning.EXPAND_SCOUT_WAIT : Tuning.EXPAND_SCOUT_WAIT_AGREED} ticks).`);
      }
      if (!target && !wait) {
        // A room the owner named is taken whatever its score.
        const best = ExpansionPlan.best(choices.filter((c) => designated.includes(c.room))) ?? (raising.length === 0 ? ExpansionPlan.best(choices.filter((c) => c.score > 0)) : undefined);
        if (best) {
          target = { room: best.room, parent: best.parent, since: Game.time, score: best.score };
          this.decide(`Chose ${best.room} as the next colony (score ${best.score}, ${best.distance} rooms from ${best.parent})`);
        }
      }
    }
    if (target) memory.target = target;
    else delete memory.target;

    // Settlers ahead of the claim. Ordered only after the claim, they
    // left the new room empty for their spawn time and the whole walk
    // (the owner saw a claimer go alone). They are ordered once the
    // claimer has half the way behind it: the way is then known to be
    // open, and they arrive soon after the room is ours. If the claim
    // falls through, the nearest colony takes them in (creeps/Adoption.ts).
    // Not while another room without a spawn is being built up: the
    // new one would wait its turn anyway.
    if (target && !Game.rooms[target.room]?.controller?.my && !facts.some((c) => ExpansionPlan.young(c) && c.spawns === 0)) {
      const whole = Math.max(1, Game.map.getRoomLinearDistance(target.parent, target.room));
      const claimer = Object.values(Game.creeps).find((c) => c.memory.role === "claimer" && c.memory.out === target!.room && !c.spawning);
      const left = claimer ? Game.map.getRoomLinearDistance(claimer.pos.roomName, target.room) : undefined;
      // A room one or two away: as soon as the claimer is made. The
      // walk is short and little can go wrong on it.
      const ahead = left !== undefined && (whole <= 2 || left <= whole * (1 - Tuning.SETTLERS_AHEAD_SHARE));
      const key = `settle:${target.room}`;
      if (ahead || ColonyStore.of(target.parent).spawn[key] !== undefined) {
        settling.set(`${target.parent}|${key}`, target.parent);
        ColonyStore.request(target.parent, {
          key,
          role: "pioneer",
          kind: "worker",
          want: Tuning.SETTLERS,
          for: target.room,
          priority: Tuning.SPAWN_PRIORITY_SETTLER,
          by: this.label,
          reason: `the claimer for ${target.room} is on its way; settlers follow so the room is not left empty after the claim`,
        });
        lines.push(`Settlers for ${target.room} are sent ahead of the claim from ${target.parent}, so they arrive soon after it.`);
      }
      const ctrl = Intel.of(target.room)?.ctrl;
      const store = Game.rooms[target.parent]?.storage;
      for (const creep of Object.values(Game.creeps)) {
        if (creep.memory.colony !== target.room || creep.memory.role !== "pioneer" || creep.spawning || creep.memory.task) continue;
        if (!creep.memory.loaded && creep.pos.roomName === target.parent) {
          creep.memory.loaded = true;
          if (store && store.store[RESOURCE_ENERGY] >= Tuning.SETTLER_LOAD_ABOVE && creep.store.getFreeCapacity(RESOURCE_ENERGY) > 0) {
            creep.memory.task = { t: "withdraw", id: store.id, by: this.label, why: `filling up at storage before leaving for ${target.room}` };
            continue;
          }
        }
        if (creep.pos.roomName !== target.room) creep.memory.task = { t: "travel", id: "", room: target.room, x: ctrl?.x, y: ctrl?.y, by: this.label, why: `going ahead to ${target.room}, which is being claimed` };
      }
    }

    // The claimer's wish, and nobody else's.
    for (const colony of owned) {
      const spawn = ColonyStore.of(colony.name).spawn;
      for (const key of Object.keys(spawn)) {
        const stale =
          (key.startsWith("claim:") && !(target && colony.name === target.parent && key === `claim:${target.room}`)) ||
          (key.startsWith("settle:") && !settling.has(`${colony.name}|${key}`)) ||
          // A miner ordered for a young colony that is no longer one
          // (it stands on its own, or the room was given up).
          (key.startsWith("miner:") && spawn[key].by === this.label && !settling.has(`${colony.name}|${key}`));
        if (stale) ColonyStore.withdraw(colony.name, key);
      }
    }
    if (target) {
      const ctrl = Intel.of(target.room)?.ctrl;
      ColonyStore.request(target.parent, {
        key: `claim:${target.room}`,
        role: "claimer",
        kind: "claimer",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_CLAIMER,
        memory: { out: target.room },
        by: this.label,
        reason: `claiming ${target.room} as a new colony (score ${target.score})`,
      });
      lines.unshift(`Claiming ${target.room} from ${target.parent}, chosen ${Game.time - target.since} ticks ago${ctrl ? `; its controller is at ${ctrl.x},${ctrl.y}` : ""}.`);
    }

    // Claimers walk to their room's controller and claim it.
    for (const creep of Object.values(Game.creeps)) {
      if (creep.memory.role !== "claimer" || creep.spawning || creep.memory.task) continue;
      const goal = creep.memory.out;
      if (!goal || goal !== target?.room) continue; // nothing to claim any more: it waits out its short life
      const controller = creep.pos.roomName === goal ? creep.room.controller : undefined;
      if (!controller) {
        const ctrl = Intel.of(goal)?.ctrl;
        creep.memory.task = { t: "travel", id: "", room: goal, x: ctrl?.x, y: ctrl?.y, by: this.label, why: `going to claim ${goal}` };
      } else if (!controller.my) {
        const code = creep.claimController(controller);
        if (code === ERR_NOT_IN_RANGE) Mover.go(creep, controller, 1);
        else if (code === ERR_GCL_NOT_ENOUGH || code === ERR_FULL) {
          // ERR_FULL: a novice area allows three rooms whatever the
          // level (engine: creeps.js claimController, GCL_NOVICE).
          // The game will not let the account own another room here (a
          // limit of the zone, or the level changed). Trying again with
          // new claimers would only burn energy.
          memory.blocked = Game.time + Tuning.EXPAND_BLOCKED_TICKS;
          delete memory.target;
          this.decide(`The game refused the claim on ${goal}: the account may not own another room now. Not tried again for ${Tuning.EXPAND_BLOCKED_TICKS} ticks`);
        }
      }
    }

    this.state.lines = lines;
    this.state.owned = owned.length;
    this.state.limit = limit;
  }

  override status(): string {
    const target = Memory.expansion?.target;
    return target ? `claiming ${target.room}` : `${this.state.owned ?? 0} of ${this.state.limit ?? 1} rooms`;
  }

  explain(): string[] {
    const lines = (this.state.lines as string[] | undefined) ?? [];
    return [
      "Founds new colonies: picks the best room scouts have seen within reach of a strong colony, claims it, and has the parent keep settlers there until it stands on its own.",
      ...lines,
    ];
  }
}
