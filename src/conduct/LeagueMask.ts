import { Tuning } from "../config/Tuning";

// RULE (the owner's): a room a league member uses is masked, not
// forgotten. Scouts keep their notes on it and its score stays; no
// energy is spent there on mining crews until the mask lifts, which it
// does by itself once they have really left.
//
// A league member uses a room when they own or have reserved it, when
// one of their diggers stands at a source, or when a worker, claimer or
// reservation of theirs was seen there within LEAGUE_WORK_MEMORY ticks,
// or fighters of theirs that stayed a while, within LEAGUE_GUARD_MEMORY:
// a miner that stood aside for an Invader, a reservation that ran out,
// or a crew that died and is being rebuilt do not make the room free.
export interface Mask {
  who: string[];
  until?: number; // the tick it lifts if they are not seen again; none while they hold the room
  why: string;
}

export class LeagueMask {
  static check(intel: RoomIntelMemory | undefined, allies: string[], now: number): Mask | undefined {
    if (!intel || allies.length === 0) return undefined;
    const holder = [intel.owner, intel.reserver].find((p): p is string => p !== undefined && allies.includes(p));
    if (holder) return { who: [holder], why: `${holder} ${intel.owner === holder ? "owns" : "has reserved"} it` };
    const digging = [...new Set(intel.sources.map((s) => s.p).filter((p): p is string => p !== undefined && allies.includes(p)))];
    if (digging.length > 0) return { who: digging, until: intel.at + Tuning.LEAGUE_WORK_MEMORY, why: `${digging.join(" and ")} ${digging.length === 1 ? "digs" : "dig"} there` };
    const lately = Object.entries(intel.seen ?? {}).filter(([player, tick]) => allies.includes(player) && now - tick <= Tuning.LEAGUE_WORK_MEMORY);
    if (lately.length === 0) {
      const guards = Object.entries(intel.post ?? {}).filter(([player, tick]) => allies.includes(player) && now - tick <= Tuning.LEAGUE_GUARD_MEMORY && tick - (intel.post0?.[player] ?? tick) >= Tuning.LEAGUE_GUARD_POSTED_TICKS);
      if (guards.length === 0) return undefined;
      const seen = Math.max(...guards.map(([, tick]) => tick));
      const names = guards.map(([player]) => player);
      return { who: names, until: seen + Tuning.LEAGUE_GUARD_MEMORY, why: `${names.join(" and ")} had fighters posted there ${now - seen} ticks ago` };
    }
    const last = Math.max(...lately.map(([, tick]) => tick));
    return { who: lately.map(([player]) => player), until: last + Tuning.LEAGUE_WORK_MEMORY, why: `${lately.map(([player]) => player).join(" and ")} worked there ${now - last} ticks ago` };
  }
}
