// The arithmetic of sitting out a nuke. Plain numbers in and out.
//
// Engine facts (NUKE_DAMAGE): a nuke does 10,000,000 damage to every
// structure on its landing tile and 5,000,000 to those within two
// tiles. A rampart on a tile takes the damage first; what it cannot
// take goes on to the structure under it. Every creep in the room dies.
export interface NukeNeed {
  x: number;
  y: number;
  type: string; // the building to keep
  need: number; // hits its rampart must have when the nukes land
  have: number; // hits its rampart has now (0 with no rampart)
}

export class NukePlan {
  static readonly CENTRE = 10000000;
  static readonly NEAR = 5000000;
  static readonly REACH = 2;

  // The buildings worth a rampart of millions, most important first. A
  // room that keeps these is rebuilt from its own stock; one that loses
  // the spawn and storage starts over.
  static readonly KEEP: string[] = ["spawn", "storage", "terminal", "tower", "powerSpawn", "nuker", "factory", "lab"];

  // What all the nukes on their way do to one tile.
  static damageAt(x: number, y: number, nukes: Array<{ x: number; y: number }>): number {
    let total = 0;
    for (const nuke of nukes) {
      const range = Math.max(Math.abs(nuke.x - x), Math.abs(nuke.y - y));
      if (range === 0) total += NukePlan.CENTRE;
      else if (range <= NukePlan.REACH) total += NukePlan.NEAR;
    }
    return total;
  }

  // The ramparts to raise, in the order to raise them.
  //   margin: extra on top of the damage: for decay until the landing,
  //     and so the rampart still stands for something after it
  //   most: the most hits a rampart can have at this controller level;
  //     a need above it cannot be met and is left out
  static needs(
    nukes: Array<{ x: number; y: number }>,
    structures: Array<{ x: number; y: number; type: string }>,
    ramparts: Array<{ x: number; y: number; hits: number }>,
    margin: number,
    most: number,
  ): { needs: NukeNeed[]; lost: Array<{ x: number; y: number; type: string }> } {
    const needs: NukeNeed[] = [];
    const lost: Array<{ x: number; y: number; type: string }> = [];
    for (const type of NukePlan.KEEP) {
      for (const s of structures.filter((x) => x.type === type)) {
        const damage = NukePlan.damageAt(s.x, s.y, nukes);
        if (damage === 0) continue;
        // The margin is what is left of the rampart after the blast, when
        // an enemy that follows the nuke in finds it. Where the level's
        // limit leaves no room for all of it, as much as fits.
        const need = Math.min(damage + margin, most);
        if (damage >= most) {
          lost.push({ x: s.x, y: s.y, type });
          continue;
        }
        const have = ramparts.find((r) => r.x === s.x && r.y === s.y)?.hits ?? 0;
        needs.push({ x: s.x, y: s.y, type, need, have });
      }
    }
    return { needs, lost };
  }

  // Hits still to add over all of them.
  static left(needs: NukeNeed[]): number {
    return needs.reduce((sum, n) => sum + Math.max(0, n.need - n.have), 0);
  }
}
