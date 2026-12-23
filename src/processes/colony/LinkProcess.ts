import { Tuning } from "../../config/Tuning";
import { ColonyChild } from "./ColonyChild";

// Runs the colony's links. Haulers load the link beside storage; this
// sends its energy to the controller's link, where upgraders draw from
// it. That replaces carrying energy the whole way.
export class LinkProcess extends ColonyChild {
  static readonly TYPE = "links";

  run(): void {
    const view = this.view;
    if (!view) return;
    const from = view.hubLink;
    const to = view.controllerLink;
    this.state.ready = from !== undefined && to !== undefined;
    if (!from || !to) return;
    const room = to.store.getFreeCapacity(RESOURCE_ENERGY);
    const held = from.store[RESOURCE_ENERGY];
    if (from.cooldown > 0 || held < Tuning.LINK_SEND_MIN || room < Tuning.LINK_SEND_MIN) return;
    const amount = Math.min(held, room);
    if (from.transferEnergy(to, amount) === OK) {
      this.state.sent = ((this.state.sent as number) ?? 0) + amount;
      this.state.last = Game.time;
    }
  }

  override status(): string {
    return this.state.ready ? `${this.state.sent ?? 0} energy sent to the controller` : "no working pair of links";
  }

  explain(): string[] {
    const plan = this.colony.clink;
    if (!this.state.ready) {
      return [
        "Sends energy from the link beside storage to the controller's link.",
        !plan
          ? "No links are planned yet: they need storage and controller level 5."
          : plan.ok
            ? `Planned: a link by the controller at ${plan.x},${plan.y}, ${plan.d} steps from storage, and one beside storage. Not both built yet.`
            : `Not built: the controller is ${plan.d} steps from storage. Under ${Tuning.LINK_MIN_DISTANCE} steps, carrying costs less than the ${Math.round(LINK_LOSS_RATIO * 100)}% a link loses.`,
      ];
    }
    return [
      "Sends energy from the link beside storage to the controller's link, where upgraders draw from it.",
      `Sent so far: ${this.state.sent ?? 0} energy; last at tick ${this.state.last ?? "never"}. A link loses ${Math.round(LINK_LOSS_RATIO * 100)}% of what it sends.`,
      `It sends once it holds ${Tuning.LINK_SEND_MIN} and the controller's link has room for that much.`,
    ];
  }
}
