import { CpuAccount } from "../../kernel/CpuAccount";
import { WallPlan } from "../../defense/WallPlan";
import { Boosts } from "../../combat/Boosts";
import { Habits } from "../../combat/Habits";
import { DefenceChoice, DefencePlan } from "../../combat/DefencePlan";
import { ColonyStore } from "../../colony/ColonyStore";
import { Conduct } from "../../conduct/Conduct";
import { EventReader } from "../../conduct/EventReader";
import { GuardPlan } from "../../defense/GuardPlan";
import { Rules } from "../../conduct/Rules";
import { DefenceBoosts } from "../../labs/DefenceBoosts";
import { Mover } from "../../movement/Mover";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { Force, SiegePlan } from "../../defense/SiegePlan";
import { Attacker, ThreatLevel, ThreatModel } from "../../defense/ThreatModel";
import { TowerPlan } from "../../defense/TowerPlan";
import { Logger } from "../../kernel/Logger";
import { Parking } from "../../layout/Parking";
import { RoomView } from "../../world/RoomView";
import { ColonyChild } from "./ColonyChild";

// Defends the room. Each tick it:
//   1. reads the room's event log for hostile acts and reports them to
//      Conduct, which is the only place a player becomes hostile;
//   2. asks Conduct which visitors may be attacked, and rates the threat
//      they pose against what the towers can do;
//   3. directs towers: shoot, else heal, else repair;
//   4. moves civilians away from attackers and, when towers cannot hold,
//      orders and directs defenders;
//   5. uses safe mode as a last resort.
//
// A stranger who has done nothing is not fired on, with one exception:
// a force large enough to do significant damage, once it is close to
// the base (watchForForce). The owner is told once when armed strangers
// arrive.
export class DefenseProcess extends ColonyChild {
  static readonly TYPE = "defense";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = view.room;
    const lap = CpuAccount.laps("defense");
    const visitors = view.hostiles;

    // The event log is only worth reading when someone else is here.
    if (visitors.length > 0 || view.allied.length > 0) this.readEvents(room);

    // A league member's CLAIM creep beside our controller: told to the
    // owner, not shot. If it attacks the controller the league ends.
    const ctrl = room.controller;
    if (ctrl?.my) {
      for (const creep of view.allied) {
        if (creep.pos.getRangeTo(ctrl) > 3 || !creep.body.some((p) => p.type === "claim")) continue;
        const record = Memory.players?.[creep.owner.username];
        if (!record || Game.time - (record.parked ?? -Infinity) <= Tuning.ALLY_PARK_REPEAT) continue;
        record.parked = Game.time;
        Logger.notify(`League member ${creep.owner.username} has a CLAIM creep beside our controller in ${room.name}. The bot does nothing unless it attacks.`);
      }
    }
    // Allies are no threat here, but a large armed group of theirs that
    // parks in a room we own is still watched.
    this.watchForStaging(room, room.controller?.my ? [...visitors, ...view.allied] : visitors);
    if (room.controller?.my) this.watchForForce(view, visitors);

    // Creeps of this colony that can fight or were made as plugs, but
    // carry a role no process directs (left by a console action, say),
    // are taken back as defenders, so none stands without orders.
    for (const creep of ColonyStore.creeps(this.roomName)) {
      const role = creep.memory.role as string;
      const armed = DefenseProcess.count(creep, "attack") + DefenseProcess.count(creep, "ranged_attack") > 0;
      if (role === "plug" || (role === "hold" && armed)) {
        if (role === "plug") creep.memory.req = "plug";
        creep.memory.role = "defender";
        delete creep.memory.task;
      }
    }
    const allowed = visitors.filter((h) => Conduct.mayTarget(h.owner.username, room.name));
    const watched = visitors.filter((h) => !allowed.includes(h));
    const attackers = allowed.map((h) => DefenseProcess.attacker(h));
    const towers = view.towers;
    const controller = room.controller!;
    // Under safe mode enemy creeps can do nothing, healing included.
    const shielded = (controller.safeMode ?? 0) > 0;
    const threat = ThreatModel.assess(
      attackers,
      towers.map((t) => ({ pos: t.pos, energy: t.store[RESOURCE_ENERGY] })),
    );
    // A force that stepped over the border, or waits there, still counts.
    const life: Record<string, number> = {};
    for (const h of allowed) if (h.ticksToLive !== undefined) life[h.id] = h.ticksToLive;
    const force = this.rememberForce(attackers, life, new Set(view.tombstones.map((t) => t.creep?.id as string)));
    const waiting = SiegePlan.waitingLevel(force, towers.filter((t) => t.store[RESOURCE_ENERGY] >= 10).length);
    const level = Math.max(threat.level, waiting) as ThreatLevel;
    this.colony.threat = shielded ? Math.min(level, 1) : level;
    // The force is already remembered for SIEGE_MEMORY_TICKS; the mark
    // only has to bridge the ticks until this runs again.
    if (force.dangerous > 0) this.colony.siege = Game.time + 10;
    else if (this.colony.siege !== undefined && this.colony.siege <= Game.time) delete this.colony.siege;
    // A fighting force of a hostile player in our room is war, whether
    // or not it has hit anything yet.
    for (const h of allowed) {
      if (ThreatModel.isDangerous(DefenseProcess.attacker(h))) Conduct.noteWar(h.owner.username);
    }
    const enemies = Conduct.atWar();
    if (enemies.length > 0) this.colony.war = Game.time;
    else delete this.colony.war;
    this.state.war = enemies;
    this.state.force = SiegePlan.weight(force) > 0 ? `${force.n} creeps with ${force.attack} ATTACK, ${force.ranged} RANGED_ATTACK, ${force.work} WORK and ${force.heal} HEAL parts` : "";

    lap("reading the room");
    this.alertOwner(room, watched);
    const support = this.runDefenders(view, allowed, level, Math.max(threat.dangerous, force.dangerous), enemies.length > 0, force);
    // Fresh defenders pass the labs for whatever boosts the room holds.
    // After their orders, so the walk to the lab replaces their move
    // and they still strike on the way.
    this.state.boosting = Math.max(threat.dangerous, force.dangerous) > 0 && this.colony.labs ? DefenceBoosts.run(view, this.colony, ColonyStore.byRole(this.roomName, "defender")) : 0;
    lap("defenders");
    this.runTowers(view, attackers, visitors.length, shielded, support);
    lap("towers");
    if (!shielded) this.runCivilians(view, allowed);
    else {
      this.state.fleeing = 0;
      this.state.braving = 0;
    }
    this.considerSafeMode(view, level, attackers);

    const summary = `${allowed.length} hostile, ${watched.length} watched`;
    if (summary !== this.state.summary && visitors.length > 0) {
      this.decide(`Now ${summary}: ${visitors.map((h) => `${h.owner.username}'s ${h.name}`).join(", ")}. ${threat.text}`);
    }
    this.state.summary = summary;
    this.state.threat = level;
    this.state.threatText =
      waiting > threat.level ? `${force.dangerous} dangerous creeps seen in the last ${Tuning.SIEGE_MEMORY_TICKS} ticks, here or next door, are counted as still present` : threat.text;
    this.state.towers = towers.length;
    this.state.defenders = ColonyStore.byRole(this.roomName, "defender").length;
    this.state.watched = watched.map((h) => `${h.owner.username}'s ${h.name}`);
  }

  private markId?: string;

  private static count(creep: Creep, type: BodyPartConstant): number {
    return Boosts.parts(creep.body, type);
  }

  private static attacker(h: Creep): Attacker {
    return {
      id: h.id,
      pos: h.pos,
      attack: DefenseProcess.count(h, "attack"),
      ranged: DefenseProcess.count(h, "ranged_attack"),
      work: DefenseProcess.count(h, "work"),
      heal: DefenseProcess.count(h, "heal"),
      claim: DefenseProcess.count(h, "claim"),
      hits: h.hits,
      tough: Boosts.tough(h.body)?.hits,
      soak: Boosts.tough(h.body)?.soak,
    };
  }

  // The creeps the bot may fire on that are in this room, or left it
  // over the border within SIEGE_MEMORY_TICKS, plus what hostile players
  // were last seen keeping in the rooms next door within that time. One
  // that vanished away from the border died, and is forgotten.
  // Enemies whose hit points went up while nobody with HEAL parts was
  // in the room: they are mended over the border. Kept in the heap for
  // as long as a creep lives.
  private static low: Record<string, Record<string, { hits: number; at: number; up?: boolean }>> = {};
  static forgetMended(): void {
    DefenseProcess.low = {};
  }
  private mendedOutside(attackers: Attacker[]): string[] {
    const low = (DefenseProcess.low[this.roomName] ??= {});
    const healer = attackers.some((a) => a.heal > 0);
    for (const a of attackers) {
      const was = low[a.id];
      const hits = a.hits ?? 0;
      if (!was) low[a.id] = { hits, at: Game.time };
      else {
        if (hits > was.hits && !healer) was.up = true;
        was.hits = hits;
        was.at = Game.time;
      }
    }
    for (const id of Object.keys(low)) if (Game.time - low[id].at > CREEP_LIFE_TIME) delete low[id];
    return Object.keys(low).filter((id) => low[id].up);
  }

  private rememberForce(attackers: Attacker[], life: Record<string, number> = {}, dead: Set<string> = new Set()): Force {
    const before = (this.state.seen as Record<string, { a: Attacker; at: number; ttl?: number }> | undefined) ?? {};
    const seen: Record<string, { a: Attacker; at: number; ttl?: number }> = {};
    for (const a of attackers) seen[a.id] = { a: { ...a, pos: { x: a.pos.x, y: a.pos.y } }, at: Game.time, ttl: life[a.id] };
    for (const [id, old] of Object.entries(before)) {
      if (seen[id] || Game.time - old.at > Tuning.SIEGE_MEMORY_TICKS) continue;
      // RULE: one that died is forgotten at once, at the border too:
      // its tombstone lies here, or its life had run out when it was
      // last seen. (Seen live: an Invader died of age on an exit tile
      // and the room stayed on alert for 300 ticks more, the spawn
      // idle.)
      // So is one the towers were shooting that had no more hit points
      // left than their volley took.
      const shot = this.state.shot as { id: string; dmg: number; at: number } | undefined;
      if (dead.has(id) || (old.ttl !== undefined && Game.time - old.at >= old.ttl) || (shot && shot.id === id && shot.at === old.at && (old.a.hits ?? Infinity) <= shot.dmg)) continue;
      const { x, y } = old.a.pos;
      if (x <= 1 || y <= 1 || x >= 48 || y >= 48) seen[id] = old;
    }
    this.state.seen = seen;
    const here = SiegePlan.force(Object.values(seen).map((e) => e.a));
    // The strongest force ever seen here in this war is kept: defenders
    // are made against it when the enemy gathers where we cannot see.
    const worst = this.state.worst as { at: number; w: number; a: Attacker[] } | undefined;
    if (worst && Game.time - worst.at > Tuning.WAR_MEMORY_TICKS) delete this.state.worst;
    if (here.dangerous > 0 && SiegePlan.weight(here) >= ((this.state.worst as { w: number } | undefined)?.w ?? 0)) {
      this.state.worst = { at: Game.time, w: SiegePlan.weight(here), a: Object.values(seen).map((e) => ({ ...e.a, hits: undefined })) };
    }
    let total = here;
    for (const next of Object.values(Game.map.describeExits(this.roomName) ?? {})) {
      const arm = next ? Memory.intel?.[next]?.arm : undefined;
      if (!arm || Game.time - arm.at > Tuning.SIEGE_MEMORY_TICKS) continue;
      total = SiegePlan.add(total, { n: arm.n, dangerous: arm.d, attack: arm.a, ranged: arm.r, work: arm.w, heal: arm.h });
    }
    return total;
  }

  private readEvents(room: Room): void {
    const acts = EventReader.hostileActs(room, true);
    for (const act of acts) {
      const ticks = Conduct.record(act.player, room.name, act.what, act.kind);
      if (ticks > 0) this.decide(`${act.player} ${act.what}. They are hostile for about ${ticks} ticks from now.`);
    }
  }

  // Staging. Presence alone is never hostile, except this: combat creeps
  // of several roles waiting in our room, standing still or circling a
  // small area. Each visitor's anchor spot is remembered; moving more than
  // STAGING_AREA tiles from it starts its count again, so a group walking
  // through never qualifies.
  private watchForStaging(room: Room, visitors: Creep[]): void {
    const before = (this.state.loiter as Record<string, { x: number; y: number; since: number }> | undefined) ?? {};
    const now: Record<string, { x: number; y: number; since: number }> = {};
    const byPlayer = new Map<string, { roles: string[]; stayed: number; parts: number }[]>();
    for (const creep of visitors) {
      const player = creep.owner.username;
      if (Rules.isNpcEnemy(player) || Rules.isProtectedNpc(player) || Conduct.isHostile(player)) continue;
      const named = Conduct.inLeague(player);
      if (!named && !Rules.stagingApplies(Conduct.stanceOf(player)) && !Conduct.wasHostile(player)) continue;
      const types = creep.body.map((p) => p.type);
      const roles = Rules.combatRoles(types);
      if (roles.length === 0) continue;
      const old = before[creep.id];
      const stays = old !== undefined && Math.max(Math.abs(old.x - creep.pos.x), Math.abs(old.y - creep.pos.y)) <= Tuning.STAGING_AREA;
      const anchor = stays ? old : { x: creep.pos.x, y: creep.pos.y, since: Game.time };
      now[creep.id] = anchor;
      const list = byPlayer.get(player) ?? [];
      list.push({ roles, stayed: Game.time - anchor.since, parts: Rules.offensiveParts(types) });
      byPlayer.set(player, list);
    }
    this.state.loiter = now;
    for (const [player, group] of byPlayer) {
      // RULE: a league member may march through and may wait. A large
      // armed group that parks for long in a room we own is told to the
      // owner, and nothing else: no shot, and they stay in the league
      // until they do real harm. Trust, but be prepared.
      if (Conduct.inLeague(player)) {
        const parked = group.filter((v) => v.stayed >= Tuning.ALLY_PARK_TICKS).reduce((sum, v) => sum + v.parts, 0);
        const record = Memory.players![player];
        if (parked > Tuning.ALLY_PARK_PARTS && Game.time - (record.parked ?? -Infinity) > Tuning.ALLY_PARK_REPEAT) {
          record.parked = Game.time;
          Logger.notify(`League member ${player} has ${parked} offensive parts parked in ${room.name} for over ${Tuning.ALLY_PARK_TICKS} ticks. The bot does nothing about it unless they attack.`);
          this.decide(`League member ${player} has ${parked} offensive parts parked here. Told the owner; no action unless they attack.`);
        }
        continue;
      }
      const ordinary = Rules.stagingApplies(Conduct.stanceOf(player)) && Rules.isStaging(group);
      const overLimit = Conduct.wasHostile(player) && Rules.overStagingLimit(group);
      if (!ordinary && !overLimit) continue;
      const what = ordinary
        ? `staged ${group.length} combat creeps in our room for ${Tuning.STAGING_TICKS} ticks`
        : `kept ${Rules.waitingParts(group)} offensive parts waiting in our room; the limit for a player who was hostile before is ${Tuning.STAGING_PARTS_ONCE_HOSTILE}`;
      const ticks = Conduct.record(player, room.name, what, "staging");
      this.decide(`${player} ${what}. They are hostile for about ${ticks} ticks from now.`);
    }
  }

  // A large force of an unknown player, close to the base.
  //
  // WHY: played against ourselves, a squad of eight walked up to the
  // wall and stood there for 21 ticks unharmed, because strangers get
  // the first shot. Against a force that size the first shot is the
  // wall coming down.
  //
  // RULE (Rules.isOverwhelming): Neutral players only. The force is
  // weighed against this room's towers; once one of its fighting creeps
  // is within FORCE_RANGE of the base, the player is hostile, and
  // towers, defenders and the rest act as against any attacker.
  private watchForForce(view: RoomView, visitors: Creep[]): void {
    const room = view.room;
    const byPlayer = new Map<string, Creep[]>();
    for (const creep of visitors) {
      const player = creep.owner.username;
      if (Rules.isNpcEnemy(player) || Rules.isProtectedNpc(player) || Conduct.inLeague(player) || Conduct.isHostile(player)) continue;
      if (Conduct.stanceOf(player) !== "neutral") continue;
      byPlayer.set(player, [...(byPlayer.get(player) ?? []), creep]);
    }
    if (byPlayer.size === 0) return;
    const posts = view.towers.map((t) => ({ pos: t.pos, energy: t.store[RESOURCE_ENERGY] }));
    let base: RoomPosition[] | undefined;
    for (const [player, creeps] of byPlayer) {
      const fighters = creeps.filter((c) => Rules.combatRoles(c.body.map((p) => p.type)).length > 0);
      if (fighters.length === 0) continue;
      // Dismantlers count beside fighters; a worker that carries does not.
      const force = [...fighters, ...creeps.filter((c) => !fighters.includes(c) && c.body.some((p) => p.type === WORK) && !c.body.some((p) => p.type === CARRY))];
      const parts = force.reduce((sum, c) => sum + DefenseProcess.count(c, "attack") + DefenseProcess.count(c, "ranged_attack") + DefenseProcess.count(c, "heal") + DefenseProcess.count(c, "work"), 0);
      if (parts < Tuning.FORCE_MIN_PARTS) continue;
      const holds = ThreatModel.assess(force.map((c) => DefenseProcess.attacker(c)), posts).level < 3;
      if (!Rules.isOverwhelming("neutral", parts, holds)) continue;
      base ??= room
        .find(FIND_STRUCTURES)
        .filter((s) => (s as OwnedStructure).my === true)
        .filter((s) => s.structureType === STRUCTURE_RAMPART || s.structureType === STRUCTURE_SPAWN || s.structureType === STRUCTURE_TOWER || s.structureType === STRUCTURE_STORAGE || s.structureType === STRUCTURE_TERMINAL)
        .map((s) => s.pos);
      const near = force.some((c) => base!.some((p) => c.pos.getRangeTo(p) <= Tuning.FORCE_RANGE));
      if (!near) continue;
      const what = `brought ${force.length} fighting creeps with ${parts} fighting parts within ${Tuning.FORCE_RANGE} tiles of our base${holds ? "" : ", more than the towers can hold alone"}`;
      const ticks = Conduct.record(player, room.name, what, "staging");
      this.decide(`${player} ${what}. No first shot for a force that size: they are hostile for about ${ticks} ticks from now.`);
    }
  }

  // Armed creeps of a player who has done nothing: left alone, but the
  // owner hears about it, once per player per cooldown.
  private alertOwner(room: Room, watched: Creep[]): void {
    const armed = watched.filter(
      (h) => Rules.isArmed(h.body.map((p) => p.type)) && Conduct.stanceOf(h.owner.username) === "neutral",
    );
    for (const player of new Set(armed.map((h) => h.owner.username))) {
      if (Rules.isProtectedNpc(player) || !Conduct.alertDue(player)) continue;
      const count = armed.filter((h) => h.owner.username === player).length;
      Logger.notify(
        `${player} has ${count} armed creep${count === 1 ? "" : "s"} in ${room.name} at tick ${Game.time}. They have not attacked, so nothing is being done to them.`,
      );
      this.decide(`Told the owner about ${player}'s armed creeps; they have not attacked`);
    }
  }

  private runTowers(view: RoomView, attackers: Attacker[], visitors: number, shielded: boolean, support: Record<string, number>): void {
    const towers = view.towers;
    if (towers.length === 0) return;
    // Towers that have nothing worth shooting heal, enemy or not: a
    // builder or defender that was shot loses parts and stays useless
    // for the rest of a siege otherwise. (Sim Lab, level 8: six builders
    // without a WORK part left, while the towers stood silent.)
    const wounded = view.myCreeps.filter((c) => c.hits < c.hitsMax);
    const rampartGoal = Tuning.RAMPART_HITS[view.room.controller?.level ?? 0] ?? 0;
    const repairs =
      visitors === 0
        ? view.structures.filter(
            (s) =>
              ((s.structureType === STRUCTURE_CONTAINER || s.structureType === STRUCTURE_ROAD) &&
                s.hits < s.hitsMax * Tuning.REPAIR_BELOW &&
                !view.isRetired(s.id)) ||
              (s.structureType === STRUCTURE_RAMPART && s.my && !WallPlan.retired(this.colony, s.pos) && s.hits < Math.min(rampartGoal, Tuning.RAMPART_URGENT_HITS)),
          )
        : [];
    // RULE: towers with nothing worth a shot and nobody to heal mend
    // the rampart an armed enemy is breaking, while storage holds more
    // than the war stock. A tower mends 200 to 800 for 10 energy, half a
    // builder's rate, but it reaches every rampart from where it stands.
    if (visitors > 0 && (view.storage?.store[RESOURCE_ENERGY] ?? 0) > Tuning.WAR_STOCK_ENERGY) {
      const armed = attackers.filter((a) => a.attack + a.ranged + a.work > 0);
      const pressed = view.structures
        .filter((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my && !WallPlan.retired(this.colony, s.pos) && s.hits < s.hitsMax && armed.some((a) => Math.max(Math.abs(a.pos.x - s.pos.x), Math.abs(a.pos.y - s.pos.y)) <= 3))
        .sort((a, b) => a.hits - b.hits)[0];
      if (pressed) repairs.push(pressed);
    }
    const orders = TowerPlan.choose(
      towers.map((t) => ({ id: t.id, pos: t.pos, energy: t.store[RESOURCE_ENERGY] })),
      [...attackers, ...this.enemyOperators(view.room).map((p) => ({ id: p.id as string, pos: p.pos, hits: p.hits, power: true }))],
      wounded,
      repairs,
      { shielded, support, prefer: this.markId, healAbove: attackers.length > 0 ? Tuning.TOWER_REPAIR_RESERVE : 0, mended: this.mendedOutside(attackers), last: (this.state.shot as { id: string; at: number } | undefined)?.at === Game.time - 1 ? (this.state.shot as { id: string }).id : undefined },
    );
    const aimed = orders.find((o) => o.action === "attack")?.target;
    const victim = attackers.find((x) => x.id === aimed);
    if (victim) {
      const firing = towers.filter((t) => orders.some((o) => o.tower === t.id && o.action === "attack")).map((t) => ({ pos: t.pos, energy: t.store[RESOURCE_ENERGY] }));
      this.state.shot = { id: victim.id, dmg: ThreatModel.netTowerDamage(victim, attackers, firing), at: Game.time };
    } else delete this.state.shot;
    for (const order of orders) {
      const tower = Game.getObjectById(order.tower as Id<StructureTower>);
      const target = Game.getObjectById(order.target as Id<_HasId>) as unknown;
      if (!tower || !target) continue;
      if (order.action === "attack") tower.attack(target as Creep);
      else if (order.action === "heal") tower.heal(target as Creep);
      else tower.repair(target as Structure);
    }
  }

  // Power creeps of other players in this room that the towers may
  // shoot: those of a player Conduct calls Hostile. Using a power that
  // shuts down one of our buildings is itself a hostile act and is
  // written down as one, whoever does it.
  private enemyOperators(room: Room): PowerCreep[] {
    if (typeof FIND_HOSTILE_POWER_CREEPS === "undefined") return [];
    const found = room.find(FIND_HOSTILE_POWER_CREEPS);
    if (found.length === 0) return [];
    if (typeof EVENT_POWER !== "undefined") {
      const shutting = new Set<number>([PWR_DISRUPT_SPAWN, PWR_DISRUPT_TOWER, PWR_DISRUPT_SOURCE, PWR_DISRUPT_TERMINAL]);
      for (const event of room.getEventLog()) {
        if (event.event !== EVENT_POWER || !shutting.has((event.data as { power: number }).power)) continue;
        const by = found.find((p) => p.id === event.objectId);
        if (by) Conduct.record(by.owner.username, room.name, "used a power to shut down one of our buildings", "structure");
      }
    }
    return found.filter((p) => Conduct.mayTarget(p.owner.username, room.name));
  }

  // Workers do not stand and die: one close to an attacker that can hurt
  // creeps drops what it is doing and steps away. It gets new work from
  // its own process as soon as it is clear.
  private runCivilians(view: RoomView, allowed: Creep[]): void {
    const fighters = allowed.filter((h) => DefenseProcess.count(h, "attack") + DefenseProcess.count(h, "ranged_attack") > 0);
    let fleeing = 0;
    // Where nothing of ours can fight back, workers keep twice the distance.
    const reach = GuardPlan.helpless(view.towers.length, view.room.energyCapacityAvailable) ? 2 * Tuning.FLEE_RANGE : Tuning.FLEE_RANGE;
    // Behind a closed rampart line only what shoots can reach a worker,
    // and only from 3 tiles: there it steps away from that alone. So a
    // builder can mend the rampart the enemy is breaking from 3 tiles
    // behind it, 4 from an enemy standing against the wall.
    const cover = fighters.length > 0 ? this.cover(view) : undefined;
    const standing = new Set(view.structures.filter((st) => st.structureType === STRUCTURE_RAMPART && (st as StructureRampart).my).map((st) => st.pos.x * 50 + st.pos.y));
    const closed = cover !== undefined && !fighters.some((h) => cover.has(h.pos.x * 50 + h.pos.y)) && (this.colony.wall?.t ?? []).every((key) => standing.has(key));
    // Working under the towers' healing. An enemy the towers cannot
    // kill that stands by the storage would otherwise keep every hauler
    // and builder away: the spawn, the towers and the masons then get
    // nothing while the storage is full (Sim Lab, level 5: one ranged
    // creep and five healers, spawn and towers lost beside 71,000
    // energy). Towers with nothing to shoot heal, so a worker stays
    // where they heal more than every armed enemy near it can deal.
    const idle = (this.state.shot as { at: number } | undefined)?.at !== Game.time;
    const menders = idle ? view.towers.filter((t) => t.store[RESOURCE_ENERGY] > Tuning.TOWER_REPAIR_RESERVE) : [];
    const mendAt = (pos: RoomPosition): number => menders.reduce((sum, t) => sum + ThreatModel.towerHeal(pos.getRangeTo(t)), 0);
    const hurtAt = (pos: RoomPosition): number =>
      fighters.reduce((sum, h) => {
        const range = pos.getRangeTo(h);
        if (range > reach + 1) return sum;
        return sum + Boosts.parts(h.body, RANGED_ATTACK) * 10 + (range <= 3 ? Boosts.parts(h.body, ATTACK) * 30 : 0);
      }, 0);
    let braving = 0;
    if (fighters.length > 0) {
      for (const creep of ColonyStore.creeps(this.roomName)) {
        if (creep.spawning || creep.memory.role === "defender" || creep.room.name !== this.roomName) continue;
        const safe = closed && cover!.has(creep.pos.x * 50 + creep.pos.y);
        const near = fighters.find((h) => creep.pos.getRangeTo(h) <= (safe ? (DefenseProcess.count(h, "ranged_attack") > 0 ? 3 : 0) : reach));
        if (!near) continue;
        if (menders.length > 0 && creep.hits >= Tuning.WORK_UNDER_HEAL_HITS * creep.hitsMax && mendAt(creep.pos) >= Tuning.WORK_UNDER_HEAL_MARGIN * hurtAt(creep.pos)) {
          braving++;
          if (creep.memory.task?.t === "flee") delete creep.memory.task;
          continue;
        }
        fleeing++;
        if (creep.memory.task?.t === "flee" && creep.memory.task.id === near.id) continue;
        creep.memory.task = { t: "flee", id: near.id, by: this.label, why: `stepping away from ${near.owner.username}'s ${near.name}` };
      }
    }
    // Under siege, an errand for loose energy near the enemy or the
    // rampart line is called off: it would put a hauler or builder on
    // the defenders' posts and paths.
    if (allowed.length > 0 && this.colony.siege !== undefined && this.colony.siege > Game.time) {
      for (const creep of ColonyStore.creeps(this.roomName)) {
        const task = creep.memory.task;
        if (creep.memory.role === "defender" || !task || (task.t !== "pickup" && task.t !== "withdraw")) continue;
        const target = Game.getObjectById(task.id as Id<Resource | Tombstone | Ruin | Structure>);
        if (!target || "structureType" in target) continue;
        if (target.pos.roomName === this.roomName && SiegePlan.shunLoose(this.colony, target.pos, allowed, Game.time)) delete creep.memory.task;
      }
    }
    this.state.fleeing = fleeing;
    this.state.braving = braving;
  }

  // Defenders are made while towers cannot hold the room alone, and a
  // few stand ready while the colony is at war. Where the room has
  // ramparts they fight from them: each takes the free rampart nearest
  // the enemy and strikes whoever comes next to it, so it cannot be
  // picked off from a distance. Without ramparts they go for the nearest
  // enemy. Returns the damage they add this tick, by target, so the
  // towers can join in on the same creep.
  private runDefenders(view: RoomView, allowed: Creep[], level: ThreatLevel, dangerous: number, war: boolean, force: Force): Record<string, number> {
    this.markId = undefined;
    const support: Record<string, number> = {};
    const defenders = ColonyStore.byRole(this.roomName, "defender");
    const controller = view.room.controller!;
    // Under safe mode nothing can be hurt, and a defender made early
    // only grows old. They are ordered just in time to be made one after
    // another and walk to their posts before it runs out.
    // (Counted at no more than 20 parts each, the size until change
    // 0186: larger rooms have more spawns to make the larger bodies.)
    const makeAll = Tuning.DEFENDERS_MAX * Math.min(20, Bodies.build("defender", view.room.energyCapacityAvailable).length) * CREEP_SPAWN_TIME;
    const resting = (controller.safeMode ?? 0) > makeAll + Tuning.WAR_PREPARE_MARGIN;
    // A wall at its war goal outlasts wreckers for longer than defenders
    // take to make, so then they are ordered when a force is sighted and
    // none stand waiting.
    const mine = view.structures.filter((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my);
    const walled = mine.length > 0 && Math.min(...mine.map((s) => s.hits)) >= 0.9 * SiegePlan.rampartGoal(controller.level, true);
    let melee = 0;
    let ranged = 0;
    if (dangerous === 0) delete this.state.model;
    let reason = "";
    if (!resting && level >= 3 && dangerous > 0) {
      const choice = this.chooseDefenders(view, mine);
      if (choice) {
        ({ melee, ranged } = choice);
        // The model is new and its enemy plays worse than a real one:
        // while it says the towers win alone, one ranged defender is
        // still made. It reaches what stands back from the wall.
        if (choice.wins && melee + ranged === 0 && view.room.energyCapacityAvailable >= 200) ranged = 1;
        reason = `${dangerous} dangerous attackers; ${choice.text}`;
        this.state.model = choice.text;
      } else {
        // Only a count from next door: no bodies to play the fight with.
        ({ melee, ranged } = SiegePlan.mix(force.dangerous > 0 ? force : { ...SiegePlan.NONE, dangerous, attack: 1 }, Tuning.DEFENDERS_MAX));
        reason = `${dangerous} dangerous attackers and the towers cannot hold alone`;
      }
    }
    // Against wall-breakers bodies count even when nothing can be
    // killed: a close-combat defender on the rampart beside one makes it
    // back off, and one standing in a breach closes it. So at least one
    // for each wall-breaker seen and one more, whatever the model says.
    if (!resting && level >= 3 && dangerous > 0) {
      const breakers = Object.values((this.state.seen as Record<string, { a: Attacker }> | undefined) ?? {}).filter((e) => e.a.work > 0).length;
      const floor = breakers > 0 ? Math.min(Tuning.DEFENDERS_MAX, breakers + 1) : force.work > 0 ? Math.min(Tuning.DEFENDERS_MAX, 2) : 0;
      if (melee < floor) {
        melee = floor;
        reason = `${reason}; at least ${floor} close-combat defenders to stand beside wall-breakers and in a breach`;
      }
    }
    // RULE: the model's answer is checked against the fight. While the
    // defenders it asked for all stand and nothing has been worth
    // firing on together for a while, the enemy heals through what we
    // have: one more ranged defender for every such while, up to what
    // the room's spawns make in the same time as one spawn makes the
    // usual limit. (Sim Lab, level 8: a boosted ranged squad stood in a
    // tight block, where each is healed by three others; the model has
    // them in a row, healed by two.)
    const limit = Tuning.DEFENDERS_MAX * Math.max(1, view.spawns.length);
    const ready = defenders.filter((c) => c.memory.req !== "plug" && !c.spawning);
    const standing = ready.length;
    // Only while they are at it: an enemy resting out of reach proves
    // nothing about our numbers.
    const contact = allowed.some((h) => ready.some((c) => c.pos.getRangeTo(h) <= 4));
    if (!resting && level >= 3 && dangerous > 0 && melee + ranged > 0 && contact && !this.state.mark && standing >= Math.min(limit, melee + ranged + ((this.state.more as number | undefined) ?? 0))) {
      const since = (this.state.stall as number | undefined) ?? Game.time;
      this.state.stall = since;
      if (Game.time - since >= Tuning.DEFENDERS_MORE_AFTER_TICKS && melee + ranged + ((this.state.more as number | undefined) ?? 0) < limit) {
        this.state.more = ((this.state.more as number | undefined) ?? 0) + 1;
        this.state.stall = Game.time;
        this.decide(`One more ranged defender: ${standing} stand and nothing has been hurt by more than its healing for ${Tuning.DEFENDERS_MORE_AFTER_TICKS} ticks`);
      }
    } else delete this.state.stall;
    if (dangerous === 0 || level < 3) delete this.state.more;
    const more = Math.min((this.state.more as number | undefined) ?? 0, Math.max(0, limit - melee - ranged));
    if (more > 0 && melee + ranged > 0) {
      ranged += more;
      reason = `${reason}; ${more} more ranged because the enemy healed through the first`;
    }
    // At war a few stand ready, where the room has already needed safe
    // mode or been overrun: the towers alone did not hold then.
    if (level >= 3 && war) this.state.overrun = Game.time;
    const overrun =
      (controller.safeMode ?? 0) > 0 ||
      (controller.safeModeCooldown ?? 0) > 0 ||
      (this.state.overrun !== undefined && Game.time - (this.state.overrun as number) <= Tuning.WAR_MEMORY_TICKS);
    // While safe mode is running out or cannot be used again yet, the
    // garrison stands whatever the walls are: the enemy gathers next
    // door, where nothing of ours sees it, and comes when the protection
    // ends. Finished walls only excuse the garrison when safe mode is
    // there to fall back on.
    const exposed = (controller.safeMode ?? 0) > 0 || (controller.safeModeCooldown ?? 0) > 0;
    if (!resting && war && overrun && (exposed || !walled) && dangerous === 0) {
      const worst = this.state.worst as { a: Attacker[] } | undefined;
      const choice = worst && mine.length > 0 ? this.chooseDefenders(view, mine, worst.a) : undefined;
      const archers = view.room.energyCapacityAvailable >= 350;
      // Nothing is in sight, so this is against what may come.
      melee = Math.max(choice?.melee ?? 0, archers ? Tuning.WAR_GARRISON / 2 : Tuning.WAR_GARRISON);
      ranged = Math.max(choice?.ranged ?? 0, archers ? Tuning.WAR_GARRISON / 2 : 0);
      reason = `at war: a player who attacked this colony may come back unseen${choice ? `; against the strongest force seen, ${choice.text}` : ""}`;
    }
    // A defender made small in a hurry is not a whole one: those under
    // 60% of the full body are made up for with one more.
    const capacity = view.room.energyCapacityAvailable;
    const small = (kind: "defender" | "archer"): number => {
      const full = Bodies.build(kind, capacity).length;
      return defenders.filter((c) => c.memory.req !== "plug" && (c.memory.req === "archer") === (kind === "archer") && c.body.length < 0.6 * full).length;
    };
    if (melee > 0) melee = Math.min(Tuning.DEFENDERS_MAX, melee + small("defender"));
    if (ranged > 0) ranged = Math.min(Math.max(Tuning.DEFENDERS_MAX, ranged), ranged + small("archer"));
    if (more > 0) this.state.moreNow = more;
    else delete this.state.moreNow;
    // With energy in storage the spawn waits for the full body; without
    // it a small defender now beats a full one too late.
    // And with no enemy in the room there is time: a defender of one
    // or two parts is energy thrown away.
    const fullOnly = (view.room.storage?.store[RESOURCE_ENERGY] ?? 0) >= 2 * capacity || allowed.length === 0;
    const want = melee + ranged;
    // Defenders are made together and so grow old together: each is
    // replaced early enough for all of them to be remade one after
    // another before the first dies.
    const lead = makeAll + Tuning.REPLACE_DEFAULT_DISTANCE;
    // With no enemy in the room and storage below the floor, no more
    // defenders are made or replaced: those alive stay, and what comes
    // in goes to the tower and the stock. A defender costs most of a
    // full spawn, and a one-source room earns that slowly.
    const stored = view.room.storage?.store[RESOURCE_ENERGY];
    if (allowed.length === 0 && stored !== undefined && stored < Tuning.SIEGE_STORAGE_FLOOR && defenders.some((c) => c.memory.req !== "plug")) {
      melee = 0;
      ranged = 0;
      reason = "";
      this.state.saving = true;
    } else delete this.state.saving;
    // RULE: a young colony with no tower and a 300-energy spawn makes
    // no defenders while another room of ours can send a real guard.
    // One part of ATTACK at a time only feeds the attacker.
    const helped =
      GuardPlan.helpless(view.towers.length, capacity) &&
      Object.values(Game.rooms).some((r) => r.controller?.my && r.name !== this.roomName && r.energyCapacityAvailable >= Tuning.STAGE2_CAPACITY);
    if (helped && melee + ranged > 0) {
      if (!this.state.helped) this.decide(`No defenders are made here: the spawn holds ${capacity} energy and there is no tower. Guards come from a grown colony, and the workers keep their distance`);
      this.state.helped = true;
      melee = 0;
      ranged = 0;
    } else if (melee + ranged === 0) delete this.state.helped;
    if (melee > 0) {
      ColonyStore.request(this.roomName, { key: "defender", role: "defender", kind: "defender", want: melee, priority: Tuning.SPAWN_PRIORITY_DEFENDER, lead, fullOnly, by: this.label, reason });
    }
    if (ranged > 0) {
      ColonyStore.request(this.roomName, { key: "archer", role: "defender", kind: "archer", want: ranged, priority: Tuning.SPAWN_PRIORITY_DEFENDER - 1, lead, fullOnly, by: this.label, reason: `${reason}; ranged, for what stands back from the wall` });
    }
    // Block and outlast: against a force that cannot hurt creeps at
    // all, a breach is closed by anything that stands in it. A one-MOVE
    // creep costs 50 energy and 3 ticks, so each gap gets one and the
    // fighters stay free for the ramparts beside the wall-breakers.
    const open = this.gaps(view, allowed, true).length;
    if (open > 0) {
      ColonyStore.request(this.roomName, {
        key: "plug",
        role: "defender",
        kind: "scout",
        want: Math.min(Tuning.PLUGS_MAX, open),
        priority: Tuning.SPAWN_PRIORITY_DEFENDER + 2,
        lead: Tuning.REPLACE_DEFAULT_DISTANCE,
        by: this.label,
        reason: `${open} gaps in the rampart line, and the enemy here has nothing that can hurt a creep: one cheap creep stands in each`,
      });
    }
    if (want > 0) {
      const text = `${melee} close-combat and ${ranged} ranged`;
      if (this.state.wanted !== text) this.decide(`Ordered ${text} defenders: ${reason}`);
      this.state.wanted = text;
    } else {
      delete this.state.wanted;
    }
    if (defenders.length === 0) return support;

    // Stood down: nothing is wanted any more, no enemy is here and the
    // colony is not at war. After a while of that the defenders walk to
    // the spawn and are taken apart, which gives back part of what they
    // cost. (Seen live: four small ones made for an Invader stood about
    // for the rest of their lives.)
    if (melee + ranged === 0 && open === 0 && level === 0 && !war && view.hostiles.length === 0 && view.spawns.length > 0) {
      const since = ((this.state.quietSince as number | undefined) ??= Game.time);
      if (Game.time - since >= Tuning.DEFENDERS_STAND_DOWN_TICKS) {
        const spawn = view.spawns[0];
        let gone = 0;
        for (const creep of defenders) {
          if (creep.spawning || creep.room.name !== this.roomName) continue;
          delete creep.memory.task;
          if (creep.pos.getRangeTo(spawn) > 1) Mover.go(creep, spawn, 1);
          else if (spawn.recycleCreep?.(creep) === OK) gone++;
        }
        if (gone > 0) this.decide(`${gone} defenders taken apart at the spawn: nothing has threatened the room for ${Tuning.DEFENDERS_STAND_DOWN_TICKS} ticks`);
        return support;
      }
    } else {
      delete this.state.quietSince;
    }

    const ramparts = view.structures
      .filter((s) => s.structureType === STRUCTURE_RAMPART && (s as StructureRampart).my)
      .filter((r) => !view.structures.some((s) => s.pos.x === r.pos.x && s.pos.y === r.pos.y && s.structureType !== STRUCTURE_RAMPART && s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_CONTAINER))
      .map((r) => ({ x: r.pos.x, y: r.pos.y }));
    // A line tile whose rampart has fallen is still held, by standing on
    // it (see gaps()).
    const gaps = this.gaps(view, allowed);
    for (const g of gaps) ramparts.push(g);
    const fighters = allowed.filter((h) => DefenseProcess.count(h, "attack") + DefenseProcess.count(h, "ranged_attack") + DefenseProcess.count(h, "work") > 0);
    const park = allowed.length === 0 ? this.parkingSpot(view) : undefined;
    const taken = new Set<number>();
    const cover = this.cover(view);
    const walk = (creep: Creep, post: { x: number; y: number }, range = 0): void => {
      creep.moveTo(new RoomPosition(post.x, post.y, this.roomName), {
        reusePath: range > 0 ? 0 : 3,
        range,
        // Only tiles behind the wall: a defender never steps outside.
        costCallback: (roomName: string, matrix: CostMatrix) => {
          if (roomName !== this.roomName || !cover) return matrix;
          for (const key of this.outside(cover)) matrix.set(Math.floor(key / 50), key % 50, 255);
          return matrix;
        },
      });
    };
    const unarmed = allowed.every((h) => DefenseProcess.count(h, "attack") + DefenseProcess.count(h, "ranged_attack") === 0);
    const line = new Set<number>(this.colony.wall?.t ?? []);
    const blocked = new Set<number>();
    for (const st of view.structures) {
      if (st.structureType !== STRUCTURE_ROAD && st.structureType !== STRUCTURE_CONTAINER && st.structureType !== STRUCTURE_RAMPART) blocked.add(st.pos.x * 50 + st.pos.y);
    }
    const rampartAt = new Set<number>();
    for (const st of view.structures) if (st.structureType === STRUCTURE_RAMPART) rampartAt.add(st.pos.x * 50 + st.pos.y);
    const isArcher = (c: Creep): boolean => DefenseProcess.count(c, "ranged_attack") > 0;
    // The kill worth going for this tick: an enemy that everything
    // within reach of it (towers, ranged defenders within 3, close
    // fighters beside it) hurts by more than all the healing that can
    // reach it, boosts counted. Of those, the one that dies soonest.
    // Everyone who can reach it fires on it, ahead of any other choice:
    // damage only counts when it lands on one creep.
    const everyone = allowed.map((h) => DefenseProcess.attacker(h));
    let mark: Creep | undefined;
    let markTicks = Infinity;
    for (const h of allowed) {
      let damage = 0;
      for (const st of view.structures) {
        if (st.structureType === STRUCTURE_TOWER && (st as StructureTower).store[RESOURCE_ENERGY] >= 10) damage += ThreatModel.towerDamage(st.pos.getRangeTo(h));
      }
      for (const c of defenders) {
        if (c.spawning) continue;
        const range = c.pos.getRangeTo(h);
        if (range <= 3) damage += DefenseProcess.count(c, "ranged_attack") * 10;
        if (range <= 1) damage += DefenseProcess.count(c, "attack") * 30;
      }
      const net = ThreatModel.through(damage, DefenseProcess.attacker(h)) - ThreatModel.healingOn(DefenseProcess.attacker(h), everyone);
      if (net <= 0) continue;
      const ticks = h.hits / net;
      if (ticks < markTicks) {
        mark = h;
        markTicks = ticks;
      }
    }
    this.markId = mark?.id;
    if (mark) this.state.mark = `${mark.owner.username}'s ${mark.name}, about ${Math.ceil(markTicks)} ticks`;
    else delete this.state.mark;
    const marked = (list: Creep[]): Creep | undefined => (mark && list.includes(mark) ? mark : undefined);
    // Close fighters choose their ramparts first: they must stand right
    // beside the enemy, while a ranged defender reaches 3 tiles.
    // Plugs go to the gaps, each to the nearest no other plug is going
    // to. A fighter on a gap is never released while an enemy stands
    // next to that gap: the enemy would move into the tile in the same
    // tick and may win it (seen live at tick 75750257). The plug then
    // waits right behind as a second row. With anything armed in the
    // room plugs wait by the spawn.
    const isPlug = (c: Creep): boolean => c.memory.req === "plug";
    const soft = this.gaps(view, allowed, true);
    const aimed = new Set<number>();
    const far = (c: { pos: { x: number; y: number } }, g: { x: number; y: number }): number => Math.max(Math.abs(c.pos.x - g.x), Math.abs(c.pos.y - g.y));
    const pressed = (g: { x: number; y: number }, reach: number): boolean => allowed.some((h) => far(h, g) <= reach);
    const step = (from: { x: number; y: number }, to: { x: number; y: number }): DirectionConstant =>
      ([8, 1, 2, 7, 0, 3, 6, 5, 4][(Math.sign(to.y - from.y) + 1) * 3 + Math.sign(to.x - from.x) + 1] || 1) as DirectionConstant;
    // Two creeps of ours change tiles with each other in one tick. The
    // game settles such an exchange before anyone else's move into
    // either tile, and neither tile is vacated unless both moves happen,
    // so a gap can be handed over this way with an enemy beside it.
    const trade = (a: Creep, b: Creep): void => {
      const there = step(a.pos, b.pos);
      const back = step(b.pos, a.pos);
      a.move(there);
      b.move(back);
    };
    const holderOf = (g: { x: number; y: number }): Creep | undefined => defenders.find((c) => !isPlug(c) && c.pos.x === g.x && c.pos.y === g.y);
    const traded = new Set<string>();
    for (const creep of defenders) {
      if (!isPlug(creep) || creep.spawning) continue;
      let spot: { x: number; y: number } | undefined;
      for (const g of soft) {
        if (aimed.has(g.x * 50 + g.y)) continue;
        if (!spot || far(creep, g) < far(creep, spot)) spot = g;
      }
      delete creep.memory.task;
      if (!spot && line.has(creep.pos.x * 50 + creep.pos.y) && !blocked.has(creep.pos.x * 50 + creep.pos.y) && !rampartAt.has(creep.pos.x * 50 + creep.pos.y)) {
        // Something armed has come: a plug already in a gap stays in it
        // for as long as it lives, until a fighter takes the tile over.
        taken.add(creep.pos.x * 50 + creep.pos.y);
        continue;
      }
      if (!spot) {
        const home = view.spawns[0];
        if (home && creep.pos.getRangeTo(home) > 3) walk(creep, { x: home.pos.x, y: home.pos.y });
        continue;
      }
      aimed.add(spot.x * 50 + spot.y);
      const range = far(creep, spot);
      if (range === 0) {
        taken.add(spot.x * 50 + spot.y);
      } else if (range > 1) {
        walk(creep, spot);
      } else if (!holderOf(spot) || !pressed(spot, 1)) {
        taken.add(spot.x * 50 + spot.y);
        creep.moveTo(new RoomPosition(spot.x, spot.y, this.roomName), { reusePath: 0, ignoreCreeps: true });
      } else {
        // A holder about to die of age trades places with the plug.
        const holder = holderOf(spot);
        if (holder && (holder.ticksToLive ?? 1500) <= Tuning.TRADE_BEFORE_DEATH) {
          trade(creep, holder);
          traded.add(holder.name);
        }
      }
    }
    // Enemies that got behind the line, when none of them can hurt a
    // creep: everyone who is not holding a pressed gap goes for one of
    // them together. The one that heals most, then the most hurt: a
    // force inside is cut off from the healers it left outside, and
    // damage only counts when it all lands on one creep.
    const insiders = unarmed && cover && cover.size > 0 ? allowed.filter((h) => cover.has(h.pos.x * 50 + h.pos.y) && !line.has(h.pos.x * 50 + h.pos.y)) : [];
    const focus = [...insiders].sort((a, b) => DefenseProcess.count(b, "claim") - DefenseProcess.count(a, "claim") || DefenseProcess.count(b, "heal") - DefenseProcess.count(a, "heal") || a.hits - b.hits || (a.id < b.id ? -1 : 1))[0];
    // Fall back to the core. When the armed enemies in the room can deal
    // far more than our fighters and nothing can be killed right now,
    // the line is given up: fighters gather by the tower and spawn,
    // inside the tower's best range, and fight there together. They go
    // back to the line once that has not been true for a while, so they
    // do not run to and fro.
    const theirs = allowed.reduce((sum, h) => sum + Boosts.parts(h.body, ATTACK) * 30 + Boosts.parts(h.body, RANGED_ATTACK) * 10, 0);
    const ours = defenders.filter((c) => !c.spawning && !isPlug(c)).reduce((sum, c) => sum + DefenseProcess.count(c, "attack") * 30 + DefenseProcess.count(c, "ranged_attack") * 10, 0);
    if (theirs > 0 && !mark && theirs >= Tuning.FALLBACK_RATIO * ours) {
      if (!(((this.state.fallback as number | undefined) ?? 0) > Game.time)) this.decide(`Falling back to the core: the enemy in the room deals ${theirs} a tick against our fighters' ${ours}, and nothing can be killed at the line`);
      this.state.fallback = Game.time + Tuning.FALLBACK_HOLD;
    }
    // Armed enemies that already stand behind the line: the ramparts of
    // the line no longer stand between them and anything, and a fighter
    // on one is out of every fight. So the fighters stay with the
    // building the enemy is at and strike there, where the tower hits
    // hardest and heals them. (Self-play, level 4: the one free defender
    // walked from rampart to rampart while eight creeps took the spawn
    // apart.)
    const within = !unarmed && cover && cover.size > 0 ? fighters.filter((h) => cover.has(h.pos.x * 50 + h.pos.y) && !line.has(h.pos.x * 50 + h.pos.y)) : [];
    if (within.length > 0 && !this.state.inside) this.decide(`${within.length} armed enemies are behind the rampart line: the fighters leave the line and fight beside the spawn, tower and storage`);
    if (within.length > 0) this.state.inside = within.length;
    else delete this.state.inside;
    const fallback = (((this.state.fallback as number | undefined) ?? 0) > Game.time && allowed.length > 0) || within.length > 0;
    if (!fallback && this.state.fallback !== undefined && (this.state.fallback as number) <= Game.time) delete this.state.fallback;
    const keep = view.structures.filter((st) => st.structureType === STRUCTURE_TOWER || st.structureType === STRUCTURE_SPAWN || st.structureType === STRUCTURE_STORAGE);
    const nearness = (st: Structure): number => Math.min(...within.map((h) => far(h, st.pos)));
    const core = !fallback
      ? undefined
      : within.length > 0 && keep.length > 0
        ? keep.reduce((best, st) => (nearness(st) < nearness(best) ? st : best))
        : view.structures.find((st) => st.structureType === STRUCTURE_TOWER) ?? view.spawns[0];
    const relieved = new Set<number>();
    let rallyAt: Creep | undefined;
    let rallied = false;
    for (const creep of [...defenders].sort((a, b) => Number(isArcher(a)) - Number(isArcher(b)))) {
      if (creep.spawning || isPlug(creep) || traded.has(creep.name)) continue;
      const here = { x: creep.pos.x, y: creep.pos.y };
      if (core) {
        delete creep.memory.task;
        const reach = isArcher(creep) ? 3 : 1;
        const inReach = allowed.filter((h) => far(h, here) <= reach);
        // What breaks the building comes first: a fighter with a healer
        // beside it stood striking the healer while the wall-breaker
        // two tiles off took the spawn's rampart down (Sim Lab, level
        // 5). So it goes to the wall-breaker at the building even with
        // someone else in reach, and strikes it before any other.
        const breaker = within.filter((h) => DefenseProcess.count(h, "work") > 0 && far(h, core.pos) <= 3).sort((a, b) => far(creep, a.pos) - far(creep, b.pos))[0];
        if (far(creep, core.pos) > 2 && !(breaker && far(creep, breaker.pos) <= reach)) walk(creep, breaker ? { x: breaker.pos.x, y: breaker.pos.y } : { x: core.pos.x, y: core.pos.y }, breaker ? reach : 2);
        else if (breaker && far(creep, breaker.pos) > reach) walk(creep, { x: breaker.pos.x, y: breaker.pos.y }, reach);
        else if (inReach.length === 0) {
          // By the building with nobody in reach: step up to the enemy
          // that is at it.
          const at = within.filter((h) => far(h, core.pos) <= 3).sort((a, b) => far(creep, a.pos) - far(creep, b.pos))[0];
          if (at) walk(creep, { x: at.pos.x, y: at.pos.y }, reach);
        }
        const target = marked(inReach) ?? inReach.sort((a, b) => Number(b.id === breaker?.id) - Number(a.id === breaker?.id) || (support[b.id] ?? 0) - (support[a.id] ?? 0) || a.hits - b.hits)[0];
        if (target) {
          if (isArcher(creep)) {
            if (creep.rangedAttack(target) === OK) support[target.id] = (support[target.id] ?? 0) + DefenseProcess.count(creep, "ranged_attack") * 10;
          } else if (creep.attack(target) === OK) support[target.id] = (support[target.id] ?? 0) + DefenseProcess.count(creep, "attack") * 30;
        }
        continue;
      }
      const onGap = gaps.some((g) => g.x === here.x && g.y === here.y);
      if (onGap && pressed(here, 2)) {
        // Holding a pressed gap: stay, and strike what stands beside it.
        delete creep.memory.task;
        taken.add(here.x * 50 + here.y);
        const reachable = allowed.filter((h) => far(h, here) <= (isArcher(creep) ? 3 : 1));
        const beside = marked(reachable) ?? reachable.sort((a, b) => DefenseProcess.count(b, "work") - DefenseProcess.count(a, "work") || a.hits - b.hits)[0];
        if (beside) {
          if (isArcher(creep)) {
            if (creep.rangedAttack(beside) === OK) support[beside.id] = (support[beside.id] ?? 0) + DefenseProcess.count(creep, "ranged_attack") * 10;
          } else if (creep.attack(beside) === OK) support[beside.id] = (support[beside.id] ?? 0) + DefenseProcess.count(creep, "attack") * 30;
        }
        continue;
      }
      // No one inside: a close fighter takes over a gap that a plug
      // holds with an enemy right beside it, by trading tiles with the
      // plug. From the gap it can strike; the plug stays behind it.
      if (!focus && !isArcher(creep) && !onGap && (creep.ticksToLive ?? 1500) > Tuning.RELIEF_MIN_LIFE) {
        let relief: { gap: { x: number; y: number }; plug: Creep } | undefined;
        for (const g of soft) {
          if (relieved.has(g.x * 50 + g.y) || !pressed(g, 1)) continue;
          const plug = defenders.find((c) => isPlug(c) && c.pos.x === g.x && c.pos.y === g.y);
          if (!plug) continue;
          if (!relief || far(creep, g) < far(creep, relief.gap)) relief = { gap: g, plug };
        }
        if (relief) {
          delete creep.memory.task;
          relieved.add(relief.gap.x * 50 + relief.gap.y);
          if (far(creep, relief.gap) === 1) trade(creep, relief.plug);
          else walk(creep, relief.gap, 1);
          continue;
        }
      }
      if (focus) {
        delete creep.memory.task;
        const reach = isArcher(creep) ? 3 : 1;
        if (far(creep, focus.pos) > reach) walk(creep, { x: focus.pos.x, y: focus.pos.y }, reach);
        const target = far(creep, focus.pos) <= reach ? focus : insiders.filter((h) => far(creep, h.pos) <= reach).sort((a, b) => a.hits - b.hits)[0];
        if (target) {
          if (isArcher(creep)) {
            if (creep.rangedAttack(target) === OK) support[target.id] = (support[target.id] ?? 0) + DefenseProcess.count(creep, "ranged_attack") * 10;
          } else if (creep.attack(target) === OK) support[target.id] = (support[target.id] ?? 0) + DefenseProcess.count(creep, "attack") * 30;
        }
        continue;
      }
      // A ranged defender caught off a rampart with a close fighter of
      // theirs within 2 tiles steps back toward the tower, and shoots.
      if (isArcher(creep) && !rampartAt.has(here.x * 50 + here.y)) {
        const brute = allowed.find((h) => DefenseProcess.count(h, "attack") > 0 && far(h, here) <= 2);
        const tower = view.structures.find((st) => st.structureType === STRUCTURE_TOWER);
        if (brute && tower) {
          delete creep.memory.task;
          if (far(creep, tower.pos) > 1) creep.moveTo(tower, { reusePath: 0 });
          const shot = allowed.filter((h) => far(h, here) <= 3).sort((a, b) => (support[b.id] ?? 0) - (support[a.id] ?? 0) || a.hits - b.hits)[0];
          if (shot && creep.rangedAttack(shot) === OK) support[shot.id] = (support[shot.id] ?? 0) + DefenseProcess.count(creep, "ranged_attack") * 10;
          continue;
        }
      }
      const archer = isArcher(creep);
      let nearest: Creep | undefined;
      for (const h of fighters.length > 0 ? fighters : allowed) {
        if (!nearest || creep.pos.getRangeTo(h) < creep.pos.getRangeTo(nearest)) nearest = h;
      }
      // Close fighters share one enemy while a post beside it is free
      // (SiegePlan.rally); a fighter already beside it stays.
      if (!archer && ramparts.length > 0) {
        if (!rallied) {
          rallied = true;
          const id = SiegePlan.rally((fighters.length > 0 ? fighters : allowed).map((h) => ({ id: h.id, pos: h.pos, work: DefenseProcess.count(h, "work"), hits: h.hits })), ramparts, taken, this.markId ?? (this.state.rally as string | undefined));
          rallyAt = allowed.find((h) => h.id === id);
          if (rallyAt) this.state.rally = rallyAt.id;
          else delete this.state.rally;
        }
        const aim = rallyAt;
        if (aim && (far(creep, aim.pos) <= 1 ? ramparts.some((r) => r.x === here.x && r.y === here.y) : ramparts.some((r) => !taken.has(r.x * 50 + r.y) && far({ pos: r }, aim.pos) <= 1))) nearest = aim;
      }
      if (nearest && (ramparts.length > 0 || archer)) {
        delete creep.memory.task;
        let post = SiegePlan.post(creep.pos, nearest.pos, ramparts, taken);
        // A ranged defender whose rampart is out of reach of the fight
        // stands behind the line instead, within reach of the
        // wall-breaker the close fighters are on, when nothing in the
        // room can hurt it.
        if (archer && unarmed && cover && (!post || Math.max(Math.abs(post.x - nearest.pos.x), Math.abs(post.y - nearest.pos.y)) > 3)) {
          const mark = allowed
            .filter((h) => DefenseProcess.count(h, "work") > 0)
            .sort((a, b) => (support[b.id] ?? 0) - (support[a.id] ?? 0) || creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b))[0] ?? nearest;
          let best: { x: number; y: number } | undefined;
          let bestSteps = Infinity;
          for (const key of cover) {
            const x = Math.floor(key / 50);
            const y = key % 50;
            if (taken.has(key) || Math.max(Math.abs(x - mark.pos.x), Math.abs(y - mark.pos.y)) > 3) continue;
            if (blocked.has(key) || line.has(key)) continue;
            const steps = Math.max(Math.abs(x - creep.pos.x), Math.abs(y - creep.pos.y));
            if (steps < bestSteps) {
              best = { x, y };
              bestSteps = steps;
            }
          }
          if (best) post = best;
        }
        if (post) {
          taken.add(post.x * 50 + post.y);
          if (creep.pos.x !== post.x || creep.pos.y !== post.y) walk(creep, post);
        }
        if (archer) {
          // Shoot what the others already hurt; else the one that heals
          // most; else the nearest.
          const within = allowed.filter((h) => creep.pos.getRangeTo(h) <= 3);
          const target = marked(within) ?? within
            .sort((a, b) => (support[b.id] ?? 0) - (support[a.id] ?? 0) || DefenseProcess.count(b, "heal") - DefenseProcess.count(a, "heal") || creep.pos.getRangeTo(a) - creep.pos.getRangeTo(b))[0];
          if (target && creep.rangedAttack(target) === OK) support[target.id] = (support[target.id] ?? 0) + DefenseProcess.count(creep, "ranged_attack") * 10;
        } else {
          // Strike the neighbour that breaks walls first, then any other.
          const next = allowed.filter((h) => creep.pos.getRangeTo(h) <= 1);
          const beside = marked(next) ?? next.find((h) => h.id === rallyAt?.id) ?? next.sort((a, b) => DefenseProcess.count(b, "work") - DefenseProcess.count(a, "work") || a.hits - b.hits)[0];
          if (beside && creep.attack(beside) === OK) support[beside.id] = (support[beside.id] ?? 0) + DefenseProcess.count(creep, "attack") * 30;
        }
      } else if (nearest) {
        if (creep.memory.task?.t !== "attack" || creep.memory.task.id !== nearest.id) {
          creep.memory.task = { t: "attack", id: nearest.id, by: this.label, why: `attacking ${nearest.owner.username}'s ${nearest.name}` };
        }
      } else if (park && !creep.memory.task && creep.pos.getRangeTo(new RoomPosition(park.x, park.y, this.roomName)) > Tuning.PARKING_RANGE) {
        creep.memory.task = { t: "park", id: "", x: park.x, y: park.y, by: this.label, why: "no attackers, so waiting out of the way" };
      }
    }
    return support;
  }

  // Tiles of the rampart line that have no rampart, while standing in
  // them is safe: the enemy here has no ATTACK parts and few
  // RANGED_ATTACK parts (none at all when `unarmedOnly`, for 100-hit
  // plugs). Wall-breakers cannot hurt creeps, and a creep on a tile
  // blocks it.
  private gaps(view: RoomView, allowed: Creep[], unarmedOnly = false): Array<{ x: number; y: number }> {
    const out: Array<{ x: number; y: number }> = [];
    if (allowed.length === 0 || !this.colony.wall) return out;
    const teeth = allowed.reduce((sum, h) => sum + DefenseProcess.count(h, "attack"), 0);
    const shots = allowed.reduce((sum, h) => sum + DefenseProcess.count(h, "ranged_attack"), 0);
    if (teeth > 0 || shots > (unarmedOnly ? 0 : Tuning.GAP_HOLD_MAX_RANGED)) return out;
    const terrain = view.room.getTerrain();
    for (const key of this.colony.wall.t) {
      const x = Math.floor(key / 50);
      const y = key % 50;
      if (terrain.get(x, y) === TERRAIN_MASK_WALL) continue;
      if (view.structures.some((s) => s.pos.x === x && s.pos.y === y && s.structureType !== STRUCTURE_ROAD && s.structureType !== STRUCTURE_CONTAINER)) continue;
      out.push({ x, y });
    }
    return out;
  }


  private static outsides: Record<string, { cover: Set<number>; tiles: number[] }> = {};
  private outside(cover: Set<number>): number[] {
    const cached = DefenseProcess.outsides[this.roomName];
    if (cached && cached.cover === cover) return cached.tiles;
    const tiles: number[] = [];
    for (let key = 0; key < 2500; key++) if (!cover.has(key)) tiles.push(key);
    DefenseProcess.outsides[this.roomName] = { cover, tiles };
    return tiles;
  }

  // Plays the fight in the battle model for each size of defence and
  // takes the smallest that wins. Worked out again only when the force,
  // the towers or the wall change much.
  private static choices: Record<string, { sign: string; at: number; choice: DefenceChoice }> = {};
  private chooseDefenders(view: RoomView, ramparts: Structure[], force?: Attacker[]): DefenceChoice | undefined {
    const seen = force ?? Object.values((this.state.seen as Record<string, { a: Attacker }> | undefined) ?? {}).map((e) => e.a);
    // The model is of a fight at a rampart line; without one, or with
    // only a count from next door, the simple rule decides.
    if (seen.length === 0 || ramparts.length === 0) return undefined;
    // Playing a fight costs CPU; never on a low bucket.
    if ((Game.cpu.bucket ?? 10000) < 3000 && !DefenseProcess.choices[this.roomName]) return undefined;
    const weakest = ramparts.reduce((a, b) => (a.hits <= b.hits ? a : b));
    const towers = view.structures.filter((s) => s.structureType === STRUCTURE_TOWER && (s as StructureTower).store[RESOURCE_ENERGY] >= 10);
    const ranges = towers.map((t) => t.pos.getRangeTo(weakest.pos) + 1);
    const capacity = view.room.energyCapacityAvailable;
    // Players at war with us are played with the retreat seen of them:
    // the most cautious of them, which is the hardest to kill.
    let retreatAt = 0;
    for (const name of (this.state.war as string[] | undefined) ?? []) retreatAt = Math.max(retreatAt, Habits.read(Memory.players?.[name]?.habit).retreatAt);
    const sign = `${seen.map((a) => `${a.work}.${a.attack}.${a.ranged}.${a.heal}.${a.tough ?? 0}`).sort().join("|")}/${capacity}/${retreatAt}`;
    // Played again only for a different force, or after a while: health
    // and wall strength change every tick of a fight, and a replay each
    // time would eat the CPU the fight itself needs.
    const cached = DefenseProcess.choices[this.roomName];
    if (cached && cached.at <= Game.time && (cached.sign === sign || Game.time - cached.at < Tuning.MODEL_REPLAY_TICKS)) return cached.choice;
    const choice = DefencePlan.choose(seen, Tuning.DEFENDERS_MAX, capacity, ranges, Math.max(1, weakest.hits), "siege", retreatAt);
    DefenseProcess.choices[this.roomName] = { sign, at: Game.time, choice };
    return choice;
  }

  // The tiles behind the rampart line, worked out again when the line
  // changes. Nothing when the room has no line: then any tile will do.
  private static covers: Record<string, { at: number; n: number; tiles: Set<number> }> = {};
  private cover(view: RoomView): Set<number> | undefined {
    const wall = this.colony.wall;
    const spawn = view.spawns[0];
    if (!wall || wall.t.length === 0 || !spawn) return undefined;
    const cached = DefenseProcess.covers[this.roomName];
    if (cached && cached.at === wall.at && cached.n === wall.t.length) return cached.tiles.size > 0 ? cached.tiles : undefined;
    const terrain = view.room.getTerrain();
    const tiles = SiegePlan.inside(spawn.pos, new Set(wall.t), (x, y) => terrain.get(x, y) !== TERRAIN_MASK_WALL);
    // A line that does not close leaves no inside to speak of.
    for (const key of tiles) {
      const x = Math.floor(key / 50);
      const y = key % 50;
      if ((x === 0 || x === 49 || y === 0 || y === 49) && !wall.t.includes(key)) {
        tiles.clear();
        break;
      }
    }
    DefenseProcess.covers[this.roomName] = { at: wall.at, n: wall.t.length, tiles };
    return tiles.size > 0 ? tiles : undefined;
  }

  private parkingSpot(view: RoomView): { x: number; y: number } | undefined {
    const saved = this.state.park as { x: number; y: number } | undefined;
    if (saved) return saved;
    const anchor = view.spawns[0];
    if (!anchor) return undefined;
    const terrain = view.room.getTerrain();
    const avoid = view.sources.map((s) => s.pos);
    if (view.room.controller) avoid.push(view.room.controller.pos);
    const spot = Parking.spot(anchor.pos, avoid, (x, y) => x > 0 && x < 49 && y > 0 && y < 49 && terrain.get(x, y) !== TERRAIN_MASK_WALL);
    if (spot) this.state.park = spot;
    return spot;
  }

  // Safe mode makes the room untouchable for a while but is scarce: one
  // room at a time, a limited stock, a long cooldown. When it is used is
  // decided in SiegePlan.safeMode. Never for scouts or harmless visits.
  private considerSafeMode(view: RoomView, level: ThreatLevel, attackers: Attacker[]): void {
    const controller = view.room.controller!;
    if (level < 2 || controller.safeMode || !controller.safeModeAvailable || controller.safeModeCooldown) return;
    const vital: Structure[] = [...view.spawns, ...view.towers];
    if (view.storage) vital.push(view.storage);
    const reason = SiegePlan.safeMode({
      level,
      attackers,
      vital: vital.map((s) => ({ pos: s.pos, type: s.structureType, health: s.hits / s.hitsMax })),
      controller: controller.pos,
      breach: level >= 3 ? this.breach(view, attackers) : undefined,
    });
    if (!reason) return;
    if (controller.activateSafeMode() === OK) {
      this.decide(`Safe mode activated: ${reason}`);
      Logger.notify(`Safe mode activated in ${view.room.name}: ${reason}.`);
    }
  }

  // The rampart of the line that an attacker is breaking: how long it
  // lasts at the rate it lost hits since the last tick (our repairs
  // counted), and what the battle model said of this force.
  private static worn: Record<string, { id: string; hits: number; at: number }> = {};
  private breach(view: RoomView, attackers: Attacker[]): { ticks: number; held: boolean } | undefined {
    const line = this.colony.wall?.t;
    if (!line || line.length === 0) return undefined;
    const breakers = attackers.filter((a) => a.work + a.attack + a.ranged > 0);
    if (breakers.length === 0) return undefined;
    const tiles = new Set(line);
    let weakest: Structure | undefined;
    for (const s of view.structures) {
      if (s.structureType !== STRUCTURE_RAMPART || !(s as StructureRampart).my || !tiles.has(s.pos.x * 50 + s.pos.y)) continue;
      if (!breakers.some((a) => Math.max(Math.abs(a.pos.x - s.pos.x), Math.abs(a.pos.y - s.pos.y)) <= (a.work + a.attack > 0 ? 1 : 3))) continue;
      if (!weakest || s.hits < weakest.hits) weakest = s;
    }
    const before = DefenseProcess.worn[this.roomName];
    if (!weakest) {
      delete DefenseProcess.worn[this.roomName];
      return undefined;
    }
    DefenseProcess.worn[this.roomName] = { id: weakest.id, hits: weakest.hits, at: Game.time };
    if (!before || before.id !== weakest.id || before.at !== Game.time - 1) return undefined;
    const rate = before.hits - weakest.hits;
    if (rate <= 0) return undefined;
    // The model's winning defenders only hold the wall if they stand
    // here: one still to be made takes longer than the wall has left.
    const choice = DefenseProcess.choices[this.roomName]?.choice;
    const standing = ColonyStore.byRole(this.roomName, "defender").filter((c) => !c.spawning && c.pos.roomName === this.roomName).length;
    return { ticks: weakest.hits / rate, held: choice !== undefined && choice.wins && standing >= choice.melee + choice.ranged };
  }

  override status(): string {
    const defenders = (this.state.defenders as number) ?? 0;
    return `${this.state.summary ?? "quiet"}, ${this.state.towers ?? 0} towers${defenders > 0 ? `, ${defenders} defenders` : ""}`;
  }

  explain(): string[] {
    const watched = (this.state.watched as string[] | undefined) ?? [];
    const lines = [
      `${this.state.towers ?? 0} towers, ${this.state.defenders ?? 0} defenders. Right now: ${this.state.summary ?? "no visitors"}.`,
      `Threat level ${this.state.threat ?? 0} of 3 (${this.state.threatText ?? "no attackers"}). 1 is harmless visitors, 2 the towers can hold, 3 they cannot.`,
    ];
    const nuke = this.colony.nuke;
    if (nuke) lines.push(`A nuke lands here in ${nuke.land - Game.time} ticks. What is raised against it and where the creeps go: explain("Nukes ${this.roomName}").`);
    if (this.state.inside) lines.push(`${this.state.inside as number} armed enemies are behind the rampart line: the fighters have left the line and fight beside the building the enemy is at.`);
    if (((this.state.fallback as number | undefined) ?? 0) > Game.time) lines.push(`Fallen back to the core: the enemy in the room outmatches our fighters by ${Tuning.FALLBACK_RATIO} to 1 or more and nothing could be killed at the line. Fighters stay by the tower and spawn until that has not been so for ${Tuning.FALLBACK_HOLD} ticks.`);
    if (this.state.moreNow) lines.push(`${this.state.moreNow} ranged defenders more than the battle model asked for: with its number standing, nothing was hurt by more than its healing for ${Tuning.DEFENDERS_MORE_AFTER_TICKS} ticks at a time. Up to ${Tuning.DEFENDERS_MAX} defenders for each spawn.`);
    if (this.state.mark) lines.push(`Everyone in reach is firing on ${this.state.mark} to kill: together they do more than its healing.`);
    if (this.state.force && this.state.model) lines.push(`Fight played ahead: ${this.state.model}.`);
    if (this.state.force) lines.push(`Enemy force counted (seen here or next door in the last ${Tuning.SIEGE_MEMORY_TICKS} ticks): ${this.state.force}.`);
    const war = (this.state.war as string[] | undefined) ?? [];
    if (war.length > 0) {
      lines.push(
        `At war with ${war.join(", ")}: they attacked a room of ours within ${Tuning.WAR_MEMORY_TICKS} ticks. Ramparts are raised to ${Tuning.WAR_RAMPART_FACTOR} times their usual goal, storage keeps ${Tuning.WAR_STOCK_ENERGY} energy before upgrading gets any, and where the towers did not hold before and the ramparts are not yet at that goal, ${Tuning.WAR_GARRISON} defenders stand ready, made just before safe mode runs out. Behind finished ramparts defenders are ordered when a force is sighted.`,
      );
    }
    if (watched.length > 0) {
      lines.push(`Watching but not firing on: ${watched.join(", ")}. They have not committed a hostile act.`);
    }
    if ((this.state.fleeing as number) > 0) lines.push(`${this.state.fleeing} workers are stepping away from attackers.`);
    if ((this.state.braving as number) > 0) lines.push(`${this.state.braving} workers stay at work beside an armed enemy: the towers have nothing to shoot and can heal ${Tuning.WORK_UNDER_HEAL_MARGIN} times what it can deal to them.`);
    if (this.state.wanted) lines.push(`Asked Spawn ${this.roomName} for ${this.state.wanted} defenders (priority ${Tuning.SPAWN_PRIORITY_DEFENDER}).`);
    lines.push("Fires on: Invaders and Source Keepers always; a player only after they attack our creeps, structures or controller, or stage combat creeps here, and only in our own rooms.");
    lines.push(`Staging means ${Tuning.STAGING_MIN_CREEPS} or more combat creeps with ${Tuning.STAGING_MIN_ROLES} or more roles between them, each staying within ${Tuning.STAGING_AREA} tiles of one spot for ${Tuning.STAGING_TICKS} ticks.`);
    lines.push("A hostile act adds weight to the player's record and time wears it away. See players().");
    lines.push(`Towers: all shoot the attacker they hurt most after its healing, and none that would be healed in full or that stands within ${Tuning.TOWER_EDGE_MARGIN} tiles of the room's edge and can be healed (HEAL parts, a healer in the room, or seen to come back mended) unless the shot kills. Else they heal our creeps, else repair when above the fighting reserve.`);
    lines.push("Workers step away from armed attackers. Defenders are made at threat level 3 and while at war; they fight from the ramparts.");
    lines.push(`Safe mode: when a spawn, tower or storage is under half health with attackers present; when the towers cannot hold and an attacker is within ${Tuning.SAFE_MODE_CORE_RANGE} tiles of one; or when an enemy CLAIM creep comes within ${Tuning.SAFE_MODE_CLAIM_RANGE} tiles of the controller during an attack.`);
    return lines;
  }
}
