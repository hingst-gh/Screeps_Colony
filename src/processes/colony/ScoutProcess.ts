import { Conduct } from "../../conduct/Conduct";
import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Intel } from "../../world/Intel";
import { ExpansionProcess } from "../empire/ExpansionProcess";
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

  run(): void {
    if (!this.room) return;
    const home = this.roomName;
    // While the empire wants another room, scouts also look further out.
    // And, once the colony works deposits, into the highway rooms near it.
    const wider = [...ExpansionProcess.scoutRooms(home), ...DepositProcess.scoutRooms(home)];
    const looking = (this.colony.outposts?.wanted ?? 0) > 0 || wider.length > 0;
    const rooms = [...new Set([...ScoutProcess.neighbours(home), ...wider])].sort();
    const enemies = Conduct.atWar();
    const stale = rooms.filter((name) => {
      if (Game.rooms[name]) return false; // being watched right now
      const intel = Intel.of(name);
      if (!intel) return true;
      // A room another player owns is looked at far less often: walking
      // into someone's home again and again is neither polite nor safe.
      // The same goes for a room where a player's armed creeps were met,
      // or that a player at war with us holds: a scout sent there dies.
      if (Intel.unsafe(name)) return false;
      const holder = intel.owner ?? intel.reserver;
      const risky = intel.owner !== undefined || (intel.danger !== undefined && !intel.dnpc) || (holder !== undefined && enemies.includes(holder));
      // A room the league agreed is ours, still owned by a player
      // outside it, is watched more closely: it is ours to claim the
      // day they are gone.
      const promised = intel.owner !== undefined && !Conduct.inLeague(intel.owner) && !enemies.includes(intel.owner) && Conduct.leaguers().length > 0 && (Memory.agreed ?? []).includes(name);
      const patience = (promised ? Tuning.SCOUT_PROMISED_ROOM_FACTOR : risky ? Tuning.SCOUT_OWNED_ROOM_FACTOR : 1) * Tuning.SCOUT_REFRESH_TICKS;
      return Game.time - intel.at > patience;
    });
    this.state.looking = looking;
    this.state.stale = stale;

    if (looking && stale.length > 0) {
      ColonyStore.request(home, {
        key: "scout",
        role: "scout",
        kind: "scout",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_SCOUT,
        by: this.label,
        reason: `nothing recent is known about ${stale.join(", ")}`,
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

    for (const scout of ColonyStore.byRole(home, "scout")) {
      if (scout.spawning || scout.memory.req?.startsWith("lookout:")) continue;
      if (!scout.room.controller?.my) Intel.observe(scout.room);
      if (scout.memory.task) continue;
      // The room not seen for longest, never the one it is standing in.
      const next = stale
        .filter((name) => name !== scout.pos.roomName)
        .sort((a, b) => (Intel.of(a)?.at ?? 0) - (Intel.of(b)?.at ?? 0))[0];
      if (!next) continue;
      scout.memory.task = { t: "travel", id: "", room: next, by: this.label, why: `looking at ${next}, not seen recently` };
    }
  }

  override status(): string {
    const stale = (this.state.stale as string[] | undefined) ?? [];
    if (!this.state.looking) return "not needed";
    return stale.length > 0 ? `${stale.length} rooms to look at` : "neighbours known";
  }

  explain(): string[] {
    const stale = (this.state.stale as string[] | undefined) ?? [];
    const watch = (this.state.watch as string[] | undefined) ?? [];
    if (watch.length > 0 && !this.state.looking) return [`At war: a lookout of one MOVE part is kept in ${watch.join(", ")}, so a force gathering there is seen before it arrives.`];
    if (!this.state.looking) return ["The colony is not looking for sources in other rooms, so no scout is kept."];
    return [
      `Looks into neighbouring rooms whose notes are missing or older than ${Tuning.SCOUT_REFRESH_TICKS} ticks, with one creep of a single MOVE part.`,
      stale.length > 0 ? `Still to look at: ${stale.join(", ")}.` : "Every neighbouring room has been seen recently.",
      'What is known about each room: explain("Intel").',
    ];
  }
}
