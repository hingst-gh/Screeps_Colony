import { ProcessRegistry } from "../kernel/ProcessRegistry";
import { BuildProcess } from "./colony/BuildProcess";
import { ColonyProcess } from "./colony/ColonyProcess";
import { DefenseProcess } from "./colony/DefenseProcess";
import { HaulingProcess } from "./colony/HaulingProcess";
import { MiningProcess } from "./colony/MiningProcess";
import { OutpostsProcess } from "./colony/OutpostsProcess";
import { ExpansionProcess } from "./empire/ExpansionProcess";
import { GuardProcess } from "./colony/GuardProcess";
import { KeeperProcess } from "./colony/KeeperProcess";
import { StrongholdProcess } from "./colony/StrongholdProcess";
import { DepositProcess } from "./colony/DepositProcess";
import { BankProcess } from "./colony/BankProcess";
import { PowerProcess } from "./colony/PowerProcess";
import { LabProcess } from "./colony/LabProcess";
import { NukeProcess } from "./colony/NukeProcess";
import { MineralProcess } from "./colony/MineralProcess";
import { TradeProcess } from "./colony/TradeProcess";
import { LinkProcess } from "./colony/LinkProcess";
import { WallProcess } from "./colony/WallProcess";
import { GateProcess } from "./colony/GateProcess";
import { ReserveProcess } from "./colony/ReserveProcess";
import { PioneerProcess } from "./colony/PioneerProcess";
import { ScoutProcess } from "./colony/ScoutProcess";
import { ObserverProcess } from "./colony/ObserverProcess";
import { SpawnProcess } from "./colony/SpawnProcess";
import { StageProcess } from "./colony/StageProcess";
import { UpgradeProcess } from "./colony/UpgradeProcess";
import { ConductProcess } from "./empire/ConductProcess";
import { EmpireProcess } from "./empire/EmpireProcess";
import { HabitsProcess } from "./empire/HabitsProcess";
import { ShareProcess } from "./empire/ShareProcess";
import { OperatorProcess } from "./empire/OperatorProcess";
import { IntelProcess } from "./empire/IntelProcess";
import { SiegeProcess } from "../siege/SiegeProcess";
import { SiegeBoosts } from "../siege/SiegeBoosts";
import { LabBoosts } from "../labs/LabBoosts";

// The labs boost creeps for whoever asks; the siege code asks through
// this door. Set once, when the code loads.
SiegeBoosts.service = { ready: (room) => LabBoosts.ready(room), boost: (creep, compounds) => LabBoosts.boost(creep, compounds), unboost: (creep) => LabBoosts.unboost(creep), prepare: (room, compounds, until) => LabBoosts.prepare(room, compounds, until), prepared: (room) => LabBoosts.prepared(room), release: (room) => LabBoosts.release(room) };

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
  registry.register(IntelProcess.TYPE, IntelProcess);
  registry.register(HabitsProcess.TYPE, HabitsProcess);
  registry.register(ScoutProcess.TYPE, ScoutProcess);
  registry.register(ObserverProcess.TYPE, ObserverProcess);
  registry.register(OutpostsProcess.TYPE, OutpostsProcess);
  registry.register(ReserveProcess.TYPE, ReserveProcess);
  registry.register(WallProcess.TYPE, WallProcess);
  registry.register(GateProcess.TYPE, GateProcess);
  registry.register(LinkProcess.TYPE, LinkProcess);
  registry.register(GuardProcess.TYPE, GuardProcess);
  registry.register(KeeperProcess.TYPE, KeeperProcess);
  registry.register(StrongholdProcess.TYPE, StrongholdProcess);
  registry.register(MineralProcess.TYPE, MineralProcess);
  registry.register(DepositProcess.TYPE, DepositProcess);
  registry.register(BankProcess.TYPE, BankProcess);
  registry.register(PowerProcess.TYPE, PowerProcess);
  registry.register(LabProcess.TYPE, LabProcess);
  registry.register(NukeProcess.TYPE, NukeProcess);
  registry.register(TradeProcess.TYPE, TradeProcess);
  registry.register(ExpansionProcess.TYPE, ExpansionProcess);
  registry.register(ShareProcess.TYPE, ShareProcess);
  registry.register(OperatorProcess.TYPE, OperatorProcess);
  registry.register(SiegeProcess.TYPE, SiegeProcess);
  return registry;
}
