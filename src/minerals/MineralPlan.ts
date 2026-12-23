import { Tuning } from "../config/Tuning";

export interface MineralState {
  extractor: boolean; // an extractor stands on the mineral
  amount: number; // what is left in the ground
  stock: number; // what storage and the terminal already hold of it
  reserve: number; // energy in storage
  store: boolean; // there is a storage or a terminal to carry it to
  stage: number;
  threat: number;
}

// Whether the room's mineral is dug right now. A mineral holds a fixed
// amount and takes 50,000 ticks to come back, so one miner at a time is
// plenty, and none at all while the colony has more pressing uses for
// its spawn and energy.
export class MineralPlan {
  // Why no miner is wanted, or nothing when one is.
  static refusal(state: MineralState): string | undefined {
    if (!state.extractor) return "no extractor stands on the mineral yet (controller level 6)";
    if (!state.store) return "there is no storage or terminal to carry it to";
    if (state.amount <= 0) return "the mineral is dug out and has not come back yet";
    if (state.stage < 2) return "the colony is still in stage 1";
    if (state.threat >= 2) return "the room is under attack";
    if (state.reserve < Tuning.MINERAL_MIN_ENERGY) return `storage holds ${state.reserve} energy, under the ${Tuning.MINERAL_MIN_ENERGY} kept before the mineral is dug`;
    if (state.stock >= Tuning.MINERAL_STOCK_MAX) return `the colony already holds ${state.stock} of it, and ${Tuning.MINERAL_STOCK_MAX} is enough`;
    return undefined;
  }

  // What a creep digging the mineral should do this tick.
  static step(creep: { used: number; free: number; work: number; ticksToLive: number }, amount: number): "deliver" | "dig" | "retire" {
    const dying = creep.ticksToLive < Tuning.MINERAL_RETURN_TICKS;
    // One more dig would spill onto the ground.
    const full = creep.free < creep.work;
    if (creep.used > 0 && (full || amount <= 0 || dying)) return "deliver";
    if (amount <= 0 || dying) return "retire";
    return "dig";
  }
}
