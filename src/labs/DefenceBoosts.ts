import { Tuning } from "../config/Tuning";
import { RoomView } from "../world/RoomView";
import { LabBoosts } from "./LabBoosts";
import { LabDesk } from "./LabDesk";

// Boosting a room's own defenders while it is under attack. A defender
// fresh from the spawn is sent past the labs for whatever the room
// holds enough of; it keeps fighting on the way. If the labs cannot do
// it within DEFENDER_BOOST_TICKS it goes without.
export class DefenceBoosts {
  // The compound for each fighting part, strongest first.
  static readonly TIERS: Record<string, string[]> = {
    attack: ["XUH2O", "UH2O", "UH"],
    ranged_attack: ["XKHO2", "KHO2", "KO"],
    heal: ["XLHO2", "LHO2", "LO"],
    tough: ["XGHO2", "GHO2", "GO"],
  };

  // What to boost a body with: for each kind of part, the strongest
  // compound the room holds enough of for all those parts (30 a part).
  // `promised` is what other creeps are already waiting for.
  static pick(parts: string[], stock: Record<string, number>, promised: Record<string, number> = {}): { [compound: string]: number } {
    const need: { [compound: string]: number } = {};
    for (const [kind, tiers] of Object.entries(DefenceBoosts.TIERS)) {
      const amount = parts.filter((p) => p === kind).length * 30;
      if (amount === 0) continue;
      const compound = tiers.find((c) => (stock[c] ?? 0) - (promised[c] ?? 0) >= amount);
      if (compound) need[compound] = amount;
    }
    return need;
  }

  // What to keep loaded in the labs before any defender asks: for close
  // combat first, then ranged, healing and armour, the strongest compound
  // the room holds `amount` of. `labs` is how many labs may be used.
  static standby(stock: Record<string, number>, labs: number, amount: number = Tuning.LAB_STANDBY_AMOUNT): { [compound: string]: number } {
    const keep: { [compound: string]: number } = {};
    for (const tiers of Object.values(DefenceBoosts.TIERS)) {
      if (Object.keys(keep).length >= labs) break;
      const compound = tiers.find((c) => (stock[c] ?? 0) >= amount);
      if (compound) keep[compound] = amount;
    }
    return keep;
  }

  // Called each tick for the room's defenders while dangerous attackers
  // are about. Returns how many are on their way to the labs.
  static run(view: RoomView, colony: ColonyMemory, defenders: Creep[]): number {
    let busy = 0;
    let desk: ReturnType<typeof LabDesk.look> | null = null;
    for (const creep of defenders) {
      if (creep.memory.boosted || creep.spawning) continue;
      const waiting = colony.boosts?.[creep.name];
      if (!waiting) {
        // Decide once, when it is new: an old one is not worth the compounds.
        if ((creep.ticksToLive ?? CREEP_LIFE_TIME) < Tuning.DEFENDER_BOOST_MIN_LIFE || !LabBoosts.ready(view.room.name, true)) {
          creep.memory.boosted = true;
          continue;
        }
        if (desk === null) desk = LabDesk.look(view, colony);
        const promised: Record<string, number> = {};
        for (const entry of Object.values(colony.boosts ?? {})) for (const [c, n] of Object.entries(entry.need)) promised[c] = (promised[c] ?? 0) + n;
        const need = DefenceBoosts.pick(creep.body.map((p) => p.type), desk?.stock ?? {}, promised);
        if (Object.keys(need).length === 0) {
          creep.memory.boosted = true;
          continue;
        }
        if (LabBoosts.boost(creep, need, true) === "working") busy++;
        else creep.memory.boosted = true;
        continue;
      }
      if (Game.time - waiting.at > Tuning.DEFENDER_BOOST_TICKS) {
        LabBoosts.cancel(colony, creep.name);
        creep.memory.boosted = true;
        continue;
      }
      if (LabBoosts.boost(creep, waiting.need, true) === "working") busy++;
      else creep.memory.boosted = true;
    }
    return busy;
  }
}
