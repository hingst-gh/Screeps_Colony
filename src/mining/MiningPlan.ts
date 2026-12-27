import { Tuning } from "../config/Tuning";

export interface MiningPlanInput {
  spots: number; // walkable tiles beside the source
  stage: number; // the colony's stage
  works: number[]; // WORK parts of each miner that still counts as alive
  bestWork: number; // WORK parts of the biggest miner the room can build
}

export interface MiningPlanResult {
  want: number; // how many miners should be alive
  reason: string;
}

// Decides how many miners one source should have. Plain data in, a number
// and its reason out.
//
// A source refills 10 energy a tick, which 5 WORK parts dig exactly. The
// aim is a little more than that (Tuning.MINING_OVERSHOOT), so a tick lost
// to walking, a late replacement or a skipped run does not leave energy in
// the ground. How it gets there depends on the room:
//   - one miner per source, as big as the room can build, up to the aim;
//   - while one miner cannot dig what the source refills (a young room
//     builds 2 WORK), a second stands beside it where there is a tile,
//     up to Tuning.MINERS_PER_SOURCE_MAX;
//   - when the room can now build a bigger miner than the weakest one
//     digging, another is ordered to take over from it, so they overlap
//     briefly;
//   - this holds from the first tick: a pioneer digs with one WORK part
//     and walks most of the time, so sources left to pioneers stay half
//     full (measured: five extensions a third sooner with miners).
export class MiningPlan {
  static readonly BREAK_EVEN_WORK = 5;

  // Whether a source's energy leaves by its link, so that no hauler is
  // counted for it. A link alone does not do it: the link beside storage
  // has to stand to receive, and a miner at the source has to carry,
  // since one without CARRY drops what it digs and never fills the
  // link. Until both hold the haulers stay. (Seen live at W29S24: a
  // hauler was cut the moment the source's link was finished, the old
  // miner had no CARRY, and 4,000 energy piled up at the source while
  // storage fell under its reserve.)
  static linkFed(hasLink: boolean, hasReceiver: boolean, minerCarry: number[]): boolean {
    return hasLink && hasReceiver && minerCarry.some((n) => n > 0);
  }

  static targetWork(): number {
    return Math.ceil(MiningPlan.BREAK_EVEN_WORK * Tuning.MINING_OVERSHOOT);
  }

  static decide(input: MiningPlanInput): MiningPlanResult {
    const have = input.works.length;
    const total = input.works.reduce((sum, w) => sum + w, 0);
    const places = Math.min(input.spots, Tuning.MINERS_PER_SOURCE_MAX);
    if (input.bestWork <= 0) return { want: have, reason: "the room cannot afford a miner" };

    if (total < MiningPlan.BREAK_EVEN_WORK && have < places) {
      return {
        want: have + 1,
        reason: "no miner alive (or the one alive is about to die of age)",
      };
    }
    const weakest = Math.min(...input.works);
    if (have > 0 && have <= places && total < MiningPlan.targetWork() && weakest < input.bestWork) {
      return {
        want: have + 1,
        reason: `the miner has ${total} WORK (aim ${MiningPlan.targetWork()}) and the room can now build one with ${input.bestWork}, which will take over`,
      };
    }
    return {
      want: have,
      reason:
        total >= MiningPlan.targetWork()
          ? `${total} WORK, at or above the aim of ${MiningPlan.targetWork()}`
          : `${total} WORK (aim ${MiningPlan.targetWork()}), the most this room can build yet`,
    };
  }
}
