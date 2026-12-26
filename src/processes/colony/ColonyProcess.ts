import { ColonyStore } from "../../colony/ColonyStore";
import { Stages } from "../../config/Stages";
import { Adoption } from "../../creeps/Adoption";
import { Priority } from "../../kernel/ProcessRecord";
import { RoomView } from "../../world/RoomView";
import { ColonyChild } from "./ColonyChild";

// One per owned room. It does no room work itself: it starts the processes
// that do, and keeps them matched to the room (one mining process per
// source). Everything a room does hangs under this one branch, and the
// branch needs nothing from outside to run.
export class ColonyProcess extends ColonyChild {
  static readonly TYPE = "colony";

  // The fixed children of every colony and how important each is.
  private static readonly CHILDREN: Array<[type: string, name: string, priority: Priority]> = [
    ["stage", "Stage", "normal"],
    ["defense", "Defense", "critical"],
    ["spawn", "Spawn", "critical"],
    ["pioneers", "Pioneers", "critical"],
    ["hauling", "Hauling", "high"],
    ["build", "Build", "normal"],
    ["upgrade", "Upgrade", "normal"],
    ["scout", "Scout", "low"],
    ["observer", "Observer", "low"],
    ["outposts", "Outposts", "normal"],
    ["reserve", "Reserve", "normal"],
    ["guard", "Guard", "high"],
    ["keepers", "Keepers", "high"],
    ["strongholds", "Strongholds", "low"],
    ["links", "Links", "high"],
    ["walls", "Walls", "low"],
    ["gates", "Gates", "normal"],
    ["minerals", "Minerals", "low"],
    ["labs", "Labs", "low"],
    ["nukes", "Nukes", "low"],
    ["trade", "Trade", "low"],
    ["deposits", "Deposits", "low"],
    ["bank", "Bank", "normal"],
    ["power", "Power", "low"],
  ];

  run(): void {
    const room = this.room;
    if (!room) {
      // The empire process removes colonies for lost rooms. Until it runs,
      // note what was seen instead of failing.
      this.state.visible = false;
      return;
    }
    this.state.visible = true;
    const name = this.roomName;
    ColonyStore.of(name);

    for (const [type, label, priority] of ColonyProcess.CHILDREN) {
      this.ensureChild(type, `${label} ${name}`, priority, { room: name });
    }
    // One mining process per source, lettered A, B in a fixed order.
    RoomView.of(room).sources.forEach((source, i) => {
      const label = `Mining ${name} ${String.fromCharCode(65 + i)}`;
      this.ensureChild("mining", label, "high", { room: name, source: source.id });
    });

    // Take in creeps standing in this room that belong to no colony.
    const adopted = Adoption.adoptOrphans([name], name);
    if (adopted > 0) this.decide(`Adopted ${adopted} creeps that had no colony`);

    const creeps = ColonyStore.creeps(name);
    const counts: Record<string, number> = {};
    for (const creep of creeps) counts[creep.memory.role ?? "idle"] = (counts[creep.memory.role ?? "idle"] ?? 0) + 1;
    this.state.counts = counts;
    this.state.level = room.controller!.level;
    this.state.energy = room.energyAvailable;
    this.state.energyCapacity = room.energyCapacityAvailable;
  }

  override status(): string {
    if (this.state.visible === false) return "room not visible";
    if (this.state.level === undefined) return "starting";
    const stage = this.stage;
    return `stage ${stage} ${Stages.title(stage)}, level ${this.state.level}, energy ${this.state.energy}/${this.state.energyCapacity}`;
  }

  explain(): string[] {
    if (this.state.visible === false) {
      return [`Cannot see room ${this.roomName} or no longer own it. Waiting for the empire process to decide.`];
    }
    const counts = (this.state.counts as Record<string, number> | undefined) ?? {};
    const roster = Object.keys(counts)
      .sort()
      .map((role) => `${counts[role]} ${role}`)
      .join(", ");
    return [
      `Runs room ${this.roomName}: stage ${this.stage} ${Stages.title(this.stage)}, controller level ${this.state.level ?? "?"}.`,
      `Spawn energy ${this.state.energy ?? "?"} of ${this.state.energyCapacity ?? "?"}.`,
      `Creeps: ${roster || "none"}.`,
      "Does no room work itself. It keeps its child processes running; ask them, for example explain(\"Spawn " + this.roomName + "\").",
    ];
  }
}
