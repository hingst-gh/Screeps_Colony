import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Lifecycle } from "../../creeps/Lifecycle";
import { HunterPart, KeeperPlan } from "../../keepers/KeeperPlan";
import { KeeperWatch, LairState } from "../../keepers/KeeperWatch";
import { LairMineral } from "../../keepers/LairMineral";
import { Bodies } from "../../creeps/Bodies";
import { Mover } from "../../movement/Mover";
import { RemotePlan } from "../../outposts/RemotePlan";
import { Intel } from "../../world/Intel";
import { Boosts } from "../../combat/Boosts";
import { Rules } from "../../conduct/Rules";
import { GuardPlan } from "../../defense/GuardPlan";
import { ColonyChild } from "./ColonyChild";

// What is known of a keeper room's mineral, kept from the last look.
interface LairMineralNote {
  id: string;
  x: number;
  y: number;
  type: string;
  amount: number;
  ext: boolean; // an extractor stands on it
  dig?: boolean; // it is being dug: its lair is kept clear too
  why?: string; // why not
}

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
// creep that beats a keeper (level 7), or two that beat it together
// (level 6).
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
      const distance = Math.min(...worked.map((s) => s.distance));
      const mineral = this.mineral(room, visible, worked.length, distance, capacity);
      const spots: Array<{ x: number; y: number }> = mineral?.dig ? [...worked, mineral] : worked;
      const lairs = visible ? KeeperWatch.lairs(visible).filter((l) => l.guards && spots.some((s) => s.x === l.guards!.x && s.y === l.guards!.y)) : [];
      const count = Math.max(1, visible ? lairs.length : spots.length);
      const choice = KeeperPlan.hunter(capacity, count);
      if (!choice) {
        ColonyStore.withdraw(home, `hunter:${room}`);
        lines.push(`${room}: the spawn cannot make a creep that keeps ${count} lairs clear with ${capacity} energy.`);
        continue;
      }
      const unsafe = Intel.unsafe(room) || worked.some((s) => (s.via ?? []).some((r) => Intel.unsafe(r)));
      // No hunter before the crews: while the outposts process holds
      // every miner for this room back (an extension comes first, or the
      // spawn has no time), a hunter would clear lairs for nobody.
      const crewed =
        worked.some((s) => this.colony.spawn[`rminer:${s.id}`] !== undefined) ||
        ColonyStore.byRole(home, "remoteMiner").some((c) => c.memory.out === room);
      if (!crewed) lines.push(`${room}: no miner is ordered for it yet, so no hunter is either.`);
      ((this.state.kinds ??= {}) as Record<string, string>)[room] = `hunter_${count}`;
      if (calm && !unsafe && crewed) {
        ColonyStore.request(home, {
          key: `hunter:${room}`,
          role: "hunter",
          kind: `hunter_${count}`,
          want: choice.count,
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
        `${room}: ${count} ${count === 1 ? "lair" : "lairs"} to keep clear for ${worked.length} ${worked.length === 1 ? "source" : "sources"}. ${choice.count === 2 ? `Two hunters of ${choice.body.length} parts for ${choice.cost} energy each fight side by side (one creep of this spawn cannot win alone); they shoot from 3 tiles and heal whichever the keeper shoots, win` : `The hunter is ${choice.body.length} parts for ${choice.cost} energy; it ${choice.close ? "fights hand to hand" : "shoots from 3 tiles and heals as it shoots"}, wins`} in about ${choice.duel.ticks} ticks and ${choice.count === 2 ? "mend" : "mends"} in ${choice.duel.mend}. ${mine.length} alive, ${kills} keepers killed.` +
          (unsafe ? " Armed Invaders were seen there or on the way, so the hunter waits at home with the crews." : "") +
          (calm ? "" : " The home room is under attack, so no hunter is ordered."),
      );
      const digKey = `lairdig:${room}`;
      if (mineral) {
        // A miner for the mineral only while a hunter is there to clear its lair.
        if (mineral.dig && calm && !unsafe && mine.length > 0) {
          ColonyStore.request(home, {
            key: digKey,
            role: "lairDigger",
            kind: "mineralMiner",
            want: 1,
            priority: Tuning.SPAWN_PRIORITY_MINERAL,
            memory: { out: room },
            lead: 0,
            by: this.label,
            reason: `digging the ${mineral.type} in ${room}: ${mineral.amount} in the ground`,
          });
        } else ColonyStore.withdraw(home, digKey);
        lines.push(`  mineral ${mineral.type} at ${mineral.x},${mineral.y}, ${mineral.amount} in the ground: ${mineral.dig ? "dug by one miner that carries each load home itself; its lair is kept clear as well" : `not dug: ${mineral.why}`}.`);
        if (this.state[`mtold:${room}`] !== (mineral.why ?? "")) this.decide(mineral.dig ? `Digging the ${mineral.type} in ${room}` : `Not digging the ${mineral.type} in ${room}: ${mineral.why}`);
        this.state[`mtold:${room}`] = mineral.why ?? "";
      } else ColonyStore.withdraw(home, digKey);
      if (visible) {
        for (const lair of lairs) {
          lines.push(`  lair at ${lair.x},${lair.y}: ${lair.keeper ? `keeper alive with ${lair.keeper.hits} hits` : `next keeper in ${lair.ticksToSpawn ?? "?"} ticks`}`);
        }
      }
    }

    const notes = this.notes();
    for (const room of Object.keys(notes)) if (!rooms.includes(room)) delete notes[room];
    for (const key of Object.keys(this.colony.spawn)) {
      if (key.startsWith("lairdig:") && !rooms.some((r) => `lairdig:${r}` === key)) ColonyStore.withdraw(home, key);
    }
    // Count how much of the time Invaders keep the crews out, so the
    // forecast stops guessing. A room a raid took off the list still
    // counts while it stays unsafe.
    const raid = (this.state.raid ??= { w: 0, r: 0, rooms: {} }) as { w: number; r: number; rooms: Record<string, number> };
    for (const room of rooms) raid.rooms[room] = Game.time;
    for (const room of Object.keys(raid.rooms)) {
      const listed = rooms.includes(room);
      const unsafe = Intel.unsafe(room);
      if (!listed && (!unsafe || Game.time - raid.rooms[room] > Tuning.KEEPER_RAID_MEMORY_TICKS)) {
        delete raid.rooms[room];
        continue;
      }
      raid.w++;
      if (unsafe) raid.r++;
      if (unsafe) this.sortie(room, hunters, capacity, calm, lines);
    }
    const sorties = (this.state.sortie ??= {}) as Record<string, number>;
    for (const room of Object.keys(sorties)) if (!raid.rooms[room] || !Intel.unsafe(room)) delete sorties[room];
    const kinds = (this.state.kinds ??= {}) as Record<string, string>;
    for (const room of Object.keys(kinds)) if (!raid.rooms[room]) delete kinds[room];
    KeeperWatch.uptime.set(home, KeeperPlan.uptime(raid.w, raid.r));
    if (raid.w > 0) {
      lines.push(
        `Invaders kept the crews out for ${raid.r} of the ${raid.w} room-ticks counted (${Math.round((100 * raid.r) / raid.w)}%). ` +
          (raid.w < Tuning.KEEPER_RAID_MEASURE_TICKS
            ? `The forecast still assumes ${Math.round(100 * (1 - Tuning.KEEPER_RAID_UPTIME))}% until ${Tuning.KEEPER_RAID_MEASURE_TICKS} are counted.`
            : `The forecast uses ${Math.round(100 * (1 - KeeperPlan.uptime(raid.w, raid.r)))}%.`),
      );
    }
    for (const creep of hunters) this.direct(creep, rooms);
    for (const creep of ColonyStore.byRole(home, "lairDigger")) this.dig(creep, rooms);
    const fights = this.state.fights as Record<string, boolean> | undefined;
    if (fights) for (const name of Object.keys(fights)) if (!Game.creeps[name]) delete fights[name];

    this.state.lines = lines;
    this.state.rooms = rooms.length;
    this.state.hunters = hunters.length;
  }

  // One hunter, one tick.
  // Whether an Invader stronghold (a core above level 0) stands there.
  // One that is still deploying has no towers yet and does not count
  // until shortly before they appear: the room is worked till then.
  static fort(room: string): boolean {
    const intel = Intel.of(room);
    if (intel?.core !== true || (intel.coreLvl ?? 0) <= 0) return false;
    if (intel.coreUntil !== undefined && intel.coreUntil < Game.time) return false; // collapsed since the last look
    return intel.coreDeploy === undefined || intel.coreDeploy - Game.time <= Tuning.STRONGHOLD_DEPLOY_LEAVE_TICKS;
  }

  private direct(creep: Creep, rooms: string[]): void {
    if (creep.spawning) return;
    const home = this.roomName;
    // Its room was given up: take another, or wait at home.
    const raided = ((this.state.raid as { rooms?: Record<string, number> } | undefined)?.rooms ?? {}) as Record<string, number>;
    if (!creep.memory.out || (!rooms.includes(creep.memory.out) && raided[creep.memory.out] === undefined)) {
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
    // An Invader stronghold has towers: nothing a hunter takes on. It
    // leaves at once, and no hunters are sent while the stronghold stands.
    const fort = goal !== undefined && KeeperProcess.fort(goal);
    if (fort && this.state[`fort:${goal}`] === undefined) {
      this.state[`fort:${goal}`] = Game.time;
      this.decide(`An Invader stronghold stands in ${goal}: the hunters leave it until the stronghold is gone`);
    } else if (!fort && goal) delete this.state[`fort:${goal}`];
    if (!fort && goal && creep.pos.roomName === goal && (Intel.of(goal)?.lairs ?? 0) > 0 && this.repel(creep)) return;
    // Off the list but quiet, and the hunter is there: the room usually
    // comes back within a few ticks of a raid's end, so it waits a while
    // out of every keeper's reach before it walks home.
    if (goal && !fort && !rooms.includes(goal) && creep.pos.roomName === goal && !Intel.unsafe(goal)) {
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
    // Several hunters going in together against a group too strong for one.
    const together = goal !== undefined && ((this.state.sortie as Record<string, number> | undefined) ?? {})[goal] !== undefined && ((this.state.fights as Record<string, boolean> | undefined) ?? {})[creep.name] !== false;
    const unsafe = !goal || fort || (!rooms.includes(goal) && !together) || (Intel.unsafe(goal) && !together) || sources.some((s) => (s.via ?? []).some((r) => Intel.unsafe(r)));
    if (unsafe) {
      if (creep.pos.roomName !== home) {
        const hub = this.colony.hub ?? this.view?.spawns[0]?.pos;
        travel(home, goal && rooms.includes(goal) ? `armed Invaders were seen in ${goal}` : "no keeper room is worked", hub?.x, hub?.y);
      } else if (hurt && heals) creep.heal(creep);
      else {
        // Whole again at home: it counts for the next fight.
        const fights = this.state.fights as Record<string, boolean> | undefined;
        if (fights && fights[creep.name] === false) delete fights[creep.name];
      }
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
    const note = this.notes()[goal];
    const spots: Array<{ x: number; y: number }> = note?.dig ? [...sources, note] : sources;
    const lairs = KeeperWatch.lairs(creep.room).filter((l) => l.guards && spots.some((s) => s.x === l.guards!.x && s.y === l.guards!.y));
    for (const lair of lairs) this.count(lair, creep.pos.roomName, lair.keeper !== undefined);
    const body = creep.body.map((p) => p.type) as HunterPart[];
    const close = body.includes("attack");
    // A body that cannot win alone is half of a pair.
    if (!KeeperProcess.solo(body, close)) {
      this.pairUp(creep, lairs);
      return;
    }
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
        if (range > 1) creep.moveTo(keeper, { reusePath: 3, range: 1, maxRooms: 1 });
      }
      if (range <= 3 && live(RANGED_ATTACK)) creep.rangedAttack(keeper);
      return;
    }
    // Standing off: shoot from 3 tiles and heal in the same tick. A
    // keeper does not chase, so the distance is the hunter's to keep.
    if (hurt && heals) creep.heal(creep);
    if (range <= 3 && live(RANGED_ATTACK)) creep.rangedAttack(keeper);
    if (range > 3) creep.moveTo(keeper, { reusePath: 3, range: 3, maxRooms: 1 });
    else if (range < 3) {
      const away = KeeperWatch.stepAway(creep, [keeper.pos], 3);
      if (away) creep.move(away);
    }
  }

  // Whether one creep of this body beats a keeper by itself.
  private static solos = new Map<string, boolean>();
  private static solo(body: HunterPart[], close: boolean): boolean {
    const key = body.join();
    let known = KeeperProcess.solos.get(key);
    if (known === undefined) {
      const duel = KeeperPlan.duel(body, close);
      known = duel.wins && duel.left >= Tuning.KEEPER_HITS_MARGIN;
      KeeperProcess.solos.set(key, known);
    }
    return known;
  }

  // One hunter of a pair, one tick, in its room. The one whose name
  // comes first leads: it picks the lair and keeps 3 tiles from the
  // keeper. The other stays beside it, also 3 tiles from the keeper.
  // Both shoot, and both heal whichever of the two is hurt more. A
  // fight with a fresh keeper starts only when both are there and whole;
  // one alone keeps out of every keeper's reach and waits.
  private pairUp(creep: Creep, lairs: LairState[]): void {
    const room = creep.pos.roomName;
    const live = (type: BodyPartConstant): boolean => creep.body.some((p) => p.type === type && p.hits > 0);
    const keepers = KeeperWatch.lairs(creep.room).flatMap((l) => (l.keeper ? [{ x: l.keeper.pos.x, y: l.keeper.pos.y }] : []));
    // The two with the most life left are the pair. An older one whose
    // successors have both arrived steps back and leaves the fight to them.
    const ranked = ColonyStore.byRole(this.roomName, "hunter")
      .filter((h) => !h.spawning && h.memory.out === creep.memory.out && h.pos.roomName === room)
      .sort((a, b) => (b.ticksToLive ?? CREEP_LIFE_TIME) - (a.ticksToLive ?? CREEP_LIFE_TIME) || a.name.localeCompare(b.name));
    let team = ranked.slice(0, 2);
    // A newcomer first walks to its mate; until the two stand together
    // the old pair fights on, so nobody is left alone in a fight.
    let joining = false;
    if (ranked.length > 2 && team[0].pos.getRangeTo(team[1]) > 1) {
      const old = ranked.slice(-2);
      if (old.some((h) => h.name === creep.name)) team = old;
      else joining = true;
    }
    const paired = team.some((h) => h.name === creep.name);
    const mate = paired ? (team.find((h) => h.name !== creep.name) as Creep | undefined) : undefined;
    const share = (c: Creep): number => c.hits / c.hitsMax;
    let shot = false;
    const shoot = (keeper: Creep | undefined): void => {
      if (keeper && live(RANGED_ATTACK) && creep.pos.getRangeTo(keeper) <= 3) {
        creep.rangedAttack(keeper);
        shot = true;
      }
    };
    const mend = (): void => {
      if (!live(HEAL)) return;
      const patient = mate && share(mate) < share(creep) ? mate : creep;
      if (patient.hits >= patient.hitsMax) return;
      const range = creep.pos.getRangeTo(patient);
      if (range <= 1) creep.heal(patient);
      // Shooting and healing at a distance exclude each other.
      else if (range <= 3 && !shot) creep.rangedHeal(patient);
      else if (creep.hits < creep.hitsMax) creep.heal(creep);
    };
    const clear = (): void => {
      const away = KeeperWatch.stepAway(creep, keepers, Tuning.KEEPER_CLEAR_RANGE);
      if (away) creep.move(away);
      else if (creep.pos.x < 2 || creep.pos.x > 47 || creep.pos.y < 2 || creep.pos.y > 47) creep.moveTo(new RoomPosition(25, 25, room), { reusePath: 5, range: 20 });
    };
    if (!mate) {
      // Alone, or retired: out of every keeper's reach.
      mend();
      clear();
      return;
    }
    if (joining) {
      mend();
      if (keepers.some((k) => KeeperWatch.range(creep.pos, k) < 3)) clear();
      else if (creep.pos.getRangeTo(mate) > 1) creep.moveTo(mate, { reusePath: 0, range: 1 });
      return;
    }
    const lead = creep.name < mate.name;
    const leader = lead ? creep : mate;
    const target = KeeperPlan.next(lairs.map((l) => ({ ...l, keeper: l.keeper !== undefined, state: l, range: KeeperWatch.range(leader.pos, l.keeper?.pos ?? l) })))?.state as LairState | undefined;
    const keeper = target?.keeper;
    shoot(keeper);
    mend();
    if (!target) return;
    // Never nearer than shooting range to any live keeper, whatever the
    // walk in hand: a path to the mate may lead past one.
    if (keepers.some((k) => KeeperWatch.range(creep.pos, k) < 3)) {
      const away = KeeperWatch.stepAway(creep, keepers, 3);
      if (away) creep.move(away);
      return;
    }
    const together = creep.pos.getRangeTo(mate) <= 1;
    const whole = share(creep) >= Tuning.KEEPER_PAIR_READY && share(mate) >= Tuning.KEEPER_PAIR_READY;
    // Not into a fresh fight apart or hurt, and out of one when nearly dead.
    if (keeper && ((keeper.hits >= keeper.hitsMax && !(together && whole)) || share(creep) < Tuning.KEEPER_PAIR_FLEE)) {
      if (!together && creep.pos.getRangeTo(mate) > 1 && KeeperWatch.range(creep.pos, keeper.pos) >= Tuning.KEEPER_CLEAR_RANGE) creep.moveTo(mate, { reusePath: 0, range: 1 });
      else clear();
      return;
    }
    if (!lead) {
      // Beside the leader, and 3 tiles from the keeper where there is one.
      const spot = this.beside(creep, leader, keeper);
      if (spot) {
        if (spot.x !== creep.pos.x || spot.y !== creep.pos.y) creep.moveTo(new RoomPosition(spot.x, spot.y, room), { reusePath: 0, range: 0 });
      } else if (!together) creep.moveTo(leader, { reusePath: 0, range: 1 });
      return;
    }
    // The leader does not walk off without its mate.
    if (creep.pos.getRangeTo(mate) > 2) return;
    const goal = keeper?.pos ?? new RoomPosition(target.x, target.y, room);
    const range = KeeperWatch.range(creep.pos, goal);
    if (range > 3) creep.moveTo(goal, { reusePath: keeper ? 3 : 10, range: 3 });
    else if (range < 3 && keeper) {
      const away = KeeperWatch.stepAway(creep, [keeper.pos], 3);
      if (away) creep.move(away);
    }
  }

  // The free tile beside the leader that suits the follower: 3 tiles
  // from the keeper if one lives (never nearer), the nearest such tile.
  private beside(creep: Creep, leader: Creep, keeper: Creep | undefined): { x: number; y: number } | undefined {
    const terrain = Game.map.getRoomTerrain(creep.pos.roomName);
    const taken = new Set(creep.room.find(FIND_MY_CREEPS).filter((c) => c.name !== creep.name).map((c) => `${c.pos.x},${c.pos.y}`));
    let best: { x: number; y: number; score: number } | undefined;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        if (dx === 0 && dy === 0) continue;
        const x = leader.pos.x + dx;
        const y = leader.pos.y + dy;
        if (x < 1 || x > 48 || y < 1 || y > 48 || terrain.get(x, y) === TERRAIN_MASK_WALL || taken.has(`${x},${y}`)) continue;
        const toKeeper = keeper ? KeeperWatch.range({ x, y }, keeper.pos) : 3;
        if (toKeeper < 3) continue;
        // In range to shoot first, then the shortest walk.
        const score = (toKeeper === 3 ? 0 : 100) + KeeperWatch.range({ x, y }, creep.pos);
        if (!best || score < best.score) best = { x, y, score };
      }
    }
    return best;
  }

  private notes(): Record<string, LairMineralNote> {
    return (this.state.minerals ??= {}) as Record<string, LairMineralNote>;
  }

  // The mineral of a keeper room we harvest, and whether it is dug.
  // Looked at whenever the room is in view; decided here once a tick.
  private mineral(room: string, visible: Room | undefined, sources: number, distance: number, capacity: number): LairMineralNote | undefined {
    const notes = this.notes();
    if (visible) {
      const found = visible.find(FIND_MINERALS)[0];
      if (!found) delete notes[room];
      else {
        const ext = visible.find(FIND_STRUCTURES).some((s) => s.structureType === STRUCTURE_EXTRACTOR && s.pos.x === found.pos.x && s.pos.y === found.pos.y);
        notes[room] = { ...notes[room], id: found.id, x: found.pos.x, y: found.pos.y, type: found.mineralType, amount: found.mineralAmount, ext };
      }
    }
    const note = notes[room];
    if (!note) return undefined;
    const view = this.view!;
    const type = note.type as ResourceConstant;
    const hunter = KeeperPlan.hunter(capacity, sources + 1);
    const body = Bodies.build("mineralMiner", capacity);
    note.why = LairMineral.refusal({
      extractor: note.ext,
      amount: note.amount,
      stock: (view.storage?.store[type] ?? 0) + (view.room.terminal?.store[type] ?? 0),
      reserve: view.storage?.store[RESOURCE_ENERGY] ?? 0,
      store: view.storage !== undefined || view.room.terminal !== undefined,
      stage: this.stage,
      threat: this.colony.threat,
      hunter: hunter !== undefined,
      loads: hunter ? LairMineral.loads(body, distance, KeeperPlan.away(hunter.duel)) : 0,
    });
    note.dig = note.why === undefined;
    if (note.dig) delete note.why;
    return note;
  }

  // One mineral miner, one tick: walk to the mineral, fill up while its
  // keeper is dead, carry the load to storage, and go again.
  private dig(creep: Creep, rooms: string[]): void {
    if (creep.spawning) return;
    const home = this.roomName;
    const goal = creep.memory.out;
    const note = goal ? this.notes()[goal] : undefined;
    const used = creep.store.getUsedCapacity();
    const travel = (room: string, why: string, x?: number, y?: number): void => {
      if (creep.memory.task?.t !== "travel" || creep.memory.task.room !== room) creep.memory.task = { t: "travel", id: "", room, x, y, by: this.label, why };
    };
    const hub = this.colony.hub ?? this.view?.spawns[0]?.pos;
    const sources = (this.colony.outposts?.sources ?? []).filter((s) => s.room === goal);
    const distance = sources.length > 0 ? Math.min(...sources.map((s) => s.distance)) : 50;
    const body = creep.body.map((p) => p.type);
    const off = !goal || !note || !note.dig || !rooms.includes(goal) || Intel.unsafe(goal) || sources.some((s) => (s.via ?? []).some((r) => Intel.unsafe(r)));
    const step = LairMineral.step(
      { used, free: creep.store.getFreeCapacity(), work: body.filter((p) => p === WORK).length, ticksToLive: creep.ticksToLive ?? CREEP_LIFE_TIME },
      note?.amount ?? 0,
      RemotePlan.walk(distance, body, true),
    );
    if (step === "deliver" || (off && used > 0)) {
      if (creep.pos.roomName !== home) {
        travel(home, "carrying the mineral home", hub?.x, hub?.y);
        return;
      }
      delete creep.memory.task;
      const to = this.view?.storage ?? this.view?.room.terminal;
      if (!to) return;
      const resource = (Object.keys(creep.store) as ResourceConstant[]).find((r) => creep.store[r] > 0);
      if (resource && creep.transfer(to, resource) === ERR_NOT_IN_RANGE) Mover.go(creep, to, 1);
      return;
    }
    if (step === "retire" && !off) {
      this.decide(`${creep.name} is done: ${(note?.amount ?? 0) <= 0 ? "the mineral is dug out" : "too old for another load"}`);
      creep.memory.gone = "mineral done";
      creep.suicide();
      return;
    }
    if (off || !goal || !note) {
      // Nothing to dig for now: wait at home.
      if (creep.pos.roomName !== home) travel(home, "the mineral is not dug for now", hub?.x, hub?.y);
      return;
    }
    if (creep.pos.roomName !== goal) {
      travel(goal, `going to dig the ${note.type} in ${goal}`, note.x, note.y);
      return;
    }
    // In the room: clear of the keeper first, as the source miners are.
    const threats = KeeperWatch.threats(creep, note);
    if (threats) {
      const edge = creep.pos.x === 0 || creep.pos.x === 49 || creep.pos.y === 0 || creep.pos.y === 49;
      const away = KeeperWatch.stepAway(creep, threats);
      if (away || !edge) {
        delete creep.memory.task;
        if (away) creep.move(away);
        else if (KeeperWatch.range(creep.pos, note) > Tuning.KEEPER_CLEAR_RANGE + 1) Mover.go(creep, new RoomPosition(note.x, note.y, goal), Tuning.KEEPER_CLEAR_RANGE + 1, { maxRooms: 1 });
        return;
      }
    }
    delete creep.memory.task;
    // Its way across the room was planned while some keeper was dead:
    // never walk into the reach of one that lives now.
    const alive = KeeperWatch.lairs(creep.room).flatMap((l) => (l.keeper ? [{ x: l.keeper.pos.x, y: l.keeper.pos.y }] : []));
    const dodge = KeeperWatch.stepAway(creep, alive, Tuning.KEEPER_CLEAR_RANGE);
    if (dodge) {
      creep.move(dodge);
      return;
    }
    const mineral = creep.room.find(FIND_MINERALS).find((m) => m.id === note.id);
    if (!mineral) return;
    if (creep.pos.getRangeTo(mineral) > 1) Mover.go(creep, mineral, 1, { maxRooms: 1 });
    else creep.harvest(mineral);
  }

  // An Invader group in a keeper room that one hunter cannot clear:
  // work out how many it takes, order them, and send them in together
  // once that many are alive.
  private sortie(room: string, hunters: Creep[], capacity: number, calm: boolean, lines: string[]): void {
    const home = this.roomName;
    const intel = Intel.of(room);
    const sorties = (this.state.sortie ??= {}) as Record<string, number>;
    const kind = ((this.state.kinds ?? {}) as Record<string, string>)[room];
    const group = intel?.npc;
    if (KeeperProcess.fort(room)) {
      delete sorties[room];
      lines.push(`An Invader stronghold of level ${intel?.coreLvl} stands in ${room}: its towers are more than hunters take on, so the room is left until the stronghold is gone.`);
      return;
    }
    if (!intel || !intel.dnpc || !group || !kind) {
      delete sorties[room];
      return;
    }
    // Planned with the body the spawn makes now; an older, smaller
    // hunter still alive is not counted among them.
    const body = Bodies.build(kind as Parameters<typeof Bodies.build>[0], capacity) as BodyPartConstant[];
    const mine = hunters.filter((h) => h.memory.out === room && !h.spawning && h.body.length >= body.length);
    const need = body.length > 0 ? KeeperPlan.sortie(body, group) : 0;
    const what = `${group.n} Invader ${group.n === 1 ? "creep" : "creeps"} in ${room} (${group.attack} ATTACK, ${group.ranged} RANGED_ATTACK, ${group.heal} HEAL parts at their boosted worth)`;
    const reserve = this.view?.storage?.store[RESOURCE_ENERGY] ?? 0;
    if (need === 0 || !calm || reserve < Tuning.KEEPER_SORTIE_MIN_ENERGY) {
      delete sorties[room];
      lines.push(
        `${what}: ` +
          (need === 0
            ? `too strong for ${Tuning.KEEPER_SORTIE_MAX} hunters together, so the room waits until they die of age.`
            : !calm
              ? "no hunters are sent while the home room is under attack."
              : `storage holds ${reserve} energy, under the ${Tuning.KEEPER_SORTIE_MIN_ENERGY} kept before more hunters are made.`),
      );
      return;
    }
    if (need > 1 || mine.length === 0) {
      ColonyStore.request(home, {
        key: `hunter:${room}`,
        role: "hunter",
        kind: kind as Parameters<typeof Bodies.build>[0],
        // A smaller old hunter is alive but not one of them.
        want: need + hunters.filter((h) => h.memory.out === room && h.body.length < body.length).length,
        priority: Tuning.SPAWN_PRIORITY_HUNTER,
        memory: { out: room },
        fullOnly: true,
        by: this.label,
        reason: `clearing ${what}: ${need} ${need === 1 ? "hunter" : "hunters"} together`,
      });
    }
    if (mine.length >= need) {
      if (sorties[room] === undefined) this.decide(`${mine.length} ${mine.length === 1 ? "hunter goes" : "hunters go"} in together against ${what}`);
      sorties[room] = need;
    } else delete sorties[room];
    lines.push(`${what}: ${need} ${need === 1 ? "hunter" : "hunters"} together can clear them; ${mine.length} alive${mine.length >= need ? ", going in" : ", waiting at home for the rest"}.`);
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
    const room = creep.pos.roomName;
    // A pair is judged together.
    const side = [creep, ...ColonyStore.byRole(this.roomName, "hunter").filter((h) => h.name !== creep.name && !h.spawning && h.pos.roomName === room)];
    // Several are judged by the smallest of them: each has to stand the
    // whole group alone, and together they have to out-shoot its healing.
    const least = side.reduce((a, c) => (c.body.length < a.body.length ? c : a), creep).body.map((p) => p.type);
    const whole = side.every((c) => c.hits >= c.hitsMax * Tuning.KEEPER_PAIR_READY);
    // Decided once per group, at full strength or not at all: a fight
    // given up half way has only cost hits.
    if (fights[creep.name] === undefined || !fights[creep.name]) {
      // Too hurt to begin: a hunter that left nearly dead is not counted
      // back in on a companion's strength before it has mended.
      if (creep.hits < Tuning.KEEPER_HITS_MARGIN) {
        fights[creep.name] = false;
        this.state.fights = fights;
        return false;
      }
      const can = ((this.state.sortie as Record<string, number> | undefined) ?? {})[room] !== undefined || (side.length === 1 ? KeeperPlan.repels(least, group, creep.hits) : whole && KeeperPlan.sortie(least, group, side.length) > 0);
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
        creep.moveTo(target, { reusePath: 0, range: 1, maxRooms: 1 });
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
    } else if (range > 3) creep.moveTo(target, { reusePath: 0, range: 3, maxRooms: 1 });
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
      "Where the game has put an extractor on the room's mineral, one miner digs it and carries each load home itself, and the hunter keeps that lair clear as well.",
      ...(lines.length > 0 ? lines : ["No keeper room is worked. A colony needs 2,300 spawn energy (level 6) for a pair of hunters that win together, or level 7 for one that wins alone, and the room has to pay with the hunter counted."]),
    ];
  }
}
