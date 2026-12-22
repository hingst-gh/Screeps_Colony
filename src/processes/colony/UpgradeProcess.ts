import { ColonyStore } from "../../colony/ColonyStore";
import { Tuning } from "../../config/Tuning";
import { WorkerDuties } from "../../creeps/WorkerDuties";
import { ColonyChild } from "./ColonyChild";

// Keeps the controller upgrading. One upgrader is the baseline; more are
// added when energy is piling up unused, so surplus turns into progress
// instead of sitting in containers.
export class UpgradeProcess extends ColonyChild {
  static readonly TYPE = "upgrade";

  run(): void {
    const view = this.view;
    if (!view) return;
    const room = this.roomName;
    const upgraders = ColonyStore.byRole(room, "upgrader");

    let want = 0;
    const spare = view.containers.reduce((sum, c) => sum + c.store[RESOURCE_ENERGY], 0) +
      (view.storage?.store[RESOURCE_ENERGY] ?? 0);
    if (this.stage >= 2) {
      want = Math.min(Tuning.UPGRADERS_MAX, 1 + Math.floor(spare / Tuning.UPGRADER_PER_SPARE_ENERGY));
      ColonyStore.request(room, {
        key: "upgrader",
        role: "upgrader",
        // The heavy, slow upgrader body only pays off once energy is
        // delivered beside the controller. Until then, a general worker.
        kind: view.controllerContainer ? "upgrader" : "worker",
        want,
        priority: Tuning.SPAWN_PRIORITY_UPGRADER,
        by: this.label,
        reason: `1 upgrader plus 1 per ${Tuning.UPGRADER_PER_SPARE_ENERGY} spare energy (${spare} spare)`,
      });
    }

    const allowHarvest = ColonyStore.byRole(room, "miner").length === 0;
    for (const creep of upgraders) {
      WorkerDuties.assign(creep, view, ["upgrade"], { by: this.label, allowHarvest });
    }

    const controller = view.room.controller!;
    this.state.have = upgraders.length;
    this.state.want = want;
    this.state.spare = spare;
    this.state.level = controller.level;
    this.state.progress = controller.progressTotal
      ? Math.floor((100 * controller.progress) / controller.progressTotal)
      : 100;
    this.state.downgrade = controller.ticksToDowngrade;
  }

  override status(): string {
    return `level ${this.state.level ?? "?"} (${this.state.progress ?? 0}%), ${this.state.have ?? 0} upgraders, want ${this.state.want ?? 0}`;
  }

  explain(): string[] {
    const lines = [
      `Controller level ${this.state.level ?? "?"}, ${this.state.progress ?? 0}% of the way to the next. Downgrades in ${this.state.downgrade ?? "?"} ticks if left alone.`,
      `Has ${this.state.have ?? 0} upgraders, wants ${this.state.want ?? 0}. Spare energy: ${this.state.spare ?? 0}.`,
    ];
    lines.push(
      this.stage < 2
        ? "Stage 1: pioneers upgrade when nothing else needs doing, so no upgraders are ordered."
        : `Rule: 1 upgrader, plus 1 for every ${Tuning.UPGRADER_PER_SPARE_ENERGY} energy sitting unused, up to ${Tuning.UPGRADERS_MAX}.`,
    );
    return lines;
  }
}
