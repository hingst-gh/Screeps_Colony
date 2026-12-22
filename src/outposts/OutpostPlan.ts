import { Tuning } from "../config/Tuning";

export interface Candidate {
  room: string;
  id: string;
  x: number;
  y: number;
  spots: number;
  capacity: number;
  distance: number;
  pays: boolean;
}

// Decides which neighbouring rooms a colony may harvest. Plain data in, a
// decision and its reason out.
export class OutpostPlan {
  // How many remote sources a colony should look for: the gap between the
  // income it aims for at its stage and what its own sources give.
  static wanted(stage: number, ownSources: number): number {
    const targets = Tuning.INCOME_TARGET_SOURCES;
    const target = targets[Math.min(stage, targets.length - 1)];
    const gap = Math.max(0, target - ownSources);
    return Math.min(Tuning.OUTPOST_SOURCES_MAX, Math.ceil(gap / Tuning.REMOTE_SOURCE_WORTH));
  }

  // Why a room may not be harvested, or nothing when it may.
  //   inUse: the colony already harvests there
  static refusal(intel: RoomIntelMemory | undefined, me: string, now: number, inUse: boolean): string | undefined {
    if (!intel) return "nobody has looked at it yet";
    // RULE: never work a room another player owns or has reserved.
    if (intel.owner && intel.owner !== me) return `${intel.owner} owns it`;
    if (now - intel.at > 2 * Tuning.SCOUT_REFRESH_TICKS) return `it was last seen ${now - intel.at} ticks ago`;
    if (intel.reserver && intel.reserver !== me) return `${intel.reserver} has reserved it`;
    if (intel.lairs > 0) return "it is a Source Keeper room, which the bot cannot work yet";
    if (intel.core) return "an Invader stronghold stands in it";
    if (intel.sources.length === 0) return "it has no sources";
    if (intel.danger !== undefined && intel.danger > now) return `armed enemies were seen there; left alone until tick ${intel.danger}`;
    // RULE: do not move in on a room where another player is already at
    // work. Once the colony harvests there, a newcomer is lived with.
    if (!inUse && intel.others.length > 0) return `${intel.others.join(" and ")} already ${intel.others.length === 1 ? "works" : "work"} there`;
    return undefined;
  }

  // Pick sources: the ones already in use stay as long as they qualify, so
  // harvesters are not sent back and forth; free places go to the nearest.
  static choose(candidates: Candidate[], wanted: number, current: string[]): Candidate[] {
    const usable = candidates.filter((c) => c.pays);
    const order = (a: Candidate, b: Candidate): number => a.distance - b.distance || a.id.localeCompare(b.id);
    const kept = usable.filter((c) => current.includes(c.id)).sort(order);
    const fresh = usable.filter((c) => !current.includes(c.id)).sort(order);
    return [...kept, ...fresh].slice(0, wanted);
  }
}
