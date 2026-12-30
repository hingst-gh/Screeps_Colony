import { Tuning } from "../config/Tuning";

export interface SiteLike {
  id: string;
  structureType: string;
  progress: number;
  progressTotal: number;
}

// Which construction site gets the builders' energy next, and whether
// building is waiting on energy that upgrading would otherwise use.
export class BuildOrder {
  // What the colony needs soonest first. A tower comes before extensions:
  // a room that can have one and has none is defended by nothing once
  // safe mode ends, and more spawn capacity does not change that.
  static readonly KINDS: string[] = ["spawn", "rampart", "tower", "extension", "container", "storage", "link", "terminal", "extractor", "factory", "lab", "observer", "powerSpawn", "nuker", "road"];

  // In quiet times a rampart waits for the tower and the extensions:
  // nothing is attacking it, and more spawn capacity makes every later
  // creep bigger, the builders that will raise the ramparts included.
  static readonly QUIET: string[] = ["spawn", "tower", "extension", "rampart", ...BuildOrder.KINDS.filter((k) => !["spawn", "tower", "extension", "rampart"].includes(k))];

  // Buildings a colony works well without for a while: none of them
  // makes creeps, holds energy or defends.
  static readonly LATE: string[] = ["terminal", "extractor", "factory", "lab", "observer", "powerSpawn", "nuker"];

  // RULE: a large late building shares the room's income with
  // upgrading. While only late sites (and roads) are open and storage
  // is under the reserve kept for now, builders fetch energy only
  // during their share of each window; in the rest of it the income
  // reaches storage, lifts it over the level at which the upgraders'
  // container is filled, and goes to the upgraders. (Seen live: at level 6 a terminal site of 100,000 took
  // 11.8 energy a tick straight from the source containers, storage
  // stayed under the line, and the room's 21-WORK upgrader stood empty
  // six ticks in ten: 7.5 points a tick instead of 21. Three labs and
  // an extractor, 150,000 more, were next in line. A first version
  // ended the wait at the upgraders' level itself: storage crossed it
  // within the waiting half, the builders took the energy at once and
  // the upgraders still got nothing.)
  //   stored: energy in storage, or nothing when there is no storage
  //   line: the reserve kept for now (colony.reserveFrom.now); above it nobody waits
  // Returns true while builders should leave the energy alone.
  //   share: the builders' part of each window (LateBuilds.share); 0 = they wait throughout
  static waitsForUpgrading(sites: SiteLike[], stored: number | undefined, line: number | undefined, now: number, share: number = Tuning.LATE_SITE_BUILD_SHARE): boolean {
    if (stored === undefined || line === undefined || stored >= line) return false;
    if (!sites.some((s) => BuildOrder.LATE.includes(s.structureType))) return false;
    if (sites.some((s) => !BuildOrder.LATE.includes(s.structureType) && s.structureType !== "road")) return false;
    return now % Tuning.LATE_SITE_WINDOW_TICKS >= Tuning.LATE_SITE_WINDOW_TICKS * share;
  }

  static rank(type: string, quiet = false): number {
    const kinds = quiet ? BuildOrder.QUIET : BuildOrder.KINDS;
    const index = kinds.indexOf(type);
    return index === -1 ? kinds.length : index;
  }

  private static share(site: SiteLike): number {
    return site.progressTotal > 0 ? site.progress / site.progressTotal : 0;
  }

  // A site that is nearly done is finished first whatever its kind, so
  // that a change of order never leaves one standing a few loads short.
  // Otherwise the most important kind first, and within a kind the one
  // closest to done, so sites are finished one after another.
  //   quiet: no enemy about and no war, see QUIET
  static next<T extends SiteLike>(sites: T[], quiet = false): T | undefined {
    const nearly = (site: SiteLike): number => (BuildOrder.share(site) >= Tuning.SITE_NEARLY_DONE_SHARE ? 0 : 1);
    return [...sites].sort(
      (a, b) =>
        nearly(a) - nearly(b) ||
        BuildOrder.rank(a.structureType, quiet) - BuildOrder.rank(b.structureType, quiet) ||
        BuildOrder.share(b) - BuildOrder.share(a) ||
        a.id.localeCompare(b.id),
    )[0];
  }

  // Sites for spawn capacity or defense that are not finished: while any
  // wait, building comes before upgrading in the queue for energy.
  static urgent<T extends SiteLike>(sites: T[]): T[] {
    return sites.filter((s) => Tuning.BUILD_BEFORE_UPGRADE.includes(s.structureType));
  }

  // How many such sites hold upgrading back right now: 0 when none do.
  //   stored: energy in storage, or nothing when there is no storage
  //   downgrade: ticks until the controller loses a level
  //   guard: the line under which the timer comes first (upgrade/Downgrade.ts)
  // Not when the controller is close to losing a level. With storage,
  // only while it holds less than those sites still cost: builders load
  // there, and beyond that upgrading takes nothing from them.
  //   loose: energy lying in containers and on the ground
  // Nor while that much lies about unused: the builders are then short
  // of hands or time, not of energy, and upgraders take nothing from them.
  static holding(sites: SiteLike[], stored: number | undefined, downgrade: number | undefined, guard: number = Tuning.CONTROLLER_GUARD_TICKS, loose = 0): number {
    const urgent = BuildOrder.urgent(sites);
    if (urgent.length === 0) return 0;
    if (downgrade !== undefined && downgrade < guard) return 0;
    const owed = urgent.reduce((sum, s) => sum + s.progressTotal - s.progress, 0);
    if (stored !== undefined && stored >= owed) return 0;
    if (loose >= owed + Tuning.HOLD_UPGRADE_LOOSE_MARGIN) return 0;
    return urgent.length;
  }
}
