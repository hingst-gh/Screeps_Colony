import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { ColonyChild } from "./ColonyChild";

// One per energy source. From stage 2 it keeps one miner parked on the
// source's container, digging without pause. The miner never carries
// anything: what it digs drops into the container for haulers to collect.
export class MiningProcess extends ColonyChild {
  static readonly TYPE = "mining";

  private get sourceId(): string {
    return this.state.source as string;
  }

  run(): void {
    const view = this.view;
    if (!view) return;
    const source = view.sources.find((s) => s.id === this.sourceId);
    if (!source) return;

    const miners = ColonyStore.byRole(this.roomName, "miner");
    // Take in a miner that belongs to no source yet (adopted from the old
    // bot), if this source has none.
    let mine = miners.filter((c) => c.memory.src === this.sourceId);
    if (mine.length === 0) {
      const spare = miners.find((c) => !c.memory.src);
      if (spare) {
        spare.memory.src = this.sourceId;
        spare.memory.req = `miner:${this.sourceId}`;
        mine = [spare];
        this.decide(`Took in ${spare.name}, a miner with no source`);
      }
    }

    const cramped = view.spotsAt(source) <= Tuning.CRAMPED_SOURCE_SPOTS;
    this.state.cramped = cramped;
    if (this.stage >= 2 || cramped) {
      ColonyStore.request(this.roomName, {
        key: `miner:${this.sourceId}`,
        role: "miner",
        kind: "miner",
        want: 1,
        // In stage 1 the pioneers come first: a miner alone carries nothing.
        priority: this.stage >= 2 ? Tuning.SPAWN_PRIORITY_MINER : Tuning.SPAWN_PRIORITY_EARLY_MINER,
        memory: { src: this.sourceId },
        by: this.label,
        reason: this.stage >= 2 ? "one miner per source from stage 2" : `only ${view.spotsAt(source)} digging spots, so one miner digs and pioneers carry`,
      });
    }

    // The container (or its building site) beside the source, if any.
    const box =
      view.containers.find((c) => c.pos.isNearTo(source)) ??
      view.sites.find((s) => s.structureType === STRUCTURE_CONTAINER && s.pos.isNearTo(source));

    for (const creep of mine) {
      if (creep.spawning || creep.memory.task) continue;
      creep.memory.task = {
        t: "mine",
        id: source.id,
        x: box?.pos.x,
        y: box?.pos.y,
        by: this.label,
        why: box ? "digging from the container tile" : "digging beside the source (no container yet)",
      };
    }
    // Keep the standing spot current once a container appears.
    for (const creep of mine) {
      const task = creep.memory.task;
      if (task?.t === "mine" && box && (task.x !== box.pos.x || task.y !== box.pos.y)) {
        task.x = box.pos.x;
        task.y = box.pos.y;
      }
    }

    this.state.miners = mine.map((c) => c.name);
    this.state.container = box ? ("progress" in box ? "being built" : `holds ${box.store[RESOURCE_ENERGY]}`) : "none";
    this.state.energy = source.energy;
  }

  override status(): string {
    const miners = (this.state.miners as string[] | undefined) ?? [];
    if (miners.length > 0) return `ok, miner ${miners[0]}, container ${this.state.container}`;
    return this.stage >= 2 || this.state.cramped ? "WAITING no miner alive" : "dug by pioneers (stage 1)";
  }

  explain(): string[] {
    const miners = (this.state.miners as string[] | undefined) ?? [];
    const lines = [`Source ${this.sourceId} in ${this.roomName}, ${this.state.energy ?? "?"} energy left in it.`];
    lines.push(`Container: ${this.state.container ?? "unknown"}.`);
    if (miners.length > 0) lines.push(`Miner: ${miners.join(", ")}.`);
    else if (this.state.cramped && this.stage < 2) lines.push(`This source has room for very few creeps, so a miner is ordered already in stage 1 (priority ${Tuning.SPAWN_PRIORITY_EARLY_MINER}, after the pioneers).`);
    else if (this.stage >= 2) lines.push(`Needs 1 miner, has 0. Asked Spawn ${this.roomName} for one (priority ${Tuning.SPAWN_PRIORITY_MINER}).`);
    else lines.push("Stage 1: no miner is ordered yet. Pioneers dig this source themselves.");
    return lines;
  }
}
