// SEASON-ONLY CODE. Everything that exists only because of a season's
// rules is read through this one switch, and is listed in
// docs/seasons/season-12.md. At season end this file and its callers'
// branches are removed.
export class Season {
  // Season 12 runs on its own shard.
  static on(): boolean {
    return (Game as { shard?: { name?: string } }).shard?.name === "shardSeason";
  }

  // Season 12 scores commodities sold to NPC traders. Bars of these four
  // minerals pair with the deposits (metal, biomass, silicon, mist) for
  // the level 0 goods; catalyst, hydrogen and oxygen add nothing to the
  // score. Undefined outside the season: every mineral counts.
  static usefulMinerals(): string[] | undefined {
    return Season.on() ? ["Z", "L", "U", "K"] : undefined;
  }
}
