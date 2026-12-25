// The second part of the goal "claim". A room with no tower and no
// spawn left is beaten, but it stays its owner's until the controller
// has fallen to level 0, and that takes days. The bot does not stand
// there all that time. It looks in from time to time; when the owner is
// rebuilding it sends a pair to kill the builders and walk over the
// building sites; and it tells the owner when the controller is free.
// CONTROLLER_DOWNGRADE, by level.
const DOWNGRADE: Record<number, number> = { 1: 20000, 2: 10000, 3: 20000, 4: 40000, 5: 80000, 6: 120000, 7: 150000, 8: 200000 };

export class Hold {
  // Ticks until a controller that nobody upgrades has no owner: what is
  // left at this level, then half the full time of every level below
  // (engine, controllers/tick.js).
  static ticksToFree(level: number, ticksToDowngrade: number): number {
    let sum = Math.max(0, ticksToDowngrade);
    for (let l = level - 1; l >= 1; l--) sum += (DOWNGRADE[l] ?? 0) / 2;
    return sum;
  }

  // Hastening it with CLAIM parts: each attack on the controller takes
  // off 300 ticks a part, and none can follow for 1,000 ticks, so one
  // creep gives one attack. Energy for each tick taken off.
  static hastenCost(claims: number): { ticks: number; energy: number; each: number } {
    const energy = claims * 650; // CLAIM and MOVE
    const ticks = claims * 300;
    return { ticks, energy, each: Math.round((energy / ticks) * 100) / 100 };
  }
}
