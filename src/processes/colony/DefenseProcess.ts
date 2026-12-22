import { ColonyStore } from "../../colony/ColonyStore";
import { Conduct } from "../../conduct/Conduct";
import { GameEvent, HostileActs, Party } from "../../conduct/HostileActs";
import { Rules } from "../../conduct/Rules";
import { Tuning } from "../../config/Tuning";
import { Attacker, ThreatModel } from "../../defense/ThreatModel";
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
// A stranger who has done nothing is never fired on, whatever they carry.
// The owner is told once when armed strangers arrive.
export class DefenseProcess extends ColonyChild {
  static readonly TYPE = "defense";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = view.room;
    const visitors = view.hostiles;

    // The event log is only worth reading when someone else is here.
    if (visitors.length > 0) this.readEvents(room);

    this.watchForStaging(room, visitors);

    const allowed = visitors.filter((h) => Conduct.mayTarget(h.owner.username, room.name));
    const watched = visitors.filter((h) => !allowed.includes(h));
    const attackers = allowed.map((h) => DefenseProcess.attacker(h));
    const towers = view.towers;
    const threat = ThreatModel.assess(
      attackers,
      towers.map((t) => ({ pos: t.pos, energy: t.store[RESOURCE_ENERGY] })),
    );
    this.colony.threat = threat.level;

    this.alertOwner(room, watched);
    this.runTowers(view, attackers, visitors.length);
    this.runCivilians(view, allowed);
    this.runDefenders(view, allowed, threat.level >= 3 ? threat.dangerous : 0);
    this.considerSafeMode(room, threat.level >= 2, [...view.spawns, ...towers]);

    const summary = `${allowed.length} hostile, ${watched.length} watched`;
    if (summary !== this.state.summary && visitors.length > 0) {
      this.decide(`Now ${summary}: ${visitors.map((h) => `${h.owner.username}'s ${h.name}`).join(", ")}. ${threat.text}`);
    }
    this.state.summary = summary;
    this.state.threat = threat.level;
    this.state.threatText = threat.text;
    this.state.towers = towers.length;
    this.state.defenders = ColonyStore.byRole(this.roomName, "defender").length;
    this.state.watched = watched.map((h) => `${h.owner.username}'s ${h.name}`);
  }

  private static count(creep: Creep, type: BodyPartConstant): number {
    return creep.body.filter((p) => p.type === type && p.hits > 0).length;
  }

  private static attacker(h: Creep): Attacker {
    return {
      id: h.id,
      pos: h.pos,
      attack: DefenseProcess.count(h, "attack"),
      ranged: DefenseProcess.count(h, "ranged_attack"),
      work: DefenseProcess.count(h, "work"),
      heal: DefenseProcess.count(h, "heal"),
    };
  }

  private readEvents(room: Room): void {
    const resolve = (id: string): Party | null => {
      const object = Game.getObjectById(id as Id<_HasId>) as unknown as
        | { my?: boolean; owner?: { username: string }; structureType?: string }
        | null;
      if (!object) return null;
      const kind = object.structureType ?? "creep";
      // Roads and containers have no owner. In a room we own they are ours.
      if (object.my === undefined) return { mine: object.owner === undefined, kind };
      return { mine: object.my, owner: object.owner?.username, kind };
    };
    const acts = HostileActs.fromEvents(
      room.getEventLog() as unknown as GameEvent[],
      resolve,
      { attack: EVENT_ATTACK, attackController: EVENT_ATTACK_CONTROLLER, hitBack: EVENT_ATTACK_TYPE_HIT_BACK },
      true,
    );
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
      if (!Rules.stagingApplies(Conduct.stanceOf(player)) && !Conduct.wasHostile(player)) continue;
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

  private runTowers(view: RoomView, attackers: Attacker[], visitors: number): void {
    const towers = view.towers;
    if (towers.length === 0) return;
    const wounded = attackers.length === 0 ? view.myCreeps.filter((c) => c.hits < c.hitsMax) : [];
    const rampartGoal = Tuning.RAMPART_HITS[view.room.controller?.level ?? 0] ?? 0;
    const repairs =
      visitors === 0
        ? view.structures.filter(
            (s) =>
              ((s.structureType === STRUCTURE_CONTAINER || s.structureType === STRUCTURE_ROAD) &&
                s.hits < s.hitsMax * Tuning.REPAIR_BELOW) ||
              (s.structureType === STRUCTURE_RAMPART && s.my && s.hits < Math.min(rampartGoal, Tuning.RAMPART_URGENT_HITS)),
          )
        : [];
    const orders = TowerPlan.choose(
      towers.map((t) => ({ id: t.id, pos: t.pos, energy: t.store[RESOURCE_ENERGY] })),
      attackers,
      wounded,
      repairs,
    );
    for (const order of orders) {
      const tower = Game.getObjectById(order.tower as Id<StructureTower>);
      const target = Game.getObjectById(order.target as Id<_HasId>) as unknown;
      if (!tower || !target) continue;
      if (order.action === "attack") tower.attack(target as Creep);
      else if (order.action === "heal") tower.heal(target as Creep);
      else tower.repair(target as Structure);
    }
  }

  // Workers do not stand and die: one close to an attacker that can hurt
  // creeps drops what it is doing and steps away. It gets new work from
  // its own process as soon as it is clear.
  private runCivilians(view: RoomView, allowed: Creep[]): void {
    const fighters = allowed.filter((h) => DefenseProcess.count(h, "attack") + DefenseProcess.count(h, "ranged_attack") > 0);
    let fleeing = 0;
    if (fighters.length > 0) {
      for (const creep of ColonyStore.creeps(this.roomName)) {
        if (creep.spawning || creep.memory.role === "defender" || creep.room.name !== this.roomName) continue;
        const near = fighters.find((h) => creep.pos.getRangeTo(h) <= Tuning.FLEE_RANGE);
        if (!near) continue;
        fleeing++;
        if (creep.memory.task?.t === "flee" && creep.memory.task.id === near.id) continue;
        creep.memory.task = { t: "flee", id: near.id, by: this.label, why: `stepping away from ${near.owner.username}'s ${near.name}` };
      }
    }
    this.state.fleeing = fleeing;
  }

  // Defenders exist only while towers cannot hold the room alone. They
  // attack the nearest creep Conduct allows, in this room only, and wait
  // out of the way otherwise. They are not replaced once the threat is gone.
  private runDefenders(view: RoomView, allowed: Creep[], dangerous: number): void {
    const defenders = ColonyStore.byRole(this.roomName, "defender");
    if (dangerous > 0) {
      const want = Math.min(Tuning.DEFENDERS_MAX, Math.ceil(dangerous * Tuning.DEFENDERS_PER_ATTACKER));
      ColonyStore.request(this.roomName, {
        key: "defender",
        role: "defender",
        kind: "defender",
        want,
        priority: Tuning.SPAWN_PRIORITY_DEFENDER,
        by: this.label,
        reason: `${dangerous} dangerous attackers and the towers cannot hold alone`,
      });
      if (this.state.wanted !== want) this.decide(`Ordered ${want} defenders: ${dangerous} dangerous attackers and the towers cannot hold alone`);
      this.state.wanted = want;
    } else {
      delete this.state.wanted;
    }
    if (defenders.length === 0) return;

    const park = allowed.length === 0 ? this.parkingSpot(view) : undefined;
    for (const creep of defenders) {
      if (creep.spawning) continue;
      let nearest: Creep | undefined;
      for (const h of allowed) {
        if (!nearest || creep.pos.getRangeTo(h) < creep.pos.getRangeTo(nearest)) nearest = h;
      }
      if (nearest) {
        if (creep.memory.task?.t !== "attack" || creep.memory.task.id !== nearest.id) {
          creep.memory.task = { t: "attack", id: nearest.id, by: this.label, why: `attacking ${nearest.owner.username}'s ${nearest.name}` };
        }
      } else if (park && !creep.memory.task && creep.pos.getRangeTo(new RoomPosition(park.x, park.y, this.roomName)) > Tuning.PARKING_RANGE) {
        creep.memory.task = { t: "park", id: "", x: park.x, y: park.y, by: this.label, why: "no attackers, so waiting out of the way" };
      }
    }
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
  // room at a time, a limited stock, a long cooldown. It is used only when
  // an attacker that can do damage is present and a spawn or tower is
  // already badly hurt. Never for scouts or harmless visits.
  private considerSafeMode(room: Room, dangerPresent: boolean, vital: Structure[]): void {
    const controller = room.controller!;
    if (!dangerPresent || controller.safeMode || !controller.safeModeAvailable || controller.safeModeCooldown) return;
    const failing = vital.find((s) => s.hits < s.hitsMax * Tuning.SAFE_MODE_HEALTH);
    if (!failing) return;
    if (controller.activateSafeMode() === OK) {
      this.decide(`Safe mode activated: ${failing.structureType} is under half health with attackers present`);
      Logger.notify(`Safe mode activated in ${room.name}: a ${failing.structureType} was under half health with attackers present.`);
    }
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
    if (watched.length > 0) {
      lines.push(`Watching but not firing on: ${watched.join(", ")}. They have not committed a hostile act.`);
    }
    if ((this.state.fleeing as number) > 0) lines.push(`${this.state.fleeing} workers are stepping away from attackers.`);
    if (this.state.wanted) lines.push(`Asked Spawn ${this.roomName} for ${this.state.wanted} defenders (priority ${Tuning.SPAWN_PRIORITY_DEFENDER}).`);
    lines.push("Fires on: Invaders and Source Keepers always; a player only after they attack our creeps, structures or controller, or stage combat creeps here, and only in our own rooms.");
    lines.push(`Staging means ${Tuning.STAGING_MIN_CREEPS} or more combat creeps with ${Tuning.STAGING_MIN_ROLES} or more roles between them, each staying within ${Tuning.STAGING_AREA} tiles of one spot for ${Tuning.STAGING_TICKS} ticks.`);
    lines.push("A hostile act adds weight to the player's record and time wears it away. See players().");
    lines.push("Towers: all shoot the attacker they hurt most after its healing, else heal our creeps, else repair when above the fighting reserve.");
    lines.push("Workers step away from armed attackers. Defenders are made only at threat level 3. Safe mode only when a spawn or tower is under half health with dangerous attackers present.");
    return lines;
  }
}
