import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { MineralPlan } from "../../minerals/MineralPlan";
import { ColonyChild } from "./ColonyChild";

// Digs the room's mineral once an extractor stands on it (controller
// level 6). One miner at a time: it digs until it is full, carries the
// load to storage (or the terminal) itself, and goes back. A mineral
// gives about one unit per tick over its whole cycle, so a container
// and a hauler of its own would cost more than they bring.
export class MineralProcess extends ColonyChild {
  static readonly TYPE = "minerals";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = this.roomName;
    const mineral = view.room.find(FIND_MINERALS)[0];
    if (!mineral) {
      this.state.why = "this room has no mineral";
      return;
    }
    const type = mineral.mineralType;
    const storage = view.storage;
    const terminal = view.room.terminal;
    const stock = (storage?.store[type] ?? 0) + (terminal?.store[type] ?? 0);
    const why = MineralPlan.refusal({
      extractor: view.structures.some((s) => s.structureType === STRUCTURE_EXTRACTOR),
      amount: mineral.mineralAmount,
      stock,
      reserve: storage?.store[RESOURCE_ENERGY] ?? 0,
      store: storage !== undefined || terminal !== undefined,
      stage: this.stage,
      threat: this.colony.threat,
    });
    const key = `mineral:${mineral.id}`;
    if (why) {
      ColonyStore.withdraw(room, key);
    } else {
      ColonyStore.request(room, {
        key,
        role: "mineralMiner",
        kind: "mineralMiner",
        want: 1,
        priority: Tuning.SPAWN_PRIORITY_MINERAL,
        lead: 0,
        by: this.label,
        reason: `${mineral.mineralAmount} ${type} left in the ground, ${stock} in store`,
      });
    }
    if (this.state.why !== (why ?? "")) this.decide(why ? `Not digging the mineral: ${why}` : `Digging ${type}: ${mineral.mineralAmount} in the ground`);
    this.state.why = why ?? "";
    this.state.type = type;
    this.state.amount = mineral.mineralAmount;
    this.state.stock = stock;

    const to = storage ?? terminal;
    const miners = ColonyStore.byRole(room, "mineralMiner");
    for (const creep of miners) {
      if (creep.spawning) continue;
      const step = MineralPlan.step(
        {
          used: creep.store.getUsedCapacity(),
          free: creep.store.getFreeCapacity(),
          work: creep.body.filter((p) => p.type === WORK).length,
          ticksToLive: creep.ticksToLive ?? CREEP_LIFE_TIME,
        },
        mineral.mineralAmount,
      );
      if (step === "retire") {
        this.decide(`${creep.name} is done: ${mineral.mineralAmount <= 0 ? "the mineral is dug out" : "too old for another load"}`);
        creep.memory.gone = "mineral done";
        creep.suicide();
      } else if (step === "deliver") {
        if (!to) continue;
        const resource = (Object.keys(creep.store) as ResourceConstant[]).find((r) => creep.store[r] > 0);
        if (resource && creep.transfer(to, resource) === ERR_NOT_IN_RANGE) creep.moveTo(to, { reusePath: 20, range: 1, maxRooms: 1 });
      } else if (creep.harvest(mineral) === ERR_NOT_IN_RANGE) {
        creep.moveTo(mineral, { reusePath: 20, range: 1, maxRooms: 1 });
      }
    }
    this.state.miners = miners.length;
  }

  override status(): string {
    if (this.state.type === undefined) return (this.state.why as string | undefined) ?? "starting";
    return this.state.why ? `idle: ${this.state.why}` : `digging ${this.state.type}, ${this.state.amount} left, ${this.state.stock} in store`;
  }

  explain(): string[] {
    if (this.state.type === undefined) return [`Minerals in ${this.roomName}: ${this.state.why ?? "not looked yet"}.`];
    const lines = [`The mineral in ${this.roomName} is ${this.state.type}: ${this.state.amount} left in the ground, ${this.state.stock} held in storage and the terminal.`];
    lines.push(this.state.why ? `Not digging: ${this.state.why}.` : `Digging with ${this.state.miners ?? 0} miner. It carries each load to storage itself.`);
    lines.push(`Digging stops once the colony holds ${Tuning.MINERAL_STOCK_MAX}, and waits while storage is under ${Tuning.MINERAL_MIN_ENERGY} energy.`);
    return lines;
  }
}
