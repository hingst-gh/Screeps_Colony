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
  static readonly KINDS: string[] = ["spawn", "rampart", "tower", "extension", "container", "storage", "link", "terminal", "extractor", "factory", "observer", "road"];

  static rank(type: string): number {
    const index = BuildOrder.KINDS.indexOf(type);
    return index === -1 ? BuildOrder.KINDS.length : index;
  }

  private static share(site: SiteLike): number {
    return site.progressTotal > 0 ? site.progress / site.progressTotal : 0;
  }

  // A site that is nearly done is finished first whatever its kind, so
  // that a change of order never leaves one standing a few loads short.
  // Otherwise the most important kind first, and within a kind the one
  // closest to done, so sites are finished one after another.
  static next<T extends SiteLike>(sites: T[]): T | undefined {
    const nearly = (site: SiteLike): number => (BuildOrder.share(site) >= Tuning.SITE_NEARLY_DONE_SHARE ? 0 : 1);
    return [...sites].sort(
      (a, b) =>
        nearly(a) - nearly(b) ||
        BuildOrder.rank(a.structureType) - BuildOrder.rank(b.structureType) ||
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
  // Not when the controller is close to losing a level. With storage,
  // only while it holds less than those sites still cost: builders load
  // there, and beyond that upgrading takes nothing from them.
  static holding(sites: SiteLike[], stored: number | undefined, downgrade: number | undefined): number {
    const urgent = BuildOrder.urgent(sites);
    if (urgent.length === 0) return 0;
    if (downgrade !== undefined && downgrade < Tuning.CONTROLLER_GUARD_TICKS) return 0;
    const owed = urgent.reduce((sum, s) => sum + s.progressTotal - s.progress, 0);
    if (stored !== undefined && stored >= owed) return 0;
    return urgent.length;
  }
}
