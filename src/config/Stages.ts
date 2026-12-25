import { Tuning } from "./Tuning";

export interface StageFacts {
  level: number; // controller level
  energyCapacity: number; // spawn plus extensions
  hasStorage: boolean;
  hasTerminal: boolean;
}

export interface StageInfo {
  name: string;
  entered: string; // what puts a colony in this stage
  aims: string; // what it works toward
}

// The stages a colony moves through. A stage is worked out from what the
// colony has actually built, so a damaged colony drops back and recovers by
// the same rules that grew it.
export class Stages {
  static readonly INFO: Record<number, StageInfo> = {
    1: {
      name: "Bootstrap",
      entered: "a spawn and little else",
      aims: "Pioneers harvest, fill the spawn, build 5 extensions and upgrade to level 2.",
    },
    2: {
      name: "Foundation",
      entered: `level 2 with ${Tuning.STAGE2_CAPACITY} spawn capacity`,
      aims: "Fixed miners on containers, haulers, more extensions, first tower. Builds toward a storage.",
    },
    3: {
      name: "Developing",
      entered: "storage built",
      aims: "Storage as the hub, links, ramparts, first outposts. (Behaves as stage 2 until that is built.)",
    },
    4: {
      name: "Established",
      entered: "terminal built",
      aims: "Minerals, labs and boosts, the factory, selling goods, sharing between our rooms by terminal; at level 7 a second spawn.",
    },
    5: {
      name: "Mature",
      entered: "level 8",
      aims: "One upgrader at the limit of 15 energy a tick, three spawns, six towers, observer, power spawn and a stocked nuker; surplus goes to the walls, other rooms and the market.",
    },
  };

  static compute(facts: StageFacts): number {
    if (facts.level >= 8) return 5;
    if (facts.hasTerminal) return 4;
    if (facts.hasStorage) return 3;
    if (facts.level >= 2 && facts.energyCapacity >= Tuning.STAGE2_CAPACITY) return 2;
    return 1;
  }

  static title(stage: number): string {
    return Stages.INFO[stage]?.name ?? `Stage ${stage}`;
  }
}
