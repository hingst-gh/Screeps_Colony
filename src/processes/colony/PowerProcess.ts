import { Tuning } from "../../config/Tuning";
import { PowerTuning } from "../../power/PowerTuning";
import { ColonyChild } from "./ColonyChild";

// The resource itself, spelled out: the test world does not define it.
const POWER: RESOURCE_POWER = "power";

// Runs the room's power spawn: each tick it turns one power and 50
// energy into account power level, the level that pays for power creeps.
// The keeper (Trade) loads the power spawn; this only presses the button,
// and only while the room can spare the energy.
export class PowerProcess extends ColonyChild {
  static readonly TYPE = "power";

  // Why the power spawn stands still, or nothing when it should work.
  static refusal(facts: { spawn: boolean; power: number; energy: number; stored: number; threat: number; bucket?: number }): string | undefined {
    if (!facts.spawn) return "no power spawn stands here (controller level 8)";
    if ((facts.bucket ?? 10000) < PowerTuning.PROCESS_MIN_BUCKET) return `the CPU bucket is under ${PowerTuning.PROCESS_MIN_BUCKET}`;
    if (facts.threat >= 2) return "the room is under attack, and the energy is kept for defence";
    if (facts.stored < Tuning.POWER_PROCESS_MIN_ENERGY) return `storage holds under ${Tuning.POWER_PROCESS_MIN_ENERGY} energy`;
    if (facts.power < 1) return "the power spawn holds no power";
    if (facts.energy < 50) return "the power spawn holds under 50 energy";
    return undefined;
  }

  run(): void {
    const view = this.view;
    if (!view) return;
    const spawn = view.structures.find((s) => s.structureType === "powerSpawn" && (s as StructurePowerSpawn).my) as StructurePowerSpawn | undefined;
    if (!spawn) {
      // Nothing to do before level 8: look again now and then.
      this.state.summary = "no power spawn stands here (controller level 8)";
      this.sleep(100);
      return;
    }
    const stored = view.storage?.store[RESOURCE_ENERGY] ?? 0;
    const why = PowerProcess.refusal({
      spawn: true,
      power: spawn.store[POWER] ?? 0,
      energy: spawn.store[RESOURCE_ENERGY] ?? 0,
      stored,
      threat: this.colony.threat,
      bucket: Game.cpu?.bucket,
    });
    const summary = why ?? "processing power";
    if (this.state.summary !== summary) this.decide(`Power: ${summary}`);
    this.state.summary = summary;
    this.state.stock = (view.storage?.store[POWER] ?? 0) + (view.room.terminal?.store[POWER] ?? 0) + (spawn.store[POWER] ?? 0);
    if (why) return;
    if (spawn.processPower() === OK) this.state.done = ((this.state.done as number | undefined) ?? 0) + 1;
  }

  override status(): string {
    return (this.state.summary as string | undefined) ?? "starting";
  }

  explain(): string[] {
    const gpl = Game.gpl;
    const lines = [`Power spawn of ${this.roomName}: ${this.state.summary ?? "not looked yet"}. Power processed here so far: ${this.state.done ?? 0}. Power in the room: ${this.state.stock ?? 0}.`];
    if (gpl) lines.push(`Account power level ${gpl.level}, ${gpl.progress} of ${gpl.progressTotal} toward the next. Each level pays for one power creep or one upgrade of one; see power() in the console.`);
    lines.push(`Each tick of processing takes 1 power and 50 energy. It runs while storage holds at least ${Tuning.POWER_PROCESS_MIN_ENERGY} energy and the room is not under attack. The keeper loads the power spawn.`);
    return lines;
  }
}
