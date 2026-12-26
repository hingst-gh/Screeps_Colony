import { CreepRunner } from "./creeps/CreepRunner";
import { Gates } from "./defense/Gates";
import { Explain } from "./kernel/Explain";
import { Kernel } from "./kernel/Kernel";
import { Pixels } from "./kernel/Pixels";
import { ProcessRegistry } from "./kernel/ProcessRegistry";
import { PowerConsole } from "./power/PowerConsole";
import { Thrift } from "./kernel/Thrift";
import { EmpireProcess } from "./processes/empire/EmpireProcess";
import { registerAll } from "./processes/registerAll";

// Entry point. Screeps calls `loop` once per tick.
//
// The lines outside `loop` run once each time the game rebuilds the bot's
// heap (a "global reset"). They build an empty kernel; the kernel then
// restores every process from Memory on its first tick.
const kernel = new Kernel(registerAll(new ProcessRegistry()), EmpireProcess.TYPE, "Empire");
// Creeps carry out their orders every tick, after the processes have decided.
kernel.onAct(() => CreepRunner.runAll());
Explain.install(kernel);
PowerConsole.install();
Thrift.install();
Gates.install();

export const loop = (): void => {
  // First of all: a gate in the rampart line that nobody spoke for last
  // tick is shut, before anything else can fail.
  Gates.sweep();
  try {
    kernel.tick();
  } finally {
    // And every gate no process spoke for this tick is shut, whatever
    // happened above.
    Gates.settle();
  }
  // Last of all: CPU the colony has no use for becomes a pixel.
  Pixels.tick(kernel.lastTick);
};
