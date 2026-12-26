import { Boosts } from "../combat/Boosts";
import { Conduct } from "../conduct/Conduct";
import { EventReader } from "../conduct/EventReader";
import { Rules } from "../conduct/Rules";
import { Tuning } from "../config/Tuning";
import { RoomView } from "./RoomView";

// What the bot remembers about rooms it does not own: their sources, who
// holds them, who else works there, and whether armed enemies were seen.
// Outposts are chosen from these notes, so a room nobody has looked at is
// never used.
export class Intel {
  static all(): { [room: string]: RoomIntelMemory } {
    if (!Memory.intel) Memory.intel = {};
    return Memory.intel;
  }

  static of(room: string): RoomIntelMemory | undefined {
    return Intel.all()[room];
  }

  // Note down what can be seen in a room right now. Safe to call more than
  // once a tick: the second call changes nothing.
  static observe(room: Room): RoomIntelMemory {
    const notes = Intel.all();
    const old = notes[room.name];
    if (old && old.at === Game.time) return old;

    const view = RoomView.of(room);
    const players = new Set<string>();
    // Players with creeps here that can dig, build or claim. A scout or
    // a creep passing through is not using the room.
    const users = new Set<string>();
    let danger = false;
    let byPlayer = false;
    const npc: { n: number; attack: number; ranged: number; heal: number; hits: number; until?: number; u?: number[][] } = { n: 0, attack: 0, ranged: 0, heal: 0, hits: 0 };
    const arm = { at: Game.time, n: 0, d: 0, a: 0, r: 0, w: 0, h: 0, hp: 0 };
    for (const creep of view.hostiles) {
      const owner = creep.owner.username;
      if (Rules.isProtectedNpc(owner)) continue;
      // A Source Keeper belongs to its lair and never leaves its source:
      // the lairs are on record, and the keeper process deals with it.
      // It is not the kind of danger that calls a crew home.
      if (owner === Rules.KEEPER) continue;
      const armed = Rules.offensiveParts(creep.body.map((p) => p.type)) > 0;
      if (Rules.isNpcEnemy(owner)) {
        if (armed) danger = true;
        // What a guard would face: armed ones and their healers.
        const live = (type: BodyPartConstant): number => Boosts.parts(creep.body, type);
        if (armed || live(HEAL) > 0) {
          npc.n++;
          npc.attack += live(ATTACK);
          npc.ranged += live(RANGED_ATTACK);
          npc.heal += live(HEAL);
          npc.hits += creep.hits;
          // Boosted TOUGH in front makes it harder to kill than its hit
          // points say: the hits those parts hold, and the share of
          // damage they let through, in tenths.
          const shield = Boosts.tough(creep.body);
          if ((npc.u ??= []).length < 12) npc.u.push([live(ATTACK), live(RANGED_ATTACK), live(HEAL), creep.hits, ...(shield ? [shield.hits, Math.round(shield.soak * 10)] : [])]);
          // They die of age: the last of them at this tick.
          npc.until = Math.max(npc.until ?? 0, Game.time + (creep.ticksToLive ?? CREEP_LIFE_TIME));
        }
        continue;
      }
      players.add(owner);
      if (creep.body.some((p) => p.type === WORK || p.type === CLAIM)) users.add(owner);
      // An armed creep of a player who has attacked us before is a threat
      // to workers. A Neutral player's armed creep is not: workers carry on.
      if (armed && Conduct.isHostile(owner)) {
        danger = true;
        byPlayer = true;
      }
      // What a hostile player keeps here, for the rooms next door: a
      // force waiting over the border is part of an attack on them.
      if (Conduct.isHostile(owner)) {
        const live = (type: BodyPartConstant): number => Boosts.parts(creep.body, type);
        const parts = { a: live(ATTACK), r: live(RANGED_ATTACK), w: live(WORK), h: live(HEAL) };
        if (parts.a + parts.r + parts.h > 0 || (parts.w >= 5 && live(CARRY) === 0)) {
          arm.n++;
          if (parts.a + parts.r + parts.w > 0) arm.d++;
          arm.a += parts.a;
          arm.r += parts.r;
          arm.w += parts.w;
          arm.h += parts.h;
          arm.hp += creep.hits;
        }
      }
    }
    // An attack on our creeps here is a hostile act like any other.
    // Only a player's: an Invader or a Source Keeper that hit one of
    // ours is no player, and it closes the room only while it is seen
    // here (above). Invaders are passing events, not a lasting threat.
    for (const act of EventReader.hostileActs(room, false)) {
      if (Rules.isNpcEnemy(act.player) || Rules.isProtectedNpc(act.player) || act.player === Rules.KEEPER) continue;
      Conduct.record(act.player, room.name, act.what, act.kind);
      danger = true;
      byPlayer = true;
    }

    // League members' creeps are no threat and are kept out of the
    // list above, but they use the room like anyone else: without this
    // a league member's miners left no trace, and the room looked free
    // (seen live: no note of Psyche's crew in a room it had worked for
    // days).
    const guards = new Set<string>();
        for (const creep of view.allied) {
      players.add(creep.owner.username);
      if (creep.body.some((p) => p.type === WORK || p.type === CLAIM)) users.add(creep.owner.username);
      // Their fighters too: guards posted in a room say it is in use,
      // also in the ticks when no miner of theirs is there.
      if (creep.body.some((p) => p.type === ATTACK || p.type === RANGED_ATTACK || p.type === HEAL)) guards.add(creep.owner.username);
    }

    const controller = room.controller;
    const intel: RoomIntelMemory = {
      at: Game.time,
      sources: view.sources.map((s) => {
        const note: RoomIntelMemory["sources"][number] = { id: s.id, x: s.pos.x, y: s.pos.y, spots: view.spotsAt(s), capacity: s.energyCapacity };
        // Another player's diggers beside it: the source is shared.
        const by: { [player: string]: number } = {};
        for (const creep of [...view.hostiles, ...view.allied]) {
          const owner = creep.owner.username;
          if (Rules.isNpcEnemy(owner) || Rules.isProtectedNpc(owner) || creep.pos.getRangeTo(s) > 1) continue;
          const works = creep.body.filter((p) => p.type === WORK && p.hits > 0).length;
          if (works > 0) by[owner] = (by[owner] ?? 0) + works;
        }
        const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
        if (top) {
          note.o = Object.values(by).reduce((sum, w) => sum + w, 0);
          note.p = top[0];
        }
        return note;
      }),
      lairs: view.structures.filter((s) => s.structureType === STRUCTURE_KEEPER_LAIR).length,
      core: false,
      others: [...players].sort(),
    };
    // Who has worked here, and when: a player between visits still
    // counts as using the room when it is judged for claiming.
    const seen: { [player: string]: number } = {};
    for (const [player, tick] of Object.entries(old?.seen ?? {})) if (Game.time - tick <= Tuning.EXPAND_OTHERS_MEMORY) seen[player] = tick;
    for (const player of users) seen[player] = Game.time;
    // Whoever holds the reservation uses the room too.
    const holder = controller?.reservation?.username;
    if (holder && holder !== Object.values(Game.spawns)[0]?.owner.username && !Rules.isNpcEnemy(holder)) seen[holder] = Game.time;
    if (Object.keys(seen).length > 0) intel.seen = seen;
    const post: { [player: string]: number } = {};
    for (const [player, tick] of Object.entries(old?.post ?? {})) if (Game.time - tick <= Tuning.LEAGUE_GUARD_MEMORY) post[player] = tick;
    const post0: { [player: string]: number } = {};
    for (const player of guards) {
      const before = old?.post?.[player];
      post0[player] = before !== undefined && Game.time - before <= Tuning.LEAGUE_GUARD_LOOK_GAP ? (old?.post0?.[player] ?? before) : Game.time;
      post[player] = Game.time;
    }
    for (const player of Object.keys(post)) if (post0[player] === undefined && old?.post0?.[player] !== undefined) post0[player] = old.post0[player];
    if (Object.keys(post).length > 0) intel.post = post;
    if (Object.keys(post0).length > 0) intel.post0 = post0;
    const deposits = room.find(FIND_DEPOSITS);
    if (deposits.length > 0) {
      intel.dep = deposits.map((d) => ({ id: d.id, x: d.pos.x, y: d.pos.y, type: d.depositType, cd: d.lastCooldown, until: Game.time + d.ticksToDecay }));
    }
    if (controller?.owner) intel.owner = controller.owner.username;
    if (controller?.reservation) {
      intel.reserver = controller.reservation.username;
      intel.resv = controller.reservation.ticksToEnd;
    }
    if (controller) intel.ctrl = { x: controller.pos.x, y: controller.pos.y };
    const core = view.structures.find((s) => s.structureType === STRUCTURE_INVADER_CORE) as StructureInvaderCore | undefined;
    if (core) {
      intel.core = true;
      intel.coreLvl = core.level;
      intel.coreAt = { x: core.pos.x, y: core.pos.y };
      // A stronghold says when its towers appear and when it collapses.
      if (core.ticksToDeploy) intel.coreDeploy = Game.time + core.ticksToDeploy;
      const collapse = (core.effects ?? []).find((e) => (e.effect as number) === 1002); // EFFECT_COLLAPSE_TIMER
      if (collapse) intel.coreUntil = Game.time + collapse.ticksRemaining;
    }
    // What a player has built here, as far as it says how strong the
    // room is: level, towers, spawns, energy in store, safe mode.
    if (controller?.owner) {
      intel.lvl = controller.level;
      if (controller.safeMode) intel.safe = Game.time + controller.safeMode;
      if (!controller.my && controller.ticksToDowngrade !== undefined) intel.down = Game.time + controller.ticksToDowngrade;
      const towers = view.structures.filter((s) => s.structureType === STRUCTURE_TOWER).length;
      const spawns = view.structures.filter((s) => s.structureType === STRUCTURE_SPAWN).length;
      if (towers > 0) intel.tw = towers;
      if (spawns > 0) intel.sp = spawns;
      const stored = view.structures
        .filter((s) => s.structureType === STRUCTURE_STORAGE || s.structureType === STRUCTURE_TERMINAL)
        .reduce((sum, s) => sum + ((s as AnyStoreStructure).store?.[RESOURCE_ENERGY] ?? 0), 0);
      if (stored >= 1000) intel.en = Math.floor(stored / 1000);
    }
    const mineral = room.find(FIND_MINERALS)[0];
    if (mineral) intel.min = mineral.mineralType;
    const bank = view.structures.find((s) => s.structureType === "powerBank") as StructurePowerBank | undefined;
    if (bank) {
      intel.pb = { x: bank.pos.x, y: bank.pos.y, p: bank.power, until: Game.time + bank.ticksToDecay, h: bank.hits, s: view.spotsAt(bank as unknown as Source) };
      // Another player's fighters or healers beside it: the bank is taken.
      const crew = [...view.allied, ...view.hostiles].find((c) => !Rules.isNpcEnemy(c.owner.username) && !Rules.isProtectedNpc(c.owner.username) && c.pos.getRangeTo(bank) <= 4 && c.body.some((p) => p.type === ATTACK || p.type === RANGED_ATTACK || p.type === HEAL));
      if (crew) intel.pb.by = crew.owner.username;
    }
    if (view.structures.some((s) => s.structureType === "portal")) intel.port = true;
    Intel.noteChanges(room.name, old, intel);
    if (npc.n > 0) intel.npc = npc;
    if (arm.n > 0) intel.arm = arm;
    if (danger) {
      // A player who attacks comes back; Invaders die of age.
      intel.danger = Game.time + (byPlayer ? Tuning.REMOTE_AVOID_PLAYER_TICKS : Tuning.REMOTE_AVOID_TICKS);
      if (!byPlayer) intel.dnpc = true;
    } else if (old?.danger !== undefined && old.danger > Game.time && !old.dnpc) {
      // A player's armed creeps may only have stepped out: stay away for
      // the full time. Invader creeps do not leave a room, so one seen
      // empty of them is safe again at once.
      intel.danger = old.danger;
    }
    notes[room.name] = intel;
    return intel;
  }

  // Keep a short list of what changed between two looks at a room: a
  // room changing hands, a new level, safe mode switched on. The owner
  // reads it with explain("Intel").
  private static noteChanges(room: string, old: RoomIntelMemory | undefined, now: RoomIntelMemory): void {
    const changes: string[] = [];
    if (!old) {
      if (now.owner) changes.push(`first look: ${now.owner} owns it, level ${now.lvl ?? "?"}${now.tw ? `, ${now.tw} towers` : ""}`);
      else if (now.pb) changes.push(`first look: a power bank with ${now.pb.p} power`);
    } else {
      if (old.owner !== now.owner) {
        if (old.owner && now.owner) changes.push(`${now.owner} owns it now (level ${now.lvl ?? "?"}); it was ${old.owner}'s`);
        else if (now.owner) changes.push(`${now.owner} claimed it`);
        else changes.push(`${old.owner} no longer owns it: the room is free`);
      } else if (now.owner && old.lvl !== undefined && now.lvl !== undefined && old.lvl !== now.lvl) {
        changes.push(`${now.owner} ${now.lvl > old.lvl ? "reached" : "fell to"} level ${now.lvl}`);
      }
      if (now.owner && now.safe !== undefined && (old.safe === undefined || old.safe < Game.time)) changes.push(`${now.owner} is in safe mode until tick ${now.safe}`);
      if (old.reserver !== now.reserver && now.reserver && !now.owner) changes.push(`${now.reserver} reserved it`);
      if (now.pb && !old.pb) changes.push(`a power bank with ${now.pb.p} power appeared`);
    }
    if (changes.length === 0) return;
    const log = (Memory.intelLog ??= []);
    for (const w of changes) log.push({ t: Game.time, r: room, w });
    if (log.length > Tuning.INTEL_LOG_MAX) log.splice(0, log.length - Tuning.INTEL_LOG_MAX);
  }

  // What is known about each other player: the rooms they own with
  // their levels, and the rooms they have reserved.
  static players(): { [player: string]: { owned: Array<{ room: string; lvl?: number; tw?: number; at: number }>; reserved: string[] } } {
    const found: ReturnType<typeof Intel.players> = {};
    const notes = Intel.all();
    const me = Object.values(Game.spawns ?? {})[0]?.owner.username;
    for (const room of Object.keys(notes).sort()) {
      const n = notes[room];
      if ((n.owner ?? n.reserver) === me) continue;
      if (n.owner && !Game.rooms[room]?.controller?.my) (found[n.owner] ??= { owned: [], reserved: [] }).owned.push({ room, lvl: n.lvl, tw: n.tw, at: n.at });
      else if (n.reserver && !Rules.isNpcEnemy(n.reserver)) (found[n.reserver] ??= { owned: [], reserved: [] }).reserved.push(room);
    }
    return found;
  }

  static unsafe(room: string): boolean {
    const danger = Intel.of(room)?.danger;
    return danger !== undefined && danger > Game.time;
  }
}
