import { Tuning } from "../config/Tuning";
import { MineralPlan, MineralState } from "../minerals/MineralPlan";
import { RemotePlan } from "../outposts/RemotePlan";

export interface LairMineralState extends MineralState {
  hunter: boolean; // the spawn can make a hunter that keeps one more lair clear
  loads: number; // loads one miner brings home in its life
}

// The arithmetic of digging the mineral in a Source Keeper room the
// colony already harvests. The game puts an extractor on those minerals,
// so nothing has to be built; what it takes is one more lair for the
// hunter and a miner that walks there, fills up and carries the load
// home itself, as the home room's mineral miner does.
export class LairMineral {
  // Ticks one round takes: out empty, fill up, back loaded.
  //   distance: tiles from storage to the mineral
  //   away: ticks of each 300 the miner stands clear of the keeper
  static round(body: BodyPartConstant[], distance: number, away: number): number {
    const works = body.filter((p) => p === "work").length;
    const carry = body.filter((p) => p === "carry").length * CARRY_CAPACITY;
    if (works === 0 || carry === 0) return Infinity;
    const digging = Math.max(0.1, 1 - away / ENERGY_REGEN_TIME);
    // One unit per WORK part each dig, and the extractor rests between digs.
    const fill = ((carry / (works * HARVEST_MINERAL_POWER)) * (EXTRACTOR_COOLDOWN + 1)) / digging;
    return RemotePlan.walk(distance, body, false) + fill + RemotePlan.walk(distance, body, true);
  }

  // Loads a miner brings home in its life.
  static loads(body: BodyPartConstant[], distance: number, away: number): number {
    const round = LairMineral.round(body, distance, away);
    if (!isFinite(round) || round <= 0) return 0;
    return Math.floor(CREEP_LIFE_TIME / round);
  }

  // Why the mineral is not dug, or nothing when it is.
  static refusal(state: LairMineralState): string | undefined {
    if (!state.extractor) return "no extractor stands on it, and none can be built in a room without a controller";
    if (!state.hunter) return "the spawn cannot make a hunter that keeps one more lair clear";
    const usual = MineralPlan.refusal(state);
    if (usual) return usual;
    if (state.loads < Tuning.KEEPER_MINERAL_MIN_LOADS) return `a miner would bring home ${state.loads} ${state.loads === 1 ? "load" : "loads"} in its life, and it takes ${Tuning.KEEPER_MINERAL_MIN_LOADS} to be worth making`;
    return undefined;
  }

  // What the miner does this tick.
  //   home: ticks it needs to walk home loaded
  static step(creep: { used: number; free: number; work: number; ticksToLive: number }, amount: number, home: number): "deliver" | "dig" | "retire" {
    const dying = creep.ticksToLive < home + Tuning.MINERAL_RETURN_TICKS;
    const full = creep.free < creep.work;
    if (creep.used > 0 && (full || amount <= 0 || dying)) return "deliver";
    // Empty, and too old to fill up and get home again.
    if (amount <= 0 || dying) return "retire";
    return "dig";
  }
}
