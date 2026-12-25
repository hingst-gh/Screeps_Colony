import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { Lifecycle } from "../../creeps/Lifecycle";
import { Matcher } from "../../hauling/Matcher";
import { MiningPlan } from "../../mining/MiningPlan";
import { ColonyChild } from "./ColonyChild";

// One per energy source, from the first tick. It keeps enough miners on
// the source to dig a little more than the source refills, as far as
// there are tiles to stand on, and hands the tile over when a bigger or
// younger miner arrives.
// Miners never carry anything: what they dig drops into the container, or
// onto the ground, for haulers and pioneers to collect.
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

    // Handover. The weakest, then oldest, miner on a digging spot steps
    // aside for good when more have arrived than the source may have, or
    // when the others dig all the source refills without it. On a source
    // with a single tile that is what lets the successor in.
    // Decided before the miners are counted for the spawn: a wish that
    // still counted the one stepping aside made the spawn start another
    // miner in the same tick, which then pushed out the next, for ever.
    const spots = view.spotsAt(source);
    const works = (c: Creep): number => c.body.filter((p) => p.type === "work").length;
    const places = Math.min(spots, Tuning.MINERS_PER_SOURCE_MAX);
    const arrived = mine.filter((c) => !c.spawning && c.pos.getRangeTo(source) <= 2);
    const digging = arrived.filter((c) => c.pos.isNearTo(source));
    const out = [...digging].sort((x, y) => works(x) - works(y) || (x.ticksToLive ?? 0) - (y.ticksToLive ?? 0))[0];
    const crowded = arrived.length > places && (digging.length > places || arrived.length > digging.length);
    const spare = out !== undefined && arrived.length > 1 && arrived.reduce((sum, c) => sum + (c === out ? 0 : works(c)), 0) >= MiningPlan.BREAK_EVEN_WORK;
    if (out && (crowded || spare)) {
      const successor = arrived.find((c) => c !== out)!;
      this.decide(`${out.name} (${works(out)} WORK, ${out.ticksToLive} ticks left) made way for ${successor.name} (${works(successor)} WORK)`);
      out.memory.gone = "made way";
      out.suicide();
      mine = mine.filter((c) => c !== out);
    }

    // How many miners this source should have, from its digging spots,
    // the WORK already on it and what the room can build (mining/MiningPlan.ts).
    const capacity = view.room.energyCapacityAvailable;
    // With a link beside the digging tile the miner carries two CARRY
    // parts and hands what it digs to the link.
    const link = view.sourceLink(source.id);
    const linked = link !== undefined && Bodies.build("linkMiner", capacity).length > 0;
    const kind = linked ? "linkMiner" : "miner";
    const best = Bodies.build(kind, capacity);
    const anchor = view.spawns[0];
    const lead = Lifecycle.lead(best, anchor ? Matcher.range(anchor.pos, source.pos) : Tuning.REPLACE_DEFAULT_DISTANCE);
    const counted = mine.filter((c) => Lifecycle.counts(c, lead));
    const plan = MiningPlan.decide({
      spots,
      stage: this.stage,
      works: counted.map(works),
      bestWork: best.filter((p) => p === "work").length,
    });
    // A young colony's parent sends this source's miner (Expansion marks
    // it every run): then this room orders none of its own.
    const sent = Game.time - (this.colony.minersSent?.[this.sourceId] ?? -Infinity) <= Tuning.MINER_SENT_TICKS;
    if (sent) ColonyStore.withdraw(this.roomName, `miner:${this.sourceId}`);
    if (plan.want > 0 && !sent) {
      ColonyStore.request(this.roomName, {
        key: `miner:${this.sourceId}`,
        role: "miner",
        kind,
        want: plan.want,
        // In stage 1 the first pioneers come first: a miner alone carries
        // nothing. Once enough of them carry, a miner is worth more than
        // one more pioneer, which digs with a single WORK part and walks
        // most of the time.
        priority:
          this.stage >= 2
            ? Tuning.SPAWN_PRIORITY_MINER
            : ColonyStore.byRole(this.roomName, "pioneer").length >= Tuning.EARLY_MINER_AFTER_PIONEERS
              ? Tuning.SPAWN_PRIORITY_EARLY_MINER
              : Tuning.SPAWN_PRIORITY_EARLY_MINER_WAITING,
        memory: { src: this.sourceId },
        lead,
        // A successor is only worth building at full size; a first miner
        // may be whatever the room can afford.
        fullOnly: counted.length > 0,
        by: this.label,
        reason: plan.reason,
      });
    }
    if (plan.want > counted.length && this.state.plan !== plan.reason) this.decide(`Wants ${plan.want} miners: ${plan.reason}`);
    this.state.plan = plan.reason;
    this.state.want = plan.want;
    this.state.work = mine.reduce((sum, c) => sum + works(c), 0);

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
    // Beside a link: hand over what is aboard before it overflows into
    // the container. Digging and handing over fit in the same tick.
    if (link) {
      let room = link.store.getFreeCapacity(RESOURCE_ENERGY);
      for (const creep of mine) {
        const aboard = creep.store[RESOURCE_ENERGY];
        if (creep.spawning || aboard === 0 || room <= 0 || !creep.pos.isNearTo(link)) continue;
        if (creep.store.getFreeCapacity() > 2 * works(creep)) continue;
        if (creep.transfer(link, RESOURCE_ENERGY, Math.min(aboard, room)) === OK) {
          room -= Math.min(aboard, room);
          this.state.linked = ((this.state.linked as number | undefined) ?? 0) + Math.min(aboard, room + aboard);
        }
      }
    }
    this.state.link = link ? `holds ${link.store[RESOURCE_ENERGY]}` : "";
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
    return ((this.state.want as number) ?? 0) > 0 ? "WAITING no miner alive" : "no miner wanted";
  }

  explain(): string[] {
    const miners = (this.state.miners as string[] | undefined) ?? [];
    const lines = [`Source ${this.sourceId} in ${this.roomName}, ${this.state.energy ?? "?"} energy left in it.`];
    lines.push(`Container: ${this.state.container ?? "unknown"}.`);
    if (this.state.link) lines.push(`Link beside the digging tile: ${this.state.link}. The miner hands what it digs to the link, which sends it to the controller's link or to the one beside storage; ${this.state.linked ?? 0} handed over so far. What does not fit falls into the container, and haulers fetch it.`);
    if (miners.length > 0) lines.push(`Miners: ${miners.join(", ")} with ${this.state.work ?? 0} WORK together. A source refills what ${MiningPlan.BREAK_EVEN_WORK} WORK dig; the aim is ${MiningPlan.targetWork()}.`);
    lines.push(`Wants ${this.state.want ?? 0} miners: ${this.state.plan ?? "not decided yet"}.`);
    return lines;
  }
}
