import { CreepRunner } from "./creeps/CreepRunner";
import { Explain } from "./kernel/Explain";
import { Kernel } from "./kernel/Kernel";
import { ProcessRegistry } from "./kernel/ProcessRegistry";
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

export const loop = (): void => {
  kernel.tick();
};
