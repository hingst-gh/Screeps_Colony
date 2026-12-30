import { Tuning } from "../config/Tuning";
import { Season } from "../season/Season";

// The large buildings of level 6 and later (terminal, labs and the
// like), weighed against upgrading. A terminal costs 100,000 energy and
// three labs 150,000: four rooms reaching level 6 together had about
// 900,000 to build, a quarter of what the next Global Control Level
// took, and all four upgraded at two thirds of their rate.
export class LateBuilds {
  private static kept: { at: number; room?: string } | undefined;

  // RULE: our rooms build their terminals one at a time, the one
  // furthest along first. The others leave their terminal site alone
  // until it is done, and upgrade meanwhile.
  //   sites: every terminal site of ours, by room, with its progress
  // Returns the room whose turn it is.
  static turn(sites: { room: string; progress: number }[]): string | undefined {
    return [...sites].sort((a, b) => b.progress - a.progress || (a.room < b.room ? -1 : 1))[0]?.room;
  }

  // The share of each window in which this room's builders may fetch
  // energy for late buildings while storage is under the reserve
  // (BuildOrder.waitsForUpgrading): none while another room's terminal
  // has its turn.
  static share(room: string): number {
    // SEASON-ONLY: the season's score is sold through terminals, so
    // there the terminal is built without waiting.
    if (Season.on()) return 1;
    const turn = LateBuilds.turnNow();
    return turn === undefined || turn === room ? Tuning.LATE_SITE_BUILD_SHARE : 0;
  }

  private static turnNow(): string | undefined {
    if (LateBuilds.kept?.at === Game.time) return LateBuilds.kept.room;
    const sites: { room: string; progress: number }[] = [];
    for (const name of Object.keys(Memory.colonies ?? {})) {
      const room = Game.rooms[name];
      if (!room?.controller?.my) continue;
      for (const site of room.find(FIND_MY_CONSTRUCTION_SITES)) if (site.structureType === STRUCTURE_TERMINAL) sites.push({ room: name, progress: site.progress });
    }
    LateBuilds.kept = { at: Game.time, room: LateBuilds.turn(sites) };
    return LateBuilds.kept.room;
  }

  static forget(): void {
    LateBuilds.kept = undefined;
  }

  // RULE: labs are built once there is something for them to work on:
  // minerals or compounds in stock, a creep waiting for a boost, or a
  // lab already standing (a set that was begun is finished). Until
  // then their 50,000 each goes to the controller.
  //   minerals: everything but energy held in storage and terminal
  //   boosts: a creep or a squad is waiting for a boost
  //   standing: labs already built
  static labs(minerals: number, boosts: boolean, standing: number): boolean {
    return standing > 0 || boosts || minerals >= Tuning.LAB_START_MINERALS;
  }
}
