import { Conduct } from "../../conduct/Conduct";
import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Rules } from "../../conduct/Rules";
import { Intel } from "../../world/Intel";
import { ExpansionPlan } from "../../expansion/ExpansionPlan";
import { SafeRoute } from "../../world/SafeRoute";
import { Mover } from "../../movement/Mover";
import { WorldPos } from "../../world/WorldPos";
import { ExpansionProcess } from "../empire/ExpansionProcess";
import { ObserverProcess } from "./ObserverProcess";
import { ColonyChild } from "./ColonyChild";
import { DepositProcess } from "./DepositProcess";

// Keeps the colony's knowledge of the rooms next door fresh. While the
// colony is looking for sources to harvest, it sends one cheap creep (a
// single MOVE part, 50 energy) to look into each neighbouring room whose
// notes are missing or old.
export class ScoutProcess extends ColonyChild {
  static readonly TYPE = "scout";

  // Rooms that share an exit with the colony's room.
  static neighbours(home: string): string[] {
    const exits = Game.map.describeExits(home) as Record<string, string> | null;
    // Rooms walled off from ours (a novice or respawn zone border) have a
    // different status and cannot be entered.
    const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
    return Object.values(exits ?? {})
      .filter((name) => status(name) === status(home))
      .sort();
  }

  // Rooms beyond next door that a colony's Outposts process found
  // promising for remote sources: kept looked at like the rooms next door.
  private static watched = new Map<string, { at: number; rooms: string[] }>();

  static watch(home: string, rooms: string[]): void {
    ScoutProcess.watched.set(home, { at: Game.time, rooms });
  }

  // Rooms two steps away, through a neighbour our creeps may cross.
  static secondRing(home: string): string[] {
    const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
    const first = ScoutProcess.neighbours(home);
    const found = new Set<string>();
    for (const room of first) {
      if (!SafeRoute.passable(home, room)) continue;
      const exits = Game.map.describeExits(room) as Record<string, string> | null;
      for (const next of Object.values(exits ?? {})) if (next !== home && !first.includes(next) && status(next) === status(home)) found.add(next);
    }
    return [...found].sort();
  }

  private static reachKept = new Map<string, { at: number; rooms: string[] }>();

  static forget(): void {
    ScoutProcess.reachKept.clear();
    ScoutProcess.watched.clear();
  }

  // Every room within SWEEP_RANGE rooms that the game lets a creep walk
  // to: across exits, never over a zone wall. Whoever owns a room, it
  // is on the list: looking costs them nothing and us 50 energy.
  static sweepRooms(home: string): string[] {
    const kept = ScoutProcess.reachKept.get(home);
    if (kept && Game.time - kept.at < Tuning.SWEEP_LIST_TICKS) return kept.rooms;
    const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
    const exits = (room: string): string[] => Object.values((Game.map.describeExits(room) as Record<string, string> | null) ?? {});
    const rooms = [...ExpansionPlan.reach(home, Tuning.SWEEP_RANGE, exits, (name) => status(name) === status(home)).keys()].sort();
    ScoutProcess.reachKept.set(home, { at: Game.time, rooms });
    return rooms;
  }

  // How long a note on a room is good for before a scout looks again.
  //   near: a room the colony has a use for now; else one of the wide sweep
  // No room is left out for good. What differs is how often: a room
  // whose owner shoots scouts costs 50 energy a look, so it is looked
  // at seldom; a league member's room is safe and looked at often.
  static patience(name: string, intel: RoomIntelMemory | undefined, near: boolean, enemies: string[]): number {
    // A room the owner named to claim is looked at often until it is
    // ours: the day its owner is gone or its safe mode ends matters.
    if ((Memory.designated ?? []).includes(name)) {
      // Its owner lets it run down: more often as it nears neutral.
      if (intel?.owner && intel.lvl !== undefined && intel.down !== undefined) {
        // Always at the shortest interval: the timers only give the
        // latest tick. Seen live: the owner gave the room up a day
        // before it would have run down, and the note still named him.
        return Tuning.SCOUT_NAMED_LEAST_TICKS;
      }
      return Tuning.SCOUT_NAMED_TICKS;
    }
    const base = near ? Tuning.SCOUT_REFRESH_TICKS : Tuning.SWEEP_REFRESH_TICKS;
    if (!intel) return base;
    const holder = intel.owner ?? intel.reserver;
    const friend = intel.owner !== undefined && Conduct.stanceOf(intel.owner) === "cooperative";
    const risky = (intel.owner !== undefined && !friend) || (intel.danger !== undefined && !intel.dnpc) || (holder !== undefined && enemies.includes(holder));
    // A room the league agreed is ours, still owned by a player
    // outside it, is watched more closely: it is ours to claim the
    // day they are gone.
    const promised = intel.owner !== undefined && !Conduct.inLeague(intel.owner) && !enemies.includes(intel.owner) && Conduct.leaguers().length > 0 && (Memory.agreed ?? []).includes(name);
    const factor = promised ? Tuning.SCOUT_PROMISED_ROOM_FACTOR : risky ? Tuning.SCOUT_OWNED_ROOM_FACTOR : friend ? Tuning.SCOUT_ALLY_ROOM_FACTOR : 1;
    return Math.max(base, factor * Tuning.SCOUT_REFRESH_TICKS);
  }

  run(): void {
    if (!this.room) return;
    const home = this.roomName;
    // While the empire wants another room, scouts also look further out.
    // And, once the colony works deposits, into the highway rooms near it.
    const wider = [...ExpansionProcess.scoutRooms(home), ...DepositProcess.scoutRooms(home)];
    const remotes = (this.colony.outposts?.wanted ?? 0) > 0;
    const looking = remotes || wider.length > 0;
    // While remote sources are wanted: the corner rooms too, and any
    // room further off where a source could pay. A source there can
    // beat one next door, and only a room seen lately is used.
    const watched = ScoutProcess.watched.get(home);
    const beyond = remotes ? [...ScoutProcess.secondRing(home), ...(watched && Game.time - watched.at < 100 ? watched.rooms : [])] : [];
    const rooms = [...new Set([...ScoutProcess.neighbours(home), ...wider, ...beyond])].sort();
    const enemies = Conduct.atWar();
    // When a scout was last sent to each room. One that died on the way
    // left no note, and the room is not tried again at once.
    const tried = ((this.state.tried as Record<string, number> | undefined) ??= {});
    for (const name of Object.keys(tried)) if (Game.time - tried[name] > Tuning.SCOUT_OWNED_ROOM_FACTOR * Tuning.SWEEP_REFRESH_TICKS) delete tried[name];
    const due = (name: string, near: boolean): boolean => {
      if (Game.rooms[name]) return false; // being watched right now
      if (ObserverProcess.covers(name)) return false; // an observer keeps it looked at
      const intel = Intel.of(name);
      const last = Math.max(intel?.at ?? -Infinity, tried[name] ?? -Infinity);
      return Game.time - last > ScoutProcess.patience(name, intel, near, enemies);
    };
    const stale = rooms.filter((name) => due(name, true));
    // The wide sweep: every room within reach, looked at now and then.
    const level = this.room.controller?.level ?? 0;
    const sweeping = level >= Tuning.SWEEP_FROM_LEVEL && !this.colony.threat;
    const walkers = ColonyStore.byRole(home, "scout").filter((c) => !c.memory.req?.startsWith("lookout:") && !c.memory.req?.startsWith("check:"));
    // Going through the whole list is only needed when a scout wants
    // its next room, or now and then to see whether one should be made.
    const count = this.state.far as number | undefined;
    const check = count === undefined || Game.time % Tuning.SWEEP_CHECK_TICKS === 0 || walkers.some((c) => !c.spawning && !c.memory.task);
    const far = sweeping && check ? ScoutProcess.sweepRooms(home).filter((name) => !rooms.includes(name) && due(name, false)) : [];
    this.state.looking = looking;
    this.state.stale = stale;
    if (check || !sweeping) this.state.far = far.length;
    const farLeft = (this.state.far as number | undefined) ?? 0;

    if (looking && stale.length > 0) {
      ColonyStore.request(home, {
        // A scout already out on the wide sweep takes these rooms first;
        // a second one is not made beside it.
        key: walkers.some((c) => c.memory.req === "sweep") ? "sweep" : "scout",
        role: "scout",
        kind: "scout",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_SCOUT,
        by: this.label,
        reason: `nothing recent is known about ${stale.join(", ")}`,
      });
    } else if (farLeft > 0 && walkers.length === 0) {
      ColonyStore.request(home, {
        key: "sweep",
        role: "scout",
        kind: "scout",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_SWEEP,
        by: this.label,
        reason: `the wide sweep: ${farLeft} rooms within ${Tuning.SWEEP_RANGE} have not been seen for ${Tuning.SWEEP_REFRESH_TICKS} ticks or ever`,
      });
    }

    // At war, a lookout stands just inside each neighbouring room the
    // enemy holds without owning it, or keeps fighting creeps in: a
    // room is only seen while a creep of ours is there, and a force
    // that gathers next door unseen arrives without warning. One MOVE
    // part, 50 energy. It steps back over the border when something
    // armed comes near, and one that is shot is replaced after a pause.
    const lost = (this.state.lost as Record<string, number> | undefined) ?? {};
    const had = (this.state.had as string[] | undefined) ?? [];
    const watch =
      enemies.length === 0
        ? []
        : ScoutProcess.neighbours(home)
            .filter((name) => {
              const intel = Intel.of(name);
              if (!intel || intel.owner !== undefined) return false;
              const armed = intel.arm !== undefined && Game.time - intel.arm.at < Tuning.LOOKOUT_ARM_MEMORY;
              return (intel.reserver !== undefined && enemies.includes(intel.reserver)) || armed || intel.others.some((o) => enemies.includes(o));
            })
            .slice(0, Tuning.LOOKOUTS_MAX);
    const lookouts = ColonyStore.byRole(home, "scout").filter((c) => c.memory.req?.startsWith("lookout:"));
    const posted = lookouts.map((c) => c.memory.req!.slice(8));
    for (const name of had) if (!posted.includes(name)) lost[name] = Game.time;
    this.state.had = posted;
    this.state.lost = lost;
    this.state.watch = watch;
    for (const name of watch) {
      if (lost[name] !== undefined && Game.time - lost[name] < Tuning.LOOKOUT_RETRY_TICKS) continue;
      ColonyStore.request(home, {
        key: `lookout:${name}`,
        role: "scout",
        kind: "scout",
        want: 1,
        // Ahead of defenders: it costs 50 energy and 3 ticks, and what it
        // sees decides which defenders are worth making.
        priority: Tuning.SPAWN_PRIORITY_DEFENDER + 3,
        by: this.label,
        reason: `at war: keeping watch on ${name}, where the enemy gathers`,
      });
    }
    for (const scout of lookouts) {
      if (scout.spawning) continue;
      const post = scout.memory.req!.slice(8);
      if (!scout.room.controller?.my) Intel.observe(scout.room);
      if (scout.pos.roomName === post) {
        const near = scout.room
          .find(FIND_HOSTILE_CREEPS)
          .some((h) => h.body.some((b) => b.type === "attack" || b.type === "ranged_attack") && scout.pos.getRangeTo(h) <= Tuning.LOOKOUT_FLEE_RANGE);
        if (near) scout.memory.task = { t: "travel", id: "", room: home, by: this.label, why: `stepping back from armed creeps in ${post}` };
      } else if (!scout.memory.task) {
        scout.memory.task = { t: "travel", id: "", room: post, by: this.label, why: `keeping watch on ${post}` };
      }
    }

    this.checkClosed(home);

    const legs = ((this.state.legs as Record<string, { room: string; at: number }> | undefined) ??= {});
    for (const name of Object.keys(legs)) if (!Game.creeps[name]) delete legs[name];
    const me = Object.values(Game.spawns ?? {})[0]?.owner.username;
    for (const scout of walkers) {
      if (scout.spawning) continue;
      const here = scout.pos.roomName;
      // Note the room on walking in, then every so often while there:
      // a scout crosses many rooms and each is worth a line.
      const note = Intel.of(here);
      if (!scout.room.controller?.my && (!note || Game.time - note.at >= Tuning.INTEL_INTERVAL)) Intel.observe(scout.room);
      const leg = legs[scout.name];
      if (scout.memory.task) {
        // A room it cannot get into (walled in, or the way is shut) is
        // given up after a while, and another is tried.
        const allowed = Tuning.SCOUT_LEG_TICKS + Tuning.SCOUT_LEG_PER_ROOM * (leg ? WorldPos.roomsApart(home, leg.room) : 0);
        if (!leg || Game.time - leg.at <= allowed) continue;
        delete scout.memory.task;
      }
      // First a room the colony has a use for, the one not seen for
      // longest; then the nearest room of the wide sweep, so one scout
      // walks a round instead of crossing the map for each room.
      const going = Object.values(legs).map((l) => l.room);
      const free = (name: string): boolean => name !== here && !going.includes(name);
      const next =
        stale.filter(free).sort((a, b) => (Intel.of(a)?.at ?? 0) - (Intel.of(b)?.at ?? 0))[0] ??
        far.filter(free).sort((a, b) => WorldPos.roomsApart(here, a) - WorldPos.roomsApart(here, b) || (Intel.of(a)?.at ?? 0) - (Intel.of(b)?.at ?? 0))[0];
      if (!next) {
        delete legs[scout.name];
        // Nothing left to look at: it does not stand about in a room
        // somebody else holds, where it would be in their way.
        const holder = Intel.of(here)?.owner ?? Intel.of(here)?.reserver;
        if (here !== home && holder !== undefined && holder !== me) {
          scout.memory.task = { t: "travel", id: "", room: home, by: this.label, why: `nothing left to look at: leaving ${holder}'s room ${here}` };
        }
        continue;
      }
      legs[scout.name] = { room: next, at: Game.time };
      tried[next] = Game.time;
      scout.memory.task = { t: "travel", id: "", room: next, by: this.label, why: stale.includes(next) ? `looking at ${next}, not seen recently` : `the wide sweep: looking at ${next}` };
    }
  }

  // A room where the colony digs was closed because armed enemies were
  // seen. Nobody of ours is there now, so nothing would tell us it is
  // safe again. One scout (a single MOVE part) goes at once, ahead of
  // new harvesters: each closed tick costs income. Invader creeps do
  // not leave a room, so one look at the room itself is enough. A
  // player's raider may only have stepped over the border: then the
  // rooms next to it are looked at too. All seen clear: the room is
  // open again at once. Enemies seen: the scout keeps its distance,
  // and the round starts again when they are gone. A scout that is
  // shot counts as enemies seen. A room closed again soon after its
  // last closure gets two rounds, so a raider stepping in and out does
  // not send full crews back and forth.
  private checkClosed(home: string): void {
    const dug = ((this.state.dug as Record<string, number> | undefined) ??= {});
    for (const s of this.colony.outposts?.sources ?? []) for (const r of [s.room, ...(s.via ?? [])]) if (r !== home) dug[r] = Game.time;
    for (const r of Object.keys(dug)) if (Game.time - dug[r] > Tuning.CHECK_DUG_MEMORY) delete dug[r];
    const checks = ((this.state.checks as Record<string, { seen: Record<string, number>; round: number; had?: boolean; lost?: number; leg?: { room: string; at: number }; back?: number }> | undefined) ??= {});
    const shut = ((this.state.shut as Record<string, { n: number; at: number }> | undefined) ??= {});
    const closed = Object.keys(dug).filter((r) => Intel.unsafe(r)).sort();
    const scouts = ColonyStore.byRole(home, "scout").filter((c) => c.memory.req?.startsWith("check:"));
    for (const r of Object.keys(checks)) {
      if (closed.includes(r)) continue;
      // Open again by another road (a guard saw it clear, or the time ran out).
      delete checks[r];
      for (const c of scouts) if (c.memory.req === `check:${r}`) c.memory.req = "scout";
      this.decide(`${r} is open again: seen clear of armed enemies`);
    }
    const lines: string[] = [];
    const status = (name: string): string | undefined => Game.map.getRoomStatus?.(name)?.status;
    for (const r of closed) {
      if (!checks[r]) {
        const last = shut[r];
        shut[r] = { n: last && Game.time - last.at < Tuning.REMOTE_RAID_REPEAT_TICKS ? last.n + 1 : 1, at: Game.time };
        checks[r] = { seen: {}, round: 0 };
      }
      const check = checks[r];
      shut[r].at = Game.time;
      const rounds = shut[r].n >= 2 ? 2 : 1;
      const note = Intel.of(r);
      const scout = scouts.find((c) => c.memory.req === `check:${r}`);
      if (!scout) {
        if (check.had) {
          // It was sent and is gone: shot. Enemies are there.
          check.had = false;
          check.lost = Game.time;
          check.seen = {};
          check.round = 0;
          if (note) {
            note.danger = Math.max(note.danger ?? 0, Game.time + Tuning.REMOTE_AVOID_PLAYER_TICKS);
            delete note.dnpc;
          }
          this.decide(`The scout sent to see whether ${r} is clear was lost: enemies are still there`);
        }
        lines.push(`${r} is closed for armed enemies; a scout is ${check.lost !== undefined && Game.time - check.lost < Tuning.LOOKOUT_RETRY_TICKS ? "sent again shortly (the last was lost)" : "being made to see whether it is clear"}.`);
        if (check.lost !== undefined && Game.time - check.lost < Tuning.LOOKOUT_RETRY_TICKS) continue;
        ColonyStore.request(home, {
          key: `check:${r}`,
          role: "scout",
          kind: "scout",
          want: 1,
          // Ahead of new harvesters and of defenders: 50 energy, 3 ticks.
          priority: Tuning.SPAWN_PRIORITY_DEFENDER + 3,
          by: this.label,
          reason: `${r}, where we dig, is closed for armed enemies: looking whether it is clear`,
        });
        continue;
      }
      check.had = true;
      if (scout.spawning) continue;
      const list = note?.dnpc
        ? [r]
        : [r, ...Object.values((Game.map.describeExits(r) as Record<string, string> | null) ?? {}).filter((n) => n !== home && status(n) === status(home) && !Game.rooms[n]?.controller?.my).sort()];
      const here = scout.pos.roomName;
      if (!scout.room.controller?.my) Intel.observe(scout.room);
      if (list.includes(here)) {
        // In the room itself Invaders count too; next door only a
        // hostile player's fighters, who can cross the border.
        const armed = scout.room.find(FIND_HOSTILE_CREEPS).filter((h) => {
          if (!h.body.some((b) => b.type === "attack" || b.type === "ranged_attack")) return false;
          const owner = h.owner.username;
          return Rules.isNpcEnemy(owner) ? here === r : Conduct.isHostile(owner);
        });
        if (armed.length > 0) {
          check.seen = {};
          check.round = 0;
          delete check.leg;
          lines.push(`${r} stays closed: the scout sees ${armed.length} armed ${armed.length === 1 ? "creep" : "creeps"} in ${here}.`);
          if (armed.some((h) => scout.pos.getRangeTo(h) <= Tuning.LOOKOUT_FLEE_RANGE)) {
            scout.memory.task = { t: "travel", id: "", room: home, by: this.label, why: `stepping back from armed creeps in ${here}` };
            // RULE: having stepped back, it waits at home before it
            // looks again. Seen live: an Invader stood four tiles from
            // the border; the scout stepped in, saw it, stepped back,
            // and was sent straight in again, every other tick for as
            // long as the Invader lived. Invaders die at a known tick,
            // so it waits for that; for a player's creeps, a set time.
            const gone = armed.every((h) => Rules.isNpcEnemy(h.owner.username)) ? Math.max(...armed.map((h) => h.ticksToLive ?? 0)) + 1 : Infinity;
            check.back = Game.time + Math.max(Tuning.CHECK_BACK_MIN_TICKS, Math.min(gone, Tuning.LOOKOUT_RETRY_TICKS));
          }
          continue;
        }
        check.seen[here] = Game.time;
      }
      if (check.back !== undefined) {
        if (Game.time < check.back && !list.includes(here)) {
          lines.push(`${r} stays closed: the scout stepped back from armed creeps there and looks again in ${check.back - Game.time} ticks.`);
          // Off the border tile, or the game carries it over again.
          if (!scout.memory.task && (scout.pos.x === 0 || scout.pos.x === 49 || scout.pos.y === 0 || scout.pos.y === 49)) Mover.go(scout, new RoomPosition(25, 25, here), 20);
          continue;
        }
        if (Game.time >= check.back) delete check.back;
      }
      // A room it cannot get into does not hold the reopening up.
      if (check.leg && check.seen[check.leg.room] === undefined && Game.time - check.leg.at > Tuning.SCOUT_LEG_TICKS) check.seen[check.leg.room] = Game.time;
      let next = list.find((n) => check.seen[n] === undefined);
      if (!next) {
        check.round++;
        if (check.round >= rounds) {
          if (note) {
            delete note.danger;
            delete note.dnpc;
          }
          delete checks[r];
          scout.memory.req = "scout";
          delete scout.memory.task;
          this.decide(`${r} is open again: a scout saw it${list.length > 1 ? ` and ${list.length - 1} rooms next to it` : ""} clear of armed enemies${rounds > 1 ? ", twice round" : ""}`);
          continue;
        }
        check.seen = {};
        next = list.find((n) => n !== here) ?? list[0];
      }
      lines.push(`${r} is closed for armed enemies; a scout is looking at ${list.join(", ")} (${Object.keys(check.seen).length} of ${list.length} seen clear${rounds > 1 ? `, round ${check.round + 1} of 2` : ""}).`);
      if (!check.leg || check.leg.room !== next) check.leg = { room: next, at: Game.time };
      if (scout.memory.task?.room !== next && here !== next) scout.memory.task = { t: "travel", id: "", room: next, by: this.label, why: `looking whether ${next} is clear, so ${r} can be used again` };
      else if (here === next && !scout.memory.task) delete check.leg;
    }
    this.state.checking = lines;
  }

  override status(): string {
    const stale = (this.state.stale as string[] | undefined) ?? [];
    const far = (this.state.far as number | undefined) ?? 0;
    const sweep = far > 0 ? `${far} rooms of the wide sweep to look at` : "";
    if (!this.state.looking) return sweep || "not needed";
    return [stale.length > 0 ? `${stale.length} rooms to look at` : "neighbours known", sweep].filter((p) => p !== "").join(", ");
  }

  explain(): string[] {
    const stale = (this.state.stale as string[] | undefined) ?? [];
    const watch = (this.state.watch as string[] | undefined) ?? [];
    const far = (this.state.far as number | undefined) ?? 0;
    const lines: string[] = [...((this.state.checking as string[] | undefined) ?? [])];
    if (watch.length > 0) lines.push(`At war: a lookout of one MOVE part is kept in ${watch.join(", ")}, so a force gathering there is seen before it arrives.`);
    if (this.state.looking) {
      lines.push(
        `Looks into the rooms the colony has a use for when their notes are missing or older than ${Tuning.SCOUT_REFRESH_TICKS} ticks, with one creep of a single MOVE part.`,
        stale.length > 0 ? `Still to look at: ${stale.join(", ")}.` : "Every such room has been seen recently.",
      );
    } else {
      lines.push("The colony is not looking for sources or a new room right now, so no scout is kept for the rooms next door.");
    }
    lines.push(
      `The wide sweep: from controller level ${Tuning.SWEEP_FROM_LEVEL}, one scout walks every room within ${Tuning.SWEEP_RANGE} rooms that the game lets us into, each again after ${Tuning.SWEEP_REFRESH_TICKS} ticks. No room is left out: a league member's room is crossed and looked at, another player's room is looked at from just inside the door, ${Tuning.SCOUT_OWNED_ROOM_FACTOR * Tuning.SCOUT_REFRESH_TICKS} ticks apart, since their towers may shoot the scout.`,
      far > 0 ? `${far} rooms of the sweep are waiting for a look.` : "Every room of the sweep has been seen recently, or the colony is too young or under threat.",
      'What is known about each room and player: explain("Intel").',
    );
    return lines;
  }
}
