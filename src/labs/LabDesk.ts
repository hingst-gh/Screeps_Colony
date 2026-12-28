import { Tuning } from "../config/Tuning";
import { RoomView } from "../world/RoomView";
import { LabJob, LabPlan, LabRoles, LabState, Reaction, Reactions } from "./LabPlan";

// One look at a room's labs: what they hold, which feed, which are set
// aside for boosting, and what the keeper should carry. The lab process
// and the trade process (which runs the keeper) both read it, so it is
// worked out from the room and the colony's memory alone.
export interface LabView {
  labs: StructureLab[];
  states: LabState[];
  roles: LabRoles;
  boosts: Record<string, { compound: string; amount: number }>;
  reaction?: Reaction;
  stock: Record<string, number>; // storage, terminal and labs together
  jobs: LabJob[];
}

export class LabDesk {
  // The game's reaction table. Absent in a test world without labs.
  static table(): Reactions {
    return typeof REACTIONS === "undefined" ? {} : (REACTIONS as unknown as Reactions);
  }

  static stockOf(holder: { store: StoreDefinition } | undefined): Record<string, number> | undefined {
    if (!holder) return undefined;
    const stock: Record<string, number> = {};
    for (const resource of Object.keys(holder.store) as ResourceConstant[]) {
      const amount = holder.store[resource];
      if (typeof amount === "number" && amount > 0) stock[resource] = amount;
    }
    return stock;
  }

  static look(view: RoomView, colony: ColonyMemory): LabView | undefined {
    const labs = view.structures.filter((s): s is StructureLab => s.structureType === STRUCTURE_LAB && s.my);
    if (labs.length === 0) return undefined;
    // In building order, so the roles stay the same from tick to tick.
    const block = colony.labs;
    const rank = (lab: StructureLab): number => {
      const i = block ? LabPlan.STAMP.findIndex((p) => block.x + p.x === lab.pos.x && block.y + p.y === lab.pos.y) : -1;
      return i < 0 ? 100 : i;
    };
    labs.sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1));
    const states: LabState[] = labs.map((lab) => {
      const mineral = lab.mineralType ?? undefined;
      return {
        id: lab.id,
        x: lab.pos.x,
        y: lab.pos.y,
        mineral,
        amount: mineral ? (lab.store[mineral] ?? 0) : 0,
        energy: lab.store[RESOURCE_ENERGY] ?? 0,
        cooldown: lab.cooldown ?? 0,
      };
    });
    const roles = LabPlan.roles(states);
    const storage = LabDesk.stockOf(view.storage);
    const terminal = LabDesk.stockOf(view.room.terminal?.my ? view.room.terminal : undefined);
    const stock: Record<string, number> = {};
    for (const part of [storage, terminal]) for (const [r, n] of Object.entries(part ?? {})) stock[r] = (stock[r] ?? 0) + n;
    for (const lab of states) if (lab.mineral) stock[lab.mineral] = (stock[lab.mineral] ?? 0) + lab.amount;

    // What the creeps waiting for a boost still need, added up.
    const wanted: Record<string, number> = {};
    for (const entry of Object.values(colony.boosts ?? {})) {
      for (const [compound, amount] of Object.entries(entry.need)) if (!(entry.done ?? []).includes(compound)) wanted[compound] = (wanted[compound] ?? 0) + amount;
    }
    // What a squad told us it will ask for (LabBoosts.prepare): loaded
    // before its creeps come. The creeps' own requests are part of it.
    for (const [compound, amount] of Object.entries(colony.prep?.need ?? {})) wanted[compound] = Math.max(wanted[compound] ?? 0, amount);
    // On alert, what is kept loaded before anyone asks.
    for (const [compound, amount] of Object.entries(colony.standby ?? {})) wanted[compound] = Math.max(wanted[compound] ?? 0, amount);
    const boosts = LabPlan.assign(states, roles, Object.entries(wanted).map(([compound, amount]) => ({ compound, amount })));

    const r = colony.labs?.r;
    const reaction = r ? { a: r[0], b: r[1], product: r[2] } : undefined;
    const jobs = LabPlan.jobs({ labs: states, roles, reaction, boosts, storage, terminal, batch: Tuning.LAB_BATCH, low: Tuning.LAB_FEEDER_LOW, unloadAt: Tuning.LAB_UNLOAD_AT });
    return { labs, states, roles, boosts, reaction, stock, jobs };
  }
}
