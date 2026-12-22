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
//   - one miner per source (Tuning.MINERS_PER_SOURCE_MAX), as big as the
//     room can build, up to the aim;
//   - when the room can now build a bigger miner than the one digging, a
//     second is ordered to take over from it, so the two overlap briefly;
//   - in stage 1, sources with room for many creeps are left to pioneers.
export class MiningPlan {
  static readonly BREAK_EVEN_WORK = 5;

  static targetWork(): number {
    return Math.ceil(MiningPlan.BREAK_EVEN_WORK * Tuning.MINING_OVERSHOOT);
  }

  static decide(input: MiningPlanInput): MiningPlanResult {
    const have = input.works.length;
    const total = input.works.reduce((sum, w) => sum + w, 0);
    const places = Math.min(input.spots, Tuning.MINERS_PER_SOURCE_MAX);
    const cramped = input.spots <= Tuning.CRAMPED_SOURCE_SPOTS;

    if (input.stage < 2 && !cramped) {
      return { want: 0, reason: "stage 1 and plenty of digging spots, so pioneers dig here" };
    }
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
