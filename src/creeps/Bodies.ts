import { Tuning } from "../config/Tuning";

export type BodyKind = "worker" | "miner" | "hauler" | "upgrader" | "defender" | "remote" | "scout";

const COST: Record<string, number> = { work: 100, carry: 50, move: 50, attack: 80 };

// Recipes for creep bodies. Each takes the energy the spawn may spend and
// returns the biggest body of that kind it can afford, or nothing when even
// the smallest is too expensive.
export class Bodies {
  static cost(body: BodyPartConstant[]): number {
    return body.reduce((sum, part) => sum + (COST[part] ?? 0), 0);
  }

  static minimumCost(kind: BodyKind): number {
    if (kind === "remote") return 300;
    if (kind === "scout") return 50;
    return kind === "worker" ? 200 : kind === "miner" ? 250 : kind === "upgrader" ? 300 : kind === "defender" ? 130 : 150;
  }

  static build(kind: BodyKind, energy: number): BodyPartConstant[] {
    if (energy < Bodies.minimumCost(kind)) return [];
    if (kind === "worker") return Bodies.worker(energy);
    if (kind === "miner") return Bodies.miner(energy);
    if (kind === "upgrader") return Bodies.upgrader(energy);
    if (kind === "defender") return Bodies.defender(energy);
    if (kind === "remote") return Bodies.remote(energy);
    if (kind === "scout") return ["move"];
    return Bodies.hauler(energy);
  }

  // General labourer: equal WORK, CARRY and MOVE so it walks at full speed
  // on roads and plains. Up to 5 sets (1,000 energy).
  private static worker(energy: number): BodyPartConstant[] {
    const sets = Math.min(5, Math.floor(energy / 200));
    const body = Bodies.repeat(["work", "carry", "move"], sets);
    // Left-over energy buys one more CARRY and MOVE, so a 300-energy
    // pioneer carries twice as much per trip as a 200-energy one.
    if (sets < 5 && energy - sets * 200 >= 100) {
      body.splice(sets * 2, 0, "carry");
      body.push("move");
    }
    return body;
  }

  // Stands by the controller and upgrades from a container beside it, so
  // nearly all of its cost goes into WORK. One CARRY to hold energy, two
  // MOVE to get there. Up to 15 WORK, the most a level 8 controller uses.
  private static upgrader(energy: number): BodyPartConstant[] {
    const works = Math.min(15, Math.floor((energy - 150) / 100));
    return [...Bodies.repeat(["work"], works), "carry", "move", "move"];
  }

  // Sits on a container and digs. 5 WORK empties a source exactly as fast
  // as it refills; one more gives the margin set by MINING_OVERSHOOT. It
  // has no CARRY: what it digs falls into the container underneath. Extra
  // MOVE only once the WORK parts are paid for.
  private static miner(energy: number): BodyPartConstant[] {
    const most = Math.ceil(5 * Tuning.MINING_OVERSHOOT);
    const works = Math.min(most, Math.floor((energy - 50) / 100));
    const moves = energy >= works * 100 + 150 ? 3 : 1;
    return [...Bodies.repeat(["work"], works), ...Bodies.repeat(["move"], moves)];
  }

  // Two CARRY per MOVE: full speed on roads, half speed loaded on plains,
  // which is the cheapest way to move energy. Up to 8 sets (800 capacity).
  private static hauler(energy: number): BodyPartConstant[] {
    const sets = Math.min(8, Math.floor(energy / 150));
    return Bodies.repeat(["carry", "carry", "move"], sets);
  }

  // Remote harvester: digs in a neighbouring room and carries the energy
  // home itself. Most of its life is walking, so it gets twice as much
  // CARRY as WORK and, once the room can pay for it, one MOVE per other
  // part so that it walks at full speed even when loaded. The smallest
  // (300 energy) makes do with two MOVE and walks home at half speed.
  // Up to 4 sets (1,400 energy).
  private static remote(energy: number): BodyPartConstant[] {
    const sets = Math.min(4, Math.floor(energy / 350));
    if (sets === 0) return ["work", "carry", "carry", "move", "move"];
    const spare = energy - sets * 350 >= 100 ? 1 : 0;
    return [
      ...Bodies.repeat(["work"], sets),
      ...Bodies.repeat(["carry"], sets * 2 + spare),
      ...Bodies.repeat(["move"], sets * 3 + spare),
    ];
  }

  // Close-combat guard: one MOVE per ATTACK so it keeps full speed, up to
  // 10 of each (1,300 energy). MOVE parts come last so it can still walk
  // when hurt.
  private static defender(energy: number): BodyPartConstant[] {
    const sets = Math.min(10, Math.floor(energy / 130));
    return Bodies.repeat(["attack", "move"], sets);
  }

  // Parts of one type are grouped (all WORK, then CARRY, then MOVE) so that
  // damage, which removes parts from the front, costs MOVE last.
  private static repeat(set: BodyPartConstant[], times: number): BodyPartConstant[] {
    const body: BodyPartConstant[] = [];
    for (const part of set) for (let i = 0; i < times; i++) body.push(part);
    return body;
  }
}
