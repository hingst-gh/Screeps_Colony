import { CreepRunner } from "./creeps/CreepRunner";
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

export const loop = (): void => {
  kernel.tick();
  // Last of all: CPU the colony has no use for becomes a pixel.
  Pixels.tick(kernel.lastTick);
};
