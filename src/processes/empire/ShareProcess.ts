import { Tuning } from "../../config/Tuning";
import { Process } from "../../kernel/Process";
import { LabDesk } from "../../labs/LabDesk";
import { RoomView } from "../../world/RoomView";
import { SharePlan, ShareRoom, ShareSettings } from "../../trade/SharePlan";

// Shares between our own rooms by terminal: base minerals to rooms whose
// labs are short of them, and energy to a room that has run dry. It only
// decides; each sending room's Trade process has its keeper bring the
// goods to the terminal and sends them (the order is in the colony's
// memory as `share`). With fewer than two terminals it does nothing.
export class ShareProcess extends Process {
  static readonly TYPE = "share";

  static settings(): ShareSettings {
    return {
      minerals: Tuning.SHARE_MINERALS,
      mineralWant: Tuning.SHARE_MINERAL_WANT,
      mineralKeep: Tuning.SHARE_MINERAL_KEEP,
      mineralKeepNoLabs: Tuning.SHARE_MINERAL_KEEP_NO_LABS,
      mineralBatch: Tuning.SHARE_MINERAL_BATCH,
      energyLow: Tuning.SHARE_ENERGY_LOW,
      energyHigh: Tuning.SHARE_ENERGY_HIGH,
      energyBatch: Tuning.SHARE_ENERGY_BATCH,
      feedAbove: Tuning.SHARE_FEED_ABOVE,
      feedBelow: Tuning.SHARE_FEED_BELOW,
      feedBatch: Tuning.SHARE_FEED_BATCH,
      recipes: typeof COMMODITIES !== "undefined" ? (COMMODITIES as unknown as ShareSettings["recipes"]) : undefined,
      goodsBatches: Tuning.SHARE_GOODS_BATCHES,
      barKeep: Tuning.MARKET_BAR_KEEP,
      compounds: Tuning.LAB_GOALS,
      compoundWant: Tuning.SHARE_COMPOUND_WANT,
      compoundKeep: Tuning.SHARE_COMPOUND_KEEP,
      compoundBatch: Tuning.SHARE_COMPOUND_BATCH,
    };
  }

  run(): void {
    this.sleep(Tuning.SHARE_INTERVAL);
    const rooms: ShareRoom[] = [];
    for (const room of Object.values(Game.rooms)) {
      const colony = Memory.colonies?.[room.name];
      if (!room.controller?.my || !colony || !room.terminal?.my || !room.storage?.my) continue;
      const stock: Record<string, number> = {};
      const add = (part: Record<string, number> | undefined): void => {
        for (const [r, n] of Object.entries(part ?? {})) stock[r] = (stock[r] ?? 0) + n;
      };
      add(LabDesk.stockOf(room.storage));
      add(LabDesk.stockOf(room.terminal));
      let labs = 0;
      let factory: number | undefined;
      for (const s of RoomView.of(room).structures) {
        if (s.structureType === STRUCTURE_FACTORY && (s as StructureFactory).my) factory = (s as StructureFactory).level ?? 0;
        if (s.structureType !== STRUCTURE_LAB || !(s as StructureLab).my) continue;
        labs++;
        add(LabDesk.stockOf(s as StructureLab));
      }
      rooms.push({ room: room.name, stock, energy: room.storage.store[RESOURCE_ENERGY] ?? 0, labs, busy: colony.share !== undefined, attacked: colony.threat >= 2, level: room.controller.level, factory });
    }
    this.state.rooms = rooms.length;
    if (rooms.length < 2) return;
    const map = Game.map as unknown as { hasTerminalConnection?: (a: string, b: string) => boolean };
    const connected = (a: string, b: string): boolean => (typeof map.hasTerminalConnection === "function" ? map.hasTerminalConnection(a, b) : true);
    for (const send of SharePlan.sends(rooms, connected, ShareProcess.settings())) {
      Memory.colonies![send.from].share = { r: send.resource, n: send.amount, to: send.to, at: Game.time, why: send.why };
      this.decide(`${send.from} sends ${send.amount} ${send.resource} to ${send.to}: ${send.why}`);
      this.state.last = `${send.amount} ${send.resource} from ${send.from} to ${send.to} at tick ${Game.time}`;
    }
  }

  override status(): string {
    const n = (this.state.rooms as number | undefined) ?? 0;
    return n >= 2 ? `${n} terminals` : "fewer than two terminals";
  }

  explain(): string[] {
    const n = (this.state.rooms as number | undefined) ?? 0;
    return [
      "Shares between our own rooms by terminal: base minerals to rooms whose labs are short of them, boost compounds to every room with a lab (a room under attack first), energy to a room that has run dry. Nothing is bought or sold here.",
      n < 2 ? `${n} of our rooms have a terminal and storage; sharing needs two.` : `${n} rooms with a terminal. Last order: ${this.state.last ?? "none yet"}.`,
      `A room with labs wants ${Tuning.SHARE_MINERAL_WANT} of each base mineral and gives what it holds above ${Tuning.SHARE_MINERAL_KEEP}; a room without labs keeps ${Tuning.SHARE_MINERAL_KEEP_NO_LABS}. Energy goes to a room under ${Tuning.SHARE_ENERGY_LOW} in storage (twice that under attack) from one above ${Tuning.SHARE_ENERGY_HIGH}. A room with a lab wants ${Tuning.SHARE_COMPOUND_WANT} of each boost compound (twice that under attack) and gives what it holds above ${Tuning.SHARE_COMPOUND_KEEP}. A factory with a level is stocked for ${Tuning.SHARE_GOODS_BATCHES} batches of the bars and lower goods its recipes need, from a room that has no use for them. A level 8 room with over ${Tuning.SHARE_FEED_ABOVE} energy sends ${Tuning.SHARE_FEED_BATCH} at a time to a room below level 8 that holds under ${Tuning.SHARE_FEED_BELOW}. Checked every ${Tuning.SHARE_INTERVAL} ticks.`,
    ];
  }
}
