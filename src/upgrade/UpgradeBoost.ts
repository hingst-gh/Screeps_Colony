// Which compound a new standard upgrader is boosted with, if any.
//
// A boosted WORK part puts more progress into the controller for the
// same energy: GH 1.5 times, GH2O 1.8 times, XGH2O twice. At level 8,
// where the game takes only 15 energy a tick from a room, that is the
// only way to add more, so the strongest is used there. Below level 8
// the catalyst in XGH2O costs more than the progress is worth, so only
// the two cheaper ones are used.
export class UpgradeBoost {
  static readonly TIERS: string[] = ["XGH2O", "GH2O", "GH"];
  static readonly GAIN: Record<string, number> = { XGH2O: 2, GH2O: 1.8, GH: 1.5 };

  //   works: WORK parts on the upgrader
  //   stock: what the room holds
  //   keep: compound left in the room after the boost
  //   promised: what other creeps already wait for
  static pick(works: number, stock: Record<string, number>, level: number, keep = 0, promised: Record<string, number> = {}): { [compound: string]: number } | undefined {
    const amount = works * 30;
    if (amount <= 0) return undefined;
    const tiers = level >= 8 ? UpgradeBoost.TIERS : UpgradeBoost.TIERS.filter((c) => c !== "XGH2O");
    const compound = tiers.find((c) => (stock[c] ?? 0) - (promised[c] ?? 0) - keep >= amount);
    return compound ? { [compound]: amount } : undefined;
  }

  // Is it time to walk back to the labs and hand the boost in? Taking
  // a boost off returns half the compound. The creep leaves when its
  // remaining life just covers the walk (two ticks a tile at worst)
  // plus a margin for a busy lab.
  static giveBack(boostedParts: number, ticksToLive: number, range: number, margin: number): boolean {
    return boostedParts > 0 && ticksToLive <= range * 2 + margin;
  }
}
