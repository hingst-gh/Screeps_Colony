import { EntryScore, SiegeMap, Tile } from "./EntryScore";

// Denying the defender's safe mode. A controller that has been attacked
// with CLAIM cannot be upgraded for 1,000 ticks, and safe mode cannot be
// started while that holds (engine: activateSafeMode answers ERR_TIRED
// while upgradeBlocked). One creep with one CLAIM part does it, if a
// tile next to the controller can be walked to from outside the walls.
export const BLOCK = {
  TICKS: 1000, // CONTROLLER_ATTACK_BLOCKED_UPGRADE
  LIFE: 600, // CREEP_CLAIM_LIFE_TIME
  MIN_ENERGY: 650, // CLAIM and MOVE
};

export interface BlockTile extends Tile {
  steps: number; // from the room's edge
  damage: number; // tower damage a tick standing there
}

export class SafeModeBlock {
  // The tile to stand on: next to the controller and reachable without
  // breaking anything. The one with least tower fire, then the nearest.
  static tile(map: SiegeMap, controller: Tile): BlockTile | undefined {
    const { steps } = EntryScore.outside(map);
    let best: BlockTile | undefined;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const x = controller.x + dx;
        const y = controller.y + dy;
        const s = steps.get(x * 50 + y);
        if (s === undefined || (dx === 0 && dy === 0) || x < 1 || y < 1 || x > 48 || y > 48) continue;
        const t = { x, y, steps: s, damage: EntryScore.damageAt(map, { x, y }) };
        if (!best || t.damage < best.damage || (t.damage === best.damage && t.steps < best.steps)) best = t;
      }
    }
    return best;
  }

  // Whether there is a safe mode to deny at all.
  static worth(c: { safeMode?: number; safeModeAvailable?: number; safeModeCooldown?: number; upgradeBlocked?: number } | undefined, within: number): boolean {
    if (!c) return false;
    return (c.safeModeAvailable ?? 0) > 0 && !c.safeMode && (c.safeModeCooldown ?? 0) < within;
  }

  // One CLAIM, and as much TOUGH in front as the energy allows (up to
  // five), with the MOVE to keep full speed off roads.
  static body(energy: number): BodyPartConstant[] {
    if (energy < BLOCK.MIN_ENERGY) return [];
    const tough = Math.max(0, Math.min(5, Math.floor((energy - BLOCK.MIN_ENERGY) / 60)));
    return [...Array<BodyPartConstant>(tough).fill("tough"), ...Array<BodyPartConstant>(tough + 1).fill("move"), "claim"];
  }
}
