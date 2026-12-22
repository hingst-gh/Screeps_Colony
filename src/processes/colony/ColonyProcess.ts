import { Process } from "../../kernel/Process";

// One per owned room. Everything a room does will hang under this process,
// so a colony is one visible branch of the tree and can run by itself.
//
// In this first version it only observes its room. The next plan gives it
// children: stage, spawning, mining, hauling, building, upgrading, defense.
export class ColonyProcess extends Process {
  static readonly TYPE = "colony";

  private get roomName(): string {
    return this.state.room as string;
  }

  run(): void {
    const room = Game.rooms[this.roomName];
    if (!room || !room.controller?.my) {
      // The empire process removes colonies for lost rooms. Until it runs,
      // just note what was seen instead of failing.
      this.state.visible = false;
      return;
    }
    this.state.visible = true;
    this.state.level = room.controller.level;
    this.state.energy = room.energyAvailable;
    this.state.energyCapacity = room.energyCapacityAvailable;
  }

  override status(): string {
    if (this.state.visible === false) return "room not visible";
    if (this.state.level === undefined) return "starting";
    return `controller level ${this.state.level}, energy ${this.state.energy}/${this.state.energyCapacity}`;
  }

  explain(): string[] {
    if (this.state.visible === false) {
      return [`Cannot see room ${this.roomName} or no longer own it. Waiting for the empire process to decide.`];
    }
    return [
      `Runs room ${this.roomName}.`,
      `Controller level ${this.state.level ?? "unknown"}, spawn energy ${this.state.energy ?? "?"} of ${this.state.energyCapacity ?? "?"}.`,
      "This version only observes the room. It does not spawn or direct creeps yet.",
    ];
  }
}
