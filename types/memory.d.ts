// Shapes of what the bot keeps in Memory. Memory survives between ticks and
// between code uploads; everything else can vanish at any time.
type LogLevel = "debug" | "info" | "warn" | "error";

interface KernelMemory {
  processes: { [pid: string]: import("../src/kernel/ProcessRecord").ProcessRecord };
  nextPid: number;
}

interface LogMemory {
  level: LogLevel;
  tags: { [tag: string]: LogLevel };
}

type Role = "pioneer" | "miner" | "hauler" | "builder" | "upgrader" | "defender" | "idle";

// One job a creep is carrying out. Written by a process, performed by the
// creep runner, deleted when finished.
interface TaskMemory {
  t: "harvest" | "mine" | "pickup" | "withdraw" | "transfer" | "build" | "repair" | "upgrade" | "park" | "attack" | "flee";
  id: string; // the game object the task is about ("" for "park")
  x?: number; // for "mine": the tile to stand on; for "park": the tile to wait near
  y?: number;
  n?: number; // for "harvest": ticks spent unable to reach a free tile beside the source
  by?: string; // label of the process that gave the task
  why?: string; // its reason, shown by why(creepName)
}

interface CreepMemory {
  colony?: string; // the owned room this creep works for
  role?: Role;
  req?: string; // the spawn request this creep fills (see SpawnRequest.key)
  src?: string; // miners: the source they work
  gone?: string; // set when the bot itself removes the creep, e.g. "made way"
  task?: TaskMemory;
}

// A standing wish for creeps of one kind, renewed by the process that needs them.
interface SpawnRequest {
  key: string; // "hauler", or "miner:<sourceId>"
  role: Role;
  kind: "worker" | "miner" | "hauler" | "upgrader" | "defender"; // which body recipe
  want: number; // how many should be alive
  priority: number;
  memory?: CreepMemory;
  lead?: number; // ticks before death at which one of its creeps stops counting (default: worked out from its body)
  fullOnly?: boolean; // never settle for a smaller body, however long the wait
  by: string; // label of the requesting process
  reason: string;
  tick: number; // last renewed
}

interface ColonyMemory {
  stage: number;
  stageSince: number;
  spawn: { [key: string]: SpawnRequest };
  threat: number; // hostiles the bot may fire on, seen last check
}

interface HostileActRecord {
  tick: number;
  room: string;
  what: string;
}

interface PlayerMemory {
  weight?: number; // hostility as of tick `at`; it fades with time (conduct/Rules.ts)
  at?: number;
  acts: HostileActRecord[]; // the latest few, for players()
  ally?: boolean; // cooperative by the owner's command
  earned?: boolean; // cooperative through long peaceful contact
  once?: boolean; // was hostile at some point; this mark does not fade
  peace?: number; // ticks seen in our rooms without a hostile act
  seen?: number; // last tick their creeps were seen in our rooms
  alerted?: number; // last tick the owner was told about their armed creeps
  hostileUntil?: number; // from the first version of the rules; converted on first use
}

interface Memory {
  schema?: number;
  kernel?: KernelMemory;
  log?: LogMemory;
  colonies?: { [room: string]: ColonyMemory };
  players?: { [name: string]: PlayerMemory };
}
