import { Tuning } from "../../config/Tuning";
import { SiegePlan } from "../../defense/SiegePlan";
import { Downgrade } from "../../upgrade/Downgrade";
import { ColonyChild } from "./ColonyChild";

// Runs the colony's links. A link beside a source sends what its miner
// hands it to the controller's link while that has room, and otherwise
// to the link beside storage, where haulers move it into storage. The
// link beside storage sends to the controller's link what haulers load
// into it. That replaces carrying energy the whole way.
export class LinkProcess extends ColonyChild {
  static readonly TYPE = "links";

  // Is storage so low that the controller's link gets nothing for now?
  // The same line under which haulers stop filling the upgraders'
  // container (SiegePlan.savingLine), unless the controller is close
  // to losing its level. Without this the links at the sources fed the
  // controller past an empty storage: seen in a season room, storage
  // at 0 with a reserve of 2,500 kept, builders empty, and one large
  // upgrader taking all that was left over through the links.
  //   stored: energy in storage; floor: the reserve kept for now
  static saving(stored: number | undefined, floor: number | undefined, ticksToDowngrade: number, level: number): boolean {
    if (stored === undefined || floor === undefined) return false;
    return stored < SiegePlan.savingLine(floor) && ticksToDowngrade >= Downgrade.guardBelow(level);
  }

  run(): void {
    const view = this.view;
    if (!view) return;
    const hub = view.hubLink;
    const to = view.controllerLink;
    const sources = hub ? view.sourceLinks : [];
    this.state.ready = hub !== undefined && (to !== undefined || sources.length > 0);
    this.state.sources = sources.length;
    if (!hub) return;
    // Room left in each receiver this tick, counting what is sent now.
    const controller = view.room.controller;
    const saving = LinkProcess.saving(view.storage?.store[RESOURCE_ENERGY], this.colony.reserveFrom?.now, controller?.ticksToDowngrade ?? 0, controller?.level ?? 0);
    this.state.saving = saving;
    let atController = to && !saving ? to.store.getFreeCapacity(RESOURCE_ENERGY) : 0;
    let atHub = hub.store.getFreeCapacity(RESOURCE_ENERGY);
    for (const from of sources) {
      const held = from.store[RESOURCE_ENERGY];
      if (from.cooldown > 0 || held < Tuning.LINK_SEND_MIN) continue;
      // The controller first: that energy is used where it lands.
      if (to && atController >= Tuning.LINK_SEND_MIN) {
        const amount = Math.min(held, atController);
        if (from.transferEnergy(to, amount) === OK) {
          atController -= amount;
          this.state.direct = ((this.state.direct as number | undefined) ?? 0) + amount;
          this.state.last = Game.time;
        }
      } else if (atHub >= Tuning.LINK_SEND_MIN) {
        const amount = Math.min(held, atHub);
        if (from.transferEnergy(hub, amount) === OK) {
          atHub -= amount;
          this.state.home = ((this.state.home as number | undefined) ?? 0) + amount;
          this.state.last = Game.time;
        }
      }
    }
    if (!to) return;
    const held = hub.store[RESOURCE_ENERGY];
    if (hub.cooldown > 0 || held < Tuning.LINK_SEND_MIN || atController < Tuning.LINK_SEND_MIN) return;
    const amount = Math.min(held, atController);
    if (hub.transferEnergy(to, amount) === OK) {
      this.state.sent = ((this.state.sent as number) ?? 0) + amount;
      this.state.last = Game.time;
    }
  }

  override status(): string {
    if (!this.state.ready) return "no working pair of links";
    const n = (this.state.sources as number | undefined) ?? 0;
    return `${((this.state.sent as number | undefined) ?? 0) + ((this.state.direct as number | undefined) ?? 0)} energy sent to the controller` + (n > 0 ? `, ${this.state.home ?? 0} from ${n} source links to storage` : "");
  }

  explain(): string[] {
    const plan = this.colony.clink;
    const slinks = Object.entries(this.colony.slinks ?? {});
    const sourceLines = slinks.map(([id, s]) =>
      s.ok
        ? `  Source ${id}: a link at ${s.x},${s.y} beside its digging tile, ${s.d} steps from storage.`
        : `  Source ${id}: no link. It is ${s.d} steps from storage; under ${Tuning.LINK_MIN_DISTANCE} steps carrying costs less than the ${Math.round(LINK_LOSS_RATIO * 100)}% a link loses.`,
    );
    const order = `When the level allows fewer links than are worth having, the one beside storage comes first, then the others by distance times the energy through them each tick (a source ${Tuning.LINK_SOURCE_FLOW}, the controller ${Tuning.LINK_CONTROLLER_FLOW}).`;
    if (!this.state.ready) {
      return [
        "Sends energy between links: from the sources and from storage to the controller.",
        !plan
          ? "No links are planned yet: they need storage and controller level 5."
          : plan.ok
            ? `Planned: a link by the controller at ${plan.x},${plan.y}, ${plan.d} steps from storage, and one beside storage. Not both built yet.`
            : `No link by the controller: it is ${plan.d} steps from storage. Under ${Tuning.LINK_MIN_DISTANCE} steps, carrying costs less than the ${Math.round(LINK_LOSS_RATIO * 100)}% a link loses.`,
        ...sourceLines,
        order,
      ];
    }
    return [
      ...(this.state.saving ? ["Nothing goes to the controller's link for now: storage is under the reserve kept back in quiet times, so the sources' links send to the link beside storage and haulers put it in storage."] : []),
      "Sends energy between links. A source's link sends to the controller's link while that has room, otherwise to the link beside storage, which haulers empty into storage. The link beside storage sends to the controller's link what haulers load into it.",
      `Sent so far: ${this.state.sent ?? 0} from storage to the controller, ${this.state.direct ?? 0} from sources to the controller, ${this.state.home ?? 0} from sources to storage; last at tick ${this.state.last ?? "never"}. A link loses ${Math.round(LINK_LOSS_RATIO * 100)}% of what it sends.`,
      `A link sends once it holds ${Tuning.LINK_SEND_MIN} and the receiver has room for that much.`,
      ...sourceLines,
      order,
    ];
  }
}
