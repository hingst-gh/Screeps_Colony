import { Conduct } from "../../conduct/Conduct";
import { GameEvent, HostileActs, Party } from "../../conduct/HostileActs";
import { Tuning } from "../../config/Tuning";
import { TowerPlan } from "../../defense/TowerPlan";
import { Logger } from "../../kernel/Logger";
import { ColonyChild } from "./ColonyChild";

// Defends the room. It does three things each tick:
//   1. reads the room's event log for hostile acts and reports them to
//      Conduct, which is the only place a player becomes hostile;
//   2. directs towers: shoot creeps Conduct allows, else heal, else repair;
//   3. uses safe mode as a last resort.
//
// A stranger who has done nothing is never fired on, whatever they carry.
export class DefenseProcess extends ColonyChild {
  static readonly TYPE = "defense";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = view.room;
    const hostiles = view.hostiles;

    // The event log is only worth reading when someone else is here.
    if (hostiles.length > 0) this.readEvents(room);

    const allowed = hostiles.filter((h) => Conduct.mayTarget(h.owner.username));
    const watched = hostiles.length - allowed.length;
    this.colony.threat = allowed.length;

    const towers = view.towers;
    if (towers.length > 0) {
      const wounded = allowed.length === 0 ? view.myCreeps.filter((c) => c.hits < c.hitsMax) : [];
      const repairs =
        hostiles.length === 0
          ? view.structures.filter(
              (s) =>
                ((s.structureType === STRUCTURE_CONTAINER || s.structureType === STRUCTURE_ROAD) &&
                  s.hits < s.hitsMax * Tuning.REPAIR_BELOW) ||
                (s.structureType === STRUCTURE_RAMPART && s.my && s.hits < Tuning.RAMPART_MIN_HITS),
            )
          : [];
      const orders = TowerPlan.choose(
        towers.map((t) => ({ id: t.id, pos: t.pos, energy: t.store[RESOURCE_ENERGY] })),
        allowed,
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

    this.considerSafeMode(room, allowed.length > 0, [...view.spawns, ...towers]);

    const summary = `${allowed.length} hostile, ${watched} watched`;
    if (summary !== this.state.summary && hostiles.length > 0) {
      this.decide(
        `Now ${summary}: ${hostiles.map((h) => `${h.owner.username}'s ${h.name}`).join(", ")}`,
      );
    }
    this.state.summary = summary;
    this.state.towers = towers.length;
    this.state.watched = hostiles
      .filter((h) => !Conduct.mayTarget(h.owner.username))
      .map((h) => `${h.owner.username}'s ${h.name}`);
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
      Conduct.record(act.player, room.name, act.what);
      this.decide(`${act.player} ${act.what}. They are hostile for ${Tuning.HOSTILE_TICKS} ticks from now.`);
    }
  }

  // Safe mode makes the room untouchable for a while but is scarce: one
  // room at a time, a limited stock, a long cooldown. It is used only when
  // an attacker is present and a spawn or tower is already badly damaged.
  private considerSafeMode(room: Room, underAttack: boolean, vital: Structure[]): void {
    const controller = room.controller!;
    if (!underAttack || controller.safeMode || !controller.safeModeAvailable || controller.safeModeCooldown) return;
    const failing = vital.find((s) => s.hits < s.hitsMax * Tuning.SAFE_MODE_HEALTH);
    if (!failing) return;
    if (controller.activateSafeMode() === OK) {
      this.decide(`Safe mode activated: ${failing.structureType} is under half health with attackers present`);
      Logger.notify(`Safe mode activated in ${room.name}: a ${failing.structureType} was under half health with attackers present.`);
    }
  }

  override status(): string {
    return `${this.state.summary ?? "quiet"}, ${this.state.towers ?? 0} towers`;
  }

  explain(): string[] {
    const watched = (this.state.watched as string[] | undefined) ?? [];
    const lines = [`${this.state.towers ?? 0} towers. Right now: ${this.state.summary ?? "no visitors"}.`];
    if (watched.length > 0) {
      lines.push(`Watching but not firing on: ${watched.join(", ")}. They have not committed a hostile act.`);
    }
    lines.push("Fires on: Invaders and Source Keepers always; a player only after they attack our creeps, structures or controller.");
    lines.push(`A player stays hostile for ${Tuning.HOSTILE_TICKS} ticks after their latest act. See players().`);
    lines.push("Towers: shoot the allowed hostile nearest a tower, else heal our creeps, else repair when above the fighting reserve.");
    return lines;
  }
}
