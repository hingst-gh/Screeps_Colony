import { Stages } from "../../config/Stages";
import { ColonyChild } from "./ColonyChild";

// Works out which stage the colony is in from what it has built, and
// records it for the other processes to read.
export class StageProcess extends ColonyChild {
  static readonly TYPE = "stage";

  run(): void {
    const view = this.view;
    if (!view) return;
    const controller = view.room.controller!;
    const stage = Stages.compute({
      level: controller.level,
      energyCapacity: view.room.energyCapacityAvailable,
      hasStorage: view.storage !== undefined,
      hasTerminal: view.room.terminal !== undefined && view.room.terminal.my,
    });
    const colony = this.colony;
    if (stage !== colony.stage) {
      this.decide(
        `Stage ${colony.stage} ${Stages.title(colony.stage)} -> ${stage} ${Stages.title(stage)} ` +
          `(level ${controller.level}, capacity ${view.room.energyCapacityAvailable})`,
      );
      colony.stage = stage;
      colony.stageSince = Game.time;
    }
    this.sleep(10);
  }

  override status(): string {
    return `stage ${this.stage} ${Stages.title(this.stage)}`;
  }

  explain(): string[] {
    const info = Stages.INFO[this.stage];
    const next = Stages.INFO[this.stage + 1];
    const lines = [
      `${this.roomName} is in stage ${this.stage}, ${info.name}, since tick ${this.colony.stageSince}.`,
      `Aim: ${info.aims}`,
    ];
    if (next) lines.push(`Next is stage ${this.stage + 1}, ${next.name}, entered with ${next.entered}.`);
    return lines;
  }
}
