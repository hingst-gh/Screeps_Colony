import { ProcessRegistry } from "../kernel/ProcessRegistry";
import { BuildProcess } from "./colony/BuildProcess";
import { ColonyProcess } from "./colony/ColonyProcess";
import { DefenseProcess } from "./colony/DefenseProcess";
import { HaulingProcess } from "./colony/HaulingProcess";
import { MiningProcess } from "./colony/MiningProcess";
import { PioneerProcess } from "./colony/PioneerProcess";
import { SpawnProcess } from "./colony/SpawnProcess";
import { StageProcess } from "./colony/StageProcess";
import { UpgradeProcess } from "./colony/UpgradeProcess";
import { ConductProcess } from "./empire/ConductProcess";
import { EmpireProcess } from "./empire/EmpireProcess";

// Every kind of process the bot can run. A new process class must be added
// here, or the kernel will not know how to build it.
export function registerAll(registry: ProcessRegistry): ProcessRegistry {
  registry.register(EmpireProcess.TYPE, EmpireProcess);
  registry.register(ConductProcess.TYPE, ConductProcess);
  registry.register(ColonyProcess.TYPE, ColonyProcess);
  registry.register(StageProcess.TYPE, StageProcess);
  registry.register(SpawnProcess.TYPE, SpawnProcess);
  registry.register(PioneerProcess.TYPE, PioneerProcess);
  registry.register(MiningProcess.TYPE, MiningProcess);
  registry.register(HaulingProcess.TYPE, HaulingProcess);
  registry.register(BuildProcess.TYPE, BuildProcess);
  registry.register(UpgradeProcess.TYPE, UpgradeProcess);
  registry.register(DefenseProcess.TYPE, DefenseProcess);
  return registry;
}
