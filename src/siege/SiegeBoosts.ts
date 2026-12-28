import { Arsenal, SiegeBody, Tier } from "./Arsenal";

// Boosts for a siege: which compounds a squad needs, what the home room
// holds, and the door to the labs. The labs themselves belong to the
// colony's own lab code; until that hands in a `BoostService`, the one
// here answers "not ready" and every siege is planned without boosts.
export type BoostAnswer = "working" | "done" | "failed";

export interface BoostService {
  // Whether this room's labs can boost creeps now.
  ready(room: string): boolean;
  // Boost this creep, standing in its home room, with these amounts of
  // each compound. Called every tick until it answers "done" or "failed".
  boost(creep: Creep, compounds: { [compound: string]: number }): BoostAnswer;
  // Take the boosts off again before the creep is taken apart, which
  // gives back half the compounds. Called every tick like `boost`.
  unboost(creep: Creep): BoostAnswer;
  // Optional, added by the planning thread (LabBoosts): load the labs
  // ahead with a squad's whole need, held until `until`; false when the
  // room cannot boost or does not hold it all. `prepared` says whether
  // all of it stands in the labs; `release` lets the labs go again.
  prepare?(room: string, compounds: { [compound: string]: number }, until: number): boolean;
  prepared?(room: string): boolean;
  release?(room: string): void;
}

const NONE: BoostService = { ready: () => false, boost: () => "failed", unboost: () => "failed" };

// The compound for each kind of part, by tier (1 to 3).
const COMPOUND: Record<"tough" | "work" | "heal" | "ranged" | "move", [string, string, string]> = {
  tough: ["GO", "GHO2", "XGHO2"],
  work: ["ZH", "ZH2O", "XZH2O"], // dismantling
  heal: ["LO", "LHO2", "XLHO2"],
  ranged: ["KO", "KHO2", "XKHO2"],
  move: ["ZO", "ZHO2", "XZHO2"],
};

export class SiegeBoosts {
  static service: BoostService = NONE;

  // Compounds one creep of this body needs at this tier.
  static forBody(body: SiegeBody, tier: Tier): { [compound: string]: number } {
    const need: { [compound: string]: number } = {};
    if (tier === 0) return need;
    const cost = Arsenal.boostCost(body, tier);
    for (const kind of ["tough", "work", "heal", "ranged", "move"] as const) if (cost[kind] > 0) need[COMPOUND[kind][tier - 1]] = cost[kind];
    return need;
  }

  // Compounds a whole squad needs, and the energy the labs spend on it.
  static forSquad(arsenal: Arsenal, squad: { w: number; h: number; r: number }): { compounds: { [compound: string]: number }; energy: number } {
    const compounds: { [compound: string]: number } = {};
    let energy = 0;
    for (const [n, body] of [[squad.w, arsenal.wrecker], [squad.h, arsenal.healer], [squad.r, arsenal.ranged]] as Array<[number, SiegeBody]>) {
      for (const [c, amount] of Object.entries(SiegeBoosts.forBody(body, arsenal.tier))) compounds[c] = (compounds[c] ?? 0) + amount * n;
      energy += Arsenal.boostCost(body, arsenal.tier).energy * n;
    }
    return { compounds, energy };
  }

  // What the room holds of each compound: storage, terminal and labs.
  static stock(room: Room): { [compound: string]: number } {
    const have: { [compound: string]: number } = {};
    const stores: Array<StoreDefinition | undefined> = [room.storage?.store, room.terminal?.store];
    for (const s of room.find(FIND_MY_STRUCTURES)) if (s.structureType === STRUCTURE_LAB) stores.push((s as StructureLab).store as unknown as StoreDefinition);
    for (const store of stores) {
      if (!store) continue;
      for (const [resource, amount] of Object.entries(store)) if (resource !== RESOURCE_ENERGY && typeof amount === "number") have[resource] = (have[resource] ?? 0) + amount;
    }
    return have;
  }

  // What is missing for this squad, `waves` times over. Empty when the
  // room holds enough.
  static missing(have: { [compound: string]: number }, need: { [compound: string]: number }, waves: number): string[] {
    const short: string[] = [];
    for (const [c, amount] of Object.entries(need)) if ((have[c] ?? 0) < amount * waves) short.push(`${amount * waves - (have[c] ?? 0)} ${c}`);
    return short;
  }

  // Whether every part that takes a boost at this tier carries one.
  static boosted(creep: Creep): boolean {
    const takes = new Set<string>([TOUGH, WORK, HEAL, RANGED_ATTACK, MOVE]);
    return creep.body.every((p) => !takes.has(p.type) || typeof p.boost === "string");
  }
}
