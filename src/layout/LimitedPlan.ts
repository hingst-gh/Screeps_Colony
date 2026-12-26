import { Tuning } from "../config/Tuning";

// A building of a kind the game limits per room, as it stands.
export interface Standing {
  id: string;
  x: number;
  y: number;
  // What it is used for, in words ("a source", "nothing").
  use: string;
  // Energy a tick that passes through it or is spent thanks to it.
  value: number;
  // Energy in it, and whether it holds anything else.
  holds: number;
  other: boolean;
}

export interface LimitedVerdict {
  remove?: Standing;
  why: string;
}

// The game allows only so many buildings of some kinds in a room, and
// counts those an earlier owner left. When the room is full and one we
// need cannot be built, each standing one is weighed against it: what
// it does for us now against what the blocked one would do. The least
// useful one goes when the gain over LIMITED_PAYBACK_TICKS is more than
// building the new one costs. One that is in use and worth as much as
// the blocked one stays, whoever built it.
export class LimitedPlan {
  static weigh(standing: Standing[], blocked: { what: string; value: number; cost: number }, horizon: number = Tuning.LIMITED_PAYBACK_TICKS, mostHeld: number = Tuning.LEFTOVER_RUIN_ENERGY): LimitedVerdict {
    const least = [...standing].sort((a, b) => a.value - b.value || a.holds - b.holds || (a.id < b.id ? -1 : 1))[0];
    if (!least) return { why: `nothing stands in the way of ${blocked.what}` };
    const where = `the one at ${least.x},${least.y} (serves ${least.use}, about ${Math.round(least.value)} energy a tick)`;
    const gain = (blocked.value - least.value) * horizon;
    if (gain <= blocked.cost) {
      return {
        why: `${blocked.what} would be worth about ${Math.round(blocked.value)} energy a tick. Kept ${where}: over ${horizon} ticks the swap gains ${Math.round(Math.max(0, gain))}, not more than the ${blocked.cost} it costs to build.`,
      };
    }
    if (least.other) return { why: `${blocked.what} is worth more than ${where}, but that one holds something other than energy. It is not removed without the owner's word.` };
    if (least.holds > mostHeld) return { why: `${blocked.what} is worth more than ${where}; that one is taken down once it holds at most ${mostHeld} energy (now ${least.holds}).` };
    return {
      remove: least,
      why: `${blocked.what} is worth about ${Math.round(blocked.value)} energy a tick against ${where}: over ${horizon} ticks that gains ${Math.round(gain)}, more than the ${blocked.cost} it costs to build`,
    };
  }
}
