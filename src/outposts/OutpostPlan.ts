import { LeagueMask } from "../conduct/LeagueMask";
import { Tuning } from "../config/Tuning";

export interface Candidate {
  room: string;
  id: string;
  x: number;
  y: number;
  spots: number;
  capacity: number;
  distance: number;
  swamp?: number; // tiles of the route that are swamp with no road
  shared?: string; // another player digs at it too; capacity is then our part
  via?: string[]; // rooms walked through on the way there
  pays: boolean;
  // Forecast net return on whichever is scarce: energy gained per energy
  // spent, or net energy per tick of spawn time. Higher is better.
  score?: number;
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

  // RULE: from stage 2 the income target is only a floor. A colony looks
  // for as many remote sources as its spawn has time to crew and the
  // account has CPU to run; whether each one pays is decided source by
  // source as before.
  //   base: what the income target asks for
  //   held: sources worked now (spawn time never drops one of those:
  //     the crews are simply not replaced when time runs short)
  //   timeSlots: crews of a usual size the spawn's free time carries
  //   cpuSlots: sources the free CPU carries, when it has been measured
  // Have the remote sources worked so far earned their keep? The books
  // (the spawn ledger, about 2,000 ticks) say what their crews cost and
  // what they brought home. Too short a record, or hardly anything
  // spent, proves nothing either way and counts as yes. Otherwise they
  // must at least have brought home what they cost before the colony
  // looks for more: a forecast that does not come true (raids, a long
  // way round, creeps in each other's way) is not doubled down on.
  static proven(spent: number, got: number, ticks: number): boolean {
    if (ticks < Tuning.REMOTE_PROOF_TICKS || spent < Tuning.REMOTE_PROOF_SPENT) return true;
    return got >= spent;
  }

  static wantedBy(base: number, held: number, timeSlots: number, cpuSlots: number | undefined, most: number = Tuning.OUTPOST_SOURCES_MAX): number {
    let n = Math.max(base, held, Math.floor(timeSlots));
    if (cpuSlots !== undefined) n = Math.max(base, Math.min(n, Math.floor(cpuSlots)));
    return Math.max(0, Math.min(most, n));
  }

  // How many remote crews the spawn's time carries.
  //   free: share of the spawn's time not taken by the room's own creeps
  //   remotes: share the crews of the sources held take now
  //   usual: share of a crew of the usual size
  // A crew is counted at the average of those the colony has, never
  // under half the usual size; with none held, at the usual size.
  static crewSlots(free: number, remotes: number, held: number, usual: number): number {
    const each = held > 0 ? Math.max(remotes / held, usual / 2) : usual;
    if (each <= 0) return 0;
    return Math.min(free / each, held + (free - remotes) / each);
  }

  // The same count, held back from growing on a moment's reading: one
  // more than the income target and the sources held ask for is only
  // wanted once the spawn's free time has carried it since `since` for
  // `steady` ticks. Returns the tick the wait began, to be kept, or
  // nothing when no more is carried.
  static wantedSteady(
    base: number,
    held: number,
    timeSlots: number,
    cpuSlots: number | undefined,
    since: number | undefined,
    now: number,
    steady: number = Tuning.REMOTE_MORE_STEADY_TICKS,
  ): { wanted: number; since?: number; waited?: number } {
    const most = OutpostPlan.wantedBy(base, held, timeSlots, cpuSlots);
    const floor = OutpostPlan.wantedBy(base, held, 0, cpuSlots);
    if (most <= floor) return { wanted: floor };
    const from = since ?? now;
    return now - from >= steady ? { wanted: most, since: from } : { wanted: floor, since: from, waited: now - from };
  }

  // Why a room may not be harvested, or nothing when it may.
  //   inUse: the colony already harvests there
  //   enemies: players at war with us or hostile now
  //   league: the owner's allies, and whether this room is one agreed as ours
  //   keeper: for a Source Keeper room: true when the colony can make a
  //     hunter that keeps its lairs clear, otherwise why it cannot
  static refusal(intel: RoomIntelMemory | undefined, me: string, now: number, inUse: boolean, enemies: string[] = [], league?: { allies: string[]; agreed: boolean; shared?: boolean }, keeper?: true | string): string | undefined {
    if (!intel) return "nobody has looked at it yet";
    // RULE: if an ally fights back, hold off for a while. No answer in
    // kind, and they stay an ally.
    if (intel.back !== undefined && intel.back > now) return `an ally attacked our creeps there; we stay out until tick ${intel.back}`;
    // RULE: outside the rooms agreed as ours, a room an ally works in
    // is left to them, also when we were there first. Inside the agreed
    // rooms we work around them: the source is shared.
    if (league && !league.agreed) {
      // One check for every use of a league member's room
      // (conduct/LeagueMask.ts). A room we already work beside them (a
      // shared room the owner settled with the league) is given up only
      // for their digger at the very source.
      const mask = LeagueMask.check(intel, league.allies, now);
      const atSource = intel.sources.some((s) => s.p !== undefined && league.allies.includes(s.p));
      // The same holds for a room the owner settled as shared with the
      // league (console: share), whether we work it at the moment or not.
      if (mask && ((!inUse && !league.shared) || atSource)) {
        return `masked for our ally ${mask.who.join(" and ")}: ${mask.why}, and it is not one of the rooms agreed as ours${mask.until !== undefined ? ` (lifts at tick ${mask.until} if they are not seen again)` : ""}`;
      }
    }
    // RULE: never work a room another player owns or has reserved.
    if (intel.owner && intel.owner !== me) return `${intel.owner} owns it`;
    if (intel.owner === me) return "it is one of our own colonies";
    if (now - intel.at > 2 * Tuning.SCOUT_REFRESH_TICKS) return `it was last seen ${now - intel.at} ticks ago`;
    if (intel.reserver && intel.reserver !== me) return `${intel.reserver} has reserved it`;
    if (intel.lairs > 0 && keeper !== true) return keeper ?? "it is a Source Keeper room, and no hunter is planned for it";
    // A stronghold still deploying has no towers yet, and one whose
    // collapse tick has passed is gone, whatever the old note says.
    const harmless = (intel.coreLvl ?? 0) > 0 && ((intel.coreDeploy !== undefined && intel.coreDeploy - now > Tuning.STRONGHOLD_DEPLOY_LEAVE_TICKS) || (intel.coreUntil !== undefined && intel.coreUntil < now));
    if (intel.core && !harmless) return intel.coreLvl === 0 ? "an Invader core stands in it and holds its controller; a guard is sent to destroy it" : "an Invader stronghold stands in it";
    if (intel.sources.length === 0) return "it has no sources";
    // A room we work that is closed for Invaders only keeps its place:
    // they are gone within a few hundred ticks, its crew waits next
    // door, and no new crew is ordered for it meanwhile. Taken off the
    // list, its place went to the next source at once, however poor,
    // with a whole new crew. (Seen live: W29S23, 63 tiles and 2.7 times
    // its cost, closed for one Invader, and its colony took a source
    // 103 tiles off at 1.2 with five haulers in its stead.)
    const passing = inUse && intel.dnpc === true;
    if (intel.danger !== undefined && intel.danger > now && !passing) return `armed enemies were seen there; left alone until tick ${intel.danger}`;
    // RULE: a room another player works without having reserved it is
    // shared, not given up: on a crowded map there is no other way to
    // grow. Only a player who has attacked us keeps the bot from moving
    // in. A reserved room cannot be dug in at all (the game refuses).
    const foes = intel.others.filter((p) => enemies.includes(p));
    if (!inUse && foes.length > 0) return `${foes.join(" and ")}, who attacked us, ${foes.length === 1 ? "works" : "work"} there`;
    return undefined;
  }

  // A shared source gives each side what its diggers can take: our part
  // of its energy is our WORK parts over everybody's, and from that the
  // gift to the other player comes off.
  //   theirs: WORK parts another player has beside the source
  static ourCapacity(capacity: number, ours: number, theirs: number): number {
    if (theirs <= 0 || ours <= 0) return capacity;
    return Math.floor(capacity * (ours / (ours + theirs)) * (1 - Tuning.GIFT_SHARE));
  }

  // Pick sources: the ones already in use stay as long as they qualify, so
  // harvesters are not sent back and forth; free places go to the best
  // forecast return. A source in use does give way to one whose return
  // is clearly better (Tuning.REMOTE_SWITCH_GAIN): its crew walks over,
  // so little is lost.
  //   pinned: sources in use that are never given up this way (a road
  //   to them has been started)
  static choose(candidates: Candidate[], wanted: number, current: string[], pinned: string[] = []): Candidate[] {
    const usable = candidates.filter((c) => c.pays);
    // Best forecast return first; the nearer one when returns are equal.
    const order = (a: Candidate, b: Candidate): number =>
      (b.score ?? 0) - (a.score ?? 0) || a.distance - b.distance || a.id.localeCompare(b.id);
    const kept = usable.filter((c) => current.includes(c.id)).sort(order);
    const fresh = usable.filter((c) => !current.includes(c.id)).sort(order);
    const picked = [...kept, ...fresh].slice(0, wanted);
    for (const better of fresh.filter((c) => !picked.includes(c))) {
      const loose = picked.filter((c) => current.includes(c.id) && !pinned.includes(c.id)).sort(order);
      const worst = loose[loose.length - 1];
      if (!worst || !better.score || better.score < Tuning.REMOTE_SWITCH_GAIN * (worst.score ?? 0)) break;
      picked[picked.indexOf(worst)] = better;
    }
    return picked;
  }

  // RULE: a remote source is worked by one colony of ours, the nearer
  // one. Returns the colony this one leaves the source to, if any.
  //   mine: this colony's tiles to the source; held: it works it now;
  //   kept: it has started a road there (never given up)
  //   others: our other colonies. works: its tiles, if it works the
  //   source; near: its tiles, if the source would pay from there;
  //   free: it is looking for another source.
  //   left: energy of road still to build (0 or unknown: finished).
  // RULE: a started road holds a source for its colony, but an
  // unfinished one does not hold it against a colony that is far
  // nearer (REMOTE_ROAD_HOLD_FACTOR). (Seen live: a source 112 tiles
  // from one colony and 66 from another stayed with the far one, at
  // 1.3 times its cost, because that one had placed the first sites
  // of a road with 11,700 energy still to build.)
  static holds(kept: boolean | undefined, left: number | undefined, own: number, other: number): boolean {
    return !!kept && (!left || own <= Tuning.REMOTE_ROAD_HOLD_FACTOR * other);
  }

  static leaveTo(
    home: string,
    mine: number,
    held: boolean,
    kept: boolean,
    others: Array<{ colony: string; works?: number; kept?: boolean; left?: number; near?: number; free: boolean }>,
    margin: number = Tuning.REMOTE_SHIFT_MARGIN,
    left: number = 0,
  ): string | undefined {
    for (const o of others) {
      const theirs = o.works ?? o.near;
      const mineHolds = OutpostPlan.holds(kept, left, mine, theirs ?? mine);
      if (o.works !== undefined) {
        const theirsHolds = OutpostPlan.holds(o.kept, o.left, o.works, mine);
        // Both work it (they started in the same tick): the one with the road, then the nearer one, keeps it.
        if (held) {
          if (mineHolds !== theirsHolds) {
            if (theirsHolds) return o.colony;
            continue;
          }
          if (o.works < mine || (o.works === mine && o.colony < home)) return o.colony;
          continue;
        }
        // Theirs, unless we are clearly nearer and they have built no road.
        if (theirsHolds || mine + margin >= o.works) return o.colony;
        continue;
      }
      // Not worked by them yet, but clearly nearer and they would take it.
      if (o.near !== undefined && o.free && o.near + margin < mine && !(held && mineHolds)) return o.colony;
    }
    return undefined;
  }

  // Which of the two things a remote crew uses up is in shorter supply.
  //   timeUse: how full the spawn's plan is, as a share of what it may be.
  //   energyUse: the share of the colony's energy income that goes into
  //     making creeps (unknown before anything is measured).
  // With nothing measured yet, energy is taken to be the scarce one: a
  // young colony always has spawn time to spare.
  static scarce(timeUse: number, energyUse?: number): "time" | "energy" {
    return energyUse !== undefined && timeUse > energyUse ? "time" : "energy";
  }

  // Which of the chosen sources may order creeps right now. Sources are
  // crewed one at a time, in the order given (nearest first), so the first
  // is earning before the spawn starts paying for the second.
  //   crews: per source, the crew it should have, what it has, and what
  //     one miner and one hauler cost.
  //   cheapestFinish: the energy the most advanced unfinished extension
  //     still needs, if one is being built.
  // A source that is being worked always keeps ordering replacements. A
  // source with no creeps yet waits while a nearer one is short. One
  // that has no miner yet also waits while an extension could be finished
  // for less than the creeps it lacks would cost: the extension makes
  // every later creep bigger, so it goes first. Once a miner is digging,
  // its haulers are not held back: what it digs would only decay.
  //   spawnRoom: the share of the spawns' time left for remote crews once
  //     the colony's other wishes are planned for. A crew that does not
  //     fit is not ordered, nearest sources first, so the room's own
  //     upkeep always has the spawn time it needs.
  static staffing(crews: Crew[], cheapestFinish?: number, spawnRoom = Infinity): Staffing[] {
    const result: Staffing[] = [];
    let earlierShort = false;
    let room = spawnRoom;
    for (const crew of crews) {
      const share = crew.share ?? 0;
      // A source with creeps at work keeps its place in the plan even
      // when time is short: its other creeps are alive and paid for.
      // Only a source nobody works yet is refused for lack of time.
      if (share > room && crew.miners + crew.haulers === 0) {
        result.push({
          id: crew.id,
          wait: `the spawn has no time left for it: its crew needs ${Math.round(share * 100)}% of the spawn's time and ${Math.max(0, Math.round(room * 100))}% is free`,
        });
        continue;
      }
      room = Math.max(0, room - share);
      const lacking =
        Math.max(0, 1 - crew.miners) * crew.minerCost + Math.max(0, crew.wanted - crew.haulers) * crew.haulerCost;
      let wait: string | undefined;
      // Only a source nobody works yet waits its turn. One that is being
      // worked always replaces what it loses: its other creeps are alive
      // and paid for, and stand idle without the missing one.
      const worked = crew.miners + crew.haulers > 0;
      if (lacking > 0 && earlierShort && !worked) wait = "waiting until the source before it has its full crew";
      else if (lacking > 0 && crew.miners === 0 && cheapestFinish !== undefined && cheapestFinish < lacking) {
        wait = `waiting for an extension that needs ${cheapestFinish} more energy, less than the ${lacking} its missing creeps cost`;
      }
      result.push({ id: crew.id, wait });
      if (lacking > 0) earlierShort = true;
    }
    return result;
  }
}

export interface Crew {
  id: string;
  wanted: number;
  miners: number;
  haulers: number;
  minerCost: number;
  haulerCost: number;
  // The share of the spawns' time needed to keep this crew alive for good.
  share?: number;
}

export interface Staffing {
  id: string;
  // Set when the source may not order creeps yet, with the reason.
  wait?: string;
}
