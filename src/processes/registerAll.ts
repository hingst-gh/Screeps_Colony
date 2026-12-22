import { ProcessRegistry } from "../kernel/ProcessRegistry";
import { ColonyProcess } from "./colony/ColonyProcess";
import { EmpireProcess } from "./empire/EmpireProcess";

// Every kind of process the bot can run. A new process class must be added
// here, or the kernel will not know how to build it.
export function registerAll(registry: ProcessRegistry): ProcessRegistry {
  registry.register(EmpireProcess.TYPE, EmpireProcess);
  registry.register(ColonyProcess.TYPE, ColonyProcess);
  return registry;
}
