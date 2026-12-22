import { Tuning } from "../config/Tuning";

// When should a creep's replacement be ordered? Early enough that the new
// one is built and has walked to work by the time the old one dies of age,
// so the job is never left undone.
export class Lifecycle {
  // Ticks before death at which a creep stops counting as alive.
  //   body: the creep's parts (its successor is assumed to be alike)
  //   distance: tiles from the spawn to where it works
  static lead(body: BodyPartConstant[], distance: number): number {
    const moves = body.filter((p) => p === "move").length;
    // Each part that is not MOVE tires the creep; each MOVE recovers one
    // part's worth per tick on open ground. CARRY weighs nothing while
    // empty, which a new creep is.
    const heavy = body.filter((p) => p !== "move" && p !== "carry").length;
    const ticksPerTile = moves === 0 ? 1 : Math.max(1, Math.ceil(heavy / moves));
    return body.length * 3 + distance * ticksPerTile + Tuning.REPLACE_MARGIN_TICKS;
  }

  // Does this creep still count as filling its job?
  static counts(creep: Creep, lead: number): boolean {
    return creep.spawning || creep.ticksToLive === undefined || creep.ticksToLive > lead;
  }
}
