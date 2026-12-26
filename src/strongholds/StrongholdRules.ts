// The game's rules for Invader strongholds, as plain numbers.
//
// Read on 2026-12-26 from the game's own source (screeps/common
// lib/strongholds.js and lib/constants.js, screeps/engine
// src/processor/intents/invader-core/, screeps/backend-local
// lib/strongholds.js). Nothing here is from memory, and nothing here
// touches the game: the numbers are written out, so the file can be
// loaded before the game's constants exist.
//
// A stronghold is an Invader core of level 1 to 5 with towers, ramparts
// and, from level 2, creeps of its own. One stands in each sector at
// nearly all times, always in one of the eight Source Keeper rooms
// around the sector's middle room:
//
//   - A sector without a core (and without a core's ruin) gets a new
//     one within minutes. It first "deploys" for 5,000 ticks: only the
//     core stands, it cannot be hurt, and nothing shoots.
//   - Then towers, ramparts, containers and roads appear around it and
//     it lives for 75,000 ticks, give or take a tenth. Every part of it
//     carries the same collapse timer and vanishes when it runs out,
//     loot included.
//   - While a core above level 0 stands in the sector, Invader raids
//     come to the sector's rooms. A deployed stronghold outside a
//     novice or respawn area also plants level 0 cores in rooms nearby
//     (every 4,000 to 2,000 ticks by level); those only reserve the
//     controller and are destroyed by an ordinary guard.
//   - Every tick the core gives the orders: towers and defenders act
//     only on its word. Once the core is destroyed the towers stop
//     firing and the creeps stand still until the timer removes them.
//   - The core's loot is in its ruin, which stays until the collapse
//     tick. The containers keep theirs, each under a rampart that has
//     to be broken to take anything out. A nuke destroys both without
//     a ruin, so a nuked stronghold leaves nothing.

export type StrongholdLevel = 1 | 2 | 3 | 4 | 5;
export type Offset = readonly [dx: number, dy: number];

export interface StrongholdKind {
  level: StrongholdLevel;
  // Tiles relative to the core.
  towers: readonly Offset[];
  containers: readonly Offset[];
  // The ramparts fill this box (level 5: without its four corners).
  // Defenders never leave them.
  box: { x0: number; x1: number; y0: number; y1: number };
  rampartHits: number; // each rampart, from the moment it deploys
  // Chance each tick that the core refills a tower that is down to its
  // last two shots. Level 1 is all but never refilled.
  refill: number;
  // Its creeps, as the game makes them. `strike` and `shoot` are the
  // damage a tick of one such creep, boosts counted.
  defenders: ReadonlyArray<{ n: number; what: string; strike: number; shoot: number }>;
  mends: number; // hits a tick its fortifier puts back on a rampart
  healsOwn: boolean; // its towers heal its creeps
  onlyArmed: boolean; // it ignores creeps without ATTACK, RANGED_ATTACK, WORK or HEAL
  // Loot in the game's own measure: each resource has a weight, and
  // amount times weight adds up to these.
  corePoints: number;
  containerPoints: number; // in each container
  expandEvery: number; // ticks between the level 0 cores it plants
}

export class StrongholdRules {
  static readonly CORE_HITS = 100_000;
  static readonly DEPLOY_TICKS = 5_000;
  static readonly LIFE_TICKS = 75_000;
  static readonly TOWER_ENERGY = 1_000;
  static readonly TOWER_SHOT = 10;
  static readonly TOWER_DAMAGE = 600;
  static readonly NUKE_FLIGHT = 50_000;
  static readonly NUKE_ENERGY = 300_000;
  static readonly NUKE_GHODIUM = 5_000;

  private static readonly KINDS: { [level in StrongholdLevel]: StrongholdKind } = {
    1: {
      level: 1,
      towers: [[1, 1]],
      containers: [[1, 0]],
      box: { x0: 0, x1: 1, y0: 0, y1: 1 },
      rampartHits: 100_000,
      refill: 0.01,
      defenders: [],
      mends: 0,
      healsOwn: false,
      onlyArmed: false,
      corePoints: 1_000,
      containerPoints: 500,
      expandEvery: 4_000,
    },
    2: {
      level: 2,
      towers: [[1, 1], [-1, -1]],
      containers: [[1, 0], [-1, 0]],
      box: { x0: -1, x1: 1, y0: -1, y1: 1 },
      rampartHits: 200_000,
      refill: 0.1,
      defenders: [{ n: 1, what: "15 ATTACK, 15 MOVE", strike: 450, shoot: 0 }],
      mends: 0,
      healsOwn: false,
      onlyArmed: false,
      corePoints: 16_000,
      containerPoints: 4_000,
      expandEvery: 3_500,
    },
    3: {
      level: 3,
      towers: [[1, 1], [-1, -1], [-1, 1]],
      containers: [[1, -1], [-2, 0], [0, 2]],
      box: { x0: -2, x1: 1, y0: -1, y1: 2 },
      rampartHits: 500_000,
      refill: 0.3,
      defenders: [{ n: 2, what: "25 ATTACK, 25 MOVE", strike: 750, shoot: 0 }],
      mends: 0,
      healsOwn: false,
      onlyArmed: false,
      corePoints: 60_000,
      containerPoints: 10_000,
      expandEvery: 3_000,
    },
    4: {
      level: 4,
      towers: [[1, 1], [-1, -1], [-1, 1], [1, -1]],
      containers: [[2, 0], [-2, 0], [0, 2], [0, -2]],
      box: { x0: -2, x1: 2, y0: -2, y1: 2 },
      rampartHits: 1_000_000,
      refill: 1,
      // Four drawn from: one fortifier, four fighters of 25 ATTACK
      // (UH2O, three times the damage), three of 25 RANGED_ATTACK (KHO2).
      defenders: [
        { n: 3, what: "25 ATTACK boosted threefold, 25 MOVE", strike: 2_250, shoot: 0 },
        { n: 1, what: "25 RANGED_ATTACK boosted threefold, 25 MOVE", strike: 0, shoot: 750 },
      ],
      mends: 3_000,
      healsOwn: true,
      onlyArmed: true,
      corePoints: 400_000,
      containerPoints: 50_000,
      expandEvery: 2_500,
    },
    5: {
      level: 5,
      towers: [[1, 1], [-1, -1], [-1, 1], [1, -1], [0, -2], [0, 2]],
      containers: [[2, 2], [-2, -2], [2, -2], [-2, 2]],
      box: { x0: -3, x1: 3, y0: -3, y1: 3 },
      rampartHits: 2_000_000,
      refill: 1,
      // A fortifier and eight drawn from seven fighters of 44 ATTACK
      // (XUH2O, four times) and nine of 44 RANGED_ATTACK (XKHO2).
      defenders: [
        { n: 4, what: "44 ATTACK boosted fourfold, 6 MOVE", strike: 5_280, shoot: 0 },
        { n: 4, what: "44 RANGED_ATTACK boosted fourfold, 6 MOVE", strike: 0, shoot: 1_760 },
      ],
      mends: 3_000,
      healsOwn: true,
      onlyArmed: true,
      corePoints: 3_000_000,
      containerPoints: 360_000,
      expandEvery: 2_000,
    },
  };

  static of(level: number): StrongholdKind | undefined {
    return StrongholdRules.KINDS[level as StrongholdLevel];
  }

  // What one tower does to a target this many tiles away: 600 up to 5
  // tiles, falling evenly to 150 at 20 and beyond.
  static towerDamage(range: number): number {
    if (range <= 5) return 600;
    const r = Math.min(range, 20);
    return Math.floor(600 - (600 * 0.75 * (r - 5)) / 15);
  }

  // All its towers on one tile (relative to the core), while they have energy.
  static fire(kind: StrongholdKind, dx: number, dy: number): number {
    return kind.towers.reduce((sum, [tx, ty]) => sum + StrongholdRules.towerDamage(Math.max(Math.abs(dx - tx), Math.abs(dy - ty))), 0);
  }

  // The share of time a tower that fires every tick has energy to fire:
  // a full tower is 100 shots, then it waits for the core's dice.
  static towerUptime(kind: StrongholdKind): number {
    const shots = StrongholdRules.TOWER_ENERGY / StrongholdRules.TOWER_SHOT;
    return shots / (shots + Math.max(0, 1 / kind.refill - 2));
  }

  // Tiles from the nearest rampart: 0 on one, 1 beside one (where a
  // defender with ATTACK reaches).
  static gap(kind: StrongholdKind, dx: number, dy: number): number {
    const b = kind.box;
    return Math.max(b.x0 - dx, dx - b.x1, b.y0 - dy, dy - b.y1, 0);
  }

  static lootPoints(kind: StrongholdKind): { core: number; containers: number } {
    return { core: kind.corePoints, containers: kind.containerPoints * kind.containers.length };
  }
}
