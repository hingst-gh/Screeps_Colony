import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Lifecycle } from "../../creeps/Lifecycle";
import { HunterPart, KeeperPlan } from "../../keepers/KeeperPlan";
import { KeeperWatch, LairState } from "../../keepers/KeeperWatch";
import { Intel } from "../../world/Intel";
import { Boosts } from "../../combat/Boosts";
import { Rules } from "../../conduct/Rules";
import { GuardPlan } from "../../defense/GuardPlan";
import { ColonyChild } from "./ColonyChild";

// Keeps the lairs clear in Source Keeper rooms the colony harvests.
//
// The outposts process decides whether a keeper room is worth working
// and runs its miners and haulers like any other remote source. This
// process adds the one thing such a room needs on top: a hunter that
// kills each keeper as it appears, so the miners can dig.
//
// One hunter per room. It waits at the lair whose keeper comes next,
// fights it, mends itself, and walks on. It does nothing while no
// keeper room is worked, which is the case until a colony can make a
// creep that beats a keeper (level 7).
export class KeeperProcess extends ColonyChild {
  static readonly TYPE = "keepers";
  // Hunter name -> tick its room went off the list while it stood there.
  private static dropped = new Map<string, number>();

  run(): void {
    const view = this.view;
    if (!view) return;
    const home = this.roomName;
    const sources = (this.colony.outposts?.sources ?? []).filter((s) => (Intel.of(s.room)?.lairs ?? 0) > 0);
    const rooms = [...new Set(sources.map((s) => s.room))];
    const lines: string[] = [];
    const capacity = view.room.energyCapacityAvailable;
    const calm = this.colony.threat < 2;

    for (const key of Object.keys(this.colony.spawn)) {
      if (key.startsWith("hunter:") && !(calm && rooms.some((r) => `hunter:${r}` === key))) ColonyStore.withdraw(home, key);
    }
    const hunters = ColonyStore.byRole(home, "hunter");
    for (const room of rooms) {
      const worked = sources.filter((s) => s.room === room);
      // The lairs to keep clear: those that guard a source we dig at.
      const visible = Game.rooms[room];
      const lairs = visible ? KeeperWatch.lairs(visible).filter((l) => l.guards && worked.some((s) => s.x === l.guards!.x && s.y === l.guards!.y)) : [];
      const count = Math.max(1, visible ? lairs.length : worked.length);
      const choice = KeeperPlan.hunter(capacity, count);
      if (!choice) {
        ColonyStore.withdraw(home, `hunter:${room}`);
        lines.push(`${room}: the spawn cannot make a creep that keeps ${count} lairs clear with ${capacity} energy.`);
        continue;
      }
      const distance = Math.min(...worked.map((s) => s.distance));
      const unsafe = Intel.unsafe(room) || worked.some((s) => (s.via ?? []).some((r) => Intel.unsafe(r)));
      // No hunter before the crews: while the outposts process holds
      // every miner for this room back (an extension comes first, or the
      // spawn has no time), a hunter would clear lairs for nobody.
      const crewed =
        worked.some((s) => this.colony.spawn[`rminer:${s.id}`] !== undefined) ||
        ColonyStore.byRole(home, "remoteMiner").some((c) => c.memory.out === room);
      if (!crewed) lines.push(`${room}: no miner is ordered for it yet, so no hunter is either.`);
      if (calm && !unsafe && crewed) {
        ColonyStore.request(home, {
          key: `hunter:${room}`,
          role: "hunter",
          kind: `hunter_${count}`,
          want: 1,
          priority: Tuning.SPAWN_PRIORITY_HUNTER,
          memory: { out: room },
          // Ordered early: the spawn often has to gather the energy for
          // so dear a body first, and a room without its hunter earns nothing.
          lead: Lifecycle.lead(choice.body, distance) + Tuning.KEEPER_HUNTER_LEAD_EXTRA,
          // A smaller body would lose the fight: the full one or none.
          fullOnly: true,
          by: this.label,
          reason: `killing the Source Keepers at the ${count} ${count === 1 ? "lair" : "lairs"} beside the sources we dig in ${room}`,
        });
      } else ColonyStore.withdraw(home, `hunter:${room}`);
      const mine = hunters.filter((h) => h.memory.out === room);
      const kills = ((this.state.kills as Record<string, number> | undefined) ?? {})[room] ?? 0;
      lines.push(
        `${room}: ${count} ${count === 1 ? "lair" : "lairs"} to keep clear for ${worked.length} ${worked.length === 1 ? "source" : "sources"}. The hunter is ${choice.body.length} parts for ${choice.cost} energy; it ${choice.close ? "fights hand to hand" : "shoots from 3 tiles and heals as it shoots"}, wins in about ${choice.duel.ticks} ticks and mends in ${choice.duel.mend}. ${mine.length} alive, ${kills} keepers killed.` +
          (unsafe ? " Armed Invaders were seen there or on the way, so the hunter waits at home with the crews." : "") +
          (calm ? "" : " The home room is under attack, so no hunter is ordered."),
      );
      if (visible) {
        for (const lair of lairs) {
          lines.push(`  lair at ${lair.x},${lair.y}: ${lair.keeper ? `keeper alive with ${lair.keeper.hits} hits` : `next keeper in ${lair.ticksToSpawn ?? "?"} ticks`}`);
        }
      }
    }

    for (const creep of hunters) this.direct(creep, rooms);
    const fights = this.state.fights as Record<string, boolean> | undefined;
    if (fights) for (const name of Object.keys(fights)) if (!Game.creeps[name]) delete fights[name];

    this.state.lines = lines;
    this.state.rooms = rooms.length;
    this.state.hunters = hunters.length;
  }

  // One hunter, one tick.
  private direct(creep: Creep, rooms: string[]): void {
    if (creep.spawning) return;
    const home = this.roomName;
    // Its room was given up: take another, or wait at home.
    if (!creep.memory.out || !rooms.includes(creep.memory.out)) {
      if (rooms.length > 0) creep.memory.out = rooms[0];
    }
    const goal = creep.memory.out;
    const hurt = creep.hits < creep.hitsMax;
    const heals = creep.body.some((p) => p.type === HEAL && p.hits > 0);
    const travel = (room: string, why: string, x?: number, y?: number): void => {
      if (hurt && heals) creep.heal(creep);
      if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== room) {
        creep.memory.task = { t: "travel", id: "", room, x, y, by: this.label, why };
      }
    };
    const sources = (this.colony.outposts?.sources ?? []).filter((s) => s.room === goal);
    // Invader creeps in its room: it clears them itself when it can, so
    // the crews are back in a few ticks and not when the Invaders die of
    // age. A group too strong for it sends it home with the crews.
    // (The room may be off the list for the moment: a raid takes it off.)
    if (goal && creep.pos.roomName === goal && (Intel.of(goal)?.lairs ?? 0) > 0 && this.repel(creep)) return;
    // Off the list but quiet, and the hunter is there: the room usually
    // comes back within a few ticks of a raid's end, so it waits a while
    // out of every keeper's reach before it walks home.
    if (goal && !rooms.includes(goal) && creep.pos.roomName === goal && !Intel.unsafe(goal)) {
      const since = KeeperProcess.dropped.get(creep.name) ?? Game.time;
      KeeperProcess.dropped.set(creep.name, since);
      if (Game.time - since <= Tuning.KEEPER_RELIST_WAIT_TICKS) {
        delete creep.memory.task;
        if (hurt && heals) creep.heal(creep);
        const keepers = KeeperWatch.lairs(creep.room).flatMap((l) => (l.keeper ? [l.keeper.pos] : []));
        const away = KeeperWatch.stepAway(creep, keepers, Tuning.KEEPER_CLEAR_RANGE);
        if (away) creep.move(away);
        return;
      }
    } else KeeperProcess.dropped.delete(creep.name);
    const unsafe = !goal || !rooms.includes(goal) || Intel.unsafe(goal) || sources.some((s) => (s.via ?? []).some((r) => Intel.unsafe(r)));
    if (unsafe) {
      if (creep.pos.roomName !== home) {
        const hub = this.colony.hub ?? this.view?.spawns[0]?.pos;
        travel(home, goal && rooms.includes(goal) ? `armed Invaders were seen in ${goal}` : "no keeper room is worked", hub?.x, hub?.y);
      } else if (hurt && heals) creep.heal(creep);
      return;
    }
    if (creep.pos.roomName !== goal) {
      const first = sources[0];
      travel(goal, `going to keep the lairs clear in ${goal}`, first?.x, first?.y);
      return;
    }

    // In its room. It moves by its own orders from here on.
    delete creep.memory.task;
    Intel.observe(creep.room);
    const lairs = KeeperWatch.lairs(creep.room).filter((l) => l.guards && sources.some((s) => s.x === l.guards!.x && s.y === l.guards!.y));
    for (const lair of lairs) this.count(lair, creep.pos.roomName, lair.keeper !== undefined);
    const body = creep.body.map((p) => p.type) as HunterPart[];
    const close = body.includes("attack");
    const live = (type: BodyPartConstant): boolean => creep.body.some((p) => p.type === type && p.hits > 0);
    const target = KeeperPlan.next(lairs.map((l) => ({ ...l, keeper: l.keeper !== undefined, state: l, range: KeeperWatch.range(creep.pos, l.keeper?.pos ?? l) })))?.state as LairState | undefined;
    if (!target) {
      if (hurt && heals) creep.heal(creep);
      return;
    }
    const keeper = target.keeper;
    if (!keeper) {
      // Nobody to fight: mend, and wait beside the lair that is next.
      if (hurt && heals) creep.heal(creep);
      else this.mendOthers(creep);
      const waitAt = close ? 1 : 3;
      const range = KeeperWatch.range(creep.pos, target);
      if (range > waitAt) creep.moveTo(new RoomPosition(target.x, target.y, creep.pos.roomName), { reusePath: 10, range: waitAt });
      return;
    }
    const range = creep.pos.getRangeTo(keeper);
    // Too hurt to win a fight not yet begun, or nearly dead in one:
    // stay out of its reach and mend first. A keeper does not follow.
    const fresh = keeper.hits >= keeper.hitsMax;
    if (heals && ((fresh && !KeeperPlan.fit(body, creep.hits, close)) || creep.hits < Tuning.KEEPER_HITS_MARGIN / 2)) {
      creep.heal(creep);
      const away = KeeperWatch.stepAway(creep, [keeper.pos], Tuning.KEEPER_CLEAR_RANGE);
      if (away) creep.move(away);
      return;
    }
    if (close) {
      if (range <= 1 && live(ATTACK)) creep.attack(keeper);
      else {
        if (hurt && heals) creep.heal(creep);
        if (range > 1) creep.moveTo(keeper, { reusePath: 3, range: 1 });
      }
      if (range <= 3 && live(RANGED_ATTACK)) creep.rangedAttack(keeper);
      return;
    }
    // Standing off: shoot from 3 tiles and heal in the same tick. A
    // keeper does not chase, so the distance is the hunter's to keep.
    if (hurt && heals) creep.heal(creep);
    if (range <= 3 && live(RANGED_ATTACK)) creep.rangedAttack(keeper);
    if (range > 3) creep.moveTo(keeper, { reusePath: 3, range: 3 });
    else if (range < 3) {
      const away = KeeperWatch.stepAway(creep, [keeper.pos], 3);
      if (away) creep.move(away);
    }
  }

  // Fight the Invader creeps in the hunter's room, if there are any and
  // it can win. True when it is fighting.
  private repel(creep: Creep): boolean {
    const raiders = creep.room.find(FIND_HOSTILE_CREEPS).filter((h) => h.owner.username === Rules.INVADER);
    const parts = (c: Creep, type: BodyPartConstant): number => Boosts.parts(c.body, type);
    const armed = raiders.filter((h) => parts(h, ATTACK) + parts(h, RANGED_ATTACK) + parts(h, HEAL) > 0);
    const fights = (this.state.fights as Record<string, boolean> | undefined) ?? {};
    // Seen empty of them, the room is safe again at once.
    Intel.observe(creep.room);
    if (armed.length === 0) {
      if (fights[creep.name] !== undefined) {
        if (fights[creep.name]) this.decide(`${creep.name} has cleared the Invader creeps out of ${creep.pos.roomName}`);
        delete fights[creep.name];
        this.state.fights = fights;
      }
      return false;
    }
    const group = { attack: 0, ranged: 0, heal: 0, hits: 0 };
    for (const h of armed) {
      group.attack += parts(h, ATTACK);
      group.ranged += parts(h, RANGED_ATTACK);
      group.heal += parts(h, HEAL);
      group.hits += h.hits;
    }
    const body = creep.body.map((p) => p.type);
    const room = creep.pos.roomName;
    // Decided once per group, at full strength or not at all: a fight
    // given up half way has only cost hits.
    if (fights[creep.name] === undefined || !fights[creep.name]) {
      const can = KeeperPlan.repels(body, group, creep.hits);
      if (fights[creep.name] !== can) this.decide(`${creep.name} ${can ? "takes on" : "leaves"} ${armed.length} Invader ${armed.length === 1 ? "creep" : "creeps"} in ${room} (${group.attack} ATTACK, ${group.ranged} RANGED_ATTACK, ${group.heal} HEAL parts at their boosted worth)${can ? "" : ": too strong for one hunter"}`);
      fights[creep.name] = can;
      this.state.fights = fights;
      if (!can) return false;
    }
    // Nearly dead after all: out, and mend at home.
    if (creep.hits < Tuning.KEEPER_HITS_MARGIN / 2) {
      fights[creep.name] = false;
      return false;
    }
    delete creep.memory.task;
    const live = (type: BodyPartConstant): boolean => creep.body.some((p) => p.type === type && p.hits > 0);
    const target = GuardPlan.pick(armed.map((h) => ({ creep: h, heal: parts(h, HEAL), range: creep.pos.getRangeTo(h) })))!.creep;
    const range = creep.pos.getRangeTo(target);
    const near = armed.filter((h) => creep.pos.getRangeTo(h) <= 3).length;
    if (live(ATTACK)) {
      if (range <= 1) creep.attack(target);
      else {
        if (creep.hits < creep.hitsMax && live(HEAL)) creep.heal(creep);
        creep.moveTo(target, { reusePath: 0, range: 1 });
      }
      if (range <= 3 && live(RANGED_ATTACK)) creep.rangedAttack(target);
      return true;
    }
    if (creep.hits < creep.hitsMax && live(HEAL)) creep.heal(creep);
    if (live(RANGED_ATTACK)) {
      if (near >= 3) creep.rangedMassAttack();
      else if (range <= 3) creep.rangedAttack(target);
    }
    // Keep 3 tiles from those that strike, and out of every keeper's reach.
    const keepers = KeeperWatch.lairs(creep.room).flatMap((l) => (l.keeper ? [l.keeper.pos] : []));
    const strikers = armed.filter((h) => parts(h, ATTACK) > 0 && creep.pos.getRangeTo(h) < 3).map((h) => h.pos);
    const tooNear = [...strikers, ...keepers.filter((k) => creep.pos.getRangeTo(k) <= 3)];
    if (tooNear.length > 0) {
      const away = KeeperWatch.stepAway(creep, [...strikers, ...keepers], 4);
      if (away) creep.move(away);
    } else if (range > 3) creep.moveTo(target, { reusePath: 0, range: 3 });
    return true;
  }

  // With nothing to fight and nothing of its own to mend, heal a hurt
  // creep of ours within reach.
  private mendOthers(creep: Creep): void {
    if (!creep.body.some((p) => p.type === HEAL && p.hits > 0)) return;
    const friend = creep.room
      .find(FIND_MY_CREEPS)
      .filter((c) => c.hits < c.hitsMax && creep.pos.getRangeTo(c) <= 3)
      .sort((a, b) => a.hits / a.hitsMax - b.hits / b.hitsMax)[0];
    if (!friend) return;
    if (creep.pos.getRangeTo(friend) <= 1) creep.heal(friend);
    else creep.rangedHeal(friend);
  }

  // Count a keeper as killed when one that was alive is gone.
  private count(lair: LairState, room: string, alive: boolean): void {
    const was = (this.state.alive as Record<string, boolean> | undefined) ?? {};
    if (was[lair.id] && !alive) {
      const kills = (this.state.kills as Record<string, number> | undefined) ?? {};
      kills[room] = (kills[room] ?? 0) + 1;
      this.state.kills = kills;
    }
    was[lair.id] = alive;
    this.state.alive = was;
  }

  override status(): string {
    const rooms = (this.state.rooms as number | undefined) ?? 0;
    return rooms === 0 ? "no keeper room worked" : `${rooms} keeper ${rooms === 1 ? "room" : "rooms"}, ${this.state.hunters ?? 0} hunters`;
  }

  explain(): string[] {
    const lines = (this.state.lines as string[] | undefined) ?? [];
    return [
      "Keeps the lairs clear in Source Keeper rooms this colony harvests: one hunter per room kills each keeper as it appears. Whether such a room is worked at all is decided in Outposts, by the same return as any remote source with the hunter's cost added.",
      "Miners and haulers there step back before a keeper appears and return when it is dead; that is done in Outposts.",
      ...(lines.length > 0 ? lines : ["No keeper room is worked. A colony needs 5,600 spawn energy (level 7) to make a hunter that wins, and the room has to pay with the hunter counted."]),
    ];
  }
}
