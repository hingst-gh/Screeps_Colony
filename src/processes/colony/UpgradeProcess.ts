import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { Bodies } from "../../creeps/Bodies";
import { Lifecycle } from "../../creeps/Lifecycle";
import { WorkerDuties } from "../../creeps/WorkerDuties";
import { Matcher } from "../../hauling/Matcher";
import { UpgradePlan } from "../../upgrade/UpgradePlan";
import { ColonyChild } from "./ColonyChild";

// Keeps the controller upgrading, with two kinds of creep.
//
// The standard upgrader works like a miner: nearly all WORK, one MOVE. It
// walks to the container by the controller once and stays there, fed by
// haulers.
//
// Excess upgraders are for energy that piles up unused elsewhere. They
// have a balanced body, fetch energy wherever it lies in the room, and
// are no bigger and no more numerous than the excess calls for.
export class UpgradeProcess extends ColonyChild {
  static readonly TYPE = "upgrade";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = this.roomName;
    const upgraders = ColonyStore.byRole(room, "upgrader");
    const roamers = ColonyStore.byRole(room, "excessUpgrader");
    const box = view.controllerContainer;
    const capacity = view.room.energyCapacityAvailable;

    // Unused energy, not counting the controller's own container, which
    // is the standard upgrader's supply.
    const spare =
      view.containers.reduce((sum, c) => sum + (c.id === box?.id ? 0 : c.store[RESOURCE_ENERGY]), 0) +
      (view.storage?.store[RESOURCE_ENERGY] ?? 0);
    const excess = UpgradePlan.excess(spare, capacity);
    let want = 0;
    if (this.stage >= 2) {
      want = Tuning.UPGRADERS_STANDARD;
      // The heavy body only pays off once energy is delivered beside the
      // controller. Until then, a general worker.
      const kind = box ? "upgrader" : "worker";
      // With one MOVE it walks slowly, so its successor is ordered early
      // enough to be made and to walk there before the old one dies.
      const spawn = view.spawns[0];
      const walk = box && spawn ? Math.ceil(Matcher.range(spawn.pos, box.pos) * Tuning.HAUL_DETOUR) : Tuning.REPLACE_DEFAULT_DISTANCE;
      ColonyStore.request(room, {
        key: "upgrader",
        role: "upgrader",
        kind,
        want,
        priority: Tuning.SPAWN_PRIORITY_UPGRADER,
        lead: Lifecycle.lead(Bodies.build(kind, capacity), walk),
        by: this.label,
        reason: box ? "the standard upgrader, standing at the container by the controller" : "upgrading until the container by the controller is built",
      });
      if (excess.count > 0) {
        ColonyStore.request(room, {
          key: "upgrader:excess",
          role: "excessUpgrader",
          kind: "worker",
          want: excess.count,
          max: excess.energy,
          priority: Tuning.SPAWN_PRIORITY_EXCESS_UPGRADER,
          by: this.label,
          reason: `${spare} energy lies unused; spending what is over ${Tuning.EXCESS_RESERVE_ENERGY} within ${Tuning.EXCESS_SPEND_TICKS} ticks takes ${excess.count} with ${excess.works} WORK each`,
        });
      } else {
        ColonyStore.withdraw(room, "upgrader:excess");
      }
    }

    const allowHarvest = ColonyStore.byRole(room, "miner").length === 0;
    for (const creep of upgraders) {
      // Once its container stands, the standard upgrader takes energy
      // only from it, or from what lies right beside it. It does not go
      // looking elsewhere.
      const only = box ? { x: box.pos.x, y: box.pos.y, range: 1 } : undefined;
      WorkerDuties.assign(creep, view, ["upgrade"], { by: this.label, allowHarvest: allowHarvest && !box, only });
    }
    for (const creep of roamers) {
      WorkerDuties.assign(creep, view, ["upgrade"], { by: this.label, allowHarvest: false, topUp: true, skip: box?.id });
    }

    const controller = view.room.controller!;
    this.state.have = upgraders.length;
    this.state.want = want;
    this.state.spare = spare;
    this.state.roamers = roamers.length;
    this.state.wantRoamers = this.stage >= 2 ? excess.count : 0;
    this.state.roamerWorks = excess.works;
    this.state.level = controller.level;
    this.state.progress = controller.progressTotal
      ? Math.floor((100 * controller.progress) / controller.progressTotal)
      : 100;
    this.state.downgrade = controller.ticksToDowngrade;
  }

  override status(): string {
    return `level ${this.state.level ?? "?"} (${this.state.progress ?? 0}%), ${this.state.have ?? 0} of ${this.state.want ?? 0} standard upgraders, ${this.state.roamers ?? 0} of ${this.state.wantRoamers ?? 0} for excess`;
  }

  explain(): string[] {
    const lines = [
      `Controller level ${this.state.level ?? "?"}, ${this.state.progress ?? 0}% of the way to the next. Downgrades in ${this.state.downgrade ?? "?"} ticks if left alone.`,
      `Has ${this.state.have ?? 0} standard upgraders, wants ${this.state.want ?? 0}. Has ${this.state.roamers ?? 0} excess upgraders, wants ${this.state.wantRoamers ?? 0}${this.state.wantRoamers ? ` with ${this.state.roamerWorks} WORK each` : ""}. Unused energy away from the controller: ${this.state.spare ?? 0}.`,
    ];
    lines.push(
      this.stage < 2
        ? "Stage 1: pioneers upgrade when nothing else needs doing, so no upgraders are ordered."
        : `Rule: ${Tuning.UPGRADERS_STANDARD} standard upgrader that stays at the container by the controller. Unused energy over ${Tuning.EXCESS_RESERVE_ENERGY} is to be spent within ${Tuning.EXCESS_SPEND_TICKS} ticks by excess upgraders that fetch it themselves: one WORK part per energy per tick, in as few creeps as the spawn's capacity allows, up to ${Tuning.EXCESS_UPGRADERS_MAX}.`,
    );
    return lines;
  }
}
